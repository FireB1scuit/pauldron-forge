// Shared by the accessory tests, which are split up so they can run side by side.
import Module from 'manifold-3d'
import { readFileSync } from 'node:fs'
import { expect } from 'vitest'
import { GEAR } from '../art/gear'
import { unpackGear } from '../art/gearfile'
import { newDesign, newGear, type Art, type PadType, type SymbolLayer } from '../design'
import { buildPad } from './build'
import { makeField, type ArtField } from './relief'

const PADS: PadType[] = ['tacticus', 'phobos', 'gravis', 'terminator']
export const fields = new Map<string, ArtField>()
export const field = (a: Art) => (a.kind === 'gear' ? fields.get(a.name) : undefined)
export const gear = (name: string, over: Partial<SymbolLayer> = {}) => newGear({ kind: 'gear', name }, over)
export async function setup() {
  const M = await Module(); M.setup()
  for (const n of [...GEAR.map((g) => g.name), 'anchor']) fields.set(n, makeField(await unpackGear(new Uint8Array(readFileSync(`src/assets/gear/${n}.bin`)))))
  return M
}
/** Each pad takes a quarter of the pieces and all of the runs. */
export async function fuseAll(pad: PadType) {
  const M = await setup(), base = newDesign(pad), bare = buildPad(M, base, 'draft', field), list = GEAR.filter((g, i) => g.period || i % 4 === PADS.indexOf(pad))
  for (const g of list) {
    const b = buildPad(M, { ...base, symbols: [gear(g.name)] }, 'draft', field, { fuse: true })
    expect(b.volume - bare.volume, g.name).toBeGreaterThan(0.15)
    expect(b.warnings, g.name).toEqual([])
  }
}
