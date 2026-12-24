import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { vesperPack, type FaunaId } from '../resources/vesperPack';
import { collectMats, type Rig, type RigState } from './creatureModels';
import { detailFauna, skinTime } from './vesperSkin';

/**
 * Bichos de Vesper 2.0 feitos no Blender (`vesper_<bicho>.glb`): malha com
 * esqueleto e animações no lugar (o jogo move o bicho). A animação sai do que o
 * bicho está fazendo: parado, andando ou correndo (no ritmo da velocidade), o
 * golpe quando ataca e um "modo" para o resto (comer, cavar, defesa, bote, morrer).
 */
export interface FaunaState extends RigState {
  /** Animação forçada (nome do clipe), ou nada para andar/parar/atacar. */
  mode?: string;
}

/** Ritmo de cada bicho: velocidade do clipe de andar e de correr (m/s) e o clipe de golpe. */
const GAIT: Record<FaunaId, { walk: number; run: number; runClip: string; attack: string }> = {
  escorpiao: { walk: 1.74, run: 4, runClip: 'andar', attack: 'ferroar' },
  cacador: { walk: 1.8, run: 8.3, runClip: 'correr', attack: 'morder' },
  escaravelho: { walk: 0.86, run: 3, runClip: 'andar', attack: 'investir' },
  paco: { walk: 1.4, run: 7, runClip: 'trotar', attack: 'alerta' },
};

/** Clipes que tocam uma vez só e param no fim. */
const ONCE = new Set(['ferroar', 'morder', 'investir', 'bote', 'morrer', 'pincar', 'alerta']);

export function hasFauna(id: FaunaId) { return vesperPack.fauna.has(id); }

export function faunaRig(id: FaunaId): Rig | null {
  const gltf = vesperPack.fauna.get(id);
  if (!gltf) return null;
  detailFauna(id, gltf.scene);
  const root = new THREE.Group();
  const body = cloneSkinned(gltf.scene) as THREE.Object3D;
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; }
  });
  root.add(body);
  const mixer = new THREE.AnimationMixer(body);
  const clip = (name: string) => gltf.animations.find((a) => a.name === name || a.name.endsWith(`_${name}`) || a.name.endsWith(`|${name}`)) ?? null;
  const actions = new Map<string, THREE.AnimationAction>();
  const action = (name: string) => {
    let a = actions.get(name);
    if (!a) {
      const c = clip(name);
      if (!c) return null;
      a = mixer.clipAction(c);
      if (ONCE.has(name)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      actions.set(name, a);
    }
    return a;
  };
  const gait = GAIT[id];
  let cur: THREE.AnimationAction | null = null, curName = '', wasAtk = false;
  const play = (name: string, restart = false) => {
    const a = action(name) ?? action('parado');
    if (!a) return null;
    if (a !== cur || restart) {
      a.reset().play();
      if (cur && cur !== a) a.crossFadeFrom(cur, 0.2, false);
      cur = a;
      curName = name;
    }
    return a;
  };
  play('parado');
  return {
    root,
    mats: collectMats(root),
    update(dt: number, s: FaunaState) {
      const atk = s.attack > 0;
      let a: THREE.AnimationAction | null;
      if (s.mode) a = play(s.mode, s.mode !== curName && ONCE.has(s.mode));
      else if (atk) a = play(gait.attack, !wasAtk);
      else if (s.speed > gait.walk * 1.6 && gait.runClip !== 'andar') { a = play(gait.runClip); if (a) a.timeScale = THREE.MathUtils.clamp(s.speed / gait.run, 0.5, 1.6); }
      else if (s.speed > 0.15) { a = play('andar'); if (a) a.timeScale = THREE.MathUtils.clamp(s.speed / gait.walk, 0.5, 2.5); }
      else { a = play('parado'); if (a) a.timeScale = 1; }
      wasAtk = atk;
      skinTime.value = performance.now() / 1000;
      mixer.update(dt);
    },
  };
}
