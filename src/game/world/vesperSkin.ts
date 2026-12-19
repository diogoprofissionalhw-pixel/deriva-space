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
  /** cor das pintas que brilham e quantas (0–1) */
  glow: number; glowAmt: number;
  /** brilho de borda (cor) */
  rim: number;
  rough: number;
}

export const SKINS: Record<string, Record<string, SkinLook>> = {
  cacador: {
    pele: { cells: 46, bump: 0.9, plate: 0.15, fur: 0, glow: 0x3fffd8, glowAmt: 0.0, rim: 0x5be8ff, rough: 0.63 },
    placa: { cells: 22, bump: 1.4, plate: 0.85, fur: 0, glow: 0x3fffd8, glowAmt: 0.0, rim: 0x5be8ff, rough: 0.52 },
  },
  escaravelho: {
    pele: { cells: 40, bump: 1.0, plate: 0.3, fur: 0, glow: 0xff3fd8, glowAmt: 0.0, rim: 0xff7ae6, rough: 0.66 },
    placa: { cells: 14, bump: 1.6, plate: 1, fur: 0, glow: 0xff3fd8, glowAmt: 0.0, rim: 0xff7ae6, rough: 0.46 },
    chifre: { cells: 30, bump: 0.8, plate: 0.6, fur: 0, glow: 0xff3fd8, glowAmt: 0, rim: 0xff7ae6, rough: 0.3 },
  },
  paco: {
    pele: { cells: 70, bump: 1.05, plate: 0, fur: 1, glow: 0x3fffd8, glowAmt: 0.0, rim: 0x9dfff0, rough: 0.75 },
    casco: { cells: 18, bump: 1.0, plate: 0.8, fur: 0, glow: 0x3fffd8, glowAmt: 0, rim: 0x9dfff0, rough: 0.35 },
    pluma: { cells: 60, bump: 1.18, plate: 0, fur: 1, glow: 0x3fffd8, glowAmt: 0, rim: 0x9dfff0, rough: 0.7 },
  },
  escorpiao: {
    pele: { cells: 44, bump: 0.9, plate: 0.5, fur: 0, glow: 0x3fffd8, glowAmt: 0.0, rim: 0x5be8ff, rough: 0.58 },
    placa: { cells: 18, bump: 1.5, plate: 1, fur: 0, glow: 0x3fffd8, glowAmt: 0.0, rim: 0x5be8ff, rough: 0.51 },
  },
};

const VERT_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
`;

const FRAG_HEAD = /* glsl */ `
varying vec3 vRest;
varying vec3 vRestN;
uniform vec3 uStretch;
uniform float uCells, uBump, uPlate, uFur, uGlowAmt, uSize;
uniform vec3 uGlow, uRim;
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
  // Uma segunda escala de grão quebra os reflexos largos nas placas.
  float skGrain = (sk_n(skP * vec3(4.1, 6.2, 3.5)) - 0.5) * skFiber;
  float skFur = 0.0;
  if (uFur > 0.0) {
    vec3 flow = vec3(skP.x, skP.y + 0.28 * skP.z + 0.6 * skBig, skP.z);
    skFur = (sk_n(flow * vec3(4.0, 5.5, 0.65)) - 0.5) * skFiber * uFur;
    diffuseColor.rgb *= 1.0 + skFur * 1.08;
  }
  // A superfície polida das placas contrasta com as bordas foscas.
  roughnessFactor = clamp(roughnessFactor + (skBig - 0.5) * 0.13
    + skSeam * skDetail * (0.07 + 0.18 * uPlate) + 0.18 * skFur + skGrain * 0.34, 0.18, 0.96);
  float skH = skDetail * skCrack * skDome * (1.0 - uFur * 0.85) + skFur * 0.88 + skBig * 0.25 + skGrain * 0.46;
  // relevo pelas derivadas de tela
  {
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
    vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
    float det = dot(sx, r1);
    float bx = dFdx(skH), by = dFdy(skH);
    vec3 grad = sign(det) * (bx * r1 + by * r2);
    vec3 slope = grad / max(abs(det), 1e-10);
    normal = normalize(normal - slope * (uBump * 0.014 / (1.0 + length(slope) * 0.009)));
  }
`;

const COLOR_BODY = /* glsl */ `
  // As linhas acompanham o eixo longitudinal do bicho (+Z).
  vec3 skLocal = vRest / max(uSize, 0.001);
  float skBig = sk_n(skLocal * 4.0);
  vec3 skP = skLocal * uCells * uStretch + vec3(0.7, 0.45, 0.3) * skBig;
  float skFoot = length(fwidth(skP));
  float skDetail = 1.0 - smoothstep(0.32, 1.15, skFoot);
  float skFiber = 1.0 - smoothstep(0.095, 0.38, skFoot);
  vec4 skV = sk_vor(skP);
  float skSeam = 1.0 - smoothstep(0.01, mix(0.17, 0.07, uPlate), skV.y - skV.x);
  {
    float cr = 1.0 - skSeam * skDetail;
    float tint = 1.0 + (skV.z - 0.5) * 0.27 * skDetail;                // cada célula um tom
    float belly = 1.0 - smoothstep(-0.6, 0.2, vRestN.y);  // barriga mais clara
    float mott = sk_n(vRest / uSize * 9.0);
    diffuseColor.rgb *= mix(mix(0.24, 0.88, uFur), 1.0, cr) * mix(tint, 1.0, uFur * 0.6) * (0.60 + mott * 0.86);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.55 + vec3(0.03), belly * 0.55);
  }
`;

const EMIT_BODY = /* glsl */ `
  {
    // algumas células têm uma pinta acesa no meio
    float dot1 = step(1.0 - uGlowAmt, fract(skV.z * 7.13)) * (1.0 - smoothstep(0.1, 0.3, skV.x)) * skDetail;
    totalEmissiveRadiance += uGlow * dot1 * 1.4;
    float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
    totalEmissiveRadiance += uRim * fres * 0.026;
  }
`;

const EMISSION_LIMIT: Record<string, number> = {
  M_esc_junta: 0.045, M_esc_olho: 1.65, M_cac_linha: 0.39, M_cac_olho: 1.65,
  M_esv_veio: 0.32, M_esv_ponta: 1.05, M_esv_nucleo: 1.15, M_paco_olho: 1.65,
};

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
      if (!L) {
        // Teto em luz linear. Preserva a cor, o alerta do Paco e o aviso do ferrão.
        const cap = EMISSION_LIMIT[m.name];
        if (cap !== undefined) {
          const peak = Math.max(m.emissive.r, m.emissive.g, m.emissive.b);
          if (peak > 0) m.emissiveIntensity = Math.min(m.emissiveIntensity, cap / peak);
          done.add(m);
        }
        continue;
      }
      done.add(m);
      // Os GLBs com mapas PBR já trazem o grão, a cor e a rugosidade.
      // Evita duplicar a textura e mantém o shader anterior nos modelos legados.
      if (m.map && m.normalMap && m.roughnessMap) continue;
      mesh.geometry.computeBoundingBox();
      const size = mesh.geometry.boundingBox!.getSize(new THREE.Vector3()).length() || 1;
      m.roughness = L.rough;
      if (m instanceof THREE.MeshPhysicalMaterial) {
        m.clearcoat = 0.025 * L.plate;
        m.clearcoatRoughness = 0.62;
        m.specularIntensity = L.fur > 0 ? 0.32 : 0.62;
      }
      m.customProgramCacheKey = () => 'vesper-skin-v4';
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, {
          uStretch: { value: id === 'paco' ? new THREE.Vector3(1, 1, 0.7)
            : id === 'cacador' ? new THREE.Vector3(1.1, 1.25, 0.76)
            : id === 'escorpiao' ? new THREE.Vector3(0.82, 1, 1.28) : new THREE.Vector3(1, 1, 1) },
          uCells: { value: L.cells }, uBump: { value: L.bump }, uPlate: { value: L.plate }, uFur: { value: L.fur },
          uGlowAmt: { value: L.glowAmt }, uSize: { value: size },
          uGlow: { value: new THREE.Color(L.glow) }, uRim: { value: new THREE.Color(L.rim) },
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
