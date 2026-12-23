import Module from 'manifold-3d'
import { beforeAll, expect, it } from 'vitest'
import { newDesign, type PadType } from './design'
import { buildPad } from './geometry/build'
import { MASK_N, makeField } from './geometry/relief'
import { BLANK, CHAPTERS } from './presets'
import { chapterNames, rollArt, rollPad, rollPaint } from './random'

const seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

let M: Awaited<ReturnType<typeof Module>>
beforeAll(async () => { M = await Module(); M.setup() })

it('random pads all build without print warnings', async () => {
  const disc = makeField({ alpha: Uint8Array.from({ length: MASK_N ** 2 }, (_, i) => (Math.hypot((i % MASK_N) - 256, ((i / MASK_N) | 0) - 256) < 200 ? 255 : 0)) })
  const names = await chapterNames(), seen = new Set<string>()
  for (let i = 0; i < 32; i++) {
    const start = newDesign((['tacticus', 'phobos', 'gravis', 'terminator'] as PadType[])[i % 4]), d = rollPad({ ...start, name: 'Mine', side: 'right' }, seeded(i), names)
    expect([d.pad, d.name, d.side, d.lower.tab]).toEqual([start.pad, 'Mine', 'right', start.lower.tab])
    expect(d.symbols[0].size).toBeGreaterThanOrEqual(4)
    expect(d.symbols[0].relief).toBe('flat')
    const b = buildPad(M, d, 'draft', () => disc)
    expect(b.warnings, `roll ${i}`).toEqual([])
    expect(b.volume).toBeGreaterThan(70)
    seen.add(JSON.stringify([d.surface.pattern, d.upper.profile, d.lower.profile, d.symbols[0].art]))
  }
  expect(seen.size).toBeGreaterThan(28)
})

it('every chapter preset builds, with a symbol that exists', async () => {
  const disc = makeField({ alpha: Uint8Array.from({ length: MASK_N ** 2 }, (_, i) => (Math.hypot((i % MASK_N) - 256, ((i / MASK_N) | 0) - 256) < 200 ? 255 : 0)) })
  const names = new Set(await chapterNames()), pads: PadType[] = ['tacticus', 'phobos', 'gravis', 'terminator']
  for (const [i, c] of CHAPTERS.entries()) {
    const start = newDesign(pads[i % 4]), d = c.apply({ ...start, side: 'right' }), art = d.symbols[0].art
    expect([d.pad, d.side, d.name, d.lower.tab], c.name).toEqual([start.pad, 'right', c.name, start.lower.tab])
    expect(art.kind === 'chapter' && names.has(art.name), c.name).toBe(true)
    expect(d.symbols[0].size, c.name).toBeGreaterThanOrEqual(4)
    expect(d.symbols[0].relief, c.name).toBe('flat')
    expect(buildPad(M, d, 'draft', () => disc).warnings, c.name).toEqual([])
    expect(c.apply({ ...start, name: 'Mine' }).name).toBe('Mine')
    expect({ ...BLANK.apply(d), side: 'left', paint: 0 }).toEqual({ ...start, paint: 0 })
  }
})

it('random colours keep the symbol readable', () => {
  const light = (h: string) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 }
  for (let i = 0; i < 400; i++) {
    const plated = i % 3 === 0, p = rollPaint(seeded(i), i % 2 === 0, plated)
    for (const under of plated ? [p.trim] : [p.panel, p.pattern].filter(Boolean)) expect(Math.abs(light(p.symbol) - light(under)), `${i}`).toBeGreaterThan(0.1)
    expect(p.trim).not.toBe(p.panel)
  }
})

it('a random symbol is never the one it replaces', () => {
  const r = seeded(5), names = ['A', 'B']
  for (let i = 0; i < 50; i++) expect(rollArt(r, names, { kind: 'chapter', name: 'A' })).not.toEqual({ kind: 'chapter', name: 'A' })
})
