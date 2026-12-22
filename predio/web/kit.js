// Peças comuns: materiais compartilhados, texturas de texto e o construtor que junta o cenário.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const CAIXA = new THREE.BoxGeometry(1, 1, 1);
export const ESFERA = new THREE.SphereGeometry(1, 14, 10);
export const CILINDRO = new THREE.CylinderGeometry(1, 1, 1, 14);
export const TORO = new THREE.TorusGeometry(1, 0.18, 8, 20);

const mats = new Map();
export function mat(cor, extra = {}) {
  const k = `${cor}:${JSON.stringify(extra)}`;
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: cor, roughness: 0.8, ...extra }));
  return mats.get(k);
}

/** Material sem luz (telas, lâmpadas, janelas). */
export function liso(cor, extra = {}) {
  const k = `liso:${cor}:${JSON.stringify(extra)}`;
  if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color: cor, ...extra }));
  return mats.get(k);
}

export function peca(pai, geometria, [sx, sy, sz], [x, y, z], material, rot) {
  const m = new THREE.Mesh(geometria, material);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  pai.add(m);
  return m;
}
export const caixa = (pai, t, p, m, rot) => peca(pai, CAIXA, t, p, m, rot);
/** Caixa de cantos arredondados (personagens). */
export const CAIXA_R = new RoundedBoxGeometry(1, 1, 1, 3, 0.16);
export const caixaR = (pai, t, p, m, rot) => peca(pai, CAIXA_R, t, p, m, rot);

export function texturaTexto(largura, altura, desenhar) {
  const c = document.createElement('canvas');
  c.width = largura;
  c.height = altura;
  desenhar(c.getContext('2d'), largura, altura);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Escreve em até `maximo` linhas e devolve a altura da próxima. */
export function quebrar(g, texto, x, y, largura, alturaLinha, maximo) {
  let atual = '';
  let n = 0;
  for (const palavra of String(texto).split(' ')) {
    const tentativa = atual ? `${atual} ${palavra}` : palavra;
    if (!atual || g.measureText(tentativa).width <= largura) { atual = tentativa; continue; }
    if (++n === maximo) { g.fillText(`${atual}…`, x, y, largura); return y + alturaLinha; }
    g.fillText(atual, x, y, largura);
    y += alturaLinha;
    atual = palavra;
  }
  g.fillText(atual, x, y, largura);
  return y + alturaLinha;
}

/** Plano com desenho em canvas, sem luz. */
export function quadro(largura, altura, pxPorMetro, desenhar) {
  const material = new THREE.MeshBasicMaterial({
    map: texturaTexto(Math.round(largura * pxPorMetro), Math.round(altura * pxPorMetro), desenhar),
    transparent: true,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(largura, altura), material);
}

/** Cenário parado: junta tudo que usa o mesmo material num desenho só. */
export class Construtor {
  constructor() { this.lotes = new Map(); }

  add(geometria, [sx, sy, sz], [x, y, z], material, rot = [0, 0, 0]) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(sx, sy, sz),
    );
    if (!this.lotes.has(material)) this.lotes.set(material, []);
    this.lotes.get(material).push(geometria.clone().applyMatrix4(m));
  }

  caixa(t, p, material, rot) { this.add(CAIXA, t, p, material, rot); }

  /** Peça já posicionada por uma matriz (móveis montados em coordenadas locais). */
  addMatriz(geometria, matriz, material) {
    if (!this.lotes.has(material)) this.lotes.set(material, []);
    this.lotes.get(material).push(geometria.clone().applyMatrix4(matriz));
  }

  /** Plano já texturizado (o mesmo material pode aparecer em vários lugares). */
  plano(largura, altura, pos, material, rot) {
    const g = new THREE.PlaneGeometry(largura, altura);
    this.add(g, [1, 1, 1], pos, material, rot);
    g.dispose();
  }

  fechar(grupo, sombra = true) {
    for (const [material, partes] of this.lotes) {
      const m = new THREE.Mesh(mergeGeometries(partes.map((g) => (g.index ? g.toNonIndexed() : g))), material);
      m.castShadow = sombra && !material.transparent && material.type !== 'MeshBasicMaterial';
      m.receiveShadow = material.type !== 'MeshBasicMaterial';
      grupo.add(m);
      for (const g of partes) g.dispose();
    }
    this.lotes.clear();
  }
}
