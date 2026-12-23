"""mundo.blend -> alisia_mundo.glb (com texturas, cópias por instância e clipes de voo)."""
from comum import *
import json, time
from vida import conserta
T = time.time(); bpy.ops.wm.open_mainfile(filepath=os.path.join(SAIDA, 'mundo.blend'))
for i in bpy.data.images:
    if i.filepath: i.filepath = os.path.join(TEX, os.path.basename(i.filepath.replace('\\', '/')))
# cópias: tira da cena, exporta uma de cada malha e grava as posições direto no arquivo (EXT_mesh_gpu_instancing)
import struct
from mathutils import Matrix
G, morre = {}, []
for o in bpy.data.objects:
    p = o.parent
    if o.type == 'MESH' and p and p.type == 'EMPTY' and p.name.split('_')[0] in ('mata', 'chao', 'cristal', 'caverna', 'longe', 'nuvem', 'nevoa'): G.setdefault((p.name, o.data.name), []).append((o.location.copy(), o.rotation_quaternion.copy(), o.scale.copy())); morre.append(o)
VOO = {}
for o in bpy.data.objects:
    if o.name.startswith('voo_') and o.animation_data:
        ac = o.animation_data.nla_tracks[0].strips[0].action; fc = [f for l in ac.layers for t in l.strips for c in t.channelbags for f in c.fcurves if f.array_index == 2][0]; VOO[o.name] = (fc.evaluate(0), fc.evaluate(360) - fc.evaluate(0)); o.animation_data_clear()
bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, 36
protos = {n: bpy.data.meshes[n] for _, n in G}; vazios = {bpy.data.objects[s] for s, _ in G}
bpy.data.batch_remove(morre + list(vazios))
for n, me in protos.items(): o = bpy.data.objects.new('MODELO_' + n, me); bpy.context.collection.objects.link(o)
print('grupos', len(G), 'cópias', sum(map(len, G.values())), flush=True)
arq = os.path.join(SAIDA, 'alisia_mundo.glb')
bpy.ops.export_scene.gltf(filepath=arq, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True, export_image_format='AUTO', export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_extras=False, export_cameras=False, export_lights=False)
conserta(arq); b = open(arq, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); j = json.loads(b[20:20 + n]); bn = bytearray(b[28 + n:]); bn += b'\0' * (-len(bn) % 4); sc = j['scenes'][0]; mod = {}
for i, no in enumerate(j['nodes']):
    if no.get('name', '').startswith('MODELO_'): mod[no['name'][7:]] = no['mesh']
velhos = {i for i, no in enumerate(j['nodes']) if no.get('name', '').startswith('MODELO_')}; sc['nodes'] = [i for i in sc['nodes'] if i not in velhos]
def acc(a, tipo):
    a = np.asarray(a, np.float32); j['bufferViews'].append(dict(buffer=0, byteOffset=len(bn), byteLength=a.nbytes)); bn.extend(a.tobytes()); j['accessors'].append(dict(bufferView=len(j['bufferViews']) - 1, componentType=5126, count=len(a), type=tipo)); return len(j['accessors']) - 1
pais = {}
for (s, m), L in sorted(G.items()):
    # Z para cima (Blender) -> Y para cima (glTF)
    t = [(p.x, p.z, -p.y) for p, q, e in L]; r = [(q.x, q.z, -q.y, q.w) for p, q, e in L]; e = [(e.x, e.z, e.y) for p, q, e in L]
    j['nodes'].append(dict(name=f'{s}__{m}', mesh=mod[m], extensions=dict(EXT_mesh_gpu_instancing=dict(attributes=dict(TRANSLATION=acc(t, 'VEC3'), ROTATION=acc(r, 'VEC4'), SCALE=acc(e, 'VEC3')))))); pais.setdefault(s, []).append(len(j['nodes']) - 1)
for s, f in pais.items(): j['nodes'].append(dict(name=s, children=f)); sc['nodes'].append(len(j['nodes']) - 1)
# voltas de 60 s: cinco quartos de volta por bando
def bruto(a, tipo, **k): i = acc(a, tipo); j['accessors'][i].update(k); return i
tp = bruto(np.arange(5) * 15., 'SCALAR', min=[0.], max=[60.]); an = dict(name='voos_60s', samplers=[], channels=[])
for i, no in enumerate(j['nodes']):
    if no.get('name') in VOO: a0, d = VOO[no['name']]; g = [(a0 + d * k) / 2 for k in range(5)]; an['samplers'].append(dict(input=tp, interpolation='LINEAR', output=acc([(0, math.sin(x), 0, math.cos(x)) for x in g], 'VEC4'))); an['channels'].append(dict(sampler=len(an['samplers']) - 1, target=dict(node=i, path='rotation')))
j.setdefault('animations', []).append(an)
for i in velhos: j['nodes'][i] = dict(name='vazio')
for k in ('extensionsUsed', 'extensionsRequired'): j[k] = sorted(set(j.get(k, []) + ['EXT_mesh_gpu_instancing']))
j['buffers'][0]['byteLength'] = len(bn); t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
b = struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(bn)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(bn), b'BIN\0') + bytes(bn); open(arq, 'wb').write(b)
inst = [n for n in j['nodes'] if 'EXT_mesh_gpu_instancing' in n.get('extensions', {})]
print('MB', round(len(b) / 1e6, 1), 'nós', len(j['nodes']), 'instâncias em', len(inst), 'malhas', len(j['meshes']), 'imagens', [i['name'] for i in j['images']], 'clipes', [(a['name'], len(a['channels'])) for a in j.get('animations', [])], 'ext', j.get('extensionsUsed'), round(time.time() - T))
print([(m['name'], m.get('alphaMode'), m['pbrMetallicRoughness'].get('baseColorFactor')) for m in j['materials']])
print({k for m in j['meshes'] for p in m['primitives'] for k in [tuple(p['attributes'])] })
