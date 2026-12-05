import * as THREE from 'three';
import type { Game } from '../core/Game';
import type { Surface } from './Surface';
import type { Target, TargetSource } from './targets';
import type { PlanetDef } from './planets';
import { Merge, rock, mulberry, segDist, std, type Piece } from './relicKit';
import { buildFreighter, buildScrapPile, buildShuttle, chestModel, rollLoot, type ShipInfo, type WreckHost } from './shipwrecks';
import { shadeObject } from './caveLight';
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
/** Baú de nave (Hydra). */
export interface WreckChest { id: string; lid: THREE.Object3D; lamp: THREE.MeshBasicMaterial; loot: [string, number][]; open: boolean; t: number }
interface Eye { root: THREE.Object3D; pupil: THREE.Object3D; world: THREE.Vector3; idle: THREE.Quaternion; phase: number }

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
  private flickers: { mat: THREE.MeshBasicMaterial; base: THREE.Color; phase: number }[] = [];
  private chests: WreckChest[] = [];
  private chestPicks: THREE.Object3D[] = [];
  private blockers: THREE.Object3D[] = [];
  /** Naves por onde se anda (Hydra): o escuro de dentro e os sustos. */
  private ships: { at: THREE.Vector3; info: ShipInfo }[] = [];
  private creakT = 4;
  private knockT = 3;
  private sosT = 2;
  private metBodies = new Set<string>();
  private planetId = '';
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
    this.planetId = p.id;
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
      const host = this.wreckHost();
      if ((c = at(95, 240, 50))) buildFreighter(host, c, rand);
      for (let i = 0; i < 3; i++) if ((c = at(45, 330, 16))) buildShuttle(host, c, rand);
      for (let i = 0; i < 7; i++) if ((c = at(30, 360, 10))) buildScrapPile(host, c, rand);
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
    this.flickers = [];
    this.chests = [];
    this.chestPicks = [];
    this.blockers = [];
    this.ships = [];
    this.metBodies.clear();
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

  private piece(at: THREE.Vector3, r: number): { g: THREE.Group; p: Piece; ground: (lx: number, lz: number) => number; mesh: (lx: number, lz: number) => number } {
    const g = new THREE.Group();
    g.position.copy(at);
    this.root.add(g);
    const p: Piece = { x: at.x, z: at.z, r, cols: [], walls: [], clear: [] };
    this.pieces.push(p);
    return { g, p, ground: (lx, lz) => this.surface.heightAt(at.x + lx, at.z + lz) - at.y, mesh: (lx, lz) => this.surface.meshHeightAt(at.x + lx, at.z + lz) - at.y };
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

  // ─── Naves caídas no gelo (Hydra), ver `shipwrecks.ts` ───────────────
  private wreckHost(): WreckHost {
    return {
      piece: (at, r) => this.piece(at, r),
      caveFree: (at, lx, lz) => { const cs = this.surface.caveAt(at.x + lx, at.z + lz); return !(cs && (cs.m > 0.001 || cs.hm > 0.001)); },
      beacon: (g, pos, color, rand) => this.beacon(g, pos, color, rand),
      chest: (g, pos, yaw, snowy) => this.addChest(g, pos, yaw, !!snowy),
      flicker: (mat) => this.flickers.push({ mat, base: mat.color.clone(), phase: Math.random() * 10 }),
      blocker: (mesh) => this.blockers.push(mesh),
      ship: (at, info) => this.ships.push({ at: at.clone(), info }),
    };
  }

  /** Baú de nave: o conteúdo vem da semente do lugar (igual para todos). */
  private addChest(g: THREE.Group, pos: THREE.Vector3, yaw: number, snowy: boolean) {
    const m = chestModel(snowy);
    m.root.position.copy(pos);
    m.root.rotation.y = yaw;
    g.add(m.root);
    // dentro da nave o baú fica no escuro (só a luz da trava brilha)
    shadeObject(m.root).value = this.shelter(g.position.x + pos.x, g.position.y + pos.y + 0.5, g.position.z + pos.z);
    const id = `${this.planetId}:${this.surface.site}:${this.chests.length}`;
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
    const open = this.game.eco.flags.has(`bau:${id}`);
    const c: WreckChest = { id, lid: m.lid, lamp: m.lamp, loot: rollLoot(mulberry(h)), open, t: open ? 1 : 0 };
    m.pick.userData.chest = c;
    this.chestPicks.push(m.pick);
    this.chests.push(c);
  }

  /** Baú de nave na mira (até onde o raio alcança). */
  aimChest(ray: THREE.Raycaster): WreckChest | null {
    if (!this.chestPicks.length) return null;
    const hit = ray.intersectObjects(this.chestPicks, false)[0];
    if (!hit) return null;
    const far = ray.far;
    ray.far = hit.distance;
    const wall = ray.intersectObjects(this.blockers, false)[0];
    ray.far = far;
    return wall ? null : (hit.object.userData.chest as WreckChest);
  }

  /** Abre o baú e põe os itens no inventário de quem abriu (quem hospeda decide). */
  loot(id: string): [string, number][] | null {
    const c = this.chests.find((k) => k.id === id);
    if (!c || c.open) return null;
    c.open = true;
    this.game.eco.flags.add(`bau:${id}`);
    for (const [it, n] of c.loot) this.game.inventory.add(it, n);
    return c.loot;
  }

  /** Para a rede: quais baús daqui já foram abertos. */
  lootedIdx() { return this.chests.flatMap((c, i) => (c.open ? [i] : [])); }
  mirrorLooted(idx: number[]) { for (const i of idx) { const c = this.chests[i]; if (c) c.open = true; } }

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

  /** Luz do dia num ponto, por causa do casco das naves caídas (1 = fora de qualquer nave). */
  shelter(x: number, y: number, z: number): number {
    let o = 1;
    for (const s of this.ships) {
      const lx = x - s.at.x, lz = z - s.at.z, r = s.info.r + 6;
      if (lx * lx + lz * lz > r * r) continue;
      o = Math.min(o, s.info.occ(lx, y - s.at.y, lz));
    }
    return o;
  }

  /** Alguma estrutura (monólitos, ossada, colunas, naves) a menos de `margin` m de (x, z)? */
  near(x: number, z: number, margin: number) {
    return this.pieces.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + margin);
  }

  /** O ponto cai dentro de uma nave caída (a decoração e os recursos do chão desviam)? */
  blocked(x: number, z: number, pad = 0) {
    for (const p of this.pieces) {
      if (!p.clear.length || Math.abs(x - p.x) > p.r + 20 || Math.abs(z - p.z) > p.r + 20) continue;
      for (const c of p.clear) if (segDist(x, z, c.x1, c.z1, c.x2, c.z2) < c.r + pad) return true;
    }
    return false;
  }

  /** Colisão do jogador com as estruturas (cilindros verticais e paredes das naves). */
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
      // paredes das naves: empurra para fora do segmento (dá para andar por dentro)
      for (const w of p.walls) {
        if (pos.y - radius > w.top) continue;
        const ex = w.x2 - w.x1, ez = w.z2 - w.z1, L2 = ex * ex + ez * ez;
        const k = L2 > 1e-9 ? Math.max(0, Math.min(1, ((pos.x - w.x1) * ex + (pos.z - w.z1) * ez) / L2)) : 0;
        const cx = w.x1 + ex * k, cz = w.z1 + ez * k;
        let dx = pos.x - cx, dz = pos.z - cz;
        const min = w.r + radius;
        let d = Math.hypot(dx, dz);
        if (d >= min) continue;
        if (d < 1e-5) { const l = Math.sqrt(L2) || 1; dx = -ez / l; dz = ex / l; d = 1; }
        const nx = dx / d, nz = dz / d;
        pos.x = cx + nx * min;
        pos.z = cz + nz * min;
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
    // baús: a tampa abre devagar; a trava fica âmbar até alguém abrir
    for (const c of this.chests) {
      if (c.open && c.t < 1) c.t = Math.min(1, c.t + dt * 2.2);
      c.lid.rotation.x = -1.95 * (1 - Math.pow(1 - c.t, 3));
      if (c.open) c.lamp.color.setHex(0x1d5a2a);
      else c.lamp.color.setRGB(1, 0.6, 0.08).multiplyScalar(0.65 + 0.35 * Math.sin(t * 3));
    }
    // luzes de dentro das naves falham de vez em quando
    for (const fl of this.flickers) {
      const off = Math.sin(t * 1.7 + fl.phase) > 0.9 && Math.sin(t * 31 + fl.phase * 7) > 0;
      fl.mat.color.copy(fl.base).multiplyScalar(off ? 0.15 : 1);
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
    if (this.ships.length) this.haunt(dt);
    this.stalkers.update(dt);
  }

  /** -1 (esquerda) a 1 (direita): de que lado da câmera fica o ponto. */
  private panTo(x: number, z: number) {
    const cam = this.game.camera, r = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz) || 1;
    return THREE.MathUtils.clamp((r.x * dx + r.z * dz) / d, -1, 1) * 0.8;
  }

  /** Registro de voz de um tripulante (uma vez por jogo). */
  private record(flag: string, who: string, text: string) {
    const g = this.game;
    if (g.eco.flags.has(flag)) return;
    g.eco.flags.add(flag);
    if (g.eco.passive) g.hud.toast(`${who}: “${text}”`, 'warn', 9000);
    else g.eco.push(who, text, 0.2, '#ff7a66');
    this.sound.sting(0.3);
  }

  /**
   * Naves de Hydra: o metal range, alguma coisa bate do outro lado da
   * escotilha soldada, o rádio do cargueiro ainda pede socorro em código e os
   * últimos registros da tripulação tocam quando se chega perto.
   */
  private haunt(dt: number) {
    const g = this.game, head = g.camera.position, snd = this.sound;
    const inside = this.shelter(head.x, head.y, head.z) < 0.6;
    let near = Infinity;
    this.creakT -= dt;
    this.knockT -= dt;
    this.sosT -= dt;
    for (const [si, s] of this.ships.entries()) {
      const at = s.at, info = s.info;
      const dist = (p: THREE.Vector3) => Math.hypot(head.x - at.x - p.x, head.y - at.y - p.y, head.z - at.z - p.z);
      const dc = Math.hypot(head.x - at.x, head.z - at.z);
      near = Math.min(near, dc - info.r * (info.big ? 0.45 : 0.4));
      info.bodies.forEach((b, i) => {
        const key = `${si}:${i}`;
        if (!this.metBodies.has(key) && dist(b) < 3.2) { this.metBodies.add(key); snd.sting(0.4); }
      });
      if (info.hatch) {
        const d = dist(info.hatch);
        if (d < 15 && this.knockT <= 0) {
          this.knockT = 5 + Math.random() * 6;
          snd.knock(0.95 * Math.pow(1 - d / 15, 1.3), 2 + Math.floor(Math.random() * 3), this.panTo(at.x + info.hatch.x, at.z + info.hatch.z));
        }
        if (d < 3.6) this.record('kestrel:escotilha', '🎙 Kestrel-9 · engenheira Inês', 'Soldei a escotilha da sala dos motores com ele do outro lado. Se ouvir batidas, não responda. Ele aprende o ritmo.');
      }
      if (info.screen && dist(info.screen) < 3) {
        this.record('kestrel:tela', '🎙 Kestrel-9 · capitão Doran', 'Dia 27. O sinal de socorro continua no ar e ninguém responde. A Inês jura que ouviu alguém chamando o nome dela lá do porão. Com a minha voz. Eu estava aqui na cabine.');
      }
      if (info.trailEnd && dist(info.trailEnd) < 3.5 && !g.eco.flags.has('kestrel:pegadas')) {
        g.eco.flags.add('kestrel:pegadas');
        g.hud.toast('As pegadas acabam aqui. Não voltam, não continuam.', 'warn', 5000);
        snd.sting(0.25);
      }
      // o rádio do cargueiro: · · · — — — · · · baixinho, de tempos em tempos
      if (info.big && dc < 95 && this.sosT <= 0) {
        this.sosT = 11 + Math.random() * 5;
        const k = inside ? 0.5 : 0.32 * (1 - dc / 95);
        snd.sos(k, this.panTo(at.x, at.z));
      }
    }
    if (this.sosT <= 0) this.sosT = 3;
    if (this.knockT <= 0) this.knockT = 2;
    // o metal rangendo com o frio (dentro bem mais alto)
    if (this.creakT <= 0) {
      this.creakT = 5 + Math.random() * 10;
      const k = inside ? 0.55 : 0.4 * (1 - THREE.MathUtils.smoothstep(near, 0, 30));
      if (k > 0.03) snd.creak(k, Math.random() * 1.6 - 0.8);
    }
  }
}
