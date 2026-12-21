// Ground elevation for free roam. No rendering here, so it also runs under Node tests.
// heights.bin is a grid of Int16 decimetres above sea level, rows south to north, columns west to
// east, in the same Transverse Mercator metres as the street tiles. Each cell is two triangles
// split along the diagonal from its south-east to its north-west corner, so the surface drawn on
// screen, the one roads are laid on and the one cars drive on are the same piecewise-flat surface.
// Game space: x = east, z = −north, y = metres above the datum.
const { floor, min, max, hypot, abs } = Math

export class Terrain {
  // meta: manifest.heights. buffer: ArrayBuffer of heights.bin. Without them the ground is flat at 0.
  constructor(meta = null, buffer = null) {
    this.flat = !meta || !buffer
    this.spacing = meta?.spacing ?? 50
    this.x0 = meta?.x0 ?? 0
    this.y0 = meta?.y0 ?? 0
    this.cols = meta?.cols ?? 2
    this.rows = meta?.rows ?? 2
    this.unit = meta?.unit ?? 0.1
    if (this.flat) this.data = new Int16Array(4)
    else {
      if (buffer.byteLength < this.cols * this.rows * 2) throw Error('Elevation file is incomplete. Check public/map/heights.bin.')
      // The file is little-endian. Every platform this runs on is too, but stay correct regardless.
      const little = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1
      if (little) this.data = new Int16Array(buffer, 0, this.cols * this.rows)
      else {
        const view = new DataView(buffer)
        this.data = new Int16Array(this.cols * this.rows)
        for (let i = 0; i < this.data.length; i++) this.data[i] = view.getInt16(i * 2, true)
      }
    }
    // Heights are kept relative to a datum near the middle of the range, so vertex heights stay small.
    this.datum = this.flat ? 0 : Math.round((((meta.min ?? 0) + (meta.max ?? 0)) / 2) * this.unit)
    this.min = this.flat ? 0 : (meta.min ?? 0) * this.unit - this.datum
    this.max = this.flat ? 0 : (meta.max ?? 0) * this.unit - this.datum
  }
  // Metres above sea level for a height in game space.
  sea(y) {
    return y + this.datum
  }
  // Height of grid sample (i east, j north), clamped to the grid.
  at(i, j) {
    i = i < 0 ? 0 : i >= this.cols ? this.cols - 1 : i
    j = j < 0 ? 0 : j >= this.rows ? this.rows - 1 : j
    return this.data[j * this.cols + i] * this.unit - this.datum
  }
  height(x, z) {
    if (this.flat) return 0
    const u = (x - this.x0) / this.spacing, v = (-z - this.y0) / this.spacing
    const i = floor(u), j = floor(v), fu = u - i, fv = v - j
    const sw = this.at(i, j), se = this.at(i + 1, j), nw = this.at(i, j + 1)
    if (fu + fv <= 1) return sw + fu * (se - sw) + fv * (nw - sw)
    const ne = this.at(i + 1, j + 1)
    return ne + (1 - fu) * (nw - ne) + (1 - fv) * (se - ne)
  }
  // Rise per metre towards east and towards north on the triangle under a point.
  slope(x, z, out = {}) {
    if (this.flat) { out.east = out.north = 0; return out }
    const u = (x - this.x0) / this.spacing, v = (-z - this.y0) / this.spacing
    const i = floor(u), j = floor(v), fu = u - i, fv = v - j
    const se = this.at(i + 1, j), nw = this.at(i, j + 1)
    if (fu + fv <= 1) {
      const sw = this.at(i, j)
      out.east = (se - sw) / this.spacing
      out.north = (nw - sw) / this.spacing
    } else {
      const ne = this.at(i + 1, j + 1)
      out.east = (ne - nw) / this.spacing
      out.north = (ne - se) / this.spacing
    }
    return out
  }
  // Unit normal of the ground in game space (x east, y up, z south).
  normal(x, z, out = [0, 1, 0]) {
    const s = this.slope(x, z, this._s ?? (this._s = {}))
    const l = hypot(s.east, 1, s.north)
    out[0] = -s.east / l
    out[1] = 1 / l
    out[2] = s.north / l
    return out
  }
  // Smoothed normal at a grid sample, for the ground mesh. Uses one-sided span at the outer border.
  nodeNormal(i, j, out = [0, 1, 0]) {
    const i0 = max(0, i - 1), i1 = min(this.cols - 1, i + 1), j0 = max(0, j - 1), j1 = min(this.rows - 1, j + 1)
    const dx = (i1 - i0) * this.spacing || this.spacing, dz = (j1 - j0) * this.spacing || this.spacing
    const e = (this.at(i1, j) - this.at(i0, j)) / dx, n = (this.at(i, j1) - this.at(i, j0)) / dz
    const l = hypot(e, 1, n)
    out[0] = -e / l
    out[1] = 1 / l
    out[2] = n / l
    return out
  }
}

// ---- laying flat geometry on the ground ---------------------------------------------------------
// drape() takes triangles whose y is a height ABOVE the ground and returns triangles that follow it
// exactly: every input triangle is cut along the grid lines and cell diagonals it crosses.
// position: xyz per vertex. extras: [{ data, size }] per-vertex attributes interpolated across cuts.
// Returns { position, normal, extras: [arrays] } as plain arrays.
const BUF_A = [], BUF_B = []
function clip(poly, n, ax, az, bx, bz, cx, cz, kx, kz, kc, out) {
  // Keep the side where kx·x + kz·z + kc >= 0. Vertices are barycentric weights (3 per vertex).
  let m = 0
  let pw0 = poly[3 * n - 3], pw1 = poly[3 * n - 2], pw2 = poly[3 * n - 1]
  let pd = kx * (pw0 * ax + pw1 * bx + pw2 * cx) + kz * (pw0 * az + pw1 * bz + pw2 * cz) + kc
  for (let i = 0; i < n; i++) {
    const w0 = poly[3 * i], w1 = poly[3 * i + 1], w2 = poly[3 * i + 2]
    const d = kx * (w0 * ax + w1 * bx + w2 * cx) + kz * (w0 * az + w1 * bz + w2 * cz) + kc
    if (d >= 0 !== pd >= 0) {
      const t = pd / (pd - d)
      out[m++] = pw0 + (w0 - pw0) * t; out[m++] = pw1 + (w1 - pw1) * t; out[m++] = pw2 + (w2 - pw2) * t
    }
    if (d >= 0) { out[m++] = w0; out[m++] = w1; out[m++] = w2 }
    pw0 = w0; pw1 = w1; pw2 = w2; pd = d
  }
  return m / 3
}
export function drape(terrain, position, extras = []) {
  const P = [], N = [], E = extras.map(() => [])
  const nrm = [0, 1, 0], sp = terrain.spacing, X0 = terrain.x0, Y0 = terrain.y0
  const emit = (x, z, lift, tri, w0, w1, w2) => {
    P.push(x, terrain.height(x, z) + lift, z)
    for (let k = 0; k < extras.length; k++) {
      const { data, size } = extras[k], o = tri * 3 * size
      for (let c = 0; c < size; c++) E[k].push(w0 * data[o + c] + w1 * data[o + size + c] + w2 * data[o + 2 * size + c])
    }
  }
  const tris = position.length / 9
  for (let t = 0; t < tris; t++) {
    const o = t * 9
    const ax = position[o], ay = position[o + 1], az = position[o + 2]
    const bx = position[o + 3], by = position[o + 4], bz = position[o + 5]
    const cx = position[o + 6], cy = position[o + 7], cz = position[o + 8]
    if (terrain.flat) {
      P.push(ax, ay, az, bx, by, bz, cx, cy, cz)
      N.push(0, 1, 0, 0, 1, 0, 0, 1, 0)
      for (let k = 0; k < extras.length; k++) { const { data, size } = extras[k]; for (let c = 0; c < 3 * size; c++) E[k].push(data[t * 3 * size + c]) }
      continue
    }
    const ua = (ax - X0) / sp, va = (-az - Y0) / sp, ub = (bx - X0) / sp, vb = (-bz - Y0) / sp, uc = (cx - X0) / sp, vc = (-cz - Y0) / sp
    const i0 = floor(min(ua, ub, uc)), i1 = floor(max(ua, ub, uc)), j0 = floor(min(va, vb, vc)), j1 = floor(max(va, vb, vc))
    if (i0 === i1 && j0 === j1) {
      const sa = ua - i0 + va - j0 <= 1, sb = ub - i0 + vb - j0 <= 1, sc = uc - i0 + vc - j0 <= 1
      if (sa === sb && sb === sc) {
        // Entirely on one ground triangle: nothing to cut.
        emit(ax, az, ay, t, 1, 0, 0); emit(bx, bz, by, t, 0, 1, 0); emit(cx, cz, cy, t, 0, 0, 1)
        terrain.normal((ax + bx + cx) / 3, (az + bz + cz) / 3, nrm)
        N.push(nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2], nrm[0], nrm[1], nrm[2])
        continue
      }
    }
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++)
        for (let half = 0; half < 2; half++) {
          // In grid units: u = (x − X0)/sp, v = (−z − Y0)/sp. Lines as kx·x + kz·z + kc >= 0.
          let poly = BUF_A, other = BUF_B, n = 3
          poly[0] = 1; poly[1] = 0; poly[2] = 0; poly[3] = 0; poly[4] = 1; poly[5] = 0; poly[6] = 0; poly[7] = 0; poly[8] = 1
          const k = 1 / sp
          const planes = half === 0
            ? [[k, 0, -X0 * k - i], [0, -k, -Y0 * k - j], [-k, k, (X0 + Y0) * k + i + j + 1]]
            : [[-k, 0, X0 * k + i + 1], [0, k, Y0 * k + j + 1], [k, -k, -(X0 + Y0) * k - i - j - 1]]
          for (const [kx, kz, kc] of planes) {
            n = clip(poly, n, ax, az, bx, bz, cx, cz, kx, kz, kc, other)
            const swap = poly; poly = other; other = swap
            if (n < 3) break
          }
          if (n < 3) continue
          // Fan the convex piece. Its normal is that of the ground triangle it lies on.
          const px = [], pz = [], pl = []
          for (let q = 0; q < n; q++) {
            const w0 = poly[3 * q], w1 = poly[3 * q + 1], w2 = poly[3 * q + 2]
            px.push(w0 * ax + w1 * bx + w2 * cx); pz.push(w0 * az + w1 * bz + w2 * cz); pl.push(w0 * ay + w1 * by + w2 * cy)
          }
          let mx = 0, mz = 0
          for (let q = 0; q < n; q++) { mx += px[q]; mz += pz[q] }
          terrain.normal(mx / n, mz / n, nrm)
          for (let q = 1; q < n - 1; q++) {
            const area = abs((px[q] - px[0]) * (pz[q + 1] - pz[0]) - (px[q + 1] - px[0]) * (pz[q] - pz[0]))
            if (area < 1e-5) continue
            for (const v of [0, q, q + 1]) {
              emit(px[v], pz[v], pl[v], t, poly[3 * v], poly[3 * v + 1], poly[3 * v + 2])
              N.push(nrm[0], nrm[1], nrm[2])
            }
          }
        }
  }
  return { position: P, normal: N, extras: E }
}
