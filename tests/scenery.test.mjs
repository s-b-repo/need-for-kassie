// Generated scenery: garden walls, tunnel enclosures, landmark heights, trees and people.
// Synthetic data, no map pack needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createFlora, KINDS, CELL, TOP } from '../public/flora.js'
import { createWalkers } from '../public/walkers.js'

// A residential street running east along 100 m north, a side street crossing it at x = 150 m,
// and one house set back on the north side.
const suburb = {
  n: ['Long Street', 'Side Street'],
  r: [
    [6, 0, 0, 65, 2, 0, 60, [0, 1000, 1500, 1000]],
    [6, 0, 0, 65, 2, 0, 60, [1500, 1000, 3000, 1000]],
    [6, 1, 0, 65, 2, 0, 60, [1500, 0, 1500, 1000]],
    [6, 1, 0, 65, 2, 0, 60, [1500, 1000, 1500, 2500]],
  ],
  b: [[45, 0, 0, 1, -1, [500, 1150, 700, 1150, 700, 1300, 500, 1300]]],
}

test('garden walls stand between a street and the houses set back from it, and nowhere else', () => {
  const city = new City()
  const tile = city.add(0, 0, suburb)
  const walls = tile.buildings.filter((b) => b.made === 'wall')
  assert.ok(walls.length >= 1 && walls.length <= 6, `walls: ${walls.length}`)
  for (const w of walls) {
    const north = -w.pts[1]
    // On the house's side of Long Street, beyond the pavement, and well short of the house.
    assert.ok(north > 100 + 3.25 + 2.5 && north < 111, `wall at ${north} m north`)
    assert.ok(w.h >= 1.4 && w.h <= 2.3)
    assert.ok([0, 1, 2].includes(w.look))
    // Clear of the side street.
    for (let i = 0; i < w.pts.length; i += 2) assert.ok(Math.abs(w.pts[i] - 150) > 3.25 + 1.4)
    // Near the house, not along the empty stretch east of the junction.
    assert.ok(w.pts[0] < 110, `wall at x ${w.pts[0]}`)
  }
  // The map's own building comes first and is untouched.
  assert.equal(tile.buildings[0].made, undefined)
  assert.equal(tile.buildings[0].h, 4.5)
  // A wall stops a car until it is knocked down.
  const w = walls[0], mx = (w.pts[0] + w.pts[2]) / 2, mz = (w.pts[1] + w.pts[3]) / 2
  const car = { x: mx, z: mz + 0.9, vx: 0, vz: -8, y: 0 }
  assert.ok(city.collide(car, 1) > 0)
  city.fell(w)
  assert.equal(city.collide({ x: mx, z: mz + 0.9, vx: 0, vz: -8, y: 0 }, 1), 0)
  // Streaming the tile out and back in keeps it down, and builds the same walls.
  city.remove(0, 0)
  const again = city.add(0, 0, suburb).buildings.filter((b) => b.made === 'wall')
  assert.equal(again.length, walls.length)
  assert.equal(again.find((b) => b.key === w.key).down, true)
  // Turned off, nothing is generated.
  const plain = new City()
  plain.scenery = false
  assert.equal(plain.add(0, 0, suburb).buildings.length, 1)
})

test('a road tunnel gets a roof and side walls, left open where another street meets it', () => {
  const city = new City()
  const tile = city.add(0, 0, {
    n: [],
    r: [
      [3, -1, 4, 70, 2, -1, 60, [0, 1000, 1000, 1000]], // tunnel, 100 m
      [6, -1, 0, 60, 2, 0, 60, [500, 0, 500, 1000]], // street meeting it from the south at x = 50
    ],
  })
  const made = tile.buildings.filter((b) => b.made === 'tunnel')
  const roofs = made.filter((b) => b.base > 4), sides = made.filter((b) => b.base === 0)
  assert.equal(roofs.length, 13) // 8 m pieces along 100 m
  for (const r of roofs) assert.ok(r.h > r.base && r.base >= 4.2)
  assert.ok(sides.length >= 20 && sides.length < 26, `sides: ${sides.length}`)
  // No wall across the mouth of the street from the south, and the tunnel itself is open.
  assert.equal(city.collide({ x: 50, z: -95.5, vx: 0, vz: -5, y: 0 }, 1), 0)
  assert.equal(city.collide({ x: 20, z: -100, vx: 10, vz: 0, y: 0 }, 1), 0)
  // Elsewhere the side wall holds.
  assert.ok(city.collide({ x: 20, z: -103.5, vx: 0, vz: -5, y: 0 }, 1) > 0)
  assert.ok(city.collide({ x: 80, z: -96.5, vx: 0, vz: 5, y: 0 }, 1) > 0)
})

test('a listed landmark takes its published height', () => {
  const city = new City()
  city.landmarks = [{ x: 60, z: -122, h: 173, name: 'Test Tower' }]
  const b = city.add(0, 0, suburb).buildings[0]
  assert.equal(b.h, 173)
  assert.equal(b.landmark, 'Test Tower')
})

test('tree cards: one painted atlas, every kind a unit tall and standing on its origin', () => {
  const flora = createFlora()
  assert.equal(flora.kinds.length, KINDS.length)
  const image = flora.material.map.image
  // A row per pool, a slot per species: the side painting (CELL square) over the crown from above (CELL x TOP).
  assert.ok(CELL >= 256 && TOP === CELL / 2)
  const ROW = CELL + TOP
  assert.equal(image.width, CELL * 6)
  assert.equal(image.height, ROW * KINDS.length)
  // Each painting has leaves and clear space around them.
  KINDS.forEach((kind, k) => kind.species.forEach((sp, v) => {
    let solid = 0, top = 0
    for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) if (image.data[4 * ((k * ROW + j) * image.width + v * CELL + i) + 3] > 127) solid++
    for (let j = 0; j < TOP; j++) for (let i = 0; i < CELL; i++) if (image.data[4 * ((k * ROW + CELL + j) * image.width + v * CELL + i) + 3] > 127) top++
    assert.ok(solid / (CELL * CELL) > 0.12 && solid / (CELL * CELL) < 0.8, `${sp.name}: ${solid / (CELL * CELL)}`)
    assert.ok(top / (CELL * TOP) > 0.12 && top / (CELL * TOP) < 0.8, `${sp.name} from above: ${top / (CELL * TOP)}`)
  }))
  for (const k of flora.kinds) {
    k.geometry.computeBoundingBox()
    const box = k.geometry.boundingBox
    assert.equal(box.min.y, 0)
    assert.equal(box.max.y, 1)
    assert.ok(Math.abs(box.min.x + box.max.x) < 1e-6)
    assert.ok(k.height[0] >= 2 && k.height[1] <= 40)
    // The shader reads the pool and whether a vertex is on the canopy card from 'flora'.
    const tag = k.geometry.attributes.flora
    assert.equal(tag.count, k.geometry.attributes.position.count)
    assert.ok([...Array(tag.count).keys()].every((i) => tag.getX(i) === flora.kinds.indexOf(k)))
    assert.equal([...Array(tag.count).keys()].filter((i) => tag.getY(i) === 1).length, 6)
  }
  flora.dispose()
})

test('trees: real Highveld species in every pool, from saplings to old giants, and a wind that moves them', () => {
  const flora = createFlora()
  const names = KINDS.flatMap((k) => k.species.map((s) => s.name))
  for (const want of ['London plane', 'white stinkwood', 'karee', 'wild olive', 'jacaranda', 'bluegum', 'sweet thorn', 'umbrella thorn', 'mountain aloe', 'candelabra tree', 'Highveld cabbage tree', 'common sugarbush'])
    assert.ok(names.includes(want), want)
  for (const kind of KINDS) {
    assert.ok(kind.species.length >= 2 && kind.species.length <= 6, kind.name)
    for (const sp of kind.species) assert.ok(sp.latin && sp.h > 0.3 && sp.h <= 1.2 && sp.wide > 0.2 && sp.crown > 0.4 && sp.crown < 0.95, sp.name)
  }
  // Heights as drawn: a pool's range times each species' share. Aloes stay small, gums tower.
  const span = (name) => { const k = KINDS.find((k) => k.species.some((s) => s.name === name)), s = k.species.find((s) => s.name === name); return k.height.map((h) => h * s.h) }
  assert.ok(span('mountain aloe')[1] < 5 && span('mountain aloe')[0] > 1)
  assert.ok(span('bluegum')[1] > 30 && span('London plane')[1] > 15 && span('karee')[1] < 10)
  // Each tree's species follows from where it stands, about in proportion to how common it is.
  const seen = new Map()
  for (let i = 0; i < 6000; i++) {
    const x = (i % 80) * 13.7 - 500, z = Math.floor(i / 80) * 11.3 - 400
    const s = flora.speciesAt(4, x, z).name
    seen.set(s, (seen.get(s) ?? 0) + 1)
    assert.equal(flora.speciesAt(4, x, z).name, s)
  }
  const total = KINDS[4].species.reduce((a, s) => a + s.weight, 0)
  for (const sp of KINDS[4].species) {
    const share = (seen.get(sp.name) ?? 0) / 6000, want = sp.weight / total
    assert.ok(Math.abs(share - want) < 0.05, `${sp.name}: ${share.toFixed(3)} of the veld trees, ${want.toFixed(3)} wanted`)
  }
  // Wind: a breeze by default, settable to a storm, the shadow pass sharing the sway.
  assert.ok(flora.wind.strength > 0 && flora.wind.strength < 1)
  flora.setWind(2, Math.PI / 2)
  assert.equal(flora.wind.strength, 2)
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '' }
  for (const m of [flora.material, flora.depth]) {
    const s = { ...shader, uniforms: {} }
    m.onBeforeCompile(s)
    assert.ok(s.vertexShader.includes('floraMove') && s.vertexShader.includes('FLORA_SHAPE'))
    assert.equal(s.uniforms.uWind.value, 2)
    assert.ok(Math.abs(s.uniforms.uWindDir.value.x - 1) < 1e-9)
    assert.ok(Number.isFinite(s.uniforms.uWindTime.value))
  }
  const mesh = new THREE.InstancedMesh(flora.kinds[0].geometry, flora.material, 4)
  flora.material.onBeforeRender(null, null, null, mesh.geometry, mesh)
  assert.equal(mesh.customDepthMaterial, flora.depth)
  flora.dispose()
})

test('people keep to the pavements, and a crawling car moves them aside without knocking anyone down', () => {
  const city = new City()
  city.scenery = false
  city.add(0, 0, suburb)
  let seed = 7
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const scene = new THREE.Scene()
  const walkers = createWalkers({ scene, city, ground: () => 0, random, capacity: 40, shadows: false })
  // The car as the game passes it: a place, a heading and a velocity. Its outline is 4.3 × 1.8 m.
  const car = { x: 20, z: -100, h: Math.PI / 2, vx: 1.5, vz: 0 }
  walkers.update(0.016, car, [car])
  assert.ok(walkers.count > 5, `people: ${walkers.count}`)
  // Nobody starts in the carriageway: each is beyond the kerb of the street they walk along.
  for (const p of walkers.people) {
    const onLong = Math.abs(-p.z - 100), onSide = Math.abs(p.x - 150)
    assert.ok(Math.min(onLong, onSide) > 3.25 + 1.2 || Math.max(onLong, onSide) > 3.25 + 1.2)
  }
  // Crawl along the northern pavement, straight through where people walk and stand. Slower than
  // walkers.js's HIT_SPEED a car only shoulders people out of its outline: nobody is left inside it
  // and nobody goes down. (What a faster car does is in walkers.test.mjs.)
  car.z = -(100 + 3.25 + 1.9)
  let aside = 0
  for (let step = 0; step < 6000; step++) {
    car.x += car.vx * 0.016
    if (car.x > 290) car.x = 10
    const before = walkers.people.map((p) => [p, p.x, p.z])
    walkers.update(0.016, car, [car])
    for (const p of walkers.people) {
      const ahead = p.x - car.x, across = p.z - car.z
      assert.ok(Math.abs(ahead) >= 2.15 || Math.abs(across) >= 0.9, `a figure was left inside the car, ${ahead.toFixed(2)} m ahead of its middle and ${across.toFixed(2)} m across`)
      assert.equal(p.state, 'up')
      assert.equal(p.dx + p.dz, 0) // kept for older callers: x and z are where the person is
    }
    for (const [p, x, z] of before) if (Math.abs(x - car.x) < 7 && Math.abs(z - car.z) < 1.7 && Math.abs(p.z - car.z) > Math.abs(z - car.z) + 0.005) aside++
    assert.equal(walkers.hits.length, 0)
    assert.equal(walkers.down, 0)
  }
  assert.ok(aside > 20, `people stepped or were moved aside ${aside} times`)
  assert.equal(walkers.knocked, 0)
  assert.equal(scene.children.length, 1)
  walkers.dispose()
  assert.equal(scene.children.length, 0)
})
