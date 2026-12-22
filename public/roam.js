import {armFor,signal,StopOrder,stopArms,stopLine} from './signals.js'
import { Terrain } from './terrain.js'
// Free-roam simulation on imported street tiles. No rendering here, so it runs under Node tests.
// Space: x = east, z = −north, y = up, metres. Heading 0 = north, clockwise positive.
// Roads may carry a lift: metres above the ground at each vertex, for bridges and their ramps.
export const TILE = 500
const CELL = 25
const F = { oneway: 1, bridge: 2, tunnel: 4, unpaved: 8, roundabout: 16, lit: 32, link: 64 }
export const flags = F
const cellKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768)
const nodeKey = (X, Y) => (X + 33554432) * 67108864 + (Y + 33554432)
const { sin, cos, hypot, abs, min, max, sign, atan2, exp, sqrt, PI, floor } = Math
export const clamp = (x, a, b) => max(a, min(b, x))
export const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const hashAt = (x, z) => {
  const v = sin(x * 127.1 + z * 311.7) * 43758.5453
  return v - floor(v)
}
export function rng(seed) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

// ---- city: decoded tiles, a street graph and a spatial grid ----------------------------------
export class City {
  constructor(terrain = new Terrain()) {
    this.terrain = terrain
    this.down = new Set() // keys of collapsed buildings, kept while tiles stream in and out
    // Generated garden walls and tunnel enclosures (see enclose): true builds them with the tile,
    // 'later' leaves the caller to run enclose(tile) when it has time, false leaves them out.
    this.scenery = true
    this.landmarks = [] // [{ x, z, h, name }]: published heights of well-known buildings
    // Mapped walls (barriers.js): pieces(tile, city) gives masonry to file like garden walls, and
    // covers(x0, z0, x1, z1) says where one already runs, so no garden wall is invented there.
    this.mapped = null
    this.tiles = new Map()
    this.grid = new Map()
    this.nodes = new Map()
    this.edges = new Set()
    this.maxSpeed = 34 // highest road speed seen (m/s), so the A* heuristic stays admissible
    this.version = 0
  }
  cell(cx, cz, make) {
    const k = cellKey(cx, cz)
    let c = this.grid.get(k)
    if (!c && make) this.grid.set(k, (c = { walls: [], roads: [], water: [], decks: [], roofs: [], cover: [], big: [] }))
    return c
  }
  // Returns a function that files an item under every grid cell its bounding box touches.
  toucher(tile) {
    return (x0, z0, x1, z1, list, item) => {
      const a = floor(min(x0, x1) / CELL), b = floor(max(x0, x1) / CELL), c = floor(min(z0, z1) / CELL), d = floor(max(z0, z1) / CELL)
      for (let cx = a; cx <= b; cx++)
        for (let cz = c; cz <= d; cz++) {
          this.cell(cx, cz, true)[list].push(item)
          tile.cells.add(cellKey(cx, cz))
        }
    }
  }
  has(tx, ty) {
    return this.tiles.has(tx + '_' + ty)
  }
  add(tx, ty, data) {
    const id = tx + '_' + ty
    if (this.tiles.has(id)) return this.tiles.get(id)
    const ox = tx * TILE,
      oy = ty * TILE
    const tile = { id, tx, ty, edges: [], buildings: [], areas: [], lines: [], points: [], drives: [], cells: new Set(), names: data?.n ?? [] }
    this.tiles.set(id, tile)
    if (!data) return tile
    const touch = this.toucher(tile)
    const ring = (flat) => {
      const out = new Float32Array(flat.length)
      for (let i = 0; i < flat.length; i += 2) {
        out[i] = ox + flat[i] / 10
        out[i + 1] = -(oy + flat[i + 1] / 10)
      }
      return out
    }
    for (const [kind, name, fl, width, lanes, layer, speed, flat, rise] of data.r ?? []) {
      const pts = ring(flat),
        n = pts.length / 2,
        cum = new Float32Array(n)
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1])
      let lift = null
      if (rise && rise.length === n && rise.some((v) => v > 0)) {
        lift = new Float32Array(n)
        for (let i = 0; i < n; i++) lift[i] = max(0, rise[i]) / 10
      }
      // top: the deck's own height at each vertex. blend: 0 where the road still lies on the
      // ground, 1 where it is a level deck clear of it.
      let top = null, blend = null
      if (lift) {
        top = new Float32Array(n)
        blend = new Float32Array(n)
        for (let i = 0; i < n; i++) {
          top[i] = this.terrain.height(pts[2 * i], pts[2 * i + 1]) + lift[i]
          blend[i] = clamp((lift[i] - 0.3) / 1.2, 0, 1)
        }
      }
      const e = {
        tile, kind, name: name < 0 ? '' : tile.names[name], flags: fl, width: width / 10, lanes, layer,
        speed: speed / 3.6, pts, cum, len: cum[n - 1], cars: [], lift, top, blend,
        a: nodeKey(tx * 5000 + flat[0], ty * 5000 + flat[1]),
        b: nodeKey(tx * 5000 + flat[flat.length - 2], ty * 5000 + flat[flat.length - 1]),
      }
      if (e.len < 0.05) continue
      if (e.speed > this.maxSpeed) this.maxSpeed = e.speed
      tile.edges.push(e)
      this.edges.add(e)
      for (const [key, i] of e.a === e.b ? [[e.a, 0]] : [[e.a, 0], [e.b, n - 1]]) {
        let node = this.nodes.get(key)
        if (!node) this.nodes.set(key, (node = { key, x: pts[2 * i], z: pts[2 * i + 1], edges: [], signal: false }))
        node.edges.push(e)
      }
      for (let i = 0; i < n - 1; i++) {
        const item = { e, i, tile }
        touch(pts[2 * i], pts[2 * i + 1], pts[2 * i + 2], pts[2 * i + 3], 'roads', item)
        if (lift && (lift[i] > 0.05 || lift[i + 1] > 0.05)) touch(pts[2 * i], pts[2 * i + 1], pts[2 * i + 2], pts[2 * i + 3], 'decks', item)
      }
    }
    let index = 0
    // A mapped part that starts above the ground (a tower on a podium, an upper block) needs something
    // under it. Where the map holds nothing below it, the part is drawn down to the ground instead of
    // being left hanging in the air.
    const outlines = (data.b ?? []).map((b) => {
      const pts = ring(b[5])
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let i = 0; i < pts.length; i += 2) { x0 = min(x0, pts[i]); x1 = max(x1, pts[i]); z0 = min(z0, pts[i + 1]); z1 = max(z1, pts[i + 1]) }
      return { pts, top: b[0] / 10, base: b[1] / 10, x0, x1, z0, z1 }
    })
    const held = (o, x, z) => {
      for (const u of outlines)
        if (u !== o && u.base < o.base - 0.5 && u.top >= o.base - 1.5 && x >= u.x0 && x <= u.x1 && z >= u.z0 && z <= u.z1 && inside(u.pts, x, z)) return true
      return false
    }
    for (const o of outlines) {
      if (!(o.base > 0)) continue
      const n = o.pts.length / 2
      let cx = 0, cz = 0, on = 0
      for (let i = 0; i < n; i++) { cx += o.pts[2 * i]; cz += o.pts[2 * i + 1] }
      cx /= n; cz /= n
      if (held(o, cx, cz)) on++
      for (let i = 0; i < n; i++) if (held(o, cx + (o.pts[2 * i] - cx) * 0.8, cz + (o.pts[2 * i + 1] - cz) * 0.8)) on++
      if (!on) o.grounded = true
    }
    for (const b of data.b ?? []) {
      const { pts, grounded } = outlines[index], key = id + ':' + index++
      // Floors are level: the building stands on the ground height at the middle of its outline.
      let mx = 0, mz = 0, low = Infinity
      for (let i = 0; i < pts.length; i += 2) {
        const j = (i + 2) % pts.length
        mx += pts[i]; mz += pts[i + 1]
        low = min(low, this.terrain.height(pts[i], pts[i + 1]))
        // A long wall can cross a dip between its corners.
        if (hypot(pts[j] - pts[i], pts[j + 1] - pts[i + 1]) > 14) low = min(low, this.terrain.height((pts[i] + pts[j]) / 2, (pts[i + 1] + pts[j + 1]) / 2))
      }
      const g = this.terrain.height(mx / (pts.length / 2), mz / (pts.length / 2))
      const building = { tile, key, h: b[0] / 10, base: grounded ? 0 : b[1] / 10, src: b[2], kind: b[3], name: b[4] < 0 ? '' : tile.names[b[4]], pts, holes: (b[6] ?? []).map(ring), g, low: min(low, g), down: this.down.has(key), harm: 0 }
      if (grounded) building.grounded = b[1] / 10
      // What the building is likely to be (looks.js, data.looks when the tile's looks match it): its type
      // and its shop sign, and a height believable for that type, which collision and sight use too. A
      // mapped height stays unless it is absurd for the type; parts raised off the ground keep theirs.
      const looks = data.looks
      if (looks) {
        const k = index - 1
        building.type = looks.looks[k]
        building.sign = looks.signs[k]
        if (building.type && building.base === 0) {
          const seed = Math.abs(Math.sin(pts[0] * 12.9898 + pts[1] * 78.233) * 43758.5453) % 1
          building.h = lookHeight(building.type, building.h, { tagged: building.src === 1 || building.src === 2, seed })
        }
      }
      tile.buildings.push(building)
      // A canopy, skywalk or block mapped across a public street is carried over it, as in life,
      // instead of standing in the road.
      if (building.base <= 2.5 && this.spansStreet(pts)) {
        building.over = true
        building.base = 4.6
        building.h = max(building.h, 5.4)
        // It stands on columns at the corners that are clear of the carriageway.
        building.posts = []
        for (let i = 0; i < pts.length; i += 2) {
          const x = pts[i] + (mx / (pts.length / 2) - pts[i]) * 0.06, z = pts[i + 1] + (mz / (pts.length / 2) - pts[i + 1]) * 0.06
          if (this.offRoad(x, z) > 0.7) building.posts.push(x, z)
        }
      }
      if (building.base > 2.5) continue // raised parts do not block a car
      let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity
      for (let i = 0; i < pts.length; i += 2) {
        bx0 = min(bx0, pts[i]); bx1 = max(bx1, pts[i]); bz0 = min(bz0, pts[i + 1]); bz1 = max(bz1, pts[i + 1])
      }
      // A building wider than two cells in both axes can hold an interior cell that no wall segment
      // touches: file it in `big` across its footprint box so inBuilding() and surface() see its centre.
      if (floor(bx1 / CELL) - floor(bx0 / CELL) >= 2 && floor(bz1 / CELL) - floor(bz0 / CELL) >= 2)
        touch(bx0, bz0, bx1, bz1, 'big', building)
      for (const r of [pts, ...building.holes]) {
        const n = r.length / 2
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n
          const w = { x0: r[2 * i], z0: r[2 * i + 1], x1: r[2 * j], z1: r[2 * j + 1], tile, building }
          touch(w.x0, w.z0, w.x1, w.z1, 'walls', w)
        }
      }
    }
    for (const a of data.a ?? []) {
      const area = { tile, kind: a[0], pts: ring(a[1]), holes: (a[2] ?? []).map(ring) }
      tile.areas.push(area)
      if (area.kind !== 1) continue
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let i = 0; i < area.pts.length; i += 2) {
        x0 = min(x0, area.pts[i]); x1 = max(x1, area.pts[i]); z0 = min(z0, area.pts[i + 1]); z1 = max(z1, area.pts[i + 1])
      }
      touch(x0, z0, x1, z1, 'water', area)
    }
    for (const l of data.l ?? []) {
      const line = { kind: l[0], flags: l[1], pts: ring(l[2]) }
      const rise = l[3], n = line.pts.length / 2
      // A railway on a bridge carries the same lift list as a road. Trains are not simulated,
      // so it is scenery: the deck is drawn, and nothing drives on it.
      if (line.kind === 0 && rise && rise.length === n && rise.some((v) => v > 0)) {
        const pts = line.pts, cum = new Float32Array(n), lift = new Float32Array(n), top = new Float32Array(n), blend = new Float32Array(n)
        for (let i = 0; i < n; i++) {
          if (i) cum[i] = cum[i - 1] + hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1])
          lift[i] = max(0, rise[i]) / 10
          top[i] = this.terrain.height(pts[2 * i], pts[2 * i + 1]) + lift[i]
          blend[i] = clamp((lift[i] - 0.3) / 1.2, 0, 1)
        }
        Object.assign(line, { lift, top, blend, cum, len: cum[n - 1], width: 3.4 })
      }
      tile.lines.push(line)
    }
    for (const p of data.p ?? []) {
      const pt = { kind: p[0], x: ox + p[1] / 10, z: -(oy + p[2] / 10), extra: p[3] }
      tile.points.push(pt)
    }
    // Junction nodes close to a mapped traffic signal are signal controlled.
    for (const p of tile.points)
      if (p.kind === 0) {
        let best, d = 18
        for (const e of tile.edges)
          for (const key of [e.a, e.b]) {
            const node = this.nodes.get(key), dd = hypot(node.x - p.x, node.z - p.z)
            if (dd < d) { d = dd; best = node }
          }
        if (best) { best.signal = true; p.junction = best }
      }
    // A well-known building takes its published height in place of the estimate.
    for (const m of this.landmarks) {
      if (m.x < ox - 300 || m.x > ox + TILE + 300 || -m.z < oy - 300 || -m.z > oy + TILE + 300) continue
      // Every part standing over the point rises with it, keeping its own share of the height.
      const over = tile.buildings.filter((b) => !b.made && inside(b.pts, m.x, m.z)), top = Math.max(0, ...over.map((b) => b.h))
      for (const b of over) {
        b.h = b.h >= top - 0.5 ? m.h : Math.max(b.base + 1, (b.h * m.h) / top)
        b.src = 9
        b.landmark = m.name
      }
    }
    if (this.scenery === true) this.enclose(tile, touch)
    if (this.scenery === true) this.shrubs(tile, touch)
    this.version++
    return tile
  }
  // ---- cover ----------------------------------------------------------------------------------
  // Bushes and hedges round the houses, and shrubs in parks and woodland. None of this is map data: a
  // seed per tile puts them in the same places every visit. A bush is cover, never solid: it blocks a
  // line of sight (blocked) and a car pushes through it. grass.js draws them from tile.bushes.
  shrubs(tile, touch = this.toucher(tile)) {
    if (tile.bushes) return
    const random = rng((Math.imul(tile.tx, 73856093) ^ Math.imul(tile.ty, 19349663) ^ 0x5b5e) >>> 0)
    const list = (tile.bushes = [])
    const put = (x, z, r, h, garden = false) => {
      // Clear of the carriageway and of the footpath city.js lays beside it (to 1.2 m past offRoad's margin).
      if (list.length >= 900 || this.offRoad(x, z) < r + 1.25 || this.inBuilding(x, z) || this.inWater(x, z)) return false
      const b = { x, z, r, h, tile, seed: random(), garden }
      list.push(b)
      touch(x - r, z - r, x + r, z + r, 'cover', b)
      return true
    }
    // Gardens: a shrub or a hedge beside many houses (looks.js 5 house, 4 township, or a mapped house).
    for (const b of tile.buildings) {
      if (b.made || b.base > 0 || b.over) continue
      const chance = b.type === 5 ? 0.6 : b.type === 4 ? 0.25 : b.type === undefined && (b.kind === 1 || b.kind === 2) ? 0.45 : 0
      if (!chance || random() > chance) continue
      const p = b.pts, n = p.length / 2, i = floor(random() * n), j = (i + 1) % n
      const ax = p[2 * i], az = p[2 * i + 1], ex = p[2 * j] - ax, ez = p[2 * j + 1] - az, len = hypot(ex, ez)
      if (len < 2) continue
      // Out from the wall, on whichever side is not the house.
      let nx = ez / len, nz = -ex / len
      const mx = ax + ex / 2, mz = az + ez / 2
      if (inside(p, mx + nx * 0.6, mz + nz * 0.6)) { nx = -nx; nz = -nz }
      const out = 1.6 + random() * 3.4
      if (random() < 0.2) {
        // A hedge: a row of shrubs along the wall.
        const h = 1.4 + random() * 1.1
        for (let k = 0, m = Math.min(5, floor(len / 1.6)); k < m; k++) {
          const t = (k + 0.5) / m
          put(ax + ex * t + nx * out, az + ez * t + nz * out, 0.75 + random() * 0.2, h + random() * 0.2, true)
        }
      } else {
        const t = 0.15 + random() * 0.7
        put(ax + ex * t + nx * out, az + ez * t + nz * out, 0.6 + random() * 0.9, 1.1 + random() * 1.3, true)
        if (random() < 0.35) put(ax + ex * t + nx * (out + 1.2), az + ez * t + nz * (out + 1.2) + (random() - 0.5) * 2, 0.5 + random() * 0.6, 0.9 + random() * 0.9, true)
      }
    }
    // Parks and woodland: scattered shrubs, thicker in the woods.
    for (const a of tile.areas) {
      if (a.kind !== 0 && a.kind !== 4) continue
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, area = 0
      const q = a.pts, n = q.length / 2
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        x0 = min(x0, q[2 * i]); x1 = max(x1, q[2 * i]); z0 = min(z0, q[2 * i + 1]); z1 = max(z1, q[2 * i + 1])
        area += q[2 * i] * q[2 * j + 1] - q[2 * j] * q[2 * i + 1]
      }
      const want = min(a.kind === 4 ? 140 : 50, abs(area) / 2 / (a.kind === 4 ? 110 : 420))
      for (let k = 0, got = 0; k < want * 3 && got < want; k++) {
        const x = x0 + random() * (x1 - x0), z = z0 + random() * (z1 - z0)
        if (!inside(q, x, z) || a.holes.some((h) => inside(h, x, z))) continue
        if (put(x, z, 0.7 + random() * 1.1, 1.0 + random() * (a.kind === 4 ? 1.6 : 1.1))) got++
      }
    }
  }
  // A tree's crown, filed by world.js when it plants one: from the air it hides a car stopped under it.
  addCrown(tile, x, z, r, top) {
    if (!tile?.cells) return
    const c = { x, z, r, h: top, crown: true, tile }
    this.toucher(tile)(x - r, z - r, x + r, z + r, 'cover', c)
  }
  // The cover at a point: the bush the car is in, or (crown) the tree it is under.
  coverAt(x, z, crown = false) {
    const c = this.cell(floor(x / CELL), floor(z / CELL))
    if (!c) return null
    for (const b of c.cover) if (!!b.crown === crown && (x - b.x) ** 2 + (z - b.z) ** 2 < b.r * b.r) return b
    return null
  }
  remove(tx, ty) {
    const id = tx + '_' + ty,
      tile = this.tiles.get(id)
    if (!tile) return
    this.tiles.delete(id)
    for (const k of tile.cells) {
      const c = this.grid.get(k)
      if (!c) continue
      for (const list of ['walls', 'roads', 'water', 'decks', 'roofs', 'cover', 'big']) c[list] = c[list].filter((i) => i.tile !== tile)
      if (!c.walls.length && !c.roads.length && !c.water.length && !c.cover.length && !c.big.length) this.grid.delete(k)
    }
    for (const e of tile.edges) {
      this.edges.delete(e)
      e.dead = true
      for (const key of [e.a, e.b]) {
        const node = this.nodes.get(key)
        if (!node) continue
        node.edges = node.edges.filter((x) => x !== e)
        if (!node.edges.length) this.nodes.delete(key)
      }
    }
    this.version++
  }
  // Height of the road surface of edge e, on segment s at fraction t, under the point (x, z).
  roadY(e, s, t, x, z) {
    const g = this.terrain.height(x, z)
    if (!e.lift) return g
    const w = e.blend[s] + (e.blend[s + 1] - e.blend[s]) * t
    return (1 - w) * (g + e.lift[s] + (e.lift[s + 1] - e.lift[s]) * t) + w * (e.top[s] + (e.top[s + 1] - e.top[s]) * t)
  }
  // Closest point on any road within `reach` metres. With `y`, only roads at about that height
  // count, so a car under a bridge is on the street below and not on the deck above.
  nearestRoad(x, z, reach = 30, filter, y) {
    const r = Math.ceil(reach / CELL),
      cx = floor(x / CELL),
      cz = floor(z / CELL)
    let best = null,
      bd = reach
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const c = this.cell(cx + i, cz + j)
        if (!c) continue
        for (const { e, i: s } of c.roads) {
          if (filter && !filter(e)) continue
          const p = e.pts,
            ax = p[2 * s], az = p[2 * s + 1],
            dx = p[2 * s + 2] - ax, dz = p[2 * s + 3] - az,
            l2 = dx * dx + dz * dz,
            t = l2 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0,
            px = ax + dx * t, pz = az + dz * t,
            d = hypot(x - px, z - pz)
          if (d < bd) {
            const lift = e.lift ? e.lift[s] + (e.lift[s + 1] - e.lift[s]) * t : 0, py = this.roadY(e, s, t, px, pz)
            if (y !== undefined && abs(py - y) > 4) continue
            bd = d
            best = { e, seg: s, t, x: px, z: pz, y: py, lift, d, s: e.cum[s] + sqrt(l2) * t, h: atan2(dx, -dz) }
          }
        }
      }
    return best
  }
  // 0 when on the carriageway, otherwise metres beyond its edge (Infinity when no road is near).
  offRoad(x, z, y) {
    const cx = floor(x / CELL), cz = floor(z / CELL)
    let best = Infinity
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.cell(cx + i, cz + j)
        if (!c) continue
        for (const { e, i: s } of c.roads) {
          const p = e.pts, ax = p[2 * s], az = p[2 * s + 1], dx = p[2 * s + 2] - ax, dz = p[2 * s + 3] - az,
            l2 = dx * dx + dz * dz, t = l2 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0,
            d = hypot(x - ax - dx * t, z - az - dz * t) - e.width / 2 - 1
          if (d < best) {
            // A deck overhead, or a street far below, is not the surface being driven on.
            if (y !== undefined && e.lift && abs(this.roadY(e, s, t, x, z) - y) > 3) continue
            if (y !== undefined && !e.lift && y - this.terrain.height(x, z) > 3) continue
            best = d
          }
        }
      }
    return max(0, best)
  }
  inWater(x, z) {
    const c = this.cell(floor(x / CELL), floor(z / CELL))
    if (!c) return false
    for (const a of c.water) if (inside(a.pts, x, z) && !a.holes.some((h) => inside(h, x, z))) return true
    return false
  }
  inBuilding(x, z, fallen = false) {
    const c = this.cell(floor(x / CELL), floor(z / CELL))
    if (!c) return null
    let last = null
    for (const w of c.walls) {
      const b = w.building
      if (b === last || b.down !== fallen) continue
      last = b
      if (inside(b.pts, x, z) && !b.holes.some((h) => inside(h, x, z))) return b
    }
    for (const b of c.big) {
      if (b.down !== fallen) continue
      if (inside(b.pts, x, z) && !b.holes.some((h) => inside(h, x, z))) return b
    }
    return null
  }
  // ---- generated scenery that a car can hit ---------------------------------------------------
  // None of this is map data. Garden walls line residential streets where houses stand back from
  // them, and a mapped road tunnel gets side walls and a roof. Each piece is a thin building, so
  // it is drawn, blocks a car and (garden walls only) falls like any other small structure.
  enclose(tile, touch = this.toucher(tile)) {
    if (tile.enclosed) return
    tile.enclosed = true
    const terrain = this.terrain
    const add = (pts, h, base, made, look) => {
      const n = pts.length / 2
      let mx = 0, mz = 0, low = Infinity
      for (let i = 0; i < n; i++) { mx += pts[2 * i]; mz += pts[2 * i + 1]; low = min(low, terrain.height(pts[2 * i], pts[2 * i + 1])) }
      mx /= n; mz /= n
      const g = terrain.height(mx, mz), key = tile.id + ':' + made[0] + Math.round(mx * 2) + '_' + Math.round(mz * 2)
      const b = { tile, key, h, base, src: -1, kind: 0, name: '', pts, holes: [], g, low: min(low, g), down: this.down.has(key), harm: 0, made, look }
      tile.buildings.push(b)
      if (base > 2.5) {
        // A roof over a road tunnel: nothing stands in the carriageway, but it hides a car from
        // anything looking down at it. Filed on its own, so nothing that collides sees it.
        if (made === 'tunnel') {
          const r = { tile, pts, h, base, top: g + h, building: b }
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n
            touch(pts[2 * i], pts[2 * i + 1], pts[2 * j], pts[2 * j + 1], 'roofs', r)
          }
        }
        return
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, w = { x0: pts[2 * i], z0: pts[2 * i + 1], x1: pts[2 * j], z1: pts[2 * j + 1], tile, building: b }
        touch(w.x0, w.z0, w.x1, w.z1, 'walls', w)
      }
    }
    // The band between offsets a and b (metres to the side s of the way) from d0 to d1 along it.
    const strip = (e, d0, d1, s, a, b) => {
      const p = e.pts, n = p.length / 2, at = []
      const unit = (k) => { const l = e.cum[k + 1] - e.cum[k] || 1; return [(p[2 * k + 2] - p[2 * k]) / l, (p[2 * k + 3] - p[2 * k + 1]) / l] }
      const put = (k, d) => {
        const t = (d - e.cum[k]) / (e.cum[k + 1] - e.cum[k] || 1), [dx, dz] = unit(k)
        at.push(p[2 * k] + (p[2 * k + 2] - p[2 * k]) * t, p[2 * k + 1] + (p[2 * k + 3] - p[2 * k + 1]) * t, -dz * s, dx * s)
      }
      let i = 0
      while (i < n - 2 && e.cum[i + 1] <= d0) i++
      put(i, d0)
      while (i < n - 2 && e.cum[i + 1] < d1) {
        const [ax, az] = unit(i), [bx, bz] = unit(++i)
        let nx = -(az + bz) * s, nz = (ax + bx) * s
        const l = hypot(nx, nz) || 1, mitre = min(1.6, 2 / l)
        at.push(p[2 * i], p[2 * i + 1], (nx / l) * mitre, (nz / l) * mitre)
      }
      put(i, d1)
      const m = at.length / 4, out = new Float32Array(m * 4)
      for (let k = 0; k < m; k++) {
        const q = 2 * m - 1 - k
        out[2 * k] = at[4 * k] + at[4 * k + 2] * a; out[2 * k + 1] = at[4 * k + 1] + at[4 * k + 3] * a
        out[2 * q] = at[4 * k] + at[4 * k + 2] * b; out[2 * q + 1] = at[4 * k + 1] + at[4 * k + 3] * b
      }
      return out
    }
    // Whether another street at ground level passes within pad metres of its edge.
    const street = (x, z, own, pad) => {
      // Streets are at most some 25 m wide, so cells within 14 m are enough.
      for (let cx = floor((x - 14) / CELL); cx <= floor((x + 14) / CELL); cx++)
        for (let cz = floor((z - 14) / CELL); cz <= floor((z + 14) / CELL); cz++) {
          const c = this.cell(cx, cz)
          if (!c) continue
          for (const { e, i: k } of c.roads) {
            if (e === own || (e.lift && min(e.lift[k], e.lift[k + 1]) > 3)) continue
            const q = e.pts, ax = q[2 * k], az = q[2 * k + 1], dx = q[2 * k + 2] - ax, dz = q[2 * k + 3] - az, l2 = dx * dx + dz * dz
            const t = l2 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0
            if (hypot(x - ax - dx * t, z - az - dz * t) < e.width / 2 + pad) return true
          }
        }
      return false
    }
    const built = (x, z) => this.cell(floor(x / CELL), floor(z / CELL))?.walls.some((w) => !w.building.made)
    const real = (x, z) => { const b = this.inBuilding(x, z); return b && !b.made }
    // Walls OpenStreetMap maps (boundary, retaining and noise walls, precast fences), first, so a
    // generated garden wall never stands on top of one.
    for (const p of this.mapped?.pieces(tile, this) ?? []) add(p.pts, p.h, 0, 'mapped', p.look)
    const edges = tile.edges.length
    for (let k = 0; k < edges; k++) {
      const e = tile.edges[k]
      if (e.flags & F.tunnel) {
        if (e.lift || e.kind === 10 || e.kind === 12) continue
        const half = e.width / 2
        for (let d = 0; d < e.len - 0.5; d += 8) {
          const d1 = min(e.len, d + 8)
          add(strip(e, d, d1, 1, -(half + 1.3), half + 1.3), 4.5, 4.3, 'tunnel', 0)
          for (const s of [1, -1]) {
            const side = strip(e, d, d1, s, half + 0.8, half + 1.3), n = side.length / 2
            // Left open where another street meets the tunnel.
            let open = false
            for (let i = 0; i < n && !open; i++) open = street(side[2 * i], side[2 * i + 1], e, 0.4)
            if (!open) add(side, 4.5, 0, 'tunnel', 0)
          }
        }
        continue
      }
      if (e.kind < 4 || e.kind > 7 || e.lift || e.flags & (F.link | F.bridge | F.unpaved | F.roundabout) || e.len < 34) continue
      const off = e.width / 2 + 3
      for (let d = 9 + (e.len % 5); d + 6 < e.len - 9; d += 18.5) {
        const d1 = min(d + 14, e.len - 9)
        for (const s of [1, -1]) {
          const line = strip(e, d, d1, s, off, off + 0.22), n = line.length / 4
          // Sample the street side of the wall and the plot behind it.
          let ok = true, behind = false
          for (let i = 0; i < n && ok; i++) {
            const x = line[2 * i], z = line[2 * i + 1], q = 4 * n - 2 - 2 * i, ox = (line[q] - x) / 0.22, oz = (line[q + 1] - z) / 0.22
            if (street(x, z, e, 1.4) || real(x, z) || real(x + ox * 3, z + oz * 3) || this.inWater?.(x, z)) ok = false
            behind ||= built(x + ox * 9, z + oz * 9) || built(x + ox * 22, z + oz * 22)
          }
          if (!ok || !behind) continue
          if (this.blocked(line[0], line[1], line[2 * n - 2], line[2 * n - 1], 2.2, false)) continue
          if (this.mapped?.covers(line[0], line[1], line[2 * n - 2], line[2 * n - 1])) continue
          // One plot keeps one kind of wall: plaster, face brick or precast panels.
          const u = hashAt(floor(line[0] / 24), floor(line[1] / 24))
          add(line, 1.45 + 0.75 * ((u * 7.3) % 1), 0, 'wall', u < 0.4 ? 0 : u < 0.72 ? 1 : 2)
          // The gap after a wall is a driveway. Some have a car standing in them, nose in or out.
          const a = 2 * n - 4, b = 2 * n - 2, q = 2 * n, fx = line[b] - line[a], fz = line[b + 1] - line[a + 1], fl = hypot(fx, fz) || 1
          const ox = (line[q] - line[b]) / 0.22, oz = (line[q + 1] - line[b + 1]) / 0.22
          const px = line[b] + (fx / fl) * 2.25 + ox * 3.4, pz = line[b + 1] + (fz / fl) * 2.25 + oz * 3.4, v = hashAt(px, pz)
          if (v < 0.42 && d1 + 4.5 < e.len - 9 && !real(px, pz) && !real(px + ox * 2.4, pz + oz * 2.4) && !street(px, pz, e, 2.5))
            tile.drives.push({ x: px, z: pz, h: atan2(ox, -oz) + (v < 0.2 ? PI : 0) })
        }
      }
    }
  }
  // Whether a public street at ground level passes through the outline.
  spansStreet(pts) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    const n = pts.length / 2
    for (let i = 0; i < n; i++) {
      x0 = min(x0, pts[2 * i]); x1 = max(x1, pts[2 * i]); z0 = min(z0, pts[2 * i + 1]); z1 = max(z1, pts[2 * i + 1])
    }
    for (let cx = floor(x0 / CELL); cx <= floor(x1 / CELL); cx++)
      for (let cz = floor(z0 / CELL); cz <= floor(z1 / CELL); cz++) {
        const c = this.cell(cx, cz)
        if (!c) continue
        for (const { e, i: s } of c.roads) {
          if ((e.kind > 7 && e.kind !== 11) || (e.lift && min(e.lift[s], e.lift[s + 1]) > 3)) continue
          const ax = e.pts[2 * s], az = e.pts[2 * s + 1], bx = e.pts[2 * s + 2], bz = e.pts[2 * s + 3]
          if (max(ax, bx) < x0 || min(ax, bx) > x1 || max(az, bz) < z0 || min(az, bz) > z1) continue
          if (inside(pts, ax, az) || inside(pts, bx, bz)) return true
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n, px = pts[2 * i], pz = pts[2 * i + 1], qx = pts[2 * j], qz = pts[2 * j + 1]
            const d = (bx - ax) * (qz - pz) - (bz - az) * (qx - px)
            if (!d) continue
            const t = ((px - ax) * (qz - pz) - (pz - az) * (qx - px)) / d, u = ((px - ax) * (bz - az) - (pz - az) * (bx - ax)) / d
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true
          }
        }
      }
    return false
  }
  // What a wheel at (x, z) stands on when the car is at height y: the ground, or the highest
  // bridge deck or roof it could have rolled onto. Decks well above the car are overhead.
  surface(x, z, y = Infinity, out = {}) {
    const g = this.terrain.height(x, z)
    out.y = out.ground = g
    out.e = null
    out.lift = 0
    out.margin = Infinity
    out.roof = null
    out.cover = null // the lowest roof over the point, or null: cover, not a surface to stand on
    const cx = floor(x / CELL), cz = floor(z / CELL)
    // Along a deck its own surface counts. The rounded cap at a joint only fills the wedge that
    // neither neighbouring stretch covers, so it is used when nothing else is found.
    let cap = null
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.cell(cx + i, cz + j)
        if (!c || !c.decks.length) continue
        for (const { e, i: s } of c.decks) {
          const p = e.pts, ax = p[2 * s], az = p[2 * s + 1], dx = p[2 * s + 2] - ax, dz = p[2 * s + 3] - az,
            l2 = dx * dx + dz * dz, raw = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0, t = clamp(raw, 0, 1),
            px = ax + dx * t, pz = az + dz * t, margin = e.width / 2 + 0.4 - hypot(x - px, z - pz)
          if (margin < 0) continue
          const lift = e.lift[s] + (e.lift[s + 1] - e.lift[s]) * t, top = this.roadY(e, s, t, x, z)
          if (lift <= 0 || top > y + 0.7) continue
          if (raw !== t) {
            if (!cap || top > cap.y) cap = { y: top, e, lift, margin, px, pz }
            continue
          }
          if (!out.e || top > out.y + 0.6) { out.y = max(top, g); out.e = e; out.lift = lift; out.margin = margin; out.px = px; out.pz = pz }
          else if (top > out.y - 0.6) {
            // Decks that meet at this level act as one surface: keep the roomier one.
            if (top > out.y) { out.y = top; out.lift = lift }
            if (margin > out.margin) { out.e = e; out.margin = margin; out.px = px; out.pz = pz }
          }
        }
      }
    if (cap && !out.e) { out.y = max(cap.y, g); out.e = cap.e; out.lift = cap.lift; out.margin = cap.margin; out.px = cap.px; out.pz = cap.pz }
    else if (cap && out.e && cap.margin > out.margin && abs(cap.y - out.y) < 0.6) out.margin = cap.margin
    if (y - g > 2 && y < Infinity) {
      const b = this.inBuilding(x, z)
      if (b && b.base < 2.5) {
        const top = b.g + b.h
        if (top <= y + 0.7 && top > out.y) { out.y = top; out.e = null; out.lift = 0; out.margin = Infinity; out.roof = b }
      }
    }
    // A roof over a road tunnel. The wheel still stands on the street under it; what the roof
    // gives is cover, for the air unit looking down (see Pursuit.update).
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.cell(cx + i, cz + j)
        if (!c || !c.roofs.length) continue
        for (const r of c.roofs)
          if (inside(r.pts, x, z) && (out.cover === null || r.top < out.cover)) out.cover = r.top
      }
    return out
  }
  // Mark a building as collapsed. Its walls stop blocking and its footprint becomes rubble.
  fell(building) {
    building.down = true
    this.down.add(building.key)
  }
  // Push a circle out of building walls. Returns the strongest closing speed met.
  collide(body, r, restitution = 0.15) {
    const cx = floor(body.x / CELL), cz = floor(body.z / CELL)
    let hit = 0
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = this.cell(cx + i, cz + j)
        if (!c) continue
        for (const w of c.walls) {
          const b = w.building
          if (b.down || (body.y !== undefined && body.y > b.g + b.h - 0.4)) continue
          const dx = w.x1 - w.x0, dz = w.z1 - w.z0, l2 = dx * dx + dz * dz
          const t = l2 ? clamp(((body.x - w.x0) * dx + (body.z - w.z0) * dz) / l2, 0, 1) : 0
          let nx = body.x - (w.x0 + dx * t), nz = body.z - (w.z0 + dz * t)
          const d = hypot(nx, nz)
          if (d >= r) continue
          if (d < 1e-4) { nx = -dz; nz = dx }
          const l = hypot(nx, nz) || 1
          nx /= l; nz /= l
          body.x += nx * (r - d)
          body.z += nz * (r - d)
          const vn = body.vx * nx + body.vz * nz
          if (vn < 0) {
            body.vx -= (1 + restitution) * vn * nx
            body.vz -= (1 + restitution) * vn * nz
            // Scrub along the wall.
            const tx = -nz, tz = nx, vt = body.vx * tx + body.vz * tz, loss = min(abs(vt), -vn * 0.35)
            body.vx -= sign(vt) * loss * tx
            body.vz -= sign(vt) * loss * tz
            if (-vn > hit) { hit = -vn; body.nx = nx; body.nz = nz; body.wall = w }
          }
        }
      }
    return hit
  }
  // True when a wall a car could hide behind (taller than `low`, about 1.6 m), or (cover) a bush of about
  // head height, crosses the sight line. The camera and the scenery generator pass (2.2, false): only
  // buildings, never a garden wall or a bush.
  blocked(x0, z0, x1, z1, low = 1.6, cover = true) {
    const d = hypot(x1 - x0, z1 - z0), steps = max(1, Math.ceil(d / (CELL * 0.7)))
    let last = -1
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps, z = z0 + ((z1 - z0) * s) / steps
      const k = cellKey(floor(x / CELL), floor(z / CELL))
      if (k === last) continue
      last = k
      const c = this.grid.get(k)
      if (!c) continue
      for (const w of c.walls) if (w.building.h > low && !w.building.down && crosses(x0, z0, x1, z1, w.x0, w.z0, w.x1, w.z1)) return true
      if (cover) for (const b of c.cover) if (!b.crown && b.h >= 1.3 && through(x0, z0, x1, z1, b.x, b.z, b.r * 0.85)) return true
    }
    return false
  }
  // Shortest street route between two nodes (A*). Returns a list of { e, dir } or null.
  route(from, to, limit = 6000) {
    if (!from || !to) return null
    // A binary heap on the estimated cost: the old linear scan for the minimum made this
    // O(n^2) (tens of millions of steps on a suburb-wide graph), which froze the game on every
    // sat-nav replan. Entries carry their g, so a superseded one is skipped when popped.
    const open = [], g = new Map([[from, 0]]), came = new Map()
    const push = (f, node, gv) => {
      open.push([f, node, gv])
      let i = open.length - 1
      while (i > 0) { const p = (i - 1) >> 1; if (open[p][0] <= open[i][0]) break; [open[p], open[i]] = [open[i], open[p]]; i = p }
    }
    const pop = () => {
      const top = open[0], last = open.pop()
      if (open.length) {
        open[0] = last
        let i = 0
        for (;;) {
          const l = 2 * i + 1, r = l + 1
          let m = i
          if (l < open.length && open[l][0] < open[m][0]) m = l
          if (r < open.length && open[r][0] < open[m][0]) m = r
          if (m === i) break
          [open[m], open[i]] = [open[i], open[m]]
          i = m
        }
      }
      return top
    }
    const hSpeed = max(34, this.maxSpeed)
    push(hypot(from.x - to.x, from.z - to.z) / hSpeed, from, 0)
    let count = 0
    while (open.length && count++ < limit) {
      const [, node, gv] = pop()
      if (gv !== g.get(node)) continue
      if (node === to) {
        const path = []
        for (let n = to; came.has(n); n = came.get(n).from) path.unshift(came.get(n))
        return path
      }
      for (const e of node.edges) {
        const forward = e.a === node.key
        if (!forward && e.flags & F.oneway) continue
        const next = this.nodes.get(forward ? e.b : e.a)
        if (!next) continue
        const cost = gv + e.len / max(4, e.speed)
        if (cost < (g.get(next) ?? Infinity)) {
          g.set(next, cost)
          came.set(next, { from: node, e, dir: forward ? 1 : -1 })
          push(cost + hypot(next.x - to.x, next.z - to.z) / hSpeed, next, cost)
        }
      }
    }
    return null
  }
  nearestNode(x, z, reach = 80) {
    const r = this.nearestRoad(x, z, reach, (e) => e.kind !== 12)
    if (!r) return null
    const a = this.nodes.get(r.e.a), b = this.nodes.get(r.e.b)
    return !b || (a && hypot(a.x - x, a.z - z) < hypot(b.x - x, b.z - z)) ? a : b
  }
}
export function inside(p, x, z) {
  let c = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c
  return c
}
// Whether the segment from (x0, z0) to (x1, z1) passes within r of (cx, cz).
function through(x0, z0, x1, z1, cx, cz, r) {
  const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz
  const t = l2 ? clamp(((cx - x0) * dx + (cz - z0) * dz) / l2, 0, 1) : 0
  return (x0 + dx * t - cx) ** 2 + (z0 + dz * t - cz) ** 2 < r * r
}
function crosses(ax, az, bx, bz, cx, cz, dx, dz) {
  const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx)
  if (!d) return false
  const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d,
    u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d
  return t > 0 && t < 1 && u > 0 && u < 1
}
// Position and heading at distance s along an edge.
export function along(e, s, out = {}) {
  const c = e.cum
  let i = out.e === e ? out.i : 0
  if (i > c.length - 2) i = c.length - 2
  while (i > 0 && c[i] > s) i--
  while (i < c.length - 2 && c[i + 1] < s) i++
  const p = e.pts, l = c[i + 1] - c[i] || 1, t = clamp((s - c[i]) / l, 0, 1),
    dx = p[2 * i + 2] - p[2 * i], dz = p[2 * i + 3] - p[2 * i + 1]
  out.e = e; out.i = i; out.t = t
  out.lift = e.lift ? e.lift[i] + (e.lift[i + 1] - e.lift[i]) * t : 0
  out.x = p[2 * i] + dx * t
  out.z = p[2 * i + 1] + dz * t
  out.h = atan2(dx, -dz)
  return out
}

// ---- the driven car: see handling.js ------------------------------------------------------------
import { makeCar, street, drive, recover } from './handling.js'
import { collide, overlap, dent, apply as hit, BUILT } from './impacts.js'
import { scrape } from './closecalls.js'
import { height as lookHeight } from './looks.js'
import { driver as newDriver, lane as laneFor, move as laneMove, crash as mishap, wander } from './drivers.js'
export { makeCar, street, drive, recover }

// ---- traffic ----------------------------------------------------------------------------------
// Vehicles keep left, as on South African roads. Kinds: 0 sedan, 1 hatch, 2 bakkie, 3 minibus taxi, 4 truck, 5 patrol.
// Busways (kind 11, Rea Vaya-style BRT lanes) are for buses. Ordinary traffic never starts on one, and only now
// and then does somebody turn into one (next(), ROGUE): a chancer or an impaired driver, or a minibus taxi,
// which then carries on along it. The player may too, at their own risk.
const WEIGHT = [3.2, 2.6, 2.6, 2.1, 1.6, 0.9, 0.7, 0.3, 0.12, 0.03, 0, 0, 0]
export const BUSWAY = 11
// Traffic kinds from here up are buses (6 a city bus, 7 a BRT bus), allowed in bus lanes and on busways.
export const BUS_KINDS = 6
// The chance, at a junction with a busway, that a car of each sort takes it: chancer, impaired, taxi.
// The same share of them are bold enough to sit in a painted bus lane (Traffic.bold, transit.js e.bus).
export const ROGUE = { chancer: 0.25, impaired: 0.25, taxi: 0.15 }
// Lanes each way, and a lane's centre: metres to the LEFT of the direction of travel (the kerb side; South
// Africa keeps left). Two-way roads: lane 0 beside the centre line, lanes − 1 at the kerb. transit.js
// paints the bus lanes with these, so the paint and the traffic agree.
export function laneCount(e) {
  return e.flags & F.oneway ? max(1, e.lanes) : max(1, e.lanes >> 1)
}
export function laneOffset(e, lane) {
  const n = laneCount(e), w = min(3.4, e.width / (e.flags & F.oneway ? n : 2 * n))
  return e.flags & F.oneway ? (lane - (n - 1) / 2) * w : (lane + 0.5) * w
}
export function laneWidth(e) {
  const n = laneCount(e)
  return min(3.4, e.width / (e.flags & F.oneway ? n : 2 * n))
}
// Whether lane `lane` of e, travelled in direction dir (1 a→b, −1 b→a), is a bus lane at s metres from a.
export function busLane(e, dir, lane, s) {
  if (e.busOnly) return true
  const r = e.bus?.[dir > 0 ? 0 : 1]
  return !!r && !!((r.mask >> lane) & 1) && s > r.s0 - 8 && s < r.s1 + 8
}
const PACE = [1, 1.02, 0.96, 1.08, 0.82, 0.9]
export const trafficLength = [4.5, 4.0, 5.2, 5.1, 8.5, 4.4]
// What each kind of traffic is in a crash: half its width, and its mass and toughness (impacts.js BUILT).
const BODY = [
  { hw: 0.88, ...BUILT.traffic }, { hw: 0.85, ...BUILT.traffic }, { hw: 0.95, ...BUILT.bakkie },
  { hw: 0.98, ...BUILT.taxi }, { hw: 1.25, ...BUILT.lorry }, { hw: 0.9, ...BUILT.unit },
]
export class Traffic {
  constructor(city, capacity = 3000, seed = 7) {
    this.city = city
    this.cap = capacity
    this.n = 0
    this.random = rng(seed)
    const f = () => new Float32Array(capacity)
    Object.assign(this, { x: f(), y: f(), z: f(), h: f(), v: f(), s: f(), off: f(), vx: f(), vz: f(), spin: f(), timer: f(), pace: f() })
    // Minibus taxis (kind 3) drive by their own rules. dare: how far this driver pushes them (0..1).
    // halt: where along its street it will stop for a passenger (-1: nowhere), hold: seconds left at
    // the kerb, due: seconds to the next pick-up, stuck: seconds held up by the player's car.
    Object.assign(this, { dare: f(), halt: f(), hold: f(), due: f(), stuck: f() })
    // Seconds left on the verge where a convoy shoved it (plough), and which side of its own way that is.
    this.verge = f()
    // Crashes (impacts.js): damage 0..1 per car, its dents for the drawing, and whether it is wrecked
    // (stopped for good with its hazards on, until it is out of sight).
    this.harm = f()
    this.dents = new Array(capacity).fill(null)
    this.wrecked = new Uint8Array(capacity)
    this.wrecks = 0
    this.vergeSide = new Int8Array(capacity)
    this.honks = [] // { x, z, kind: 'rank' | 'angry' } for the host to sound, emptied by it
    this.kind = new Uint8Array(capacity)
    this.tint = new Uint8Array(capacity)
    this.dir = new Int8Array(capacity)
    this.lane = new Uint8Array(capacity)
    this.state = new Uint8Array(capacity) // 0 driving, 1 knocked loose, 2 parked after a crash
    // Who drives each car (drivers.js; taxis keep their own rules): their lane, their pace, whether they
    // indicate. sig: the indicator, −1 left, 1 right, 0 off. plan: a lane change under way. ahead: the
    // street chosen at the next junction, picked early so the indicator can go on. crashed: seconds a car
    // that crashed on its own stands in its lane with its hazards on. drink, dawdle: rhythm.js shares.
    this.drv = new Array(capacity).fill(null)
    this.bold = new Uint8Array(capacity) // sits in a bus lane: a few chancers, impaired drivers and taxis
    this.sig = new Int8Array(capacity)
    this.plan = new Array(capacity).fill(null)
    this.ahead = new Array(capacity).fill(null)
    this.crashed = new Float32Array(capacity)
    this.crashes = 0
    this.drink = 0.003
    this.dawdle = 0.07
    this.night = 0
    this.wet = 0
    // A fresh identity each time a slot is placed, so a recycled slot is never mistaken for
    // the vehicle it replaced (the stop-order queue keys on it).
    this.ids = new Float64Array(capacity)
    this.serial = 0
    this.edge = new Array(capacity).fill(null)
    this.cursor = new Array(capacity).fill(null)
    this.time = 0
    this.signalMode = 0
    this.order = new StopOrder()
    this.target = capacity
    this.pool = []
    this.poolVersion = -1
    this.stops = [] // { x, z, radius } closures such as roadblocks
    // { x, z, h, reach }: a blue-light convoy's lead car (bluelights.js clearAhead). Traffic in front of it, going
    // the same way, pulls over to the left kerb and slows down until it has gone by.
    this.yieldTo = null
    // The convoy that drives cars off the road: { plough: { x, z, h, width, reach } | null, shove(x, z) ->
    // { x, z } | null } (bluelights.js). A car in the box ahead of the lead car is pushed onto the verge in
    // about a second, waits there a few seconds and pulls back on. ploughed counts them.
    this.plough = null
    this.ploughed = 0
  }
  edgesPool() {
    if (this.poolVersion === this.city.version) return this.pool
    this.poolVersion = this.city.version
    let total = 0
    this.pool = []
    for (const e of this.city.edges) {
      const w = e.len * WEIGHT[e.kind] * (e.flags & F.unpaved ? 0.2 : 1)
      if (w <= 0 || e.len < 12) continue
      total += w
      this.pool.push([total, e])
    }
    this.total = total
    return this.pool
  }
  pick() {
    const pool = this.edgesPool()
    if (!pool.length) return null
    const r = this.random() * this.total
    let lo = 0, hi = pool.length - 1
    while (lo < hi) {
      const m = (lo + hi) >> 1
      if (pool[m][0] < r) lo = m + 1
      else hi = m
    }
    return pool[lo][1]
  }
  lanes(e) {
    return laneCount(e)
  }
  offset(e, lane) {
    return laneOffset(e, lane)
  }
  // A car that may not use a bus lane moves to the nearest lane that is not one, where there is such a lane.
  // Buses and the bold few (bold) stay where they are.
  keepOut(i) {
    const e = this.edge[i], d = this.dir[i]
    if (!e || (!e.bus && !e.busOnly) || this.kind[i] >= BUS_KINDS) return
    const n = this.lanes(e), s = this.s[i]
    if (this.bold[i]) {
      // A chancer jumps the queue: on a street with a bus lane their way, into it (the nearest one).
      const r = e.bus?.[d > 0 ? 0 : 1]
      if (!r || (r.mask >> this.lane[i]) & 1) return
      let best = -1
      for (let l = 0; l < n; l++) if ((r.mask >> l) & 1 && (best < 0 || Math.abs(l - this.lane[i]) < Math.abs(best - this.lane[i]))) best = l
      if (best >= 0) this.lane[i] = best
      return
    }
    if (!busLane(e, d, this.lane[i], s)) return
    for (let k = 1; k < n; k++)
      for (const l of [this.lane[i] - k, this.lane[i] + k])
        // Change the lane, not the offset: update() slews off towards the new lane, so the car
        // moves over instead of jumping sideways in one frame.
        if (l >= 0 && l < n && !busLane(e, d, l, s)) { this.lane[i] = l; return }
  }
  place(i, e, dir, s, px, pz, keep = 0) {
    const prevLane = this.lane[i], prevOff = this.off[i], prevH = this.h[i]
    this.leave(i)
    this.edge[i] = e
    this.dir[i] = dir
    this.s[i] = s
    // Drivers settle in the lane they like (dawdlers and speedsters beside the centre line); a car turning
    // in from another street keeps the lane and the offset it turned in with (clamped to this street),
    // and update() slews it the rest of the way, instead of jumping sideways at the corner.
    const n = this.lanes(e), dv = this.drv[i]
    this.lane[i] = !keep && dv && n > 1 ? laneFor(dv, n, this.random) : keep && n > 1 && this.sig[i] ? (this.sig[i] > 0 ? 0 : n - 1) : keep ? clamp(prevLane, 0, n - 1) : floor(this.random() * n)
    if (keep) {
      // Carried over below, once the cursor exists: the offset projected into this street's frame.
      const lo = this.offset(e, 0), hi = this.offset(e, n - 1)
      this.off[i] = clamp(prevOff, min(lo, hi), max(lo, hi))
    } else this.off[i] = this.offset(e, this.lane[i])
    this.halt[i] = -1
    this.hold[i] = 0
    this.verge[i] = 0
    this.plan[i] = null
    this.ahead[i] = null
    this.sig[i] = 0
    if (!keep) {
      // A new car: whole. A car driving on into the next street keeps its dents.
      this.harm[i] = 0
      this.dents[i] = null
      this.wrecked[i] = 0
      this.crashed[i] = 0
    }
    this.state[i] = 0
    this.spin[i] = 0
    this.ids[i] = ++this.serial
    e.cars.push(i)
    this.cursor[i] ??= {}
    if (keep) this.keepOut(i) // a new car's kind is not known yet: spawn() calls it
    if (keep && Number.isFinite(prevH) && prevOff) {
      // Continuity at the corner: the car's offset vector turns with the street, so what carries
      // over is its component along the new street's right-hand side (nothing on a right angle,
      // the same on a straight on). update() then slews it to the lane's own offset.
      const p0 = along(e, s, this.cursor[i]), hNew = dir > 0 ? p0.h : p0.h + PI
      this.off[i] = clamp(prevOff * cos(prevH - hNew), -e.width / 2 + 0.6, e.width / 2 - 0.6)
    }
    this.pose(i)
    // The heading turns at a car's rate, not in one step: at a junction the new street's tangent
    // can be a right angle from the old one's.
    if (keep && Number.isFinite(prevH)) { const mt = 2.4 * (this._dt || 1 / 60); this.h[i] = prevH + clamp(wrap(this.h[i] - prevH), -mt, mt) }
    // A fresh car only takes a slot well away from the player, where appearing is not seen.
    return keep ? true : px === undefined || hypot(this.x[i] - px, this.z[i] - pz) > 200
  }
  leave(i) {
    const e = this.edge[i]
    if (!e) return
    const j = e.cars.indexOf(i)
    if (j >= 0) e.cars.splice(j, 1)
    this.edge[i] = null
  }
  pose(i) {
    const e = this.edge[i], p = along(e, this.s[i], this.cursor[i]), d = this.dir[i]
    const h = d > 0 ? p.h : p.h + PI
    // Left of the direction of travel.
    this.h[i] = h
    this.x[i] = p.x - cos(h) * this.off[i]
    this.z[i] = p.z - sin(h) * this.off[i]
    this.y[i] = this.city.roadY(e, p.i, p.t, this.x[i], this.z[i])
    // Over a speed hump on a ground-level street (barriers.js).
    if (!e.lift && this.city.mapped?.rise) this.y[i] += this.city.mapped.rise(this.x[i], this.z[i], h)
  }
  spawn(i, px, pz, ph) {
    for (let tries = 0; tries < 6; tries++) {
      const e = this.pick()
      if (!e) return false
      const dir = e.flags & F.oneway || this.random() < 0.5 ? 1 : -1
      if (this.place(i, e, dir, this.random() * e.len, px, pz)) {
        // Never materialise in plain sight: past 650 m a car appearing is lost in the distance,
        // and inside that, only accept a place the player cannot see — outside their forward
        // cone, or screened by a building. (place() already refuses anything within 200 m.)
        if (ph !== undefined && px !== undefined) {
          const dx = this.x[i] - px, dz = this.z[i] - pz, dist = hypot(dx, dz)
          if (dist <= 650 && dist > 1 && (dx * sin(ph) - dz * cos(ph)) / dist > 0.57 && !this.city.blocked(px, pz, this.x[i], this.z[i], 1.6, false)) { this.leave(i); continue }
        }
        // The kinds by the host's mix (rhythm.js: the hour, the day, the season) or the weekday split.
        const r = this.random(), w = e.kind <= 1 ? this.mix?.freeway : this.mix?.town
        let k = 4
        if (w) { for (let n = 0, acc = 0; n < 5; n++) if (r < (acc += w[n])) { k = n; break } }
        else k = e.kind <= 1 ? (r < 0.42 ? 0 : r < 0.6 ? 1 : r < 0.78 ? 2 : r < 0.86 ? 3 : 4) : r < 0.36 ? 0 : r < 0.58 ? 1 : r < 0.74 ? 2 : r < 0.94 ? 3 : 4
        this.kind[i] = this.random() < 0.012 ? 5 : k
        this.tint[i] = floor(this.random() * 12)
        // A driver for every car but a taxi; their pace is a share of the limit (a dawdler 40 in a 120).
        const dv = (this.drv[i] = this.kind[i] === 3 ? null : newDriver(this.random, { impaired: this.drink, slow: this.dawdle }))
        this.pace[i] = (dv ? dv.pace : 0.82 + this.random() * 0.26) * PACE[this.kind[i]]
        if (dv && this.lanes(e) > 1) { this.lane[i] = laneFor(dv, this.lanes(e), this.random); this.off[i] = this.offset(e, this.lane[i]); this.pose(i) }
        // A taxi runs 10 to 30 % over everyone else, the boldest the fastest.
        this.dare[i] = this.kind[i] === 3 ? this.random() : 0
        if (this.kind[i] === 3) this.pace[i] *= 1.1 + 0.2 * this.dare[i]
        // From a hash, not this.random(): the traffic's random stream stays as it was without bus lanes.
        this.bold[i] = ((Math.imul(this.serial, 2654435761) ^ Math.imul(i + 1, 40503)) >>> 0) / 4294967296 < (this.kind[i] === 3 ? ROGUE.taxi : ROGUE[dv?.type] ?? 0) ? 1 : 0
        this.keepOut(i)
        this.due[i] = 8 + this.random() * 40
        this.stuck[i] = 0
        this.v[i] = e.speed * this.pace[i] * 0.8
        return true
      }
    }
    this.leave(i)
    return false
  }
  // Keep the population up and recycle cars that drove out of the loaded streets.
  populate(px, pz, budget = 60, ph) {
    while (this.n < this.target && budget-- > 0) {
      if (!this.spawn(this.n, px, pz, ph)) break
      this.n++
    }
    while (this.n > this.target) this.leave(--this.n)
  }
  next(i, node) {
    const e = this.edge[i], h = this.h[i]
    let best = null, total = 0
    const options = []
    // Whether this car will take a busway at this junction: already on one, a bus, or a rule-breaker's whim,
    // rolled only where there is a busway to take (so the random stream of every other junction is as it was).
    const dv = this.drv[i], dare = e.kind === BUSWAY || e.busOnly || this.kind[i] >= BUS_KINDS ? 1 : this.kind[i] === 3 ? ROGUE.taxi : ROGUE[dv?.type] ?? 0
    const busway = dare >= 1 || (dare > 0 && node.edges.some((o) => o !== e && (o.kind === BUSWAY || o.busOnly)) && this.random() < dare)
    for (const o of node.edges) {
      if (o === e || o.dead) continue
      const forward = o.a === node.key
      if ((!forward && o.flags & F.oneway) || o.kind === 10 || o.kind === 12 || ((o.kind === BUSWAY || o.busOnly) && !busway)) continue
      if (o.a === o.b) continue
      const p = o.pts, n = p.length
      const oh = forward ? atan2(p[2] - p[0], -(p[3] - p[1])) : atan2(p[n - 4] - p[n - 2], -(p[n - 3] - p[n - 1]))
      const straight = cos(wrap(oh - h))
      if (straight < -0.75) continue
      // A busway that is allowed at all weighs like a main road: the driver has made up their mind.
      const w = (0.15 + max(0, straight) ** 3 * 3) * ((o.kind === BUSWAY || o.busOnly ? WEIGHT[2] : WEIGHT[o.kind]) + 0.2) * (o.name && o.name === e.name ? 2.5 : 1)
      total += w
      options.push([w, o, forward ? 1 : -1])
    }
    let r = this.random() * total
    for (const o of options) if ((r -= o[0]) <= 0) { best = o; break }
    return best ?? options[0] ?? null
  }
  green(node, h) {
    return ['go','green'].includes(signal(node, h, this.time, this.signalMode))
  }
  update(dt, player, env = {}) {
    this.time += dt
    const { city } = this, px = player?.x ?? 0, pz = player?.z ?? 0
    // Where the player is looking (their travel heading when moving): spawns are kept out of it.
    const ph = player && hypot(player.vx ?? 0, player.vz ?? 0) > 3 ? atan2(player.vx, -player.vz) : player?.h
    const slow = env.grip !== undefined ? 0.72 + 0.28 * env.grip : 1
    let respawn = 12
    // Cars far from the player move in longer, less frequent steps.
    const step = dt, turn = (this.turn = ((this.turn ?? 0) + 1) % 3)
    for (let i = 0; i < this.n; i++) {
      const e = this.edge[i]
      const far = abs(this.x[i] - px) > 420 || abs(this.z[i] - pz) > 420
      if (far && i % 3 !== turn && e && !e.dead) continue
      const dt = far ? step * 3 : step
      this._dt = dt
      if (this.state[i]) {
        // Knocked loose: slide, spin, hit walls, rest, then return to the flow elsewhere.
        const sp = hypot(this.vx[i], this.vz[i])
        if (sp > 0.05) {
          const drop = min(sp, 7 * dt) / sp
          this.vx[i] -= this.vx[i] * drop
          this.vz[i] -= this.vz[i] * drop
          const b = { x: this.x[i] + this.vx[i] * dt, z: this.z[i] + this.vz[i] * dt, y: this.y[i], vx: this.vx[i], vz: this.vz[i] }
          city.collide(b, 1, 0.25)
          this.x[i] = b.x; this.z[i] = b.z; this.vx[i] = b.vx; this.vz[i] = b.vz
          // Knocked off a deck, it drops to whatever is below.
          this.y[i] = max(city.surface(b.x, b.z, this.y[i], SUP).y, this.y[i] - 14 * dt)
          this.h[i] += this.spin[i] * dt
          this.spin[i] *= exp(-dt * 1.4)
        }
        this.v[i] = sp
        if ((this.timer[i] -= dt) < 0 && hypot(this.x[i] - px, this.z[i] - pz) > 90 && respawn-- > 0) this.spawn(i, px, pz, ph)
        continue
      }
      if (!e || e.dead) {
        if (respawn-- > 0) this.spawn(i, px, pz, ph)
        continue
      }
      const d = this.dir[i], s = this.s[i], v = this.v[i]
      const left = d > 0 ? e.len - s : s
      const dv = this.drv[i]
      // A dawdler crawls on the freeway and the main roads; in town everyone is held to about the limit.
      let want = e.speed * (dv?.type === 'dawdler' && e.kind > 3 ? 0.85 * PACE[this.kind[i]] : this.pace[i]) * slow
      const taxi = this.kind[i] === 3, dare = this.dare[i]
      // Crashed on its own: stopped in its lane, hazards on, until the tow (crashed counts down).
      if (this.crashed[i] > 0) {
        this.crashed[i] -= dt
        this.v[i] = 0
        this.sig[i] = 0
        if (this.crashed[i] <= 0) this.crashed[i] = 0
        else continue
      }
      // Speed humps and raised tables ahead (barriers.js, from OpenStreetMap): most drivers cross at
      // about 25 km/h and brake gently for them; a bold taxi takes them faster. Only near the player.
      if (!e.lift && e.kind >= 2 && city.mapped?.humps && abs(this.x[i] - px) < 250 && abs(this.z[i] - pz) < 250) {
        const fx = sin(this.h[i]), fz = -cos(this.h[i]), cross = taxi ? 7 + 4 * dare : 6.5 + 1.5 * this.pace[i]
        for (const u of city.mapped.humps(this.x[i], this.z[i], 32)) {
          const ax = u.x - this.x[i], az = u.z - this.z[i], ahead = ax * fx + az * fz
          if (ahead < -2 || abs(ax * fz - az * fx) > u.w / 2 + 1) continue
          want = min(want, sqrt(cross * cross + 2 * 2.8 * max(0, ahead - 2)))
        }
      }
      // Leader on the same street and lane.
      // gap: room to the next thing to stop for; follow: a taxi's room to the car ahead, which it
      // closes up on more than other drivers do.
      let gap = Infinity, follow = Infinity, lead = -1, lg = Infinity
      for (const j of e.cars) {
        if (j === i || this.dir[j] !== d || this.lane[j] !== this.lane[i] || this.state[j]) continue
        const g = (this.s[j] - s) * d
        if (g > 0 && g < lg) { lg = g - (trafficLength[this.kind[j]] + trafficLength[this.kind[i]]) / 2; lead = j }
      }
      if (taxi) follow = lg
      else gap = lg
      // A taxi stuck behind a slower car on a street with more lanes this way takes another one,
      // into a gap other drivers would not.
      if (taxi && lead >= 0 && lg < 22 && this.v[lead] < want - 2.5 && this.hold[i] <= 0 && this.halt[i] < 0 && this.lanes(e) > 1) {
        for (const lane of [this.lane[i] - 1, this.lane[i] + 1]) {
          if (lane < 0 || lane >= this.lanes(e)) continue
          let free = true
          for (const j of e.cars) {
            if (j === i || this.dir[j] !== d || this.lane[j] !== lane) continue
            const g = (this.s[j] - s) * d
            if (g > -7 - 0.4 * this.v[j] && g < 16) { free = false; break }
          }
          if (free) { this.lane[i] = lane; follow = Infinity; lead = -1; break }
        }
      }
      // Everyone else stuck behind a slower car moves over too, indicating first if they bother (drivers.js
      // move): a careful driver a lane at a time after three seconds' blinking, a chancer straight across.
      const lanesHere = this.lanes(e)
      if (dv && !this.plan[i] && lead >= 0 && lg < 25 && this.v[lead] < want - 3 && lanesHere > 1 && this.verge[i] <= 0) {
        for (const reach of dv.swing > 1 ? [1, 2] : [1]) {
          for (const to of [this.lane[i] - reach, this.lane[i] + reach]) {
            if (to < 0 || to >= lanesHere) continue
            let free = true
            for (const j of e.cars) {
              if (j === i || this.dir[j] !== d || this.state[j] || (this.lane[j] - this.lane[i]) * (this.lane[j] - to) > 0 && this.lane[j] !== to) continue
              if (this.lane[j] === this.lane[i]) continue
              const g = (this.s[j] - s) * d
              if (g > -9 - 0.5 * this.v[j] && g < 18) { free = false; break }
            }
            if (free) { this.plan[i] = { ...laneMove(dv, this.random, { from: this.lane[i], to }), k: 0 }; break }
          }
          if (this.plan[i]) break
        }
      }
      // Coming up to a junction: choose the next street now, and indicate for a turn (and move to the kerb
      // lane for a left, the lane by the centre line for a right, on a street with more than one lane).
      if (dv && !this.ahead[i] && left < 70 && left > 8) {
        const nd = city.nodes.get(d > 0 ? e.b : e.a), pick = nd ? this.next(i, nd) : null
        if (pick) {
          this.ahead[i] = pick
          const o = pick[1], q = o.pts, m = q.length, fwd = pick[2] > 0
          const oh = fwd ? atan2(q[2] - q[0], -(q[3] - q[1])) : atan2(q[m - 4] - q[m - 2], -(q[m - 3] - q[m - 1]))
          const bend = wrap(oh - this.h[i]), side = abs(bend) < 0.45 ? 0 : bend > 0 ? 1 : -1
          if (side && !this.plan[i]) {
            const to = lanesHere > 1 ? (side > 0 ? 0 : lanesHere - 1) : this.lane[i]
            const p = { ...laneMove(dv, this.random, { from: this.lane[i], to }), k: 0 }
            // A turn on a single lane, or from the right lane already: only the indicator.
            if (!p.steps.length && this.random() < dv.signal.chance) { p.signal = side; p.lead = 0 }
            if (p.steps.length || p.signal) this.plan[i] = p
          }
        }
      }
      const plan = this.plan[i]
      if (plan) {
        this.sig[i] = plan.signal
        if ((plan.lead -= dt) <= 0) {
          if (plan.k < plan.steps.length) {
            this.lane[i] = plan.steps[plan.k]
            if (abs(this.off[i] - this.offset(e, this.lane[i])) < 0.25) plan.k++
          } else if (!this.ahead[i] || left > 70) {
            // Done: the indicator goes off a moment after the move (or after the turn, on the next street).
            if ((plan.after = (plan.after ?? 0.6) - dt) <= 0) { this.plan[i] = null; this.sig[i] = 0 }
          }
        }
      } else if (this.sig[i]) this.sig[i] = 0
      // A driver may crash on their own (drivers.js crash): near the player only, where it shows.
      if (dv && v > 3 && abs(this.x[i] - px) < 450 && abs(this.z[i] - pz) < 450) {
        const c = mishap(dv, dt, { night: this.night, wet: this.wet, speed: v, busy: min(1, this.n / max(1, this.x.length)), random: this.random })
        if (c) {
          this.crashes++
          this.crashed[i] = c.hold
          this.v[i] = 0
          if (c.kind === 'rear-end' && lead >= 0 && lg < 12) { this.crashed[lead] = c.hold; this.v[lead] = 0; this.sig[lead] = 0 }
          this.dents[i] = { front: 0.35, rear: 0, left: 0, right: 0, at: { front: 0, rear: 0, left: 0, right: 0 } }
          this.harm[i] = 0.4
          this.lastCrash = { i, kind: c.kind, x: this.x[i], z: this.z[i] }
          if (c.kind === 'spin') {
            // Lost it: the car spins out of its lane and stands where it stops until the tow.
            const k = 0.6 * v
            this.knock(i, sin(this.h[i]) * k, -cos(this.h[i]) * k, (this.random() < 0.5 ? -1 : 1) * (1.5 + this.random()))
            this.timer[i] = c.hold
            continue
          }
          if (c.kind === 'kerb') this.off[i] = e.width / 2 - 0.6
          this.pose(i)
          continue
        }
      }
      let playerGap = Infinity
      // The player's car, crashed cars and closures ahead in this lane.
      const fx = sin(this.h[i]), fz = -cos(this.h[i])
      const ahead = (ox, oz, r) => {
        const dx = ox - this.x[i], dz = oz - this.z[i], f = dx * fx + dz * fz
        if (f > 0 && f < 14 + v * 2.2 && abs(dx * -fz + dz * fx) < r) gap = min(gap, f - 2.6 - r)
      }
      if (player && !(abs((player.y ?? this.y[i]) - this.y[i]) > 3)) { const g0 = gap; ahead(px, pz, 2); if (gap < g0) playerGap = gap }
      for (const st of this.stops) if ((st.y === undefined || abs(st.y - this.y[i]) <= 3) && abs(st.x - this.x[i]) < 120 && abs(st.z - this.z[i]) < 120) ahead(st.x, st.z, st.radius)
      const node = city.nodes.get(d > 0 ? e.b : e.a)
      if (node) {
        const ways = node.edges.length
        if (node.signal && ways > 2 && left < 110) {
          const arm = armFor(node,this.h[i])
          const code = signal(node,this.h[i],this.time,this.signalMode)
          const line = min((arm?.line ?? 8)+trafficLength[this.kind[i]]/2, e.len*.82)
          const space=left-line
          let stop = code==='red'||code==='hold'||(code==='amber' && space>v*.9)
          // A taxi does not stop for an amber, and a bold one goes through a red it is already close to.
          if (taxi && v > 3 && (code === 'amber' || (code === 'red' && dare > 0.45 && space < v * 1.6))) stop = false
          if(code==='dark'||code==='flash') stop=!this.order.mayEnter(node,this.ids[i],this.time,space,v)
          if(stop && space>=-.75){
            gap=min(gap,space+2.2)
            if(space < v*dt+.04) this.v[i]=0
          }
        }
        else if (ways > 2 && left < 60 && e.kind <= 7 && stopArms(node).length) {
          // A stop sign: come to rest at the line, then cross in order of arrival.
          const arm = armFor(node, this.h[i])
          if (arm && arm.e === e && stopArms(node).includes(arm)) {
            const space = left - min(stopLine(arm) + trafficLength[this.kind[i]] / 2, e.len * .82)
            // A mapped give-way sign (transit.js marks node.yields): slow to a walk, and stop only for a car
            // already crossing.
            if (node.yields?.has(e)) {
              if (space < 16) want = min(want, 4.5)
              if (space >= -.75 && space < 6 && this.order.busy(node, this.ids[i], this.time)) {
                gap = min(gap, space + 2.2)
                if (space < v * dt + .04) this.v[i] = 0
              }
            }
            // Most taxi drivers roll a stop sign at walking pace or better; the boldest barely slow.
            else if (taxi && dare > 0.25) { if (space < 14) want = min(want, 2.5 + 9 * dare) }
            else if (space >= -.75 && !this.order.mayEnter(node, this.ids[i], this.time, space, v)) {
              gap = min(gap, space + 2.2)
              if (space < v * dt + .04) this.v[i] = 0
            }
          } else if (left < 30) want = min(want, e.kind <= 3 ? 14 : 9)
        }
        else if (ways > 2 && left < 30) want = min(want, e.kind <= 3 ? 12 : 6.5)
        else if (ways === 2 && left < 16) want = min(want, 16)
      }
      // Roadworks along the left kerb (this.closed is set by whoever knows where they are): the kerb
      // lane moves over past the cones at a crawl, and waits for oncoming cars where that takes it
      // over the centre line.
      let aim = this.offset(e, this.lane[i])
      const strip = d > 0 && this.closed ? this.closed(e) : null
      if (strip && s < strip.to + 5 && strip.from - s < 34) {
        const clear = e.width / 2 - strip.width - 1.25
        if (aim > clear) {
          const before = strip.from - s
          aim = clear
          // Down to 25 km/h by the first cone, braking gently on the way in.
          want = min(want, sqrt(49 + 6 * max(0, before)))
          if (!(e.flags & F.oneway) && before > 2) {
            const w = min(3.4, e.width / (2 * this.lanes(e)))
            if (1.05 - clear > 0.5 * w - 1.35)
              for (const j of e.cars)
                if (this.dir[j] < 0 && !this.state[j] && this.s[j] > s && this.s[j] < strip.to + 22 + this.v[j] * 2.5) { gap = min(gap, before - 1.5); break }
          }
        }
      }
      const y = this.yieldTo
      if (y) {
        const dx = this.x[i] - y.x, dz = this.z[i] - y.z, ahead = dx * sin(y.h) - dz * cos(y.h)
        if (ahead > -6 && ahead < y.reach && abs(dx * cos(y.h) + dz * sin(y.h)) < 12 && cos(this.h[i] - y.h) > 0.3) {
          aim = max(aim, e.width / 2 - 1.15)
          want = min(want, max(5, v * 0.7))
        }
      }
      const pl = this.plough?.plough
      if (pl && this.verge[i] <= 0 && abs(this.x[i] - pl.x) < pl.reach + 10 && abs(this.z[i] - pl.z) < pl.reach + 10) {
        const to = this.plough.shove(this.x[i], this.z[i])
        if (to) {
          const left = (to.x - this.x[i]) * -cos(this.h[i]) + (to.z - this.z[i]) * -sin(this.h[i])
          this.verge[i] = 4 + 2 * this.random()
          this.vergeSide[i] = left >= 0 ? 1 : -1
          this.ploughed++
        }
      }
      if (this.verge[i] > 0) {
        this.verge[i] -= dt
        aim = this.vergeSide[i] * (e.width / 2 + 2.5)
        want = 0
      }
      if (taxi) {
        // A passenger at the roadside: the taxi brakes hard, pulls in to the kerb anywhere along the
        // street, stops for a few seconds and pulls straight out again.
        const kerb = e.width / 2 - 1.15
        if (this.hold[i] > 0) {
          this.hold[i] -= dt
          want = 0
          if (this.verge[i] <= 0) {
            this.v[i] = 0
            aim = max(aim, kerb)
          }
        } else if (this.halt[i] >= 0) {
          const to = (this.halt[i] - s) * d
          if (this.verge[i] <= 0) aim = max(aim, kerb)
          if (to <= 0.4 || (to < 3 && v < 1)) {
            this.halt[i] = -1
            this.hold[i] = 3 + 5 * this.random()
            this.due[i] = 25 + 50 * this.random()
            if (this.verge[i] <= 0) this.v[i] = 0
            want = 0
            if (player && hypot(this.x[i] - px, this.z[i] - pz) < 45) this.honks.length < 8 && this.honks.push({ x: this.x[i], z: this.z[i], kind: 'rank' })
          } else want = min(want, sqrt(max(0, 2 * 7 * to)))
        } else if (this.verge[i] <= 0 && (this.due[i] -= dt) <= 0) {
          const brake = max(9, (v * v) / 14) + 2
          if (e.kind >= 2 && e.kind <= 7 && !(e.flags & (F.bridge | F.tunnel | F.link | F.roundabout)) && v > 4 && left > brake + 25 && (d > 0 ? s : e.len - s) > 15) {
            this.halt[i] = s + d * brake
            this.lane[i] = this.lanes(e) - 1 // the kerb lane, so cars in it queue behind
          } else this.due[i] = 3
        }
        // Held up by the player's car: a few seconds of that and the horn goes.
        if (playerGap < 8 && v < 2 && this.hold[i] <= 0) {
          if ((this.stuck[i] += dt) > 1.8) { this.stuck[i] = -6; this.honks.length < 8 && this.honks.push({ x: this.x[i], z: this.z[i], kind: 'angry' }) }
        } else if (this.stuck[i] > 0) this.stuck[i] = 0
        else if (this.stuck[i] < 0) this.stuck[i] = min(0, this.stuck[i] + dt)
      }
      const sway = this.verge[i] > 0 ? 10 : taxi ? 2.6 : plan ? plan.rate : 1.5 // shoved off the road: fast
      // Wander inside the lane: a few centimetres, or half a lane for a driver who has been drinking.
      if (dv && dv.weave > 0.1 && this.verge[i] <= 0) aim += wander(dv, this.time)
      const offBefore = this.off[i]
      if (this.off[i] !== aim) this.off[i] += clamp(aim - this.off[i], -sway * dt, sway * dt)
      // Taxis sit closer to the car ahead and brake later and harder.
      if (gap < Infinity) want = min(want, sqrt(max(0, 2 * 4.2 * (gap - 2.2 - (dv ? dv.headway * v * 0.3 : 0)))))
      if (follow < Infinity) want = min(want, sqrt(max(0, 2 * 6.5 * (follow - 1.1))))
      const near = min(gap, follow)
      const nv = this.v[i]===0 && v>0 ? 0 : v < want ? min(want, v + (taxi ? 3.3 : 2.4) * dt) : max(want, v - (near < 6 ? (taxi ? 11 : 9) : taxi ? 7 : 5) * dt)
      this.v[i] = nv
      let ns = s + nv * dt * d
      if (ns > e.len || ns < 0) {
        const early = this.ahead[i], pick = early && !early[1].dead ? early : node ? this.next(i, node) : null
        if (!pick) {
          // Dead end or the edge of the loaded streets.
          if (node && node.edges.length === 1 && !(e.flags & F.oneway) && hypot(this.x[i] - px, this.z[i] - pz) < 900) {
            this.dir[i] = -d
            this.ahead[i] = null
            // The same side of the road, seen from the other way: negating the offset keeps the
            // car where it is while the heading slews round, instead of jumping across the road.
            this.off[i] = clamp(-this.off[i], -e.width / 2 + 0.6, e.width / 2 - 0.6)
            ns = clamp(ns, 0, e.len)
          } else {
            if (respawn-- > 0) this.spawn(i, px, pz, ph)
            else this.v[i] = 0
            continue
          }
        } else {
          const over = ns > e.len ? ns - e.len : -ns
          this.place(i, pick[1], pick[2], pick[2] > 0 ? over : pick[1].len - over, undefined, undefined, 1)
          continue
        }
      }
      this.s[i] = ns
      const beforeH = this.h[i]
      this.pose(i)
      // Turn at a car's rate (a junction, a bend in the street), and crab a little into a lane
      // change: the car yaws towards where it is moving instead of strafing sideways.
      const lat = dt > 0 ? (this.off[i] - offBefore) / dt : 0
      const target = this.h[i] + clamp(atan2(lat, max(2.5, nv)), -0.22, 0.22)
      this.h[i] = beforeH + clamp(wrap(target - beforeH), -2.4 * dt, 2.4 * dt)
    }
    this.populate(px, pz, 60, ph)
  }
  // Knock a car out of the flow with a velocity.
  knock(i, vx, vz, spin = 0) {
    // Only the first knock starts the clock: a loose car nudged again and again still clears on time.
    if (this.state[i] !== 1) this.timer[i] = 14
    this.leave(i)
    this.state[i] = 1
    this.vx[i] = vx
    this.vz[i] = vz
    this.spin[i] = spin
  }
  // Resolve contact between a driven car and the traffic around it, as two boxes crashing (impacts.js):
  // where each was struck, how hard, the spin a blow off-centre gives, and the damage, a door taking
  // more than a bonnet. Returns the hardest hit (closing speed, m/s); lastHit is that crash.
  // mass and tough: the driven car's (impacts.js BUILT), or its own mass and toughness when the car
  // carries them; armour: its plating (model.js spec.armour, 0 to 0.5), the share of damage it stops.
  // A slow, side-on touch is a scrape, not a crash: c slides along the other car, slowed a little and
  // scuffed down that side (scraped: { side, harm } this call, harm after armour); the other car drives on.
  // touched: the traffic cars c touched this call, crash or scrape.
  contact(c, mass = 1, armour = 0, tough = 1, dt = 1 / 60, rigid = false) {
    let worst = 0
    this.lastHarm = 0 // the damage this call added to c in crashes, after armour
    this.scraped = null
    const touched = (this.touched ??= [])
    touched.length = 0
    const me = (this.me ??= {}), them = (this.them ??= {})
    me.x = c.x; me.z = c.z; me.vx = c.vx; me.vz = c.vz; me.w = c.w ?? 0
    me.h = Number.isFinite(c.h) ? c.h : atan2(c.vx, -c.vz) || 0
    me.hw = c.hw ?? 0.95; me.hl = c.hl ?? 2.25; me.mass = c.mass ?? mass; me.tough = c.tough ?? tough
    me.damage = c.damage ?? 0; me.dents = c.dents ?? null
    for (let i = 0; i < this.n; i++) {
      const dx = this.x[i] - me.x, dz = this.z[i] - me.z
      if (abs(dx) > 8 || abs(dz) > 8 || abs((c.y ?? this.y[i]) - this.y[i]) > 2.5) continue
      const k = this.kind[i], b = BODY[k], loose = this.state[i]
      them.x = this.x[i]; them.z = this.z[i]; them.h = this.h[i]
      them.vx = loose ? this.vx[i] : sin(this.h[i]) * this.v[i]
      them.vz = loose ? this.vz[i] : -cos(this.h[i]) * this.v[i]
      them.w = loose ? this.spin[i] : 0
      them.hw = b.hw; them.hl = trafficLength[k] / 2; them.mass = b.mass; them.tough = b.tough
      them.damage = this.harm[i]; them.dents = this.dents[i]
      const origMeX = me.x, origMeZ = me.z, origMeVx = me.vx, origMeVz = me.vz, origMeW = me.w, origMeDamage = me.damage, origMeDents = me.dents
      const origThemX = them.x, origThemZ = them.z
      const touch = overlap(me, them)
      if (!touch) continue
      touched.push(i)
      const sc = scrape(me, them, touch)
      if (sc) {
        const k = min(1, RUB * dt), keep = sc.keep ** k, h = sc.harm * k * (1 - armour)
        if (rigid) {
          // Rigid probe (e.g. VIP convoy): push and knock the traffic car aside instead of moving me.
          const push = touch.depth + 0.02, [nx, nz] = touch.normal
          them.x += nx * push
          them.z += nz * push
          this.x[i] = them.x; this.z[i] = them.z
          if (sc.harm > 0) {
            this.harm[i] = min(1, this.harm[i] + sc.harm * k)
            dent(them, sc.side === 'right' ? 'left' : 'right', sc.harm * k, 0)
            this.dents[i] = them.dents ?? null
          }
          const sidePush = max(3, sc.closing + 1.5)
          this.knock(i, them.vx + nx * sidePush, them.vz + nz * sidePush, (sc.side === 'right' ? 1 : -1) * 0.6)
          if (this.harm[i] >= 1 && !this.wrecked[i]) {
            this.wrecked[i] = 1
            this.timer[i] = 120
            this.wrecks++
          }
          this.struck = i
          if (sc.closing > worst) worst = sc.closing
          continue
        }
        me.x += sc.push[0]; me.z += sc.push[1]; me.vx *= keep; me.vz *= keep
        if (h > 0) { me.damage = min(1, me.damage + h); dent(me, sc.side, h, 0) }
        this.scraped = { side: sc.side, harm: (this.scraped?.harm ?? 0) + h }
        continue
      }
      const r = collide(me, them)
      if (!r) continue
      const harm = rigid ? 0 : hit(me, r.a, { armour })
      hit(them, r.b)
      if (rigid) {
        them.x -= r.a.px
        them.z -= r.a.pz
        me.x = origMeX; me.z = origMeZ; me.vx = origMeVx; me.vz = origMeVz; me.w = origMeW
        me.damage = origMeDamage; me.dents = origMeDents
      }
      this.lastHarm += harm
      this.x[i] = them.x; this.z[i] = them.z
      this.harm[i] = them.damage; this.dents[i] = them.dents ?? null
      if (r.rel <= 0.3) {
        if (rigid && touch.depth > 0) {
          const [nx, nz] = touch.normal
          this.knock(i, them.vx + nx * 2, them.vz + nz * 2, them.w)
        } else if (!this.state[i] && this.edge[i]) {
          const e = this.edge[i], h = this.h[i], dx = them.x - origThemX, dz = them.z - origThemZ
          this.s[i] = clamp(this.s[i] + this.dir[i] * (dx * sin(h) - dz * cos(h)), 0, e.len)
          this.off[i] -= dx * cos(h) + dz * sin(h)
        }
        if (this.harm[i] >= 1 && !this.wrecked[i]) {
          this.wrecked[i] = 1
          this.timer[i] = 120
          this.wrecks++
        }
        continue
      }
      this.knock(i, them.vx, them.vz, them.w)
      if (them.damage >= 1 && !this.wrecked[i]) {
        // Wrecked: it stays where it ends up, hazards on, until the player is well away.
        this.wrecked[i] = 1
        this.timer[i] = 120
        this.wrecks++
      }
      if (r.rel > worst) { worst = r.rel; this.lastHit = r; r.harm = harm }
      this.struck = i
    }
    c.x = me.x; c.z = me.z; c.vx = me.vx; c.vz = me.vz
    if ('w' in c) c.w = me.w
    if ('damage' in c) c.damage = me.damage
    if (me.dents) c.dents = me.dents
    return worst
  }
}

// ---- pursuit ----------------------------------------------------------------------------------
// Fictional KSS units. Heat is the star count, 0 to 8. An offence seen by a unit raises it, to five stars at
// most; once a chase is on, time in sight of the police raises it further, each star slower to earn than the
// last (CLIMB). It falls once the player is out of sight, more slowly at high stars.
// Each unit has a role, for how it drives, and a kind, for what it is and how it sounds. Roles: 0 a chasing
// car, 1 a Kestrel interceptor that comes from ahead and aims where the car is going, 2 a heavy unit that hits
// hard, 3 a parked roadblock car. The force by stars (PLAN):
//   1-2 'patrol' cars. 3 'kestrel' unmarked interceptors. 4 a 'tactical' vehicle, and roadblocks with a spike
//   strip in the gap. 5 an air unit that keeps the car in sight unless it is under a bridge or in a tunnel.
//   6 'rhino' armoured trucks, roadblocks more often, and Kestrels throw a stinger (a spike strip with no cars)
//   across part of the road ahead. 7 road closures: roadblocks closer and more often, faster units, armed
//   response anywhere. 8 Task Force Ndlovu, an invented army unit: 'military' armoured vehicles, a military
//   helicopter that sees further and stays longer, and roadblocks of armour that cannot be shoved open: go
//   round them or take the spikes.
// Nobody shoots. Units block, box in and ram.
// civil: the same chase logic for mission cars that are not police (a hit car hunting the player).
const OVER = {}, SUP = {}, AIM = {}
export const TOP = 8
// Seconds in sight, fleeing, to climb from each star to the next.
export const CLIMB = [0, 25, 35, 45, 60, 75, 90, 120]
// The cars on the chase at each star, most wanted first.
const PLAN = [
  [],
  ['patrol'],
  ['patrol', 'patrol'],
  ['patrol', 'kestrel', 'patrol'],
  ['patrol', 'kestrel', 'tactical', 'patrol'],
  ['patrol', 'kestrel', 'tactical', 'patrol'],
  ['kestrel', 'rhino', 'patrol', 'kestrel', 'patrol'],
  ['kestrel', 'rhino', 'kestrel', 'patrol', 'patrol'],
  ['military', 'military', 'rhino', 'kestrel', 'kestrel', 'patrol'],
]
const ROLE = { kestrel: 1, tactical: 2, rhino: 2, military: 2 }
export const HEAVY = { tactical: 1.9, rhino: 2.6, military: 3.2, block: 1.5 }
// What a unit is in a crash (impacts.js BUILT), with the half width and half length of its footprint.
const UNIT_BODY = {
  patrol: { hw: 0.95, hl: 2.4, ...BUILT.unit }, kestrel: { hw: 0.93, hl: 2.3, ...BUILT.unit },
  tactical: { hw: 1.05, hl: 2.65, ...BUILT.tactical }, rhino: { hw: 1.3, hl: 3.2, ...BUILT.rhino },
  military: { hw: 1.3, hl: 3.3, ...BUILT.rhino }, firm: { hw: 0.95, hl: 2.6, ...BUILT.bakkie },
  civil: { hw: 0.9, hl: 2.25, mass: 1, tough: 0.35 },
}
// A scrape (closecalls.js scrape) is one contact's worth of rub; a car held against another rubs about
// this many times a second, so its slowing and its harm are scaled by RUB × dt.
export const RUB = 8
export const builtFor = (u) => (u.firm ? UNIT_BODY.firm : UNIT_BODY[u.kind] ?? UNIT_BODY.patrol)
const KEEN = { kestrel: 0.07, tactical: -0.05, rhino: -0.07, military: -0.04 }
const ANNOUNCED = new Set(['kestrel', 'tactical', 'rhino'])
// Seconds on shredded tyres after a spike strip, by tyre casing (model.js): air, run-flat, solid rubber.
const FLAT = [26, 8, 0]
export class Pursuit {
  constructor(city, seed = 11, { civil = false } = {}) {
    this.city = city
    this.civil = civil
    this.random = rng(seed)
    this.units = []
    // Units wrecked in a crash: { car, vehicle, kind, firm, paint, t }, left where they stopped, hazards on.
    this.wrecks = []
    this.heat = 0
    this.meter = 0 // progress to the next star, 0..1
    this.unseen = 0
    this.held = 0
    this.busted = false
    // Seconds after a unit crash on the player during which the arrest (frame) is suppressed:
    // a police ram that stops the car does not also count as you holding it still.
    this.crashGrace = 0
    this.seen = false
    this.escaped = 0
    this.block = null // { x, z, y, h, half, cx, cz, age, hit, hard }
    this.blockIn = 12
    // How soon roadblocks come back, as a factor on their interval: the docket (wanted.js effects.block).
    this.blockScale = 1
    this.armour = 0 // the player's armour plating, the share of ram damage it stops (spec.armour)
    // Seconds the units are sent the wrong way by a bent dispatcher (corruption.js): they see the car only
    // from 20 m, and the air unit not at all.
    this.blind = 0
    // Seconds KSS dispatch radio is jammed (tactical.js Radio jammer): blocks reinforcements, roadblocks,
    // stingers, air units and star climb, and doubles unseen cool-down speed.
    this.jammed = 0
    this.stinger = null // { x, z, y, h, half, age, hit }: a spike strip with no cars
    this.stingIn = 15
    this.air = { on: false, military: false, x: 0, z: 0, y: 0, h: 0, fuel: 0, rest: 0, sees: false }
    // 'star', 'escalate', 'closure', 'military', 'kestrel', 'tactical', 'rhino', 'block', 'stinger', 'spiked',
    // 'air', 'military-air', 'air-off', 'rammed-block', 'recovery', 'armed-response'
    this.news = []
    // Private security that works with the police. Both firms are invented and both drive bakkies. A
    // vehicle-recovery bakkie comes after a taken car (the caller sets `taken`), and an armed-response bakkie
    // joins a chase of two stars or more through residential streets, or anywhere from seven. They are extra
    // to the police units.
    this.taken = false
    this.firmIn = 6
  }
  // An offence seen by a unit. Offences take a chase to `cap` stars at most; past that, an offence pushes the
  // meter towards the next star instead.
  raise(level = 1, cap = 5) {
    const was = floor(this.heat)
    this.heat = clamp(max(this.heat, min(cap, was + level)), 0, TOP)
    this.unseen = 0
    if (floor(this.heat) === was && was >= 1) this.meter = min(1, this.meter + 0.2 * max(1, level))
    this.climbed(was)
  }
  // News for the stars gained since `was`. why: the news name for the reason, if there is one.
  climbed(was, why) {
    const now = floor(this.heat)
    if (this.civil || now <= was) return
    if (was >= 1) this.news.push('star')
    if (why) this.news.push(why)
    if (now >= 7 && was < 7) this.news.push('closure')
    if (now >= TOP && was < TOP) this.news.push('military')
  }
  clear() {
    this.heat = this.meter = 0
    this.units.length = 0
    this.wrecks.length = 0
    this.unseen = this.held = this.blind = this.jammed = 0
    this.crashGrace = 0
    this.seen = false
    this.busted = false
    this.block = this.stinger = null
    this.blockIn = 12
    this.stingIn = 15
    this.air.on = this.air.military = false
    this.air.rest = 0
    this.news.length = 0
    this.firmIn = 6
  }
  // Which firm would send a bakkie now, or null.
  firm(player) {
    if (this.civil || this.heat < 1) return null
    const has = (f) => this.units.some((u) => u.firm === f)
    if (this.taken && !has('recovery')) return 'recovery'
    if (this.heat >= 2 && !has('response')) {
      if (this.heat >= 7) return 'response'
      const r = this.city.nearestRoad(player.x, player.z, 25)
      if (r && (r.e.kind === 6 || r.e.kind === 7)) return 'response'
    }
    return null
  }
  // The kind of car the plan for this many stars still lacks, or null.
  next() {
    const have = {}
    for (const u of this.units) if (u.role !== 3 && !u.firm) have[u.kind] = (have[u.kind] ?? 0) + 1
    for (const k of PLAN[min(TOP, floor(this.heat))]) if (have[k] > 0) have[k]--; else return k
    return null
  }
  spawn(player, firm = null, kind = null) {
    const { city } = this
    kind = this.civil ? 'civil' : firm ?? kind ?? this.next() ?? 'patrol'
    const role = this.civil || firm ? 0 : ROLE[kind] ?? 0
    // Every car after the first comes at a flank when it closes in, on the side its number gives it.
    const flank = this.units.some((u) => u.role !== 3)
    for (let tries = 0; tries < 12; tries++) {
      // Interceptors come from where the player is heading, the rest from anywhere around.
      const a = role === 1 && player.speed > 6 ? player.h + (this.random() - 0.5) * 1.3 : this.random() * 2 * PI
      // A unit must not materialise in plain sight ahead: ahead of the player it joins far off
      // (or screened by a building); behind and beside, the old 150-260 m ring is unseen.
      const ahead = cos(wrap(a - player.h)) > 0.5
      const d = ahead ? 480 + this.random() * 270 : 150 + this.random() * 110
      const r = city.nearestRoad(player.x + sin(a) * d, player.z - cos(a) * d, 90, (e) => e.kind < 9)
      if (!r || hypot(r.x - player.x, r.z - player.z) < 110) continue
      if (ahead && hypot(r.x - player.x, r.z - player.z) < 450 && !city.blocked(player.x, player.z, r.x, r.z, 1.6, false)) continue
      const toPlayer = atan2(player.x - r.x, -(player.z - r.z))
      const spawnH = r.e.flags & F.oneway ? r.h : cos(wrap(toPlayer - r.h)) >= 0 ? r.h : wrap(r.h + PI)
      const c = makeCar(r.x, r.z, spawnH)
      c.y = r.y
      const marked = this.units.filter((u) => u.kind === 'patrol').length
      const vehicle = this.civil ? [1, 0, 2][this.units.length % 3] : firm ? 3 : role === 2 ? 8 : role === 1 ? 7 : [6, 5, 6, 8][marked % 4]
      const unit = { car: c, vehicle, role, kind, civil: this.civil, path: null, think: this.units.length * 0.14, input: { gas: 0, brake: 0, dir: 0 }, stuck: 0, flank, side: this.units.length % 2 ? 1 : -1 }
      if (firm) {
        // Amber lights, no blue: a yellow bakkie for the recovery firm, a white one for armed response.
        unit.firm = firm
        unit.paint = firm === 'recovery' ? 1 : 7
        this.news.push(firm === 'recovery' ? 'recovery' : 'armed-response')
      }
      this.units.push(unit)
      if (ANNOUNCED.has(kind)) this.news.push(kind)
      return unit
    }
    return null
  }
  // A point on the street the player is following, about `distance` metres ahead.
  ahead(player, distance) {
    const { city } = this
    const r = city.nearestRoad(player.x, player.z, 30, (e) => e.kind < 8)
    if (!r) return null
    const out = {}
    let e = r.e, s = r.s, dir = cos(r.h - player.h) >= 0 ? 1 : -1, left = distance
    for (let hops = 0; hops < 14; hops++) {
      const room = dir > 0 ? e.len - s : s
      if (room >= left) {
        const p = along(e, s + dir * left, out)
        return { e, x: p.x, z: p.z, h: p.h + (dir < 0 ? PI : 0), lift: p.lift ?? 0 }
      }
      left -= room
      const node = city.nodes.get(dir > 0 ? e.b : e.a)
      const end = along(e, dir > 0 ? e.len - 0.5 : 0.5, out).h + (dir < 0 ? PI : 0)
      let best = null, from = true, score = 0.2
      for (const n of node?.edges ?? []) {
        if (n === e || n.dead || n.kind > 7) continue
        const a = n.a === node.key
        if (!a && n.flags & F.oneway) continue
        const sc = cos(along(n, a ? 0.5 : n.len - 0.5, out).h + (a ? 0 : PI) - end)
        if (sc > score) { score = sc; best = n; from = a }
      }
      if (!best) return null
      e = best; dir = from ? 1 : -1; s = from ? 0 : e.len
    }
    return null
  }
  // Park vehicles across the street ahead, leaving a gap on the right with a spike strip in it. From six stars
  // the middle vehicle is a Rhino; at eight the whole block is Task Force Ndlovu armour that does not move.
  roadblock(player) {
    const { city } = this
    const level = floor(this.heat), army = level >= TOP
    const at = this.ahead(player, (level >= 7 ? 190 : 230) + this.random() * 90)
    if (!at || at.lift > 0.3 || at.e.flags & (F.tunnel | F.bridge | F.link | F.roundabout) || at.e.width < 5.5 || at.e.len < 40) return false
    const r = city.nearestRoad(at.x, at.z, 6)
    if (!r) return false
    const w = at.e.width, rx = cos(at.h), rz = sin(at.h), n = max(1, min(3, floor((w - 2.4) / 4.7)))
    this.units = this.units.filter((u) => u.role !== 3)
    for (let i = 0; i < n; i++) {
      const off = -w / 2 + 2.35 + 4.7 * i
      // Nose to tail across the street, each a little skewed.
      const c = makeCar(at.x + rx * off, at.z + rz * off, at.h + PI / 2 + (i % 2 ? 0.12 : -0.1))
      c.y = r.y
      const kind = army ? 'military' : level >= 6 && i === n >> 1 ? 'rhino' : 'block'
      this.units.push({ car: c, vehicle: kind === 'block' ? (i % 2 ? 6 : 8) : 8, role: 3, kind, hard: army, heavy: kind === 'rhino' ? 2.2 : HEAVY.block, path: null, think: 0, input: { gas: 0, brake: 0, dir: 0, hand: true }, stuck: 0 })
    }
    const from = -w / 2 + 4.7 * n, half = max(0.6, (w / 2 + 0.6 - from) / 2), mid = from + half
    this.block = { x: at.x + rx * mid, z: at.z + rz * mid, y: r.y, h: at.h, half, cx: at.x, cz: at.z, age: 0, hit: false, hard: army }
    this.news.push('block')
    return true
  }
  // A Kestrel throws a stinger across most of the street ahead, leaving one side clear.
  lay(player) {
    const at = this.ahead(player, 110 + this.random() * 40)
    if (!at || at.lift > 0.3 || at.e.flags & (F.bridge | F.link | F.roundabout) || at.e.width < 5) return false
    const r = this.city.nearestRoad(at.x, at.z, 6)
    if (!r) return false
    const w = at.e.width, off = (this.random() < 0.5 ? -1 : 1) * w * 0.2
    this.stinger = { x: at.x + cos(at.h) * off, z: at.z + sin(at.h) * off, y: r.y, h: at.h, half: w * 0.3, age: 0, hit: false }
    this.news.push('stinger')
    return true
  }
  // Whether the player is crossing a spike strip now. Keeps how far past it the player is in b.f.
  spikes(b, player) {
    const fx = sin(b.h), fz = -cos(b.h), dx = player.x - b.x, dz = player.z - b.z
    const f = (b.f = dx * fx + dz * fz), side = dx * -fz + dz * fx
    return !b.hit && abs(f) < 1.3 && abs(side) < b.half && player.speed > 3 && !(player.air > 0.05) && !(abs((player.y ?? b.y) - b.y) > 2)
  }
  update(dt, player, spec, env) {
    const { city, air } = this
    const level = min(TOP, floor(this.heat))
    const unit = spec?.base ?? spec
    if (!level) {
      if (this.heat > 0 && (this.heat -= dt / 5) <= 0) {
        this.heat = 0
        this.escaped++
      }
      this.meter = 0
      this.seen = false
      this.jammed = this.heat > 0 ? max(0, this.jammed - dt) : 0
      this.blind = this.heat > 0 ? max(0, this.blind - dt) : 0
      this.crashGrace = this.heat > 0 ? max(0, this.crashGrace - dt) : 0
      this.block = this.stinger = null
      if (air.on) { air.on = air.military = false; this.news.push('air-off') }
      if (this.units.length) this.units = this.units.filter((u) => u.role !== 3 && hypot(u.car.x - player.x, u.car.z - player.z) < 260)
      for (const u of this.units) drive(u.car, { gas: 0, brake: u.car.speed > 1 ? 0.6 : 0, dir: 0, hand: u.car.speed <= 1 }, unit, env, city)
      this.updateWrecks(dt, player)
      return
    }
    // Reinforcements only arrive while the player is still being followed and radio is not jammed.
    const jammed = this.jammed > 0
    if (jammed) this.jammed = max(0, this.jammed - dt)
    const chasing = () => this.units.reduce((n, u) => n + (u.role !== 3 && !u.firm), 0)
    if (this.civil) while (!jammed && chasing() < level && this.unseen < 4 && this.spawn(player));
    else {
      const plan = PLAN[level]
      for (let k; !jammed && this.unseen < 4 && chasing() < plan.length + 2 && (k = this.next()) && this.spawn(player, null, k););
      // A car the plan no longer needs peels away once it is well out of the way.
      if (chasing() > plan.length) {
        const spare = {}
        for (const u of this.units) if (u.role !== 3 && !u.firm) spare[u.kind] = (spare[u.kind] ?? 0) + 1
        for (const k of plan) spare[k]--
        const u = this.units.find((u) => u.role !== 3 && !u.firm && spare[u.kind] > 0 && hypot(u.car.x - player.x, u.car.z - player.z) > 200)
        if (u) u.gone = true
      }
    }
    if (!jammed && (this.firmIn -= dt) <= 0) {
      const firm = this.unseen < 4 ? this.firm(player) : null
      this.firmIn = firm && this.spawn(player, firm) ? 25 : 3
    }
    // The units drive the player's car without its armour and casing (spec.base when the host gives it):
    // plating slows the player, not the police.
    this.armour = spec?.armour ?? 0
    if (this.blind > 0) this.blind = max(0, this.blind - dt)
    const near = player.hidden ? 45 : this.blind > 0 ? 20 : 45
    let seen = false, close = false, routed = 0
    for (const u of this.units) {
      const c = u.car, dx = player.x - c.x, dz = player.z - c.z, d = hypot(dx, dz)
      // Laid low in a hideout (player.hidden), the car is out of sight of anything further than 45 m.
      const hid = city.blocked(c.x, c.z, player.x, player.z)
      const sight = !player.hidden && !(this.blind > 0) && d < 220 && !hid
      // A moving car is heard and glimpsed within `near`; one stopped behind a wall or in a bush has to be
      // driven up to before it is spotted.
      const reach = hid && player.speed < 2.5 ? min(near, 12) : near
      if (sight || d < reach) seen = true
      const heavy = u.heavy ?? HEAVY[u.kind] ?? 1
      if (u.role === 3) {
        drive(c, u.input, unit, env, city)
        // A parked vehicle is long: test both ends of it.
        for (const o of [-1.25, 1.25]) this.shoulder(u, player, c.x + sin(c.h) * o, c.z - cos(c.h) * o, 2.5, heavy)
        continue
      }
      // Close enough to arrest: bumpers nearly touching (centres ~5 m), on the same level.
      // At 8.5 m the hold started with a visible gap — being taken down from across the road.
      // The frame needs a unit at bumper distance with the player holding still on its own:
      // a unit that just crashed the player does not count for a grace period after.
      if (this.crashGrace <= 0 && d < 5.6 && !(abs((player.y ?? c.y) - c.y) > 2.5) && (player.damage ?? 0) < 1) close = true
      const lead = u.role === 1 ? min(1.4, d / 40) : 0.5
      let tx = player.x + player.vx * lead, tz = player.z + player.vz * lead
      // Close in, a second car comes at a flank rather than queue behind the first: that is how a car is boxed.
      if (u.flank && sight && d < 30) { tx += cos(player.h) * u.side * 2.4; tz += sin(player.h) * u.side * 2.4 }
      // The speed to be down to at the aim point, and the distance left to do it in.
      let slow = player.speed + 6, room = d - 12
      if (!(sight && d < 60)) {
        if ((u.think -= dt) <= 0 && routed < 2) {
          routed++
          u.think = 0.8
          // Head for where the car will be, not where it is; Kestrels cut further ahead.
          const t = u.role === 1 ? 4 : 1.5
          const goal = city.nearestNode(player.x + player.vx * t, player.z + player.vz * t) ?? city.nearestNode(player.x, player.z)
          u.path = city.route(city.nearestNode(c.x, c.z), goal, 2500)
          u.step = 0
        }
        if (u.path?.length) {
          // Aim at the far end of the current street on the route.
          while (u.step < u.path.length - 1) {
            const s = u.path[u.step], n = city.nodes.get(s.dir > 0 ? s.e.b : s.e.a)
            if (n && hypot(n.x - c.x, n.z - c.z) < 11) u.step++
            else break
          }
          const s = u.path[u.step], n = city.nodes.get(s.dir > 0 ? s.e.b : s.e.a)
          // At the junction nearest the car the route is done: drive the rest of the way at the car itself,
          // rather than circle the junction.
          if (n && !(u.step === u.path.length - 1 && hypot(n.x - c.x, n.z - c.z) < 14)) {
            tx = n.x; tz = n.z
            // On a long street aim a little way along it, not straight at its far end, so the car follows
            // the road round a bend instead of cutting into the buildings.
            if (s.e.len > 30) {
              const on = city.nearestRoad(c.x, c.z, 30, (e) => e === s.e)
              if (on && (s.dir > 0 ? s.e.len - on.s : on.s) > 25) {
                const p = along(s.e, on.s + s.dir * 22, AIM)
                tx = p.x; tz = p.z
              }
            }
            // How fast the junction can be taken depends on how sharply the route bends there.
            const t = u.path[u.step + 1], m = t && city.nodes.get(t.dir > 0 ? t.e.b : t.e.a)
            const bend = m ? abs(wrap(atan2(m.x - n.x, -(m.z - n.z)) - atan2(n.x - c.x, -(n.z - c.z)))) : 0
            slow = bend < 0.3 ? Infinity : max(9, 21 - 8 * bend) * sqrt(env.grip ?? 1)
            room = hypot(n.x - c.x, n.z - c.z) - 11
          }
        }
      }
      // Just backed off a wall: drive away at an angle to it for a moment before taking aim again.
      const dodge = u.dodge > 0 ? ((u.dodge -= dt), u.side * 0.9) : 0
      const want = atan2(tx - c.x, -(tz - c.z)) + dodge, err = wrap(want - c.h)
      const k = u.input
      k.dir = clamp(err * 2.4, -1, 1)
      const turn = abs(err)
      // Brake in time: the car sheds about 7 m/s every second on dry tarmac, less in the wet.
      // When holding a stopped car at bumper distance, brake to box it in rather than endlessly ramming.
      const holding = sight && d < 5.0 && player.speed < 2.5
      const late = c.speed * c.speed > slow * slow + 2 * 6.5 * (env.grip ?? 1) * max(0, room)
      k.brake = holding || late || (turn > 0.7 && c.speed > 14) || (d < 14 && c.speed > player.speed + 6) ? 0.8 : 0
      k.gas = k.brake ? 0 : turn > 1.2 ? 0.45 : 1
      k.hand = !holding && turn > 1.3 && c.speed > 9
      // Reverse out when wedged against something (not while holding a stopped player).
      if (!holding && c.speed < 0.8 && k.gas) u.stuck += dt
      else u.stuck = max(0, u.stuck - dt * 0.5)
      if (u.stuck > 1.6 && !(u.backing > 0)) {
        u.backing = 1.1
        u.stuck = 0
        u.lock = abs(k.dir) > 0.3 ? -sign(k.dir) : -u.side
      }
      if (u.backing > 0) {
        // Back out on full lock, so the nose comes round off whatever stopped it, then drive off at an angle.
        k.gas = 0; k.brake = 1; k.dir = u.lock; k.hand = false
        if ((u.backing -= dt) <= 0) { u.dodge = 1.2; u.think = 0 }
      }
      if (u.emp > 0) {
        u.emp = max(0, u.emp - dt)
        k.gas = 0; k.brake = 0.7; k.hand = false
      }
      // Faster with every star, the firms keener from seven, and a car left far behind makes up ground.
      const pace = 0.94 + 0.035 * min(level, 5) + 0.02 * max(0, level - 5) + (KEEN[u.kind] ?? 0) + (u.firm && level >= 7 ? 0.05 : 0) + (!sight && d > 140 ? 0.05 : 0)
      // A unit never outruns the player's car's own top speed on the straight, however many
      // stars: pace buys acceleration and cornering, not a higher ceiling than the player has.
      drive(c, k, { ...unit, top: min(unit.top * pace, spec?.top ?? Infinity), acc: unit.acc * (pace + 0.08) }, env, city)
      // Keep moving units from ghosting through parked roadblock vehicles or wrecks.
      this.separate(u)
      // Units and the player crash as two boxes (impacts.js), each taking its share.
      this.crash(u, player, dt)
      // Must exceed the ahead-spawn ring (480-750 m), or newly spawned units vanish on frame 1.
      if (d > 820) u.gone = true
    }
    // The roadblock stands until the player is past it or far away.
    const b = this.block
    if (b) {
      b.age += dt
      if (this.spikes(b, player)) {
        b.hit = true
        player.flat = FLAT[spec?.casing ?? 0] ?? 26 // seconds on shredded tyres
        this.news.push(player.flat ? 'spiked' : 'spikes-held')
      }
      const far = hypot(player.x - b.cx, player.z - b.cz)
      if (b.age > 75 || far > 520 || (b.age > 6 && b.f > 45) || level < 3) {
        this.block = null
        for (const u of this.units) if (u.role === 3) u.gone = true
        this.blockIn = (level >= 7 ? 12 + this.random() * 8 : level >= 6 ? 16 + this.random() * 10 : 22 + this.random() * 14) * this.blockScale
      }
    } else if (!jammed && !this.civil && level >= 4 && seen && player.speed > 9 && (this.blockIn -= dt) <= 0) {
      if (!this.roadblock(player)) this.blockIn = 5
    }
    // The stinger lies until the player is past it.
    const g = this.stinger
    if (g) {
      g.age += dt
      if (this.spikes(g, player)) {
        g.hit = true
        player.flat = FLAT[spec?.casing ?? 0] ?? 26
        this.news.push(player.flat ? 'spiked' : 'spikes-held')
      }
      if (g.age > 30 || (g.age > 3 && g.f > 40) || hypot(player.x - g.x, player.z - g.z) > 450 || level < 6) {
        this.stinger = null
        this.stingIn = 26 + this.random() * 16
      }
    } else if (!jammed && !this.civil && level >= 6 && seen && player.speed > 12 && (this.stingIn -= dt) <= 0) {
      const kestrel = this.units.some((u) => u.kind === 'kestrel' && hypot(u.car.x - player.x, u.car.z - player.z) < 200)
      if (!kestrel || !this.lay(player)) this.stingIn = 4
    }
    // A unit wrecked, by the player or by traffic, drops out of the chase and stays where it stopped;
    // dispatch sends another as the plan for this star asks (next()).
    for (const u of this.units)
      if (u.role !== 3 && !u.gone && (u.car.damage ?? 0) >= 1) {
        u.gone = true
        this.wrecks.push({ car: u.car, vehicle: u.vehicle, kind: u.kind, firm: u.firm, paint: u.paint, t: 0, unit: u, byPlayer: !!u.byPlayer })
        if (!u.wreckSaid) this.news.push('unit-wrecked')
      }
    this.updateWrecks(dt, player)
    this.units = this.units.filter((u) => !u.gone)
    // The air unit: called at heat 5, on station for a while, then away to refuel. At eight stars the army's
    // helicopter takes the watch: it stays longer and sees further.
    if (!this.civil) {
      air.rest = max(0, air.rest - dt)
      const army = level >= TOP
      if (!jammed && !air.on && level >= 5 && air.rest <= 0) {
        Object.assign(air, { on: true, military: army, fuel: army ? 140 : 80, x: player.x - 240, z: player.z + 180, y: (player.y || 0) + 95, h: 0 })
        this.news.push(army ? 'military-air' : 'air')
      } else if (!jammed && air.on && army && !air.military) {
        air.military = true
        air.fuel = 140
        this.news.push('military-air')
      }
      air.sees = false
      if (air.on) {
        air.fuel -= dt
        // Orbit a point above and behind the car.
        const ox = player.x - sin(player.h) * 35 + cos(air.fuel * 0.35) * 30, oz = player.z + cos(player.h) * 35 + sin(air.fuel * 0.35) * 30
        const dx = ox - air.x, dz = oz - air.z, d = hypot(dx, dz) || 1, v = min(62, d * 1.2)
        air.x += (dx / d) * v * dt; air.z += (dz / d) * v * dt
        air.y += ((player.y || 0) + 75 - air.y) * min(1, dt * 0.8)
        if (d > 3) air.h += wrap(atan2(dx, -dz) - air.h) * min(1, dt * 2)
        // Anything overhead hides the car: a bridge deck, a tunnel roof, a canopy.
        const over = city.surface(player.x, player.z, Infinity, OVER)
        const top = max(over.y, over.cover ?? 0)
        // So does a tree's crown over a car that has stopped under it.
        const shade = player.speed < 3 && !!city.coverAt?.(player.x, player.z, true)
        air.sees = !player.hidden && !(this.blind > 0) && !shade && hypot(player.x - air.x, player.z - air.z) < (air.military ? 230 : 170) && !(top > (player.y ?? top) + 2.5)
        if (air.sees) seen = true
        if (air.fuel <= 0 || level < 4) {
          air.rest = air.military ? 35 : 55
          air.on = air.military = false
          this.news.push('air-off')
        }
      }
    }
    this.seen = seen
    this.unseen = seen ? 0 : this.unseen + dt
    // Time in sight while fleeing earns the next star; out of sight (or while radio is jammed) the meter runs back down.
    if (!this.civil && level < TOP) {
      if (!jammed && seen && player.speed > 5) this.meter += dt / CLIMB[level]
      else if (!seen || jammed) this.meter = max(0, this.meter - dt / (jammed ? 15 : 30))
      if (this.meter >= 1) {
        this.meter = 0
        this.heat = min(TOP, floor(this.heat) + 1)
        this.climbed(level, 'escalate')
      }
    } else this.meter = 0
    // Lost for long enough, the stars go one at a time, slower from a big chase. Jamming doubles cool-down.
    if (this.unseen > 8 + min(level, 5)) this.heat = max(0.5, this.heat - (dt * (jammed ? 2 : 1)) / (4 + 1.5 * level))
    this.crashGrace = max(0, this.crashGrace - dt)
    this.held = close && player.speed < 2.5 ? this.held + dt : max(0, this.held - dt * 2)
    if (this.held > 2.6) this.busted = true
  }
  // Advance wrecked pursuit cars with wall collision and ground/deck height.
  updateWrecks(dt, player) {
    if (!this.wrecks.length) return
    const { city } = this
    for (const w of this.wrecks) {
      const c = w.car, k = exp(-2.5 * dt)
      w.t += dt
      c.vx *= k; c.vz *= k; c.w = (c.w ?? 0) * k
      const probe = { x: c.x + c.vx * dt, z: c.z + c.vz * dt, y: c.y, vx: c.vx, vz: c.vz }
      city.collide(probe, 1, 0.2)
      c.x = probe.x; c.z = probe.z; c.vx = probe.vx; c.vz = probe.vz
      c.y = max(city.surface(c.x, c.z, c.y, SUP).y, (c.y ?? 0) - 14 * dt)
      c.h += (c.w ?? 0) * dt
      c.speed = hypot(c.vx, c.vz)
      this.bump(w, player)
    }
    this.wrecks = this.wrecks.filter((w) => w.t < 40 || hypot(w.car.x - player.x, w.car.z - player.z) < 260)
  }
  // Keep a unit and the player apart and trade the blow. heavy: how much harder this unit hits. A hard unit
  // (army armour in a roadblock) does not move at all: the car bounces off it.
  // A moving unit and the player's car crash as two boxes (impacts.js): a nose into a door hurts the car
  // struck more than nose to nose, a blow behind the middle spins it (a pursuit stop), and a unit that
  // takes enough is wrecked (update). The player's armour stops its share.
  // A slow side-on touch is a scrape (closecalls.js): the player slides off the unit (scraped).
  // hits: the crashes this update did to the player, for carDamage.js (world.js empties it).
  crash(u, player, dt = 1 / 60) {
    const c = u.car
    if (abs((player.y ?? c.y) - c.y) > 2.5 || abs(player.x - c.x) > 8 || abs(player.z - c.z) > 8) return null
    const [a, b] = this.boxes(u, player), touch = overlap(a, b)
    if (!touch) return null
    // Full plating turns ordinary rams aside entirely; army armour (Tactical, Rhino, the
    // Ndlovu carriers, roadblock armour) still hits with its full weight.
    const armour = this.armour >= 0.5 && !HEAVY[u.kind] ? 1 : this.armour
    const sc = scrape(a, b, touch)
    if (sc) {
      const k = min(1, RUB * dt), keep = sc.keep ** k, h = sc.harm * k * (1 - armour)
      player.x += sc.push[0]; player.z += sc.push[1]; player.vx *= keep; player.vz *= keep
      if (h > 0) { player.damage = min(1, (player.damage ?? 0) + h); dent(player, sc.side, h, 0) }
      this.scraped = { side: sc.side, harm: (this.scraped?.harm ?? 0) + h }
      return null
    }
    const r = collide(a, b)
    if (!r) return null
    // Only a genuine impact (closing speed > 3 m/s) resets the arrest grace window: pinning or
    // gently bumping a stopped car at bumper distance must still allow an arrest to complete.
    if (r.rel > 3 && this.crashGrace <= 0.2) this.crashGrace = 3
    r.harm = hit(player, r.a, { armour }) // what it added to the player's car, after armour
    hit(c, r.b)
    // A unit the player's car has crashed into is the player's takedown if it is wrecked (takedowns.js).
    if ((c.damage ?? 0) > 0) u.byPlayer = true
    if (r.harm > 0) (this.hits ??= []).push(r)
    if (r.rel <= 0.3) return r
    u.rammed = r.rel
    this.lastCrash = r
    // The player drove into the unit (not the other way round): that pushes the chase on.
    const mine = r.striker === 'a' || (r.kind === 'head-on' && player.speed >= c.speed)
    if (mine && !u.firm && !this.civil && r.rel > 6) {
      this.meter = min(1, this.meter + min(0.2, r.rel * 0.01))
      this.news.push('rammed-unit')
    }
    if ((c.damage ?? 0) >= 1 && !u.gone) { u.wreckSaid = true; this.news.push('unit-wrecked') }
    return r
  }
  // Keep moving units from ghosting through parked roadblock vehicles or wrecks on the same level.
  separate(u) {
    const c = u.car, ub = builtFor(u), a = (this.sa ??= {}), b = (this.sb ??= {})
    const fill = (dst, car, built) => {
      dst.x = car.x; dst.z = car.z; dst.h = car.h
      dst.vx = car.vx; dst.vz = car.vz; dst.w = car.w ?? 0
      dst.hw = built.hw; dst.hl = built.hl; dst.mass = built.mass; dst.tough = built.tough
    }
    const pushAway = (other, built, fixed) => {
      const oc = other.car
      if (!oc || abs((oc.y ?? c.y) - c.y) > 2.5 || abs(oc.x - c.x) > 8 || abs(oc.z - c.z) > 8) return
      fill(a, c, ub)
      fill(b, oc, built)
      if (fixed) b.mass = 1e6
      const r = collide(a, b)
      if (!r) return
      if (fixed) {
        c.x += r.a.px - r.b.px
        c.z += r.a.pz - r.b.pz
        c.vx += r.a.dvx
        c.vz += r.a.dvz
        c.w = (c.w ?? 0) + r.a.dw
        c.speed = hypot(c.vx, c.vz)
      } else {
        c.x += r.a.px; c.z += r.a.pz
        c.vx += r.a.dvx; c.vz += r.a.dvz; c.w = (c.w ?? 0) + r.a.dw
        c.speed = hypot(c.vx, c.vz)
        oc.x += r.b.px; oc.z += r.b.pz
        oc.vx += r.b.dvx; oc.vz += r.b.dvz; oc.w = (oc.w ?? 0) + r.b.dw
        oc.speed = hypot(oc.vx, oc.vz)
      }
    }
    for (const v of this.units) if (v !== u && v.role === 3 && !v.gone) pushAway(v, builtFor(v), true)
    for (const w of this.wrecks) pushAway(w, builtFor(w), false)
  }
  // The two as boxes for impacts.js: [the player, the unit].
  boxes(u, player) {
    const c = u.car, built = builtFor(u), a = (this.pa ??= {}), b = (this.pb ??= {})
    a.x = player.x; a.z = player.z; a.h = player.h; a.vx = player.vx; a.vz = player.vz; a.w = player.w ?? 0
    a.hw = player.hw ?? 0.95; a.hl = player.hl ?? 2.25; a.mass = player.mass ?? 1; a.tough = player.tough ?? 1
    b.x = c.x; b.z = c.z; b.h = c.h; b.vx = c.vx; b.vz = c.vz; b.w = c.w ?? 0
    b.hw = built.hw; b.hl = built.hl; b.mass = built.mass; b.tough = built.tough
    return [a, b]
  }
  // The player against a wreck: the same crash, the wreck shoved where it is hit.
  bump(w, player) {
    const c = w.car
    if (abs((player.y ?? c.y) - c.y) > 2.5 || abs(player.x - c.x) > 8 || abs(player.z - c.z) > 8) return
    const r = collide(...this.boxes(w, player))
    if (!r) return
    r.harm = hit(player, r.a, { armour: this.armour >= 0.5 && !HEAVY[w.kind] ? 1 : this.armour })
    hit(c, r.b)
    if (r.harm > 0) (this.hits ??= []).push(r)
  }
  shoulder(u, player, x, z, reach, heavy = 1) {
    const c = u.car, dx = player.x - x, dz = player.z - z, d = hypot(dx, dz)
    if (!(d < reach && d > 0.01) || abs((player.y ?? c.y) - c.y) > 2.5) return
    const nx = dx / d, nz = dz / d, rel = (c.vx - player.vx) * nx + (c.vz - player.vz) * nz
    const into = -(player.vx * nx + player.vz * nz) // how fast the player drives into the unit
    const push = (reach - d) / 2, mine = u.hard ? 0 : u.role === 3 ? 0.15 : 1 / heavy
    c.x -= nx * push * mine; c.z -= nz * push * mine; player.x += nx * push * (2 - mine); player.z += nz * push * (2 - mine)
    if (rel > 0) {
      if (!u.hard) { c.vx -= (nx * rel * 0.6) / heavy; c.vz -= (nz * rel * 0.6) / heavy }
      const give = u.hard ? 1.25 : min(0.95, 0.5 * heavy)
      player.vx += nx * rel * give; player.vz += nz * rel * give
      if (rel > 6) player.damage = min(1, player.damage + (rel - 6) * 0.006 * (u.hard ? 3 : heavy) * (1 - this.armour))
      if (rel > 3 && this.crashGrace <= 0.2) this.crashGrace = 3
      u.rammed = rel
      if (u.role === 3 && !u.hard && rel > 7 && this.block && !this.block.rammed) {
        this.block.rammed = true
        this.news.push('rammed-block')
        this.meter = min(1, this.meter + 0.3)
      } else if (u.role !== 3 && !u.firm && !this.civil && into > 6) {
        // The player drove into a unit: that pushes the chase towards the next star.
        this.meter = min(1, this.meter + min(0.2, rel * 0.01))
        this.news.push('rammed-unit')
      }
    }
  }
}
