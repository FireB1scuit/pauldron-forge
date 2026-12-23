import Module from 'manifold-3d'
import { expect, it } from 'vitest'
import { newDesign, type PadType } from './design'
import { buildPad } from './geometry/build'
import { MASK_N, makeField } from './geometry/relief'
import { chapterNames, rollArt, rollPad } from './random'

const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

it('random pads all build without print warnings', async () => {
  const M = await Module(); M.setup()
  const disc = makeField({ alpha: Uint8Array.from({ length: MASK_N ** 2 }, (_, i) => (Math.hypot((i % MASK_N) - 256, ((i / MASK_N) | 0) - 256) < 200 ? 255 : 0)) })
  const names = await chapterNames(), seen = new Set<string>()
  for (let i = 0; i < 32; i++) {
    const start = newDesign((['tacticus', 'phobos', 'gravis', 'terminator'] as PadType[])[i % 4]), d = rollPad({ ...start, name: 'Mine', side: 'right' }, seeded(i), names)
    expect([d.pad, d.name, d.side, d.lower.tab]).toEqual([start.pad, 'Mine', 'right', start.lower.tab])
    expect(d.symbols[0].size).toBeGreaterThanOrEqual(4)
    const b = buildPad(M, d, 'draft', () => disc)
    expect(b.warnings, `roll ${i}`).toEqual([])
    expect(b.volume).toBeGreaterThan(70)
    seen.add(JSON.stringify([d.surface.pattern, d.upper.profile, d.lower.profile, d.symbols[0].art]))
  }
  expect(seen.size).toBeGreaterThan(28)
})

it('a random symbol is never the one it replaces', () => {
  const r = seeded(5), names = ['A', 'B']
  for (let i = 0; i < 50; i++) expect(rollArt(r, names, { kind: 'chapter', name: 'A' })).not.toEqual({ kind: 'chapter', name: 'A' })
})
