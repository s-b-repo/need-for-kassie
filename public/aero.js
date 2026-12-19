// Airfields: the runways, taxiways, aprons and helipads OpenStreetMap maps across Gauteng
// (public/map/aero.json, made by tools/osm_aero.py). The map pack draws the terminals and hangars as
// buildings; this lays the paved ground round them on the terrain and paints it: runway centre-line
// dashes, edge lines, threshold stripes, the runway number read by a pilot on the approach, aiming
// points, yellow taxiway lines, and a white H on each helipad. Grass strips are mown green, unpainted.
// A car drives on all of it as on the ground: nothing here is solid.
//
//   const aero = createAero({ scene, city, terrain, low, stamp })
//   aero.add(tile)      after city.add: lays this tile's airfield ground (once aero.json has loaded)
//   aero.remove(tile)   before city.remove
//   aero.paved(x, z)    true on an airfield's paved or mown ground (for grass.js, which should plant
//                       no tufts there: city.airfield = (x, z) => aero.paved(x, z))
//   aero.update()       nothing per frame (kept for the module pattern)
//   aero.count()        { tiles, triangles }
//   aero.ready          a promise, true once aero.json has loaded (false if it is missing)
//   aero.dispose()
//   decodeAero(rows, tile)        one tile's rows in game space (pure)
//   planAero(features, { low })   { surface: { p, c }, paint: { p, c } }: triangles with y as height
//                                 above the ground, before draping (pure, for tests)
//   label7(text)                  the 7-segment strokes of a runway number such as '03L' (pure)
//   shapesOf(features)            the ground each feature covers, for paved() (pure)
//   covers(shapes, x, z)          true where any of them covers (x, z) (pure)
//
// Space: x east, y up, z south. A runway end's heading is a true bearing (0 north, clockwise): it looks
// along (sin h, -cos h), with its right-hand side along (cos h, sin h).
//
// Markings follow ICAO Annex 14 in outline (the South African CAA uses it): threshold stripes 30 m long
// and 1.8 m wide, their count by runway width; numbers 9 m tall, 12 m past the stripes, a letter
// (L, C, R) nearer the threshold than the number; centre-line dashes 30 m with 20 m gaps; aiming points
// 300 m in on a runway of 1.2-2.4 km and 400 m in past that. Simplified: no touchdown-zone bars, no
// displaced thresholds, no holding-point markings.
import * as THREE from './three.module.min.js'
import { drape } from './terrain.js'

const { hypot, sin, cos, min, max, floor, PI } = Math
const TILE = 500
const RAD = PI / 180

// Heights above the ground. City areas sit 12-20 mm up and roads 30 mm (city.js); airfield ground lies
// over the grass and parking the pack maps round it.
export const LIFT = { apron: 0.035, taxiway: 0.04, runway: 0.045, paint: 0.05 }
// Linear-space colours, as city.js's palettes.
const lin = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((v) => v ** 2.2)
export const COLOUR = {
  asphalt: lin(0x3a3b3d), runway: lin(0x2f3032), concrete: lin(0x8d8c87), grass: lin(0x5a6a38),
  white: lin(0xdedcd4), yellow: lin(0xd9a520), pad: lin(0x9a9993),
}
const UP = [0, 1, 0]

// 7-segment strokes for a digit or a runway letter: [u0, v0, u1, v1] in a cell 1 wide and 2 tall,
// u to the right and v up (away from the threshold).
const T = 0.22 // stroke width, of the cell's width
const SEG = {
  a: [0, 2 - T, 1, 2], b: [1 - T, 1, 1, 2], c: [1 - T, 0, 1, 1], d: [0, 0, 1, T],
  e: [0, 0, T, 1], f: [0, 1, T, 2], g: [0, 1 - T / 2, 1, 1 + T / 2],
}
const GLYPH = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg',
  L: 'efd', C: 'afed', R: 'abfge',
}
// R's leg, from the middle bar down to the right foot: a slanted stroke.
const LEG = [[0.45, 1], [1, 0]]

// A label's strokes as quads [[u, v] x 4] in metres, the number centred on u = 0 and its foot at v = 0;
// a letter stands below the number (nearer the threshold), as on the runway.
export function label7(text, { height = 9, width = 4, gap = 6, spacing = 1.6 } = {}) {
  const m = /^(\d{1,2})([LCR]?)$/.exec(String(text).toUpperCase())
  if (!m) return []
  const num = m[1].padStart(2, '0'), letter = m[2]
  const sx = width, sy = height / 2, quads = []
  const glyph = (ch, u0, v0) => {
    for (const s of GLYPH[ch] ?? '') {
      const [a, b, c, d] = SEG[s]
      quads.push([[u0 + a * sx, v0 + b * sy], [u0 + c * sx, v0 + b * sy], [u0 + c * sx, v0 + d * sy], [u0 + a * sx, v0 + d * sy]])
    }
    if (ch === 'R') {
      const [[x0, y0], [x1, y1]] = LEG, w = T * sx * 0.6
      quads.push([[u0 + x0 * sx - w, v0 + y0 * sy], [u0 + x0 * sx + w, v0 + y0 * sy], [u0 + x1 * sx, v0 + y1 * sy], [u0 + x1 * sx - 2 * w, v0 + y1 * sy]])
    }
  }
  const v = letter ? height + gap : 0
  const total = 2 * width + spacing
  glyph(num[0], -total / 2, v)
  glyph(num[1], -total / 2 + width + spacing, v)
  if (letter) glyph(letter, -width / 2, 0)
  return quads
}

// Threshold stripes by runway width (ICAO Annex 14, 5.2.4.6).
export function stripes(width) {
  return width >= 60 ? 16 : width >= 45 ? 12 : width >= 30 ? 8 : width >= 23 ? 6 : 4
}

// One tile's rows in game space.
export function decodeAero(rows, tile) {
  const ox = tile.tx * TILE, oy = tile.ty * TILE
  const pts = (flat) => {
    const out = new Array(flat.length)
    for (let i = 0; i < flat.length; i += 2) { out[i] = ox + flat[i] / 10; out[i + 1] = -(oy + flat[i + 1] / 10) }
    return out
  }
  const out = []
  for (const r of rows ?? []) {
    if (r[0] === 0) out.push({ type: 'runway', paved: !!r[1], width: r[2] / 10, along: r[3] / 10, length: r[4] / 10, pts: pts(r[5]) })
    else if (r[0] === 1) out.push({ type: 'taxiway', paved: !!r[1], width: r[2] / 10, pts: pts(r[3]) })
    else if (r[0] === 2) out.push({ type: 'area', paved: !!r[1], kind: ['apron', 'runway', 'taxiway', 'helipad'][r[2]] ?? 'apron', pts: pts(r[3]) })
    else if (r[0] === 3) out.push({ type: 'helipad', x: ox + r[1] / 10, z: -(oy + r[2] / 10) })
    else if (r[0] === 4) out.push({ type: 'end', x: ox + r[1] / 10, z: -(oy + r[2] / 10), heading: r[3], width: r[4] / 10, length: r[5] / 10, label: r[6] })
  }
  return out
}

// Triangle builder: positions with y as a height above the ground, and a colour per vertex.
class Tris {
  constructor() { this.p = []; this.c = [] }
  tri(a, b, c, col) {
    // Face up whatever the winding.
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0
    const [q, r] = up ? [b, c] : [c, b]
    this.p.push(a[0], a[1], a[2], q[0], q[1], q[2], r[0], r[1], r[2])
    for (let i = 0; i < 3; i++) this.c.push(col[0], col[1], col[2])
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col) }
  get count() { return this.p.length / 9 }
}

// A strip along a polyline, mitred at its joints, `offset` metres to the right of it.
function strip(out, pts, width, y, col, offset = 0) {
  const n = pts.length / 2
  if (n < 2) return
  let prev = null
  for (let i = 0; i < n; i++) {
    const x = pts[2 * i], z = pts[2 * i + 1]
    let dx = 0, dz = 0
    if (i > 0) { const l = hypot(x - pts[2 * i - 2], z - pts[2 * i - 1]) || 1; dx += (x - pts[2 * i - 2]) / l; dz += (z - pts[2 * i - 1]) / l }
    if (i < n - 1) { const l = hypot(pts[2 * i + 2] - x, pts[2 * i + 3] - z) || 1; dx += (pts[2 * i + 2] - x) / l; dz += (pts[2 * i + 3] - z) / l }
    const l = hypot(dx, dz) || 1
    // Right-hand unit vector of travel (dx, dz): (-dz, dx) in x east, z south.
    const rx = -dz / l, rz = dx / l
    const cx = x + rx * offset, cz = z + rz * offset
    const left = [cx - (rx * width) / 2, y, cz - (rz * width) / 2], right = [cx + (rx * width) / 2, y, cz + (rz * width) / 2]
    if (prev) out.quad(prev[0], prev[1], right, left, col)
    prev = [left, right]
  }
}

// Dashes along a polyline: `dash` metres on, `gap` off, counted from the runway's first end (the
// polyline's first point is `along0` from it), and only between `lo` and `hi` metres from that end.
export function dashes(pts, along0, dash, gap, lo = -Infinity, hi = Infinity) {
  const out = []
  let s = along0, cur = null
  const period = dash + gap
  const on = (d) => d >= lo && d <= hi && ((d % period) + period) % period < dash
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i], az = pts[i + 1], bx = pts[i + 2], bz = pts[i + 3], l = hypot(bx - ax, bz - az)
    if (!l) continue
    // Walk the segment in steps that land on every dash edge.
    let t = 0
    while (t < l) {
      const d = s + t, phase = ((d % period) + period) % period
      // The next dash edge, or the next of lo and hi when one comes first.
      let step = phase < dash ? dash - phase : period - phase
      if (d < lo) step = lo - d
      else if (d < hi) step = min(step, hi - d)
      const next = min(l, t + step)
      const x0 = ax + ((bx - ax) * t) / l, z0 = az + ((bz - az) * t) / l, x1 = ax + ((bx - ax) * next) / l, z1 = az + ((bz - az) * next) / l
      if (on(d + 1e-6)) {
        if (!cur) { cur = [x0, z0]; out.push(cur) }
        cur.push(x1, z1)
      } else cur = null
      t = next > t ? next : l
    }
    s += l
  }
  return out.filter((p) => p.length >= 4)
}

// A rectangle in a runway end's frame: along a0..a1, across s0..s1 (to the right).
function frame(e) {
  const h = e.heading * RAD, fx = sin(h), fz = -cos(h), rx = cos(h), rz = sin(h)
  return (a, s, y) => [e.x + fx * a + rx * s, y, e.z + fz * a + rz * s]
}

export function planAero(features, { low = false } = {}) {
  const surface = new Tris(), paint = new Tris()
  for (const f of features) {
    if (f.type === 'area') {
      const ring = []
      for (let i = 0; i < f.pts.length; i += 2) ring.push(new THREE.Vector2(f.pts[i], f.pts[i + 1]))
      let faces
      try { faces = THREE.ShapeUtils.triangulateShape(ring, []) } catch { continue }
      const y = f.kind === 'runway' ? LIFT.runway : f.kind === 'taxiway' ? LIFT.taxiway : LIFT.apron
      const col = !f.paved ? COLOUR.grass : f.kind === 'runway' ? COLOUR.runway : f.kind === 'helipad' ? COLOUR.pad : f.kind === 'taxiway' ? COLOUR.asphalt : COLOUR.concrete
      for (const [a, b, c] of faces) surface.tri([ring[a].x, y, ring[a].y], [ring[b].x, y, ring[b].y], [ring[c].x, y, ring[c].y], col)
    } else if (f.type === 'runway') {
      strip(surface, f.pts, f.width, f.paved ? LIFT.runway : LIFT.apron, f.paved ? COLOUR.runway : COLOUR.grass)
      if (!f.paved || f.width < 15) continue
      // Centre-line dashes, kept off the threshold zone at each end (the stripes and numbers sit there).
      const w = f.width >= 30 ? 0.9 : 0.45
      for (const d of dashes(f.pts, f.along, 30, 20, 75, f.length - 75)) strip(paint, d, w, LIFT.paint, COLOUR.white)
      if (!low && f.width >= 30) for (const side of [-1, 1]) strip(paint, f.pts, 0.9, LIFT.paint, COLOUR.white, side * (f.width / 2 - 1.2))
    } else if (f.type === 'taxiway') {
      strip(surface, f.pts, f.width, f.paved ? LIFT.taxiway : LIFT.apron, f.paved ? COLOUR.asphalt : COLOUR.grass)
      if (!low && f.paved) strip(paint, f.pts, 0.3, LIFT.paint, COLOUR.yellow)
    } else if (f.type === 'end') {
      if (f.width < 15) continue
      const at = frame(f), y = LIFT.paint, W = COLOUR.white
      // The surface under the markings: the runway strip may end short of the mapped threshold.
      surface.quad(at(0, -f.width / 2, LIFT.runway), at(0, f.width / 2, LIFT.runway), at(70, f.width / 2, LIFT.runway), at(70, -f.width / 2, LIFT.runway), COLOUR.runway)
      // Threshold stripes, in two groups either side of the centre line.
      const n = stripes(f.width), sw = 1.8, half = n / 2, gap = (f.width / 2 - 3 - half * sw) / max(1, half - 0.5)
      for (let k = 0; k < half; k++)
        for (const side of [-1, 1]) {
          const s0 = side * (1.5 + k * (sw + gap)), s1 = s0 + side * sw
          paint.quad(at(6, s0, y), at(6, s1, y), at(36, s1, y), at(36, s0, y), W)
        }
      // The number, 12 m past the stripes.
      for (const q of label7(f.label)) paint.quad(...q.map(([u, v]) => at(48 + v, u, y)), W)
      // Aiming points.
      if (!low && f.length >= 1200) {
        const a0 = f.length >= 2400 ? 400 : 300, bw = f.width >= 45 ? 9 : 6, inner = f.width >= 45 ? 9 : 6
        for (const side of [-1, 1]) {
          const s0 = side * inner, s1 = side * (inner + bw)
          paint.quad(at(a0, s0, y), at(a0, s1, y), at(a0 + 45, s1, y), at(a0 + 45, s0, y), W)
        }
      }
    } else if (f.type === 'helipad') {
      const e = { x: f.x, z: f.z, heading: 0 }, at = frame(e)
      surface.quad(at(-10, -10, LIFT.apron), at(-10, 10, LIFT.apron), at(10, 10, LIFT.apron), at(10, -10, LIFT.apron), COLOUR.pad)
      const y = LIFT.paint, W = COLOUR.white
      paint.quad(at(-3, -2.4, y), at(-3, -1.4, y), at(3, -1.4, y), at(3, -2.4, y), W)
      paint.quad(at(-3, 1.4, y), at(-3, 2.4, y), at(3, 2.4, y), at(3, 1.4, y), W)
      paint.quad(at(-0.5, -1.4, y), at(-0.5, 1.4, y), at(0.5, 1.4, y), at(0.5, -1.4, y), W)
    }
  }
  return { surface, paint }
}

// The ground each feature covers: strips (a centre line and a half width), rings, and squares.
export function shapesOf(features) {
  const out = []
  const boxed = (s, pts, pad) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < pts.length; i += 2) { x0 = min(x0, pts[i]); x1 = max(x1, pts[i]); z0 = min(z0, pts[i + 1]); z1 = max(z1, pts[i + 1]) }
    out.push({ ...s, box: [x0 - pad, z0 - pad, x1 + pad, z1 + pad] })
  }
  for (const f of features) {
    if (f.type === 'runway' || f.type === 'taxiway') boxed({ strip: f.pts, half: f.width / 2 }, f.pts, f.width / 2)
    else if (f.type === 'area') boxed({ ring: f.pts }, f.pts, 0)
    else if (f.type === 'helipad') out.push({ box: [f.x - 10, f.z - 10, f.x + 10, f.z + 10] })
    else if (f.type === 'end' && f.width >= 15) {
      const at = frame(f), q = [at(0, -f.width / 2, 0), at(0, f.width / 2, 0), at(70, f.width / 2, 0), at(70, -f.width / 2, 0)].flatMap((v) => [v[0], v[2]])
      boxed({ ring: q }, q, 0)
    }
  }
  return out
}

const insideRing = (pts, x, z) => {
  let hit = false
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const xi = pts[i], zi = pts[i + 1], xj = pts[j], zj = pts[j + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit
  }
  return hit
}

export function covers(shapes, x, z) {
  for (const s of shapes) {
    const [x0, z0, x1, z1] = s.box
    if (x < x0 || x > x1 || z < z0 || z > z1) continue
    if (s.ring) { if (insideRing(s.ring, x, z)) return true; continue }
    if (!s.strip) return true // a helipad's square
    const p = s.strip
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz
      const t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
      if (hypot(ax + dx * t - x, az + dz * t - z) <= s.half) return true
    }
  }
  return false
}

export function createAero({ scene = null, city, terrain = city?.terrain, low = false, stamp = '', data = null } = {}) {
  const group = new THREE.Group()
  group.name = 'airfields'
  scene?.add(group)
  // Made once: the paint has its own material only to sit in front of the surface in depth.
  const surfaceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 })
  const built = new Map() // tile id -> [mesh]
  const shapes = new Map() // tile id -> shapesOf(...), for paved()
  const waiting = new Map() // tile id -> tile, added before the file came
  let file = data, gone = false

  const mesh = (tris, material, name) => {
    if (!tris.count) return null
    let position = tris.p, normal = null, color = tris.c
    if (terrain && !terrain.flat) {
      const laid = drape(terrain, tris.p, [{ data: tris.c, size: 3 }])
      position = laid.position; normal = laid.normal; color = laid.extras[0]
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    if (normal) g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    else {
      const n = new Float32Array(position.length)
      for (let i = 1; i < n.length; i += 3) n[i] = 1
      g.setAttribute('normal', new THREE.BufferAttribute(n, 3))
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, material)
    m.name = name
    m.receiveShadow = true
    m.matrixAutoUpdate = false
    group.add(m)
    return m
  }

  const build = (tile) => {
    const rows = file?.tiles?.[tile.id]
    if (!rows) return
    const features = decodeAero(rows, tile)
    shapes.set(tile.id, shapesOf(features))
    const { surface, paint } = planAero(features, { low })
    const meshes = [mesh(surface, surfaceMat, 'airfield ' + tile.id), mesh(paint, paintMat, 'airfield paint ' + tile.id)].filter(Boolean)
    if (meshes.length) built.set(tile.id, meshes)
  }

  const ready = file
    ? Promise.resolve(true)
    : typeof fetch === 'function'
      ? fetch(new URL('./map/aero.json' + (stamp ? '?v=' + stamp : ''), import.meta.url))
          .then((r) => (r.status === 200 ? r.json() : null))
          .then((json) => {
            if (gone || !json) return false
            file = json
            for (const tile of waiting.values()) build(tile)
            waiting.clear()
            return true
          })
          .catch(() => false)
      : Promise.resolve(false)

  return {
    group,
    ready,
    add(tile) {
      if (built.has(tile.id)) return
      if (!file) { waiting.set(tile.id, tile); return }
      build(tile)
    },
    remove(tile) {
      waiting.delete(tile.id)
      for (const m of built.get(tile.id) ?? []) { group.remove(m); m.geometry.dispose() }
      built.delete(tile.id)
      shapes.delete(tile.id)
    },
    paved(x, z) {
      // This tile and, near its edges, the next ones (a strip reaches up to half a runway's width past
      // the edge its centre line was cut at).
      const tx = floor(x / TILE), ty = floor(-z / TILE)
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const list = shapes.get(tx + i + '_' + (ty + j))
          if (!list) continue
          if ((i || j) && (x - (tx + i) * TILE < -50 || x - (tx + i + 1) * TILE > 50 || -z - (ty + j) * TILE < -50 || -z - (ty + j + 1) * TILE > 50)) continue
          if (covers(list, x, z)) return true
        }
      return false
    },
    update() {},
    count() {
      let triangles = 0
      for (const list of built.values()) for (const m of list) triangles += m.geometry.attributes.position.count / 3
      return { tiles: built.size, triangles }
    },
    dispose() {
      gone = true
      for (const list of built.values()) for (const m of list) m.geometry.dispose()
      built.clear(); waiting.clear(); shapes.clear()
      surfaceMat.dispose(); paintMat.dispose()
      scene?.remove(group)
    },
  }
}
