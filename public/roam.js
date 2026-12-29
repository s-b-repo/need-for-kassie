import {armFor,signal,StopOrder,stopArms,stopLine} from './signals.js'
import { Terrain } from './terrain.js'
import { FIXES } from './roadfixes.js'
import { WIDTHS, NUDGES, CUTS } from './roadwidths.js'
import { SIGHT, COMB } from './search.js'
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
const DECKS = [] // City.surface's scratch: the decks found under one point
export class City {
  constructor(terrain = new Terrain()) {
    this.terrain = terrain
    this.widths = WIDTHS // narrower streets where houses stand close (tools/road_widths.mjs)
    this.nudges = NUDGES // and houses shifted off the tar
    this.cuts = CUTS // or with the corner at a sharp bend cut off
    this.down = new Set() // keys of collapsed buildings, kept while tiles stream in and out
    // Generated garden walls and tunnel enclosures (see enclose): true builds them with the tile,
    // 'later' leaves the caller to run enclose(tile) when it has time, false leaves them out.
    this.scenery = true
    this.landmarks = [] // [{ x, z, h, name }]: published heights of well-known buildings
    // Mapped walls (barriers.js): pieces(tile, city) gives masonry to file like garden walls, and
    // covers(x0, z0, x1, z1) says where one already runs, so no garden wall is invented there.
    this.mapped = null
    // Places of his own (property.js PLOTS): walls of their own, and no garden wall, bush or tree on the ground they stand on.
    this.plots = []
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
    // Corrections to the map pack (tools/road_fixes.mjs), for exactly the streets they were made from.
    const fixes = FIXES[id]?.n === (data.r?.length ?? 0) ? FIXES[id] : null
    // Streets whose width the pack only guessed, as wide as the houses beside them leave room for.
    const narrow = new Map(), slim = this.widths[id]
    if (slim && slim[0] === data.r?.length) for (let i = 1; i < slim.length; i += 2) narrow.set(slim[i], slim[i + 1])
    let way = -1, row = -1
    for (let [kind, name, fl, width, lanes, layer, speed, flat, rise] of data.r ?? []) {
      const fix = fixes?.r[++way]
      if (fix && fix[0] === flat[0] && fix[1] === flat[1] && fix[2] === flat.length) { flat = fix[3]; rise = fix[4] || null }
      const full = width / 10 // the garden walls stand by this one, narrowed or not
      width = narrow.get(++row) ?? width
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
        tile, way: row, full, kind, name: name < 0 ? '' : tile.names[name], flags: fl, width: width / 10, lanes, layer,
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
    // Buildings the map puts on a road stand beside it instead, or without the part that was on it
    // (tools/road_fixes.mjs). Further pieces of one cut in two come last, so the map's own order holds.
    const rows = data.b ? data.b.slice() : [], from = rows.map((_, i) => i)
    const trimmed = new Set() // outlines with a piece cut off: drawn as they are, not as a model (dwellings.js)
    const placed = fixes?.m && fixes.m === rows.length ? fixes.b : null
    for (const k in placed) {
      const f = placed[k], b = rows[k]
      if (Array.isArray(f)) {
        const by = (r) => r.map((v, i) => v + f[i % 2])
        rows[k] = [b[0], b[1], b[2], b[3], b[4], by(b[5]), b[6]?.map(by)]
      } else if (f.p) f.p.forEach(([outer, ...holes], i) => {
        trimmed.add(i ? rows.length : +k)
        const piece = [b[0], b[1], b[2], b[3], i ? -1 : b[4], outer, holes]
        if (i) { rows.push(piece); from.push(+k) } else rows[k] = piece
      })
    }
    const nudge = this.nudges[id]
    if (nudge && nudge[0] === data.b?.length) for (let i = 1; i < nudge.length; i += 3) {
      const b = rows[nudge[i]], by = (r) => r.map((v, k) => v + nudge[i + 1 + (k % 2)])
      rows[nudge[i]] = [b[0], b[1], b[2], b[3], b[4], by(b[5]), b[6]?.map(by)]
    }
    const cuts = this.cuts[id]
    if (cuts && cuts[0] === data.b?.length) for (const [i, outline] of cuts.slice(1)) trimmed.add(i) && (rows[i] = Object.assign([...rows[i]], { 5: outline }))
    const outlines = rows.map((b) => {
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
    for (const b of rows) {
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
      if (trimmed.has(index - 1)) building.trimmed = true
      if (grounded) building.grounded = b[1] / 10
      // What the building is likely to be (looks.js, data.looks when the tile's looks match it): its type
      // and its shop sign, and a height believable for that type, which collision and sight use too. A
      // mapped height stays unless it is absurd for the type; parts raised off the ground keep theirs.
      const looks = data.looks
      if (looks) {
        const k = from[index - 1]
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
      const clear = +placed?.[index - 1] || 0
      if (building.base <= 2.5 && (clear > 0 || this.spansStreet(pts))) {
        building.over = true
        building.base = clear > 0 ? clear : 4.6
        building.h = max(building.h, building.base + 0.8)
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
      if (list.length >= 900 || this.offRoad(x, z) < r + 1.25 || this.inBuilding(x, z) || this.inWater(x, z) || this.onPlot(x, z, r)) return false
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
      cz = floor(z / CELL),
      grid = this.grid,
      checkY = y !== undefined
    let bestE = null, bestSeg = 0, bestT = 0, bestPx = 0, bestPz = 0, bestPy = 0, bestLift = 0
    let bestDx = 0, bestDz = 0, bestL2 = 0, bd2 = reach * reach
    for (let i = -r; i <= r; i++) {
      const gcx = cx + i, xMin = gcx * CELL, xMax = xMin + CELL
      const cdx = x < xMin ? xMin - x : x > xMax ? x - xMax : 0
      const cdx2 = cdx * cdx
      if (cdx2 > bd2 + 1e-6) continue
      const rowKey = (gcx + 32768) * 65536 + 32768
      for (let j = -r; j <= r; j++) {
        const gcz = cz + j, zMin = gcz * CELL, zMax = zMin + CELL
        const cdz = z < zMin ? zMin - z : z > zMax ? z - zMax : 0
        if (cdx2 + cdz * cdz > bd2 + 1e-6) continue
        const c = grid.get(rowKey + gcz)
        if (!c) continue
        const roads = c.roads
        for (let m = 0, len = roads.length; m < len; m++) {
          const item = roads[m], e = item.e
          if (filter && !filter(e)) continue
          const s = item.i, p = e.pts, k = 2 * s,
            ax = p[k], az = p[k + 1],
            dx = p[k + 2] - ax, dz = p[k + 3] - az,
            l2 = dx * dx + dz * dz,
            raw = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0,
            t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw,
            px = ax + dx * t, pz = az + dz * t,
            ex = x - px, ez = z - pz,
            d2 = ex * ex + ez * ez
          if (d2 >= bd2) continue
          let py = 0, lift = 0
          if (checkY) {
            lift = e.lift ? e.lift[s] + (e.lift[s + 1] - e.lift[s]) * t : 0
            py = this.roadY(e, s, t, px, pz)
            if (abs(py - y) > 4) continue
          }
          bd2 = d2
          bestE = e; bestSeg = s; bestT = t
          bestPx = px; bestPz = pz; bestPy = py; bestLift = lift
          bestDx = dx; bestDz = dz; bestL2 = l2
        }
      }
    }
    if (!bestE) return null
    if (!checkY) {
      bestLift = bestE.lift ? bestE.lift[bestSeg] + (bestE.lift[bestSeg + 1] - bestE.lift[bestSeg]) * bestT : 0
      bestPy = this.roadY(bestE, bestSeg, bestT, bestPx, bestPz)
    }
    return {
      e: bestE, seg: bestSeg, t: bestT, x: bestPx, z: bestPz, y: bestPy, lift: bestLift,
      d: sqrt(bd2), s: bestE.cum[bestSeg] + sqrt(bestL2) * bestT, h: atan2(bestDx, -bestDz),
    }
  }
  // The nearest road that runs along heading h (a one-way only its own way), or the nearest of any when none
  // does: where two streets cross on different levels, the one a car heading that way is on.
  roadAlong(x, z, h, reach = 15, filter) {
    const tried = new Set()
    for (let k = 0; k < 6; k++) {
      const r = this.nearestRoad(x, z, reach, (e) => !tried.has(e) && (!filter || filter(e)))
      if (!r) break
      const c = cos(r.h - h)
      if (r.e.flags & F.oneway ? c > 0.7 : abs(c) > 0.7) return r
      tried.add(r.e)
    }
    return this.nearestRoad(x, z, reach, filter)
  }
  // 0 when on the carriageway, otherwise metres beyond its edge (Infinity when no road is near).
  offRoad(x, z, y) {
    const cx = floor(x / CELL), cz = floor(z / CELL), grid = this.grid, checkY = y !== undefined
    let best = Infinity, gy = NaN
    for (let i = -1; i <= 1; i++) {
      const rowKey = (cx + i + 32768) * 65536 + 32768
      for (let j = -1; j <= 1; j++) {
        const c = grid.get(rowKey + cz + j)
        if (!c) continue
        const roads = c.roads
        for (let m = 0, len = roads.length; m < len; m++) {
          const item = roads[m], e = item.e, s = item.i, p = e.pts, k = 2 * s,
            ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az,
            l2 = dx * dx + dz * dz,
            raw = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0,
            t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw,
            ex = x - ax - dx * t, ez = z - az - dz * t,
            d2 = ex * ex + ez * ez, pad = e.width * 0.5 + 1
          if (best !== Infinity) {
            const lim = best + pad
            if (lim >= 0 && d2 >= lim * lim) continue
          }
          const d = sqrt(d2) - pad
          if (d >= best) continue
          if (checkY) {
            // A deck overhead, or a street far below, is not the surface being driven on.
            if (e.lift) {
              if (abs(this.roadY(e, s, t, x, z) - y) > 3) continue
            } else {
              if (gy !== gy) gy = this.terrain.height(x, z)
              if (y - gy > 3) continue
            }
          }
          if (d <= 0) return 0
          best = d
        }
      }
    }
    return best > 0 ? best : 0
  }
  inWater(x, z) {
    const c = this.cell(floor(x / CELL), floor(z / CELL))
    if (!c) return false
    const water = c.water
    for (let m = 0, len = water.length; m < len; m++) {
      const a = water[m]
      if (!inside(a.pts, x, z)) continue
      let inHole = false
      const holes = a.holes
      for (let h = 0, hlen = holes.length; h < hlen; h++) if (inside(holes[h], x, z)) { inHole = true; break }
      if (!inHole) return true
    }
    return false
  }
  inBuilding(x, z, fallen = false) {
    const c = this.cell(floor(x / CELL), floor(z / CELL))
    if (!c) return null
    let last = null
    const walls = c.walls
    for (let m = 0, len = walls.length; m < len; m++) {
      const b = walls[m].building
      if (b === last || b.down !== fallen) continue
      last = b
      if (!inside(b.pts, x, z)) continue
      let inHole = false
      const holes = b.holes
      for (let h = 0, hlen = holes.length; h < hlen; h++) if (inside(holes[h], x, z)) { inHole = true; break }
      if (!inHole) return b
    }
    const big = c.big
    for (let m = 0, len = big.length; m < len; m++) {
      const b = big[m]
      if (b.down !== fallen || !inside(b.pts, x, z)) continue
      let inHole = false
      const holes = b.holes
      for (let h = 0, hlen = holes.length; h < hlen; h++) if (inside(holes[h], x, z)) { inHole = true; break }
      if (!inHole) return b
    }
    return null
  }
  onPlot(x, z, pad = 0) {
    for (const p of this.plots) {
      const dx = x - p.x, dz = z - p.z
      if (abs(dx) > 40 || abs(dz) > 40) continue
      const c = cos(p.h), s = sin(p.h), deep = dx * c + dz * s
      if (abs(dz * c - dx * s) < p.wide / 2 + pad && deep > -2.4 - pad && deep < p.deep + pad) return p
    }
    return null
  }
  // The walls of the plots of this tile. They are drawn elsewhere (propertyprops.js), so the tile's own list of buildings,
  // which is what city.js draws, does not get them. p.way is the gate: down lets a car through.
  settle(tile, touch) {
    for (const p of this.plots) {
      if (floor(p.x / TILE) !== tile.tx || floor(-p.z / TILE) !== tile.ty) continue
      const c = cos(p.h), s = sin(p.h), g = this.terrain.height(p.x, p.z)
      const file = ([x0, x1, z0, z1, h], down) => {
        const pts = new Float32Array([x0, z0, x1, z0, x1, z1, x0, z1].flatMap((_, i, q) => (i % 2 ? [] : [p.x - s * q[i] - c * q[i + 1], p.z + c * q[i] - s * q[i + 1]])))
        const b = { tile, key: 'plot:' + p.id, h: h + 1, base: 0, src: -1, kind: 0, name: '', pts, holes: [], g: g - 1, low: g - 1, down, harm: 0, made: 'home' }
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, w = { x0: pts[2 * i], z0: pts[2 * i + 1], x1: pts[2 * j], z1: pts[2 * j + 1], tile, building: b }; touch(w.x0, w.z0, w.x1, w.z1, 'walls', w) }
        return b
      }
      for (const r of p.solid) file(r, false)
      p.way = p.gate ? file(p.gate, !!p.open) : null
    }
  }
  // ---- generated scenery that a car can hit ---------------------------------------------------
  // None of this is map data. Garden walls line residential streets where houses stand back from
  // them, and a mapped road tunnel gets side walls and a roof. Each piece is a thin building, so
  // it is drawn, blocks a car and (garden walls only) falls like any other small structure.
  enclose(tile, touch = this.toucher(tile)) {
    if (tile.enclosed) return
    tile.enclosed = true
    this.settle(tile, touch)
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
            if (hypot(x - ax - dx * t, z - az - dz * t) < e.full / 2 + pad) return true
          }
        }
      return false
    }
    // The same for a whole wall of n points, between its corners too and on its own street: inside a sharp
    // bend, which comes round to it again.
    const seen = new Set()
    const crosses = (line, n, pad) => {
      seen.clear()
      const near = (x, z, ax, az, dx, dz, l2, r) => { const t = l2 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0; return hypot(x - ax - dx * t, z - az - dz * t) < r }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let i = 0; i < n; i++) { x0 = min(x0, line[2 * i]); x1 = max(x1, line[2 * i]); z0 = min(z0, line[2 * i + 1]); z1 = max(z1, line[2 * i + 1]) }
      for (let cx = floor((x0 - 14) / CELL); cx <= floor((x1 + 14) / CELL); cx++)
        for (let cz = floor((z0 - 14) / CELL); cz <= floor((z1 + 14) / CELL); cz++)
          for (const s of this.cell(cx, cz)?.roads ?? []) {
            if (seen.has(s)) continue
            seen.add(s)
            const { e, i: k } = s
            if (e.lift && min(e.lift[k], e.lift[k + 1]) > 3) continue
            const q = e.pts, ax = q[2 * k], az = q[2 * k + 1], bx = q[2 * k + 2], bz = q[2 * k + 3], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, r = e.full / 2 + pad
            if (min(ax, bx) - r > x1 || max(ax, bx) + r < x0 || min(az, bz) - r > z1 || max(az, bz) + r < z0) continue
            for (let i = 0; i < n; i++) {
              const x = line[2 * i], z = line[2 * i + 1]
              if (near(x, z, ax, az, dx, dz, l2, r)) return true
              if (i === n - 1) continue
              const ux = line[2 * i + 2] - x, uz = line[2 * i + 3] - z, u2 = ux * ux + uz * uz
              if (near(ax, az, x, z, ux, uz, u2, r) || near(bx, bz, x, z, ux, uz, u2, r)) return true
              const d = ux * dz - uz * dx, t = ((ax - x) * dz - (az - z) * dx) / d, v = ((ax - x) * uz - (az - z) * ux) / d
              if (d && t > 0 && t < 1 && v > 0 && v < 1) return true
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
      const off = e.full / 2 + 3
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
          // Not across a shopfront (traders.js).
          if (tile.fronts?.some((f) => {
            const x = line[0], z = line[1], dx = line[2 * n - 2] - x, dz = line[2 * n - 1] - z, t = clamp(((f.x - x) * dx + (f.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1)
            return hypot(f.x - x - dx * t, f.z - z - dz * t) < f.r
          })) continue
          let mine = false
          for (let t = 0; t <= 1 && !mine && this.plots.length; t += 0.1) mine = !!this.onPlot(line[0] + (line[2 * n - 2] - line[0]) * t, line[1] + (line[2 * n - 1] - line[1]) * t, 1)
          if (mine) continue
          if (this.blocked(line[0], line[1], line[2 * n - 2], line[2 * n - 1], 2.2, false)) continue
          if (this.mapped?.covers(line[0], line[1], line[2 * n - 2], line[2 * n - 1])) continue
          if (crosses(line, n, 1.4)) continue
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
    const cx = floor(x / CELL), cz = floor(z / CELL), grid = this.grid
    // Along a deck its own surface counts. The rounded cap at a joint only fills the wedge that
    // neither neighbouring stretch covers, so it is used when nothing else is found.
    let found = 0, flat = null
    let hasCap = false, capY = 0, capE = null, capLift = 0, capMargin = 0, capPx = 0, capPz = 0
    for (let i = -1; i <= 1; i++) {
      const rowKey = (cx + i + 32768) * 65536 + 32768
      for (let j = -1; j <= 1; j++) {
        const c = grid.get(rowKey + cz + j)
        if (!c) continue
        const decks = c.decks
        if (decks.length) {
          for (let m = 0, len = decks.length; m < len; m++) {
            const item = decks[m], e = item.e, s = item.i, p = e.pts, k = 2 * s
            const ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az
            const l2 = dx * dx + dz * dz, raw = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0
            const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw
            const px = ax + dx * t, pz = az + dz * t, ex = x - px, ez = z - pz
            const maxR = e.width * 0.5 + 0.4, d2 = ex * ex + ez * ez
            if (d2 > maxR * maxR) continue
            const margin = maxR - sqrt(d2)
            const lift = e.lift[s] + (e.lift[s + 1] - e.lift[s]) * t, top = this.roadY(e, s, t, x, z)
            if (lift <= 0 && raw === t) flat = e
            if (lift <= 0 || top > y + 0.7) continue
            if (raw !== t) {
              // Of the caps at this level the one whose joint is nearest: measured from a joint further back, the
              // car seemed to be over the edge, and an invisible parapet stopped it dead in its lane.
              const nearer = abs(top - capY) < 0.8 ? margin > capMargin : y < Infinity ? abs(top - y) < abs(capY - y) : top > capY
              if (!hasCap || nearer) { hasCap = true; capY = top; capE = e; capLift = lift; capMargin = margin; capPx = px; capPz = pz }
              continue
            }
            const o = DECKS[found] ?? (DECKS[found] = { top: 0, e: null, lift: 0, margin: 0, px: 0, pz: 0 })
            found++
            o.top = top; o.e = e; o.lift = lift; o.margin = margin; o.px = px; o.pz = pz
          }
        }
        // A roof over a road tunnel. The wheel still stands on the street under it; what the roof
        // gives is cover, for the air unit looking down (see Pursuit.update).
        const roofs = c.roofs
        if (roofs.length) {
          for (let m = 0, len = roofs.length; m < len; m++) {
            const r = roofs[m]
            if (inside(r.pts, x, z) && (out.cover === null || r.top < out.cover)) out.cover = r.top
          }
        }
      }
    }
    if (found) {
      // Where a ramp and a carriageway overlap at two heights, the car stays on the one it is driving on:
      // the nearest to its own height, leaning to the one it is well inside of. (Asked from above, y
      // infinite, the highest.) Taking the highest within reach threw cars 0.7 m up as a ramp came down to
      // meet their lane, and dropped them again where it left.
      let best = DECKS[0], least = Infinity
      for (let k = 0; k < found; k++) {
        const o = DECKS[k], cost = y < Infinity ? abs(o.top - y) - 0.12 * min(o.margin, 2.5) : -o.top
        if (cost < least) { least = cost; best = o }
      }
      // Leaving a wide road down a ramp that already dips below its edge: the ramp under the car carries it, for
      // no parapet is drawn there (world.js deckJoined). Without this the road's own edge stopped the car.
      if (best.margin < 1 && y < Infinity) {
        let under = null
        for (let k = 0; k < found; k++) {
          const o = DECKS[k]
          if (o.margin >= 1 && best.top - o.top < 0.95 && o.top < best.top && (!under || o.top > under.top)) under = o
        }
        if (under) best = under
      }
      out.y = best.top > g ? best.top : g
      out.lift = best.lift
      let room = best
      // Decks that meet at this level act as one surface: the edge is that of the roomier one.
      for (let k = 0; k < found; k++) if (DECKS[k].margin > room.margin && abs(DECKS[k].top - best.top) < 0.6) room = DECKS[k]
      out.e = room.e; out.margin = room.margin; out.px = room.px; out.pz = room.pz
    }
    // On the same street where it is back down on the ground, no cap of a raised joint further along holds a car up.
    if (hasCap && !out.e && (flat === capE || this.grounded(capE, x, z))) hasCap = false
    // On the outside of a bend only the cap is under the car: it holds, rather than a deck a storey below.
    if (hasCap && out.e && capY > out.y + 0.6 && abs(capY - y) < abs(out.y - y)) out.e = null
    if (hasCap && !out.e) { out.y = capY > g ? capY : g; out.e = capE; out.lift = capLift; out.margin = capMargin; out.px = capPx; out.pz = capPz }
    else if (hasCap && out.e && capMargin > out.margin && abs(capY - out.y) < 0.6) out.margin = capMargin
    if (y - g > 2 && y < Infinity) {
      const b = this.inBuilding(x, z)
      if (b && b.base < 2.5) {
        const top = b.g + b.h
        if (top <= y + 0.7 && top > out.y) { out.y = top; out.e = null; out.lift = 0; out.margin = Infinity; out.roof = b }
      }
    }
    return out
  }
  // Whether (x, z) is on a stretch of e that lies on the ground (those are not filed as decks).
  grounded(e, x, z) {
    for (let i = 0; i < e.cum.length - 1; i++) {
      if (e.lift[i] > 0 || e.lift[i + 1] > 0) continue
      const ax = e.pts[2 * i], az = e.pts[2 * i + 1], dx = e.pts[2 * i + 2] - ax, dz = e.pts[2 * i + 3] - az, l2 = dx * dx + dz * dz
      const t = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : -1
      if (t >= 0 && t <= 1 && hypot(x - ax - dx * t, z - az - dz * t) <= e.width / 2) return true
    }
    return false
  }
  // Mark a building as collapsed. Its walls stop blocking and its footprint becomes rubble.
  fell(building) {
    building.down = true
    this.down.add(building.key)
  }
  // Push a circle out of building walls. Returns the strongest closing speed met.
  collide(body, r, restitution = 0.15) {
    const bx = body.x, bz = body.z, by = body.y, hasY = by !== undefined, r2 = r * r
    const cx = floor(bx / CELL), cz = floor(bz / CELL), grid = this.grid
    let hit = 0
    for (let i = -1; i <= 1; i++) {
      const rowKey = (cx + i + 32768) * 65536 + 32768
      for (let j = -1; j <= 1; j++) {
        const c = grid.get(rowKey + cz + j)
        if (!c) continue
        const walls = c.walls
        for (let m = 0, len = walls.length; m < len; m++) {
          const w = walls[m], b = w.building
          if (b.down || (hasY && by > b.g + b.h - 0.4)) continue
          const x0 = w.x0, z0 = w.z0, dx = w.x1 - x0, dz = w.z1 - z0
          const curX = body.x, curZ = body.z
          const l2 = dx * dx + dz * dz
          const raw = l2 ? ((curX - x0) * dx + (curZ - z0) * dz) / l2 : 0
          const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw
          let nx = curX - (x0 + dx * t), nz = curZ - (z0 + dz * t)
          const d2 = nx * nx + nz * nz
          if (d2 >= r2) continue
          const d = sqrt(d2)
          let invL
          if (d < 1e-4) {
            nx = -dz; nz = dx
            invL = 1 / (sqrt(nx * nx + nz * nz) || 1)
          } else invL = 1 / d
          nx *= invL; nz *= invL
          const push = r - d
          body.x = curX + nx * push
          body.z = curZ + nz * push
          const vn = body.vx * nx + body.vz * nz
          if (vn < 0) {
            body.vx -= (1 + restitution) * vn * nx
            body.vz -= (1 + restitution) * vn * nz
            // Scrub along the wall.
            const tx = -nz, tz = nx, vt = body.vx * tx + body.vz * tz, loss = min(abs(vt), -vn * 0.35)
            const s = vt > 0 ? 1 : vt < 0 ? -1 : 0
            body.vx -= s * loss * tx
            body.vz -= s * loss * tz
            if (-vn > hit) { hit = -vn; body.nx = nx; body.nz = nz; body.wall = w }
          }
        }
      }
    }
    return hit
  }
  // True when a wall a car could hide behind (taller than `low`, about 1.6 m), or (cover) a bush of about
  // head height, crosses the sight line. The camera and the scenery generator pass (2.2, false): only
  // buildings, never a garden wall or a bush.
  blocked(x0, z0, x1, z1, low = 1.6, cover = true) {
    const sdx = x1 - x0, sdz = z1 - z0, sl2 = sdx * sdx + sdz * sdz
    const d = sqrt(sl2), steps = max(1, Math.ceil(d / (CELL * 0.7)))
    const stepX = sdx / steps, stepZ = sdz / steps
    const minX = x0 < x1 ? x0 : x1, maxX = x0 > x1 ? x0 : x1
    const minZ = z0 < z1 ? z0 : z1, maxZ = z0 > z1 ? z0 : z1
    const grid = this.grid
    let last = -1
    for (let s = 0; s <= steps; s++) {
      const x = x0 + stepX * s, z = z0 + stepZ * s
      const k = cellKey(floor(x / CELL), floor(z / CELL))
      if (k === last) continue
      last = k
      const c = grid.get(k)
      if (!c) continue
      const walls = c.walls
      for (let m = 0, len = walls.length; m < len; m++) {
        const w = walls[m], b = w.building
        if (b.h <= low || b.down) continue
        const wx0 = w.x0, wz0 = w.z0, wx1 = w.x1, wz1 = w.z1
        if ((wx0 < minX && wx1 < minX) || (wx0 > maxX && wx1 > maxX) || (wz0 < minZ && wz1 < minZ) || (wz0 > maxZ && wz1 > maxZ)) continue
        const wdx = wx1 - wx0, wdz = wz1 - wz0
        const det = sdx * wdz - sdz * wdx
        if (!det) continue
        const qx = wx0 - x0, qz = wz0 - z0
        const t = (qx * wdz - qz * wdx) / det
        if (t <= 0 || t >= 1) continue
        const u = (qx * sdz - qz * sdx) / det
        if (u > 0 && u < 1) return true
      }
      if (cover) {
        const cov = c.cover
        for (let m = 0, len = cov.length; m < len; m++) {
          const b = cov[m]
          if (b.crown || b.h < 1.3) continue
          const r = b.r * 0.85, bx = b.x, bz = b.z
          if (bx + r < minX || bx - r > maxX || bz + r < minZ || bz - r > maxZ) continue
          const raw = sl2 ? ((bx - x0) * sdx + (bz - z0) * sdz) / sl2 : 0
          const t = raw <= 0 ? 0 : raw >= 1 ? 1 : raw
          const px = x0 + sdx * t - bx, pz = z0 + sdz * t - bz
          if (px * px + pz * pz < r * r) return true
        }
      }
    }
    return false
  }
  // Shortest street route between two nodes (A*). Returns a list of { e, dir } or null.
  route(from, to, limit = 6000) {
    if (!from || !to) return null
    // A binary heap on the estimated cost with flat parallel arrays (zero tuple allocations).
    const openF = [], openN = [], openG = [], g = new Map([[from, 0]]), came = new Map()
    const push = (f, node, gv) => {
      let i = openF.length
      openF.push(f); openN.push(node); openG.push(gv)
      while (i > 0) {
        const p = (i - 1) >> 1
        if (openF[p] <= f) break
        openF[i] = openF[p]; openN[i] = openN[p]; openG[i] = openG[p]
        i = p
      }
      openF[i] = f; openN[i] = node; openG[i] = gv
    }
    const invHSpeed = 1 / max(34, this.maxSpeed), toX = to.x, toZ = to.z, nodes = this.nodes
    push(sqrt((from.x - toX) * (from.x - toX) + (from.z - toZ) * (from.z - toZ)) * invHSpeed, from, 0)
    let count = 0
    while (openF.length && count++ < limit) {
      const node = openN[0], gv = openG[0]
      const last = openF.length - 1
      if (last > 0) {
        const lf = openF.pop(), ln = openN.pop(), lg = openG.pop()
        let i = 0
        for (;;) {
          const l = 2 * i + 1, r = l + 1
          let m = i
          if (l < last && openF[l] < lf) m = l
          if (r < last && openF[r] < (m === i ? lf : openF[m])) m = r
          if (m === i) break
          openF[i] = openF[m]; openN[i] = openN[m]; openG[i] = openG[m]
          i = m
        }
        openF[i] = lf; openN[i] = ln; openG[i] = lg
      } else {
        openF.pop(); openN.pop(); openG.pop()
      }
      if (gv !== g.get(node)) continue
      if (node === to) {
        const path = []
        for (let n = to; came.has(n); ) {
          const step = came.get(n)
          path.push(step)
          n = step.from
        }
        path.reverse()
        return path
      }
      const edges = node.edges, key = node.key
      for (let m = 0, len = edges.length; m < len; m++) {
        const e = edges[m], forward = e.a === key
        if (!forward && (e.flags & F.oneway)) continue
        const next = nodes.get(forward ? e.b : e.a)
        if (!next) continue
        const cost = gv + e.len / max(4, e.speed)
        const prev = g.get(next)
        if (prev === undefined || cost < prev) {
          g.set(next, cost)
          came.set(next, { from: node, e, dir: forward ? 1 : -1 })
          const dx = next.x - toX, dz = next.z - toZ
          push(cost + sqrt(dx * dx + dz * dz) * invHSpeed, next, cost)
        }
      }
    }
    return null
  }
  nearestNode(x, z, reach = 80) {
    const r = this.nearestRoad(x, z, reach, (e) => e.kind !== 12)
    if (!r) return null
    const a = this.nodes.get(r.e.a), b = this.nodes.get(r.e.b)
    if (!b) return a
    if (!a) return b
    const dax = a.x - x, daz = a.z - z, dbx = b.x - x, dbz = b.z - z
    return dax * dax + daz * daz < dbx * dbx + dbz * dbz ? a : b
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
import { antics, ignores, crossing, offLine, lateBy, unsteady } from './baddrivers.js'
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
export const ROGUE = { chancer: 0.25, impaired: 0.25, senseless: 0.5, taxi: 0.15 }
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
    // A driver's slip (mistakes.js DRIVER): seconds left of it, which it is, and to which side. born: the id a
    // car was spawned with, kept while the same car drives on from street to street (ids changes at each).
    this.slip = new Float32Array(capacity)
    this.slipKind = new Uint8Array(capacity)
    this.slipSide = new Int8Array(capacity)
    this.born = new Float64Array(capacity)
    // What a senseless driver is up to (baddrivers.js DOING), seconds left of it (or until they try again), the bay it is
    // about, who took it, and how often each was done. late: seconds a drinker still sits at a green robot.
    Object.assign(this, { bad: new Uint8Array(capacity), badT: f(), badS: f(), thief: new Int32Array(capacity), late: f() })
    this.antics = [0, 0, 0, 0, 0, 0]
    this.nextTheft = 0
    this.senseless = 0.04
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
    // The convoy that drives cars off the road: { plough: { x, z, h, width, reach } | null, shove(x, z, y) ->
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
    this.bad[i] = this.badT[i] = this.late[i] = 0
    if (!keep) {
      // A new car: whole. A car driving on into the next street keeps its dents.
      this.harm[i] = 0
      this.dents[i] = null
      this.wrecked[i] = 0
      this.crashed[i] = 0
      this.slip[i] = 0
      this.born[i] = this.serial + 1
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
        this.kind[i] = this.random() < 0.012 * (this.patrols ?? 1) ? 5 : k // patrols: more of them on ground where he is known (precinctlife.js)
        this.tint[i] = floor(this.random() * 12)
        // A driver for every car but a taxi; their pace is a share of the limit (a dawdler 40 in a 120).
        const dv = (this.drv[i] = this.kind[i] === 3 ? null : newDriver(this.random, { impaired: this.drink, slow: this.dawdle, senseless: this.senseless }))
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
    const e = this.edge[i], h = this.h[i], myKind = this.kind[i]
    let total = 0
    const optW = (this._optW ??= []), optE = (this._optE ??= []), optD = (this._optD ??= [])
    optW.length = optE.length = optD.length = 0
    const edges = node.edges, eLen = edges.length
    // Whether this car will take a busway at this junction: already on one, a bus, or a rule-breaker's whim,
    // rolled only where there is a busway to take (so the random stream of every other junction is as it was).
    const dv = this.drv[i], dare = e.kind === BUSWAY || e.busOnly || myKind >= BUS_KINDS ? 1 : myKind === 3 ? ROGUE.taxi : ROGUE[dv?.type] ?? 0
    let busway = dare >= 1
    if (!busway && dare > 0) {
      let hasBusway = false
      for (let m = 0; m < eLen; m++) {
        const o = edges[m]
        if (o !== e && (o.kind === BUSWAY || o.busOnly)) { hasBusway = true; break }
      }
      if (hasBusway && this.random() < dare) busway = true
    }
    for (let m = 0; m < eLen; m++) {
      const o = edges[m]
      if (o === e || o.dead) continue
      const forward = o.a === node.key
      if ((!forward && o.flags & F.oneway) || o.kind === 10 || o.kind === 12 || ((o.kind === BUSWAY || o.busOnly) && !busway)) continue
      if (o.a === o.b) continue
      const p = o.pts, n = p.length
      const oh = forward ? atan2(p[2] - p[0], -(p[3] - p[1])) : atan2(p[n - 4] - p[n - 2], -(p[n - 3] - p[n - 1]))
      const straight = cos(wrap(oh - h))
      if (straight < -0.75) continue
      const sPos = straight > 0 ? straight : 0
      // A busway that is allowed at all weighs like a main road: the driver has made up their mind.
      const w = (0.15 + sPos * sPos * sPos * 3) * ((o.kind === BUSWAY || o.busOnly ? WEIGHT[2] : WEIGHT[o.kind]) + 0.2) * (o.name && o.name === e.name ? 2.5 : 1)
      total += w
      optW.push(w); optE.push(o); optD.push(forward ? 1 : -1)
    }
    let r = this.random() * total
    if (!optW.length) return null
    for (let m = 0, len = optW.length; m < len; m++) {
      if ((r -= optW[m]) <= 0) return [optW[m], optE[m], optD[m]]
    }
    return [optW[0], optE[0], optD[0]]
  }
  green(node, h) {
    const code = signal(node, h, this.time, this.signalMode)
    return code === 'go' || code === 'green'
  }
  // The hour turned (rhythm.js): cars out of the player's sight change hands, so that the night has its drinkers
  // at once and not only when enough of the evening's cars have driven off the map.
  shift(px, pz) {
    const was = this.drank ?? this.drink, now = this.drink
    this.drank = now
    if (now === was) return
    const turn = now > was ? (now - was) / (1 - was) : 1 - now / was
    for (let i = 0; i < this.n; i++) {
      const dv = this.drv[i]
      if (!dv || this.bad[i] || this.state[i] || !this.edge[i] || hypot(this.x[i] - px, this.z[i] - pz) < 250) continue
      if ((dv.wild === 1) === now > was || (now > was && dv.wild) || this.random() >= turn) continue
      const d = (this.drv[i] = newDriver(this.random, { impaired: now > was ? 1 : 0, slow: this.dawdle, senseless: this.senseless }))
      this.pace[i] = d.pace * PACE[this.kind[i]]
    }
  }
  update(dt, player, env = {}) {
    this.time += dt
    if (this.drink !== this.drank) this.shift(player?.x ?? 0, player?.z ?? 0)
    const { city, x: xArr, y: yArr, z: zArr, h: hArr, v: vArr, s: sArr, off: offArr, vx: vxArr, vz: vzArr } = this
    const { spin: spinArr, timer: timerArr, pace: paceArr, dare: dareArr, halt: haltArr, hold: holdArr, due: dueArr, stuck: stuckArr } = this
    const { verge: vergeArr, vergeSide: vsArr, kind: kindArr, dir: dirArr, lane: laneArr, state: stateArr, sig: sigArr, crashed: crashedArr, ids: idsArr } = this
    const { edge: edgeArr, drv: drvArr, plan: planArr, ahead: aheadArr, stops, honks } = this
    const { slip: slipArr, slipKind: skArr, slipSide: ssArr } = this
    const px = player?.x ?? 0, pz = player?.z ?? 0, py = player?.y, hasPlayer = !!player
    // Where the player is looking (their travel heading when moving): spawns are kept out of it.
    const pvx = player?.vx ?? 0, pvz = player?.vz ?? 0
    const ph = player && pvx * pvx + pvz * pvz > 9 ? atan2(pvx, -pvz) : player?.h
    const slow = env.grip !== undefined ? 0.72 + 0.28 * env.grip : 1
    let respawn = 12
    const loose = (this._loose ??= { x: 0, z: 0, y: 0, vx: 0, vz: 0 })
    const moveArg = (this._moveArg ??= { from: 0, to: 0 })
    const mishapEnv = (this._mishapEnv ??= { night: 0, wet: 0, speed: 0, busy: 0, random: this.random })
    mishapEnv.night = this.night; mishapEnv.wet = this.wet; mishapEnv.busy = min(1, this.n / max(1, xArr.length)); mishapEnv.random = this.random
    const yld = this.yieldTo, yldSin = yld ? sin(yld.h) : 0, yldCos = yld ? cos(yld.h) : 0
    const pl = this.plough?.plough
    const hasStops = stops.length > 0, mappedHumps = city.mapped?.humps, closedFn = this.closed
    const nodes = city.nodes
    // Cars far from the player move in longer, less frequent steps.
    const step = dt, turn = (this.turn = ((this.turn ?? 0) + 1) % 3)
    for (let i = 0, n = this.n; i < n; i++) {
      const e = edgeArr[i]
      const xi = xArr[i], zi = zArr[i]
      const far = abs(xi - px) > 420 || abs(zi - pz) > 420
      if (far && i % 3 !== turn && e && !e.dead) continue
      const dt = far ? step * 3 : step
      this._dt = dt
      if (stateArr[i]) {
        // Knocked loose: slide, spin, hit walls, rest, then return to the flow elsewhere.
        const vxi = vxArr[i], vzi = vzArr[i], sp2 = vxi * vxi + vzi * vzi
        const sp = sqrt(sp2)
        if (sp > 0.05) {
          const drop = min(sp, 7 * dt) / sp
          const nvx = vxi - vxi * drop, nvz = vzi - vzi * drop
          loose.x = xi + nvx * dt; loose.z = zi + nvz * dt; loose.y = yArr[i]; loose.vx = nvx; loose.vz = nvz
          city.collide(loose, 1, 0.25)
          xArr[i] = loose.x; zArr[i] = loose.z; vxArr[i] = loose.vx; vzArr[i] = loose.vz
          // Knocked off a deck, it drops to whatever is below.
          yArr[i] = max(city.surface(loose.x, loose.z, yArr[i], SUP).y, yArr[i] - 14 * dt)
          hArr[i] += spinArr[i] * dt
          spinArr[i] *= exp(-dt * 1.4)
        }
        vArr[i] = sp
        if ((timerArr[i] -= dt) < 0) {
          const dxp = xArr[i] - px, dzp = zArr[i] - pz
          if (dxp * dxp + dzp * dzp > 8100 && respawn-- > 0) this.spawn(i, px, pz, ph)
        }
        continue
      }
      if (!e || e.dead) {
        if (respawn-- > 0) this.spawn(i, px, pz, ph)
        continue
      }
      const d = dirArr[i], s = sArr[i], v = vArr[i], k = kindArr[i], lenK = trafficLength[k]
      const left = d > 0 ? e.len - s : s
      const dv = drvArr[i]
      // A dawdler crawls on the freeway and the main roads; in town everyone is held to about the limit.
      let want = e.speed * (dv?.type === 'dawdler' && e.kind > 3 ? 0.85 * PACE[k] : paceArr[i]) * slow
      const taxi = k === 3, dare = dareArr[i]
      // Crashed on its own: stopped in its lane, hazards on, until the tow (crashed counts down).
      if (crashedArr[i] > 0) {
        crashedArr[i] -= dt
        vArr[i] = 0
        sigArr[i] = 0
        if (crashedArr[i] <= 0) crashedArr[i] = 0
        else continue
      }
      const hi = hArr[i], fx = sin(hi), fz = -cos(hi)
      // Speed humps and raised tables ahead (barriers.js, from OpenStreetMap): most drivers cross at
      // about 25 km/h and brake gently for them; a bold taxi takes them faster. Only near the player.
      if (!e.lift && e.kind >= 2 && mappedHumps && abs(xi - px) < 250 && abs(zi - pz) < 250) {
        const cross = taxi ? 7 + 4 * dare : 6.5 + 1.5 * paceArr[i]
        const humps = city.mapped.humps(xi, zi, 32)
        for (let m = 0, hlen = humps.length; m < hlen; m++) {
          const u = humps[m], ax = u.x - xi, az = u.z - zi, ah = ax * fx + az * fz
          if (ah < -2 || abs(ax * fz - az * fx) > u.w * 0.5 + 1) continue
          want = min(want, sqrt(cross * cross + 2 * 2.8 * max(0, ah - 2)))
        }
      }
      // Leader on the same street and lane.
      let gap = Infinity, follow = Infinity, lead = -1, lg = Infinity
      const myLane = laneArr[i], eCars = e.cars, eCarsLen = eCars.length
      for (let m = 0; m < eCarsLen; m++) {
        const j = eCars[m]
        if (j === i || dirArr[j] !== d || laneArr[j] !== myLane || stateArr[j]) continue
        const g = (sArr[j] - s) * d
        if (g > 0 && g < lg) { lg = g - (trafficLength[kindArr[j]] + lenK) * 0.5; lead = j }
      }
      if (taxi) follow = lg
      else gap = lg
      const lanesHere = this.lanes(e)
      // A taxi stuck behind a slower car on a street with more lanes this way takes another one,
      // into a gap other drivers would not.
      if (taxi && lead >= 0 && lg < 22 && vArr[lead] < want - 2.5 && holdArr[i] <= 0 && haltArr[i] < 0 && lanesHere > 1) {
        for (let side = -1; side <= 1; side += 2) {
          const lane = myLane + side
          if (lane < 0 || lane >= lanesHere) continue
          let free = true
          for (let m = 0; m < eCarsLen; m++) {
            const j = eCars[m]
            if (j === i || dirArr[j] !== d || laneArr[j] !== lane) continue
            const g = (sArr[j] - s) * d
            if (g > -7 - 0.4 * vArr[j] && g < 16) { free = false; break }
          }
          if (free) { laneArr[i] = lane; follow = Infinity; lead = -1; break }
        }
      }
      // Everyone else stuck behind a slower car moves over too, indicating first if they bother.
      // No sense at all, or robbed of a bay by one of those (baddrivers.js). A drinker's speed comes and goes.
      const wild = dv?.wild ?? 0
      let stunt = null
      if (wild === 1) want *= unsteady(dv, this.time)
      if (wild === 2 || this.bad[i]) {
        const c = (this._antics ??= { want: 0, left: 0, lanes: 1, lead: -1, lg: 0, player: null })
        c.want = want; c.left = left; c.lanes = lanesHere; c.lead = lead; c.lg = lg; c.player = player ?? null
        stunt = antics(this, i, dt, c)
        if (stunt) { want = stunt.want; if (laneArr[i] !== myLane) gap = follow = Infinity }
      }
      if (dv && !stunt && !planArr[i] && lead >= 0 && lg < 25 && vArr[lead] < want - 3 && lanesHere > 1 && vergeArr[i] <= 0) {
        const maxReach = dv.swing > 1 ? 2 : 1
        outer: for (let reach = 1; reach <= maxReach; reach++) {
          for (let side = -1; side <= 1; side += 2) {
            const to = myLane + side * reach
            if (to < 0 || to >= lanesHere) continue
            let free = true
            for (let m = 0; m < eCarsLen; m++) {
              const j = eCars[m]
              if (j === i || dirArr[j] !== d || stateArr[j]) continue
              const lj = laneArr[j]
              if (lj === myLane || ((lj - myLane) * (lj - to) > 0 && lj !== to)) continue
              const g = (sArr[j] - s) * d
              if (g > -9 - 0.5 * vArr[j] && g < 18) { free = false; break }
            }
            if (free) {
              moveArg.from = myLane; moveArg.to = to
              const mv = laneMove(dv, this.random, moveArg)
              mv.k = 0
              planArr[i] = mv
              break outer
            }
          }
        }
      }
      // Coming up to a junction: choose the next street now, and indicate for a turn.
      if (dv && !aheadArr[i] && left < 70 && left > 8) {
        const nd = nodes.get(d > 0 ? e.b : e.a), pick = nd ? this.next(i, nd) : null
        if (pick) {
          aheadArr[i] = pick
          const o = pick[1], q = o.pts, m = q.length, fwd = pick[2] > 0
          const oh = fwd ? atan2(q[2] - q[0], -(q[3] - q[1])) : atan2(q[m - 4] - q[m - 2], -(q[m - 3] - q[m - 1]))
          const bend = wrap(oh - hi), side = abs(bend) < 0.45 ? 0 : bend > 0 ? 1 : -1
          pick[3] = side
          if (side && !planArr[i] && !stunt) {
            const to = lanesHere > 1 ? (side > 0 ? 0 : lanesHere - 1) : laneArr[i]
            moveArg.from = laneArr[i]; moveArg.to = to
            const p = laneMove(dv, this.random, moveArg)
            p.k = 0
            // A turn on a single lane, or from the right lane already: only the indicator.
            if (!p.steps.length && this.random() < dv.signal.chance) { p.signal = side; p.lead = 0 }
            if (p.steps.length || p.signal) planArr[i] = p
          }
        }
      }
      const plan = planArr[i]
      if (plan) {
        sigArr[i] = plan.signal
        if ((plan.lead -= dt) <= 0) {
          if (plan.k < plan.steps.length) {
            laneArr[i] = plan.steps[plan.k]
            if (abs(offArr[i] - this.offset(e, laneArr[i])) < 0.25) plan.k++
          } else if (!aheadArr[i] || left > 70) {
            // Done: the indicator goes off a moment after the move (or after the turn, on the next street).
            if ((plan.after = (plan.after ?? 0.6) - dt) <= 0) { planArr[i] = null; sigArr[i] = 0 }
          }
        }
      } else if (sigArr[i]) sigArr[i] = 0
      // A driver may crash on their own (drivers.js crash): near the player only, where it shows.
      if (dv && v > 3 && abs(xi - px) < 450 && abs(zi - pz) < 450) {
        mishapEnv.speed = v
        const c = mishap(dv, dt, mishapEnv)
        if (c) {
          this.crashes++
          crashedArr[i] = c.hold
          vArr[i] = 0
          if (c.kind === 'rear-end' && lead >= 0 && lg < 12) { crashedArr[lead] = c.hold; vArr[lead] = 0; sigArr[lead] = 0 }
          this.dents[i] = { front: 0.35, rear: 0, left: 0, right: 0, at: { front: 0, rear: 0, left: 0, right: 0 } }
          this.harm[i] = 0.4
          this.lastCrash = { i, kind: c.kind, x: xi, z: zi }
          if (c.kind === 'spin') {
            // Lost it: the car spins out of its lane and stands where it stops until the tow.
            const sk = 0.6 * v
            this.knock(i, fx * sk, fz * sk, (this.random() < 0.5 ? -1 : 1) * (1.5 + this.random()))
            timerArr[i] = c.hold
            continue
          }
          if (c.kind === 'kerb') offArr[i] = e.width * 0.5 - 0.6
          this.pose(i)
          continue
        }
      }
      let playerGap = Infinity
      const maxAhead = 14 + v * 2.2, yi = yArr[i]
      // The player's car and closures ahead in this lane (inlined, zero closure allocation).
      if (hasPlayer && !(abs((py ?? yi) - yi) > 3)) {
        const dx = px - xi, dz = pz - zi, f = dx * fx + dz * fz
        if (f > 0 && f < maxAhead && abs(dx * -fz + dz * fx) < 2) {
          const g = f - 4.6
          if (g < gap) { gap = g; playerGap = gap }
        }
      }
      if (hasStops) {
        for (let m = 0, slen = stops.length; m < slen; m++) {
          const st = stops[m]
          if ((st.y !== undefined && abs(st.y - yi) > 3) || abs(st.x - xi) >= 120 || abs(st.z - zi) >= 120) continue
          const dx = st.x - xi, dz = st.z - zi, f = dx * fx + dz * fz
          if (f > 0 && f < maxAhead && abs(dx * -fz + dz * fx) < st.radius) {
            const g = f - 2.6 - st.radius
            if (g < gap) gap = g
          }
        }
      }
      const node = nodes.get(d > 0 ? e.b : e.a)
      if (node) {
        const ways = node.edges.length
        // A race comes through (racefield.js): its lookouts wave on whoever goes its way and hold the rest at the line.
        // Not on the short pieces between two carriageways: whoever is in the junction clears it.
        const wave = node.wave === undefined ? 0 : e.len < 32 || abs(cos(hi - node.wave)) >= 0.707 ? 1 : -1
        if (wave < 0 && ways > 2) {
          const space = left - min((armFor(node, hi)?.line ?? 8) + lenK * 0.5, e.len * 0.82)
          if (space >= -0.75 && left < 80) {
            if (space + 2.2 < gap) gap = space + 2.2
            if (space < v * dt + 0.04) vArr[i] = 0
          }
        } else if (wave > 0) { if (left < 30) want = min(want, 15) }
        else if (node.signal && ways > 2 && left < 110) {
          const arm = armFor(node, hi)
          const code = signal(node, hi, this.time, this.signalMode)
          const line = min((arm?.line ?? 8) + lenK * 0.5, e.len * 0.82)
          const space = left - line - (wild === 1 ? offLine(dv) : 0)
          let stop = code === 'red' || code === 'hold' || (code === 'amber' && space > v * 0.9)
          // A taxi does not stop for an amber, and a bold one goes through a red it is already close to.
          if (taxi && v > 3 && (code === 'amber' || (code === 'red' && dare > 0.45 && space < v * 1.6))) stop = false
          if (code === 'dark' || code === 'flash') stop = !this.order.mayEnter(node, idsArr[i], this.time, space, v)
          if (stop && wild && (code === 'red' || code === 'amber') && v > 2 && ignores(dv, node)) {
            stop = space < 12 && crossing(this, i, node, hi)
            want = min(want, 11)
          }
          // Drink: the robot is green and nothing happens for a while.
          if (wild === 1) {
            if (stop && v < 1) this.late[i] = lateBy(dv)
            else if (!stop && this.late[i] > 0 && v < 1.5) { this.late[i] -= dt; want = 0; if (this.late[i] <= 0 && honks.length < 8) honks.push({ x: xi, z: zi, kind: 'car' }) }
          }
          // Slips (mistakes.js): one drives through without looking, another sits at the green until somebody hoots.
          if (slipArr[i] > 0) {
            if (skArr[i] === 2) stop = false
            else if (skArr[i] === 1 && !stop && v < 2) {
              const was = slipArr[i]
              slipArr[i] -= dt
              want = 0
              if (was > 1.2 && slipArr[i] <= 1.2 && honks.length < 8) honks.push({ x: xi, z: zi, kind: 'car' })
            }
          }
          if (stop && space >= -0.75) {
            if (space + 2.2 < gap) gap = space + 2.2
            if (space < v * dt + 0.04) vArr[i] = 0
          }
        } else if (ways > 2 && left < 60 && e.kind <= 7) {
          const sArms = stopArms(node)
          if (sArms.length) {
            // A stop sign: come to rest at the line, then cross in order of arrival.
            const arm = armFor(node, hi)
            if (arm && arm.e === e && sArms.includes(arm)) {
              const space = left - min(stopLine(arm) + lenK * 0.5, e.len * 0.82)
              if (node.yields?.has(e)) {
                if (space < 16) want = min(want, 4.5)
                if (space >= -0.75 && space < 6 && this.order.busy(node, idsArr[i], this.time)) {
                  if (space + 2.2 < gap) gap = space + 2.2
                  if (space < v * dt + 0.04) vArr[i] = 0
                }
              } else if (wild === 2) {
                want = min(want, 9)
                if (space < 8 && space >= -0.75 && crossing(this, i, node, hi)) { if (space + 2.2 < gap) gap = space + 2.2 }
              } else if (taxi && dare > 0.25) {
                if (space < 14) want = min(want, 2.5 + 9 * dare)
              } else if (space >= -0.75 && !this.order.mayEnter(node, idsArr[i], this.time, space, v)) {
                if (space + 2.2 < gap) gap = space + 2.2
                if (space < v * dt + 0.04) vArr[i] = 0
              }
            } else if (left < 30) want = min(want, e.kind <= 3 ? 14 : 9)
          } else if (left < 30) want = min(want, e.kind <= 3 ? 12 : 6.5)
        } else if (ways > 2 && left < 30) want = min(want, e.kind <= 3 ? 12 : 6.5)
        else if (ways === 2 && left < 16) want = min(want, 16)
      }
      // Roadworks along the left kerb.
      let aim = this.offset(e, laneArr[i])
      const strip = d > 0 && closedFn ? closedFn(e) : null
      if (strip && s < strip.to + 5 && strip.from - s < 34) {
        const clear = e.width * 0.5 - strip.width - 1.25
        if (aim > clear) {
          const before = strip.from - s
          aim = clear
          want = min(want, sqrt(49 + 6 * max(0, before)))
          if (!(e.flags & F.oneway) && before > 2) {
            const w = min(3.4, e.width / (2 * lanesHere))
            if (1.05 - clear > 0.5 * w - 1.35)
              for (let m = 0; m < eCarsLen; m++) {
                const j = eCars[m]
                if (dirArr[j] < 0 && !stateArr[j] && sArr[j] > s && sArr[j] < strip.to + 22 + vArr[j] * 2.5) {
                  if (before - 1.5 < gap) gap = before - 1.5
                  break
                }
              }
          }
        }
      }
      if (yld) {
        const dx = xi - yld.x, dz = zi - yld.z, ah = dx * yldSin - dz * yldCos
        if (ah > -6 && ah < yld.reach && abs(dx * yldCos + dz * yldSin) < 12 && cos(hi - yld.h) > 0.3) {
          aim = max(aim, e.width * 0.5 - 1.15)
          want = min(want, max(5, v * 0.7))
        }
      }
      if (pl && vergeArr[i] <= 0 && abs(xi - pl.x) < pl.reach + 10 && abs(zi - pl.z) < pl.reach + 10) {
        const to = this.plough.shove(xi, zi, yArr[i])
        if (to) {
          const lf = (to.x - xi) * fz - (to.z - zi) * fx
          vergeArr[i] = 4 + 2 * this.random()
          vsArr[i] = lf >= 0 ? 1 : -1
          this.ploughed++
        }
      }
      if (vergeArr[i] > 0) {
        vergeArr[i] -= dt
        aim = vsArr[i] * (e.width * 0.5 + 2.5)
        want = 0
      }
      if (taxi) {
        const kerb = e.width * 0.5 - 1.15
        if (holdArr[i] > 0) {
          holdArr[i] -= dt
          want = 0
          if (vergeArr[i] <= 0) {
            vArr[i] = 0
            aim = max(aim, kerb)
          }
        } else if (haltArr[i] >= 0) {
          const to = (haltArr[i] - s) * d
          if (vergeArr[i] <= 0) aim = max(aim, kerb)
          if (to <= 0.4 || (to < 3 && v < 1)) {
            haltArr[i] = -1
            holdArr[i] = 3 + 5 * this.random()
            dueArr[i] = 25 + 50 * this.random()
            if (vergeArr[i] <= 0) vArr[i] = 0
            want = 0
            if (hasPlayer && (xi - px) * (xi - px) + (zi - pz) * (zi - pz) < 2025 && honks.length < 8)
              honks.push({ x: xi, z: zi, kind: 'rank' })
          } else want = min(want, sqrt(max(0, 14 * to)))
        } else if (vergeArr[i] <= 0 && (dueArr[i] -= dt) <= 0) {
          const brake = max(9, (v * v) / 14) + 2
          if (e.kind >= 2 && e.kind <= 7 && !(e.flags & (F.bridge | F.tunnel | F.link | F.roundabout)) && v > 4 && left > brake + 25 && (d > 0 ? s : e.len - s) > 15) {
            haltArr[i] = s + d * brake
            laneArr[i] = lanesHere - 1
          } else dueArr[i] = 3
        }
        if (playerGap < 8 && v < 2 && holdArr[i] <= 0) {
          if ((stuckArr[i] += dt) > 1.8) {
            stuckArr[i] = -6
            if (honks.length < 8) honks.push({ x: xi, z: zi, kind: 'angry' })
          }
        } else if (stuckArr[i] > 0) stuckArr[i] = 0
        else if (stuckArr[i] < 0) stuckArr[i] = min(0, stuckArr[i] + dt)
      }
      // The rest of the slips: a drift over the line, a stab at the brakes, an indicator for nothing, a stall.
      if (slipArr[i] > 0) {
        const sk = skArr[i]
        if (sk === 1) { if (v > 2) slipArr[i] = 0 }
        else {
          slipArr[i] -= dt
          if (sk === 4 || sk === 6) want = 0
          else if (sk === 3) aim += ssArr[i] * 1.5
          else if (sk === 5 && !plan) sigArr[i] = ssArr[i]
        }
      }
      const sway = vergeArr[i] > 0 ? 10 : stunt ? stunt.sway : taxi ? 2.6 : plan ? plan.rate : 1.5
      if (stunt && vergeArr[i] <= 0) { aim = stunt.aim; if (stunt.sig) sigArr[i] = stunt.sig }
      else if (dv && dv.weave > 0.1 && vergeArr[i] <= 0) {
        aim += wander(dv, this.time)
        if (wild === 1) {
          // Wide through the turn, and never quite off the road.
          const turnTo = left < 14 ? aheadArr[i]?.[3] ?? 0 : 0
          aim = clamp(aim + turnTo * 1.1, -e.width * 0.5 + 0.3, e.width * 0.5 + 0.2)
        }
      }
      const offBefore = offArr[i]
      if (offBefore !== aim) offArr[i] = offBefore + clamp(aim - offBefore, -sway * dt, sway * dt)
      if (gap < Infinity) want = min(want, sqrt(max(0, 8.4 * (gap - 2.2 - (dv ? dv.headway * v * 0.3 : 0)))))
      if (follow < Infinity) want = min(want, sqrt(max(0, 13 * (follow - 1.1))))
      const near = gap < follow ? gap : follow
      const nv = vArr[i] === 0 && v > 0 ? 0 : v < want ? min(want, v + (taxi ? 3.3 : 2.4) * dt) : max(want, v - (near < 6 ? (taxi ? 11 : 9) : taxi ? 7 : 5) * dt)
      vArr[i] = nv
      let ns = s + nv * dt * d
      if (ns > e.len || ns < 0) {
        const early = aheadArr[i], pick = early && !early[1].dead ? early : node ? this.next(i, node) : null
        if (!pick) {
          if (node && node.edges.length === 1 && !(e.flags & F.oneway) && (xi - px) * (xi - px) + (zi - pz) * (zi - pz) < 810000) {
            dirArr[i] = -d
            aheadArr[i] = null
            offArr[i] = clamp(-offArr[i], -e.width * 0.5 + 0.6, e.width * 0.5 - 0.6)
            ns = clamp(ns, 0, e.len)
          } else {
            if (respawn-- > 0) this.spawn(i, px, pz, ph)
            else vArr[i] = 0
            continue
          }
        } else {
          const over = ns > e.len ? ns - e.len : -ns, bad = this.bad[i], badT = this.badT[i], lane = laneArr[i], off = offArr[i], o = pick[1]
          this.place(i, o, pick[2], pick[2] > 0 ? over : o.len - over, undefined, undefined, 1)
          // Out over the line where the street only carries on in another piece: still out there.
          if ((bad === 1 || bad === 2) && node.edges.length === 2 && !o.lift && o.kind === e.kind && this.lanes(o) === lanesHere && o.flags % 2 === e.flags % 2) {
            this.bad[i] = bad; this.badT[i] = badT; laneArr[i] = lane
            offArr[i] = clamp(off, -o.width * 0.5 - 0.45, o.width * 0.5 + 0.45)
            this.pose(i)
          }
          continue
        }
      }
      sArr[i] = ns
      this.pose(i)
      const lat = dt > 0 ? (offArr[i] - offBefore) / dt : 0
      const target = hArr[i] + clamp(atan2(lat, max(2.5, nv)), -0.22, 0.22)
      hArr[i] = hi + clamp(wrap(target - hi), -2.4 * dt, 2.4 * dt)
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
        const scr = (this._scraped ??= { side: '', harm: 0 })
        scr.side = sc.side; scr.harm = (this.scraped ? this.scraped.harm : 0) + h
        this.scraped = scr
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
const COVER = SIGHT.cover // how close a unit is that knows he is there without seeing him, once it goes by what it sees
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
    // search.js: what the units know is what they have seen. Without it they always know where the car is.
    this.search = null
    this.plays = null // plays.js: units that work together. Without it each drives for itself
    this.sight = 1 // how far they see, as a share: less in a street without lights, and in mist
    this.grounded = false // a thunderstorm: no air unit takes off, and one that is up goes home
    this.slips = null // mistakes.js: the units err (wide, locked up, spun, stalled, the wrong street)
    this.night = 0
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
    this.grudge = 0 // from this many stars the recovery firm joins in, taken car or not (0: it has no quarrel with him)
    this.holds = 0 // spike strips the tyres will still shrug off
    this.away = 0 // seconds that nobody takes the place of a unit gone after somebody else (lure)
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
    this.unseen = this.held = this.blind = this.jammed = this.away = 0
    this.crashGrace = 0
    this.seen = false
    this.busted = false
    this.search?.reset()
    this.plays?.reset()
    this.block = this.stinger = null
    this.blockIn = 12
    this.stingIn = 15
    this.air.on = this.air.military = false
    this.air.rest = 0
    this.news.length = 0
    this.firmIn = 6
  }
  // A unit goes after somebody else. It is out of this chase, and for so many seconds nobody takes its place.
  lure(u, seconds = 45) {
    const i = this.units.indexOf(u)
    if (i < 0) return false
    this.units.splice(i, 1)
    this.away = seconds
    return true
  }
  // Their tracker has lost him: the recovery firm's bakkies turn away, and no other comes for so many seconds.
  unhook(seconds) {
    let n = 0
    for (let i = this.units.length - 1; i >= 0; i--) if (this.units[i].firm === 'recovery') { this.units.splice(i, 1); n++ }
    if (n || this.taken) this.firmIn = max(this.firmIn, seconds)
    return n
  }
  // Which firm would send a bakkie now, or null.
  firm(player) {
    if (this.civil || this.heat < 1) return null
    let hasRec = false, hasResp = false
    for (let i = 0, n = this.units.length; i < n; i++) {
      const f = this.units[i].firm
      if (f === 'recovery') hasRec = true
      else if (f === 'response') hasResp = true
    }
    if ((this.taken || (this.grudge > 0 && this.heat >= this.grudge)) && !hasRec) return 'recovery'
    if (this.heat >= 2 && !hasResp) {
      if (this.heat >= 7) return 'response'
      const r = this.city.nearestRoad(player.x, player.z, 25, undefined, player.y)
      if (r && (r.e.kind === 6 || r.e.kind === 7)) return 'response'
    }
    return null
  }
  // The kind of car the plan for this many stars still lacks, or null.
  next() {
    const have = (this._have ??= {})
    for (const key in have) have[key] = 0
    for (let i = 0, n = this.units.length; i < n; i++) {
      const u = this.units[i]
      if (u.role !== 3 && !u.firm) have[u.kind] = (have[u.kind] ?? 0) + 1
    }
    const plan = PLAN[min(TOP, floor(this.heat))]
    for (let i = 0, n = plan.length; i < n; i++) {
      const k = plan[i]
      if (have[k] > 0) have[k]--
      else return k
    }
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
    const r = city.nearestRoad(player.x, player.z, 30, (e) => e.kind < 8, player.y)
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
    // On the street itself, not a bridge that happens to pass over it.
    const r = city.nearestRoad(at.x, at.z, 6, (e) => e === at.e)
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
    if (!this.strip(player, 110 + this.random() * 40)) return false
    this.news.push('stinger')
    return true
  }
  strip(player, distance) {
    const at = this.ahead(player, distance)
    if (!at || at.lift > 0.3 || at.e.flags & (F.bridge | F.link | F.roundabout) || at.e.width < 5) return null
    const r = this.city.nearestRoad(at.x, at.z, 6, (e) => e === at.e)
    if (!r) return null
    const w = at.e.width, off = (this.random() < 0.5 ? -1 : 1) * w * 0.2
    this.stinger = { x: at.x + cos(at.h) * off, z: at.z + sin(at.h) * off, y: r.y, h: at.h, half: w * 0.3, age: 0, hit: false }
    return this.stinger
  }
  // Over a strip: how long the tyres are flat, and the news of it.
  spiked(player, spec) {
    const holds = this.holds > 0
    if (holds) this.holds--
    player.flat = holds ? 0 : FLAT[spec?.casing ?? 0] ?? 26
    this.news.push(player.flat ? 'spiked' : 'spikes-held')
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
      this.search?.idle(this.heat)
      if (this.plays?.live) this.plays.reset()
      this.meter = 0
      this.seen = false
      this.jammed = this.heat > 0 ? max(0, this.jammed - dt) : 0
      this.blind = this.heat > 0 ? max(0, this.blind - dt) : 0
      this.crashGrace = this.heat > 0 ? max(0, this.crashGrace - dt) : 0
      this.block = this.stinger = null
      if (air.on) { air.on = air.military = false; this.news.push('air-off') }
      const units = this.units
      if (units.length) {
        let w = 0
        for (let i = 0, n = units.length; i < n; i++) {
          const u = units[i], dx = u.car.x - player.x, dz = u.car.z - player.z
          if (u.role !== 3 && dx * dx + dz * dz < 67600) {
            units[w++] = u
            const k = u.input
            k.gas = 0; k.brake = u.car.speed > 1 ? 0.6 : 0; k.dir = 0; k.hand = u.car.speed <= 1
            drive(u.car, k, unit, env, city)
          }
        }
        units.length = w
      }
      this.updateWrecks(dt, player)
      return
    }
    const units = this.units
    const countChasing = () => {
      let c = 0
      for (let i = 0, n = units.length; i < n; i++) if (units[i].role !== 3 && !units[i].firm) c++
      return c
    }
    // Reinforcements only arrive while the player is still being followed and radio is not jammed.
    const jammed = this.jammed > 0
    if (jammed) this.jammed = max(0, this.jammed - dt)
    if (this.civil) while (!jammed && countChasing() < level && this.unseen < 4 && this.spawn(player));
    else {
      const plan = PLAN[level]
      let ch = countChasing()
      if (this.away > 0) this.away -= dt
      for (let k; !jammed && this.unseen < 4 && ch < plan.length + (this.away > 0 ? -1 : 2) && (k = this.next()) && this.spawn(player, null, k); ch++);
      // A car the plan no longer needs peels away once it is well out of the way.
      if (ch > plan.length) {
        const spare = (this._spare ??= {})
        for (const key in spare) spare[key] = 0
        for (let i = 0, n = units.length; i < n; i++) {
          const u = units[i]
          if (u.role !== 3 && !u.firm) spare[u.kind] = (spare[u.kind] ?? 0) + 1
        }
        for (let i = 0, n = plan.length; i < n; i++) spare[plan[i]]--
        for (let i = 0, n = units.length; i < n; i++) {
          const u = units[i]
          if (u.role !== 3 && !u.firm && spare[u.kind] > 0) {
            const dx = u.car.x - player.x, dz = u.car.z - player.z
            if (dx * dx + dz * dz > 40000) { u.gone = true; break }
          }
        }
      }
    }
    if (!jammed && (this.firmIn -= dt) <= 0) {
      const firm = this.unseen < 4 ? this.firm(player) : null
      this.firmIn = firm && this.spawn(player, firm) ? 25 : 3
    }
    // The units drive the player's car without its armour and casing.
    this.armour = spec?.armour ?? 0
    if (this.blind > 0) this.blind = max(0, this.blind - dt)
    const isHidden = !!player.hidden, isBlind = this.blind > 0
    const search = this.search, hunting = !!search && search.hunting
    const near = search ? COVER : isHidden ? 45 : isBlind ? 20 : 45
    const grip = env.grip ?? 1, sqrtGrip = sqrt(grip), specTop = spec?.top ?? Infinity
    let unitSpec = this._unitSpec
    if (!unitSpec) unitSpec = this._unitSpec = { ...unit }
    else Object.assign(unitSpec, unit)
    const baseTop = unit.top, baseAcc = unit.acc
    let seen = false, close = false, routed = 0, described = false
    const plays = this.plays
    plays?.step(dt, player, this)
    const px = player.x, pz = player.z, py = player.y, pSpeed = player.speed, pDamage = player.damage ?? 0
    for (let ui = 0, un = units.length; ui < un; ui++) {
      const u = units[ui], c = u.car, dx = px - c.x, dz = pz - c.z, d2 = dx * dx + dz * dz, d = sqrt(d2)
      // Skip raycast when unit is outside maximum sight/reach radius (220 m).
      let hid = true, sight = false
      if (search ? search.within(c, dx, dz, d2) : d2 < 48400 * this.sight * this.sight) {
        if (!isHidden && !isBlind) {
          hid = city.blocked(c.x, c.z, px, pz)
          sight = !hid
        } else if (d < near) {
          hid = city.blocked(c.x, c.z, px, pz)
        }
      }
      const reach = hid && pSpeed < 2.5 ? min(near, 12) : near
      if (sight || d < reach) seen = true
      if (sight && d < 60) described = true
      const heavy = u.heavy ?? HEAVY[u.kind] ?? 1
      if (u.role === 3) {
        drive(c, u.input, unit, env, city)
        const sCh = sin(c.h), cCh = cos(c.h)
        for (let o = -1.25; o <= 1.25; o += 2.5) this.shoulder(u, player, c.x + sCh * o, c.z - cCh * o, 2.5, heavy)
        continue
      }
      if (this.crashGrace <= 0 && d2 < 31.36 && !(abs((py ?? c.y) - c.y) > 2.5) && pDamage < 1) close = true
      const lead = u.role === 1 ? min(1.4, d / 40) : 0.5
      let tx = px + player.vx * lead, tz = pz + player.vz * lead
      if (u.flank && sight && d < 30) { tx += cos(player.h) * u.side * 2.4; tz += sin(player.h) * u.side * 2.4 }
      let slow = pSpeed + (u.close ? 9 : 6), room = d - 12, halt = false, comb = Infinity
      // Nobody knows where he is: each looks in its own part of the ring (search.js), or waits at a way out of it.
      const hunt = hunting && !sight ? search.goal(u, this) : null
      if (hunt) {
        tx = hunt.x; tz = hunt.z; slow = 9; room = hypot(tx - c.x, tz - c.z) - 10
        if (!hunt.rush) comb = COMB
        halt = hunt.hold && room < 14
      }
      if (!(sight && d < 60)) {
        if ((u.think -= dt) <= 0 && routed < 2) {
          routed++
          u.think = 0.8
          const t = u.role === 1 ? 4 : 1.5
          const goal = hunt ? city.nearestNode(hunt.x, hunt.z, 140) ?? city.nearestNode(search.last.x, search.last.z, 140) : city.nearestNode(px + player.vx * t, pz + player.vz * t) ?? city.nearestNode(px, pz)
          if (hunt && goal) { hunt.x = goal.x; hunt.z = goal.z }
          u.path = city.route(city.nearestNode(c.x, c.z), goal, 2500)
          u.step = 0
        }
        if (u.path?.length && !halt) {
          const path = u.path, pLast = path.length - 1
          while (u.step < pLast) {
            const s = path[u.step], n = city.nodes.get(s.dir > 0 ? s.e.b : s.e.a)
            if (n && (n.x - c.x) * (n.x - c.x) + (n.z - c.z) * (n.z - c.z) < 121) u.step++
            else break
          }
          const s = path[u.step], n = city.nodes.get(s.dir > 0 ? s.e.b : s.e.a)
          if (n && !(u.step === pLast && (n.x - c.x) * (n.x - c.x) + (n.z - c.z) * (n.z - c.z) < 196)) {
            tx = n.x; tz = n.z
            if (s.e.len > 30) {
              const on = city.nearestRoad(c.x, c.z, 30, (e) => e === s.e)
              if (on && (s.dir > 0 ? s.e.len - on.s : on.s) > 25) {
                const p = along(s.e, on.s + s.dir * 22, AIM)
                tx = p.x; tz = p.z
              }
            }
            const t = path[u.step + 1], m = t && city.nodes.get(t.dir > 0 ? t.e.b : t.e.a)
            const bend = m ? abs(wrap(atan2(m.x - n.x, -(m.z - n.z)) - atan2(n.x - c.x, -(n.z - c.z)))) : 0
            slow = bend < 0.3 ? Infinity : max(9, 21 - 8 * bend) * sqrtGrip
            room = sqrt((n.x - c.x) * (n.x - c.x) + (n.z - c.z) * (n.z - c.z)) - 11
          }
        }
      }
      const stray = this.slips?.astray(u, dt, player, city, sight && d < 60)
      if (stray) { tx = stray.x; tz = stray.z; slow = 17; room = hypot(tx - c.x, tz - c.z) - 10 }
      const play = plays && u.play ? plays.target(u) : null
      if (play) { tx = play.x; tz = play.z; slow = max(0, play.slow); room = play.room; comb = Infinity }
      const dodge = u.dodge > 0 ? ((u.dodge -= dt), u.side * 0.9) : 0
      const want = atan2(tx - c.x, -(tz - c.z)) + dodge, err = wrap(want - c.h)
      const k = u.input
      k.dir = clamp(err * 2.4, -1, 1)
      const turn = abs(err)
      const holding = (halt && !play) || (sight && d < 5.0 && pSpeed < 2.5)
      const late = c.speed * c.speed > slow * slow + 13 * grip * max(0, room)
      k.brake = holding || late || (turn > 0.7 && c.speed > 14) || (d < 14 && c.speed > pSpeed + 6 && !play) ? 0.8 : 0
      k.gas = k.brake ? 0 : turn > 1.2 ? 0.45 : 1
      k.hand = !holding && turn > 1.3 && c.speed > 9
      if (!holding && c.speed < 0.8 && k.gas) u.stuck += dt
      else u.stuck = max(0, u.stuck - dt * 0.5)
      if (u.stuck > 1.6 && !(u.backing > 0)) {
        u.backing = 1.1
        u.stuck = 0
        u.lock = abs(k.dir) > 0.3 ? -sign(k.dir) : -u.side
      }
      if (u.backing > 0) {
        k.gas = 0; k.brake = 1; k.dir = u.lock; k.hand = false
        if ((u.backing -= dt) <= 0) { u.dodge = 1.2; u.think = 0 }
      }
      if (u.emp > 0) {
        u.emp = max(0, u.emp - dt)
        k.gas = 0; k.brake = 0.7; k.hand = false
      }
      if (!(u.backing > 0) && !(u.emp > 0) && this.slips) {
        const se = (this._steerEnv ??= { turn: 0, grip: 1, night: 0 })
        se.turn = err; se.grip = grip; se.night = this.night
        this.slips.steer(u, dt, se)
      }
      const pace = 0.94 + 0.035 * min(level, 5) + 0.02 * max(0, level - 5) + (KEEN[u.kind] ?? 0) + (u.keen ?? 0) + (u.firm && level >= 7 ? 0.05 : 0) + (!sight && d > 140 ? 0.05 : 0)
      unitSpec.top = min(baseTop * pace * (play ? 1.1 : 1), specTop * (play ? 1.1 : 1), comb)
      unitSpec.acc = baseAcc * (pace + 0.08)
      drive(c, k, unitSpec, env, city)
      this.separate(u)
      this.crash(u, player, dt)
      if (d2 > 672400) u.gone = true
    }
    const b = this.block
    if (b) {
      b.age += dt
      if (this.spikes(b, player)) {
        b.hit = true
        this.spiked(player, spec)
      }
      const fdx = px - b.cx, fdz = pz - b.cz
      if (b.age > 75 || fdx * fdx + fdz * fdz > 270400 || (b.age > 6 && b.f > 45) || level < 3) {
        this.block = null
        for (let i = 0, n = units.length; i < n; i++) if (units[i].role === 3) units[i].gone = true
        this.blockIn = (level >= 7 ? 12 + this.random() * 8 : level >= 6 ? 16 + this.random() * 10 : 22 + this.random() * 14) * this.blockScale
      }
    } else if (!jammed && !this.civil && level >= 4 && seen && pSpeed > 9 && !plays?.live && (this.blockIn -= dt) <= 0) {
      if (!this.roadblock(player)) this.blockIn = 5
    }
    const g = this.stinger
    if (g) {
      g.age += dt
      if (this.spikes(g, player)) {
        g.hit = true
        this.spiked(player, spec)
      }
      const gdx = px - g.x, gdz = pz - g.z
      if (g.age > 30 || (g.age > 3 && g.f > 40) || gdx * gdx + gdz * gdz > 202500 || (level < 6 && !g.play)) {
        this.stinger = null
        this.stingIn = 26 + this.random() * 16
      }
    } else if (!jammed && !this.civil && level >= 6 && seen && pSpeed > 12 && !plays?.live && (this.stingIn -= dt) <= 0) {
      let hasKestrel = false
      for (let i = 0, n = units.length; i < n; i++) {
        const u = units[i]
        if (u.kind === 'kestrel') {
          const kdx = u.car.x - px, kdz = u.car.z - pz
          if (kdx * kdx + kdz * kdz < 40000) { hasKestrel = true; break }
        }
      }
      if (!hasKestrel || !this.lay(player)) this.stingIn = 4
    }
    for (let i = 0, n = units.length; i < n; i++) {
      const u = units[i]
      if (u.role !== 3 && !u.gone && (u.car.damage ?? 0) >= 1) {
        u.gone = true
        this.wrecks.push({ car: u.car, vehicle: u.vehicle, kind: u.kind, firm: u.firm, paint: u.paint, t: 0, unit: u, byPlayer: !!u.byPlayer })
        if (!u.wreckSaid) this.news.push('unit-wrecked')
      }
    }
    this.updateWrecks(dt, player)
    let w = 0
    for (let i = 0, n = units.length; i < n; i++) if (!units[i].gone) units[w++] = units[i]
    units.length = w
    if (!this.civil) {
      air.rest = max(0, air.rest - dt)
      const army = level >= TOP
      if (this.grounded && air.on) air.fuel = min(air.fuel, 0)
      if (!jammed && !this.grounded && !air.on && level >= 5 && air.rest <= 0) {
        air.on = true; air.military = army; air.fuel = army ? 140 : 80
        air.x = px - 240; air.z = pz + 180; air.y = (py || 0) + 95; air.h = 0
        this.news.push(army ? 'military-air' : 'air')
      } else if (!jammed && air.on && army && !air.military) {
        air.military = true
        air.fuel = 140
        this.news.push('military-air')
      }
      air.sees = false
      if (air.on) {
        air.fuel -= dt
        // It circles outwards over the ring while nobody knows where he is.
        const sweep = hunting ? search.sweep(dt) : null
        const ox = sweep ? sweep.x : px - sin(player.h) * 35 + cos(air.fuel * 0.35) * 30, oz = sweep ? sweep.z : pz + cos(player.h) * 35 + sin(air.fuel * 0.35) * 30
        const dx = ox - air.x, dz = oz - air.z, d = sqrt(dx * dx + dz * dz) || 1, v = min(62, d * 1.2)
        air.x += (dx / d) * v * dt; air.z += (dz / d) * v * dt
        air.y += ((py || 0) + 75 - air.y) * min(1, dt * 0.8)
        if (d > 3) air.h += wrap(atan2(dx, -dz) - air.h) * min(1, dt * 2)
        const over = city.surface(px, pz, Infinity, OVER)
        const top = max(over.y, over.cover ?? 0)
        const shade = pSpeed < 3 && !!city.coverAt?.(px, pz, true)
        const adx = px - air.x, adz = pz - air.z, aReach = (air.military ? 230 : 170) * (search ? search.scale * (sweep ? 0.65 : 1) : 1)
        air.sees = !isHidden && !isBlind && !shade && adx * adx + adz * adz < aReach * aReach && !(top > (py ?? top) + 2.5)
        this.covered = top > (py ?? top) + 2.5
        if (air.sees) seen = true
        if (air.fuel <= 0 || level < 4) {
          air.rest = air.military ? 35 : 55
          air.on = air.military = false
          this.news.push('air-off')
        }
      }
    }
    this.seen = seen
    // raise() puts unseen back to nothing: somebody told them where he is.
    search?.step(dt, seen || this.unseen === 0, described, player, this)
    if (search && !hunting && search.hunting) for (let i = 0, n = units.length; i < n; i++) units[i].think = 0
    this.unseen = seen ? 0 : this.unseen + dt
    if (!this.civil && level < TOP) {
      if (!jammed && seen && pSpeed > 5) this.meter += dt / CLIMB[level]
      else if (!seen || jammed) this.meter = max(0, this.meter - dt / (jammed ? 15 : 30))
      if (this.meter >= 1) {
        this.meter = 0
        this.heat = min(TOP, floor(this.heat) + 1)
        this.climbed(level, 'escalate')
      }
    } else this.meter = 0
    if (this.unseen > 8 + min(level, 5)) this.heat = max(0.5, this.heat - (dt * (jammed ? 2 : 1) * (search ? search.rate : 1)) / (4 + 1.5 * level))
    this.crashGrace = max(0, this.crashGrace - dt)
    this.held = close && pSpeed < 2.5 ? this.held + dt : max(0, this.held - dt * 2)
    if (this.held > 2.6) this.busted = true
  }
  // Advance wrecked pursuit cars with wall collision and ground/deck height.
  updateWrecks(dt, player) {
    const wrecks = this.wrecks
    if (!wrecks.length) return
    const { city } = this, k = exp(-2.5 * dt), probe = (this._wreckProbe ??= { x: 0, z: 0, y: 0, vx: 0, vz: 0 })
    let out = 0
    for (let i = 0, n = wrecks.length; i < n; i++) {
      const w = wrecks[i], c = w.car
      w.t += dt
      c.vx *= k; c.vz *= k; c.w = (c.w ?? 0) * k
      probe.x = c.x + c.vx * dt; probe.z = c.z + c.vz * dt; probe.y = c.y; probe.vx = c.vx; probe.vz = c.vz
      city.collide(probe, 1, 0.2)
      c.x = probe.x; c.z = probe.z; c.vx = probe.vx; c.vz = probe.vz
      c.y = max(city.surface(c.x, c.z, c.y, SUP).y, (c.y ?? 0) - 14 * dt)
      c.h += (c.w ?? 0) * dt
      c.speed = sqrt(c.vx * c.vx + c.vz * c.vz)
      this.bump(w, player)
      const dx = c.x - player.x, dz = c.z - player.z
      if (w.t < 40 || dx * dx + dz * dz < 67600) wrecks[out++] = w
    }
    wrecks.length = out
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
    this.fillBoxes(u, player)
    const a = this.pa, b = this.pb, touch = overlap(a, b)
    if (!touch) return null
    // Full plating turns ordinary rams aside entirely; army armour (Tactical, Rhino, the
    // Ndlovu carriers, roadblock armour) still hits with its full weight.
    const armour = this.armour >= 0.5 && !HEAVY[u.kind] ? 1 : this.armour
    const sc = scrape(a, b, touch)
    if (sc) {
      const k = min(1, RUB * dt), keep = sc.keep ** k, h = sc.harm * k * (1 - armour)
      player.x += sc.push[0]; player.z += sc.push[1]; player.vx *= keep; player.vz *= keep
      if (h > 0) { player.damage = min(1, (player.damage ?? 0) + h); dent(player, sc.side, h, 0) }
      const scr = (this._scraped ??= { side: '', harm: 0 })
      scr.side = sc.side; scr.harm = (this.scraped ? this.scraped.harm : 0) + h
      this.scraped = scr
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
  _fillSepBox(dst, car, built) {
    dst.x = car.x; dst.z = car.z; dst.h = car.h
    dst.vx = car.vx; dst.vz = car.vz; dst.w = car.w ?? 0
    dst.hw = built.hw; dst.hl = built.hl; dst.mass = built.mass; dst.tough = built.tough
  }
  _pushApart(c, ub, other, built, fixed, a, b) {
    const oc = other.car
    if (!oc || abs((oc.y ?? c.y) - c.y) > 2.5 || abs(oc.x - c.x) > 8 || abs(oc.z - c.z) > 8) return
    this._fillSepBox(a, c, ub)
    this._fillSepBox(b, oc, built)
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
  separate(u) {
    const c = u.car, ub = builtFor(u), a = (this.sa ??= {}), b = (this.sb ??= {})
    const units = this.units, wrecks = this.wrecks
    for (let i = 0, n = units.length; i < n; i++) {
      const v = units[i]
      if (v !== u && v.role === 3 && !v.gone) this._pushApart(c, ub, v, builtFor(v), true, a, b)
    }
    for (let i = 0, n = wrecks.length; i < n; i++) this._pushApart(c, ub, wrecks[i], builtFor(wrecks[i]), false, a, b)
  }
  // Populate reusable box scratch objects without allocating a tuple.
  fillBoxes(u, player) {
    const c = u.car, built = builtFor(u), a = (this.pa ??= {}), b = (this.pb ??= {})
    a.x = player.x; a.z = player.z; a.h = player.h; a.vx = player.vx; a.vz = player.vz; a.w = player.w ?? 0
    a.hw = player.hw ?? 0.95; a.hl = player.hl ?? 2.25; a.mass = player.mass ?? 1; a.tough = player.tough ?? 1
    b.x = c.x; b.z = c.z; b.h = c.h; b.vx = c.vx; b.vz = c.vz; b.w = c.w ?? 0
    b.hw = built.hw; b.hl = built.hl; b.mass = built.mass * (u.brace ?? 1); b.tough = built.tough
  }
  // The two as boxes for impacts.js: [the player, the unit].
  boxes(u, player) {
    this.fillBoxes(u, player)
    return [this.pa, this.pb]
  }
  // The player against a wreck: the same crash, the wreck shoved where it is hit.
  bump(w, player) {
    const c = w.car
    if (abs((player.y ?? c.y) - c.y) > 2.5 || abs(player.x - c.x) > 8 || abs(player.z - c.z) > 8) return
    this.fillBoxes(w, player)
    const r = collide(this.pa, this.pb)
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
