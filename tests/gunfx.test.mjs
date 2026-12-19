// gunfx.js: muzzle flash, tracer and what a round finds. Non-graphic: nothing comes off a person.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createGunFx, muzzleOf, endOf, FLASH, TRACER, RANGE } from '../public/gunfx.js'
import { RANGE as GUN_RANGE } from '../public/gunplay.js'

const seeded = (s = 3) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const fake = () => { const got = []; return { got, emit: (...a) => got.push(a) } }
const tick = (fx, seconds, step = 1 / 60) => { for (let t = 0; t < seconds; t += step) fx.frame(step) }

test('the muzzle is outside the driver window, and a miss flies the gun range', () => {
  assert.equal(RANGE, GUN_RANGE)
  const car = { x: 10, z: 20, h: 0 }
  const m = muzzleOf(car, Math.PI / 2)
  assert.ok(m[0] > 11.2, 'right of the car (SA right-hand drive) and out of the window')
  assert.ok(m[1] > 1 && m[1] < 1.5)
  const p = muzzleOf(car, -Math.PI / 2, { side: -1 })
  assert.ok(p[0] < 8.8)
  const e = endOf([0, 1, 0], 0)
  assert.deepEqual(e.map((v) => Math.round(v)), [0, 1, -RANGE], 'heading 0 is north, -z')
})

test('a shot flashes once, briefly; the tracer reaches the far end and lands what it hit there', () => {
  const scene = new THREE.Scene(), sparks = fake()
  const fx = createGunFx(scene, { sparks, random: seeded() })
  assert.equal(scene.children.length, 3, 'three draws')
  assert.ok(fx.shot({ from: [0, 1.2, 0], to: [0, 1, -34], hit: 'metal' }))
  fx.frame(1 / 60)
  const lit = fx.count
  assert.equal(lit.flashes, 1)
  assert.equal(lit.streaks, 1)
  assert.ok(fx.light > 0.4)
  assert.equal(fx.meshes[0].geometry.drawRange.count, 48, '16 triangles a flash')
  const tris = fx.meshes[0].geometry.attributes.position.array
  for (let i = 0; i < 48 * 3; i++) assert.ok(Number.isFinite(tris[i]))
  // Never a white block: no colour channel far over 1, and the flash is warm (red over blue).
  const col = fx.meshes[0].geometry.attributes.color.array
  for (let i = 0; i < 48 * 3; i += 3) assert.ok(col[i] <= 1.2 && col[i] >= col[i + 2])
  tick(fx, FLASH * 1.6)
  assert.equal(fx.count.flashes, 0, 'gone within a few frames')
  assert.equal(fx.light, 0)
  assert.equal(sparks.got.length, 0, 'nothing lands before the tracer gets there')
  tick(fx, 34 / TRACER + 0.05)
  assert.equal(sparks.got.length, 1, 'sparks off metal at the far end')
  assert.deepEqual(sparks.got[0].slice(0, 3).map((v) => Math.round(v)), [0, 1, -34])
  tick(fx, 2)
  assert.deepEqual(fx.count, { flashes: 0, streaks: 0, dust: 0 })
  assert.ok(fx.meshes.every((m) => !m.visible), 'nothing drawn when nothing is alive')
  fx.dispose()
  assert.equal(scene.children.length, 0)
})

test('glass glints, a wall or the road puffs dust, a person gets nothing, a miss nothing', () => {
  const at = (hit) => {
    const sparks = fake(), fx = createGunFx(null, { sparks, random: seeded(5) })
    fx.shot({ from: [0, 1, 0], to: [6, 1, 0], hit, tracer: false })
    fx.frame(1 / 60)
    const c = fx.count
    fx.dispose()
    return { ...c, sparks: sparks.got.length }
  }
  assert.ok(at('glass').streaks >= 5 && at('glass').dust === 0)
  assert.ok(at('wall').dust >= 4)
  assert.ok(at('ground').dust >= 4)
  assert.ok(at('tyre').dust >= 4)
  assert.equal(at('metal').sparks, 1)
  assert.deepEqual(at('person'), { flashes: 1, streaks: 0, dust: 0, sparks: 0 })
  assert.deepEqual(at(null), { flashes: 1, streaks: 0, dust: 0, sparks: 0 })
})

test('bad input draws nothing; the pools wrap without growing', () => {
  const fx = createGunFx(null, { random: seeded(7), flashes: 4, streaks: 8, dust: 16 })
  assert.equal(fx.shot({ from: [0, 1, NaN], to: [1, 1, 1] }), false)
  assert.equal(fx.shot({}), false)
  for (let i = 0; i < 50; i++) fx.shot({ from: [0, 1, 0], to: [i, 1, -40], hit: 'wall' })
  fx.frame(0.01)
  const c = fx.count
  assert.ok(c.flashes <= 4 && c.streaks <= 8 && c.dust <= 16)
  assert.equal(fx.meshes[0].geometry.attributes.position.count, 4 * 48)
  fx.dispose()
})
