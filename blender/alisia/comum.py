"""Base comum do planeta Alísia (ilhas voadoras). Roda com o módulo bpy.
Blender: metros, Z para cima. Todo mundo usa ESTAS cores, materiais e funções."""
import bpy, os, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SAIDA = os.environ.get('ALISIA_OUT', '/tmp/alisia')
TEX = os.path.join(SAIDA, 'tex')
os.makedirs(TEX, exist_ok=True)

# cores em sRGB (as das imagens de referência)
COR = dict(rocha='#8f7560', rocha_clara='#b89a7c', rocha_escura='#5a4a42', grama='#738a4c', grama_clara='#a6b070',
           grama_escura='#4d6538', folha='#5a8a44', folha_clara='#97b662', folha_escura='#3a6334', casca='#6e5138',
           cipo='#4c7030', cristal='#35e0e6', azul='#1f8fa0', magenta='#c2408f', laranja='#f08a35', agua='#5fd0d8')

def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c])

# ---------- ruído (numpy, p = (n,3)) ----------
def _h(i, s):
    i = i.astype(np.int64)
    h = (i[..., 0] * 374761393 + i[..., 1] * 668265263 + i[..., 2] * 1440662683 + s * 982451653) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    h = ((h ^ (h >> 15)) * 2246822519) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffffffff) / 4294967295.

def ruido(p, s=0):
    """Ruído de valor suave, -1..1."""
    p = np.asarray(p, float); i = np.floor(p); f = p - i; f = f * f * f * (f * (f * 6 - 15) + 10); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = np.abs(1 - a - f[..., 0]) * np.abs(1 - b - f[..., 1]) * np.abs(1 - c - f[..., 2])
                r = r + w * _h(i + np.array([a, b, c]), s)
    return r * 2 - 1

def fbm(p, s=0, o=4):
    p = np.asarray(p, float)
    return sum(ruido(p * 2 ** k, s + k * 17) / 2 ** k for k in range(o)) / (2 - 2 ** (1 - o))

def blocos(p, s=0):
    """Células quebradas: devolve (degrau facetado -1..1, fenda 0..1). É o que dá cara de rocha partida."""
    p = np.asarray(p, float); base = np.floor(p); n = len(p)
    d1 = np.full(n, 9e9); d2 = np.full(n, 9e9); c1 = np.zeros((n, 3)); q1 = np.zeros((n, 3))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                g = base + np.array([a, b, c])
                q = g + np.stack([_h(g, s + k) for k in (1, 2, 3)], -1)
                d = np.linalg.norm(p - q, axis=1); m = d < d1
                d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1); c1[m] = g[m]; q1[m] = q[m]
    dirs = np.stack([_h(c1, s + k) for k in (5, 6, 7)], -1) * 2 - 1
    return (_h(c1, s + 9) * 2 - 1) * .6 + np.sum((p - q1) * dirs, 1) * .8, 1 - np.clip((d2 - d1) / .12, 0, 1)

def suave(x, a, b):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- cena ----------
def limpa():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def malha(nome, v, f, mats=(), mi=None, liso=True, cor=None):
    me = bpy.data.meshes.new(nome); me.from_pydata([tuple(x) for x in v], [], [tuple(int(i) for i in x) for x in f])
    for m in mats: me.materials.append(m)
    if mi is not None: me.polygons.foreach_set('material_index', np.asarray(mi, np.int32))
    me.polygons.foreach_set('use_smooth', np.full(len(me.polygons), liso))
    if cor is not None: poe_cor(me, cor)
    me.update(); o = bpy.data.objects.new(nome, me); bpy.context.collection.objects.link(o); return o

def verts(me):
    a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)

def normais(me):
    a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('normal', a); return a.reshape(-1, 3)

def poe_cor(me, rgb):
    """Cor por vértice (linear) que MULTIPLICA a textura no jogo. 1 = neutro."""
    at = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.c_[np.clip(rgb, 0, 1), np.ones(len(rgb))].astype(np.float32).ravel())
    me.color_attributes.active_color = at; me.color_attributes.render_color_index = me.color_attributes.find('Col')

def uv_caixa(o, m_por_tile=6.):
    """UV por projeção em caixa (a textura repete a cada `m_por_tile` metros)."""
    me = o.data; uv = me.uv_layers.get('UV') or me.uv_layers.new(name='UV'); co = verts(me)
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
    n = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', n); n = np.abs(n.reshape(-1, 3))
    t = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', t)
    ax = np.repeat(np.argmax(n, 1), t); p = co[li]
    u = np.where(ax == 0, p[:, 1], p[:, 0]); v = np.where(ax == 2, p[:, 1], p[:, 2])
    uv.data.foreach_set('uv', (np.c_[u, v] / m_por_tile).astype(np.float32).ravel())

def ao(o, dist=6., forca=.75, n=20, seed=1):
    """Sombra de contato por raios, multiplicada na cor do vértice."""
    me = o.data; bvh = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); co = verts(me); no = normais(me)
    rng = np.random.default_rng(seed); d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; k = np.zeros(len(co))
    for i in range(len(co)):
        for e in d:
            v = e + no[i] * 1.05
            h = bvh.ray_cast(Vector(co[i] + no[i] * .05), Vector(v).normalized(), dist)
            if h[0] is not None: k[i] += 1 - h[3] / dist
    k = 1 - forca * k / n
    a = np.empty(len(co) * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', a); poe_cor(me, a.reshape(-1, 4)[:, :3] * k[:, None])

# ---------- materiais ----------
def material(nome, tex=None, cor='#ffffff', rug=.9, normal=None, brilho=None, forca=0., recorte=False, dupla=False):
    """nome: M_<coisa>. tex/normal: arquivos em TEX. recorte = alfa cortado (folhas)."""
    m = bpy.data.materials.get(nome)
    if m: return m
    m = bpy.data.materials.new(nome); m.use_nodes = True; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rug; b.inputs['Specular IOR Level'].default_value = .3
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'; mx.inputs[0].default_value = 1
    if tex:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, tex), check_existing=True); nt.links.new(t.outputs[0], mx.inputs[6])
        if recorte:
            c = nt.nodes.new('ShaderNodeMath'); c.operation = 'GREATER_THAN'; c.inputs[1].default_value = .5
            nt.links.new(t.outputs[1], c.inputs[0]); nt.links.new(c.outputs[0], b.inputs['Alpha'])
    else: mx.inputs[6].default_value = (*lin(cor), 1)
    nt.links.new(vc.outputs[0], mx.inputs[7]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
    if normal:
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, normal), check_existing=True); t.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    if brilho: b.inputs['Emission Color'].default_value = (*lin(brilho), 1); b.inputs['Emission Strength'].default_value = forca
    m.use_backface_culling = not dupla; return m

def M(n):
    return {
        'rocha': lambda: material('M_rocha', 'rocha.jpg', normal='rocha_n.jpg', rug=.92),
        'grama': lambda: material('M_grama', 'grama.jpg', normal='grama_n.jpg', rug=.95),
        'areia': lambda: material('M_areia', 'areia.jpg', normal='areia_n.jpg', rug=.95),
        'casca': lambda: material('M_casca', 'casca.jpg', normal='casca_n.jpg', rug=.9),
        'folha': lambda: material('M_folha', 'folhas.png', rug=.7, recorte=True, dupla=True),
        'cristal': lambda: material('M_cristal', cor=COR['cristal'], rug=.12, brilho=COR['cristal'], forca=1.6),
    }[n]()

# ---------- colisão, medidas, exportação ----------
def grade_colisao(objs, passo=1.):
    """Topo e base da peça numa grade (o jogo usa isto para andar em cima e bater embaixo). null = fora."""
    dg = bpy.context.evaluated_depsgraph_get(); bs = [(o, BVHTree.FromObject(o, dg)) for o in objs]
    al = np.concatenate([verts(o.data) + np.array(o.location) for o in objs]); x0, y0 = np.floor(al[:, :2].min(0)); x1, y1 = np.ceil(al[:, :2].max(0))
    nx, ny = int((x1 - x0) / passo) + 1, int((y1 - y0) / passo) + 1; T, B = [], []; hi, lo = al[:, 2].max() + 5, al[:, 2].min() - 5
    for j in range(ny):
        for i in range(nx):
            tt, bb = [], []
            for o, b in bs:
                l = o.location; x, y = x0 + i * passo - l.x, y0 + j * passo - l.y
                a = b.ray_cast(Vector((x, y, hi - l.z)), Vector((0, 0, -1))); c = b.ray_cast(Vector((x, y, lo - l.z)), Vector((0, 0, 1)))
                if a[0]: tt.append(a[0].z + l.z)
                if c[0]: bb.append(c[0].z + l.z)
            T.append(round(max(tt), 2) if tt else None); B.append(round(min(bb), 2) if bb else None)
    return dict(x0=float(x0), y0=float(y0), passo=passo, nx=nx, ny=ny, topo=T, base=B)

def tris(o): o.data.calc_loop_triangles(); return len(o.data.loop_triangles)

def exporta(nome, objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
        for c in o.children_recursive: c.select_set(True)
    arq = os.path.join(SAIDA, nome + '.glb')
    bpy.ops.export_scene.gltf(filepath=arq, use_selection=True, export_yup=True, export_vertex_color='ACTIVE', export_extras=True, export_image_format='NONE', export_unused_textures=False, export_materials='EXPORT', export_apply=False)
    print(nome, 'KB', os.path.getsize(arq) // 1024, 'tris', sum(tris(o) for o in bpy.context.selected_objects if o.type == 'MESH')); return arq

def foto(nome, de, para, w=960, h=540, am=24, lente=35, neblina=True):
    """Render de conferência com o céu e o sol de Alísia."""
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = am; s.cycles.use_denoising = True; s.cycles.max_bounces = 4
    s.cycles.transparent_max_bounces = 12; s.render.resolution_x, s.render.resolution_y = w, h; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    if not bpy.data.worlds.get('ceu'):
        wd = bpy.data.worlds.new('ceu'); wd.use_nodes = True; s.world = wd; nt = wd.node_tree; bg = next(x for x in nt.nodes if x.type == 'BACKGROUND'); bg.inputs[1].default_value = .9
        tc = nt.nodes.new('ShaderNodeTexCoord'); sp = nt.nodes.new('ShaderNodeSeparateXYZ'); r = nt.nodes.new('ShaderNodeValToRGB')
        nt.links.new(tc.outputs['Generated'], sp.inputs[0]); nt.links.new(sp.outputs[2], r.inputs[0]); nt.links.new(r.outputs[0], bg.inputs[0])
        e = r.color_ramp.elements; e[0].position = 0; e[0].color = (.62, .82, .95, 1); e[1].position = .6; e[1].color = (.08, .27, .72, 1)
        l = bpy.data.lights.new('sol', 'SUN'); l.energy = 4.2; l.angle = .02; l.color = (1, .93, .8); ob = bpy.data.objects.new('sol', l); s.collection.objects.link(ob); ob.rotation_euler = (math.radians(48), 0, math.radians(35))
    c = bpy.data.objects.get('cam')
    if not c: c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(c)
    c.data.lens = lente; c.data.clip_end = 5000; c.location = de; c.rotation_euler = (Vector(para) - Vector(de)).to_track_quat('-Z', 'Y').to_euler(); s.camera = c
    s.render.filepath = os.path.join(SAIDA, 'fotos', nome + '.png'); bpy.ops.render.render(write_still=True)
