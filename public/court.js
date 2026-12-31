// What an arrest costs besides money: the cells, the pound, a day in court and what the magistrate makes of it. Pure
// logic: courtlife.js puts it in the city, garage and start menu ask it which car stands in the pound.
//
//   const court = createCourt(storage, { random })          hours everywhere: the calendar's, counted from its first day
//   court.mode                 'full', or 'light': a fine at the roadside for everything, as it used to be. Set it to change
//   court.book({ stars, hours, vehicle, cars, value, place, officer, at, raid, twice })   he is caught. null: a fine at the
//                              roadside will do. cars: how many cars he could still drive without this one. at: the id of the
//                              court. twice: he tried to buy his way out, and everything costs double. lent: not his car, so it goes back to its owner
//   court.booked               he is in the cell and has not answered yet (kept, whatever happens to the game)
//   court.choices({ cash, fronts })   the ways out of the cell: [{ id, label, text, price, hours, can, why }], four of them,
//                              and one is always free
//   court.settle(id, hours)    he took one of them, and it is paid: { hours, date, crowded }
//   court.case                 the case on the roll or null: { stars, counts, due, court, lawyer, raid, place, officer, moved }
//   court.phase(hours)         'none' | 'later' | 'open' (the doors are open) | 'late' | 'closed'
//   court.tick(hours)          'evening' | 'morning' | 'missed' | 'service' once each, else null
//   court.limit(hours, h)      how many of h hours may be skipped without sleeping through the hearing
//   court.move(hours)          the hearing is put off, once a case
//   court.weigh(facts, plea)   { score, parts: [[why, points]] }: see weigh() below
//   court.hear(facts, plea, hours)    the verdict: { id, score, parts, fine, docket, title }; the case is closed
//   court.warrant              he did not turn up: a chase opens at WARRANT stars until he hands himself in or is caught
//   court.handIn(hours)        he walks in by himself: the case is heard there and then
//   court.double               a suspended sentence hangs over him: the next booking costs twice as much
//   court.service              { left, until } deliveries for the community, or null;   court.served() one is done
//   court.pound                [{ vehicle, since, value, out }];   court.holds(vehicle);   court.fee(vehicle, hours)
//   court.impound(vehicle, value, hours, court)   taken without an arrest
//   court.release(vehicle), court.breakOut(vehicle), court.breakOver(won, hours)
//   court.flee(stars, vehicle), court.fled, court.forgive()   he left the city in the middle of a chase
const { max, min, floor, ceil, round } = Math

export const COURT_KEY = 'need-for-kassie:court:1'
export const SPOT = 2 // up to this many stars it stays a fine at the roadside
export const IMPOUND = 6 // from this many the car goes to the pound
export const WARRANT = 3 // stars a chase opens at when he did not turn up
export const BAIL = { base: 1500, star: 900, share: 0.02 }
export const LAWYER = { price: 4000, hours: 3 }
export const SIT = 8, CROWDED = 2, REST = 24 // hours in the cell; when he sat there within the last REST hours the cells are full
export const DATE = { days: 2, hour: 9, open: 1.5, late: 1.5, near: 24 } // days ahead; the doors open so long before, and stay open so long after
export const MOVE = 1500 // what it costs to have the case moved
export const POUND = { base: 2500, share: 0.08, day: 600, days: 10 }
export const FINE = { least: 1500, share: 0.05 }
export const SERVICE = { jobs: 3, hours: 72 }
export const DOUBLE = 240 // hours that a suspended sentence hangs over him
export const NIGHT = [20, 4.5] // the hours between which nobody but two patrols is at the pound
export const MAX_CARDS = 2
export const PROSECUTOR_PRICE = 12000
export const POUND_BRIBE_SHARE = 0.45
export const POUND_TOW_FEE = 1500
export const LURE_SECONDS = 12
export const TOW_VEHICLES = [3, 8, 16, 19] // bakkies / utility trucks for tow-truck bluff
export const POUND_APPROACHES = {
  stealth: { id: 'stealth', label: 'Night Stealth Cut', desc: 'Cut the gate lock at night; hoot or drop a flare to lure patrolling guards away for 12 s.' },
  bribe: { id: 'bribe', label: 'Daytime Guard Bribe', desc: 'Slip the yard guard 45% of the fee in cash. Releases quietly, but adds IPID Watch risk.' },
  tow: { id: 'tow', label: 'Tow-Truck Bluff', desc: 'Roll up in a bakkie/tow rig with R1 500 transfer paperwork and bluff the gate clerk.' },
}
export const DEFENCE_CARDS = [
  { id: 'hero_letters', label: 'Hero Reference Letters', line: 'Character witness letters from people you saved', desc: 'Leverage your street Hero rank (+9 to +15 points with the magistrate).' },
  { id: 'mokoena_word', label: 'Mokoena Quiet Word', line: 'A quiet word from Captain Mokoena', desc: 'Call in a Blue-Side favour (+12 to +22 points, costs +10 KSS suspicion).' },
  { id: 'missing_evidence', label: 'Challenge Missing Evidence', line: 'Defence challenged gaps on the KSS case board', desc: '+4 points per empty corner on the KSS investigation corkboard (up to +24).' },
  { id: 'bent_prosecutor', label: 'Bent Prosecutor Bribe', line: 'Prosecutor misplaced half the docket pages', desc: 'R12 000 to your Level-4 bent prosecutor (+22 points, raises IPID Watch).' },
]
export const PARCEL_RULES = {
  soup: { id: 'soup', label: 'Soup pot spill limit', maxFaults: 3, decelLimit: 9.5, timeScale: 1, desc: 'Hard braking or knocks spill the soup pots (max 3 jolts).' },
  medicine: { id: 'medicine', label: 'Strict cool-box timer', maxFaults: 0, timeScale: 0.72, desc: 'Cool box on ice — strict delivery timer.' },
  shoes: { id: 'shoes', label: 'Speed cap 65 km/h', maxSpeed: 18.1, maxOverSec: 3.5, timeScale: 1, desc: 'Keep under 65 km/h so the shoe boxes stay upright.' },
  blankets: { id: 'blankets', label: 'Clinic closing time', maxFaults: 0, timeScale: 0.82, desc: 'Clinic closes strictly on the dot.' },
  wheelchair: { id: 'wheelchair', label: 'Fragile frame', maxFaults: 2, timeScale: 1, desc: 'Repaired wheelchair — 2 impacts bend the frame.' },
  books: { id: 'books', label: 'Stacked library boxes', maxFaults: 4, decelLimit: 11, timeScale: 1, desc: 'Smooth braking — 4 hard jolts tip the book boxes.' },
}
const WEEK = 24 * 7

export const COURTS = [
  { id: 'johannesburg', name: 'Johannesburg Magistrate’s Court', at: [-26.2057, 28.0342] },
  { id: 'soweto', name: 'Protea Magistrate’s Court', at: [-26.2776, 27.8486] },
  { id: 'randburg', name: 'Randburg Magistrate’s Court', at: [-26.0935, 28.0064] },
  { id: 'germiston', name: 'Germiston Magistrate’s Court', at: [-26.2189, 28.1683] },
  { id: 'pretoria', name: 'Pretoria Magistrate’s Court', at: [-25.7472, 28.1846] },
]
// Where the cars stand that the KSS has taken.
export const YARDS = [
  { id: 'south', name: 'KSS pound, Selby', at: [-26.2222, 28.0353] },
  { id: 'north', name: 'KSS pound, Pretoria West', at: [-25.7492, 28.1602] },
]
export const yardOf = (court) => (court === 'pretoria' ? 'north' : 'south')
export const PLEAS = [
  { id: 'guilty', label: 'Guilty, and sorry', text: '+12. But nobody who says that walks out without anything' },
  { id: 'silent', label: 'Say nothing', text: 'It goes by what is on the table' },
  { id: 'not', label: 'Not guilty', text: 'With Mr Seabi beside you it is even money: +20 or −15. Alone it is one in four' },
]
export const VERDICTS = [
  { id: 'dismissed', from: 75, title: 'Dismissed', text: 'The case is thrown out, and part of the docket with it', docket: -60 },
  { id: 'fine', from: 50, title: 'Fined', text: 'A fine, and what the arrest put on the docket stays there', docket: 0 },
  { id: 'service', from: 32, title: 'Community service', text: 'Three deliveries for people who need them, and a good part of the docket is struck out', docket: -120 },
  { id: 'suspended', from: -Infinity, title: 'Suspended sentence', text: 'You go home. The next time they book you, everything costs double', docket: 0 },
]
const round50 = (n) => round(n / 50) * 50
const num = (v, d = 0, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? min(hi, max(lo, v)) : d)
const whole = (v, hi = 1e6) => floor(num(v, 0, 0, hi))
const word = (v, n = 60) => (typeof v === 'string' ? v.slice(0, n) : '')

export const bail = (stars, cash = 0, times = 1) => round50(BAIL.base + BAIL.star * stars + BAIL.share * max(0, cash)) * times
export const nightAt = (hour) => hour >= NIGHT[0] || hour < NIGHT[1]
export const verdictOf = (score) => VERDICTS.find((v) => score >= v.from)

export function parcelRule(parcel) {
  if (!parcel) return PARCEL_RULES.blankets
  if (parcel.id && PARCEL_RULES[parcel.id]) return PARCEL_RULES[parcel.id]
  const name = String(parcel.name ?? '').toLowerCase()
  if (/soup/.test(name)) return PARCEL_RULES.soup
  if (/medicine/.test(name)) return PARCEL_RULES.medicine
  if (/shoe/.test(name)) return PARCEL_RULES.shoes
  if (/wheelchair/.test(name)) return PARCEL_RULES.wheelchair
  if (/library|book/.test(name)) return PARCEL_RULES.books
  return PARCEL_RULES.blankets
}

export function createParcelTracker(parcel) {
  const rule = parcelRule(parcel)
  let prevSpeed = null, faults = 0, overSec = 0, joltCool = 0, failed = false, reason = ''
  return {
    rule,
    get faults() { return faults },
    get overSec() { return overSec },
    get failed() { return failed },
    get reason() { return reason },
    get integrity() {
      if (rule.maxFaults > 0) return max(0, 1 - faults / rule.maxFaults)
      if (rule.maxSpeed > 0) return max(0, 1 - overSec / rule.maxOverSec)
      return 1
    },
    step(dt, { speed = 0, knocks = 0 } = {}) {
      dt = max(0, min(0.5, +dt || 0))
      if (failed) return { ok: false, warn: false, failed: true, reason, faults, overSec, integrity: 0, meta: reason }
      let warn = false
      if (joltCool > 0) joltCool = max(0, joltCool - dt)
      if (rule.decelLimit && prevSpeed !== null && dt > 0) {
        const decel = (prevSpeed - speed) / max(dt, 0.016)
        if (decel > rule.decelLimit && prevSpeed > 6 && joltCool <= 0) {
          faults++
          joltCool = 0.8
          warn = true
        }
      }
      if (knocks > 0 && rule.maxFaults > 0) {
        faults += knocks
        warn = true
      }
      if (rule.maxFaults > 0 && faults >= rule.maxFaults) {
        failed = true
        reason = rule.id === 'soup' ? 'The soup pots spilled across the back seat' : rule.id === 'wheelchair' ? 'The repaired wheelchair frame bent' : 'The stacked boxes tipped over'
      }
      if (rule.maxSpeed > 0) {
        if (speed > rule.maxSpeed) {
          overSec += dt
          warn = true
          if (overSec >= rule.maxOverSec) {
            failed = true
            reason = 'Too fast! Over 65 km/h ruined the school shoe delivery'
          }
        } else overSec = max(0, overSec - dt * 0.25)
      }
      prevSpeed = speed
      const meta = rule.id === 'soup' ? `Soup pots: ${faults}/${rule.maxFaults} jolts`
        : rule.id === 'shoes' ? `Speed cap 65 km/h${speed > rule.maxSpeed ? ' · SLOW DOWN!' : ''}`
        : rule.id === 'wheelchair' ? `Frame care: ${faults}/${rule.maxFaults} knocks`
        : rule.id === 'books' ? `Boxes: ${faults}/${rule.maxFaults} jolts`
        : rule.label
      return { ok: !failed, warn, failed, reason, faults, maxFaults: rule.maxFaults ?? 0, overSec, integrity: rule.maxFaults > 0 ? max(0, 1 - faults / rule.maxFaults) : rule.maxSpeed > 0 ? max(0, 1 - overSec / rule.maxOverSec) : 1, meta }
    },
  }
}

export function availableCards(f = {}) {
  const hero = whole(f.hero, 4)
  const blueJoined = !!f.blueJoined
  const blueRank = whole(f.blueRank, 5)
  const blueSuspicion = num(f.blueSuspicion, 0, 0, 100)
  const emptyCorners = whole(f.emptyCorners, 6)
  const prosecutorContact = !!f.prosecutorContact
  const cash = num(f.cash, 0, 0, 1e12)
  const price = num(f.prosecutorPrice, PROSECUTOR_PRICE, 0, 1e9)
  return DEFENCE_CARDS.map((card) => {
    if (card.id === 'hero_letters') {
      const bonus = hero >= 3 ? 15 : hero > 0 ? 6 + 3 * hero : 0
      return { ...card, bonus, cost: 0, can: hero >= 1, why: hero >= 1 ? '' : 'Stop street crimes to earn Hero rank first', effects: {} }
    }
    if (card.id === 'mokoena_word') {
      const bonus = blueJoined ? 12 + 2 * blueRank : 0
      const can = blueJoined && blueSuspicion < 75
      const why = !blueJoined ? 'Requires KSS Blue Side' : blueSuspicion >= 75 ? 'Captain Mokoena is too suspicious right now' : ''
      return { ...card, bonus, cost: 0, can, why, effects: { suspicion: 10 } }
    }
    if (card.id === 'missing_evidence') {
      const bonus = 4 * emptyCorners
      return { ...card, bonus, cost: 0, can: emptyCorners >= 1, why: emptyCorners >= 1 ? '' : 'The KSS case board has no empty corners', effects: {} }
    }
    const can = prosecutorContact && cash >= price
    const why = !prosecutorContact ? 'Requires Bent Prosecutor contact (Level 4)' : cash < price ? 'Need ' + price + ' cash' : ''
    return { ...card, bonus: 22, cost: price, can, why, effects: { bribeCost: price, ipid: 18 } }
  })
}

// What the magistrate sees, in points out of a hundred. facts: { lawyer, stars, counts, early (hours before nine, below
// zero when late), handed (he came by himself after he had missed it), docket (0 to 5), shootings, damage (0 to 1), blood
// ('sober' | 'tipsy' | 'drunk'), priors, hero (street crimes stopped, as a rank), raid, cards, emptyCorners, blueJoined,
// blueRank, blueSuspicion, prosecutorContact, immunity }.
export function weigh(f, plea = 'silent', luck = 0.5) {
  const parts = [], add = (why, n) => { if (n) parts.push([why, round(n)]) }
  add('What anybody starts with', 50)
  add('Mr Seabi speaks for you', f.lawyer ? 20 : 0)
  if (f.handed) add('You came back by yourself, late', -15)
  else add(f.early >= 0 ? 'On time' : 'Late', f.early >= 0 ? 8 : -12)
  add(f.blood === 'drunk' ? 'Drunk before the bench' : f.blood === 'tipsy' ? 'He can smell it from up there' : 'Sober', f.blood === 'drunk' ? -30 : f.blood === 'tipsy' ? -10 : 5)
  const wreck = num(f.damage, 0, 0, 1)
  add(wreck < 0.15 ? 'The car outside is in order' : 'The car outside is evidence', wreck < 0.15 ? 7 : wreck > 0.5 ? -10 : 0)
  add('How big the chase was', -4 * max(0, whole(f.stars, 8) - 3))
  add('More than one arrest on the same roll', -6 * min(3, max(0, whole(f.counts) - 1)))
  add('What the docket says', -4 * whole(f.docket, 5))
  add('Shots fired', f.shootings > 0 ? -12 : 0)
  add('He has seen you before', -4 * whole(f.priors, 4))
  add('People you helped wrote letters', 3 * whole(f.hero, 4))
  add('Found behind a cordon', f.raid ? -10 : 0)
  const playedCards = []
  const effects = { suspicion: 0, ipid: 0, bribeCost: 0 }
  if (Array.isArray(f.cards) && f.cards.length) {
    const avail = new Map(availableCards(f).map((c) => [c.id, c]))
    const chosen = [...new Set(f.cards)].slice(0, MAX_CARDS)
    for (const id of chosen) {
      const card = avail.get(id)
      if (!card?.can) continue
      add(card.line, card.bonus)
      playedCards.push(card.id)
      effects.suspicion += card.effects.suspicion ?? 0
      effects.ipid += card.effects.ipid ?? 0
      effects.bribeCost += card.effects.bribeCost ?? 0
    }
  }
  if (f.immunity || plea === 'immunity') add('Minister’s phone call (immunity)', 100)
  if (plea === 'guilty') add('You said sorry', 12)
  if (plea === 'not') { const won = luck < (f.lawyer ? 0.5 : 0.25); add(won ? 'He believes you' : 'He does not believe you', won ? 20 : -15) }
  return { score: max(0, min(100, parts.reduce((n, [, k]) => n + k, 0))), parts, playedCards, effects }
}

const blankRecord = () => ({ booked: 0, sat: 0, broke: 0, dismissed: 0, fine: 0, service: 0, suspended: 0, missed: 0 })
function readCase(c) {
  if (!c || !Number.isFinite(c.due)) return null
  return { stars: max(1, whole(c.stars, 8)), counts: max(1, whole(c.counts, 99)), due: c.due, court: COURTS.some((x) => x.id === c.court) ? c.court : COURTS[0].id, lawyer: c.lawyer === true, raid: c.raid === true, place: word(c.place), officer: word(c.officer), moved: c.moved === true, told: whole(c.told, 3) }
}
function readBooked(b) {
  if (!b || !Number.isFinite(b.at)) return null
  return { stars: whole(b.stars, 8), at: b.at, vehicle: whole(b.vehicle, 99), pound: b.pound === true, last: b.last === true, value: whole(b.value, 1e9), place: word(b.place), officer: word(b.officer), court: COURTS.some((x) => x.id === b.court) ? b.court : COURTS[0].id, raid: b.raid === true, warrant: b.warrant === true, double: b.double === true, fled: b.fled === true }
}

export function createCourt(storage, { random = Math.random } = {}) {
  const s = { mode: 'full', booked: null, case: null, pound: [], double: 0, warrant: false, service: null, satAt: null, fled: null, shots: 0, immunity: 0, record: blankRecord() }
  try {
    const v = JSON.parse(storage?.getItem(COURT_KEY) ?? 'null')
    if (v && typeof v === 'object') {
      s.mode = v.mode === 'light' ? 'light' : 'full'
      s.booked = readBooked(v.booked)
      s.case = readCase(v.case)
      const seen = new Set()
      s.pound = (Array.isArray(v.pound) ? v.pound : []).filter((p) => p && Number.isInteger(p.vehicle) && p.vehicle >= 0 && Number.isFinite(p.since) && !seen.has(p.vehicle) && seen.add(p.vehicle)).slice(0, 40).map((p) => ({ vehicle: p.vehicle, since: p.since, value: whole(p.value, 1e9), times: p.times === 2 ? 2 : 1, yard: YARDS.some((y) => y.id === p.yard) ? p.yard : YARDS[0].id, out: false }))
      s.double = num(v.double)
      s.shots = whole(v.shots)
      s.immunity = whole(v.immunity, 9)
      s.warrant = v.warrant === true && !!s.case
      if (v.service && whole(v.service.left)) s.service = { left: whole(v.service.left, SERVICE.jobs), until: num(v.service.until) }
      s.satAt = Number.isFinite(v.satAt) ? v.satAt : null
      if (v.fled && whole(v.fled.stars, 8)) s.fled = { stars: whole(v.fled.stars, 8), vehicle: whole(v.fled.vehicle, 99) }
      for (const k in s.record) s.record[k] = whole(v.record?.[k])
    }
  } catch {}
  const save = () => { try { storage?.setItem(COURT_KEY, JSON.stringify({ v: 1, ...s })) } catch {} }
  const held = (vehicle) => s.pound.find((p) => p.vehicle === vehicle) ?? null
  const dateFrom = (hours) => (floor(hours / 24) + DATE.days) * 24 + DATE.hour
  const crowded = (hours) => s.satAt !== null && hours >= s.satAt && hours - s.satAt < REST
  // Only the shootings since he last stood there count: he has been judged for the others. facts.shots: all of them ever.
  const table = (f) => ({ ...f, lawyer: s.case?.lawyer, stars: s.case?.stars, counts: s.case?.counts, raid: s.case?.raid, handed: s.warrant, priors: court.priors, shootings: max(0, whole(f.shots) - s.shots) })
  const times = () => (s.booked?.double ? 2 : 1)

  const court = {
    get mode() { return s.mode },
    // The easy way lets everything go that was still open: nobody has to buy a car back from rules he has turned off.
    set mode(m) {
      s.mode = m === 'light' ? 'light' : 'full'
      if (s.mode === 'light') Object.assign(s, { booked: null, case: null, pound: [], double: 0, warrant: false, service: null, fled: null })
      save()
    },
    get booked() { return s.booked },
    get case() { return s.case },
    get warrant() { return s.warrant },
    get service() { return s.service },
    get pound() { return s.pound },
    get record() { return { ...s.record } },
    get priors() { return s.record.fine + s.record.service + s.record.suspended },
    get fled() { return s.fled },
    get immunity() { return s.immunity },
    grantImmunity(uses = 1) { s.immunity = min(9, s.immunity + whole(uses, 9)); save(); return s.immunity },
    useImmunity() { if (s.immunity <= 0) return false; s.immunity--; save(); return true },
    double: (hours) => s.double > hours && s.double - hours <= DOUBLE,

    book({ stars, hours, vehicle = 0, cars = 0, value = 0, place = '', officer = '', at = COURTS[0].id, raid = false, twice = false, lent = false, fled = false }) {
      const n = ceil(num(stars, 0, 0, 8))
      if (s.mode === 'light' || (n <= SPOT && !raid && !s.warrant)) return null
      const takes = n >= IMPOUND && !lent && !s.pound.length // one car at a time: somebody who is caught twice a day would have nothing left
      s.booked = { stars: max(n, 1), at: hours, vehicle, pound: takes && cars > 0, last: takes && !(cars > 0), value: whole(value, 1e9), place: word(place), officer: word(officer), court: at, raid, warrant: s.warrant, double: twice || court.double(hours), fled }
      s.warrant = false
      s.record.booked++
      save()
      return s.booked
    },
    choices({ cash = 0, fronts = 0, hours = s.booked?.at ?? 0 } = {}) {
      const b = s.booked
      if (!b) return []
      const out = !!s.case && !b.warrant, half = (n, yes) => (yes ? round50(n / 2) : n) // one roll, one bail: what is already paid counts
      const price = half(bail(b.stars, cash, times()), out), seabi = half(LAWYER.price * times(), out && s.case.lawyer), wait = crowded(hours) ? CROWDED : SIT
      const pays = (n) => (cash >= n ? '' : 'You do not have that on you')
      return [
        { id: 'bail', label: 'Pay bail', text: out ? 'You are out on bail already, so it is half. Out of the door now' : 'Out of the door now. The case goes on', price, hours: 0, can: cash >= price, why: pays(price) },
        { id: 'lawyer', label: 'Phone Mr Seabi', text: (out && s.case.lawyer ? 'He is on your case already, so it is half. ' : '') + 'He has you out in ' + LAWYER.hours + ' hours and speaks for you in court: +20 with the magistrate', price: seabi, hours: LAWYER.hours, can: cash >= seabi, why: pays(seabi) },
        { id: 'sit', label: 'Sit it out', text: crowded(hours) ? 'You were here yesterday and the cells are full. They want the bench back in ' + CROWDED + ' hours' : 'The bench is hard and the tea is cold. Nothing to pay', price: 0, hours: wait, can: true, why: '' },
        { id: 'front', label: 'Give them a front', text: 'Tell them where a network keeps its things. Free at once, and that network will know who talked', price: 0, hours: 0, can: fronts > 0, why: fronts > 0 ? '' : 'You know of no front. They show themselves when you drive past one' },
      ]
    },
    settle(id, hours) {
      const b = s.booked
      if (!b || !['bail', 'lawyer', 'sit', 'front'].includes(id)) return null
      const full = crowded(hours), wait = id === 'sit' ? (full ? CROWDED : SIT) : id === 'lawyer' ? LAWYER.hours : 0, out = hours + wait
      if (id === 'sit') { s.satAt = out; s.record.sat++ }
      const old = s.case
      // One roll for everything that is still open. A hearing he could not have reached from the cell is put off.
      s.case = { stars: max(b.stars, old?.stars ?? 0), counts: (old?.counts ?? 0) + 1, due: old && !b.warrant && old.due - out > DATE.near ? old.due : dateFrom(out), court: old?.court ?? b.court, lawyer: id === 'lawyer' || !!old?.lawyer, raid: b.raid || !!old?.raid, place: b.place, officer: b.officer, moved: false, told: 0 }
      if (b.pound && !held(b.vehicle)) s.pound.push({ vehicle: b.vehicle, since: out, value: b.value, times: times(), yard: yardOf(b.court), out: false })
      if (b.double) s.double = 0
      s.booked = null
      save()
      return { hours: wait, crowded: full && id === 'sit', date: s.case.due, pound: b.pound }
    },

    phase(hours) {
      const c = s.case
      if (!c) return 'none'
      if (s.warrant) return 'closed'
      return hours < c.due - DATE.open ? 'later' : hours <= c.due ? 'open' : hours <= c.due + DATE.late ? 'late' : 'closed'
    },
    tick(hours) {
      const c = s.case, tell = (k, what) => { c.told = k; save(); return what }
      if (s.double && !court.double(hours)) { s.double = 0; save() }
      if (s.service && hours >= s.service.until) { s.service = null; s.double = hours + DOUBLE; save(); return 'service' }
      if (!c || s.warrant || s.booked) return null
      // A calendar set back (a restored save) does not put the date out of reach.
      if (c.due - hours > WEEK) { c.due = dateFrom(hours); save() }
      if (hours > c.due + DATE.late) { s.warrant = true; s.record.missed++; return tell(3, 'missed') }
      if (c.told < 2 && hours >= c.due - 3) return tell(2, 'morning')
      if (c.told < 1 && hours >= c.due - 15) return tell(1, 'evening')
      return null
    },
    limit(hours, h) {
      const c = s.case
      if (!(h > 0) || !c || s.warrant || s.booked) return h
      const doors = c.due - DATE.open
      if (hours < doors - 1e-6) return min(h, doors - hours)
      return hours <= c.due + DATE.late ? 0 : h
    },
    move(hours) {
      const c = s.case
      if (!c || c.moved || s.warrant || hours > c.due + DATE.late) return false
      c.due += 24
      c.moved = true
      c.told = 0
      save()
      return true
    },
    // What the page shows before he goes in: no plea, no luck.
    weigh: (facts, plea = 'silent') => weigh(table(facts), plea),
    cards: (facts) => availableCards(table(facts)),
    hear(facts, plea, hours) {
      const c = s.case
      if (!c) return null
      const useImm = (plea === 'immunity' || facts.immunity) && s.immunity > 0
      const { score, parts, playedCards, effects } = weigh({ ...table(facts), early: c.due - hours, immunity: useImm }, plea, random())
      let v = useImm ? VERDICTS[0] : verdictOf(score)
      if (useImm) s.immunity = max(0, s.immunity - 1)
      // Who says he did it is not told that he did not. And nobody carries parcels twice at once.
      if (!useImm && v.id === 'dismissed' && plea === 'guilty') v = VERDICTS[1]
      if (!useImm && v.id === 'service' && s.service) v = VERDICTS[1]
      s.record[v.id]++
      s.shots = max(s.shots, whole(facts.shots))
      s.case = null
      s.warrant = false
      if (v.id === 'service') s.service = { left: SERVICE.jobs, until: hours + SERVICE.hours }
      if (v.id === 'suspended') s.double = hours + DOUBLE
      save()
      return { ...v, score, parts, cards: playedCards, effects, immunityUsed: useImm, fine: v.id === 'fine' ? round50(max(FINE.least, FINE.share * max(0, num(facts.cash)))) : 0 }
    },
    served() {
      if (!s.service) return null
      const left = --s.service.left
      if (left <= 0) s.service = null
      save()
      return { left: max(0, left), done: left <= 0 }
    },

    holds: (vehicle) => !!held(vehicle),
    fee(vehicle, hours) {
      const p = held(vehicle)
      return p ? round50(POUND.base + POUND.share * p.value + POUND.day * min(POUND.days, max(0, floor((hours - p.since) / 24)))) * p.times : 0
    },
    release(vehicle) {
      const n = s.pound.length
      s.pound = s.pound.filter((p) => p.vehicle !== vehicle)
      if (n !== s.pound.length) save()
      return n !== s.pound.length
    },
    // Taken without an arrest: the third time he is stopped without a licence (gantry.js).
    impound(vehicle, value, hours, at = COURTS[0].id) {
      if (s.mode === 'light' || s.pound.length) return false
      s.pound.push({ vehicle, since: hours, value: whole(value, 1e9), times: 1, yard: yardOf(at), out: false })
      save()
      return true
    },
    // Out of the gate without paying. It is his again when he has shaken them off; until then the pound still has it, on
    // paper and in the save.
    breakOut(vehicle) { const p = held(vehicle); if (p) p.out = true; return !!p },
    get running() { return s.pound.find((p) => p.out)?.vehicle ?? null },
    breakOver(won) {
      const p = s.pound.find((x) => x.out)
      if (!p) return null
      if (won) { s.record.broke++; court.release(p.vehicle) } else p.out = false
      save()
      return p.vehicle
    },
    // Approach 2: Daytime Guard Bribe (45% of pound fee, adds IPID Watch risk, undercover sting chance).
    bribeRelease(vehicle, hours, { ipid = 0, random: rnd = random } = {}) {
      const p = held(vehicle)
      if (!p) return { ok: false, reason: 'none', price: 0, ipidGain: 0 }
      if (nightAt(hours % 24)) return { ok: false, reason: 'night', price: 0, ipidGain: 0 }
      const price = max(1000, round50(court.fee(vehicle, hours) * POUND_BRIBE_SHARE))
      const stingChance = min(0.45, 0.08 + max(0, num(ipid, 0, 0, 100) - 30) * 0.005)
      if (rnd() < stingChance) return { ok: false, outcome: 'sting', price: 0, ipidGain: 20, stars: 3 }
      court.release(vehicle)
      return { ok: true, outcome: 'released', price, ipidGain: 15, vehicle }
    },
    // Approach 3: Tow-Truck Bluff (higher odds in a bakkie/utility rig; failure triggers 3-star chase).
    towBluff(vehicle, { vehicleDriving = 0, hasTowDisguise = false, random: rnd = random } = {}) {
      const p = held(vehicle)
      if (!p) return { ok: false, reason: 'none', price: 0, isTow: false }
      const isTow = !!hasTowDisguise || TOW_VEHICLES.includes(vehicleDriving)
      const chance = isTow ? 0.85 : 0.55
      if (rnd() < chance) {
        s.record.broke++
        court.release(vehicle)
        return { ok: true, outcome: 'bluffed', price: POUND_TOW_FEE, isTow, vehicle }
      }
      return { ok: false, outcome: 'busted', price: 0, stars: 3, isTow, vehicle }
    },

    flee(stars, vehicle) { if (s.mode === 'full' && stars >= 1) { s.fled = { stars: ceil(min(8, stars)), vehicle }; save() } },
    forgive() { if (s.fled) { s.fled = null; save() } },
    save,
  }
  return court
}

// Which of his cars stands in the pound, for the garage, which has no city round it.
export const impounded = (storage, vehicle) => createCourt(storage).holds(vehicle)
