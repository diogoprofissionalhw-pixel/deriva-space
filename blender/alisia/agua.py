"""Água de Alísia: textura de ondas sem emenda, malha única de rio+lagos com fundura e espuma, material.
Cor (Col RGBA) já traz o visual pronto; o segundo UV, `Agua`, leva (fundura em m, espuma 0..1) para o shader do jogo (agua_alisia.js)."""
from mapa import *
AGUA_TILE = 7.
def tex_ondas(N=1024):
    """Soma de ondas com frequência inteira (repete sem emenda), cristas finas, mais ondinhas cruzadas."""
    from PIL import Image
    r = np.random.default_rng(5); y, x = np.mgrid[0:N, 0:N] / N * 2 * np.pi; h = np.zeros((N, N))
    wx, wy = [sum(r.normal(0, .3 / q) * np.sin(i * x + j * y + r.uniform(0, 6.283)) for i, j in ((1, 2), (2, -1), (3, 2), (-2, 3)) for q in (1,)) for _ in (0, 1)]; x, y = x + wx, y + wy
    for k in range(120):
        f = 1.6 * 1.028 ** k + r.uniform(0, 1); a = r.normal(1.1, 1.4); i, j = round(f * math.cos(a)), round(f * math.sin(a))
        if i and j: q = math.hypot(i, j); s = np.sin(i * x + j * y + r.uniform(0, 6.283) + .6 * np.sin(x * round(r.uniform(1, 3)) + r.uniform(0, 6)) ); h += (1 - np.abs(s)) ** 1.6 / q ** 1.15 if k % 3 == 0 and k < 40 else .5 * s / q ** 1.15
    h = (h - h.mean()) / h.std(); dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 6.5, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 6.5; v = np.stack([-dx, dy, np.ones_like(h)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True); Image.fromarray(((v * .5 + .5) * 255).astype('uint8')).save(f'{TEX}/agua_n.jpg', quality=90)
def agua_mat():
    if bpy.data.materials.get('M_agua'): return bpy.data.materials['M_agua']
    if not os.path.exists(f'{TEX}/agua_n.jpg'): tex_ondas()
    m = material('M_agua', rug=.05, normal='agua_n.jpg', dupla=True); nt = m.node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); vc = next(x for x in nt.nodes if x.type == 'VERTEX_COLOR'); nt.links.new(vc.outputs[1], b.inputs['Alpha']); b.inputs['IOR'].default_value = 1.333; b.inputs['Specular IOR Level'].default_value = .5
    next(x for x in nt.nodes if x.type == 'NORMAL_MAP').inputs[0].default_value = .32; m.surface_render_method = 'BLENDED'; return m
def cor_agua(prof, esp):
    """Rasa: clara e quase transparente. Funda: verde-azul escuro. Espuma por cima."""
    p = np.clip(prof, 0, 9)[:, None]; T = np.exp(-p * np.array([.95, .24, .2])); fundo = np.array([.012, .1, .125]); rasa = np.array([.2, .42, .36]); c = fundo + (rasa - fundo) * T; a = 1 - .9 * np.exp(-p * .62); e = np.clip(esp, 0, 1)[:, None]
    return np.c_[c * (1 - e) + .86 * e, np.clip(np.maximum(a, e * .9), .06, .95)]
def pinta(o, prof, esp):
    me = o.data; c = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); c.data.foreach_set('color', cor_agua(prof, esp).astype(np.float32).ravel()); me.color_attributes.active_color = c
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); u = me.uv_layers.get('Agua') or me.uv_layers.new(name='Agua'); u.data.foreach_set('uv', np.c_[prof, esp][li].astype(np.float32).ravel()); me.uv_layers.active = me.uv_layers[0]
def malha_agua(quedas=()):
    """Uma superfície só (sem folhas sobrepostas), em grade de 2 m, recortada na margem. quedas: [(x, y, largura)]."""
    st = 2.; a = np.arange(-500, 500 + st, st); n = len(a); X, Y = np.meshgrid(a, a); p = np.c_[X.ravel(), Y.ravel()]; d, W, w = rio_em(p); tem = d < w * 1.25; W = W.copy()
    # comprimento ao longo do rio, para a onda correr com a corrente
    L = RIOC[:, :2]; tot = np.linalg.norm(np.diff(L, axis=0), axis=1).sum(); D, t = dist_linha(p, L)
    for x, y, R, z, f in LAGOS[::-1]:
        dl = np.linalg.norm(p - (x, y), axis=1); k = dl < R * 1.28; rio = (d < w * .95) & (dl > R * 1.02); k &= ~rio; W[k] = z; tem |= k
    h = altura(p); prof = W - h; F = np.arange(n * (n - 1)).reshape(n - 1, n)[:, :-1].ravel(); F = np.c_[F, F + 1, F + n + 1, F + n]; ok = tem[F].all(1) & (prof[F].max(1) > -.05) & (np.ptp(W[F], axis=1) < 1.6); F = F[ok]
    u, inv = np.unique(F, return_inverse=True); v = np.c_[p[u], W[u] - np.clip(-prof[u], 0, 1) * .0]; o = malha('agua', v, inv.reshape(-1, 4), [agua_mat()]); pr = np.maximum(prof[u], 0)
    # espuma: margem, corredeiras (onde o nível cai) e pé das cachoeiras
    G = np.gradient(W.reshape(n, n), st); inc = np.hypot(*G).ravel()[u]; r = .5 + .5 * fbm(np.c_[v[:, :2] / 3.1, v[:, 0] * 0], 400, 3); esp = .55 * suave(-pr, -.34, -.04) * suave(r, .35, .75) + suave(inc, .035, .16) * suave(r, .25, .7) * .9
    for x, y, wq in quedas: q = np.linalg.norm(v[:, :2] - (x, y), axis=1); esp = np.maximum(esp, suave(-q, -(wq * .9 + 5), -(wq * .35 + .6)) * (.35 + .75 * r))
    if normais(o.data)[:, 2].mean() < 0: o.data.flip_normals()
    li = np.empty(len(o.data.loops), np.int32); o.data.loops.foreach_get('vertex_index', li); o.data.uv_layers.new(name='UV').data.foreach_set('uv', (v[li, :2] / AGUA_TILE).astype(np.float32).ravel()); pinta(o, pr, esp); print('água', tris(o), 'fundura máx', round(float(pr.max()), 1)); return o
if __name__ == '__main__': tex_ondas()
