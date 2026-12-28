// Losing the police and being looked for (public/search.js, roam.js Pursuit).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSearch, sightScale, coldIn, differs, createDescription, SIGHT, RING, LOST, LOOK, DESCRIBED, DESCRIPTION_KEY } from '../public/search.js'
import { Pursuit, makeCar, rng } from '../public/roam.js'
import { table, centre } from './getaway.mjs'
import { createReputation } from '../public/reputation.js'
import { createWanted } from '../public/wanted.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const unit = (x, z, h = 0) => ({ role: 0, kind: 'patrol', car: { ...makeCar(x, z, h) }, think: 0.5 })
const fleeing = (v = 20) => ({ x: 0, z: 0, y: 0, h: 0, vx: 0, vz: -v, speed: v })
const chaseOf = (heat, n = 3) => ({ heat, seen: true, unseen: 0, jammed: 0, units: Array.from({ length: n }, (_, i) => unit(-i * 20, 40)) })
const lost = (search, chase, player) => { search.step(0.1, true, false, player, chase); for (let t = 0; t < LOST + 0.1; t += 0.1) search.step(0.1, false, false, player, chase) }

test('how far they see: the dark, dead streetlights, the weather, and lights that give him away', () => {
  assert.equal(sightScale(), 1)
  assert.equal(sightScale({ night: 1, lights: true }), 1, 'with his lights on it is as it always was')
  assert.equal(sightScale({ night: 1, lights: false }), SIGHT.night)
  assert.ok(Math.abs(sightScale({ night: 1, lit: false, lights: false }) - SIGHT.dead) < 1e-9)
  assert.equal(sightScale({ night: 1, lit: false, lights: true }), 1)
  assert.equal(sightScale({ night: 0, lit: false, lights: false }), 1, 'by day nobody needs the lamps')
  assert.equal(sightScale({ weather: 'rain' }), SIGHT.rain)
  assert.equal(sightScale({ weather: 'storm' }), SIGHT.storm)
  for (const weather of ['clear', 'cloudy', 'rain', 'storm', 'snow', 'fog?']) for (const night of [0, 0.5, 1]) for (const lights of [true, false]) assert.ok(sightScale({ weather, night, lights }) <= 1, 'never further than it was')
})

test('a unit sees ahead of it, and all round only when close', () => {
  const s = createSearch(), c = { h: 0 } // facing north: ahead is -z
  const sees = (x, z) => s.within(c, x, z, x * x + z * z)
  assert.ok(sees(0, -200))
  assert.ok(!sees(0, -230))
  assert.ok(!sees(0, 100), 'not behind it')
  assert.ok(sees(0, 50), 'but close behind, yes')
  assert.ok(sees(Math.sin(1.2) * 150, -Math.cos(1.2) * 150))
  assert.ok(!sees(Math.sin(1.3) * 150, -Math.cos(1.3) * 150))
  s.scale = 0.45
  assert.ok(!sees(0, -120))
  assert.ok(sees(0, -90))
})

test('lost: a ring from the last place that grows with his speed, up to a limit, and is left behind', () => {
  const s = createSearch({ random: rng(4) }), chase = chaseOf(2), p = fleeing(20)
  s.step(0.1, true, false, p, chase)
  assert.equal(s.state, 'hot')
  s.step(1, false, false, p, chase)
  assert.equal(s.state, 'hot', 'a corner is not enough')
  s.step(1, false, false, p, chase)
  assert.equal(s.state, 'search')
  assert.equal(s.losses, 1)
  p.z = -400
  for (let i = 0; i < 100; i++) s.step(0.1, false, false, p, chase)
  assert.ok(Math.abs(s.ring.r - (RING.start + 11 * RING.grow * 20)) < 3, String(s.ring.r))
  assert.deepEqual([s.ring.x, s.ring.z], [0, 0], 'it stays where they lost him')
  assert.equal(s.rate, RING.out, 'he is outside it')
  p.z = -50
  s.step(0.1, false, false, p, chase)
  assert.equal(s.rate, 1)
  for (let i = 0; i < 2000; i++) s.step(0.1, false, false, p, chase)
  assert.equal(s.ring.r, RING.most)
  assert.ok(s.ghost)
  s.step(0.1, true, false, p, chase)
  assert.equal(s.state, 'hot')
  for (let i = 0; i < 20; i++) s.step(0.1, false, false, p, chase)
  assert.ok(!s.ghost, 'lost twice is no ghost')
  // Called in, and nobody has seen him yet: that was not a chase he got out of.
  const called = createSearch(), quiet = { ...chaseOf(2), seen: false }
  lost(called, quiet, fleeing())
  assert.equal(called.state, 'search')
  assert.equal(called.losses, 0)
  s.reset()
  assert.equal(s.state, 'none')
})

test('each unit has its own part of the ring, and none is told where he really is', () => {
  const run = (where) => {
    const s = createSearch({ random: rng(9) }), chase = chaseOf(5, 5), p = fleeing(22)
    lost(s, chase, p)
    p.x = where; p.z = where
    const first = chase.units.map((u) => ({ ...s.goal(u, chase) }))
    for (let i = 0; i < 160; i++) s.step(0.1, false, false, p, chase)
    return { first, then: chase.units.map((u) => ({ ...s.goal(u, chase) })), last: { ...s.last } }
  }
  const a = run(300), b = run(-700)
  assert.deepEqual(a, b, 'the same search wherever he went')
  assert.ok(a.first[0].rush && a.first[0].x === a.last.x, 'the first goes to where they saw him')
  assert.ok(a.first[1].hold && a.first[2].hold, 'two wait at the ways out')
  assert.ok(!a.first[3].hold && !a.first[4].hold)
  for (const list of [a.first, a.then]) for (const [i, g] of list.entries()) for (const o of list.slice(i + 1)) assert.ok(Math.hypot(g.x - o.x, g.z - o.z) > 25, 'not two in one street')
  // Below three stars nobody has cars to spare for that.
  const s = createSearch({ random: rng(2) }), chase = chaseOf(2, 3)
  lost(s, chase, fleeing())
  assert.ok(chase.units.every((u) => !s.goal(u, chase).hold))
})

test('two things about the car changed out of their sight, and they look for a car that is not there', () => {
  const s = createSearch(), chase = chaseOf(4), p = fleeing(), was = { vehicle: 1, paint: 3, plate: 'KX 24 FT GP' }
  s.now = { ...was }
  s.step(1, true, false, p, chase)
  assert.equal(s.known, null, 'too far to describe it')
  for (let i = 0; i <= LOOK.seconds; i++) s.step(1, true, true, p, chase)
  assert.deepEqual(s.known, was)
  s.now = { ...was, paint: 5 }
  for (let i = 0; i < 30; i++) s.step(0.1, false, false, p, chase)
  assert.equal(s.state, 'search')
  assert.deepEqual(s.same, { vehicle: true, paint: false, plate: true })
  assert.equal(chase.heat, 4, 'one thing is not enough')
  s.now = { ...was, paint: 5, plate: 'ZZ 11 ZZ GP' }
  s.step(0.1, false, false, p, chase)
  assert.equal(s.state, 'cold')
  assert.ok(chase.heat < 0.1)
  // Under their eyes it is worth nothing.
  const t = createSearch(), hot = chaseOf(4)
  t.now = { ...was }
  for (let i = 0; i < 5; i++) t.step(1, true, true, p, hot)
  t.now = { vehicle: 2, paint: 5, plate: 'x' }
  t.step(0.1, true, true, p, hot)
  assert.equal(hot.heat, 4)
  assert.equal(differs(null, was), 0)
})

test('the clock under the stars is the time it takes', () => {
  assert.equal(coldIn({ heat: 0 }), 0)
  const { city, x, z } = centre(), at = city.nearestRoad(x, z, 200)
  for (const stars of [1, 2, 4]) {
    const chase = new Pursuit(city, 5), car = makeCar(at.x, at.z, at.h), s = { base: { top: 40, acc: 8, brake: 14, grip: 1 }, top: 40, acc: 8 }
    chase.search = createSearch({ random: rng(1) })
    chase.raise(stars)
    chase.spawn = () => null
    let t = 0
    const told = coldIn(chase)
    while (chase.heat > 0 && t < 200) { chase.update(1 / 30, car, s, { grip: 1, dt: 1 / 30 }); t += 1 / 30 }
    assert.ok(Math.abs(t - told) < 2.5, stars + ' stars: ' + told.toFixed(1) + ' said, ' + t.toFixed(1) + ' taken')
    assert.equal(chase.escaped, 1)
  }
})

test('what the patrols were told lasts a day, and a damaged save is no description', () => {
  const s = store(), a = { vehicle: 0, paint: 7, plate: 'KX 24 FT GP' }, d = createDescription(s)
  assert.equal(d.get(5), null)
  d.put(a, 30)
  const again = createDescription(s)
  assert.ok(again.fits(a, 31))
  assert.ok(again.fits({ ...a, paint: 2 }, 31), 'one change does not fool them')
  assert.ok(!again.fits({ ...a, paint: 2, plate: 'x' }, 31))
  assert.equal(again.get(30 + DESCRIBED.hours), null, 'over the next day')
  assert.equal(createDescription(s).get(31), null)
  d.put(a, 500)
  assert.equal(createDescription(s).get(3), null, 'a new calendar does not keep it for ever')
  for (const bad of ['{', '[]', '7', '{"vehicle":"x"}', '{"vehicle":1,"paint":1,"plate":4,"until":9}']) { s.setItem(DESCRIPTION_KEY, bad); assert.equal(createDescription(s).get(1), null) }
})

test('story chases, hit squads and angry drivers have no search, and nothing of it is asked', () => {
  const { city } = centre()
  assert.equal(new Pursuit(city).search, null)
  assert.equal(new Pursuit(city, 3, { civil: true }).search, null)
})

// Seeded chases by tests/getaway.mjs, with wide limits: 120 of them by hand gave, for one and two stars, 0.38 and 0.28 away with
// the search against 0.30 and 0.23 without it.
test('one and two stars are no harder than before, and hiding helps against more', () => {
  const setup = (chase, car, random) => { chase.search = createSearch({ random }) }
  const old = table([2, 4], 12), now = table([2, 4], 12, { setup })
  assert.ok(now[2].escaped >= old[2].escaped - 0.17, JSON.stringify([old[2], now[2]]))
  assert.ok(now[4].escaped >= old[4].escaped - 0.09, JSON.stringify([old[4], now[4]]))
  assert.ok(now[4].escaped < 0.75, 'and four stars are still four stars')
})

test('getting away from eight stars is worth more to the street, and to the docket, than from five', () => {
  const rep = (peak) => createReputation(store()).note('escaped', { peak }).gained, docket = (peak) => createWanted(store()).note('escaped', { peak }).gained
  for (const gain of [rep, docket]) {
    assert.ok(gain(8) > gain(6) && gain(6) > gain(5), [gain(5), gain(6), gain(8)].join())
    assert.equal(gain(12), gain(8))
  }
})
