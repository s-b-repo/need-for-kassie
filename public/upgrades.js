// Paying for car parts. Every option a car did not leave the factory with costs money the first time
// it is fitted to that car; after that the car owns it, and switching between owned options is free.
// Ownership is per car: the High rev engine bought for the Kairo R7 is not in the Spaza GT.
//
//   const shop = createUpgrades(localStorage)        saved under STORAGE_KEY ('need-for-kassie:upgrades:1')
//   shop.adopt(build)                                  marks every part fitted to a build as owned (free). Call it
//                                                      once for each saved build when the garage loads, so a save
//                                                      made while parts were free keeps everything it has fitted,
//                                                      and for a car the player is given or buys.
//   shop.price(car, part, level)                       what fitting it costs now: 0 when owned or free
//   shop.cost(car, part, level)                        the list price, owned or not
//   shop.owns(car, part, level)
//   shop.buy(car, part, level, wallet)                 { ok, paid } or { ok: false, reason: 'owned' | 'cash' | 'part' }
//                                                      wallet is career.js wallet (spend(amount, label) -> bool)
//   shop.label(car, part, level)                       'Kairo R7 · Engine: High rev', for the wallet log
//
// Crew ranks (crime.js) still decide which parts a car may have at all; a part a rank opens is then bought
// here like any other. The garage asks crime.js first and this second.
//
// Prices: a base price per option (PRICES), times the car's class: 1 + sqrt(car price / 40 000), so a
// part for the Highveld RS costs about five times the same part for the Vaya 16. Looks are cheap,
// performance and protection dear. An option priced 0 (the standard part, no graphics, no armour) is free.
// Two captains of the Street Ladder change them for whoever has beaten them (ladder.js perks): crew price on
// every part, and pearl and chrome paint for nothing. So does a car he knows well (mastery.js): both together never
// take more than a fifth off.
import { parts, factory, vehicles } from './model.js'
import { prices as carPrices } from './career.js'
import { perks, PERK_PARTS } from './ladder.js'
import { partsCut, PARTS_MOST } from './mastery.js'

const { max } = Math

export const STORAGE_KEY = 'need-for-kassie:upgrades:1'
// A number: every option of the part costs that. A list: the price of each option, in the part's order.
export const PRICES = {
  paint: 350,
  glow: 400,
  graphics: [0, 600, 600, 600, 900, 1100, 1400, 850, 1200, 1500],
  rims: [900, 900, 900, 950, 1300, 1400, 450, 1700],
  finish: 500,
  wing: [0, 900, 2400, 1200, 3100],
  engine: [0, 2800, 4200],
  tyres: [0, 1600, 1400],
  boost: [0, 2200, 1900],
  coat: [0, 700, 900, 1600, 4500, 1100, 2200, 1800, 0, 0],
  tint: [0, 350, 600, 900, 750, 750, 800, 800, 950, 1400],
  stance: [0, 1200, 1500],
  front: [0, 900, 1300, 2200],
  roof: [0, 700, 1400, 900],
  kit: [0, 1600, 3600, 2600],
  exhaust: [0, 900, 1900, 2300, 2100],
  calipers: [0, 300, 300, 300, 350, 350, 400, 350],
  glowZone: [0, 350, 350, 550, 350, 750],
  headlight: [0, 450, 600, 500, 700, 750],
  armour: [0, 7000, 18000],
  glass: [0, 2500, 12000],
  casing: [0, 2200, 5500],
  stage: [0, 6000, 14000, 30000],
  turbo: [0, 5000, 12000],
  gears: [0, 3200, 3200],
  brakes: [0, 2400, 5200],
  springs: [0, 1800, 2200],
  weight: [0, 3500],
  diff: [0, 3800, 6500],
}
// Parts where the next one is built on the one before: what was paid for the best one below comes off the price.
const BUILT_ON = ['stage']
const FREE_COATS = [3, 4] // pearl and chrome
export const PARTS = Object.keys(parts).filter((k) => k !== 'vehicle')

// The price class of a car: 1 for the cheapest, about 5 for the Highveld RS. A car with no price (a new one
// before career.js lists it) is priced as a mid-range car.
// The reward cars (model.js 13 to 16) are never sold; their parts are priced as if they were, by what
// they would be worth.
export const WORTH = { 13: 95000, 14: 600000, 15: 900000, 16: 320000, 17: 95000, 18: 480000, 19: 165000, 20: 1650000, 21: 175000 }
export const classOf = (car) => 1 + Math.sqrt(Math.max(0, carPrices[car] ?? WORTH[car] ?? 40000) / 40000)
const round50 = (n) => Math.round(n / 50) * 50
const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const validCar = (car) => Number.isInteger(car) && car >= 0 && car < vehicles.length
const validPart = (part, level) => PARTS.includes(part) && Number.isInteger(level) && level >= 0 && level < parts[part].length

export function createUpgrades(storage = memory()) {
  // owned[car][part] = the levels bought or adopted, beyond the free ones.
  const owned = {}
  try {
    const s = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null')
    if (s && typeof s.owned === 'object')
      for (const [car, list] of Object.entries(s.owned)) {
        const c = +car
        if (!validCar(c) || !list || typeof list !== 'object') continue
        for (const [part, levels] of Object.entries(list))
          if (PARTS.includes(part) && Array.isArray(levels))
            for (const l of levels) if (validPart(part, l)) ((owned[c] ??= {})[part] ??= []).includes(l) || owned[c][part].push(l)
      }
  } catch {}
  const save = () => {
    try { storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, owned })) } catch {}
  }
  const list = (part, level) => {
    if (!Object.prototype.hasOwnProperty.call(PRICES, part)) return Infinity
    const p = PRICES[part]
    if (Array.isArray(p)) {
      if (!Number.isInteger(level) || level < 0 || level >= p.length) return Infinity
      const v = p[level]
      return Number.isFinite(v) && v >= 0 ? v : Infinity
    }
    return Number.isFinite(p) && p >= 0 ? p : Infinity
  }
  // Free: the option the car left the factory with, and any option priced 0.
  const free = (car, part, level) => {
    const base = list(part, level)
    return Number.isFinite(base) && (base === 0 || (factory[car]?.[part] ?? 0) === level)
  }
  const crewPrice = (car, part, level) => {
    const p = perks(storage)
    return p.has('paint') && part === 'coat' && FREE_COATS.includes(level) ? 0 : max(1 - PARTS_MOST, (p.has('parts') ? PERK_PARTS : 1) * (1 - partsCut(storage, car)))
  }
  const shop = {
    cost(car, part, level) {
      if (!validCar(car) || !validPart(part, level)) return Infinity
      const base = list(part, level)
      if (!Number.isFinite(base)) return Infinity
      return free(car, part, level) ? 0 : round50(base * classOf(car) * crewPrice(car, part, level))
    },
    owns(car, part, level) {
      if (!validCar(car) || !validPart(part, level)) return false
      return free(car, part, level) || !!owned[car]?.[part]?.includes(level)
    },
    price(car, part, level) {
      if (shop.owns(car, part, level)) return 0
      let below = 0
      if (BUILT_ON.includes(part)) for (let l = level - 1; l > 0; l--) if (shop.owns(car, part, l)) { below = shop.cost(car, part, l); break }
      return Math.max(0, shop.cost(car, part, level) - below)
    },
    buy(car, part, level, wallet) {
      if (!validCar(car) || !validPart(part, level)) return { ok: false, reason: 'part' }
      if (shop.owns(car, part, level)) return { ok: false, reason: 'owned' }
      const paid = shop.price(car, part, level)
      if (!Number.isFinite(paid)) return { ok: false, reason: 'part' }
      if (!wallet?.spend?.(paid, shop.label(car, part, level))) return { ok: false, reason: 'cash' }
      ;((owned[car] ??= {})[part] ??= []).push(level)
      save()
      return { ok: true, paid }
    },
    adopt(build) {
      const car = build?.vehicle
      if (!validCar(car)) return 0
      let n = 0
      for (const part of PARTS) {
        const level = build[part]
        if (validPart(part, level) && !shop.owns(car, part, level)) { ((owned[car] ??= {})[part] ??= []).push(level); n++ }
      }
      if (n) save()
      return n
    },
    label(car, part, level) {
      const name = part[0].toUpperCase() + part.slice(1)
      return `${vehicles[car]?.name ?? 'Car'} · ${name}: ${parts[part]?.[level] ?? level}`
    },
    // For a garage row: every option of a part on a car, with what it costs now.
    options(car, part) {
      return (parts[part] ?? []).map((name, level) => ({ level, name, owned: shop.owns(car, part, level), price: shop.price(car, part, level) }))
    },
    save,
  }
  return shop
}
