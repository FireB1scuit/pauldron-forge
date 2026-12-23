"""Step 2: turns the drawings from render.mjs into print-safe, single-shape symbols.

    python tools/chapters/build.py <work folder>

These end up a few millimetres wide on a resin print, so every shape is checked at
SIZE mm: lines thinner than LINE are thickened, gaps thinner than GAP are widened,
and slots packed too tightly to print are filled in. Needs numpy, opencv, scikit-image.
"""
import hashlib, json, re, sys
from concurrent.futures import ProcessPoolExecutor
import cv2, numpy as np
from skimage.morphology import skeletonize

N, ART = 1024, 900
SIZE, LINE, GAP = 5.0, 0.21, 0.175
PX = ART / SIZE
R_LINE, R_GAP = LINE * PX / 2, GAP * PX / 2
WORK = sys.argv[1]
HI = 'w:human_imperium/'
ALIAS = {
    'skull': HI + 'skull-01', 'aquila': 'g:eagle-emblem', 'wings': HI + 'astartes_legion/blood-angels', 'fleur': HI + 'sisters-of-battle',
    'hawk': HI + 'astartes_chapters/raptors', 'dragon': HI + 'astartes_chapters/star-dragons', 'bull': HI + 'astartes_chapters/minotaurs',
    'panther': HI + 'astartes_chapters/astral-claws', 'scythes': HI + 'astartes_chapters/scythes-of-the-emperor', 'maltese': HI + 'astartes_chapters/black-templars',
    'fist': HI + 'astartes_legion/imperial-fists-2', 'wolf': HI + 'astartes_legion/space-wolves', 'ultra': HI + 'astartes_legion/ultramarines',
}
INDEX = json.load(open(WORK + '/index.json', encoding='utf8'))
disc = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * int(round(r)) + 1,) * 2)
inner = lambda m: cv2.distanceTransform(m.astype(np.uint8), cv2.DIST_L2, 5)


def drawing(key):
    """A source drawing as one shape, cropped to its outline, with a cut wherever two colours touch."""
    im = cv2.imread(f'{WORK}/{INDEX[ALIAS.get(key, key)]}', cv2.IMREAD_UNCHANGED).astype(np.float32)
    solid = im[..., 3] > 127
    c = im[..., :3]
    if key == 'wings': solid &= c.max(-1) < 60  # leave out the blood drop between them
    far = solid & (inner(solid) > 4)
    seam = np.zeros_like(solid)
    for ax in (0, 1):
        a, b = np.roll(c, 3, ax), np.roll(c, -3, ax)
        seam |= (np.abs(a - b).max(-1) > 60) & far
    if seam.any():  # keep each colour's own body, lose only the line between them
        solid &= ~cv2.dilate(seam.astype(np.uint8), disc(3)).astype(bool)
    ys, xs = np.where(solid)
    return solid[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(np.uint8)


def fill(m):
    out = m.copy(); cv2.drawContours(out, cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], -1, 1, -1)
    return out


def place(m, x=0, y=0, size=100, turn=0, mirror=False):
    if mirror: m = m[:, ::-1]
    k = ART * size / 100 / max(m.shape); a = np.radians(turn); c, s = np.cos(a) * k, np.sin(a) * k
    cx, cy = m.shape[1] / 2, m.shape[0] / 2
    T = np.float32([[c, -s, N / 2 + x / 100 * ART - c * cx + s * cy], [s, c, N / 2 - y / 100 * ART - s * cx - c * cy]])
    return cv2.warpAffine(m.copy() * 255, T, (N, N), flags=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR) > 127


def refit(m):
    ys, xs = np.where(m); return place(m[ys.min():ys.max() + 1, xs.min():xs.max() + 1].astype(np.uint8))


def compose(spec):
    out = np.zeros((N, N), bool)
    for part in spec.split(';'):
        w = part.split(); flags = [t for t in w[1:] if t in ('cut', 'f', 'fill')]; nums = [float(t) for t in w[1:] if t not in ('cut', 'f', 'fill')]
        m = place(fill(drawing(w[0])) if 'fill' in flags else drawing(w[0]), *nums, mirror='f' in flags)
        out = out & ~m if 'cut' in flags else (out & ~cv2.dilate(m.astype(np.uint8), disc(GAP * PX)).astype(bool)) | m
    return refit(out)


def widen(m, r):
    """Bring every part of m that is thinner than 2r up to that width. Pointed tips are left alone."""
    d = inner(m); sk = skeletonize(m) & (d < r) & (d > 0)
    n, lab, st, _ = cv2.connectedComponentsWithStats(sk.astype(np.uint8), connectivity=8)
    grow = np.zeros_like(m)
    for i in range(1, n):
        x, y, w, h, area = st[i]; on = lab[y:y + h, x:x + w] == i; low = d[y:y + h, x:x + w][on]
        # a tip narrows steadily to nothing; a real line keeps going at much the same width
        if area > 2.6 * r and np.percentile(low, 75) - np.percentile(low, 25) < 0.3 * r or area > 7 * r: grow[y:y + h, x:x + w] |= on
    return m | (cv2.distanceTransform((~grow).astype(np.uint8), cv2.DIST_L2, 5) < r) if grow.any() else m


def specks(m, r):
    """Drop loose bits too small to print."""
    n, lab, st, _ = cv2.connectedComponentsWithStats(m.astype(np.uint8), connectivity=8)
    keep = np.r_[False, st[1:, 4] > (2.4 * r) ** 2]
    return keep[lab]


def thin(m, r):
    return m & ~cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, disc(r)).astype(bool)


def printable(m):
    m = specks(m, R_LINE * 0.7)
    pad = cv2.copyMakeBorder(m.astype(np.uint8), 40, 40, 40, 40, cv2.BORDER_CONSTANT).astype(bool)
    cutout = pad & ~widen(~pad, R_GAP)
    # where widened gaps leave slivers, the slots were too close together: close them up instead
    lost = thin(cutout, R_LINE * 0.8) & ~thin(pad, R_LINE * 0.8)
    lost = specks(lost, R_LINE * 0.6)
    if lost.any():
        near = cv2.dilate(lost.astype(np.uint8), disc(R_LINE * 1.3)).astype(bool)
        filled = cv2.morphologyEx(pad.astype(np.uint8), cv2.MORPH_CLOSE, disc(R_GAP)).astype(bool)
        cutout = np.where(near, filled, cutout)
    out = widen(cutout, R_LINE)
    # last, close any hairline the thickening made, and round off jagged leftovers
    out = cv2.morphologyEx(out.astype(np.uint8), cv2.MORPH_CLOSE, disc(R_GAP * 0.62))
    out = cv2.morphologyEx(out, cv2.MORPH_OPEN, disc(R_LINE * 0.3)).astype(bool)
    out = ~specks(~out, R_GAP * 0.9) & True
    out = specks(out, R_LINE * 0.8)[40:-40, 40:-40]
    return cv2.GaussianBlur(refit(out).astype(np.float32), (0, 0), 2.2) > 0.5


def trace(m):
    cs, _ = cv2.findContours(cv2.resize(cv2.GaussianBlur(m.astype(np.uint8) * 255, (0, 0), 1.5), None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC).__gt__(127).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    d = ''
    for c in cs:
        q = np.round(cv2.approxPolyDP(c, 1.7, True)[:, 0] / 2).astype(int)
        if len(q) < 3: continue
        d += f'M{q[0][0]} {q[0][1]}l' + ' '.join(f'{a} {b}' for a, b in np.diff(q, axis=0)) + 'z'
    return d.replace(' -', '-')


def one(job):
    group, name, spec, key = job
    try:
        before = compose(spec); m = printable(before)
        both = (before & m).sum() / (before | m).sum()
        return dict(group=group, name=name, key=key, path=trace(m), kept=round(float(both), 2), thin=round(float(thin(m, R_LINE * 0.8).sum() / m.sum()), 3))
    except Exception as e: return dict(group=group, name=name, error=f'{type(e).__name__}: {e}')


def jobs():
    title = lambda f: ' '.join(w if w in ('of', 'the', 'and') and i else w[:1].upper() + w[1:] for i, w in enumerate(f.split('-')))
    fix = {'Angles Encarmine': 'Angels Encarmine', 'Angles Vermilion': 'Angels Vermillion', 'Emperor_s Spears': "Emperor's Spears", 'Emperors Children': "Emperor's Children", 'Son of Horus': 'Sons of Horus',
           'Tyrant_s Legion': "Tyrant's Legion", 'Third Covenent': 'Third Covenant', 'Devestator': 'Devastator', 'Avengers': 'Avengers'}
    # too intricate to print at this size, or the same shape again once it is one colour
    skip = set('''raven-guard-2 raven-guard-02 ashen-claws dark-brotherhood sons-of-malice tyrant_s-legion night-lords-4 night-lords-5 night-lords-preheresy-2 blood-angels-preheresy-1 blood-angels-preheresy-2
        blood-angels-preheresy-3 blood-angels-preheresy-4 dark-angels-preheresy dark-angels-preheresy-4 thousand-sons-2 emperors-children-4 alpha-legion-preheresy-2 adeptus-astartes skull-laurals
        imperial-aquila white-scars-preheresy-3 salamanders-preheresy-1 salamanders-preheresy-3 word-bearers-preheresy space-wolves-the-bloodied-hunter-2 space-wolves-the-thunderwolf centurion-honour
        iron-hands-preheresy-2 iron-hands-preheresy-4 blood-angels-3rd-company-ironhelms blood-angels-4th-company-knights-of-baal blood-angels-5th-company-daemonbanes blood-angels-10th-company-redeemers
        blood-angels-7th-company-unconquerables blood-angels-8th-company-bloodblades blood-angels-9th-company-sunderers death-guard-4 world-eaters-6 space-wolves-2 sons-of-medusa-2 iron-warriors-4 salamanders-preheresy-2 alpha-legion-preheresy-1 black-legion-5'''.split())
    same = {'blood-angels-2nd-company-the-blooded': '2nd to 5th and 10th Company', 'blood-angels-6th-company-eternals': '6th to 9th Company'}
    lines, group, mine = [], 'Recreated', set()
    for line in open('tools/chapters/recreated.txt', encoding='utf8'):
        if line[0] == '[': group = line.strip()[1:-1]
        elif '|' in line and line[0] != '#': n, t = line.split('|'); lines.append((group, n.strip(), t.strip())); mine.add((group, n.strip()))
    yield from lines
    seen = {}
    def nice(stem):
        stem = re.sub(r'-0?\d+$', '', stem); pre = 'preheresy' in stem; t = title(re.sub(r'-preheresy(-\d+)?', '', stem)); return fix.get(t, t), pre
    for k in sorted(INDEX):
        if not k.startswith('w:'): continue
        d, f = k[2:].rsplit('/', 1); n, pre = nice(f)
        if f in skip: continue
        if d == HI[2:] + 'astartes_chapters': g = 'Chapters'
        elif d == HI[2:] + 'astartes_legion': g = 'Before the Heresy' if pre else 'First Founding'
        elif d.startswith(HI[2:] + 'astartes_legion/'):
            g = {'blood_angels': 'Blood Angels companies', 'dark_angels': 'Dark Angels wings', 'imperial_fists': 'Imperial Fists companies', 'iron_hands': 'Iron Hands clans', 'space_wolves': 'Space Wolves great companies'}[d.rsplit('/', 1)[1]]
            n = re.sub(r'^(Blood Angels|Dark Angels|Imperial Fists|Iron Hands|Space Wolves) ', '', n); n = n[:1].upper() + n[1:]
        elif d == HI[2:] + 'adeptus_astartes': g = 'Roles'
        elif d == 'chaos/legions': g = 'Before the Heresy' if pre else 'Traitors and renegades'
        elif d == 'chaos' and f in ('ashen-claws', 'dark-brotherhood', 'extinction-angels', 'red-corsairs', 'sons-of-malice', 'the-fallen', 'third-covenent', 'tyrant_s-legion', 'chaos-star-01', 'heretic-astartes'): g = 'Traitors and renegades'
        elif d == HI[:-1][2:] and f in ('adeptus-astartes', 'legion-of-the-damned', 'imperial-aquila', 'palatine-aquila', 'raptor-imperialis', 'adeptus-mechanicus', 'inquisition-01', 'inquisition-02', 'skull-01', 'skull-laurals'): g = 'Chapters' if f == 'legion-of-the-damned' else 'Imperium'
        else: continue
        n = {'Skull Laurals': 'Skull and Laurels', 'Skull': 'Imperial Skull'}.get(n, n)
        if (g, n) in mine: continue
        n0 = n; seen[g, n] = seen.get((g, n), 0) + 1
        if g == 'Blood Angels companies' and f in same: n = same[f]
        yield g, (n if seen[g, n0] == 1 else f'{n} {seen[g, n0]}') + (' (Heresy)' if g == 'Before the Heresy' else ''), k


if __name__ == '__main__':
    # only redraw what changed since the last run
    code = open(__file__, encoding='utf8').read().split('def jobs')[0] + open('tools/chapters/render.mjs', encoding='utf8').read()
    todo = [(g, n, s, hashlib.sha1((code + s).encode()).hexdigest()) for g, n, s in jobs()]
    try: done = {o['key']: o for o in json.load(open(WORK + '/all.json', encoding='utf8')) if 'key' in o}
    except FileNotFoundError: done = {}
    with ProcessPoolExecutor(10) as ex: fresh = {o.get('key'): o for o in ex.map(one, [t for t in todo if t[3] not in done], chunksize=4) if 'error' not in o or print('ERROR', o)}
    out = [{**{**done, **fresh}[k], 'group': g, 'name': n} for g, n, _, k in todo if k in done or k in fresh]
    names = [o['name'] for o in out]
    assert len(set(names)) == len(names), {n for n in names if names.count(n) > 1}
    json.dump(out, open(WORK + '/all.json', 'w', encoding='utf8'), ensure_ascii=False)
    order = ['First Founding', 'Chapters', 'Recreated', 'Space Wolves great companies', 'Blood Angels companies', 'Imperial Fists companies', 'Iron Hands clans', 'Dark Angels wings', 'Roles', 'Imperium', 'Before the Heresy', 'Traitors and renegades']
    groups = {g: sorted(([o['name'], o['path']] for o in out if o['group'] == g), key=lambda p: [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', p[0])]) for g in order}
    groups = {'More chapters, redrawn from written descriptions' if g == 'Recreated' else g: v for g, v in groups.items()}
    print('thinnest:', sorted(((o['thin'], o['name']) for o in out), reverse=True)[:8])
    json.dump(groups, open('src/art/chapters.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print({g: len(v) for g, v in groups.items()}, sum(len(v) for v in groups.values()))
