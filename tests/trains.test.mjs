// Trains (public/trains.js) and their routes (public/map/rail.json, tools/osm_rail.py).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SETS, trainLength, decodeRail, timetable, runAt, makeService, schedule, createTrains } from '../public/trains.js'

const file = JSON.parse(readFileSync(new URL('../public/map/rail.json', import.meta.url)))
// A straight 10 km line running north from the origin (z falls going north), stops at 2, 5 and 8 km.
const line = (pair = -1, flags = []) => ({ kind: 0, pts: [0, 0, 0, -100000], flags, stops: [2000, 5000, 8000], pair })
const doc = (routes) => ({ routes })

test('timetable() and runAt(): out of each stop, line speed, into the next, waiting', () => {
  const [r] = decodeRail(doc([line()])), set = SETS[0], tt = timetable(r, set), L = trainLength(set)
  assert.equal(r.len, 10000)
  assert.equal(tt.from, L)
  assert.deepEqual(tt.legs.map((g) => Math.round(g.s0)), [L, 2000 + L / 2, 5000 + L / 2, 8000 + L / 2].map(Math.round))
  let last = -1
  for (let t = 0; t <= tt.run + 10; t += 0.5) {
    const { s, speed } = runAt(tt, t)
    assert.ok(s >= last - 1e-6, 'never backs up')
    assert.ok(speed >= 0 && speed <= set.vmax + 1e-9)
    last = s
  }
  assert.ok(Math.abs(runAt(tt, tt.run + 5).s - 10000) < 1e-6)
  // At a stop for the dwell time.
  const g = tt.legs[1], a = runAt(tt, g.t0 + g.T + 1), b = runAt(tt, g.t0 + g.T + set.dwell - 1)
  assert.equal(a.speed, 0); assert.equal(b.speed, 0); assert.ok(Math.abs(a.s - (5000 + L / 2)) < 1e-6)
  // Reversed: counted from the other end.
  const back = timetable(r, set, true)
  assert.ok(Math.abs(runAt(back, 0).s - (10000 - L)) < 1e-6)
  assert.ok(Math.abs(runAt(back, back.run + 1).s) < 1e-6)
})

test('schedule(): out, lay over, back on the pair or the same route reversed', () => {
  const routes = decodeRail(doc([line(1), { ...line(0), pts: [10, -100000, 10, 0] }]))
  const sv = makeService(routes, routes[0], SETS[0])
  assert.equal(sv.back, routes[1])
  assert.equal(schedule(sv, 10).leg, 0)
  assert.equal(schedule(sv, sv.out.run + 100).leg, 0)
  assert.equal(schedule(sv, sv.out.run + 300).leg, 1)
  assert.equal(schedule(sv, sv.cycle + 10).leg, 0)
  const lone = decodeRail(doc([line()])), sv2 = makeService(lone, lone[0], SETS[0])
  assert.equal(sv2.back, lone[0])
  assert.ok(sv2.home.reverse)
})

test('near(): true from r m before a point on the line until the last car clears it, then false', () => {
  const t = createTrains({ data: doc([line()]) })
  const tr = t.trains[0], set = SETS[0], L = trainLength(set), x = 0, z = -6500 // 6.5 km along
  let wasNear = false, cleared = false, approachD = null
  // Step through the first outbound run.
  tr.offset = 0
  for (let k = 0; k < 4000; k++) {
    t.update(0.5, {})
    if (tr.back) break
    const n = t.near(x, z, 300), headPast = tr.s - 6500
    if (headPast < -300) assert.equal(n, null)
    if (headPast > -290 && headPast < 0) { assert.ok(n, 'near while coming'); approachD ??= n.d; wasNear = true }
    if (headPast > 0 && headPast < L) assert.ok(n && n.d === 0, 'near while passing')
    if (headPast > L + 10) { assert.equal(n, null, 'clear once past'); cleared = true }
  }
  assert.ok(wasNear && cleared && approachD > 250)
  // Off the line: the nearest train within r.
  assert.equal(t.near(5000, -100, 50), null)
  t.dispose()
})

test('collide(): a car on the track is shoved by the train', () => {
  const t = createTrains({ data: doc([line()]) })
  const tr = t.trains[0]
  tr.offset = 0
  // Run until the train is between stops at speed.
  let k = 0
  do { t.update(0.5, { car: { x: 0, z: 0 } }) } while (!(tr.speed > 15 && !tr.back) && ++k < 4000)
  // Head along -z (north). Put a stopped car 1 m into its nose, on the track.
  const car = { x: 0.3, z: -tr.s - 0.0, y: NaN, vx: 0, vz: 0 }
  t.update(0, { car })
  const hits = t.collide(car, 0.9)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].kind, 'train')
  assert.ok(hits[0].speed > 15)
  assert.ok(car.vz < -15, 'thrown ahead of the train')
  // A car beside the line is left alone.
  const by = { x: 6, z: -tr.s + 30, y: NaN, vx: 0, vz: 0 }
  assert.equal(t.collide(by, 0.9).length, 0)
  t.dispose()
})

test('createTrains(): draws cars near the car only, hides them in tunnels, follows map rails', async () => {
  // A tunnel from 4 to 6 km: flags per point, for the stretch ending at it.
  const pts = [], flags = []
  for (let s = 0; s <= 10000; s += 500) { pts.push(0, -s * 10); flags.push(s > 4000 && s <= 6000 ? 1 : 0) }
  const t = createTrains({ data: doc([{ kind: 1, pts, flags, stops: [2000, 8000], pair: -1 }]), ground: () => 100 })
  assert.equal(await t.ready, true)
  const tr = t.trains[0]
  const put = (s) => { for (let i = 0; i < 20000; i++) { t.update(0.5, { car: { x: 0, z: -s } }); if (!tr.back && Math.abs(tr.s - s) < 60) return true } return false }
  assert.ok(put(3000))
  const c = t.count()
  assert.equal(c.drawn, 1)
  assert.equal(c.cars, SETS[1].cars)
  // Far away: nothing drawn.
  t.update(0, { car: { x: 20000, z: 0 } })
  assert.equal(t.count().cars, 0)
  // In the tunnel: nothing drawn.
  assert.ok(put(5000 + trainLength(SETS[1]) / 2))
  assert.equal(t.count().cars, 0)
  // A map rail lifted onto a bridge: the cars stand on it.
  const top = new Float32Array([108, 108])
  t.add({ id: '0_0', lines: [{ kind: 0, flags: 0, pts: [-0.5, -2000, -0.5, -3500], lift: new Float32Array([8, 8]), top }] })
  assert.ok(put(2900))
  const m = new (await import('../public/three.module.min.js')).Matrix4(), mesh = t.group.children.find((x) => x.name === 'train 1 cab')
  mesh.getMatrixAt(0, m)
  assert.ok(Math.abs(m.elements[13] - 108.09) < 0.05, 'on the bridge: ' + m.elements[13])
  t.remove({ id: '0_0' })
  t.update(0, { car: { x: 0, z: -2900 } })
  mesh.getMatrixAt(0, m)
  assert.ok(Math.abs(m.elements[13] - 100.09) < 0.05)
  t.dispose()
  assert.equal(t.group.children.length, 0)
})

test('rail.json: routes in the map, stops along them, kinds, pairs, credited, no names', () => {
  assert.match(file.sources.data, /OpenStreetMap contributors, ODbL/)
  const routes = decodeRail(file)
  assert.ok(routes.length >= 20)
  assert.ok(routes.some((r) => r.kind === 1), 'a rapid line')
  for (const r of routes) {
    assert.equal(r.flags.length, r.pts.length / 2)
    assert.ok(r.len >= 2000)
    for (const s of r.stops) assert.ok(s >= 0 && s <= r.len + 1)
    if (r.pair >= 0) assert.equal(routes[r.pair].pair, r.id)
  }
  for (const r of file.routes) assert.deepEqual(Object.keys(r).sort(), ['flags', 'kind', 'pair', 'pts', 'stops'])
  // A whole day's timetable runs without trouble.
  const t = createTrains({ data: file })
  for (let i = 0; i < 24 * 60; i++) t.update(60, {})
  for (const tr of t.trains) assert.ok(Number.isFinite(tr.x) && Number.isFinite(tr.z) && tr.s >= -1e-6 && tr.s <= tr.route.len + 1e-6)
  console.log(`rail.json: ${routes.length} routes, ${t.trains.length} trains`)
  t.dispose()
})
