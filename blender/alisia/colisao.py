"""mundo.blend -> alisia_colisao.glb: só o que é sólido, uma malha, só posições (chão, morros, ilhas, pontes, troncos, pedras)."""
from comum import *
import json, struct, re
bpy.ops.wm.open_mainfile(filepath=os.path.join(SAIDA, 'mundo.blend')); info = json.load(open(os.path.join(SAIDA, 'mundo.json')))
V, F, n, conta = [], [], 0, {}
def junta(v, f, q):
    global n
    f = np.asarray(f); V.append(np.asarray(v, float)); F.append(f + n); n += len(v); conta[q] = conta.get(q, 0) + len(f)
def tri(me): me.calc_loop_triangles(); f = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', f); return f.reshape(-1, 3)
def mundo(m, v): m = np.array(m); return v @ m[:3, :3].T + m[:3, 3]
CT = bpy.data.scenes.new('t')   # cena vazia: simplificar uma peça não recalcula o mundo
def leve(me, alvo):
    """Cópia da malha reduzida até `alvo` triângulos."""
    o = bpy.data.objects.new('t', me.copy()); CT.collection.objects.link(o); o.data.shape_key_clear() if hasattr(o.data, 'shape_key_clear') else None; k = len(tri(o.data))
    if k > alvo:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = alvo / k
        with bpy.context.temp_override(scene=CT, view_layer=CT.view_layers[0]): me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    else: me = o.data
    r = verts(me), tri(me); bpy.data.objects.remove(o); return r
bpy.context.view_layer.update(); cache = {}; TR = {}
def tronco(me):
    """Cilindro inclinado de 7 lados do pé até 3,5 m, medido na casca."""
    v = verts(me); k = [i for i, m in enumerate(me.materials) if m and m.name.startswith('M_casca')]; mi = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('material_index', mi); u = sorted({i for p, q in zip(me.polygons, mi) if q in k for i in p.vertices}); v = v[u]; A = []
    for z in (.9, 2.6): s = v[np.abs(v[:, 2] - z) < .5]; c = np.median(s[:, :2], 0) if len(s) > 3 else np.zeros(2); d = np.linalg.norm(s[:, :2] - c, axis=1) if len(s) > 3 else np.array([.25]); A.append((c, float(np.clip(np.percentile(d, 40), .16, 1.3))))
    (a, ra), (b, rb) = A; g = np.arange(7) * 2 * math.pi / 7; u = (b - a) / 1.7; anel = lambda z, r: np.c_[a + u * (z - .9) + np.c_[np.cos(g), np.sin(g)] * r, np.full(7, z)]; j = np.arange(7); return np.r_[anel(-.4, ra), anel(3.6, rb)], np.r_[np.c_[j, (j + 1) % 7, (j + 1) % 7 + 7], np.c_[j, (j + 1) % 7 + 7, j + 7]]
for o in bpy.data.objects:
    if o.type != 'MESH': continue
    nm, p = o.name, o.data.name
    if re.match(r'chao_\d', nm): v = verts(o.data); f = tri(o.data); f = f[(np.abs(v[f].mean(1)[:, :2]) < 460).all(1)]; u, i = np.unique(f, return_inverse=True); junta(mundo(o.matrix_world, v[u]), i.reshape(-1, 3), 'chao')
    elif re.match(r'morro_[abc]$', nm): v, f = leve(o.data, 30000); junta(mundo(o.matrix_world, v), f, 'morros')
    elif nm.startswith('ilha_') and not nm.startswith('ilha_F') and 'agua' not in nm and 'agua' not in p: v, f = leve(o.data, max(1500, int(len(tri(o.data)) * .45))); junta(mundo(o.matrix_world, v), f, 'ilhas')
    elif re.match(r'(arvore|palmeira)', p) and np.linalg.norm(np.array(o.matrix_world.translation)[:2]) < 455:
        b = re.sub(r'(_longe)?(\.\d+)?$', '', p); c = cache.get(b)
        if c is None: me = next(m for m in bpy.data.meshes if re.fullmatch(b + r'(\.\d+)?', m.name)); c = cache[b] = tronco(me)
        junta(mundo(o.matrix_world, c[0]), c[1], 'troncos')
    elif re.match(r'(pedra|lasca|arco|estalagmite|cristal_gigante)', p) and (max(o.matrix_world.to_scale()) * max(o.data.vertices[i].co.length for i in range(0, len(o.data.vertices), 5)) > .8):
        if p not in cache: cache[p] = leve(o.data, 900 if p[:4] in ('arco', 'lasc') else 64)
        junta(mundo(o.matrix_world, cache[p][0]), cache[p][1], 'pedras')
for q in info['pontes']:
    a, b = np.array(q['a']), np.array(q['b']); v = b - a; L = np.linalg.norm(v[:2]); d = np.array([v[0], v[1], 0]) / L; l = np.array([-d[1], d[0], 0]) * .8; k = int(L / 1.2) + 2; t = np.linspace(-.6 / L, 1 + .6 / L, k)[:, None]; c = a + v * t; tt = np.clip(t[:, 0], 0, 1); c[:, 2] += .16 - q['barriga'] * np.sin(math.pi * tt) ** 2; i = np.arange(k - 1)
    junta(np.r_[c - l, c + l], np.r_[np.c_[i, i + 1, i + 1 + k], np.c_[i, i + 1 + k, i + k]][:, ::-1], 'pontes')
    for s in (-1, 1): w = c[1:-1] + l * s * 1.12; m = k - 2; i2 = np.arange(m - 1); junta(np.r_[w - [0, 0, .1], w + [0, 0, 1.15]], np.r_[np.c_[i2, i2 + 1, i2 + 1 + m], np.c_[i2, i2 + 1 + m, i2 + m]], 'corrimão')
# lagos: piso invisível 1,05 m abaixo da água, para atravessar andando com a cabeça de fora
for x, y, R, z, fu in info['lagos']: g = np.arange(24) * math.pi / 12; junta(np.r_[[[x, y, z - 1.05]], np.c_[x + np.cos(g) * R * 1.1, y + np.sin(g) * R * 1.1, np.full(24, z - 1.05)]], [[0, i + 1, (i + 1) % 24 + 1] for i in range(24)], 'fundo dos lagos')
v = np.concatenate(V); f = np.concatenate(F).astype(np.uint32); v = np.c_[v[:, 0], v[:, 2], -v[:, 1]].astype(np.float32); ok = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1) > 1e-6; f = f[ok]
j = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=[0])], nodes=[dict(name='colisao', mesh=0)], meshes=[dict(name='colisao', primitives=[dict(attributes=dict(POSITION=0), indices=1)])], accessors=[dict(bufferView=0, componentType=5126, count=len(v), type='VEC3', min=v.min(0).tolist(), max=v.max(0).tolist()), dict(bufferView=1, componentType=5125, count=f.size, type='SCALAR')], bufferViews=[dict(buffer=0, byteOffset=0, byteLength=v.nbytes, target=34962), dict(buffer=0, byteOffset=v.nbytes, byteLength=f.nbytes, target=34963)], buffers=[dict(byteLength=v.nbytes + f.nbytes)])
t = json.dumps(j).encode(); t += b' ' * (-len(t) % 4); b = v.tobytes() + f.tobytes(); arq = os.path.join(SAIDA, 'alisia_colisao.glb'); open(arq, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(b)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(b), b'BIN\0') + b); print('colisão', len(f), 'triângulos', round(os.path.getsize(arq) / 1e6, 1), 'MB', conta)
