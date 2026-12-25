import * as THREE from 'three';
import type { Game } from '../core/Game';
import { Menu } from './Menu';
import { PLANETS, type PlanetDef } from '../world/planets';
import { alisiaPack, startAlisiaPack } from '../resources/alisiaPack';
import { REGIONS } from '../world/regions';
import { aboveAtmosphere, planetSeed } from '../world/Descent';

/**
 * Laboratório de teste: painel à direita com um cartão por lugar do jogo. Clicar
 * no cartão leva o jogador até lá (pousa, decola ou só anda, conforme o caso).
 * Só existe com `?teste` ou `?lab` na URL, nunca no jogo normal.
 *
 * As imagens dos cartões são fotos que o próprio jogo tira quando você chega no
 * lugar (e no "Passear por tudo"); ficam no navegador, sem arquivo no repositório.
 * "Passear por tudo" visita todos os lugares em ordem, tira a foto de cada um e
 * marca com ⚠ o que deu erro no caminho.
 */

interface Pose { pos: THREE.Vector3; yaw: number; pitch: number }

interface Dest {
  id: string;
  grupo: string;
  titulo: string;
  dica: string;
  icone: string;
  /** cabine: dentro da nave; espaco: voando; chao: no chão do planeta. */
  onde: 'cabine' | 'espaco' | 'chao';
  planet?: PlanetDef;
  /** Onde ficar (depois de já estar no planeta/espaço certo); null = não existe neste mundo. */
  pose?: (g: Game) => Pose | null;
}

const rad = (d: number) => (d * Math.PI) / 180;
/** Guinada para olhar de (ax, az) até (bx, bz): a frente do jogador é (−sen, −cos). */
const yawTo = (ax: number, az: number, bx: number, bz: number) => Math.atan2(-(bx - ax), -(bz - az));

const ground = (g: Game, x: number, z: number) => new THREE.Vector3(x, g.surface.heightAt(x, z), z);

/** Ponto a `dist` m da borda da plataforma, no ângulo `ang`, olhando para fora ou para a nave. */
function around(g: Game, dist: number, ang: number, face: 'fora' | 'nave', pitch: number): Pose | null {
  const pad = g.surface.pad;
  if (!pad) return null;
  const a = rad(ang), r = pad.r + dist;
  const x = pad.x + Math.cos(a) * r, z = pad.z + Math.sin(a) * r;
  const yaw = face === 'fora' ? yawTo(pad.x, pad.z, x, z) : yawTo(x, z, pad.x, pad.z);
  return { pos: ground(g, x, z), yaw, pitch: rad(pitch) };
}

/** A `dist` m de um ponto (ex.: uma nave caída), do lado da plataforma, olhando para ele. */
function near(g: Game, at: { x: number; z: number }, dist: number, pitch: number): Pose | null {
  const pad = g.surface.pad;
  if (!pad) return null;
  let dx = pad.x - at.x, dz = pad.z - at.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  const x = at.x + dx * dist, z = at.z + dz * dist;
  return { pos: ground(g, x, z), yaw: yawTo(x, z, at.x, at.z), pitch: rad(pitch) };
}

function caveMouth(g: Game): Pose | null {
  const cave = g.surface.caves.caves[0];
  if (!cave) return null;
  const room = cave.rooms[0] ?? cave.mouth;
  const m = cave.mouth;
  let dx = room.x - m.x, dz = room.z - m.z;
  const l = Math.hypot(dx, dz) || 1;
  dx /= l; dz /= l;
  const x = m.x - dx * 7, z = m.z - dz * 7;
  return { pos: ground(g, x, z), yaw: yawTo(x, z, m.x, m.z), pitch: rad(-24) };
}

/** Ponto do mapa de Alísia (x, y do Blender) olhando para outro; `alto` = altura de onde procurar o chão. */
function alisia(g: Game, a: [number, number], b: [number, number], alto: number, pitch: number): Pose | null {
  const w = g.surface.alisia;
  if (!w) return null;
  const x = a[0] + w.off.x, z = -a[1] + w.off.z;
  return { pos: new THREE.Vector3(x, w.chao(x, z, w.off.y + alto), z), yaw: yawTo(x, z, b[0] + w.off.x, -b[1] + w.off.z), pitch: rad(pitch) };
}

const planet = (id: string) => PLANETS.find((p) => p.id === id)!;

function buildDests(): Dest[] {
  const out: Dest[] = [];
  out.push({ id: 'cabine', grupo: 'Plataforma', titulo: 'Cabine da nave', dica: 'Dentro da plataforma: cápsula, bancada e módulos', icone: '🛰️', onde: 'cabine' });
  for (const p of PLANETS) {
    out.push({
      id: `espaco-${p.id}`, grupo: 'Espaço', titulo: p.nome, dica: `${p.nome} vista do espaço`, icone: '🪐', onde: 'espaco', planet: p,
      pose: () => {
        const pos = aboveAtmosphere(p, new THREE.Vector3(0, 0, 0));
        return { pos, yaw: yawTo(pos.x, pos.z, p.pos.x, p.pos.z), pitch: rad(-18) };
      },
    });
  }
  for (const r of REGIONS) {
    out.push({
      id: `regiao-${r.id}`, grupo: 'Espaço', titulo: r.nome, dica: r.descricao, icone: '🌌', onde: 'espaco',
      pose: () => {
        const pos = new THREE.Vector3(r.center.x, r.center.y, r.center.z + r.radius * 0.6);
        return { pos, yaw: yawTo(pos.x, pos.z, r.center.x, r.center.z), pitch: 0 };
      },
    });
  }
  const vistas: Record<string, { id: string; titulo: string; dica: string; ang: number; dist: number; pitch: number; face: 'fora' | 'nave' }> = {
    cinza: { id: 'dunas', titulo: 'Dunas e montanhas', dica: 'O deserto de areia cinza e as montanhas na neblina', ang: 300, dist: 40, pitch: -4, face: 'fora' },
    hydra: { id: 'destroco', titulo: 'Destroços no horizonte', dica: 'O campo de gelo com naves caídas', ang: 120, dist: 60, pitch: -3, face: 'fora' },
    vesper: { id: 'bosque', titulo: 'Bosque de cogumelos', dica: 'A floresta de Vesper', ang: 200, dist: 30, pitch: -8, face: 'fora' },
  };
  for (const p of PLANETS) {
    const v = vistas[p.id];
    out.push({ id: `${p.id}-pouso`, grupo: p.nome, titulo: 'Campo do pouso', dica: 'Ao lado da plataforma, olhando para o horizonte', icone: '🏜️', onde: 'chao', planet: p, pose: (g) => around(g, 14, 0, 'fora', -5) });
    out.push({ id: `${p.id}-nave`, grupo: p.nome, titulo: 'Nave vista de fora', dica: 'A plataforma pousada, com a película azul', icone: '🚀', onde: 'chao', planet: p, pose: (g) => around(g, 28, 180, 'nave', -5) });
    out.push({ id: `${p.id}-ceu`, grupo: p.nome, titulo: 'Céu', dica: 'Olhando para cima: sol, aurora, eclipse, planetas', icone: '🌠', onde: 'chao', planet: p, pose: (g) => around(g, 20, 270, 'fora', 25) });
    if (!v) continue;
    out.push({ id: `${p.id}-${v.id}`, grupo: p.nome, titulo: v.titulo, dica: v.dica, icone: '🏔️', onde: 'chao', planet: p, pose: (g) => around(g, v.dist, v.ang, v.face, v.pitch) });
    out.push({ id: `${p.id}-caverna`, grupo: p.nome, titulo: 'Boca da caverna', dica: 'A primeira caverna do mapa (escondida de propósito no jogo)', icone: '🕳️', onde: 'chao', planet: p, pose: caveMouth });
  }
  const al = PLANETS.find((p) => p.id === 'alisia');
  if (al) for (const [id, titulo, dica, icone, a, b, alto, pitch] of [
    ['caverna', 'Caverna do cristal', 'Dentro do morro, com os cristais e os minérios', '💎', [-184, -40], [-186, -100], 30, 4],
    ['subida', 'Subida das ilhas', 'O caminho por dentro do morro que leva às pontes', '🧗', [131, 206], [132, 243], 30, 6],
    ['ilha-a', 'Ilha A', 'A ilha mais alta, no fim das pontes', '🏝️', [20, -262], [-20, -215], 1e4, -4],
    ['ilha-b', 'Ilha B', 'A primeira ilha depois da subida', '🏝️', [-20, 246], [-60, 230], 1e4, -4],
    ['ilha-c', 'Ilha C', 'A ilha das cachoeiras', '🏝️', [-225, 50], [-245, 60], 1e4, -4],
    ['lago', 'Lago', 'O lago com o reflexo das ilhas', '🏞️', [-80, 186], [-38, 240], 30, 2],
    ['tita', 'Titã', 'O morro que dorme (só uma bomba acorda)', '⛰️', [-150, 160], [-222, 232], 30, 10],
  ] as [string, string, string, string, [number, number], [number, number], number, number][])
    out.push({ id: `alisia-${id}`, grupo: al.nome, titulo, dica, icone, onde: 'chao', planet: al, pose: (g) => alisia(g, a, b, alto, pitch) });
  const hydra = planet('hydra');
  out.push({
    id: 'hydra-nave-caida', grupo: hydra.nome, titulo: 'Nave caída', dica: 'O cargueiro de Hydra, aberto por dentro', icone: '🚢', onde: 'chao', planet: hydra,
    pose: (g) => { const s = g.surface.relics.shipSpots()[0]; return s ? near(g, s, 16, -6) : null; },
  });
  out.push({
    id: 'hydra-covil', grupo: hydra.nome, titulo: 'Covil do Ermitão', dica: 'Diante do cofre guardado pelo chefe (ele acorda perto)', icone: '🦀', onde: 'chao', planet: hydra,
    pose: (g) => { const l = g.surface.relics.lair; return l ? near(g, l, 34, -4) : null; },
  });
  return out;
}

const THUMB_KEY = 'deriva.lab.thumbs.v1';
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class TestLab extends Menu {
  private dests = buildDests();
  private thumbs: Record<string, string> = {};
  private status = new Map<string, string>(); // id → '' (ok) ou texto do erro
  private btn = document.createElement('button');
  private busy = false;
  private stop = false;
  private progress = '';
  private current = '';

  constructor(private game: Game) {
    super(game.input, 'lab');
    this.closeKeys = ['Escape', 'F2'];
    try { this.thumbs = JSON.parse(localStorage.getItem(THUMB_KEY) ?? '{}') as Record<string, string>; } catch { this.thumbs = {}; }
    this.btn.className = 'lab-btn';
    this.btn.title = 'Laboratório de teste (F2)';
    this.btn.innerHTML = '🧪 Lab <kbd>F2</kbd>';
    this.btn.style.display = 'none';
    this.btn.addEventListener('mousedown', (e) => e.stopPropagation());
    this.btn.addEventListener('click', () => this.toggle());
    document.body.appendChild(this.btn);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F2' && !this.open && this.btn.style.display !== 'none') { e.preventDefault(); this.show(); }
    });
    // o botão só aparece depois que o jogo começou (fora da tela inicial)
    setInterval(() => {
      const playing = !document.body.classList.contains('title-mode') && !game.paused;
      this.btn.style.display = playing || this.open ? '' : 'none';
    }, 400);
  }

  private toggle() { if (this.open) this.close(); else this.show(); }

  close(relock = true) {
    this.stop = true;
    super.close(relock);
  }

  render() {
    const groups = new Map<string, Dest[]>();
    for (const d of this.dests) { if (!groups.has(d.grupo)) groups.set(d.grupo, []); groups.get(d.grupo)!.push(d); }
    const card = (d: Dest) => {
      const img = this.thumbs[d.id];
      const err = this.status.get(d.id);
      const cls = `lab-card${this.current === d.id ? ' here' : ''}${err ? ' bad' : ''}`;
      const pic = img && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img) ? `<img src="${img}" alt="">` : `<span class="ph">${d.icone}</span>`;
      const mark = err ? `<i class="mk" title="${err.replace(/"/g, '&quot;')}">⚠</i>` : this.status.get(d.id) === '' ? '<i class="mk ok">✓</i>' : '';
      return `<button class="${cls}" data-id="${d.id}" title="${d.dica.replace(/"/g, '&quot;')}"><div class="pic">${pic}${mark}</div><b>${d.titulo}</b></button>`;
    };
    const body = [...groups].map(([g, list]) => `<h4>${g}</h4><div class="lab-grid">${list.map(card).join('')}</div>`).join('');
    this.el.innerHTML = `
      <div class="menu-head"><h3>🧪 Laboratório de teste</h3><button class="close" id="labClose">Fechar [F2]</button></div>
      <div class="lab-tools">
        <button id="labTour">${this.busy ? 'Parar' : 'Passear por tudo'}</button>
        <span class="lab-prog">${this.progress}</span>
      </div>
      <div class="lab-hint">Clique num lugar para ir até ele. As imagens são fotos tiradas pelo jogo ao chegar; o passeio tira todas.</div>
      <div class="lab-body">${body}</div>`;
    this.el.querySelector('#labClose')!.addEventListener('click', () => this.close());
    this.el.querySelector('#labTour')!.addEventListener('click', () => (this.busy ? (this.stop = true) : void this.tour()));
    this.el.querySelectorAll<HTMLButtonElement>('.lab-card').forEach((b) => b.addEventListener('click', () => {
      const d = this.dests.find((x) => x.id === b.dataset.id);
      if (d && !this.busy) void this.visit(d);
    }));
  }

  /** Espera uma condição (sem travar a tela). */
  private async until(cond: () => boolean, ms: number) {
    const t0 = performance.now();
    while (!cond() && performance.now() - t0 < ms) await wait(120);
    if (!cond()) throw new Error('demorou demais');
  }

  /** Deixa o jogo no planeta (ou no espaço) certo para o destino. */
  private async prepare(d: Dest) {
    const g = this.game, s = g.surface;
    if (d.onde === 'chao') {
      const p = d.planet!;
      if (s.active && s.planet?.id !== p.id) {
        g.takeoff();
        await this.until(() => !g.transitioning && !s.active, 8000);
        await wait(300);
      }
      if (p.id === 'alisia' && !alisiaPack.pronto) {
        this.progress = 'baixando Alísia…';
        this.render();
        await startAlisiaPack();
        this.progress = '';
        if (!alisiaPack.pronto) throw new Error('o mundo não carregou');
      }
      if (!s.active) {
        g.land(p, true, planetSeed(g.worldSeed, p.id));
        await this.until(() => s.active && !!s.pad, 20000);
        await wait(5000); // o chão novo se esconde, compila os shaders e a luz do planeta assenta
      }
    } else if (s.active) {
      g.takeoff();
      await this.until(() => !g.transitioning && !s.active, 8000);
      await wait(300);
    }
  }

  private async go(d: Dest) {
    const g = this.game;
    if (g.net) throw new Error('só funciona jogando sozinho');
    if (g.transitioning || g.descent.busy) throw new Error('espere a transição acabar');
    await this.prepare(d);
    const cabin = () => {
      const c = g.freeFloorNear(0, 0, 1) ?? g.platform.get(0, 0, 1);
      if (c) g.player.placeAt(g.platform.floorTop(c));
    };
    if (d.onde === 'cabine') {
      cabin();
      g.player.yaw = 0; g.player.pitch = rad(-3);
      return;
    }
    const pose = d.pose?.(g);
    if (!pose) throw new Error('não existe neste mundo');
    if (d.onde === 'espaco') {
      g.nav.autopilot = null;
      g.nav.moveTo(pose.pos, 0);
      g.nav.velocity.set(0, 0, 0);
      cabin();
    } else {
      g.player.placeAt(pose.pos);
    }
    g.player.yaw = pose.yaw;
    g.player.pitch = pose.pitch;
  }

  /** Vai ao lugar e tira a foto do cartão. */
  private async visit(d: Dest) {
    this.busy = true;
    this.current = d.id;
    this.render();
    try {
      await this.go(d);
      await wait(1500);
      const shot = this.game.snapshot(320, 180);
      if (shot) { this.thumbs[d.id] = shot; this.saveThumbs(); }
      this.status.set(d.id, '');
    } catch (e) {
      this.status.set(d.id, (e as Error).message || 'erro');
      this.game.hud.toast(`${d.titulo}: ${(e as Error).message}`, 'warn');
    }
    this.busy = false;
    this.render();
  }

  private saveThumbs() {
    try { localStorage.setItem(THUMB_KEY, JSON.stringify(this.thumbs)); } catch { /* sem espaço: fica só na memória */ }
  }

  /** Visita todos os lugares em ordem, tira as fotos e marca o que deu erro. */
  private async tour() {
    this.stop = false;
    this.busy = true;
    const errors: string[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.message);
    window.addEventListener('error', onError);
    const order = [...this.dests.filter((d) => d.onde !== 'chao'), ...PLANETS.flatMap((p) => this.dests.filter((d) => d.planet?.id === p.id && d.onde === 'chao'))];
    let n = 0;
    for (const d of order) {
      if (this.stop) break;
      n++;
      this.progress = `${n}/${order.length}: ${d.titulo}`;
      this.current = d.id;
      this.render();
      errors.length = 0;
      try {
        await this.go(d);
        await wait(2200);
        const shot = this.game.snapshot(320, 180);
        if (shot) { this.thumbs[d.id] = shot; this.saveThumbs(); }
        this.status.set(d.id, errors.length ? errors[0]! : '');
      } catch (e) {
        this.status.set(d.id, (e as Error).message || 'erro');
      }
    }
    window.removeEventListener('error', onError);
    const bad = [...this.status.values()].filter((v) => v).length;
    this.progress = this.stop ? 'Parado' : `Pronto: ${order.length - bad} ok, ${bad} com aviso`;
    this.busy = false;
    this.render();
  }
}
