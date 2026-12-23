import { useEffect, useRef } from 'react'
import { isCord, type Detail, type EdgeCut, type Pattern, type Profile } from '../design'
import { cordAt, cordPeriod, cov, detailAt, detailPeriod, edgeAt, lattice, patternAt, profileAt, stamp, STAMPED, STAMP_DETAILS } from '../geometry/patterns'

/** Lights a small height map so a button shows the real shape it makes. */
function Relief({ w, h, mm, f, k }: { w: number; h: number; mm: number; f: (x: number, y: number) => number; k: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!, W = w * 2, H = h * 2, g = c.getContext('2d')!, px = mm / W
    c.width = W; c.height = H
    const hs = new Float32Array((W + 2) * (H + 2))
    for (let y = 0; y < H + 2; y++) for (let x = 0; x < W + 2; x++) hs[y * (W + 2) + x] = f((x - W / 2) * px, (H / 2 - y) * px)
    const im = g.createImageData(W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y + 1) * (W + 2) + x + 1
      const dx = (hs[o + 1] - hs[o - 1]) / (2 * px), dy = (hs[o - (W + 2)] - hs[o + W + 2]) / (2 * px)
      const l = 1 / Math.hypot(dx, dy, 1), d = Math.max(0, (dx * 0.62 + dy * -0.72 + 0.6) * l)
      const v = 22 + 205 * d ** 1.3, i = (y * W + x) * 4
      im.data[i] = v; im.data[i + 1] = v * 1.02; im.data[i + 2] = v * 1.0; im.data[i + 3] = 255
    }
    g.putImageData(im, 0, 0)
    // eslint-disable-next-line
  }, [k])
  return <canvas ref={ref} style={{ width: '100%', aspectRatio: `${w} / ${h}` }} aria-hidden />
}

const star = (x: number, y: number, r: number) => {
  const a = Math.abs((((Math.atan2(x, y) / (Math.PI * 2)) * 5 + 10.5) % 1) - 0.5) * 2
  return cov(r * (1 - 0.56 * a) - Math.hypot(x, y), 0.1)
}

export function PatternThumb({ kind }: { kind: Pattern }) {
  const layout = ['halved', 'quartered', 'pale', 'bend', 'saltire', 'chevron'].includes(kind)
  const pts = STAMPED.has(kind) ? lattice(1.5, 5, 5).map(([a, b]) => [a, b - 3.03]) : []
  return <Relief w={64} h={52} mm={5.2} k={kind} f={(x, y) => {
    if (kind === 'smooth') return 0
    if (STAMPED.has(kind)) {
      let m = 0
      const r = kind === 'rivets' ? 0.3 : 0.46
      for (const [a, b] of pts) m = Math.max(m, kind === 'icon' ? star(x - a, y - b, 0.62) : stamp(kind, x - a, y - b, r, 0.08))
      return m * 0.42
    }
    return patternAt(kind, x, layout ? y : y + 6.1, 1.4, 0.09, 3) * 0.26
  }} />
}

export function TrimThumb({ profile = 'flat', edge = 'straight', detail = 'none', height = 0.32 }: { profile?: Profile; edge?: EdgeCut; detail?: Detail; height?: number }) {
  const w = 1.5
  return <Relief w={72} h={40} mm={5.4} k={`${profile}${edge}${detail}`} f={(x, y) => {
    const t = y + 1.15 // distance up from the pad's edge
    if (t < 0) return -0.5
    const lim = w + (edge === 'straight' ? 0 : 0.55 * edgeAt(edge, x, 1.1))
    const c = cov(lim - t, 0.09)
    let v = profile === 'none' ? 0 : isCord(profile) ? 0.5 * cordAt(profile, x, t - w / 2, w, cordPeriod(profile, w)) : height * profileAt(profile, t / lim, w, 0.09) * c
    if (STAMP_DETAILS.has(detail)) {
      const s = Math.round(x / 1.5) * 1.5, d = detail === 'icon' ? 'rivets' : detail
      v += 0.34 * (detail === 'icon' ? star(x - s, t - w / 2, 0.6) : stamp(d, x - s, t - w / 2, 0.44, 0.08))
    } else if (detail !== 'none') v += 0.26 * detailAt(detail, x, t - w / 2, w, 1 * (detailPeriod(detail, 1) > 1.8 ? 0.85 : 1), 0.08) * c
    return v
  }} />
}
