import * as THREE from 'three';
import type { Game } from '../../core/Game';
import { config } from '../../core/Settings';
import { alisiaPack } from '../../resources/alisiaPack';
import { aplicaAlisia } from './visual';
import RECURSOS from './recursos.json';
import { RECURSO_T, type Recurso } from '../../resources/alisiaModels';
import type { EventoTita } from './titaModelo';

/**
 * Alísia: o mundo pronto que o usuário fez no Blender (planície, floresta, rio e lagos,
 * três morros com cavernas de cristal, ilhas flutuantes ligadas por pontes de cipó,
 * cachoeiras, pássaros e o titã que dorme disfarçado de montanha).
 *
 * Ao contrário dos outros planetas, o mapa é um só, igual em todo jogo e em todo pouso: a
 * plataforma sempre desce na clareira do ponto [0, 0]. Tem vários andares no mesmo (x, z)
 * (caverna, chão, ilha), por isso o chão é perguntado junto com a altura.
 *
 * `off` = onde o ponto [0, 0, 0] do mapa fica na cena; `nivel` do pouso = `PISO` do mapa.
 */
type Visual = ReturnType<typeof aplicaAlisia>;

/** Altura do chão do mapa no ponto de pouso. */
export const PISO = 9.499;
/** Até onde dá para andar (m do pouso); as ilhas mais longe ficam a uns 330 m. */
export const LIMITE = 560;
/** Sol de Alísia: a mesma direção do visor do usuário. */
export const SOL: [number, number] = [33.7, 42.9];

export interface PontoRecurso { item: Recurso; x: number; y: number; z: number; n: THREE.Vector3; escala: number }
export const RECURSOS_ALISIA: PontoRecurso[] = (RECURSOS as unknown as [Recurso, number, number, number, number, number, number, number][])
  .map(([item, x, y, z, a, b, c, escala]) => ({ item, x, y, z, n: new THREE.Vector3(a, b, c).normalize(), escala }));

let visual: Visual | null = null;
let mixer: THREE.AnimationMixer | null = null;
let passaros: { o: THREE.SkinnedMesh; k: number }[] = [];

/** Alcance das miudezas e das trocas para a versão leve, por qualidade gráfica. */
const ALCANCES = {
  baixa: { chao: 42, cristal: 150, caverna: 90, nevoa: 320, troca: 38, moita: 80, pendente: 90, plantio: 0.55 },
  media: { chao: 70, cristal: 230, caverna: 130, nevoa: 450, troca: 65, moita: 140, pendente: 150, plantio: 0.8 },
  alta: { chao: 95, cristal: 330, caverna: 170, nevoa: 600, troca: 95, moita: 200, pendente: 220, plantio: 1 },
};

/** Direções dos raios que medem quanto céu se vê (luz das cavernas). */
const CEU: THREE.Vector3[] = [[0, 1, 0], ...[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return [Math.cos(a) * 0.62, 0.78, Math.sin(a) * 0.62]; }), [0.88, 0.48, 0], [-0.44, 0.48, 0.76], [-0.44, 0.48, -0.76]]
  .map(([x, y, z]) => new THREE.Vector3(x, y, z).normalize());

export class AlisiaWorld {
  readonly off = new THREE.Vector3();
  private p = new THREE.Vector3();
  private luzes = new Map<string, number>();
  /** Luz do dia onde a câmera está (1 = céu aberto), suavizada. */
  luz = 1;
  private alvo = 1;
  private medeT = 0;
  private qual = '';
  private reflexoT = 0;
  private chuvisco = 0;
  /** Olhos do jogador no quadro anterior (ver `segura`). */
  private antes = new THREE.Vector3(1e9, 0, 0);
  private passo = new THREE.Vector3();
  /** Dentro d'água até os joelhos ou mais. */
  naAgua = false;

  /** `x, z, nivel` = centro e altura da área de pouso na cena. */
  constructor(private game: Game, x: number, z: number, nivel: number) {
    const cena = alisiaPack.mundo!.scene;
    if (!visual) {
      visual = aplicaAlisia(cena, { sol: solDir(), dados: alisiaPack.dados!, anisotropia: config.quality === 'baixa' ? 2 : 4 });
      preparaSombras(visual);
      mixer = new THREE.AnimationMixer(cena);
      for (const a of alisiaPack.mundo!.animations) mixer.clipAction(a).play();
      cena.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) passaros.push({ o: o as THREE.SkinnedMesh, k: passaros.length }); });
      congela(cena);
    }
    this.off.set(x, nivel - PISO, z);
    visual.mover(this.off);
    cena.visible = true;
    game.scene.add(cena);
    this.qualidade();
    this.reflexoT = 0.4;
  }

  get cena() { return alisiaPack.mundo!.scene; }
  get rochaDoMundo() { return visual!.mats.M_rocha; }

  dispose() { this.game.scene.remove(this.cena); }

  private qualidade() {
    const q = config.quality as keyof typeof ALCANCES;
    if (q === this.qual || !visual) return;
    this.qual = q;
    visual.setAlcance(ALCANCES[q] ?? ALCANCES.alta);
    // 1 pássaro em cada 3 no celular (cada um é um esqueleto animado)
    for (const { o, k } of passaros) o.visible = q === 'alta' || k % (q === 'media' ? 2 : 3) === 0;
  }

  /** Altura do primeiro chão abaixo de `y` (cena) em (x, z); fora do mapa, o nível do mar. */
  chao(x: number, z: number, y = 1e4): number {
    const h = alisiaPack.colisao!.chao(x - this.off.x, z - this.off.z, y - this.off.y);
    return (h ?? 0) + this.off.y;
  }

  /** Há chão ali embaixo? */
  temChao(x: number, z: number, y: number) { return alisiaPack.colisao!.chao(x - this.off.x, z - this.off.z, y - this.off.y) !== null; }

  resolveSphere(pos: THREE.Vector3, r: number, vel: THREE.Vector3): number {
    pos.sub(this.off);
    // rápido demais atravessaria a malha fina: nunca deixa cair para fora do mundo
    const up = alisiaPack.colisao!.resolveSphere(pos, r, vel);
    pos.add(this.off);
    return up;
  }

  raio(o: THREE.Vector3, d: THREE.Vector3, max: number) { return alisiaPack.colisao!.raio(this.p.copy(o).sub(this.off), d, max); }

  /** Superfície da água em (x, z), ou null (rio, lagos e poços). */
  agua(x: number, z: number, y: number): number | null {
    const D = alisiaPack.dados!, mx = x - this.off.x, mz = z - this.off.z, my = y - this.off.y;
    let n: number | null = null;
    for (const [a, b, r, nivel] of D.lagos) if (Math.abs(nivel - my) < 6 && (mx - a) ** 2 + (mz + b) ** 2 < r * r) n = Math.max(n ?? -1e9, nivel);
    if (n === null) {
      let best = 14 * 14;
      for (const q of D.rio) { const d = (mx - q[0]) ** 2 + (mz + q[1]) ** 2; if (d < best && Math.abs(q[2] - my) < 6) { best = d; n = q[2]; } }
    }
    return n === null ? null : n + this.off.y;
  }

  /** Quanto céu se vê do ponto (0 = fundo de caverna, 1 = campo aberto); guardado por quadrados de 1,5 m. */
  luzEm(x: number, y: number, z: number): number {
    const k = `${Math.round((x - this.off.x) / 1.5)},${Math.round((y - this.off.y) / 1.5)},${Math.round((z - this.off.z) / 1.5)}`;
    let v = this.luzes.get(k);
    if (v !== undefined) return v;
    const c = alisiaPack.colisao!;
    this.p.set(x, y, z).sub(this.off);
    let livres = 0;
    for (const d of CEU) if (c.raio(this.p, d, 45) === null) livres++;
    v = Math.min(1, livres / (CEU.length * 0.55));
    if (this.luzes.size > 4000) this.luzes.clear();
    this.luzes.set(k, v);
    return v;
  }

  /** Como `luzEm`, mas onde a câmera está usa a medida suave dela. */
  luzPerto(x: number, y: number, z: number): number {
    const c = this.game.camera.position;
    return Math.abs(x - c.x) + Math.abs(y - c.y) + Math.abs(z - c.z) < 3 ? this.luz : this.luzEm(x, y, z);
  }

  /** Queda rápida pode furar a malha (fina) entre dois quadros: devolve o jogador para cima do chão. */
  private segura() {
    const pl = this.game.player, p = pl.position, d = this.passo.copy(p).sub(this.antes), l = d.length();
    if (l > 0.25 && l < 6) {
      const t = this.raio(this.antes, d.divideScalar(l), l);
      if (t !== null) { p.copy(this.antes).addScaledVector(d, Math.max(0, t - 0.4)); p.y = Math.max(p.y, this.chao(p.x, p.z, this.antes.y) + 1.62); pl.velocity.set(0, 0, 0); }
    }
    if (p.y < this.off.y - 30 || (p.y < this.off.y + 40 && !this.temChao(p.x, p.z, p.y))) { p.y = this.chao(p.x, p.z, this.off.y + 60) + 1.62; pl.velocity.set(0, 0, 0); }
    this.antes.copy(p);
  }

  update(dt: number) {
    if (!visual) return;
    RECURSO_T.value += dt;
    this.qualidade();
    const g = this.game, cam = g.camera.position;
    visual.update(dt, g.camera);
    mixer?.update(dt);
    if ((this.medeT -= dt) <= 0) { this.medeT = 0.2; this.alvo = this.luzEm(cam.x, cam.y, cam.z); }
    this.luz += (this.alvo - this.luz) * Math.min(1, dt * 3);
    // a foto dos lagos (reflexo das ilhas e da mata) sai uma vez, logo depois do pouso
    if (this.reflexoT > 0 && g.surface.active && this.qual !== 'baixa' && (this.reflexoT -= dt) <= 0) {
      const vis = g.platform.group.visible;
      g.platform.group.visible = false;
      visual.capturaReflexo(g.renderer, g.scene, this.qual === 'alta' ? 256 : 128);
      g.platform.group.visible = vis;
    }
    this.segura();
    // andar na água: mais devagar e com respingos
    const pl = g.player, f = pl.feet, a = this.agua(f.x, f.z, f.y);
    this.naAgua = a !== null && f.y < a - 0.3 && f.y > a - 8;
    if (this.naAgua) {
      pl.speedMul *= 0.6;
      const v = Math.hypot(pl.velocity.x, pl.velocity.z);
      if (v > 1 && (this.chuvisco -= dt * v) <= 0) { this.chuvisco = 1.6; g.effects.burst(new THREE.Vector3(f.x, a! + 0.1, f.z), 0xd8f2ff, 8, 1.8, 0.5, 0.16); }
    }
  }
}

/** Direção do sol (mesma convenção do `SurfaceMood`). */
export function solDir() {
  const a = THREE.MathUtils.degToRad(SOL[0]), e = THREE.MathUtils.degToRad(SOL[1]);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
}

/** Só o que é grande projeta sombra; o chão e as rochas recebem. */
function preparaSombras(v: Visual) {
  for (const o of v.malhas) {
    const n = (o.material as THREE.Material).name;
    const caminho = `${o.parent?.name ?? ''} ${o.name}`;
    o.userData.noShadow = true;
    const longe = /longe_|horizonte|nuvem_/.test(caminho);
    o.receiveShadow = /M_(chao|grama|rocha|areia|casca)/.test(n) && !longe;
    o.castShadow = !longe && /M_(rocha|casca|folha)/.test(n) && /mata_.*__(arvore|palmeira|arco|pedra)|ilha_|ponte_|morro_/.test(caminho) && !/_longe/.test(caminho);
  }
}

/** Nada disso anda, fora os pássaros: a matriz de cada peça é calculada uma vez só. */
function congela(cena: THREE.Object3D) {
  const vivos = new Set<THREE.Object3D>();
  const marca = (o: THREE.Object3D | null) => { while (o && !vivos.has(o)) { vivos.add(o); o = o.parent; } };
  cena.traverse((o) => { if ((o as THREE.Bone).isBone || (o as THREE.SkinnedMesh).isSkinnedMesh) marca(o); });
  // o que o clipe anima também anda (órbita dos bandos)
  for (const a of alisiaPack.mundo!.animations) for (const t of a.tracks) marca(cena.getObjectByName(THREE.PropertyBinding.parseTrackName(t.name).nodeName) ?? null);
  cena.updateMatrixWorld(true);
  cena.traverse((o) => { if (!vivos.has(o)) { o.matrixAutoUpdate = false; } });
}

export type { EventoTita };
