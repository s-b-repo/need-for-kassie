// Arrests with consequences in the open city: the cell, the pound, the day in court and what the magistrate gives him to
// do. The rules and the prices are in court.js, the words in courtwords.js; this is where they get hold of the world.
//
//   life.court            the rules (court.js)
//   life.left()           free roam is being left: with stars on he is remembered
//   life.leaving(go)      true when he has to be told something first; go() leaves after all
//   life.raid(stars)      the next arrest comes out of a dawn raid (caselife.js)
//   life.tow()            the car he sits in goes to the pound without an arrest: its name, or ''
//
// A story drive and a race online keep the fine at the roadside.
import { createCourt, COURTS, YARDS, PLEAS, POUND, WARRANT, MOVE, DATE, SPOT, MAX_CARDS, POUND_BRIBE_SHARE, POUND_TOW_FEE, LURE_SECONDS, TOW_VEHICLES, nightAt, availableCards, createParcelTracker, parcelRule } from './court.js'
import { createDoors } from './lawdoors.js'
import { cellLine, hearingScene, pick, PARCELS, EVENING, MORNING, MISSED } from './courtwords.js'
import { fullName } from './kssfaces.js'
import { buildUnit } from './units3d.js'

const { hypot, sin, cos, max, min, round, floor, ceil } = Math
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const BLUE = '#6aa8ff', RED = '#ff7261'
const CUT = 9 // seconds on the lock of the pound
const SEES = { far: 42, near: 9, wide: 0.55 } // a patrol at the pound: metres ahead of it, metres all round, and the half angle
const NOMINAL = 180000 // what a car that was won is worth to the pound, which has to write something down

export function createCourtLife(h) {
  if (h.mission || h.trial) return null
  const { el, button, money, car, chase, calendar } = h
  const court = createCourt(h.storage, { random: h.random })
  const now = () => calendar.total
  const dayName = (t) => DAYS[(calendar.weekday + max(0, floor(t / 24) - calendar.day)) % 7]
  const when = (t) => { const d = floor(t / 24) - calendar.day; return (d <= 0 ? 'today' : d === 1 ? 'tomorrow' : dayName(t)) + ' at ' + h.clockOf(t % 24) }
  const courtOf = (id) => COURTS.find((c) => c.id === id) ?? COURTS[0]
  const carName = (i) => h.FLEET[i]?.name ?? 'The car'
  const mine = () => h.cars()
  const others = (v = h.build.vehicle) => mine().filter((b) => b.vehicle !== v && !court.holds(b.vehicle))
  const worth = (i) => { const p = h.wallet.price(i); return Number.isFinite(p) ? p : NOMINAL }

  const doors = createDoors(h, [...COURTS.map((c) => ({ ...c, board: 'court' })), ...YARDS.map((y) => ({ ...y, board: 'pound' }))], {
    court: { name: 'Magistrate’s Court', line: 'Traffic  •  Bail  •  Next case', foot: 'Doors open 07:30. No cell phones, no hats', board: '#e9e4d6', trim: '#3a2a1a', ink: '#6b1f1a' },
    pound: { name: 'KSS Pound', line: 'Vehicles held for the State', foot: 'Pay at the window, 04:30 to 20:00', board: '#dfe6ec', trim: '#14305a', ink: '#14305a' },
  })
  const nearestCourt = () => COURTS.reduce((a, c) => { const p = doors.get(c.id); return !a || doors.near(p) < doors.near(doors.get(a)) ? c.id : a }, null)

  // ---- caught -------------------------------------------------------------------------------------------------------
  let raided = false, wait = 0, bring = null
  function caught({ peak, times = 1, borrowed = false }) {
    if (court.running !== null) { court.breakOver(false); h.say('The ' + carName(h.build.vehicle) + ' goes back to the pound', 5, { level: 'alarm' }) }
    if (h.online?.active) return false
    const face = h.features.get('officers')?.faces?.now?.face, raid = raided || h.features.get('case')?.raid === 'on'
    raided = false
    const b = court.book({ stars: ceil(peak), hours: now(), vehicle: h.build.vehicle, cars: others().length, value: worth(h.build.vehicle), place: h.suburbAt(car.x, car.z)?.[0] ?? '', officer: face ? fullName(face) : '', at: nearestCourt(), raid, twice: times > 1, lent: borrowed })
    if (!b) return false
    wait = 0
    bring = null
    h.deeds.add('booked')
    h.say(b.pound ? 'They put you in the back of the van, and the car on a truck' : 'They put you in the back of the van', 4, { level: 'alarm' })
    return true
  }
  // He left with stars on and has come back: now it is settled, as if they had stood at the garage door.
  function answerFor() {
    const f = court.fled
    court.forgive()
    const v = mine().some((b) => b.vehicle === f.vehicle && !court.holds(f.vehicle)) ? f.vehicle : h.build.vehicle
    const b = court.book({ stars: f.stars, hours: now(), vehicle: v, cars: others(v).length, value: worth(v), place: h.suburbAt(car.x, car.z)?.[0] ?? '', at: nearestCourt(), fled: true })
    h.filed('busted', { peak: f.stars })
    if (b) { wait = 0; h.deeds.add('booked'); return h.say('They were waiting outside the garage', 5, { level: 'alarm' }) }
    const due = 400 + 350 * f.stars, paid = h.fine(due, 'KSS fine'), owed = h.owe(due - paid, 'KSS fine')
    h.say('KSS stood at the garage door with the fine from last time: ' + money(due) + (owed ? ', ' + money(owed) + ' of it on your record' : ''), 6, { level: 'alarm' })
  }

  // ---- the cell -----------------------------------------------------------------------------------------------------
  const cell = () => court.choices({ cash: h.wallet.cash, fronts: openFronts().length, hours: now() })
  const openFronts = () => h.nets.list.flatMap((n) => n.fronts.filter((f) => f.known && !f.raided))
  let said = null
  function booking(naming = false) {
    const b = court.booked
    if (!b) return
    if (said?.b !== b) said = { b, text: cellLine(b, h.random) }
    const out = [], head = el('div', 'ct-head'), words = el('div')
    words.append(el('strong', '', b.officer || 'Desk sergeant, KSS'), el('p', '', '“' + said.text + '”'))
    head.append(el('b', 'ct-stars', '★'.repeat(b.stars)), words)
    out.push(head)
    const facts = el('div', 'rw-status')
    facts.append(h.chip('Booked in', b.place || 'Gauteng'), h.chip('In court', 'In two days, at nine'), h.chip('In the wallet', money(h.wallet.cash)))
    out.push(facts)
    if (b.double) out.push(el('p', 'rw-owing', 'A sentence was hanging over you, or you tried to buy your way out: everything here costs double.'))
    if (b.warrant) out.push(el('p', 'rw-owing', 'You did not turn up last time. That warrant is dealt with now, and there is a new date.'))
    if (b.last) out.push(el('p', '', 'The ' + carName(b.vehicle) + ' should go to the pound. It is the only car you have, so they gave you a notice and left it at the kerb.'))
    if (b.pound) {
      const list = others(b.vehicle), pickOne = b.vehicle === h.build.vehicle ? (bring === null ? list[0] : list.find((x) => x.vehicle === bring) ?? list[0]) : null
      bring = pickOne?.vehicle ?? null
      out.push(el('p', '', 'The ' + carName(b.vehicle) + ' goes to the pound. It costs ' + money(feeSoon(b)) + ' to get back, and R600 more for every day it stands there.'))
      if (pickOne) {
        const row = button('', () => { bring = list[(list.indexOf(pickOne) + 1) % list.length].vehicle; booking(naming) }, 'rw-set')
        row.append(el('span', '', 'Auntie Palesa brings you'), el('b', '', carName(pickOne.vehicle)))
        row.disabled = list.length < 2
        out.push(row)
      }
    }
    if (naming) {
      out.push(el('h3', 'rw-sec', 'Which door?'))
      openFronts().slice(0, 6).forEach((f, i) => {
        const x = choice(String(i + 1), h.NET[f.network].name + '  ·  ' + f.label, 'They will know who talked', '', true, () => take('front', f))
        out.push(x)
      })
      out.push(button('Say nothing yet', () => booking()))
    } else cell().forEach((c, i) => {
      const what = c.can ? c.text : c.text + '. ' + c.why
      out.push(choice(String(i + 1), c.label, what, c.price ? money(c.price) : c.hours ? c.hours + ' hours' : 'Free', c.can, () => (c.id === 'front' ? booking(true) : take(c.id))))
    })
    out.push(button('Back to the garage. It waits for you', () => { h.closePanel(); h.leave() }, 'ct-quiet'))
    h.panel('In the cells', out)
    h.board = 'cells'
  }
  const feeSoon = (b) => round((POUND.base + POUND.share * b.value) / 50) * 50 * (b.double ? 2 : 1)
  function choice(key, label, text, price, can, fn) {
    const b = button('', fn, 'ct-choice')
    b.dataset.key = key
    b.disabled = !can
    b.append(el('strong', '', label), el('small', '', text + (/[.?!]$/.test(text) ? '' : '.')), el('b', '', price))
    return b
  }
  function take(id, front = null) {
    const c = cell().find((x) => x.id === id), b = court.booked
    if (!c?.can) return
    if (c.price && !h.charge(c.price, id === 'bail' ? 'Bail' : 'Mr Seabi, for court', 'fines')) return booking()
    let talked = ''
    if (id === 'front') {
      const r = h.nets.tip(front.id, h.random)
      if (!r) return booking()
      h.netNews([...r.news, ...h.nets.note('crossed', { network: front.network })])
      talked = h.NET[front.network].name + ' will find out. '
    }
    const r = court.settle(id, now())
    h.deeds.add('cell-' + id)
    h.closePanel()
    if (r.hours) h.passTime(r.hours)
    let swapped = ''
    if (court.holds(h.build.vehicle)) swapped = change(bring) ? 'Auntie Palesa brought the ' + carName(h.build.vehicle) + '. ' : ''
    bring = null
    h.cue('ui-door')
    h.showCallout(id === 'sit' ? 'Out again' : 'Free to go', 'Court ' + when(r.date), 'gold', 3.5)
    h.say(talked + swapped + courtOf(court.case.court).name + ', ' + when(r.date) + '. F10, Court', 8, { level: 'story' })
    h.features.run('save')
  }
  // Another of his cars instead of the one he sits in.
  function change(vehicle = null) {
    const list = others(), to = list.find((b) => b.vehicle === vehicle) ?? list[0]
    return !!to && h.changeCar(to)
  }

  // ---- leaving with stars on ----------------------------------------------------------------------------------------
  const hot = () => court.mode === 'full' && !h.online?.active && (chase.heat >= 1 || !!h.bust)
  function leaving(go) {
    if (!hot()) return false
    const stars = ceil(chase.heat)
    h.panel('KSS is still behind you', [
      el('p', '', 'You can go to the garage now, but they know the car. Next time you open free roam it counts as caught: ' + (stars <= SPOT ? 'a fine of ' + money(400 + 350 * stars) + '.' : 'the cells, a court date' + (stars >= 6 ? ' and the pound.' : '.')) + ' Lose them first and none of that happens.'),
      button('Stay and lose them', h.closePanel, 'rw-main'), button('Go to the garage', go),
    ])
    return true
  }

  // ---- the pound ----------------------------------------------------------------------------------------------------
  const here = (yard) => court.pound.filter((p) => p.yard === yard && !p.out && mine().some((b) => b.vehicle === p.vehicle))
  function window_(p) {
    const list = here(p.id), out = [el('p', '', 'A man with a stamp, a cat, and forty cars in the sun. “Name on the form, money on the counter, and check the tyres before you sign.”')]
    const isTow = TOW_VEHICLES.includes(h.build.vehicle)
    let keyIdx = 1
    list.forEach((c) => {
      const fee = court.fee(c.vehicle, now()), days = floor(max(0, now() - c.since) / 24)
      const bribeFee = max(1000, round((fee * POUND_BRIBE_SHARE) / 50) * 50)
      out.push(choice(String(keyIdx++), 'Pay window: ' + carName(c.vehicle), (days ? days + (days === 1 ? ' day' : ' days') + ' in the yard' : 'Came in today') + '. Clean release' + (h.wallet.cash < fee ? '. ' + money(fee - h.wallet.cash) + ' short' : ''), money(fee), h.wallet.cash >= fee, () => buyBack(c.vehicle, true)))
      out.push(choice(String(keyIdx++), 'Daytime guard bribe: ' + carName(c.vehicle), 'Slip the yard guard cash at the side gate. Adds IPID Watch sting risk.', money(bribeFee), h.wallet.cash >= bribeFee, () => bribeBack(c.vehicle)))
      out.push(choice(String(keyIdx++), 'Tow-truck bluff: ' + carName(c.vehicle), isTow ? 'Your bakkie/rig looks the part (85% chance). R1 500 gate paperwork.' : 'Bluff transfer papers without a bakkie (55% chance). Failure brings 3 stars.', money(POUND_TOW_FEE), h.wallet.cash >= POUND_TOW_FEE, () => bluffBack(c.vehicle)))
    })
    out.push(button('Not today', h.closePanel))
    h.panel(p.name, out)
    h.board = 'pound'
  }
  function bribeBack(vehicle) {
    const ipid = h.bent?.ipid ?? 0
    const r = court.bribeRelease(vehicle, now(), { ipid, random: h.random })
    h.closePanel()
    if (r.outcome === 'sting') {
      h.bent?.addIpid?.(r.ipidGain)
      h.filed?.('sting')
      h.raiseChase(r.stars, 5)
      h.say('IPID undercover guard! “Keep your hands on the bonnet!”', 6, { level: 'alarm' })
      return false
    }
    if (!r.ok || !h.charge(r.price, 'Guard bribe, KSS pound', 'bribes')) return false
    h.bent?.addIpid?.(r.ipidGain)
    if (!h.borrowed) h.changeCar(mine().find((b) => b.vehicle === vehicle))
    h.cue('repair')
    h.say('The guard unlocks the back gate and looks at his phone  ·  IPID Watch +' + r.ipidGain, 6)
    return true
  }
  function bluffBack(vehicle) {
    const r = court.towBluff(vehicle, { vehicleDriving: h.build.vehicle, random: h.random })
    h.closePanel()
    if (!r.ok) {
      h.raiseChase(r.stars, 5)
      h.filed?.('offence', { level: 2 })
      h.say('“That stamp is from 2019!” The yard clerk hits the alarm', 5, { level: 'alarm' })
      return false
    }
    h.charge(r.price, 'Tow bluff transfer slip', 'bribes')
    if (!h.borrowed) h.changeCar(mine().find((b) => b.vehicle === vehicle))
    h.deeds.add('pound-broken')
    h.cue('repair')
    h.showCallout('Bluffed out', carName(vehicle) + ' signed out on a fake tow slip', 'gold', 3.5)
    h.say('The clerk stamps the transfer slip without looking up. Drive out slow', 6)
    return true
  }
  function buyBack(vehicle, drive) {
    const fee = court.fee(vehicle, now())
    if (!fee || !h.charge(fee, 'The pound', 'fines')) return false
    court.release(vehicle)
    h.closePanel()
    if (drive && !h.borrowed) h.changeCar(mine().find((b) => b.vehicle === vehicle))
    h.cue('repair')
    h.say(drive ? 'Signed, stamped and paid. The cat is not included' : 'Paid. The ' + carName(vehicle) + ' stands in the garage', 5)
    return true
  }
  // By night: two patrols round the block, a lock, a guard-lure verb (hoot/flare), and bolt cutters.
  let guards = [], cut = 0, cutting = null, making = false, known = 0, lureLeft = 0
  function clearGuards() { for (const g of guards) g.remove(); guards = []; making = false; lureLeft = 0 }
  function lureGuards() {
    if (!guards.length || lureLeft > 0) return false
    lureLeft = LURE_SECONDS
    h.playToneFX?.('hoot')
    h.say('Guard lure out! Patrols diverted for ' + LURE_SECONDS + ' s — cut the lock now', 4, { key: 'pound' })
    return true
  }
  async function post(p) {
    if (making || guards.length) return
    making = true
    const end = (s) => h.city.nearestRoad(p.x + sin(p.h) * s, p.z - cos(p.h) * s, 60, (e) => !e.dead && e.kind <= 8) ?? { x: p.x, z: p.z, h: p.h }
    const a = end(-115), b = end(115)
    for (const [i, from, to] of [[0, a, b], [1, b, a]]) {
      const kind = i ? 'tactical' : 'patrol', vehicle = i ? 7 : 5
      const g = h.actors.add({ id: 'pound-' + i, name: 'KSS', vehicle, build: { ...h.stock, vehicle, paint: 7, glow: 0 }, look: () => (i ? buildUnit(kind, { detail: h.low ? 0 : 1 }) : null) ?? h.buildCar({ ...h.stock, vehicle, paint: 7, glow: 0 }, { detail: h.low ? 0 : 1 }), x: from.x, z: from.z, h: from.h, colour: BLUE })
      guards.push(g)
      const round_ = async (x, y) => {
        const line = await h.actors.line({ x: x.x, z: x.z }, { x: y.x, z: y.z, name: 'the pound' }).catch(() => null)
        if (g.gone || !guards.includes(g)) return
        if (line) { g.follow(line, { pace: 0.6, passes: true }); g.driver.cap = 7 + i;  g.next = () => { g.next = null; round_(y, x) } }
      }
      round_(from, to)
    }
  }
  const sees = (g) => { if (lureLeft > 0) return false; const dx = car.x - g.car.x, dz = car.z - g.car.z, d = hypot(dx, dz); return d < SEES.near || (d < SEES.far && (dx * sin(g.car.h) - dz * cos(g.car.h)) / d > 1 - SEES.wide && !h.city.blocked(g.car.x, g.car.z, car.x, car.z)) }
  function breakIn(p, dt) {
    if (lureLeft > 0) lureLeft = max(0, lureLeft - dt)
    for (const g of guards) if (g.arrived && g.next) g.next()
    const held = here(p.id)[0], d = doors.near(p), able = !!held && !h.borrowed && d < 14 && !h.job && !h.bust && chase.heat <= 0
    if (!able) { if (cutting) { cutting = null; cut = 0; h.goal(null) } return }
    if (known < 1 && car.speed < 1) { known = 1; h.say('Hold the hand brake to cut the lock. Hoot (2) to lure the patrols away for 12 s', 7, { level: 'story', key: 'pound' }) }
    if (h.horn && lureLeft <= 0) lureGuards()
    const work = h.hand && car.speed < 0.6, seen = guards.some(sees)
    if (work) cut += dt
    cutting = p
    const meta = lureLeft > 0 ? 'Patrols lured away (' + ceil(lureLeft) + ' s) · cut now!' : seen ? 'A patrol is looking. Sit still or hoot to lure' : work ? 'Quietly' : 'Hold hand brake to cut · Hoot to lure guards'
    h.goal({ title: 'The pound', text: work ? 'Cutting the lock' : 'The ' + carName(held.vehicle) + ' stands behind this gate', meta, progress: min(1, cut / CUT) })
    if (work && seen) {
      cut = 0
      h.goal(null)
      h.raiseChase(4, 5)
      h.filed('offence', { level: 3 })
      return h.say('“You! At the gate!”', 4, { level: 'alarm' })
    }
    if (cut < CUT) return
    cut = 0
    cutting = null
    h.goal(null)
    court.breakOut(held.vehicle)
    h.changeCar(mine().find((b) => b.vehicle === held.vehicle))
    h.cue('repair')
    h.raiseChase(4, 5)
    broke = 0
    h.showCallout('Out of the gate', 'Lose them and it is yours', 'red', 3.5)
    h.say('The alarm goes. Lose them and the ' + carName(held.vehicle) + ' is yours again. If they catch you it goes back', 7, { level: 'alarm' })
  }
  let broke = 0
  function escaping(dt) {
    if (court.running === null || h.bust) return
    if (chase.heat > 0) { broke = 0; return }
    if ((broke += dt) < 2) return
    const v = court.breakOver(true)
    h.deeds.add('pound-broken')
    h.showCallout('Yours again', carName(v) + ', nothing paid', 'gold', 3.5)
    h.noted('escaped', { peak: 4 })
  }

  // ---- the court ----------------------------------------------------------------------------------------------------
  let pickedCards = []
  const facts = (cards = pickedCards) => {
    const drink = h.nightOut?.blood?.level ?? 0
    const kssSide = h.features.get('kss')?.side
    const board = h.cases?.inv?.board ?? []
    const emptyCorners = board.filter((b) => (b.pins ?? 0) === 0).length
    const prosecutorContact = !!(h.fame?.owns?.('prosecutor') || h.bent?.hasProsecutor)
    return {
      early: (court.case?.due ?? 0) - now(),
      docket: h.docket.level,
      shots: h.docket.shootings,
      damage: car.damage,
      blood: drink >= 2 ? 'drunk' : drink >= 1 ? 'tipsy' : 'sober',
      hero: h.crimes?.state?.rank ?? 0,
      cash: h.wallet.cash,
      blueJoined: !!kssSide?.joined,
      blueRank: kssSide?.rank?.() ?? 0,
      blueSuspicion: kssSide?.suspicion ?? 0,
      emptyCorners,
      prosecutorContact,
      cards,
    }
  }
  function atCourt(p) {
    const c = court.case, ph = court.phase(now())
    if (!c || c.court !== p.id || chase.heat > 0) return
    if (h.gps?.name === p.name) h.clearGps()
    const options = [], open = c.due - DATE.open - now()
    if (court.warrant) options.push({ label: 'Hand yourself in', side: 'duty', fn: () => { plead(p) } })
    else if (ph === 'open' || ph === 'late') options.push({ label: 'Go in', note: ph === 'late' ? 'late' : '', side: 'duty', fn: () => { plead(p) } })
    else if (open <= 14) options.push({ label: 'Wait for the doors', note: h.clockOf((c.due - DATE.open) % 24), side: 'duty', fn: () => { h.passTime(open); plead(p) } })
    if (!c.moved && !court.warrant) options.push({ label: 'Move it a day', note: money(MOVE), side: 'hustle', can: () => h.wallet.cash >= MOVE, fn: () => (h.charge(MOVE, 'Court, a new date', 'fines') && court.move(now()) ? 'Stamped. ' + when(court.case.due) + ', and not a day later' : 'Not today') })
    options.push({ label: 'Not yet', side: 'heart', fn: () => {} })
    h.prompts.ask({ id: 'court', who: p.name, colour: BLUE, text: court.warrant ? 'There is a warrant with your name on it. It looks better when you bring it yourself.' : ph === 'later' ? 'The roll says ' + when(c.due) + '. You are early.' : 'They are calling names. Yours is on the roll.', seconds: 20, options })
  }
  function rows(list) {
    const box = el('div', 'ct-parts')
    for (const [why, n] of list) { const r = el('p', n < 0 ? 'bad' : n > 0 ? 'good' : ''); r.append(el('span', '', why), el('b', '', (n > 0 ? '+' : '') + n)); box.append(r) }
    return box
  }
  const scale = (score) => {
    const m = el('div', 'ct-scale'), at = el('i')
    at.style.left = min(100, max(0, score)) + '%'
    for (const [name, w] of [['Suspended', 32], ['Service', 18], ['Fine', 25], ['Dismissed', 25]]) { const s = el('span', '', name); s.style.width = w + '%'; m.append(s) }
    m.append(at)
    m.setAttribute('aria-label', 'With the magistrate: ' + score + ' of 100')
    return m
  }
  function plead(p, resetCards = true) {
    const c = court.case
    if (!c) return
    if (resetCards) pickedCards = []
    const f = facts(pickedCards), w = court.weigh(f), cards = availableCards(f)
    const cardButtons = cards.map((card) => {
      const on = pickedCards.includes(card.id)
      const full = !on && pickedCards.length >= MAX_CARDS
      const label = (on ? '✓ ' : '') + card.label + (card.bonus ? '  (+' + card.bonus + ')' : '')
      const text = card.can ? card.desc : card.desc + ' ' + card.why
      return choice('', label, text, on ? 'Playing' : card.cost ? money(card.cost) : 'Card', card.can && !full, () => {
        if (on) pickedCards = pickedCards.filter((x) => x !== card.id)
        else if (pickedCards.length < MAX_CARDS) pickedCards = [...pickedCards, card.id]
        plead(p, false)
      })
    })
    const pleaRows = PLEAS.map((o, i) => choice(String(i + 1), o.label, o.id === 'not' && !c.lawyer ? 'Nobody speaks for you, so it is one in four: +20 or −15' : o.id === 'not' ? 'With Mr Seabi beside you it is even money: +20 or −15' : o.text, '', true, () => hear(p, o.id)))
    if (court.immunity > 0) {
      pleaRows.unshift(choice('0', 'Invoke Minister Immunity (' + court.immunity + ')', 'A quiet call from the Minister’s office dismisses every count immediately.', 'Free', true, () => hear(p, 'immunity')))
    }
    h.panel(p.name, [
      el('p', '', 'Courtroom four smells of floor polish. Play up to ' + MAX_CARDS + ' Defence Cards before you enter your plea:'),
      scale(w.score), rows(w.parts),
      el('h3', 'rw-sec', 'Defence Cards (' + pickedCards.length + ' of ' + MAX_CARDS + ')'),
      ...cardButtons,
      el('h3', 'rw-sec', 'Enter Plea'),
      ...pleaRows,
      button('Wait outside', () => { doors.again(); h.closePanel() }),
    ])
    h.board = 'court'
  }
  function hear(p, plea) {
    const c = court.case, f = facts(pickedCards)
    if (!c) return
    const v = court.hear(f, plea, now())
    if (v.effects?.bribeCost > 0) h.charge(v.effects.bribeCost, 'Bent prosecutor, magistrate’s court', 'bribes')
    if (v.effects?.ipid > 0) h.bent?.addIpid?.(v.effects.ipid)
    if (v.effects?.suspicion > 0) h.features.get('kss')?.heardOf?.('network')
    pickedCards = []
    // Everything is settled before the scene: who turns the game off in the middle of it has still had his day.
    const paid = v.fine ? h.fine(v.fine, 'Fine, magistrate’s court') : 0, owed = v.fine ? h.owe(v.fine - paid, 'Fine, magistrate’s court') : 0
    const eased = v.id === 'dismissed' ? h.docket.ease(-v.docket) : null
    h.deeds.add('court-heard')
    h.deeds.add('court-' + v.id)
    h.closePanel()
    const scene = hearingScene({ stars: c.stars, lawyer: c.lawyer, plea, verdict: v.id, court: p.name, rating: h.stage.rating, random: h.random, cards: v.cards ?? [], immunity: !!v.immunityUsed })
    const after = () => { h.passTime(1.5); verdict(p, v, { paid, owed, eased }) }
    if (!scene || !h.playScene(scene, { wait: 200, done: after })) after()
  }
  function verdict(p, v, { paid, owed, eased }) {
    const next = v.id === 'dismissed' ? 'The docket is ' + eased.gone + (eased.gone === 1 ? ' point' : ' points') + ' lighter' + (eased.down ? ', and they call you “' + h.docket.title + '” again.' : '.')
      : v.id === 'fine' ? money(v.fine) + (owed ? ': ' + money(paid) + ' paid, ' + money(owed) + ' on your record with the traffic fines.' : ' paid at the window.')
      : v.id === 'service' ? 'Three deliveries, on the job board under Work, within three days. After the third the docket is 120 points lighter.'
      : 'For ten days: the next booking costs double. After that it is gone.'
    h.panel(v.title, [el('p', '', v.text + '.'), scale(v.score), rows(v.parts), el('p', 'ct-next', next), button('Out into the sun', h.closePanel, 'rw-main')])
    h.board = 'verdict'
    h.features.run('save')
  }

  // ---- community service --------------------------------------------------------------------------------------------
  function parcel() {
    if (!court.service || h.job) return
    const to = h.place(1800 + h.random() * 1400)
    h.closePanel()
    if (!to) return h.say('Nobody to bring it to from here. Try a busier area', 4)
    const what = PARCELS[(h.deeds.count('service-done') + 3 - court.service.left) % PARCELS.length], where = h.suburbAt(to.x, to.z)?.[0] ?? to.name, text = what.text.replace('{place}', where) // a suburb, for nobody reads library books at a taxi rank
    const tracker = createParcelTracker(what), rule = parcelRule(what)
    const baseLimit = 60 + (to.d * 1.5) / 11
    let lastKnocks = 0, lastWarn = -9
    h.begin({ id: 'service', kind: 'run', name: what.name, pace: 11, service: true, rule: rule.id }, {
      stops: [[where, to.x, to.z]],
      limit: baseLimit * (rule.timeScale ?? 1),
      pay: 0,
      text,
      run(dt, job) {
        const knocksNow = job.talk?.knocks ?? 0, newKnocks = max(0, knocksNow - lastKnocks)
        lastKnocks = knocksNow
        const st = tracker.step(dt, { speed: abs(car.speed ?? 0), knocks: newKnocks })
        if (st.failed) { h.end?.(false, st.reason); return null }
        if (st.warn && h.now - lastWarn > 2) { lastWarn = h.now; h.say(st.meta, 2.2, { key: 'parcel-rule', level: 'alarm' }) }
        const d = hypot(to.x - car.x, to.z - car.z)
        if (d < 18 && abs(car.speed ?? 0) < 2) { h.end?.(true); return null }
        return { text: what.name + ' → ' + where, meta: Math.round(d) + ' m  ·  ' + st.meta, left: max(0, job.limit - job.time), progress: max(0, min(1, 1 - d / max(1, to.d))) }
      },
    })
    h.say(text + ' (' + rule.label + ')', 7)
  }

  // ---- once a second ------------------------------------------------------------------------------------------------
  const clerk = (list) => pick(list, h.random).replace('{court}', courtOf(court.case.court).name)
  function show() { const p = doors.get(court.case?.court); if (p) h.setGps(p.name, p.x, p.z) }
  function clock() {
    const n = court.tick(now())
    if (n === 'evening' || n === 'morning') {
      // No answer wanted: a text that waits for one holds up every other question, the one at the court door too.
      h.cases.text('Clerk of the court', clerk(n === 'evening' ? EVENING : MORNING))
      if (n === 'morning' && !h.gps && !h.job) show()
    }
    else if (n === 'missed') {
      h.cases.text('Clerk of the court', MISSED.replace('{court}', courtOf(court.case.court).name))
      h.say('You missed your day in court. A warrant is out: every chase opens at ' + WARRANT + ' stars until you hand yourself in', 8, { level: 'alarm' })
    } else if (n === 'service') h.say('The three days for your deliveries are over. The sentence hangs over you now: the next booking costs double', 7, { level: 'alarm' })
  }
  let look = 0, second = 0, calm = 0, clipped = -99
  // Not for somebody who begs at the window (h.ask): the car stands still for him as long as he is not booked.
  const free = () => h.running && !h.paused && !h.travelling && !h.job && !h.bust && !(h.wreck > 0) && !h.cutting && h.$('panel').hidden
  function frame(dt) {
    // In the cell nothing moves until he has answered.
    if (court.booked) {
      Object.assign(car, { vx: 0, vz: 0, w: 0 })
      wait = free() ? wait + dt : 0
      if (wait > 1.2) { wait = 0; booking() }
      return
    }
    escaping(dt)
    if ((look += dt) >= 0.25) {
      doors.frame()
      calm = h.quiet() ? calm + look : 0
      if (court.fled && calm > 2.5) { calm = 0; answerFor() }
      if (calm > 1 && court.holds(h.build.vehicle) && court.running === null && !h.borrowed) change()
      const p = h.quiet() ? doors.stood(look) : null
      if (p?.board === 'court') atCourt(p)
      else if (p?.board === 'pound' && here(p.id).length && !nightAt(h.hour)) window_(p)
      look = 0
    }
    if ((second += dt) >= 1) { if (!h.job && !h.travelling) clock(); second = 0 }
    // The yard by night.
    const y = doors.nearest((q) => q.board === 'pound'), at = y?.set && nightAt(h.hour) && doors.near(y) < 320 && here(y.id).length > 0
    if (at && chase.heat <= 0) { void post(y); breakIn(y, dt) }
    else if (cutting) { cutting = null; cut = 0; h.goal(null) }
    if (guards.length && (!y || doors.near(y) > 420 || (!at && chase.heat <= 0 && doors.near(y) > 200))) clearGuards()
  }

  // ---- what it looks like in the Papers and the menus ----------------------------------------------------------------
  const line = (left, right, small = '', cls = '') => { const r = el('div', 'rw-line' + (cls ? ' ' + cls : '')); r.append(el('span', '', left), el('b', '', right), ...(small ? [el('small', '', small)] : [])); return r }
  function dates() {
    const c = court.case, out = [], t = now(), chips = el('div', 'rw-status'), r = court.record
    chips.append(h.chip('Next date', c ? (court.warrant ? 'Missed' : when(c.due)) : 'None'), h.chip('Lawyer', c?.lawyer ? 'Mr Seabi' : c ? 'Nobody' : '—'), h.chip('In the pound', court.pound.length ? String(court.pound.length) : 'Nothing'), h.chip('Hanging over you', court.double(t) ? 'Double, once' : 'Nothing'))
    out.push(chips)
    if (court.mode === 'light') out.push(el('p', 'rw-none', 'Consequences are set to light: every arrest is a fine at the roadside. Menu, World.'))
    if (c) {
      const p = doors.get(c.court), left = c.due - t, w = court.weigh({ ...facts(), early: max(0, facts().early) })
      out.push(el('h3', 'rw-sec', 'On the roll'), line(p.name, court.warrant ? 'Warrant out' : left > 0 ? 'in ' + (left >= 24 ? floor(left / 24) + ' d ' : '') + floor(left % 24) + ' h' : 'now', court.warrant ? 'Every chase opens at ' + WARRANT + ' stars. Hand yourself in at the court at any hour, or be caught.' : 'Doors open half past seven, he calls you at nine and closes the book at half past ten. ' + (c.counts > 1 ? c.counts + ' arrests on one roll.' : 'Arrested' + (c.place ? ' in ' + c.place : '') + ', ' + c.stars + (c.stars === 1 ? ' star.' : ' stars.')), court.warrant ? 'fine order' : 'open'))
      out.push(el('p', '', 'As it stands today, before you open your mouth:'), scale(w.score), rows(w.parts), button('Show me the way', () => { show(); h.closePanel() }))
    } else out.push(el('p', 'rw-none', r.booked ? 'Nothing on the roll. Let us keep it like that.' : 'You have never been booked. Up to two stars it is a fine at the roadside. From three it is the cells, a lawyer if you like, and a morning in court; from six they keep the car as well.'))
    if (court.service) out.push(el('h3', 'rw-sec', 'Community service'), line(court.service.left + (court.service.left === 1 ? ' delivery' : ' deliveries') + ' left', 'until ' + when(court.service.until), 'On the job board, under Work.', 'open'))
    if (court.pound.length) {
      out.push(el('h3', 'rw-sec', 'In the pound'))
      for (const p of court.pound) {
        const fee = court.fee(p.vehicle, t), yard = doors.get(p.yard), b = button('', () => { if (buyBack(p.vehicle, false)) h.features.get('papers').open('Court') }, 'rw-set')
        b.append(el('span', '', 'Pay for the ' + carName(p.vehicle) + ' from here'), el('b', '', money(fee)))
        b.disabled = h.wallet.cash < fee || p.out
        out.push(line(carName(p.vehicle), money(fee), yard.name + '. R600 more each day, for ten days at most. At night two patrols watch the gate, and nobody else.', 'fine full'), b, button('Show me the pound', () => { h.setGps(yard.name, yard.x, yard.z); h.closePanel() }))
      }
    }
    out.push(el('h3', 'rw-sec', 'So far'), line('Booked', String(r.booked)), line('Dismissed', String(r.dismissed)), line('Fined', String(r.fine)), line('Service', String(r.service)), line('Suspended', String(r.suspended)), line('Days missed', String(r.missed)))
    return out
  }

  return {
    court, caught, leaving, when, booking, doors, lureGuards, bribeBack, bluffBack,
    left() { if (hot()) court.flee(max(1, ceil(chase.heat)), h.build.vehicle) },
    raid() { raided = true },
    // Stopped without a licence once too often: the car goes, and another one comes. False when it is his only one, not his,
    // or when consequences are set to light.
    tow() {
      if (h.borrowed || !others().length || !court.impound(h.build.vehicle, worth(h.build.vehicle), now(), nearestCourt())) return ''
      const gone = carName(h.build.vehicle)
      change()
      return gone
    },
    frame,
    ended({ job, won }) {
      if (!job.service) return
      if (!won) return h.say('They are still waiting for it. The job board has another', 5)
      const r = court.served()
      h.deeds.add('service-done')
      if (!r) return
      if (!r.done) return h.say('Signed for. ' + r.left + (r.left === 1 ? ' more delivery' : ' more deliveries') + ' for the magistrate', 5)
      const e = h.docket.ease(120)
      h.showCallout('Service done', 'The docket is ' + e.gone + ' points lighter', 'gold', 4)
    },
    tune(what, value) {
      if (what === 'open') return court.warrant ? max(value, WARRANT) : value
      if (what !== 'pass') return
      const h_ = court.limit(now(), value)
      if (h_ < value && h.now - clipped > 1) { clipped = h.now; h.say(h_ > 0 ? 'The clock stops at half past seven: you are in court this morning' : 'Not now. ' + courtOf(court.case.court).name + ' first, until half past ten', 5, { key: 'court', level: 'story' }) }
      return h_
    },
    marks() {
      const out = [], c = court.case
      if (c) { const p = doors.get(c.court); out.push({ x: p.x, z: p.z, colour: court.warrant ? RED : '#ffffff', r: 5, edge: court.warrant || court.phase(now()) !== 'later' }) }
      for (const id of new Set(court.pound.map((p) => p.yard))) { const p = doors.get(id); out.push({ x: p.x, z: p.z, colour: BLUE, r: 5 }) }
      return out
    },
    map(g, { X, Y }) {
      g.font = '700 12px Space, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      const names = [], c = court.case
      if (c) names.push([doors.get(c.court), (court.warrant ? 'Hand yourself in: ' : 'Court ' + when(c.due) + ': ') + doors.get(c.court).name])
      for (const id of new Set(court.pound.map((p) => p.yard))) names.push([doors.get(id), doors.get(id).name])
      for (const [p, text] of names) { g.fillStyle = '#fff'; g.strokeText(text, X(p.x) + 9, Y(-p.z) + 4); g.fillText(text, X(p.x) + 9, Y(-p.z) + 4) }
    },
    jobs({ tags }) {
      if (!court.service) return []
      const b = button('', parcel)
      b.append(el('strong', '', 'Community service'), el('small', '', 'A parcel for somebody who cannot fetch it. ' + court.service.left + ' of 3 left, until ' + when(court.service.until) + '.'), tags([['pay', 'Docket −120 after the third']]))
      return [{ tab: 'work', title: 'For the magistrate', rows: [b], first: true }]
    },
    menu({ setting }) {
      const busy = !!court.booked || chase.heat > 0, c = court.case, rows = [{ group: 'World', rows: [
        setting('Consequences', busy ? 'not now' : court.mode, () => {
          if (busy) return
          court.mode = court.mode === 'full' ? 'light' : 'full'
          h.say(court.mode === 'light' ? 'Light: an arrest is a fine at the roadside. No cells, no pound, no court, and what was open is dropped' : 'Full: from three stars the cells and a day in court, from six the pound as well', 6)
        }),
      ] }]
      if (c) rows.push({ group: 'status', rows: [h.chip('In court', court.warrant ? 'Warrant out' : when(c.due))] })
      return rows
    },
    papers: () => [{ tab: 'Court', part: 'Dates', at: 42, body: dates }],
    save: () => court.save(),
    dispose() { clearGuards(); doors.dispose() },
  }
}
