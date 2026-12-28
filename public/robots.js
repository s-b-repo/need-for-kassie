// People at the robots (traffic lights). Every signal junction has someone working it: a person asking for
// help with a cardboard sign, a window washer with a squeegee, or a vendor with something to sell. They are
// everyday people trying to get by, and the game treats them that way: nobody is a joke, nobody is run down
// (world.js turns the car aside from people as from a post).
//
// When the car waits at the robot, the person at that corner walks to the driver's window (the right-hand
// side: South Africa drives on the left). G gives (`give`): a few rand, a wash paid for, something bought.
// Driving off is fine too; they wave the next car down.
//
// At night some junctions are known for smash-and-grabs: someone tries the passenger window of a car stopped
// there. Drive off before they reach it, or let the glass hold (wanted parts: 'glass' 1 laminated holds half
// the time, 2 bulletproof always). Otherwise a bag of cash goes through the window. Nobody is hurt.
//
//   const robots = createRobots(city)
//   robots.frame(dt, car, { night, glass, open, cash, danger, wet, random }) every frame. wet: in the rain they sell umbrellas. danger 0..1: how bad the area
//   is for car crime (the host's hotspot zone); it raises the chance of a smash-and-grab and spreads it to
//   junctions that are not known for it. open: the passenger window is already smashed (carDamage.js
//   effects().windows.left), so there is no glass to hold. car { x, z, h, speed }. Returns news:
//     'robot-ask' { kind, sign, item }   at the window; show the prompt (G to give, amount `ask`)
//     'robot-thanks' { kind, amount, item }    after a give; item: what a vendor sold
//     'robot-ignored' { kind }           the car drove off while they were at the window
//     'robot-grab' { held }              a smash-and-grab try; held: the glass held
//     'robot-grabbed' { lost }           it got through: `lost` rand gone (the host takes it from the wallet)
//     'robot-grab-escaped'               the car drove off in time
//   robots.people   [{ id, kind, x, z, h, state, sign, item, seed }] to draw near the car (walkers.js figures)
//   robots.asking   the person at the window, or null
//   robots.give(amount) -> { ok, amount, kind } when someone is at the window
//   robots.given    rand given since the robots were made (the host may save it)

export const KINDS = ['asker', 'washer', 'vendor']
export const SIGNS = [
  'Hungry. Anything helps. God bless',
  'Looking for work. Painting, gardening, building',
  'Mother of three. Please help',
  'Ex-miner. Still waiting for my pension',
  'Trying to get home to Limpopo',
  'Not a scam. Just hungry',
  'Ngicela usizo. Please help',
  'Ke kopa thuso. Anything helps',
  'Smile, it is free. Food is not',
  'Lost my job in the lockdown. Still trying',
]
export const ITEMS = ['phone chargers', 'sunglasses', 'phone holders', 'a bag of oranges', 'a flag', 'roses', 'coat hangers', 'a cold drink', 'peanuts', 'a sun visor']
export const ASK = { asker: 10, washer: 10, vendor: 50 } // the rand a give hands over, by kind
export const WAIT = 1.2 // seconds stopped before someone comes to the window
export const STAY = 14 // seconds they wait at the window
export const WALK = 1.3 // walking speed, m/s
export const NIGHT = 0.6 // weather.night above this counts as night
export const HOTSPOT = 0.14 // the share of junctions known for smash-and-grabs
export const GRAB = 0.35 // the chance of a try at a hotspot, per stop at night
export const REACH = 34 // metres from the junction centre that count as waiting at it

// A whole number from a junction key, so the same junction always has the same person.
function hash(key) {
  let h = 2166136261
  for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return h >>> 0
}
export function personAt(key) {
  const h = hash(key)
  const kind = KINDS[[0, 0, 1, 2][h % 4]]
  return {
    kind,
    sign: kind === 'asker' ? SIGNS[(h >>> 4) % SIGNS.length] : '',
    item: kind === 'vendor' ? ITEMS[(h >>> 8) % ITEMS.length] : '',
    seed: (h >>> 12) % 1000,
    hotspot: ((h >>> 20) % 1000) / 1000 < HOTSPOT,
  }
}

export function createRobots(city) {
  const people = new Map() // junction key -> person
  let wait = 0, at = null, asked = null, grab = null, stopKey = null, given = 0
  const kerb = (node, p) => {
    // The kerb on the left of a car driving in along the first road (South Africa drives on the left), a few metres back from the centre.
    const e = node.edges[0]
    const i = e.a === node.key ? 2 : e.pts.length - 4
    const dx = e.pts[i] - node.x, dz = e.pts[i + 1] - node.z, d = Math.hypot(dx, dz) || 1
    const back = Math.min(9, d), side = e.width / 2 + 1.2
    p.hx = node.x + (dx / d) * back - (dz / d) * side
    p.hz = node.z + (dz / d) * back + (dx / d) * side
  }
  const robots = {
    get people() { return [...people.values()].map(({ id, kind, x, z, h, state, sign, item, seed }) => ({ id, kind, x, z, h, state, sign, item, seed })) },
    get asking() { return asked },
    get given() { return given },
    give(amount) {
      if (!asked || asked.state !== 'window') return { ok: false }
      amount = Math.max(0, Math.round(+amount || ASK[asked.kind]))
      asked.state = 'thanks'
      asked.timer = 2.5
      given += amount
      const r = { ok: true, amount, kind: asked.kind }
      robots.pending.push({ name: 'robot-thanks', kind: asked.kind, amount, item: asked.item })
      asked = null
      return r
    },
    pending: [],
    frame(dt, car, { night = 0, glass = 0, open = false, cash = 0, danger = 0, wet = 0, random = Math.random } = {}) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const news = robots.pending.splice(0)
      // The junction the car is at or coming up to, if it has a robot.
      const node = city.nearestNode?.(car.x, car.z, 40)
      const here = node?.signal && Math.hypot(node.x - car.x, node.z - car.z) < REACH ? node : null
      if (here && !people.has(here.key)) {
        const p = { id: String(here.key), ...personAt(here.key), state: 'kerb', timer: 0, h: 0 }
        kerb(here, p)
        p.x = p.hx; p.z = p.hz
        people.set(here.key, p)
      }
      // Forget people well behind the car.
      for (const [k, p] of people) if (Math.hypot(p.x - car.x, p.z - car.z) > 160 && p.state === 'kerb') people.delete(k)
      const speed = Math.abs(car.speed ?? 0)
      const stopped = here && speed < 0.6
      wait = stopped ? wait + dt : 0
      const fresh = stopped && stopKey !== here.key
      if (stopped && wait > WAIT && fresh) {
        stopKey = here.key
        const p = people.get(here.key)
        if (p && p.state === 'kerb') { p.state = 'walking'; at = p }
        // A smash-and-grab at a hotspot at night, from the passenger side.
        const d = Math.max(0, Math.min(1, +danger || 0))
        const chance = p?.hotspot ? Math.min(0.9, GRAB * (1 + 1.5 * d)) : GRAB * 0.5 * d
        if (p && chance > 0 && night > NIGHT && !grab && random() < chance) grab = { t: 0, reach: 3.2 }
      }
      if (!here || speed > 3) stopKey = here && speed <= 3 ? stopKey : null
      // The driver's window: the right-hand side of the car, a metre out.
      const wx = car.x + Math.cos(car.h) * 1.6, wz = car.z + Math.sin(car.h) * 1.6
      for (const p of people.values()) {
        if (p.state === 'walking') {
          const dx = wx - p.x, dz = wz - p.z, d = Math.hypot(dx, dz)
          if (speed > 3) { p.state = 'back'; continue }
          p.h = Math.atan2(dx, -dz)
          if (d < 0.4) {
            p.state = 'window'
            p.timer = p.kind === 'washer' ? STAY + 2.5 : STAY
            asked = p
            news.push({ name: 'robot-ask', kind: p.kind, sign: p.sign, item: p.item = p.kind === 'vendor' && wet > 0.3 ? 'an umbrella' : p.item, ask: ASK[p.kind] })
          } else { p.x += (dx / d) * Math.min(d, WALK * dt); p.z += (dz / d) * Math.min(d, WALK * dt) }
        } else if (p.state === 'window') {
          p.x = wx; p.z = wz
          if (speed > 1.5) { p.state = 'back'; if (asked === p) { asked = null; news.push({ name: 'robot-ignored', kind: p.kind }) } }
          else if ((p.timer -= dt) <= 0) { p.state = 'back'; if (asked === p) asked = null }
        } else if (p.state === 'thanks') {
          if ((p.timer -= dt) <= 0 || speed > 1.5) p.state = 'back'
        } else if (p.state === 'back') {
          const dx = p.hx - p.x, dz = p.hz - p.z, d = Math.hypot(dx, dz)
          p.h = Math.atan2(dx, -dz)
          if (d < 0.3) { p.state = 'kerb'; p.x = p.hx; p.z = p.hz } else { p.x += (dx / d) * Math.min(d, WALK * dt); p.z += (dz / d) * Math.min(d, WALK * dt) }
        }
      }
      if (at && at.state === 'kerb') at = null
      // The smash-and-grab plays out over a few seconds; driving off in time ends it.
      if (grab) {
        grab.t += dt
        if (speed > 3 && grab.t < grab.reach) { news.push({ name: 'robot-grab-escaped' }); grab = null }
        else if (grab.t >= grab.reach) {
          const level = Math.max(0, Math.min(2, Math.floor(+glass || 0)))
          const held = !open && (level >= 2 || (level === 1 && random() < 0.5))
          news.push({ name: 'robot-grab', held })
          if (!held) news.push({ name: 'robot-grabbed', lost: Math.min(Math.max(0, Math.floor(+cash || 0)), 2500, Math.round(200 + 0.1 * Math.max(0, +cash || 0))) })
          grab = null
        }
      }
      return news
    },
  }
  return robots
}
