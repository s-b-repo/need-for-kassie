// Rigid bodies for knocked props (public/physics.js, Rapier).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPhysics, fieldHeights, SPAN, CELL } from '../public/physics.js'

const slope = (x, z) => 100 + 0.1 * x // a 1 in 10 rise to the east
const run = (physics, seconds) => { for (let t = 0; t < seconds; t += 1 / 60) physics.step(1 / 60) }

test('field heights run along x first, as Rapier reads them', () => {
  const { n, heights } = fieldHeights((x, z) => x + 1000 * z, 0, 0, 0.5, 8, 2)
  assert.equal(n, 4)
  assert.equal(heights.length, 25)
  assert.equal(heights[0], -4 + 1000 * -4 + 0.5)
  assert.equal(heights[1], -4 + 1000 * -2 + 0.5, 'the second value is one cell south, not east')
  assert.equal(heights[5], -2 + 1000 * -4 + 0.5, 'the next row is one cell east')
})

test('a thrown cone lands on the land, rolls to rest and sleeps', async () => {
  // A road's grade (3 %). On a 1 in 10 a cone on its side keeps circling round its tip, as real ones do.
  const slope = (x, z) => 100 + 0.03 * x
  const physics = createPhysics()
  await physics.warm()
  assert.ok(physics.ready)
  const cone = physics.add({ shape: 'cone', half: { y: 0.35, r: 0.18 }, at: { x: 0, y: slope(0, 0) + 0.4, z: 0 }, velocity: { x: 0, y: 4, z: -6 }, spin: { x: 6, y: 1, z: 0 }, mass: 2.5, ground: slope })
  run(physics, 8)
  const p = cone.translation()
  const floor = slope(p.x, p.z)
  assert.ok(p.y > floor - 0.05 && p.y < floor + 0.45, `rests on the slope: ${p.y.toFixed(2)} over ${floor.toFixed(2)}`)
  assert.ok(Math.hypot(p.x, p.z) > 1, 'it went somewhere')
  assert.ok(cone.isSleeping() || Math.hypot(cone.linvel().x, cone.linvel().y, cone.linvel().z) < 0.05, 'it has stopped')
  physics.dispose()
})

test('things stand on a bridge deck, not the land under it', async () => {
  const physics = createPhysics()
  await physics.warm()
  const flat = () => 50
  const box = physics.add({ shape: 'box', half: { x: 0.4, y: 0.3, z: 0.1 }, at: { x: 5, y: 58.5, z: 5 }, mass: 6, ground: flat, lift: 8 })
  run(physics, 3)
  assert.ok(Math.abs(box.translation().y - 58.1) < 0.25, `on the deck at 58: ${box.translation().y.toFixed(2)}`)
  physics.dispose()
})

test('a body flung off its field is pinned there, and empty fields go', async () => {
  const physics = createPhysics()
  await physics.warm()
  const ball = physics.add({ shape: 'ball', half: { r: 0.3 }, at: { x: 0, y: slope(0, 0) + 1, z: 0 }, velocity: { x: 0, y: 2, z: 60 }, mass: 1, ground: slope })
  run(physics, 2)
  const p = ball.translation()
  assert.ok(ball.isFixed(), 'pinned')
  assert.ok(p.z < SPAN / 2 + 2 && p.y > slope(p.x, p.z) - 1, `held near the edge, above ground: z ${p.z.toFixed(1)}`)
  // Two knocks close together share a field; a knock far off gets its own.
  const near = physics.add({ shape: 'ball', half: { r: 0.2 }, at: { x: 3, y: slope(3, 0) + 1, z: 0 }, ground: slope })
  const far = physics.add({ shape: 'ball', half: { r: 0.2 }, at: { x: 400, y: slope(400, 0) + 1, z: 0 }, ground: slope })
  assert.equal(physics.count, 3)
  for (const b of [ball, near, far]) physics.remove(b)
  assert.equal(physics.count, 0)
  physics.step(1 / 60)
  assert.equal(CELL, 2)
  physics.dispose()
})
