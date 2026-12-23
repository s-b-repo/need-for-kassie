// A planned route leaves by whichever end of the street it needs, never out to the corner and back.
import test from 'node:test'
import assert from 'node:assert/strict'
import { planLeg } from '../public/navigation.js'
import { City, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { missions } from '../public/saga.js'
import { manifest, tile } from './tiles.mjs'

test('no story route starts by going out to a corner and straight back', async () => {
  const proj = projection(manifest.projection)
  for (const [id, m] of Object.entries(missions)) {
    if (!m.stops) continue
    const city = new City(), [x, z] = proj.world(m.start[0], m.start[1]), tx = Math.floor(x / TILE), ty = Math.floor(-z / TILE)
    city.scenery = false
    for (let i = tx - 1; i <= tx + 1; i++) for (let j = ty - 1; j <= ty + 1; j++) { const t = tile(i, j); if (t) city.add(i, j, t) }
    const at = city.nearestRoad(x, z, 60), [name, la, lo] = m.stops[0]
    const { points: p } = await planLeg(at, [name, ...proj.world(la, lo)], async (a, b) => tile(a, b))
    for (let i = 4; i < Math.min(p.length, 20); i += 2) {
      const ax = p[i - 2] - p[i - 4], az = p[i - 1] - p[i - 3], bx = p[i] - p[i - 2], bz = p[i + 1] - p[i - 1]
      const a = Math.hypot(ax, az), b = Math.hypot(bx, bz)
      if (a > 1 && b > 1) assert.ok((ax * bx + az * bz) / (a * b) > -0.98, `${id}: turns straight back at point ${i / 2 - 1}`)
    }
  }
})
