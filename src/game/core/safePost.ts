import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/**
 * Proteção do pós-processamento contra pixels inválidos.
 *
 * Basta um único pixel NaN/infinito na cena (um shader que fez `pow` de número
 * negativo, uma normal de comprimento zero, um brilho aditivo que estourou a
 * meia-precisão do buffer) para o brilho (bloom) espalhá-lo pelos borrões até
 * cobrir a tela inteira — e NaN vira preto: a tela "pisca" de preto. Aqui o
 * filtro do brilho e a saída final trocam NaN por preto e limitam o resto, então
 * um pixel ruim fica sendo só um pixel.
 */
const SAFE = /* glsl */ `
vec3 derivaSafe( vec3 c, float hi ) {
  bvec3 n = isnan( c );
  c = clamp( c, 0.0, hi );
  return vec3( n.x ? 0.0 : c.x, n.y ? 0.0 : c.y, n.z ? 0.0 : c.z );
}
`;

function patch(shader: string, line: string, fix: string, lib = ''): string {
  if (!shader.includes(line)) {
    console.warn('safePost: trecho do shader não encontrado (versão nova do three?)');
    return shader;
  }
  return shader.replace('void main() {', lib + 'void main() {').replace(line, line + '\n' + fix);
}

/** Entrada do filtro de claridade do brilho: sem NaN e no máximo 40 (o bastante para o brilho). */
export function guardBloom(bloom: UnrealBloomPass) {
  const m = bloom.materialHighPassFilter;
  m.fragmentShader = patch(m.fragmentShader, 'vec4 texel = texture2D( tDiffuse, vUv );', 'texel.rgb = derivaSafe( texel.rgb, 40.0 );', SAFE);
  m.needsUpdate = true;
}

/**
 * Saída final: infinito vira branco antes do tone mapping (que daria NaN = preto).
 * O shader dela é GLSL ES 1.00 (sem `isnan`); o clamp ainda zera NaN na maioria das placas.
 */
export function guardOutput(pass: OutputPass) {
  const m = pass.material;
  m.fragmentShader = patch(m.fragmentShader, 'gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor.rgb = clamp( gl_FragColor.rgb, 0.0, 60000.0 );');
  m.needsUpdate = true;
}
