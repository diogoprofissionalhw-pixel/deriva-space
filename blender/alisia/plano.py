"""Onde fica cada ilha no céu, as pontes da subida a pé e os poços embaixo das cachoeiras."""
import json, os, math, numpy as np
SAIDA = os.environ.get('ALISIA_OUT', '/tmp/alisia'); PARTE = os.path.join(SAIDA, 'ilhas_partes')
def dados(n):
    a = os.path.join(PARTE, n + '.json'); return json.load(open(a)) if os.path.exists(a) else None
def gira(v, g): c, s = math.cos(math.radians(g)), math.sin(math.radians(g)); return np.array([v[0] * c - v[1] * s, v[0] * s + v[1] * c, *v[2:3]])
class Ilha:
    def __init__(s, id, peca, pos, giro=0., esc=1.): s.id, s.peca, s.pos, s.giro, s.esc, s.d = id, peca, np.array(pos, float), giro, esc, dados(peca)
    def ponto(s, p): return gira(np.array(p, float) * s.esc, s.giro) + s.pos
    def dir(s, d): return gira(np.array(d, float), s.giro)
    @property
    def raio(s): (a, b) = s.d['caixa']; return max(b[0] - a[0], b[1] - a[1]) / 2 * s.esc
FIXAS = [('A', 'gigante_a', (10, -233, 125), 180), ('B', 'gigante_b', (-45, 269, 92), 90), ('C', 'gigante_c', (-268, 60, 106), 0)]
# subida: de onde, para onde, peças no caminho, desvio lateral da curva
SAIDA_MORRO = np.array([115., 226., 34.6])
ROTAS = [('morro_c', 'B', ['pequena_a', 'media_a', 'pequena_c', 'pequena_b', 'media_b'], -160), ('B', 'C', ['pequena_d', 'media_c', 'pequena_a', 'pequena_e'], 34), ('C', 'A', ['pequena_b', 'media_d', 'pequena_f', 'media_a', 'pequena_d', 'pequena_e', 'pequena_c'], 40)]
# ilhas só de paisagem (id, peça, x, y, z, giro, escala)
SOLTAS = [('L1', 'media_b', 250, -80, 118, 40, 1.), ('L2', 'pequena_a', 205, -40, 96, 10, 1.), ('L3', 'pequena_e', 292, -120, 141, 90, 1.), ('L4', 'media_c', 330, 160, 150, 200, 1.), ('L5', 'media_d', -330, -260, 140, 120, 1.), ('L6', 'pequena_c', 120, -120, 150, 60, 1.), ('L7', 'pequena_f', -110, 130, 160, 0, 1.),
          ('F1', 'gigante_b', 640, 420, 260, 30, 1.5), ('F2', 'gigante_a', -760, 520, 300, 200, 1.6), ('F3', 'gigante_c', 560, -700, 240, 80, 1.5), ('F4', 'media_a', -620, -480, 210, 10, 2.), ('F5', 'media_d', 80, 860, 280, 70, 2.2), ('F6', 'gigante_b', -1150, -200, 380, 250, 2.)]
def monta():
    I = {i: Ilha(i, p, x, g) for i, p, x, g in FIXAS if dados(p)}; P = []
    for a, b, pecas, desvio in ROTAS:
        pecas = [p for p in pecas if dados(p)]
        if b not in I: continue
        pa = SAIDA_MORRO if a == 'morro_c' else I[a].pos; ra = 0 if a == 'morro_c' else I[a].raio; pb, rb = I[b].pos, I[b].raio; u = pb - pa; L = np.linalg.norm(u[:2]); u = u / L; lado = np.array([-u[1], u[0], 0]); R = [Ilha('', p, (0, 0, 0)).raio for p in pecas]
        vao = (L - ra - rb - 2 * sum(R)) / (len(pecas) + 1); x = ra * .9; ant = a; cad = []
        for k, (p, r) in enumerate(zip(pecas, R)):
            x += vao + r; t = x / L; i = f'{a[0]}{b}{k + 1}'; I[i] = Ilha(i, p, pa + u * x + lado * desvio * math.sin(math.pi * t), (k * 77) % 360); I[i].pos[2] = pa[2] + (pb[2] - pa[2]) * min(1, (x - ra * .9) / (L - ra * .9 - rb * .9)); x += r; cad.append(i)
        P += list(zip([a] + cad, cad + [b]))
    def liga(a, b):
        A = [(SAIDA_MORRO, None)] if a == 'morro_c' else [(I[a].ponto(q['pos']), I[a].dir(q['dir'])) for q in I[a].d['ancoras'] if q['tipo'] == 'ponte']
        B = [(I[b].ponto(q['pos']), I[b].dir(q['dir'])) for q in I[b].d['ancoras'] if q['tipo'] == 'ponte']
        def custo(x, y):
            v = y[0] - x[0]; n = np.linalg.norm(v[:2]) + 1e-6; w = v[:2] / n; return n + abs(v[2]) * 1.5 + (0 if x[1] is None else 25 * (1 - w @ x[1][:2])) + 25 * (1 + w @ y[1][:2])
        x, y = min(((x, y) for x in A for y in B), key=lambda q: custo(*q)); return x[0], y[0]
    # acerta os vãos: cada ilha do caminho anda até as pontes dos dois lados ficarem iguais
    for _ in range(50):
        for (a, m), (m2, b) in zip(P[:-1], P[1:]):
            if m != m2 or m in 'ABC': continue
            x, y = liga(a, m); z, w = liga(m, b); u, v = y - x, w - z; nu, nv = np.linalg.norm(u[:2]), np.linalg.norm(v[:2]); I[m].pos[:2] += (v[:2] / nv * (nv - nu) if nv > nu else u[:2] / nu * (nv - nu)) * .22; I[m].pos[2] += (v[2] - u[2]) * .25
    pontes = [(a, b, *liga(a, b)) for a, b in P]
    for i, p, x, y, z, g, e in SOLTAS:
        if dados(p): I[i] = Ilha(i, p, (x, y, z), g, e)
    return I, pontes
def quedas(I):
    """(ilha, lábio no mundo, direção, largura) de cada cachoeira."""
    return [(i, s.ponto(q['pos']), s.dir(q['dir']), q['largura'] * s.esc) for i, s in I.items() for q in s.d.get('quedas', [])]
if __name__ == '__main__':
    I, P = monta()
    for i, s in I.items(): print(i, s.peca, np.round(s.pos, 1), round(s.raio, 1))
    for a, b, x, y in P: n = np.linalg.norm((y - x)[:2]); print('ponte', a, b, 'vão', round(n, 1), 'sobe', round(y[2] - x[2], 1), 'graus', round(math.degrees(math.atan2(y[2] - x[2], n)), 1))
