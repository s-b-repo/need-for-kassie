// The road side of the Gantry Office (gantrylife.js) on a host that only remembers what it was asked: the third stop
// without a licence, and the camera on the bus lane. The rules behind it are in gantry.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'

// Anything that is drawn may be asked anything: it answers with itself.
const anything = () => { const f = function () {}, p = new Proxy(f, { get: (t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : k in t && typeof t[k] !== 'function' ? t[k] : p), set: (t, k, v) => { if (!['name', 'length', 'prototype'].includes(String(k))) t[k] = v; return true }, apply: () => p }); return p }
globalThis.document ??= { createElement: anything, createElementNS: anything }
const { createGantryLife } = await import('../public/gantrylife.js')
const { createLicence } = await import('../public/cameras.js')

function host({ cars = 2 } = {}) {
  const m = new Map(), storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
  const h = {
    said: [], fines: [], towed: 0, heat: 0, asked: null, busLane: false, hour: 7, played: 100, random: () => 0.5, storage, weather: null,
    el: anything, button: anything, chip: anything, money: (n) => 'R' + n, root: { append() {} }, scene: { add() {}, remove() {} }, renderer: {}, camera: null,
    F: {}, city: { nearestRoad: () => null, surface: () => ({ y: 0 }) }, ground: () => 0, proj: { world: () => [9e6, 9e6] },
    car: { x: 0, z: 0, h: 0, speed: 10, hidden: false }, chase: { get heat() { return h.heat } }, calendar: { total: 31, weekday: 2, day: 1 },
    plates: { on: false }, wallet: { cash: 50000 }, deeds: { add() {}, count: () => 1 }, cases: { text() {} }, licence: createLicence(storage),
    features: { tune: (what, v) => v, run() {}, get: (id) => (id === 'court' ? { tow: () => (cars > 1 ? (h.towed++, cars--, 'Kairo R7') : '') } : null) },
    prompts: { ask(q) { h.asked = q; return true } }, schedule() {}, quiet: () => true, racing: () => false, patrolNear: () => true, offence() {}, filed() {},
    say: (t) => h.said.push(t), showCallout() {}, cue() {}, raiseChase: (n) => { h.heat = n }, fine: (n) => { h.fines.push(n); return n }, owe: () => 0, charge: () => true,
  }
  for (let i = 0; i < 6; i++) h.licence.speeding(200, 60, h.played)
  assert.ok(h.licence.suspended(h.played))
  return h
}
const wait = (life, s) => { for (let i = 0; i < s * 2; i++) life.frame(0.5) }

test('the third stop without a licence costs the car, the first two a fine, and never one straight after the other', () => {
  const h = host(), life = createGantryLife(h)
  wait(life, 10)
  assert.equal(h.asked, null, 'not in the first seconds')
  wait(life, 20)
  assert.equal(h.asked.id, 'no-licence')
  h.asked.options[0].fn()
  assert.deepEqual([h.fines, h.towed], [[2500], 0])
  h.asked = null
  wait(life, 60)
  assert.equal(h.asked, null, 'a breather after every stop')
  wait(life, 120)
  h.asked.options[0].fn()
  assert.equal(h.towed, 0)
  h.asked = null
  wait(life, 200)
  assert.match(h.asked.text, /Third time/)
  assert.match(h.asked.options[0].fn(), /Kairo R7 goes to the pound/)
  assert.deepEqual([h.fines.length, h.towed, life.office.stops], [2, 1, 0])
})

test('the last car is not taken: the third stop is a fine then', () => {
  const h = host({ cars: 1 }), life = createGantryLife(h)
  life.office.stopped()
  life.office.stopped()
  wait(life, 30)
  assert.match(h.asked.options[0].fn(), /truck did not come/)
  assert.deepEqual([h.fines, h.towed], [[2500], 0])
})

test('the bus lane: six seconds in the rush hour are a fine, any other hour is not', () => {
  const h = host(), life = createGantryLife(h), before = h.licence.points
  h.quiet = () => false
  h.busLane = true
  h.hour = 12
  wait(life, 12)
  assert.ok(!h.said.some((t) => /Bus lane camera/.test(t)))
  h.hour = 7
  wait(life, 12)
  assert.equal(h.said.filter((t) => /Bus lane camera/.test(t)).length, 1)
  assert.equal(h.licence.points, before, 'money, not points')
})
