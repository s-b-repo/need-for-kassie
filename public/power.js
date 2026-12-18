// The power lines OpenStreetMap maps across Gauteng (public/map/power.json, made by
// tools/osm_power.py): pylons and poles where they stand, the conductors strung between them, and
// substation yards with their transformers. public/barriers.js owns the drawing and collision, so
// whatever already calls barriers.add/remove/update/collide gets these too.
//
//   decodePower(rows, tile)               one tile's rows in game space
//   planPower(tile, city, decoded)        { items: { model: [{ x, z, m }] }, blocks, wires, fences, moved, dropped }
//     wires   Float32Array of line-segment end points (x, y, z, x, y, z, ...): every conductor of
//             every span filed in this tile, sagging between its two pylons
//     fences  substation outlines, for barriers.js to fence where no fence is mapped
//
// Railways: the map pack draws Gauteng's railways (tile.lines of kind 0). Their overhead contact
// lines are not in it, so they are put up here over every one of them except the pieces mapped
// without wires (power.json rows [3, ...]): a mast beside the track every CATENARY.spacing metres,
// its arm over the track, and the messenger and contact wires between. Not in tunnels, not on a
// street (a level crossing keeps the wires, loses the mast), and on the side with no other track.
//
// Space: x east, y up, z south. A pylon's angle is its line's bearing, the same as a road heading:
// the line runs along (sin a, -cos a) and the model's x axis (its cross-arms) points to the line's
// left, (-cos a, -sin a).
import { TILE } from './roam.js'

const { floor, min, max, abs, hypot, sin, cos, PI, atan2 } = Math

export const MODELS = ['delta', 'guyedv', 'lattice', 'monopole', 'hframe', 'pole', 'portal']
// Where the conductors hang (the bottom of each insulator string) and the earth-wire peaks, in the
// model's space (x across, y up, z along). The same table as tools/power_assets.py.
export const ARMS = {
  delta: { phases: [[-10.5, 20.5, 0], [0, 30, 0], [10.5, 20.5, 0]], earth: [[-6, 36, 0], [6, 36, 0]] },
  guyedv: { phases: [[-11, 25, 0], [0, 25, 0], [11, 25, 0]], earth: [[-9, 32.5, 0], [9, 32.5, 0]] },
  lattice: { phases: [[-4.2, 15.2, 0], [-5.0, 19.2, 0], [-4.2, 23.2, 0], [4.2, 15.2, 0], [5.0, 19.2, 0], [4.2, 23.2, 0]], earth: [[0, 28.5, 0]] },
  monopole: { phases: [[-2.8, 12.8, 0], [-2.8, 16.3, 0], [-2.8, 19.8, 0], [2.8, 12.8, 0], [2.8, 16.3, 0], [2.8, 19.8, 0]], earth: [[0, 25, 0]] },
  hframe: { phases: [[-4, 12.8, 0], [0, 12.8, 0], [4, 12.8, 0]], earth: [[-2.5, 16, 0], [2.5, 16, 0]] },
  pole: { phases: [[-1.05, 10.51, 0], [0, 11.21, 0], [1.05, 10.51, 0]], earth: [] },
  portal: { phases: [[-3, 10.5, 0], [0, 10.5, 0], [3, 10.5, 0]], earth: [] },
}
// What a car meets at the foot: legs at (x, z) in the model's space, with their radius.
export const LEGS = {
  delta: [[-4.5, -4.5, 0.35], [4.5, -4.5, 0.35], [4.5, 4.5, 0.35], [-4.5, 4.5, 0.35]],
  guyedv: [[0, 0, 0.9]],
  lattice: [[-2.6, -2.6, 0.3], [2.6, -2.6, 0.3], [2.6, 2.6, 0.3], [-2.6, 2.6, 0.3]],
  monopole: [[0, 0, 0.5]],
  hframe: [[-2.5, 0, 0.25], [2.5, 0, 0.25]],
  pole: [[0, 0, 0.16]],
  portal: [[-5, 0, 0.35], [5, 0, 0.35]],
}
// A conductor's sag as a share of its span (a parabola), and the least clearance kept under it.
export const SAG = 0.03
// How far each model's foot reaches from its middle, for keeping it off the street.
const FOOT = Object.fromEntries(Object.entries(LEGS).map(([k, legs]) => [k, max(...legs.map(([x, z, r]) => hypot(x, z) + r))]))
const drivable = (e) => e.kind < 10 && !e.lift
const CLEAR = 7
const STEPS = 10
const TRANSFORMER = { r: 1.9, spacing: 16, edge: 5, most: 12 }
// Overhead contact line, typical figures: masts 60 m apart, 2.9 m from the track's middle, the
// contact wire 5.5 m above the rail and its messenger 1.2 m above that. tools/power_assets.py builds
// the mast with its arm reaching along +x to the wires.
export const CATENARY = { spacing: 60, reach: 2.9, contact: 5.5, messenger: 6.7, r: 0.22, zigzag: 0.2 }
const F_TUNNEL = 4

export function decodePower(rows, tile) {
  const ox = tile.tx * TILE, oy = tile.ty * TILE, pylons = [], spans = [], subs = [], bare = []
  const X = (v) => ox + v / 10, Z = (v) => -(oy + v / 10)
  for (const r of rows ?? []) {
    if (r[0] === 0) pylons.push({ x: X(r[1]), z: Z(r[2]), model: MODELS[r[3]], a: (r[4] / 10) * (PI / 180) })
    else if (r[0] === 1) {
      const c = r[1]
      spans.push({ x0: X(c[0]), z0: Z(c[1]), x1: X(c[2]), z1: Z(c[3]), m0: MODELS[r[2]], a0: (r[3] / 10) * (PI / 180), m1: MODELS[r[4]], a1: (r[5] / 10) * (PI / 180), phases: r[6] })
    } else if (r[0] === 2) {
      const pts = new Array(r[1].length)
      for (let i = 0; i < r[1].length; i += 2) {
        pts[i] = X(r[1][i])
        pts[i + 1] = Z(r[1][i + 1])
      }
      subs.push({ pts, kv: r[2] })
    } else if (r[0] === 3) bare.push([X(r[1][0]), Z(r[1][1]), X(r[1][2]), Z(r[1][3])])
  }
  return { pylons, spans, subs, bare }
}

// A point of a model at (x, z) turned to angle a, lifted by y0: [x, y, z].
function place(x, y0, z, a, p) {
  const lx = -cos(a), lz = -sin(a), fx = sin(a), fz = -cos(a)
  return [x + lx * p[0] + fx * p[2], y0 + p[1], z + lz * p[0] + fz * p[2]]
}
// Upright at (x, y, z), its +z along the line's bearing a: column-major 4 x 4.
const stand = (x, y, z, a) => {
  const dx = sin(a), dz = -cos(a)
  return [dz, 0, -dx, 0, 0, 1, 0, 0, dx, 0, dz, 0, x, y, z, 1]
}

// Which arm of the far pylon each conductor of the near one goes to: the nearest across and up,
// each used once. The end with fewer arms decides how many conductors there are.
function pairs(A, B, limit = 0) {
  let a = A, b = B, flip = false
  if (a.length > b.length) [a, b, flip] = [b, a, true]
  if (limit && limit < a.length) a = a.filter((p) => p[0] <= 0).slice(0, limit).concat(a.filter((p) => p[0] > 0)).slice(0, limit)
  const used = new Set(), out = []
  for (const p of a) {
    let best = -1, bd = Infinity
    b.forEach((q, i) => {
      if (used.has(i)) return
      const d = abs(p[0] - q[0]) + 0.1 * abs(p[1] - q[1])
      if (d < bd) [bd, best] = [d, i]
    })
    if (best < 0) continue
    used.add(best)
    out.push(flip ? [b[best], p] : [p, b[best]])
  }
  return out
}

// Where a pylon stands: where it is mapped, unless its foot would reach onto a street the city drives
// (a few metres of mapping slack beside a road), then moved straight off it. Both the pylon and the
// spans that end on it ask, so the wires stay on their insulators. null where no clear spot is
// found (a pylon mapped in a junction).
export function site(city, x, z, model) {
  if (!city?.nearestRoad) return [x, z]
  const foot = FOOT[model] + 0.5
  for (let k = 0; k < 3; k++) {
    const r = city.nearestRoad(x, z, foot + 20, drivable)
    if (!r) return [x, z]
    const need = r.e.width / 2 + foot
    if (r.d >= need) return [x, z]
    let nx = x - r.x, nz = z - r.z, l = hypot(nx, nz)
    // On the middle line: step to the road's left.
    if (l < 1e-6) [nx, nz, l] = [-cos(r.h), -sin(r.h), 1]
    x = r.x + (nx / l) * (need + 0.05)
    z = r.z + (nz / l) * (need + 0.05)
  }
  const r = city.nearestRoad(x, z, foot + 20, drivable)
  return !r || r.d >= r.e.width / 2 + foot ? [x, z] : null
}

// The distance from (x, z) to segment [x0, z0, x1, z1].
function toSeg(x, z, [x0, z0, x1, z1]) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz
  const t = l2 ? max(0, min(1, ((x - x0) * dx + (z - z0) * dz) / l2)) : 0
  return hypot(x - x0 - dx * t, z - z0 - dz * t)
}

// Masts and wires along the tile's railways: pushes to items.catmast, blocks and out (wire points).
function catenary(tile, city, decoded, items, blocks, out) {
  const rails = (tile.lines ?? []).filter((l) => l.kind === 0 && !(l.flags & F_TUNNEL) && l.pts.length >= 4)
  if (!rails.length) return
  const ground = (x, z) => city?.terrain?.height(x, z) ?? 0
  const segs = rails.map((l) => {
    const s = []
    for (let i = 0; i + 3 < l.pts.length; i += 2) s.push([l.pts[i], l.pts[i + 1], l.pts[i + 2], l.pts[i + 3]])
    return s
  })
  const bare = decoded.bare ?? []
  const { spacing, reach, contact, messenger, r: mastR, zigzag } = CATENARY
  rails.forEach((line, li) => {
    const p = line.pts, n = p.length / 2
    const cum = [0]
    for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]))
    const len = cum[n - 1]
    if (len < 1) return
    // A point s metres along: where, its heading, and the rail's height (on a bridge, the deck's).
    const at = (s) => {
      let i = 1
      while (i < n - 1 && cum[i] < s) i++
      const t = cum[i] > cum[i - 1] ? (s - cum[i - 1]) / (cum[i] - cum[i - 1]) : 0
      const x = p[2 * i - 2] + (p[2 * i] - p[2 * i - 2]) * t, z = p[2 * i - 1] + (p[2 * i + 1] - p[2 * i - 1]) * t
      const h = atan2(p[2 * i] - p[2 * i - 2], -(p[2 * i + 1] - p[2 * i - 1]))
      const y = line.top ? line.top[i - 1] + (line.top[i] - line.top[i - 1]) * t : ground(x, z)
      return { x, z, h, y }
    }
    const wired = (x, z) => !bare.some((b) => toSeg(x, z, b) < 6)
    const other = (x, z) => segs.some((ss, k) => k !== li && ss.some((g) => toSeg(x, z, g) < reach - 0.6))
    // The wire's points: both ends of the line in this tile (shared with the next tile) and a mast
    // between every spacing metres.
    const stations = [0]
    for (let s = spacing / 2; s < len - spacing / 4; s += spacing) stations.push(s)
    stations.push(len)
    let prev = null
    stations.forEach((s, k) => {
      const c = at(s)
      const ok = wired(c.x, c.z)
      const zz = k === 0 || k === stations.length - 1 ? 0 : (k % 2 ? zigzag : -zigzag)
      const lx = -cos(c.h), lz = -sin(c.h)
      const node = { x: c.x + lx * zz, z: c.z + lz * zz, y: c.y, ok }
      if (prev && prev.ok && ok) out.push(prev.x, prev.y + contact, prev.z, node.x, node.y + contact, node.z, prev.x, prev.y + messenger, prev.z, node.x, node.y + messenger, node.z)
      prev = node
      if (!ok || k === 0 || k === stations.length - 1) return
      // The mast on the line's left unless another track is there, then its right; none if both.
      for (const side of [1, -1]) {
        const mx = c.x + lx * reach * side, mz = c.z + lz * reach * side
        if (other(mx, mz)) continue
        const road = city?.nearestRoad?.(mx, mz, 15, drivable)
        if ((road && road.d < road.e.width / 2 + mastR + 0.4) || city?.inBuilding?.(mx, mz)) break
        // Its arm (+x) towards the track: the model's x points to (-cos a, -sin a).
        // It stands at the rail's height, so its arm meets the wires on a bank or a deck.
        const a = atan2(lz * side, lx * side)
        items.catmast.push({ x: mx, z: mz, m: stand(mx, c.y, mz, a) })
        blocks.push({ x: mx, y: c.y, z: mz, r: mastR, kind: 'catmast' })
        break
      }
    })
  })
}

export function planPower(tile, city, decoded) {
  const items = Object.fromEntries([...MODELS, 'transformer', 'catmast'].map((k) => [k, []])), blocks = [], fences = []
  const ground = (x, z) => city?.terrain?.height(x, z) ?? 0
  let moved = 0, dropped = 0
  for (const p of decoded.pylons) {
    const at = site(city, p.x, p.z, p.model)
    if (!at) {
      dropped++
      continue
    }
    if (at[0] !== p.x || at[1] !== p.z) moved++
    const [px, pz] = at, y = ground(px, pz)
    items[p.model].push({ x: px, z: pz, m: stand(px, y, pz, p.a) })
    for (const [lx, lz, r] of LEGS[p.model]) {
      const [x, , z] = place(px, y, pz, p.a, [lx, 0, lz])
      blocks.push({ x, y, z, r, kind: 'pylon' })
    }
  }
  // Conductors.
  const out = []
  for (const span of decoded.spans) {
    // The ends where their pylons stand.
    const e0 = site(city, span.x0, span.z0, span.m0) ?? [span.x0, span.z0], e1 = site(city, span.x1, span.z1, span.m1) ?? [span.x1, span.z1]
    const s = { ...span, x0: e0[0], z0: e0[1], x1: e1[0], z1: e1[1] }
    const y0 = ground(s.x0, s.z0), y1 = ground(s.x1, s.z1), L = hypot(s.x1 - s.x0, s.z1 - s.z0)
    const A = ARMS[s.m0], B = ARMS[s.m1]
    const wires = [...pairs(A.phases, B.phases, s.phases), ...pairs(A.earth, B.earth)]
    for (const [pa, pb] of wires) {
      const a = place(s.x0, y0, s.z0, s.a0, pa), b = place(s.x1, y1, s.z1, s.a1, pb)
      // The sag, kept clear of the ground at both ends.
      const sag = max(0.3, min(SAG * L, min(pa[1], pb[1]) - CLEAR))
      let px = a[0], py = a[1], pz = a[2]
      for (let k = 1; k <= STEPS; k++) {
        const t = k / STEPS
        const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), z = a[2] + (b[2] - a[2]) * t
        out.push(px, py, pz, x, y, z)
        px = x
        py = y
        pz = z
      }
    }
  }
  // Substation yards: transformers in rows along the yard's longest side, clear of its edge and
  // of mapped buildings; and the outline, for a fence.
  for (const sub of decoded.subs) {
    const pts = sub.pts, n = pts.length / 2
    if (n < 3) continue
    fences.push(pts)
    let best = 0, ang = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity
    for (let i = 0; i < n; i++) {
      const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[(2 * i + 2) % (2 * n)], bz = pts[(2 * i + 3) % (2 * n)]
      const l = hypot(bx - ax, bz - az)
      if (l > best) [best, ang] = [l, atan2(bx - ax, -(bz - az))]
      x0 = min(x0, ax); z0 = min(z0, az); x1 = max(x1, ax); z1 = max(z1, az)
    }
    const inside = (x, z) => {
      let c = false
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const xi = pts[2 * i], zi = pts[2 * i + 1], xj = pts[2 * j], zj = pts[2 * j + 1]
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
      }
      return c
    }
    const edge = (x, z) => {
      let d = Infinity
      for (let i = 0; i < n; i++) {
        const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[(2 * i + 2) % (2 * n)], bz = pts[(2 * i + 3) % (2 * n)]
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
        d = min(d, hypot(x - ax - dx * t, z - az - dz * t))
      }
      return d
    }
    // A grid turned to the yard, centred on its box.
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, fx = sin(ang), fz = -cos(ang), rx = cos(ang), rz = sin(ang)
    const reach = hypot(x1 - x0, z1 - z0) / 2, S = TRANSFORMER.spacing
    let placed = 0
    for (let u = -reach; u <= reach && placed < TRANSFORMER.most; u += S)
      for (let v = -reach; v <= reach && placed < TRANSFORMER.most; v += S * 0.75) {
        const x = cx + fx * u + rx * v, z = cz + fz * u + rz * v
        if (!inside(x, z) || edge(x, z) < TRANSFORMER.edge || city?.inBuilding?.(x, z)) continue
        const y = ground(x, z)
        items.transformer.push({ x, z, m: stand(x, y, z, ang) })
        blocks.push({ x, y, z, r: TRANSFORMER.r, kind: 'transformer' })
        placed++
      }
  }
  catenary(tile, city, decoded, items, blocks, out)
  return { items, blocks, wires: new Float32Array(out), fences, moved, dropped }
}
