// public/racewrecks.js: rival racers err, crash, limp and go out, and the player gets the credit for wrecking one.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRaceWrecks, OUT, SMOKE, CREDIT } from '../public/racewrecks.js'

const seeded = (a = 7) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
// A racer as freeway.js makes one: want() is what the line allows; flat when it equals top * pace.
function racer({ bend = 0, speed = 30, damage = 0 } = {}) {
  const tune = { top: 60, acc: 8 }, pace = 0.9
  return { tune, pace, s: 100, v: speed, done: false, want: () => tune.top * pace * (1 - bend), input: { gas: 1, brake: 0, dir: 0.4, hand: false, boost: false }, car: { speed, damage, impact: 0 } }
}
function mistakes({ bend, level, minutes = 20, damage = 0, town = false }) {
  const w = createRaceWrecks({ level, town, random: seeded(3) }), r = racer({ bend, damage })
  let n = 0
  for (let t = 0; t < minutes * 60; t += 1 / 30) {
    w.tick(1 / 30)
    Object.assign(r.input, { gas: 1, brake: 0, dir: 0.4, hand: false })
    w.steer(r, 1 / 30)
    n += w.news.filter((x) => x.type === 'mistake').length
  }
  return n
}

test('mistakes come mostly in bends, from the weaker crews and the damaged cars', () => {
  const straight = mistakes({ bend: 0, level: 0.15 }), bend = mistakes({ bend: 0.6, level: 0.15 })
  assert.ok(bend > straight * 3, `bends ${bend} vs straights ${straight}`)
  assert.ok(bend >= 8 && bend <= 40, `a new player's rivals on a hard bend err about once a minute or two: ${bend} in 20 min`)
  const pros = mistakes({ bend: 0.6, level: 1 })
  assert.ok(pros < bend / 2, `the best crews err far less: ${pros} vs ${bend}`)
  assert.ok(mistakes({ bend: 0.6, level: 0.15, damage: 1 }) > bend * 1.5, 'a battered car errs more')
  assert.ok(mistakes({ bend: 0.6, level: 0.15, town: true }) > bend, 'city streets are harder')
})

test('a mistake rewrites the inputs for a moment, then lets go', () => {
  const kinds = new Set()
  for (let seed = 1; seed < 400 && kinds.size < 4; seed++) {
    const w = createRaceWrecks({ level: 0, random: seeded(seed), rate: 200 }), r = racer({ bend: seed % 2 ? 0.6 : 0 })
    w.steer(r, 1 / 30)
    const m = w.state(r).mistake
    if (!m || kinds.has(m)) continue
    kinds.add(m)
    if (m === 'wide') assert.ok(Math.abs(r.input.dir - 0.4 * 0.35) < 1e-9)
    if (m === 'lockup') assert.deepEqual([r.input.brake, r.input.gas], [1, 0])
    if (m === 'spin') assert.equal(r.input.hand, true)
    // It ends within its time, and then the racer's own inputs stand.
    const slow = createRaceWrecks({ level: 0, random: seeded(seed), rate: 200 })
    const q = racer({ bend: seed % 2 ? 0.6 : 0 })
    slow.steer(q, 1 / 30)
    let t = 0
    while (slow.state(q).mistake && t < 3) { t += 1 / 30; slow.tick(1 / 30); q.input.dir = 0.4; slow.steer(q, 1 / 30, 1) ; if (!slow.state(q).mistake) break }
    assert.ok(t < 1.3, `${m} lasted ${t.toFixed(2)} s`)
  }
  assert.deepEqual([...kinds].sort(), ['lockup', 'spin', 'twitch', 'wide'])
})

test('damage slows a car, smokes it, and at OUT puts it out for good', () => {
  const w = createRaceWrecks({ random: () => 0.99 }), r = racer()
  assert.equal(w.tune(r), r.tune, 'undamaged: the car as built')
  r.car.damage = 0.7
  const t = w.tune(r)
  assert.ok(t.top < r.tune.top && t.top > r.tune.top * 0.55 && t.acc < r.tune.acc)
  assert.deepEqual([w.state(r).smoke, w.state(r).limp], [0.7 >= SMOKE, true])
  assert.equal(w.frame(r), false)
  r.car.damage = OUT
  assert.equal(w.frame(r), true)
  assert.equal(r.out, true)
  assert.equal(w.out(r), true)
  assert.deepEqual(w.news.map((n) => [n.type, n.by]), [['out', 'self']])
  // Out: it coasts to a stop, never errs, never goes out twice.
  w.steer(r, 1 / 30)
  assert.deepEqual([r.input.gas, r.input.brake, r.input.dir, r.input.hand], [0, 0.5, 0, false])
  assert.equal(w.frame(r), false)
  assert.equal(w.news.length, 0)
  // A racer over the line is never put out.
  const done = racer({ damage: 1 })
  done.done = true
  assert.equal(w.frame(done), false)
})

test('the player gets the credit for a rival wrecked within seconds of a hit, not for one that crashed later', () => {
  const w = createRaceWrecks({ random: () => 0.99 }), r = racer()
  w.touched(r, 'player')
  w.tick(2)
  r.car.damage = 1
  w.frame(r)
  assert.equal(w.news[0].by, 'player', 'rammed out')
  // Shoved, then it hit a wall on its own 3 s later: its own doing.
  const q = racer()
  w.touched(q, 'player')
  w.tick(3)
  q.car.impact = 9
  w.frame(q)
  q.car.impact = 0
  q.car.damage = 1
  w.frame(q)
  assert.equal(w.news[0].by, 'self')
  // Shoved into the wall straight away: the shover's.
  const k = racer()
  w.touched(k, 'player')
  w.tick(0.5)
  k.car.impact = 12
  k.car.damage = 1
  w.frame(k)
  assert.equal(w.news[0].by, 'player')
  // A touch long ago does not count.
  const old = racer()
  w.touched(old, 'player')
  w.tick(CREDIT + 1)
  old.car.damage = 1
  w.frame(old)
  assert.equal(w.news[0].by, 'self')
})

test('out of sight a rival may crash out on its own, rarely', () => {
  let out = 0
  for (let seed = 1; seed <= 200; seed++) {
    const w = createRaceWrecks({ level: 0.15, random: seeded(seed) }), r = racer()
    r.car = null
    for (let t = 0; t < 360; t += 0.5) if (w.glide(r, 0.5)) { out++; break }
  }
  // Six minutes out of sight: about one rival in seven crashes out (1 - e^(-360 * 0.91 / 2200)).
  assert.ok(out >= 10 && out <= 40, `${out} of 200 crashed out`)
})
