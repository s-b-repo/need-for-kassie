// Streets drawn as wide as the houses beside them leave room for (tools/road_widths.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { City, along, flags as F, laneOffset } from '../public/roam.js'
import { WIDTHS, NUDGES, CUTS } from '../public/roadwidths.js'
import { FIXES } from '../public/roadfixes.js'
import { room, least, guessed, shifts, between, chamfer, KERB, MOVE, FAR } from '../tools/road_widths.mjs'
import { tile } from './tiles.mjs'

const way = (flat, flags = 0) => [6, -1, flags, 65, 2, 0, 60, flat, null]
const house = (x0, y0, x1, y1) => [40, 0, 0, 1, -1, [x0, y0, x1, y0, x1, y1, x0, y1], []]
const cityOf = (r, b) => { const city = new City(); city.scenery = false; const t = city.add(0, 0, { n: [], r, b }); return { city, e: t.edges[0] } }

test('the room beside a street is measured to the nearest wall', () => {
  const { city, e } = cityOf([way([1000, 1000, 2000, 1000])], [house(1400, 1026, 1500, 1100), house(1200, 900, 1300, 969)])
  assert.ok(Math.abs(room(city, e) - 2.6) < 0.05, String(room(city, e)))
})

test('a house at the end of a cul-de-sac does not narrow it', () => {
  const { city, e } = cityOf([way([1000, 1000, 2000, 1000])], [house(2005, 950, 2100, 1050)])
  assert.ok(room(city, e) >= e.width / 2 + KERB, String(room(city, e)))
})

test('every narrowed street belongs to the pack, was a guess, and stays wide enough to drive', () => {
  const ids = Object.keys(WIDTHS)
  assert.ok(ids.length > 5000)
  for (let i = 0; i < ids.length; i += 97) {
    const id = ids[i], [n, ...list] = WIDTHS[id], t = tile(...id.split('_').map(Number))
    assert.equal(n, t.r.length, id)
    for (let k = 0; k < list.length; k += 2) {
      const [kind, , fl, width] = t.r[list[k]]
      assert.ok(guessed(kind, fl), id + ' street ' + list[k] + ' has a surveyed width')
      assert.ok(list[k + 1] < width && list[k + 1] >= 10 * least(kind, fl) - 0.5, id + ' street ' + list[k] + ' is ' + list[k + 1] + ' dm')
    }
  }
})

test('City.add draws them so, and leaves every other street alone', () => {
  const id = Object.keys(WIDTHS).find((k) => WIDTHS[k].length > 8), [tx, ty] = id.split('_').map(Number), data = tile(tx, ty)
  const slim = new Map()
  for (let i = 1; i < WIDTHS[id].length; i += 2) slim.set(WIDTHS[id][i], WIDTHS[id][i + 1])
  const city = new City()
  city.scenery = false
  for (const e of city.add(tx, ty, data).edges) {
    assert.equal(e.width, (slim.get(e.way) ?? data.r[e.way][3]) / 10)
    assert.equal(e.full, data.r[e.way][3] / 10)
    if (slim.has(e.way) && !(e.flags & F.oneway)) assert.ok(laneOffset(e, 0) + 0.95 <= e.width / 2 + 0.01, 'a car keeps to its half')
  }
})

test('a house on the tar is shifted off it, but not onto its neighbour', () => {
  const free = cityOf([way([1000, 1000, 2000, 1000])], [house(1400, 1020, 1500, 1100)])
  const [[i, dx, dz]] = shifts(free.city, '0_0', { count: 1 })
  assert.equal(i, 0)
  assert.ok(Math.abs(dx) < 0.5 && dz < -1.2 && dz >= -MOVE, dx + ' ' + dz)
  const [a] = free.city.tiles.get('0_0').buildings
  assert.ok(between(a.pts, dx, dz, [100, -100, 200, -100]) >= 3.25 + KERB * 0.7)
  // Hemmed in from behind: it stays where it is.
  const tight = cityOf([way([1000, 1000, 2000, 1000])], [house(1400, 1020, 1500, 1100), house(1300, 1105, 1600, 1200)])
  assert.deepEqual(shifts(tight.city, '0_0', { count: 2 }), [])
  // One that road_fixes.mjs has placed is left to it.
  assert.deepEqual(shifts(free.city, '0_0', { count: 1, placed: { 0: [5, 5] } }), [])
})

test('every shift is short, belongs to the pack, and leaves the buildings road_fixes.mjs placed', () => {
  const ids = Object.keys(NUDGES)
  assert.ok(ids.length > 2000)
  for (const id of ids) {
    const [, ...list] = NUDGES[id]
    for (let k = 0; k < list.length; k += 3) {
      assert.ok(Math.hypot(list[k + 1], list[k + 2]) <= 10 * FAR + 1, id)
      assert.equal(FIXES[id]?.b?.[list[k]], undefined, id + ' building ' + list[k] + ' is placed twice')
    }
  }
  for (let i = 0; i < ids.length; i += 97) assert.equal(NUDGES[ids[i]][0], tile(...ids[i].split('_').map(Number)).b.length)
})

test('a house hemmed in at a bend loses the corner that faces it, no more', () => {
  const square = [0, 0, 10, 0, 10, 10, 0, 10], area = (q) => { let a = 0; for (let i = 0; i < q.length; i += 2) { const j = (i + 2) % q.length; a += q[i] * q[j + 1] - q[j] * q[i + 1] } return Math.abs(a) / 2 }
  const ring = chamfer(square, [[-1.5, 1, 1, -1.5]], 3)
  assert.ok(ring.length === 10 && area(ring) > 85 && area(ring) < 100, String(area(ring)))
  assert.equal(chamfer(square, [[-1, 5, 11, 5]], 3), null, 'a road through the middle is not a corner')
  assert.equal(chamfer(square, [[-9, -9, -8, -8]], 3), null, 'nothing near: nothing cut')
})

test('no house is cut by more than a third, or both cut and moved', () => {
  const size = (q) => { let a = 0; for (let i = 0; i < q.length; i += 2) { const j = (i + 2) % q.length; a += q[i] * q[j + 1] - q[j] * q[i + 1] } return Math.abs(a) / 2 }
  assert.ok(Object.keys(CUTS).length > 0)
  for (const [id, [n, ...list]] of Object.entries(CUTS)) {
    const t = tile(...id.split('_').map(Number)), moved = new Set((NUDGES[id] ?? []).slice(1).filter((_, k) => k % 3 === 0))
    assert.equal(n, t.b.length, id)
    for (const [i, outline] of list) {
      assert.ok(size(outline) > 0.66 * size(t.b[i][5]) && size(outline) < size(t.b[i][5]), id + ' building ' + i)
      assert.ok(!moved.has(i) && FIXES[id]?.b?.[i] === undefined, id + ' building ' + i)
    }
  }
})

test('an invented garden wall never stands in a street, not even its own inside a sharp bend', () => {
  let walls = 0
  for (const [x, y] of [[5, -4], [12, 25], [31, -27], [40, -51], [66, 54], [-43, -16]]) {
    const city = new City()
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const t = tile(x + i, y + j); if (t) { city.scenery = i || j ? false : 'later'; city.add(x + i, y + j, t) } }
    const here = city.tiles.get(x + '_' + y)
    city.enclose(here)
    const roads = [...city.tiles.values()].flatMap((t) => t.edges).filter((e) => !e.lift)
    for (const b of here.buildings) {
      if (b.made !== 'wall') continue
      walls++
      const p = b.pts, n = p.length / 4
      for (let i = 0; i < n - 1; i++) for (let u = 0; u <= 1; u += 0.125) {
        const px = p[2 * i] + (p[2 * i + 2] - p[2 * i]) * u, pz = p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * u
        for (const e of roads) for (let k = 0; k < e.pts.length / 2 - 1; k++) {
          const ax = e.pts[2 * k], az = e.pts[2 * k + 1], dx = e.pts[2 * k + 2] - ax, dz = e.pts[2 * k + 3] - az
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
          assert.ok(Math.hypot(px - ax - dx * t, pz - az - dz * t) > e.full / 2 + 1, `${x}_${y}: a wall stands in ${e.name || 'a street'}`)
        }
      }
    }
  }
  assert.ok(walls > 200, String(walls))
})
