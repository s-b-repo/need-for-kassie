// The characters of the pavement (public/oddballs.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createWalkers, FIGURES } from '../public/walkers.js'
import { ANYONE, MOST, TYPES, createOddballs } from '../public/oddballs.js'

function town(capacity = 40) {
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [[45, 0, 0, 1, -1, [1500, 780, 3500, 780, 3500, 850, 1500, 850]]] })
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scene = new THREE.Scene(), walkers = createWalkers({ scene, city, ground: () => 0, random, capacity, shadows: false })
  const odd = createOddballs({ scene, city, walkers, random })
  const car = { x: 250, z: -100, vx: 0, vz: 0, h: 0 }, parked = { n: 1, x: [262], z: [-103.5] }
  const step = (seconds, { busy = 0, hour = 12, quiet = true, each } = {}) => { for (let t = 0; t < seconds; t += 0.05) { odd.frame(0.05, { car, hour, wet: 0, parked, quiet }); walkers.update(0.05, car, [car], busy); each?.() } }
  return { city, scene, walkers, odd, car, step }
}

test('there are many kinds: funny, odd, shady and ordinary, all grown-ups, all with an answer to a hoot', () => {
  const kinds = {}
  for (const [id, d] of Object.entries(TYPES)) { kinds[d.kind] = (kinds[d.kind] ?? 0) + 1; assert.ok(d.hoot.length, id); for (const f of d.figure ?? []) assert.ok(FIGURES.includes(f), f) }
  assert.ok(kinds.funny >= 5 && kinds.odd >= 5 && kinds.shady >= 4 && kinds.normal >= 5, JSON.stringify(kinds))
  assert.ok(ANYONE.every((f) => FIGURES.includes(f) && f !== 'child'))
})

test('each one goes through their act on the pavement, says something, and stays out of road and walls', () => {
  for (const id of Object.keys(TYPES)) {
    const { city, odd, step, car, walkers } = town(), said = new Set(), acts = new Set()
    car.z = -88 // across the way, so nobody has to dodge it
    const o = odd.spawn(id, 250, -100)
    assert.ok(o, id)
    let moved = 0, x = o.p.x
    step(60, { busy: 0.6, each() {
      for (const b of odd.bubbles) said.add(b.text)
      car.x = o.p.x + 5 // keeping up, to hear them all
      acts.add(o.p.act); moved = Math.max(moved, Math.abs(o.p.x - x))
      if (!odd.live.includes(o)) return
      assert.ok([o.p.x, o.p.z, o.p.h, o.p.phase].every(Number.isFinite) && o.p.phase >= 0 && o.p.phase <= 1.0001, id)
      const r = city.nearestRoad(o.p.x, o.p.z, 30)
      assert.ok(r.d > r.e.width / 2 - 0.3, id + ' is in the road')
      assert.ok(!city.inBuilding(o.p.x, o.p.z), id + ' is in a wall')
    } })
    assert.ok(odd.live.includes(o), id + ' is still at it')
    assert.ok(said.size >= 2, id + ' said ' + [...said])
    assert.ok(acts.size >= 2 || moved > 5, id)
    assert.ok(walkers.people.length)
  }
})

test('the photographer finds somebody, who stops and reacts, and is never a child', () => {
  const { odd, step, walkers, car } = town()
  car.z = -88
  step(5, { busy: 1 })
  odd.spawn('paparazzo', 250, -100)
  let shots = 0
  const child = FIGURES.indexOf('child')
  step(100, { busy: 1, each() { const o = odd.live[0]; if (o?.last && o.p.act === 4) { shots++; assert.notEqual(o.last.kind, child) } } })
  assert.ok(shots > 10, String(shots))
})

test('a hoot gets an answer from the dancer, and the one at the car doors runs for it', () => {
  const { odd, step, car } = town()
  const o = odd.spawn('silent-disco', 250, -100)
  step(1)
  assert.equal(odd.hoot(car), 1)
  assert.ok(odd.live.includes(o) && odd.bubbles.some((b) => b.p === o.p && TYPES['silent-disco'].hoot.includes(b.text)))
  step(4); assert.ok(odd.live.includes(o) && !(o.pause > 0))
  odd.clear()
  const k = odd.spawn('door-tester', 250, -100), x = k.p.x, z = k.p.z
  step(1); odd.hoot(car); step(2.5, { busy: 1 })
  assert.ok(!odd.live.includes(k) && !k.p.path && Math.hypot(k.p.x - x, k.p.z - z) > 3)
})

test('trouble ends the act, the iron goes with its owner, and backwards is backwards', () => {
  const { odd, step, walkers, scene } = town(), before = scene.children.length
  const o = odd.spawn('iron-walker', 250, -100)
  assert.equal(scene.children.length, before + 1)
  step(3); walkers.scare(o.p.x, o.p.z + 5, 30); step(0.2)
  assert.equal(odd.live.length, 0); assert.equal(scene.children.length, before); assert.equal(o.p.path, null)
  const b = odd.spawn('backwards', 250, -100)
  let back = 0
  step(6, { each() { const p = b.p; if (Math.hypot(p.vx, p.vz) > 0.5 && p.vx * Math.sin(p.h) - p.vz * Math.cos(p.h) < -0.4) back++ } })
  assert.ok(back > 30, String(back))
})

test('they turn up by themselves, not too many, and not when asked to stay away', () => {
  const { odd, step } = town(), seen = new Set()
  step(30); assert.equal(odd.live.length, 0)
  step(120, { busy: 0.5, quiet: false, each() { assert.ok(odd.live.length <= MOST); for (const o of odd.live) seen.add(o.id) } })
  assert.ok(seen.size >= 4, [...seen].join())
})
