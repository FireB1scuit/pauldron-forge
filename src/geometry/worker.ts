import Module, { type ManifoldToplevel } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { artKey, isGear, type Design } from '../design'
import { buildPad, roomOn, type BuiltPad, type Quality } from './build'
import { buildGear, type GearMesh, type Ground } from './worn'
import { makeField, type ArtField, type Mask } from './relief'

export type Request =
  | { type: 'art'; key: string; mask: Mask }
  | { type: 'build'; id: number; design: Design; quality: Quality; fuse: boolean }
  | { type: 'gear'; id: number; design: Design } // the accessories alone, on the pad built last
export type Response =
  | { type: 'built'; id: number; pad: BuiltPad; quality: Quality; ms: number }
  | { type: 'gear'; id: number; gear: GearMesh[]; ms: number }
  | { type: 'failed'; id: number; message: string }

const ready: Promise<ManifoldToplevel> = Module({ locateFile: () => wasmUrl }).then((m) => { m.setup(); return m })
const fields = new Map<string, ArtField>()
let ground: Ground | null = null

self.onmessage = async (ev: MessageEvent<Request>) => {
  const msg = ev.data
  if (msg.type === 'art') {
    fields.set(msg.key, makeField(msg.mask))
    return
  }
  try {
    if (msg.type === 'gear') {
      const t = performance.now(), d = msg.design, anchor = fields.get(artKey({ kind: 'gear', name: 'anchor' }))
      const gear = ground ? buildGear(d.symbols.filter((s) => isGear(s.art)), ground, (l) => fields.get(artKey(l.art)), anchor, roomOn(ground.surf, d.side), d.side) : []
      self.postMessage({ type: 'gear', id: msg.id, gear, ms: performance.now() - t } satisfies Response, { transfer: gear.flatMap((m) => [m.vertices.buffer, m.triangles.buffer]) })
      return
    }
    const M = await ready, t = performance.now()
    const pad = buildPad(M, msg.design, msg.quality, (a) => fields.get(artKey(a)), { fuse: msg.fuse, ground: msg.fuse ? undefined : (g) => { ground = g } })
    const out: Response = { type: 'built', id: msg.id, pad, quality: msg.quality, ms: performance.now() - t }
    self.postMessage(out, { transfer: [pad.vertices.buffer, pad.triangles.buffer, pad.mergeFrom.buffer, pad.mergeTo.buffer] })
  } catch (e) {
    self.postMessage({ type: 'failed', id: msg.id, message: e instanceof Error ? e.message : String(e) } satisfies Response)
  }
}
