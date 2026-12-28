// Other people's cars that are somebody. Traffic (roam.js) is the crowd; these have a name, a body you can
// run into and a driver who does what a feature wants: a rival at the robots, a tow truck, a partner in the
// next lane, a row of cars at a meet. Near the player they drive with the player's own handling model; far
// away they glide along their line; out of sight they have no model on the screen.
//
//   const actors = createActors(h)      h: what world.js hands out (see the list in createActors)
//   const a = actors.add({ id, vehicle, build, x, z, h, y, name, colour, tune, look, solid, blocks, edge })
//     vehicle, build   model.js: the car, and what is on it (paint, wheels, glow …)
//     tune             the street car the build makes unless given (raise top and acc for a faster driver)
//     look             () → a mesh of its own instead of buildCar (a KSS unit)
//     solid            false: nothing runs into it
//     blocks           traffic stops short of it (standing cars); a.block(on) changes it on the way
//     soft             0 to 1: the share of his own damage the player is spared when he rams it (0)
//     colour, edge     its mark on the small map (none without a colour)
//   What it does, a.mode:
//     'stand'  parked: it is shoved when it is hit, and comes to rest
//     'line'   a.follow(line, { s, off, pace, corner, passes }): drives a line (actors.line) as a racer does,
//              round the traffic; a.driver.s is how far it is, a.arrived is true at the end, where it stands.
//              passes: it goes round what stands in its lane on the other side of the road, and comes back
//     'drive'  a.think(dt, a) fills a.input { gas, brake, dir, hand, boost } and the car obeys
//     'held'   the feature places a.car { x, y, z, h, speed } itself
//     'raced'  a.car is driven, and run into, elsewhere (a duel: racefield.js); this is only its picture
//   a.siren, a.hazard, a.lights (null: by night), a.hidden
//   a.onHit(speed, a)  the player ran into it, or it into the player
//   a.dist             metres to the player     a.live  near enough for the handling model
//   a.remove()
//   await actors.line({ x, z }, { x, z, name })   a route over the streets as a line, or null
//   actors.list, actors.get(id), actors.clear(), actors.frame(dt), actors.draw(dt, night)
import { at as lineAt, join, lanes, locate, Racer } from './freeway.js'

export const NEAR = 380, SEEN = 560, DROP = 640, TILE = 500
const TICK = 1 / 120
const { hypot, sin, cos, min, max, abs, floor } = Math

export function createActors(h) {
  // h: { car, scene, city, traffic, terrain, bodies, stock, low, buildCar, spec, makeCar, drive, built, fair, tilt,
  //      rub, props, roadHurts, dentsTo, backing, surfaceY, planLeg, now(), grip(), bump(speed), oneway }
  const { car, scene, city, traffic, bodies } = h, list = []
  let seq = 0

  function remove(a) {
    const i = list.indexOf(a)
    if (i < 0) return
    list.splice(i, 1)
    undraw(a)
    a.gone = true
    if (a.blocks) traffic.stops = traffic.stops.filter((s) => s.id !== a.stop)
  }
  function undraw(a) {
    if (!a.mesh) return
    scene.remove(a.mesh)
    a.mesh.userData.dispose?.()
    a.mesh = null
  }
  function add(o) {
    const vehicle = o.build?.vehicle ?? o.vehicle ?? 1, body = bodies[vehicle] ?? bodies[1], built = h.built(vehicle)
    const build = { ...h.stock, ...o.build, vehicle }
    const c = Object.assign(h.makeCar(o.x, o.z, o.h ?? 0), { hw: body.width / 2, hl: body.length / 2, mass: o.mass ?? built.mass, tough: o.tough ?? built.tough })
    c.y = Number.isFinite(o.y) ? o.y : h.surfaceY(o.x, o.z)
    const speed = o.speed ?? 0
    Object.assign(c, { vx: sin(c.h) * speed, vz: -cos(c.h) * speed, speed })
    const a = {
      id: o.id ?? 'actor' + ++seq, name: o.name ?? '', colour: o.colour ?? null, edge: !!o.edge, vehicle, build, body, car: c,
      mode: o.mode ?? 'stand', input: { gas: 0, brake: 0, dir: 0, hand: false, boost: false }, tune: o.tune ?? h.spec(build), driver: null, arrived: false,
      solid: o.solid !== false, blocks: !!o.blocks, soft: o.soft ?? 0, siren: !!o.siren, hazard: !!o.hazard, lights: o.lights ?? null, hidden: false, look: o.look ?? null,
      think: o.think ?? null, onHit: o.onHit ?? null, dist: hypot(c.x - car.x, c.z - car.z), live: false, rolls: 0, shoved: false, idle: 0, back: 0, backDir: 0, tries: 0, lean: { pitch: 0, roll: 0 }, mesh: null, gone: false,
      follow(line, { s = 0, off = 0, pace = 0.9, corner = 0.9, passes = false } = {}) {
        a.mode = 'line'
        a.arrived = false
        a.passes = passes
        a.over = 0
        a.driver = new Racer({ name: a.name, build }, line, s, off, a.tune, { pace, corner })
        a.driver.v = c.speed
      },
      block(on) {
        if (on === a.blocks) return
        a.blocks = on
        if (on) traffic.stops.push({ id: a.stop, x: a.car.x, y: a.car.y, z: a.car.z, radius: a.body.width / 2 + 1.2 })
        else traffic.stops = traffic.stops.filter((s) => s.id !== a.stop)
      },
      remove: () => remove(a),
    }
    a.stop = 'actor:' + a.id
    if (list.some((x) => x.id === a.id)) throw Error('Two actors called ' + a.id)
    list.push(a)
    if (a.blocks) { a.blocks = false; a.block(true) }
    return a
  }

  // The cars a driver has to go round, near one place.
  const others = []
  function around(c, self) {
    others.length = 0
    others.push({ x: car.x, z: car.z, v: car.speed, h: car.h })
    for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - c.x) < 90 && abs(traffic.z[i] - c.z) < 90) others.push({ x: traffic.x[i], z: traffic.z[i], v: traffic.v[i], h: traffic.h[i] })
    for (const o of list) if (o !== self && o.live) others.push({ x: o.car.x, z: o.car.z, v: o.car.speed, h: o.car.h })
    return others
  }
  // hold: the share of its grip a car has. One that is shoved slides on its tyres instead of steering out of it.
  function run(a, dt, hold = 1) {
    for (let left = dt; left > 1e-5; left -= TICK) {
      const env = h.fair(min(TICK, left))
      env.grip *= hold
      h.drive(a.car, a.input, a.tune, env, city, a.body)
    }
  }
  const still = { gas: 0, brake: 1, dir: 0, hand: true, boost: false }, loose = { ...still, brake: 0 }
  function stand(a, dt) {
    const c = a.car
    if (a.rolls <= 0 && c.speed < 0.05) return
    a.rolls -= dt
    const was = a.input
    // Brakes only while it moves forward: below 0.8 m/s the same pedal is reverse.
    a.input = c.vx * sin(c.h) - c.vz * cos(c.h) > 1.2 ? still : loose
    run(a, dt, a.shoved ? 0.4 : 1)
    a.input = was
    if (a.rolls <= 0 && c.speed < 1) { Object.assign(c, { vx: 0, vz: 0, w: 0, speed: 0 }); a.shoved = false }
  }
  function follow(a, dt) {
    const r = a.driver, c = a.car
    if (!r) return
    if (a.arrived) return stand(a, dt)
    if (!a.live) {
      const p = r.glide(dt, h.grip())
      Object.assign(c, { x: p.x, z: p.z, h: p.h, speed: r.v, vx: sin(p.h) * r.v, vz: -cos(p.h) * r.v, y: city.roadAlong(p.x, p.z, p.h, 12)?.y ?? h.surfaceY(p.x, p.z) })
    } else {
      r.car = c
      const road = city.nearestRoad(c.x, c.z, 20, undefined, c.y)
      let centres = road && road.e.kind <= 5 ? lanes(road.e, h.oneway(road.e)) : a.passes ? [-1.7] : null
      if (a.passes) {
        a.over = r.front ? 2.5 : a.over - dt
        if (a.over > 0 && road && !h.oneway(road.e)) centres = centres.concat(centres.map((o) => -o))
      }
      const input = r.steer(dt, h.grip(), around(c, a), centres)
      // Slows for the end of the line and stops there.
      const left = r.line.len - r.s
      if (left < 60 && c.speed * c.speed > 2 * 5 * max(0, left - 4)) { input.gas = 0; input.brake = max(input.brake, 0.7) }
      Object.assign(a.input, input)
      // Wedged: back out, steering for the line; after three tries it is put back on it. One that was told to go no
      // faster (Racer.cap) waits and is not wedged.
      a.idle = c.speed < 1.5 && left > 8 && r.cap > 2 ? a.idle + dt : 0
      if (a.back > 0) { a.back -= dt; Object.assign(a.input, { gas: 0, brake: 1, dir: a.backDir }) }
      else if (a.idle > 4) {
        a.idle = 0
        a.tries++
        if (a.tries % 4) { a.back = 1.4; a.backDir = a.tries % 2 ? 0.7 : -0.7 }
        else { const p = lineAt(r.line, r.s + 6, 0); Object.assign(c, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, w: 0, speed: 0, y: h.surfaceY(p.x, p.z) }) }
      }
      run(a, dt)
      h.roadHurts?.(c, a.body)
    }
    if (r.s >= r.line.len - 5) { a.arrived = true; a.rolls = 1 }
  }

  function frame(dt) {
    for (const a of list.slice()) {
      if (a.gone) continue
      const c = a.car
      a.dist = hypot(c.x - car.x, c.z - car.z)
      a.live = a.dist < NEAR && city.has(floor(c.x / TILE), floor(-c.z / TILE))
      if (a.mode === 'line') follow(a, dt)
      else if (a.mode === 'drive') { a.think?.(dt, a); if (a.live && !a.gone) run(a, dt) }
      else if (a.mode === 'stand' && a.live) stand(a, dt)
      if (a.gone || !a.live || a.mode === 'raced') continue
      if (a.blocks) { const s = traffic.stops.find((x) => x.id === a.stop); if (s) { s.x = c.x; s.y = c.y; s.z = c.z } }
      if (c.speed > 3) { h.props(c, false); traffic.contact(c, c.mass, 0, c.tough, dt) }
      if (!a.solid || a.hidden || a.dist > 9) continue
      const hit = h.rub(car, c, dt, a.soft)
      if (hit > 0.3) { a.rolls = 1.5; a.shoved = true; if (hit > 2.5) h.bump(hit); a.onHit?.(hit, a) }
    }
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k]
      if (a.live && b.live && a.solid && b.solid && a.mode !== 'raced' && b.mode !== 'raced' && (a.car.speed > 0.5 || b.car.speed > 0.5) && h.rub(a.car, b.car, dt) > 0.3) for (const x of [a, b]) { x.rolls = max(x.rolls, 1.5); x.shoved = true }
    }
  }

  function draw(dt, night) {
    let made = 0
    for (const a of list) {
      const c = a.car, d = hypot(c.x - car.x, c.z - car.z)
      if (d > DROP || a.hidden) { if (d > DROP) undraw(a); else if (a.mesh) a.mesh.visible = false; continue }
      if (!a.mesh) {
        // One new car a frame: building one takes some milliseconds.
        if (d > SEEN || made) continue
        made++
        a.mesh = a.look?.() ?? h.buildCar(a.build, { detail: h.low ? 0 : 1 })
        scene.add(a.mesh)
      }
      a.mesh.visible = true
      if (a.live) h.tilt(c, a.body, a.lean, dt)
      a.mesh.position.set(c.x, c.y + 0.07, c.z)
      a.mesh.rotation.set(a.lean.pitch, -c.h, a.lean.roll, 'YXZ')
      const back = h.backing(c)
      a.mesh.userData.update?.({ speed: back ? -c.speed : c.speed, steer: c.steer ?? 0, brake: a.input.brake > 0.05 && !back && c.speed > 0.3, lights: a.lights ?? night > 0.3, siren: a.siren, hazard: a.hazard, time: h.now(), dt })
      h.dentsTo(a.mesh, c)
    }
  }

  return {
    add, frame, draw,
    get list() { return list },
    get: (id) => list.find((a) => a.id === id) ?? null,
    async line(from, to) {
      const leg = await h.planLeg(from, [to.name ?? '', to.x, to.z]).catch(() => null)
      return leg ? join([leg]) : null
    },
    // How far along a line a place is: { s, d, off }.
    along: (line, x, z, near) => locate(line, x, z, near),
    clear() { for (const a of list.slice()) remove(a) },
  }
}
