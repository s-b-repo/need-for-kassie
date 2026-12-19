// Turn arrows painted in the lanes before junctions, from public/map/lanes.json (tools/osm_lanes.py,
// OpenStreetMap turn:lanes). None of it is in the map pack, so it streams with the tiles here.
//
//   Each approach in the file is where traffic reaches the end of a way that tags its turn lanes, the
//   heading it arrives on and each lane's arrows, left to right as the driver sees them. It is matched
//   to the pack's street that ends at that junction (and, when that piece is short, the ones before it
//   through plain joins), and its arrows are laid in roam.js's lanes (laneOffset), so they line up
//   with the traffic and transit.js's bus lanes. Where OSM counts more lanes than the street has, side
//   by side lanes are merged (lt|t|r on two lanes is lt|r); where it counts fewer, they are stretched.
//   One set stands 3.5 m behind the stop line (as signals.js places it) and, where the turn lanes reach
//   far enough back, a second 30 m before that (not when low).
//
//   const arrows = createLaneArrows({ scene, city, ground, low, stamp })
//   await arrows.ready         the file is read (a missing file leaves the roads bare)
//   arrows.add(tile)           after city.add (it needs the tile's streets)
//   arrows.remove(tile)        before city.remove
//   arrows.update()            nothing per frame (kept for the module pattern)
//   arrows.count()             { tiles, arrows, triangles }
//   arrows.dispose()
//
//   shape(code, length, across)    the triangles of one arrow, code a subset of 'ltr' (pure)
//   fit(lanes, n)                  a way's lanes fitted to a street's n lanes (pure)
//   decodeLanes(rows, tile)        a tile's rows in game metres and radians (pure)
//   planTile(city, rows, tile, o)  { pos, arrows, missed } for one tile (pure but for city lookups)
//
// Space: x east, z south, heading h clockwise from north (forward is (sin h, -cos h), the driver's
// left (-cos h, -sin h)). lanes.json rows are decimetres from the tile's south-west corner, y north.
// One material, made once; one mesh per tile.
import * as THREE from './three.module.min.js'
import { along, laneCount, laneOffset, laneWidth } from './roam.js'

const { floor, hypot, sin, cos, min, max, abs, PI } = Math
const TILE = 500
const PAINT = 0.116 // paint height above the ground, as junctions.js and transit.js
const LENGTH = 5 // an arrow's length in town; 7.5 m on freeways and main roads (kind <= 1)
const SECOND = 30 // metres from the first set back to the second
const ONEWAY = 1, TUNNEL = 4, ROUNDABOUT = 16 // roam.js F

// One arrow as triangles [u, v] (u to the driver's right, v forward from the arrow's tail), designed
// 5 m long and stretched to `length`; `across` scales it sideways for narrow lanes. Turns branch off
// the stem at 45 degrees with their own heads; a through arrow has the long head at the top.
export function shape(code, length = LENGTH, across = 1) {
  const tris = []
  const bar = (p, q, hw) => {
    const du = q[0] - p[0], dv = q[1] - p[1], l = hypot(du, dv) || 1, nu = (dv / l) * hw, nv = (-du / l) * hw
    const a = [p[0] + nu, p[1] + nv], b = [q[0] + nu, q[1] + nv], c = [q[0] - nu, q[1] - nv], d = [p[0] - nu, p[1] - nv]
    tris.push(a, b, c, a, c, d)
  }
  const head = (p, d, len, hw) => tris.push([p[0] + d[1] * hw, p[1] - d[0] * hw], [p[0] + d[0] * len, p[1] + d[1] * len], [p[0] - d[1] * hw, p[1] + d[0] * hw])
  const through = code.includes('t'), turns = [...code].filter((c) => c === 'l' || c === 'r')
  if (!through && !turns.length) return []
  // On a through arrow the turn leaves the stem lower down and runs further out, to read as a branch.
  const fork = through ? 1.4 : 3.0, reach = through ? 0.95 : 0.6
  bar([0, 0], [0, through ? 3.45 : fork + 0.12], 0.15)
  if (through) head([0, 3.4], [0, 1], 1.6, 0.45)
  for (const c of turns) {
    const s = c === 'l' ? -1 : 1, d = [s * Math.SQRT1_2, Math.SQRT1_2], p = [0, fork - 0.1], q = [p[0] + d[0] * reach, p[1] + d[1] * reach]
    bar(p, q, 0.15)
    head(q, d, 1.0, 0.42)
  }
  const k = length / LENGTH
  return tris.map(([u, v]) => [u * across, v * k])
}

// A way's lanes (left to right) fitted to n lanes: merged side by side when there are more, each
// street lane taking the way lane in its place when there are fewer. Returns n codes, left to right.
export function fit(lanes, n) {
  const m = lanes.length, out = Array.from({ length: n }, () => new Set())
  if (m >= n) lanes.forEach((code, i) => { for (const c of code) out[floor((i * n) / m)].add(c) })
  else for (let j = 0; j < n; j++) for (const c of lanes[floor((j * m) / n)]) out[j].add(c)
  return out.map((s) => 'ltr'.split('').filter((c) => s.has(c)).join(''))
}

export function decodeLanes(rows, tile) {
  return (rows ?? []).map((r) => ({
    x: tile.tx * TILE + r[0] / 10, z: -(tile.ty * TILE + r[1] / 10), h: (r[2] * PI) / 180,
    lanes: String(r[3]).split('|'), length: r[4] ?? Infinity,
  }))
}

const usable = (e) => !e.dead && e.kind <= 9

// The street that ends at an approach: sampled a little way back along the heading it arrives on.
function match(city, a) {
  const fx = sin(a.h), fz = -cos(a.h)
  for (const back of [12, 6, 20, 30]) {
    const q = city.nearestRoad(a.x - fx * back, a.z - fz * back, 8, usable)
    if (!q) continue
    const c = cos(q.h - a.h), side = c > 0.7 ? 0 : c < -0.7 ? 1 : -1
    if (side < 0 || (side === 1 && q.e.flags & ONEWAY) || q.e.flags & ROUNDABOUT) continue
    const node = city.nodes.get(side ? q.e.a : q.e.b)
    if (!node || hypot(node.x - a.x, node.z - a.z) > 20) continue
    return { e: q.e, side, node }
  }
  return null
}

// D metres before the end of street e travelled on `side` (0 a→b, 1 b→a), carrying on back through
// joins where only one other street meets. { e, side, s } with s metres from e.a, or null.
function back(city, e, side, D) {
  for (let hop = 0; hop < 6; hop++) {
    if (D <= e.len) return { e, side, s: side ? D : e.len - D }
    D -= e.len
    const key = side ? e.b : e.a, node = city.nodes.get(key)
    const others = node?.edges.filter((x) => x !== e && usable(x))
    if (!others || others.length !== 1) return null
    const f = others[0]
    if (f.b === key) side = 0
    else if (f.a === key && !(f.flags & ONEWAY)) side = 1
    else return null
    e = f
  }
  return null
}

// Where signals.js puts the stop line: half the widest street across, plus 4.6 m, at most 16 m.
function stopLine(node, h) {
  let across = null
  for (const e of node.edges) {
    if (e.dead || e.kind > 8) continue
    const a = node.key === e.a, p = e.pts, i = a ? 0 : p.length - 2, j = a ? 2 : p.length - 4
    const eh = Math.atan2(p[i] - p[j], p[j + 1] - p[i + 1])
    if (abs(cos(eh - h)) < 0.7 && (!across || e.width > across.width)) across = e
  }
  return min(16, (across?.width ?? 6.8) * 0.5 + 4.6)
}

const roadTop = (e) => 0.05 + (12 - e.kind) * 0.004

// One tile: the triangles (x, y, z per vertex), the arrows laid ({ x, z, h, code }) and how many
// approaches found no street (missed) - some only because a neighbouring tile is not in yet.
export function planTile(city, rows, tile, { ground = () => 0, low = false } = {}) {
  const pos = [], arrows = []
  let missed = 0
  const out = {}
  for (const a of decodeLanes(rows, tile)) {
    const m = match(city, a)
    if (!m) { missed++; continue }
    const big = m.e.kind <= 1, L = big ? LENGTH * 1.5 : LENGTH
    const line = stopLine(m.node, a.h)
    // The first set 3.5 m behind the stop line, slid forward when the turn lanes begin nearer.
    const tips = [min(line + 3.5, max(line + 1, a.length - L))]
    if (!low && a.length >= tips[0] + SECOND + 2 * L) tips.push(tips[0] + SECOND + L)
    for (const tip of tips) {
      const at = back(city, m.e, m.side, tip + L / 2)
      if (!at) continue
      const { e, side } = at, n = laneCount(e), codes = fit(a.lanes, n), w = laneWidth(e)
      if (e.flags & ROUNDABOUT) continue
      const p = along(e, at.s, out), h = p.h + (side ? PI : 0)
      const fx = sin(h), fz = -cos(h), rx = cos(h), rz = sin(h)
      const surface = (x, z) => (e.lift ? city.roadY(e, out.i, out.t, x, z) + roadTop(e) + 0.012 : ground(x, z) + PAINT)
      codes.forEach((code, i) => {
        if (!code) return
        // Lane i from the driver's left is roam.js lane n - 1 - i (lane n - 1 is the kerb lane).
        const off = laneOffset(e, n - 1 - i), cx = p.x - rx * off, cz = p.z - rz * off
        const tris = shape(code, L, min(1, max(0.6, (w - 0.4) / 2.6)))
        for (let t = 0; t < tris.length; t += 3) {
          const v = [tris[t], tris[t + 1], tris[t + 2]].map(([u, s]) => {
            const x = cx + rx * u + fx * (s - L / 2), z = cz + rz * u + fz * (s - L / 2)
            return [x, surface(x, z), z]
          })
          // Facing up: (b - a) x (c - a) has a positive y.
          const [A, B, C] = v
          if ((B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]) < 0) pos.push(...A, ...C, ...B)
          else pos.push(...A, ...B, ...C)
        }
        arrows.push({ x: cx, z: cz, h, code, e })
      })
    }
  }
  return { pos, arrows, missed }
}

export function createLaneArrows({ scene = null, city, ground = () => 0, low = false, stamp = '', data = null } = {}) {
  const group = new THREE.Group()
  group.name = 'turn arrows'
  scene?.add(group)
  // Made once, as transit.js's paint.
  const material = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const built = new Map() // tile id -> { mesh, arrows, missed, complete, tile }
  const waiting = new Map() // tile id -> tile, added before the file came
  let file = data, gone = false

  const build = (tile) => {
    const rows = file?.tiles?.[tile.id]
    if (!rows?.length) return
    const plan = planTile(city, rows, tile, { ground, low })
    let mesh = null
    if (plan.pos.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(plan.pos, 3))
      g.computeVertexNormals()
      g.computeBoundingSphere()
      mesh = new THREE.Mesh(g, material)
      mesh.name = 'turn arrows ' + tile.id
      mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      group.add(mesh)
    }
    // Complete once every neighbour was in: its misses are then for good, not for want of a street.
    let complete = true
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (!city.tiles.has(tile.tx + i + '_' + (tile.ty + j))) complete = false
    built.set(tile.id, { mesh, arrows: plan.arrows.length, missed: plan.missed, complete, tile })
  }
  const drop = (id) => {
    const b = built.get(id)
    if (b?.mesh) { group.remove(b.mesh); b.mesh.geometry.dispose() }
    built.delete(id)
  }

  const ready = file
    ? Promise.resolve(true)
    : typeof fetch === 'function'
      ? fetch(new URL('./map/lanes.json' + (stamp ? '?v=' + stamp : ''), import.meta.url))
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
      // A neighbour that missed approaches may have been waiting for this tile's streets.
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const id = tile.tx + i + '_' + (tile.ty + j), b = built.get(id)
          if ((i || j) && b?.missed && !b.complete) { drop(id); build(b.tile) }
        }
    },
    remove(tile) {
      waiting.delete(tile.id)
      drop(tile.id)
    },
    update() {},
    count() {
      let arrows = 0, triangles = 0
      for (const b of built.values()) { arrows += b.arrows; triangles += b.mesh ? b.mesh.geometry.attributes.position.count / 3 : 0 }
      return { tiles: built.size, arrows, triangles }
    },
    dispose() {
      gone = true
      for (const id of [...built.keys()]) drop(id)
      waiting.clear()
      material.dispose()
      scene?.remove(group)
    },
  }
}
