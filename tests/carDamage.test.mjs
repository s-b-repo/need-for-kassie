// Where a car is hit decides what breaks (public/carDamage.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createDamage, faceOf, FACE, GLASS } from '../public/carDamage.js'
import { zoneOf } from '../public/impacts.js'

const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e

test('a new car drives as built', () => {
  const w = createDamage()
  const e = w.effects(0)
  for (const k of ['top', 'acc', 'grip', 'gas', 'boost', 'cap']) assert.equal(e[k], 1, k)
  for (const k of ['pull', 'wobble', 'leak', 'sag', 'smoke']) assert.equal(e[k], 0, k)
  assert.equal(e.dead, false)
  assert.equal(w.worst(), null)
})

test('the nose takes the engine: three hard hits stop it long before the total wrecks the car', () => {
  const w = createDamage()
  let total = 0
  const news = []
  for (let i = 0; i < 3; i++) { const r = w.hit({ zone: 'front', at: 0, harm: 0.16 }); total += r.harm; news.push(...r.news) }
  assert.ok(total < 0.5, 'the car as a whole is not wrecked')
  const e = w.effects(0)
  assert.equal(e.dead, true)
  assert.equal(e.gas, 0)
  assert.ok(e.smoke === 1 && e.top < 0.75 && e.acc < 0.6)
  assert.deepEqual(news.map((n) => n.label), ['Engine smoking', 'Engine dead'])
  // A head-on hit leaves the wheels, the boost tank and the doors alone.
  assert.deepEqual(w.parts.wheels, [0, 0, 0, 0])
  assert.equal(w.parts.tank, 0)
  assert.equal(e.pull, 0)
})

test('a corner bends its wheel: the car pulls that way, shimmies and grips less', () => {
  for (const [at, wheel, sign] of [[1, 1, 1], [-1, 0, -1]]) {
    const w = createDamage()
    const { news } = w.hit({ zone: 'front', at, harm: 0.25 })
    assert.ok(w.parts.wheels[wheel] >= 0.5, 'wheel ' + wheel)
    const e = w.effects(0)
    assert.equal(Math.sign(e.pull), sign)
    assert.ok(e.wobble > 0 && e.grip < 1)
    assert.ok(w.parts.engine < 0.5 * 0.25 * 2.2 + 1e-9, 'a corner hit reaches the engine less than a square one')
    assert.ok(news.some((n) => n.part === 'wheel-' + ['fl', 'fr'][wheel]))
  }
  // A smashed wheel is as bad as a flat.
  const w = createDamage()
  w.hit({ zone: 'left', at: -1, harm: 0.5 })
  assert.equal(w.parts.wheels[2], 1)
  assert.ok(w.effects(0).top <= 0.5 && w.effects(0).grip <= 0.6)
  assert.equal(w.worst().label, 'Rear left wheel smashed')
})

test('the tail takes the boost tank: less boost, less of it, and a leak', () => {
  const w = createDamage()
  w.hit({ zone: 'rear', at: 0, harm: 0.25 })
  const e = w.effects(0)
  assert.ok(e.boost < 0.5 && e.cap < 0.55 && e.leak > 0)
  assert.equal(w.parts.engine, 0)
  assert.equal(e.top, 1, 'the engine still pulls')
  assert.equal(w.worst().label, 'Boost tank leaking')
})

test('the doors give way more against a wall, but the car drives on', () => {
  const w = createDamage()
  const r = w.hit({ zone: 'right', at: 0, harm: 0.1, wall: true })
  assert.ok(near(r.harm, 0.1 * FACE.right))
  assert.ok(w.hit({ zone: 'front', at: 0, harm: 0.1, wall: true }).harm < r.harm, 'a bumper passes on less than a door')
  const v = createDamage()
  for (let i = 0; i < 10; i++) v.hit({ zone: i % 2 ? 'left' : 'right', at: 0, harm: 0.1 })
  const e = v.effects(0)
  assert.equal(e.top, 1)
  assert.equal(e.grip, 1)
  assert.equal(e.pull, 0)
  assert.equal(v.parts.doors.left, 1)
  // A car hit by impacts.js is not scaled again: it already shared the blow by stiffness.
  assert.equal(v.hit({ zone: 'left', at: 0, harm: 0.1 }).harm, 0.1)
})

test('a blow to a door breaks its window unless the glass is good enough', () => {
  for (const [glass, harm, broken] of [[0, 0.05, true], [1, 0.05, false], [1, 0.1, true], [2, 0.2, false], [2, 0.31, true]]) {
    const w = createDamage()
    w.hit({ zone: 'left', at: 0, harm, glass })
    assert.equal(w.effects(0).windows.left, broken, `glass ${glass} harm ${harm}`)
    assert.equal(w.effects(0).windows.right, false)
  }
  // The window is in the middle of the door: a blow at the wheel arch leaves it.
  const w = createDamage()
  w.hit({ zone: 'left', at: 0.9, harm: 0.2 })
  assert.equal(w.effects(0).windows.left, false)
  assert.ok(GLASS[0] < GLASS[1] && GLASS[1] < GLASS[2])
})

test('potholes bend one wheel and landings wear the suspension', () => {
  const w = createDamage()
  w.under(0.3, 1)
  assert.ok(w.parts.wheels[1] >= 0.5 && w.parts.wheels[0] === 0)
  assert.ok(w.effects(0).pull > 0)
  const v = createDamage()
  const { news } = v.under(0.4)
  assert.ok(v.effects(0).sag >= 0.6 && v.effects(0).grip < 0.95)
  assert.ok(news.some((n) => n.label === 'Suspension sagging'))
})

test('a dying engine misfires now and then; it does not cut out for good', () => {
  const w = createDamage()
  w.hit({ zone: 'front', at: 0, harm: 0.85 / 2.2 })
  let miss = 0
  for (let t = 0; t < 60; t += 0.05) if (w.effects(t).gas < 1) miss++
  assert.ok(miss > 0 && miss < 600, String(miss))
})

test('repairs mend every part; a workshop refits the glass, a wreck comes back patched', () => {
  const w = createDamage()
  w.hit({ zone: 'front', at: 0.8, harm: 0.3 })
  w.hit({ zone: 'left', at: 0, harm: 0.2 })
  w.repair(0.05)
  assert.equal(w.effects(0).windows.left, true, 'a hideout patch-up leaves the glass')
  w.repair(0.12)
  assert.equal(w.effects(0).windows.left, false)
  w.repair(1)
  assert.equal(w.worst(), null)
  const v = createDamage()
  v.hit({ zone: 'front', at: 0, harm: 0.5 })
  v.reset(0.35)
  assert.equal(v.parts.engine, 0.35)
  assert.equal(v.effects(0).dead, false)
})

test('faceOf reads a wall blow like impacts.js zoneOf reads a car blow', () => {
  // Heading north (h 0); forward is −z. A wall ahead has its normal pointing south, at the car.
  const car = { x: 0, z: 0, h: 0, hw: 0.9, hl: 2.2 }
  assert.deepEqual(faceOf(car, 0, 1), { zone: 'front', at: 0 })
  assert.deepEqual(faceOf(car, 0, -1), { zone: 'rear', at: 0 })
  assert.equal(faceOf(car, -1, 0).zone, 'right')
  assert.equal(faceOf(car, 1, 0).zone, 'left')
  // Into a wall at 30 degrees off square, nose right: the front right corner goes in first.
  const r = faceOf(car, -Math.sin(Math.PI / 6), Math.cos(Math.PI / 6))
  assert.equal(r.zone, 'front')
  assert.ok(r.at > 0.9)
  // The same sides and the same sense of at as impacts.js.
  // (zoneOf needs the point of contact on the car's skin: the middle of each face here.)
  for (const [dx, dz, px, pz] of [[0, -1, 0, -2.2], [0, 1, 0, 2.2], [1, 0, 0.9, 0], [-1, 0, -0.9, 0]])
    assert.equal(faceOf(car, -dx, -dz).zone, zoneOf(car, dx, dz, px, pz).zone)
  const z = zoneOf(car, 0, -1, 0.6, -2.2)
  assert.equal(z.zone, 'front')
  assert.ok(z.at > 0, 'right of centre is +at in impacts.js too')
})

test('a bent wheel drifts the car, but never more than a tap on the keys can hold', async () => {
  const { PULL } = await import('../public/carDamage.js')
  const w = createDamage()
  for (let i = 0; i < 12; i++) w.hit({ zone: 'front', at: 1, harm: 0.4 })
  const e = w.effects(0)
  assert.ok(e.pull > 0 && e.pull <= PULL + 1e-12, 'pull ' + e.pull)
  assert.ok(PULL <= 0.06)
})

