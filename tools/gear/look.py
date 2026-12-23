"""Shaded picture of a cast piece, for checking sculpts and for the app's library."""
import numpy as np, cv2
COL = {1: (222, 208, 172), 2: (150, 158, 164), 3: (206, 158, 66), 4: (112, 70, 42), 5: (226, 208, 158), 6: (160, 26, 28), 7: (128, 122, 116)}
METAL = (2, 3)

def fill(H, hit):
    """Carry the rim's height outward so sampling at the edge never dips."""
    if hit.all(): return H
    _, lab = cv2.distanceTransformWithLabels((~hit).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    v = np.zeros(lab.max() + 1, H.dtype); v[lab[hit]] = H[hit]
    return np.where(hit, H, v[lab])

def shade(H, M, hit, px):
    """px = mm per pixel. Returns RGBA."""
    h = np.where(hit, H, 0).astype(np.float32); gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), .8), px)
    N = np.dstack([-gx, gy, np.ones_like(h)]); N /= np.linalg.norm(N, axis=2, keepdims=True)
    L = np.array([-.5, .62, .62]); L /= np.linalg.norm(L); F = np.array([.7, -.3, .5]); F /= np.linalg.norm(F)
    dif = np.clip(N @ L, 0, 1); fil = np.clip(N @ F, 0, 1)
    # how sunk each spot is next to its surroundings
    ao = np.ones_like(h)
    for s in (.06, .16, .4): ao *= 1 - np.clip((cv2.GaussianBlur(h, (0, 0), max(.6, s / px)) - h) * .55 / s ** .5, 0, .55)
    H2 = L + np.array([0, 0, 1]); H2 /= np.linalg.norm(H2); sp = np.clip(N @ H2, 0, 1)
    col = np.zeros((*h.shape, 3), np.float32); k = np.zeros_like(h)
    for m, c in COL.items(): col[M == m] = np.array(c) / 255.; k[M == m] = m in METAL
    lin = col ** 2.2
    out = lin * (.16 + 1.15 * dif + .22 * fil)[..., None] * ao[..., None] + ((sp ** 40) * (.1 + .75 * k) * ao)[..., None] * (lin * k[..., None] + (1 - k[..., None]) * .6 + .15)
    rgb = np.clip(out, 0, 1) ** (1 / 2.2)
    return (np.dstack([rgb, hit]) * 255).astype(np.uint8)
