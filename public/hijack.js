// A carjacking attempt, in a police precinct that is among the country's worst for it (hotspots.js). A car
// that stops in such a precinct (a robot, a queue, a stop street) can be boxed in: a car swings in across
// its nose, and two men walk to the driver's door. Drive off before they reach it, or let the glass and the
// plating hold: laminated glass buys a few seconds, and bulletproof glass, or laminated glass with full
// armour plating, keeps them out.
// Caught, the car is taken at gunpoint and Sbu is left at the roadside, unhurt, with his cash gone; a
// recovery firm finds the car later. Nothing graphic is shown: no weapon is drawn and nobody is hurt.
//
// The odds are the game's, set so a hotspot feels dangerous without making every stop a fight: at most one
// try per stop, a cooling-off time between tries, more after dark, scaled by the station's count.
//
//   const jack = createHijack({ random })
//   jack.frame(dt, car, { danger, night, glass, armour })   every frame. car { x, z, h, speed }; danger 0..1
//       from hotspots.js (0 outside a hotspot); night 0..1; glass 0..2 and armour 0..0.5 from the car's spec.
//       Returns news: 'hijack-start' { x, z, h } the blocking car's place and heading, 'hijack-escaped',
//       'hijack-held' (the glass and plating held), 'hijacked' (the host takes the cash on hand and has the car
//       recovered)
//   jack.begin(car, glass)   start a try now, without the dice
//   jack.state      'none' | 'boxing' | 'approach'
//   jack.block      { x, z, h } while a try is on: the car across the nose
//   jack.people     [{ x, z, h, walking }] the two men, for the host to draw
//   jack.time       seconds left before they reach the door
export const STOP = 2.5 // seconds stopped before a try can start
export const BASE = 0.12 // chance of a try per stop at the worst station by day
export const NIGHT = 2.2 // how much likelier after dark (weather.night > 0.6)
export const WAIT = 180 // seconds between tries
export const BOX = 1.2 // seconds for the car to swing in
export const REACH = 4.5 // seconds for the men to reach the door
export const LAMINATED = 2.5 // extra seconds laminated glass buys
export const AWAY = 6 // m/s: driving away at this speed gets clear

export function createHijack({ random = Math.random } = {}) {
  let state = 'none', stopped = 0, rolled = false, cool = 30, t = 0, block = null, people = [], left = 0, start = null
  const jack = {
    get state() { return state },
    get block() { return block },
    get people() { return people },
    get time() { return left },
    clear() { state = 'none'; block = null; people = []; t = 0; left = 0 },
    // A try starts now, whatever the dice say (frame rolls them; a test or a scripted scene calls this).
    begin(car, glass = 0, open = false) {
      // The car comes in at an angle across the nose, three to four metres ahead.
      const fx = Math.sin(car.h), fz = -Math.cos(car.h), side = random() < 0.5 ? 1 : -1
      block = { x: car.x + fx * 4.6 + Math.cos(car.h) * side * 0.6, z: car.z + fz * 4.6 + Math.sin(car.h) * side * 0.6, h: car.h + side * 0.9 }
      start = { x: car.x, z: car.z }
      state = 'boxing'
      t = 0
      left = BOX + REACH + (!open && glass === 1 ? LAMINATED : 0)
      return { name: 'hijack-start', x: block.x, z: block.z, h: block.h }
    },
    frame(dt, car, { danger = 0, night = 0, glass = 0, armour = 0, open = false } = {}) {
      const news = []
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const speed = Math.abs(car.speed ?? 0)
      cool = Math.max(0, cool - dt)
      if (state === 'none') {
        if (speed > 1.2) { stopped = 0; rolled = false; return news }
        stopped += dt
        if (stopped < STOP || rolled || cool > 0 || !(danger > 0)) return news
        rolled = true
        const p = Math.min(0.6, BASE * danger * (night > 0.6 ? NIGHT : 1))
        if (random() >= p) return news
        news.push(jack.begin(car, glass, open))
        return news
      }
      t += dt
      left = Math.max(0, left - dt)
      // Driving off: past the blocking car or back the way it came, at speed.
      if (speed > AWAY && Math.hypot(car.x - start.x, car.z - start.z) > 6) {
        news.push({ name: 'hijack-escaped' })
        cool = WAIT
        jack.clear()
        return news
      }
      if (state === 'boxing' && t >= BOX) {
        state = 'approach'
        // Two men get out of the blocking car and walk to the driver's door (right-hand side).
        people = [0, 1].map((i) => ({ x: block.x + Math.cos(block.h) * (i ? 1 : -1), z: block.z + Math.sin(block.h) * (i ? 1 : -1), h: 0, walking: true }))
      }
      if (state === 'approach') {
        const doors = [[1.3, 0.4], [1.3, -1.2]] // beside the driver's door and the rear door on that side
        let arrived = true
        people.forEach((p, i) => {
          const tx = car.x + Math.cos(car.h) * doors[i][0] + Math.sin(car.h) * doors[i][1], tz = car.z + Math.sin(car.h) * doors[i][0] - Math.cos(car.h) * doors[i][1]
          const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz)
          p.h = Math.atan2(dx, -dz)
          p.walking = d > 0.3
          if (d > 0.6) arrived = false
          if (d > 0.3) { const s = Math.min(d, 1.6 * dt); p.x += (dx / d) * s; p.z += (dz / d) * s }
        })
        // They have to get to the car: creeping away (or just being far from the men on foot)
        // gets clear, however the glass timer stands. The old code resolved on the timer alone,
        // taking the car from men still walking up behind it.
        if (people.every((p) => Math.hypot(p.x - car.x, p.z - car.z) > 20) || Math.hypot(car.x - start.x, car.z - start.z) > 25) {
          news.push({ name: 'hijack-escaped' })
          cool = WAIT
          jack.clear()
          return news
        }
        if (left <= 0 && arrived) {
          cool = WAIT
          if (!open && (glass >= 2 || (glass >= 1 && armour >= 0.5))) news.push({ name: 'hijack-held' })
          else news.push({ name: 'hijacked' })
          jack.clear()
        }
      }
      return news
    },
  }
  return jack
}
