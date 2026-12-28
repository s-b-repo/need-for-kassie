import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createStuntDrive,
  BURNOUT_MAX_SPEED,
  LAUNCH_ZONE,
  LAUNCH_ACC_MULT,
  LAUNCH_TOP_ADD,
  SPIN_RING_RAD,
  SPINNER_VEHICLES,
} from '../public/stuntdrive.js'

const makeCar = (over = {}) => ({
  x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, speed: 0,
  steer: 0, slide: 0, slip: 0, rpm: 0.2, air: false, ...over,
})

test('line-lock burnout ramps RPM and perfect release triggers Launch Control surge', () => {
  const s = createStuntDrive()
  const car = makeCar({ speed: 2, vx: 0, vz: -2 })
  let last = null
  // Hold W+S straight until RPM lands inside LAUNCH_ZONE
  for (let i = 0; i < 60; i++) {
    last = s.step(0.05, car, { gas: 1, brake: 1, dir: 0 }, { vehicle: 1, allowed: true })
    assert.equal(last.overridePhysics, true)
    car.vx = last.vx; car.vz = last.vz; car.speed = Math.hypot(car.vx, car.vz)
    if (last.rpm >= LAUNCH_ZONE[0] + 0.04 && last.rpm <= LAUNCH_ZONE[1] - 0.04) break
  }
  assert.ok(last.rpm >= LAUNCH_ZONE[0] && last.rpm <= LAUNCH_ZONE[1], `expected RPM in launch zone, got ${last.rpm}`)
  assert.equal(last.spinning.active, true)
  assert.equal(last.spinning.burnout, true)

  // Release brake while keeping throttle pinned
  const launch = s.step(0.05, car, { gas: 1, brake: 0, dir: 0 }, { vehicle: 1, allowed: true })
  assert.equal(launch.overridePhysics, false)
  assert.equal(launch.accMult, LAUNCH_ACC_MULT)
  assert.equal(launch.topAdd, LAUNCH_TOP_ADD)
  assert.ok(launch.events.some((e) => e.type === 'launch-perfect'))
  assert.ok(launch.boostAdd > 0.1)
})

test('over-rev burnout release triggers smoky burnout launch instead of perfect launch', () => {
  const s = createStuntDrive()
  const car = makeCar()
  let last = null
  for (let i = 0; i < 45; i++) {
    last = s.step(0.05, car, { gas: 1, brake: 1, dir: 0 }, { vehicle: 1, allowed: true })
  }
  assert.ok(last.rpm > LAUNCH_ZONE[1])
  const release = s.step(0.05, car, { gas: 1, brake: 0, dir: 0 }, { vehicle: 1, allowed: true })
  assert.ok(release.events.some((e) => e.type === 'launch-overrev'))
  assert.ok(release.smoke >= 0.8)
})

test('Kasi donut spinning accumulates full circles, spin-switch, heatRisk at 3+, and exposes shared spinning state', () => {
  const s = createStuntDrive()
  const car = makeCar({ x: 10, z: -20 })
  assert.ok(SPINNER_VEHICLES.has(17)) // Kasi Box 325 (Gusheshe)

  const donuts = []
  let sawSwitch = false
  // Hold W+S+Right for ~8.5s to complete 3 full donuts
  for (let i = 0; i < 170; i++) {
    const out = s.step(0.05, car, { gas: 1, brake: 1, dir: 1 }, { vehicle: 17, allowed: true })
    assert.equal(out.overridePhysics, true)
    assert.equal(out.spinning.active, true)
    assert.equal(out.spinning.burnout, false)
    assert.equal(out.spinning.dir, 1)
    assert.equal(out.spinning.x, car.x)
    car.h = out.h; car.vx = out.vx; car.vz = out.vz; car.w = out.w
    car.speed = Math.hypot(car.vx, car.vz)
    for (const e of out.events) if (e.type === 'donut') donuts.push(e)
  }
  assert.ok(donuts.length >= 3, `expected >=3 donuts, got ${donuts.length}`)
  assert.equal(donuts[0].heatRisk, false)
  assert.equal(donuts[2].heatRisk, true)
  assert.ok(s.spinning.spins >= 3)
  assert.ok(s.spinning.intensity >= 0.85)

  // Switch steering direction mid-spin -> SPIN SWITCH!
  const sw = s.step(0.05, car, { gas: 1, brake: 1, dir: -1 }, { vehicle: 17, allowed: true })
  if (sw.events.some((e) => e.type === 'spin-switch')) sawSwitch = true
  assert.equal(sawSwitch, true)
})

test('Rockford J-turn triggers after fast reverse -> 180 flip -> forward exit', () => {
  const s = createStuntDrive()
  // Facing north (h = 0 -> forward is (0, -1)), so reversing means vz = +10
  const car = makeCar({ h: 0, vx: 0, vz: 10, speed: 10 })
  for (let i = 0; i < 8; i++) s.step(0.05, car, { gas: 0, brake: 1, dir: 0 }, { allowed: true })

  // Spin 180 deg clockwise over 0.6s
  for (let i = 1; i <= 12; i++) {
    car.h = (Math.PI * i) / 12
    car.vx = Math.sin(car.h) * 4
    car.vz = -Math.cos(car.h) * 4
    car.speed = 4
    s.step(0.05, car, { gas: 0.5, brake: 0, dir: 1 }, { allowed: true })
  }
  // Drive forward at >6 m/s facing south (h = PI -> forward is (0, +1))
  car.h = Math.PI
  car.vx = 0; car.vz = 9; car.speed = 9
  const out = s.step(0.05, car, { gas: 1, brake: 0, dir: 0 }, { allowed: true })
  const jt = out.events.find((e) => e.type === 'j-turn')
  assert.ok(jt, 'expected j-turn event')
  assert.equal(jt.label, 'ROCKFORD J-TURN!')
})

test('switchback drift chain and touchdown drift trigger and respect crash cancellation', () => {
  const s = createStuntDrive()
  const car = makeCar({ speed: 20, vx: 0, vz: -20, slide: 0.6 })
  // Sustain right slide 0.4s
  for (let i = 0; i < 8; i++) s.step(0.05, car, { gas: 1 }, { allowed: true })
  // Snap to left slide 0.3s -> switchback!
  car.slide = -0.65
  let sawSwitchback = false
  for (let i = 0; i < 6; i++) {
    const out = s.step(0.05, car, { gas: 1 }, { allowed: true })
    if (out.events.some((e) => e.type === 'switchback')) sawSwitchback = true
  }
  assert.equal(sawSwitchback, true)

  // Touchdown drift: airborne >= 0.4s, land clean into slide
  s.reset()
  car.air = true; car.slide = 0; car.speed = 24
  for (let i = 0; i < 10; i++) s.step(0.05, car, { gas: 1 }, { allowed: true })
  car.air = false; car.slide = 0.7
  const landed = s.step(0.05, car, { gas: 1 }, { allowed: true })
  assert.ok(landed.events.some((e) => e.type === 'touchdown-drift'))

  // Crash immediately after landing cancels touchdown drift
  s.reset()
  car.air = true; car.slide = 0
  for (let i = 0; i < 10; i++) s.step(0.05, car, { gas: 1 }, { allowed: true })
  s.crash(1)
  car.air = false; car.slide = 0.7
  const blocked = s.step(0.05, car, { gas: 1 }, { allowed: true })
  assert.equal(blocked.events.length, 0)
})

test('does not engage burnout above BURNOUT_MAX_SPEED or when disallowed', () => {
  const s = createStuntDrive()
  const fastCar = makeCar({ speed: BURNOUT_MAX_SPEED + 5, vz: -(BURNOUT_MAX_SPEED + 5) })
  const out = s.step(0.05, fastCar, { gas: 1, brake: 1, dir: 0 }, { allowed: true })
  assert.equal(out.overridePhysics, false)
  const slowCar = makeCar({ speed: 2 })
  const off = s.step(0.05, slowCar, { gas: 1, brake: 1, dir: 1 }, { allowed: false })
  assert.equal(off.overridePhysics, false)
  assert.ok(SPIN_RING_RAD > 5 && SPIN_RING_RAD < 6.3)
})
