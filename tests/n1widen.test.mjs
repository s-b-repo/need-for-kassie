// n1.json widen (tools/n1_widen.mjs): the N1 carriageways drawn at four lanes as a game choice. Every way
// must lie on a one-way motorway carriageway of the map pack, so the game can find the streets it widens.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

const n1 = JSON.parse(readFileSync(new URL('../public/map/n1.json', import.meta.url)))
const packed = existsSync(new URL('../public/map/tiles.pack', import.meta.url))

test('the widen list is a marked game choice, well formed', () => {
  const w = n1.widen
  assert.ok(w && w.game === true && w.lanes === 4 && /game choice/i.test(w.why))
  assert.ok(w.ways.length > 100)
  const ids = new Set(n1.sections.flatMap((s) => s.osm))
  for (const way of w.ways) {
    assert.ok(ids.has(way.way), `${way.way} is an N1 carriageway way`)
    assert.ok(['north', 'south'].includes(way.dir) && ['left', 'both'].includes(way.side))
    assert.ok(way.was === null || way.was < 4, `${way.way} was ${way.was}`)
    assert.ok(way.points.length >= 2 && way.points.flat().every(Number.isFinite))
  }
  // Both carriageways are widened, by about the same length.
  const km = { north: 0, south: 0 }
  for (const way of w.ways) km[way.dir] += way.points.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - way.points[i - 1][0], p[1] - way.points[i - 1][1]) : 0), 0) / 1000
  assert.ok(km.north > 100 && km.south > 100 && Math.abs(km.north - km.south) < 0.25 * km.south, JSON.stringify(km))
})

test('every widened way lies on a one-way motorway in the map pack, running its way', { skip: !packed && 'tiles.pack not downloaded' }, async () => {
  const { tile } = await import('./tiles.mjs')
  const cache = new Map()
  // Motorway segments of a tile in game space: [ax, az, bx, bz, oneway, lanes].
  const segs = (tx, ty) => {
    const key = tx + '_' + ty
    if (!cache.has(key)) {
      const out = []
      for (const [kind, , fl, , lanes, , , flat] of tile(tx, ty)?.r ?? []) {
        if (kind !== 0) continue
        for (let i = 0; i + 3 < flat.length; i += 2)
          out.push([tx * 500 + flat[i] / 10, -(ty * 500 + flat[i + 1] / 10), tx * 500 + flat[i + 2] / 10, -(ty * 500 + flat[i + 3] / 10), fl & 1, lanes])
      }
      cache.set(key, out)
    }
    return cache.get(key)
  }
  const nearest = (x, z) => {
    let best = null
    const tx = Math.floor(x / 500), ty = Math.floor(-z / 500)
    for (let a = tx - 1; a <= tx + 1; a++)
      for (let b = ty - 1; b <= ty + 1; b++)
        for (const s of segs(a, b)) {
          const dx = s[2] - s[0], dz = s[3] - s[1], len2 = dx * dx + dz * dz || 1
          const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / len2))
          const d = Math.hypot(x - s[0] - t * dx, z - s[1] - t * dz)
          if (!best || d < best.d) best = { d, s }
        }
    return best
  }
  let samples = 0, off = 0, against = 0
  for (const way of n1.widen.ways)
    for (let i = 1; i < way.points.length; i++) {
      const [ax, az] = way.points[i - 1], [bx, bz] = way.points[i]
      const hit = nearest((ax + bx) / 2, (az + bz) / 2)
      samples++
      if (!hit || hit.d > 3) { off++; continue }
      // The pack's carriageway runs the same way as the OSM way, and is one-way.
      const [sx, sz, ex, ez, oneway] = hit.s
      if (!oneway || (ex - sx) * (bx - ax) + (ez - sz) * (bz - az) < 0) against++
    }
  assert.ok(off / samples < 0.02, `${off} of ${samples} segments are off the pack's motorways`)
  assert.ok(against / samples < 0.02, `${against} of ${samples} run against their carriageway`)
})
