// The ad sites' placements, public/map/adsites.json (tools/adsites.mjs): the file's shape, and a sample of rows
// checked against the real map pack, so a pack rebuild that leaves a billboard on a carriageway or a poster
// floating off its wall fails here. public/adsites.js and tests/adsites.test.mjs (Blender session) draw them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { City, TILE } from '../public/roam.js'
import { manifest, load } from './tiles.mjs'

const file = new URL('../public/map/adsites.json', import.meta.url)
const built = existsSync(file)
const data = built ? JSON.parse(readFileSync(file)) : null
const { sin, cos, hypot, abs } = Math
const rad = (d) => (d * Math.PI) / 180

// Every row as world places: the face's bottom centre (x, z), its outward normal (nx, nz), sizes in m.
function rows() {
  const out = []
  for (const [key, list] of Object.entries(data.tiles)) {
    const [tx, ty] = key.split('_').map(Number)
    list.forEach((r, i) => {
      const [kind, x, y, h, w, ht, bottom, sides] = r
      out.push({ key, i, r, kind: data.kinds[kind], tx, ty, x: tx * TILE + x / 10, z: -(ty * TILE + y / 10), nx: sin(rad(h)), nz: -cos(rad(h)), w: w / 10, h: ht / 10, bottom: bottom / 10, sides: sides ?? 1 })
    })
  }
  return out
}
const every = (list, n) => list.filter((_, i) => i % Math.max(1, Math.floor(list.length / n)) === 0).slice(0, n)
function around(s) {
  const city = new City()
  load(city, s.tx, s.ty, 1)
  return city
}

test('adsites.json belongs to this map pack and has the agreed shape', { skip: !built && 'adsites.json not built' }, () => {
  assert.equal(data.stamp, manifest.stamp, 'adsites.json belongs to another map pack: rerun node tools/adsites.mjs')
  assert.deepEqual(data.kinds, ['roadside', 'shelter', 'wall', 'rank'], 'the kind list is a file format: only append')
  const all = rows()
  const count = (k) => all.filter((s) => s.kind === k).length
  assert.ok(count('roadside') >= 600, `roadside billboards: ${count('roadside')}`)
  assert.ok(count('wall') >= 300, `wall posters: ${count('wall')}`)
  assert.ok(count('rank') >= 40, `rank banners: ${count('rank')}`)
  assert.equal(count('shelter'), 0, 'shelter faces are placed at run time on barriers.js shelters')
  for (const [key, list] of Object.entries(data.tiles)) {
    assert.match(key, /^-?\d+_-?\d+$/)
    for (const r of list) {
      assert.ok(r.length === 7 || (r.length === 8 && r[7] === 2), `row ${JSON.stringify(r)}`)
      assert.ok(r.every(Number.isInteger), 'whole numbers only')
      assert.ok(r[1] >= 0 && r[1] < TILE * 10 && r[2] >= 0 && r[2] < TILE * 10, 'inside its own tile')
      assert.ok(r[3] >= 0 && r[3] < 360, 'heading in degrees')
      // public/adsites.js drops rows outside 0.3-30 m wide, 0.3-15 m tall, 0-25 m bottom.
      assert.ok(r[4] >= 3 && r[4] <= 300 && r[5] >= 3 && r[5] <= 150 && r[6] >= 0 && r[6] <= 250, `sizes ${JSON.stringify(r)}`)
    }
    const sorted = [...list].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])
    assert.deepEqual(list, sorted, `tile ${key}: rows sorted by kind, then y, then x, so a row's index is stable`)
  }
  // Wide places are 2:1; wall posters 2:3, to take an advert's `tall` picture.
  for (const s of all) {
    if (s.kind === 'wall') assert.ok(abs(s.w / s.h - 2 / 3) < 0.01, 'wall posters are 2:3')
    else assert.ok(abs(s.w / s.h - 2) < 0.01, `${s.kind} faces are 2:1`)
  }
})

test('roadside billboards stand on the verge beside a main road, square to it', { skip: !built && 'adsites.json not built' }, () => {
  const sample = every(rows().filter((s) => s.kind === 'roadside'), 24)
  for (const s of sample) {
    const city = around(s), at = `${s.key}:${s.i}`
    assert.equal(s.sides, 2, `${at}: back to back`)
    const px = s.x - s.nx * 0.8, pz = s.z - s.nz * 0.8 // the pole, 0.8 m behind the front face
    assert.ok(city.offRoad(px, pz) >= 4, `${at}: the pole is ${city.offRoad(px, pz).toFixed(1)} m off the carriageway`)
    assert.ok(!city.inBuilding(px, pz), `${at}: the pole stands in a building`)
    assert.ok(!city.inWater(px, pz), `${at}: the pole stands in water`)
    for (const k of [-6, 6]) {
      const ex = s.x - s.nz * k, ez = s.z + s.nx * k
      assert.ok(city.offRoad(ex, ez) >= 1, `${at}: a face end hangs over a carriageway`)
    }
    const r = city.nearestRoad(px, pz, 40, (e) => e.kind <= 3)
    assert.ok(r, `${at}: no motorway, trunk, primary or secondary road within 40 m`)
    const along = abs(s.nx * sin(r.h) - s.nz * cos(r.h))
    assert.ok(along > 0.95, `${at}: the face is not square to the road (${along.toFixed(2)})`)
  }
})

test('wall posters sit on the outside of a building wall that faces a street', { skip: !built && 'adsites.json not built' }, () => {
  const sample = every(rows().filter((s) => s.kind === 'wall'), 16)
  for (const s of sample) {
    const city = around(s), at = `${s.key}:${s.i}`
    assert.ok(city.inBuilding(s.x - s.nx * 0.4, s.z - s.nz * 0.4), `${at}: no building behind the poster`)
    assert.ok(!city.inBuilding(s.x + s.nx * 1, s.z + s.nz * 1), `${at}: the poster faces into a building`)
    const b = city.inBuilding(s.x - s.nx * 0.4, s.z - s.nz * 0.4)
    assert.ok(s.bottom + s.h <= b.h, `${at}: the poster stands above its wall's top`)
    assert.ok(city.nearestRoad(s.x, s.z, 35), `${at}: no street within 35 m`)
  }
})

test('rank banners stand off the carriageway, out of buildings, facing the street', { skip: !built && 'adsites.json not built' }, () => {
  const sample = every(rows().filter((s) => s.kind === 'rank'), 12)
  for (const s of sample) {
    const city = around(s), at = `${s.key}:${s.i}`
    const tx = -s.nz, tz = s.nx // along the banner
    for (const k of [0, -1.62, 1.62]) {
      const x = s.x + tx * k, z = s.z + tz * k
      assert.ok(city.offRoad(x, z) >= 1, `${at}: on the carriageway`)
      assert.ok(!city.inBuilding(x, z), `${at}: in a building`)
    }
    const r = city.nearestRoad(s.x, s.z, 20)
    assert.ok(r, `${at}: no street within 20 m`)
    assert.ok((r.x - s.x) * s.nx + (r.z - s.z) * s.nz > 0, `${at}: the banner faces away from the street`)
  }
})
