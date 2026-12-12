// Câmera em órbita com vistas prontas. (A primeira pessoa chega na fase 4.)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ANDARES, CENTRO_X } from './predio3d.js';

export const VISTAS = [['geral', 'Visão geral'], ['cobertura', 'Cobertura'], ['marketing', 'Marketing'], ['qa', 'QA'], ['terreo', 'Térreo']];

export function criarCamera(canvas) {
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 500);
  const orbita = new OrbitControls(camera, canvas);
  orbita.enableDamping = true;
  orbita.maxPolarAngle = Math.PI * 0.49;
  orbita.minDistance = 4;
  orbita.maxDistance = 140;
  let destino = null;
  orbita.addEventListener('start', () => { destino = null; });

  function ir(vista, pular = false) {
    // distância em que o prédio cabe na largura e na altura da tela
    const meio = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const geral = vista === 'geral';
    const largura = 36;
    const altura = geral ? 27 : 8;
    const dist = Math.max(largura / 2 / meio / camera.aspect, altura / 2 / meio) + 4;
    const alvo = new THREE.Vector3(CENTRO_X, geral ? 11.4 : ANDARES[vista] + 2.6, -1);
    const elev = geral ? 0.03 : 0.2;
    const pos = alvo.clone().add(new THREE.Vector3(0, Math.sin(elev) * dist, Math.cos(elev) * dist));
    destino = { pos, alvo };
    if (pular) { camera.position.copy(pos); orbita.target.copy(alvo); destino = null; }
  }

  function focar(p) {
    const alvo = new THREE.Vector3(p.x, p.y + 2.5, -2);
    destino = { alvo, pos: alvo.clone().add(new THREE.Vector3(0, 2, 12)) };
  }

  /** A sala de reunião, um pouco de cima para as duas fileiras aparecerem. */
  function verSala(pular = false) {
    const meio = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const dist = Math.max(16 / 2 / meio / camera.aspect, 9 / 2 / meio) + 3;
    const alvo = new THREE.Vector3(7.9, 1.6, -2.3);
    const pos = alvo.clone().add(new THREE.Vector3(0, Math.sin(0.6) * dist, Math.cos(0.6) * dist));
    destino = { pos, alvo };
    if (pular) { camera.position.copy(pos); orbita.target.copy(alvo); destino = null; }
  }

  return {
    camera,
    ir,
    focar,
    verSala,
    atualizar(dt) {
      if (destino) {
        const k = 1 - Math.exp(-dt * 6);
        camera.position.lerp(destino.pos, k);
        orbita.target.lerp(destino.alvo, k);
        if (camera.position.distanceTo(destino.pos) < 0.05) destino = null;
      }
      orbita.update();
    },
  };
}
