import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Kit } from './detailModels';
import type { ArmorSet } from './gear';

/**
 * Peças de armadura, nas coordenadas do astronauta (`Avatar`): o capacete em volta da
 * cabeça (centro na origem do grupo da cabeça), o peitoral no corpo (pés em y = 0), as
 * ombreiras no braço (pivô no ombro), coxas/joelhos e grevas/botas na perna (pivô no
 * quadril). O mesmo código monta o ícone do item, com as peças juntas.
 *
 * Cada conjunto tem a sua cara:
 * - Liga: placas de metal escovado com bordas laranja, rebites e luzes ciano;
 * - Valva: escamas roxas iridescentes sobrepostas (a carapaça do escaravelho);
 * - Ermitão: carapaça vermelho-alaranjada com espinhos de osso e brilho âmbar.
 */
interface Pal { main: THREE.Material; trim: THREE.Material; glow: THREE.Material; extra: THREE.Material }
const pals = new Map<ArmorSet, Pal>();
function pal(set: ArmorSet): Pal {
  let p = pals.get(set);
  if (p) return p;
  if (set === 'liga') p = {
    main: new THREE.MeshStandardMaterial({ color: 0xb8c2cc, metalness: 0.5, roughness: 0.32 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xff8a2a, metalness: 0.2, roughness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x101010, emissive: 0x5eead4, emissiveIntensity: 1.8 }),
    extra: new THREE.MeshStandardMaterial({ color: 0x5b6672, metalness: 0.5, roughness: 0.4 }),
  };
  else if (set === 'valva') p = {
    main: new THREE.MeshPhysicalMaterial({ color: 0x7a5ac8, metalness: 0.35, roughness: 0.22, iridescence: 1, iridescenceIOR: 1.6, clearcoat: 0.8 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x2a1a40, metalness: 0.3, roughness: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x101010, emissive: 0xd08bff, emissiveIntensity: 2 }),
    extra: new THREE.MeshPhysicalMaterial({ color: 0x4a3488, metalness: 0.3, roughness: 0.3, iridescence: 0.8 }),
  };
  else p = {
    main: new THREE.MeshPhysicalMaterial({ color: 0xc8542a, metalness: 0.1, roughness: 0.42, clearcoat: 0.7 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x3a1a10, metalness: 0.2, roughness: 0.6 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x101010, emissive: 0xffa040, emissiveIntensity: 2.2 }),
    extra: new THREE.MeshStandardMaterial({ color: 0xf0dcb8, metalness: 0, roughness: 0.55 }),
  };
  for (const m of [p.main, p.extra, p.trim]) m.side = THREE.DoubleSide;
  pals.set(set, p);
  return p;
}

/** Casca curva: pedaço de cilindro centrado na frente (+z); o material é de dois lados. */
function shell(r: number, h: number, arc: number, rTop = r) {
  return [new THREE.CylinderGeometry(rTop, r, h, 20, 1, true, -arc / 2, arc)];
}
/** Pedaço de esfera (cúpula) com a abertura para baixo. */
const dome = (r: number, cover = 0.5, phi0 = 0, phiLen = Math.PI * 2) => new THREE.SphereGeometry(r, 24, 12, phi0, phiLen, 0, Math.PI * cover);
const spike = (r: number, h: number) => { const g = new THREE.ConeGeometry(r, h, 6); g.translate(0, h / 2, 0); return g; };

/** Escamas sobrepostas (valva) ou placas (outros) numa faixa: `n` peças em volta de um arco. */
function scales(k: Kit, m: THREE.Material, cx: number, cy: number, cz: number, r: number, arc: number, n: number, size: number, rows = 1, dy = 0.04) {
  for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
    const a = -arc / 2 + (arc * (i + (row % 2) * 0.5)) / Math.max(1, n - 1);
    if (a > arc / 2 + 1e-3) continue;
    const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    k.add(new THREE.SphereGeometry(size, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m, [x, cy - row * dy, z], [Math.PI / 2 - 0.35, a, 0], [1, 1, 0.35]);
  }
}

// ─── Capacete (grupo da cabeça) ─────────────────────────────────────────
export function helmetArmor(set: ArmorSet): THREE.Group {
  const p = pal(set), k = new Kit();
  // cúpula por cima e atrás do casco do capacete (não cobre a viseira)
  // phi = 1,5π é a nuca (-z); a janela da viseira fica livre
  k.add(dome(0.222, 0.66, Math.PI * 0.98, Math.PI * 1.04), p.main, [0, 0.01, 0]);
  k.add(dome(0.226, 0.3, Math.PI * 1.2, Math.PI * 0.6), p.extra, [0, 0.03, 0]);
  // aba sobre a viseira e protetores das bochechas
  k.add(new THREE.TorusGeometry(0.212, 0.016, 6, 24, 1.7), p.trim, [0, 0.105, 0], [Math.PI / 2 - 0.25, 0, Math.PI / 2 - 0.85]);
  for (const s of [-1, 1]) {
    k.add(new RoundedBoxGeometry(0.035, 0.15, 0.14, 2, 0.012), p.main, [s * 0.215, -0.04, 0.03], [0, 0, s * 0.08]);
    k.add(new THREE.BoxGeometry(0.008, 0.1, 0.02), p.glow, [s * 0.234, -0.04, 0.08]);
  }
  if (set === 'liga') {
    k.add(new RoundedBoxGeometry(0.03, 0.06, 0.3, 2, 0.01), p.trim, [0, 0.215, -0.04], [0.15, 0, 0]);
    for (let i = 0; i < 6; i++) k.add(new THREE.SphereGeometry(0.008, 6, 4), p.extra, [Math.sin(-1.2 + i * 0.5) * 0.224, 0.06, Math.cos(-1.2 + i * 0.5) * -0.224]);
  } else if (set === 'valva') {
    scales(k, p.extra, 0, 0.2, -0.03, 0.17, 2.6, 7, 0.06, 2, 0.06);
    k.add(spike(0.02, 0.12), p.glow, [0, 0.22, 0.05], [0.5, 0, 0]);
  } else {
    for (let i = 0; i < 5; i++) k.add(spike(0.018 + (2 - Math.abs(i - 2)) * 0.006, 0.08 + (2 - Math.abs(i - 2)) * 0.04), p.extra, [0, 0.2 - Math.abs(i - 2) * 0.01, 0.08 - i * 0.07], [-0.4 - i * 0.18, 0, 0]);
    for (const s of [-1, 1]) k.add(spike(0.025, 0.14), p.extra, [s * 0.2, 0.08, -0.05], [0, 0, -s * 1.1]);
  }
  return k.build();
}

// ─── Peitoral (corpo) e ombreiras (braço) ──────────────────────────────
export function chestArmor(set: ArmorSet): THREE.Group {
  const p = pal(set), k = new Kit();
  // placa do peito acima do módulo de controle, gola e placas das costelas dos lados
  for (const g of shell(0.25, 0.16, 2.2, 0.23)) k.add(g, p.main, [0, 1.44, -0.08]);
  k.add(new THREE.TorusGeometry(0.17, 0.028, 8, 28), p.trim, [0, 1.535, 0], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    k.add(new RoundedBoxGeometry(0.06, 0.26, 0.2, 2, 0.02), p.main, [s * 0.235, 1.28, 0.0]);
    k.add(new THREE.BoxGeometry(0.012, 0.18, 0.02), p.glow, [s * 0.267, 1.28, 0.06]);
    // placas da barriga (dos lados do módulo, que fica à mostra)
    k.add(new RoundedBoxGeometry(0.1, 0.07, 0.03, 2, 0.01), p.main, [s * 0.17, 1.2, 0.14]);
    k.add(new RoundedBoxGeometry(0.1, 0.07, 0.03, 2, 0.01), p.main, [s * 0.17, 1.12, 0.13]);
  }
  if (set === 'liga') {
    for (let i = 0; i < 7; i++) k.add(new THREE.SphereGeometry(0.009, 6, 4), p.extra, [-0.15 + i * 0.05, 1.5, 0.17]);
    k.add(new THREE.BoxGeometry(0.3, 0.02, 0.02), p.trim, [0, 1.385, 0.18]);
  } else if (set === 'valva') {
    scales(k, p.extra, 0, 1.49, -0.08, 0.255, 1.9, 7, 0.05, 2, 0.05);
  } else {
    for (const s of [-1, 1]) k.add(spike(0.02, 0.1), p.extra, [s * 0.12, 1.47, 0.16], [1.1, 0, -s * 0.3]);
    k.add(new THREE.SphereGeometry(0.03, 12, 8), p.glow, [0, 1.45, 0.17]);
  }
  return k.build();
}

export function shoulderArmor(set: ArmorSet, side: number): THREE.Group {
  const p = pal(set), k = new Kit();
  k.add(dome(0.115, 0.45), p.main, [side * 0.02, 0.0, 0], [0, 0, side * 0.5], [1, 0.75, 1.05]);
  k.add(dome(0.1, 0.4), p.extra, [side * 0.035, -0.06, 0], [0, 0, side * 0.7], [1, 0.7, 1]);
  k.add(new THREE.TorusGeometry(0.1, 0.01, 6, 20, Math.PI), p.trim, [side * 0.03, -0.035, 0], [Math.PI / 2, 0, side * 0.5 + Math.PI / 2]);
  if (set === 'ermitao') k.add(spike(0.022, 0.13), p.extra, [side * 0.07, 0.05, 0], [0, 0, -side * 0.9]);
  if (set === 'valva') k.add(spike(0.012, 0.07), p.glow, [side * 0.07, 0.03, 0], [0, 0, -side * 0.9]);
  if (set === 'liga') k.add(new THREE.BoxGeometry(0.01, 0.01, 0.12), p.glow, [side * 0.1, -0.01, 0], [0, 0, side * 0.5]);
  return k.build();
}

// ─── Pernas: coxal e joelheira (perna) ─────────────────────────────────
export function legArmor(set: ArmorSet, side: number): THREE.Group {
  const p = pal(set), k = new Kit();
  for (const g of shell(0.118, 0.26, 2.4, 0.125)) k.add(g, p.main, [0, -0.22, 0], [0, side * 0.25, 0]);
  k.add(new THREE.TorusGeometry(0.12, 0.01, 6, 20, 2.4), p.trim, [0, -0.09, 0], [Math.PI / 2, 0, Math.PI / 2 - 1.2 + side * 0.25]);
  k.add(dome(0.07, 0.5), p.main, [0, -0.45, 0.07], [Math.PI / 2, 0, 0], [1, 1, 0.6]);
  k.add(new THREE.SphereGeometry(0.018, 8, 6), p.glow, [0, -0.45, 0.115]);
  if (set === 'ermitao') k.add(spike(0.016, 0.07), p.extra, [0, -0.45, 0.1], [Math.PI / 2, 0, 0]);
  if (set === 'valva') scales(k, p.extra, 0, -0.14, 0, 0.12, 2, 4, 0.04, 1);
  return k.build();
}

// ─── Botas: greva e casco da bota (perna) ──────────────────────────────
export function bootArmor(set: ArmorSet): THREE.Group {
  const p = pal(set), k = new Kit();
  for (const g of shell(0.09, 0.2, 2.2, 0.098)) k.add(g, p.main, [0, -0.66, 0.005]);
  k.add(new RoundedBoxGeometry(0.17, 0.08, 0.15, 2, 0.03), p.main, [0, -0.84, 0.12]);
  k.add(new RoundedBoxGeometry(0.175, 0.03, 0.29, 2, 0.01), p.trim, [0, -0.915, 0.045]);
  k.add(new THREE.BoxGeometry(0.012, 0.012, 0.12), p.glow, [0, -0.8, 0.19]);
  if (set === 'ermitao') for (const s of [-1, 1]) k.add(spike(0.014, 0.06), p.extra, [s * 0.06, -0.62, 0.08], [0.9, 0, s * 0.3]);
  if (set === 'liga') for (const y of [-0.6, -0.7]) k.add(new THREE.BoxGeometry(0.18, 0.015, 0.02), p.trim, [0, y, 0.09]);
  return k.build();
}

/** O item inteiro para o ícone e a mão: as peças do espaço juntas (sem o corpo). */
export function armorItem(id: string): THREE.Group | null {
  const m = id.match(/^(capacete|peitoral|pernas|botas)_(liga|valva|ermitao)$/);
  if (!m) return null;
  const part = m[1], set = m[2] as ArmorSet;
  const g = new THREE.Group();
  // manequim neutro por baixo, para a peça ler como "vestida"
  const form = new THREE.MeshStandardMaterial({ color: 0x8e99a6, metalness: 0.2, roughness: 0.55 });
  if (part === 'capacete') {
    g.add(helmetArmor(set));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 28, 18), new THREE.MeshStandardMaterial({ color: 0xe6eaee, roughness: 0.4 })));
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.206, 28, 18, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.28, Math.PI * 0.36),
      new THREE.MeshPhysicalMaterial({ color: 0x14303a, metalness: 0.6, roughness: 0.08, clearcoat: 1, emissive: 0x0b3a44, emissiveIntensity: 0.4 }));
    g.add(visor);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.1, 20), form);
    neck.position.y = -0.2; g.add(neck);
  } else if (part === 'peitoral') {
    const c = chestArmor(set);
    c.position.y = -1.3;
    g.add(c);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.22, 6, 18), form);
    torso.scale.set(1.15, 1, 0.75); torso.position.y = -0.02; g.add(torso);
    for (const s2 of [-1, 1]) { const sh = shoulderArmor(set, s2); sh.position.set(s2 * 0.3, 0.2, 0); g.add(sh); }
  } else {
    for (const s2 of [-1, 1]) {
      const l = part === 'pernas' ? legArmor(set, s2) : bootArmor(set);
      l.position.set(s2 * 0.13, part === 'pernas' ? 0.3 : 0.75, 0);
      g.add(l);
      if (part === 'pernas') {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.56, 4, 14), form);
        leg.position.set(s2 * 0.13, 0.02, 0); g.add(leg);
      }
    }
  }
  return g;
}
