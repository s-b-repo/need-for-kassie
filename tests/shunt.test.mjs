import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createShuntCombat,
  SHUNT_COST,
  SHUNT_MIN_SPEED,
  SHUNT_COOLDOWN,
  SHUNT_BRACE_CUT,
  SHUNT_IMPULSE_MULT,
  ATTR_WINDOW,
  SIGNATURES,
} from '../public/shunt.js'

const makeCar = (over = {}) => ({ x: 0, z: 0, h: 0, vx: 0, vz: -20, speed: 20, tank: 0.8, air: false, ...over })

test('shunt applies directional impulse, brace damage cut, and cooldown gates', () => {
  const sh = createShuntCombat()
  const car = makeCar({ h: 0 }) // north: forward=(0,-1), right=(1,0)

  const right = sh.trigger(car, { dir: 1, allowed: true })
  assert.equal(right.ok, true)
  assert.equal(right.dir, 'right')
  assert.ok(right.dvx > 7 && Math.abs(right.dvz) < 0.01)
  assert.equal(right.tankCost, SHUNT_COST)
  assert.ok(Math.abs(sh.braceFactor() - (1 - SHUNT_BRACE_CUT)) < 1e-6)
  assert.equal(sh.impulseScale(), SHUNT_IMPULSE_MULT)

  // Immediate re-trigger blocked by cooldown
  const again = sh.trigger(car, { dir: -1, allowed: true })
  assert.equal(again.ok, false)
  assert.equal(again.reason, 'cooldown')

  // Advance past cooldown
  sh.step(SHUNT_COOLDOWN + 0.1)
  assert.equal(sh.braceFactor(), 1)
  assert.equal(sh.impulseScale(), 1)

  // Forward ram when steering straight
  const fwd = sh.trigger(car, { dir: 0, allowed: true })
  assert.equal(fwd.ok, true)
  assert.equal(fwd.dir, 'forward')
  assert.ok(fwd.dvz < -8 && Math.abs(fwd.dvx) < 0.01)
})

test('shunt rejects slow, airborne, disallowed, or low-boost triggers', () => {
  const sh = createShuntCombat()
  assert.equal(sh.trigger(makeCar({ speed: SHUNT_MIN_SPEED - 1 }), { allowed: true }).reason, 'slow')
  assert.equal(sh.trigger(makeCar({ air: true }), { allowed: true }).reason, 'airborne')
  assert.equal(sh.trigger(makeCar({ tank: SHUNT_COST - 0.05 }), { allowed: true }).reason, 'no-boost')
  assert.equal(sh.trigger(makeCar(), { allowed: false }).reason, 'disallowed')
})

test('Counter-Shunt Parry against active KSS PIT or Box play refills boost and halves cooldown', () => {
  const sh = createShuntCombat()
  const car = makeCar({ x: 0, z: 0, h: 0 })
  const enemy = { id: 'kss-1', car: { x: 4, z: 0, h: 0 } }
  const res = sh.trigger(car, {
    dir: 1,
    allowed: true,
    plays: { now: { kind: 'pit', phase: 'on' } },
    units: [enemy],
  })
  assert.equal(res.ok, true)
  assert.equal(res.parry, true)
  assert.equal(res.label, 'PIT COUNTER!')
  assert.equal(res.parryUnit, enemy)
  assert.ok(res.parryBoost > SHUNT_COST)
  assert.ok(sh.state.cooldown <= SHUNT_COOLDOWN * 0.51)
})

test('signature takedown classification prioritizes flyover > drop > traffic > wall > pit > shunt > standard', () => {
  const sh = createShuntCombat()

  // Wall slam
  sh.noteContact('u1', { byShunt: true, deck: 0 })
  sh.noteUnitEnvHit('u1', { kind: 'wall' })
  const w1 = sh.classifyWreck('u1', { baseBounty: 1000 })
  assert.equal(w1.signature, 'wall')
  assert.equal(w1.mult, SIGNATURES.wall.mult)
  assert.equal(w1.totalBounty, 1400)
  assert.equal(w1.bonusCash, 400)

  // Flyover send beats wall slam
  sh.noteContact('u2', { byShunt: true, deck: 1 })
  sh.noteUnitEnvHit('u2', { kind: 'wall' })
  const w2 = sh.classifyWreck('u2', { baseBounty: 1000, unitDeck: 0 })
  assert.equal(w2.signature, 'flyover')
  assert.equal(w2.totalBounty, 2000)

  // Traffic check
  sh.noteContact('u3', { byShunt: false })
  sh.noteUnitEnvHit('u3', { kind: 'traffic' })
  assert.equal(sh.classifyWreck('u3', { baseBounty: 800 }).signature, 'traffic')

  // PIT spinout
  sh.noteContact('u4', { rearQuarter: true, spinRate: 3.2 })
  assert.equal(sh.classifyWreck('u4', { baseBounty: 800 }).signature, 'pit')

  // Shunt KO
  sh.noteContact('u5', { byShunt: true })
  assert.equal(sh.classifyWreck('u5', { baseBounty: 800 }).signature, 'shunt')

  // Expired contact falls back to standard
  sh.noteContact('u6', { byShunt: true })
  sh.step(ATTR_WINDOW + 0.5)
  const w6 = sh.classifyWreck('u6', { baseBounty: 800 })
  assert.equal(w6.signature, 'standard')
  assert.equal(w6.attributed, false)
})
