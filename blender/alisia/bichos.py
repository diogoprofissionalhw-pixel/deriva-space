"""Fauna de Alísia: pastador, escalador, bicho do lago e ave montável. Saída: bicho_<nome>.glb/.blend. Uso: python bichos.py [nome]
Frente = -Y (no jogo, +Z). Sem imagens: cor por vértice. Nada brilha."""
from comum import *
import sys
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from mathutils import Matrix, Euler
V3 = lambda *a: np.array(a, float)
def cor(h): h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def nz(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def mix(a, b, t): t = np.asarray(t, float); return a + (b - a) * (t[..., None] if t.ndim else t)
def espelha(L): return L + [(o[:-1] + 'd', (-a[0], a[1], a[2]), (-b[0], b[1], b[2]), ra, rb) for o, a, b, ra, rb in L if o.endswith(('_e', '_fe', '_te'))]
def cone(p, a, b, ra, rb): a, b = V3(*a), V3(*b); u = b - a; t = np.clip((p - a) @ u / max(u @ u, 1e-9), 0, 1); return np.linalg.norm(p - a - t[:, None] * u, axis=1) - (ra + (rb - ra) * t)

class Bicho:
    def __init__(s, nome, ossos, seed):
        s.nome, s.ossos, s.rng = nome, ossos, np.random.default_rng(seed); s.NOMES = list(ossos); s.IX = {n: i for i, n in enumerate(s.NOMES)}
        s.P, s.F, s.W, s.C, s.M = [], [], [], [], []; s.n = 0; s.escala = 1.
    def um(s, o, k): w = np.zeros((k, len(s.NOMES))); w[:, s.IX[o]] = 1; return w
    def junta(s, v, f, w, c, m=0):
        if isinstance(w, str): w = s.um(w, len(v))
        c = np.broadcast_to(c, (len(v), 3)); s.P.append(v); s.F.append(np.asarray(f) + s.n); s.W.append(w); s.C.append(c); s.M.append(np.full(len(f), m)); s.n += len(v)
    def pesos(s, p, L, mole):
        D = {}
        for q in L: d = cone(p, *q[1:]); D[q[0]] = np.minimum(D.get(q[0], 1e9), d)
        m = np.min(list(D.values()), 0); w = np.zeros((len(p), len(s.NOMES)))
        for o, d in D.items(): w[:, s.IX[o]] = np.exp(-(d - m) / mole)
        w[w < .05] = 0; return w / w.sum(1, keepdims=True)
    def pele(s, L, pinta, passo=.016, k=.05, alvo=11000, mole=.035, ruga=.004):
        al = np.array([V3(*x) + g * (r + .06) for q in L for x, r in ((q[1], q[3]), (q[2], q[4])) for g in (-1, 1)]); lo, hi = al.min(0), al.max(0); n = np.ceil((hi - lo) / passo).astype(int) + 1
        g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * passo for i in range(3)], indexing='ij'), -1).reshape(-1, 3); d = np.full(len(g), 1e3)
        for q in L:
            a, b, r = V3(*q[1]), V3(*q[2]), max(q[3], q[4]) + k + .05; m = np.all((g > np.minimum(a, b) - r) & (g < np.maximum(a, b) + r), 1); e = cone(g[m], *q[1:]); h = np.clip(.5 + .5 * (d[m] - e) / k, 0, 1); d[m] = d[m] * (1 - h) + e * h - k * h * (1 - h)
        perto = np.abs(d) < 3 * passo; d[perto] += ruga * fbm(g[perto] / .07, 3, 3)
        v, f, _, _ = marching_cubes(d.reshape(n), 0, spacing=(passo,) * 3); v = v + lo
        if np.sum(np.cross(v[f[:, 0]], v[f[:, 1]]) * v[f[:, 2]]) < 0: f = f[:, ::-1]
        o = malha('t', v, f)
        if len(f) > alvo:
            md = o.modifiers.new('d', 'DECIMATE'); md.ratio = alvo / len(f); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        else: me = o.data
        me.calc_loop_triangles(); v = verts(me); f = np.array([t.vertices[:] for t in me.loop_triangles]); bpy.data.objects.remove(o)
        nor = s.normais(v, f); w = s.pesos(v, L, mole); c = pinta(v, nor) * (1 + .09 * fbm(v / .05, 7, 3))[:, None] * (1 + .07 * fbm(v / .3, 9, 2))[:, None]
        s.junta(v, f, w, np.clip(c, 0, 1)); s.corpo = (v, nor, f, w, c); return s.corpo
    @staticmethod
    def normais(v, f):
        c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); n = np.zeros_like(v); [np.add.at(n, f[:, i], c) for i in range(3)]; return nz(n)
    def amostra(s, n, onde=None):
        """n pontos na pele: posição, normal, pesos, cor."""
        v, nor, f, w, c = s.corpo; a = np.linalg.norm(np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]), axis=1)
        if onde is not None: a = a * onde(v[f].mean(1), nz(nor[f].mean(1)))
        i = s.rng.choice(len(f), n, p=a / a.sum()); b = s.rng.dirichlet((1, 1, 1), n)
        g = lambda x: (x[f[i]] * b[:, :, None]).sum(1); return g(v), nz(g(nor)), g(w), g(c)
    def pelos(s, n, comp, onde=None, larg=.006, fluxo=(0, .75, -.66), tom=1., levanta=.28, m=3):
        """Mechas: lâminas curvas deitadas no sentido do pelo."""
        P, N, W, C = s.amostra(n, onde); r = s.rng; fl = V3(*fluxo) + r.normal(0, .18, (n, 3)); T = nz(fl - N * (fl * N).sum(1, keepdims=True)); S = nz(np.cross(N, T))
        L = (comp(P) if callable(comp) else comp) * r.uniform(.65, 1.3, n); L = np.broadcast_to(L, n)[:, None]
        base = P - N * .004; meio = base + T * L * .55 + N * L * levanta; ponta = base + T * L + N * L * levanta * .55
        v = np.stack([base - S * larg, base + S * larg, meio - S * larg * .65, meio + S * larg * .65, ponta], 1).reshape(-1, 3); q = np.arange(n)[:, None] * 5
        f = np.concatenate([q + t for t in ([0, 1, 3], [0, 3, 2], [2, 3, 4])]); tm = r.uniform(.86, 1.12, n)[:, None] * tom
        cc = (C[:, None, :] * tm[:, None, :] * V3(.82, .82, 1., 1., 1.2)[None, :, None]).reshape(-1, 3)
        s.junta(v, f, np.repeat(W, 5, 0), np.clip(cc, 0, 1), m)
    def elipse(s, c, r, o, co, m=0, nu=16, nv=10, giro=None):
        u, w = np.meshgrid(np.arange(nu) / nu * 6.2832, np.linspace(0, math.pi, nv + 1)); p = np.stack([np.sin(w) * np.cos(u), np.sin(w) * np.sin(u), np.cos(w)], -1).reshape(-1, 3) * V3(*r)
        if giro: p = p @ np.array(Euler(giro).to_matrix()).T
        f = [t for i in range(nv) for k in range(nu) for t in ((i * nu + k, (i + 1) * nu + k, (i + 1) * nu + (k + 1) % nu), (i * nu + k, (i + 1) * nu + (k + 1) % nu, i * nu + (k + 1) % nu))]
        s.junta(p + V3(*c), f, o, co, m)
    def olho(s, c, r, fora, iris='#3a2410', palpebra=None):
        c = V3(*c); fora = nz(fora); s.elipse(c, (r, r, r), s.cab, cor(iris), 2, 20, 12); s.elipse(c + fora * r * .72, (r * .42,) * 3, s.cab, cor('#0b0806'), 2)
        s.elipse(c + nz(fora + V3(0, -.2, .7)) * r * 1.0, (r * .13,) * 3, s.cab, cor('#f4f1ea'), 2, 8, 6)
        if palpebra is not None:
            u = nz(np.cross(fora, V3(0, 0, 1))); w = np.cross(u, fora)
            for sinal, ab in ((1, .92), (-1, .8)):
                t = np.linspace(-1.25, 1.25, 12); pts = c + r * 1.04 * (fora[None] * .55 + u[None] * np.sin(t)[:, None] * .86 + w[None] * (sinal * ab * np.cos(t * 1.25))[:, None] * .62)
                s.tubo(pts, r * .2 * (.4 + np.cos(t * 1.15)), s.cab, lambda q: np.broadcast_to(palpebra, (len(q), 3)), 6)
    def tubo(s, P, R, o, co, lados=10, m=0, ry=None):
        """Tubo afunilado pelo caminho P (raios R). `o` = osso ou função(t)->pesos."""
        P = np.asarray(P, float); n = len(P); T = nz(np.gradient(P, axis=0)); ref = V3(1, 0, 0) if abs(T[0][0]) < .9 else V3(0, 0, 1); B = nz(np.cross(T, ref)); Q = np.cross(T, B); a = np.arange(lados) / lados * 6.2832
        R = np.broadcast_to(np.asarray(R, float), (n,)); ry = R if ry is None else np.broadcast_to(np.asarray(ry, float), (n,))
        v = (P[:, None] + B[:, None] * (np.cos(a)[None, :] * R[:, None])[:, :, None] + Q[:, None] * (np.sin(a)[None, :] * ry[:, None])[:, :, None]).reshape(-1, 3)
        f = [t for i in range(n - 1) for k in range(lados) for t in ((i * lados + k, i * lados + (k + 1) % lados, (i + 1) * lados + (k + 1) % lados), (i * lados + k, (i + 1) * lados + (k + 1) % lados, (i + 1) * lados + k))]
        f += [(0, k + 1, k) for k in range(1, lados - 1)] + [((n - 1) * lados, (n - 1) * lados + k, (n - 1) * lados + k + 1) for k in range(1, lados - 1)]
        t = np.repeat(np.linspace(0, 1, n), lados); s.junta(v, f, o if isinstance(o, str) else o(t), co(t), m)
    def chifre(s, ctrl, r0, n=26, sulcos=14, cor1='#2e241a', cor2='#a8977a', o=None, m=1):
        """Chifre anelado por uma curva de Bézier de 4 pontos."""
        a, b, c, d = map(lambda x: V3(*x), ctrl); t = np.linspace(0, 1, n * 2)[:, None]; P = (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b + 3 * t ** 2 * (1 - t) * c + t ** 3 * d; u = t[:, 0]
        R = r0 * (1 - u) ** .7 * (1 + .14 * np.sin(u * sulcos * 6.283) * (1 - u)) + .002; s.tubo(P, R, o or s.cab, lambda q: mix(cor(cor1), cor(cor2), np.clip(q * 1.25 - .15 + .12 * np.sin(q * sulcos * 6.283), 0, 1)), 10, m)
    def folha(s, base, eixo, lado, comp, larg, o, c1, c2, curva=.06, haste=True, m=0, n=7):
        """Pena ou orelha: lâmina pontuda com nervura."""
        base, eixo = V3(*base), nz(eixo); lado = nz(V3(*lado) - eixo * np.dot(lado, eixo)); nor = nz(np.cross(eixo, lado)); t = np.linspace(0, 1, n)
        meio = base + eixo * (comp * t)[:, None] - nor * (curva * comp * t ** 2)[:, None]; L = larg / 2 * np.sin(np.pi * np.clip(t * .86 + .09, 0, 1)) ** .7 * (1 - t ** 6) + .001
        v = np.stack([meio - lado * L[:, None], meio + nor * (L * .12)[:, None], meio + lado * L[:, None]], 1).reshape(-1, 3)
        f = [x for i in range(n - 1) for k in (0, 1) for x in ((i * 3 + k, i * 3 + k + 1, (i + 1) * 3 + k + 1), (i * 3 + k, (i + 1) * 3 + k + 1, (i + 1) * 3 + k))]
        cc = mix(np.broadcast_to(c1, (n, 3)), np.broadcast_to(c2, (n, 3)), np.clip(t * 1.6 - .45, 0, 1)); cc = np.stack([cc * .9, cc * (.55 if haste else 1.1), cc], 1).reshape(-1, 3); s.junta(v, f, o, cc, m)
    def orelha(s, o, base, eixo, comp, larg, dentro, fora):
        lado = nz(np.cross(eixo, V3(0, -1, .1))); s.folha(base, eixo, lado, comp, larg, o, cor(fora), cor('#2a1c12'), -.04, False, 0, 9)
        nor = nz(np.cross(nz(eixo), lado)); frente = nor if nor[1] < 0 else -nor; s.folha(V3(*base) + frente * .012 + nz(eixo) * comp * .08, eixo, lado, comp * .78, larg * .6, o, cor(dentro), cor(dentro), -.04, False, 0, 9)
    def casco(s, o, c, r, h, tom='#1d1712', fendido=True):
        for sx in ((-1, 1) if fendido else (0,)):
            x = V3(c[0] + sx * r * .48, c[1], 0); rr = r * (.62 if fendido else 1)
            s.tubo([x + V3(0, 0, h), x + V3(0, -rr * .12, h * .55), x + V3(0, -rr * .3, .004)], [rr * .82, rr * 1.0, rr * 1.12], o, lambda t: mix(cor('#4a3c2e'), cor(tom), np.clip(t * 2, 0, 1)), 12, 1)
    # ---- esqueleto, clipes e exportação
    def fecha(s, clipes):
        v, f, w, c, mi = map(np.concatenate, (s.P, s.F, s.W, s.C, s.M))
        v = v * s.escala
        def mat(nome, rug, dupla=True):
            m = bpy.data.materials.new(nome); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rug; b.inputs['Base Color'].default_value = (1, 1, 1, 1)
            a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; m.node_tree.links.new(a.outputs['Color'], b.inputs['Base Color']); m.use_backface_culling = not dupla; return m
        ob = malha(s.nome, v, f, [mat('M_bicho_pelo', .88), mat('M_bicho_duro', .5), mat('M_bicho_olho', .12), mat('M_bicho_mecha', .9)], mi); poe_cor(ob.data, c)
        ar = bpy.data.armatures.new(s.nome + '_ar'); ao_ = bpy.data.objects.new(s.nome + '_esqueleto', ar); bpy.context.collection.objects.link(ao_); bpy.context.view_layer.objects.active = ao_; bpy.ops.object.mode_set(mode='EDIT')
        for b, (pai, h) in s.ossos.items(): e = ar.edit_bones.new(b); e.head = V3(*h) * s.escala; e.tail = V3(*h) * s.escala + V3(0, .08, 0); e.roll = 0; e.parent = ar.edit_bones[pai] if pai else None
        bpy.ops.object.mode_set(mode='OBJECT')
        for b, i in s.IX.items():
            g = ob.vertex_groups.new(name=b); x = np.round(w[:, i], 2)
            for u in np.unique(x[x > 0]): g.add(np.nonzero(x == u)[0].tolist(), float(u), 'REPLACE')
        ob.parent = ao_; ob.modifiers.new('esq', 'ARMATURE').object = ao_; bpy.context.scene.render.fps = 30; ao_.animation_data_create()
        for pb in ao_.pose.bones: pb.rotation_mode = 'QUATERNION'
        for nome, (dur, fn) in clipes.items():
            ac = bpy.data.actions.new(f'{s.nome}_{nome}'); ao_.animation_data.action = ac; N = max(8, int(dur * 12)); ant = {}
            for k in range(N + 1):
                pose = fn(k / N)
                for b in s.NOMES:
                    r = pose.get(b, (0, 0, 0)); d = pose.get(b + '@', (0, 0, 0)); q = Euler(r, 'ZYX').to_quaternion()
                    if b in ant and ant[b].dot(q) < 0: q.negate()
                    ant[b] = q; pb = ao_.pose.bones[b]; e_ = pose.get(b + '*', 1.); pb.scale = (e_,) * 3; pb.keyframe_insert('scale', frame=1 + round(k * dur * 30 / N)); pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=1 + round(k * dur * 30 / N))
                    if s.ossos[b][0] in (None, 'raiz'): pb.location = V3(*d) * s.escala; pb.keyframe_insert('location', frame=1 + round(k * dur * 30 / N))
            t = ao_.animation_data.nla_tracks.new(); t.name = f'{s.nome}_{nome}'; t.strips.new(ac.name, 1, ac); t.mute = True; ao_.animation_data.action = None
        for pb in ao_.pose.bones: pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SAIDA, f'bicho_{s.nome}.blend'), compress=True)
        for t in ao_.animation_data.nla_tracks: t.mute = False
        bpy.ops.export_scene.gltf(filepath=os.path.join(SAIDA, f'bicho_{s.nome}.glb'), export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_image_format='NONE', export_animation_mode='NLA_TRACKS', export_force_sampling=True, export_skins=True)
        print(s.nome, 'triângulos', len(f), 'altura', round(float(v[:, 2].max()), 2), 'comprimento', round(float(np.ptp(v[:, 1])), 2), 'envergadura', round(float(np.ptp(v[:, 0])), 2), 'chão', round(float(v[:, 2].min()), 3), flush=True)

# ================= quadrúpedes =================
def pernas(prefixo, pts):
    """pts = [quadril/ombro, joelho, tornozelo, chão] do lado +x (e); devolve ossos dos dois lados."""
    o = {}
    for l, sx in (('e', 1), ('d', -1)):
        for i, n in enumerate(('perna', 'canela', 'pe')): p = pts[i]; o[f'{n}_{prefixo}{l}'] = ('raiz_' + prefixo if i == 0 else f"{('perna', 'canela')[i - 1]}_{prefixo}{l}", (p[0] * sx, p[1], p[2]))
    return o
def esqueleto(ombro, quadril, pesc1, pesc2, cab, cauda, fr, tr, meio):
    o = {'raiz': (None, (0, 0, 0)), 'corpo': ('raiz', meio), 'peito': ('corpo', (0, ombro, meio[2])), 'pescoco1': ('peito', pesc1), 'pescoco2': ('pescoco1', pesc2), 'cabeca': ('pescoco2', cab)}
    pai = 'corpo'
    for i, p in enumerate(cauda): o[f'cauda{i + 1}'] = (pai, p); pai = f'cauda{i + 1}'
    for pre, pts, dono in (('f', fr, 'peito'), ('t', tr, 'corpo')):
        for n, (pa, h) in pernas(pre, pts).items(): o[n] = (dono if pa.startswith('raiz_') else pa, h)
    return o
def bloco_pernas(fr, tr, rf, rt):
    L = []
    for pre, p, r in (('f', fr, rf), ('t', tr, rt)):
        for i, n in enumerate(('perna', 'canela', 'pe')): L.append((f'{n}_{pre}e', p[i], p[i + 1], r[i], r[i + 1]))
    return L
def clipes_quadrupede(baixa, comer_cab=0., passo=1.15, amp=.42, cauda_v=.25, n_cauda=3):
    fase = {'te': 0., 'fe': .25, 'td': .5, 'fd': .75}
    def anda(dur, amp_, dob, bob, fases):
        def fn(t):
            o = {}
            for l, f in fases.items():
                a = 6.2832 * (t + f); sw = max(0., math.cos(a)); k = 1 if l[0] == 'f' else .8
                o[f'perna_{l}'] = (-amp_ * math.sin(a), 0, 0); o[f'canela_{l}'] = (dob * sw * k, 0, 0); o[f'pe_{l}'] = (dob * .6 * sw, 0, 0)
            o['corpo@'] = (0, 0, bob * math.sin(12.566 * t)); o['pescoco1'] = (.05 * math.sin(12.566 * t), 0, 0); o['cabeca'] = (-.05 * math.sin(12.566 * t), 0, 0)
            for i in range(n_cauda): o[f'cauda{i + 1}'] = (0, 0, cauda_v * .6 * math.sin(6.2832 * t - i * .8))
            return o
        return (dur, fn)
    def parado(t):
        a = 6.2832 * t; vira = math.sin(a) * .5 + math.sin(2 * a) * .18
        o = {'corpo@': (0, 0, .006 * math.sin(3 * a)), 'peito': (.012 * math.sin(3 * a), 0, 0), 'pescoco2': (-.05 * math.sin(2 * a), 0, vira * .5), 'cabeca': (.06 * math.sin(a * 2), 0, vira * .7)}
        for i in range(n_cauda): o[f'cauda{i + 1}'] = (0, 0, cauda_v * math.sin(a * 3 - i))
        return o
    def comer(t):
        d = suave(min(t, 1 - t), 0, .18).item() if hasattr(suave(.1, 0, 1), 'item') else float(suave(min(t, 1 - t), 0, .18)); mast = math.sin(t * 6.2832 * 9)
        o = {'pescoco1': (baixa[0] * d, 0, .1 * d * math.sin(t * 12.566)), 'pescoco2': (baixa[1] * d, 0, 0), 'cabeca': (baixa[2] * d + .05 * mast * d, 0, 0), 'peito': (baixa[3] * d, 0, 0)}
        for i in range(n_cauda): o[f'cauda{i + 1}'] = (0, 0, cauda_v * math.sin(t * 31 - i))
        return o
    return {'parado': (7.0, parado), 'andar': anda(passo, amp, .8, .012, fase), 'correr': anda(passo * .48, amp * 1.55, 1.15, .045, {'te': 0., 'td': .08, 'fe': .5, 'fd': .58}), 'comer': (6.0, comer)}

def pastador():
    fr = [(.17, -.40, .93), (.19, -.43, .56), (.19, -.45, .17), (.19, -.47, .02)]; tr = [(.17, .46, .99), (.21, .34, .62), (.20, .57, .36), (.20, .53, .02)]
    b = Bicho('pastador', esqueleto(-.34, .46, (0, -.48, 1.03), (0, -.62, 1.25), (0, -.70, 1.45), [(0, .64, 1.10), (0, .74, .93), (0, .78, .70)], fr, tr, (0, .05, .95)), 11); b.cab = 'cabeca'; b.escala = .9
    L = [('corpo', (0, -.18, .98), (0, .26, .97), .29, .27), ('peito', (0, -.36, .99), (0, -.18, 1.0), .27, .29), ('corpo', (0, .30, 1.02), (0, .50, 1.01), .26, .21), ('peito', (0, -.34, 1.13), (0, -.14, 1.15), .12, .09),
         ('pescoco1', (0, -.46, 1.06), (0, -.62, 1.26), .17, .105), ('pescoco2', (0, -.62, 1.26), (0, -.71, 1.46), .105, .085), ('peito', (0, -.48, .90), (0, -.60, 1.12), .10, .05),
         ('cabeca', (0, -.72, 1.50), (0, -.80, 1.49), .105, .09), ('cabeca', (0, -.80, 1.48), (0, -.97, 1.36), .075, .048), ('cabeca', (0, -.93, 1.385), (0, -1.0, 1.35), .05, .047),
         ('cauda1', (0, .66, 1.09), (0, .75, .93), .06, .034), ('cauda2', (0, .75, .93), (0, .78, .70), .034, .022)]
    L += espelha([('cabeca_e', (.055, -.76, 1.52), (.05, -.83, 1.50), .042, .03)])
    L = [(o if not o.startswith('cabeca_') else 'cabeca', *r) for o, *r in L]
    pernasL = bloco_pernas(fr, tr, (.115, .058, .042, .046), (.165, .068, .046, .048)); L += espelha(pernasL)
    def pinta(v, n):
        x, y, z = v.T; c = np.tile(cor('#9c6b3f'), (len(v), 1)); c = mix(c, cor('#70482a'), suave(z, 1.12, 1.24) * (y > -.45)); barriga = suave(-n[:, 2], .25, .75) * suave(z, .55, .7) * (np.abs(y) < .6); c = mix(c, cor('#d9c4a0'), barriga)
        lista = suave(np.abs(np.sin((y + .012 * fbm(v / .3, 4, 2) - z * .12) * 17.)), .93, .985) * suave(z, .8, .92) * (y > -.24) * (y < .42) * suave(-n[:, 2], -.9, -.2); c = mix(c, cor('#e6d8ba'), lista * .9)
        perna = suave(-z, -.72, -.6); c = mix(c, cor('#dccbaa'), perna); zebra = perna * suave(z, .16, .24) * suave(np.sin(z * 62 + fbm(v / .12, 6, 2) * 2), .0, .5); c = mix(c, cor('#2c1c10'), zebra); c = mix(c, cor('#3a2a1c'), suave(-z, -.2, -.12))
        rosto = (y < -.72) & (z > 1.25); c = mix(c, cor('#5a3b25'), rosto * suave(n[:, 2], .1, .7)); c = mix(c, cor('#e4d5b8'), suave(-y, .9, .94) * (z > 1.25)); c = mix(c, cor('#1c140e'), suave(-y, .985, 1.02) * (z > 1.25))
        c = mix(c, cor('#e8dcc2'), (y < -.45) * (y > -.75) * (n[:, 1] < -.45) * suave(z, .9, 1.0) * .85); c = mix(c, cor('#cdb690'), suave(y, .62, .7) * suave(z, .85, .95) * (np.abs(x) > .05)); return c
    b.pele(L, pinta)
    b.pelos(5200, .022, lambda p, n: (p[:, 2] > .5).astype(float), .004, levanta=.12)
    b.pelos(900, lambda p: np.where(p[:, 2] > 1.2, .12, .09), lambda p, n: ((np.abs(p[:, 0]) < .045) & (n[:, 2] > .25) & (p[:, 1] < -.2) & (p[:, 1] > -.76)).astype(float), .006, (0, .55, .25), .42, .75)
    b.pelos(420, .16, lambda p, n: ((p[:, 1] < -.46) & (p[:, 1] > -.72) & (n[:, 2] < -.2) & (p[:, 2] > .85)).astype(float), .007, (0, .1, -1), .55, .2)
    for sx, l in ((1, 'e'), (-1, 'd')):
        b.olho((sx * .086, -.805, 1.515), .03, (sx, -.35, .1), palpebra=cor('#4a2f1c'))
        b.chifre([(sx * .045, -.74, 1.575), (sx * .08, -.69, 1.74), (sx * .11, -.56, 1.86), (sx * .17, -.45, 1.88)], .034, sulcos=13)
        b.orelha('cabeca', (sx * .09, -.70, 1.54), (sx * .85, .18, .52), .24, .11, '#d9b9a0', '#8a5c36')
        b.elipse((sx * .028, -1.035, 1.355), (.012, .008, .018), 'cabeca', cor('#0d0906'), 1, giro=(.4, 0, sx * .4))
        for pre, pts in (('f', fr), ('t', tr)): b.casco(f'pe_{pre}{l}', (sx * pts[3][0], pts[3][1], 0), .062, .085)
    b.tubo([(-.034, -.975, 1.315), (0, -1.012, 1.308), (.034, -.975, 1.315)], .006, 'cabeca', lambda t: np.tile(cor('#241710'), (len(t), 1)), 6)
    for i in range(46):
        a = b.rng.uniform(-1, 1); b.tubo([(a * .02, .775, .74), (a * .05, .80 + b.rng.uniform(-.02, .02), .60), (a * .06, .80 + b.rng.uniform(-.03, .03), .42 + b.rng.uniform(0, .1))], [.006, .005, .001], 'cauda3', lambda t: mix(cor('#5a3a22'), cor('#17100a'), t), 4)
    b.fecha(clipes_quadrupede((1.5, .95, -.75, .3), passo=1.2, amp=.4))

def escalador():
    fr = [(.14, -.27, .66), (.155, -.33, .40), (.16, -.34, .14), (.16, -.38, .02)]; tr = [(.14, .31, .71), (.17, .21, .45), (.165, .42, .26), (.165, .37, .02)]
    cauda = [(0, .44, .76), (0, .72, .72), (0, .98, .76)]
    b = Bicho('escalador', esqueleto(-.22, .31, (0, -.33, .74), (0, -.42, .89), (0, -.49, 1.02), cauda, fr, tr, (0, .03, .68)), 22); b.cab = 'cabeca'
    L = [('corpo', (0, -.12, .69), (0, .18, .70), .20, .19), ('peito', (0, -.24, .71), (0, -.1, .72), .20, .21), ('corpo', (0, .2, .72), (0, .34, .72), .18, .15),
         ('pescoco1', (0, -.31, .76), (0, -.43, .91), .13, .085), ('pescoco2', (0, -.43, .91), (0, -.50, 1.03), .085, .07),
         ('cabeca', (0, -.51, 1.06), (0, -.56, 1.05), .082, .072), ('cabeca', (0, -.56, 1.045), (0, -.70, .96), .056, .033),
         ('cauda1', (0, .46, .76), (0, .72, .72), .065, .075), ('cauda2', (0, .72, .72), (0, .98, .76), .075, .07), ('cauda3', (0, .98, .76), (0, 1.18, .88), .07, .03)]
    L += espelha(bloco_pernas(fr, tr, (.09, .046, .034, .036), (.125, .052, .036, .038)))
    def pinta(v, n):
        x, y, z = v.T; c = np.tile(cor('#a29a8b'), (len(v), 1)); c = mix(c, cor('#6f675a'), suave(n[:, 2], .35, .9) * (y > -.35)); c = mix(c, cor('#d8d0bd'), suave(-n[:, 2], .2, .8) * (z > .45))
        c = mix(c, cor('#d6cdb9'), (y < -.24) * (y > -.52) * suave(-n[:, 1], .2, .6)); perna = suave(-z, -.48, -.36) * (np.abs(y) < .55); c = mix(c, cor('#4a4035'), perna); c = mix(c, cor('#c8bca6'), perna * suave(z, .06, .1) * suave(-z, -.17, -.12))
        rosto = (y < -.55) & (z > .9); c = mix(c, cor('#d9d0bc'), rosto * 1.); c = mix(c, cor('#5b5146'), rosto * suave(n[:, 2], .4, .8) * (np.abs(x) < .045)); c = mix(c, cor('#2b211a'), suave(-y, .69, .72) * (z > .9))
        cauda_ = suave(y, .5, .6); c = mix(c, cor('#948a78'), cauda_); c = mix(c, cor('#5d5345'), cauda_ * suave(np.sin(y * 24), .3, .9)); c = mix(c, cor('#d5ccb8'), suave(y, 1.08, 1.16)); return c
    b.pele(L, pinta, passo=.013, k=.04)
    cauda_f = lambda p: p[:, 1] > .5
    b.pelos(3600, lambda p: np.where(p[:, 2] > .55, .085, .045), lambda p, n: ((p[:, 1] > -.5) & (p[:, 1] < .5) & (p[:, 2] > .4)).astype(float), .005, (0, .55, -.83), levanta=.2)
    b.pelos(1100, .16, lambda p, n: ((p[:, 1] < -.2) & (p[:, 1] > -.52) & (n[:, 2] < .25) & (p[:, 2] > .55)).astype(float), .006, (0, .15, -1), 1.04, .3)
    b.pelos(1600, .12, lambda p, n: cauda_f(p).astype(float), .006, (0, .9, -.2), levanta=.5)
    b.pelos(900, .022, lambda p, n: (((p[:, 1] < -.5) & (p[:, 2] > .85)) | ((p[:, 2] < .45) & (p[:, 2] > .07) & (p[:, 1] < .5))).astype(float), .0035, levanta=.12)
    for sx, l in ((1, 'e'), (-1, 'd')):
        b.olho((sx * .066, -.572, 1.078), .022, (sx, -.45, .1), '#8a5e14', cor('#4a3d30'))
        b.chifre([(sx * .04, -.52, 1.13), (sx * .09, -.42, 1.40), (sx * .19, -.22, 1.27), (sx * .17, -.33, 1.10)], .037, sulcos=18, cor1='#3a3026', cor2='#958670')
        b.orelha('cabeca', (sx * .075, -.50, 1.085), (sx * .95, .2, .15), .14, .062, '#c9ab95', '#8b8172')
        b.elipse((sx * .019, -.728, .968), (.009, .006, .013), 'cabeca', cor('#0d0906'), 1, giro=(.4, 0, sx * .4))
        for pre, pts in (('f', fr), ('t', tr)): b.casco(f'pe_{pre}{l}', (sx * pts[3][0], pts[3][1], 0), .058, .065)
    for i in range(70): a, c = b.rng.uniform(-1, 1), b.rng.uniform(.6, 1.1); b.tubo([(a * .025, -.655, .935), (a * .035, -.65, .935 - .06 * c), (a * .03, -.63, .935 - .13 * c)], [.0045, .0035, .0008], 'cabeca', lambda t: mix(cor('#d2c8b4'), cor('#8f8471'), t), 4)
    b.fecha(clipes_quadrupede((1.3, .85, -.6, .24), passo=.95, amp=.46, cauda_v=.3))

def lago():
    fr = [(.20, -.30, .50), (.22, -.32, .30), (.22, -.33, .12), (.22, -.36, .02)]; tr = [(.21, .34, .54), (.245, .25, .33), (.23, .41, .17), (.23, .37, .02)]
    b = Bicho('lago', esqueleto(-.24, .34, (0, -.40, .66), (0, -.50, .72), (0, -.58, .78), [(0, .56, .66), (0, .60, .60)], fr, tr, (0, .03, .56)), 33); b.cab = 'cabeca'
    L = [('corpo', (0, -.14, .56), (0, .20, .57), .31, .32), ('peito', (0, -.30, .57), (0, -.12, .57), .27, .31), ('corpo', (0, .24, .59), (0, .40, .57), .30, .22),
         ('pescoco1', (0, -.42, .64), (0, -.53, .72), .21, .165), ('pescoco2', (0, -.53, .72), (0, -.60, .77), .165, .14),
         ('cabeca', (0, -.60, .80), (0, -.70, .80), .13, .125), ('cabeca', (0, -.70, .775), (0, -.90, .715), .115, .10), ('cauda1', (0, .56, .65), (0, .62, .58), .05, .03)]
    L += espelha([('cabeca', (.05, -.88, .70), (.06, -.93, .68), .062, .055)]) + [('cabeca', (-.05, -.88, .70), (-.06, -.93, .68), .062, .055)]
    L += espelha(bloco_pernas(fr, tr, (.13, .085, .062, .07), (.17, .095, .066, .072)))
    def pinta(v, n):
        x, y, z = v.T; c = np.tile(cor('#7a5233'), (len(v), 1)); c = mix(c, cor('#5a3a24'), suave(n[:, 2], .3, .9)); c = mix(c, cor('#a9825a'), suave(-n[:, 2], .2, .8) * (z > .25)); c = mix(c, cor('#453022'), suave(-z, -.24, -.12))
        foc = suave(-y, .84, .92) * (z > .55); c = mix(c, cor('#3b2a22'), foc); c = mix(c, cor('#b9976f'), (y < -.66) * (z < .72) * (z > .55) * (1 - foc) * .7); return c
    b.pele(L, pinta, passo=.015, k=.07, alvo=12000)
    b.pelos(6000, .034, lambda p, n: ((p[:, 1] > -.86) & (p[:, 2] > .14)).astype(float), .0035, levanta=.22)
    for sx, l in ((1, 'e'), (-1, 'd')):
        b.olho((sx * .112, -.70, .872), .022, (sx, -.35, .25), palpebra=cor('#3d281a'))
        b.orelha('cabeca', (sx * .09, -.57, .895), (sx * .45, .2, .86), .095, .085, '#b98f78', '#5f4029')
        b.elipse((sx * .058, -.985, .715), (.020, .010, .012), 'cabeca', cor('#0d0906'), 1, giro=(0, sx * .5, 0))
        for pre, pts in (('f', fr), ('t', tr)):
            px, py = sx * pts[3][0], pts[3][1]; dedos = []
            for k in (-1.5, -.5, .5, 1.5):
                p0 = V3(px + k * .028, py + .01, .045); p1 = V3(px + k * .062, py - .085 + abs(k) * .018, .018); dedos.append((p0, p1)); b.tubo([p0, (p0 + p1) / 2 + V3(0, 0, .01), p1], [.028, .022, .016], f'pe_{pre}{l}', lambda t: mix(cor('#453022'), cor('#33241a'), t), 8)
                b.tubo([p1, p1 + V3(k * .006, -.02, -.002), p1 + V3(k * .008, -.035, -.014)], [.012, .008, .001], f'pe_{pre}{l}', lambda t: np.tile(cor('#1a130d'), (len(t), 1)), 6, 1)
            for (a0, a1), (c0, c1) in zip(dedos, dedos[1:]): b.junta(np.array([a0, a1 * .8 + a0 * .2, c1 * .8 + c0 * .2, c0]) - V3(0, 0, .006), [(0, 1, 2), (0, 2, 3)], f'pe_{pre}{l}', cor('#57392a'))
        for i in range(11):
            p = V3(sx * (.075 + .012 * (i % 3)), -.93 - .006 * (i % 4), .70 - .011 * (i % 4)); d = V3(sx * (.09 + .01 * i), -.04, -.03 + .006 * i); b.tubo([p, p + d * .6 + V3(0, 0, .008), p + d], [.0017, .0012, .0004], 'cabeca', lambda t: np.tile(cor('#cbbfa8'), (len(t), 1)), 4)
    b.tubo([(-.07, -.91, .655), (0, -.962, .648), (.07, -.91, .655)], .007, 'cabeca', lambda t: np.tile(cor('#2a1a12'), (len(t), 1)), 6)
    b.fecha(clipes_quadrupede((.95, .6, -.3, .16), passo=1.05, amp=.38, cauda_v=.15, n_cauda=2))

# ================= ave montável =================
def ave():
    ossos = {'raiz': (None, (0, 0, 0)), 'corpo': ('raiz', (0, .05, 1.08)), 'pescoco1': ('corpo', (0, -.58, 1.32)), 'pescoco2': ('pescoco1', (0, -.84, 1.66)), 'cabeca': ('pescoco2', (0, -.98, 2.0)), 'cauda': ('corpo', (0, .80, 1.05))}
    for l, sx in (('e', 1), ('d', -1)):
        ossos.update({f'fech_{l}': ('corpo', (sx * .34, -.30, 1.30)), f'asa1_{l}': ('corpo', (sx * .34, -.30, 1.34)), f'asa2_{l}': (f'asa1_{l}', (sx * 1.15, -.36, 1.34)), f'asa3_{l}': (f'asa2_{l}', (sx * 2.0, -.34, 1.34)),
                      f'perna_{l}': ('corpo', (sx * .24, .10, .88)), f'canela_{l}': (f'perna_{l}', (sx * .27, -.04, .52)), f'pe_{l}': (f'canela_{l}', (sx * .27, .10, .14))})
    b = Bicho('ave', ossos, 44); b.cab = 'cabeca'
    L = [('corpo', (0, -.34, 1.14), (0, .18, 1.08), .41, .37), ('corpo', (0, .2, 1.07), (0, .72, 1.05), .33, .15), ('corpo', (0, -.48, 1.14), (0, -.3, 1.14), .32, .40),
         ('pescoco1', (0, -.55, 1.28), (0, -.84, 1.68), .23, .14), ('pescoco2', (0, -.84, 1.68), (0, -.98, 1.98), .14, .12),
         ('cabeca', (0, -.99, 2.06), (0, -1.10, 2.08), .145, .12), ('cabeca', (0, -1.10, 2.05), (0, -1.22, 2.02), .09, .065), ('cauda', (0, .72, 1.05), (0, .98, 1.03), .14, .08)]
    L += espelha([('perna_e', (.22, .10, .95), (.27, -.04, .54), .18, .085), ('canela_e', (.27, -.04, .54), (.27, .10, .16), .065, .046),
                  ('asa1_e', (.30, -.30, 1.34), (1.15, -.36, 1.34), .14, .085), ('asa2_e', (1.15, -.36, 1.34), (2.0, -.34, 1.34), .085, .055), ('asa3_e', (2.0, -.34, 1.34), (2.45, -.30, 1.34), .055, .03)])
    def pinta(v, n):
        x, y, z = v.T; c = np.tile(cor('#d8c29a'), (len(v), 1)); dorso = suave(n[:, 2], -.05, .45) * suave(y, -.62, -.4); c = mix(c, cor('#4a3524'), dorso); c = mix(c, cor('#4a3524'), suave(np.abs(x), .36, .5)); c = mix(c, cor('#4a3524'), suave(y, .55, .75))
        c = mix(c, cor('#ece0c2'), (z > 1.9) * 1.); faixa = (z > 2.02) * suave(-np.abs(z - 2.085 + (y + 1.1) * .12), -.05, -.025) * (np.abs(x) > .07) * (y < -1.0); c = mix(c, cor('#1c130c'), faixa)
        c = mix(c, cor('#8a7a62'), (z < .5) * 1.); return c
    b.pele(L, pinta, passo=.018, k=.07, alvo=12000, mole=.05)
    # penas de contorno no corpo e no pescoço
    P, N, W, C = b.amostra(2600, lambda p, n: ((p[:, 2] > .55) & (p[:, 1] > -1.02) & (np.abs(p[:, 0]) < .55)).astype(float))
    for p, n, w, c in zip(P, N, W, C):
        fl = V3(0, .8, -.55) if p[2] < 1.5 else V3(0, .45, -.9); t = nz(fl - n * np.dot(fl, n) + n * .16 + b.rng.normal(0, .07, 3)); k = b.rng.uniform(.82, 1.14); comp = (.17 if p[2] < 1.45 else .11) * b.rng.uniform(.8, 1.25)
        b.folha(p - t * .02 + n * .004, t, np.cross(n, t), comp, comp * .34, np.repeat(w[None], 15, 0), c * k, c * k * (1.18 if c[0] > .3 else .8), .12, n=5, m=3)
    for sx, l in ((1, 'e'), (-1, 'd')):
        a1, a2, a3 = f'asa1_{l}', f'asa2_{l}', f'asa3_{l}'
        def pena(x, y, z, ang, comp, larg, o, c1, c2, curva=.03): d = V3(sx * math.sin(ang), math.cos(ang), 0); b.folha((sx * x, y, z), d, (sx * math.cos(ang), -math.sin(ang), 0), comp, larg, o, cor(c1), cor(c2), curva, n=7)
        for i in range(10): t = i / 9; pena(1.97 + .46 * t, -.30 + .01 * i, 1.335 - .004 * i, .25 + 1.15 * t, 1.12 - .25 * t ** 2 + .12 * math.sin(t * 2.6), .17 - .04 * t, a3, '#33241a', '#1d130c', .05)
        for i in range(13): t = i / 12; pena(1.17 + .8 * t, -.29, 1.325 - .003 * (i % 3), .02 + .2 * t, .88 + .06 * t, .17, a2, '#4a3524', '#2a1c12')
        for i in range(10): t = i / 9; pena(.42 + .72 * t, -.27, 1.33 - .003 * (i % 3), -.06 + .06 * t, .62 + .2 * t, .17, a1, '#54402b', '#35251a')
        for fila, (dy, comp, c1, c2, dz) in enumerate(((-.05, .46, '#7a5c3c', '#cbb189', .030), (-.11, .27, '#5a4129', '#8a6c49', .052), (-.15, .15, '#b99d74', '#dcc7a0', .070))):
            for i in range(34):
                x = .42 + 1.95 * i / 33; o = a1 if x < 1.15 else a2 if x < 2.0 else a3; j = b.rng.normal(0, .012); pena(x, -.36 + dy + .06 + j, 1.34 + dz, .04 + .5 * max(0, x - 1.9) + b.rng.normal(0, .04), comp * b.rng.uniform(.88, 1.1), .11 if fila < 2 else .075, o, c1, c2, .02)
        for x0, x1, o in ((.30, 1.15, a1), (1.15, 2.0, a2), (2.0, 2.42, a3)):
            b.tubo([(sx * x0, -.40, 1.39), (sx * (x0 + x1) / 2, -.43, 1.395), (sx * x1, -.38, 1.38)], [.085 - .02 * x0, .075 - .02 * x0, .065 - .018 * x0], o, lambda t: np.tile(cor('#c3a67c'), (len(t), 1)), 10, ry=[.05 - .012 * x0] * 3)
        for i in range(16):  # calças de pena
            a = i / 16 * 6.2832; base = V3(sx * .25 + .1 * math.cos(a), .06 + .09 * math.sin(a), .80); b.folha(base, (math.cos(a) * .2 * 1, math.sin(a) * .2 + .2, -1), (-math.sin(a), math.cos(a), 0), .30, .11, f'perna_{l}', cor('#cdb48a'), cor('#e3d2ac'), .05)
        pe = V3(sx * .27, .06, .085)
        b.tubo([(sx * .27, -.04, .50), (sx * .27, .06, .28), pe + V3(0, .02, .02)], [.062, .048, .05], f'canela_{l}', lambda t: mix(cor('#b9a15c'), cor('#8d7a48'), np.clip(np.sin(t * 40) * .5 + .5, 0, 1) * .6), 12, 1)
        for dx, dy, comp in ((-.55, -.82, .25), (0, -1., .29), (.55, -.82, .25), (0, 1., .17)):
            d = nz(V3(dx, dy, 0)); p1 = pe + d * comp * .5 + V3(0, 0, -.02); p2 = pe + d * comp + V3(0, 0, -.045)
            b.tubo([pe, p1, p2], [.048, .037, .028], f'pe_{l}', lambda t: mix(cor('#b9a15c'), cor('#8d7a48'), np.clip(np.sin(t * 26) * .5 + .5, 0, 1) * .6), 10, 1)
            b.chifre([p2, p2 + d * .06 + V3(0, 0, .022), p2 + d * .12 + V3(0, 0, -.005), p2 + d * .12 + V3(0, 0, -.045)], .028, 8, 0, '#17110c', '#4a3d2c', f'pe_{l}')
        b.olho((sx * .118, -1.105, 2.095), .032, (sx, -.45, .05), '#d9951c', cor('#8e2f1c'))
        for i in range(8): b.folha((sx * .03, -1.16, 1.965), (sx * (.1 + .02 * i), -.5 + .06 * i, -.9), (1, 0, 0), .13 + .012 * i, .016, 'cabeca', cor('#2a1c10'), cor('#120c07'), .1, False)
        b.elipse((sx * .058, -1.23, 2.055), (.012, .022, .009), 'cabeca', cor('#2a2118'), 1)
    for i in range(15): a = (i - 7) / 7; b.folha((a * .12, .78, 1.08 - abs(a) * .03 - .002 * i), (a * .55, 1, -.06), (1, -a * .55, 0), 1.0 - .28 * abs(a) ** 1.5, .19, 'cauda', cor('#3d2c1d'), cor('#c6ad84' if i % 2 else '#b59a70'), .03, n=8)
    for i in range(11): a = (i - 5) / 5; b.folha((a * .15, .62, 1.21 - abs(a) * .06), (a * .4, 1, -.12), (1, -a * .4, 0), .52, .15, 'cauda', cor('#5a4129'), cor('#8a6c49'), .05)
    for i in range(14): a = b.rng.uniform(-1, 1); b.folha((a * .06, -1.0 + .012 * i, 2.19 - .006 * i), (a * .35, .85, .5 - .035 * i), (1, 0, 0), .20 + b.rng.uniform(0, .12), .045, 'cabeca', cor('#3d2c1d'), cor('#1c130c'), -.1)
    # bico em gancho
    b.tubo([(0, -1.17, 2.065), (0, -1.28, 2.06), (0, -1.37, 2.035), (0, -1.415, 1.985), (0, -1.408, 1.925)], [.068, .052, .038, .024, .003], 'cabeca', lambda t: mix(cor('#6d6456'), cor('#211b15'), np.clip(t * 1.3 - .25, 0, 1)), 14, 1, ry=[.062, .056, .044, .028, .003])
    b.tubo([(0, -1.16, 1.99), (0, -1.28, 1.975), (0, -1.35, 1.968)], [.05, .03, .006], 'cabeca', lambda t: mix(cor('#5e5547'), cor('#2a231b'), t), 12, 1, ry=[.028, .018, .005])
    b.tubo([(0, -1.155, 2.085), (0, -1.20, 2.09)], [.082, .066], 'cabeca', lambda t: np.tile(cor('#c99a2e'), (len(t), 1)), 14, 1)
    for sx, l in ((1, 'e'), (-1, 'd')):   # asa fechada: escamas de penas coladas no flanco, pontas cruzando sobre a cauda
        o = f'fech_{l}'
        def flanco(y, z): return V3(sx * np.interp(y, [-.48, -.3, .05, .45, .8, 1.25], [.33, .43, .43, .35, .20, .07]), y, z)
        def pena(y, z, comp, larg, c1, c2, cai=.0, fora=.0):
            p = flanco(y, z) + V3(sx * fora, 0, 0); q = flanco(y + comp, z - cai) + V3(sx * fora * .5, 0, 0); b.folha(p, q - p, (0, 0, 1), comp, larg, o, cor(c1), cor(c2), .02 * sx, n=7)
        for i in range(9): pena(.22 + .012 * i, 1.36 - .042 * i, 1.12 - .03 * i, .11, '#33241a', '#1a110b', .26 - .02 * i, .004 * (i % 3))
        for i in range(10): pena(-.02 - .012 * i, 1.38 - .045 * i, .78, .14, '#4a3524', '#2a1c12', .14 - .008 * i, .022 + .003 * (i % 2))
        for fila, (y0, z0, n_, comp, c1, c2) in enumerate(((-.26, 1.40, 9, .50, '#6b4e33', '#b99d74'), (-.38, 1.40, 8, .34, '#5a4129', '#8a6c49'), (-.46, 1.38, 6, .22, '#b99d74', '#dcc7a0'))):
            for i in range(n_): pena(y0 + b.rng.normal(0, .012) + .006 * i, z0 - .048 * i, comp * b.rng.uniform(.9, 1.1), .12 - .012 * fila, c1, c2, .06, .045 + .016 * fila)
        b.tubo([flanco(-.47, 1.30), flanco(-.30, 1.41), flanco(.02, 1.41)], [.03, .035, .012], o, lambda t: np.tile(cor('#6b4e33'), (len(t), 1)), 10)
    def asas(a1, a2, a3, z1=0, z2=0, z3=0):
        return {'asa1_e': (0, a1, z1), 'asa2_e': (0, a2, z2), 'asa3_e': (0, a3, z3), 'asa1_d': (0, -a1, -z1), 'asa2_d': (0, -a2, -z2), 'asa3_d': (0, -a3, -z3)}
    def dobrada(x=0.): return {'asa1_e*': .001, 'asa1_d*': .001, 'fech_e*': 1., 'fech_d*': 1., 'fech_e': (0, -x, 0), 'fech_d': (0, x, 0)}
    def parado(t):
        a = 6.2832 * t; v = math.sin(a) * .55; o = dobrada(.02 * math.sin(3 * a)); o.update({'corpo@': (0, 0, .008 * math.sin(3 * a)), 'pescoco2': (0, 0, v * .5), 'cabeca': (.1 * math.sin(2 * a), 0, v * .8), 'cauda': (.05 * math.sin(2 * a), 0, 0)}); return o
    def andar(t):
        a = 6.2832 * t; o = dobrada()
        for l, f in (('e', 0), ('d', math.pi)):
            sw = max(0, math.cos(a + f)); o.update({f'perna_{l}': (-.4 * math.sin(a + f), 0, 0), f'canela_{l}': (.55 * sw, 0, 0), f'pe_{l}': (-.2 * sw, 0, 0)})
        o.update({'corpo@': (0, 0, .02 * math.sin(2 * a)), 'pescoco1': (.1 * math.sin(2 * a), 0, 0), 'cabeca': (-.1 * math.sin(2 * a), 0, 0)}); return o
    voando = {'fech_e*': .001, 'fech_d*': .001, 'perna_e': (1.05, 0, 0), 'canela_e': (.3, 0, 0), 'pe_e': (.5, 0, 0), 'perna_d': (1.05, 0, 0), 'canela_d': (.3, 0, 0), 'pe_d': (.5, 0, 0), 'pescoco1': (.45, 0, 0), 'pescoco2': (-.2, 0, 0), 'cabeca': (-.28, 0, 0)}
    def bater(t):
        a = 6.2832 * t; o = dict(voando); o.update(asas(-.62 * math.sin(a) + .05, -.42 * math.sin(a - .7), -.5 * math.sin(a - 1.35), .0, -.05 - .22 * max(0, math.cos(a)), .1 + .3 * max(0, math.cos(a)))); o['corpo@'] = (0, 0, .11 * math.sin(a)); o['cauda'] = (.14 * math.sin(a - 1), 0, 0); return o
    def planar(t):
        a = 6.2832 * t; o = dict(voando); o.update(asas(-.14 + .035 * math.sin(a), .03 + .025 * math.sin(a - .6), -.07 + .04 * math.sin(a * 2 - 1))); o['cauda'] = (.04 * math.sin(a), 0, .0); o['cabeca'] = (-.28, 0, .18 * math.sin(a)); return o
    b.fecha({'parado': (7.0, parado), 'andar': (1.2, andar), 'bater': (1.25, bater), 'planar': (4.0, planar)})

FAUNA = dict(pastador=pastador, escalador=escalador, lago=lago, ave=ave)
if __name__ == '__main__':
    for nome in (sys.argv[1:] or FAUNA): limpa(); FAUNA[nome]()
