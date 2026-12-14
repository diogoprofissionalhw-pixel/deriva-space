import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Atmosfera dos planetas (estilo "mundo vivo" de jogos de sobrevivência como
 * Subnautica), num passo só, em cor linear antes do brilho e do tom:
 *  - raios de sol: borrão radial do céu em direção ao sol; o que está na frente
 *    (morros, troncos, chapéus) corta os raios porque só o céu (profundidade no
 *    fundo) acende;
 *  - névoa que brilha na direção do sol (espalhamento): quanto mais longe e mais
 *    perto da direção do sol, mais a névoa pega a cor do sol;
 *  - cor: um pouco mais de saturação, sombras puxadas para a cor do planeta e
 *    vinheta suave.
 * Lê a profundidade do `RenderPass` (o alvo do compositor ganha `depthTexture`).
 * Só liga na qualidade alta, na superfície (ver `Game.updateAtmosphere`).
 */
export interface AtmosphereLook {
  /** Cor do sol na névoa e nos raios. */
  sun: number;
  /** Força do espalhamento na névoa e dos raios. */
  scatter: number;
  rays: number;
  /** Densidade da névoa de espalhamento (1/m). */
  density: number;
  /** Cor puxada nas sombras e saturação. */
  shadow: number;
  saturation: number;
}

const SHADER = {
  uniforms: {
    tColor: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uInvProj: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunUV: { value: new THREE.Vector2(0.5, 0.5) },
    uSunVis: { value: 0 },
    uSunCol: { value: new THREE.Color() },
    uScatter: { value: 0 },
    uRays: { value: 0 },
    uDensity: { value: 0.004 },
    uShadow: { value: new THREE.Color() },
    uSat: { value: 1 },
    uAspect: { value: 1 },
    uK: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform mat4 uInvProj;
    uniform mat4 uCamWorld;
    uniform vec3 uSunDir;
    uniform vec2 uSunUV;
    uniform float uSunVis;
    uniform vec3 uSunCol;
    uniform float uScatter;
    uniform float uRays;
    uniform float uDensity;
    uniform vec3 uShadow;
    uniform float uSat;
    uniform float uAspect;
    uniform float uK;
    varying vec2 vUv;

    float skyAt(vec2 uv) { return step(0.99995, texture2D(tDepth, uv).r); }

    void main() {
      vec4 base = texture2D(tColor, vUv);
      vec3 col = base.rgb;
      float d = texture2D(tDepth, vUv).r;
      float sky = step(0.99995, d);
      // raio da câmera (mundo) e distância até o que foi desenhado
      vec4 vp = uInvProj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vp.xyz /= vp.w;
      vec3 ray = normalize((uCamWorld * vec4(vp.xyz, 0.0)).xyz);
      float dist = sky > 0.5 ? 4000.0 : length(vp.xyz);

      // névoa iluminada pelo sol (duas lobas: uma larga e uma estreita)
      float c = max(dot(ray, uSunDir), 0.0);
      float phase = pow(c, 5.0) * 0.55 + pow(c, 48.0) * 1.6;
      float fogAmt = 1.0 - exp(-dist * uDensity);
      col += uSunCol * (uScatter * uK) * phase * fogAmt * (sky > 0.5 ? 0.22 : 1.0);

      // raios de sol: o céu perto do sol, borrado na direção dele
      if (uSunVis > 0.001 && uRays > 0.0) {
        vec2 dir = uSunUV - vUv;
        float acc = 0.0, w = 1.0, wsum = 0.0;
        const int N = 32;
        float jitter = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
        for (int i = 0; i < N; i++) {
          float t = (float(i) + jitter) / float(N);
          vec2 p = vUv + dir * t * 0.92;
          vec2 off = (p - uSunUV) * vec2(uAspect, 1.0);
          float glow = exp(-length(off) * 4.5);
          acc += skyAt(clamp(p, 0.001, 0.999)) * glow * w;
          wsum += w;
          w *= 0.965;
        }
        float rays = acc / wsum;
        col += uSunCol * rays * uRays * uSunVis * uK * (1.0 - sky * 0.55);
      }

      // cor: saturação, sombras na cor do planeta e vinheta suave
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = max(mix(vec3(lum), col, uSat), 0.0);
      col += uShadow * (1.0 - smoothstep(0.0, 0.25, lum)) * 0.035;
      vec2 q = (vUv - 0.5) * vec2(uAspect, 1.0);
      col *= mix(1.0, 0.72, smoothstep(0.45, 1.05, length(q)));
      gl_FragColor = vec4(col, base.a);
    }`,
};

export class AtmospherePass extends Pass {
  private quad: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  private tmp = new THREE.Vector3();

  constructor() {
    super();
    this.mat = new THREE.ShaderMaterial({ ...SHADER, uniforms: THREE.UniformsUtils.clone(SHADER.uniforms), depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.mat);
    this.enabled = false;
  }

  /**
   * Antes de desenhar: câmera, sol e o visual do planeta. `k` apaga tudo no
   * escuro (caverna, nave caída) e na subida.
   */
  setup(camera: THREE.PerspectiveCamera, sunDir: THREE.Vector3, look: AtmosphereLook, k: number) {
    const u = this.mat.uniforms;
    camera.updateMatrixWorld();
    u.uInvProj.value.copy(camera.projectionMatrixInverse);
    u.uCamWorld.value.copy(camera.matrixWorld);
    u.uSunDir.value.copy(sunDir).normalize();
    u.uSunCol.value.setHex(look.sun);
    u.uScatter.value = look.scatter;
    u.uRays.value = look.rays;
    u.uDensity.value = look.density;
    u.uShadow.value.setHex(look.shadow);
    u.uSat.value = look.saturation;
    u.uAspect.value = camera.aspect;
    u.uK.value = k;
    // sol na tela: some devagar quando sai da imagem ou fica atrás da câmera
    const p = this.tmp.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
    const ahead = this.tmp.copy(sunDir).dot(camera.getWorldDirection(new THREE.Vector3()));
    u.uSunUV.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    u.uSunVis.value = ahead <= 0 ? 0 : THREE.MathUtils.clamp((1.6 - edge) / 0.6, 0, 1) * Math.min(1, ahead * 3);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const u = this.mat.uniforms;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = readBuffer.depthTexture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.mat.dispose();
    this.quad.dispose();
  }
}
