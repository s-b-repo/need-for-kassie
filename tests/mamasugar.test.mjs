import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createSugar, look, BOX, REST, PAY, FREE, DEBT, FOUND, PARTIES, SUGAR_KEY } from '../public/mamasugar.js'
import { ITEMS, bootOf } from '../public/inventory.js'
import { sceneOf } from '../public/saga.js'

const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

test('the shop opens once, rests after a run, and what he does is kept', () => {
  let t = 5000
  const box = store(), s = createSugar(box, { played: () => t })
  assert.equal(s.state, 'hidden')
  assert.equal(s.ready, false)
  assert.equal(s.find(), true)
  assert.equal(s.find(), false)
  assert.ok(s.ready)
  s.took(3)
  assert.equal(s.ready, false, 'one load at a time')
  assert.equal(createSugar(box, { played: () => t }).carrying, 3)
  s.delivered(3, 2500)
  assert.equal(s.wait, REST)
  t += REST
  assert.ok(createSugar(box, { played: () => t }).ready)
})

test('boxes: three at first, more for somebody who comes back, never more than the boot holds', () => {
  let t = 0
  const s = createSugar(store(), { played: () => (t += REST) })
  s.find()
  assert.equal(s.boxes(24), 3)
  assert.equal(s.boxes(5), 0, 'a handbag, not a boot')
  for (let i = 0; i < 20; i++) s.delivered(3, 2000)
  assert.equal(s.boxes(24), BOX.most)
  assert.equal(s.boxes(10), 5)
  assert.ok(s.boxes(bootOf(0)) >= BOX.least)
  assert.equal(BOX.size, ITEMS[BOX.id].size)
  assert.equal(BOX.value, ITEMS[BOX.id].value)
})

test('the money: a run stays between its limits, and every third brings half of the three on top', () => {
  const s = createSugar(store())
  s.find()
  for (const n of [3, 5, 8]) for (const m of [0, 3000, 9000, 60000]) assert.ok(s.pay(n, m) >= PAY.least && s.pay(n, m) <= PAY.most)
  assert.ok(s.pay(8, 5000) > s.pay(3, 5000))
  assert.equal(s.delivered(3, 2000).bonus, 0)
  assert.equal(s.delivered(3, 3000).bonus, 0)
  assert.equal(s.delivered(3, 4000).bonus, 4500)
  assert.equal(s.delivered(3, 4000).bonus, 0, 'and it starts again')
})

test('a load that is found costs two runs for nothing, and they do not count for the envelope', () => {
  const s = createSugar(store())
  s.find()
  s.took(3)
  assert.equal(s.lost().owed, FREE)
  assert.equal(s.carrying, 0)
  assert.equal(s.pay(5, 4000), 0)
  assert.deepEqual(s.delivered(5, 0), { runs: 1, free: true, bonus: 0 })
  assert.equal(s.toEnvelope, 3)
  s.delivered(5, 0)
  assert.ok(s.pay(5, 4000) > 0)
  for (let i = 0; i < 9; i++) s.lost()
  assert.equal(s.owed, DEBT)
  s.back()
  assert.equal(s.owed, DEBT, 'a load that came back is no new debt')
})

test('after the raid she never gives again, and only somebody she knew is told off for it', () => {
  const box = store(), s = createSugar(box)
  s.find(); s.lost()
  assert.equal(s.raid(), true)
  assert.equal(s.raid(), false)
  assert.equal(s.owed, 0)
  assert.equal(s.find(), false)
  assert.equal(createSugar(box).state, 'closed')
  const other = createSugar(store())
  assert.equal(other.raid(), false)
  assert.equal(other.find(), false, 'there is a chain on the door')
})

test('the four scenes exist, are recorded, and play once', () => {
  const lines = JSON.parse(readFileSync(new URL('../public/assets/soundstage.json', import.meta.url))).lines, s = createSugar(store())
  for (const id of ['sweets-first', 'sweets-paid', 'sweets-lost', 'sweets-raid']) {
    assert.ok(sceneOf(id).lines.length >= 3, id)
    assert.ok(lines.some((l) => l.cues.includes('scene-' + id) && l.audio), id)
    assert.equal(s.scene(id), true)
    assert.equal(s.scene(id), false)
  }
})

test('the constable at the roadside mostly finds sweets; a spoilt save is a new start', () => {
  let n = 0, seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 4000; i++) if (look(random) === 'found') n++
  assert.ok(Math.abs(n / 4000 - FOUND) < 0.03)
  for (const bad of ['{', 'null', '[]', '{"runs":"x","owed":-4,"state":"king","scenes":7}']) { const s = createSugar(store({ [SUGAR_KEY]: bad })); assert.equal(s.state, 'hidden'); assert.equal(s.owed, 0); assert.equal(s.runs, 0) }
  for (const p of PARTIES) assert.ok(p.says.length < 90 && /^an? /.test(p.what))
})
