import { describe, expect, it } from 'vitest'
import { newDesign, type Design, type Detail, type PadType } from '../design'
import { computeHeights } from './build'
import { detailPeriod, fitRuns, pieceAt, pieceOf } from './patterns'
import { MASK_N, makeField } from './relief'
import { surfaceFor } from './surface'

const disc = makeField({
  alpha: Uint8Array.from({ length: MASK_N * MASK_N }, (_, i) =>
    Math.max(0, Math.min(255, (200 - Math.hypot((i % MASK_N) - 256, ((i / MASK_N) | 0) - 256)) * 255))),
})
const STEPPED: [string, PadType, boolean][] = [['gravis', 'gravis', false], ['terminator', 'terminator', false], ['large terminator', 'terminator', true]]
const ALL: [string, PadType, boolean][] = [['tacticus', 'tacticus', false], ['phobos', 'phobos', false], ...STEPPED]

describe('trims beside the clearance step', () => {
  it.each(STEPPED)('%s has one even strip all the way round', (_, pad, large) => {
    for (const side of ['left', 'right'] as const) {
      const d: Design = { ...newDesign(pad), large, side }, surf = surfaceFor(d), g = surf.grid(680, 440)
      d.upper = { ...d.upper, profile: 'flat', height: 0.4 }
      const { h } = computeHeights(d, surf, g, () => disc), from = surf.spec.step!.depth, to = from + d.upper.width
      let on = 0
      for (let i = 0; i < h.length; i++) {
        const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]
        if (z < 0.2 || y < 0) continue
        if (y > from + 0.12 && y < to - 0.15) { on++; expect(h[i]).toBeGreaterThan(0.37) }
        if (y < from - 0.35 || y > to + 0.3) expect(h[i]).toBeLessThan(0.002)
      }
      expect(on).toBeGreaterThan(300)
    }
  })
})

describe('corners belong to one trim', () => {
  it.each(ALL)('%s', (_, pad, large) => {
    for (const corners of ['lower', 'upper'] as const) {
      const d: Design = { ...newDesign(pad), large, corners }, surf = surfaceFor(d), g = surf.grid(680, 440)
      d.upper = { ...d.upper, profile: 'flat', height: 0.2 }; d.lower = { ...d.lower, profile: 'flat', height: 0.6 }
      const { h } = computeHeights(d, surf, g, () => disc), from = surf.spec.step?.depth ?? (pad === 'phobos' ? 1.9 : 0)
      let seen = 0
      for (let i = 0; i < h.length; i++) {
        const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]
        if (z < 0.1 || z > d.lower.width - 0.15 || y < from + 0.12 || y > from + d.upper.width - 0.2) continue
        seen++; expect(h[i]).toBeCloseTo(corners === 'lower' ? 0.6 : 0.2, 2)
      }
      expect(seen).toBeGreaterThan(50)
    }
  })
})

describe('matching trims join on the diagonal', () => {
  it.each(ALL)('%s', (_, pad, large) => {
    const d: Design = { ...newDesign(pad), large }, surf = surfaceFor(d), g = surf.grid(680, 440), from = surf.spec.step?.depth ?? 0
    for (const t of [{ profile: 'flat', height: 0.4 }, { profile: 'channel', height: 0.4 }] as const) {
      const w = 1, { h } = computeHeights({ ...d, upper: { ...d.upper, ...t, width: w }, lower: { ...d.lower, ...t, width: w } }, surf, g, () => disc)
      let seen = 0
      for (let i = 0; i < h.length; i++) {
        const y = g.pos[i * 3 + 1] - from, z = g.pos[i * 3 + 2]
        if (pad === 'phobos' || z < 0.12 || y < 0.12 || z > w - 0.15 || y > w - 0.15) continue
        seen++
        // the corner is as deep in as its nearest outer edge, whichever trim that belongs to
        const m = Math.min(y, z)
        if (t.profile === 'flat') expect(h[i]).toBeCloseTo(0.4, 2)
        else if (m > 0.34 && m < 0.66) expect(h[i]).toBeLessThan(0.2)
        else if (m < 0.1) expect(h[i]).toBeGreaterThan(0.3)
      }
      if (pad !== 'phobos') expect(seen).toBeGreaterThan(50)
    }
  })
})

describe('pieces on a trim stay whole', () => {
  it.each(ALL)('%s: separate pieces never reach an edge', (_, pad, large) => {
    for (const extra of [false, true]) {
      const plain: Design = { ...newDesign(pad), large, corners: extra ? 'upper' : 'lower' }, surf = surfaceFor(plain), g = surf.grid(270, 170)
      const more = extra ? { crest: 1.4, crestFrom: 0.33, crestTo: 0.71 } : {}
      plain.upper = { ...plain.upper, profile: 'flat', ...more }; plain.lower = { ...plain.lower, profile: 'flat', plate: extra }
      const a = computeHeights(plain, surf, g, () => disc).h, off = surf.spec.step?.depth ?? 0
      for (const detail of ['rivets', 'bolts', 'spikes', 'squares', 'diamonds', 'icon'] as Detail[]) for (const [size, gap] of [[0.55, 1.7], [2.5, 3.3]]) {
      const t = { detail, detailSize: size, detailGap: gap, detailHeight: 0.4 }
      const b = computeHeights({ ...plain, upper: { ...plain.upper, ...t }, lower: { ...plain.lower, ...t } }, surf, g, () => disc).h
      let over = 0
      for (let i = 0; i < b.length; i++) {
        const y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], add = b[i] - a[i]
        // nothing may hang over the bottom edge or the strip's outer edge
        if (z < -0.12 || y < off - 0.12) over = Math.max(over, Math.abs(add))
      }
      expect(over, `${detail} ${size}`).toBeLessThan(0.06)
      }
    }
  })
  it('running patterns fit a whole number of times', () => {
    for (const kind of ['hazard', 'chevrons', 'meander', 'runes', 'notches', 'chain', 'edge'] as const) for (const len of [1.2, 4.7, 9.3, 21.4]) for (const z of [0.5, 0.9, 2.2]) {
      const w = 1, piece = pieceOf(kind, w), want = kind === 'chain' ? 2.2 : kind === 'edge' ? z : detailPeriod(kind, z)
      for (const f of fitRuns([[3, 3 + len]], want, piece)) {
        const reach = piece.half * f.period
        expect(f.first - reach - piece.lead).toBeGreaterThanOrEqual(3 - 1e-9)
        expect(f.first + f.last * f.period + reach + piece.tail).toBeLessThanOrEqual(3 + len + 1e-9)
        expect(pieceAt([f], f.first, 0)?.q).toBeCloseTo(0)
        expect(pieceAt([f], 3 + len + 0.2, 0)).toBeNull()
      }
    }
  })
})
