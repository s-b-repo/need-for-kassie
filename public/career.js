import { activeStorage } from './accounts.js'

// Sbu's money. One wallet pays for cars and collects every purse, so the story and the garage agree.
// Indexed like model.js vehicles. Only the drivable buyable cars are for sale: 5..8 are KSS units, 13..16 are reward prizes.
export const prices = [0, 4500, 120000, 38000, 650000, , , , , 3000, 85000, 220000, 1200000, , , , , 95000, 480000, 165000, 1650000, 175000]
// Solo sprint purses per course. A loss still pays a small appearance fee.
export const purses = [1500, 2500, 4000]
export const fees = [150, 250, 400]
export const heatBonus = 1.5
export const startCash = 40
export const money = (n) => 'R' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
export const purse = (track, won, heat = false) =>
  Math.round((won ? purses[track] : fees[track]) * (heat ? heatBonus : 1)) || 0

// Trade-In / Sell valuation and daily Used Forecourt Specials (pure, zero circular deps).
export const TRADE_IN = { baseShare: 0.6, partsShare: 0.4, maxWearPenalty: 0.35, minValue: 500 }
export const USED_LOT = { count: 2, minDiscount: 0.25, maxDiscount: 0.35 }
const USED_NOTES = [
  'One careful auntie in Roodepoort — mostly. Needs pads and a polish.',
  'Ex-rep car from Midrand. Highveld dust included free of charge.',
  'Repo special out of Edenvale. Straight enough, tyres are talking.',
  'Traded in on a Friday afternoon. Pulls strong, oil needs a fresh tin.',
  'Bank auction gem from Kempton Park. Couple of car-park kisses on the doors.',
  'Previous owner swore it only saw church and the mall. The shocks disagree.',
]
const clamp01 = (x) => Math.max(0, Math.min(1, Number.isFinite(+x) ? +x : 0))
const r50 = (n) => Math.round(n / 50) * 50
function hashSeed(a, b) {
  let h = Math.imul((a | 0) ^ 0x9e3779b1, 0x85ebca6b)
  h = Math.imul(h ^ (b | 0), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export function tradeInValue(car, { partsValue = 0, wear = 0, serviceWear = 0 } = {}) {
  if (!Number.isInteger(car) || car <= 0 || !(car in prices) || !(prices[car] > 0)) return 0
  const base = prices[car] * TRADE_IN.baseShare + Math.max(0, Number(partsValue) || 0) * TRADE_IN.partsShare
  const penalty = Math.min(TRADE_IN.maxWearPenalty, clamp01(wear) * 0.28 + clamp01(serviceWear) * 0.12)
  return Math.max(TRADE_IN.minValue, r50(base * (1 - penalty)))
}
// Two rotating daily Used Forecourt Specials with pre-existing carwear.js-compatible knocks at 25–35% off.
export function usedSpecials(daySeed = Math.floor(Date.now() / 86400000)) {
  const day = Number.isFinite(+daySeed) ? Math.floor(+daySeed) : 0
  const sellable = []
  for (let i = 1; i < prices.length; i++) if (prices[i] > 0) sellable.push(i)
  sellable.sort((a, b) => prices[a] - prices[b])
  if (sellable.length < 2) return []
  const mid = Math.max(1, Math.floor(sellable.length / 2))
  const lower = sellable.slice(0, mid), upper = sellable.slice(mid)
  const picks = [
    lower[Math.floor(hashSeed(day, 11) * lower.length)],
    upper[Math.floor(hashSeed(day, 29) * upper.length)],
  ]
  return picks.map((vehicle, idx) => {
    const retail = prices[vehicle]
    const discount = Math.round((USED_LOT.minDiscount + hashSeed(day, 41 + idx * 17) * (USED_LOT.maxDiscount - USED_LOT.minDiscount)) * 100) / 100
    const price = Math.max(500, r50(retail * (1 - discount)))
    const q = (salt, lo, hi) => Math.round((lo + hashSeed(day, salt + idx * 31) * (hi - lo)) * 100) / 100
    const wear = {
      damage: q(51, 0.16, 0.36),
      engine: q(53, 0.14, 0.34),
      tank: q(55, 0, 0.14),
      suspension: q(57, 0.18, 0.42),
      wheels: [q(59, 0.05, 0.28), q(61, 0.05, 0.28), q(63, 0.05, 0.25), q(65, 0.05, 0.25)],
      doors: { left: q(67, 0.08, 0.35), right: q(69, 0.06, 0.32) },
      windows: { left: false, right: false },
      patched: false,
      oil: q(71, 0.32, 0.64),
      pads: q(73, 0.34, 0.66),
      tread: q(75, 0.28, 0.58),
    }
    return {
      id: `used-${day}-${vehicle}`,
      day,
      vehicle,
      retail,
      discount,
      discountPct: Math.round(discount * 100),
      price,
      savings: retail - price,
      wear,
      grime: q(79, 0.48, 0.82),
      note: USED_NOTES[Math.floor(hashSeed(day, 83 + idx * 19) * USED_NOTES.length)],
    }
  })
}
export function buyUsedSpecial(special, walletObj, wearStore = null) {
  if (!special || !walletObj) return { ok: false, reason: 'invalid' }
  const res = walletObj.buyUsed(special.vehicle, special.price, `Used special · Car ${special.vehicle}`)
  if (!res.ok) return res
  if (wearStore?.keep && special.wear) wearStore.keep(special.vehicle, special.wear)
  return { ok: true, vehicle: special.vehicle, paid: special.price, wear: special.wear }
}

const key = 'need-for-kassie:wallet:1'
const limit = 999999999
const whole = (n) => Number.isFinite(n) && n >= 0 && n <= limit
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}

export function createWallet(storage = memory()) {
  let cash = startCash,
    earned = 0,
    spent = 0,
    owned = [0],
    paid = [],
    log = [],
    stored = true
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    if (s && whole(s.cash) && whole(s.earned) && whole(s.spent)) {
      cash = Math.floor(s.cash)
      earned = Math.floor(s.earned)
      spent = Math.floor(s.spent)
      if (Array.isArray(s.owned))
        owned = [0, ...s.owned.filter((i) => Number.isInteger(i) && i > 0 && i in prices)]
      if (Array.isArray(s.paid)) paid = s.paid.filter((id) => typeof id === 'string').slice(0, 200)
      if (Array.isArray(s.log))
        log = s.log
          .filter((e) => e && typeof e.label === 'string' && Number.isFinite(e.amount))
          .slice(-40)
          .map((e) => ({ label: e.label.slice(0, 60), amount: e.amount }))
    }
  } catch {
    stored = false
  }
  owned = [...new Set(owned)]
  function note(label, amount) {
    log.push({ label: String(label).slice(0, 60), amount })
    if (log.length > 40) log.shift()
    try {
      storage.setItem(key, JSON.stringify({ cash, earned, spent, owned, paid, log }))
      stored = true
    } catch {
      stored = false
    }
    if (amount) try { wallet.onmove?.(amount, String(label)) } catch {}
    wallet.onchange?.()
  }
  const wallet = {
    onchange: null,
    // The open world keeps a book of it (money.js): (amount, label), above zero coming in, below going out.
    onmove: null,
    get cash() {
      return cash
    },
    // Lifetime winnings and spending.
    get earned() {
      return earned
    },
    get spent() {
      return spent
    },
    get stored() {
      return stored
    },
    get owned() {
      return owned.slice()
    },
    get log() {
      return log.slice()
    },
    price: (i) => prices[i] ?? Infinity,
    owns: (i) => owned.includes(i),
    paid: (id) => paid.includes(id),
    earn(amount, label = 'Winnings') {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || !(amount >= 1)) return cash
      amount = Math.floor(amount)
      amount = Math.min(amount, limit - cash)
      cash += amount
      earned = Math.min(limit, earned + amount)
      note(label, amount)
      return cash
    },
    spend(amount, label = 'Purchase') {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return false
      amount = Math.ceil(amount)
      if (amount > cash) return false
      cash -= amount
      spent = Math.min(limit, spent + amount)
      note(label, -amount)
      return true
    },
    // A penalty, such as a traffic fine. Takes what the wallet holds, never more, and returns the amount taken.
    fine(amount, label = 'Fine') {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || !(amount >= 1)) return 0
      amount = Math.min(Math.ceil(amount), cash)
      if (amount < 1) return 0
      cash -= amount
      spent = Math.min(limit, spent + amount)
      note(label, -amount)
      return amount
    },
    // A reward that can be collected once, such as a story prize.
    award(id, amount, label = id) {
      if (paid.includes(id)) return false
      paid.push(id)
      if (amount > 0) wallet.earn(amount, label)
      else note(label, 0)
      return true
    },
    buy(i) {
      if (!Number.isInteger(i) || !(i in prices) || owned.includes(i)) return false
      if (prices[i] > cash) return false
      owned.push(i)
      return wallet.spend(prices[i], 'Car ' + i)
    },
    buyUsed(i, usedPrice, label = 'Used Car ' + i) {
      if (!Number.isInteger(i) || i <= 0 || !(i in prices) || !(prices[i] > 0)) return { ok: false, reason: 'unsellable' }
      if (owned.includes(i)) return { ok: false, reason: 'owned' }
      const p = Math.ceil(Number(usedPrice))
      if (!Number.isFinite(p) || p <= 0) return { ok: false, reason: 'price' }
      if (p > cash) return { ok: false, reason: 'cash' }
      owned.push(i)
      wallet.spend(p, label)
      return { ok: true, paid: p, car: i }
    },
    sell(i, { partsValue = 0, wear = 0, serviceWear = 0, label = 'Sold Car ' + i } = {}) {
      if (i === 0) return { ok: false, reason: 'starter', value: 0 }
      if (!Number.isInteger(i) || !(i in prices) || !(prices[i] > 0)) return { ok: false, reason: 'unsellable', value: 0 }
      if (!owned.includes(i)) return { ok: false, reason: 'not-owned', value: 0 }
      const value = tradeInValue(i, { partsValue, wear, serviceWear })
      owned = owned.filter((c) => c !== i)
      wallet.earn(value, label)
      return { ok: true, value, car: i }
    },
    tradeIn(sellCar, buyCar, { partsValue = 0, wear = 0, serviceWear = 0, buyPrice = null, label = null } = {}) {
      if (sellCar === 0) return { ok: false, reason: 'starter' }
      if (!Number.isInteger(sellCar) || !owned.includes(sellCar) || !(prices[sellCar] > 0)) return { ok: false, reason: 'not-owned' }
      if (!Number.isInteger(buyCar) || buyCar <= 0 || !(buyCar in prices) || !(prices[buyCar] > 0)) return { ok: false, reason: 'unsellable' }
      if (owned.includes(buyCar)) return { ok: false, reason: 'owned' }
      const tradeValue = tradeInValue(sellCar, { partsValue, wear, serviceWear })
      const finalPrice = buyPrice !== null && Number.isFinite(+buyPrice) && +buyPrice > 0 ? Math.ceil(+buyPrice) : prices[buyCar]
      const net = finalPrice - tradeValue
      if (net > cash) return { ok: false, reason: 'cash', tradeValue, buyPrice: finalPrice, short: net - cash }
      owned = owned.filter((c) => c !== sellCar)
      owned.push(buyCar)
      const tag = label || `Trade-in Car ${sellCar} → Car ${buyCar}`
      if (net > 0) {
        cash -= net
        spent = Math.min(limit, spent + net)
        note(tag, -net)
      } else if (net < 0) {
        const credit = Math.min(-net, limit - cash)
        cash += credit
        earned = Math.min(limit, earned + credit)
        note(tag, credit)
      } else {
        note(tag, 0)
      }
      return { ok: true, traded: sellCar, bought: buyCar, tradeValue, buyPrice: finalPrice, netPaid: net }
    },
    // Hand over a car without payment. Used for saves made before cars had prices.
    grant(i) {
      if (!Number.isInteger(i) || !(i in prices) || owned.includes(i)) return false
      owned.push(i)
      note('Car ' + i, 0)
      return true
    },
  }
  return wallet
}

// The shared wallet is kept in the active local profile's storage (accounts.js). Switching
// profile reloads the page, so this singleton always starts bound to the right profile.
let local
try {
  local = activeStorage(globalThis.localStorage ?? undefined)
} catch {
  local = undefined
}
export const wallet = createWallet(local ?? memory())
