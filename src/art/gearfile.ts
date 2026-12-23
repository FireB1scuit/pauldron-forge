// Reading and writing the height maps accessories are stored as.
import { MASK_N, type Mask } from '../geometry/relief'

const N = MASK_N / 2
const through = async (b: BlobPart, t: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>)).arrayBuffer())

/** Read a stored height map: three planes (height high, height low + material, coverage), each row stored as differences. */
export async function unpackGear(zipped: BlobPart): Promise<Mask> {
  const d = await through(zipped, new DecompressionStream('gzip')), P = N * N
  if (d.length !== P * 3) throw new Error('That accessory is damaged.')
  for (let o = 0; o < d.length; o += N) for (let i = 1; i < N; i++) d[o + i] = (d[o + i] + d[o + i - 1]) & 255
  const h = new Float32Array(P), a = new Float32Array(P)
  for (let i = 0; i < P; i++) { h[i] = ((d[i] << 4) | (d[P + i] >> 4)) / 4095; a[i] = d[P * 2 + i] / 255 }
  // twice the size, smoothly, to match other artwork
  const height = new Float32Array(MASK_N * MASK_N), alpha = new Uint8Array(MASK_N * MASK_N), mat = new Uint8Array(MASK_N * MASK_N)
  for (let y = 0; y < MASK_N; y++) for (let x = 0; x < MASK_N; x++) {
    const sx = Math.min(N - 1.001, Math.max(0, x / 2 - 0.25)), sy = Math.min(N - 1.001, Math.max(0, y / 2 - 0.25))
    const i = sx | 0, j = sy | 0, u = sx - i, v = sy - j, o = j * N + i, q = y * MASK_N + x
    const mix = (f: Float32Array) => (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + N] * (1 - u) + f[o + N + 1] * u) * v
    height[q] = mix(h)
    alpha[q] = Math.max(0, Math.min(1, (mix(a) - 0.5) * 2 + 0.5)) * 255
    mat[q] = d[P + (y >> 1) * N + (x >> 1)] & 7
  }
  return { alpha, height, mat }
}

/** Store a height map (MASK_N square, 0..1) the same way, as text. */
export async function packGear(height: Float32Array, on: Uint8Array, mat: number): Promise<string> {
  const P = N * N, d = new Uint8Array(P * 3)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let h = 0, c = 0
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = (y * 2 + dy) * MASK_N + x * 2 + dx; if (on[q]) { h += height[q]; c++ } }
    if (!c) { // carry the edge outwards a little, so it never dips
      for (let r = 1; r < 4 && !c; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const X = (x + dx) * 2, Y = (y + dy) * 2
        if (X >= 0 && Y >= 0 && X < MASK_N && Y < MASK_N && on[Y * MASK_N + X]) { h += height[Y * MASK_N + X]; c++ }
      }
      if (c) h /= c
      c = 0
    } else h /= c
    const v = Math.round(Math.min(1, h) * 4095), i = y * N + x
    d[i] = v >> 4; d[P + i] = ((v & 15) << 4) | mat; d[P * 2 + i] = Math.round((c / 4) * 255)
  }
  for (let o = 0; o < d.length; o += N) for (let i = N - 1; i > 0; i--) d[o + i] = (d[o + i] - d[o + i - 1]) & 255
  const z = await through(d, new CompressionStream('gzip'))
  let s = ''
  for (let i = 0; i < z.length; i += 8192) s += String.fromCharCode(...z.subarray(i, i + 8192))
  return btoa(s)
}
export const fromText = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
