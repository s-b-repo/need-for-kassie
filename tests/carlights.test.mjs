import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createCarLights,
  brightsTrafficEffect,
  COURTESY_CASH,
  COURTESY_COOLDOWN,
  TAUNT_EXTEND,
  BLUFF_GRACE_MULT,
} from '../public/carlights.js'

const makeCar = (over = {}) => ({ x: 0, y: 0, z: 0, h: 0, speed: 24, steer: 0, w: 0, ...over })

const makeTraffic = (items) => {
  const n = items.length
  return {
    n,
    x: items.map((o) => o.x),
    y: items.map((o) => o.y ?? 0),
    z: items.map((o) => o.z),
    h: items.map((o) => o.h ?? 0),
    state: items.map((o) => o.state ?? 0),
    wrecked: items.map((o) => o.wrecked ?? 0),
    verge: items.map(() => 0),
    vergeSide: items.map(() => 0),
    drv: items.map((o) => ({ type: o.type ?? 'ordinary' })),
  }
}

test('brights flash clears yielding fast-lane traffic left while chancers stay stubborn', () => {
  const car = makeCar({ h: 0 }) // heading north (-z)
  const traffic = makeTraffic([
    { x: 0.5, z: -30, h: 0, type: 'dawdler' },   // ahead, yields
    { x: -1.0, z: -55, h: 0, type: 'careful' },  // ahead, yields
    { x: 0.0, z: -40, h: 0, type: 'chancer' },   // stubborn
    { x: 0.0, z: -120, h: 0, type: 'dawdler' },  // too far (>95m)
    { x: 0.0, z: 20, h: 0, type: 'ordinary' },   // behind player
  ])

  const res = brightsTrafficEffect(car, traffic)
  assert.equal(res.yielded.length, 2)
  assert.equal(res.stubborn.length, 1)
  assert.equal(res.stubborn[0].i, 2)
  assert.ok(traffic.verge[0] > 3)
  assert.equal(traffic.vergeSide[0], 1) // pull left in SA
  assert.equal(traffic.verge[2], 0)
})

test('night brights dazzle oncoming KSS units within range with per-unit cooldown', () => {
  const lights = createCarLights()
  const car = makeCar({ h: 0 })
  const chase = {
    units: [
      { id: 'k1', car: { x: 2, z: -40, h: Math.PI } }, // oncoming
      { id: 'k2', car: { x: 2, z: -40, h: 0 } },       // same direction (not dazzled)
    ],
  }
  const first = lights.flashBrights({ car, chase, night: true, clock: 10 })
  assert.equal(first.dazzled.length, 1)
  assert.equal(first.dazzled[0].id, 'k1')
  assert.equal(first.heard, 'brights')

  // Immediately flashing again respects dazzle cooldown
  const second = lights.flashBrights({ car, chase, night: true, clock: 11 })
  assert.equal(second.dazzled.length, 0)
})

test('SA courtesy hazards reward thanks after yield with anti-farm cooldown, and taunt after overtake', () => {
  const lights = createCarLights()
  const car = makeCar({ h: 0, speed: 25 })
  const traffic = makeTraffic([{ x: 0, z: -25, h: 0, type: 'dawdler' }])

  lights.flashBrights({ car, traffic, clock: 1 })
  const thanks = lights.pressHazards({ clock: 2.5, car, traffic })
  assert.equal(thanks.kind, 'thanks')
  assert.equal(thanks.callout, 'SHARP! THANKS')
  assert.equal(thanks.cash, COURTESY_CASH)

  // Anti-farm cooldown prevents immediate R50 spam
  const spam = lights.pressHazards({ clock: 3.5, car, traffic })
  assert.equal(spam.kind, 'thanks')
  assert.equal(spam.cash, 0)

  // After cooldown + fresh yield, pays again
  lights.flashBrights({ car, traffic, clock: 1 + COURTESY_COOLDOWN + 2 })
  const thanks2 = lights.pressHazards({ clock: 1 + COURTESY_COOLDOWN + 3, car, traffic })
  assert.equal(thanks2.cash, COURTESY_CASH)

  // Overtake -> Hazard Taunt extends hustle timer
  lights.reset()
  lights.notePass(10)
  const taunt = lights.pressHazards({ clock: 11, car })
  assert.equal(taunt.kind, 'taunt')
  assert.equal(taunt.callout, 'HAZARD TAUNT!')
  assert.equal(taunt.hustleExtend, TAUNT_EXTEND)
})

test('double-tap hazards locks continuous hazards and enables low-heat breakdown bluff', () => {
  const lights = createCarLights()
  const stoppedCar = makeCar({ speed: 0.5 })

  lights.pressHazards({ clock: 1.0, car: stoppedCar })
  const lock = lights.pressHazards({ clock: 1.25, car: stoppedCar })
  assert.equal(lock.mode, 'continuous-on')
  assert.equal(lock.hazardsOn, true)

  lights.step(0.1, stoppedCar, { chase: { heat: 2 } })
  const out = lights.output(stoppedCar, { night: false })
  assert.equal(out.hazard, true)
  assert.equal(out.bluffing, true)
  assert.equal(out.graceMult, BLUFF_GRACE_MULT)
  assert.equal(out.breaksStealth, true)

  // At 3+ stars breakdown bluff no longer fools KSS
  lights.step(0.1, stoppedCar, { chase: { heat: 3.5 } })
  assert.equal(lights.output(stoppedCar).bluffing, false)

  // Single tap turns locked hazards off cleanly
  const off = lights.pressHazards({ clock: 3.0, car: stoppedCar })
  assert.equal(off.mode, 'continuous-off')
  assert.equal(lights.output(stoppedCar).hazard, false)
})

test('turn indicators toggle and auto-cancel after completing a turn', () => {
  const lights = createCarLights()
  const car = makeCar({ h: 0, steer: 0.6, w: 1.2 })

  assert.equal(lights.toggleSignal(-1, 0), -1)
  assert.equal(lights.output(car).signal, -1)

  // Turn 60 deg left and then straighten wheel
  car.h = -1.05
  lights.step(0.1, car)
  assert.equal(lights.output(car).signal, -1) // still turning

  car.steer = 0; car.w = 0
  lights.step(0.1, car)
  assert.equal(lights.output(car).signal, 0) // auto-cancelled!
})
