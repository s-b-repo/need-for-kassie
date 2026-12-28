import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCamFeel, MAX_ROLL } from '../public/camfeel.js'

const { abs, hypot, sin, cos } = Math

test('camfeel: swings behind velocity vector during drifts and stays forward when reversing', () => {
  const cf = createCamFeel()
  // Car pointing north (h = 0), drifting hard right (vx = 12, vz = -18 => ~33 deg slip).
  const driftCar = { x: 0, y: 0, z: 0, h: 0, vx: 12, vz: -18, speed: hypot(12, 18), steer: 0.6, ax: 0, ay: 6 }
  let pose
  for (let i = 0; i < 60; i++) pose = cf.step(1 / 60, driftCar, { cam: 0, back: 7.7, up: 2.65 })
  assert.ok(pose.driftLag > 0.15, `expected positive drift swing lag, got ${pose.driftLag}`)
  assert.ok(pose.aimX > 1.5, `expected corner look-ahead into right turn, got aimX=${pose.aimX}`)
  assert.ok(pose.roll < 0 && abs(pose.roll) <= MAX_ROLL + 1e-6, `expected gentle corner roll, got ${pose.roll}`)

  // Reversing should NOT whip camera 180 degrees around.
  cf.reset()
  const revCar = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 10, speed: 10, steer: 0, ax: 0, ay: 0 }
  for (let i = 0; i < 40; i++) pose = cf.step(1 / 60, revCar, { cam: 0, back: 7.7, up: 2.65 })
  assert.ok(abs(pose.driftLag) < 0.01, `reversing keeps nose-behind chase angle, got ${pose.driftLag}`)
  assert.ok(pose.eyeZ > 5, `camera stays behind car in reverse, eyeZ=${pose.eyeZ}`)
})

test('camfeel: boost & surge pull camera back, heavy braking moves closer, reducedMotion calms G offsets', () => {
  const cf = createCamFeel()
  const baseCar = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -25, speed: 25, steer: 0, ax: 0, ay: 0, fire: false, surge: 0 }
  let neutral
  for (let i = 0; i < 90; i++) neutral = { ...cf.step(1 / 60, baseCar, { cam: 0, back: 7.7 }) }

  let boosted
  for (let i = 0; i < 90; i++) boosted = { ...cf.step(1 / 60, { ...baseCar, fire: true, ax: 8 }, { cam: 0, back: 7.7 }) }
  assert.ok(boosted.backDist > neutral.backDist + 0.7, `boost pullback: ${boosted.backDist} vs ${neutral.backDist}`)

  let surged
  for (let i = 0; i < 90; i++) surged = { ...cf.step(1 / 60, { ...baseCar, surge: 4, ax: 10 }, { cam: 0, back: 7.7 }) }
  assert.ok(surged.backDist > boosted.backDist + 0.25, `surge pulls further: ${surged.backDist} vs ${boosted.backDist}`)

  let braked
  for (let i = 0; i < 90; i++) braked = { ...cf.step(1 / 60, { ...baseCar, ax: -11 }, { cam: 0, back: 7.7 }) }
  assert.ok(braked.backDist < neutral.backDist - 0.3, `braking moves closer: ${braked.backDist} vs ${neutral.backDist}`)

  // reducedMotion zeroes roll and G pullback.
  let calm
  for (let i = 0; i < 90; i++) calm = { ...cf.step(1 / 60, { ...baseCar, fire: true, surge: 5, ax: 12, ay: 10 }, { cam: 0, back: 7.7, reducedMotion: true }) }
  assert.ok(abs(calm.roll) < 0.002)
  assert.ok(abs(calm.backDist - 7.7) < 0.05)
})

test('camfeel: smooth wall avoidance pulls in progressively without 1-frame roof teleport', () => {
  const cf = createCamFeel()
  const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -15, speed: 15, steer: 0, ax: 0, ay: 0, deck: 0 }
  for (let i = 0; i < 40; i++) cf.step(1 / 60, car, { cam: 0, back: 7.7, up: 2.65 })
  const ref = cf.step(1 / 60, car, { cam: 0, back: 7.7, up: 2.65 })
  const before = { ...ref }

  // A wall 4 m behind the car blocks distances > 4 m.
  const blocked = (_x0, _z0, _x1, z1) => z1 > 4
  const step1Ref = cf.step(1 / 60, car, { cam: 0, back: 7.7, up: 2.65, blocked })
  assert.equal(step1Ref, ref, 'reuses output object (zero per-frame allocations)')
  const step1 = { ...step1Ref }
  // No single-frame teleport to car roof (+3.5 m).
  assert.ok(abs(step1.eyeY - before.eyeY) < 0.5, `no instant roof teleport: dy=${abs(step1.eyeY - before.eyeY)}`)
  assert.ok(step1.backDist < before.backDist, 'camera smoothly starts pulling inward')

  let settled = step1
  for (let i = 0; i < 45; i++) settled = { ...cf.step(1 / 60, car, { cam: 0, back: 7.7, up: 2.65, blocked }) }
  assert.ok(settled.backDist <= 4.1, `settled clear of wall: backDist=${settled.backDist}`)

  // Even when completely boxed in, lift rises smoothly without NaN.
  const allBlocked = () => true
  let lifted = settled
  for (let i = 0; i < 45; i++) lifted = { ...cf.step(1 / 60, car, { cam: 0, back: 7.7, up: 2.65, blocked: allBlocked }) }
  assert.ok(lifted.eyeY > before.eyeY + 1.5)
})

test('camfeel: overhead mode, ground clearance, and NaN resilience', () => {
  const cf = createCamFeel()
  const car = { x: 10, y: 2, z: -20, h: 0.5, vx: 5, vz: -10, speed: 11, steer: 0.5 }
  const top = cf.step(1 / 60, car, { cam: 3, back: 0.1, up: 80 })
  assert.equal(top.roll, 0)
  assert.equal(top.aimX, 10)
  assert.equal(top.aimZ, -20)
  assert.ok(top.eyeY >= 81)

  // Ground clearance keeps eye above steep hillside behind the car.
  cf.reset()
  const hill = cf.step(1 / 60, { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0 }, { cam: 0, back: 7.7, up: 2.65, ground: () => 5 })
  assert.ok(hill.eyeY >= 6.4, `expected hill clearance >= 6.4, got ${hill.eyeY}`)

  // Non-finite inputs stay completely finite.
  const bad = cf.step(NaN, { x: NaN, y: Infinity, z: undefined, h: NaN, vx: NaN, vz: NaN, steer: NaN, ax: NaN, ay: NaN })
  for (const val of Object.values(bad)) assert.ok(Number.isFinite(val))
})
