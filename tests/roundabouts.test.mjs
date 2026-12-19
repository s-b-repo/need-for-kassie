// roundabouts.js: islands in the middle of mapped roundabouts, which a fast car flies off.
import test from 'node:test'
import assert from 'node:assert/strict'
import { City } from '../public/roam.js'
import { makeCar, drive, street } from '../public/handling.js'
import { spec, factory } from '../public/model.js'
import { KERB, createIslands, findRings, islandOf, profile } from '../public/roundabouts.js'
import { load } from './tiles.mjs'

const { hypot } = Math

test('an island: a kerb, then a mound to its top at the middle; a mini-roundabout is a low dome', () => {
  const o = { x: 0, z: 0, r: 10, top: 1.5, mini: false }
  assert.equal(profile(o, 10), 0)
  assert.ok(Math.abs(profile(o, 9.95) - KERB) < 0.15)
  assert.ok(Math.abs(profile(o, o.r - 0.3) - KERB) < 1e-6)
  assert.equal(profile(o, 0), 1.5)
  for (let d = 0; d < 9.6; d += 0.4) assert.ok(profile(o, d) >= profile(o, d + 0.4) - 1e-9)
  const m = { x: 0, z: 0, r: 1.5, top: 0.12, mini: true }
  assert.equal(profile(m, 0), 0.12)
  assert.equal(profile(m, 1.5), 0)
})

test('the real map: closed rings near the start become islands inside the carriageway', () => {
  const city = new City()
  city.scenery = false
  load(city, 4, 7, 2)
  const rings = findRings(city, city.tiles.get('4_7'))
  assert.ok(rings.length >= 4, String(rings.length))
  const islands = rings.map(islandOf).filter(Boolean)
  assert.ok(islands.length >= 4)
  for (const o of islands) {
    assert.ok(o.r >= 2.4 && o.r <= 40 && o.top > KERB && o.top <= 1.7)
    // No part of the ring's carriageway is on the island.
    for (const ring of rings) for (const e of ring.edges)
      for (let i = 0; i < e.pts.length; i += 2) assert.ok(hypot(e.pts[i] - o.x, e.pts[i + 1] - o.z) >= o.r || islandOf(ring) !== o)
  }
  const isl = createIslands({ city })
  for (const t of city.tiles.values()) isl.add(t)
  const all = isl.list()
  assert.ok(all.filter((o) => !o.mini).length >= 4)
  // The lift under a car: none on the ring's road, most at the island's middle.
  const o = all.find((o) => !o.mini)
  assert.ok(Math.abs(isl.riseAt(o.x, o.z) - o.top) < 1e-9)
  assert.equal(isl.riseAt(o.x + o.r + 2, o.z), 0)
  // Taken out with its tiles.
  for (const t of [...city.tiles.values()]) isl.remove(t)
  assert.equal(isl.list().length, 0)
  isl.dispose()
})

test('crawling over an island the car keeps its wheels down; at speed it takes off', () => {
  const city = new City()
  city.scenery = false
  load(city, 4, 7, 1)
  const isl = createIslands({ city })
  for (const t of city.tiles.values()) isl.add(t)
  city.mapped = { rise: (x, z, h) => isl.rise(x, z, h) }
  const o = isl.list().filter((o) => !o.mini).sort((a, b) => b.r - a.r)[0]
  const taxi = street(spec(factory[0])), DT = 1 / 120
  // From just outside the kerb, straight over the middle, at a steady speed.
  const run = (v) => {
    const c = makeCar(o.x, o.z + o.r + 3, 0)
    c.y = city.surface(c.x, c.z).y
    c.vz = -v; c.speed = v
    let flew = 0, top = -Infinity
    for (let i = 0; i < (2 * o.r + 6) / v / DT; i++) {
      drive(c, { gas: 0.5 }, taxi, { grip: 1, dt: DT }, city)
      if (c.air > 0.1) flew = Math.max(flew, c.air)
      top = Math.max(top, c.y - city.surface(c.x, c.z).y)
    }
    return { flew, top }
  }
  const slow = run(3), fast = run(28)
  assert.ok(slow.flew === 0, 'a crawl keeps the wheels down')
  assert.ok(slow.top > o.top * 0.5, 'and climbs the mound')
  assert.ok(fast.flew > 0.2, 'at 100 km/h it flies: ' + fast.flew)
  isl.dispose()
})
