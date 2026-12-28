// Open-world freeway races: the line the gates make, and the rival drivers who race along it.
//
// A race is a list of gates along one freeway carriageway (public/map/n1.json and n14.json, made by
// tools/n1_research.py). world.js routes every leg between two gates on the street graph before the
// start; join() makes the legs one line from the start to the finish. Rivals (rivals.js) drive
// that line. Near the player they use the same handling model as the player's car (Racer.steer
// fills the input for drive()); out of sight they glide along the line at the speed they would
// hold there (Racer.glide), so a tile that is not loaded neither stops them nor drops them.
// racefield.js moves a whole field of them.
//
//   const legs = await plan(gates, read)    gates: [[name, x, z]]; read(tx, ty) gives a tile
//   const line = join(legs)                 legs: [{ points: [x, z, x, z, ...] }]
//   at(line, s, off)                        { x, z, h } at s metres along, off metres to the right
//   locate(line, x, z, near)                { s, d, off, h } nearest point, searched around s = near
//   limit(line, s, grip)                    the highest speed the bends ahead of s allow
//   straight(line, s, v, metres)            can the next metres all be taken at speed v
//   lanes(edge, oneway)                     lane centres across a carriageway, as offsets
//   raceLanes(edge, oneway, { oncoming })   the lanes a racer picks from: .own of them its own side's, and with
//                                           oncoming the other side's after those, to pass in when it is clear
//   new Racer(rival, line, s, off, tune, habits)   rival from rivals(), tune from model.js spec(), habits as
//                                           rivals.js habits() gives them. It changes lanes round slower cars, waits
//                                           behind them when every lane is taken, lights its boost on the straights,
//                                           and shuts the door on the player: two moves at least GUARD s apart
//
// Space: x east, z south, metres. Heading 0 is north, clockwise; forward is (sin h, -cos h) and
// right is (cos h, sin h).
import { City, TILE } from './roam.js'
import { topBy } from './slipstream.js'

const { hypot, atan, atan2, sin, cos, min, max, abs, sqrt, floor, ceil, sign, PI } = Math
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
  let best = { s: 0, d: Infinity, off: 0, h: 0 }
  for (let i = i0; i <= i1; i++) {
    const ax = line.x[i], az = line.z[i], dx = line.x[i + 1] - ax, dz = line.z[i + 1] - az, l2 = dx * dx + dz * dz
    if (!l2) continue
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), px = ax + dx * t, pz = az + dz * t, d = hypot(x - px, z - pz)
    if (d < best.d) {
      // Right of the segment's heading atan2(dx, -dz) is (cos h, sin h) = (-dz, dx) / l.
      const l = sqrt(l2)
      best = { s: line.cum[i] + l * t, d, off: ((z - pz) * dx - (x - px) * dz) / l, h: atan2(dx, -dz) }
    }
  }
  return best
}

// The highest speed at s from which every bend ahead can still be taken, braking at BRAKE. corner: the share of
// what a bend allows that this driver dares; brake: how hard they are ready to stop for it.
export function limit(line, s, grip = 1, horizon = 420, corner = 1, brake = BRAKE) {
  const f = line.fast, g = sqrt(clamp(grip, 0.2, 1.3)) * corner
  let v = Infinity
  for (let j = max(0, ceil(s / STEP)); j < f.length && j * STEP <= s + horizon; j++) {
    const room = max(0, j * STEP - s)
    v = min(v, sqrt((f[j] * g) ** 2 + 2 * brake * grip * room))
  }
  return v
}
// Whether the next metres of the line can all be taken at speed v.
export function straight(line, s, v, metres = STRAIGHT, grip = 1, corner = 1) {
  const f = line.fast, g = sqrt(clamp(grip, 0.2, 1.3)) * corner
  for (let j = max(0, floor(s / STEP)); j < f.length && j * STEP <= s + metres; j++) if (f[j] * g < v) return false
  return true
}
// The line as it is driven: the mean of the points along it, which rounds off the kink where two streets meet.
const ROUND = 8
export function rounded(line, s, off = 0, out = {}) {
  let x = 0, z = 0
  for (let k = -2; k <= 2; k++) { const p = at(line, s + (k * ROUND) / 2, off); x += p.x; z += p.z }
  out.x = x / 5; out.z = z / 5
  return out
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
// The lanes a racer picks from: its own side's, and with oncoming the other side's after them, from index .own on.
// Made once for each road: racers ask several times a second. A street too narrow for two cars has one lane.
const known = new WeakMap()
export function raceLanes(edge, oneway = true, { oncoming = false } = {}) {
  let l = edge && known.get(edge)
  if (!l) {
    const w = edge?.width ?? 7, n = clamp(edge?.lanes ?? 2, 1, max(1, floor(w / 2.4))), all = lanes({ width: w, lanes: n })
    const side = oneway ? all : n === 1 ? [-min(0.6, w / 8)] : all.slice(0, max(1, floor(n / 2)))
    const mine = Object.assign(side.slice(), { own: side.length })
    l = { mine, both: oneway || n < 2 || w < 5.4 ? mine : Object.assign(side.concat(all.slice(side.length)), { own: side.length }) }
    if (edge) known.set(edge, l)
  }
  return oncoming ? l.both : l.mine
}

// How a racer drives round people. AHEAD: seconds of its own way it plans a lane by. MEET: seconds that must be
// clear before it pulls out into the oncoming lane, and BACK: with less than this left it gets back or gives up.
// STRAIGHT: metres without a bend before it lights the boost. GUARD: seconds between two moves to shut a door.
export const AHEAD = 4, MEET = 4, BACK = 2.2, STRAIGHT = 180, GUARD = 2.5, NERVE = 0.4
const THINK = 0.25 // seconds between two looks at the road
const CLOSE = 4 // m/s²: the braking it plans with behind somebody who may brake too
const SWAY = 10 // m/s² sideways, at most, when it changes lanes
const seen = [], pool = [], T0 = {}
const lane1 = Object.assign([0], { own: 1 })
// How far to one side a car at v gets in t seconds, on its way to a lane that is that many metres over.
const over = (metres, t, v) => sign(metres) * min(abs(metres), max(0, t - 0.2) * clamp(0.22 * v, 0.6, 2.7))

export class Racer {
  // rival: { name, crew, build, ... } from rivals(); tune: spec(rival.build).
  // pace: the share of its car's top speed it holds. corner: the share of the bend limit it dares (city sprints
  // ease it for new players; 1 on freeways). late: how hard it is ready to brake for a bend, m/s².
  // Habits, 0..1, none unless given: boost, how many straights it lights the tank on; nerve, how readily it takes
  // the oncoming lane to pass; block, how keenly it shuts the door on the player.
  constructor(rival, line, s, off, tune, { pace = 0.94, corner = 1, late = BRAKE, boost = 0, nerve = 0, block = 0, random = Math.random } = {}) {
    Object.assign(this, { rival, line, s, off, aim: off, tune, pace, corner, late, boost, nerve, block, random, v: 0, input: { gas: 0, brake: 0, dir: 0, hand: false, boost: false } })
    this.car = null // the handling-model car while it is near the player
    this.think = 0
    this.front = null // who holds it up: { gap, u, keep }, metres to them, their speed, metres it stays behind
    this.guard = 0 // seconds until it may shut another door
    this.settled = 9 // seconds since it last changed lanes
    this.tank = 1 // its boost while it has no car
    this.flow = 1 // the share of its speed the traffic leaves it while it glides (racefield.js)
    this.draft = 0 // 0..1, in somebody's slipstream (slipstream.js)
    this.cap = Infinity // m/s it holds itself to: not racing, or level with somebody before a duel goes
    this.lit = this.open = this.bold = false
    this.wide = false // out in the oncoming lane
    this.done = false
    this.time = 0
  }
  // The speed this racer wants at s: its car's top speed times its pace, or what the bends allow times
  // how much of that it dares.
  want(grip = 1, s = this.s) {
    const top = this.tune.top * topBy(this.draft) + (this.lit ? 0.95 * (this.tune.power ?? 0) : 0)
    return min(this.cap, top * this.pace, limit(this.line, s, grip * min(1, this.tune.grip ?? 1), 420, this.corner, this.late))
  }
  // The boost, by its temper: on a straight (nothing within STRAIGHT that it could not take 15 % faster), on some
  // straights or on all, with a third of the tank left; once lit it burns until the straight or the tank ends.
  burn(grip, v, tank) {
    const open = v > 8 && straight(this.line, this.s, v * 1.15, STRAIGHT, grip * min(1, this.tune.grip ?? 1), this.corner)
    if (open !== this.open) { this.open = open; this.bold = open && this.boost > 0 && this.random() < this.boost }
    this.lit = open && this.bold && this.cap === Infinity && tank > (this.lit ? 0.03 : 0.35) && !(this.front && this.front.u < v - 2 && this.front.gap < v * 1.5)
    return this.lit
  }
  // Out of sight: move along the line at the speed it would hold, without the handling model. The boost burns by
  // the same rule and gives 60 % of what it gives a car on the road, for the traffic nobody sees it meet.
  glide(dt, grip = 1) {
    if ((this.think -= dt) <= 0) { this.think = THINK; this.front = null; this.burn(grip, this.v, this.tank) }
    this.tank = clamp(this.tank + dt * (this.lit ? -1 / (this.tune.duration ?? 4) : 0.05), 0, 1)
    if (this.tank <= 0) this.lit = false
    const kick = this.lit ? 0.6 : 0, lit = this.lit
    this.lit = false
    const free = this.want(grip), want = (free + (kick ? min(kick * (this.tune.power ?? 0), max(0, limit(this.line, this.s, grip, 420, this.corner, this.late) - free)) : 0)) * this.flow
    this.lit = lit
    const acc = this.v < want ? min(this.tune.acc * 0.35, 6) + 9 * kick : -BRAKE
    this.v = this.v < want ? min(want, this.v + acc * dt) : max(want, this.v + acc * dt)
    this.s += this.v * dt
    this.off += clamp(this.aim - this.off, -2.5 * dt, 2.5 * dt)
    return at(this.line, this.s, this.off)
  }
  // How far ahead this racer needs to see others: far enough for a car that comes the other way.
  get reach() { return 25 + this.v * (this.nerve >= NERVE ? 6 : 2.6) }
  // Near the player: steer and pedal the handling-model car. others: cars to keep clear of, [{ x, z, v }] with v
  // their speed along the way, and where known h (their heading, so that one that comes or crosses is told from one
  // that goes along), hw and hl (half their width and length) and player; or a function that gives them for a
  // distance, asked only when the racer looks. centres: lane offsets where the racer is, from lanes() or
  // raceLanes(), or a function that gives them.
  steer(dt, grip = 1, others = [], centres = null) {
    const c = this.car, line = this.line
    const p = locate(line, c.x, c.z, this.s)
    this.s = p.s
    this.off = p.off
    const v = max(0, c.speed ?? hypot(c.vx, c.vz))
    this.v = v
    this.guard -= dt
    this.settled += dt
    if ((this.think -= dt) <= 0) {
      this.think = THINK
      this.look(grip, v, typeof others === 'function' ? others(this.reach) : others, typeof centres === 'function' ? centres() : centres)
      this.burn(grip, v, c.tank ?? 0)
    }
    const want = this.want(grip)
    let gas = v < want - 0.5 ? 1 : v < want + 1 ? 0.25 : 0, brake = v > want + 1.5 ? clamp((v - want) / 6, 0.2, 1) : 0
    // Behind somebody: off the gas and then on the brakes, as hard as it takes to fall in behind them.
    const f = this.front
    if (f) {
      f.gap -= (v - f.u) * dt
      const room = f.gap - f.keep, need = v > f.u ? (v - f.u) ** 2 / (2 * max(0.3, room)) : 0
      if (need > CLOSE) { gas = 0; brake = max(brake, clamp(need / (9 * grip), 0.15, 1)) }
      else if (need > CLOSE * 0.6 || room < 0) gas = min(gas, room < 0 && v > f.u - 1.5 ? 0 : 0.3)
    }
    // Steer for a point ahead on the lane it wants, further ahead the faster it goes: the curve through that point
    // as a wheel angle, with a little more lock at speed, where the front runs wide. The point is never so far to
    // the side that the tyres give up on the way there, or the car would run on into the next lane.
    const look = 5 + v * 0.45, most = (SWAY / 2) * (look / max(v, 4)) ** 2
    const to = rounded(line, this.s + look, this.off + clamp(this.aim - this.off, -most, most), T0)
    const dx = to.x - c.x, dz = to.z - c.z, err = wrap(atan2(dx, -dz) - c.h)
    const bend = (2 * sin(clamp(err, -1.4, 1.4))) / (hypot(dx, dz) || 1)
    this.input.dir = clamp(((atan(bend * 2.7) + 0.002 * bend * v * v) * (1 + (v / 26) ** 1.6)) / 0.6, -1, 1)
    this.input.gas = abs(err) > 0.6 ? min(gas, 0.5) : gas
    this.input.brake = brake
    this.input.hand = false
    this.input.boost = this.lit && this.input.gas === 1 && abs(err) < 0.2
    return this.input
  }
  // Every quarter of a second: where everybody will be when this car gets there, which lane takes it furthest in
  // the next AHEAD seconds, and who in that lane it has to follow.
  look(grip, v, others, centres) {
    const { line, s, off, car: c } = this, hw = c.hw ?? 0.92, hl = c.hl ?? 2.25
    let ways = centres
    if (!ways?.length) { ways = lane1; ways[0] = this.aim }
    const own = ways.own ?? ways.length, go = max(8, this.want(grip)), far = go * AHEAD
    seen.length = 0
    for (const q of others) {
      const p = locate(line, q.x, q.z, s), ds = p.s - s
      if (ds < -70 || p.d > 45) continue
      const turn = q.h === undefined ? 0 : q.h - p.h, e = (pool[seen.length] ??= {})
      e.ds = ds; e.off = p.off; e.u = q.v * cos(turn); e.w = q.v * sin(turn)
      e.player = !!q.player; e.racer = !!q.racer; e.still = !!q.still
      // One that stands or drives across the road: it is as wide as it is long, and it is where its speed takes it,
      // or will be if it pulls away now. One that waits for its robot stays where it is.
      e.cross = abs(cos(turn)) < 0.6
      if (e.cross && ds < 0) continue
      e.len = hl + (e.cross ? q.hw ?? 0.92 : q.hl ?? 2.3) + 0.3; e.wide = hw + (e.cross ? q.hl ?? 2.3 : q.hw ?? 0.92) + 0.45
      e.pull = e.cross && !q.holds && !q.still ? 1.2 * sign(sin(turn)) : 0
      // One that goes along the road is somewhere between where it is and the lane it is moving to.
      e.to = e.off + (e.cross ? 0 : q.shift === undefined ? clamp(e.w * 1.2, -3.7, 3.7) : -q.shift * cos(turn))
      seen.push(e)
    }
    let pick = null, mine = null, meet = Infinity
    const now = ways.reduce((a, o) => (abs(o - this.aim) < abs(a - this.aim) ? o : a), ways[0])
    for (let k = 0; k < ways.length; k++) {
      const o = ways[k], head = k >= own
      if (head && this.nerve < NERVE && o !== now) continue
      let room = far, front = null, slowest = Infinity, shut = false, soon = Infinity
      for (const q of seen) {
        // When this car is beside that one, from t0 to t1 seconds from now, going as they both go.
        const closing = v - q.u, gap = q.ds - q.len
        // Nose to tail with it: whatever the lane, there is no way through.
        if (gap < 0 && q.ds > q.len * 0.5 && abs(q.off - off) < q.wide - 0.6 && abs(o - q.off) < q.wide) { room = 0; slowest = 0; front = { gap: 0, u: max(0, q.u), keep: 1, still: q.still }; continue }
        let t0, t1
        if (closing > 0.5) { t0 = max(0, gap / closing); t1 = (q.ds + q.len) / closing }
        else if (closing < -0.5) { t0 = max(0, (q.ds + q.len) / closing); t1 = gap / closing }
        else { t0 = abs(q.ds) < q.len ? 0 : Infinity; t1 = 9 }
        const keep = q.racer || q.player ? 1.5 + 0.05 * v : 2.5 + 0.12 * v
        if (gap >= 0 && gap < keep + 1) { t0 = min(t0, 0.5); t1 = max(t1, 1) } // right behind it, at whatever speed
        if (t1 < 0 || t0 > 9) continue
        // Where each of them is across the road then: is there room?
        let hit = false
        const slack = q.cross ? 0.35 : 0, t2 = max(0, t0 - slack), t3 = min(t1 + slack, t0 + 3)
        for (let n = 0; n < 3 && !hit; n++) {
          const t = t2 + (n / 2) * (t3 - t2), y = off + over(o - off, t, v)
          const from = q.cross ? q.off + q.w * t + q.pull * t * t : min(q.off, q.to), to = q.cross ? from : max(q.off, q.to)
          hit = y > from - q.wide && y < to + q.wide
        }
        if (!hit) continue
        if (q.ds < 0 && o === now) continue // they are behind, and it stays where it is: their business
        if (gap < 0) { shut = true; continue }
        if (head && q.u < -1) soon = min(soon, t0)
        room = min(room, gap + max(0, q.u) * AHEAD)
        const speed = max(0, q.u) + sqrt(2 * CLOSE * grip * max(0, gap - keep))
        if (speed < slowest) { slowest = speed; front = { gap, u: max(0, q.u), keep, still: q.still } }
      }
      if (head) {
        // The other side of the road: only with nobody near, and not into a bend.
        if (soon < (this.wide ? BACK : MEET + 2 * (1 - this.nerve))) { shut = true; meet = min(meet, soon) }
        if (!this.wide && !straight(line, s, min(16, v), v * 3.5, 1)) shut = true
      }
      const moves = abs(k - ways.indexOf(now))
      let score = room - 2.5 * moves + (o === now ? 4 : 0.4 * k) - (head ? 8 + 16 * (1 - this.nerve) : 0) - (moves && this.settled < 1.2 ? 8 : 0)
      const way = { o, k, head, score, front, shut, room }
      if (o === now) mine = way
      if (!shut && (!pick || score > pick.score)) pick = way
    }
    // Every lane taken, its own too: hold what it has. Caught out on the wrong side: brake and tuck in behind.
    if (!pick) { pick = mine; if (mine.head && meet < BACK) pick.front = { gap: 0, u: max(0, v - 9), keep: 1 } }
    // The door: the player close behind and pulling out, so across in front of them, unless it is braking.
    if (this.block > 0 && this.guard <= 0 && v <= go + 1) {
      const him = seen.find((q) => q.player && q.ds < -8 && q.ds > -25 && abs(q.off - off) < 3 && q.u > v - 3)
      if (him) {
        let door = null
        for (let k = 0; k < own; k++) if (!door || abs(ways[k] - him.off) < abs(door.o - him.off)) door = { o: ways[k], k }
        const free = !seen.some((q) => abs(q.off - door.o) < q.wide && q.ds > -8 && q.ds < q.len + v * 1.5 && q.u < v - 2)
        if (door.o !== pick.o && free) { pick = { ...door, front: null, head: false }; this.guard = GUARD + 3 * (1 - this.block); this.doors = (this.doors ?? 0) + 1 }
      }
    }
    if (abs(pick.o - this.aim) > 0.8) this.settled = 0
    this.aim = pick.o
    this.wide = pick.head
    this.front = pick.front
  }
}
