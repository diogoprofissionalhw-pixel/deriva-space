// Água realista de Alísia para Three.js. Uso:
//   const agua = aplicaAgua(THREE, mundo, { sol: new THREE.Vector3(.4, .67, .6) });
//   no laço do jogo: agua.update(dt)
// Muda os materiais M_agua (rio, lagos, riachos), M_queda (cachoeiras) e M_espuma que já vêm no GLB. Não cria luz nem textura nova.
export function aplicaAgua(THREE, raiz, op = {}) {
  const U = { uT: { value: 0 }, uSol: { value: (op.sol ?? new THREE.Vector3(0.4, 0.67, 0.6)).clone().normalize() }, uCeu: { value: new THREE.Color(op.ceu ?? 0x6fb4ea) }, uAlto: { value: new THREE.Color(op.alto ?? 0x2467b8) } };
  const feitos = new Set();
  const liga = (m, vert, frag) => {
    const antes = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => { antes?.call(m, s, r); Object.assign(s.uniforms, U); vert(s); frag(s); };
    m.customProgramCacheKey = () => 'alisia_' + m.name; m.needsUpdate = true;
  };
  const ruido = `
    uniform float uT; uniform vec3 uSol, uCeu, uAlto; varying vec3 vMundo; varying vec2 vAg;
    float hA(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float nA(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hA(i), hA(i + vec2(1, 0)), f.x), mix(hA(i + vec2(0, 1)), hA(i + vec2(1, 1)), f.x), f.y); }
    float fA(vec2 p) { return nA(p) * .55 + nA(p * 2.1 + 7.) * .3 + nA(p * 4.3 + 3.) * .15; }`;
  const passa = (s, dado) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vMundo; varying vec2 vAg; ${dado ? 'attribute vec2 uv1;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n  vec4 mA = vec4(transformed, 1.);\n  #ifdef USE_INSTANCING\n  mA = instanceMatrix * mA;\n  #endif\n  vMundo = (modelMatrix * mA).xyz; vAg = ${dado ? 'vec2(uv1.x, 1. - uv1.y)' : 'vec2(0.)'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + ruido);
  };
  raiz.traverse((o) => {
    for (const m of o.isMesh ? [o.material].flat() : []) {
      if (feitos.has(m)) continue;
      if (m.name === 'M_agua') {
        feitos.add(m); m.transparent = true; m.depthWrite = false; m.roughness = 0.08; m.metalness = 0;
        liga(m, (s) => passa(s, !!o.geometry.attributes.uv1), (s) => {
          // duas camadas de ondas andando em sentidos cruzados, somem de longe para não cintilar
          s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `
            float dA = length(vViewPosition), lA = 1. / (1. + dA * .012);
            vec2 a = vMundo.xz / 7.;
            vec3 o1 = texture2D(normalMap, a + vec2(.021, .034) * uT).xyz * 2. - 1., o2 = texture2D(normalMap, a.yx * 1.73 + vec2(-.028, .019) * uT).xyz * 2. - 1., o3 = texture2D(normalMap, a * .31 + vec2(.006, -.009) * uT).xyz * 2. - 1.;
            vec2 iA = (o1.xy * .5 + o2.xy * .4 + o3.xy * .55) * .3 * lA;
            vec3 nM = normalize(vec3(iA.x, 1., iA.y)); normal = normalize((viewMatrix * vec4(nM, 0.)).xyz);`)
            .replace('#include <opaque_fragment>', `
            vec3 vA = normalize(cameraPosition - vMundo); float fr = .02 + .98 * pow(clamp(1. - max(dot(nM, vA), 0.), 0., 1.), 5.);
            vec3 rA = reflect(-vA, nM); rA.y = abs(rA.y); vec3 ceu = mix(uCeu, uAlto, pow(clamp(rA.y, 0., 1.), .55));
            float br = pow(max(dot(rA, uSol), 0.), 420.) * 5. + pow(max(dot(rA, uSol), 0.), 40.) * .22;
            // luz dançando no fundo raso
            float c1 = fA(vMundo.xz * .9 + uT * .22 + o1.xy), c2 = fA(vMundo.zx * 1.1 - uT * .19 + 9.); float ca = pow(clamp(1. - abs(c1 - c2) * 5., 0., 1.), 4.) * exp(-vAg.x * .9) * step(.001, vAg.x);
            float bolha = fA(vMundo.xz * 1.7 + vec2(uT * .35, -uT * .28) + o1.xy * .7); float es = smoothstep(.62 - vAg.y * .62, .82 - vAg.y * .5, bolha) * smoothstep(.02, .2, vAg.y);
            outgoingLight = mix(outgoingLight + ca * vec3(.25, .32, .24), ceu, clamp(fr, 0., 1.)) + br;
            outgoingLight = mix(outgoingLight, vec3(.92, .97, 1.), es * .85); diffuseColor.a = clamp(max(max(diffuseColor.a, fr), max(es * .9, min(br, 1.))), 0., 1.);
            #include <opaque_fragment>`);
        });
      } else if (m.name === 'M_queda') {
        feitos.add(m); m.transparent = true; m.depthWrite = false;
        liga(m, (s) => passa(s, false), (s) => {
          s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
            #ifdef USE_MAP
            float vel = .85; vec4 q1 = texture2D(map, vMapUv + vec2(0., -uT * vel)), q2 = texture2D(map, vMapUv * vec2(1.7, .55) + vec2(.37, -uT * vel * .62));
            float veu = fA(vec2(vMapUv.x * 7., vMapUv.y * 3. - uT * 2.4)); diffuseColor.rgb *= mix(q1.rgb, vec3(1.), q2.a * .45); diffuseColor.a *= clamp(q1.a * .85 + q2.a * .6, 0., 1.) * (.75 + .5 * veu) * smoothstep(0., .09, vMapUv.x) * smoothstep(1., .91, vMapUv.x);
            #endif`);
        });
      } else if (m.name === 'M_espuma') {
        feitos.add(m); m.transparent = true; m.depthWrite = false;
        liga(m, (s) => passa(s, false), (s) => {
          s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
            float nv = fA(vMundo.xz * .55 + vec2(0., vMundo.y * .8 - uT * 1.1)) * fA(vMundo.zy * .8 + uT * .3) * 3.4; diffuseColor.a *= clamp(nv + .15, 0., 1.) * .95 * pow(abs(dot(normalize(vNormal), normalize(vViewPosition))), 1.5);
            #include <opaque_fragment>`);
        });
      }
    }
  });
  return { uniforms: U, materiais: feitos.size, update(dt) { U.uT.value = (U.uT.value + dt) % 3600; } };
}
