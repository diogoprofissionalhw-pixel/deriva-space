import * as THREE from 'three';
import type { PlanetDef } from './planets';
import { ITEMS } from '../resources/items';

/**
 * Veios de minério enterrados. Nada fica solto em cima dos planetas: os minérios
 * estão embaixo da terra e só saem cavando (picareta ou sugador). Cada veio fica num
 * ponto fixo do mapa do planeta (sorteado pela semente do planeta, igual em todo
 * pouso e para a dupla), a 0,7–2,2 m de profundidade. Em cima dele, umas lascas
 * coloridas na terra dão a pista. Cavou até o fundo do veio: o minério aparece solto
 * no buraco e sai com o gancho. Veio tirado não volta (salvo por planeta).
 */
export const VEIN_ID0 = 50000;
/** Grade do sorteio (m, no mapa do planeta) e chance de veio em cada casa. */
const CELL = 16;
const CHANCE = 0.2;
/** Até onde (m do ponto de pouso) os veios são montados. */
const RANGE = 300;
/** Minérios raros: veios menores. */
const RARE = new Set(['cristal', 'nucleo']);

export interface Vein {
  /** Posição na lista (vira o id do recurso: `VEIN_ID0 + i`). */
  i: number;
  /** Casa da grade no mapa do planeta (estável entre pousos). */
  key: string;
  x: number; z: number;
  item: string;
  n: number;
  /** Quanto cavar (m) até o minério. */
  depth: number;
  exposed: boolean;
  taken: boolean;
}

/** O que o sorteio precisa do chão (a `Surface`). */
export interface VeinGround {
  seed: number;
  toMap(x: number, z: number): [number, number];
  fromMap(u: number, v: number): [number, number];
  /** null = dá para cavar ali (perto da nave, caverna, destroços e borda do mapa não). */
  groundBlock(x: number, z: number, r: number): string | null;
  heightAt(x: number, z: number): number;
  /** Quanto já foi cavado em (x, z) (m, negativo). */
  digOffset(x: number, z: number): number;
}

function hash(x: number, y: number, z: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483587);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function pickW(entries: [string, number][], r: number): string {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let k = r * total;
  for (const [v, w] of entries) { k -= w; if (k <= 0) return v; }
  return entries[0][0];
}

/** Brilho próprio na cor de cada instância (as lascas não somem na sombra). */
function glowByColor(mat: THREE.MeshStandardMaterial, k: number) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += diffuseColor.rgb * ${k.toFixed(2)};`);
  };
  return mat;
}

export class OreVeins {
  /** Veios já tirados, por planeta (casas da grade). */
  taken: Record<string, string[]> = {};
  /** Veios do pouso atual. */
  list: Vein[] = [];
  private planet = '';

  private takenSet(planet: string) { return new Set(this.taken[planet] ?? []); }

  /** Sorteia os veios em volta de (cx, cz) (mesma ordem para a dupla). */
  layout(g: VeinGround, p: PlanetDef, cx: number, cz: number) {
    this.planet = p.id;
    this.list = [];
    if (!p.minerios.length) return;
    const done = this.takenSet(p.id);
    const [cu, cv] = g.toMap(cx, cz);
    const i0 = Math.floor((cu - RANGE) / CELL), i1 = Math.ceil((cu + RANGE) / CELL);
    const j0 = Math.floor((cv - RANGE) / CELL), j1 = Math.ceil((cv + RANGE) / CELL);
    const salt = (g.seed * 31 + p.id.length * 7919) | 0;
    for (let ci = i0; ci <= i1; ci++) for (let cj = j0; cj <= j1; cj++) {
      const r = (k: number) => hash(ci, cj, salt + k * 104729);
      if (r(0) > CHANCE) continue;
      const u = (ci + 0.15 + r(1) * 0.7) * CELL, v = (cj + 0.15 + r(2) * 0.7) * CELL;
      const [x, z] = g.fromMap(u, v);
      if (Math.hypot(x - cx, z - cz) > RANGE) continue;
      if (g.groundBlock(x, z, 2.6)) continue;
      const item = pickW(p.minerios, r(3));
      const n = RARE.has(item) ? 1 + (r(4) < 0.35 ? 1 : 0) : 1 + Math.floor(r(4) * 2.6);
      const key = `${ci},${cj}`;
      this.list.push({ i: this.list.length, key, x, z, item, n, depth: 0.7 + r(5) * 1.5, exposed: false, taken: done.has(key) });
    }
  }

  /** Veio do recurso de id `id` (ou undefined). */
  byId(id: number) { return id >= VEIN_ID0 ? this.list[id - VEIN_ID0] : undefined; }

  /** Quem hospeda: o minério saiu do buraco (puxado pelo gancho). */
  take(v: Vein) {
    v.taken = true;
    const arr = (this.taken[this.planet] ??= []);
    if (!arr.includes(v.key)) arr.push(v.key);
  }

  /** Cavou fundo o bastante em cima do veio? */
  reached(g: VeinGround, v: Vein) {
    let d = g.digOffset(v.x, v.z);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; d = Math.min(d, g.digOffset(v.x + Math.cos(a) * 0.45, v.z + Math.sin(a) * 0.45)); }
    return d <= -v.depth;
  }

  /** Veio ainda enterrado perto de (x, z) (para a dica de quem está cavando). */
  buriedNear(x: number, z: number, r: number): Vein | null {
    for (const v of this.list) if (!v.exposed && !v.taken && Math.abs(v.x - x) < r && Math.abs(v.z - z) < r && Math.hypot(v.x - x, v.z - z) < r) return v;
    return null;
  }

  /**
   * Lascas coloridas na terra em cima dos veios ainda enterrados (a pista). Uma malha
   * só; somem quando o chão ali é cavado (como a decoração).
   */
  clues(g: VeinGround, rand: () => number): THREE.InstancedMesh | null {
    const veins = this.list.filter((v) => !v.taken && !v.exposed && g.digOffset(v.x, v.z) > -0.3);
    if (!veins.length) return null;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    geo.scale(1, 0.45, 0.8);
    const mat = glowByColor(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.3, flatShading: true }), 0.45);
    const per = 5;
    const mesh = new THREE.InstancedMesh(geo, mat, veins.length * per);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    let k = 0;
    for (const v of veins) {
      const base = new THREE.Color(ITEMS[v.item]?.cor ?? '#c9b8a8');
      for (let j = 0; j < per; j++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.9;
        const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
        const sz = 0.05 + rand() * 0.07;
        p.set(x, g.heightAt(x, z) + sz * 0.15, z);
        q.setFromEuler(e.set((rand() - 0.5) * 0.6, rand() * 6.28, (rand() - 0.5) * 0.6));
        mesh.setMatrixAt(k, m.compose(p, q, s.setScalar(sz)));
        const t = 0.8 + rand() * 0.35;
        mesh.setColorAt(k, c.setRGB(base.r * t, base.g * t, base.b * t));
        k++;
      }
    }
    mesh.count = k;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    return mesh;
  }

  save() { return this.taken; }

  load(v: unknown) {
    this.taken = {};
    if (!v || typeof v !== 'object') return;
    for (const [planet, keys] of Object.entries(v as Record<string, unknown>)) {
      if (!Array.isArray(keys)) continue;
      this.taken[planet] = keys.filter((k): k is string => typeof k === 'string' && /^-?\d+,-?\d+$/.test(k)).slice(0, 5000);
    }
  }
}
