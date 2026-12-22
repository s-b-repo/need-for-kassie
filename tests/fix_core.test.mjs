import test from 'node:test'
import assert from 'node:assert/strict'
import { City, Traffic, Pursuit, makeCar, street, along, TILE, flags } from '../public/roam.js'
import { createBlueLights, TIERS, BODY_EXTENTS, GAP } from '../public/bluelights.js'
import { createTacticalRuntime, gadgetById } from '../public/tactical.js'
import { sanitiseControls, createTolls } from '../public/saFeatures.js'
import { bodies } from '../public/cars3d.js'
import { factory, spec } from '../public/model.js'
import { projection } from '../public/geo.js'
import { manifest, load } from './tiles.mjs'

function makeStraightCity(len = 2500, lift = 0) {
  const pts = [0, 0, 0, -len]
  const cum = [0, len]
  const rise = lift > 0 ? [Math.round(lift * 10), Math.round(lift * 10)] : null
  const edge = {
    a: 'a',
    b: 'b',
    pts: Float32Array.from(pts),
    cum: Float32Array.from(cum),
    len,
    kind: 0,
    width: 10,
    lanes: 4,
    flags: flags.oneway,
    speed: 30,
    dead: false,
    cars: [],
    lift: rise ? Float32Array.from([lift, lift]) : null,
    top: rise ? Float32Array.from([lift, lift]) : null,
    blend: rise ? Float32Array.from([1, 1]) : null,
  }
  const nodes = new Map([
    ['a', { key: 'a', x: 0, z: 0, edges: [edge], signal: false }],
    ['b', { key: 'b', x: 0, z: -len, edges: [edge], signal: false }],
  ])
  return {
    edge,
    nodes,
    edges: new Set([edge]),
    version: 1,
    terrain: { height: () => 0 },
    roadY: (e, _s, _t) => (e.lift ? e.lift[0] : 0),
    nearestRoad(x, z, reach, filter, y) {
      if (filter && !filter(edge)) return null
      if (Math.abs(x) > reach) return null
      const py = edge.lift ? edge.lift[0] : 0
      if (y !== undefined && Math.abs(py - y) > 4) return null
      const s = Math.max(0, Math.min(len, -z))
      return { e: edge, seg: 0, t: s / len, x: 0, y: py, z: -s, s, h: 0, lift: edge.lift ? edge.lift[0] : 0, d: Math.abs(x) }
    },
    offRoad: () => 0,
    inWater: () => false,
    inBuilding: () => null,
    blocked: () => false,
    down: new Set(),
    surface: () => ({ y: lift, ground: 0, e: edge, lift, margin: 5, roof: null, cover: null }),
    collide: () => 0,
    nearestNode: (x, z) => (Math.abs(z) < len / 2 ? nodes.get('a') : nodes.get('b')),
    route: () => null,
  }
}

function makeRealCity() {
  const proj = projection(manifest.projection)
  const [x, z] = proj.world(-26.2044, 28.0456)
  const city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
  return { city, x, z }
}

test('roam: Pursuit.clear, !level decay/reset, and shoulder crashGrace guard', () => {
  const { city, x, z } = makeRealCity()
  const r = city.nearestRoad(x, z, 200, (e) => e.kind < 8)
  const s = street(spec({ ...factory[2] }))
  const env = { dt: 1 / 60, grip: 1 }
  const player = makeCar(r.x, r.z, r.h)
  player.y = r.y

  const chase = new Pursuit(city, 3)
  chase.jammed = 9
  chase.blind = 5
  chase.crashGrace = 2.5
  chase.seen = true
  chase.wrecks.push({ car: makeCar(r.x, r.z, r.h), kind: 'patrol', t: 0 })
  chase.clear()
  assert.equal(chase.jammed, 0)
  assert.equal(chase.blind, 0)
  assert.equal(chase.crashGrace, 0)
  assert.equal(chase.seen, false)
  assert.equal(chase.wrecks.length, 0)

  // !level branch with heat === 0 zeroes stale jammed/blind/crashGrace and clears seen
  chase.heat = 0
  chase.jammed = 8
  chase.blind = 4
  chase.crashGrace = 2
  chase.seen = true
  chase.update(0.1, player, s, env)
  assert.equal(chase.jammed, 0)
  assert.equal(chase.blind, 0)
  assert.equal(chase.crashGrace, 0)
  assert.equal(chase.seen, false)

  // !level branch with 0 < heat < 1 decays them
  chase.heat = 0.8
  chase.jammed = 5
  chase.blind = 3
  chase.crashGrace = 1.5
  chase.seen = true
  chase.update(0.5, player, s, env)
  assert.equal(chase.seen, false)
  assert.ok(chase.jammed < 5 && chase.jammed > 4)
  assert.ok(chase.blind < 3 && chase.blind > 2)
  assert.ok(chase.crashGrace < 1.5 && chase.crashGrace > 0.5)

  // shoulder(): gentle brush (rel <= 3) must not set crashGrace, and > 0.2 must not reset it
  const u = { car: makeCar(player.x, player.z, 0), role: 3, hard: false, heavy: 1.5 }
  player.vx = 0
  player.vz = 1.5 // moving south into u.car from north (rel = 1.5)
  player.x = u.car.x
  player.z = u.car.z - 2.0
  chase.crashGrace = 0
  chase.shoulder(u, player, u.car.x, u.car.z, 2.5, 1.5)
  assert.equal(chase.crashGrace, 0, 'gentle shoulder brush must not suppress arrest')

  player.x = u.car.x
  player.z = u.car.z - 2.0
  player.vz = 10 // moving south into u.car (rel = 10)
  u.car.vz = 0
  chase.crashGrace = 0.8
  chase.shoulder(u, player, u.car.x, u.car.z, 2.5, 1.5)
  assert.equal(chase.crashGrace, 0.8, 'must not keep refreshing crashGrace above 0.2')

  chase.crashGrace = 0.1
  player.x = u.car.x
  player.z = u.car.z - 2.0
  player.vz = 10
  chase.shoulder(u, player, u.car.x, u.car.z, 2.5, 1.5)
  assert.equal(chase.crashGrace, 3, 'hard impact when grace <= 0.2 grants 3 s grace')
})

test('roam: Traffic.contact rigid scrape and low-rel snap-back prevention', () => {
  const city = makeStraightCity(1000)
  const t = new Traffic(city, 2)
  t.n = 1
  t.target = 1
  t.place(0, city.edge, 1, 200)
  t.kind[0] = 0
  t.v[0] = 10
  t.pose(0)

  // Slow side-on scrape against rigid probe must move & knock traffic, leaving probe fixed.
  const probe = { x: t.x[0] + 1.5, y: t.y[0], z: t.z[0], h: t.h[0], vx: 0, vz: -11, hw: 0.96, hl: 2.59 }
  const px0 = probe.x, pz0 = probe.z, tx0 = t.x[0]
  t.contact(probe, 6, 0, 4, 1 / 60, true)
  assert.equal(probe.x, px0, 'rigid probe x unchanged')
  assert.equal(probe.z, pz0, 'rigid probe z unchanged')
  assert.equal(t.state[0], 1, 'scraped traffic knocked loose by rigid probe')
  assert.ok(t.x[0] < tx0, 'traffic shoved away from rigid probe')

  // Low rel (<= 0.3) overlap with non-rigid probe updates s/off so pose() does not snap back.
  t.place(1, city.edge, 1, 300)
  t.kind[1] = 0
  t.v[1] = 10
  t.pose(1)
  t.n = 2
  t.target = 2
  const sBefore = t.s[1]
  const gently = { x: t.x[1], y: t.y[1], z: t.z[1] + 4.0, h: 0, vx: 0, vz: -10.1, hw: 0.95, hl: 2.25 }
  t.contact(gently, 1, 0, 1, 1 / 60, false)
  assert.ok(t.s[1] !== sBefore, 's[i] adjusted on low-rel overlap instead of snapping back')
})

test('roam: Traffic.update checks stops elevation and lets verge override stopped taxi hold', () => {
  const city = makeStraightCity(1000)
  const t = new Traffic(city, 2)
  t.n = 2
  t.target = 2

  // Car 0: elevated stop 10 m overhead must be ignored; same-level stop brakes it.
  t.place(0, city.edge, 1, 100)
  t.kind[0] = 0
  t.pace[0] = 1
  t.v[0] = 15
  t.pose(0)
  t.stops = [{ x: t.x[0], y: t.y[0] + 10, z: t.z[0] - 12, radius: 4 }]
  t.update(0.2, { x: 200, z: t.z[0], y: 0 })
  assert.ok(t.v[0] > 14, 'overhead stop ignored: ' + t.v[0])

  t.stops = [{ x: t.x[0], y: t.y[0], z: t.z[0] - 12, radius: 4 }]
  const vBefore = t.v[0]
  t.update(0.2, { x: 200, z: t.z[0], y: 0 })
  assert.ok(t.v[0] < vBefore, 'same-level stop slows traffic: ' + t.v[0])

  // Car 1: stopped taxi with hold > 0 still clears onto the verge when verge > 0.
  t.place(1, city.edge, 1, 300)
  t.kind[1] = 3 // minibus taxi
  t.lane[1] = 1
  t.off[1] = 0
  t.v[1] = 0
  t.hold[1] = 5
  t.verge[1] = 4
  t.vergeSide[1] = -1
  t.pose(1)
  const offStart = t.off[1]
  for (let i = 0; i < 10; i++) t.update(0.1, { x: 200, z: t.z[1], y: 0 })
  assert.ok(t.off[1] < offStart - 4, `taxi cleared to negative verge despite hold: ${t.off[1]}`)
})

test('roam: Pursuit separates moving pursuers from parked roadblock cars and wrecks', () => {
  const city = makeStraightCity(1000)
  const chase = new Pursuit(city, 5)
  chase.heat = 4
  const blockCar = makeCar(0, -100, 0)
  blockCar.y = 0
  const rb = { car: blockCar, vehicle: 8, role: 3, kind: 'block', hard: true, heavy: 1.5, path: null, think: 0, input: { gas: 0, brake: 0, dir: 0, hand: true }, stuck: 0 }
  const moverCar = makeCar(0, -96.5, 0) // overlapping rb
  moverCar.y = 0
  moverCar.vx = 0
  moverCar.vz = -18
  moverCar.speed = 18
  const mover = { car: moverCar, vehicle: 6, role: 0, kind: 'patrol', path: null, think: 0, input: { gas: 0, brake: 0, dir: 0 }, stuck: 0, side: 1 }
  chase.units.push(rb, mover)

  const bx0 = rb.car.x, bz0 = rb.car.z
  chase.separate(mover)
  assert.equal(rb.car.x, bx0, 'roadblock stays anchored')
  assert.equal(rb.car.z, bz0, 'roadblock stays anchored')
  assert.ok(Math.abs(mover.car.z - rb.car.z) >= 4.7, 'moving unit pushed clear of roadblock: ' + (mover.car.z - rb.car.z))

  // Also test wreck separation on same y vs different y
  const wreckCar = makeCar(0, -196.5, 0)
  wreckCar.y = 0
  const wreck = { car: wreckCar, kind: 'patrol', t: 0 }
  chase.wrecks.push(wreck)
  mover.car.x = 0
  mover.car.z = -200
  mover.car.y = 0
  mover.car.vx = 0
  mover.car.vz = 12
  chase.separate(mover)
  assert.ok(Math.abs(mover.car.z - wreck.car.z) >= 4.7, 'moving unit separated from wreck')
})

test('bluelights: clear reset, state tier reach, hold/blockers, shove whole convoy, contact fixes, dead end & dossier y', () => {
  // BODY_EXTENTS matches cars3d.js bodies
  for (const [id, ext] of Object.entries(BODY_EXTENTS)) {
    const b = bodies[Number(id)]
    assert.ok(Math.abs(ext.hl - b.length / 2) < 1e-9, `vehicle ${id} hl mismatch`)
    assert.ok(Math.abs(ext.hw - b.width / 2) < 1e-9, `vehicle ${id} hw mismatch`)
  }

  const city = makeStraightCity(4000, 6)
  const vip = createBlueLights(city, { random: () => 0 })
  const car = { x: 0, y: 6, z: -1000, h: 0, speed: 0 }

  // hold: true prevents auto-spawn even when wait elapsed and heat === 0
  for (let i = 0; i < 600; i++) vip.frame(0.25, car, 0, { hold: true })
  assert.equal(vip.on, false, 'hold suppresses auto-spawn')

  // state tier gets 120 / 60 reach
  assert.equal(vip.spawn(car, 'state', { forced: true, ahead: 200 }), true)
  vip.frame(0.05, car, 0)
  assert.equal(vip.clearAhead.reach, 120)
  assert.equal(vip.plough.reach, 60)
  assert.equal(vip.cars.length, 8)
  assert.equal(vip.cars[0].y, 6, 'car carries road elevation')

  // shove covers vehicles alongside the WHOLE convoy length (including rear sweep) and checks y
  const sweep = vip.cars[vip.cars.length - 1]
  assert.ok(vip.shove(sweep.x + 2.4, sweep.z, sweep.y), 'shoves vehicle alongside rear sweep')
  assert.equal(vip.shove(sweep.x + 2.4, sweep.z, sweep.y + 8), null, 'ignores different elevation')
  const lead = vip.cars[0]
  assert.equal(vip.shove(lead.x - Math.sin(lead.h) * 10, lead.z + Math.cos(lead.h) * 10, lead.y), null, 'not directly behind lead on centerline')

  // contact: elevation check, per-car cooldown, tightened shove, tactical tough >= 24
  assert.equal(vip.contact(lead.x, lead.z, 0, 0, { y: lead.y + 6 }), null, 'ignores different y')
  const hit0 = vip.contact(vip.cars[0].x, vip.cars[0].z, 0, -20, { y: vip.cars[0].y })
  const hit1 = vip.contact(vip.cars[1].x, vip.cars[1].z, 0, -20, { y: vip.cars[1].y })
  assert.equal(hit0?.role, 'lead')
  assert.equal(hit1?.role, 'tactical', 'per-car cooldown allows hitting second car immediately')
  assert.equal(vip.contact(vip.cars[0].x, vip.cars[0].z, 0, -20, { y: vip.cars[0].y }), null, 'same car stays on cooldown')
  // Tactical (vehicle 8) takes less fractional damage than hatch lead at same relative speed
  assert.ok(hit1.damage < hit0.damage, `tactical tougher than hatch: ${hit1.damage} < ${hit0.damage}`)
  assert.ok(hit1.rel / hit1.damage >= 24)
  // After cooldown expires, a side-swipe at lon=0.2, lat=1.7 must not be misclassified as vip-shoved
  for (let i = 0; i < 8; i++) vip.frame(0.25, car, 0)
  const lead2 = vip.cars[0]
  const sideSwipe = vip.contact(lead2.x + 1.7, lead2.z - 0.2, 0, 0, { y: lead2.y })
  assert.equal(sideSwipe?.news?.name, 'vip-rammed', 'side-swipe at lon=0.2 lat=1.7 must be rammed, not vip-shoved')

  // blockers stop convoy on same y and ignore different y
  const aheadHigh = { x: lead.x, y: lead.y + 10, z: lead.z - 12, radius: 4 }
  vip.frame(0.1, car, 0, { blockers: [aheadHigh] })
  assert.equal(vip.blockedBy, null, 'elevated blocker ignored')

  const vBeforeBlocker = vip.cars[0].speed
  const aheadSame = { x: vip.cars[0].x, y: vip.cars[0].y, z: vip.cars[0].z - 10, radius: 4 }
  vip.frame(0.1, car, 0, { blockers: [aheadSame] })
  assert.equal(vip.blockedBy, aheadSame)
  assert.ok(vip.cars[0].speed < vBeforeBlocker - 2, `brakes sharply for same-y blocker: ${vBeforeBlocker} -> ${vip.cars[0].speed}`)
  aheadSame.z = vip.cars[0].z - 5
  vip.frame(0.1, car, 0, { blockers: [aheadSame] })
  assert.equal(vip.cars[0].speed, 0, 'stops dead before hitting blocker')

  // clear() resets hurt, brokenRole, tier, title, minister, dossier
  vip.clear()
  assert.equal(vip.tier, 'minister')
  assert.equal(vip.title, TIERS.minister.title)
  assert.equal(vip.minister, TIERS.minister.minister)
  assert.equal(vip.dossier, TIERS.minister.dossier)
  assert.equal(vip.brokenRole, null)
  assert.deepEqual(vip.hurt, TIERS.minister.roles.map(() => 0))
  assert.equal(vip.blockedBy, null)

  // deputy principal > escort toughness
  assert.ok(TIERS.deputy.tough > 14, 'deputy principal tougher than escort (14)')

  // dossierHold rejects different elevation
  assert.equal(vip.spawn(car, 'deputy', { forced: true, ahead: 100 }), true)
  vip.frame(0.05, car, 0)
  let broken = null
  for (let i = 0; i < 6 && !broken?.broken; i++) {
    const p = vip.principal
    broken = vip.contact(p.x, p.z, 0, 50, { y: p.y })
    for (let t = 0; t < 2; t += 0.25) vip.frame(0.25, car, 0)
  }
  assert.ok(broken?.broken)
  const above = { x: vip.principal.x, y: vip.principal.y + 8, z: vip.principal.z, h: 0, speed: 0 }
  let news = []
  for (let t = 0; t < 4; t += 0.25) news.push(...vip.frame(0.25, above, 0))
  assert.ok(!news.some((n) => n.name === 'vip-dossier'), 'cannot grab dossier from another deck')

  // dead end zeroes v so stopped convoy does not report c.speed > 5
  const shortCity = makeStraightCity(500, 0)
  const dvip = createBlueLights(shortCity, { random: () => 0 })
  assert.equal(dvip.spawn({ x: 0, y: 0, z: -480, h: 0, speed: 0 }, 'deputy', { forced: true, ahead: 10 }), true)
  for (let i = 0; i < 40; i++) dvip.frame(0.1, { x: 0, y: 0, z: -480, h: 0, speed: 0 }, 0)
  assert.equal(dvip.cars[0].speed, 0, 'dead end zeroes convoy speed')
})

test('units3d: loadUnits resets pending on failure and retries up to limit', async () => {
  const prevFetch = globalThis.fetch
  const prevDoc = globalThis.document
  let calls = 0
  globalThis.document = {}
  globalThis.fetch = async () => {
    calls++
    throw new Error('transient network error')
  }
  try {
    const units = await import('../public/units3d.js?retry-test=' + Date.now())
    assert.equal(await units.loadUnits(), false)
    assert.equal(await units.loadUnits(), false)
    assert.equal(await units.loadUnits(), false)
    const callsAfterLimit = calls
    assert.equal(await units.loadUnits(), false)
    assert.equal(callsAfterLimit, 6, '3 attempts × 2 files (json+bin)')
    assert.equal(calls, 6, 'caps retries at 3')
  } finally {
    globalThis.fetch = prevFetch
    globalThis.document = prevDoc
  }
})

test('tactical: status identity on mid-active swap, EMP hunters.blind/y/duration, flipper high-heat clamp & escaped', () => {
  let equipped = 'jammer'
  const rt = createTacticalRuntime(() => equipped)
  const chase = { heat: 4, meter: 0.5, seen: false, jammed: 0, blind: 0, units: [{ role: 0, car: { x: 5, y: 0, z: 0, vx: 20, vz: 0, speed: 20 } }] }
  const hunters = { jammed: 0, blind: 0, units: [{ role: 0, car: { x: 5, y: 8, z: 0, vx: 20, vz: 0, speed: 20 } }] }
  const car = { x: 0, y: 0, z: 0 }
  assert.equal(rt.activate({ chase, hunters, car }).ok, true)

  // Swap to a shorter gadget while jammer is active
  equipped = 'emp'
  const st = rt.status()
  assert.equal(st.id, 'jammer')
  assert.equal(st.name, gadgetById('jammer').name)
  assert.equal(st.duration, gadgetById('jammer').duration)
  assert.ok(st.pct <= 1 && st.pct > 0.99)

  // Swap to 'none' while active still displays active gadget
  equipped = 'none'
  assert.equal(rt.status().id, 'jammer')

  // EMP sets hunters.blind, u.emp = g.duration, and skips unit on different y
  rt.reset()
  equipped = 'emp'
  const er = rt.activate({ chase, hunters, car })
  assert.equal(er.affected, 1, 'unit 8 m above skipped')
  assert.equal(hunters.blind, gadgetById('emp').duration)
  assert.equal(chase.units[0].emp, gadgetById('emp').duration)
  assert.equal(hunters.units[0].car.speed, 20)

  // Flipper clamps drop at heat >= 7 to at most 0.5 and reports escaped accurately
  rt.reset()
  equipped = 'flipper'
  chase.heat = 7.8
  const highFlip = rt.activate({ chase, car })
  assert.equal(highFlip.starsDropped, 0.5)
  assert.equal(highFlip.escaped, false)
  assert.equal(chase.heat, 7.3)

  rt.reset()
  chase.heat = 1.0
  chase.seen = false
  const escapeFlip = rt.activate({ chase, car })
  assert.equal(escapeFlip.escaped, true)
  assert.equal(chase.heat, 0)
})

test('saFeatures: sanitiseControls rejects null/empty/boolean coercion and createTolls respects confirmation', () => {
  const s = sanitiseControls({ assist: null, steerSens: true, deadzone: false, camFov: '', speedLimiter: null })
  assert.equal(s.assist, 1)
  assert.equal(s.steerSens, 1)
  assert.equal(s.deadzone, 0.1)
  assert.equal(s.camFov, 0)
  assert.equal(s.speedLimiter, 0)
  assert.equal(sanitiseControls({ assist: 0, speedLimiter: 0 }).assist, 0)

  const tolls = createTolls((lat, lon) => [lon * 1000, -lat * 1000])
  const g0 = tolls.gates[0]
  const denied = tolls.frame(10, { x: g0.x, z: g0.z, speed: 20 }, { paidOk: false })
  assert.equal(denied[0].name, 'toll-paid')
  assert.equal(denied[0].paid, false)
  assert.equal(tolls.paid, 0)

  const deferred = tolls.frame(120, { x: g0.x, z: g0.z, speed: 20 }, { deferred: true })
  assert.equal(tolls.paid, 0)
  deferred[0].commit()
  deferred[0].commit()
  assert.equal(tolls.paid, g0.fee, 'commit increments paid exactly once')

  const auto = tolls.frame(240, { x: g0.x, z: g0.z, speed: 20 })
  assert.equal(auto[0].paid, true)
  assert.equal(tolls.paid, g0.fee * 2, 'default call remains backwards-compatible')
})
