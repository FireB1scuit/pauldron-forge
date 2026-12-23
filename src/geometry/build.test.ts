import Module from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { kitTrim, newDesign, newSymbol, type Design, type PadType } from '../design'
import { reviveDesign } from '../store'
import { surfaceFor } from './surface'
import { buildPad, computeHeights, slotOutlines, type BuiltPad, type Quality } from './build'
import { MASK_N, makeField } from './relief'

let M: Awaited<ReturnType<typeof Module>>
beforeAll(async () => { M = await Module(); M.setup() })

/** A plain 400 px disc stands in for artwork. */
const disc = makeField({
  alpha: Uint8Array.from({ length: MASK_N * MASK_N }, (_, i) =>
    Math.max(0, Math.min(255, (200 - Math.hypot((i % MASK_N) - 256, ((i / MASK_N) | 0) - 256)) * 255))),
})
const build = (d: Design, q: Quality = 'draft') => buildPad(M, d, q, () => disc)

/** Vertices on the hidden side: the gluing face and the hollow. */
function backSide(b: BuiltPad) {
  const out: string[] = []
  for (let i = 0; i < b.vertices.length; i += 9) {
    const [x, y, z, , ny] = b.vertices.slice(i, i + 5)
    if (y < 1e-4 && z > 0.05 && ny < -0.99 && Math.hypot(x, z) < 3) out.push(`${x.toFixed(2)},${z.toFixed(2)}`)
  }
  return out.sort()
}

describe('plain pads match the measured parts', () => {
  // volumes of the printed parts these were measured from; the upper band on the
  // Gravis part also covers the 1 mm rim that is left bare here, 0.3 mm thick and 19 mm long
  const want: [string, PadType, boolean, number[], number][] = [
    ['tacticus', 'tacticus', false, [9.3, 5.4, 8.35], 112.7],
    ['phobos', 'phobos', false, [8.95, 5.4, 8.35], 101.7],
    ['gravis', 'gravis', false, [10.34, 5.48, 9.5], 97.3 - 5.7],
    ['terminator', 'terminator', false, [10.1, 5.68, 10.1], 128.8],
    ['large terminator', 'terminator', true, [11.34, 5.99, 10.29], 157.7],
  ]
  it.each(want)('%s', (_, pad, large, size, volume) => {
    const b = build(kitTrim({ ...newDesign(pad), large }), 'fine')
    b.size.forEach((v, i) => expect(v).toBeCloseTo(size[i], 1))
    expect(Math.abs(b.volume / volume - 1)).toBeLessThan(0.02)
  })
})

describe('blank pads', () => {
  it.each(['tacticus', 'phobos', 'gravis', 'terminator'] as PadType[])('%s starts with no trim on it', (pad) => {
    const d = newDesign(pad), surf = surfaceFor(d)
    expect(computeHeights(d, surf, surf.grid(270, 170), () => disc).h.every((v) => v === 0)).toBe(true)
  })
  it.each(['flat', 'stepped', 'double', 'chain'] as const)('two %s trims are never taller than one', (profile) => {
    const d = newDesign('tacticus'), surf = surfaceFor(d)
    d.upper = { ...d.upper, profile, height: 0.4 }; d.lower = { ...d.lower, profile, height: 0.4 }
    const { h } = computeHeights(d, surf, surf.grid(270, 170), () => disc)
    expect(h.reduce((a, b) => Math.max(a, b), 0)).toBeLessThanOrEqual(0.4001)
  })
})

describe('decoration', () => {
  it('raises a symbol by its height, in the right place', () => {
    const d = newDesign('tacticus')
    const flat = build(d).volume
    d.symbols = [newSymbol({ kind: 'mark', name: 'x' }, { relief: 'flat', height: 0.5, size: 4 })]
    const added = build(d).volume - flat
    expect(added).toBeGreaterThan(Math.PI * 4 * 0.5 * 0.95)
    expect(added).toBeLessThan(Math.PI * 4 * 0.5 * 1.25)
  })
  it('never carves through the wall', () => {
    const d = newDesign('gravis'), blank = build(d).volume
    d.symbols = [newSymbol({ kind: 'mark', name: 'x' }, { relief: 'flat', height: -5 })]
    const b = build(d)
    expect(b.warnings.length).toBe(1)
    // a 5.4 mm disc may only go 0.3 mm deep into the 0.7 mm wall
    const most = Math.PI * 2.7 ** 2 * 0.3
    expect(blank - b.volume).toBeGreaterThan(most * 0.7)
    expect(blank - b.volume).toBeLessThan(most * 1.15)
  })
  it('leaves the gluing face and hollow alone', () => {
    const plain = newDesign('terminator'), busy = structuredClone(plain)
    busy.surface = { ...busy.surface, pattern: 'studs', height: 0.6, scratches: 30, dents: 10 }
    busy.upper = { ...busy.upper, profile: 'bevel', detail: 'hazard', crest: 1.5 }
    busy.symbols = [newSymbol({ kind: 'mark', name: 'x' })]
    expect(backSide(build(busy))).toEqual(backSide(build(plain)))
  })
})

const ALL: [string, PadType, boolean][] = [['tacticus', 'tacticus', false], ['phobos', 'phobos', false], ['gravis', 'gravis', false], ['terminator', 'terminator', false], ['large terminator', 'terminator', true]]

describe('notches in the back edge', () => {
  it.each(ALL)('%s has slots that stay inside the wall', (_, pad, large) => {
    const d = { ...newDesign(pad), large }, surf = surfaceFor(d), { spec } = surf
    const slots = slotOutlines(surf, 1)
    expect(slots.length).toBe({ tacticus: 7, phobos: 5, gravis: 9, terminator: 0 }[pad] || (large ? 6 : slots.length))
    const cut = build({ ...d, notches: false }).volume - build(d).volume, sill = spec.sill ? 1.0 : 0
    expect(cut).toBeGreaterThan(slots.length * 0.05); expect(cut).toBeLessThan(slots.length * 0.5 + sill)
    for (const { outline } of slots) for (const [x, z] of outline) {
      const w = surf.xAt(0, z)
      expect(z > 0.2 && z < spec.dome.h - 0.15 && Math.abs(x) < w - 0.1).toBe(true)
    }
  })
})

it('keeps good colours from a file and ignores bad ones', () => {
  const p = reviveDesign({ ...newDesign(), paint: { panel: '#123456', pattern: '', trim: 'url(x)', metal: { trim: true, panel: 'yes' } } }).paint
  expect([p.panel, p.pattern, p.trim, p.metal.trim, p.metal.panel, p.symbol]).toEqual(['#123456', '', '#c9a24b', true, false, '#e9e4d6'])
})

it('opens designs saved with trim shapes that no longer exist', () => {
  const old = { ...newDesign('gravis'), version: 1 } as unknown as { upper: object; lower: object }
  const d = reviveDesign({ ...old, upper: { ...old.upper, profile: 'rope', width: 1.7 }, lower: { ...old.lower, profile: 'round' } })
  const corners = (c: string, upper: string, version = 2) => reviveDesign({ ...newDesign(), version, corners: c, upper: { profile: upper }, lower: { profile: 'flat' } }).corners
  expect([corners('lower', 'flat'), corners('upper', 'flat'), corners('upper', 'bevel'), corners('upper', 'flat', 3), corners('lower', 'flat', 3)]).toEqual(['joined', 'joined', 'upper', 'upper', 'lower'])
  expect([d.version, d.upper.profile, d.upper.width, d.lower.profile, d.notches]).toEqual([3, 'double', 0.7, 'bevel', true])
})

it('the symbol later in the order lies over the earlier one, and only lifts where it needs to', () => {
  const big = newSymbol({ kind: 'mark', name: 'big' }, { size: 4, height: 0.3 }), small = newSymbol({ kind: 'mark', name: 'small' }, { size: 2.5, height: 0.3, x: 2.6 })
  const base = newDesign(), surf = surfaceFor(base), g = surf.grid(300, 200), h = (symbols: Design['symbols']) => computeHeights({ ...base, symbols }, surf, g, () => disc).h
  const at = (f: Float32Array, x: number) => { const [i, j] = surf.nearest(g, surf.walk(surf.centre, x, 0).p); return f[j * g.nu + i] }
  const over = h([big, small]), under = h([small, big]), alone = h([big])
  expect(at(over, 1.65)).toBeCloseTo(0.6, 2); expect(at(under, 1.65)).toBeCloseTo(0.6, 2) // where they overlap both are up
  expect(at(over, 0.5)).toBeCloseTo(at(alone, 0.5), 4) // the lower one is untouched beyond it
  expect(at(under, 0.9)).toBeCloseTo(0.6, 2); expect(at(over, 2.3)).toBeCloseTo(0.6, 2) // the upper one is level past the overlap
  expect(at(under, -1.8)).toBeLessThan(0.45); expect(Math.max(...over)).toBeLessThan(0.62)
})
