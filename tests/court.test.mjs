import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCourt, bail, weigh, verdictOf, COURT_KEY, SIT, CROWDED, LAWYER, DATE, IMPOUND, VERDICTS, SERVICE, DOUBLE, nightAt } from '../public/court.js'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647)
const make = (o = {}) => { const s = store(); return { s, c: createCourt(s, { random: () => o.luck ?? 0.5 }) } }
const good = { early: 0.5, docket: 0, shootings: 0, damage: 0, blood: 'sober', hero: 0, cash: 10000 }

test('one and two stars stay a fine at the roadside; from three there is a cell with four ways out and one is free', () => {
  const { c } = make()
  assert.equal(c.book({ stars: 1, hours: 10 }), null)
  assert.equal(c.book({ stars: 2, hours: 10 }), null)
  assert.ok(c.book({ stars: 2.2, hours: 10 }), 'the third star was already coming')
  const list = c.choices({ cash: 0 })
  assert.equal(list.length, 4)
  assert.deepEqual(list.filter((x) => x.can).map((x) => x.id), ['sit'])
  assert.equal(list.find((x) => x.id === 'sit').price, 0)
  assert.ok(list.filter((x) => !x.can).every((x) => x.why), 'and it says why not')
})

test('the prices: a base, so much a star and two percent of what he has', () => {
  assert.equal(bail(3, 0), 4200)
  assert.equal(bail(5, 100000), 8000)
  assert.equal(bail(3, 0, 2), 8400)
  for (let k = 3; k < 8; k++) assert.ok(bail(k + 1, 0) > bail(k, 0))
})

test('never two waits in a row', () => {
  const { c } = make()
  c.book({ stars: 4, hours: 10 })
  assert.equal(c.settle('sit', 10).hours, SIT)
  c.book({ stars: 4, hours: 20 })
  assert.equal(c.choices({ hours: 20 }).find((x) => x.id === 'sit').hours, CROWDED)
  assert.equal(c.settle('sit', 20).hours, CROWDED)
  c.book({ stars: 4, hours: 100 })
  assert.equal(c.settle('sit', 100).hours, SIT)
})

test('the pound: from six stars, and never the last car he can drive', () => {
  const { c } = make()
  c.book({ stars: 5, hours: 0, vehicle: 2, cars: 3, value: 120000 })
  c.settle('bail', 0)
  assert.equal(c.pound.length, 0)
  c.book({ stars: IMPOUND, hours: 0, vehicle: 2, cars: 0, value: 120000 })
  assert.ok(c.booked.last)
  c.settle('bail', 0)
  assert.equal(c.pound.length, 0, 'it was the only one')
  c.book({ stars: 8, hours: 0, vehicle: 2, cars: 1, value: 120000 })
  c.settle('bail', 0)
  assert.ok(c.holds(2))
  assert.equal(c.fee(2, 0), 12100)
  assert.equal(c.fee(2, 49), 13300)
  assert.equal(c.fee(2, 1e5), c.fee(2, 240), 'it stops growing')
  assert.ok(c.release(2))
  assert.equal(c.fee(2, 0), 0)
})

test('out on bail already: the second one is half, and the truck takes no second car', () => {
  const { c } = make()
  c.book({ stars: 6, hours: 10, vehicle: 1, cars: 3, value: 100000 })
  const first = c.choices({ cash: 50000 })
  c.settle('lawyer', 10)
  assert.ok(c.holds(1))
  c.book({ stars: 6, hours: 20, vehicle: 2, cars: 2, value: 100000 })
  const then = c.choices({ cash: 50000, hours: 20 })
  for (const id of ['bail', 'lawyer']) assert.ok(Math.abs(then.find((x) => x.id === id).price - first.find((x) => x.id === id).price / 2) <= 25, id)
  c.settle('bail', 20)
  assert.ok(!c.holds(2) && c.pound.length === 1)
})

test('broken out it is only his when he has shaken them off', () => {
  const { s, c } = make()
  c.book({ stars: 7, hours: 0, vehicle: 3, cars: 1, value: 38000 })
  c.settle('sit', 0)
  assert.ok(c.breakOut(3))
  assert.equal(c.running, 3)
  assert.ok(createCourt(s).holds(3) && createCourt(s).running === null, 'who leaves in the middle of it has not got it')
  c.breakOver(false)
  assert.ok(c.holds(3))
  c.breakOut(3)
  assert.equal(c.breakOver(true), 3)
  assert.ok(!c.holds(3))
  assert.ok(nightAt(22) && nightAt(2) && !nightAt(12))
})

test('two days to the hearing; it is told the evening before and that morning, and a skip of the clock stops at the doors', () => {
  const { c } = make()
  c.book({ stars: 3, hours: 15 })
  const { date } = c.settle('bail', 15)
  assert.equal(date, 57) // nine o'clock two days on
  assert.equal(c.phase(20), 'later')
  assert.equal(c.tick(30), null)
  assert.equal(c.tick(43), 'evening')
  assert.equal(c.tick(43), null)
  assert.equal(c.tick(54.2), 'morning')
  assert.equal(c.limit(54, 3), 1.5)
  assert.equal(c.limit(50, 3), 3)
  assert.equal(c.limit(56, 3), 0)
  assert.equal(c.limit(50, -3), -3, 'back is allowed')
  assert.equal(c.phase(56), 'open')
  assert.equal(c.phase(57.5), 'late')
})

test('who does not turn up has a warrant out, and can hand himself in or be caught', () => {
  const { s, c } = make()
  c.book({ stars: 3, hours: 0 })
  c.settle('sit', 0)
  assert.equal(c.tick(c.case.due + DATE.late + 0.1), 'missed')
  assert.ok(c.warrant && createCourt(s).warrant)
  assert.equal(c.tick(400), null, 'said once')
  const late = c.weigh(good)
  assert.ok(late.parts.some(([why]) => /by yourself/.test(why)))
  assert.ok(c.hear(good, 'silent', 400))
  assert.ok(!c.warrant && !c.case)
  // Caught with one, even at one star, is a cell.
  c.book({ stars: 3, hours: 400 }); c.settle('sit', 400)
  const heard = [500, 500, 500].map((t) => c.tick(t))
  assert.ok(heard.includes('missed'))
  assert.ok(c.book({ stars: 1, hours: 600 })?.warrant)
  assert.ok(!c.warrant)
  c.settle('sit', 600)
  assert.ok(c.case.due > 624)
})

test('a second arrest goes on the same roll, and a hearing he cannot reach from the cell is put off', () => {
  const { c } = make()
  c.book({ stars: 3, hours: 10 }); c.settle('lawyer', 10)
  const due = c.case.due
  c.book({ stars: 5, hours: 14 }); c.settle('bail', 14)
  assert.equal(c.case.due, due)
  assert.equal(c.case.counts, 2)
  assert.equal(c.case.stars, 5)
  assert.ok(c.case.lawyer, 'he is still paid')
  c.book({ stars: 3, hours: due - 3 }); c.settle('sit', due - 3)
  assert.ok(c.case.due > due + 24)
})

test('a case can be moved once', () => {
  const { c } = make()
  c.book({ stars: 3, hours: 10 }); c.settle('bail', 10)
  const due = c.case.due
  assert.ok(c.move(20) && c.case.due === due + 24 && !c.move(21))
})

test('the magistrate: a lawyer, the clock, a clean car and a sober driver all count, and so does the docket', () => {
  const base = weigh({ ...good, stars: 3, counts: 1 }).score
  assert.ok(weigh({ ...good, stars: 3, counts: 1, lawyer: true }).score === base + 20)
  for (const worse of [{ early: -0.5 }, { damage: 0.7 }, { blood: 'tipsy' }, { blood: 'drunk' }, { docket: 3 }, { shootings: 1 }, { stars: 7 }, { counts: 3 }, { priors: 2 }, { raid: true }, { handed: true }]) assert.ok(weigh({ ...good, stars: 3, counts: 1, ...worse }).score < base, JSON.stringify(worse))
  assert.ok(weigh({ ...good, stars: 3, hero: 3 }).score > base)
  const r = weigh({ ...good, stars: 4, docket: 2 })
  assert.equal(r.score, r.parts.reduce((n, [, k]) => n + k, 0), 'what is shown adds up')
})

test('four verdicts, each with what it says it does', () => {
  assert.deepEqual([90, 75, 74, 50, 49, 32, 31, 0].map((n) => verdictOf(n).id), ['dismissed', 'dismissed', 'fine', 'fine', 'service', 'service', 'suspended', 'suspended'])
  const hear = (f, plea = 'silent', luck = 0.9) => { const { c } = make({ luck }); c.book({ stars: 3, hours: 10 }); c.settle(f.lawyer ? 'lawyer' : 'bail', 10); return [c, c.hear({ ...good, ...f }, plea, c.case.due - 0.5), c.case] }
  const [, v] = hear({ lawyer: true })
  assert.equal(v.id, 'dismissed'); assert.equal(v.docket, -60)
  assert.equal(hear({ lawyer: true }, 'guilty')[1].id, 'fine', 'nobody who pleads guilty is told he did nothing')
  const [, f] = hear({ cash: 200000 })
  assert.equal(f.id, 'fine'); assert.equal(f.fine, 10000)
  const [c2, sv] = hear({ docket: 5, damage: 0.3 })
  assert.equal(sv.id, 'service'); assert.equal(c2.service.left, SERVICE.jobs)
  assert.deepEqual(c2.served(), { left: 2, done: false })
  c2.served(); assert.ok(c2.served().done && !c2.service)
  const [c3, sp] = hear({ docket: 5, damage: 0.8, blood: 'drunk' })
  assert.equal(sp.id, 'suspended'); assert.ok(c3.double(60))
  c3.book({ stars: 3, hours: 60 })
  assert.equal(c3.choices({ cash: 0 })[0].price, 8400)
  c3.settle('sit', 60)
  assert.ok(!c3.double(70), 'and it is used up')
})

test('service left undone turns into a suspended sentence', () => {
  const { c } = make()
  c.book({ stars: 3, hours: 10 }); c.settle('bail', 10); c.hear({ ...good, docket: 5, damage: 0.3 }, 'silent', 57)
  assert.equal(c.tick(57 + SERVICE.hours + 1), 'service')
  assert.ok(c.double(140) && !c.double(140 + DOUBLE))
})

test('light: nothing but the fine, and what was open is let go', () => {
  const { s, c } = make()
  c.book({ stars: 8, hours: 0, vehicle: 2, cars: 1, value: 1000 }); c.settle('sit', 0)
  c.mode = 'light'
  assert.ok(!c.case && !c.pound.length)
  assert.equal(c.book({ stars: 8, hours: 0 }), null)
  c.flee(5, 0); assert.equal(c.fled, null)
  assert.equal(createCourt(s).mode, 'light')
})

test('who leaves in a chase is remembered; a cell he has not left is still there next time', () => {
  const { s, c } = make()
  c.flee(3.4, 2)
  assert.deepEqual(createCourt(s).fled, { stars: 4, vehicle: 2 })
  c.forgive(); assert.equal(createCourt(s).fled, null)
  c.book({ stars: 5, hours: 3, place: 'Hillbrow', officer: 'Quiet Mabena' })
  assert.equal(createCourt(s).booked.officer, 'Quiet Mabena')
  assert.equal(createCourt(s).choices({ cash: 0 }).length, 4)
})

test('a damaged save never throws and keeps what is good', () => {
  for (const bad of ['', '{', 'null', '[]', '7', '{"case":7,"pound":{},"booked":[]}', '{"pound":[null,{"vehicle":"x"},{"vehicle":2,"since":4,"value":-3},{"vehicle":2,"since":9}],"mode":"wild","warrant":true,"service":{"left":-1}}']) {
    const c = createCourt(store({ [COURT_KEY]: bad }))
    assert.equal(c.mode, 'full'); assert.ok(!c.warrant && !c.service && !c.case && !c.booked)
    assert.ok(c.pound.length <= 1)
  }
  assert.ok(createCourt(store({ [COURT_KEY]: '{"pound":[{"vehicle":2,"since":4}]}' })).holds(2))
  assert.ok(createCourt({ getItem() { throw 1 }, setItem() { throw 1 } }).book({ stars: 4, hours: 0 }))
  assert.ok(createCourt(undefined).book({ stars: 4, hours: 0 }))
})
