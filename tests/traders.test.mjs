// The Indian shopping streets and the kerbside traders (public/traders.js), on the real map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, openSync, readFileSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as THREE from '../public/three.module.min.js'
import { City, TILE, flags as F, along } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { BAZAARS, SHOPS, createTraders } from '../public/traders.js'

const map = new URL('../public/map/', import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, map)))
const proj = projection(json('index.json').projection), world = (lat, lon) => proj.world(lat, lon)
const packed = existsSync(new URL('tiles.pack', map)), skip = !packed && 'tiles.pack not downloaded'
function around(x, z, reach = 1) {
  const idx = json('tiles.idx.json'), fd = openSync(new URL('tiles.pack', map)), city = new City()
  city.scenery = false
  for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
    const tx = Math.floor(x / TILE) + i, ty = Math.floor(-z / TILE) + j, r = idx[tx + '_' + ty]
    if (!r) continue
    const b = Buffer.alloc(r[1])
    readSync(fd, b, 0, r[1], r[0])
    city.add(tx, ty, JSON.parse(gunzipSync(b)))
  }
  return city
}

const finite = (a) => a.every(Number.isFinite)

test('each shopping district gets its shops, on walls facing its own streets, with the road left clear', { skip }, () => {
  for (const b of BAZAARS) {
    const [x, z] = world(...b.at), city = around(x, z, 2), traders = createTraders({ scene: new THREE.Scene(), world })
    for (const t of city.tiles.values()) traders.add(t, city)
    const all = [...traders.live.values()], shops = all.flatMap((t) => t.shops)
    assert.ok(shops.length >= 12, b.id + ': ' + shops.length)
    assert.ok(new Set(shops.map((s) => s.kind)).size >= 6, b.id + ' kinds')
    for (const s of shops) {
      assert.ok(s.b.bazaar && SHOPS[s.kind][s.board])
      const deep = Math.max(0, Math.min(1.15, s.gap - 1.25))
      assert.ok(city.offRoad(s.x + s.nx * deep, s.z + s.nz * deep) > 0, b.id + ' goods on the road')
    }
    for (const t of all) {
      assert.ok(t.triangles < 90000, b.id + ' ' + t.triangles)
      for (const m of t.group.children) assert.ok(finite(m.geometry.attributes.position.array) && finite(m.geometry.attributes.normal.array))
    }
    if (b.lights) assert.ok(all.some((t) => t.lights.length > 1), b.id + ' lights')
    const folk = traders.people(shops[0], {})
    assert.ok(folk.length <= 17 && folk.every((s) => finite([s.x, s.z])))
    for (const t of city.tiles.values()) traders.remove(t)
    assert.equal(traders.live.size, 0)
  }
})

test('kerbside traders stand clear of every road and wall and can be driven into', { skip }, () => {
  const [x, z] = world(-26.2475, 27.905), city = around(x, z, 2), traders = createTraders({ scene: new THREE.Scene(), world })
  for (const t of city.tiles.values()) traders.add(t, city)
  for (const t of city.tiles.values()) { city.enclose(t); traders.settle(t, city) }
  const stands = [...traders.live.values()].flatMap((t) => t.stands)
  assert.ok(stands.length >= 5, 'stands: ' + stands.length)
  for (const s of stands) {
    for (const u of [-0.5, 0, 0.5]) for (const v of [-0.5, 0, 0.5]) { const px = s.x + s.nz * s.w * u + s.nx * s.d * v, pz = s.z - s.nx * s.w * u + s.nz * s.d * v; assert.ok(city.offRoad(px, pz) > 0.4 && !city.inBuilding(px, pz), s.kind) }
    if (s.kind !== 'wash') assert.ok(traders.blocks(s.x, s.z, 5).some((b) => b.kind === 'trader' && b.r > 0.5))
  }
  for (const t of traders.live.values()) for (const m of t.group.children) assert.ok(finite(m.geometry.attributes.position.array))
})
