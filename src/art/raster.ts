// Draws any artwork into the fixed-size mask the relief builder works from.
import type { Art } from '../design'
import { ART_PX, MASK_N, type Mask } from '../geometry/relief'
import { fromText, unpackGear } from './gearfile'
import { FONTS, artSvg, loadChapters, loadIcons } from './library'

const loadImage = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const im = new Image()
  im.onload = () => ok(im)
  im.onerror = () => no(new Error('That picture could not be read.'))
  im.src = src
})

function canvas() {
  const c = document.createElement('canvas')
  c.width = c.height = MASK_N
  return c.getContext('2d', { willReadFrequently: true })!
}

/** Scale so the artwork's real outline, not its blank border, fills the art area. */
function fitDraw(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, box: [number, number, number, number]) {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, k = ART_PX / Math.max(w, h)
  g.imageSmoothingQuality = 'high'
  g.drawImage(src, MASK_N / 2 - (x0 + w / 2) * k, MASK_N / 2 - (y0 + h / 2) * k, sw * k, sh * k)
}

function bounds(data: Uint8ClampedArray, w: number, h: number): [number, number, number, number] {
  let x0 = w, y0 = h, x1 = 0, y1 = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (data[(y * w + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  return x1 < x0 ? [0, 0, w, h] : [x0, y0, x1 + 1, y1 + 1]
}

const alphaOf = (g: CanvasRenderingContext2D): Mask => {
  const d = g.getImageData(0, 0, MASK_N, MASK_N).data, alpha = new Uint8Array(MASK_N * MASK_N)
  for (let i = 0; i < alpha.length; i++) alpha[i] = d[i * 4 + 3]
  return { alpha }
}

const SCULPTS = import.meta.glob<string>('../assets/gear/*.bin', { eager: true, import: 'default', query: '?url' })

export async function rasterise(a: Art): Promise<Mask> {
  if (a.kind === 'model') return unpackGear(fromText(a.data))
  if (a.kind === 'gear') {
    const url = SCULPTS[`../assets/gear/${a.name}.bin`]
    if (!url) throw new Error(`There is no accessory called “${a.name}”.`)
    const r = await fetch(url)
    if (!r.ok) throw new Error('That accessory could not be loaded. Check your connection and try again.')
    return unpackGear(await r.arrayBuffer())
  }
  if (a.kind === 'icon') await loadIcons()
  if (a.kind === 'chapter') await loadChapters()
  if (a.kind === 'icon' || a.kind === 'mark' || a.kind === 'chapter') {
    const svg = artSvg(a)
    if (!svg) throw new Error(`There is no symbol called “${a.name}”.`)
    const big = svg.replace('<svg ', '<svg width="512" height="512" ')
    const im = await loadImage('data:image/svg+xml;utf8,' + encodeURIComponent(big))
    const probe = canvas()
    probe.drawImage(im, 0, 0, MASK_N, MASK_N)
    const g = canvas()
    fitDraw(g, im, MASK_N, MASK_N, bounds(probe.getImageData(0, 0, MASK_N, MASK_N).data, MASK_N, MASK_N))
    return alphaOf(g)
  }
  if (a.kind === 'text') {
    const font = FONTS.some((f) => f.id === a.font) ? a.font : FONTS[0].id
    await document.fonts.load(`700 200px "${font}"`, a.text || ' ')
    const g = canvas(), text = a.text.trim() || ' '
    let px = 300
    const set = () => { g.font = `700 ${px}px "${font}"` }
    set()
    const m0 = g.measureText(text)
    const w = m0.actualBoundingBoxLeft + m0.actualBoundingBoxRight, h = m0.actualBoundingBoxAscent + m0.actualBoundingBoxDescent
    px *= ART_PX / Math.max(w, h, 1)
    set()
    const m = g.measureText(text)
    g.fillText(text, MASK_N / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, MASK_N / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2)
    return alphaOf(g)
  }
  const im = await loadImage(a.data), g = canvas()
  g.imageSmoothingQuality = 'high'
  g.drawImage(im, 0, 0, MASK_N, MASK_N)
  const d = g.getImageData(0, 0, MASK_N, MASK_N)
  const alpha = new Uint8Array(MASK_N * MASK_N), lum = new Uint8Array(MASK_N * MASK_N)
  // a see-through background shows up as gaps inside the picture's own box
  const [x0, y0, x1, y1] = bounds(d.data, MASK_N, MASK_N)
  let clear = 0, dark = 0, light = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const o = (y * MASK_N + x) * 4
    if (d.data[o + 3] < 128) clear++
    else if (0.299 * d.data[o] + 0.587 * d.data[o + 1] + 0.114 * d.data[o + 2] < a.threshold * 255) dark++
    else light++
  }
  // mostly dark art with light details (eyes, lettering) keeps those details; anything else uses its outline
  const cutout = clear > (x1 - x0) * (y1 - y0) * 0.05 && !(dark > light && light > dark * 0.03)
  for (let i = 0; i < alpha.length; i++) {
    const o = i * 4, al = d.data[o + 3] / 255
    const l = (0.299 * d.data[o] + 0.587 * d.data[o + 1] + 0.114 * d.data[o + 2]) / 255
    lum[i] = 255 * al * (a.invert ? 1 - l : l)
    let v: number
    if (a.depth) v = al * Math.max(0, Math.min(1, ((a.invert ? 1 - l : l) - 0.04) * 20))
    else if (cutout && !a.invert) v = al
    else v = al * Math.max(0, Math.min(1, ((a.invert ? l - a.threshold : a.threshold - l) * 8) + 0.5))
    alpha[i] = Math.round(v * 255)
  }
  return { alpha, lum }
}

/** Where the artwork sits on a plain background, and whether that background is dark. Null if there isn't one. */
function onPlain(d: Uint8ClampedArray, w: number, h: number): { box: [number, number, number, number]; dark: boolean } | null {
  const at = (x: number, y: number) => { const o = (y * w + x) * 4; return [d[o], d[o + 1], d[o + 2], d[o + 3]] }
  const corners = [at(0, 0), at(w - 1, 0), at(0, h - 1), at(w - 1, h - 1)], bg = corners[0]
  const far = (c: ArrayLike<number>, o = 0) => Math.max(Math.abs(c[o] - bg[0]), Math.abs(c[o + 1] - bg[1]), Math.abs(c[o + 2] - bg[2]))
  if (corners.some((c) => c[3] < 250 || far(c) > 40)) return null
  let x0 = w, y0 = h, x1 = 0, y1 = 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (far(d, (y * w + x) * 4) > 70) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  if (x1 <= x0 || y1 <= y0) return null
  return { box: [x0, y0, x1 + 1, y1 + 1], dark: 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2] < 110 }
}

/** Read an uploaded SVG or picture, trim it, and store it compactly. */
export async function importImage(file: File): Promise<{ data: string; name: string; invert: boolean }> {
  if (file.size > 12e6) throw new Error('That file is over 12 MB. Please use a smaller picture.')
  const url = await new Promise<string>((ok, no) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => no(new Error('That file could not be read.'))
    r.readAsDataURL(file)
  })
  const im = await loadImage(url)
  const w0 = im.naturalWidth || 512, h0 = im.naturalHeight || 512, k = Math.min(4, 1024 / Math.max(w0, h0))
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k))
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'
  g.drawImage(im, 0, 0, w, h)
  const out = canvas()
  const px = g.getImageData(0, 0, w, h).data, plain = onPlain(px, w, h)
  fitDraw(out, c, w, h, plain?.box ?? bounds(px, w, h))
  return { data: out.canvas.toDataURL('image/png'), name: file.name.replace(/\.[^.]+$/, '') || 'Picture', invert: !!plain?.dark }
}
