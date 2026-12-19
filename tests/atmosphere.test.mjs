// The physical sky (public/atmosphere.js): the frame that puts the game's axes on the Earth, and the
// small helpers. The GPU tables themselves are checked in the browser.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { worldToECEF, horizonDirections, normalise, JOBURG } from '../public/atmosphere.js'
import { Ellipsoid, Geodetic, radians } from '../public/vendor-render.js'

test('the game frame sits on Johannesburg, x east, y up, z south', () => {
  const m = worldToECEF(JOBURG)
  const origin = new THREE.Vector3().applyMatrix4(m)
  const back = new Geodetic().setFromECEF(origin)
  assert.ok(Math.abs(back.latitude - radians(JOBURG.lat)) < 1e-9)
  assert.ok(Math.abs(back.longitude - radians(JOBURG.lon)) < 1e-9)
  assert.ok(Math.abs(back.height - JOBURG.height) < 0.01)
  const step = (x, y, z) => new Geodetic().setFromECEF(new THREE.Vector3(x, y, z).applyMatrix4(m))
  // 1 km along each game axis.
  const east = step(1000, 0, 0), south = step(0, 0, 1000), up = step(0, 1000, 0)
  assert.ok(east.longitude > back.longitude && Math.abs(east.latitude - back.latitude) < 1e-6, 'x is east')
  assert.ok(south.latitude < back.latitude && Math.abs(south.longitude - back.longitude) < 1e-6, 'z is south')
  assert.ok(Math.abs(up.height - JOBURG.height - 1000) < 0.5, 'y is up')
  // The game's up is the ellipsoid's surface normal there.
  const normal = Ellipsoid.WGS84.getSurfaceNormal(origin)
  const gameUp = new THREE.Vector3(0, 1, 0).transformDirection(m)
  assert.ok(gameUp.dot(normal) > 0.999999)
})

test('the horizon is sampled all round, a little above it', () => {
  const dirs = horizonDirections()
  assert.equal(dirs.length, 24)
  for (const d of dirs) {
    assert.ok(Math.abs(d.length() - 1) < 1e-9)
    assert.ok(Math.abs(Math.asin(d.y) - radians(3)) < 1e-9)
  }
  const sum = dirs.reduce((s, d) => s.add(d), new THREE.Vector3())
  assert.ok(Math.hypot(sum.x, sum.z) < 1e-9, 'evenly spread')
})

test('normalise puts the brightest channel at 1', () => {
  assert.deepEqual(normalise(new THREE.Color(2, 1, 0.5)).toArray(), [1, 0.5, 0.25])
  assert.deepEqual(normalise(new THREE.Color(0, 0, 0)).toArray(), [0, 0, 0])
  assert.deepEqual(normalise(new THREE.Color(0.2, 0.1, 0.05)).toArray().map((v) => +v.toFixed(6)), [1, 0.5, 0.25])
})
