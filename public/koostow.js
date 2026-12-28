// Work from Koos Venter, for somebody who pulled him out of his truck in the story: a car that has died at the side of
// the road, a rope, and an address. Hook it on, keep under SNAP with it, and do not bend it.
//
//   towPay(metres, bent)          rand for a tow of so many metres, less what was bent on the way (0 to 1)
//   pulled(c, hitch, length, dt)  moves a towed car c { x, z, h, half } after the hitch it hangs on
//   createKoosTow(h, every)       .frame(dt) sends the text now and then (every: Infinity never does); .offer() sends it now
//                                 .fetch(o) somebody else's: { key, name, at, end, vehicle, what, who, contact, pay, look, done(won) }
import * as THREE from './three.module.min.js'
import { lead, beyond } from './jobkit.js'

export const PAY = [3000, 6000], LONG = 3600 // rand, and the metres that earn the most
export const ROPE = 3.4, SNAP = 21, SLACK = 1.2, HOOK = 3 // metres of rope, m/s it holds, seconds above that, seconds to tie it on
const { sin, cos, hypot, atan2, min, max, round } = Math

export const towPay = (metres, bent = 0) => round((PAY[0] + (PAY[1] - PAY[0]) * min(1, max(0, metres) / LONG)) * (1 - min(0.5, max(0, bent))) / 50) * 50

// The nose goes where the rope lets it; the back wheels only follow it, as on any car that is pulled.
export function pulled(c, hitch, length, dt) {
  const fx = sin(c.h), fz = -cos(c.h)
  let nx = c.x + fx * c.half, nz = c.z + fz * c.half
  const dx = hitch.x - nx, dz = hitch.z - nz, d = hypot(dx, dz)
  if (d <= length) { c.speed = 0; return 0 }
  const ax = c.x - fx * c.half * 0.7, az = c.z - fz * c.half * 0.7
  nx = hitch.x - (dx / d) * length; nz = hitch.z - (dz / d) * length
  c.h = atan2(nx - ax, -(nz - az))
  const x = nx - sin(c.h) * c.half, z = nz + cos(c.h) * c.half
  c.speed = dt > 0 ? hypot(x - c.x, z - c.z) / dt : 0
  c.x = x; c.z = z
  return d - length
}

const KOOS = {
  name: 'Koos Venter', colour: '#ffd93b',
  open: ['She’s standing there with her lights on, poor thing. Be nice to her.', 'The rope is in your boot. My good one. I know how long it is.'],
  half: ['Slowly, hey? That’s somebody’s whole life on a rope.', 'My pa towed a church organ once. Same rules. No bumps.'],
  late: ['The customer is phoning me. I’m not picking up. Hurry.'],
  hurt: ['I heard that from here!', 'That was a good bumper, boet. Was.'],
  seen: ['Blue lights? For a tow? Ag no, what did you do?'],
  won: ['Not a scratch that I’ll admit to. Thanks, laaitie.', 'See? Honest work. It won’t kill you.'],
  lost: ['I’ll fetch her myself. Next time, hey.'],
}
const CARS = [[1, 'little hatch'], [9, 'old Bafana'], [17, 'box shape'], [0, 'taxi'], [14, 'big saloon']]
const WHY = ['The gearbox is in the road.', 'It ran out of petrol and out of friends.', 'He says it was making a noise. Now it isn’t.', 'The clutch has left the building.']

export function createKoosTow(h, every = 40 * 60) {
  const { car, actors } = h
  let wait = every === Infinity ? every : 6 * 60, asked = null, work = null, left = null
  // One rope, made before the drive begins and shown when there is something on it.
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 6, 1, true).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe0b050, roughness: 0.9 }))
  rope.visible = false
  rope.frustumCulled = false
  h.scene.add(rope)
  const from = new THREE.Vector3(), to = new THREE.Vector3()
  function drawRope(on) {
    rope.visible = !!on
    if (!on) return
    const t = work.actor.car
    from.set(car.x - sin(car.h) * car.hl, car.y + 0.45, car.z + cos(car.h) * car.hl)
    to.set(t.x + sin(t.h) * t.hl, t.y + 0.45, t.z - cos(t.h) * t.hl)
    rope.position.copy(from).lerp(to, 0.5)
    rope.scale.z = max(0.01, from.distanceTo(to))
    rope.lookAt(to)
  }

  function offer() {
    const at = beyond(h, 500, 1500, { out: -0.7, kinds: [3, 6] })
    const end = at && h.place(1300 + h.random() * 1700)
    if (!at || !end || !h.routable({ x: car.x, z: car.z }, at) || !h.routable(at, end)) return false
    const [vehicle, what] = CARS[Math.floor(h.random() * CARS.length)], metres = hypot(end.x - at.x, end.z - at.z) * 1.3
    const mine = { at, end, vehicle, what, metres, until: h.now + 180, id: null }
    asked = mine
    mine.id = h.cases.text('Koos Venter', `Maseko. A ${what} is standing dead in ${at.road}. ${WHY[Math.floor(h.random() * WHY.length)]} My truck is busy. ${h.money(towPay(metres))} if it gets to ${end.name} in one piece. You in?`,
      [{ id: 'in', text: 'I’ll fetch it' }, { id: 'out', text: 'Not today' }], (choice) => {
        if (asked !== mine) { if (choice === 'in') h.say('Too late. Koos sent somebody else', 4); return }
        asked = null
        if (choice !== 'in') return
        if (h.job || h.mission || h.travelling || h.chase.heat > 0) return h.say('Not now: finish what you are busy with', 4)
        begin(mine)
      })
    return true
  }
  function begin(o) {
    left?.remove()
    left = null
    const actor = actors.add({ id: o.key ?? 'koos-tow', name: o.who ?? 'Koos’s customer', vehicle: o.vehicle, look: o.look ?? null, x: o.at.x, z: o.at.z, h: o.at.h, hazard: true, colour: '#ffd93b', edge: true })
    work = { ...o, actor, phase: 'go', hook: 0, fast: 0, bent: 0, was: car.damage }
    h.begin({ id: o.key ?? 'koos-tow', name: o.name ?? 'A tow for Koos', kind: 'run', pace: 9, from: 'jobs', contact: o.contact ?? KOOS }, {
      stops: [[o.at.road, o.at.x, o.at.z]], pay: o.pay ?? towPay(o.metres), limit: 240, run, text: `Fetch the ${o.what} in ${o.at.road} and tow it to ${o.end.name}. The rope holds to ${round(SNAP * 3.6)} km/h.`,
    })
    h.say(`Fetch the ${o.what} in ${o.at.road}. Stop in front of it and tie it on`, 6)
  }
  function run(dt, job) {
    const w = work, t = w.actor.car, go = lead(h, job, 12, w.phase === 'go' ? t : null), clock = job.limit - job.time
    if (w.phase === 'go') {
      const d = hypot(t.x - car.x, t.z - car.z), here = d < 11 && car.speed < 1
      w.hook = here ? w.hook + dt : 0
      if (w.hook >= HOOK) {
        w.phase = 'tow'
        w.was = car.damage
        w.actor.mode = 'held'
        w.actor.solid = false
        w.actor.edge = false
        t.half = t.hl
        // Time for the way there at a speed the rope likes, however long it took to find the car.
        job.limit = max(job.limit, job.time + 45 + (hypot(w.end.x - t.x, w.end.z - t.z) * 1.4) / 9)
        job.stops = [[w.end.name, w.end.x, w.end.z]]
        job.step = 0
        job.legFrom = 0
        h.routeToStop()
        h.say(`Tied on. Keep it under ${round(SNAP * 3.6)} km/h, and mind the corners: it cuts them`, 5)
        h.thump(3)
      }
      return { text: `The ${w.what} in ${w.at.road}`, meta: here ? 'Tying it on…' : d < 40 ? 'Stop close to it' : go.text, left: clock, progress: 0.4 * go.done }
    }
    pulled(t, { x: car.x - sin(car.h) * car.hl, z: car.z + cos(car.h) * car.hl }, ROPE, dt)
    t.y = h.city.surface(t.x, t.z, (Number.isFinite(t.y) ? t.y : car.y) + 1).y
    // What is bent on the way comes off the price.
    if (car.damage > w.was + 0.001) { w.bent += (car.damage - w.was) * 1.4; job.pay = w.pay ? round(w.pay * (1 - min(0.5, w.bent))) : towPay(w.metres, w.bent) }
    w.was = car.damage
    w.fast = car.speed > SNAP ? w.fast + dt : max(0, w.fast - dt)
    if (w.fast > SLACK || hypot(t.x - car.x, t.z - car.z) > 30) {
      w.phase = 'go'
      w.hook = w.fast = 0
      Object.assign(w.actor, { mode: 'stand', solid: true, edge: true, rolls: 3 })
      Object.assign(t, { vx: sin(t.h) * car.speed * 0.7, vz: -cos(t.h) * car.speed * 0.7, speed: car.speed * 0.7 })
      const r = h.city.nearestRoad(t.x, t.z, 60)
      w.at = { ...w.at, x: t.x, z: t.z, road: r?.e.name || w.at.road }
      job.stops = [[w.at.road, t.x, t.z]]
      job.step = 0
      job.legFrom = 0
      h.routeToStop()
      h.sayNow('The rope snapped! Go back, tie it on again, and slower this time', 5)
      return null
    }
    if (go.d < 20 && car.speed < 3) {
      job.title = 'Towed: the ' + w.what
      if (w.bent > 0.02) (job.rows ??= []).push(['Bent on the way', '−' + round(min(0.5, w.bent) * 100) + '%'])
      h.end(true)
      return null
    }
    return { text: w.end.name, meta: go.d < 40 ? 'Stop here' : w.fast > 0 ? 'Too fast for the rope!' : go.text + '  ·  ' + round(car.speed * 3.6) + ' of ' + round(SNAP * 3.6) + ' km/h', left: clock, progress: 0.4 + 0.6 * go.done }
  }
  return {
    offer,
    fetch(o) { if (work || h.job || h.mission || h.travelling || h.chase.heat > 0) return false; begin(o); return true },
    get busy() { return !!work },
    frame(dt) {
      drawRope(work?.phase === 'tow' && !work.actor.gone)
      if (left && left.dist > 160) { left.remove(); left = null }
      if (asked && h.now > asked.until) { h.cases.close(asked.id); asked = null }
      if (work || asked || (wait -= dt) > 0) return
      if (!h.quiet() || !offer()) { wait = 20; return }
      wait = every * (0.75 + 0.5 * h.random())
    },
    ended(job, won = false) {
      if (!work || job.id !== (work.key ?? 'koos-tow')) return
      work.done?.(won)
      drawRope(false)
      left = work?.actor ?? null
      if (left) Object.assign(left, { mode: 'stand', solid: true, colour: null, rolls: 1 })
      work = null
    },
    dispose() { h.scene.remove(rope); rope.geometry.dispose(); rope.material.dispose() },
  }
}
