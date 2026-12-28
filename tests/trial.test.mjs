import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTrial } from '../public/trial.js'
import { paintPlate, PLATES } from '../public/cars3d.js'
import { buildCar } from '../public/cars3d.js'
import { PROVINCE_CODES, cleanPlate, formatPlate } from '../public/saFeatures.js'
import { factory, vehicles } from '../public/model.js'

const host = (over = {}) => {
  const h = { trial: 60, build: { vehicle: 11 }, FLEET: vehicles, travelling: false, wreck: 0, said: [], goals: [], left: 0, say: (t) => h.said.push(t), sayNow: (t) => h.said.push(t), goal: (g) => h.goals.push(g), schedule: (fn) => fn(), leave: () => h.left++ }
  return Object.assign(h, over)
}

test('only a test drive has a test drive in it', () => assert.equal(createTrial({ trial: 0 }), null))

test('the minute runs while he drives, warns once, and brings him back once', () => {
  const h = host(), t = createTrial(h)
  h.travelling = true; t.frame(30); h.travelling = false
  for (let i = 0; i < 59 * 60; i++) t.frame(1 / 60)
  assert.equal(h.left, 0)
  assert.ok(h.goals.length <= 61, 'the card is not written every frame: ' + h.goals.length)
  for (let i = 0; i < 5 * 60; i++) t.frame(1 / 60)
  assert.equal(h.left, 1)
  assert.equal(h.said.filter((s) => /Ten seconds/.test(s)).length, 1)
  assert.equal(t.hold(), true, 'no work and no race in the dealer’s car')
  t.dispose()
  assert.equal(h.goals.at(-1), null)
})

test('a wreck ends it at once, and costs nothing', () => {
  const h = host({ wreck: 2 }), t = createTrial(h)
  t.frame(1 / 60)
  assert.equal(h.left, 1)
  assert.match(h.said.at(-1), /like that when you took it/)
})

test('every province has its own plate, and the number stays inside it', () => {
  assert.deepEqual(Object.keys(PLATES).sort(), [...PROVINCE_CODES].sort())
  assert.equal(new Set(Object.values(PLATES).map(String)).size, PROVINCE_CODES.length)
  for (const prov of PROVINCE_CODES) {
    const texts = [], scales = []
    const g = { save() {}, restore() {}, translate() {}, scale: (x, y) => scales.push(y), fillRect() {}, fillText: (t, x, y, w) => texts.push([t, w]) }
    paintPlate(g, formatPlate(prov, 'JOZI 123', 1), prov, 0)
    assert.equal(texts.length, 1)
    assert.ok(texts[0][0].endsWith(prov) && texts[0][1] <= 246)
    assert.ok(scales[0] > 0, 'edge on is thin, never nothing')
  }
})

test('what is typed on a plate comes out short, plain and in capitals', () => {
  for (const t of ['sbu 1', '<b>x</b>', 'a'.repeat(50), '', '§±!']) {
    const c = cleanPlate(t)
    assert.ok(c.length <= 8, c)
    assert.match(c, /^[A-Z0-9 -]*$/)
  }
})

test('a car can be built and thrown away with a plate asked for, whether or not there is a page to draw on', () => {
  for (const b of [factory[0], factory[1], factory[2]]) {
    const car = buildCar({ ...b })
    assert.doesNotThrow(() => car.userData.plate?.('SBU 1 WC', 'WC', 0.5))
    car.userData.dispose()
  }
})
