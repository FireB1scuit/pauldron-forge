// Talks to the geometry worker: sends artwork once, then only the newest design.
import { create } from 'zustand'
import { artKey, artsIn, sameShape, type Art, type Design } from './design'
import { rasterise } from './art/raster'
import type { BuiltPad, Quality } from './geometry/build'
import type { Request, Response } from './geometry/worker'
import { useForge } from './store'

interface Built { pad: BuiltPad | null; design: Design | null; quality: Quality; busy: boolean; ms: number; error: string | null }
export const useBuilt = create<Built>(() => ({ pad: null, design: null, quality: 'draft', busy: true, ms: 0, error: null }))

const worker = new Worker(new URL('./geometry/worker.ts', import.meta.url), { type: 'module' })
const post = (m: Request, transfer: Transferable[] = []) => worker.postMessage(m, transfer)
const waiting = new Map<number, { ok: (r: Extract<Response, { type: 'built' }>) => void; no: (e: Error) => void }>()
let nextId = 1

worker.onmessage = (ev: MessageEvent<Response>) => {
  const m = ev.data, w = waiting.get(m.id)
  waiting.delete(m.id)
  if (!w) return
  if (m.type === 'built') w.ok(m)
  else w.no(new Error(m.message))
}
worker.onerror = (e) => useBuilt.setState({ busy: false, error: e.message || 'The 3D engine could not start.' })

const sent = new Map<string, Promise<void>>()
function sendArt(a: Art): Promise<void> {
  const key = artKey(a)
  let p = sent.get(key)
  if (!p) {
    p = rasterise(a).then((mask) => {
      post({ type: 'art', key, mask }, [mask.alpha.buffer, ...(mask.lum ? [mask.lum.buffer] : [])])
    }).catch((e: Error) => { sent.delete(key); useForge.getState().say(e.message, true) })
    sent.set(key, p)
  }
  return p
}

export async function build(design: Design, quality: Quality) {
  await Promise.all(artsIn(design).map(sendArt))
  const id = nextId++
  return new Promise<Extract<Response, { type: 'built' }>>((ok, no) => {
    waiting.set(id, { ok, no })
    post({ type: 'build', id, design, quality })
  })
}

let running = false, again = false, timer = 0
let shown: { d: Design; q: Quality } | null = null

async function run() {
  if (running) { again = true; return }
  running = true
  const { design, live } = useForge.getState()
  const quality: Quality = live ? 'draft' : 'fine'
  if (shown && shown.d !== design && sameShape(shown.d, design) && (shown.q === 'fine' || quality === 'draft')) {
    shown.d = design // only the name or colours changed
    useBuilt.setState({ design })
  } else if (shown?.d !== design || (shown.q !== quality && quality === 'fine')) {
    useBuilt.setState({ busy: true })
    try {
      const r = await build(design, quality)
      shown = { d: design, q: quality }
      useBuilt.setState({ pad: r.pad, design, quality, ms: Math.round(r.ms), error: null })
    } catch (e) {
      shown = { d: design, q: 'fine' }
      useBuilt.setState({ error: (e as Error).message })
    }
  }
  running = false
  if (again) { again = false; void run() } else useBuilt.setState({ busy: false })
}

export function startBuilding() {
  void run()
  return useForge.subscribe((s, p) => {
    if (s.design === p.design && s.live === p.live) return
    clearTimeout(timer)
    if (s.live) void run()
    else timer = window.setTimeout(run, 30)
  })
}
