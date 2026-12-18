// What Sbu carries: a few things in his pockets and whatever fits in the boot of the car he drives.
// Things to use on the road (dagga, mushrooms, a kota, tape, a nitrous bottle, cloned plates, a burner,
// a stinger), and cargo that crews pay to have moved (network runs). A KSS search at a bust, a
// roadblock or a speed trap may find what is carried; what it finds decides the fine, the docket and
// whether it goes to court.
//
// Game choices, not advice or law: the amounts, prices, fines and effects are numbers that make the
// game play, and the effects are written as what they do to the driving. Dagga is the one item with
// a personal amount (South Africa allows private use); over it, or anything else found, is a charge.
// Every product, front and person is invented.
//
//   import { createInventory, ITEMS, EFFECTS, LAWS, bootOf } from './inventory.js'
//   const inv = createInventory(localStorage)       // or no storage: kept in memory
//   inv.list()                    [{ id, n, item }] what is carried, in catalogue order
//   inv.count(id), inv.has(id, n = 1)
//   inv.space(vehicle)            { pocket, boot, used, usedBoot, free } in units (vehicle: model.js index)
//   inv.fits(id, n, vehicle)      true if n more of id fit
//   inv.add(id, n, vehicle)       -> number added (as many as fit; cargo only in the boot)
//   inv.remove(id, n)             -> number removed
//   inv.buy(id, n, wallet, { vehicle, price })   -> { ok, cost, reason }   wallet: { cash, spend(n, label) }
//   inv.sell(id, n, wallet, { price })           -> { ok, paid, reason }  wallet.earn(n, label)
//   inv.use(id, ctx)              -> { ok, text, effect?, event? }   ctx: { hidden, boost, broken, chase }
//       event (the host does it): 'repair' fix the worst broken part, 'boost' fill the tank, 'plates'
//       the car is new to KSS (a star off, recognition reset), 'spikes' a stinger laid behind the car,
//       'slowmo-fill' a quarter of the slow-motion meter.
//   inv.frame(dt)                 -> news [{ type: 'effect-end', effect }]; effects run down
//   inv.effects()                 [{ id, level, left, age, seconds, effect }] what is in effect now
//                                 (trip.js feel() turns them into what the host does each frame)
//   inv.search({ random, thorough }) -> { found, charges, fine, points, court, seized, text }
//       thorough 1 at a bust, about 0.35 at a roadblock or trap. Seized items are taken out.
//   inv.cargo()                   the cargo carried: [{ id, n, item }]
//   inv.onchange                  called after every change
//
// Units: a pocket holds 6, a boot what bootOf(vehicle) says. Pocket items go in pockets first.
export const POCKET = 6
// Boot space by model.js vehicle: taxi, hatch, coupé, bakkie, rally hatch, the four KSS cars, saloon,
// hot hatch, muscle saloon, supercar.
export const BOOT = [24, 10, 6, 30, 8, 20, 10, 6, 28, 14, 9, 12, 3]
export const bootOf = (vehicle) => BOOT[vehicle] ?? 10
// Most of any one item: four bankies of dagga is the personal amount (PERSONAL).
export const PERSONAL = 4

// kind: 'drug' | 'food' | 'tool' | 'cargo'. size in units; pocket: fits in a pocket. buy and sell in
// rand (cargo is not bought: a crew hands it over, and pays for it delivered). law: what a search
// makes of it. hide: how hard it is to find (0 in plain sight .. 1 never). use: an effect or event.
export const ITEMS = {
  dagga: { name: 'Bankie of dagga', short: 'Dagga', kind: 'drug', size: 1, pocket: true, buy: 120, sell: 80, stack: 12, law: 'dagga', hide: 0.3, use: { effect: 'mellow' },
    about: 'Takes the edge off. Heat cools faster, but the steering goes slow and soft.' },
  shrooms: { name: 'Tub of magic mushrooms', short: 'Mushrooms', kind: 'drug', size: 1, pocket: true, buy: 300, sell: 200, stack: 6, law: 'possession', hide: 0.3, use: { effect: 'trip' },
    about: 'The city starts to breathe. Stunts pay more; the road will not keep still.' },
  kota: { name: 'Kota', short: 'Kota', kind: 'food', size: 1, pocket: true, buy: 45, stack: 4, use: { sober: 0.3 },
    about: 'A quarter loaf with everything in it. Brings you back down to earth.' },
  cooldrink: { name: 'Cold cooldrink', short: 'Cooldrink', kind: 'food', size: 1, pocket: true, buy: 25, stack: 6, use: { event: 'slowmo-fill' },
    about: 'Ice cold. A quarter of the slow-motion meter.' },
  tape: { name: 'Duct tape and cable ties', short: 'Tape', kind: 'tool', size: 1, pocket: true, buy: 350, stack: 3, use: { event: 'repair', needs: 'broken' },
    about: 'Holds the worst broken part together until the next garage.' },
  nitro: { name: 'Nitrous bottle', short: 'Nitrous', kind: 'tool', size: 2, buy: 900, stack: 2, use: { event: 'boost', needs: 'boost' },
    about: 'Fills the boost tank.' },
  plates: { name: 'Cloned plates', short: 'Plates', kind: 'tool', size: 1, buy: 1500, sell: 600, stack: 2, law: 'false-plates', hide: 0.2, use: { event: 'plates', needs: 'hidden' },
    about: 'Swap them out of sight and KSS is looking for a different car: a star off.' },
  burner: { name: 'Burner phone', short: 'Burner', kind: 'tool', size: 1, pocket: true, buy: 400, stack: 3, use: { effect: 'lookout' },
    about: 'A lookout on the line for thirty seconds: every unit near you on the map.' },
  spikes: { name: 'Stinger strip', short: 'Stinger', kind: 'tool', size: 3, buy: 2500, sell: 900, stack: 2, law: 'police-gear', hide: 0, use: { event: 'spikes', needs: 'chase' },
    about: 'Thrown out behind the car. Whatever follows over it has flat tyres.' },
  // Cargo: crews' goods on a run. Delivered, the crew pays; found, it is a charge.
  bale: { name: 'Bale of dagga', short: 'Bale', kind: 'cargo', size: 4, value: 6000, stack: 6, law: 'dealing', hide: 0 },
  crate: { name: 'Crate of mushrooms', short: 'Crate', kind: 'cargo', size: 3, value: 7500, stack: 6, law: 'dealing', hide: 0 },
  sweetbox: { name: 'Box of sweets (something under the sweets)', short: 'Sweets box', kind: 'cargo', size: 2, value: 5500, stack: 8, law: 'dealing', hide: 0.55,
    about: 'Lollipops on top, the rest underneath. A quick look finds sweets.' },
  smokes: { name: 'Untaxed cigarettes', short: 'Smokes', kind: 'cargo', size: 4, value: 4500, stack: 6, law: 'smuggling', hide: 0 },
  cable: { name: 'Stripped copper cable', short: 'Copper', kind: 'cargo', size: 6, value: 3800, stack: 4, law: 'cable-theft', hide: 0 },
  parcel: { name: 'Sealed parcel', short: 'Parcel', kind: 'cargo', size: 2, value: 5000, stack: 6, law: 'unknown-parcel', hide: 0.1,
    about: 'Taped shut. You were told not to ask.' },
}
export const ORDER = Object.keys(ITEMS)

// Timed effects. seconds at level 1; another dose while one runs raises the level (to 3) and adds time
// (to twice the seconds). steer: the steering's response; wobble: a slow drift in the steering, 0..1;
// cool: how much faster heat falls out of sight; hustle: the combo's multiplier gain; radar: units on
// the map. Each step of level makes steer and wobble worse; cool and hustle do not grow with it.
export const EFFECTS = {
  mellow: { name: 'Mellow', seconds: 90, steer: 0.85, wobble: 0, cool: 1.5, hustle: 1, look: 'haze' },
  trip: { name: 'Tripping', seconds: 75, steer: 0.93, wobble: 0.5, cool: 1, hustle: 1.5, look: 'trip' },
  lookout: { name: 'Lookout on the line', seconds: 30, steer: 1, wobble: 0, cool: 1, hustle: 1, radar: true, stack: false },
}

// What a search makes of what it finds. points go on the docket (wanted.js events of the same id);
// court: the charge goes before a magistrate rather than being settled with a fine on the spot.
export const LAWS = {
  dagga: { label: 'Dagga: a personal amount', fine: 0, points: 0, warn: true },
  possession: { label: 'Possession of mushrooms', fine: 1500, points: 12, seize: true },
  dealing: { label: 'Dealing in drugs', fine: 8000, points: 60, seize: true, court: true },
  smuggling: { label: 'Untaxed goods', fine: 5000, points: 30, seize: true },
  'cable-theft': { label: 'Copper cable theft', fine: 6000, points: 50, seize: true, court: true },
  'false-plates': { label: 'False number plates', fine: 3000, points: 20, seize: true },
  'police-gear': { label: 'Possession of police equipment', fine: 4000, points: 25, seize: true },
  'unknown-parcel': { label: 'A parcel nobody will explain', fine: 2500, points: 15, seize: true },
}
// Points that send the whole lot to court even when no one charge does.
export const COURT_POINTS = 60

const key = 'need-for-kassie:inventory:1'
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const whole = (n) => (Number.isFinite(+n) ? Math.max(0, Math.floor(+n)) : 0)

export function createInventory(storage = memory()) {
  const items = new Map() // id -> count
  const active = new Map() // effect id -> { level, left }
  try {
    const s = JSON.parse(storage?.getItem(key) ?? 'null')
    for (const [id, n] of Object.entries(s?.items ?? {})) if (ITEMS[id]) items.set(id, Math.min(whole(n), ITEMS[id].stack))
  } catch {}
  function save() {
    try {
      storage?.setItem(key, JSON.stringify({ v: 1, items: Object.fromEntries([...items].filter(([, n]) => n > 0)) }))
    } catch {}
    inv.onchange?.()
  }
  const count = (id) => items.get(id) ?? 0
  function space(vehicle) {
    let pocketUsed = 0, usedBoot = 0
    for (const [id, n] of items) {
      const it = ITEMS[id], size = it.size * n
      if (it.pocket) pocketUsed += size
      else usedBoot += size
    }
    const boot = bootOf(vehicle)
    // Pocket things overflow into the boot.
    const spill = Math.max(0, pocketUsed - POCKET)
    usedBoot += spill
    return { pocket: POCKET, boot, used: pocketUsed + usedBoot - spill, usedBoot, free: Math.max(0, POCKET - Math.min(pocketUsed, POCKET)) + Math.max(0, boot - usedBoot) }
  }
  function fits(id, n = 1, vehicle) {
    const it = ITEMS[id]
    if (!it || !(n >= 1) || count(id) + n > it.stack) return false
    const s = space(vehicle), need = it.size * n
    if (it.pocket) return need <= s.free
    return need <= s.boot - s.usedBoot
  }
  function add(id, n = 1, vehicle) {
    let k = 0
    while (k < whole(n) && fits(id, 1, vehicle)) {
      items.set(id, count(id) + 1)
      k++
    }
    if (k) save()
    return k
  }
  function remove(id, n = 1) {
    const k = Math.min(count(id), whole(n))
    if (!k) return 0
    items.set(id, count(id) - k)
    if (!items.get(id)) items.delete(id)
    save()
    return k
  }
  const inv = {
    onchange: null,
    list: () => ORDER.filter((id) => count(id) > 0).map((id) => ({ id, n: count(id), item: ITEMS[id] })),
    cargo: () => inv.list().filter((e) => e.item.kind === 'cargo'),
    count,
    has: (id, n = 1) => count(id) >= n,
    space,
    fits,
    add,
    remove,
    buy(id, n = 1, wallet, { vehicle, price } = {}) {
      const it = ITEMS[id]
      if (!it || !it.buy) return { ok: false, cost: 0, reason: 'Not for sale' }
      n = whole(n)
      if (!fits(id, n, vehicle)) return { ok: false, cost: 0, reason: count(id) + n > it.stack ? 'You have enough of those' : 'No room for it' }
      const cost = Math.round((price ?? it.buy) * n)
      if (!wallet || wallet.cash < cost || !wallet.spend(cost, it.name)) return { ok: false, cost, reason: 'Not enough cash' }
      add(id, n, vehicle)
      return { ok: true, cost }
    },
    sell(id, n = 1, wallet, { price } = {}) {
      const it = ITEMS[id]
      const each = price ?? it?.sell ?? it?.value
      if (!it || !each) return { ok: false, paid: 0, reason: 'Nobody here buys that' }
      const k = remove(id, n)
      if (!k) return { ok: false, paid: 0, reason: 'You have none' }
      const paid = Math.round(each * k)
      wallet?.earn?.(paid, it.name)
      return { ok: true, paid }
    },
    use(id, ctx = {}) {
      const it = ITEMS[id], u = it?.use
      if (!u) return { ok: false, text: it ? 'That is not for using' : 'Nothing like that' }
      if (!count(id)) return { ok: false, text: 'You have none' }
      if (u.needs === 'hidden' && !ctx.hidden) return { ok: false, text: 'Not while they can see you' }
      if (u.needs === 'boost' && !(ctx.boost < 0.98)) return { ok: false, text: 'The tank is full' }
      if (u.needs === 'broken' && !(ctx.broken > 0)) return { ok: false, text: 'Nothing is broken' }
      if (u.needs === 'chase' && !(ctx.chase > 0)) return { ok: false, text: 'Nobody behind you to stop' }
      remove(id, 1)
      if (u.sober) {
        let any = false
        for (const [e, a] of active) if (e !== 'lookout') { a.left *= u.sober; any = true }
        return { ok: true, text: any ? 'Back down to earth' : 'Lekker', sober: true }
      }
      if (u.effect) {
        const fx = EFFECTS[u.effect], a = active.get(u.effect)
        if (a && fx.stack !== false) {
          a.level = Math.min(3, a.level + 1)
          a.left = Math.min(fx.seconds * 2, a.left + fx.seconds * 0.6)
        } else active.set(u.effect, { level: 1, left: fx.seconds, age: 0 })
        return { ok: true, effect: u.effect, text: fx.name }
      }
      return { ok: true, event: u.event, text: it.short }
    },
    frame(dt) {
      const news = []
      for (const [id, a] of active) {
        a.left -= dt
        a.age += dt
        if (a.left <= 0) {
          active.delete(id)
          news.push({ type: 'effect-end', effect: id })
        }
      }
      return news
    },
    effects: () => [...active].map(([id, a]) => ({ id, level: a.level, left: a.left, age: a.age, seconds: EFFECTS[id].seconds, effect: EFFECTS[id] })),
    clearEffects() {
      active.clear()
    },
    // A KSS search. Each kind of thing carried is found or missed on its own roll.
    search({ random = Math.random, thorough = 1 } = {}) {
      const found = [], charges = [], seized = []
      for (const { id, n, item } of inv.list()) {
        if (!item.law) continue
        if (random() >= thorough * (1 - (item.hide ?? 0))) continue
        found.push({ id, n })
      }
      // Dagga: a personal amount is a warning; over it, it is dealing.
      const dagga = found.find((f) => f.id === 'dagga')
      const lawOf = (f) => (f.id === 'dagga' && f.n > PERSONAL ? 'dealing' : ITEMS[f.id].law)
      const seen = new Set()
      for (const f of found) {
        const law = lawOf(f), l = LAWS[law]
        if (l.seize) seized.push(f)
        if (seen.has(law)) continue
        seen.add(law)
        charges.push({ law, label: l.label, fine: l.fine, points: l.points, court: !!l.court, warn: !!l.warn })
      }
      for (const f of seized) remove(f.id, f.n)
      const fine = charges.reduce((s, c) => s + c.fine, 0), points = charges.reduce((s, c) => s + c.points, 0)
      const court = charges.some((c) => c.court) || points >= COURT_POINTS
      const text = !found.length ? 'Searched: nothing found' : charges.every((c) => c.warn) ? 'Searched: a personal amount, a warning' : `Found: ${charges.filter((c) => !c.warn).map((c) => c.label).join(', ')}`
      return { found, charges, fine, points, court, seized, text, personal: !!dagga && dagga.n <= PERSONAL }
    },
    reset() {
      items.clear()
      active.clear()
      save()
    },
  }
  return inv
}

let local
try {
  local = globalThis.localStorage
  local?.getItem(key)
} catch {
  local = undefined
}
// The player's own, kept in the browser.
export const inventory = createInventory(local ?? memory())
