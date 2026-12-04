import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Game } from '../core/Game';
import type { Surface } from './Surface';
import type { Target, TargetSource } from './targets';
import type { PlanetDef } from './planets';
import { hullPanel, ribs, pipe, crate, wreckMat, WRECK_COLORS } from './wrecks';
import { Stalkers } from './Stalkers';
import { SurfaceSound } from './SurfaceSound';
import { glowTexture } from './Space';

/**
 * Coisas que não deveriam estar ali: um círculo de monólitos com símbolos que
 * pulsam (escaneável), o esqueleto de um bicho colossal, colunas de basalto,
 * naves caídas do cinturão de Hydra e talos com olhos que seguem o jogador.
 * Tudo vem da semente e do ponto de pouso (igual para a dupla);
 * o colosso de Cinza (ver `Stalkers`) é só de cada jogador.
 */
interface Collider { x: number; z: number; r: number; top: number }
interface Piece { x: number; z: number; r: number; cols: Collider[] }
interface Eye { root: THREE.Object3D; pupil: THREE.Object3D; world: THREE.Vector3; idle: THREE.Quaternion; phase: number }

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Junta várias peças numa malha só (uma chamada de desenho por material). */
class Merge {
  private parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  add(geo: THREE.BufferGeometry, pos: THREE.Vector3, rot: THREE.Euler = new THREE.Euler(), scale: THREE.Vector3 | number = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : scale;
    g.applyMatrix4(this.m.compose(pos, this.q.setFromEuler(rot), s));
    this.parts.push(g);
  }
  get empty() { return this.parts.length === 0; }
  mesh(mat: THREE.Material): THREE.Mesh {
    const geo = mergeGeometries(this.parts)!;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return new THREE.Mesh(geo, mat);
  }
}

/** Pedra irregular (dodecaedro com os vértices mexidos). */
function rock(rand: () => number): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(1, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 0.82 + rand() * 0.36; seen.set(key, k); }
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  return g;
}

/** Faixa de símbolos desconhecidos (canvas), para os monólitos. */
function glyphTexture(rand: () => number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round';
  for (let row = 0; row < 9; row++) {
    const cy = 34 + row * 54, cx = 64;
    g.beginPath();
    const kind = Math.floor(rand() * 4);
    if (kind === 0) { g.arc(cx, cy, 16 + rand() * 6, rand() * 3, 3 + rand() * 3); }
    else if (kind === 1) { g.moveTo(cx - 20, cy - 18); g.lineTo(cx, cy + 18); g.lineTo(cx + 20, cy - 18); }
    else if (kind === 2) { g.moveTo(cx, cy - 22); g.lineTo(cx, cy + 22); g.moveTo(cx - 18, cy); g.lineTo(cx + 18, cy - 10 + rand() * 20); }
    else { g.arc(cx, cy, 8, 0, Math.PI * 2); g.moveTo(cx - 22, cy + 20); g.lineTo(cx + 22, cy + 20); }
    g.stroke();
    for (let d = 0; d < 3; d++) if (rand() < 0.5) { g.beginPath(); g.arc(cx + (rand() - 0.5) * 60, cy + (rand() - 0.5) * 40, 3.5, 0, Math.PI * 2); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Halo das luzes de emergência (uma textura para todas). */
let HALO: THREE.Texture | null = null;
const haloTexture = () => (HALO ??= glowTexture('#ffffff'));

/** Geometrias dos olhos dos talos (compartilhadas; o tamanho vem da escala). */
const EYE_GEO = { ball: new THREE.SphereGeometry(1, 14, 10), iris: new THREE.CircleGeometry(0.55, 18), pupil: new THREE.PlaneGeometry(0.16, 0.62) };
const SHARED = new Set<THREE.BufferGeometry>(Object.values(EYE_GEO));

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.85, ...o });

export class Relics implements TargetSource {
  /** Tudo das relíquias (para as sombras do sol). */
  root = new THREE.Group();
  private pieces: Piece[] = [];
  private taken: { x: number; z: number; r: number }[] = [];
  private eyes: Eye[] = [];
  private monolith: (Target & { planet: string }) | null = null;
  private glyphMat: THREE.MeshBasicMaterial | null = null;
  private shard: THREE.Object3D | null = null;
  private beacons: { mat: THREE.MeshBasicMaterial; halo: THREE.SpriteMaterial; base: THREE.Color; phase: number; rate: number }[] = [];
  private time = 0;
  private dummy = new THREE.Object3D();
  readonly stalkers: Stalkers;
  readonly sound = new SurfaceSound();

  constructor(private game: Game, private surface: Surface) {
    this.stalkers = new Stalkers(game, surface, this.sound);
  }

  targets(): Target[] { return this.monolith ? [this.monolith] : []; }

  /** Monta as estruturas em volta do ponto de pouso. */
  build(p: PlanetDef) {
    this.clear();
    const pad = this.surface.pad;
    if (!pad) return;
    const rand = mulberry(this.surface.site * 7919 + p.id.length * 131 + 17);
    this.taken = [{ x: pad.x, z: pad.z, r: pad.r + 22 }];
    this.game.scene.add(this.root);
    const at = (minD: number, maxD: number, fp: number) => this.spot(rand, minD, maxD, fp);
    let c: THREE.Vector3 | null;
    if ((c = at(130, 230, 18))) this.buildMonolith(c, rand, p.id);
    if (p.id === 'cinza') {
      if ((c = at(80, 220, 42))) this.buildFossil(c, rand, 72, std({ color: 0xa59f8e, roughness: 0.95 }), null);
      for (let i = 0; i < 4; i++) if ((c = at(55, 360, 14))) this.buildBasalt(c, rand);
    } else if (p.id === 'hydra') {
      // Hydra é um cemitério de naves que caíram do cinturão
      if ((c = at(95, 240, 46))) this.buildWreck(c, rand);
      for (let i = 0; i < 3; i++) if ((c = at(45, 330, 14))) this.buildPod(c, rand);
      for (let i = 0; i < 7; i++) if ((c = at(30, 360, 10))) this.buildScrapPile(c, rand);
      for (let i = 0; i < 3; i++) if ((c = at(50, 360, 12))) this.buildFins(c, rand);
    } else {
      if ((c = at(70, 210, 34))) this.buildFossil(c, rand, 58, std({ color: 0x3b2c3e, roughness: 0.9 }), new THREE.MeshBasicMaterial({ color: 0x3dffb4 }));
      for (let i = 0; i < 6; i++) if ((c = at(30, 320, 8))) this.buildStalks(c, rand);
    }
    this.stalkers.start(p);
  }

  clear() {
    this.game.scene.remove(this.root);
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !SHARED.has(m.geometry)) m.geometry.dispose();
    });
    this.root = new THREE.Group();
    this.pieces = [];
    this.eyes = [];
    this.monolith = null;
    this.glyphMat = null;
    this.shard = null;
    this.root.traverse((o) => { const sp = o as THREE.Sprite; if (sp.isSprite) sp.material.dispose(); });
    this.beacons = [];
    this.stalkers.stop();
  }

  /** Lugar livre (sem caverna, longe do pouso e das outras peças); y = o chão mais baixo ali. */
  private spot(rand: () => number, minD: number, maxD: number, fp: number): THREE.Vector3 | null {
    const pad = this.surface.pad!, s = this.surface;
    for (let tries = 0; tries < 40; tries++) {
      const a = rand() * Math.PI * 2, d = minD + rand() * (maxD - minD);
      const x = pad.x + Math.cos(a) * d, z = pad.z + Math.sin(a) * d;
      if (this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + fp + 6)) continue;
      let ok = true, low = Infinity;
      for (let i = 0; i < 9 && ok; i++) {
        const aa = (i / 8) * Math.PI * 2, rr = i === 8 ? 0 : fp;
        const px = x + Math.cos(aa) * rr, pz = z + Math.sin(aa) * rr;
        const cs = s.caveAt(px, pz);
        if (cs && (cs.m > 0.001 || cs.hm > 0.001)) ok = false;
        low = Math.min(low, s.heightAt(px, pz));
      }
      if (!ok) continue;
      this.taken.push({ x, z, r: fp });
      return new THREE.Vector3(x, low, z);
    }
    return null;
  }

  private piece(at: THREE.Vector3, r: number): { g: THREE.Group; p: Piece; ground: (lx: number, lz: number) => number } {
    const g = new THREE.Group();
    g.position.copy(at);
    this.root.add(g);
    const p: Piece = { x: at.x, z: at.z, r, cols: [] };
    this.pieces.push(p);
    return { g, p, ground: (lx, lz) => this.surface.heightAt(at.x + lx, at.z + lz) - at.y };
  }

  // ─── Círculo de monólitos ───────────────────────────────────────────
  private buildMonolith(at: THREE.Vector3, rand: () => number, planet: string) {
    const { g, p, ground } = this.piece(at, 18);
    const stone = std({ color: 0x0a0a10, roughness: 0.3, metalness: 0.6 });
    const glyph = new THREE.MeshBasicMaterial({ map: glyphTexture(rand), color: 0x9c6cff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glyphMat = glyph;
    const slabs = new Merge(), plates = new Merge();
    const box = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1);
    const N = 7, R = 11;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + rand() * 0.25;
      const x = Math.cos(a) * R, z = Math.sin(a) * R, h = 9 + rand() * 4;
      const y = ground(x, z) - 0.8;
      const rot = new THREE.Euler(0, -a + Math.PI / 2, (rand() - 0.5) * 0.12, 'YXZ');
      slabs.add(box, new THREE.Vector3(x, y + h / 2, z), rot, new THREE.Vector3(0.9, h, 2.4));
      // símbolos na face de dentro (virada para o centro)
      const inX = x - Math.cos(a) * 0.47, inZ = z - Math.sin(a) * 0.47;
      plates.add(plane, new THREE.Vector3(inX, y + h * 0.52, inZ), new THREE.Euler(0, -a - Math.PI / 2, 0), new THREE.Vector3(1.5, h * 0.7, 1));
      p.cols.push({ x: at.x + x, z: at.z + z, r: 1.4, top: at.y + y + h });
    }
    // obelisco do centro, com símbolos nas quatro faces, e o fragmento que flutua
    const H = 15, y0 = ground(0, 0) - 1;
    slabs.add(box, new THREE.Vector3(0, y0 + H / 2, 0), new THREE.Euler(), new THREE.Vector3(2.6, H, 2.6));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      plates.add(plane, new THREE.Vector3(Math.sin(a) * 1.32, y0 + H * 0.55, Math.cos(a) * 1.32), new THREE.Euler(0, a, 0), new THREE.Vector3(1.8, H * 0.75, 1));
    }
    p.cols.push({ x: at.x, z: at.z, r: 2.1, top: at.y + y0 + H });
    g.add(slabs.mesh(stone));
    const pl = plates.mesh(glyph);
    // o merge tira as coordenadas de textura: recoloca-as (cada placa = 6 vértices, 2 triângulos)
    const uvs: number[] = [];
    const quad = new THREE.PlaneGeometry(1, 1).toNonIndexed().attributes.uv.array as Float32Array;
    for (let i = 0; i < (pl.geometry.attributes.position.count / 6); i++) uvs.push(...quad);
    pl.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.add(pl);
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), new THREE.MeshStandardMaterial({ color: 0x120a20, emissive: 0xa070ff, emissiveIntensity: 2.4, flatShading: true }));
    shard.position.set(0, y0 + H + 3, 0);
    shard.scale.set(0.8, 1.6, 0.8);
    g.add(shard);
    this.shard = shard;
    const aim = new THREE.Object3D();
    aim.position.set(at.x, at.y + y0 + 4, at.z);
    this.root.add(aim);
    this.monolith = { object: aim, velocity: new THREE.Vector3(), radius: 2.4, label: 'Monólito', hookable: false, hooked: false, loot: {}, dead: false, planet };
  }

  // ─── Esqueleto colossal (Cinza; em Vesper, coberto de musgo que brilha) ─────
  private buildFossil(at: THREE.Vector3, rand: () => number, len: number, bone: THREE.Material, moss: THREE.Material | null) {
    const { g, p } = this.piece(at, len * 0.6);
    g.rotation.y = rand() * Math.PI * 2;
    const cos = Math.cos(g.rotation.y), sin = Math.sin(g.rotation.y);
    const toWorld = (lx: number, lz: number) => ({ x: at.x + lx * cos + lz * sin, z: at.z - lx * sin + lz * cos });
    const gl = (lx: number, lz: number) => { const w = toWorld(lx, lz); return this.surface.heightAt(w.x, w.z) - at.y; };
    const b = new Merge(), dark = new Merge(), glow = new Merge();
    const box = new THREE.BoxGeometry(1, 1, 1), spike = new THREE.ConeGeometry(0.5, 1, 5), blob = new THREE.IcosahedronGeometry(1, 0);
    const k0 = len / 70;
    const spineY = (t: number) => gl((t - 0.5) * len, 0) + Math.sin(t * Math.PI) * len * 0.13 - 1.6;
    const spineZ = (t: number) => Math.sin(t * Math.PI * 2) * len * 0.035;
    const N = 26;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), x = (t - 0.5) * len, y = spineY(t), z = spineZ(t);
      const k = (0.6 + Math.sin(t * Math.PI) * 0.7) * k0;
      b.add(box, new THREE.Vector3(x, y, z), new THREE.Euler(rand() * 0.2, rand() * 0.3, rand() * 0.2), new THREE.Vector3(1.5 * k, 1.3 * k, 1.4 * k));
      b.add(spike, new THREE.Vector3(x, y + 1.3 * k, z), new THREE.Euler(0, 0, -0.35), new THREE.Vector3(0.7 * k, 2.2 * k, 0.7 * k));
      if (y < 2.2) { const w = toWorld(x, z); p.cols.push({ x: w.x, z: w.z, r: 1.2 * k + 0.3, top: at.y + y + 1.5 }); }
    }
    // costelas: arcos que sobem da espinha e cravam no chão dos dois lados
    for (let i = 0; i < 12; i++) {
      const t = 0.24 + (i / 11) * 0.46, x = (t - 0.5) * len, y = spineY(t), z = spineZ(t);
      const w = (6 + Math.sin(((t - 0.24) / 0.46) * Math.PI) * 5) * k0;
      for (const side of [-1, 1]) {
        const footY = gl(x + 1.8 * k0, z + side * w) - 1.2;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(x, y, z),
          new THREE.Vector3(x + 0.4 * k0, y + w * 0.32, z + side * w * 0.55),
          new THREE.Vector3(x + 1.1 * k0, (y + footY) * 0.5 + w * 0.12, z + side * w * 1.02),
          new THREE.Vector3(x + 1.8 * k0, footY, z + side * w),
        ]);
        b.add(new THREE.TubeGeometry(curve, 16, 0.34 * k0, 5), new THREE.Vector3());
        const f = toWorld(x + 1.8 * k0, z + side * w);
        p.cols.push({ x: f.x, z: f.z, r: 0.75 * k0 + 0.2, top: at.y + footY + 7 });
        if (moss) for (let m = 0; m < 4; m++) glow.add(blob, curve.getPoint(0.3 + rand() * 0.65), new THREE.Euler(rand(), rand(), rand()), 0.12 + rand() * 0.2);
      }
    }
    // crânio: cabeça alongada, mandíbula aberta, chifres para trás, dentes e órbitas vazias
    const sx = len / 2 + 3.5 * k0, sy = spineY(1) + 2.4 * k0;
    const head = rock(rand);
    b.add(head, new THREE.Vector3(sx, sy, 0), new THREE.Euler(0, 0, -0.18), new THREE.Vector3(5.2 * k0, 2.6 * k0, 3.2 * k0));
    b.add(head, new THREE.Vector3(sx + 0.9 * k0, sy - 2.6 * k0, 0), new THREE.Euler(0, 0, -0.42), new THREE.Vector3(4.6 * k0, 0.9 * k0, 2.6 * k0));
    for (const s of [-1, 1]) {
      b.add(spike, new THREE.Vector3(sx - 4 * k0, sy + 1.5 * k0, s * 1.6 * k0), new THREE.Euler(s * 0.5, 0, 1.2), new THREE.Vector3(0.9 * k0, 6 * k0, 0.9 * k0));
      dark.add(blob, new THREE.Vector3(sx + 1.4 * k0, sy + 0.5 * k0, s * 2.35 * k0), new THREE.Euler(), new THREE.Vector3(0.9 * k0, 0.7 * k0, 0.5 * k0));
    }
    for (let i = 0; i < 9; i++) {
      const tx = sx + (1.8 + i * 0.55) * k0, s = i % 2 ? 1 : -1;
      b.add(spike, new THREE.Vector3(tx, sy - 1.1 * k0, s * 1.4 * k0), new THREE.Euler(Math.PI, 0, 0), new THREE.Vector3(0.35 * k0, 1.3 * k0, 0.35 * k0));
    }
    const sw = toWorld(sx, 0);
    p.cols.push({ x: sw.x, z: sw.z, r: 4.2 * k0, top: at.y + sy + 3 });
    g.add(b.mesh(bone));
    g.add(dark.mesh(new THREE.MeshBasicMaterial({ color: 0x000000 })));
    if (moss && !glow.empty) g.add(glow.mesh(moss));
  }

  // ─── Colunas de basalto (Cinza) ─────────────────────────────────────
  private buildBasalt(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 14);
    const m = new Merge();
    const n = 14 + Math.floor(rand() * 14);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 11;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const r = 0.8 + rand() * 0.9, h = (4 + (1 - d / 11) * 17) * (0.6 + rand() * 0.6);
      const geo = new THREE.CylinderGeometry(r, r * 1.06, h, 6);
      geo.translate(0, h / 2, 0);
      const y = ground(x, z) - 0.6;
      m.add(geo, new THREE.Vector3(x, y, z), new THREE.Euler((rand() - 0.5) * 0.12, rand() * Math.PI, (rand() - 0.5) * 0.12));
      p.cols.push({ x: at.x + x, z: at.z + z, r: r + 0.1, top: at.y + y + h });
    }
    g.add(m.mesh(std({ color: 0x25262c, roughness: 0.7, metalness: 0.15 })));
  }

  // ─── Naves caídas no gelo (Hydra) ───────────────────────────────────
  /**
   * Um cargueiro que perdeu a órbita no cinturão e caiu de bico no gelo:
   * casco partido em três, costelas à mostra, asa cravada no chão, motores
   * atrás, um rastro de destroços e uma luz de emergência que ainda pisca.
   */
  private buildWreck(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 50);
    const yaw = rand() * Math.PI * 2, cy = Math.cos(yaw), sy = Math.sin(yaw);
    /** Ponto no eixo da nave (sx ao longo do casco, nariz em +sx) → local da peça. */
    const L = (sx: number, sz: number) => ({ x: cy * sx + sy * sz, z: -sy * sx + cy * sz });
    const V = (sx: number, y: number, sz: number) => { const w = L(sx, sz); return new THREE.Vector3(w.x, y, w.z); };
    const gr = (sx: number, sz: number) => { const w = L(sx, sz); return ground(w.x, w.z); };
    const rot = (roll: number, pitch: number, turn = 0) => new THREE.Euler(roll, yaw + turn, pitch, 'YZX');
    const col = (sx: number, sz: number, r: number, top: number) => { const w = L(sx, sz); p.cols.push({ x: at.x + w.x, z: at.z + w.z, r, top: at.y + top }); };
    const hull = new Merge(), paint = new Merge(), burnt = new Merge(), frame = new Merge(), snow = new Merge();
    const R = 5.5;
    /** Tubo do casco deitado no eixo x, com um rasgo de `open` rad virado para cima. */
    const tube = (r: number, open: number) => {
      const geo = new THREE.CylinderGeometry(r, r, 1, 18, 1, true, -Math.PI / 2 + open / 2, Math.PI * 2 - open);
      geo.rotateZ(-Math.PI / 2);
      return geo;
    };
    /** Costela (anel) no mesmo eixo, com o mesmo rasgo. */
    const rib = (r: number, open: number) => {
      const geo = new THREE.TorusGeometry(r, 0.28, 4, 18, Math.PI * 2 - open);
      geo.rotateZ(Math.PI / 2 + open / 2);
      geo.rotateY(Math.PI / 2);
      return geo;
    };
    const disc = new THREE.CircleGeometry(R * 0.96, 18);
    disc.rotateY(Math.PI / 2);
    // seção da frente, de bico no gelo
    const yA = gr(16, 0) + R * 0.5, pA = -0.1;
    hull.add(tube(R, 0), V(16, yA, 0), rot(0.2, pA), new THREE.Vector3(20, 1, 1));
    burnt.add(disc, V(6.4, yA + 1, 0), rot(0.2, pA));
    const nose = new THREE.ConeGeometry(R, 13, 18, 1, true);
    nose.rotateZ(-Math.PI / 2);
    hull.add(nose, V(32.5, yA - 1.7, 0), rot(0.2, pA));
    paint.add(tube(R * 1.03, 0), V(23, yA - 0.7, 0), rot(0.2, pA), new THREE.Vector3(1.6, 1, 1));
    for (let sx = 7; sx <= 26; sx += 3.8) col(sx, 0, R * 0.95, yA + (16 - sx) * 0.1 + R);
    for (let sx = 29; sx <= 38; sx += 3) col(sx, 0, R * 0.95 * (1 - (sx - 26) / 14), yA - 1.7 + R * (1 - (sx - 26) / 14));
    // mastro com a luz de emergência
    const mast = new THREE.CylinderGeometry(0.12, 0.16, 7, 5);
    frame.add(mast, V(12, yA + R + 3, 0.8), new THREE.Euler(0.18, yaw, 0.1, 'YZX'));
    this.beacon(g, V(12.5, yA + R + 6.6, 1.4), 0xff3a2a, rand);
    // seção do meio, aberta por cima, com as costelas à mostra
    const yB = gr(-9, 0) + R * 0.45, open = 2.1, rollB = 0.35;
    hull.add(tube(R, open), V(-9, yB, 0), rot(rollB, 0.03), new THREE.Vector3(20, 1, 1));
    for (let sx = -18; sx <= 0; sx += 3) frame.add(rib(R * 0.95, open), V(sx, yB, 0), rot(rollB, 0.03));
    const beam = new THREE.BoxGeometry(1, 0.35, 0.35);
    for (const [sz, dy] of [[-3.4, -2.4], [3.4, -2.6], [0, -4.4]]) frame.add(beam, V(-9, yB + dy, sz), rot(rollB, 0.03), new THREE.Vector3(21, 1, 1));
    for (let sx = -18; sx <= 0; sx += 4) col(sx, 0, R * 0.95, yB + R);
    // seção de trás, torta, com a faixa laranja e os motores
    const yC = gr(-34, 1) + R * 0.55, turn = 0.14, rollC = -0.15;
    hull.add(tube(R, 0), V(-34, yC, 1), rot(rollC, 0.05, turn), new THREE.Vector3(20, 1, 1));
    burnt.add(disc, V(-24.4, yC + 0.4, 1.2), rot(rollC, 0.05, turn));
    paint.add(tube(R * 1.03, 0), V(-29, yC + 0.2, 1.1), rot(rollC, 0.05, turn), new THREE.Vector3(2.6, 1, 1));
    paint.add(tube(R * 1.03, 0), V(-39, yC - 0.3, 0.8), rot(rollC, 0.05, turn), new THREE.Vector3(1.2, 1, 1));
    for (let sx = -44; sx <= -24; sx += 4) col(sx, 1 + (sx + 34) * -turn, R * 0.95, yC + R);
    const fin = new THREE.BoxGeometry(1, 1, 1);
    hull.add(fin, V(-37, yC + R + 3.6, 1.4), rot(rollC + 0.25, 0.05, turn), new THREE.Vector3(9, 8, 0.6));
    const bell = new THREE.LatheGeometry([[0.42, 1.5], [0.46, 1.25], [0.62, 0.9], [0.9, 0.45], [1.15, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 14);
    bell.rotateZ(-Math.PI / 2);
    for (const [sz, dy] of [[-2.9, -1.4], [3.1, -1.2], [0.3, 2.0]]) {
      burnt.add(bell, V(-47.6, yC + dy - 0.2, sz + 1.6), rot(rollC, 0.05, turn), 2.4);
      col(-48, sz + 1.6, 2.6, yC + dy + 2.6);
    }
    // asa arrancada, cravada no chão ao lado, e a outra caída quase reta
    const yW = gr(-6, 17) + 4.5;
    hull.add(fin, V(-6, yW, 17), rot(1.05, 0.08, -0.2), new THREE.Vector3(10, 0.8, 19));
    paint.add(fin, V(-4.2, yW + 0.15, 17.6), rot(1.05, 0.08, -0.2), new THREE.Vector3(1.4, 0.9, 19.2));
    for (let k = -2; k <= 2; k++) { const sz = 17 + k * 3.6; col(-6 + k * 0.7, sz, 1.6, yW + 4.5 + k * 3.2); }
    hull.add(fin, V(-11, gr(-11, -13) + 0.7, -13.5), rot(-0.12, 0.05, 0.25), new THREE.Vector3(9, 0.7, 15));
    for (let k = -1; k <= 1; k++) col(-11 + k * 1.5, -13.5 + k * 5, 2.8, gr(-11, -13) + 2);
    // neve acumulada no pé do casco
    for (let i = 0; i < 14; i++) {
      const sx = -44 + rand() * 80, side = rand() < 0.5 ? -1 : 1, sz = side * (R + 0.5 + rand() * 2);
      snow.add(rock(rand), V(sx, gr(sx, sz) - 0.4, sz), new THREE.Euler(0, yaw + rand(), 0), new THREE.Vector3(3 + rand() * 4, 1 + rand() * 1.4, 2 + rand() * 2));
    }
    snow.add(rock(rand), V(38, gr(38, 0) - 0.6, 0), new THREE.Euler(0, yaw, 0), new THREE.Vector3(9, 3.2, 9));
    // rastro do arrasto: pedaços de casco, vigas e sucata para trás da nave
    const plate = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 46; i++) {
      const sx = -52 - Math.pow(rand(), 0.7) * 75, sz = (rand() - 0.5) * (10 + (-sx - 50) * 0.35);
      const w = L(sx, sz), cs = this.surface.caveAt(at.x + w.x, at.z + w.z);
      if (cs && (cs.m > 0.001 || cs.hm > 0.001)) continue;
      const k = 0.5 + rand() * 1.3, y = ground(w.x, w.z) + 0.1;
      const e = new THREE.Euler((rand() - 0.5) * 1.2, rand() * Math.PI * 2, (rand() - 0.5) * 1.2);
      const pick = rand();
      if (pick < 0.45) hull.add(plate, new THREE.Vector3(w.x, y, w.z), e, new THREE.Vector3(2.4 * k, 0.22, 1.6 * k));
      else if (pick < 0.62) paint.add(plate, new THREE.Vector3(w.x, y, w.z), e, new THREE.Vector3(1.8 * k, 0.22, 1.2 * k));
      else if (pick < 0.82) frame.add(beam, new THREE.Vector3(w.x, y, w.z), e, new THREE.Vector3(3 * k, 1, 1));
      else burnt.add(rock(rand), new THREE.Vector3(w.x, y, w.z), e, 0.6 * k);
    }
    g.add(hull.mesh(wreckMat(WRECK_COLORS.hull)));
    g.add(paint.mesh(wreckMat(WRECK_COLORS.paint)));
    g.add(burnt.mesh(wreckMat(WRECK_COLORS.burnt, { roughness: 0.85 })));
    g.add(frame.mesh(wreckMat(WRECK_COLORS.frame, { metalness: 0.4 })));
    g.add(snow.mesh(std({ color: 0xe4f2ff, roughness: 0.35, emissive: 0x16405e, emissiveIntensity: 0.15 })));
  }

  /** Nave pequena (cápsula de fuga ou nave de carga) caída e meio enterrada. */
  private buildPod(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 14);
    const yaw = rand() * Math.PI * 2, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const L = (sx: number, sz: number) => ({ x: cy * sx + sy * sz, z: -sy * sx + cy * sz });
    const V = (sx: number, y: number, sz: number) => { const w = L(sx, sz); return new THREE.Vector3(w.x, y, w.z); };
    const hull = new Merge(), paint = new Merge(), burnt = new Merge();
    const r = 1.8 + rand() * 0.8, len = 8 + rand() * 5, pitch = -0.15 - rand() * 0.25, roll = (rand() - 0.5) * 0.8;
    const y0 = ground(0, 0) + r * 0.4;
    const e = new THREE.Euler(roll, yaw, pitch, 'YZX');
    const body = new THREE.CylinderGeometry(r, r * 1.15, len, 12, 1, true, 0.4, Math.PI * 2 - 0.9);
    body.rotateZ(-Math.PI / 2);
    hull.add(body, V(0, y0, 0), e);
    const nose = new THREE.ConeGeometry(r, r * 2.2, 12, 1, true);
    nose.rotateZ(-Math.PI / 2);
    hull.add(nose, V(len / 2 + r * 1.1, y0 + Math.sin(pitch) * (len / 2 + r), 0), e);
    paint.add(new THREE.CylinderGeometry(r * 1.04, r * 1.04, 0.8, 12, 1, true).rotateZ(-Math.PI / 2), V(len * 0.15, y0 + Math.sin(pitch) * len * 0.15, 0), e);
    const bell = new THREE.LatheGeometry([[0.42, 1.5], [0.62, 0.9], [1.15, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 10);
    bell.rotateZ(-Math.PI / 2);
    burnt.add(bell, V(-len / 2 - 1.2, y0 - Math.sin(pitch) * len / 2, 0), e, r * 0.8);
    const back = new THREE.CircleGeometry(r * 1.12, 12);
    back.rotateY(-Math.PI / 2);
    hull.add(back, V(-len / 2 + 0.3, y0 - Math.sin(pitch) * (len / 2 - 0.3), 0), e);
    const fin = new THREE.BoxGeometry(1, 1, 1);
    hull.add(fin, V(-1, ground(L(-1, r + 3).x, L(-1, r + 3).z) + 1.2, r + 3), new THREE.Euler(0.9, yaw + 0.3, 0.1, 'YZX'), new THREE.Vector3(4, 0.4, 5));
    for (let k = -1; k <= 1; k++) { const w = L(k * len * 0.35, 0); p.cols.push({ x: at.x + w.x, z: at.z + w.z, r: r * 1.05, top: at.y + y0 + r }); }
    const plate = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 9; i++) {
      const a = rand() * Math.PI * 2, d = r + 2 + rand() * 7, x = Math.cos(a) * d, z = Math.sin(a) * d;
      (rand() < 0.7 ? hull : paint).add(plate, new THREE.Vector3(x, ground(x, z) + 0.08, z), new THREE.Euler((rand() - 0.5) * 1, rand() * 6.28, (rand() - 0.5) * 1), new THREE.Vector3(0.8 + rand() * 1.6, 0.16, 0.6 + rand()));
    }
    g.add(hull.mesh(wreckMat(WRECK_COLORS.hull)));
    g.add(paint.mesh(wreckMat(WRECK_COLORS.paint)));
    g.add(burnt.mesh(wreckMat(WRECK_COLORS.burnt, { roughness: 0.85 })));
    if (rand() < 0.6) this.beacon(g, V(0.4, y0 + r + 0.35, 0), rand() < 0.5 ? 0xffa020 : 0xff3a2a, rand);
  }

  /** Monte de sucata: costelas de casco, chapas cravadas, contêineres e canos. */
  private buildScrapPile(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 10);
    const hull = new Merge(), paint = new Merge(), frame = new Merge();
    const yaw = rand() * Math.PI * 2;
    frame.add(ribs(Math.floor(rand() * 100)), new THREE.Vector3(0, ground(0, 0) - 0.4, 0), new THREE.Euler((rand() - 0.5) * 0.3, yaw, (rand() - 0.5) * 0.3), 1.8 + rand() * 1.2);
    const n = 5 + Math.floor(rand() * 5);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = 3 + rand() * 6, x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z);
      const e = new THREE.Euler((rand() - 0.5) * 0.8, rand() * 6.28, (rand() - 0.5) * 0.8);
      const k = rand();
      if (k < 0.5) {
        (rand() < 0.75 ? hull : paint).add(hullPanel(1 + i), new THREE.Vector3(x, y, z), e, 1 + rand() * 0.9);
        p.cols.push({ x: at.x + x, z: at.z + z, r: 1.3, top: at.y + y + 2.2 });
      } else if (k < 0.75) {
        paint.add(crate(2 + i), new THREE.Vector3(x, y - 0.1, z), new THREE.Euler(0, e.y, (rand() - 0.5) * 0.3), 1 + rand() * 0.5);
        p.cols.push({ x: at.x + x, z: at.z + z, r: 1.5, top: at.y + y + 1.4 });
      } else frame.add(pipe(3 + i), new THREE.Vector3(x, y, z), new THREE.Euler(0, e.y, 0), 1 + rand() * 0.8);
    }
    if (!hull.empty) g.add(hull.mesh(wreckMat(WRECK_COLORS.hull)));
    if (!paint.empty) g.add(paint.mesh(wreckMat(WRECK_COLORS.paint)));
    g.add(frame.mesh(wreckMat(WRECK_COLORS.frame, { metalness: 0.4 })));
  }

  /** Luz de emergência que pisca (com um halo). */
  private beacon(g: THREE.Group, pos: THREE.Vector3, color: number, rand: () => number) {
    const mat = new THREE.MeshBasicMaterial({ color });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), mat);
    lamp.position.copy(pos);
    g.add(lamp);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ color, map: haloTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(5);
    halo.position.copy(pos);
    g.add(halo);
    this.beacons.push({ mat, halo: halo.material, base: new THREE.Color(color), phase: rand() * 10, rate: 0.7 + rand() * 0.6 });
  }

  // ─── Lâminas de gelo (Hydra) ────────────────────────────────────────
  private buildFins(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 12);
    const m = new Merge();
    const n = 5 + Math.floor(rand() * 6);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 9;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const h = 9 + rand() * 24, w = 3 + rand() * 5;
      const geo = new THREE.BoxGeometry(0.7, h, w);
      geo.translate(0, h / 2, 0);
      const y = ground(x, z) - 1;
      m.add(geo, new THREE.Vector3(x, y, z), new THREE.Euler((rand() - 0.5) * 0.35, rand() * Math.PI, (rand() - 0.5) * 0.35));
      p.cols.push({ x: at.x + x, z: at.z + z, r: w * 0.35, top: at.y + y + h });
    }
    g.add(m.mesh(std({ color: 0xa6d4ee, roughness: 0.12, metalness: 0.05, emissive: 0x103a58, emissiveIntensity: 0.45 })));
  }

  // ─── Talos com olhos (Vesper) ───────────────────────────────────────
  private buildStalks(at: THREE.Vector3, rand: () => number) {
    const { g, p, ground } = this.piece(at, 8);
    const stem = new Merge();
    const sclera = new THREE.MeshStandardMaterial({ color: 0xd9ccb0, roughness: 0.35, emissive: 0x2a1a10, emissiveIntensity: 0.5 });
    const iris = new THREE.MeshBasicMaterial({ color: 0xc8ff3a });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
    const n = 3 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = rand() * 6;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, y = ground(x, z) - 0.3;
      const h = 6 + rand() * 9, ba = rand() * Math.PI * 2, bend = 1 + rand() * 2.5;
      const bx = Math.cos(ba) * bend, bz = Math.sin(ba) * bend;
      const top = new THREE.Vector3(x + bx * 0.7, y + h, z + bz * 0.7);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, y, z), new THREE.Vector3(x + bx * 0.3, y + h * 0.4, z + bz * 0.3), new THREE.Vector3(x + bx, y + h * 0.8, z + bz), top]);
      stem.add(new THREE.TubeGeometry(curve, 14, 0.24, 6), new THREE.Vector3());
      stem.add(new THREE.IcosahedronGeometry(0.7, 0), new THREE.Vector3(x, y + 0.2, z), new THREE.Euler(), new THREE.Vector3(1, 0.6, 1));
      const eye = new THREE.Group();
      eye.position.copy(top);
      eye.scale.setScalar(0.8 + rand() * 0.5);
      eye.add(new THREE.Mesh(EYE_GEO.ball, sclera));
      const ir = new THREE.Mesh(EYE_GEO.iris, iris);
      ir.position.z = 0.97;
      eye.add(ir);
      const pupil = new THREE.Mesh(EYE_GEO.pupil, pupilMat);
      pupil.position.z = 0.985;
      eye.add(pupil);
      g.add(eye);
      const idle = new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 1.2, rand() * Math.PI * 2, 0));
      eye.quaternion.copy(idle);
      this.eyes.push({ root: eye, pupil, world: top.clone().add(at), idle, phase: rand() * 10 });
      p.cols.push({ x: at.x + x, z: at.z + z, r: 0.6, top: at.y + y + h });
    }
    g.add(stem.mesh(std({ color: 0x2c1438, roughness: 0.7, emissive: 0x12051c, emissiveIntensity: 0.6 })));
  }

  /** Colisão do jogador com as estruturas (cilindros verticais). */
  collide(pos: THREE.Vector3, radius: number, vel: THREE.Vector3) {
    for (const p of this.pieces) {
      if (Math.abs(pos.x - p.x) > p.r + 12 || Math.abs(pos.z - p.z) > p.r + 12) continue;
      for (const c of p.cols) {
        if (pos.y - radius > c.top) continue;
        const dx = pos.x - c.x, dz = pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + radius;
        if (d >= min || d < 1e-5) continue;
        const nx = dx / d, nz = dz / d;
        pos.x = c.x + nx * min;
        pos.z = c.z + nz * min;
        const into = vel.x * nx + vel.z * nz;
        if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
      }
    }
  }

  /** Scanner no monólito: na primeira vez, um fragmento do Anel e uma fala do ECO. */
  scanned(t: Target): boolean {
    const m = this.monolith;
    if (!m || t !== m) return false;
    const g = this.game, flag = `monolito:${m.planet}`;
    g.effects.burst(m.object.position, 0xa070ff, 40, 4, 1.2, 0.5);
    if (g.eco.flags.has(flag)) {
      g.hud.toast('Monólito: os símbolos se repetem. O mesmo sinal, de novo e de novo.', 'info');
      return true;
    }
    g.eco.flags.add(flag);
    g.inventory.add('fragmento_anel', 1);
    g.hud.toast('Monólito escaneado: um Fragmento do Anel se soltou da pedra', 'good');
    const lines: Record<string, string> = {
      cinza: 'Esses símbolos... são os mesmos do Anel Fantasma. Alguém esteve aqui muito antes de nós, Kael. Ou alguma coisa.',
      hydra: 'O monólito está quente. No meio do gelo. E a mensagem gravada nele é uma contagem. Não sei do quê.',
      vesper: 'A pedra pulsa no ritmo do Anel no céu. Como um coração. Vamos sair daqui antes que ele perceba a gente.',
    };
    g.eco.push('ECO', lines[m.planet] ?? lines.cinza, g.eco.glitch, '#c084fc');
    this.sound.sting(0.6);
    return true;
  }

  update(dt: number) {
    this.time += dt;
    const g = this.game, t = this.time;
    const head = g.camera.position;
    if (this.glyphMat && this.monolith) {
      const d = this.monolith.object.position.distanceTo(head);
      const near = 1 - THREE.MathUtils.smoothstep(d, 15, 60);
      const beat = 0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.9), 6);
      this.glyphMat.opacity = 0.25 + 0.35 * beat + near * 0.4 * (0.6 + 0.4 * Math.sin(t * 7.3));
      this.sound.hum(near);
    } else this.sound.hum(0);
    if (this.shard) {
      this.shard.rotation.y += dt * 0.6;
      this.shard.position.y += Math.sin(t * 1.3) * dt * 0.4;
    }
    // as luzes de emergência dos destroços ainda piscam
    for (const b of this.beacons) {
      const on = Math.sin(t * Math.PI * b.rate + b.phase) > 0.55 ? 1 : 0.12;
      b.mat.color.copy(b.base).multiplyScalar(on);
      b.halo.opacity = on > 0.5 ? 0.85 : 0;
    }
    // os talos olham para o jogador e as pupilas abrem quando ele chega perto
    for (const e of this.eyes) {
      const d = e.world.distanceTo(head);
      if (d < 80) {
        this.dummy.position.copy(e.world);
        this.dummy.lookAt(head);
        e.root.quaternion.slerp(this.dummy.quaternion, Math.min(1, dt * (d < 25 ? 8 : 2.5)));
      } else {
        e.root.quaternion.slerp(e.idle, Math.min(1, dt * 0.5));
        if (Math.sin(t * 0.3 + e.phase) > 0.995) e.idle.setFromEuler(new THREE.Euler((Math.random() - 0.5) * 1.2, Math.random() * 6.28, 0));
      }
      const wide = 1 - THREE.MathUtils.smoothstep(d, 6, 40);
      e.pupil.scale.x = 1 + wide * 2.2;
    }
    this.stalkers.update(dt);
  }
}
