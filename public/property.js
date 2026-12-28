// A place of your own. The sixteen hideouts can be bought as lock-ups, and there are eight homes from a backyard room to an
// estate with a stable. Everything here is a rule or a number; propertylife.js puts it on the street. Nothing in here draws
// or looks at the page.
//
//   const property = createProperty(storage, { played, hours, random })
//     played()   seconds played ever: rates, rent and the new plates run on it, so a closed game costs nothing and earns nothing
//     hours()    hours since the first day (worldclock.js total): how long a found lock-up stays hot, and when they raid it
//   property.owned, .has(id), .buy(id, wallet)      wallet: { cash, spend(n, label) }; buy → { ok, price, reason }
//   property.fit(id, what, wallet)    a door, a paint booth, a stash or a lookout for a lock-up; an inverter for a home
//   property.fitted(id, what), property.priceOf(id, what)
//   property.live(id), property.home  the home he lives in: the one that is never let, and that 'Go home' goes to
//   property.stash(id), .slots(id), .used(id), .put(id, item, n) → how many went in, .take(id, item, n) → how many came out
//   property.safe(id), .safeRoom(id), .bank(id, n), .draw(id, n)    hot money behind a steel door (the host moves it: money.js)
//   property.found(id)                followed there: hot for two days, and the third time they come with a van → news or null
//   property.hot(id)                  hours until it is quiet again       property.raid(id)   hours until they come, or 0
//   property.tick()                   → news[]: rates, rent, tenants' problems, raids, a lock-up that is quiet again
//   property.tenants(id)              who wants to live there now: two people, the same two until the next rent day
//   property.let(id, i), .tenant(id), .answer(id, i), .evict(id)
//   property.charge()                 somebody's phone at the wall: how many this outage, or 0 when three were enough
//   property.save()
import { ITEMS, ORDER } from './inventory.js'
import { contacts } from './corruption.js'

const { min, max, round, floor, ceil, sin, cos } = Math
export const PROPERTY_KEY = 'need-for-kassie:property:1'
export const DAY = 3600 // seconds of play in a day of the game: rates and rent come once in it

// ---- lock-ups ----------------------------------------------------------------------------------------------------
// By the id of the hideout (hideouts.js). at: the front of the roller door, metres on the map, and the heading of the road
// it stands on the right of; looked up in the map pack, on ground with nothing built on it (tests/property.test.mjs).
// deep: metres of it, DEEP unless there is less. Only at Jansenpark is the door round the corner: the spot itself is inside.
export const DEEP = 5
export const LOCKUPS = {
  meadowlands: { price: 35000, at: [-12916.6, -24005.3, 0.527] },
  mamelodi: { price: 35000, at: [37744.3, 31651, 0.99], deep: 2.8 },
  soshanguve: { price: 45000, at: [10491, 52480.6, 0.625] },
  jeppestown: { price: 60000, at: [6807.3, -21793.1, 4.35], deep: 1.5 },
  crown: { price: 70000, at: [-8.9, -23613.1, 4.964] },
  marlboro: { price: 80000, at: [8878.5, -10367.9, 2.832] },
  fairland: { price: 95000, at: [-4693.8, -16142.1, 0.532] },
  hillbrow: { price: 110000, at: [4148.5, -20813.8, 1.424] },
  newtown: { price: 140000, at: [3542.1, -22404.9, 0.288] },
  marshalltown: { price: 150000, at: [3903.3, -23387.8, 5.927] },
  jansenpark: { price: 160000, at: [23899.9, -20228.1, 1.582], deep: 2.8 },
  sunnyside: { price: 175000, at: [21291.9, 26554.9, 1.28] },
  arcadia: { price: 190000, at: [20779.1, 28421.3, 6.208] },
  rhodesfield: { price: 220000, at: [22660.7, -11595.5, 1.295] },
  'halfway-house': { price: 260000, at: [13972.1, 1213.3, 5.387] },
  sandton: { price: 450000, at: [6396.1, -8355, 4.345] },
}
// What can be built into one. share: of what the place cost; never less than least.
export const UPGRADES = {
  door: { name: 'Roller door', share: 0.18, least: 9000, text: 'Shut behind you in three seconds. Only somebody who sees you go in knows, not whoever saw you round the corner. And a find is forgotten in one day, not two.' },
  booth: { name: 'Paint booth', share: 0.22, least: 12000, text: 'Any colour at no charge, also with stars on you, and new plates once an hour that take a level off the docket.' },
  stash: { name: 'Stash', share: 0.25, least: 14000, text: 'Forty slots instead of ten, and a safe for R500 000 of hot money.' },
  lookout: { name: 'Lookout', share: 0.15, least: 8000, text: 'A boy on the corner with a phone. He says when a patrol or a tail is close, and a raid is no surprise: four hours’ warning, not two.' },
}
export const SHELF = 10, STASH = 40, SAFE = 500000
// Host-tracked items that stay on the player (never stashed on shelves).
export const NO_STASH = Object.freeze(['pistol', 'bluelight', 'dossier'])
export const HOT = { days: 2, door: 1, careless: 60, forget: 7 } // days a find lasts, with a door; seconds shut after a careless entry; days until one find is forgotten
export const RAID = { finds: 3, notice: 2, lookout: 4, loss: 0.5, after: 24 } // hours
export const DOOR_SETTLE = 3
export const PLATES = { share: 0.2, wait: 3600 } // of what the records clerk asks (corruption.js), once an hour of play

// ---- homes -------------------------------------------------------------------------------------------------------
// By suburb only, on open ground beside a street of that suburb: no home here is anybody's real house. rent and rates: rand
// a day of the game. The dearer the house, the less of its price it brings in: the last ones are to live in, not to earn on.
// cars: how many the yard takes. slots, safe: what can be kept there. wide, deep: metres of ground. style: propertyprops.js.
export const HOMES = [
  { id: 'soweto', name: 'Backyard room', place: 'Orlando East', price: 18000, rent: 900, rates: 20, cars: 2, slots: 15, safe: 50000, at: [-7408, -26921.4, 0.381], wide: 9, deep: 7, style: 'room',
    text: 'One room of zinc and brick behind somebody’s aunt. The bed is good, the tap is outside, and everybody greets you.' },
  { id: 'hillbrow', name: 'Flat', place: 'Hillbrow', price: 240000, rent: 6000, rates: 240, cars: 2, slots: 20, safe: 150000, at: [4635.3, -20894.2, 6.174], wide: 7, deep: 2.6, style: 'flat',
    text: 'Third floor, no lift, and the whole of Hillbrow under your balcony until three in the morning.' },
  { id: 'kensington', name: 'Cottage', place: 'Kensington', price: 950000, rent: 16000, rates: 900, cars: 4, slots: 30, safe: 400000, at: [9407.8, -21982.6, 1.272], wide: 14, deep: 10, style: 'cottage',
    text: 'Pressed ceilings, a red stoep and a lemon tree that belongs to the whole street.' },
  { id: 'centurion', name: 'Family house', place: 'Doringkloof', price: 2900000, rent: 34000, rates: 2400, cars: 5, slots: 40, safe: 1000000, at: [21169.4, 15532.2, 1.384], wide: 16, deep: 11, style: 'house',
    text: 'Face brick, a double garage and a braai the size of a bakkie.' },
  { id: 'rosebank', name: 'Townhouse', place: 'Rosebank', price: 6500000, rent: 60000, rates: 4500, cars: 6, slots: 50, safe: 2500000, at: [3753.5, -16144.9, -1.745], wide: 15, deep: 10, style: 'modern',
    text: 'Three floors of glass, and a neighbour who writes notes about bins.' },
  { id: 'bryanston', name: 'House with a pool', place: 'Bryanston', price: 18000000, rent: 108000, rates: 9000, cars: 8, slots: 60, safe: 6000000, at: [3025.4, -5703.1, 0.18], wide: 20, deep: 13, style: 'villa',
    text: 'So much lawn that somebody comes to mow it and is not seen again until lunch.' },
  { id: 'sandton', name: 'Penthouse', place: 'Sandown', price: 55000000, rent: 180000, rates: 18000, cars: 10, slots: 70, safe: 15000000, at: [5887.3, -11456.7, 1.137], wide: 18, deep: 10, style: 'tower',
    text: 'A lift of its own. From up there the traffic looks as if somebody planned it.' },
  { id: 'beaulieu', name: 'Estate', place: 'Beaulieu', price: 180000000, rent: 270000, rates: 32000, cars: 12, slots: 80, safe: 40000000, at: [6842.7, 3744.5, -3.106], wide: 24, deep: 14, style: 'estate',
    text: 'Stables, a helipad and a drive so long that visitors turn round halfway.' },
]
// What a car runs into, for roam.js plots: [x0, x1, z0, z1, height] in metres of the plot, x along the street (backwards along
// the heading), the street at +z. gap: the way in, shut by a gate until its owner comes.
export const WALLS = {
  room: { gap: 3.6, shut: true, wall: 1.3, solid: [[-3.6, 1.2, -6.4, -3, 2.5]] },
  flat: { solid: [[-3.4, 3.4, -2.5, -0.5, 13.6]] },
  cottage: { gap: 3.6, shut: true, wall: 1.05, solid: [[-5.6, 5.6, -9.6, -2.9, 3.4]] },
  house: { gap: 4, shut: true, wall: 1.7, solid: [[-7.2, 1.4, -10.6, -5, 3], [1.4, 7.4, -10.6, -4.2, 3]] },
  modern: { gap: 4, shut: true, wall: 2, solid: [[-7, 7.2, -9.6, -3.7, 9]] },
  villa: { gap: 4.4, shut: true, wall: 2.3, solid: [[-9, 9, -12.4, -6.2, 6], [-2.8, 2.8, -6.2, -4, 5]] },
  tower: { solid: [[-8, 8, -9.6, -3.2, 46]] },
  estate: { gap: 5.4, shut: true, wall: 2.2, solid: [[-11.4, 1.8, -13.4, -8.4, 6], [3.6, 7.4, -5, -1.4, 3], [3.4, 11.6, -13.8, -6.5, 1.2]] },
  shed: { gap: 4, shut: true, solid: [[-2.2, -2, -1, 0, 3], [2, 2.2, -1, 0, 3], [-2.2, 2.2, -1, -0.95, 3]] },
}
const HOME = new Map(HOMES.map((h) => [h.id, h]))
export const homeOf = (id) => HOME.get(id) ?? null
// A home and a lock-up may be in the same suburb: a home's id has a mark in front of it.
export const homeId = (h) => 'home-' + h.id
// Every site as a plot of the city (roam.js): map metres to the game's.
export const PLOTS = [
  ...HOMES.map((h) => ({ id: homeId(h), x: h.at[0], z: -h.at[1], h: h.at[2], wide: h.wide, deep: h.deep, style: h.style })),
  ...Object.entries(LOCKUPS).map(([id, l]) => ({ id, x: l.at[0], z: -l.at[1], h: l.at[2], wide: 4.4, deep: l.deep ?? DEEP, style: 'shed' })),
].map((p) => {
  const w = WALLS[p.style], solid = p.style === 'shed' ? w.solid.map((r) => (r[3] === -0.95 ? [r[0], r[1], -p.deep, 0.15 - p.deep, 3] : [r[0], r[1], -p.deep, 0, 3])) : w.solid.slice()
  if (w.wall) for (const s of [-1, 1]) solid.push([s < 0 ? -p.wide / 2 : w.gap / 2, s < 0 ? -w.gap / 2 : p.wide / 2, -0.2, 0, w.wall])
  return { ...p, solid, gate: w.shut ? [-w.gap / 2, w.gap / 2, -0.3, -0.1, 2] : null }
})
// A point of a plot, in metres of the game.
export const onPlot = (p, x, z) => ({ x: p.x - sin(p.h) * x - cos(p.h) * z, z: p.z + cos(p.h) * x - sin(p.h) * z })
export const INVERTER = 45000
export const MISSED = 3 // days of rates before the lights are cut. The house itself is never taken
export const LET_FEE = 0.05 // the agent's, once a day with the rent
export const REST = 0.3 // damage a night at home takes off the car, once a day
export const PHONES = 3

// ---- tenants -----------------------------------------------------------------------------------------------------
// care: how seldom something goes wrong. share: of the rent asked.
export const TENANTS = [
  { name: 'Sister Palesa', does: 'night nurse', share: 0.95, care: 0.95 }, { name: 'Mr Naicker', does: 'maths teacher', share: 0.95, care: 0.9 }, { name: 'Tannie Hester', does: 'bakes for three churches', share: 0.9, care: 0.95 },
  { name: 'Lwazi and Thembi', does: 'newly married', share: 1, care: 0.8 }, { name: 'Boeta Achmat', does: 'retired bus driver', share: 0.9, care: 0.9 }, { name: 'Precious', does: 'has a salon and a plan', share: 1, care: 0.75 },
  { name: 'DJ Skhumba', does: 'weddings and funerals', share: 1.15, care: 0.35 }, { name: 'Three students', does: 'they say two', share: 1.1, care: 0.4 }, { name: 'Oom Fanie', does: 'fixes things, sometimes', share: 1, care: 0.65 },
  { name: 'Miss Adeyemi', does: 'imports fabric', share: 1.05, care: 0.7 }, { name: 'Sizwe', does: 'between jobs, very hopeful', share: 1.15, care: 0.25 }, { name: 'Dr Mahlangu', does: 'on call', share: 1, care: 0.85 },
]
export const PROBLEM = 0.1 // of the rent days, for somebody in the middle
// A problem has two answers. cost: a share of a day's rent, at least so much. mood: what the tenant thinks of it.
export const PROBLEMS = {
  geyser: { text: 'The geyser has burst. There is a waterfall in the passage, and it is hot.', options: [
    { label: 'Send a plumber', cost: 0.5, least: 800, mood: 15, said: 'The plumber came. The tenant is writing you a card.' },
    { label: 'Turn off the tap', cost: 0, least: 0, mood: -35, said: 'Cold water it is, then. That will be remembered.' }] },
  late: { text: 'I am short this month. Next week, I swear on my mother, and she is standing right here.', options: [
    { label: 'Pay next time', cost: 0, least: 0, mood: 20, owes: true, said: 'Half of it comes with the next rent. You are a good person.' },
    { label: 'Pay or pack', cost: 0, least: 0, mood: -40, pays: 0.6, said: 'More than half of it appeared from somewhere. The silence came with it.' }] },
  party: { text: 'The neighbours have phoned. All of them. There is a sound system in the kitchen.', options: [
    { label: 'Turn it down', cost: 0, least: 0, mood: -15, said: 'It is quiet. Too quiet, says the tenant.' },
    { label: 'Let them dance', cost: 0.25, least: 400, mood: 25, said: 'The street got meat and a cold drink from you, and nobody phoned again.' }] },
}
export const LEAVES = 20 // mood under which a tenant packs

const round500 = (n) => 500 * round(n / 500)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const whole = (n, most = 1e9) => (Number.isFinite(n) && n > 0 ? min(most, floor(n)) : 0)
const num = (n, a, b, or = a) => (Number.isFinite(n) ? min(b, max(a, n)) : or)
const isHome = (id) => typeof id === 'string' && id.startsWith('home-') && HOME.has(id.slice(5))
const isLock = (id) => typeof id === 'string' && Object.hasOwn(LOCKUPS, id)
const size = (id) => ITEMS[id].size

export function createProperty(storage = null, { played = () => 0, hours = () => 0, random = Math.random } = {}) {
  let raw = null
  try { raw = JSON.parse(storage?.getItem(PROPERTY_KEY) ?? 'null') } catch {}
  raw = plain(raw)
  const known = (id) => isHome(id) || isLock(id)
  const s = { v: 1, owned: [], fit: {}, store: {}, safe: {}, home: null, bill: { next: whole(raw.bill?.next), owed: whole(raw.bill?.owed), missed: whole(raw.bill?.missed, 99) }, heat: {}, let: {}, looks: {}, plates: whole(raw.plates), slept: Number.isInteger(raw.slept) ? raw.slept : -1, wears: CLOTHES.some((c) => c.id === raw.wears) ? raw.wears : 'own', phones: whole(raw.phones, 1e6), earned: whole(raw.earned), told: {} }
  for (const id of Array.isArray(raw.owned) ? raw.owned : []) if (known(id) && !s.owned.includes(id)) s.owned.push(id)
  for (const id of s.owned) {
    s.fit[id] = (Array.isArray(plain(raw.fit)[id]) ? raw.fit[id] : []).filter((u, i, all) => (isHome(id) ? u === 'inverter' : Object.hasOwn(UPGRADES, u)) && all.indexOf(u) === i)
    const box = {}
    for (const [item, n] of Object.entries(plain(plain(raw.store)[id]))) if (Object.hasOwn(ITEMS, item) && whole(n, 999)) box[item] = whole(n, 999)
    if (Object.keys(box).length) s.store[id] = box
    if (whole(plain(raw.safe)[id])) s.safe[id] = whole(raw.safe[id])
    if (isLock(id)) {
      const h = plain(plain(raw.heat)[id])
      s.heat[id] = { finds: whole(h.finds, RAID.finds), until: num(h.until, 0, 1e7), raid: num(h.raid, 0, 1e7), at: num(h.at, 0, 1e7) }
    }
    const t = plain(plain(raw.let)[id])
    if (isHome(id) && TENANTS.some((x) => x.name === t.name)) s.let[id] = { name: t.name, mood: num(t.mood, 0, 100, 60), days: whole(t.days, 1e6), owes: whole(t.owes), problem: Object.hasOwn(PROBLEMS, t.problem) ? t.problem : null }
    s.looks[id] = whole(plain(raw.looks)[id], 1e6)
  }
  s.home = isHome(raw.home) && s.owned.includes(raw.home) && !s.let[raw.home] ? raw.home : s.owned.find((id) => isHome(id) && !s.let[id]) ?? null
  for (const k of Object.keys(plain(raw.told)).slice(0, 40)) if (raw.told[k] === true) s.told[k] = true
  // The played clock belongs to another save: when that one is lost the bill must not wait for years.
  if (s.bill.next > played() + DAY) s.bill.next = played() + DAY
  if (s.plates > played()) s.plates = 0
  let changed = false
  function save() {
    changed = false
    try { storage?.setItem(PROPERTY_KEY, JSON.stringify(s)) } catch { changed = true }
  }

  const has = (id) => s.owned.includes(id), fitted = (id, what) => !!s.fit[id]?.includes(what)
  const listed = (id) => (isHome(id) ? homeOf(id.slice(5)).price : isLock(id) ? LOCKUPS[id].price : Infinity)
  const priceOf = (id, what = null) => (!what ? listed(id) : isHome(id) ? (what === 'inverter' ? INVERTER : Infinity) : UPGRADES[what] && isLock(id) ? max(UPGRADES[what].least, round500(UPGRADES[what].share * listed(id))) : Infinity)
  const slots = (id) => (!has(id) ? 0 : isHome(id) ? homeOf(id.slice(5)).slots : fitted(id, 'stash') ? STASH : SHELF)
  const safeRoom = (id) => (!has(id) ? 0 : isHome(id) ? homeOf(id.slice(5)).safe : fitted(id, 'stash') ? SAFE : 0)
  const used = (id) => Object.entries(s.store[id] ?? {}).reduce((n, [item, k]) => n + k * size(item), 0)
  const homes = () => s.owned.filter(isHome)
  const rentOf = (id, t) => 10 * round((homeOf(id.slice(5)).rent * TENANTS.find((x) => x.name === t.name).share) / 10)
  const heat = (id) => s.heat[id] ?? { finds: 0, until: 0, raid: 0, at: 0 }

  // One day of rates and rent. Money is counted in one sum each way, so the wallet's list keeps room for the rest.
  function day(news) {
    const list = homes()
    if (!list.length) return
    let rent = 0
    const lines = []
    for (const id of list) {
      const t = s.let[id]
      if (!t) continue
      const who = TENANTS.find((x) => x.name === t.name)
      t.days++
      // A problem nobody answered is an answer.
      if (t.problem) { t.mood = max(0, t.mood - 25); t.problem = null }
      let due = rentOf(id, t)
      if (t.mood >= LEAVES) {
        if (random() < PROBLEM * (1.75 - 1.5 * who.care)) {
          const kinds = Object.keys(PROBLEMS)
          t.problem = kinds[floor(random() * kinds.length)]
          if (t.problem === 'late') due = 0
          news.push({ type: 'problem', id, tenant: t.name, problem: t.problem })
        } else t.mood = min(100, t.mood + 2)
      }
      if (due && t.owes) { due += t.owes; t.owes = 0 }
      const n = due - ceil(due * LET_FEE)
      if (n > 0) { rent += n; lines.push(id) }
      if (t.mood < LEAVES) { news.push({ type: 'left', id, tenant: t.name }); delete s.let[id]; s.looks[id]++ }
    }
    if (rent) { s.earned += rent; news.push({ type: 'rent', amount: rent, from: lines }) }
    s.bill.owed += list.reduce((n, id) => n + homeOf(id.slice(5)).rates, 0)
  }
  function raided(id, news) {
    const box = s.store[id] ?? {}, lost = {}
    for (const [item, n] of Object.entries(box)) {
      const k = ceil(n * RAID.loss)
      lost[item] = k
      if (n - k > 0) box[item] = n - k
      else delete box[item]
    }
    const cash = ceil((s.safe[id] ?? 0) * RAID.loss)
    if (cash) s.safe[id] -= cash
    s.heat[id] = { finds: 0, until: hours() + RAID.after, raid: 0, at: hours() }
    news.push({ type: 'raid', id, lost, cash, empty: !cash && !Object.keys(lost).length })
  }

  const property = {
    isHome, isLock, priceOf, has, fitted, slots, safeRoom, used, save,
    get owned() { return s.owned.slice() }, get homes() { return homes() }, get lockups() { return s.owned.filter(isLock) }, get home() { return s.home }, get earned() { return s.earned }, get phones() { return s.phones },
    get worth() { return s.owned.reduce((n, id) => n + listed(id), 0) },
    title: (id, spots = []) => (isHome(id) ? homeOf(id.slice(5)).name + ' in ' + homeOf(id.slice(5)).place : 'Lock-up in ' + (spots.find((x) => x.id === id)?.place ?? id)),
    // True the first time something is told.
    first(what) { if (s.told[what]) return false; s.told[what] = true; changed = true; return true },
    buy(id, wallet) {
      const price = listed(id)
      if (!known(id)) return { ok: false, reason: 'unknown' }
      if (has(id)) return { ok: false, reason: 'owned' }
      if (!wallet.spend(price, isHome(id) ? homeOf(id.slice(5)).name + ', ' + homeOf(id.slice(5)).place : 'Lock-up')) return { ok: false, reason: 'cash', price }
      if (!homes().length) s.bill = { next: floor(played()) + DAY, owed: 0, missed: 0 }
      s.owned.push(id)
      s.fit[id] = []
      s.looks[id] = 0
      if (isLock(id)) s.heat[id] = { finds: 0, until: 0, raid: 0, at: 0 }
      else s.home ??= id
      save()
      return { ok: true, price }
    },
    fit(id, what, wallet) {
      const price = priceOf(id, what)
      if (!has(id) || !Number.isFinite(price)) return { ok: false, reason: 'unknown' }
      if (fitted(id, what)) return { ok: false, reason: 'owned' }
      if (!wallet.spend(price, isHome(id) ? 'Inverter' : UPGRADES[what].name + ' for the lock-up')) return { ok: false, reason: 'cash', price }
      s.fit[id].push(what)
      save()
      return { ok: true, price }
    },
    live(id) { if (!isHome(id) || !has(id) || s.let[id]) return false; s.home = id; save(); return true },

    // ---- what is kept there ----
    stash: (id) => ORDER.filter((item) => s.store[id]?.[item]).map((item) => ({ id: item, n: s.store[id][item], item: ITEMS[item] })),
    put(id, item, n = 1) {
      if (!has(id) || !Object.hasOwn(ITEMS, item) || NO_STASH.includes(item) || s.let[id]) return 0
      const k = max(0, min(whole(n, 999), floor((slots(id) - used(id)) / size(item))))
      if (k) { const box = (s.store[id] ??= {}); box[item] = (box[item] ?? 0) + k; save() }
      return k
    },
    take(id, item, n = 1) {
      const have = s.store[id]?.[item] ?? 0, k = min(have, whole(n, 999))
      if (!k) return 0
      if (have > k) s.store[id][item] = have - k
      else delete s.store[id][item]
      save()
      return k
    },
    safe: (id) => s.safe[id] ?? 0,
    bank(id, n) { const k = min(whole(n), safeRoom(id) - (s.safe[id] ?? 0)); if (!(k > 0) || s.let[id]) return 0; s.safe[id] = (s.safe[id] ?? 0) + k; save(); return k },
    draw(id, n) { const k = min(whole(n), s.safe[id] ?? 0); if (!k) return 0; s.safe[id] -= k; save(); return k },

    // ---- lock-ups and the KSS ----
    hot: (id) => max(0, heat(id).until - hours()),
    raid: (id) => (heat(id).raid ? max(0.01, heat(id).raid - hours()) : 0),
    finds: (id) => heat(id).finds,
    // Followed to the door.
    found(id) {
      if (!isLock(id) || !has(id)) return null
      const h = s.heat[id], days = fitted(id, 'door') ? HOT.door : HOT.days
      // One tail is one find, however often it is told.
      if (h.at && hours() - h.at < 0.5 && h.finds) return null
      h.finds = min(RAID.finds, h.finds + 1)
      h.at = hours()
      h.until = max(h.until, hours() + days * 24)
      const coming = h.finds >= RAID.finds && !h.raid
      if (coming) h.raid = hours() + (fitted(id, 'lookout') ? RAID.lookout : RAID.notice)
      save()
      return coming ? { type: 'coming', id, hours: h.raid - hours() } : { type: 'found', id, finds: h.finds, days }
    },
    platesPrice: (level) => max(500, round500(PLATES.share * contacts.clerk.price(0, level))),
    platesWait: () => max(0, s.plates - played()),
    plated() { s.plates = floor(played()) + PLATES.wait; save() },

    // ---- a night at home ----
    // How much of the damage a night takes off: once a day, or somebody would sleep a wreck whole.
    rest(id, today) { if (!isHome(id) || !has(id) || s.let[id] || s.slept === today) return 0; s.slept = today; save(); return REST },

    // What he put on: one of CLOTHES. It holds until he changes at home again.
    get wears() { return CLOTHES.find((c) => c.id === s.wears) },
    dress(id) { if (!s.home || !CLOTHES.some((c) => c.id === id)) return false; s.wears = id; save(); return true },

    // ---- rates, rent, tenants ----
    get bill() { return { ...s.bill, in: max(0, s.bill.next - played()), day: homes().reduce((n, id) => n + homeOf(id.slice(5)).rates, 0) } },
    get cut() { return s.bill.missed >= MISSED },
    // The debit order went off, or there was nothing to take it from.
    settle(paid) {
      const was = s.bill.missed
      if (paid) { s.bill.owed = 0; s.bill.missed = 0 } else s.bill.missed++
      save()
      return paid ? (was >= MISSED ? 'back' : '') : s.bill.missed === MISSED ? 'cut' : 'missed'
    },
    tenants(id) {
      if (!isHome(id)) return []
      // The same two until the next day or the next tenant: closing the page finds nobody better.
      const n = TENANTS.length, k = (floor(s.bill.next / DAY) * 5 + s.looks[id] * 7 + HOMES.findIndex((h) => 'home-' + h.id === id) * 3) % n, taken = new Set(Object.values(s.let).map((t) => t.name)), out = []
      for (let i = 0; i < n && out.length < 2; i++) { const t = TENANTS[(k + i * 5) % n]; if (!taken.has(t.name)) out.push({ ...t, rent: rentOf(id, t) }) }
      return out
    },
    mayLet(id) {
      if (!isHome(id) || !has(id)) return 'Not yours'
      if (s.let[id]) return 'Let already'
      if (s.home === id) return 'You live here. Move to another home first'
      if (used(id) || s.safe[id]) return 'Take your own things out first'
      return ''
    },
    let(id, i) {
      const t = property.tenants(id)[i]
      if (property.mayLet(id) || !t) return false
      s.let[id] = { name: t.name, mood: 60, days: 0, owes: 0, problem: null }
      save()
      return true
    },
    tenant(id) { const t = s.let[id]; return t ? { ...t, does: TENANTS.find((x) => x.name === t.name).does, rent: rentOf(id, t) } : null },
    evict(id) { if (!s.let[id]) return false; delete s.let[id]; s.looks[id]++; s.home ??= id; save(); return true },
    costOf(id, i) { const t = s.let[id], o = t?.problem && PROBLEMS[t.problem].options[i]; return o ? (o.cost ? max(o.least, 10 * round((o.cost * rentOf(id, t)) / 10)) : 0) : 0 },
    // → { said, pay } or null. The host has taken costOf() before.
    answer(id, i) {
      const t = s.let[id], o = t?.problem && PROBLEMS[t.problem].options[i]
      if (!o) return null
      t.problem = null
      t.mood = num(t.mood + o.mood, 0, 100)
      if (o.owes) t.owes = round(rentOf(id, t) / 2)
      const pay = o.pays ? 10 * round((rentOf(id, t) * o.pays) / 10) : 0
      if (pay) s.earned += pay
      const left = t.mood < LEAVES
      if (left) { delete s.let[id]; s.looks[id]++ }
      save()
      return { said: o.said, pay, left }
    },
    // One more phone at the wall. The host counts how many this outage.
    charged() { s.phones++; changed = true },

    tick() {
      const news = []
      for (const id of s.owned) if (isLock(id)) {
        const h = s.heat[id]
        if (h.raid && hours() >= h.raid) { raided(id, news); changed = true } else if (h.until && hours() >= h.until && !h.raid) { h.until = 0; news.push({ type: 'quiet', id }); changed = true }
        if (h.finds && !h.raid && hours() - h.at > HOT.forget * 24) { h.finds--; h.at = hours(); changed = true }
      }
      // A clock that jumped (a save from elsewhere) is at most three days.
      if (homes().length && played() >= s.bill.next) {
        const days = min(3, 1 + floor((played() - s.bill.next) / DAY))
        for (let i = 0; i < days; i++) day(news)
        if (s.bill.owed > 0) news.push({ type: 'rates', amount: s.bill.owed })
        s.bill.next = floor(played()) + DAY
        changed = true
      }
      if (news.length) save()
      return news
    },
    flush() { if (changed) save() },
  }
  return property
}

// Whether the light in the window is on: he pays, it is dark enough, and there is power or a battery.
export const windowLit = ({ night = 0, lit = true, inverter = false, cut = false } = {}) => night > 0.35 && !cut && (lit || inverter)
// Hours to the next time the clock says so.
export const sleepHours = (from, to) => { const n = (((to - from) % 24) + 24) % 24; return n < 0.05 ? 24 : n }
// What he can put on at home. It is only what people see first: each changes one small number of the world (features.js tune).
export const CLOTHES = [
  { id: 'own', name: 'Your own things', text: 'What was on the chair.', does: 'Nothing special' },
  { id: 'overall', name: 'Work overall', text: 'Blue, with somebody else’s name on the pocket. A man in an overall is on his way to work.', does: 'A patrol lets a small thing go more easily', tune: 'lenient', add: 0.08 },
  { id: 'suit', name: 'Church suit', text: 'Pressed by an aunt. It makes officers think of their own aunts.', does: 'A cooldrink costs 10 % less', tune: 'bribe', times: 0.9 },
  { id: 'jacket', name: 'Rank jacket', text: 'Mustard yellow, seen from the far side of any dancefloor.', does: 'Tips to the dancers count 15 % more', tune: 'tip', times: 1.15 },
]
