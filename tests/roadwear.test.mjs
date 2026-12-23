// What the streets are made of, the roots that lift them and the holes that sink in them (public/roadwear.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { City } from '../public/roam.js'
import { WORN, FRESH, BRICK, RAW, GRAVEL, HEAVE, surfaceOf, condition, unmarked, planHeaves, heaveAt, dipAt, createWear } from '../public/roadwear.js'
import { eased } from '../public/cars3d.js'
import { roadTop } from '../public/streetExtras.js'

const PI = Math.PI
// [kind, name, flags, width, lanes, layer, speed, points in decimetres]
function suburb(kind, flags = 0) {
  const city = new City(), tiles = []
  for (let t = 0; t < 12; t++) {
    const names = Array.from({ length: 10 }, (_, k) => `Street ${t}-${k}`)
    tiles.push(city.add(t % 4, Math.floor(t / 4), { n: names, r: names.map((_, k) => [kind, k, flags, 65, 2, 0, 60, [0, 250 + 500 * k, 5000, 250 + 500 * k]]), b: [] }))
  }
  return { city, tiles, edges: tiles.flatMap((t) => t.edges) }
}

test('side streets are a mix of worn, fresh, brick and raw, and a street never changes its mind', () => {
  const { edges } = suburb(6), count = [0, 0, 0, 0, 0]
  for (const e of edges) {
    const s = surfaceOf(e)
    count[s]++
    assert.equal(surfaceOf(e), s)
    // The sound streets are the new and the paved ones, so potholes never land in either.
    if (s === FRESH || s === BRICK) assert.ok(condition(e) < 0.3)
    if (s === BRICK || s === RAW) assert.ok(unmarked(e), 'no painted lines on brick or bare stone')
  }
  for (const s of [WORN, FRESH, BRICK, RAW]) assert.ok(count[s] >= 4, count.join(' '))
  assert.equal(count[GRAVEL], 0)
  assert.ok(suburb(6, 8).edges.every((e) => surfaceOf(e) === GRAVEL), 'an untarred street is gravel')
  assert.ok(suburb(1).edges.every((e) => surfaceOf(e) <= FRESH), 'a freeway is tar')
})

test('tree roots lift the road at the kerb, a car on it, and nothing further off', () => {
  const { city, tiles } = suburb(6), heaves = tiles.flatMap((t) => planHeaves(t, city)), wear = createWear()
  assert.ok(heaves.length > 20, `${heaves.length} heaves`)
  for (const t of tiles) { assert.ok(t.heaves.length <= HEAVE.cap); wear.add(t, t.heaves) }
  let felt = 0
  for (const h of heaves) {
    assert.ok(Math.abs(city.offRoad(h.tree.x, h.tree.z) - 0.3) < 0.05, 'the tree stands on the verge')
    let top = 0
    for (let a = -h.r; a <= h.r; a += 0.2) for (let b = -h.r; b <= h.r; b += 0.2) {
      const g = heaveAt(h, h.x + a, h.z + b)
      assert.ok(g.y >= 0 && g.y <= HEAVE.most && g.crack <= 1 && Math.hypot(g.gx, g.gz) < 1.2, JSON.stringify(g))
      top = Math.max(top, g.y)
    }
    assert.ok(top > 0.07, `${top}`)
    assert.equal(heaveAt(h, h.x + h.r + 0.01, h.z).y, 0)
    if (wear.rise(h.x, h.z, PI / 2) > 0.02) felt++
  }
  assert.ok(felt > heaves.length * 0.6, `${felt} of ${heaves.length} felt`)
  for (const t of tiles) wear.remove(t)
  assert.equal(wear.size, 0)
})

test('a tyre goes down into a wide hole, and only a little into one it can bridge', () => {
  const wide = { x: 100, y: 0, z: 0, r: 1.8, depth: 0.35 }, small = { x: 0, y: 0, z: 0, r: 0.15, depth: 0.15 }
  assert.equal(dipAt(wide, 100, 0), 0.35)
  assert.equal(dipAt(wide, 101.81, 0), 0)
  assert.ok(dipAt(small, 0, 0) < 0.04)
  const wear = createWear(), tile = { id: '0,0' }
  wear.add(tile, [wide, small])
  assert.equal(wear.rise(100, 0), -0.35)
  const car = wear.rise(98.7, 0.78, PI / 2) // the left front wheel in the middle of it
  assert.ok(car < -0.08 && car > -0.2, `${car}`)
  assert.equal(wear.rise(50, 0, 0), 0)
  wear.remove(tile)
  assert.equal(wear.rise(100, 0), 0)
  assert.ok(roadTop({ kind: 6 }) > 0)
})

test('the eased plan of a car passes through every given point and never swings past one', () => {
  const given = [[-2, 0.8], [-1, 1], [0.5, 1], [2, 0.7]], line = eased(given, 6)
  assert.equal(line.length, 19)
  for (const [u, v] of given) assert.ok(line.some((p) => Math.abs(p[0] - u) < 1e-9 && Math.abs(p[1] - v) < 1e-9))
  assert.ok(line.every((p) => p[1] <= 1 + 1e-9 && p[1] >= 0.7 - 1e-9))
})
