// Just because (public/impulse.js): the three games, what a clip earns, and Sbu on the pavement.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createWalkers } from '../public/walkers.js'
import { SCENES } from '../public/streetmoments.js'
import { createImpulse, createSbu, ACTS, RANKS, BEATS, STAND, KEY } from '../public/impulse.js'

const store = (v) => { const m = new Map(v ? [[KEY, v]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, String(x)) } }
const seeded = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const DT = 1 / 60
// Plays an act: well (as a careful person would) or with no hands at all.
function play(free, id, well = true) {
  assert.equal(free.start(id).ok, true, id)
  for (let i = 0; i < 60 * 60; i++) {
    const a = free.active
    if (well && a.kind === 'beat' && Math.abs(a.at - a.mark) < 0.02) free.press()
    if (well && a.kind === 'talk') free.press(a.say.indexOf(ACTS.find((x) => x.id === id).rounds[a.n][1]))
    const end = free.frame(DT, { lean: well && a.kind === 'balance' ? (a.x > 0.04 ? -1 : a.x < -0.04 ? 1 : 0) : 0 })
    if (end) return end
  }
  assert.fail(id + ' never ends')
}

test('every act can be done perfectly, and doing nothing is never good enough', () => {
  for (const act of ACTS) {
    const free = createImpulse(store(), { random: seeded() })
    const good = play(free, act.id)
    assert.equal(good.stars, 3, act.id)
    assert.ok(good.cash > 0 && good.followers > 0 && good.text === act.win)
    const poor = play(createImpulse(store(), { random: seeded(3) }), act.id, false)
    assert.ok(poor.stars <= 1, act.id + ' ' + poor.stars)
  }
})

test('balancing is forgiving enough for slow hands', () => {
  let stood = 0
  for (let s = 1; s <= 40; s++) {
    const free = createImpulse(store(), { random: seeded(s * 97) }), seen = []
    free.start('kerb')
    // Sees the lean a quarter of a second late.
    for (let end = null; !end;) {
      seen.push(free.active.x)
      const x = seen.at(-16) ?? 0
      end = free.frame(DT, { lean: x > 0.08 ? -1 : x < -0.08 ? 1 : 0 })
      if (end?.stars >= 2) stood++
    }
  }
  assert.ok(stood >= 34, stood + ' of 40')
})

test('the right answer is not always in the same place', () => {
  const free = createImpulse(store(), { random: seeded() }), places = new Set()
  for (let i = 0; i < 12; i++) { free.start('apple'); places.add(free.active.say.indexOf(ACTS.find((a) => a.id === 'apple').rounds[0][1])); free.quit() }
  assert.equal(places.size, 3)
})

test('variety pays more, repeats pay less, and any() picks what pays best', () => {
  const free = createImpulse(store(), { random: () => 0.5 })
  play(free, 'dance'); play(free, 'kerb'); play(free, 'apple')
  assert.ok(free.worth('wave') > 1 && free.worth('dance') < 1)
  assert.ok(!['dance', 'kerb', 'apple'].includes(free.any()))
  const pays = []
  for (let i = 0; i < 4; i++) pays.push(play(free, 'statue').views)
  assert.ok(pays[0] > pays[1] && pays[1] > pays[2] && pays[2] > pays[3], pays.join())
})

test('people on the pavement do it too, and joining them pays more', () => {
  const theirs = Object.values(SCENES).filter((s) => s.free)
  assert.ok(theirs.length >= 6)
  for (const s of theirs) assert.ok(ACTS.some((a) => a.id === s.free), s.free)
  const run = (duet) => {
    const free = createImpulse(store(), { random: () => 0.5 })
    free.start('statue', { duet })
    for (let end = null; ;) { end = free.frame(DT, { lean: free.active.x > 0.04 ? -1 : free.active.x < -0.04 ? 1 : 0 }); if (end) return end.views }
  }
  assert.ok(run(true) > run(false) * 1.4)
})

test('driving off or trouble ends it for nothing; it does not start on the move or twice', () => {
  const free = createImpulse(store())
  assert.equal(free.start('dance', { speed: 9 }).ok, false)
  assert.equal(free.start('nope').ok, false)
  for (const stop of [{ speed: 6 }, { busy: true }]) {
    assert.equal(free.start('dance').ok, true)
    assert.equal(free.start('kerb').ok, false)
    const end = free.frame(DT, stop)
    assert.ok(end.left && !end.cash)
    assert.equal(free.active, null)
  }
  assert.equal(free.state.followers, 0)
})

test('followers are kept, raise the rank and pay, and a damaged save is harmless', () => {
  const s = store(JSON.stringify({ followers: 480, best: { dance: 2 }, recent: [] })), free = createImpulse(s, { random: () => 0.5 })
  const end = play(free, 'dance')
  assert.equal(end.rank, 1)
  const again = createImpulse(s)
  assert.equal(again.state.followers, end.followers)
  assert.equal(again.state.best.dance, 3)
  assert.equal(again.state.title, RANKS[1][1])
  for (const bad of ['{', 'null', '[]', '{"followers":-5,"best":7,"recent":"x"}', '{"followers":"9","best":{"dance":1e99}}']) assert.equal(createImpulse(store(bad)).state.followers, 0)
})

test('Sbu stands beside the street ahead of the car with people round him, and leaves again', () => {
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [] })
  const walkers = createWalkers({ scene: new THREE.Scene(), city, ground: () => 0, random: seeded(), capacity: 30, shadows: false })
  const sbu = createSbu({ city, walkers, random: seeded() })
  for (const act of ACTS) {
    const car = { x: 250, z: -98, h: Math.PI / 2 }
    assert.ok(sbu.out(act, car), act.id)
    walkers.hold([sbu.spot])
    const him = walkers.people.find((p) => p.role === 'sbu')
    assert.ok(him && walkers.people.filter((p) => p.pin === sbu.spot.key).length >= 3)
    const r = city.nearestRoad(him.x, him.z, 30)
    assert.ok(r.d > r.e.width / 2 && him.x > car.x && Math.hypot(him.x - car.x, him.z - car.z) < 20, 'on the pavement in front of the car')
    assert.equal(sbu.gone(), false)
    sbu.away()
    walkers.hold([])
    assert.equal(walkers.people.some((p) => p.role === 'sbu'), false)
  }
  assert.equal(sbu.out(ACTS[0], { x: 9000, z: 9000, h: 0 }), false)
})
