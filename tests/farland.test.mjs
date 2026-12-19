// farland.js: the land past the streamed tiles, out to the horizon.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { sample, createFarland, BAND, REACH } from '../public/farland.js'
import { Terrain } from '../public/terrain.js'
import { projection } from '../public/geo.js'

// A plain at 0 with one ridge 200 m high along z = 2000.
const ridge = { flat: false, height: (x, z) => 200 * Math.exp(-(((z - 2000) / 300) ** 2)) }

test('a grid is world-aligned, takes the ground height at every vertex and is lit from its slope', () => {
  const n = 41, s = 250, g = sample(ridge, 0, 0, s, n)
  assert.equal(g.position.length, n * n * 3)
  assert.equal(g.index.length, (n - 1) * (n - 1) * 6)
  for (let k = 0; k < n * n; k++) {
    const [x, y, z] = g.position.subarray(3 * k, 3 * k + 3)
    assert.ok(x % s === 0 && z % s === 0)
    assert.ok(Math.abs(y - ridge.height(x, z)) < 1e-3)
    const [a, b, c] = g.normal.subarray(3 * k, 3 * k + 3)
    assert.ok(Math.abs(Math.hypot(a, b, c) - 1) < 1e-5 && b > 0)
    for (const v of g.colour.subarray(3 * k, 3 * k + 3)) assert.ok(v > 0 && v < 0.5)
  }
  // The ridge's flanks face away from its crest, and wear bush, not grass: darker than the plain.
  const at = (x, z) => ((z / s + 20) * n + (x / s + 20))
  assert.ok(g.normal[3 * at(0, 1750) + 2] < -0.1 && g.normal[3 * at(0, 2250) + 2] > 0.1)
  assert.ok(g.colour[3 * at(0, 1750) + 1] < g.colour[3 * at(0, -3000) + 1])
})

test('it follows the car without swimming, and is drawn in the depth band just in front of the sky', () => {
  const far = createFarland({ terrain: ridge, low: true })
  far.update({ x: 130, z: -40, box: [-1000, -1000, 1000, 1000], density: 0.00016 })
  const [cx, cz] = far.centre
  assert.ok(cx % 600 === 0 && cz % 600 === 0)
  const before = far.mesh.geometry.attributes.position
  // A short drive keeps the grid; a long one rebuilds it, still on the same world lattice.
  far.update({ x: 900, z: 700, box: [0, 0, 1, 1] })
  assert.equal(far.mesh.geometry.attributes.position, before)
  far.update({ x: 9000, z: 700, box: [0, 0, 1, 1] })
  assert.notEqual(far.mesh.geometry.attributes.position, before)
  assert.ok(far.centre[0] % 600 === 0)
  assert.ok(far.mesh.visible && !far.mesh.castShadow && !far.mesh.receiveShadow && far.mesh.renderOrder < 1000)
  assert.ok(BAND[0] > 0.999 && BAND[1] < 1 && REACH >= 30000)
  // The far edge reaches past 20 km on low detail.
  const p = far.mesh.geometry.attributes.position
  let reach = 0
  for (let i = 0; i < p.count; i++) reach = Math.max(reach, Math.abs(p.getX(i) - 9000))
  assert.ok(reach >= 20000, String(reach))
  far.dispose()
})

test('the real map: the Magaliesberg, the Witwatersrand and the Klipriviersberg stand above the land round them', () => {
  const root = new URL('../public/', import.meta.url)
  const m = JSON.parse(fs.readFileSync(new URL('map/index.json', root)))
  const buf = fs.readFileSync(new URL('map/heights.bin', root))
  const terrain = new Terrain(m.heights, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength))
  const proj = projection(m.projection)
  // Highest point along a north-south line through each ridge, against the lowest either side.
  const relief = (lon, lat0, lat1) => {
    let hi = -1e9, lo = 1e9
    for (let lat = lat0; lat <= lat1; lat += 0.002) {
      const [x, z] = proj.world(lat, lon), h = terrain.height(x, z)
      hi = Math.max(hi, h); lo = Math.min(lo, h)
    }
    return hi - lo
  }
  assert.ok(relief(28.19, -25.72, -25.62) > 80, 'Magaliesberg at Pretoria')
  assert.ok(relief(27.97, -26.17, -26.12) > 80, 'Northcliff ridge')
  assert.ok(relief(28.03, -26.32, -26.26) > 80, 'Klipriviersberg')
  // And the far land, sampled at 300 m, keeps most of that relief.
  const [x, z] = proj.world(-25.67, 28.19)
  const g = sample(terrain, Math.round(x / 300) * 300, Math.round(z / 300) * 300, 300, 41)
  let hi = -1e9, lo = 1e9
  for (let k = 1; k < g.position.length; k += 3) { hi = Math.max(hi, g.position[k]); lo = Math.min(lo, g.position[k]) }
  assert.ok(hi - lo > 80, String(hi - lo))
})
