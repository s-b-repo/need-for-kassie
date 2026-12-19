// transit.js and tools/osm_transit.py: bus lanes on the real streets, the lane arithmetic the paint and the
// traffic share, give-way approaches, and the places search gains.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { City, Traffic, laneCount, laneOffset, busLane, BUSWAY, BUS_KINDS, ROGUE, flags as F } from '../public/roam.js'
import { createTransit, decode, matchBus } from '../public/transit.js'
import { load, manifest } from './tiles.mjs'

const dir = new URL('../public/map/', import.meta.url)
const transit = JSON.parse(readFileSync(new URL('transit.json', dir)))
const places = JSON.parse(readFileSync(new URL('places.json', dir)))
const tiles = new Set(Object.keys(JSON.parse(readFileSync(new URL('tiles.idx.json', dir)))))

test('the files belong to this map pack and hold what the tool says', () => {
  assert.equal(transit.stamp, manifest.stamp)
  assert.equal(places.stamp, manifest.stamp)
  for (const key of Object.keys(transit.tiles)) assert.ok(tiles.has(key), key)
  let runs = 0
  for (const t of Object.values(transit.tiles)) for (const r of t.b) {
    runs++
    assert.ok([1, -1, 0].includes(r[0]) && r[1] > 0 && r.length >= 7 && r.length % 2 === 1)
    for (let i = 3; i < r.length; i++) assert.ok(r[i] >= -50 && r[i] <= 5050, 'a bus lane point strays past its tile')
  }
  assert.equal(runs, transit.stats['bus runs'])
  assert.ok(runs > 100 && transit.stats['give way'] > 300 && transit.stats.crossings[0] > 1000)
})

test('decode puts rows in game metres: x east, z south, from the tile corner', () => {
  const d = decode({ b: [[1, 1, 2, 0, 0, 100, 50]], g: [[10, 20, 0]], c: [[0, 5000, 5000]], p: [[0, 1, 0, 0, 10, 0, 10, 10]] }, 2, -3)
  assert.deepEqual(d.bus[0].pts, [1000, 1500, 1010, 1495])
  assert.deepEqual([d.give[0].x, d.give[0].z], [1001, 1498])
  assert.deepEqual([d.cross[0].x, d.cross[0].z], [1500, 1000])
  assert.equal(d.plat[0].closed, true)
})

test('lanes: offsets are to the left of travel, the kerb lane outermost; bus lanes by direction and span', () => {
  const two = { flags: 0, lanes: 4, width: 13 }, one = { flags: F.oneway, lanes: 3, width: 10 }
  assert.equal(laneCount(two), 2)
  assert.ok(laneOffset(two, 1) > laneOffset(two, 0) && laneOffset(two, 0) > 0)
  assert.equal(laneCount(one), 3)
  assert.ok(laneOffset(one, 2) > 0 && laneOffset(one, 0) < 0)
  const e = { ...two, len: 200, bus: [{ mask: 2, s0: 50, s1: 150 }, null] }
  assert.equal(busLane(e, 1, 1, 100), true)
  assert.equal(busLane(e, 1, 0, 100), false)
  assert.equal(busLane(e, -1, 1, 100), false)
  assert.equal(busLane(e, 1, 1, 20), false)
  assert.equal(busLane({ ...two, busOnly: true }, -1, 0, 0), true)
})

test('the real map: Soweto bus lanes land on the streets they were mapped on, in the kerb lane', () => {
  const city = new City()
  city.scenery = false
  load(city, -5, -52, 1)
  const tile = city.tiles.get('-5_-52')
  const d = decode(transit.tiles['-5_-52'], -5, -52)
  assert.ok(d.bus.length >= 10)
  const marked = matchBus(city, tile, d.bus)
  assert.ok(marked >= 6, String(marked))
  const streets = tile.edges.filter((e) => e.bus)
  assert.ok(streets.length >= 4)
  for (const e of streets) {
    assert.notEqual(e.kind, BUSWAY)
    for (const r of e.bus) if (r) {
      assert.ok(r.mask > 0 && r.mask < 1 << laneCount(e) && r.s0 >= 0 && r.s1 <= e.len + 1e-9 && r.s1 > r.s0)
      // These are Rea Vaya-style median lanes on one-way carriageways, mapped bus:lanes=no|no|designated:
      // OSM counts from the left (the kerb), so the designated lane is the right-hand one, beside the
      // median, which is roam.js's lane 0 (offset to the right of travel).
      if (e.flags & F.oneway && laneCount(e) === 3) {
        assert.equal(r.mask, 1)
        assert.ok(laneOffset(e, 0) < 0)
      }
    }
  }
  // Everything is only marks on the streets: a second pass changes nothing.
  const before = JSON.stringify(streets.map((e) => e.bus))
  matchBus(city, tile, d.bus)
  assert.equal(JSON.stringify(streets.map((e) => e.bus)), before)
})

test('the real map: roads closed to all but buses become bus-only, and traffic does not turn into them', () => {
  const key = Object.keys(transit.tiles).find((k) => transit.tiles[k].b.some((r) => r[0] === 0) && k === '8_-46')
  const [tx, ty] = key.split('_').map(Number)
  const city = new City()
  city.scenery = false
  load(city, tx, ty, 1)
  const t = createTransit({ city, ground: () => 0, data: transit })
  t.add(city.tiles.get(key))
  const only = [...city.tiles.get(key).edges].filter((e) => e.busOnly)
  assert.ok(only.length >= 1, 'a bus-only road')
  // A car at a junction beside one: only the bold or a bus may take it.
  const traffic = new Traffic(city, 50, 3)
  const e = only[0], node = city.nodes.get(e.a)
  const from = node.edges.find((o) => o !== e && !o.busOnly && o.kind <= 7)
  if (from) {
    traffic.edge[0] = from
    traffic.h[0] = 0
    traffic.kind[0] = 0
    traffic.drv[0] = { type: 'careful' }
    for (let k = 0; k < 40; k++) assert.notEqual(traffic.next(0, node)?.[0] ?? traffic.next(0, node), e)
  }
  t.dispose()
})

test('traffic keeps out of a bus lane; a bus and the bold stay in it, and the bold move into it', () => {
  const city = new City()
  city.scenery = false
  load(city, -5, -52, 1)
  const tile = city.tiles.get('-5_-52')
  matchBus(city, tile, decode(transit.tiles['-5_-52'], -5, -52).bus)
  const e = tile.edges.find((q) => q.bus?.[0] && laneCount(q) >= 2 && q.len > 40)
  assert.ok(e, 'a two-lane street with a bus lane')
  const r = e.bus[0], s = (r.s0 + r.s1) / 2
  let kerb = 0 // the bus lane the car is put in (the first one marked)
  while (!((r.mask >> kerb) & 1)) kerb++
  const traffic = new Traffic(city, 10, 5)
  const put = (kind, bold, lane = kerb) => {
    traffic.place(0, e, 1, s)
    traffic.kind[0] = kind
    traffic.bold[0] = bold
    traffic.lane[0] = lane
    traffic.off[0] = laneOffset(e, kerb)
    traffic.keepOut(0)
    return traffic.lane[0]
  }
  assert.notEqual(put(0, 0), kerb, 'an ordinary car moves out')
  assert.equal(put(0, 1), kerb, 'a bold one stays')
  assert.equal(put(BUS_KINDS, 0), kerb, 'a bus stays')
  // A chancer in an ordinary lane jumps the queue into the bus lane; an ordinary car stays where it is.
  const other = kerb === 0 ? 1 : kerb - 1
  assert.ok(!((r.mask >> other) & 1), 'the lane beside is not a bus lane')
  assert.equal(put(0, 1, other), kerb, 'a bold one moves in')
  assert.equal(put(0, 0, other), other, 'an ordinary car stays out')
  assert.ok(ROGUE.taxi > 0 && ROGUE.taxi < 0.5 && ROGUE.chancer < 0.5)
})

test('the real map: a mapped give-way sign makes its approach a yield, with a sign to stand', () => {
  const key = '-2_-23', [tx, ty] = key.split('_').map(Number)
  const city = new City()
  city.scenery = false
  load(city, tx, ty, 1)
  const t = createTransit({ city, ground: () => 0, data: transit })
  t.add(city.tiles.get(key))
  const signs = t.signs(city.tiles.get(key))
  assert.ok(signs.length >= 10, String(signs.length))
  for (const s of signs) {
    assert.ok(s.node.yields.has(s.e))
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.h))
  }
  assert.ok(t.counts.yields >= 10)
  t.remove(city.tiles.get(key))
  t.dispose()
})

test('search gains the places mapped only as outlines, and loses the zoo enclosures', () => {
  const names = new Set(places.add.map((p) => p[0]))
  for (const n of ['O.R. Tambo International Airport', 'Lanseria International Airport', 'FNB Stadium', 'Sandton City', 'University of the Witwatersrand', 'Union Buildings', 'Apartheid Museum', 'Constitution Hill'])
    assert.ok(names.has(n), n)
  for (const p of places.add) {
    assert.equal(p.length, 4)
    assert.ok(typeof p[0] === 'string' && p[0].length && Number.isFinite(p[2]) && Number.isFinite(p[3]))
    assert.ok(['airport', 'stadium', 'mall', 'university', 'hospital', 'police', 'station', 'rank', 'sight'].includes(p[1]), p[1])
  }
  // Not twice: a name the pack already lists near there is left to the pack.
  const near = (a, b) => Math.hypot(a[2] - b[2], a[3] - b[3]) < 800
  for (const p of places.add) assert.ok(!manifest.pois.some((q) => q[0] === p[0] && near(p, q)), p[0])
  assert.ok(places.hide.some((h) => h[0] === 'Seals'))
  assert.ok(!places.add.some((p) => places.hide.some((h) => h[0] === p[0])))
})
