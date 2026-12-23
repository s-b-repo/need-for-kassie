// Passenger trains on the mapped lines, from public/map/rail.json (tools/osm_rail.py, OpenStreetMap
// route=train). Invented sets in invented liveries, with no names or marks: commuter trains (six cars,
// green and cream) on the Cape gauge lines, rapid trains (four cars, graphite with a cyan stripe) on the
// standard gauge one.
//
//   They run to a made-up timetable worked out from the clock alone (schedule()), so a train is where it
//   would be whether or not anyone watched: accelerating out of each stop, at line speed between, braking
//   into the next, waiting there, laying over at the ends. A route with a pair (the route back on the
//   other track) runs out on one and back on the other; one without runs back over itself, moved onto
//   the map's other track (the one to its left: South African trains keep left) where there is one.
//   Only the trains within reach of the car are drawn. They follow the map's rails up onto bridges, and
//   vanish into tunnels.
//
//   const trains = createTrains({ scene, city, ground, low, stamp })
//   await trains.ready          the file is read (a missing file leaves the lines empty)
//   trains.add(tile)            after city.add: its rails give the trains their height (bridges, tunnels)
//   trains.remove(tile)         before city.remove
//   trains.update(dt, { car })  moves them all and draws those near the car
//   trains.near(x, z, r)        { d, speed } | null: a train coming to (x, z) on its line within r m,
//                               or passing it until its last car has cleared; off the lines, the nearest
//                               car within r. For barriers.trainNear (level crossing booms and lamps).
//   trains.collide(car, radius) push a car (x, z, y, vx, vz) out of the trains near it, taking on the
//                               train's speed; returns the hits [{ kind: 'train', speed }]
//   trains.count()              { routes, trains, drawn, cars }
//   trains.dispose()
//
//   SETS                         the two sets: cars, car length, gap, width, height, speed, acceleration
//   timetable(route, set)        the legs of one run along a route (pure)
//   runAt(table, t)              { s, speed } at t seconds into a run (pure)
//   schedule(service, t)         { leg: 0 out | 1 back, s, speed } at t seconds into a service's cycle (pure)
//   decodeRail(doc)              the file's routes in metres, with distances along them (pure)
//
// Space: x east, y up, z south, metres; heading h clockwise from north, forward (sin h, -cos h).
// Materials made once; one instanced mesh per set and car type (cab, middle): four draws in all.
import * as THREE from './three.module.min.js'

const { floor, min, max, abs, hypot, sqrt, sin, cos, atan2, PI } = Math
const TUNNEL = 1 // rail.json flags
const LINE_TUNNEL = 4 // roam.js F.tunnel, on tile.lines

export const SETS = [
  // Commuter: six 20 m cars, 90 km/h.
  { cars: 6, length: 20, gap: 0.7, width: 2.9, height: 3.9, vmax: 25, accel: 0.75, dwell: 30, headway: 1200,
    colours: { lower: 0x2f5d50, upper: 0xe6dfcb, stripe: 0xe0782c, window: 0x182126, roof: 0x8b8f91, door: 0x24483e, under: 0x2a2c2e } },
  // Rapid: four 24 m cars, 160 km/h.
  { cars: 4, length: 24, gap: 0.8, width: 3.0, height: 4.0, vmax: 44, accel: 0.95, dwell: 45, headway: 720,
    colours: { lower: 0x3a3f46, upper: 0x3a3f46, stripe: 0x35c4d6, window: 0x11171c, roof: 0xdfe3e6, door: 0x2b3035, under: 0x232527 } },
]
const LAYOVER = 240 // seconds at each end
const REACH = 1500, REACH_LOW = 800 // metres from the car within which trains are drawn
const OTHER_TRACK = 4.2 // metres from a track to its neighbour

export const trainLength = (set) => set.cars * set.length + (set.cars - 1) * set.gap

export function decodeRail(doc) {
  return (doc?.routes ?? []).map((r, id) => {
    const n = r.pts.length / 2, pts = new Float64Array(r.pts.length), cum = new Float64Array(n)
    for (let i = 0; i < r.pts.length; i++) pts[i] = r.pts[i] / 10
    for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1])
    return { id, kind: r.kind ? 1 : 0, pts, cum, len: cum[n - 1], flags: r.flags ?? [], stops: r.stops ?? [], pair: r.pair ?? -1 }
  })
}

// The legs of one run from start to end: where the head of the train stops (the train centred on each
// stop, kept on the line), and for each leg its start time, length, top speed and times.
export function timetable(route, set, reverse = false) {
  const L = trainLength(set), len = route.len
  const at = (s) => min(len, max(L, s + L / 2))
  let halts = route.stops.map((s) => at(reverse ? len - s : s)).sort((a, b) => a - b)
  halts = [L, ...halts, len].filter((s, i, a) => i === 0 || s - a[i - 1] > 30)
  const legs = []
  let t = 0
  for (let i = 0; i + 1 < halts.length; i++) {
    const D = halts[i + 1] - halts[i], v = min(set.vmax, sqrt(D * set.accel)), ta = v / set.accel, da = (v * v) / (2 * set.accel)
    const tc = max(0, (D - 2 * da) / v), T = 2 * ta + tc
    legs.push({ t0: t, s0: halts[i], D, v, ta, tc, T })
    t += T + (i + 2 < halts.length ? set.dwell : 0)
  }
  return { legs, run: t, from: halts[0], to: halts[halts.length - 1], reverse, len }
}

// Where the head is t seconds into a run (s counted along the route, whichever way the run goes).
export function runAt(table, t) {
  const { legs } = table
  if (!legs.length) return { s: table.from, speed: 0 }
  if (t <= 0) return { s: table.reverse ? table.len - legs[0].s0 : legs[0].s0, speed: 0 }
  let lo = 0, hi = legs.length - 1
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (legs[m].t0 <= t) lo = m; else hi = m - 1 }
  const g = legs[lo], k = t - g.t0, a = g.v / (g.ta || 1)
  let d, v
  if (k >= g.T) { d = g.D; v = 0 } // waiting at the stop
  else if (k < g.ta) { d = 0.5 * a * k * k; v = a * k }
  else if (k < g.ta + g.tc) { d = (g.v * g.v) / (2 * a) + g.v * (k - g.ta); v = g.v }
  else { const r = g.T - k; d = g.D - 0.5 * a * r * r; v = a * r }
  const s = g.s0 + min(d, g.D)
  return { s: table.reverse ? table.len - s : s, speed: v }
}

// A service: one route out and its pair (or itself, reversed) back, with a layover at each end.
export function makeService(routes, route, set) {
  const out = timetable(route, set)
  const back = route.pair >= 0 ? timetable(routes[route.pair], set) : timetable(route, set, true)
  const cycle = out.run + LAYOVER + back.run + LAYOVER
  return { route, back: route.pair >= 0 ? routes[route.pair] : route, set, out: out, home: back, cycle }
}

export function schedule(service, t) {
  const { out, home, cycle } = service
  t = ((t % cycle) + cycle) % cycle
  if (t < out.run + LAYOVER) return { leg: 0, ...runAt(out, t) }
  return { leg: 1, ...runAt(home, t - out.run - LAYOVER) }
}

// ---- drawing -----------------------------------------------------------------------------------
// One car as boxes: bogies and underframe, the body in bands (lower, stripe, windows, upper), doors,
// roof; a cab car has a windscreen and lamps at its front (+z) end. Origin on the rail head, +z forward.
function carGeometry(set, cab) {
  const P = [], N = [], C = [], col = new THREE.Color()
  const box = (x0, x1, y0, y1, z0, z1, hex) => {
    col.set(hex)
    const v = (x, y, z) => [x ? x1 : x0, y ? y1 : y0, z ? z1 : z0]
    const faces = [
      [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0], [1, 0, 0]], [[-1, 0, 0], [0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]],
      [[0, 1, 0], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], [[0, -1, 0], [0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]],
      [[0, 0, 1], [0, 0, 1], [0, 1, 1], [1, 1, 1], [1, 0, 1]], [[0, 0, -1], [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]],
    ]
    for (const [n, a, b, c, d] of faces)
      for (const k of [a, b, c, a, c, d]) { P.push(...v(...k)); N.push(...n); C.push(col.r, col.g, col.b) }
  }
  const { length: L, width: W, height: H, colours: K } = set, hw = W / 2, hl = L / 2 - 0.15
  for (const s of [-1, 1]) box(-1.2, 1.2, 0.1, 0.95, s * L * 0.35 - 1.4, s * L * 0.35 + 1.4, K.under) // bogies
  box(-hw + 0.25, hw - 0.25, 0.75, 1.05, -hl + 1, hl - 1, K.under) // underframe
  const y = [1.0, H * 0.5, H * 0.54, H * 0.78, H * 0.9, H]
  box(-hw, hw, y[0], y[1], -hl, hl, K.lower)
  box(-hw, hw, y[1], y[2], -hl, hl, K.stripe)
  box(-hw, hw, y[2], y[3], -hl, hl, K.window)
  box(-hw, hw, y[3], y[4], -hl, hl, K.upper)
  box(-hw + 0.2, hw - 0.2, y[4], y[5], -hl + 0.2, hl - 0.2, K.roof)
  // Window pillars, so the band reads as windows.
  for (let z = -hl + 1.6; z < hl - 1.2; z += 2.4) for (const s of [-1, 1]) box(s * hw - 0.02, s * hw + 0.02, y[2], y[3], z - 0.15, z + 0.15, K.upper)
  // Doors, two a side, over the bands.
  for (const dz of [-L * 0.25, L * 0.25]) for (const s of [-1, 1]) box(s * hw - 0.03, s * hw + 0.03, y[0] + 0.05, y[3], dz - 0.65, dz + 0.65, K.door)
  if (cab) {
    box(-hw + 0.25, hw - 0.25, y[2] - 0.05, y[3] + 0.1, hl - 0.02, hl + 0.06, K.window)
    for (const s of [-1, 1]) box(s * 0.95 - 0.18, s * 0.95 + 0.18, 1.35, 1.55, hl - 0.02, hl + 0.07, 0xfff1c2)
    box(-hw, hw, y[1], y[2], hl - 0.02, hl + 0.04, K.stripe)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
  g.computeBoundingSphere()
  return g
}

export function createTrains({ scene = null, city = null, ground = () => 0, low = false, stamp = '', data = null } = {}) {
  const group = new THREE.Group()
  group.name = 'trains'
  scene?.add(group)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 })
  const meshes = SETS.map((set, k) => {
    const cap = (low ? 6 : 14) * set.cars
    const make = (cab) => {
      const m = new THREE.InstancedMesh(carGeometry(set, cab), material, cab ? (low ? 12 : 28) : cap)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = !low
      m.receiveShadow = true
      m.name = `train ${k} ${cab ? 'cab' : 'car'}`
      group.add(m)
      return m
    }
    return { cab: make(true), mid: make(false) }
  })

  let routes = [], services = [], trains = [], clock = 0, gone = false
  const grid = new Map() // route grid: key -> [{ r, i }]
  const CELL = 100
  const located = new Map() // rounded point -> [{ r, s }]
  const rails = new Map() // map rails by 50 m cell: key -> [{ line, i, tile }]
  const RCELL = 50
  const railTiles = new Map() // tile id -> [cell keys]
  let boxes = [] // the cars drawn this frame, for collide()
  let drawn = 0

  function load(doc) {
    located.clear()
    routes = decodeRail(doc)
    services = []
    trains = []
    for (const r of routes) {
      const set = SETS[r.kind]
      // A pair runs as one service, started from the lower-numbered route.
      if (r.pair >= 0 && r.pair < r.id) continue
      if (r.len < trainLength(set) + 200) continue
      const sv = makeService(routes, r, set)
      services.push(sv)
      // Lines with fewer than two stops are long-distance: two trains.
      const n = max(1, min(r.stops.length < 2 ? 2 : Infinity, floor(sv.cycle / set.headway))), phase = ((r.id * 0.6180339887) % 1) * sv.cycle
      for (let i = 0; i < n; i++) trains.push({ sv, offset: phase + (i * sv.cycle) / n, s: 0, speed: 0, route: r, dir: 1, back: false, x: 0, z: 0 })
    }
    for (const r of routes)
      for (let i = 0; i + 1 < r.pts.length / 2; i++) {
        const ax = r.pts[2 * i], az = r.pts[2 * i + 1], bx = r.pts[2 * i + 2], bz = r.pts[2 * i + 3]
        for (let cx = floor(min(ax, bx) / CELL); cx <= floor(max(ax, bx) / CELL); cx++)
          for (let cz = floor(min(az, bz) / CELL); cz <= floor(max(az, bz) / CELL); cz++) {
            const k = cx + ',' + cz
            ;(grid.get(k) ?? grid.set(k, []).get(k)).push({ r, i })
          }
      }
  }

  // Position on a route at s: x, z, heading (the route's own direction) and the segment's flags.
  function at(r, s, out = {}) {
    const c = r.cum
    s = max(0, min(r.len, s))
    let lo = 0, hi = c.length - 2
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (c[m] <= s) lo = m; else hi = m - 1 }
    const p = r.pts, l = c[lo + 1] - c[lo] || 1, t = (s - c[lo]) / l, dx = p[2 * lo + 2] - p[2 * lo], dz = p[2 * lo + 3] - p[2 * lo + 1]
    out.x = p[2 * lo] + dx * t
    out.z = p[2 * lo + 1] + dz * t
    out.h = atan2(dx, -dz)
    out.tunnel = !!((r.flags[lo + 1] ?? 0) & TUNNEL)
    return out
  }

  // The map's rail nearest (x, z) within reach: { x, z, y, tunnel } or null.
  function rail(x, z, reach) {
    let best = null, bd = reach
    const cx = floor(x / RCELL), cz = floor(z / RCELL)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const { line, i: k } of rails.get(cx + i + ',' + (cz + j)) ?? []) {
          const p = line.pts, ax = p[2 * k], az = p[2 * k + 1], dx = p[2 * k + 2] - ax, dz = p[2 * k + 3] - az, l2 = dx * dx + dz * dz
          const t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, px = ax + dx * t, pz = az + dz * t, d = hypot(x - px, z - pz)
          if (d >= bd) continue
          bd = d
          const y = line.lift ? line.top[k] + (line.top[k + 1] - line.top[k]) * t : ground(px, pz)
          best = { x: px, z: pz, y: y + 0.09, tunnel: !!(line.flags & LINE_TUNNEL) }
        }
    return best
  }

  // A bogie's place: on the route, or on the other track for a train running back over its own route.
  const spot = { x: 0, z: 0, h: 0, tunnel: false }
  function bogie(tr, s, dir) {
    at(tr.route, s, spot)
    const h = dir > 0 ? spot.h : spot.h + PI
    let x = spot.x, z = spot.z, y = null, tunnel = spot.tunnel
    if (tr.back && tr.sv.back === tr.sv.route) {
      const m = rail(x - cos(h) * OTHER_TRACK, z - sin(h) * OTHER_TRACK, 2.2)
      if (m) { x = m.x; z = m.z; y = m.y; tunnel ||= m.tunnel }
    }
    if (y === null) {
      const m = rail(x, z, 3)
      if (m) { y = m.y; tunnel ||= m.tunnel } else y = ground(x, z) + 0.09
    }
    return { x, y, z, tunnel }
  }

  const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
  function update(dt = 0, { car } = {}) {
    if (!routes.length) return
    clock += dt
    for (const tr of trains) {
      const st = schedule(tr.sv, clock + tr.offset)
      tr.back = st.leg === 1
      tr.route = tr.back ? tr.sv.back : tr.sv.route
      // Out on the route runs forwards; back over its own route runs backwards.
      tr.dir = tr.back && tr.sv.back === tr.sv.route ? -1 : 1
      tr.s = st.s
      tr.speed = st.speed
      at(tr.route, tr.s, spot)
      tr.x = spot.x; tr.z = spot.z
    }
    for (const k of [0, 1]) { meshes[k].cab.count = 0; meshes[k].mid.count = 0 }
    boxes = []
    drawn = 0
    if (!car) return
    const reach = low ? REACH_LOW : REACH
    for (const tr of trains) {
      const set = tr.sv.set, Lt = trainLength(set)
      if (hypot(tr.x - car.x, tr.z - car.z) > reach + Lt) continue
      const mesh = meshes[tr.route.kind]
      let any = false
      for (let c = 0; c < set.cars; c++) {
        const mid = c * (set.length + set.gap) + set.length / 2
        const f = bogie(tr, tr.s - tr.dir * (mid - set.length * 0.35), tr.dir), r = bogie(tr, tr.s - tr.dir * (mid + set.length * 0.35), tr.dir)
        if (f.tunnel || r.tunnel) continue
        const cx = (f.x + r.x) / 2, cy = (f.y + r.y) / 2, cz = (f.z + r.z) / 2
        if (hypot(cx - car.x, cz - car.z) > reach) continue
        Z.set(f.x - r.x, f.y - r.y, f.z - r.z).normalize()
        const cab = c === 0 || c === set.cars - 1
        // The tail cab faces backwards.
        if (cab && c > 0) Z.negate()
        X.crossVectors(UP, Z).normalize()
        Y.crossVectors(Z, X)
        m4.makeBasis(X, Y, Z).setPosition(cx, cy, cz)
        const target = cab ? mesh.cab : mesh.mid
        if (target.count >= target.instanceMatrix.count) continue
        target.setMatrixAt(target.count++, m4)
        const fl = hypot(f.x - r.x, f.z - r.z) || 1, fx = (f.x - r.x) / fl, fz = (f.z - r.z) / fl
        boxes.push({ x: cx, y: cy, z: cz, fx, fz, half: set.length / 2, hw: set.width / 2, vx: fx * tr.speed, vz: fz * tr.speed })
        any = true
      }
      if (any) drawn++
    }
    for (const k of [0, 1]) for (const m of [meshes[k].cab, meshes[k].mid]) if (m.count) m.instanceMatrix.needsUpdate = true
  }

  // The routes passing within 12 m of (x, z), and how far along each.
  function locate(x, z) {
    const key = Math.round(x) + ',' + Math.round(z)
    if (located.has(key)) return located.get(key)
    const best = new Map()
    const cx = floor(x / CELL), cz = floor(z / CELL)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const { r, i: k } of grid.get(cx + i + ',' + (cz + j)) ?? []) {
          const p = r.pts, ax = p[2 * k], az = p[2 * k + 1], dx = p[2 * k + 2] - ax, dz = p[2 * k + 3] - az, l2 = dx * dx + dz * dz
          const t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0, d = hypot(x - ax - dx * t, z - az - dz * t)
          if (d < 12 && d < (best.get(r)?.d ?? Infinity)) best.set(r, { r, s: r.cum[k] + sqrt(l2) * t, d })
        }
    const list = [...best.values()]
    if (located.size > 4000) located.clear()
    located.set(key, list)
    return list
  }

  function near(x, z, r = 300) {
    const on = locate(x, z)
    let best = null
    if (on.length) {
      for (const tr of trains) {
        const hit = on.find((o) => o.r === tr.route)
        if (!hit) continue
        const ahead = (hit.s - tr.s) * tr.dir, Lt = trainLength(tr.sv.set)
        if (ahead < -Lt - 5 || ahead > r) continue
        const d = max(0, ahead)
        if (!best || d < best.d) best = { d, speed: tr.speed }
      }
      return best
    }
    for (const tr of trains) {
      const d = hypot(tr.x - x, tr.z - z)
      if (d <= r && (!best || d < best.d)) best = { d, speed: tr.speed }
    }
    return best
  }

  function collide(c, radius = 0.9) {
    const hits = []
    for (const b of boxes) {
      if (abs(c.x - b.x) > b.half + radius + 1 || abs(c.z - b.z) > b.half + radius + 1) continue
      if (Number.isFinite(c.y) && abs(c.y - b.y) > 3.5) continue
      const px = c.x - b.x, pz = c.z - b.z, a = px * b.fx + pz * b.fz, s = px * -b.fz + pz * b.fx
      const pa = b.half + radius - abs(a), ps = b.hw + radius - abs(s)
      if (pa <= 0 || ps <= 0) continue
      // Out along the shallower way: off the side, or ahead of the end.
      const nx = ps < pa ? -b.fz * Math.sign(s || 1) : b.fx * Math.sign(a || 1), nz = ps < pa ? b.fx * Math.sign(s || 1) : b.fz * Math.sign(a || 1)
      const push = min(ps, pa)
      c.x += nx * push
      c.z += nz * push
      const vn = (c.vx - b.vx) * nx + (c.vz - b.vz) * nz
      if (vn < 0) {
        c.vx -= 1.2 * vn * nx
        c.vz -= 1.2 * vn * nz
        hits.push({ kind: 'train', speed: -vn })
      }
    }
    return hits
  }

  const ready = file()
  function file() {
    if (data) { load(data); return Promise.resolve(true) }
    if (typeof fetch !== 'function') return Promise.resolve(false)
    return fetch(new URL('./map/rail.json' + (stamp ? '?v=' + stamp : ''), import.meta.url))
      .then((r) => (r.status === 200 ? r.json() : null))
      .then((json) => { if (gone || !json) return false; load(json); return true })
      .catch(() => false)
  }

  return {
    group,
    ready,
    add(tile) {
      if (railTiles.has(tile.id)) return
      const keys = new Set()
      for (const line of tile.lines ?? []) {
        if (line.kind !== 0) continue
        for (let i = 0; i + 1 < line.pts.length / 2; i++) {
          const ax = line.pts[2 * i], az = line.pts[2 * i + 1], bx = line.pts[2 * i + 2], bz = line.pts[2 * i + 3]
          for (let cx = floor(min(ax, bx) / RCELL); cx <= floor(max(ax, bx) / RCELL); cx++)
            for (let cz = floor(min(az, bz) / RCELL); cz <= floor(max(az, bz) / RCELL); cz++) {
              const k = cx + ',' + cz
              ;(rails.get(k) ?? rails.set(k, []).get(k)).push({ line, i, tile: tile.id })
              keys.add(k)
            }
        }
      }
      railTiles.set(tile.id, [...keys])
    },
    remove(tile) {
      for (const k of railTiles.get(tile.id) ?? []) {
        const list = rails.get(k)?.filter((e) => e.tile !== tile.id)
        if (list?.length) rails.set(k, list)
        else rails.delete(k)
      }
      railTiles.delete(tile.id)
    },
    update,
    near,
    collide,
    count() {
      let cars = 0
      for (const k of [0, 1]) cars += meshes[k].cab.count + meshes[k].mid.count
      return { routes: routes.length, trains: trains.length, drawn, cars }
    },
    get trains() { return trains },
    dispose() {
      gone = true
      for (const k of [0, 1]) for (const m of [meshes[k].cab, meshes[k].mid]) { group.remove(m); m.geometry.dispose(); m.dispose?.() }
      material.dispose()
      rails.clear(); railTiles.clear(); grid.clear(); located.clear()
      routes = []; trains = []; services = []; boxes = []
      scene?.remove(group)
    },
  }
}
