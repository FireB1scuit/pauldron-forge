"""The sculpts. Each entry: name -> (label, group, shape). Sizes are millimetres at the size it is first placed."""
from sdf import *
from sdf import _len

PIECES = {}
def piece(name, label, group):
    def add(fn): PIECES[name] = (label, group, fn); return fn
    return add


# ---------------------------------------------------------------- skulls
def skull(jaw=True, eye=1.0, plain=False):
    """A human skull seen from the front, about 2.5 wide and 3.4 tall."""
    head = blend(.35, ball((0, .55, .15), (1.22, 1.12, 1.1)), ball((0, .1, .35), (1.0, .8, .85)))
    cheek = mirror(rod((.62, -.5, .85), (1.02, -.18, .35), .2, .16))
    brow = mirror(rod((.14, .1, 1.2), (.86, .3, .8), .17, .14))
    face = blend(.22, box((0, -.72, .55), (.42, .42, .5), .2), rod((0, .15, 1.0), (0, -.32, 1.12), .15, .13))
    s = blend(.2, head, cheek, brow, face)
    s = cut(s, mirror(move(ball((0, 0, 0), (.37 * eye, .33 * eye, .62)), .46, -.12, 1.15, turn=-20)), k=.1)
    s = cut(s, mirror(ball((1.18, -.02, .75), (.24, .36, .5))), k=.2)
    s = cut(s, mirror(move(ball((0, 0, 0), (.085, .2, .4)), .1, -.55, 1.15, turn=16)), k=.05)
    row = (-.3, 0, .3) if plain else (-.36, -.12, .12, .36)
    teeth = lambda y0, y1, zz: union(*[rod((x, y0, zz - x * x * .55), (x * .97, y1, zz - .02 - x * x * .55), .17 if plain else .13) for x in row])
    s = blend(.05, s, teeth(-1.0, -1.17, .95))
    if jaw:
        j = blend(.2, mirror(rod((.8, -.45, .2), (.66, -1.12, .35), .17)), mirror(rod((.66, -1.12, .35), (.24, -1.5, .68), .2, .22)), box((0, -1.5, .7), (.3, .19, .24), .15))
        s = blend(.05, s, j, blend(.05, teeth(-1.27, -1.36, .84)), box((0, -1.15, .3), (.5, .3, .3), .1)) # the last one closes the gap behind the teeth
    return mat(s, BONE)

@piece('skull', 'Skull', 'Skulls')
def _(): return skull()

# ---------------------------------------------------------------- shared parts
def horn(pts, r): return mat(bump(curve(pts, r, .14, 8), lambda x, y, z: .03 * np.sin((x * .6 + y) * 11)), BONE)

def wings(n=4, w=2.1, drop=.38, m=BONE):
    """Right-hand wing, mirrored: overlapping feathers under a thick leading edge."""
    fs = []
    for i in range(n):
        y = .62 - i * drop; L = w * (1 - .17 * i)
        fs.append(rod((.25, y - .28, .3 + .02 * i), (.35 + L, y + .1 - i * .04, .2 + .05 * (n - i)), .28, .2))
    return mat(mirror(blend(.03, *fs, rod((.2, .3, .4), (1.0, .86, .55), .3, .27), rod((1.0, .86, .55), (.35 + w, .84, .48), .27, .19))), m)

def leaves(R, n=6, start=22, end=152, m=BRASS, size=1.0):
    """Two laurel branches curving up from the bottom."""
    parts = []
    for k in range(n):
        a = math.radians(180 - (start + (end - start) * k / (n - 1))); c = (R * math.sin(a), R * math.cos(a)); t = -math.degrees(a) + 90 + 90
        for side in (-1, 1):
            leaf = bump(ball((0, .36, 0), (.26, .46, .22)), lambda x, y, z: -.06 * groove(x, .09))
            parts.append(move(leaf, c[0], c[1], .24, turn=math.degrees(-a) + 90 - side * 34 + 0, size=size))
    stem = curve([(R * math.sin(a), R * math.cos(a), .16) for a in np.radians(np.linspace(180, 180 - end, 12))], .15 * size, steps=3)
    return mat(mirror(union(stem, *parts)), m)

def paper(cx, top, w, L, lean=0.0, wave=.09, z=.24, ph=0.0, fork=.28, lines=True, curl=True):
    """A strip of parchment hanging from (cx, top), rippled, written on, with a ragged end."""
    def f(x, y, z_):
        t = top - y; X = x - cx - lean * t - .07 * np.sin(t * 1.7 + ph)
        end = L - fork * (.5 + .5 * np.cos(np.clip(X / w, -.6, .6) * 2 * math.pi)) - .05 * np.sin(X * 19 + ph)
        d = np.maximum(np.abs(X) - w / 2 + .03 * np.sin(t * 7 + ph * 2) * (t > .3), np.maximum(t - end, -t))
        h = z + wave * np.sin(t * 2.3 + ph) + (.16 * step(L * .8, L, t) if curl else 0) + .05 * (X / w) ** 2 * 4
        if lines:
            r = np.round((t - .5) / .5); ragged = w * (.36 - .1 * np.abs(np.sin(r * 2.1 + ph)))
            on = (t > .3) & (t < end - .22)
            h = h - .08 * groove(t - .5 - r * .5, .15) * on * (1 - step(ragged - .04, ragged, np.abs(X + .04 * np.sin(r))))
        return np.maximum(d, (z_ - h) * .8), 0
    return mat(f, PAPER)

def wax(r=.95, sign=None):
    """A blob of sealing wax pressed with a stamp."""
    def f(x, y, z):
        a = np.arctan2(y, x); R = r * (1 + .045 * np.sin(3 * a + .6) + .035 * np.sin(5 * a + 2) + .02 * np.sin(8 * a))
        q = np.hypot(x, y); h = .5 * np.sqrt(np.clip(1 - (np.clip(q / R, 0, 1) - .62).clip(0) ** 2 / .1444 * .75, 0, 1)) - .17 * (1 - step(r * .64, r * .74, q))
        return np.maximum((q - R) * .9, (z - h) * .8), 0
    out = mat(f, WAX)
    return union(out, mat(sign, WAX)) if sign else out

def cog(R, n=10, hole=.55, z=.35, m=BRASS):
    def g(x, y):
        a = np.arctan2(y, x); q = np.hypot(x, y)
        return np.maximum(q - (R * (.82 + .18 * step(-.25, .25, np.cos(n * a)))), hole * R - q) * .8
    return mat(slab(g, 0, z, .05), m)

def rivet(x, y, z, r=.13, m=STEEL): return mat(ball((x, y, z), (r, r, r * .8)), m)
def small_skull(x, y, z, size, m=None):
    # the ball behind keeps the eyes from being drilled right through
    s = move(union(skull(False, 1.12, size < .7), mat(ball((0, .1, .3), (1.0, .85, .45)), BONE)), x, y, z, size=size); return mat(s, m) if m else s


# ---------------------------------------------------------------- more skulls
@piece('skull-jawless', 'Jawless skull', 'Skulls')
def _(): return skull(False)

@piece('skull-winged', 'Winged skull', 'Skulls')
def _(): return union(move(wings(4, 2.2), 0, .1, 0), small_skull(0, 0, .05, .72))

@piece('skull-laurel', 'Skull and laurels', 'Skulls')
def _(): return union(leaves(1.8, 6, 20, 146), small_skull(0, .15, 0, .82))

@piece('skull-horned', 'Horned skull', 'Skulls')
def _(): return union(skull(), mirror(horn([(.95, .75, .35), (1.65, 1.05, .45), (2.05, .55, .5), (1.85, -.1, .55), (1.45, -.05, .75)], .34)))

@piece('skull-devil', 'Daemon skull', 'Skulls')
def _(): return union(skull(True, 1.1), mirror(horn([(.7, 1.1, .5), (1.35, 1.7, .5), (1.45, 2.4, .45), (1.05, 2.95, .4)], .33)))

@piece('skull-bionic', 'Bionic skull', 'Skulls')
def _():
    plate = mat(both(move(ball((0, .55, .17), (1.27, 1.17, 1.14))), slab([(.08, 1.9), (.08, .5), (1.3, .42), (1.5, 1.9)], -1, 3, .04)), STEEL)
    eye = union(mat(cut(drum((.47, -.08, .5), (.47, -.08, 1.35), .4), drum((.47, -.08, 1.2), (.47, -.08, 1.6), .25)), STEEL), mat(ball((.47, -.08, 1.12), .26), WAX))
    pipe = mat(union(curve([(.9, -.2, .75), (1.2, -.7, .55), (.95, -1.25, .5)], .13), curve([(1.05, .1, .6), (1.42, -.6, .4), (1.1, -1.4, .4)], .11)), LEATHER)
    return union(skull(), plate, eye, pipe, *[rivet(x, y, z, .17, BRASS) for x, y, z in ((.28, .75, 1.27), (.28, 1.25, 1.0), (.95, .72, .85))])

@piece('skull-ork', 'Ork skull', 'Skulls')
def _():
    s = blend(.3, ball((0, .5, .2), (1.35, .85, 1.0)), box((0, -.35, .5), (.95, .5, .5), .3), mirror(rod((.7, -.4, .7), (1.35, -.1, .3), .24, .2)))
    s = blend(.12, s, mirror(rod((.08, .2, 1.22), (1.05, .5, .8), .25, .18)))
    s = cut(s, mirror(move(ball((0, 0, 0), (.33, .22, .5)), .55, .0, 1.15, turn=-24)), k=.08)
    s = cut(s, mirror(move(ball((0, 0, 0), (.1, .15, .4)), .13, -.38, 1.1, turn=18)), k=.05)
    jaw = blend(.2, mirror(rod((1.2, -.5, .3), (1.05, -1.25, .5), .27)), mirror(rod((1.05, -1.25, .5), (.3, -1.5, .9), .3, .34)), box((0, -1.05, .4), (.9, .4, .3), .1))
    tooth = lambda x, y, z, L, r, tip=0: rod((x, y, z), (x + tip, y + L, z + .05), r, .05)
    t = union(*[tooth(x, -1.25, .98 - x * x * .3, .45, .13) for x in (-.2, .2)], *[tooth(x, -.82, .95 - x * x * .25, -.32, .13) for x in (-.5, 0, .5)], mirror(rod((.62, -1.3, .95), (.82, -.35, 1.12), .24, .06)))
    return mat(union(blend(.08, s, jaw), t), BONE)

@piece('skull-tyranid', 'Tyranid skull', 'Skulls')
def _():
    crest = bump(blend(.3, ball((0, .9, .35), (1.05, 1.5, .85)), ball((0, -.35, .4), (.72, .8, .6))), lambda x, y, z: .1 * groove(np.abs(x) - .3 - .14 * np.clip(y, -1, 2), .14) * step(-.1, .5, y) * -1 + .1 * groove(x, .2) * step(-.2, .4, y))
    s = blend(.12, crest, mirror(rod((.2, -.12, 1.0), (.8, .3, .75), .16, .1)), mirror(rod((.55, -.5, .5), (.62, -1.15, .5), .2, .12)))
    s = cut(s, mirror(move(ball((0, 0, 0), (.27, .15, .5)), .42, -.32, .95, turn=28)), k=.06)
    s = union(s, *[rod((x, -.95, .75 - x * x * .4), (x * 1.05, -1.42 - .12 * (abs(x) > .3), .72), .1, .035) for x in (-.42, -.15, .15, .42)], box((0, -1.05, .25), (.5, .35, .25), .1),
        mirror(rod((.55, -1.1, .5), (.3, -1.7, .6), .15, .1)), *[rod((x, -1.72, .62), (x, -1.36, .7), .09, .03) for x in (-.27, 0, .27)], rod((-.3, -1.72, .55), (.3, -1.72, .55), .13))
    return mat(s, BONE)

@piece('skull-wolf', 'Wolf skull', 'Skulls')
def _():
    s = blend(.25, ball((0, .8, .3), (.85, .8, .75)), rod((0, .3, .55), (0, -.95, .6), .56, .4), mirror(rod((.45, .25, .5), (1.02, .55, .3), .17, .15)), mirror(rod((1.02, .55, .3), (.72, 1.15, .25), .15, .13)))
    s = blend(.08, s, rod((0, 1.45, .7), (0, .7, 1.05), .09, .1))
    s = cut(s, mirror(move(ball((0, 0, 0), (.24, .34, .5)), .55, .38, .9, turn=-38)), mirror(ball((.13, -.98, 1.0), (.1, .17, .25))), k=.07)
    return mat(union(s, mirror(rod((.33, -1.05, .55), (.4, -1.75, .5), .15, .04)), *[rod((x, -1.2, .55), (x, -1.52, .52), .1, .06) for x in (-.11, .11)]), BONE)

@piece('skulls-three', 'Pile of skulls', 'Skulls')
def _(): return union(move(skull(), -.95, -.75, 0, turn=12, size=.72), move(skull(), 1.0, -.7, 0, turn=-14, size=.72), move(skull(), 0, .7, .3, size=.8))


# ---------------------------------------------------------------- seals and scrolls
@piece('purity-seal', 'Purity seal', 'Seals and scrolls')
def _(): return union(paper(-.34, 1.1, .82, 3.3, -.1, ph=.4), paper(.36, 1.1, .8, 2.7, .12, z=.33, ph=2.1), move(wax(1.0, small_skull(0, .05, .1, .34)), 0, 1.35, .16))

@piece('purity-seal-long', 'Long purity seal', 'Seals and scrolls')
def _(): return union(paper(0, 2.0, 1.0, 4.6, .03, ph=1.1), move(wax(.88, cross_pattee(.45, .5)), 0, 2.1, .14))

@piece('purity-seal-triple', 'Three-tailed seal', 'Seals and scrolls')
def _(): return union(paper(-.55, 1.2, .72, 2.6, -.32, ph=.2), paper(.6, 1.2, .72, 2.5, .34, ph=2.6), paper(0, 1.2, .8, 3.4, 0, z=.36, ph=1.2), move(wax(1.05, mat(wedge(star(5, .58, .25), .3, .02, .5), WAX)), 0, 1.4, .18))

@piece('wax-seal', 'Wax seal', 'Seals and scrolls')
def _(): return move(wax(1.0, small_skull(0, .05, .1, .36)), size=1.1)

def star(n, R, r):
    return [((R if i % 2 == 0 else r) * math.sin(math.pi * i / n), (R if i % 2 == 0 else r) * math.cos(math.pi * i / n)) for i in range(2 * n)]

def cross_pattee(R, top, w=.42):
    pts = []
    for k in range(4):
        a = k * math.pi / 2; c, s = math.cos(a), math.sin(a)
        for x, y in ((-w * .28, w * .28), (-w * R / .45 * .42 * 1.1, R), (w * R / .45 * .42 * 1.1, R)): pts.append((x * c + y * s, -x * s + y * c))
    return slab(pts, 0, top, .04)

@piece('oath-scroll', 'Oath scroll', 'Seals and scrolls')
def _():
    def sheet(x, y, z):
        r = np.round((y - .05) / .55); h = .3 + .05 * np.cos(x * 2.2) - .08 * groove(y - .05 - r * .55, .15) * (np.abs(x) < 1.0 - .18 * np.abs(np.sin(r * 2.3))) * (np.abs(y) < 1.15)
        return np.maximum(np.maximum(np.abs(x) - 1.25 - .03 * np.sin(y * 8), np.abs(y) - 1.6), (z - h) * .9), 0
    roll = lambda y: union(mat(bump(drum((-1.45, y, .38), (1.45, y, .38), .36), lambda x, yy, z: -.05 * groove(np.abs(x) - 1.18, .06)), PAPER), mat(drum((-1.72, y, .38), (1.72, y, .38), .15), BRASS), mirror(mat(ball((1.8, y, .38), .24), BRASS)))
    return union(mat(sheet, PAPER), roll(1.6), roll(-1.6), move(wax(.62), .72, -.72, .24))

@piece('scroll-rolled', 'Rolled scroll', 'Seals and scrolls')
def _():
    body = mat(bump(drum((-1.9, 0, .45), (1.9, 0, .45), .5), lambda x, y, z: -.06 * groove(y - .12 - .05 * np.sin(x * 2), .07)), PAPER)
    ends = mirror(union(mat(drum((1.75, 0, .45), (2.0, 0, .45), .58), BRASS), mat(ball((2.2, 0, .45), .24), BRASS)))
    return move(union(body, ends, mat(drum((-.17, 0, .45), (.17, 0, .45), .58), WAX), move(wax(.5), 0, 0, .78), paper(.0, -.4, .4, 1.1, .1, lines=False, z=.2)), turn=18)

@piece('scroll-case', 'Scroll case', 'Seals and scrolls')
def _():
    c = mat(drum((-1.5, 0, .5), (1.5, 0, .5), .5), LEATHER)
    b = union(*[mat(drum((x - w, 0, .5), (x + w, 0, .5), .57), BRASS) for x, w in ((-1.5, .22), (1.5, .22), (-.55, .11), (.55, .11))], mirror(mat(ball((1.8, 0, .5), (.18, .3, .3)), BRASS)))
    return move(union(c, b, move(mat(small_skull(0, 0, .9, .26), BRASS))), turn=-24)


def eagle(m=BRASS):
    """Two-headed eagle, about 5.4 wide."""
    fs = [rod((.42, .5 - i * .38, .3), (2.5 - i * .48, .85 - i * .56, .26), .28, .22) for i in range(4)]
    wing = blend(.04, *fs, rod((.3, .55, .36), (1.1, 1.08, .42), .3, .27), rod((1.1, 1.08, .42), (2.6, 1.12, .36), .27, .2))
    head = blend(.08, rod((.12, .6, .4), (.42, 1.25, .45), .24, .2), ball((.52, 1.45, .45), (.34, .3, .3)), rod((.68, 1.42, .45), (1.08, 1.26, .4), .18, .13))
    body = bump(ball((0, .1, .3), (.52, .85, .42)), lambda x, y, z: -.05 * np.maximum(0, np.sin((y * 1 - np.abs(x) * .8) * 9)))
    tail = blend(.04, *[rod((k * .1, -.5, .3), (k * .52, -1.5 + abs(k) * .2, .22), .24, .22) for k in (0, 1)])
    return mat(union(mirror(union(wing, head, tail)), body), m)

# ---------------------------------------------------------------- blades
def grip(y0, y1, r=.27, z=.42, m=LEATHER):
    return mat(bump(drum((0, y0, z), (0, y1, z), r), lambda x, y, z_: .045 * np.sin((y * 1.0 + x * .5) * 13)), m)

def scabbard(w, y0, y1, z=.5, tip=.8, m=LEATHER):
    """Sheath from y0 (mouth) down to y1, narrowing to a point over the last `tip`."""
    pts = [(-w, y0), (-w * .9, y1 + tip), (-w * .3, y1 + .1), (0, y1), (w * .3, y1 + .1), (w * .9, y1 + tip), (w, y0)]
    return mat(slab(pts, 0, z, .1, .12), m), pts

@piece('knife-sheathed', 'Sheathed knife', 'Blades')
def _():
    body, pts = scabbard(.52, .65, -2.45, .48, .6)
    edge = mat(bump(slab(pts, 0, .56, .1, .12), lambda x, y, z: 0 * x), STEEL)
    chape = both(edge, box((0, -2.3, 0), (2, .55, 3))); throat = mat(box((0, .5, .34), (.62, .2, .36), .1), STEEL)
    straps = [mat(box((0, y, .36), (.66, .15, .36), .1), LEATHER) for y in (-.25, -1.15)]
    hilt = union(mat(box((0, .85, .42), (.72, .13, .2), .09), STEEL), grip(.9, 2.1, .27, .44), mat(drum((0, 2.05, .44), (0, 2.42, .44), .33, .28), STEEL))
    return union(body, chape, throat, *straps, *[rivet(x, y, .72, .17, BRASS) for y in (-.25, -1.15) for x in (-.36, .36)], hilt, rivet(0, .5, .7, .17, BRASS))

@piece('knife', 'Combat knife', 'Blades')
def _():
    blade = mat(both(wedge([(-.42, .4), (-.42, -1.9), (.1, -2.75), (.42, -2.2), (.42, .4)], .12, .06, 1.1, .5)), STEEL)
    blade = cut(blade, rod((-.06, .1, .56), (-.06, -1.3, .56), .1))
    teeth = mat(union(*[box((.42, -.15 - i * .5, .22), (.17, .15, .18), .05) for i in range(3)]), STEEL)
    return union(blade, teeth, mat(box((0, .5, .38), (.78, .15, .3), .1), STEEL), grip(.6, 1.9, .29, .4), mat(drum((0, 1.85, .4), (0, 2.25, .4), .35, .3), STEEL))

def sword(L=3.6, w=.46, m=STEEL, gold=BRASS):
    b = mat(wedge([(-w, 0), (-w * .82, -L + .7), (0, -L), (w * .82, -L + .7), (w, 0)], .14, .04, 1.0, .5), m)
    b = cut(b, rod((0, -.1, .53), (0, -L * .62, .53), .1))
    guard = mat(blend(.08, rod((-.95, .16, .36), (.95, .16, .36), .22), mirror(ball((.98, .14, .36), .29)), box((0, .1, .36), (.3, .26, .28), .08)), gold)
    return union(b, guard, grip(.25, 1.25, .26, .38), mat(ball((0, 1.42, .38), .36), gold))

@piece('sword', 'Power sword', 'Blades')
def _(): return move(sword(3.7, .52), 0, 1.4)

@piece('sword-scabbard', 'Sword in scabbard', 'Blades')
def _():
    body, pts = scabbard(.52, .35, -3.6, .46, .7)
    tip = mat(both(slab(pts, 0, .5, .1, .12), box((0, -3.4, 0), (2, .75, 3))), BRASS); mouth = mat(box((0, .2, .3), (.63, .27, .38), .1), BRASS)
    band = mat(box((0, -1.1, .3), (.61, .17, .35), .08), BRASS)
    x = move(cross_pattee(.5, .72), 0, -2.0, 0); belt = mat(curve([(-.5, -1.1, .22), (-1.05, -.6, .22), (-1.1, .2, .22)], .2), LEATHER)
    top = cut(sword(1, .4), box((0, -1.05, 0), (2, 1.0, 3)))
    return move(union(body, tip, mouth, band, mat(x, BRASS), belt, move(top, 0, .4)), 0, 1.2)

@piece('swords-crossed', 'Crossed swords', 'Blades')
def _(): return union(move(sword(3.7, .44), 1.15, 1.35, 0, turn=-40), move(sword(3.7, .44), -1.15, 1.35, .14, turn=40), small_skull(0, .1, .25, .42))

@piece('sword-winged', 'Winged sword', 'Blades')
def _(): return union(move(sword(3.5, .48), 0, 1.0, .12), move(wings(4, 1.6, .36, BRASS), 0, .75, 0))

@piece('axe', 'War axe', 'Blades')
def _():
    shaft = mat(rod((0, -2.3, .36), (0, 1.9, .36), .23), LEATHER)
    g = [(.1, .62), (.75, .75), (1.0, .2), (1.6, .0), (1.75, .75), (1.75, 1.5), (1.55, 2.2), (1.0, 1.95), (.75, 1.45), (.1, 1.6)]
    head = mat(wedge(g, .12, .02, .9, .46), STEEL); back = mat(wedge([(-.1, .8), (-.75, .7), (-1.25, 1.12), (-.75, 1.52), (-.1, 1.4)], .12, .02, .9, .46), STEEL)
    return move(union(shaft, head, back, mat(box((0, 1.1, .36), (.36, .6, .38), .1), BRASS), mat(ball((0, -2.35, .36), .35), BRASS), mat(ball((0, 1.95, .36), .31), BRASS), *[mat(drum((0, y - .14, .36), (0, y + .14, .36), .31), BRASS) for y in (-1.9, -.3)], rivet(0, 1.1, .74, .18)), turn=-14)

@piece('axes-crossed', 'Crossed axes', 'Blades')
def _(): return union(move(PIECES['axe'][2](), .55, 0, 0, turn=-24, size=.85), move(lambda x, y, z: PIECES_AXE(-x, y, z), -.55, 0, .16, turn=24, size=.85))
PIECES_AXE = PIECES['axe'][2]()

@piece('hammer', 'War hammer', 'Blades')
def _():
    shaft = mat(rod((0, -2.1, .38), (0, 1.6, .38), .25), LEATHER); head = mat(bump(box((0, 1.45, .55), (1.25, .6, .55), .1), lambda x, y, z: -.07 * groove(np.abs(x) - .8, .08)), STEEL)
    return union(shaft, head, move(mat(cross_pattee(.5, 1.24), BRASS), 0, 1.45), mat(ball((0, -2.15, .38), .37), BRASS), *[mat(drum((0, y - .14, .38), (0, y + .14, .38), .33), BRASS) for y in (-1.4, .5)])


# ---------------------------------------------------------------- books and relics
def tome(w=1.25, h=1.65, d=.8, m=LEATHER):
    """A closed book, spine on the left, clasped shut."""
    cover = mat(box((0, 0, d - .1), (w, h, .11), .06), m); back = mat(box((0, 0, .1), (w, h, .11), .06), m)
    pages = mat(bump(box((-.05, 0, d / 2), (w - .06, h - .13, d / 2 - .02), .02), lambda x, y, z: .02 * np.sin(z * 60)), PAPER)
    spine = mat(bump(drum((-w + .02, -h, d / 2), (-w + .02, h, d / 2), d / 2 + .02), lambda x, y, z: .06 * sum(groove(y - k, .17) for k in (-h * .6, 0, h * .6))), m)
    corners = [mat(both(box((sx * (w - .12), sy * (h - .12), d - .1), (.45, .45, .18), .05), move(box((0, 0, d), (.36, 2, 2)), sx * (w - .05), sy * (h - .05), turn=-45 * sx * sy)), BRASS) for sx in (-1, 1) for sy in (-1, 1)]
    return union(cover, back, pages, spine, *corners), d

@piece('tome', 'Holy tome', 'Books and relics')
def _():
    b, d = tome(); clasp = union(*[mat(box((w, y, d * .55), (.32, .2, d * .55), .06), BRASS) for y in (-.75, .75) for w in (1.15,)])
    return union(b, clasp, small_skull(0, .1, d - .22, .55, BRASS))

@piece('tome-aquila', 'Codex with eagle', 'Books and relics')
def _():
    b, d = tome(m=WAX); return union(b, move(eagle(BRASS), 0, 0, d - .1, size=.42))

@piece('tome-chained', 'Chained book', 'Books and relics')
def _():
    b, d = tome(); link = lambda x, y, t, up: move(mat(ring((0, 0, 0), .34, .17, stretch=.14), STEEL) if up else mat(rod((-.3, 0, 0), (.3, 0, 0), .16), STEEL), x, y, d + .1, turn=t)
    chain = [link(-1.25 + k * .5, sg * (-1.6 + k * .64), sg * 52, k % 2 == 0) for k in range(6) for sg in (-1, 1)]
    lock = union(mat(box((0, -.08, d + .15), (.55, .45, .28), .1), BRASS), mat(cut(ring((0, .42, d + .2), .33, .15), box((0, -.2, d), (1, .4, 1))), STEEL))
    return union(b, *chain, cut(lock, union(drum((0, .02, d + .25), (0, .02, 3), .16), box((0, -.2, d + .5), (.11, .2, .22)))))

@piece('book-open', 'Open book', 'Books and relics')
def _():
    def pages(x, y, z):
        a = np.abs(x); h = .42 + .3 * np.sin(np.clip(a / 1.75, 0, 1) * math.pi * .82) ** .7 - .1 * step(1.4, 1.8, a) - .13 * groove(x, .16)
        r = np.round((y - .05) / .5); w = 1.45 - .22 * np.abs(np.sin(r * 2.7 + (x > 0)))
        h = h - .07 * groove(y - .05 - r * .5, .14) * (a > .32) * (a < w) * (np.abs(y) < 1.02)
        return np.maximum(np.maximum(a - 1.75, np.abs(y) - 1.3), (z - h) * .7), 0
    cover = mat(box((0, 0, .13), (1.95, 1.48, .13), .07), LEATHER); mark = paper(.12, -.9, .34, 1.25, -.05, lines=False, z=.5, ph=.5)
    return union(cover, mat(pages, PAPER), mat(mark, WAX), *[mat(slab([(sx * 1.99, sy * 1.52), (sx * 1.99, sy * 1.0), (sx * 1.45, sy * 1.52)], 0, .33, .05), BRASS) for sx in (-1, 1) for sy in (-1, 1)])

@piece('reliquary', 'Reliquary', 'Books and relics')
def _():
    arch = lambda w, b, t: (lambda x, y: np.maximum(np.maximum(np.abs(x) - w, b - y), np.where(y > t, np.hypot(np.maximum(np.abs(x) + w * .5, 0), y - t) - w * 1.5, -9)))
    case = cut(mat(slab(arch(1.1, -1.5, .5), 0, .95, .08), BRASS), slab(arch(.8, -1.05, .4), .35, 3, .05), m=LEATHER)
    posts = mirror(union(mat(drum((1.1, -1.45, .5), (1.1, .75, .5), .22), BRASS), mat(rod((1.1, .75, .5), (1.1, 1.35, .5), .2, .05), BRASS)))
    top = move(mat(cross_pattee(.36, .6), BRASS), 0, 2.15, .1)
    return union(case, posts, mat(box((0, -1.5, .5), (1.4, .2, .5), .08), BRASS), top, small_skull(0, -.38, .1, .56), mirror(rivet(.75, -1.5, .98, .17, WAX)), rivet(0, -1.5, .98, .17, WAX))

@piece('hourglass', 'Hourglass', 'Books and relics')
def _():
    glass = mat(blend(.18, ball((0, .72, .6), (.62, .68, .5)), ball((0, -.72, .6), (.62, .68, .5)), rod((0, -.4, .6), (0, .4, .6), .15)), PAPER)
    return move(union(glass, *[mat(drum((0, y - .16, .55), (0, y + .16, .55), .98, edge=.07), BRASS) for y in (-1.5, 1.5)], mirror(mat(bump(rod((.88, -1.4, .55), (.88, 1.4, .55), .19), lambda x, y, z: .06 * groove(y, .25)), BRASS)), mat(ball((0, 1.8, .55), .2), BRASS), mat(ball((0, -1.8, .55), .2), BRASS)), turn=-10)

@piece('candles', 'Candles', 'Books and relics')
def _():
    def candle(x, y0, y1, r, ph):
        def drip(X, Y, Z):
            a = X - x; run = .35 + .3 * np.sin(a * 9 + ph); return .06 * step(run + .1, run, y1 - Y)
        body = mat(bump(drum((x, y0, .5), (x, y1, .5), r, edge=.09), drip, .8), BONE)
        flame = mat(blend(.1, ball((x, y1 + .34, .5), (.22, .28, .22)), rod((x, y1 + .3, .5), (x + .03, y1 + .68, .5), .18, .13)), BRASS)
        return union(body, flame, mat(rod((x, y1, .5), (x, y1 + .2, .5), .07), LEATHER))
    base = mat(bump(box((0, -1.35, .5), (1.3, .2, .5), .1), lambda x, y, z: -.05 * groove(y + 1.35, .06)), BRASS)
    return union(candle(-.78, -1.2, .1, .36, 1), candle(0, -1.2, .95, .42, 3), candle(.8, -1.2, -.25, .36, 5), base, small_skull(0, -.86, .72, .42))

@piece('keys', 'Ring of keys', 'Books and relics')
def _():
    def key(L, n): # hangs down from its bow
        return union(mat(ring((0, -.42, .28), .36, .19), BRASS), mat(rod((0, -.8, .28), (0, -L, .28), .2), BRASS), *[mat(box((.36, -L + .1 + i * .52, .28), (.28, .17, .19), .05), BRASS) for i in range(n)])
    return union(mat(ring((0, 1.0, .3), .72, .2), STEEL), move(key(2.7, 2), .3, .5, .0, turn=20), move(key(2.7, 2), -.3, .5, .22, turn=-16))

@piece('icon-pendant', 'Icon on a chain', 'Books and relics')
def _():
    ch = []
    P = spline([(-1.6, 1.6, .25), (-.95, .72, .25), (0, .3, .25), (.95, .72, .25), (1.6, 1.6, .25)], 24); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; m = 7
    for k in range(m):
        s = L[-1] * k / (m - 1); p = [np.interp(s, L, P[:, i]) for i in range(3)]; q = [np.interp(s + .02, L, P[:, i]) - np.interp(s - .02, L, P[:, i]) for i in range(2)]; t = math.degrees(math.atan2(q[1], q[0]))
        ch.append(move(mat(ring((0, 0, 0), .3, .17, stretch=.1), BRASS) if k % 2 == 0 else mat(rod((-.3, 0, 0), (.3, 0, 0), .17), BRASS), *p, turn=t))
    return union(*ch, move(union(mat(drum((0, 0, 0), (0, 0, .4), 1.0, edge=.08), BRASS), mat(cut(drum((0, 0, .1), (0, 0, .5), .98, edge=.05), drum((0, 0, .1), (0, 0, 2), .78)), BRASS), small_skull(0, .05, .02, .5)), 0, -.75))


# ---------------------------------------------------------------- ammunition
def shell(L=1.9, r=.42, z=None):
    """A bolt round standing upright, its base at y = 0."""
    z = r if z is None else z
    case = mat(bump(drum((0, 0, z), (0, L * .62, z), r), lambda x, y, zz: -.07 * groove(y - .2, .08)), BRASS)
    tip = mat(blend(.05, drum((0, L * .6, z), (0, L * .72, z), r * .9), both(ball((0, L * .72, z), (r * .88, L * .33, r * .88)), box((0, L, 0), (3, L * .3, 9)))), STEEL)
    return union(case, tip)

@piece('bolt', 'Bolt round', 'Ammunition')
def _(): return move(shell(3.4, .72, .55), 0, -1.7)

@piece('bolts-loops', 'Bolts in loops', 'Ammunition')
def _():
    b = [move(shell(2.4, .4, .5), x, -1.2) for x in (-1.41, -.47, .47, 1.41)]
    band = lambda y: mat(lambda x, yy, z: (np.maximum(np.maximum(np.abs(x) - 2.0, np.abs(yy - y) - .24), (z - (.52 + .47 * np.sqrt(np.clip(1 - (((x + 1.88) % .94 - .47) / .47) ** 2, 0, 1)) )) * .5), 0), LEATHER)
    return union(*b, band(-.45))

@piece('bolt-trophy', 'Bolt trophy', 'Ammunition')
def _():
    b = [move(shell(2.3, .36, .5), x, -.3 + (.3 if x == 0 else 0), .12 if x == 0 else 0, turn=t) for x, t in ((-.62, 17), (0, 0), (.62, -17))]
    return union(*b, move(paper(-.3, .2, .6, 1.8, -.12, ph=.3), 0, -.1), move(paper(.35, .2, .6, 1.5, .14, ph=2), 0, -.1), move(wax(.82, small_skull(0, .04, .12, .29)), 0, -.05, .82))

@piece('casings', 'Spent casings', 'Ammunition')
def _():
    def casing(x, y, t, L=1.3): return move(cut(mat(bump(drum((0, -L / 2, .36), (0, L / 2, .36), .36), lambda a, b, c: -.06 * groove(b + L / 2 - .2, .08)), BRASS), drum((0, L * .2, .36), (0, L, .36), .24)), x, y, 0, turn=t)
    return union(casing(-.8, .1, 32), casing(.45, .55, -50), casing(.35, -.65, 78), casing(1.2, -.1, 12, 1.1))

@piece('magazine', 'Bolter magazine', 'Ammunition')
def _():
    m = mat(bump(slab([(-.72, 1.0), (-.72, -.5), (-.5, -1.6), (.92, -1.35), (.72, -.4), (.72, 1.0)], 0, .85, .1), lambda x, y, z: -.07 * (groove(x + .25 + .1 * (y < -.5) * (y + .5), .09) + groove(x - .25 + .1 * (y < -.5) * (y + .5), .09)) * (np.abs(y + .3) < .85)), STEEL)
    return union(m, mat(box((.1, -1.55, .45), (.85, .16, .48), .07), STEEL), move(shell(1.5, .3, .45), -.05, 1.0, turn=90 if 0 else 0) if 0 else move(shell(1.5, .33, .45), .78, 1.3, turn=90), small_skull(0, -.1, .62, .34, BRASS))

@piece('grenade', 'Frag grenade', 'Ammunition')
def _():
    body = mat(bump(blend(.05, drum((0, -1.0, .72), (0, .7, .72), .85, edge=.3)), lambda x, y, z: -.09 * (groove(y + .45, .13) + groove(y - .15, .13)) - .09 * groove(np.abs(x) - .3, .12) * (np.abs(y + .15) < .75)), LEATHER)
    top = mat(union(drum((0, .65, .72), (0, 1.15, .72), .42), box((.18, 1.25, .8), (.42, .16, .3), .06)), STEEL)
    return union(body, top, mat(rod((.55, 1.2, .95), (.95, .2, 1.05), .18), STEEL), mat(ring((-.68, 1.3, .7), .32, .16), BRASS))

@piece('grenades', 'Krak grenades', 'Ammunition')
def _():
    g = lambda x: move(union(mat(bump(drum((0, -.9, .5), (0, .6, .5), .5, edge=.1), lambda a, y, z: -.05 * (groove(y + .55, .07) + groove(y - .25, .07))), STEEL), mat(drum((0, .55, .5), (0, .95, .5), .3), BRASS), mat(ball((0, 1.0, .5), .2), WAX)), x)
    return union(g(-1.1), g(0), g(1.1), mat(box((0, -.15, .55), (1.75, .24, .56), .12), LEATHER), mirror(rivet(.55, -.15, 1.12, .17, BRASS)))


# ---------------------------------------------------------------- kit
def pouch(w=.85, h=.95, d=.85, m=LEATHER):
    body = mat(blend(.06, box((0, -.12, d * .45), (w, h, d * .45), .16), box((0, -.35, d * .5), (w * .92, h * .62, d * .52), .22)), m)
    flap = mat(both(box((0, h * .42, d * .55), (w * 1.07, h * .58, d * .56), .14), lambda x, y, z: (-(y - h * .02 - .22 * (x / w) ** 2), 0), k=.06), m)
    strap = mat(box((0, .05, d * .6), (.17, h * .72, d * .6), .06), m)
    return union(body, flap, strap, mat(box((0, -.25, d * 1.16), (.26, .2, .12), .05), BRASS))

@piece('pouch', 'Pouch', 'Kit')
def _(): return pouch(1.05, 1.0, .85)

@piece('pouches', 'Three pouches', 'Kit')
def _(): return union(move(pouch(.72, .95, .7), -1.75, 0), move(pouch(.72, .95, .7), 0, 0), move(pouch(.72, .95, .7), 1.75, 0), mat(box((0, .78, .2), (2.7, .2, .2), .06), LEATHER))

@piece('pistol-holster', 'Holstered bolt pistol', 'Kit')
def _():
    hol = mat(bump(slab([(-.95, .75), (-.85, -1.6), (-.45, -2.0), (.35, -1.9), (.6, -.7), (.95, -.1), (.95, .75)], 0, .72, .14, .1), lambda x, y, z: -.05 * groove(np.abs(x + .1 * y * 0 + .1) - .62, .06) * (y < .4)), LEATHER)
    strap = mat(box((0, .42, .5), (1.06, .19, .38), .08), LEATHER)
    gun = union(mat(box((-.1, .95, .45), (.72, .55, .33), .1), STEEL), mat(bump(move(box((0, 0, 0), (.34, .75, .28), .12), 1.05, 1.5, .45, turn=-62), lambda x, y, z: .04 * np.sin((x * .8 + y) * 11)), LEATHER), mat(box((-.75, 1.42, .45), (.2, .16, .2), .05), STEEL), mat(cut(ring((.76, .85, .42), .32, .15), box((-9, 0, 0), (9, 9, 9))), STEEL))
    return move(union(gun, hol, strap, rivet(-.62, .42, .9, .18, BRASS), small_skull(-.12, -.72, .52, .36, BRASS)), 0, .2)

@piece('flask', 'Holy water flask', 'Kit')
def _():
    b = mat(blend(.12, ball((0, -.45, .6), (1.05, 1.05, .6)), rod((0, .3, .6), (0, .95, .6), .3)), STEEL)
    b = cut(b, mat(cut(drum((0, -.45, 1.12), (0, -.45, 2), .8), drum((0, -.45, 0), (0, -.45, 3), .68)), 0), k=.03)
    return union(b, mat(drum((0, .95, .6), (0, 1.4, .6), .4), BRASS), mat(drum((0, .55, .6), (0, .72, .6), .4), BRASS), move(mat(cross_pattee(.4, 1.24), BRASS), 0, -.45), mirror(mat(curve([(.98, -.1, .5), (1.32, .55, .42), (.75, 1.2, .42), (.38, 1.15, .5)], .17), LEATHER)))

@piece('auspex', 'Auspex scanner', 'Kit')
def _():
    b = mat(box((0, -.1, .45), (1.05, 1.4, .45), .16), STEEL); b = cut(b, box((0, .35, 1.0), (.78, .62, .22), .06), m=LEATHER)
    scr = mat(union(cut(drum((0, .35, .6), (0, .35, .86), .5), drum((0, .35, 0), (0, .35, 2), .36)), ball((0, .35, .78), .2)), WAX)
    keys = [mat(box((x, -.85, .92), (.27, .24, .14), .07), m) for x, m in ((-.42, BRASS), (.42, WAX))]
    return union(b, scr, *keys, mirror(mat(box((1.12, -.2, .45), (.13, .75, .3), .07), LEATHER)), mat(rod((.6, 1.25, .45), (.6, 1.95, .45), .17), STEEL), mat(ball((.6, 2.0, .45), .27), WAX), mat(box((-.35, 1.4, .45), (.4, .16, .25), .06), STEEL))

@piece('compass', 'Compass', 'Kit')
def _():
    n = lambda t, m: move(mat(wedge([(-.34, 0), (-.16, .75), (.16, .75), (.34, 0)], .4, .02, .8, .7), m), turn=t)
    c = mat(cut(drum((0, 0, 0), (0, 0, .62), 1.35, edge=.1), drum((0, 0, .32), (0, 0, 2), .95)), BRASS)
    return union(c, spin(mat(box((0, .85, .38), (.17, .22, .14), .04), BRASS), 4), n(-35, WAX), n(145, STEEL), mat(ball((0, 0, .55), .28), BRASS), mat(ring((0, 1.65, .32), .3, .17), BRASS))

@piece('lantern', 'Lantern', 'Kit')
def _():
    g = mat(ball((0, -.1, .6), (.62, .9, .5)), PAPER); fl = mat(blend(.1, ball((0, -.25, 1.05), (.3, .36, .18)), rod((0, -.2, 1.08), (0, .35, 1.08), .22, .16)), WAX)
    bars = [mat(rod((x, -1.0, .75 + .3 * (x == 0) * 0), (x, .85, .75), .17), STEEL) for x in (-.72, .72)]
    return union(g, fl, *bars, mat(drum((0, -1.45, .55), (0, -1.0, .55), 1.0, .85, edge=.07), STEEL), mat(drum((0, .8, .55), (0, 1.02, .55), .98, edge=.06), STEEL), mat(drum((0, 1.0, .55), (0, 1.6, .55), .8, .25), STEEL), mat(ring((0, 1.88, .5), .3, .16), STEEL))

@piece('vials', 'Apothecary vials', 'Kit')
def _():
    v = lambda x, m: move(union(mat(rod((0, -.75, .45), (0, .65, .45), .34), m), mat(drum((0, .7, .45), (0, 1.05, .45), .4), STEEL), mat(drum((0, 1.0, .45), (0, 1.3, .45), .2), STEEL)), x)
    return union(v(-1.0, WAX), v(0, BONE), v(1.0, WAX), mat(box((0, -1.05, .45), (1.55, .22, .5), .1), STEEL), mat(box((0, .1, .5), (1.6, .17, .46), .08), LEATHER))

@piece('patch', 'Riveted patch', 'Kit')
def _():
    p = [(-1.5, .9), (-1.15, 1.3), (1.2, 1.15), (1.55, .7), (1.35, -.95), (.9, -1.25), (-1.2, -1.1), (-1.6, -.7)]
    pl = mat(bump(slab(p, 0, .3, .07), lambda x, y, z: -.05 * groove(y - .55 * x + .1, .13) * (np.abs(x) < .7)), STEEL)
    return union(pl, *[rivet(x, y, .32, .2) for x, y in ((-1.15, .85), (1.15, .75), (1.0, -.8), (-1.15, -.7))])


# ---------------------------------------------------------------- honours
@piece('crux', 'Crux Terminatus', 'Honours')
def _():
    c = mat(wedge([(-.55, .55), (-.95, 1.85), (.95, 1.85), (.55, .55), (1.85, .95), (1.85, -.95), (.55, -.55), (.95, -1.85), (-.95, -1.85), (-.55, -.55), (-1.85, -.95), (-1.85, .95)], .25, .03, 1.0, .52), FUR)
    return union(c, small_skull(0, -.02, .12, .74))

@piece('iron-halo', 'Iron halo', 'Honours')
def _():
    r = mat(cut(drum((0, 0, 0), (0, 0, .5), 1.35, edge=.08), drum((0, 0, -1), (0, 0, 3), .95)), BRASS)
    big = spin(mat(wedge([(-.42, 0), (-.13, .85), (.13, .85), (.42, 0)], .2, .03, .9, .5), BRASS), 8, 1.22)
    return union(r, big, small_skull(0, .05, .0, .62))

@piece('laurels', 'Laurel wreath', 'Honours')
def _(): return union(leaves(1.75, 6, 22, 152), move(mat(union(ball((0, -.0, .3), (.22, .2, .24)), rod((.1, 0, .25), (.55, .22, .2), .16, .2), rod((-.1, 0, .25), (-.55, .22, .2), .16, .2), rod((.1, 0, .2), (.45, -.55, .18), .12, .17), rod((-.1, 0, .2), (-.45, -.55, .18), .12, .17)), WAX), 0, -1.72, .1))

@piece('aquila', 'Imperial eagle', 'Honours')
def _(): return eagle()

@piece('honour-skull', "Marksman's honour", 'Honours')
def _():
    k = union(mat(cut(drum((0, 0, 0), (0, 0, .42), 1.35, edge=.07), drum((0, 0, -1), (0, 0, 3), .92)), STEEL), spin(mat(box((0, 0, .22), (.2, .4, .26), .05), STEEL), 4, 1.25))
    return union(k, small_skull(0, .05, 0, .78))

@piece('medal', 'Medal and ribbon', 'Honours')
def _():
    rib = mat(bump(slab([(-.62, 1.9), (-.62, .3), (0, -.15), (.62, .3), (.62, 1.9)], 0, .28, .05), lambda x, y, z: -.06 * groove(np.abs(x) - .3, .13)), WAX)
    return union(rib, mat(box((0, 1.9, .24), (.8, .19, .24), .07), BRASS), move(union(mat(wedge(star(6, 1.12, .72), .22, .03, .8, .45), BRASS), mat(ball((0, 0, .42), (.48, .48, .32)), WAX)), 0, -.95))

@piece('winged-star', 'Winged star', 'Honours')
def _(): return union(move(wings(4, 1.9, .36, STEEL), 0, .1), mat(wedge(star(5, 1.0, .42), .45, .03, .8, .95), BRASS))

@piece('blood-drop', 'Winged blood drop', 'Honours')
def _():
    drop = mat(blend(.25, ball((0, -.45, .5), (.62, .62, .55)), rod((0, -.2, .5), (0, .95, .45), .42, .05)), WAX)
    return union(move(wings(4, 1.9, .36, BRASS), 0, .1), drop)

@piece('gem', 'Jewel', 'Honours')
def _():
    g = mat(both(ball((0, 0, .3), (.82, 1.12, .75)), lambda x, y, z: (np.maximum(np.abs(x) * .8 + np.abs(y) * .45 + z * .6, z) - 1.0, 0)), WAX)
    rim = mat(cut(slab(lambda x, y: (np.hypot(x / 1.12, y / 1.42) - 1) * 1.12, 0, .55, .1), slab(lambda x, y: (np.hypot(x / .8, y / 1.1) - 1) * .8, -1, 3, 0)), BRASS)
    return union(g, rim, *[mat(ball((1.12 * math.sin(a) * 1.02, 1.42 * math.cos(a) * 1.02, .35), .26), BRASS) for a in np.radians([0, 60, 120, 180, 240, 300])])

@piece('cog-skull', 'Cog and skull', 'Honours')
def _(): return union(cog(1.75, 8, .62, .42, STEEL), mat(drum((0, 0, 0), (0, 0, .14), 1.3), LEATHER), small_skull(0, .05, .02, .74))

@piece('tilt-shield', 'Tilt shield', 'Honours')
def _():
    o = [(-1.2, 1.5), (-1.2, .1), (-.95, -.75), (0, -1.75), (.95, -.75), (1.2, .1), (1.2, 1.5), (0, 1.3)]; g = poly2(o)
    return union(mat(cut(slab(g, 0, .55, .08), slab(lambda x, y: g(x, y) + .34, .36, 3, .03)), BRASS), mat(slab(lambda x, y: g(x, y) + .25, 0, .36, .02, .12), WAX), move(mat(cross_pattee(.66, .74, .5), BONE), 0, .1))

@piece('dog-tags', 'Dog tags', 'Honours')
def _():
    tag = lambda t, dx, z: move(mat(cut(bump(box((0, -1.0, .15), (.55, .95, .15), .1), lambda x, y, zz: .06 * sum(groove(y + 1.0 + k, .15) for k in (-.05, .45)) * (np.abs(x) < .34)), drum((0, -.3, -1), (0, -.3, 2), .16)), STEEL), dx, .4, z, turn=t)
    beads = [mat(ball((.95 * math.sin(a), .98 + .85 * math.cos(a), .26), .2), STEEL) for a in np.linspace(0, 2 * math.pi, 14)[:-1]]
    return union(tag(-14, -.12, 0), tag(12, .12, .26), *beads)

@piece('banner', 'Honour banner', 'Honours')
def _():
    cloth = mat(bump(slab([(-1.1, 1.5), (-1.1, -1.3), (-.55, -1.9), (0, -1.35), (.55, -1.9), (1.1, -1.3), (1.1, 1.5)], 0, .3, .05), lambda x, y, z: .06 * np.sin(x * 4.2 + .6) * step(1.6, -1, y)), WAX)
    return union(cloth, mat(rod((-1.4, 1.55, .32), (1.4, 1.55, .32), .22), BRASS), mirror(mat(ball((1.45, 1.55, .32), .34), BRASS)), small_skull(0, .05, .12, .66, BONE))


# ---------------------------------------------------------------- trophies
def helmet():
    """A Space Marine helmet from the front."""
    dome = blend(.12, ball((0, .55, .15), (1.1, 1.1, 1.15)), box((0, .1, .2), (1.02, .8, .8), .4))
    face = blend(.1, box((0, -.55, .62), (.62, .6, .55), .22), mirror(rod((.55, -.45, .75), (.9, -.25, .4), .26, .3)))
    s = blend(.08, dome, face)
    s = cut(s, mirror(move(box((0, 0, 0), (.42, .17, .5), .1), .46, .16, 1.3, turn=16)), k=.05)
    s = cut(s, *[box((x, -.72, 1.25), (.1, .3, .18), .03) for x in (-.32, 0, .32)], k=.02)
    s = bump(s, lambda x, y, z: .05 * (1 - step(.14, .2, np.abs(x))) * step(.5, .6, y) - .05 * groove(y - .48 + .12 * np.abs(x) * 0, .06) * (np.abs(x) < .95))
    ears = mirror(union(mat(drum((.95, .0, .4), (1.28, .0, .4), .38), STEEL), mat(curve([(.8, -.5, .7), (.85, -.95, .6), (.45, -1.25, .65)], .2), LEATHER)))
    return union(mat(s, STEEL), mirror(mat(move(ball((0, 0, 0), (.36, .13, .2)), .46, .16, .95, turn=16), WAX)), ears, mat(box((0, -1.2, .62), (.42, .16, .42), .08), STEEL))

@piece('helmet', 'Marine helmet', 'Trophies')
def _(): return helmet()

@piece('helmet-laurel', 'Helmet and laurels', 'Trophies')
def _(): return union(leaves(1.9, 6, 22, 142), move(helmet(), 0, .1, 0, size=.95))

@piece('teeth', 'Tooth trophy', 'Trophies')
def _():
    f = lambda L: mat(bump(curve([(0, 0, .35), (.06, -L * .5, .42), (-.12, -L, .3)], .33, .14, 6), lambda x, y, z: 0 * x), BONE)
    t = [move(union(f(L), mat(drum((0, -.16, .36), (0, .2, .36), .38), BRASS)), x, y, turn=a) for x, y, L, a in ((-1.25, .35, 1.45, -18), (-.44, .02, 1.95, -6), (.44, .02, 1.95, 6), (1.25, .35, 1.45, 18))]
    return union(mat(curve([(-1.95, 1.0, .22), (-1.25, .52, .3), (-.44, .2, .32), (.44, .2, .32), (1.25, .52, .3), (1.95, 1.0, .22)], .19), LEATHER), *t)

@piece('claw', 'Beast claw', 'Trophies')
def _():
    c = mat(bump(curve([(-.5, 1.1, .5), (.35, .75, .6), (.65, -.3, .55), (.1, -1.5, .4)], .5, .15, 9), lambda x, y, z: .03 * np.sin(y * 7 + x * 4)), BONE)
    return union(c, mat(move(drum((0, -.3, .5), (0, .3, .5), .62), -.55, 1.12, 0, turn=112), BRASS), mat(ring((-1.38, 1.4, .4), .32, .17), BRASS))

@piece('feathers', 'Raven feathers', 'Trophies')
def _():
    def feather(L, w):
        def f(x, y, z):
            t = np.clip(-y / L, 0, 1); d = np.maximum(np.abs(x) - w * np.sin(np.clip(t * 1.05 + .06, 0, 1) * math.pi) ** .55, np.maximum(y, -y - L))
            h = .24 + .12 * (1 - np.abs(x) / w) + .045 * np.sin((y - np.abs(x) * 1.1) * 11) + .1 * groove(x, .14)
            return np.maximum(d * .7, (z - h) * .8), 0
        return mat(f, FUR)
    return union(move(feather(2.9, .5), -.25, 1.0, 0, turn=-20), move(feather(2.9, .5), .25, 1.0, .06, turn=20), move(feather(3.4, .54), 0, 1.0, .2), mat(rod((-.3, 1.05, .4), (.3, 1.05, .4), .24), LEATHER), mat(ring((0, 1.52, .3), .3, .16), BRASS), *[mat(ball((x, .72, .6), .21), WAX) for x in (-.24, .24)])

def fur(x, y, seed=0.0, f=4.6):
    """Tufts of hair running down the pelt."""
    a = np.sin(x * f + 1.4 * np.sin(y * 1.9 + seed) + .7 * np.sin(x * 2.3 + y * 3.1)); b = np.sin(y * 4.2 + 2.2 * np.sin(x * 3.7 + seed) + x * 1.7)
    return .5 * (1 - np.abs(a)) + .5 * (.5 + .5 * b) * (1 - np.abs(a)) ** .5

@piece('wolf-pelt', 'Wolf pelt', 'Trophies')
def _():
    hide = poly2([(-.9, 1.0), (-1.5, .7), (-2.35, .75), (-2.55, .2), (-1.8, -.05), (-1.65, -1.0), (-2.2, -1.9), (-1.7, -2.35), (-1.1, -1.7), (-.35, -2.2), (0, -3.0), (.35, -2.2), (1.1, -1.7), (1.7, -2.35), (2.2, -1.9), (1.65, -1.0), (1.8, -.05), (2.55, .2), (2.35, .75), (1.5, .7), (.9, 1.0)])
    def body(x, y, z):
        d = hide(x, y) + .12 * np.sin(x * 5 + 2 * np.sin(y * 2.5)) * np.sin(y * 4.5 + x * 2)
        h = .3 + .3 * step(0, .7, -d) + .2 * fur(x, y)
        return np.maximum(d * .8, (z - h) * .6), 0
    head = blend(.2, ball((0, 1.45, .6), (.85, .75, .62)), rod((0, 1.2, .8), (0, .35, .95), .42, .3), mirror(rod((.5, 1.95, .55), (.72, 2.55, .5), .28, .07)))
    head = blend(.06, head, mirror(rod((.14, 1.35, 1.2), (.6, 1.65, 1.0), .13, .1)))
    head = bump(head, lambda x, y, z: .05 * fur(x * 1.3, y * 1.2, 2, 5) * step(.4, .9, np.hypot(x, (y - .4) * .7)))
    eyes = mirror(mat(move(ball((0, 0, 0), (.16, .08, .14)), .36, 1.24, 1.1, turn=28), BRASS)); nose = mat(ball((0, .16, 1.05), (.2, .15, .2)), LEATHER)
    fangs = mirror(mat(rod((.2, .1, .85), (.24, -.3, .85), .15, .13), BONE)); paws = mirror(union(*[mat(rod((2.35, .62 - k * .36, .38), (2.72, .66 - k * .42, .3), .17, .14), BONE) for k in range(2)]))
    return union(mat(body, FUR), mat(head, FUR), eyes, nose, fangs, paws)

@piece('wolf-tail', 'Wolf tail', 'Trophies')
def _():
    def t(x, y, z):
        s = np.clip((1.3 - y) / 3.9, 0, 1); X = x - .22 * np.sin(s * 3.2); w = .2 + .62 * np.sin(np.clip(s * .92 + .06, 0, 1) * math.pi) ** .8
        q = np.abs(X) - w + .07 * np.sin(y * 5 + x * 3); h = .2 + .6 * np.sqrt(np.clip(1 - (X / (w + .05)) ** 2, 0, 1)) * w / .8 + .16 * fur(X * 1.3, y, 1, 5)
        return np.maximum(np.maximum(q, np.maximum(y - 1.3, -2.6 - y)) * .7, (z - h) * .6), 0
    return union(mat(t, FUR), mat(drum((0, 1.05, .35), (0, 1.5, .35), .36), BRASS), mat(ring((0, 1.8, .3), .3, .16), BRASS))

@piece('hand', 'Bionic hand', 'Trophies')
def _():
    seg = lambda a, b, r: mat(rod(a, b, r, r * .9), STEEL)
    out = [mat(box((0, -.6, .4), (.75, .72, .32), .16), STEEL), mat(drum((0, -1.75, .4), (0, -1.2, .4), .5), BRASS)]
    for x, L, t in ((-.56, .85, .1), (-.19, 1.05, .03), (.19, 1.0, -.03), (.56, .75, -.1)):
        y = .1
        for k in range(3):
            l = L * (.5, .36, .3)[k]; out += [seg((x - t * k * .8, y + .08, .42 + .1 * k), (x - t * (k + 1) * .8, y + l, .45 + .06 * k), .17), mat(ball((x - t * k * .8, y, .5 + .04 * k), .17), BRASS)]; y += l + .12
    out += [seg((.72, -.9, .45), (1.15, -.3, .5), .19), seg((1.2, -.15, .5), (1.25, .3, .5), .17), mat(ball((1.18, -.24, .52), .19), BRASS)]
    return union(*out)

@piece('buckle', 'Belt buckle', 'Kit')
def _(): return union(mat(cut(box((0, 0, .35), (1.05, .85, .35), .16), box((0, 0, 1.0), (.68, .5, .5), .06)), BRASS), small_skull(0, .06, .2, .42, STEEL))


# ---------------------------------------------------------------- pieces that run right across the pad
# name -> (label, shape, length of one repeat, whether the ends are bolted down)
RUNS = {}
def run(name, label, period, bolted=True):
    def add(fn): RUNS[name] = (label, fn, period, bolted); return fn
    return add
def link(x, m=STEEL): return move(mat(ring((0, 0, .36), .46, .21, stretch=.34), m), x)
def side_link(x, m=STEEL): return mat(rod((x - .62, 0, .5), (x + .62, 0, .5), .23), m)

@run('run-chain', 'Chain', 2.2)
def _(): return union(link(0), side_link(-1.1), side_link(1.1))

@run('run-skulls', 'Skull chain', 3.9)
def _(): return union(small_skull(0, .06, -.02, .62), side_link(-1.05), side_link(1.05), link(-1.95), link(1.95))

@run('run-bolts', 'Ammo belt', .98, False)
def _():
    belt = mat(lambda x, y, z: (np.maximum(np.maximum(np.abs(y + .3) - .3, -z), (z - (.44 + .5 * np.sqrt(np.clip(1 - (x / .49) ** 2, 0, 1)))) * .5), 0), LEATHER)
    return union(move(shell(2.3, .41, .46), 0, -1.15), belt)

@run('run-strap', 'Studded strap', 1.5, False)
def _():
    st = mat(bump(lambda x, y, z: (np.maximum(np.abs(y) - .58, z - .34), 0), lambda x, y, z: -.06 * groove(np.abs(y) - .34, .1)), LEATHER)
    return union(st, mat(ball((0, 0, .32), (.3, .3, .28)), BRASS))

@run('run-beads', 'Prayer beads', 3.3)
def _(): return union(small_skull(0, .06, 0, .5), *[mat(ball((x, 0, .34), .33), LEATHER) for x in (-1.65, -1.05, 1.05, 1.65)], mat(rod((-1.7, 0, .3), (1.7, 0, .3), .16), BRASS))

@run('run-teeth', 'Tooth string', 1.05)
def _(): return union(mat(rod((-1, .5, .3), (1, .5, .3), .2), LEATHER), mat(curve([(0, .35, .38), (.05, -.3, .45), (-.08, -.95, .32)], .33, .17, 6), BONE), mat(rod((-.22, .5, .4), (.22, .5, .4), .28), BRASS))

@run('run-hose', 'Ribbed hose', .62, False)
def _(): return mat(lambda x, y, z: ((_len(y, z - .34) - (.42 + .1 * np.cos(x * 2 * math.pi / .62))) * .8, 0), STEEL)

@run('run-garland', 'Laurel garland', .95)
def _():
    leaf = lambda x, s: move(bump(ball((0, .42, 0), (.27, .5, .22)), lambda a, b, c: -.06 * groove(a, .09)), x, 0, .28, turn=-90 + s * 38)
    return mat(union(rod((-1, 0, .22), (1, 0, .22), .18), *[leaf(x, s) for x in (-.95, 0, .95) for s in (-1, 1)]), BRASS)

@run('run-wire', 'Barbed wire', 1.9)
def _():
    k = 2 * math.pi / .95
    strands = [mat(lambda x, y, z, q=q: ((_len(y - .15 * np.sin(k * x + q), z - .32 - .12 * np.cos(k * x + q)) - .17) * .8, 0), STEEL) for q in (0, math.pi)]
    return union(*strands, *[mat(rod((dx, -s * .1, .45), (dx + s * .35, s * .72, .5), .19, .16), STEEL) for dx, s in ((-.12, 1), (.12, -1))], mat(rod((-.25, 0, .4), (.25, 0, .4), .32), STEEL))

ANCHOR = union(mat(drum((0, 0, 0), (0, 0, .62), .72, edge=.08), STEEL), mat(ball((0, 0, .6), (.44, .44, .3)), STEEL))
CORD = {'run-teeth': .5} # how far up its middle line a run hangs from
