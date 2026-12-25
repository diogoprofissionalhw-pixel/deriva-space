"""Monta Alísia inteira: chão, morros ocos, ilhas, água, pontes, mata, flores, pedras, cristais, nuvens e bichos voando.
Uso: mundo.py  -> mundo.blend, mundo.json   |   mundo.py foto <nome...>"""
import re, sys, time
from mapa import *
import bmesh
import plano, chao as CH
from chao import GAL, MORROS, gpiso
from vida import mat_cristal, mat_queda, mat_espuma, mat_nuvem
T0 = time.time(); rng = np.random.default_rng(2026)
def diz(*a): print(f'[{time.time() - T0:5.1f}s]', *a, flush=True)

def mat_certo(nome):
    n = nome.split('.')[0]
    f = {'M_cristal': mat_cristal, 'M_queda': mat_queda, 'M_espuma': mat_espuma, 'M_nuvem': mat_nuvem, 'M_agua': CH.agua_mat}
    if n in f: return f[n]()
    if n[2:] in ('rocha', 'grama', 'casca', 'folha', 'areia'): return M(n[2:])
    return None

def arruma_materiais():
    for m in bpy.data.materials[:]:
        if not m.users: continue
        c = mat_certo(m.name)
        if c and c != m: m.user_remap(c)
        elif not c and '.' in m.name and m.name.split('.')[0] in bpy.data.materials: m.user_remap(bpy.data.materials[m.name.split('.')[0]])
        elif not c and m.use_nodes and not any(x.type in ('VERTEX_COLOR', 'ATTRIBUTE') for x in m.node_tree.nodes):
            b = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None)
            if b: v = m.node_tree.nodes.new('ShaderNodeVertexColor'); v.layer_name = 'Col'; m.node_tree.links.new(v.outputs[0], b.inputs['Base Color'])

PR = {}   # peças prontas: nome -> malha única (para copiar sem repetir geometria)
def nome_dados(me):
    if me.color_attributes: me.color_attributes[0].name = 'Col'
    for l, n in zip(me.uv_layers, ('UV', 'Vento')): l.name = n
def carrega_glb(arq):
    antes = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=os.path.join(SAIDA, arq)); novos = [o for o in bpy.data.objects if o not in antes]
    for o in novos:
        if o.type == 'MESH': nome_dados(o.data)
    for r in [o for o in novos if not o.parent]:
        if r.type == 'ARMATURE': PR[r.name] = r; continue
        junta_peca(r.name, [o for o in [r, *r.children_recursive] if o.type == 'MESH'])
def junta_peca(nome, ms):
    if not ms: return
    bpy.context.view_layer.update(); bpy.ops.object.select_all(action='DESELECT')
    for o in ms: w = o.matrix_world.copy(); o.parent = None; o.matrix_world = w; o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); me = ms[0].data; me.name = nome; PR[nome] = me; bpy.data.objects.remove(ms[0])

SET = {}  # setores de 125 m: o jogo descarta o que não aparece
def setor(p, grupo='mata'):
    T = 700 if grupo in ('longe', 'nuvem') else 125; k = f'{grupo}_{int(p[0] // T):+d}_{int(p[1] // T):+d}'   # o que é distante vai em setores grandes
    if k not in SET: e = bpy.data.objects.new(k, None); bpy.context.collection.objects.link(e); SET[k] = e
    return SET[k]
NUM = {}
def poe(nome, p, giro=None, esc=1., normal=None, incl=0., grupo='mata'):
    """Copia a peça `nome` em p. normal: alinha o eixo z (ou -z para as penduradas) a ela, com força `incl`."""
    if nome not in PR: return
    o = bpy.data.objects.new(nome, PR[nome]); q = Vector((0, 0, 1))
    if normal is not None: q = Vector((0, 0, 1)).lerp(Vector(normal), incl).normalized()
    g = rng.uniform(0, 6.283) if giro is None else giro; o.rotation_mode = 'QUATERNION'; from mathutils import Quaternion
    o.rotation_quaternion = q.to_track_quat('Z', 'Y') @ Quaternion((0, 0, 1), g) if normal is not None else Quaternion((0, 0, 1), g)
    o.location = p; o.scale = (esc,) * 3 if np.isscalar(esc) else esc; o.parent = setor(p, grupo); bpy.context.collection.objects.link(o); NUM[nome] = NUM.get(nome, 0) + 1; return o

dados_i = plano.dados
def sorteia(cs):
    n = [c for c in cs if c[0] in PR]
    if not n: return None
    w = np.array([c[1] for c in n], float); return n[rng.choice(len(n), p=w / w.sum())][0]
PEDRAS = [(f'pedra_{c}', w) for c, w in zip('abcdefgh', (2, 2, 2, 2, 1.2, 1.2, .8, .8))]
FLORES = [('flor_magenta', 1), ('flor_laranja', 1), ('flor_azul', 1.4), ('planta_azul', 1)]
MATO = [('capim_a', 5), ('capim_b', 2)]; MOITA = [('arbusto_a', 2), ('arbusto_b', 1.5), ('samambaia', 2.4)]
ARV = [('arvore_a', 2), ('arvore_b', 2.4), ('arvore_c', 1.7), ('palmeira_a', .6), ('palmeira_b', .6)]

class Grade:
    """Para não nascer uma coisa dentro da outra."""
    def __init__(s, c=6.): s.c, s.d = c, {}
    def livre(s, p, r):
        i, j = int(p[0] // s.c), int(p[1] // s.c); k = int(r // s.c) + 2
        return all((p[0] - x) ** 2 + (p[1] - y) ** 2 > (r + q) ** 2 for a in range(i - k, i + k + 1) for b in range(j - k, j + k + 1) for x, y, q in s.d.get((a, b), ()))
    def marca(s, p, r): s.d.setdefault((int(p[0] // s.c), int(p[1] // s.c)), []).append((p[0], p[1], r))

def monta():
    limpa(); bpy.context.scene.render.fps = 24; [mat_certo(n) for n in ('M_rocha', 'M_grama', 'M_casca', 'M_folha', 'M_cristal', 'M_queda', 'M_espuma', 'M_nuvem', 'M_agua', 'M_areia')]; carrega_glb('plantas.glb'); carrega_glb('vida.glb')
    if os.path.exists(os.path.join(SAIDA, 'ilhas.glb')): pass
    I, PONTES = plano.monta(); assert not (e := plano.confere(I, PONTES)), e; diz('peças', len(PR), 'ilhas', len(I))
    # malhas grandes
    for arq in ('chao', 'morro_a', 'morro_b', 'morro_c'):
        with bpy.data.libraries.load(os.path.join(SAIDA, arq + '.blend')) as (de, pa): pa.objects = [o for o in de.objects if o.startswith(('chao', 'horizonte', 'agua', 'morro'))]
        for o in pa.objects: bpy.context.collection.objects.link(o)
    ilh = {}
    for f in sorted(os.listdir(plano.PARTE)):
        n, x = os.path.splitext(f)
        if x != '.blend': continue
        with bpy.data.libraries.load(os.path.join(plano.PARTE, f)) as (de, pa): pa.objects = [o for o in de.objects if o.startswith(n)]
        if n.startswith(('gigante', 'media', 'pequena')): ilh[n] = pa.objects
        else:
            for o in pa.objects: bpy.context.collection.objects.link(o)
            junta_peca(n, [o for o in pa.objects if o.type == 'MESH'])
    arruma_materiais(); dg = lambda: bpy.context.evaluated_depsgraph_get(); bpy.context.view_layer.update()
    from agua import pinta, AGUA_TILE       # riachos das ilhas: rasos, com espuma perto do lábio
    for n, obs in ilh.items():
        for o in obs:
            if o.type == 'MESH' and o.name.endswith('_agua'):
                me = o.data; v = verts(me); q = [np.array(k['pos']) for k in dados_i(n)['quedas']]; e = np.zeros(len(v)); inc = 1 - np.abs(normais(me)[:, 2])
                for k in q: e = np.maximum(e, suave(-np.linalg.norm(v - k, axis=1), -7, -1) * .7)
                u = me.uv_layers[0].data; a = np.empty(len(u) * 2, np.float32); u.foreach_get('uv', a); u.foreach_set('uv', a / AGUA_TILE); pinta(o, np.full(len(v), .85) - e * .3, np.maximum(e, suave(inc, .05, .4)))
    # raio no chão (malha final, sem os morros)
    vs, fs, n = [], [], 0
    for o in bpy.data.objects:
        if o.name.startswith('chao_') or o.name == 'horizonte': vs += [tuple(v.co) for v in o.data.vertices]; fs += [tuple(i + n for i in p.vertices) for p in o.data.polygons]; n = len(vs)
    CHAO = BVHTree.FromPolygons(vs, fs); MOR = {k: BVHTree.FromObject(bpy.data.objects[k], dg()) for k in MORROS}; del vs, fs
    def pisa(x, y):
        h = CHAO.ray_cast(Vector((x, y, 900)), Vector((0, 0, -1))); return h if h[0] else None
    # ---- ilhas no céu
    TOPO = {}; LEVE = {}; CT = bpy.data.scenes.new('t')
    def leve(me, alvo=2600):   # malha reduzida das ilhas distantes, uma por peça
        ch = (me.name, alvo)
        if ch not in LEVE:
            o = bpy.data.objects.new('t', me); CT.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, alvo / tris(o))
            with bpy.context.temp_override(scene=CT, view_layer=CT.view_layers[0]): LEVE[ch] = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
            LEVE[ch].name = f'{me.name}_leve{alvo}'; bpy.data.objects.remove(o)
        return LEVE[ch]
    for i, s in I.items():
        e = bpy.data.objects.new(f'ilha_{i}', None); bpy.context.collection.objects.link(e); e.location = s.pos; e.rotation_euler.z = math.radians(s.giro); e.scale = (s.esc, s.esc, s.esc * s.alt); alvo = {'p': 2000, 'm': 6500}.get(s.peca[0]) if i[0] == 'N' else {'p': 1200, 'm': 2600, 'g': 5000}[s.peca[0]] if i[0] == 'F' and int(i[1:]) > 6 else 0
        for o in ilh[s.peca]:
            if o.type == 'MESH': c = bpy.data.objects.new(f'ilha_{i}' + o.name[len(s.peca):] + '_m', leve(o.data, alvo) if alvo and not o.name.endswith('_agua') else o.data); bpy.context.collection.objects.link(c); c.parent = e
            if o.name == s.peca and s.peca not in TOPO: bpy.context.collection.objects.link(o); bpy.context.view_layer.update(); TOPO[s.peca] = BVHTree.FromObject(o, dg()); bpy.context.collection.objects.unlink(o)
    # ---- cachoeiras: caem até a primeira coisa embaixo
    info = dict(pouso=[0, 0, float(pisa(0, 0)[0].z)], ilhas=[], quedas=[], pontes=[], morros=[], bichos=[])
    def cai(p, fora):
        z = pisa(p[0], p[1])[0].z if abs(p[0]) < 3000 and abs(p[1]) < 3000 and pisa(p[0], p[1]) else -20; onde = 'chao'
        for x, y, R, zz, f in LAGOS:
            if np.hypot(p[0] - x, p[1] - y) < R * 1.1: z = max(z, zz); onde = 'lago'
        d, nv, w = rio_em(p[None, :2])
        if d[0] < w[0] * .8 and nv[0] > z: z = nv[0]; onde = 'rio'
        for k, s in I.items():
            if k == fora or s.pos[2] > p[2]: continue
            l = gira2(p - s.pos, -s.giro) / s.esc; h = TOPO[s.peca].ray_cast(Vector((l[0], l[1], 60)), Vector((0, 0, -1)))
            if h[0] and s.pos[2] + h[0].z * s.esc > z and s.pos[2] + h[0].z * s.esc < p[2] - 2: z = s.pos[2] + h[0].z * s.esc; onde = k
        return z, onde
    gira2 = plano.gira
    for i, p, d, w in plano.quedas(I):
        z, onde = cai(p + d * 1.6, i); H = p[2] - z; nm = 'queda_a' if w < 4 else 'queda_b' if w < 7.5 else 'queda_c'; larg = {'queda_a': 3, 'queda_b': 6, 'queda_c': 9}[nm]
        me = PR[nm].copy(); v = verts(me); hm = -v[:, 2].min(); k = H / hm; perto = v[:, 2] > -1.5; v[:, 2] = np.where(perto, v[:, 2], -1.5 + (v[:, 2] + 1.5) * (H - 1.5) / (hm - 1.5)); v[:, 0] *= w * 1.06 / larg * (1 + max(1., .13 * H / w - 1) * suave(-v[:, 2] / H, .01, .75)); me.vertices.foreach_set('co', v.ravel()); uv = me.uv_layers['UV'].data; a = np.empty(len(uv) * 2, np.float32); uv.foreach_get('uv', a); a[1::2] *= max(1, k * .75); uv.foreach_set('uv', a); ca = me.color_attributes['Col']; tipo = len(ca.data); a = np.empty(tipo * 4, np.float32); ca.data.foreach_get('color', a); a[3::4] = np.where(a[3::4] > .02, .5 + .5 * a[3::4], .3); ca.data.foreach_set('color', a); me.update(); me.name = f'queda_{i}'
        if i[0] != 'F':   # segundo véu, cruzado: a queda tem corpo também de lado
            m2 = me.copy(); w2 = verts(m2); yc = float(np.median(w2[w2[:, 2] < -H * .3, 1])); nv = np.c_[-(w2[:, 1] - yc), yc + w2[:, 0] * .8, w2[:, 2]]; m2.vertices.foreach_set('co', nv.ravel()); c2 = m2.color_attributes['Col']; k2 = np.empty(len(c2.data) * 4, np.float32); c2.data.foreach_get('color', k2); k2 = k2.reshape(-1, 4)
            zc = w2[:, 2] if c2.domain == 'POINT' else w2[np.array([l.vertex_index for l in m2.loops]), 2]; k2[:, 3] *= suave(-zc, 1.5, 9) * .85; c2.data.foreach_set('color', k2.ravel()); b_ = bmesh.new(); b_.from_mesh(me); b_.from_mesh(m2); b_.to_mesh(me); b_.free()
        o = bpy.data.objects.new(f'queda_{i}', me); bpy.context.collection.objects.link(o); o.location = p + np.array([0, 0, .12]); o.rotation_euler.z = math.atan2(d[1], d[0]) - math.pi / 2; info['quedas'].append(dict(ilha=i, pos=[*map(float, p)], dir=[*map(float, d)], largura=float(w), altura=float(H), cai_em=onde))
        if 'espuma_a' in PR and i[0] != 'F': poe('espuma_a', (*(p + d * 2.4)[:2], z + .05), esc=max(1.3, w / 2.2), grupo='nevoa')
    seco = [q['ilha'] for q in info['quedas'] if q['cai_em'] == 'chao' and q['ilha'][0] != 'F']; assert not seco, ('cachoeira fora da água, rode pocos.py e chao.py', seco)
    diz('quedas', [(q['ilha'], q['cai_em'], round(q['altura'])) for q in info['quedas']])
    # ---- pontes de cipó: tábua a tábua entre as âncoras
    for a, b, x, y in PONTES:
        v = y - x; n = np.linalg.norm(v[:2]); me = PR['ponte_cipo']
        if n > 50: diz('ponte longa demais, fora', a, b, round(n)); continue
        me = me.copy(); c = verts(me); t = c[:, 0] / 30; barr = 1.1 + n * .02; c[:, 2] += c[:, 0] * (30 - c[:, 0]) / 75 - barr * np.sin(math.pi * t) ** 2 + v[2] * t + .16; c[:, 0] *= n / 30; me.vertices.foreach_set('co', c.ravel()); me.update(); me.name = f'ponte_{a}_{b}'
        o = bpy.data.objects.new(me.name, me); bpy.context.collection.objects.link(o); o.location = x; o.rotation_euler.z = math.atan2(v[1], v[0]); info['pontes'].append(dict(de=a, para=b, a=[*map(float, x)], b=[*map(float, y)], barriga=barr))
    for a, b, x, y in plano.CIPOS:   # cipós dos arquipélagos: só enfeite, a mesma malha esticada
        v = y - x; n = np.linalg.norm(v[:2]); o = bpy.data.objects.new(f'ponte_ceu_{a}_{b}', leve(PR['ponte_cipo'], 1100)); bpy.context.collection.objects.link(o); o.location = x; o.rotation_euler = (0, -math.atan2(v[2], n), math.atan2(v[1], v[0])); o.scale = (np.linalg.norm(v) / 30, 1, 1)
    diz('arquipélagos', sum(i[0] == 'N' for i in I), 'longe', sum(i[0] == 'F' for i in I), 'cipós', len(plano.CIPOS))
    # ---- mata, flores e pedras nas ilhas
    for i, s in I.items():
        longe = i[0] == 'F'; bv = TOPO[s.peca]; g = Grade(3.); rios = [np.array(r['linha'], float) for r in s.d.get('rios', [])]; anc = [np.array(q['pos'][:2]) for q in s.d.get('ancoras', []) if q['tipo'] == 'ponte']; mae = 0; pl = s.d.get('plantio', [])
        for k, q in enumerate(sorted(pl, key=lambda q: -q['raio'])):
            p, r = np.array(q['pos']), q['raio']
            if any(np.linalg.norm(p[:2] - a) < 4.5 for a in anc): continue
            if r > 5 and mae < (2 if s.raio > 40 else 1 if s.raio > 20 else 0) and g.livre(p, 9): nm = 'arvore_mae'; mae += 1; R = 7
            elif r > 2.2 and g.livre(p, 3.4): nm = sorteia(ARV); R = 2.7
            elif r > 1.4 and g.livre(p, 1.3): nm = sorteia(MOITA + PEDRAS); R = 1.2
            else: continue
            g.marca(p, R); nm = nm + '_longe' if longe and nm + '_longe' in PR else nm; e = rng.uniform(.75, 1.15) * (.62 if s.raio < 12 and nm.startswith(('arv', 'pal')) else 1); poe(nm, s.ponto(p) - np.array([0, 0, .75 if nm.startswith('arvore_mae') else .12]), esc=e * s.esc, grupo='longe' if longe else 'mata')
        if longe: continue
        # rasteiras
        area = s.raio ** 2 * 3; m = 0 if i[0] == 'N' else int(area * .24)
        for x, y in rng.uniform(-s.raio * 1.15, s.raio * 1.15, (m, 2)):
            h = bv.ray_cast(Vector((x, y, 60)), Vector((0, 0, -1)))
            if not h[0] or h[1].z < .72 or any(np.min(np.linalg.norm(L[:, :2] - (x, y), axis=1) - L[:, 3] * .6) < .3 for L in rios) or any(np.linalg.norm(a - (x, y)) < 2.2 for a in anc) or not g.livre((x, y), .3): continue
            f = ruido(np.array([[x / 7, y / 7, 0]]), hash(i) % 999 if False else ord(i[0]) + len(i))[0]; nm = sorteia(FLORES) if f > .35 and rng.random() < .7 else sorteia(MOITA) if rng.random() < .1 else sorteia(MATO); poe(nm, s.ponto(np.array(h[0])) - np.array([0, 0, .05]), esc=rng.uniform(.75, 1.3), normal=h[1], incl=.5, grupo='chao')
        # hera e cipós na borda, cristais e raízes embaixo
        cx = np.array(s.d['caixa']); 
        for a in np.arange(0, 6.283, 5.2 / max(6, s.raio)):
            u = np.array([math.cos(a), math.sin(a)]); r = None
            for q in np.arange(s.raio * 1.3, 1, -.5):
                h = bv.ray_cast(Vector((*(u * q), 60)), Vector((0, 0, -1)))
                if h[0] and h[0].z > -4: r = q; break
            if r is None or any(np.linalg.norm(np.array(k['pos'][:2]) - u * r) < k['largura'] * .5 + 2.2 for k in s.d.get('quedas', [])) or any(np.linalg.norm(k - u * r) < 3 for k in anc): continue
            h = bv.ray_cast(Vector((*(u * (r - .5)), 60)), Vector((0, 0, -1)))
            if h[0] and rng.random() < .72: nm = sorteia([('hera_a', 2), ('hera_b', 2), ('hera_c', 1), ('cipo_a', 1.5), ('cipo_b', 1), ('raizes_a', .8)]); poe(nm, s.ponto(np.array(h[0]) - np.array([0, 0, .15])), giro=a + math.radians(s.giro) + math.pi / 2, esc=min(1.25, .5 + s.raio / 40) * rng.uniform(.8, 1.2))
        for k in s.d.get('cristais', []): poe(sorteia([('cristal_a', 2), ('cristal_b', 1), ('cristal_c', 1)]), s.ponto(k['pos']), normal=-s.dir(k['normal']), incl=1., esc=k['escala'] * 2., grupo='cristal')
        cv = s.d.get('caverna')
        if cv: 
            for chave, v in cv.items():
                if isinstance(v, list) and v and isinstance(v[0], dict) and 'normal' in v[0]:
                    for k in v:
                        nz = k['normal'][2]; nm = sorteia([('estalactite_a', 2), ('estalactite_b', 2), ('estalactite_c', 1), ('raiz_teto_a', 1)]) if nz < -.6 else sorteia([('cristal_chao', 1)]) if nz > .6 else sorteia([('cristal_a', 1), ('cristal_c', 2)])
                        if nm: up = nm == 'cristal_chao'; poe(nm, s.ponto(k['pos']), normal=(s.dir(k['normal']) * (1 if up else -1)) if nm[0] == 'c' else None, incl=1., esc=k.get('escala', 1.), grupo='caverna')
            if 'camara' in str(cv.keys()): 
                c = next(v for k, v in cv.items() if 'camara' in k); c = c.get('centro', c.get('pos')) if isinstance(c, dict) else c
                h = bv.ray_cast(Vector((c[0] + 4, c[1], c[2])), Vector((0, 0, -1)))
                if h[0]: poe('cristal_gigante', s.ponto(np.array(h[0])) - np.array([0, 0, .3]), esc=1., grupo='caverna')
        info['ilhas'].append(dict(id=i, peca=s.peca, pos=[*map(float, s.pos)], giro=s.giro, escala=s.esc))
    diz('ilhas enfeitadas', sum(NUM.values()))
    # ---- planície
    g = Grade(7.); g.marca((0, 0), POUSO_R + 5)
    def bom(p, folga=1.):
        d, nv, w = rio_em(p); ok = (d > w * .72 + folga) & (np.linalg.norm(p, axis=1) > POUSO_R + 4)
        for x, y, R, z, f in LAGOS: ok &= np.linalg.norm(p - (x, y), axis=1) > R * 1.2 + folga
        for m in MORROS.values(): ok &= borda_morro(m, p) > 1.08
        return ok & (np.linalg.norm(p - np.array(TITA['c']), axis=1) > 60)
    for m, k in ((MORROS[k], k) for k in MORROS):       # bocas das cavernas ficam livres
        for gl in GAL[k]:
            for e in (gl[0], gl[-1]):
                if abs(e[2]) < .2 and np.hypot(e[0], e[1]) > 40:
                    for t in np.linspace(.55, 1.15, 9): g.marca((m['c'][0] + e[0] * t, m['c'][1] + e[1] * t), 4)
    # agulhas e matacões grandes
    def espalha(n, R, esc, sortes, raio, dens=None, grupo='mata', incl=.0, zmin=.75, fundo=.15, longe=None, folga=1.):
        p = rng.uniform(-R, R, (n, 2)); p = p[np.linalg.norm(p, axis=1) < R]; ok = bom(p, folga)
        if raio >= .8: ok &= np.linalg.norm(p - np.array(TITA['c']), axis=1) > TITA['r'] + 2   # clareira da luta
        if dens is not None: ok &= dens(p) > rng.random(len(p))
        c = 0
        for q in p[ok]:
            if raio and not g.livre(q, raio): continue
            h = pisa(*q)
            if not h or h[1].z < zmin: continue
            nm = sorteia(sortes)
            if nm is None: return 0
            if raio >= .8: g.marca(q, raio)
            r = np.linalg.norm(q)
            if longe and r > longe and nm + '_longe' in PR: nm += '_longe'
            poe(nm, (q[0], q[1], h[0].z - fundo), esc=rng.uniform(*esc), normal=h[1] if incl else None, incl=incl, grupo=grupo); c += 1
        return c
    mata = lambda p: suave(fbm(np.c_[p, p[:, 0] * 0] / 120, 300, 3), -.18, .2) * suave(np.linalg.norm(p, axis=1), 34, 95)
    clar = lambda p: suave(-fbm(np.c_[p, p[:, 0] * 0] / 46, 310, 2), -.12, .22)
    rel = {}
    for a, d, nm, e in ((-20, 37, 'arvore_mae', .85), (172, 39, 'arvore_mae', .9), (258, 42, 'arvore_mae', .8), (22, 41, 'lasca_a', 1.1), (205, 40, 'lasca_b', 1.), (300, 38, 'pedra_a', 1.8), (62, 40, 'pedra_b', 1.7)):
        q = np.array([math.cos(math.radians(a)), math.sin(math.radians(a))]) * d
        if bom(q[None], 1.)[0]: poe(nm, (*q, pisa(*q)[0].z - .4), esc=e); g.marca(q, 5)
        for _ in range(26):
            u = q + rng.normal(0, 3.4, 2); h = pisa(*u)
            if bom(u[None], .5)[0] and np.linalg.norm(u - q) > 1.8: poe(sorteia([('samambaia', 3), ('planta_azul', 1), ('arbusto_a', 1)] + FLORES + MATO), (*u, h[0].z - .05), esc=rng.uniform(.8, 1.5), normal=h[1], incl=.4, grupo='chao')
    rel['agulhas'] = espalha(140, 440, (.8, 1.5), [('lasca_a', 1), ('lasca_b', 1), ('lasca_c', 1), ('arco_a', .25)], 9, zmin=.7, fundo=.6)
    rel['maes'] = espalha(150, 430, (.8, 1.15), [('arvore_mae', 1)], 11, mata, longe=230)
    rel['arvores'] = espalha(5200, 480, (.75, 1.3), ARV, 3.7, mata, longe=170)
    for bx, by, br in ((330, 25, 34), (395, -70, 30), (290, -175, 32), (-285, -300, 34), (-345, -190, 30), (365, 120, 28)):   # bosques nos vazios do leste e do sudoeste
        for q in np.array([bx, by]) + rng.normal(0, .5, (90, 2)) * br:
            if bom(q[None])[0] and g.livre(q, 3.4) and (h := pisa(*q)) and h[1].z > .75: g.marca(q, 3.4); poe(sorteia(ARV), (*q, h[0].z - .15), esc=rng.uniform(.8, 1.45))
        for q in np.array([bx, by]) + rng.normal(0, .75, (110, 2)) * br:
            if bom(q[None])[0] and g.livre(q, .9) and (h := pisa(*q)) and h[1].z > .7: g.marca(q, .9); poe(sorteia(MOITA), (*q, h[0].z - .1), esc=rng.uniform(.8, 1.6), normal=h[1], incl=.4)
        a = rng.uniform(0, 6.283); q0 = np.array([bx, by]) + np.array([math.cos(a), math.sin(a)]) * br * 1.1
        for j in range(rng.integers(4, 8)):
            q = q0 + rng.normal(0, 3.2, 2)
            if bom(q[None])[0] and (h := pisa(*q)): poe(sorteia(PEDRAS), (*q, h[0].z - .3), esc=rng.uniform(1.6, 2.8) if j < 2 else rng.uniform(.6, 1.3), normal=h[1], incl=.6)
    rel['pedras'] = espalha(1900, 470, (.7, 1.8), PEDRAS, 1.6, zmin=.55, incl=.6, fundo=.25)
    rel['cascalho'] = espalha(500, 430, (.8, 1.4), [('cascalho_a', 1), ('cascalho_b', 1)], 0, incl=.9, fundo=.05)
    rel['moitas'] = espalha(4200, 440, (.8, 1.5), MOITA, .9, lambda p: .1 + .85 * mata(p), incl=.4)
    rel['flores'] = espalha(11000, 400, (.9, 1.8), FLORES, 0, lambda p: 1.0 * suave(fbm(np.c_[p, p[:, 0] * 0] / 17, 333, 2), .12, .3), 'chao', .4, fundo=.04)
    rel['capim'] = espalha(46000, 420, (.9, 2.), MATO, 0, lambda p: (.12 + .75 * suave(fbm(np.c_[p, p[:, 0] * 0] / 13, 320, 2), -.12, .22)) * (1.15 - .45 * suave(np.linalg.norm(p, axis=1), 180, 400)), 'chao', .5, fundo=.05)
    rel['capim_perto'] = espalha(9000, 150, (.8, 1.7), MATO + [('samambaia', .5)], 0, lambda p: .15 + .8 * suave(fbm(np.c_[p, p[:, 0] * 0] / 11, 341, 2), -.1, .2), 'chao', .5, fundo=.05)
    rel['cristais'] = espalha(90, 420, (.6, 1.4), [('cristal_chao', 1)], 2.5, grupo='cristal', incl=.7)
    # margem do rio e dos lagos
    L = RIOC; c = 0
    for k in np.arange(0, len(L) - 1, .22):
        a, b = L[int(k)], L[int(k) + 1]; q = a + (b - a) * (k % 1); t = b[:2] - a[:2]; t = t / np.linalg.norm(t)
        for sd in (-1, 1):
            p = q[:2] + np.array([-t[1], t[0]]) * sd * (q[3] * rng.uniform(.62, .95) + rng.normal(0, .5)); h = pisa(*p)
            if h and np.linalg.norm(p) < 470 and h[1].z > .5 and h[0].z > q[2] - .12: nm = sorteia([('capim_b', 3), ('samambaia', 2), ('planta_azul', 1.4)] + [(p, w * .22) for p, w in PEDRAS[:4]]); c += poe(nm, (*p, h[0].z - .12), esc=rng.uniform(.8, 1.5), normal=h[1], incl=.4, grupo='chao') is not None
    for x, y, R, z, f in LAGOS:
        for a in np.arange(0, 6.283, 1.6 / R):
            p = np.array([x, y]) + np.array([math.cos(a), math.sin(a)]) * R * rng.uniform(1.0, 1.22); h = pisa(*p)
            if h and h[0].z > z - .12: nm = sorteia([('capim_b', 3), ('samambaia', 2), ('planta_azul', 1.4), ('flor_azul', 1)] + [(p, w * .22) for p, w in PEDRAS[:4]]); c += poe(nm, (*p, h[0].z - .12), esc=rng.uniform(.8, 1.5), normal=h[1], incl=.4, grupo='chao') is not None
    rel['margens'] = c; diz('planície', rel)
    # fendas das encostas onde o jogador entalava: tapadas com pedra
    for x, y, z in ((228.1, 137, 17.2), (-132.2, -138.4, 25.8), (-169.1, -73.1, 29.3), (133, 240.2, 27.1)): poe('pedra_b', (x, y, z - 1.2), esc=1.15)
    # ---- morros: em cima, mata; dentro, cristais, estalactites, cogumelos
    for k, m in MORROS.items():
        bv = MOR[k]; c = Vector((*m['c'], m['n'])); g2 = Grade(3.); n = 0; EIXO = [((e := curva(np.array(gl, float), 5))[:, :3], e[:, 3]) for gl in GAL[k]]
        for x, y in rng.uniform(-1, 1, (1500, 2)) * np.array(m['r']):
            h = bv.ray_cast(Vector((x, y, 120)), Vector((0, 0, -1)))
            if not h[0] or h[1].z < .74 or h[0].z < 6: continue
            if any(np.min(np.linalg.norm(G_ - np.array(h[0]), axis=1) - R_ * .8) < 2 for G_, R_ in EIXO): continue
            nm = sorteia(ARV) if n < 26 and g2.livre((x, y), 3) else sorteia(MOITA + PEDRAS) if rng.random() < .25 and g2.livre((x, y), 1) else sorteia(MATO + FLORES); r = 2.8 if nm[:3] in ('arv', 'pal') else .9; n += r > 2; g2.marca((x, y), r if r > 1 else .2)
            poe(nm, c + h[0] - Vector((0, 0, .15)), esc=rng.uniform(.7, 1.1), normal=h[1], incl=0 if r > 2 else .5)
        for x in np.arange(0, 6.283, .16):
            for zz in rng.uniform(8, m['h'], 2):
                u = Vector((math.cos(x), math.sin(x), 0)); h = bv.ray_cast(u * 130 + Vector((0, 0, zz)), -u)
                if h[0] and rng.random() < .45: h2 = bv.ray_cast(h[0] - u * .6 + Vector((0, 0, 9)), Vector((0, 0, -1))); q = h2[0] if h2[0] and h2[0].z > zz - 1 else h[0]; poe(sorteia([('hera_a', 1), ('hera_b', 1), ('hera_c', 1), ('cipo_b', .5)]), c + q, giro=x + math.pi / 2, esc=rng.uniform(.8, 1.3))
        cont = 0; gc = Grade(2.); bocas = [np.array(q[:2]) for gl in GAL[k] for q in (gl[0], gl[-1])]
        for gl in GAL[k]:
            gl = curva(np.array(gl, float), 5)
            for a, b in zip(gl[:-1], gl[1:]):
                for _ in range(int(3 + a[3] * 1.5)):
                    t = rng.random(); r = a[3]; an = rng.uniform(0, 6.283); q = Vector(a[:3] + (b[:3] - a[:3]) * t) + Vector((math.cos(an), math.sin(an), 0)) * r * math.sqrt(rng.random()) * .92 + Vector((0, 0, r * .35))
                    if (np.array(q[:2]) / np.array(m['r']) @ (np.array(q[:2]) / np.array(m['r']))) > .8: continue
                    ch, te = bv.ray_cast(q, Vector((0, 0, -1))), bv.ray_cast(q, Vector((0, 0, 1))); eixo = np.min(np.linalg.norm(gl[:, :2] - np.array(q[:2]), axis=1))
                    if te[0] and te[1].z < -.4 and te[0].z - (ch[0].z if ch[0] else 0) > 3.4 and rng.random() < .55: poe(sorteia([('estalactite_a', 2), ('estalactite_b', 2), ('estalactite_c', 1.5), ('raiz_teto_a', 1), ('cristal_c', .8)]), c + te[0] + Vector((0, 0, .15)), esc=rng.uniform(.6, 1.2) * min(1.3, (te[0].z - ch[0].z) / 7 if ch[0] else 1), grupo='caverna'); cont += 1
                    if min(np.linalg.norm(np.array(q[:2]) - b) for b in bocas) < 9 and r < 6: continue
                    if ch[0] and ch[1].z > .7 and eixo > r * .68 and all(np.min(np.linalg.norm(G_ - np.array(q), axis=1) - R_ * .75) > 0 for G_, R_ in EIXO if not (R_.max() > 11 and np.min(np.linalg.norm(G_ - np.array(q), axis=1)) > 6)) and gc.livre(q, 1.7): gc.marca(q, 1.7); poe(sorteia([('cogumelo_luz_a', 2.4), ('cogumelo_luz_b', 2.4), ('estalagmite_a', 1.5), ('estalagmite_b', 1.5), ('cristal_chao', 1.3), ('musgo_a', 1.5)] + [(p, w * .3) for p, w in PEDRAS]), c + ch[0] - Vector((0, 0, .3)), esc=rng.uniform(.45, .8) * (1 + min(.6, max(0, r - 6) * .12)), normal=ch[1], incl=.6, grupo='caverna'); cont += 1
                    if rng.random() < .16:
                        d = Vector((math.cos(an), math.sin(an), .15)); alt = (te[0].z - ch[0].z) if te[0] and ch[0] else r; q2 = Vector((q.x, q.y, (ch[0].z if ch[0] else q.z) + alt * rng.uniform(.08, .8)))
                        for j in range(rng.integers(1, 5)):   # cachos de alturas e tamanhos variados
                            h = bv.ray_cast(q2 + Vector((0, 0, rng.normal(0, .5) * (j > 0))), (d + Vector((*rng.normal(0, .1, 2), 0)) * (j > 0)).normalized(), r * 2)
                            if h[0]: poe(sorteia([('cristal_a', 1), ('cristal_b', 1), ('cristal_c', 1)]), c + h[0], normal=-h[1], incl=1., esc=rng.uniform(.8, 1.35) if j == 0 else rng.uniform(.3, .65), grupo='cristal'); cont += 1
            z = max(gl, key=lambda q: q[3])
            if z[3] > 15:
                h = bv.ray_cast(Vector((z[0] - z[3] * .42, z[1] + z[3] * .3, z[2] + 4)), Vector((0, 0, -1)))   # ao lado do eixo: o caminho fica livre
                if h[0]: poe('cristal_gigante', c + h[0] - Vector((0, 0, .3)), esc=1.5, grupo='caverna')
        GI = [[list(q) for q in gl] for gl in GAL[k]]
        if k == 'morro_c': GI[1][-1][:3] = (plano.SAIDA_MORRO - np.array(c)).tolist()   # a galeria alta termina no patamar da primeira ponte
        info['morros'].append(dict(id=k, centro=[*map(float, c)], galerias=[[[float(q[0] + c.x), float(q[1] + c.y), float(q[2] + c.z), q[3]] for q in gl] for gl in GI])); diz(k, 'caverna com', cont, 'peças')
    # saída alta do morro_c: nada no caminho entre a boca e a ponte
    pt = np.array([[119, 254, 34], [119, 251, 34], [121.5, 247, 34], [124, 242.5, 34.3], [122, 238.5, 35]])
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and re.match(r'(pedra|arvore|palmeira|lasca|arbusto|estalag|cristal)', o.data.name) and o.parent:
            t = np.array(o.location)
            if np.min(np.linalg.norm(pt - t, axis=1)) < 4.2: NUM[o.data.name] = NUM.get(o.data.name, 1) - 1; bpy.data.objects.remove(o)
    # ilhas e cachoeiras distantes: um bloco por fatia do horizonte (menos chamadas de desenho)
    bpy.context.view_layer.update(); FAT = {}
    for o in list(bpy.data.objects):
        r_ = re.match(r'(ilha|queda)_F(\d+)', o.name)
        if r_ and o.type == 'MESH' and not o.name.endswith('_agua_m') and (r_[1] == 'queda' or int(r_[2]) > 6): t = o.matrix_world.translation; FAT.setdefault((r_[1], int((math.atan2(t.y, t.x) + math.pi) / 6.2832 * 8) % 8), []).append(o)
    for (tp, f), obs in FAT.items():
        for o in obs: m_ = o.matrix_world.copy(); o.parent = None; o.data = o.data.copy(); o.matrix_world = m_
        with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs): bpy.ops.object.join()
        obs[0].name = f'{tp}_Fbloco{f}'; obs[0].data.name = obs[0].name
    diz('blocos distantes', len(FAT))
    # ---- horizonte: mata ao pé das montanhas
    # campo de pouso: rasteira sem colisão entre 9 e 30 m (a nave desce no meio)
    for q in rng.uniform(-30, 30, (1500, 2)):
        r = np.linalg.norm(q)
        if not 9 < r < 30 or rng.random() > (.25 + .75 * suave(fbm(np.array([[*q, 0.]]) / 7, 351, 2), -.15, .2))[0] * suave(np.array([r]), 7, 18)[0] * .75: continue
        h = pisa(*q); c = h and poe(sorteia([('capim_a', 5), ('capim_b', .6), ('flor_azul', 1.3), ('flor_magenta', .25)]), (*q, h[0].z - .04), esc=rng.uniform(.5, 1.05), normal=h[1], incl=.5, grupo='chao')
    p = rng.uniform(-900, 900, (3600, 2)); r = np.linalg.norm(p, axis=1); p = p[(r > 470) & (r < 900) & (mata(p) > .3)]; n = 0
    for q in p:
        h = pisa(*q)
        if h and h[1].z > .8: poe(sorteia([('arvore_a_longe', 1), ('arvore_b_longe', 1.4), ('arvore_c_longe', 1)]), (*q, h[0].z - .4), esc=rng.uniform(1., 1.9), grupo='longe'); n += 1
    # ---- nuvens
    for k in range(13):   # massas grandes e baixas no horizonte
        a0, d0 = k / 13 * 6.283 + rng.uniform(-.15, .15), rng.uniform(1500, 2100); z0 = rng.uniform(210, 330)
        for j in range(rng.integers(4, 7)):
            a, d = a0 + rng.normal(0, .075), d0 + rng.normal(0, 60); e = rng.uniform(7, 12); poe(sorteia([('nuvem_a', 2), ('nuvem_b', 1), ('nuvem_c', 1)]), (math.cos(a) * d, math.sin(a) * d, z0 + rng.uniform(-10, 45)), esc=(e * 1.35, e, e), grupo='nuvem')
    for k in range(26):
        a, d = rng.uniform(0, 6.283), rng.uniform(260, 1300); z = rng.uniform(230, 420)
        e = rng.uniform(3., 5.) * (1 + d / 1400); poe(sorteia([('nuvem_a', 1), ('nuvem_b', 1), ('nuvem_c', 1)]), (math.cos(a) * d, math.sin(a) * d, z), esc=(e * 1.3, e, e * .8), grupo='nuvem')
    bichos(info); diz('horizonte', n, 'total', sum(NUM.values()))
    t = {k: v * sum(len(p.vertices) - 2 for p in PR[k].polygons) for k, v in NUM.items()}; diz('triângulos das cópias', sum(t.values()), sorted(t.items(), key=lambda q: -q[1])[:8]); info['contagem'] = NUM
    info['tita'] = dict(pos=[*map(float, TITA['c']), float(pisa(*TITA['c'])[0].z)], giro=TITA['giro'], escala=TITA['escala'], arena=TITA['r']); info['rio'] = RIOC.tolist(); info['lagos'] = [list(map(float, q)) for q in LAGOS]; json.dump(info, open(os.path.join(SAIDA, 'mundo.json'), 'w'))

def bichos(info):
    """Bandos em voltas de 60 s em torno de um centro; o bater de asas é outro clipe."""
    vm = {'planador': [((-30, 60, 88), 95, 1, 0), ((-30, 60, 96), 120, 1, 40), ((10, -210, 150), 90, -1, 0), ((-230, 40, 128), 80, 1, 200), ((120, -40, 66), 130, -1, 120), ((0, 0, 190), 210, 1, 0)], 'passaro': []}
    for (x, y, z, R, s) in ((20, 90, 46, 70, 1), (-60, -120, 38, 85, -1), (150, 130, 62, 60, 1), (-160, 120, 52, 75, -1), (30, -230, 142, 62, 1)):
        for k in range(7): vm['passaro'].append(((x, y, z + rng.normal(0, 1.6)), R + rng.normal(0, 3.2), s, k * 5.2 / (R / 60) + rng.normal(0, 1)))
    for nome, L in vm.items():
        src = PR.get(nome)
        if src is None: continue
        malha_src = [c for c in src.children_recursive if c.type == 'MESH']; clipe = bpy.data.actions[f'{nome}_voar']
        for k, (c, R, s, a0) in enumerate(L):
            piv = bpy.data.objects.new(f'voo_{nome}_{k}', None); bpy.context.collection.objects.link(piv); piv.location = c; a = src.copy(); bpy.context.collection.objects.link(a); a.name = f'{nome}_{k}'; a.parent = piv; a.matrix_parent_inverse.identity(); a.location = (R, 0, 0); a.rotation_mode = 'XYZ'; a.rotation_euler = (0, -s * .22, 0 if s > 0 else math.pi); a.scale = (1.3,) * 3 if nome == 'planador' else (1.,) * 3
            for q in malha_src: b = q.copy(); bpy.context.collection.objects.link(b); b.parent = a; b.name = f'{nome}_{k}_malha'; [setattr(mo, 'object', a) for mo in b.modifiers if mo.type == 'ARMATURE']
            a.animation_data_create(); a.animation_data.action = None
            for t in a.animation_data.nla_tracks[:]: a.animation_data.nla_tracks.remove(t)
            t = a.animation_data.nla_tracks.new(); t.name = f'{nome}_voar'; st = t.strips.new(clipe.name, 0, clipe)
            if clipe.slots: st.action_slot = clipe.slots[0]
            N = 1440; piv.rotation_euler.z = math.radians(a0)
            for q in range(5): piv.rotation_euler.z = math.radians(a0) + s * q * math.pi / 2; piv.keyframe_insert('rotation_euler', frame=q * N // 4)
            ac = piv.animation_data.action
            for l in ac.layers:
                for sp in l.strips:
                    for cb in sp.channelbags:
                        for f in cb.fcurves:
                            for kp in f.keyframe_points: kp.interpolation = 'LINEAR'
            piv.animation_data.action = None; t = piv.animation_data.nla_tracks.new(); t.name = 'voos_60s'; st = t.strips.new('voo', 0, ac)
            if ac.slots: st.action_slot = ac.slots[0]
            info['bichos'].append(dict(tipo=nome, centro=c, raio=R, sentido=s))
        for q in malha_src: bpy.data.objects.remove(q)
        bpy.data.objects.remove(src)

VISTAS = {'agua': ((-62, 176, 9), (-40, 240, 14), 20), 'agua_perto': ((66, 74, 9), (40, 130, 6), 20), 'geral': ((-70, -470, 250), (0, 40, 60), 22), 'pouso': ((14, -12, 11.6), (-110, 105, 52), 20), 'lago': ((62, -118, 7), (0, -225, 62), 18), 'rio': ((60, 96, 9.5), (-30, 235, 38), 20), 'topo_a': ((18, -262, 134), (-30, -215, 136), 18), 'mata': ((-70, -30, 14), (-150, -90, 24), 20), 'caverna_b': ((-179, -92, 4), (-194, -122, 5), 16), 'caverna_a': ((190, 104, 9), (225, 94, 11), 17), 'aereo_c': ((-110, 20, 112), (-268, 62, 96), 26)}
if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == 'foto':
        bpy.ops.wm.open_mainfile(filepath=os.path.join(SAIDA, 'mundo.blend')); s = bpy.context.scene
        for n in sys.argv[2:]:
            de, pa, l = VISTAS[n]
            if n in ('pouso', 'lago', 'rio', 'mata', 'agua', 'agua_perto'):   # z = altura do olho acima do chão
                dg = bpy.context.evaluated_depsgraph_get(); zs = [h[1].z for o in bpy.data.objects if o.name.startswith('chao_') and len(o.name) == 7 for h in [o.ray_cast(Vector((de[0], de[1], 900)), Vector((0, 0, -1)), depsgraph=dg)] if h[0]]; de = (de[0], de[1], max(zs) + 1.8)
            if n.startswith('topo'):
                o = bpy.data.objects['ilha_A_m']; iv = o.matrix_world.inverted(); h = o.ray_cast(iv @ Vector((de[0], de[1], 400)), (iv.to_3x3() @ Vector((0, 0, -1))).normalized()); de = (*de[:2], (o.matrix_world @ h[1]).z + 1.8)
            if n.startswith('caverna'): k = 'morro_' + n[8]; m = MORROS[k]; f = lambda q, a: (*q[:2], m['n'] + float(gpiso(k, np.array([[q[0] - m['c'][0], q[1] - m['c'][1]]]))[0]) + a); de, pa = f(de, 1.8), f(pa, 3.)
            if n.startswith('caverna') and not bpy.data.objects.get('lampada'): q = bpy.data.lights.new('lampada', 'POINT'); q.energy = 2500; q.shadow_soft_size = .5; ob = bpy.data.objects.new('lampada', q); s.collection.objects.link(ob)
            if bpy.data.objects.get('lampada'): bpy.data.objects['lampada'].location = Vector(de) + Vector((0, 0, 1))
            foto('mundo_' + n, de, pa, 800, 450, 12, l); diz('foto', n)
    else: monta(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SAIDA, 'mundo.blend'), compress=True); diz('salvo')
