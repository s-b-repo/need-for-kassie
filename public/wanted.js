// The docket: what KSS has on file against Sbu's car. A chase (roam.js Pursuit) ends when he gets away; the
// docket does not. It is saved, it fills with every offence and with every second a unit has him in sight,
// and it never empties by itself. Its level is permanent: the bar can be worked back down to the floor of
// the level in a hideout (hideouts.js), but only a bent docket clerk (corruption.js) or a magistrate takes a level away.
// While he stays at large with a level of two or more, the docket creeps up a little anyway.
//
//   const docket = createWanted(localStorage)
//   docket.note(name, detail)  something happened  ->  { level, points, gained, up, title } or null
//   docket.tick(dt, { heat, seen, hidden })   every frame: time in sight and time at large
//   docket.lay(dt)             time laid low in a hideout: the bar drains towards the level's floor
//   docket.drop()              a bought level: back to the floor of the level below  ->  the new level
//                              (never below `marked`: a shooting stays)
//   docket.ease(points)        struck out by a magistrate (court.js)  ->  { gone, down }
//   docket.marked              the level shootings have marked the docket at; docket.shootings: how many
//   docket.scale               1, or less for somebody the KSS pays (blueside.js perks): a factor on the points of
//                              everything but shootings
//   docket.level, .title, .bar (0..1 within the level), .points, .next ({ title, need } or null)
//   docket.charges             { charge: count } for the docket card
//   docket.effects             what the level changes in a chase (see `effects` below)
//
// Events note() understands (anything else is ignored):
//   'offence' { level }        an offence a unit saw (roam.js raise)
//   'speeding'                 a speed trap clocked the car
//   'escaped' { peak }         got away from KSS
//   'busted'  { peak }         pulled over
//   'rammed-block'             forced a roadblock open
//   'rammed-unit'              rammed a KSS vehicle
//   'hot-job' { heat }         finished a job that brought KSS heat
//   'bribe' / 'bribe-refused' / 'sting'    see corruption.js
//   'convoy' { level }         got in the way of a VIP convoy (1) or hit the principal's car (2)
//   'evaded-trap'              drove off from a speed trap without stopping
//   'charge' { law }           a charge from a search of the car (inventory.js search() -> charges[].law).
//                              Points and the charge's name come from inventory.js LAWS. A warning (a
//                              personal amount of dagga: points 0, warn) is not a docket entry.
//                              venues.js LAWS add 'drunk-driving', 'drug-driving' and 'paying-for-sex'.
//   'shooting'                 shots fired in public (gunplay.js charges: once an incident)
//   'shot-unit'                shots into a KSS vehicle
//   'shot-person'              a person shot down
//   'shot-officer'             a KSS officer shot down
// A shooting puts the docket up at least one level, and marks it: `marked` is a level only a shooting
// raises, and the bent clerk cannot take the docket below it (drop() stops there). The player asked for
// shooting to be on record for good.

import { LAWS } from './inventory.js'
import { LAWS as VENUE_LAWS } from './venues.js'

export const ranks = [
  { title: 'Clean', points: 0 },
  { title: 'On file', points: 60 },
  { title: 'Person of interest', points: 180 },
  { title: 'Wanted', points: 400 },
  { title: 'Most wanted', points: 750 },
  { title: 'Public enemy', points: 1200 },
]
export const TOP = ranks.length - 1

// Points for each event, and the charge it goes on the docket as.
const clampHeat = (n) => Math.max(0, Math.min(8, Number.isFinite(+n) ? +n : 0))
const events = {
  offence: [(d) => 2 * Math.max(1, Math.min(3, +d.level || 1)), 'Reckless driving'],
  speeding: [() => 3, 'Speeding'],
  escaped: [(d) => 6 * Math.max(1, clampHeat(d.peak)), 'Evading arrest'],
  busted: [(d) => 10 + 4 * clampHeat(d.peak), 'Arrested and released'],
  'rammed-block': [() => 15, 'Breaking a roadblock'],
  'rammed-unit': [() => 6, 'Damaging a KSS vehicle'],
  'hot-job': [(d) => 5 * Math.max(1, clampHeat(d.heat)), 'Wanted for questioning'],
  bribe: [() => 4, 'Bribery (paid)'],
  'bribe-refused': [() => 25, 'Attempted bribery'],
  sting: [() => 40, 'Bribing an undercover officer'],
  convoy: [(d) => (+d.level >= 2 ? 45 : 15), 'Obstructing a VIP convoy'],
  'evaded-trap': [() => 10, 'Failing to stop'],
  'fuel-theft': [() => 12, 'Leaving a pump without paying'],
  // Shootings (gunplay.js). Each jumps the docket at least one level (SHOOTINGS) and marks it.
  shooting: [() => 40, 'Discharging a firearm in public'],
  'shot-unit': [() => 120, 'Shooting at a KSS vehicle'],
  'shot-person': [() => 200, 'Attempted murder'],
  'shot-officer': [() => 260, 'Attempted murder of a KSS officer'],
}
export const SHOOTINGS = ['shooting', 'shot-unit', 'shot-person', 'shot-officer']
const SHOT_CHARGES = SHOOTINGS.map((k) => events[k][1])
for (const [id, law] of Object.entries({ ...VENUE_LAWS, ...LAWS })) if (law.points > 0 && !law.warn) events['law:' + id] = [() => law.points, law.label]
// In sight of a unit: points per second per star. At large: points per second per level, from level 2.
export const IN_SIGHT = 0.18
export const AT_LARGE = 0.004
// In a hideout the bar drains this many points a second, never below the floor of the level.
export const LAY_LOW = 1.2

// What a level changes. recognise: seconds a patrol must have the car close and in view before it knows the
// plates and starts a chase with no offence (Infinity: never). open: the stars a chase opens at. block: how
// soon roadblocks come (a factor on their interval). price and trust: on a bribe (corruption.js).
export const effectsByLevel = [
  { recognise: Infinity, open: 1, block: 1, price: 1, trust: 1 },
  { recognise: Infinity, open: 1, block: 1, price: 1.25, trust: 1 },
  { recognise: 6, open: 1, block: 0.95, price: 1.6, trust: 0.9 },
  { recognise: 4, open: 2, block: 0.85, price: 2, trust: 0.75 },
  { recognise: 2.5, open: 2, block: 0.75, price: 2.6, trust: 0.55 },
  { recognise: 1.5, open: 3, block: 0.65, price: 3.4, trust: 0.35 },
]

const key = 'need-for-kassie:wanted:1'
const most = 99999
const whole = (n) => (Number.isFinite(+n) && +n >= 0 ? Math.min(+n, most) : 0)
const levelOf = (p) => ranks.findLastIndex((r) => p >= r.points)
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}

export function createWanted(storage = memory()) {
  // floor: the level reached, which the bar never drops below. Only drop() lowers it, and never below
  // marked, the level the last shooting left it at.
  let points = 0, floor = 0, marked = 0, charges = {}, since = 0
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    if (s) {
      points = whole(s.points)
      floor = Math.max(0, Math.min(TOP, Number.isInteger(s.floor) ? s.floor : levelOf(points)))
      marked = Math.max(0, Math.min(TOP, Number.isInteger(s.marked) ? s.marked : 0))
      if (s.charges && typeof s.charges === 'object')
        for (const [k, v] of Object.entries(s.charges)) if (Object.values(events).some((e) => e[1] === k) && Number.isInteger(v) && v > 0) charges[k] = Math.min(v, 9999)
    }
  } catch {}
  floor = Math.max(floor, levelOf(points), marked)
  function save() {
    since = 0
    try { storage.setItem(key, JSON.stringify({ points: Math.round(points * 10) / 10, floor, marked, charges })) } catch {}
  }
  // Points move; the level follows them up and stays when they go down.
  function add(gain) {
    const before = floor
    points = Math.min(most, Math.max(ranks[floor].points, points + gain))
    floor = Math.max(floor, levelOf(points))
    return floor > before
  }
  const docket = {
    scale: 1,
    get points() { return points },
    get level() { return floor },
    get title() { return ranks[floor].title },
    // Progress through the current level, 0..1. At the top it is how far past the top level's floor, to twice it.
    get bar() {
      const lo = ranks[floor].points, hi = ranks[floor + 1]?.points ?? lo * 2
      return Math.max(0, Math.min(1, (points - lo) / (hi - lo)))
    },
    get next() {
      const n = ranks[floor + 1]
      return n ? { title: n.title, need: Math.ceil(n.points - points) } : null
    },
    get charges() { return { ...charges } },
    // The level shootings marked the docket at: drop() cannot go below it.
    get marked() { return marked },
    // How many shootings are on the docket, of any kind.
    get shootings() { return SHOT_CHARGES.reduce((n, c) => n + (charges[c] ?? 0), 0) },
    get effects() { return { ...effectsByLevel[floor] } },
    note(name, detail = {}) {
      if (name === 'charge') name = 'law:' + String(detail?.law)
      const e = Object.hasOwn(events, name) ? events[name] : null
      if (!e) return null
      let gained = e[0](detail ?? {})
      // A shooting: at least up to the next level, and the docket is marked there.
      const shot = SHOOTINGS.includes(name)
      if (shot && floor < TOP) gained = Math.max(gained, ranks[floor + 1].points - points)
      if (!shot) gained = Math.round(gained * docket.scale * 10) / 10
      const up = add(gained)
      if (shot) marked = Math.max(marked, floor)
      charges[e[1]] = Math.min(9999, (charges[e[1]] ?? 0) + 1)
      save()
      return { level: floor, points, gained, up, title: ranks[floor].title }
    },
    // Every frame. heat: the chase's stars; seen: a unit has the car in view; hidden: laid low in a hideout.
    // Returns true when the level went up.
    tick(dt, { heat = 0, seen = false, hidden = false } = {}) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      let gain = 0
      if (seen && heat >= 1) gain += dt * IN_SIGHT * Math.min(8, heat)
      else if (!hidden && heat < 1 && floor >= 2) gain += dt * AT_LARGE * floor
      if (!gain) return false
      const up = add(gain * docket.scale)
      if (up || (since += dt) > 5) save()
      return up
    },
    // Laid low: the bar drains towards the floor of the level, never through it. Returns the points drained.
    lay(dt) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const was = points
      points = Math.max(ranks[floor].points, points - dt * LAY_LOW)
      if ((since += dt) > 5) save()
      return was - points
    },
    // A level taken off the docket: back to the floor of the level below. Returns the new level.
    drop() {
      if (floor <= marked) return floor
      floor -= 1
      points = ranks[floor].points
      save()
      return floor
    },
    // Struck out by a magistrate: points go, and the level with them, but never below what a shooting marked. Returns the
    // points that went and whether the level came down.
    ease(n) {
      const was = points, level = floor
      points = Math.max(ranks[marked].points, points - Math.max(0, +n || 0))
      floor = Math.max(marked, levelOf(points))
      save()
      return { gone: Math.round(was - points), down: floor < level }
    },
    save,
  }
  return docket
}
