import * as THREE from 'three';

/**
 * Visual de Alísia (portado do `alisia_visual.js` do pacote do usuário): água, cachoeiras,
 * nuvens, folhas ao vento, chão de grama + rocha + areia e o descarte por distância; mais os
 * materiais animados que o usuário pediu — madeira com seiva correndo, pedra com veios de
 * minério que cintilam e cristais com luz viajando por dentro.
 *
 * O mundo pode ficar em qualquer lugar da cena: `uOff` é a posição dele, e todos os shaders
 * trabalham em coordenadas do mapa (`vMundo`, `camA`), então as texturas e a bruma dos vales
 * não mudam conforme o pouso.
 */
export interface DadosMundo {
  pouso: number[];
  ilhas: { id: string; peca: string; pos: number[]; giro?: number; escala?: number }[];
  quedas: { ilha: string; pos: number[]; dir: number[]; largura: number; altura: number; cai_em: number }[];
  pontes: { de: string; para: string; a: number[]; b: number[]; barriga: number }[];
  morros: { id: string; centro: number[]; galerias: number[][][] }[];
  tita: { pos: number[]; giro: number; escala: number; arena: number };
  rio: number[][];
  lagos: number[][];
}

const RUIDO = /* glsl */ `
  uniform float uT, uMat; uniform vec3 uSol, uCeu, uAlto, uOff; varying vec3 vMundo, vNM; varying vec2 vAg;
  #define camA (cameraPosition - uOff)
  float hA(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float nA(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hA(i), hA(i + vec2(1, 0)), f.x), mix(hA(i + vec2(0, 1)), hA(i + vec2(1, 1)), f.x), f.y); }
  float fA(vec2 p) { return nA(p) * .55 + nA(p * 2.1 + 7.) * .3 + nA(p * 4.3 + 3.) * .15; }
  vec2 gA(vec2 p, float c, float s) { return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }`;

/** Veios finos: linhas onde dois ruídos se cruzam (0 fora, 1 no meio do veio). */
const VEIO = /* glsl */ `
  float veioA(vec2 p, float fino) { return pow(clamp(1. - abs(fA(p) - fA(p.yx * 1.13 + 5.)) * fino, 0., 1.), 3.); }`;

/** Rocha com minério: veios de cobre e turquesa que cintilam e uma onda de luz que passa por eles. */
const MINERIO = /* glsl */ `
  {
    float dM = length(vViewPosition), kM = uMat * (1. - smoothstep(22., 70., dM));
    if (kM > .01) {
      vec3 wM = pow(abs(vNM), vec3(4.)); wM /= wM.x + wM.y + wM.z;
      vec2 pM = wM.y > .5 ? vMundo.xz : (wM.x > wM.z ? vMundo.zy : vMundo.xy);
      float regiao = smoothstep(.5, .68, nA(pM * .13 + 21.));
      if (regiao > .01) {
        float ve = veioA(pM * .62 + 3., 15.) * regiao, onda = pow(.5 + .5 * sin(dot(vMundo, vec3(.33, .52, .27)) - uT * 1.1), 6.);
        vec3 metal = mix(vec3(1., .56, .2), vec3(.2, .95, .9), smoothstep(.46, .54, nA(pM * .07 + 60.)));
        diffuseColor.rgb = mix(diffuseColor.rgb, metal * .55, ve * .75 * kM);
        // grãos que piscam conforme o olhar e o tempo
        vec2 gM = floor(pM * 9.); float sM = hA(gM), pis = pow(.5 + .5 * sin(uT * (1.4 + sM * 2.) + sM * 40. + dot(normalize(camA - vMundo), vec3(9., 5., 7.))), 18.);
        minerioA = metal * (ve * (.18 + 1.1 * onda) + step(.965, sM) * pis * regiao * 1.6 * (1. - smoothstep(8., 26., dM))) * kM;
      }
    }
  }`;

type Shader = THREE.WebGLProgramParametersWithUniforms;
type Mat = THREE.MeshStandardMaterial;

export interface Alcance { chao: number; cristal: number; caverna: number; nevoa: number; mata: number; troca: number; moita: number; pendente: number; /** Fração do capim e das flores que é plantada. */ plantio?: number }

export interface OpcoesVisual {
  sol: THREE.Vector3;
  dados: DadosMundo;
  alcance?: Partial<Alcance>;
  anisotropia?: number;
  /** Força das animações de madeira, pedra e cristal (0 desliga, para celular fraco). */
  materiais?: number;
}

interface Setor { o: THREE.Object3D; ps: THREE.InstancedMesh[]; caixa: THREE.Box3; grupo: string; peca: string; max: number; leve: THREE.Group | null; longe?: boolean; junto?: boolean }

export type VisualAlisia = ReturnType<typeof aplicaAlisia>;

export function aplicaAlisia(raiz: THREE.Object3D, op: OpcoesVisual) {
  const cor = (c: number) => ({ value: new THREE.Color(c) });
  const lagos = op.dados.lagos.slice(0, 3);
  const vazio = new THREE.CubeTexture();
  const v4 = (l?: number[]) => ({ value: l ? new THREE.Vector4(l[0], l[3], -l[1], l[2]) : new THREE.Vector4() });
  const U = {
    uT: { value: 0 }, uMat: { value: op.materiais ?? 1 }, uOff: { value: new THREE.Vector3() },
    uSol: { value: op.sol.clone().normalize() }, uCeu: cor(0x9fcdf0), uAlto: cor(0x3f86cc),
    uRef0: { value: vazio as THREE.Texture }, uRef1: { value: vazio as THREE.Texture }, uRef2: { value: vazio as THREE.Texture }, uRefOk: { value: 0 },
    uL0: v4(lagos[0]), uL1: v4(lagos[1]), uL2: v4(lagos[2]),
  };
  const uL = [U.uL0, U.uL1, U.uL2], uRef = [U.uRef0, U.uRef1, U.uRef2];

  // o carregador repete o material quando a malha tem cor de vértice: guarda todos pelo nome
  const mats: Record<string, Mat> = {}, todos: Record<string, Set<Mat>> = {}, malhas: THREE.Mesh[] = [];
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    malhas.push(m);
    for (const x of [m.material].flat() as Mat[]) { mats[x.name] ??= x; (todos[x.name] ??= new Set()).add(x); }
  });
  for (const m of Object.values(mats)) for (const t of [m.map, m.normalMap]) if (t) { t.anisotropy = op.anisotropia ?? 8; t.needsUpdate = true; }

  const troca = (s: Shader, a: string, b: string) => { s.fragmentShader = s.fragmentShader.replace(a, b); };
  /** Liga o código do pacote num material: varyings do mapa, ruído, o trecho `frag` e a bruma dos vales. */
  const liga = (m1: THREE.Material, chave: string, dado: boolean, frag: (s: Shader) => void, extra: Record<string, THREE.IUniform> = {}) => {
    for (const m of todos[m1.name] ?? [m1 as Mat]) {
      const a = m as unknown as Record<string, unknown>, b = m1 as unknown as Record<string, unknown>;
      for (const k of ['transparent', 'depthWrite', 'roughness', 'metalness', 'side']) a[k] = b[k];
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U, extra);
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec3 uOff; varying vec3 vMundo, vNM; varying vec2 vAg; ${dado ? 'attribute vec2 uv1;' : ''}\n#define camA (cameraPosition - uOff)`)
          .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 mA = vec4(transformed, 1.); vec3 nA_ = objectNormal;
          #ifdef USE_INSTANCING
          mA = instanceMatrix * mA; nA_ = mat3(instanceMatrix) * nA_;
          #endif
          vMundo = (modelMatrix * mA).xyz - uOff; vNM = normalize(mat3(modelMatrix) * nA_); vAg = ${dado ? 'vec2(uv1.x, 1. - uv1.y)' : 'vec2(0.)'};`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${RUIDO}\n//MAIS`);
        frag(s);
        // bruma dos vales: engrossa perto do chão e com a distância
        if (!/^(nuvem|espuma|bruma)$/.test(chave)) troca(s, '#include <fog_fragment>', `#include <fog_fragment>
        { float dB = distance(vMundo, camA), bB = (1. - exp(-dB * .0034)) * smoothstep(75., 6., vMundo.y) * .46; gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.72, .87, .96), bB * step(dB, 2500.)); }`);
      };
      m.customProgramCacheKey = () => `alisia_${chave}`;
      m.needsUpdate = true;
    }
  };

  // ── água
  if (mats.M_agua) {
    const m = mats.M_agua;
    m.transparent = true; m.depthWrite = false; m.roughness = 0.08; m.metalness = 0;
    liga(m, 'agua', true, (s) => {
      troca(s, '//MAIS', `
        uniform samplerCube uRef0, uRef1, uRef2; uniform float uRefOk; uniform vec4 uL0, uL1, uL2;
        // reflexo do lago, corrigido para uma esfera de 170 m em volta dele
        vec3 dirA(vec3 r, vec4 l) { vec3 p = vMundo - l.xyz; float b = dot(p, r), c = dot(p, p) - 28900.; return p + r * (-b + sqrt(max(b * b - c, 0.))); }`);
      troca(s, '#include <normal_fragment_maps>', `
        float dA = length(vViewPosition), lA = 1. / (1. + dA * .014); vec2 a = vMundo.xz / 7.;
        vec2 o1 = texture2D(normalMap, a + vec2(.021, .034) * uT).xy * 2. - 1.;
        vec2 o2 = gA(texture2D(normalMap, gA(a, .799, .602) * 1.73 + vec2(-.028, .019) * uT).xy * 2. - 1., .799, -.602);
        vec2 o3 = gA(texture2D(normalMap, gA(a, .326, .946) * .31 + vec2(.006, -.009) * uT).xy * 2. - 1., .326, -.946);
        vec2 iA = (o1 * .45 + o2 * .4 + o3 * .6) * .24 * lA; vec3 nM = normalize(vec3(iA.x, 1., iA.y)); normal = normalize((viewMatrix * vec4(nM, 0.)).xyz);`);
      troca(s, '#include <opaque_fragment>', `
        vec3 vA = normalize(camA - vMundo); float fr = .02 + .98 * pow(clamp(1. - max(dot(nM, vA), 0.), 0., 1.), 5.);
        vec3 rA = reflect(-vA, nM); rA.y = abs(rA.y); vec3 ceu = mix(uCeu, uAlto, pow(clamp(rA.y, 0., 1.), .55));
        if (uRefOk > .5) {
          float k0 = smoothstep(uL0.w * 1.45, uL0.w * 1.1, distance(vMundo.xz, uL0.xz)), k1 = smoothstep(uL1.w * 1.45, uL1.w * 1.1, distance(vMundo.xz, uL1.xz));
          float k2 = smoothstep(uL2.w * 1.45, uL2.w * 1.1, distance(vMundo.xz, uL2.xz));
          if (k0 + k1 + k2 < .01) ceu = mix(ceu, textureCube(uRef0, rA).rgb, .5); // rio e poços: a foto do lago grande, a meia força
          if (k2 > 0.) ceu = mix(ceu, textureCube(uRef2, dirA(rA, uL2)).rgb, k2);
          if (k0 > 0.) ceu = mix(ceu, textureCube(uRef0, dirA(rA, uL0)).rgb, k0);
          if (k1 > 0.) ceu = mix(ceu, textureCube(uRef1, dirA(rA, uL1)).rgb, k1);
        }
        float bs = max(dot(rA, uSol), 0.), br = pow(bs, 420.) * 5. + pow(bs, 40.) * .18;
        float c1 = fA(vMundo.xz * .9 + uT * .22 + o1), c2 = fA(vMundo.zx * 1.1 - uT * .19 + 9.); float ca = pow(clamp(1. - abs(c1 - c2) * 5., 0., 1.), 4.) * exp(-vAg.x * .9) * step(.001, vAg.x);
        vec2 pe = vMundo.xz * 1.7 + vec2(uT * .35, -uT * .28) + o1 * .7; float bolha = fA(pe) * .68 + fA(pe * 5. + 4.) * .32;
        float es = smoothstep(.66 - vAg.y * .7, .98 - vAg.y * .45, bolha) * smoothstep(.02, .3, vAg.y);
        outgoingLight = mix(outgoingLight + ca * vec3(.25, .32, .24), ceu, clamp(fr, 0., 1.)) + br;
        outgoingLight = mix(outgoingLight, vec3(.9, .96, 1.), es * .85); diffuseColor.a = clamp(max(max(diffuseColor.a, fr), max(es * .9, min(br, 1.))), 0., 1.);
        #include <opaque_fragment>`);
    });
  }
  // ── cachoeiras: véu contínuo que se rasga pela transparência conforme cai
  if (mats.M_queda) {
    const m = mats.M_queda;
    m.transparent = true; m.depthWrite = false;
    liga(m, 'queda', false, (s) => troca(s, '#include <map_fragment>', `
      float vq = vMapUv.y, desce = clamp(-vq * 8. / 70., 0., 1.); vec4 q1 = texture2D(map, vMapUv + vec2(0., -uT * .85)), q2 = texture2D(map, vMapUv * vec2(1.7, .55) + vec2(.37, -uT * .53));
      float veu = fA(vec2(vMapUv.x * 9., vq * 4. - uT * 3.)), rasga = smoothstep(.18, .62, veu + .45 - abs(desce) * .28);
      float bn = .04 + (.1 + .3 * desce) * fA(vec2(vq * 1.3 - uT * 1.1, vMapUv.x * 3.)); float beira = smoothstep(0., bn + .12, vMapUv.x) * smoothstep(1., .88 - bn, vMapUv.x);
      diffuseColor.rgb *= mix(q1.rgb, vec3(1.), .25 + q2.a * .5); diffuseColor.a *= clamp(q1.a * .8 + q2.a * .6, 0., 1.) * rasga * beira;`));
  }
  if (mats.M_espuma) {
    const m = mats.M_espuma;
    m.transparent = true; m.depthWrite = false;
    liga(m, 'espuma', false, (s) => troca(s, '#include <opaque_fragment>', `
      float nv = fA(vMundo.xz * .3 + vec2(0., vMundo.y * .45 - uT * .6)) * fA(vMundo.zy * .42 + uT * .2) * 3.4; diffuseColor.a *= clamp(nv, 0., 1.) * .9 * smoothstep(.05, .7, abs(dot(normalize(vNormal), normalize(vViewPosition))));
      #include <opaque_fragment>`));
  }
  // ── nuvens de borda macia
  if (mats.M_nuvem) {
    const m = mats.M_nuvem;
    m.transparent = true; m.depthWrite = false; m.side = THREE.FrontSide;
    liga(m, 'nuvem', false, (s) => troca(s, '#include <opaque_fragment>', `
      vec3 pn = vMundo * .016 + vec3(uT * .01, 0., 0.); float nu = fA(pn.xz + pn.y) * .5 + fA(pn.xy * 2.3 + pn.z) * .5, olha = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a = smoothstep(.04, .5, olha + (nu - .5) * .5) * .95; outgoingLight = mix(outgoingLight, vec3(.93, .96, 1.), .55) * (.93 + .12 * smoothstep(-.6, .7, vNM.y));
      #include <opaque_fragment>`));
  }
  // ── folhas: o verso não escurece; a luz atravessa; vento por vértice (uv1.x = quanto balança, uv1.y = fase)
  for (const nome of ['M_folha', 'M_petala']) if (mats[nome]) liga(mats[nome], nome, false, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; uniform float uT;').replace('#include <project_vertex>', `
      float fv = uv1.y * 6.283 + uT * 1.35; vec3 rv = vec3(0.);
      #ifdef USE_INSTANCING
      rv = instanceMatrix[3].xyz; fv += dot(rv.xz, vec2(.07, .05));
      #endif
      float rajada = .75 + .5 * sin(uT * .37 + rv.x * .02) * sin(uT * .23 + rv.z * .017);
      transformed.xz += uv1.x * vec2(sin(fv) + .35 * sin(fv * 2.7), .6 * cos(fv * .8)) * .13 * rajada;
      #include <project_vertex>`);
    if (nome === 'M_folha') troca(s, '#include <alphatest_fragment>', `vec2 tx = vMapUv * 1024.; float nv = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); diffuseColor.a *= 1. + nv * .28; // de longe o recorte não some
      #include <alphatest_fragment>`);
    troca(s, '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    troca(s, '#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * (.1 + .3 * pow(max(dot(normalize(vMundo - camA), uSol), 0.), 2.));
      #include <opaque_fragment>`);
  });

  // ── PEDRA: grão fino de perto e veios de minério que cintilam
  if (mats.M_rocha) liga(mats.M_rocha, 'rocha', false, (s) => {
    troca(s, '//MAIS', `${VEIO}\nvec3 minerioA;`);
    troca(s, '#include <map_fragment>', `#include <map_fragment>
      minerioA = vec3(0.);
      vec3 md = textureLod(map, vMapUv, 10.).rgb; float pf = .55 * (1. - smoothstep(5., 26., length(vViewPosition)));
      diffuseColor.rgb *= mix(vec3(1.), texture2D(map, vMapUv * 7.3).rgb / md, pf);
      ${MINERIO}`);
    troca(s, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += minerioA;');
  });

  // ── MADEIRA: a seiva sobe acesa pelas fendas da casca, em pulsos, e o tronco respira devagar
  if (mats.M_casca) liga(mats.M_casca, 'casca', false, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT, uMat;')
      .replace('#include <project_vertex>', `
      transformed += objectNormal * .012 * uMat * sin(uT * .9 + position.y * 1.7);
      #include <project_vertex>`);
    troca(s, '//MAIS', VEIO);
    troca(s, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float dS = length(vViewPosition), kS = uMat * (1. - smoothstep(14., 48., dS));
        if (kS > .01) {
          vec3 wS = abs(vNM); vec2 pS = wS.x > wS.z ? vMundo.zy : vMundo.xy; if (wS.y > .7) pS = vMundo.xz;
          // fendas compridas ao longo da fibra
          float fenda = veioA(vec2(pS.x * 2.6, pS.y * .55) + 2., 13.) * smoothstep(.42, .62, nA(pS * .35 + 31.));
          float sobe = pow(.5 + .5 * sin(vMundo.y * 1.5 - uT * 2.2 + nA(vMundo.xz * .3) * 9.), 8.);
          diffuseColor.rgb *= 1. - fenda * .35 * kS;
          totalEmissiveRadiance += mix(vec3(1., .5, .1), vec3(.55, 1., .35), nA(vMundo.xz * .05 + 8.)) * fenda * (.1 + 1.25 * sobe) * kS;
        }
      }`);
  });

  // ── CRISTAL: facetas com luz viajando por dentro, borda acesa e lampejos
  if (mats.M_cristal) liga(mats.M_cristal, 'cristal', false, (s) => {
    troca(s, '//MAIS', VEIO);
    troca(s, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if (uMat > .01) {
        vec3 vK = normalize(camA - vMundo); float borda = pow(1. - abs(dot(vNM, vK)), 2.5);
        // cada cristal pulsa na sua vez: a fase vem do lugar
        float fase = nA(floor(vMundo.xz * .35) * 3.1) * 6.283, pulso = .5 + .5 * sin(uT * 1.15 + fase);
        // luz interna: camadas vistas com o deslocamento do olhar, como se estivessem lá dentro
        vec3 dentro = vMundo - vK * .35; float camada = veioA(dentro.xy * 1.3 + dentro.z * .7 + vec2(0., -uT * .22), 7.);
        float anel = pow(.5 + .5 * sin(vMundo.y * 3.2 - uT * 2.6 + fase), 10.);
        vec3 tom = mix(vec3(.15, .95, 1.), vec3(.62, .55, 1.), .5 + .5 * sin(fase + uT * .25));
        vec2 gK = floor(dentro.xy * 11. + dentro.z * 5.); float lK = step(.975, hA(gK)) * pow(.5 + .5 * sin(uT * 2.3 + hA(gK + 3.) * 40.), 14.) * (1. - smoothstep(6., 34., length(vViewPosition)));
        totalEmissiveRadiance *= .7 + .55 * pulso;
        totalEmissiveRadiance += tom * (camada * .4 + anel * .55 + borda * (.25 + .3 * pulso) + lK * 2.2) * uMat;
      }`);
  });

  // ── o que brilha nas plantas pulsa devagar
  for (const nome of ['M_brilho_azul', 'M_brilho_laranja', 'M_brilho_magenta']) if (mats[nome]) liga(mats[nome], 'brilho', false, (s) =>
    troca(s, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= .75 + .6 * (.5 + .5 * sin(uT * 1.3 + dot(vMundo, vec3(.21, .4, .17))));'));

  // ── chão: grama, rocha e areia misturadas por peso, com o limite quebrado por ruído
  if (mats.M_grama && mats.M_rocha && mats.M_areia) {
    const m = mats.M_grama.clone();
    m.name = 'M_chao';
    const t = (n: string, k: 'map' | 'normalMap') => ({ value: mats[n][k] });
    liga(m, 'chao', true, (s) => {
      troca(s, '//MAIS', `${VEIO}\nuniform sampler2D tR, tRn, tA, tAn; vec2 wC; vec3 minerioA;`);
      troca(s, '#include <map_fragment>', `
        vec2 pg = vMundo.xz / 8.; float nl = fA(vMundo.xz * .55) * .7 + fA(vMundo.xz * 2.6) * .3 - .5, longe = smoothstep(30., 200., length(vViewPosition));
        wC = vec2(smoothstep(.44, .56, vAg.x + nl * .3), smoothstep(.36, .62, vAg.y + nl * .8));
        // o vento passa pela grama em ondas claras
        float ondaG = fA(vMundo.xz * .035 - vec2(.35, .22) * uT * .32);
        vec3 cg = mix(texture2D(map, pg).rgb, texture2D(map, gA(pg, .8, .6) * .37).rgb, .35 + .4 * longe) * (.9 + .24 * smoothstep(.42, .68, ondaG)), ca_ = texture2D(tA, pg * 1.6).rgb;
        vec3 wt = pow(abs(vNM), vec3(4.)); wt /= wt.x + wt.y + wt.z; vec3 pr = vMundo / 10., pl = vec3(gA(vMundo.xz, .819, .574), vMundo.y).xzy / 74. + .3; float dC = length(vViewPosition), lr = smoothstep(30., 380., dC), pf = .8 * (1. - smoothstep(6., 30., dC)) * wC.y;
        vec3 cr = texture2D(tR, pr.zy).rgb * wt.x + texture2D(tR, pr.xz).rgb * wt.y + texture2D(tR, pr.xy).rgb * wt.z;
        cr = mix(cr, (texture2D(tR, pl.zy).rgb * wt.x + texture2D(tR, pl.xz).rgb * wt.y + texture2D(tR, pl.xy).rgb * wt.z) * (.75 + .5 * fA(vMundo.xz * .011 + vMundo.y * .01)), lr);
        if (pf > .01) { vec3 pf7 = pr * 8.3 + .2; cr *= mix(vec3(1.), (texture2D(tR, pf7.zy).rgb * wt.x + texture2D(tR, pf7.xz).rgb * wt.y + texture2D(tR, pf7.xy).rgb * wt.z) / textureLod(tR, pr.xz, 10.).rgb, pf); }
        ca_ *= 1. - .42 * smoothstep(.56, .66, vAg.x + nl * .06); diffuseColor.rgb *= mix(mix(cg, cr, wC.y), ca_, wC.x);
        minerioA = vec3(0.);
        if (wC.y > .3) { vec3 antes = diffuseColor.rgb;
        ${MINERIO}
        float so = smoothstep(.3, .8, wC.y) * (1. - wC.x); diffuseColor.rgb = mix(antes, diffuseColor.rgb, so); minerioA *= so; }`);
      troca(s, '#include <normal_fragment_maps>', `
        vec2 dg = (texture2D(normalMap, pg).xy * 2. - 1.) * (1. - longe), da = texture2D(tAn, pg * 1.6).xy * 2. - 1., dr = (texture2D(tRn, pr.zy).xy * wt.x + texture2D(tRn, pr.xz).xy * wt.y + texture2D(tRn, pr.xy).xy * wt.z) * 2. - 1.;
        dr *= 1. - lr; if (pf > .01) { vec3 q7 = pr * 8.3 + .2; dr += ((texture2D(tRn, q7.zy).xy * wt.x + texture2D(tRn, q7.xz).xy * wt.y + texture2D(tRn, q7.xy).xy * wt.z) * 2. - 1.) * pf; } vec2 dt = mix(mix(dg * .8, dr, wC.y), da * .8, wC.x); vec3 nW = normalize(vNM + vec3(dt.x, 0., -dt.y) * (1. - .5 * abs(vNM.x)) + vec3(0., dt.y, 0.) * (wt.x + wt.z) * wC.y); normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);`);
      troca(s, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += minerioA;');
    }, { tR: t('M_rocha', 'map'), tRn: t('M_rocha', 'normalMap'), tA: t('M_areia', 'map'), tAn: t('M_areia', 'normalMap') });
    const ehChao = (o: THREE.Object3D) => /^(chao_\d|horizonte|morro_)/.test(o.name) || /^(chao_\d|horizonte|morro_)/.test(o.parent?.name ?? '');
    for (const o of malhas) if (!(o as THREE.InstancedMesh).isInstancedMesh && ehChao(o) && o.geometry.attributes.uv1) o.material = m;
  }

  // ── bruma: véus de névoa sob as ilhas e sobre o rio (viram para a câmera e somem de perto)
  {
    const D = op.dados, L: number[][] = [];
    for (const i of D.ilhas) if (!/^[NF]/.test(i.id) && Math.hypot(i.pos[0], i.pos[1]) < 420) L.push([i.pos[0], i.pos[1], Math.max(30, i.pos[2] * 0.42), 95]);
    D.rio.forEach((q, i) => { if (i % 9 === 4 && Math.hypot(q[0], q[1]) < 450) L.push([q[0], q[1], q[2] + 13, 85]); });
    const mb = new THREE.MeshBasicMaterial({ color: 0xe3f2fa, transparent: true, depthWrite: false, fog: false });
    mb.name = 'M_bruma';
    liga(mb, 'bruma', false, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vC;')
        .replace(/#include <project_vertex>[\s\S]*?vAg = vec2\(0\.\);/, `vB = position.xy; vC = instanceMatrix[3].xyz; vec3 lB = normalize(vec3(camA.z - vC.z, .001, vC.x - camA.x)); float eB = length(instanceMatrix[0].xyz);
        vMundo = vC + lB * position.x * eB * 1.9 + vec3(0., position.y * eB * .52, 0.); vNM = vec3(0., 1., 0.); vAg = vec2(0.); vec4 mvPosition = viewMatrix * vec4(vMundo + uOff, 1.); gl_Position = projectionMatrix * mvPosition;`);
      troca(s, '#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vC;');
      troca(s, '#include <opaque_fragment>', `float rB = 1. - length(vB * 2.), nB = fA(vB * vec2(5., 3.) + vC.xz * .1 + vec2(uT * .02, 0.));
        diffuseColor.a = smoothstep(0., .75, rB) * smoothstep(.2, .75, nB + rB * .35) * .34 * smoothstep(25., 110., distance(vC, camA));
        #include <opaque_fragment>`);
    });
    const n = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mb, L.length), M = new THREE.Matrix4();
    L.forEach((l, i) => n.setMatrixAt(i, M.makeScale(l[3], l[3], l[3]).setPosition(l[0], l[2], -l[1])));
    n.name = 'bruma';
    n.frustumCulled = false;
    n.renderOrder = 3;
    raiz.add(n);
  }

  // ── peso: setores de 125 m. Miudeza some longe; árvores e moitas trocam para a peça `_longe`
  const ALCANCE: Alcance = { chao: 95, cristal: 330, caverna: 170, nevoa: 600, mata: 1e9, troca: 105, moita: 210, pendente: 230, ...op.alcance };
  const setores: Setor[] = [], leves: Record<string, [THREE.BufferGeometry, THREE.Material | THREE.Material[]][]> = {};
  const cam = new THREE.Vector3(), cx = new THREE.Vector3();
  raiz.updateMatrixWorld(true);
  const partes = (o: THREE.Object3D) => ((o as THREE.InstancedMesh).isInstancedMesh ? [o] : o.children.filter((q) => (q as THREE.InstancedMesh).isInstancedMesh)) as THREE.InstancedMesh[];
  const nos: { o: THREE.Object3D; grupo: string; peca: string }[] = [], vistos = new Set<THREE.Object3D>();
  raiz.traverse((o) => {
    const k = /^(chao|mata|cristal|caverna|nevoa|longe|nuvem)_.*__(.+?)(_\d+)?$/.exec(o.name);
    if (k && partes(o).length && !(o.parent && vistos.has(o.parent))) { vistos.add(o); nos.push({ o, grupo: k[1], peca: k[2] }); }
  });
  for (const n of nos) if (n.peca.endsWith('_longe')) leves[n.peca.slice(0, -6)] ??= partes(n.o).map((q) => [q.geometry, q.material]);
  for (const n of nos) {
    const ps = partes(n.o), caixa = new THREE.Box3();
    ps.forEach((q) => { q.computeBoundingBox(); q.computeBoundingSphere(); caixa.union(q.boundingBox!.clone().applyMatrix4(q.matrixWorld)); });
    const st: Setor = { o: n.o, ps, caixa, grupo: n.grupo, peca: n.peca, max: (ALCANCE as unknown as Record<string, number>)[n.grupo] ?? 1e9, leve: null };
    if (n.grupo === 'mata') {
      if (/^(arbusto|samambaia|planta|pedra|cascalho)/.test(n.peca)) st.max = ALCANCE.moita * (/^pedra/.test(n.peca) ? 1.7 : 1);
      if (/^(hera|cipo|raizes)/.test(n.peca)) st.max = ALCANCE.pendente;
      if (/^(capim|flor)/.test(n.peca)) st.max = ALCANCE.chao * 1.6;
    }
    const lv = leves[n.peca];
    if (lv && !(n.o as THREE.InstancedMesh).isInstancedMesh) {
      const g = new THREE.Group();
      for (const [geo, mat] of lv) {
        const q = new THREE.InstancedMesh(geo, mat, ps[0].count);
        q.instanceMatrix = ps[0].instanceMatrix;
        q.boundingSphere = ps[0].boundingSphere;
        q.boundingBox = ps[0].boundingBox;
        q.name = 'leve';
        g.add(q);
      }
      g.visible = false;
      n.o.add(g);
      st.leve = g;
    }
    setores.push(st);
  }

  // ── o que está longe (árvores simples, rochas e nuvens do fundo) é desenhado junto: uma malha
  // instanciada por peça para o mapa todo, preenchida só com os setores à vista (centenas de
  // chamadas de desenho a menos; os setores originais ficam escondidos)
  interface Fatia { s: Setor; leve: boolean; m: THREE.Matrix4[]; r: THREE.Sphere; on: boolean }
  interface Junto { malha: THREE.InstancedMesh; fatias: Fatia[] }
  const juntos: Junto[] = [];
  {
    const porChave = new Map<string, Junto & { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; n: number }>(), volta = raiz.matrixWorld.clone().invert(), M = new THREE.Matrix4();
    const poe = (s: Setor, q: THREE.InstancedMesh, leve: boolean) => {
      const mat = q.material as THREE.Material, k = `${q.geometry.uuid}|${mat.uuid}`, m: THREE.Matrix4[] = [];
      const base = volta.clone().multiply(leve ? s.ps[0].matrixWorld : q.matrixWorld);
      for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, M); m.push(base.clone().multiply(M)); }
      let j = porChave.get(k);
      if (!j) porChave.set(k, (j = { malha: null as unknown as THREE.InstancedMesh, fatias: [], geo: q.geometry, mat: q.material, n: 0 }));
      j.fatias.push({ s, leve, m, r: s.caixa.getBoundingSphere(new THREE.Sphere()), on: false });
      j.n += m.length;
    };
    for (const s of setores) {
      if (s.leve) for (const q of s.leve.children) poe(s, q as THREE.InstancedMesh, true);
      else if (s.grupo === 'longe' || s.grupo === 'nuvem' || (s.grupo === 'mata' && s.peca.endsWith('_longe'))) { for (const q of s.ps) poe(s, q, false); s.junto = true; }
    }
    for (const j of porChave.values()) {
      const malha = new THREE.InstancedMesh(j.geo, j.mat, j.n);
      malha.name = 'junto';
      malha.count = 0;
      malha.frustumCulled = false; // quem descarta é `junta`, por setor
      const modelo = j.fatias[0].leve ? j.fatias[0].s.ps[0] : j.fatias[0].s.ps.find((q) => q.geometry === j.geo)!;
      malha.renderOrder = modelo.renderOrder;
      malha.receiveShadow = false;
      raiz.add(malha);
      juntos.push({ malha, fatias: j.fatias });
    }
  }
  const vista = new THREE.Frustum(), pv = new THREE.Matrix4(), esfera = new THREE.Sphere();
  const junta = (camera: THREE.Camera) => {
    vista.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const p of vista.planes) p.constant += 14;
    for (const j of juntos) {
      let mudou = false;
      for (const f of j.fatias) {
        esfera.copy(f.r).center.add(U.uOff.value);
        const on = (f.leve ? f.s.longe === true : true) && f.s.o.visible && vista.intersectsSphere(esfera);
        if (on !== f.on) { f.on = on; mudou = true; }
      }
      if (!mudou) continue;
      let n = 0;
      for (const f of j.fatias) if (f.on) for (const m of f.m) j.malha.setMatrixAt(n++, m);
      j.malha.count = n;
      j.malha.visible = n > 0;
      j.malha.instanceMatrix.clearUpdateRanges();
      j.malha.instanceMatrix.addUpdateRange(0, n * 16);
      j.malha.instanceMatrix.needsUpdate = true;
    }
  };

  // capim e flores: embaralhados, para a qualidade baixa plantar só uma parte sem abrir clareiras
  const plantio = new Map<THREE.InstancedMesh, number>();
  for (const s of setores) if (s.grupo === 'chao') {
    const A = new THREE.Matrix4(), B = new THREE.Matrix4(), n = s.ps[0].count, ordem: [number, number][] = [];
    for (let i = n - 1, h = 7919; i > 0; i--) { h = (h * 16807) % 2147483647; ordem.push([i, h % (i + 1)]); }
    for (const q of new Set(s.ps.map((x) => x.instanceMatrix))) {
      const m = s.ps.find((x) => x.instanceMatrix === q)!;
      if (m.count !== n) continue;
      for (const [i, j] of ordem) { m.getMatrixAt(i, A); m.getMatrixAt(j, B); m.setMatrixAt(i, B); m.setMatrixAt(j, A); }
      q.needsUpdate = true;
    }
    for (const q of s.ps) plantio.set(q, q.count);
  }

  let relogio = 0;
  const peso = (camera: THREE.Camera) => {
    camera.getWorldPosition(cam).sub(U.uOff.value);
    for (const s of setores) {
      const d = s.caixa.clampPoint(cam, cx).distanceTo(cam);
      s.o.visible = d < s.max;
      if (s.junto) for (const q of s.ps) q.layers.disableAll(); // desenhado por `junta`
      if (!s.leve) continue;
      s.longe = d > ALCANCE.troca;
      s.leve.visible = false;
      for (const q of s.ps) if (q !== s.o) q.visible = !s.longe;
    }
  };

  return {
    uniforms: U, setores, mats, malhas, peso,
    setAlcance(a: Partial<Alcance>) {
      Object.assign(ALCANCE, a);
      for (const [q, n] of plantio) q.count = Math.ceil(n * (ALCANCE.plantio ?? 1));
      for (const s of setores) {
        s.max = (ALCANCE as unknown as Record<string, number>)[s.grupo] ?? 1e9;
        if (s.grupo !== 'mata') continue;
        if (/^(arbusto|samambaia|planta|pedra|cascalho)/.test(s.peca)) s.max = ALCANCE.moita * (/^pedra/.test(s.peca) ? 1.7 : 1);
        if (/^(hera|cipo|raizes)/.test(s.peca)) s.max = ALCANCE.pendente;
        if (/^(capim|flor)/.test(s.peca)) s.max = ALCANCE.chao * 1.6;
      }
      relogio = 0;
    },
    /** Põe o mundo em `off` (posição do ponto [0, 0, 0] do mapa na cena). */
    mover(off: THREE.Vector3) {
      U.uOff.value.copy(off);
      raiz.position.copy(off);
      raiz.updateMatrixWorld(true);
      relogio = 0;
    },
    /** Fotografa o cenário em volta dos três lagos (ilhas e mata refletidas na água). */
    capturaReflexo(renderer: THREE.WebGLRenderer, cena: THREE.Scene, lado = 256) {
      const some = malhas.filter((o) => ['M_agua', 'M_espuma'].includes((o.material as THREE.Material).name) && o.visible);
      some.forEach((o) => { o.visible = false; });
      lagos.forEach((_, i) => {
        const rt = (uRef[i].value as THREE.Texture & { rt?: THREE.WebGLCubeRenderTarget }).rt
          ?? new THREE.WebGLCubeRenderTarget(lado, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
        const c = new THREE.CubeCamera(0.5, 5000, rt), l = uL[i].value;
        c.position.set(l.x, l.y + 1.5, l.z).add(U.uOff.value);
        c.updateMatrixWorld(true);
        c.update(renderer, cena);
        (rt.texture as THREE.Texture & { rt?: THREE.WebGLCubeRenderTarget }).rt = rt;
        uRef[i].value = rt.texture;
      });
      some.forEach((o) => { o.visible = true; });
      U.uRefOk.value = lagos.length === 3 ? 1 : 0;
    },
    update(dt: number, camera: THREE.Camera) {
      U.uT.value = (U.uT.value + dt) % 3600;
      relogio -= dt;
      if (relogio <= 0) { relogio = 0.25; peso(camera); }
      junta(camera);
    },
  };
}
