"""Cava um poço onde cada cachoeira bate no chão fora de lago ou rio (rodar antes de chao.py)."""
import json, os
P0 = os.path.join(os.environ['ALISIA_OUT'], 'pocos.json')
if os.path.exists(P0): os.remove(P0)
from mapa import *
import plano
I, _ = plano.monta(); out = []
for i, p, d, w in plano.quedas(I):
    if i[0] == 'F': continue
    q = (p + d * 1.6)[:2]; 
    if any(k != i and np.linalg.norm(s.pos[:2] - q) < s.raio * .8 and s.pos[2] < p[2] - 5 for k, s in I.items()): continue
    dr, nv, wr = rio_em(q[None])
    if dr[0] < wr[0] * .5 or any(np.linalg.norm(q - (x, y)) < R * .8 for x, y, R, z, f in LAGOS): continue
    h = float(altura(q[None])[0]); R = 8 + w * 1.6; a = np.arange(16) * math.pi / 8; borda = altura(q + np.c_[np.cos(a), np.sin(a)] * R * 1.3).min(); niv = float(nv[0]) if dr[0] < R * 1.4 + wr[0] else float(min(h, borda)) - .4; out.append([round(float(q[0]), 1), round(float(q[1]), 1), round(R, 1), round(niv, 2), 2.6])
json.dump(out, open(P0, 'w')); print('poços', out)
