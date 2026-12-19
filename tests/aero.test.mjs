// aero.js: runways, taxiways, aprons and helipads from public/map/aero.json, painted.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createAero, decodeAero, planAero, label7, stripes, dashes, shapesOf, covers, LIFT } from '../public/aero.js'

const { hypot, abs } = Math
const file = JSON.parse(readFileSync(new URL('../public/map/aero.json', import.meta.url)))

test('a runway number in strokes: two digits side by side, a letter nearer the threshold', () => {
  const plain = label7('21'), lettered = label7('03L')
  // 2 is five strokes, 1 is two.
  assert.equal(plain.length, 7)
  // 0 six, 3 five, L three.
  assert.equal(lettered.length, 14)
  const vs = (q) => q.flatMap((p) => p.map(([, v]) => v))
  // The number stands past the letter: every number stroke is further along than every letter stroke.
  const letter = lettered.slice(11), number = lettered.slice(0, 11)
  assert.ok(Math.min(...vs(number)) > Math.max(...vs(letter)))
  // Centred across the runway.
  const us = plain.flatMap((q) => q.map(([u]) => u))
  assert.ok(abs(Math.min(...us) + Math.max(...us)) < 1e-9)
  assert.deepEqual(label7('nonsense'), [])
})

test('threshold stripes by width, as ICAO Annex 14 has them', () => {
  assert.equal(stripes(60), 16)
  assert.equal(stripes(45), 12)
  assert.equal(stripes(30), 8)
  assert.equal(stripes(23), 6)
  assert.equal(stripes(18), 4)
})

test('centre-line dashes: 30 m on, 20 m off, kept between the ends', () => {
  const line = [0, 0, 0, -1000]
  const d = dashes(line, 0, 30, 20, 75, 925)
  for (const p of d) {
    const a = -p[1], b = -p[p.length - 1], len = hypot(p[p.length - 2] - p[0], b - a)
    assert.ok(a >= 75 - 1e-6 && b <= 925 + 1e-6)
    assert.ok(len <= 30 + 1e-6)
    // Each dash starts on the 50 m pattern (or at lo).
    assert.ok(abs(a % 50) < 1e-6 || abs(a - 75) < 1e-6, `dash at ${a}`)
  }
  // The pattern carries on across a tile edge: a piece that starts 125 m along the runway is inside the
  // 100-130 m dash, so it opens with that dash's last 5 m, and the next dash starts at 150 m (25 m in).
  const piece = dashes([0, 0, 0, -100], 125, 30, 20)
  assert.ok(abs(-piece[0][1]) < 1e-6 && abs(-piece[0][piece[0].length - 1] - 5) < 1e-6)
  assert.ok(abs(-piece[1][1] - 25) < 1e-6)
})

test('a tile of OR Tambo: two 60 m runways with their ends, taxiways and aprons, laid out and painted', () => {
  // OR Tambo's 03L threshold row sits in the tile holding the runway's south-west end.
  const ends = Object.entries(file.tiles).flatMap(([id, rows]) => rows.filter((r) => r[0] === 4).map((r) => ({ id, r })))
  const main = ends.filter((e) => e.r[4] === 600)
  assert.ok(main.length >= 4, 'four 60 m runway ends')
  assert.ok(main.some((e) => e.r[6] === '03L') && main.some((e) => e.r[6] === '21R'))
  const { id } = main.find((e) => e.r[6] === '03L')
  const [tx, ty] = id.split('_').map(Number)
  const tile = { id, tx, ty }
  const features = decodeAero(file.tiles[id], tile)
  const end = features.find((f) => f.type === 'end' && f.label === '03L')
  // In the tile, in game space (z south of the tile's north edge).
  assert.ok(end.x >= tx * 500 && end.x < (tx + 1) * 500)
  assert.ok(-end.z >= ty * 500 && -end.z < (ty + 1) * 500)
  const { surface, paint } = planAero(features)
  assert.ok(surface.count > 10 && paint.count > 50)
  for (let i = 1; i < surface.p.length; i += 3) assert.ok(surface.p[i] >= LIFT.apron && surface.p[i] <= LIFT.runway)
  for (let i = 1; i < paint.p.length; i += 3) assert.equal(paint.p[i], LIFT.paint)
  // Every triangle faces up.
  for (let i = 0; i < paint.p.length; i += 9) {
    const [ax, , az, bx, , bz, cx, , cz] = paint.p.slice(i, i + 9)
    assert.ok((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= -1e-9)
  }
  // Low quality leaves the aiming points, edge lines and taxi lines out.
  assert.ok(planAero(features, { low: true }).paint.count < paint.count)
})

test('createAero: builds a tile once, removes it, and counts; tiles that came first wait for the file', async () => {
  const id = Object.keys(file.tiles)[0], [tx, ty] = id.split('_').map(Number), tile = { id, tx, ty }
  const aero = createAero({ city: null, terrain: null, data: file })
  assert.equal(await aero.ready, true)
  aero.add(tile)
  aero.add(tile)
  assert.equal(aero.count().tiles, 1)
  assert.equal(aero.group.children.length > 0, true)
  aero.remove(tile)
  assert.deepEqual(aero.count(), { tiles: 0, triangles: 0 })
  aero.add({ id: '99999_99999', tx: 99999, ty: 99999 })
  assert.equal(aero.count().tiles, 0)
  aero.dispose()
})

test('aero.json: rows in range, every tile in the pack', () => {
  const have = new Set(Object.keys(JSON.parse(readFileSync(new URL('../public/map/tiles.idx.json', import.meta.url)))))
  let rows = 0
  for (const [id, list] of Object.entries(file.tiles)) {
    assert.ok(have.has(id), id)
    for (const r of list) {
      rows++
      assert.ok([0, 1, 2, 3, 4].includes(r[0]))
      const flat = r[0] === 0 ? r[5] : r[0] === 1 || r[0] === 2 ? r[3] : [r[1], r[2]]
      // Within a few metres of the tile (line pieces end on its edge).
      for (const v of flat) assert.ok(v >= -50 && v <= 5050, `${id} ${v}`)
    }
  }
  assert.ok(rows > 500)
  assert.match(file.sources.data, /OpenStreetMap/)
})

test('paved(): on a runway, an apron and a threshold; not beside them', () => {
  const runway = { type: 'runway', paved: true, width: 45, along: 0, length: 1000, pts: [0, 0, 0, -1000] }
  const apron = { type: 'area', paved: true, kind: 'apron', pts: [100, 0, 200, 0, 200, -100, 100, -100] }
  const shapes = shapesOf([runway, apron])
  assert.equal(covers(shapes, 20, -500), true)
  assert.equal(covers(shapes, 24, -500), false)
  assert.equal(covers(shapes, 150, -50), true)
  assert.equal(covers(shapes, 250, -50), false)
  // Through createAero, by tile.
  const id = Object.keys(file.tiles).find((k) => file.tiles[k].some((r) => r[0] === 2))
  const [tx, ty] = id.split('_').map(Number)
  const aero = createAero({ city: null, terrain: null, data: file })
  aero.add({ id, tx, ty })
  const row = file.tiles[id].find((r) => r[0] === 2), ring = row[3]
  // A point just inside the area's first corner, towards its centre.
  let cx = 0, cy = 0
  for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cy += ring[i + 1] }
  cx /= ring.length / 2; cy /= ring.length / 2
  const x = tx * 500 + (ring[0] * 0.9 + cx * 0.1) / 10, z = -(ty * 500 + (ring[1] * 0.9 + cy * 0.1) / 10)
  assert.equal(aero.paved(x, z), true)
  assert.equal(aero.paved(tx * 500 - 5000, -(ty * 500) + 5000), false)
  aero.dispose()
})
