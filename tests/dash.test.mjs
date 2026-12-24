import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { position, progress, insideGate, length, rivalTime, rivalAt, record } from '../public/dash.js'
import { City, drive, makeCar, street } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { load } from './tiles.mjs'
const city = new City()
load(city, 7, -46, 1)
test('the car stands on the road during the countdown', () => {
  // makeCar() leaves the height to drive(), which does not run before GO: the camera had none and the screen was black.
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  assert.match(world, /Object\.assign\(car,\s*makeCar\(start\.x,\s*start\.z,\s*start\.h\)\)\n(\s*\/\/.*\n)*\s*car\.y = city\.surface\(/)
})
test('both grid lanes and finish stay on the imported Simmonds Street carriageway', () => {
  for (const lane of [-1.85, 1.85])
    for (let s = 0; s <= length; s += 2) {
      const { x, z } = position(s, lane)
      const road = city.nearestRoad(x, z, 9, (e) => e.name.includes('Simmonds'))
      assert.ok(road && road.d + 1.1 < road.e.width / 2, 'at ' + s + ' m')
      assert.equal(city.inBuilding(x, z), null)
    }
  assert.ok(!insideGate(position(length, 10)))
})
test('stock taxi beats the pace car with a boost and loses without one', () => {
  const start = position(0, -1.85)
  for (const boost of [true, false]) {
    const c = makeCar(start.x, start.z, start.h),
      s = street(spec(stock))
    let ticks = 0
    while (progress(c) < length && ticks++ < 2400)
      drive(c, { gas: 1, boost }, s, { grip: 1, dt: 1 / 120 }, city)
    assert.ok(insideGate(c) && progress(c) >= length)
    assert.equal(ticks / 120 < rivalTime, boost)
  }
  assert.ok(Math.abs(rivalAt(rivalTime).distance - length) < 1e-6)
})
test('Simmonds times persist separately per vehicle', () => {
  const data = new Map(),
    db = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) }
  assert.equal(record(0, 14, db), 14)
  assert.equal(record(0, 16, db), 14)
  assert.equal(record(2, 17, db), 17)
  assert.equal(record(0, 12, db), 12)
})
