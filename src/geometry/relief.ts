// Turns flat artwork into sculpted relief using its distance-to-edge field.
import type { Relief } from '../design'
import { cov } from './patterns'

export const MASK_N = 512
/** Artwork fills this many pixels of the mask; the rest is breathing space. */
export const ART_PX = 400

export interface Mask { alpha: Uint8Array; lum?: Uint8Array; height?: Float32Array; mat?: Uint8Array }
export interface ArtField {
  dist: Float32Array // signed distance to the artwork's edge in pixels, + inside
  lum?: Float32Array // 0..1 sculpted depth, for greyscale images and accessories
  mat?: Uint8Array // what each spot of an accessory is made of
  thickest: number // deepest point inside, px
  halfW: number; halfH: number // extents of the artwork, px
}

const INF = 1e20
/** Exact 1D squared distance transform (Felzenszwalb & Huttenlocher). */
function edt(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, off: number, step: number, n: number) {
  let k = 0
  v[0] = 0; z[0] = -INF; z[1] = INF
  for (let q = 0; q < n; q++) d[q] = f[off + q * step]
  for (let q = 1; q < n; q++) {
    let s: number
    do { const r = v[k]; s = (d[q] - d[r] + q * q - r * r) / (q - r) / 2 } while (s <= z[k] && --k > -1)
    k++; v[k] = q; z[k] = s; z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k]; f[off + q * step] = d[r] + (q - r) * (q - r) }
}

export function makeField(m: Mask): ArtField {
  const n = MASK_N, N = n * n
  const outer = new Float64Array(N), inner = new Float64Array(N)
  let x0 = n, x1 = 0, y0 = n, y1 = 0
  for (let i = 0; i < N; i++) {
    const a = m.alpha[i] / 255
    if (a > 0.5) { const x = i % n, y = (i / n) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    outer[i] = a >= 1 ? 0 : a <= 0 ? INF : Math.max(0, 0.5 - a) ** 2
    inner[i] = a >= 1 ? INF : a <= 0 ? 0 : Math.max(0, a - 0.5) ** 2
  }
  const d = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n)
  for (const g of [outer, inner]) {
    for (let x = 0; x < n; x++) edt(g, d, v, z, x, n, n)
    for (let y = 0; y < n; y++) edt(g, d, v, z, y * n, 1, n)
  }
  const dist = new Float32Array(N)
  let thickest = 0
  for (let i = 0; i < N; i++) {
    dist[i] = Math.max(-600, Math.sqrt(inner[i]) - Math.sqrt(outer[i]))
    if (dist[i] > thickest) thickest = dist[i]
  }
  const lum = m.height ?? (m.lum && Float32Array.from(m.lum, (x) => x / 255))
  return { dist, lum, mat: m.mat, thickest, halfW: Math.max(1, (x1 - x0) / 2), halfH: Math.max(1, (y1 - y0) / 2) }
}

export function sample(f: Float32Array, x: number, y: number): number {
  const n = MASK_N
  const cx = x < 0 ? 0 : x > n - 1.001 ? n - 1.001 : x, cy = y < 0 ? 0 : y > n - 1.001 ? n - 1.001 : y
  const i = cx | 0, j = cy | 0, u = cx - i, v = cy - j, o = j * n + i
  const r = (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + n] * (1 - u) + f[o + n + 1] * u) * v
  return r - Math.hypot(x - cx, y - cy) // carry on falling away outside the picture
}

/** Relief height 0..1 from the distance to the artwork's edge (all mm). */
export function reliefAt(kind: Relief, d: number, soft: number, thickest: number, e: number): number {
  const edge = cov(d, e)
  if (edge === 0) return 0
  const reach = Math.max(e, soft * thickest), x = Math.min(1, Math.max(0, d) / reach)
  switch (kind) {
    case 'bevel': return edge * (0.3 + 0.7 * x)
    case 'round': return edge * (0.15 + 0.85 * Math.sqrt(1 - (1 - x) ** 2))
    case 'chisel': return edge * (0.08 + 0.92 * Math.min(1, Math.max(0, d) / Math.max(e, thickest * (0.35 + soft * 0.65))))
    case 'outline': return edge * (1 - cov(d - Math.max(0.12, reach * 0.6), e))
    default: return edge
  }
}
