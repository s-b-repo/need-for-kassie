import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createInvestigation, KINDS, PINS, PIN, FULL, LEFT, KEY, FRIENDS } from '../public/investigation.js'
import { createCaseLife, WARN } from '../public/caselife.js'
import { HOUR } from '../public/worldclock.js'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const see = (inv) => { inv.glance(); return Object.fromEntries(inv.board.map((k) => [k.id, k.pins])) }

test('what he does pins its own corner, and the file is the whole of it', () => {
  const inv = createInvestigation(store(), { random: seeded() })
  assert.ok(inv.board.length === 6 && inv.board.every((k) => k.pins === null), 'he knows nothing yet')
  inv.note('shot-unit')
  assert.deepEqual(see(inv), { plates: 0, car: 0, hideouts: 0, friends: 0, money: 0, shells: 3 })
  assert.equal(inv.state.file, 18)
  inv.note('escaped', { peak: 5 }); inv.note('hot-job'); inv.note('hot-job')
  assert.ok(see(inv).plates >= 1 && see(inv).money === 1)
  assert.ok(inv.board.every((k) => k.pins <= PINS && k.cure))
})

test('he sees only what he found out, and the most useful corners first', () => {
  const inv = createInvestigation(store(), { random: seeded() })
  inv.note('shot-unit')
  assert.ok(inv.glance(3).includes('shells'))
  assert.equal(inv.board.filter((k) => k.pins !== null).length, 3)
  inv.glance(3)
  assert.equal(inv.board.filter((k) => k.pins !== null).length, 6)
})

test('an old save with one number goes over the whole board', () => {
  const s = store({ [KEY]: JSON.stringify({ file: 60, turned: 'Lucky', inbox: [] }) }), inv = createInvestigation(s, { random: seeded() })
  assert.equal(Math.round(inv.state.file), 60)
  assert.deepEqual(Object.values(see(inv)), [1, 1, 1, 1, 1, 1])
  assert.equal(inv.state.turned, 'Lucky')
  assert.equal(Math.round(createInvestigation(s).state.file), 60)
})

test('every corner has an answer, and it holds for a while', () => {
  const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file: 70, turned: 'Lucky' }) }), { random: seeded() })
  for (let i = 0; i < 5; i++) inv.frame(1, { docket: 4 })
  assert.deepEqual(inv.look({ vehicle: 1, paint: 2, plate: 'A' }, 3), [])
  assert.deepEqual(inv.look({ vehicle: 1, paint: 3, plate: 'B' }, 3), ['car', 'plates'])
  assert.deepEqual(inv.look({ vehicle: 1, paint: 2, plate: 'C' }, 3), [], 'once a day')
  assert.equal(inv.burner(), 'Lucky')
  assert.equal(inv.state.turned, null)
  inv.morning(3)
  assert.deepEqual(inv.morning(4, { armed: true }).sort(), ['hideouts', 'money'])
  assert.deepEqual(inv.morning(4), [], 'once a day')
  assert.ok(inv.morning(5).includes('shells'))
  const low = inv.state.file
  for (let i = 0; i < 300; i++) inv.frame(1, { docket: 4 })
  assert.ok(inv.state.file < low + 6 && inv.state.turned === null, 'the docket does not fill it straight up again')
})

test('money: a lot at once is noticed, small amounts are not; and never on somebody nobody looks at', () => {
  const clean = createInvestigation(store())
  clean.spent(400000)
  assert.equal(clean.state.file, 0)
  const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file: 20 }) }))
  inv.spent(24000)
  assert.equal(Math.round(inv.state.file), 20)
  inv.spent(400000)
  assert.equal(Math.round(inv.state.file), 26)
  inv.morning(1)
  assert.ok(!inv.morning(2).includes('money'), 'not on the day he did it')
})

test('the truth pins it and sets an ambush; a lie takes the tail off and makes a decoy', () => {
  for (const [choice, type] of [['honest', 'ambush'], ['lie', 'decoy']]) {
    let done = false
    for (let seed = 3; seed < 60 && !done; seed++) {
      const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file: 60 }) }), { random: seeded(seed) })
      let ask = null, tail = false
      for (let i = 0; i < 6000 && !(ask && tail); i++) { for (const n of inv.frame(1, { docket: 5, cruising: true })) if (n.type === 'message' && n.message.replies) ask = n.message; tail = !!inv.state.tail }
      if (!ask || !tail) continue
      done = true
      assert.ok(ask.replies.every((r) => r.hint))
      const file = inv.state.file, news = inv.reply(ask.id, choice)
      assert.ok(news.some((n) => n.type === type))
      if (choice === 'honest') { assert.ok(inv.state.file > file); assert.ok(KINDS.some((k) => k.id === news.find((n) => n.type === type).about)) } else {
        assert.equal(inv.state.tail, null)
        for (let i = 0; i < 470; i++) assert.ok(!inv.frame(1, { docket: 5, cruising: true }).some((n) => n.type === 'tail-start'))
      }
    }
    assert.ok(done, choice)
  }
})

test('the warrant is signed once; after the raid seven pins are left', () => {
  const s = store(), inv = createInvestigation(s, { random: seeded() })
  let signed = 0
  for (let i = 0; i < 12; i++) signed += inv.note('shot-officer').filter((n) => n.type === 'warrant').length
  assert.equal(signed, 1)
  assert.ok(inv.raid && createInvestigation(s).raid, 'and it is remembered')
  inv.raidOver()
  assert.ok(!inv.raid && inv.state.file < FULL)
  assert.ok(Object.values(see(inv)).reduce((a, n) => a + n, 0) <= LEFT)
  assert.ok(Math.abs(inv.state.file - LEFT * PIN) < 0.1)
})

test('another friend is turned later, never the one who confessed', () => {
  const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file: 70, turned: 'Lerato' }) }), { random: seeded(4) })
  inv.burner()
  assert.equal(inv.loyal.length, FRIENDS.length - 1)
  for (let i = 0; i < 4200; i++) inv.frame(1, { docket: 5, marked: 3 })
  assert.ok(inv.state.turned && inv.state.turned !== 'Lerato')
})

test('nobody says the same thing twice before everything has been said', () => {
  const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file: 20 }) }), { random: seeded(5) }), heard = []
  for (let i = 0; i < 400 && heard.length < 16; i++) { const l = inv.overheard(); if (l) heard.push(l) }
  assert.equal(new Set(heard).size, 16)
  const asked = []
  for (let i = 0; i < 9000 && asked.length < 18; i++) { for (const n of inv.frame(1, { docket: 2 })) if (n.type === 'message' && !n.message.weird) asked.push(n.message.text) }
  assert.ok(asked.length >= 15, String(asked.length))
  assert.equal(new Set(asked).size, asked.length)
})

test('damaged saves', () => {
  for (const bad of ['{', '[]', '{"ev":{"plates":"x","car":1e9},"known":{"car":99},"used":{"asking":["a"]},"gone":[3],"look":4,"day":"x"}']) { const inv = createInvestigation(store({ [KEY]: bad })); inv.frame(1, { docket: 3 }); inv.glance(); assert.ok(inv.state.file >= 0 && inv.state.file <= FULL && inv.board.every((k) => k.pins <= PINS)) }
})

// A city with only what caselife.js touches: a car, a clock, a chase and one endless street.
function city({ file = 99, turned = 'Lucky', hour = 3, state = {} } = {}) {
  const inv = createInvestigation(store({ [KEY]: JSON.stringify({ file, turned, raid: true, ...state }) }), { random: seeded(9) }), log = { texts: [], said: [], raised: [], court: 0 }
  const h = {
    cases: { inv, text: (from, body) => log.texts.push([from, body]) }, calendar: { day: 1, get total() { return this.day * 24 + h.hour } }, hour, now: 0, night: 1,
    car: { x: 0, z: 0, h: 0 }, chase: { heat: 0 }, build: { vehicle: 1, paint: 1 }, plate: () => 'A', guns: { gun: { owned: true } }, stock: {}, F: {}, job: null, bust: null, low: false, random: seeded(3),
    city: { nearestRoad: (x, z) => ({ x, z, h: 0, e: { width: 8 } }) }, actors: { add: (o) => ({ car: o, remove() {} }) },
    say: (t) => log.said.push(t), schedule: (fn) => fn(), showCallout() {}, deeds: { add() {}, count: () => 1 }, features: { get: () => ({ raid: () => log.court++ }) }, quiet: () => !h.job && !h.chase.heat, suburbAt: () => ['Here'],
    raiseChase(n) { h.chase.heat = Math.max(h.chase.heat, n); log.raised.push(h.hour) },
  }
  const life = createCaseLife(h)
  const run = (seconds, dt = 0.5) => { for (let t = 0; t < seconds; t += dt) { h.now += dt; h.hour += dt / HOUR; if (h.hour >= 24) { h.hour -= 24; h.calendar.day++ } life.frame(dt) } }
  return { h, inv, life, log, run }
}

test('the raid comes at five and not before, ninety seconds after a friend has warned him', () => {
  const { h, life, log, run } = city()
  run(HOUR)
  assert.equal(log.texts.length, 0)
  run(HOUR - WARN + 1)
  assert.equal(log.texts.length, 1)
  assert.notEqual(log.texts[0][0], 'Lucky', 'not the one who works for them')
  assert.equal(life.raid, 'warned')
  run(WARN - 5); assert.equal(log.raised.length, 0)
  run(6)
  assert.equal(life.raid, 'on')
  assert.ok(log.raised.length === 1 && Math.abs(log.raised[0] - 5) < 0.05)
  // Out of the ring and lost: seven pins, and not again that day.
  h.car.x = 500; run(2); h.chase.heat = 0; run(2)
  assert.equal(life.raid, 'none')
  assert.equal(h.cases.inv.raid, false)
})

test('nobody loyal left: no warning. Caught inside: raid stays live until noted busted', () => {
  const { life, log, run } = city({ state: { gone: FRIENDS.filter((f) => f !== 'Lucky') } })
  run(2 * HOUR + 2)
  assert.equal(log.texts.length, 0)
  assert.equal(life.raid, 'on')
  // heard('busted') fires before bribe/sting resolution and must not close the raid or leak court.raid().
  assert.equal(life.heard, undefined)
  assert.equal(log.court, 0)
  assert.equal(life.raid, 'on')
  // courtlife.caught() reads case.raid === 'on' before noted('busted') closes the raid.
  life.noted('busted')
  assert.equal(log.court, 0)
  assert.equal(life.raid, 'none')
  assert.equal(life.inv.raid, false)
})

test('a job holds it back, to the next dawn if it takes that long', () => {
  const { h, life, log, run } = city()
  h.job = { id: 'x' }
  run(3 * HOUR)
  assert.ok(log.raised.length === 0 && log.texts.length === 0)
  h.job = null
  run(2 * HOUR)
  assert.equal(log.raised.length, 0, 'not at seven in the morning')
  run(21 * HOUR + 5)
  assert.equal(life.raid, 'on')
})
