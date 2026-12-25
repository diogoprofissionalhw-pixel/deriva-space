"""Vegetação de Alísia -> plantas.glb. Uso: plantas.py [fotos|longe] [peça ...] (sem peça: todas + GLB).
Cada peça: raiz vazia com o nome + uma malha por material. UV = textura; Vento (TEXCOORD_1): u = quanto
balança (0 no pé, 1 na ponta), v = fase por galho/tufo. Hera e raízes: a pedra fica em +Y, a frente é -Y."""
import sys, time
from comum import *

TAU = 2 * math.pi; UP = np.array([0, 0, 1.])
def nz(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def A(*x): return np.array(x, float)
def polar(a, r=1., z=0.): return A(math.cos(a) * r, math.sin(a) * r, z)
def mist(a, b, t): return a * (1 - t) + b * t

BRILHO = {'brilho_azul': '#1fd6e0', 'brilho_magenta': '#ff48b4', 'brilho_laranja': '#ffa024', 'cristal': COR['cristal']}  # o GLB só leva a cor de base pelo `Col`
def mat(n):
    if n in ('casca', 'folha', 'grama', 'cristal'): return M(n)
    if n == 'petala': return material('M_petala', cor='#ffffff', rug=.5, dupla=True)
    c = BRILHO[n]
    return material('M_' + n, cor='#ffffff', rug=.4, brilho=c, forca=.9)

class Peca:
    """Junta geometria por material, com tudo por vértice (emendas = vértices repetidos)."""
    def __init__(s, nome, seed): s.nome, s.rng, s.d, s.extra = nome, np.random.default_rng(seed), {}, {}
    def poe(s, m, V, F, N, UV, C, W):
        d = s.d.setdefault(m, dict(V=[], F=[], N=[], UV=[], C=[], W=[], n=0)); k = len(V)
        d['F'] += [tuple(int(i) + d['n'] for i in f) for f in F]; d['n'] += k
        for q, x, w in (('V', V, 3), ('N', nz(N), 3), ('UV', UV, 2), ('C', C, 3), ('W', W, 2)): d[q].append(np.broadcast_to(np.asarray(x, float), (k, w)))
    def fim(s, sombra=0):
        raiz = bpy.data.objects.new(s.nome, None); bpy.context.collection.objects.link(raiz)
        for m, d in s.d.items():
            c = {q: np.concatenate(d[q]) for q in ('V', 'N', 'UV', 'C', 'W')}
            o = malha(f'{s.nome}_{m}', c['V'], d['F'], [mat(m)], cor=c['C']); me = o.data
            li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
            for n, q in (('UV', 'UV'), ('Vento', 'W')): me.uv_layers.new(name=n).data.foreach_set('uv', c[q][li].astype(np.float32).ravel())
            me.uv_layers.active_index = 0
            if sombra and m == 'casca': bpy.context.view_layer.update(); ao(o, sombra, .5, 16)
            me.normals_split_custom_set_from_vertices([tuple(x) for x in c['N']]); o.parent = raiz
        for k, v in s.extra.items(): raiz[k] = v
        bpy.context.view_layer.update(); return raiz

# ---------- curvas e tubos ----------
def curva(P, n):
    """Catmull-Rom pelos pontos, n amostras a passo igual."""
    P = np.asarray(P, float); Q = np.r_[[2 * P[0] - P[1]], P, [2 * P[-1] - P[-2]]]; r = []
    for i in range(len(P) - 1):
        a, b, c, d = Q[i:i + 4]; t = np.linspace(0, 1, 16, endpoint=False)[:, None]
        r.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3))
    r = np.concatenate(r + [P[-1:]]); return passo(r, np.linspace(0, 1, n))
def compr(p): return np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
def passo(p, t):
    s = compr(p); return np.stack([np.interp(np.asarray(t) * s[-1], s, p[:, k]) for k in range(3)], -1)
def treme(p, amp, freq, seed, pontas=(0, 0)):
    """Ondula a curva sem mexer no começo (e no fim, se pontas[1] = 0)."""
    t = compr(p); L = t[-1]; k = np.minimum(1, (t / L) * 4 + pontas[0]) * np.minimum(1, (1 - t / L) * 4 + pontas[1])
    return p + np.stack([ruido(np.c_[t * freq, t * 0 + i * 7.7, t * 0 + .5], seed + i) for i in range(3)], -1) * (amp * k)[:, None]
def quadros(P, ref=None):
    T = nz(np.gradient(P, axis=0)); r = np.asarray(ref if ref is not None else (A(1, 0, 0) if abs(T[0][2]) > .6 else UP), float); B = []
    for t in T: r = nz(r - t * (r @ t)); B.append(r)
    B = np.array(B); return T, B, np.cross(T, B)

def cor_casca(p, V, N, g=1., musgo=.5):
    k = (.93 + .22 * fbm(V * .9, 5, 3)) * g; c = k[:, None] * A(1, .97, .92)
    m = np.clip(suave(N[:, 2], .15, .85) * .8 + suave(fbm(V * .55, 9, 3), -.1, .35) * .75, 0, 1)[:, None] * musgo
    return c * (1 - m) + k[:, None] * A(.62, .95, .4) * m

def tubo(p, P, R, lados=6, ang=None, giro=0., ref=None, tile=1.4, cor=None, musgo=.5, sulco=.12, vento=(0, 0, 0.), tampa=(0, 0), pai=None, m='casca', tinta=(1, 1, 1)):
    """R: raio por anel (n,) ou por anel e lado (n, lados). vento = (u no começo, u no fim, fase)."""
    P = np.asarray(P, float); n = len(P); R = np.asarray(R, float); s = compr(P); T, B, Q = quadros(P, ref); ang = np.arange(lados) / lados * TAU if ang is None else np.asarray(ang)
    if R.ndim < 2:
        f = p.rng.random() * 9; q = np.stack([np.cos(ang), np.sin(ang)], -1) * 1.3 + f
        rel = np.stack([ruido(np.c_[q, np.full(lados, s[i] * .35 / max(R.max(), .05) ** .5)], 3) for i in range(n)]); R = R[:, None] * (1 + sulco * 1.6 * rel)
    th = ang[None] + np.broadcast_to(giro, (n,))[:, None]; V = P[:, None] + R[..., None] * (np.cos(th)[..., None] * B[:, None] + np.sin(th)[..., None] * Q[:, None])
    dT = np.roll(V, -1, 1) - np.roll(V, 1, 1); dS = np.gradient(V, axis=0); N = nz(np.cross(dT, dS)); fora = V - P[:, None]; N = np.where(np.linalg.norm(np.cross(dT, dS), axis=-1, keepdims=True) < 1e-9, nz(fora + T[:, None] * 1e-3), N); N = N * np.where((N * fora).sum(-1, keepdims=True) < 0, -1, 1)
    mr = R.mean(1); k = max(1, round(TAU * mr.max() / tile)); esc = np.maximum(TAU * mr / k, tile * .35); v = np.r_[0, np.cumsum(np.diff(s) * 2 / (esc[1:] + esc[:-1]))]
    if pai is not None:  # perto do galho de origem a luz segue a superfície do pai: a emenda some
        c, r = pai; d = np.linalg.norm(V[:, :, None] - c[None, None], axis=-1); i = d.argmin(-1); D = d.min(-1); a = suave(1.6 - D / np.maximum(r[i], 1e-3), 0, .9)[..., None]; N = nz(N * (1 - a) + nz(V - c[i]) * a)
    ix = np.r_[np.arange(lados), 0]; V, N = V[:, ix], N[:, ix]; h = np.r_[ang / TAU * k, k + ang[0] / TAU * k]
    UV = np.stack([np.broadcast_to(h, (n, lados + 1)), np.broadcast_to(v[:, None], (n, lados + 1))], -1)
    VV, NN, UU = V.reshape(-1, 3), N.reshape(-1, 3), UV.reshape(-1, 2)
    c = (cor(VV, NN) if cor else cor_casca(p, VV, NN, 1, musgo)) * A(*tinta)
    u = np.repeat(vento[0] + (vento[1] - vento[0]) * (s / s[-1]) ** 1.5, lados + 1); w = np.c_[u, np.full(len(u), vento[2])]
    F = [(i * (lados + 1) + j, i * (lados + 1) + j + 1, (i + 1) * (lados + 1) + j + 1, (i + 1) * (lados + 1) + j) for i in range(n - 1) for j in range(lados)]
    if mr[-1] < 1e-3: F = F[:-lados] + [(a, b, c_) for a, b, c_, _ in F[-lados:]]  # ponta em triângulos
    p.poe(m, VV, F, NN, UU, c, w)
    for q, i in ((0, 0), (1, n - 1)):
        if tampa[q]:
            r = V[i, :-1]; o = P[i] + T[i] * (mr[i] * .25 * (1 if q else -1)); nn = T[i] * (1 if q else -1); f = [(j, (j + 1) % lados, lados) if q else ((j + 1) % lados, j, lados) for j in range(lados)]
            p.poe(m, np.r_[r, [o]], f, nz(np.r_[r - P[i], [nn]] * .5 + nn), np.r_[np.c_[np.cos(ang), np.sin(ang)] * .12, [[0, 0]]] + .5, A(.95, .85, .7) * .9 * A(*tinta), A(vento[q], vento[2]))
    return P, mr

# ---------- folhas ----------
RAMO = (.25, .75, .2)
CIPOS = [(515, 580), (580, 672), (672, 742), (738, 826), (826, 888), (888, 1008)]; FINOS = [CIPOS[0], CIPOS[2], CIPOS[4]]
FRONDE = (.056, .444, .012, .486); CAPIM = (.525, .985, .01, .462)

def cartoes(p, C, N, tam, Nl, cor, vento, dobra=.16):
    """Ramos do atlas: centro, para onde aponta, tamanho e funções dos vértices (normal da luz, cor, vento)."""
    n = len(C); r = p.rng.normal(size=(n, 3)); U = nz(np.cross(N, r)); W = np.cross(N, U); t = np.broadcast_to(np.asarray(tam, float), (n,))[:, None, None] / 2
    q = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]); V = C[:, None] + t * (q[None, :, :1] * U[:, None] + q[None, :, 1:] * W[:, None]); V[:, [0, 2]] -= N[:, None] * t * dobra * 2; V[:, [1, 3]] += N[:, None] * t * dobra * .6
    i = np.arange(n)[:, None] * 4; F = np.concatenate([i + [0, 1, 3], i + [1, 2, 3]]); uv = np.broadcast_to(A(RAMO[0], RAMO[1]) + q * RAMO[2], (n, 4, 2))
    V = V.reshape(-1, 3); p.poe('folha', V, F, Nl(V), uv.reshape(-1, 2), cor(V), vento(V))

def tufo(p, c, r, n, tam, copa, fase, claro=0., baixo=.55, u0=.35, piso=None, fora=(.82, 1.02), solto=.8):
    """Nuvem de folhas: elipsoide de topo cheio e fundo mais raso. copa = (centro, raio) da árvore inteira."""
    c = np.asarray(c, float); r = np.broadcast_to(np.asarray(r, float), (3,)); g = p.rng; i = np.arange(n) + .5
    z = 1 - 2 * i / n; z = np.where(z > 0, np.abs(z) ** 1.15, z); a = i * 2.39996 + g.random() * 6; q = np.sqrt(1 - z * z); D = np.stack([np.cos(a) * q, np.sin(a) * q, z], -1); D = nz(D + g.normal(0, .12, (n, 3)))
    gomo = 1 + .2 * ruido(D * 2.2 + c * 3.1, 77); e = r * np.where(D[:, 2:] < 0, A(1, 1, baixo), 1); k = np.where(g.random(n) < .8, g.uniform(*fora, n), g.uniform(.45, .8, n) * fora[1]); C = c + D * e * (k * gomo)[:, None]
    if piso is not None: C[:, 2] = np.maximum(C[:, 2], piso + tam * .2)
    N = nz(D / r * r.min()); N = nz(N + g.normal(0, solto, (n, 3)))
    N = np.where((N * D).sum(1, keepdims=True) < .1, nz(N + D * .8), N); T = tam * g.uniform(.8, 1.2, n); cc, cr = copa; var = g.normal(0, .06)
    def Nl(V): d = nz((V - c) / r); d[:, 2] = np.where(d[:, 2] < 0, d[:, 2] * .3, d[:, 2]); return nz(d * A(1, 1, .75) + nz(V - cc) * .5 + UP * .4)
    def cor(V):
        d = (V - c) / r; h = np.clip(d[:, 2], -1, 1); dentro = suave(np.linalg.norm(d, axis=1), .45, 1.05); geral = suave((V[:, 2] - cc[2]) / cr, -.7, .8); lz = np.repeat(g.normal(0, .07, n), 4)
        k = np.clip((.66 + .34 * suave(h, -.6, .6)) * (.5 + .5 * dentro) * (.84 + .16 * geral) + lz + var, .61, 1); s = np.clip(suave(h, -.2, .8) * .75 + geral * .3 + claro, 0, 1)[:, None]
        return k[:, None] * (A(.74, .95, .55) * (1 - s) + A(1, 1, .6) * s)
    def ven(V): return np.c_[u0 + (1 - u0) * suave(np.linalg.norm((V - c) / r, axis=1), .1, 1.25), np.full(len(V), fase)]
    cartoes(p, C, N, T, Nl, cor, ven)

def fita(p, P, larg, lado, quadro=(0, 1, 0, 1), vinco=0., m='folha', cor=(1, 1, 1), cor2=None, vento=(0, 1, 0.), luz=None, borda=1.):
    """Lâmina ao longo de P. larg (n,), lado: vetor ou (n,3). vinco = quanto as beiras sobem (em larguras; 0 = lisa, 2 colunas).
    cor -> cor2 do pé à ponta; borda multiplica a cor das beiras. luz: normal fixa, misturada com a da lâmina."""
    P = np.asarray(P, float); n = len(P); s = compr(P) / compr(P)[-1]; L = np.broadcast_to(np.asarray(larg, float), (n,)); T = nz(np.gradient(P, axis=0)); S = np.broadcast_to(np.asarray(lado, float), (n, 3)); S = nz(S - T * (S * T).sum(1, keepdims=True)); N = nz(np.cross(S, T))
    col = [-1, 1] if vinco == 0 else [-1, 0, 1]; k = len(col); V = np.stack([P + S * (L / 2 * c)[:, None] + N * (L * vinco * abs(c))[:, None] for c in col], 1); NN = np.stack([nz(N - S * c * vinco * 1.6) for c in col], 1)
    if luz is not None: NN = nz(NN * .35 + np.asarray(luz, float))
    u0, u1, v0, v1 = quadro; UV = np.stack([np.stack([np.full(n, u0 + (u1 - u0) * (c + 1) / 2), v0 + (v1 - v0) * s], -1) for c in col], 1)
    c1 = np.asarray(cor, float); c2 = c1 if cor2 is None else np.asarray(cor2, float); C = np.stack([(c1 * (1 - s[:, None]) + c2 * s[:, None]) * (borda if c else 1) for c in col], 1); W = np.c_[np.repeat(vento[0] + (vento[1] - vento[0]) * s ** 1.4, k), np.full(n * k, vento[2])]; F = []
    for i in range(n - 1):
        for j in range(k - 1):
            a, b, c, d = i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j
            F.append((a, b, (i + 1) * k + (k // 2)) if L[i + 1] < 1e-4 else (a, c, d) if L[i] < 1e-4 else (a, b, c, d))
    p.poe(m, V.reshape(-1, 3), F, NN.reshape(-1, 3), UV.reshape(-1, 2), np.clip(C.reshape(-1, 3), 0, 1), W)

def arco(base, dirh, comp, ang0, ang1, n):
    """Linha que sai de `base` na direção horizontal dirh, com o ângulo de elevação indo de ang0 a ang1."""
    a = np.radians(np.linspace(ang0, ang1, n)); d = np.cos(a)[:, None] * nz(dirh) + np.sin(a)[:, None] * UP; return np.r_[[base], base + np.cumsum(d[:-1] * comp / (n - 1), 0)]
def pend(p, topo, L, n=5, larg=None, fase=None, tira=None, giro=None, u0=0., k=1., cruz=False, onda=.05):
    """Cipó de folhas pendurado (tira do atlas)."""
    g = p.rng; a, b = tira or FINOS[g.integers(3)]; w = larg or (b - a) / 470 * L; fase = g.random() if fase is None else fase; giro = math.atan2(topo[1], topo[0]) - math.pi / 2 + g.normal(0, .6) if giro is None else giro
    P = topo + np.c_[np.zeros((n, 2)), np.linspace(0, -L, n)]; P = treme(P, L * onda, 2.4 / L, int(g.integers(9999)), (0, 1))
    for q in ((0, 1) if cruz else (0,)):
        d = polar(giro + q * 1.5); c = A(.85, .95, .7) * k * g.uniform(.8, 1); fita(p, P, w, d, (a / 1024, b / 1024, .99, .53), cor=c * .75, cor2=c, vento=(u0, 1, fase), luz=np.cross(UP, d) * .5 + UP * .45)

def gota(p, c, r, m, alt=1.4, k=(1, 1, 1), vento=(1, 0), n=5):
    """Conta: bipirâmide macia."""
    if m in BRILHO: k = lin(BRILHO[m]) * .3
    a = np.arange(n) / n * TAU; V = np.r_[[[0, 0, alt]], np.c_[np.cos(a), np.sin(a), a * 0], [[0, 0, -alt * .7]]] * r; F = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)] + [(n + 1, 1 + (i + 1) % n, 1 + i) for i in range(n)]
    p.poe(m, V + c, F, V, np.full((n + 2, 2), .5), k, vento)

def torno(p, o, prof, lados, m, cor, vento, eixo=UP, amassa=0., tile=1.):
    """Peça de torno: prof = [(raio, altura)...] em volta de `eixo`; cor(t, V) por anel."""
    prof = np.asarray(prof, float); n = len(prof); a = np.r_[np.arange(lados), 0] / lados * TAU; e = nz(eixo); b = nz(np.cross(e, A(.3, .9, .1))); q = np.cross(e, b); am = 1 + amassa * ruido(np.c_[np.cos(a), np.sin(a), a * 0 + p.rng.random() * 9] * 1.4, 5)
    D = np.cos(a)[:, None] * b + np.sin(a)[:, None] * q; V = o + (prof[:, 0][:, None] * am)[..., None] * D[None] + prof[:, 1][:, None, None] * e; t = np.gradient(prof, axis=0); N = t[:, 1][:, None, None] * D[None] - t[:, 0][:, None, None] * e
    s = compr(np.c_[prof, prof[:, 0] * 0]); UV = np.stack([np.broadcast_to(a / TAU * max(1, round(prof[:, 0].max() * 6 / tile)), (n, lados + 1)), np.broadcast_to(s[:, None] / tile, (n, lados + 1))], -1); L = lados + 1; F = []
    for i in range(n - 1):
        for j in range(lados):
            f = (i * L + j, i * L + j + 1, (i + 1) * L + j + 1, (i + 1) * L + j); F.append(f[1:] if prof[i, 0] < 1e-4 else f[:3] if prof[i + 1, 0] < 1e-4 else f)
    p.poe(m, V.reshape(-1, 3), F, N.reshape(-1, 3), UV.reshape(-1, 2), np.clip(cor(np.repeat(np.linspace(0, 1, n), L), V.reshape(-1, 3)), 0, 1), vento)

# ---------- árvores ----------
FEITA = {}  # esqueleto de cada árvore, para a versão de longe
def tronco(p, eixo, zs, R, cristas, E, alto, torce, afina=.62, raizes=(3., 6.), rr=.3, musgo=.55):
    """Tronco com raízes tabulares: cada crista tem 4 colunas (vale, flanco, crista, flanco), que sobem torcidas."""
    g = p.rng; nb = cristas; pa = TAU / nb; ak = np.arange(nb) * pa + g.normal(0, pa * .1, nb); ek = E * g.uniform(.65, 1.25, nb); hk = alto * g.uniform(.6, 1.25, nb)
    ang = np.concatenate([a + pa * A(-.5, -.17, 0, .17) for a in ak]); zs = np.asarray(zs, float); top = zs[-1]; P = np.stack([eixo(z) for z in zs]); P[:, 2] = zs; RR = []
    for z in zs:
        t = max(0, z) / top; b = R * (1 - (1 - afina) * t ** .8) * (1 + .12 * math.exp(-max(z, 0) / (.1 * top))); l = []
        for k in range(nb):
            x = max(0, 1 - max(z, 0) / hk[k]) ** 2.5 * (1 + max(0, -z) * .8) * ek[k]; f = .2 * b
            l += [b * .9 - f * .5, b + f * .1 + x * .3, b + f + x, b + f * .1 + x * .3]
        RR.append(l)
    g_ = np.tile(A(.5, .85, 1.05, .85), nb); g_ = np.r_[g_, g_[0]]; n1 = len(zs)
    def cor(V, N): return cor_casca(p, V, N, np.tile(g_, n1) * (.75 + .25 * suave(V[:, 2], -.2, top * .25)), musgo)
    tubo(p, P, np.array(RR), nb * 4, ang=ang, giro=zs * torce, ref=A(1, 0, 0), tile=1.5, cor=cor)
    for k in range(nb):  # as cristas seguem como raízes serpenteando no chão
        r0 = R * 1.1; Lr = g.uniform(*raizes); d = polar(ak[k]); l = polar(ak[k] + math.pi / 2); w = g.normal(0, .16) * Lr; q = rr * g.uniform(.75, 1.2); h = q * .35
        cr = lambda x: UP * (hk[k] * (1 - x ** .4) - q * .75); r1 = r0 + ek[k]  # a linha da raiz acompanha a crista por dentro e só aparece perto do chão
        cr_ = lambda r, x: eixo(max(cr(x)[2], 0)) * A(1, 1, 0) + polar(ak[k] + max(cr(x)[2], 0) * torce, r) + cr(x)  # acompanha a inclinação e a torção
        C = [cr_(R * .5, .12), cr_(r0 + ek[k] * .3, .35), cr_(r0 + ek[k] * .75, .75), d * r1 + UP * h * .5, d * (r1 + Lr * .3) + l * w * .7 + UP * h, d * (r1 + Lr * .6) - l * w * .4 + UP * h * .1, d * (r1 + Lr * .8) - l * w - UP * q * .8, d * (r1 + Lr) - l * w * 1.3 - UP * 1.05]
        C = curva(C, 12); tubo(p, C, q * np.interp(np.linspace(0, 1, 12), [0, .35, .6, .85, 1], [1., 1.05, .8, .45, .12]), 6, musgo=musgo, sulco=.22, pai=(P, np.array(RR).mean(1) * .6))
    return P, np.array(RR).mean(1)

def galhos(p, eP, eR, zf, lobos, n, r0, lados=(8, 5, 3), forca=.33, gravetos=2, aneis=(9, 6)):
    """Galhos mestres por setor da copa, ramos até cada nuvem e gravetos lá dentro. Devolve as linhas (para pendurar cipós)."""
    g = p.rng; az = np.array([math.atan2(l[0][1] - eP[-1][1], l[0][0] - eP[-1][0]) for l in lobos]); dist = np.array([np.linalg.norm((l[0] - eP[-1])[:2]) for l in lobos]); meio = dist < dist.max() * .22
    cen = np.sort(g.random() * TAU + np.arange(n) / n * TAU) % TAU
    for _ in range(12):
        q = np.abs((az[:, None] - cen[None] + math.pi) % TAU - math.pi).argmin(1)
        for k in range(n):
            s = (q == k) & ~meio
            if s.any(): cen[k] = math.atan2(np.sin(az[s]).sum(), np.cos(az[s]).sum())
    linhas = []; grupos = [[i for i in range(len(lobos)) if q[i] == k and not meio[i]] for k in range(n)] + [[i] for i in np.where(meio)[0]]; tot = sum(l[1][0] ** 2 for l in lobos)
    for gi, G in enumerate(x for x in grupos if x):
        peso = sum(lobos[i][1][0] ** 2 for i in G) / tot; far = max(G, key=lambda i: dist[i]); alvo = lobos[far][0] - UP * lobos[far][1][2] * .35
        j = int(np.argmin(np.abs(eP[:, 2] - zf * (1 - .13 * g.random() - (.05 if gi % 2 else 0))))); S = eP[j]; d = alvo - S; dh = d * A(1, 1, 0); la = np.cross(nz(dh + 1e-6), UP) * np.linalg.norm(d) * g.normal(0, .07)
        C = [S, S + dh * .1 + UP * d[2] * .2, S + dh * .32 + UP * d[2] * .5 + la, S + dh * .68 + UP * d[2] * .78 - la * .5, alvo]; P = treme(curva(C, aneis[0]), np.linalg.norm(d) * .025, .35, int(g.integers(999)), (0, 1))
        r = min(r0 * math.sqrt(peso) * 1.55, eR[j] * .72); t = np.linspace(0, 1, aneis[0]); Rm = r * ((1 - t) ** .8 * .8 + .2) * (1 + .35 * np.exp(-t * 11)); Rm[-1] = r * .12; fa = g.random()
        tubo(p, P, Rm, lados[0], pai=(eP, eR), vento=(0, forca, fa), sulco=.16, musgo=.6); linhas.append((P, Rm, fa))
        for i in G:
            lb, rl, fase = lobos[i]; Q, Rs = P, Rm
            if i != far:
                b = np.argmin(np.linalg.norm(P[2:-2] - lb, axis=1) + np.abs(np.arange(len(P) - 4) - len(P) * .3) * rl[0] * .25) + 2; ini = P[b]; rb = Rm[b] * .72; e = lb - UP * rl[2] * .3; d = e - ini; tg = nz(P[b + 1] - P[b]); L = np.linalg.norm(d)
                Q = treme(curva([ini, ini + tg * L * .16 + d * .12, ini + d * .55 + UP * L * .07, e], aneis[1]), L * .05, .6, int(g.integers(999)), (0, 1)); t = np.linspace(0, 1, aneis[1]); u = forca * (b / len(P)) ** 1.5
                Rs = rb * ((1 - t) * .75 + .25) * (1 + .3 * np.exp(-t * 9)); Rs[-1] = rb * .15; tubo(p, Q, Rs, lados[1], pai=(P, Rm), vento=(u, forca, fase), sulco=.14); linhas.append((Q, Rs, fase))
            for _ in range(gravetos):
                o = passo(Q, [g.uniform(.72, .95)])[0]; a = g.random() * TAU; e = lb + polar(a, rl[0] * .72, rl[2] * g.uniform(-.1, .45)); rr = max(Rs[-2] * .55, .025)
                tubo(p, curva([o, mist(o, e, .5) + UP * .08 * rl[0], e], 4), rr * A(1.2, .85, .6, .15), lados[2], vento=(forca * .9, .7, fase), sulco=0)
    return linhas

def copa(p, lobos, cartas, tam, claro=0., baixo=.55, **k):
    C = np.array([l[0] for l in lobos]); cc = C.mean(0) - UP * np.ptp(C[:, 2]) * .4; cr = max(np.linalg.norm((C - cc)[:, :2], axis=1).max(), 1) * .75; ar = np.array([l[1][0] ** 1.7 for l in lobos]); ns = np.maximum(3, (cartas * ar / ar.sum())).astype(int)
    for l, n in zip(lobos, ns): tufo(p, l[0], l[1], n, tam * (l[1][0] / np.mean([x[1][0] for x in lobos])) ** .4, (cc, cr), l[2], claro, baixo, **k)

def lob(g, x, y, z, r, h): return (A(x, y, z), A(r * g.uniform(.92, 1.1), r * g.uniform(.92, 1.1), h), g.random())

def arvore_mae():
    p = Peca('arvore_mae', 41); g = p.rng; H = 13.2
    eixo = lambda z: A(.9 * math.sin(z * .21), .7 * math.sin(z * .17 + .6) - .4, z)
    P, R = tronco(p, eixo, [-1.1, -.3, .15, .6, 1.2, 2, 3, 4.2, 5.6, 7.2, 8.8, 10.4, 11.9, H], 1.5, 7, 2.5, 5.2, .12, afina=.66, raizes=(4, 7.5), rr=.46)
    L = [lob(g, .4, .2, 23.6, 3.7, 2.)]
    for n, r, z, rl, h, f in ((6, 5.9, 22.2, 3.3, 1.8, .3), (11, 11.3, 19.6, 2.95, 1.55, .9)):
        for i in range(n):
            a = f + i / n * TAU + g.normal(0, .09); q = r * g.uniform(.9, 1.1); L.append(lob(g, math.cos(a) * q, math.sin(a) * q, z + g.normal(0, .55), rl * g.uniform(.85, 1.12), h))
    L += [lob(g, 8.2, -4.2, 15.4, 2.2, 1.15), lob(g, -7.2, 5.2, 16.2, 2.1, 1.1)]
    li = galhos(p, P, R, H, L, 6, 1.25, lados=(8, 5, 3), gravetos=2, aneis=(12, 7)); copa(p, L, 4080, 1.55); FEITA['arvore_mae'] = (P, R, li, L, 0., .55, 2.2)
    for i in range(34):  # cipós de folha nos galhos e na borda da copa
        if i < 14: Q, _, f = li[g.integers(len(li))]; t = passo(Q, [g.uniform(.45, .95)])[0]; C = g.uniform(3, 7.5)
        else: l = L[7 + g.integers(11)]; a = math.atan2(l[0][1], l[0][0]) + g.normal(0, 1.1); t = l[0] + polar(a, l[1][0] * g.uniform(.5, .85), -.35); f = l[2]; C = g.uniform(2.2, 5.5)
        pend(p, t, C, 5, fase=f, u0=.35, larg=C * .085 + .12)
    ax = lambda z: passo(P, [(z - P[0][2]) / (P[-1][2] - P[0][2])])[0]; rz = lambda z: float(np.interp(z, P[:, 2], R))
    for i in range(9):  # hera subindo pelo tronco
        a = i * 2.39996; z1 = g.uniform(7.5, 12.5); z0 = z1 - g.uniform(3.5, 6.5); w = CIPOS[g.integers(6)]; C = np.array([ax(z) + polar(a + z * .12 + .12 * math.sin(z * 1.3 + i), rz(z) * 1.13 + .06, 0) for z in np.linspace(z1, z0, 7)]); d = polar(a + z1 * .12); fita(p, C, (w[1] - w[0]) / 78, np.cross(d, UP) * -1, (w[0] / 1024, w[1] / 1024, .988, .53), cor=A(.95, 1, .7), cor2=A(.75, .9, .65), vento=(0, .06, i / 9), luz=d * .9 + UP * .4)
    m = 130; C, D = [], []  # tufos de folha na forquilha e no lombo dos galhos
    for i in range(m):
        if i < 40: z = g.uniform(9.5, 13.4); d = polar(g.random() * TAU); C.append(ax(min(z, 13.1)) + d * rz(min(z, 13.1)) * 1.05); D.append(d + UP * .5)
        else: Q, r, _ = li[i % len(li)]; t = g.uniform(.12, .7); n_ = nz(A(g.normal(0, .5), g.normal(0, .5), 1)); C.append(passo(Q, [t])[0] + n_ * float(np.interp(t, np.linspace(0, 1, len(r)), r)) * .95); D.append(n_)
    D = nz(np.array(D)); cartoes(p, np.array(C), D, g.uniform(.6, 1.05, m), lambda V: nz(np.repeat(D, 4, 0) + UP * .6), lambda V: np.repeat(g.uniform(.7, 1, m), 4)[:, None] * A(.95, 1, .62), lambda V: np.c_[np.full(len(V), .12), np.repeat(g.random(m), 4)])
    for i in range(4):  # lianas em laço de galho a galho
        a, b = g.choice(len(li), 2, replace=False); s, e = passo(li[a][0], [.62])[0], passo(li[b][0], [.55])[0]; D = np.linalg.norm(s - e)
        tubo(p, treme(curva([s, mist(s, e, .3) - UP * D * .28, mist(s, e, .65) - UP * D * .33, e], 10), .25, .5, i * 9), np.full(10, .055), 3, vento=(.3, .3, li[a][2]), musgo=.9)
    p.extra.update(altura=25.6, raio_tronco=1.7, raio_copa=14.); return p.fim(3.)

def arvore_comum(nome, seed, H, R, inc, lobos, mestres, cartas, tam, r0, claro=0., cip=8, cristas=5, E=.5, alto=1.6, torce=.2, baixo=.55):
    p = Peca(nome, seed); g = p.rng; dx, dy = inc; f = g.random() * 6
    eixo = lambda z: A(dx * (max(z, 0) / H) ** 1.4 + .035 * H * math.sin(z * 4.2 / H + f) - .035 * H * math.sin(f), dy * (max(z, 0) / H) ** 1.4 + .03 * H * math.sin(z * 3.6 / H), z)
    P, Rm = tronco(p, eixo, np.r_[-1, -.2, .12, .4, .85, 1.5, np.linspace(2.3, H, 6)], R, cristas, E, alto, torce, afina=.68, raizes=(.9, 2.1), rr=R * .38)
    L = [lob(g, *l) for l in lobos]; li = galhos(p, P, Rm, H, L, mestres, r0, lados=(7, 5, 3), aneis=(8, 5)); copa(p, L, cartas, tam, claro, baixo); FEITA[nome] = (P, Rm, li, L, claro, baixo, .5)
    for i in range(cip):
        l = L[g.integers(len(L))]; pend(p, l[0] + polar(g.random() * TAU, l[1][0] * g.uniform(.3, .85), -.2), g.uniform(1.1, 2.8), 4, fase=l[2], u0=.35, larg=.26)
    z = max(l[0][2] + l[1][2] for l in L); p.extra.update(altura=round(z, 1), raio_tronco=round(R * 1.1, 2), raio_copa=round(max(np.hypot(*l[0][:2]) + l[1][0] for l in L), 1)); return p.fim(1.5)

def arvore_a():  # guarda-chuva jovem, igual às da borda das ilhas
    return arvore_comum('arvore_a', 7, 6.6, .56, (.9, .3), [(1.1, .3, 11.7, 2.2, 1.25), (3.9, 1.2, 10.6, 1.9, 1.05), (2.2, -2.8, 10.4, 1.95, 1.05), (-1.2, -2.7, 10.5, 1.8, 1.), (-2.6, .5, 10.2, 1.95, 1.05), (-.6, 3.2, 10.4, 1.9, 1.05), (2.4, 3.8, 9.7, 1.55, .85), (-3.9, -1.9, 9., 1.45, .75), (4.9, -1.5, 9.3, 1.5, .8)], 5, 1400, 1.15, .5, cip=12)
def arvore_b():  # copa alta e redonda, em nuvens empilhadas
    return arvore_comum('arvore_b', 23, 5.4, .62, (-.3, .5), [(0, .4, 12.4, 2., 1.6), (1.9, .9, 10.9, 2.05, 1.5), (-1.8, 1.5, 11., 2.05, 1.5), (-.2, -1.7, 11., 2.05, 1.5), (3.2, -.7, 8.7, 1.85, 1.25), (-3.3, -.3, 8.8, 1.9, 1.3), (.9, 3.4, 8.6, 1.85, 1.25), (1.3, -3.1, 8.3, 1.75, 1.2), (-2.1, 3.1, 7.9, 1.5, 1.), (-2.2, -2.6, 7.7, 1.5, 1.)], 5, 1370, 1.21, .56, claro=.1, cip=8, cristas=5, E=.65, torce=-.16, baixo=.75)
def arvore_c():  # pequena e inclinada, retorcida pelo vento da borda
    return arvore_comum('arvore_c', 64, 4.3, .44, (2.1, .2), [(2.8, .2, 8., 1.75, 1.), (4.7, 1.1, 7.2, 1.6, .85), (4.3, -1.6, 7.1, 1.6, .85), (1.4, -1.9, 7.1, 1.5, .8), (1.7, 2.2, 7., 1.55, .85), (-.3, .3, 6.4, 1.35, .7), (6.1, -.3, 6.2, 1.2, .65)], 4, 1420, 1., .42, claro=-.02, cip=14, cristas=5, E=.45, torce=.38)

def palmeira(nome, seed, H, R, inc, fr, comp, cocos):
    p = Peca(nome, seed); g = p.rng; n = 34; t = np.linspace(0, 1, n); d = polar(g.random() * TAU); P = np.c_[d[0] * inc * t ** 1.8, d[1] * inc * t ** 1.8, -1 + (H + 1) * t]; P = treme(P, .22, .3, seed)
    r = R * (1 - .38 * t) * (1 + .9 * np.exp(-np.maximum(P[:, 2], 0) * 1.9)); r *= np.where(np.arange(n) % 2, 1.08, .92); FEITA[nome] = (P, r, frs := [])
    def cor(V, N): return cor_casca(p, V, N, np.repeat(np.where(np.arange(n) % 2, 1.1, .72), 9), .25) * A(1, .98, .95)
    tubo(p, P, r, 8, cor=cor, tile=1.1, vento=(0, .25, .5)); T = P[-1]
    for k in range(6): a = k * 1.05; tubo(p, curva([T + polar(a, r[-1] * .5, -.55), T + polar(a, r[-1] * 1.5, -.1), T + polar(a, r[-1] * 1.7, .4)], 4), r[-1] * A(.35, .55, .4, .1), 4, musgo=.8, vento=(.25, .3, .5))
    for k in range(6):  # raízes finas
        a = k * 1.05 + g.normal(0, .15); tubo(p, curva([polar(a, R * 1.1, .4), polar(a, R * 2.3, .08), polar(a + .1, R * 4.4, -.7)], 5), R * A(.35, .32, .26, .2, .1), 4)
    for k in range(fr):
        s = k / fr; a = k * 2.39996; L = comp * g.uniform(.85, 1.1); e0 = 78 - 95 * s + g.normal(0, 5); m = 8; C = arco(T + polar(a, r[-1] * .6, .1 + .2 * (1 - s)), polar(a), L, e0, e0 - 78 - 25 * s, m); b = A(.8, .95, .62) if s < .75 else A(.85, .8, .42); k_ = .62 + .38 * (1 - s)
        x = np.linspace(0, 1, m); w = L * .36 * (.35 + .65 * np.sin(np.pi * np.clip(x * .82 + .12, 0, 1))); lad = np.cross(polar(a), UP) + UP * g.normal(0, .25); f = g.random()
        q = dict(quadro=FRONDE, cor=b * k_ * .72, cor2=np.minimum(A(1, 1, .72) * k_ * 1.05, 1), vento=(.25, 1, f), luz=UP * .55 + polar(a) * .2); fita(p, C, w, lad, vinco=-.3, **q); frs.append((C, w, lad, q))
        tubo(p, C[:6] - UP * .03, L * .012 * A(1.3, 1.1, .9, .7, .5, .3), 3, vento=(.25, .75, f), tinta=(.75, 1, .5), sulco=0, musgo=1)
    for k in range(cocos):
        a = k * 2.4; c = T + polar(a, r[-1] * 1.9, -.28 - .12 * (k % 3)); tubo(p, [T + polar(a, r[-1] * .6, .1), c + UP * .12], [.02, .02], 3, sulco=0); gota(p, c, .13, 'petala', 1.25, lin(COR['laranja']) * (.7 + .1 * (k % 3)), (.3, .5), 7)
    p.extra.update(altura=H, raio_tronco=R); return p.fim(1.)
def palmeira_a(): return palmeira('palmeira_a', 5, 8.6, .24, 1.9, 20, 3.5, 7)
def palmeira_b(): return palmeira('palmeira_b', 12, 5.2, .27, -.9, 18, 2.9, 0)

def longe(nome):
    """Versão de longe (até 400 triângulos): mesmo tronco, mesmos galhos e nuvens, menos lados e folhas maiores."""
    if nome not in FEITA: r = globals()[nome](); [bpy.data.objects.remove(o) for o in [*r.children, r]]
    p = Peca(nome + '_longe', 99); f = FEITA[nome]
    if nome.startswith('palm'):
        P, r, frs = f; i = [0, 5, 14, 24, 33]; tubo(p, P[i], r[i] * 1.04, 5, sulco=0, musgo=.25, tile=1.1, vento=(0, .25, .5), tinta=(.88, .87, .84))
        for C, w, lad, q in frs: j = [0, 2, 4, 7]; fita(p, C[j], w[j] * 1.2, lad, **q)
    else:
        P, R, li, L, claro, baixo, E = f; n = len(P); i = [0, 2, 4, 6, n - 1]; tubo(p, P[i], R[i] * A(1.05, 1.05, 1, 1, 1), 6, sulco=.1, tile=1.5, tinta=(.72, .7, .68))
        for Q, r, fa in sorted(li, key=lambda q: -q[1][0])[:min(len(li), 9)]: m = len(Q); tubo(p, Q[[0, m // 2, m - 1]], r[[1, m // 2, m - 2]], 3, sulco=0, tile=1.5, vento=(0, .33, fa), tinta=(.7, .68, .66))
        copa(p, L, 116, 2.05 * np.mean([l[1][0] for l in L]) ** .92, claro, baixo, fora=(.55, .78), solto=.3)
    p.extra['perto'] = nome; return p.fim()

# ---------- plantas baixas ----------
def arbusto_a():
    p = Peca('arbusto_a', 3); g = p.rng; L = [lob(g, 0, 0, .82, .72, .62), lob(g, .62, .22, .55, .55, .48), lob(g, -.5, .42, .52, .55, .45), lob(g, -.1, -.6, .5, .55, .45)]
    for l, n in zip(L, (104, 62, 62, 62)): tufo(p, l[0], l[1], n, .5, (A(0, 0, .3), 1.), l[2], .05, .8, u0=.15, piso=0, solto=.45)
    for k in range(5): a = k * 1.26; tubo(p, curva([A(0, 0, -.25), polar(a, .15, .2), polar(a, .5, .7)], 4), [.04, .035, .025, .008], 3, vento=(0, .3, .1), sulco=0)
    p.extra['altura'] = 1.4; return p.fim()
def arbusto_b():  # baixo e espalhado, com folhas largas e bagas turquesa
    p = Peca('arbusto_b', 8); g = p.rng
    for k in range(17):
        a = k * 2.39996; s = k / 17; L = g.uniform(.95, 1.25) * (.75 + .4 * s); f = g.random(); C = arco(polar(a, .05, -.06), polar(a), L, 82 - 42 * s, 5 - 55 * s, 5); fita(p, C, L * .42 * A(.25, .8, 1, .8, .5), np.cross(polar(a), UP), FRONDE, .22, cor=A(.42, .62, .5), cor2=A(.9, 1, .66), vento=(0, 1, f), luz=UP * .6 + polar(a) * .3)
    for x, y, r in ((.32, .1, .42), (-.28, .26, .4), (0, -.34, .4)): tufo(p, A(x, y, .34), A(r, r, .3), 40, .42, (A(0, 0, 0), .8), g.random(), -.05, .8, u0=.1, piso=0, solto=.45)
    for k in range(6):
        a = k * 1.05 + .4; q = polar(a, .3 + .12 * (k % 2), 0); h = .66 + .12 * (k % 3); tubo(p, curva([q * .3 - UP * .1, q * .8 + UP * h * .6, q + UP * h], 4), np.full(4, .012), 3, sulco=0, vento=(0, .8, k / 6), tinta=(.6, 1, .5)); gota(p, q + UP * h, .042, 'brilho_azul', 1.3, vento=(.8, k / 6))
    p.extra['altura'] = 1.; return p.fim()
def samambaia():
    p = Peca('samambaia', 4); g = p.rng; n = 15
    for k in range(n):
        a = k * 2.39996; s = k / n; L = (1.15 - .25 * abs(s - .6)) * g.uniform(.85, 1.1); C = arco(polar(a, .04, -.05), polar(a), L, 84 - 38 * s, -5 - 45 * s, 7); f = g.random(); k_ = .75 + .25 * (1 - s)
        fita(p, C, L * .3 * A(.35, .8, 1, 1, .85, .6, .35), np.cross(polar(a), UP), FRONDE, .2, cor=A(.45, .62, .4) * k_, cor2=A(1, 1, .7) * k_, vento=(0, 1, f), luz=UP * .6 + polar(a) * .3)
    p.extra['altura'] = .95; return p.fim()

def perfil(n, bojo=.4, base=.3):
    x = np.linspace(0, 1, n); w = np.where(x < bojo, base + (1 - base) * np.sin(np.clip(x / bojo, 0, 1) * math.pi / 2), np.clip(np.cos((np.clip(x, bojo, 1) - bojo) / (1 - bojo) * math.pi / 2), 0, 1) ** .8); w[-1] = 0; return w
def lamina(p, base, a, L, w, e0, e1, c1, c2, fase, n=6, bojo=.4, vinco=.18, torce=0., u0=0., b0=.3, borda=1., m='petala', u1=1.):
    C = arco(base, polar(a), L, e0, e1, n); lad = np.cross(polar(a), UP) + UP * torce; fita(p, C, w * perfil(n, bojo, b0), lad, vinco=vinco, m=m, cor=c1, cor2=c2, vento=(u0, u1, fase), luz=UP * .3, borda=borda)

def planta_azul():  # roseta de lâminas turquesa em três andares, com fios de ponta acesa no meio
    p = Peca('planta_azul', 6); g = p.rng; n = 23
    for k in range(n):
        a = k * 2.39996; s = k / n; L = (.55 + .62 * math.sin(s * 2.5)) * g.uniform(.9, 1.1); f = g.random()
        lamina(p, polar(a, .03 + .05 * s, -.05), a, L, .1 + .07 * s, 86 - 50 * s, 58 - 105 * s, mist(lin('#0a3350'), lin('#0f5a70'), s), mist(lin('#4fe8d8'), lin('#1a9fb5'), s), f, 5, .45, .2, g.normal(0, .3), borda=1.25)
    for k in range(5): a = k * 1.256; h = .62 + .1 * (k % 2); C = arco(A(0, 0, 0), polar(a), h, 88, 55, 4); fita(p, C, [.014, .012, .01, .006], np.cross(polar(a), UP), m='petala', cor=lin('#1d6f7f'), cor2=lin('#7ff5e6'), vento=(0, .9, .3)); gota(p, C[-1], .024, 'brilho_azul', 1.8, vento=(.9, .3), n=4)
    p.extra['altura'] = 1.; return p.fim()
def flor_magenta():  # tocha: brácteas em espiral que giram e se enrolam para fora, com contas acesas entre elas
    p = Peca('flor_magenta', 9); g = p.rng; n = 24
    H = curva([A(0, 0, -.1), A(.02, .01, .35), A(.07, .02, .72), A(.05, .04, 1.12)], 7); tubo(p, H, [.028, .026, .024, .022, .018, .014, .005], 4, sulco=0, m='petala', cor=lambda V, N: np.outer(.6 + .4 * V[:, 2], lin('#7a3d78')), vento=(0, .5, .2))
    for k in range(n):
        s = k / (n - 1); a = k * 2.39996; b = passo(H, [.42 + .56 * s])[0]; L = .27 * (1 - .62 * s); lamina(p, b, a, L, L * .62, 20 + 62 * s, 62 - 95 * (1 - s) ** 1.5 + 15 * s, lin('#6d1d6e'), mist(lin('#e8489f'), lin('#ffa6dc'), s), .2, 4, .5, .3, .35, u0=.3 + .2 * s, u1=.6 + .4 * s, borda=1.2)
    for k in range(5): a = k * 2.4 + 1.2; q = passo(H, [.5 + .1 * k])[0]; gota(p, q + polar(a, .075 - .01 * k, .03), .017, 'brilho_magenta', 1.4, vento=(.45, .2), n=3)
    for k in range(5): a = k * 1.2566 + .5; lamina(p, polar(a, .02, -.04), a, g.uniform(.42, .58), .13, 62, -18, lin('#1f4a38'), lin('#5d9a55'), g.random(), 5, .45, .2, g.normal(0, .2))
    p.extra['altura'] = 1.2; return p.fim()
def flor_laranja():  # sinos pendentes de pétalas torcidas, com um pavio aceso saindo de dentro
    p = Peca('flor_laranja', 10); g = p.rng
    for k, (a, h, d) in enumerate(((.4, .98, .34), (2.6, .78, .3), (4.5, .6, .27))):
        f = k / 3; P = curva([A(0, 0, -.1), polar(a, .05, h * .6), polar(a, d * .3, h * .93), polar(a, d * .72, h), polar(a, d, h * .9)], 40)[[0, 12, 21, 26, 30, 33, 36, 39]]; tubo(p, P, .016 * A(1.3, 1.2, 1.1, 1, .9, .8, .7, .7), 3, sulco=0, m='petala', cor=lambda V, N: np.outer(.7 + .3 * V[:, 2], lin('#4f7d3a')), vento=(0, .7, f)); c = P[-1]; e = .23 - .03 * k
        for j in range(6): q = j * TAU / 6 + k; lamina(p, c + polar(q, .012, .01), q, e, e * .55, -38, -78 + (118 if j % 2 else 95), lin('#c43a1e'), lin('#ffc25a'), f, 4, .55, .22, .5, u0=.7, b0=.35, borda=1.15)
        fita(p, c + np.c_[np.zeros((3, 2)), [0, -e * .5, -e * 1.05]], [.012, .01, .008], polar(1), m='petala', cor=lin('#ffc25a'), vento=(.7, 1, f)); gota(p, c - UP * e * 1.1, .024, 'brilho_laranja', 1.5, vento=(1, f), n=4)
    for k in range(5): a = k * 1.2566; lamina(p, polar(a, .02, -.04), a, g.uniform(.36, .52), .1, 70, -10, lin('#2a5a2c'), lin('#8dbb4c'), g.random(), 4, .35, .22, g.normal(0, .2))
    p.extra['altura'] = 1.; return p.fim()
def flor_azul():  # tapete de taças azuis com fundo aceso
    p = Peca('flor_azul', 13); g = p.rng
    for k in range(7):
        a = k * 2.39996; r = .1 * math.sqrt(k) * 1.15; h = .42 - .045 * k + g.normal(0, .02); f = k / 7; c = polar(a, r, h); tubo(p, curva([polar(a, r * .4, -.06), polar(a, r * .75, h * .55), c], 3), [.009, .007, .006], 3, sulco=0, m='petala', cor=lambda V, N: np.tile(lin('#3f7a4c'), (len(V), 1)), vento=(0, .7, f)); e = .12 - .006 * k
        for j in range(5): q = j * TAU / 5 + a; lamina(p, c, q, e * 1.25, e * .72, 74, -62, lin('#2b2f9e'), mist(lin('#58dcf5'), lin('#a58cff'), k / 7), f, 5, .5, 0, .85, u0=.7, b0=.3)
        gota(p, c + UP * .05, .012, 'brilho_azul', 3.2, vento=(.8, f), n=4)
    for k in range(4): a = k * 1.57 + 1; lamina(p, polar(a, .04, -.03), a, g.uniform(.22, .3), .09, 55, -20, lin('#1f4f33'), lin('#6aa84e'), g.random(), 3, .45, 0)
    p.extra['altura'] = .5; return p.fim()

def capim(nome, seed, n, h, w, esp, cor2, fios):
    p = Peca(nome, seed); g = p.rng
    for k in range(n):
        a = k * 2.39996; r = esp * math.sqrt(k / n); H = h * g.uniform(.75, 1.15) * (1 - .3 * k / n); d = polar(a + g.normal(0, .4)); u = CAPIM if g.random() < .5 else (CAPIM[1], CAPIM[0]) + CAPIM[2:]; f = g.random(); C = arco(polar(a, r, -.05), d, H, 88, 52 - 25 * g.random(), 3)
        fita(p, C, w * H / h, polar(a + 1.57 + g.normal(0, .5)), u, cor=A(.42, .55, .3), cor2=np.asarray(cor2) * g.uniform(.85, 1), vento=(0, 1, f), luz=UP * 1.6)
    for k in range(fios):  # hastes com espiga
        a = g.random() * TAU; f = g.random(); C = arco(polar(a, esp * .5 * g.random(), -.05), polar(a), h * 1.35, 88, 42, 3); fita(p, C, A(.012, .01, .006), np.cross(polar(a), UP), m='petala', cor=lin('#5d8a40'), cor2=lin('#c9d880'), vento=(0, 1, f)); fita(p, passo(C, [.74, .87, 1.]), A(.012, .045, 0), np.cross(polar(a), UP), m='petala', cor=lin('#d8c27a'), cor2=lin('#fff0b8'), vento=(.7, 1, f), luz=UP)
    p.extra['altura'] = h; return p.fim()
def capim_a(): return capim('capim_a', 2, 11, .5, .66, .27, (1, 1, .8), 0)
def capim_b(): return capim('capim_b', 14, 11, .95, .72, .18, (.95, 1, .66), 4)

# ---------- caverna e pedra ----------
def cogumelo(nome, seed, pes, chapeu):
    """Discretos: chapéu escuro azulado; só as lamelas (anel por baixo) e uns pingos no topo brilham."""
    p = Peca(nome, seed); g = p.rng; T1, T2 = lin('#0c2f3b'), lin('#237784')
    for i, (x, y, h, r) in enumerate(pes):
        a = math.atan2(y, x) + g.normal(0, .4); inc = .16 * h; o = A(x, y, -.05); topo = A(x, y, h) + polar(a, inc); C = curva([o, A(x, y, h * .5) - polar(a, inc * .35), topo], 5); e = nz(topo - C[-2] + UP * h * .25); f = i / len(pes); big = r > .07; lad = 16 if i == 0 else 14 if big else 8; v = (.6, f)
        tubo(p, C, r * .2 * A(1.5, 1.05, .85, .8, .9), 5 if big else 4, sulco=.05, m='petala', cor=lambda V, N: np.outer(np.clip(.35 + .65 * (V[:, 2] / h), .2, 1), lin('#6f9f98')), vento=(0, .6, f))
        cap = np.asarray(chapeu) * r; torno(p, topo, cap, lad, 'petala', lambda t, V: mist(lin('#58b9b4')[None] * .8, T1[None] * 1.1, suave(t, .0, .35)[:, None]) * (1 - .0 * t)[:, None] + (T2 - T1)[None] * suave(t, .3, 1.)[:, None] * .75, v, e, .16)
        b = cap[0]; torno(p, topo, [(r * .16, b[1] + r * .2), (b[0] * .84, b[1] + r * .07)], lad, 'cristal', lambda t, V: np.tile(lin(BRILHO['cristal']) * .3, (len(V), 1)), v, e, .16)
        torno(p, topo, [(b[0] * .84, b[1] + r * .07), (b[0], b[1])], lad, 'petala', lambda t, V: np.tile(T1 * 1.3, (len(V), 1)), v, e, .16)  # a borda esconde o disco
        if big:
            z = nz(np.cross(e, A(.3, .9, .1))); q = np.cross(e, z); k = 1 + len(cap) // 2
            for j in range(3): w = j * 2.4 + i; c = mist(cap[k], cap[k - 1], .5 * (j % 2)); gota(p, topo + (z * math.cos(w) + q * math.sin(w)) * c[0] * .97 + e * (c[1] + r * .01), r * .055, 'cristal', .8, vento=v, n=4)
    p.extra['altura'] = round(max(q[2] for q in pes) * 1.15, 2); return p.fim()
def cogumelo_luz_a():  # sininhos finos em grupo
    return cogumelo('cogumelo_luz_a', 71, [(0, 0, .52, .13), (.15, .07, .36, .1), (-.13, .1, .3, .09), (.03, -.16, .22, .075), (-.17, -.07, .14, .05)], [(1., -.42), (.97, -.1), (.8, .28), (.45, .56), (0, .68)])
def cogumelo_luz_b():  # guarda-chuvas largos e baixos
    return cogumelo('cogumelo_luz_b', 72, [(0, 0, .34, .27), (.27, .16, .22, .18), (-.24, .15, .17, .15), (.05, -.27, .13, .11), (-.2, -.16, .08, .06)], [(1., -.1), (1.0, .03), (.72, .2), (.36, .3), (0, .27)])
def musgo_a():  # almofada de gomos com fiozinhos
    p = Peca('musgo_a', 73); g = p.rng
    for x, y, r, h in ((0, 0, .42, .2), (.36, .12, .27, .13), (-.3, .2, .28, .14), (.06, -.34, .26, .12), (-.34, -.18, .2, .09)):
        torno(p, A(x, y, 0), [(r * 1.04, -.06), (r, .02), (r * .84, h * .62), (r * .48, h * .95), (0, h)], 7, 'grama', lambda t, V: (A(.42, .62, .3) * (1 - t[:, None]) + A(.95, 1, .5) * t[:, None]) * (.88 + .3 * ruido(V * 9, 3))[:, None], (0, 0), amassa=.35, tile=.9)
    for k in range(16):
        a = k * 2.4; r = .4 * math.sqrt(k / 16); b = polar(a, r, .12 * (1 - r)); C = arco(b, polar(a), g.uniform(.12, .2), 88, 50, 3); fita(p, C, [.006, .005, .004], np.cross(polar(a), UP), m='petala', cor=lin('#5f7d34'), cor2=lin('#c98f4a'), vento=(0, .7, k / 20)); gota(p, C[-1], .009, 'petala', 1.7, lin('#d9a45c'), (.7, k / 20), 3) if k % 2 else None
    p.extra['altura'] = .32; return p.fim()
def raiz_teto_a():
    p = Peca('raiz_teto_a', 74); g = p.rng
    for k in range(7):
        a = k * 2.39996; o = polar(a, .5 * math.sqrt(k / 7), 0); L = g.uniform(1.5, 3.4) * (1 - .05 * k); s = polar(a + g.normal(0, .6), g.uniform(.1, .5)); C = treme(curva([o * .6 + UP * .35, o, o + s * .5 - UP * L * .3, o + s - UP * L * .65, o + s * .8 - UP * L], 10), .16, 1.7, k * 3, (0, 1)); r = g.uniform(.04, .1)
        R = r * np.linspace(1.5, .1, 10); tubo(p, C, R, 4, sulco=.25, vento=(0, .8, k / 8), musgo=.25, tile=.6)
        for j in range(3): t = .3 + .2 * j; q = passo(C, [t])[0]; d = polar(g.random() * TAU, g.uniform(.12, .4)); l = g.uniform(.35, 1.); tubo(p, treme(curva([q, q + d * .5 - UP * l * .3, q + d - UP * l], 4), .05, 2.5, j + k * 5, (0, 1)), r * (1 - t) * A(.8, .5, .32, .06), 3, pai=(C, R), vento=(t * .8, 1, k / 8), sulco=0, musgo=.2, tile=.6)
    p.extra['queda'] = 3.4; return p.fim(.6)

# ---------- pendentes ----------
def hera(nome, seed, larg, fundo, n):
    p = Peca(nome, seed); g = p.rng; cai = lambda x: fundo * (.5 + .5 * abs(float(ruido(A(x * .9, 1, seed)[None], 3)[0]))) * (1 - .45 * min(1, abs(x) / (larg / 2)) ** 2.2)
    for k in range(4):  # cipós grossos por baixo
        x = (k - 1.5) / 4 * larg + g.normal(0, .15); L = cai(x) * g.uniform(.6, .9); C = curva([A(x + .1, .45, .06), A(x, .02, .04), A(x + g.normal(0, .1), -.14, -.35), A(x + g.normal(0, .12), -.12, -L * .5), A(x + g.normal(0, .15), -.16, -L)], 11); tubo(p, treme(C, .12, 2.2, k * 5 + seed), .045 * np.linspace(1, .08, 11), 4, vento=(0, .5, k / 4), musgo=.9)
    for k in range(n):
        x = ((k + .5) / n - .5) * larg + g.normal(0, .12); cam = k % 3; L = max(.7, cai(x) * g.uniform(.55, 1.05) * (1 - .18 * cam)); a, b = CIPOS[g.integers(6)]; f = round(float(ruido(A(x * 1.3, 0, 4)[None], seed)[0]) * .5 + .5, 3); y = -.1 - .1 * cam - g.random() * .08; w = (b - a) / 490 * min(L, 3.2) * 1.25
        C = curva([A(x, .3, .05), A(x, y * .4, .08), A(x, y - .1, -.22), A(x + g.normal(0, .08), y - .05 - g.random() * .1, -L * .55), A(x + g.normal(0, .12), y, -L)], 7); c = (.66 + .14 * cam) * g.uniform(.85, 1.1)
        fita(p, C, w, A(-1, g.normal(0, .35), 0), (a / 1024, b / 1024, .988, .53), cor=np.minimum(A(1, 1, .72) * c * 1.1, 1), cor2=A(.7, .9, .72) * c, vento=(0, 1, f), luz=A(0, -.9, .5))
    m = int(larg * 22); X = g.uniform(-.5, .5, m) * larg; q = g.random(m); C = np.c_[X, .3 - q * .55, .1 - .55 * suave(q, .4, 1) + g.normal(0, .05, m)]; N = nz(np.c_[g.normal(0, .3, m), -.2 - q, 1.1 - q * .7])
    cartoes(p, C, N, g.uniform(.4, .62, m), lambda V: nz(np.c_[V[:, 0] * .1, np.full(len(V), -.5), np.full(len(V), .8)]), lambda V: np.repeat(g.uniform(.72, 1, m), 4)[:, None] * A(1, 1, .7), lambda V: np.c_[np.full(len(V), .12), np.repeat(g.random(m), 4)])
    p.extra.update(largura=larg, queda=fundo, frente='-Y no Blender (+Z no jogo)'); return p.fim()
def hera_a(): return hera('hera_a', 21, 3.2, 3.4, 26)
def hera_b(): return hera('hera_b', 35, 4.6, 5.6, 31)
def hera_c(): return hera('hera_c', 48, 2.4, 7.6, 24)

def liana(p, C, r, fase, folhas, lados=5):
    """Cipó com folhinhas nascendo ao longo dele."""
    g = p.rng; n = len(C); tubo(p, C, r * np.linspace(1, .35, n), lados, vento=(0, 1, fase), musgo=.95, sulco=.2)
    t = np.sort(g.uniform(.03, .99, folhas)); q = passo(C, t); a = g.random(folhas) * TAU; d = np.c_[np.cos(a), np.sin(a), g.uniform(-.7, .3, folhas)]; T = g.uniform(.2, .42, folhas) * (1.1 - .4 * t); k = np.repeat(g.uniform(.65, 1, folhas), 4)
    cartoes(p, q + d * g.uniform(.04, .14, folhas)[:, None], nz(d), T, lambda V: nz(np.repeat(d * A(1, 1, .3), 4, 0) + UP * .6), lambda V: k[:, None] * A(.95, 1, .68), lambda V: np.c_[np.repeat(t ** 1.5, 4), np.full(len(V), fase)])
def desce(L, seed, amp=.35, x=0., n=14): return treme(A(x, 0, 0) + np.c_[np.zeros((n, 2)), np.linspace(0, -L, n)], amp, .35, seed, (0, 1))
def cipo_a():
    p = Peca('cipo_a', 31); g = p.rng; C = desce(8, 4); liana(p, C, .06, .3, 190)
    for k in range(9): pend(p, passo(C, [.04 + k * .105])[0], g.uniform(1.1, 2.2), 4, fase=.3, u0=(.04 + k * .105) ** 1.5, larg=.26, cruz=k % 2 == 0)
    p.extra['queda'] = 8; return p.fim()
def cipo_b():  # dois cipós enrolados um no outro
    p = Peca('cipo_b', 32); g = p.rng; n = 26; E = desce(14, 9, .5, n=n); w = np.linspace(0, 15, n)
    for q in (0, math.pi): liana(p, E + np.c_[np.cos(w + q), np.sin(w + q), w * 0] * (.09 + .05 * np.sin(w * .7))[:, None], .075, .6, 105, 4)
    for k in range(9): pend(p, passo(E, [.1 + k * .1])[0], g.uniform(1.3, 2.8), 4, fase=.6, u0=(.1 + k * .1) ** 1.5, larg=.3)
    p.extra['queda'] = 14; return p.fim()
def cipo_c():  # cortina de fios de folha presa num laço
    p = Peca('cipo_c', 33); g = p.rng; C = treme(curva([A(-1.6, 0, 0), A(-.9, -.05, -.75), A(.1, 0, -1.05), A(1., .05, -.6), A(1.6, 0, 0)], 14), .1, 1, 5); tubo(p, C, .06 * (1 + .3 * np.sin(np.arange(14))), 5, vento=(0, 0, .8), musgo=.95)
    for k in range(20): t = (k + .5) / 20; pend(p, passo(C, [t])[0], 1.4 + 4.8 * math.sin(t * math.pi) * g.uniform(.5, 1), 6, fase=.8 if k % 2 else .55, u0=0, larg=.34, giro=math.pi + g.normal(0, .5), cruz=k % 3 == 0)
    for s, x in ((.2, -1.6), (.5, 1.6)): liana(p, desce(3.2 + s * 4, int(s * 10), .2, x, 9), .045, s, 60, 4)
    p.extra['queda'] = 7; return p.fim()

def raizes_a():  # feixe de raízes que sai da borda e desce pela rocha, abrindo em pontas
    p = Peca('raizes_a', 51); g = p.rng
    for k in range(6):
        x = (k - 2.5) * .34 + g.normal(0, .06); L = g.uniform(3.6, 6.8) * (1 - .07 * abs(k - 2.5)); s = x * g.uniform(.6, 1.5); C = treme(curva([A(x * .6, 1.1, -.25), A(x * .8, .4, .12), A(x, -.12, -.12), A(x + s * .4, -.32, -L * .35), A(x + s * .7 + g.normal(0, .2), -.2, -L * .7), A(x + s + g.normal(0, .3), -.35, -L)], 10), .2, .8, k * 3, (0, 1)); r = g.uniform(.1, .19); R = r * np.linspace(1.15, .12, 10)
        tubo(p, C, R, 5, sulco=.2, vento=(0, .5, k / 6), musgo=.7)
        for j in range(2): t = .38 + .24 * j + g.normal(0, .03); o = passo(C, [t])[0]; d = A(g.normal(0, .8), g.normal(-.15, .25), 0); l = g.uniform(.9, 1.9); tubo(p, treme(curva([o, o + d * .35 - UP * l * .35, o + d * .7 - UP * l], 5), .1, 1.4, j + k * 7, (0, 1)), r * (1 - t) * A(.85, .7, .5, .35, .1), 3, pai=(C, R), vento=(t * .5, 1, k / 6), sulco=.1)
    m = 36; X = g.uniform(-1, 1, m); C = np.c_[X, g.uniform(-.3, .7, m), g.uniform(-.1, .22, m)]; cartoes(p, C, nz(np.c_[X * .4, -np.ones(m) * .3, np.ones(m)] + g.normal(0, .3, (m, 3))), g.uniform(.35, .55, m), lambda V: A(0, -.4, .9) + 0 * V, lambda V: np.repeat(g.uniform(.7, 1, m), 4)[:, None] * A(1, 1, .7), lambda V: np.c_[np.full(len(V), .1), np.repeat(g.random(m), 4)])
    p.extra.update(queda=6.8, frente='-Y no Blender (+Z no jogo)'); return p.fim(1.)

# ---------- ponte ----------
VAO, BARRIGA = 30., 3.
def zp(x): return -4 * BARRIGA * x * (VAO - x) / VAO ** 2
def ponte_cipo():
    p = Peca('ponte_cipo', 60); g = p.rng; X = lambda n, a=0, b=VAO: np.linspace(a, b, n); n = 52; pa = VAO / n; ang = A(.42, math.pi - .42, math.pi + .75, 1.5 * math.pi, TAU - .75)
    for i in range(n):  # tábuas de raiz: o topo encosta na parábola do piso
        x = (i + .5) * pa; T = nz(A(1, 0, -4 * BARRIGA * (VAO - 2 * x) / VAO ** 2)); Nn = A(-T[2], 0, T[0]); w = pa * g.uniform(.86, .99) / 2; e = g.uniform(.075, .115); L = .8 + g.uniform(.04, .16); desl = g.normal(0, .02); P = []; R = []
        for j, y in enumerate((-L + desl, g.uniform(-.15, .15), L + desl)):
            q = w * g.uniform(.9, 1.06) * (.9 if j != 1 else 1); R.append([q / math.cos(.42)] * 2 + [min(q * .95, e * 1.35), e, min(q * .95, e * 1.35)]); P.append(A(x, y, zp(x)) - Nn * (R[-1][0] * math.sin(.42)) + T * g.normal(0, .012))
        tubo(p, P, np.array(R), 5, ang=ang, ref=-T, tile=.55, musgo=.25, tampa=(1, 1), tinta=mist(A(1, .93, .82), A(.78, .92, .62), g.random() ** 2) * g.uniform(.72, 1), vento=(.12, .12, .5))
    def trancado(y, alt, r, voltas, m, lados, amp):  # dois cipós enrolados
        x = X(m)
        for q in (0, math.pi):
            f = x / VAO * voltas * TAU + q; C = np.c_[x, y + np.cos(f) * amp, alt(x) + np.sin(f) * amp]; tubo(p, C, np.full(m, r), lados, sulco=.18, musgo=.75, tile=.5, vento=(.12, .12, .5))
    corr = lambda x: zp(x) + 1.02 + .22 * np.abs(2 * x / VAO - 1) ** 3
    for s in (-1, 1):
        trancado(s * .74, lambda x: zp(x) - .17, .05, 6, 30, 3, .045); trancado(s * .98, corr, .042, 8, 40, 3, .05)
        x = X(24, -.2, VAO + .2); tubo(p, np.c_[x, np.full(24, s * .96), zp(x) + .5 + .1 * np.sin(x * 1.1 + s)], np.full(24, .024), 3, musgo=.9, vento=(.12, .12, .5), sulco=0)
        for i in range(16):  # montantes amarrados do piso ao corrimão
            xx = 1 + i * 28 / 15 + g.normal(0, .12); d = g.normal(0, .22); tubo(p, curva([A(xx, s * .72, zp(xx) - .2), A(xx + d * .3, s * 1.0, zp(xx) + .35), A(xx + d, s * .98, corr(xx + d) + .05)], 3), np.full(3, .026), 3, musgo=.8, vento=(.12, .12, .5), sulco=0)
        for e, o in ((0, -1), (VAO, 1)):  # esteios de raiz que saem do chão e abraçam as cordas
            b = A(e + o * .25, s * 1.06, 0); tubo(p, treme(curva([b + A(o * .35, s * .12, -1.), b + A(o * .1, s * .04, 0), b + A(-o * .02, -s * .02, .7), b + A(-o * .1, -s * .1, 1.32), b + A(-o * .32, -s * .16, 1.5)], 9), .06, 1.2, int(e) + s + 2), .15 * A(1.5, 1.35, 1.1, .95, .85, .8, .7, .5, .12), 6, sulco=.25, musgo=.8)
            tubo(p, curva([A(e - o * .1, s * .98, 1.2), A(e + o * .9, s * 1.12, .62), A(e + o * 1.7, s * 1.3, -.6)], 6), np.full(6, .055), 4, musgo=.8); tubo(p, curva([A(e - o * .5, s * .74, zp(abs(e - .5) if e < 1 else e - .5) - .15), A(e + o * .3, s * .78, -.06), A(e + o * 1.2, s * .9, -.7)], 5), .08 * A(.8, 1, 1.1, 1, .6), 5, musgo=.7)
    m = 144; x = g.beta(.75, .75, m) * VAO; s = g.choice([-1, 1], m); hi = g.random(m) < .72; C = np.c_[x, s * (.98 + g.normal(0, .06, m)), np.where(hi, corr(x) + g.normal(0, .05, m), zp(x) - .15)]; D = nz(np.c_[g.normal(0, .4, m), s * 1., g.uniform(-.2, 1, m)]); k = np.repeat(g.uniform(.65, 1, m), 4)
    cartoes(p, C + D * .06, D, g.uniform(.26, .46, m), lambda V: nz(np.repeat(D, 4, 0) + UP), lambda V: k[:, None] * A(1, 1, .7), lambda V: np.c_[np.full(len(V), .25), np.repeat(g.random(m), 4)])
    for i in range(26): xx = g.uniform(1, 29); s = g.choice([-1, 1]); alto = g.random() < .45; pend(p, A(xx, s * (1.02 if alto else .82), (corr(xx) if alto else zp(xx) - .15)), g.uniform(.5, .9) if alto else g.uniform(.8, 2.6), 4, u0=.12, larg=.24, giro=(0 if s > 0 else math.pi) + g.normal(0, .5))
    p.extra.update(vao=VAO, barriga=BARRIGA, largura_piso=1.6, piso='z(x) = -4*3*x*(30-x)/30^2 = -x*(30-x)/75, 0<=x<=30, |y|<=0.8 (Blender Z para cima; no jogo y(x), z = -y)', corrimao='z_piso(x) + 1.02 + 0.22*|2x/30-1|^3, y = +-0.98'); return p.fim()

PECAS = dict(arvore_mae=14000, arvore_a=5000, arvore_b=5000, arvore_c=5000, palmeira_a=2500, palmeira_b=2500, arvore_mae_longe=400, arvore_a_longe=400, arvore_b_longe=400, arvore_c_longe=400, palmeira_a_longe=400, palmeira_b_longe=400,
             arbusto_a=700, arbusto_b=700, samambaia=400, planta_azul=400, flor_magenta=400, flor_laranja=400, flor_azul=400, capim_a=200, capim_b=200, cogumelo_luz_a=1100, cogumelo_luz_b=1100, musgo_a=400, raiz_teto_a=900,
             hera_a=900, hera_b=900, hera_c=900, cipo_a=900, cipo_b=900, cipo_c=900, ponte_cipo=5000, raizes_a=900)
def faz(n): return longe(n[:-6]) if n.endswith('_longe') else globals()[n]()

# ---------- fotos ----------
def filma(nome, de, para, lente=35, w=960, h=540, am=12):
    s = bpy.context.scene
    if not bpy.data.worlds.get('ceu'): foto('_ajuste', (0, 0, 900), (0, 0, 990), 16, 16, 1); os.remove(f'{SAIDA}/fotos/_ajuste.png')
    c = bpy.data.objects['cam']; c.data.lens = lente; c.location = de; c.rotation_euler = (Vector(para) - Vector(de)).to_track_quat('-Z', 'Y').to_euler(); s.cycles.transparent_max_bounces = 48; s.cycles.samples = am; s.render.resolution_x, s.render.resolution_y = w, h
    s.render.filepath = os.path.join(SAIDA, 'fotos', f'plantas_{nome}.png'); bpy.ops.render.render(write_still=True)
def folha_translucida():
    """Só nas fotos: a folha deixa passar luz, como no jogo com a normal sem inverter no verso."""
    for m in ('M_folha', 'M_petala'):
        m = bpy.data.materials.get(m)
        if not m or m.get('foto'): continue
        m['foto'] = 1; nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); saida = next(x for x in nt.nodes if x.type == 'OUTPUT_MATERIAL'); t = nt.nodes.new('ShaderNodeBsdfTranslucent'); a = nt.nodes.new('ShaderNodeBsdfTransparent'); x1, x2 = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(b.inputs['Base Color'].links[0].from_socket, t.inputs[0]); x2.inputs[0].default_value = .45; x1.inputs[0].default_value = 1
        if b.inputs['Alpha'].links: nt.links.new(b.inputs['Alpha'].links[0].from_socket, x1.inputs[0])
        nt.links.new(a.outputs[0], x1.inputs[1]); nt.links.new(t.outputs[0], x1.inputs[2]); nt.links.new(b.outputs[0], x2.inputs[1]); nt.links.new(x1.outputs[0], x2.inputs[2]); nt.links.new(x2.outputs[0], saida.inputs[0])
def caixa(r): v = np.concatenate([verts(o.data) for o in r.children]); return v.min(0), v.max(0)
def cenario(chao, pessoa=None):
    for o in [o for o in bpy.data.objects if o.name.startswith('_')]: bpy.data.objects.remove(o)
    if chao: o = malha('_chao', [(-300, -300, 0), (300, -300, 0), (300, 300, 0), (-300, 300, 0)], [(0, 1, 2, 3)], [M('grama')], cor=np.ones((4, 3)) * .9); uv_caixa(o, 5)
    if pessoa is not None: bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(*pessoa, .9)); o = bpy.context.object; o.name = '_gente'; o.scale = (.26, .26, .9)
def fotos(nome, r, todas):
    folha_translucida()
    lo, hi = caixa(r); g = nome.split('_')[0]; arv = g in ('arvore', 'palmeira'); dep = g in ('hera', 'cipo', 'raizes', 'raiz', 'ponte')
    if not dep: lo[2] = 0
    c = (lo + hi) / 2; t = max((hi - lo)[:2].max() * (.62 if arv or dep else .85), (hi - lo)[2]); D = nz(A(.55, -1, .16 if arv else .1 if dep else .55))
    if nome == 'ponte_cipo':
        cenario(False); filma(nome, (15, -26, 3), (15, 0, -1), 28)
        if todas: filma(nome + '_perto', (5, -3.2, .6), (8.5, 0, -1.9), 28); filma(nome + '_pe', (1.5, 0, zp(1.5) + 1.7), (15, 0, -2.2), 24); filma(nome + '_ponta', (-3.4, -2.4, 1.7), (1.2, 0, .2), 28)
        return
    cenario(not dep, (c[0] + t * .42, c[1] - t * .35) if arv else None); filma(nome, c + D * t * 1.75, c, 35, 720, 540)
    if not todas or 'longe' in nome: return
    if arv: filma(nome + '_perto', A(4.2, -7.5, 2.2) * (1.35 if nome == 'arvore_mae' else .62), (0, 0, 2.6 if nome == 'arvore_mae' else 1.4), 28); filma(nome + '_pe', (3.4, -4.2, 1.7) if nome == 'arvore_mae' else (2, -2.4, 1.7), (.6, .5, hi[2] * .75), 20)
    elif dep: filma(nome + '_perto', (c[0] + .8, lo[1] - 2.2, hi[2] - 1.2), (c[0], c[1], hi[2] - 1.3), 28); filma(nome + '_pe', (1.2, -2.5, lo[2] - 1.2), (0, 0, hi[2] * .5 + lo[2] * .4), 24)
    else: filma(nome + '_perto', c + nz(A(-.5, -1, .3)) * t * 1.05, c, 35); filma(nome + '_pe', (.5, -1.3, 1.7), c, 28)
def folha_contato():
    from PIL import Image, ImageDraw
    L = [n for n in PECAS if os.path.exists(f'{SAIDA}/fotos/plantas_{n}.png')]; W, H, k = 330, 248, 6; im = Image.new('RGB', (W * k, H * math.ceil(len(L) / k)))
    for i, n in enumerate(L):
        q = Image.open(f'{SAIDA}/fotos/plantas_{n}.png').convert('RGB'); s = max(W / q.width, H / q.height); q = q.resize((math.ceil(q.width * s), math.ceil(q.height * s))); x = (q.width - W) // 2; im.paste(q.crop((x, 0, x + W, H)), (i % k * W, i // k * H)); ImageDraw.Draw(im).text((i % k * W + 8, i // k * H + 6), n, fill='white', stroke_width=2, stroke_fill='black', font_size=19)
    im.save(f'{SAIDA}/fotos/plantas_folha.png')

if __name__ == '__main__':
    t0 = time.time(); args = sys.argv[1:]; nomes = [a for a in args if a in PECAS] or list(PECAS); limpa(); os.makedirs(f'{SAIDA}/fotos', exist_ok=True); R = {}
    for n in nomes:
        R[n] = faz(n); q = sum(tris(o) for o in R[n].children); lo, hi = caixa(R[n]); R[n]['triangulos'] = q; print(f"{n:16s} {q:6d}/{PECAS[n]} {'ESTOUROU' if q > PECAS[n] else 'ok'}  {[f'{m.name[len(n) + 1:]}:{tris(m)}' for m in R[n].children]} min {lo.round(1)} max {hi.round(1)}", flush=True)
    if len(nomes) == len(PECAS): exporta('plantas', list(R.values()))
    if 'fotos' in args or 'longe' in args or len(nomes) < len(PECAS):
        for n in nomes:
            for m, r in R.items():
                for o in r.children: o.hide_render = m != n
            fotos(n, R[n], 'longe' not in args)
        folha_contato()
    print('tempo', round(time.time() - t0))
