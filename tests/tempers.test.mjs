// Mistakes (mistakes.js), road rage (roadrage.js) and the ministers who race at night (ministers.js, bluelights.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../public/geo.js'
import { City, Traffic, Pursuit, makeCar, street, rng, TILE } from '../public/roam.js'
import { spec, stock, valid } from '../public/model.js'
import { createMistakes, DRIVER, DISPATCH } from '../public/mistakes.js'
import { createRoadRage, SNAP, LOSE } from '../public/roadrage.js'
import { ministers, dark, FIELD } from '../public/ministers.js'
import { createBlueLights, TIERS, TIER_ORDER, RACE } from '../public/bluelights.js'
import { manifest, load } from './tiles.mjs'

const proj = projection(manifest.projection)
const cityAt = (lat, lon, r = 1) => {
  const [x, z] = proj.world(lat, lon), city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), r)
  return { city, x, z }
}
const s = street(spec(stock)), env = { grip: 1, dt: 1 / 60 }
// Traffic slots with nothing else to them.
const slots = (n = 1) => {
  const a = (v = 0) => Array(n).fill(v)
  return { n, x: a(), y: a(), z: a(), h: a(), v: a(15), vx: a(), vz: a(), state: a(), wrecked: a(), born: a(1), kind: a(), drv: a(null).map(() => ({ type: 'ordinary' })), slip: a(), slipKind: a() }
}

test('police units make mistakes in a chase, and the chase still works', () => {
  const { city, x, z } = cityAt(-26.2044, 28.0456, 2)
  const run = (slips) => {
    const chase = new Pursuit(city), r = city.nearestRoad(x, z, 200, (e) => e.len > 60 && e.kind < 8), car = makeCar(r.x, r.z, r.h)
    chase.slips = slips
    chase.raise(3)
    const kinds = new Set()
    let near = Infinity
    for (let i = 0; i < 60 * 90; i++) {
      // The player turns up a few streets away every ten seconds, so the units keep driving.
      if (i % 600 === 599) { const a = i, q = city.nearestRoad(x + Math.sin(a) * 300, z - Math.cos(a) * 300, 200, (e) => e.len > 60 && e.kind < 8); if (q) Object.assign(car, { x: q.x, z: q.z, h: q.h }) }
      chase.heat = 3; chase.unseen = 0; chase.busted = false; car.damage = 0
      chase.update(1 / 60, car, s, env)
      for (const n of slips?.news ?? []) kinds.add(n.kind)
      for (const u of chase.units) { near = Math.min(near, Math.hypot(u.car.x - car.x, u.car.z - car.z)); assert.ok(Number.isFinite(u.car.x + u.car.z + u.car.h)) }
    }
    return { kinds, near }
  }
  const got = run(createMistakes({ random: rng(5) }))
  assert.ok(got.kinds.size >= 2, [...got.kinds].join())
  assert.ok(got.near < 15, 'they still arrive: ' + got.near)
  assert.equal(run(null).kinds.size, 0)
})

test('control loses the plot at most once per time the car is lost, and never at seven stars', () => {
  const m = createMistakes({ random: () => 0 })
  assert.equal(m.dispatch(1, { heat: 3, seen: true }), null)
  assert.equal(m.dispatch(1, { heat: 3, unseen: DISPATCH.after - 1 }), null, 'not at once')
  assert.ok(m.dispatch(1, { heat: 3, unseen: 5 })?.seconds > 0)
  assert.equal(m.dispatch(1, { heat: 3, unseen: 6 }), null)
  assert.equal(createMistakes({ random: () => 0 }).dispatch(1, { heat: 7, unseen: 9 }), null)
})

test('ordinary drivers slip near the player, get over it, and a new car starts clean', () => {
  const { city, x, z } = cityAt(-26.2044, 28.0456, 1)
  const t = new Traffic(city, 500, 3), slips = createMistakes({ random: rng(9) }), car = { x, z, y: undefined, vx: 0, vz: 0, h: 0 }
  t.target = 500
  const kinds = new Set()
  for (let i = 0; i < 60 * 240; i++) {
    t.update(1 / 60, car, env)
    const n = slips.traffic(t, 1 / 60, car)
    if (n) { kinds.add(n.kind); assert.equal(t.slipKind[n.i], DRIVER[n.kind]); assert.ok(t.slip[n.i] > 0) }
    t.honks.length = 0
  }
  assert.ok(kinds.size >= 4, [...kinds].join())
  for (let i = 0; i < t.n; i++) assert.ok(Number.isFinite(t.x[i] + t.v[i] + t.off[i]))
  t.slip[0] = 5
  assert.ok(t.spawn(0, x, z))
  assert.equal(t.slip[0], 0)
})

test('a driver hoots, shouts, then comes after the player, one at a time; left alone they cool off', () => {
  const rage = createRoadRage({ random: () => 0.5 }), t = slots(2), car = { x: 0, y: 0, z: 0, h: 0, speed: 12 }
  t.x[0] = 20; t.x[1] = 24
  rage.provoke(t, 0, 'hit')
  const seen = []
  for (let k = 0; k < 5; k++) { rage.provoke(t, 0, 'hit'); rage.provoke(t, 1, 'hit'); seen.push(...rage.frame(0.1, car, t, { chase: true })) }
  assert.deepEqual([...new Set(seen.filter((n) => n.i === 0).map((n) => n.type))].sort(), ['chase', 'hoot', 'shout'])
  assert.equal(seen.filter((n) => n.type === 'chase').length, 1)
  assert.ok(rage.hunting)
  const cool = createRoadRage({ random: () => 0.5 })
  cool.provoke(t, 0, 'hit')
  for (let k = 0; k < 600; k++) cool.frame(0.1, car, t, { chase: true })
  assert.equal(cool.anger(t, 0), 0)
})

test('nobody gives chase when the host says no; lorries never do; a recycled slot is somebody new', () => {
  const car = { x: 0, y: 0, z: 0, h: 0, speed: 12 }
  for (const [kind, chase] of [[0, false], [4, true]]) {
    const rage = createRoadRage({ random: () => 0.5 }), t = slots()
    t.x[0] = 20; t.kind[0] = kind
    for (let k = 0; k < 20; k++) { rage.provoke(t, 0, 'hit'); assert.ok(!rage.frame(0.1, car, t, { chase }).some((n) => n.type === 'chase')) }
    assert.ok(rage.anger(t, 0) > 0.9 && rage.anger(t, 0) <= SNAP)
    t.born[0] = 2
    assert.equal(rage.anger(t, 0), 0)
  }
})

test('standing in the road angers whoever is behind, but not at a red robot', () => {
  for (const red of [false, true]) {
    const rage = createRoadRage({ random: () => 0.5 }), t = slots()
    t.z[0] = 7; t.v[0] = 0 // heading 0 is towards -z, so +z is behind
    for (let k = 0; k < 90; k++) rage.frame(0.1, { x: 0, y: 0, z: 0, h: 0, speed: 0 }, t, { red: () => red })
    assert.equal(rage.anger(t, 0) > 0, !red)
  }
})

test('a chase ends: lost, cooled off, said to the face, blue lights or a wreck', () => {
  const start = () => {
    const rage = createRoadRage({ random: () => 0.5 }), t = slots()
    t.x[0] = 20
    for (let k = 0; k < 9 && !rage.hunting; k++) { rage.provoke(t, 0, 'hit'); rage.frame(0.1, { x: 0, z: 0, h: 0, speed: 9 }, t, { chase: true }) }
    assert.ok(rage.hunting)
    return rage
  }
  const until = (unitX, speed, opts) => { const rage = start(); for (let k = 0; k < 900; k++) { const how = rage.hunt(0.1, { car: { x: unitX, z: 0 } }, { x: 0, z: 0, speed }, opts); if (how) { assert.ok(!rage.hunting); return how } } }
  assert.equal(until(LOSE + 10, 30), 'lost')
  assert.equal(until(30, 30), 'cooled')
  assert.equal(until(4, 0), 'vented')
  assert.equal(until(30, 30, { police: true }), 'police')
  assert.equal(until(30, 30, { wrecked: true }), 'wrecked')
})

test('on real streets the angry driver reaches a player who stops, and loses one who drives off', () => {
  const { city, x, z } = cityAt(-26.2044, 28.0456, 2)
  const r = city.nearestRoad(x, z, 200, (e) => e.len > 80 && e.kind < 8)
  for (const parked of [true, false]) {
    const rage = createRoadRage({ random: () => 0.5 }), t = slots(), car = makeCar(r.x, r.z, r.h), ragers = new Pursuit(city, 31, { civil: true })
    car.y = r.y
    t.x[0] = r.x + 11; t.z[0] = r.z
    for (let k = 0; k < 9 && !rage.hunting; k++) { rage.provoke(t, 0, 'hit'); rage.frame(0.1, { x: r.x, z: r.z, h: 0, speed: 9 }, t, { chase: true }) }
    const c = makeCar(r.x - Math.sin(r.h) * 14, r.z + Math.cos(r.h) * 14, r.h)
    c.y = r.y
    const u = { car: c, vehicle: 1, role: 0, kind: 'civil', civil: true, path: null, think: 0, input: { gas: 0, brake: 0, dir: 0 }, stuck: 0, flank: false, side: 1 }
    ragers.units.push(u)
    assert.ok(rage.hunting)
    let how = null, at = 0
    for (; at < 90 && !how; at += 1 / 60) {
      if (!parked) { car.x += Math.sin(r.h) * 0.8; car.z -= Math.cos(r.h) * 0.8; car.speed = 48 }
      ragers.heat = 1; ragers.unseen = 0
      ragers.update(1 / 60, car, s, env)
      assert.equal(ragers.units.length + ragers.wrecks.length, 1, 'nobody else joins in')
      how = rage.hunt(1 / 60, u, car, { wrecked: !ragers.units.includes(u) })
    }
    assert.equal(how, parked ? 'vented' : 'lost', at.toFixed(1) + ' s')
  }
})

test('ministers race after dark, in valid official cars', () => {
  assert.deepEqual([19, 20, 23.5, 0, 4.9, 5, 12].map(dark), [false, true, true, true, true, false, false])
  const f = ministers(3, 4, { level: 0.7 })
  assert.equal(new Set(f.map((m) => m.name)).size, 3)
  for (const m of f) { assert.ok(m.build.official && valid(m.build)); assert.equal(m.build.vehicle, m.body); assert.ok(FIELD.some((x) => x.name === m.name)) }
})

test('racing ministers come past at night only: no siren, faster than a convoy, changing places, making mistakes', () => {
  assert.ok(!TIER_ORDER.includes('night'))
  const { city, x, z } = cityAt(-26.17, 28.045, 2)
  const r = city.nearestRoad(x, z, 800, (e) => e.kind <= 1 && e.len > 440 && !e.dead)
  const p = r.e.pts, k = p.length / 2 - 2
  const car = { x: p[2 * k], z: p[2 * k + 1], h: Math.atan2(p[2 * k + 2] - p[2 * k], -(p[2 * k + 3] - p[2 * k + 1])), speed: 0 }
  for (const night of [false, true]) {
    const vip = createBlueLights(city, { random: () => 0.1 })
    for (let t = 0; t < 400 && !vip.on; t += 0.25) vip.frame(0.25, car, 0, { night })
    assert.equal(vip.racing, night, 'the clock decides')
  }
  const vip = createBlueLights(city, { random: rng(2) })
  assert.ok(vip.spawn(car, 'night'))
  car.x += Math.cos(car.h) * 30; car.z += Math.sin(car.h) * 30
  let fastest = 0, slips = 0, gone = false
  const orders = new Set()
  for (let t = 0; t < 300 && !gone; t += 0.05) {
    // Followed from the kerb, so the whole race is seen.
    if (vip.cars.length) { const c = vip.cars[0]; car.x = c.x + Math.cos(c.h) * 30; car.z = c.z + Math.sin(c.h) * 30 }
    for (const n of vip.frame(0.05, car, 0, { night: true })) { if (n.name === 'vip-slip') slips++; if (n.name === 'vip-gone') gone = true }
    if (!vip.on) break
    assert.equal(vip.siren, null)
    assert.equal(vip.cars.length, TIERS.night.roles.length)
    for (const c of vip.cars) { assert.ok(Number.isFinite(c.x + c.z + c.h)); fastest = Math.max(fastest, c.speed) }
    const c0 = vip.cars[0]
    orders.add(vip.cars.map((c, i) => [i, (c.x - c0.x) * Math.sin(c0.h) - (c.z - c0.z) * Math.cos(c0.h)]).sort((a, b) => b[1] - a[1]).map((a) => a[0]).join())
    if (vip.cars.every((c) => c.speed === 0)) break
  }
  assert.ok(fastest > RACE.main, String(fastest))
  assert.ok(orders.size > 1, 'they overtake')
  assert.ok(slips > 0, 'and err')
  // One rammed out of it is left behind; stopping beside it gets the dashcam.
  const two = createBlueLights(city, { random: () => 0.99 })
  Object.assign(car, { x: p[2 * k], z: p[2 * k + 1] })
  assert.ok(two.spawn(car, 'night'))
  car.x += 60
  for (let t = 0; t < 3; t += 0.05) two.frame(0.05, car, 0)
  const m = two.cars[1]
  for (let n = 0; n < 9 && !(two.hurt[1] >= 1); n++) { two.contact(m.x, m.z, -m.speed * Math.sin(m.h), m.speed * Math.cos(m.h)); for (let t = 0; t < 2; t += 0.25) two.frame(0.25, { ...car, x: two.cars[1].x + 40, z: two.cars[1].z }, 0); Object.assign(m, two.cars[1]) }
  assert.equal(two.hurt[1], 1)
  const names = []
  for (let t = 0; t < 6; t += 0.1) { const c = two.cars[1]; if (!c) break; names.push(...two.frame(0.1, { x: c.x + 4, z: c.z, y: c.y, h: 0, speed: 0 }, 0).map((n) => n.name)) }
  assert.ok(names.includes('vip-dossier'), names.join())
  assert.ok(two.cars[0].speed > 0 || two.cars[2].speed > 0, 'the others drive on')
})
