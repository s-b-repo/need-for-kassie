import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTest, corners, course, TIME, FAIL, FAULT, LONG, PULL } from '../public/yard.js'

const car = { hw: 0.95, hl: 2.5 }, PI = Math.PI
// Moves the car on rails: what is judged is where it is, not how it got there.
function driver(t) {
  const c = { x: 0, z: 0, h: 0, speed: 0 }, all = []
  const go = (x, z, h = c.h, v = 3) => { const d = Math.hypot(x - c.x, z - c.z), n = Math.max(1, Math.ceil(d / v / 0.05)), from = { ...c }; for (let i = 1; i <= n; i++) { Object.assign(c, { x: from.x + ((x - from.x) * i) / n, z: from.z + ((z - from.z) * i) / n, h: from.h + ((h - from.h) * i) / n, speed: v }); all.push(...t.step(0.05, c).map((o) => ({ ...o }))) } }
  const wait = (s) => { c.speed = 0; for (let i = 0; i < s / 0.05; i++) all.push(...t.step(0.05, c).map((o) => ({ ...o }))) }
  return { c, all, go, wait }
}
const mid = ([a, b, c, d]) => [(a + b) / 2, (c + d) / 2]
function well(t, hill = (d) => { d.go(0, 48, 0); d.wait(2.2); d.go(0, LONG) }) {
  const d = driver(t), [dx, dz] = mid(t.boxes.dock), [px, pz] = mid(t.boxes.park)
  d.go(0.5, 12); d.go(0.5, dz, PI / 2); d.go(dx, dz); d.wait(1.2)
  d.go(0, dz); d.go(0, 25, 0); d.go(0, 35); d.go(px, pz, 0); d.wait(1.2)
  d.go(0, 25, 0); d.go(0, 41, 0)
  hill(d)
  return d
}

test('a good driver passes, with nothing written down', () => {
  for (const size of [car, { hw: 0.85, hl: 1.9 }, { hw: 1.02, hl: 2.7 }]) {
    const t = createTest(size), d = well(t)
    assert.deepEqual(d.all.filter((n) => n.type === 'done').map((n) => n.task), ['dock', 'park', 'hill'], JSON.stringify(d.all))
    assert.ok(d.all.at(-1).passed && t.faults === 0 && t.grade.clean && t.task === null)
  }
})

test('nose first into the dock does not count', () => {
  const t = createTest(car), d = driver(t), [dx, dz] = mid(t.boxes.dock)
  d.go(0, dz, -PI / 2); d.go(dx, dz); d.wait(3)
  assert.equal(t.task, 'dock')
})

test('rolling back on the plate is a fault, and he has to do it again', () => {
  const t = createTest(car)
  const d = well(t, (d) => { d.go(0, 49, 0); d.wait(2.2); d.go(0, 48, 0, 1); d.wait(2.2); d.go(0, LONG) })
  assert.equal(d.all.filter((n) => n.type === 'roll').length, 1)
  assert.ok(d.all.at(-1).passed && t.faults === FAULT.roll && t.grade.clean === false)
})

test('cones fall once each, and three are too many', () => {
  const t = createTest(car), d = driver(t)
  const cone = t.cones[2]
  d.go(cone.x, cone.z - 5); d.go(cone.x, cone.z + 1)
  assert.ok(cone.down)
  d.go(cone.x, cone.z + 14)
  assert.ok(t.faults >= FAIL && d.all.at(-1).type === 'over' && !d.all.at(-1).passed)
  assert.equal(t.step(0.1, d.c).length, 0, 'and that is the end of it')
})

test('out of time', () => {
  const t = createTest(car), d = driver(t)
  d.wait(TIME + 1)
  assert.deepEqual([d.all.at(-1).type, d.all.at(-1).passed, t.left], ['over', false, 0])
})

test('the plate pulls only at the hill start, and only on it', () => {
  const t = createTest(car)
  assert.equal(t.pull({ x: 0, z: 48 }), 0)
  let there = 0
  well(t, (d) => { there = t.pull({ x: 0, z: 48 }); assert.equal(t.pull({ x: 0, z: 40 }), 0); d.go(0, 48, 0); d.wait(2.2); d.go(0, LONG) })
  assert.equal(there, PULL)
})

test('there is room: the boxes are bigger than the car, and no cone stands in them or on the lane', () => {
  for (const [hw, hl] of [[0.95, 2.5], [1.05, 2.9]]) {
    const { boxes, cones } = course(hw, hl)
    assert.ok(boxes.dock[3] - boxes.dock[2] > 2 * hw + 1.2 && boxes.park[3] - boxes.park[2] > 2 * hl * 1.5)
    for (const c of cones) {
      assert.ok(Math.abs(c.x) > 4.5)
      for (const b of [boxes.dock, boxes.park]) assert.ok(!(c.x > b[0] && c.x < b[1] && c.z > b[2] && c.z < b[3]), JSON.stringify(c))
    }
  }
  assert.equal(corners({ x: 0, z: 0, h: 0 }, 1, 2)[1].z, 2)
})
