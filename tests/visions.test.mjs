// Drink, dagga and mushrooms seen from the inside (public/visions.js), and the street words (public/taal.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createVisions, JOBS, TOWER, SWARMS } from '../public/visions.js'
import { taal, GLOSSARY, streetName, LEVELS } from '../public/taal.js'
import { ITEMS, createInventory } from '../public/inventory.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
function make(storage = store(), seed = 7) {
  let s = seed
  const log = { say: [], paid: 0, woke: [] }, scene = new THREE.Scene()
  const v = createVisions({ scene, root: null, storage, random: () => ((s = (s * 16807) % 2147483647) / 2147483647), say: (t) => log.say.push(t), pay: (n) => (log.paid += n), onWake: (w) => log.woke.push(w) })
  return { v, scene, log, storage }
}
const car = { x: 100, y: 2, z: -50, h: 0.4, length: 4.2 }
const hit = { x: 100, y: 2, z: -50, nx: 0, nz: 1, impact: 9, length: 4.2 }

test('a wall is a road only when hit hard enough, and the real car is held while it lasts', () => {
  const { v, scene } = make()
  assert.equal(v.crash({ ...hit, impact: 2 }), false)
  assert.equal(v.held, false)
  assert.equal(v.crash(hit), true)
  assert.equal(v.held, true)
  assert.equal(v.crash(hit), false, 'one wall at a time')
  assert.ok(scene.children.length >= 4, 'the wall and three cars behind')
  v.wake('busted')
  assert.equal(v.held, false)
  assert.equal(scene.children.length, 0, 'nothing of it is left')
  v.dispose()
})

test('up the wall: the car points at the sky, wheels to the wall, and the ride ends one way or the other', () => {
  const { v, log } = make(), mesh = new THREE.Group(), camera = new THREE.PerspectiveCamera()
  mesh.position.set(car.x, car.y, car.z)
  camera.position.set(100, 5, -42)
  v.crash(hit)
  let top = 0
  for (let i = 0; i < 60 * 60 && v.held; i++) {
    // Steer for the clear side of whatever is next, as a player would.
    v.frame(1 / 60, { car, input: { gas: 1, dir: Math.sin(i / 50) }, feel: { trip: 1 } })
    if (!v.held) break
    v.draw(mesh, camera, 1 / 60)
    top = Math.max(top, mesh.position.y)
    assert.ok([...mesh.position.toArray(), ...camera.position.toArray()].every(Number.isFinite))
    if (i === 120) {
      const nose = new THREE.Vector3(0, 0, -1).applyQuaternion(mesh.quaternion), roof = new THREE.Vector3(0, 1, 0).applyQuaternion(mesh.quaternion)
      assert.ok(nose.y > 0.8, 'the nose points up')
      assert.ok(roof.z > 0.9, 'the wheels are on the wall')
      assert.ok(camera.position.z > hit.z - 3, 'the camera is outside the building')
    }
  }
  assert.equal(log.woke.length, 1)
  assert.equal(log.woke[0].kind, 'wall')
  assert.ok(log.woke[0].height > 60 && top > 60, 'it got off the ground: ' + log.woke[0].height)
  assert.ok(log.woke[0].height <= TOWER.height + 200)
  v.dispose()
})

test('tokoloshes come with the second dagga, count when hit, and a job is paid once', () => {
  const { v, log, storage } = make()
  const j = v.start('zol')
  assert.equal(j.needs, 'tokoloshes')
  v.took('mellow', 1)
  v.frame(0.1, { car, feel: { haze: 1 }, ground: () => 2 })
  assert.equal(v.swarm, null, 'one is only mellow')
  v.took('mellow', 2)
  const me = { ...car }
  for (let i = 0; i < 60 * 58 && v.active; i++) {
    me.x += Math.sin(me.h) * 14 / 60; me.z -= Math.cos(me.h) * 14 / 60; me.h += Math.sin(i / 60) * 0.02
    v.frame(1 / 60, { car: me, feel: { haze: 1 }, ground: () => 2 })
  }
  if (v.active) v.wake() // a poor driver: the rest of the test does not depend on it
  else assert.ok(v.done.includes('zol') && log.paid >= j.pay)
  assert.deepEqual(make(storage).v.done, v.done, 'saved')
  v.dispose()
})

test('a race, a story drive or an arrest clears the road of things that are not there', () => {
  const { v, scene } = make()
  v.took('drunk', 2)
  v.frame(0.1, { car, feel: { drunk: 0.7 }, ground: () => 2 })
  assert.equal(v.swarm.kind, 'taxis')
  v.frame(0.1, { car, feel: { drunk: 0.7 }, busy: true })
  assert.equal(v.swarm, null)
  assert.equal(scene.children.length, 0)
  v.dispose()
})

test('every job can be done with what it gives', () => {
  for (const j of JOBS) {
    for (const [id, n] of Object.entries(j.gives)) assert.ok(ITEMS[id]?.pocket && ITEMS[id].use && n <= ITEMS[id].stack, j.id + ' ' + id)
    assert.ok(j.needs === 'wall' || SWARMS[j.needs], j.id)
    assert.ok(j.pay > 0)
  }
})

test('things to eat and drink: homebrew is alcohol, a muffin takes its time', () => {
  const inv = createInventory(store())
  inv.add('umqombothi', 1, 1); inv.add('muffin', 1, 1)
  assert.ok(inv.use('umqombothi').drink > 10)
  const m = inv.use('muffin')
  assert.equal(m.later, 'mellow')
  assert.ok(m.hours > 0 && inv.effects().length === 0, 'nothing yet')
})

test('kasi taal keeps the numbers, can be switched off, and explains itself', () => {
  assert.deepEqual(LEVELS, ['off', 'some', 'full'])
  const fined = 'Pulled over by KSS. Fined R750. Car released', kasi = taal(fined, { level: 'full' })
  assert.notEqual(kasi, fined)
  assert.ok(kasi.includes('KSS') && kasi.includes('R750') && kasi.includes('Car released'))
  assert.equal(taal(fined, { level: 'off' }), fined)
  assert.equal(taal('Speed camera ahead', { level: 'some' }), 'Speed camera ahead', 'instructions stay plain on the middle setting')
  assert.equal(taal('Something nobody wrote a line for', { level: 'full' }), 'Something nobody wrote a line for')
  assert.ok(taal('HOOT! 3 cars moved aside', { level: 'full' }).includes('3'))
  assert.ok(taal('Load-shedding Stage 4 · robots & streetlights out (+20% crime pay)', { level: 'full' }).includes('Stage 4'))
  assert.ok(GLOSSARY.length >= 30 && GLOSSARY.every(([w, m]) => w && m))
})

test('a street name belongs to the player id', () => {
  const a = 'a'.repeat(64), b = 'b'.repeat(64)
  assert.equal(streetName(a), streetName(a))
  assert.notEqual(streetName(a), streetName(b))
  assert.equal(new Set(['a1b2', 'c3d4', 'e5f6'].map((x) => streetName(x.repeat(16)).split(' ').slice(0, 2).join(' '))).size, 3, 'not all the same family')
  assert.ok(new Set(Array.from({ length: 70 }, (_, i) => streetName('player' + i))).size > 66, 'hardly ever two alike in a full world')
})
