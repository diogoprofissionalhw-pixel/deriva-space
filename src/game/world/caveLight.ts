import * as THREE from 'three';

/**
 * Escuridão das cavernas. O sol e a luz ambiente são multiplicados por `occ`
 * (1 = céu aberto, 0 = fundo da caverna); a lanterna do capacete (luz pontual)
 * e o que brilha sozinho (minérios, cristais) continuam valendo. A luz e os reflexos
 * do mapa de ambiente (`scene.environment`, só em Hydra) também apagam com `occ`,
 * para o interior das naves e as cavernas continuarem escuros.
 */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= vOcc;',
);

function patch(sh: THREE.WebGLProgramParametersWithUniforms, vertexLine: string, decl: string) {
  sh.vertexShader = `${decl}\nvarying float vOcc;\n` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexLine}`);
  sh.fragmentShader = 'varying float vOcc;\n' + sh.fragmentShader
    .replace('#include <lights_fragment_begin>', LIGHTS)
    .replace('#include <lights_fragment_end>', [
      '#if defined( RE_IndirectDiffuse )\nirradiance *= mix( 0.2, 1.0, vOcc );\n#endif',
      '#if defined( USE_ENVMAP ) && defined( STANDARD )\niblIrradiance *= vOcc;\nradiance *= vOcc;\n#endif',
      '#include <lights_fragment_end>',
    ].join('\n'));
}

/** Material cujo escuro vem do atributo `occ` da geometria (malhas e instâncias das cavernas). */
export function occAttribute<T extends THREE.MeshStandardMaterial>(mat: T): T {
  mat.onBeforeCompile = (sh) => patch(sh, 'vOcc = occ;', 'attribute float occ;');
  mat.customProgramCacheKey = () => 'occ-attr';
  return mat;
}

/** Material cujo escuro vem de um uniforme (objetos que andam: bichos, minérios). */
export function occUniform<T extends THREE.MeshStandardMaterial>(mat: T, u: { value: number }): T {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOcc = u;
    patch(sh, 'vOcc = uOcc;', 'uniform float uOcc;');
  };
  mat.customProgramCacheKey = () => 'occ-uni';
  return mat;
}

/**
 * Deixa um objeto inteiro sensível à escuridão da caverna: clona os materiais
 * padrão dele e devolve o uniforme (0..1) para atualizar conforme a posição.
 */
export function shadeObject(obj: THREE.Object3D): { value: number } {
  const u = { value: 1 };
  // um clone por material (as peças que dividem material continuam dividindo)
  const done = new Map<THREE.Material, THREE.Material>();
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const swap = (m: THREE.Material) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      let c = done.get(m);
      if (!c) { c = occUniform(m.clone(), u); done.set(m, c); }
      return c;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  return u;
}
