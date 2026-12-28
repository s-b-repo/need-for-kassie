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
