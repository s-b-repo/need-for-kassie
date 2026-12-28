import test from 'node:test'
import assert from 'node:assert/strict'
import { TAPER, tapered } from '../public/empire.js'
import { BUSY, LAYERS, VIEW_KEY, createViewPrefs } from '../public/viewprefs.js'
import { createFeatures } from '../public/features.js'
import { FEATURES } from '../public/featureList.js'
import { createStokvel, TRUST, ROUND } from '../public/stokvel.js'
import { createVisions, JOBS, AGAIN } from '../public/visions.js'

const memory = (m = new Map()) => ({ m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) })

test('a bigger business always brings more, and never as much more as it did', () => {
  assert.equal(tapered(TAPER.from), TAPER.from)
  let last = 0
  for (let r = 100; r < 400000; r *= 1.3) { const t = tapered(r); assert.ok(t > last && t <= r); last = t }
  assert.ok(tapered(150000) < 55000)
})

test('the layers of the map are features that exist, each in one layer', () => {
  const ids = FEATURES.map(([id]) => id), all = LAYERS.flatMap((l) => l.features)
  for (const id of all) assert.ok(ids.includes(id), id)
  assert.equal(new Set(all).size, all.length)
  assert.ok(!all.includes('manhunt') && !all.includes('goals'), 'the search ring is always drawn')
})

test('what he hides and sets is kept, and rubbish is not', () => {
  const store = memory(), view = createViewPrefs(store)
  assert.equal(view.get('traffic', 3500), 3500)
  view.set('traffic', 1000); view.set('unrest', false); view.set('effects', 9); view.show('law', false); view.show('nothing', false)
  const again = createViewPrefs(store)
  assert.deepEqual([again.get('traffic', 3500), again.get('unrest', true), again.get('effects', 2), again.shows('law'), again.shows('taxi'), again.hidden], [1000, false, 2, false, true, 1 + BUSY.length])
  assert.ok(again.skip.has('court') && !again.skip.has('taxi'))
  assert.equal(createViewPrefs(store, { low: true }).get('traffic', 650), 650, 'the low preset has its own')
  again.showAll(false); assert.equal(again.hidden, LAYERS.length)
  again.showAll(true); assert.equal(again.skip.size, 0)
  for (const bad of ['{', '[]', '{"set":7,"off":{}}', '{"set":{"traffic":"x"},"off":["law","zz"]}']) assert.equal(createViewPrefs(memory(new Map([[VIEW_KEY, bad]]))).get('traffic', 1), 1)
})

test('a hidden feature draws nothing and the others still do', () => {
  const f = createFeatures(), seen = []
  for (const id of ['a', 'b']) f.add(id, { map: () => seen.push(id), marks: () => [id] })
  f.run('map', 1, 2, new Set(['a']))
  assert.deepEqual(seen, ['b'])
  assert.deepEqual(f.gather('marks', undefined, undefined, new Set(['b'])), ['a'])
  assert.deepEqual(f.gather('marks'), ['a', 'b'])
})

test('leaving a stokvel: his money less one round, or the rest of a pot he has had', () => {
  let t = 0
  const make = (first) => {
    t = 0
    const purse = { cash: 1e6, take(n) { this.cash -= n; return true }, give(n) { this.cash += n } }
    for (let seed = 1; seed < 400; seed++) {
      let s = (seed * 48271 * 7919) % 2147483647
      const club = createStokvel(memory(), { played: () => t, random: () => ((s = (s * 16807) % 2147483647) / 2147483647), date: () => new Date(2026, 5, 1) })
      club.join(0)
      if (first ? club.mine === 0 : club.mine > 5) return { club, purse }
    }
  }
  const go = ({ club, purse }, rounds) => { for (let i = 0; i < rounds; i++) { club.pay(purse); t += ROUND + 1; club.frame(purse) } }
  const a = make(false), rand = a.club.club.rand
  go(a, 3)
  const trust = a.club.trust, before = a.club.envelope
  assert.deepEqual(a.club.leave(a.purse), { back: 2 * rand, debt: 0 })
  assert.equal(a.club.envelope - before, 2 * rand)
  assert.equal(a.club.trust, trust + TRUST.left)
  assert.equal(a.club.in, false)
  assert.equal(a.club.leave(a.purse), null)
  const b = make(true)
  go(b, 1)
  const cash = b.purse.cash
  assert.deepEqual(b.club.leave(b.purse), { back: 0, debt: 0 })
  assert.equal(cash - b.purse.cash, 9 * rand, 'the nine rounds he still owes')
})

test('Zakes asks again when all five are done, for half', () => {
  const store = memory(new Map([['need-for-kassie:visions:1', JSON.stringify({ done: JOBS.slice(1).map((j) => j.id) })]]))
  const some = createVisions({ root: null, storage: store })
  assert.equal(some.again(), null, 'not while a new one waits')
  store.setItem('need-for-kassie:visions:1', JSON.stringify({ done: JOBS.map((j) => j.id) }))
  const v = createVisions({ root: null, storage: store, random: () => 0.99 })
  assert.equal(v.next(), null)
  const j = v.again()
  assert.equal(j.pay, JOBS.at(-1).pay / 2)
  assert.equal(j.text, AGAIN[j.id])
  assert.equal(v.start(j.id, true).pay, j.pay)
  assert.equal(v.again(), null, 'one at a time')
  for (const x of JOBS) assert.ok(AGAIN[x.id])
})

