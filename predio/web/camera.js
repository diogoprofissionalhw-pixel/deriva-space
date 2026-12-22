// Câmera em órbita: arrastar com o botão esquerdo move a vista, o direito (ou o do meio) gira,
// a rodinha dá zoom. Ela enquadra o prédio inteiro ou um andar ocupando a maior parte da tela.
import * as THREE from 'three';

const PERTO = 4;
const LONGE = 140;
const MIN_INCL = THREE.MathUtils.degToRad(12);
const MAX_INCL = THREE.MathUtils.degToRad(86);

export function criarCamera(canvas) {
  const camera = new THREE.PerspectiveCamera(34, 1, 0.3, 1200);
  const atual = { alvo: new THREE.Vector3(0, 4, 0), giro: -0.5, incl: 0.45, dist: 60 };
  const meta = { alvo: atual.alvo.clone(), giro: atual.giro, incl: atual.incl, dist: atual.dist };
  let arrasto = null; // { botao, x, y }
  let movido = 0;

  const limitar = () => {
    meta.dist = THREE.MathUtils.clamp(meta.dist, PERTO, LONGE);
    meta.incl = THREE.MathUtils.clamp(meta.incl, MIN_INCL, MAX_INCL);
    meta.alvo.x = THREE.MathUtils.clamp(meta.alvo.x, -60, 60);
    meta.alvo.z = THREE.MathUtils.clamp(meta.alvo.z, -60, 60);
    meta.alvo.y = THREE.MathUtils.clamp(meta.alvo.y, -1, 14);
  };

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    meta.dist *= Math.pow(1.12, Math.sign(e.deltaY));
    limitar();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    arrasto = { botao: e.button, x: e.clientX, y: e.clientY };
    movido = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!arrasto) return;
    const dx = e.clientX - arrasto.x;
    const dy = e.clientY - arrasto.y;
    arrasto.x = e.clientX;
    arrasto.y = e.clientY;
    movido += Math.abs(dx) + Math.abs(dy);
    if (movido < 4) return; // um clique com a mão tremendo não move nada
    if (arrasto.botao === 0) {
      // move o ponto de vista no plano do chão, do tamanho que o chão anda na tela
      const porPixel = (2 * atual.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / canvas.clientHeight;
      const direita = new THREE.Vector3(Math.cos(meta.giro), 0, -Math.sin(meta.giro));
      const frente = new THREE.Vector3(-Math.sin(meta.giro), 0, -Math.cos(meta.giro));
      meta.alvo.addScaledVector(direita, -dx * porPixel);
      meta.alvo.addScaledVector(frente, (dy * porPixel) / Math.max(0.35, Math.sin(meta.incl)));
    } else {
      meta.giro -= dx * 0.006;
      meta.incl += dy * 0.005;
    }
    limitar();
  });
  const soltar = () => { arrasto = null; };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);

  function posicionar(c, estado) {
    const { alvo, giro, incl, dist } = estado;
    c.position.set(
      alvo.x + Math.sin(giro) * Math.cos(incl) * dist,
      alvo.y + Math.sin(incl) * dist,
      alvo.z + Math.cos(giro) * Math.cos(incl) * dist,
    );
    c.lookAt(alvo);
    c.updateMatrixWorld();
  }

  /** Distância em que a caixa inteira cabe na tela (com folga para a barra de cima). */
  function distanciaPara(caixa, giro, incl) {
    const prova = camera.clone();
    const centro = caixa.getCenter(new THREE.Vector3());
    const cantos = [];
    for (const x of [caixa.min.x, caixa.max.x]) for (const y of [caixa.min.y, caixa.max.y]) for (const z of [caixa.min.z, caixa.max.z]) cantos.push(new THREE.Vector3(x, y, z));
    let dist = caixa.getSize(new THREE.Vector3()).length();
    for (let i = 0; i < 6; i++) {
      posicionar(prova, { alvo: centro, giro, incl, dist });
      prova.updateProjectionMatrix();
      let pior = 0;
      for (const p of cantos) {
        const q = p.clone().project(prova);
        pior = Math.max(pior, Math.abs(q.x) / 0.94, Math.abs(q.y) / 0.84);
      }
      dist *= 0.35 + 0.65 * pior;
    }
    return { centro, dist };
  }

  return {
    camera,
    get distancia() { return atual.dist; },
    /** true se o último toque arrastou (então não é um clique). */
    get arrastou() { return movido >= 4; },
    /** Enquadra a caixa no ângulo pedido. */
    enquadrar(caixa, giro, incl) {
      meta.giro = giro;
      meta.incl = incl;
      const { centro, dist } = distanciaPara(caixa, giro, incl);
      meta.alvo.copy(centro);
      meta.dist = dist;
      limitar();
    },
    /** Aproxima de um ponto, mantendo o ângulo. */
    focar(p, dist) {
      meta.alvo.copy(p);
      if (dist) meta.dist = dist;
      limitar();
    },
    zoom(fator) { meta.dist *= fator; limitar(); },
    pular() {
      atual.alvo.copy(meta.alvo);
      Object.assign(atual, { giro: meta.giro, incl: meta.incl, dist: meta.dist });
      posicionar(camera, atual);
    },
    atualizar(dt) {
      const k = 1 - Math.exp(-dt * 6);
      atual.alvo.lerp(meta.alvo, k);
      // o giro vai pelo caminho mais curto
      const dg = Math.atan2(Math.sin(meta.giro - atual.giro), Math.cos(meta.giro - atual.giro));
      atual.giro += dg * k;
      atual.incl += (meta.incl - atual.incl) * k;
      atual.dist += (meta.dist - atual.dist) * k;
      posicionar(camera, atual);
    },
  };
}
