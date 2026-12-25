// Diminui o GLB para a internet: normais e cores em 8 bits e EXT_meshopt_compression (o three já traz o decodificador).
// Uso: node comprime.mjs entrada.glb saida.glb   (precisa do pacote npm meshoptimizer)
import fs from 'fs'; import { MeshoptEncoder } from 'meshoptimizer'; await MeshoptEncoder.ready;
const b = fs.readFileSync(process.argv[2]), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n)), bin = b.subarray(28 + n);
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, NB = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, uso = new Map(), agua = new Set((j.materials ?? []).flatMap((m, i) => (m.name === 'M_agua' ? [i] : [])));
for (const m of j.meshes) for (const p of m.primitives) { for (const [k, a] of Object.entries(p.attributes)) uso.set(a, k === 'TEXCOORD_1' && agua.has(p.material) ? 'AGUA' : k); uso.set(p.indices, 'INDICES'); }
const dono = new Map(); j.accessors.forEach((a, i) => { if (dono.has(a.bufferView)) throw Error('vista dividida'); dono.set(a.bufferView, i); });
const pedaco = [], vistas = []; let off = 0, solto = 0; const poe = (u8) => { const o = off; pedaco.push(Buffer.from(u8)); off += u8.length; const pad = -off & 3; if (pad) { pedaco.push(Buffer.alloc(pad)); off += pad; } return o; };
j.bufferViews.forEach((v, i) => {
  let d = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); d = new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.length)); const ai = dono.get(i); if (ai === undefined) { vistas.push({ buffer: 0, byteOffset: poe(d), byteLength: d.length }); return; }
  const a = j.accessors[ai], k = uso.get(ai); let st = v.byteStride ?? NC[a.type] * NB[a.componentType], filtro;
  if (k === 'NORMAL' && a.componentType === 5126) { const f = new Float32Array(d.buffer), o = new Int8Array(a.count * 4); for (let q = 0; q < a.count; q++) for (let c = 0; c < 3; c++) o[q * 4 + c] = Math.round(Math.max(-1, Math.min(1, f[q * 3 + c])) * 127); d = new Uint8Array(o.buffer); st = 4; a.componentType = 5120; a.normalized = true; delete a.min; delete a.max; }
  else if (k === 'COLOR_0' && a.componentType === 5123) { const f = new Uint16Array(d.buffer), c = NC[a.type], o = new Uint8Array(a.count * 4); for (let q = 0; q < a.count; q++) for (let e = 0; e < c; e++) o[q * 4 + e] = Math.round(f[q * c + e] / 257); d = o; st = 4; a.componentType = 5121; a.normalized = true; }
  else if (k === 'POSITION') { d = MeshoptEncoder.encodeFilterExp(new Float32Array(d.buffer), a.count, 12, 16); filtro = 'EXPONENTIAL'; }
  if (st % 4 && k !== 'INDICES') { vistas.push({ buffer: 0, byteOffset: poe(d), byteLength: d.length }); return; }
  const modo = k === 'INDICES' ? 'TRIANGLES' : 'ATTRIBUTES', e = MeshoptEncoder.encodeGltfBuffer(d, a.count, st, modo);
  const nv = { buffer: 1, byteOffset: solto, byteLength: a.count * st, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: poe(e), byteLength: e.length, byteStride: st, count: a.count, mode: modo, ...(filtro ? { filter: filtro } : {}) } } }; if (['NORMAL', 'COLOR_0'].includes(k)) nv.byteStride = st; if (v.target) nv.target = v.target; solto += nv.byteLength + (-nv.byteLength & 3); vistas.push(nv);
});
j.bufferViews = vistas; j.buffers = [{ byteLength: off }, { byteLength: solto, extensions: { EXT_meshopt_compression: { fallback: true } } }];
for (const k of ['extensionsUsed', 'extensionsRequired']) j[k] = [...new Set([...(j[k] ?? []), 'EXT_meshopt_compression', 'KHR_mesh_quantization'])];
let t = Buffer.from(JSON.stringify(j)); t = Buffer.concat([t, Buffer.alloc(-t.length & 3, 32)]); const c = Buffer.concat(pedaco), h = Buffer.alloc(20), h2 = Buffer.alloc(8); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + t.length + c.length, 8); h.writeUInt32LE(t.length, 12); h.write('JSON', 16); h2.writeUInt32LE(c.length, 0); h2.write('BIN\0', 4); fs.writeFileSync(process.argv[3], Buffer.concat([h, t, h2, c])); console.log((b.length / 1e6).toFixed(1), '->', ((28 + t.length + c.length) / 1e6).toFixed(1), 'MB');
