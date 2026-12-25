/**
 * Gera as versões para celular do mundo de Alísia (`alisia_leve.glb` e `alisia_tita_leve.glb`) a
 * partir de `alisia_mundo.glb` e `alisia_tita.glb`: malhas simplificadas sem abrir frestas entre as
 * peças, metade das cartas de folha (maiores) e texturas de até 512. Nomes e lugares não mudam.
 *
 *   npm i --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 meshoptimizer sharp
 *   node scripts/alisia_leve.mjs <pasta com os .glb>
 *
 * Os .glb ficam fora do repositório (assets do Lovable).
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { simplifyPrimitive, textureCompress, reorder, quantize, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const PASTA = process.argv[2] ?? '.';
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const d = await io.read(PASTA + '/alisia_mundo.glb'),
  r = d.getRoot();
// [regex, razão, erro em metros]
const R = [
  [/^(gigante|ilha_F|horizonte)/, 0.16, 1.6],
  [/^media/, 0.3, 0.5],
  [/^(ilha|pequena)/, 0.35, 0.35],
  [/^morro/, 0.36, 0.22],
  [/^chao_/, 0.36, 0.16],
  [/^queda/, 0.22, 1.2],
  [/^agua/, 0.3, 0.05],
  [/_longe/, 0.35, 0.5],
  [/^nuvem/, 0.4, 1.5],
  [/^ponte/, 0.45, 0.1],
  [/^estalac/, 0.35, 0.12],
  [/./, 0.42, 0.06],
];
const skin = new Set();
for (const n of r.listNodes()) if (n.getSkin() && n.getMesh()) skin.add(n.getMesh());
const inst = new Map();
for (const n of r.listNodes()) {
  const e = n.getExtension('EXT_mesh_gpu_instancing'),
    m = n.getMesh();
  if (m) {
    const c = e ? e.getAttribute('TRANSLATION').getCount() : 1;
    inst.set(m, (inst.get(m) ?? 0) + c);
  }
}
let tot = [0, 0],
  tm = [0, 0];
const rel = [];
// cartas de folha: tira parte delas e aumenta as que ficam em volta do próprio centro
function cartas(p, manter, cresce, doc = d) {
  const ix = p.getIndices(),
    I = ix.getArray(),
    P = p.getAttribute('POSITION'),
    n = P.getCount(),
    pai = Int32Array.from({ length: n }, (_, i) => i);
  const f = (i) => {
    while (pai[i] !== i) i = pai[i] = pai[pai[i]];
    return i;
  };
  const mapa = new Map(),
    v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    P.getElement(i, v);
    const k = v.map((x) => x.toFixed(4)).join();
    if (mapa.has(k)) pai[f(i)] = f(mapa.get(k));
    else mapa.set(k, i);
  }
  for (let i = 0; i < I.length; i += 3) {
    pai[f(I[i])] = f(I[i + 1]);
    pai[f(I[i + 1])] = f(I[i + 2]);
  }
  const cs = new Map();
  for (let i = 0; i < n; i++) {
    const k = f(i);
    if (!cs.has(k)) cs.set(k, []);
    cs.get(k).push(i);
  }
  if (cs.size < 8) return false;
  const fica = new Set();
  let k = 0,
    ac = 0;
  for (const [id] of cs) {
    ac += manter;
    if (ac >= 1) {
      ac -= 1;
      fica.add(id);
    }
    k++;
  }
  const out = [];
  for (let i = 0; i < I.length; i += 3) if (fica.has(f(I[i]))) out.push(I[i], I[i + 1], I[i + 2]);
  const A = P.getArray().slice(),
    e = P.getElementSize();
  for (const id of fica) {
    const l = cs.get(id),
      c = [0, 0, 0];
    for (const i of l) for (let a = 0; a < 3; a++) c[a] += A[i * e + a] / l.length;
    for (const i of l) for (let a = 0; a < 3; a++) A[i * e + a] = c[a] + (A[i * e + a] - c[a]) * cresce;
  }
  const np = doc
    .createAccessor()
    .setType(P.getType())
    .setNormalized(P.getNormalized())
    .setArray(A)
    .setBuffer(doc.getRoot().listBuffers()[0]);
  p.setAttribute('POSITION', np);
  p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(out)).setBuffer(doc.getRoot().listBuffers()[0]));
  return true;
}
// rocha e chão: solda por posição, simplifica e refaz normais (com quinas) e o uv em caixa
function refaz(p, ra, er, quina, comUv) {
  const g = (n) => {
    const a = p.getAttribute(n);
    if (!a) return null;
    const e = a.getElementSize(),
      c = a.getCount(),
      o = new Float32Array(c * e),
      v = [];
    for (let i = 0; i < c; i++) {
      a.getElement(i, v);
      for (let k = 0; k < e; k++) o[i * e + k] = v[k];
    }
    return { o, e, a };
  };
  const P = g('POSITION'),
    U = g('TEXCOORD_0'),
    U1 = g('TEXCOORD_1'),
    C = g('COLOR_0'),
    I0 = p.getIndices().getArray(),
    mn = p.getAttribute('POSITION').getMin([]),
    mx = p.getAttribute('POSITION').getMax([]),
    ext = Math.max(...mx.map((x, i) => x - mn[i])),
    pq = ext / 30000;
  const mapa = new Map(),
    de = new Uint32Array(P.o.length / 3),
    pos = [],
    soma = [];
  const ex = [U1, C].filter(Boolean),
    ne = ex.reduce((s, x) => s + x.e, 0);
  for (let i = 0; i < de.length; i++) {
    const k = [0, 1, 2].map((a) => Math.round(P.o[i * 3 + a] / pq)).join();
    let j = mapa.get(k);
    if (j === undefined) {
      mapa.set(k, (j = pos.length / 3));
      pos.push(P.o[i * 3], P.o[i * 3 + 1], P.o[i * 3 + 2]);
      soma.push({ n: 0, v: new Float32Array(ne) });
    }
    de[i] = j;
    const s = soma[j];
    s.n++;
    let q = 0;
    for (const x of ex) for (let a = 0; a < x.e; a++) s.v[q++] += x.o[i * x.e + a];
  }
  let I = [];
  for (let i = 0; i < I0.length; i += 3) {
    const a = de[I0[i]],
      b = de[I0[i + 1]],
      c = de[I0[i + 2]];
    if (a !== b && b !== c && a !== c) I.push(a, b, c);
  }
  const PF = new Float32Array(pos),
    EA = new Float32Array(ne * soma.length);
  soma.forEach((s, i) => s.v.forEach((v, k) => (EA[i * ne + k] = v / s.n)));
  const [J] = ne
    ? MeshoptSimplifier.simplifyWithAttributes(
        new Uint32Array(I),
        PF,
        3,
        EA,
        ne,
        Array(ne).fill(0.02),
        null,
        Math.floor((I.length * ra) / 3) * 3,
        Math.min(0.2, er / ext),
        ['LockBorder'],
      )
    : MeshoptSimplifier.simplify(new Uint32Array(I), PF, 3, Math.floor((I.length * ra) / 3) * 3, Math.min(0.2, er / ext), ['LockBorder']);
  // escala do uv: mediana de |duv|/|dpos|
  let esc = 0;
  if (U && comUv) {
    const L = [];
    for (let i = 0; i < Math.min(I0.length, 3000); i += 3) {
      const a = I0[i],
        b = I0[i + 1],
        dp = Math.hypot(...[0, 1, 2].map((k) => P.o[a * 3 + k] - P.o[b * 3 + k])),
        du = Math.hypot(U.o[a * 2] - U.o[b * 2], U.o[a * 2 + 1] - U.o[b * 2 + 1]);
      if (dp > 1e-5) L.push(du / dp);
    }
    L.sort((x, y) => x - y);
    esc = L[L.length >> 1];
  }
  const F = [],
    viz = soma.map(() => []);
  for (let i = 0; i < J.length; i += 3) {
    const [a, b, c] = [J[i], J[i + 1], J[i + 2]].map((q) => [PF[q * 3], PF[q * 3 + 1], PF[q * 3 + 2]]),
      u = b.map((x, k) => x - a[k]),
      v = c.map((x, k) => x - a[k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...n) || 1;
    F.push({ n, d: n.map((x) => x / l) });
    for (let k = 0; k < 3; k++) viz[J[i + k]].push(i / 3);
  }
  const out = new Map(),
    oi = [],
    oP = [],
    oN = [],
    oU = [],
    oE = [];
  const cq = Math.cos((quina * Math.PI) / 180);
  for (let i = 0; i < J.length; i++) {
    const q = J[i],
      f = F[(i / 3) | 0],
      n = [0, 0, 0];
    for (const h of viz[q]) {
      const G = F[h];
      if (G.d[0] * f.d[0] + G.d[1] * f.d[1] + G.d[2] * f.d[2] >= cq) for (let k = 0; k < 3; k++) n[k] += G.n[k];
    }
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] = Math.round((n[k] / l) * 60) / 60;
    const ab = f.d.map(Math.abs),
      ax = esc ? (ab[1] >= ab[0] && ab[1] >= ab[2] ? 1 : ab[0] >= ab[2] ? 0 : 2) : 3;
    const k = q + '|' + n.join() + '|' + ax;
    let id = out.get(k);
    if (id === undefined) {
      out.set(k, (id = oP.length / 3));
      oP.push(PF[q * 3], PF[q * 3 + 1], PF[q * 3 + 2]);
      oN.push(...n);
      if (esc) {
        const [x, y, z] = [PF[q * 3], PF[q * 3 + 1], PF[q * 3 + 2]].map((v) => v * esc);
        oU.push(...(ax === 1 ? [x, z] : ax === 0 ? [z, y] : [x, y]));
      }
      for (let e = 0; e < ne; e++) oE.push(EA[q * ne + e]);
    }
    oi.push(id);
  }
  const bf = r.listBuffers()[0],
    ac = (t, a) => d.createAccessor().setType(t).setArray(a).setBuffer(bf),
    nv = oP.length / 3;
  p.setAttribute('POSITION', ac('VEC3', new Float32Array(oP)));
  p.setAttribute('NORMAL', ac('VEC3', new Float32Array(oN)));
  p.setAttribute('TEXCOORD_0', esc ? ac('VEC2', new Float32Array(oU)) : null);
  let q = 0;
  for (const [nm, x] of [
    ['TEXCOORD_1', U1],
    ['COLOR_0', C],
  ])
    if (x) {
      const a = new Float32Array(nv * x.e);
      for (let i = 0; i < nv; i++) for (let k = 0; k < x.e; k++) a[i * x.e + k] = oE[i * ne + q + k];
      q += x.e;
      p.setAttribute(nm, ac('VEC' + x.e, a));
    }
  p.setIndices(ac('SCALAR', new Uint32Array(oi)));
}
for (const m of r.listMeshes()) {
  const nome = m.getName(),
    k = inst.get(m) ?? 0;
  let a = 0,
    b = 0;
  for (const p of m.listPrimitives()) {
    const t = () => (p.getIndices()?.getCount() ?? 0) / 3,
      t0 = t();
    a += t0;
    const mat = p.getMaterial()?.getName() ?? '';
    if (!skin.has(m) && !p.listTargets().length && t0 > 40) {
      const folha = /folha|petala|erva|capim|brilho/i.test(mat);
      if (
        folha &&
        cartas(p, /_longe/.test(nome) ? 0.5 : /^(capim|flor|planta)/.test(nome) ? 0.6 : 0.6, /_longe/.test(nome) ? 1.38 : 1.25)
      ) {
      } else if (/^(chao_\d|morro_|horizonte)/.test(nome) && p.getAttribute('TEXCOORD_1')) {
        const [, ra, er] = R.find((q) => q[0].test(nome));
        refaz(p, ra, er, 180, false);
      } else if (mat === 'M_rocha') {
        const [, ra, er] = R.find((q) => q[0].test(nome));
        refaz(p, ra, Math.max(er, 0.09), 50, true);
      } else {
        const [, ra, er] = R.find((q) => q[0].test(nome)),
          P = p.getAttribute('POSITION'),
          mn = P.getMin([]),
          mx = P.getMax([]),
          ext = Math.max(...mx.map((x, i) => x - mn[i]));
        simplifyPrimitive(p, {
          simplifier: MeshoptSimplifier,
          ratio: ra,
          error: Math.min(0.2, er / ext),
          lockBorder: !folha && !/^queda/.test(nome),
        });
      }
    }
    b += t();
  }
  tot[0] += a * k;
  tot[1] += b * k;
  tm[0] += a;
  tm[1] += b;
  rel.push([nome, k, Math.round(a), Math.round(b)]);
}
rel.sort((x, y) => y[1] * y[3] - x[1] * x[3]);
console.log('no mapa', tot.map(Math.round), 'malhas', tm.map(Math.round));
console.log(
  rel
    .slice(0, 46)
    .map((x) => x.join(' '))
    .join('\n'),
);
const { Logger, Verbosity } = await import('@gltf-transform/core');
d.setLogger(new Logger(Verbosity.ERROR));
const arred = (doc) => {
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives())
      for (const [k, q] of [
        ['POSITION', 1024],
        ['TEXCOORD_0', 1024],
        ['TEXCOORD_1', 256],
      ]) {
        const a = p.getAttribute(k);
        if (!a) continue;
        const n = a.getCount(),
          e = a.getElementSize(),
          o = new Float32Array(n * e),
          v = [];
        for (let i = 0; i < n; i++) {
          a.getElement(i, v);
          for (let c = 0; c < e; c++) o[i * e + c] = Math.round(v[c] * q) / q;
        }
        a.setNormalized(false).setArray(o);
      }
};
await d.transform(
  prune({ keepAttributes: true, keepLeaves: true, keepExtras: true, keepSolidTextures: true }),
  textureCompress({ encoder: sharp, resize: [512, 512], quality: 82 }),
  arred,
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  quantize({ pattern: /^(NORMAL|COLOR|JOINTS|WEIGHTS)/, quantizeNormal: 8, quantizeColor: 8 }),
  (doc) => {
    doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  },
);
await io.write(PASTA + '/alisia_leve.glb', d);

// ── titã
{
  const dt = await io.read(PASTA + '/alisia_tita.glb'),
    rt = dt.getRoot();
  dt.setLogger(new Logger(Verbosity.ERROR));
  let a = 0,
    b = 0;
  for (const m of rt.listMeshes())
    for (const p of m.listPrimitives()) {
      const t = () => p.getIndices().getCount() / 3,
        t0 = t(),
        k = p.getMaterial()?.getName() ?? '';
      a += t0;
      if (m.getName() === 'tita') {
        if (t0 > 9000) {
          const P = p.getAttribute('POSITION'),
            mn = P.getMin([]),
            mx = P.getMax([]),
            e = Math.max(...mx.map((x, i) => x - mn[i]));
          simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.33, error: 0.35 / e, lockBorder: false });
          console.log('corpo', t0, t());
        }
      } else if (/folha|petala|brilho/.test(k)) cartas(p, 0.5, 1.38, dt);
      else if (t0 > 300) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.45, error: 0.01, lockBorder: true });
      b += t();
    }
  console.log(a, Math.round(b));
  await dt.transform(
    prune({ keepAttributes: true, keepLeaves: true, keepExtras: true, keepSolidTextures: true }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(NORMAL|COLOR|JOINTS|WEIGHTS)/, quantizeNormal: 8 }),
    (doc) => {
      doc
        .createExtension(EXTMeshoptCompression)
        .setRequired(true)
        .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
    },
  );
  await io.write(PASTA + '/alisia_tita_leve.glb', dt);
}
