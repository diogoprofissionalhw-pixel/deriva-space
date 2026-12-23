"""Casco de ilha voadora: topo de grama com riacho, paredão de rocha partida e ponta embaixo."""
from comum import *

def dist_linha(p, L):
    """Distância de p (n,2) à polilinha L e posição 0..1 ao longo dela."""
    L = np.asarray(L, float); seg = np.linalg.norm(np.diff(L, axis=0), axis=1); ac = np.r_[0, np.cumsum(seg)]; D = np.full(len(p), 9e9); T = np.zeros(len(p))
    for i in range(len(seg)):
        d = L[i + 1] - L[i]; t = np.clip(((p - L[i]) @ d) / seg[i] ** 2, 0, 1); q = np.linalg.norm(p - L[i] - t[:, None] * d, axis=1); m = q < D; D[m] = q[m]; T[m] = (ac[i] + t[m] * seg[i]) / ac[-1]
    return D, T

def ilha(nome, seed, R, fundo, alto=6., rios=(), segs=256, tri_rocha=26000, lobos=.2, pontas=3, chao=.45):
    """rios: [(polilinha [(x,y)...] da nascente até FORA da borda, largura)]. Origem (0,0,0) = nível médio da borda."""
    rng = np.random.default_rng(seed); th = np.arange(segs) / segs * 2 * np.pi; circ = np.c_[np.cos(th), np.sin(th)]
    borda = R * (1 + lobos * ruido(np.c_[circ * 1.3 + 5, th * 0], seed) + lobos * .5 * ruido(np.c_[circ * 3.1, th * 0], seed + 1) + .05 * ruido(np.c_[circ * 8, th * 0], seed + 2))
    def topo(p, rr):
        q = np.c_[p, np.zeros(len(p))]; h = alto * (.55 * suave(1 - rr, 0, .7) + .6 * fbm(q / (R * .55), seed + 3, 3) * suave(1 - rr, 0, .3)) + chao * ruido(q / 5, seed + 4) - R * .02 * suave(rr, .88, 1)
        for L, w in rios:
            d, t = dist_linha(p, L); prof = min(1.6, w * .35); h = h * (1 - suave(-d, -w * 3.2, -w * .6)) + (alto * .45 * (1 - t) ** 1.3) * suave(-d, -w * 3.2, -w * .6) - prof * (1 - suave(d, w * .32, w * .75))
        return h
    nt = 54; V, G = [], []
    for i in range(nt + 1):
        r = (i / nt) ** .8; p = circ * (borda * r)[:, None]; V.append(np.c_[p, topo(p, np.full(segs, r))])
    top = np.concatenate(V); lab = V[-1]
    # parede e ponta: desce da borda até o miolo
    nb = 84; cx = rng.normal(0, R * .12, 2); W = [lab]
    for i in range(1, nb + 1):
        t = i / nb; s = max(0, (1 - .13 * suave(t, 0, .4)) * (1 - suave(t, .3, 1.) ** 1.15) + .03 * math.sin(min(1, t * 9) * math.pi)) if t < 1 else 0
        z = -fundo * (t ** 1.02) * .86; p = circ * (borda * s)[:, None] + cx * t * t
        rec = ruido(np.c_[circ * 2.4, np.full(segs, t * 2.2)], seed + 11); p = p * (1 + .2 * rec * suave(t, .08, .4) * (1 - t))[:, None]
        k = (1 - s) if t < 1 else 1
        pico = sum(np.exp(-((np.linalg.norm(p - q, axis=1) / (R * w)) ** 2)) * a for q, w, a in PONTAS(rng_seed=seed, R=R, n=pontas))
        W.append(np.c_[p, lab[:, 2] * (1 - suave(t, 0, .3)) + z - fundo * .32 * pico * suave(t, .25, .8)])
    bot = np.concatenate(W); n = np.arange(segs); prox = (n + 1) % segs
    F = [np.c_[i * segs + n, (i + 1) * segs + n, (i + 1) * segs + prox, i * segs + prox] for i in range(nt)]
    o1 = malha(nome + '_topo', top, np.concatenate(F), [M('grama'), M('rocha')])
    # rocha partida
    F = [np.c_[i * segs + n, (i + 1) * segs + n, (i + 1) * segs + prox, i * segs + prox] for i in range(nb)]; o2 = malha(nome + '_rocha', bot, np.concatenate(F), [M('rocha')]); no = normais(o2.data)
    t = np.repeat(np.arange(nb + 1) / nb, segs); amp = suave(t, 0, .06) * (1 - .8 * suave(t, .9, 1)); e = R / 60; z = np.array([1, 1, .42])
    b1, f1 = blocos(bot * z / (15 * e ** .6), seed + 20); b2, f2 = blocos(bot * z / (5.2 * e ** .4) + 9, seed + 30); b3, f3 = blocos(bot * z / 2.1, seed + 40)
    dsl = b1 * 4.6 * e ** .6 + b2 * 1.6 * e ** .4 + b3 * .32 - f1 * 1.5 * e ** .5 - f2 * .5; c = bot + no * (dsl * amp)[:, None]; c[:segs] = lab
    o2.data.vertices.foreach_set('co', c.ravel()); o2.data.update()
    m = o2.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tri_rocha / tris(o2)); bpy.context.view_layer.objects.active = o2; bpy.ops.object.modifier_apply(modifier='d')
    o2.data.polygons.foreach_set('use_smooth', np.ones(len(o2.data.polygons), bool)); o2.data.set_sharp_from_angle(angle=math.radians(30))
    m = o1.modifiers.new('d', 'DECIMATE'); m.ratio = .55; bpy.context.view_layer.objects.active = o1; bpy.ops.object.modifier_apply(modifier='d')
    # cores: rocha com faixas claras e base fria; musgo onde dá para pousar; margens do rio de terra
    v, nn = verts(o2.data), normais(o2.data); q = v / (R * .3); k = .82 + .2 * fbm(q, seed + 50, 3) + .1 * np.sin(v[:, 2] / (fundo * .045) + 3 * ruido(q, seed + 51))
    frio = suave(-v[:, 2], fundo * .45, fundo * 1.1)[:, None]; rgb = np.clip(k, .4, 1)[:, None] * (np.array([1, .97, .93]) * (1 - frio) + np.array([.72, .8, .92]) * frio)
    mus = (suave(nn[:, 2], .25, .7) * .9 + suave(v[:, 2], -fundo * .1, 0) * .45)[:, None].clip(0, .9); poe_cor(o2.data, rgb * (1 - mus) + np.array([.5, .8, .28]) * mus)
    v, nn = verts(o1.data), normais(o1.data); k = .86 + .16 * fbm(v / 9, seed + 60, 3); rgb = k[:, None] * np.array([1., 1, .92])
    for L, w in rios:
        d, _ = dist_linha(v[:, :2], L); a = (1 - suave(d, w * .5, w * 1.15))[:, None]; rgb = rgb * (1 - a) + np.array([.62, .52, .4]) * a
    poe_cor(o1.data, rgb)
    fn = np.empty(len(o1.data.polygons) * 3); o1.data.polygons.foreach_get('normal', fn); o1.data.polygons.foreach_set('material_index', (fn.reshape(-1, 3)[:, 2] < .62).astype(np.int32))
    uv_caixa(o1, 5); uv_caixa(o2, 9); bpy.context.view_layer.update(); ao(o2, 9 * e, .7, 14); return o1, o2

def PONTAS(rng_seed, R, n):
    r = np.random.default_rng(rng_seed + 777); return [(r.normal(0, R * .3, 2), r.uniform(.12, .24), r.uniform(.5, 1)) for _ in range(n)]
