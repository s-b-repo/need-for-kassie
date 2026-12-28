import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  gridStatus,
  shedStageAt,
  isShedding,
  formatPlate,
  cleanPlate,
  createTolls,
  TOLLS,
  pitstopFor,
  sanitiseControls,
  loadControls,
  saveControls,
  compassOf,
  applySpeedLimiter,
} from '../public/saFeatures.js'
import { createBlueLights, TIERS, TIER_ORDER } from '../public/bluelights.js'
import { buildCar, bodies } from '../public/cars3d.js'
import { vehicles, lights, drivable, factory, spec } from '../public/model.js'
import { BOOT } from '../public/inventory.js'
import { VEHICLE_BUILT } from '../public/impacts.js'
import { prices } from '../public/career.js'
import { makeCar, drive, street } from '../public/handling.js'

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

function makeStraightCity(len = 2500) {
  const pts = [0, 0, 0, -len]
  const cum = [0, len]
  const edge = { a: 'a', b: 'b', pts, cum, len, kind: 0, width: 10, flags: 0, dead: false }
  const nodes = new Map([
    ['a', { key: 'a', x: 0, z: 0, edges: [edge] }],
    ['b', { key: 'b', x: 0, z: -len, edges: [edge] }],
  ])
  return {
    nodes,
    nearestRoad(x, z, reach, filter) {
      if (filter && !filter(edge)) return null
      if (Math.abs(x) > reach) return null
      const s = Math.max(0, Math.min(len, -z))
      return { e: edge, x: 0, z: -s, s, h: 0, d: Math.abs(x) }
    },
    offRoad: () => 0,
    inWater: () => false,
    inBuilding: () => null,
    down: new Set(),
    surface: () => ({ y: 0, e: edge }),
    terrain: { height: () => 0 },
    collide: () => null,
  }
}

test('load-shedding schedule, blackouts, and payout multipliers', () => {
  assert.equal(shedStageAt('off', 18), 0)
  assert.equal(shedStageAt('6', 12), 6)
  assert.equal(isShedding(0, 19), false)
  assert.equal(isShedding(2, 19), true)
  assert.equal(isShedding(2, 12), false)
  assert.equal(isShedding(6, 23), true)
  assert.equal(gridStatus('6', 17).dark, true)
  assert.equal(gridStatus('6', 17).bonus, 1.4)
  assert.equal(gridStatus('off', 18, { forced: true }).dark, true)
  assert.equal(gridStatus('off', 18, { forced: true }).stage, 6)
  assert.equal(gridStatus('off', 18).dark, false)
})

test('SA provincial plates, e-toll gantries, pitstops, and compass/limiter', () => {
  assert.equal(cleanPlate('gp!! 420-za'), 'GP 420ZA')
  assert.equal(formatPlate('WC', 'jozi 7', 1), 'JOZI 7 WC')
  assert.equal(formatPlate('XX', '', 2), 'RK 07 GP')
  assert.equal(pitstopFor('spaza').id, 'kota')
  assert.equal(pitstopFor('tavern').id, 'wash')
  assert.equal(pitstopFor('other').id, 'patch')
  assert.equal(compassOf(0), 'N')
  assert.equal(compassOf(Math.PI / 2), 'E')
  assert.equal(applySpeedLimiter(1, 5, 60), 1)
  assert.equal(applySpeedLimiter(1, 20, 60), 0)
  assert.equal(applySpeedLimiter(1, 40, 0), 1)

  const tolls = createTolls((lat, lon) => [lon * 1000, -lat * 1000])
  assert.equal(tolls.gates.length, TOLLS.length)
  const g0 = tolls.gates[0]
  assert.equal(tolls.frame(10, { x: g0.x, z: g0.z, speed: 20 })[0].name, 'toll-paid')
  assert.equal(tolls.paid, g0.fee)
  assert.equal(tolls.frame(20, { x: g0.x, z: g0.z, speed: 20 }).length, 0, 'cooldown avoids double billing')
  assert.equal(tolls.frame(120, { x: g0.x, z: g0.z, speed: 45 }, { chasing: false })[0].name, 'toll-dodged')
  assert.equal(tolls.frame(240, { x: g0.x, z: g0.z, speed: 25 }, { drafting: true })[0].name, 'toll-exempt')
  assert.equal(tolls.dodged, 2)
})

test('control preferences persist and sanitise invalid values', () => {
  const s = memory()
  const bad = sanitiseControls({ assist: 9, steerSens: 42, deadzone: -1, driftMode: 'yes', camFov: 99, glowMode: 'spark', plateProv: 'ZZ', loadShed: '9', plateText: 'a$b#c123456' })
  assert.equal(bad.assist, 1)
  assert.equal(bad.steerSens, 1)
  assert.equal(bad.deadzone, 0.1)
  assert.equal(bad.driftMode, false)
  assert.equal(bad.camFov, 0)
  assert.equal(bad.glowMode, 'solid')
  assert.equal(bad.plateProv, 'GP')
  assert.equal(bad.loadShed, 'auto')
  assert.equal(bad.plateText, 'ABC12345')

  const custom = { ...bad, assist: 0, driftMode: true, glowMode: 'rainbow', speedLimiter: 120, plateProv: 'ZN' }
  assert.equal(saveControls(s, custom), true)
  const loaded = loadControls(s)
  assert.equal(loaded.assist, 0)
  assert.equal(loaded.driftMode, true)
  assert.equal(loaded.glowMode, 'rainbow')
  assert.equal(loaded.speedLimiter, 120)
  assert.equal(loaded.plateProv, 'ZN')
})

test('bluelights supports deputy, minister, and cabinet tiers plus dossier grabs', () => {
  const city = makeStraightCity(3000)
  const vip = createBlueLights(city, { random: () => 0 })
  assert.deepEqual(TIER_ORDER, ['deputy', 'minister', 'cabinet', 'state'])
  assert.equal(TIERS.deputy.roles.length, 3)
  assert.equal(TIERS.minister.roles.length, 4)
  assert.equal(TIERS.cabinet.roles.length, 6)
  assert.equal(TIERS.state.roles.length, 8)
  assert.equal(TIERS.state.dossier, 25000000)
  assert.equal(TIERS.minister.roles.includes('principal'), true)

  const car = { x: 0, z: -1000, h: 0, speed: 0 }
  assert.equal(vip.spawn(car, 'cabinet', { forced: true, ahead: 120, trip: 5000 }), true)
  assert.equal(vip.tier, 'cabinet')
  let news = vip.frame(0.05, car, 0)
  assert.equal(vip.cars.length, 6)
  assert.equal(vip.principal.build.vehicle, 18, 'principal rides the Indlovu V8 SUV')
  assert.ok(news.some((n) => n.name === 'vip-coming' && n.count === 6))

  // Ram the principal until broken, then park beside it for 3 s to collect the dossier.
  let hit = null
  for (let i = 0; i < 6 && !hit?.broken; i++) {
    const p = vip.principal
    hit = vip.contact(p.x, p.z, 0, -58)
    for (let t = 0; t < 2; t += 0.25) vip.frame(0.25, car, 0)
  }
  assert.ok(hit?.broken, 'convoy vehicle can be disabled by repeated hits')
  let gotDossier = false
  const parked = { x: vip.principal.x + 4, z: vip.principal.z, h: 0, speed: 0 }
  for (let t = 0; t < 5 && !gotDossier; t += 0.25) {
    news = vip.frame(0.25, parked, 0)
    if (news.some((n) => n.name === 'vip-dossier' && n.amount === TIERS.cabinet.dossier)) gotDossier = true
  }
  assert.equal(gotDossier, true, 'holding beside disabled motorcade grabs the dossier')
  assert.equal(vip.grabbed, true)
})

test('expanded fleet, glow colours, animated glow modes, and drift tuning', () => {
  assert.equal(vehicles.length, 22)
  assert.equal(bodies.length, 22)
  assert.equal(factory.length, 22)
  assert.equal(BOOT.length, 22)
  assert.equal(VEHICLE_BUILT.length, 22)
  assert.equal(lights.length, 12)
  for (const id of [17, 18, 19, 20, 21]) {
    assert.ok(drivable.includes(id))
    assert.ok(prices[id] > 0)
  }

  const car = buildCar({ ...factory[20], glow: 9 })
  const fx = car.getObjectByName('fx')
  const sample = () => Array.from(fx.geometry.attributes.color.array)
  car.userData.update({ glowMode: 'solid', time: 0 })
  const base = sample()
  car.userData.update({ glowMode: 'solid', boost: true, time: 0.1 })
  const boosted = sample()
  assert.notDeepEqual(boosted, base, 'boost flares underglow')
  car.userData.update({ glowMode: 'rainbow', time: 0.4 })
  const rain1 = sample()
  car.userData.update({ glowMode: 'rainbow', time: 1.5 })
  const rain2 = sample()
  assert.notDeepEqual(rain1, rain2, 'rainbow mode cycles underglow over time')
  car.userData.update({ glowMode: 'split', time: 0.2 })
  assert.notDeepEqual(sample(), base, 'split mode blends complementary rear hue')
  car.userData.dispose()

  // Handling drift mode allows more lively steering & yaw under throttle than street assist.
  const city = makeStraightCity(2000)
  const runCar = (drift) => {
    const c = makeCar(0, -100, 0)
    c.vx = 0; c.vz = -26; c.speed = 26
    const s = street(spec(factory[17])) // the car as the open world drives it
    for (let i = 0; i < 60; i++) drive(c, { gas: 1, brake: 0, dir: 1, hand: i < 12 }, s, { dt: 1 / 60, assist: 1, drift }, city)
    return Math.abs(c.slide)
  }
  assert.equal(runCar(true) > runCar(false), true, 'drift mode opens up greater slide angle')
})

test('new decals 4..9 build cleanly inside budget and serverless room/event hardening holds', async () => {
  const { cleanRoom, cleanEvent } = await import('../net/bridge.mjs')
  assert.equal(cleanRoom('jozi 7'), 'JOZI7')
  assert.equal(cleanRoom('ab'), null)
  assert.equal(cleanEvent({ map: 'm1', type: 'callout', text: 'Sharp!' }, 'm1').ok, true)
  assert.equal(cleanEvent(JSON.parse('{"map":"m1","type":"x","__proto__":{"polluted":true}}'), 'm1').ok, false)
  assert.equal(cleanEvent({ map: 'm1', type: 'x'.repeat(70) }, 'm1').ok, false)
  assert.equal(cleanEvent({ map: 'wrong', type: 'callout' }, 'm1').ok, false)
  for (let g = 4; g <= 9; g++) {
    const c = buildCar({ ...factory[2], graphics: g, glow: 5 })
    assert.ok(c.getObjectByName('body').geometry.attributes.position.count > 0, `decal ${g} renders`)
    c.userData.dispose()
  }
})
