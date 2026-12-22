// Câmera de cima, inclinada (estilo The Sims): segue você, roda do mouse para zoom,
// botão direito ou do meio arrasta a vista. Sempre olhando para o norte.
import * as THREE from 'three';
import { PISO } from './planta.js';

const INCLINACAO = THREE.MathUtils.degToRad(52);
const PERTO = 7;
const LONGE = 92;

export function criarCamera(canvas) {
  const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 400);
  const alvo = new THREE.Vector3(-6, 0, 5);
  let dist = 26;
  let distDesejada = dist;
  let seguindo = null; // Vector3 de quem a câmera acompanha
  let destino = null; // ponto fixo (escolher alguém, sala de reunião)
  let arrastando = null;

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    distDesejada = THREE.MathUtils.clamp(distDesejada * Math.pow(1.12, Math.sign(e.deltaY)), PERTO, LONGE);
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 1 || e.button === 2) { arrastando = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!arrastando) return;
    // um pixel arrastado move o chão o quanto ele ocupa na tela
    const porPixel = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / canvas.clientHeight;
    alvo.x -= (e.clientX - arrastando[0]) * porPixel;
    alvo.z -= ((e.clientY - arrastando[1]) * porPixel) / Math.sin(INCLINACAO);
    arrastando = [e.clientX, e.clientY];
    seguindo = null;
    destino = null;
    limitar();
  });
  const soltar = () => { arrastando = null; };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);

  function limitar() {
    alvo.x = THREE.MathUtils.clamp(alvo.x, PISO.x0, PISO.x1);
    alvo.z = THREE.MathUtils.clamp(alvo.z, PISO.z0, PISO.z1);
  }

  function posicionar() {
    camera.position.set(alvo.x, alvo.y + Math.sin(INCLINACAO) * dist, alvo.z + Math.cos(INCLINACAO) * dist);
    camera.lookAt(alvo);
  }

  return {
    camera,
    get distancia() { return dist; },
    /** Acompanha um ponto (você andando). */
    seguir(p) { seguindo = p; destino = null; },
    /** Vai até um ponto e para ali; `zoom` opcional. */
    focar(p, zoom) { destino = p.clone(); seguindo = null; if (zoom) distDesejada = zoom; },
    /** O escritório inteiro na tela. */
    verTudo() {
      destino = new THREE.Vector3((PISO.x0 + PISO.x1) / 2, 0, (PISO.z0 + PISO.z1) / 2 - 1);
      seguindo = null;
      const meio = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      distDesejada = THREE.MathUtils.clamp(Math.max((PISO.x1 - PISO.x0) / 2 / meio / camera.aspect, (PISO.z1 - PISO.z0) / 2 / meio) * 1.12, PERTO, LONGE);
    },
    zoom(fator) { distDesejada = THREE.MathUtils.clamp(distDesejada * fator, PERTO, LONGE); },
    pular() { if (seguindo) alvo.copy(seguindo); else if (destino) alvo.copy(destino); alvo.y = 0; dist = distDesejada; posicionar(); },
    atualizar(dt) {
      const k = 1 - Math.exp(-dt * 5);
      const meta = seguindo ?? destino;
      if (meta) alvo.lerp(new THREE.Vector3(meta.x, 0, meta.z), k);
      dist += (distDesejada - dist) * k;
      posicionar();
    },
  };
}
