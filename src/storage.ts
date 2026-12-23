import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from 'lz-string'
import type { Design } from './design'
import { reviveDesign } from './store'

export interface Saved { id: string; name: string; when: number; thumb: string; design: Design }

let db: Promise<IDBDatabase> | null = null
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open('pauldron-forge', 1)
  r.onupgradeneeded = () => { r.result.createObjectStore('pads', { keyPath: 'id' }); r.result.createObjectStore('misc') }
  r.onsuccess = () => ok(r.result)
  r.onerror = () => no(r.error)
}))
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open()
  return new Promise((ok, no) => { const r = f(d.transaction(store, mode).objectStore(store)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
}

export const listPads = async () => (await tx<Saved[]>('pads', 'readonly', (s) => s.getAll())).sort((a, b) => b.when - a.when)
export const savePad = (p: Saved) => tx('pads', 'readwrite', (s) => s.put(p))
export const deletePad = (id: string) => tx('pads', 'readwrite', (s) => s.delete(id))
export const keepDraft = (d: Design) => tx('misc', 'readwrite', (s) => s.put(d, 'draft'))
export const lastDraft = async () => { const d = await tx<unknown>('misc', 'readonly', (s) => s.get('draft')); return d ? reviveDesign(d) : null }

/** Links can't carry uploaded pictures or models; the caller warns when some were dropped. */
export function shareLink(d: Design): { url: string; dropped: number } {
  const ok = d.symbols.filter((s) => s.art.kind !== 'image' && s.art.kind !== 'model')
  const url = new URL(location.href)
  url.hash = 'pad=' + compressToEncodedURIComponent(JSON.stringify({ ...d, symbols: ok }))
  return { url: url.href, dropped: d.symbols.length - ok.length }
}
export function designFromHash(): Design | null {
  const m = location.hash.match(/^#pad=(.+)$/)
  if (!m) return null
  history.replaceState(null, '', location.pathname + location.search)
  const json = decompressFromEncodedURIComponent(m[1])
  return json ? reviveDesign(JSON.parse(json)) : null
}

export function download(bytes: BlobPart, name: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 20000)
}
export const fileName = (d: Design) => d.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'pad'
