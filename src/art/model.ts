// Turns someone's own 3D model into an accessory: read it, look at it from each
// side, and keep the height map of the side they choose.
import type { Art } from '../design'
import { newId } from '../design'
import { ART_PX, MASK_N } from '../geometry/relief'
import { packGear } from './gearfile'

export const SIDES = ['Top', 'Front', 'Back', 'Left', 'Right', 'Underneath'] as const
export type Side = (typeof SIDES)[number]
// how model axes become right, up and out when looked at from each side (z is up)
const TURN: Record<Side, (x: number, y: number, z: number) => [number, number, number]> = {
  Top: (x, y, z) => [x, y, z], Underneath: (x, y, z) => [-x, y, -z], Front: (x, y, z) => [x, z, -y],
  Back: (x, y, z) => [-x, z, y], Left: (x, y, z) => [-y, z, -x], Right: (x, y, z) => [y, z, x],
}
export interface Relief3D { height: Float32Array; on: Uint8Array; tall: number; thumb: string }

const LIMIT = 3e6
/** Every triangle of a model file, as a flat list of corners. */
export async function readModel(file: File): Promise<Float32Array> {
  if (file.size > 150e6) throw new Error('That file is over 150 MB. Please use a smaller model.')
  const kind = file.name.split('.').pop()?.toLowerCase(), data = await file.arrayBuffer(), out: Float32Array[] = []
  const T = await import('three')
  type Obj = InstanceType<typeof T.Object3D>
  const take = (root: Obj) => {
    root.updateMatrixWorld(true)
    root.traverse((o) => {
      const m = o as InstanceType<typeof T.Mesh>
      if (!m.isMesh) return
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld), p = g.getAttribute('position'), a = new Float32Array(p.count * 3)
      for (let i = 0; i < p.count; i++) { a[i * 3] = p.getX(i); a[i * 3 + 1] = p.getY(i); a[i * 3 + 2] = p.getZ(i) }
      out.push(a)
    })
  }
  try {
    if (kind === 'stl') take(new T.Mesh(new (await import('three/addons/loaders/STLLoader.js')).STLLoader().parse(data)))
    else if (kind === 'obj') take(new (await import('three/addons/loaders/OBJLoader.js')).OBJLoader().parse(new TextDecoder().decode(data)))
    else if (kind === '3mf') take(new (await import('three/addons/loaders/3MFLoader.js')).ThreeMFLoader().parse(data))
    else if (kind === 'glb' || kind === 'gltf') {
      const g = (await new (await import('three/addons/loaders/GLTFLoader.js')).GLTFLoader().parseAsync(data, '')).scene
      const up = new T.Group(); up.rotation.x = Math.PI / 2; up.add(g); take(up) // these files have y up
    } else throw null
  } catch (e) { throw new Error(e === null ? 'Please use an STL, OBJ, 3MF or GLB file.' : 'That model could not be read. Try saving it as an STL.') }
  const n = out.reduce((s, a) => s + a.length, 0)
  if (!n) throw new Error('There is no shape in that file.')
  if (n / 9 > LIMIT) throw new Error('That model has over 3 million triangles. Please use a simpler one.')
  const all = new Float32Array(n)
  let o = 0
  for (const a of out) { all.set(a, o); o += a.length }
  if (all.some((v) => !Number.isFinite(v))) throw new Error('That model could not be read. Try saving it as an STL.')
  return all
}

/** The model's height map as seen from one side. */
export function seenFrom(tri: Float32Array, side: Side): Relief3D {
  const turn = TURN[side], n = MASK_N, p = new Float32Array(tri.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < tri.length; i += 3) {
    const q = turn(tri[i], tri[i + 1], tri[i + 2])
    for (let k = 0; k < 3; k++) { p[i + k] = q[k]; if (q[k] < lo[k]) lo[k] = q[k]; if (q[k] > hi[k]) hi[k] = q[k] }
  }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], 1e-6), k = ART_PX / size, cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2, deep = Math.max(hi[2] - lo[2], 1e-6)
  const height = new Float32Array(n * n), on = new Uint8Array(n * n)
  for (let i = 0; i < p.length; i += 9) {
    const ax = (p[i] - cx) * k + n / 2, ay = n / 2 - (p[i + 1] - cy) * k, bx = (p[i + 3] - cx) * k + n / 2, by = n / 2 - (p[i + 4] - cy) * k, dx = (p[i + 6] - cx) * k + n / 2, dy = n / 2 - (p[i + 7] - cy) * k
    const area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax)
    if (Math.abs(area) < 1e-9) continue
    const az = (p[i + 2] - lo[2]) / deep, bz = (p[i + 5] - lo[2]) / deep, dz = (p[i + 8] - lo[2]) / deep
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx) - 0.5)), x1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, dx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy) - 0.5)), y1 = Math.min(n - 1, Math.floor(Math.max(ay, by, dy) - 0.5))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = x + 0.5, v = y + 0.5, s = ((bx - u) * (dy - v) - (by - v) * (dx - u)) / area, t = ((dx - u) * (ay - v) - (dy - v) * (ax - u)) / area
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue
      const z = s * az + t * bz + (1 - s - t) * dz, o = y * n + x
      on[o] = 1; if (z > height[o]) height[o] = z
    }
  }
  return { height, on, tall: deep / size, thumb: picture(height, on, deep / size) }
}

/** A small shaded picture of a height map. */
function picture(h: Float32Array, on: Uint8Array, tall: number): string {
  const s = 128, c = document.createElement('canvas'); c.width = c.height = s
  const g = c.getContext('2d')!, im = g.createImageData(s, s), q = MASK_N / s, up = tall * ART_PX
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    let l = 0, a = 0
    for (let j = 0; j < q; j += 2) for (let i = 0; i < q; i += 2) {
      const X = x * q + i, Y = y * q + j, o = Y * MASK_N + X
      if (!on[o] || X < 2 || Y < 2 || X > MASK_N - 3 || Y > MASK_N - 3) continue
      const at = (k: number) => (on[k] ? h[k] : h[o]) * up, gx = (at(o + 2) - at(o - 2)) / 4, gy = (at(o - 2 * MASK_N) - at(o + 2 * MASK_N)) / 4
      l += 0.16 + 0.84 * Math.max(0, (gx * 0.5 - gy * 0.6 + 0.62) / Math.hypot(gx, gy, 1)); a++
    }
    const o = (y * s + x) * 4, v = a ? Math.sqrt(l / a) * 235 : 0
    im.data[o] = v * 0.94; im.data[o + 1] = v * 0.97; im.data[o + 2] = v; im.data[o + 3] = (a / (q / 2) ** 2) * 255
  }
  g.putImageData(im, 0, 0)
  return c.toDataURL('image/webp', 0.8)
}

export async function modelArt(name: string, r: Relief3D): Promise<Art> {
  return { kind: 'model', id: newId(), name, data: await packGear(r.height, r.on, 2), tall: Math.round(r.tall * 1000) / 1000, thumb: r.thumb }
}
