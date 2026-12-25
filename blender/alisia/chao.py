"""Chão de Alísia e morros ocos. Uso: chao.py [chao|morro_a|morro_b|morro_c] (cada um vira um .blend em ALISIA_OUT)."""
import sys, time
from mapa import *
from agua import agua_mat, malha_agua
from skimage.measure import marching_cubes

def poe_peso(o, w):
    """Segundo UV `Peso`: (areia, rocha) por vértice; o shader mistura os três materiais do chão com isto."""
    me = o.data; li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); me.uv_layers.new(name='Peso').data.foreach_set('uv', w[li].astype(np.float32).ravel()); me.uv_layers.active = me.uv_layers[0]
def chao():
    n = 500; a = np.linspace(-LADO / 2, LADO / 2, n + 1); X, Y = np.meshgrid(a, a); p = np.c_[X.ravel(), Y.ravel()]; h = altura(p)
    # nas bocas das cavernas o chão acompanha a descida e mergulha por baixo do piso delas (sem degrau)
    for nome, m in MORROS.items():
        bo = borda_morro(m, p); L = np.nonzero(bo < 1.04)[0]; pl = p[L] - np.array(m['c'][:2], float); alvo = np.full(len(L), 9e9)
        for g in GAL[nome]:
            g = curva(np.array(g, float), 5)
            for u, w in zip(g[:-1], g[1:]):
                d = w[:2] - u[:2]; t = np.clip(((pl - u[:2]) @ d) / (d @ d + 1e-9), 0, 1); r = u[3] + (w[3] - u[3]) * t; e = np.linalg.norm(pl - u[:2] - t[:, None] * d, axis=1); pi = m['n'] + u[2] + (w[2] - u[2]) * t
                alvo = np.where((e < r + 2.5) & (pi < h[L] + 1.5), np.minimum(alvo, pi), alvo)
        h[L] = np.where(alvo < 9e8, np.minimum(h[L], alvo - .5 * (1 - suave(bo[L], .9, 1.0))), h[L])
    i = np.arange(n * (n + 1)).reshape(n, n + 1)[:, :-1].ravel(); F = np.c_[i, i + 1, i + n + 2, i + n + 1]
    # some por dentro dos morros (lá o chão é o da caverna)
    ins = np.zeros(len(p), bool)
    for m in MORROS.values(): ins |= borda_morro(m, p) < .84
    F = F[~ins[F].all(1)]; F = np.concatenate([F[:, [0, 1, 2]], F[:, [0, 2, 3]]])
    o = malha('chao', np.c_[p, h], F, [M('grama'), M('rocha')]); bpy.context.view_layer.objects.active = o
    d = o.modifiers.new('d', 'DECIMATE'); d.ratio = .4
    v = verts(o.data); q, nq, wq = rio_em(v[:, :2]); mg = np.abs(q - wq) < 7
    for x, y, R, z, f in LAGOS: mg |= np.abs(np.linalg.norm(v[:, :2] - (x, y), axis=1) - R * 1.05) < 8
    vg = o.vertex_groups.new(name='longe'); vg.add(np.nonzero(~mg)[0].tolist(), 1., 'REPLACE'); vg.add(np.nonzero(mg)[0].tolist(), .15, 'REPLACE'); d.vertex_group = 'longe'
    bpy.ops.object.modifier_apply(modifier='d'); me = o.data
    v, no = verts(me), normais(me); d, nv, w = rio_em(v[:, :2]); q = v / 38
    k = .82 + .2 * fbm(q, 90, 3) + .16 * fbm(v / 11, 92, 3); c = k[:, None] * np.array([1., 1., .93]); seco = suave(fbm(v / 70, 91, 2), .1, .5)[:, None] * .35; c = c * (1 - seco) + c * np.array([1.0, .86, .55]) * seco
    esc = suave(-no[:, 2], -.84, -.68)[:, None]; c = c * (1 - esc) + np.array([.74, .7, .62]) * esc
    lam = suave(-(v[:, 2] - nv), -.9, .3) * (d < w * 1.4)
    for x, y, R, z, f in LAGOS: lam = np.maximum(lam, suave(-(v[:, 2] - z), -.7, .3) * (np.linalg.norm(v[:, :2] - (x, y), axis=1) < R * 1.35))
    # praia: peso linear na altura sobre a água (sem dentes de triângulo); .5 = 40 cm acima
    pra = np.clip(.5 - (v[:, 2] - nv - .4) / 3, 0, 1) * (1 - suave(d, w * 1.0, w * 1.5))
    for x, y, R, z, f in LAGOS: pra = np.maximum(pra, np.clip(.5 - (v[:, 2] - z - .4) / 3, 0, 1) * (1 - suave(np.linalg.norm(v[:, :2] - (x, y), axis=1), R * 1.08, R * 1.24)))
    lam = lam[:, None]; c = c * (1 - lam) + np.array([1., .98, .93]) * lam; poe_cor(me, c)
    bm_ = np.min([borda_morro(m, v[:, :2]) for m in MORROS.values()], 0); peso = np.c_[pra, np.maximum(esc[:, 0], suave(-bm_, -1.1, -.98))]; peso[:, 0] *= 1 - suave(-bm_, -1.1, -.98)
    fn = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', fn); fz = fn.reshape(-1, 3)[:, 2]; fv = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', fv); fv = fv.reshape(-1, 3)
    mi = np.where(peso[fv, 0].mean(1) > .5, 2, np.where((fz < .76) | (peso[fv, 1].mean(1) > .5), 1, 0)).astype(np.int32); me.polygons.foreach_set('material_index', mi); uv_caixa(o, 8)
    # ladrilhos (o jogo só desenha os que aparecem)
    T = 5; ce = v[fv].mean(1); t = np.clip(((ce[:, :2] + LADO / 2) / LADO * T).astype(int), 0, T - 1); t = t[:, 1] * T + t[:, 0]; col = np.clip(c, 0, 1)
    for j in range(T * T):
        s = t == j; u, inv = np.unique(fv[s], return_inverse=True); b = malha(f'chao_{j:02d}', v[u], inv.reshape(-1, 3), [M('grama'), M('rocha'), M('areia')], mi[s], cor=col[u]); b.data.normals_split_custom_set_from_vertices([tuple(x) for x in no[u]]); uv_caixa(b, 8); poe_peso(b, peso[u])
    print('chao', tris(o)); bpy.data.objects.remove(o)
    # horizonte: anel de montanhas
    ns, nr = 260, 52; th = np.arange(ns) / ns * 2 * np.pi; R = 640 * (3600 / 640) ** (np.arange(nr) / (nr - 1)); P = np.concatenate([np.c_[np.cos(th) * r, np.sin(th) * r] for r in R]); z = altura(P)
    # fecha a emenda com o quadrado do chão
    ang = np.maximum(np.abs(np.cos(th)), np.abs(np.sin(th))); P[:ns] = np.c_[np.cos(th), np.sin(th)] * (LADO / 2 - 3) / ang[:, None]; z[:ns] = altura(P[:ns]) - 1.2; P[ns:2 * ns] = np.where((np.linalg.norm(P[ns:2 * ns], axis=1) < (LADO / 2 + 25) / ang)[:, None], np.c_[np.cos(th), np.sin(th)] * (LADO / 2 + 25) / ang[:, None], P[ns:2 * ns]); z[ns:2 * ns] = altura(P[ns:2 * ns])
    i = np.arange(ns); F = np.concatenate([np.c_[k * ns + i, (k + 1) * ns + i, (k + 1) * ns + (i + 1) % ns, k * ns + (i + 1) % ns] for k in range(nr - 1)]); P3 = np.c_[P, z]; o = malha('horizonte', P3, F, [M('grama'), M('rocha')]); no = normais(o.data)
    if no[:, 2].mean() < 0: o.data.flip_normals(); no = normais(o.data)
    fn = np.empty(len(o.data.polygons) * 3); o.data.polygons.foreach_get('normal', fn); o.data.polygons.foreach_set('material_index', (fn.reshape(-1, 3)[:, 2] < .8).astype(np.int32)); r = suave(np.linalg.norm(P, axis=1), 600, 3400)[:, None]; poe_cor(o.data, (.78 + .25 * fbm(P3 / 120, 95, 3))[:, None] * (1 - r) + np.array([.5, .74, .95]) * r); uv_caixa(o, 46); poe_peso(o, np.c_[r[:, 0] * 0, suave(-no[:, 2], -.86, -.72)])
    # água: superfície única, com espuma onde as cachoeiras batem
    import plano; I, _ = plano.monta(); malha_agua([(*(p + d * 2.2)[:2], w) for i, p, d, w in plano.quedas(I) if i[0] != 'F'])

# cavernas: lista de galerias; ponto = (x, y relativos ao centro do morro, piso relativo ao nível, raio)
GAL = {
    'morro_a': [[(-78, -6, 0, 4.4), (-52, -4, .1, 4.4), (-34, 6, -1.5, 5), (-14, 8, -4, 11), (6, 0, -4.5, 12), (26, -8, -2.5, 5.5), (44, -10, 0, 4.6), (52, -12, .1, 4.4), (78, -18, 0, 4.4)], [(0, 6, -4.5, 6), (8, 22, -7, 4), (4, 30, -8, 7)]],
    'morro_b': [[(6, 80, 0, 4.8), (5, 50, .1, 4.8), (12, 36, -2, 4.6), (4, 18, -6, 7), (-4, 0, -9, 19), (-6, -8, -9, 17)], [(-6, -6, -9, 8), (-26, -14, -5.5, 4.6), (-42, -12, -1.5, 4.4), (-55, -12, .1, 4.4), (-84, -14, 0, 4.4)], [(4, -2, -9, 6), (26, -12, -6, 4), (36, -16, -5, 8)]],
    'morro_c': [[(-4, -72, 0, 5.2), (-3, -42, .1, 5.2), (0, -28, -1, 6), (4, -8, -2.5, 10), (8, 8, -3.5, 12), (18, 14, -3, 7)], [(8, 6, -3.5, 5), (-12, 18, 1, 3.8), (-24, 12, 6, 3.8), (-24, -4, 11, 3.8), (-14, -16, 15.5, 4), (-16, -34, 18, 4.2), (-20, -60, 18.5, 4.2)]],
}
POCO = {'morro_a': (6, 0, 4.), 'morro_b': (-5, -3, 6.), 'morro_c': None}  # abertura de luz no teto

def morro(nome):
    m = MORROS[nome]; c = np.array(m['c']); rx, ry = m['r']; H = m['h']; st = 1.; s = m['s']
    ax = [np.arange(-rx * 1.35, rx * 1.35, st), np.arange(-ry * 1.35, ry * 1.35, st), np.arange(-26, H * 1.25, st)]; G = np.meshgrid(*ax, indexing='ij'); P = np.stack([g.ravel() for g in G], -1); sh = G[0].shape
    rr = borda_morro(m, P[:, :2] + c); q = np.c_[P[:, :2], np.zeros(len(P))]
    bs = np.min([rx, ry]); f = np.full(len(P), 9e9); on = fbm(q / 26, s + 5, 3)
    # torres de rocha juntas, cada uma com sua altura e seu platô (nada de andares iguais)
    rg = np.random.default_rng(s); T = [(0, 0, 1., .5)] + [(math.cos(a) * d * rx, math.sin(a) * d * ry, r, h) for a, d, r, h in zip(rg.uniform(0, 6.283, 7), rg.uniform(.05, .42, 7), rg.uniform(.3, .56, 7), rg.uniform(.62, 1.02, 7))]
    for k, (tx, ty, r, h) in enumerate(T):
        d = np.hypot((P[:, 0] - tx) / rx, (P[:, 1] - ty) / ry) / (1 + .22 * ruido(np.c_[(P[:, :2] - (tx, ty)) / 24, q[:, 2]], s + 60 + k)) if k else rr
        tp = H * h * (1 + .12 * on) + 1.1 * ruido(q / 7, s + 6); f = np.minimum(f, np.maximum(P[:, 2] - tp, (d - r + .1 * r * suave(P[:, 2], 2, H * h)) * bs * .9))
    f = np.maximum(f, -22 - P[:, 2])
    z = np.array([1, 1, .45]); perto = np.abs(f) < 9; b1, f1 = blocos(P[perto] * z / 11, s + 20); b2, f2 = blocos(P[perto] * z / 4.2, s + 30); f[perto] -= b1 * 2.6 + b2 * 1. - f1 * 1.2 - f2 * .4
    oco = np.full(len(P), 9e9)
    for g in GAL[nome]:
        g = np.array(g, float); g = curva(g, 5)
        for a, b in zip(g[:-1], g[1:]):
            d = b[:3] - a[:3]; t = np.clip(((P[:, :2] - a[:2]) @ d[:2]) / (d[:2] @ d[:2] + 1e-9), 0, 1); piso = a[2] + d[2] * t; r = a[3] + (b[3] - a[3]) * t; e = P[:, :2] - a[:2] - t[:, None] * d[:2]
            alt = np.where(P[:, 2] - piso - r * .25 > 0, .95, 1.6); D = np.sqrt((e ** 2).sum(1) + ((P[:, 2] - piso - r * .25) * alt) ** 2) - r; oco = np.minimum(oco, np.maximum(D, piso - P[:, 2]))
    if POCO[nome]: x, y, r = POCO[nome]; oco = np.minimum(oco, np.maximum(np.hypot(P[:, 0] - x + 2 * ruido(P / 8, s + 9), P[:, 1] - y) - r * (1 + .25 * ruido(P / 5, s + 8)), -P[:, 2] + 3))
    v0 = np.abs(oco) < 5; b1, _ = blocos(P[v0] * np.array([1, 1, .7]) / 4.5, s + 40); teto = suave(P[v0, 2] - gpiso(nome, P[v0, :2]), .8, 3); oco[v0] += (b1 * .9 + .5 * ruido(P[v0] / 2.6, s + 41)) * teto + .12 * ruido(P[v0] / 2.2, s + 42)
    f = np.maximum(f, -oco); v, F, _, _ = marching_cubes(f.reshape(sh), 0, spacing=(st,) * 3); v += [a[0] for a in ax]
    o = malha(nome, v, F[:, ::-1], [M('rocha'), M('grama')]); bpy.context.view_layer.objects.active = o
    import bmesh; bm = bmesh.new(); bm.from_mesh(o.data)
    # joga fora ilhotas soltas
    vis, grupos = set(), []
    for x in bm.verts:
        if x.index in vis: continue
        pil, gr = [x], []; vis.add(x.index)
        while pil:
            y = pil.pop(); gr.append(y)
            for e in y.link_edges:
                w = e.other_vert(y)
                if w.index not in vis: vis.add(w.index); pil.append(w)
        grupos.append(gr)
    grupos.sort(key=len); [bmesh.ops.delete(bm, geom=g, context='VERTS') for g in grupos[:-1]]
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free(); print(nome, 'bruto', tris(o), 'soltos', len(grupos) - 1)
    d = o.modifiers.new('s', 'SMOOTH'); d.factor = .35; d.iterations = 2; bpy.ops.object.modifier_apply(modifier='s'); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, 52000 / tris(o)); bpy.ops.object.modifier_apply(modifier='d')
    me = o.data; me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); me.set_sharp_from_angle(angle=math.radians(32)); v, no = verts(me), normais(me)
    bvh = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); cob = np.array([bvh.ray_cast(Vector(a + n * .1 + np.array([0, 0, .1])), Vector((0, 0, 1)))[0] is not None for a, n in zip(v, no)]); dentro = cob & (borda_morro(m, v[:, :2] + c) < .97)
    for g in GAL[nome]:   # piso e paredes das galerias são rocha, também na boca (sem retalho de grama)
        g = curva(np.array(g, float), 5)
        for u, w in zip(g[:-1], g[1:]):
            d = w[:2] - u[:2]; t = np.clip(((v[:, :2] - u[:2]) @ d) / (d @ d + 1e-9), 0, 1); r = u[3] + (w[3] - u[3]) * t; pi = u[2] + (w[2] - u[2]) * t
            dentro |= (np.linalg.norm(v[:, :2] - u[:2] - t[:, None] * d, axis=1) < r + 1.2) & (v[:, 2] < pi + r * 1.1) & (v[:, 2] > pi - 1.5) & (borda_morro(m, v[:, :2] + c) < 1.02)
    k = np.clip(.8 + .34 * fbm(v / 19, s + 50, 3) + .08 * np.sin(v[:, 2] / 1.9 + 3 * ruido(v / 15, s + 51)), .4, 1)[:, None]; cor = k * np.array([1, .97, .93]); D = dentro[:, None]; cor = np.where(D, k * np.array([.62, .74, .86]), cor)
    mus = (suave(no[:, 2] + .25 * fbm(v / 5, s + 52, 2), .45, .85) * ~dentro)[:, None]; cor = cor * (1 - mus) + (k + .12) * np.array([.96, 1., .88]) * mus
    fn = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', fn); fz = fn.reshape(-1, 3)[:, 2]; fv = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', fv); fv = fv.reshape(-1, 3); me.polygons.foreach_set('material_index', ((fz > .74) & ~dentro[fv].any(1)).astype(np.int32))
    poe_cor(me, cor); uv_caixa(o, 10); ao(o, 9, .72, 14); poe_peso(o, np.c_[mus * 0, 1 - mus]); o.location = (*c, m['n']); return o

def gpiso(nome, p):
    b = np.full(len(p), 9e9); z = np.zeros(len(p))
    for g in GAL[nome]:
        g = curva(np.array(g, float), 5); d, t = dist_linha(p, g[:, :2]); se = np.linalg.norm(np.diff(g[:, :2], axis=0), axis=1); ac = np.r_[0, np.cumsum(se)] / se.sum(); m = d < b; b = np.where(m, d, b); z = np.where(m, np.interp(t, ac, g[:, 2]), z)
    return z

def fotos(q):
    bpy.ops.wm.open_mainfile(filepath=f'{SAIDA}/{q}.blend')
    if q == 'chao': foto('chao1', (-150, -420, 160), (30, 0, 0), am=12, lente=24); foto('chao2', (60, 20, 11), (20, 200, 22), am=12, lente=24); return
    m = MORROS[q]; c = Vector((*m['c'], m['n'])); g = curva(np.array(GAL[q][0], float), 5); foto(q + '_f', c + Vector((g[0][0] * 1.9, g[0][1] * 1.9 - 30, 34)), c + Vector((0, 0, 14)), am=10, lente=28, w=800, h=450)
    l = bpy.data.lights.new('l', 'POINT'); l.energy = 6000; l.shadow_soft_size = 1; l.color = (.5, .95, 1); lo = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(lo); k = len(g) // 2; lo.location = c + Vector(g[k][:3]) + Vector((0, 0, 4)); a = g[max(0, k - 5)]
    foto(q + '_d', c + Vector(a[:3]) + Vector((0, 0, 1.8)), c + Vector(g[k][:3]) + Vector((0, 0, 3)), am=16, lente=20, w=800, h=450)

if __name__ == '__main__':
    T = time.time(); q = sys.argv[1]
    if len(sys.argv) > 2: fotos(q)
    else:
        limpa(); chao() if q == 'chao' else morro(q)
        bpy.ops.wm.save_as_mainfile(filepath=f'{SAIDA}/{q}.blend', compress=True); print(q, 'ok', round(time.time() - T, 1))
