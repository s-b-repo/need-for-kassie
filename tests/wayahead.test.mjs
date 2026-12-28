// The way a road goes on (public/wayahead.js), on the real map: a line that can be driven, the way the traffic goes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { City, flags as F, TILE, wrap } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { goesOn, cut, streetsOf, nameAt } from '../public/wayahead.js'
import { join, at } from '../public/freeway.js'
import { manifest, load } from './tiles.mjs'

const { hypot, abs, cos, floor, atan2 } = Math
const proj = projection(manifest.projection)
function town(lat, lon) {
  const city = new City(), [x, z] = proj.world(lat, lon)
  city.scenery = false
  load(city, floor(x / TILE), floor(-z / TILE), 2)
  return { city, x, z }
}
const places = { 'Joburg': [-26.2041, 28.0416], 'Sandton': [-26.1076, 28.0567], 'Soweto': [-26.2678, 27.8585], 'Pretoria': [-25.7463, 28.1876] }

test('ahead and behind: long enough, without a gap, on the right side of every one-way street', () => {
  let tried = 0, far = 0
  for (const [name, [lat, lon]] of Object.entries(places)) {
    const { city, x, z } = town(lat, lon)
    const starts = [...city.edges.values()].filter((e) => e.kind <= 5 && e.kind >= 2 && e.len > 40 && !(e.flags & (F.roundabout | F.link)) && hypot(e.pts[0] - x, e.pts[1] - z) < 500).slice(0, 60)
    assert.ok(starts.length > 20, name)
    for (const e of starts) for (const back of [false, true]) {
      const h = atan2(e.pts[2] - e.pts[0], e.pts[1] - e.pts[3]), from = { x: (e.pts[0] + e.pts[2]) / 2, z: (e.pts[1] + e.pts[3]) / 2, h }
      const w = goesOn(city, from, 700, { back })
      tried++
      if (!w) continue
      if (w.metres >= 700) far++
      const p = w.points
      for (let i = 2; i < p.length; i += 2) {
        const step = hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), way = atan2(p[i] - p[i - 2], p[i - 1] - p[i + 1])
        assert.ok(step < 480, name + ': a gap of ' + step)
        // The street under it runs that way: along a one-way, never against it.
        const mx = (p[i] + p[i - 2]) / 2, mz = (p[i + 1] + p[i - 1]) / 2, on = city.nearestRoad(mx, mz, 1.5, (q) => q.kind < 8 && abs(cos(wayOf(city, q, mx, mz) - way)) > 0.9)
        assert.ok(on, name + ': off the street')
        if (on.e.flags & F.oneway && !twin(city, mx, mz, way)) assert.ok(cos(on.h - way) > 0.9, name + ': the wrong way up ' + on.e.name)
      }
      const near = back ? [p.at(-2), p.at(-1)] : [p[0], p[1]]
      assert.ok(hypot(near[0] - from.x, near[1] - from.z) < 1, 'starts or ends where he is')
      assert.ok(cos((back ? w.end.h : atan2(p[2] - p[0], p[1] - p[3])) - h) > 0.6, 'the way he goes')
    }
  }
  assert.ok(far > tried * 0.7, far + ' of ' + tried + ' go on for 700 m')
})
const wayOf = (city, e, x, z) => city.nearestRoad(x, z, 3, (q) => q === e)?.h ?? 0
const twin = (city, x, z, way) => !!city.nearestRoad(x, z, 1.5, (q) => q.kind < 8 && (!(q.flags & F.oneway) || cos(wayOf(city, q, x, z) - way) > 0.9))

test('behind and ahead join to one line past the player, and the streets on it have their names', () => {
  const { city, x, z } = town(...places.Joburg)
  const r = city.nearestRoad(x, z, 200, (e) => e.kind >= 2 && e.kind <= 4 && e.name && !(e.flags & F.roundabout)), from = { x: r.x, z: r.z, h: r.h }
  const a = goesOn(city, from, 250, { back: true }), b = goesOn(city, from, 600), line = join([a, b])
  assert.ok(abs(line.len - a.metres - b.metres) < 1)
  const here = at(line, a.metres)
  assert.ok(hypot(here.x - r.x, here.z - r.z) < 0.5 && abs(wrap(here.h - r.h)) < 0.3)
  const names = streetsOf([a, b])
  assert.equal(nameAt(names, a.metres + 1), r.e.name)
  assert.equal(nameAt([], 5), '')
})

test('it can be cut at any junction it passes', () => {
  const { city, x, z } = town(...places.Sandton)
  const r = city.nearestRoad(x, z, 300, (e) => e.kind >= 2 && e.kind <= 4 && !(e.flags & F.roundabout)), w = goesOn(city, { x: r.x, z: r.z, h: r.h }, 900)
  assert.ok(w.stops.length > 2)
  for (const stop of w.stops) {
    const c = cut(w, stop), line = join([c])
    assert.ok(abs(line.len - stop.at) < 2 && c.metres === stop.at)
    assert.ok(hypot(c.end.x - at(line, line.len).x, c.end.z - at(line, line.len).z) < 0.5)
    const node = [...city.nodes.values()].find((n) => hypot(n.x - c.end.x, n.z - c.end.z) < 0.5)
    assert.ok(node?.edges.length && node === stop.node, 'at a junction')
  }
})

test('nowhere near a road, or across it: nothing', () => {
  const { city, x, z } = town(...places.Joburg)
  assert.equal(goesOn(city, { x: 1e6, z: 1e6, h: 0 }, 300), null)
  const r = city.nearestRoad(x, z, 200, (e) => e.flags & F.oneway && e.len > 60)
  if (r) assert.equal(goesOn(city, { x: r.x, z: r.z, h: r.h + Math.PI }, 300, { roads: (e) => e === r.e }), null, 'against a one-way')
})
