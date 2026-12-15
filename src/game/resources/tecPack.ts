import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Pacote "Tecnologia de Vesper" (modelos do usuário feitos no Blender):
 * baú de expedição verde, caixa de suprimentos laranja (as duas com a animação
 * `abrir`) e a chama de propulsão (`chama`, em loop). Tudo opcional: só carrega o
 * que tiver asset hospedado (`src/assets/tec_*.asset.json`); sem ele o jogo usa os
 * modelos procedurais de antes.
 */
const files = import.meta.glob<{ url: string }>('/src/assets/tec_*.asset.json', { eager: true, import: 'default' });
const url = (name: string) => files[`/src/assets/${name}.asset.json`]?.url ?? null;

export const tecPack = {
  bau: null as GLTF | null,
  caixa: null as GLTF | null,
  chama: null as GLTF | null,
};

let started: Promise<void> | null = null;

/** Começa a carregar (uma vez só); nunca falha (falha vira aviso). */
export function startTecPack(): Promise<void> {
  return (started ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all((['bau', 'caixa', 'chama'] as const).map(async (k) => {
      const u = url(`tec_${k}.glb`);
      if (!u) return;
      try { tecPack[k] = await loader.loadAsync(u); } catch (e) { console.warn(`Tecnologia de Vesper: tec_${k}.glb não carregou`, e); }
    }));
  })());
}

export interface TecChest {
  root: THREE.Group;
  /** Abre de 0 (fechado) a 1 (aberto), tocando a animação `abrir` no ponto certo. */
  scrub(k: number): void;
  /** Malha do corpo (para a mira). */
  pick: THREE.Object3D;
  /** Luz da trava (âmbar fechado, verde aberto, vermelha travada). */
  lamp: THREE.MeshBasicMaterial;
  /** Grupo da tampa (para pôr neve em cima). */
  lid: THREE.Object3D;
}

/**
 * Baú ou caixa do pacote, já na escala dos baús das naves (~1,25 m de largura).
 * A luz da trava é o visor do fecho (baú) ou uma lâmpada nova no meio da frente (caixa).
 */
export function tecChest(which: 'bau' | 'caixa', snowy: boolean, snow: () => THREE.Material): TecChest | null {
  const g = tecPack[which];
  if (!g) return null;
  const root = new THREE.Group();
  const body = g.scene.clone(true);
  root.add(body);
  body.scale.setScalar(which === 'bau' ? 0.72 : 0.86);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false });
  let pick: THREE.Object3D = body, lid: THREE.Object3D = body;
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (o.name === 'HINGE_tampa') lid = o;
    if (!m.isMesh) return;
    m.castShadow = true;
    if (/_corpo$/.test(m.name) || /_corpo$/.test(m.parent?.name ?? '')) pick = m;
    // o visor do fecho vira a luz da trava
    if (Array.isArray(m.material)) m.material = m.material.map((x) => (x.name === 'M_bau_tela' ? lamp : x));
    else if (m.material.name === 'M_bau_tela') m.material = lamp;
  });
  if (which === 'caixa') {
    const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.02), lamp);
    l.position.set(0, 0.5, 0.405);
    body.add(l);
  }
  if (snowy) {
    // montinho de neve achatado no meio da tampa (no espaço da dobradiça de trás)
    const bau = which === 'bau';
    const geo = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) * (0.7 + 0.3 * Math.sin(pos.getX(i) * 7 + pos.getZ(i) * 5) ** 2));
    geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, snow());
    s.scale.set(bau ? 0.72 : 0.5, bau ? 0.07 : 0.06, bau ? 0.4 : 0.3);
    s.position.set(0.05, bau ? 0.14 : 0.115, bau ? 0.5 : 0.4);
    lid.add(s);
  }
  const mixer = new THREE.AnimationMixer(body);
  const clip = THREE.AnimationClip.findByName(g.animations, 'abrir') ?? g.animations[0];
  const act = clip ? mixer.clipAction(clip) : null;
  if (act) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play(); act.paused = true; }
  let last = -1;
  const scrub = (k: number) => {
    if (!act || !clip || Math.abs(k - last) < 1e-4) return;
    last = k;
    act.time = Math.min(clip.duration - 1e-4, k * clip.duration);
    mixer.update(0);
  };
  scrub(0);
  return { root, scrub, pick, lamp, lid };
}

/**
 * Chama do pacote para o propulsor: cópia com mistura aditiva (fogo soma luz),
 * virada para +z (o jato do propulsor sai para +z). `set(thrust, dt)` liga, estica
 * e anima; com potência zero some.
 */
export function tecFlame(): { root: THREE.Group; set(thrust: number, dt: number): void } | null {
  const g = tecPack.chama;
  if (!g) return null;
  const root = new THREE.Group();
  const f = g.scene.clone(true);
  f.rotation.y = Math.PI;
  root.add(f);
  f.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
      const c = x.clone();
      c.blending = THREE.AdditiveBlending;
      c.depthWrite = false;
      c.transparent = true;
      return c;
    });
    m.material = Array.isArray(m.material) ? mats : mats[0];
    m.frustumCulled = false;
  });
  const mixer = new THREE.AnimationMixer(f);
  const clip = THREE.AnimationClip.findByName(g.animations, 'chama') ?? g.animations[0];
  if (clip) mixer.clipAction(clip).play();
  return {
    root,
    set(thrust: number, dt: number) {
      root.visible = thrust > 0.02;
      if (!root.visible) return;
      // marcha lenta 0,3 → cheio 1 → turbo 1,4 no comprimento
      root.scale.set(0.85 + thrust * 0.3, 0.85 + thrust * 0.3, 0.3 + thrust * 1.0);
      mixer.update(dt);
    },
  };
}
