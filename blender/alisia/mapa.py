"""Mapa de Alísia: relevo, rio, lagos, morros com caverna. x = leste, y = norte, z = cima (m). Pouso em (0,0)."""
from comum import *
from ilha import dist_linha
LADO, POUSO_R = 1000., 24.
# rio: x, y, nível da água (sempre desce), largura
RIO = np.array([(-80, 560, 21, 12), (-105, 430, 17, 12), (-75, 320, 12.5, 13), (-45, 225, 9, 16), (25, 140, 7, 13), (78, 60, 5.6, 12), (82, -20, 4.6, 13), (45, -100, 3.6, 14), (0, -185, 2.6, 18), (45, -290, 1.8, 15), (120, -390, .8, 16), (130, -560, -1, 18)], float)
def curva(P, n=12):
    """Catmull-Rom."""
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); o = []
    for i in range(1, len(P) - 2):
        for t in np.arange(n) / n: a, b, c, d = P[i - 1:i + 3]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(o + [P[-2]])
RIOC = curva(RIO)
RIOC[:, 2] = np.minimum.accumulate(RIOC[:, 2])
# lagos: x, y, raio, nível, fundura
LAGOS = [(-45, 225, 42, 9., 4.5), (0, -190, 62, 2.6, 7.), (-215, 60, 34, 10.5, 4.)]
# poços cavados embaixo das outras cachoeiras (x, y, raio, nível, fundura), escritos por pocos.py
_p = os.path.join(SAIDA, 'pocos.json')
if os.path.exists(_p): LAGOS += [tuple(q) for q in json.load(open(_p))]
# encosta o rio no nível dos lagos por onde ele passa (vira corredeira curta na entrada e na saída)
for _x, _y, _R, _z, _f in LAGOS[:2]: RIOC[np.linalg.norm(RIOC[:, :2] - (_x, _y), axis=1) < _R * 1.06, 2] = _z
for _k in range(len(RIOC) - 2, -1, -1): RIOC[_k, 2] = max(RIOC[_k, 2], RIOC[_k + 1, 2])
# morros com caverna: centro, raio, altura, nível do chão em volta
MORROS = {
    'morro_a': dict(c=(215, 95), r=(62, 46), h=44, n=11., s=5),
    'morro_b': dict(c=(-190, -120), r=(66, 58), h=58, n=9., s=8),
    'morro_c': dict(c=(135, 285), r=(54, 48), h=38, n=16., s=13),
}
# titã: a montanha que dorme (centro, raio da clareira, nível, giro da frente, escala do modelo)
TITA = dict(c=(-340, 340), r=120., n=15., giro=.763, escala=2.0)   # fora da caminhada (420 m): paisagem, só se chega a ele de propósito
def rio_em(p):
    L = RIOC[:, :2]; seg = np.linalg.norm(np.diff(L, axis=0), axis=1); ac = np.r_[0, np.cumsum(seg)] / seg.sum(); d, t = dist_linha(p, L)
    return d, np.interp(t, ac, RIOC[:, 2]), np.interp(t, ac, RIOC[:, 3])
def borda_morro(m, p):
    """Distância relativa ao centro do morro (1 = borda), com contorno irregular."""
    d = (p - np.array(m['c'])) / np.array(m['r']); a = np.arctan2(d[:, 1], d[:, 0]); q = np.c_[np.cos(a), np.sin(a), a * 0]
    return np.linalg.norm(d, axis=1) / (1 + .16 * ruido(q * 1.4 + 3, m['s']) + .08 * ruido(q * 3.3, m['s'] + 1))
def altura(p):
    p = np.asarray(p, float); q = np.c_[p, np.zeros(len(p))]; r = np.linalg.norm(p, axis=1)
    h = 9 + 13 * fbm(q / 210, 71, 3) + 4.2 * fbm(q / 60, 72, 3) + .35 * ruido(q / 9, 73)
    # degraus de rocha: patamares com paredão curto
    e = fbm(q / 150 + 7, 74, 2) + .06 * fbm(q / 22, 76, 3); larg = .05 + .16 * suave(fbm(q / 90, 77, 2), -.2, .3); h += 8 * suave(e, .14, .14 + larg)
    # montanhas em volta
    n = 1 - np.abs(fbm(q / 620 + 3, 75, 3)); n2 = 1 - np.abs(fbm(q / 170 + 9, 78, 3)); h += suave(r, 400, 1500) * (40 + 300 * suave(n, .45, 1.) * n + 46 * n2 ** 2 * n) + suave(r, 385, 480) * 16
    d, nv, w = rio_em(p); k = suave(d, w * .55, w * .5 + 58); h = h * k + (nv + 1.3 + np.minimum(d, 60) * .035) * (1 - k)
    for x, y, R, z, f in LAGOS:
        dl = np.linalg.norm(p - (x, y), axis=1) / (R * (1 + .16 * ruido(np.c_[(p - (x, y)) / R, r * 0] * 1.5, 80))); k = suave(dl, 1.02, 1.8); h = h * k + (z + .9 + .5 * (dl - 1)) * (1 - k)
    for m in MORROS.values():
        k = suave(borda_morro(m, p), 1.12, 1.75); h = h * k + m['n'] * (1 - k)
    # corredor até a boca oeste do morro_a (o terreno tapava a entrada)
    a, b = np.array([140., 89.]), np.array([102., 86.]); t = np.clip((p - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1); k = suave(np.linalg.norm(p - a - t[:, None] * (b - a), axis=1), 5, 17); h = np.where(h > 11, h * k + 11 * (1 - k), h)
    # a margem dos lagos nunca fica abaixo da água
    for x, y, R, z, f in LAGOS:
        dl = np.linalg.norm(p - (x, y), axis=1) / R; h = np.where((dl < 1.9) & (d > w * .95), np.maximum(h, z + .4 - 9 * suave(dl, 1.4, 1.9)), h)
    h = np.where(d < w * .95, h * (1 - (c := 1 - suave(d, w * .3, w * .78))) + (nv - 1.05) * c, h)
    for x, y, R, z, f in LAGOS:
        dl = np.linalg.norm(p - (x, y), axis=1) / (R * (1 + .16 * ruido(np.c_[(p - (x, y)) / R, r * 0] * 1.5, 80))); c = 1 - suave(dl, .45, 1.04); h = h * (1 - c) + np.minimum(h, z - f) * c
    k = suave(np.linalg.norm(p - np.array(TITA['c']), axis=1), TITA['r'], TITA['r'] + 60); h = h * k + (TITA['n'] + .5 * ruido(np.c_[p / 16, r * 0], 85)) * (1 - k)
    k = suave(r, POUSO_R, POUSO_R + 38); return h * k + 9.5 * (1 - k)
