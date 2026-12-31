// A fleet of his own: up to eight Vaya 16s with drivers who bring in a check-in every ten minutes of play, each on a line he
// has driven himself. The rules only; taxifleetlife.js puts them on the road and on the phone.
//
//   const fleet = createFleet(storage, { played, now, random })     played() seconds played ever; now() the clock on the wall, in ms
//   fleet.may(step)            how many taxis his standing allows (taxi.js LADDER): 0, 1 or MOST
//   fleet.buy(step, wallet, line)     a taxi for a line { id, name, length, trips } → { ok, taxi, reason, price }
//   fleet.permitted, fleet.permit(step, wallet)      the operating licence: needed from the second taxi on
//   fleet.taxis                [{ id, number, line, driver, worn, off, earned, ridden, known }]
//   fleet.applicants(day)      three people who want to drive, the same three all day
//   fleet.hire(id, day, i), .dismiss(id), .move(id, line), .sell(id, wallet), .service(id, wallet), .auto
//   fleet.tick(dt, { hour })   dt: seconds of play → news[]: 'checkin' { rows, amount, service }, 'event' { event }, 'back', 'gone', 'away'
//   fleet.event, .options(ctx), .answer(i, ctx) → { said, pay, tension, tow }     what somebody phones about
//   fleet.ride(id, dt)         behind one of them: after a minute he knows what the driver is worth → true then
//   fleet.rate(hour)           rand a minute, all of them, what is left of it
//   fleet.save()
//
// A driver says of himself what he likes. What he is (skill, honesty, temper, 1 to 5) shows in the money and in the calls,
// or to somebody who drives behind him for a while.
const { min, max, round, floor } = Math
export const FLEET_KEY = 'need-for-kassie:taxifleet:1'
export const MOST = 8, TAXI_PRICE = 95000, LICENCE = 45000, BACK = 0.5 // of the price, when he sells one
export const FIRST = 3, ALL = 5 // steps of the ladder (taxi.js): Route captain, Line legend
export const DRIVEN = 10 // trips on a line before he may put a taxi on it
export const PERIOD = 600, UPKEEP = 0.12, SERVICE = { every: 5400, price: 1800, tired: 0.8 }
export const BASE = { short: 900, middle: 1400, long: 1900 }, LEAST = 900, TOP = 2700, SECOND = 0.8
export const SHORT = 0.07 // the chance of a short check-in for every point of honesty he lacks
export const EVERY = 720, OPEN = 900 // seconds between two calls from the whole fleet (up to four times that when there are fewer than four of them), and how long he waits for an answer
export const RIDE = 60
export const AWAY = { most: 4 * 3600, share: 0.25, least: 600 }
export const COSTS = { mechanic: 1200, pound: 2500, word: 800, marshal: 800, bonus: 200, shakedown: 900, bribe: 400, harass: 600, charterPay: 3200, poachBonus: 800 }
export const SENIOR_CHECKINS = 8, SENIOR_BONUS = 0.15, SENIOR_BREAK_MULT = 0.65
export const SKIM_CHECK_COOLDOWN = 600
export const SLOGAN_PRICE = 600
export const FLEET_SLOGANS = [
  'Boss is watching', 'Family business', 'Ask my landlord', 'Slowly we go',
  'One of eight', 'Paid in cash', 'Call me boss', 'No credit',
  'Maseko fleet', 'Clean and on time', 'Built for Jozi', 'Respect the line',
]
export const FLEET_UPGRADES = {
  sound: [
    { name: 'Door speakers', price: 4500, bonus: 0.04 },
    { name: 'Back-row bass box', price: 12000, bonus: 0.08 },
    { name: 'Full street wall', price: 24000, bonus: 0.12 },
  ],
  seats: [
    { name: 'Fresh seat covers', price: 7500, bonus: 0.05 },
    { name: 'Lounge foam bench', price: 18000, bonus: 0.1 },
  ],
  durability: [
    { name: 'Heavy springs & shocks', price: 10000, wearMult: 0.75, breakMult: 0.7 },
    { name: 'Fleet mechanical overhaul', price: 24000, wearMult: 0.55, breakMult: 0.45 },
  ],
}

const NAMES = ['Bra Solly', 'Themba Radebe', 'Ma Dlamini', 'Jabu Two-Phones', 'Sipho Nkosi', 'Oupa Lekota', 'Zanele Mabuza', 'Lucky Mthethwa', 'Pieter van Wyk', 'Mandla Khumalo', 'Auntie Rose', 'Kagiso Moeng', 'Fana Fana', 'Nomsa Zwane',
  'Bongani Xaba', 'Yusuf Patel', 'Tebogo Molefe', 'Slim Mokoena', 'Grace Baloyi', 'Prof Ndaba', 'Vusi Hadebe', 'Elias Tau', 'Dumi Shange', 'Lindiwe Cele', 'Andile Gumede', 'Koketso Pule', 'Stix Maluleke', 'Refilwe Kau', 'Big Joe Sithole', 'Thabo Mashego']
const SAYS = ['Twenty years and not one accident that was mine.', 'I know every hole on that road by its first name.', 'My cousin will tell you about me. Do not ask my brother.', 'I do not play my music loud before seven.', 'People get in for me. They get out for me as well.',
  'I left the last boss because he counted wrong.', 'Give me the early shift. I do not sleep.', 'I have my own cushion.', 'I sing. Nobody has complained in writing.', 'I never open the window for KSS more than this much.', 'I only fight when I am right.', 'My mother says I may.']
export const CALLS = {
  breakdown: (t) => 'Boss, she is standing. There is steam, and the people are getting out to look at it. Line: ' + t.line.name + '.',
  pound: () => 'They took her. KSS says the tyres, I say the tyres are fine. She is in the pound.',
  short: (t, e) => 'It was quiet on the road, boss. It is R' + e.missing.toLocaleString('en-ZA').replace(/,/g, ' ') + ' less than you want.',
  fight: (t) => 'Another driver says ' + t.line.name + ' is his line. He has brought friends. What do I say?',
  praise: () => 'A gogo left her handbag on the back seat with her pension in it. I drove it to her house. She says to tell you.',
  shakedown: (t) => 'KSS stopped me on ' + t.line.name + ' asking about the fleet permit and roadworthy sticker, boss.',
  harass: (t) => 'Rival marshals are harassing me at ' + t.line.name + ' and asking for turf money, boss.',
  charter: (t) => 'A private group at ' + t.line.name + ' wants to book a full charter today. Big cash, heavy mileage.',
  poach: (t) => 'Another fleet owner at ' + t.line.name + ' offered me a bigger cut to drive for his rank, boss.',
}

const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const whole = (n, most = 1e9) => (Number.isFinite(n) && n > 0 ? min(most, floor(n)) : 0)
const five = (n) => (Number.isFinite(n) ? min(5, max(1, round(n))) : 3)
const text = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '')
const mix = (a, b) => { let x = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x51ed, 0xc2b2ae35); x ^= x >>> 13; x = Math.imul(x, 0x27d4eb2f); return ((x ^ (x >>> 15)) >>> 0) / 4294967296 }

// The peaks are when people go to work and home; at night there is nobody, and it is dearer to stand still.
export const hourly = (hour) => ((hour >= 5.5 && hour < 9) || (hour >= 15.5 && hour < 19) ? 1.2 : hour >= 22 || hour < 4.5 ? 0.7 : 1)
// What a whole period brings in, before fuel. TOP is what keeps his own driving worth more: somebody at the wheel himself
// makes about R260 a minute as a Route captain on short lines, and no hired taxi more than R240 (tests/taxifleet.test.mjs).
export function checkIn({ length, skill, hour = 12, second = false, worn = 0, senior = false, upgradeMult = 1, ruleMult = 1 }) {
  const n = BASE[length] * (0.8 + 0.1 * skill) * hourly(hour)
  const base = min(TOP, max(LEAST, n)) * (second ? SECOND : 1) * (worn >= SERVICE.every ? SERVICE.tired : 1)
  return 10 * round((base * (senior ? 1 + SENIOR_BONUS : 1) * max(1, upgradeMult) * max(1, ruleMult)) / 10)
}

export function createFleet(storage = null, { played = () => 0, now = () => Date.now(), random = Math.random } = {}) {
  let raw = null
  try { raw = JSON.parse(storage?.getItem(FLEET_KEY) ?? 'null') } catch {}
  raw = plain(raw)
  const cleanLine = (l) => { l = plain(l); return typeof l.id === 'string' && l.id.includes('>') && Object.hasOwn(BASE, l.length) ? { id: l.id.slice(0, 80), name: text(l.name) || 'the line', from: text(l.from), length: l.length } : null }
  const cleanDriver = (d) => { d = plain(d); return NAMES.includes(d.name) ? { name: d.name, skill: five(d.skill), honesty: five(d.honesty), temper: five(d.temper), says: [0, 1, 2].map((i) => five(d.says?.[i])), loyal: Number.isInteger(d.loyal) ? min(3, max(-1, d.loyal)) : 0, cleanRuns: whole(d.cleanRuns, 1e5) } : null }
  const cleanUpgrades = (u) => {
    u = plain(u)
    return {
      sound: min(FLEET_UPGRADES.sound.length, whole(u.sound, FLEET_UPGRADES.sound.length)),
      seats: min(FLEET_UPGRADES.seats.length, whole(u.seats, FLEET_UPGRADES.seats.length)),
      durability: min(FLEET_UPGRADES.durability.length, whole(u.durability, FLEET_UPGRADES.durability.length)),
      slogan: FLEET_SLOGANS.includes(u.slogan) ? u.slogan : '',
    }
  }
  const s = { v: 1, permit: raw.permit === true, auto: raw.auto !== false, taxis: [], period: whole(raw.period, PERIOD - 1), next: whole(raw.next, 6 * EVERY) || EVERY, event: null, seen: whole(raw.seen, 1e14), earned: whole(raw.earned), made: whole(raw.made, 1e6) }
  for (const t of Array.isArray(raw.taxis) ? raw.taxis : []) {
    const line = cleanLine(plain(t).line)
    if (!line || s.taxis.length >= MOST) continue
    const off = plain(t.off), id = Number.isInteger(t.id) && !s.taxis.some((x) => x.id === t.id) ? t.id : ++s.made
    s.made = max(s.made, id)
    const driver = cleanDriver(t.driver)
    s.taxis.push({ id, line, driver: driver && !s.taxis.some((x) => x.driver?.name === driver.name) ? driver : null, worked: whole(t.worked, PERIOD), worn: whole(t.worn, 1e6), off: ['breakdown', 'pound', 'day'].includes(off.kind) ? { kind: off.kind, left: whole(off.left, OPEN) } : null, earned: whole(t.earned), ridden: min(RIDE, Number.isFinite(t.ridden) ? max(0, t.ridden) : 0), upgrades: cleanUpgrades(t.upgrades), checkedAt: whole(t.checkedAt, 1e9) })
  }
  const byId = (id) => s.taxis.find((t) => t.id === id) ?? null
  { const e = plain(raw.event), t = byId(e.taxi); if (t?.driver && Object.hasOwn(CALLS, e.kind)) s.event = { taxi: t.id, kind: e.kind, left: whole(e.left, OPEN) || 1, missing: whole(e.missing, TOP) } }
  let since = 0, away = null
  // What came in while the game was shut: a quarter, of four hours at most. A clock that was turned back brings nothing.
  function catchUp() { const gone = s.seen ? min(AWAY.most, (now() - s.seen) / 1000) : 0; if (gone >= AWAY.least) { const n = 10 * floor((rate(12) * (gone / 60) * AWAY.share) / 10); if (n > 0) away = { type: 'away', amount: n, seconds: gone } } }
  function save() { s.seen = now(); since = 0; try { storage?.setItem(FLEET_KEY, JSON.stringify(s)) } catch {} }
  const second = (t) => s.taxis.some((x) => x !== t && x.line.id === t.line.id && x.id < t.id)
  const works = (t) => !!t.driver && !t.off
  const isSenior = (d) => !!d && (d.cleanRuns ?? 0) >= SENIOR_CHECKINS
  const upMult = (t) => {
    const u = t.upgrades
    if (!u) return 1
    return 1 + (u.sound ? FLEET_UPGRADES.sound[u.sound - 1].bonus : 0) + (u.seats ? FLEET_UPGRADES.seats[u.seats - 1].bonus : 0) + (u.slogan ? 0.02 : 0)
  }
  const wearMult = (t) => (t.upgrades?.durability ? FLEET_UPGRADES.durability[t.upgrades.durability - 1].wearMult : 1)
  const breakMult = (t) => (t.upgrades?.durability ? FLEET_UPGRADES.durability[t.upgrades.durability - 1].breakMult : 1) * (isSenior(t.driver) ? SENIOR_BREAK_MULT : 1)
  const full = (t, hour, rules = null) => {
    const effHour = rules?.late && hour >= 21 ? 18 : hour
    const ruleMult = rules?.faster > 1 ? rules.faster : rules?.paint ? 1.1 : 1
    return checkIn({ length: t.line.length, skill: t.driver.skill, hour: effHour, second: second(t), worn: t.worn, senior: isSenior(t.driver), upgradeMult: upMult(t), ruleMult })
  }
  function rate(hour = 12, rules = null) { return s.taxis.reduce((n, t) => n + (works(t) ? full(t, hour, rules) * (1 - UPKEEP) : 0), 0) / (PERIOD / 60) }
  catchUp()
  const numbers = (d) => [d.skill, d.honesty, d.temper]
  const show = (t) => ({ ...t, upgrades: { ...t.upgrades }, number: s.taxis.indexOf(t) + 1, known: t.ridden >= RIDE, driver: t.driver && { ...t.driver, senior: isSenior(t.driver), shown: t.ridden >= RIDE ? numbers(t.driver) : t.driver.says }, second: second(t), tired: t.worn >= SERVICE.every })
  const gone = (t) => { const d = t.driver; t.driver = null; t.off = null; t.ridden = 0; if (s.event?.taxi === t.id) s.event = null; return d }
  const lineOk = (line, self = null) => (!cleanLine(line) ? 'No such line' : (line.trips ?? 0) < DRIVEN ? 'Drive it ' + (DRIVEN - (line.trips ?? 0)) + ' more times first' : s.taxis.filter((t) => t !== self && t.line.id === line.id).length >= 2 ? 'Two of yours are on it already' : '')

  function check(hour, news, { rules = null, serviceCut = 0 } = {}) {
    const rows = []
    let sum = 0, service = 0
    for (const t of s.taxis) {
      if (!t.driver || !t.worked) continue
      const due = 10 * round((full(t, hour, rules) * t.worked) / PERIOD / 10), d = t.driver
      // Somebody who is treated well keeps less for himself.
      let missing = 0
      if (random() < SHORT * (5 - d.honesty) * (1 - 0.25 * max(0, d.loyal))) missing = 10 * round((due * (0.2 + 0.3 * random())) / 10)
      t.worked = 0
      if (missing === 0 && !t.off) {
        const wasSenior = isSenior(d)
        d.cleanRuns = min(1e5, (d.cleanRuns ?? 0) + 1)
        if (d.cleanRuns % 4 === 0) {
          if (d.skill < 5) d.skill++
          if (d.loyal < 3) d.loyal++
        }
        if (!wasSenior && isSenior(d)) news.push({ type: 'senior', id: t.id, driver: d.name })
      }
      if (missing && !s.event) { s.event = { taxi: t.id, kind: 'short', left: OPEN, missing }; news.push({ type: 'event', event: fleet.event }) }
      const got = due - missing, net = got - round(got * UPKEEP)
      rows.push({ id: t.id, driver: d.name, due, got, net, missing, senior: isSenior(d) })
      sum += net
      t.earned += net
    }
    const cut = min(0.6, max(0, serviceCut + (rules?.repairCut ?? 0)))
    const svcPrice = 10 * round((SERVICE.price * (1 - cut)) / 10)
    // The service comes off the same money, never more than it brought.
    if (s.auto) for (const t of s.taxis) if (t.worn >= SERVICE.every && sum - service >= svcPrice) { service += svcPrice; t.worn = 0; t.earned = max(0, t.earned - svcPrice) }
    if (!rows.length) return
    s.earned += sum - service
    news.push({ type: 'checkin', rows, amount: sum - service, service })
  }
  function call(news, { rules = null } = {}) {
    const out = s.taxis.filter(works)
    if (!out.length || s.event) return
    const t = out[floor(random() * out.length) % out.length], d = t.driver
    const shield = !!rules?.shield
    const odds = [
      ['breakdown', (1 + (t.worn / SERVICE.every) * 2 + (5 - d.skill) * 0.4) * breakMult(t)],
      ['pound', 0.6 + (5 - d.skill) * 0.3 + (d.temper - 1) * 0.2],
      ['fight', shield ? 0 : (d.temper - 1) * 0.7 + 0.2],
      ['praise', (d.skill + d.honesty) * 0.22 + (5 - d.temper) * 0.15],
      ['shakedown', 0.45],
      ['harass', shield ? 0 : 0.35 + (d.temper - 1) * 0.18],
      ['charter', 0.35 + d.skill * 0.08],
      ['poach', d.skill >= 4 ? 0.25 : 0.05],
    ]
    let k = random() * odds.reduce((n, [, w]) => n + w, 0), kind = 'praise'
    for (const [name, w] of odds) if ((k -= w) <= 0) { kind = name; break }
    s.event = { taxi: t.id, kind, left: OPEN, missing: 0 }
    if (kind === 'breakdown') t.off = { kind, left: OPEN }
    if (kind === 'pound') t.off = { kind, left: 0 }
    news.push({ type: 'event', event: fleet.event })
  }

  const fleet = {
    may: (step) => (step >= ALL ? MOST : step >= FIRST ? 1 : 0),
    get taxis() { return s.taxis.map(show) }, get(id) { const t = byId(id); return t && show(t) },
    get permitted() { return s.permit }, get auto() { return s.auto }, set auto(on) { s.auto = !!on; save() }, get earned() { return s.earned }, get left() { return PERIOD - s.period },
    rate, save, lineOk,
    permit(step, wallet) {
      if (s.permit) return { ok: false, reason: 'owned' }
      if (step < ALL) return { ok: false, reason: 'rank' }
      if (!wallet.spend(LICENCE, 'Operating licence for a taxi fleet')) return { ok: false, reason: 'cash', price: LICENCE }
      s.permit = true
      save()
      return { ok: true, price: LICENCE }
    },
    buy(step, wallet, line) {
      const no = lineOk(line)
      if (s.taxis.length >= fleet.may(step)) return { ok: false, reason: 'rank' }
      if (s.taxis.length && !s.permit) return { ok: false, reason: 'permit' }
      if (no) return { ok: false, reason: 'line', why: no }
      if (!wallet.spend(TAXI_PRICE, 'A Vaya 16 for the fleet')) return { ok: false, reason: 'cash', price: TAXI_PRICE }
      const t = { id: ++s.made, line: cleanLine(line), driver: null, worked: 0, worn: 0, off: null, earned: 0, ridden: 0, upgrades: cleanUpgrades({}), checkedAt: 0 }
      s.taxis.push(t)
      save()
      return { ok: true, price: TAXI_PRICE, taxi: show(t) }
    },
    nextUpgrade(id, kind) {
      const t = byId(id), list = FLEET_UPGRADES[kind]
      if (!t || !list) return null
      return list[t.upgrades[kind]] ?? null
    },
    upgrade(id, kind, wallet) {
      const t = byId(id), next = fleet.nextUpgrade(id, kind)
      if (!t || !next) return { ok: false, reason: 'max' }
      if (!wallet?.spend?.(next.price, 'Fleet upgrade: ' + next.name)) return { ok: false, reason: 'cash', price: next.price }
      t.upgrades[kind]++
      save()
      return { ok: true, tier: t.upgrades[kind], item: next }
    },
    paintSlogan(id, slogan, wallet) {
      const t = byId(id)
      if (!t || !FLEET_SLOGANS.includes(slogan)) return { ok: false, reason: 'invalid' }
      if (t.upgrades.slogan === slogan) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(SLOGAN_PRICE, 'Fleet signwriter slogan')) return { ok: false, reason: 'cash', price: SLOGAN_PRICE }
      t.upgrades.slogan = slogan
      save()
      return { ok: true, slogan }
    },
    impounded() { return s.taxis.filter((t) => t.off?.kind === 'pound').map(show) },
    // Physical rescue/breakout of an impounded fleet taxi from the KSS Pound.
    rescued(id) {
      const t = byId(id)
      if (t?.off?.kind !== 'pound') return false
      t.off = null
      if (t.driver) t.driver.loyal = min(3, t.driver.loyal + 1)
      if (s.event?.taxi === id) s.event = null
      save()
      return true
    },
    // Ride-along spot check: catch a known dishonest driver skimming fares live.
    spotCheck(id, at = played()) {
      const t = byId(id)
      if (!t?.driver || t.ridden < RIDE || t.driver.honesty > 3) return null
      if (t.checkedAt && at - t.checkedAt < SKIM_CHECK_COOLDOWN) return null
      const recovered = 10 * round((400 + (4 - t.driver.honesty) * 350) / 10)
      t.checkedAt = whole(at, 1e9) || 1
      t.earned += recovered
      s.earned += recovered
      save()
      return { caught: true, id: t.id, driver: t.driver.name, honesty: t.driver.honesty, recovered }
    },
    resolveSkim(id, action) {
      const t = byId(id)
      if (!t?.driver) return null
      if (action === 'fire') { const name = fleet.dismiss(id); return { action: 'fire', name } }
      if (action === 'warn') { t.driver.honesty = min(5, t.driver.honesty + 1); t.driver.loyal = max(-1, t.driver.loyal - 1); save(); return { action: 'warn', honesty: t.driver.honesty } }
      t.driver.loyal = min(3, t.driver.loyal + 1); save(); return { action: 'forgive', loyal: t.driver.loyal }
    },
    sell(id, wallet) {
      const t = byId(id)
      if (!t || t.off?.kind === 'pound') return 0
      gone(t)
      s.taxis.splice(s.taxis.indexOf(t), 1)
      const n = 100 * round((TAXI_PRICE * max(0.25, BACK - (0.1 * t.worn) / SERVICE.every)) / 100)
      wallet.earn(n, 'Sold a Vaya 16')
      save()
      return n
    },
    move(id, line) { const t = byId(id), no = t ? lineOk(line, t) : 'No such taxi'; if (no || t.line.id === line.id) return no || 'He drives it already'; t.line = cleanLine(line); save(); return '' },
    applicants(day) {
      const busy = new Set(s.taxis.map((t) => t.driver?.name)), out = []
      for (let i = 0; out.length < 3 && i < 40; i++) {
        const name = NAMES[floor(mix(day, i) * NAMES.length)], n = (k) => mix(day * 7 + 3, i * 11 + k)
        if (busy.has(name) || out.some((d) => d.name === name)) continue
        // Two dice each: most people are in the middle.
        const real = [1, 2, 3].map((k) => 1 + floor((n(k) + n(k + 4)) * 2.5)), says = real.map((v, k) => min(5, max(1, k === 2 ? v - floor(n(k + 8) * 2.2) : v + floor(n(k + 8) * 2.6))))
        out.push({ name, skill: five(real[0]), honesty: five(real[1]), temper: five(real[2]), says, word: SAYS[floor(n(12) * SAYS.length)] })
      }
      return out
    },
    hire(id, day, i) {
      const t = byId(id), a = fleet.applicants(day)[i]
      if (!t || t.driver || !a) return null
      t.driver = { name: a.name, skill: a.skill, honesty: a.honesty, temper: a.temper, says: a.says, loyal: 0, cleanRuns: 0 }
      t.worked = 0; t.ridden = 0
      save()
      return a.name
    },
    dismiss(id) { const t = byId(id); if (!t?.driver) return null; const d = gone(t); save(); return d.name },
    service(id, wallet, { cut = 0 } = {}) {
      const t = byId(id), price = 10 * round((SERVICE.price * (1 - min(0.6, max(0, cut)))) / 10)
      if (!t || t.worn < 60 || !wallet.spend(price, 'Service for taxi ' + (s.taxis.indexOf(t) + 1))) return false
      t.worn = 0; save(); return true
    },
    // Out of the pound, long after the call.
    fetch(id, wallet) { const t = byId(id); if (t?.off?.kind !== 'pound' || !wallet.spend(COSTS.pound, 'The pound: a taxi')) return false; t.off = null; if (s.event?.taxi === id) s.event = null; save(); return true },
    // He came and towed it himself.
    towed(id) { const t = byId(id); if (t?.off?.kind !== 'breakdown') return false; t.off = null; t.worn = max(0, t.worn - SERVICE.every / 2); if (t.driver) t.driver.loyal = min(3, t.driver.loyal + 1); if (s.event?.taxi === id) s.event = null; save(); return true },
    ride(id, dt) {
      const t = byId(id)
      if (!t?.driver || t.ridden >= RIDE) return false
      t.ridden = min(RIDE, t.ridden + dt)
      if (t.ridden < RIDE) return false
      save()
      return true
    },

    // ---- the phone ----
    get event() { const e = s.event, t = e && byId(e.taxi); return t ? { ...e, driver: t.driver?.name ?? '', text: CALLS[e.kind](t, e), taxi: show(t) } : null },
    // [{ label, cost, can }] for what is on the phone. ctx: { dispatcher: he has the number }
    options({ dispatcher = false } = {}) {
      switch (s.event?.kind) {
        case 'breakdown': return [{ label: 'Send the mechanic', cost: COSTS.mechanic }, { label: 'I will tow you', cost: 0 }]
        case 'pound': return [{ label: 'Pay the pound', cost: COSTS.pound }, { label: 'A word with the dispatcher', cost: COSTS.word, can: dispatcher }]
        case 'short': return [{ label: 'I believe you', cost: 0 }, { label: 'Count again', cost: 0 }, { label: 'Leave the keys', cost: 0 }]
        case 'fight': return [{ label: 'It is our line', cost: 0 }, { label: 'Go home for today', cost: 0 }, { label: 'Pay the marshal', cost: COSTS.marshal }]
        case 'praise': return [{ label: 'Something extra for you', cost: COSTS.bonus }, { label: 'Well done', cost: 0 }]
        case 'shakedown': return [{ label: 'Pay KSS fine', cost: COSTS.shakedown }, { label: 'Cooldrink money', cost: COSTS.bribe }, { label: 'Word with dispatcher', cost: COSTS.word, can: dispatcher }]
        case 'harass': return [{ label: 'Hold the rank', cost: 0 }, { label: 'Pay rank levy', cost: COSTS.harass }, { label: 'Skip the shift', cost: 0 }]
        case 'charter': return [{ label: 'Take the charter', cost: 0 }, { label: 'Stay on the line', cost: 0 }]
        case 'poach': return [{ label: 'Match with a bonus', cost: COSTS.poachBonus }, { label: 'Appeal to loyalty', cost: 0 }, { label: 'Let him go', cost: 0 }]
        default: return []
      }
    },
    // The host has taken the money. → { said, pay, tension, tow, left }
    answer(i, ctx = {}) {
      const e = s.event, t = e && byId(e.taxi), o = fleet.options(ctx)[i]
      if (!t || !o || o.can === false) return null
      const d = t.driver, out = { said: '', pay: 0, tension: 0, tow: false, left: false }, love = (n) => { d.loyal = min(3, d.loyal + n) }
      s.event = null
      if (e.kind === 'breakdown') {
        if (i) { out.tow = true; out.said = 'Thank you, boss. We are all sitting on the kerb.' } else { t.off = null; out.said = 'He came, he hit it once, it runs.' }
      } else if (e.kind === 'pound') { t.off = null; out.said = i ? 'They say it was a mistake with the form. Eish.' : 'I have her back. She smells of the pound.' }
      else if (e.kind === 'short') {
        if (i === 0) { love(1); out.said = 'You are a good boss. Tomorrow is better.' }
        else if (i === 1) {
          // He is ashamed, or he is angry.
          if (d.temper >= 4 && random() < 0.35) { out.left = true; out.said = 'Count for yourself, then. The keys are at the rank.' }
          else { out.pay = e.missing; t.earned += e.missing; s.earned += e.missing; if (random() < 0.5) d.honesty = min(5, d.honesty + 1); d.loyal = max(-1, d.loyal - 1); out.said = 'Ah. It was under the mat.' }
        } else { out.left = true; out.said = 'Sharp. The keys are at the rank.' }
      } else if (e.kind === 'fight') {
        if (i === 0) { love(1); out.tension = 12; out.said = 'That is what I told him. He is still talking.' } else if (i === 1) { t.off = { kind: 'day', left: PERIOD }; out.said = 'I am going, I am going.' } else out.said = 'The marshal has moved him three taxis back.'
      } else if (e.kind === 'praise') { if (i === 0) love(1); out.said = i ? 'It is nothing, boss.' : 'Tonight the family eats chicken.' }
      else if (e.kind === 'shakedown') {
        if (i === 0) out.said = 'Ticket paid and stamped. Back on the line, boss.'
        else if (i === 1) {
          if (random() < 0.25) { t.off = { kind: 'pound', left: 0 }; out.said = 'Wrong officer for a cooldrink. She went to the pound.' }
          else out.said = 'Cooldrink worked. Officer waved us straight through.'
        } else out.said = 'One call from dispatch and the clipboard went away.'
      } else if (e.kind === 'harass') {
        if (i === 0) { love(1); out.tension = 10; out.said = 'We stood our ground. They backed off for now.' }
        else if (i === 1) out.said = 'Levy paid. The marshal cleared the bay for us.'
        else { t.off = { kind: 'day', left: round(PERIOD / 2) }; out.said = 'Parked it up until the heat cools off.' }
      } else if (e.kind === 'charter') {
        if (i === 0) { out.pay = COSTS.charterPay; t.earned += COSTS.charterPay; s.earned += COSTS.charterPay; t.worn += 1600; out.said = 'Big charter done. Cash is in the bag, tyres felt the miles.' }
        else out.said = 'Smart call, boss. Save the springs for the regular line.'
      } else if (e.kind === 'poach') {
        if (i === 0) { love(1); out.said = 'Now you are talking, boss. I am staying right here.' }
        else if (i === 1) {
          if (d.loyal >= 2 || random() < 0.55) { love(1); out.said = 'You always treated me fair. I told him no.' }
          else { out.left = true; out.said = 'Sorry boss, the other rank pays better. Keys are with the marshal.' }
        } else { out.left = true; out.said = 'No hard feelings, boss. Keys are at the rank.' }
      }
      if (out.left) gone(t)
      save()
      return out
    },

    tick(dt, { hour = 12, rules = null, serviceCut = 0 } = {}) {
      const news = []
      if (away) { s.earned += away.amount; news.push(away); away = null; save() }
      if (!(dt > 0) || !s.taxis.length) return news
      dt = min(dt, 30)
      for (const t of s.taxis) {
        // The pound keeps it until somebody pays or rescues it physically.
        if (t.off && t.off.kind !== 'pound' && (t.off.left -= dt) <= 0) { news.push({ type: 'back', id: t.id, driver: t.driver?.name, kind: t.off.kind }); t.off = null }
        if (works(t)) { t.worked = min(PERIOD, t.worked + dt); t.worn += dt * wearMult(t) }
      }
      // Nobody answered: he took it for a yes, or he is annoyed.
      if (s.event && (s.event.left -= dt) <= 0) { const t = byId(s.event.taxi); if (t?.driver && s.event.kind !== 'praise' && s.event.kind !== 'charter') t.driver.loyal = max(-1, t.driver.loyal - 1); s.event = null }
      if ((s.next -= dt) <= 0) { s.next = round(EVERY * max(1, 4 / max(1, s.taxis.filter(works).length)) * (0.7 + 0.6 * random())); call(news, { rules }) }
      if ((s.period += dt) >= PERIOD) { s.period = 0; check(hour, news, { rules, serviceCut }) }
      if ((since += dt) > 20 || news.length) save()
      return news
    },
  }
  return fleet
}
