// The fleet (public/taxifleet.js): what it brings in, who drives, what they phone about, and that no save breaks it. At the
// end the three kinds of money that come by themselves, all at the top, next to what driving pays.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFleet, checkIn, hourly, FLEET_KEY, MOST, TAXI_PRICE, LICENCE, PERIOD, UPKEEP, SERVICE, TOP, LEAST, SECOND, DRIVEN, RIDE, AWAY, CALLS, COSTS, EVERY, FIRST, ALL } from '../public/taxifleet.js'
import { LADDER, PAYS } from '../public/taxi.js'
import { createProperty, HOMES, homeId, DAY } from '../public/property.js'
import { createEmpire, BUSINESSES } from '../public/empire.js'

const memory = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
const seeded = (n) => () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296)
const purse = (cash = 1e9) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true }, earn(n) { this.cash += n } })
const line = (k, length = 'long', trips = DRIVEN) => ({ id: 'bree-street>end-' + k, name: 'End ' + k, length, trips })
const driver = (name, skill, honesty, temper = 2) => ({ name, skill, honesty, temper, says: [skill, honesty, temper], loyal: 0 })
const NAMES = ['Bra Solly', 'Themba Radebe', 'Ma Dlamini', 'Jabu Two-Phones', 'Sipho Nkosi', 'Oupa Lekota', 'Zanele Mabuza', 'Lucky Mthethwa']
const saved = (n, f = () => ({})) => memory({ [FLEET_KEY]: JSON.stringify({ permit: true, taxis: Array.from({ length: n }, (_, i) => ({ id: i + 1, line: line(i), driver: driver(NAMES[i], 5, 5), ...f(i) })) }) })
const world = (store, seed = 3, clock = { ms: 1e12 }) => ({ clock, store, fleet: createFleet(store, { now: () => clock.ms, random: seeded(seed) }) })
// Runs the fleet as the drive does, a second at a time. answer: what he says to a call.
function run(fleet, seconds, { hour = () => 12, answer = null, wallet = null } = {}) {
  const news = []
  for (let i = 0; i < seconds; i++) {
    for (const n of fleet.tick(1, { hour: hour(i) })) news.push(n)
    if (answer !== null && fleet.event) { const o = fleet.options({ dispatcher: true })[answer]; if (!wallet || wallet.spend(o.cost)) fleet.answer(answer, { dispatcher: true }) }
  }
  return news
}
const took = (news) => news.filter((n) => n.type === 'checkin').reduce((a, n) => a + n.amount, 0)

test('the way to a fleet: one taxi as a Route captain, eight and a licence as a Line legend, on lines he has driven', () => {
  assert.equal(LADDER[FIRST].name, 'Route captain')
  assert.equal(LADDER[ALL].name, 'Line legend')
  const { fleet } = world(memory()), w = purse(LICENCE + TAXI_PRICE * 9)
  assert.equal(fleet.buy(FIRST - 1, w, line(1)).reason, 'rank')
  assert.equal(fleet.buy(FIRST, w, line(1, 'long', DRIVEN - 1)).reason, 'line')
  assert.ok(fleet.buy(FIRST, w, line(1)).ok)
  assert.equal(fleet.buy(FIRST, w, line(2)).reason, 'rank')
  assert.equal(fleet.buy(ALL, w, line(2)).reason, 'permit')
  assert.equal(fleet.permit(FIRST, w).reason, 'rank')
  assert.ok(fleet.permit(ALL, w).ok)
  assert.equal(fleet.permit(ALL, w).reason, 'owned')
  assert.ok(fleet.buy(ALL, w, line(1)).ok)
  assert.equal(fleet.buy(ALL, w, line(1)).reason, 'line', 'two on a line are enough')
  for (let i = 2; i < MOST; i++) assert.ok(fleet.buy(ALL, w, line(i)).ok, 'number ' + (i + 1))
  assert.equal(fleet.buy(ALL, w, line(20)).ok, false)
  assert.equal(w.cash, TAXI_PRICE)
  assert.equal(took(run(fleet, PERIOD * 2)), 0, 'nobody drives them yet')
  const n = fleet.sell(3, w)
  assert.ok(n > 0 && n <= TAXI_PRICE / 2)
  assert.equal(fleet.taxis.length, MOST - 1)
})

test('a check-in is between R900 and R2 700, goes with the line, the driver and the hour, and is less for the second on a line', () => {
  for (const length of ['short', 'middle', 'long']) for (let skill = 1; skill <= 5; skill++) for (let hour = 0; hour < 24; hour++) { const n = checkIn({ length, skill, hour }); assert.ok(n >= LEAST && n <= TOP) }
  assert.ok(checkIn({ length: 'long', skill: 3 }) > checkIn({ length: 'middle', skill: 3 }))
  assert.ok(checkIn({ length: 'middle', skill: 5 }) > checkIn({ length: 'middle', skill: 2 }))
  assert.ok(hourly(7) > hourly(12) && hourly(12) > hourly(23))
  assert.equal(checkIn({ length: 'long', skill: 3, second: true }), 10 * Math.round(checkIn({ length: 'long', skill: 3 }) * SECOND / 10))
  assert.ok(checkIn({ length: 'long', skill: 3, worn: SERVICE.every }) < checkIn({ length: 'long', skill: 3 }))
})

test('driving himself pays more a minute than any one of them', () => {
  // A short line is 2 to 3.5 km: with the loading some three and a half minutes in town.
  const own = ((PAYS.short[0] + PAYS.short[1]) / 2 / 3.5) * LADDER[FIRST].rate, best = (TOP * (1 - UPKEEP)) / (PERIOD / 60)
  assert.ok(own > best, own + ' ' + best)
})

test('an honest driver is never short; a crook is, and says it was quiet', () => {
  const honest = world(saved(1)).fleet
  assert.ok(run(honest, PERIOD * 60, { answer: 1 }).filter((n) => n.type === 'checkin').every((n) => n.rows.every((r) => !r.missing)))
  const crook = world(saved(1, () => ({ driver: driver('Bra Solly', 5, 1, 1) }))).fleet, news = run(crook, PERIOD * 60)
  const rows = news.filter((n) => n.type === 'checkin').flatMap((n) => n.rows), short = rows.filter((r) => r.missing)
  assert.ok(short.length > 5 && short.length < rows.length * 0.4, short.length + ' of ' + rows.length)
  for (const r of short) assert.ok(r.missing >= r.due * 0.19 && r.missing <= r.due * 0.51)
  assert.ok(news.some((n) => n.type === 'event' && n.event.kind === 'short'))
})

test('the same seed is the same week, and the phone rings about once in twelve minutes for all of them', () => {
  const a = run(world(saved(8), 9).fleet, 7 * 3600, { answer: 0 }), b = run(world(saved(8), 9).fleet, 7 * 3600, { answer: 0 })
  assert.deepEqual(a, b)
  const calls = a.filter((n) => n.type === 'event').length
  assert.ok(Math.abs(calls - (7 * 3600) / EVERY) < 12, calls + ' calls')
  // With one taxi it rings four times as seldom, or it would cost more than it brings.
  const one = run(world(saved(1), 9).fleet, 14 * 3600, { answer: 0 }).filter((n) => n.type === 'event').length
  assert.ok(one > 6 && one < 30, one + ' calls')
  assert.ok(new Set(a.filter((n) => n.type === 'event').map((n) => n.event.kind)).size >= 4)
})

test('fuel, service and repairs never eat what a good driver brings', () => {
  for (let seed = 1; seed < 12; seed++) {
    const w = purse(1e6), f = world(saved(1, () => ({ line: line(1, 'short'), driver: driver('Bra Solly', 4, 5, 2) })), seed).fleet
    const got = took(run(f, 20 * 3600, { answer: 0, wallet: w }))
    assert.ok(got > (1e6 - w.cash) * 2, 'seed ' + seed + ': ' + got + ' in, ' + (1e6 - w.cash) + ' out')
  }
})

test('three candidates a day, the same all day, and what they say of themselves is not always so', () => {
  const { fleet } = world(memory())
  let better = 0, n = 0
  for (let d = 0; d < 200; d++) {
    const list = fleet.applicants(d)
    assert.equal(list.length, 3)
    assert.deepEqual(list, fleet.applicants(d))
    assert.equal(new Set(list.map((x) => x.name)).size, 3)
    for (const x of list) { n++; for (const v of [x.skill, x.honesty, x.temper, ...x.says]) assert.ok(v >= 1 && v <= 5); assert.ok(x.says[0] >= x.skill && x.says[1] >= x.honesty && x.says[2] <= x.temper); if (x.says[0] > x.skill || x.says[1] > x.honesty) better++ }
  }
  assert.ok(better > n * 0.3 && better < n * 0.95)
})

test('behind one of them for a minute he knows what the driver is worth', () => {
  const { fleet } = world(saved(1, () => ({ driver: { ...driver('Bra Solly', 2, 1, 5), says: [4, 4, 2] } })))
  assert.deepEqual(fleet.taxis[0].driver.shown, [4, 4, 2])
  let told = 0
  for (let i = 0; i < RIDE * 2 + 4; i++) if (fleet.ride(1, 0.5)) told++
  assert.equal(told, 1)
  assert.deepEqual(fleet.taxis[0].driver.shown, [2, 1, 5])
  fleet.dismiss(1)
  assert.equal(fleet.taxis[0].known, false, 'the next one is a stranger again')
})

test('every call has answers that do what they say; the pound keeps a taxi until it is paid', () => {
  const call = (kind, extra = {}) => { const st = saved(1, () => ({ off: kind === 'breakdown' ? { kind, left: 500 } : kind === 'pound' ? { kind, left: 0 } : null, driver: { ...driver('Bra Solly', 3, 2, 3), ...extra } })), o = JSON.parse(st.m.get(FLEET_KEY)); o.event = { taxi: 1, kind, left: 500, missing: 400 }; st.m.set(FLEET_KEY, JSON.stringify(o)); return world(st).fleet }
  for (const kind of Object.keys(CALLS)) {
    const n = call(kind).options({ dispatcher: true }).length
    assert.ok(n >= 2 && n <= 3)
    for (let i = 0; i < n; i++) { const f = call(kind); assert.ok(f.event.text.length > 20); const r = f.answer(i, { dispatcher: true }); assert.ok(r.said.length > 5); assert.equal(f.event, null); assert.equal(f.answer(i), null) }
  }
  assert.equal(call('pound').answer(1), null, 'nobody at the dispatcher’s number')
  const f = call('breakdown')
  assert.equal(f.answer(1).tow, true)
  assert.equal(f.taxis[0].off.kind, 'breakdown')
  assert.ok(f.towed(1))
  assert.equal(f.taxis[0].off, null)
  assert.equal(call('short').answer(2).left, true)
  assert.equal(call('short', { temper: 1 }).answer(1).pay, 400)
  assert.ok(call('fight').answer(0).tension > 0)
  const p = call('pound')
  run(p, 3000)
  assert.equal(p.taxis[0].off.kind, 'pound')
  assert.equal(p.fetch(1, purse(COSTS.pound - 1)), false)
  assert.ok(p.fetch(1, purse(COSTS.pound)))
  // A breakdown nobody answers is mended in the end.
  const b = call('breakdown')
  assert.ok(run(b, 1000).some((n) => n.type === 'back'))
})

test('while the game is shut: a quarter of it, for four hours at most, and never twice', () => {
  const store = saved(4), clock = { ms: 1e12 }
  world(store, 1, clock).fleet.save()
  clock.ms += 3600e3 * 100
  const { fleet } = world(store, 1, clock), n = fleet.tick(1).find((x) => x.type === 'away')
  assert.ok(Math.abs(n.amount - fleet.rate(12) * 240 * AWAY.share) < 20)
  assert.equal(fleet.tick(1).length, 0)
  assert.equal(world(store, 1, clock).fleet.tick(1).length, 0, 'opened again at once')
  clock.ms -= 1e10
  assert.equal(world(store, 1, clock).fleet.tick(1).length, 0, 'a clock turned back')
})

test('saves with nine taxis, a missing driver or nonsense load safely', () => {
  assert.equal(world(saved(9, (i) => ({ driver: driver(NAMES[i % 8], 3, 3) }))).fleet.taxis.length, MOST)
  assert.equal(world(saved(2, () => ({ driver: undefined }))).fleet.taxis[0].driver, null)
  for (const bad of ['null', '[]', '{"taxis":7}', '{"taxis":[null,{"line":5},{"line":{"id":"a>b","length":"__proto__"}}]}', 'x', '{"event":{"taxi":1,"kind":"constructor"},"seen":"x","period":1e99,"next":-4}']) {
    const { fleet } = world(memory({ [FLEET_KEY]: bad }))
    assert.equal(fleet.taxis.length, 0)
    assert.deepEqual(run(fleet, 30), [])
  }
  const odd = world(saved(1, () => ({ driver: { ...driver('Bra Solly', 99, -4, NaN), name: 'Bra Solly' }, worn: -5, ridden: 'x' }))).fleet.taxis[0]
  assert.deepEqual([odd.driver.skill, odd.driver.honesty, odd.driver.temper, odd.worn, odd.ridden], [5, 1, 3, 0, 0])
})

// ---- everything that earns by itself, at its top -----------------------------------------------------------------------
test('IDLE: the business, the rent and the fleet, all at the top, in one hour of play', () => {
  const HOURS = 24
  // The fleet: eight taxis, the best drivers there are, long lines, every call answered with money.
  const w = purse(1e8), f = world(saved(8), 5).fleet, fleet = (took(run(f, HOURS * 3600, { hour: (i) => (i / 150) % 24, answer: 0, wallet: w })) - (1e8 - w.cash)) / HOURS
  // The rent: every home but the one he lives in, let to somebody. He lives in the cheapest.
  const clock = { t: 0 }, p = createProperty(memory(), { played: () => clock.t, hours: () => clock.t / 150, random: seeded(4) })
  for (const h of HOMES) p.buy(homeId(h), purse(1e12))
  let rent = 0
  for (let d = 0; d < HOURS * 10; d++) {
    for (const id of p.homes) if (!p.mayLet(id)) p.let(id, 0)
    clock.t += DAY
    for (const n of p.tick()) { if (n.type === 'rent') rent += n.amount; if (n.type === 'rates') { rent -= n.amount; p.settle(true) } if (n.type === 'problem') { rent -= p.costOf(n.id, 0); rent += p.answer(n.id, 0).pay } }
  }
  rent /= HOURS * 10
  // The business as it stands today: what its fronts wash into the wallet, everything bought.
  const biz = business()
  const sum = biz + rent + fleet
  console.log('    a day of play (an hour): the business (without the street and its taper) R' + Math.round(biz) + ', rent less rates R' + Math.round(rent) + ', the fleet R' + Math.round(fleet) + ', together R' + Math.round(sum))
  assert.ok(fleet > 60000 && fleet < 130000, 'fleet ' + fleet)
  assert.ok(rent > 400000 && rent < 700000, 'rent ' + rent)
  assert.ok(biz > 0 && fleet + rent < 800000, 'houses and taxis bring less than eight hundred thousand an hour, for 264 million of houses and nearly one of taxis')
  // Months of saving for the houses: what they bring never pays for them within a hundred hours of play.
  assert.ok(HOMES.reduce((n, h) => n + h.price, 0) / rent > 100)
})
// Every front bought and built up, everybody hired, washed once a minute, for four hours in which nobody defends a raid.
function business() {
  const e = createEmpire(memory()), free = () => true, random = seeded(8)
  for (const b of BUSINESSES) { e.buy(b.id, free); for (let i = 0; i < 4; i++) e.upgrade(b.id, free); for (const role of ['driver', 'accountant', 'lookout', 'security']) while (e.hire(b.id, role, free).ok); }
  let n = 0
  for (let i = 0; i < 4 * 3600; i++) { e.tick(1, { heat: 0, random }); if (i % 60 === 59) n += e.launder(1).net ?? 0 }
  return n / 4
}
