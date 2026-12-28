import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGantry, rush, TOLLS_KEY, DODGES, SIGHT, SCRAP, CLEAN, LANE, LETTERS, TEST, LETTER } from '../public/gantry.js'
import { createLicence, THRESHOLD } from '../public/cameras.js'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const purse = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })

test('a toll that is not paid goes on the account at three times the fee and a stamp', () => {
  const s = store(), g = createGantry(s)
  assert.deepEqual(g.missed(20, 10), { added: 120, owed: 120, wait: false })
  assert.equal(createGantry(s).owed, 120)
  const w = purse(100)
  assert.equal(g.pay(w), 0)
  w.cash = 500
  assert.equal(g.pay(w), 120); assert.equal(g.owed, 0); assert.equal(w.cash, 380)
})

test('after five dodges a patrol waits past the next gate, once', () => {
  const g = createGantry(store())
  for (let i = 1; i <= DODGES; i++) assert.equal(g.missed(10, 5, true).wait, i === DODGES)
  assert.ok(g.waiting); g.met(); assert.ok(!g.waiting)
  assert.ok(!g.missed(10, 5, false).wait, 'being broke is not dodging')
})

test('from five thousand rand he is stopped on sight, but not while the tolls are scrapped', () => {
  const g = createGantry(store())
  while (g.owed < SIGHT) g.missed(50, 1)
  assert.ok(g.wanted(1))
  let h = 1
  while (g.tick(h)?.type !== 'scrapped') h += 1
  assert.ok(!g.wanted(h) && g.fee(30, h) === 0 && g.missed(30, h).added === 0)
  assert.equal(g.tick(h + 5), null, 'no letters either')
  assert.equal(g.tick(h + SCRAP.hours).type, 'back')
  assert.ok(g.wanted(h + SCRAP.hours) && g.fee(30, h + SCRAP.hours) === 30)
})

test('the tolls are scrapped about every twenty days, for two', () => {
  const g = createGantry(store()), days = []
  for (let h = 0; h < 24 * 200; h += 0.5) if (g.tick(h)?.type === 'scrapped') days.push(h / 24)
  assert.equal(days.length, 10)
  for (let i = 1; i < days.length; i++) assert.ok(days[i] - days[i - 1] > 8 && days[i] - days[i - 1] < 32)
})

test('the letters come one a day and get ruder, and none is repeated before the last', () => {
  const g = createGantry(store()), got = []
  g.missed(20, 0)
  for (let h = 0; h < 24 * 5; h += 0.25) { const n = g.tick(h); if (n?.type === 'letter') got.push(n.text) }
  assert.equal(new Set(got).size, got.length)
  assert.ok(got.length >= 5 && got[0] === LETTERS[0])
  assert.ok(LETTERS.every((t) => t.includes('{owed}')))
  assert.ok(LETTER > 12)
})

test('three stops without a licence, and it begins again when he has it back', () => {
  const g = createGantry(store())
  assert.deepEqual([g.stopped(), g.stopped(), g.stopped()], [1, 2, 3])
  g.fresh(); assert.equal(g.stopped(), 1)
})

test('thirty clean minutes, only while he drives, and from the start after an offence', () => {
  const g = createGantry(store())
  assert.ok(!g.clean(CLEAN - 1, true) && !g.clean(100, false) && g.clean(2, true))
  g.clean(900, true); g.dirty(); assert.equal(g.cleanFor, 0)
})

test('the bus lane: six seconds, only in the rush hour, and not twice in a row', () => {
  const g = createGantry(store()), run = (n, there, busy) => { let hit = 0; for (let i = 0; i < n * 10; i++) hit += g.lane(0.1, there, busy); return hit }
  assert.equal(run(30, true, false), 0)
  assert.equal(run(LANE.seconds - 1, true, true), 0)
  assert.equal(run(2, true, true), 1)
  assert.equal(run(40, true, true), 0)
  assert.ok(rush(7, 1) && !rush(7, 0) && !rush(12, 3) && rush(17, 5))
})

test('the test takes points off, and with them the suspension', () => {
  const l = createLicence(store())
  for (let i = 0; i < 3; i++) l.speeding(150, 60, 10)
  assert.ok(l.points > THRESHOLD && l.suspended(11))
  assert.equal(l.credit(TEST.points, 11), 6)
  assert.equal(l.points, 12)
  assert.ok(!l.suspended(11))
  assert.equal(l.credit(50, 11), 12, 'never below nothing')
  l.ticket(500, 0, 'Bus lane', 20)
  assert.equal(l.owed(20).at(-1).due, 250)
})

test('the examiner who can be paid is a sting about one time in seven', () => {
  const g = createGantry(store())
  assert.equal(g.exam(0.1), 'sting'); assert.equal(g.exam(0.2), 'pass')
})

test('damaged saves', () => {
  for (const bad of ['{', '[]', '7', '{"owed":"x","dodged":-4,"letters":1e99,"frozenUntil":null}']) {
    const g = createGantry(store({ [TOLLS_KEY]: bad }))
    assert.ok(g.owed === 0 && g.dodged === 0 && Number.isFinite(g.missed(10, 5).owed))
  }
})
