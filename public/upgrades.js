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

// Specialist workshops (6 legit hubs): -15% on specialty parts + exclusive Stage-3+ perk + 3-tier loyalty.
export const SPECIALTY_CUT = 0.15
export const LOYALTY_TIERS = [
  { tier: 0, visits: 0, cut: 0, label: 'Walk-in' },
  { tier: 1, visits: 2, cut: 0.05, label: 'Regular' },
  { tier: 2, visits: 5, cut: 0.10, label: 'Trusted' },
  { tier: 3, visits: 10, cut: 0.15, label: 'Family' },
]
export const WORKSHOP_CAP = 0.45 // combined crew + mastery + workshop specialty + loyalty cap so parts never become free
export const WORKSHOP_SPECIALTIES = {
  maseko: {
    id: 'maseko', mechanic: 'Bra Thabo', label: 'Engine & All-Round Builds',
    parts: ['stage', 'engine', 'weight'],
    perk: { id: 'maseko-blueprint', name: 'Blueprinted Block', desc: '+3% top speed and 25% slower oil fatigue' },
  },
  crown: {
    id: 'crown', mechanic: 'Oom Piet', label: 'Armour & Heavy Suspension',
    parts: ['armour', 'glass', 'casing', 'springs'],
    perk: { id: 'crown-gusset', name: 'Gusseted Chassis', desc: '+8% armour resistance, verge compliance and 20% slower pad wear' },
  },
  meadowlands: {
    id: 'meadowlands', mechanic: 'Bra Sipho', label: 'Spinner Diffs & Drift Setup',
    parts: ['diff', 'tyres', 'exhaust'],
    perk: { id: 'zone6-angle', name: 'Kasi Angle Kit', desc: '+8% corner-exit bite and 30% slower rear tread burn' },
  },
  fairland: {
    id: 'fairland', mechanic: 'Desmond', label: 'Drivetrain & Close-Ratio Boxes',
    parts: ['gears', 'diff', 'stage'],
    perk: { id: 'fairland-dogbox', name: 'Dog-Box Cut', desc: '+4% acceleration pull through shifts' },
  },
  marlboro: {
    id: 'marlboro', mechanic: 'Riaan', label: 'Aero & Track Brakes',
    parts: ['wing', 'brakes', 'kit', 'front'],
    perk: { id: 'marlboro-carbon', name: 'Carbon-Ceramic Bite', desc: '+6% braking force and 35% slower brake pad wear' },
  },
  mamelodi: {
    id: 'mamelodi', mechanic: 'Kabelo', label: 'Turbo & Forced Induction',
    parts: ['turbo', 'boost', 'engine'],
    perk: { id: 'mamelodi-antilag', name: 'Anti-Lag Map', desc: '30% faster turbo spool and +5% boost pressure' },
  },
}
export const PERK_BASE_COST = 4500
// Shaya Shaya Black-Ops constants.
export const SALVAGE_SHARE = 0.45 // 45% cost for salvaged used parts
export const SALVAGE_WEAR_MULT = 2 // 2x mechanical wear rate when salvaged parts are fitted
export const OVERBOOST = { power: 0.08, wearMult: 1.75, heatMult: 1.6, baseCost: 2200 }
export const SHAYA_SCRUB = { price: 1800, heatCut: 1 }

export function loyaltyFor(visits) {
  const n = Math.max(0, Math.floor(Number(visits) || 0))
  let cur = LOYALTY_TIERS[0]
  for (const t of LOYALTY_TIERS) if (n >= t.visits) cur = t
  const next = LOYALTY_TIERS[cur.tier + 1] ?? null
  return { visits: n, tier: cur.tier, cut: cur.cut, label: cur.label, nextAt: next ? next.visits : null }
}
export const specialtyOf = (shopId) => WORKSHOP_SPECIALTIES[shopId] ?? null
export const perkById = (perkId) => Object.values(WORKSHOP_SPECIALTIES).find((w) => w.perk.id === perkId)?.perk ?? null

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
  // visits[shopId] = loyalty visits; salvaged[car][part] = levels bought as salvaged (2x wear);
  // overboost[car] = Shaya Shaya overboost flash active; perks[car] = exclusive Stage-3+ perk id.
  const owned = {}
  const visits = {}
  const salvaged = {}
  const overboost = {}
  const carPerks = {}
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
    if (s && typeof s.visits === 'object' && s.visits)
      for (const [id, n] of Object.entries(s.visits))
        if (typeof id === 'string' && id.length <= 24 && Number.isFinite(+n) && +n > 0) visits[id] = Math.min(9999, Math.floor(+n))
    if (s && typeof s.salvaged === 'object' && s.salvaged)
      for (const [car, list] of Object.entries(s.salvaged)) {
        const c = +car
        if (!validCar(c) || !list || typeof list !== 'object') continue
        for (const [part, levels] of Object.entries(list))
          if (PARTS.includes(part) && Array.isArray(levels))
            for (const l of levels) if (validPart(part, l)) ((salvaged[c] ??= {})[part] ??= []).includes(l) || salvaged[c][part].push(l)
      }
    if (s && typeof s.overboost === 'object' && s.overboost)
      for (const [car, on] of Object.entries(s.overboost))
        if (validCar(+car) && on === true) overboost[+car] = true
    if (s && typeof s.perks === 'object' && s.perks)
      for (const [car, pid] of Object.entries(s.perks))
        if (validCar(+car) && typeof pid === 'string' && perkById(pid)) carPerks[+car] = pid
  } catch {}
  const save = () => {
    try {
      const payload = { version: 1, owned }
      if (Object.keys(visits).length) payload.visits = visits
      if (Object.keys(salvaged).length) payload.salvaged = salvaged
      if (Object.keys(overboost).length) payload.overboost = overboost
      if (Object.keys(carPerks).length) payload.perks = carPerks
      storage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {}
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
  const workshopFactor = (car, part, level, opts) => {
    const baseMult = crewPrice(car, part, level)
    if (!opts || typeof opts !== 'object') return baseMult
    if (opts.salvaged) return SALVAGE_SHARE
    const specShop = specialtyOf(opts.shopId)
    const specCut = specShop && specShop.parts.includes(part) ? SPECIALTY_CUT : 0
    const loyCut = opts.shopId ? loyaltyFor(visits[opts.shopId] ?? 0).cut : 0
    if (!specCut && !loyCut) return baseMult
    return max(1 - WORKSHOP_CAP, baseMult * (1 - specCut) * (1 - loyCut))
  }
  const shop = {
    cost(car, part, level, opts = null) {
      if (!validCar(car) || !validPart(part, level)) return Infinity
      const base = list(part, level)
      if (!Number.isFinite(base)) return Infinity
      return free(car, part, level) ? 0 : round50(base * classOf(car) * workshopFactor(car, part, level, opts))
    },
    owns(car, part, level) {
      if (!validCar(car) || !validPart(part, level)) return false
      return free(car, part, level) || !!owned[car]?.[part]?.includes(level)
    },
    price(car, part, level, opts = null) {
      if (shop.owns(car, part, level)) return 0
      let below = 0
      if (BUILT_ON.includes(part)) for (let l = level - 1; l > 0; l--) if (shop.owns(car, part, l)) { below = shop.cost(car, part, l, opts); break }
      return Math.max(0, shop.cost(car, part, level, opts) - below)
    },
    buy(car, part, level, wallet, opts = null) {
      if (!validCar(car) || !validPart(part, level)) return { ok: false, reason: 'part' }
      if (shop.owns(car, part, level)) return { ok: false, reason: 'owned' }
      const paid = shop.price(car, part, level, opts)
      if (!Number.isFinite(paid)) return { ok: false, reason: 'part' }
      const tag = opts?.salvaged ? `${shop.label(car, part, level)} (Salvaged)` : shop.label(car, part, level)
      if (!wallet?.spend?.(paid, tag)) return { ok: false, reason: 'cash' }
      ;((owned[car] ??= {})[part] ??= []).push(level)
      if (opts?.salvaged) {
        ;((salvaged[car] ??= {})[part] ??= []).includes(level) || salvaged[car][part].push(level)
      } else if (salvaged[car]?.[part]) {
        salvaged[car][part] = salvaged[car][part].filter((l) => l !== level)
        if (!salvaged[car][part].length) delete salvaged[car][part]
        if (!Object.keys(salvaged[car]).length) delete salvaged[car]
      }
      save()
      return opts?.salvaged ? { ok: true, paid, salvaged: true } : { ok: true, paid }
    },
    // Replace a previously salvaged part with a genuine part (clears the 2x wear flag).
    replaceSalvaged(car, part, level, wallet, opts = null) {
      if (!validCar(car) || !validPart(part, level)) return { ok: false, reason: 'part' }
      if (!shop.isSalvaged(car, part, level)) return { ok: false, reason: 'not-salvaged' }
      const fullCost = shop.cost(car, part, level, opts ? { shopId: opts.shopId } : null)
      const diff = Math.max(50, round50(fullCost * (1 - SALVAGE_SHARE)))
      if (!wallet?.spend?.(diff, `${shop.label(car, part, level)} (Genuine refit)`)) return { ok: false, reason: 'cash' }
      salvaged[car][part] = salvaged[car][part].filter((l) => l !== level)
      if (!salvaged[car][part].length) delete salvaged[car][part]
      if (!Object.keys(salvaged[car]).length) delete salvaged[car]
      save()
      return { ok: true, paid: diff }
    },
    isSalvaged: (car, part, level) => !!salvaged[car]?.[part]?.includes(level),
    salvagedParts(car, build = null) {
      const s = salvaged[car]
      if (!s) return []
      const out = []
      for (const [part, levels] of Object.entries(s)) {
        for (const level of levels) if (!build || (build[part] ?? 0) === level) out.push({ part, level })
      }
      return out
    },
    wearRate(car, build = null) {
      return shop.salvagedParts(car, build).length > 0 ? SALVAGE_WEAR_MULT : 1
    },
    // Loyalty tracking per workshop id.
    visit(shopId) {
      if (typeof shopId !== 'string' || !shopId || shopId.length > 24) return loyaltyFor(0)
      const before = loyaltyFor(visits[shopId] ?? 0)
      visits[shopId] = Math.min(9999, (visits[shopId] ?? 0) + 1)
      save()
      const after = loyaltyFor(visits[shopId])
      return { ...after, promoted: after.tier > before.tier }
    },
    loyalty: (shopId) => loyaltyFor(visits[shopId] ?? 0),
    specialty: (shopId) => specialtyOf(shopId),
    // Exclusive Stage-3+ specialist workshop perk per car.
    perkOf: (car) => (carPerks[car] ? perkById(carPerks[car]) : null),
    perkCost(car, shopId) {
      if (!validCar(car) || !specialtyOf(shopId)) return Infinity
      const loy = loyaltyFor(visits[shopId] ?? 0)
      if (loy.tier >= 3) return 0
      return round50(PERK_BASE_COST * classOf(car) * (1 - loy.cut))
    },
    fitPerk(car, shopId, build, wallet) {
      if (!validCar(car)) return { ok: false, reason: 'car' }
      const sp = specialtyOf(shopId)
      if (!sp) return { ok: false, reason: 'shop' }
      if ((build?.stage ?? 0) < 3) return { ok: false, reason: 'stage' }
      if (carPerks[car] === sp.perk.id) return { ok: false, reason: 'fitted', perk: sp.perk }
      const paid = shop.perkCost(car, shopId)
      if (paid > 0 && !wallet?.spend?.(paid, `${vehicles[car]?.name ?? 'Car'} · ${sp.perk.name}`)) return { ok: false, reason: 'cash' }
      carPerks[car] = sp.perk.id
      save()
      return { ok: true, paid, perk: sp.perk }
    },
    // Shaya Shaya Overboost Flash (+8% power, 1.75x oil wear / 1.6x heat).
    hasOverboost: (car) => !!overboost[car],
    overboostCost: (car, shopId = null) => {
      if (!validCar(car)) return Infinity
      const loyCut = shopId ? loyaltyFor(visits[shopId] ?? 0).cut : 0
      return round50(OVERBOOST.baseCost * classOf(car) * (1 - loyCut))
    },
    flashOverboost(car, wallet, shopId = null) {
      if (!validCar(car)) return { ok: false, reason: 'car' }
      if (overboost[car]) return { ok: false, reason: 'active' }
      const paid = shop.overboostCost(car, shopId)
      if (!wallet?.spend?.(paid, `${vehicles[car]?.name ?? 'Car'} · Overboost Flash`)) return { ok: false, reason: 'cash' }
      overboost[car] = true
      save()
      return { ok: true, paid }
    },
    clearOverboost(car) {
      if (!overboost[car]) return false
      delete overboost[car]
      save()
      return true
    },
    // Shaya Shaya Quick Respray + Plate Scrub price.
    scrubPrice(shopId = null) {
      const loyCut = shopId ? loyaltyFor(visits[shopId] ?? 0).cut : 0
      return round50(SHAYA_SCRUB.price * (1 - loyCut))
    },
    // Total retail value of non-factory owned parts on a car (for Trade-In calculation).
    partsValueOf(car) {
      if (!validCar(car) || !owned[car]) return 0
      let sum = 0
      for (const [part, levels] of Object.entries(owned[car])) {
        const best = Math.max(...levels.map((l) => (free(car, part, l) ? 0 : shop.cost(car, part, l))), 0)
        sum += best
      }
      return sum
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
    options(car, part, opts = null) {
      return (parts[part] ?? []).map((name, level) => ({ level, name, owned: shop.owns(car, part, level), salvaged: shop.isSalvaged(car, part, level), price: shop.price(car, part, level, opts) }))
    },
    save,
  }
  return shop
}
