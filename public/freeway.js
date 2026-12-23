// Open-world freeway races: the line the gates make, and the rival drivers who race along it.
//
// A race is a list of gates along one freeway carriageway (public/map/n1.json and n14.json, made by
// tools/n1_research.py). world.js routes every leg between two gates on the street graph before the
// start; join() makes the legs one line from the start to the finish. Rivals (rivals.js) drive
// that line. Near the player they use the same handling model as the player's car (Racer.steer
// fills the input for drive()); out of sight they glide along the line at the speed they would
// hold there (Racer.glide), so a tile that is not loaded neither stops them nor drops them.
//
//   const legs = await plan(gates, read)    gates: [[name, x, z]]; read(tx, ty) gives a tile
//   const line = join(legs)                 legs: [{ points: [x, z, x, z, ...] }]
//   at(line, s, off)                        { x, z, h } at s metres along, off metres to the right
//   locate(line, x, z, near)                { s, d, off } nearest point, searched around s = near
//   limit(line, s, grip)                    the highest speed the bends ahead of s allow
//   lanes(edge, off)                        lane centres across a carriageway, as offsets
//   new Racer(rival, line, s, off, tune)    rival from rivals(), tune from model.js spec()
//
// Space: x east, z south, metres. Heading 0 is north, clockwise; forward is (sin h, -cos h) and
// right is (cos h, sin h).
import { City, TILE } from './roam.js'

const { hypot, atan2, sin, cos, min, max, abs, sqrt, floor, ceil, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const wrap = (a) => ((((a + PI) % (2 * PI)) + 2 * PI) % (2 * PI)) - PI

// Sideways grip the racers use in a bend and the braking they plan with, in m/s² on a dry road.
// Both are a little under what the handling model gives, so a racer does not run wide.
export const LATERAL = 7.2, BRAKE = 6.5, STEP = 10

// The legs of a race, gate to gate, on the carriageway that runs the race's way. Each gate is
// matched to the nearest motorway or trunk way heading within 70° of the way to the next gate, so
// a gate on the median never lands on the other carriageway. A slip road is taken only when it is
// clearly nearer than the main carriageway: at a big interchange OpenStreetMap sometimes carries
// the freeway itself on a ramp tagged as a link. Legs between two gates on different
// ways follow the shortest drive on the street graph, slip roads and all. Returns null when a
// gate has no such way near it or two gates are not connected.
export async function plan(gates, read, { reach = 60, roads = (e) => e.kind <= 1, why = null } = {}) {
  const graph = new City()
  graph.scenery = false
  const want = new Set()
  for (let i = 0; i < gates.length; i++) {
    const a = gates[max(0, i - 1)], b = gates[i]
    const x0 = floor(min(a[1], b[1]) / TILE) - 1, x1 = floor(max(a[1], b[1]) / TILE) + 1
    const y0 = floor(min(-a[2], -b[2]) / TILE) - 1, y1 = floor(max(-a[2], -b[2]) / TILE) + 1
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) want.add(x + '_' + y)
  }
  const keys = [...want]
  while (keys.length)
    await Promise.all(keys.splice(0, 8).map(async (k) => {
      const [x, y] = k.split('_').map(Number), t = await read(x, y)
      if (t) graph.add(x, y, { n: t.n, r: t.r, b: [] })
    }))
  // The ways at each gate that go the race's way, best first: the main carriageway unless a
  // slip road is clearly nearer. Where ramps cross at an interchange the nearest may lead
  // elsewhere, so a leg tries the next until one connects.
  const options = gates.map(([, x, z], i) => {
    const [, nx, nz] = gates[min(gates.length - 1, i + 1)], [, px, pz] = gates[max(0, i - 1)]
    const dir = i < gates.length - 1 ? atan2(nx - x, -(nz - z)) : atan2(x - px, -(z - pz))
    const out = [], tried = new Set()
    for (let k = 0; k < 6; k++) {
      // A slip road may point any way at a gate on a loop; connect() finds out whether it leads on.
      const r = graph.nearestRoad(x, z, reach, (e) => !tried.has(e) && roads(e) && along(e, x, z, dir, e.flags & 64 ? PI + 0.01 : 1.22))
      if (!r) break
      tried.add(r.e)
      // A one-way is driven from a to b; a two-way street the way the race goes.
      out.push({ name: gates[i][0], e: r.e, s: r.s, x: r.x, z: r.z, cost: r.d + (r.e.flags & 64 ? 6 : 0), forward: r.e.flags & 1 ? true : abs(wrap(r.h - dir)) <= PI / 2 })
    }
    return out.sort((a, b) => a.cost - b.cost)
  })
  const missing = options.findIndex((o) => !o.length)
  if (missing >= 0) { why?.push(`no way near ${gates[missing][0]}`); return null }
  // A gate the graph cannot reach (the tip of a loop ramp the pack does not join up, say) is left
  // out, and the leg runs on to the next gate: at most two in a row, never the finish. A start gate
  // can stand where the race's slip road leaves the carriageway, so every way there is tried as
  // the start; if none reaches the next gates the race starts one gate later.
  for (let first = 0; first < 2 && first < gates.length - 2; first++)
    for (const start of options[first]) {
      const legs = lay(graph, gates, options, first, start, first ? null : why)
      if (legs) return legs
    }
  return null
}
function lay(graph, gates, options, first, start, why) {
  const legs = []
  let a = start
  for (let i = first + 1; i < gates.length; i++) {
    let leg = null
    for (let j = i; j < min(gates.length, i + 3) && !leg; j++) {
      if (j > i && j === gates.length - 1 && i < j - 1) break
      for (const b of options[j]) if ((leg = connect(graph, a, b))) { a = b; i = j; break }
      if (!leg) why?.push(`${gates[j][0]} cannot be reached from ${a.name}`)
    }
    if (!leg) return null
    legs.push(leg)
  }
  legs.first = first // the gate the race really starts from
  return legs
}
// The drive from anchor a to anchor b, or null when the street graph does not connect them.
function connect(graph, a, b) {
  const points = [a.x, a.z]
  if (a.e === b.e && a.forward === b.forward && (a.forward ? b.s >= a.s : b.s <= a.s)) {
    walk(a.e, a.s, b.s, points)
  } else {
    const from = graph.nodes.get(a.forward ? a.e.b : a.e.a), to = graph.nodes.get(b.forward ? b.e.a : b.e.b)
    const path = from === to ? [] : graph.route(from, to, 60000)
    if (!path) return null
    walk(a.e, a.s, a.forward ? a.e.len : 0, points)
    for (const { e, dir } of path) walk(e, dir === 1 ? 0 : e.len, dir === 1 ? e.len : 0, points)
    walk(b.e, b.forward ? 0 : b.e.len, b.s, points)
  }
  points.push(b.x, b.z)
  let metres = 0
  for (let j = 2; j < points.length; j += 2) metres += hypot(points[j] - points[j - 2], points[j + 1] - points[j - 1])
  return { stop: [b.name, b.x, b.z], points, metres }
}
// True when the way at (x, z) can be driven towards heading dir, within the turn given: a
// one-way only along itself, a two-way street either way.
function along(e, x, z, dir, within = 1.22) {
  const p = e.pts
  let best = Infinity, h = 0
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), d = hypot(x - ax - dx * t, z - az - dz * t)
    if (d < best) { best = d; h = atan2(dx, -dz) }
  }
  const turn = abs(wrap(h - dir))
  return e.flags & 1 ? turn < within : turn < within || turn > PI - within
}
// The vertices of way e between distances s0 and s1 along it, in the order of travel.
function walk(e, s0, s1, out) {
  const n = e.pts.length / 2
  if (s1 >= s0) { for (let i = 0; i < n; i++) if (e.cum[i] > s0 && e.cum[i] < s1) out.push(e.pts[2 * i], e.pts[2 * i + 1]) }
  else for (let i = n - 1; i >= 0; i--) if (e.cum[i] < s0 && e.cum[i] > s1) out.push(e.pts[2 * i], e.pts[2 * i + 1])
  if (s1 === e.len || s1 === 0) { const i = s1 ? n - 1 : 0; out.push(e.pts[2 * i], e.pts[2 * i + 1]) }
}

// One polyline from the legs, without repeated points, with the distance to every vertex and the
// speed the bends allow, sampled every STEP metres.
export function join(legs) {
  const xs = [], zs = []
  for (const leg of legs) {
    const p = leg.points ?? leg
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i], z = p[i + 1]
      if (xs.length && hypot(x - xs.at(-1), z - zs.at(-1)) < 0.5) continue
      xs.push(x); zs.push(z)
    }
  }
  const n = xs.length, cum = new Float64Array(n)
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1])
  const line = { x: Float64Array.from(xs), z: Float64Array.from(zs), cum, len: n ? cum[n - 1] : 0, fast: null }
  // The bend at s is the change of heading over 24 m around it. A kink at a tile edge or a gate
  // is spread over those 24 m, as a driver would take it.
  const k = ceil(line.len / STEP) + 1, fast = new Float32Array(k)
  for (let j = 0; j < k; j++) {
    const s = j * STEP, a = at(line, s - 12), b = at(line, s + 12)
    const bend = abs(wrap(b.h - a.h)) / 24
    fast[j] = bend > 1e-4 ? min(90, sqrt(LATERAL / bend)) : 90
  }
  line.fast = fast
  return line
}

// The segment that holds distance s, by bisection.
function seg(line, s) {
  const c = line.cum
  let a = 0, b = c.length - 1
  while (b - a > 1) {
    const m = (a + b) >> 1
    if (c[m] <= s) a = m
    else b = m
  }
  return a
}

export function at(line, s, off = 0) {
  const n = line.x.length
  if (n < 2) return { x: line.x[0] ?? 0, z: line.z[0] ?? 0, h: 0 }
  const i = seg(line, clamp(s, 0, line.len)), dx = line.x[i + 1] - line.x[i], dz = line.z[i + 1] - line.z[i]
  const l = hypot(dx, dz) || 1, t = clamp((s - line.cum[i]) / l, 0, 1), h = atan2(dx, -dz)
  // Before the start or past the finish the line carries straight on.
  const extra = s < 0 ? s : s > line.len ? s - line.len : 0
  const x = line.x[i] + dx * t + sin(h) * extra, z = line.z[i] + dz * t - cos(h) * extra
  return { x: x + cos(h) * off, z: z + sin(h) * off, h }
}

// The nearest point of the line to (x, z), looked for from 150 m behind near to 400 m ahead of
// it, so a racer on a carriageway that doubles back is not matched to the other side.
export function locate(line, x, z, near = null) {
  const n = line.x.length
  let i0 = 0, i1 = n - 2
  if (near !== null) { i0 = max(0, seg(line, near - 150)); i1 = min(n - 2, seg(line, near + 400) + 1) }
  let best = { s: 0, d: Infinity, off: 0 }
  for (let i = i0; i <= i1; i++) {
    const ax = line.x[i], az = line.z[i], dx = line.x[i + 1] - ax, dz = line.z[i + 1] - az, l2 = dx * dx + dz * dz
    if (!l2) continue
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), px = ax + dx * t, pz = az + dz * t, d = hypot(x - px, z - pz)
    if (d < best.d) {
      // Right of the segment's heading atan2(dx, -dz) is (cos h, sin h) = (-dz, dx) / l.
      const l = sqrt(l2)
      best = { s: line.cum[i] + l * t, d, off: ((z - pz) * dx - (x - px) * dz) / l }
    }
  }
  return best
}

// The highest speed at s from which every bend ahead can still be taken, braking at BRAKE.
export function limit(line, s, grip = 1, horizon = 420) {
  const f = line.fast, g = sqrt(clamp(grip, 0.2, 1.3))
  let v = Infinity
  for (let j = max(0, ceil(s / STEP)); j < f.length && j * STEP <= s + horizon; j++) {
    const room = max(0, j * STEP - s)
    v = min(v, sqrt((f[j] * g) ** 2 + 2 * BRAKE * grip * room))
  }
  return v
}

// Lane centres across a street, as offsets from its centre line to the right. A freeway
// carriageway is one way, so every lane goes the racer's way. On a two-way street only the
// left half is theirs: South Africa drives on the left.
export function lanes(edge, oneway = true) {
  const w = edge?.width ?? 7, n = max(1, edge?.lanes ?? 2)
  const out = []
  for (let k = 0; k < n; k++) out.push(-w / 2 + (w / n) * (k + 0.5))
  return oneway ? out : out.slice(0, max(1, floor(n / 2)))
}

export class Racer {
  // rival: { name, crew, build, ... } from rivals(); tune: spec(rival.build).
  // corner: the share of the bend limit this racer dares (city sprints ease it for new players; 1 on freeways).
  constructor(rival, line, s, off, tune, { pace = 0.94, corner = 1 } = {}) {
    Object.assign(this, { rival, line, s, off, aim: off, tune, pace, corner, v: 0, input: { gas: 0, brake: 0, dir: 0, hand: false, boost: false } })
    this.car = null // the handling-model car while it is near the player
    this.think = 0
    this.done = false
    this.time = 0
  }
  // The speed this racer wants at s: its car's top speed times its pace, or what the bends allow times
  // how much of that it dares.
  want(grip = 1, s = this.s) {
    return min(this.tune.top * this.pace, limit(this.line, s, grip * min(1, this.tune.grip ?? 1)) * this.corner)
  }
  // Out of sight: move along the line at the speed it would hold, without the handling model.
  glide(dt, grip = 1) {
    const want = this.want(grip)
    const acc = this.v < want ? min(this.tune.acc * 0.35, 6) : -BRAKE
    this.v = this.v < want ? min(want, this.v + acc * dt) : max(want, this.v + acc * dt)
    this.s += this.v * dt
    this.off += clamp(this.aim - this.off, -2.5 * dt, 2.5 * dt)
    return at(this.line, this.s, this.off)
  }
  // Near the player: steer and pedal the handling-model car. others: cars to keep clear of,
  // [{ x, z, v }] with v their speed along the way; centres: lane offsets where the racer is.
  steer(dt, grip = 1, others = [], centres = null) {
    const c = this.car, line = this.line
    const p = locate(line, c.x, c.z, this.s)
    this.s = p.s
    this.off = p.off
    const v = max(0, c.speed ?? hypot(c.vx, c.vz))
    let want = this.want(grip)
    // Every quarter of a second: is the lane ahead clear? If not, the clearest lane, the
    // overtaking (right-hand) side first when two are equally clear.
    if ((this.think -= dt) <= 0) {
      this.think = 0.25
      const here = at(line, this.s), fx = sin(here.h), fz = -cos(here.h), rx = cos(here.h), rz = sin(here.h)
      const reach = 25 + v * 2.2
      const ahead = (o) => {
        let free = Infinity, slow = Infinity
        for (const q of others) {
          const dx = q.x - c.x, dz = q.z - c.z, along = dx * fx + dz * fz
          if (along < -4 || along > reach) continue
          const lat = p.off + dx * rx + dz * rz
          if (abs(lat - o) > 2.3) continue
          if (along < free) { free = along; slow = q.v }
        }
        return { free, slow }
      }
      const options = (centres?.length ? centres : [this.aim]).map((o) => ({ o, ...ahead(o) }))
      const mine = options.reduce((a, b) => (abs(b.o - this.aim) < abs(a.o - this.aim) ? b : a))
      let pick = mine
      if (mine.free < reach) for (const q of options) if (q.free > pick.free + 8 || (q.free === Infinity && pick.free === Infinity && q.o > pick.o)) pick = q
      this.aim = pick.o
      this.block = pick.free < reach ? pick : null
    }
    // Stuck behind something in every lane: follow it rather than run into it.
    if (this.block) want = min(want, sqrt(max(0, this.block.slow) ** 2 + 2 * BRAKE * grip * max(0, this.block.free - 12)))
    // Steer for a point ahead on the lane it wants, further ahead the faster it goes.
    const look = 9 + v * 0.7, t = at(line, this.s + look, this.off + clamp(this.aim - this.off, -look * 0.15, look * 0.15))
    const err = wrap(atan2(t.x - c.x, -(t.z - c.z)) - c.h)
    this.input.dir = clamp(err * (2.4 - min(1.3, v / 35)), -1, 1)
    this.input.gas = v < want - 0.5 ? (abs(err) > 0.6 ? 0.5 : 1) : v < want + 1 ? 0.25 : 0
    this.input.brake = v > want + 1.5 ? clamp((v - want) / 6, 0.2, 1) : 0
    this.input.hand = false
    this.input.boost = false
    this.v = v
    return this.input
  }
}
