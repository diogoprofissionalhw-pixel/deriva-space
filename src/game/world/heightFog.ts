import * as THREE from 'three';

/**
 * Névoa de altura: além da névoa comum (some com a distância), uma névoa rasteira
 * que enche os vales e fica rala com a altura — os morros e as coisas altas
 * saem de dentro dela.
 *
 * Só a superfície dos planetas usa névoa linear (`THREE.Fog`), então o trecho de
 * névoa linear dos shaders vira esta. Os quatro parâmetros vão codificados nos
 * dois uniformes da névoa linear (ver `HeightFog.sync`):
 *   fogNear = queda (m, inteiro) + densidade × 10   (densidade < 0,1)
 *   fogFar  = base (y, inteiro) + névoa rasteira × 0,99  (0..1)
 */
const PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vFogWorld;
#endif`;

const VERTEX = /* glsl */ `
#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vFogWorld = cameraPosition + ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif`;

const PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	uniform vec3 fogColor;
	varying float vFogDepth;
	varying vec3 vFogWorld;
	#ifdef FOG_EXP2
		uniform float fogDensity;
	#else
		uniform float fogNear;
		uniform float fogFar;
	#endif
#endif`;

const FRAGMENT = /* glsl */ `
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float hfFall = max( 1.0, floor( fogNear ) );
		float hfDens = fract( fogNear ) * 0.1;
		float hfBase = floor( fogFar );
		float hfMist = fract( fogFar ) / 0.99 * 0.12;
		float hfDist = length( vFogWorld - cameraPosition );
		float hfY0 = max( cameraPosition.y - hfBase, 0.0 );
		float hfY1 = max( vFogWorld.y - hfBase, 0.0 );
		float hfDy = hfY1 - hfY0;
		float hfE0 = exp( - hfY0 / hfFall );
		float hfE1 = exp( - hfY1 / hfFall );
		// média da densidade rasteira ao longo do raio (integral exata da exponencial)
		float hfAvg = abs( hfDy ) > 0.05 ? hfFall * ( hfE0 - hfE1 ) / hfDy : 0.5 * ( hfE0 + hfE1 );
		float fogFactor = 1.0 - exp( - hfDens * hfDens * hfDist * hfDist - hfMist * hfDist * hfAvg );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

THREE.ShaderChunk.fog_pars_vertex = PARS_VERTEX;
THREE.ShaderChunk.fog_vertex = VERTEX;
THREE.ShaderChunk.fog_pars_fragment = PARS_FRAGMENT;
THREE.ShaderChunk.fog_fragment = FRAGMENT;

/** Névoa de distância + névoa rasteira (os parâmetros vão nos uniformes da névoa linear). */
export class HeightFog extends THREE.Fog {
  /** Névoa de distância (como a `FogExp2`). */
  density = 0;
  /** Névoa rasteira: 0..1 (1 = bem densa no fundo dos vales). */
  mist = 0;
  /** Altura (y do mundo) onde a névoa rasteira é cheia. */
  base = 0;
  /** Quantos metros acima da base a névoa rasteira cai para ~37%. */
  falloff = 8;

  constructor() {
    super(0x000000, 1, 2);
  }

  /** Codifica os parâmetros em `near`/`far` (lidos pelo shader acima). */
  sync() {
    this.near = Math.max(1, Math.round(this.falloff)) + THREE.MathUtils.clamp(this.density * 10, 0, 0.9999);
    this.far = Math.floor(this.base) + THREE.MathUtils.clamp(this.mist, 0, 1) * 0.99 * 0.9999;
  }
}
