// Not a check: writes sample STLs for eyeballing. Run with LOOK=<folder>.
import Module from 'manifold-3d'
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { newDesign, newSymbol, type Design } from '../design'
import { buildPad } from './build'
import { MASK_N, makeField } from './relief'
import { stlBytes } from './stl'

const dir = process.env.LOOK
it.skipIf(!dir)('samples', async () => {
  const M = await Module(); M.setup()
  mkdirSync(dir!, { recursive: true })
  // an off-centre "F" shape, so mirroring or rotation mistakes are obvious
  const F = makeField({ alpha: Uint8Array.from({ length: MASK_N ** 2 }, (_, i) => {
    const x = i % MASK_N, y = (i / MASK_N) | 0
    return (x > 150 && x < 230 && y > 60 && y < 450) || (x >= 230 && x < 380 && y > 60 && y < 140) || (x >= 230 && x < 330 && y > 220 && y < 290) ? 255 : 0
  }) })
  const mk = (n: string, f: (d: Design) => void, pad: Design['pad'] = 'tacticus') => {
    const d = newDesign(pad); f(d)
    const t = performance.now(), b = buildPad(M, d, 'fine', () => F)
    console.log(n, Math.round(performance.now() - t) + 'ms', b.triangles.length / 3, b.size.map((v) => v.toFixed(2)).join('x'), b.warnings)
    writeFileSync(`${dir}/${n}.stl`, stlBytes(b))
  }
  const art = { kind: 'mark', name: 'F' } as const
  mk('a_plain_rivets', (d) => { d.upper.detail = 'rivets'; d.lower.detail = 'rivets'; d.symbols = [newSymbol(art)] })
  mk('b_scales_crest', (d) => { d.surface.pattern = 'scales'; d.upper.crest = 1.5; d.upper.detail = 'bolts'; d.lower.flare = 0.6 })
  mk('c_phobos_chain', (d) => { d.upper.profile = 'double'; d.lower.profile = 'chain'; d.surface.pattern = 'studs'; d.symbols = [newSymbol(art, { plate: 'circle', size: 4 })] }, 'phobos')
  mk('d_gravis_hex', (d) => { d.surface.pattern = 'hex'; d.upper.detail = 'rivets'; d.lower.detail = 'rivets'; d.lower.plate = true; d.symbols = [newSymbol(art, { relief: 'round', height: 0.5, rotation: 30 })] }, 'gravis')
  mk('e_term_wear', (d) => { Object.assign(d.surface, { scratches: 25, dents: 6, bullets: 5, chips: 20 }); d.upper.profile = 'stepped'; d.lower.profile = 'channel'; d.lower.detail = 'rivets'; d.lower.detailSize = 0.4; d.symbols = [newSymbol(art, { relief: 'chisel', height: 0.7 })] }, 'terminator')
  mk('f_term_spikes', (d) => { d.surface.pattern = 'spikes'; d.surface.height = 0.8; d.surface.size = 2.2; d.upper.profile = 'flat'; d.upper.edge = 'teeth'; d.lower.profile = 'bevel'; d.lower.edge = 'scallop'; d.side = 'right' }, 'terminator')
}, 60000)
