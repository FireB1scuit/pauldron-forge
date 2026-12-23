// The measured pad domes, and the maths for working on their curved surface.
// Axes, as worn: X = front(+)/back(-) on a left pad, Y = outward, Z = up.
// The gluing face is Y = 0 and the bottom edge Z = 0.
import type { Design, PadType } from '../design'

export type V3 = [number, number, number]

interface Dome {
  a: number; d: number; h: number // half-width, depth, height
  p: number; q: number // width profile
  r: number; s: number // depth profile
  n0: number; n1: number // roundness of a horizontal slice, bottom to top
  flat: number
}

export interface PadSpec {
  key: string
  dome: Dome
  wall: number
  tab?: { top: number; bottom: number; drop: number }
  step?: { depth: number; height: number }
  sideCut: boolean
  slots: Slots
  /** Wide notch across the inside of the bottom edge. */
  sill?: { half: number; out: number; height: number }
}

/** Shallow slots in the pad's back edge, as measured: distances along the rim from its top, and in from its outside. */
export interface Slots {
  spans: [number, number][] // one side; the first runs across the middle
  from: number; to: number; depth: number
  round: boolean
  end: number // solid length left at the rim's ends
  ledge: boolean // also on the ledge of the clearance step
}

const POWER: Dome = { a: 4.35, d: 5.1, h: 8.05, p: 2.33, q: 2.034, r: 3.292, s: 2.927, n0: 2.307, n1: -0.317, flat: 0.096 }
const SQUARE: Slots = { spans: [[-1.33, 1.33], [1.9, 4.3], [4.83, 7.1], [7.6, 12]], from: 0.29, to: 0.89, depth: 0.25, round: false, end: 0.49, ledge: false }
const SILL = { half: 1.38, out: 4.47, height: 0.25 }
const CAPSULE: Slots = { spans: [[-1.23, 1.23], [1.68, 4.1], [4.55, 7.72], [8.11, 12]], from: 0.37, to: 0.8, depth: 0.4, round: true, end: 0.8, ledge: false }
const SPECS: Record<PadType | 'terminatorLarge', PadSpec> = {
  tacticus: { key: 'tacticus', dome: POWER, wall: 1.1, sideCut: false, slots: SQUARE, sill: SILL },
  phobos: { key: 'phobos', dome: POWER, wall: 1.1, sideCut: true, slots: SQUARE, sill: SILL },
  gravis: {
    key: 'gravis', wall: 0.7, sideCut: false,
    dome: { a: 4.87, d: 5.18, h: 7.7, p: 2.308, q: 2.11, r: 4.083, s: 2.725, n0: 2.516, n1: -0.116, flat: 0.618 },
    tab: { top: 1.95, bottom: 1.55, drop: 1.5 }, step: { depth: 1, height: 4.45 },
    slots: { spans: [[-0.97, 0.97], [1.3, 3.24], [3.58, 5.46], [5.88, 7.72], [8.12, 12]], from: 0.2, to: 0.5, depth: 0.2, round: true, end: 0.3, ledge: true },
  },
  terminator: {
    key: 'terminator', wall: 1.1, sideCut: false,
    dome: { a: 5.05, d: 5.68, h: 8.4, p: 2.198, q: 1.98, r: 3.877, s: 2.32, n0: 2.196, n1: -0.565, flat: 1.435 },
    tab: { top: 2, bottom: 1.5, drop: 1.7 }, step: { depth: 1.25, height: 4.75 },
    // the plain kit part has none; these follow the larger one's
    slots: { ...CAPSULE, spans: [[-1.15, 1.15], [1.57, 3.83], [4.25, 7.2], [7.57, 12]], from: 0.34, to: 0.76 },
  },
  terminatorLarge: {
    key: 'terminatorLarge', wall: 1.2, sideCut: false,
    dome: { a: 5.71, d: 5.99, h: 8.99, p: 2.185, q: 2.175, r: 2.715, s: 2.583, n0: 2.037, n1: -0.06, flat: 0.157 },
    tab: { top: 1.85, bottom: 1.45, drop: 1.3 }, step: { depth: 1.2, height: 3.2 }, slots: CAPSULE,
  },
}

export const specFor = (d: Pick<Design, 'pad' | 'large'>): PadSpec =>
  SPECS[d.pad === 'terminator' && d.large ? 'terminatorLarge' : d.pad]

/** Phobos cut-out as (outward, up) points, smoothed into a dense polyline. */
const CUT_POINTS: [number, number][] = [[0, 3.2], [0.55, 3.11], [1.1, 2.81], [1.5, 2.35], [1.7, 1.75], [1.85, 0.9], [1.9, 0]]
export const CUT_CURVE: [number, number][] = (() => {
  const out: [number, number][] = []
  const at = (i: number) => CUT_POINTS[Math.max(0, Math.min(CUT_POINTS.length - 1, i))]
  for (let i = 0; i < CUT_POINTS.length - 1; i++)
    for (let k = 0; k < 8; k++) {
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      out.push([0, 1].map((j) => cubic(a[j], b[j], c[j], d[j], k / 8)) as [number, number])
    }
  out.push(CUT_POINTS[CUT_POINTS.length - 1])
  return out
})()

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** Rays to the surface start here, below and behind the pad. */
export const HINGE: V3 = [0, -1.5, -3.6]
const TH0 = (13 * Math.PI) / 180, TH1 = Math.PI - TH0
const PH0 = 0, PH1 = (96 * Math.PI) / 180

/** A point on the surface with its outward normal and "right"/"up" as seen from outside. */
export interface Frame { p: V3; n: V3; right: V3; up: V3 }

export interface Grid {
  nu: number; nv: number
  pos: Float32Array; nrm: Float32Array
  s: Float32Array // distance round the pad from the centre line, + = right as seen from outside
  t: Float32Array // distance up the pad from the bottom edge
}

const BASE_N = 161

export class PadSurface {
  readonly spec: PadSpec
  private base: Float64Array // coarse exact points, interpolated smoothly
  private grids = new Map<string, Grid>()
  private sTable: Float32Array
  private tTable: Float32Array
  private static NZ = 120
  private static NA = 64
  /** Middle of the panel: symbols are positioned relative to this. */
  readonly centre: Frame

  constructor(spec: PadSpec) {
    this.spec = spec
    const n = BASE_N
    this.base = new Float64Array(n * n * 3)
    for (let j = 0; j < n; j++) {
      const ph = PH0 + ((PH1 - PH0) * j) / (n - 1)
      for (let i = 0; i < n; i++) {
        const th = TH0 + ((TH1 - TH0) * i) / (n - 1)
        const dir: V3 = [Math.cos(th), Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph)]
        const r = this.radius(dir)
        const o = (j * n + i) * 3
        for (let k = 0; k < 3; k++) this.base[o + k] = HINGE[k] + r * dir[k]
      }
    }
    ;[this.sTable, this.tTable] = this.arcTables()
    this.centre = this.frameAt([0, spec.dome.d, spec.dome.h * 0.46])
  }

  private slice(z: number) {
    const { a, d, h, p, q, r, s, n0, n1, flat } = this.spec.dome
    const u = clamp(z / h, 0, 1 - 1e-9)
    const e = Math.pow(1 - Math.pow(u, r), 1 / s)
    return { w: a * Math.pow(1 - Math.pow(u, p), 1 / q), d: d * e, y0: flat * e, n: n0 + n1 * u }
  }

  private inside(x: number, y: number, z: number) {
    if (z >= this.spec.dome.h) return false
    const c = this.slice(z)
    const f = Math.abs(x) / c.w
    if (f >= 1) return false
    return y < c.y0 + (c.d - c.y0) * Math.pow(1 - Math.pow(f, c.n), 1 / c.n)
  }

  /** Distance from the hinge to the surface in a unit direction. */
  radius(dir: V3) {
    let lo = 0, hi = 30
    for (let i = 0; i < 42; i++) {
      const m = (lo + hi) / 2
      if (this.inside(HINGE[0] + m * dir[0], HINGE[1] + m * dir[1], HINGE[2] + m * dir[2])) lo = m
      else hi = m
    }
    return lo
  }

  /** Half-width of the surface at a given outward depth and height, or -1 if it isn't there. */
  xAt(y: number, z: number) {
    if (z >= this.spec.dome.h) return -1
    const c = this.slice(z)
    if (y <= c.y0) return c.w
    const g = (y - c.y0) / (c.d - c.y0)
    return g >= 1 ? -1 : c.w * Math.pow(1 - Math.pow(g, c.n), 1 / c.n)
  }

  /** Top of the surface on the centre line at a given outward depth. */
  topAt(y: number) {
    let lo = 0, hi = this.spec.dome.h
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (this.slice(m).d > y) lo = m
      else hi = m
    }
    return lo
  }

  /** Position and derivatives at fractional grid coordinates (0..1). */
  private evalUV(u: number, v: number, out: number[]) {
    const n = BASE_N
    const x = clamp(u, 0, 1) * (n - 1), y = clamp(v, 0, 1) * (n - 1)
    const i = Math.min(n - 2, Math.floor(x)), j = Math.min(n - 2, Math.floor(y))
    const wu = weights(x - i), wv = weights(y - j)
    out.fill(0)
    for (let b = 0; b < 4; b++) {
      const jj = clamp(j + b - 1, 0, n - 1)
      for (let a = 0; a < 4; a++) {
        const o = (jj * n + clamp(i + a - 1, 0, n - 1)) * 3
        const w = wu[a] * wv[b], wx = wu[a + 4] * wv[b], wy = wu[a] * wv[b + 4]
        for (let k = 0; k < 3; k++) {
          const c = this.base[o + k]
          out[k] += w * c; out[3 + k] += wx * c; out[6 + k] += wy * c
        }
      }
    }
  }

  private uvOf(p: V3): [number, number] {
    const d = unit(sub(p, HINGE))
    return [(Math.acos(clamp(d[0], -1, 1)) - TH0) / (TH1 - TH0), (Math.atan2(d[2], d[1]) - PH0) / (PH1 - PH0)]
  }

  /** The surface point on the ray through p. */
  frameAt(p: V3): Frame {
    const [u, v] = this.uvOf(p)
    const e = new Array(9).fill(0)
    this.evalUV(u, v, e)
    const du: V3 = [e[3], e[4], e[5]], dv: V3 = [e[6], e[7], e[8]]
    const n = unit(cross(du, dv))
    if (dot(n, sub([e[0], e[1], e[2]], HINGE)) < 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2] }
    const k = dot(dv, n)
    const up = unit([dv[0] - k * n[0], dv[1] - k * n[1], dv[2] - k * n[2]])
    return { p: [e[0], e[1], e[2]], n, up, right: cross(up, n) }
  }

  /** Walk (right, up) millimetres along the surface from a frame. */
  walk(from: Frame, right: number, up: number): Frame {
    let q: V3 = [0, 1, 2].map((k) => from.p[k] + from.right[k] * right + from.up[k] * up) as V3
    let f = this.frameAt(q)
    for (let i = 0; i < 8; i++) {
      const [a, b] = localCoords(from, f.p, f.n)
      const ea = right - a, eb = up - b
      if (Math.hypot(ea, eb) < 1e-4) break
      q = [0, 1, 2].map((k) => f.p[k] + f.right[k] * ea + f.up[k] * eb) as V3
      f = this.frameAt(q)
    }
    return f
  }

  private arcTables(): [Float32Array, Float32Array] {
    const NZ = PadSurface.NZ, NA = PadSurface.NA
    const s = new Float32Array((NZ + 1) * (NA + 1)), t = new Float32Array(NZ + 1)
    const h = this.spec.dome.h
    let prev: V3 | null = null
    for (let i = 0; i <= NZ; i++) {
      const z = h * zNode(i / NZ)
      const c = this.slice(Math.min(z, h * 0.99999))
      let px = 0, py = c.d, len = 0
      for (let k = 1; k <= NA; k++) {
        const f = Math.sin((k / NA) * (Math.PI / 2))
        const x = c.w * f, y = c.y0 + (c.d - c.y0) * Math.pow(Math.max(0, 1 - Math.pow(f, c.n)), 1 / c.n)
        len += Math.hypot(x - px, y - py)
        s[i * (NA + 1) + k] = len
        px = x; py = y
      }
      const mid: V3 = [c.w * 0.4, c.y0 + (c.d - c.y0) * Math.pow(1 - Math.pow(0.4, c.n), 1 / c.n), z]
      if (prev) t[i] = t[i - 1] + Math.hypot(...sub(mid, prev))
      prev = mid
    }
    return [s, t]
  }

  /** Unrolled coordinates of a surface point: distance round the pad, distance up it. */
  unroll(x: number, z: number): [number, number] {
    const NZ = PadSurface.NZ, NA = PadSurface.NA
    if (z < 0) { const [s] = this.unroll(x, 0); return [s, z] }
    const h = this.spec.dome.h, zz = Math.min(z, h * 0.99999)
    const fi = clamp(zNodeInv(zz / h) * NZ, 0, NZ - 1e-6), i = Math.floor(fi), g = fi - i
    const k = (Math.asin(clamp(Math.abs(x) / this.slice(zz).w, 0, 1)) / (Math.PI / 2)) * NA
    const kk = Math.min(NA - 1, Math.floor(k)), m = k - kk
    const at = (a: number) => this.sTable[a * (NA + 1) + kk] * (1 - m) + this.sTable[a * (NA + 1) + kk + 1] * m
    const s = at(i) * (1 - g) + at(i + 1) * g
    return [x > 0 ? -s : s, this.tTable[i] * (1 - g) + this.tTable[i + 1] * g]
  }

  grid(nu: number, nv: number): Grid {
    const key = `${nu}x${nv}`
    let g = this.grids.get(key)
    if (g) return g
    const N = nu * nv
    g = { nu, nv, pos: new Float32Array(N * 3), nrm: new Float32Array(N * 3), s: new Float32Array(N), t: new Float32Array(N) }
    const e = new Array(9).fill(0)
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        this.evalUV(i / (nu - 1), j / (nv - 1), e)
        const n = unit(cross([e[3], e[4], e[5]], [e[6], e[7], e[8]]))
        const flip = n[0] * e[0] + n[1] * (e[1] - HINGE[1]) + n[2] * (e[2] - HINGE[2]) < 0 ? -1 : 1
        const o = j * nu + i
        for (let k = 0; k < 3; k++) { g.pos[o * 3 + k] = e[k]; g.nrm[o * 3 + k] = n[k] * flip }
        const [s, t] = this.unroll(e[0], e[2])
        g.s[o] = s; g.t[o] = t
      }
    if (this.grids.size > 3) this.grids.delete(this.grids.keys().next().value!)
    this.grids.set(key, g)
    return g
  }

  /** Grid index nearest to a surface point. */
  nearest(g: Grid, p: V3): [number, number] {
    const [u, v] = this.uvOf(p)
    return [clamp(Math.round(u * (g.nu - 1)), 0, g.nu - 1), clamp(Math.round(v * (g.nv - 1)), 0, g.nv - 1)]
  }

  /** First hit of a ray with the pad's outer surface, or null. */
  raycast(o: V3, d: V3): V3 | null {
    let prev = 0
    const on = (t: number) => {
      const y = o[1] + t * d[1], z = o[2] + t * d[2]
      return y >= 0 && z >= -0.02 && this.inside(o[0] + t * d[0], y, z)
    }
    for (let t = 0; t < 400; t += 0.12) {
      if (on(t)) {
        let lo = prev, hi = t
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (on(m)) hi = m; else lo = m }
        const p: V3 = [o[0] + hi * d[0], o[1] + hi * d[1], o[2] + hi * d[2]]
        return p[1] < 0.01 ? null : p
      }
      prev = t
    }
    return null
  }
}

// height nodes bunch up near the top, where the dome rolls over quickly
const zNode = (u: number) => 1 - (1 - u) * (1 - u)
const zNodeInv = (z: number) => 1 - Math.sqrt(Math.max(0, 1 - z))

const W = new Float64Array(8)
function weights(t: number) {
  const t2 = t * t, t3 = t2 * t
  W[0] = 0.5 * (-t3 + 2 * t2 - t); W[1] = 0.5 * (3 * t3 - 5 * t2 + 2)
  W[2] = 0.5 * (-3 * t3 + 4 * t2 + t); W[3] = 0.5 * (t3 - t2)
  W[4] = 0.5 * (-3 * t2 + 4 * t - 1); W[5] = 0.5 * (9 * t2 - 10 * t)
  W[6] = 0.5 * (-9 * t2 + 8 * t + 1); W[7] = 0.5 * (3 * t2 - 2 * t)
  return Float64Array.from(W)
}

/**
 * Where surface point p (with normal n) lies relative to a frame, as distances
 * along the surface to the right and up. Straight-line distance is stretched to
 * arc length using how far the surface has turned, so artwork wraps without skewing.
 */
export function localCoords(f: Frame, p: ArrayLike<number>, n: ArrayLike<number>, po = 0): [number, number] {
  const dx = p[po] - f.p[0], dy = p[po + 1] - f.p[1], dz = p[po + 2] - f.p[2]
  const a = dx * f.right[0] + dy * f.right[1] + dz * f.right[2]
  const b = dx * f.up[0] + dy * f.up[1] + dz * f.up[2]
  const flat = Math.hypot(a, b)
  if (flat < 1e-7) return [0, 0]
  const c = n[po] * f.n[0] + n[po + 1] * f.n[1] + n[po + 2] * f.n[2]
  const half = Math.acos(c > 1 ? 1 : c < -1 ? -1 : c) / 2
  const arc = Math.hypot(dx, dy, dz) * (half < 1e-3 ? 1 : half / Math.sin(half))
  return [(a * arc) / flat, (b * arc) / flat]
}

const cache = new Map<string, PadSurface>()
export function surfaceFor(d: Pick<Design, 'pad' | 'large'>): PadSurface {
  const spec = specFor(d)
  // phobos and tacticus share a dome but not their cut-outs
  let s = cache.get(spec.key)
  if (!s) cache.set(spec.key, (s = new PadSurface(spec)))
  return s
}

/** How far up from the surface's reference point the middle of the open panel is, midway between the two trims. */
export function middleOf(d: Design): number {
  const surf = surfaceFor(d), { upper: U, lower: L } = d
  const bottom = (L.profile !== 'none' ? L.width : 0) + (L.plate ? L.plateRise : 0)
  const rim = surf.topAt(U.profile !== 'none' ? (surf.spec.step?.depth ?? 0) + U.width + (U.block ? 1 : 0) : 0)
  const z = (bottom + rim) / 2
  let lo = -4, hi = 5
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (surf.walk(surf.centre, 0, m).p[2] < z) lo = m; else hi = m }
  return Math.round(lo * 100) / 100
}
