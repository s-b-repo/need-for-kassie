// What a city leaves in its streets: security cameras on poles, rubbish bags and litter, roadworks
// behind cones, building sites behind scaffolding, and potholes that a wheel can drop into.
//
// The models come from public/assets/extras-props (tools/street_extras.py). Until that file has
// arrived, and under Node, the same things are drawn from boxes and cylinders built here.
// One instanced draw per kind of thing, twelve in all.
//
//   const extras = createExtras({ scene, low, stamp })
//   for (const _ of extras.furnish(tile, city, terrain)) ...   when a tile's meshes are ready
//   extras.clear(tile)                      when the tile leaves
//   extras.strike(x, z, radius, y)          a car reached that spot: returns what it knocked over
//   extras.jolt(car, body)                  null, or the pothole a wheel has just dropped into
//   extras.update(dt, { x, z, heading, speed, wet })           every frame
//   `speed` is the car's speed along its nose: signed, so a car reversing throws what it knocks
//   over backwards.
//   extras.counts                           how many of each kind stand in the loaded tiles
//   extras.works(edge)                      the closed strip on that street, or null
//   extras.blocks(x, z, reach, y)           the solid things within reach, as circles [{ x, y, z, r }]
//
// Everything is placed from the map alone: a hash of the street's or the building's coordinates
// decides what stands where, so a street always carries the same things and every player sees
// them in the same place. Nothing is random at run time.
//
// Space: x east, y up, z south, metres. Left of a way with heading h is (−cos h, −sin h).
import * as THREE from './three.module.min.js'
import { along, inside, flags as F } from './roam.js'
import { streetPack } from './streetPack.js'
import { createPhysics } from './physics.js'
import { SOUND, BAD, condition, createWear, edgeSeed, mix, rng, seedOf, streetSeed } from './roadwear.js'

const { floor, min, max, abs, hypot, sqrt, PI, sin, cos, round, sign, exp } = Math
const CELL = 25 // the city's grid (roam.js)
const HOLE = 4 // pothole grid, metres
// Pothole sizes: radius and depth, metres.
export const HOLE_R = [0.12, 2.4], HOLE_DEPTH = [0.02, 0.42]
const KNOCK = 8 // grid of things a car can knock over, metres
// A caller's strike circle is drawn round the bumper and is nearly twice as wide as the car, which
// suits signs on a wall. A cone stands in the road beside the lane, so only this share of the
// radius counts: with world.js's 1.7 m a cone goes over when the car is within about 0.3 m of it.
const SWATH = 0.62

// How far each kind is drawn, how many copies at most, and the most triangles it may put on
// screen. The budgets add up to under 95,000; a richer model is drawn fewer times, not over budget.
export const PROPS = {
  pole: { reach: 240, cap: 48, budget: 2000, shadow: true },
  cctv: { reach: 240, cap: 48, budget: 5000 },
  bags: { reach: 120, cap: 70, budget: 10000 },
  litter: { reach: 75, cap: 160, budget: 2600 },
  skip: { reach: 240, cap: 12, budget: 1500, shadow: true },
  cone: { reach: 170, cap: 140, budget: 9000 },
  barrier: { reach: 190, cap: 36, budget: 3500, shadow: true },
  sign_works: { reach: 170, cap: 12, budget: 800 },
  scaffold: { reach: 240, cap: 120, budget: 16000, shadow: true },
  sandpile: { reach: 170, cap: 12, budget: 600 },
  brickstack: { reach: 170, cap: 20, budget: 1200 },
  pothole: { reach: 120, cap: 200, budget: 38000 },
}
// The kinds counted in `counts`. A camera is its pole and its head: it is counted once.
export const KINDS = ['cctv', 'bags', 'litter', 'skip', 'cone', 'barrier', 'sign_works', 'scaffold', 'sandpile', 'brickstack', 'pothole']
// Shares of the streets and buildings that qualify. works: roadworks. sites: building sites.
export const RATES = { works: 1 / 25, sites: 1 / 60 }
// What a car can knock over: how near its middle counts as a hit (r), how long it lies there
// before it is cleared away (life, seconds), how high its middle lies once it is down (lie), how
// far it tips, and how much of a knock it is for the car (weight 0..1).
// Thrown things are rigid bodies when the physics engine has loaded (physics.js): body is its shape,
// mass in kg, bounce its restitution. A post is never thrown: it goes over on its foot.
const LOOSE = {
  pole: { r: 0.12, life: 9, lie: 0, tip: PI / 2 - 0.04, weight: 1 },
  cone: { r: 0.18, life: 14, lie: 0.17, tip: PI / 2, weight: 0.12, body: 'cone', mass: 2.5, bounce: 0.3 },
  barrier: { r: 0.75, life: 14, lie: 0.24, tip: PI / 2, weight: 0.5, body: 'box', mass: 9, bounce: 0.15 },
  bags: { r: 0.55, life: 2.4, lie: 0, tip: 1.2, weight: 0.25, body: 'box', mass: 4, bounce: 0.05 },
  sign_works: { r: 0.42, life: 12, lie: 0.3, tip: PI / 2, weight: 0.35, body: 'box', mass: 6, bounce: 0.15 },
}
const HEX = { steel: 0x7a7f85, zinc: 0x8d9399, white: 0xdfe1e3, black: 0x0b0b0d, orange: 0xff5a0a, red: 0xc81e1e, yellow: 0xd9a514, timber: 0xa9825a, sand: 0xc9a86a, brick: 0x9a4f3a, dark: 0x2a2b2e, paper: 0xcfcabb, card: 0x8a6a45, blue: 0x3f6f9a }
const TONE = Object.fromEntries(Object.entries(HEX).map(([k, v]) => [k, new THREE.Color(v).toArray()]))
// The colour a thing is reported in when it is struck, for whoever draws the debris.
const TINT = { cctv: TONE.white, bags: TONE.black, cone: TONE.orange, barrier: TONE.red, sign_works: TONE.yellow }

const cellKey = (cx, cz) => (cx + 1048576) * 2097152 + (cz + 1048576)

// Heights above the ground that city.js draws the carriageway and the paving at.
export const roadTop = (e) => 0.05 + (12 - e.kind) * 0.004
const paveTop = (e) => (e.kind >= 2 && e.kind <= 7 ? 0.03 : 0)
// Bridges, tunnels, ramps and gravel carry none of this.
const plain = (e) => !e.lift && !(e.flags & (F.bridge | F.tunnel | F.unpaved | F.link))

// ---- where things go ---------------------------------------------------------------------------
// plan() decides what stands where in one 500 m tile. It reads the map and nothing else, and yields
// now and then so the caller can spread the work. Returns { items: { prop: [...] }, potholes, works }.
//   item: { prop, x, y, z, m (a column-major 4 x 4 matrix), e (its street) or b (its building) }
//   pothole: { x, y, z, r, depth, e, m }
//   works: { e, from, to, s0, s1, side, width }: the strip along the left kerb that is closed
export function* plan(tile, city, terrain, { low = false, works: worksRate = RATES.works, sites: sitesRate = RATES.sites } = {}) {
  const items = Object.fromEntries(Object.keys(PROPS).filter((k) => k !== 'pothole').map((k) => [k, []]))
  const potholes = [], works = []
  const out = { items, potholes, works }
  const share = low ? 0.5 : 1
  const ground = (x, z) => terrain.height(x, z)

  // Cells of the city grid in which this tile has a building.
  const builtCells = new Set()
  let steps = 0
  for (const b of tile.buildings) {
    if (++steps % 250 === 0) yield out
    if (b.made) continue
    const p = b.pts, n = p.length / 2
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      for (let cx = floor(min(p[2 * i], p[2 * j]) / CELL); cx <= floor(max(p[2 * i], p[2 * j]) / CELL); cx++)
        for (let cz = floor(min(p[2 * i + 1], p[2 * j + 1]) / CELL); cz <= floor(max(p[2 * i + 1], p[2 * j + 1]) / CELL); cz++) builtCells.add(cellKey(cx, cz))
    }
  }
  const built = (x, z) => builtCells.has(cellKey(floor(x / CELL), floor(z / CELL)))
  // On a pavement: buildings in this cell, or in the one behind the pavement (ox, oz points away from the street).
  const builtUp = (x, z, ox = 0, oz = 0) => built(x, z) || built(x + ox * 12, z + oz * 12)
  const inBuilding = (x, z) => city.inBuilding(x, z) || city.inBuilding(x, z, true)
  // Metres from the edge of the nearest carriageway at ground level: negative on it.
  const roadGap = (x, z, own = null) => {
    const cx = floor(x / CELL), cz = floor(z / CELL)
    let best = Infinity
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = city.cell(cx + i, cz + j)
        if (!c) continue
        for (const { e, i: s } of c.roads) {
          if (e === own || (e.lift && min(e.lift[s], e.lift[s + 1]) > 3)) continue
          const p = e.pts, ax = p[2 * s], az = p[2 * s + 1], dx = p[2 * s + 2] - ax, dz = p[2 * s + 3] - az, l2 = dx * dx + dz * dz
          const t = l2 ? max(0, min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
          const d = hypot(x - ax - dx * t, z - az - dz * t) - e.width / 2
          if (d < best) best = d
        }
      }
    return best
  }
  // Room for something of radius r: no wall through it, and `pad` clear of every carriageway.
  const room = (x, z, r, pad, own = null) => {
    if (roadGap(x, z, own) < r + pad) return false
    if (inBuilding(x, z)) return false
    if (r > 0) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (inBuilding(x + dx, z + dz)) return false
    return true
  }
  // What already stands on the pavements: this module's own things, and the trees and road signs
  // world.js plants at mapped points.
  const taken = new Map()
  const claim = (x, z, r) => {
    const k = cellKey(floor(x / 4), floor(z / 4))
    if (!taken.has(k)) taken.set(k, [])
    taken.get(k).push(x, z, r)
  }
  const free = (x, z, r) => {
    const cx = floor(x / 4), cz = floor(z / 4)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = taken.get(cellKey(cx + i, cz + j))
        if (list) for (let k = 0; k < list.length; k += 3) if (hypot(list[k] - x, list[k + 1] - z) < list[k + 2] + r) return false
      }
    return true
  }
  yield out
  for (const p of tile.points ?? []) {
    if (p.kind === 1) claim(p.x, p.z, 0.6)
    else if (p.kind === 2 || p.kind === 3) {
      if (++steps % 12 === 0) yield out
      const r = city.nearestRoad(p.x, p.z, 25)
      if (r) claim(r.x - cos(r.h) * (r.e.width / 2 + 0.9), r.z - sin(r.h) * (r.e.width / 2 + 0.9), 0.5)
    }
  }
  // world.js stands a street lamp every 46 m, on alternate sides, 1.5 m behind the kerb.
  const lamp = (e, s, left) => {
    if (e.kind > 6) return false
    for (let d = 23 + (e.len % 9); d < e.len - 12; d += 46) if (abs(d - s) < 2.5 && (floor(d / 46) % 2 === 1) === left) return true
    return false
  }

  // A point s metres along a street and u metres to the left of its centre line.
  const P = { x: 0, z: 0, fx: 0, fz: 0, lx: 0, lz: 0 }
  const at = (e, s, u, cur) => {
    const a = along(e, s, cur), c = cos(a.h), n = sin(a.h)
    P.fx = n; P.fz = -c; P.lx = -c; P.lz = -n
    P.x = a.x + P.lx * u; P.z = a.z + P.lz * u
    return P
  }
  // Upright at (x, y, z), its front (+z) turned towards (dx, dz).
  const stand = (x, y, z, dx, dz, s = 1) => [dz * s, 0, -dx * s, 0, 0, s, 0, 0, dx * s, 0, dz * s, 0, x, y, z, 1]
  // Lying on the ground as it slopes, its front (+z) towards (dx, dz), `lift` above the ground.
  const sit = (x, z, lift, dx, dz, sx = 1, sz = sx, sy = sx) => {
    const rx = dz, rz = -dx
    const tr = ground(x + rx * 0.5, z + rz * 0.5) - ground(x - rx * 0.5, z - rz * 0.5)
    const tf = ground(x + dx * 0.5, z + dz * 0.5) - ground(x - dx * 0.5, z - dz * 0.5)
    const lr = hypot(1, tr), lf = hypot(1, tf)
    const X = [rx / lr, tr / lr, rz / lr], Z = [dx / lf, tf / lf, dz / lf]
    const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]]
    const ly = hypot(Y[0], Y[1], Y[2]) || 1
    return [X[0] * sx, X[1] * sx, X[2] * sx, 0, (Y[0] / ly) * sy, (Y[1] / ly) * sy, (Y[2] / ly) * sy, 0, Z[0] * sz, Z[1] * sz, Z[2] * sz, 0, x, ground(x, z) + lift, z, 1]
  }
  const add = (prop, m, more) => {
    const item = { prop, x: m[12], y: m[13], z: m[14], m, e: null, b: null, ...more }
    items[prop].push(item)
    return item
  }
  yield out

  // ---- roadworks: a strip along the left kerb, closed off with cones and barriers ---------------
  const closed = new Map() // street -> its strip
  for (const e of tile.edges) {
    if (++steps % 8 === 0) yield out
    if (e.kind < 3 || e.kind > 6 || !plain(e) || e.flags & F.roundabout || e.width < 6 || e.len < 84) continue
    const r = rng(edgeSeed(e) ^ 0x77a1)
    // Roadworks and potholes are felt by the car, so low detail keeps every one of them.
    if (r() >= worksRate) continue
    const half = e.width / 2, top = roadTop(e), cur = {}
    const L = min(25 + r() * 20, e.len - 58), s0 = 44 + r() * (e.len - 58 - L), s1 = s0 + L
    // Not across the mouth of another street, and not under anything built over the road.
    let ok = true
    for (let s = s0 - 4.5; s <= s1 + 4.5 && ok; s += 3) {
      const p = at(e, s, half - 0.8, cur)
      ok = roadGap(p.x, p.z, e) >= 1 && !inBuilding(p.x, p.z)
    }
    if (!ok) continue
    const strip = { e, from: s0 - 4.5, to: s1 + 4.5, s0, s1, side: 1, width: 1.6 }
    works.push(strip)
    closed.set(e, strip)
    const cone = (s, u) => {
      const p = at(e, s, u, cur), a = r() * 2 * PI
      add('cone', sit(p.x, p.z, top, sin(a), cos(a)), { e, works: strip })
    }
    // A taper at each end, from the kerb out to the line.
    for (let k = 3; k >= 1; k--) cone(s0 - 1.5 * k, half - 1.4 + 0.4 * k)
    const fence = []
    for (let d = 5; d <= L - 1.2; d += 10) fence.push(d)
    for (let d = 0; d <= L + 0.01; d += 4) if (!fence.some((f) => abs(f - d) < 1.35)) cone(s0 + d, half - 1.4)
    if (L % 4 > 1.5) cone(s1, half - 1.4)
    for (let k = 1; k <= 3; k++) cone(s1 + 1.5 * k, half - 1.4 + 0.4 * k)
    // Barriers stand along the line, facing the open lane.
    for (const d of fence) {
      const p = at(e, s0 + d, half - 1.35, cur)
      add('barrier', sit(p.x, p.z, top, -p.lx, -p.lz), { e, works: strip })
    }
    {
      const p = at(e, s0 + L * (0.22 + 0.16 * r()), half - 0.8, cur), a = r() * 2 * PI
      add('sandpile', sit(p.x, p.z, top, sin(a), cos(a), 0.8), { e, works: strip })
    }
    {
      const p = at(e, s0 + L * (0.6 + 0.2 * r()), half - 0.75, cur)
      add('brickstack', sit(p.x, p.z, top, -p.lx, -p.lz), { e, works: strip })
    }
    // The warning stands on the pavement 30 m before the taper, facing the traffic that meets it.
    // A few metres either way if a lamp post or a tree has the spot.
    for (const shift of [0, -3, 3, -6, 6]) {
      const p = at(e, s0 - 30 + shift, half + 0.8, cur)
      if (!room(p.x, p.z, 0.4, 0.05) || !free(p.x, p.z, 0.5) || lamp(e, s0 - 30 + shift, true)) continue
      add('sign_works', sit(p.x, p.z, paveTop(e), -p.fx, -p.fz), { e, works: strip })
      claim(p.x, p.z, 0.5)
      break
    }
  }

  // ---- building sites: scaffolding along one wall that faces a street ---------------------------
  const paving = (e) => e.kind < 9 && !(e.flags & F.tunnel)
  for (const b of tile.buildings) {
    if (++steps % 40 === 0) yield out
    const p = b.pts, n = p.length / 2
    if (b.made || b.name || b.landmark || b.replica || b.over || b.base > 0 || b.h < 2.6 || n < 3) continue
    let area = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
    }
    if (abs(area) / 2 < 80) continue
    const r = rng(seedOf(p[0] * 10, p[1] * 10, p[2] * 10, p[3] * 10, n) ^ 0x51be)
    if (r() >= sitesRate * share) continue
    yield out
    // The longest wall that looks onto a street, with room in front of it.
    let wall = null
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], len = hypot(bx - ax, bz - az)
      if (len < 3.2 || (wall && len <= wall.len)) continue
      let nx = (bz - az) / len, nz = -(bx - ax) / len
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      if (inside(p, mx + nx * 0.4, mz + nz * 0.4)) { nx = -nx; nz = -nz }
      const other = city.inBuilding(mx + nx * 1.3, mz + nz * 1.3)
      if (other && other !== b) continue
      const road = city.nearestRoad(mx + nx * 5, mz + nz * 5, 24, paving)
      if (!road || road.lift > 1) continue
      const ahead = (road.x - mx) * nx + (road.z - mz) * nz, gap = ahead - road.e.width / 2
      if (ahead < 2 || gap < 1.7 || gap > 16) continue
      wall = { ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, nx, nz, len, gap }
    }
    if (!wall) continue
    const { ax, az, ux, uz, nx, nz, len, gap } = wall
    // t metres along the wall and `off` metres out from it.
    const spot = (t, off) => [ax + ux * t + nx * off, az + uz * t + nz * off]
    const bays = min(5, floor((len - 0.3) / 2.6)), spare = len - bays * 2.6
    if (bays < 1) continue
    const far = r() < 0.5, wantSkip = r() < 0.65, wantBricks = r() < 0.8
    // With wall to spare the bays start at one end and the skip stands beside them.
    const beside = spare >= 4.1 && gap >= 2.4
    const first = beside ? (far ? len - 0.15 - bays * 2.6 : 0.15) : spare / 2
    const levels = min(3, max(1, floor(b.h / 2)))
    let stood = 0
    for (let k = 0; k < bays; k++) {
      const t = first + (k + 0.5) * 2.6
      const [x, z] = spot(t, 0.06), [fx, fz] = spot(t, 0.7), [ox, oz] = spot(t, 1.35)
      const gy = ground(fx, fz)
      // Not through a garden wall or a lean-to that stands against this one.
      if (abs(gy - b.g) > 1.2 || inBuilding(x, z) || inBuilding(x + nx * 0.2, z + nz * 0.2) || inBuilding(fx, fz) || inBuilding(ox, oz) || roadGap(ox, oz) < 0.15) continue
      for (let level = 0; level < levels; level++) {
        if (gy + (level + 1) * 2 > b.g + b.h + 0.5) break
        add('scaffold', stand(x, gy + level * 2, z, nx, nz), { b })
        stood++
      }
      claim(fx, fz, 1.4)
    }
    if (!stood) continue
    // The skip: 3.2 m long and 1.8 m deep, long side to the street.
    let front = false
    if (wantSkip && (beside || gap >= 3.9)) {
      const t = beside ? (far ? (len - 0.15 - bays * 2.6) / 2 : len - (spare - 0.15) / 2) : len / 2
      const off = beside ? 1.25 : 2.65
      const [x, z] = spot(t, off)
      let ok = free(x, z, 1.7)
      for (const [a, c] of [[0, 0], [-1.6, -0.9], [1.6, -0.9], [1.6, 0.9], [-1.6, 0.9], [0, 0.9], [0, -0.9]]) {
        const [qx, qz] = spot(t + a, off + c)
        if (inBuilding(qx, qz) || roadGap(qx, qz) < 0.3) ok = false
      }
      if (ok) {
        add('skip', sit(x, z, 0, nx, nz), { b })
        claim(x, z, 1.7)
        front = !beside
      }
    }
    if (wantBricks && gap >= 2.8 && (!front || bays >= 3)) {
      const [x, z] = spot(first + 1.3, 2)
      let ok = free(x, z, 0.8)
      for (const [a, c] of [[0, 0], [-0.55, -0.45], [0.9, -0.45], [0.9, 0.53], [-0.55, 0.53]]) {
        const [qx, qz] = spot(first + 1.3 + a, 2 + c)
        if (inBuilding(qx, qz) || roadGap(qx, qz) < 0.3) ok = false
      }
      if (ok) {
        add('brickstack', sit(x, z, 0, nx, nz), { b })
        claim(x, z, 0.9)
      }
    }
  }

  // ---- security cameras: a pole on the left pavement, the camera 4.8 m up ------------------------
  const camera = (e, s, u, look, cur) => {
    const p = at(e, s, u, cur), side = sign(u), x = p.x, z = p.z
    if (!builtUp(x, z, p.lx * side, p.lz * side) || !room(x, z, 0.3, 0.6) || !free(x, z, 0.5) || lamp(e, s, u > 0)) return false
    let [dx, dz] = look(p, side)
    const d = hypot(dx, dz) || 1
    dx /= d; dz /= d
    const y = ground(x, z) + paveTop(e)
    const head = add('cctv', stand(x + dx * 0.06, y + 4.8, z + dz * 0.06, dx, dz), { e })
    add('pole', stand(x, y, z, dx, dz), { e, mate: head })
    claim(x, z, 0.5)
    return true
  }
  // At junctions of the bigger streets, on the approach of the biggest, looking at the junction.
  const arms = new Map()
  for (const e of tile.edges)
    for (const end of [0, 1]) {
      const key = end ? e.b : e.a
      if (!arms.has(key)) arms.set(key, [])
      arms.get(key).push({ e, end, seed: edgeSeed(e) })
    }
  for (const list of arms.values()) {
    if (list.length < 3 || !list.some((a) => a.e.kind <= 4)) continue
    if (++steps % 10 === 0) yield out
    const reach = max(...list.map((a) => a.e.width / 2))
    const order = list.filter((a) => a.e.kind >= 2 && a.e.kind <= 7 && plain(a.e) && a.e.len >= 18).sort((a, b) => a.e.kind - b.e.kind || a.seed - b.seed)
    place: for (const { e, end } of order) {
      const n = e.pts.length / 2, jx = e.pts[end ? 2 * n - 2 : 0], jz = e.pts[end ? 2 * n - 1 : 1]
      const back = reach + 4.5, cur = {}
      // Traffic coming to the junction along this arm has the pole on its left.
      for (let k = 0; k < 3; k++) {
        const d = back + 3 * k
        if (d > e.len - 3) break
        if (camera(e, end ? e.len - d : d, (end ? 1 : -1) * (e.width / 2 + 1.2), (p) => [jx - p.x, jz - p.z], cur)) break place
      }
    }
  }
  // And every 150 to 250 m along the main streets, looking up the road at what comes towards it.
  for (const e of tile.edges) {
    if (++steps % 8 === 0) yield out
    if (e.kind < 2 || e.kind > 4 || !plain(e) || e.len < 70) continue
    const r = rng(edgeSeed(e) ^ 0xcc7f), space = 150 + 100 * r(), cur = {}
    for (let s = 30 + r() * space; s < e.len - 30; s += space) {
      const side = e.flags & F.oneway || r() < 0.5 ? 1 : -1, keep = r() < share
      if (keep) camera(e, s, side * (e.width / 2 + 1.2), (p, sd) => [-p.lx * sd * 0.6 - p.fx * sd * 0.8, -p.lz * sd * 0.6 - p.fz * sd * 0.8], cur)
    }
  }

  // ---- rubbish: bags on the pavement, litter there and in the gutter ----------------------------
  for (const e of tile.edges) {
    if (++steps % 8 === 0) yield out
    if (e.kind < 2 || e.kind > 8 || !plain(e) || e.len < 14) continue
    // Some streets are clean, most carry a little, a few are a mess. The hash decides, nothing else.
    const q = rng(streetSeed(e) ^ 0x2bb1)()
    if (q < 0.42) continue
    const space = q < 0.82 ? 55 : 14, half = e.width / 2, top = roadTop(e), kerb = paveTop(e), cur = {}
    for (const side of [1, -1]) {
      const r = rng(seedOf(edgeSeed(e), side, 77))
      for (let s = 6 + r() * space; s < e.len - 6; s += space * (0.4 + 1.2 * r())) {
        const what = r(), off = r(), a = r() * 2 * PI, keep = r(), size = 0.55 + 0.25 * r()
        if (what < 0.3) {
          // A pile of bags, clear of the kerb.
          const p = at(e, s, side * (half + 0.8 + 0.9 * off), cur)
          if (keep >= share || !builtUp(p.x, p.z, p.lx * side, p.lz * side) || !room(p.x, p.z, 0.6, 0.1) || !free(p.x, p.z, 0.7)) continue
          add('bags', sit(p.x, p.z, kerb, sin(a), cos(a)), { e })
          claim(p.x, p.z, 0.7)
        } else if (!low) {
          // Flat litter: in the gutter, or blown against the paving.
          const gutter = what < 0.72 && s > 8 && s < e.len - 8
          const p = at(e, s, side * (gutter ? half - 0.55 : half + 0.75 + 1.1 * off), cur)
          if (!builtUp(p.x, p.z, p.lx * side, p.lz * side)) continue
          if (gutter ? roadGap(p.x, p.z, e) < 0.9 || inBuilding(p.x, p.z) : !room(p.x, p.z, 0.5, 0.15)) continue
          add('litter', sit(p.x, p.z, (gutter ? top : kerb) + 0.004, sin(a), cos(a), gutter ? size : size + 0.2), { e, gutter })
        }
      }
    }
  }

  // ---- potholes: in the wheel tracks of the smaller streets -------------------------------------
  for (const e of tile.edges) {
    if (++steps % 8 === 0) yield out
    if (e.kind < 2 || e.kind > 8 || e.lift || e.flags & (F.bridge | F.tunnel | F.unpaved) || e.len < 20) continue
    // Three streets in ten are sound, half have a hole now and then, two in ten are bad.
    const q = condition(e)
    if (q < SOUND) continue
    const rate = (q < BAD ? 1 / 95 : 1 / 21) * (e.kind <= 3 ? 0.12 : e.kind <= 5 ? 0.45 : 1)
    // They come in groups of one to four where the surface has failed.
    const space = 2.1 / rate, half = e.width / 2, top = roadTop(e), cur = {}, strip = closed.get(e)
    const oneway = e.flags & F.oneway, lanes = oneway ? max(1, e.lanes) : max(1, e.lanes >> 1), lw = min(3.4, e.width / (oneway ? lanes : 2 * lanes))
    const r = rng(edgeSeed(e) ^ 0x90f3), giant = rng(edgeSeed(e) ^ 0x6a7), mine = []
    for (let s = 7 + r() * space; s < e.len - 7; s += space * (0.35 + 1.3 * r())) {
      const g = r(), group = g < 0.4 ? 1 : g < 0.65 ? 2 : g < 0.85 ? 3 : 4
      for (let k = 0; k < group; k++) {
        const ds = k ? (r() - 0.5) * 7 : 0, lane = floor(r() * lanes), way = r() < 0.5 ? 1 : -1, track = r() < 0.5 ? 1 : -1, wander = (r() - 0.5) * 0.3
        // From a ravelled patch the size of a hand to a crater that swallows a wheel: most are
        // small, a few are huge, and the bigger the deeper.
        const size = r() ** 2.2
        let rad = HOLE_R[0] + (1.5 - HOLE_R[0]) * size
        let depth = max(HOLE_DEPTH[0], 0.02 + 0.17 * sqrt(size) + 0.05 * r())
        const long = 1 + 0.35 * r()
        // On a ruined street one in eight has been left for years: most of a lane wide, knee deep.
        const big = giant()
        if (q >= BAD && big < 0.125) {
          rad = min(1.5 + 7.2 * big, max(0.6, half - 0.9))
          depth = min(HOLE_DEPTH[1], 0.26 + 1.28 * big)
        }
        const d = s + ds, lim = half - rad - 0.12
        if (d < 7 || d > e.len - 7 || lim < 0.2 || (strip && d > strip.from - 1 && d < strip.to + 1)) continue
        const mid = oneway ? (lane - (lanes - 1) / 2) * lw : way * (lane + 0.5) * lw
        const u = max(-lim, min(lim, mid + track * min(0.78, max(0.2, lw / 2 - 0.2)) + wander))
        const p = at(e, d, u, cur)
        if (roadGap(p.x, p.z, e) < rad + 0.3 || mine.some((h) => hypot(h.x - p.x, h.z - p.z) < h.r + rad + 0.15)) continue
        // The patch is drawn 1.5 cm above the tar, longer along the street than across it.
        const k1 = rad / 0.9, m = sit(p.x, p.z, top + 0.015, -p.lx, -p.lz, k1 * long, k1, depth)
        const hole = { x: p.x, y: m[13] - 0.015, z: p.z, r: rad, depth, e, m }
        mine.push(hole)
        potholes.push(hole)
      }
    }
  }
  return out
}

// ---- shapes ------------------------------------------------------------------------------------
// Built here from boxes and cylinders, in the vertex format of the asset pack: position, normal
// and 'paint' (the colour, square-rooted, in bytes). parts: [geometry, colour or (x, y, z) => colour].
function shape(name, parts) {
  const position = [], normal = [], paint = []
  for (const [g, colour] of parts) {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, n = flat.attributes.normal
    for (let i = 0; i < p.count; i += 3) {
      // One colour to a face, chosen by where its middle is.
      const c = typeof colour === 'function' ? colour((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3) : colour
      for (let k = i; k < i + 3; k++) {
        position.push(p.getX(k), p.getY(k), p.getZ(k))
        normal.push(n.getX(k), n.getY(k), n.getZ(k))
        paint.push(round(sqrt(c[0]) * 255), round(sqrt(c[1]) * 255), round(sqrt(c[2]) * 255), 0)
      }
    }
    if (flat !== g) flat.dispose()
    g.dispose()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.name = name
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(paint), 4, true))
  return geometry
}
// The stock materials read 'color'. paint is the colour's square root, as in the other packs.
function shade(geometry) {
  const p = geometry.attributes.paint, c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++)
    for (let k = 0; k < 3; k++) {
      const v = p.array[4 * i + k] / 255
      c[3 * i + k] = v * v
    }
  geometry.setAttribute('color', new THREE.BufferAttribute(c, 3))
  return geometry
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const BUILT = {
  // A camera post: 5 m of galvanised tube on a base plate.
  pole: () => shape('pole', [
    [new THREE.CylinderGeometry(0.05, 0.065, 5, 6).translate(0, 2.5, 0), TONE.steel],
    [box(0.24, 0.03, 0.24, 0, 0.015, 0), TONE.steel],
  ]),
  // The camera alone. Origin: the back of its plate, which goes against the post. It looks along +z.
  cctv: () => shape('cctv', [
    [box(0.12, 0.18, 0.016, 0, 0, 0.008), TONE.steel],
    [box(0.03, 0.03, 0.3, 0, 0.02, 0.16), TONE.steel],
    [box(0.11, 0.1, 0.3, 0, -0.1, 0.36).rotateX(0.2), TONE.white],
    [box(0.135, 0.012, 0.36, 0, -0.04, 0.37).rotateX(0.2), TONE.white],
    [box(0.06, 0.06, 0.02, 0, -0.1, 0.515).rotateX(0.2), TONE.black],
  ]),
  bags: () => shape('bags', [
    [new THREE.IcosahedronGeometry(1, 0).scale(0.4, 0.27, 0.36).translate(-0.2, 0.25, -0.02), TONE.black],
    [new THREE.IcosahedronGeometry(1, 0).scale(0.36, 0.24, 0.33).rotateY(1).translate(0.36, 0.22, 0.1), TONE.black],
    [new THREE.IcosahedronGeometry(1, 0).scale(0.33, 0.21, 0.3).rotateY(2.2).translate(0.02, 0.19, 0.36), TONE.dark],
  ]),
  // Scraps of paper, card and plastic lying flat, a centimetre up.
  litter: () => shape('litter', [
    [0.24, 0.17, -0.3, -0.1, 0.4, TONE.paper], [0.3, 0.21, 0.28, 0.3, 1.3, TONE.card], [0.16, 0.11, 0.05, 0.05, 2.2, TONE.white], [0.12, 0.07, -0.38, 0.38, 0.9, TONE.blue],
    [0.2, 0.14, 0.42, -0.14, 2.9, TONE.paper], [0.1, 0.1, -0.05, 0.42, 0.2, TONE.red], [0.26, 0.09, 0.12, -0.2, 1.8, TONE.dark], [0.14, 0.1, -0.2, 0.2, 2.5, TONE.card],
  ].map(([w, d, x, z, turn, tone]) => [new THREE.PlaneGeometry(w, d).rotateX(-PI / 2).rotateY(turn).translate(x, 0.01, z), tone])),
  // A builder's skip: sloping ends, open top.
  skip: () => {
    const tub = box(3.2, 1.13, 1.8, 0, 0.685, 0), p = tub.attributes.position
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.5) p.setX(i, p.getX(i) * 0.72)
    tub.computeVertexNormals()
    return shape('skip', [
      [tub, TONE.yellow],
      [new THREE.PlaneGeometry(3.04, 1.64).rotateX(-PI / 2).translate(0, 1.255, 0), TONE.dark],
      [box(0.12, 0.12, 1.7, -0.9, 0.06, 0), TONE.dark], [box(0.12, 0.12, 1.7, 0.9, 0.06, 0), TONE.dark],
    ])
  },
  // Orange with a white band, on a square foot.
  cone: () => shape('cone', [
    [new THREE.CylinderGeometry(0.03, 0.135, 0.67, 8, 3, true).translate(0, 0.365, 0), (x, y) => (y > 0.26 && y < 0.47 ? TONE.white : TONE.orange)],
    [box(0.36, 0.03, 0.36, 0, 0.015, 0), TONE.orange],
  ]),
  // A red and white board on two feet, 2 m long.
  barrier: () => shape('barrier', [
    ...[-0.75, -0.25, 0.25, 0.75].map((x, i) => [box(0.5, 0.22, 0.04, x, 0.74, 0), i % 2 ? TONE.white : TONE.red]),
    ...[-0.75, -0.25, 0.25, 0.75].map((x, i) => [box(0.5, 0.12, 0.04, x, 0.4, 0), i % 2 ? TONE.red : TONE.white]),
    [box(0.06, 0.9, 0.06, -0.85, 0.45, 0), TONE.zinc], [box(0.06, 0.9, 0.06, 0.85, 0.45, 0), TONE.zinc],
    [box(0.1, 0.05, 0.48, -0.85, 0.025, 0), TONE.dark], [box(0.1, 0.05, 0.48, 0.85, 0.025, 0), TONE.dark],
  ]),
  // A warning triangle on a folding frame. No lettering and no symbol anyone owns.
  sign_works: () => shape('sign_works', [
    [new THREE.CylinderGeometry(0.5, 0.5, 0.02, 3).rotateX(PI / 2).rotateZ(PI).translate(0, 0.84, 0.1).rotateX(-0.2), TONE.red],
    [new THREE.CylinderGeometry(0.36, 0.36, 0.022, 3).rotateX(PI / 2).rotateZ(PI).translate(0, 0.84, 0.103).rotateX(-0.2), TONE.white],
    [box(0.16, 0.1, 0.024, 0, 0.74, 0.104).rotateX(-0.2), TONE.black],
    [box(0.04, 1.0, 0.04, -0.36, 0.5, 0.1).rotateX(-0.2), TONE.zinc], [box(0.04, 1.0, 0.04, 0.36, 0.5, 0.1).rotateX(-0.2), TONE.zinc],
    [box(0.04, 1.0, 0.04, 0, 0.5, 0).rotateX(0.38), TONE.zinc],
  ]),
  // One bay: 2.6 m wide, 2 m to the boards, 1.25 m out from the wall. The next goes on top.
  scaffold: () => shape('scaffold', [
    ...[[-1.27, 0.05], [1.27, 0.05], [-1.27, 1.2], [1.27, 1.2]].map(([x, z]) => [box(0.05, 2.1, 0.05, x, 1.05, z), TONE.zinc]),
    [box(2.54, 0.05, 0.05, 0, 1.93, 0.05), TONE.zinc], [box(2.54, 0.05, 0.05, 0, 1.93, 1.2), TONE.zinc],
    [box(0.05, 0.05, 1.15, -1.27, 1.93, 0.625), TONE.zinc], [box(0.05, 0.05, 1.15, 1.27, 1.93, 0.625), TONE.zinc],
    [box(2.54, 0.04, 0.04, 0, 1.0, 1.2), TONE.zinc],
    [box(3.2, 0.04, 0.04, 0, 0, 0).rotateZ(0.64).translate(0, 0.98, 1.24), TONE.zinc],
    [box(2.5, 0.04, 1.1, 0, 1.98, 0.63), TONE.timber],
  ]),
  sandpile: () => shape('sandpile', [[new THREE.SphereGeometry(1, 8, 3, 0, 2 * PI, 0, PI / 2).scale(0.84, 0.8, 0.84), TONE.sand]]),
  brickstack: () => shape('brickstack', [
    [box(1.1, 0.12, 0.9, 0, 0.06, 0), TONE.timber],
    [box(1.0, 0.62, 0.8, 0, 0.43, 0), TONE.brick],
    [box(0.22, 0.07, 0.1, 0.74, 0.035, 0.2).rotateY(0.3), TONE.brick], [box(0.22, 0.07, 0.1, 0.72, 0.035, -0.2), TONE.brick],
  ]),
}
// A pothole is a real hole, in meshes that share one list of places. One unit deep, about 0.9 across;
// the matrix gives it its size and depth.
//   lid    the outline, never seen. Drawn twice: first it marks in the stencil where the road shows inside
//          it (not where a car stands in front), then it wipes the depth the road and the ground left
//          there, so that what lies deeper can be drawn
//   bowl   broken tar edge, the gravel layer under it, and a floor of soil and stones, below the road
//   rim    the crumbled tar around it, fading into the road
const SIDES = 24
function potholeShapes() {
  const random = rng(0x707e)
  const edge = Array.from({ length: SIDES }, () => 0.84 + 0.1 * random())
  const ringAt = (k, i, r) => { const a = ((i % SIDES) / SIDES) * 2 * PI; return [cos(a) * edge[i % SIDES] * r, sin(a) * edge[i % SIDES] * r] }
  const build = (name, rings, middle) => {
    const position = [], colour = [], index = []
    for (const [k, ring] of rings.entries())
      for (let i = 0; i < SIDES; i++) {
        const [x, z] = ringAt(k, i, ring.r + (ring.rag ?? 0) * (random() - 0.5))
        position.push(x, ring.y + (ring.rough ?? 0) * (random() - 0.5), z)
        const tone = 0.85 + 0.3 * random()
        colour.push(...ring.c.map((c) => c * tone), ring.a ?? 1)
      }
    // Wound so that the face looks up or inwards.
    for (let k = 0; k + 1 < rings.length; k++)
      for (let i = 0; i < SIDES; i++) {
        const a = k * SIDES + i, b = k * SIDES + ((i + 1) % SIDES), c = a + SIDES, d = b + SIDES
        if (rings[k + 1].r < rings[k].r) index.push(a, c, b, b, c, d)
        else index.push(a, b, c, b, d, c)
      }
    if (middle) {
      const from = (rings.length - 1) * SIDES, m = position.length / 3
      position.push(0, middle.y, 0); colour.push(...middle.c, 1)
      for (let i = 0; i < SIDES; i++) index.push(from + i, m, from + ((i + 1) % SIDES))
    }
    const g = new THREE.BufferGeometry()
    g.name = name
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
  }
  const tar = [0.032, 0.032, 0.034], base = [0.13, 0.105, 0.08], soil = [0.115, 0.075, 0.05]
  return {
    lid: build('pothole-lid', [{ r: 1, y: 0, c: tar }], { y: 0, c: tar }),
    bowl: build('pothole-bowl', [
      { r: 1.002, y: 0, c: tar }, { r: 0.975, y: -0.3, c: tar }, { r: 0.9, y: -0.36, c: base, rag: 0.05 },
      { r: 0.72, y: -0.74, c: base, rag: 0.08, rough: 0.12 }, { r: 0.42, y: -0.93, c: soil, rag: 0.08, rough: 0.14 },
    ], { y: -1, c: soil }),
    rim: build('pothole', [{ r: 0.99, y: 0, c: [0.075, 0.07, 0.064], a: 0.95 }, { r: 1.07, y: 0, c: [0.11, 0.1, 0.088], a: 0.7, rag: 0.08 }, { r: 1.24, y: 0, c: [0.12, 0.105, 0.088], a: 0, rag: 0.1 }]),
  }
}
// No two alike: each hole's outline is pushed in and out by where it lies, the same in all three meshes.
const RAGGED = /* glsl */ `
  { float at = atan(position.z, position.x), s = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
    transformed.xz *= 1.0 + 0.11 * sin(2.0 * at + s) + 0.07 * sin(3.0 * at + 2.1 * s) + 0.04 * sin(7.0 * at + 3.7 * s); }`
const trianglesOf = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3

// ---- the scene object --------------------------------------------------------------------------
// load: fetch the model pack. Off under Node, where the built-in shapes stay.
// The ground plan of the things that stay put, as circles a car is pushed out of. Each item's
// matrix gives where it stands and which way it faces: columns 0 (its right) and 2 (its front).
const SOLID = 8
export function footprints(items) {
  const out = []
  const put = (it, right, front, r, prop) => {
    const m = it.m, sx = hypot(m[0], m[2]) || 1, sz = hypot(m[8], m[10]) || 1
    out.push({ prop, x: it.x + (m[0] / sx) * right + (m[8] / sz) * front, y: it.y, z: it.z + (m[2] / sx) * right + (m[10] / sz) * front, r })
  }
  // A skip is 3.2 m by 1.8 m: three circles along it.
  for (const it of items.skip ?? []) for (const a of [-1.05, 0, 1.05]) put(it, a, 0, 0.88, 'skip')
  for (const it of items.brickstack ?? []) put(it, 0, 0, 0.62, 'brickstack')
  for (const it of items.sandpile ?? []) put(it, 0, 0, 0.6, 'sandpile')
  // Scaffolding: the two outer legs of each bay at street level. Upper lifts stand on these.
  const seen = new Set()
  for (const it of items.scaffold ?? []) {
    const key = Math.round(it.x * 4) + ':' + Math.round(it.z * 4)
    if (seen.has(key)) continue
    seen.add(key)
    let low = it
    for (const o of items.scaffold) if (o !== it && abs(o.x - it.x) < 0.05 && abs(o.z - it.z) < 0.05 && o.y < low.y) low = o
    for (const a of [-1.27, 1.27]) put(low, a, 1.2, 0.14, 'scaffold')
  }
  return out
}

// works, sites: shares of streets and buildings (RATES). low halves the bags, the cameras along
// streets and the building sites and leaves the litter out; roadworks and potholes stay as they are.
export function createExtras({ scene = null, low = false, stamp = '', base, load = typeof document !== 'undefined', works: worksRate = RATES.works, sites: sitesRate = RATES.sites } = {}) {
  const group = new THREE.Group()
  group.name = 'street-extras'
  scene?.add(group)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 })
  // Faces of kind 1 in the pack (tools/street_extras.py GLOSS: the refuse bags) are shiny plastic:
  // paint's alpha is kind / 7.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 paint;\nvarying float vGloss;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = step(0.08, paint.a) * step(paint.a, 0.2);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.2, vGloss);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - vGloss;')
  }
  material.customProgramCacheKey = () => 'kassie-extras-gloss'
  // Litter lies on the paving and a pothole in the tar: both are pulled towards the eye a little,
  // so the surface under them never shows through.
  const flatMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const holeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  // Crumbs, not a painted band: the rim is broken up into grains that thin out into the road.
  holeMaterial.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRim;').replace('#include <begin_vertex>', '#include <begin_vertex>' + RAGGED + '\nvRim = (instanceMatrix * vec4(transformed, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vRim;
float crumb(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float crumbs(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(crumb(i), crumb(i + vec2(1, 0)), f.x), mix(crumb(i + vec2(0, 1)), crumb(i + 1.0), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float broken = 0.6 * crumbs(vRim.xz * 9.0) + 0.4 * crumbs(vRim.xz * 38.0);
  diffuseColor.rgb *= 0.55 + 0.9 * crumbs(vRim.xz * 55.0);
  diffuseColor.a = smoothstep(0.75 - diffuseColor.a, 0.95 - diffuseColor.a, broken);`)
  }
  holeMaterial.customProgramCacheKey = () => 'kassie-pothole-rim'
  const lidMaterial = new THREE.ShaderMaterial({
    colorWrite: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -6,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>' + RAGGED + '\n#include <project_vertex>\n}',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
  })
  const wipeMaterial = new THREE.ShaderMaterial({
    colorWrite: false, depthWrite: true, depthFunc: THREE.AlwaysDepth,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.ZeroStencilOp,
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>' + RAGGED + '\n#include <project_vertex>\n}',
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0); gl_FragDepth = 1.0; }',
  })
  // Rain stands in the hole: below the water line the floor is drawn as a flat, still surface.
  const pooled = { value: 0 }
  const bowlMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 })
  bowlMaterial.customProgramCacheKey = () => 'kassie-pothole-bowl'
  bowlMaterial.onBeforeCompile = (s) => {
    s.uniforms.uPool = pooled
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uPool;\nvarying vec3 vHole;\nvarying float vDeep;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nfloat waterLine = mix(-1.3, -0.42, uPool);\nif (position.y < waterLine) objectNormal = vec3(0.0, 1.0, 0.0);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + RAGGED + '\nvDeep = position.y;\ntransformed.y = max(transformed.y, waterLine);\nvHole = (instanceMatrix * vec4(transformed, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPool;
varying vec3 vHole;
varying float vDeep;
float holeHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Loose stones: each a rounded lump, high in the middle.
vec2 stones(vec2 p) {
  vec2 c = floor(p), f = fract(p), best = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j)), h = vec2(holeHash(c + g), holeHash(c + g + 19.0));
    float k = 1.0 - length(g + h - f) / (0.35 + 0.4 * h.x);
    if (k > best.x) best = vec2(k, h.y);
  }
  return best;
}
float gHoleBump, gHoleWater;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec2 rubble = stones(vHole.xz * 13.0 + vHole.y * 7.0), grit = stones(vHole.xz * 47.0 + vHole.y * 31.0);
  float under = smoothstep(-0.3, -0.4, vDeep);
  gHoleWater = uPool * smoothstep(-0.4, -0.46, vDeep);
  diffuseColor.rgb *= 0.72 + 0.5 * grit.x * grit.y + 0.3 * (holeHash(floor(vHole.xz * 90.0)) - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.062, 0.05), vec3(0.25, 0.21, 0.165), rubble.y * rubble.y) * (0.45 + 0.7 * rubble.x), under * smoothstep(0.12, 0.3, rubble.x) * step(0.45, rubble.y));
  // Little sky reaches the foot of the walls.
  diffuseColor.rgb *= mix(1.0, 0.62, smoothstep(0.0, -0.45, vDeep)) * mix(1.0, 1.35, smoothstep(-0.75, -1.0, vDeep));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.037, 0.026), 0.96 * gHoleWater);
  gHoleBump = (0.022 * rubble.x * step(0.45, rubble.y) + 0.005 * grit.x) * under * (1.0 - gHoleWater) * (1.0 - smoothstep(8.0, 30.0, length(vViewPosition)));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.06, gHoleWater);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { vec3 hx = dFdx(-vViewPosition), hy = dFdy(-vViewPosition), h1 = cross(hy, normal), h2 = cross(normal, hx);
    float hd = dot(hx, h1);
    if (abs(hd) > 1e-7) normal = normalize(abs(hd) * normal - sign(hd) * (dFdx(gHoleBump) * h1 + dFdy(gHoleBump) * h2)); }`)
  }
  const wear = createWear() // the holes, as the wheels feel them
  const slots = {} // prop -> { mesh, triangles, cap }
  const holeShapes = potholeShapes(), sunk = []
  holeShapes.wipe = holeShapes.lid
  const capFor = (name, triangles) => max(1, min(PROPS[name].cap, floor(PROPS[name].budget / triangles)))
  for (const name in PROPS) {
    const geometry = name === 'pothole' ? holeShapes.rim : shade(BUILT[name]())
    const flat = name === 'pothole' || name === 'litter'
    const mesh = new THREE.InstancedMesh(geometry, name === 'pothole' ? holeMaterial : name === 'litter' ? flatMaterial : material, PROPS[name].cap)
    mesh.name = 'extras-' + name
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.count = 0
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // Only what stands tall enough to matter throws a shadow. What lies flat takes the shadows
    // that fall on the road, and throws none.
    mesh.castShadow = !low && !!PROPS[name].shadow
    mesh.receiveShadow = flat
    if (name === 'pothole') mesh.renderOrder = -3
    group.add(mesh)
    slots[name] = { mesh, triangles: trianglesOf(geometry), cap: 0 }
    if (name === 'pothole')
      for (const [part, mat, order] of [['lid', lidMaterial, 50], ['wipe', wipeMaterial, 51], ['bowl', bowlMaterial, 52]]) {
        // After the road and the ground, one straight after the other.
        const m = new THREE.InstancedMesh(holeShapes[part], mat, 1)
        m.instanceMatrix = mesh.instanceMatrix
        m.name = 'extras-pothole-' + part
        m.frustumCulled = m.matrixAutoUpdate = false
        m.receiveShadow = part === 'bowl'
        m.renderOrder = order
        m.count = 0
        group.add(m)
        sunk.push(m)
        slots[name].triangles += trianglesOf(holeShapes[part])
      }
    slots[name].cap = capFor(name, slots[name].triangles)
  }
  let gone = false, stale = true
  const ready = !load ? Promise.resolve(false) : streetPack('extras-props', base, stamp ? '?v=' + stamp : '').then((pack) => {
    let swapped = 0
    for (const g of pack) {
      const slot = slots[g.name]
      if (gone || !slot || g.name === 'pothole' || g.name === 'pole' || !g.attributes.paint) { g.dispose(); continue }
      // The instances stay where they are: only the shape they are drawn with changes.
      slot.mesh.geometry.dispose()
      slot.mesh.geometry = shade(g)
      slot.triangles = trianglesOf(g)
      slot.cap = capFor(g.name, slot.triangles)
      swapped++
    }
    stale = true
    return swapped > 0
  }).catch(() => false)

  const tiles = new Map() // tile id -> { tile, items, potholes, works, terrain }
  const live = Object.fromEntries(KINDS.map((k) => [k, 0]))
  const knockable = new Map() // KNOCK grid -> things a car can knock over
  const holes = new Map() // HOLE grid -> potholes
  const closed = new Map() // street -> its roadworks strip
  const solid = new Map() // SOLID grid -> circles that stop a car: skips, brick stacks, sand, scaffold legs
  const flying = [] // what has been struck and has not come to rest
  const motion = { fx: 0, fz: 0, speed: 0 }
  let since = 0, lastX = Infinity, lastZ = Infinity, shown = 0, drawn = 0, fill = 0
  const order = []

  const file = (grid, size, x, z, r, item) => {
    for (let cx = floor((x - r) / size); cx <= floor((x + r) / size); cx++)
      for (let cz = floor((z - r) / size); cz <= floor((z + r) / size); cz++) {
        const k = cellKey(cx, cz)
        if (!grid.has(k)) grid.set(k, [])
        grid.get(k).push(item)
      }
  }
  const unfile = (grid, size, x, z, r, item) => {
    for (let cx = floor((x - r) / size); cx <= floor((x + r) / size); cx++)
      for (let cz = floor((z - r) / size); cz <= floor((z + r) / size); cz++) {
        const k = cellKey(cx, cz), list = grid.get(k)
        if (!list) continue
        const i = list.indexOf(item)
        if (i >= 0) list.splice(i, 1)
        if (!list.length) grid.delete(k)
      }
  }

  // Where a struck thing is now: tipped over about the foot it was struck at, and carried along.
  const turn = new THREE.Matrix4(), spin = new THREE.Matrix4(), own = new THREE.Matrix4(), axis = new THREE.Vector3()
  // Rigid bodies for what is thrown, once the engine is in (it is fetched a little after the start,
  // when the streets are up). Until then, and on low, things fly on the drawn arc below.
  const physics = load && !low ? createPhysics() : null
  if (physics) setTimeout(() => !gone && physics.warm(), 6000)
  const at = new THREE.Vector3(), twist = new THREE.Quaternion(), stretch = new THREE.Vector3(), box = new THREE.Box3(), ONE = new THREE.Vector3(1, 1, 1)
  // A body the shape of the thing, from its model's bounds; its pose at the start is kept so the
  // instance can follow the body: drawn = body now × body at the start⁻¹ × instance at the start.
  function launch(f, it, rec) {
    const spec = LOOSE[it.prop], geometry = slots[it.prop]?.mesh.geometry
    if (!physics?.ready || !spec.body || !geometry || it.mate) return
    geometry.boundingBox ?? geometry.computeBoundingBox()
    own.fromArray(it.m).decompose(at, twist, stretch)
    box.copy(geometry.boundingBox)
    const half = box.getSize(axis).multiply(stretch).multiplyScalar(0.5)
    const centre = box.getCenter(new THREE.Vector3()).multiply(stretch).applyQuaternion(twist).add(at)
    const body = physics.add({
      shape: spec.body, half: spec.body === 'cone' ? { y: half.y, r: max(half.x, half.z) } : { x: max(0.05, half.x), y: max(0.05, half.y), z: max(0.05, half.z) },
      at: centre, rotation: { x: twist.x, y: twist.y, z: twist.z, w: twist.w },
      velocity: { x: f.vx, y: f.vy, z: f.vz }, spin: { x: f.ax * f.rate, y: f.turn, z: f.az * f.rate },
      mass: spec.mass, restitution: spec.bounce, friction: it.prop === 'bags' ? 1.2 : 0.8,
      ground: (x, z) => rec.terrain.height(x, z), lift: f.lift,
    })
    if (!body) return
    f.body = body
    f.start = new THREE.Matrix4().compose(centre, twist, ONE).invert()
  }
  function pose(it, array, n) {
    const f = it.fly
    if (f.body) {
      const p = f.body.translation(), q = f.body.rotation()
      turn.compose(at.set(p.x, p.y, p.z), twist.set(q.x, q.y, q.z, q.w), ONE).multiply(f.start).multiply(own.fromArray(it.m))
    } else {
      turn.makeRotationAxis(axis.set(f.ax, 0, f.az), f.tilt)
      if (f.spin) turn.multiply(spin.makeRotationY(f.spin))
      turn.setPosition(f.x, f.y, f.z)
      own.fromArray(it.m)
      own.elements[12] -= f.x0; own.elements[13] -= f.y0; own.elements[14] -= f.z0
      turn.multiply(own)
    }
    // Cleared away at the end: it shrinks to nothing where it lies.
    const k = min(1, (f.life - f.t) / 0.5), el = turn.elements
    if (k < 1) for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) el[i] *= max(0.0001, k)
    turn.toArray(array, n * 16)
  }
  function refill(x, z) {
    stale = false; since = 0; lastX = x; lastZ = z
    fill++
    order.length = 0
    for (const t of tiles.values()) {
      // Streets are cut at the tile's edge, so nothing of a tile is more than a few metres outside it.
      const x0 = t.tile.tx * 500, z1 = -t.tile.ty * 500
      t.far = hypot(max(x0 - x, 0, x - x0 - 500), max(z1 - 500 - z, 0, z - z1)) - 20
      order.push(t)
    }
    order.sort((a, b) => a.far - b.far)
    shown = drawn = 0
    for (const name in slots) {
      const slot = slots[name], reach = PROPS[name].reach, reach2 = reach * reach, array = slot.mesh.instanceMatrix.array
      let n = 0
      for (const t of order) {
        if (t.far > reach) break
        for (const it of name === 'pothole' ? t.potholes : t.items[name]) {
          if (n >= slot.cap) break
          if (it.dead || it.b?.down || (it.x - x) ** 2 + (it.z - z) ** 2 > reach2) continue
          if (it.fly) pose(it, array, n)
          else array.set(it.m, n * 16)
          it.n = n++
          it.fill = fill
        }
      }
      slot.mesh.count = n
      if (name === 'pothole') for (const m of sunk) m.count = n
      slot.mesh.instanceMatrix.needsUpdate = true
      shown += n
      drawn += n * slot.triangles
    }
  }
  function animate(dt) {
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i]
      f.t += dt
      if (f.t >= f.life) {
        for (const it of f.items) { it.dead = true; it.fly = null }
        if (f.body) physics.remove(f.body)
        flying.splice(i, 1)
        stale = true
        continue
      }
      if (f.body) {
        // The engine moves it; nothing to do here but draw.
      } else if (f.thrown) {
        f.vy -= 9.8 * dt
        f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt
        const floorY = f.ground(f.x, f.z) + f.lift + f.lie * min(1, f.tilt / 1.2)
        if (f.y <= floorY) {
          f.y = floorY
          f.vy = f.vy < -1.5 ? -f.vy * 0.3 : 0
          const drag = exp(-dt * 5)
          f.vx *= drag; f.vz *= drag; f.turn *= drag
        }
        f.tilt = min(f.tip, f.tilt + f.rate * dt)
        f.spin += f.turn * dt
      } else {
        // A post goes over slowly at first, then all at once.
        f.rate += (1.5 + 6 * sin(f.tilt)) * dt
        f.tilt = min(f.tip, f.tilt + f.rate * dt)
      }
      for (const it of f.items)
        if (it.fill === fill) {
          const mesh = slots[it.prop].mesh
          pose(it, mesh.instanceMatrix.array, it.n)
          mesh.instanceMatrix.needsUpdate = true
        }
    }
  }
  function knock(it, rec, x, z) {
    const spec = LOOSE[it.prop]
    let dx = it.x - x, dz = it.z - z
    const d = hypot(dx, dz)
    if (d > 1e-3) { dx /= d; dz /= d } else if (motion.fx || motion.fz) { dx = motion.fx; dz = motion.fz } else { dx = 1; dz = 0 }
    // Carried the way the car is going, and shoved aside from where it was caught.
    const u = rng(seedOf(it.x * 10, it.z * 10))
    const v = motion.speed, push = 1.5 + 2 * u()
    let vx = motion.fx * v * 0.75 + dx * (v ? push : 5), vz = motion.fz * v * 0.75 + dz * (v ? push : 5)
    const speed = hypot(vx, vz) || 1
    let wx = vx / speed, wz = vz / speed
    if (it.prop === 'barrier' || it.prop === 'sign_works') {
      // A board falls on its face or on its back, never on its end.
      const zx = it.m[8], zz = it.m[10], l = hypot(zx, zz) || 1, s = wx * zx + wz * zz < 0 ? -1 : 1
      wx = (s * zx) / l; wz = (s * zz) / l
    }
    const thrown = it.prop !== 'pole'
    const f = {
      items: it.mate ? [it, it.mate] : [it], t: 0, life: spec.life, thrown, x0: it.x, y0: it.y, z0: it.z, x: it.x, y: it.y, z: it.z,
      vx: thrown ? vx : 0, vy: thrown ? min(6, 2 + speed * 0.14) : 0, vz: thrown ? vz : 0, ax: wz, az: -wx, tilt: 0, tip: spec.tip, rate: thrown ? 2 + 3 * u() : 0.2,
      spin: 0, turn: thrown && it.prop !== 'barrier' && it.prop !== 'sign_works' ? (u() - 0.5) * 6 : 0, lie: spec.lie, lift: it.y - rec.terrain.height(it.x, it.z), ground: (px, pz) => rec.terrain.height(px, pz),
    }
    for (const part of f.items) part.fly = f
    it.struck = true
    if (thrown) launch(f, it, rec)
    flying.push(f)
    unfile(knockable, KNOCK, it.x, it.z, spec.r, it)
    live[it.prop === 'pole' ? 'cctv' : it.prop]--
  }
  const cars = new WeakMap() // car -> where its wheels were, and the potholes it is still over

  return {
    ready, group,
    // Dress one tile. A generator: step it between frames, or run it through with for...of.
    *furnish(tile, city, terrain) {
      if (gone || tiles.has(tile.id)) return
      const it = plan(tile, city, terrain, { low, works: worksRate, sites: sitesRate })
      let step = it.next()
      while (!step.done) { yield; step = it.next() }
      if (gone || tiles.has(tile.id) || !city.tiles || city.tiles.get(tile.id) !== tile) return
      const rec = { tile, terrain, far: 0, ...step.value }
      tiles.set(tile.id, rec)
      for (const name in rec.items) {
        const spec = LOOSE[name]
        for (const item of rec.items[name]) {
          item.rec = rec
          if (spec) file(knockable, KNOCK, item.x, item.z, spec.r, item)
        }
        if (name !== 'pole') live[name] += rec.items[name].length
      }
      for (const p of rec.potholes) file(holes, HOLE, p.x, p.z, p.r + 0.1, p)
      wear.add(tile, rec.potholes)
      live.pothole += rec.potholes.length
      for (const w of rec.works) closed.set(w.e, w)
      rec.solids = footprints(rec.items)
      for (const c of rec.solids) file(solid, SOLID, c.x, c.z, c.r, c)
      stale = true
    },
    clear(tile) {
      const id = tile.id ?? tile, rec = tiles.get(id)
      if (!rec) return
      tiles.delete(id)
      wear.remove(rec.tile)
      for (const name in rec.items) {
        const spec = LOOSE[name]
        for (const item of rec.items[name]) {
          if (spec && !item.struck) unfile(knockable, KNOCK, item.x, item.z, spec.r, item)
          if (name === 'cctv' ? !item.fly && !item.dead : name !== 'pole' && !item.struck) live[name]--
          item.dead = true
        }
      }
      for (const p of rec.potholes) { unfile(holes, HOLE, p.x, p.z, p.r + 0.1, p); p.gone = true }
      for (const c of rec.solids) unfile(solid, SOLID, c.x, c.z, c.r, c)
      live.pothole -= rec.potholes.length
      for (const w of rec.works) if (closed.get(w.e) === w) closed.delete(w.e)
      for (let i = flying.length - 1; i >= 0; i--) if (flying[i].items[0].rec === rec) {
        if (flying[i].body) physics.remove(flying[i].body)
        flying.splice(i, 1)
      }
      stale = true
    },
    // What a car could knock over within r of (x, z), nearest first: [{ prop, x, y, z }]. For tests and tools.
    loose(x, z, r = 50) {
      const found = new Set()
      for (let cx = floor((x - r) / KNOCK); cx <= floor((x + r) / KNOCK); cx++)
        for (let cz = floor((z - r) / KNOCK); cz <= floor((z + r) / KNOCK); cz++)
          for (const it of knockable.get(cellKey(cx, cz)) ?? []) if (!it.struck && !it.dead && hypot(it.x - x, it.z - z) <= r) found.add(it)
      return [...found].sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z)).map((it) => ({ prop: it.prop, x: it.x, y: it.y, z: it.z }))
    },
    // A car has reached (x, z). Cones, barriers, bags, warning signs and camera posts within its
    // reach (y is the ground there) go over, and lie where they fall until they are cleared away.
    // Returns what was struck, in the shape neon.strike uses, [{ prop, x, y, z, tint, glass }],
    // with two more fields: loose (it was only standing there) and weight (0..1, how much of a
    // knock it is: a cone 0.12, a camera post 1). Skips, scaffolding, sand and bricks stay put.
    strike(x, z, radius = 1.6, y = null) {
      const hit = [], reach = radius * SWATH
      for (let cx = floor((x - reach) / KNOCK); cx <= floor((x + reach) / KNOCK); cx++)
        for (let cz = floor((z - reach) / KNOCK); cz <= floor((z + reach) / KNOCK); cz++) {
          const list = knockable.get(cellKey(cx, cz))
          if (!list) continue
          for (let i = list.length - 1; i >= 0; i--) {
            const it = list[i], spec = LOOSE[it.prop]
            if (it.struck || it.dead || (it.x - x) ** 2 + (it.z - z) ** 2 > (reach + spec.r) ** 2) continue
            if (y !== null && (it.y > y + 3.4 || it.y < y - 2)) continue
            const prop = it.prop === 'pole' ? 'cctv' : it.prop
            hit.push({ prop, x: it.x, y: it.y, z: it.z, tint: TINT[prop], glass: prop === 'cctv', loose: true, weight: spec.weight })
            knock(it, it.rec, x, z)
            // knock() takes it out of every cell it was filed under, this one included.
            i = min(i, list.length)
          }
        }
      if (hit.length) stale = true
      return hit
    },
    // What a car cannot push aside: skips, brick stacks, sand piles and the legs of scaffolding,
    // each as one or more circles. Those within `reach` of (x, z) and near the height y.
    blocks(x, z, reach = 2, y = null) {
      const out = []
      for (let cx = floor((x - reach) / SOLID); cx <= floor((x + reach) / SOLID); cx++)
        for (let cz = floor((z - reach) / SOLID); cz <= floor((z + reach) / SOLID); cz++) {
          const list = solid.get(cellKey(cx, cz))
          if (!list) continue
          for (const c of list) {
            if (out.includes(c) || (c.x - x) ** 2 + (c.z - z) ** 2 > (reach + c.r) ** 2) continue
            if (y !== null && abs(c.y - y) > 2.5) continue
            out.push(c)
          }
        }
      return out
    },
    // The four tyres of a car at (car.x, car.z) heading car.h. Returns null, or the pothole one
    // of them has just dropped into: { depth, r, side (−1 left, +1 right), front, x, y, z }.
    // A pothole speaks once each time the car passes over it, and never to a car in the air.
    jolt(car, body = {}) {
      const base = body.wheelbase ?? 2.6, track = (body.width ?? 1.8) - 0.22
      const fx = sin(car.h), fz = -cos(car.h), rx = cos(car.h), rz = sin(car.h)
      let memo = cars.get(car)
      if (!memo) cars.set(car, (memo = { at: new Float64Array(8), known: false, over: new Set() }))
      // Behind the car again: ready for the next pass.
      const clear = hypot(base / 2, track / 2) + 1.3
      for (const p of memo.over) if (p.gone || (p.x - car.x) ** 2 + (p.z - car.z) ** 2 > (clear + p.r) ** 2) memo.over.delete(p)
      const airborne = car.air > 0.05
      let best = null, wheel = 0
      for (let k = 0; k < 4; k++) {
        const ahead = k < 2 ? base / 2 : -base / 2, across = (k % 2 ? 1 : -1) * track / 2
        const wx = car.x + fx * ahead + rx * across, wz = car.z + fz * ahead + rz * across
        let px = memo.at[2 * k], pz = memo.at[2 * k + 1]
        memo.at[2 * k] = wx; memo.at[2 * k + 1] = wz
        if (airborne || !holes.size) continue
        // The stretch the tyre covered since the last call, so a fast car cannot step over a hole.
        if (!memo.known || (wx - px) ** 2 + (wz - pz) ** 2 > 9) { px = wx; pz = wz }
        const dx = wx - px, dz = wz - pz, l2 = dx * dx + dz * dz
        for (let cx = floor(min(px, wx) / HOLE); cx <= floor(max(px, wx) / HOLE); cx++)
          for (let cz = floor(min(pz, wz) / HOLE); cz <= floor(max(pz, wz) / HOLE); cz++) {
            const list = holes.get(cellKey(cx, cz))
            if (!list) continue
            for (const p of list) {
              if (memo.over.has(p) || (best && p.depth <= best.depth)) continue
              if (Number.isFinite(car.y) && abs(car.y - p.y) > 1.5) continue
              const t = l2 ? max(0, min(1, ((p.x - px) * dx + (p.z - pz) * dz) / l2)) : 0
              if ((p.x - px - dx * t) ** 2 + (p.z - pz - dz * t) ** 2 > (p.r + 0.1) ** 2) continue
              best = p
              wheel = k
            }
          }
      }
      memo.known = true
      if (!best) return null
      memo.over.add(best)
      return { depth: best.depth, r: best.r, side: wheel % 2 ? 1 : -1, front: wheel < 2, x: best.x, y: best.y, z: best.z }
    },
    // How far the road under (x, z) has sunk, as a height: 0 on sound tar, negative in a pothole. With a
    // heading, the mean under a car's four wheels.
    rise: (x, z, h) => wear.rise(x, z, h),
    // The strip of that street closed for roadworks, or null: { e, from, to (metres along it),
    // s0, s1 (the coned line), side: 1 (left of the way), width: 1.6 }.
    works: (e) => closed.get(e) ?? null,
    update(dt, state = {}) {
      const x = state.x ?? 0, z = state.z ?? 0, wet = min(1, max(0, state.wet ?? 0))
      if (Number.isFinite(state.heading)) {
        const way = (state.speed ?? 0) < 0 ? -1 : 1
        motion.fx = sin(state.heading) * way; motion.fz = -cos(state.heading) * way
        motion.speed = min(45, abs(state.speed ?? 0))
      }
      // Rain fills a pothole: darker, and it shows the sky.
      const pool = wet <= 0.25 ? 0 : wet >= 0.8 ? 1 : ((wet - 0.25) / 0.55) ** 2 * (3 - 2 * (wet - 0.25) / 0.55)
      holeMaterial.roughness = 0.95 - 0.87 * pool
      holeMaterial.color.setScalar(1 - 0.5 * pool)
      pooled.value = pool
      since += dt
      if (flying.length) {
        physics?.step(dt)
        animate(dt)
      }
      if (stale || since > 0.5 || hypot(x - lastX, z - lastZ) > 10) refill(x, z)
    },
    // Live numbers per kind: what stands in the loaded tiles and has not been knocked over.
    get counts() { return { ...live } },
    // draws: batches that hold something just now. An empty batch is skipped by the renderer.
    stats: () => ({ props: shown, triangles: drawn, tiles: tiles.size, draws: Object.values(slots).filter((s) => s.mesh.count > 0).length, flying: flying.length, bodies: physics?.count ?? 0 }),
    physics,
    dispose() {
      gone = true
      scene?.remove(group)
      for (const s of Object.values(slots)) { s.mesh.geometry.dispose(); s.mesh.dispose() }
      material.dispose(); flatMaterial.dispose(); holeMaterial.dispose(); lidMaterial.dispose(); wipeMaterial.dispose(); bowlMaterial.dispose()
      for (const m of sunk) m.geometry.dispose()
      for (const rec of tiles.values()) for (const p of rec.potholes) p.gone = true
      tiles.clear(); knockable.clear(); holes.clear(); closed.clear()
      flying.length = 0
      physics?.dispose()
      for (const k of KINDS) live[k] = 0
    },
  }
}
