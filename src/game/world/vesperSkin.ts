import * as THREE from 'three';

/**
 * Detalhe de pele para os bichos de Vesper 2.0 (os GLB do pacote têm a pele lisa,
 * com cara de plástico). Tudo no shader, sem textura nova: células de Voronoi em 3D
 * no espaço de repouso da malha (o desenho não escorrega quando o bicho se mexe)
 * viram escamas, placas de quitina ou pelo curto, com relevo (normal perturbada
 * pelas derivadas de tela), fendas escuras, variação de cor por célula, barriga
 * mais clara, brilho de borda e algumas pintas que acendem (bioluminescência).
 */
export interface SkinLook {
  /** células por unidade de tamanho do bicho */
  cells: number;
  /** força do relevo */
  bump: number;
  /** 0 = escama arredondada, 1 = placa achatada com fenda funda */
  plate: number;
  /** fios finos (pelo) por cima, 0–1 */
  fur: number;
  /** cor das pintas e veios bioluminescentes e quantas aparecem (0–1) */
  glow: number; glowAmt: number;
  /** cor secundária das manchas orgânicas da pele */
  accent: number;
  /** brilho de borda (cor) */
  rim: number;
  rough: number;
}

export const SKINS: Record<string, Record<string, SkinLook>> = {
  cacador: {
    pele: { cells: 46, bump: 1.05, plate: 0.15, fur: 0, glow: 0x62ffe0, glowAmt: 0.12, accent: 0x287e83, rim: 0x79ffe8, rough: 0.48 },
    placa: { cells: 22, bump: 1.55, plate: 0.85, fur: 0, glow: 0x62ffe0, glowAmt: 0.025, accent: 0x26717b, rim: 0x79ffe8, rough: 0.3 },
  },
  escaravelho: {
    pele: { cells: 40, bump: 1.05, plate: 0.3, fur: 0, glow: 0xff79dc, glowAmt: 0.1, accent: 0x8c397f, rim: 0xffa0e8, rough: 0.5 },
    placa: { cells: 14, bump: 1.7, plate: 1, fur: 0, glow: 0xff79dc, glowAmt: 0.13, accent: 0x8c397f, rim: 0xffa0e8, rough: 0.2 },
    chifre: { cells: 30, bump: 0.9, plate: 0.6, fur: 0, glow: 0xff79dc, glowAmt: 0.02, accent: 0x8c397f, rim: 0xffa0e8, rough: 0.28 },
  },
  paco: {
    pele: { cells: 70, bump: 0.55, plate: 0, fur: 1, glow: 0x8affdf, glowAmt: 0.08, accent: 0x6e4c9a, rim: 0xb8ffe9, rough: 0.72 },
    casco: { cells: 18, bump: 1.1, plate: 0.8, fur: 0, glow: 0x8affdf, glowAmt: 0.015, accent: 0x5d3e82, rim: 0xb8ffe9, rough: 0.32 },
    pluma: { cells: 60, bump: 0.62, plate: 0, fur: 1, glow: 0x8affdf, glowAmt: 0.025, accent: 0x8b5eb0, rim: 0xc4fff0, rough: 0.66 },
  },
  escorpiao: {
    pele: { cells: 44, bump: 1.0, plate: 0.5, fur: 0, glow: 0x6dffe4, glowAmt: 0.11, accent: 0x365d83, rim: 0x8bfff0, rough: 0.38 },
    placa: { cells: 18, bump: 1.65, plate: 1, fur: 0, glow: 0x6dffe4, glowAmt: 0.09, accent: 0x365d83, rim: 0x8bfff0, rough: 0.23 },
  },
};

const VERT_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
uniform float uCells, uBump, uPlate, uFur, uGlowAmt, uSize;
uniform vec3 uGlow, uRim, uAccent;
vec3 sk_h3(vec3 p) {
  p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
  return fract(sin(p) * 43758.5453);
}
// F1, F2 e o id da célula mais perto
vec4 sk_vor(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0; float id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z));
    vec3 o = sk_h3(i + g);
    vec3 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = o.x; } else if (d < d2) { d2 = d; }
  }
  return vec4(sqrt(d1), sqrt(d2), id, 0.0);
}
float sk_n(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = sk_h3(i).x, b = sk_h3(i + vec3(1, 0, 0)).x, c = sk_h3(i + vec3(0, 1, 0)).x, d = sk_h3(i + vec3(1, 1, 0)).x;
  float e = sk_h3(i + vec3(0, 0, 1)).x, g = sk_h3(i + vec3(1, 0, 1)).x, h = sk_h3(i + vec3(0, 1, 1)).x, k = sk_h3(i + vec3(1, 1, 1)).x;
  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z);
}
`;

const FRAG_BODY = /* glsl */ `
  float skCrack = smoothstep(0.0, mix(0.22, 0.08, uPlate), skV.y - skV.x); // 0 na fenda entre células
  float skDome = mix(1.0 - skV.x * 0.9, 1.0, uPlate);                       // escama arredondada x placa chata
  float skFur = sk_n(skP * vec3(6.0, 0.6, 6.0)) * uFur;
  float skH = skCrack * skDome * (1.0 - uFur * 0.85) + skFur * 0.6 + skBig * 0.25;
  // relevo pelas derivadas de tela
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    float bx = dFdx(skH), by = dFdy(skH);
    vec3 grad = sign(det) * (bx * r1 + by * r2);
    normal = normalize(abs(det) * normal - grad * uBump * 0.012);
  }
`;

const COLOR_BODY = /* glsl */ `
  vec3 skP = vRest / uSize * uCells;
  vec4 skV = sk_vor(skP);
  float skBig = sk_n(vRest / uSize * 4.0);
  {
    float cr = smoothstep(0.0, mix(0.22, 0.08, uPlate), skV.y - skV.x);
    float tint = 0.82 + skV.z * 0.3;                // cada célula um tom
    float belly = smoothstep(0.2, -0.6, vRestN.y);  // barriga mais clara
    float mott = sk_n(vRest / uSize * 9.0);
    float broad = sk_n(vRest / uSize * 3.1 + vec3(4.7, 1.9, 2.3));
    float patches = smoothstep(0.42, 0.78, broad) * (1.0 - uFur * 0.35);
    float cellRim = 1.0 - smoothstep(0.025, 0.13, skV.y - skV.x);
    diffuseColor.rgb *= mix(mix(0.45, 0.8, uFur), 1.0, cr) * mix(tint, 1.0, uFur * 0.6) * (0.82 + mott * 0.34);
    diffuseColor.rgb = mix(diffuseColor.rgb, uAccent * (0.72 + mott * 0.42), patches * 0.34);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.55 + vec3(0.03), belly * 0.55);
    diffuseColor.rgb *= 1.0 - cellRim * (0.12 + uPlate * 0.13);
  }
`;

const EMIT_BODY = /* glsl */ `
  {
    // algumas células têm uma pinta acesa no meio
    float dot1 = step(1.0 - uGlowAmt, fract(skV.z * 7.13)) * smoothstep(0.3, 0.1, skV.x);
    float broad = sk_n(vRest / uSize * 3.1 + vec3(4.7, 1.9, 2.3));
    float vein = smoothstep(0.72, 0.9, sin((vRest.x + vRest.z * 0.37) / max(uSize, 0.001) * 17.0 + broad * 4.0));
    totalEmissiveRadiance += uGlow * (dot1 * 1.7 + vein * uGlowAmt * 0.34);
    float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += uRim * fres * 0.09;
  }
`;

const done = new WeakSet<THREE.Material>();

/** Aplica o detalhe nos materiais de pele/placa do bicho (uma vez por material, que é compartilhado entre os clones). */
export function detailFauna(id: string, root: THREE.Object3D) {
  const looks = SKINS[id];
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
      mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3()).length() || 1;
      m.roughness = L.rough;
      m.customProgramCacheKey = () => 'vesper-skin';
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, {
          uCells: { value: L.cells }, uBump: { value: L.bump }, uPlate: { value: L.plate }, uFur: { value: L.fur },
          uGlowAmt: { value: L.glowAmt }, uSize: { value: size },
          uGlow: { value: new THREE.Color(L.glow) }, uRim: { value: new THREE.Color(L.rim) }, uAccent: { value: new THREE.Color(L.accent) },
        });
        sh.vertexShader = VERT_HEAD + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;\n  vRestN = normal;');
        sh.fragmentShader = FRAG_HEAD + sh.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + COLOR_BODY)
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + FRAG_BODY)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + EMIT_BODY);
      };
      m.needsUpdate = true;
    }
  });
}
