// Other players' cars in an online world (public/meshcars.js): smooth between states, gone when they leave.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMeshCars, sample, stateOf, DELAY, EXTRAPOLATE, STALE, GONE, REBUILD, DRAW } from '../public/meshcars.js'

function fakeScene() {
  const added = new Set()
  return { added, add: (m) => added.add(m), remove: (m) => added.delete(m) }
}
function fakeBuild(log) {
  return (b) => {
    const m = { visible: true, position: { set(x, y, z) { Object.assign(this, { x, y, z }) } }, rotation: { set(x, y, z) { Object.assign(this, { x, y, z }) } },
      userData: { disposed: false, dispose() { this.disposed = true }, update(o) { m.speed = o.speed } }, build: b }
    log.push(m)
    return m
  }
}

test('sample: between two states it interpolates, past the last it runs on for a while, heading takes the short way', () => {
  const states = [{ at: 0, x: 0, y: 0, z: 0, h: 3.1, vx: 10, vz: 0 }, { at: 100, x: 1, y: 0, z: 0, h: -3.1, vx: 10, vz: 0 }]
  const mid = sample(states, 50)
  assert.equal(mid.x, 0.5)
  assert.ok(Math.abs(Math.abs(mid.h) - Math.PI) < 0.01, 'wraps through pi, not through zero')
  assert.equal(sample(states, 100 + 1000).x, 1 + 10 * EXTRAPOLATE / 1000, 'runs on at most EXTRAPOLATE ms')
  assert.equal(sample(states, -50).x, 0)
  assert.equal(sample([], 0), null)
})

test('cars appear, move smoothly, change build, and go on leave, kick or silence', () => {
  let t = 0
  const scene = fakeScene(), meshes = []
  const others = createMeshCars({ scene, build: fakeBuild(meshes), now: () => t })
  const b1 = { vehicle: 1 }, b2 = { vehicle: 2 }
  for (let i = 0; i <= 10; i++) { t = i * 50; others.message({ type: 'mesh-car', id: 'a', u: { x: i, y: 0, z: 0, h: 0, vx: 20, vz: 0, build: b1 } }) }
  assert.equal(others.count, 1)
  assert.equal(meshes.length, 0, 'built in frame(), not on arrival')
  others.frame()
  assert.equal(meshes.length, 1)
  const m = meshes[0]
  assert.equal(m.visible, true)
  assert.ok(Math.abs(m.position.x - (10 - DELAY / 50)) < 1e-9, 'drawn DELAY ms behind the newest state')
  assert.equal(m.position.y, 0.07)
  // A new build: a new mesh, the old one disposed. At most one rebuild every REBUILD ms a car, so a
  // change half a second after the car appeared waits, and the next state after REBUILD brings it.
  t += 50
  others.message({ type: 'mesh-car', id: 'a', u: { x: 11, y: 0, z: 0, h: 0, vx: 20, vz: 0, build: b2 } })
  others.frame()
  assert.equal(meshes.length, 1, 'too soon: the old mesh stays')
  t += REBUILD
  others.message({ type: 'mesh-car', id: 'a', u: { x: 12, y: 0, z: 0, h: 0, vx: 20, vz: 0, build: b2 } })
  others.frame()
  assert.equal(meshes.length, 2)
  assert.equal(meshes[1].build, b2)
  assert.equal(m.userData.disposed, true)
  assert.ok(!scene.added.has(m) && scene.added.has(meshes[1]))
  // Silent: hidden after STALE, gone after GONE.
  t += STALE + 10
  others.frame()
  assert.equal(meshes[1].visible, false)
  t += GONE
  others.frame()
  assert.equal(others.count, 0)
  assert.equal(scene.added.size, 0)
  // Leave and kick remove at once.
  others.message({ type: 'mesh-car', id: 'b', u: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: b1 } })
  others.message({ type: 'mesh-car', id: 'c', u: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: b1 } })
  others.message({ type: 'mesh-leave', id: 'b' })
  others.message({ type: 'mesh-kicked', id: 'c', flags: ['teleport'] })
  assert.equal(others.count, 0)
  others.message({ type: 'mesh-car', id: 'd' })
  others.message(null)
  assert.equal(others.count, 0, 'junk is ignored')
})

test('seventy players: cars are built near the player, one a frame, and far ones are not drawn', () => {
  let t = 0
  const scene = fakeScene(), meshes = []
  const others = createMeshCars({ scene, build: fakeBuild(meshes), now: () => t })
  for (let i = 0; i < 69; i++) others.message({ type: 'mesh-car', id: 'p' + i, u: { x: i < 60 ? i * 3 : 5000 + i, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: { vehicle: 1 } } })
  const from = { x: 0, z: 0 }
  others.frame({ from })
  assert.equal(meshes.length, 1, 'one build a frame')
  for (let f = 0; f < 100; f++) { t += 16; others.frame({ from }) }
  assert.equal(meshes.length, 60, 'only the 60 within DRAW are built')
  assert.ok(meshes.every((m) => m.visible))
  // Drive away: they are hidden, not rebuilt.
  others.frame({ from: { x: -DRAW - 500, z: 0 } })
  assert.ok(meshes.every((m) => !m.visible))
  assert.equal(meshes.length, 60)
})

test('stateOf: what the player sends', () => {
  const u = stateOf({ x: 1, y: 2, z: 3, h: 0.5, vx: 4, vz: 5, speed: 6, air: true, secret: 1 }, { vehicle: 1 })
  assert.deepEqual(u, { x: 1, y: 2, z: 3, h: 0.5, vx: 4, vz: 5, build: { vehicle: 1 }, air: true })
})
