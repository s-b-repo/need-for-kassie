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
export const ITEMS = ['phone chargers', 'sunglasses', 'phone holders', 'a bag of oranges', 'a flag', 'roses', 'coat hangers', 'a cold drink', 'peanuts', 'a sun visor', 'an air freshener']
export const ASK = { asker: 10, washer: 10, vendor: 50 } // the rand a give hands over, by kind
export const WAIT = 1.2 // seconds stopped before someone comes to the window
export const STAY = 14 // seconds they wait at the window
export const WALK = 1.3 // walking speed, m/s
export const NIGHT = 0.6 // weather.night above this counts as night
export const HOTSPOT = 0.14 // the share of junctions known for smash-and-grabs
export const GRAB = 0.35 // the chance of a try at a hotspot, per stop at night
export const REACH = 34 // metres from the junction centre that count as waiting at it
export const KARMA_THRESHOLD = 60 // R60+ total corner tips earns live street warnings
export const INTEL_COOLDOWN = 45 // seconds between repeat-giver street warnings

// Tangible mini-perks granted when buying from corner robot vendors.
export const VENDOR_PERKS = {
  'a cold drink': { id: 'cold-drink', label: 'Cold Drink', desc: 'Clears fatigue & shakes (+12% boost steadiness)', clearFatigue: 0.45, sober: 0.25, boostAdd: 0.12, duration: 180 },
  'an umbrella': { id: 'umbrella', label: 'Umbrella', desc: 'Hail & rain visibility comfort', rainSightBoost: 0.2, hailComfort: true, duration: 240 },
  'an air freshener': { id: 'air-freshener', label: 'Air Freshener', desc: 'Cools nearby road rage & cabin tension', coolRage: 0.35, duration: 210 },
  'phone chargers': { id: 'air-freshener', label: 'Charger & Fresh Cabin', desc: 'Keeps GPS/phone topped & cools nearby rage', coolRage: 0.25, duration: 180 },
  'phone holders': { id: 'air-freshener', label: 'Dash Mount', desc: 'Clean dash focus & calmer traffic nerves', coolRage: 0.2, duration: 180 },
  sunglasses: { id: 'shades', label: 'Sun Shades', desc: 'Cuts glare & high-beam dazzle', glareCut: 0.5, duration: 210 },
  'a sun visor': { id: 'shades', label: 'Sun Visor', desc: 'Cuts Highveld afternoon glare', glareCut: 0.4, duration: 210 },
  'a bag of oranges': { id: 'snack', label: 'Bag of Oranges', desc: 'Steadies focus & +8% boost top-up', clearFatigue: 0.25, boostAdd: 0.08, duration: 150 },
  peanuts: { id: 'snack', label: 'Salted Peanuts', desc: 'Road snack · steadies focus', clearFatigue: 0.2, boostAdd: 0.06, duration: 150 },
  roses: { id: 'charm', label: 'Dashboard Roses', desc: 'Street goodwill & softer tempers', coolRage: 0.2, streetKarma: 5, duration: 180 },
  'a flag': { id: 'charm', label: 'Window Flag', desc: 'Local pride · +5% hustle charm', hustleBonus: 0.05, duration: 180 },
  'coat hangers': { id: 'charm', label: 'Spare Hangers', desc: 'Handy boot kit · small road karma', streetKarma: 5, duration: 120 },
}
export const vendorPerkFor = (item) => (item && VENDOR_PERKS[item] ? { ...VENDOR_PERKS[item] } : null)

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

export function createRobots(city, { initialGiven = 0 } = {}) {
  const people = new Map() // junction key -> person
  const activePerks = new Map() // perk.id -> { ...perk, left }
  let wait = 0, at = null, asked = null, grab = null, stopKey = null, given = Math.max(0, Math.round(+initialGiven || 0))
  let clock = 0, lastIntelAt = -999, warnings = 0
  const kerb = (node, p) => {
    // The kerb on the left of a car driving in along the first road (South Africa drives on the left), a few metres back from the centre.
    const e = node.edges[0]
    const i = e.a === node.key ? 2 : e.pts.length - 4
    const dx = e.pts[i] - node.x, dz = e.pts[i + 1] - node.z, d = Math.hypot(dx, dz) || 1
    const back = Math.min(9, d), side = e.width / 2 + 1.2
    p.hx = node.x + (dx / d) * back - (dz / d) * side
    p.hz = node.z + (dz / d) * back + (dx / d) * side
  }
  const karmaLevel = () => (given >= KARMA_THRESHOLD * 3 ? 3 : given >= KARMA_THRESHOLD * 2 ? 2 : given >= KARMA_THRESHOLD ? 1 : 0)
  const robots = {
    get people() { return [...people.values()].map(({ id, kind, x, z, h, state, sign, item, seed }) => ({ id, kind, x, z, h, state, sign, item, seed })) },
    get asking() { return asked },
    get given() { return given },
    setGiven(n) { given = Math.max(0, Math.round(+n || 0)); return given },
    get karma() { return { given, level: karmaLevel(), trusted: given >= KARMA_THRESHOLD, threshold: KARMA_THRESHOLD, warnings } },
    get perks() { return [...activePerks.values()].map((p) => ({ ...p })) },
    hasPerk(id) { return activePerks.has(id) },
    give(amount) {
      if (!asked || asked.state !== 'window') return { ok: false }
      amount = Math.max(0, Math.round(+amount || ASK[asked.kind]))
      asked.state = 'thanks'
      asked.timer = 2.5
      given += amount
      const wash = asked.kind === 'washer'
        ? { cleanDirt: true, dirt: 0, shineToast: 'Streak-free shine! Windscreen & paint gleaming.' }
        : null
      const perk = asked.kind === 'vendor' ? vendorPerkFor(asked.item) : null
      if (perk) activePerks.set(perk.id, { ...perk, left: perk.duration ?? 180 })
      const r = {
        ok: true,
        amount,
        kind: asked.kind,
        item: asked.item,
        cleanDirt: !!wash,
        wash,
        perk,
        trusted: given >= KARMA_THRESHOLD,
      }
      robots.pending.push({
        name: 'robot-thanks',
        kind: asked.kind,
        amount,
        item: asked.item,
        cleanDirt: !!wash,
        shineToast: wash?.shineToast ?? '',
        perk,
      })
      asked = null
      return r
    },
    pending: [],
    frame(dt, car, { night = 0, glass = 0, open = false, cash = 0, danger = 0, wet = 0, roadblock = null, random = Math.random } = {}) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      clock += dt
      for (const [id, pk] of activePerks) {
        pk.left -= dt
        if (pk.left <= 0) activePerks.delete(id)
      }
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
      const trusted = given >= KARMA_THRESHOLD
      if (stopped && wait > WAIT && fresh) {
        stopKey = here.key
        const p = people.get(here.key)
        if (p && p.state === 'kerb') { p.state = 'walking'; at = p }
        // A smash-and-grab at a hotspot at night, from the passenger side.
        const d = Math.max(0, Math.min(1, +danger || 0))
        const chance = p?.hotspot ? Math.min(0.9, GRAB * (1 + 1.5 * d)) : GRAB * 0.5 * d
        if (p && chance > 0 && night > NIGHT && !grab && random() < chance) {
          // Trusted repeat givers (given >= R60) get an early warning and extra time to pull off!
          if (trusted) {
            warnings++
            lastIntelAt = clock
            p.state = 'warn'
            p.timer = 3.5
            news.push({
              name: 'robot-intel',
              kind: 'smash-warn',
              line: '“Watch out, boss — smash-and-grab crew by this robot tonight! Keep moving!”',
              x: here.x,
              z: here.z,
            })
            grab = { t: 0, reach: 5.4, warned: true }
          } else {
            grab = { t: 0, reach: 3.2, warned: false }
          }
        } else if (trusted && p && roadblock && Number.isFinite(roadblock.x) && Number.isFinite(roadblock.z) && clock - lastIntelAt >= INTEL_COOLDOWN) {
          const rd = Math.hypot(roadblock.x - car.x, roadblock.z - car.z)
          if (rd > 40 && rd < 750) {
            warnings++
            lastIntelAt = clock
            news.push({
              name: 'robot-intel',
              kind: 'roadblock-warn',
              line: `“Heads up, my bra — KSS roadblock down ${roadblock.road || 'the main road'}!”`,
              x: roadblock.x,
              z: roadblock.z,
              road: roadblock.road || '',
            })
          }
        }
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
            const resolvedItem = p.kind === 'vendor' && wet > 0.3 ? 'an umbrella' : p.item
            p.item = resolvedItem
            news.push({
              name: 'robot-ask',
              kind: p.kind,
              sign: p.sign,
              item: resolvedItem,
              ask: ASK[p.kind],
              perk: p.kind === 'vendor' ? vendorPerkFor(resolvedItem) : null,
            })
          } else { p.x += (dx / d) * Math.min(d, WALK * dt); p.z += (dz / d) * Math.min(d, WALK * dt) }
        } else if (p.state === 'window') {
          p.x = wx; p.z = wz
          if (speed > 1.5) { p.state = 'back'; if (asked === p) { asked = null; news.push({ name: 'robot-ignored', kind: p.kind }) } }
          else if ((p.timer -= dt) <= 0) { p.state = 'back'; if (asked === p) asked = null }
        } else if (p.state === 'thanks' || p.state === 'warn') {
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
        if (speed > 3 && grab.t < grab.reach) { news.push({ name: 'robot-grab-escaped', warned: !!grab.warned }); grab = null }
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
