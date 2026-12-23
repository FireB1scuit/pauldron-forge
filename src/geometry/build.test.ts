import Module from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { newDesign, newSymbol, type Design, type PadType } from '../design'
import { buildPad, type BuiltPad, type Quality } from './build'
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
  const want: [string, PadType, boolean, number[], number][] = [
    ['tacticus', 'tacticus', false, [9.3, 5.4, 8.35], 116.6],
    ['phobos', 'phobos', false, [8.95, 5.4, 8.35], 104.8],
    ['gravis', 'gravis', false, [10.34, 5.48, 9.5], 96.4],
    ['terminator', 'terminator', false, [10.1, 5.68, 10.1], 131.3],
    ['large terminator', 'terminator', true, [11.34, 5.99, 10.29], 160.3],
  ]
  it.each(want)('%s', (_, pad, large, size, volume) => {
    const b = build({ ...newDesign(pad), large }, 'fine')
    b.size.forEach((v, i) => expect(v).toBeCloseTo(size[i], 1))
    expect(Math.abs(b.volume / volume - 1)).toBeLessThan(0.02)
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
    const d = newDesign('gravis')
    d.symbols = [newSymbol({ kind: 'mark', name: 'x' }, { relief: 'flat', height: -5 })]
    const b = build(d)
    expect(b.warnings.length).toBe(1)
    expect(b.volume).toBeGreaterThan(80)
  })
  it('leaves the gluing face and hollow alone', () => {
    const plain = newDesign('terminator'), busy = structuredClone(plain)
    busy.surface = { ...busy.surface, pattern: 'studs', height: 0.6, scratches: 30, dents: 10 }
    busy.upper = { ...busy.upper, profile: 'round', detail: 'rope', crest: 1.5 }
    busy.symbols = [newSymbol({ kind: 'mark', name: 'x' })]
    expect(backSide(build(busy))).toEqual(backSide(build(plain)))
  })
})
