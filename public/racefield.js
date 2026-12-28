// The rivals of a race on the road, a step at a time: who is near enough to drive for real, what each of them sees,
// who meets whom, and what there is to tell. The driving itself is freeway.js Racer, the mistakes and the wrecks
// are racewrecks.js, the field is rivals.js or ladder.js; world.js raceStep puts what happens here into words.
// No three.js, so tests/race-drive.mjs runs whole races with it.
//
//   const racers = lineUp(list, { line, slots, town, level, tough, tune })   the field, each racer in its place
//   const field = createRacefield(h)        h: what world.js hands out (see the list in createRacefield)
//   const news = field.step(job, dt)        job: { line, racers, wrecks, time, ps, flow }: ps the player's metres
//                                           along, flow the share of its speed that the traffic leaves a racer
//                                           nobody sees (FLOW), town: true where lookouts hold the side streets
//     { type: 'home', racer }               over the line (racer.done, racer.time)
//     { type: 'out', racer, by }            out of the race: by 'player', 'rival', 'traffic' or 'self'
//     { type: 'mistake', racer, kind }      'wide', 'lockup', 'spin' or 'twitch'
//     { type: 'passed' | 'lost', racer }    the player went by them, or they went by the player
//     { type: 'hoot', racer }               stuck behind the traffic, and saying so
//   racer.knocked                           the hardest the player has run into it, m/s
//   field.lanes(racer)                      the lanes it may use where it is about to be
//   field.clear()                           after the race: takes back what it told the traffic
//
// Within NEAR metres of the player a racer is a real car with the player's own handling model, in the traffic and
// round it. Further off, or where the streets are not loaded, it glides along the line at the pace it would hold.
import { at as lineAt, locate, raceLanes, Racer, NERVE } from './freeway.js'
import { habits } from './rivals.js'
import { flags as F, TILE } from './roam.js'
import { createSlipstream, topBy, fillBy, KICK } from './slipstream.js'

const { hypot, sin, cos, atan2, min, max, abs, floor, sign, sqrt } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const NEAR = 380
// Half the length and the width of the traffic, by its kind (roam.js).
export const HL = [2.25, 2, 2.6, 2.55, 4.25, 2.2, 5.5, 5.5], HW = [0.88, 0.85, 0.95, 0.98, 1.25, 0.9, 1.25, 1.25]
export const BUNCH = 350 // metres from the player at which the field starts to wait for them, or to hurry
// What the traffic costs: the times of whole fields driven in it against the same cars alone on the road
// (tests/race-drive.mjs). A racer out of sight meets no traffic, so it is held to this share of its speed.
export const FLOW = { town: 0.62, freeway: 0.9 }
const CAGE = 0.5, STOOD = 0.9 // the share of a hit by the traffic that a racer's roll cage takes, driving and standing
const LOOK = 0.25 // seconds between two looks round (freeway.js Racer)
const PASS = 5 // metres one car must be in front for a pass to count
const PATIENCE = 1.2, HOOT = 3.2 // seconds behind a standing car before a racer hoots, and between two hoots
const WAIT = 5 // seconds behind a queue that will not move before it looks for another way round
const GAP = 48, FURTHER = 120 // metres ahead in which it looks for a gap, and with nobody watching

// The field on its grid. list: rivals (rivals.js, ladder.js, ministers.js); one may bring its own skill (0..1),
// habits (over those of its crew) and nerves (racewrecks.js). slots: [metres along the line, metres to the right];
// tune(build): model.js spec() as the car drives in the street; tough: { pace, corner } added to everybody's.
export function lineUp(list, { line, slots, town = false, level = 0.5, tough = {}, tune, random = Math.random }) {
  return list.map((rival, k) => {
    const [s, off] = slots[k % slots.length]
    // No two in a field are as good: a tenth over the level of the race on pole, a tenth under it at the back.
    const skill = clamp(rival.skill ?? level + (0.5 - k / max(1, list.length - 1)) * 0.2, 0, 1), how = { ...habits(rival, skill), ...rival.habits }
    const pace = 0.84 + 0.12 * skill + how.pace + (tough.pace ?? 0)
    // In the city the bends decide a race, so a beginner brakes well short of the limit (about 72 %); the best take
    // every corner at it. A freeway has hardly a bend.
    const corner = clamp((town ? 0.72 + 0.28 * skill + how.corner : 1) + (tough.corner ?? 0), 0.5, 1.08)
    const r = new Racer(rival, line, s, off, tune(rival.build), { pace, corner, boost: how.boost, nerve: how.nerve, block: how.block, late: how.late, random })
    return Object.assign(r, { base: pace, idle: 0, skill, nerves: rival.nerves, react: rival.react ?? 0.15 + 0.45 * random() })
  })
}

export function createRacefield(h) {
  // h: { car, city, traffic, bodies, makeCar, drive, built(vehicle), fair(dt), grip(), rub(a, b, dt), props(c),
  //      roadHurts(c, shape), ground(x, z), touched(k, speed), cars(), random }
  // touched: the player hit rival k at that closing speed. cars: other cars about that are nobody's traffic.
  const { car, city, traffic, bodies } = h, random = h.random ?? Math.random
  const news = []

  // Everybody a racer has to go round, in one list that is used again each time.
  const list = [], spare = []
  function put(x, z, v, heading, hw, hl, key) {
    const o = (spare[list.length] ??= {})
    o.key = key; o.x = x; o.z = z; o.v = o.speed = v; o.h = heading; o.hw = hw; o.hl = hl; o.player = o.racer = o.still = o.holds = false; o.shift = undefined
    list.push(o)
    return o
  }
  // Metres to its own left that a car in the traffic still has to go: to the lane it is changing to, from the moment
  // it indicates, or to the verge when somebody hoots.
  function shift(i) {
    const e = traffic.edge?.[i]
    if (!e) return 0
    if (traffic.verge?.[i] > 0.4) return traffic.vergeSide[i] * (e.width / 2 + 2.5) - traffic.off[i]
    const plan = traffic.plan?.[i], lane = plan?.steps?.length ? plan.steps[plan.steps.length - 1] : traffic.lane[i]
    return traffic.offset(e, lane) - traffic.off[i]
  }
  // One that stands, and will go on standing: not the first in line at a robot that has just gone green.
  function waits(i) {
    const e = traffic.edge?.[i], node = e && city.nodes.get(traffic.dir[i] > 0 ? e.b : e.a)
    return !node || (node.wave === undefined ? !(node.signal && traffic.green(node, traffic.h[i])) : abs(cos(traffic.h[i] - node.wave)) < 0.707)
  }
  // One that pulled over for a hooter waits there until the racer is by: it does not swing back in front of it.
  const stayOver = (i, d) => { if (traffic.verge?.[i] > 0 && d < 60 && abs(traffic.off[i]) > traffic.edge[i].width / 2) traffic.verge[i] = max(traffic.verge[i], 1.2) }
  // A racer's hooter sends whoever is in front of it and goes its way to the side, as the player's does. Not those
  // who cross: they would stop where they are, in its way.
  function aside(c) {
    const fx = sin(c.h), fz = -cos(c.h)
    for (let i = 0; i < traffic.n; i++) {
      const dx = traffic.x[i] - c.x, dz = traffic.z[i] - c.z
      if (abs(dx) > 38 || abs(dz) > 38 || traffic.state?.[i] || cos(traffic.h[i] - c.h) < 0.7) continue
      const lon = dx * fx + dz * fz, lat = dz * fx - dx * fz
      if (lon < 2 || lon > 38 || abs(lat) > 4.6 || abs((traffic.y?.[i] ?? 0) - (c.y ?? 0)) > 3) continue
      traffic.verge[i] = max(traffic.verge[i], 2.5)
      traffic.vergeSide[i] = lat > 2 ? -1 : 1
    }
  }
  function around(r, racers, reach) {
    list.length = 0
    const c = r.car, y = Number.isFinite(c.y) ? c.y : null, most = max(40, reach)
    const level = (q) => y === null || !Number.isFinite(q) || abs(q - y) < 4
    const add = (o) => put(o.x, o.z, o.speed, o.speed > 1 ? atan2(o.vx, -o.vz) : o.h, o.hw ?? 0.95, o.hl ?? 2.3, o)
    if (abs(car.x - c.x) < most && abs(car.z - c.z) < most && level(car.y)) add(car).player = true
    for (let i = 0; i < traffic.n; i++) {
      const dx = traffic.x[i] - c.x, dz = traffic.z[i] - c.z
      if (dx > most || dx < -most || dz > most || dz < -most || !level(traffic.y?.[i])) continue
      const k = traffic.kind?.[i] ?? 0
      // One knocked loose lies across the road as it likes: it takes more room, and goes where it slides.
      if (traffic.state?.[i]) {
        const v = hypot(traffic.vx[i], traffic.vz[i])
        put(traffic.x[i], traffic.z[i], v, v > 0.5 ? atan2(traffic.vx[i], -traffic.vz[i]) : traffic.h[i], 1.5, 2.3, i).still = v < 2
      } else {
        const o = put(traffic.x[i], traffic.z[i], traffic.v[i], traffic.h[i], HW[k] ?? 0.95, HL[k] ?? 2.3, i)
        o.shift = shift(i)
        stayOver(i, max(abs(dx), abs(dz)))
        o.holds = o.v < 0.6 && waits(i)
        o.still = traffic.crashed?.[i] > 0
      }
    }
    for (const o of racers) if (o !== r && o.car) add(o.car).racer = true
    for (const a of h.cars?.() ?? []) {
      const o = a.car ?? a
      if (o !== c && !a.hidden && abs(o.x - c.x) < most && abs(o.z - c.z) < most && level(o.y)) add(o)
    }
    return list
  }

  // The lanes where it will be in a moment. Two looks, one near and one two seconds on: where the road gets narrower
  // it is in a lane that goes on, behind whoever is in it, long before its own one ends. Kept where no street runs
  // the line's way (the middle of a junction).
  function lanesAt(r, s) {
    const p = lineAt(r.line, s), road = city.roadAlong(p.x, p.z, p.h, 10)
    return road && abs(cos(road.h - p.h)) > 0.7 ? raceLanes(road.e, !!(road.e.flags & F.oneway), { oncoming: r.nerve >= NERVE }) : null
  }
  const side = (ways) => max(-ways[0], ways[ways.own - 1])
  function lanes(r) {
    const near = lanesAt(r, r.s + 6 + 0.5 * r.v), far = lanesAt(r, r.s + 12 + 2 * r.v)
    if (near || far) r.ways = near && far ? (side(far) < side(near) - 0.5 ? far : near) : near ?? far
    return r.ways ?? null
  }

  function appear(r, racers) {
    const q = lineAt(r.line, r.s, r.off), road = city.roadAlong(q.x, q.z, q.h, 12)
    if (!road) return
    const vehicle = r.rival.body, body = bodies[vehicle] ?? bodies[1], built = h.built(vehicle)
    r.car = Object.assign(h.makeCar(q.x, q.z, q.h), {
      hw: body.width / 2, hl: body.length / 2, vx: sin(q.h) * r.v, vz: -cos(q.h) * r.v, speed: r.v, y: road.y,
      mass: built.mass, tough: built.tough, tank: r.tank, damage: r.hurt ?? 0,
    })
    r.lean = { pitch: 0, roll: 0 }
    // It comes out of nowhere into the traffic: in the lane with the most room, no faster than that room allows.
    const w = lanes(r)
    r.look(h.grip(), r.v, around(r, racers, r.reach), w)
    r.think = 0.25
    const f = r.front, v = f ? min(r.v, max(0, f.u) + sqrt(8 * max(0, f.gap - f.keep))) : r.v, p = lineAt(r.line, r.s, r.aim)
    Object.assign(r.car, { x: p.x, z: p.z, vx: sin(p.h) * v, vz: -cos(p.h) * v, speed: v })
    r.off = r.aim
    r.v = v
  }
  function vanish(r) {
    const c = r.car, q = locate(r.line, c.x, c.z, r.s), off = clamp(q.off, -12, 12)
    Object.assign(r, { s: q.s, off, aim: off, v: max(0, c.speed), tank: c.tank, hurt: c.damage, car: null, front: null, idle: 0, recover: 0, draft: 0 })
  }

  // The traffic brakes for a racer that is slower than it is, as it does for the player: it does not see the others.
  const SLOW = 14
  function mark(r) {
    const c = r.car
    if (c && c.speed < SLOW && !r.done) {
      const s = (r.stop ??= { id: 'racer', x: 0, y: 0, z: 0, radius: 1.3 })
      s.x = c.x; s.y = c.y; s.z = c.z
      if (!traffic.stops.includes(s)) traffic.stops.push(s)
    } else if (r.stop) {
      const n = traffic.stops.indexOf(r.stop)
      if (n >= 0) traffic.stops.splice(n, 1)
      r.stop = null
    }
  }
  // The junctions of a town course: the crews' lookouts hold the side streets and wave the traffic on the course
  // through (roam.js and signals.js read node.wave, the way the race goes), from well ahead of its first car until
  // its last one is by. Without them the queues at the robots and the stop streets end most races.
  let held = new Map(), course = null, look = 0
  function lookouts(job, dt) {
    if (course !== job.line) { clear(); course = job.line }
    if (!job.town || (look -= dt) > 0) return
    look = 0.5
    let first = job.ps, last = job.ps
    for (const r of job.racers) if (!r.done && !r.out) { first = max(first, r.s); last = min(last, r.s) }
    const p = lineAt(job.line, first + 200)
    let fresh = 0
    for (const node of city.nodes.values()) {
      if (node.edges.length < 3) continue
      let on = held.get(node)
      if (on === undefined) {
        if ((abs(node.x - p.x) > 500 || abs(node.z - p.z) > 500) && (abs(node.x - car.x) > 500 || abs(node.z - car.z) > 500)) continue
        if (++fresh > 300) break // the rest next time
        const q = locate(job.line, node.x, node.z)
        // Where the course turns off, the way it comes in: that is the queue to move.
        held.set(node, (on = q.d < 9 ? { s: q.s, h: lineAt(job.line, q.s - 9).h } : null))
      }
      if (!on) continue
      if (on.s > last - 40 && on.s < first + 450) node.wave = on.h
      else delete node.wave
    }
  }
  // The race is over, or its racers are gone: nothing of it stays behind on the road.
  function clear() {
    for (const [node, on] of held) if (on) delete node.wave
    held = new Map()
    course = null
    look = 0
    if (traffic.stops.some((s) => s.id === 'racer')) traffic.stops = traffic.stops.filter((s) => s.id !== 'racer')
  }

  // Wedged or spun: back out like a driver would (the brake pedal reverses a standing car), steering back towards
  // the line. Only a car still stuck after three tries is put back on the line, in a lane clear of what stopped it.
  function unstick(r, racers, dt) {
    const c = r.car, line = r.line, f = r.front
    const queue = c.speed < 3 && f && !f.still && f.u < 3 && f.gap < f.keep + 4
    r.queued = queue ? (r.queued ?? 0) + dt : max(0, (r.queued ?? 0) - 3 * dt)
    // Behind a queue, or coming up behind slow cars in every lane: they get the hooter.
    r.hooted = (r.hooted ?? 0) - dt
    if (r.hooted <= 0 && (r.queued > PATIENCE || (f && !f.still && c.speed > 8 && f.u < c.speed - 6 && f.gap < 32))) {
      r.hooted = HOOT
      // On a wide road nobody is sent across the lanes: there they go round.
      if ((r.ways?.own ?? 1) <= 2) aside(c)
      news.push({ type: 'hoot', racer: r })
    }
    r.idle = c.speed < 2 && (!queue || r.queued > WAIT) ? r.idle + dt : 0
    if (r.recover > 0) {
      r.recover -= dt
      r.input.gas = 0; r.input.brake = 1; r.input.hand = r.input.boost = false; r.input.dir = r.recoverDir
      if (c.speed > 3) { r.recover = 0; r.idle = 0; r.tries = 0 }
      return
    }
    // Out of a queue nobody has to back up first.
    const jam = queue && r.queued > WAIT
    if (r.idle < (jam ? 0.5 : 2.5)) return
    r.idle = 0
    r.tries = jam ? 3 : (r.tries || 0) + 1
    if (r.tries < 3) {
      const q0 = lineAt(line, r.s, r.aim), side = sign((c.x - q0.x) * cos(q0.h) + (c.z - q0.z) * sin(q0.h)) || 1
      r.recover = 1.3
      r.recoverDir = -side * (0.6 + random() * 0.4)
      return
    }
    const clear = (x, z) => {
      for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - x) < 3.2 && abs(traffic.z[i] - z) < 3.2) return false
      return !racers.some((o) => o !== r && o.car && abs(o.car.x - x) < 3 && abs(o.car.z - z) < 3) && !(abs(car.x - x) < 3.5 && abs(car.z - z) < 3.5)
    }
    // Round what holds it, not back into it: the first gap in the lanes ahead, a car's length at a time.
    let q = null
    const ways = (lanes(r) ?? []).slice().sort((a, b) => abs(a - r.aim) - abs(b - r.aim))
    if (!ways.length) ways.push(r.aim)
    const seen = hypot(car.x - c.x, car.z - c.z) < 90, most = seen ? GAP : FURTHER
    for (let m = 0; m <= most && !q; m += 6)
      for (const o of ways) {
        const p = lineAt(line, r.s + m, o), ahead = lineAt(line, r.s + m + 7, o)
        if (clear(p.x, p.z) && clear(ahead.x, ahead.z)) { q = p; r.aim = o; r.s += m; break }
      }
    if (!q) { r.tries = 2; return } // no gap at all: wait for one
    Object.assign(c, { x: q.x, z: q.z, h: q.h, vx: 0, vz: 0, w: 0, speed: 0, y: city.roadAlong(q.x, q.z, q.h, 12)?.y ?? c.y })
    r.idle = r.tries = r.queued = 0
    r.put = (r.put ?? 0) + 1
  }

  function run(r, job, dt) {
    const c = r.car, { racers, wrecks } = job, shape = bodies[r.rival.body] ?? bodies[1], grip = h.grip()
    r.steer(dt, grip, (reach) => {
      const all = around(r, racers, reach)
      // The hole in the air behind whoever is ahead pulls it along, as it does the player.
      if ((r.air ??= createSlipstream()).step(LOOK, c, all) && c.tank < 1) c.tank = min(1, c.tank + KICK)
      r.draft = r.air.strength
      return all
    }, () => lanes(r))
    // Not everybody is awake when the lights go green.
    if (job.time < r.react) Object.assign(r.input, { gas: 0, brake: 0, boost: false, hand: true })
    // Now and then a mistake (wide, a lock-up, a spin); a car that is out only coasts to a stop. A damaged
    // car is slower and looser.
    if (!(r.recover > 0)) wrecks?.steer(r, dt, grip)
    let tune = wrecks ? wrecks.tune(r) : r.tune
    if (r.draft > 0) {
      tune = Object.assign((r.pulled ??= {}), tune, { top: tune.top * topBy(r.draft) })
      c.tank = min(1, c.tank + fillBy(r.draft) * dt)
    }
    for (let left = dt; left > 1e-5; left -= 1 / 120) h.drive(c, r.input, tune, h.fair(min(1 / 120, left)), city, shape)
    h.roadHurts?.(c, shape)
    h.props?.(c)
    // A racer meets traffic on the player's terms: the mass and toughness of its own vehicle, from the
    // table the player's comes from (impacts.js VEHICLE_BUILT).
    // Under the paint sits a cage: a knock in the traffic costs it time more often than the race. Standing in a
    // queue it is bumped and no more: the traffic that turns there does not look out for it.
    const cage = c.speed < 5 ? STOOD : CAGE
    if (traffic.contact(c, c.mass ?? 1, max(cage, tune.armour ?? 0), c.tough ?? 1, dt) > 0.3) wrecks?.touched(r, 'traffic')
    const hit = h.rub(car, c, dt)
    if (hit > 0.3) { h.touched?.(racers.indexOf(r), hit); wrecks?.touched(r, 'player'); r.knocked = max(r.knocked ?? 0, hit) }
    for (const o of racers) if (o !== r && o.car && h.rub(c, o.car, dt) > 0.3) { wrecks?.touched(r, 'rival'); wrecks?.touched(o, 'rival') }
    wrecks?.frame(r)
    if (!wrecks?.out(r)) unstick(r, racers, dt)
  }

  function step(job, dt) {
    news.length = 0
    const { line, racers, wrecks } = job
    lookouts(job, dt)
    for (const r of racers) {
      if (r.done) continue
      const p = r.car ?? lineAt(line, r.s, r.off), d = hypot(p.x - car.x, p.z - car.z)
      const live = d < NEAR && city.has(floor(p.x / TILE), floor(-p.z / TILE))
      if (live && !r.car && !wrecks?.out(r)) appear(r, racers)
      else if (!live && r.car) {
        // A wreck left behind stays where it stopped: dropped, never moved along the line.
        if (wrecks?.out(r)) { r.car = null; mark(r); continue }
        vanish(r)
      }
      // Smooth rubber-banding over ±2 * BUNCH that fades to 1.0 across the final 300 m so finishes are always earned.
      const gap = r.s - job.ps
      const finishFade = clamp((line.len - max(job.ps, r.s)) / 300, 0, 1)
      const band = clamp(-gap / (2 * BUNCH), -1, 1)
      r.pace = r.base * (1 + (band < 0 ? band * 0.12 : band * 0.08) * finishFade)
      r.flow = job.flow ?? 1
      // Somebody in the mirrors, close, for a while: it tells on a driver (racewrecks.js).
      r.pressed = gap > 1 && gap < 12 && r.car && abs((r.car.y ?? 0) - (car.y ?? 0)) < 4 ? (r.pressed ?? 0) + dt : max(0, (r.pressed ?? 0) - 2 * dt)
      if (r.car) run(r, job, dt)
      mark(r)
      if (!r.car) {
        // Out of sight: once in a long while a rival crashes out on its own; a wreck is not moved.
        if (wrecks?.out(r) || wrecks?.glide(r, dt)) continue
        const q = (r.at = r.glide(dt, h.grip()))
        r.y = city.roadAlong(q.x, q.z, q.h, 12)?.y ?? h.ground(q.x, q.z)
      }
      if (wrecks?.out(r)) continue
      // Who has just gone by whom, once one is clear of the other.
      const ahead = r.s - job.ps
      if (r.ahead === undefined) r.ahead = ahead > 0
      else if (r.ahead ? ahead < -PASS : ahead > PASS) { r.ahead = !r.ahead; news.push({ type: r.ahead ? 'lost' : 'passed', racer: r }) }
      if (r.s >= line.len - 3) {
        r.done = true
        r.time = job.time
        mark(r)
        news.push({ type: 'home', racer: r })
      }
    }
    if (wrecks) news.push(...wrecks.news)
    return news
  }

  return { step, lanes, clear }
}
