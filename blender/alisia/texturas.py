"""Texturas repetíveis (sem emenda) de Alísia: rocha, grama, casca e o atlas de folhas 2x2."""
import numpy as np, os, sys, math
from PIL import Image, ImageDraw, ImageFilter
from comum import TEX, COR, lin
N = 1024
rng = np.random.default_rng(7)
Y, X = np.mgrid[0:N, 0:N] / N
def pn(fx, fy, s):
    g = np.random.default_rng(s).random((fy, fx)); x, y = X * fx, Y * fy; i, j = x.astype(int), y.astype(int); u, v = x - i, y - j
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); a = lambda p, q: g[q % fy, p % fx]
    return (a(i, j) * (1 - u) + a(i + 1, j) * u) * (1 - v) + (a(i, j + 1) * (1 - u) + a(i + 1, j + 1) * u) * v
def pf(fx, fy, s, o=6): return sum(pn(fx * 2 ** k, fy * 2 ** k, s + k) / 2 ** k for k in range(o)) / (2 - 2 ** (1 - o))
def cel(fx, fy, s, wx=0, wy=0):
    g = np.random.default_rng(s).random((fy, fx, 3)); x, y = (X * fx + wx), (Y * fy + wy); bi, bj = np.floor(x).astype(int), np.floor(y).astype(int)
    d1 = np.full((N, N), 9.); d2 = d1.copy(); c = np.zeros((N, N))
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            q = g[(bj + b) % fy, (bi + a) % fx]; d = np.hypot(x - bi - a - q[..., 0], y - bj - b - q[..., 1]); m = d < d1
            d2 = np.where(m, d1, np.minimum(d2, d)); d1 = np.where(m, d, d1); c = np.where(m, q[..., 2], c)
    return d1, d2 - d1, c
def srgb(l): return np.where(l <= .0031308, l * 12.92, 1.055 * np.clip(l, 1e-9, 1) ** (1 / 2.4) - .055)
def grad(t, cs):
    c = np.stack([lin(x) for x in cs]); t = np.clip(t, 0, 1) * (len(cs) - 1); i = np.minimum(t.astype(int), len(cs) - 2); f = (t - i)[..., None]; return c[i] * (1 - f) + c[i + 1] * f
def sai(n, l): Image.fromarray((np.clip(srgb(l), 0, 1) * 255).astype('uint8')).save(f'{TEX}/{n}.jpg', quality=88)
def nor(n, h, k):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k * N / 512; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k * N / 512
    v = np.stack([-dx, dy, np.ones_like(h)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True); Image.fromarray(((v * .5 + .5) * 255).astype('uint8')).save(f'{TEX}/{n}_n.jpg', quality=82)
# rocha: lascas facetadas (cada célula é um plano inclinado, como pedra lascada), estrias verticais e musgo leve
def lascas(fx, fy, s, wx, wy):
    g = np.random.default_rng(s).random((fy, fx, 5)); x, y = X * fx + wx, Y * fy + wy; bi, bj = np.floor(x).astype(int), np.floor(y).astype(int); best = np.full((N, N), -9.)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            q = g[(bj + b) % fy, (bi + a) % fx]; dx, dy = x - bi - a - q[..., 0], y - bj - b - q[..., 1]
            best = np.maximum(best, q[..., 2] * .5 + dx * (q[..., 3] - .5) * 1.1 + dy * (q[..., 4] - .5) * 1.1 - .75 * (dx * dx + dy * dy))
    return best
w1, w2 = pf(4, 4, 11) * .9, pf(4, 4, 29) * .9
A1, A2, A3 = lascas(5, 3, 3, w1, w2), lascas(11, 8, 5, w1 * 2, w2 * 2), lascas(27, 19, 8, w1 * 4, w2 * 4)
f, g, est = pf(5, 5, 41), pf(40, 40, 55, 4), pf(28, 4, 61, 4)
h = A1 * 1. + A2 * .42 + A3 * .28 + g * .16 + est * .08
h = (h - h.min()) / (h.max() - h.min()); borr = sum(np.roll(np.roll(h, i, 0), j, 1) for i in range(-24, 25, 8) for j in range(-24, 25, 8)) / 49
t = .5 + (h - borr) * 3.3 + (h - h.mean()) * .5 + (f - .5) * .7 + (g - .5) * .25 + (est - .5) * .3
a = grad(t, [COR['rocha_escura'], COR['rocha'], COR['rocha_clara']]); mu = np.clip((pf(4, 4, 77) - .62) * 4, 0, .35)[..., None]
sai('rocha', a); nor('rocha', h, 15)
# grama: tufos e fios
f = pf(5, 5, 101); fio = np.zeros((N, N)); im = Image.new('L', (N, N), 90); d = ImageDraw.Draw(im)
for _ in range(26000):
    x, y = rng.random(2) * N; an = rng.normal(-math.pi / 2, .7); L = rng.uniform(9, 24); q = int(rng.integers(50, 220))
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            if -30 < x + ox < N + 30 and -30 < y + oy < N + 30: d.line([x + ox, y + oy, x + ox + math.cos(an) * L, y + oy + math.sin(an) * L], fill=q, width=2)
fio = np.asarray(im, float) / 255
sai('grama', grad(fio * .7 + (f - .5) * .4 + .08, [COR['grama_escura'], COR['grama'], COR['grama_clara']])); nor('grama', fio, 1.4)
# areia: grão fino, ondulação do vento e seixos espalhados
rip = np.sin(2 * np.pi * (Y * 9 + X * 2 + 1.1 * pf(3, 3, 171))) * .5 + .5; gr = np.random.default_rng(6).random((N, N)); gr = (gr + np.roll(gr, 1, 0) + np.roll(gr, 1, 1)) / 3; ar = pf(5, 5, 181); d1, _, sx = cel(34, 34, 19); sei = np.clip((.34 - d1) / .1, 0, 1) * (sx > .86)
al = grad(.5 + (ar - .5) * .8 + (gr - .5) * .55 + (rip - .5) * .14, ['#a58a63', '#cdb385', '#e6d3a8']); sai('areia', al * (1 - sei[..., None]) + grad(.2 + .7 * np.modf(sx * 37)[0], ['#75685a', '#a39480', '#c9bda8']) * sei[..., None]); nor('areia', rip * .10 + ar * .3 + gr * .02 + sei * .06, 5)
# casca: sulcos verticais
w = pf(3, 3, 131) * .8; _, e, c = cel(12, 2, 9, w * 3, w); s = pf(24, 3, 141); sul = 1 - np.clip(e / .22, 0, 1)
sai('casca', grad(.45 + (s - .5) * 1.1 + (c - .5) * .25 - sul * .4, ['#4a3729', '#8a6a4d', '#b89a78'])); nor('casca', s * .7 - sul * .6 + c * .2, 8)
# folhas: atlas 2x2 com alfa. (0,0 em cima à esq.) ramo denso | cipó/hera pendente | fronde de samambaia | capim
S = 1024; im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
def mix(a, b, t): return tuple(int(int(a[i:i + 2], 16) * (1 - t) + int(b[i:i + 2], 16) * t) for i in (1, 3, 5)) + (255,)
def folha(cx, cy, an, L, W, cor):
    pts = [];
    for k in range(13):
        t = k / 12; pts.append((t, math.sin(math.pi * t ** .8) * W))
    P = [(cx + math.cos(an) * t * L - math.sin(an) * q, cy + math.sin(an) * t * L + math.cos(an) * q) for t, q in pts + [(t, -q) for t, q in pts[::-1]]]
    d.polygon(P, fill=cor); d.line([cx, cy, cx + math.cos(an) * L * .9, cy + math.sin(an) * L * .9], fill=tuple(int(v * .8) for v in cor[:3]) + (255,), width=1)
tom = lambda k: mix(COR['folha_escura'], COR['folha'], k * 2) if k < .5 else mix(COR['folha'], COR['folha_clara'], k * 2 - 1)
for i in range(620):
    r = 205 * math.sqrt(rng.random()) * (1 - i / 1500); an = rng.random() * 6.283; k = np.clip(i / 620 * .8 + rng.normal(0, .12), 0, 1); folha(256 + math.cos(an) * r, 256 + math.sin(an) * r, an + rng.normal(0, .8), rng.uniform(24, 42), rng.uniform(6, 10), tom(k))
for f0 in range(9):
    x = 552 + f0 * 52 + rng.normal(0, 8); L = rng.uniform(300, 495); y = 4
    while y < L: d.line([x, y, x, y + 14], fill=mix(COR['cipo'], '#2a4020', .3), width=3); [folha(x, y, math.pi / 2 + q * rng.uniform(.5, 1.2), rng.uniform(18, 34) * (1.1 - .5 * y / L), 8, tom(np.clip(rng.normal(.5, .2), 0, 1))) for q in (-1, 1)]; x += rng.normal(0, 1.5); y += 12
for k in range(46):
    y = 1016 - k * 10.6; L = 215 * math.sin(math.pi * min(1, (k + 7) / 53)) ** .75
    for q in (-1, 1): folha(256, y, -math.pi / 2 + q * 1.15, L, 5.5, tom(np.clip(.3 + k / 90 + rng.normal(0, .06), 0, 1)))
d.line([256, 1020, 256, 530], fill=mix(COR['cipo'], COR['folha_clara'], .4), width=5)
for i in range(90):
    x = 768 + rng.normal(0, 60); L = rng.uniform(200, 470); b = rng.normal(0, 60) + (x - 768) * .9; k = rng.random(); w = rng.uniform(4, 8); P = [(x + b * (j / 10) ** 2, 1022 - L * j / 10, w * (1 - j / 10)) for j in range(11)]
    d.polygon([(a - c, y) for a, y, c in P] + [(a + c, y) for a, y, c in P[::-1]], fill=mix(COR['grama_escura'], COR['grama_clara'], k))
# espalha a cor para fora do recorte (sem borda preta nos mipmaps)
a = np.asarray(im).astype(float); al = a[..., 3:]; pm = Image.fromarray((a[..., :3] * al / 255).astype('uint8')); A = Image.fromarray(al[..., 0].astype('uint8')); out = a[..., :3].copy(); falta = al[..., 0] < 250
for r in (3, 8, 24, 80):
    b = np.asarray(pm.filter(ImageFilter.GaussianBlur(r))).astype(float); k = np.asarray(A.filter(ImageFilter.GaussianBlur(r))).astype(float); ok = falta & (k > 6); out[ok] = np.clip(b[ok] / (k[ok, None] / 255), 0, 255); falta &= ~ok
out[falta] = [70, 120, 50]; Image.fromarray(np.dstack([out, al]).astype('uint8')).save(f'{TEX}/folhas.png', optimize=True)
print({f: os.path.getsize(f'{TEX}/{f}') // 1024 for f in os.listdir(TEX)})
