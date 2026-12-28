// The cars at a front while it is raided. Two KSS cars that stand there with their lights on until somebody gives them a
// better idea, and the three cars of a rival crew, who came to break things and will break his first if he is near.
//
//   raider(h, { id, post, x, z, h, name, vehicle, paint, health, onRam })   one rival car: it goes for the player while he is
//        near the post, and back to the post when he is not. .health .down .dist .remove()
//   patrol(h, { id, x, z, h })     one KSS car, parked across.  .after()   it drives after the player from now on
import { createUnstick } from './jobkit.js'

const { sin, cos, hypot, atan2, abs, min, max, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v)), wrap = (a) => atan2(sin(a), cos(a))
export const WAKE = 85 // metres from the front: nearer than that, he is who they came for

// Steers a car at a point, at most so fast.
function head(c, i, x, z, top) {
  const err = wrap(atan2(x - c.x, -(z - c.z)) - c.h), want = abs(err) > 1.2 ? min(top, 7) : top
  i.dir = clamp(err * 2.4, -1, 1)
  i.gas = c.speed < want ? 1 : 0
  i.brake = c.speed > want + 3 ? 0.6 : 0
  i.hand = false
}

export function raider(h, o) {
  const s = h.spec_, stuck = createUnstick(h.random)
  let hurt = 0, swing = 0, his = 0 // how fast the player came: only his own ramming counts
  const run = {
    health: o.health ?? 3, of: o.health ?? 3, actor: null,
    get car() { return run.actor.car },
    get down() { return run.health <= 0 },
    get dist() { return hypot(run.car.x - h.car.x, run.car.z - h.car.z) },
    remove: () => run.actor.remove(),
  }
  run.actor = h.actors.add({
    id: o.id, name: o.name, vehicle: o.vehicle, build: { ...h.stock, vehicle: o.vehicle, paint: o.paint ?? 0, glow: 0 }, x: o.x, z: o.z, h: o.h, colour: '#ff9a2e', edge: true, mode: 'drive', soft: 0.7,
    tune: { ...s, top: min(s.top, 34) * 0.85, acc: s.acc * 0.75, armour: 0 },
    onHit(speed) {
      if (speed < 2.5 || his < 5 || h.now - hurt < 0.5 || run.down) return
      hurt = h.now
      run.health = max(0, run.health - (speed > 9 ? 2 : 1))
      if (run.down) Object.assign(run.actor, { hazard: true, colour: null })
      o.onRam?.(run, speed)
    },
    think(dt, a) {
      const c = a.car, i = a.input
      hurt = min(hurt, h.now)
      his = max(h.car.speed, his - 20 * dt)
      if (run.down) { Object.assign(i, { gas: 0, dir: 0, brake: c.speed > 1 ? 1 : 0, hand: c.speed <= 1 }); return }
      const him = hypot(h.car.x - o.post.x, h.car.z - o.post.z) < WAKE, d = hypot(h.car.x - c.x, h.car.z - c.z)
      swing += dt
      if (him) head(c, i, h.car.x + h.car.vx * clamp(d / 25, 0, 1), h.car.z + h.car.vz * clamp(d / 25, 0, 1), d < 14 ? 10 : 17)
      else {
        // Round the front, and stop there: the shutter is what they came for.
        const x = o.post.x + sin(swing * 0.4 + o.turn) * 6, z = o.post.z - cos(swing * 0.4 + o.turn) * 6, away = hypot(x - c.x, z - c.z)
        head(c, i, x, z, away > 12 ? 9 : 0)
        if (away <= 12) Object.assign(i, { brake: c.speed > 1 ? 0.8 : 0, hand: c.speed <= 1 })
      }
      if (i.gas) stuck(dt, c, i)
    },
  })
  return run
}

export function patrol(h, { id, x, z, h: way }) {
  const stuck = createUnstick(h.random)
  const actor = h.actors.add({ id, name: 'KSS', vehicle: 5, build: { ...h.stock, vehicle: 5, paint: 7, glow: 0 }, x, z, h: way, colour: '#5fb4ff', edge: true, siren: true, blocks: true })
  return {
    actor, get car() { return actor.car }, get gone() { return actor.gone }, remove: () => actor.remove(),
    after() {
      actor.block(false)
      actor.mode = 'drive'
      actor.think = (dt, a) => { head(a.car, a.input, h.car.x, h.car.z, 19); stuck(dt, a.car, a.input) }
    },
  }
}
export const across = (k) => (k % 2 ? 1 : -1) * PI * 0.14 // how far off straight a parked one stands