import { STRIDE, type BuiltPad } from './build'

/** Binary STL, upright with the bottom edge down. Millimetres. */
export function stlBytes(b: Pick<BuiltPad, 'vertices' | 'triangles'>): Uint8Array<ArrayBuffer> {
  const { vertices: v, triangles: t } = b, n = t.length / 3
  const buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf)
  new TextEncoder().encodeInto('Pauldron Forge', new Uint8Array(buf, 0, 80))
  dv.setUint32(80, n, true)
  const p = new Float64Array(9)
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) p[c * 3 + k] = v[t[i * 3 + c] * STRIDE + k]
    const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2], bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz) || 1
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true)
    for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, p[k], true)
  }
  return new Uint8Array(buf)
}
