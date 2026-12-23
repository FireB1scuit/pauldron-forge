import Module, { type ManifoldToplevel } from 'manifold-3d'
import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { artKey, type Design } from '../design'
import { buildPad, type BuiltPad, type Quality } from './build'
import { makeField, type ArtField, type Mask } from './relief'

export type Request =
  | { type: 'art'; key: string; mask: Mask }
  | { type: 'build'; id: number; design: Design; quality: Quality }
export type Response =
  | { type: 'built'; id: number; pad: BuiltPad; quality: Quality; ms: number }
  | { type: 'failed'; id: number; message: string }

const ready: Promise<ManifoldToplevel> = Module({ locateFile: () => wasmUrl }).then((m) => { m.setup(); return m })
const fields = new Map<string, ArtField>()

self.onmessage = async (ev: MessageEvent<Request>) => {
  const msg = ev.data
  if (msg.type === 'art') {
    fields.set(msg.key, makeField(msg.mask))
    return
  }
  try {
    const M = await ready, t = performance.now()
    const pad = buildPad(M, msg.design, msg.quality, (a) => fields.get(artKey(a)))
    const out: Response = { type: 'built', id: msg.id, pad, quality: msg.quality, ms: performance.now() - t }
    self.postMessage(out, { transfer: [pad.vertices.buffer, pad.triangles.buffer, pad.mergeFrom.buffer, pad.mergeTo.buffer] })
  } catch (e) {
    self.postMessage({ type: 'failed', id: msg.id, message: e instanceof Error ? e.message : String(e) } satisfies Response)
  }
}
