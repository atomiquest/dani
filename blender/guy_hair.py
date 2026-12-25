"""The doll's hair, brows, moustache and beard (doll space: cm, 34 cm tall, Z up, faces -Y).
build() -> [hair, brows, moustache, beard]; run as a script -> assets/guy_hair.glb.
Hair = guide surfaces (an outer and an inner sheet of curves from the parting to the tips, nine stations from the front
edge round the back to the other front edge) that 260 tapered locks and 78 loose strands interpolate, plus a scalp cap.
Everything geometric is plain numpy; Blender is only imported in build()."""
import sys, os, math, json, struct, numpy as np
ROOT = '/home/claude/div'
for _p in ('/lib', '/src'):
    if ROOT + _p not in sys.path: sys.path.insert(0, ROOT + _p)
C, R = np.array([0, .2, 29.2]), np.array([3.35, 3.7, 4.55])      # shared skull ellipsoid
TILE = 14.0                                                       # cm of hair covered by one texture tile, both ways
sstep = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# ------------------------------------------------------------------ guide sheets
# five stations on the +X side: A front edge, B front, C side, D back side, E back centre; 13 points each, root -> tip
_O = [[(.05,-1.72,33.12),(.60,-2.02,33.02),(1.28,-2.36,32.42),(1.84,-2.55,31.6),(2.34,-2.6,30.7),(2.66,-2.55,29.75),(2.92,-2.42,28.7),(3.08,-2.32,27.6),(3.2,-2.28,26.5),(3.36,-2.36,25.4),(3.55,-2.5,24.3),(3.45,-2.6,23.15),(3.05,-2.62,21.85)],
      [(.05,-1.0,33.55),(.62,-1.2,33.88),(1.45,-1.4,33.52),(2.25,-1.55,32.65),(2.95,-1.6,31.5),(3.4,-1.6,30.3),(3.74,-1.55,29.0),(3.86,-1.5,27.8),(3.98,-1.5,26.6),(4.22,-1.55,25.4),(4.48,-1.65,24.2),(4.54,-1.7,23.05),(4.15,-1.65,21.7)],
      [(.05,.1,33.74),(.65,.1,34.02),(1.5,.15,33.72),(2.4,.2,32.85),(3.15,.3,31.7),(3.68,.4,30.4),(4.06,.5,29.0),(4.14,.6,27.7),(4.26,.7,26.4),(4.56,.8,25.2),(4.88,.9,24.0),(4.95,.95,22.85),(4.6,.95,21.5)],
      [(.05,1.15,33.55),(.5,1.6,33.78),(1.2,2.25,33.35),(1.9,2.95,32.4),(2.45,3.5,31.2),(2.86,3.85,29.9),(3.08,4.05,28.5),(3.14,4.08,27.2),(3.22,4.12,25.9),(3.4,4.28,24.7),(3.6,4.48,23.5),(3.6,4.5,22.35),(3.35,4.25,21.15)],
      [(0,1.85,33.27),(0,2.5,33.32),(0,3.2,32.75),(0,3.85,31.8),(0,4.33,30.6),(0,4.6,29.3),(0,4.68,27.9),(0,4.68,26.6),(0,4.76,25.3),(0,4.95,24.1),(0,5.1,23.0),(0,5.05,21.95),(0,4.75,20.95)]]
_SKEW = np.array([[0,0,0,0,0,.02,.05,.06,.05,.0,-.05,-.05,0],[0,0,0,0,.02,.04,.08,.16,.2,.16,.04,.0,.05],[0,0,0,0,.02,.05,.08,.28,.4,.28,.06,.06,.1],[0,0,0,0,0,.02,.05,.12,.15,.1,.0,-.02,.05]])   # extra width of the -X side
_I = [[(2.72,-1.98,29.7),(2.98,-1.55,28.6),(2.99,-1.35,27.5),(2.86,-1.3,26.4),(2.66,-1.35,25.3),(2.5,-1.55,24.2),(2.45,-1.95,23.2),(2.5,-2.3,22.4)],
      [None,(3.34,-.9,28.8),(3.27,-.7,27.6),(3.12,-.6,26.5),(2.97,-.6,25.4),(2.87,-.8,24.2),(2.9,-1.2,23.1),(3.1,-1.7,22.2)],
      [None,(3.44,.4,28.8),(3.34,.5,27.6),(3.16,.6,26.4),(3.0,.7,25.2),(2.95,.75,24.0),(3.1,.8,22.9),(3.6,.9,22.0)],
      [None,(2.42,2.87,28.5),(2.36,2.77,27.2),(2.3,2.66,25.9),(2.25,2.6,24.7),(2.25,2.6,23.5),(2.3,2.65,22.4),(2.4,2.75,21.5)],
      [None,(0,3.95,27.9),(0,3.75,26.6),(0,3.5,25.3),(0,3.3,24.1),(0,3.15,23.0),(0,3.1,22.0),(0,3.1,21.2)]]
def _sheets():
    from scipy.interpolate import RectBivariateSpline as RBS
    O = np.array(_O, float); I = np.zeros_like(O)
    for i in range(5):
        for k in range(13):
            q = _I[i][k - 5] if k >= 5 else None
            I[i, k] = q if q is not None else C + (O[i, k] - C) / np.linalg.norm((O[i, k] - C) / R) * 1.008
    rng = np.random.default_rng(3); out = []
    for G, amp in ((O, .13), (I, .03)):
        M = G[3::-1] * [-1, 1, 1]; M[..., 0] -= _SKEW[::-1] * (1 if amp > .1 else .3); G = np.concatenate([G, M])      # the other side: a = 0..8
        n = outward(G); wob = rng.normal(0, 1, (9, 13)); wob = (wob + np.roll(wob, 1, 1) + np.roll(wob, 2, 1)) / 1.73
        G = G + n * (wob * amp * sstep(1, 6, np.arange(13)))[..., None]   # break the mirror symmetry a little
        out.append([RBS(np.arange(9), np.arange(13), G[..., c], s=0) for c in range(3)])
    return out
def outward(p):                                                           # smooth outward direction of the whole hair mass
    p = np.asarray(p, float); d = p - C; up = sstep(27.5, 30.5, p[..., 2]); n = np.stack([d[..., 0] / 4.4**2, d[..., 1] / 4.5**2, up * np.maximum(d[..., 2], 0) / 4.7**2 + .012], -1); return unit(n)
class Field:
    def __init__(s):
        s.O, s.I = _sheets(); a = np.linspace(0, 8, 801); p = s.ev(s.O, a, np.full(801, 8.)); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        s.len, s.a_, s.L_ = L[-1], a, L; s.dens = np.gradient(L, a)       # cm per unit of a around the head
    ev = staticmethod(lambda S, a, t: np.stack([f.ev(np.clip(a, 0, 8), np.clip(t, 0, 12)) for f in S], -1))
    def a_of(s, u): return np.interp(np.clip(u, 0, 1) * s.len, s.L_, s.a_)
    def cm(s, a): return np.interp(a, s.a_, s.dens)
    def pos(s, a, t, d): o, i = s.ev(s.O, a, t), s.ev(s.I, a, t); return i + (o - i) * np.asarray(d)[..., None]

# ------------------------------------------------------------------ keep-out volumes (rest pose)
def push_out(p, m):
    p = p.copy()
    for c, r in ((C, R), (np.array([0, -.8, 27.25]), np.array([2.95, 3.2, 4.05])), (np.array([3.1, .65, 28.45]), np.array([.62, .82, 1.2])), (np.array([-3.1, .65, 28.45]), np.array([.62, .82, 1.2]))):          # skull, cheeks and jaw, ears
        q = np.linalg.norm((p - c) / (r + m), axis=-1); k = q < 1; p[k] = c + (p[k] - c) / np.maximum(q[k], .2)[:, None]
    k = (p[:, 2] < 24.6) & (np.hypot(p[:, 0], p[:, 1]) < 1.5 + m); p[k, :2] *= ((1.5 + m) / np.maximum(np.hypot(p[k, 0], p[k, 1]), .3))[:, None]
    return p
def shoulder(x, y):                                                       # height of collar, shoulders and sleeves (fitted to the shirt)
    x = np.abs(x); top = np.interp(x, [0, 1.6, 2.2, 2.8, 3.2, 3.6, 4.0, 4.5, 5.0, 5.6, 6.5], [22.6, 22.5, 22.45, 22.27, 21.97, 21.7, 21.48, 21.22, 20.9, 20.4, 19.5]); k = np.interp(x, [0, 1.6, 2.2, 3.0, 3.6, 4.0, 5.0], [.45, .60, .85, 1.05, 1.1, 1.3, 1.6])
    return np.where(np.hypot(x, y) < 2.15, 23.25, np.maximum(top - k * np.square(y), np.where((x < 3.1) & (np.abs(y) < 2.45), 21.6 - .9 * np.maximum(np.abs(y) - 1.6, 0), 15.)))

# ------------------------------------------------------------------ one lock
_X = {4: ([-1, 0, 1, 0], [0, 1, 0, -.6]), 8: ([-1, -.62, 0, .62, 1, .55, 0, -.55], [0, .8, 1, .8, 0, -.45, -.6, -.45]), 6: ([-1, -.45, .45, 1, .4, -.4], [0, .95, .95, 0, -.55, -.55]),
      5: ([-1, 0, 1, .4, -.4], [0, 1, 0, -.6, -.6]), 3: ([-.87, .87, 0], [-.5, -.5, 1])}
def lock_mesh(P, w, h, M, u0, v0, v1, roll, rng, mass=.62, groove=.3, soft=True):
    """P centre line [n,3], w/h half width and thickness per ring, M points per ring -> verts, faces, uv, normals, (ring index, side position b)"""
    n = len(P); T = unit(np.gradient(P, axis=0)); N = outward(P); N = unit(N - T * (N * T).sum(1, keepdims=True)); B = np.cross(T, N)
    c, s = np.cos(roll)[:, None], np.sin(roll)[:, None]; N, B = N * c + B * s, B * c - N * s; xb, xn = map(np.array, _X[M]); xb = xb.astype(float); xn = xn.astype(float)
    top = xn > .5; g = np.ones((n, M)); s_ = np.linspace(0, 1, n)
    if groove: g[:, top] += groove * np.stack([np.sin(2 * np.pi * (s_ * rng.uniform(.6, 1.6) + rng.random())) for _ in range(top.sum())], 1)
    ring = P[:, None] + B[:, None] * (w[:, None] * xb)[..., None] + N[:, None] * (h[:, None] * xn * g)[..., None]
    V = np.concatenate([ring[:-1].reshape(-1, 3), np.repeat(P[-1:], M, 0)]); k = n - 1      # the point has one vertex per side, so both sides keep their own shading
    e = np.roll(ring, -1, 1) - np.roll(ring, 1, 1); nn = unit(np.cross(T[:, None], e)); nn *= np.sign((nn * (ring - P[:, None])).sum(-1).sum(1))[:, None, None]
    o = outward(P)[:, None]; f = mass * (sstep(*((-.35, .5) if soft else (.02, .55)), (nn * o).sum(-1)) * (xn > -.1))[..., None]; nn = unit(nn * (1 - f) + o * f); Nn = nn.reshape(-1, 3)
    wm = w.max(); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; L /= L[-1]
    U = np.concatenate([np.stack([np.broadcast_to(u0 + xb * wm / TILE, (k, M)), np.broadcast_to((v0 + (v1 - v0) * L[:-1])[:, None], (k, M))], -1).reshape(-1, 2), np.stack([u0 + xb * wm / TILE * .2, np.full(M, v1)], -1)])
    r, j = np.meshgrid(np.arange(k - 1), np.arange(M), indexing='ij'); a = (r * M + j).ravel(); b = (r * M + (j + 1) % M).ravel()
    F = np.concatenate([np.stack([a, b, b + M], 1), np.stack([a, b + M, a + M], 1), np.stack([(k - 1) * M + np.arange(M), (k - 1) * M + (np.arange(M) + 1) % M, k * M + np.arange(M)], 1)])
    t = V[F[: M * 2]]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); cen = P[np.minimum(F[: M * 2].min(1) // M, n - 1)]
    if (fn * (t.mean(1) - cen)).sum() < 0: F = F[:, ::-1]
    return V, F, U, Nn, np.repeat(np.arange(n), M), np.r_[np.tile(xb, k), 0 * xb], np.tile(xn, n)

# ------------------------------------------------------------------ the groom
def groom(skin=None, seed=11):
    """three clump levels: 15 big hanks > 42 clumps > single locks; clumping, wave and curl grow from root to tip"""
    rng = np.random.default_rng(seed); F = Field(); locks = []; r = rng.uniform; g = rng.normal
    nb = 15; hub = (np.arange(nb) + .5 + r(-.24, .24, nb)) / nb; hub[0], hub[-1] = .030, .970; big = [dict(ph=r(0, 6.28) if i % 3 == 0 else None, curl=r(-.75, -.15) if r() < .62 else r(.3, .85), side=g(0, .34), long=-abs(g(0, .24)), amp=r(.8, 1.45), tint=np.exp(g(0, .16))) for i in range(nb)]
    for i in range(nb):                                                    # neighbouring hanks wave almost in step
        if big[i]['ph'] is None: big[i]['ph'] = big[i - 1]['ph'] + g(0, .7)
    big[0].update(curl=-.35, side=.25, long=-.2); big[-1].update(curl=-.2, side=-.2, long=-.1); big[2].update(curl=-.55); big[3].update(curl=.6, long=-.3); big[-3].update(curl=.85, side=-.1, long=-.55)
    def add(kind, u, d, t0, t1, w, n, M, tint, bleach=0., K=.3, **k):
        i = int(np.argmin(np.abs(hub - u))); b = big[i]; v = (u - hub[i]) * F.len                               # v = cm from the middle of the hank
        locks.append(dict(kind=kind, u=u, d=d, t0=t0, t1=t1 + b['long'] * (kind != 'in'), w=w, n=n, M=M, tint=tint * b['tint'], bleach=bleach, pull=-v * K, valley=min((v / .72)**2, 1.6) * (.13 if kind in ('out', 'acc') else .06), off=k.get('off', 0.),
                          ph=b['ph'] + k.get('ph', 0.) + .35 * v, curl=b['curl'] + k.get('curl', 0.), side=b['side'] + k.get('side', 0.), spread=k.get('spread', 0.), amp=b['amp'] * k.get('amp', 1.), roll=k.get('roll', g(0, .15)), cross=k.get('cross', 0.), wild=k.get('wild', .06), lift=k.get('lift', 0.)))
    m = 40                                                                 # 1 backing: wide dark locks close to the scalp
    for i in range(m): add('in', .022 + .956 * (i + .5 + r(-.2, .2)) / m, r(.08, .32), r(4.2, 5.2) - 1.6 * (i in (0, 1, m - 2, m - 1)), 12 - abs(g(0, .4)), r(.44, .60), 9, 5, .62 * np.exp(g(0, .12)), K=.08, ph=g(0, .5), curl=r(-.15, .1), amp=.6)
    m = 28                                                                 # 2 middle layer
    for i in range(m):
        u = (i + .5 + r(-.25, .25)) / m; ph = g(0, .3)
        for j in range(2): add('mid', .02 + .96 * u, r(.44, .68), r(1.4, 3.0) * (0 if i in (0, 1, m - 2, m - 1) else 1), 12 - abs(g(0, .5)), r(.38, .54), 12, 5, .80 * np.exp(g(0, .13)), K=.22, off=(j - .5) * .55 + g(0, .1), ph=ph + g(0, .3), curl=g(0, .12), spread=r(0, .4))
    m = 42                                                                 # 3 outer layer: clumps of three, shingled
    for i in range(m):
        u = (i + .5 + r(-.2, .2)) / m; edge = min(u, 1 - u) * F.len; ph = g(0, .3); cu = g(0, .12); sd = g(0, .12); base = np.exp(g(0, .27)); sun = max(0, g(-.08, .30)); am = r(.8, 1.3); dr = g(0, .16)
        for j in range(3):
            o = (j - 1) * .33 + g(0, .06); o = max(o, .05 - edge) if u < .5 else min(o, edge - .05); sh = -1 if u < .5 else 1
            add('out', u, r(.86, 1.0), 0., 12 - abs(g(0, .28)) - (r(.4, 1.6) if j == 2 and r() < .4 else 0), r(.23, .37), 25, 6 if j == 1 else 5, base * np.exp(g(0, .19)), bleach=min(1, sun + max(0, g(.0, .16))), K=.36, cross=dr + g(0, .05), wild=.11, off=o, ph=ph + g(0, .2), curl=cu + g(0, .1), side=sd + g(0, .12), spread=r(-.35, .7), amp=am, roll=sh * r(.10, .30))
    for i in range(38):                                                    # 4 thin sun-bleached locks on the surface, a few wander across the flow
        u = r(.012, .988) if i > 13 else (r(.01, .17) if i % 2 else 1 - r(.01, .17)); x = r() < .34
        add('acc', u, 1., 0. if r() < .65 or min(u, 1 - u) < .07 else r(2, 6), 12 - abs(g(0, .9)), r(.06, .14), 24, 4, 1.15 * np.exp(g(0, .15)), bleach=r(.5, 1.), K=.25, ph=g(0, 1.4), curl=g(.05, .32), side=g(0, .4), amp=r(.9, 1.9), cross=g(0, .62) if x else g(0, .2), roll=g(0, .12), wild=.17, lift=r(.085, .125))
    out = [build_lock(F, L, rng) for L in locks]
    # 5 loose strands
    for i in range(56):
        kind = i % 6; u = r(.01, .99); L = r(2.2, 6.5); t0 = r(2, 8.5); e, b = r(.15, .75), g(0, .5)
        if kind == 0: u = r(.0, .05) if i % 12 else r(.95, 1.); t0 = r(1.5, 5.5); e = r(.02, .18); L = r(4, 8)      # beside the face
        if kind == 1: t0 = r(.1, 2.5); L = r(1.6, 4); e = r(.1, .35)                                               # over the parting and crown
        if kind == 2: t0 = r(6, 9.5); L = r(2, 4.5); e = r(.5, 1.25); b = g(0, .8)                                 # flicked tips
        t1 = min(t0 + L / 1.16, 12.15); n = 9; t = np.linspace(t0, t1, n); s = np.linspace(0, 1, n); a = F.a_of(u) + g(0, .1) * s
        P = F.pos(a, t, np.full(n, r(.98, 1.05))); N = outward(P); T = unit(np.gradient(P, axis=0)); B = np.cross(T, N); z = 29 - P[:, 2]; amp = r(.05, .17)
        if kind == 0: b = r(.15, .55) * np.sign((B[n // 2] * [-np.sign(P[n // 2, 0]), -.6, 0]).sum()); amp = r(.05, .16)
        e = min(e, .24 * L); b = np.clip(b, -.2 * L, .2 * L); amp = min(amp, .045 * L); P = P + N * (e * s**1.7 + .05 * np.sin(s * r(3, 8) + r(0, 6)))[:, None] + B * (b * s**1.6 + amp * np.sin(z * r(1.2, 2.4) + r(0, 6)) * s)[:, None]; P = push_out(P, .04)
        rad = np.linspace(1, .3, n) * r(.016, .026); ti = r(.8, 1.5)
        q = lock_mesh(P, rad, rad, 3, r(), r(.1, .5), r(.6, 1), np.zeros(n), rng, mass=.35, groove=0); out.append(q + (P, dict(kind='fly', tint=ti, bleach=r(0, .9), d=1.)))
    for i in range(22 if skin else 0):                                     # baby hairs along the forehead edge, lying on the skin
        sg = 1 if i % 2 else -1; t0 = 3.9 * ((i // 2 + r(.1, .9)) / 11)**.9; n = 7; s = np.linspace(0, 1, n); t = t0 + s * r(.5, 1.0); P = F.pos(np.full(n, 4 - 4 * sg), t, np.zeros(n)); T = unit(np.gradient(P, axis=0)); N = unit((P - C) / R**2); B = np.cross(T, N); B *= np.sign((B * [0, -1, -.4]).sum(1))[:, None]
        P = P + B * (r(-.05, .01) + r(.03, .10) * np.sin(s * r(1.6, 2.8)) * (1 - .4 * s))[:, None]; ok, tri, b = skin.cast(P + N * 3, -N); q, nn = skin.at(tri, b); P = np.where(ok[:, None], q + nn * (-.012 + .05 * s**1.5 + .012)[:, None], P); rad = np.linspace(1, .25, n) * r(.010, .015)
        out.append(lock_mesh(P, rad, rad, 3, r(), r(.1, .4), r(.5, .8), np.zeros(n), rng, mass=.6, groove=0) + (P, dict(kind='baby', tint=r(.6, 1.1), bleach=r(0, .3), d=1.)))
    out.append(cap()); return F, out
_TOP = np.array([0, .25, .55, .9, 1.3, 1.8, 2.4, 3.1, 4.0, 5.0])                 # rings on the crown sit at the same places in every lock, so neighbours never saw through each other
part_line = lambda y: .05 * np.sin(2.1 * y + .5) + .025 * np.sin(5.3 * y)
def build_lock(F, L, rng):
    n = L['n']; s = np.linspace(0, 1, n); a0 = F.a_of(L['u']); g = rng.normal
    top = _TOP if n > 18 else _TOP[[0, 2, 4, 6, 8]]; t = np.r_[top, top[-1] + (L['t1'] - top[-1]) * np.linspace(0, 1, n - len(top) + 1)[1:]**.93] if L['t0'] == 0 else L['t0'] + (L['t1'] - L['t0']) * s; s = (t - t[0]) / (t[-1] - t[0])
    low = sstep(3, 9, t); clump = 1 - .3 * sstep(.3, .75, s) + L['spread'] * sstep(.7, 1, s); off = L['off'] * clump + L['pull'] * sstep(.32, 1, s) + L['cross'] * sstep(.15, 1, s) * 1.6; a = a0 + off / F.cm(a0) + g(0, .04) * np.sin(3 * s + g(0, 2)) * low
    d = (L['d'] - L['valley'] * sstep(3, 8, t)) * sstep(-.02, 1., t - L['t0']) + .035 * np.sin(2 * np.pi * (s * rng.uniform(.8, 1.4) + rng.random())) * low
    P = F.pos(a, t, d); k = (1 - sstep(0, 1.6, t)) * (L['t0'] < .3) * (1 - sstep(3.2, 3.9, 4 - abs(a0 - 4) + 0.)); sd = np.sign(4 - a0) or 1; P[:, 0] += k * (part_line(P[:, 1]) - sd * rng.uniform(.02, .16)); P[:, 2] += k * rng.uniform(-.03, .04)
    N = outward(P); T = unit(np.gradient(P, axis=0)); N = unit(N - T * (N * T).sum(1, keepdims=True)); B = np.cross(T, N)
    z = 29.5 - P[:, 2]; am = L['amp'] * sstep(-.5, 6, z); lam = 4.9; tip = np.clip((s - .70) / .30, 0, 1)**2
    kn = np.linspace(0, 1, 7); wand = lambda a: np.interp(s, np.linspace(0, 1, 40), np.convolve(np.interp(np.linspace(0, 1, 40), kn, g(0, a, 7)), np.hanning(13)[1:-1] / 6, 'same')) * sstep(2.5, 8, t); lam2 = lam * (1 - .10 * sstep(4, 9, z))
    P = P + B * (am * .205 * np.sin(2 * np.pi * z / lam2 + L['ph']) + L['side'] * tip + wand(L['wild']))[:, None] + N * (am * .14 * np.cos(2 * np.pi * z / lam2 + L['ph'] + .6) + L['curl'] * tip + .55 * wand(L['wild']))[:, None]
    w = L['w'] * ((.5 + .5 * sstep(0, .22, s)) if L['t0'] < .5 or L['kind'] != 'acc' else .04 + .96 * sstep(0, .38, s)) * (1 if L['kind'] in ('out', 'acc') else .12 + .88 * sstep(0, .22, s)) * (1 - np.clip((s - .56) / .44, 0, 1)**(1.7 if L['kind'] in ('out', 'acc') else 1.9) * .93); h = np.minimum(.17 * w + .016, .078)
    rise = .5 * sstep(0, .7, t) + .5 * sstep(.7, 2.8, t) if L['t0'] == 0 else -.5 + 1.5 * sstep(.2, 2.6, t - L['t0']); P = P + N * (L['lift'] * rise * (1 - .45 * sstep(5, 9, t)))[:, None]; P = push_out(P, h.mean() * .7 + .02); gap = P[:, 2] - shoulder(P[:, 0], P[:, 1]) - .09 - .5 * h; hit = (gap < 0) & (s > .3)         # end the lock above the shoulder instead of cutting into it
    if hit.any():
        k = max(int(np.argmax(hit)), 5); c = s[k - 1] + (s[k] - s[k - 1]) * np.clip(gap[k - 1] / max(gap[k - 1] - gap[k], 1e-6), 0, 1); P = np.stack([np.interp(s * c, s, P[:, i]) for i in range(3)], 1)
    ln = np.linalg.norm(np.diff(P, axis=0), axis=1).sum(); v1 = 1 - rng.uniform(0, .03); v0 = max(v1 - ln / TILE, 0) if L['t0'] > .6 else 0.
    roll = L['roll'] * sstep(.0, .3, s) + .30 * g() * np.sin(2 * np.pi * (s * .8 + rng.random())) * low
    return lock_mesh(P, w, h, L['M'], rng.random(), v0, v1, roll, rng, soft=L['kind'] in ('out', 'acc')) + (P, L)
def cap(na=56, nr=12):                                                      # scalp under everything
    th = np.linspace(-np.pi, np.pi, na, endpoint=False); f = np.abs(np.angle(np.exp(1j * (th + np.pi / 2))))     # f = angle from the face direction
    zb = np.interp(f, [0, .35, .7, .95, 1.2, 1.6, 2.2, np.pi], [33.12, 32.85, 31.85, 30.8, 29.4, 27.9, 26.4, 25.9]); e1 = np.arccos(np.clip((zb - C[2]) / R[2], -1, 1)); v, uv = [(0, C[1], C[2] + R[2] * 1.015)], [(.5, 0)]
    for k in range(1, nr + 1):
        e = e1 * k / nr; q = 1.004 + .011 * min(1, (nr - k) / 4)
        for i in range(na): v.append((C[0] + R[0] * q * np.sin(e[i]) * np.cos(th[i]), C[1] + R[1] * q * np.sin(e[i]) * np.sin(th[i]), C[2] + R[2] * q * np.cos(e[i]))); uv.append((th[i] / (2 * np.pi) * 2 % 2, .45 * k / nr))
    v = np.array(v); f_ = [(0, 1 + i, 1 + (i + 1) % na) for i in range(na)]
    for k in range(nr - 1):
        for i in range(na): a, b = 1 + k * na + i, 1 + k * na + (i + 1) % na; f_ += [(a, a + na, b + na), (a, b + na, b)]
    f_ = np.array(f_); nn = unit((v - C) / R**2); q = v[f_[0]]
    if (np.cross(q[1] - q[0], q[2] - q[0]) * nn[0]).sum() < 0: f_ = f_[:, ::-1]
    return v, f_, np.array(uv, float), nn, np.zeros(len(v), int), np.zeros(len(v)), np.ones(len(v)), v[:1], dict(kind='cap', tint=.42, bleach=0., d=0.)

# ------------------------------------------------------------------ occlusion and tint as vertex colours
def occlusion(V, Nn, solid, cell=.22, reach=2.6, power=1.):
    """light that reaches each point through the hair: march through a blurred density grid in 26 directions, weighted towards the sky"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    lo = V.min(0) - 3; dim = np.ceil((V.max(0) + 3 - lo) / cell).astype(int) + 1; D = np.zeros(dim, np.float32); np.add.at(D, tuple(((solid - lo) / cell).astype(int).T), 1.); D = np.minimum(D, 6) / 6; D = gaussian_filter(D, .8)
    g = np.stack(np.meshgrid(*[lo[i] + cell * (np.arange(dim[i]) + .0) for i in range(3)], indexing='ij'), -1); body = (np.linalg.norm((g - C) / (R * .97), axis=-1) < 1) | (np.linalg.norm((g - [0, -.8, 27.25]) / [2.8, 3.1, 3.9], axis=-1) < 1) | (g[..., 2] < shoulder(g[..., 0], g[..., 1]) - .1)
    D = np.maximum(D, gaussian_filter(body.astype(np.float32) * 1.5, .6)); acc = np.zeros(len(V)); tot = np.zeros(len(V)); steps = np.linspace(.32, reach, 7)
    for d in unit(np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if (x, y, z) != (0, 0, 0)], float)):
        w = np.clip(Nn @ d * .75 + .25, 0, 1) * (.75 + .25 * d[2]); q = (V[None] + d * steps[:, None, None] - lo) / cell; tau = map_coordinates(D, q.reshape(-1, 3).T, order=1, mode='constant').reshape(len(steps), -1).sum(0); acc += w * np.exp(-tau * 1.35); tot += w
    return (acc / np.maximum(tot, 1e-6))**power
WARM, ASH = np.array([1., .94, 1.06]), np.array([1., 1.0, 1.18])          # multiplies the texture: ash brown body colour (the film's key and rim are warm), sun-bleached strands
def assemble(parts, rng):
    """parts -> one mesh: verts, faces, uv, normals, colours, centre-line point of every vertex, part id"""
    V = np.concatenate([p[0] for p in parts]); o = np.cumsum([0] + [len(p[0]) for p in parts]); F = np.concatenate([p[1] + o[i] for i, p in enumerate(parts)]); U = np.concatenate([p[2] for p in parts]); N = np.concatenate([p[3] for p in parts])
    cen = np.concatenate([p[7][np.minimum(p[4], len(p[7]) - 1)] for p in parts]); pid = np.repeat(np.arange(len(parts)), np.diff(o)); b = np.concatenate([p[5] for p in parts]); xn = np.concatenate([p[6] for p in parts])
    solid = np.concatenate([np.concatenate([p[0], (p[0][p[1]]).mean(1)]) for p in parts if p[8]['kind'] not in ('fly', 'cap', 'baby')]); ao = occlusion(V, N, solid); col = np.zeros((len(V), 3))
    for i, p in enumerate(parts):
        s = slice(o[i], o[i + 1]); L = p[8]; v = p[2][:, 1]; bl = L['bleach'] * sstep(.05, .75, v)[:, None]; hue = WARM * np.exp(rng.normal(0, .035, 3)); c = hue * (1 - bl) + ASH * 1.9 * bl; col[s] = c * L['tint'] * (.55 + .45 * sstep(0, .3, v))[:, None]
    edge = 1 - .22 * b**2 * (xn < .5); under = np.where(xn < 0, .6, 1.); col *= ((.06 + .98 * np.clip(ao * 1.45, 0, 1)**1.25) * edge * under)[:, None]; return V, F, U, N, col * .212, cen, pid, ao

def underside(parts):
    """per face: hidden layers and the inner side of every lock (they get a dull material, because reflections are not shadowed)"""
    out = []
    for p in parts:
        k, n = p[8]['kind'], len(p[1])
        if k in ('out', 'acc'): xn = np.array(_X[p[8]['M']][1], float); out.append(((xn + np.roll(xn, -1)) < -.01)[np.arange(n) % len(xn)])
        else: out.append(np.full(n, k in ('in', 'mid', 'cap')))
    return np.concatenate(out)

# ------------------------------------------------------------------ strand textures (2048, tile sideways; bottom of the picture = root, top = tip)
TEX = {k: f'assets/tex/guy_hair_{k}.' + e for k, e in (('color', 'jpg'), ('normal', 'png'), ('orm', 'png'))}
def textures(force=False, S=2048):
    import cv2
    if not force and all(os.path.exists(f'{ROOT}/{f}') for f in TEX.values()): return
    rng = np.random.default_rng(21); r = rng.uniform; X = 2                                    # painted twice as wide, then averaged down
    A = np.zeros((S, S * X, 4), np.float32); A[..., 1] = .12; q = np.linspace(0, 1, 34); warp = rng.normal(0, 1, (7, 15)); warp[:, -1] = warp[:, 0]
    from scipy.ndimage import map_coordinates
    def flow(x0): return 15 * map_coordinates(warp, [q * 6, np.full(34, (x0 % S) / S * 14)], order=3, mode='nearest')      # neighbours drift together
    passes = ((560, 7, 15, .00, .10, .42, .0), (900, 4, 9, .30, .25, .75, .12), (820, 2.2, 5.5, .62, .35, 1.0, .30))              # count, width range px, level, tone range, share of bleached strands
    for cnt, wa, wb, lev, ta, tb, pb in passes:
        for x0 in rng.permutation(np.linspace(0, S, cnt, endpoint=False)):
            x0 += r(-3, 3); w = r(wa, wb); qa, qb = (0, 1) if r() < .45 else sorted((r(-.2, .7), r(.45, 1.2))); k = (q >= qa) & (q <= qb)
            if k.sum() < 5: continue
            x = x0 + flow(x0) + np.interp(q, np.linspace(0, 1, 6), rng.normal(0, 2.4 if lev else 1.6, 6)); tone = r(ta, tb); bl = r(.45, 1) if r() < pb else 0.; h = lev + r(0, .3); sh = rng.normal(0, 1)
            for shift in (-S, 0, S):
                if (x + shift).max() < -20 or (x + shift).min() > S + 20: continue
                pts = np.stack([(x + shift)[k] * X, (1 - q[k]) * (S - 1)], 1).round().astype(np.int32)[None]
                for f, dh, dt in ((1., 0., .62), (.68, .13, .88), (.34, .20, 1.)): cv2.polylines(A, pts, False, (h + dh, tone * dt, bl, sh), max(int(round(w * X * f)), 1))
    A = cv2.resize(A, (S, S), interpolation=cv2.INTER_AREA); per = lambda im, sx, sy: cv2.GaussianBlur(np.concatenate([im[:, -64:], im, im[:, :64]], 1), (0, 0), sigmaX=sx, sigmaY=sy)[:, 64:-64]
    H, tone, bl, sh = (per(A[..., c], .55, 2.5) for c in range(4)); v = np.linspace(1, 0, S)[:, None]
    ridge = per(rng.normal(0, 1, (S, S)).astype(np.float32), 6, 60); ridge /= ridge.std(); ridge = per(ridge, 1, 60); ridge /= ridge.std(); wide = per(ridge, 13, 40); wide /= wide.std(); ridge = .75 * ridge + .65 * wide                                   # broad soft clumps that survive at a distance
    dark, mid, light, sun = (np.array(c, np.float32) for c in ((58, 38, 28), (112, 81, 61), (152, 115, 89), (208, 178, 149)))
    t = np.clip(.47 + (tone - .47) * 1.55 + .07 * ridge, 0, 1)[..., None]; col = np.where(t < .5, dark + (mid - dark) * t * 2, mid + (light - mid) * (t * 2 - 1)); hue = per(rng.normal(0, 1, (S, S)).astype(np.float32), 5, 60); hue /= hue.std(); hue = per(hue, 1, 60)[..., None]
    col = col * (1 + np.clip(hue, -2, 2) * np.array([.045, .0, -.05], np.float32)); b = (bl * (.25 + .75 * sstep(.08, .8, v)))[..., None]; col = col * (1 - b) + sun * (.55 + .45 * t) * b
    lv = lambda x: x[..., None]; col = col * lv(.60 + .40 * sstep(0, .20, v) + .10 * sstep(.6, 1, v)); os.makedirs(f'{ROOT}/assets/tex', exist_ok=True)
    cv2.imwrite(f'{ROOT}/{TEX["color"]}', np.clip(col, 0, 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_JPEG_QUALITY, 93])
    hh = H * 9.5 + ridge * 2.3; P = np.concatenate([hh[:, -4:], hh, hh[:, :4]], 1); gx = np.clip(cv2.Sobel(P, cv2.CV_32F, 1, 0, ksize=3) / 8, -.95, .95)[:, 4:-4]; gy = cv2.Sobel(hh, cv2.CV_32F, 0, 1, ksize=3) / 8
    n = np.dstack([-gx, np.clip(gy, -.3, .3) + .13 * np.clip(sh, -2, 2), np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True); cv2.imwrite(f'{ROOT}/{TEX["normal"]}', (np.round((n * .5 + .5) * 255 / (2, 2, 4)) * (2, 2, 4)).clip(0, 255).astype(np.uint8)[..., ::-1], [cv2.IMWRITE_PNG_COMPRESSION, 9])
    occ = np.clip(.50 + .55 * per(H, 1.2, 4), 0, 1); rough = np.clip(.40 + .05 * sh - .02 * ridge + .05 * bl, .35, .55); cv2.imwrite(f'{ROOT}/{TEX["orm"]}', (np.round(np.dstack([np.zeros_like(occ), rough, occ]) * 255 / (1, 3, 6)) * (1, 3, 6)).clip(0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 9])

# ------------------------------------------------------------------ the face surface that brows and beard grow on
KEYS = ['mouth_open', 'smile', 'strain', 'brow_up', 'brow_down']
def read_glb(path, want):
    """positions, triangles and morph offsets of all meshes whose node name passes want(); back in Blender axes"""
    b = open(path, 'rb').read(); n = struct.unpack_from('<I', b, 12)[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]; typ = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; num = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = j['accessors'][i]; k = num[a['type']]; t = typ[a['componentType']]; out = np.zeros((a['count'], k), t)
        if 'bufferView' in a: v = j['bufferViews'][a['bufferView']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', 0) or k * np.dtype(t).itemsize; out = np.ndarray((a['count'], k), t, bin_, o, (st, np.dtype(t).itemsize)).copy()
        if 'sparse' in a:
            q = a['sparse']; vi, vv = j['bufferViews'][q['indices']['bufferView']], j['bufferViews'][q['values']['bufferView']]; it = typ[q['indices']['componentType']]
            ix = np.frombuffer(bin_, it, q['count'], vi.get('byteOffset', 0) + q['indices'].get('byteOffset', 0)); out[ix] = np.frombuffer(bin_, t, q['count'] * k, vv.get('byteOffset', 0) + q['values'].get('byteOffset', 0)).reshape(-1, k)
        return out
    zup = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(float); V, T, D, o = [], [], {k: [] for k in KEYS}, 0
    for nd in j['nodes']:
        if 'mesh' not in nd or not want(nd.get('name', '')): continue
        m = j['meshes'][nd['mesh']]; names = m.get('extras', {}).get('targetNames', [])
        for pr in m['primitives']:
            v = zup(acc(pr['attributes']['POSITION'])); V.append(v); T.append(acc(pr['indices']).reshape(-1, 3).astype(int) + o); o += len(v)
            for k in KEYS: D[k].append(zup(acc(pr['targets'][names.index(k)]['POSITION'])) if k in names else np.zeros_like(v))
    return np.concatenate(V), np.concatenate(T), {k: np.concatenate(d) for k, d in D.items()}
def face_mesh():
    p = ROOT + '/assets/guy_face.glb'
    if os.path.exists(p): return read_glb(p, lambda n: 'eye' not in n.lower())
    v = []; f = []; th = np.linspace(-np.pi, np.pi, 97); zz = np.linspace(33.7, 23.4, 80)            # estimate: skull ellipsoid joined to a cheek-and-jaw ellipsoid
    for z in zz:
        for t in th: a = np.array([np.sin(t), -np.cos(t)]); r = max([np.sqrt(max(1 - ((z - c[2]) / q[2])**2, 0)) / np.hypot(a[0] / q[0], a[1] / q[1]) for c, q in ((C, R), (np.array([0, -.3, 27.]), np.array([2.75, 3.6, 3.75])))]); v.append((a[0] * r, a[1] * r, z))
    for i in range(79):
        for k in range(96): q = i * 97 + k; f += [(q, q + 97, q + 98), (q, q + 98, q + 1)]
    v = np.array(v, float); return v, np.array(f), {k: np.zeros_like(v) for k in KEYS}
class Skin:
    def __init__(s, data=None):
        V, T, s.D = data or face_mesh(); k = (V[T][:, :, 1].max(1) < .6) & (V[T][:, :, 2].min(1) > 22.6); s.V, s.T = V, T[k]; t = V[s.T]; fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); s.N = np.zeros_like(V)
        q = np.round(V, 4); _, ix = np.unique(q, axis=0, return_inverse=True); ix = ix.ravel(); acc = np.zeros((ix.max() + 1, 3))                                                          # smooth normals across UV seams
        for c in range(3): np.add.at(acc, ix[s.T[:, c]], fn)
        s.N = unit(acc)[ix]
    def cast(s, O, d):
        """first hit of rays (origins O, directions d) with the skin -> hit mask, triangle, barycentrics"""
        t = s.V[s.T]; tri, b = _cast(O, unit(d), t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); return tri >= 0, tri, b
    def at(s, tri, b): q = s.T[tri]; p = (s.V[q] * b[..., None]).sum(1); return p, unit((s.N[q] * b[..., None]).sum(1))
    def carry(s, tri, b, key):
        """how the skin moves and turns at each root under a shape key: offset, rotation matrix"""
        q = s.T[tri]; a, c = s.V[q], s.V[q] + s.D[key][q]; off = (s.D[key][q] * b[..., None]).sum(1)
        def fr(p): e = unit(p[:, 1] - p[:, 0]); n = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])); return np.stack([e, n, np.cross(n, e)], -1)
        return off, fr(c) @ np.swapaxes(fr(a), 1, 2)
def _cast(O, d, A, E1, E2, cell=.12):
    """nearest hits: triangles are binned by the ray parameters they can touch (all rays are either parallel to Y or run through one point)"""
    O = np.broadcast_to(O, np.broadcast_shapes(O.shape, d.shape)); d = np.broadcast_to(d, O.shape); par = np.ptp(d, axis=0).max() < 1e-9; V = np.stack([A, A + E1, A + E2], 1)
    if par: q, t = O[:, [0, 2]], V[..., [0, 2]]
    else:
        M = np.eye(3) - d[:, :, None] * d[:, None]; c = np.linalg.solve(M.sum(0), (M @ O[..., None]).sum(0))[:, 0]      # the common point of the rays
        ang = lambda v: np.stack([np.arctan2(v[..., 0], -v[..., 1]), np.arctan2(v[..., 2], np.hypot(v[..., 0], v[..., 1]))], -1); q, t = ang(-d), ang(V - c); wide = np.ptp(t[..., 0], axis=1) > 2.5; t[wide] = 99
    lo = q.min(0) - 1e-3; n = np.ceil((q.max(0) + 1e-3 - lo) / cell).astype(int); a = np.floor((t.min(1) - lo) / cell).astype(int); b = np.floor((t.max(1) - lo) / cell).astype(int); use = np.nonzero((b >= 0).all(1) & (a < n).all(1))[0]; a = np.clip(a, 0, n - 1); b = np.clip(b, 0, n - 1); bins = {}
    for k in use:
        for x in range(a[k, 0], b[k, 0] + 1):
            for y in range(a[k, 1], b[k, 1] + 1): bins.setdefault((x, y), []).append(k)
    tri = np.full(len(O), -1); B = np.zeros((len(O), 3)); g = np.floor((q - lo) / cell).astype(int); key = g[:, 0] * n[1] + g[:, 1]; order = np.argsort(key); cut = np.nonzero(np.diff(key[order]))[0] + 1
    for r in np.split(order, cut):
        T = bins.get((g[r[0], 0], g[r[0], 1]))
        if T is None: continue
        T = np.array(T); e1, e2, D = E1[T][None], E2[T][None], d[r][:, None]; P = np.cross(D, e2); de = (e1 * P).sum(-1); de = np.where(np.abs(de) < 1e-12, np.inf, de); s = O[r][:, None] - A[T][None]; u = (s * P).sum(-1) / de; Q = np.cross(s, np.broadcast_to(e1, s.shape)); v = (D * Q).sum(-1) / de; w = (e2 * Q).sum(-1) / de
        w = np.where((u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (w > 0) & np.isfinite(de), w, np.inf); k = w.argmin(1); m = np.arange(len(r)); ok = np.isfinite(w[m, k]); tri[r[ok]] = T[k[ok]]; uu, vv = u[m, k][ok], v[m, k][ok]; B[r[ok]] = np.stack([1 - uu - vv, uu, vv], 1)
    return tri, B

# ------------------------------------------------------------------ brows, moustache, beard: outlines measured in the picture (half face, x >= 0)
ip = lambda x, t: np.interp(x, *zip(*t))
BROW_LO = [(.42, 30.05), (.5, 30.0), (.9, 30.07), (1.4, 30.13), (1.9, 30.14), (2.3, 30.11), (2.6, 30.08)]; BROW_UP = [(.42, 30.3), (.52, 30.43), (.85, 30.54), (1.38, 30.56), (1.9, 30.44), (2.3, 30.28), (2.6, 30.12)]
STACHE = [(0, 27.0), (.3, 27.07), (.6, 27.1), (.9, 27.03), (1.15, 26.88), (1.4, 26.66), (1.6, 26.4), (1.72, 26.1), (1.77, 25.75), (1.37, 25.75), (1.35, 25.95), (1.2, 26.12), (1.0, 26.33), (.7, 26.55), (.36, 26.69), (.16, 26.65), (.05, 26.62), (0, 26.62)]
JAW = [(0, 24.50), (.55, 24.51), (.9, 24.54), (1.06, 24.64), (1.25, 25.05), (1.35, 25.4), (1.37, 25.95), (1.55, 26.05), (1.75, 25.95), (1.79, 25.6), (1.92, 25.24), (2.25, 25.17), (2.6, 25.22), (3.0, 25.38), (3.8, 25.75)]
SOUL = [(0, 25.40), (.2, 25.41), (.35, 25.40), (.27, 25.1), (.17, 24.82), (.09, 24.62), (0, 24.58)]
def line_dist(P, L):
    L = np.array(L, float); a, b = L[:-1], L[1:]; d = b - a; t = np.clip(((P[:, None] - a) * d).sum(-1) / (d * d).sum(1), 0, 1); return np.linalg.norm(P[:, None] - a - d * t[..., None], axis=-1).min(1)
def sd_brow(p):
    x, z = np.abs(p[:, 0]), p[:, 2]; return np.minimum.reduce([z - ip(x, BROW_LO), ip(x, BROW_UP) - z, (x - .46 - (z - 30) * .22) * .9, (2.62 - x) * .7])
def sd_poly(p, L):
    from matplotlib.path import Path as MP
    q = np.stack([np.abs(p[:, 0]), p[:, 2]], 1); ins = MP(np.array(L)).contains_points(q); L = [a for a in L if a[0] > 1e-6]; return line_dist(q, L) * np.where(ins, 1, -1)
unroll = lambda p: np.abs(p[:, 0]) + .9 * np.maximum(p[:, 1] + 2.4, 0)              # x, continued round the side of the jaw
def sd_beard(p, back=3.55):
    q = np.stack([unroll(p), p[:, 2]], 1); top = line_dist(q, JAW) * np.where(q[:, 1] < ip(q[:, 0], JAW), 1, -1); return np.minimum.reduce([top, (back - q[:, 0]) * .8, (p[:, 2] - 23.42) - .42 * (p[:, 1] + 2.55)])
def flow_brow(p, n, r):
    x, sg = np.abs(p[:, 0]), np.sign(p[:, 0]); q = np.clip((x - .47) / 2.1, 0, 1); v = np.clip((p[:, 2] - ip(x, BROW_LO)) / (ip(x, BROW_UP) - ip(x, BROW_LO) + 1e-3), 0, 1); a = np.radians(np.interp(q, [0, .08, .25, .6, 1], [64, 42, 20, 5, -15]) - (v - .5) * 46 + r.normal(0, 7, len(p)))
    return np.stack([sg * np.cos(a), 0 * a, np.sin(a)], 1), .07 + .09 * (1 - q), ip(q, [(0, .24), (.2, .32), (.6, .34), (1, .28)]) * (1 - .25 * sstep(.6, 1, v)) * r.uniform(.8, 1.15, len(p)), .0195 + 0 * q
def flow_stache(p, n, r):
    x, sg = np.abs(p[:, 0]), np.sign(p[:, 0]); a = np.radians(ip(x, [(0, -86), (.12, -66), (.4, -42), (.8, -31), (1.1, -40), (1.35, -58), (1.5, -76), (1.7, -90)]) + r.normal(0, 7, len(p))); return np.stack([sg * np.cos(a), 0 * a, np.sin(a)], 1), .16 + 0 * x, ip(x, [(0, .24), (.3, .30), (.6, .40), (1.2, .46), (1.7, .42)]) * r.uniform(.8, 1.15, len(p)), .026 + 0 * x
def flow_beard(p, n, r):
    x, sg = np.abs(p[:, 0]), np.sign(p[:, 0]); u = unroll(p); side = sstep(1.7, 2.8, u); low = sstep(.0, -.75, n[:, 2]); chin = (1 - sstep(.6, 1.5, x)) * sstep(24.7, 23.9, p[:, 2])
    d = np.stack([sg * (.05 - .22 * side - .10 * chin) + r.normal(0, .10, len(p)), -.18 - .30 * side - .35 * low, -np.ones(len(p))], 1); return d, .15 + .10 * chin + .55 * low, (.36 + .24 * chin + .08 * low - .14 * side) * r.uniform(.78, 1.2, len(p)), .0265 + .004 * chin
def flow_soul(p, n, r):
    x = np.abs(p[:, 0]); return np.stack([-np.sign(p[:, 0]) * .30 * x / .3 + r.normal(0, .08, len(p)), 0 * x, -np.ones(len(p))], 1), .17 + 0 * x, .27 * r.uniform(.8, 1.2, len(p)), .024 + 0 * x
def scatter(skin, O, d, sd, gap, rng, bleed=.03):
    """evenly spaced random roots inside a region (soft at its border)"""
    from scipy.spatial import cKDTree
    ok, tri, b = skin.cast(O, d); tri, b = tri[ok], b[ok]; p, n = skin.at(tri, b); wob = .022 * np.sin(p[:, 0] * 9.1 + 1.3 * p[:, 2]) + .016 * np.sin(p[:, 2] * 13.7 + p[:, 0] * 4 + 2); k = (sd(p) + wob + rng.uniform(-bleed, bleed, len(p)) > 0) & (rng.random(len(p)) < 1.02 - 1.0 * sstep(2.2, 3.5, unroll(p)) * (p[:, 2] < 26.5)); tri, b, p, n = tri[k], b[k], p[k], n[k]; near = cKDTree(p).query_ball_point(p, gap); dead = np.zeros(len(p), bool); keep = []
    for i in range(len(p)):
        if not dead[i]: keep.append(i); dead[near[i]] = True
    k = np.array(keep); return tri[k], b[k], p[k], n[k]
def fur(roots, flow, rng, tint, rise=1.):
    """curved three-sided hairs of two segments"""
    tri, b, p, n = roots; m = len(p); d, lift, L, w = flow(p, n, rng); t = unit(d - n * (d * n).sum(1, keepdims=True)); sidev = np.cross(n, t); jit = rng.normal(0, .10, (m, 1)); t = unit(t + sidev * jit); lift = lift * rise * rng.uniform(.6, 1.5, m)
    p0 = p - n * .018; d0 = unit(t + n * (lift * 1.7 + .10)[:, None]); d1 = unit(t + sidev * rng.normal(0, .16, (m, 1)) + n * (lift * .35 - .03)[:, None] + np.array([0, 0, -.12])); p1 = p0 + d0 * (L * .5)[:, None]; p2 = p1 + d1 * (L * .5)[:, None]
    V = np.zeros((m, 7, 3)); N = np.zeros((m, 7, 3))
    for k, (c, r, dr) in enumerate(((p0, 1., d0), (p1, .80, unit(d0 + d1)))):
        s = unit(np.cross(n, dr)); u = np.cross(dr, s)
        for j, an in enumerate((np.pi / 2, np.pi * 7 / 6, np.pi * 11 / 6)): o = s * np.cos(an) * 1.25 + u * np.sin(an) * .85; V[:, k * 3 + j] = c + o * (w * r)[:, None]; N[:, k * 3 + j] = unit(o)
    V[:, 6] = p2; N[:, 6] = unit(np.cross(unit(np.cross(n, d1)), -d1) * -1); N = unit(N * .5 + n[:, None] * .75); q = np.arange(m)[:, None, None] * 7; F = np.array([(0, 1, 4), (0, 4, 3), (1, 2, 5), (1, 5, 4), (2, 0, 3), (2, 3, 5), (3, 4, 6), (4, 5, 6), (5, 3, 6)])
    f0 = V[0][F[0]]; c0 = V[0, :6].mean(0); F = F if np.dot(np.cross(f0[1] - f0[0], f0[2] - f0[0]), f0.mean(0) - c0) > 0 else F[:, ::-1]
    u0 = rng.random(m)[:, None]; v0 = rng.uniform(.25, .8, m)[:, None]; U = np.stack([u0 + np.array([.5, 0, 1, .5, .1, .9, .5]) * .010, v0 + np.array([0, 0, 0, .5, .5, .5, 1.]) * .05], -1)
    tn = tint * np.exp(rng.normal(0, .30, m)) * np.where(rng.random(m) < .08, 1.8, 1.); sh = np.array([.55, .45, .45, .95, .80, .80, 1.25]); col = (tn[:, None] * sh)[..., None] * np.array([1., .80, .74]); own = np.repeat(np.arange(m), 7)
    return V.reshape(-1, 3), (F[None] + q).reshape(-1, 3), U.reshape(-1, 2), N.reshape(-1, 3), col.reshape(-1, 3), tri[own], b[own], p[own]
def shell(skin, O, d, shape, sd, thick, tint, soft=.16, inset=.055):
    """undercoat: a sheet that rises out of the skin inside the region, so no skin shows between the hairs"""
    ok, tri, b = skin.cast(O, d); p, n = skin.at(np.maximum(tri, 0), b); q_ = np.where(ok, sd(p) - inset, -9); w = sstep(-.03, soft, q_); w1 = q_ > -.10; V = p + n * (-.04 + (thick + .04) * w)[:, None]; R_, C_ = shape; i = np.arange(R_ * C_).reshape(shape)
    q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4); q = q[ok[q].all(1) & w1[q].any(1) & (np.ptp(p[q], axis=1).max(1) < .8)]; F = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); t = p[F]; g = (np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]) * n[F[:, 0]]).sum(1); F[g < 0] = F[g < 0][:, ::-1]
    use = np.unique(F); re = np.full(len(p), -1); re[use] = np.arange(len(use)); U = np.stack([p[:, 0] / TILE * 1.6 + .3 + p[:, 1] * .05, .5 - p[:, 2] / TILE], 1); col = tint * (.75 + .25 * w)[:, None] * np.array([1., .80, .74]); return V[use], re[F], U[use], n[use], np.broadcast_to(col, p.shape)[use], tri[use], b[use], p[use]
def facial(skin, seed=4):
    rng = np.random.default_rng(seed); r = rng.uniform; Y = np.array([0, 1., 0]); out = {}; front = lambda x, z: np.stack([x, np.full(x.shape, -12.), z], -1).reshape(-1, 3)
    # brows
    sets = [scatter(skin, front(r(-2.75, 2.75, 7000), r(29.9, 30.7, 7000)), np.broadcast_to(Y, (7000, 3)), sd_brow, .048, rng)]; parts = [fur(sets[0], flow_brow, rng, .115)]
    for sg in (-1, 1):
        x = np.linspace(.36, 2.70, 22); v = np.linspace(-.2, 1.2, 7); X, W = np.meshgrid(x, v, indexing='ij'); parts.append(shell(skin, front(sg * X, ip(x, BROW_LO)[:, None] + (ip(x, BROW_UP) - ip(x, BROW_LO))[:, None] * W), np.broadcast_to(Y, (X.size, 3)), X.shape, sd_brow, .045, .030, soft=.09, inset=.03))
    out['brows'] = parts
    # moustache
    f = lambda p: sd_poly(p, STACHE); parts = [fur(scatter(skin, front(r(-1.9, 1.9, 9000), r(25.7, 27.2, 9000)), np.broadcast_to(Y, (9000, 3)), f, .059, rng), flow_stache, rng, .145)]
    c = np.array([(.0, 26.83), (.3, 26.88), (.7, 26.82), (1.05, 26.62), (1.33, 26.36), (1.52, 26.05), (1.57, 25.72)]); t = np.linspace(0, 6, 22); c = np.stack([np.interp(t, range(7), c[:, 0]), np.interp(t, range(7), c[:, 1])], 1); g = np.gradient(c, axis=0); g /= np.linalg.norm(g, axis=1, keepdims=True); W = np.linspace(-.30, .30, 7)
    q = c[:, None] + np.stack([-g[:, 1], g[:, 0]], 1)[:, None] * W[None, :, None]; q[0, :, 0] = 0; q[..., 0] = np.maximum(q[..., 0], 0); q = np.concatenate([(q * [-1, 1])[:0:-1], q]); parts.append(shell(skin, front(q[..., 0], q[..., 1]), np.broadcast_to(Y, (q.shape[0] * 7, 3)), q.shape[:2], f, .060, .030, soft=.11))
    out['moustache'] = parts
    # beard: rays from all round towards a point inside the jaw
    o = np.array([0, -1.2, 25.1]); D = lambda a, e: np.stack([np.sin(a) * np.cos(e), -np.cos(a) * np.cos(e), np.sin(e)], -1).reshape(-1, 3); m = 17000; dd = D(r(-1.85, 1.85, m), np.arcsin(r(-.99, .42, m)))
    parts = [fur(scatter(skin, o + dd * 9, -dd, sd_beard, .0755, rng), flow_beard, rng, .15)]; a, e = np.meshgrid(np.linspace(-1.8, 1.8, 49), np.linspace(-1.42, .40, 21), indexing='ij'); dd = D(a, e); parts.append(shell(skin, o + dd * 9, -dd, a.shape, lambda p: sd_beard(p, 2.75), .10, .030, soft=.24))
    f = lambda p: sd_poly(p, SOUL); parts.append(fur(scatter(skin, front(r(-.45, .45, 1500), r(24.5, 25.5, 1500)), np.broadcast_to(Y, (1500, 3)), f, .052, rng, .02), flow_soul, rng, .135)); X, Z = np.meshgrid(np.linspace(-.42, .42, 8), np.linspace(24.5, 25.46, 9), indexing='ij'); parts.append(shell(skin, front(X, Z), np.broadcast_to(Y, (72, 3)), X.shape, f, .035, .030, soft=.08, inset=.05)); out['beard'] = parts
    res = {}
    for k, ps in out.items():
        o_ = np.cumsum([0] + [len(p[0]) for p in ps]); V, U, N, col, tri, b, root = (np.concatenate([p[c] for p in ps]) for c in (0, 2, 3, 4, 5, 6, 7)); F = np.concatenate([p[1] + o_[i] for i, p in enumerate(ps)]); keys = {}
        for kk in KEYS: off, rot = skin.carry(tri, b, kk); keys[kk] = off + np.einsum('nij,nj->ni', rot, V - root) - (V - root)
        res[k] = dict(V=V, F=F, U=U, N=N, col=col, keys=keys)
    return res

# ------------------------------------------------------------------ skin weights
ORDER = ['hfr', 'hsr', 'hbr', 'hbc', 'hbl', 'hsl', 'hfl']                   # chains from the front right round the back to the front left
def chain_weights(P, HAIR, head=None):
    """P: centre-line points [n,3] -> names, W [n,22]: the head near the scalp, then down the two nearest chains"""
    names = ['head'] + [f'{c}_{k}' for c in ORDER for k in (1, 2, 3)]; W = np.zeros((len(P), 22)); x, y, z = P.T; ang = np.zeros((len(P), 7)); J = [np.array(HAIR[c], float) for c in ORDER]
    for i, q in enumerate(J): ang[:, i] = np.arctan2(np.interp(z, q[::-1, 2], q[::-1, 0]), np.interp(z, q[::-1, 2], q[::-1, 1]) - .3)
    me = np.clip(np.arctan2(x, y - .3), ang[:, 0], ang[:, 6]); side = np.zeros((len(P), 7))
    for i in range(6): k = (me >= ang[:, i]) & (me <= ang[:, i + 1]); f = sstep(.12, .88, (me[k] - ang[k, i]) / (ang[k, i + 1] - ang[k, i])); side[k] = 0; side[k, i] = 1 - f; side[k, i + 1] = f
    clear = (np.linalg.norm((P - C) / R, axis=1) - 1) * 3.6; near = (1 - sstep(.12, .62, clear)) * sstep(25.8, 27.6, z); W[:, 0] = 1e-9
    for i, q in enumerate(J):
        z0, z1, z2 = q[0, 2], q[1, 2], q[2, 2]; h = np.maximum(sstep(z0 - 1.5, z0 + .8, z), near); a, b = sstep(z1 - 1.15, z1 + 1.15, z), sstep(z2 - 1.15, z2 + 1.15, z)
        W[:, 0] += side[:, i] * h; W[:, 1 + 3 * i] = side[:, i] * (1 - h) * a; W[:, 2 + 3 * i] = side[:, i] * (1 - h) * (1 - a) * b; W[:, 3 + 3 * i] = side[:, i] * (1 - h) * (1 - a) * (1 - b)
    if head is not None: W[head] = 0; W[head, 0] = 1
    lo = np.sort(W, 1)[:, -4][:, None]; W = np.where(W < np.maximum(lo, .004), 0, W); return names, W / W.sum(1, keepdims=True)

# ------------------------------------------------------------------ Blender objects
def strand_material(bl, name, aniso=.62, bump=1., spec=.5, tint=(1., 1., 1.)):
    m = bl.mat(name, map=TEX['color'], normal=TEX['normal'], normal_strength=bump, orm=TEX['orm']); nt = m.node_tree; b = nt.nodes['Principled BSDF']; tex = b.inputs['Base Color'].links[0].from_socket
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs[0].default_value = 1.; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'      # texture x vertex colour (lock tint and occlusion)
    nt.links.new(tex, mix.inputs[6]); nt.links.new(vc.outputs['Color'], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs['Base Color']); b.inputs['Anisotropic'].default_value = aniso; b.inputs['Specular IOR Level'].default_value = spec; b.inputs['Specular Tint'].default_value = (*tint, 1.); return m
def make_object(bl, name, V, F, U, N, col, names, W, mat, mat2=None, second=None):
    import bpy
    o = bl.mesh(name, V, F, U); me = o.data; ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', np.c_[col, np.ones(len(col))].astype(np.float32).ravel()); me.color_attributes.active_color = ca
    if N is not None: me.normals_split_custom_set_from_vertices([tuple(map(float, n)) for n in N])
    for j, n in enumerate(names):
        k = np.nonzero(W[:, j] > 0)[0]
        if len(k):
            g = o.vertex_groups.new(name=n)
            for i in k: g.add([int(i)], float(W[i, j]), 'REPLACE')
    bl.setmat(o, mat)
    if mat2: me.materials.append(mat2); me.polygons.foreach_set('material_index', second.astype(np.int32)); me.update()
    return o
def build():
    import bl; from rig import HAIR
    textures(); skin = Skin(); F, P = groom(skin); V, T, U, N, col, cen, pid, ao = assemble(P, np.random.default_rng(5)); iscap = np.array([p[8]['kind'] in ('cap', 'baby') for p in P])[pid]
    names, W = chain_weights(cen, HAIR, iscap); hair = make_object(bl, 'hair', V, T, U, N, col, names, W, strand_material(bl, 'mat_hair', .72, spec=.40, tint=(1., .93, .93)), strand_material(bl, 'mat_hair_under', .5, spec=.07, tint=(1., .93, .93)), underside(P)); out = [hair]; fm = strand_material(bl, 'mat_fur', .45, .7, .27, (1., .88, .76))
    for k, o in facial(skin).items():
        ob = make_object(bl, k, o['V'], o['F'], o['U'], o['N'], o['col'], ['head'], np.ones((len(o['V']), 1)), fm); ob.shape_key_add(name='Basis', from_mix=False)
        for kk in KEYS: sk = ob.shape_key_add(name=kk, from_mix=False); sk.data.foreach_set('co', (o['V'] + o['keys'][kk]).astype(np.float32).ravel()); sk.value = 0
        out.append(ob)
    print({o.name: (len(o.data.vertices), len(o.data.polygons)) for o in out}, 'locks', sum(p[8]['kind'] in ('in', 'mid', 'out', 'acc') for p in P), 'loose', sum(p[8]['kind'] in ('fly', 'baby') for p in P)); return out
if __name__ == '__main__':
    from bl import reset, export
    if '--tex' in sys.argv: textures(True)
    reset(); obs = build(); export('assets/guy_hair.glb', obs)
