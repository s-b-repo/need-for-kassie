// bloodfx.js: opt-in marks on the road after a knock-down, only at the 'strong' rating.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createBloodFx, bloodOn, marksFor, CAPACITY, LIFE, FLAG } from '../public/bloodfx.js'

const store = (o = {}) => {
  const m = new Map(Object.entries(o))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647)

test('off by default; on only with the flag and the strong rating', () => {
  assert.equal(bloodOn(store()), false)
  assert.equal(bloodOn(store({ [FLAG]: 'off' })), false)
  assert.equal(bloodOn(store({ [FLAG]: 'on' })), true, 'an unset rating is the shipped strong')
  assert.equal(bloodOn(store({ [FLAG]: 'on', 'kassie-voice-rating': 'mild' })), false)
  assert.equal(bloodOn(store({ [FLAG]: 'on', 'kassie-voice-rating': 'strong' })), true)
  assert.equal(bloodOn(store({ [FLAG]: 'on' }), 'clean'), false)
  assert.equal(bloodOn(store({ [FLAG]: 'on' }), () => 'strong'), true)
  assert.equal(bloodOn(null), false)
  assert.equal(bloodOn({ getItem() { throw new Error('blocked') } }), false)
})

test('one hit lays a pool and, faster, splats and tyre smears, all of modest size', () => {
  const slow = marksFor({ speed: 2 }, seeded(3))
  assert.deepEqual(slow.map((m) => m.kind), ['pool'])
  const fast = marksFor({ speed: 22, track: 1.6 }, seeded(4))
  assert.deepEqual(fast.map((m) => m.kind), ['pool', 'splat', 'splat', 'smear'])
  for (const speed of [0, 5, 12, 30, 400, NaN])
    for (const m of marksFor({ speed }, seeded(5))) {
      assert.ok(Number.isFinite(m.along) && m.along >= 0 && m.along <= 15, `along ${m.along}`)
      if (m.kind === 'pool') assert.ok(m.length <= 1.8 && m.width <= m.length)
      if (m.kind === 'smear') assert.ok(m.length <= 9 && m.width > 0.1 && m.width <= 0.32)
    }
})

test('marks are drawn while the flag is on, fade over their life and recycle the oldest', () => {
  const scene = new THREE.Scene(), storage = store({ [FLAG]: 'on' })
  const blood = createBloodFx({ THREE, scene, storage, ground: () => 5, rng: seeded(7) })
  assert.ok(scene.getObjectByName('blood-marks'))
  const laid = blood.hit({ x: 10, z: 20, speed: 15, heading: Math.PI / 2 })
  assert.equal(blood.count, laid.length)
  assert.equal(blood.mesh.count, laid.length)
  // Heading east (π/2): the pool lies east of the impact, on the ground given.
  const pool = laid.find((m) => m.kind === 'pool')
  assert.ok(pool.x > 10 && Math.abs(pool.z - 20) < 0.5 && Math.abs(pool.y - 5.03) < 1e-9)
  blood.update(LIFE * 0.5)
  assert.ok(blood.life(0) === 1, 'full strength for most of its life')
  blood.update(LIFE * 0.4)
  assert.ok(blood.life(0) > 0 && blood.life(0) < 1)
  blood.update(LIFE)
  assert.equal(blood.life(0), 0)
  for (let i = 0; i < 40; i++) blood.hit({ x: i, z: 0, speed: 20, y: 0 })
  assert.equal(blood.count, CAPACITY)
  // Turned off: nothing more is laid.
  storage.setItem(FLAG, 'off')
  assert.deepEqual(blood.hit({ x: 0, z: 0, speed: 20 }), [])
  blood.clear()
  assert.equal(blood.mesh.count, 0)
  blood.dispose()
  assert.equal(scene.getObjectByName('blood-marks'), undefined)
})

test('nothing at all without the flag, and bad input is ignored', () => {
  const blood = createBloodFx({ THREE, scene: new THREE.Scene(), storage: store() })
  assert.deepEqual(blood.hit({ x: 1, z: 1, speed: 30 }), [])
  assert.equal(blood.count, 0)
  const on = createBloodFx({ THREE, scene: new THREE.Scene(), storage: store({ [FLAG]: 'on' }) })
  assert.deepEqual(on.hit({ x: NaN, z: 1 }), [])
  assert.deepEqual(on.hit(), [])
  on.update(NaN)
  on.update(-5)
  assert.equal(on.count, 0)
})
