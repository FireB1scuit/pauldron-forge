// Builds a finished pad. All decoration is a height above the measured dome, so
// nothing can float or drift; the hollow, gluing face and cut-outs are then
// taken from the plain measured shape, so the fit never changes.
import type { ManifoldToplevel, Manifold } from 'manifold-3d'
import { artKey, isChain, isGear, joins, type Art, type Design, type SymbolLayer, type Trim } from '../design'
import {
  CUT_CURVE, HINGE, clamp, localCoords, surfaceFor,
  type Frame, type Grid, type PadSurface, type V3,
} from './surface'
import {
  LAYOUTS, STAMPED, STAMP_DETAILS, chainAt, chainPeriod, cov, detailAt, detailPeriod, edgeAt, fitRuns, hash, lattice, patternAt, pieceAt, pieceOf, profileAt, reachOf, stamp,
  type Run,
} from './patterns'
import { GEAR_MIN, gearInfo } from '../art/gear'
import { buildGear, type Ground } from './worn'
import { ART_PX, MASK_N, reliefAt, sample, type ArtField } from './relief'

export type Quality = 'draft' | 'fine' | 'print'
const GRID: Record<Quality, [number, number]> = { draft: [270, 170], fine: [680, 440], print: [900, 580] }

/** Thinnest wall any carving may leave behind. */
export const MIN_WALL = 0.4

export type Fields = (a: Art) => ArtField | undefined

export interface BuiltPad {
  vertices: Float32Array // x y z, normal xyz, weights (trim, symbol, detail)
  triangles: Uint32Array
  mergeFrom: Uint32Array
  mergeTo: Uint32Array
  volume: number
  size: V3
  /** Its lowest corner. */
  low: V3
  warnings: string[]
}

export const STRIDE = 9
const FREE = new Set<string>(['circuit', 'cracks', 'hammered', 'hex', 'quilt', 'chainmail', 'weave', 'hazard', 'checker'])

// ------------------------------------------------------------------ trim paths

interface Path { pts: V3[]; len: Float64Array; total: number }

function makePath(pts: V3[]): Path {
  const len = new Float64Array(pts.length)
  for (let i = 1; i < pts.length; i++)
    len[i] = len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])
  return { pts, len, total: len[pts.length - 1] }
}
function along(p: Path, s: number): V3 {
  s = clamp(s, 0, p.total)
  let lo = 0, hi = p.pts.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.len[m] <= s) lo = m; else hi = m }
  const g = (s - p.len[lo]) / (p.len[hi] - p.len[lo] || 1), a = p.pts[lo], b = p.pts[hi]
  return [a[0] + g * (b[0] - a[0]), a[1] + g * (b[1] - a[1]), a[2] + g * (b[2] - a[2])]
}
/** Distance along the path of the point nearest to (x, y, z). */
function project(p: Path, x: number, y: number, z: number): number {
  const n = p.pts.length, step = 10
  const d2 = (i: number) => (p.pts[i][0] - x) ** 2 + (p.pts[i][1] - y) ** 2 + (p.pts[i][2] - z) ** 2
  let bi = 0, bd = Infinity
  for (let i = 0; i < n; i += step) { const d = d2(i); if (d < bd) { bd = d; bi = i } }
  for (let i = Math.max(0, bi - step), e = Math.min(n - 1, bi + step); i <= e; i++) { const d = d2(i); if (d < bd) { bd = d; bi = i } }
  const a = p.pts[Math.max(0, bi - 1)], b = p.pts[Math.min(n - 1, bi + 1)]
  const la = p.len[Math.max(0, bi - 1)], lb = p.len[Math.min(n - 1, bi + 1)]
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
  const k = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1)
  return la + k * (lb - la)
}

/** Distance from the Phobos cut-out's edge; positive on the pad. */
function cutDistance(y: number, z: number): number {
  let best = Infinity, sign = 1
  for (let i = 1; i < CUT_CURVE.length; i++) {
    const a = CUT_CURVE[i - 1], b = CUT_CURVE[i]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const k = clamp(((y - a[0]) * dx + (z - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
    const ex = y - a[0] - k * dx, ey = z - a[1] - k * dy, d = ex * ex + ey * ey
    if (d < best) { best = d; sign = dx * ey - dy * ex >= 0 ? 1 : -1 }
  }
  return sign * Math.sqrt(best)
}

/** Distance to the nearest real edge of the pad: gluing face, bottom, cut-out or step. */
export function roomOn(surf: PadSurface, side: Design['side']) {
  const st = surf.spec.step, stepSide = side === 'left' ? 1 : -1
  return (x: number, y: number, z: number) => {
    let r = Math.min(z, surf.spec.sideCut && z < 5.5 ? Math.min(y, cutDistance(y, z)) : y)
    if (st && x * stepSide > 0) {
      const a = y - st.depth, b = z - st.height
      r = Math.min(r, a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b))
    }
    return r
  }
}

/** How far the curve under each end of a crest reaches down the trim. */
const CREST_FOOT = (height: number) => Math.min(1, height)

/**
 * Everything about where the two trims run on this pad. On pads with a clearance
 * step, the upper trim is one even strip starting level with the step all the
 * way round, so the step never bites into it; the rim behind it stays bare.
 */
class TrimMap {
  wu: number; wl: number; hasU: boolean; hasL: boolean
  /** Where the strip starts, measured out from the gluing face. */
  off: number
  upper: Path; lower: Path
  // stretches that decoration and shaped edges may use
  runsU: Run[]; runsL: Run[]; bandL: Run[]; edgeU: Run[]; edgeL: Run[]
  cut: Run
  /** The upper trim runs right down through the corners, and the lower one stops at it. */
  upperOwns: boolean
  /** The two trims meet on a diagonal from the pad's corner to the panel's. */
  joined: boolean
  private stepSide: number
  constructor(readonly d: Design, readonly surf: PadSurface) {
    const { upper: U, lower: L } = d
    this.hasU = U.profile !== 'none'
    this.hasL = L.profile !== 'none'
    this.wu = this.hasU ? U.width : 0
    this.wl = this.hasL ? L.width : 0
    this.off = surf.spec.step?.depth ?? 0
    this.upperOwns = this.hasU && d.corners === 'upper'
    this.joined = d.corners === 'joined' && joins(U, L)
    this.stepSide = d.side === 'left' ? 1 : -1
    this.room = roomOn(surf, d.side)
    this.upper = this.upperPath()
    this.lower = this.lowerPath()

    const tu = this.upper.total, tl = this.lower.total
    const without = ([a, b]: Run, from: number, to: number): Run[] => to <= a || from >= b ? [[a, b]] : ([[a, from], [to, b]] as Run[]).filter((r) => r[1] > r[0])
    this.cut = U.crest > 0 ? [this.crestEnd(U.crestFrom * tu), tu - this.crestEnd(tu - U.crestTo * tu)] : [0, 0]
    const foot = U.crest > 0 ? CREST_FOOT(U.crest) + 0.12 : 0
    this.runsU = U.crest > 0 ? without([0, tu], this.cut[0] - foot, this.cut[1] + foot) : [[0, tu]]
    const plate = L.plate ? L.plateWidth / 2 + 0.15 : -1
    this.runsL = L.plate ? without([0, tl], tl / 2 - plate, tl / 2 + plate) : [[0, tl]]
    // a running pattern can't turn a joined corner whole, so it stops short of it
    this.bandL = this.joined ? this.runsL.map(([a, b]): Run => [Math.max(a, this.wu), Math.min(b, tl - this.wu)]).filter(([a, b]) => b > a) : this.runsL
    // shaped inner edges stop where the other trim's own edge begins
    const du = (this.hasU && !this.upperOwns ? this.wu : 0) + (this.hasU && this.shaped(U) ? U.edgeDepth : 0)
    const dl = (this.upperOwns ? this.wl : 0) + (this.hasL && this.shaped(L) ? L.edgeDepth : 0)
    this.edgeU = U.block ? without([dl, tu - dl], tu / 2 - 1.6, tu / 2 + 1.6) : [[dl, tu - dl]]
    this.edgeL = L.plate ? without([du, tl - du], tl / 2 - plate, tl / 2 + plate) : [[du, tl - du]]
  }
  /** On the Phobos pad a crest that would hang into the cut-out stops flush with it. */
  private crestEnd(s: number) {
    if (!this.surf.spec.sideCut) return s
    const y = Math.max(0.05, this.wu / 2), z = CUT_CURVE[0][1]
    return Math.max(s, project(this.upper, this.surf.xAt(y, z), y, z))
  }
  shaped(t: Trim) { return !isChain(t.profile) && t.edge !== 'straight' }
  /** How far the clearance step has moved the pad's body-side edge at this spot. */
  inset(x: number, z: number) {
    const st = this.surf.spec.step
    return st && z < st.height && x * this.stepSide > 0 ? st.depth : 0
  }
  /** Distance in from the upper trim's outer edge, following the Phobos cut-out. */
  upperDist(y: number, z: number) {
    return this.surf.spec.sideCut && z < 5.5 ? Math.min(y, cutDistance(y, z)) : y - this.off
  }
  room: (x: number, y: number, z: number) => number
  private upperPath(): Path {
    // front-to-back over the top, along the middle of the band (screen left to right on the outside view)
    const right: V3[] = []
    const { surf } = this
    const half = Math.max(0.05, this.wu / 2), c = this.off + half, top = surf.topAt(c), zMin = this.upperOwns ? 0 : this.wl
    const push = (y: number, z: number) => { const x = surf.xAt(y, z); if (x >= 0) right.push([x, y, z]) }
    for (let i = 0; i <= 240; i++) {
      const z = top * Math.sin((1 - i / 240) * (Math.PI / 2)) * 0.99999
      if (z < zMin) { push(c, zMin); break }
      if (surf.spec.sideCut && cutDistance(c, z) < c) break
      push(c, z)
    }
    if (surf.spec.sideCut) {
      for (let i = 1; i < CUT_CURVE.length; i++) {
        const [a, b] = [CUT_CURVE[i - 1], CUT_CURVE[i]]
        const l = Math.hypot(b[0] - a[0], b[1] - a[1])
        const y = b[0] - ((b[1] - a[1]) / l) * c, z = b[1] + ((b[0] - a[0]) / l) * c
        if (y > c && z > zMin) push(y, z)
      }
    }
    // +X is on the left as seen from outside
    return makePath([...right.slice().reverse(), ...right.slice(1).map((p): V3 => [-p[0], p[1], p[2]])])
  }
  private lowerPath(): Path {
    const { surf } = this, z = Math.max(0.02, this.wl / 2), pts: V3[] = []
    const y0 = (surf.spec.sideCut ? 1.9 : this.off) + (this.upperOwns ? this.wu : 0)
    const N = 400, xMax = surf.xAt(0, z)
    for (let i = 0; i <= N; i++) {
      const b = (i / N) * Math.PI
      const f = surf.frameAt([Math.cos(b) * xMax, Math.sin(b) * surf.spec.dome.d, z])
      if (f.p[1] >= y0) pts.push([f.p[0], f.p[1], z])
    }
    const x = surf.xAt(y0, z) // finish exactly on the edge
    return makePath([[x, y0, z], ...pts, [-x, y0, z]])
  }
}

// ------------------------------------------------------------------ heights

interface Placed { layer: SymbolLayer; field: ArtField; frame: Frame; mm: number; cos: number; sin: number; reach: number; thick: number }

function placeSymbols(d: Design, surf: PadSurface, fields: Fields): Placed[] {
  const out: Placed[] = []
  for (const layer of d.symbols) {
    const field = !layer.hidden && !isGear(layer.art) && fields(layer.art)
    if (!field) continue
    const mm = layer.size / ART_PX, r = (layer.rotation * Math.PI) / 180
    const plate = layer.plate === 'none' ? 0 : (layer.size / 2) * layer.plateSize * 1.45
    const art = Math.hypot(field.halfW * layer.stretch, field.halfH) * mm + Math.max(0, layer.weight)
    out.push({
      layer, field, frame: surf.walk(surf.centre, layer.x, layer.y), mm, cos: Math.cos(r), sin: Math.sin(r),
      reach: Math.max(art, plate) + Math.max(0, layer.gap) + 0.15, thick: field.thickest * mm + layer.weight,
    })
  }
  return out
}

/** Signed distance (mm, + inside) to a backing plate of radius r. */
export function plateDist(shape: SymbolLayer['plate'], a: number, b: number, r: number): number {
  switch (shape) {
    case 'circle': return r - Math.hypot(a, b)
    case 'ring': return r * 0.09 - Math.abs(Math.hypot(a, b) - r * 0.94)
    case 'square': return r * 0.9 - Math.max(Math.abs(a), Math.abs(b))
    case 'diamond': return (r * 1.3 - Math.abs(a) - Math.abs(b)) * 0.7071
    case 'hex': return r * 0.92 - Math.max(Math.abs(b), Math.abs(b) * 0.5 + Math.abs(a) * 0.866)
    case 'shield': {
      const w = r * 0.88, top = r * 0.95 - b, x = Math.abs(a)
      if (b > 0) return Math.min(top, w - x)
      // lower half: two arcs meeting at a point
      const R = w * 1.45, cx = w - R
      return Math.min(top, R - Math.hypot(x - cx, b))
    }
    default: return -1e3
  }
}

/** Local artwork coordinates of a surface point, in unrotated millimetres. */
function toLayer(p: Placed, pos: Float32Array, nrm: Float32Array, o: number): [number, number] {
  const [a, b] = localCoords(p.frame, pos, nrm, o)
  // clockwise-positive rotation as seen from outside
  return [a * p.cos - b * p.sin, a * p.sin + b * p.cos]
}

function layerDist(p: Placed, a: number, b: number): number {
  const u = ((p.layer.flip ? -a : a) / p.layer.stretch) / p.mm + MASK_N / 2, v = MASK_N / 2 - b / p.mm
  return sample(p.field.dist, u, v) * p.mm * Math.min(1, p.layer.stretch) + p.layer.weight
}

interface Heights { h: Float32Array; w: Float32Array; warnings: string[] }

export function computeHeights(d: Design, surf: PadSurface, g: Grid, fields: Fields): Heights {
  const N = g.nu * g.nv, { pos, nrm } = g
  const h = new Float32Array(N), w = new Float32Array(N * 3)
  const warnings: string[] = []
  const map = new TrimMap(d, surf)
  const e = meshStep(g) * 2.2 // edge softness: every wall is a clean ramp just over two cells wide
  const placed = placeSymbols(d, surf, fields)
  const { upper: U, lower: L, surface: S } = d
  const { dome, spec } = { dome: surf.spec.dome, spec: surf.spec }

  // distance (mm) into the panel from the nearest trim edge
  const panel = new Float32Array(N)
  const keep = new Float32Array(N).fill(1) // 0 where a symbol keeps patterns away

  // --- symbols reserve their space first
  for (const p of placed) {
    if (p.layer.height === 0 && p.layer.plate === 'none') continue
    forNear(g, surf, p.frame.p, p.reach, (i) => {
      const [a, b] = toLayer(p, pos, nrm, i * 3)
      let q = layerDist(p, a, b)
      if (p.layer.plate !== 'none') q = Math.max(q, plateDist(p.layer.plate, a, b, (p.layer.size / 2) * p.layer.plateSize))
      const k = 1 - cov(q + p.layer.gap, e)
      if (k < keep[i]) keep[i] = k
    })
  }

  // --- trims
  const chainU = isChain(U.profile), chainL = isChain(L.profile)
  const runs = (t: Trim) => t.profile !== 'none' && !isChain(t.profile) && t.detail !== 'none' && !STAMP_DETAILS.has(t.detail)
  const runU = runs(U), runL = runs(L), shapedU = map.shaped(U), shapedL = map.shaped(L)
  // everything that repeats is spread so that only whole pieces are used, and none crosses the end of its stretch
  const inside = (r: Run[]) => r.map(([a, b]): Run => [a + 0.06, b - 0.06])
  const detU = fitRuns(inside(map.runsU), detailPeriod(U.detail, U.detailSize), pieceOf(U.detail, map.wu))
  const detL = fitRuns(inside(map.bandL), detailPeriod(L.detail, L.detailSize), pieceOf(L.detail, map.wl))
  const edgU = fitRuns(map.edgeU, U.edgeSize, pieceOf('edge', 0)), edgL = fitRuns(map.edgeL, L.edgeSize, pieceOf('edge', 0))
  const linkU = fitRuns(inside(map.runsU), chainPeriod(map.wu || 1), pieceOf('chain', 0)), linkL = fitRuns(inside(map.runsL), chainPeriod(map.wl || 1), pieceOf('chain', 0))
  const detail = (t: Trim, fits: typeof detU, s: number, y: number, w: number) => {
    const p = pieceAt(fits, s, y)
    if (!p) return 0
    // most decorations are drawn with a repeat starting at 0, notches with one centred there
    const q = p.q + (t.detail === 'notches' ? 0 : p.fit.period / 2)
    return detailAt(t.detail, q, y, w, (t.detailSize * p.fit.period) / detailPeriod(t.detail, t.detailSize), e)
  }
  const edgeCut = (t: Trim, fits: typeof detU, s: number) => { const p = pieceAt(fits, s, 0); return p ? t.edgeDepth * edgeAt(t.edge, p.q, p.fit.period) : 0 }
  const chain = (fits: typeof detU, s: number, y: number, w: number) => { const p = pieceAt(fits, s, 0); return p ? chainAt(p.q, y, w, p.fit.period, p.q > 0 && p.q < p.fit.last * p.fit.period) : 0 }
  const reachU = Math.max((map.hasU ? U.edgeDepth : 0) + 0.8, U.crest > 0 ? U.crestWidth + 1 - map.wu : 0)
  const [cutA, cutB] = map.cut

  for (let i = 0; i < N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    if (y < -0.4 || z < -2.4) continue
    const du = map.upperDist(y, z)
    let hu = 0, cu = 0, hl = 0, cl = 0, lip = 0, detu = 0, detl = 0
    let lim = map.wu, limL = map.wl
    let tallU = U.height, tallL = L.height
    const turn = map.joined ? z / map.wl - du / map.wu : 0 // above 0 on the upper trim's side of the diagonal
    if (map.joined && tallU !== tallL) { // trims of different heights ease into each other
      const k = clamp((turn + 1) / 2, 0, 1)
      tallU = tallL = tallL + (tallU - tallL) * k * k * (3 - 2 * k)
    }
    const start = map.off ? cov(y - map.off + e / 2, e) : 1 // both trims begin at the strip's outer edge
    const nearU = start > 0 && du < lim + reachU, needS = nearU && (runU || chainU || shapedU || U.crest > 0)
    const su = needS ? project(map.upper, x, y, z) : 0
    if (map.hasU && nearU) {
      if (shapedU) lim += edgeCut(U, edgU, su)
      if (U.block && !chainU) {
        const bx = 1.5 - (clamp(du - map.wu, 0, 1) * 0.2)
        if (z > dome.h * 0.6) lim = Math.max(lim, map.wu + Math.min(1, cov(bx - Math.abs(x), e)))
      }
      cu = cov(lim - du, e) * start
      hu = tallU * (chainU ? chain(linkU, su, du - map.wu / 2, map.wu) : profileAt(U.profile, du / lim, map.wu, e))
      if (runU && cu > 0) {
        detu = detail(U, detU, su, du - map.wu / 2, map.wu)
        hu += U.detailHeight * detu
      }
    }
    if (map.hasL && start > 0 && z < limL + L.edgeDepth + 0.6) {
      const sl = runL || chainL || shapedL ? project(map.lower, x, y, Math.max(z, 0)) : 0
      if (shapedL) limL += edgeCut(L, edgL, sl)
      if (L.plate) {
        const inX = L.plateWidth / 2 - Math.abs(g.s[i]) - Math.max(0, z - map.wl) * 0.35
        limL = Math.max(limL, map.wl + L.plateRise * cov(inX, e))
      }
      cl = cov(limL - z, e) * start
      hl = tallL * (chainL ? chain(linkL, sl, z - map.wl / 2, map.wl) : profileAt(L.profile, z / limL, map.wl, e))
      if (L.flare > 0) lip = L.flare * Math.pow(clamp(1 - z / map.wl, 0, 1), 1.6)
      if (runL && cl > 0 && z > 0) {
        detl = detail(L, detL, sl, z - map.wl / 2, map.wl)
        hl += L.detailHeight * detl
      }
    }
    if (L.plate) {
      const b = Math.min(L.plateWidth / 2 - Math.abs(g.s[i]) - Math.max(0, z - map.wl) * 0.35, map.wl + L.plateRise - z)
      const c = cov(b, e)
      if (c > 0) { hl = Math.max(hl, L.plateHeight + (map.hasL ? L.height : 0)) * c + hl * (1 - c); cl = Math.max(cl, c) }
    }
    // one trim owns the whole corner and the other stops at it, or they share it along the diagonal
    const half = map.joined ? cov((turn * map.wu * map.wl) / Math.hypot(map.wu, map.wl), e) : +map.upperOwns
    const mu = cu * (1 - cl * (1 - half)), ml = cl * (1 - cu * half)
    let v = hu * mu + hl * ml + lip * (map.joined ? cl : ml)
    const det = detu * mu + detl * ml
    const tw = Math.max(cu, cl)
    h[i] = v
    w[i * 3] = tw; w[i * 3 + 2] = det
    panel[i] = Math.min(map.hasL || L.plate ? z - limL : 1e3, map.hasU ? du - lim : map.room(x, y, Math.max(z, 1)) + 0.2)
    // the crest is a solid of its own; patterns just stay clear of it
    if (U.crest > 0 && nearU && su > cutA - 0.2 && su < cutB + 0.2) panel[i] = Math.min(panel[i], du - U.crestWidth)
  }

  // --- surface pattern, on the panel only
  const flatPos = (i: number): [number, number] => {
    const r = (S.rotation * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r)
    const [s, t] = free ? localCoords(middle, pos, nrm, i * 3) : [g.s[i], g.t[i] - (LAYOUTS.has(S.pattern) ? layoutMid : map.wl)]
    return [s * cos - t * sin, s * sin + t * cos]
  }
  // patterns without rows spread out evenly from the middle of the pad; the rest run level with the bottom trim
  const free = FREE.has(S.pattern), middle = surf.frameAt(surf.centre.p)
  const layoutMid = surf.unroll(0, dome.h * 0.46)[1]
  const carve = clamp(S.height, -(spec.wall - MIN_WALL), 2)
  if (S.pattern !== 'smooth' && carve !== 0 && !STAMPED.has(S.pattern)) {
    for (let i = 0; i < N; i++) {
      if (panel[i] < S.margin - e || keep[i] === 0) continue
      const [s, t] = flatPos(i)
      const raw = patternAt(S.pattern, s, t, S.size, e, S.seed), within = cov(panel[i] - S.margin, e) * keep[i]
      h[i] += carve * raw * within
      // on cracked armour it's the cracks that take the pattern's colour
      w[i * 3 + 2] = Math.max(w[i * 3 + 2], (S.pattern === 'cracks' ? 1 - raw : raw) * within)
    }
  }

  const stampAt = (at: V3, kind: Parameters<typeof stamp>[0], r: number, height: number, art: ArtField | undefined, turn: V3 | null) => {
    const f = surf.frameAt(at)
    if (turn) { // point "up" away from the trim's edge
      const k = turn[0] * f.n[0] + turn[1] * f.n[1] + turn[2] * f.n[2]
      const v: V3 = [turn[0] - k * f.n[0], turn[1] - k * f.n[1], turn[2] - k * f.n[2]], l = Math.hypot(...v)
      if (l > 1e-3) {
        f.up = [v[0] / l, v[1] / l, v[2] / l]
        f.right = [f.up[1] * f.n[2] - f.up[2] * f.n[1], f.up[2] * f.n[0] - f.up[0] * f.n[2], f.up[0] * f.n[1] - f.up[1] * f.n[0]]
      }
    }
    const [ci, cj] = surf.nearest(g, f.p), ground = h[cj * g.nu + ci]
    const mm = (2 * r) / ART_PX
    forNear(g, surf, f.p, r * 1.5, (i) => {
      const [a, b] = localCoords(f, pos, nrm, i * 3)
      const v = art
        ? reliefAt('round', sample(art.dist, a / mm + MASK_N / 2, MASK_N / 2 - b / mm) * mm, 0.6, art.thickest * mm, e)
        : stamp(kind, a, b, r, e)
      if (v <= 0) return
      h[i] = height >= 0 ? Math.max(h[i], ground + height * v) : Math.min(h[i], ground + height * v)
      w[i * 3 + 2] = Math.max(w[i * 3 + 2], Math.min(1, v * 3))
    })
  }

  if (STAMPED.has(S.pattern) && carve !== 0) {
    const art = S.pattern === 'icon' ? fields(S.art) : undefined
    if (S.pattern !== 'icon' || art) {
      const gap = Math.max(S.size, 0.5), r = gap * (S.pattern === 'icon' ? 0.42 : S.pattern === 'rivets' ? 0.2 : 0.3)
      const rot = (S.rotation * Math.PI) / 180, cos = Math.cos(rot), sin = Math.sin(rot)
      const sites = lattice(gap, 11, 13)
      // start rows just clear of the lower trim, centred on the pad
      const lift = map.wl + S.margin + r * 1.05
      const todo: V3[] = []
      for (const [ls, lt] of sites) {
        const s = ls * cos + lt * sin, t = lift + (-ls * sin + lt * cos)
        const p = unrollInverse(g, s, t)
        if (p < 0) continue
        const at: V3 = [pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]]
        if (panel[p] < S.margin + r * 0.9 || map.room(...at) < r * 1.05) continue
        let free = true
        for (const q of placed) {
          if (q.layer.height === 0 && q.layer.plate === 'none') continue
          const [a, b] = toLayer(q, pos, nrm, p * 3)
          let k = layerDist(q, a, b)
          if (q.layer.plate !== 'none') k = Math.max(k, plateDist(q.layer.plate, a, b, (q.layer.size / 2) * q.layer.plateSize))
          if (k > -(q.layer.gap + r)) { free = false; break }
        }
        if (free) todo.push(at)
      }
      for (const at of todo) stampAt(at, S.pattern, r, carve, art, null)
    }
  }

  // --- rivets and other separate pieces along the trims
  const stud = (t: Trim, path: Path, runs: Run[], upper: boolean) => {
    if (t.profile === 'none' || isChain(t.profile) || !STAMP_DETAILS.has(t.detail) || t.detailHeight === 0) return
    const art = t.detail === 'icon' ? fields(t.detailArt) : undefined
    if (t.detail === 'icon' && !art) return
    // never wider than the trim, and always clear of the ends of its stretch
    const r = Math.min(t.detailSize / 2, (t.width * 0.48) / reachOf(t.detail))
    const other = upper ? L : U, owns = upper === map.upperOwns
    const cornered = !owns && other.profile !== 'none' && !isChain(other.profile) && STAMP_DETAILS.has(other.detail) && other.detailHeight !== 0
    for (const [a, b] of runs) {
      if (b - a < r * 2.1) continue
      if (cornered) { // carry on from the other trim's corner pieces at an even spacing
        const from = a === 0 ? -other.width / 2 : a + r * 1.4, to = b === path.total ? b + other.width / 2 : b - r * 1.4
        let n = Math.round((to - from) / Math.max(t.detailGap, r * 2.2))
        if (n % 2 && Math.abs(a + b - path.total) < 0.01) n++
        const gap = (to - from) / n
        if (n > 0 && gap >= r * 2.1 && (a > 0 && b < path.total || gap - other.width / 2 >= r * 1.4)) {
          for (let k = 0; k <= n; k++) {
            const s = from + gap * k
            if (s > a && s < b) stampAt(along(path, s), t.detail, r, t.detailHeight, art, upper ? [0, 1, 0] : [0, 0, 1])
          }
          continue
        }
      }
      // corner pieces line up with the other trim's row
      const end = Math.max(r * 1.4, (owns && other.profile !== 'none' ? other.width : t.width) / 2)
      const inset = Math.min(end, (b - a) / 2), room = b - a - 2 * inset
      let n = Math.round(room / Math.max(t.detailGap, r * 2.2))
      if (n < 1 && room > r * 2.2) n = 1
      if (n % 2 && Math.abs(a + b - path.total) < 0.01 && n * r * 2.2 + r * 2.2 < room) n++ // an even count of gaps keeps one piece in the exact centre
      for (let k = 0; k <= n; k++)
        stampAt(along(path, n ? a + inset + (room * k) / n : (a + b) / 2), t.detail, r, t.detailHeight, art, upper ? [0, 1, 0] : [0, 0, 1])
    }
  }
  stud(U, map.upper, map.runsU, true)
  stud(L, map.lower, map.runsL, false)

  // --- symbols, each lying over the ones before it
  const stack = new Float32Array(N) // how high they stand so far
  for (const p of placed) {
    const { layer } = p
    const lh = Math.max(layer.height, -(spec.wall - MIN_WALL))
    const pr = (layer.size / 2) * layer.plateSize
    // a raised one lies across whatever it overlaps: level on top of and around it, then easing back down to the pad
    let base = 0
    const lift = lh > 0 && p !== placed[0] ? new Float32Array(N).fill(99) : null // distance from the overlap, then height
    if (lift) {
      let i0 = g.nu, i1 = -1, j0 = g.nv, j1 = -1, over = 0, all = 0
      forNear(g, surf, p.frame.p, p.reach, (o) => {
        const i = o % g.nu, j = (o / g.nu) | 0
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j
        const [a, b] = toLayer(p, pos, nrm, o * 3)
        if (layerDist(p, a, b) > 0 || (layer.plate !== 'none' && plateDist(layer.plate, a, b, pr) > 0)) { all++; if (stack[o] > 0.02) { lift[o] = 0; over++; base = Math.max(base, stack[o]) } }
      })
      const from = (o: number, q: number) => { if (lift[q] < lift[o]) lift[o] = Math.min(lift[o], lift[q] + Math.hypot(pos[o * 3] - pos[q * 3], pos[o * 3 + 1] - pos[q * 3 + 1], pos[o * 3 + 2] - pos[q * 3 + 2])) }
      if (over < all * 0.01) base = 0 // only just touching
      if (base) for (let pass = 0; pass < 2; pass++) for (const d of [1, -1]) for (let j = d > 0 ? j0 : j1; j >= j0 && j <= j1; j += d) {
        const up = j - d >= j0 && j - d <= j1
        for (let i = i0; i <= i1; i++) { const o = j * g.nu + i; if (up) { const q = o - d * g.nu; from(o, q); if (i > i0) from(o, q - 1); if (i < i1) from(o, q + 1) } if (i > i0) from(o, o - 1) }
        for (let i = i1 - 1; i >= i0; i--) { const o = j * g.nu + i; from(o, o + 1) }
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const o = j * g.nu + i, t = clamp((lift[o] - 1.5) / 2, 0, 1); lift[o] = base * (1 - t * t * (3 - 2 * t)) }
    }
    forNear(g, surf, p.frame.p, p.reach, (i) => {
      const [a, b] = toLayer(p, pos, nrm, i * 3)
      let cover = 0, rise = 0
      if (layer.plate !== 'none') {
        const c = cov(plateDist(layer.plate, a, b, pr), e)
        rise = layer.plateHeight * c; cover = c
        w[i * 3] = Math.max(w[i * 3], c * 0.999)
      }
      const dist = layerDist(p, a, b)
      if (dist < -e && !cover) return
      let v = dist < -e ? 0 : reliefAt(layer.relief, dist, layer.soft, p.thick, e)
      if (dist >= -e && layer.relief === 'depth' && p.field.lum) {
        const u = (layer.flip ? -a : a) / layer.stretch / p.mm + MASK_N / 2
        v = cov(dist, e) * (0.08 + 0.92 * sample(p.field.lum, u, MASK_N / 2 - b / p.mm))
      }
      cover = Math.max(cover, cov(dist, e)); rise += lh * v
      const now = lift ? stack[i] * (1 - cover) + (base && lift[i]) * cover + rise : stack[i] + rise
      h[i] += now - stack[i]; stack[i] = now
      w[i * 3 + 1] = Math.max(w[i * 3 + 1], cov(dist, e))
    })
    if (layer.size * Math.min(1, layer.stretch) < 1.5) warnings.push('A symbol is under 1.5 mm wide, so its detail may not print.')
  }

  // --- battle damage goes over everything
  if (S.scratches || S.dents || S.bullets || S.chips) wear(d, surf, g, map, h, e)

  soften(h, 1, g)
  soften(w, 3, g)
  const deepest = -(spec.wall - MIN_WALL), slots = spec.slots
  let clipped = false
  for (let i = 0; i < N; i++) {
    // carve less right by the back edge, where the slots are
    const back = d.notches ? clamp((pos[i * 3 + 1] - map.inset(pos[i * 3], pos[i * 3 + 2]) - slots.depth) / 0.4, 0, 1) : 1
    const lo = deepest * back - Math.min(-deepest, slots.from - 0.1) * (1 - back)
    if (h[i] < lo) { h[i] = lo; clipped = true }
    else if (h[i] > 4) h[i] = 4
  }
  if (clipped) warnings.push(`Carving was limited so the wall stays at least ${MIN_WALL} mm thick.`)
  return { h, w, warnings }
}

/** Blend each point with its neighbours (1-2-1), so walls crossing the grid at an angle don't look stepped. */
function soften(a: Float32Array, n: number, { nu, nv }: Grid) {
  const t = new Float32Array(a.length)
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (let c = 0; c < n; c++) {
    const o = (j * nu + i) * n + c
    t[o] = i && i < nu - 1 ? (a[o - n] + 2 * a[o] + a[o + n]) / 4 : a[o]
  }
  const row = nu * n
  for (let j = 0; j < nv; j++) for (let k = 0, o = j * row; k < row; k++, o++)
    a[o] = j && j < nv - 1 ? (t[o - row] + 2 * t[o] + t[o + row]) / 4 : t[o]
}

function wear(d: Design, surf: PadSurface, g: Grid, map: TrimMap, h: Float32Array, e: number) {
  const S = d.surface, { pos, nrm } = g, seed = S.seed * 101
  const topT = surf.unroll(0, surf.spec.dome.h * 0.93)[1]
  const spot = (k: number, salt: number): V3 | null => {
    const p = unrollInverse(g, (hash(k, salt, seed) - 0.5) * 11, hash(k, salt + 1, seed) * topT)
    return p < 0 ? null : [pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]]
  }
  for (let k = 0; k < S.dents; k++) {
    const at = spot(k, 10)
    if (!at) continue
    const f = surf.frameAt(at), r = 0.5 + hash(k, 12, seed) * 0.9, squash = 0.6 + hash(k, 13, seed) * 0.4
    forNear(g, surf, f.p, r * 1.1, (i) => {
      const [a, b] = localCoords(f, pos, nrm, i * 3), q = Math.hypot(a, b / squash) / r
      if (q < 1) h[i] -= S.wearDepth * 0.8 * (1 - q * q) ** 2
    })
  }
  for (let k = 0; k < S.bullets; k++) {
    const at = spot(k, 20)
    if (!at) continue
    const f = surf.frameAt(at), r = 0.28 + hash(k, 22, seed) * 0.2, ph = hash(k, 23, seed) * 6
    forNear(g, surf, f.p, r * 2.4, (i) => {
      const [a, b] = localCoords(f, pos, nrm, i * 3)
      const q = Math.hypot(a, b) / (r * (1 + 0.07 * Math.sin(Math.atan2(b, a) * 3 + ph)))
      if (q < 1) h[i] -= S.wearDepth * 1.6 * Math.sqrt(1 - q * q)
      else if (q < 1.6) h[i] += S.wearDepth * 0.3 * Math.sin(((q - 1) / 0.6) * Math.PI)
    })
  }
  for (let k = 0; k < S.scratches; k++) {
    const at = spot(k, 30)
    if (!at) continue
    const f = surf.frameAt(at), len = 0.8 + hash(k, 32, seed) ** 2 * 3.5, an = (hash(k, 33, seed) - 0.5) * 2.4 + 0.7
    const wd = Math.max(e * 1.4, 0.07 + hash(k, 34, seed) * 0.12), dep = S.wearDepth * (0.5 + 0.7 * hash(k, 35, seed))
    const c = Math.cos(an), sn = Math.sin(an), bow = (hash(k, 36, seed) - 0.5) * 0.12
    forNear(g, surf, f.p, len / 2 + 0.3, (i) => {
      const [a, b] = localCoords(f, pos, nrm, i * 3), u = a * c + b * sn, v = -a * sn + b * c - bow * u * u
      const q = 1 - (u / (len / 2)) ** 2
      if (q <= 0) return
      const m = Math.abs(v) / (wd * (0.35 + 0.65 * q))
      if (m < 1) h[i] -= dep * (1 - m) * Math.min(1, q * 1.6)
    })
  }
  for (let k = 0; k < S.chips; k++) { // bites out of the trim's inner edge
    const upper = map.hasU && (!map.hasL || hash(k, 40, seed) < 0.65), path = upper ? map.upper : map.lower
    if (!map.hasU && !map.hasL) return
    const at = along(path, (0.04 + 0.92 * hash(k, 41, seed)) * path.total)
    const off = (upper ? d.upper.width : d.lower.width) / 2
    const f = surf.frameAt(upper ? [at[0], at[1] + off, at[2]] : [at[0], at[1], at[2] + off])
    const r = 0.18 + hash(k, 42, seed) * 0.3, ph = hash(k, 43, seed) * 6
    forNear(g, surf, f.p, r * 1.5, (i) => {
      const [a, b] = localCoords(f, pos, nrm, i * 3)
      const q = Math.hypot(a, b) / (r * (1 + 0.25 * Math.sin(Math.atan2(b, a) * 3 + ph)))
      if (q < 1 && h[i] > 0) h[i] = Math.max(0, h[i] - S.wearDepth * 2 * (1 - q * q))
    })
  }
}

/** Typical spacing between mesh points across the middle of the pad. */
function meshStep(g: Grid) {
  const o = ((g.nv * 0.45) | 0) * g.nu + (g.nu >> 1), p = g.pos
  const gap = (a: number, b: number) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2])
  return Math.max(gap(o, o + 1), gap(o, o + g.nu))
}

/** Visit every grid vertex within r of a surface point. */
function forNear(g: Grid, surf: PadSurface, p: V3, r: number, fn: (i: number) => void) {
  const [ci, cj] = surf.nearest(g, p), { nu, nv, pos } = g
  const r2 = r * r
  const hit = (i: number, j: number) => {
    const o = (j * nu + i) * 3
    return (pos[o] - p[0]) ** 2 + (pos[o + 1] - p[1]) ** 2 + (pos[o + 2] - p[2]) ** 2 <= r2
  }
  // grow the window until a whole ring of it is out of range
  const row = (j: number) => {
    let any = false
    for (let dir = 1; dir >= -1; dir -= 2) {
      let miss = 0
      for (let i = dir > 0 ? ci : ci - 1; i >= 0 && i < nu; i += dir) {
        if (hit(i, j)) { fn(j * nu + i); any = true; miss = 0 }
        else if (++miss > nu * 0.25) break
      }
    }
    return any
  }
  let miss = 0
  for (let j = cj; j < nv && miss < nv * 0.12; j++) miss = row(j) ? 0 : miss + 1
  miss = 0
  for (let j = cj - 1; j >= 0 && miss < nv * 0.12; j--) miss = row(j) ? 0 : miss + 1
}

/** Grid vertex at unrolled position (s, t), or -1 if that's off the pad. */
function unrollInverse(g: Grid, s: number, t: number): number {
  const { nu, nv } = g
  let best = -1, bd = Infinity
  const test = (i: number, j: number) => {
    const o = j * nu + i
    if (g.pos[o * 3 + 1] < 0 || g.pos[o * 3 + 2] < 0) return
    const d = (g.s[o] - s) ** 2 + (g.t[o] - t) ** 2
    if (d < bd) { bd = d; best = o }
  }
  const st = 8
  for (let j = 0; j < nv; j += st) for (let i = 0; i < nu; i += st) test(i, j)
  if (best < 0) return -1
  const bi = best % nu, bj = (best / nu) | 0
  for (let j = Math.max(0, bj - st); j <= Math.min(nv - 1, bj + st); j++)
    for (let i = Math.max(0, bi - st); i <= Math.min(nu - 1, bi + st); i++) test(i, j)
  return bd < 0.02 ? best : -1
}

// ------------------------------------------------------------------ solids

/** The space under a displaced dome, closed back to the hinge point. */
function lump(M: ManifoldToplevel, g: Grid, h: Float32Array | number, w?: Float32Array): Manifold {
  const { nu, nv, pos, nrm } = g, N = nu * nv
  const verts = new Float32Array((N + 1) * (w ? STRIDE : 3)), st = w ? STRIDE : 3
  for (let i = 0; i < N; i++) {
    const k = typeof h === 'number' ? h : h[i]
    for (let c = 0; c < 3; c++) verts[i * st + c] = pos[i * 3 + c] + k * nrm[i * 3 + c]
    if (w) for (let c = 0; c < 3; c++) verts[i * st + 6 + c] = w[i * 3 + c]
  }
  if (w) skinNormals(verts, g)
  for (let c = 0; c < 3; c++) verts[N * st + c] = HINGE[c]
  const tris = new Uint32Array(((nu - 1) * (nv - 1) * 2 + 2 * (nu - 1 + nv - 1)) * 3)
  let k = 0
  const add = (a: number, b: number, c: number) => { tris[k++] = a; tris[k++] = b; tris[k++] = c }
  for (let j = 0; j < nv - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i, b = a + 1, c = a + nu, dd = c + 1
      // split each cell along its flatter diagonal so crisp edges stay crisp
      const flip = typeof h !== 'number' && Math.abs(h[a] - h[dd]) > Math.abs(h[b] - h[c])
      if (flip) { add(a, c, b); add(b, c, dd) } else { add(a, dd, b); add(a, c, dd) }
    }
  for (let i = 0; i < nu - 1; i++) { add(i, i + 1, N); const t = (nv - 1) * nu + i; add(t + 1, t, N) }
  for (let j = 0; j < nv - 1; j++) { const a = j * nu; add(a + nu, a, N); add(a + nu - 1, a + 2 * nu - 1, N) }
  const mesh = new M.Mesh({ numProp: st, vertProperties: verts, triVerts: tris })
  let m = new M.Manifold(mesh)
  if (m.volume() < 0) {
    m.delete()
    for (let i = 0; i < tris.length; i += 3) { const x = tris[i]; tris[i] = tris[i + 1]; tris[i + 1] = x }
    m = new M.Manifold(new M.Mesh({ numProp: st, vertProperties: verts, triVerts: tris }))
  }
  return m
}

/** Smooth shading normals, taken across the sculpted grid itself. */
function skinNormals(v: Float32Array, g: Grid) {
  const { nu, nv } = g
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const o = (j * nu + i) * STRIDE
    const l = (j * nu + Math.max(0, i - 1)) * STRIDE, r = (j * nu + Math.min(nu - 1, i + 1)) * STRIDE
    const d = (Math.max(0, j - 1) * nu + i) * STRIDE, u = (Math.min(nv - 1, j + 1) * nu + i) * STRIDE
    const ax = v[r] - v[l], ay = v[r + 1] - v[l + 1], az = v[r + 2] - v[l + 2]
    const bx = v[u] - v[d], by = v[u + 1] - v[d + 1], bz = v[u + 2] - v[d + 2]
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx
    const n = j * nu + i, s = (x * g.nrm[n * 3] + y * g.nrm[n * 3 + 1] + z * g.nrm[n * 3 + 2] < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1)
    v[o + 3] = x * s; v[o + 4] = y * s; v[o + 5] = z * s
  }
}

/** The pad's outline at one depth, measured from its top: + down the front, - down the back. */
function rimAt(surf: PadSurface, y: number) {
  const M = 400, rim: [number, number][] = [], len = [0], top = y > 0 ? surf.topAt(y) : surf.spec.dome.h
  for (let i = 0; i <= M; i++) {
    const z = top * Math.cos((i / M) * (Math.PI / 2)) * 0.9999999
    rim.push([i ? surf.xAt(y, z) : 0, z])
    if (i) len.push(len[i - 1] + Math.hypot(rim[i][0] - rim[i - 1][0], rim[i][1] - rim[i - 1][1]))
  }
  const lengthAt = (z: number) => { const i = rim.findIndex((p) => p[1] <= z); return i < 0 ? len[M] : len[i] }
  /** The (x, z) point at distance a along the outline and `off` in from it. Carries on straight below the pad. */
  const inward = (a: number, off: number): [number, number] => {
    const k = Math.abs(a), sg = a < 0 ? -1 : 1
    let i = len.findIndex((l) => l >= k); i = i < 0 ? M : Math.max(1, i)
    const [p, q] = [rim[i - 1], rim[i]], l = len[i] - len[i - 1], g = (k - len[i - 1]) / l
    const dx = (q[0] - p[0]) / l, dz = (q[1] - p[1]) / l
    return [sg * (p[0] + g * (q[0] - p[0]) + dz * off), p[1] + g * (q[1] - p[1]) - dx * off]
  }
  return { lengthAt, inward, total: len[M] }
}

/**
 * The raised crest: a flat-sided fin standing on the rim, as on the kit parts.
 * Each end comes to a sharp point, undercut by a curve that sweeps back into the trim.
 */
function crestSolid(M: ManifoldToplevel, d: Design, surf: PadSurface): Manifold | null {
  const { upper: U } = d
  if (U.crest <= 0) return null
  const map = new TrimMap(d, surf), { lengthAt, inward, total } = rimAt(surf, map.off)
  const band = map.hasU ? U.height : 0, tall = band + U.crest, foot = CREST_FOOT(U.crest), N = 160, F = 16
  // each end: how far down the rim its point is, and whether it runs on through the pad's edge instead
  const end = (s: number, open: boolean): [number, boolean] => {
    const z = along(map.upper, s)[2]
    if (open) return [total + 1, true]
    return surf.spec.sideCut && z < CUT_CURVE[0][1] + 0.05 ? [lengthAt(CUT_CURVE[0][1] - 0.5), true] : [lengthAt(z), false]
  }
  const [front, frontOpen] = end(map.cut[0], U.crestFrom <= 0), [back, backOpen] = end(map.cut[1], U.crestTo >= 1)
  // a crest that sits wholly on one side has both ends on that side
  const mid = map.upper.total / 2, a = map.cut[0] < mid ? front : -front, b = map.cut[1] > mid ? -back : back
  if (a - b < 0.3) return null
  const pts: [number, number][] = []
  for (let i = 0; i <= N; i++) pts.push(inward(a + ((b - a) * i) / N, -tall))
  const sweep = (at: number, dir: number) => Array.from({ length: F }, (_, i) => {
    const w = ((i + 1) / F) * (Math.PI / 2)
    return inward(at + dir * foot * (1 - Math.cos(w)), -(band - 0.03 + (U.crest + 0.03) * (1 - Math.sin(w))))
  })
  if (!backOpen) pts.push(...sweep(b, -1))
  for (let i = N; i >= 0; i--) pts.push(inward(a + ((b - a) * i) / N, 0.35))
  if (!frontOpen) pts.push(...sweep(a, 1).reverse())
  let area = 0
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1] }
  const from = map.off || -0.5
  return new M.CrossSection([area < 0 ? pts.reverse() : pts]).extrude(map.off + U.crestWidth - from)
    .transform([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, from, 0, 1]).calculateNormals(38)
    .setProperties(STRIDE - 3, (now, _, was) => { for (let k = 0; k < 3; k++) now[k] = was[k]; now[3] = 1; now[4] = now[5] = 0 })
}

/** Outlines (x, z) of the slots in the pad's back edge, and the depth of the face each one is cut into. */
export function slotOutlines(surf: PadSurface, stepSide: number): { y: number; outline: [number, number][] }[] {
  const { slots, step, sideCut } = surf.spec, { lengthAt, inward } = rimAt(surf, 0)
  const out: { y: number; outline: [number, number][] }[] = []
  const add = (a: number, b: number, y: number) => {
    if (b - a < 0.9) return
    const mid = (slots.from + slots.to) / 2, r = (slots.to - slots.from) / 2, pts: [number, number][] = []
    const n = 24, a1 = slots.round ? a + r : a, b1 = slots.round ? b - r : b
    const cap = (at: number, dir: number, from: number) => { // half circle, from one side of the slot to the other
      const o = inward(at, mid), t = inward(at + dir * 0.01, mid), l = Math.hypot(t[0] - o[0], t[1] - o[1])
      const tx = (t[0] - o[0]) / l, tz = (t[1] - o[1]) / l, e = inward(at, from), ex = (e[0] - o[0]) / r, ez = (e[1] - o[1]) / r
      for (let k = 1; k < 12; k++) { const w = (k / 12) * Math.PI; pts.push([o[0] + r * (ex * Math.cos(w) + tx * Math.sin(w)), o[1] + r * (ez * Math.cos(w) + tz * Math.sin(w))]) }
    }
    for (let i = 0; i <= n; i++) pts.push(inward(a1 + ((b1 - a1) * i) / n, slots.from))
    if (slots.round) cap(b1, 1, slots.from)
    for (let i = n; i >= 0; i--) pts.push(inward(a1 + ((b1 - a1) * i) / n, slots.to))
    if (slots.round) cap(a1, -1, slots.to)
    let area = 0
    for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1] }
    out.push({ y, outline: area < 0 ? pts.reverse() : pts })
  }
  for (const side of [1, -1]) {
    const notched = step && side === stepSide
    const end = lengthAt((notched ? step.height : sideCut ? CUT_CURVE[0][1] : 0) + slots.end)
    slots.spans.forEach(([a, b], k) => {
      if (!k) { if (side > 0) add(a, b, 0); return }
      const cut = (lo: number, hi: number, y: number) => side > 0 ? add(Math.max(a, lo), Math.min(b, hi), y) : add(-Math.min(b, hi), -Math.max(a, lo), y)
      cut(0, end, 0)
      if (notched && slots.ledge) cut(lengthAt(step.height - slots.end), lengthAt(slots.end), step.depth)
    })
  }
  return out
}

const masks = new Map<string, Manifold>()
/** The pad's fixed parts: gluing face, bottom edge, hollow, tab and cut-outs. */
function maskFor(M: ManifoldToplevel, d: Design, surf: PadSurface): Manifold {
  const { spec } = surf, tab = d.lower.tab && !!spec.tab
  const key = `${spec.key}|${d.side}|${tab}|${d.notches}`
  const old = masks.get(key)
  if (old) return old
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    M.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])
  /** Extrude a (y, z) outline along x. */
  const prismX = (pts: [number, number][]) =>
    new M.CrossSection([pts]).extrude(24, 0, 0, [1, 1], true).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1])
  let m = box(-12, 12, 0, 14, 0, 16)
  if (tab) {
    const { top, bottom, drop } = spec.tab!
    // an (x, z) outline extruded along y
    const t = new M.CrossSection([[[-top, 0.2], [-top, 0], [-bottom, -drop], [bottom, -drop], [top, 0], [top, 0.2]]])
      .extrude(14).transform([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, spec.dome.d / 2, 0, 1])
    m = m.add(t)
  }
  m = m.subtract(lump(M, surf.grid(150, 140), -spec.wall))
  if (spec.step) {
    const s = d.side === 'left' ? 1 : -1
    m = m.subtract(box(s > 0 ? 0 : -12, s > 0 ? 12 : 0, -1, spec.step.depth, -1, spec.step.height))
  }
  if (spec.sideCut) {
    const pts: [number, number][] = [[-1, -1], [1.9, -1], ...CUT_CURVE.slice().reverse(), [-1, 3.2]] // anticlockwise
    m = m.subtract(prismX(pts))
  }
  if (d.notches) {
    const { slots, sill } = spec, s = d.side === 'left' ? 1 : -1
    const at = (y: number, height: number, outline: [number, number][]) => // an (x, z) outline cut `height` deep from y
      new M.CrossSection([outline]).extrude(height + 1).transform([1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, y - 1, 0, 1])
    for (const { y, outline } of slotOutlines(surf, s)) m = m.subtract(at(y, slots.depth, outline))
    if (sill) m = m.subtract(box(-sill.half, sill.half, 2, sill.out, -1, sill.height))
  }
  m = m.calculateNormals(38)
  masks.set(key, m)
  return m
}

/** Room for accessories: they may hang over the bottom edge, but never into the hollow, the gluing face or the clearance step. */
function gearMask(M: ManifoldToplevel, d: Design, surf: PadSurface): Manifold {
  const { spec } = surf, box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => M.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0])
  let m = box(-14, 14, 0, 16, -5, 18).subtract(lump(M, surf.grid(150, 140), -spec.wall))
  if (spec.step) { const s = d.side === 'left'; m = m.subtract(box(s ? 0 : -14, s ? 14 : 0, -1, spec.step.depth, -6, spec.step.height)) }
  return m
}

/** Things about the accessories worth knowing before printing. */
export function gearWarnings(d: Design): string[] {
  return d.symbols.flatMap((l) => {
    const info = !l.hidden && l.art.kind === 'gear' ? gearInfo(l.art.name) : undefined
    return info && l.size < info.size * GEAR_MIN ? [`${info.label} is small enough that its finest parts may not print.`] : []
  })
}

/** `fuse` joins the accessories on, for downloads; otherwise they are shown as meshes of their own. `ground` gets the sculpted heights they rest on. */
export function buildPad(M: ManifoldToplevel, d: Design, quality: Quality, fields: Fields, { fuse = false, ground }: { fuse?: boolean; ground?: (g: Ground) => void } = {}): BuiltPad {
  const surf = surfaceFor(d)
  const g = surf.grid(...GRID[quality])
  const { h, w, warnings } = computeHeights(d, surf, g, fields)
  ground?.({ surf, g, h })
  let skin = lump(M, g, h, w)
  const fin = crestSolid(M, d, surf)
  if (fin) { const both = skin.add(fin); skin.delete(); fin.delete(); skin = both }
  let cut = skin.intersect(maskFor(M, d, surf))
  skin.delete()
  if (fuse && d.symbols.some((s) => isGear(s.art) && !s.hidden)) {
    const mask = gearMask(M, d, surf)
    for (const part of buildGear(d.symbols.filter((s) => isGear(s.art)), { surf, g, h }, (l) => fields(l.art), fields({ kind: 'gear', name: 'anchor' }), roomOn(surf, d.side), d.side, quality === 'print' ? 0.024 : 0.03, true)) {
      const solid = new M.Manifold(new M.Mesh({ numProp: STRIDE, vertProperties: part.vertices, triVerts: part.triangles }))
      const trimmed = solid.intersect(mask), both = cut.add(trimmed)
      solid.delete(); trimmed.delete(); cut.delete(); cut = both
    }
    mask.delete()
  }
  const status = cut.status()
  if (status !== 'NoError') throw new Error(`Could not build a solid pad (${status})`)
  const parts = cut.decompose()
  let body = cut
  if (parts.length > 1) {
    body = parts.reduce((a, b) => (a.volume() > b.volume() ? a : b))
    if (fuse && cut.volume() - body.volume() > 0.02) warnings.push('Part of an accessory does not touch the pad and was left out.')
  }
  const mesh = body.getMesh(), bb = body.boundingBox()
  const out: BuiltPad = {
    vertices: mesh.vertProperties.slice(), triangles: mesh.triVerts.slice(),
    mergeFrom: mesh.mergeFromVert?.slice() ?? new Uint32Array(), mergeTo: mesh.mergeToVert?.slice() ?? new Uint32Array(),
    volume: body.volume(),
    low: [...bb.min] as V3,
    size: [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]],
    warnings: [...new Set([...warnings, ...gearWarnings(d)])],
  }
  for (const p of parts) p.delete()
  if (parts.length) cut.delete()
  return out
}

/** Which artwork a build still needs. */
export const missingArt = (arts: Art[], has: (key: string) => boolean) => arts.filter((a) => !has(artKey(a)))
