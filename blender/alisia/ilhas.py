"""Ilhas voadoras, arco, pedras, lascas e estalactites de Alísia.
`ilhas.py` faz tudo; `ilhas.py gigante_a [...]` refaz só essas peças; `ilhas.py junta` monta o GLB, o JSON, as medidas e a folha.

Cada peça nasce de um volume (campo de distância): corpos em cone com perfil, saliências, vãos e cavernas, cortados pelo relevo
do topo. A pele do volume vira uma malha só; a rocha é ela partida em lajes e a grama é a MESMA pele estufada, que some dentro da
rocha na beirada (por isso não há fresta nem corte reto entre as duas)."""
import sys, time
from comum import *
from comum import _h
from scipy.spatial import cKDTree
import bmesh

E_ = np.einsum
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)

# ---------- campo ----------
class Grade:
    def __init__(s, lo, hi, h):
        s.h = h; s.lo = np.array(lo, float); s.n = np.ceil((np.array(hi) - s.lo) / h).astype(int) + 1
        s.x, s.y, s.z = [(s.lo[i] + np.arange(s.n[i]) * h).astype(np.float32) for i in range(3)]
        s.X, s.Y, s.Z = s.x[:, None, None], s.y[None, :, None], s.z[None, None, :]
    def ruido(s, esc, seed):
        """Ruído de valor suave na grade toda (separável, por isso é rápido)."""
        W, L = [], []
        for ax, e in zip((s.x, s.y, s.z), np.broadcast_to(esc, 3)):
            p = ax / e; i = np.floor(p).astype(int); f = p - i; f = f * f * f * (f * (f * 6 - 15) + 10); b = i.min(); w = np.zeros((len(p), i.max() - b + 2), np.float32)
            w[np.arange(len(p)), i - b] = 1 - f; w[np.arange(len(p)), i - b + 1] = f; W.append(w); L.append(b + np.arange(w.shape[1]))
        lat = (_h(np.stack(np.meshgrid(*L, indexing='ij'), -1), seed) * 2 - 1).astype(np.float32)
        return E_('ijc,kc->ijk', E_('ibc,jb->ijc', E_('abc,ia->ibc', lat, W[0]), W[1]), W[2])
    def tri(s, F, p):
        q = np.clip((p - s.lo) / s.h, 0, s.n - 1.001); i = q.astype(int); f = q - i; r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1): r = r + np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * np.abs(1 - c - f[:, 2]) * F[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c]
        return r
    def bi(s, H, p):
        q = np.clip((np.asarray(p, float)[:, :2] - s.lo[:2]) / s.h, 0, s.n[:2] - 1.001); i = q.astype(int); f = q - i; r = 0
        for a in (0, 1):
            for b in (0, 1): r = r + np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * H[i[:, 0] + a, i[:, 1] + b]
        return r

def rede(F, g):
    """Superfície F = 0 (surface nets): malha fechada de quadriláteros, faces para fora."""
    S = F < 0; c = np.zeros(tuple(np.array(F.shape) - 1), np.int8); sl = lambda a: slice(a, -1 if a == 0 else None)
    K = [(a, b, d) for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    for k in K: c += S[sl(k[0]), sl(k[1]), sl(k[2])]
    I = np.argwhere((c > 0) & (c < 8)); idx = np.full(c.shape, -1, np.int32); idx[tuple(I.T)] = np.arange(len(I)); som = np.zeros((len(I), 3)); cnt = np.zeros(len(I))
    for a in K:
        for ax in range(3):
            if a[ax]: continue
            b = list(a); b[ax] = 1; fa = F[tuple((I + a).T)]; fb = F[tuple((I + b).T)]; m = (fa < 0) != (fb < 0); t = fa[m] / (fa[m] - fb[m]); p = np.tile(np.array(a, float), (m.sum(), 1)); p[:, ax] = t; som[m] += p; cnt[m] += 1
    v = (I + som / cnt[:, None]) * g.h + g.lo; Q = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3; A = [slice(None)] * 3; B = [slice(None)] * 3; A[ax] = slice(0, -1); B[ax] = slice(1, None); s0, s1 = S[tuple(A)], S[tuple(B)]
        P = np.argwhere(s0 != s1); P = P[(P[:, u] > 0) & (P[:, w] > 0) & (P[:, u] < F.shape[u] - 1) & (P[:, w] < F.shape[w] - 1)]; ou = np.zeros(3, int); ow = np.zeros(3, int); ou[u] = 1; ow[w] = 1
        q = np.stack([idx[tuple((P - x).T)] for x in (ou + ow, ow, 0 * ou, ou)], 1); fl = ~s0[tuple(P.T)]; q[fl] = q[fl][:, ::-1]; Q.append(q)
    return v, np.concatenate(Q)

def rotulos(n, e):
    l = np.arange(n)
    while True:
        m = l.copy(); a = np.minimum(l[e[:, 0]], l[e[:, 1]]); np.minimum.at(m, e[:, 0], a); np.minimum.at(m, e[:, 1], a); m = m[m]; m = m[m]
        if (m == l).all(): return l
        l = m

def maior(v, q):
    l = rotulos(len(v), np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]]])); return corta(v, q, l == np.bincount(l).argmax())[:2]

def corta(v, q, k):
    f = q[k[q].all(1)]; usa = np.zeros(len(v), bool); usa[f] = True; n = np.cumsum(usa) - 1; return v[usa], n[f], usa

def nv(v, q):
    a = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]])
    n = np.stack([np.bincount(q.ravel(), np.repeat(a[:, i], 4), len(v)) for i in range(3)], 1); return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]

def alisa(x, q, n=1):
    """Média com os vizinhos (posição, normal ou escalar)."""
    a = np.concatenate([q[:, i] for i in range(4)]); b = np.concatenate([q[:, (i + 1) % 4] for i in range(4)]); c = np.maximum(np.bincount(a, minlength=len(x)) + np.bincount(b, minlength=len(x)), 1)
    for _ in range(n):
        y = x.reshape(len(x), -1); r = np.stack([np.bincount(a, y[b, i], len(x)) + np.bincount(b, y[a, i], len(x)) for i in range(y.shape[1])], 1) / c[:, None]; x = (.5 * y + .5 * r).reshape(x.shape)
    return x

def unit(n): return n / np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]

# ---------- rocha em lajes ----------
def celulas(p, seed):
    """Voronoi: (id da célula, distância até a emenda)."""
    base = np.floor(p).astype(np.int64); f = (p - base).astype(np.float32); d1 = np.full(len(p), 9e9, np.float32); d2 = d1.copy(); idc = np.zeros(len(p), np.int64)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            for c in (-1, 0, 1):
                o = np.array([a, b, c]); g = base + o; h = _h(g, seed); q = np.stack([h, (h * 977.13) % 1, (h * 5381.7) % 1], -1).astype(np.float32) * .84 + .08 + o; d = np.sqrt(((f - q) ** 2).sum(1)); m = d < d1
                d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1); idc[m] = ((g[m, 0] + 4096) << 26) + ((g[m, 1] + 4096) << 13) + g[m, 2] + 4096
    return np.unique(idc, return_inverse=True)[1], d2 - d1

def lajes(v, n, esc, seed, amp, achata=.85, solta=.12, fenda=.1, vira=.35):
    """Parte a pele em lajes: cada célula vira quase um plano, sai ou entra um pouco e ganha fenda na emenda."""
    p = v / np.array([esc, esc, esc * 1.7]) + .22 * np.stack([ruido(v / (esc * .55) + 31 * i, seed + i) for i in range(3)], 1); c, e = celulas(p, seed + 5); N = c.max() + 1; r = np.random.default_rng(seed)
    ct = np.maximum(np.bincount(c), 1)[:, None]; med = lambda x: np.stack([np.bincount(c, x[:, i], N) for i in range(3)], 1) / ct; m = med(v); k = unit(med(n) + r.normal(0, vira * .5, (N, 3)))
    alt = -E_('ij,ij->i', v - m[c], k[c]) * achata; alt = np.clip(alt, -esc * .22, esc * .22) + (r.random(N)[c] * 2 - 1) * solta * esc
    return v + (k[c] * alt[:, None] - n * (fenda * esc * (1 - suave(e, 0, .16)))[:, None]) * amp[:, None], r.random(N)[c], e

# ---------- rio ----------
def curva(P, passo):
    P = np.asarray(P, float); Q = np.r_[[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]]; o = []
    for i in range(len(P) - 1):
        a, b, c, d = Q[i:i + 4]; t = np.linspace(0, 1, 24, endpoint=False)[:, None]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    o = np.r_[np.concatenate(o), P[-1:]]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(o[:, :2], axis=0), axis=1))]; t = np.arange(0, s[-1], passo); return np.stack([np.interp(t, s, o[:, i]) for i in range(o.shape[1])], 1)

def perto(P, x, y):
    q = np.c_[np.ravel(x), np.ravel(y)].astype(np.float32); D = np.full(len(q), 9e9, np.float32); I = np.zeros(len(q), int)
    for i, p in enumerate(P): d = (q[:, 0] - p[0]) ** 2 + (q[:, 1] - p[1]) ** 2; m = d < D; D[m] = d[m]; I[m] = i
    return np.sqrt(D), I

class Rio:
    """pts = [(x, y, largura)] da nascente até fora da borda. L = nível da água, sempre descendo."""
    def __init__(s, g, H, lado, pts, e, beico):
        s.passo = .5 * min(1, e * 1.6); C = curva(pts, s.passo); s.p = C[:, :2]; x = np.arange(len(C)) * s.passo / e ** .5; s.w = C[:, 2] * (1 + .16 * ruido(np.c_[x / 5, 0 * x, 0 * x], 77) * suave(len(C) - np.arange(len(C)), 0, 1)); s.t = unit(np.gradient(s.p, axis=0)); nn = np.c_[-s.t[:, 1], s.t[:, 0]]; s.e = e
        r = np.min([g.bi(H, s.p + nn * (s.w * k)[:, None]) for k in (-.4, 0, .4)], 0) - .4 * e ** .5; k = max(1, int(.8 / s.passo)); r = np.convolve(np.pad(r, k, 'edge'), np.ones(2 * k + 1) / (2 * k + 1), 'valid')
        s.L = np.minimum.accumulate(r) - .012 * np.arange(len(r)) * s.passo; d = g.tri(lado, np.c_[s.p, s.L]); m = len(d) // 3; s.fim = min(len(d) - 2, m + int(np.argmax(d[m:] > 0)) + int(round(beico * e ** .5 / s.passo)))
        k = s.fim - int((beico + 1.5) / s.passo); s.L[k:] = s.L[k] - .012 * np.arange(len(s.L) - k) * s.passo      # quase plano até o lábio
        s.beico = beico * e ** .5; k = max(1, int(1.2 / s.passo)); s.L = np.convolve(np.pad(s.L, k, 'edge'), np.ones(2 * k + 1) / (2 * k + 1), 'valid')
    def cava(s, g, H):
        D, I = perto(s.p, *np.meshgrid(g.x, g.y, indexing='ij')); D = D.reshape(H.shape); I = I.reshape(H.shape); L, w = s.L[I], s.w[I]; e = s.e ** .5
        fundo = np.minimum(.95, .13 * w + .25) * e; fundo = fundo * (1 - .55 * suave(I, s.fim - 5 / s.passo, s.fim)); u = D / (w / 2)
        leito = L - fundo * (1 - np.clip(u, 0, 1) ** 2.4); marg = L + .34 * e * suave(D - w / 2, 0, .9 * e); viz = np.where(u < 1, leito, marg); a = 1 - suave(D, w * .5 + .8 * e, w * .95 + 2.6 * e); return H * (1 - a) + viz * a
    def agua(s):
        n = s.fim + 1; nn = np.c_[-s.t[:, 1], s.t[:, 0]]; U = np.linspace(-1, 1, 7); R = []; m = max(2, int(s.w[0] / 2 / s.passo))
        for i in range(-m, 0): x = i * s.w[0] * .56 / m; R.append((s.p[0] + s.t[0] * x, nn[0], s.w[0] * .56 * max(.12, math.sqrt(1 - (i / m) ** 2)), s.L[0], x, 0))
        q = max(1, int(1 / s.passo)); foam = np.clip(-np.gradient(s.L) / s.passo * 1.4 - .1, 0, 1)
        for i in range(n):
            if i % q == 0 or i == n - 1 or foam[i] > .15: R.append((s.p[i], nn[i], s.w[i] * .56, s.L[i], i * s.passo, max(foam[i], .8 * suave(i, n - 4 / s.passo, n))))
        r = .55 * s.e ** .5; a0 = R[-1]
        for t in (25, 50, 78): b = math.radians(t); R.append((a0[0] + s.t[n - 1] * r * math.sin(b), a0[1], a0[2] * .93, a0[3] - r * (1 - math.cos(b)), a0[4] + r * b, 1))
        V = np.array([[*(p + k * w_ * u), z] for p, k, w_, z, d, f in R for u in U]); F = np.array([(i * 7 + j, i * 7 + j + 1, (i + 1) * 7 + j + 1, (i + 1) * 7 + j) for i in range(len(R) - 1) for j in range(6)])[:, ::-1]
        fo = np.repeat([x[5] for x in R], 7)[:, None]; fo = fo * (1 - .4 * np.clip(ruido(np.c_[np.tile(U * 9, len(R)), np.repeat([x[4] / 5 for x in R], 7), np.zeros(len(fo))], 5) + .3, 0, 1))[:, None]; return V, F, np.array([.09, .42, .5]) * (1 - fo) + np.array([.82, .97, 1.]) * fo, np.array([[w_ * u, d] for p, k, w_, z, d, f in R for u in U])

# ---------- relevo do topo ----------
def pol_dist(X, Y, L):
    L = np.asarray(L, float); q = np.stack([X, Y], -1); D = np.full(X.shape, 9e9); Z = np.zeros(X.shape)
    for a, b in zip(L[:-1], L[1:]):
        d = b[:2] - a[:2]; t = np.clip(((q - a[:2]) @ d) / (d @ d), 0, 1); r = np.linalg.norm(q - a[:2] - t[..., None] * d, axis=-1); m = r < D; D[m] = r[m]; Z[m] = (a[2] + t * (b[2] - a[2]))[m]
    return D, Z

def relevo(g, c, lado0):
    X, Y = np.meshgrid(g.x, g.y, indexing='ij'); R = c['R']; q = np.stack([X.ravel(), Y.ravel(), 0 * X.ravel()], -1); s = c['seed']; N = lambda e, k, o=2: fbm(q / e, s + k, o).reshape(X.shape); m = c.get('morro', R * .06)
    dentro = suave(-lado0, 0, R * .4); H = m * N(R * .42, 3, 3) * (.35 + .65 * dentro) + m * .5 * dentro + min(.35, m * .12) * N(max(2.2, R * .09), 7) + c.get('ondula', .02 * R) * N(R * .7, 9)
    H = H + X * c.get('inclina', (0, 0))[0] + Y * c.get('inclina', (0, 0))[1]
    for x, y, r, h in c.get('morros', ()): H = H + h * np.exp(-((X - x) ** 2 + (Y - y) ** 2) / r ** 2)
    H = H - H[np.abs(lado0) < max(1, R * .04)].mean()
    for cx, cy, r, h, larg in c.get('niveis', ()):      # platôs e poços: degrau de rocha com contorno torto
        d = np.hypot(X - cx, Y - cy) - r - r * .22 * N(r * .6, 21) - r * .1 * N(r * .22, 22); H = H + h * suave(-d, -larg / 2, larg / 2)
    for L, w in c.get('rampas', ()):
        L = [(x, y, float(g.bi(H, [[x, y]])[0]) if z is None else z) for x, y, z in L]; D, Z = pol_dist(X, Y, L); a = 1 - suave(D + .5 * N(3, 25), w / 2, w / 2 + 2.2); H = H * (1 - a) + (Z + .15 * N(4, 26)) * a
    return H

def corpo(g, s, k, c):
    """Cone de rocha: centro, raio, fundo, desvio da ponta, perfil. z0 = topo próprio (saliência); sem z0 sobe até o relevo."""
    x, y, R, D = *k['c'], k['R'], k['D']; dx, dy = k.get('desvio', (0, 0)); z0 = k.get('z0'); t = np.clip(((z0 or 0) - g.z) / D, 0, 1.3); d = k.get('deg', 0); t1 = t
    if d: u = t * d; i = np.floor(u); f = u - i; t = t * .35 + (i + suave(f, .55, 1)) / d * .65
    t0 = k.get('reto', .16); S = np.where(t < 1, (1 - .1 * np.minimum(t, 1)) * (1 - np.clip((t - t0) / (1 - t0), 0, 1) ** k.get('p', 1.15)) ** k.get('q', .85), -(t - 1) * .8)
    cx = x + dx * t1 ** 1.3; cy = y + dy * t1 ** 1.3; r = np.sqrt((g.X - cx) ** 2 + (g.Y - cy) ** 2)
    f = (r - R * S * (1 + s * k.get('lob', .2))) * D / math.hypot(D, R) + c['asp'] * (.35 + .65 * suave(t1, 0, .2)) * np.where(t1 > .6, np.clip(1.6 - t1 * 1.6, 0, 1) , 1) ** .7
    if z0 is not None: f = smax(f, g.Z - z0 - c['asp'] * .5, min(1.6, R * .12))
    return f.astype(np.float32)

def cava_caverna(g, c, F):
    """Túnel de um lado ao outro, câmara e poço de luz. Devolve o volume novo e o campo da caverna."""
    k = c['caverna']; C = curva(k['linha'], .5); D, I = perto(C[:, :2], *np.meshgrid(g.x, g.y, indexing='ij')); D = D.reshape(F.shape[:2])[:, :, None]; z, w, h = [C[I, j].reshape(F.shape[:2])[:, :, None] for j in (2, 3, 4)]; n = g.ruido(5, 501) * .5 + g.ruido(2.4, 502) * .25; pis = .22 * g.ruido((6, 6, 60), 503)
    f = (np.sqrt((D / w) ** 2 + ((g.Z - z - .3 * h) / (.7 * h)) ** 2) - 1) * np.minimum(w, .7 * h) + n * 1.1; f = smax(f, z + pis - g.Z, .5)
    x, y, z, rx, ry, a = k['camara']; q = (np.sqrt(((g.X - x) / rx) ** 2 + ((g.Y - y) / ry) ** 2 + ((g.Z - z - .22 * a) / (.78 * a)) ** 2) - 1) * min(rx, .8 * a) + n * 2.2; q = smax(q, z + pis - g.Z, .5); f = smin(f, q, 1.5)
    px, py, r = k['poco']; q = np.sqrt((g.X - px) ** 2 + (g.Y - py) ** 2) - r - n * 1.3 - .25 * np.maximum(g.Z - (k['topo'] - 2), 0); q = smax(q, z + a * .6 - g.Z, 1); f = smin(f, q, 1.8); return smax(F, -f, .7), f

ICO = np.array([(-1, 1.618, 0), (1, 1.618, 0), (-1, -1.618, 0), (1, -1.618, 0), (0, -1, 1.618), (0, 1, 1.618), (0, -1, -1.618), (0, 1, -1.618), (1.618, 0, -1), (1.618, 0, 1), (-1.618, 0, -1), (-1.618, 0, 1)]) / 1.9
IF = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8), (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
def seixo(rr, s, alt, p):
    a = rr.uniform(0, 6.3); w = ICO * rr.uniform(.8, 1.15, (12, 1)) * [s * 1.25, s * .85, alt]; return np.c_[w[:, 0] * math.cos(a) - w[:, 1] * math.sin(a), w[:, 0] * math.sin(a) + w[:, 1] * math.cos(a), w[:, 2]] + p

# ---------- a peça ----------
def constroi(nome, c):
    T = time.time(); R = c['R']; e = R / 50; es = max(.3, e ** .5); seed = c['seed']; rios = []; B = []; cav = None; ld = None; H = None
    if 'corpos' in c:
        al = np.array([[k['c'][0] + sx * k['R'] * 1.4, k['c'][1] + sy * k['R'] * 1.4] for k in c['corpos'] for sx in (-1, 1) for sy in (-1, 1)] + [[k['c'][i] + k.get('desvio', (0, 0))[i] for i in (0, 1)] for k in c['corpos']])
        fundo = max(k['D'] * 1.05 - (k.get('z0') or 0) for k in c['corpos']); g = Grade([*al.min(0) - 3 * e, -fundo - 2 * e], [*al.max(0) + 3 * e, c.get('teto', R * .4)], c['voxel'])
    else: g = Grade(*c['caixa'], c['voxel']); fundo = c.get('fundo', 1e3)
    c['asp'] = R * (.075 * g.ruido(R * .36, seed + 40) + .04 * g.ruido((R * .15, R * .15, R * .3), seed + 41)); beico = c.get('beico', 1.5)
    if 'corpos' in c:
        lob = g.ruido((R * .85, R * .85, R * 1.6), seed + 42) + .45 * g.ruido((R * .36, R * .36, R * .8), seed + 43); lado = sal = None
        for k in c['corpos']:
            f = corpo(g, lob, k, c)
            if k.get('z0') is None: lado = f if lado is None else smin(lado, f, k.get('k', R * .16))
            else: sal = f if sal is None else smin(sal, f, R * .05)
        H = relevo(g, c, lado[:, :, int(np.argmin(np.abs(g.z)))])
        for pts in c.get('rios', ()): r = Rio(g, H, lado, pts, max(e, .35), beico); H = r.cava(g, H); rios.append(r)
        k = float(np.clip(R * .045, .22, 2.2)); F = smax((g.Z - H[:, :, None]) / np.sqrt(1 + np.hypot(*np.gradient(H, g.h)) ** 2)[:, :, None], lado, k)
        if sal is not None: F = smin(F, sal, R * .07)
        for x, y, z, a, b, cc in c.get('vaos', ()): F = smax(F, (1 - np.sqrt(((g.X - x) / a) ** 2 + ((g.Y - y) / b) ** 2 + ((g.Z - z) / cc) ** 2)) * min(a, b, cc) - c['asp'] * .6, R * .05)
        beiras = []
        for r in rios:      # lábio de pedra e as duas pedras que o seguram
            p, t, w, L = r.p[r.fim], r.t[r.fim], r.w[r.fim], r.L[r.fim]; ee = r.e ** .5; X = g.X - p[0]; Y = g.Y - p[1]; a = X * t[0] + Y * t[1]; b = -X * t[1] + Y * t[0]
            f = smax(smax(np.abs(b) - w / 2 - 1. * ee + .3 * c['asp'], a, .5 * ee), smax(g.Z - H[:, :, None], np.maximum(L - 1.5 * ee + .75 * a - g.Z, -a - 5.5 * ee - r.beico), .5 * ee), .5 * ee); F = smin(F, f, .5 * ee)
            for sg in (-1, 1): q = p + np.array([-t[1], t[0]]) * sg * (w / 2 + 1.25 * ee) - t * 1.3 * ee; beiras.append((*q, (1.35 if sg > 0 else 1.05) * ee, L + .1))
        if 'caverna' in c: F, cav = cava_caverna(g, c, F)
        for i, (x, y, r, z) in enumerate([(*q, None) for q in c.get('pedras', ())] + beiras):
            z = float(g.bi(H, [[x, y]])[0]) + r * .12 if z is None else z; rr = np.random.default_rng(seed * 7 + i); a = rr.uniform(0, 3.1); X = g.X - x; Y = g.Y - y; u = X * math.cos(a) + Y * math.sin(a); w = -X * math.sin(a) + Y * math.cos(a)
            F = smin(F, np.sqrt((u / 1.2) ** 2 + (w / .9) ** 2 + ((g.Z - z) / .85) ** 2) - r, .25 * r); B.append((x, y, z, r))
    else: F = np.array(np.broadcast_to(c['campo'](g, c), g.n), np.float32)
    for ax in range(3): sl = [slice(None)] * 3; sl[ax] = [0, -1]; F[tuple(sl)] = np.maximum(F[tuple(sl)], .1)
    v, q = maior(*rede(F, g)); v = alisa(v, q, 1); n0 = unit(alisa(nv(v, q), q, 4)); nz = n0[:, 2]; ru = lambda m, k, o=2: fbm(v / m, seed + k, o)
    # onde tem grama (gr > 0, em "metros" de sobra)
    gr = (nz - c.get('corte', .66) + .16 * ru(3.2 * es, 60)) / .16; mol = np.full(len(v), 9.); dc = np.full(len(v), 99.)
    if H is not None:
        hz = g.bi(H, v) - v[:, 2]; ld = g.tri(lado, v); pend = (.5 + 2.6 * np.clip(ru(6 * es, 61) + .15, 0, 1) + 2.2 * np.clip(ru(1.7 * es, 62, 1), 0, 1) ** 2) * 1.35 * es * c.get('franja', 1)
        fr = np.where((ld > -k * 2.2) & (nz > -.35), (pend - np.maximum(hz, 0)) / (.8 * es), -2); gr = np.maximum(gr, np.minimum(fr, (nz + .35) * 5))
    for r in rios:
        d, i = perto(r.p, v[:, 0], v[:, 1]); d = d - r.w[i] / 2; m = np.abs(v[:, 2] - r.L[i]) < 2.5 * es; gr = np.where(m | (i >= r.fim - 3 / r.passo) & (d < 1.5), np.minimum(gr, (d - .35 * es + .5 * es * ru(1.1 * es, 63)) / (.5 * es)), gr); mol = np.where(m, np.minimum(mol, d), mol)
    for x, y, z, r in B: d = np.linalg.norm((v - [x, y, z]) / [1.1, 1.1, 1.], axis=1) / r; gr = np.minimum(gr, (d - 1.12 + .3 * ru(r * .8, 64)) / .22 + 2.2 * suave(nz, .9, 1.) * (r > 1.6 * es) * (ru(9 * es, 65) > .1))
    piso = np.zeros(len(v))
    if cav is not None:     # dentro da caverna: só o jardim embaixo do poço tem grama
        dc = np.abs(g.tri(cav, v)); den = (dc < 1.2) & (hz > 1.5); px, py, pr = c['caverna']['poco']; j = np.minimum(gr, (pr * 1.75 - np.hypot(v[:, 0] - px, v[:, 1] - py) + 1.6 * ru(2.5, 68)) / .7); gr = np.where(den, np.where(v[:, 2] < c['caverna']['camara'][2] + 4, j, -3), gr); piso = np.where(den, suave(nz, .5, .85), 0)
    if H is not None: gr = np.where(hz < 1, np.minimum(gr, (.5 - ru(7.5 * es, 69)) / .1 + 9 * (1 - suave(-ld, 1.5 * es, 3 * es))), gr)     # laje de pedra aflorando no meio da grama
    for L, w in c.get('rampas', ()): D = pol_dist(v[:, 0], v[:, 1], [(x, y, 0) for x, y, _ in L])[0]; gr = np.where((hz < 1.5) & (nz > .6), np.maximum(gr, (w * .5 - D) / .5), gr)
    if c.get('sem_grama'): gr[:] = -9
    gr = np.clip(alisa(gr.clip(-3, 3), q, 2), -3, 3)
    # nada de grama embaixo de teto nem tufinho solto na parede
    o = malha('tmp', v, q); bv = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(o)
    if cav is None:
        for i in np.flatnonzero((gr > -1) & ((hz > 1.5 * es) if H is not None else (nz > .3))):
            if nz[i] > .2 and bv.ray_cast(Vector(v[i] + n0[i] * .05 * es), Vector((0, 0, 1)), R)[0]: gr[i] = -2
        gr = alisa(gr, q, 2)
    k_ = gr > 0; a = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]]); a = a[k_[a].all(1)]; l = rotulos(len(v), a); t = np.bincount(l, k_, len(v)) * g.h ** 2; gr = np.where(k_ & (t[l] < 9 * es ** 2), -1.5, gr)
    if H is not None: k_ = gr < .35; a = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]]); a = a[k_[a].all(1)]; l = rotulos(len(v), a); t = np.bincount(l, k_, len(v)) * g.h ** 2; gr = np.where(k_ & (t[l] < 7 * es ** 2), 1.5, gr); gr = alisa(gr, q, 1)       # fecha buraquinhos do tapete
    # rocha em lajes
    amp = (1 - suave(gr, -1.7, .4)) * suave(mol, .6 * es, 2.8 * es) * (1 - .9 * piso); p = v; esc = c.get('laje', 12 * e ** .6); tom = np.zeros(len(v)); fen = np.ones(len(v))
    th = np.array([bv.ray_cast(Vector(a - b * .02), Vector(-b))[3] or 99 for a, b in zip(v, n0)]); amp = amp * alisa(suave(th, esc * .25, esc * 1.1), q, 6)     # ponta fina quase não quebra
    for r in rios: a = np.linalg.norm(v - [*r.p[r.fim], r.L[r.fim]], axis=1); amp = amp * (.12 + .88 * suave(a, r.w[r.fim] * .5 + 1.2 * es, r.w[r.fim] * .5 + 4 * es))
    if cav is not None:
        for x, y, z, w, h in (c['caverna']['linha'][1], c['caverna']['linha'][-2]): amp = amp * (.15 + .85 * suave(np.linalg.norm(v - [x, y, z + h / 2], axis=1), 9, 16))      # bocas limpas
    for i, (m, ac, so, fe, pe) in enumerate(((1, .92, .11, .05, .6), (.4, .75, .09, .06, .4), (.17, .28, .03, .04, .22))):
        if esc * m < g.h * 2.2: break
        n = n0 if i == 0 else unit(alisa(nv(p, q), q, 2)); p, a, b = lajes(p, n, esc * m, seed + 70 + i * 9, amp, ac, so, fe); tom = tom + (a * 2 - 1) * pe; fen = np.minimum(fen, suave(b, 0, .1) * .5 + .5)
    est = np.sin((v[:, 2] + 1.6 * es * ru(7 * es, 66)) / (1.3 * es)); p = p + n0 * [1, 1, 0] * (est * .22 * es * amp)[:, None]
    if rios or cav is not None: cas = np.maximum((1 - suave(mol, 0, .8 * es)) * (gr < .5), piso * (gr < .3) * .7); a, b = celulas(v / (.75 * es), seed + 90); p = p + [0, 0, 1] * (cas * (.13 * es * (suave(b, 0, .45) - .35)))[:, None]; tom = np.where(mol < .5 * es, np.random.default_rng(seed).random(a.max() + 1)[a] * 1.6 - .5, tom)
    # as lajes se cruzam: refaz a pele por voxel (fechada, sem dobra) e traz os dados do vértice mais perto
    o = malha('tmp', p, q); m = o.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = g.h * .7; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='r'); p2 = verts(o.data).copy(); q2 = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', q2); bpy.data.objects.remove(o)
    p2, q = maior(p2, q2.reshape(-1, 4)); i = cKDTree(p).query(p2)[1]; p = p2; v, gr, tom, fen, est, mol, piso = [x[i] for x in (v, gr, tom, fen, est, mol, piso)]; gr = alisa(gr, q, 1); fen = alisa(fen, q, 1)
    # cor da rocha (multiplica a textura)
    frio = suave(-v[:, 2], fundo * .35, fundo * .95)[:, None]; kr = (.9 + .15 * tom + .06 * est + .1 * ru(R * .3, 50, 3)) * (.55 + .45 * fen); rgb = kr[:, None] * (np.array([1., .95, .88]) * (1 - frio) + np.array([.7, .78, .95]) * frio); a = np.clip(tom, -1, 1)[:, None]; rgb = rgb * (1 + a * np.array([.1, .02, -.1]))
    nn = alisa(nv(p, q), q, 1); mus = (suave(nn[:, 2], .3, .75) * .75 + suave(gr, -2.6, -.6) * .5 * (not c.get('sem_grama'))).clip(0, .8) * suave(ru(4 * es, 52) + .45, 0, .5) * c.get('musgo', 1); mus = np.where(mol < .6 * es, .12, mus * (1 - .6 * piso))[:, None]; mus = mus if H is None else mus * np.where(g.bi(H, v) - v[:, 2] < 1, .35, 1)[:, None]; rgb = rgb * (1 - mus) + np.array([.42, .66, .26]) * mus * (.8 + .3 * tom)[:, None]
    a = (1 - suave(mol, -.3, .5))[:, None]; rgb = rgb * (1 - a) + (.75 + .25 * tom)[:, None] * np.array([.95, .95, .9]) * a
    # grama: a mesma pele, estufada; some sob a rocha onde gr < 0
    e2 = min(1, es * 1.1, R * .11); fino = H is None and R < 2.5; e2 = R * .06 if fino else e2; esp = np.where(gr > 0, np.minimum(gr * 1.8, 1) * .26, np.maximum(gr, -1) * .4) * e2 + ((0 if fino else 1) * np.clip(1 - np.abs(gr - .8), 0, 1) * .16 + .05 * ru(1.6 * es, 67, 1) * (gr > .3)) * e2; pg = p + unit(alisa(nv(p, q), q, 3)) * esp[:, None]
    kg = .9 + .2 * ru(8 * es, 53, 3); s_ = suave(ru(13 * es, 54), -.1, .5)[:, None]; cg = kg[:, None] * (np.array([.92, 1., .8]) * (1 - s_) + np.array([1., .93, .62]) * s_); a = (suave(-gr, -1.2, .1) * .55)[:, None]; cg = cg * (1 - a) + np.array([.55, .62, .3]) * a; a = (1 - suave(mol, .2, 1.6 * es))[:, None] * .5; cg = cg * (1 - a) + np.array([.72, .62, .36]) * a
    for L, w in c.get('rampas', ()): D = pol_dist(v[:, 0], v[:, 1], [(x, y, 0) for x, y, _ in L])[0]; a = (1 - suave(D + 1.1 * es * ru(1.6 * es, 71), w * .2, w * .48))[:, None] * .8; cg = cg * (1 - a) + np.array([.8, .6, .36]) * a * kg[:, None]
    objs = []; mr = alisa((gr > .97).astype(float), q, 5) < .995; tr, tg = c['tri']
    def poe(P, C, manter, alvo, mat):
        a, f, usa = corta(P, q, manter)
        if len(f) < 12: return
        o = malha(nome + '_' + mat, a, f, [M(mat)], cor=C[usa]); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, alvo / tris(o)); m.use_collapse_triangulate = True; bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d'); objs.append(o)
    poe(p, rgb, mr, tr, 'rocha')
    if (gr > .3).any(): poe(pg, cg, gr > -.95, tg, 'grama')
    if len(objs) == 2:      # garante que toda ponta solta da grama morre dentro da rocha
        rk, gm = objs; bv = BVHTree.FromObject(rk, bpy.context.evaluated_depsgraph_get()); ed = np.sort(np.array([[a, b] for f in gm.data.polygons for a, b in f.edge_keys]), 1); u, k = np.unique(ed, axis=0, return_counts=True); co = verts(gm.data); fo = .16 * e2
        for i in np.unique(u[k == 1]):
            a, n, _, _ = bv.find_nearest(Vector(co[i]))
            if a and (Vector(co[i]) - a).dot(n) > -fo: co[i] = a - n * fo
        gm.data.vertices.foreach_set('co', co.ravel()); gm.data.update()
    if rios:                # seixos no leito e na margem (baixos: dá para andar por cima)
        bv = [BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()) for o in objs]; rr = np.random.default_rng(seed + 5); V, Fc, C = [], [], []
        for r in rios:
            for _ in range(int(c.get('seixos', 90) / len(rios))):
                i = rr.integers(0, max(1, r.fim - 4)); d = r.w[i] * .5 * (rr.uniform(0, .8) if rr.random() < .62 else rr.uniform(.8, 1.12)) * rr.choice([-1, 1]); x, y = r.p[i] + np.array([-r.t[i][1], r.t[i][0]]) * d; h = [h for h in (b.ray_cast(Vector((x, y, 60)), Vector((0, 0, -1))) for b in bv) if h[0]]
                if not h or (h := max(h, key=lambda a: a[0].z))[1].z < .85: continue
                s = rr.uniform(.22, .62) * es ** .7; Fc.append(IF + 12 * len(V)); V.append(seixo(rr, s, min(.32, s * .6), [x, y, h[0].z - .1])); C.append(np.tile(np.array([.95, .93, .88]) * rr.uniform(.6, 1.05), (12, 1)))
        objs.append(malha(nome + '_s', np.concatenate(V), np.concatenate(Fc), [M('rocha')], cor=np.concatenate(C)))
    o = junta_malha(nome, objs); acaba(o, c, e); objs = [o]
    if rios:
        A = [r.agua() for r in rios]; n = np.cumsum([0] + [len(a[0]) for a in A]); w = malha(nome + '_agua', np.concatenate([a[0] for a in A]), np.concatenate([a[1] + k for a, k in zip(A, n)]), [material('M_agua', cor='#ffffff', rug=.06)], cor=np.concatenate([a[2] for a in A])); u = np.concatenate([a[3] for a in A])
        li = np.empty(len(w.data.loops), np.int32); w.data.loops.foreach_get('vertex_index', li); w.data.uv_layers.new(name='UV').data.foreach_set('uv', u[li].astype(np.float32).ravel()); w.parent = o; objs.append(w); next(x for x in w.data.materials[0].node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Alpha'].default_value = .78
    print(nome, 'tris', [tris(x) for x in objs], round(time.time() - T, 1), 's'); return objs, rios

def junta_malha(nome, objs):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in objs]; bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = objs[0]; o.name = o.data.name = nome; return o

def tira_agulhas(o, lim):
    """Junta a aresta curta de cada triângulo-agulha (altura < lim e < 6% do lado) e apaga arestas sem face."""
    b = bmesh.new(); b.from_mesh(o.data)
    for _ in range(4):
        E = []; G = []; usa = set()
        for f in b.faces:
            L = sorted(f.edges, key=lambda x: x.calc_length()); l = L[-1].calc_length(); h = 2 * f.calc_area() / max(l, 1e-9)
            if h < lim and h < .06 * l:
                if L[0].calc_length() < .25 * l and not usa & set(L[0].verts): E.append(L[0]); usa |= set(L[0].verts)
                elif L[0].calc_length() >= .25 * l and len(L[-1].link_faces) == 2 and len({x.material_index for x in L[-1].link_faces}) == 1 and not usa & {v for x in L[-1].link_faces for v in x.verts}: G.append(L[-1]); usa |= {v for x in L[-1].link_faces for v in x.verts}
        if G: bmesh.ops.rotate_edges(b, edges=G)        # agulha sem aresta curta: vira a diagonal
        if not E and not G: break
        bmesh.ops.collapse(b, edges=E, uvs=False); bmesh.ops.dissolve_degenerate(b, dist=lim * .1, edges=b.edges[:]); bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3])
    bmesh.ops.delete(b, geom=[x for x in b.edges if not x.link_faces], context='EDGES'); bmesh.ops.delete(b, geom=[x for x in b.verts if not x.link_faces], context='VERTS'); b.to_mesh(o.data); b.free(); o.data.update()

def acaba(o, c, e):
    """Limpa triângulos degenerados, marca quinas da rocha, UV e sombra de contato."""
    me = o.data; b = bmesh.new(); b.from_mesh(me); bmesh.ops.dissolve_degenerate(b, dist=.004 * max(.3, min(1, e * 2)), edges=b.edges[:]); bmesh.ops.triangulate(b, faces=[f for f in b.faces if len(f.verts) > 3]); bmesh.ops.delete(b, geom=[f for f in b.faces if f.calc_area() < 1e-7], context='FACES'); bmesh.ops.delete(b, geom=[x for x in b.edges if not x.link_faces], context='EDGES'); bmesh.ops.delete(b, geom=[x for x in b.verts if not x.link_faces], context='VERTS'); b.to_mesh(me); b.free()
    if c['R'] <= 18: tira_agulhas(o, .02 * min(1, c['R'] / 6))
    n = len(me.polygons); mi = np.empty(n, np.int32); me.polygons.foreach_get('material_index', mi); eg = np.isin(mi, [i for i, m in enumerate(me.materials) if m.name == 'M_grama']); me.polygons.foreach_set('use_smooth', np.ones(n, bool)); me.set_sharp_from_angle(angle=math.radians(c.get('quina', 32)))
    ie = np.empty(len(me.loops), np.int32); me.loops.foreach_get('edge_index', ie); sh = np.empty(len(me.edges), bool); me.edges.foreach_get('use_edge_sharp', sh); L = np.repeat(eg, 3); sh[ie[L]] = False; me.edges.foreach_set('use_edge_sharp', sh)
    uv_caixa(o, 1); uv = me.uv_layers['UV'].data; a = np.empty(len(uv) * 2, np.float32); uv.foreach_get('uv', a); uv.foreach_set('uv', (a.reshape(-1, 2) / np.where(L, 5, max(3, min(9, 9 * (e * 2) ** .5)))[:, None]).astype(np.float32).ravel()); bpy.context.view_layer.update(); ao(o, max(.6, 8 * e ** .7), .6, 16)

# ---------- dados para o jogo ----------
def dados(nome, c, o, rios):
    T = time.time(); R = c['R']; e = R / 50; es = max(.35, e ** .5); rng = np.random.default_rng(c['seed'] + 99); b = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); r3 = lambda p: [round(float(x), 3) for x in p]
    co = verts(o.data); lo, hi = co.min(0), co.max(0); j = dict(raio=R, caixa=[r3(lo), r3(hi)], colisao=grade_colisao([o], 1. if R > 12 else .5 if R > 3 else .25))
    if 'corpos' not in c: return j
    cima = lambda x, y: b.ray_cast(Vector((x, y, hi[2] + 5)), Vector((0, 0, -1)))
    j['rios'] = [dict(linha=[r3((*r.p[i], r.L[i])) + [round(float(r.w[i]), 2)] for i in sorted({*range(0, r.fim, max(1, int(1.5 / r.passo))), r.fim})], largura=round(float(r.w[:r.fim].mean()), 2)) for r in rios]
    j['quedas'] = [dict(pos=r3((*r.p[r.fim], r.L[r.fim])), dir=r3((*r.t[r.fim], 0)), largura=round(float(r.w[r.fim]), 2)) for r in rios]
    cr = []; alvo = c.get('cristais', 4)        # cristais: por baixo, mais perto das pontas
    for _ in range(6000):
        if len(cr) >= alvo: break
        x, y = co[rng.integers(len(co))][:2] + rng.normal(0, R * .06, 2); h = b.ray_cast(Vector((x, y, lo[2] - 5)), Vector((0, 0, 1)))
        if h[0] is None or h[1].z > -.3 or h[0].z > lo[2] * .33 or rng.random() > (h[0].z / lo[2]) ** 1.2 + .1 or any((Vector(q['pos']) - h[0]).length < R * (.13 if len(cr) % 3 else .3) for q in cr): continue
        cr.append(dict(pos=r3(h[0]), normal=r3(h[1]), escala=round(float((.55 + .75 * rng.random() ** 1.5) * (1.7 if R > 40 else 1.05 if R > 12 else .5)), 2)))
    if cr:      # a rocha perto dos cristais pega o tom turquesa
        d = cKDTree([q['pos'] for q in cr]).query(co)[0]; a = np.empty(len(co) * 4, np.float32); o.data.color_attributes['Col'].data.foreach_get('color', a); a = a.reshape(-1, 4)[:, :3]; k = ((1 - suave(d, 0, R * .17)) * (co[:, 2] < lo[2] * .2) * .85)[:, None]; poe_cor(o.data, a * (1 - k) + (a.mean(1)[:, None] * [.45, 1.25, 1.35] + [0, .1, .12]) * k)
    j['cristais'] = cr; an = []; n = c.get('ancoras', 8); f0 = rng.uniform(0, 6.3)     # âncoras: ponte (de pé na borda) e cipó (na parede, logo abaixo da grama)
    for i in range(n):
        a = f0 + i * 2 * np.pi / n + rng.uniform(-.15, .15); d = np.array([math.cos(a), math.sin(a)]); tipo = 'ponte' if i % 2 == 0 else 'cipo'; s = R * 1.7
        if any(np.linalg.norm(r.p[r.fim] / np.linalg.norm(r.p[r.fim]) - d) < (r.w[r.fim] / 2 + 4 * es) / np.linalg.norm(r.p[r.fim]) for r in rios): continue
        while s > 0 and ((h := cima(*(d * s)))[0] is None or h[0].z < -R * .1): s -= .1
        if s <= 0: continue
        if tipo == 'ponte':
            for _ in range(60):
                h = cima(*(d * s)); m = cima(*(d * (s - .8 * es)))
                if h[0] and h[1].z > .92 and m[1].z > .9 and abs(m[0].z - h[0].z) < .5: an.append(dict(pos=r3(h[0]), dir=r3((*d, 0)), tipo=tipo)); break
                s -= .1
        else:
            z = cima(*(d * (s - .8 * es)))[0].z - rng.uniform(1, 3) * es; h = b.ray_cast(Vector((*(d * R * 2), z)), Vector((*-d, 0)))
            if h[0]: an.append(dict(pos=r3(h[0]), dir=r3((*d, 0)), tipo=tipo))
    j['ancoras'] = an; G = j['colisao']; Z = np.array([np.nan if x is None else x for x in G['topo']]).reshape(G['ny'], G['nx']); s = G['passo']; me = o.data; gi = [i for i, m in enumerate(me.materials) if m.name == 'M_grama']; P = []; cand = []; mb = 2. if R > 12 else 1.
    gz = np.nan_to_num(np.hypot(*np.gradient(Z, s)), nan=9.); ruim = np.argwhere(np.isnan(Z) | (gz >= (1.2 if R > 12 else 2.5))) * s         # plantio: pontos com raio livre, do maior para o menor
    for jy, ix in np.argwhere(gz < .46):
        dl = np.sqrt((((ruim - np.array([jy, ix]) * s) ** 2).sum(1)).min()); x, y = G['x0'] + ix * s + rng.uniform(-.3, .3) * s, G['y0'] + jy * s + rng.uniform(-.3, .3) * s; h = cima(x, y)
        if dl < mb + s * .5 or h[0] is None or h[1].z < .9063 or me.polygons[h[2]].material_index not in gi or h[0].z < -R * .35: continue
        dr = min([float(np.min(np.linalg.norm(r.p - [x, y], axis=1) - r.w / 2)) for r in rios] + [9.] + [math.hypot(x - a, y - b_) - r * 1.2 for a, b_, r in c.get('pedras', ())])
        if 'caverna' in c: dr = min(dr, math.hypot(x - c['caverna']['poco'][0], y - c['caverna']['poco'][1]) - c['caverna']['poco'][2] - 3)
        for L, w in c.get('rampas', ()): dr = min(dr, float(pol_dist(np.array([x]), np.array([y]), [(a, b_, 0) for a, b_, _ in L])[0][0]) - w / 2 + .5)
        if dr >= .8: cand.append((min(dl - mb * .5, dr, 9.) * rng.uniform(.8, 1), x, y, h[0].z))
    for d, x, y, z in sorted(cand, reverse=True):
        q = min([d] + [math.hypot(x - p['pos'][0], y - p['pos'][1]) - p['raio'] for p in P]); teto = [6, 4, 2.6, 1.8][min(3, len(P) // max(3, int(R / 7)))] * min(1, max(.45, e ** .4 * 1.1))
        if q >= max(.6 if R > 12 else .4, teto * .42) and len(P) < c.get('plantio', 150): P.append(dict(pos=r3((x, y, z)), raio=round(float(min(q, teto)), 2)))
    j['plantio'] = P
    if 'caverna' in c: j['caverna'] = dados_caverna(c, b, rng, r3)
    print(nome, 'dados', len(cr), 'cristais', len(an), 'âncoras', len(P), 'plantio', round(time.time() - T, 1), 's'); return j

def dados_caverna(c, b, rng, r3):
    k = c['caverna']; C = curva(k['linha'], 1.); L = []; dn, up = Vector((0, 0, -1)), Vector((0, 0, 1))
    for x, y, z, w, h in C:
        p = Vector((x, y, z + 2)); a = b.ray_cast(p, dn, 6)
        if a[0]: t = b.ray_cast(p, up, 60); L.append((a[0], t[0].z - a[0].z if t[0] else None))
    tem = [i for i, (p, a) in enumerate(L) if a is not None]; L = L[max(0, tem[0] - 2):tem[-1] + 3]; x, y, z, rx, ry, alt = k['camara']; pts = []
    for tipo, alvo in (('teto', 26), ('parede', 30), ('piso', 16)):
        n = 0
        for _ in range(3000):
            if n >= alvo: break
            p = L[rng.integers(len(L))][0] + Vector((0, 0, 2)) if rng.random() < .45 else Vector((x + rng.uniform(-.7, .7) * rx, y + rng.uniform(-.7, .7) * ry, z + 3)); a = rng.uniform(0, 6.3)
            d = Vector((rng.normal(0, .35), rng.normal(0, .35), 1 if tipo == 'teto' else -1)) if tipo != 'parede' else Vector((math.cos(a), math.sin(a), rng.uniform(-.1, .5))); h = b.ray_cast(p, d.normalized(), 30)
            if h[0] is None or h[1].dot(d) > 0 or (tipo == 'teto' and h[1].z > -.6) or (tipo == 'piso' and h[1].z < .8) or (tipo == 'parede' and abs(h[1].z) > .5) or any((Vector(q['pos']) - h[0]).length < 2.2 for q in pts) or (tipo == 'piso' and min((q[0] - h[0]).length for q in L) < 3): continue
            if math.hypot(h[0].x - k['poco'][0], h[0].y - k['poco'][1]) < k['poco'][2] * 1.8: continue
            v = b.ray_cast(h[0] + h[1] * .1, h[1], 40)[3] or 40; pts.append(dict(pos=r3(h[0]), normal=r3(h[1]), escala=round(float(min(1.6, .28 * v) * rng.uniform(.6, 1)), 2), tipo=tipo)); n += 1
    d = lambda i, m: [round(float(q), 3) for q in (C[i, :2] - C[m, :2]) / np.linalg.norm(C[i, :2] - C[m, :2])] + [0.]
    return dict(piso=[r3(p) + [None if a is None else round(a, 2)] for p, a in L], bocas=[dict(pos=r3(L[2][0]), dir=d(0, 4), largura=round(2 * C[0, 3], 1), altura=round(C[0, 4], 1)), dict(pos=r3(L[-3][0]), dir=d(-1, -5), largura=round(2 * C[-1, 3], 1), altura=round(C[-1, 4], 1), cachoeira=True)], camara=dict(centro=[x, y, round(z + alt / 2, 2)], piso=z, raio=[rx, ry], altura=alt), poco=dict(pos=[k['poco'][0], k['poco'][1], k['topo']], raio=k['poco'][2]), pontos=pts)

# ---------- receitas ----------
def bloco(rx, ry, rz, cz=0., n=.22, seed=0, mais=()):
    """Matacão: elipsoides com ruído, unidos."""
    def f(g, c):
        w = n * rx * (g.ruido(rx * .9, seed + 1) + .5 * g.ruido(rx * .45, seed + 2)); F = None
        for x, y, z, a, b, d in ((0, 0, cz, rx, ry, rz), *mais): q = (np.sqrt(((g.X - x) / a) ** 2 + ((g.Y - y) / b) ** 2 + ((g.Z - z) / d) ** 2) - 1) * min(a, b, d) + w; F = q if F is None else smin(F, q, rx * .15)
        return F
    return f

def agulhas(L, n=.14, seed=0, pot=.8, base=None):
    """L = [(x, y, z0, z1, raio, dx, dy)]: agulhas de z0 (grossa) até z1 (ponta), inclinadas. base = (raio, altura) de um montinho no pé."""
    def f(g, c):
        F = None; w = g.ruido((c['R'] * .5, c['R'] * .5, c['R'] * 1.2), seed + 1) + .5 * g.ruido((c['R'] * .22, c['R'] * .22, c['R'] * .5), seed + 2)
        for x, y, z0, z1, r, dx, dy in L:
            t = (g.Z - z0) / (z1 - z0); u = np.clip(t, 0, 1); q = np.sqrt((g.X - x - dx * u) ** 2 + (g.Y - y - dy * u) ** 2) - r * (.12 + .88 * (1 - u) ** pot) - n * r * w * (.4 + .6 * (1 - u)); D = abs(z1 - z0); q = smax(q * .95, np.maximum(-t, t - 1) * D, r * .12); F = q if F is None else smin(F, q, r * .25)
        if base: F = smin(F, (np.sqrt(((g.X) / base[0]) ** 2 + ((g.Y) / base[0]) ** 2 + ((g.Z - L[0][2]) / base[1]) ** 2) - 1) * base[1] + n * base[1] * w, c['R'] * .15)
        return F
    return f

def arco(g, c):
    a = np.linspace(-.06, 1.06, 60) * np.pi; P = np.stack([-11.5 * np.cos(a) * (1 + .1 * np.sin(a)), 2.2 * np.sin(a * 1.6), 12.5 * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8], 1); F = None
    w = 1.3 * g.ruido((5, 5, 6), 81) + .6 * g.ruido(2.2, 82)
    for p, t in zip(P, np.linspace(0, 1, 60)): q = np.sqrt((g.X - p[0]) ** 2 + ((g.Y - p[1]) / 1.25) ** 2 + ((g.Z - p[2]) * (1.12 if .25 < t < .75 else 1)) ** 2) - (2.3 + 2.2 * abs(2 * t - 1) ** 2.5 + .7 * math.exp(-((t - .36) / .1) ** 2)); F = q if F is None else np.minimum(F, q)
    for x, y, z, r in ((-13, 2, .5, 4.2), (12.5, -2.5, .2, 3.8), (15, 2, -.6, 2.4)): F = smin(F, np.sqrt((g.X - x) ** 2 + (g.Y - y) ** 2 + ((g.Z - z) / .8) ** 2) - r, 1.2)
    return smax(F + w, -1.6 - g.Z, .4)

def cascalho(nome, c):
    rr = np.random.default_rng(c['seed']); V, F, C = [], [], []
    for i in range(c['n']):
        a, d = rr.uniform(0, 6.3), c['R'] * rr.random() ** .7; s = c['tam'] * rr.uniform(.35, 1) * (1.15 - .6 * d / c['R']); F.append(IF + 12 * i); V.append(seixo(rr, s, s * rr.uniform(.55, .8), [d * math.cos(a), d * math.sin(a), s * .22])); C.append(np.tile(np.array([.95, .9, .84]) * rr.uniform(.6, 1.05), (12, 1)))
    V, C = np.concatenate(V), np.concatenate(C); a = (suave(V[:, 2], c['tam'] * .25, c['tam'] * .6) * .5)[:, None]; o = malha(nome, V, np.concatenate(F), [M('rocha')], cor=C * (1 - a) + np.array([.42, .66, .26]) * a); acaba(o, c, c['R'] / 50); return [o], []

PECAS = {
    # dois andares: platô alto de rocha a noroeste, rampa de terra, riacho grande que desce o degrau em corredeira e outro pelo norte
    'gigante_a': dict(seed=11, R=55, voxel=.65, tri=(24300, 13500), teto=26, morro=3.2, cristais=16, ancoras=16, plantio=170, seixos=300,
        corpos=[dict(c=(-6, 4), R=41, D=98, desvio=(6, -4), reto=.14, p=1.1, lob=.2), dict(c=(26, -16), R=26, D=58, desvio=(2, 2), lob=.26), dict(c=(-30, 22), R=21, D=46, desvio=(3, -3)), dict(c=(16, 27), R=20, D=66, desvio=(2, -4))],
        niveis=[(-17, 10, 24, 9.5, 2.6)], rampas=[([(29, 17, None), (0, 13, None)], 5)], morros=[(-24, 0, 9, 2.5), (30, -20, 9, 2.6), (18, 36, 8, 2)], pedras=[(-25, 19, 2.6), (-17, 19.5, 1.7), (8, -12, 2.1), (28, -4, 1.8), (-36, -12, 2.4), (20, 25, 2.2), (36, -24, 1.5)],
        rios=[[(-21, 14, 6), (-14, 4, 4.6), (-4, -8, 4.6), (4, -20, 5.5), (5, -32, 6), (12, -48, 6), (18, -80, 6)], [(-20, 27, 3.6), (-27, 33, 2.6), (-37, 38, 3), (-62, 58, 3)]]),
    # larga em degraus, varanda de rocha pendurada a leste, vão cavado ao sul, morro comprido no meio
    'gigante_b': dict(seed=27, R=45, voxel=.58, tri=(25000, 13000), teto=20, morro=3.6, cristais=14, ancoras=16, plantio=160, seixos=300,
        corpos=[dict(c=(0, 0), R=42, D=56, desvio=(-9, 5), deg=3, reto=.1, p=1.2, lob=.22), dict(c=(-24, 12), R=20, D=74, desvio=(3, -2), lob=.24), dict(c=(21, -9), R=20, D=46, desvio=(-2, 2)), dict(c=(41, -10), z0=-11, R=15, D=24, desvio=(-9, 2), lob=.3, reto=.05), dict(c=(-22, -31), z0=-19, R=11, D=20, desvio=(6, 6), lob=.3, reto=.05)],
        vaos=[(12, -43, -15, 17, 13, 7.5)], niveis=[(8, 13, 13, 4.2, 2.2), (-22, -14, 9, -2.2, 6)], rampas=[([(-15, 0, None), (3, 9, None)], 4.5)], morros=[(20, -14, 9, 3)], pedras=[(13, 19, 2.5), (6, 20, 1.6), (-27, 14, 2.2), (24, -20, 2.), (-6, -26, 1.7), (-32, -8, 1.4)],
        rios=[[(6, 13, 5), (-6, 13, 4), (-16, 8, 5), (-26, 4, 7), (-36, 1, 9), (-75, -8, 9)], [(14, 10, 3.4), (20, 18, 2.6), (20, 28, 3), (28, 62, 3)]]),
    # oca: enseada com rampa na borda oeste, túnel, câmara de 13 m com poço de luz e boca atrás da cachoeira a leste
    'gigante_c': dict(seed=43, R=50, voxel=.55, tri=(40500, 14000), teto=22, morro=3, cristais=16, ancoras=14, plantio=150, seixos=200, beico=5.2,
        corpos=[dict(c=(0, 0), R=44, D=62, desvio=(6, 3), reto=.32, p=1.25, lob=.16), dict(c=(-18, -20), R=24, D=84, desvio=(4, 6), reto=.2), dict(c=(24, 16), R=22, D=52, desvio=(-3, -2), reto=.3), dict(c=(43, 2), z0=-13.2, R=8.5, D=16, desvio=(-8, 0), lob=.15, reto=.05)],
        niveis=[(-33, 9, 13, -10.8, 2.4)], rampas=[([(-5, -29, None), (-18, -20, -2.8), (-26, -8, -7), (-28, 3, -10.4), (-28, 8, -10.6)], 5)], morros=[(2, 0, 17, 5.5), (-14, 30, 10, 2.5)], pedras=[(14, 21, 2.4), (-20, -28, 2.2), (-8, 26, 1.8), (26, -26, 2.6), (13, -21, 1.6), (-8, 10, 1.5)],
        caverna=dict(linha=[(-30, 10, -10.5, 4, 5.6), (-20, 8, -10.8, 3.6, 5.6), (-13, 4, -12.2, 3.4, 5.2), (-6, 1, -13.3, 4, 6), (5, 0, -13.5, 4.5, 7), (15, 2, -13.4, 4, 6), (24, 4, -13.2, 3.5, 5.2), (33, 3, -13, 4, 5.8), (44, 2, -13, 5.6, 7), (56, 1, -13, 7, 8)], camara=(5, 0, -13.5, 15, 13, 14.5), poco=(2, 2, 3.8), topo=5),
        rios=[[(20, -22, 5), (24, -14, 4), (30, -6, 4.4), (38, 0, 5.4), (47, 1.8, 6), (74, 1.5, 6)]]),
    'media_a': dict(seed=52, R=18, voxel=.36, tri=(9800, 4200), teto=10, morro=1.6, cristais=7, ancoras=8, plantio=45, corpos=[dict(c=(0, 0), R=16.5, D=62, desvio=(5, 3), reto=.2, p=1., q=.8), dict(c=(8, 7), R=9, D=30, desvio=(1, 1)), dict(c=(-14, -11), z0=-14, R=7.5, D=24, desvio=(8, 6), reto=.05)], niveis=[(-5, 4, 7.5, 3, 1.6)], rampas=[([(8, -8, None), (-2, 0, None)], 3)], pedras=[(-8, 7, 1.4), (5, 8, 1.)]),
    'media_b': dict(seed=61, R=28, voxel=.42, tri=(8300, 4500), teto=12, morro=2.4, cristais=7, ancoras=10, plantio=80, seixos=130, corpos=[dict(c=(0, 0), R=25, D=26, desvio=(4, -3), deg=3, reto=.06, p=1.3, lob=.25), dict(c=(-13, 8), R=12, D=33, desvio=(3, -2)), dict(c=(21, 9), z0=-6.5, R=9, D=15, desvio=(-5, -2), reto=.05)], niveis=[(-8, 5, 9.5, 3.6, 1.8)], rampas=[([(10, 10, None), (-3, 7, None)], 3.4)], pedras=[(-11, 10, 1.7), (12, -10, 1.3), (-16, -9, 1.2)],
        rios=[[(-9, 5, 3.6), (-7, -3, 2.6), (0, -10, 2.8), (2, -18, 3), (6, -42, 3)]]),
    'media_c': dict(seed=73, R=25, voxel=.42, tri=(10200, 4400), teto=11, morro=2.2, cristais=8, ancoras=10, plantio=70, corpos=[dict(c=(-11, -2), R=13.5, D=47, desvio=(-3, 2), p=1.05, k=6), dict(c=(12, 3), R=12.5, D=32, desvio=(4, 0), p=1.1, k=5), dict(c=(1, 1), R=9, D=11, desvio=(0, 0), k=5)], morros=[(-12, -2, 7, 3.), (13, 4, 6, 1.6)], pedras=[(-14, 3, 1.6), (15, -1, 1.2), (3, 2, .9)]),
    'media_d': dict(seed=88, R=21, voxel=.36, tri=(8600, 4200), teto=12, morro=1.8, cristais=7, ancoras=8, plantio=55, seixos=120, inclina=(.13, .03), corpos=[dict(c=(0, 0), R=18.5, D=42, desvio=(19, 5), reto=.12, p=1.05, lob=.24), dict(c=(8, -7), R=10, D=24, desvio=(8, -2)), dict(c=(-13, 4), z0=-9, R=8, D=14, desvio=(8, 1), reto=.05)], pedras=[(11, 2, 1.7), (8, 6, 1.1), (-4, 8, 1.)],
        rios=[[(8, 1, 3.4), (2, -3, 2.5), (-6, -3, 2.8), (-12, -5, 3), (-36, -8, 3)]]),
    'pequena_a': dict(seed=101, R=10, voxel=.17, tri=(2500, 1300), morro=.9, cristais=3, ancoras=5, plantio=16, corpos=[dict(c=(0, 0), R=9.5, D=15, desvio=(1, 1), lob=.24)], pedras=[(-3, 2, .8)]),
    'pequena_b': dict(seed=114, R=6, voxel=.14, tri=(2700, 1000), morro=.5, cristais=3, ancoras=4, plantio=9, corpos=[dict(c=(0, 0), R=5.6, D=23, desvio=(-1.5, 1), p=1., reto=.1), dict(c=(2, 2), R=3, D=11)]),
    'pequena_c': dict(seed=127, R=9, voxel=.16, tri=(2300, 1400), morro=.8, cristais=3, ancoras=5, plantio=14, corpos=[dict(c=(0, 0), R=8.6, D=7, desvio=(1.5, -1), deg=2, lob=.3, p=1.4), dict(c=(-3, 1), R=4, D=10)], pedras=[(3, -2, .7)]),
    'pequena_d': dict(seed=139, R=8, voxel=.15, tri=(2600, 1200), morro=.8, cristais=4, ancoras=4, plantio=12, corpos=[dict(c=(-3.2, 0), R=5, D=16, desvio=(-1, .5), k=2.), dict(c=(4, .8), R=4.2, D=10, desvio=(1.2, 0), k=2.)]),
    'pequena_e': dict(seed=146, R=7, voxel=.14, tri=(2600, 1200), morro=.6, cristais=3, ancoras=4, plantio=11, inclina=(.14, 0), corpos=[dict(c=(0, 0), R=6.4, D=13, desvio=(6.5, 1), lob=.26)], pedras=[(2, 1.5, .7)]),
    'pequena_f': dict(seed=158, R=4.4, voxel=.1, tri=(2400, 1000), morro=.5, cristais=2, ancoras=3, plantio=5, corpos=[dict(c=(0, 0), R=4.1, D=8.5, desvio=(.5, -.8), lob=.28, reto=.22)]),
    'arco_a': dict(seed=203, R=16, voxel=.3, tri=(4400, 1500), caixa=([-19.5, -9, -2.4], [20, 9, 18]), campo=arco, corte=.72, laje=4.2),
    # pedras soltas que flutuam (origem no centro)
    'pedra_a': dict(seed=301, R=2.2, voxel=.11, tri=(590, 0), caixa=([-3, -3, -3.6], [3, 3, 2.6]), campo=bloco(1.9, 1.5, 1.5, .5, seed=1, mais=[(.2, .1, -1, 1., .9, 1.7)]), corte=9, laje=1.7, musgo=1.2),
    'pedra_b': dict(seed=302, R=1.5, voxel=.08, tri=(560, 0), caixa=([-2.1, -2.1, -2.8], [2.1, 2.1, 1.9]), campo=bloco(1.05, .95, 1.7, -.2, seed=5), corte=9, laje=1.2, musgo=1.),
    'pedra_c': dict(seed=303, R=1.1, voxel=.06, tri=(480, 0), caixa=([-1.6, -1.6, -1.4], [1.6, 1.6, 1.3]), campo=bloco(1.05, .75, .7, 0, seed=9), corte=9, laje=.95, musgo=.8),
    'pedra_d': dict(seed=304, R=.7, voxel=.04, tri=(360, 0), caixa=([-1, -1, -1.1], [1, 1, .9]), campo=bloco(.55, .5, .7, -.05, seed=13), corte=9, laje=.62, musgo=.6),
    # matacões de chão (z = 0 é o chão; a base fica enterrada), com tapete de grama por cima
    'pedra_e': dict(seed=311, R=4.6, voxel=.15, tri=(560, 240), caixa=([-6.5, -6, -1.2], [6.5, 6, 5.4]), campo=bloco(4, 3.1, 3, .7, seed=21, mais=[(2.6, 1.8, .3, 2.2, 1.9, 1.7)]), corte=.8, laje=2.7),
    'pedra_f': dict(seed=312, R=3, voxel=.11, tri=(500, 200), caixa=([-4.4, -4.2, -1], [4.4, 4.2, 4.6]), campo=bloco(2.4, 2., 2.7, .8, seed=25), corte=.8, laje=1.9),
    'pedra_g': dict(seed=313, R=2, voxel=.08, tri=(420, 150), caixa=([-3, -2.8, -.7], [3, 2.8, 2.4]), campo=bloco(1.9, 1.4, 1.1, .3, seed=29), corte=.82, laje=1.4),
    'pedra_h': dict(seed=314, R=1.1, voxel=.05, tri=(330, 110), caixa=([-1.7, -1.6, -.45], [1.7, 1.6, 1.4]), campo=bloco(1., .85, .75, .15, seed=33), corte=.82, laje=.85),
    'lasca_a': dict(seed=321, R=4, voxel=.17, tri=(1700, 0), caixa=([-5.5, -5.5, -1.6], [6, 5.5, 16.5]), campo=agulhas([(0, 0, -1.4, 15.3, 2.5, 1.6, .5), (-2., 1.2, -1.4, 8.2, 1.7, -1., .6), (1.6, -1.7, -1.4, 5.4, 1.5, .8, -.8)], seed=41, pot=.75), corte=9, laje=2.8),
    'lasca_b': dict(seed=322, R=3.4, voxel=.14, tri=(1360, 0), caixa=([-4.5, -4.5, -1.4], [5, 4.5, 11.5]), campo=agulhas([(0, 0, -1.2, 10.4, 2.1, -1., .8), (1.9, .6, -1.2, 6.6, 1.5, 1.2, .2)], seed=45, pot=.65), corte=9, laje=2.3),
    'lasca_c': dict(seed=323, R=2.6, voxel=.1, tri=(1020, 0), caixa=([-3.6, -3.6, -1.1], [3.8, 3.6, 7]), campo=agulhas([(0, 0, -1, 6.2, 1.5, .9, .3), (-1.2, .5, -1, 3.6, 1.1, -.7, .2), (.5, -1.2, -1, 2.5, 1., .2, -.5)], seed=49, pot=.75), corte=9, laje=1.7),
    'cascalho_a': dict(seed=331, R=1.7, n=16, tam=.42, faz=cascalho, quina=40), 'cascalho_b': dict(seed=332, R=1.1, n=11, tam=.2, faz=cascalho, quina=40),
    # de caverna: estalactite presa em z = 0 e descendo; estalagmite em pé em z = 0
    'estalactite_a': dict(seed=341, R=1.6, voxel=.075, tri=(850, 0), caixa=([-2.2, -2.2, -5.4], [2.2, 2.2, .6]), campo=agulhas([(0, 0, .35, -4.9, .75, .2, .1), (.95, .3, .35, -2.9, .5, .1, 0), (-.7, .75, .35, -2.1, .5, -.1, .1), (-.4, -.9, .35, -1.5, .42, 0, 0)], seed=51, n=.2, pot=.8, base=(1.2, .75)), corte=9, laje=.6, musgo=.4, quina=50),
    'estalactite_b': dict(seed=342, R=1, voxel=.05, tri=(550, 0), caixa=([-1.4, -1.4, -3.3], [1.4, 1.4, .5]), campo=agulhas([(0, 0, .3, -2.9, .46, -.1, .1), (.55, -.35, .3, -1.5, .32, 0, 0)], seed=55, n=.2, base=(.75, .5)), corte=9, laje=.45, musgo=.4, quina=50),
    'estalactite_c': dict(seed=343, R=2.4, voxel=.085, tri=(1000, 0), caixa=([-3.1, -2, -3.1], [3.1, 2, .6]), campo=agulhas([(-1.8, 0, .35, -2.6, .5, 0, 0), (-.8, .3, .35, -1.7, .42, 0, 0), (.1, -.1, .35, -2.3, .5, 0, .1), (1.1, .2, .35, -1.4, .42, 0, 0), (1.9, -.1, .35, -2, .44, .1, 0)], seed=59, n=.2, base=(1.95, .6)), corte=9, laje=.6, musgo=.4, quina=50),
    'estalagmite_a': dict(seed=351, R=1.5, voxel=.07, tri=(750, 0), caixa=([-2.1, -2.1, -.6], [2.1, 2.1, 3.9]), campo=agulhas([(0, 0, -.35, 3.3, .8, .1, 0), (.9, .4, -.35, 1.8, .55, .1, .1), (-.7, .7, -.35, 1.1, .5, 0, 0)], seed=61, n=.2, base=(1.6, .5)), corte=9, laje=.7, musgo=.6, quina=50),
    'estalagmite_b': dict(seed=352, R=.9, voxel=.045, tri=(420, 0), caixa=([-1.3, -1.3, -.4], [1.3, 1.3, 1.9]), campo=agulhas([(0, 0, -.25, 1.6, .5, 0, 0), (.5, -.3, -.25, .8, .35, 0, 0)], seed=65, n=.2, base=(1., .32)), corte=9, laje=.5, musgo=.6, quina=50),
}
PARTE = os.path.join(SAIDA, 'ilhas_partes'); os.makedirs(PARTE, exist_ok=True); os.makedirs(os.path.join(SAIDA, 'fotos'), exist_ok=True)

_foto = foto
def foto(n, *a):
    f = os.environ.get('SO_FOTO')
    if not f or any(n.endswith(x) for x in f.split(',')): _foto(n, *a)

def fotos(nome, c, o, j):
    lo, hi = verts(o.data).min(0), verts(o.data).max(0); m = (lo + hi) / 2; t = np.linalg.norm(hi - lo); d = max(np.hypot(*(hi - lo)[:2]) * .98, (hi - lo)[2] * 1.62); am = 16
    foto(f'ilhas_{nome}_lado', (m[0] + d * .32, m[1] - d * .95, m[2] + d * .2), m, 800, 600, am)
    if 'corpos' not in c: return
    foto(f'ilhas_{nome}_baixo', (m[0] - d * .75, m[1] - d * .8, lo[2] - d * .12), m, 800, 500, am); foto(f'ilhas_{nome}_cima', (m[0] + d * .3, m[1] - d * .5, hi[2] + d * .42), (m[0], m[1], 0), 800, 500, am)
    b = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); z = lambda x, y: b.ray_cast(Vector((x, y, hi[2] + 5)), Vector((0, 0, -1)))[0]; R = c['R']; P = c.get('pe') or [(R * .5, -R * .45, 0, 0)]
    for r in j.get('rios', ()): L = r['linha']; a = L[int(len(L) * .55)]; f = L[-1]; n = np.array([f[1] - a[1], a[0] - f[0]]); n = n / np.linalg.norm(n) * (a[3] / 2 + 2.5); P = P + [(a[0] + n[0], a[1] + n[1], f[0], f[1])]
    if 'caverna' in j:
        k = j['caverna']; L = [Vector(p[:3]) for p in k['piso']]; q = Vector(k['camara']['centro']); lz = []
        for p in k['pontos'][::5]: l = bpy.data.lights.new('l', 'POINT'); l.energy = 420; l.color = (.25, .9, 1); l.shadow_soft_size = .3; ob = bpy.data.objects.new('l', l); bpy.context.collection.objects.link(ob); ob.location = Vector(p['pos']) + Vector(p['normal']) * .8; lz.append(ob)
        up = Vector((0, 0, 1.7)); n = len(L); bo = k['bocas']; a, b2 = Vector(bo[0]['pos']), Vector(bo[1]['pos']); da, db = Vector(bo[0]['dir']), Vector(bo[1]['dir'])
        foto(f'ilhas_{nome}_gruta0', Vector((*c['rampas'][0][0][3][:2], b.ray_cast(Vector((*c['rampas'][0][0][3][:2], hi[2] + 5)), Vector((0, 0, -1)))[0].z + 2.2)), a + up, 800, 450, am, 22); foto(f'ilhas_{nome}_gruta1', L[int(n * .3)] + up, L[int(n * .62)] + up * 1.8, 800, 450, am, 18); foto(f'ilhas_{nome}_gruta2', q + Vector((9, -5, -q.z + k['camara']['piso'] + 1.9)), (k['poco']['pos'][0], k['poco']['pos'][1], k['camara']['piso'] + 9), 800, 600, am, 16); foto(f'ilhas_{nome}_gruta3', b2 + db * 30 + Vector((14, -16, 6)), b2, 800, 450, am, 28); foto(f'ilhas_{nome}_gruta4', L[int(n * .8)] + up, b2 + up, 800, 450, am, 20)
        for ob in lz: bpy.data.objects.remove(ob)
    for i, (x, y, a, b_) in enumerate(P[:3]):
        h = z(x, y); k = z(a, b_)
        if h: foto(f'ilhas_{nome}_pe{i}', (x, y, h.z + 1.7), (a, b_, (k.z if k else h.z) + .6), 800, 450, am, 24)

def faz(nome):
    limpa(); c = PECAS[nome]; objs, rios = c.get('faz', constroi)(nome, c); j = dados(nome, c, objs[0], rios)
    json.dump(j, open(os.path.join(PARTE, nome + '.json'), 'w')); bpy.ops.wm.save_as_mainfile(filepath=os.path.join(PARTE, nome + '.blend'), compress=True)
    if not os.environ.get('SEM_FOTO'): fotos(nome, c, objs[0], j)

def junta():
    limpa(); J = {}; objs = []; med = []
    for n in PECAS:
        with bpy.data.libraries.load(os.path.join(PARTE, n + '.blend')) as (de, para): para.objects = [o for o in de.objects if o.startswith(n)]
        for o in para.objects: bpy.context.collection.objects.link(o)
        r = next(o for o in para.objects if o.name == n); objs.append(r); J[n] = json.load(open(os.path.join(PARTE, n + '.json')))
    for m in bpy.data.materials[:]:     # um material só por nome
        b = m.name.split('.')[0]
        if b != m.name: m.user_remap(bpy.data.materials[b])
    bpy.context.view_layer.update()
    for r in objs: t = [r, *r.children]; med.append((r.name, sum(tris(o) for o in t), J[r.name]['caixa'])); 
    json.dump(J, open(os.path.join(SAIDA, 'ilhas.json'), 'w'), separators=(',', ':')); exporta('ilhas', objs)
    for n, t, (a, b) in med: print(f'{n:15} {t:6} tris  {b[0] - a[0]:.0f} x {b[1] - a[1]:.0f} x {b[2] - a[2]:.0f} m')

def folha():
    from PIL import Image, ImageDraw
    N = list(PECAS); w, h, k = 320, 240, 6; im = Image.new('RGB', (w * k, h * ((len(N) + k - 1) // k)))
    for i, n in enumerate(N): a = Image.open(os.path.join(SAIDA, 'fotos', f'ilhas_{n}_lado.png')).convert('RGB').resize((w, h)); ImageDraw.Draw(a).text((6, 5), n, fill=(20, 20, 20)); im.paste(a, (w * (i % k), h * (i // k)))
    im.save(os.path.join(SAIDA, 'fotos', 'ilhas_folha.png'))

if __name__ == '__main__':
    A = sys.argv[1:]
    for n in A or PECAS:
        if n in PECAS: faz(n)
    if not A or 'junta' in A: junta(); folha()
