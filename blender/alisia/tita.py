"""Titã de Alísia: montanha que dorme. Placas de pedra rígidas sobre um esqueleto preso ao chão. Saída: tita.glb (sem imagens), tita.blend, tita.json."""
from comum import *
import sys, time
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from tita_poses import *
T0 = time.time(); diz = lambda *a: print(f'[{time.time() - T0:5.1f}s]', *a, flush=True); rng = np.random.default_rng(12)
esp = lambda L: [(o, tuple(a), tuple(b), ra, rb) for o, a, b, ra, rb in L] + [(o.replace('_E', '_D'), (-a[0], *a[1:]), (-b[0], *b[1:]), ra, rb) for o, a, b, ra, rb in L]
# ---- formas: cones de pontas redondas (osso, a, b, raio a, raio b)
CORPO = [('tronco', (0, 14, 6), (0, 10, 22), 18, 18), ('tronco', (0, 10, 22), (0, -2, 37), 17, 15), ('tronco', (-11, -4, 38), (11, -4, 38), 12.5, 12.5), ('tronco', (0, 8, 44), (0, -4, 47), 9, 9.5), ('pescoco', (0, -9, 45), (0, -24, 53), 10.5, 8.5)] + esp([
    ('braco_E', S + V(0, 0, .5), S + V(2, 0, -2), 11.5, 10.5), ('braco_E', S, E, 9, 7), ('antebraco_E', E, E + (W - E) * .45, 7, 9.3), ('antebraco_E', E + (W - E) * .45, W, 9.3, 7), ('mao_E', W, (28, -41, 5), 6.8, 5.6)] +
    [('garras_E', (28 + k * 3.7, -41, 4.6), (28 + k * 5.2, -47.5 + abs(k) * .9, 3.6), 3.1, 2.3) for k in (-1.4, -.45, .5, 1.45)])
CRANIO = [('cabeca', (0, -24, 56), (0, -34, 58), 9.2, 8.2), ('cabeca', (-2.8, -34, 57), (-1.8, -53, 54.6), 6.4, 4.6), ('cabeca', (2.8, -34, 57), (1.8, -53, 54.6), 6.4, 4.6)] + esp([('cabeca', (6.6, -27, 52.5), (8, -31, 53.5), 4.8, 4), ('cabeca', (4.6, -41.5, 61.6), (8.4, -31, 64.2), 1.9, 3), ('cabeca', (2.6, -55, 57), (2.4, -56, 55), 2.3, 2.6)])
BOCA = [('', (-2, -28, 48.6), (-1.6, -58, 47.6), 4.3, 3.9), ('', (2, -28, 48.6), (1.6, -58, 47.6), 4.3, 3.9)]; ORBITA = esp([('', (8.4, -38.8, 59), (9.6, -40, 59), 2.9, 3)])
QUEIXO = [('mandibula', (0, -30, 44), (0, -50, 40), 4.6, 3.6)] + esp([('mandibula', (7, -27, 48), (4.2, -50, 41.6), 3.5, 2.9), ('mandibula', (2, -51.5, 41), (2, -53, 42.6), 3, 2.3)]); LINGUA = [('', (0, -28, 49.6), (0, -51, 45.2), 4.1, 3.1)]
MONTE = [('base', a, b, ra, rb) for a, b, ra, rb in (((-18, 38, 0), (-14, 42, 16), 20, 15), ((16, 42, 0), (12, 42, 22), 20, 14), ((-30, 18, -2), (-27, 30, 16), 14, 12), ((31, 20, -2), (28, 32, 20), 14, 11), ((0, 50, 0), (3, 44, 28), 20, 12), ((-36, 2, -5), (-33, 10, 3), 10, 9), ((37, 4, -5), (34, 10, 5), 10, 9), ((-20, 62, -6), (22, 60, -4), 14, 13), ((26, 46, 14), (27, 47, 31), 8, 4), ((-31, 40, 10), (-33, 41, 27), 9, 4.5), ((-7, 52, 24), (-9, 53, 42), 9, 3.5))]
AL = 1.28   # cabeça mais larga
CRANIO, BOCA, ORBITA, QUEIXO, LINGUA = [[(o, (a[0] * AL, *a[1:]), (b[0] * AL, *b[1:]), ra, rb) for o, a, b, ra, rb in L] for L in (CRANIO, BOCA, ORBITA, QUEIXO, LINGUA)]; BOCA.append(('', (0, -28, 48.6), (0, -58, 47.6), 4.3, 3.9))
def cone(p, a, b, ra, rb): a, b = np.array(a, float), np.array(b, float); u = b - a; t = np.clip((p - a) @ u / max(u @ u, 1e-6), 0, 1); return np.linalg.norm(p - a - t[:, None] * u, axis=1) - (ra + (rb - ra) * t)
def une(p, L, k):
    d = np.full(len(p), 1e3)
    for q in L: e = cone(p, *q[1:]); h = np.clip(.5 + .5 * (d - e) / k, 0, 1); d = d * (1 - h) + e * h - k * h * (1 - h)
    return d
def pele(L, passo, k, tira=(), kt=1., s=1, amp=1.):
    al = np.array([np.array(x) + sg * (r + 4) for q in L for x, r in ((q[1], q[3]), (q[2], q[4])) for sg in (-1, 1)]); lo, hi = al.min(0), al.max(0); n = np.ceil((hi - lo) / passo).astype(int) + 1
    g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * passo for i in range(3)], indexing='ij'), -1).reshape(-1, 3); d = np.empty(len(g))
    for i in range(0, len(g), 400000): q = g[i:i + 400000]; d[i:i + 400000] = une(q, L, k)
    perto = np.abs(d) < 5 * amp; d[perto] += amp * 1.5 * fbm(g[perto] / (9 * amp), s, 2)
    if tira: e = une(g, tira, .5); h = np.clip(.5 + .5 * (d + e) / kt, 0, 1); d = d * (1 - (h := 1 - h)) + -e * h + kt * h * (1 - h) if False else np.maximum(d, -e)
    v, f, _, _ = marching_cubes(d.reshape(n), 0, spacing=(passo,) * 3); f = f if np.sum(np.cross(v[f[:, 0]], v[f[:, 1]]) * v[f[:, 2]]) > 0 else f[:, ::-1]; return v + lo, f
def norm(v, f): c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); n = np.zeros_like(v); [np.add.at(n, f[:, i], c) for i in range(3)]; return n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9)
PV, PF, PW, PC, PU, PM, PQ = [], [], [], [], [], [], []; NV = 0; NOMES = list(OSSO); IX = {n: i for i, n in enumerate(NOMES)}   # vértices, faces, pesos, cor(+fenda), uv por canto, material, musgo permitido
def junta(v, f, w, c, uv, m, q=1.):
    global NV
    PV.append(v); PF.append(np.asarray(f) + NV); PW.append(w); PC.append(c); PU.append(uv); PM.append(np.full(len(f), m) if np.isscalar(m) else m); PQ.append(np.full(len(v), q)); NV += len(v)
def pesos(p, L, mole):
    D = {}
    for q in L: d = cone(p, *q[1:]); D[q[0]] = np.minimum(D.get(q[0], 1e9), d)
    w = np.zeros((len(p), len(NOMES))); m = np.min(list(D.values()), 0)
    for o, d in D.items(): w[:, IX[o]] = np.exp(-(d - m) / mole)
    w[w < .06] = 0; return w / w.sum(1, keepdims=True)
def placas(v, f, L, tam, alto, vinco, s, mole=1.2, dentro=None, uvm=8.):
    """Quebra a pele em placas de pedra: cada célula é uma face quase plana, com fenda funda em volta e um só conjunto de pesos (move inteira)."""
    n = norm(v, f)
    for _ in range(3): e = np.r_[f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]; m = n.copy(); np.add.at(m, e[:, 0], n[e[:, 1]]); np.add.at(m, e[:, 1], n[e[:, 0]]); n = m / (np.linalg.norm(m, axis=1)[:, None] + 1e-9)
    r = np.random.default_rng(s); o = r.permutation(len(v)); q = v[o]; arv = cKDTree(q); vivo = np.ones(len(q), bool); sem = []
    for i in range(len(q)):
        if vivo[i]: sem.append(o[i]); vivo[arv.query_ball_point(q[i], tam * r.uniform(.6, 1.15))] = False
    sem = np.array(sem); sp, sn = v[sem], n[sem]; w = v + tam * .2 * np.stack([ruido(v / tam * 1.3, s + k) for k in range(3)], -1); d, i = cKDTree(sp).query(w, k=3); c = i[:, 0]; b = (d[:, 1] - d[:, 0]) / 2
    pl = suave(b, vinco * .1, vinco * .8); h = r.uniform(-.25, 1, len(sem))[c] * alto; pv = v - sp[c]; fora = np.sum(pv * sn[c], 1); tilt = np.sum(pv * r.normal(0, .13, (len(sem), 3))[c], 1)
    # segunda escala: lascas dentro da placa
    q2 = cKDTree(v[r.permutation(len(v))[:int(len(sem) * 9)]]).query(v + .12 * tam * np.stack([ruido(v / tam * 3, s + 9 + k) for k in range(3)], -1), k=2); f2 = 1 - suave((q2[0][:, 1] - q2[0][:, 0]) / 2, 0, vinco * .42); hl = r.uniform(-1, 1, int(len(sem) * 9))[q2[1][:, 0]]
    mv = -fora[:, None] * sn[c] * (.88 * pl)[:, None] + n * (h * pl + tilt * pl + hl * alto * .22 * pl - f2 * alto * .3 * pl - (1 - pl) * alto * .75)[:, None]
    lim = np.ones(len(v)) if dentro is None else 1 - dentro(v); v2 = v + mv * lim[:, None]; W_ = pesos(sp, L, mole)[c]
    tom = r.uniform(.72, 1, (len(sem), 1))[c] * (1 + r.normal(0, .035, (len(sem), 3)))[c]; k = (.3 + .7 * suave(b, 0, vinco * 1.25)) * (1 - .3 * f2) * (.86 + .14 * suave(b, 0, tam * .35)); cor = np.c_[np.clip(tom * (k * lim + (1 - lim))[:, None], 0, 1), 1 - (1 - pl) * lim]
    # uv: projeção no plano da placa (a emenda cai na fenda)
    P = v2[f]; N = np.abs(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])); ax = np.argmax(N, 1)[:, None]; g = r.uniform(0, 1, (len(sem), 2))[c[f[:, 0]]]
    uv = np.stack([np.where(ax == 0, P[:, :, 1], P[:, :, 0]), np.where(ax == 2, P[:, :, 1], P[:, :, 2])], -1) / uvm + g[:, None]; return v2, W_, cor, uv, lim
def um(o, n): w = np.zeros((n, len(NOMES))); w[:, IX[o]] = 1; return w
def chifre(cam, r0, w, tom=.95, lados=7, seg=8, s=0, ponta=.04, mat=0, uvm=6., q=0.):
    """Chifre, espinho, garra ou dente: cone curvo de lados quebrados pelo caminho `cam` (3 pontos)."""
    a, b, c = map(lambda x: np.array(x, float), cam); t = np.linspace(0, 1, seg + 1); P = (1 - t)[:, None] ** 2 * a + 2 * (t * (1 - t))[:, None] * b + t[:, None] ** 2 * c; r = np.random.default_rng(abs(s) + (7919 if s < 0 else 0)); fz = r.uniform(0, 6.28); v = []
    ang = np.arange(lados) / lados * 6.283 + r.uniform(-.25, .25, lados); fac = r.uniform(.78, 1.15, lados)
    for i, p in enumerate(P):
        d = P[min(i + 1, seg)] - P[max(i - 1, 0)]; d /= np.linalg.norm(d); e = np.cross(d, V(.3, .1, .95)); e /= np.linalg.norm(e); g = np.cross(d, e); rr = r0 * ((1 - t[i]) ** .8 * (1 - ponta) + ponta) * (1 + (.1 if 0 < i < seg else 0) * r.normal()); v += [p + rr * fac[k] * (math.cos(ang[k] + fz) * e + math.sin(ang[k] + fz) * g) for k in range(lados)]
    v = np.array(v); f = [x for i in range(seg) for k in range(lados) for x in ((i * lados + k, (i + 1) * lados + k, i * lados + (k + 1) % lados), (i * lados + (k + 1) % lados, (i + 1) * lados + k, (i + 1) * lados + (k + 1) % lados))] + [(seg * lados, seg * lados + k + 1, seg * lados + k) for k in range(1, lados - 1)]; f = np.array(f)
    # facetas vivas: cada face com seus vértices
    vv = v[f].reshape(-1, 3); ff = np.arange(len(vv)).reshape(-1, 3); alt = np.repeat(np.linspace(0, 1, seg + 1), lados)[f].reshape(-1); cor = np.c_[np.repeat((tom * (.5 + .5 * suave(alt, 0, .3)) * r.uniform(.88, 1.05, len(f)).repeat(3))[:, None], 3, 1), np.ones(len(vv))]
    if np.sum(np.cross(vv[1] - vv[0], vv[2] - vv[0]) * (vv[0] - P[0])) < 0: ff = ff[:, ::-1]
    Lk = np.linalg.norm(c - a); uv = np.stack([np.repeat(np.arange(lados + 0), 1)[f % lados] / lados * r0 * 5 / uvm, np.repeat(np.linspace(0, Lk, seg + 1), lados)[f] / uvm], -1); uv = uv[:, ::-1] if ff[0, 0] == 2 else uv
    junta(vv, ff, np.repeat(np.asarray(w)[None], len(vv), 0), np.clip(cor, 0, 1), uv, mat, q)
ROCHA, CARNE, OLHO, DENTE, FUNDO = 0, 1, 2, 3, 4
limpa()
# ---- corpo
v, f = pele(CORPO, .85, 4., s=3); a = placas(v, f, CORPO, 8.6, 1.9, 1.0, 5, uvm=11.); junta(a[0], f, *a[1:4], ROCHA); CORPO_BVH = BVHTree.FromPolygons([tuple(x) for x in a[0]], f.tolist()); WC, VC = a[1], cKDTree(a[0]); diz('corpo', len(f))
v, f = pele(MONTE, 1.35, 6., s=21, amp=1.6); k = (v[f][:, :, 2] > -6).any(1); f = f[k]; a = placas(v, f, MONTE, 12., 2.6, 1.5, 8, uvm=11.); junta(a[0], f, *a[1:4], ROCHA); NMONTE = (NV - len(v), NV); diz('monte', len(f))
# ---- cabeça
def limite(L, folga): return lambda p: 1 - suave(une(p, L, .5), folga * .2, folga)
v, f = pele(CRANIO, .5, 2.2, BOCA + ORBITA, s=31, amp=.45); den = lambda p: np.maximum(limite(BOCA, 1.)(p), limite(ORBITA, .5)(p)); a = placas(v, f, CRANIO, 5., 1., .5, 9, dentro=den, uvm=8.); carne = limite(BOCA, .55)(v)[f].mean(1) > .5
c = a[2]; m = limite(BOCA, .55)(v); c[:, :3] = c[:, :3] * (1 - m[:, None]) + m[:, None] * (.95 - .75 * suave(v[:, 1], -44, -28))[:, None]; o_ = limite(ORBITA, .4)(v); c[:, :3] *= 1 - .8 * o_[:, None]; junta(a[0], f, *a[1:4], np.where(carne, CARNE, ROCHA)); PQ[-1] = 1 - np.maximum(m, o_); CR = BVHTree.FromPolygons([tuple(x) for x in a[0]], f.tolist()); diz('crânio', len(f))
v, f = pele(QUEIXO, .5, 1.8, LINGUA, s=41, amp=.4); den = limite(LINGUA, .8); a = placas(v, f, QUEIXO, 4.4, .85, .5, 10, dentro=den, uvm=8.); m = limite(LINGUA, .5)(v); carne = m[f].mean(1) > .5; c = a[2]; c[:, :3] = c[:, :3] * (1 - m[:, None]) + m[:, None] * (.9 - .7 * suave(v[:, 1], -42, -28))[:, None]; junta(a[0], f, *a[1:4], np.where(carne, CARNE, ROCHA)); PQ[-1] = (1 - m) * .6; QX = BVHTree.FromPolygons([tuple(x) for x in a[0]], f.tolist()); diz('queixo', len(f))
def bola(c, r, o, mat, cor, esc=(1, 1, 1), nu=24, nv=14, dobra=None):
    u, w = np.meshgrid(np.arange(nu) / nu * 6.2832, np.linspace(0, math.pi, nv + 1)); p = np.stack([np.sin(w) * np.cos(u), np.sin(w) * np.sin(u), np.cos(w)], -1).reshape(-1, 3); f = np.array([x for i in range(nv) for k in range(nu) for x in ((i * nu + k, (i + 1) * nu + k, i * nu + (k + 1) % nu), (i * nu + (k + 1) % nu, (i + 1) * nu + k, (i + 1) * nu + (k + 1) % nu))])
    v = p * r * np.array(esc); v = dobra(v) if dobra else v; v = v + np.array(c); cc = np.c_[cor(p) if callable(cor) else np.tile(cor, (len(p), 1)), np.ones(len(p))]; junta(v, f, um(o, len(v)), cc, v[f][:, :, :2] / 4, mat, 0.); return v
def lingua(p): t = (p[:, 1] + 10) / 20; q = p.copy(); q[:, 2] = p[:, 2] * (1 - .25 * np.exp(-(p[:, 0] / .8) ** 2)) + (1 - t) ** 2 * .5 - 4.4 * (1 - t) + 1.6 * np.sin(t * 3.1); q[:, 0] *= .72 + .35 * t; return q
bola((0, -38.5, 47.2), 1, 'mandibula', CARNE, lambda p: np.repeat((.62 + .38 * suave(-p[:, 1], -.4, 1))[:, None], 3, 1), (4.4, 10.5, 1.3), dobra=lingua)
bola((0, -26.5, 49.5), 1, 'cabeca', FUNDO, (1, 1, 1), (6.4, 2.4, 4.2))
for l, s in (('E', 1), ('D', -1)):
    olh = V(s * .72, -.69, -.02); olh /= np.linalg.norm(olh); lad = np.cross(olh, V(0, 0, 1)); lad /= np.linalg.norm(lad); oc = V(s * 8.7, -37.7, 59)
    def iris(p, olh=olh, lad=lad): d = np.arccos(np.clip(p @ olh, -1, 1)); fenda = np.exp(-((p @ lad) / .09) ** 2) * (d < .62); q = suave(d, .5, .72); r = np.stack([1 - .55 * q, .62 - .5 * q, .2 - .17 * q], 1) * (1 - .97 * fenda)[:, None]; return r
    bola(oc, 2.75, 'cabeca', OLHO, iris, nu=40, nv=28)
    # pálpebra: casca de pedra que gira por cima do olho
    k = 14; g = np.linspace(-1.35, 1.35, k); h = np.linspace(-.95, 1.15, k); vv = []
    for rr in (2.9, 3.35):
        for b in h:
            for e in g: d = olh * math.cos(b) * math.cos(e) + lad * math.cos(b) * math.sin(e) + V(0, 0, 1) * math.sin(b); vv.append(oc + d * (rr + (.35 * ruido(np.array([[e * 2, b * 2, s]]), 5)[0] if rr > 3 else 0)))
    vv = np.array(vv); q = lambda c, i, j: c * k * k + i * k + j; ff = []
    for i in range(k - 1):
        for j in range(k - 1): ff += [(q(1, i, j), q(1, i, j + 1), q(1, i + 1, j + 1)), (q(1, i, j), q(1, i + 1, j + 1), q(1, i + 1, j))]
        for A, B in (((i, 0), (i + 1, 0)), ((i + 1, k - 1), (i, k - 1)), ((0, i + 1), (0, i)), ((k - 1, i), (k - 1, i + 1))): ff += [(q(0, *A), q(1, *A), q(1, *B)), (q(0, *A), q(1, *B), q(0, *B))]
    ff = np.array(ff); cn = np.cross(vv[ff[0, 1]] - vv[ff[0, 0]], vv[ff[0, 2]] - vv[ff[0, 0]]); ff = ff if cn @ olh + cn @ (vv[ff[0, 0]] - oc) > 0 else ff[:, ::-1]
    junta(vv, ff, um('palpebra_' + l, len(vv)), np.c_[np.full((len(vv), 3), .62), np.ones(len(vv))], vv[ff][:, :, [0, 2]] / 8, ROCHA, 0.)
# ---- dentes, chifres, garras, espinhos
def toca(b, o, d): h = b.ray_cast(Vector(o), Vector(d).normalized()); return np.array(h[0]) if h[0] else None
wc, wj = um('cabeca', 1)[0], um('mandibula', 1)[0]; nd = 0
for s in (1, -1):
    for k in range(11):
        t = k / 10; x, y = s * (6.4 - 3.1 * t ** 1.5) * AL, -33 - 22.6 * t; L = (2.2, 3, 2.5, 3.9, 2.6, 3.2, 2.4, 4.6, 2.8, 5., 3.4)[k] * rng.uniform(.9, 1.1); h = toca(CR, (x, y, 47), (0, 0, 1))
        if h is not None and h[2] < 56: chifre((h + V(0, 0, .7), h + V(s * .3, -.3, -L * .5), h + V(-s * .15, .5, -L)), .36 + L * .16, wc, 1., 6, 4, 100 + k + 20 * s, mat=DENTE); nd += 1
    for k in range(10):
        t = k / 9; x, y = s * (6.2 - 2.9 * t ** 1.4) * AL, -31.5 - 21.6 * t; L = (1.8, 2.6, 2.1, 3.2, 2.3, 2.8, 2.1, 3.9, 2.5, 3.6)[k] * rng.uniform(.9, 1.1); h = toca(QX, (x, y, 58), (0, 0, -1))
        if h is not None: chifre((h + V(0, 0, -.7), h + V(s * .35, -.2, L * .5), h + V(0, .4, L)), .34 + L * .15, wj, 1., 6, 4, 200 + k + 20 * s, mat=DENTE); nd += 1
    # chifres grandes, laterais, queixo
    for p, d1, d2, r, w in (((6, -27, 63), (5, 3, 11), (8, 17, 21), 3.3, wc), ((8.5, -28, 60), (6, 3, 4), (11, 11, 10), 2.3, wc), ((9.5, -28, 53), (6, 2, -1), (12, 10, 1), 2.1, wc), ((8, -33, 50.5), (4, 1, -2.5), (8.5, 6, -4), 1.5, wc), ((4.8, -33, 65), (1, -1, 5), (2, 3, 9), 1.7, wc), ((3, -40, 64), (.5, -.8, 2.5), (1, 1.4, 5), 1.2, wc), ((3.4, -45, 62), (.4, -.6, 1.8), (.7, 1, 3.6), 1., wc),
                              ((7.4, -31, 44), (3.4, 0, -2.4), (7, 5, -4.4), 1.7, wj), ((5.8, -40, 40.5), (2.2, -.4, -2.4), (4, 2, -5), 1.3, wj), ((2.6, -51, 39), (.7, -1.8, -2.4), (1, -1.6, -6), 1.4, wj)):
        p = V(p[0] * s * AL, *p[1:]); chifre((p, p + V(d1[0] * s, *d1[1:]), p + V(d2[0] * s, *d2[1:])), r, w, .92, 7, 9, int(abs(p[1] * 7 + p[2] * 3)) + s, uvm=7.)
    l = 'E' if s > 0 else 'D'
    for q in (-1.4, -.45, .5, 1.45): p = V((28 + q * 5.2) * s, -47.5 + abs(q) * .9, 3.9); chifre((p + V(0, 2, .2), p + V(q * .5 * s, -5, 2.2), p + V(q * .7 * s, -8.8, -3.4)), 2.05, um('garras_' + l, 1)[0], .8, 7, 7, int(q * 10) + 60, uvm=5.)
    # espinhos do antebraço e do ombro (saem da pele, para fora e para trás)
    for nome, A, B, n, L0, dv in (('ant', E, W, 7, 10, V(.95, .75, .55)), ('ant2', E, W, 5, 6.5, V(.35, .55, 1.)), ('omb', S + V(-7, 0, 6), S + V(9, 1, 2), 5, 9, V(.5, .55, 1.)), ('bra', S, E, 3, 6, V(.9, .3, .5))):
        for k in range(n):
            t = (k + .5) / n; o = A + (B - A) * t * .9; dv2 = dv / np.linalg.norm(dv); h = toca(CORPO_BVH, (o + dv2 * 30) * V(s, 1, 1) + rng.normal(0, 1.1, 3), -dv2 * V(s, 1, 1))
            if h is None: continue
            L = L0 * (1 - .5 * abs(t - .3)) * rng.uniform(.65, 1.15); d = dv2 * V(s, 1, 1); w = WC[VC.query(h)[1]]; chifre((h - d * 1.8, h + d * L * .5 + V(0, .5, -.6), h + d * L + V(0, L * .35, L * .2)), .9 + L * .21, w, .9, 7, 7, 300 + k * 7 + s + len(nome), uvm=8.)
chifre((V(0, -52, 58), V(0, -56, 62), V(0, -53.5, 69.5)), 2.5, wc, .92, 7, 9, 77, uvm=7.)
for k in range(9):   # crista das costas
    t = k / 8; o = V(rng.uniform(-1, 1) * 1.4, -21 + 36 * t, 90); h = toca(CORPO_BVH, o, (0, 0, -1)); L = (5, 6.5, 8.5, 11, 13, 12, 10, 8, 6)[k]; w = WC[VC.query(h)[1]]; chifre((h - V(0, 0, 2.2), h + V(rng.uniform(-.8, .8), 1.5, L * .55), h + V(rng.uniform(-1, 1), L * .5, L)), 1.2 + L * .24, w, .92, 7, 9, 500 + k, uvm=8.)
    if 1 < k < 8:
        for s in (1, -1):
            h = toca(CORPO_BVH, (s * rng.uniform(7, 10), o[1] + 2.5, 90), (0, 0, -1)); l_ = L * rng.uniform(.45, .7)
            if h is not None: w = WC[VC.query(h)[1]]; chifre((h - V(0, 0, 1.8), h + V(s * l_ * .15, .8, l_ * .5), h + V(s * l_ * .4, l_ * .45, l_)), 1. + l_ * .23, w, .9, 7, 7, 520 + k + s, uvm=8.)
diz('dentes', nd)
# ---- junta tudo e monta o esqueleto
v, f, w, c, uv, mi, q = np.concatenate(PV), np.concatenate(PF), np.concatenate(PW), np.concatenate(PC), np.concatenate(PU), np.concatenate(PM), np.concatenate(PQ)
R0 = {b: OSSO[b][1] for b in NOMES}
def dobra(p, v=v, w=w): P = fk(p); o = np.zeros_like(v); [np.add(o, w[:, i:i + 1] * ((v - R0[b]) @ P[b][0].T + P[b][1]), out=o) for b, i in IX.items() if w[:, i].any()]; return o
vs = dobra(SONO); ns = norm(vs, f); dn = np.repeat(ns[:, 2:], 1, 1)[:, 0]; musgo = suave(dn + .35 * fbm(vs / 7, 91, 3), .48, .74) * q * suave(vs[:, 2], 1, 4)
c[:, :3] *= (1 - musgo[:, None]) + musgo[:, None] * V(.8, 1, .62)
ob = malha('tita', v, f, [material('M_rocha', 'rocha.jpg', normal='rocha_n.jpg', rug=.92), material('M_tita_carne', cor='#8a2f25', rug=.42), material('M_tita_olho', cor='#ff8a1e', rug=.2, brilho='#ff7a14', forca=2.5), material('M_tita_dente', cor='#cdb995', rug=.6), material('M_tita_garganta', cor='#5a1408', rug=.8, brilho='#ff3a08', forca=.6)], mi)
at = ob.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.clip(c, 0, 1).astype(np.float32).ravel()); ob.data.color_attributes.active_color = at
ob.data.uv_layers.new(name='UV').data.foreach_set('uv', uv.astype(np.float32).ravel()); ob.data.uv_layers.new(name='Musgo').data.foreach_set('uv', np.c_[musgo[f.ravel()], np.zeros(f.size)].astype(np.float32).ravel()); ob.data.validate()
ar = bpy.data.armatures.new('esqueleto'); ao_ = bpy.data.objects.new('tita_esqueleto', ar); bpy.context.collection.objects.link(ao_); bpy.context.view_layer.objects.active = ao_; bpy.ops.object.mode_set(mode='EDIT')
for b in NOMES: e = ar.edit_bones.new(b); e.head = R0[b]; e.tail = R0[b] + V(0, 4, 0); e.roll = 0; e.parent = ar.edit_bones[OSSO[b][0]] if OSSO[b][0] else None
bpy.ops.object.mode_set(mode='OBJECT')
for b, i in IX.items():
    g = ob.vertex_groups.new(name=b); x = w[:, i]
    for u in np.unique(np.round(x[x > 0], 3)): g.add(np.nonzero(np.round(x, 3) == u)[0].tolist(), float(u), 'REPLACE')
ob.parent = ao_; ob.modifiers.new('esq', 'ARMATURE').object = ao_; diz('malha', len(v), len(f))
# ---- mata nas costas: plantada na pose de sono, presa ao osso de cada placa
PECAS = ['arvore_a', 'arvore_b', 'arvore_c', 'arvore_a_longe', 'arvore_b_longe', 'arvore_c_longe', 'arbusto_a', 'arbusto_b', 'samambaia', 'capim_b', 'planta_azul', 'cristal_a', 'cristal_c', 'hera_a', 'cipo_a']
from mathutils import Matrix
mundo_ = os.path.join(SAIDA, 'mundo.blend')
with bpy.data.libraries.load(mundo_) as (de, pa): nomes = [n for n in de.meshes if n in PECAS or n.split('.')[0] in PECAS]; pa.meshes = nomes
LIB = {m.name.split('.')[0]: m for m in pa.meshes if m}
for m in LIB.values():
    for i_, mt in enumerate(m.materials):
        if mt and mt.name.split('.')[0] in bpy.data.materials: m.materials[i_] = bpy.data.materials[mt.name.split('.')[0]]
if True: diz('peças', sorted(LIB))
bv = BVHTree.FromPolygons([tuple(x) for x in vs], f.tolist()); PS = fk(SONO); plant = {}; ocup = []; arvS = cKDTree(vs); cont = {}
def planta(n, h, giro, e, inclina=None):
    i = arvS.query(h)[1]
    if q[i] < .5 or n[0] == 'c' and n[1] == 'r' and w[i, IX['cabeca']] > .3: return
    b = NOMES[int(np.argmax(w[i]))]; Mt = Matrix.Translation(Vector(h)) @ (inclina or Matrix.Identity(4)) @ Matrix.Rotation(giro, 4, 'Z') @ Matrix.Scale(e, 4); R, p = PS[b]; inv = np.eye(4); inv[:3, :3] = R.T; inv[:3, 3] = R0[b] - R.T @ p; plant.setdefault(b, []).append((n, Matrix(inv.tolist()) @ Mt)); cont[n] = cont.get(n, 0) + 1
for tenta in range(9000):
    x, y = rng.uniform(-46, 46), rng.uniform(-50, 66); h = bv.ray_cast(Vector((x, y, 80)), Vector((0, 0, -1)))
    if not h[0] or h[1].z < .6 or h[0].z < 2.5: continue
    p = np.array(h[0]); i = arvS.query(p)[1]; m = musgo[i]; g = min([np.linalg.norm(p - a) / r for a, r in ocup] or [9])
    if m < .35: continue
    na = sum(cont.get(k, 0) for k in PECAS[:6]); cab = w[i, IX['cabeca']] > .5
    if g > 1 and na < 62 and not cab and p[2] > 7 and h[1].z > .7: big = na < 13 and p[1] < 34; planta(['arvore_a', 'arvore_b', 'arvore_c'][rng.integers(3)] + ('' if big else '_longe'), p - V(0, 0, .5), rng.uniform(0, 6), rng.uniform(.62, .95)); ocup.append((p, rng.uniform(4.5, 7)))
    elif g > .35 and rng.random() < .5 and sum(cont.values()) < 330: n = ['arbusto_a', 'arbusto_b', 'samambaia', 'capim_b', 'capim_b', 'planta_azul'][rng.integers(6)]; planta(n, p - V(0, 0, .1), rng.uniform(0, 6), rng.uniform(.8, 1.5) * (1.3 if n[0] == 'a' else 1)); ocup.append((p, 1.6))
for k in range(400):   # cipós e heras na beirada, cristais nas fendas
    a = rng.uniform(0, 6.283); z = rng.uniform(8, 34); o = V(math.cos(a) * 80, math.sin(a) * 80 + 4, z); h = bv.ray_cast(Vector(o), Vector((-math.cos(a), -math.sin(a), 0)))
    if not h[0] or abs(h[1].z) > .5: continue
    n = 'hera_a' if cont.get('hera_a', 0) < 26 else 'cristal_a' if cont.get('cristal_a', 0) < 9 else None
    if n == 'hera_a': planta(n, np.array(h[0]) + np.array(h[1]) * .1, math.atan2(h[1].y, h[1].x) + math.pi / 2, rng.uniform(1.1, 1.9))
    elif n: planta(n, np.array(h[0]) - np.array(h[1]) * .4, 0, rng.uniform(1.6, 2.8), h[1].to_track_quat('Z', 'Y').to_matrix().to_4x4())
import bmesh
for n in ('arvore_a', 'arvore_b', 'arvore_c'):
    o = bpy.data.objects.new('t', LIB[n]); bpy.context.collection.objects.link(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = .5; LIB[n] = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
for b, L in plant.items():
    obs = []
    for n, M_ in L: m = LIB[n].copy(); m.transform(M_); o = bpy.data.objects.new('x', m); bpy.context.collection.objects.link(o); obs.append(o)
    with bpy.context.temp_override(active_object=obs[0], object=obs[0], selected_objects=obs, selected_editable_objects=obs): bpy.ops.object.join()
    o = obs[0]; o.name = o.data.name = 'mata_tita_' + b; o.parent = ao_; o.parent_type = 'BONE'; o.parent_bone = b; o.matrix_parent_inverse = (Matrix.Translation(Vector(R0[b]) + Vector((0, 4, 0)))).inverted()
diz('plantas', cont)
# ---- clipes: 15 quadros por segundo, já com os braços resolvidos
bpy.context.scene.render.fps = 30; ao_.animation_data_create()
for pb in ao_.pose.bones: pb.rotation_mode = 'QUATERNION'
info = {}
for nome, (laco, ch, golpes) in CLIPES.items():
    ac = bpy.data.actions.new(nome); ao_.animation_data.action = ac; dur = ch[-1][0]; N = int(round(dur * 15)); ant = {}
    for k in range(N + 1):
        P = fk(amostra(ch, k / 15))
        for b in NOMES:
            pai = OSSO[b][0]; R, p = P[b]; Rp, pp = P[pai] if pai else (np.eye(3), V(0, 0, 0)); h0 = R0[b] - (R0[pai] if pai else 0); L = Matrix((Rp.T @ R).tolist()).to_quaternion(); d = Rp.T @ (p - pp) - h0
            if b in ant and ant[b].dot(L) < 0: L.negate()
            ant[b] = L; pb = ao_.pose.bones[b]; pb.rotation_quaternion = L; pb.keyframe_insert('rotation_quaternion', frame=k * 2)
            if b == 'tronco': pb.location = d; pb.keyframe_insert('location', frame=k * 2)
    for l in ac.layers:
        for st in l.strips:
            for cb in st.channelbags:
                for fc in cb.fcurves:
                    for kp in fc.keyframe_points: kp.interpolation = 'LINEAR'
    t = ao_.animation_data.nla_tracks.new(); t.name = nome; st = t.strips.new(nome, 0, ac); t.mute = True; info[nome] = dict(duracao=dur, laco=laco, golpes=[dict(t=g[0], tipo=g[1], pos=[g[2], g[3]], raio=g[4]) for g in golpes]); ao_.animation_data.action = None
# pose de sono fica à mostra no arquivo do Blender
caps = [dict(osso=o, a=[round(float(x), 2) for x in a], b=[round(float(x), 2) for x in b], ra=ra + .6, rb=rb + .6) for o, a, b, ra, rb in CORPO + CRANIO[:3] + QUEIXO[:1]]
json.dump(dict(ossos={b: [float(x) for x in R0[b]] for b in NOMES}, clipes=info, capsulas=caps, olhos=[[8.7, -37.7, 59], [-8.7, -37.7, 59]], boca=[0, -45, 48], agua=[['braco_E', [27, -3, 50], 4.], ['braco_D', [-26, 2, 49], 3.4], ['tronco', [9, -13.5, 46], 3.]]), open(os.path.join(SAIDA, 'tita.json'), 'w'))
for t in ao_.animation_data.nla_tracks: t.mute = False
bpy.ops.file.pack_all(); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(SAIDA, 'tita.blend'))
for o in bpy.data.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=os.path.join(SAIDA, 'tita.glb'), export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_image_format='NONE', export_animation_mode='NLA_TRACKS', export_force_sampling=False, export_optimize_animation_size=False, export_anim_single_armature=True, export_skins=True, export_def_bones=False)
import vida; vida.LISOS.update(M_tita_carne='#8c3a30', M_tita_olho='#ff9a2e', M_tita_dente='#d8c6a0', M_tita_garganta='#5a1408'); vida.conserta(os.path.join(SAIDA, 'tita.glb')); diz('GLB MB', round(os.path.getsize(os.path.join(SAIDA, 'tita.glb')) / 1e6, 1))
