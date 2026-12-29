// Procedural 3D fleet. One unit is one metre. A car's origin is on the ground under its centre,
// its nose points to -Z, its right side is +X and Y is up. No assets are loaded.
import * as THREE from './three.module.min.js'
import { lights, parts as PARTS, garageNames } from './model.js'
import { vehiclePaint, OFFICIAL } from './vehicles.js'
import { lacquer, coats, dentUniforms, dentable, setDents, mirrors, finish } from './carPaint.js'

// Authoring space is [x, y, u] with u pointing forward. Triangles are mirrored into three.js
// space (z = -u) as they are stored, so winding is always decided there.
const cache = new Map()
function C(hex) {
  if (!cache.has(hex)) {
    const c = new THREE.Color(hex)
    cache.set(hex, [c.r, c.g, c.b])
  }
  return cache.get(hex)
}
const TRIM = C('#141922'),
  GLOSS_BLACK = C('#16181d'),
  DARK = C('#090c12'),
  LINER = C('#1b2029'),
  GLASS = C('#10151a'),
  SCREEN = C('#171e24'),
  CHROME = C('#a9b3bf'),
  MIRROR = C('#8496ab'),
  WHITE = C('#eef2f6'),
  SEAT = C('#22252b'),
  BAR = C('#1c2431'),
  CARBON = C('#0c111b'),
  STEEL = C('#7f8892'),
  BLUE = C('#14306a'),
  YELLOW = C('#ffd033'),
  CYAN = C('#79cfff'),
  BLACK = [0, 0, 0]
// Protection parts (model.js `protection`): bolted steel plate, its bolt heads, and the green of
// thick laminated bulletproof glass.
const PLATE = C('#3b4148'),
  BOLT = C('#97a0aa'),
  BULLET = C('#1d4a37')
const mixC = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

class Soup {
  constructor(lampy = false) {
    this.pos = []
    this.col = []
    this.tags = {}
    // Lamps only: each vertex also says whether it is chrome (metal, set while drawing) and, at
    // run time, how brightly it glows (lampInfo = [glow, metal]).
    this.lampy = lampy
    this.metal = 0
    this.met = []
  }
  get triangles() {
    return this.pos.length / 9
  }
  tri(a, b, c, col, hint, tag) {
    const ax = a[0], ay = a[1], az = -a[2]
    let bx = b[0], by = b[1], bz = -b[2], cx = c[0], cy = c[1], cz = -c[2]
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay),
      ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az),
      nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    if (nx * nx + ny * ny + nz * nz < 1e-16) return
    if (hint && nx * hint[0] + ny * hint[1] - nz * hint[2] < 0) {
      ;[bx, by, bz, cx, cy, cz] = [cx, cy, cz, bx, by, bz]
    }
    if (tag) {
      const start = this.pos.length / 3
      ;(this.tags[tag] ??= []).push(start, start + 1, start + 2)
    }
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz)
    for (let i = 0; i < 3; i++) this.col.push(col[0], col[1], col[2])
    if (this.lampy) this.met.push(this.metal, this.metal, this.metal)
    if (this.rims) this.rims.push(this.rimVal, this.rimVal, this.rimVal)
  }
  quad(a, b, c, d, col, hint, tag) {
    this.tri(a, b, c, col, hint, tag)
    this.tri(a, c, d, col, hint, tag)
  }
  // Eight corners: the x0 face in loop order, then the matching x1 face.
  hexa(p, col, tag, skip = '') {
    const m = [0, 0, 0]
    for (const q of p) for (let i = 0; i < 3; i++) m[i] += q[i] / 8
    const faces = [
      [0, 1, 2, 3, 'a'],
      [4, 5, 6, 7, 'b'],
      [0, 1, 5, 4, 'c'],
      [1, 2, 6, 5, 'd'],
      [2, 3, 7, 6, 'e'],
      [3, 0, 4, 7, 'f'],
    ]
    for (const [i, j, k, l, name] of faces) {
      if (skip.includes(name)) continue
      const hint = [0, 1, 2].map((n) => (p[i][n] + p[j][n] + p[k][n] + p[l][n]) / 4 - m[n])
      this.quad(p[i], p[j], p[k], p[l], col, hint, tag)
    }
  }
  geometry(crease = 42) {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(this.pos)
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(creased(pos, crease), 3))
    if (this.lampy) {
      const info = new Float32Array((pos.length / 3) * 2)
      this.met.forEach((m, i) => (info[2 * i + 1] = m))
      g.setAttribute('lampInfo', new THREE.BufferAttribute(info, 2))
    }
    if (this.rims) g.setAttribute('rimMask', new THREE.BufferAttribute(new Float32Array(this.rims), 1))
    return g
  }
}

// The lamps' material: lit like the rest of the car (a glossy lens, chrome reflectors), glowing
// where lampInfo.x says the lamp is on. One material, one draw, as before.
function lampMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.16, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lampInfo;\nvarying vec2 vLamp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLamp = lampInfo;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLamp;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 1.0, vLamp.y);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.08, vLamp.y);')
      // Crisp DRL/headlamp white vs deep saturated crimson/amber lenses kept safe under ACES tone mapping.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  vec3 lampC = pow(diffuseColor.rgb, vec3(1.9));\n  float lampMax = max(max(lampC.r, max(lampC.g, lampC.b)), 1e-3);\n  float lampW = min(lampC.r, min(lampC.g, lampC.b)) / lampMax;\n  float lampLens = mix(0.9, 1.08, smoothstep(0.0, 1.0, vLamp.y));\n  totalEmissiveRadiance += lampC * vLamp.x * mix(1.32, 2.95, lampW) * lampLens;')
  }
  m.customProgramCacheKey = () => 'car-lamps'
  return m
}

// Smooth across shallow folds only, so chamfers read as rounded and panels stay crisp.
function creased(pos, degrees) {
  const count = pos.length / 9,
    face = new Float32Array(count * 3),
    unit = new Float32Array(count * 3),
    out = new Float32Array(pos.length),
    limit = Math.cos((degrees * Math.PI) / 180),
    at = new Map()
  for (let t = 0; t < count; t++) {
    const i = t * 9
    const ux = pos[i + 3] - pos[i], uy = pos[i + 4] - pos[i + 1], uz = pos[i + 5] - pos[i + 2]
    const vx = pos[i + 6] - pos[i], vy = pos[i + 7] - pos[i + 1], vz = pos[i + 8] - pos[i + 2]
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const l = Math.hypot(n[0], n[1], n[2]) || 1
    for (let k = 0; k < 3; k++) {
      face[t * 3 + k] = n[k]
      unit[t * 3 + k] = n[k] / l
    }
    for (let v = 0; v < 3; v++) {
      const j = i + v * 3
      const key =
        Math.round(pos[j] * 2000) + ',' + Math.round(pos[j + 1] * 2000) + ',' + Math.round(pos[j + 2] * 2000)
      let list = at.get(key)
      if (!list) at.set(key, (list = []))
      list.push(t * 3 + v)
    }
  }
  for (const list of at.values())
    for (const corner of list) {
      const t = Math.floor(corner / 3)
      let x = 0, y = 0, z = 0
      for (const other of list) {
        const o = Math.floor(other / 3)
        if (
          unit[t * 3] * unit[o * 3] + unit[t * 3 + 1] * unit[o * 3 + 1] + unit[t * 3 + 2] * unit[o * 3 + 2] >=
          limit
        ) {
          x += face[o * 3]
          y += face[o * 3 + 1]
          z += face[o * 3 + 2]
        }
      }
      const l = Math.hypot(x, y, z) || 1
      out[corner * 3] = x / l
      out[corner * 3 + 1] = y / l
      out[corner * 3 + 2] = z / l
    }
  return out
}

function splitAt(profile, cuts) {
  const out = []
  profile.forEach((a, i) => {
    const b = profile[(i + 1) % profile.length]
    out.push(a)
    const inside = cuts.filter((k) => (k - a[0]) * (k - b[0]) < -1e-9)
    inside.sort((p, q) => (b[0] > a[0] ? p - q : q - p))
    for (const k of inside) out.push([k, a[1] + ((b[1] - a[1]) * (k - a[0])) / (b[0] - a[0]), a[2]])
  })
  return out
}
// d: one distance, or one per vertex.
function inset(P, d) {
  const n = P.length, at = typeof d === 'number' ? () => d : (i) => d[i]
  return P.map((b, i) => {
    const a = P[(i + n - 1) % n], c = P[(i + 1) % n]
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1
    const n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2]
    const k = Math.max(0.45, 1 + n1[0] * n2[0] + n1[1] * n2[1])
    return [b[0] + ((n1[0] + n2[0]) / k) * at(i), b[1] + ((n1[1] + n2[1]) / k) * at(i), b[2]]
  })
}
function clip(poly, axis, lo, hi) {
  for (const [bound, sign] of [[lo, 1], [hi, -1]]) {
    if (!Number.isFinite(bound) || poly.length < 3) continue
    const next = []
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length]
      const da = (a[axis] - bound) * sign, db = (b[axis] - bound) * sign
      if (da >= 0) next.push(a)
      if (da * db < 0) {
        const t = da / (da - db)
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    })
    poly = next
  }
  return poly
}
function slabs(polys, axis, cuts) {
  if (!cuts?.length) return polys
  const edges = [-Infinity, ...[...cuts].sort((a, b) => a - b), Infinity]
  const out = []
  for (const poly of polys) {
    const lo = Math.min(...poly.map((p) => p[axis])), hi = Math.max(...poly.map((p) => p[axis]))
    for (let i = 0; i + 1 < edges.length; i++) {
      if (edges[i + 1] <= lo || edges[i] >= hi) continue
      const piece = clip(poly, axis, edges[i], edges[i + 1])
      if (piece.length > 2) out.push(piece)
    }
  }
  return out
}
function triangles(P) {
  return THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []).map((t) =>
    t.map((i) => [P[i][0], P[i][1]]),
  )
}
function area(P) {
  let s = 0
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length]
    s += a[0] * b[1] - b[0] * a[1]
  })
  return s / 2
}

const clamp01 = (t) => Math.max(0, Math.min(1, t))

// A curve of |t| through (0, 0), the points (at[i], values[i]) and (1, 1), straight in between.
function ramp(at, values) {
  const ts = [0, ...at, 1], vs = [0, ...values, 1]
  return (t) => {
    t = clamp01(Math.abs(t))
    let i = 1
    while (i < ts.length - 1 && t > ts[i]) i++
    return vs[i - 1] + ((vs[i] - vs[i - 1]) * (t - ts[i - 1])) / (ts[i] - ts[i - 1])
  }
}

// The points [u, value] with `steps` pieces between each two, on a curve through all of them that never
// swings past a point (Fritsch and Carlson's slopes): the plan of a car bends evenly, not at its knots.
export function eased(P, steps) {
  const n = P.length
  if (n < 3 || steps < 2) return P
  const rise = P.slice(1).map((p, i) => (p[1] - P[i][1]) / (p[0] - P[i][0]))
  const slope = P.map((p, i) => {
    const a = rise[Math.max(0, i - 1)], b = rise[Math.min(n - 2, i)]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  const out = []
  for (let i = 0; i + 1 < n; i++) {
    const [u0, v0] = P[i], [u1, v1] = P[i + 1], w = u1 - u0
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t
      out.push([u0 + w * t, (2 * t3 - 3 * t2 + 1) * v0 + (t3 - 2 * t2 + t) * w * slope[i] + (3 * t2 - 2 * t3) * v1 + (t3 - t2) * w * slope[i + 1]])
    }
  }
  out.push(P[n - 1])
  return out
}

// What each level of detail spends.
// 0: a far-off shape in one mesh, flat-sided.
// 1: the traffic model. Curved the same way as the player's car, in as few pieces as will do.
// 2: the car the player looks at (the default): finer curves, alloy wheels, lamp housings, trim.
//   arch      segments in a wheel arch
//   arcs      most pieces in a rounded profile corner; under: round the corners of the underside
//   shoulder  the edge between a panel and the flank, as a quarter round; glazed: the same on the cabin
//   sweep     where the body is cut across, as fractions of its half width, and how much of the
//             crown and of the corner bow has been reached at each cut. Between cuts it is flat,
//             so anything standing on a panel bends exactly as the panel does.
//   crown     how far the bonnet and boot fall away to the sides, in metres
//   crease    the fold, in degrees, beyond which an edge is shaded sharp
const LEVELS = [
  { arch: 4, crease: 24 },
  {
    // Curved like the player's car (a crowned cut across the panels, two-step shoulders), only
    // coarser: traffic and parked cars are seen at 3-20 m, where an uncrowned cut read as a box.
    arch: 14, arcs: 3, under: false, crease: 48,
    shoulder: { r: 0.08, steps: 3 }, glazed: { r: 0.07, steps: 3 },
    sweep: { at: [0.42, 0.76], crown: [0.19, 0.6], bow: [0.03, 0.29] }, crown: 0.036,
  },
  {
    // The player's car and race rivals only, so it may spend: round arches, three-step shoulders
    // and crowned cuts across every panel, so reflections run in curves, not facets.
    arch: 40, arcs: 8, under: true, crease: 40, plan: 4,
    shoulder: { r: 0.1, steps: 7 }, glazed: { r: 0.09, steps: 7 },
    sweep: { at: [0.16, 0.3, 0.44, 0.56, 0.68, 0.8, 0.9], crown: [0.03, 0.1, 0.21, 0.33, 0.48, 0.66, 0.83], bow: [0, 0, 0.04, 0.1, 0.2, 0.34, 0.6] }, crown: 0.034,
  },
]
// How far the corners sweep back in plan, and how far the flanks tuck in at the sills.
// Garage parts that change looks only (model.js `later`). Glass: its two shades and how much of
// the cabin shows through it on the player's car.
const TINTS = [
  { glass: GLASS, screen: SCREEN, opacity: 0.74 },
  { glass: C('#0a0f16'), screen: C('#0f1620'), opacity: 0.78 },
  { glass: C('#040507'), screen: C('#06080b'), opacity: 1 },
  { glass: C('#6a5220'), screen: C('#806428'), opacity: 1, metal: 0.85 },
  { glass: C('#1d4b7a'), screen: C('#28639c'), opacity: 0.84, metal: 0.45 },
  { glass: C('#124d38'), screen: C('#1b684c'), opacity: 0.84, metal: 0.42 },
  { glass: C('#5c1622'), screen: C('#78202f'), opacity: 0.86, metal: 0.35 },
  { glass: C('#361b61'), screen: C('#4c2682'), opacity: 0.86, metal: 0.42 },
  { glass: C('#5a3d24'), screen: C('#745032'), opacity: 0.96, metal: 0.72 },
  { glass: C('#1f3b5c'), screen: C('#3d2c66'), opacity: 0.92, metal: 0.78 },
]
// Paint: the surface under the lacquer, how strongly the lacquer mirrors, and the pearl's shift.
const COATS = [
  { roughness: 0.46, metalness: 0.12 },
  { roughness: 0.3, metalness: 0.6, strength: 1.15 },
  { roughness: 0.9, metalness: 0.02, strength: 0.12 },
  { roughness: 0.38, metalness: 0.25, strength: 1.1, pearl: 0.55 },
  { roughness: 0.07, metalness: 1, strength: 2.6 },
  { roughness: 0.62, metalness: 0.36, strength: 0.55 },
  { roughness: 0.16, metalness: 0.48, strength: 1.65, pearl: 0.28 },
  { roughness: 0.12, metalness: 0.82, strength: 1.9 },
  // The two nobody sells (contracts.js FINALES): their colour is model.js OWN_COLOUR.
  { roughness: 0.24, metalness: 0.42, strength: 1.7, pearl: 1 },
  { roughness: 0.34, metalness: 0.7, strength: 1.5, pearl: 0.12 },
]
const STANCE = [0, -0.035, 0.07]
const CALIPERS = ['#59606b', '#d21f2b', '#f2c21b', '#1f6fe0', '#ff6b1a', '#35d64a', '#ff3d9a', '#eef2f6']
const WHEEL_FINISHES = [
  { col: '#c4ccd4', rough: 0.24, metal: 0.88 },
  { col: '#4b5564', rough: 0.28, metal: 0.78 },
  { col: '#d9a866', rough: 0.24, metal: 0.86 },
  { col: '#161a22', rough: 0.14, metal: 0.82 },
  { col: '#e4b93a', rough: 0.2, metal: 0.92 },
  { col: '#e8eef5', rough: 0.08, metal: 0.98 },
  { col: '#eceef2', rough: 0.26, metal: 0.18 },
  { col: '#b86842', rough: 0.22, metal: 0.88 },
]
export const HEADLIGHT_STYLES = [
  { name: 'Halogen', off: '#c9d3dc', on: '#fff6d8', beam: 0xfff2d8 },
  { name: 'Xenon white', off: '#e4eef8', on: '#f6fbff', beam: 0xf4f9ff },
  { name: 'Ice blue', off: '#8ecfff', on: '#b5e2ff', beam: 0x9cd8ff },
  { name: 'Amber gold', off: '#f5c24a', on: '#ffcb47', beam: 0xffc84a },
  { name: 'Emerald', off: '#7be8b0', on: '#8effc8', beam: 0x7effc0 },
  { name: 'Violet', off: '#c29bff', on: '#d3adff', beam: 0xc99eff },
]
const BOW = { van: 0.07, bakkie: 0.09, hatch: 0.13, coupe: 0.15 }
const TUCK = 0.03
// The flank from the window line down to the sill, as [how far down, how much of the full width]: a shoulder
// crease, the panel drawn in under it, a soft swell along the doors and a tuck at the sill. Real metal is
// never flat, and it is these few millimetres that make a reflection run and break along a car's side.
// A body is cut at each of these heights, so everything laid on the flank bends with it.
const FLANKS = {
  full: [[0, 0.986], [0.08, 0.994], [0.15, 1], [0.18, 0.997], [0.23, 0.984], [0.32, 0.977], [0.46, 0.977], [0.6, 0.981], [0.72, 0.981], [0.82, 0.973], [0.9, 0.96], [1, 0.948]],
  plain: [[0, 0.986], [0.15, 1], [0.23, 0.984], [0.66, 0.982], [1, 0.95]],
}
const PANELS = new Set(['nose', 'hood', 'deck', 'tail']), UNDER = new Set(['under']), GLAZED = new Set(['screen', 'roof', 'rear']), NONE = new Set()

// Round the corners of a closed [u, y, tag] profile where one painted panel turns into the next:
// the nose into the bonnet, the screen into the roof. A segment carries the tag of the point it
// starts from, so the arc takes the tag of the panel it runs into. soft tags (the underside)
// may be rounded into, but never take the paint.
function fillet(P, radius, paint, soft = NONE, most = 3) {
  const n = P.length, out = []
  for (let i = 0; i < n; i++) {
    const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n]
    const pin = paint.has(a[2]), pout = paint.has(b[2])
    if (!((pin && pout) || (pin && soft.has(b[2])) || (soft.has(a[2]) && pout))) { out.push(b); continue }
    const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1])
    if (l1 < 1e-6 || l2 < 1e-6) { out.push(b); continue }
    const d1 = [(a[0] - b[0]) / l1, (a[1] - b[1]) / l1], d2 = [(c[0] - b[0]) / l2, (c[1] - b[1]) / l2]
    const turn = Math.acos(Math.max(-1, Math.min(1, -(d1[0] * d2[0] + d1[1] * d2[1]))))
    if (turn < 0.1) { out.push(b); continue }
    const r = typeof radius === 'function' ? radius(b, a[2], b[2]) : radius
    const t = Math.min(r * Math.tan(turn / 2), l1 * 0.46, l2 * 0.46)
    const p1 = [b[0] + d1[0] * t, b[1] + d1[1] * t], p2 = [b[0] + d2[0] * t, b[1] + d2[1] * t]
    const steps = most > 4 ? Math.max(2, Math.min(most, Math.ceil(turn / 0.16))) : Math.min(most, turn > 1.05 ? 3 : turn > 0.3 ? 2 : 1)
    const tag = pout ? b[2] : a[2]
    for (let k = 0; k < steps; k++) {
      const q = k / steps, w0 = (1 - q) * (1 - q), w1 = 2 * q * (1 - q), w2 = q * q
      out.push([p1[0] * w0 + b[0] * w1 + p2[0] * w2, p1[1] * w0 + b[1] * w1 + p2[1] * w2, tag])
    }
    out.push([p2[0], p2[1], b[2]])
  }
  return out
}

// Extrude a counter-clockwise [u, y, tag] side profile across the car. wall() and cap() return
// [soup, colour] or nothing to leave a face out.
function prism(profile, hw, o) {
  const warp = o.warp ?? ((p) => p),
    b = o.bevel ?? 0,
    round = o.round
  let P = splitAt(profile, o.knots ?? [])
  // The nose and tail are cut at the same heights as the flanks they meet, or the corner would gape.
  if (o.ycuts && round)
    P = P.flatMap((a, i) => {
      const c = P[(i + 1) % P.length]
      if (!round.tags.has(a[2]) || Math.abs(c[1] - a[1]) < Math.abs(c[0] - a[0])) return [a]
      const ys = o.ycuts.filter((y) => (y - a[1]) * (y - c[1]) < -1e-6).sort((p, q) => (c[1] > a[1] ? p - q : q - p))
      return [a, ...ys.map((y) => [a[0] + ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]), y, a[2]])]
    })
  if (area(P) <= 0) throw Error('profile must be counter-clockwise')
  const n = P.length
  // The edge between a panel and the flank: a plain chamfer of width bevel, or with round =
  // { r, steps, tags } a quarter round of radius r wherever two panels with those tags meet.
  // A wheel arch turns in over a narrow lip. On a low wing the shoulder shrinks to what is left above
  // the arch (o.room): rounded in full, the two edges cross and paint fills the top of the wheel arch.
  const room = P.map((p, i) => (o.room && round && round.tags.has(p[2]) ? o.room(p, P[(i + 1) % n]) : Infinity))
  const rad = P.map((p, i) => {
    const was = P[(i + n - 1) % n]
    if (o.lip && (p[2] === 'arch' || was[2] === 'arch')) return o.lip
    return round && round.tags.has(p[2]) && round.tags.has(was[2]) ? Math.min(round.r, room[i], room[(i + n - 1) % n]) : b
  })
  const steps = round ? round.steps : 1
  const rings = [{ Q: P, x: rad.map((r) => hw - r) }]
  if (b || round)
    for (let k = 1; k <= steps; k++) {
      const last = k === steps, a = ((k / steps) * Math.PI) / 2
      const drop = last ? 1 : 1 - Math.cos(a), out = last ? 0 : 1 - Math.sin(a)
      rings.push({ Q: inset(P, rad.map((r) => r * drop)), x: rad.map((r) => hw - r * out) })
    }
  const Q = rings.at(-1).Q, xw = rings[0].x
  const soft = (i) => rad[i] > b + 1e-6 || rad[(i + 1) % n] > b + 1e-6
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const a = P[i], c = P[j]
    const du = c[0] - a[0], dy = c[1] - a[1], um = (a[0] + c[0]) / 2, ym = (a[1] + c[1]) / 2
    const lim = Math.min(xw[i], xw[j])
    const inner = (o.cuts?.(a[2]) ?? []).filter((x) => Math.abs(x) < lim - 1e-6).sort((p, q) => p - q)
    const xa = [-xw[i], ...inner, xw[i]], xc = [-xw[j], ...inner, xw[j]]
    for (let q = 0; q + 1 < xa.length; q++) {
      const face = o.wall(a[2], um, ym, (xa[q] + xa[q + 1]) / 2, false)
      if (face)
        face[0].quad(
          warp([xa[q], a[1], a[0]]),
          warp([xa[q + 1], a[1], a[0]]),
          warp([xc[q + 1], c[1], c[0]]),
          warp([xc[q], c[1], c[0]]),
          face[1],
          [0, -du, dy],
        )
    }
    if (rings.length < 2) continue
    const list = soft(i) ? rings : [rings[0], rings.at(-1)]
    for (const s of [-1, 1]) {
      const face = o.wall(a[2], um, ym, s * hw, true)
      if (!face) continue
      for (let k = 0; k + 1 < list.length; k++) {
        const r0 = list[k], r1 = list[k + 1]
        face[0].quad(
          warp([s * r0.x[i], r0.Q[i][1], r0.Q[i][0]]),
          warp([s * r0.x[j], r0.Q[j][1], r0.Q[j][0]]),
          warp([s * r1.x[j], r1.Q[j][1], r1.Q[j][0]]),
          warp([s * r1.x[i], r1.Q[i][1], r1.Q[i][0]]),
          face[1],
          [s * Math.hypot(du, dy), -du, dy],
        )
      }
      // Where a rounded edge runs into a plain chamfer, close the sliver between arc and chord.
      if (!soft(i) && rings.length > 2)
        for (const v of [i, j]) {
          if (!soft(v === i ? (i + n - 1) % n : j)) continue
          for (let k = 1; k + 1 < rings.length; k++) {
            const t = [rings[0], rings[k], rings[k + 1]].map((r) => warp([s * r.x[v], r.Q[v][1], r.Q[v][0]]))
            face[0].tri(t[0], t[1], t[2], face[1])
            face[0].tri(t[0], t[2], t[1], face[1])
          }
        }
    }
  }
  const layers = []
  if (o.frame) {
    const R = inset(Q, o.frame)
    const ring = []
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      ring.push([Q[i], Q[j], R[j]], [Q[i], R[j], R[i]])
    }
    layers.push([ring, true], [triangles(R), false])
  } else layers.push([triangles(Q), false])
  for (const [tris, frame] of layers) {
    const pieces = slabs(slabs(tris, 0, [...(o.knots ?? []), ...(o.ucuts ?? [])]), 1, o.ycuts)
    for (const piece of pieces) {
      const uc = piece.reduce((t, p) => t + p[0], 0) / piece.length,
        yc = piece.reduce((t, p) => t + p[1], 0) / piece.length
      for (const s of [-1, 1]) {
        const face = o.cap(uc, yc, s, frame)
        if (!face) continue
        const pts = piece.map((p) => warp([s * hw, p[1], p[0]]))
        for (let i = 1; i + 1 < pts.length; i++) face[0].tri(pts[0], pts[i], pts[i + 1], face[1], [s, 0, 0])
      }
    }
  }
}

const STYLES = {
  hatch: {
    L: 4.0, hw: 0.875, sill: 0.2, fa: 1.22, ra: -1.28, r: 0.31, arch: 0.385, tyre: 0.21, track: 1.5,
    top: [[2, 0.3, 'nose'], [2, 0.56, 'nose'], [1.93, 0.68, 'hood'], [1.5, 0.78, 'hood'], [0.8, 0.87, 'hid'],
      [-1.82, 0.93, 'tail'], [-1.98, 0.88, 'tail'], [-2, 0.62, 'tail'], [-2, 0.3, 'under']],
    green: [[-1.9, 0.86, 'hid'], [0.9, 0.84, 'screen'], [0.12, 1.44, 'roof'], [-0.6, 1.455, 'roof'], [-1.38, 1.42, 'rear']],
    knots: [[-2, 0.9], [-1.6, 0.985], [-1.2, 1], [1, 1], [1.6, 0.97], [2, 0.86]],
    ghw: 0.845, tumble: 0.17, belt: 0.9, roof: 1.455, frame: 0.05,
    pillars: [[-0.42, -0.33], [-1.34, -1.24]],
    head: [0.5, 0.63, 0.42, 0.8], tail: [0.7, 0.84, 0.4, 0.8], grille: [0.5, 0.58, 0.36],
    intake: [0.24, 0.35, 0.55], plateF: 0.42, plateR: 0.5, exhaust: [[0.5, 0.25]], mirror: [0.74, 0.9],
    bar: [-0.25, 1.452], door: [-0.1, 0.6, 1.0, 0.34], wing: [-1.9, 1.38],
  },
  coupe: {
    L: 4.4, hw: 0.925, sill: 0.17, fa: 1.35, ra: -1.27, r: 0.33, arch: 0.385, tyre: 0.23, track: 1.58,
    top: [[2.2, 0.26, 'nose'], [2.2, 0.46, 'nose'], [2.08, 0.62, 'hood'], [1.6, 0.76, 'hood'], [0.86, 0.86, 'hid'],
      [-1.2, 0.9, 'deck'], [-2, 0.9, 'tail'], [-2.17, 0.86, 'tail'], [-2.2, 0.6, 'tail'], [-2.2, 0.28, 'under']],
    green: [[-1.82, 0.86, 'hid'], [0.95, 0.82, 'screen'], [0.02, 1.27, 'roof'], [-0.62, 1.28, 'roof'], [-0.95, 1.245, 'rear']],
    knots: [[-2.2, 0.88], [-1.7, 0.98], [-1.2, 1], [1.1, 1], [1.7, 0.95], [2.2, 0.8]],
    ghw: 0.875, tumble: 0.22, belt: 0.88, roof: 1.28, frame: 0.045,
    pillars: [[-0.56, -0.48], [-2, -1.1]],
    head: [0.47, 0.56, 0.5, 0.86], tail: [0.66, 0.78, 0.34, 0.86], grille: [0.26, 0.4, 0.56],
    plateF: 0.33, plateR: 0.45, exhaust: [[-0.5, 0.22], [0.5, 0.22]], mirror: [0.8, 0.885],
    bar: [-0.3, 1.275], door: [-0.1, 0.58, 0.9, 0.3], wing: [-2.02, 1.12],
  },
  van: {
    L: 5.2, hw: 0.95, sill: 0.26, fa: 1.78, ra: -1.22, r: 0.34, arch: 0.42, tyre: 0.22, track: 1.64,
    top: [[2.6, 0.36, 'nose'], [2.6, 0.78, 'nose'], [2.54, 0.95, 'hood'], [2.3, 1.12, 'hid'],
      [-2.56, 1.14, 'tail'], [-2.6, 1.1, 'tail'], [-2.6, 0.36, 'under']],
    green: [[-2.58, 1.08, 'hid'], [2.34, 1.06, 'screen'], [1.86, 1.98, 'roof'], [1.55, 2.11, 'roof'],
      [-2.4, 2.12, 'roof'], [-2.57, 1.96, 'rear']],
    knots: [[-2.6, 0.95], [-2.2, 1], [2, 1], [2.4, 0.96], [2.6, 0.9]],
    ghw: 0.935, tumble: 0.07, belt: 1.1, roof: 2.12, frame: 0.075, glassTop: 1.86,
    pillars: [[1.28, 1.4], [0.24, 0.34], [-0.86, -0.76], [-1.92, -1.82]],
    head: [0.72, 0.88, 0.5, 0.88], tail: [0.74, 1.06, 0.7, 0.885], grille: [0.73, 0.86, 0.46],
    bumper: [0.36, 0.56], plateF: 0.46, plateR: 0.64, exhaust: [[-0.6, 0.3]], mirror: [1.95, 1.16],
    bar: [1.15, 2.115], door: [0.2, 0.72, 1.5, 0.36], wing: [-2.45, 2.1],
  },
  bakkie: {
    L: 5.3, hw: 0.925, sill: 0.36, fa: 1.7, ra: -1.4, r: 0.37, arch: 0.44, tyre: 0.26, track: 1.56,
    top: [[2.65, 0.48, 'nose'], [2.65, 0.86, 'nose'], [2.55, 1, 'hood'], [1.8, 1.06, 'hood'], [1, 1.1, 'hid'],
      [-0.6, 1.1, 'bed'], [-0.6, 0.92, 'bed'], [-2.57, 0.92, 'bed'], [-2.57, 1.12, 'tail'], [-2.65, 1.12, 'tail'],
      [-2.65, 0.48, 'under']],
    green: [[-0.66, 1.06, 'hid'], [1.08, 1.06, 'screen'], [0.5, 1.74, 'roof'], [-0.1, 1.76, 'roof'], [-0.56, 1.74, 'rear']],
    knots: [[-2.65, 0.98], [-2.2, 1], [1.6, 1], [2.2, 0.97], [2.65, 0.9]],
    ghw: 0.885, tumble: 0.13, belt: 1.1, roof: 1.76, frame: 0.055,
    pillars: [[0.0, 0.09]],
    head: [0.74, 0.88, 0.52, 0.86], tail: [0.74, 1.08, 0.72, 0.86], grille: [0.66, 0.86, 0.48],
    bumper: [0.44, 0.62], plateF: 0.53, plateR: 0.6, exhaust: [[0.62, 0.38]], mirror: [0.95, 1.1],
    bar: [0.15, 1.755], door: [0.25, 0.72, 1.2, 0.3], wing: [-2.6, 1.14],
  },
  // The four cars that joined the garage later. All invented: no maker's shape or badge.
  // family: which of the older bodies' fittings (spoilers, lamps, door lines) it shares.
  // shut: where the door shut lines run, as u along the side. bow: how far the corners sweep back.
  // An old three-box family saloon: upright, square-cut, black bumpers, narrow track.
  saloon: {
    family: 'saloon', bow: 0.1,
    L: 4.4, hw: 0.85, sill: 0.2, fa: 1.3, ra: -1.25, r: 0.3, arch: 0.37, tyre: 0.19, track: 1.42,
    top: [[2.2, 0.3, 'nose'], [2.2, 0.62, 'nose'], [2.15, 0.71, 'hood'], [1.3, 0.79, 'hood'], [0.86, 0.82, 'hid'],
      [-1.25, 0.86, 'deck'], [-2.06, 0.87, 'tail'], [-2.2, 0.82, 'tail'], [-2.2, 0.3, 'under']],
    green: [[-1.32, 0.86, 'hid'], [0.95, 0.82, 'screen'], [0.22, 1.39, 'roof'], [-0.7, 1.42, 'roof'], [-0.88, 1.4, 'rear']],
    knots: [[-2.2, 0.93], [-1.8, 0.99], [1.7, 1], [2.2, 0.93]],
    ghw: 0.79, tumble: 0.14, belt: 0.86, roof: 1.42, frame: 0.05,
    pillars: [[-0.34, -0.24]],
    head: [0.56, 0.68, 0.4, 0.78], tail: [0.62, 0.78, 0.42, 0.8], grille: [0.56, 0.68, 0.34],
    bumper: [0.28, 0.45], plateF: 0.37, plateR: 0.37, exhaust: [[0.5, 0.24]], mirror: [0.78, 0.88],
    bar: [-0.3, 1.42], door: [-0.15, 0.6, 1.0, 0.32], wing: [-1.95, 0.9], shut: [0.84, -0.3, -1.2],
  },
  // A hot hatch: a hatch sat lower and wider, on bigger wheels, with a mesh-filled intake under
  // the nose, twin pipes in the middle and a gloss-black roof.
  hothatch: {
    family: 'hatch', bow: 0.14,
    L: 4.05, hw: 0.875, sill: 0.18, fa: 1.24, ra: -1.26, r: 0.31, arch: 0.38, tyre: 0.23, track: 1.54,
    top: [[2.025, 0.28, 'nose'], [2.025, 0.55, 'nose'], [1.96, 0.67, 'hood'], [1.5, 0.77, 'hood'], [0.82, 0.86, 'hid'],
      [-1.84, 0.92, 'tail'], [-2.0, 0.87, 'tail'], [-2.025, 0.6, 'tail'], [-2.025, 0.28, 'under']],
    green: [[-1.92, 0.85, 'hid'], [0.92, 0.83, 'screen'], [0.12, 1.4, 'roof'], [-0.62, 1.42, 'roof'], [-1.4, 1.385, 'rear']],
    knots: [[-2.025, 0.9], [-1.6, 0.99], [-1.2, 1], [1, 1], [1.6, 0.97], [2.025, 0.86]],
    ghw: 0.83, tumble: 0.19, belt: 0.88, roof: 1.42, frame: 0.05,
    pillars: [[-0.44, -0.35], [-1.36, -1.26]],
    head: [0.5, 0.62, 0.44, 0.82], tail: [0.7, 0.84, 0.42, 0.82], grille: [0.5, 0.58, 0.36],
    intake: [0.2, 0.37, 0.62], mesh: true, blackRoof: true,
    plateF: 0.43, plateR: 0.5, exhaust: [[-0.13, 0.24], [0.13, 0.24]], mirror: [0.76, 0.88],
    bar: [-0.25, 1.42], door: [-0.1, 0.6, 1.0, 0.34], wing: [-1.92, 1.35], shut: [0.72, -0.38, -1.22],
  },
  // A big V8 saloon: a long bonnet with a power bulge, a short high boot, four doors, wide quad
  // lamps and a pair of pipes at each corner.
  muscle: {
    family: 'saloon', bow: 0.11,
    L: 4.95, hw: 0.95, sill: 0.2, fa: 1.52, ra: -1.43, r: 0.34, arch: 0.41, tyre: 0.26, track: 1.6,
    top: [[2.475, 0.3, 'nose'], [2.475, 0.66, 'nose'], [2.4, 0.76, 'hood'], [1.3, 0.86, 'hood'], [0.62, 0.9, 'hid'],
      [-1.45, 0.92, 'deck'], [-2.33, 0.94, 'tail'], [-2.475, 0.9, 'tail'], [-2.475, 0.32, 'under']],
    green: [[-1.52, 0.9, 'hid'], [0.72, 0.88, 'screen'], [-0.05, 1.38, 'roof'], [-0.95, 1.4, 'roof'], [-1.12, 1.37, 'rear']],
    knots: [[-2.475, 0.92], [-2.0, 0.99], [-1.4, 1], [1.4, 1], [2.0, 0.97], [2.475, 0.9]],
    ghw: 0.85, tumble: 0.16, belt: 0.9, roof: 1.4, frame: 0.05,
    pillars: [[-0.42, -0.31]],
    head: [0.6, 0.72, 0.48, 0.86], tail: [0.66, 0.82, 0.3, 0.9], grille: [0.5, 0.74, 0.44],
    intake: [0.28, 0.4, 0.66], bulge: [0.75, 2.05, 0.34],
    plateF: 0.4, plateR: 0.52, exhaust: [[-0.62, 0.26], [0.62, 0.26]], mirror: [0.56, 0.96],
    bar: [-0.5, 1.4], door: [-0.2, 0.62, 1.1, 0.34], wing: [-2.1, 0.98], shut: [0.62, -0.4, -1.4],
  },
  // A mid-engined supercar: a low wedge nose, the cabin pushed forward under a raked screen, a long
  // engine cover behind it, wide hips and a full-width tail lamp.
  super: {
    family: 'coupe', bow: 0.17,
    L: 4.55, hw: 0.99, sill: 0.14, fa: 1.38, ra: -1.27, r: 0.35, arch: 0.395, tyre: 0.27, track: 1.68,
    top: [[2.275, 0.24, 'nose'], [2.275, 0.4, 'nose'], [2.15, 0.6, 'hood'], [1.7, 0.76, 'hood'], [1.2, 0.8, 'hood'], [0.76, 0.8, 'hid'],
      [-0.9, 0.82, 'deck'], [-2.05, 0.9, 'tail'], [-2.25, 0.86, 'tail'], [-2.275, 0.6, 'tail'], [-2.275, 0.3, 'under']],
    green: [[-0.95, 0.8, 'hid'], [0.86, 0.79, 'screen'], [-0.05, 1.14, 'roof'], [-0.55, 1.15, 'roof'], [-0.8, 1.1, 'rear']],
    knots: [[-2.275, 0.88], [-1.8, 0.98], [-1.2, 1], [0.9, 0.97], [1.6, 0.93], [2.275, 0.8]],
    ghw: 0.76, tumble: 0.26, belt: 0.8, roof: 1.15, frame: 0.04,
    pillars: [[-0.66, -0.58]],
    head: [0.44, 0.52, 0.5, 0.86], tail: [0.72, 0.8, 0.4, 0.92], grille: [0.22, 0.38, 0.62],
    plateF: 0.3, plateR: 0.5, exhaust: [[-0.18, 0.36], [0.18, 0.36]], mirror: [0.7, 0.86],
    bar: [-0.3, 1.15], door: [-0.05, 0.5, 0.9, 0.28], wing: [-2.05, 1.12], shut: [0.72, -0.62],
    scoop: [-0.82, -0.3, 0.36, 0.64], louvres: [-1.05, -1.75],
  },
  // The four cars that are won, never bought (rewards.js). All invented. stock: garage parts a car
  // leaves the factory with, fitted whenever the build leaves that slot at 0.
  // A square-cut two-door from the eighties, rear-driven and built for spinning: black bumpers,
  // a long door and a quarter window, a roll cage seen through the glass.
  spinner: {
    family: 'saloon', bow: 0.08, cage: true,
    L: 4.32, hw: 0.85, sill: 0.2, fa: 1.28, ra: -1.27, r: 0.3, arch: 0.37, tyre: 0.2, track: 1.44,
    top: [[2.16, 0.3, 'nose'], [2.16, 0.64, 'nose'], [2.1, 0.72, 'hood'], [1.25, 0.8, 'hood'], [0.9, 0.82, 'hid'],
      [-1.3, 0.86, 'deck'], [-2.05, 0.87, 'tail'], [-2.16, 0.83, 'tail'], [-2.16, 0.3, 'under']],
    green: [[-1.36, 0.86, 'hid'], [0.98, 0.82, 'screen'], [0.3, 1.36, 'roof'], [-0.62, 1.38, 'roof'], [-0.92, 1.36, 'rear']],
    knots: [[-2.16, 0.93], [-1.8, 0.99], [1.7, 1], [2.16, 0.94]],
    ghw: 0.795, tumble: 0.15, belt: 0.86, roof: 1.38, frame: 0.05,
    pillars: [[-0.56, -0.48]],
    head: [0.56, 0.68, 0.42, 0.8], tail: [0.6, 0.78, 0.42, 0.8], grille: [0.56, 0.68, 0.36],
    bumper: [0.28, 0.44], plateF: 0.36, plateR: 0.37, exhaust: [[0.45, 0.24]], mirror: [0.8, 0.88],
    bar: [-0.3, 1.38], door: [-0.15, 0.6, 1.0, 0.32], wing: [-1.95, 0.9], shut: [0.86, -0.5],
  },
  // A long, quiet luxury saloon: an upright chrome grille, a long wheelbase and a long rear door.
  royale: {
    family: 'saloon', bow: 0.1, chromeGrille: true,
    L: 5.25, hw: 0.96, sill: 0.2, fa: 1.62, ra: -1.5, r: 0.35, arch: 0.42, tyre: 0.24, track: 1.64,
    top: [[2.625, 0.32, 'nose'], [2.625, 0.7, 'nose'], [2.56, 0.8, 'hood'], [1.4, 0.9, 'hood'], [0.82, 0.93, 'hid'],
      [-1.6, 0.97, 'deck'], [-2.48, 0.97, 'tail'], [-2.625, 0.92, 'tail'], [-2.625, 0.34, 'under']],
    green: [[-1.66, 0.95, 'hid'], [0.92, 0.91, 'screen'], [0.1, 1.46, 'roof'], [-1.0, 1.48, 'roof'], [-1.3, 1.45, 'rear']],
    knots: [[-2.625, 0.93], [-2.1, 0.99], [-1.5, 1], [1.5, 1], [2.1, 0.97], [2.625, 0.9]],
    ghw: 0.88, tumble: 0.15, belt: 0.95, roof: 1.48, frame: 0.05,
    pillars: [[-0.38, -0.27]],
    head: [0.62, 0.74, 0.5, 0.88], tail: [0.7, 0.86, 0.42, 0.9], grille: [0.44, 0.74, 0.3],
    plateF: 0.4, plateR: 0.56, exhaust: [[-0.6, 0.27], [0.6, 0.27]], mirror: [0.75, 1.0],
    bar: [-0.5, 1.48], door: [-0.2, 0.66, 1.1, 0.36], wing: [-2.2, 1.0], shut: [0.78, -0.4, -1.5],
  },
  // A time-attack coupe: low and wide on big tyres, a splitter, canards at the nose corners and a
  // tall wing, all as it comes.
  attack: {
    family: 'coupe', bow: 0.16, canards: true, stock: { wing: 2, front: 1 },
    L: 4.48, hw: 0.98, sill: 0.13, fa: 1.38, ra: -1.28, r: 0.34, arch: 0.4, tyre: 0.28, track: 1.7,
    top: [[2.24, 0.22, 'nose'], [2.24, 0.42, 'nose'], [2.12, 0.58, 'hood'], [1.6, 0.74, 'hood'], [0.88, 0.84, 'hid'],
      [-1.2, 0.9, 'deck'], [-2.04, 0.92, 'tail'], [-2.21, 0.88, 'tail'], [-2.24, 0.6, 'tail'], [-2.24, 0.26, 'under']],
    green: [[-1.84, 0.88, 'hid'], [0.98, 0.82, 'screen'], [0.02, 1.24, 'roof'], [-0.62, 1.25, 'roof'], [-0.98, 1.21, 'rear']],
    knots: [[-2.24, 0.9], [-1.7, 1], [-1.2, 1], [1.1, 1], [1.7, 0.96], [2.24, 0.82]],
    ghw: 0.82, tumble: 0.24, belt: 0.86, roof: 1.25, frame: 0.045,
    pillars: [[-0.56, -0.48], [-2, -1.1]],
    head: [0.46, 0.54, 0.52, 0.88], tail: [0.66, 0.78, 0.36, 0.9], grille: [0.24, 0.4, 0.6],
    plateF: 0.32, plateR: 0.45, exhaust: [[-0.09, 0.26], [0.09, 0.26]], mirror: [0.82, 0.88],
    bar: [-0.3, 1.25], door: [-0.1, 0.56, 0.9, 0.3], wing: [-2.02, 1.2], shut: [0.7, -0.52],
  },
  // An armoured double-cab bakkie: four doors, a short bed, a bull bar, plate on the sills, a
  // slatted grille guard and a light bar, all as it comes.
  brute: {
    family: 'bakkie', bow: 0.08, bed: -1.12, bedY: [0.94, 1.16], stock: { front: 1, armour: 2, roof: 2 },
    L: 5.4, hw: 0.95, sill: 0.42, fa: 1.72, ra: -1.42, r: 0.39, arch: 0.46, tyre: 0.28, track: 1.6,
    top: [[2.7, 0.52, 'nose'], [2.7, 0.9, 'nose'], [2.6, 1.04, 'hood'], [1.8, 1.1, 'hood'], [1.0, 1.14, 'hid'],
      [-1.12, 1.14, 'bed'], [-1.12, 0.96, 'bed'], [-2.62, 0.96, 'bed'], [-2.62, 1.16, 'tail'], [-2.7, 1.16, 'tail'],
      [-2.7, 0.52, 'under']],
    green: [[-1.18, 1.1, 'hid'], [1.1, 1.1, 'screen'], [0.5, 1.8, 'roof'], [-0.6, 1.82, 'roof'], [-1.08, 1.8, 'rear']],
    knots: [[-2.7, 0.98], [-2.2, 1], [1.6, 1], [2.2, 0.97], [2.7, 0.9]],
    ghw: 0.9, tumble: 0.12, belt: 1.14, roof: 1.82, frame: 0.055,
    pillars: [[-0.07, 0.03]],
    head: [0.78, 0.92, 0.52, 0.88], tail: [0.78, 1.12, 0.74, 0.88], grille: [0.7, 0.92, 0.5],
    bumper: [0.48, 0.66], plateF: 0.57, plateR: 0.64, exhaust: [[0.64, 0.44]], mirror: [0.97, 1.14],
    bar: [-0.25, 1.815], door: [0.25, 0.76, 1.2, 0.3], wing: [-2.65, 1.18], shut: [0.94, -0.02, -1.08],
  },
  // Classic '80s boxy RWD township spinner: upright nose, crisp shoulder line, wide rear track, boot lip ready.
  boxer: {
    family: 'saloon', bow: 0.06,
    L: 4.38, hw: 0.87, sill: 0.17, fa: 1.32, ra: -1.26, r: 0.305, arch: 0.375, tyre: 0.215, track: 1.5,
    top: [[2.19, 0.28, 'nose'], [2.19, 0.62, 'nose'], [2.13, 0.71, 'hood'], [1.3, 0.79, 'hood'], [0.88, 0.82, 'hid'],
      [-1.32, 0.85, 'deck'], [-2.08, 0.86, 'tail'], [-2.19, 0.81, 'tail'], [-2.19, 0.29, 'under']],
    green: [[-1.36, 0.85, 'hid'], [0.96, 0.82, 'screen'], [0.28, 1.36, 'roof'], [-0.66, 1.38, 'roof'], [-0.94, 1.36, 'rear']],
    knots: [[-2.19, 0.94], [-1.8, 1], [1.7, 1], [2.19, 0.94]],
    ghw: 0.8, tumble: 0.14, belt: 0.85, roof: 1.38, frame: 0.048,
    pillars: [[-0.5, -0.42]],
    head: [0.54, 0.66, 0.44, 0.8], tail: [0.58, 0.76, 0.46, 0.82], grille: [0.54, 0.67, 0.34],
    bumper: [0.26, 0.42], plateF: 0.35, plateR: 0.37, exhaust: [[-0.48, 0.22], [-0.36, 0.22]], mirror: [0.78, 0.88],
    bar: [-0.28, 1.38], door: [-0.15, 0.58, 1.0, 0.3], wing: [-2.0, 0.9], shut: [0.84, -0.48],
  },
  // Executive armoured SUV (the Minister's flagship Indlovu V8): tall cabin, upright chrome grille, heavy bumpers.
  suv: {
    family: 'hatch', bow: 0.08, chromeGrille: true,
    L: 5.18, hw: 0.96, sill: 0.34, fa: 1.62, ra: -1.38, r: 0.39, arch: 0.46, tyre: 0.275, track: 1.66,
    top: [[2.59, 0.44, 'nose'], [2.59, 0.92, 'nose'], [2.5, 1.08, 'hood'], [1.55, 1.15, 'hood'], [0.86, 1.18, 'hid'],
      [-2.42, 1.2, 'tail'], [-2.56, 1.15, 'tail'], [-2.59, 0.72, 'tail'], [-2.59, 0.42, 'under']],
    green: [[-2.46, 1.16, 'hid'], [0.98, 1.15, 'screen'], [0.34, 1.88, 'roof'], [-1.9, 1.92, 'roof'], [-2.26, 1.86, 'rear']],
    knots: [[-2.59, 0.94], [-2.15, 1], [1.75, 1], [2.25, 0.96], [2.59, 0.9]],
    ghw: 0.91, tumble: 0.1, belt: 1.18, roof: 1.92, frame: 0.06, glassTop: 1.72,
    pillars: [[-0.08, 0.02], [-1.18, -1.08]],
    head: [0.82, 0.96, 0.56, 0.9], tail: [0.84, 1.1, 0.66, 0.9], grille: [0.64, 0.96, 0.48],
    bumper: [0.42, 0.6], plateF: 0.52, plateR: 0.64, exhaust: [[-0.58, 0.38], [0.58, 0.38]], mirror: [0.88, 1.18],
    bar: [-0.4, 1.915], door: [0.1, 0.78, 1.2, 0.34], wing: [-2.42, 1.88], shut: [0.88, -0.04, -1.16],
  },
  // Slammed SA stance double-cab cruiser: dropped sill, wide arches, crisp bed, turbo diesel vibe.
  slam: {
    family: 'bakkie', bow: 0.1, bed: -1.14, bedY: [0.86, 1.04],
    L: 5.28, hw: 0.96, sill: 0.22, fa: 1.72, ra: -1.4, r: 0.34, arch: 0.4, tyre: 0.265, track: 1.66,
    top: [[2.64, 0.34, 'nose'], [2.64, 0.74, 'nose'], [2.54, 0.88, 'hood'], [1.8, 0.96, 'hood'], [1.0, 1.02, 'hid'],
      [-1.14, 1.02, 'bed'], [-1.14, 0.86, 'bed'], [-2.56, 0.86, 'bed'], [-2.56, 1.04, 'tail'], [-2.64, 1.04, 'tail'],
      [-2.64, 0.34, 'under']],
    green: [[-1.18, 0.99, 'hid'], [1.1, 0.98, 'screen'], [0.48, 1.6, 'roof'], [-0.6, 1.62, 'roof'], [-1.06, 1.59, 'rear']],
    knots: [[-2.64, 0.96], [-2.18, 1], [1.62, 1], [2.2, 0.97], [2.64, 0.9]],
    ghw: 0.88, tumble: 0.15, belt: 1.02, roof: 1.62, frame: 0.05,
    pillars: [[-0.08, 0.02]],
    head: [0.6, 0.72, 0.54, 0.9], tail: [0.62, 0.98, 0.72, 0.88], grille: [0.48, 0.7, 0.5],
    intake: [0.32, 0.44, 0.62], plateF: 0.4, plateR: 0.5, exhaust: [[-0.58, 0.28], [0.58, 0.28]], mirror: [0.96, 1.02],
    bar: [-0.25, 1.615], door: [0.22, 0.66, 1.2, 0.3], wing: [-2.58, 1.06], shut: [0.94, -0.02, -1.08],
  },
  // Low electric hyper-GT (Igoli Hyper): razor wedge nose, black glass roof, wide diffuser rear, full light bar.
  hyper: {
    family: 'coupe', bow: 0.2, blackRoof: true,
    L: 4.62, hw: 0.99, sill: 0.12, fa: 1.4, ra: -1.28, r: 0.35, arch: 0.41, tyre: 0.285, track: 1.7,
    top: [[2.31, 0.21, 'nose'], [2.31, 0.37, 'nose'], [2.16, 0.575, 'hood'], [1.68, 0.785, 'hood'], [1.15, 0.825, 'hood'], [0.76, 0.8, 'hid'],
      [-0.92, 0.8, 'deck'], [-2.08, 0.88, 'tail'], [-2.28, 0.84, 'tail'], [-2.31, 0.56, 'tail'], [-2.31, 0.24, 'under']],
    green: [[-0.98, 0.78, 'hid'], [0.88, 0.77, 'screen'], [-0.08, 1.12, 'roof'], [-0.6, 1.13, 'roof'], [-0.84, 1.08, 'rear']],
    knots: [[-2.31, 0.86], [-1.82, 0.99], [-1.18, 1], [0.92, 0.96], [1.65, 0.92], [2.31, 0.76]],
    ghw: 0.75, tumble: 0.27, belt: 0.78, roof: 1.13, frame: 0.038,
    pillars: [[-0.68, -0.6]],
    head: [0.42, 0.48, 0.48, 0.9], tail: [0.68, 0.76, 0.38, 0.94], grille: [0.22, 0.33, 0.68],
    plateF: 0.28, plateR: 0.46, exhaust: [[-0.22, 0.24], [0.22, 0.24]], mirror: [0.72, 0.84],
    bar: [-0.32, 1.13], door: [-0.05, 0.48, 0.9, 0.28], wing: [-2.12, 1.08], shut: [0.72, -0.62],
    scoop: [-0.84, -0.26, 0.32, 0.62], louvres: [-1.06, -1.78],
  },
  // A three-door sports hatch (Bergwind R): a coupe's low screen with a hatch's long flat roof and fast tail,
  // thick rear pillars, a waist drawn in between wide hips, slim lamps and a lamp bar across the back.
  sporthatch: {
    family: 'hatch', bow: 0.17, blackRoof: true, mesh: true, lampBar: true,
    L: 4.28, hw: 0.935, sill: 0.16, fa: 1.36, ra: -1.25, r: 0.33, arch: 0.38, tyre: 0.25, track: 1.62,
    top: [[2.14, 0.25, 'nose'], [2.14, 0.5, 'nose'], [2.05, 0.655, 'hood'], [1.6, 0.785, 'hood'], [0.92, 0.868, 'hid'],
      [-1.9, 0.94, 'tail'], [-2.09, 0.88, 'tail'], [-2.14, 0.6, 'tail'], [-2.14, 0.26, 'under']],
    green: [[-2.0, 0.87, 'hid'], [1.0, 0.82, 'screen'], [0.12, 1.325, 'roof'], [-0.55, 1.35, 'roof'], [-1.45, 1.27, 'rear']],
    knots: [[-2.14, 0.88], [-1.68, 0.985], [-1.18, 1], [-0.1, 0.95], [1.31, 0.985], [1.75, 0.94], [2.14, 0.81]],
    ghw: 0.83, tumble: 0.22, belt: 0.885, roof: 1.35, frame: 0.045,
    pillars: [[-0.5, -0.42], [-1.95, -1.12]],
    head: [0.52, 0.605, 0.46, 0.86], tail: [0.7, 0.8, 0.4, 0.88], grille: [0.525, 0.585, 0.44],
    intake: [0.27, 0.4, 0.66],
    plateF: 0.45, plateR: 0.47, exhaust: [[-0.52, 0.23], [0.52, 0.23]], mirror: [0.82, 0.885],
    bar: [-0.25, 1.35], door: [-0.05, 0.58, 1.0, 0.32], wing: [-1.93, 1.19], lipW: 0.655, shut: [0.76, -0.5],
  },
}
// The face and tail of each body, and the small things that go with it.
//   head, tail   the pattern inside the lamps (HEADS and TAILS below)
//   grille       'slats', 'egg', 'honey', 'bars', 'split', 'blank' (an electric car needs none) or 'upright' (chromeGrille)
//   taper        how much wider the grille is at the top than at the foot, as a share of its width
//   trim         what frames the grille: 'chrome', 'gloss' or 'paint'
//   fog          round fog lamps; ducts: tall openings in the nose corners
//   badge        the colour in the middle of the maker's roundel (all invented)
//   more         'diffuser', 'gills', 'garnish', 'rails', 'steps', 'flaps', 'tow', 'overriders', 'brightline'
const LOOKS = {
  hatch: { head: 'square', tail: 'blocks', grille: 'slats', trim: 'paint', fog: true, badge: '#1f5fc4' },
  coupe: { head: 'projector', tail: 'rounds', grille: 'honey', taper: -0.16, trim: 'gloss', ducts: true, badge: '#c8202c', more: ['diffuser'] },
  van: { head: 'twin', tail: 'stack', grille: 'bars', trim: 'chrome', badge: '#c8202c', more: ['flaps'] },
  bakkie: { head: 'cee', tail: 'stack', grille: 'bars', taper: 0.1, trim: 'chrome', fog: true, badge: '#1c2431', more: ['steps', 'flaps', 'tow'] },
  saloon: { head: 'square', tail: 'blocks', grille: 'egg', trim: 'chrome', badge: '#1f5fc4', more: ['brightline'] },
  hothatch: { head: 'ring', tail: 'loop', grille: 'honey', trim: 'gloss', ducts: true, badge: '#c8202c', more: ['diffuser'] },
  muscle: { head: 'quad', tail: 'segments', grille: 'honey', taper: 0.18, trim: 'gloss', ducts: true, badge: '#e2a51c', more: ['gills', 'garnish', 'diffuser'] },
  super: { head: 'blade', tail: 'rounds', grille: 'slats', taper: -0.2, trim: 'gloss', ducts: true, badge: '#e2a51c', more: ['gills', 'diffuser'] },
  spinner: { head: 'twin', tail: 'blocks', grille: 'slats', trim: 'gloss', badge: '#1f5fc4', more: ['overriders', 'garnish'] },
  royale: { head: 'crystal', tail: 'jewel', grille: 'upright', badge: '#1c2431', more: ['brightline'] },
  attack: { head: 'blade', tail: 'rounds', grille: 'honey', taper: -0.12, trim: 'gloss', ducts: true, badge: '#c8202c', more: ['gills', 'diffuser'] },
  brute: { head: 'square', tail: 'stack', grille: 'slats', taper: 0.08, trim: 'gloss', badge: '#1c2431', more: ['steps', 'flaps', 'tow'] },
  boxer: { head: 'quad', tail: 'segments', grille: 'split', trim: 'chrome', badge: '#1f5fc4', more: ['overriders', 'garnish'] },
  suv: { head: 'crystal', tail: 'jewel', grille: 'upright', fog: true, badge: '#1c2431', more: ['rails', 'steps', 'flaps', 'tow'] },
  slam: { head: 'cee', tail: 'loop', grille: 'bars', taper: -0.12, trim: 'gloss', ducts: true, badge: '#c8202c' },
  hyper: { head: 'dots', tail: 'blade', grille: 'blank', badge: '#79cfff', more: ['gills', 'diffuser'] },
  sporthatch: { head: 'ring', tail: 'blade', grille: 'honey', trim: 'gloss', ducts: true, badge: '#e8762c', more: ['diffuser'] },
}
// What is inside a headlamp. bit(x0, x1, y0, y1) lights part of the lens and orb(x, y, radius) a round one,
// both as shares of the lens (x from the middle of the car outwards; radius of its height). lit: false
// draws what does not light up: a reflector, or 'dark' for the housing's own colour.
const HEADS = {
  square: (bit, orb, hero) => {
    if (hero) bit(0.04, 0.96, 0.08, 0.92, 0.003, false)
    bit(0.16, 0.84, 0.24, 0.76, 0.007)
    if (hero) for (const x of [0.28, 0.4, 0.52, 0.64]) bit(x, x + 0.02, 0.08, 0.92, 0.01, 'dark')
  },
  twin: (bit, orb, hero) => {
    for (const x of [0.26, 0.74]) {
      if (hero) orb(x, 0.5, 0.45, 0.005, false)
      orb(x, 0.5, 0.31, 0.01)
    }
  },
  quad: (bit, orb, hero) => {
    for (const [x, r] of [[0.25, 0.42], [0.74, 0.48]]) {
      orb(x, 0.5, r, 0.004)
      if (hero) orb(x, 0.5, r * 0.84, 0.006, 'dark')
      if (hero) orb(x, 0.5, r * 0.62, 0.01)
    }
  },
  projector: (bit, orb, hero) => {
    bit(0.03, 0.97, 0.84, 0.95, 0.006)
    for (const x of [0.2, 0.5, 0.8]) {
      if (hero) orb(x, 0.46, 0.27, 0.005, false)
      orb(x, 0.46, 0.18, 0.009)
    }
  },
  ring: (bit, orb, hero) => {
    for (const x of [0.27, 0.73]) {
      orb(x, 0.52, 0.42, 0.004)
      if (hero) orb(x, 0.52, 0.33, 0.006, 'dark')
      if (hero) orb(x, 0.52, 0.2, 0.01)
    }
  },
  blade: (bit, orb, hero) => {
    bit(0.02, 0.98, 0.78, 0.94, 0.006)
    bit(0.9, 0.98, 0.18, 0.78, 0.006)
    if (hero) for (const x of [0.24, 0.52]) { orb(x, 0.42, 0.27, 0.005, false); orb(x, 0.42, 0.17, 0.009) }
  },
  cee: (bit, orb, hero) => {
    bit(0.04, 0.96, 0.82, 0.93, 0.006)
    bit(0.89, 0.96, 0.3, 0.82, 0.006)
    if (hero) bit(0.5, 0.96, 0.19, 0.29, 0.006)
    if (hero) for (const x of [0.1, 0.44]) { bit(x, x + 0.28, 0.36, 0.74, 0.004, false); bit(x + 0.05, x + 0.23, 0.43, 0.67, 0.008) }
  },
  dots: (bit, orb, hero) => {
    bit(0.02, 0.98, 0.72, 0.92, 0.006)
    if (hero) for (let k = 0; k < 5; k++) bit(0.08 + k * 0.17, 0.18 + k * 0.17, 0.24, 0.58, 0.007)
  },
  crystal: (bit, orb, hero) => {
    bit(0.03, 0.97, 0.86, 0.95, 0.006)
    for (const x of [0.05, 0.36, 0.67]) {
      if (hero) bit(x, x + 0.27, 0.18, 0.78, 0.004, false)
      bit(x + 0.05, x + 0.22, 0.3, 0.66, 0.009)
    }
  },
}
// What is inside a tail lamp, as shares of it from the middle of the car outwards: [x0, x1, y0, y1].
const TAILS = {
  blocks: { red: [[0.27, 0.68, 0.08, 0.92]], ind: [0.72, 0.97, 0.08, 0.92], rev: [0.03, 0.23, 0.08, 0.92] },
  rounds: { orbs: [[0.32, 0.5, 0.43], [0.8, 0.5, 0.43]], ind: [0.52, 0.6, 0.2, 0.8], rev: [0.02, 0.1, 0.25, 0.75] },
  segments: { red: [[0.27, 0.47, 0.08, 0.92], [0.51, 0.71, 0.08, 0.92], [0.75, 0.96, 0.08, 0.92]], ind: [0.04, 0.23, 0.54, 0.92], rev: [0.04, 0.23, 0.08, 0.46] },
  stack: { red: [[0.1, 0.9, 0.6, 0.95]], ind: [0.1, 0.9, 0.34, 0.57], rev: [0.1, 0.9, 0.06, 0.31] },
  loop: { red: [[0.03, 0.97, 0.8, 0.94], [0.03, 0.97, 0.06, 0.2], [0.87, 0.97, 0.2, 0.8]], ind: [0.12, 0.8, 0.5, 0.64], rev: [0.12, 0.5, 0.3, 0.42] },
  blade: { red: [[0.01, 0.98, 0.56, 0.84]], ind: [0.24, 0.98, 0.2, 0.38], rev: [0.02, 0.2, 0.18, 0.42], bar: 0.7 },
  jewel: { red: [[0.04, 0.96, 0.4, 0.93]], ind: [0.04, 0.58, 0.08, 0.32], rev: [0.63, 0.96, 0.08, 0.32], frame: true },
}
// Vehicles 0..21. 9..12 are the later cars, 13..16 are won, 17..20 are the new SA fleet, 21 the Bergwind R.
const kind = ['van', 'hatch', 'coupe', 'bakkie', 'hatch', 'van', 'hatch', 'coupe', 'bakkie', 'saloon', 'hothatch', 'muscle', 'super',
  'spinner', 'royale', 'attack', 'brute', 'boxer', 'suv', 'slam', 'hyper', 'sporthatch']
const extra = [
  { height: 2.25 },
  { height: 1.46 },
  { height: 1.28 },
  { height: 1.77 },
  { height: 1.5, width: 1.82, wheel: 0.33, track: 1.52 },
  { height: 2.24 },
  { height: 1.57 },
  { height: 1.28 },
  { height: 1.88 },
  { height: 1.42 },
  { height: 1.42 },
  { height: 1.4 },
  { height: 1.15 },
  { height: 1.38 },
  { height: 1.5 },
  { height: 1.25 },
  { height: 1.84 },
  { height: 1.38 },
  { height: 1.92 },
  { height: 1.62 },
  { height: 1.13 },
  { height: 1.35 },
]
// front and rear are the axle positions on the Z axis. Widths exclude the door mirrors.
export const bodies = kind.map((style, i) => {
  const s = STYLES[style]
  return {
    style,
    length: s.L,
    width: s.hw * 2,
    wheelbase: +(s.fa - s.ra).toFixed(3),
    track: s.track,
    wheel: s.r,
    front: -s.fa,
    rear: -s.ra,
    ...extra[i],
  }
})

function lower(st, r, n) {
  const h = st.L / 2,
    P = [[-h + 0.03, st.sill, 'under']]
  for (const cu of [st.ra, st.fa]) {
    const t = Math.asin(Math.max(-1, Math.min(1, (st.sill - r) / st.arch)))
    for (let k = 0; k <= n; k++) {
      const a = Math.PI - t + (2 * t - Math.PI) * (k / n)
      P.push([cu + st.arch * Math.cos(a), r + st.arch * Math.sin(a), k < n ? 'arch' : 'under'])
    }
  }
  P.push([h - 0.03, st.sill, 'under'], ...st.top)
  return P
}
// Outermost point of a profile at one height: the nose with dir 1, the tail with dir -1.
function reach(P, y, dir) {
  let best = -Infinity
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length]
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) return
    best = Math.max(best, dir * (a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])))
  })
  return dir * best
}

// The words on the taxi: the board on the roof, the one in the back window, a slogan painted on the tailgate and, above
// it and on the sliding door, a plate with the colour and the name of an association. Drawn when the car is built, and again when somebody changes
// them (userData.signs): only the picture is new then, so nothing is compiled. ink: a colour that shows on the paint.
export function paintSigns(g, { front = 'JOZI', rear = 'SOWETO', slogan = '', name = '', colour = '#ffc939', ink = '#0d1526' } = {}) {
  const face = (weight, size) => (g.font = weight + ' ' + size + 'px Barlow, "Arial Narrow", Arial, sans-serif')
  // As large as the board allows. A long word is drawn smaller, and only then narrower.
  const word = (text, weight, size, x, y, wide) => {
    face(weight, size)
    const w = g.measureText(text)?.width ?? 0
    if (w > wide * 1.2) face(weight, Math.max(size * 0.55, (size * wide * 1.2) / w))
    g.fillText(text, x, y, wide)
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = '#ffc939'
  g.fillRect(256, 0, 256, 64)
  g.fillStyle = '#070917'
  word([...front].join(' '), '600', 48, 384, 34, 236)
  g.fillStyle = '#06090f'
  g.fillRect(256, 64, 256, 64)
  g.fillStyle = '#ffcc35'
  word(rear, '600', 50, 384, 99, 236)
  g.clearRect(256, 128, 256, 64)
  g.fillStyle = ink
  if (slogan.length > 15) {
    // In two lines, broken where they come out most alike.
    const words = slogan.split(' ')
    let at = 1, best = Infinity
    for (let i = 1; i < words.length; i++) { const d = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length); if (d < best) { best = d; at = i } }
    word(words.slice(0, at).join(' '), 'italic 800', 33, 384, 144, 250)
    word(words.slice(at).join(' '), 'italic 800', 33, 384, 176, 250)
  } else if (slogan) word(slogan, 'italic 800', 42, 384, 160, 250)
  g.clearRect(256, 192, 256, 64)
  if (!name) return
  g.fillStyle = colour
  g.beginPath()
  g.moveTo(276, 196); g.lineTo(508, 196); g.lineTo(492, 252); g.lineTo(260, 252)
  g.fill()
  g.fillStyle = '#0b1220'
  word(name.toUpperCase(), 'italic 800', 42, 384, 226, 200)
}

// A number plate in the colours of its province: [the plate, the letters, a band along the foot]. Invented, after the real
// ones. turn: 1 is square on, 0 is edge on, for the plate flipper (tactical.js).
export const PLATES = {
  GP: ['#eef5ff', '#13366b', null], WC: ['#f4f6f8', '#1d4fa0', '#1d4fa0'], ZN: ['#f2f7f0', '#1c5a33', '#c9a227'], MP: ['#f7efd8', '#7a1f1f', '#2f7a4a'], NW: ['#e6f1e2', '#24502c', '#d98324'],
  EC: ['#eaf3ff', '#28405c', '#2f8f6b'], FS: ['#fbf3df', '#8a4b12', '#e0912f'], LP: ['#eef7ea', '#1f6b2e', '#1f6b2e'], NC: ['#fdf0e2', '#a3441b', '#e8b04a'],
}
export function paintPlate(g, text, prov = 'GP', turn = 1) {
  const [ground, ink, band] = PLATES[prov] ?? PLATES.GP
  g.fillStyle = '#111526'
  g.fillRect(0, 0, 256, 64)
  g.save()
  g.translate(0, 32)
  g.scale(1, Math.max(0.03, turn))
  g.translate(0, -32)
  g.fillStyle = ground
  g.fillRect(5, 5, 246, 54)
  if (band) { g.fillStyle = band; g.fillRect(5, 52, 246, 7) }
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '600 44px Barlow, "Arial Narrow", Arial, sans-serif'
  // The width given keeps the longest number inside the plate whatever font the machine has.
  g.fillText(text, 128, band ? 31 : 35, 226)
  g.restore()
}

// fine: the player's own taxi, whose boards are read from close by, gets a picture twice as sharp.
function texture(v, build, fine = false) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas'), sharp = fine && v === 0 ? 2 : 1
  canvas.width = 512 * sharp
  canvas.height = 256 * sharp
  const g = canvas.getContext('2d')
  if (!g) return null
  if (sharp > 1) g.scale(sharp, sharp)
  const face = (weight, size) => (g.font = weight + ' ' + size + 'px Barlow, "Arial Narrow", Arial, sans-serif')
  const marked = [5, 6, 8].includes(v)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  // Number plate.
  paintPlate(g, v === 2 || v === 7 ? 'RK 07 GP' : 'KX 24 FT GP')
  // Door art.
  const used = { door: false, sign: false, rear: false, words: false }
  if (marked) {
    used.door = true
    g.save()
    g.translate(0, 64)
    g.fillStyle = '#132e5f'
    g.beginPath()
    g.moveTo(34, 8); g.lineTo(250, 8); g.lineTo(222, 104); g.lineTo(6, 104)
    g.fill()
    g.fillStyle = '#ffd239'
    g.beginPath()
    g.moveTo(34, 8); g.lineTo(78, 8); g.lineTo(50, 104); g.lineTo(6, 104)
    g.fill()
    g.fillRect(0, 112, 226, 9)
    g.fillStyle = '#fff'
    face('italic 800', 76)
    g.textAlign = 'left'
    g.fillText('KSS', 70, 60)
    g.fillStyle = '#78e6ff'
    face('italic 800', 30)
    g.fillText(v === 6 ? 'METRO' : v === 8 ? 'UNIT 08' : 'PATROL', 78, 22)
    g.restore()
    g.textAlign = 'center'
  } else if (v === 4) {
    used.door = true
    g.fillStyle = '#f2f6f9'
    g.fillRect(64, 66, 128, 124)
    g.fillStyle = '#071324'
    g.fillRect(64, 66, 128, 30)
    g.fillStyle = '#fff'
    face('600', 24)
    g.fillText('HIGHVELD', 128, 82)
    g.fillStyle = '#0e1c32'
    face('italic 800', 96)
    g.fillText(build.graphics === 2 ? '07' : '41', 124, 147)
  } else if (build.graphics === 2 && v !== 7) {
    used.door = true
    g.fillStyle = '#10192d'
    face('italic 800', 124)
    g.fillText('07', 128, 132)
  }
  if (v === 0) {
    used.sign = used.rear = used.words = true
    paintSigns(g)
  } else if (marked) {
    used.rear = true
    g.fillStyle = '#0f2344'
    g.fillRect(256, 64, 256, 64)
    g.fillStyle = '#ffde4c'
    face('600', 44)
    g.fillText(v === 6 ? 'KSS METRO' : v === 8 ? 'KSS  08' : 'KSS PATROL', 384, 99)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = fine ? 8 : 4
  return { map, used, g }
}
const cells = { plate: [0, 0, 256, 64], door: [0, 64, 256, 128], sign: [256, 0, 256, 64], rear: [256, 64, 256, 64], slogan: [256, 128, 256, 64], badge: [256, 192, 256, 64] }

// A wheel, its outer face towards +X. kind is 'far' (a drum), 'plain' (a tyre and a pinwheel
// disc) or 'alloy' (a tyre with a shoulder, a rim with a lip and a barrel, and spokes standing
// off a dark well).
const WELL = 0.088 // how far the floor of an alloy's well lies behind its face
const SPOKES = [{ count: 5 }, { count: 10 }, { count: 6 }, { count: 5 }, { count: 11 }, { count: 9 }, { count: 8 }, { count: 12 }]
// casing (the player's alloys only): 1 run-flat, a reinforced sidewall with a ring round it; 2 solid
// rubber, matt, a deeper sidewall on a smaller rim and a blocky tread.
function wheelGeometry(r, width, rims, finish, kind = 'plain', casing = 0) {
  const far = kind === 'far', cast = kind === 'alloy'
  const solid = cast && casing === 2, runflat = cast && casing === 1, q = solid ? 0.9 : 1
  const S = new Soup(),
    n = far ? 8 : cast ? 64 : 24,
    w = width / 2
  S.rims = []
  S.rimVal = 0
  const wf = WHEEL_FINISHES[finish] ?? WHEEL_FINISHES[0]
  const tyre = C(solid ? '#1d1b19' : '#15171c'),
    wall = C(solid ? '#1d1b19' : '#1d2026'),
    tread = C('#0b0c0e'),
    alloy = C(wf.col),
    gap = C('#23272f'),
    barrel = alloy.map((x, i) => (x + gap[i]) / 2),
    well = gap.map((x) => x * 0.45)
  // Lathe rings as [x, radius], and the colour of the band from each ring to the next.
  const rings = far
    ? [[-w, r], [w, r]]
    : cast
      ? [[-w, r * 0.86], [-w + 0.035, r], [w - 0.042, r], [w - 0.02, r * 0.978], [w - 0.006, r * 0.925], [w, r * 0.85], ...(runflat ? [[w, r * 0.79]] : []), [w - 0.005, r * 0.725 * q], [w - 0.001, r * 0.715 * q], [w - 0.004, r * 0.69 * q], [w - 0.02, r * 0.665 * q], [w - WELL, r * 0.63 * q]]
      : [[-w, r * 0.84], [-w + 0.035, r], [w - 0.035, r], [w, r * 0.86], [w, r * 0.66], [w - 0.035, r * 0.6]]
  const colours = runflat ? [tyre, tyre, tyre, tyre, wall, C('#2c3139'), wall, alloy, alloy, alloy, barrel] : cast ? [tyre, tyre, tyre, tyre, wall, wall, alloy, alloy, alloy, barrel] : [tyre, tyre, tyre, wall, alloy, barrel]
  const rimFlags = far ? [0] : cast ? (runflat ? [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1] : [0, 0, 0, 0, 0, 0, 1, 1, 1, 1]) : [0, 0, 0, 0, 1]
  const at = (ring, k) => {
    const a = (k / n) * Math.PI * 2
    return [ring[0], ring[1] * Math.cos(a), ring[1] * Math.sin(a)]
  }
  const last = rings.at(-1)
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2,
      out = [0, Math.cos(a), Math.sin(a)]
    for (let i = 0; i + 1 < rings.length; i++) {
      const dx = rings[i + 1][0] - rings[i][0], dr = rings[i + 1][1] - rings[i][1]
      // Square to the band, away from the rubber: a barrel that runs back into the wheel faces the axle.
      const hint = [-dr, dx * out[1], dx * out[2]]
      S.rimVal = rimFlags[i] ?? 0
      S.quad(at(rings[i], k), at(rings[i + 1], k), at(rings[i + 1], k + 1), at(rings[i], k + 1), solid && i === 1 && k % 2 ? tread : colours[i], hint)
    }
    // The face inside the rim: flat and dim far off, a dark well behind cast spokes, and
    // otherwise a shallow cone in alternate shades, which reads as spokes at a distance.
    const lit = [k % 4 < 2, k % 2 === 0, k % 4 < 3, k % 5 < 2, k % 2 === 0, k % 3 < 2, k % 6 < 5, k % 6 < 5][rims] ?? k % 4 < 2
    const disc = far ? alloy.map((x, i) => (x + gap[i] * 2) / 3) : cast ? well : lit ? alloy : gap
    let edge = last
    if (cast) {
      // The floor of the well is dark out to the brake disc that turns with the wheel.
      edge = [last[0], r * 0.52 * q]
      S.rimVal = 0.25
      S.quad(at(last, k), at(last, k + 1), at(edge, k + 1), at(edge, k), well, [1, 0, 0])
    }
    S.rimVal = far ? 0.4 : cast ? 0.1 : lit ? 0.9 : 0.1
    S.tri(at(edge, k), at(edge, k + 1), [last[0] - (far || cast ? 0 : 0.03), 0, 0], disc, [1, 0, 0])
    if (cast) {
      // The swept face of the brake disc, a step in front of the hub it is bolted to.
      S.rimVal = 0.6
      const face = last[0] + 0.004
      S.quad(at([face, r * 0.5 * q], k), at([face, r * 0.5 * q], k + 1), at([face, r * 0.27 * q], k + 1), at([face, r * 0.27 * q], k), STEEL, [1, 0, 0])
    }
    S.rimVal = 0
    S.tri(at(rings[0], k), at(rings[0], k + 1), [rings[0][0], 0, 0], tyre, [-1, 0, 0])
  }
  if (cast) {
    // Cast spokes: bevelled bars that dish in from the rim to the hub, wider at both ends than in the
    // middle. rims 0 is five split pairs, 1 is ten slim bars, 2 is six that fork in a Y,
    // 3 five broad ones, 4 a crossed mesh, 5 nine swept blades, 6 a pressed steel disc with holes, 7 a covered aero disc.
    const back = w - 0.056, wide = SPOKES[rims] ? rims : 0, side = barrel
    const bar = (a0, a1, r0, r1, w0, w1) => {
      const stops = [0, 0.5, 1].map((f) => {
        const rad = r0 + (r1 - r0) * f, a = a0 + (a1 - a0) * f, c = Math.cos(a), sn = Math.sin(a)
        const reach = clamp01((rad - r * 0.1) / (r * 0.56 * q)), x = w - 0.034 + 0.024 * reach * reach
        const half = (w0 + (w1 - w0) * f) * (f === 0.5 ? 0.86 : 1)
        const p = (xx, tan) => [xx, rad * c - tan * sn, rad * sn + tan * c]
        return [p(back, -half), p(x - 0.007, -half), p(x, -half * 0.68), p(x, half * 0.68), p(x - 0.007, half), p(back, half)]
      })
      const am = (a0 + a1) / 2, across = [0, -Math.sin(am), Math.cos(am)]
      for (let j = 0; j < 2; j++)
        for (let e = 0; e < 5; e++) {
          const way = e - 2, lean = Math.abs(way) === 2 ? 0 : 1
          S.quad(stops[j][e], stops[j][e + 1], stops[j + 1][e + 1], stops[j + 1][e], lean ? alloy : side, [lean, across[1] * Math.sign(way), across[2] * Math.sign(way)])
        }
    }
    S.rimVal = 1
    const { count } = SPOKES[wide], hubR = r * 0.12 * q, rimR = r * 0.665 * q, step = (Math.PI * 2) / count
    for (let k = 0; k < count; k++) {
      const a = k * step
      if (wide === 0) for (const s of [-1, 1]) bar(a + s * 0.2, a + s * 0.17, hubR, rimR, r * 0.055, r * 0.062)
      else if (wide === 1) bar(a, a, hubR, rimR, r * 0.045, r * 0.05)
      else if (wide === 3) bar(a, a, hubR, rimR, r * 0.115, r * 0.085)
      else if (wide === 4) for (const s of [-1, 1]) bar(a, a + s * 0.42, hubR * 1.2, rimR, r * 0.021, r * 0.024)
      else if (wide === 5) bar(a, a + 0.55, hubR, rimR, r * 0.04, r * 0.085)
      else if (wide === 6) {
        // Flat steel to half way out, then a web between each pair of round holes.
        bar(a, a, hubR, r * 0.44 * q, r * 0.1, r * 0.185)
        bar(a, a, r * 0.42 * q, rimR, r * 0.12, r * 0.15)
      } else if (wide === 7) bar(a, a + 0.05, hubR, rimR, r * 0.05, r * 0.145)
      else {
        bar(a, a, hubR, r * 0.4 * q, r * 0.075, r * 0.07)
        for (const s of [-1, 1]) bar(a, a + s * 0.24, r * 0.36 * q, rimR, r * 0.05, r * 0.045)
      }
    }
    // The hub: a flat boss with its wheel bolts, and a cap in the middle.
    const fan = (x, rc, sides, colour, cy = 0, cz = 0, dome = 0) => {
      for (let k = 0; k < sides; k++) {
        const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2
        const e0 = [x, cy + rc * Math.cos(a0), cz + rc * Math.sin(a0)], e1 = [x, cy + rc * Math.cos(a1), cz + rc * Math.sin(a1)]
        S.tri(e0, e1, [x + dome, cy, cz], colour, [1, 0, 0])
        S.quad(e0, e1, [x - 0.014, e1[1], e1[2]], [x - 0.014, e0[1], e0[2]], colour, [0, e0[1] + e1[1] - 2 * cy, e0[2] + e1[2] - 2 * cz])
      }
    }
    fan(w - 0.03, r * 0.215 * q, 20, alloy)
    fan(w - 0.022, r * 0.085 * q, 14, gap, 0, 0, 0.004)
    S.rimVal = 0.6
    for (let k = 0; k < 5; k++) {
      const a = ((k + 0.5) / 5) * Math.PI * 2
      fan(w - 0.024, r * 0.026 * q, 6, STEEL, r * 0.15 * q * Math.cos(a), r * 0.15 * q * Math.sin(a))
    }
  }
  S.rimVal = 0
  return S
}
// A brake caliper over the top of the disc. It steers with the wheel and does not turn with it.
function caliperGeometry(r, width, colour) {
  const S = new Soup(), w = width / 2, x0 = w - WELL + 0.002, x1 = w - 0.06
  const at = (x, rad, a) => [x, rad * Math.cos(a), rad * Math.sin(a)]
  const a = [-0.62, -0.2, 0.2, 0.62], lo = r * 0.3, hi = r * 0.56
  for (let k = 0; k + 1 < a.length; k++)
    S.hexa([at(x0, lo, a[k]), at(x0, hi, a[k]), at(x0, hi, a[k + 1]), at(x0, lo, a[k + 1]), at(x1, lo, a[k]), at(x1, hi, a[k]), at(x1, hi, a[k + 1]), at(x1, lo, a[k + 1])], colour, null, 'a' + (k > 0 ? 'c' : '') + (k + 2 < a.length ? 'e' : ''))
  return S
}

export function buildCar(build = {}, opts = {}) {
  const v = Number.isInteger(build.vehicle) && bodies[build.vehicle] ? build.vehicle : 1
  const spec = bodies[v],
    st = STYLES[spec.style]
  // A car's factory parts fill the slots the build leaves empty.
  if (st.stock) build = { ...build, ...Object.fromEntries(Object.entries(st.stock).filter(([k]) => !(build[k] > 0))) }
  // opts.covert: an undercover KSS car (investigation.js tails). It must pass for ordinary traffic:
  // a dull paint (the hex given, or grey), no livery, wing or glow, smoked glass, a whip aerial, and
  // strobes hidden behind the screen, in the grille and on the parcel shelf that light only with
  // update({ siren: true }).
  // build.official: a ministerial car (bluelights.js): the same hidden strobes and smoked glass, in black,
  // with four antennas on the roof in place of the whip.
  // build.plates === false: somebody has taken the number off, in front and behind (kssjobs.js).
  const official = !!build.official && ![5, 6, 7, 8].includes(v)
  const covert = (official || !!opts.covert) && ![5, 6, 7, 8].includes(v)
  if (covert) build = { ...build, graphics: 0, wing: 0, glow: 0 }
  const detail = opts.detail === 0 || opts.detail === 1 ? opts.detail : 2,
    level = LEVELS[detail],
    full = detail > 0,
    hero = detail === 2
  const marked = [5, 6, 8].includes(v),
    stealth = v === 7,
    rally = v === 4,
    style = spec.style,
    family = st.family ?? style
  // The looks-only garage parts belong to the player's car. Traffic, far-off cars and KSS units
  // keep the standard ones whatever the build says, and so keep their budgets.
  const custom = hero && !marked && !stealth && !covert
  // Road dust (carPaint.js): the player's car comes out of the garage washed, a KSS fleet car is
  // kept fairly clean and everything else wears the Highveld. opts.dirt (0..1) overrides it, and
  // userData.dirt(k) changes it later.
  const dirt = Number.isFinite(opts.dirt) ? opts.dirt : hero ? 0.12 : marked ? 0.3 : 0.55
  const part = (k, n) => (custom && Number.isInteger(build[k]) && build[k] > 0 && build[k] < n ? build[k] : 0)
  const coat = COATS[part('coat', COATS.length)],
    tint0 = TINTS[part('tint', TINTS.length)],
    lift = STANCE[part('stance', STANCE.length)],
    front = part('front', PARTS.front.length),
    roofKit = part('roof', PARTS.roof.length),
    kit = part('kit', PARTS.kit.length),
    pipes = part('exhaust', PARTS.exhaust.length),
    caliper = C(CALIPERS[part('calipers', CALIPERS.length)]),
    glowZone = part('glowZone', 6),
    headlightStyle = HEADLIGHT_STYLES[part('headlight', HEADLIGHT_STYLES.length)],
    armour = part('armour', 3),
    glassKit = part('glass', 3),
    casing = part('casing', 3)
  // Bulletproof glass is thick laminate: greener, harder to see through, in heavier frames.
  // Laminated glass looks like any other.
  const tint = covert ? TINTS[1] : glassKit === 2 ? { ...tint0, glass: mixC(tint0.glass, BULLET, 0.4), screen: mixC(tint0.screen, BULLET, 0.4), opacity: Math.min(1, tint0.opacity + 0.14) } : tint0
  // The garage names some parts after the body (model.js garageNames): a taxi's front 1 is a push
  // bar, a bakkie's kit 1 is rock sliders. Each body gets the part its name says.
  const named = (k, i) => ((garageNames[v] ?? (family === 'bakkie' ? garageNames[3] : null))?.[k] ?? PARTS[k])[i]
  const frontKind = named('front', front), kitKind = named('kit', kit), pipeKind = named('exhaust', pipes), roofKind = named('roof', roofKit)
  // Only the player's car has glass that can be seen through, and so only it has a cabin.
  const seeIn = hero && tint.opacity < 1
  const modern = !!(st.slant ?? (st.blackRoof || st.mesh || family === 'coupe'))
  const h = st.L / 2,
    hw = st.hw,
    r = spec.wheel
  const paint = official ? C(OFFICIAL) : covert ? C(typeof opts.covert === 'string' && /^#[0-9a-f]{6}$/i.test(opts.covert) ? opts.covert : '#7b8087')
    : C(vehiclePaint({ ...build, vehicle: v, paint: build.paint ?? 7, coat: part('coat', COATS.length) }) ?? '#e1e6ec')
  const body = new Soup(),
    glass = full ? new Soup() : body,
    lamps = new Soup(true),
    fx = new Soup()
  const knots = !full ? [[-h, 1], [h, 1]] : level.plan ? eased(st.knots, level.plan) : st.knots
  const taper = (u) => {
    if (u <= knots[0][0]) return knots[0][1]
    for (let i = 1; i < knots.length; i++)
      if (u <= knots[i][0]) {
        const [u0, s0] = knots[i - 1], [u1, s1] = knots[i]
        return s0 + ((s1 - s0) * (u - u0)) / (u1 - u0)
      }
    return knots.at(-1)[1]
  }
  const knotU = full ? knots.slice(1, -1).map((k) => k[0]) : []
  // A full model is curved three ways: the corners sweep back in plan (bow), the bonnet and
  // roof fall away to the sides (crown) and the flanks tuck in towards the sills.
  const sweep = level.sweep
  const across = sweep ? sweep.at.flatMap((t) => [-t * hw, t * hw]).sort((a, b) => a - b) : []
  const crownAt = sweep ? ramp(sweep.at, sweep.crown) : () => 0,
    bowAt = sweep ? ramp(sweep.at, sweep.bow) : () => 0
  const sides = hero ? FLANKS.full : style === 'van' ? FLANKS.plain.filter(([t]) => t !== 0.66) : FLANKS.plain, relief = st.relief ?? 1
  const flank = (y) => {
    if (!full) return 1
    const t = clamp01((st.belt - y) / (st.belt - st.sill))
    let i = 1
    while (i < sides.length - 1 && t > sides[i][0]) i++
    const [t0, f0] = sides[i - 1], [t1, f1] = sides[i]
    return 1 - (1 - f0 - ((f1 - f0) * (t - t0)) / (t1 - t0)) * relief
  }
  const flankY = full ? sides.map(([t]) => st.belt - t * (st.belt - st.sill)) : []
  const warp = full
    ? (p) => {
        const ends = clamp01((Math.abs(p[2]) - (h - 0.55)) / 0.55)
        const lift = clamp01((p[1] - st.sill - 0.15) / (st.belt - 0.1 - st.sill - 0.15))
        return [
          p[0] * taper(p[2]) * flank(p[1]),
          p[1] - level.crown * lift * crownAt(p[0] / hw),
          p[2] - Math.sign(p[2]) * (st.bow ?? BOW[style]) * ends * ends * bowAt(p[0] / hw),
        ]
      }
    : (p) => [p[0] * taper(p[2]), p[1], p[2]]
  // The glass is bowed too, as far as the scuttle under it allows.
  const cabU = st.green.map((p) => p[0]), cabMid = (Math.min(...cabU) + Math.max(...cabU)) / 2, cabHalf = (Math.max(...cabU) - Math.min(...cabU)) / 2
  const hidden = st.top.findIndex((p) => p[2] === 'hid')
  const bowF = full ? Math.max(0, Math.min(0.07, Math.max(...cabU) - st.top[hidden][0] - 0.012)) : 0
  const bowR = full ? Math.max(0, Math.min(0.03, st.top[hidden + 1][0] - Math.min(...cabU) - 0.012)) : 0
  const tumble = (p) => {
    const t = clamp01((p[1] - st.belt) / (st.roof - st.belt))
    const q = warp(p), c = (p[2] - cabMid) / cabHalf
    return [q[0] * (1 - st.tumble * t), q[1], q[2] - Math.sign(c) * (c > 0 ? bowF : bowR) * c * c * crownAt(p[0] / hw)]
  }
  const shell = lower(st, r, level.arch)
  const profile = full
    ? fillet(shell, (b, tin, tout) => (UNDER.has(tin) || UNDER.has(tout) ? 0.07 : 0.17), PANELS, level.under ? UNDER : NONE, level.arcs)
    : shell
  const nose = (y) => reach(profile, y, 1),
    tail = (y) => reach(profile, y, -1)
  const twin = build.graphics === 3 && !marked && full
  const striped = (x) => twin && Math.abs(x) > 0.1 && Math.abs(x) < 0.27
  // Carbon aero: the middle of the bonnet, roof and boot in bare weave, coloured on the panels themselves.
  const carbon = (x) => full && !marked && !stealth && build.graphics === 6 && Math.abs(x) < hw * 0.6
  const stripes = twin ? [-0.27, -0.1, 0.1, 0.27] : null
  // Only the panels that carry the stripes are cut along them.
  const striping = stripes ? [...new Set([...across, ...stripes])].sort((a, b) => a - b) : across
  // The top of the doors, between the flank and the cabin, is metal too; only what the cabin covers is left out.
  const ledge = full && st.ghw - 0.05 < hw - 0.04 ? st.ghw - 0.05 : 0
  const cutsFor = (tag) => (tag === 'hid' ? (ledge ? [-ledge, ledge] : null) : tag === 'arch' ? null : tag === 'hood' || tag === 'deck' || tag === 'roof' ? striping : across)
  function box(S, col, x0, x1, y0, y1, u0, u1, o = {}) {
    const w = o.warp === null ? (p) => p : (o.warp ?? warp)
    const us = o.follow ? [u0, ...knotU.filter((k) => k > u0 && k < u1), u1] : [u0, u1]
    // A wide part is cut where the panel under it is, and so bends with it.
    let xs = [x0, x1]
    if (across.length && o.warp !== null) {
      const lo = Math.min(x0, x1), hi = Math.max(x0, x1)
      xs = [lo, ...across.filter((x) => x > lo + 1e-3 && x < hi - 1e-3), hi]
    }
    for (let j = 0; j + 1 < xs.length; j++)
      for (let i = 0; i + 1 < us.length; i++) {
        const a = us[i], b = us[i + 1], xa = xs[j], xb = xs[j + 1]
        const ya = (y, u) => (typeof y === 'function' ? y(u) : y)
        S.hexa(
          [
            [xa, ya(y0, a), a], [xa, ya(y1, a), a], [xa, ya(y1, b), b], [xa, ya(y0, b), b],
            [xb, ya(y0, a), a], [xb, ya(y1, a), a], [xb, ya(y1, b), b], [xb, ya(y0, b), b],
          ].map((p) => (o.shape ? w(o.shape(p)) : w(p))),
          col,
          o.tag,
          (o.skip ?? '') + (j > 0 ? 'a' : '') + (j + 2 < xs.length ? 'b' : ''),
        )
      }
  }
  // A slab lying on the cabin: along the segment of its profile that starts at point i, from
  // t0 to t1 of its length and from x0 to x1 across, standing proud of the surface.
  const onCabin = (S, col, i, t0, t1, x0, x1, proud, tag) => {
    const a = st.green[i], b = st.green[(i + 1) % st.green.length]
    const du = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(du, dy)
    const at = (x, t, lift) => tumble([x, a[1] + dy * t - (du / len) * lift, a[0] + du * t + (dy / len) * lift])
    const xs = [x0, ...across.filter((x) => x > x0 + 1e-3 && x < x1 - 1e-3), x1]
    for (let j = 0; j + 1 < xs.length; j++) {
      const xa = xs[j], xb = xs[j + 1]
      S.hexa(
        [at(xa, t0, -0.01), at(xa, t0, proud), at(xa, t1, proud), at(xa, t1, -0.01), at(xb, t0, -0.01), at(xb, t0, proud), at(xb, t1, proud), at(xb, t1, -0.01)],
        col,
        tag,
        'f' + (j > 0 ? 'a' : '') + (j + 2 < xs.length ? 'b' : ''),
      )
    }
  }
  const cabinPoint = (tag, last = false) => (last ? st.green.findLastIndex((p) => p[2] === tag) : st.green.findIndex((p) => p[2] === tag))
  // Cladding that follows the tapered flank on both sides.
  const strip = (col, u0, u1, y0, y1, out = 0.012, S = body) => {
    const ys = typeof y0 === 'number' && typeof y1 === 'number' ? [y0, ...flankY.filter((y) => y > y0 + 0.004 && y < y1 - 0.004).sort((a, b) => a - b), y1] : [y0, y1]
    for (const s of [-1, 1])
      for (let i = 0; i + 1 < ys.length; i++) box(S, col, s * (hw - 0.04), s * (hw + out), ys[i], ys[i + 1], u0, u1, { follow: true, skip: (s > 0 ? 'a' : 'b') + (i > 0 ? 'f' : '') + (i + 2 < ys.length ? 'd' : '') })
  }

  // Lower shell.
  const LIP = 0.012
  // How wide the shoulder may be along one stretch of the top line and still clear the wheel arches.
  const room = (a, b) => {
    let least = Infinity
    for (const cu of [st.ra, st.fa])
      for (let k = 0; k <= 8; k++) {
        const u = a[0] + ((b[0] - a[0]) * k) / 8, d = u - cu
        if (Math.abs(d) < st.arch) least = Math.min(least, a[1] + ((b[1] - a[1]) * k) / 8 - r - Math.sqrt(st.arch * st.arch - d * d))
      }
    return Math.max(0.02, least - LIP - 0.018)
  }
  prism(profile, hw, {
    bevel: full ? 0.035 : 0,
    lip: full ? LIP : 0,
    room: full ? room : null,
    round: full ? { ...level.shoulder, tags: PANELS } : null,
    warp,
    knots: knotU,
    cuts: cutsFor,
    ycuts: full ? [st.sill + 0.09, ...flankY.slice(0, -1)] : null,
    wall: (tag, u, y, x, chamfer) => {
      if (tag === 'hid') return ledge && (chamfer || Math.abs(x) > ledge) ? [body, paint] : null
      if (tag === 'arch' && chamfer && full) return [body, y < st.sill + 0.09 ? TRIM : paint]
      if (tag === 'under' || tag === 'arch') return [body, DARK]
      if (tag === 'bed') return chamfer ? [body, paint] : [body, LINER]
      if (!chamfer && striped(x) && (tag === 'hood' || tag === 'deck')) return [body, TRIM]
      if (!chamfer && carbon(x) && (tag === 'hood' || tag === 'deck')) return [body, CARBON]
      return [body, paint]
    },
    cap: (u, y) => [body, full && y < st.sill + 0.09 ? TRIM : paint],
  })
  // Floor and wheel wells.
  const inner = st.track / 2 - st.tyre / 2 - 0.03
  box(body, DARK, -inner, inner, st.sill - 0.04, st.sill + 0.16, -h + 0.14, h - 0.14, { warp: null })
  for (const cu of [st.ra, st.fa]) {
    box(body, DARK, -inner, inner, st.sill, r + st.arch * 0.97, cu - st.arch * 0.55, cu + st.arch * 0.55, { warp: null })
    box(body, DARK, -inner, inner, st.sill, r + st.arch * 0.55, cu - st.arch, cu + st.arch, { warp: null })
  }

  // Cabin.
  const green = full ? fillet(st.green, (b, tin) => (tin === 'screen' ? 0.24 : 0.17), GLAZED, NONE, level.arcs) : st.green
  const pillar = (u) => st.pillars.some(([a, b]) => u > a && u < b)
  // Behind this the cabin's foot runs into the rear deck: bodywork, not window.
  const foot = reach(st.green, st.belt + 0.03, -1) + 0.16
  const broad = (u) => st.pillars.some(([a, b]) => b - a > 0.2 && u > a && u < b)
  prism(green, st.ghw, {
    bevel: full ? 0.045 : 0,
    round: full ? { ...level.glazed, tags: GLAZED } : null,
    cuts: cutsFor,
    warp: tumble,
    knots: knotU,
    frame: full ? st.frame * (glassKit === 2 ? 1.8 : 1) : 0,
    ucuts: full ? [...st.pillars.flat(), foot] : null,
    ycuts: full ? [st.belt + 0.012, ...(st.glassTop ? [st.glassTop] : [])] : null,
    wall: (tag, u, y, x, chamfer) => {
      if (tag === 'hid') return null
      if (chamfer) return [body, paint]
      if (tag === 'roof') return [body, striped(x) ? TRIM : carbon(x) ? CARBON : st.blackRoof ? GLOSS_BLACK : paint]
      return [glass, tint.screen]
    },
    cap: (u, y, s, frame) => {
      // Thin pillars and the frames round the glass are gloss black, as they are on a real car; a broad
      // rear pillar and the panel above a van's windows are bodywork.
      if ((full && (broad(u) || u < foot || y < st.belt + 0.012)) || (st.glassTop && y > st.glassTop)) return [body, paint]
      if (frame || (full && pillar(u))) return [body, full ? GLOSS_BLACK : paint]
      return [glass, tint.glass]
    },
  })
  let cabin = null // where people sit in it: the top of the cushions, the front seats, and the benches from the front to the back
  if (seeIn) {
    // What shows through the glass: a dark tub from sill to window line, seats, a dashboard and
    // a steering wheel on the right. Nothing here is seen except through a window.
    const rearU = st.green[0][0] + 0.03, screenU = st.green[1][0], dashTop = st.green[1][1] - 0.02
    const floor = st.belt - 0.5, wide = st.ghw - 0.03, backTop = Math.min(st.belt + 0.26, st.roof - 0.28)
    const inside = (col, x0, x1, y0, y1, u0, u1, skip = '', shape) => box(body, col, x0, x1, y0, y1, u0, u1, { warp: null, skip, shape })
    // The tub is seen from inside, so its five faces look inwards.
    const P = (x, y, u) => [x * taper(u) * 0.985, y, u], y1 = st.belt + 0.01, u1 = screenU - 0.02, fitted = (p) => P(...p)
    body.quad(P(-wide, floor, rearU), P(wide, floor, rearU), P(wide, floor, u1), P(-wide, floor, u1), DARK, [0, 1, 0])
    for (const s of [-1, 1]) body.quad(P(s * wide, floor, rearU), P(s * wide, floor, u1), P(s * wide, y1, u1), P(s * wide, y1, rearU), DARK, [-s, 0, 0])
    body.quad(P(-wide, floor, rearU), P(wide, floor, rearU), P(wide, y1, rearU), P(-wide, y1, rearU), DARK, [0, 0, 1])
    body.quad(P(-wide, floor, u1), P(wide, floor, u1), P(wide, y1, u1), P(-wide, y1, u1), DARK, [0, 0, -1])
    const seatX = wide * 0.5, seatW = Math.min(0.46, wide * 0.8)
    const seat = (x, u, w, head) => {
      inside(SEAT, x - w / 2, x + w / 2, floor, floor + 0.3, u - 0.02, u + 0.44, 'c')
      // The back leans and narrows to the shoulders; bolsters stand forward of it at the sides.
      const mid = floor + 0.26 + (backTop - floor - 0.26) * 0.6, lean = (y) => -0.16 * (y - floor - 0.26)
      const form = (narrow) => (p) => [x + (p[0] - x) * (p[1] > mid + 0.01 ? narrow : 1), p[1], p[2] + lean(p[1])]
      inside(SEAT, x - w / 2, x + w / 2, floor + 0.26, mid, u - 0.12, u + 0.02, 'cd', form(1))
      inside(SEAT, x - w / 2, x + w / 2, mid, backTop, u - 0.12, u + 0.01, 'c', form(head ? 0.66 : 0.97))
      if (head) {
        for (const s of [-1, 1]) inside(LINER, x + s * (w / 2 - 0.07), x + s * w / 2, floor + 0.26, mid, u, u + 0.07, 'c', form(1))
        inside(TRIM, x - 0.05, x + 0.05, backTop - 0.01, backTop + 0.05, u - 0.07, u - 0.05, 'cd', form(1))
        inside(SEAT, x - 0.12, x + 0.12, backTop + 0.035, backTop + 0.16, u - 0.1, u - 0.01, '', (p) => form(1)(p[1] > backTop + 0.1 ? [x + (p[0] - x) * 0.72, p[1], p[2]] : p))
      }
    }
    const frontU = screenU - 1.02
    for (const s of [-1, 1]) seat(s * seatX, frontU, seatW, true)
    // Benches behind, as many rows as the cabin holds: none in a bakkie, three in a taxi.
    cabin = { y: floor + 0.3, front: frontU, benches: [] }
    for (let u = frontU - 0.88; u - 0.12 > rearU + 0.25 && backTop < st.roof - 0.2; u -= 0.88) {
      seat(0, u, wide * 1.84, false)
      cabin.benches.push(u)
    }
    inside(TRIM, -wide, wide, floor + 0.22, dashTop, screenU - 0.42, screenU - 0.03, 'cd', fitted)
    inside(DARK, -wide, wide, dashTop - 0.004, dashTop, screenU - 0.46, screenU - 0.03, 'c', fitted)
    // South Africa drives on the left: the wheel is on the right.
    const hubAt = [seatX, dashTop + 0.02, screenU - 0.5], tilt = 0.42, sides = 18
    const ringAt = (rad, a) => [hubAt[0] + rad * Math.cos(a), hubAt[1] + rad * Math.sin(a) * Math.cos(tilt), hubAt[2] + rad * Math.sin(a) * Math.sin(tilt)]
    for (let k = 0; k < sides; k++) {
      const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2
      for (const way of [1, -1])
        body.quad(ringAt(0.148, a0), ringAt(0.178, a0), ringAt(0.178, a1), ringAt(0.148, a1), DARK, [0, way * Math.sin(tilt), -way * Math.cos(tilt)])
    }
    inside(DARK, seatX - 0.03, seatX + 0.03, dashTop - 0.06, dashTop + 0.04, screenU - 0.5, screenU - 0.4, 'e')
    {
      // A binnacle in front of the driver with two lit dials, a console with a screen (or a radio in an
      // older car) and a gear lever, a card on each door and a mirror at the head of the screen.
      const seatU = frontU + 0.4, faceU = screenU - 0.47, LCD = C(modern ? '#2f7fb0' : '#b0762a')
      inside(TRIM, seatX - 0.19, seatX + 0.19, dashTop - 0.03, dashTop + 0.05, screenU - 0.46, screenU - 0.25, 'df', (p) => (p[1] > dashTop && p[2] > screenU - 0.3 ? [p[0], p[1] - 0.04, p[2]] : p))
      for (const s of [-1, 1]) inside(LCD, seatX + s * 0.085 - 0.05, seatX + s * 0.085 + 0.05, dashTop - 0.02, dashTop + 0.035, faceU + 0.004, faceU + 0.012, 'abdef')
      inside(LINER, -0.11, 0.11, floor, floor + 0.27, frontU - 0.05, screenU - 0.42, 'df')
      inside(LCD, -0.1, 0.1, dashTop - (modern ? 0.06 : 0.14), dashTop + (modern ? 0.055 : -0.07), faceU - 0.012, faceU, 'abdef')
      inside(TRIM, -0.012, 0.012, floor + 0.27, floor + 0.38, seatU, seatU + 0.024, 'f')
      inside(CHROME, -0.024, 0.024, floor + 0.37, floor + 0.41, seatU - 0.012, seatU + 0.036)
      for (const s of [-1, 1]) {
        box(body, SEAT, s * (wide - 0.05), s * (wide - 0.012), floor + 0.1, st.belt - 0.02, frontU - 0.1, screenU - 0.44, { warp: null, skip: s > 0 ? 'b' : 'a', shape: fitted })
        box(body, TRIM, s * (wide - 0.11), s * (wide - 0.05), st.belt - 0.2, st.belt - 0.165, frontU, frontU + 0.42, { warp: null, shape: fitted })
      }
      const [ru, ry] = st.green[2]
      inside(TRIM, -0.11, 0.11, ry - 0.13, ry - 0.075, ru - 0.02, ru + 0.012)
      inside(MIRROR, -0.1, 0.1, ry - 0.125, ry - 0.08, ru - 0.024, ru - 0.02, 'abdef')
    }
    if (st.cage) {
      // A club car's roll cage, painted yellow: a hoop behind the front seats with a harness bar
      // across it, rails along the roof and down the screen pillars, and door bars. Every bar keeps
      // clear of the glass, which leans in as it rises and slopes at the screen.
      const CAGE = C('#e2b81c'), t = 0.02, hoopU = frontU - 0.18, ceil = st.roof - 0.085
      const xIn = st.ghw * (1 - st.tumble) - 0.07
      const [[su, sy], [ru, ry]] = [st.green[1], st.green[2]], roofU = ru - 0.02
      const pillarY = (u) => sy + ((ry - sy) * (su - u)) / (su - ru) - 0.075
      for (const s of [-1, 1]) {
        const x = s * xIn
        inside(CAGE, x - t, x + t, floor, ceil, hoopU - t, hoopU + t)
        inside(CAGE, x - t, x + t, ceil - t, ceil + t, hoopU, roofU)
        box(body, CAGE, x - t, x + t, (u) => Math.min(ceil, pillarY(u)) - t, (u) => Math.min(ceil, pillarY(u)) + t, roofU, su - 0.28, { warp: null })
        inside(CAGE, x - t, x + t, st.belt - 0.14, st.belt - 0.1, hoopU, su - 0.3)
      }
      inside(CAGE, -xIn, xIn, ceil - t, ceil + t, hoopU - t, hoopU + t)
      inside(CAGE, -xIn, xIn, backTop - t, backTop + t, hoopU - t, hoopU + t)
    }
  }

  if (style === 'van' && full) {
    // Tailgate skin below the rear window, and the header above it.
    box(body, paint, -hw + 0.03, hw - 0.03, 1.07, 1.34, -2.612, -2.5)
    box(body, paint, -hw + 0.06, hw - 0.06, 1.86, 1.97, -2.6, -2.5)
  }
  if (family === 'bakkie') {
    // The bed: from the tailgate to the back of the cab (bf), its rails at bedY. A double cab's
    // bed is shorter; every fitting below keeps its place from the cab.
    const bf = st.bed ?? -0.6, [by0, by1] = st.bedY ?? [0.9, 1.12], du = bf + 0.6
    for (const s of [-1, 1]) box(body, paint, s * (hw - 0.075), s * (hw + 0.003), by0, by1, -h + 0.05, bf, { follow: true })
    box(body, paint, -hw + 0.05, hw - 0.05, by0, by1, bf - 0.08, bf)
    // The bakkie's garage choices are an open bed, a tonneau and a sports bar.
    if (full && build.wing === 1 && !marked) {
      box(body, TRIM, -hw + 0.046, hw - 0.046, by1 - 0.015, by1 + 0.02, -h + 0.06, bf - 0.07, { follow: true })
      for (const t of [0.245, 0.495, 0.745])
        box(body, LINER, -hw + 0.06, hw - 0.06, by1 + 0.018, by1 + 0.026, -h + 0.06 + (bf - 0.07 + h - 0.06) * t, -h + 0.06 + (bf - 0.07 + h - 0.06) * t + 0.022)
    }
    if (full && build.wing === 3 && !marked) {
      // A canopy over the bed, level with the cab, with a window in each side and a lifting back.
      const top = st.roof - 0.05, back = -h + 0.07, inW = hw - 0.05, lean = (p) => (p[1] > by1 + 0.05 ? [p[0] * 0.87, p[1], p[2] < -h + 0.5 ? p[2] + 0.12 : p[2]] : p)
      box(body, paint, -inW, inW, by1 - 0.015, top, back, bf - 0.06, { shape: lean })
      const tilt = (y) => 1 - 0.13 * ((y - by1) / (top - by1))
      for (const s of [-1, 1]) {
        const y0 = by1 + 0.12, y1 = top - 0.12
        box(body, SCREEN, s * (inW - 0.03), s * (inW + 0.004), y0, y1, back + 0.3, bf - 0.2, { shape: (p) => [p[0] * tilt(p[1]), p[1], p[2]] })
      }
      box(body, SCREEN, -inW * 0.74, inW * 0.74, by1 + 0.1, top - 0.1, back + 0.1, back - 0.006, { shape: (p) => [p[0], p[1], p[2] + 0.12 * ((p[1] - by1) / (top - by1))] })
      box(body, GLOSS_BLACK, -0.08, 0.08, by1 + 0.03, by1 + 0.055, back + 0.03, back - 0.016)
    }
    if (full && build.wing === 4 && !marked) {
      // Two steel hoops over the bed for ladders and long loads, braced along the rails.
      const top = st.roof - 0.02
      for (const u of [bf - 0.16, -h + 0.22]) {
        for (const s of [-1, 1]) box(body, BAR, s * (hw - 0.1), s * (hw - 0.05), by1 - 0.02, top, u - 0.025, u + 0.025)
        box(body, BAR, -hw + 0.05, hw - 0.05, top - 0.04, top + 0.01, u - 0.025, u + 0.025)
      }
      for (const s of [-1, 1]) box(body, BAR, s * (hw - 0.1), s * (hw - 0.05), (by1 + top) / 2, (by1 + top) / 2 + 0.04, -h + 0.22, bf - 0.16)
    }
    if (full && (build.wing === 2 || marked)) {
      const bar = C('#1c2431'), top = st.roof - 0.04
      for (const s of [-1, 1]) {
        box(body, bar, s * (hw - 0.17), s * (hw - 0.1), by1 - 0.02, top, du - 0.92, du - 0.84)
        box(body, bar, s * (hw - 0.17), s * (hw - 0.1), (u) => by1 - 0.02 + ((u - du + 1.7) / 0.8) * (top - by1 - 0.05), (u) => by1 + 0.05 + ((u - du + 1.7) / 0.8) * (top - by1 - 0.05), du - 1.7, du - 0.9)
      }
      box(body, bar, -hw + 0.1, hw - 0.1, top - 0.04, top + 0.03, du - 0.93, du - 0.83)
      box(body, CHROME, -hw + 0.2, hw - 0.2, top - 0.015, top + 0.005, du - 0.94, du - 0.92)
    }
  }

  // Lamps. Each lens stands a little proud of the panel behind it.
  // A short round pod along the length (u) from u0 to u1: a reflector bowl or a projector lens.
  // lean: how far it lies back with the panel it sits on, as length per height.
  const pod = (S, col, x, y, rad, u0, u1, tag, sides = 16, lean = 0) => {
    const dir = Math.sign(u1 - u0) || 1
    const at = (k, u) => warp([x + rad * Math.cos((2 * Math.PI * k) / sides), y + rad * Math.sin((2 * Math.PI * k) / sides), u + lean * rad * Math.sin((2 * Math.PI * k) / sides)])
    const mid = warp([x, y, u1])
    for (let k = 0; k < sides; k++) {
      const c = Math.cos((2 * Math.PI * (k + 0.5)) / sides), sn = Math.sin((2 * Math.PI * (k + 0.5)) / sides)
      S.quad(at(k, u0), at(k + 1, u0), at(k + 1, u1), at(k, u1), col, [c, sn, 0], tag)
      S.tri(at(k, u1), at(k + 1, u1), mid, col, [0, 0, dir], tag)
    }
  }
  // Modern lamps are cut on a slant, rising towards the wing; older ones are square to the car.
  const slanted = ([y0, y1, x0, x1], dir) => {
    const k = full && modern ? (dir > 0 ? 0.42 : 0.24) * (y1 - y0) : 0
    return (p) => [p[0], p[1] + k * ((Math.abs(p[0]) - x0) / (x1 - x0) - 0.6), p[2]]
  }
  const HOUSING = C(modern ? '#1d2229' : '#7a838e'), REFLECTOR = C('#e4e9ee'), TAIL_HOUSING = C('#3d0810'), REVERSE = C('#b4b9c0')
  const look = LOOKS[style], has = (k) => !!look.more?.includes(k), TAIL = TAILS[look.tail]
  const lens = (tag, off, [y0, y1, x0, x1], dir, S = lamps) => {
    const shape = slanted([y0, y1, x0, x1], dir)
    const surface = dir > 0 ? Math.max(nose(y0), nose(y1)) : Math.min(tail(y0), tail(y1))
    for (const s of [-1, 1]) {
      if (!full || S !== lamps) {
        box(S, off, s * x0, s * x1, y0, y1, surface - dir * 0.08, surface + dir * 0.014, { tag, shape, skip: full ? '' : 'abcdf' })
        continue
      }
      // The lamp as it is built: a dark housing set into the panel, and in it, for a headlamp,
      // chrome reflector bowls each holding a projector lens (what lights up); for a tail lamp,
      // two light bars (what lights up) beside a reverse lamp.
      const face = surface + dir * 0.004, w = x1 - x0, hgt = y1 - y0
      // A headlamp's housing is bright plated plastic behind clear glass; a tail lamp's is dark red.
      lamps.metal = tag === 'head' ? 0.55 : 0.2
      box(lamps, tag === 'head' ? HOUSING : TAIL_HOUSING, s * x0, s * x1, y0, y1, surface - dir * 0.08, face, { shape })
      lamps.metal = 0
      if (hero) box(body, TRIM, s * (x0 - 0.012), s * (x1 + 0.012), y0 - 0.012, y1 + 0.012, surface - dir * 0.06, surface + dir * 0.002, { shape, skip: 'cdf' })
      const bit = (x0f, x1f, y0f, y1f, proud, lit = true, colour = off, lampTag = tag) => {
        lamps.metal = lit === false ? 1 : 0
        box(lamps, lit === false ? REFLECTOR : lit === 'dark' ? HOUSING : colour, s * (x0 + w * x0f), s * (x0 + w * x1f), y0 + hgt * y0f, y0 + hgt * y1f, face - dir * 0.004, face + dir * proud, { tag: lit === true ? lampTag : null, shape, skip: hero ? 'c' : 'abcdf' })
        lamps.metal = 0
      }
      const orb = (xf, yf, rad, proud, lit = true) => {
        const cx = x0 + w * xf, round = Math.min(hgt * rad, w * 0.24)
        lamps.metal = lit === false ? 1 : 0
        pod(lamps, lit === false ? REFLECTOR : lit === 'dark' ? HOUSING : off, s * cx, shape([cx, y0 + hgt * yf, 0])[1], round, face - dir * 0.002, face + dir * proud, lit === true ? tag : null, hero ? 16 : 6)
        lamps.metal = 0
      }
      if (tag === 'head') HEADS[look.head](bit, orb, hero)
      else {
        const { red = [], orbs = [], ind, rev, frame } = TAIL
        for (const q of red) bit(...q, 0.01)
        for (const [xf, yf, rad] of orbs) {
          orb(xf, yf, rad, 0.007)
          // A dark ring and a bright middle: two lamps deep.
          if (hero) { orb(xf, yf, rad * 0.62, 0.009, 'dark'); orb(xf, yf, rad * 0.46, 0.012) }
        }
        bit(...ind, 0.009, true, C('#8a5a1c'), s < 0 ? 'indL' : 'indR')
        if (hero) bit(...rev, 0.008, true, REVERSE, null)
        if (hero && red.length === 1) for (const x of [0.36, 0.64]) bit(red[0][0] + (red[0][1] - red[0][0]) * x, red[0][0] + (red[0][1] - red[0][0]) * x + 0.012, red[0][2], red[0][3], 0.012, 'dark')
        if (hero && frame) for (const [a, b] of [[y1, y1 + 0.012], [y0 - 0.012, y0]]) box(body, CHROME, s * (x0 - 0.01), s * (x1 + 0.01), a, b, surface + 0.03, surface - 0.012, { shape, skip: 'c' })
      }
    }
  }
  const HEAD_OFF = C(headlightStyle.off), HEAD_ON = C(headlightStyle.on), TAIL_OFF = C('#7a0b1a'), TAIL_ON = C('#e8182e'), TAIL_BRAKE = C('#ff5340')
  const IND_OFF = C('#8a5a1c'), IND_ON = C('#ffb02e')
  lens('head', HEAD_OFF, st.head, 1)
  lens('tail', TAIL_OFF, st.tail, -1)
  if (full) {
    // Indicators: an amber lamp at the outer end of each headlamp and under each tail lamp.
    const [h0, h1, hx0, hx1] = st.head
    for (const s of [-1, 1]) {
      const tag = s < 0 ? 'indL' : 'indR', yf = h0 + (h1 - h0) * 0.45, xf = Math.min(hx1 + 0.065, hw - 0.04)
      // Modern lamps hold the indicator as a line along their foot. At the back it is part of the lamp (TAILS).
      const front = Math.max(nose(h0), nose(h1)) + 0.009
      if (modern) box(lamps, IND_OFF, s * (hx0 + 0.012), s * (hx1 - 0.012), h0 + 0.004, h0 + 0.004 + (h1 - h0) * 0.13, front - 0.02, front, { tag, shape: slanted(st.head, 1), skip: 'abcdf' })
      else box(lamps, IND_OFF, s * (hx1 + 0.008), s * xf, h0, yf, nose(yf) - 0.06, nose(yf) + 0.004, { tag, skip: 'abcdf' })
    }
  }
  if (hero) {
    // Repeaters on the wings, reflectors at the back.
    const AMBER = C('#ff9a26')
    for (const s of [-1, 1]) {
      box(lamps, AMBER, s * (hw - 0.03), s * (hw + 0.002), st.belt - 0.2, st.belt - 0.186, st.fa + st.arch + 0.06, st.fa + st.arch + 0.13, { skip: s > 0 ? 'a' : 'b', tag: s < 0 ? 'indL' : 'indR' })
      const yr = st.sill + 0.17
      box(lamps, C('#70101a'), s * (hw * 0.56), s * (hw * 0.74), yr - 0.02, yr + 0.02, tail(yr) + 0.03, tail(yr) - 0.012, { skip: 'c' })
    }
    // A brake lamp at the head of the rear window.
    onCabin(lamps, TAIL_OFF, cabinPoint('rear'), 0.05, 0.11, -0.17, 0.17, 0.012, 'tail')
  }
  if ((family === 'coupe' || st.lampBar) && full) {
    const y = st.tail[0] + (st.tail[1] - st.tail[0]) * (TAIL.bar ?? 0.5)
    box(lamps, TAIL_OFF, -st.tail[2], st.tail[2], y - 0.018, y + 0.018, tail(y) + 0.05, tail(y) - 0.014, { tag: 'tail' })
  }
  let plateU = []
  if (full) {
    const plate = (y, dir) => {
      // Bumper blocks stand proud of the profile, so the plates must clear them.
      const u = dir > 0 ? nose(y) + (st.bumper ? 0.03 : 0) : tail(y) - (family === 'bakkie' || (st.bumper && y - 0.055 < st.bumper[0] + 0.14) ? 0.04 : 0)
      box(body, WHITE, -0.25, 0.25, y - 0.055, y + 0.055, u - dir * 0.05, u + dir * 0.012)
      return u + dir * 0.02
    }
    const g = st.grille
    const uGr = Math.max(nose(g[0]), nose(g[1])) + 0.008, gh = g[1] - g[0], taperG = look.taper ?? 0
    // Everything in the grille shares its outline: wider at the head or at the foot by look.taper.
    const cut = (p) => [p[0] * (1 + taperG * ((p[1] - g[0]) / gh - 0.5)), p[1], p[2]]
    const inGrille = (col, x0, x1, y0, y1, proud, S = body, tag = null) => box(S, col, x0, x1, y0, y1, uGr - 0.02, uGr + proud, { shape: cut, tag, skip: hero ? 'c' : 'abcdf' })
    const electric = look.grille === 'blank'
    box(body, electric ? mixC(paint, TRIM, 0.55) : DARK, -g[2], g[2], g[0], g[1], uGr - 0.09, uGr, { shape: cut })
    if (hero) {
      const FRAME = look.trim === 'chrome' ? CHROME : look.trim === 'gloss' ? GLOSS_BLACK : paint, GRID = C('#2a3038')
      const row = (n, col, thick, proud) => { for (let k = 1; k <= n; k++) inGrille(col, -g[2] + 0.012, g[2] - 0.012, g[0] + (gh * k) / (n + 1) - thick / 2, g[0] + (gh * k) / (n + 1) + thick / 2, proud) }
      if (look.grille === 'slats') row(Math.max(3, Math.round(gh / 0.028)), GRID, 0.009, 0.008)
      else if (look.grille === 'egg') {
        row(3, GRID, 0.007, 0.008)
        for (let k = 1; k < 16; k++) { const x = -g[2] + (2 * g[2] * k) / 16; inGrille(GRID, x - 0.0035, x + 0.0035, g[0] + 0.006, g[1] - 0.006, 0.006) }
      } else if (look.grille === 'honey' || look.grille === 'split') {
        // Rows of cells, every second row set half a cell over.
        const rows = Math.max(2, Math.round(gh / 0.042)), cells = Math.round(g[2] / 0.05), wide = (2 * g[2]) / cells
        row(rows - 1, GRID, 0.006, 0.008)
        for (let j = 0; j < rows; j++)
          for (let k = 1; k < cells + (j % 2); k++) {
            const x = -g[2] + wide * (k - (j % 2) / 2)
            inGrille(GRID, x - 0.003, x + 0.003, g[0] + (gh * j) / rows, g[0] + (gh * (j + 1)) / rows, 0.008)
          }
        if (look.grille === 'split') {
          inGrille(paint, -0.05, 0.05, g[0], g[1], 0.014)
          for (const s of [-1, 1]) inGrille(FRAME, s * 0.05, s * 0.062, g[0], g[1], 0.018)
        }
      } else if (look.grille === 'bars') row(gh > 0.15 ? 3 : 2, look.trim === 'chrome' ? CHROME : GLOSS_BLACK, 0.022, 0.016)
      else if (electric) {
        row(2, TRIM, 0.004, 0.003)
        // A thread of light joins the two headlamps across the closed nose.
        const y = st.head[1] - 0.012
        box(lamps, HEAD_OFF, -st.head[2], st.head[2], y - 0.005, y + 0.005, nose(y) - 0.02, nose(y) + 0.008, { tag: 'head', skip: 'c' })
      }
      if (!st.chromeGrille && !electric) {
        const e = 0.012
        inGrille(FRAME, -g[2] - e, g[2] + e, g[1], g[1] + e, 0.014)
        inGrille(FRAME, -g[2] - e, g[2] + e, g[0] - e, g[0], 0.014)
        for (const s of [-1, 1]) inGrille(FRAME, s * g[2], s * (g[2] + e), g[0], g[1], 0.014)
      }
      if (!marked && !stealth) {
        // The maker's roundel (nobody real's): on the nose, or in a tall grille, and again on the tail.
        const tall = gh > 0.11 && !electric && look.grille !== 'split' && Math.abs(g[1] - gh * 0.42 - st.plateF) > 0.11, yb = tall ? g[1] - gh * 0.42 : g[1] + 0.05
        const ub = tall ? uGr + 0.014 : nose(yb), yt = Math.min(st.tail[0] + 0.02, st.plateR + 0.17), ut = tail(yt)
        for (const [y, u, dir] of [[yb, ub, 1], [yt, ut, -1]]) {
          if (dir < 0 && (style === 'van' || st.lampBar || family === 'coupe')) continue
          const lean = dir > 0 ? (tall ? 0 : (nose(y + 0.03) - nose(y - 0.03)) / 0.06) : (tail(y + 0.03) - tail(y - 0.03)) / 0.06
          pod(body, CHROME, 0, y, 0.043, u - dir * 0.03, u + dir * 0.008, null, 20, lean)
          pod(body, C(look.badge), 0, y, 0.035, u, u + dir * 0.0105, null, 18, lean)
          // Two strokes that meet at the foot.
          for (const s of [-1, 1]) box(body, CHROME, 0, s * 0.02, y - 0.02, y - 0.011, u, u + dir * 0.0135, { skip: 'c', shape: (p) => { const up = p[1] + Math.abs(p[0]) * 1.5; return [p[0], up, p[2] + lean * (up - y)] } })
        }
      }
    } else if (!st.chromeGrille && !electric && !marked) inGrille(look.trim === 'chrome' ? CHROME : C('#2a3038'), -g[2] + 0.02, g[2] - 0.02, (g[0] + g[1]) / 2 - 0.007, (g[0] + g[1]) / 2 + 0.007, 0.012)
    if (hero && look.ducts && frontKind !== 'Brake ducts') {
      // Tall openings in the nose corners, each parted by a fin.
      const y0 = st.sill + 0.12, y1 = Math.min(st.head[0] - 0.05, st.sill + 0.3), inner = Math.max((st.intake?.[2] ?? 0) + 0.02, g[0] < y1 ? g[2] * (1 + Math.abs(taperG) / 2) + 0.03 : 0, hw * 0.7), u = Math.max(nose(y0), nose(y1))
      if (inner < hw * 0.84) for (const s of [-1, 1]) {
        const rake = (p) => [p[0] + s * 0.03 * ((p[1] - y0) / (y1 - y0)), p[1], p[2]]
        box(body, GLOSS_BLACK, s * inner, s * hw * 0.88, y0 - 0.012, y1 + 0.012, u - 0.09, u + 0.004, { shape: rake, skip: 'c' })
        box(body, DARK, s * (inner + 0.012), s * (hw * 0.88 - 0.012), y0, y1, u - 0.08, u + 0.007, { shape: rake, skip: 'c' })
        box(body, GLOSS_BLACK, s * (inner + 0.012), s * (hw * 0.88 - 0.012), (y0 + y1) / 2 - 0.006, (y0 + y1) / 2 + 0.006, u - 0.04, u + 0.014, { shape: rake, skip: 'c' })
      }
    }
    if (hero && look.fog) {
      const y = st.bumper ? (st.bumper[0] + st.bumper[1]) / 2 : st.sill + 0.11, u = st.bumper ? h + 0.03 : nose(y)
      for (const s of [-1, 1]) {
        pod(body, DARK, s * hw * 0.72, y, 0.062, u - 0.04, u + 0.005, null, 18)
        lamps.metal = 1
        pod(lamps, REFLECTOR, s * hw * 0.72, y, 0.05, u - 0.02, u + 0.008, null, 18)
        lamps.metal = 0
        pod(lamps, HEAD_OFF, s * hw * 0.72, y, 0.032, u, u + 0.012, 'head', 14)
      }
    }
    if (hero && has('gills'))
      // Three slashes behind the front wheel let the air out of the arch.
      for (let k = 0; k < 3; k++) {
        const u = st.fa - st.arch - 0.075 - k * 0.035, y = st.sill + 0.24
        strip(DARK, u - 0.011, u + 0.011, y - k * 0.008, y + 0.13 - k * 0.014, 0.004)
      }
    if (has('garnish')) {
      // A dark panel between the tail lamps.
      const [y0, y1, x0] = st.tail, u = Math.min(tail(y0), tail(y1))
      box(body, GLOSS_BLACK, -x0 + 0.014, x0 - 0.014, y0 + 0.01, y1 - 0.01, u + 0.04, u - 0.006, { skip: hero ? 'c' : 'abcdf' })
    }
    if (hero && has('diffuser') && !(kit > 0)) {
      const y0 = st.sill + 0.005, wide = hw * 0.62
      box(body, CARBON, -wide, wide, st.sill + 0.02, st.sill + 0.14, -h + 0.1, -h - 0.02, { skip: 'c' })
      for (let k = 0; k <= 6; k++) {
        const x = -wide + 0.03 + ((2 * wide - 0.06) * k) / 6
        if (Math.abs(x) > 0.02 || !st.exhaust.some(([e]) => Math.abs(e) < 0.15)) box(body, CARBON, x - 0.006, x + 0.006, y0, st.sill + 0.12, -h + 0.28, -h - 0.032, { warp: null, skip: 'c', shape: (p) => (p[2] > -h + 0.2 && p[1] > y0 + 0.02 ? [p[0], y0 + 0.02, p[2]] : p) })
      }
    }
    if (hero && has('steps') && !(kit > 0) && !armour)
      for (const s of [-1, 1]) {
        // A step under the doors: a ribbed tread on two brackets.
        const a = st.ra + st.arch + 0.1, b = st.fa - st.arch - 0.1, y = st.sill - 0.03
        box(body, TRIM, s * (hw - 0.06), s * (hw + 0.075), y - 0.035, y, a, b, { warp: null })
        for (let k = 0; k < 7; k++) { const u = a + 0.06 + ((b - a - 0.12) * k) / 6; box(body, STEEL, s * (hw + 0.005), s * (hw + 0.062), y, y + 0.004, u - 0.05, u + 0.05, { warp: null, skip: 'f' }) }
      }
    if (hero && has('flaps'))
      for (const s of [-1, 1]) for (const cu of [st.ra, st.fa]) box(body, TRIM, s * (st.track / 2 - st.tyre / 2), s * (hw - 0.01), Math.max(0.12, r * 0.42), st.sill + 0.05, cu - st.arch - 0.035, cu - st.arch - 0.02)
    if (hero && has('tow')) {
      const y = (st.bumper?.[0] ?? st.sill) + 0.03
      box(body, BAR, -0.035, 0.035, y - 0.05, y, -h + 0.1, -h - 0.12, { warp: null })
      pod(body, CHROME, 0, y + 0.035, 0.026, -h - 0.12, -h - 0.08, null, 14)
      box(body, BAR, -0.012, 0.012, y - 0.01, y + 0.02, -h - 0.112, -h - 0.088, { warp: null })
    }
    if (hero && has('rails') && !(roofKit > 0)) {
      const level = st.green.filter((p) => p[2] === 'roof').map((p) => p[0]), a = Math.min(...level) + 0.1, b = Math.max(...level) - 0.05, x = st.ghw * (1 - st.tumble) - 0.09
      for (const s of [-1, 1]) {
        box(body, STEEL, s * (x - 0.014), s * (x + 0.014), st.roof + 0.03, st.roof + 0.052, a, b, { warp: null })
        for (const u of [a, (a + b) / 2, b - 0.07]) box(body, TRIM, s * (x - 0.014), s * (x + 0.014), st.roof - 0.09, st.roof + 0.032, u, u + 0.07, { warp: null, skip: 'cd' })
      }
    }
    if (hero) {
      // A grab strip over the rear plate, with the plate lamps in it.
      const y = st.plateR + 0.066, u = tail(y) - (family === 'bakkie' ? 0.004 : 0)
      if (!st.bumper || y > st.bumper[0] + 0.16) box(body, st.chromeGrille || look.trim === 'chrome' ? CHROME : GLOSS_BLACK, -0.29, 0.29, y, y + 0.024, u + 0.03, u - 0.02, { skip: 'c' })
    }
    if (st.intake) box(body, DARK, -st.intake[2], st.intake[2], st.intake[0], st.intake[1], nose(st.intake[0]) - 0.08, nose(st.intake[0]) + 0.008)
    if (st.chromeGrille) {
      // An upright chrome grille standing proud of the nose: a surround and vertical slats.
      const uG = Math.max(nose(g[0]), nose(g[1])) + 0.008, n = hero ? 11 : 5
      const slat = (x0, x1, y0, y1) => box(body, CHROME, x0, x1, y0, y1, uG - 0.03, uG + 0.016, { skip: 'c' })
      slat(-g[2] - 0.035, g[2] + 0.035, g[1], g[1] + 0.035)
      slat(-g[2] - 0.035, g[2] + 0.035, g[0] - 0.03, g[0])
      for (const sx of [-1, 1]) slat(sx * g[2], sx * (g[2] + 0.035), g[0], g[1])
      for (let k = 1; k < n; k++) {
        const x = -g[2] + (2 * g[2] * k) / n
        slat(x - 0.008, x + 0.008, g[0], g[1])
      }
    }
    if (hero && !marked && !stealth && (st.canards || frontKind === 'Aero bumper'))
      // Two carbon fins on each nose corner, the upper one set further back.
      for (const sx of [-1, 1])
        for (const [y, back] of [[st.sill + 0.16, 0], [st.sill + 0.27, 0.07]]) {
          const u = nose(y) - back
          box(body, CARBON, sx * hw * 0.9, sx * (hw + 0.09), y - 0.007, y + 0.007, u - 0.24, u - 0.05, { shape: (q) => (Math.abs(q[0]) > hw ? [q[0], q[1] + 0.03, q[2]] : q) })
        }
    if (st.mesh && st.intake) {
      // The hot hatch's intake is filled with a coarse diamond mesh, and a slim bar parts it.
      const [y0, y1, w] = st.intake, u = nose(y0) + 0.012, cells = hero ? 15 : 4
      for (let k = 0; k <= cells; k++) {
        const x = -w + (2 * w * k) / cells
        box(body, TRIM, x - 0.008, x + 0.008, y0 + 0.01, y1 - 0.01, u - 0.03, u, { skip: hero ? 'c' : 'abcdf' })
      }
      for (const y of hero ? [y0 + (y1 - y0) / 3, y0 + (2 * (y1 - y0)) / 3] : [(y0 + y1) / 2]) box(body, TRIM, -w + 0.01, w - 0.01, y - 0.007, y + 0.007, u - 0.03, u, { skip: hero ? 'c' : 'abcdf' })
      box(body, GLOSS_BLACK, -w * 0.94, w * 0.94, y1 - 0.004, y1 + 0.022, u - 0.06, u + 0.01, { skip: hero ? 'c' : 'abcdf' })
    }
    if (st.scoop) {
      // Air for a mid-mounted engine: a dark scoop in each flank ahead of the rear wheel, edged in
      // body colour, and slats across the engine cover.
      const [u0, u1, y0, y1] = st.scoop
      strip(CARBON, u0, u1, y0, y1, 0.006)
      if (hero) strip(DARK, u0 + 0.03, u1 - 0.03, y0 + 0.03, y1 - 0.03, 0.009)
    }
    if (st.louvres && hero) {
      const [l0, l1] = st.louvres, deck = (u) => reach(st.top.map(([a, b]) => [b, a]), u, 1)
      for (let k = 0; k < 6; k++) {
        const u = l0 + ((l1 - l0) * (k + 0.5)) / 6, y = deck(u)
        if (Number.isFinite(y)) box(body, CARBON, -hw * 0.5, hw * 0.5, y - 0.01, y + 0.012, u - 0.035, u + 0.035, { warp: null })
      }
    }
    if (st.bulge) {
      // A power bulge on the bonnet, rising from nothing at the front to a scoop at the screen.
      const [b0, b1, bw] = st.bulge
      const hood = (u) => {
        let y = -Infinity
        for (let i = 0; i + 1 < st.top.length; i++) {
          const [ua, ya] = st.top[i], [ub, yb] = st.top[i + 1]
          if ((ua - u) * (ub - u) <= 0 && ua !== ub) y = Math.max(y, ya + ((yb - ya) * (u - ua)) / (ub - ua))
        }
        return y
      }
      const rise = (u) => 0.045 * Math.min(1, (b1 - u) / 0.6)
      box(body, paint, -bw, bw, (u) => hood(u) - 0.02, (u) => hood(u) + rise(u), b0, b1, { follow: true, shape: (p) => (Math.abs(p[0]) > bw - 1e-3 && p[1] > hood(p[2]) ? [p[0] * 0.86, p[1], p[2]] : p) })
      if (full) box(body, DARK, -bw * 0.62, bw * 0.62, hood(b0 + 0.04) + 0.005, hood(b0 + 0.04) + rise(b0 + 0.04) - 0.006, b0 - 0.006, b0 + 0.05, { warp: null, skip: 'e' })
    }
    if (st.bumper) {
      const [y0, y1] = st.bumper
      // Wrapped round the corners as far as the wheel arches, its ends drawn in to the wing.
      const ends = (at) => (p) => (Math.abs(p[2] - at) < 1e-6 ? [p[0] * 0.992, p[1] > (y0 + y1) / 2 ? p[1] - 0.025 : p[1] + 0.012, p[2]] : p)
      const uf = Math.min(h - 0.28, st.fa + st.arch + 0.045), ur = Math.max(-h + 0.25, st.ra - st.arch - 0.045)
      box(body, TRIM, -hw - 0.01, hw + 0.01, y0, y1, uf, h + 0.03, { follow: true, shape: ends(uf) })
      if (family === 'bakkie') box(body, style !== 'brute' ? CHROME : TRIM, -hw - 0.005, hw + 0.005, y0, y0 + 0.14, -h - 0.04, -h + 0.25)
      else box(body, TRIM, -hw - 0.01, hw + 0.01, y0, y0 + 0.14, -h - 0.04, ur, { follow: true, shape: ends(ur) })
      if (hero && has('brightline')) for (const [a, b] of [[uf + 0.02, h + 0.036], [-h - 0.046, ur - 0.02]]) box(body, CHROME, -hw - 0.016, hw + 0.016, a > 0 ? y1 - 0.045 : y0 + 0.095, a > 0 ? y1 - 0.03 : y0 + 0.11, a, b, { follow: true })
      if (hero && has('overriders'))
        // Rubber-faced uprights on the bumpers.
        for (const s of [-1, 1]) {
          box(body, GLOSS_BLACK, s * 0.36, s * 0.42, y0 - 0.02, y1 + 0.02, h - 0.02, h + 0.055, { shape: (p) => (p[2] > h && p[1] > y1 ? [p[0], p[1] - 0.03, p[2]] : p) })
          box(body, GLOSS_BLACK, s * 0.36, s * 0.42, y0 - 0.02, y0 + 0.16, -h - 0.065, -h)
        }
    } else {
      box(body, TRIM, -hw * 0.78, hw * 0.78, st.sill + 0.02, st.sill + 0.13, -h - 0.012, -h + 0.2)
    }
    if (build.plates !== false) plateU = [plate(st.plateF, 1), plate(st.plateR, -1)]
    if (hero) {
      // A lip under the nose and sills between the wheels.
      if (!st.bumper) box(body, TRIM, -hw * 0.84, hw * 0.84, st.sill - 0.01, st.sill + 0.04, h - 0.22, h + 0.035)
      strip(TRIM, st.ra + st.arch + 0.03, st.fa - st.arch - 0.03, st.sill - 0.012, st.sill + 0.055, 0.02)
      // A bright line under the side windows; a matt car wears it dark.
      for (const s of [-1, 1]) box(body, marked || modern || coat.strength < 0.5 ? GLOSS_BLACK : CHROME, s * (st.ghw - 0.03), s * (st.ghw + 0.007), st.belt + 0.006, st.belt + 0.022, foot - 0.01, reach(st.green, st.belt + 0.022, 1) - 0.09, { follow: true, warp: tumble, skip: s > 0 ? 'a' : 'b' })
    }
    // Bars stand clear of the bumper, or of the nose where there is none.
    const barU = st.bumper ? h + 0.035 : nose(st.sill + 0.1) + 0.03
    const tube = (x0, x1, y0, y1, u0, u1, skip = '') => box(body, BAR, x0, x1, y0, y1, u0, u1, { warp: null, skip })
    const spot = (x, y, u) => {
      box(body, TRIM, x - 0.075, x + 0.075, y, y + 0.13, u - 0.05, u, { warp: null, skip: 'c' })
      box(lamps, HEAD_OFF, x - 0.062, x + 0.062, y + 0.012, y + 0.118, u - 0.006, u + 0.008, { warp: null, tag: 'head', skip: 'c' })
    }
    if (frontKind === 'Splitter') {
      // A blade under the nose that follows its curve, with a fence at each end.
      const y = st.sill - 0.005
      box(body, CARBON, -hw * 0.95, hw * 0.95, y - 0.03, y, h - 0.36, h + 0.11)
      for (const s of [-1, 1]) box(body, CARBON, s * (hw * 0.95 - 0.025), s * hw * 0.95, y - 0.03, y + 0.07, h - 0.34, h - 0.04)
    } else if (frontKind === 'Aero bumper') {
      // A deep carbon chin in two steps, tied up to the nose with two stays, and a blade of light at each corner.
      const y = st.sill - 0.005
      box(body, CARBON, -hw * 0.97, hw * 0.97, y - 0.02, y + 0.012, h - 0.36, h + 0.075)
      box(body, CARBON, -hw * 0.8, hw * 0.8, y - 0.045, y - 0.02, h - 0.36, h + 0.12)
      for (const s of [-1, 1]) {
        box(body, STEEL, s * 0.38, s * 0.39, y, y + 0.16, h - 0.01, h + 0.06, { warp: null, shape: (p) => (p[1] > y + 0.1 ? [p[0], p[1], h - 0.01 + (p[2] - h) * 0.15] : [p[0], p[1], h + 0.05 + (p[2] - h) * 0.15]) })
        box(lamps, HEAD_OFF, s * hw * 0.7, s * hw * 0.86, y + 0.07, y + 0.085, nose(y + 0.08) - 0.03, nose(y + 0.08) + (st.bumper ? 0.045 : 0.014), { tag: 'head', skip: 'c' })
      }
    } else if (frontKind === 'Winch bumper') {
      // A folded steel bumper with a winch in the middle, two tow hooks and a pair of spots.
      const y0 = st.sill + 0.02, y1 = (st.bumper?.[1] ?? st.sill + 0.24) + 0.03
      box(body, PLATE, -hw * 0.98, hw * 0.98, y0, y1, h - 0.2, h + 0.1, { warp: null, shape: (p) => (p[2] > h ? [p[0] * 0.86, p[1] < y0 + 0.02 ? p[1] + 0.07 : p[1], p[2]] : p) })
      box(body, DARK, -0.22, 0.22, y0 + 0.09, y1 - 0.03, h + 0.09, h + 0.106, { warp: null, skip: 'c' })
      box(body, STEEL, -0.19, 0.19, y0 + 0.115, y1 - 0.055, h + 0.1, h + 0.116, { warp: null, skip: 'c' })
      for (const s of [-1, 1]) {
        box(body, C('#c8202c'), s * 0.42, s * 0.46, y0 + 0.08, y0 + 0.14, h + 0.09, h + 0.15, { warp: null })
        tube(s * 0.24, s * 0.29, y1, y1 + 0.16, h + 0.02, h + 0.07)
        spot(s * 0.62, y1 + 0.005, h + 0.06)
      }
      tube(-0.29, 0.29, y1 + 0.11, y1 + 0.16, h + 0.02, h + 0.07)
    } else if (frontKind === 'Nudge bar') {
      // A small hoop in front of the grille, braced back under the bumper, with two spot lamps.
      const low = st.sill + 0.04, top = st.head[1] + 0.05, u0 = barU, u1 = barU + 0.05
      for (const s of [-1, 1]) {
        tube(s * 0.34, s * 0.4, low, top, u0, u1)
        tube(s * 0.34, s * 0.4, low, low + 0.06, h - 0.16, u0, 'e')
        spot(s * 0.19, top, u1 - 0.005)
      }
      tube(-0.4, 0.4, top - 0.06, top, u0, u1)
      tube(-0.34, 0.34, low, low + 0.05, u0, u1)
    } else if (frontKind === 'Push bar') {
      // A low bar across the bumper on two short legs: for nosing through a taxi rank.
      const y = (st.bumper?.[1] ?? st.sill + 0.2) - 0.02, u0 = barU, u1 = barU + 0.05
      tube(-hw * 0.72, hw * 0.72, y - 0.06, y, u0, u1)
      for (const s of [-1, 1]) tube(s * hw * 0.5, s * (hw * 0.5 + 0.06), y - 0.05, y - 0.01, h - 0.1, u0, 'e')
    } else if (frontKind === 'Bull bar') {
      // A full guard: two posts, three rails, uprights over the grille and hoops round the lamps.
      const low = st.sill - 0.02, top = st.head[1] + 0.06, u0 = barU, u1 = barU + 0.06, wide = hw * 0.86
      for (const s of [-1, 1]) {
        tube(s * 0.3, s * 0.37, low, top + 0.05, u0, u1)
        tube(s * 0.3, s * 0.37, low, low + 0.07, h - 0.18, u0, 'e')
        tube(s * 0.12, s * 0.16, low + 0.06, top, u0 + 0.005, u1 - 0.005)
        // Lamp guard: out to the corner and down again.
        tube(s * 0.37, s * wide, top - 0.05, top, u0 - 0.02, u1 - 0.02)
        tube(s * (wide - 0.05), s * wide, st.head[0] - 0.04, top - 0.05, u0 - 0.04, u1 - 0.04)
      }
      tube(-0.37, 0.37, top, top + 0.05, u0, u1)
      tube(-0.37, 0.37, (low + top) / 2 - 0.025, (low + top) / 2 + 0.025, u0 + 0.004, u1 - 0.004)
      tube(-wide, wide, low, low + 0.06, u0 - 0.01, u1 - 0.01)
    } else if (frontKind === 'Brake ducts') {
      // Openings low in the nose corners that feed air to the front brakes, edged in carbon.
      const y0 = st.sill + 0.04, y1 = st.sill + 0.17
      for (const s of [-1, 1]) {
        const u = nose((y0 + y1) / 2)
        box(body, CARBON, s * hw * 0.5, s * hw * 0.82, y0 - 0.015, y1 + 0.015, u - 0.07, u + 0.012, { skip: 'c' })
        box(body, DARK, s * (hw * 0.5 + 0.02), s * (hw * 0.82 - 0.02), y0, y1, u - 0.06, u + 0.016, { skip: 'c' })
      }
    }
    // Door mirrors.
    const [mu, my] = st.mirror
    for (const s of [-1, 1]) {
      if (!hero) {
        box(body, paint, s * (hw - 0.14), s * (hw + 0.04), my, my + 0.11, mu - 0.13, mu - 0.02, { warp: null, shape: (p) => (Math.abs(p[0]) < hw ? [p[0], p[1] - 0.03, p[2] + 0.05] : p) })
        box(body, DARK, s * (hw - 0.07), s * (hw + 0.034), my + 0.014, my + 0.096, mu - 0.137, mu - 0.12, { warp: null })
        continue
      }
      // A sail on the door, an arm out of it, and a rounded housing whose nose tapers into the
      // wind; the glass is set back in the housing's open face, which looks rearward.
      const back = mu - 0.15, cx = s * (hw + 0.05), cy = my + 0.06, rx = 0.1, ry = 0.064, SIDES = 16
      box(body, GLOSS_BLACK, s * (hw - 0.1), s * (hw + 0.03), my - 0.002, my + 0.024, back + 0.035, back + 0.095, { warp: null, shape: (p) => (Math.abs(p[0]) > hw ? [p[0], p[1] + 0.018, p[2]] : p) })
      // Rings from the open face forward: [u, scale, drop]. The nose dips a little, as they do.
      const rings = [[back, 1, 0], [back + 0.03, 1.02, 0], [back + 0.07, 0.94, 0.004], [back + 0.105, 0.7, 0.01], [back + 0.125, 0.3, 0.014]]
      const at = (k, [u, sc, dy], inset = 1) => {
        const a = (2 * Math.PI * k) / SIDES
        // Flatter on the side that faces the car, fuller outboard.
        const out = Math.cos(a) * s > 0 ? 1 : 0.72
        return [cx + rx * sc * inset * Math.cos(a) * out, cy - dy + ry * sc * inset * Math.sin(a), u]
      }
      for (let j = 0; j + 1 < rings.length; j++)
        for (let k = 0; k < SIDES; k++) body.quad(at(k, rings[j]), at(k + 1, rings[j]), at(k + 1, rings[j + 1]), at(k, rings[j + 1]), Math.sin((2 * Math.PI * (k + 0.5)) / SIDES) < -0.35 ? GLOSS_BLACK : paint, [Math.cos((2 * Math.PI * (k + 0.5)) / SIDES), Math.sin((2 * Math.PI * (k + 0.5)) / SIDES), 0])
      const tip = [cx, cy - 0.016, back + 0.135]
      for (let k = 0; k < SIDES; k++) body.tri(at(k, rings.at(-1)), at(k + 1, rings.at(-1)), tip, paint, [0, 0, 1])
      // The open face: a dark rim, then the glass a few millimetres inside it.
      const face = [back + 0.002, 1, 0], glassAt = [back + 0.008, 1, 0], centre = [cx, cy, back + 0.008]
      for (let k = 0; k < SIDES; k++) {
        body.quad(at(k, rings[0]), at(k + 1, rings[0]), at(k + 1, face, 0.88), at(k, face, 0.88), TRIM, [0, 0, -1])
        body.tri(at(k, glassAt, 0.88), at(k + 1, glassAt, 0.88), centre, MIRROR, [0, 0, -1])
      }
    }
    if (hero) {
      // Wipers parked along the foot of the windscreen, and an aerial fin on the roof.
      const screen = cabinPoint('screen')
      for (const [x0, x1] of [[-0.58, -0.06], [0.02, 0.54]]) onCabin(body, TRIM, screen, 0.045, 0.075, x0, x1, 0.014)
      if (!marked) {
        // A shark fin on a modern roof, a short raked stub on an older one.
        const [ru, ry] = st.green[cabinPoint('roof', true)], [bu, by] = st.green[(cabinPoint('roof', true) + 1) % st.green.length], f = modern ? 0.02 : 0.03
        const u0 = ru + (bu - ru) * f + 0.03, y0 = ry + (by - ry) * f - 0.02
        if (modern) box(body, st.blackRoof ? GLOSS_BLACK : paint, -0.02, 0.02, y0, y0 + 0.068, u0 - 0.07, u0 + 0.09, { warp: null, skip: 'c', shape: (p) => (p[1] > y0 + 0.03 ? [p[0] * 0.2, p[1], p[2] > u0 ? u0 - 0.03 : u0 - 0.075] : p) })
        else box(body, TRIM, -0.007, 0.007, y0, y0 + 0.09, u0 - 0.01, u0 + 0.01, { warp: null, skip: 'c', shape: (p) => (p[1] > y0 + 0.05 ? [p[0] * 0.35, p[1], u0 - 0.07 + (p[2] - u0) * 0.35] : p) })
      }
      // A rolled lip round each wheel arch, standing a little proud so that it catches the light.
      if (!rally)
        for (const cu of [st.ra, st.fa]) {
          const t = Math.asin(Math.max(-1, Math.min(1, (st.sill - r) / st.arch)))
          const lip = (s, k, out, over) => {
            const a = Math.PI - t + (2 * t - Math.PI) * (k / level.arch), rad = st.arch + over
            return warp([s * (hw + out), r + rad * Math.sin(a), cu + rad * Math.cos(a)])
          }
          const roll = [[-0.03, 0.001], [0.007, 0], [0.01, 0.008], [0.007, 0.02], [-0.002, 0.034]]
          for (const s of [-1, 1])
            for (let k = 0; k < level.arch; k++) {
              const a = Math.PI - t + (2 * t - Math.PI) * ((k + 0.5) / level.arch)
              for (let j = 0; j + 1 < roll.length; j++)
                body.quad(lip(s, k, ...roll[j]), lip(s, k + 1, ...roll[j]), lip(s, k + 1, ...roll[j + 1]), lip(s, k, ...roll[j + 1]), r + st.arch * Math.sin(a) < st.sill + 0.09 ? TRIM : paint, j ? [s, (j - 1.5) * 0.5 * Math.sin(a), (j - 1.5) * 0.5 * Math.cos(a)] : [0, -Math.sin(a), -Math.cos(a)])
            }
        }
    }
    // Door shut lines and handles.
    const lines = st.shut ?? (style === 'van' ? [1.34, 0.29] : style === 'bakkie' ? [0.92, 0.045, -0.6] : style === 'coupe' ? [0.7, -0.52] : [0.7, -0.375, -1.22])
    for (const u of lines) {
      const aboveWheel = Math.min(Math.abs(u - st.ra), Math.abs(u - st.fa)) < st.arch
      // A shut line is a gap a few millimetres wide: dark, but the paint's dark, not a black stroke.
      const gap = hero ? 0.0035 : 0.007
      strip(mixC(paint, TRIM, 0.82), u - gap, u + gap, aboveWheel ? r + st.arch + 0.025 : st.sill + 0.12, st.belt - 0.03, 0.004)
    }
    if (hero && !st.bumper) {
      // Where the bumper skins meet the wings: a seam from each wheel arch to the lamps.
      const seam = mixC(paint, TRIM, 0.82), yf = st.head[0] - 0.012, yr = st.tail[0] - 0.012
      strip(seam, st.fa + Math.sqrt(Math.max(0, st.arch ** 2 - (yf - r) ** 2)) + 0.04, h - 0.12, yf - 0.003, yf + 0.003, 0.003)
      strip(seam, -h + 0.12, st.ra - Math.sqrt(Math.max(0, st.arch ** 2 - (yr - r) ** 2)) - 0.04, yr - 0.003, yr + 0.003, 0.003)
    }
    if (hero) {
      // The gaps round the bonnet and the boot lid, laid where the panel is already cut so they bend with it.
      const x = hw * 0.8, gapC = mixC(paint, TRIM, 0.82)
      for (const tag of ['hood', 'deck']) {
        const run = []
        profile.forEach((p, i) => { if (p[2] === tag) run.push(p, profile[(i + 1) % profile.length]) })
        const us = [...new Set(run.map((p) => p[0]))].sort((p, q) => p - q)
        if (us.length < 2) continue
        const lo = us[0] + 0.03, hi = us.at(-1) - 0.05, top = (u) => Math.max(...run.filter((p, i) => i % 2 === 0).map((p, i) => {
          const q = run[i * 2 + 1], f = (u - p[0]) / (q[0] - p[0] || 1)
          return f >= -1e-6 && f <= 1 + 1e-6 ? p[1] + (q[1] - p[1]) * f : -Infinity
        }))
        const on = (xx, u) => warp([xx, top(u) + 0.0025, u])
        const stops = [lo, ...[...us, ...knotU].filter((u) => u > lo + 0.01 && u < hi - 0.01).sort((p, q) => p - q), hi]
        for (const s of [-1, 1])
          for (let i = 0; i + 1 < stops.length; i++) body.quad(on(s * x - 0.003, stops[i]), on(s * x + 0.003, stops[i]), on(s * x + 0.003, stops[i + 1]), on(s * x - 0.003, stops[i + 1]), gapC, [0, 1, 0])
        const xs = [-x, ...across.filter((q) => Math.abs(q) < x - 1e-3), x]
        for (const u of tag === 'hood' ? [hi] : [lo, hi])
          for (let i = 0; i + 1 < xs.length; i++) body.quad(on(xs[i], u - 0.003), on(xs[i + 1], u - 0.003), on(xs[i + 1], u + 0.003), on(xs[i], u + 0.003), gapC, [0, 1, 0])
      }
    }
    // A handle: on the player's car a pull in the paint's colour standing over a shadowed scoop.
    const hy = st.belt - 0.15 * (st.belt - st.sill)
    for (const u of lines.slice(1)) {
      if (!hero) { strip(marked ? TRIM : mixC(paint, TRIM, 0.35), u + 0.06, u + 0.2, hy - 0.05, hy - 0.025, 0.016); continue }
      strip(mixC(paint, DARK, 0.85), u + 0.075, u + 0.185, hy - 0.062, hy - 0.022, 0.0035)
      const pull = st.chromeGrille ? CHROME : paint
      for (const s of [-1, 1])
        box(body, pull, s * (hw + 0.006), s * (hw + 0.027), hy - 0.048, hy - 0.026, u + 0.055, u + 0.205, { follow: true, shape: (p) => (p[2] < u + 0.06 || p[2] > u + 0.2 ? [p[0] - (Math.abs(p[0]) > hw + 0.02 ? s * 0.014 : 0), p[1], p[2]] : p) })
    }
  }

  // Liveries.
  if (full) {
    const belt = st.belt
    if (v === 0) {
      strip(C('#ffc414'), -h + 0.22, h - 0.55, belt - 0.2, belt - 0.14)
      if (build.graphics === 1) {
        // Sample the wave along the flat doors. Taper knots alone are too far
        // apart to describe it and would draw the band across the rear tyre.
        const path = eased([[-1.9, 0.79], [-0.78, 0.79], [-0.3, 0.61], [0.1, 0.55], [0.6, 0.59], [1.2, 0.73]], hero ? 8 : 2)
        const ribbons = ['#070c13', '#fbae19', '#ef362b', '#0269b0', '#009858']
        ribbons.forEach((c, i) => {
          for (const s of [-1, 1]) {
            const point = (j, level) => warp([s * (hw + 0.014), path[j][1] + level * 0.028, path[j][0]])
            const n = ribbons.length - i
            for (let j = 1; j < path.length; j++)
              body.quad(point(j - 1, n), point(j, n), point(j, n - 1), point(j - 1, n - 1), C(c), [s, 0, 0])
          }
        })
      }
    } else if (marked) {
      const y0 = family === 'hatch' ? 0.5 : style === 'van' ? 0.68 : 0.72,
        from = st.ra + st.arch + 0.08,
        to = st.fa - st.arch - 0.08
      strip(BLUE, from, to, y0, y0 + 0.2)
      strip(YELLOW, -h + 0.22, h - 0.6, y0 + 0.23, y0 + 0.27)
      const blocks = Math.floor((to - from) / 0.22)
      for (let i = 0; i < blocks; i++)
        strip(i % 2 ? YELLOW : CYAN, from + i * 0.22 + 0.03, from + i * 0.22 + 0.19, y0 + 0.02, y0 + 0.085, 0.02)
      // Bonnet and tail panels in unit blue.
      box(body, BLUE, -hw * 0.62, hw * 0.62, st.plateR + 0.1, st.plateR + 0.2, tail(st.plateR + 0.15) + 0.03, tail(st.plateR + 0.15) - 0.01)
    } else if (!stealth && build.graphics === 1) {
      strip(TRIM, st.ra + st.arch + 0.04, st.fa - st.arch - 0.04, (u) => belt - 0.3 + (u - st.ra) * 0.05, (u) => belt - 0.22 + (u - st.ra) * 0.05)
      strip(WHITE, st.ra + st.arch + 0.1, st.fa - st.arch - 0.1, (u) => belt - 0.345 + (u - st.ra) * 0.05, (u) => belt - 0.32 + (u - st.ra) * 0.05)
    } else if (!stealth && !rally && build.graphics === 2 && typeof document === 'undefined') {
      strip(TRIM, st.door[0] - 0.25, st.door[0] + 0.25, st.door[1] - 0.12, st.door[1] + 0.12)
    } else if (!marked && !stealth && build.graphics === 4) {
      // Mzansi flag livery: bold tri-band ribbon along both flanks.
      const cols = ['#007a4d', '#ffb612', '#111418', '#de3831', '#002395']
      cols.forEach((hex, idx) => strip(C(hex), st.ra + st.arch + 0.04, st.fa - st.arch - 0.04, belt - 0.34 + idx * 0.036, belt - 0.304 + idx * 0.036, 0.014))
    } else if (!marked && !stealth && build.graphics === 5) {
      // Jozi gold: diagonal gold sash + metallic flank flash.
      const GOLD = C('#f5c43a')
      strip(GOLD, st.ra + st.arch + 0.05, st.fa - st.arch - 0.05, (u) => belt - 0.32 + (u - st.ra) * 0.04, (u) => belt - 0.23 + (u - st.ra) * 0.04, 0.014)
      strip(DARK, st.ra + st.arch + 0.05, st.fa - st.arch - 0.05, (u) => belt - 0.35 + (u - st.ra) * 0.04, (u) => belt - 0.32 + (u - st.ra) * 0.04, 0.013)
    } else if (!marked && !stealth && build.graphics === 6) {
      // Carbon aero: the lower side blade. The bonnet, roof and boot are coloured as they are built.
      strip(CARBON, st.ra + st.arch + 0.02, st.fa - st.arch - 0.02, st.sill + 0.06, st.sill + 0.14, 0.015)
    } else if (!marked && !stealth && build.graphics === 7) {
      // Kasi checker: motorsport chequered strip down both doors.
      const from = st.ra + st.arch + 0.06, to = st.fa - st.arch - 0.06
      const cells = Math.max(4, Math.floor((to - from) / 0.18))
      for (let i = 0; i < cells; i++)
        strip(i % 2 ? WHITE : DARK, from + i * 0.18, from + (i + 1) * 0.18, belt - 0.29, belt - 0.21, 0.014)
    } else if (!marked && !stealth && build.graphics === 8) {
      // Apex drift: dual sharp angled slash with electric cyan pin.
      strip(WHITE, st.ra + st.arch + 0.04, st.fa - st.arch - 0.04, (u) => belt - 0.33 + (u - st.ra) * 0.09, (u) => belt - 0.22 + (u - st.ra) * 0.09, 0.014)
      strip(CYAN, st.ra + st.arch + 0.08, st.fa - st.arch - 0.04, (u) => belt - 0.365 + (u - st.ra) * 0.09, (u) => belt - 0.33 + (u - st.ra) * 0.09, 0.015)
    } else if (!marked && !stealth && build.graphics === 9) {
      // Night spec: dark racing band edged in glowing neon accent.
      const accent = build.glow && lights[build.glow] !== 'off' ? C(lights[build.glow]) : C('#ff249a')
      strip(DARK, st.ra + st.arch + 0.02, st.fa - st.arch - 0.02, belt - 0.32, belt - 0.16, 0.013)
      strip(accent, st.ra + st.arch + 0.02, st.fa - st.arch - 0.02, belt - 0.16, belt - 0.135, 0.015)
    }
    // Flares that stand out over the wheels: white on the rally car, body colour as a kit.
    const flared = (flare, out) => {
      const flares = hero ? 18 : 7
      for (const cu of [st.ra, st.fa])
        for (let k = 0; k < flares; k++) {
          const a0 = (k / flares) * Math.PI, a1 = ((k + 1) / flares) * Math.PI
          const ring = (a, rad, x) => [x, r + rad * Math.sin(a), cu + rad * Math.cos(a)]
          for (const s of [-1, 1])
            body.hexa(
              [ring(a0, st.arch - 0.005, s * (hw - 0.05)), ring(a0, st.arch + 0.07, s * (hw - 0.05)), ring(a1, st.arch + 0.07, s * (hw - 0.05)), ring(a1, st.arch - 0.005, s * (hw - 0.05)),
                ring(a0, st.arch - 0.005, s * (hw + out)), ring(a0, st.arch + 0.055, s * (hw + out)), ring(a1, st.arch + 0.055, s * (hw + out)), ring(a1, st.arch - 0.005, s * (hw + out))].map(warp),
              flare, null, 'a')
        }
    }
    const u0 = st.ra + st.arch + 0.02, u1 = st.fa - st.arch - 0.02
    if (kitKind === 'Side skirts' || kitKind === 'Wide arches' || kitKind === 'Aero kit') {
      // Skirts between the wheels with a dark lower edge, and fins under the tail.
      strip(paint, u0, u1, st.sill - 0.04, st.sill + 0.085, 0.034)
      strip(CARBON, u0, u1, st.sill - 0.06, st.sill - 0.04, 0.04)
      for (const x of [-0.46, -0.16, 0.16, 0.46]) box(body, CARBON, x - 0.012, x + 0.012, st.sill - 0.05, st.sill + 0.07, -h - 0.015, -h + 0.3, { warp: null, skip: 'e' })
      if (kitKind === 'Wide arches' && !rally) flared(paint, 0.045)
      if (kitKind === 'Aero kit') {
        // Slim carbon arch lips, winglets on the skirts ahead of the rear wheels, louvred front wings and a full diffuser.
        if (!rally) flared(CARBON, 0.02)
        for (const s of [-1, 1]) {
          box(body, CARBON, s * (hw + 0.01), s * (hw + 0.07), st.sill - 0.06, st.sill - 0.045, u0 + 0.02, u1 - 0.1)
          box(body, CARBON, s * (hw + 0.058), s * (hw + 0.07), st.sill - 0.06, st.sill + 0.08, u0 + 0.02, u0 + 0.26, { shape: (p) => (p[2] > u0 + 0.2 && p[1] > st.sill ? [p[0], st.sill - 0.03, p[2]] : p) })
        }
        for (let k = 0; k < 4; k++) strip(DARK, st.fa - 0.13 + k * 0.075, st.fa - 0.1 + k * 0.075, r + st.arch + 0.045, r + st.arch + 0.06, 0.006)
        box(body, CARBON, -hw * 0.7, hw * 0.7, st.sill + 0.02, st.sill + 0.15, -h + 0.1, -h - 0.03, { skip: 'c' })
        for (let k = 0; k <= 8; k++) { const x = hw * 0.68 * (k / 4 - 1); box(body, CARBON, x - 0.006, x + 0.006, st.sill - 0.05, st.sill + 0.11, -h + 0.26, -h - 0.06, { warp: null, skip: 'c' }) }
      }
    } else if (kitKind === 'Side steps') {
      // Bright checker-plate steps on brackets the length of the doors.
      for (const s of [-1, 1]) {
        box(body, BAR, s * (hw - 0.05), s * (hw + 0.13), st.sill - 0.07, st.sill - 0.035, u0 + 0.05, u1 - 0.05, { warp: null })
        box(body, STEEL, s * (hw + 0.01), s * (hw + 0.12), st.sill - 0.035, st.sill - 0.03, u0 + 0.08, u1 - 0.08, { warp: null, skip: 'f' })
        for (let k = 0; k < 9; k++) { const u = u0 + 0.16 + ((u1 - u0 - 0.32) * k) / 8; box(body, TRIM, s * (hw + 0.02), s * (hw + 0.11), st.sill - 0.03, st.sill - 0.026, u - 0.012, u + 0.012, { warp: null, skip: 'f' }) }
      }
    } else if (kitKind === 'Rub strips') {
      // Black rubbing strips the length of the body, above the wheels, where the rank scrapes.
      const y = r + st.arch + 0.06
      strip(TRIM, -h + 0.2, h - 0.32, y, y + 0.07, 0.026)
      strip(CHROME, -h + 0.2, h - 0.32, y + 0.03, y + 0.04, 0.03)
    } else if (kitKind === 'Wheel arches') {
      flared(TRIM, 0.04)
    } else if (kitKind === 'Rock sliders') {
      // A steel tube under each door on three brackets, clear of the sill.
      for (const s of [-1, 1]) {
        box(body, BAR, s * (hw + 0.025), s * (hw + 0.085), st.sill - 0.06, st.sill, u0 + 0.04, u1 - 0.04, { warp: null })
        for (const t of [0.1, 0.5, 0.9]) {
          const u = u0 + (u1 - u0) * t
          box(body, BAR, s * (hw - 0.2), s * (hw + 0.03), st.sill - 0.05, st.sill - 0.01, u - 0.025, u + 0.025, { warp: null, skip: 'ab' })
        }
      }
    }
    if (armour) {
      // Plating: steel plate bolted over the sills and the bottom of the doors. Armoured: thicker
      // and taller plate, and a slatted guard over the grille.
      const heavy = armour === 2
      const out = heavy ? 0.05 : 0.032, top = heavy ? Math.min(st.belt - 0.14, st.sill + 0.46) : st.sill + 0.3
      strip(PLATE, u0, u1, st.sill - 0.03, top, out)
      for (const s of [-1, 1])
        for (const t of [0.05, 0.35, 0.65, 0.95])
          for (const y of [st.sill + 0.01, top - 0.045]) {
            const u = u0 + (u1 - u0) * t, xi = s * (hw + out - 0.004), xo = s * (hw + out + 0.012)
            // The face against the plate is never seen.
            box(body, BOLT, Math.min(xi, xo), Math.max(xi, xo), y - 0.016, y + 0.016, u - 0.016, u + 0.016, { skip: s > 0 ? 'a' : 'b' })
          }
      if (heavy) {
        const g = st.grille, y0 = Math.max(st.sill + 0.06, g[0] - 0.05), y1 = g[1] + 0.04, wide = Math.min(hw * 0.7, g[2] + 0.12)
        const uG = Math.max(nose(y0), nose(y1), nose((y0 + y1) / 2)) + 0.012
        const bar = (x0, x1, ya, yb) => box(body, PLATE, x0, x1, ya, yb, uG, uG + 0.035, { warp: null, skip: 'c' })
        bar(-wide, wide, y1 - 0.035, y1)
        bar(-wide, wide, y0, y0 + 0.035)
        for (let k = 0; k <= 6; k++) {
          const x = -wide + (2 * wide * k) / 6
          bar(x - 0.016, x + 0.016, y0 + 0.035, y1 - 0.035)
        }
      }
    }
    if (rally) {
      flared(C('#f4f6fa'), 0.035)
      const flap = C('#ff5018')
      for (const cu of [st.ra, st.fa])
        for (const s of [-1, 1]) box(body, flap, s * (hw - 0.26), s * (hw + 0.02), 0.06, 0.34, cu - st.arch - 0.03, cu - st.arch)
      // Roof scoop and bonnet lamp pod.
      box(body, paint, -0.24, 0.24, st.roof - 0.02, 1.5, -0.42, 0.06, { shape: (p) => (p[2] < -0.2 ? [p[0] * 0.8, p[1] > 1.46 ? 1.462 : p[1], p[2]] : p) })
      box(body, DARK, -0.2, 0.2, st.roof + 0.004, 1.485, 0.05, 0.068)
      for (const x of [-0.42, -0.14, 0.14, 0.42]) {
        if (hero) {
          // Round spots: a black bowl, a chrome rim and the lens in it.
          pod(body, TRIM, x, 0.765, 0.1, 1.82, 1.925, null, 20)
          lamps.metal = 1
          pod(lamps, REFLECTOR, x, 0.765, 0.093, 1.9, 1.932, null, 20)
          lamps.metal = 0
          pod(lamps, HEAD_OFF, x, 0.765, 0.08, 1.91, 1.943, 'head', 20)
          continue
        }
        box(body, TRIM, x - 0.1, x + 0.1, 0.66, 0.86, 1.84, 1.93)
        box(lamps, HEAD_OFF, x - 0.085, x + 0.085, 0.675, 0.845, 1.9, 1.945, { tag: 'head' })
      }
      strip(WHITE, st.door[0] - 0.3, st.door[0] + 0.3, st.door[1] - 0.2, st.door[1] + 0.22)
      strip(flap, st.ra + st.arch + 0.02, st.fa - st.arch - 0.02, st.sill + 0.1, st.sill + 0.14, 0.016)
    }
  }

  // Roof furniture.
  const [barU, barY] = st.bar
  const SIREN_OFF = C('#123a8c'), SIREN_ON = C('#9ad6ff'), STROBE_OFF = C('#0a0f18')
  if (marked) {
    const w = style === 'van' ? 0.62 : 0.56
    if (full) {
      box(body, DARK, -w, w, barY - 0.01, barY + 0.035, barU - 0.17, barU + 0.17, { warp: null })
      box(body, C('#2a3446'), -0.11, 0.11, barY + 0.03, barY + 0.115, barU - 0.14, barU + 0.14, { warp: null })
    }
    for (const s of [-1, 1])
      box(lamps, SIREN_OFF, s * 0.12, s * w, barY + 0.03, barY + 0.115, barU - 0.13, barU + 0.13, {
        warp: null, tag: s < 0 ? 'sirenL' : 'sirenR',
        shape: (p) => (Math.abs(p[0]) > 0.3 && p[1] > barY + 0.1 ? [p[0] - s * 0.05, p[1], p[2]] : p),
      })
    if (full)
      for (const s of [-1, 1]) {
        const y = barY + 0.08
        halo(fx, [s * 0.36, y, barU], 0.85, s < 0 ? 'haloL' : 'haloR')
      }
  }
  if (stealth) {
    // Hidden strobes: behind the windscreen, in the grille and on the parcel shelf.
    for (const s of [-1, 1]) {
      const tag = s < 0 ? 'sirenL' : 'sirenR'
      box(lamps, STROBE_OFF, s * 0.08, s * 0.36, 1.13, 1.16, 0.16, 0.2, { warp: null, tag, shape: (p) => [p[0], p[1], p[2] + (1.16 - p[1]) * 1.6] })
      box(lamps, STROBE_OFF, s * 0.3, s * 0.5, 0.3, 0.335, nose(0.32) - 0.03, nose(0.32) + 0.018, { tag })
      box(lamps, STROBE_OFF, s * 0.08, s * 0.34, 0.93, 0.955, -1.62, -1.56, { warp: null, tag })
      if (full) halo(fx, [s * 0.22, 1.15, 0.3], 0.5, s < 0 ? 'haloL' : 'haloR')
    }
  }
  let covertAt = null
  if (covert) {
    // The same three hiding places as the KSS Ghost's, found on any body: under the head of the
    // screen, in the grille and at the foot of the rear glass. And a whip aerial on the roof's tail.
    const [[ou, oy], [su, sy], [ru, ry]] = st.green, rearTop = st.green.at(-1)
    const yS = ry - 0.07, uS = ru + ((su - ru) * (ry - yS)) / (ry - sy) - 0.05
    const g = st.grille, yG = (g[0] + g[1]) / 2, wS = Math.min(0.36, st.ghw * (1 - st.tumble) - 0.1)
    covertAt = [yS, uS]
    for (const sd of [-1, 1]) {
      const tag = sd < 0 ? 'sirenL' : 'sirenR'
      box(lamps, STROBE_OFF, sd * 0.08, sd * wS, yS - 0.03, yS, uS - 0.04, uS, { warp: null, tag })
      box(lamps, STROBE_OFF, sd * g[2] * 0.35, sd * g[2] * 0.85, yG - 0.018, yG + 0.018, nose(yG) - 0.03, nose(yG) + 0.012, { tag })
      box(lamps, STROBE_OFF, sd * 0.08, sd * Math.min(0.34, wS), oy + 0.04, oy + 0.065, ou + 0.1, ou + 0.16, { warp: null, tag })
      if (full) halo(fx, [sd * 0.22, yS - 0.015, uS - 0.02], 0.26, sd < 0 ? 'haloL' : 'haloR')
    }
    if (official) {
      // Two pairs of antennas along the level roof, the rear pair taller. Drawn at every distance, and thicker
      // on the far models: they are what tells the car apart in traffic.
      const flat = st.green.filter((p) => p[1] >= st.roof - 0.045).map((p) => p[0])
      const back = Math.min(...flat) + 0.14, front = Math.max(...flat) - 0.2
      const x = st.ghw * (1 - st.tumble) * 0.62, t = hero ? 0.006 : full ? 0.01 : 0.016
      for (const [u, tall] of [[back, 0.85], [front, 0.6]])
        for (const s of [-1, 1]) {
          const base = st.roof + 0.03
          if (full) box(body, TRIM, s * x - 0.03, s * x + 0.03, st.roof - 0.06, base, u - 0.03, u + 0.03, { warp: null })
          box(body, TRIM, s * x - t, s * x + t, full ? base : st.roof - 0.06, base + tall, u - t, u + t, { warp: null })
        }
    } else if (full) {
      const uA = rearTop[0] + 0.12, yA = (rearTop[1] + st.roof) / 2
      box(body, TRIM, -0.025, 0.025, yA - 0.01, yA + 0.012, uA - 0.025, uA + 0.025, { warp: null })
      box(body, TRIM, -0.004, 0.004, yA + 0.012, yA + (hero ? 0.62 : 0.55), uA - 0.004, uA + 0.004, { warp: null, skip: hero ? '' : 'ab' })
    }
  }
  if (v === 0) {
    if (full) box(body, TRIM, -0.4, 0.4, barY - 0.01, barY + 0.03, barU - 0.13, barU + 0.13, { warp: null })
    box(body, C('#ffc939'), -0.36, 0.36, barY + 0.03, barY + 0.132, barU - 0.09, barU + 0.09, { warp: null, shape: (p) => (p[1] > barY + 0.1 ? [p[0] * 0.92, p[1], p[2]] : p) })
  }
  if (roofKit) {
    // The level part of the roof, clear of a taxi's sign.
    const level = st.green.filter((p) => p[1] >= st.roof - 0.045).map((p) => p[0])
    const lead = Math.min(Math.max(...level) - 0.1, v === 0 ? barU - 0.32 : Infinity), trail = Math.min(...level) + 0.12
    const reach = st.ghw * (1 - st.tumble) - 0.1
    if (roofKit === 3) {
      // A luggage box on two bars: a rounded lid over a dark tray, longer at the nose than the tail.
      const b1 = rally ? Math.min(lead, -0.45) : lead - 0.05, b0 = Math.max(trail, b1 - 1.7), wide = Math.min(0.42, reach), y = st.roof + 0.045
      for (const u of [b0 + (b1 - b0) * 0.2, b0 + (b1 - b0) * 0.75]) box(body, BAR, -reach, reach, st.roof - 0.02, y, u - 0.025, u + 0.025, { warp: null })
      box(body, TRIM, -wide, wide, y, y + 0.05, b0, b1, { warp: null })
      const lid = (p) => (p[1] > y + 0.1 ? [p[0] * 0.84, p[1] - (p[2] > (b0 + b1) / 2 ? 0.05 : 0), p[2] > (b0 + b1) / 2 ? b1 - 0.3 : b0 + 0.1] : p)
      box(body, GLOSS_BLACK, -wide, wide, y + 0.05, y + 0.17, b0, b1, { warp: null, shape: lid })
      for (const s of [-1, 1]) box(body, CHROME, s * wide, s * (wide + 0.006), y + 0.052, y + 0.068, (b0 + b1) / 2 - 0.05, (b0 + b1) / 2 + 0.05, { warp: null, skip: s > 0 ? 'a' : 'b' })
    } else if (roofKit === 1) {
      // A rack: two rails on four feet with bars across. A ladder rack stands taller, with more rungs.
      const ladder = roofKind === 'Ladder rack'
      const y = st.roof + (ladder ? 0.11 : 0.05), bars = (lead - trail > 1.6 ? 4 : lead - trail > 1 ? 3 : 2) + (ladder ? 2 : 0)
      for (const s of [-1, 1]) {
        box(body, BAR, s * (reach - 0.02), s * (reach + 0.02), y, y + 0.035, trail, lead, { warp: null })
        for (const u of [trail + 0.04, lead - 0.09]) box(body, BAR, s * (reach - 0.028), s * (reach + 0.028), st.roof - 0.08, y, u, u + 0.05, { warp: null, skip: 'cd' })
      }
      for (let k = 0; k < bars; k++) {
        const u = trail + 0.06 + ((lead - trail - 0.12) * k) / (bars - 1)
        box(body, BAR, -reach + 0.02, reach - 0.02, y + 0.004, y + 0.03, u - 0.022, u + 0.022, { warp: null, skip: 'ab' })
      }
    } else {
      // A light bar across the front of the roof. Its lamps come on with the headlamps.
      const onScoop = rally, u = onScoop ? -0.2 : lead + 0.02, y = onScoop ? 1.5 : st.roof + 0.012, half = Math.min(0.52, reach)
      box(body, TRIM, -half, half, y, y + 0.09, u - 0.05, u + 0.03, { warp: null })
      if (!onScoop) for (const s of [-1, 1]) box(body, TRIM, s * (half - 0.14), s * (half - 0.08), st.roof - 0.07, y, u - 0.04, u + 0.02, { warp: null, skip: 'cd' })
      const cells = 6, pitch = (half * 2 - 0.04) / cells
      for (let k = 0; k < cells; k++) {
        const x = -half + 0.02 + pitch * (k + 0.5)
        box(lamps, HEAD_OFF, x - pitch * 0.44, x + pitch * 0.44, y + 0.013, y + 0.077, u + 0.02, u + 0.036, { warp: null, tag: 'head', skip: 'c' })
      }
    }
  }
  // Spoilers.
  if (build.wing && full && !marked) {
    const [wu, wy] = st.wing,
      big = build.wing === 2,
      wingCol = C('#0c111b')
    const swapped = st.top.map(([u, y]) => [y, u])
    if (style === 'van' && build.wing > 2) {
      if (build.wing === 3) {
        // A ladder up the back, beside the plate, to reach the roof rack.
        for (const x of [0.2, 0.48]) box(body, STEEL, x, x + 0.028, 0.86, st.roof - 0.06, -h - 0.075, -h - 0.047, { warp: null })
        for (let k = 0; k < 5; k += hero ? 1 : 3) box(body, STEEL, 0.21, 0.49, 0.93 + k * 0.24, 0.955 + k * 0.24, -h - 0.075, -h - 0.047, { warp: null, skip: 'ab' })
        if (hero) for (const y of [0.9, st.roof - 0.16]) for (const x of [0.2, 0.48]) box(body, STEEL, x, x + 0.028, y, y + 0.03, -h - 0.06, -h + 0.1, { warp: null })
      } else {
        // An air-conditioning pod with a slatted intake.
        box(body, C('#d9dee3'), -0.5, 0.5, st.roof - 0.02, st.roof + 0.15, -1.5, -0.6, { warp: null, shape: (p) => (p[1] > st.roof ? [p[0] * 0.86, p[1], p[2] > -1 ? p[2] - 0.16 : p[2] + 0.05] : p) })
        for (let k = 0; k < (hero ? 5 : 1); k++) box(body, DARK, -0.36, 0.36, st.roof + 0.148, st.roof + 0.156, -1.36 + k * 0.1, -1.32 + k * 0.1, { warp: null })
      }
    } else if (family !== 'bakkie' && build.wing === 3) {
      // A ducktail: the edge of the boot or tailgate kicked up in one sweep, right across the car.
      const front = -h + 0.27, y0 = reach(swapped, front, 1), y1 = reach(swapped, -h + 0.06, 1)
      box(body, paint, -hw * 0.9, hw * 0.9, y1 - 0.05, y1 + 0.075, -h - 0.03, front, { shape: (p) => (p[2] > -h + 0.1 ? [p[0], p[1] > y1 ? y0 - 0.002 : y0 - 0.03, p[2]] : [p[0], p[1] - (Math.abs(p[0]) > hw * 0.8 && p[1] > y1 ? 0.02 : 0), p[2]]) })
      box(body, GLOSS_BLACK, -hw * 0.86, hw * 0.86, y1 + 0.066, y1 + 0.08, -h - 0.036, -h - 0.006)
    } else if (family !== 'bakkie' && build.wing === 4) {
      // A swan-neck wing: the blade hangs from two arms that curve over it, so the air under it runs clean.
      const roofy = family === 'hatch', half = roofy ? 0.74 : hw * 0.9, y = roofy ? wy + 0.05 : wy + 0.13, ub = roofy ? wu - 0.1 : -h + 0.02
      const foil = (p) => (p[2] > ub + 0.2 ? [p[0], p[1] - 0.03, p[2]] : p)
      box(body, CARBON, -half, half, y, y + 0.03, ub, ub + 0.28, { warp: null, shape: foil })
      box(body, C(look.badge), -half, half, y + 0.03, y + 0.045, ub - 0.004, ub + 0.012, { warp: null })
      for (const s of [-1, 1]) {
        box(body, CARBON, s * half, s * (half + 0.014), y - 0.11, y + 0.07, ub - 0.02, ub + 0.31, { warp: null, shape: (p) => (p[2] > ub + 0.2 && p[1] < y ? [p[0], p[1] + 0.06, p[2]] : p) })
        const x = roofy ? 0.4 : 0.44, foot = roofy ? st.roof - 0.09 : Math.max(0.5, reach(swapped, ub + 0.42, 1)) - 0.03, uf = roofy ? ub + 0.62 : ub + 0.42
        // Up from the body, over the leading edge and down on to the blade.
        box(body, wingCol, s * x, s * (x + 0.022), foot, y + 0.09, uf - 0.07, uf + 0.05, { warp: null, shape: (p) => (p[1] > foot + 0.02 ? [p[0], p[1], p[2] - (uf - ub - 0.3)] : p) })
        box(body, wingCol, s * x, s * (x + 0.022), y + 0.02, y + 0.09, ub + 0.08, ub + 0.33, { warp: null, shape: (p) => (p[2] < ub + 0.1 && p[1] > y + 0.05 ? [p[0], p[1] - 0.03, p[2]] : p) })
      }
    } else if (family === 'hatch') {
      // Roof-edge lip, or a tailgate wing below the roof line.
      const lipW = big ? 0.72 : st.lipW ?? 0.68, lipY = big ? wy : wy - 0.028, foot = Math.min(1.2, wy - 0.12)
      box(body, big ? wingCol : paint, -lipW, lipW, lipY, lipY + 0.04, big ? -2.0 : -1.62, big ? -1.72 : -1.36, { warp: null, shape: (p) => (p[2] < -1.6 ? p : [p[0], p[1] + 0.045, p[2]]) })
      if (big) for (const s of [-1, 1]) {
        box(body, wingCol, s * 0.72, s * 0.75, wy - 0.07, wy + 0.07, -2.0, -1.7, { warp: null })
        box(body, wingCol, s * 0.42, s * 0.46, foot, wy, -1.86, -1.76, { warp: null, shape: (p) => (p[1] < wy - 0.05 ? [p[0], p[1], p[2] + 0.2] : p) })
      }
    } else if (family === 'saloon') {
      // A lip on the boot lid, or a wing on two posts above it.
      const deckY = reach(st.top.map(([u, y]) => [y, u]), -h + 0.2, 1)
      const lidY = Number.isFinite(deckY) ? deckY : wy - 0.05
      if (big) {
        box(body, wingCol, -hw * 0.86, hw * 0.86, wy + 0.08, wy + 0.115, -h + 0.04, -h + 0.32, { warp: null })
        for (const s of [-1, 1]) {
          box(body, wingCol, s * hw * 0.86, s * (hw * 0.86 + 0.03), wy + 0.02, wy + 0.15, -h + 0.03, -h + 0.34, { warp: null })
          box(body, wingCol, s * 0.46, s * 0.5, lidY - 0.02, wy + 0.085, -h + 0.14, -h + 0.24, { warp: null })
        }
      } else box(body, paint, -hw * 0.82, hw * 0.82, lidY - 0.01, lidY + 0.035, -h + 0.08, -h + 0.22, { warp: null, shape: (p) => (p[2] > -h + 0.15 ? [p[0], p[1] - 0.025, p[2]] : p) })
    } else if (family === 'coupe') {
      if (big) {
        box(body, wingCol, -0.86, 0.86, wy, wy + 0.035, -2.18, -1.9, { warp: null })
        box(body, CHROME, -0.86, 0.86, wy + 0.035, wy + 0.042, -1.93, -1.9, { warp: null })
        for (const s of [-1, 1]) {
          box(body, wingCol, s * 0.86, s * 0.89, wy - 0.08, wy + 0.08, -2.19, -1.88, { warp: null })
          box(body, wingCol, s * 0.5, s * 0.54, 0.89, wy, -2.08, -1.96, { warp: null })
        }
      } else box(body, wingCol, -0.8, 0.8, 0.9, 0.95, -2.17, -2.02, { shape: (p) => (p[2] > -2.1 ? [p[0], Math.min(p[1], 0.915), p[2]] : p) })
    } else if (style === 'van') {
      box(body, wingCol, -0.84, 0.84, wy, wy + (big ? 0.1 : 0.045), big ? -2.62 : -2.56, -2.28, { warp: null, shape: (p) => (p[2] > -2.4 ? [p[0], Math.min(p[1], wy + 0.03), p[2]] : p) })
      if (big) for (const s of [-1, 1]) box(body, wingCol, s * 0.84, s * 0.87, wy - 0.06, wy + 0.12, -2.62, -2.3, { warp: null })
    }
  }

  // Additive effects: underglow, boost flames and beacon halos.
  function halo(S, c, size, tag) {
    const n = 8
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2
      // One fan faces fore and aft, one lies flat. Rim vertices stay black.
      const rim = (a, flat) => (flat ? [c[0] + size * 0.6 * Math.cos(a), c[1] + 0.02, c[2] + size * 0.6 * Math.sin(a)] : [c[0] + size * Math.cos(a), c[1] + size * 0.6 * Math.sin(a), c[2]])
      for (const flat of [0, 1]) {
        const start = S.pos.length / 3
        S.tri(c, rim(a0, flat), rim(a1, flat), BLACK)
        if (S.pos.length / 3 > start) (S.tags[tag] ??= []).push(start)
      }
    }
  }
  const glowMeta = []
  let glowColor = null
  // Optional mounted underglow LED rail hardware (visible even when glow === 0 or by day).
  if (custom && glowZone > 0) {
    const railCol = build.glow && lights[build.glow] && lights[build.glow] !== 'off' ? C(lights[build.glow]) : C('#364354')
    const wantSides = glowZone === 1 || glowZone === 3 || glowZone === 5
    const wantFront = glowZone === 2 || glowZone === 3
    const wantRear = glowZone === 4
    const ry = Math.max(0.11, st.sill - 0.03)
    if (wantSides) {
      for (const s of [-1, 1]) {
        const xIn = s * (hw - 0.14), xOut = s * (hw - 0.09)
        const c = glowZone === 5 && s > 0 && build.glow ? railCol.map((v) => 1 - v * 0.7) : railCol
        box(body, c, Math.min(xIn, xOut), Math.max(xIn, xOut), ry, ry + 0.025, st.ra + st.arch + 0.12, st.fa - st.arch - 0.12, { warp: null })
      }
    }
    if (wantFront) box(body, railCol, -hw * 0.68, hw * 0.68, ry, ry + 0.025, h - 0.16, h - 0.09, { warp: null })
    if (wantRear) box(body, railCol, -hw * 0.68, hw * 0.68, ry, ry + 0.025, -h + 0.09, -h + 0.16, { warp: null })
  }
  if (build.glow && lights[build.glow] && lights[build.glow] !== 'off' && full) {
    // City roads reach 0.098 m and car origins sit at 0.07 m. Stay below
    // the lowest chassis, with the bright edge visible in chase view.
    const neon = C(lights[build.glow]), y = 0.05
    glowColor = neon
    const pushGlowVert = (idx, power, uVal, xVal = 0) => {
      glowMeta.push([idx, power, uVal / (h || 1), xVal / (hw || 1)])
    }
    const addGlowQuad = (a, b, c, d, pA, pB, pC, pD) => {
      const start = fx.triangles * 3
      const colA = neon.map((v) => v * pA)
      fx.quad(a, b, c, d, colA)
      if (fx.triangles * 3 > start) {
        const cols = [pA, pB, pC, pA, pC, pD]
        const verts = [a, b, c, a, c, d]
        for (let k = 0; k < 6; k++) {
          const pk = cols[k]
          for (let ch = 0; ch < 3; ch++) fx.col[(start + k) * 3 + ch] = neon[ch] * pk
          pushGlowVert(start + k, pk, verts[k][2], verts[k][0])
        }
      }
    }
    if (glowZone === 0) {
      // Follow the perimeter of the chassis with rounded corners. Fade in
      // linear colour space, allowing for the display gamma near the edge.
      const ring = (d) => {
        const points = []
        for (let i = 0; i < 4; i++) {
          const x = (i === 0 || i === 3 ? 1 : -1) * (hw - 0.29)
          const u = (i < 2 ? 1 : -1) * (h - 0.24)
          for (let j = 0; j <= 3; j++) {
            const angle = (i + j / 3) * Math.PI / 2
            points.push([x + d * Math.cos(angle), y, u + d * Math.sin(angle)])
          }
        }
        return points
      }
      let inside = ring(0.23)
      const core = neon.map((x) => x * 0.58)
      for (let i = 0; i < inside.length; i++) {
        const start = fx.pos.length / 3
        fx.tri([0, y, 0], inside[i], inside[(i + 1) % inside.length], core)
        if (fx.pos.length / 3 > start) {
          pushGlowVert(start, 0.58, 0, 0)
          pushGlowVert(start + 1, 0.58, inside[i][2], inside[i][0])
          pushGlowVert(start + 2, 0.58, inside[(i + 1) % inside.length][2], inside[(i + 1) % inside.length][0])
        }
      }
      let innerColor = core, innerPower = 0.58
      for (const [distance, power] of [[0.52, 0.14], [0.78, 0.014], [1.14, 0]]) {
        const outside = ring(distance), outerColor = neon.map((x) => x * power)
        for (let i = 0; i < inside.length; i++) {
          const j = (i + 1) % inside.length
          const start = fx.triangles * 3
          fx.quad(inside[i], outside[i], outside[j], inside[j], innerColor)
          for (const k of [1, 2, 4])
            for (let c = 0; c < 3; c++) fx.col[(start + k) * 3 + c] = outerColor[c]
          if (fx.triangles * 3 > start) {
            pushGlowVert(start, innerPower, inside[i][2], inside[i][0])
            pushGlowVert(start + 1, power, outside[i][2], outside[i][0])
            pushGlowVert(start + 2, power, outside[j][2], outside[j][0])
            pushGlowVert(start + 3, innerPower, inside[i][2], inside[i][0])
            pushGlowVert(start + 4, power, outside[j][2], outside[j][0])
            pushGlowVert(start + 5, innerPower, inside[j][2], inside[j][0])
          }
        }
        inside = outside
        innerColor = outerColor
        innerPower = power
      }
    } else {
      // Targeted underglow zones: sideways rocker rails, front lip, rear diffuser, or dual-colour split sides.
      const wantSides = glowZone === 1 || glowZone === 3 || glowZone === 5
      const wantFront = glowZone === 2 || glowZone === 3
      const wantRear = glowZone === 4
      if (wantSides) {
        const u0 = st.ra + st.arch * 0.45, u1 = st.fa - st.arch * 0.45
        for (const s of [-1, 1]) {
          addGlowQuad([s * (hw - 0.18), y, u0], [s * (hw + 0.08), y, u0], [s * (hw + 0.08), y, u1], [s * (hw - 0.18), y, u1], 0.35, 0.72, 0.72, 0.35)
          addGlowQuad([s * (hw + 0.08), y, u0 - 0.15], [s * (hw + 0.55), y, u0 - 0.25], [s * (hw + 0.55), y, u1 + 0.25], [s * (hw + 0.08), y, u1 + 0.15], 0.72, 0.2, 0.2, 0.72)
          addGlowQuad([s * (hw + 0.55), y, u0 - 0.25], [s * (hw + 1.05), y, u0 - 0.4], [s * (hw + 1.05), y, u1 + 0.4], [s * (hw + 0.55), y, u1 + 0.25], 0.2, 0, 0, 0.2)
        }
      }
      if (wantFront) {
        const x0 = -hw * 0.78, x1 = hw * 0.78
        addGlowQuad([x0, y, h - 0.2], [x1, y, h - 0.2], [x1, y, h + 0.14], [x0, y, h + 0.14], 0.38, 0.38, 0.78, 0.78)
        addGlowQuad([x0 - 0.25, y, h + 0.14], [x1 + 0.25, y, h + 0.14], [x1 + 0.52, y, h + 0.62], [x0 - 0.52, y, h + 0.62], 0.78, 0.78, 0.22, 0.22)
        addGlowQuad([x0 - 0.52, y, h + 0.62], [x1 + 0.52, y, h + 0.62], [x1 + 0.75, y, h + 1.1], [x0 - 0.75, y, h + 1.1], 0.22, 0.22, 0, 0)
      }
      if (wantRear) {
        const x0 = -hw * 0.78, x1 = hw * 0.78
        addGlowQuad([x0, y, -h + 0.2], [x1, y, -h + 0.2], [x1, y, -h - 0.14], [x0, y, -h - 0.14], 0.38, 0.38, 0.78, 0.78)
        addGlowQuad([x0 - 0.25, y, -h - 0.14], [x1 + 0.25, y, -h - 0.14], [x1 + 0.52, y, -h - 0.62], [x0 - 0.52, y, -h - 0.62], 0.78, 0.78, 0.22, 0.22)
        addGlowQuad([x0 - 0.52, y, -h - 0.62], [x1 + 0.52, y, -h - 0.62], [x1 + 0.75, y, -h - 1.1], [x0 - 0.75, y, -h - 1.1], 0.22, 0.22, 0, 0)
      }
    }
  }
  // Tail pipes as [x, y, radius]: the standard ones, a pair in place of each, or one big bore.
  // Side pipes leave under the doors just ahead of the rear wheels, pointing out: [x, y, radius, u, side].
  const sidePipes = pipeKind === 'Side pipes'
  const tips = sidePipes
    ? [-1, 1].map((s) => [s * (hw + 0.02), st.sill + 0.02, 0.04, st.ra + st.arch + 0.16, s])
    : pipes === 3
      ? [-1, 1].flatMap((s) => [0.4, 0.52].map((x) => [s * x, st.exhaust[0][1], 0.043]))
      : pipes === 4
        ? [[-0.062, st.exhaust[0][1] + 0.01, 0.052], [0.062, st.exhaust[0][1] + 0.01, 0.052]]
    : st.exhaust.flatMap(([x, y]) => (pipes === 1 ? [[x - 0.062, y, 0.036], [x + 0.062, y, 0.036]] : [[x, y, pipes === 2 ? 0.064 : 0.042]]))
  const flames = []
  const flameOrigins = []
  const recordFlame = (start, tag, bx, by, bz) => {
    flames.push([start, tag])
    const pArr = fx.pos
    const b = start * 3
    flameOrigins.push([
      start, tag,
      pArr[b], pArr[b + 1], pArr[b + 2],
      pArr[b + 3], pArr[b + 4], pArr[b + 5],
      pArr[b + 6], pArr[b + 7], pArr[b + 8],
      bx, by, bz,
    ])
  }
  // A centre exit leaves through a carbon surround.
  if (pipes === 4) box(body, CARBON, -0.16, 0.16, st.exhaust[0][1] - 0.065, st.exhaust[0][1] + 0.085, -h + 0.08, -h - 0.022, { warp: null, skip: 'c' })
  if (full)
    for (const [x, y, rad, along, side] of tips) {
      if (side) {
        // A short chrome stub out of the sill. Flames, like the pipe, point sideways.
        const sides = hero ? 14 : 6, at = (a, q, xx) => [xx, y + q * Math.sin(a), along + q * Math.cos(a)]
        const x0 = side * (hw - 0.12), x1 = x
        for (let k = 0; k < sides; k++) {
          const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2
          body.quad(at(a0, rad, x0), at(a1, rad, x0), at(a1, rad, x1), at(a0, rad, x1), CHROME, [0, Math.sin(am), -Math.cos(am)])
          body.tri(at(a0, rad, x1), at(a1, rad, x1), [x1 - side * 0.04, y, along], DARK, [side, 0, 0])
        }
        for (const [flare, len, tag] of [[0.05, 0.36, 'flame'], [0.025, 0.2, 'core']])
          for (let k = 0; k < 5; k++) {
            const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2, start = fx.pos.length / 3
            fx.tri([x1, y + lift + flare * Math.sin(a0), along + flare * Math.cos(a0)], [x1, y + lift + flare * Math.sin(a1), along + flare * Math.cos(a1)], [x1 + side * len, y + lift, along], BLACK)
            recordFlame(start, tag, x1, y + lift, -along)
          }
        continue
      }
      const u = -h - 0.01
      if (hero) {
        // A round tip with a rolled edge and a dark bore.
        const sides = hero ? 14 : 6, bore = rad * 0.72
        const at = (a, q, uu) => [x + q * Math.cos(a), y + q * Math.sin(a), uu]
        for (let k = 0; k < sides; k++) {
          const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2, am = (a0 + a1) / 2
          body.quad(at(a0, rad, u + 0.1), at(a1, rad, u + 0.1), at(a1, rad, u - 0.04), at(a0, rad, u - 0.04), CHROME, [Math.cos(am), Math.sin(am), 0])
          body.quad(at(a0, rad, u - 0.04), at(a1, rad, u - 0.04), at(a1, bore, u - 0.04), at(a0, bore, u - 0.04), CHROME, [0, 0, -1])
          body.tri(at(a0, bore, u - 0.04), at(a1, bore, u - 0.04), [x, y, u + 0.01], DARK, [0, 0, -1])
        }
      } else {
        box(body, CHROME, x - 0.045, x + 0.045, y - 0.035, y + 0.035, u - 0.03, u + 0.1, { warp: null })
        box(body, DARK, x - 0.032, x + 0.032, y - 0.024, y + 0.024, u - 0.034, u - 0.03, { warp: null })
      }
      // Boost flames belong to the car, not to the leaning body, so they are lifted by hand.
      const wide = rad / 0.042
      for (const [flare, len, tag] of [[0.055 * wide, 0.46, 'flame'], [0.028 * wide, 0.26, 'core']])
        for (let k = 0; k < 5; k++) {
          const a0 = (k / 5) * Math.PI * 2, a1 = ((k + 1) / 5) * Math.PI * 2, start = fx.pos.length / 3
          fx.tri([x + flare * Math.cos(a0), y + lift + flare * Math.sin(a0), u - 0.03], [x + flare * Math.cos(a1), y + lift + flare * Math.sin(a1), u - 0.03], [x, y + lift, u - len], BLACK)
          recordFlame(start, tag, x, y + lift, -(u - 0.03))
        }
    }

  // Assemble.
  const group = new THREE.Group()
  group.name = 'car' + v
  const chassis = new THREE.Group()
  chassis.name = 'chassis'
  chassis.position.y = lift
  group.add(chassis)
  const disposables = []
  const keep = (x) => (disposables.push(x), x)
  const add = (parent, name, soup, material, crease) => {
    if (!soup.triangles) return null
    const mesh = new THREE.Mesh(keep(soup.geometry(crease)), keep(material))
    mesh.name = name
    parent.add(mesh)
    return mesh
  }
  if (!full) {
    // Static wheels share the body mesh.
    const W = wheelGeometry(r, st.tyre, 0, build.finish, 'far')
    for (const [x, u, flip] of [[1, st.fa, 1], [-1, st.fa, -1], [1, st.ra, 1], [-1, st.ra, -1]])
      for (let i = 0; i < W.pos.length; i += 9) {
        const p = [0, 1, 2].map((k) => [W.pos[i + k * 3] * flip + (x * st.track) / 2, W.pos[i + k * 3 + 1] + r, -W.pos[i + k * 3 + 2] * flip + u])
        body.tri(p[0], p[1], p[2], W.col.slice(i, i + 3), [p[0][0] + p[1][0] + p[2][0] - (3 * x * st.track) / 2, p[0][1] + p[1][1] + p[2][1] - 3 * r, p[0][2] + p[1][2] + p[2][2] - 3 * u])
      }
  }
  // Paint and glass carry a clear coat (carPaint.js). Trim, tyres and bumpers stay matt.
  // A special paint changes the painted faces only: trim keeps the standard surface.
  const special = coat !== COATS[0]
  // Crash dents (impacts.js), one set for every material on the car so lamps and plates move with
  // the panels they sit in. Sized from the body as built.
  const dentU = dentUniforms()
  const bodyMesh = add(chassis, 'body', body, lacquer(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: coat.roughness, metalness: coat.metalness }), { mixed: true, finish: special ? { strength: coat.strength, pearl: coat.pearl, trim: [COATS[0].roughness, COATS[0].metalness] } : null, dirt, dent: dentU }), level.crease)
  bodyMesh.castShadow = true
  {
    const g = bodyMesh.geometry
    g.computeBoundingBox()
    const b = g.boundingBox
    // The panels' half width, not the mirrors'.
    dentU.uDentBox.value.set(Math.min(Math.max(-b.min.x, b.max.x), hw + 0.02), (b.max.z - b.min.z) / 2, b.max.y, (b.max.z + b.min.z) / 2)
  }
  coats(bodyMesh.geometry, paint, [GLASS, SCREEN], [GLOSS_BLACK])
  if (full) {
    const pane = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: tint.metal ?? 0.08, emissive: 0x04070b, envMapIntensity: tint.metal ? 1.85 : 1.3 })
    if (seeIn) {
      pane.transparent = true
      pane.opacity = tint.opacity
    }
    add(chassis, 'glass', glass, lacquer(pane, { glass: true, dirt, dent: dentU }), 20)
  }
  const lampMesh = add(chassis, 'lamps', lamps, mirrors(dentable(lampMaterial(), dentU)), 20)
  let wheels = null, brakes = null, signs = null, plate = null
  if (full) {
    const wf = WHEEL_FINISHES[build.finish ?? 0] ?? WHEEL_FINISHES[0]
    const W = wheelGeometry(r, st.tyre, build.rims ?? 0, build.finish ?? 0, hero ? 'alloy' : 'plain', casing)
    const wheelMat = mirrors(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02 }))
    wheelMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimRough = { value: wf.rough }
      shader.uniforms.uRimMetal = { value: wf.metal }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rimMask;\nvarying float vRim;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRim = rimMask;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRimRough, uRimMetal;\nvarying float vRim;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.88, uRimRough, vRim);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.02, uRimMetal, vRim);')
    }
    wheelMat.customProgramCacheKey = () => 'kassie-wheel-pbr'
    wheels = new THREE.InstancedMesh(keep(W.geometry(hero ? 40 : 35)), keep(wheelMat), 4)
    wheels.name = 'wheels'
    wheels.castShadow = true
    group.add(wheels)
    if (hero) {
      brakes = new THREE.InstancedMesh(keep(caliperGeometry(r, st.tyre, caliper).geometry(30)), keep(mirrors(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.45 }))), 4)
      brakes.name = 'brakes'
      group.add(brakes)
    }
    const decal = texture(v, build, hero)
    if (decal) {
      keep(decal.map)
      // His own number, on the picture the car has already: nothing new is made for it.
      plate = (text, prov, turn) => { paintPlate(decal.g, text, prov, turn); decal.map.needsUpdate = true }
      if (v === 0) {
        const ink = 0.3 * paint[0] + 0.59 * paint[1] + 0.11 * paint[2] > 0.16 ? '#0d1526' : '#fdf3d8'
        signs = (look) => { paintSigns(decal.g, { ink, ...look }); decal.map.needsUpdate = true }
      }
      const pos = [], uv = []
      const quad = (cell, c, right, w, hgt, lean = null) => {
        const [px, py, pw, ph] = cells[cell]
        const u0 = (px + 1) / 512, u1 = (px + pw - 1) / 512, v1 = 1 - (py + 1) / 256, v0 = 1 - (py + ph - 1) / 256
        const p = (a, b) => [(lean ? lean(c[1] + b * hgt / 2) : c[0]) + right[0] * a * w / 2, c[1] + b * hgt / 2, -(c[2] + right[2] * a * w / 2)]
        const corners = [[p(-1, -1), u0, v0], [p(1, -1), u1, v0], [p(1, 1), u1, v1], [p(-1, 1), u0, v1]]
        for (const i of [0, 1, 2, 0, 2, 3]) {
          pos.push(...corners[i][0])
          uv.push(corners[i][1], corners[i][2])
        }
      }
      if (plateU.length) {
        quad('plate', [0, st.plateF, plateU[0]], [-1, 0, 0], 0.48, 0.1)
        quad('plate', [0, st.plateR, plateU[1]], [1, 0, 0], 0.48, 0.1)
      }
      if (decal.used.door) {
        const [du, dy, dw] = st.door
        const scale = v === 4 ? 0.62 : 1
        for (const s of [-1, 1]) quad('door', [s * (hw + (rally ? 0.02 : 0.016)), dy + (rally ? 0.01 : 0), du], [0, 0, s], dw * scale, (dw * scale) / 2, full ? (y) => s * (hw * flank(y) + (rally ? 0.022 : 0.014)) : null)
      }
      if (decal.used.sign) {
        quad('sign', [0, barY + 0.08, barU + 0.094], [-1, 0, 0], 0.64, 0.09)
        quad('sign', [0, barY + 0.08, barU - 0.094], [1, 0, 0], 0.64, 0.09)
      }
      if (decal.used.rear) {
        const y = style === 'van' ? 1.42 : st.plateR + 0.15
        const u = style === 'van' ? -2.6 : tail(y) - 0.016
        quad('rear', [0, y, u], [1, 0, 0], style === 'van' ? 0.9 : 0.62, style === 'van' ? 0.22 : 0.1)
      }
      if (decal.used.words) {
        quad('slogan', [0, 0.9, tail(0.9) - 0.016], [1, 0, 0], 1.24, 0.31)
        quad('badge', [0, 1.19, tail(0.9) - 0.016], [1, 0, 0], 0.76, 0.19)
        // On the door it stands over the yellow line of the livery.
        for (const s of [-1, 1]) quad('badge', [0, 0.93, 0.3], [0, 0, s], 1.04, 0.26, (y) => s * (hw * flank(y) + 0.03))
      }
      if (pos.length) {
        const g = keep(new THREE.BufferGeometry())
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2))
        g.computeVertexNormals()
        const mesh = new THREE.Mesh(g, keep(dentable(new THREE.MeshStandardMaterial({ map: decal.map, transparent: true, alphaTest: 0.05, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), dentU)))
        mesh.name = 'decals'
        chassis.add(mesh)
      }
    }
  }
  const fxMesh = add(group, 'fx', fx, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }), 180)
  if (fxMesh) fxMesh.renderOrder = 2

  // Runtime state.
  // on: whether the lamp glows (lamps mesh only; others have no lampInfo).
  const paintTag = (mesh, soup, tag, col, on = false) => {
    const list = soup.tags[tag]
    if (!mesh || !list) return
    const a = mesh.geometry.attributes.color, info = mesh.geometry.attributes.lampInfo
    for (const i of list) {
      a.setXYZ(i, col[0], col[1], col[2])
      info?.setX(i, on ? 1 : 0)
    }
    a.needsUpdate = true
    if (info) info.needsUpdate = true
  }
  // Paint a lamp tag on one side only: −1 the left lamp (x < 0), 1 the right, 0 the middle one.
  const paintSide = (mesh, soup, tag, col, side, on = false) => {
    const list = soup.tags[tag]
    if (!mesh || !list) return
    const a = mesh.geometry.attributes.color, p = mesh.geometry.attributes.position, info = mesh.geometry.attributes.lampInfo
    for (const i of list) {
      const x = p.getX(i), at = x < -0.2 ? -1 : x > 0.2 ? 1 : 0
      if (at === side) {
        a.setXYZ(i, col[0], col[1], col[2])
        info?.setX(i, on ? 1 : 0)
      }
    }
    a.needsUpdate = true
    if (info) info.needsUpdate = true
  }
  const HEAD_BROKEN = C('#3a4048'), TAIL_BROKEN = C('#2a0a0e')
  const state = {
    spin: 0, head: null, tail: null, left: null, right: null, flame: null, flameKey: '', siren: false, phase: 0, steer: 0, indL: null, indR: null,
    brakeHeat: 0, brakeGlowQ: -1, haloLQ: -1, haloRQ: -1,
    broken: { head: [false, false, false], tail: [false, false, false] },
    // Wheels in place() order (front right, front left, rear right, rear left): toe and lean in radians.
    splay: [0, 0, 0, 0], tilt: [0, 0, 0, 0], shimmy: [0, 0, 0, 0], dentSplay: [0, 0, 0, 0], dents: null,
    wear: { smoke: 0, wobble: 0, sag: 0, windows: [0, 0], wheels: [0, 0, 0, 0] },
  }
  // A wheel's line: the worse of what the dents did and what carDamage.js says of the wheel itself.
  function aim() {
    const W = state.wear.wheels, mine = [W[1], W[0], W[3], W[2]]
    for (let i = 0; i < 4; i++) {
      const w = mine[i] ?? 0
      state.splay[i] = Math.max(state.dentSplay[i], w > 0.15 ? 0.1 * w : 0)
      state.tilt[i] = Math.max(state.dentSplay[i] * 0.6, w > 0.15 ? 0.09 * w : 0)
      state.shimmy[i] = w > 0.3 ? 1 : 0
    }
  }
  // Steam from under a damaged bonnet: one Points draw, made the first time it is wanted. Grey-white,
  // rising and drifting back over the bonnet as the car moves. Never flames.
  let steam = null
  const topAt = (u) => {
    let y = 0
    for (let i = 0; i + 1 < st.top.length; i++) {
      const [ua, ya] = st.top[i], [ub, yb] = st.top[i + 1]
      if ((ua - u) * (ub - u) <= 0 && ua !== ub) y = Math.max(y, ya + ((yb - ya) * (u - ua)) / (ub - ua))
    }
    return y
  }
  function makeSteam() {
    const n = hero ? 48 : 24, seed = new Float32Array(n * 3)
    for (let i = 0; i < n * 3; i++) seed[i] = (Math.sin(i * 12.9898 + v * 7.1) * 43758.5453) % 1 + (Math.sin(i * 12.9898 + v * 7.1) < 0 ? 1 : 0)
    const g = keep(new THREE.BufferGeometry())
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 3))
    const u = st.fa + 0.15
    const m = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: {
        uTime: { get value() { return (globalThis.performance?.now() ?? 0) / 1000 } },
        uAmount: { value: 0 }, uDrift: { value: 0 }, uScale: { value: 360 },
        uFrom: { value: new THREE.Vector3(0, topAt(u) + 0.02, -u) },
      },
      vertexShader: `attribute vec3 seed;
uniform float uTime, uAmount, uDrift, uScale;
uniform vec3 uFrom;
varying float vAlpha;
void main() {
  float life = 1.5 + seed.z * 0.9;
  float t = fract(uTime / life + seed.x);
  vec3 p = uFrom + vec3((seed.y - 0.5) * 0.55, 0.0, (seed.x - 0.5) * 0.35);
  p.y += t * (0.6 + 0.7 * seed.z);
  p.x += sin(uTime * 1.3 + seed.y * 6.28) * 0.14 * t;
  p.z += t * (0.3 + uDrift);
  float on = step(seed.y, 0.15 + uAmount);
  vAlpha = on * (1.0 - t) * smoothstep(0.0, 0.12, t) * (0.2 + 0.35 * uAmount);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (0.3 + 0.9 * t) * uScale / max(0.5, -mv.z);
}`,
      fragmentShader: `uniform float uAmount;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = 1.0 - dot(c, c) * 4.0;
  float a = vAlpha * d * d;
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.82, 0.83, 0.84), vec3(0.42, 0.42, 0.43), smoothstep(0.6, 1.0, uAmount)), a);
}`,
    }))
    steam = new THREE.Points(g, m)
    steam.name = 'steam'
    steam.frustumCulled = false
    steam.renderOrder = 3
    // Points are sized in pixels: scale them to the view so a puff is about half a metre across.
    const size = new THREE.Vector2()
    steam.onBeforeRender = (renderer, scene, camera) => { m.uniforms.uScale.value = renderer.getDrawingBufferSize(size).y * 0.5 * camera.projectionMatrix.elements[5] * 0.5 }
    chassis.add(steam)
  }
  // Lamps as they should be now: lit, off or broken, side by side.
  function lampsNow(head, tailLamp) {
    for (const [k, side] of [[0, -1], [1, 0], [2, 1]]) {
      paintSide(lampMesh, lamps, 'head', state.broken.head[k] ? HEAD_BROKEN : head ? HEAD_ON : HEAD_OFF, side, !state.broken.head[k] && !!head)
      paintSide(lampMesh, lamps, 'tail', state.broken.tail[k] ? TAIL_BROKEN : [TAIL_OFF, TAIL_ON, TAIL_BRAKE][tailLamp], side, !state.broken.tail[k] && tailLamp > 0)
    }
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3()
  let wheelsDirty = true, prevSpin = NaN, prevSteer = NaN
  function place(steer, force = false) {
    if (!wheels) return
    state.steer = steer
    if (!force && !wheelsDirty && state.spin === prevSpin && steer === prevSteer) return
    wheelsDirty = false
    prevSpin = state.spin
    prevSteer = steer
    const halfTrack = st.track * 0.5, frontTurn = -steer * 0.48
    let i = 0
    for (let axle = 0; axle < 2; axle++) {
      const u = axle === 0 ? st.fa : st.ra
      const turn = axle === 0 ? frontTurn : 0
      for (let side = 0; side < 2; side++) {
        const s = side === 0 ? 1 : -1
        // A wheel knocked out of line by a crash: toed out and leaning in at the top. A badly bent one
        // shimmies as it turns. The lean comes before the spin, or it would go round with the wheel.
        const toe = state.splay[i] + state.shimmy[i] * state.wear.wobble * 0.06 * Math.sin(state.spin), lean = state.tilt[i]
        e.set(s * -state.spin, turn + s * toe + (s < 0 ? Math.PI : 0), lean, 'YZX')
        q.setFromEuler(e)
        at.set(s * halfTrack - s * Math.abs(lean) * 0.25, r, -u)
        wheels.setMatrixAt(i, m.compose(at, q, one))
        if (brakes) {
          // Calipers turn with the steering and stay over the top of the disc.
          e.set(0, turn + (s < 0 ? Math.PI : 0), 0, 'YXZ')
          brakes.setMatrixAt(i, m.compose(at, q.setFromEuler(e), one))
        }
        i++
      }
    }
    wheels.instanceMatrix.needsUpdate = true
    wheels.boundingBox = wheels.boundingSphere = null
    if (brakes) {
      brakes.instanceMatrix.needsUpdate = true
      brakes.boundingBox = brakes.boundingSphere = null
    }
  }
  const hslTmp = new THREE.Color(), compCol = glowColor ? [1 - glowColor[0] * 0.7, 1 - glowColor[1] * 0.7, 1 - glowColor[2] * 0.7] : [1, 1, 1]
  let flamePrevMode = -1, flamePrevTick = -1, flamePrevBfQ = -1
  let glowPrevMode = '', glowPrevTime = -1, glowPrevFlareQ = -1, glowPrevSurge = -1, glowPrevShownQ = -1
  const SIREN_GLOW = C('#2f8dff').map((x) => x * 0.68), SIREN_CORE = C('#bce6ff').map((x) => x * 0.55)
  const FLAME = C('#2aa6ff'), CORE = C('#dff8ff')
  const SURGE_FLAME = C('#7e5cff'), SURGE_CORE = C('#c7fbff')
  const POP_FLAME = C('#ff7b1a'), POP_CORE = C('#fff0b5')
  function paintHalo(tag, power) {
    const list = fx.tags[tag]
    if (!fxMesh || !list) return
    const a = fxMesh.geometry.attributes.color
    const r = SIREN_GLOW[0] * power + SIREN_CORE[0] * power * power * 0.45
    const g = SIREN_GLOW[1] * power + SIREN_CORE[1] * power * power * 0.45
    const b = SIREN_GLOW[2] * power + SIREN_CORE[2] * power * power * 0.45
    for (const i of list) a.setXYZ(i, r, g, b)
    a.needsUpdate = true
  }
  function update(s = {}) {
    const speed = Number(s.speed) || 0, steer = Math.max(-1, Math.min(1, Number(s.steer) || 0)), time = Number(s.time) || 0
    const dt = Number.isFinite(s.dt) && s.dt > 0 ? Math.min(0.25, s.dt) : 0
    state.spin = Number.isFinite(s.dt) ? (state.spin + (speed * s.dt) / r) % (Math.PI * 2) : ((speed * time) / r) % (Math.PI * 2)
    place(steer)
    const lean = Math.min(Math.abs(speed) / 30, 1)
    chassis.rotation.z = steer * lean * 0.045
    // Tired springs: the body sits lower and bounces over the road.
    const sag = state.wear.sag
    chassis.position.y = lift - 0.07 * sag + (sag ? Math.sin(time * 9.5) * 0.012 * sag * Math.min(Math.abs(speed) / 15, 1) : 0)
    if (steam) steam.material.uniforms.uDrift.value = Math.min(Math.abs(speed) / 8, 2.5)
    // Indicators: signal −1 left, 1 right; hazard both. About 1.3 flashes a second.
    const blink = Math.floor(time * 2.6) % 2 === 0, signal = Number(s.signal) || 0
    const indL = !!((s.hazard || signal < 0) && blink), indR = !!((s.hazard || signal > 0) && blink)
    if (indL !== state.indL) paintTag(lampMesh, lamps, 'indL', (state.indL = indL) ? IND_ON : IND_OFF, !!indL)
    if (indR !== state.indR) paintTag(lampMesh, lamps, 'indR', (state.indR = indR) ? IND_ON : IND_OFF, !!indR)
    chassis.rotation.x = s.brake ? -0.014 * Math.min(Math.abs(speed) / 8, 1) : (s.boost || s.surge) ? 0.014 : 0
    const head = s.lights ? 1 : 0, tailLamp = s.brake ? 2 : s.lights ? 1 : 0
    if (head !== state.head || tailLamp !== state.tail) lampsNow((state.head = head), (state.tail = tailLamp))
    // Glowing heated brake calipers/rotors under heavy braking (zero extra draws/triangles).
    if (brakes) {
      if (Number.isFinite(s.brakeHeat)) state.brakeHeat = Math.max(0, Math.min(1, s.brakeHeat))
      else if (dt > 0) {
        if (s.brake && Math.abs(speed) > 8) state.brakeHeat = Math.min(1, state.brakeHeat + dt * (0.45 + Math.abs(speed) * 0.025))
        else state.brakeHeat = Math.max(0, state.brakeHeat - dt * (0.18 + Math.min(0.22, Math.abs(speed) * 0.004)))
      }
      const bq = Math.round(state.brakeHeat * 24)
      if (bq !== state.brakeGlowQ) {
        state.brakeGlowQ = bq
        const h0 = bq / 24
        const mat = brakes.material
        if (h0 <= 0.05) {
          mat.emissive.setRGB(0, 0, 0)
          mat.emissiveIntensity = 0
        } else {
          const hot = Math.min(1, (h0 - 0.05) / 0.95)
          mat.emissive.setRGB(hot, hot * hot * 0.34, hot * hot * hot * 0.08)
          mat.emissiveIntensity = 0.25 + hot * 1.1
        }
      }
    }
    // Two crisp flashes a side with smooth additive halo decay (authentic KSS blue/white LED bar).
    const beatF = (time * 12) % 8, beat = Math.floor(beatF), frac = beatF - beat
    const left = !!s.siren && (beat === 0 || beat === 2), right = !!s.siren && (beat === 4 || beat === 6)
    const decayL = !s.siren ? 0 : left ? 1 - frac * 0.28 : beat === 1 || beat === 3 ? Math.max(0, 0.52 * (1 - frac * 1.25)) : 0
    const decayR = !s.siren ? 0 : right ? 1 - frac * 0.28 : beat === 5 || beat === 7 ? Math.max(0, 0.52 * (1 - frac * 1.25)) : 0
    state.siren = !!s.siren
    state.phase = left ? -1 : right ? 1 : 0
    const off = stealth || covert ? STROBE_OFF : SIREN_OFF
    if (left !== state.left) paintTag(lampMesh, lamps, 'sirenL', (state.left = left) ? SIREN_ON : off, !!left)
    if (right !== state.right) paintTag(lampMesh, lamps, 'sirenR', (state.right = right) ? SIREN_ON : off, !!right)
    const hLQ = Math.round(decayL * 16), hRQ = Math.round(decayR * 16)
    if (hLQ !== state.haloLQ) { state.haloLQ = hLQ; paintHalo('haloL', hLQ / 16) }
    if (hRQ !== state.haloRQ) { state.haloRQ = hRQ; paintHalo('haloR', hRQ / 16) }
    // Dynamic boost, overdrive surge & exhaust backfire pop flames (stretches pooled fx tips cleanly).
    const backfire = Number(s.backfire) > 0.05 ? Math.min(1, Number(s.backfire)) : 0
    const surging = !!s.surge
    const boosting = !!s.boost
    const flameMode = boosting ? (surging ? 3 : 1) : backfire > 0 ? 2 : 0
    const pulseTick = flameMode === 0 ? 0 : Math.floor(time * 42)
    const bfQ = backfire > 0 ? Math.round(backfire * 10) : 0
    if ((flameMode !== flamePrevMode || pulseTick !== flamePrevTick || bfQ !== flamePrevBfQ) && flameOrigins.length) {
      flamePrevMode = flameMode; flamePrevTick = pulseTick; flamePrevBfQ = bfQ
      state.flame = flameMode ? 1 + (pulseTick % 3) : 0
      const posAttr = fxMesh.geometry.attributes.position
      const colAttr = fxMesh.geometry.attributes.color
      const flicker = flameMode === 0 ? 0 : 0.78 + 0.24 * Math.sin(time * 47.0) + 0.16 * Math.sin(time * 79.0)
      const lenScale = flameMode === 3 ? 1.25 + 0.35 * flicker : flameMode === 1 ? 0.92 + 0.38 * flicker : flameMode === 2 ? 0.55 + 0.55 * (bfQ / 10) : 1
      const flareScale = flameMode === 3 ? 1.2 : flameMode === 2 ? 0.9 + 0.45 * (bfQ / 10) : 1
      const bright = flameMode === 3 ? 0.95 + 0.28 * flicker : flameMode === 1 ? 0.78 + 0.24 * flicker : flameMode === 2 ? (0.85 + 0.35 * flicker) * (bfQ / 10) : 0
      for (let fi = 0, fl = flameOrigins.length; fi < fl; fi++) {
        const fo = flameOrigins[fi]
        const start = fo[0], tag = fo[1], x0 = fo[2], y0 = fo[3], z0 = fo[4], x1 = fo[5], y1 = fo[6], z1 = fo[7], x2 = fo[8], y2 = fo[9], z2 = fo[10], ox = fo[11], oy = fo[12], oz = fo[13]
        if (flameMode === 0) {
          posAttr.setXYZ(start, x0, y0, z0)
          posAttr.setXYZ(start + 1, x1, y1, z1)
          posAttr.setXYZ(start + 2, x2, y2, z2)
          colAttr.setXYZ(start, 0, 0, 0)
          colAttr.setXYZ(start + 1, 0, 0, 0)
        } else {
          posAttr.setXYZ(start, ox + (x0 - ox) * flareScale, oy + (y0 - oy) * flareScale, oz + (z0 - oz) * flareScale)
          posAttr.setXYZ(start + 1, ox + (x1 - ox) * flareScale, oy + (y1 - oy) * flareScale, oz + (z1 - oz) * flareScale)
          posAttr.setXYZ(start + 2, ox + (x2 - ox) * lenScale, oy + (y2 - oy) * lenScale, oz + (z2 - oz) * lenScale)
          const c = flameMode === 3 ? (tag === 'core' ? SURGE_CORE : SURGE_FLAME) : flameMode === 2 ? (tag === 'core' ? POP_CORE : POP_FLAME) : (tag === 'core' ? CORE : FLAME)
          colAttr.setXYZ(start, c[0] * bright, c[1] * bright, c[2] * bright)
          colAttr.setXYZ(start + 1, c[0] * bright, c[1] * bright, c[2] * bright)
        }
      }
      posAttr.needsUpdate = true
      colAttr.needsUpdate = true
    }
    // Dynamic underglow modes (solid, pulse, breathe, rainbow, split) + boost/drift/surge flare.
    if (glowMeta.length && glowColor && fxMesh) {
      const mode = s.glowMode ?? 'solid'
      const flare = (s.boost ? 0.55 : 0) + (s.surge ? 0.42 : 0) + (s.drift ? 0.35 : 0) + (s.lights ? 0.18 : 0)
      const animated = mode !== 'solid' || !!s.surge
      const qTime = animated ? Math.floor(time * 48) : 0
      const shown = s.dark ? 0 : finish.glow // his own lights out: the underglow too
      const flareQ = Math.round(flare * 100), surgeFlag = s.surge ? 1 : 0, shownQ = Math.round(shown * 100)
      if (mode !== glowPrevMode || qTime !== glowPrevTime || flareQ !== glowPrevFlareQ || surgeFlag !== glowPrevSurge || shownQ !== glowPrevShownQ) {
        glowPrevMode = mode; glowPrevTime = qTime; glowPrevFlareQ = flareQ; glowPrevSurge = surgeFlag; glowPrevShownQ = shownQ
        const a = fxMesh.geometry.attributes.color
        let mul = (1 + flare) * shown, r = glowColor[0], g = glowColor[1], bl = glowColor[2]
        if (mode === 'pulse') mul *= 0.42 + 0.78 * Math.pow(0.5 + 0.5 * Math.sin(time * 8), 2)
        else if (mode === 'breathe') mul *= 0.35 + 0.8 * (0.5 + 0.5 * Math.sin(time * 2.4))
        else if (mode === 'rainbow') {
          hslTmp.setHSL((time * 0.28) % 1, 1, 0.52)
          r = hslTmp.r; g = hslTmp.g; bl = hslTmp.b
          mul *= 1.1
        }
        for (let gi = 0, gl = glowMeta.length; gi < gl; gi++) {
          const gm = glowMeta[gi], idx = gm[0], pwr = gm[1], uFrac = gm[2], xFrac = gm[3]
          const surgeWave = s.surge ? 0.85 + 0.35 * Math.sin(time * 16 - uFrac * 5.2) : 1
          const k = pwr * mul * surgeWave
          if (glowZone === 5 && xFrac > 0.02) {
            a.setXYZ(idx, compCol[0] * k, compCol[1] * k, compCol[2] * k)
          } else if (mode === 'split' && uFrac < 0) {
            const mix = Math.min(1, -uFrac * 1.4)
            a.setXYZ(
              idx,
              (r * (1 - mix) + compCol[0] * mix) * k,
              (g * (1 - mix) + compCol[1] * mix) * k,
              (bl * (1 - mix) + compCol[2] * mix) * k,
            )
          } else a.setXYZ(idx, r * k, g * k, bl * k)
        }
        a.needsUpdate = true
      }
    }
  }
  const mid = (a, b) => (a + b) / 2
  const pair = ([y0, y1, x0, x1], dir) => {
    const u = dir > 0 ? Math.max(nose(y0), nose(y1)) : Math.min(tail(y0), tail(y1))
    return [-1, 1].map((s) => new THREE.Vector3(s * mid(x0, x1) * taper(u), mid(y0, y1) + lift, -u))
  }
  group.userData = {
    anchors: {
      head: pair(st.head, 1),
      tail: pair(st.tail, -1),
      exhaust: tips.map(([x, y, , along, side]) => new THREE.Vector3(x, y + lift, side ? -along : h)),
      beacon: marked ? new THREE.Vector3(0, barY + 0.12, -barU) : stealth ? new THREE.Vector3(0, 1.15, -0.3) : covertAt ? new THREE.Vector3(0, covertAt[0], -covertAt[1]) : null,
    },
    vehicle: v,
    detail,
    // The taxi's words, painted again: { front, rear, slogan, name, colour } (paintSigns). null for any other car.
    signs,
    plate,
    // Where people sit, for whoever puts them there (taxiseats.js); null for a car that cannot be looked into.
    cabin,
    headlightBeam: headlightStyle.beam,
    body: spec,
    front: new THREE.Vector3(0, 0, -1),
    state,
    update,
    // Crash damage from impacts.js: { front, rear, left, right, at: { front, rear, left, right } },
    // or null for a car fresh from the panel beater. Dents the panels, crazes or breaks the glass,
    // breaks the lamps on the side struck and knocks the nearest wheels out of line. With no
    // argument, returns the dents now. broken: which lamps no longer light, [left, middle, right].
    dents(d) {
      if (d === undefined) return state.dents
      setDents(dentU, d)
      const v = dentU.uDent.value, a = dentU.uDentAt.value
      state.dents = d ? { front: v.x, rear: v.y, left: v.z, right: v.w, at: { front: a.x, rear: a.y, left: a.z, right: a.w } } : null
      // A lamp breaks when its end is pushed in near it; a hard blow breaks the lot.
      const lampsBroken = (k, at) => [-1, 0, 1].map((side) => k > 0.75 || (k > 0.3 && (side === 0 ? k > 0.55 : Math.abs(at - side * 0.7) < 0.55 + k * 0.4)))
      state.broken.head = lampsBroken(v.x, a.x)
      state.broken.tail = lampsBroken(v.y, a.y)
      // Wheels: front ones from the nose and the sides near the front axle, rear ones from the
      // tail and the sides near the rear axle. Toe in radians, lean in radians.
      const axle = (u) => u / (dentU.uDentBox.value.y || 2.2)
      const near = (k, at, u) => k * Math.exp(-(((at - axle(u)) / 0.35) ** 2))
      state.dentSplay = [
        0.22 * Math.max(v.x * Math.max(0, 0.4 + a.x) * 0.8, near(v.w, a.w, st.fa)),
        0.22 * Math.max(v.x * Math.max(0, 0.4 - a.x) * 0.8, near(v.z, a.z, st.fa)),
        0.12 * Math.max(v.y * Math.max(0, 0.4 + a.y) * 0.6, near(v.w, a.w, st.ra)),
        0.12 * Math.max(v.y * Math.max(0, 0.4 - a.y) * 0.6, near(v.z, a.z, st.ra)),
      ].map((x) => (x > 0.03 ? x : 0))
      aim()
      group.userData.broken = state.broken
      wheelsDirty = true
      place(state.steer, true)
      lampsNow(state.head ?? 0, state.tail ?? 0)
      return state.dents
    },
    broken: state.broken,
    // What carDamage.js says the parts are doing (wear.effects() and wear.parts): steam from the bonnet
    // (smoke 0..1), a bent wheel out of line (parts.wheels [fl, fr, rl, rr] 0..1) and shimmying
    // (wobble), a lower, bouncier ride (sag), and smashed side windows (windows.left / right, true or
    // 0..1: crazed by 0.5, gone at 1). With no argument, returns what is shown now.
    wear(fx, parts) {
      if (fx === undefined) return state.wear
      const c = (x) => Math.max(0, Math.min(1, x === true ? 1 : Number(x) || 0)), w = state.wear
      w.smoke = c(fx?.smoke); w.wobble = c(fx?.wobble); w.sag = c(fx?.sag)
      w.windows = [c(fx?.windows?.left), c(fx?.windows?.right)]
      w.wheels = [0, 1, 2, 3].map((i) => c(parts?.wheels?.[i]))
      dentU.uDentGlass.value.set(w.windows[0], w.windows[1], 0, 0)
      if (w.smoke > 0.05 && !steam) makeSteam()
      if (steam) { steam.visible = w.smoke > 0.05; steam.material.uniforms.uAmount.value = w.smoke }
      aim()
      wheelsDirty = true
      place(state.steer, true)
      return w
    },
    // How dusty the car is, 0 washed to 1 filthy. Returns the level now.
    dirt(k) {
      const mats = [bodyMesh.material, group.getObjectByName('glass')?.material]
      if (Number.isFinite(k)) for (const m of mats) if (m?.userData.grime) m.userData.grime.value = Math.max(0, Math.min(1, k))
      return bodyMesh.material.userData.grime.value
    },
    dispose() {
      for (const x of disposables) x.dispose()
      wheels?.dispose()
      brakes?.dispose()
      disposables.length = 0
    },
  }
  update()
  return group
}
