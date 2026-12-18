// Brushing past, threading a gap and near misses (public/closecalls.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearance, scrape, createCloseCalls, NEAR } from '../public/closecalls.js'
import { overlap } from '../public/impacts.js'

// A car heading north (h 0) at x, z; forward is −z.
const car = (x, z, v = 0, extra = {}) => ({ x, z, h: 0, vx: 0, vz: -v, hw: 0.9, hl: 2.2, ...extra })

test('a footprint is a box: side by side, cars fit much closer than a circle allows', () => {
  assert.ok(Math.abs(clearance(car(0, 0), car(2.3, 0)) - 0.5) < 1e-9, '0.5 m of air between doors')
  assert.ok(Math.abs(clearance(car(0, 0), car(0, -5)) - 0.6) < 1e-9, 'nose to tail')
  assert.ok(clearance(car(0, 0), car(1.5, 0)) < 0, 'overlapping')
  // The old 2.9 m circle would call two cars 2.3 m apart a crash.
  assert.ok(Math.hypot(2.3, 0) < 2.9)
})

test('a slow side-on touch is a scrape: speed kept, a little paint lost; a hard or head-on hit is a crash', () => {
  const a = car(0, 0, 25), b = car(1.7, 0, 22)
  const hit = overlap(a, b)
  assert.ok(hit, 'they touch')
  const s = scrape(a, b, hit)
  assert.ok(s, 'brushing past')
  assert.equal(s.side, 'right')
  assert.ok(s.keep > 0.98 && s.harm > 0 && s.harm < 0.01)
  // Moving a by push separates them.
  const moved = { ...a, x: a.x + s.push[0], z: a.z + s.push[1] }
  assert.ok(clearance(moved, b) >= 0)
  // Swerving into it at 6 m/s is a crash.
  const into = { ...a, vx: 6 }
  assert.equal(scrape(into, b, overlap(into, b)), null)
  // Nose into a tail is never a scrape.
  const tail = car(0, -4.2, 10)
  assert.equal(scrape(a, tail, overlap(a, tail)), null)
})

test('passing a car with a hand of air is a near miss and charges the boost; touching it is not', () => {
  const run = (gap, { touch = false, v = 30, ov = 15 } = {}) => {
    const calls = createCloseCalls(), news = []
    const other = car(1.8 + gap, -30, ov, { id: 7 })
    const me = car(0, 0, v)
    for (let t = 0; t < 5; t += 1 / 60) {
      me.z += me.vz / 60
      other.z += other.vz / 60
      if (touch && Math.abs(me.z - other.z) < 1) calls.touched(7)
      news.push(...calls.frame(me, [other], 1 / 60))
    }
    return news
  }
  const n = run(0.4)
  assert.equal(n.length, 1)
  assert.equal(n[0].name, 'close-pass')
  assert.equal(n[0].side, 'right')
  assert.ok(n[0].boost > 0 && Math.abs(n[0].gap - 0.4) < 0.05)
  assert.equal(run(NEAR + 0.4).length, 0, 'too far off to count')
  assert.equal(run(0.4, { touch: true }).length, 0, 'a scrape is not a clean pass')
  assert.equal(run(0.4, { v: 10, ov: 2 }).length, 0, 'crawling past is not a near miss')
  assert.equal(run(0.4, { v: 30, ov: 28 }).length, 0, 'nor is drifting past a car at its own speed')
})

test('threading between two cars at once pays more, and a streak builds', () => {
  const calls = createCloseCalls(), news = []
  const me = car(0, 0, 32)
  const left = car(-2.4, -40, 14, { id: 1 }), right = car(2.4, -40, 14, { id: 2 }), next = car(2.5, -160, 14, { id: 3 })
  for (let t = 0; t < 8; t += 1 / 60) {
    for (const c of [me, left, right, next]) c.z += c.vz / 60
    news.push(...calls.frame(me, [left, right, next], 1 / 60))
  }
  const names = news.map((n) => n.name)
  assert.ok(names.includes('thread'), names.join(' '))
  const thread = news.find((n) => n.name === 'thread'), miss = news.filter((n) => n.name === 'close-pass')
  assert.ok(miss.length >= 2)
  assert.ok(thread.boost > miss[0].boost)
  assert.ok(news.at(-1).streak >= 3, 'close calls seconds apart make a streak')
  assert.ok(Math.max(...news.map((n) => n.boost)) <= 0.3)
})
