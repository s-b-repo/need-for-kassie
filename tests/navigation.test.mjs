import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../public/geo.js'
import { guidance, planLeg } from '../public/navigation.js'
import { manifest, tile } from './tiles.mjs'
import { MISSIONS } from '../public/world.js'

test('rank run has a connected street route to every stop on the offline Gauteng map', async () => {
  const proj = projection(manifest.projection)
  const def = MISSIONS['rank-run']
  let [x, z] = proj.world(...def.start),
    length = 0
  for (const [name, lat, lon] of def.stops) {
    const [px, pz] = proj.world(lat, lon)
    const route = await planLeg({ x, z }, [name, px, pz], tile)
    assert.ok(route, name)
    const nav = guidance({ x, z, h: 0, speed: 0 }, route.points)
    assert.ok(Number.isFinite(nav.angle) && nav.left > 80)
    ;[, x, z] = route.stop
    assert.ok(Math.hypot(x - px, z - pz) < 150, name)
    assert.ok(guidance({ x, z, h: 0, speed: 0 }, route.points).left < 0.1)
    length += route.metres
  }
  assert.ok(length > 2500 && length < 6500, String(length))
})
test('an unavailable or distant destination does not queue an unbounded map read', async () => {
  const p = { x: 0, z: 0 }
  assert.equal(await planLeg(p, ['Far', 40000, 0], () => assert.fail()), null)
  assert.equal(await planLeg(p, ['Nearby', 100, 0], () => null), null)
})
