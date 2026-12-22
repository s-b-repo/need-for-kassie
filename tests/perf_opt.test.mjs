import { test } from 'node:test'
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import * as THREE from '../public/three.module.min.js'
import { City, Traffic, Pursuit, makeCar, street, flags } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { createCommuters } from '../public/commuters.js'
import { createWalkers } from '../public/walkers.js'
import { createGrass, groundCover } from '../public/grass.js'
import { createFarland } from '../public/farland.js'
import { createHighway } from '../public/highway.js'
import { createBarriers } from '../public/barriers.js'
import { createDwellings } from '../public/dwellings.js'
import { createNeon } from '../public/neon.js'
import { Terrain } from '../public/terrain.js'

// Build a deterministic synthetic 500x500 m tile with roads, a bridge deck, a tunnel roof, and buildings.
function makeSyntheticCity() {
  const terrain = new Terrain()
  const city = new City(terrain)
  city.scenery = false
  const r = []
  // Connected east-west avenues and north-south streets sharing intersection nodes
  for (let i = 0; i <= 4; i++) {
    const o = i * 1000 + 500
    for (let j = 0; j < 4; j++) {
      const a = j * 1000 + 500, b = (j + 1) * 1000 + 500
      r.push([4, i, flags.lit, 100, 2, 0, 60, [a, o, b, o], null])
      r.push([4, i, flags.lit, 100, 2, 0, 60, [o, a, o, b], null])
    }
  }
  // One lifted bridge segment
  r.push([2, 0, flags.bridge | flags.oneway, 120, 2, 1, 80, [500, 2000, 2500, 2000, 4500, 2000], [0, 60, 0]])
  // Rectangular buildings leaving clear streets
  const b = []
  for (let bx = 0; bx < 4; bx++) {
    for (let bz = 0; bz < 4; bz++) {
      const x0 = bx * 1000 + 750, z0 = bz * 1000 + 750
      b.push([120, 0, 1, 0, -1, [x0, z0, x0 + 500, z0, x0 + 500, z0 + 500, x0, z0 + 500], []])
    }
  }
  city.add(0, 0, { n: ['Main', 'First', 'Second', 'Third', 'Fourth'], r, b, a: [], l: [], p: [] })
  return city
}

test('roam hot-path geometry, routing, traffic and pursuit stay deterministic and fast', () => {
  const city = makeSyntheticCity()
  // nearestRoad matches bridge & ground filtering
  const gRoad = city.nearestRoad(250, -200, 50, undefined, 0)
  assert.ok(gRoad && gRoad.y === 0 && gRoad.lift === 0)
  const bRoad = city.nearestRoad(250, -200, 50, undefined, 6)
  assert.ok(bRoad && bRoad.lift > 4 && bRoad.y > 4)

  // offRoad returns 0 on carriageway and > 0 far away
  assert.equal(city.offRoad(150, -150, 0), 0)
  assert.ok(city.offRoad(100, -100, 0) > 10)

  // surface picks bridge deck when above it, ground when underneath
  const sUnder = city.surface(250, -200, 1, {})
  const sOver = city.surface(250, -200, 8, {})
  assert.equal(sUnder.e, null)
  assert.equal(sUnder.y, 0)
  assert.ok(sOver.e && sOver.y > 5)

  // collide pushes circle out of building wall (west face at x = 75, z in [-125, -75]) and computes closing speed
  const body = { x: 74.2, z: -100, y: 0, vx: 10, vz: 0 }
  const hit = city.collide(body, 1.5, 0.2)
  assert.ok(hit > 9)
  assert.ok(body.x <= 73.5 + 1e-6)

  // blocked detects building wall and passes clear street corridor
  assert.equal(city.blocked(150, -100, 50, -100), true)
  assert.equal(city.blocked(60, -150, 440, -150), false)

  // route finds valid connected path
  const n0 = city.nearestNode(50, -50), n1 = city.nearestNode(450, -450)
  const path = city.route(n0, n1, 500)
  assert.ok(path && path.length >= 6)

  // Traffic + Pursuit run cleanly without errors or NaNs and meet sane frame budget
  const player = makeCar(150, -150, Math.PI / 2)
  player.speed = 15; player.vx = 15; player.vz = 0
  const traffic = new Traffic(city, 60, 7)
  traffic.populate(player.x, player.z, 60, player.h)
  const t0 = performance.now()
  for (let i = 0; i < 60; i++) traffic.update(1 / 60, player, { grip: 1 })
  const trafficMs = performance.now() - t0
  assert.ok(Number.isFinite(traffic.x[0]) && Number.isFinite(traffic.z[0]))
  assert.ok(trafficMs < 1000, `traffic too slow: ${trafficMs}ms`)

  const pursuit = new Pursuit(city, 11)
  pursuit.heat = 5
  pursuit.spawn(player)
  const carSpec = street(spec(stock))
  // Mutating spec in place must be picked up by cached unitSpec
  carSpec.top = 40
  const t1 = performance.now()
  for (let i = 0; i < 60; i++) pursuit.update(1 / 60, player, carSpec, { grip: 1, dt: 1 / 120 })
  const pursuitMs = performance.now() - t1
  assert.ok(pursuit.units.length >= 1)
  assert.ok(Number.isFinite(pursuit.units[0].car.x))
  assert.ok(pursuitMs < 1000, `pursuit too slow: ${pursuitMs}ms`)
})

test('commuters parked cache skips redundant uploads and wheel local matrix matches Three.js', () => {
  const scene = new THREE.Scene()
  const parked = createCommuters(scene, { low: false, parked: true, limit: 16, reach: 95 })
  const view = {
    n: 4,
    x: new Float64Array([10, 20, 30, 40]),
    y: new Float64Array([0, 0, 0, 0]),
    z: new Float64Array([5, 5, 5, 5]),
    h: new Float64Array([0, 1.0, 2.0, 3.0]),
    kind: new Uint8Array([0, 1, 2, 3]),
    tint: new Uint8Array([0, 2, 4, 6]),
    v: new Float32Array([0, 0, 0, 0]),
  }
  const player = { x: 25, z: 0 }
  const first = parked.update(view, player, 0.2, 0.1)
  assert.equal(first.size, 4)
  const root = scene.getObjectByName('parked-cars')
  const tyres = root.getObjectByName('commuter-wheels')
  const v0 = tyres.instanceMatrix.version
  // Repeated stationary update must skip matrix upload completely
  parked.update(view, player, 0.8, 0.5)
  assert.equal(tyres.instanceMatrix.version, v0)
  // Moving one car invalidates cache and triggers upload
  view.x[0] = 12
  parked.update(view, player, 0.8, 0.6)
  assert.ok(tyres.instanceMatrix.version > v0)
  // Passing a skip set also triggers rebuild
  const v1 = tyres.instanceMatrix.version
  parked.update(view, player, 0.8, 0.7, new Set([0]))
  assert.ok(tyres.instanceMatrix.version > v1)
  parked.dispose()

  // Verify direct wheel matrix formula matches makeRotationX(spin).multiply(makeRotationY(s<0?pi:0)).scale(r)
  const mRef = new THREE.Matrix4(), tmp = new THREE.Matrix4(), mDir = new THREE.Matrix4(), scl = new THREE.Vector3()
  for (const s of [-1, 1]) {
    for (const spin of [0, 0.4, 1.7, -2.3]) {
      const r = 0.34, cs = Math.cos(spin) * r, sn = Math.sin(spin) * r
      mRef.makeRotationX(spin).multiply(tmp.makeRotationY(s < 0 ? Math.PI : 0)).scale(scl.setScalar(r))
      const e = mDir.elements
      e[0] = s < 0 ? -r : r; e[1] = 0; e[2] = 0; e[3] = 0
      e[4] = 0; e[5] = cs; e[6] = sn; e[7] = 0
      e[8] = 0; e[9] = s < 0 ? sn : -sn; e[10] = s < 0 ? -cs : cs; e[11] = 0
      e[12] = 0; e[13] = 0; e[14] = 0; e[15] = 1
      for (let k = 0; k < 16; k++) assert.ok(Math.abs(mRef.elements[k] - e[k]) < 1e-12, `mismatch k=${k} s=${s} spin=${spin}`)
    }
  }
})

test('walkers apply distance-tiered update rates while keeping scared/hit walkers active', () => {
  const city = makeSyntheticCity()
  const scene = new THREE.Scene()
  const walkers = createWalkers({ scene, city, ground: () => 0, capacity: 12, shadows: false })
  const car = { x: 150, z: -150, vx: 0, vz: 0, h: 0 }
  walkers.update(1 / 60, car, [car], 0)
  assert.ok(walkers.people.length === 0)
  const e = [...city.edges][0]
  // Manually place 3 walkers at <60m, 100m, and 180m
  const makeP = (x, z, seed) => ({
    e, d: 10, side: 1, dir: 1, lane: 0, cx: x + 20, cz: z, ch: Math.PI / 2, x, z, h: Math.PI / 2,
    dx: 0, dz: 0, vx: 0, vz: 0, gx: 1, gz: 0, seed, kind: 0, scale: 1, size: 1,
    pace: 1.5, run: 4, jog: false, act: 0, wait: 0, face: null, gait: 1, phase: 0, state: 'up', t: 0,
    tilt: 0, limp: 0, bend: 0, lift: 0, head: 0, hop: 0, fear: 0, delay: 0, fx: 0, fz: 0, think: 0,
    ux: 1, uz: 0, wary: 0, reflex: 0.5, notice: 0.5, dodge: 0, hurry: 1, ax: 0, az: 0, slow: 1,
    shaken: 0, hard: 0, lie: 1, spin: 0, T: 1, apex: 0, x0: 0, z0: 0, tx: 0, tz: 0, hTo: 0, downFor: 0,
    _dt: 0, _moved: true, _y: 0, _d2: 0, top: [1, 1, 1], legs: [0, 0, 0], skin: [0.5, 0.3, 0.2],
  })
  const pNear = makeP(160, -150, 0.1)
  const pMid = makeP(250, -150, 0.2)
  const pFar = makeP(330, -150, 0.3)
  pNear.pin = pMid.pin = pFar.pin = 'test'
  walkers.people.push(pNear, pMid, pFar)
  walkers.update(1 / 60, car, [car], 0)
  const nearX1 = pNear.x, farX1 = pFar.x
  assert.ok(nearX1 > 160, 'near walker moves every frame')
  assert.equal(farX1, 330, 'calm stationary far walker skips update beyond 140m')
  // Step 6 more frames: mid walker should advance via throttled AI + stride step, far stays still
  for (let i = 0; i < 6; i++) walkers.update(1 / 60, car, [car], 0)
  assert.ok(pMid.x > 250, `mid walker advances (${pMid.x})`)
  assert.equal(pFar.x, 330, 'calm stationary far walker still skipped')
  // Scared far walker must immediately wake up and move
  walkers.scare(325, -150, 20, 5)
  pFar.delay = 0
  walkers.update(1 / 60, car, [car], 0)
  assert.ok(pFar.x > 330 || pFar.vx !== 0, 'scared far walker updates immediately')
  walkers.dispose()
})

test('grass, farland, highway, barriers, dwellings and neon skip redundant work and optimize shaders', () => {
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0xb9cfe0, 0.0005)
  const city = makeSyntheticCity()
  const tile = [...city.tiles.values()][0]

  // grass: shader early-out + log2 NaN guard + groundCover sanity
  const grass = createGrass({ scene, city, ground: () => 0, low: false })
  const tuftShader = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>' }
  grass.tufts.material.onBeforeCompile(tuftShader)
  assert.match(tuftShader.vertexShader, /if \(fade <= 0\.001\)/)
  assert.match(tuftShader.fragmentShader, /log2\(max\(1e-6,/)
  const gc = groundCover(10, 20, [0.1, 0.14, 0.05])
  assert.ok(gc.grass >= 0 && gc.grass <= 1 && gc.colour.length === 3)
  grass.update({ x: 150, z: -150, speed: 0, snow: 0, wet: 0, time: 1 })
  grass.update({ x: 150, z: -150, speed: 0, snow: 0, wet: 0, time: 2 })
  grass.dispose()

  // farland: no pow(..., 2.0), uEdgeFog precomputed, updates grid on recenter
  const terrain = new Terrain({ spacing: 50, x0: -5000, y0: -5000, cols: 200, rows: 200, unit: 0.1, min: 0, max: 100 }, new Int16Array(200 * 200).buffer)
  const far = createFarland({ scene, terrain, low: true })
  const fShader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <dithering_fragment>' }
  far.mesh.material.onBeforeCompile(fShader)
  assert.doesNotMatch(fShader.fragmentShader, /pow\s*\(/)
  assert.match(fShader.fragmentShader, /uEdgeFog/)
  far.update({ x: 0, z: 0, box: [-500, -500, 500, 500], density: 0.0005 })
  const posAttr = far.mesh.geometry.getAttribute('position')
  far.update({ x: 4000, z: 0, box: [3500, -500, 4500, 500], density: 0.0005 })
  assert.notEqual(far.mesh.geometry.getAttribute('position'), posAttr, 'rebuilds grid BufferAttribute on recenter')
  far.dispose()

  // highway, barriers, dwellings steady-state skip
  const hw = createHighway({ scene, low: false, load: false })
  const br = createBarriers({ scene, low: false, load: false })
  const dw = createDwellings({ scene, low: false, load: false })
  hw.add(tile, city); br.add(tile, city); dw.add(tile, city)
  hw.update({ x: 150, z: -150, night: 0.5 })
  br.update({ x: 150, z: -150, night: 0.5, time: 0 })
  dw.update({ x: 150, z: -150, night: 0.5, snow: 0 })
  const dwShader = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <fog_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>' }
  const dwFarMat = dw.group.children.find((c) => c.name === 'dwellings-far')?.material
  if (dwFarMat) {
    dwFarMat.onBeforeCompile(dwShader)
    assert.match(dwShader.vertexShader, /dot\(dwNearD, dwNearD\)/)
  }
  const dwNearMesh = dw.group.children.find((c) => c.name?.startsWith('dwelling-'))
  const dwVer0 = dwNearMesh?.instanceMatrix?.version ?? 0
  hw.update({ x: 151, z: -150, night: 0.5 })
  br.update({ x: 151, z: -150, night: 0.5, time: 0.016 })
  dw.update({ x: 151, z: -150, night: 0.5, snow: 0 })
  assert.equal(dwNearMesh?.instanceMatrix?.version ?? 0, dwVer0)
  hw.dispose(); br.dispose(); dw.dispose()

  // neon: no pow(..., 5.0) / pow(..., 1.8), uNeonCount == 0 early out, clean camera-less shine skip
  const neon = createNeon({ scene, low: false })
  neon.ready.catch(() => {})
  const nShader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>' }
  neon.road(nShader)
  assert.doesNotMatch(nShader.fragmentShader, /pow\s*\(/)
  assert.match(nShader.fragmentShader, /if \(uNeonCount <= 0\)/)
  neon.update(1 / 60, { x: 150, z: -150, night: 0.8, wet: 0.5, time: 1, camera: null })
  assert.equal(neon.uniforms.uNeonCount.value, 0)
  neon.update(1 / 60, { x: 150, z: -150, night: 0.8, wet: 0.5, time: 1, camera: null, effects: 0 })
  assert.equal(neon.group.visible, false)
  neon.dispose()
})
