import * as THREE from 'three';
import type { Game } from '../core/Game';
import { WIND_DIR } from './greyDesert';

/**
 * Tempestades na superfície: areia em Cinza, nevasca em Hydra e esporos em Vesper.
 * Calmaria → aviso (30 s) → tempestade (~70 s, entra e sai aos poucos). Na
 * tempestade a neblina fecha, partículas voam com o vento, o vento empurra e quem
 * fica exposto perde vida. Abrigo: dentro de uma caverna ou na película da plataforma.
 * Quem hospeda decide o tempo; o convidado recebe a fase e a força.
 */
interface StormDef {
  nome: string;
  /** Cor da neblina e do céu na tempestade. */
  cor: number;
  densidade: number;
  /** Partículas: cor, tamanho, quantidade, brilho (aditivo) e queda (m/s). */
  pcor: number;
  tam: number;
  qtd: number;
  brilho: boolean;
  queda: number;
  /** Rajadas em risco (comprimento, m); 0 = bolinhas. */
  risco: number;
  /** Vento (m/s) e dano por segundo exposto. */
  vento: number;
  dano: number;
  aviso: string;
}

const STORMS: Record<string, StormDef> = {
  cinza: { nome: 'Tempestade de areia', cor: 0x77787c, densidade: 0.05, pcor: 0xc2c3c6, tam: 0.11, qtd: 3000, brilho: false, queda: 0.6, risco: 0.45, vento: 11, dano: 1.6, aviso: 'a areia corta o traje' },
  hydra: { nome: 'Nevasca', cor: 0xd6e6f2, densidade: 0.045, pcor: 0xffffff, tam: 0.16, qtd: 2600, brilho: false, queda: 2.2, risco: 0, vento: 8, dano: 1.4, aviso: 'o frio atravessa o traje' },
  vesper: { nome: 'Tempestade de esporos', cor: 0x4a2260, densidade: 0.032, pcor: 0xff7ae6, tam: 0.2, qtd: 1600, brilho: true, queda: -0.2, risco: 0, vento: 4.5, dano: 1.2, aviso: 'os esporos entopem o filtro' },
};

export type WeatherPhase = 'calm' | 'warning' | 'storm';
const PHASES: WeatherPhase[] = ['calm', 'warning', 'storm'];
const STORM_TIME = 70;
/**
 * Frequência das tempestades (o jogador pediu menos, mas nunca impossível): a cada
 * janela o tempo "tenta" virar; a chance começa em `STORM_CHANCE` e sobe
 * `STORM_CHANCE_STEP` a cada tentativa que falha, então a tempestade sempre acaba vindo.
 */
const FIRST_CHECK: [number, number] = [240, 420];
const AFTER_STORM: [number, number] = [480, 720];
const RETRY: [number, number] = [180, 300];
const STORM_CHANCE = 0.4;
const STORM_CHANCE_STEP = 0.2;
const BOX = 44;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Bolinha macia para as partículas. */
function softDot() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

export class Weather {
  phase: WeatherPhase = 'calm';
  timer = 0;
  /** Força da tempestade agora (0–1). */
  k = 0;
  /** Quanto você está exposto (0 = abrigado). */
  exposure = 0;
  private planetId: string | null = null;
  private def: StormDef | null = null;
  private points: THREE.Points | THREE.LineSegments | null = null;
  /** Posição de cada partícula no mundo (a ponta, nas rajadas). */
  private heads: Float32Array | null = null;
  private vel: Float32Array | null = null;
  private dot = softDot();
  private wind = new THREE.Vector3(1, 0, 0);
  private fogColor = new THREE.Color();
  private hurtAcc = 0;
  /** Tentativas seguidas sem tempestade (aumentam a chance da próxima). */
  private misses = 0;
  /** Véu colorido na tela (a tempestade em volta, não só lá longe). */
  private haze = document.createElement('div');

  constructor(private game: Game) {
    this.haze.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;opacity:0;transition:opacity .3s';
    document.body.appendChild(this.haze);
  }

  get storm() { return this.def; }

  /** Liga o tempo do planeta onde pousou (ou desliga ao decolar). */
  private setPlanet(id: string | null) {
    this.planetId = id;
    this.def = id ? STORMS[id] ?? null : null;
    this.phase = 'calm';
    this.timer = rand(...FIRST_CHECK);
    this.misses = 0;
    this.k = 0;
    this.exposure = 0;
    this.game.surface.weatherFog = null;
    if (this.points) { this.game.scene.remove(this.points); this.points.geometry.dispose(); (this.points.material as THREE.Material).dispose(); this.points = null; }
    this.haze.style.opacity = '0';
    if (!this.def) return;
    this.fogColor.setHex(this.def.cor);
    const c = new THREE.Color(this.def.cor);
    const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
    this.haze.style.background = `radial-gradient(ellipse at center, rgba(${rgb},0.35) 0%, rgba(${rgb},0.75) 100%)`;
    this.game.surface.weatherFog = { color: this.fogColor, density: this.def.densidade, k: 0 };
    const n = this.def.qtd;
    const pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rand(-BOX / 2, BOX / 2);
      pos[i * 3 + 1] = rand(-BOX / 4, BOX / 4);
      pos[i * 3 + 2] = rand(-BOX / 2, BOX / 2);
      this.vel[i] = rand(0.6, 1.4);
    }
    this.heads = pos;
    const geo = new THREE.BufferGeometry();
    if (this.def.risco > 0) {
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
      this.points = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: this.def.pcor, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    } else {
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      this.points = new THREE.Points(geo, new THREE.PointsMaterial({
        color: this.def.pcor, size: this.def.tam, map: this.dot, transparent: true, opacity: 0, depthWrite: false,
        blending: this.def.brilho ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false,
      }));
    }
    this.points.frustumCulled = false;
    this.game.scene.add(this.points);
    const a = Math.random() * Math.PI * 2;
    this.wind.set(Math.cos(a), 0, Math.sin(a));
    // em Cinza a tempestade vem de onde o vento já sopra (dunas, nuvens e areia no chão)
    if (id === 'cinza') this.wind.set(WIND_DIR.x, 0, WIND_DIR.z);
  }

  /** Quem hospeda (e o jogo solo): avança o relógio do tempo. */
  update(dt: number) {
    const g = this.game;
    const id = g.surface.active ? g.surface.planet!.id : null;
    if (id !== this.planetId) this.setPlanet(id);
    if (!this.def) return;
    this.timer -= dt;
    if (this.phase === 'calm' && this.timer <= 30 && Math.random() >= STORM_CHANCE + this.misses * STORM_CHANCE_STEP) {
      // desta vez o tempo segurou: tenta de novo mais tarde, com mais chance
      this.misses++;
      this.timer = 30 + rand(...RETRY);
    } else if (this.phase === 'calm' && this.timer <= 30) {
      this.misses = 0;
      this.phase = 'warning';
      g.hud.toast(`${this.def.nome} chegando em 30 s — abrigue-se numa caverna ou na plataforma`, 'warn');
    } else if (this.phase === 'warning' && this.timer <= 0) {
      this.phase = 'storm';
      this.timer = STORM_TIME;
      g.hud.banner(this.def.nome.toUpperCase(), 'Abrigue-se numa caverna ou dentro da película');
      // o vento muda um pouco a cada tempestade
      if (this.planetId !== 'cinza') this.wind.applyAxisAngle(new THREE.Vector3(0, 1, 0), rand(-0.8, 0.8));
    } else if (this.phase === 'storm' && this.timer <= 0) {
      this.phase = 'calm';
      this.timer = rand(...AFTER_STORM);
      g.hud.toast(`A ${this.def.nome.toLowerCase()} passou`, 'good');
    }
    this.k = this.phase === 'storm' ? Math.min(1, (STORM_TIME - this.timer) / 8, this.timer / 10) : 0;
    this.apply(dt);
  }

  /** Convidado: fase, relógio e força vêm de quem hospeda. */
  mirror(w: number[] | undefined) {
    const g = this.game;
    const id = g.surface.active ? g.surface.planet!.id : null;
    if (id !== this.planetId) this.setPlanet(id);
    if (!w || !this.def) return;
    const ph = PHASES[w[0]] ?? 'calm';
    if (ph !== this.phase) {
      if (ph === 'warning') g.hud.toast(`${this.def.nome} chegando em 30 s — abrigue-se numa caverna ou na plataforma`, 'warn');
      if (ph === 'storm') g.hud.banner(this.def.nome.toUpperCase(), 'Abrigue-se numa caverna ou dentro da película');
      if (ph === 'calm' && this.phase === 'storm') g.hud.toast(`A ${this.def.nome.toLowerCase()} passou`, 'good');
    }
    this.phase = ph;
    this.timer = w[1];
    this.k = w[2];
  }

  guestUpdate(dt: number) {
    const g = this.game;
    const id = g.surface.active ? g.surface.planet!.id : null;
    if (id !== this.planetId) this.setPlanet(id);
    if (this.def) this.apply(dt);
  }

  netState() { return [PHASES.indexOf(this.phase), +this.timer.toFixed(1), +this.k.toFixed(2)]; }

  /** Efeitos locais: neblina, partículas, vento e dano em quem está exposto. */
  private apply(dt: number) {
    const g = this.game;
    const def = this.def!;
    const cam = g.camera.position;
    const s = g.survival;
    const light = g.surface.lightAt(cam.x, cam.y, cam.z);
    const sheltered = s.pressurized || light < 0.45;
    this.exposure += ((sheltered ? 0 : 1) - this.exposure) * Math.min(1, dt * 3);
    const inside = 1 - Math.min(1, Math.max(0, (light - 0.2) / 0.6));
    const wf = g.surface.weatherFog;
    if (wf) wf.k = this.k * (1 - inside * 0.75);

    // partículas presas ao mundo, recicladas numa caixa em volta da câmera
    const pts = this.points!;
    const mat = pts.material as THREE.PointsMaterial | THREE.LineBasicMaterial;
    mat.opacity = this.k * (1 - inside * 0.9) * (def.brilho ? 0.9 : def.risco > 0 ? 0.5 : 0.75);
    this.haze.style.opacity = (this.k * (1 - inside * 0.85) * 0.55).toFixed(3);
    pts.visible = mat.opacity > 0.01;
    if (pts.visible) {
      const a = pts.geometry.attributes.position as THREE.BufferAttribute;
      const out = a.array as Float32Array;
      const arr = this.heads!;
      const L = def.risco;
      const v = this.vel!;
      const wx = this.wind.x * def.vento, wz = this.wind.z * def.vento;
      const t = g.time;
      for (let i = 0; i < v.length; i++) {
        const j = i * 3;
        const sp = v[i] * (0.4 + this.k * 0.8);
        let x = arr[j] + (wx * sp + Math.sin(t * 2 + i) * 0.6) * dt;
        let y = arr[j + 1] - (def.queda * v[i] + Math.sin(t * 1.3 + i * 0.7) * 0.3) * dt;
        let z = arr[j + 2] + (wz * sp + Math.cos(t * 1.7 + i) * 0.6) * dt;
        // mantém dentro da caixa em volta da câmera (posição no mundo = arr)
        const rx = x - cam.x, ry = y - cam.y, rz = z - cam.z;
        if (rx > BOX / 2) x -= BOX; else if (rx < -BOX / 2) x += BOX;
        if (ry > BOX / 4) y -= BOX / 2; else if (ry < -BOX / 4) y += BOX / 2;
        if (rz > BOX / 2) z -= BOX; else if (rz < -BOX / 2) z += BOX;
        arr[j] = x; arr[j + 1] = y; arr[j + 2] = z;
        if (L > 0) {
          // rajada: um risco na direção do vento
          const o = i * 6, len = L * sp;
          out[o] = x; out[o + 1] = y; out[o + 2] = z;
          out[o + 3] = x - this.wind.x * len; out[o + 4] = y + def.queda * 0.05; out[o + 5] = z - this.wind.z * len;
        } else { out[j] = x; out[j + 1] = y; out[j + 2] = z; }
      }
      a.needsUpdate = true;
    }

    // vento empurra e machuca quem está fora do abrigo
    const k = this.k * this.exposure;
    if (k > 0.01 && s.health > 0) {
      g.player.position.addScaledVector(this.wind, def.vento * 0.12 * k * dt);
      g.effects.shake = Math.max(g.effects.shake, 0.12 * k);
      this.hurtAcc += def.dano * k * dt;
      if (this.hurtAcc >= 1) {
        const d = Math.floor(this.hurtAcc);
        this.hurtAcc -= d;
        g.hurtPlayer(d, def.nome, false);
      }
    }
  }

  /** Texto do alerta do HUD (vazio = nada a avisar). */
  alertText(): string {
    const def = this.def;
    if (!def) return '';
    if (this.phase === 'warning') return `${def.nome} em ${Math.ceil(this.timer)} s — procure abrigo`;
    if (this.phase === 'storm' && this.exposure > 0.5) return `${def.nome.toUpperCase()} · ${def.aviso} · abrigue-se`;
    return '';
  }
}
