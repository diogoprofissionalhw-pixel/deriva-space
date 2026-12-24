"""Esqueleto, poses e clipes do titã. Coordenadas do modelo: frente = -Y, z = cima, chão em z = 0 (antes da escala)."""
import math, numpy as np
V = lambda *a: np.array(a, float)
S, E, W = V(19, -6, 42), V(31, -10, 25), V(28, -34, 9)             # ombro, cotovelo, pulso (lado +x)
OSSO = {'base': (None, V(0, 24, 0)), 'tronco': ('base', V(0, 12, 14)), 'pescoco': ('tronco', V(0, -10, 45)), 'cabeca': ('pescoco', V(0, -25, 53)), 'mandibula': ('cabeca', V(0, -26, 49)),
        'palpebra_E': ('cabeca', V(8.7, -37.7, 59)), 'palpebra_D': ('cabeca', V(-8.7, -37.7, 59))}
for l, s in (('E', 1), ('D', -1)):
    m = V(s, 1, 1); OSSO.update({f'braco_{l}': ('tronco', S * m), f'antebraco_{l}': (f'braco_{l}', E * m), f'mao_{l}': (f'antebraco_{l}', W * m), f'garras_{l}': (f'mao_{l}', V(28, -41, 5) * m)})
def rot(x=0, y=0, z=0):
    x, y, z = map(math.radians, (x, y, z)); c, s = math.cos, math.sin
    return np.array([[c(z), -s(z), 0], [s(z), c(z), 0], [0, 0, 1]]) @ np.array([[c(y), 0, s(y)], [0, 1, 0], [-s(y), 0, c(y)]]) @ np.array([[1, 0, 0], [0, c(x), -s(x)], [0, s(x), c(x)]])
def quadro(d, n): d = d / np.linalg.norm(d); n = n - d * (n @ d); n = n / np.linalg.norm(n); return np.stack([d, n, np.cross(d, n)], 1)
# parâmetros de uma pose. x positivo = baixa a frente (nariz para o chão). mE/mD = pulso no mundo, gE/gD = giro da mão, c = garras fechadas, pol = para onde vai o cotovelo
NEUTRA = dict(t=V(0, 0, 0), tr=V(0, 0, 0), pr=V(0, 0, 0), cr=V(0, 0, 0), j=9., pal=0., mE=W.copy(), mD=W * V(-1, 1, 1), gE=V(0, 0, 0), gD=V(0, 0, 0), cE=0., cD=0., pE=V(1, .4, .5), pD=V(-1, .4, .5))
def pose(**k): return {**NEUTRA, **{a: (np.array(b, float) if isinstance(b, (tuple, list)) else b) for a, b in k.items()}}
SONO = pose(t=(0, 5, -27), tr=(12, 0, 0), pr=(36, 0, 0), cr=(-33, 0, 7), j=-17, pal=1, mE=(33, -41, -3), mD=(-31, -38, -3), gE=(12, 0, 12), gD=(12, 0, -16), cE=26, cD=26, pE=(1, .3, .15), pD=(-1, .3, .15))
def fk(p):
    """Matriz (R, pos) de cada osso no espaço do modelo."""
    P = {'base': (np.eye(3), OSSO['base'][1])}
    def filho(b, R, solto=None): pai, h = OSSO[b]; Rp, q = P[pai]; P[b] = (R, q + Rp @ (h - OSSO[pai][1]) if solto is None else solto)
    Rt = rot(*p['tr']); filho('tronco', Rt); P['tronco'] = (Rt, P['tronco'][1] + p['t'])
    Rn = Rt @ rot(*p['pr']); filho('pescoco', Rn); Rc = Rn @ rot(*p['cr']); filho('cabeca', Rc); filho('mandibula', Rc @ rot(p['j']))
    for l, s in (('E', 1), ('D', -1)):
        filho(f'palpebra_{l}', Rc @ rot(-78 * (1 - p['pal']))); m = V(s, 1, 1); a, b, c = S * m, E * m, W * m; filho(f'braco_{l}', Rt); o = P[f'braco_{l}'][1]; d = p['m' + l] - o; L1, L2 = np.linalg.norm(b - a), np.linalg.norm(c - b); D = np.linalg.norm(d); D2 = np.clip(D, abs(L1 - L2) + .5, (L1 + L2) * .995); u = d / D
        k = (L1 * L1 + D2 * D2 - L2 * L2) / (2 * D2); h = math.sqrt(max(L1 * L1 - k * k, 0)); q = p['p' + l]; q = q - u * (q @ u); q = q / np.linalg.norm(q); cot, pul = o + u * k + q * h, o + u * D2
        nr = np.cross(b - a, c - b); nn = np.cross(cot - o, pul - cot); nn = nn if np.linalg.norm(nn) > 1e-3 else nr
        P[f'braco_{l}'] = (quadro(cot - o, nn) @ quadro(b - a, nr).T, o); P[f'antebraco_{l}'] = (quadro(pul - cot, nn) @ quadro(c - b, nr).T, cot); Rm = rot(*p['g' + l]); P[f'mao_{l}'] = (Rm, pul); filho(f'garras_{l}', Rm @ rot(p['c' + l]))
    return P
def mistura(a, b, t): return {k: a[k] * (1 - t) + b[k] * t for k in a}
lento = lambda t: t * t * (3 - 2 * t); bate = lambda t: t ** 3; solta = lambda t: 1 - (1 - t) ** 3
OLHA = pose()
RUGE = pose(t=(0, 2, 4), tr=(-12, 0, 0), pr=(-16, 0, 0), cr=(-4, 0, 0), j=30)
def ergue(l, **k):   # braço l no alto; o outro apoia
    s = 1 if l == 'E' else -1; o = dict(t=(-3 * s, 3, 3), tr=(-13, -5 * s, 12 * s), pr=(-4, 0, -8 * s), cr=(4, 0, 0), j=16); o['m' + l] = (32 * s, -20, 72); o['g' + l] = (-55, 0, 0); o['c' + l] = 18; o['p' + l] = (s, .6, .1); return pose(**{**o, **k})
def desce(l, x=15, y=-50):
    s = 1 if l == 'E' else -1; o = dict(t=(2 * s, -5, -9), tr=(20, 4 * s, -14 * s), pr=(-10, 0, 6 * s), cr=(-8, 0, 0), j=22); o['m' + l] = (x * s, y, 7.5); o['c' + l] = -6; o['p' + l] = (s, .3, .6); return pose(**o)
def varre(l, a, z=8.):
    s = 1 if l == 'E' else -1; r = 47; an = math.radians(a); o = dict(t=(0, -4, -10), tr=(14, 0, (a - 25) * -.42 * s), pr=(-6, 0, 0), cr=(-6, 0, -(a - 25) * .2 * s), j=18); o['m' + l] = (math.sin(an) * r * s, -8 - math.cos(an) * r * .86, z); o['g' + l] = (0, 0, a * .9 * s); o['p' + l] = (s, .5, .5); return pose(**o)
# clipe: laço?, [(tempo, pose, curva)], golpes [(tempo, tipo, x, y, raio)] em metros do modelo
CLIPES = {
    'dormindo': (True, [(0, SONO), (3.2, {**SONO, 't': SONO['t'] + V(0, 0, 1.1), 'tr': SONO['tr'] + V(-1.2, 0, 0), 'pr': SONO['pr'] + V(1, 0, 0)}, lento), (7, SONO, lento)], []),
    'acordar': (False, [(0, SONO), (.5, {**SONO, 'pal': .5, 't': SONO['t'] + V(.6, 0, .4)}, lento), (.9, {**SONO, 'pal': .1, 't': SONO['t'] + V(-.6, 0, 1)}, lento), (1.6, {**SONO, 'pal': 0., 'cr': SONO['cr'] + V(-6, 0, -8), 'j': -8.}, lento),
        (2.9, pose(t=(0, 0, -15), tr=(16, 0, 6), pr=(8, 0, -8), cr=(-10, 0, 0), j=-4, mE=(31, -30, 9)), lento), (4.3, pose(t=(0, 1, -2), tr=(3, 0, -4), pr=(6, 0, 4), cr=(0, 0, 0), j=0), lento), (5.1, pose(t=(0, 2, 1), tr=(4, 0, 0), pr=(14, 0, 0), cr=(8, 0, 0), j=-6), lento), (5.7, RUGE, solta),
        (6.2, {**RUGE, 'cr': V(-6, 0, 6)}, lento), (6.7, {**RUGE, 'cr': V(-4, 0, -6)}, lento), (7.3, {**RUGE, 'j': 26.}, lento), (8.2, OLHA, lento)], [(5.7, 'rugido', 0, -40, 0)]),
    'parado': (True, [(0, OLHA), (2, pose(t=(1, 0, -1.4), tr=(1.5, 1, 2), pr=(1, 0, 3), cr=(1, 0, 0), j=5), lento), (4, pose(t=(-1, 0, 0), tr=(0, -1, -2), pr=(-1, 0, -3), j=10), lento), (5, OLHA, lento)], []),
    'rugido': (False, [(0, OLHA), (.7, pose(t=(0, 2, -2), tr=(5, 0, 0), pr=(15, 0, 0), cr=(8, 0, 0), j=-6), lento), (1.15, RUGE, solta), (1.6, {**RUGE, 'cr': V(-6, 0, 7)}, lento), (2.1, {**RUGE, 'cr': V(-4, 0, -7)}, lento), (2.7, {**RUGE, 'j': 26.}, lento), (3.5, OLHA, lento)], [(1.15, 'pedras', 0, 0, 0)]),
    'mordida': (False, [(0, OLHA), (.9, pose(t=(0, 5, 0), tr=(-8, 0, 0), pr=(-14, 0, 0), cr=(10, 0, 0), j=14), lento), (1.2, pose(t=(0, 6, 1), tr=(-9, 0, 0), pr=(-15, 0, 0), cr=(8, 0, 0), j=30), lento), (1.55, pose(t=(0, -9, -14), tr=(33, 0, 0), pr=(20, 0, 0), cr=(-24, 0, 0), j=28), bate), (1.68, pose(t=(0, -9, -15), tr=(34, 0, 0), pr=(21, 0, 0), cr=(-23, 0, 0), j=-12), bate),
        (2.3, pose(t=(0, -8, -13), tr=(32, 0, 0), pr=(16, 0, 4), cr=(-20, 0, 5), j=-10), lento), (3.4, OLHA, lento)], [(1.6, 'mordida', 0, -59, 13)]),
    'morrer': (False, [(0, OLHA), (.6, pose(t=(0, 4, 2), tr=(-14, 0, 8), pr=(-18, 0, 10), cr=(-6, 0, 8), j=30), solta), (1.7, pose(t=(3, 0, -5), tr=(4, 8, 10), pr=(4, 0, 14), cr=(0, 0, 10), j=20), lento), (2.9, pose(t=(0, -2, -12), tr=(14, 0, -6), pr=(4, 0, -10), cr=(-4, 0, 0), j=16, pal=.4, mE=(30, -34, 7)), lento),
        (3.7, {**SONO, 'j': 6., 'pal': .8, 'cr': V(-30, 0, -4)}, bate), (3.95, {**SONO, 't': SONO['t'] + V(0, 0, 1.6), 'pal': .9, 'j': 2., 'cr': V(-28, 0, 0)}, solta), (4.4, {**SONO, 'j': 3.}, bate), (6, {**SONO, 'j': 3.}, lento)], [(3.7, 'queda', 0, -36, 0)]),
    'adormecer': (False, [(0, OLHA), (1.2, pose(t=(0, 0, -4), tr=(6, 0, 4), pr=(8, 0, 5), j=0, pal=.3), lento), (3.4, {**SONO, 't': SONO['t'] + V(0, 0, 5), 'pal': .7, 'j': -8.}, lento), (4.6, SONO, lento)], []),
}
for l, s in (('E', 1), ('D', -1)):
    CLIPES[f'pancada_{l}'] = (False, [(0, OLHA), (1.05, ergue(l), lento), (1.35, ergue(l, t=(-3 * s, 4, 4)), lento), (1.65, desce(l), bate), (1.8, {**desce(l), 't': desce(l)['t'] + V(0, 0, 1.2)}, solta), (2.5, desce(l), lento), (3.4, OLHA, lento)], [(1.65, 'pancada', 15 * s, -58, 15)])
    CLIPES[f'varrida_{l}'] = (False, [(0, OLHA), (.9, varre(l, 88, 16), lento), (1.2, varre(l, 94, 12), lento), (1.5, varre(l, 50), bate), (1.75, varre(l, 5), lambda t: t), (2.0, varre(l, -32), solta), (2.4, varre(l, -36, 12), lento), (3.4, OLHA, lento)], [(1.35, 'varrida', 0, -8, 62)])
def amostra(ch, t):
    a = ch[0]
    for b in ch[1:]:
        if t <= b[0]: return mistura(a[1], b[1], b[2]((t - a[0]) / (b[0] - a[0])))
        a = b
    return ch[-1][1]
