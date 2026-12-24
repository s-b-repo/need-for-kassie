// The township and informal-settlement homes (public/dwellings.js, tools/dwelling_assets.py).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as THREE from '../public/three.module.min.js'
import { BIGGEST, CAP, FAR_TRIANGLES, HOUSE, LOOK, MODELS, NAMES, NEAR, box, createDwellings, drawn, pickHouse, pickModel, planDwellings } from '../public/dwellings.js'
import { LOOKS, decode } from '../public/looks.js'
import { City, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { manifest, tile as readTile } from './tiles.mjs'

const { hypot, abs, PI, cos, sin } = Math
const ring = (x, z, L, D, a = 0) => {
  const ux = cos(a), uz = sin(a), out = []
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.push(x + (ux * s * L) / 2 - (uz * t * D) / 2, z + (uz * s * L) / 2 + (ux * t * D) / 2)
  return out
}

test('box: the oriented rectangle round an outline, the long side as its length', () => {
  const b = box(ring(10, 20, 6, 4, 0.5))
  assert.ok(abs(b.x - 10) < 1e-9 && abs(b.z - 20) < 1e-9)
  assert.ok(abs(b.L - 6) < 1e-9 && abs(b.D - 4) < 1e-9)
  assert.ok(abs(abs(b.ux * cos(0.5) + b.uz * sin(0.5)) - 1) < 1e-9, 'along the long side')
  // Given the short side first, still the long side.
  const t = box(ring(0, 0, 3, 7, 0))
  assert.ok(abs(t.L - 7) < 1e-9 && abs(t.D - 3) < 1e-9 && abs(t.uz) > 0.999)
})

test('drawn and pickModel: only small homes of the four looks, a model by length', () => {
  const b = { pts: ring(0, 0, 6, 4), base: 0 }
  for (const k of ['shack', 'backyard', 'outbuilding', 'township']) assert.ok(drawn(LOOKS.indexOf(k), b), k)
  for (const k of ['shop', 'flats', 'keep']) assert.ok(!drawn(LOOKS.indexOf(k), b), k)
  assert.ok(!drawn(LOOK.shack, { pts: ring(0, 0, BIGGEST[0] + 1, 5), base: 0 }), 'too long to be one home')
  assert.ok(!drawn(LOOK.shack, { ...b, over: true }) && !drawn(LOOK.shack, { ...b, base: 3 }))
  assert.equal(pickModel(LOOK.township, 7, 0.5), 'town1')
  assert.equal(pickModel(LOOK.township, 9.7, 0.5), 'town2')
  assert.equal(pickModel(LOOK.township, 13, 0.5), 'town3')
  assert.equal(pickModel(LOOK.shack, 4.4, 0.5), 'shack1')
  assert.equal(pickModel(LOOK.shack, 10, 0.5), 'shack3')
  assert.equal(pickModel(LOOK.outbuilding, 4.4, 0.5), 'room')
})

test('suburban houses: a model where the outline is plain enough, by size, height and neighbourhood', () => {
  const b = { pts: ring(0, 0, 16, 10), base: 0, h: 3 }
  assert.ok(drawn(LOOK.house, b))
  assert.ok(!drawn(LOOK.house, { ...b, pts: ring(0, 0, HOUSE.most[0] + 1, 10) }), 'too long')
  assert.ok(!drawn(LOOK.house, { ...b, pts: [-8, -5, 8, -5, 8, 0, 0, 0, 0, 5, -8, 5] }), 'an L keeps its own outline')
  for (const k of ['replica', 'bazaar', 'trimmed', 'over']) assert.ok(!drawn(LOOK.house, { ...b, [k]: true }), k)
  const mix = (o, n = 200) => { const c = {}; for (let i = 0; i < n; i++) { const m = pickHouse(o.L ?? 15, o.D ?? 10, o.h ?? 3, { ...o, u: (i + 0.5) / n }); c[m] = (c[m] ?? 0) + 1 } return c }
  assert.ok(mix({ old: true }).iron > 90, 'iron roofs round the old town centres')
  assert.deepEqual(Object.keys(mix({ L: 10, D: 8, block: 0.1 })), ['simplex'], 'a complex is all one kind')
  assert.ok(Object.keys(mix({})).length >= 6, 'an ordinary suburb is mixed')
  for (const m of ['tuscan', 'modern', 'thatch', 'dutch', 'iron']) assert.ok(!mix({ poor: true })[m], 'no ' + m + ' in a township')
  for (const m of Object.keys(mix({ h: 5.5 }))) assert.ok(MODELS[m].wall > 5, m + ' has two storeys')
  for (const look of ['shack', 'backyard', 'township']) {
    const seen = new Set()
    for (let L = 4; L < 14; L += 0.5) for (let u = 0.02; u < 1; u += 0.04) seen.add(pickModel(LOOK[look], L, u))
    assert.ok(seen.size >= 5, look + ': ' + [...seen])
  }
})

test('dwelling props: every model, within budget, the size dwellings.js stretches from', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/assets/dwelling-props.json', import.meta.url)))
  const byName = Object.fromEntries(meta.props.map((p) => [p.name, p]))
  const budget = { shack1: 360, shack2: 560, shack3: 820, room: 360, outbuild: 380, garage: 380, town1: 560, town2: 700, town3: 860,
    shack4: 620, shack5: 520, shack6: 760, shack7: 620, zozo: 260, rooms: 520, town4: 640, town5: 720,
    ranch: 900, hip: 860, iron: 1000, thatch: 700, dutch: 900, simplex: 640, duplex: 840, tuscan: 1100, modern: 1000 }
  for (const name of NAMES) {
    const p = byName[name], m = MODELS[name]
    assert.ok(p, name)
    assert.ok(p.triangles <= budget[name], `${name}: ${p.triangles}`)
    assert.deepEqual(meta.models[name].size, m.size, name)
    assert.equal(meta.models[name].wall, m.wall, name)
    // The walls span the size (the roof overhangs a little); the front (door side) is +z.
    assert.ok(p.max[0] - p.min[0] >= m.size[0] && p.max[0] - p.min[0] <= m.size[0] + 1.3, `${name} x ${p.max[0] - p.min[0]}`)
    assert.ok(p.max[2] - p.min[2] >= m.size[1] && p.max[2] - p.min[2] <= m.size[1] + 2.4, `${name} z ${p.max[2] - p.min[2]}`)
    assert.ok(p.min[1] < -0.3, `${name} has a skirt into the ground`)
  }
  // Every face kind is one the shader knows.
  const blob = readFileSync(new URL('../public/assets/dwelling-props.bin', import.meta.url))
  for (const p of meta.props) {
    const c = new Uint8Array(blob.buffer, blob.byteOffset + p.colour[0], p.colour[1])
    for (let i = 3; i < c.length; i += 4) assert.ok([0, 1, 2, 3, 4, 6].includes(Math.round((c[i] / 255) * 7)), p.name)
  }
})

// A real tile with its looks, as the launcher serves them.
const idx = JSON.parse(readFileSync(new URL('../public/map/looks.idx.json', import.meta.url)))
const pack = openSync(new URL('../public/map/looks.pack', import.meta.url))
function looksOf(tx, ty) {
  const r = idx[tx + '_' + ty]
  if (!r) return null
  const buf = Buffer.alloc(r[1])
  readSync(pack, buf, 0, r[1], r[0])
  return decode(new Uint8Array(gunzipSync(buf)))
}
function place(lat, lon) {
  const proj = projection(manifest.projection), [x, z] = proj.world(lat, lon)
  const tx = Math.floor(x / TILE), ty = Math.floor(-z / TILE), city = new City()
  city.scenery = false
  for (let i = tx - 1; i <= tx + 1; i++)
    for (let j = ty - 1; j <= ty + 1; j++) {
      const data = readTile(i, j)
      if (!data) continue
      data.looks = looksOf(i, j)
      city.add(i, j, data)
    }
  return { city, tile: city.tiles.get(tx + '_' + ty), x, z }
}

test('Diepsloot and Soweto: every small home on the map gets a model fitted to its outline', () => {
  for (const [name, lat, lon] of [['Diepsloot', -25.929, 28.011], ['Soweto', -26.2585, 27.8635]]) {
    const { city, tile } = place(lat, lon)
    // Processor time: a busy machine does not count against it.
    const t0 = process.cpuUsage()
    const homes = planDwellings(tile, null, city)
    const used = process.cpuUsage(t0), ms = (used.user + used.system) / 1000
    const mine = tile.buildings.filter((b) => [LOOK.shack, LOOK.backyard, LOOK.outbuilding, LOOK.township].includes(b.type))
    assert.ok(homes.length > 200, `${name}: ${homes.length} homes`)
    assert.ok(homes.length >= mine.length * 0.9, `${name}: ${homes.length} of ${mine.length} drawn`)
    assert.ok(ms < 250, `${name}: planned in ${ms.toFixed(0)} ms`)
    const models = new Set()
    let facing = 0, towns = 0
    for (const e of homes) {
      const b = tile.buildings[e.i]
      models.add(e.model)
      // The box covers the outline: its area at least the outline's, and not much more.
      let area = 0
      for (let k = 0, n = b.pts.length / 2; k < n; k++) {
        const j = (k + 1) % n
        area += b.pts[2 * k] * b.pts[2 * j + 1] - b.pts[2 * j] * b.pts[2 * k + 1]
      }
      area = abs(area) / 2
      assert.ok(e.L * e.D >= area - 0.05, `${name} ${e.key}: box ${e.L * e.D} for ${area}`)
      assert.ok(e.h === b.h || abs(e.h - b.h) < 1e-9 || b.h > 6 || b.h < 1.8 || b.type === LOOK.house, `${name}: height ${e.h} is the building's ${b.h}`)
      assert.ok(Number.isFinite(e.angle) && Number.isFinite(e.y))
      if (e.model.startsWith('town')) {
        towns++
        const r = city.nearestRoad(e.x, e.z, 30, (q) => q.kind < 10 && !q.lift)
        // The front (+z of the model, rotated by angle) towards the street.
        if (r && (r.x - e.x) * Math.sin(e.angle) + (r.z - e.z) * Math.cos(e.angle) > 0) facing++
      }
    }
    assert.ok(models.size >= 4, `${name}: ${[...models]}`)
    if (towns > 20) assert.ok(facing / towns > 0.9, `${name}: ${facing} of ${towns} houses face the street`)
  }
})

test('createDwellings: far shapes for the tile, models near the car, the hand-over on the GPU, a fall', () => {
  const { city, tile, x, z } = place(-26.2585, 27.8635)
  const homes = createDwellings({ load: false })
  homes.add(tile, city)
  const all = homes.entries(tile)
  const far = homes.group.getObjectByName('dwellings-far')
  assert.equal(far.geometry.instanceCount, all.length)
  assert.equal(far.geometry.index.count / 3, FAR_TRIANGLES)
  homes.update({ x, z })
  const near = homes.group.children.filter((m) => m.isInstancedMesh).reduce((n, m) => n + m.count, 0)
  const inside = all.filter((e) => hypot(e.x - x, e.z - z) < NEAR).length
  assert.equal(homes.counts.near, near)
  assert.ok(near > 0 && near <= inside && homes.group.children.every((m) => !m.isInstancedMesh || m.count <= CAP))
  // Every home inside the circle the far shape hides is drawn near; none outside it.
  const c = homes.circle
  assert.ok(abs(c.x - x) < 1e-9 && abs(c.y - z) < 1e-9 && c.z > 0 && c.z <= NEAR)
  assert.equal(near, all.filter((e) => hypot(e.x - x, e.z - z) < c.z).length)
  // Each copy is its home's box: centre, size and height.
  const mesh = homes.group.children.find((m) => m.isInstancedMesh && m.count > 0)
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  mesh.getMatrixAt(0, m)
  m.decompose(p, q, s)
  const name = mesh.name.replace('dwelling-', ''), e = all.filter((h) => h.model === name).sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z))
  assert.ok(e.some((h) => abs(h.x - p.x) < 1e-3 && abs(h.z - p.z) < 1e-3 && abs(s.x * MODELS[name].size[0] - h.L) < 1e-3 && abs(s.y * MODELS[name].wall - h.h) < 1e-3))
  // A fall: it sinks out of sight within three seconds and is drawn no more.
  const victim = all.find((h) => hypot(h.x - x, h.z - z) < 40) ?? all[0]
  assert.ok(homes.fell(tile, victim.i))
  assert.ok(!homes.fell(tile, victim.i), 'once')
  victim.fell -= 4
  homes.update({ x, z })
  homes.update({ x, z })
  assert.ok(victim.sink >= victim.h + 1.5)
  assert.ok(abs(far.geometry.attributes.aSize.array[4 * victim.slot + 3] - victim.sink) < 1e-5)
  homes.remove(tile)
  assert.equal(homes.counts.homes, 0)
  assert.equal(homes.group.getObjectByName('dwellings-far'), undefined)
})
