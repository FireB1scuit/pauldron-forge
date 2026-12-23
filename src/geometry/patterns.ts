// Surface and trim detail as height functions. Every function returns 0..1;
// the caller multiplies by the chosen height. Coordinates are millimetres along
// the surface: s = round the pad (0 at the centre line), t = up the pad.
// `e` is the edge softness, matched to the mesh so edges never look jagged.
import type { Detail, EdgeCut, Pattern, Profile } from '../design'

export const cov = (d: number, e: number) => { const x = d / e + 0.5; return x <= 0 ? 0 : x >= 1 ? 1 : x }
const fract = (x: number) => x - Math.floor(x)
const mod = (a: number, b: number) => a - b * Math.floor(a / b)
export function hash(x: number, y: number, k = 0) {
  let h = (x | 0) * 374761393 + (y | 0) * 668265263 + (k | 0) * 1274126177
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
function segment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay
  const k = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - ax - k * dx, py - ay - k * dy)
}
const tri = (x: number) => Math.abs(fract(x) - 0.5) * 2 // 1 at whole numbers, 0 halfway

/** Patterns made of separate pieces: each is placed whole, never sliced by an edge. */
export const STAMPED = new Set<Pattern>(['studs', 'spikes', 'rivets', 'icon'])

/** Rows of points for stamped patterns, spaced `gap` apart and staggered. */
export function lattice(gap: number, sMax: number, tMax: number): [number, number][] {
  const out: [number, number][] = []
  const row = gap * 0.866
  const rows = Math.ceil(tMax / row) + 1, cols = Math.ceil(sMax / gap) + 1
  for (let j = 0; j <= rows; j++)
    for (let i = -cols; i <= cols; i++) out.push([(i + (j % 2 ? 0.5 : 0)) * gap, j * row])
  return out
}

/** Height of one stamped piece at (a, b) from its middle; r = its radius. */
export function stamp(kind: Pattern | Detail, a: number, b: number, r: number, e: number): number {
  const d = Math.hypot(a, b)
  switch (kind) {
    case 'studs': case 'rivets': return d >= r ? 0 : Math.sqrt(1 - (d / r) ** 2)
    case 'spikes': return Math.max(0, 1 - Math.max(Math.abs(a), Math.abs(b)) / (r * 0.95))
    case 'diamonds': { const m = (Math.abs(a) + Math.abs(b)) / (r * 1.15); return Math.max(0, Math.min(1, (1 - m) * 2.2)) }
    case 'squares': { const m = r * 0.86 - Math.max(Math.abs(a), Math.abs(b)); return Math.max(0, Math.min(1, m / Math.max(e, r * 0.22) + 0.15)) * cov(m, e) }
    case 'bolts': {
      const q = Math.max(Math.abs(a), Math.abs(a) * 0.5 + Math.abs(b) * 0.866)
      const washer = cov(r - d, e) * 0.35
      return Math.max(washer, cov(r * 0.74 - q, e))
    }
    default: return 0
  }
}

export function patternAt(kind: Pattern, s: number, t: number, z: number, e: number, seed = 1): number {
  // z = cell size
  switch (kind) {
    case 'scales': case 'feathers': {
      const long = kind === 'feathers' ? 1.15 : 0.62
      const row = z * long, R = z * 0.54
      const j0 = Math.floor(t / row)
      for (let j = j0 + 2; j >= j0 - 1; j--) { // the upper rows lie over the lower ones
        const cx = mod(s + (mod(j, 2) ? z / 2 : 0), z) - z / 2
        const cy = t - j * row
        const inR = cy > 0 ? z / 2 - Math.abs(cx) + 0.02 : R - Math.hypot(cx, cy * (kind === 'feathers' ? 0.62 : 1))
        if (cy > row || inR <= 0) continue
        const down = Math.max(0, Math.min(1, (row - cy) / (row + R)))
        let h = 0.25 + 0.75 * down
        if (kind === 'feathers') {
          h -= 0.35 * cov(z * 0.05 - Math.abs(cx), e)
          h -= 0.16 * cov(0.12 - Math.abs(fract((cy + Math.abs(cx) * 0.9) / (z * 0.3)) - 0.5), (e / z) * 3)
        }
        return h * Math.min(1, 0.25 + inR / (z * 0.1))
      }
      return 0
    }
    case 'chainmail': {
      let h = 0
      const row = z * 0.5
      const j0 = Math.round(t / row)
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const cx = mod(s + (mod(j, 2) ? z / 2 : 0), z) - z / 2, cy = t - j * row
        const d = Math.abs(Math.hypot(cx, cy) - z * 0.38), w = z * 0.13
        if (d < w) h = Math.max(h, Math.sqrt(1 - (d / w) ** 2) * (0.75 + 0.25 * Math.sin((cx / z) * 6 + (mod(j, 2) ? 0 : Math.PI))))
      }
      return h
    }
    case 'hex': {
      const w = z, hgt = z * 1.1547
      const ry = hgt * 0.75
      let best = 1e9, second = 1e9
      const j0 = Math.floor(t / ry)
      for (let j = j0 - 1; j <= j0 + 2; j++) {
        const o = mod(j, 2) ? w / 2 : 0
        const i0 = Math.round((s - o) / w)
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          const d = Math.hypot(s - o - i * w, t - j * ry)
          if (d < best) { second = best; best = d } else if (d < second) second = d
        }
      }
      return cov((second - best) / 2 - z * 0.055, Math.max(e, z * 0.06))
    }
    case 'quilt': {
      const u = (s + t * 0.8) / z, v = (s - t * 0.8) / z
      const m = Math.min(1 - tri(u), 1 - tri(v))
      return Math.sqrt(Math.min(1, m * 1.6))
    }
    case 'plates': {
      const row = z * 0.7, j = Math.floor(t / row), w = z * 1.7
      const o = (mod(j, 2) ? 0.5 : 0) * w
      const d = Math.min(w / 2 - Math.abs(mod(s + o, w) - w / 2), row / 2 - Math.abs(mod(t, row) - row / 2))
      return cov(d - z * 0.05, Math.max(e, z * 0.05))
    }
    case 'weave': {
      const u = s / z, v = t / z, a = mod(Math.floor(u) + Math.floor(v), 2) < 1
      const along = a ? fract(u) : fract(v), across = a ? fract(v) : fract(u)
      return Math.sin(Math.PI * across) ** 0.5 * (0.45 + 0.55 * Math.sin(Math.PI * along))
    }
    case 'ribs': return Math.sqrt(Math.max(0, 1 - tri(s / z + 0.5) ** 2 * 1.05)) 
    case 'bands': return Math.sqrt(Math.max(0, 1 - tri(t / z) ** 2 * 1.05))
    case 'hazard': return cov((0.5 - tri((s + t) / (z * 2))) * z * 0.7, e)
    case 'checker': {
      const u = Math.abs(fract(s / (2 * z)) - 0.5) - 0.25, v = Math.abs(fract(t / (2 * z)) - 0.5) - 0.25
      const du = Math.abs(u), dv = Math.abs(v), same = u * v > 0
      return cov((same ? 1 : -1) * Math.min(du, dv) * 2 * z, e)
    }
    case 'circuit': {
      const i0 = Math.floor(s / z), j0 = Math.floor(t / z)
      let line = 1e9, node = 1e9
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
        const x = i * z, y = j * z, r = hash(i, j, seed)
        if (r < 0.42) line = Math.min(line, segment(s, t, x, y, x + z, y))
        else if (r < 0.78) line = Math.min(line, segment(s, t, x, y, x, y + z))
        else if (r < 0.9) line = Math.min(line, segment(s, t, x, y, x + z, y + z))
        if (hash(i, j, seed + 7) < 0.3) node = Math.min(node, Math.hypot(s - x, t - y))
      }
      return Math.max(cov(z * 0.1 - line, e) * 0.75, cov(z * 0.24 - node, e) - cov(z * 0.1 - node, e) * 0.6)
    }
    case 'runes': {
      const w = z * 0.8, i = Math.floor(s / w), j = Math.floor(t / (z * 1.35))
      return rune(s - (i + 0.5) * w, t - (j + 0.5) * z * 1.35, z, hash(i, j, seed), e)
    }
    case 'cracks': case 'hammered': {
      const i0 = Math.floor(s / z), j0 = Math.floor(t / z)
      let a = 1e9, b = 1e9
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
        const d = Math.hypot(s - (i + 0.15 + 0.7 * hash(i, j, seed)) * z, t - (j + 0.15 + 0.7 * hash(i, j, seed + 3)) * z)
        if (d < a) { b = a; a = d } else if (d < b) b = d
      }
      return kind === 'cracks' ? cov((b - a) / 2 - z * 0.035, Math.max(e, z * 0.05)) : Math.min(1, (a / (z * 0.75)) ** 2)
    }
    // whole-pad layouts; t is measured from the middle of the panel here
    case 'halved': return cov(-s, e)
    case 'quartered': return cov((s * t > 0 ? 1 : -1) * Math.min(Math.abs(s), Math.abs(t)), e)
    case 'pale': return cov(z / 2 - Math.abs(s), e)
    case 'bend': return cov(z / 2 - Math.abs(s + t) * 0.7071, e)
    case 'saltire': return cov(z / 2 - Math.min(Math.abs(s + t), Math.abs(s - t)) * 0.7071, e)
    case 'chevron': return cov(z / 2 - Math.abs(t + Math.abs(s) * 0.8 - 0.8) * 0.78, e)
    default: return 0
  }
}
export const LAYOUTS = new Set<Pattern>(['halved', 'quartered', 'pale', 'bend', 'saltire', 'chevron'])

/** A made-up angular glyph, centred on (0,0) and about z tall. */
function rune(x: number, y: number, z: number, r: number, e: number) {
  const h = z * 0.5, w = z * 0.22
  const pick = (k: number) => Math.floor(hash(Math.floor(r * 1e6), k) * 5)
  const side = r < 0.5 ? -w : w
  let d = segment(x, y, side, -h, side, h)
  const ys = [-h, -h / 2, 0, h / 2, h]
  for (let k = 0; k < 2; k++) d = Math.min(d, segment(x, y, side, ys[pick(k)], -side, ys[pick(k + 5)]))
  if (r * 10 % 1 > 0.6) d = Math.min(d, segment(x, y, -side, ys[pick(8)], -side, ys[Math.min(4, pick(8) + 2)]))
  return cov(z * 0.075 - d, e)
}

/** Cross-section of the trim: q = 0 at the pad's edge, 1 at the panel. */
export function profileAt(p: Profile, q: number, w: number, e: number): number {
  if (q < 0) q = 0
  if (q > 1) q = 1
  const m = Math.min(q, 1 - q)
  switch (p) {
    case 'none': return 0
    case 'bevel': return Math.min(1, 0.35 + (m / 0.26) * 0.65)
    case 'stepped': return 0.5 + 0.5 * cov((0.6 - q) * w, e)
    case 'channel': return 1 - 0.6 * cov((0.27 - Math.abs(q - 0.5)) * w, e)
    case 'double': { const b = Math.max(0, 1 - ((m - 0.19) / 0.19) ** 2); return 0.35 + 0.65 * Math.sqrt(b) }
    default: return 1
  }
}

/** Extra trim width at distance s along it, for shaped inner edges. */
export function edgeAt(k: EdgeCut, s: number, size: number): number {
  const f = fract(s / size + 0.5) - 0.5 // -0.5..0.5, 0 at the centre of a piece
  switch (k) {
    case 'crenel': return Math.abs(f) < 0.25 ? 1 : 0
    case 'teeth': return 1 - Math.abs(f) * 2
    case 'scallop': return Math.sqrt(Math.max(0, 1 - (f * 2) ** 2))
    default: return 0
  }
}

export const STAMP_DETAILS = new Set<Detail>(['rivets', 'bolts', 'spikes', 'squares', 'diamonds', 'icon'])

/** A chain filling a trim w wide. y = distance from its centre line; a face-on link sits at s = 0. */
export function chainAt(s: number, y: number, w: number, period: number, joined = true): number {
  const L = period, r = w * 0.48, bar = r * 0.36
  const f = mod(s + L / 2, L) - L / 2 // face-on link in the middle, edge-on links between
  const ax = Math.max(0, Math.abs(f) - (L * 0.36 - r))
  const ring = Math.abs(Math.hypot(ax, y) - (r - bar))
  const face = ring < bar ? Math.sqrt(1 - (ring / bar) ** 2) * 0.72 : 0
  if (!joined) return face // the open end of a chain
  const eo = Math.hypot(Math.max(0, L / 2 - Math.abs(f) - L * 0.12), y)
  return Math.max(face, eo < bar * 1.05 ? Math.sqrt(1 - (eo / (bar * 1.05)) ** 2) : 0)
}
export const chainPeriod = (w: number) => w * 2.2

/** Running decoration. y = distance from the trim's centre line, w = trim width, z = detail size. */
export function detailAt(kind: Detail, s: number, y: number, w: number, z: number, e: number): number {
  const half = w / 2
  switch (kind) {
    case 'hazard': return cov((0.5 - tri((s + y) / (z * 1.6))) * z * 0.56, e) * cov(half * 0.84 - Math.abs(y), e)
    case 'chevrons': return cov((0.42 - tri((s + Math.abs(y) * 1.1) / (z * 1.3))) * z * 0.5, e) * cov(half * 0.84 - Math.abs(y), e)
    case 'notches': return cov((0.3 - tri(s / z + 0.5)) * z * 0.5, e) * cov(half * 0.7 - Math.abs(y), e)
    case 'meander': {
      const h = half * 0.72, c = z * 1.7, f = mod(s, c) - c / 2, u = c * 0.25
      let d = Math.min(segment(f, y, -c / 2, -h, -u * 1.0, -h), segment(f, y, -u, -h, -u, h), segment(f, y, -u, h, u, h))
      d = Math.min(d, segment(f, y, u, h, u, -h * 0.05), segment(f, y, u, -h * 0.05, 0, -h * 0.05))
      d = Math.min(d, segment(f, y, u * 1.0, -h, c / 2, -h), segment(f, y, -u, -h, u, -h))
      return cov(Math.min(z * 0.11, half * 0.16) - d, e)
    }
    case 'runes': {
      const c = z * 0.95, i = Math.floor(s / c)
      return rune(s - (i + 0.5) * c, y, Math.min(z * 1.1, w * 0.72), hash(i, 11), e)
    }
    default: return 0
  }
}
/** Length of one repeat, so running decoration can be fitted a whole number of times. */
export const detailPeriod = (k: Detail, z: number) =>
  ({ hazard: z * 1.6, chevrons: z * 1.3, notches: z, meander: z * 1.7, runes: z * 0.95 } as Record<string, number>)[k] ?? z

// ------------------------------------------------- fitting whole pieces to a run

/** A stretch of trim that decoration may use, as distances along it. */
export type Run = [number, number]

/** How one piece sits in its repeat: it fills `half` of the period either side of its middle, plus any slant. */
interface Piece { lead: number; tail: number; half: number; slant: (y: number) => number }
const CELL: Piece = { lead: 0, tail: 0, half: 0.5, slant: () => 0 }
export function pieceOf(kind: Detail | 'chain' | 'edge', w: number): Piece {
  switch (kind) {
    case 'hazard': return { lead: w * 0.42, tail: w * 0.42, half: 0.25, slant: (y) => y }
    case 'chevrons': return { lead: w * 0.462, tail: 0, half: 0.21, slant: (y) => Math.abs(y) * 1.1 }
    case 'chain': return { ...CELL, half: 0.36 }
    default: return CELL
  }
}

export interface Fit { from: number; to: number; first: number; period: number; last: number; piece: Piece }
/** Spread whole pieces over each run by stretching the spacing a little. A run too short for one piece stays plain. */
export function fitRuns(runs: Run[], want: number, piece: Piece): Fit[] {
  const out: Fit[] = []
  for (const [from, to] of runs) {
    const room = to - from - piece.lead - piece.tail
    const last = Math.max(0, Math.round(room / want - 2 * piece.half))
    const period = Math.min(want * 1.35, room / (last + 2 * piece.half))
    if (period < want * 0.62) continue
    const used = period * (last + 2 * piece.half)
    out.push({ from, to, first: from + piece.lead + (room - used) / 2 + piece.half * period, period, last, piece })
  }
  return out
}
/** Distance from the first piece's middle, or null where no whole piece fits. */
export function pieceAt(fits: Fit[], s: number, y: number): { fit: Fit; q: number } | null {
  for (const fit of fits) {
    if (s < fit.from - 0.05 || s > fit.to + 0.05) continue
    const q = s - fit.first, k = q + fit.piece.slant(y), spare = fit.period * (0.5 - fit.piece.half) * 0.5
    return k < -fit.piece.half * fit.period - spare || k > (fit.last + fit.piece.half) * fit.period + spare ? null : { fit, q }
  }
  return null
}

/** How far a separate piece of radius 1 reaches across the trim. */
export const reachOf = (k: Detail) => ({ spikes: 0.95, diamonds: 1.15, squares: 0.86 } as Record<string, number>)[k] ?? 1
