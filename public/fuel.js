// What is in the tank, what it costs, and the people at the pump. Pure rules: forecourt.js puts them on the road.
//
//   const fuel = createFuel(storage, { played, hours, date, random })
//     played()   seconds played ever     hours()   hours since day 0 (worldclock.js total)     date()   the calendar
//   fuel.mode, fuel.set(mode)            'off', 'easy' (a tank lasts 45 minutes) or 'real' (28). Somebody who had already
//                                        played for VETERAN seconds when this came starts with 'off'
//   fuel.fresh                           true for such a player until fuel.told()
//   fuel.litres(car), fuel.share(car)    what is in the tank; 0 to 1 of a full one
//   fuel.burn(car, dt, { gas, speed, boost, metres, hold })   the drive. hold: 'free' uses nothing (a race, a story drive),
//                                        'floor' never lets it run dry (a job with a clock, a long chase)
//   fuel.drive(car, { hold })            { acc, top, boost } for the driving: 1, Infinity, true when nothing is wrong
//   fuel.fill(car, litres)               litres that went in
//   fuel.service(car)                    { left, late, off, cost }: seconds until it is due, late in seconds, the power that
//                                        costs, and the price      fuel.serviced(car)
//   fuel.pump(car), fuel.oil(car)        tyres at the right pressure; oil and water. fuel.good(car) → { tyres, oil } in metres
//   fuel.tip(id, rand)                   { good, regular, news }: news is true every TIP_NEWS-th good tip
//   fuel.regular(id)                     waved past the queue
//   fuel.stole(id)                       drove off without paying: the stars it brings; fuel.barred(id) → hours left
//   fuel.save()
//
//   priceOn(date)     what a litre costs that day, the same at every pump     nextPrice(date)   { days, price, up } the coming change
//   queueAt(date, hour, id)   cars before him: only on the evening before it goes up
//   station(x, z)     { id, brand, attendant, generator }: the same one every time
//   createSlip()      what he owes at this pump: add, total, lines, clear
import { classOf } from './upgrades.js'
import { vehicles } from './model.js'

export const FUEL_KEY = 'need-for-kassie:fuel:1'
export const MODES = ['easy', 'real', 'off']
export const VETERAN = 7200
export const MINUTES = { easy: 45, real: 28 } // of ordinary driving on a full tank
export const LOW = 0.25, RESERVE = 0.12 // of a tank: the mark on the gauge, and the light
export const FLOOR = 0.03 // what a job with a clock always leaves in the tank
export const LIMP = { top: 40 / 3.6, acc: 0.45 }
export const CAN = { litres: 10, price: 250 }
export const SERVICE = { every: 3600, step: 900, per: 0.03, most: 0.12, base: 1500 }
export const GOOD_FOR = 30000 // metres that the right tyre pressure and fresh oil last
export const SAVED = 0.92 // of the fuel, on tyres at the right pressure
export const DEAR = 0.1 // more, where the pumps run on a generator
export const TIP_GOOD = 10, TIP_REGULAR = 3, TIP_NEWS = 4
export const BAR = 24 // hours a station does not serve him after he drove off
export const KWH = { price: 7.2, tank: 95 }
// Litres in a full tank, by vehicle (model.js): the taxi, the hatch and so on. The Igoli Hyper has no tank: it charges.
const TANKS = [70, 45, 55, 80, 50, 75, 45, 55, 80, 50, 45, 70, 75, 50, 85, 50, 90, 60, 90, 76, KWH.tank, 48]
const ELECTRIC = 20

const { floor, min, max, round, imul } = Math
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const num = (v, lo, hi, or) => (typeof v === 'number' && Number.isFinite(v) ? min(hi, max(lo, v)) : or)
const hash = (...v) => { let h = 2166136261; for (const x of v) h = imul(h ^ (x | 0), 16777619); h ^= h >>> 13; h = imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0 }

export const tankOf = (car) => TANKS[car] ?? 60
export const electric = (car) => car === ELECTRIC
export const unitOf = (car) => (electric(car) ? 'kWh' : 'litres')

// ---- the price ------------------------------------------------------------------------------------------------------
// It moves on the first Wednesday of the month, for the whole province at once, by 2 to 6 per cent. A walk from a fixed
// month, so that everybody has the same price on the same day.
const START = { month: 2025 * 12, price: 21.6 }, LEAST = 17.5, MOST = 27.5
const walk = [START.price]
const monthOf = (d) => d.getFullYear() * 12 + d.getMonth()
export const firstWednesday = (year, month) => 1 + ((3 - new Date(year, month, 1).getDay() + 7) % 7)
function priceIn(month) {
  const n = min(2400, month - START.month)
  if (n <= 0) return START.price
  while (walk.length <= n) {
    const h = hash(START.month + walk.length, 71), was = walk.at(-1), by = 0.02 + ((h >>> 8) % 1000) / 1000 * 0.04
    let next = was * (1 + (h % 100 < 58 ? by : -by))
    if (next > MOST) next = was * (1 - by)
    if (next < LEAST) next = was * (1 + by)
    walk.push(round(next * 100) / 100)
  }
  return walk[n]
}
const inForce = (d) => monthOf(d) - (d.getDate() < firstWednesday(d.getFullYear(), d.getMonth()) ? 1 : 0)
export const priceOn = (d) => priceIn(inForce(d))
export function nextPrice(d) {
  const m = inForce(d) + 1, year = floor(m / 12), month = m % 12, day = new Date(year, month, firstWednesday(year, month), 12), here = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
  const price = priceIn(m)
  return { days: round((day - here) / 864e5), price, up: price > priceOn(d) }
}
export const QUEUE = { from: 15, to: 23, minutes: 4 } // hours of the evening, and minutes of the clock each car takes
export function queueAt(d, hour, id = '') {
  const n = nextPrice(d)
  if (n.days !== 1 || !n.up || hour < QUEUE.from || hour >= QUEUE.to) return 0
  let h = 7
  for (const ch of String(id)) h = hash(h, ch.charCodeAt(0))
  return 4 + (h % 5)
}

// ---- the stations -----------------------------------------------------------------------------------------------------
// Three invented names, in the three colours barriers.js paints them in.
export const BRANDS = ['Shesha', 'Hamba', 'Goldwave']
const PEOPLE = ['Bra Solly', 'Sis Nomsa', 'Bra Themba', 'Sis Precious', 'Oupa Jacob', 'Lerato', 'Bra Vusi', 'Sis Dineo', 'Tshepo', 'Sis Gugu', 'Bra Moses', 'Naledi']
export function station(x, z) {
  const a = round(x), b = round(z), h = hash(a, b, 5)
  // The scheme is worked out as barriers.js does it, so that the name goes with the colours of the roof.
  let s = 2166136261
  for (const v of [a, b]) s = imul(s ^ v, 16777619)
  s ^= s >>> 13
  s = imul(s, 0x5bd1e995)
  return { id: a + ',' + b, brand: BRANDS[((s ^ (s >>> 15)) >>> 0) % 3], attendant: PEOPLE[h % PEOPLE.length], generator: (h >>> 9) % 10 < 4 }
}

// ---- the slip -----------------------------------------------------------------------------------------------------------
export function createSlip() {
  const lines = []
  return {
    add(label, rand) { lines.push({ label, rand: round(rand) }) },
    clear() { lines.length = 0 },
    get lines() { return lines.slice() },
    get total() { return lines.reduce((n, l) => n + l.rand, 0) },
  }
}

// ---- the tank ----------------------------------------------------------------------------------------------------------
// How hard the engine works, 1 being ordinary driving at about sixty with half the pedal; twice that at the most.
export function load({ gas = 0, speed = 0, boost = false } = {}) {
  if (speed < 0.5 && !(gas > 0)) return 0.06
  return min(2, 0.2 + 0.7 * min(1, max(0, gas)) + 0.022 * max(0, speed) + (boost ? 0.7 : 0))
}

export function createFuel(storage, { played = () => 0, hours = () => 0 } = {}) {
  let s = null
  try { s = JSON.parse(storage?.getItem(FUEL_KEY) ?? 'null') } catch {}
  const first = !s || typeof s !== 'object' || Array.isArray(s)
  s = plain(s)
  const veteran = first && played() > VETERAN
  let mode = MODES.includes(s.mode) ? s.mode : veteran ? 'off' : 'easy', fresh = first ? veteran : s.fresh === true, dirty = first
  // tank: what is left of it, 0 to 1. run: seconds driven since the last service. tyres, oil: metres they are still good for.
  const map = (o, lo, hi, ok = (k) => vehicles[k]) => { const r = {}; for (const [k, v] of Object.entries(plain(o))) if (ok(k) && num(v, lo, hi, null) !== null) r[k] = num(v, lo, hi, 0); return r }
  const place = (k) => /^-?\d{1,6},-?\d{1,6}$/.test(k)
  const tank = map(s.tank, 0, 1), run = map(s.run, 0, 1e7), tyres = map(s.tyres, 0, GOOD_FOR), oil = map(s.oil, 0, GOOD_FOR)
  const tips = map(s.tips, 0, 9999, place), bars = map(s.bars, 0, 1e7, place)
  // A clock that was put back must not bar him for a week.
  for (const k in bars) if (bars[k] > hours() + BAR || bars[k] <= hours()) delete bars[k]
  const share = (car) => tank[car] ?? 1
  function save() {
    if (!dirty) return
    dirty = false
    const short = (o, by) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, round(v * by) / by]))
    try { storage?.setItem(FUEL_KEY, JSON.stringify({ v: 1, mode, fresh, tank: short(tank, 1e4), run: short(run, 1), tyres: short(tyres, 1), oil: short(oil, 1), tips, bars })) } catch { dirty = true }
  }
  const change = () => { dirty = true; save() }
  const fuel = {
    get mode() { return mode },
    set(m) { if (MODES.includes(m)) { mode = m; change() } },
    get fresh() { return fresh },
    told() { fresh = false; change() },
    share,
    litres: (car) => share(car) * tankOf(car),
    room: (car) => (1 - share(car)) * tankOf(car),
    // Kilometres left, at the pace of ordinary driving.
    range: (car) => (mode === 'off' ? Infinity : share(car) * MINUTES[mode] * 60 * 0.0155),
    burn(car, dt, { gas = 0, speed = 0, boost = false, metres = 0, hold = '' } = {}) {
      if (mode === 'off' || hold === 'free' || !(dt > 0)) return
      const saved = tyres[car] > 0 ? SAVED : 1, was = share(car)
      const now = was - (dt / (MINUTES[mode] * 60)) * load({ gas, speed, boost }) * saved
      tank[car] = max(hold === 'floor' ? min(was, FLOOR) : 0, now)
      if (speed > 1) run[car] = min(1e7, (run[car] ?? 0) + dt * (oil[car] > 0 ? 0.5 : 1))
      if (metres > 0) for (const o of [tyres, oil]) if (o[car] > 0) o[car] = max(0, o[car] - metres)
      dirty = true
    },
    drive(car, { hold = '' } = {}) {
      if (mode === 'off' || hold === 'free') return { acc: 1, top: Infinity, boost: true }
      const { off } = fuel.service(car), dry = share(car) <= 0 && hold !== 'floor'
      return { acc: (1 - off) * (dry ? LIMP.acc : 1), top: dry ? LIMP.top : Infinity, boost: !dry }
    },
    fill(car, litres) {
      const n = min(max(0, litres), fuel.room(car))
      tank[car] = min(1, share(car) + n / tankOf(car))
      if (tank[car] > 0.9995) tank[car] = 1
      change()
      return n
    },
    service(car) {
      const t = run[car] ?? 0, late = max(0, t - SERVICE.every)
      return { left: max(0, SERVICE.every - t), late, off: mode === 'off' ? 0 : min(SERVICE.most, floor(late / SERVICE.step) * SERVICE.per), cost: round((SERVICE.base * classOf(car)) / 50) * 50 }
    },
    serviced(car) { run[car] = 0; oil[car] = GOOD_FOR; change() },
    pump(car) { tyres[car] = GOOD_FOR; change() },
    oil(car) { oil[car] = GOOD_FOR; change() },
    good: (car) => ({ tyres: tyres[car] ?? 0, oil: oil[car] ?? 0 }),
    tip(id, rand) {
      if (!(rand >= TIP_GOOD) || !place(id)) return { good: false, regular: fuel.regular(id), news: false }
      const was = tips[id] ?? 0
      tips[id] = min(9999, was + 1)
      change()
      return { good: true, regular: tips[id] >= TIP_REGULAR, now: tips[id] === TIP_REGULAR, news: tips[id] % TIP_NEWS === 0 }
    },
    tips: (id) => tips[id] ?? 0,
    regular: (id) => (tips[id] ?? 0) >= TIP_REGULAR,
    // Every one he still owes for makes the next one dearer: the stations phone each other.
    stole(id) {
      if (!place(id)) return 0
      bars[id] = hours() + BAR
      delete tips[id]
      const now = Object.values(bars).filter((t) => t > hours()).length
      change()
      return min(3, now)
    },
    barred: (id) => max(0, (bars[id] ?? 0) - hours()),
    save,
  }
  return fuel
}

// What so much money buys, at that price; and what so much fuel costs.
export const litresFor = (rand, price) => max(0, rand / price)
export const costOf = (litres, price) => Math.ceil(litres * price - 1e-6)