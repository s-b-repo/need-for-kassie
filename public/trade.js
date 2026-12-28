// Buying low and selling far: what the boot of a car is worth today, and to whom. Pure rules (tradeLife.js drives them,
// tests/trade.test.mjs holds the numbers).
//
//   const trade = createTrade(storage, { day, played, standing, perk })   day() a whole number that changes with the date;
//                 standing(network) -100..100; perk(id) what the networks' good word adds to a thing at a counter, cost() true when
//                 The Long Line sells at cost
//   trade.price(id, place)     what one fetches there now       place { id, network } a front, { id, shop } a shop
//   trade.ask(id, place)       what one costs there, or null    trade.wants(place), trade.stock(place)   ids
//   trade.trend(id)            'up' | 'down' | 'steady' against yesterday     trade.full(id)  they have enough of these
//   trade.sold(id, n), trade.bought(id, n)     after the money changed hands
//   trade.best(id, places)     { place, price } | null
//   trade.boot, trade.keep(list)   what he owns in the boot, kept for the next time he plays
//
// A front never sells what it pays full price for, and what it takes back of its own is a loss, so there is no money in
// standing still. A price never leaves 0.75 to 1.3 of what a thing is worth, whatever adds up.
import { ITEMS } from './inventory.js'

const { max, min, round, floor } = Math
export const KEY = 'need-for-kassie:trade:1'
export const WAVE = [0.75, 1.25], CAP = [0.75, 1.3], TRUST = 0.2
export const FULL = 0.06 // off the price for each one sold
export const EASE = 0.01 / 60 // and back a second of play
export const FLOOR = 0.4
export const COST = 2700 // a case of smokes for a friend of The Long Line
// What each network's front takes, and what it has too much of.
export const COUNTERS = {
  silk: { name: 'Fence counter', buys: ['phones', 'sweetbox', 'cats', 'smokes'], sells: {}, says: 'Everything has a price. Most things have two.' },
  copper: { name: 'Scale at the yard', buys: ['cable', 'cats'], sells: {}, says: 'On the scale. We don\'t ask where it grew.' },
  line: { name: 'Hatch at the depot', buys: ['parcel', 'smokes'], sells: { smokes: 3200 }, says: 'No stamps, no slips, no story.' },
  ghost: { name: 'Back of the workshop', buys: ['parcel'], sells: { phones: 5250, cats: 5700 }, says: 'Fell off a car. Several cars.' },
  ledger: { name: 'Side window', buys: ['brick', 'bale', 'crate', 'cash'], sells: { sweetbox: 4500 }, says: 'Count it here. Then count it again.' },
}
// What the shops on the street take over the counter, at so much of what a fence gives.
export const SHOPS = {
  spaza: { ids: ['smokes'], share: 0.9 },
  'market-night': { ids: ['phones', 'dagga', 'shrooms', 'plates', 'spikes', 'slimjim', 'jammer', 'spare', 'hoodie'], share: 0.85 },
}
export const worth = (id) => ITEMS[id]?.value ?? ITEMS[id]?.sell ?? 0
const clamp = (v, [a, b]) => min(b, max(a, v))
// One number from 0 to 1 out of a day and a name.
export function dice(day, name) {
  let h = 2166136261 ^ Math.imul(day | 0, 374761393)
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  h = Math.imul(h ^ (h >>> 13), 3266489917)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
export const wave = (day, id) => WAVE[0] + (WAVE[1] - WAVE[0]) * dice(day, id)
const near = (n) => (n < 500 ? round(n / 5) * 5 : round(n / 50) * 50)

export function createTrade(storage, { day = () => 0, played = () => 0, standing = () => 0, perk = () => 0, cost = () => false } = {}) {
  let s = {}
  try { s = JSON.parse(storage?.getItem(KEY) ?? '{}') ?? {} } catch {}
  const pile = (o) => new Map(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k, v]) => Object.hasOwn(ITEMS, k) && Array.isArray(v) && v.every((n) => Number.isFinite(n) && n >= 0)).map(([k, v]) => [k, [min(20, v[0]), v[1]]]))
  const sold = pile(s.sold), took = pile(s.took)
  const boot = {}
  for (const [k, n] of Object.entries(s.boot && typeof s.boot === 'object' ? s.boot : {})) if (Object.hasOwn(ITEMS, k) && ITEMS[k].kind === 'cargo' && n >= 1) boot[k] = min(ITEMS[k].stack, floor(n))
  const looks = Number.isInteger(s.look) && s.look >= 0 ? s.look : 0
  const api = {
    boot, look: looks,
    save() { try { storage?.setItem(KEY, JSON.stringify({ v: 1, sold: Object.fromEntries(sold), took: Object.fromEntries(took), boot: api.boot, look: api.look })) } catch {} },
    // How many of them the market still has from him: it forgets a sixth of one a minute.
    left(id, list = sold) { const e = list.get(id); return e ? max(0, e[0] - (max(0, played() - e[1]) * EASE) / FULL) : 0 },
    full: (id) => api.left(id) >= 6,
    share: (id) => max(FLOOR, 1 - FULL * api.left(id)),
    wants(place) { return place.shop ? SHOPS[place.shop]?.ids ?? [] : COUNTERS[place.network]?.buys ?? [] },
    stock(place) { return Object.keys((!place.shop && COUNTERS[place.network]?.sells) || {}) },
    price(id, place) {
      if (!api.wants(place).includes(id)) return 0
      const own = place.shop ? 1 : 1 + TRUST * clamp((standing(place.network) ?? 0) / 100, [-1, 1]), here = 0.94 + 0.12 * dice(day(), place.id + id)
      const n = worth(id) * clamp(wave(day(), id) * own * here * (1 + (place.shop ? 0 : perk(id))), CAP) * api.share(id) * (place.shop ? SHOPS[place.shop].share : 1)
      const mine = api.ask(id, place)
      return near(mine ? min(n, mine * 0.85) : n)
    },
    ask(id, place) {
      const base = place.shop ? null : COUNTERS[place.network]?.sells[id]
      if (!base) return null
      if (id === 'smokes' && cost()) return COST
      return near(base * (0.96 + 0.08 * dice(day(), 'ask' + id)) * (1 + 0.03 * api.left(id, took)))
    },
    trend(id) { const a = wave(day(), id), b = wave(day() - 1, id); return a - b > 0.04 ? 'up' : b - a > 0.04 ? 'down' : 'steady' },
    sold(id, n = 1) { sold.set(id, [min(20, api.left(id) + n), played()]); api.save() },
    bought(id, n = 1) { took.set(id, [min(20, api.left(id, took) + n), played()]); api.save() },
    best(id, places) {
      let best = null
      for (const place of places) { const price = api.price(id, place); if (price > (best?.price ?? 0)) best = { place, price } }
      return best
    },
    keep(list) {
      for (const k of Object.keys(api.boot)) delete api.boot[k]
      for (const { id, n } of list) if (n > 0) api.boot[id] = n
      api.save()
    },
  }
  return api
}

// ---- the stalls ------------------------------------------------------------------------------------------------------------
// What the people on the kerb sell (traders.js STANDS). does: what tradeLife.js makes of it.
export const STALLS = {
  wash: { name: 'Kasi car wash', says: 'Two buckets, one cloth, no complaints.', rows: [{ name: 'Wash the car', price: 60, taxi: 80, does: 'wash', text: 'A clean taxi: people get in with a better mood for twenty minutes' }] },
  chicken: { name: 'Chicken dust', says: 'It is called dust because of the road. The chicken is clean.', rows: [{ name: 'Half a chicken and pap', price: 40, does: 'eat', of: 0.35, text: 'Back down to earth, mostly' }, { name: 'Kota for the road', item: 'kota' }] },
  magwinya: { name: 'Hot magwinya', says: 'Two rand each. Nobody has ever bought one.', rows: [{ name: 'Four with atchar, now', price: 8, does: 'boost', of: 0.05, text: 'A twentieth of the boost tank. The atchar does that' }, { name: 'Vetkoek and mince for later', item: 'vetkoek' }] },
  mielies: { name: 'Mielies on the coals', says: 'Mind your teeth. Mind your fingers. Ten rand.', rows: [{ name: 'A mielie', price: 10, does: 'boost', of: 0.1, text: 'A tenth of the boost tank' }] },
  salon: { name: 'The chair', says: 'Sit. What did the last one do to you?', rows: [{ name: 'A new look', price: 50, does: 'cut', text: 'Whoever described the driver described somebody else, for two minutes' }] },
  phones: { name: 'Fix your phone', says: 'Screens, airtime, and no questions about the lock.', rows: [{ name: 'Burner phone', item: 'burner' }] },
  spaza: { name: 'Kasi tuck shop', says: 'Yes, there is change. No, not for a two hundred.', rows: [{ name: 'Cooldrink', item: 'cooldrink' }, { name: 'Gemmer', item: 'gemmer' }, { name: 'Kota', item: 'kota' }] },
}
export const CLEAN = 1200, FRESH = 5, REST = 60 // seconds of play a wash is seen, what it does for the mood, between bites
export const LOOKS = ['locs', 'strong', 'man', 'hoodie']

// The hold-up of a rival's runner: a text to a marked man, never sooner than so many seconds of play after the last.
export const TIP = { docket: 1, every: 480, odds: 0.5 }