"""A small sculpting kit. A shape is a function of points (x right, y up, z out from the pad) in
millimetres that gives the distance to its surface and which material is there."""
import math
import numpy as np

THIN = 0.155 # no bar is sculpted thinner than this radius, so it can be printed
BONE, STEEL, BRASS, LEATHER, PAPER, WAX, FUR = range(1, 8)


def _len(*a): return np.sqrt(sum(v * v for v in a))
def flat(d, m=0): return d, m


# ---------------------------------------------------------------- solids
def ball(c, r):
    """Ellipsoid (r may be one number or three)."""
    r = (r,) * 3 if np.isscalar(r) else r
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        k0 = _len(x / r[0], y / r[1], z / r[2])
        if r[0] == r[1] == r[2]: return (k0 - 1) * r[0], 0
        k1 = _len(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2)
        return np.where(k0 < 1, (k0 - 1) * min(r), k0 * (k0 - 1) / np.maximum(k1, 1e-6)), 0
    return f

def box(c, h, r=0.0):
    """Box of half sizes h with edges rounded by r."""
    def f(x, y, z):
        q = [np.abs(v - o) - (k - r) for v, o, k in zip((x, y, z), c, h)]
        return _len(*[np.maximum(v, 0) for v in q]) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - r, 0
    return f

def rod(a, b, ra, rb=None):
    """Round bar from a to b, thickness going from ra to rb."""
    rb = ra if rb is None else rb
    ra, rb = max(ra, THIN), max(rb, THIN)
    a, b = np.array(a, float), np.array(b, float); ab = b - a; l2 = float(ab @ ab) or 1e-9
    def f(x, y, z):
        p = (x - a[0], y - a[1], z - a[2])
        t = np.clip(sum(v * k for v, k in zip(p, ab)) / l2, 0, 1)
        return _len(*[v - k * t for v, k in zip(p, ab)]) - (ra + (rb - ra) * t), 0
    return f

def drum(a, b, r, rb=None, edge=0.03):
    """Cylinder (or cone) with flat ends from a to b."""
    rb = r if rb is None else rb
    a, b = np.array(a, float), np.array(b, float); ab = b - a; L = float(np.linalg.norm(ab)); u = ab / L
    def f(x, y, z):
        p = (x - a[0], y - a[1], z - a[2]); t = sum(v * k for v, k in zip(p, u))
        q = _len(*[v - k * t for v, k in zip(p, u)])
        dr = (q - (r + (rb - r) * np.clip(t / L, 0, 1))) * L / math.hypot(L, rb - r) + edge; dl = np.abs(t - L / 2) - L / 2 + edge
        return _len(np.maximum(dr, 0), np.maximum(dl, 0)) + np.minimum(np.maximum(dr, dl), 0) - edge, 0
    return f

def ring(c, R, r, squash=1.0, n=None, stretch=0.0):
    """Ring lying flat; `stretch` turns it into a long chain link along x."""
    def f(x, y, z):
        x, y, z = x - c[0], y - c[1], z - c[2]
        if stretch: x = x - np.clip(x, -stretch, stretch)
        q = _len(x, y / squash) - R
        return _len(q, z) - r, 0
    return f

def curve(pts, r, r2=None, steps=10):
    """Smooth tube through points."""
    P = spline(pts, steps); r2 = r if r2 is None else r2; n = len(P) - 1
    return union(*[rod(P[i], P[i + 1], r + (r2 - r) * i / n, r + (r2 - r) * (i + 1) / n) for i in range(n)])

def spline(pts, steps=10):
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(P) - 2):
        for k in range(steps):
            t = k / steps; a, b, c, d = P[i - 1:i + 3]
            out.append(b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))))
    return np.array(out + [P[-2]])

def poly2(pts):
    """Signed distance to a closed 2D outline."""
    P = np.array(pts, float)
    def f(x, y):
        d = np.full(np.shape(x), 1e9); s = np.ones(np.shape(x))
        for i in range(len(P)):
            a, b = P[i], P[i - 1]; e = b - a; wx, wy = x - a[0], y - a[1]
            t = np.clip((wx * e[0] + wy * e[1]) / max(1e-12, e @ e), 0, 1)
            d = np.minimum(d, (wx - e[0] * t) ** 2 + (wy - e[1] * t) ** 2)
            c1, c2, c3 = y >= a[1], y < b[1], e[0] * wy > e[1] * wx
            s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s)
        return s * np.sqrt(d)
    return f

def slab(outline, z0, z1, r=0.05, dome=0.0):
    """A flat outline (points or 2D function) given thickness, with rounded edges and a slightly domed face."""
    g = outline if callable(outline) else poly2(outline)
    def f(x, y, z):
        d = g(x, y)
        top = z1 + (dome * np.minimum(1, np.maximum(0, -d) / max(dome * 2.5, 1e-6)) if dome else 0)
        q1, q2 = d + r, np.maximum(z - top, z0 - z) + r
        return _len(np.maximum(q1, 0), np.maximum(q2, 0)) + np.minimum(np.maximum(q1, q2), 0) - r, 0
    return f

def wedge(outline, z0, rise, slope=1.0, top=None):
    """Outline whose faces climb to a ridge, like a blade or a carved cross."""
    g = outline if callable(outline) else poly2(outline)
    k = 1 / math.hypot(1, slope)
    def f(x, y, z):
        d = g(x, y); h = z0 + rise + np.maximum(0, -d) * slope
        if top is not None: h = np.minimum(h, top)
        return np.maximum(d, (z - h) * k), 0
    return f


# ---------------------------------------------------------------- combining
def mat(f, m):
    return lambda x, y, z: (f(x, y, z)[0], m)

def union(*fs):
    def f(x, y, z):
        d, m = fs[0](x, y, z)
        for g in fs[1:]:
            e, n = g(x, y, z); m = np.where(e < d, n, m); d = np.minimum(d, e)
        return d, m
    return f

def blend(k, *fs):
    """Union with soft, clay-like joins."""
    def f(x, y, z):
        d, m = fs[0](x, y, z)
        for g in fs[1:]:
            e, n = g(x, y, z); h = np.maximum(k - np.abs(d - e), 0) / k
            m = np.where(e < d, n, m); d = np.minimum(d, e) - h * h * k * .25
        return d, m
    return f

def cut(a, *bs, k=0.0, m=None):
    """Take the other shapes away, with a soft edge of size k. m paints the hollow."""
    def f(x, y, z):
        d, n = a(x, y, z)
        for b in bs:
            e = -b(x, y, z)[0]
            if m is not None: n = np.where(e > d - 0.02, m, n)
            if k: h = np.maximum(k - np.abs(d - e), 0) / k; d = np.maximum(d, e) + h * h * k * .25
            else: d = np.maximum(d, e)
        return d, n
    return f

def both(a, *bs, k=0.0):
    def f(x, y, z):
        d, m = a(x, y, z)
        for b in bs:
            e = b(x, y, z)[0]
            if k: h = np.maximum(k - np.abs(d - e), 0) / k; d = np.maximum(d, e) + h * h * k * .25
            else: d = np.maximum(d, e)
        return d, m
    return f

def move(f, dx=0, dy=0, dz=0, turn=0, size=1.0, tip=0, lean=0):
    """Place a shape: size, then lean (about y), tip (about x), turn (about z, anticlockwise), then shift."""
    a, b, l = math.radians(turn), math.radians(tip), math.radians(lean)
    c, s, cb, sb, cl, sl = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(l), math.sin(l)
    def g(x, y, z):
        x, y, z = x - dx, y - dy, z - dz
        x, y = x * c + y * s, -x * s + y * c
        if tip: y, z = y * cb + z * sb, -y * sb + z * cb
        if lean: x, z = x * cl - z * sl, x * sl + z * cl
        d, m = f(x / size, y / size, z / size)
        return d * size, m
    return g

def mirror(f):
    """Both sides alike: only x > 0 needs sculpting."""
    return lambda x, y, z: f(np.abs(x), y, z)

def bump(f, h, reach=1.0):
    """Raise (or, below zero, engrave) the surface by h(x, y, z)."""
    def g(x, y, z):
        d, m = f(x, y, z); return d - h(x, y, z) * reach, m
    return g

def spin(f, n, r=0.0, off=0.0):
    """n copies round the middle, each pointing up and out."""
    def g(x, y, z):
        w = 2 * math.pi / n; a = np.arctan2(x, y) - math.radians(off); k = np.round(a / w) * w + math.radians(off)
        c, s = np.cos(k), np.sin(k)
        return f(x * c - y * s, x * s + y * c - r, z)
    return g

def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def groove(v, w):
    """1 in the middle of a line, 0 beyond w from it."""
    return 1 - step(w * .35, w, np.abs(v))


# ---------------------------------------------------------------- casting to a height map
def _drop(f, X, Y, eps, relax):
    Z = np.full(X.shape, 6.0); live = np.arange(len(X)); hit = np.zeros(len(X), bool)
    for _ in range(170):
        d, _m = f(X[live], Y[live], Z[live])
        Z[live] -= np.maximum(d, eps * .5) * relax
        done = d < eps; hit[live[done]] = True
        live = live[~done & (Z[live] > 0)]
        if not len(live): break
    M = np.zeros(len(X), np.uint8); i = np.nonzero(hit)[0]
    if len(i): M[i] = np.broadcast_to(f(X[i], Y[i], Z[i])[1], i.shape)
    return Z, M, hit

def cast(f, extent, n, relax=0.85):
    """Look straight down on the shape: heights, materials and hits for an n x n square covering +-extent."""
    s = (np.arange(n) + .5) / n * 2 - 1
    X, Y = np.meshgrid(s * extent, -s * extent); X = X.ravel(); Y = Y.ravel()
    Z = np.empty(X.shape); M = np.zeros(X.shape, np.uint8); hit = np.zeros(X.shape, bool); eps = extent * 2 / n * 0.12
    for o in range(0, len(X), 6000): # small blocks stay in the processor's cache, which is many times faster
        s = slice(o, o + 6000); Z[s], M[s], hit[s] = _drop(f, X[s], Y[s], eps, relax)
    H = np.where(hit, np.maximum(Z, 0), 0)
    return H.reshape(n, n), M.reshape(n, n), hit.reshape(n, n)


def printable(H, hit, px, ridge=0.3, gap=0.2):
    """Take off anything too thin for a printer: ridges narrower than `ridge` mm, slots narrower than `gap` mm."""
    import cv2
    dot = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)) # repeated, it makes a disc of any size quickly
    morph = lambda a, how, d: cv2.morphologyEx(a, how, dot, iterations=max(1, int(round(d / px / 6))))
    H = np.where(hit, np.maximum(H, .2), 0).astype(np.float32)
    P = int(.6 / px); H = cv2.copyMakeBorder(H, P, P, P, P, cv2.BORDER_CONSTANT, value=0)
    shut = morph(H, cv2.MORPH_CLOSE, gap); H = np.maximum(H, shut - .03)
    H = np.where(shut > .15, np.maximum(H, np.minimum(shut, .2)), H)
    opened = morph(H, cv2.MORPH_OPEN, ridge); H = np.minimum(H, opened + .03 * (opened > .1))
    H = H[P:-P, P:-P]
    return H, H > .15
