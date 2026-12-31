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
export const SERVICE_BASE = { oil: 450, pads: 650, tread: 950 }
export const SERVICE_ITEMS = ['oil', 'pads', 'tread']
export const SERVICE_SEEN = 0.92 // below this health, a consumable appears on the workshop service checklist
export const SMOKE_OIL = 0.22 // oil health below this triggers smoking-hood overheat warning
export const FADE_PADS = 0.35 // brake pad health below this causes progressive brake fade
export const BALD_TREAD = 0.35 // tyre tread below this drops wet grip sharply
export const BLOWOUT_TREAD = 0.15 // ruined tread below this risks a live rear tyre blowout during donuts/hard driving
export const LEAST = 0.35 // of a part's price, for the smallest job on it
export const CUT = 0.6 // the most every discount together takes off a repair (legacy.js CAP says the same)
export const BACK = 0.55 // what a back-street panel beater asks of the workshop's price
export const BOTCH = 1 / 8 // how often he leaves one job half done
export const PATCH = { off: 0.35, cost: 120 }
export const TOW = { call: 350, share: 0.012, most: 15000, purse: 0.1 }
export const SEEN = 0.05 // less than this is a scratch: nobody writes a bill for it

const { max, min, round } = Math
const part = (v) => (Number.isFinite(+v) ? round(min(1, max(0, +v)) * 1000) / 1000 : 0)
const health = (v) => (v === undefined || v === null || !Number.isFinite(+v) ? 1 : round(min(1, max(0, +v)) * 1000) / 1000)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
export const sound = () => ({
  damage: 0, engine: 0, tank: 0, suspension: 0, wheels: [0, 0, 0, 0],
  doors: { left: 0, right: 0 }, windows: { left: false, right: false }, patched: false,
  oil: 1, pads: 1, tread: 1,
})
function clean(o) {
  const s = plain(o), w = Array.isArray(s.wheels) ? s.wheels : [], d = plain(s.doors), g = plain(s.windows)
  return {
    damage: part(s.damage), engine: part(s.engine), tank: part(s.tank), suspension: part(s.suspension),
    wheels: [0, 1, 2, 3].map((i) => part(w[i])),
    doors: { left: part(d.left), right: part(d.right) },
    windows: { left: g.left === true, right: g.right === true },
    patched: s.patched === true,
    oil: health(s.oil), pads: health(s.pads), tread: health(s.tread),
  }
}

export const snapshot = (damage, parts, patched = false) => clean({ ...parts, damage, patched })
export function restore(state, parts) {
  const s = clean(state)
  Object.assign(parts, {
    engine: s.engine, tank: s.tank, suspension: s.suspension, wheels: s.wheels, doors: s.doors, windows: s.windows,
    oil: s.oil, pads: s.pads, tread: s.tread,
  })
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
const SERVICE_META = [
  { id: 'oil', label: 'Engine oil & filter', words: ['getting dark', 'thin & hot', 'burnt — smoking hood'] },
  { id: 'pads', label: 'Brake pads', words: ['glazed', 'fading hard', 'metal on metal'] },
  { id: 'tread', label: 'Tyre tread', words: ['scrubbed', 'slick in the wet', 'bald — blowout risk'] },
]
const word = (j, level) => j.words[level >= 1 ? 2 : level >= 0.5 ? 1 : 0]
const serviceWord = (m, h) => m.words[h <= 0.2 ? 2 : h <= 0.5 ? 1 : 0]
const r10 = (n) => max(10, round(n / 10) * 10)

export const cutOf = (cut) => min(CUT, max(0, Number.isFinite(+cut) ? +cut : 0))
export function bill(state, car, { cut = 0, share = 1 } = {}) {
  const s = clean(state), k = classOf(car) * (1 - cutOf(cut)) * share
  return JOBS.map((j) => ({ j, level: j.get(s) })).filter(({ level }) => level > SEEN)
    .map(({ j, level }) => ({ id: j.id, label: j.label, state: word(j, level), level, price: r10(BASE[j.base] * k * (LEAST + (1 - LEAST) * level)) }))
    .sort((a, b) => b.level - a.level)
}
export function serviceBill(state, car, { cut = 0, share = 1, all = false } = {}) {
  const s = clean(state), k = classOf(car) * (1 - cutOf(cut)) * share
  return SERVICE_META
    .map((m) => ({ m, health: s[m.id], wear: round((1 - s[m.id]) * 1000) / 1000 }))
    .filter(({ health: h }) => all || h < SERVICE_SEEN)
    .map(({ m, health: h, wear }) => ({
      id: m.id,
      label: m.label,
      state: h >= SERVICE_SEEN ? 'fresh' : serviceWord(m, h),
      health: h,
      wear,
      price: r10(SERVICE_BASE[m.id] * k * (LEAST + (1 - LEAST) * max(0.15, wear))),
    }))
    .sort((a, b) => a.health - b.health)
}
export function mend(state, ids, { half = null } = {}) {
  const s = clean(state)
  for (const j of JOBS) if (ids.includes(j.id)) j.set(s, j.id === half ? part(j.get(s) / 2) : 0)
  for (const k of SERVICE_ITEMS) if (ids.includes(k)) s[k] = k === half ? health(min(1, s[k] + (1 - s[k]) / 2)) : 1
  // Scratches nobody bills for go with any real job, and so does the tape of the last patch.
  if (ids.length) for (const j of JOBS) if (j.get(s) <= SEEN) j.set(s, 0)
  if (ids.length) s.patched = false
  return s
}
export function service(state, ids = SERVICE_ITEMS, { half = null } = {}) {
  const s = clean(state)
  const list = Array.isArray(ids) ? ids : SERVICE_ITEMS
  for (const k of SERVICE_ITEMS) {
    if (!list.includes(k)) continue
    s[k] = k === half ? health(min(1, s[k] + (1 - s[k]) / 2)) : 1
  }
  return s
}
export const fullService = (state) => service(state, SERVICE_ITEMS)
// Keep fuel.js forecourt service/oil/tyre state synced with workshop mechanical servicing.
export function syncFuelService(state, fuel, car, ids = SERVICE_ITEMS) {
  const next = service(state, ids)
  if (fuel && Number.isInteger(car)) {
    const all = SERVICE_ITEMS.every((k) => ids.includes(k))
    if (all) { fuel.serviced?.(car); fuel.pump?.(car) }
    else {
      if (ids.includes('oil')) { fuel.oil?.(car); fuel.serviced?.(car) }
      if (ids.includes('tread')) fuel.pump?.(car)
    }
  }
  return next
}

// Progressive mechanical fatigue from driving telemetry (redline/boost -> oil, heavy braking -> pads,
// donuts/slip/potholes -> tread). Returns { state, blowout, warnings }.
export function blowoutChance(tread, { slip = 0, spinning = false, speed = 0 } = {}) {
  if (tread > BLOWOUT_TREAD) return 0
  const ruin = (BLOWOUT_TREAD - tread) / BLOWOUT_TREAD // 0..1
  const stress = (spinning ? 1.4 : 0) + max(0, slip - 0.35) * 1.1 + max(0, speed - 22) * 0.015
  return min(0.65, ruin * (0.04 + stress * 0.28))
}
export function fatigue(state, dt, input = {}) {
  const s = clean(state)
  const t = max(0, min(5, Number(dt) || 0))
  if (!(t > 0)) return { state: s, blowout: false, warnings: [] }
  const rpm = max(0, min(1.2, Number(input.rpm) || 0))
  const speed = max(0, Number(input.speed) || 0)
  const gas = max(0, min(1, Number(input.gas) || 0))
  const brake = max(0, min(1, Number(input.brake) || 0))
  const slip = max(0, min(1.5, Number(input.slip) || 0))
  const boost = !!input.boost
  const handbrake = !!input.handbrake
  const spinning = !!input.spinning
  const pothole = max(0, Number(input.pothole) || 0)
  const boostTrim = Number.isFinite(+input.boostTrim) ? +input.boostTrim : 0
  const perk = typeof input.perk === 'string' ? input.perk : ''
  const baseMult = max(0.2, Number(input.wearMult) || 1) * (input.salvaged ? 2 : 1)

  const heatMult = (input.overboost ? 1.75 : 1) * max(0.75, 1 + (boostTrim > 0 ? boostTrim * 0.045 : boostTrim * 0.015))
  const oilPerk = perk === 'maseko-blueprint' ? 0.75 : 1
  const padPerk = perk === 'marlboro-carbon' ? 0.65 : perk === 'crown-gusset' ? 0.8 : 1
  const treadPerk = perk === 'zone6-angle' ? 0.7 : 1

  const wasOil = s.oil, wasPads = s.pads, wasTread = s.tread
  // Oil: gently wears while moving, rapidly at redline (rpm > 0.82) or under boost/overboost.
  const redline = rpm > 0.82 && gas > 0.3 ? (rpm - 0.82) / 0.18 : 0
  const oilWear = ((speed > 2 ? 0.00028 : 0) + redline * 0.0038 + (boost ? 0.0065 : 0)) * heatMult * oilPerk * baseMult * t
  // Pads: wear under braking scaled by speed, plus slight shock from hard potholes.
  const padWear = (brake > 0.1 && speed > 3 ? brake * (0.0018 + speed * 0.00024) : 0) * padPerk * baseMult * t + pothole * 0.015 * padPerk * baseMult
  // Tread: gentle cruise wear, rapid scrub under donuts/handbrake/high slip, plus direct pothole chunks.
  const donutBurn = (spinning ? 0.018 : 0) + (handbrake && speed > 5 ? 0.008 : 0) + max(0, slip - 0.35) * 0.014
  const treadWear = ((speed > 3 ? speed * 0.000018 : 0) + donutBurn) * treadPerk * baseMult * t + pothole * 0.045 * baseMult

  s.oil = health(s.oil - oilWear)
  s.pads = health(s.pads - padWear)
  s.tread = health(s.tread - treadWear)

  const warnings = []
  if (wasOil > 0.35 && s.oil <= 0.35) warnings.push('oil-low')
  if (wasOil > SMOKE_OIL && s.oil <= SMOKE_OIL) warnings.push('hood-smoke')
  if (wasPads > FADE_PADS && s.pads <= FADE_PADS) warnings.push('pads-fade')
  if (wasTread > BALD_TREAD && s.tread <= BALD_TREAD) warnings.push('tread-bald')

  let blowout = false
  const chance = blowoutChance(s.tread, { slip, spinning, speed }) * min(1, t)
  if (chance > 0 && typeof input.rand === 'number' && input.rand < chance) {
    blowout = true
    const rearIdx = s.wheels[2] <= s.wheels[3] ? 2 : 3
    s.wheels[rearIdx] = part(max(s.wheels[rearIdx], 0.85))
    warnings.push('blowout')
  }
  return { state: s, blowout, warnings }
}
export function fatigueEffects(state, { wet = 0 } = {}) {
  const s = clean(state)
  const wetness = max(0, min(1, Number(wet) || 0))
  // Oil: power loss below 0.30 and smoking hood below SMOKE_OIL (0.22).
  const oilLow = s.oil < 0.3 ? (0.3 - s.oil) / 0.3 : 0
  const acc = round((1 - oilLow * 0.18) * 1000) / 1000
  const top = round((1 - oilLow * 0.10) * 1000) / 1000
  const smoke = s.oil <= SMOKE_OIL ? round(((SMOKE_OIL - s.oil) / SMOKE_OIL) * 0.85 * 1000) / 1000 : 0
  const overheat = s.oil <= SMOKE_OIL
  // Pads: progressive brake fade below FADE_PADS (0.35).
  const fade = s.pads < FADE_PADS ? round(((FADE_PADS - s.pads) / FADE_PADS) * 1000) / 1000 : 0
  const brakes = round((1 - fade * 0.42) * 1000) / 1000
  // Tread: modest dry grip drop + severe wet-grip drop below BALD_TREAD (0.35) + blowout risk below BLOWOUT_TREAD.
  const bald = s.tread < BALD_TREAD ? (BALD_TREAD - s.tread) / BALD_TREAD : 0
  const dryGrip = 1 - bald * 0.16
  const wetDrop = bald * wetness * 0.36
  const grip = round(max(0.45, dryGrip - wetDrop) * 1000) / 1000
  const blowoutRisk = s.tread <= BLOWOUT_TREAD ? round(((BLOWOUT_TREAD - s.tread) / BLOWOUT_TREAD) * 1000) / 1000 : 0
  const warn = []
  if (overheat) warn.push('Smoking hood — service engine oil')
  if (fade > 0.2) warn.push('Brake fade — replace brake pads')
  if (bald > 0.2) warn.push(wetness > 0.2 ? 'Bald tyres — severe wet-grip drop' : 'Tyres bald — blowout risk')
  return { acc, top, brakes, grip, fade, smoke, overheat, wetGripDrop: round(wetDrop * 1000) / 1000, blowoutRisk, warn }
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
    serviceNeed: (car) => { const s = clean(cars[car]); return round(max(1 - s.oil, 1 - s.pads, 1 - s.tread) * 1000) / 1000 },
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
