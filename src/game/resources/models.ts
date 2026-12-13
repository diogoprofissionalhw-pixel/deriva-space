import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import ouroAsset from '@/assets/ouro.glb.asset.json';
const ouroUrl = ouroAsset.url;
import icebergAsset from '@/assets/iceberg.glb.asset.json';
const icebergUrl = icebergAsset.url;
import motorAsset from '@/assets/motor.glb.asset.json';
const motorUrl = motorAsset.url;

/**
 * Modelos 3D prontos (low-poly, convertidos para GLB e normalizados):
 * altura ou maior medida = 1; 'base' = apoiado em y=0, 'centro' = na origem.
 * Créditos e licenças no README.
 */
/**
 * Minhoca-rei de Cinza (modelo do usuário, feito no Blender: `minhoca.glb`).
 * Opcional: enquanto o arquivo não estiver hospedado no Lovable, a rei usa o
 * modelo procedural (`deathWorm.ts`).
 */
const optional = import.meta.glob<{ url: string }>('/src/assets/minhoca.glb.asset.json', { eager: true, import: 'default' });
const minhocaUrl = Object.values(optional)[0]?.url ?? null;

const URLS: Record<'ouro' | 'iceberg' | 'motor' | 'minhoca', string | null> = { ouro: ouroUrl, iceberg: icebergUrl, motor: motorUrl, minhoca: minhocaUrl };
export type ModelId = keyof typeof URLS;

const cache = new Map<ModelId, THREE.Object3D>();

/** Carrega todos os modelos (antes de criar o jogo). Falhas viram aviso: o jogo usa a versão procedural. */
export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader();
  await Promise.all(Object.entries(URLS).map(async ([id, url]) => {
    if (!url) return;
    try {
      const gltf = await loader.loadAsync(url);
      cache.set(id as ModelId, gltf.scene);
    } catch (e) {
      console.warn(`Modelo ${id} não carregou:`, e);
    }
  }));
}

export function hasModel(id: ModelId) { return cache.has(id); }

/** O modelo carregado, sem copiar (para ler as malhas; não mexa nele). */
export function modelSource(id: ModelId): THREE.Object3D | null { return cache.get(id) ?? null; }

/**
 * Cópia do modelo. `tint` multiplica a cor de todos os materiais (ou só dos
 * materiais citados por nome); materiais são clonados quando há ajuste.
 */
export function model(id: ModelId, opts: { tint?: number | Record<string, number>; edit?: (m: THREE.MeshStandardMaterial) => void } = {}): THREE.Group | null {
  const src = cache.get(id);
  if (!src) return null;
  const g = new THREE.Group();
  const copy = src.clone(true);
  if (opts.tint !== undefined || opts.edit) {
    copy.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = (mesh.material as THREE.MeshStandardMaterial).clone();
      const t = typeof opts.tint === 'number' ? opts.tint : opts.tint?.[m.name];
      if (t !== undefined) m.color.multiply(new THREE.Color(t));
      opts.edit?.(m);
      mesh.material = m;
    });
  }
  g.add(copy);
  return g;
}
