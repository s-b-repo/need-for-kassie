// Bus lanes, BRT stations, give-way signs and marked crossings, from public/map/transit.json
// (tools/osm_transit.py, OpenStreetMap). None of it is in the map pack, so it streams with the tiles here.
//
//   Bus lanes: OSM bus:lanes, psv:lanes, lanes:psv and the older busway=lane, matched to the pack's
//     streets as each tile arrives. A matched street gets e.bus = [forward, backward], each null or
//     { mask, s0, s1 }: which of roam.js's lanes in that direction are for buses (bit k is laneOffset's
//     lane k, so bit lanes − 1 is the kerb lane), from s0 to s1 metres along the street. A road mapped as
//     closed to all but buses gets e.busOnly, like a busway. city.js paints them red (it draws a tile after
//     add() has run), roam.js keeps traffic out (busLane, Traffic.keepOut) bar the bold few, and this
//     module letters BUS on them every 90 m.
//   BRT stations: a bus platform or station outline (public_transport=platform or station) within 9 m of a
//     busway is a median station: a platform 0.9 m high, glass on the sides away from the busway, steel
//     posts and a roof. Solid through barriers.js lend(). Most of the Rea Vaya stations (89 of 91) are mapped
//     as buildings as well, which the pack already stands up; those are left to it. Other platforms are low
//     kerbs, drawn by barriers.js as bus stops.
//   Give-way signs: each marks its approach (node.yields, a Set of streets), so world.js puts up a
//     yield sign there instead of a generated stop sign and roam.js traffic slows instead of stopping.
//   Crossings: the marked ones (zebra, marked, uncontrolled) get zebra bars across the street, except at
//     robots, where junctions.js already paints the crossing.
//
//   const transit = createTransit({ scene, city, ground, low })
//   await transit.ready             the file is read (a missing file leaves everything empty)
//   transit.add(tile)               after city.add, before the tile is drawn
//   transit.remove(tile)            before city.remove
//   transit.signs(tile)             [{ x, z, h, node, e }] yield signs to stand where no stop sign is generated
//   transit.blocks(x, z, reach)     [{ x, y, z, r, kind: 'station' }] for barriers.lend
//   transit.counts, transit.dispose()
//   decode(rows, tx, ty)            a tile's rows in game metres (pure, for tests)
//   matchBus(city, tile, runs)      marks the tile's streets (pure but for city.nearestRoad)
//
// Space: x east, z south. transit.json rows are decimetres from the tile's south-west corner, y north.
import * as THREE from './three.module.min.js'
import { laneCount, laneOffset, laneWidth, along, BUSWAY } from './roam.js'

const { floor, hypot, cos, sin, min, max, abs, PI } = Math
const TILE = 500
const STEP = 6 // metres between the samples that match a bus lane to a street
const LETTERS = 90 // metres between BUS markings
const PAINT = 0.116 // paint height above the ground, as junctions.js
const STATION_H = 0.9 // a BRT platform's floor above the road (median stations take high-floor buses)

export function decode(rows, tx, ty) {
  const ox = tx * TILE, oy = ty * TILE, X = (v) => ox + v / 10, Z = (v) => -(oy + v / 10)
  const line = (r, from) => { const pts = []; for (let i = from; i + 1 < r.length; i += 2) pts.push(X(r[i]), Z(r[i + 1])); return pts }
  return {
    bus: (rows?.b ?? []).map((r) => ({ dir: r[0], mask: r[1], n: r[2], pts: line(r, 3) })),
    plat: (rows?.p ?? []).map((r) => ({ kind: r[0], closed: !!r[1], pts: line(r, 2) })),
    give: (rows?.g ?? []).map((r) => ({ x: X(r[0]), z: Z(r[1]), dir: r[2] })),
    cross: (rows?.c ?? []).map((r) => ({ type: r[0], x: X(r[1]), z: Z(r[2]) })),
  }
}

// Mark the tile's streets that carry the given bus-lane runs. Returns the number of directions marked.
export function matchBus(city, tile, runs) {
  const hits = new Map() // edge -> { whole, sides: [{ s0, s1, mask, n }, same backward] }
  const mine = (e) => e.tile === tile && e.kind <= 9 && e.kind !== BUSWAY
  for (const run of runs) {
    const p = run.pts
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, len = hypot(dx, dz)
      if (len < 0.5) continue
      const hr = Math.atan2(dx, -dz)
      for (let d = 0; d <= len; d += STEP) {
        const x = ax + (dx * min(d, len)) / len, z = az + (dz * min(d, len)) / len
        const r = city.nearestRoad(x, z, 9, mine)
        if (!r || abs(cos(r.h - hr)) < 0.8) continue
        let h = hits.get(r.e)
        if (!h) hits.set(r.e, (h = { whole: 0, sides: [null, null] }))
        if (run.dir === 0) { h.whole++; continue }
        // Which way along the street the bus lane's traffic runs.
        const travel = hr + (run.dir < 0 ? PI : 0), side = cos(r.h - travel) > 0 ? 0 : 1
        const o = (h.sides[side] ??= { s0: Infinity, s1: -Infinity, mask: 0, n: 0, count: 0 })
        o.s0 = min(o.s0, r.s); o.s1 = max(o.s1, r.s); o.mask |= run.mask; o.n = max(o.n, run.n); o.count++
      }
    }
  }
  let marked = 0
  for (const [e, h] of hits) {
    if (h.whole * STEP >= e.len * 0.5) { e.busOnly = true; marked += 2; continue }
    const n = laneCount(e)
    for (const side of [0, 1]) {
      const o = h.sides[side]
      if (!o || o.count < 2) continue
      // A one-way street's lanes run one way only: a contraflow bus lane is not drawn.
      if (e.flags & 1 && side === 1) continue
      // OSM counts from the kerb (bit 0); roam.js's lane n − 1 is the kerb lane.
      let mask = 0
      for (let j = 0; j < 8; j++) if ((o.mask >> j) & 1 && n - 1 - j >= 0) mask |= 1 << (n - 1 - j)
      if (!mask) continue
      let s0 = max(0, o.s0 - STEP), s1 = min(e.len, o.s1 + STEP)
      if (s1 - s0 > e.len * 0.8) { s0 = 0; s1 = e.len }
      e.bus ??= [null, null]
      e.bus[side] = { mask, s0, s1 }
      marked++
    }
  }
  return marked
}

function lettering() {
  if (typeof document === 'undefined') return null // tests under Node: no canvas, no letters
  const c = document.createElement('canvas')
  c.width = 128; c.height = 512
  const g = c.getContext('2d')
  g.clearRect(0, 0, 128, 512)
  g.fillStyle = '#fff'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  // Road letters are stretched along the lane, so a driver reads them foreshortened.
  g.save(); g.translate(64, 256); g.scale(1, 3.4); g.font = '900 52px sans-serif'; g.fillText('BUS', 0, 0, 120); g.restore()
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export function createTransit({ scene, city, ground, low = false, url = 'map/transit.json', data = null } = {}) {
  let file = data
  const ready = data ? Promise.resolve(data) : fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => (file = d))
  const views = new Map() // tile id -> { group, blocks, signs }
  const counts = { lanes: 0, letters: 0, stations: 0, crossings: 0, yields: 0 }
  const group = new THREE.Group()
  group.name = 'transit'
  scene?.add(group)

  // Every material once, at creation (the renderer must never compile a program mid-drive).
  const letterMap = lettering()
  const letterMat = new THREE.MeshStandardMaterial({ map: letterMap, alphaTest: 0.45, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const letterGeo = new THREE.PlaneGeometry(1.5, 5.2).rotateX(-PI / 2)
  const CAP = low ? 600 : 2400
  const letters = new THREE.InstancedMesh(letterGeo, letterMat, CAP)
  letters.count = 0
  letters.frustumCulled = false
  letters.receiveShadow = true
  group.add(letters)
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 })
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x8fb8bf, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })
  const slots = new Map() // tile id -> [instance matrices]
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3()

  function refill() {
    let n = 0
    for (const list of slots.values()) for (const m of list) { if (n >= CAP) break; letters.setMatrixAt(n++, m) }
    letters.count = n
    letters.instanceMatrix.needsUpdate = true
    counts.letters = n
  }

  const roadTop = (e) => 0.05 + (12 - e.kind) * 0.004
  function surface(e, out, x, z) {
    return e.lift ? city.roadY(e, out.i, out.t, x, z) + roadTop(e) + 0.012 : ground(x, z) + PAINT
  }

  function busLetters(tile) {
    const list = []
    for (const e of tile.edges) {
      if (!e.bus) continue
      for (const side of [0, 1]) {
        const r = e.bus[side]
        if (!r) continue
        counts.lanes++
        const n = laneCount(e), out = {}
        for (let s = side ? r.s1 - 18 : r.s0 + 18; side ? s > r.s0 + 8 : s < r.s1 - 8; s += side ? -LETTERS : LETTERS)
          for (let k = 0; k < n; k++) {
            if (!((r.mask >> k) & 1)) continue
            const p = along(e, s, out), h = p.h + (side ? PI : 0), off = laneOffset(e, k)
            const x = p.x - cos(h) * off, z = p.z - sin(h) * off
            q.setFromAxisAngle(up, -h)
            at.set(x, surface(e, out, x, z) + 0.004, z)
            list.push(new THREE.Matrix4().compose(at, q, one))
          }
      }
    }
    return list
  }

  // Zebra bars across a street at each marked crossing not at a robot.
  function zebras(tile, crossings, pos) {
    for (const c of crossings) {
      if (c.type !== 0) continue
      // Only a street at ground level: a crossing under a freeway deck is not painted on the deck.
      const r = city.nearestRoad(c.x, c.z, 7, (e) => e.kind >= 2 && e.kind <= 7 && !(e.flags & 4), ground(c.x, c.z))
      if (!r || r.d > r.e.width / 2 + 0.5) continue
      const robot = [r.e.a, r.e.b].some((k) => { const n = city.nodes.get(k); return n?.signal && hypot(n.x - r.x, n.z - r.z) < 30 })
      if (robot) continue
      const e = r.e, h = r.h, ax = cos(h), az = sin(h), fx = sin(h), fz = -cos(h), half = e.width / 2 - 0.3
      const y = (x, z) => (e.lift ? r.y + roadTop(e) + 0.012 : ground(x, z) + PAINT)
      for (let s = -half; s + 0.5 <= half; s += 1.0) {
        const corner = (u, v) => { const x = r.x + ax * u + fx * v, z = r.z + az * u + fz * v; return [x, y(x, z), z] }
        const a = corner(s, -1.5), b = corner(s + 0.5, -1.5), cc = corner(s + 0.5, 1.5), d = corner(s, 1.5)
        // Wound to face up whichever way the street runs (seen from above, anticlockwise).
        const up = (b[2] - a[2]) * (cc[0] - a[0]) - (b[0] - a[0]) * (cc[2] - a[2]) > 0
        if (up) pos.push(...a, ...b, ...cc, ...a, ...cc, ...d)
        else pos.push(...a, ...cc, ...b, ...a, ...d, ...cc)
      }
      counts.crossings++
    }
  }

  // A median BRT station: platform, posts, glass on the far sides, a roof. Returns its collision posts.
  function station(ring, solid, glass) {
    const pts2 = []
    for (let i = 0; i < ring.length; i += 2) pts2.push(new THREE.Vector2(ring[i], ring[i + 1]))
    if (pts2.length > 2 && pts2[0].distanceTo(pts2[pts2.length - 1]) < 0.01) pts2.pop()
    if (pts2.length < 3) return []
    let cx = 0, cz = 0
    for (const p of pts2) { cx += p.x; cz += p.y }
    cx /= pts2.length; cz /= pts2.length
    const base = ground(cx, cz), floorY = base + STATION_H, roofY = floorY + 2.9
    const concrete = [0.62, 0.61, 0.58], steel = [0.36, 0.38, 0.4], roof = [0.22, 0.24, 0.26]
    // One triangle, wound so its face points along `want` (up, down, or out from the station).
    const face = (out, col, a, b, c, want) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const [p, q] = nx * want[0] + ny * want[1] + nz * want[2] >= 0 ? [b, c] : [c, b]
      out.pos.push(...a, ...p, ...q)
      if (col) out.col.push(...col, ...col, ...col)
    }
    const UP = [0, 1, 0], DOWN = [0, -1, 0]
    const grow = (p, k) => { const dx = p.x - cx, dz = p.y - cz, l = hypot(dx, dz) || 1; return [p.x + (dx / l) * k, p.y + (dz / l) * k] }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts2, [])) {
      const A = pts2[a], B = pts2[b], C = pts2[c]
      face(solid, concrete, [A.x, floorY, A.y], [B.x, floorY, B.y], [C.x, floorY, C.y], UP)
      // The roof reaches 0.4 m past the platform all round.
      const [ax, az] = grow(A, 0.4), [bx, bz] = grow(B, 0.4), [qx, qz] = grow(C, 0.4)
      face(solid, roof, [ax, roofY + 0.25, az], [bx, roofY + 0.25, bz], [qx, roofY + 0.25, qz], UP)
      face(solid, roof, [ax, roofY, az], [bx, roofY, bz], [qx, roofY, qz], DOWN)
    }
    const posts = []
    const busway = (x, z) => { const r = city.nearestRoad(x, z, 12, (e) => e.kind === BUSWAY || e.busOnly); return r && r.d < r.e.width / 2 + 2.2 }
    for (let i = 0; i < pts2.length; i++) {
      const A = pts2[i], B = pts2[(i + 1) % pts2.length], len = A.distanceTo(B)
      if (len < 0.05) continue
      const mx = (A.x + B.x) / 2, mz = (A.y + B.y) / 2, outward = [mx - cx, 0, mz - cz]
      // The platform's face, down below the road.
      face(solid, concrete, [A.x, base - 0.3, A.y], [B.x, base - 0.3, B.y], [B.x, floorY, B.y], outward)
      face(solid, concrete, [A.x, base - 0.3, A.y], [B.x, floorY, B.y], [A.x, floorY, A.y], outward)
      // A steel post at the corner: four faces.
      const w = 0.07, sq = [[A.x - w, A.y - w], [A.x + w, A.y - w], [A.x + w, A.y + w], [A.x - w, A.y + w]]
      for (let j = 0; j < 4; j++) {
        const [x0, z0] = sq[j], [x1, z1] = sq[(j + 1) % 4], o = [(x0 + x1) / 2 - A.x, 0, (z0 + z1) / 2 - A.y]
        face(solid, steel, [x0, floorY, z0], [x1, floorY, z1], [x1, roofY, z1], o)
        face(solid, steel, [x0, floorY, z0], [x1, roofY, z1], [x0, roofY, z0], o)
      }
      // Glass between the posts, except on the busway side where the doors open (drawn both sides).
      if (!busway(mx, mz)) {
        const lo = floorY + 0.15, hi = floorY + 2.4
        face(glass, null, [A.x, lo, A.y], [B.x, lo, B.y], [B.x, hi, B.y], outward)
        face(glass, null, [A.x, lo, A.y], [B.x, hi, B.y], [A.x, hi, A.y], outward)
      }
      for (let s = 0; s <= len; s += 1.2) {
        const t = s / len
        posts.push({ x: A.x + (B.x - A.x) * t, y: base, z: A.y + (B.y - A.y) * t, r: 0.6, kind: 'station' })
      }
    }
    counts.stations++
    return posts
  }

  function mesh(pos, col, material) {
    if (!pos.length) return null
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeVertexNormals()
    const m = new THREE.Mesh(g, material)
    m.receiveShadow = true
    return m
  }

  function add(tile) {
    if (!file || views.has(tile.id)) return
    const rows = file.tiles?.[tile.tx + '_' + tile.ty]
    if (!rows) return
    const d = decode(rows, tile.tx, tile.ty)
    if (d.bus.length) matchBus(city, tile, d.bus)
    const view = { group: new THREE.Group(), blocks: [], signs: [] }
    // Give-way approaches: the street the sign stands on, at its nearer junction. Most stand where a service
    // road (kind 8: a car park's or an estate's way out) meets the street, where no stop sign is generated.
    for (const g of d.give) {
      const r = city.nearestRoad(g.x, g.z, 20, (e) => e.kind >= 2 && e.kind <= 8, ground(g.x, g.z))
      if (!r) continue
      const key = r.s > r.e.len / 2 ? r.e.b : r.e.a, node = city.nodes.get(key)
      if (!node || hypot(node.x - g.x, node.z - g.z) > 45) continue
      ;(node.yields ??= new Set()).add(r.e)
      // The way traffic faces: towards that junction.
      const h = r.h + (key === r.e.a ? PI : 0), off = r.e.width / 2 + 0.9
      view.signs.push({ x: r.x - cos(h) * off, z: r.z - sin(h) * off, h, node, e: r.e })
      counts.yields++
    }
    const paint = []
    zebras(tile, d.cross, paint)
    const solid = { pos: [], col: [] }, glass = { pos: [], col: null }
    if (!low) for (const p of d.plat) {
      if ((p.kind !== 0 && p.kind !== 2) || !p.closed || p.pts.length < 8) continue
      let cx = 0, cz = 0
      for (let i = 0; i < p.pts.length; i += 2) { cx += p.pts[i]; cz += p.pts[i + 1] }
      cx /= p.pts.length / 2; cz /= p.pts.length / 2
      // Most Rea Vaya stations are mapped as buildings too, and the pack already stands them up.
      if (city.inBuilding(cx, cz)) continue
      const r = city.nearestRoad(cx, cz, 14, (e) => e.kind === BUSWAY || e.busOnly)
      if (!r || r.d > r.e.width / 2 + 9) continue
      view.blocks.push(...station(p.pts, solid, glass))
    }
    const solidMesh = mesh(solid.pos, solid.col, solidMat)
    if (solidMesh) solidMesh.castShadow = true
    for (const m of [mesh(paint, null, paintMat), solidMesh, mesh(glass.pos, null, glassMat)]) if (m) view.group.add(m)
    group.add(view.group)
    views.set(tile.id, view)
    const list = busLetters(tile)
    if (list.length) { slots.set(tile.id, list); refill() }
  }

  function remove(tile) {
    const view = views.get(tile.id)
    if (!view) return
    for (const m of view.group.children) m.geometry.dispose()
    view.group.removeFromParent()
    views.delete(tile.id)
    if (slots.delete(tile.id)) refill()
  }

  function blocks(x, z, reach) {
    const out = []
    for (const v of views.values()) for (const b of v.blocks) if (abs(b.x - x) < reach + b.r && abs(b.z - z) < reach + b.r) out.push(b)
    return out
  }

  return {
    ready, group, counts, add, remove, blocks,
    signs: (tile) => views.get(tile.id)?.signs ?? [],
    get loaded() { return !!file },
    dispose() {
      for (const v of views.values()) for (const m of v.group.children) m.geometry.dispose()
      views.clear(); slots.clear()
      group.removeFromParent()
      letterGeo.dispose(); letterMat.dispose(); letterMap?.dispose(); paintMat.dispose(); solidMat.dispose(); glassMat.dispose()
      letters.dispose?.()
    },
  }
}
