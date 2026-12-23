// Roundabout islands: the raised middle of every roundabout mapped in OpenStreetMap
// (junction=roundabout rings, and highway=mini_roundabout points), drawn and ridden over.
//
// A ring is found from the streets themselves: roundabout edges (roam.js flags.roundabout) that join
// up into a closed loop through their nodes. Its island is the circle inside the carriageway: a
// kerb, painted black and white as on many South African roundabouts, round a mound of veld grass
// that rises towards the middle. A mini-roundabout is a low white dome painted on the junction.
//
// Nothing stops a car going straight over. rise() adds the island's height to the ground under a
// car (world.js chains it with barriers.js's speed humps into city.mapped.rise, which handling.js
// and the traffic already read): taken slowly the car lurches up the kerb and over; taken fast,
// the far side of the mound falls away quicker than gravity and the car flies.
//
//   const islands = createIslands({ scene, city, ground })
//   islands.add(tile)   after city.add; finds the rings it completes, draws their islands
//   islands.remove(tile)   before city.remove
//   islands.rise(x, z, h)   metres an island lifts a car at (x, z) heading h (mean of both axles)
//   islands.list()   [{ x, z, r, top, mini }]
//   islands.dispose()
//   findRings(city, tile)   the closed roundabout rings touching a tile (pure, for tests)
//   islandOf(ring)   the island inside a ring, or null where it would not fit (pure)
//   profile(island, d)   its height d metres from its centre (pure)
import * as THREE from './three.module.min.js'
import { flags as F } from './roam.js'

const { hypot, min, max, sqrt, cos, sin, floor, PI } = Math
export const KERB = 0.16 // kerb height, metres
const KERB_W = 0.3 // the kerb's top, inwards from its face
const AXLE = 1.3 // half a wheelbase: a car rests on both axles
const CELL = 64
const cellKey = (cx, cz) => cx * 65536 + cz // asked for twice a car a frame: a number, not a string

// Closed rings of roundabout edges with an edge in this tile: [{ edges, pts: [x, z, ...] }].
export function findRings(city, tile) {
  const out = [], seen = new Set()
  for (const start of tile.edges) {
    if (!(start.flags & F.roundabout) || seen.has(start)) continue
    const ring = [], stack = [start], mine = new Set([start])
    let open = false
    while (stack.length) {
      const e = stack.pop()
      ring.push(e)
      for (const key of [e.a, e.b]) {
        const node = city.nodes.get(key)
        const round = node ? node.edges.filter((o) => o.flags & F.roundabout) : []
        if (round.length < 2) open = true
        for (const o of round) if (!mine.has(o)) { mine.add(o); stack.push(o) }
      }
    }
    for (const e of ring) seen.add(e)
    // A ring still running into a tile that has not loaded yet waits for that tile.
    if (open || ring.length > 40) continue
    const pts = []
    for (const e of ring) for (let i = 0; i < e.pts.length; i++) pts.push(e.pts[i])
    out.push({ edges: ring, pts, width: ring.reduce((w, e) => max(w, e.width), 0) })
  }
  return out
}

// The island inside a ring: centred on the ring, as wide as its nearest stretch allows, less the
// carriageway's half width and a margin. None for a ring too small to hold one or so big it is a
// park with its own paths and buildings.
export function islandOf(ring) {
  let sx = 0, sz = 0, sw = 0
  for (const e of ring.edges)
    for (let i = 0; i + 3 < e.pts.length; i += 2) {
      const l = hypot(e.pts[i + 2] - e.pts[i], e.pts[i + 3] - e.pts[i + 1])
      sx += (e.pts[i] + e.pts[i + 2]) / 2 * l; sz += (e.pts[i + 1] + e.pts[i + 3]) / 2 * l; sw += l
    }
  if (!sw) return null
  const x = sx / sw, z = sz / sw
  let near = Infinity, far = 0
  for (const e of ring.edges)
    for (let i = 0; i + 3 < e.pts.length; i += 2) {
      const ax = e.pts[i], az = e.pts[i + 1], dx = e.pts[i + 2] - ax, dz = e.pts[i + 3] - az, l2 = dx * dx + dz * dz
      const t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
      near = min(near, hypot(ax + dx * t - x, az + dz * t - z))
      far = max(far, hypot(ax - x, az - z))
    }
  const r = near - ring.width / 2 - 0.6
  // An oval ring's island keeps to its narrow side; a lopsided "ring" is not a roundabout at all.
  if (r < 2.4 || r > 40 || far > near * 1.9) return null
  return { x, z, r, top: min(1.7, max(0.35, 0.15 * r)), mini: false }
}

// Height of an island d metres from its centre: a kerb, then a mound rising to `top`.
export function profile(o, d) {
  if (d >= o.r) return 0
  if (o.mini) return o.top * (1 - (d / o.r) ** 2)
  const inner = o.r - KERB_W
  if (d > inner) return KERB * min(1, (o.r - d) / 0.06)
  return KERB + (o.top - KERB) * (1 - (d / inner) ** 2)
}

export function createIslands({ scene = null, city, ground = (x, z) => city.terrain.height(x, z) } = {}) {
  const group = new THREE.Group()
  group.name = 'roundabout-islands'
  scene?.add(group)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })
  const islands = new Map() // key -> { island, tiles: Set, mesh }
  const grid = new Map() // CELL -> [island]
  const key = (o) => Math.round(o.x) + ':' + Math.round(o.z)

  const index = (o, on) => {
    for (let cx = floor((o.x - o.r) / CELL); cx <= floor((o.x + o.r) / CELL); cx++)
      for (let cz = floor((o.z - o.r) / CELL); cz <= floor((o.z + o.r) / CELL); cz++) {
        const k = cellKey(cx, cz), list = grid.get(k) ?? []
        if (on) list.push(o)
        else list.splice(list.indexOf(o), 1)
        if (list.length) grid.set(k, list)
        else grid.delete(k)
      }
  }

  // One island as a mesh: the mound in rings and spokes, then the kerb face, black and white.
  const build = (o) => {
    const pos = [], col = [], idx = []
    const spokes = o.mini ? 16 : max(24, min(64, floor(o.r * 4))), rings = o.mini ? 3 : 7
    const at = (d, a) => [o.x + cos(a) * d, o.z + sin(a) * d]
    const vert = (x, y, z, c) => { pos.push(x, y, z); col.push(...c); return pos.length / 3 - 1 }
    const turf = (a, j) => {
      const n = 0.88 + 0.24 * ((sin(a * 7.1 + j * 3.7 + o.x) * 43758.5453) % 1 + 1) % 1
      return o.mini ? [0.62, 0.62, 0.6] : [0.105 * n, 0.115 * n, 0.05 * n]
    }
    const inner = o.mini ? o.r : o.r - KERB_W
    const centre = vert(o.x, ground(o.x, o.z) + profile(o, 0) + 0.02, o.z, turf(0, 0))
    let prev = null
    for (let j = 1; j <= rings; j++) {
      const d = inner * (j / rings) - (j === rings && !o.mini ? 0.001 : 0), row = []
      for (let k = 0; k < spokes; k++) {
        const a = (k / spokes) * 2 * PI, [x, z] = at(d, a)
        row.push(vert(x, ground(x, z) + profile(o, d) + 0.02, z, turf(a, j)))
      }
      for (let k = 0; k < spokes; k++) {
        const k1 = (k + 1) % spokes
        if (!prev) idx.push(centre, row[k1], row[k])
        else idx.push(prev[k], row[k1], row[k], prev[k], prev[k1], row[k1])
      }
      prev = row
    }
    if (!o.mini) {
      // The kerb: its top from the mound's edge out to its face, and the face down to the road.
      for (let k = 0; k < spokes; k++) {
        const a0 = (k / spokes) * 2 * PI, a1 = ((k + 1) / spokes) * 2 * PI
        const paint = floor(k / max(1, floor(spokes / 16))) % 2 ? [0.62, 0.62, 0.6] : [0.025, 0.025, 0.025]
        const [ix0, iz0] = at(inner, a0), [ix1, iz1] = at(inner, a1), [ox0, oz0] = at(o.r, a0), [ox1, oz1] = at(o.r, a1)
        const g0 = ground(ox0, oz0), g1 = ground(ox1, oz1)
        const t0 = vert(ix0, ground(ix0, iz0) + KERB + 0.02, iz0, paint), t1 = vert(ix1, ground(ix1, iz1) + KERB + 0.02, iz1, paint)
        const u0 = vert(ox0, g0 + KERB + 0.02, oz0, paint), u1 = vert(ox1, g1 + KERB + 0.02, oz1, paint)
        const b0 = vert(ox0, g0 - 0.05, oz0, paint), b1 = vert(ox1, g1 - 0.05, oz1, paint)
        idx.push(t0, u1, u0, t0, t1, u1, u0, b1, b0, u0, u1, b1)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const mesh = new THREE.Mesh(g, material)
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.name = o.mini ? 'mini-roundabout' : 'roundabout-island'
    group.add(mesh)
    return mesh
  }

  const put = (o, tiles) => {
    const k = key(o)
    if (islands.has(k)) { for (const t of tiles) islands.get(k).tiles.add(t); return }
    islands.set(k, { island: o, tiles: new Set(tiles), mesh: build(o) })
    index(o, true)
  }

  // A mapped road that runs through the middle means it is not a plain island (a through-about).
  const crossed = (o, ring) => {
    for (const t of city.tiles.values())
      for (const e of t.edges) {
        if (ring.edges.includes(e) || e.flags & F.roundabout) continue
        for (let i = 0; i + 3 < e.pts.length; i += 2) {
          const ax = e.pts[i], az = e.pts[i + 1], dx = e.pts[i + 2] - ax, dz = e.pts[i + 3] - az, l2 = dx * dx + dz * dz
          if (max(ax, ax + dx) < o.x - o.r || min(ax, ax + dx) > o.x + o.r || max(az, az + dz) < o.z - o.r || min(az, az + dz) > o.z + o.r) continue
          const t2 = l2 ? max(0, min(1, ((o.x - ax) * dx + (o.z - az) * dz) / l2)) : 0
          if (hypot(ax + dx * t2 - o.x, az + dz * t2 - o.z) < o.r - 0.5) return true
        }
      }
    return false
  }

  return {
    group,
    add(tile) {
      for (const ring of findRings(city, tile)) {
        const o = islandOf(ring)
        if (!o || crossed(o, ring)) continue
        put(o, [...new Set(ring.edges.map((e) => e.tile.id))])
      }
      for (const p of tile.points) {
        if (p.kind !== 7) continue
        // A mini-roundabout: a dome as wide as the junction's narrowest road allows, 1.2 to 2 m.
        const node = city.nearestRoad?.(p.x, p.z, 12)
        const r = node ? max(1.2, min(2, node.e.width * 0.3)) : 1.5
        put({ x: p.x, z: p.z, r, top: 0.12, mini: true }, [tile.id])
      }
    },
    remove(tile) {
      for (const [k, v] of islands) {
        if (!v.tiles.has(tile.id)) continue
        index(v.island, false)
        group.remove(v.mesh)
        v.mesh.geometry.dispose()
        islands.delete(k)
      }
    },
    riseAt(x, z) {
      const list = grid.get(cellKey(floor(x / CELL), floor(z / CELL)))
      if (!list) return 0
      let best = 0
      for (const o of list) best = max(best, profile(o, hypot(x - o.x, z - o.z)))
      return best
    },
    rise(x, z, h) {
      if (h === undefined || h === null) return this.riseAt(x, z)
      const ax = sin(h) * AXLE, az = -cos(h) * AXLE
      return (this.riseAt(x + ax, z + az) + this.riseAt(x - ax, z - az)) / 2
    },
    list: () => [...islands.values()].map((v) => ({ ...v.island })),
    dispose() {
      for (const v of islands.values()) v.mesh.geometry.dispose()
      islands.clear()
      grid.clear()
      material.dispose()
      scene?.remove(group)
    },
  }
}
