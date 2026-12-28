import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { MOST, SEATS } from '../public/taxi.js'
import { createSeats, placesIn } from '../public/taxiseats.js'

const build = { paint: 7, glow: 5, graphics: 1, rims: 0, finish: 0, wing: 0, engine: 0, tyres: 0, boost: 0 }
const taxi = () => buildCar({ ...build, vehicle: 0 }, { detail: 2, hero: true })
const host = (mesh) => ({ mesh, car: { speed: 0, h: 0 }, random: ((n) => () => (n = (n * 16807) % 2147483647) / 2147483647)(7), low: false })
const riders = (n, type = 'plain') => Array.from({ length: n }, () => ({ type }))

test('the taxi has eighteen places to sit, all of them inside it and none on another', () => {
  const car = taxi(), { cabin } = car.userData, places = placesIn(cabin), { width, length } = bodies[0]
  assert.equal(places.length, MOST); assert.equal(cabin.benches.length, 3)
  places.forEach(([x, u], i) => {
    assert.ok(Math.abs(x) + 0.2 < width / 2 && Math.abs(u) < length / 2 - 0.4, 'inside')
    places.slice(i + 1).forEach(([a, b]) => assert.ok(Math.hypot(x - a, u - b) > 0.18, 'nobody on a lap'))
    assert.ok(Math.hypot(x - 0.47, u - cabin.front) > 0.4, 'and nobody on the driver')
  })
  // A taxi that is only traffic cannot be looked into, and has no seats to fill.
  assert.equal(buildCar({ ...build, vehicle: 0 }, { detail: 1 }).userData.cabin, null)
})

test('whoever gets in is seen in a seat, keeps it until he gets out, and the driver goes with the last one', () => {
  const car = taxi(), h = host(car), seats = createSeats(h), load = riders(SEATS), at = new THREE.Matrix4()
  seats.frame(0.016, []); assert.ok(seats.group.parent === car.getObjectByName('chassis')); assert.ok(seats.group.children.every((m) => m.count === 0 && !m.frustumCulled), 'made and compiled before the first load')
  seats.frame(0.016, load.slice(0, 1)); assert.equal(seats.shown.length, 2, 'one behind, one at the wheel')
  seats.frame(0.016, load); assert.equal(seats.shown.length, SEATS + 1); assert.ok(seats.group.children.every((m) => m.count === SEATS + 1))
  const was = seats.shown.map((p) => [p.x, p.z, p.cloth].join()), left = load.filter((_, i) => i !== 2 && i !== 7)
  seats.frame(0.016, left); assert.equal(seats.shown.length, SEATS - 1); for (const p of seats.shown) assert.ok(was.includes([p.x, p.z, p.cloth].join()), 'nobody else has moved')
  seats.frame(0.016, [...left, ...riders(2, 'gogo')]); assert.equal(seats.shown.length, SEATS + 1); assert.equal(new Set(seats.shown.map((p) => [p.x, p.z].join())).size, SEATS + 1)
  seats.frame(0.016, riders(MOST)); assert.equal(seats.shown.length, MOST + 1)
  // Heads stay under the roof and inside the glass, also in a hard corner on the brakes.
  h.car.speed = 25; for (let k = 0; k < 90; k++) { h.car.h += 0.006; h.car.speed -= 0.15; seats.frame(0.016, load) }
  const [bodiesIn] = seats.group.children
  for (let i = 0; i < seats.shown.length; i++) { bodiesIn.getMatrixAt(i, at); const top = new THREE.Vector3(0, 0.8, 0).applyMatrix4(at); assert.ok(top.y < 1.86 && Math.abs(top.x) < 0.95, 'under the roof: ' + top.toArray()) }
  seats.frame(0.016, []); assert.equal(seats.shown.length, 0)
  // Another car, and back into a new taxi.
  h.mesh = buildCar({ ...build, vehicle: 1 }, { detail: 2, hero: true }); seats.frame(0.016, []); assert.ok(seats.group.parent === null, 'nobody rides along in the hatchback')
  h.mesh = taxi(); seats.frame(0.016, load); assert.equal(seats.shown.length, SEATS + 1); assert.ok(seats.group.parent === h.mesh.getObjectByName('chassis'))
  seats.dispose(); assert.ok(seats.group.parent === null)
})
