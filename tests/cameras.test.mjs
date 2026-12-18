// Speed cameras and demerit points (public/cameras.js, public/map/cameras.json).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { band, createCameras, createLicence, THRESHOLD, DISCOUNT, ORDER, FORGIVE } from '../public/cameras.js'
import { load } from './tiles.mjs'
import { City, TILE } from '../public/roam.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const wallet = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })

test('the bands: a tolerance, fines and points that grow, a summons for the far over', () => {
  assert.equal(band(70, 60), null)
  assert.deepEqual([band(73, 60).fine, band(73, 60).points], [250, 0])
  assert.deepEqual([band(85, 60).fine, band(85, 60).points], [750, 2])
  assert.deepEqual([band(86, 60).fine, band(86, 60).points], [1000, 3])
  assert.equal(band(91, 60).court, true, 'more than 30 over in a 60')
  assert.equal(band(155, 120).court, false)
  assert.equal(band(161, 120).court, true, 'more than 40 over on a freeway')
  assert.equal(band(161, 120).points, 6)
})

test('a camera catches a car going its way over the tolerance, once a pass', () => {
  const cams = createCameras([[0, 0, 90, 60], [500, 0, null, null]])
  const east = (x, kmh) => ({ x, z: 0, h: Math.PI / 2, speed: kmh / 3.6 })
  assert.equal(cams.frame(east(-10, 69), { now: 0 }).length, 0, 'inside the tolerance')
  const n = cams.frame(east(-10, 88), { now: 1 })
  assert.deepEqual(n.map((x) => [x.name, x.kmh, x.limit]), [['camera-flash', 88, 60]])
  assert.equal(cams.frame(east(5, 88), { now: 2 }).length, 0, 'the same pass')
  assert.equal(cams.frame({ x: 0, z: 5, h: -Math.PI / 2, speed: 30 }, { now: 60 }).length, 0, 'the other way: not this camera')
  // A camera with no facing or limit measures both ways against the road's limit.
  assert.equal(cams.frame({ x: 505, z: 0, h: -Math.PI / 2, speed: 100 / 3.6 }, { limit: 80, now: 3 })[0].limit, 80)
})

test('the licence: points pile up, a suspension past the threshold, half price paid early, an order if never paid', () => {
  const s = store(), lic = createLicence(s)
  lic.speeding(86, 60, 0) // 3 points, R1000
  assert.equal(lic.points, 3)
  assert.deepEqual(lic.owed(10).map((f) => f.due), [500], 'half price at first')
  assert.deepEqual(lic.owed(DISCOUNT + 1).map((f) => f.due), [1000])
  assert.equal(lic.order(DISCOUNT + ORDER - 1), false)
  assert.equal(lic.order(DISCOUNT + ORDER + 1), true)
  for (let i = 1; i <= 3; i++) lic.speeding(100, 60, i) // summonses: 6 points each
  assert.ok(lic.points > THRESHOLD)
  assert.equal(lic.suspended(5), true)
  // Saved, and read back.
  const again = createLicence(s)
  assert.equal(again.points, lic.points)
  const w = wallet(600)
  assert.deepEqual(again.pay(w, 20), { paid: 500, count: 1 })
  assert.equal(again.owed(20).length, 0)
  // Clean driving takes the points away.
  again.tick(3 + FORGIVE * 30)
  assert.equal(again.points, 0)
})

test('the mapped cameras stand on the pack, beside a road', async () => {
  const rows = JSON.parse(readFileSync(new URL('../public/map/cameras.json', import.meta.url))).cameras
  assert.ok(rows.length >= 10)
  let near = 0
  for (const [x, z] of rows) {
    const city = new City()
    load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
    if (city.nearestRoad(x, z, 40)) near++
  }
  assert.ok(near >= rows.length * 0.8, `${near} of ${rows.length} beside a road`)
})
