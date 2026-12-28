// The ways of the taxi trade on the real streets: the kerb a line starts and ends at, the way a taxi leaves it, and
// where people walk beside it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { City, TILE, flags as F } from '../public/roam.js'
import { planLeg } from '../public/navigation.js'
import { cleanRanks, lineEnds, routesOf } from '../public/taxi.js'
import { ruler, kerbAt, landing, land, onward, pavement, stroll } from '../public/taxiway.js'
import { manifest, tile, load } from './tiles.mjs'

const { hypot, floor, cos, sin, abs, PI } = Math
const read = async (tx, ty) => tile(tx, ty)
const pois = manifest.pois.concat(JSON.parse(readFileSync(new URL('../public/map/places.json', import.meta.url))).add.filter((p) => p[1] === 'rank'))
const ranks = cleanRanks(pois, manifest.places), ends = lineEnds(ranks, pois, manifest.places), rank = (at) => ranks.find((r) => r.at === at)
const streetsAt = (x, z, radius = 2) => { const city = new City(); city.scenery = false; load(city, floor(x / TILE), floor(-z / TILE), radius); return city }
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const wild = (e) => e.kind < 2 || e.kind > 6 || e.flags & (F.bridge | F.tunnel | F.link | F.roundabout)

test('a taxi stands at the kerb of an ordinary street, on the left, clear of the corners', () => {
  for (const at of ['Bree Street', 'Noord', 'Bosman', 'Soweto', 'Alexandra', 'Rosebank', 'Faraday', 'Lenasia']) {
    const r = rank(at), city = streetsAt(r.x, r.z, 1), k = kerbAt(city, r.x, r.z, 260, 10)
    assert.ok(k, at); assert.ok(!wild(k.e), at + ' stands on ' + k.e.name); assert.ok(k.s >= 13.9 && k.e.len - k.s >= 13.9, at + ' stands on a corner'); assert.ok(hypot(k.x - r.x, k.z - r.z) < 275)
    // The pavement is on the left of whoever faces that way.
    const p = pavement(k, 0, 1), H = k.h + (k.side > 0 ? 0 : PI); assert.ok((p.x - k.x) * -cos(H) + (p.z - k.z) * -sin(H) > k.half, at + ': the wrong side')
    const on = pavement(k, 5, 1); assert.ok((on.x - p.x) * sin(H) + (on.z - p.z) * -cos(H) > 4.99, 'and along is ahead')
    const near = kerbAt(city, r.x, r.z); if (near.e === k.e) assert.ok((k.s - near.s) * k.side >= -0.01, 'further on, not further back')
  }
  assert.equal(kerbAt(new City(), 0, 0), null)
})

test('a line ends at such a kerb, not on whatever corner lies nearest', async () => {
  let kerbs = 0, all = 0
  for (const at of ['Bree Street', 'Noord', 'Bosman', 'Alexandra', 'Soweto']) for (const l of routesOf(rank(at), ends).slice(0, 2)) {
    const to = await landing(read, l.x, l.z, l.to ? 10 : 0), from = rank(at), city = streetsAt(from.x, from.z, 1), k = kerbAt(city, from.x, from.z, 260, 10)
    if (!to) continue
    all++
    assert.ok(hypot(to.kerb.x - l.x, to.kerb.z - l.z) < 275, l.id); assert.deepEqual([to.lead[0], to.lead[1]], [to.x, to.z]); assert.deepEqual(to.lead.slice(-2), [to.kerb.x, to.kerb.z])
    const way = await planLeg(k, [l.name, to.x, to.z], read)
    if (!way) continue // too far for one stretch: planWay goes there in several
    const route = land(way, to)
    assert.ok(route.points.every(Number.isFinite)); assert.ok(abs(route.metres - ruler(route).total) < 0.5)
    for (const s of route.streets) assert.ok(s.at >= 0 && s.at < route.points.length && Number.isInteger(s.at / 2))
    if (hypot(route.stop[1] - to.kerb.x, route.stop[2] - to.kerb.z) < 1) kerbs++
  }
  assert.ok(all >= 8, all + ' ends'); assert.ok(kerbs >= all - 2, kerbs + ' of ' + all + ' at the kerb')
  assert.equal(await landing(async () => null, 0, 0), null, 'no streets, no kerb')
})

test('a way that passes the kerb stops there, and one that ends elsewhere stays as it was', () => {
  const to = { x: 200, z: 0, lead: [200, 0, 260, 0], kerb: { x: 260, z: 0, h: PI / 2, side: 1, half: 4 }, street: { name: 'Second', kind: 4, round: false, link: false, ways: 3, out: 1 } }
  const comes = land({ stop: ['There', 200, 0], points: [0, 0, 200, 0], metres: 200, streets: [{ at: 0, name: 'First', kind: 4 }] }, to)
  assert.deepEqual(comes.points, [0, 0, 200, 0, 260, 0]); assert.equal(comes.metres, 260); assert.deepEqual(comes.stop, ['There', 260, 0]); assert.deepEqual(comes.streets.map((s) => [s.name, s.at]), [['First', 0], ['Second', 2]])
  const past = land({ stop: ['There', 200, 0], points: [400, 0, 300, 0, 200, 0], metres: 200, streets: [{ at: 0, name: 'Second', kind: 4 }] }, to)
  assert.deepEqual(past.points, [400, 0, 300, 0, 260, 0]); assert.equal(past.metres, 140)
  const other = { stop: ['There', 0, 300], points: [0, 0, 0, 300], metres: 300, streets: [{ at: 0, name: 'Third', kind: 4 }] }
  assert.equal(land(other, to), other)
})

test('out of the rank the way goes on ahead, not back through the taxi', async () => {
  let turned = 0
  for (const at of ['Noord', 'Bree Street', 'Rosebank', 'Alexandra', 'Bosman']) {
    const r = rank(at), city = streetsAt(r.x, r.z), k = kerbAt(city, r.x, r.z, 260, 10), H = k.h + (k.side > 0 ? 0 : PI), car = { x: k.x - cos(H) * (k.half - 1.4), z: k.z - sin(H) * (k.half - 1.4), h: H }
    for (const l of routesOf(r, ends).slice(0, 2)) {
      const way = await planLeg(car, [l.name, l.x, l.z], read)
      if (!way) continue
      const out = onward(city, car, way), a = ruler(way).at(14), b = ruler(out).at(14), ahead = (p) => (p.x - car.x) * sin(H) - (p.z - car.z) * cos(H)
      assert.ok(out.points.every(Number.isFinite)); assert.deepEqual(out.points.slice(-2), way.points.slice(-2), 'to the same place'); assert.ok(out.metres <= way.metres + 701)
      for (const s of out.streets) assert.ok(s.at >= 0 && s.at < out.points.length)
      if (ahead(a) < -4) { if (out !== way) { turned++; assert.ok(ahead(b) > -4, l.id + ' still starts behind the taxi') } } else assert.equal(out, way, 'a way that starts ahead is left alone')
    }
  }
  assert.ok(turned > 0, 'none of them started behind the taxi')
})

test('a walk along the street goes on over the corners without a hairpin', () => {
  const r = rank('Noord'), city = streetsAt(r.x, r.z), k = kerbAt(city, r.x, r.z, 260, 10), at = city.nearestRoad(k.x, k.z, 30, (e) => e === k.e)
  for (const dir of [1, -1]) {
    const p = stroll(city, at, dir, 220), total = ruler({ points: p }).total
    assert.ok(total <= 220.5 && total > 60, total + ' m')
    for (let i = 4; i < p.length; i += 2) { const a = Math.atan2(p[i - 2] - p[i - 4], p[i - 3] - p[i - 1]), b = Math.atan2(p[i] - p[i - 2], p[i - 1] - p[i + 1]); if (hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) > 1) assert.ok(abs(wrap(b - a)) < 2, 'a hairpin') }
  }
})

test('the ruler: metres, places in the list of points, and the nearest point within a stretch', () => {
  const r = ruler({ points: [0, 0, 100, 0, 100, 50, 0, 50] })
  assert.equal(r.total, 250); assert.equal(r.index(0), 0); assert.equal(r.index(99), 0); assert.equal(r.index(100), 2); assert.equal(r.index(180), 4); assert.equal(r.metres(2), 100); assert.equal(r.metres(6), 250)
  assert.equal(r.along(20, 40).at, 230, 'the way back is nearer'); assert.equal(r.along(20, 40, 0, 100).at, 20, 'unless only the way out is looked at')
  assert.equal(r.along(20, 40, 0, 100).off, 40); assert.ok(Number.isFinite(ruler({ points: [5, 5] }).at(3).x))
})
