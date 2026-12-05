import * as THREE from 'three';
import { ITEMS } from '../resources/items';
import { Platform } from '../platform/Platform';
import type { ModuleId } from '../platform/modules';
import { buildItemModel } from '../resources/itemModels';
import { ICON_VIEW } from '../resources/toolModels';

const cache = new Map<string, string>();

/** Ícone 2D de reserva (se o WebGL não estiver disponível). */
function flatIcon(id: string): string {
  const S = 96;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const col = ITEMS[id]?.cor ?? '#9aa7b4';
  g.translate(S / 2, S / 2);
  g.lineJoin = 'round';
  g.lineCap = 'round';

  const shade = (hex: string, f: number) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  };
  const glow = (color: string, blur = 14) => { g.shadowColor = color; g.shadowBlur = blur; };
  const noGlow = () => { g.shadowBlur = 0; };
  const rock = (color: string, seed = 1) => {
    const pts = 9;
    g.beginPath();
    for (let i = 0; i < pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const r = 30 + Math.sin(i * 2.3 + seed) * 6;
      i ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    const grad = g.createLinearGradient(-30, -30, 30, 30);
    grad.addColorStop(0, shade(color, 1.25)); grad.addColorStop(1, shade(color, 0.55));
    g.fillStyle = grad; g.fill();
    g.strokeStyle = shade(color, 0.4); g.lineWidth = 3; g.stroke();
  };
  const plate = (color: string) => {
    const grad = g.createLinearGradient(-30, -30, 30, 30);
    grad.addColorStop(0, shade(color, 1.2)); grad.addColorStop(1, shade(color, 0.6));
    g.fillStyle = grad;
    g.beginPath(); g.roundRect(-30, -24, 60, 48, 6); g.fill();
    g.strokeStyle = shade(color, 0.45); g.lineWidth = 3; g.stroke();
    g.fillStyle = shade(color, 1.5);
    for (const [x, y] of [[-23, -17], [23, -17], [-23, 17], [23, 17]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  };

  switch (id) {
    case 'sucata':
      g.rotate(-0.3); plate('#8a939c'); g.rotate(0.6); g.translate(8, 8); g.scale(0.7, 0.7); plate('#6e5f52');
      break;
    case 'placa': plate('#b8c4d0'); break;
    case 'cabo': case 'cabo_longo': case 'fiacao':
      g.strokeStyle = shade(col, 0.6); g.lineWidth = 9;
      for (const r of [28, 19, 10]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
      g.strokeStyle = col; g.lineWidth = 5;
      for (const r of [28, 19, 10]) { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); }
      if (id === 'fiacao') { g.fillStyle = '#3a3f46'; g.fillRect(-34, -6, 68, 12); }
      break;
    case 'painel':
      g.rotate(-0.25);
      g.fillStyle = '#0d2a8a'; g.fillRect(-34, -22, 68, 44);
      g.fillStyle = '#2a5ae0';
      for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) g.fillRect(-32 + x * 17, -20 + y * 14, 15, 12);
      g.strokeStyle = '#c7ccd4'; g.lineWidth = 3; g.strokeRect(-34, -22, 68, 44);
      g.strokeStyle = '#ff3b5c'; g.lineWidth = 3; g.beginPath(); g.moveTo(-10, -22); g.lineTo(4, 0); g.lineTo(-4, 22); g.stroke();
      break;
    case 'racao':
      g.fillStyle = '#c8ccd2'; g.beginPath(); g.roundRect(-20, -30, 40, 60, 8); g.fill();
      g.fillStyle = col; g.fillRect(-20, -12, 40, 26);
      g.fillStyle = '#5a3d00'; g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.fillText('RAÇÃO', 0, 6);
      break;
    case 'ferro': rock('#a8897a', 1); break;
    case 'niquel': rock('#7fc79a', 3); break;
    case 'gelo':
      glow('#a9ecff', 10); rock('#bfefff', 2); noGlow();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(-12, -16); g.lineTo(4, -4); g.lineTo(-2, 14); g.stroke();
      break;
    case 'hidrogenio':
      g.fillStyle = '#5b2a5e'; g.beginPath(); g.roundRect(-18, -30, 36, 60, 12); g.fill();
      glow(col, 12); g.fillStyle = col; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.fillText('H', 0, 11); noGlow();
      break;
    case 'cristal': case 'bateria':
      if (id === 'bateria') {
        g.fillStyle = '#26323d'; g.beginPath(); g.roundRect(-18, -28, 36, 58, 6); g.fill();
        g.fillRect(-7, -34, 14, 6);
        glow(col, 14); g.fillStyle = col; g.fillRect(-12, -2, 24, 26); g.fillRect(-12, -22, 24, 16); noGlow();
      } else {
        glow(col, 20);
        g.fillStyle = col;
        g.beginPath(); g.moveTo(0, -34); g.lineTo(20, -6); g.lineTo(0, 34); g.lineTo(-20, -6); g.closePath(); g.fill();
        noGlow();
        g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.moveTo(0, -34); g.lineTo(8, -6); g.lineTo(0, 10); g.lineTo(-6, -6); g.fill();
      }
      break;
    case 'nucleo':
      rock('#2a1030', 4);
      glow('#ff2ed0', 14); g.strokeStyle = '#ff5edb'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-18, -10); g.lineTo(-2, 0); g.lineTo(-8, 16); g.moveTo(-2, 0); g.lineTo(16, -8); g.stroke(); noGlow();
      break;
    case 'fragmento_anel':
      glow('#c8b8ff', 18); g.strokeStyle = '#eef0ff'; g.lineWidth = 12; g.beginPath(); g.arc(0, 10, 28, Math.PI * 1.1, Math.PI * 1.75); g.stroke(); noGlow();
      break;
    case 'agua':
      glow('#38bdf8', 10); g.fillStyle = col; g.beginPath(); g.moveTo(0, -32); g.bezierCurveTo(26, 0, 22, 30, 0, 30); g.bezierCurveTo(-22, 30, -26, 0, 0, -32); g.fill(); noGlow();
      break;
    case 'liga':
      g.fillStyle = '#e0e6ee'; g.beginPath(); g.moveTo(-30, 16); g.lineTo(-20, -12); g.lineTo(20, -12); g.lineTo(30, 16); g.closePath(); g.fill();
      g.fillStyle = '#a8b2be'; g.beginPath(); g.moveTo(-30, 16); g.lineTo(30, 16); g.lineTo(26, 22); g.lineTo(-26, 22); g.fill();
      break;
    case 'supercondutor': case 'nucleo_ion':
      glow(col, 18); g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 0, 32, 12, 0.4, 0, 7); g.stroke();
      g.fillStyle = col; g.beginPath(); g.arc(0, 0, id === 'nucleo_ion' ? 14 : 8, 0, 7); g.fill(); noGlow();
      break;
    case 'gancho':
      g.strokeStyle = '#c2a37a'; g.lineWidth = 5; g.beginPath(); g.moveTo(-30, 30); g.quadraticCurveTo(-30, 0, 0, -6); g.stroke();
      g.strokeStyle = '#c9d2dc'; g.lineWidth = 6;
      g.beginPath(); g.moveTo(0, -6); g.lineTo(10, -26); g.stroke();
      for (const a of [-1, 0, 1]) { g.beginPath(); g.moveTo(10, -26); g.quadraticCurveTo(10 + a * 20, -36, 10 + a * 16, -16); g.stroke(); }
      break;
    case 'martelo':
      g.rotate(-0.6);
      g.fillStyle = '#ff8c1a'; g.fillRect(-5, -6, 10, 40);
      g.fillStyle = '#c9d2dc'; g.beginPath(); g.roundRect(-22, -26, 44, 18, 4); g.fill();
      break;
    case 'adaga':
      g.rotate(0.75);
      g.fillStyle = '#20252c'; g.fillRect(-4, 14, 8, 20);
      g.fillStyle = '#ff8c1a'; g.fillRect(-14, 10, 28, 6);
      g.fillStyle = '#dbe5ef'; g.beginPath(); g.moveTo(-6, 10); g.lineTo(-6, -24); g.lineTo(0, -34); g.lineTo(6, -24); g.lineTo(6, 10); g.fill();
      glow('#5eead4', 10); g.fillStyle = '#5eead4'; g.fillRect(-1.5, -22, 3, 28); noGlow();
      break;
    case 'picareta':
      g.rotate(-0.6);
      g.fillStyle = '#3b4450'; g.fillRect(-4, -18, 8, 52);
      g.fillStyle = '#8a96a3'; g.beginPath(); g.moveTo(-6, -26); g.quadraticCurveTo(-26, -26, -38, -10); g.lineTo(-6, -16); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(6, -26); g.quadraticCurveTo(20, -24, 26, -14); g.lineTo(6, -16); g.closePath(); g.fill();
      g.fillStyle = '#ff8c1a'; g.fillRect(-7, -28, 14, 12);
      break;
    case 'sugador':
      g.fillStyle = '#dfe5ec'; g.beginPath(); g.roundRect(-20, -12, 34, 22, 6); g.fill();
      g.fillStyle = '#3b4450'; g.fillRect(-16, 8, 10, 20); g.fillRect(12, -6, 12, 10);
      g.fillStyle = '#dfe5ec'; g.beginPath(); g.moveTo(22, -12); g.lineTo(34, -20); g.lineTo(34, 18); g.lineTo(22, 10); g.fill();
      glow('#ffb020', 12); g.fillStyle = '#ffb020'; g.fillRect(33, -18, 3, 34); noGlow();
      g.fillStyle = '#7a5c40'; g.fillRect(-14, -26, 14, 12);
      break;
    case 'laser':
      g.fillStyle = '#3a414a'; g.beginPath(); g.roundRect(-30, -12, 46, 20, 6); g.fill();
      g.fillRect(-24, 4, 12, 22);
      glow('#ff5078', 16); g.fillStyle = '#ff5078'; g.fillRect(16, -6, 16, 8); noGlow();
      break;
    case 'scanner':
      g.fillStyle = '#2a333d'; g.beginPath(); g.roundRect(-22, -30, 44, 60, 8); g.fill();
      glow('#5eead4', 12); g.fillStyle = '#5eead4'; g.fillRect(-15, -22, 30, 24); noGlow();
      g.fillStyle = '#0b2a2a'; g.fillRect(-11, -14, 22, 2); g.fillRect(-11, -8, 14, 2);
      break;
    case 'rede':
      g.strokeStyle = col; g.lineWidth = 2.5;
      for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 9 - 10, -28); g.lineTo(i * 9 + 10, 28); g.stroke(); g.beginPath(); g.moveTo(i * 9 + 10, -28); g.lineTo(i * 9 - 10, 28); g.stroke(); }
      break;
    case 'traje':
      g.fillStyle = '#dfe5ec'; g.beginPath(); g.arc(0, -4, 28, 0, 7); g.fill();
      glow('#2ec8ff', 10); g.fillStyle = '#123a52'; g.beginPath(); g.ellipse(0, -4, 18, 13, 0, 0, 7); g.fill(); noGlow();
      g.fillStyle = '#ff8c1a'; g.fillRect(-20, 22, 40, 8);
      break;
    case 'propulsores':
      g.fillStyle = '#6b7682'; g.beginPath(); g.moveTo(-14, -28); g.lineTo(14, -28); g.lineTo(24, 18); g.lineTo(-24, 18); g.fill();
      glow('#ffb020', 18); g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(-16, 20); g.lineTo(16, 20); g.lineTo(0, 36); g.fill(); noGlow();
      break;
    default:
      rock(col, 5);
  }
  return c.toDataURL();
}

let iconScene: { scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;

function getRenderer() {
  if (!thumbRenderer) {
    thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbRenderer.setSize(128, 128);
    thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  return thumbRenderer;
}

/**
 * Ícone do item: renderização do próprio modelo 3D (mesmo que flutua no
 * espaço), com luz de estúdio e uma sombra suave — estilo Raft.
 */
export function itemIcon(id: string): string {
  const hit = cache.get(id);
  if (hit) return hit;
  let url: string;
  try {
    const r = getRenderer();
    if (!iconScene) {
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xdfefff, 0x404858, 1.5));
      const key = new THREE.DirectionalLight(0xffffff, 2.8);
      key.position.set(-2, 4, 3);
      scene.add(key);
      const rim = new THREE.DirectionalLight(0x9fd8ff, 1.6);
      rim.position.set(3, 1, -3);
      scene.add(rim);
      iconScene = { scene, cam: new THREE.PerspectiveCamera(28, 1, 0.01, 50) };
    }
    const { scene, cam } = iconScene;
    const model = buildItemModel(id);
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const dist = sphere.radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.02;
    cam.position.copy(sphere.center).add(ICON_VIEW.clone().multiplyScalar(dist));
    cam.lookAt(sphere.center);
    r.setClearColor(0x000000, 0);
    r.render(scene, cam);
    scene.remove(model);
    // contorno escuro suave para leitura sobre qualquer fundo
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.shadowColor = 'rgba(0,0,0,0.7)';
    g.shadowBlur = 4;
    g.shadowOffsetY = 2;
    g.drawImage(r.domElement, 0, 0);
    url = c.toDataURL();
  } catch {
    url = flatIcon(id);
  }
  cache.set(id, url);
  return url;
}

const thumbs = new Map<string, string>();
let thumbRenderer: THREE.WebGLRenderer | null = null;

/**
 * Miniaturas 3D dos módulos, renderizadas a partir dos próprios modelos
 * do jogo (sem assets externos). Geradas uma vez e guardadas.
 */
export function moduleThumb(id: ModuleId): string {
  const hit = thumbs.get(id);
  if (hit) return hit;
  try {
    const renderer = getRenderer();
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0x9fc6ff, 0x302040, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(3, 5, 4);
    scene.add(sun);
    const p = new Platform(scene);
    const tile = id === 'estrutura' || id === 'rede';
    p.add(0, 0, 0, tile ? id : 'estrutura');
    if (!tile) p.add(0, 1, 0, id);
    const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    const target = new THREE.Vector3(0, id === 'estrutura' || id === 'rede' ? 0.3 : 1.6, 0);
    cam.position.set(5.2, target.y + 3.4, 6.2);
    cam.lookAt(target);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL();
    thumbs.set(id, url);
    return url;
  } catch {
    return flatIcon('placa');
  }
}
