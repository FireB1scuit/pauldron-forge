"""python sheet.py out.png [names…]: contact sheet of sculpts, quick to check."""
import sys, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
import pieces
from sdf import cast, printable
from look import shade
N = int(__import__("os").environ.get("N", 260))
def one(name):
    f = pieces.PIECES[name][2](); H, M, hit = cast(f, 6, 90); ys, xs = np.nonzero(hit)
    px = 12 / 90; r = max(np.abs((xs + .5) * px - 6).max(), np.abs((ys + .5) * px - 6).max()) + .2
    H, M, hit = cast(f, r, N); raw = H.sum(); G, on = printable(H, hit, 2 * r / N); lost = np.abs(G - H).sum() / raw * 100; thin = (hit & (H - G > .1)).sum() / hit.sum() * 100; H, hit = G, on
    from look import fill
    M = fill(M, M > 0); im = shade(H, M, hit, 2 * r / N); a = im[..., 3:] / 255
    im = (im[..., 2::-1] * a + np.array([70, 62, 58]) * (1 - a)).astype(np.uint8)
    cv2.putText(im, f'{name} {(xs.max() - xs.min()) * px:.1f}x{(ys.max() - ys.min()) * px:.1f}x{H.max():.1f} {thin:.1f}%', (4, N - 6), 0, .4, (255, 255, 255), 1); return im
if __name__ == '__main__':
    names = sys.argv[2:] or list(pieces.PIECES)
    with ProcessPoolExecutor(6) as ex: ims = list(ex.map(one, names))
    c = min(7, max(1, len(ims)))
    while len(ims) % c: ims.append(np.zeros_like(ims[0]))
    cv2.imwrite(sys.argv[1], np.vstack([np.hstack(ims[k:k + c]) for k in range(0, len(ims), c)]))
