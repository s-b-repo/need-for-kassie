// No free exits. What a chase does not let you walk out of, who in uniform can see the car, and number plates that
// belong to somebody else. Pure logic: world.js asks, and does what the answer says.
//
//   held({ heat, squad, bust, wreck })      why nobody travels, or lets the time go by, now; '' when nothing is in the way
//   wreckEnd({ heat, unseen, cash })        what a wreck in a chase comes to: null without one, else { end, tow, bounty }
//                                           end 'bust' they pull him out; 'foot' nobody saw it and he gets away without the car
//   backOnRoad({ heat, near })              R in a chase: { ok, seconds } or { ok: false, why }
//   patrolSees({ traffic, roamers, marshals }, car, range, blocked)
//                                           the first patrol, roving patrol or marshal with the car in view:
//                                           { kind: 'patrol' | 'marshal', x, z }, or null
//   const plates = createCleanPlates(licence, { now, random })
//     plates.fit()                          cloned plates are on; plates.plate is what they say
//     plates.on, plates.left (seconds), plates.strikes
//     plates.offence()                      an offence somebody saw: 'strike', 'blown' or null
//     plates.frame(dt, { heat, near, seen })  near: metres to the closest unit. 'blown' | 'over' | null
//     plates.blow()                         they are no good any more
// licence (cameras.js) keeps them with the fines, on the clock of all seconds ever played.
const { max, min, round, hypot, abs } = Math

export const TOW = { fee: 800, share: 0.05, most: 15000 } // rand; the share of his cash when he left the car behind
export const ON_FOOT = 8 // seconds unseen before a wreck can be walked away from
export const BACK = { seconds: 3, near: 12, slow: 3 } // R in a chase: how long it takes, no unit this close, stopped
export const CLEAN = { seconds: 1800, strikes: 2, close: 25, read: 1.5 } // half an hour; a unit this close reads them
export const MARSHAL_SEES = 42

export function held({ heat = 0, squad = false, bust = false, wreck = false } = {}) {
  if (bust) return 'Settle with the officer first'
  if (wreck) return 'Not now. The recovery is on its way'
  if (heat > 0) return 'Not with stars on you. Lose them first'
  if (squad) return 'Lose the people behind you first'
  return ''
}

export function wreckEnd({ heat = 0, unseen = 0, cash = 0 } = {}) {
  if (!(heat >= 1)) return null
  if (unseen >= ON_FOOT) return { end: 'foot', tow: min(TOW.most, max(TOW.fee, round((TOW.share * max(0, +cash || 0)) / 10) * 10)) }
  return { end: 'bust', tow: TOW.fee }
}

export function backOnRoad({ heat = 0, near = Infinity } = {}) {
  if (!(heat > 0)) return { ok: true, seconds: 0 }
  if (near < BACK.near) return { ok: false, why: 'They are too close for that. Drive' }
  return { ok: true, seconds: BACK.seconds }
}

// No car of a list is looked at twice, and nothing is made unless somebody sees him: this runs every frame.
export function patrolSees({ traffic = null, roamers = null, marshals = null } = {}, car, range, blocked = () => false) {
  const r2 = range * range
  if (marshals) {
    const m2 = min(range, MARSHAL_SEES) ** 2
    for (const m of marshals) {
      if (!m.node) continue
      const p = m.group.position, dx = p.x - car.x, dz = p.z - car.z
      if (dx * dx + dz * dz < m2 && abs(p.y - (car.y ?? p.y)) < 3 && !blocked(p.x, p.z, car.x, car.z)) return { kind: 'marshal', x: p.x, z: p.z }
    }
  }
  if (roamers) for (const p of roamers) {
    if (p.kind !== 'patrol' || p.gone) continue
    const dx = p.x - car.x, dz = p.z - car.z
    if (dx * dx + dz * dz < r2 && !blocked(p.x, p.z, car.x, car.z)) return { kind: 'patrol', x: p.x, z: p.z }
  }
  if (traffic) for (let i = 0, n = traffic.n; i < n; i++) {
    if (traffic.kind[i] !== 5) continue
    const dx = traffic.x[i] - car.x, dz = traffic.z[i] - car.z
    if (dx * dx + dz * dz < r2 && !blocked(traffic.x[i], traffic.z[i], car.x, car.z)) return { kind: 'patrol', x: traffic.x[i], z: traffic.z[i] }
  }
  return null
}

const LETTERS = 'BCDFGHJKLMNPRSTVWXYZ'
export function madeUpPlate(random = Math.random) {
  const pick = (s) => s[Math.floor(random() * s.length)]
  return pick(LETTERS) + pick(LETTERS) + ' ' + pick('0123456789') + pick('0123456789') + ' ' + pick(LETTERS) + pick(LETTERS) + ' GP'
}

export function createCleanPlates(licence, { now = () => 0, random = Math.random } = {}) {
  let read = 0
  const at = () => licence.clean, set = (c) => { licence.clean = c }
  const plates = {
    get left() { const c = at(); return c ? max(0, c.until - now()) : 0 },
    get on() { return plates.left > 0 },
    get plate() { return plates.on ? at().plate : '' },
    get strikes() { return at()?.strikes ?? 0 },
    fit() {
      read = 0
      set({ until: now() + CLEAN.seconds, strikes: 0, plate: madeUpPlate(random) })
      return plates.plate
    },
    blow() { const was = plates.on; read = 0; set(null); return was },
    offence() {
      if (!plates.on) return null
      const c = at(), strikes = c.strikes + 1
      if (strikes >= CLEAN.strikes) { plates.blow(); return 'blown' }
      set({ ...c, strikes })
      return 'strike'
    },
    frame(dt, { heat = 0, near = Infinity, seen = false } = {}) {
      if (!at()) return null
      if (!plates.on) { set(null); return 'over' }
      // Close behind him in a chase, with the car in view: somebody types the number in.
      read = heat > 0 && seen && near < CLEAN.close ? read + dt : 0
      if (read < CLEAN.read) return null
      plates.blow()
      return 'blown'
    },
  }
  return plates
}
