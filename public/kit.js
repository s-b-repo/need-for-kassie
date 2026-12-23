// A small modelling kit for the things built in code instead of loaded: boxes, tubes, turned shapes and
// upright walls gathered into one geometry, so a whole tower or toll gantry is a single draw.
//
//   const k = new Kit()
//   k.box(w, h, d, x, y, z, colour, glow)      centred on (x, z), standing on y
//   k.tube(a, b, r, colour, sides, glow, r2)   from point a to point b
//   k.lathe([[r, y, colour, glow], ...], n)    turned round the y axis; a row's colour runs up to the next row
//   k.prism(ring, y0, y1, colour, {...})       a wall round an outline of [x, z] points
//   k.at(matrix, () => ...)                    draws what is inside moved by a matrix
//   k.mesh(name)                               the finished mesh, in the shared material
//
// glow: how strongly a face shines at night, in its own colour (night.value, 0 to 1).
import * as THREE from './three.module.min.js'
const { cos, sin, hypot, PI } = Math

export const night = { value: 0 }
export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.05, side: THREE.DoubleSide })
paint.name = 'kit'
paint.onBeforeCompile = (s) => {
  s.uniforms.uKitNight = night
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uKitNight;\nvarying float vGlow;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow * (0.06 + uKitNight);')
}
paint.customProgramCacheKey = () => 'kassie-kit'

const V = () => new THREE.Vector3()
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.g = []; this.m = null; this.a = V(); this.b = V(); this.q = V() }
  at(m, fn) { const was = this.m; this.m = was ? was.clone().multiply(m) : m; fn(); this.m = was }
  vertex(v, n, col, glow) {
    const { a, b, m } = this
    a.set(v[0], v[1], v[2]); b.set(n[0], n[1], n[2])
    if (m) { a.applyMatrix4(m); b.transformDirection(m) }
    this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.c.push(col[0], col[1], col[2]); this.g.push(glow)
  }
  // Four corners in order round the face, facing roughly the way 'out' points; ns: a normal for each corner.
  face(a, b, c, d, out, col, glow = 0, ns = null) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2]
    let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const l = hypot(...n)
    if (l < 1e-9) return
    n = n.map((x) => x / l)
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) { [b, d] = [d, b]; if (ns) ns = [ns[0], ns[3], ns[2], ns[1]]; n = n.map((x) => -x) }
    const N = ns ?? [n, n, n, n]
    for (const [v, k] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) this.vertex(v, N[k], col, glow)
  }
  box(w, h, d, x, y, z, col, glow = 0) {
    const X = [x - w / 2, x + w / 2], Y = [y, y + h], Z = [z - d / 2, z + d / 2]
    for (const s of [0, 1]) {
      const t = s * 2 - 1
      this.face([X[s], Y[0], Z[0]], [X[s], Y[0], Z[1]], [X[s], Y[1], Z[1]], [X[s], Y[1], Z[0]], [t, 0, 0], col, glow)
      this.face([X[0], Y[s], Z[0]], [X[1], Y[s], Z[0]], [X[1], Y[s], Z[1]], [X[0], Y[s], Z[1]], [0, t, 0], col, glow)
      this.face([X[0], Y[0], Z[s]], [X[1], Y[0], Z[s]], [X[1], Y[1], Z[s]], [X[0], Y[1], Z[s]], [0, 0, t], col, glow)
    }
  }
  tube(a, b, r, col, sides = 6, glow = 0, r2 = r) {
    const d = this.q.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize().clone()
    const u = V().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), v = V().crossVectors(d, u)
    const way = (i) => { const t = (i / sides) * 2 * PI, c = cos(t), s = sin(t); return [u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s] }
    const on = (p, w, R) => [p[0] + w[0] * R, p[1] + w[1] * R, p[2] + w[2] * R]
    for (let i = 0; i < sides; i++) {
      const w0 = way(i), w1 = way(i + 1)
      this.face(on(a, w0, r), on(a, w1, r), on(b, w1, r2), on(b, w0, r2), way(i + 0.5), col, glow, [w0, w1, w1, w0])
    }
  }
  // inside: faces the axis instead of away from it.
  lathe(rows, n = 32, { x = 0, z = 0, inside = false, from = 0, to = 2 * PI } = {}) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const [r0, y0, col, glow = 0] = rows[j], [r1, y1] = rows[j + 1]
      let nr = y1 - y0, ny = r0 - r1
      const l = hypot(nr, ny)
      if (l < 1e-6) continue
      const s = inside ? -1 : 1
      nr *= s / l; ny *= s / l
      for (let i = 0; i < n; i++) {
        const t0 = from + ((to - from) * i) / n, t1 = from + ((to - from) * (i + 1)) / n, c0 = cos(t0), s0 = sin(t0), c1 = cos(t1), s1 = sin(t1)
        const N0 = [c0 * nr, ny, s0 * nr], N1 = [c1 * nr, ny, s1 * nr], tint = typeof col === 'function' ? col(i, j) : col
        if (!tint) continue
        this.face([x + r0 * c0, y0, z + r0 * s0], [x + r0 * c1, y0, z + r0 * s1], [x + r1 * c1, y1, z + r1 * s1], [x + r1 * c0, y1, z + r1 * s0],
          [N0[0] + N1[0], 2 * ny, N0[2] + N1[2]], tint, typeof glow === 'function' ? glow(i, j) : glow, [N0, N1, N1, N0])
      }
    }
  }
  prism(ring, y0, y1, col, { grow = 0, cap = null, glow = 0 } = {}) {
    const n = ring.length, r = grow ? offset(ring, grow) : ring
    for (let i = 0; i < n; i++) {
      const a = r[i], b = r[(i + 1) % n], len = hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1e-3) continue
      const s = turn(ring), out = [(s * (b[1] - a[1])) / len, 0, (-s * (b[0] - a[0])) / len]
      this.face([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], out, col, glow)
    }
    if (cap) {
      const c = [r.reduce((t, p) => t + p[0], 0) / n, r.reduce((t, p) => t + p[1], 0) / n]
      for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; this.fan([c[0], y1, c[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [0, 1, 0], cap) }
    }
  }
  fan(a, b, c, n, col, glow = 0) {
    const y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
    for (const v of y * n[1] < 0 ? [a, c, b] : [a, b, c]) this.vertex(v, n, col, glow)
  }
  get triangles() { return this.p.length / 9 }
  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.g, 1))
    g.computeBoundingSphere()
    return g
  }
  mesh(name) {
    const m = new THREE.Mesh(this.geometry(), paint)
    m.name = name
    m.castShadow = m.receiveShadow = true
    return m
  }
}
// Which way round an outline runs: the sign that makes (dz, -dx) point out of it.
export function turn(ring) {
  let a = 0
  for (let i = 0, n = ring.length; i < n; i++) { const p = ring[i], q = ring[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1] }
  return a > 0 ? 1 : -1
}
// An outline pushed out from its middle.
export function offset(ring, d) {
  const n = ring.length, cx = ring.reduce((t, p) => t + p[0], 0) / n, cz = ring.reduce((t, p) => t + p[1], 0) / n
  return ring.map(([x, z]) => { const l = hypot(x - cx, z - cz) || 1; return [x + ((x - cx) / l) * d, z + ((z - cz) / l) * d] })
}
// A picture painted on a canvas, as a texture; null where there is no page (tests).
export function picture(w, h, draw) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
export const srgb = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b] }
