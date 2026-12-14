import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Pacote Vesper 2.0 (feito no Blender pelo usuário): céu 360°, kit de cogumelos,
 * rochas, musgo e cristais, 14 frutos e a fauna animada. Tudo opcional: cada
 * arquivo só existe quando o asset dele está hospedado no Lovable
 * (`src/assets/vesper_*.asset.json`); sem ele, Vesper usa a versão procedural.
 * Carrega em segundo plano depois que o jogo abre (ver `startVesperPack`).
 */
const files = import.meta.glob<{ url: string }>('/src/assets/vesper_*.asset.json', { eager: true, import: 'default' });
const url = (name: string) => files[`/src/assets/${name}.asset.json`]?.url ?? null;

export type FaunaId = 'escorpiao' | 'cacador' | 'escaravelho' | 'paco';
const FAUNA: FaunaId[] = ['escorpiao', 'cacador', 'escaravelho', 'paco'];

/** Uma peça do kit já assada: uma malha por material, no espaço da peça (pé em y = 0). */
export type KitPart = [THREE.BufferGeometry, THREE.Material];

export const vesperPack = {
  /** Céu de fundo (equiretangular, já com o tom do jogo: sRGB pronto para a tela). */
  sky: null as THREE.Texture | null,
  /** Céu em HDR para a luz e os reflexos (`scene.environment` via PMREM). */
  env: null as THREE.DataTexture | null,
  kit: new Map<string, KitPart[]>(),
  fruits: new Map<string, THREE.Object3D>(),
  fauna: new Map<FaunaId, GLTF>(),
};

let started: Promise<void> | null = null;

/** Começa a carregar (uma vez só); a promessa nunca falha (falha vira aviso). */
export function startVesperPack(): Promise<void> {
  return (started ??= load());
}

/** Algum arquivo do pacote está hospedado? */
export const vesperPackListed = () => Object.keys(files).length > 0;

async function load() {
  const gltf = new GLTFLoader();
  const job = async (name: string, fn: (u: string) => Promise<void>) => {
    const u = url(name);
    if (!u) return;
    try { await fn(u); } catch (e) { console.warn(`Vesper 2.0: ${name} não carregou`, e); }
  };
  await Promise.all([
    job('vesper_ceu.jpg', async (u) => {
      const t = await new THREE.TextureLoader().loadAsync(u);
      // os bytes vão direto para a tela (o céu não passa pelo tom do renderizador)
      t.colorSpace = THREE.NoColorSpace;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      vesperPack.sky = t;
    }),
    job('vesper_env_1k.hdr', async (u) => {
      const t = await new RGBELoader().loadAsync(u);
      t.mapping = THREE.EquirectangularReflectionMapping;
      vesperPack.env = t;
    }),
    job('vesper_kit.glb', async (u) => {
      const g = await gltf.loadAsync(u);
      for (const root of g.scene.children) vesperPack.kit.set(root.name.replace(/^vk_/, ''), bake(root));
    }),
    job('vesper_frutos.glb', async (u) => {
      const g = await gltf.loadAsync(u);
      for (const root of [...g.scene.children]) vesperPack.fruits.set(root.name.replace(/^fru_/, ''), root);
    }),
    ...FAUNA.map((id) => job(`vesper_${id}.glb`, async (u) => { vesperPack.fauna.set(id, await gltf.loadAsync(u)); })),
  ]);
}

/**
 * Junta as malhas de uma peça por material (com a posição de cada uma já aplicada):
 * cada material vira uma `InstancedMesh` (uma chamada de desenho) na decoração.
 */
function bake(root: THREE.Object3D): KitPart[] {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const m = new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const geo = mesh.geometry.clone().applyMatrix4(m);
    const add = (mat: THREE.Material, g: THREE.BufferGeometry) => {
      let list = byMat.get(mat);
      if (!list) byMat.set(mat, (list = []));
      list.push(g);
    };
    if (mats.length === 1 || !geo.groups.length) add(mats[0], geo);
    else for (const gr of geo.groups) {
      const part = geo.index ? geo.toNonIndexed() : geo.clone();
      part.setDrawRange(0, Infinity);
      const sub = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(part.attributes)) {
        const arr = (a.array as Float32Array).slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize);
        sub.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
      }
      add(mats[gr.materialIndex ?? 0], sub);
    }
  });
  const out: KitPart[] = [];
  for (const [mat, geos] of byMat) {
    // só os atributos que todas têm (senão a junção falha)
    const keys = Object.keys(geos[0].attributes).filter((k) => geos.every((g) => g.attributes[k]));
    const clean = geos.map((g) => {
      const c = g.index ? g.toNonIndexed() : g;
      for (const k of Object.keys(c.attributes)) if (!keys.includes(k)) c.deleteAttribute(k);
      c.morphAttributes = {};
      return c;
    });
    const merged = clean.length === 1 ? clean[0] : mergeGeometries(clean);
    if (merged) { merged.computeBoundingSphere(); out.push([merged, mat]); }
  }
  return out;
}

/** Cópia de um fruto do pacote, apoiada em y = 0 (como os modelos de item; o talo prende no topo). */
export function packFruit(id: string): THREE.Group | null {
  const src = vesperPack.fruits.get(id);
  if (!src || id === 'talo') return null;
  const c = src.clone(true);
  c.position.set(0, 0, 0);
  c.updateMatrixWorld(true);
  c.position.y = -new THREE.Box3().setFromObject(c).min.y;
  const g = new THREE.Group();
  g.add(c);
  return g;
}
