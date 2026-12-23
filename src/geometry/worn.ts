// Accessories: small sculpts laid over the finished pad, and runs (chains, belts…) that cross it.
// Each is a mesh of its own, so moving one never rebuilds the pad; downloads fuse them into it.
import { gearInfo, type GearInfo } from '../art/gear'
import { runInfo, type Design, type SymbolLayer } from '../design'
import { cov } from './patterns'
import { ART_PX, MASK_N, sample, type ArtField } from './relief'
import { clamp, localCoords, type Frame, type Grid, type PadSurface } from './surface'

/** x y z, normal, the material as three bits, then how deep in a recess it is (0..1). */
export const GEAR_STRIDE = 10
export interface GearMesh { id: string; vertices: Float32Array; triangles: Uint32Array; volume: number }
/** The pad an accessory rests on: heights over the dome, as sculpted. */
export interface Ground { surf: PadSurface; g: Grid; h: Float32Array }
type Room = (x: number, y: number, z: number) => number

const mod = (a: number, b: number) => a - b * Math.floor(a / b)

/** How far a run hangs away from the straight line at distance a along it. */
export const bow = (l: Pick<SymbolLayer, 'sag'>, a: number) => l.sag * (a / 4) ** 2
/** Length along the bowed line from its middle. */
function arc(sag: number, a: number) {
  const k = sag / 8 // slope per mm
  if (Math.abs(k) < 1e-4) return a
  const u = k * a
  return (u * Math.sqrt(1 + u * u) + Math.asinh(u)) / (2 * k)
}

/** Artwork axes to the frame's own right and up. */
function turned(l: Pick<SymbolLayer, 'rotation'>, a: number, b: number): [number, number] {
  const r = (l.rotation * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
  return [a * c + b * s, -a * s + b * c]
}

/** Across the bolt that ends a run, mm. */
export const boltSize = (g: GearInfo, l: Pick<SymbolLayer, 'size'>) => Math.min(1.5, g.size * 0.6 + 0.6) * (l.size / g.size)

/** How far along a run stays on the pad, `margin` clear of its edges, each way from its middle. */
export function runSpan(surf: PadSurface, frame: Frame, l: SymbolLayer, room: Room, margin: number): [number, number] {
  const g = runInfo(l.art), cord = g ? (g.cord ?? 0) * (l.size / g.size) * (l.flip ? -1 : 1) : 0
  const reach = (dir: number) => {
    let last = 0
    for (let a = 0.15; a < 12; a += 0.15) {
      const x = dir * a, [u, v] = turned(l, x, bow(l, x) + cord), q = surf.walk(frame, u, v), [p1, p2] = localCoords(frame, q.p, q.n)
      if (Math.hypot(p1 - u, p2 - v) > 0.05 || room(...q.p) < margin) break
      last = a
    }
    return dir * last
  }
  const [a, b] = [reach(-1), reach(1)]
  return l.bolted ? [a * l.reach, b * l.reach] : [a, b]
}

/** A patch of the pad to sculpt on: where its own (a, b) axes run, and what stands at each spot. */
interface Patch {
  a0: number; a1: number; b0: number; b1: number
  at: (a: number, b: number) => Frame
  /** Map position and mm inside the outline. */
  look: (a: number, b: number) => [number, number, number]
  field: ArtField
  up: number
  /** Set for something that keeps its own shape: the plane it lies on. */
  flat?: Frame
}

function patchesFor(l: SymbolLayer, surf: PadSurface, room: Room, field: ArtField, bolt: ArtField | undefined): Patch[] {
  const frame = surf.walk(surf.centre, l.x, l.y), info = l.art.kind === 'gear' ? gearInfo(l.art.name) : undefined
  const piece = (f: Frame, art: ArtField, size: number, up: number, stretch = 1, flip = false, rigid = false): Patch => {
    const mm = size / ART_PX, ha = art.halfW * mm * stretch + 0.12, hb = art.halfH * mm + 0.12, thin = mm * Math.min(1, stretch)
    return {
      a0: -ha, a1: ha, b0: -hb, b1: hb, field: art, up, flat: rigid ? f : undefined,
      at: (a, b) => {
        const [u, v] = turned(l, a, b)
        return rigid ? { ...f, p: [0, 1, 2].map((k) => f.p[k] + f.right[k] * u + f.up[k] * v) as Frame['p'] } : surf.walk(f, u, v)
      },
      look: (a, b) => { const u = (flip ? -a : a) / stretch / mm + MASK_N / 2, v = MASK_N / 2 - b / mm; return [u, v, sample(art.dist, u, v) * thin] },
    }
  }
  if (!info?.period) {
    const deep = info ? info.tall / info.size : l.art.kind === 'model' ? l.art.tall : 0.3
    return [piece(frame, field, l.size, deep * l.size * l.height, l.stretch, l.flip, l.rigid)]
  }
  const k = l.size / info.size, mm = (info.px! / 2) * k, dia = boltSize(info, l), tile = info.period * k
  const [from, to] = runSpan(surf, frame, l, room, l.bolted ? dia / 2 + 0.2 : -0.15), s0 = arc(l.sag, from), s1 = arc(l.sag, to)
  if (to - from < 0.5) return []
  // whole repeats only between bolts, stretched a little to fit
  const period = l.bolted ? (s1 - s0) / Math.max(1, Math.round((s1 - s0) / tile)) : tile, half = l.size / 2 + 0.06
  const run: Patch = {
    a0: from, a1: to, b0: -half, b1: half, field, up: info.tall * k * l.height,
    at: (a, y) => { const m = (l.sag * a) / 8, r = Math.sqrt(1 + m * m); return surf.walk(frame, ...turned(l, a - (m * y) / r, bow(l, a) + y / r)) },
    look: (a, y) => {
      const s = arc(l.sag, a), q = l.bolted ? mod((s - s0) / period, 1) - 0.5 : mod(s / tile + 0.5, 1) - 0.5
      const u = (q * tile) / mm + MASK_N / 2, v = MASK_N / 2 - (l.flip ? -y : y) / mm
      return [u, v, sample(field.dist, u, v) * mm]
    },
  }
  if (!l.bolted || !bolt) return [run]
  const cord = (info.cord ?? 0) * k * (l.flip ? -1 : 1)
  return [run, ...[from, to].map((x) => piece(surf.walk(frame, ...turned(l, x, bow(l, x) + cord)), bolt, dia, run.up * 1.08 + 0.03))]
}

/** How high the pad stands above (or falls below) a plane, over a patch of it; -99 where there is no pad. */
function relief(f: Frame, on: Ground, room: Room, r: number) {
  const { g, h } = on, step = 0.05, N = Math.ceil((2 * r) / step) + 1, map = new Float32Array(N * N).fill(-99)
  const q = new Float32Array(g.nu * g.nv * 3), ok = new Uint8Array(g.nu * g.nv)
  for (let i = 0; i < ok.length; i++) {
    const p = [0, 1, 2].map((k) => g.pos[i * 3 + k] + g.nrm[i * 3 + k] * h[i] - f.p[k]), dot = (v: ArrayLike<number>) => p[0] * v[0] + p[1] * v[1] + p[2] * v[2]
    const a = dot(f.right), b = dot(f.up)
    if (Math.abs(a) > r + 0.2 || Math.abs(b) > r + 0.2 || room(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]) < 0) continue
    q[i * 3] = (a + r) / step; q[i * 3 + 1] = (b + r) / step; q[i * 3 + 2] = dot(f.n); ok[i] = 1
  }
  const tri = (a: number, b: number, c: number) => {
    if (!ok[a] || !ok[b] || !ok[c]) return
    const ax = q[a * 3], ay = q[a * 3 + 1], bx = q[b * 3], by = q[b * 3 + 1], cx = q[c * 3], cy = q[c * 3 + 1], det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (Math.abs(det) < 1e-9) return
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= Math.min(N - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); x <= Math.min(N - 1, Math.max(ax, bx, cx)); x++) {
      const s = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det, t = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det
      if (s < -1e-4 || t < -1e-4 || s + t > 1.0002) continue
      const z = q[a * 3 + 2] * (1 - s - t) + q[b * 3 + 2] * s + q[c * 3 + 2] * t
      if (z > map[y * N + x]) map[y * N + x] = z
    }
  }
  for (let j = 0; j < g.nv - 1; j++) for (let i = 0; i < g.nu - 1; i++) { const o = j * g.nu + i; tri(o, o + 1, o + g.nu + 1); tri(o, o + g.nu + 1, o + g.nu) }
  return (u: number, v: number) => {
    const x = clamp((u + r) / step, 0, N - 1.001), y = clamp((v + r) / step, 0, N - 1.001), i = x | 0, j = y | 0, s = x - i, t = y - j, o = j * N + i
    const near = map[(t < 0.5 ? j : j + 1) * N + (s < 0.5 ? i : i + 1)], c = [map[o], map[o + 1], map[o + N], map[o + N + 1]]
    return c.some((z) => z < -90) ? near : (c[0] * (1 - s) + c[1] * s) * (1 - t) + (c[2] * (1 - s) + c[3] * s) * t
  }
}

/** Average over a square, r points each way. */
function blur(src: Float32Array, na: number, nb: number, r: number) {
  let a: Float32Array = src
  for (const [len, m, st, sm] of [[na, nb, 1, na], [nb, na, na, 1]]) {
    const out = new Float32Array(src.length)
    for (let b = 0; b < m; b++) {
      let s = 0, t = 0
      for (let k = 0; k < Math.min(len, r); k++) { s += a[b * sm + k * st]; t++ }
      for (let k = 0; k < len; k++) {
        if (k + r < len) { s += a[b * sm + (k + r) * st]; t++ }
        if (k - r - 1 >= 0) { s -= a[b * sm + (k - r - 1) * st]; t-- }
        out[b * sm + k * st] = s / t
      }
    }
    a = out
  }
  return a
}

const EVERY = 6 // the dome is worked out at every sixth point and filled in between
/** Sculpt one patch as a closed solid whose underside is buried in the pad. */
function sculpt(p: Patch, l: SymbolLayer, on: Ground, room: Room, cell: number, edgeY: (x: number, z: number) => number, shell: boolean) {
  const { surf, g, h } = on
  cell = Math.max(cell, Math.sqrt(((p.a1 - p.a0) * (p.b1 - p.b0)) / 120000))
  const na = Math.max(3, Math.ceil((p.a1 - p.a0) / cell) + 1), nb = Math.max(3, Math.ceil((p.b1 - p.b0) / cell) + 1), n = na * nb
  const da = (p.a1 - p.a0) / (na - 1), db = (p.b1 - p.b0) / (nb - 1), e = Math.max(da, db) * 2.2

  // what stands where
  const cover = new Float32Array(n), rise = new Float32Array(n), what = new Uint8Array(n)
  for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) {
    const [u, v, d] = p.look(p.a0 + i * da, p.b0 + j * db)
    if (d < -e) continue
    const z = sample(p.field.lum!, u, v) * p.up - (p.flat ? 0 : l.sink)
    if (z <= 0) continue
    cover[o] = cov(Math.min(d, z * 0.7), e); rise[o] = z
    what[o] = p.field.mat ? p.field.mat[clamp(Math.round(v), 0, MASK_N - 1) * MASK_N + clamp(Math.round(u), 0, MASK_N - 1)] : 2
  }
  // the cells it needs, with corners that only touch joined up so the solid is sound
  const ca = na - 1, cb = nb - 1, cells = new Uint8Array(ca * cb)
  for (let j = 0; j < cb; j++) for (let i = 0; i < ca; i++) { const o = j * na + i; if (cover[o] > 0 || cover[o + 1] > 0 || cover[o + na] > 0 || cover[o + na + 1] > 0) cells[j * ca + i] = 1 }
  for (let again = true; again;) {
    again = false
    for (let j = 0; j < cb - 1; j++) for (let i = 0; i < ca - 1; i++) {
      const o = j * ca + i, a = cells[o], b = cells[o + 1], c = cells[o + ca], d = cells[o + ca + 1]
      if (a && d && !b && !c) { cells[o + 1] = 1; again = true } else if (b && c && !a && !d) { cells[o] = 1; again = true }
    }
  }

  // the dome under it
  const wa = Math.ceil((na - 1) / EVERY) + 1, wb = Math.ceil((nb - 1) / EVERY) + 1, dome = new Float32Array(wa * wb * 6)
  for (let j = 0; j < wb; j++) for (let i = 0; i < wa; i++) {
    const f = p.at(p.a0 + i * EVERY * da, p.b0 + j * EVERY * db)
    for (let k = 0; k < 3; k++) { dome[(j * wa + i) * 6 + k] = f.p[k]; dome[(j * wa + i) * 6 + 3 + k] = f.n[k] }
  }
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), base = new Float32Array(n)
  for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) {
    const x = i / EVERY, y = j / EVERY, ci = Math.min(wa - 2, x | 0), cj = Math.min(wb - 2, y | 0), u = x - ci, v = y - cj, q = (cj * wa + ci) * 6
    for (let k = 0; k < 6; k++) {
      const r = (dome[q + k] * (1 - u) + dome[q + 6 + k] * u) * (1 - v) + (dome[q + wa * 6 + k] * (1 - u) + dome[q + wa * 6 + 6 + k] * u) * v
      if (k < 3) pos[o * 3 + k] = r; else nrm[o * 3 + k - 3] = r
    }
    if (!p.flat && (cover[o] > 0 || (i && cover[o - 1] > 0) || (i < na - 1 && cover[o + 1] > 0) || (j && cover[o - na] > 0) || (j < nb - 1 && cover[o + na] > 0))) {
      const [gi, gj] = surf.nearest(g, [pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]])
      base[o] = h[gj * g.nu + gi]
    }
  }

  // something rigid settles into the pad a little, and is filled in behind where the pad curves away.
  // Where it hangs clear of the pad, or far above it, it has a flat back of its own.
  const seat = new Float32Array(n), back = new Float32Array(n)
  let rests = 0
  if (p.flat) {
    const under = relief(p.flat, on, room, Math.hypot(Math.max(-p.a0, p.a1), Math.max(-p.b0, p.b1)) + 0.1), seen: number[] = [], there = new Float32Array(n)
    for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) {
      seat[o] = under(...turned(l, p.a0 + i * da, p.b0 + j * db)); there[o] = +(seat[o] > -90)
      if (cover[o] > 0.5 && there[o]) seen.push(seat[o])
    }
    seen.sort((a, b) => a - b)
    const high = seen.length ? seen[Math.floor(seen.length * 0.98)] : 0, low = seen.length ? seen[Math.floor(seen.length * 0.15)] : 0
    rests = high - Math.min(0.35 * p.up, 0.6 * (high - low)) - l.sink
    const near = blur(there, na, nb, Math.round(0.25 / da))
    for (let o = 0; o < n; o++) { back[o] = Math.min(rests - 0.05, Math.max(seat[o] - 0.1, rests - 0.3 - 0.6 * near[o])); base[o] = Math.max(seat[o], back[o]) }
  }

  // anything else rests on the highest thing under each part of it, smoothed over the way cloth would follow it
  const B = p.flat ? Math.max(na, nb) : 4, ga = Math.ceil(na / B), gb = Math.ceil(nb / B), R = Math.max(1, Math.round(0.28 / (B * da)))
  let rest = new Float32Array(ga * gb).fill(-9), weight = new Float32Array(ga * gb)
  for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) if (cover[o] > 0) { const q = ((j / B) | 0) * ga + ((i / B) | 0); weight[q] = 1; if (base[o] > rest[q]) rest[q] = base[o] }
  const lanes = (f: (at: (k: number) => number, len: number) => void) => {
    for (let b = 0; b < gb; b++) f((k) => b * ga + k, ga)
    for (let a = 0; a < ga; a++) f((k) => k * ga + a, gb)
  }
  lanes((at, len) => {
    const old = Array.from({ length: len }, (_, k) => rest[at(k)])
    for (let k = 0; k < len; k++) { let top = -9; for (let q = Math.max(0, k - R); q <= Math.min(len - 1, k + R); q++) if (old[q] > top) top = old[q]; rest[at(k)] = top }
  })
  for (let q = 0; q < rest.length; q++) if (!weight[q]) rest[q] = 0
  for (let pass = 0; pass < 2; pass++) lanes((at, len) => {
    const s = Array.from({ length: len }, (_, k) => rest[at(k)]), t = Array.from({ length: len }, (_, k) => weight[at(k)])
    for (let k = 0; k < len; k++) { let x = 0, y = 0; for (let q = Math.max(0, k - R); q <= Math.min(len - 1, k + R); q++) { x += s[q]; y += t[q] } rest[at(k)] = x; weight[at(k)] = y }
  })
  const top = new Float32Array(n), face = new Float32Array(n) // with and without the walls at its edge
  for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) {
    const low = p.flat ? back[o] : base[o] - 0.1
    if (cover[o] <= 0) { top[o] = low; continue }
    if (p.flat) { face[o] = rests + rise[o]; top[o] = low + (face[o] - low) * cover[o]; continue }
    const x = clamp((i + 0.5) / B - 0.5, 0, ga - 1), y = clamp((j + 0.5) / B - 0.5, 0, gb - 1), ci = Math.min(Math.max(0, ga - 2), x | 0), cj = Math.min(Math.max(0, gb - 2), y | 0), u = x - ci, v = y - cj
    let s = 0, t = 0
    for (const [q, k] of [[cj * ga + ci, (1 - u) * (1 - v)], [cj * ga + Math.min(ga - 1, ci + 1), u * (1 - v)], [Math.min(gb - 1, cj + 1) * ga + ci, (1 - u) * v], [Math.min(gb - 1, cj + 1) * ga + Math.min(ga - 1, ci + 1), u * v]]) { s += rest[q] * k; t += weight[q] * k }
    face[o] = Math.max(base[o], (t > 0 ? s / t : base[o]) + rise[o])
    top[o] = low + (face[o] - low) * cover[o]
  }
  const smooth = top.slice()
  for (let j = 1; j < nb - 1; j++) for (let i = 1; i < na - 1; i++) {
    const o = j * na + i
    if (cover[o] > 0) smooth[o] = (4 * top[o] + 2 * (top[o - 1] + top[o + 1] + top[o - na] + top[o + na]) + top[o - na - 1] + top[o - na + 1] + top[o + na - 1] + top[o + na + 1]) / 16
  }

  // material borders softened a little, and recesses shaded as if with a wash of ink
  const bits: Float32Array[] = [0, 1, 2].map((k) => Float32Array.from(what, (m) => (m >> k) & 1)), ink = new Float32Array(n)
  const box = (src: Float32Array, r: number) => blur(src, na, nb, r)
  if (!shell) {
    const inside = Float32Array.from(cover, (c) => +(c > 0))
    for (let k = 0; k < 3; k++) bits[k] = box(bits[k], 1)
    for (const mm of [0.07, 0.2]) { // compared with its surroundings, near and a little further off
      const r = Math.max(1, Math.round(mm / da)), a = box(box(face, r), r), w = box(box(inside, r), r)
      for (let o = 0; o < n; o++) if (inside[o]) ink[o] += Math.max(0, a[o] / Math.max(w[o], 1e-3) - face[o]) / (mm * 1.6)
    }
  }

  // mesh: the sculpted face, an underside, and a skirt between them
  const id = new Int32Array(n).fill(-1)
  let count = 0
  for (let j = 0; j < cb; j++) for (let i = 0; i < ca; i++) if (cells[j * ca + i]) for (const o of [j * na + i, j * na + i + 1, (j + 1) * na + i, (j + 1) * na + i + 1]) if (id[o] < 0) id[o] = count++
  const S = shell ? 9 : GEAR_STRIDE, V = new Float32Array(count * 2 * S), T: number[] = [], P = new Float32Array(n * 3)
  let volume = 0
  for (let o = 0; o < n; o++) for (let k = 0; k < 3; k++) P[o * 3 + k] = pos[o * 3 + k] + smooth[o] * nrm[o * 3 + k]
  for (let j = 0, o = 0; j < nb; j++) for (let i = 0; i < na; i++, o++) {
    if (id[o] < 0) continue
    const l = (i ? o - 1 : o) * 3, r = (i < na - 1 ? o + 1 : o) * 3, d = (j ? o - na : o) * 3, u = (j < nb - 1 ? o + na : o) * 3, q = id[o] * S, w = (id[o] + count) * S
    const ax = P[r] - P[l], ay = P[r + 1] - P[l + 1], az = P[r + 2] - P[l + 2], bx = P[u] - P[d], by = P[u + 1] - P[d + 1], bz = P[u + 2] - P[d + 2]
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = 1 / (Math.hypot(x, y, z) || 1), under = p.flat ? back[o] - (seat[o] > -90 ? 0.2 : 0.04) : Math.min(0, base[o]) - 0.3
    V[q + 3] = x * s; V[q + 4] = y * s; V[q + 5] = z * s
    for (let k = 0; k < 3; k++) {
      V[q + k] = P[o * 3 + k]; V[w + k] = pos[o * 3 + k] + under * nrm[o * 3 + k]; V[w + 3 + k] = -nrm[o * 3 + k]
      V[q + 6 + k] = V[w + 6 + k] = bits[k][o]
    }
    if (!shell) V[q + 9] = Math.min(1, ink[o])
    if (!shell) for (const c of [q, w]) V[c + 1] = Math.max(V[c + 1], edgeY(V[c], V[c + 2])) // downloads are cut properly instead
    if (cover[o] > 0) volume += Math.max(0, smooth[o] - base[o]) * da * db
  }
  for (let j = 0; j < cb; j++) for (let i = 0; i < ca; i++) {
    if (!cells[j * ca + i]) continue
    const o = j * na + i, a = id[o], b = id[o + 1], c = id[o + na], d = id[o + na + 1], k = count
    // split along the flatter diagonal so crisp edges stay crisp
    if (Math.abs(smooth[o] - smooth[o + na + 1]) <= Math.abs(smooth[o + 1] - smooth[o + na])) T.push(a, b, d, a, d, c, a + k, d + k, b + k, a + k, c + k, d + k)
    else T.push(a, b, c, b, d, c, a + k, c + k, b + k, b + k, c + k, d + k)
    const wall = (p: number, q: number) => T.push(p, p + k, q + k, p, q + k, q)
    if (!j || !cells[(j - 1) * ca + i]) wall(a, b)
    if (i === ca - 1 || !cells[j * ca + i + 1]) wall(b, d)
    if (j === cb - 1 || !cells[(j + 1) * ca + i]) wall(d, c)
    if (!i || !cells[j * ca + i - 1]) wall(c, a)
  }
  // its height, so whatever is added next can rest on top of it
  const tops: [number, number][] = []
  for (let o = 0; o < n; o++) if (cover[o] > 0.5) {
    const [gi, gj] = surf.nearest(g, [pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]]), q = gj * g.nu + gi
    if (p.flat) { // measured from the dome, for whatever is laid over it
      const d = [0, 1, 2].map((k) => P[o * 3 + k] - g.pos[q * 3 + k]), z = d[0] * g.nrm[q * 3] + d[1] * g.nrm[q * 3 + 1] + d[2] * g.nrm[q * 3 + 2]
      if (z > h[q] && Math.hypot(...d) < z + 0.1) tops.push([q, z])
    } else if (smooth[o] > h[q]) tops.push([q, smooth[o]])
  }
  return { vertices: V, triangles: Uint32Array.from(T), volume, tops }
}

/** Build every accessory of a design on its pad, each resting on the ones before it. */
export function buildGear(layers: SymbolLayer[], ground: Ground, fields: (l: SymbolLayer) => ArtField | undefined, bolt: ArtField | undefined, room: Room, side: Design['side'], cell = 0.034, shell = false): GearMesh[] {
  const on = { ...ground, h: ground.h.slice() }, st = ground.surf.spec.step, stepSide = side === 'left' ? 1 : -1
  const edgeY = (x: number, z: number) => (st && z < st.height && x * stepSide > 0 ? st.depth : 0)
  const out: GearMesh[] = []
  for (const l of layers) {
    const field = !l.hidden && fields(l)
    if (!field) continue
    // a chain and its bolts all rest on the pad, not on each other
    const parts = patchesFor(l, on.surf, room, field, bolt).map((p) => sculpt(p, l, on, room, cell, edgeY, shell))
    for (const { tops, ...m } of parts) {
      if (m.triangles.length) out.push({ id: l.id, ...m })
      for (const [q, z] of tops) if (z > on.h[q]) on.h[q] = z
    }
  }
  return out
}
