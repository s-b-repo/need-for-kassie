// Neon signs and street furniture (public/neon.js) and the Blender-made files they are drawn from.
// Synthetic streets, no map pack, no GPU.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createNeon, plan, PROPS, LIGHTS, KINDS } from '../public/neon.js'

const assets = new URL('../public/assets/', import.meta.url)
const meta = JSON.parse(readFileSync(new URL('neon-props.json', assets)))
const bin = readFileSync(new URL('neon-props.bin', assets))

// A main road running east along 100 m north with a cross street at x = 250 m, eight ten-storey
// blocks on each side of it, a house, and a tower in a back yard that no street reaches.
const block = (x, y, w, d, h) => [h * 10, 0, 0, 5, -1, [x, y, x + w, y, x + w, y + d, x, y + d].map((v) => v * 10)]
const town = {
  n: ['Main Road', 'Cross Street'],
  r: [
    [3, 0, 0, 100, 2, 0, 60, [0, 1000, 2500, 1000]],
    [3, 0, 0, 100, 2, 0, 60, [2500, 1000, 5000, 1000]],
    [5, 1, 0, 80, 2, 0, 60, [2500, 0, 2500, 1000]],
    [5, 1, 0, 80, 2, 0, 60, [2500, 1000, 2500, 5000]],
  ],
  b: [
    ...[10, 60, 110, 160, 290, 340, 390, 440].flatMap((x) => [block(x, 110, 40, 30, 32), block(x, 60, 40, 30, 32)]),
    block(20, 160, 9, 8, 3.5),
    block(100, 330, 40, 40, 40),
  ],
}
function dress(city, tile, density = 1) {
  const it = plan(tile, city, city.terrain, meta.signs, density)
  let step, steps = 0
  do { step = it.next(); steps++ } while (!step.done)
  return { ...step.value, steps }
}
const count = (out) => Object.values(out.items).reduce((n, l) => n + l.length, 0)

test('the asset files hold every prop the game draws, within a small triangle budget', () => {
  assert.deepEqual(meta.kinds, KINDS)
  assert.equal(meta.signs.length, meta.atlas.columns * meta.atlas.rows)
  const names = meta.props.map((p) => p.name)
  for (const name in PROPS) if (!PROPS[name].far && !name.endsWith('Far') && name !== 'strip') assert.ok(names.includes(name), name)
  let triangles = 0
  for (const p of meta.props) {
    triangles += p.triangles
    assert.ok(p.triangles <= 1000, `${p.name}: ${p.triangles} triangles`)
    assert.equal(p.position[1], p.vertices * 3)
    assert.equal(p.normal[1], p.vertices * 3)
    assert.equal(p.colour[1], p.vertices * 4)
    assert.equal(p.uv[1], p.vertices * 2)
    assert.equal(p.index[1], p.triangles * 3)
    assert.equal(p.position[0] % 4, 0)
    assert.equal(p.uv[0] % 4, 0)
    assert.ok(p.index[0] + p.index[1] * 2 <= bin.length)
    // Every corner names a vertex, every face kind is one the shader knows, and nothing is below
    // the wall plane it is bolted to.
    const index = new Uint16Array(bin.buffer, bin.byteOffset + p.index[0], p.index[1])
    assert.ok(index.every((i) => i < p.vertices))
    const colour = new Uint8Array(bin.buffer, bin.byteOffset + p.colour[0], p.colour[1])
    for (let i = 3; i < colour.length; i += 4) assert.ok(Math.round((colour[i] / 255) * 7) < KINDS.length)
    if (p.mount === 'wall') assert.ok(p.min[2] > -0.05, `${p.name} goes ${p.min[2]} m into the wall`)
    else assert.ok(p.min[1] > -0.05, `${p.name} goes ${p.min[1]} m into the ground`)
  }
  assert.ok(triangles < 4500, `${triangles} triangles in all`)
})

test('signs hang on walls that face a street, clear of the carriageway and of where people walk', () => {
  const city = new City()
  const tile = city.add(0, 0, town)
  const out = dress(city, tile)
  assert.ok(out.items.board.length >= 8, `boards: ${out.items.board.length}`)
  assert.ok(out.items.blade.length >= 2, `blades: ${out.items.blade.length}`)
  assert.ok(out.items.strip.length >= 2)
  assert.ok(out.lights.length >= 8)
  assert.ok(out.items.bay.length > 20)
  for (const bay of out.items.bay) {
    assert.ok(bay.tile[0] >= 0 && bay.tile[0] < 4)
    assert.ok(bay.tile[1] >= 0 && bay.tile[1] < 2)
    assert.ok(Math.abs(bay.m[13] - city.terrain.height(bay.x, bay.z)) < 0.1)
  }
  // Spread over many small steps, so a frame is never held up.
  assert.ok(out.steps > tile.buildings.length / 3)
  for (const name of ['board', 'blade', 'screen', 'arrow', 'vending']) {
    for (const it of out.items[name]) {
      const m = it.m, nx = m[8] / Math.hypot(m[8], m[10]), nz = m[10] / Math.hypot(m[8], m[10])
      assert.ok(it.b && !it.b.made && it.b.h >= 4.2, 'on a real building, not a house wall')
      assert.notEqual(it.b, tile.buildings.find((b) => b.h === 40), 'the tower no street reaches stays bare')
      // Out from the wall is towards a street.
      const road = city.nearestRoad(it.x + nx * 5, it.z + nz * 5, 24)
      assert.ok(road && (road.x - it.x) * nx + (road.z - it.z) * nz > 2, `${name} faces away from the street`)
      assert.equal(city.inBuilding(it.x + nx * 1.3, it.z + nz * 1.3) ?? it.b, it.b)
      // Upright, right-handed, uniform.
      assert.ok(Math.abs(m[5] - Math.hypot(m[0], m[2])) < 1e-6 && m[0] * m[10] - m[2] * m[8] > 0)
      if (name === 'vending') assert.ok(city.offRoad(it.x + nx * 0.9, it.z + nz * 0.9) > 2.5, 'vending machine in the walkway')
      else assert.ok(m[13] >= it.b.g + 4.4, `${name} hangs ${m[13] - it.b.g} m up, over heads and the painted shop sign`)
      assert.ok(m[13] <= it.b.g + it.b.h + 0.5)
      assert.ok(it.tile[0] < meta.atlas.columns && it.tile[1] < meta.atlas.rows)
    }
  }
  for (const it of out.items.pylon) {
    assert.ok(city.offRoad(it.x, it.z) > 3.6)
    assert.equal(city.inBuilding(it.x, it.z), null)
  }
  for (const l of out.lights) assert.ok(l.hue.every((v) => v >= 0 && v < 4) && l.size > 0)
  // The same streets are always dressed the same way.
  assert.deepEqual(JSON.stringify(dress(city, tile).items.board.map((b) => b.m)), JSON.stringify(out.items.board.map((b) => b.m)))
})

test('a suburb gets a sign here and there, a town centre many, and density thins them', () => {
  const city = new City()
  const full = dress(city, city.add(0, 0, town))
  const thin = dress(city, city.tiles.get('0_0'), 0.3)
  assert.ok(thin.items.board.length < full.items.board.length)
  const quiet = new City()
  const houses = { n: ['Long Street'], r: [[6, 0, 0, 65, 2, 0, 60, [0, 1000, 5000, 1000]]], b: Array.from({ length: 30 }, (_, i) => block(10 + i * 16, 112, 11, 9, 3.6)) }
  const out = dress(quiet, quiet.add(0, 0, houses))
  assert.equal(count(out), 0, 'houses carry no neon')
  assert.equal(out.items.pylon.length + out.items.screen.length, 0)
})

test('the scene object fills, follows the player, goes dark with effects off and lets go of tiles', async () => {
  const real = globalThis.fetch
  globalThis.fetch = async (url) => {
    const data = readFileSync(new URL(String(url).split('?')[0]))
    return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }
  }
  try {
    const scene = new THREE.Scene()
    const neon = createNeon({ scene })
    assert.equal(await neon.ready, true)
    const city = new City()
    const tile = city.add(0, 0, town)
    for (const _ of neon.furnish(tile, city, city.terrain)) {}
    const camera = new THREE.PerspectiveCamera()
    camera.position.set(200, 1.5, -100)
    camera.lookAt(260, 1.5, -100)
    camera.updateMatrixWorld()
    const state = { x: 200, z: -100, night: 1, wet: 1, time: 3, camera, effects: 2 }
    neon.update(0.016, state)
    const lit = neon.stats()
    assert.ok(lit.props > 10 && lit.draws <= 26, JSON.stringify(lit))
    assert.ok(lit.triangles < 120000)
    assert.ok(scene.getObjectByName('neon-awning').count > 0)
    assert.ok(scene.getObjectByName('neon-downpipe').count > 0)
    assert.equal(neon.uniforms.uNeonOn.value, 1)
    assert.ok(neon.uniforms.uNeonCount.value > 0 && neon.uniforms.uNeonCount.value <= LIGHTS)
    assert.ok(neon.uniforms.uNeonHue.value[0].length() > 0)
    assert.ok(scene.getObjectByName('neon-board').count > 0)
    // By day the tubes are off but for a trace. In rain they come on.
    neon.update(0.016, { ...state, night: 0, wet: 0 })
    assert.ok(neon.uniforms.uNeonOn.value <= 0.1)
    neon.update(0.016, { ...state, night: 0, wet: 1 })
    assert.ok(neon.uniforms.uNeonOn.value > 0.4)
    // A building knocked down takes its signs with it.
    const before = scene.getObjectByName('neon-board').count + scene.getObjectByName('neon-boardFar').count
    for (const b of tile.buildings) b.down = true
    neon.update(1, state)
    assert.ok(scene.getObjectByName('neon-board').count + scene.getObjectByName('neon-boardFar').count < before)
    for (const name of ['awning', 'downpipe', 'bin', 'balcony', 'hvac', 'bulkhead', 'dish', 'stall', 'tank'])
      assert.equal(scene.getObjectByName('neon-' + name).count, 0)
    for (const b of tile.buildings) b.down = false
    // A car ploughing along the pavement breaks what it can reach, once, and nothing overhead.
    neon.update(1, state)
    const standing = neon.stats()
    const broken = neon.strike(250, -250, 400, 0)
    assert.ok(broken.length > 3, 'something in reach broke')
    assert.ok(broken.every((h) => h.y <= 3.4 && h.y >= -2 && h.tint.length === 3 && typeof h.prop === 'string'))
    assert.ok(!broken.some((h) => ['pylon', 'tank', 'balcony', 'roofboard', 'roofkit', 'hvac', 'bulkhead', 'downpipe'].includes(h.prop)))
    assert.deepEqual(neon.strike(250, -250, 400, 0), [])
    assert.deepEqual(neon.strike(250, -250, 400, 500), [], 'nothing in reach from far above')
    neon.update(1, state)
    assert.ok(neon.stats().props < standing.props && neon.stats().props > 0)
    assert.ok(neon.stats().draws <= standing.draws)
    // Streaming the tile out and in again puts the street back.
    neon.clear(tile)
    for (const _ of neon.furnish(tile, city, city.terrain)) {}
    neon.update(1, state)
    assert.equal(neon.stats().props, standing.props)
    // Effects off: nothing drawn, no light cast.
    neon.update(0.016, { ...state, effects: 0 })
    assert.equal(scene.getObjectByName('neon').visible, false)
    assert.equal(neon.uniforms.uNeonCount.value, 0)
    neon.update(1, state)
    neon.clear(tile)
    neon.update(1, state)
    assert.equal(neon.stats().props, 0)
    neon.dispose()
    assert.equal(scene.getObjectByName('neon'), undefined)
  } finally {
    globalThis.fetch = real
  }
})

test('the road hook adds the light to a host shader once and agrees with it about puddles', async () => {
  const neon = createNeon({ scene: null })
  const chunks = '#include <common>\nvoid main() {\n#include <color_fragment>\nPOOL\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n}'
  const shader = (pool) => ({ uniforms: {}, vertexShader: '#include <common>\nvoid main() {\n#include <project_vertex>\n}', fragmentShader: chunks.replace('POOL', pool) })
  // Low quality or no scene: the hook leaves the shader alone.
  const plain = shader('')
  assert.equal(neon.road(plain).fragmentShader, chunks.replace('POOL', ''))
  const real = globalThis.fetch
  globalThis.fetch = async () => ({ ok: false, status: 404 })
  const error = console.error
  console.error = () => {}
  try {
    const live = createNeon({ scene: new THREE.Scene() })
    const own = live.road(shader('float pool = 0.5;'))
    assert.ok(own.fragmentShader.includes('float neonPool = pool;'))
    assert.ok(own.uniforms.uNeonAt && own.uniforms.uNeonHue && own.uniforms.uNeonTar)
    assert.ok(own.vertexShader.includes('vNeonAt ='))
    const once = own.fragmentShader
    assert.equal(live.road(own).fragmentShader, once)
    const other = live.road(shader(''))
    assert.ok(other.fragmentShader.includes('float neonPool = smoothstep('))
    const land = live.lit(shader(''))
    assert.ok(land.fragmentShader.includes('neonShine(') && !land.fragmentShader.includes('neonTilt'))
    // Without its files the module stays quiet and draws nothing.
    await assert.rejects(live.ready)
    live.update(0.016, { x: 0, z: 0, night: 1, wet: 1, effects: 2 })
    assert.equal(live.stats().props, 0)
    live.dispose()
  } finally {
    globalThis.fetch = real
    console.error = error
  }
})
