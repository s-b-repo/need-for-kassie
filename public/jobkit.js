// What a job of a feature's own needs on the road (features.js: begin(def, { run })). The world's own runs have all
// of this built in; a job that runs itself asks for it here:
//
//   lead(h, job, near, at)  the beacon and the arrow to job.stops[job.step], or to the very place { x, z } at that
//                         stop (a route ends at a street corner) → { name, d, far, done, text }
//   point(h, x, z)        the arrow alone, to something that moves
//   kerb(h, x, z, o)      a spot at the side of the nearest street → { x, z, h, e, road } or null
//   beyond(h, near, far)  a street between so many metres away, for a job to start at → the same, or null
//   createRunaway(h, o)   somebody who drives away from the player through the streets and has to be rammed
//   createUnstick(random) → stuck(dt, car, input): for a driver who thinks for himself and ends up against a tree or a
//                         wall. He backs out the other way round and goes past it; true while he backs.
const { sin, cos, hypot, atan2, abs, min, max, round, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v)), wrap = (a) => atan2(sin(a), cos(a))

export function createUnstick(random = Math.random) {
  let idle = 0, back = 0, past = 0, lock = 1
  return (dt, c, i) => {
    if (back > 0) {
      if ((back -= dt) <= 0) past = 1.3
      Object.assign(i, { gas: 0, brake: 1, dir: lock, hand: false })
      return true
    }
    // The way his nose points after that, for as long as it takes to be past it.
    if (past > 0) { past -= dt; i.dir = clamp(i.dir - lock * 0.6, -1, 1) }
    idle = c.speed < 0.9 && i.gas ? idle + dt : 0
    if (idle > 1.4) { idle = 0; back = 1.2; lock = abs(i.dir) > 0.3 ? -Math.sign(i.dir) : random() < 0.5 ? -1 : 1 }
    return false
  }
}

export const metres = (m) => (m > 950 ? (m / 1000).toFixed(1) + ' km' : max(0, round(m / 10) * 10 || round(m)) + ' m')

function turn(h, angle) {
  const arrow = h.$('route')
  arrow.hidden = false
  arrow.firstChild.style.transform = 'rotate(' + angle + 'rad)'
}
export const point = (h, x, z) => turn(h, atan2(x - h.car.x, h.car.z - z) - h.car.h)

// near: how close hides the beacon, which would fill the view of somebody who has to stand there.
export function lead(h, job, near = 14, at = null) {
  const stop = job.stops[job.step], name = stop[0], x = at?.x ?? stop[1], z = at?.z ?? stop[2], { car, beacon } = h
  const d = hypot(x - car.x, z - car.z), nav = job.route ? h.guidance(car, job.route.points) : null, far = max(d, nav?.left ?? d)
  beacon.visible = d > near
  beacon.position.set(x, h.ground(x, z) + 60, z)
  if (nav && nav.left > (at ? 45 : 0)) turn(h, nav.angle)
  else point(h, x, z)
  if (job.legStep !== job.step || !(job.legFrom > 0)) { job.legStep = job.step; job.legFrom = max(1, far) }
  return { name, d, far, done: clamp(1 - far / job.legFrom, 0, 1), text: job.routing ? 'Finding a street route…' : metres(far) }
}

// out: metres past the edge of the carriageway (negative: still on it). side: 1 the left of the street's own
// direction, -1 the right. kinds: the roads that will do.
export function kerb(h, x, z, { out = 0.8, side = 1, reach = 90, kinds = [2, 7], length = 40, blocked = false } = {}) {
  const r = h.city.nearestRoad(x, z, reach, (e) => !e.dead && e.kind >= kinds[0] && e.kind <= kinds[1] && e.len > length && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel | h.F.link)))
  if (!r) return null
  const off = r.e.width / 2 + out, at = { x: r.x - cos(r.h) * off * side, z: r.z - sin(r.h) * off * side, h: side > 0 ? r.h : r.h + PI, e: r.e, road: r.e.name || '' }
  return !blocked && h.city.inBuilding(at.x, at.z) ? null : at
}
export function beyond(h, near, far, o = {}) {
  for (let k = 0; k < 14; k++) {
    const a = h.random() * 2 * PI, d = near + (far - near) * h.random()
    const at = kerb(h, h.car.x + sin(a) * d, h.car.z - cos(a) * d, o)
    if (at && at.road && hypot(at.x - h.car.x, at.z - h.car.z) > near * 0.7) return at
  }
  return null
}

// o: { id, name, vehicle, build, x, z, h, colour, health (a ram is 1, a hard one 2), quick (its top speed as a share of
// the player's own), look, siren }. runaway.health, .down, .car, .actor; onRam(left, speed); .remove(). It stops for good
// when it has no health left. runaway.stop() makes it give up. share() → 0 to 1: how much a hit counts now (somebody
// shields it). Ramming him is the work, so it costs the player's own car a quarter of what a crash does.
// runaway.drive(line, { s, pace }): it knows where it is going, and follows actors.line there until it stops.
export function createRunaway(h, o) {
  const s = h.spec_, tune = { ...s, top: s.top * (o.quick ?? 0.74), acc: s.acc * 0.8, armour: 0 }
  const t = { node: null, aim: null, think: 0, car: null }, stuck = createUnstick(h.random)
  let hurt = 0
  // In a garden or in the veld: the street first, and then on along it.
  function home(c) {
    const r = h.city.nearestRoad(c.x, c.z, 120, (e) => !e.dead && e.kind < 8), way = r && cos(r.h - c.h) < 0 ? -7 : 7
    if (!r || r.d < r.e.width / 2 + 2) return null
    t.node = null
    return { x: r.x + sin(r.h) * way, z: r.z - cos(r.h) * way }
  }
  const run = {
    health: o.health ?? 5, of: o.health ?? 5, actor: null,
    get car() { return run.actor.car },
    get down() { return run.health <= 0 },
    get hits() { return Math.ceil(run.health / 2) },
    get dist() { return hypot(run.car.x - h.car.x, run.car.z - h.car.z) },
    stop() { run.health = 0; run.actor.mode = 'drive' },
    drive: (line, how) => run.actor.follow(line, { off: -1.7, corner: 1, passes: true, ...how }),
    remove: () => run.actor.remove(),
  }
  run.actor = h.actors.add({
    id: o.id, name: o.name, vehicle: o.vehicle, build: o.build, x: o.x, z: o.z, h: o.h, y: o.y, colour: o.colour ?? '#ff508a', edge: true, mode: 'drive', soft: 0.75, tune, look: o.look, siren: o.siren, speed: o.speed ?? 0,
    onHit(speed) {
      if (speed < 2.5 || h.now - hurt < 0.45 || run.down) return
      hurt = h.now
      run.health = max(0, run.health - (speed > 9 ? 2 : 1) * (o.share?.() ?? 1))
      if (run.down) run.stop()
      o.onRam?.(run.hits, speed)
    },
    think(dt, a) {
      const c = a.car, i = a.input
      hurt = min(hurt, h.now)
      if ((t.think -= dt) <= 0 || !t.aim || hypot(t.aim.x - c.x, t.aim.z - c.z) < 9) { t.think = 1.2; t.aim = home(c) ?? h.fleeAim(t) }
      if (run.down) { i.gas = 0; i.brake = c.speed > 1 ? 1 : 0; i.hand = c.speed <= 1; a.hazard = true; return }
      if (!t.aim) { i.gas = 0; i.brake = c.speed > 1 ? 0.5 : 0; i.hand = c.speed <= 1; return }
      // The next point of its street; brakes in time for the junction, as anybody has to.
      const err = wrap(atan2(t.aim.x - c.x, -(t.aim.z - c.z)) - c.h)
      const room = hypot((t.node ?? t.aim).x - c.x, (t.node ?? t.aim).z - c.z) - 10, late = c.speed * c.speed > 144 + 13 * (h.env.grip ?? 1) * max(0, room)
      i.dir = clamp(err * 2.2, -1, 1)
      i.brake = late || (abs(err) > 0.7 && c.speed > 14) ? 0.8 : 0
      i.gas = i.brake ? 0 : abs(err) > 1 ? 0.5 : 1
      i.hand = false
      if (stuck(dt, c, i)) t.think = 0
    },
  })
  t.car = run.actor.car
  if (Number.isFinite(o.y)) t.car.y = o.y
  return run
}
