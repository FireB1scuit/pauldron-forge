import { beforeAll, expect, it } from 'vitest'
import { GEAR } from '../art/gear'
import { fromText, packGear, unpackGear } from '../art/gearfile'
import { newDesign, runInfo, type SymbolLayer } from '../design'
import { buildPad, roomOn } from './build'
import { MASK_N, makeField } from './relief'
import { reviveDesign } from '../store'
import { stlBytes } from './stl'
import { surfaceFor } from './surface'
import { GEAR_STRIDE, buildGear, type Ground } from './worn'
import { field, fields, gear, setup } from './worn.kit'

let M: Awaited<ReturnType<typeof setup>>
beforeAll(async () => { M = await setup() }, 60000)

/** Edges not shared by exactly two triangles, with corners matched by position. */
function openEdges(b: { vertices: Float32Array; triangles: Uint32Array }) {
  const at = new Map<string, number>(), dv = new DataView(stlBytes(b).buffer), n = dv.getUint32(80, true), edges = new Map<number, number>()
  for (let i = 0; i < n; i++) {
    const c = [0, 1, 2].map((k) => { const o = 84 + i * 50 + 12 + k * 12, key = `${dv.getFloat32(o, true)},${dv.getFloat32(o + 4, true)},${dv.getFloat32(o + 8, true)}`; let v = at.get(key); if (v === undefined) at.set(key, (v = at.size)); return v })
    for (let k = 0; k < 3; k++) { const a = c[k], d = c[(k + 1) % 3]; if (a !== d) { const e = Math.min(a, d) * 4e6 + Math.max(a, d); edges.set(e, (edges.get(e) ?? 0) + 1) } }
  }
  return [...edges.values()].filter((v) => v % 2).length
}

it('a loaded pad downloads as one closed mesh', () => {
  const d = { ...newDesign('terminator'), symbols: [gear('run-chain'), gear('run-strap', { rotation: 30, sag: -0.5 }), gear('purity-seal', { x: 2, y: 1 }), gear('skull', { x: -1.5, sink: 0.3 }), gear('tome', { x: 0, y: -4 })] }
  const b = buildPad(M, d, 'fine', field, { fuse: true })
  expect(openEdges(b)).toBe(0)
  // it may hang below the bottom edge, but the gluing face and hollow stay clear
  let low = 9
  for (let i = 0; i < b.vertices.length; i += 9) low = Math.min(low, b.vertices[i + 1])
  expect(low).toBeGreaterThan(-1e-4)
}, 30000)

it('chains use whole links between their bolts', () => {
  for (const g of GEAR.filter((x) => x.period && x.bolted)) expect(runInfo(gear(g.name).art)?.period, g.name).toBeGreaterThan(0)
  const surf = surfaceFor(newDesign()), grid = surf.grid(120, 80), ground: Ground = { surf, g: grid, h: new Float32Array(grid.nu * grid.nv) }, room = roomOn(surf, 'left')
  const parts = (l: SymbolLayer) => buildGear([l], ground, (x) => field(x.art), fields.get('anchor'), room, 'left', 0.06)
  expect(parts(gear('run-chain'))).toHaveLength(3) // the chain and two bolts
  expect(parts(gear('run-chain', { bolted: false }))).toHaveLength(1)
  for (const m of parts(gear('run-chain', { y: 1 }))) for (let i = 0; i < m.vertices.length; i += GEAR_STRIDE) expect(m.vertices[i + 1]).toBeGreaterThanOrEqual(0)
})

it('later accessories rest on earlier ones', () => {
  const surf = surfaceFor(newDesign()), g = surf.grid(270, 170), ground: Ground = { surf, g, h: new Float32Array(g.nu * g.nv) }, room = roomOn(surf, 'left'), c = surf.walk(surf.centre, 0, 0)
  const top = (l: SymbolLayer[]) => { const m = buildGear(l, ground, (x) => field(x.art), fields.get('anchor'), room, 'left', 0.05).at(-1)!; let far = -9; for (let i = 0; i < m.vertices.length; i += GEAR_STRIDE) far = Math.max(far, c.n[0] * (m.vertices[i] - c.p[0]) + c.n[1] * (m.vertices[i + 1] - c.p[1]) + c.n[2] * (m.vertices[i + 2] - c.p[2])); return far }
  expect(top([gear('patch'), gear('wax-seal')])).toBeGreaterThan(top([gear('wax-seal')]) + 0.3)
  expect(ground.h.every((v) => v === 0)).toBe(true)
})

it('no accessory has a wall thinner than a printer can make', async () => {
  for (const g of GEAR) {
    const f = fields.get(g.name)!, mm = g.period ? g.px! / 2 : g.size / 400, r = Math.round(0.12 / mm)
    // anything 0.12 mm or more in from the outline, grown back by the same (and a little slack), must cover the whole shape
    let lost = 0, on = 0
    const core: number[] = []
    for (let i = 0; i < f.dist.length; i++) { if (f.dist[i] > 0) on++; if (f.dist[i] > r) core.push(i) }
    const alpha = new Uint8Array(MASK_N ** 2)
    for (const i of core) alpha[i] = 255
    const back = makeField({ alpha }).dist
    for (let i = 0; i < f.dist.length; i++) if (f.dist[i] > 1 && back[i] < -r * 1.75) lost++
    expect(lost / on, g.name).toBeLessThan(0.004)
  }
}, 60000)

it('rigid pieces keep their shape wherever they sit, and morphing ones bend', () => {
  const surf = surfaceFor(newDesign()), g = surf.grid(270, 170), ground: Ground = { surf, g, h: new Float32Array(g.nu * g.nv) }, room = roomOn(surf, 'left')
  // heights of the front above the plane at its middle, highest at zero
  const front = (x: number, rigid: boolean) => {
    const m = buildGear([gear('tome', { x, rigid })], ground, (l) => field(l.art), undefined, room, 'left', 0.05)[0], c = surf.walk(surf.centre, x, 0), z: number[] = []
    for (let i = 0; i < m.vertices.length / 2; i += GEAR_STRIDE) z.push([0, 1, 2].reduce((s, k) => s + c.n[k] * (m.vertices[i + k] - c.p[k]), 0))
    const top = z.reduce((a, b) => Math.max(a, b)); return z.map((v) => v - top)
  }
  const apart = (rigid: boolean) => { const a = front(0, rigid), b = front(2.5, rigid); expect(a.length).toBe(b.length); const d = a.flatMap((v, i) => (v > -0.4 && b[i] > -0.4 ? [Math.abs(v - b[i])] : [])).sort((x, y) => x - y); return d[Math.floor(d.length * 0.95)] } // its walls reach down to the pad, so they may differ
  expect(apart(true)).toBeLessThan(0.01); expect(apart(false)).toBeGreaterThan(0.05)
  expect([gear('sword').rigid, gear('purity-seal').rigid, gear('run-chain').rigid]).toEqual([true, false, false])
})

it('a rigid piece hanging off the edge still downloads as one closed solid', () => {
  for (const pad of ['tacticus', 'gravis'] as const) for (const [name, x, y] of [['auspex', 2.2, -3.2], ['axes-crossed', 0, 1], ['sword', 3, -2]] as const) {
    const b = buildPad(M, { ...newDesign(pad), symbols: [gear(name, { x, y, sink: 0.2 })] }, 'draft', field, { fuse: true })
    expect(openEdges(b), name).toBe(0); expect(b.warnings, name).toEqual([])
  }
}, 30000)

it('a saved pad opens without an accessory that has since been dropped', () => {
  expect(reviveDesign({ ...newDesign(), symbols: [gear('skull'), gear('skull-tyranid')] }).symbols.map((s) => 'name' in s.art && s.art.name)).toEqual(['skull'])
})

it('your own height maps survive being stored', async () => {
  const height = new Float32Array(MASK_N ** 2), on = new Uint8Array(MASK_N ** 2)
  for (let y = 100; y < 400; y++) for (let x = 100; x < 400; x++) { height[y * MASK_N + x] = (x - 100) / 300; on[y * MASK_N + x] = 1 }
  const m = await unpackGear(fromText(await packGear(height, on, 2))), i = 250 * MASK_N + 250
  expect(m.height![i]).toBeCloseTo(0.5, 1); expect(m.alpha[i]).toBe(255); expect(m.alpha[50 * MASK_N + 50]).toBe(0); expect(m.mat![i]).toBe(2)
})
