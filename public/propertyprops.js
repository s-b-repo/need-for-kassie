// What stands at a place of his own: the front of each of the eight homes with its gate, lamps and the light in the window, a
// lock-up with a roller door, and the agent's board. All of it is made once, before the drive; then the nearest home and
// the nearest lock-up are put in their place (propertylife.js says when), so nothing is built or compiled on the way.
//
//   const props = createPropertyProps(h)
//   props.home(place, look)     place { x, y, z, h, style }: the plot is to the right of heading h. null puts it away
//   props.lockup(place, look)   look { mine, name, price, lit (0 or 1), hum, hot }
//   props.frame(dt, night)      lamps, the light on the pavement, the doors
//   props.open(what, on)        'gate' or 'door', slides or rolls open
import * as THREE from './three.module.min.js'

const { atan2, sin, cos, min, max, abs, PI } = Math
const PLASTER = 0, BRICK = 1, SHEET = 2, WARM = 0xffc27a
const col = (hex) => new THREE.Color(hex)

// Grey pictures that a corner's colour is laid over: plaster, face brick, and sheet iron or roof tiles.
function grain(draw, size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const grey = (n) => 'rgb(' + n + ',' + n + ',' + n + ')'
const plaster = (g, s) => { g.fillStyle = grey(238); g.fillRect(0, 0, s, s); for (let i = 0; i < 900; i++) { g.fillStyle = grey(226 + ((i * 37) % 28)); g.fillRect((i * 53) % s, (i * 97) % s, 2, 2) } }
const brick = (g, s) => {
  g.fillStyle = grey(176); g.fillRect(0, 0, s, s)
  for (let r = 0; r < 8; r++) for (let k = -1; k < 4; k++) { g.fillStyle = grey(212 + ((r * 7 + k * 13 + 26) % 40)); g.fillRect(k * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14) }
}
const sheet = (g, s) => { for (let x = 0; x < s; x++) { const k = sin((x / s) * PI * 16); g.fillStyle = grey(Math.round(214 + 38 * k)); g.fillRect(x, 0, 1, s) } g.fillStyle = grey(150); g.fillRect(0, 0, s, 2) }

// Collects boxes and slopes, one list for each kind of surface.
function maker() {
  const kinds = [0, 1, 2].map(() => ({ p: [], n: [], c: [], uv: [] })), panes = { p: [], n: [], uv: [] }, lamps = []
  function face(kind, a, b, c, d, colour) {
    const k = kinds[kind], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1, w = Math.hypot(ux, uy, uz) / 2, t = Math.hypot(vx, vy, vz) / 2
    const uv = [[0, 0], [w, 0], [w, t], [0, t]], q = [a, b, c, d]
    for (const i of [0, 1, 2, 0, 2, 3]) { k.p.push(...q[i]); k.n.push(nx / l, ny / l, nz / l); k.c.push(colour.r, colour.g, colour.b); k.uv.push(...uv[i]) }
  }
  const m = {
    lamps,
    box(kind, x0, x1, y0, y1, z0, z1, hex) {
      const c = col(hex)
      face(kind, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c)
      face(kind, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c)
      face(kind, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c)
      face(kind, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c)
      face(kind, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c)
    },
    // A roof with its ridge along the street, and the two ends filled in; eaves out over the walls. hip: metres the ridge is shorter at each end.
    roof(x0, x1, z0, z1, y, up, hex, wall, wallHex, { hip = 0, over = 0.45 } = {}) {
      const c = col(hex), w = col(wallHex), zm = (z0 + z1) / 2, a0 = x0 - over, a1 = x1 + over, b0 = z0 - over, b1 = z1 + over, e = y - (up * over) / ((z1 - z0) / 2)
      face(SHEET, [a0, e, b1], [a1, e, b1], [a1 - hip, y + up, zm], [a0 + hip, y + up, zm], c)
      face(SHEET, [a1, e, b0], [a0, e, b0], [a0 + hip, y + up, zm], [a1 - hip, y + up, zm], c)
      for (const [x, s] of [[x0, -1], [x1, 1]]) {
        const X = hip ? (s < 0 ? a0 : a1) : x, top = hip ? X - s * hip : x, lo = hip ? e : y, f = hip ? b1 : z1, b = hip ? b0 : z0
        if (s > 0) face(hip ? SHEET : wall, [X, lo, f], [X, lo, b], [top, y + up, zm], [top, y + up, zm], hip ? c : w)
        else face(hip ? SHEET : wall, [X, lo, b], [X, lo, f], [top, y + up, zm], [top, y + up, zm], hip ? c : w)
      }
      // The gutter board.
      m.box(PLASTER, a0, a1, e - 0.16, e, b1 - 0.05, b1, 0xe9e6dd)
    },
    slope(x0, x1, z0, z1, yBack, yFront, hex) {
      const c = col(hex)
      face(SHEET, [x0, yFront, z1], [x1, yFront, z1], [x1, yBack, z0], [x0, yBack, z0], c)
      m.box(SHEET, x0, x1, yFront - 0.09, yFront, z1 - 0.04, z1, hex)
    },
    // A window with somebody behind the curtain. facing the street
    pane(x0, x1, y0, y1, z, frame = 0xf2efe6) {
      const q = [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], uv = [[0, 0], [1, 0], [1, 1], [0, 1]]
      for (const i of [0, 1, 2, 0, 2, 3]) { panes.p.push(...q[i]); panes.n.push(0, 0, 1); panes.uv.push(...uv[i]) }
      m.box(PLASTER, x0 - 0.1, x1 + 0.1, y0 - 0.12, y0, z - 0.05, z + 0.1, frame)
      m.box(PLASTER, x0 - 0.1, x1 + 0.1, y1, y1 + 0.09, z - 0.05, z + 0.06, frame)
      for (const x of [x0 - 0.1, x1]) m.box(PLASTER, x, x + 0.1, y0, y1, z - 0.05, z + 0.06, frame)
    },
    lamp(x, y, z, r = 0.15) { lamps.push([x, y, z, r]) },
    // Pillars, a wall on both sides and their lamps; the gate itself is a mesh of its own, because it moves.
    front(wide, gap, high, kind, hex, cap = 0xd8d2c4) {
      for (const s of [-1, 1]) {
        const a = s * (gap / 2 + 0.25), b = s * (wide / 2)
        m.box(kind, min(a, b), max(a, b), -1.5, high, -0.2, 0, hex)
        m.box(PLASTER, min(a, b), max(a, b), high, high + 0.07, -0.25, 0.05, cap)
        m.box(kind, a - 0.25, a + 0.25, -1.5, high + 0.35, -0.36, 0.14, hex)
        m.box(PLASTER, a - 0.31, a + 0.31, high + 0.35, high + 0.44, -0.42, 0.2, cap)
        m.lamp(a, high + 0.62, -0.11)
      }
    },
    tree(x, z, high, r, hex) {
      m.box(PLASTER, x - 0.09, x + 0.09, 0, high, z - 0.09, z + 0.09, 0x5b4632)
      for (const [dx, dy, dz, k] of [[0, 0, 0, 1], [0.5 * r, -0.15 * r, 0.2 * r, 0.7], [-0.45 * r, -0.1 * r, -0.25 * r, 0.75], [0.1 * r, 0.45 * r, 0.1 * r, 0.65]]) m.ball(x + dx, high + dy, z + dz, r * k, hex)
    },
    ball(x, y, z, r, hex) {
      const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position, n = g.attributes.normal, k = kinds[PLASTER], base = col(hex)
      for (let i = 0; i < p.count; i++) { const shade = 0.72 + 0.28 * ((n.getY(i) + 1) / 2); k.p.push(x + p.getX(i), y + p.getY(i) * 0.85, z + p.getZ(i)); k.n.push(n.getX(i), n.getY(i), n.getZ(i)); k.c.push(base.r * shade, base.g * shade, base.b * shade); k.uv.push(0, 0) }
      g.dispose()
    },
    done() {
      const geo = ({ p, n, c, uv }) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); if (c) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g }
      return { solid: kinds.map((k) => (k.p.length ? geo(k) : null)), panes: panes.p.length ? geo(panes) : null, lamps }
    },
  }
  return m
}

// The eight fronts. The street is at +z, the front of the plot at z = 0. Each returns the gate's width and its look.
const STYLES = {
  room(m) {
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.box(PLASTER, s * (2 + i * 1.15) - 0.05, s * (2 + i * 1.15) + 0.05, -1, 1.35, -0.06, 0.04, 0x8d8f8c)
    for (const y of [0.35, 0.75, 1.15]) for (const s of [-1, 1]) m.box(PLASTER, min(s * 2, s * 4.4), max(s * 2, s * 4.4), y, y + 0.03, -0.03, 0, 0xb9bcb8)
    m.box(BRICK, -3.6, 1.2, -1.5, 2.45, -6.4, -3, 0xb06a4a)
    m.slope(-3.95, 1.55, -6.7, -2.4, 2.45, 2.75, 0xa7adaf)
    m.box(PLASTER, -0.5, 0.4, 0, 2.02, -3, -2.95, 0x2f6b4d)
    m.pane(-2.9, -1.4, 0.95, 1.95, -2.94)
    m.lamp(0.75, 2.15, -2.88, 0.1)
    // The tank, the step and the washing.
    for (let i = 0; i < 6; i++) { const a = (i * PI) / 6; m.box(PLASTER, 3 - 0.62 * abs(cos(a)) - 0.08, 3 + 0.62 * abs(cos(a)) + 0.08, 0, 1.75, -4.4 - 0.62 * abs(sin(a)) - 0.08, -4.4 + 0.62 * abs(sin(a)) + 0.08, 0x2d5a3a) }
    m.box(PLASTER, -0.8, 0.7, -0.6, 0.14, -2.95, -2.2, 0x9a8f80)
    for (const x of [1.75, 4.2]) m.box(PLASTER, x - 0.04, x + 0.04, 0, 1.9, -2.24, -2.16, 0x6f6f6f)
    m.box(PLASTER, 1.75, 4.2, 1.84, 1.86, -2.21, -2.19, 0xdddddd)
    for (const [x, w, hex, l] of [[2, 0.6, 0xc9453a, 0.75], [2.75, 0.5, 0xf0ede2, 0.6], [3.4, 0.6, 0x3a63a8, 0.95]]) m.box(PLASTER, x, x + w, 1.84 - l, 1.84, -2.22, -2.18, hex)
    return { gap: 3.6, gate: 'bars', high: 1.3, colour: 0x7a7f82 }
  },
  flat(m) {
    m.box(PLASTER, -3.4, 3.4, -1.5, 13.6, -2.5, -0.5, 0xc9b48c)
    m.box(PLASTER, -3.5, 3.5, 13.6, 13.9, -2.55, -0.35, 0x8d7a5a)
    for (let f = 1; f < 4; f++) {
      const y = 0.9 + f * 3.1
      m.box(PLASTER, -3.3, 3.3, y - 0.28, y, -0.6, 0.45, 0xa8946c)
      for (let x = -3.2; x <= 3.21; x += 0.4) m.box(PLASTER, x - 0.02, x + 0.02, y, y + 0.95, 0.37, 0.41, 0x33373c)
      m.box(PLASTER, -3.25, 3.25, y + 0.95, y + 1, 0.35, 0.43, 0x33373c)
      m.pane(-2.7, -0.7, y + 0.35, y + 2, -0.46); m.pane(0.9, 2.7, y + 0.35, y + 2, -0.46)
    }
    m.box(PLASTER, -2.4, 2.4, 2.75, 3, -0.6, 1.1, 0x4a2f22)
    m.box(PLASTER, -1.3, 1.3, 0, 2.5, -0.5, -0.44, 0x20262c)
    for (const x of [-1.32, -0.02, 1.26]) m.box(PLASTER, x, x + 0.06, 0, 2.5, -0.46, -0.38, 0xb08d3e)
    m.box(PLASTER, 1.6, 1.95, 1.1, 1.75, -0.5, -0.42, 0x8b9196)
    m.pane(-3.1, -1.7, 0.9, 2.1, -0.46)
    for (const x of [-1.5, 0, 1.5]) m.lamp(x, 2.7, 0.3, 0.09)
    return { gap: 2.6, gate: null, high: 2.4, colour: 0x20262c }
  },
  cottage(m) {
    m.front(14, 3.6, 1.05, BRICK, 0xa35b41, 0xe6dfcf)
    m.box(PLASTER, -5.6, 5.6, -1.5, 3, -9.6, -4.6, 0xe9dcb8)
    m.roof(-5.6, 5.6, -9.6, -4.6, 3, 2.2, 0x8a3527, PLASTER, 0xe9dcb8, { hip: 2 })
    m.box(PLASTER, -5.6, 5.6, -1, 0.28, -4.6, -2.9, 0x8e2f24)
    m.slope(-5.9, 5.9, -4.7, -2.6, 2.95, 2.5, 0x8a3527)
    for (const x of [-5.4, -2.7, 1.2, 5.4]) m.box(PLASTER, x - 0.08, x + 0.08, 0.28, 2.5, -3.05, -2.89, 0xf6f2e6)
    for (let x = -5.3; x < 5.4; x += 0.3) if (x < -1.2 || x > 1.3) m.box(PLASTER, x, x + 0.05, 0.28, 0.95, -2.99, -2.95, 0xf6f2e6)
    m.box(PLASTER, -0.5, 0.5, 0.28, 2.35, -4.6, -4.54, 0x2d5b45)
    m.pane(-4.4, -2.1, 1.05, 2.3, -4.53); m.pane(2.1, 4.4, 1.05, 2.3, -4.53)
    m.lamp(0, 2.3, -3.2, 0.12)
    m.tree(5.3, -1.6, 1.9, 1.05, 0x4c7a35)
    for (const [x, y, z] of [[4.8, 1.7, -0.9], [5.9, 2, -0.85], [5.3, 2.5, -0.75], [4.5, 2.3, -1.2]]) m.ball(x, y, z, 0.09, 0xf2d23c)
    for (let x = -6.2; x < -2.4; x += 0.8) m.ball(x, 0.25, -1, 0.45, 0x5c8a3f)
    return { gap: 3.6, gate: 'pickets', high: 1.1, colour: 0xf6f2e6 }
  },
  house(m) {
    m.front(16, 4, 1.7, BRICK, 0x9a5238)
    m.box(BRICK, -7.2, 1.4, -1.5, 2.9, -10.6, -5, 0xa65b3f)
    m.box(BRICK, 1.4, 7.4, -1.5, 2.7, -10.6, -4.2, 0xa65b3f)
    m.roof(-7.2, 1.4, -10.6, -5, 2.9, 2.1, 0x5a4a42, BRICK, 0xa65b3f)
    m.roof(1.4, 7.4, -10.6, -4.2, 2.7, 2, 0x5a4a42, BRICK, 0xa65b3f)
    m.box(SHEET, 1.9, 4.25, 0, 2.2, -4.2, -4.13, 0xe9e4d6); m.box(SHEET, 4.6, 6.95, 0, 2.2, -4.2, -4.13, 0xe9e4d6)
    m.box(PLASTER, -1.6, -0.6, 0, 2.15, -5, -4.93, 0x5a3420)
    m.pane(-6.4, -4.3, 0.9, 2.2, -4.92); m.pane(-3.7, -2.3, 0.9, 2.2, -4.92)
    m.box(PLASTER, -2, 7.2, -0.3, 0.03, -4.2, 0, 0x8d8478)
    m.lamp(-0.25, 2.2, -4.85, 0.1); m.lamp(4.42, 2.35, -4.05, 0.1)
    m.box(PLASTER, -7.4, -2.3, -0.3, 0.05, -4.9, -0.3, 0x5f8a42)
    m.tree(-6, -2.2, 2.4, 1.3, 0x3f7034)
    return { gap: 4, gate: 'slats', high: 1.7, colour: 0x2f3236 }
  },
  modern(m) {
    m.front(15, 4, 2, PLASTER, 0x55595e, 0x2c2f33)
    m.box(PLASTER, -7, 7, -1.5, 3, -9.6, -4.4, 0xf1f0ec)
    m.box(PLASTER, -5.4, 7.2, 3, 6, -9.6, -3.7, 0x3b3f45)
    m.box(PLASTER, -7, 3.2, 6, 8.8, -9.6, -4.6, 0xf1f0ec)
    m.box(PLASTER, -7.2, 3.4, 8.8, 9, -9.7, -4.4, 0x2c2f33)
    m.box(PLASTER, 3.2, 7, 6, 6.9, -3.86, -3.8, 0x9fc0cc)
    m.pane(-5, -1.6, 3.5, 5.6, -3.62, 0x2c2f33); m.pane(-1.2, 2.4, 3.5, 5.6, -3.62, 0x2c2f33); m.pane(2.8, 6.6, 3.5, 5.6, -3.62, 0x2c2f33)
    m.pane(-6.4, -2.4, 6.5, 8.4, -4.52, 0x2c2f33); m.pane(-1.8, 2.6, 6.5, 8.4, -4.52, 0x2c2f33)
    m.box(PLASTER, -6.6, -5.4, 0, 2.5, -4.4, -4.33, 0x8a5a34)
    m.box(SHEET, 0.4, 6.2, 0, 2.4, -4.4, -4.33, 0x4a4e54)
    m.pane(-4.7, -0.4, 0.7, 2.4, -4.32, 0x2c2f33)
    m.lamp(-5, 2.65, -4.25, 0.1); m.lamp(3.3, 2.75, -3.9, 0.1)
    for (let x = -6.8; x < -2.4; x += 0.7) m.ball(x, 0.4, -1, 0.42, 0x4d7a45)
    return { gap: 4, gate: 'slats', high: 1.9, colour: 0x2c2f33 }
  },
  villa(m) {
    m.front(20, 4.4, 2.3, PLASTER, 0xf0e6d2, 0xcaa97a)
    m.box(PLASTER, -9, 9, -1.5, 5.9, -12.4, -6.2, 0xf3ead8)
    m.roof(-9, 9, -12.4, -6.2, 5.9, 2.3, 0x9c5a3c, PLASTER, 0xf3ead8, { hip: 3.4, over: 0.7 })
    m.box(PLASTER, -2.8, 2.8, 4.9, 5.4, -6.2, -4, 0xf7f1e4); m.box(PLASTER, -3, 3, 5.4, 5.6, -6.2, -3.8, 0xcaa97a)
    for (const x of [-2.4, -0.9, 0.9, 2.4]) { m.box(PLASTER, x - 0.18, x + 0.18, 0, 4.9, -4.5, -4.14, 0xf7f1e4); m.box(PLASTER, x - 0.27, x + 0.27, 0, 0.3, -4.6, -4.05, 0xe5dac3) }
    m.box(PLASTER, -3, 3, -1, 0.12, -6.2, -3.7, 0xb9a68a)
    m.box(PLASTER, -0.75, 0.75, 0.12, 2.75, -6.2, -6.12, 0x54301c)
    for (const x of [-8, -5.4, 3.8, 6.4]) { m.pane(x, x + 1.6, 0.9, 2.6, -6.12); m.pane(x, x + 1.6, 3.7, 5.1, -6.12) }
    m.pane(-1.2, 1.2, 3.4, 4.7, -6.12)
    m.lamp(-1.2, 2.7, -6, 0.12); m.lamp(1.2, 2.7, -6, 0.12)
    m.box(PLASTER, -2, 2, -0.3, 0.02, -3.7, 0, 0xb7ab98)
    for (const s of [-1, 1]) { m.box(PLASTER, min(s * 2.2, s * 9.7), max(s * 2.2, s * 9.7), -0.3, 0.05, -6, -0.3, 0x5a8c40); for (let i = 0; i < 6; i++) m.ball(s * (3 + i * 1.2), 0.45, -0.9, 0.55, 0x3f6e36); m.tree(s * 7.4, -3.4, 3.4, 1.5, 0x3a6a33) }
    return { gap: 4.4, gate: 'iron', high: 2.4, colour: 0x1d2024 }
  },
  tower(m) {
    m.box(PLASTER, -8, 8, -1.5, 3.9, -9.6, -3.2, 0x2a3138)
    m.box(PLASTER, -8.6, 8.6, 3.9, 4.25, -9.7, -1, 0xd9d4c8)
    for (let f = 0; f < 11; f++) {
      const y = 4.25 + f * 3.4
      m.box(PLASTER, -7, 7, y, y + 0.7, -9.5, -3.6, 0xdcd8cd)
      m.box(PLASTER, -6.8, 6.8, y + 0.7, y + 3.4, -9.4, -3.8, 0x33485a)
      if (f % 3 === 1) m.pane(-6 + (f % 4) * 2.4, -4 + (f % 4) * 2.4, y + 0.95, y + 3.1, -3.77, 0xdcd8cd)
    }
    // His: the whole top, lit from end to end.
    m.box(PLASTER, -7.4, 7.4, 41.65, 42.3, -9.7, -3.2, 0xb08d3e)
    m.box(PLASTER, -6, 6, 42.3, 45.6, -9.2, -4.6, 0x2a3138)
    m.pane(-5.8, -2, 42.6, 45.2, -4.55, 0xb08d3e); m.pane(-1.8, 1.8, 42.6, 45.2, -4.55, 0xb08d3e); m.pane(2, 5.8, 42.6, 45.2, -4.55, 0xb08d3e)
    m.box(PLASTER, -6.4, 6.4, 45.6, 45.95, -9.4, -4, 0xd9d4c8)
    m.pane(-7.4, -3, 0.4, 3.4, -3.15, 0xb08d3e); m.pane(3, 7.4, 0.4, 3.4, -3.15, 0xb08d3e)
    m.box(PLASTER, -2.2, 2.2, 0, 3.1, -3.2, -3.12, 0x11161b)
    for (const x of [-2.25, -0.04, 2.17]) m.box(PLASTER, x, x + 0.08, 0, 3.1, -3.14, -3.04, 0xb08d3e)
    for (const s of [-1, 1]) { m.box(PLASTER, s * 7.6 - 0.15, s * 7.6 + 0.15, 0, 3.9, -1.5, -1.2, 0xb08d3e); m.box(PLASTER, s * 5 - 1.6, s * 5 + 1.6, -0.3, 0.55, -1, -0.2, 0x8f8a80); for (let i = -1; i < 2; i++) m.ball(s * 5 + i * 0.95, 0.85, -0.6, 0.48, 0x44743b) }
    for (const x of [-3, -1, 1, 3]) m.lamp(x, 3.8, -1.7, 0.09)
    return { gap: 4.4, gate: null, high: 3, colour: 0x11161b }
  },
  estate(m) {
    m.front(24, 5.4, 2.2, BRICK, 0xb79f7e, 0xe9e0cc)
    // The gatehouse under thatch, and the arch with the name of the place.
    m.box(BRICK, 3.6, 7.4, -1.5, 2.7, -5, -1.4, 0xb79f7e)
    m.roof(3.6, 7.4, -5, -1.4, 2.7, 1.9, 0x8f7a55, BRICK, 0xb79f7e, { hip: 1.4, over: 0.8 })
    m.pane(4.6, 6.4, 1, 2.2, -1.32)
    for (const s of [-1, 1]) m.box(BRICK, s * 3 - 0.35, s * 3 + 0.35, -1.5, 4.6, -0.5, 0.2, 0xb79f7e)
    m.box(PLASTER, -3.6, 3.6, 4.6, 5.2, -0.45, 0.15, 0x3a2a1c)
    // The house at the end of the drive.
    m.box(PLASTER, -11.4, 1.8, -1.5, 5.6, -13.4, -8.4, 0xf4efe3)
    m.roof(-11.4, 1.8, -13.4, -8.4, 5.6, 3, 0x7d6a48, PLASTER, 0xf4efe3, { over: 0.8 })
    for (const x of [-10.6, -8, -2.2, 0]) { m.pane(x, x + 1.4, 0.9, 2.5, -8.32); m.pane(x, x + 1.4, 3.6, 4.9, -8.32) }
    m.box(PLASTER, -5.6, -4.2, 0, 2.6, -8.4, -8.32, 0x4a2c1a)
    m.lamp(-6, 2.6, -8.2, 0.12); m.lamp(-3.8, 2.6, -8.2, 0.12); m.lamp(5.5, 2.75, -0.7, 0.1)
    // White rails and a paddock, with somebody in it who does not look up.
    for (const y of [0.45, 0.95]) m.box(PLASTER, 3.4, 11.6, y, y + 0.1, -6.55, -6.45, 0xf5f3ec)
    for (let x = 3.4; x < 11.7; x += 1.6) m.box(PLASTER, x - 0.06, x + 0.06, 0, 1.15, -6.56, -6.44, 0xf5f3ec)
    const coat = 0x5a3622
    m.box(PLASTER, 7.6, 9.2, 0.95, 1.6, -9.6, -9.05, coat); for (const x of [7.7, 9]) for (const z of [-9.55, -9.2]) m.box(PLASTER, x, x + 0.13, 0, 0.95, z, z + 0.13, coat)
    m.box(PLASTER, 9.1, 9.45, 0.9, 1.75, -9.45, -9.2, coat); m.box(PLASTER, 9.3, 9.95, 0.55, 0.85, -9.45, -9.2, coat); m.box(PLASTER, 7.48, 7.6, 0.6, 1.5, -9.38, -9.27, 0x1d130d)
    m.box(PLASTER, -2.6, 2.6, -0.3, 0.02, -8, 0, 0x9c8f7b)
    m.box(PLASTER, -11.8, -2.7, -0.3, 0.04, -8.3, -0.3, 0x5a8c40); m.box(PLASTER, 2.7, 11.8, -0.3, 0.04, -13.8, -0.3, 0x6a9448)
    for (const x of [-10.5, -7.2]) m.tree(x, -3.4, 3.8, 1.7, 0x3a6a33)
    return { gap: 5.4, gate: 'iron', high: 2.5, colour: 0x1d2024 }
  },
}

export function createPropertyProps(h) {
  const { scene } = h, owned = [], keep = (x) => (owned.push(x), x)
  const maps = [plaster, brick, sheet].map((d) => keep(grain(d)))
  const solids = maps.map((map, i) => keep(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: [0.92, 0.95, 0.7][i], side: i === SHEET ? THREE.DoubleSide : THREE.FrontSide })))
  // A curtain with a lamp behind it: drawn once, dark by day.
  const cloth = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d'), l = g.createRadialGradient(74, 66, 6, 64, 64, 92)
    l.addColorStop(0, '#fff3d2'); l.addColorStop(0.5, '#ffc873'); l.addColorStop(1, '#a8621f')
    g.fillStyle = l; g.fillRect(0, 0, 128, 128)
    for (const [x, w] of [[0, 34], [96, 32]]) for (let i = 0; i < w; i += 4) { g.fillStyle = i % 8 ? '#c4552fcc' : '#8f3a22cc'; g.fillRect(x + i, 0, 4, 128) }
    g.fillStyle = '#4a3422'; g.fillRect(62, 0, 3, 128); g.fillRect(0, 60, 128, 3)
    g.fillStyle = '#5b3a1e'; g.beginPath(); g.arc(84, 100, 9, 0, 7); g.fill(); g.fillRect(74, 108, 20, 20)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return keep(t)
  })()
  const glass = () => keep(new THREE.MeshStandardMaterial({ color: 0x3a4a58, roughness: 0.16, metalness: 0.2, emissive: 0xffffff, emissiveMap: cloth, emissiveIntensity: 0 }))
  const bulb = () => keep(new THREE.MeshBasicMaterial({ color: 0xdad5c8 }))
  const ball = keep(new THREE.SphereGeometry(1, 10, 8))
  const glow = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d'), l = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    l.addColorStop(0, '#fff'); l.addColorStop(0.4, '#777'); l.addColorStop(1, '#000')
    g.fillStyle = l; g.fillRect(0, 0, 64, 64)
    return keep(new THREE.CanvasTexture(c))
  })()
  const pool = () => { const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2)), keep(new THREE.MeshBasicMaterial({ map: glow, color: WARM, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))); m.visible = false; m.renderOrder = 2; return m }

  // ---- the agent's board, and the number on the gate -------------------------------------------------------------
  function board(w, height) {
    const c = document.createElement('canvas')
    c.width = 384; c.height = 256
    const map = keep(new THREE.CanvasTexture(c))
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    const mat = keep(new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1 })), g = new THREE.Group()
    for (const s of [1, -1]) { const f = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, (w * 2) / 3)), mat); f.position.set(0, height, 0.035 * s); if (s < 0) f.rotation.y = PI; g.add(f) }
    const post = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, height + w / 3, 0.05)), wood)
    post.position.set(0, (height + w / 3) / 2, 0)
    g.add(post)
    let shown = ''
    return { g, mat, show(big, line, foot, ink) {
      const key = big + line + foot
      if (key === shown) return
      shown = key
      const x = c.getContext('2d')
      x.fillStyle = '#f7f3e8'; x.fillRect(0, 0, 384, 256)
      x.fillStyle = ink; x.fillRect(0, 0, 384, 92); x.fillRect(0, 196, 384, 60)
      x.textAlign = 'center'; x.textBaseline = 'middle'
      x.fillStyle = '#fff'; x.font = 'italic 800 70px Barlow, sans-serif'; x.fillText(big, 192, 50, 360)
      x.fillStyle = '#16243a'; x.font = '800 62px Barlow, sans-serif'; x.fillText(line, 192, 146, 360)
      x.fillStyle = '#fff'; x.font = '700 44px Barlow, sans-serif'; x.fillText(foot, 192, 228, 360)
      map.needsUpdate = true
    } }
  }
  const wood = keep(new THREE.MeshStandardMaterial({ color: 0x6b5138, roughness: 0.9 }))

  // ---- the homes ---------------------------------------------------------------------------------------------------
  const parts = {}
  for (const [name, build] of Object.entries(STYLES)) { const m = maker(), gate = build(m); parts[name] = { ...m.done(), gate }; for (const g of [...parts[name].solid, parts[name].panes]) if (g) keep(g) }
  const metal = keep(new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 0.5, metalness: 0.4 }))
  const GATES = {}
  function gateOf(kind, gap, high) {
    const key = kind + gap + high
    if (GATES[key]) return GATES[key]
    const m = maker(), c = 0xffffff, w = gap / 2 - 0.02
    const bar = (x0, x1, y0, y1) => m.box(PLASTER, x0, x1, y0, y1, -0.05, 0, c)
    if (kind === 'slats') for (let y = 0.12; y < high; y += 0.2) bar(-w, w, y, y + 0.15)
    else if (kind === 'pickets') { for (let x = -w; x < w - 0.05; x += 0.22) bar(x, x + 0.12, 0.1, high + 0.08 * cos((x / w) * PI)); for (const y of [0.3, high - 0.3]) bar(-w, w, y, y + 0.08) }
    else { for (let x = -w; x < w; x += 0.17) bar(x, x + 0.035, 0.1, kind === 'iron' ? high + 0.35 * cos((x / w) * (PI / 2)) : high); for (const y of [0.14, high * 0.55, high - 0.1]) bar(-w, w, y, y + 0.06) }
    return (GATES[key] = keep(m.done().solid[PLASTER]))
  }
  function set(n) {
    const g = new THREE.Group(), meshes = solids.map((mat) => { const x = new THREE.Mesh(undefined, mat); x.castShadow = !h.low; x.receiveShadow = true; g.add(x); return x })
    const paneMat = glass(), panes = new THREE.Mesh(undefined, paneMat), bulbMat = bulb(), bulbs = new THREE.InstancedMesh(ball, bulbMat, n), light = pool()
    bulbs.frustumCulled = false
    g.add(panes, bulbs, light)
    g.visible = false
    scene.add(g)
    return { g, meshes, panes, paneMat, bulbs, bulbMat, light, at: null, lit: 0, on: 0, wants: 0, open: 0 }
  }
  const m4 = new THREE.Matrix4(), home = set(8), lock = set(2), sale = board(1.5, 1.75), plate = board(0.95, 2.75), slide = new THREE.Mesh(undefined, metal)
  slide.castShadow = !h.low
  home.g.add(slide, sale.g)
  lock.g.add(plate.g)
  function dress(s, p) {
    s.meshes.forEach((x, i) => { x.visible = !!p.solid[i]; if (p.solid[i]) x.geometry = p.solid[i] })
    s.panes.visible = !!p.panes
    if (p.panes) s.panes.geometry = p.panes
    p.lamps.forEach(([x, y, z, r], i) => { m4.makeScale(r, r, r).setPosition(x, y, z); s.bulbs.setMatrixAt(i, m4) })
    s.bulbs.count = p.lamps.length
    s.bulbs.instanceMatrix.needsUpdate = true
  }
  function stand(s, p) { s.g.position.set(p.x, p.y, p.z); s.g.rotation.y = atan2(-cos(p.h), -sin(p.h)); s.g.visible = true }

  // ---- a lock-up -----------------------------------------------------------------------------------------------------
  const shed = (() => {
    const m = maker(), blue = 0x5f7484
    for (const s of [-1, 1]) m.box(SHEET, s < 0 ? -2.2 : 2, s < 0 ? -2 : 2.2, -1.2, 3, -4.5, 0, blue)
    m.box(SHEET, -2, 2, -1.2, 3, -4.5, -4.36, 0x3b4650)
    m.box(SHEET, -2.2, 2.2, 2.62, 3.05, -0.14, 0.02, blue)
    m.box(SHEET, -2.3, 2.3, 3.05, 3.17, -4.6, 0.25, 0x8a9298)
    m.box(PLASTER, -2, 2, -0.4, 0.03, -4.4, 0.1, 0x77736b)
    for (let i = 0; i < 4; i++) { m.box(PLASTER, -1.7 + i * 0.85, -1 + i * 0.85, 0.03, 0.55, -4.3, -3.75, 0x8f6d43); if (i % 2) m.box(PLASTER, -1.65 + i * 0.85, -1.05 + i * 0.85, 0.55, 1, -4.25, -3.8, 0x7a5a36) }
    m.box(PLASTER, -1.95, -1.5, 0.9, 0.96, -3.6, -1, 0x9b9b95)
    m.lamp(0, 2.86, 0.16, 0.11)
    const d = m.done()
    d.solid.forEach((g) => g && keep(g))
    return d
  })()
  const shutter = (() => { const m = maker(); for (let y = 0; y < 2.6; y += 0.13) m.box(SHEET, -2, 2, y, y + 0.12, -0.12 - (y % 0.26 < 0.13 ? 0.02 : 0), -0.08, 0xffffff); return keep(m.done().solid[SHEET]) })()
  const doorMat = keep(new THREE.MeshStandardMaterial({ color: 0xb9762c, roughness: 0.6, metalness: 0.25 })), door = new THREE.Mesh(shutter, doorMat)
  door.castShadow = !h.low
  lock.g.add(door)
  dress(lock, shed)
  // Everything on the graphics card before the drive, not on the way there.
  dress(home, parts.villa)
  slide.geometry = gateOf('slats', 4, 1.7)
  home.g.visible = lock.g.visible = home.light.visible = lock.light.visible = true
  try { h.renderer.compile?.(home.g, h.camera, scene); h.renderer.compile?.(lock.g, h.camera, scene) } catch {}
  home.g.visible = lock.g.visible = home.light.visible = lock.light.visible = false

  function light(s, dt, night) {
    s.on += max(-dt * 2.5, min(dt * 2.5, s.lit - s.on))
    const k = s.on * min(1, night * 1.6)
    s.paneMat.emissiveIntensity = 1.25 * k
    s.bulbMat.color.setRGB(0.84 - 0.5 * night * (1 - s.on) + 0.9 * k, 0.82 - 0.5 * night * (1 - s.on) + 0.45 * k, 0.76 - 0.45 * night * (1 - s.on))
    s.light.visible = k > 0.02
    s.light.material.opacity = 0.42 * k
    s.open += max(-dt * 0.7, min(dt * 0.7, s.wants - s.open))
  }
  return {
    home(p, look) {
      if (!p) { home.g.visible = false; home.at = null; return }
      if (home.at !== p.id) {
        const q = parts[p.style]
        home.at = p.id
        home.open = home.wants = 0
        dress(home, q)
        slide.visible = !!q.gate.gate
        if (q.gate.gate) { slide.geometry = gateOf(q.gate.gate, q.gate.gap, q.gate.high); metal.color.setHex(q.gate.colour) }
        home.gap = q.gate.gap
        home.light.scale.set(q.gate.gap + 9, 1, 8)
        home.light.position.set(0, 0.06, 0.4)
        sale.g.position.set(q.gate.gap / 2 + 1.5, 0, 0.65)
        stand(home, p)
      }
      sale.g.visible = !look.mine
      if (!look.mine) sale.show('For sale', look.price, look.name, '#b3261e')
      home.lit = look.lit ? 1 : 0
    },
    lockup(p, look) {
      if (!p) { lock.g.visible = false; lock.at = null; return }
      if (lock.at !== p.id) {
        lock.at = p.id
        lock.open = lock.wants = 0
        lock.light.scale.set(7, 1, 5)
        lock.light.position.set(0, 0.06, 1.2)
        lock.meshes.forEach((m) => { m.scale.z = p.deep / 4.5 })
        plate.g.position.set(3, 0, -0.1)
        stand(lock, p)
      }
      doorMat.color.setHex(look.hot ? 0x5c6067 : look.mine ? 0xc98a2b : 0x7f8a92)
      plate.show(look.mine ? (look.hot ? 'Hot' : 'Yours') : 'For sale', look.mine ? look.name : look.price, look.mine ? 'Keep it quiet' : look.name, look.hot ? '#5c6067' : look.mine ? '#8a5a10' : '#b3261e')
      lock.lit = look.lit ? 1 : 0
    },
    open(what, on) { const s = what === 'gate' ? home : lock; s.wants = on ? 1 : 0 },
    get gate() { return home.open }, get door() { return lock.open },
    frame(dt, night) {
      if (home.g.visible) {
        light(home, dt, night)
        slide.position.set(-home.open * (home.gap + 0.1), 0, -0.3)
        sale.mat.emissiveIntensity = 0.1 + 0.08 * night
      }
      if (lock.g.visible) {
        light(lock, dt, night)
        // Rolled up behind the lintel.
        door.scale.y = max(0.04, 1 - lock.open)
        door.position.y = 2.6 * (1 - door.scale.y)
        plate.mat.emissiveIntensity = 0.1 + 0.08 * night
      }
    },
    dispose() {
      scene.remove(home.g, lock.g)
      home.bulbs.dispose(); lock.bulbs.dispose()
      for (const x of owned) x.dispose()
    },
  }
}
