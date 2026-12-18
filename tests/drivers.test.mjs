// Who is behind the wheel (public/drivers.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { driver, lane, move, lamp, crash, wander, typeCounts, HOLD } from '../public/drivers.js'

function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296) }

test('a city of drivers: mostly careful and ordinary, some chancers and speedsters, a few dawdlers', () => {
  const r = rng(3), day = Array.from({ length: 4000 }, () => driver(r, { impaired: 0.003, slow: 0.07 }))
  const n = typeCounts(day)
  assert.ok(n.careful > 1000 && n.ordinary > 1100 && n.chancer > 350 && n.speedster > 350, JSON.stringify(n))
  assert.ok(n.dawdler > 200 && n.dawdler < 380)
  assert.ok(n.impaired < 30)
  const night = typeCounts(Array.from({ length: 4000 }, () => driver(r, { impaired: 0.05, slow: 0.07 })))
  assert.ok(night.impaired > 150, 'Saturday night')
})

test('a dawdler does 40 to 60 in a 120, in the fast lane', () => {
  const r = rng(5)
  let d
  do d = driver(r, { slow: 1 }); while (d.type !== 'dawdler')
  assert.ok(d.pace * 120 >= 39 && d.pace * 120 <= 61)
  assert.equal(lane(d, 3, r), 0, 'lane 0 is beside the centre line: the fast lane')
  assert.equal(lane(d, 1, r), 0)
  // Ordinary drivers spread out, more of them on the kerb side.
  const o = Array.from({ length: 2000 }, () => lane({ fastLane: false }, 3, r))
  assert.ok(o.filter((l) => l === 2).length > o.filter((l) => l === 0).length)
})

test('careful drivers indicate early and move a lane at a time; chancers swing across two without asking', () => {
  const r = rng(9)
  const careful = { type: 'careful', signal: { lead: 3, chance: 1 }, swing: 1, rate: 0.9, phase: 0 }
  const plan = move(careful, r, { from: 0, to: 2 })
  assert.equal(plan.signal, -1, 'towards the kerb is a left indicator')
  assert.equal(plan.lead, 3)
  assert.deepEqual(plan.steps, [1, 2])
  const chancer = { type: 'chancer', signal: { lead: 0.4, chance: 0 }, swing: 2, rate: 2.4, phase: 0 }
  const cut = move(chancer, r, { from: 2, to: 0 })
  assert.equal(cut.signal, 0)
  assert.equal(cut.lead, 0)
  assert.deepEqual(cut.steps, [0], 'straight across two lanes')
  assert.ok(cut.rate > plan.rate * 2)
  assert.equal(move(careful, r, { from: 1, to: 0 }).signal, 1, 'towards the centre line is a right indicator')
  assert.equal(move(careful, r, { from: 1, to: 1 }).steps.length, 0)
})

test('indicators blink about one and a half times a second, out of step from car to car', () => {
  const d = { phase: 0 }, e = { phase: 0.5 }
  let flips = 0, prev = lamp(d, 0), differ = 0
  for (let t = 0; t < 10; t += 0.01) { const now = lamp(d, t); if (now !== prev) flips++; prev = now; if (lamp(e, t) !== now) differ++ }
  assert.ok(flips >= 28 && flips <= 31, String(flips))
  assert.ok(differ > 900)
})

test('crashes are rare, likelier at night, in the wet and for someone who has been drinking; nobody stands still and crashes', () => {
  const r = rng(11)
  const hours = (d, opts, minutes = 600) => {
    let n = 0
    for (let t = 0; t < minutes * 60; t += 0.5) if (crash(d, 0.5, { speed: 16, busy: 0.6, random: r, ...opts })) n++
    return n
  }
  const ordinary = driver(rng(1)), impaired = { ...ordinary, type: 'impaired', risk: 0.02 }
  const o = { ...ordinary, risk: 0.001 }
  assert.ok(hours(o, {}) <= 3, 'an ordinary driver: hardly ever in ten hours')
  assert.ok(hours(impaired, { night: 1 }) > hours(o, { night: 1 }) * 5)
  assert.ok(hours(o, { night: 1, wet: 1 }, 3000) > hours(o, {}, 3000))
  assert.equal(crash(impaired, 0.5, { speed: 0, random: () => 0 }), null)
  const c = crash(impaired, 60, { speed: 20, busy: 0.9, random: () => 0 })
  assert.equal(c.kind, 'rear-end')
  assert.ok(c.hold >= HOLD[0] && c.hold <= HOLD[1])
  assert.ok(Math.abs(wander(impaired, 3)) > Math.abs(wander({ ...o, weave: 0.05 }, 3)) || impaired.weave > 0.5)
})
