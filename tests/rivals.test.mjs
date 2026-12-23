// Rival drivers for open-world races (public/rivals.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rivals, CREWS } from '../public/rivals.js'
import { buildCar } from '../public/cars3d.js'
import { valid, drivable, paints } from '../public/model.js'
import { paths } from '../public/crime.js'

test('the same seed gives the same field, another seed another', () => {
  assert.deepEqual(rivals(6, 42), rivals(6, 42))
  assert.notDeepEqual(rivals(6, 42), rivals(6, 43))
  assert.deepEqual(rivals(6, 42, { level: 1 }), rivals(6, 42, { level: 1 }))
})

test('every rival drives a valid player car of its crew, in its crew colours', () => {
  for (let seed = 1; seed <= 40; seed++)
    for (const r of rivals(7, seed, { level: (seed % 5) / 4 })) {
      const crew = CREWS.find((c) => c.name === r.crew)
      assert.ok(crew, r.crew)
      assert.ok(valid(r.build) && drivable.includes(r.body) && r.build.vehicle === r.body)
      const level = (seed % 5) / 4, can = level >= 0.6 ? [...crew.bodies, ...(crew.rich ?? [])] : crew.bodies
      assert.ok(can.includes(r.body) && crew.paint.includes(r.build.paint))
      assert.equal(r.paint, paints[r.build.paint])
      for (const [k, options] of Object.entries(crew.looks)) assert.ok(r.build[k] === 0 || options.includes(r.build[k]), `${r.crew} ${k}`)
    }
})

test('names are distinct in a field, and a field of five has all five crews', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const field = rivals(5, seed)
    assert.equal(new Set(field.map((r) => r.name)).size, 5)
    assert.equal(new Set(field.map((r) => r.crew)).size, 5)
  }
  assert.equal(new Set(rivals(12, 3).map((r) => r.name)).size, 12)
})

test('the later cars race: the saloon and hot hatch at any level, the V8 and supercar only high up', () => {
  const seen = (level) => new Set([...Array(60)].flatMap((_, i) => rivals(6, i + 1, { level }).map((r) => r.body)))
  const low = seen(0.25), high = seen(1)
  assert.ok(low.has(9) && low.has(10) && !low.has(11) && !low.has(12))
  assert.ok(high.has(11) && high.has(12))
})

test('a higher level fits stronger parts', () => {
  const sum = (level) => [...Array(30)].reduce((s, _, i) => s + rivals(6, i + 1, { level }).reduce((t, r) => t + r.build.engine + r.build.tyres + r.build.wing, 0), 0)
  assert.ok(sum(1) > sum(0))
})

test('racing crews are not the crime crews', () => {
  const crime = Object.values(paths).map((p) => p.crew)
  for (const c of CREWS) assert.ok(!crime.includes(c.name), c.name)
})

test('buildCar draws every rival as a hero car within the player car budget', () => {
  for (const r of rivals(10, 7, { level: 1 })) {
    const car = buildCar(r.build, { detail: 2 })
    let triangles = 0, draws = 0
    car.traverse((o) => {
      if (!o.isMesh) return
      draws++
      triangles += (o.geometry.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1)
    })
    // A rival is a hero car (detail 2) like the player's: the same 8,000 limit as tests/carParts (18 December).
    assert.ok(triangles <= 15000 && draws <= 8, `${r.name}: ${triangles} triangles, ${draws} draws`)
    car.traverse((o) => o.geometry?.dispose())
  }
})
