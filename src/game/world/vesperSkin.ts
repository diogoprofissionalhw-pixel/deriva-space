import * as THREE from 'three';

/**
 * Pele dos bichos de Vesper, versão 2. Tudo no shader, sem textura:
 * - escamas com tamanho real (células por metro, não proporcional ao bicho);
 * - manchas da espécie (rosetas/listras) só no dorso, barriga mais clara;
 * - quitina com anéis de crescimento, poros finos e brilho furta-cor nas bordas;
 * - pelo com fios na direção do corpo (+z é a frente do bicho);
 * - pintas bioluminescentes no centro de algumas manchas, pulsando devagar.
 * O desenho usa o espaço de repouso da malha (não escorrega quando o bicho anda).
 */
export interface SkinLook2 {
  /** 0 = escama, 1 = quitina em placas, 2 = pelo */
  kind: number;
  /** escamas ou placas por metro (placas grandes: 5–9) */
  scale: number;
  /** manchas por metro (0 = sem manchas) */
  mark: number;
  markK: number;
  /** 0 = rosetas, 1 = listras transversais */
  stripe: number;
  bump: number;
  glow: number; glowAmt: number;
  rim: number; rimK: number;
  /** furta-cor bem leve (só um toque turquesa/rosa na borda) */
  iri: number;
  rough: number;
  /** verniz (clearcoat) do GLB: menos = menos cara de plástico */
  coat: number;
}

const S = (o: Partial<SkinLook2>): SkinLook2 => ({ kind: 0, scale: 14, mark: 0, markK: 0.5, stripe: 0, bump: 1, glow: 0x3fffd8, glowAmt: 0, rim: 0x5be8ff, rimK: 0.06, iri: 0, rough: 0.66, coat: 0.0, ...o });

export const SKINS2: Record<string, Record<string, SkinLook2>> = {
  escorpiao: {
    pele: S({ kind: 0, scale: 34, bump: 0.5, rough: 0.68 }),
    placa: S({ kind: 1, scale: 7, mark: 2.6, markK: 0.3, stripe: 1, bump: 1.3, iri: 0.05, rough: 0.62, coat: 0.04, rimK: 0.04 }),
  },
  cacador: {
    pele: S({ kind: 0, scale: 26, mark: 3.0, markK: 0.5, stripe: 1, bump: 0.9, rough: 0.72 }),
    placa: S({ kind: 1, scale: 8, bump: 1.4, iri: 0.04, rough: 0.62, coat: 0.04 }),
  },
  escaravelho: {
    pele: S({ kind: 0, scale: 12, mark: 2.4, markK: 0.45, bump: 1.1, glow: 0xff3fd8, rim: 0xff7ae6, rough: 0.72, coat: 0.0 }),
    placa: S({ kind: 1, scale: 5.5, bump: 1.6, iri: 0.06, glow: 0xff3fd8, rim: 0xff7ae6, rough: 0.58, coat: 0.08 }),
    chifre: S({ kind: 1, scale: 9, bump: 0.8, iri: 0.03, glow: 0xff3fd8, rim: 0xff7ae6, rough: 0.55, coat: 0.08 }),
  },
  paco: {
    pele: S({ kind: 2, scale: 9, mark: 1.6, markK: 0.3, bump: 0.7, glowAmt: 0.55, rim: 0x9dfff0, rimK: 0.07, rough: 0.85, coat: 0.0 }),
    casco: S({ kind: 1, scale: 10, bump: 1.0, rim: 0x9dfff0, rough: 0.62, coat: 0.04 }),
    pluma: S({ kind: 2, scale: 14, bump: 0.6, rim: 0x9dfff0, rimK: 0.08, rough: 0.82, coat: 0.0 }),
  },
};

const HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
uniform float uKind, uScale, uMark, uMarkK, uStripe, uBump, uGlowAmt, uRimK, uIri, uTime;
uniform vec3 uGlow, uRim;
vec3 s2_h3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
vec4 s2_vor(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = s2_h3(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) { d2 = d; }
  }
  return vec4(sqrt(max(d1, 0.0)), sqrt(max(d2, 0.0)), id, 0.0);
}
float s2_n(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = s2_h3(i).x, b = s2_h3(i + vec3(1, 0, 0)).x, c = s2_h3(i + vec3(0, 1, 0)).x, d = s2_h3(i + vec3(1, 1, 0)).x;
  float e = s2_h3(i + vec3(0, 0, 1)).x, g = s2_h3(i + vec3(1, 0, 1)).x, h = s2_h3(i + vec3(0, 1, 1)).x, k = s2_h3(i + vec3(1, 1, 1)).x;
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
`;

// calcula padrões uma vez (cor, relevo e brilho usam)
const COLOR_BODY = /* glsl */ `
  vec3 s2P = vRest;
  float s2Dors = smoothstep(-0.15, 0.55, vRestN.y);        // dorso (normal de repouso para cima)
  float s2Belly = smoothstep(-0.05, -0.65, vRestN.y);
  // escamas / poros finos
  float s2Fw = length(fwidth(s2P * uScale));
  float s2Fine = 1.0 - smoothstep(0.06, 0.22, s2Fw);       // 1 = detalhe nítido, 0 = longe demais
  vec4 s2V = s2_vor(s2P * uScale);
  float s2Crack = mix(0.85, smoothstep(0.0, mix(0.16, 0.07, step(0.5, uKind)), s2V.y - s2V.x), s2Fine);
  // manchas grandes (rosetas ou listras), com contorno torcido por ruído
  float s2W = s2_n(s2P * 3.1) - 0.5;
  vec4 s2M = s2_vor(s2P * max(uMark, 0.01) + s2W * 0.9);
  float s2Ring = smoothstep(0.06, 0.22, s2M.y - s2M.x);                 // 0 na borda da mancha
  float s2Stripe = smoothstep(0.35, 0.65, abs(sin((s2P.z * uMark * 1.7 + s2W * 1.6) * 3.14159)));
  float s2Mark = (uMark > 0.0) ? mix(1.0 - s2Ring, 1.0 - s2Stripe, uStripe) * s2Dors : 0.0;
  // fios do pelo (alongados na direção do corpo, z)
  float s2Fur = mix(0.5, s2_n(s2P * vec3(uScale, uScale * 1.3, uScale * 0.12)) * 0.6 + s2_n(s2P * vec3(uScale * 2.3, uScale * 2.6, uScale * 0.25)) * 0.4, s2Fine);
  // anéis de crescimento da quitina
  float s2BandFw = length(fwidth(s2P * 38.0));
  float s2Band = 0.5 + 0.5 * sin((s2P.z * 38.0 + s2P.y * 9.0 + s2W * 3.0)) * (1.0 - smoothstep(0.3, 0.8, s2BandFw));
  {
    vec3 c = diffuseColor.rgb;
    if (uKind < 0.5) {            // escama
      float tint = mix(1.0, 0.9 + s2V.z * 0.2, s2Fine);
      c *= mix(mix(0.86, 0.62, s2Dors), 1.0, s2Crack) * tint;
    } else if (uKind < 1.5) {     // quitina: placas grandes com fenda escura e centro mais claro
      float dome = 1.0 - s2V.x * 0.7;
      c *= mix(0.42, 1.0, s2Crack) * mix(1.0, 0.85 + 0.3 * dome, s2Fine) * (0.94 + 0.06 * s2Band);
      c *= mix(1.0, 0.92 + s2V.z * 0.16, s2Fine);
    } else {                      // pelo
      c *= 0.78 + 0.34 * s2Fur;
    }
    c *= 1.0 - uMarkK * s2Mark;                                   // manchas escuras no dorso
    c = mix(c, c * 1.35 + vec3(0.025, 0.02, 0.035), s2Belly * 0.6); // barriga mais clara
    diffuseColor.rgb = c;
  }
`;

const NORMAL_BODY = /* glsl */ `
  {
    float h;
    if (uKind < 0.5) h = s2Crack * (1.0 - s2V.x * 0.8) * mix(0.35, 1.0, s2Dors);
    else if (uKind < 1.5) h = s2Crack * (1.0 - s2V.x * 0.6) + s2Band * 0.1;
    else h = s2Fur;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
    normal = normalize(abs(det) * normal - grad * uBump * 0.01 * s2Fine);
  }
`;

const EMIT_BODY = /* glsl */ `
  {
    vec3 s2V3 = normalize(vViewPosition);
    float s2Fres = pow(1.0 - clamp(dot(normal, s2V3), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += uRim * s2Fres * uRimK;
    // furta-cor (película fina) só nas bordas da quitina
    if (uIri > 0.0) {
      float f2 = clamp(1.0 - dot(normal, s2V3), 0.0, 1.0);
      vec3 film = mix(vec3(0.25, 1.0, 0.85), vec3(1.0, 0.35, 0.85), 0.5 + 0.5 * sin(f2 * 5.0 + s2V.z * 6.0));
      totalEmissiveRadiance += film * pow(f2, 3.0) * uIri * 0.35 * s2Crack;
    }
    // pintas acesas no centro de algumas manchas (ou ao longo do dorso no pelo), pulsando
    if (uGlowAmt > 0.0) {
      float pick = step(1.0 - uGlowAmt, fract(s2M.z * 7.13));
      float core = smoothstep(0.22, 0.05, s2M.x) * pick * s2Dors;
      float pulse = 0.65 + 0.35 * sin(uTime * 1.4 + s2M.z * 6.2832);
      totalEmissiveRadiance += uGlow * core * pulse * 1.3;
    }
  }
`;

/** Relógio dos pulsos (o jogo atualizaria uma vez por quadro). */
export const skinTime = { value: 0 };
const done = new WeakSet<THREE.Material>();

export function detailFauna(id: string, root: THREE.Object3D) {
  const looks = SKINS2[id];
  if (!looks) return;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!(m instanceof THREE.MeshStandardMaterial) || done.has(m)) continue;
      const part = m.name.split('_').pop() ?? '';
      const L = looks[part];
      if (!L) continue;
      done.add(m);
      m.roughness = L.rough;
      if ((m as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) (m as THREE.MeshPhysicalMaterial).clearcoat = L.coat;
      m.customProgramCacheKey = () => 'vesper-skin2';
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, {
          uKind: { value: L.kind }, uScale: { value: L.scale }, uMark: { value: L.mark }, uMarkK: { value: L.markK },
          uStripe: { value: L.stripe }, uBump: { value: L.bump }, uGlowAmt: { value: L.glowAmt }, uRimK: { value: L.rimK },
          uIri: { value: L.iri }, uTime: skinTime,
          uGlow: { value: new THREE.Color(L.glow) }, uRim: { value: new THREE.Color(L.rim) },
        });
        sh.vertexShader = HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;\n  vRestN = normal;');
        sh.fragmentShader = FRAG_HEAD + sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR_BODY)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NORMAL_BODY)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + EMIT_BODY);
      };
      m.needsUpdate = true;
    }
  });
}
