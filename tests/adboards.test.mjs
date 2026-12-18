// The ad boards drawn (public/adboards.js) and the strip markers (public/zonemarks.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readUnits } from '../public/units3d.js'
import { BOARD_ADS } from '../public/banter.js'
import { DESIGNS, LAYOUT, SHAPES, SPLINTERS, cellOf, createAdBoards } from '../public/adboards.js'
import { createBoards } from '../public/boards.js'
import { COLOURS, SPACING, TITLES, along, createZoneMarks, gateAt } from '../public/zonemarks.js'
import { City } from '../public/roam.js'
import { load } from './tiles.mjs'

const { hypot, abs, cos, sin, PI, min, max } = Math
const assets = new URL('../public/assets/', import.meta.url)
const map = new URL('../public/map/', import.meta.url)
const pack = () => {
  const meta = JSON.parse(readFileSync(new URL('breaker-props.json', assets)))
  const bin = readFileSync(new URL('breaker-props.bin', assets))
  return readUnits(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))
}

test('every ad has a look and its own atlas cell', () => {
  const cells = new Set()
  BOARD_ADS.forEach((ad, k) => {
    assert.ok(DESIGNS[ad.id], `no design for ${ad.id}`)
    const [x, y, w, h] = cellOf(k)
    assert.ok(x >= 0 && y >= 0 && x + w <= 1 + 1e-9 && y + h <= 1 + 1e-9, `${ad.id}: cell outside the atlas`)
    cells.add(x + ',' + y)
  })
  assert.equal(cells.size, BOARD_ADS.length)
})

test('the board pieces are in the pack, and their shapes fit them', () => {
  const p = pack(), meta = p.meta
  for (const name of new Set([...LAYOUT.map((l) => l.name), 'splinter'])) {
    const m = meta.props.find((q) => q.name === name), s = SHAPES[name]
    assert.ok(m && p.props[name].shell, name)
    for (let k = 0; k < 3; k++) {
      const lo = s.c[k] - s.box[k], hi = s.c[k] + s.box[k]
      assert.ok(abs(m.min[k] - lo) < 0.06 && abs(m.max[k] - hi) < 0.06, `${name} axis ${k}: pack ${m.min[k]}..${m.max[k]}, shape ${lo}..${hi}`)
    }
  }
  // The poster is split down the middle: the left half (+x in the board's frame) holds u 0..0.5.
  for (const [name, lo, hi] of [['adb-half-a', 0, 0.5], ['adb-half-b', 0.5, 1]]) {
    const uv = p.props[name].decal.getAttribute('uv'), idx = p.props[name].decal.index
    for (let i = 0; i < idx.count; i++) {
      const u = uv.getX(idx.getX(i))
      assert.ok(u >= lo - 1e-6 && u <= hi + 1e-6, `${name}: u ${u}`)
    }
  }
})

test('boards stand where boards.js says, break apart when smashed, and clear away', () => {
  const data = JSON.parse(readFileSync(new URL('boards.json', map)))
  const logic = createBoards(data, { getItem: () => null, setItem() {} })
  const [x0, z0] = data.boards[0]
  const near = logic.near(x0, z0, 300)
  assert.ok(near.length >= 1)
  const ads = createAdBoards({ pack: pack() })
  const city = { terrain: { height: () => 10 } }
  ads.update(1 / 60, { near, city })
  assert.equal(ads.counts.standing, near.length)
  const first = near[0], b = ads.board(first.i)
  // The face points the way boards.json says: local −z turned to (sin f, −cos f).
  const half = b.pieces[2]
  const face = { x: 0, y: 0, z: -1 }
  const q = half.q, ix = q.w * face.x + q.y * face.z - q.z * face.y, iy = q.w * face.y + q.z * face.x - q.x * face.z, iz = q.w * face.z + q.x * face.y - q.y * face.x, iw = -q.x * face.x - q.y * face.y - q.z * face.z
  const fx = ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y, fz = iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x
  assert.ok(abs(fx - sin(first.facing)) < 1e-6 && abs(fz + cos(first.facing)) < 1e-6, 'faces the way it is mapped')
  assert.ok(abs(half.p.y - 11.65) < 1e-6, 'the panel stands 0.9 m up')
  // Smashed at 20 m/s along its face.
  assert.ok(ads.smash(first.i, { vx: -sin(first.facing) * 20, vz: cos(first.facing) * 20 }))
  assert.ok(!ads.smash(first.i), 'once')
  assert.equal(ads.counts.flying, 1)
  assert.equal(b.bodies.length, LAYOUT.length + SPLINTERS)
  for (let t = 0; t < 4; t += 1 / 60) ads.update(1 / 60, { city })
  let far = 0
  for (const body of b.bodies) {
    assert.ok(body.p.y > 9.85, `${body.name} below the ground: ${body.p.y.toFixed(2)}`)
    far = max(far, hypot(body.p.x - b.x, body.p.z - b.z))
  }
  assert.ok(far > 4 && far < 60, `pieces thrown ${far.toFixed(1)} m`)
  // Found, it is not drawn again; the pieces sink and go.
  for (let t = 0; t < 6; t += 1 / 60) ads.update(1 / 60, { city, near: near.map((n) => (n.i === first.i ? { ...n, found: true } : n)) })
  assert.equal(ads.board(first.i), undefined)
  assert.equal(ads.counts.standing, near.length - 1)
  // Out of reach, the rest are let go.
  ads.update(1 / 60, { city, near: [] })
  assert.equal(ads.counts.standing, 0)
  ads.dispose()
})

test('strip gates stand on the start and finish of every strip, across its road', () => {
  const data = JSON.parse(readFileSync(new URL('zones.json', map)))
  assert.ok(data.zones.length >= 10)
  for (const z of data.zones) {
    const a = gateAt(z.path), b = gateAt(z.path, true)
    // The start gate faces the strip's own heading at its start.
    const h = (z.heading * PI) / 180
    assert.ok(cos(a.h - h) > 0.95, `${z.id}: gate heading ${((a.h * 180) / PI).toFixed(0)} against ${z.heading}`)
    assert.ok(hypot(b.x - z.path[z.path.length - 2], b.z - z.path[z.path.length - 1]) < 1e-6)
    const pts = along(z.path)
    assert.ok(pts.length >= floorish(z.metres / SPACING) - 2, `${z.id}: ${pts.length} chevrons for ${z.metres} m`)
    for (let i = 1; i < pts.length; i++) assert.ok(abs(pts[i].s - pts[i - 1].s - SPACING) < 1e-6)
  }
  assert.ok(TITLES.drift && TITLES.speed && COLOURS.drift && COLOURS.speed)
})
const floorish = (x) => Math.floor(x)

test('gates find their road on the real map; markers follow the zones state', () => {
  const data = JSON.parse(readFileSync(new URL('zones.json', map)))
  const zone = data.zones.find((z) => z.kind === 'speed') ?? data.zones[0]
  const city = new City()
  city.scenery = false
  // Tile rows count northwards: ty = floor(−z / 500).
  load(city, Math.floor(zone.path[0] / 500), Math.floor(-zone.path[1] / 500), 1)
  const r = city.nearestRoad(zone.path[0], zone.path[1], 14)
  assert.ok(r, `${zone.id}: a road under its start`)
  const marks = createZoneMarks({ zones: data.zones })
  marks.update(0.5, { state: { active: null, near: [{ id: zone.id }] }, city, time: 1 })
  assert.deepEqual([...marks.shown], [zone.id + ':start'])
  for (let i = 0; i < 20; i++) marks.update(0.1, { state: { active: { id: zone.id, progress: 0.5 }, near: [] }, city, time: 2 })
  assert.deepEqual([...marks.shown].sort(), [zone.id + ':end'])
  for (let i = 0; i < 30; i++) marks.update(0.1, { state: { active: null, near: [] }, city, time: 3 })
  assert.equal(marks.shown.size, 0)
  marks.dispose()
})
