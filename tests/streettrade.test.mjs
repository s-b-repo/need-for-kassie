import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { site, KINDS, LOOK } from '../public/streetTrade.js'

// A street running east along z = 0, 8 m wide, and one block on its north side (z < 0).
const city = (north, far = -30) => ({
  nearestRoad: (x, z) => ({ e: { width: 8, kind: 4 }, x, z: 0, h: Math.PI / 2, s: x }),
  inBuilding: (x, z) => (z <= north && z >= far && Math.abs(x) < 20 ? { h: 6 } : null),
})

test('a shop inside a building is signed on its wall, facing the street', () => {
  const a = site(city(-8), 'liquor', 0, -20)
  assert.equal(a.mount, 'wall')
  assert.ok(a.sz > -8 && a.sz < -7, 'just in front of the wall: ' + a.sz)
  assert.ok(Math.abs(Math.abs(a.face) - Math.PI) < 1e-9, 'facing south, to the street')
  assert.ok(a.wz < -4 && a.wz > a.sz, 'people stand on the pavement, between the kerb and the wall: ' + a.wz)
})

test('a shop mapped on open ground gets a post sign at the pavement; one deep in a block gets none', () => {
  const a = site(city(-8), 'tavern', 25, -12)
  assert.equal(a.mount, 'post')
  assert.ok(Math.abs(a.sz + 5.2) < 1e-6, 'at the pavement: ' + a.sz)
  assert.equal(site(city(-8, -90), 'spaza', 0, -70), null)
  assert.equal(site({ nearestRoad: () => null, inBuilding: () => null }, 'pub', 0, 0), null)
})

test('the shops file holds kinds only, no names but the police stations, and the hotspot stations are found in it', () => {
  const doc = JSON.parse(readFileSync(new URL('../public/map/shops.json', import.meta.url)))
  assert.deepEqual(doc.kinds, KINDS)
  for (const k of KINDS) assert.ok(LOOK[k]?.text, k)
  assert.ok(doc.places.length > 500)
  for (const p of doc.places) assert.equal(p.length, 3)
  assert.match(doc.source, /OpenStreetMap contributors, ODbL/)
  const names = new Set(doc.police.map((p) => p[0]))
  for (const n of ['Ivory Park', 'Orange Farm', 'Jeppe', 'Sandton', 'Johannesburg Central', 'Alexandra']) assert.ok(names.has(n), n)
  // The sign words are generic: no brand.
  for (const k of KINDS) assert.doesNotMatch(LOOK[k].text + LOOK[k].sub, /Castle|Carling|Hansa|Tops|Ultra Liquors|Norman Goodfellows|Spar|Shoprite/i)
})
