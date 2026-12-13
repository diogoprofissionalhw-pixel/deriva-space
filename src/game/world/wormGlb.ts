import * as THREE from 'three';
import { modelSource } from '../resources/models';
import type { WormLook } from './deathWorm';

/**
 * Minhoca-rei feita pelo usuário no Blender (`minhoca.glb`, criatura `wrm`):
 * a gigante de 80 m em pose de descanso, nas convenções de `deathWorm.ts`
 * (y para cima, cabeça no osso 0 em z = 0, osso i em z = −i·S). A rei é a
 * gigante 1,4 vez maior (~112 m).
 *  - Corpo e poros: a pele de cada vértice pesa nos dois ossos mais perto pelo z.
 *  - Cabeça (`wrm_head`): elmo, lábio, garganta (virada para dentro de
 *    propósito), fundo aceso, chifres, tímpanos, tentáculos e as pétalas, que
 *    giram em x (0,55 fechada, −0,4 aberta), presa ao osso 0.
 *  - Sem materiais no arquivo: a cor vem do vértice e o alfa dela é a rugosidade.
 */
const K = 1.4;
const SRC = { R: 3.7, S: 2.963, bones: 28, petals: 4, tendrils: 3 };

export interface GlbWormParts {
  look: WormLook;
  body: THREE.BufferGeometry;
  pores: THREE.BufferGeometry;
  /** Molde da cabeça (já na escala da rei); cada minhoca usa uma cópia. */
  head: THREE.Object3D;
}

let parts: GlbWormParts | null = null;

/** As peças da rei a partir do arquivo (`base` = o visual procedural dela), ou null se ele não carregou. */
export function glbRei(base: WormLook): GlbWormParts | null {
  if (parts) return parts;
  const src = modelSource('minhoca');
  const body = src?.getObjectByName('wrm_body') as THREE.Mesh | undefined;
  const pores = src?.getObjectByName('wrm_pores') as THREE.Mesh | undefined;
  const head = src?.getObjectByName('wrm_head');
  if (!body?.isMesh || !pores?.isMesh || !head) return null;
  const L: WormLook = { ...base, R: SRC.R * K, S: SRC.S * K, bones: SRC.bones, petals: SRC.petals, tendrils: SRC.tendrils };
  const head2 = head.clone(true);
  head2.position.set(0, 0, 0);
  head2.scale.setScalar(K);
  parts = { look: L, body: skinned(body.geometry, L), pores: skinned(pores.geometry, L), head: head2 };
  return parts;
}

/** Cópia escalada com os pesos de osso (dois ossos mais perto pelo z, como o `SkinBuilder`). */
function skinned(src: THREE.BufferGeometry, L: WormLook) {
  const g = src.clone();
  g.scale(K, K, K);
  const p = g.attributes.position as THREE.BufferAttribute;
  const si = new Uint16Array(p.count * 4), sw = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const s = Math.max(0, -p.getZ(i));
    let b = Math.floor(s / L.S), t = s / L.S - b;
    if (b >= L.bones - 1) { b = L.bones - 1; t = 0; }
    si[i * 4] = b;
    si[i * 4 + 1] = Math.min(L.bones - 1, b + 1);
    sw[i * 4] = 1 - t;
    sw[i * 4 + 1] = t;
  }
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.computeBoundingSphere();
  return g;
}

/**
 * Material de cor por vértice em que o alfa da cor é a rugosidade (como no
 * Blender). Só para malhas com cor de 4 canais.
 */
export function vcolMat(params: THREE.MeshStandardMaterialParameters = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0.04, ...params });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n#ifdef USE_COLOR_ALPHA\nroughnessFactor *= vColor.a;\n#endif');
  };
  m.customProgramCacheKey = () => 'vcol-rough';
  return m;
}
