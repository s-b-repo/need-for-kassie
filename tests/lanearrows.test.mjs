// Turn arrows (public/lanearrows.js) and their data (public/map/lanes.json, tools/osm_lanes.py).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { City } from '../public/roam.js'
import { load } from './tiles.mjs'
import { shape, fit, decodeLanes, planTile, createLaneArrows } from '../public/lanearrows.js'

const file = JSON.parse(readFileSync(new URL('../public/map/lanes.json', import.meta.url)))
const span = (tris) => {
  const u = tris.map((p) => p[0]), v = tris.map((p) => p[1])
  return { u0: Math.min(...u), u1: Math.max(...u), v0: Math.min(...v), v1: Math.max(...v) }
}

test('shape(): a through arrow points ahead; turns branch to their own side', () => {
  const t = span(shape('t'))
  assert.ok(Math.abs(t.v0) < 1e-9 && Math.abs(t.v1 - 5) < 1e-9 && t.u0 > -0.5 && t.u1 < 0.5)
  const l = span(shape('l')), r = span(shape('r')), lt = span(shape('lt')), lr = span(shape('lr'))
  assert.ok(l.u0 < -0.9 && l.u1 < 0.5)
  assert.ok(r.u1 > 0.9 && r.u0 > -0.5)
  assert.ok(lt.u0 < -0.9 && lt.u1 < 0.5 && Math.abs(lt.v1 - 5) < 1e-9)
  assert.ok(lr.u0 < -0.9 && lr.u1 > 0.9)
  assert.equal(shape('').length, 0)
  assert.equal(span(shape('t', 7.5)).v1, 7.5)
  for (const code of ['t', 'l', 'r', 'lt', 'tr', 'lr', 'ltr']) {
    const tris = shape(code)
    assert.equal(tris.length % 3, 0)
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = tris.slice(i, i + 3), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      assert.ok(Math.abs(area) > 1e-4, code + ' has a flat triangle')
    }
  }
})

test('fit(): merges side by side lanes, stretches too few', () => {
  assert.deepEqual(fit(['lt', 't', 'r'], 2), ['lt', 'r'])
  assert.deepEqual(fit(['lt', 't', 't', 'r'], 3), ['lt', 't', 'r'])
  assert.deepEqual(fit(['l', 'l', 'tr'], 2), ['l', 'tr'])
  assert.deepEqual(fit(['l', 't', 'r'], 3), ['l', 't', 'r'])
  assert.deepEqual(fit(['t'], 2), ['t', 't'])
  assert.deepEqual(fit(['', 't'], 2), ['', 't'])
})

test('decodeLanes(): tile corner, z south, radians', () => {
  const [a] = decodeLanes([[1000, 2500, 90, 'l|t', 80]], { tx: 2, ty: -3 })
  assert.equal(a.x, 1100)
  assert.equal(a.z, -(-1500 + 250))
  assert.ok(Math.abs(a.h - Math.PI / 2) < 1e-12)
  assert.deepEqual(a.lanes, ['l', 't'])
  assert.equal(a.length, 80)
})

test('planTile(): Johannesburg CBD arrows lie on the carriageway, heading the way traffic goes', () => {
  const city = new City()
  load(city, 8, -45, 3)
  let approaches = 0, laid = 0, sets = 0, triangles = 0
  for (const tile of city.tiles.values()) {
    const rows = file.tiles[tile.id]
    if (!rows) continue
    // Only the middle tiles: their neighbours are all in.
    if (Math.abs(tile.tx - 8) > 2 || Math.abs(tile.ty + 45) > 2) continue
    approaches += rows.length
    const plan = planTile(city, rows, tile)
    triangles += plan.pos.length / 9
    const seen = new Set()
    for (const a of plan.arrows) {
      seen.add(Math.round(a.x / 4) + ',' + Math.round(a.z / 4))
      assert.equal(city.offRoad(a.x, a.z), 0, `arrow off the road at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`)
      // Along the street it stands on: its heading is the street's, one way or the other.
      const q = city.nearestRoad(a.x, a.z, 10, (e) => e === a.e)
      assert.ok(q && Math.abs(Math.cos(q.h - a.h)) > 0.9)
      laid++
    }
    sets += plan.arrows.length ? 1 : 0
    for (let i = 1; i < plan.pos.length; i += 3) assert.ok(Number.isFinite(plan.pos[i]))
  }
  assert.ok(approaches > 100, 'CBD has tagged turn lanes: ' + approaches)
  assert.ok(laid > approaches, `arrows ${laid} for ${approaches} approaches`)
  assert.ok(triangles >= laid * 3)
  console.log(`CBD: ${approaches} approaches, ${laid} arrows, ${triangles} triangles`)
})

test('createLaneArrows(): lifecycle, rebuild when a neighbour arrives, low draws fewer', async () => {
  const city = new City()
  load(city, 8, -45, 1)
  const middle = city.tiles.get('8_-45')
  // Only the middle tile at first: its neighbours' streets are missing.
  const lone = new City()
  load(lone, 8, -45, 0)
  const a = createLaneArrows({ city: lone, data: file })
  assert.equal(await a.ready, true)
  a.add(lone.tiles.get('8_-45'))
  const before = a.count().arrows
  load(lone, 8, -45, 1)
  for (const t of lone.tiles.values()) a.add(t)
  assert.ok(a.count().arrows >= before)
  a.remove(lone.tiles.get('8_-45'))
  assert.ok(!a.group.children.some((m) => m.name === 'turn arrows 8_-45'))
  a.dispose()
  assert.equal(a.group.children.length, 0)
  const full = createLaneArrows({ city, data: file }), low = createLaneArrows({ city, data: file, low: true })
  full.add(middle); low.add(middle)
  assert.ok(full.count().arrows > 0)
  assert.ok(low.count().arrows <= full.count().arrows)
  full.dispose(); low.dispose()
})

test('lanes.json: rows well formed, credited', () => {
  assert.match(file.sources.data, /OpenStreetMap contributors, ODbL/)
  let n = 0
  for (const [id, rows] of Object.entries(file.tiles)) {
    assert.match(id, /^-?\d+_-?\d+$/)
    for (const r of rows) {
      assert.equal(r.length, 5)
      assert.ok(r[0] >= 0 && r[0] <= 5000 && r[1] >= 0 && r[1] <= 5000, id)
      assert.ok(r[2] >= 0 && r[2] < 360)
      assert.match(r[3], /^[ltr]*(\|[ltr]*)*$/)
      assert.ok(/[ltr]/.test(r[3]))
      assert.ok(r[4] >= 0)
      n++
    }
  }
  assert.equal(n, file.stats.approaches)
})
