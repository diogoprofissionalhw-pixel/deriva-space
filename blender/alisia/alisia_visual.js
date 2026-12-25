// Visual de Alísia para Three.js: água realista, cachoeiras, nuvens macias, folhas, chão (grama + rocha + areia).
//   const v = aplicaAlisia(THREE, mundo, { sol: direcaoDoSol, dados });   // dados = alisia_mundo.json (lagos, ilhas, rio)
//   v.capturaReflexo(renderer, cena);  // uma vez, depois de pousar (ilhas e mata refletidas nos lagos)
//   no laço do jogo: v.update(dt, camera)   // com a câmera, esconde miudezas longe e troca as árvores pela versão leve
const RUIDO = `
  uniform float uT; uniform vec3 uSol, uCeu, uAlto; varying vec3 vMundo, vNM; varying vec2 vAg;
  float hA(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float nA(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hA(i), hA(i + vec2(1, 0)), f.x), mix(hA(i + vec2(0, 1)), hA(i + vec2(1, 1)), f.x), f.y); }
  float fA(vec2 p) { return nA(p) * .55 + nA(p * 2.1 + 7.) * .3 + nA(p * 4.3 + 3.) * .15; }
  vec2 gA(vec2 p, float c, float s) { return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }`;
export function aplicaAlisia(THREE, raiz, op = {}) {
  const cor = (c) => ({ value: new THREE.Color(c) }), lagos = (op.lagos ?? op.dados?.lagos ?? []).slice(0, 3);
  const vazio = new THREE.CubeTexture();
  const U = { uT: { value: 0 }, uSol: { value: (op.sol ?? new THREE.Vector3(0.4, 0.67, 0.6)).clone().normalize() }, uCeu: cor(op.ceu ?? 0x9fcdf0), uAlto: cor(op.alto ?? 0x3f86cc),
    uRef0: { value: vazio }, uRef1: { value: vazio }, uRef2: { value: vazio }, uL2: { value: new THREE.Vector4(0, 0, 0, 0) }, uRefOk: { value: 0 }, uL0: { value: new THREE.Vector4(0, 0, 0, 0) }, uL1: { value: new THREE.Vector4(0, 0, 0, 0) } };
  lagos.forEach((l, i) => U["uL" + i].value.set(l[0], l[3], -l[1], l[2]));
  const mats = {}, todos = {}, malhas = [];
  raiz.traverse((o) => { if (o.isMesh) { malhas.push(o); for (const m of [o.material].flat()) { mats[m.name] ??= m; (todos[m.name] ??= new Set()).add(m); } } });
  for (const m of Object.values(mats)) for (const t of [m.map, m.normalMap]) if (t) { t.anisotropy = op.anisotropia ?? 8; t.needsUpdate = true; }
  const liga = (m1, chave, dado, frag, extra = {}) => { for (const m of todos[m1.name] ?? [m1]) {
    for (const k of ['transparent', 'depthWrite', 'roughness', 'metalness', 'side']) m[k] = m1[k];
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, extra);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vMundo, vNM; varying vec2 vAg; ${dado ? 'attribute vec2 uv1;' : ''}`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 mA = vec4(transformed, 1.); vec3 nA_ = objectNormal;
          #ifdef USE_INSTANCING
          mA = instanceMatrix * mA; nA_ = mat3(instanceMatrix) * nA_;
          #endif
          vMundo = (modelMatrix * mA).xyz; vNM = normalize(mat3(modelMatrix) * nA_); vAg = ${dado ? 'vec2(uv1.x, 1. - uv1.y)' : 'vec2(0.)'};`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + RUIDO + '\n//MAIS'); frag(s);
      // bruma dos vales: engrossa perto do chão e com a distância
      if (!/^(nuvem|espuma|bruma)$/.test(chave)) s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
        { float dB = distance(vMundo, cameraPosition), bB = (1. - exp(-dB * .0034)) * smoothstep(75., 6., vMundo.y) * .46; gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.72, .87, .96), bB * step(dB, 2500.)); }`);
    };
    m.customProgramCacheKey = () => 'alisia_' + chave; m.needsUpdate = true;
  } };
  const troca = (s, a, b) => { s.fragmentShader = s.fragmentShader.replace(a, b); };

  // ---- água
  if (mats.M_agua) { const m = mats.M_agua; m.transparent = true; m.depthWrite = false; m.roughness = 0.08; m.metalness = 0;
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
        vec3 vA = normalize(cameraPosition - vMundo); float fr = .02 + .98 * pow(clamp(1. - max(dot(nM, vA), 0.), 0., 1.), 5.);
        vec3 rA = reflect(-vA, nM); rA.y = abs(rA.y); vec3 ceu = mix(uCeu, uAlto, pow(clamp(rA.y, 0., 1.), .55));
        if (uRefOk > .5) {
          float k0 = smoothstep(uL0.w * 1.45, uL0.w * 1.1, distance(vMundo.xz, uL0.xz)), k1 = smoothstep(uL1.w * 1.45, uL1.w * 1.1, distance(vMundo.xz, uL1.xz));
          float k2 = smoothstep(uL2.w * 1.45, uL2.w * 1.1, distance(vMundo.xz, uL2.xz)); if (k0 + k1 + k2 < .01) ceu = mix(ceu, textureCube(uRef0, rA).rgb, .5); if (k2 > 0.) ceu = mix(ceu, textureCube(uRef2, dirA(rA, uL2)).rgb, k2); // rio e poços: a foto do lago grande, a meia força
          if (k0 > 0.) ceu = mix(ceu, textureCube(uRef0, dirA(rA, uL0)).rgb, k0); if (k1 > 0.) ceu = mix(ceu, textureCube(uRef1, dirA(rA, uL1)).rgb, k1);
        }
        float br = pow(max(dot(rA, uSol), 0.), 420.) * 5. + pow(max(dot(rA, uSol), 0.), 40.) * .18;
        float c1 = fA(vMundo.xz * .9 + uT * .22 + o1), c2 = fA(vMundo.zx * 1.1 - uT * .19 + 9.); float ca = pow(clamp(1. - abs(c1 - c2) * 5., 0., 1.), 4.) * exp(-vAg.x * .9) * step(.001, vAg.x);
        vec2 pe = vMundo.xz * 1.7 + vec2(uT * .35, -uT * .28) + o1 * .7; float bolha = fA(pe) * .68 + fA(pe * 5. + 4.) * .32;
        float es = smoothstep(.66 - vAg.y * .7, .98 - vAg.y * .45, bolha) * smoothstep(.02, .3, vAg.y);
        outgoingLight = mix(outgoingLight + ca * vec3(.25, .32, .24), ceu, clamp(fr, 0., 1.)) + br;
        outgoingLight = mix(outgoingLight, vec3(.9, .96, 1.), es * .85); diffuseColor.a = clamp(max(max(diffuseColor.a, fr), max(es * .9, min(br, 1.))), 0., 1.);
        #include <opaque_fragment>`);
    }); }
  // ---- cachoeiras: véu contínuo que se rasga pela transparência conforme cai
  if (mats.M_queda) { const m = mats.M_queda; m.transparent = true; m.depthWrite = false;
    liga(m, 'queda', false, (s) => troca(s, '#include <map_fragment>', `
      float vq = vMapUv.y, desce = clamp(-vq * 8. / 70., 0., 1.); vec4 q1 = texture2D(map, vMapUv + vec2(0., -uT * .85)), q2 = texture2D(map, vMapUv * vec2(1.7, .55) + vec2(.37, -uT * .53));
      float veu = fA(vec2(vMapUv.x * 9., vq * 4. - uT * 3.)), rasga = smoothstep(.18, .62, veu + .45 - abs(desce) * .28);
      float bn = .04 + (.1 + .3 * desce) * fA(vec2(vq * 1.3 - uT * 1.1, vMapUv.x * 3.)); float beira = smoothstep(0., bn + .12, vMapUv.x) * smoothstep(1., .88 - bn, vMapUv.x);
      diffuseColor.rgb *= mix(q1.rgb, vec3(1.), .25 + q2.a * .5); diffuseColor.a *= clamp(q1.a * .8 + q2.a * .6, 0., 1.) * rasga * beira;`)); }
  if (mats.M_espuma) { const m = mats.M_espuma; m.transparent = true; m.depthWrite = false;
    liga(m, 'espuma', false, (s) => troca(s, '#include <opaque_fragment>', `
      float nv = fA(vMundo.xz * .3 + vec2(0., vMundo.y * .45 - uT * .6)) * fA(vMundo.zy * .42 + uT * .2) * 3.4; diffuseColor.a *= clamp(nv, 0., 1.) * .9 * smoothstep(.05, .7, abs(dot(normalize(vNormal), normalize(vViewPosition))));
      #include <opaque_fragment>`)); }
  // ---- nuvens de borda macia
  if (mats.M_nuvem) { const m = mats.M_nuvem; m.transparent = true; m.depthWrite = false; m.side = THREE.FrontSide;
    liga(m, 'nuvem', false, (s) => troca(s, '#include <opaque_fragment>', `
      vec3 pn = vMundo * .016 + vec3(uT * .01, 0., 0.); float nu = fA(pn.xz + pn.y) * .5 + fA(pn.xy * 2.3 + pn.z) * .5, olha = abs(dot(normalize(vNormal), normalize(vViewPosition)));
      diffuseColor.a = smoothstep(.04, .5, olha + (nu - .5) * .5) * .95; outgoingLight = mix(outgoingLight, vec3(.93, .96, 1.), .55) * (.93 + .12 * smoothstep(-.6, .7, vNM.y));
      #include <opaque_fragment>`)); }
  // ---- folhas: o verso não escurece; a luz atravessa
  for (const nome of ['M_folha', 'M_petala']) if (mats[nome]) liga(mats[nome], nome, false, (s) => {
    // vento: uv1.x = quanto balança, uv1.y = fase
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; uniform float uT;').replace('#include <project_vertex>', `
      float fv = uv1.y * 6.283 + uT * 1.35; vec3 rv = vec3(0.);
      #ifdef USE_INSTANCING
      rv = instanceMatrix[3].xyz; fv += dot(rv.xz, vec2(.07, .05));
      #endif
      transformed.xz += uv1.x * vec2(sin(fv) + .35 * sin(fv * 2.7), .6 * cos(fv * .8)) * .11;
      #include <project_vertex>`);
    if (nome === 'M_folha') troca(s, '#include <alphatest_fragment>', `vec2 tx = vMapUv * 1024.; float nv = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); diffuseColor.a *= 1. + nv * .28; // de longe o recorte não some
      #include <alphatest_fragment>`);
    troca(s, '#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    troca(s, '#include <opaque_fragment>', `outgoingLight += diffuseColor.rgb * (.1 + .3 * pow(max(dot(normalize(vMundo - cameraPosition), uSol), 0.), 2.));
      #include <opaque_fragment>`); });
  // ---- rocha: grão fino de perto
  if (mats.M_rocha) liga(mats.M_rocha, 'rocha', false, (s) => troca(s, '#include <map_fragment>', `#include <map_fragment>
      vec3 md = textureLod(map, vMapUv, 10.).rgb; float pf = .55 * (1. - smoothstep(5., 26., length(vViewPosition)));
      diffuseColor.rgb *= mix(vec3(1.), texture2D(map, vMapUv * 7.3).rgb / md, pf);`));
  // ---- chão: grama, rocha e areia misturadas por peso, com o limite quebrado por ruído
  if (mats.M_grama && mats.M_rocha && mats.M_areia) {
    const m = mats.M_grama.clone(); m.name = 'M_chao'; const t = (n, k) => ({ value: mats[n][k] });
    liga(m, 'chao', true, (s) => {
      troca(s, '//MAIS', '\nuniform sampler2D tR, tRn, tA, tAn; vec2 wC;');
      troca(s, '#include <map_fragment>', `
        vec2 pg = vMundo.xz / 8.; float nl = fA(vMundo.xz * .55) * .7 + fA(vMundo.xz * 2.6) * .3 - .5, longe = smoothstep(30., 200., length(vViewPosition));
        wC = vec2(smoothstep(.44, .56, vAg.x + nl * .3), smoothstep(.36, .62, vAg.y + nl * .8));
        vec3 cg = mix(texture2D(map, pg).rgb, texture2D(map, gA(pg, .8, .6) * .37).rgb, .35 + .4 * longe), ca_ = texture2D(tA, pg * 1.6).rgb;
        vec3 wt = pow(abs(vNM), vec3(4.)); wt /= wt.x + wt.y + wt.z; vec3 pr = vMundo / 10., pl = vec3(gA(vMundo.xz, .819, .574), vMundo.y).xzy / 74. + .3; float dC = length(vViewPosition), lr = smoothstep(30., 380., dC), pf = .8 * (1. - smoothstep(6., 30., dC)) * wC.y;
        vec3 cr = texture2D(tR, pr.zy).rgb * wt.x + texture2D(tR, pr.xz).rgb * wt.y + texture2D(tR, pr.xy).rgb * wt.z;
        cr = mix(cr, (texture2D(tR, pl.zy).rgb * wt.x + texture2D(tR, pl.xz).rgb * wt.y + texture2D(tR, pl.xy).rgb * wt.z) * (.75 + .5 * fA(vMundo.xz * .011 + vMundo.y * .01)), lr);
        if (pf > .01) { vec3 pf7 = pr * 8.3 + .2; cr *= mix(vec3(1.), (texture2D(tR, pf7.zy).rgb * wt.x + texture2D(tR, pf7.xz).rgb * wt.y + texture2D(tR, pf7.xy).rgb * wt.z) / textureLod(tR, pr.xz, 10.).rgb, pf); }
        ca_ *= 1. - .42 * smoothstep(.56, .66, vAg.x + nl * .06); diffuseColor.rgb *= mix(mix(cg, cr, wC.y), ca_, wC.x);`);
      troca(s, '#include <normal_fragment_maps>', `
        vec2 dg = (texture2D(normalMap, pg).xy * 2. - 1.) * (1. - longe), da = texture2D(tAn, pg * 1.6).xy * 2. - 1., dr = (texture2D(tRn, pr.zy).xy * wt.x + texture2D(tRn, pr.xz).xy * wt.y + texture2D(tRn, pr.xy).xy * wt.z) * 2. - 1.;
        dr *= 1. - lr; if (pf > .01) { vec3 q7 = pr * 8.3 + .2; dr += ((texture2D(tRn, q7.zy).xy * wt.x + texture2D(tRn, q7.xz).xy * wt.y + texture2D(tRn, q7.xy).xy * wt.z) * 2. - 1.) * pf; } vec2 dt = mix(mix(dg * .8, dr, wC.y), da * .8, wC.x); vec3 nW = normalize(vNM + vec3(dt.x, 0., -dt.y) * (1. - .5 * abs(vNM.x)) + vec3(0., dt.y, 0.) * (wt.x + wt.z) * wC.y); normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);`);
    }, { tR: t('M_rocha', 'map'), tRn: t('M_rocha', 'normalMap'), tA: t('M_areia', 'map'), tAn: t('M_areia', 'normalMap') });
    const chao = (o) => /^(chao_\d|horizonte|morro_)/.test(o.name) || /^(chao_\d|horizonte|morro_)/.test(o.parent?.name ?? '');
    for (const o of malhas) if (!o.isInstancedMesh && chao(o) && o.geometry.attributes.uv1) o.material = m;
  }
  // ---- bruma: véus de névoa sob as ilhas e sobre o rio (viram para a câmera e somem de perto)
  if (mats.M_casca) liga(mats.M_casca, 'casca', false, () => {});
  if (op.dados) {
    const D = op.dados, L = []; for (const i of D.ilhas) if (!/^[NF]/.test(i.id) && Math.hypot(i.pos[0], i.pos[1]) < 420) L.push([i.pos[0], i.pos[1], Math.max(30, i.pos[2] * 0.42), 95]); D.rio.forEach((q, i) => { if (i % 9 === 4 && Math.hypot(q[0], q[1]) < 450) L.push([q[0], q[1], q[2] + 13, 85]); });
    const mb = new THREE.MeshBasicMaterial({ color: 0xe3f2fa, transparent: true, depthWrite: false, fog: false }); mb.name = 'M_bruma';
    liga(mb, 'bruma', false, (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vC;').replace('#include <project_vertex>', `vB = position.xy; vC = instanceMatrix[3].xyz; vec3 lB = normalize(vec3(cameraPosition.z - vC.z, .001, vC.x - cameraPosition.x)); float eB = length(instanceMatrix[0].xyz);
        vMundo = (modelMatrix * vec4(vC, 1.)).xyz + lB * position.x * eB * 1.9 + vec3(0., position.y * eB * .52, 0.); vec4 mvPosition = viewMatrix * vec4(vMundo, 1.); gl_Position = projectionMatrix * mvPosition;`).replace(/vec4 mA = [\s\S]*?vAg = vec2\(0\.\);/, '');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vC;'); troca(s, '#include <opaque_fragment>', `float rB = 1. - length(vB * 2.), nB = fA(vB * vec2(5., 3.) + vC.xz * .1 + vec2(uT * .02, 0.));
        diffuseColor.a = smoothstep(0., .75, rB) * smoothstep(.2, .75, nB + rB * .35) * .34 * smoothstep(25., 110., distance(vC, cameraPosition)); #include <opaque_fragment>`.replace('; #inc', ';\n#inc')); });
    const n = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mb, L.length), M = new THREE.Matrix4(); L.forEach((l, i) => n.setMatrixAt(i, M.makeScale(l[3], l[3], l[3]).setPosition(l[0], l[2], -l[1]))); n.name = 'bruma'; n.frustumCulled = false; n.renderOrder = 3; raiz.add(n);
  }
  // ---- peso: setores de 125 m. Miudeza some longe; árvores e moitas trocam para a peça `_longe`
  const ALCANCE = Object.assign({ chao: 95, cristal: 330, caverna: 170, nevoa: 600, mata: 1e9, troca: 105, moita: 210, pendente: 230 }, op.alcance), setores = [], leves = {}, cam = new THREE.Vector3(), cx = new THREE.Vector3();
  raiz.updateMatrixWorld(true);
  const partes = (o) => (o.isInstancedMesh ? [o] : o.children.filter((q) => q.isInstancedMesh)), nos = [];
  raiz.traverse((o) => { const k = /^(chao|mata|cristal|caverna|nevoa|longe|nuvem)_.*__(.+?)(_\d+)?$/.exec(o.name); if (k && partes(o).length && !nos.some((n) => n.o === o.parent)) nos.push({ o, grupo: k[1], peca: k[2] }); });
  for (const n of nos) if (n.peca.endsWith('_longe')) leves[n.peca.slice(0, -6)] ??= partes(n.o).map((q) => [q.geometry, q.material]);
  for (const n of nos) {
    const ps = partes(n.o), caixa = new THREE.Box3(); ps.forEach((q) => { q.computeBoundingBox(); q.computeBoundingSphere(); caixa.union(q.boundingBox.clone().applyMatrix4(q.matrixWorld)); });
    const st = { o: n.o, ps, caixa, max: ALCANCE[n.grupo] ?? 1e9, leve: null }; if (/^(arbusto|samambaia|planta|pedra|cascalho)/.test(n.peca) && n.grupo === 'mata') st.max = ALCANCE.moita * (/^pedra/.test(n.peca) ? 1.7 : 1);
    if (/^(hera|cipo|raizes)/.test(n.peca) && n.grupo === 'mata') st.max = ALCANCE.pendente;
    if (leves[n.peca] && !n.o.isInstancedMesh) { const g = new THREE.Group(); for (const [geo, mat] of leves[n.peca]) { const q = new THREE.InstancedMesh(geo, mat, ps[0].count); q.instanceMatrix = ps[0].instanceMatrix; q.boundingSphere = ps[0].boundingSphere; q.boundingBox = ps[0].boundingBox; q.name = 'leve'; g.add(q); } g.visible = false; n.o.add(g); st.leve = g; }
    setores.push(st);
  }
  let relogio = 0;
  const peso = (camera) => { camera.getWorldPosition(cam); for (const s of setores) { const d = s.caixa.clampPoint(cam, cx).distanceTo(cam); s.o.visible = d < s.max; if (s.leve) { s.leve.visible = d > ALCANCE.troca; s.ps.forEach((q) => { if (q !== s.o) q.visible = !s.leve.visible; }); } } };
  return {
    uniforms: U, setores, peso, materiais: Object.keys(mats),
    /** Fotografa o cenário em volta dos dois lagos. Chame uma vez (e de novo se a luz mudar muito). */
    capturaReflexo(renderer, cena, lado = 512) {
      const some = malhas.filter((o) => ['M_agua', 'M_espuma'].includes(o.material.name)); some.forEach((o) => (o.visible = false));
      lagos.forEach((l, i) => { const rt = new THREE.WebGLCubeRenderTarget(lado, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const c = new THREE.CubeCamera(0.5, 5000, rt); c.position.copy(U['uL' + i].value); c.position.y += 1.5; c.updateMatrixWorld(true); c.update(renderer, cena); U['uRef' + i].value = rt.texture; });
      some.forEach((o) => (o.visible = true)); U.uRefOk.value = lagos.length === 3 ? 1 : 0;
    },
    update(dt, camera) { U.uT.value = (U.uT.value + dt) % 3600; relogio -= dt; if (camera && relogio <= 0) { relogio = 0.25; peso(camera); } },
  };
}
