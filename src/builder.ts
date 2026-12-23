// Talks to the geometry worker: sends artwork once, then only the newest design.
import { create } from 'zustand'
import { artKey, artsIn, isGear, samePad, type Art, type Design } from './design'
import { rasterise } from './art/raster'
import type { BuiltPad, Quality } from './geometry/build'
import { GEAR_STRIDE, type GearMesh } from './geometry/worn'
import type { Request, Response } from './geometry/worker'
import { useForge } from './store'

interface Built { pad: BuiltPad | null; gear: GearMesh[]; /** Across everything, accessories too. */ size: number[]; design: Design | null; quality: Quality; busy: boolean; ms: number; error: string | null }
export const useBuilt = create<Built>(() => ({ pad: null, gear: [], size: [], design: null, quality: 'draft', busy: true, ms: 0, error: null }))

const worker = new Worker(new URL('./geometry/worker.ts', import.meta.url), { type: 'module' })
const post = (m: Request, transfer: Transferable[] = []) => worker.postMessage(m, transfer)
const waiting = new Map<number, { ok: (r: Exclude<Response, { type: 'failed' }>) => void; no: (e: Error) => void }>()
let nextId = 1

worker.onmessage = (ev: MessageEvent<Response>) => {
  const m = ev.data, w = waiting.get(m.id)
  waiting.delete(m.id)
  if (!w) return
  if (m.type === 'failed') w.no(new Error(m.message))
  else w.ok(m)
}
worker.onerror = (e) => useBuilt.setState({ busy: false, error: e.message || 'The 3D engine could not start.' })

const sent = new Map<string, Promise<void>>()
function sendArt(a: Art): Promise<void> {
  const key = artKey(a)
  let p = sent.get(key)
  if (!p) {
    p = rasterise(a).then((mask) => {
      post({ type: 'art', key, mask }, [mask.alpha, mask.lum, mask.height, mask.mat].flatMap((x) => (x ? [x.buffer] : [])))
    }).catch((e: Error) => { sent.delete(key); useForge.getState().say(e.message, true) })
    sent.set(key, p)
  }
  return p
}

async function ask<T extends 'built' | 'gear'>(design: Design, m: (id: number) => Request) {
  await Promise.all(artsIn(design).map(sendArt))
  const id = nextId++
  return new Promise<Extract<Response, { type: T }>>((ok, no) => {
    waiting.set(id, { ok: ok as (r: Response) => void, no })
    post(m(id))
  })
}
/** A finished pad in one piece, accessories and all, for downloading. */
export const buildWhole = (design: Design, quality: Quality) => ask<'built'>(design, (id) => ({ type: 'build', id, design, quality, fuse: true }))

function across(pad: BuiltPad, gear: GearMesh[]) {
  const lo = [...pad.low], hi = pad.low.map((v, k) => v + pad.size[k])
  for (const { vertices: v } of gear) for (let i = 0; i < v.length; i += GEAR_STRIDE) for (let k = 0; k < 3; k++) { if (v[i + k] < lo[k]) lo[k] = v[i + k]; if (v[i + k] > hi[k]) hi[k] = v[i + k] }
  return hi.map((v, k) => v - lo[k])
}

let running = false, again = false, timer = 0
let shown: { d: Design; q: Quality } | null = null

async function run() {
  if (running) { again = true; return }
  running = true
  const { design, live } = useForge.getState()
  const quality: Quality = live ? 'draft' : 'fine'
  const kept = shown && samePad(shown.d, design) && (shown.q === 'fine' || quality === 'draft')
  const worn = (d: Design) => d.symbols.filter((s) => isGear(s.art)), was = shown ? worn(shown.d) : [], now = worn(design)
  const moved = was.length !== now.length || now.some((s, i) => s !== was[i])
  if (!kept || shown!.d !== design) {
    try {
      let next: Partial<Built> = {}
      if (!kept) {
        useBuilt.setState({ busy: true })
        const r = await ask<'built'>(design, (id) => ({ type: 'build', id, design, quality, fuse: false }))
        next = { pad: r.pad, quality, ms: Math.round(r.ms) }
      }
      // accessories are placed on the pad that is already there, so moving one is quick
      if (now.length ? !kept || moved : was.length) next.gear = now.length ? (await ask<'gear'>(design, (id) => ({ type: 'gear', id, design }))).gear : []
      const pad = next.pad ?? useBuilt.getState().pad
      if (pad && (next.pad || next.gear)) next.size = across(pad, next.gear ?? useBuilt.getState().gear)
      shown = { d: design, q: kept ? shown!.q : quality }
      useBuilt.setState({ ...next, design, error: null })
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
