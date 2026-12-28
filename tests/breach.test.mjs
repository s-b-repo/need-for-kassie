import test from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluateRoadblockBreach,
  createBreakerSpectacle,
  BREACH_MIN_SPEED,
  BREACH_SHUNT_SPEED,
  BREACH_SPEED_KEEP,
  BREACH_DAMAGE_MULT,
  DROP_BLIND_SEC,
} from '../public/breach.js'

const makeCar = (over = {}) => ({ x: 0, z: 0, h: 0, speed: 28, ...over })

test('tail-clip roadblock breach flings cruiser into neighbor (Domino) and preserves 86% speed', () => {
  // Blocking cruiser parked sideways facing east (h = PI/2 -> forward is (1, 0)), center at (0, 0)
  const u1 = { block: true, hard: false, car: { x: 0, z: 0, h: Math.PI / 2, hl: 2.4 } }
  // Neighbor parked west of u1 at (-5, 0) — clipping u1's nose (+1.8, 0) flings u1 west (-x) into u2!
  const u2 = { block: true, hard: false, car: { x: -5, z: 0, h: Math.PI / 2, hl: 2.4 } }

  const car = makeCar({ x: 1.8, z: 0, h: 0, speed: 28 })
  const res = evaluateRoadblockBreach(car, u1, [u1, u2])
  assert.equal(res.breached, true)
  assert.equal(res.domino, true)
  assert.equal(res.label, 'DOMINO BREACH!')
  assert.equal(res.speedKeep, BREACH_SPEED_KEEP)
  assert.equal(res.damageMult, BREACH_DAMAGE_MULT)
  assert.ok(res.boostAdd >= 0.25)
  assert.ok(res.gadgetCdCut >= 5)
  assert.ok(res.unitImpulse.vx < 0)
  assert.equal(res.dominoTarget.unit, u2)
})

test('roadblock breach rejects armoured 8-star units, slow hits, and non-shunt center hits', () => {
  const armoured = { block: true, hard: true, car: { x: 0, z: 0, h: Math.PI / 2, hl: 2.4 } }
  assert.equal(evaluateRoadblockBreach(makeCar({ x: 2 }), armoured).reason, 'armoured')

  const normal = { block: true, hard: false, car: { x: 0, z: 0, h: Math.PI / 2, hl: 2.4 } }
  assert.equal(evaluateRoadblockBreach(makeCar({ x: 2, speed: BREACH_MIN_SPEED - 2 }), normal).reason, 'too-slow')
  assert.equal(evaluateRoadblockBreach(makeCar({ x: 0.1, speed: 25 }), normal).reason, 'center-hit')

  // Shunt lowers speed threshold AND allows center punch-through!
  const shunted = evaluateRoadblockBreach(makeCar({ x: 0.1, speed: BREACH_SHUNT_SPEED + 1 }), normal, [normal], { shuntActive: true })
  assert.equal(shunted.breached, true)
  assert.equal(shunted.domino, false)
  assert.equal(shunted.label, 'ROADBLOCK BREACH!')
})

test('breaker spectacle scales multi-crush bounty/slowmo and creates 4s KSS-blinding dust cloud', () => {
  const spec = createBreakerSpectacle()

  const trig = spec.onDropTrigger({ key: 'tower:1' }, { boosting: true, speed: 30 })
  assert.equal(trig.powered, true)
  assert.ok(trig.speedRestore > 0.9)

  // 1 cruiser crushed
  const c1 = spec.onDropCatch('tower:1', ['k1'], { stars: 2, baseBounty: 600, x: 100, z: -50 })
  assert.equal(c1.label, 'DROP CRUSH!')
  assert.equal(c1.bonusMult, 1.0)
  assert.equal(spec.isBlinded(110, -50), true)
  assert.equal(spec.isBlinded(200, -50), false)

  // 3 cruisers crushed -> MULTI-CRUSH!
  const c3 = spec.onDropCatch('sign:2', ['k2', 'k3', 'k4'], { stars: 3, baseBounty: 600, x: 0, z: 0 })
  assert.equal(c3.label, 'DROP MULTI-CRUSH! ×3')
  assert.ok(c3.bonusMult > 2.1)
  assert.ok(c3.bonusCash > 1500)
  assert.ok(c3.slowmo >= 0.55)
  assert.ok(c3.camFocus && c3.camFocus.zoomOut > 1.25)
  assert.equal(spec.state.totalCrushed, 4)

  // Dust cloud dissipates after DROP_BLIND_SEC
  spec.step(DROP_BLIND_SEC + 0.1)
  assert.equal(spec.isBlinded(110, -50), false)
  assert.equal(spec.state.camFocus, null)
})
