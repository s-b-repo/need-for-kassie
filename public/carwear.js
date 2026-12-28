// What a car keeps of its knocks when he gets out of it, and what it costs to put that right. carDamage.js has the parts
// and what each does to the driving; here they are written down for every car, priced, mended and patched. Pure rules.
//
//   const wear = createWear(storage)
//     wear.of(car)                     { damage, engine, tank, suspension, wheels[4], doors, windows, patched }: a copy
//     wear.keep(car, state)            writes it down (only when it changed)       wear.hurt(car)   0 to 1: how bad it is
//   snapshot(damage, parts, patched)   a state from the car in the world           restore(state, parts)   and back into it
//   bill(state, car, { cut, share })   what is wrong, worst first: [{ id, label, state, level, price }]. cut: discounts,
//                                      0 to 1, never more than CUT. share: BACK for a back-street panel beater
//   mend(state, ids, { half })         a new state with those jobs done; the one called half only half
//   patch(state, off)                  a new state with the roadside patch on, or null: nothing to patch, or patched already
//   towCost(car, cash)                 what the tow truck asks after a wreck
//
// A part's price is BASE for its size, times the class of the car (upgrades.js classOf), times how far gone it is: a small
// job costs a third of a new part. A patch lasts until a real repair: the next one needs a workshop.
import { classOf } from './upgrades.js'
import { prices } from './career.js'
import { vehicles } from './model.js'

export const WEAR_KEY = 'need-for-kassie:wear:1'
export const BASE = { engine: 1800, tank: 900, suspension: 1100, wheel: 450, door: 600, window: 350, body: 1500 }
export const LEAST = 0.35 // of a part's price, for the smallest job on it
export const CUT = 0.6 // the most every discount together takes off a repair (legacy.js CAP says the same)
export const BACK = 0.55 // what a back-street panel beater asks of the workshop's price
export const BOTCH = 1 / 8 // how often he leaves one job half done
export const PATCH = { off: 0.35, cost: 120 }
export const TOW = { call: 350, share: 0.012, most: 15000, purse: 0.1 }
export const SEEN = 0.05 // less than this is a scratch: nobody writes a bill for it

const { max, min, round } = Math
const part = (v) => (Number.isFinite(+v) ? round(min(1, max(0, +v)) * 1000) / 1000 : 0)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
export const sound = () => ({ damage: 0, engine: 0, tank: 0, suspension: 0, wheels: [0, 0, 0, 0], doors: { left: 0, right: 0 }, windows: { left: false, right: false }, patched: false })
function clean(o) {
  const s = plain(o), w = Array.isArray(s.wheels) ? s.wheels : [], d = plain(s.doors), g = plain(s.windows)
  return { damage: part(s.damage), engine: part(s.engine), tank: part(s.tank), suspension: part(s.suspension), wheels: [0, 1, 2, 3].map((i) => part(w[i])), doors: { left: part(d.left), right: part(d.right) }, windows: { left: g.left === true, right: g.right === true }, patched: s.patched === true }
}

export const snapshot = (damage, parts, patched = false) => clean({ ...parts, damage, patched })
export function restore(state, parts) {
  const s = clean(state)
  Object.assign(parts, { engine: s.engine, tank: s.tank, suspension: s.suspension, wheels: s.wheels, doors: s.doors, windows: s.windows })
  return s.damage
}

const WHEELS = ['Front left wheel', 'Front right wheel', 'Rear left wheel', 'Rear right wheel']
// Every job there can be: its name, its price base, and how to read and set it.
const JOBS = [
  { id: 'engine', label: 'Engine', base: 'engine', words: ['runs a bit rough', 'smoking', 'dead'], get: (s) => s.engine, set: (s, v) => { s.engine = v } },
  { id: 'suspension', label: 'Suspension', base: 'suspension', words: ['a little tired', 'sagging', 'broken'], get: (s) => s.suspension, set: (s, v) => { s.suspension = v } },
  { id: 'tank', label: 'Boost tank', base: 'tank', words: ['dented', 'leaking', 'split'], get: (s) => s.tank, set: (s, v) => { s.tank = v } },
  ...WHEELS.map((label, i) => ({ id: 'wheel-' + i, label, base: 'wheel', words: ['out of line', 'bent', 'smashed'], get: (s) => s.wheels[i], set: (s, v) => { s.wheels[i] = v } })),
  ...['left', 'right'].map((side) => ({ id: 'door-' + side, label: side === 'left' ? 'Left doors' : 'Right doors', base: 'door', words: ['scratched', 'dented', 'stoved in'], get: (s) => s.doors[side], set: (s, v) => { s.doors[side] = v } })),
  ...['left', 'right'].map((side) => ({ id: 'window-' + side, label: side === 'left' ? 'Left window' : 'Right window', base: 'window', words: ['cracked', 'cracked', 'smashed'], get: (s) => (s.windows[side] ? 1 : 0), set: (s, v) => { s.windows[side] = v >= 1 } })),
  { id: 'body', label: 'Bodywork', base: 'body', words: ['scuffed', 'bashed', 'a wreck'], get: (s) => s.damage, set: (s, v) => { s.damage = v } },
]
const word = (j, level) => j.words[level >= 1 ? 2 : level >= 0.5 ? 1 : 0]
const r10 = (n) => max(10, round(n / 10) * 10)

export const cutOf = (cut) => min(CUT, max(0, Number.isFinite(+cut) ? +cut : 0))
export function bill(state, car, { cut = 0, share = 1 } = {}) {
  const s = clean(state), k = classOf(car) * (1 - cutOf(cut)) * share
  return JOBS.map((j) => ({ j, level: j.get(s) })).filter(({ level }) => level > SEEN)
    .map(({ j, level }) => ({ id: j.id, label: j.label, state: word(j, level), level, price: r10(BASE[j.base] * k * (LEAST + (1 - LEAST) * level)) }))
    .sort((a, b) => b.level - a.level)
}
export function mend(state, ids, { half = null } = {}) {
  const s = clean(state)
  for (const j of JOBS) if (ids.includes(j.id)) j.set(s, j.id === half ? part(j.get(s) / 2) : 0)
  // Scratches nobody bills for go with any real job, and so does the tape of the last patch.
  if (ids.length) for (const j of JOBS) if (j.get(s) <= SEEN) j.set(s, 0)
  if (ids.length) s.patched = false
  return s
}
export function patch(state, off = PATCH.off) {
  const s = clean(state)
  if (s.patched || !bill(s, 0).length) return null
  for (const j of JOBS) if (j.base !== 'window') j.set(s, part(max(0, j.get(s) - off * (j.id === 'body' ? 1 : 2))))
  // Plastic and tape over the windows.
  s.windows = { left: false, right: false }
  s.patched = true
  return s
}
// Never more than a tenth of what is in his pocket: a wreck must not ruin anybody.
export const towCost = (car, cash) => max(0, Math.floor(min(TOW.most, TOW.call + TOW.share * (prices[car] ?? 0), TOW.purse * max(0, +cash || 0)) / 10) * 10)

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function createWear(storage) {
  const cars = {}
  try {
    for (const [car, s] of Object.entries(plain(plain(JSON.parse(storage?.getItem(WEAR_KEY) ?? 'null')).cars))) if (vehicles[car]) cars[car] = clean(s)
  } catch {}
  return {
    of: (car) => clean(cars[car]),
    hurt: (car) => { const s = clean(cars[car]); return max(s.damage, ...JOBS.map((j) => j.get(s))) },
    keep(car, state) {
      if (!vehicles[car]) return false
      const s = clean(state)
      if (same(s, clean(cars[car]))) return false
      if (same(s, sound())) delete cars[car]
      else cars[car] = s
      try { storage?.setItem(WEAR_KEY, JSON.stringify({ v: 1, cars })) } catch {}
      return true
    },
  }
}
