"""Vida de Alísia: cristais, minério, fruta, cachoeiras, espuma, nuvens, planador e pássaro -> vida.glb
python vida.py            gera tudo, exporta e confere o GLB
python vida.py <peça>     só essa peça, com fotos (vale prefixo: cristal, queda, nuvem)
python vida.py folha      folha de contato com todas
Texturas próprias em $ALISIA_OUT/tex: queda.png (cor e alfa de M_queda) e cristal.png (brilho de M_cristal).
Os materiais são glTF padrão: quem monta o mundo chama mat_queda(), mat_cristal(), mat_espuma(), mat_nuvem()."""
import sys, time
from comum import *
import bmesh

U = lambda v: np.asarray(v, float) / max(np.linalg.norm(v), 1e-9)
def base(d):
    d = U(d); a = U(np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0])); return a, np.cross(d, a), d
def curva(nos):
    """Curva suave (Hermite) por nós (t, valor escalar ou vetor)."""
    nos = sorted(nos, key=lambda n: n[0]); t = np.array([n[0] for n in nos], float); p = np.array([n[1] for n in nos], float).reshape(len(t), -1)
    d = np.gradient(p, t, axis=0) if len(t) > 2 else np.repeat((p[1:] - p[:1]) / (t[1] - t[0]), 2, 0)
    def f(x):
        x = np.clip(np.atleast_1d(np.asarray(x, float)), t[0], t[-1]); i = np.clip(np.searchsorted(t, x, 'right') - 1, 0, len(t) - 2); h = t[i + 1] - t[i]; u = ((x - t[i]) / h)[:, None]; h = h[:, None]
        r = (2 * u**3 - 3 * u**2 + 1) * p[i] + (u**3 - 2 * u**2 + u) * h * d[i] + (3 * u**2 - 2 * u**3) * p[i + 1] + (u**3 - u**2) * h * d[i + 1]
        return r[:, 0] if r.shape[1] == 1 else r
    return f
def degrade(t, *nos):
    """Cores (sRGB hex) em nós (t, cor) -> linear."""
    x = [n[0] for n in nos]; c = np.array([lin(n[1]) for n in nos]); return np.stack([np.interp(t, x, c[:, k]) for k in range(3)], -1)
def mix(a, b, k): k = np.asarray(k)[..., None]; return a * (1 - k) + b * k

# ---------- texturas e materiais ----------
def imagem(arq, a):
    """Grava uma textura (linha 0 = topo), valores 0..1 em sRGB."""
    from PIL import Image
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(TEX, arq))
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)
def riscos(h, w, fx, fy, seed):
    """Ruído que repete nos dois eixos, esticado na vertical; saída em posto (0..1 uniforme)."""
    r = np.fft.fft2(np.random.default_rng(seed).normal(size=(h, w))); y, x = np.fft.fftfreq(h)[:, None] * h, np.fft.fftfreq(w)[None] * w
    a = np.fft.ifft2(r * np.exp(-(x / fx) ** 2 - (y / fy) ** 2) * (x * x + y * y > 0)).real; return (np.argsort(np.argsort(a.ravel())) / a.size).reshape(h, w)
def tex_queda():
    """Fios de água: repete na vertical (1 volta = 8 m) e na horizontal."""
    a = .45 * riscos(1024, 512, 9, 2.2, 1) + .35 * riscos(1024, 512, 30, 4, 2) + .2 * riscos(1024, 512, 90, 9, 3); a = suave(a, .22, .78); e = suave(.6 * riscos(1024, 512, 60, 16, 4) + .4 * a, .5, .85)
    rgb = mix(np.broadcast_to(lin('#4fb9c8'), (1024, 512, 3)), lin('#ffffff'), np.clip(a * .85 + e * .5, 0, 1)); imagem('queda.png', np.dstack([srgb(rgb), .26 + .74 * np.clip(a * .85 + e * .45, 0, 1)]))
def tex_cristal():
    """Brilho do cristal: v = da raiz à ponta; u = 8 colunas (tom da faceta), com veios por dentro."""
    v = np.linspace(1, 0, 512)[:, None]; tom = np.repeat(np.linspace(.22, 1.1, 8), 64)[None]; r = riscos(512, 512, 34, 3, 6); veio = suave(riscos(512, 512, 60, 2.5, 7), .9, .99) * .35
    c = degrade(np.clip(v + .12 * (r - .5), 0, 1), (0, '#021a28'), (.3, '#06506e'), (.62, '#08a3bd'), (.88, '#22d6e0'), (1, '#a8fbf4'))
    u = np.tile(np.linspace(-1, 1, 64), 8)[None]; imagem('cristal.png', srgb(c * (tom * (.7 + .5 * r) + veio * suave(v, .1, .6) + .4 * suave(np.abs(u), .84, 1) * suave(v, .15, .7))[..., None]))
def no_de(m, t): return next(x for x in m.node_tree.nodes if x.type == t)
def mat_cristal():
    if bpy.data.materials.get('M_cristal'): return bpy.data.materials['M_cristal']
    m = M('cristal'); nt = m.node_tree; b = no_de(m, 'BSDF_PRINCIPLED'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEX, 'cristal.png'), check_existing=True); nt.links.new(t.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.; return m
def alfa_col(m, tex=None):
    """Alfa = alfa do Col (vezes o da textura)."""
    nt = m.node_tree; b = no_de(m, 'BSDF_PRINCIPLED'); vc = no_de(m, 'VERTEX_COLOR'); m.surface_render_method = 'BLENDED'
    if tex: mu = nt.nodes.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; nt.links.new(tex.outputs[1], mu.inputs[0]); nt.links.new(vc.outputs[1], mu.inputs[1]); nt.links.new(mu.outputs[0], b.inputs['Alpha'])
    else: nt.links.new(vc.outputs[1], b.inputs['Alpha'])
    return m
def mat_queda():
    if bpy.data.materials.get('M_queda'): return bpy.data.materials['M_queda']
    m = material('M_queda', 'queda.png', rug=.3, dupla=True, brilho='#cdf2f5', forca=.3); nt = m.node_tree; t = no_de(m, 'TEX_IMAGE'); uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'UV'; mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1 / 8, 1); nt.links.new(uv.outputs[0], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0]); return alfa_col(m, t)
def mat_espuma():
    if bpy.data.materials.get('M_espuma'): return bpy.data.materials['M_espuma']
    return alfa_col(material('M_espuma', rug=1., dupla=True, brilho='#dff4f6', forca=.35))
def mat_nuvem(): return material('M_nuvem', rug=1., brilho='#cfe0f5', forca=.2)

class Peca:
    """Junta pedaços numa malha só: cor por canto (facetas nítidas com vértices compartilhados), UV e pesos."""
    def __init__(s): s.v, s.f, s.mi, s.c, s.sm, s.uv, s.w, s.n = [], [], [], [], [], [], [], 0
    def poe(s, v, f, mat, cor, liso=False, uv=None, w=None):
        """cor e uv: matriz por vértice ou lista por face (uma linha por canto). w: {osso: pesos}."""
        v = np.asarray(v, float); s.v.append(v)
        for i, q in enumerate(f):
            q = [int(k) for k in q]; c = cor[q] if isinstance(cor, np.ndarray) else np.asarray(cor[i]); s.f.append([k + s.n for k in q]); s.mi.append(mat); s.sm.append(liso); s.c.append(c if c.shape[1] == 4 else np.c_[c, np.ones(len(c))])
            s.uv.append(np.full((len(q), 2), np.nan) if uv is None else uv[q] if isinstance(uv, np.ndarray) else np.asarray(uv[i]))
        if w is not None: s.w.append((s.n, len(v), w))
        s.n += len(v)
    def fim(s, nome, mats, tile=2., angulo=None):
        o = malha(nome, np.concatenate(s.v), s.f, mats, s.mi); me = o.data; me.polygons.foreach_set('use_smooth', s.sm)
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER'); at.data.foreach_set('color', np.clip(np.concatenate(s.c), 0, 1).astype(np.float32).ravel()); me.color_attributes.active_color = at; me.color_attributes.render_color_index = 0
        uv_caixa(o, tile); q = np.concatenate(s.uv); a = np.empty(len(q) * 2, np.float32); L = me.uv_layers['UV'].data; L.foreach_get('uv', a); a = a.reshape(-1, 2); L.foreach_set('uv', np.where(np.isnan(q), a, q).astype(np.float32).ravel())
        if angulo: me.set_sharp_from_angle(angle=math.radians(angulo))
        for n0, n, w in s.w:
            for osso, p in w.items():
                g = o.vertex_groups.get(osso) or o.vertex_groups.new(name=osso)
                for i in np.flatnonzero(np.asarray(p) > .004): g.add([int(n0 + i)], float(p[i]), 'REPLACE')
        me.update(); return o
LUZ = lambda n: np.tile([7.5 / 8, .84], (n, 1))  # ponto claro da cristal.png

# ---------- cristais ----------
def prisma(P, p0, d, comp, raio, rng, mat=0, lados=6, fundo=(.04, .1, .2), claro=(1, 1, 1), achata=.82, ponta=.34):
    """Prisma lapidado: fuste que engorda até o ombro irregular, chanfro e ponta fora do eixo."""
    a, b, d = base(d); g = rng.uniform(0, 6.3); ang = g + (np.arange(lados) + rng.uniform(-.24, .24, lados)) / lados * 2 * np.pi
    T = [(0, .62, 0), (.34, .94, 0), (1 - ponta, 1, .05), (1 - ponta * .38, .52, .035)]; V, t = [], []; fora = rng.uniform(-.16, .16, 2)
    for k, (q, r, j) in enumerate(T):
        qq = q + rng.uniform(-j, j, lados); sx = fora * raio * max(0, q - .6)
        V.append(p0 + d * (qq * comp)[:, None] + a * (np.cos(ang) * raio * r + sx[0])[:, None] + b * (np.sin(ang) * raio * r * achata + sx[1])[:, None]); t += list(qq)
    V = np.r_[np.concatenate(V), [p0 + d * comp + a * fora[0] * raio + b * fora[1] * raio]]; t = np.array(t + [1.]); F, tom, X = [], [], []; n = lados; lado = rng.uniform(.15, .95, n)
    for k in range(3):
        for i in range(n): F.append([k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i]); tom.append(lado[i] if k < 2 else np.clip(lado[i] + rng.uniform(-.3, .5), 0, 1)); X.append((0, 1, 1, 0))
    for i in range(n): F.append([3 * n + i, 3 * n + (i + 1) % n, 4 * n]); tom.append(rng.uniform(.4, 1)); X.append((0, 1, .5))
    F.append(list(range(n))[::-1]); tom.append(0); X.append([.5] * n); f0, c0 = np.array(fundo), np.array(claro); C, uv = [], []
    for q, k, u in zip(F, tom, X): x = suave(t[q], -.02, .98) ** 1.15; C.append((f0 * (1 - x[:, None]) + c0 * x[:, None]) * (.35 + .6 * k)); uv.append(np.c_[(int(k * 7.99) + .06 + .88 * np.array(u)) / 8, .01 + .98 * np.clip(t[q], 0, 1)])
    P.poe(V, F, mat, C, uv=uv)

def ico(sub):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); v = np.array([x.co[:] for x in bm.verts]); f = [[q.index for q in x.verts] for x in bm.faces]; bm.free(); return v, f
def pedra(P, c, raio, seed, mat=1, sub=3, esc=1.6, cor=(.92, .9, .92), amp=.3, tri=None):
    """Rocha partida em volta da raiz dos cristais."""
    v, f = ico(sub); q, fen = blocos(v * esc + seed * 3.1, seed); v = v * (1 + amp * q - .1 * fen)[:, None] * np.asarray(raio)
    if tri:
        o = malha('tmp', v, f); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tri / len(f); bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d'); v = verts(o.data); f = [list(x.vertices) for x in o.data.polygons]; bpy.data.objects.remove(o)
    k = .72 + .3 * suave(v[:, 2] / max(raio), -1, 1) + .1 * ruido(v / max(raio) * 3, seed); P.poe(v + np.asarray(c), f, mat, k[:, None] * np.array(cor), True)

def cacho(nome, seed, comp, raio, aneis, sinal=-1, rocha=(1, 1, .5), tri=330):
    """aneis: [(quantos, inclinação em graus, fração do comprimento, fração do raio, afastamento)]."""
    rng = np.random.default_rng(seed); P = Peca(); R = np.array(rocha) * comp * .3
    for n, inc, fc, fr, af in aneis:
        g0 = rng.uniform(0, 6.3)
        for i in range(n):
            g = g0 + (i + rng.uniform(-.25, .25)) / n * 2 * np.pi; k = math.radians(inc * rng.uniform(.75, 1.25)); h = np.array([math.cos(g), math.sin(g), 0]); d = h * math.sin(k) + np.array([0, 0, sinal * math.cos(k)])
            c, r = comp * fc * (rng.uniform(.78, 1.18) if n > 1 else 1), comp * raio * fr * rng.uniform(.82, 1.18); prisma(P, h * R * af + np.array([0, 0, sinal * R[2] * .35 * (1 - af * .6)]), d, c, r, rng, lados=6 if r > comp * raio * .4 else 5)
    pedra(P, (0, 0, -sinal * R[2] * .05), R, seed, tri=tri); return P.fim(nome, [mat_cristal(), M('rocha')], 3., 28)

def cristal_a(): return cacho('cristal_a', 5, 4.2, .108, [(1, 5, 1, 1.15, 0), (4, 21, .74, .85, .34), (6, 44, .5, .56, .6), (7, 66, .3, .36, .82)])
def cristal_b(): return cacho('cristal_b', 23, 2.6, .118, [(2, 13, .95, 1, .2), (5, 36, .7, .72, .5), (7, 62, .42, .42, .8)], rocha=(1.35, 1.05, .5))
def cristal_c(): return cacho('cristal_c', 41, 1.5, .118, [(1, 12, 1, 1, .1), (4, 34, .62, .7, .45), (5, 60, .36, .42, .75)], rocha=(1.1, 1, .55), tri=240)
def cristal_chao(): return cacho('cristal_chao', 62, 1.9, .12, [(1, 7, 1, 1.15, 0), (4, 24, .66, .8, .4), (6, 48, .42, .5, .7), (6, 68, .24, .32, .95)], sinal=1, rocha=(1.25, 1.15, .42))
def cristal_gigante(): return cacho('cristal_gigante', 77, 6., .13, [(1, 3, 1, 1.2, 0), (3, 13, .82, .95, .2), (5, 28, .62, .78, .45), (7, 46, .44, .55, .66), (9, 64, .27, .38, .85), (9, 78, .15, .24, 1.)], sinal=1, rocha=(1.2, 1.12, .36), tri=560)

# ---------- minério (cubos em escada, como bismuto) ----------
def minerio_ceu():
    from mathutils import Euler
    P = Peca(); QD = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    arco = ((0, '#ffb52e'), (.2, '#ff6f4a'), (.4, '#e0348f'), (.6, '#6a3fe0'), (.8, '#1f9be0'), (.92, '#3fd0a0'), (1, '#ffb52e'))
    def cubo(c, e, rot, h0, fino):
        """Cubo com degraus rebaixados nas faces de fora (cada degrau muda de cor, como óxido) e luz no fundo do poço."""
        eixos = np.array(Euler(rot).to_matrix()).T; G = [(1, 1), (.84, 1), (.84, .88), (.64, .88), (.64, .73), (.42, .73), (.42, .56)] if fino else [(1, 1), (.76, 1), (.76, .82), (.46, .82), (.46, .62)]
        for k in range(3):
            for s in (-1, 1):
                n = eixos[k] * s; a, b = eixos[(k + 1) % 3], eixos[(k + 2) % 3] * s; ref = G if n[2] > .05 else [(1, 1)]; V, F, C = [], [], []
                for r, h in ref: V += [c + n * e * h + (a * x + b * y) * e * r for x, y in QD]
                for i in range(len(ref) - 1): F += [[i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j] for j in range(4)]
                i = (len(ref) - 1) * 4; F.append([i, i + 1, i + 2, i + 3])
                for m in range(len(F)): x = (h0 + .085 * (m // 4) + .11 * k + np.array([0, .1, .2, .1])[[v % 4 for v in F[m]]]) % 1; C.append(degrade(x, *arco) * (1 if (m // 4) % 2 == 0 else .5))
                P.poe(V, F, 0, C)
                if len(ref) > 1: h = ref[-1][1] + .012; r = ref[-1][0] * .72; P.poe([c + n * e * h + (a * x + b * y) * e * r for x, y in QD], [[0, 1, 2, 3]], 1, np.ones((4, 3)), uv=np.tile([6.5 / 8, .74], (4, 1)))
    for c, e, r, h, f in (((0, 0, .135), .066, (.5, .42, .3), .0, 1), ((.104, -.03, .098), .044, (.2, .7, 1.), .3, 1), ((-.085, .03, .098), .046, (.8, .2, -.4), .55, 1), ((-.02, -.092, .078), .033, (.35, -.5, .8), .75, 0), ((.025, .09, .09), .034, (-.5, .3, .2), .15, 0), ((-.045, -.03, .2), .024, (.2, .6, .9), .45, 0), ((.055, .04, .185), .026, (.7, .1, .5), .8, 0)): cubo(np.array(c), e, r, h, f)
    pedra(P, (0, 0, .04), (.118, .11, .05), 4, 2, 2, cor=(.5, .52, .72), tri=170); m = material('M_minerio_ceu', rug=.3); no_de(m, 'BSDF_PRINCIPLED').inputs['Metallic'].default_value = .55; return P.fim('minerio_ceu', [m, mat_cristal(), M('rocha')], .5, 28)

# ---------- fruta (gomos torcidos, sépalas em asa) ----------
def tubo(P, pts, raios, mat, cor, lados=4, achata=1., cima=(0, 0, 1), w=None):
    """Tubo fechado (ou lâmina, com achata < 1) por pontos."""
    pts = np.asarray(pts, float); tg = np.gradient(pts, axis=0); V = []; n = lados
    for p, d, r in zip(pts, tg, raios):
        a = U(np.cross(d, cima)); b = np.cross(a, U(d)); g = np.arange(n) / n * 2 * np.pi; V.append(p + a * (np.cos(g) * r)[:, None] + b * (np.sin(g) * r * achata)[:, None])
    m = len(pts); F = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j][::-1] for i in range(m - 1) for j in range(n)] + [list(range(n)), [(m - 1) * n + j for j in range(n)][::-1]]
    P.poe(np.concatenate(V), F, mat, cor(np.repeat(np.arange(m) / (m - 1), n)), True, w=w(np.repeat(pts, n, 0)) if callable(w) else w)

def fruta_ceu():
    P = Peca(); n, m = 16, 8; V, C = [], []; per = curva([(0, 0.016), (.1, .056), (.27, .088), (.5, .1), (.75, .089), (.91, .056), (1, .018)])
    for i in range(m + 1):
        t = i / m; r = float(per(t)[0]); a = np.arange(n) / n * 2 * np.pi; tor = a + t * 1.25; gomo = np.cos(a * 4); rr = r * (1 + .17 * gomo * math.sin(math.pi * min(1, t)))
        V.append(np.c_[np.cos(tor) * rr, np.sin(tor) * rr, np.full(n, .012 + .185 * t)]); C.append(mix(degrade(np.full(n, t), (0, '#fff3a8'), (.22, '#ffc93c'), (.55, '#ff7a3a'), (.85, '#e2336f'), (1, '#8c1f6b')), lin('#7a1450'), (1 - gomo) * .42 * max(0, math.sin(math.pi * t)) ** .5))
    F = [[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j] for i in range(m) for j in range(n)] + [[m * n + j for j in range(n)]]; P.poe(np.concatenate(V), F, 0, np.concatenate(C), True)
    V = np.array([[math.cos(a) * r, math.sin(a) * r, z] for r, z in ((.02, .022), (.026, .006)) for a in np.arange(6) / 6 * 2 * np.pi] + [[0, 0, -.022]]); P.poe(V, [[j, 6 + j, 6 + (j + 1) % 6, (j + 1) % 6] for j in range(6)] + [[6 + j, 12, 6 + (j + 1) % 6] for j in range(6)], 1, np.ones((13, 3)), True, uv=LUZ(13))  # bico de luz
    for k in range(4):  # sépalas: arqueiam para fora e sobem na ponta
        a = k / 4 * 2 * np.pi + .35; h = np.array([math.cos(a), math.sin(a), 0]); l = np.array([-h[1], h[0], 0]); z = np.array([0, 0, 1.]); L = []
        for t, w, r, y in ((0, .008, .004, .198), (.3, .03, .05, .207), (.62, .036, .098, .188), (.86, .022, .13, .186), (1, .001, .16, .205)): c = h * r + z * y + l * .02 * t; L += [c - l * w + z * .008, c - z * .003, c + l * w + z * .008]
        L = np.array(L); F = [[i * 3 + j, i * 3 + j + 1, i * 3 + j + 4, i * 3 + j + 3] for i in range(4) for j in range(2)]; C = degrade(np.repeat([0, .3, .62, .86, 1], 3), (0, '#1c6f62'), (.6, '#35b58c'), (1, '#a5f0c0')) * np.tile([1, .65, 1], 5)[:, None]
        P.poe(L, [q[::-1] for q in F], 0, C, True)
    tubo(P, [(0, 0, .195), (.004, 0, .235), (.02, .005, .265), (.045, .008, .276)], [.011, .008, .007, .01], 0, lambda t: degrade(t, (0, '#3c6b3a'), (1, '#7a5a34')), 4)
    return P.fim('fruta_ceu', [material('M_fruta_ceu', rug=.38, dupla=True), mat_cristal()], .5, 60)

# ---------- cachoeiras ----------
def queda(nome, larg, seed, camadas, H=40.):
    """Cada camada é feita de fitas coladas no alto que se soltam e afinam embaixo. Na UV do glTF: u = 0..1, v = metros desde o lábio (cresce para baixo)."""
    rng = np.random.default_rng(seed); P = Peca()
    for (x0, x1, col, lin_, fora, alfa, solta, fim) in camadas:
        X = np.linspace(x0, x1, col + 1); X[1:-1] += rng.uniform(-.25, .25, col - 1) * (x1 - x0) / col; q = np.r_[np.linspace(0, .1, 7)[:-1], .1 + .9 * (np.arange(lin_ - 5) / (lin_ - 6)) ** 1.1]
        for i in range(col):
            cai = H * fim * rng.uniform(.88, 1.); s0 = solta * rng.uniform(.55, 1.35); fio = rng.uniform(.12, .34); esc = rng.uniform(-.12, .12); V, C, UVs = [], [], []; arco = q * (cai + 1.9)
            # sai rente à água, dobra e cai em parábola que se fecha na vertical
            k = np.maximum(arco - .75, 0); e = 1 - np.exp(-k / .8); y = np.where(k > 0, .8 * e + .5 * suave(k, 2, 26), arco - .75); z = np.where(k > 0, .05 - (k - .8 * e), .05); prof = np.maximum(-z / H, 0); ff = np.arange(len(q)) / (len(q) - 1); O = arco * 0
            for lado in (0, 1):
                x = X[i + lado] * larg / 2; c = (X[i] + X[i + 1]) / 2 * larg / 2; borda = i + lado in (0, col); g = suave(prof, s0, min(1, s0 + .5))
                xx = x + ruido(np.c_[O + x * .8 + seed, arco * .13, O], seed) * larg * .035 * suave(prof, .02, .2) + borda * np.sign(x) * larg * .05 * ruido(np.c_[arco * .35, O + i, O], seed + 3) * suave(prof, 0, .1)
                xx = xx * (1 + .08 * np.exp(-prof * 26) - .07 * suave(prof, .02, .3)); cc = c * (.93 + esc * g * .6); xx = xx * (1 - g) + (cc + (x - c) * (1 - g * (1 - fio))) * g
                yy = y + (fora + .16 * larg ** .7 * (1 - (x / (larg / 2)) ** 2) + .22 * ruido(np.c_[O + x * 1.1 + 7, arco * .1, O], seed + 5)) * suave(arco, .7, 2.6)
                a = alfa * (1 - .3 * suave(prof, .05, .6)) * (1 - suave(ff, .74, 1.)) * (1 - .5 * borda * suave(prof, .03, .15)) * (.88 + .22 * ruido(np.c_[O + i * 3.7 + lado, arco * .16, O], seed + 9)); a[0] = 0
                b = 1 - .25 * suave(prof, .03, .35) + .12 * ruido(np.c_[O + i * 2.3 + lado, arco * .25, O], seed + 8); rgb = mix(np.array([[.45, .86, .9]]), np.array([[1., 1, 1]]), np.clip(suave(arco, .3, 1.8) * b, 0, 1)); V.append(np.c_[xx, yy, z]); C.append(np.c_[rgb, np.clip(a, 0, 1)]); UVs.append(np.c_[(xx / larg + .5).clip(0, 1), 1 - arco])
            n = len(q); P.poe(np.concatenate(V), [[j, j + 1, n + j + 1, n + j] for j in range(n - 1)], 0, np.concatenate(C), True, np.concatenate(UVs))
    o = P.fim(nome, [mat_queda()]); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.002); bm.to_mesh(o.data); bm.free(); return o
#              x0    x1  fitas linhas à frente alfa solta comprimento
def queda_a(): return queda('queda_a', 3, 3, [(-1, 1, 7, 26, 0, 1, .34, 1), (-.62, .5, 4, 24, .3, .9, .16, .8), (.1, .85, 3, 22, .5, .8, .1, .62)])
def queda_b(): return queda('queda_b', 6, 14, [(-1, 1, 10, 28, 0, 1, .38, 1), (-.8, .55, 7, 24, .38, .9, .18, .82), (-.1, .9, 5, 20, .65, .8, .1, .6)])
def queda_c(): return queda('queda_c', 9, 27, [(-1, 1, 13, 28, 0, 1, .4, 1), (-.86, .7, 9, 24, .45, .9, .2, .84), (-.45, .92, 6, 19, .8, .8, .1, .6)])
def espuma_a():
    """Anel de névoa e respingo (raio ~4 m, pé em z = 0): tufos de borda transparente e uma saia baixa."""
    rng = np.random.default_rng(4); P = Peca(); n = 18; g = np.arange(n) / n * 2 * np.pi; V, C = [], []
    for r, z, a in ((1.1, .12, .0), (2., .35, .75), (3., .3, .5), (4.3, .06, 0)): rr = r * (1 + .12 * np.sin(g * 3 + r) + rng.uniform(-.06, .06, n)); V.append(np.c_[np.cos(g) * rr, np.sin(g) * rr, z * rng.uniform(.6, 1.4, n)]); C.append(np.c_[np.ones((n, 3)), a * rng.uniform(.6, 1.1, n)])
    P.poe(np.concatenate(V), [[i * n + j, (i + 1) * n + j, (i + 1) * n + (j + 1) % n, i * n + (j + 1) % n] for i in range(3) for j in range(n)], 0, np.concatenate(C), True)
    for i in range(19):
        a = i / 19 * 2 * np.pi * 2 + rng.uniform(-.2, .2); r = 1.5 if i % 2 else 2.5; s = rng.uniform(1., 1.5) * (1.15 if i % 2 else .85); c = np.array([math.cos(a) * r, math.sin(a) * r, s * (.75 if i % 2 else .5)]); d = U([math.cos(a + .5), math.sin(a + .5), .25]); u, v, _ = base(d); q = np.arange(8) / 8 * 2 * np.pi; rr = s * rng.uniform(.8, 1.15, 8)
        P.poe(np.r_[c + u * (np.cos(q) * rr)[:, None] + v * (np.sin(q) * rr * .85)[:, None], [c]], [[j, (j + 1) % 8, 8] for j in range(8)], 0, np.r_[np.tile([.86, .95, 1, 0], (8, 1)), [[1, 1, 1, .62]]], True)
    v = np.concatenate(P.v); P.v = [np.c_[v[:, :2], np.maximum(v[:, 2], .02)]]; return P.fim('espuma_a', [mat_espuma()])

# ---------- nuvens ----------
def nuvem(nome, seed, bolas, tri=1190):
    """Volume fechado: união de bolas de base achatada, refeita numa malha regular (silhueta redonda com poucos triângulos); sombra lilás embaixo pelo Col."""
    B = np.array(bolas, float); bm = bmesh.new()
    for x, y, z, r in B: g = bmesh.ops.create_icosphere(bm, subdivisions=3, radius=r); bmesh.ops.translate(bm, verts=g['verts'], vec=(x, y, z))
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free(); v = verts(me); piso = B[:, 2].mean() - B[:, 3].mean() * .45; e = B[:, 3].mean()
    v[:, 2] = np.where(v[:, 2] < piso, piso + (v[:, 2] - piso) * .3, v[:, 2]); me.vertices.foreach_set('co', v.ravel()); fino = bpy.data.objects.new('fino', me); bpy.context.collection.objects.link(fino)
    def ap(o, t, **k):
        bpy.context.view_layer.objects.active = o; m = o.modifiers.new('m', t)
        for a, b in k.items(): setattr(m, a, b)
        bpy.ops.object.modifier_apply(modifier=m.name)
    ap(fino, 'REMESH', mode='VOXEL', voxel_size=B[:, 3].max() * .07); ap(fino, 'SMOOTH', factor=.5, iterations=4); v = verts(fino.data)
    fino.data.vertices.foreach_set('co', (v + normais(fino.data) * (ruido(v / (e * .75), seed) * e * .1)[:, None]).ravel()); fino.data.update(); a, b = e * .15, e * 1.2
    for _ in range(9):  # maior detalhe que cabe no limite
        x = (a + b) / 2; o = fino.copy(); o.data = fino.data.copy(); bpy.context.collection.objects.link(o); ap(o, 'REMESH', mode='VOXEL', voxel_size=x); a, b = (x, b) if tris(o) > tri else (a, x); bpy.data.objects.remove(o)
    o = fino.copy(); o.data = fino.data.copy(); bpy.context.collection.objects.link(o); ap(o, 'REMESH', mode='VOXEL', voxel_size=b); ap(o, 'SMOOTH', factor=.5, iterations=3); ap(o, 'SHRINKWRAP', target=fino); ap(o, 'SMOOTH', factor=.5, iterations=2); bpy.data.objects.remove(fino)
    o.name = o.data.name = nome; o.data.polygons.foreach_set('use_smooth', np.ones(len(o.data.polygons), bool)); o.data.materials.append(mat_nuvem()); o.data.update()
    v, n = verts(o.data), normais(o.data); h = (v[:, 2] - v[:, 2].min()) / np.ptp(v[:, 2]); k = suave(n[:, 2] * .55 + h * .75, -.25, .75)
    d = np.sort(np.linalg.norm(v[:, None] - B[None, :, :3], axis=2) - B[None, :, 3], 1); vinco = 1 - suave(d[:, 1] - d[:, 0], 0, e * .4)  # dobra entre dois gomos
    poe_cor(o.data, mix(degrade(k, (0, '#8fa3cf'), (.35, '#b9c6e6'), (.7, '#eef2fb'), (1, '#ffffff')), lin('#93a8d8'), vinco * .5)); o.data.update(); ao(o, e * 1.6, .5, 16); uv_caixa(o, e * 2); return o
def bolas(seed, rx, ry, n, rmax, torres):
    rng = np.random.default_rng(seed); L = []
    for i in range(n):
        a = i / n * 2 * np.pi + rng.uniform(-.3, .3); q = rng.uniform(.45, 1); L.append((math.cos(a) * q * rx, math.sin(a) * q * ry, rmax * .3 * rng.uniform(-.2, .5), rmax * (1.05 - .55 * q) * rng.uniform(.75, 1.1)))
    return L + torres
def nuvem_a(): return nuvem('nuvem_a', 3, bolas(3, 13, 7, 8, 4.8, [(-3.4, -.5, 5, 5.2), (3.6, .5, 6.6, 5.), (.6, -.6, 11.4, 3.7), (-9, .6, 3.2, 3.9), (9.6, 0, 3.4, 3.9), (1.6, -5.2, 2.6, 3.7)]))
def nuvem_b(): return nuvem('nuvem_b', 9, [(-6.4, .3, .5, 2.4), (-3.2, -.4, 1.7, 3.1), (.6, .3, 3, 3.9), (4.3, -.2, 1.6, 3.1), (7.4, .2, .4, 2.3), (-.8, -3, .7, 2.7), (2.6, 2.8, .6, 2.7), (1.6, -.2, 5.8, 2.5)])
def nuvem_c(): return nuvem('nuvem_c', 17, bolas(21, 20, 5.5, 9, 3.7, [(-10, 0, 2.2, 3.6), (-4, .5, 3.9, 4.2), (3.4, 0, 2.6, 3.8), (10, .4, 2.6, 3.4), (0, -2.5, 1, 3.4), (16, 0, 1, 2.8)]))

# ---------- criaturas ----------
class Corpo:
    """Malha contínua: anéis ao longo de y; onde há asa, a lateral do anel se abre em cima/embaixo e vira a raiz da asa. Costuras fechadas por solda."""
    def __init__(s, larg, alto, baixo, eixo, asas, ys, K, cisalha=None):
        s.l, s.a, s.b, s.e, s.K, s.cis = curva(larg), curva(alto), curva(baixo), curva(eixo), K, cisalha; s.asas = asas; s.ys = ys
        for w in asas: y0, y1 = w['y']; w['LE'] = curva([(0, (s.l(y0)[0], y0, 0))] + w['le']); w['TE'] = curva([(0, (s.l(y1)[0], y1, 0))] + w['te'])
    def asa(s, w, S, C, up):
        """Ponto da asa direita em (envergadura S, corda C); up = ±1 face, 0 meio."""
        S, C = np.broadcast_arrays(np.asarray(S, float), np.asarray(C, float)); S, C = S.ravel(), C.ravel(); L, T = w['LE'](S), w['TE'](S)
        ded = np.array(w['dedos']); k = np.clip(np.searchsorted(ded, S - 1e-9), 0, len(ded) - 1); a = np.where(k > 0, ded[np.maximum(k - 1, 0)], 0); u = np.clip((S - a) / (ded[k] - a), 0, 1); rec = w['recorte'] * np.sin(np.pi * u) * np.where(k > 0, 1, .35) * (S < 1)
        p = L + (T - L) * (C * (1 - rec * suave(C, .35, 1)))[:, None]; y = w['y'][0] + (w['y'][1] - w['y'][0]) * C; r = 1 - suave(S, 0, .3); p[:, 0] += (s.l(y) - (w['LE'](0)[0][0] * (1 - C) + w['TE'](0)[0][0] * C)) * r
        p[:, 2] += s.e(y) * r + w['camber'] * np.sin(np.pi * C ** .7) * suave(S, 0, .3) * (1 - S * .7); C = C.clip(0, 1)
        dd = np.min(np.abs(S[:, None] - ded[None]), 1); nerv = np.exp(-(dd / .016) ** 2) * (1 - C) ** .6 * w['nervo'] * (S > .05)
        t = w['braco'] * (1 - .86 * S ** .8) * np.abs(np.sin(np.pi * C ** .42)) ** 1.4 * (1 - .75 * suave(C, .1, .5) * suave(S, 0, .22)) + (w['fino'] * (1 - .5 * S) + nerv) * np.abs(np.sin(np.pi * C ** .5)) ** .5
        t = np.where((C <= 0) | (C >= 1) | (S >= 1), 0, t); p[:, 2] += up * t; return p
    def anel(s, y, g, up):
        """Ponto do corpo: g 0..pi de um lado ao outro."""
        y, g = np.broadcast_arrays(np.asarray(y, float), np.asarray(g, float)); y, g = y.ravel(), g.ravel(); t = np.zeros(len(y)); pw = np.ones(len(y))
        for w in s.asas:
            c = (w['y'][0] - y) / (w['y'][0] - w['y'][1]); m = (c >= -1e-9) & (c <= 1 + 1e-9); c = c.clip(0, 1); c = np.where(c > 1 - 1e-9, 1, np.where(c < 1e-9, 0, c))
            if m.any(): t[m] = s.asa(w, np.zeros(m.sum()), c[m], 1)[:, 2] - s.asa(w, np.zeros(m.sum()), c[m], 0)[:, 2]; pw[m] += w['encaixe'] * np.abs(np.sin(np.pi * c[m])) ** .7
        h = np.where(up > 0, s.a(y), s.b(y)); sn = np.where((g < 1e-9) | (g > np.pi - 1e-9), 0, np.sin(g)); p = np.c_[-s.l(y) * np.cos(g), y, s.e(y) + up * (t + np.maximum(h - t, 0) * sn ** pw)]
        if s.cis: p[:, 1] -= s.cis(y, p[:, 2] - s.e(y))
        return p
    def malha(s):
        """-> V, F, dados por vértice: tipo (-1 corpo, i asa), y/s, g/c, lado, face"""
        V, D, F = [], [], []; n = 0; K = s.K; g = np.arange(K + 1) / K * np.pi; m = len(s.ys)
        def bloco(p, d, nl, nc):
            nonlocal n; V.append(p); D.append(d); F.extend([n + i * nc + j, n + i * nc + j + 1, n + (i + 1) * nc + j + 1, n + (i + 1) * nc + j] for i in range(nl - 1) for j in range(nc - 1)); n += len(p)
        for up in (1, -1):
            Y, G = np.repeat(s.ys, K + 1), np.tile(g, m); bloco(s.anel(Y, G, up), np.c_[np.full(len(Y), -1), Y, G, np.zeros(len(Y)), np.full(len(Y), up)], m, K + 1)
            for i, w in enumerate(s.asas):
                S, C = np.repeat(w['ss'], len(w['cc'])), np.tile(w['cc'], len(w['ss'])); p = s.asa(w, S, C, up)
                for lado in (1, -1): bloco(p * [lado, 1, 1], np.c_[np.full(len(S), i), S, C, np.full(len(S), lado), np.full(len(S), up)], len(w['ss']), len(w['cc']))
        V, D = np.concatenate(V), np.concatenate(D); _, pri, inv = np.unique(np.round(V, 4) + 0., axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); G = []; vistos = set()
        for f in F:
            q = []
            for k in inv[f]:
                if k not in q: q.append(int(k))
            if len(q) > 2 and tuple(sorted(q)) not in vistos: vistos.add(tuple(sorted(q))); G.append(q)
        V, D = V[pri], D[pri]; bm = bmesh.new(); vs = [bm.verts.new(x) for x in V]
        for q in G: bm.faces.new([vs[i] for i in q])
        bm.verts.index_update(); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); s.abertas = sum(not e.is_manifold for e in bm.edges); G = [[v.index for v in f.verts] for f in bm.faces]; bm.free(); return V, G, D

def cadeia(x, juntas, larg):
    """Pesos ao longo de uma cadeia: juntas em ordem crescente de x; devolve (n, len+1)."""
    x = np.asarray(x, float); k = np.stack([np.ones(len(x))] + [suave(x, j - l, j + l) for j, l in zip(juntas, larg)] + [np.zeros(len(x))], 1); return np.maximum(k[:, :-1] - k[:, 1:], 0)
def limita4(W):
    nomes = list(W); A = np.stack([W[k] for k in nomes], 1); A = np.where(A > .01, A, 0); o = np.argsort(-A, 1)[:, 4:]; np.put_along_axis(A, o, 0, 1); A /= A.sum(1, keepdims=True); return {k: A[:, i] for i, k in enumerate(nomes)}

def esqueleto(nome, ossos):
    """ossos: [(nome, pai, cabeça, cauda)]"""
    a = bpy.data.armatures.new(nome + '_ossos'); o = bpy.data.objects.new(nome, a); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT')
    for n, pai, h, t in ossos:
        b = a.edit_bones.new(n); b.head, b.tail = h, t
        if pai: b.parent = a.edit_bones[pai]
    bpy.ops.object.mode_set(mode='OBJECT'); return o
def clipe(o, nome, N, pose):
    """pose(fase 0..2pi) -> {osso: ((graus em x, y, z da criatura), (desloc))}. Quadros 0..N, o último igual ao primeiro."""
    from mathutils import Euler
    ac = bpy.data.actions.new(nome); o.animation_data_create(); o.animation_data.action = ac; ant = {}
    for b in o.pose.bones: b.rotation_mode = 'QUATERNION'
    for f in range(N + 1):
        P = pose(2 * math.pi * (f % N) / N)
        for b in o.pose.bones:
            r, d = P.get(b.name, ((0, 0, 0), (0, 0, 0))); R = b.bone.matrix_local.to_3x3(); q = (R.inverted() @ Euler([math.radians(x) for x in r]).to_matrix() @ R).to_quaternion()
            if b.name in ant and ant[b.name].dot(q) < 0: q.negate()
            ant[b.name] = q; b.rotation_quaternion = q; b.keyframe_insert('rotation_quaternion', frame=f)
            if b.name.endswith('_corpo'): b.location = R.inverted() @ Vector(d); b.keyframe_insert('location', frame=f)
    tr = o.animation_data.nla_tracks.new(); tr.name = nome; st = tr.strips.new(nome, 0, ac); st.name = nome; tr.mute = True; o.animation_data.action = None
    for b in o.pose.bones: b.rotation_quaternion = (1, 0, 0, 0); b.location = (0, 0, 0)
def prende(o, arm): o.parent = arm; m = o.modifiers.new('ossos', 'ARMATURE'); m.object = arm

def disco(P, c, n, d, a, b, mat, w, cor=(1, 1, 1), h=.012, lados=6):
    """Mancha de luz: escama oval em relevo sobre a pele."""
    n = U(n); d = U(d - n * np.dot(d, n)); l = np.cross(n, d); g = np.arange(lados) / lados * 2 * np.pi; V = np.r_[c - n * .004 + d * (np.cos(g) * a)[:, None] + l * (np.sin(g) * b)[:, None], [c + n * h]]
    P.poe(V, [[i, (i + 1) % lados, lados] for i in range(lados)], mat, np.tile(cor, (lados + 1, 1)) * np.r_[np.full(lados, .75), 1][:, None], True, w={k: np.full(lados + 1, float(v)) for k, v in w.items()})

def planador():
    ded = [.36, .53, .69, .84, 1.]; ss = np.r_[0, .05, .12, .2, .28, .36, .415, .475, .53, .58, .64, .69, .74, .79, .84, .89, .945, 1]; cc = np.array([0, .045, .12, .24, .4, .56, .72, .87, 1])
    d2 = [.42, .72, 1.]; s2 = np.r_[0, .09, .2, .31, .42, .52, .62, .72, .81, .91, 1]; c2 = np.array([0, .07, .2, .42, .64, .84, 1])
    fr = dict(y=(.66, -.3), le=[(.18, (.72, .9, .05)), (.36, (1.18, .98, .1)), (.55, (1.68, .72, .13)), (.75, (2.13, .2, .13)), (.9, (2.4, -.32, .1)), (1, (2.52, -.8, .06))], te=[(.18, (.6, -.42, .02)), (.36, (.98, -.62, .03)), (.53, (1.42, -.74, .05)), (.69, (1.86, -.82, .07)), (.84, (2.24, -.9, .07)), (1, (2.52, -.8, .06))], dedos=ded, ss=ss, cc=cc, recorte=.2, camber=.07, braco=.075, nervo=.016, fino=.008, encaixe=.9)
    tr = dict(y=(-.42, -1.06), le=[(.25, (.5, -.36, -.03)), (.5, (.86, -.52, -.05)), (.78, (1.18, -1., -.06)), (1, (1.32, -1.62, -.08))], te=[(.25, (.4, -1.2, -.03)), (.42, (.66, -1.42, -.04)), (.72, (1.04, -1.62, -.06)), (1, (1.32, -1.62, -.08))], dedos=d2, ss=s2, cc=c2, recorte=.24, camber=.035, braco=.045, nervo=.012, fino=.007, encaixe=.7)
    yb = [1.56, 1.545, 1.5, 1.42, 1.33, 1.22, 1.1, .98, .87, .76]; yf = list(.66 - .96 * cc); yt = list(-.42 - .64 * c2); yc = [-1.2, -1.38, -1.6, -1.85, -2.1, -2.32]; yl = [-2.46, -2.58, -2.72, -2.86, -3.0, -3.12]
    larg = [(-3.12, 0), (-2.95, .012), (-2.6, .022), (-2.3, .03), (-1.9, .045), (-1.5, .07), (-1.06, .13), (-.7, .2), (-.3, .265), (.1, .3), (.45, .27), (.72, .19), (.9, .135), (1.05, .13), (1.22, .165), (1.35, .15), (1.45, .115), (1.52, .072), (1.56, 0)]
    alto = [(-3.12, 0), (-2.98, .2), (-2.8, .42), (-2.62, .34), (-2.46, .12), (-2.3, .04), (-1.9, .045), (-1.5, .065), (-1., .11), (-.5, .16), (0, .2), (.4, .19), (.7, .145), (.92, .12), (1.1, .14), (1.24, .145), (1.37, .105), (1.46, .068), (1.525, .035), (1.56, 0)]
    bx = [(-3.12, 0), (-2.98, .12), (-2.8, .26), (-2.62, .22), (-2.46, .09), (-2.3, .038), (-1.9, .04), (-1.5, .06), (-1., .1), (-.5, .15), (0, .22), (.4, .23), (.7, .165), (.92, .11), (1.1, .105), (1.24, .1), (1.37, .08), (1.46, .056), (1.525, .032), (1.56, 0)]
    eixo = [(-3.12, .02), (-2.4, 0), (-1.5, 0), (-.5, 0), (.2, 0), (.7, .02), (.95, .07), (1.2, .1), (1.42, .06), (1.56, .03)]
    co = Corpo(larg, alto, bx, eixo, [fr, tr], np.array(yb + yf + yt + yc + yl), 10, lambda y, z: np.abs(z) * .95 * suave(-y, 2.4, 2.62)); V, F, D = co.malha(); print('  planador: arestas abertas', co.abertas)
    tipo, A, B, lado, up = D.T; corpo = tipo < 0
    juY = [-2.38, -2.02, -1.64, -1.22, .72, 1.02]; nomY = ['pl_leme', 'pl_cauda3', 'pl_cauda2', 'pl_cauda1', 'pl_corpo', 'pl_pescoco', 'pl_cabeca']
    CAD = [('f', [.0, .3, .56, .79], [.13, .1, .1, .09]), ('t', [.0, .38, .7], [.14, .12, .12])]
    def pesos(tipo, A, lado, x, y):
        """Mesma conta para corpo, asas e manchas."""
        n = len(A); W = {}; Y = cadeia(y, juY, [.1, .14, .15, .2, .12, .1])
        for i, (t, js, ls) in enumerate(CAD):
            for sd, sg in (('e', -1), ('d', 1)):
                w = co.asas[i]; c = (w['y'][0] - y) / (w['y'][0] - w['y'][1]); perto = suave(c, -.12, .1) * (1 - suave(c, .9, 1.12)); lb = np.clip(x * sg / np.maximum(co.l(y), .02), 0, 1); m = (tipo == i) & (lado == sg); S = np.where(m, A, 0); q = cadeia(S, js, ls)
                # a raiz da asa e a lateral do corpo dividem meio a meio, sem degrau
                no = np.where(m, 1 - q[:, 0], np.where(tipo < 0, .5 * suave(lb, .45, 1) * perto, 0))
                for k in range(len(js)): W[f'pl_asa{t}_{sd}{k + 1}'] = np.where(m, q[:, k + 1], no if k == 0 else 0)
                Y = Y * (1 - no)[:, None]
        for k, nm in enumerate(nomY): W[nm] = Y[:, k]
        return limita4(W)
    W = pesos(tipo, A, lado, V[:, 0], np.where(corpo, A, V[:, 1]))
    def corasa(S, C, up, i):
        """Dorso azul-petróleo, membrana violeta -> coral, nervuras escuras; por baixo, mais claro."""
        dd = np.min(np.abs(S[:, None] - np.array(co.asas[i]['dedos'])[None]), 1); q = np.clip(C * .8 + S * .28, 0, 1)
        t = degrade(q, (0, '#0f3f58'), (.2, '#14667a'), (.45, '#3b4fa0'), (.68, '#9a3f9e'), (.86, '#ef6a6a'), (1, '#ffbf6a')); b = degrade(q, (0, '#d8e4d2'), (.2, '#7fc4c0'), (.45, '#7a6cc4'), (.7, '#d85fa0'), (.88, '#ff8f6a'), (1, '#ffd58a')); c = np.where(up[:, None] > 0, t, b)
        nerv = np.exp(-(dd / .014) ** 2) * (C > .04) * (1 - suave(C, .75, 1)); c = mix(c, lin('#0c2f49'), nerv * .75 * (S > .1)); return c * (.9 + .14 * ruido(np.c_[S * 14, C * 5, S * 0 + i], 5))[:, None]
    y = A; h = np.sin(B) * up; dor = degrade(-y, (-1.56, '#f2c878'), (-1.5, '#e79a6a'), (-1.42, '#2fa6b0'), (-1.32, '#14607a'), (-.6, '#0f4460'), (.6, '#14506e'), (2., '#3b4fa0'), (2.45, '#6a45a0'), (2.8, '#c04f98'), (3.12, '#ffb070')); ven = degrade(-y, (-1.56, '#f6dc9a'), (-1.45, '#f2e4c0'), (0, '#efe6cc'), (1.2, '#a9cfc4'), (2.2, '#6a6fb8'), (2.8, '#d86a9a'), (3.12, '#ffb070'))
    C = mix(ven, dor, suave(h + .12 * ruido(np.c_[y * 4, B * 2, y * 0], 7), -.28, .12)); faixa = suave(np.sin(y * 15 + np.abs(np.cos(B)) * 2.2), .45, .9) * suave(h, .15, .5) * suave(y, -2.2, -1) * (1 - suave(y, .75, 1.)); C = mix(C, lin('#2f93a0'), faixa * .55)
    for i, w in enumerate(co.asas):
        m = tipo == i; C[m] = corasa(A[m], B[m], up[m], i); c = (w['y'][0] - y) / (w['y'][0] - w['y'][1]); k = suave(np.abs(np.cos(B)), .6, 1) * suave(c, -.1, .08) * (1 - suave(c, .92, 1.1)) * corpo; C = mix(C, corasa(y * 0, c.clip(0, 1), up, i), k)
    P = Peca(); P.poe(V, F, 0, C, True, w=W); um = lambda t, a, l, x, y: {k: v[0] for k, v in pesos(np.array([t]), np.array([a]), np.array([l]), np.array([x]), np.array([y])).items() if v[0] > 0}
    # manchas de luz nas nervuras (as duas faces) e fileira no dorso
    for i, w in enumerate(co.asas):
        for q in w['dedos'][:-1]:
            for j, c in enumerate((.3, .47, .62, .75) if i == 0 else (.38, .62)):
                for u in (1, -1):
                    if u < 0 and j % 2: continue
                    e = .004; p, ps, pc = co.asa(w, [q, q + e, q], [c, c, c + .02], u); n = U(np.cross(pc - p, ps - p)); n = n * np.sign(n[2]) * u; r = (.062 if i == 0 else .05) * (1 - .17 * j) * (1.1 - .3 * q)
                    for sd in (1, -1): k = np.array([sd, 1, 1]); disco(P, p * k, n * k, (pc - p) * k, r * 1.5, r * .8, 1, um(i, q, sd, p[0] * sd, p[1]))
    for yy, r in ((.62, .03), (.42, .042), (.2, .05), (-.04, .052), (-.28, .048), (-.52, .042), (-.76, .036), (-1., .03), (-1.26, .026), (-1.52, .022), (-1.8, .018)):
        p, q = co.anel([yy, yy - .03], [math.pi / 2] * 2, 1); n = np.cross(q - p, [-1, 0, 0]); disco(P, p, n * np.sign(n[2]), q - p, r * 1.7, r * .75, 1, um(-1, yy, 0, 0, yy), h=.014)
    for yy, g, r in ((-2.62, 1.2, .045), (-2.72, 1.32, .035)):  # leme, dos dois lados
        for u in (1, -1):
            for sd in (1, -1): gg = g if sd < 0 else math.pi - g; p, a, b = co.anel([yy, yy - .02, yy], [gg, gg, gg + .02], u); n = U(np.cross(a - p, b - p)); disco(P, p, n * np.sign(n[0] * sd), a - p, r * 1.5, r * .8, 1, {'pl_leme': 1})
    for sd in (1, -1):  # olhos
        c = np.array([.124 * sd, 1.315, .13]); n = U([sd, .35, .28]); a, b, _ = base(n); V2, C2 = [], []; g = np.arange(8) / 8 * 2 * np.pi
        for r, h, cr in ((.05, -.012, '#0a2030'), (.044, .016, '#0a2030'), (.036, .026, '#ffc23a'), (.026, .032, '#ff8a1f'), (.023, .033, '#05080c')): V2.append(c + n * h + a * (np.cos(g) * r)[:, None] + b * (np.sin(g) * r)[:, None]); C2.append(np.tile(lin(cr), (8, 1)))
        P.poe(np.concatenate(V2), [[i * 8 + j, i * 8 + (j + 1) % 8, i * 8 + 8 + (j + 1) % 8, i * 8 + 8 + j] for i in range(4) for j in range(8)] + [[32 + j for j in range(8)]], 0, np.concatenate(C2), True, w={'pl_cabeca': np.ones(40)})
    # crista em leque de lâminas com ponta acesa; duas fitas longas saindo da face
    def wcr(p): k = suave(1.12 - p[:, 1], 0, .3); return {'pl_cabeca': 1 - k, 'pl_crista': k}
    corcr = lambda t: degrade(t, (0, '#14506e'), (.35, '#5a49b0'), (.75, '#d8559a'), (1, '#ffc070'))
    for sd, L, sob in ((0, .82, .34), (1, .66, .2), (-1, .66, .2), (2, .46, .06), (-2, .46, .06)):
        t = np.linspace(0, 1, 9); L *= 1.25; p = np.c_[sd * (.035 + .1 * t ** 1.2), 1.22 - L * t, .2 - abs(sd) * .018 + sob * .8 * np.sin(t * 2.3) * (1 - .2 * t)]; tubo(P, p, .058 * (1 - .14 * abs(sd)) * np.array([.3, .62, .85, 1, .98, .82, .56, .28, .04]), 0, corcr, 4, .22, (1, 0, 0) if sd == 0 else (-.8 * np.sign(sd), 0, 1), wcr)
    for sd in (1, -1):
        t = np.linspace(0, 1, 8); p = np.c_[sd * (.1 + .34 * t ** .8 - .12 * t ** 3), 1.2 - 1.35 * t, .03 - .31 * np.sin(t * 1.75)]; bo = 'pl_fita_' + ('d' if sd > 0 else 'e')
        tubo(P, p, [.016, .02, .017, .014, .012, .02, .04, .004], 0, lambda t: degrade(t, (0, '#d9c79a'), (.3, '#3b4fa0'), (.8, '#d8559a'), (1, '#ffc070')), 4, .4, w=lambda q, b=bo: (lambda k, j: {'pl_cabeca': 1 - k, b + '1': k * (1 - j), b + '2': k * j})(suave(1.2 - q[:, 1], .02, .4), suave(1.2 - q[:, 1], .5, .95)))
        disco(P, p[6], [0, 0, 1], p[7] - p[6], .07, .024, 1, {bo + '2': 1}, h=.02)
    J = [('pl_raiz', None, (0, 0, 0), (0, .3, 0)), ('pl_corpo', 'pl_raiz', (0, -.3, 0), (0, .72, .02)), ('pl_pescoco', 'pl_corpo', (0, .72, .02), (0, 1.02, .08)), ('pl_cabeca', 'pl_pescoco', (0, 1.02, .08), (0, 1.6, .03)), ('pl_crista', 'pl_cabeca', (0, 1.08, .26), (0, .5, .5)), ('pl_cauda1', 'pl_corpo', (0, -1.22, 0), (0, -1.64, 0)), ('pl_cauda2', 'pl_cauda1', (0, -1.64, 0), (0, -2.02, 0)), ('pl_cauda3', 'pl_cauda2', (0, -2.02, 0), (0, -2.38, 0)), ('pl_leme', 'pl_cauda3', (0, -2.38, 0), (0, -3.1, 0))]
    for sd, sg in (('e', -1), ('d', 1)):
        for i, (t, js, _) in enumerate(CAD):
            pts = [co.asa(co.asas[i], [q], [.22], 0)[0] * [sg, 1, 1] for q in js + [1]]
            for k in range(len(js)): J.append((f'pl_asa{t}_{sd}{k + 1}', f'pl_asa{t}_{sd}{k}' if k else 'pl_corpo', pts[k], pts[k + 1]))
        J += [(f'pl_fita_{sd}1', 'pl_cabeca', (.1 * sg, 1.2, .03), (.3 * sg, .6, -.18)), (f'pl_fita_{sd}2', f'pl_fita_{sd}1', (.3 * sg, .6, -.18), (.33 * sg, -.15, -.28))]
    arm = esqueleto('planador', J); prende(P.fim('planador_malha', [material('M_planador', rug=.55), material('M_planador_brilho', cor=COR['cristal'], rug=.4, brilho=COR['cristal'], forca=3.)], 1.5, 75), arm); sen, cos = math.sin, math.cos; o0 = (0, 0, 0)
    def voar(f):
        f2 = f + .28 * sen(f); R = {'pl_corpo': ((3.5 * sen(f - 1.2), 0, 0), (0, .03 * sen(f), -.13 * sen(f2 - .35)))}
        for sd, sg in (('e', 1), ('d', -1)):
            for k, (a, b) in enumerate(((27, 5), (15, 1), (15, -4), (17, -5))): R[f'pl_asaf_{sd}{k + 1}'] = ((7 * cos(f2 - .5 * k) * (1 if k < 3 else .6), sg * (b + a * sen(f2 - .62 * k)), sg * -(5 * cos(f2 - .4 * k) - 1.5) * (k > 0)), o0)
            for k, (a, b) in enumerate(((17, -2), (13, 0), (14, -3))): R[f'pl_asat_{sd}{k + 1}'] = ((5 * cos(f2 - 1.1 - .5 * k), sg * (b + a * sen(f2 - 1.15 - .6 * k)), 0), o0)
            R[f'pl_fita_{sd}1'] = ((9 * sen(f - 1.6), 0, sg * -3 * sen(f - 1)), o0); R[f'pl_fita_{sd}2'] = ((14 * sen(f - 2.6), 0, 0), o0)
        for k in range(3): R[f'pl_cauda{k + 1}'] = ((5 * sen(f - 1.5 - .7 * k), 0, 0), o0)
        R['pl_leme'] = ((9 * sen(f - 3.6), 0, 0), o0); R['pl_pescoco'] = ((-3 * sen(f - 1.1), 0, 0), o0); R['pl_cabeca'] = ((-3 * sen(f - 1.3), 0, 0), o0); R['pl_crista'] = ((-6 * sen(f - 2.2), 0, 0), o0); return R
    def planar(f):
        R = {'pl_corpo': ((1.2 * sen(f), 2.6 * sen(f + .6), 0), (0, 0, .05 * sen(f)))}
        for sd, sg, q in (('e', 1, 0.), ('d', -1, .5)):
            for k, (a, b) in enumerate(((2.2, 7), (1.6, 1), (2., -4), (3., -5))): R[f'pl_asaf_{sd}{k + 1}'] = ((1.8 * sen(f + q - .5 * k), sg * (b + a * sen(f + q - .6 * k) + (0, .2, .7, 1.5)[k] * sen(4 * f - .9 * k + q)), 0), o0)
            for k, (a, b) in enumerate(((2, -3), (2, 1), (3, -3))): R[f'pl_asat_{sd}{k + 1}'] = ((2 * sen(f + 1 + q), sg * (b + a * sen(f - 1 - .6 * k + q) + .5 * k * sen(3 * f - k)), 0), o0)
            R[f'pl_fita_{sd}1'] = ((4 * sen(2 * f - 1), 0, 3 * sen(f + q)), o0); R[f'pl_fita_{sd}2'] = ((8 * sen(2 * f - 2 + q), 0, 4 * sen(f - 1)), o0)
        for k in range(3): R[f'pl_cauda{k + 1}'] = ((1.5 * sen(2 * f - .7 * k), 0, 3.4 * sen(f - .7 * k)), o0)
        R['pl_leme'] = ((2 * sen(2 * f - 2), 0, 7 * sen(f - 2.4)), o0); R['pl_cabeca'] = ((-1 * sen(f), -2 * sen(f + .6), 3 * sen(f - .4)), o0); R['pl_crista'] = ((3 * sen(2 * f), 0, 0), o0); return R
    clipe(arm, 'planador_voar', 36, voar); clipe(arm, 'planador_planar', 120, planar); return arm

def passaro():
    w = dict(y=(.06, -.06), le=[(.35, (.14, .095, .012)), (.7, (.29, .045, .012)), (1, (.41, -.075, 0))], te=[(.35, (.13, -.075, .006)), (.7, (.27, -.085, .006)), (1, (.41, -.075, 0))], dedos=[.35, .55, .75, 1.], ss=np.array([0, .16, .35, .45, .55, .65, .75, .87, 1]), cc=np.array([0, .2, .6, 1]), recorte=.14, camber=.012, braco=.012, nervo=0., fino=.003, encaixe=.6)
    ys = np.r_[.215, .165, .13, .095, .06 - .12 * w['cc'], -.11, -.17]; co = Corpo([(-.17, 0), (-.11, .02), (-.06, .036), (0, .044), (.05, .037), (.09, .028), (.13, .032), (.165, .014), (.215, 0)], [(-.17, 0), (-.11, .012), (-.06, .024), (0, .034), (.05, .032), (.09, .03), (.13, .034), (.165, .013), (.215, 0)], [(-.17, 0), (-.11, .012), (-.06, .028), (0, .042), (.05, .042), (.09, .03), (.13, .022), (.165, .009), (.215, 0)], [(-.17, .006), (0, 0), (.09, .008), (.13, .016), (.215, .004)], [w], ys, 6); V, F, D = co.malha(); print('  passaro: arestas abertas', co.abertas)
    tipo, A, B, lado, up = D.T; asa = tipo == 0; W = {'ps_corpo': np.ones(len(V))}
    for sd, sg in (('e', -1), ('d', 1)):
        m = asa & (lado == sg); q = cadeia(np.where(m, A, 0), [.0, .4], [.12, .12]); lb = np.where(~asa, .5 * suave(V[:, 0] * sg / np.maximum(co.l(A), .005), .5, 1) * (np.abs(A) < .062), 0)
        W[f'ps_asa_{sd}1'] = np.where(m, q[:, 1], lb); W[f'ps_asa_{sd}2'] = np.where(m, q[:, 2], 0); W['ps_corpo'] = W['ps_corpo'] - W[f'ps_asa_{sd}1'] - W[f'ps_asa_{sd}2']
    k = np.where(asa, 0, suave(-A, .07, .14)); W['ps_cauda'] = W['ps_corpo'] * k; W['ps_corpo'] = W['ps_corpo'] * (1 - k)
    ca = degrade(np.clip(A * .85 + B * .3, 0, 1), (0, '#e2f4ee'), (.28, '#7fd6d4'), (.52, '#1f8fb8'), (.74, '#1d3c90'), (1, '#141d52')); ca = np.where((up > 0)[:, None], ca, mix(ca, lin('#ffffff'), np.full(len(A), .45))); h = np.sin(B) * up
    cb = mix(lin('#fff6e6'), degrade(-A, (-.215, '#ff8a3a'), (-.168, '#ff8a3a'), (-.16, '#ff5f6a'), (-.12, '#2aa7bd'), (0, '#8fd8d6'), (.17, '#24489a')), suave(h, -.3, .25)); P = Peca(); P.poe(V, F, 0, np.where(asa[:, None], ca, cb), True, w=limita4(W))
    for sd in (1, -1):  # cauda em duas fitas e olho
        t = np.linspace(0, 1, 5); p = np.c_[sd * (.008 + .055 * t ** 1.3), -.13 - .25 * t, .004 + .012 * np.sin(t * 3)]; tubo(P, p, [.012, .016, .012, .011, .002], 0, lambda t: degrade(t, (0, '#24489a'), (.6, '#2f9fc0'), (1, '#8ff0e8')), 4, .22, w=lambda q: {'ps_cauda': np.ones(len(q))})
        disco(P, np.array([.0275 * sd, .14, .03]), np.array([sd, .3, .35]), np.array([0, 1., 0]), .009, .009, 0, {'ps_corpo': 1}, lin('#0a0f18'), .005)
    t = np.linspace(0, 1, 4); tubo(P, np.c_[t * 0, .135 - .085 * t, .046 + .03 * np.sin(t * 2)], [.004, .009, .007, .001], 0, lambda t: degrade(t, (0, '#ff5f6a'), (1, '#ffc070')), 4, .3, (1, 0, 0), w=lambda q: {'ps_corpo': np.ones(len(q))})
    J = [('ps_raiz', None, (0, 0, 0), (0, .05, 0)), ('ps_corpo', 'ps_raiz', (0, -.06, 0), (0, .12, 0)), ('ps_cauda', 'ps_corpo', (0, -.1, 0), (0, -.3, 0))]
    for sd, sg in (('e', -1), ('d', 1)):
        a = [co.asa(w, [q], [.3], 0)[0] * [sg, 1, 1] for q in (0, .4, 1)]; J += [(f'ps_asa_{sd}1', 'ps_corpo', a[0], a[1]), (f'ps_asa_{sd}2', f'ps_asa_{sd}1', a[1], a[2])]
    arm = esqueleto('passaro', J); prende(P.fim('passaro_malha', [material('M_passaro', rug=.7)], .5, 75), arm); sen, cos = math.sin, math.cos; o0 = (0, 0, 0)
    def voar(f):
        f2 = f + .3 * sen(f); R = {'ps_corpo': ((4 * sen(f - 1), 0, 0), (0, 0, -.018 * sen(f2 - .3))), 'ps_cauda': ((8 * sen(f - 2), 0, 0), o0)}
        for sd, sg in (('e', 1), ('d', -1)): R[f'ps_asa_{sd}1'] = ((10 * cos(f2), sg * (10 + 40 * sen(f2)), 0), o0); R[f'ps_asa_{sd}2'] = ((8 * cos(f2 - .7), sg * (-8 + 30 * sen(f2 - .85)), sg * -(12 * cos(f2 - .3) - 4)), o0)
        return R
    clipe(arm, 'passaro_voar', 14, voar); return arm

PECAS = [cristal_a, cristal_b, cristal_c, cristal_chao, cristal_gigante, minerio_ceu, fruta_ceu, planador, passaro, queda_a, queda_b, queda_c, espuma_a, nuvem_a, nuvem_b, nuvem_c]; NOMES = [f.__name__ for f in PECAS]
LIM = dict(cristal_g=2500, cristal=1500, minerio=1500, fruta=400, planador=6000, passaro=500, queda=1500, espuma=300, nuvem=1200)

# ---------- fotos ----------
def boneco(p):
    """Pessoa de 1,8 m para dar escala."""
    P = Peca(); tubo(P, [(p[0], p[1], p[2] + z) for z in (0, .5, 1, 1.45, 1.55, 1.8)], [.12, .16, .2, .22, .1, .13], 0, lambda t: np.tile([.8, .35, .1], (len(t), 1)), 8, cima=(0, 1, 0)); return P.fim('boneco', [material('M_boneco')])
def quadro(o, clip, f):
    for t in o.animation_data.nla_tracks: t.mute = t.name != clip
    bpy.context.scene.frame_set(int(f))
def montagem(nome, fs, col, w=480):
    from PIL import Image
    im = [Image.open(os.path.join(SAIDA, 'fotos', f + '.png')).convert('RGB') for f in fs]; H = int(im[0].height * w / im[0].width); S = Image.new('RGB', (w * col, H * math.ceil(len(im) / col)))
    for k, i in enumerate(im): S.paste(i.resize((w, H)), (k % col * w, k // col * H))
    S.save(os.path.join(SAIDA, 'fotos', nome + '.png'))
LG, LQ, LN = ((14, -20, -16), (0, 0, -1)), ((30, 64, -12), (0, 1, -20)), ((70, -150, -25), (0, 0, 0))
VISTA = {  # (de, para): de perto primeiro, depois à distância de jogo
    'cristal_a': [((5.4, -7.4, -4.8), (0, 0, -1.9)), LG], 'cristal_b': [((3, -4.6, -2.8), (0, 0, -.9)), LG], 'cristal_c': [((1.9, -2.9, -1.6), (0, 0, -.62)), LG], 'cristal_chao': [((2.3, -3.6, 1.8), (0, 0, .8)), ((6, -9, 1.7), (0, 0, .8))], 'cristal_gigante': [((7.6, -11.4, 3), (0, 0, 2.8)), ((14, -22, 1.7), (0, 0, 2.5))],
    'minerio_ceu': [((.24, -.46, .34), (0, 0, .1)), ((4, -9, 1.7), (0, 0, .1))], 'fruta_ceu': [((.22, -.55, .3), (0, 0, .14)), ((4, -9, 1.7), (0, 0, .1))],
    'queda_a': [((3, 8, 2.5), (0, 1, -1.5)), LQ], 'queda_b': [((5, 11, 3), (0, 1, -2)), LQ], 'queda_c': [((6, 14, 3), (0, 1, -2.5)), LQ], 'espuma_a': [((5, -9, 2.4), (0, 0, .8)), ((16, -28, 5), (0, 0, 2))],
    'nuvem_a': [((18, -44, 4), (0, 0, 3)), LN], 'nuvem_b': [((12, -30, 3), (0, 0, 2)), LN], 'nuvem_c': [((20, -58, -6), (0, 0, 1)), LN],
    'planador': [((3.4, 4.6, 2.), (0, -.3, 0)), ((-3, 2.6, -3.4), (0, -.5, 0)), ((.75, 2.6, .55), (0, 1.05, .12)), ((-14, 20, -9), (0, 0, 0)), ((0, -.6, 9.5), (0, -.65, 0))], 'passaro': [((.5, .72, .35), (0, -.04, 0)), ((-.45, .5, -.5), (0, -.05, 0)), ((3, 8, -3), (0, 0, 0))]}
def fotos(n, o):
    L = []
    if n in ('cristal_chao', 'cristal_gigante'): boneco((1.9, .6, 0) if n == 'cristal_chao' else (3.4, -.6, 0))
    if n.startswith('queda'): 
        x = {'a': 1.5, 'b': 3, 'c': 4.5}[n[-1]]; boneco((x + .8, 1.4, 0)); w = malha('parede', [(-40, 1, -60), (40, 1, -60), (40, 1, -.1), (-40, 1, -.1), (40, 9, -.1), (-40, 9, -.1)], [(0, 1, 2, 3), (3, 2, 4, 5)], [M('rocha')], cor=np.ones((6, 3))); uv_caixa(w, 9)
    if n in ('fruta_ceu', 'minerio_ceu', 'cristal_chao', 'cristal_gigante', 'espuma_a'):
        g = malha('chao', [(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [(0, 1, 2, 3)], [M('grama')], cor=np.ones((4, 3))); uv_caixa(g, 5)
        if n == 'fruta_ceu': o.location.z = .03
    if n == 'espuma_a': q = queda_b(); q.location = (0, -1, 37)
    if n == 'planador': quadro(o, 'planador_planar', 0)
    if n == 'passaro': quadro(o, 'passaro_voar', 3)
    s = 1
    if n in ('planador', 'passaro') or n.startswith('queda'): s = -1; o.rotation_euler.z = math.pi  # vira a peça para o sol das fotos
    for i, (d, p) in enumerate(VISTA[n]): d, p = (d[0] * s, d[1] * s, d[2]), (p[0] * s, p[1] * s, p[2]); foto(f'vida_{n}_{i}', d, p, 800, 450, 20); L.append(f'vida_{n}_{i}')
    montagem(f'vida_{n}', L, 2, 800)
    for c, N in (('planador_voar', 36), ('planador_planar', 120)) if n == 'planador' else (('passaro_voar', 14),) if n == 'passaro' else ():
        L = []; e = 1 if n == 'planador' else .16
        for k in range(6): quadro(o, c, round(N * k / 6)); foto(f'vida_{c}_{k}', (-3.6 * e, -7.2 * e, 1.6 * e), (0, .3 * e, 0), 480, 300, 10); L.append(f'vida_{c}_{k}')
        montagem(f'vida_{c}', L, 3, 480)

LISOS = dict(M_cristal=COR['cristal'], M_planador_brilho=COR['cristal'])
def conserta(arq):
    """O exportador perde duas coisas dos materiais de `material()`: a cor lisa (vira 0,8) e, com alfa do Col, grava um COLOR_0 branco e a cor certa em COLOR_1."""
    b = open(arq, 'rb').read(); n = int.from_bytes(b[12:16], 'little'); js = json.loads(b[20:20 + n])
    for m in js['meshes']:
        for p in m['primitives']:
            a = p['attributes']
            if 'COLOR_1' in a: a['COLOR_0'] = a.pop('COLOR_1')
    for m in js['materials']:
        if m['name'].startswith('M_'): m.setdefault('pbrMetallicRoughness', {})['baseColorFactor'] = [*map(float, lin(LISOS.get(m['name'], '#ffffff'))), 1.]
    t = json.dumps(js, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4); r = b[20 + n:]; open(arq, 'wb').write(b[:8] + (20 + len(t) + len(r)).to_bytes(4, 'little') + len(t).to_bytes(4, 'little') + b'JSON' + t + r); return arq
def confere():
    """Reabre o GLB num Blender limpo e confere nomes, limites, pesos, clipes e laço."""
    arq = os.path.join(SAIDA, 'vida.glb'); bpy.ops.wm.read_factory_settings(use_empty=True); bpy.context.scene.render.fps = 24; bpy.ops.import_scene.gltf(filepath=arq); ruim = []; raiz = {o.name for o in bpy.data.objects if not o.parent and not o.name.startswith('Icosphere')}
    if raiz != set(NOMES): ruim.append(f'raízes diferentes: {raiz ^ set(NOMES)}')
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name not in NOMES + ['planador_malha', 'passaro_malha']: continue
        n = tris(o); lim = next(v for k, v in LIM.items() if o.name.startswith(k)); v = np.array([o.matrix_world @ x.co for x in o.data.vertices]); mx = max((len([g for g in x.groups if g.weight > 0]) for x in o.data.vertices), default=0); soma = [sum(g.weight for g in x.groups) for x in o.data.vertices] if o.vertex_groups else [1]
        print(f'  {o.name:15s} {n:5d}/{lim} tri  tam {np.round(np.ptp(v, 0), 2)} min {np.round(v.min(0), 2)} {[m.name for m in o.data.materials]} cor {len(o.data.color_attributes)} uv {len(o.data.uv_layers)} ossos/vértice {mx}')
        if n > lim: ruim.append(f'{o.name} passou do limite')
        if mx > 4 or abs(min(soma) - 1) > .01: ruim.append(f'{o.name} pesos {mx} {min(soma)}')
        if not o.data.uv_layers or not o.data.color_attributes or not np.isfinite(v).all(): ruim.append(f'{o.name} sem UV/Col ou NaN')
    b = open(arq, 'rb').read(); js = json.loads(b[20:20 + int.from_bytes(b[12:16], 'little')])
    for m in js['materials']: print('  material', m['name'], m.get('alphaMode', 'OPAQUE'), 'dupla' if m.get('doubleSided') else '', m.get('emissiveFactor'))
    for a in js['animations']:
        nos = {js['nodes'][c['target']['node']]['name'][:3] for c in a['channels']}; print('  clipe', a['name'], round(max(js['accessors'][s['input']]['max'][0] for s in a['samplers']), 3), 's', nos)
        if nos != {'pl_' if a['name'].startswith('planador') else 'ps_'}: ruim.append('clipe misturado ' + a['name'])
    if sorted(a['name'] for a in js['animations']) != ['passaro_voar', 'planador_planar', 'planador_voar']: ruim.append('clipes: ' + str([a['name'] for a in js['animations']]))
    for a in bpy.data.actions:
        e = max(abs(c.evaluate(c.range()[0]) - c.evaluate(c.range()[1])) for l in a.layers for s in l.strips for g in s.channelbags for c in g.fcurves); print('  laço', a.name, 'maior diferença', round(e, 6), 'quadros', a.frame_range[:])
        if e > 1e-3: ruim.append('laço ' + a.name)
    print('CONFERE:', 'ok' if not ruim else ruim); return not ruim
def inicio(): limpa(); bpy.context.scene.render.fps = 24
if not os.path.exists(os.path.join(TEX, 'queda.png')) or __name__ == '__main__': tex_queda(); tex_cristal()

if __name__ == '__main__':
    T = time.time(); arg = sys.argv[1] if len(sys.argv) > 1 else ''
    if arg == 'folha': montagem('vida_folha', [f'vida_{n}_0' for n in NOMES] + ['vida_planador_1', 'vida_planador_4', 'vida_queda_c_1', 'vida_cristal_a_1'], 4, 480)
    elif arg:
        for f in PECAS:
            if f.__name__.startswith(arg): inicio(); o = f(); print(f.__name__, [tris(x) for x in [o, *o.children] if x.type == 'MESH'], round(time.time() - T, 1), 's'); fotos(f.__name__, o)
    else: inicio(); os_ = [f() for f in PECAS]; print('feito em', round(time.time() - T, 1), 's'); conserta(exporta('vida', os_)); sys.exit(0 if confere() else 1)
    print(round(time.time() - T, 1), 's')
