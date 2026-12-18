// Sparks where metal scrapes metal (public/sparks.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createSparks, LIFE } from '../public/sparks.js'

const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

test('a scrape throws sparks back from the car, which fall and die within their life', () => {
  const scene = new THREE.Scene(), sparks = createSparks(scene, { random: seeded() })
  assert.ok(scene.getObjectByName('sparks'))
  assert.equal(sparks.emit(0, 0.5, 0, 0, -10, 0), 0, 'no scrape, no sparks')
  // The car drives north (−z): the sparks go south.
  const n = sparks.emit(0, 0.5, 0, 0, -10, 1)
  assert.ok(n >= 12)
  sparks.frame(1 / 60)
  assert.equal(sparks.count, n)
  const p = sparks.mesh.geometry.attributes.position
  let south = 0
  for (let i = 0; i < n; i++) south += p.getZ(i * 2)
  assert.ok(south / n > 0, 'streaming back from the way the car goes')
  assert.equal(sparks.mesh.geometry.drawRange.count, n * 2)
  for (let t = 0; t < LIFE[1] + 0.1; t += 1 / 60) sparks.frame(1 / 60)
  assert.equal(sparks.count, 0)
  assert.equal(sparks.mesh.visible, false)
})

test('harder scrapes throw more; the ring never holds more than its capacity', () => {
  const sparks = createSparks(null, { capacity: 64, random: seeded(3) })
  assert.ok(sparks.emit(0, 0, 0, 1, 0, 1) > sparks.emit(0, 0, 0, 1, 0, 0.1))
  for (let i = 0; i < 20; i++) sparks.emit(0, 0, 0, 1, 0, 1)
  sparks.frame(0.01)
  assert.ok(sparks.count <= 64)
  // Nothing is ever placed outside the arrays, and bad input is ignored.
  assert.equal(sparks.emit(NaN, 0, 0, 1, 0, 1), 0)
  assert.ok(sparks.mesh.geometry.attributes.position.array.every(Number.isFinite))
  sparks.dispose()
})

test('sparks fall under gravity and skip off the road once', () => {
  const sparks = createSparks(null, { capacity: 8, random: () => 0.5 })
  sparks.emit(0, 1, 0, 1, 0, 1)
  const p = sparks.mesh.geometry.attributes.position
  sparks.frame(0.05)
  const y0 = p.getY(0)
  for (let i = 0; i < 6; i++) sparks.frame(0.05)
  assert.ok(sparks.count === 0 || p.getY(0) >= 1 - 0.35 - 1e-6, 'never below the road')
  assert.ok(y0 > 1 || p.getY(0) < y0)
})
