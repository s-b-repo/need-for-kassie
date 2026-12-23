// People crossing the freeways on foot and the recyclers (public/crossers.js), on the real map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, openSync, readFileSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as THREE from '../public/three.module.min.js'
import { City, TILE, flags as F, along } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { createHighway } from '../public/highway.js'
import { createWalkers } from '../public/walkers.js'
import { createCrossers, HOTSPOTS, REACH, clear, crossing, freeway } from '../public/crossers.js'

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

// A place to cross near the middle of a hotspot: { city, e, s, c }.
function place(h) {
  for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
    const a = world(...h.from), b = world(...h.to), x0 = a[0] + (b[0] - a[0]) * t, z0 = a[1] + (b[1] - a[1]) * t, city = around(x0, z0, 4)
    for (const tile of city.tiles.values()) for (const e of tile.edges) if (freeway(e) && new RegExp('(^|\\W)' + h.road + '(\\W|$)').test(e.name))
      for (let s = 20; s < e.len; s += 40) { const p = along(e, s, {}); if (Math.hypot(p.x - x0, p.z - z0) > REACH) continue; const c = crossing(city, () => 0, e, s); if (c) return { city, e, s, c } }
  }
  return null
}

test('every stretch is really that road, and can be crossed from verge to verge', { skip }, () => {
  for (const h of HOTSPOTS) {
    const p = place(h)
    assert.ok(p, h.road + ' ' + h.from)
    const [a, m1, m2, b] = p.c.path
    assert.ok(p.city.offRoad(a.x, a.z) >= 0.5 && p.city.offRoad(b.x, b.z) >= 0.5)
    // Between the carriageways, or where only a concrete barrier parts them, on it: no more than its half width into a lane.
    assert.ok(p.city.offRoad((m1.x + m2.x) / 2, (m1.z + m2.z) / 2) > -0.9, 'the middle is no lane')
    assert.ok(m1.run && b.run && m2.climb > 0.8)
    const over = Math.hypot(b.x - a.x, b.z - a.z)
    assert.ok(over > 18 && over < 90, h.road + ' ' + over)
  }
})

test('they climb the barrier where highway.js put it', { skip }, () => {
  const p = place(HOTSPOTS[1]), highway = createHighway({ scene: null })
  for (const t of p.city.tiles.values()) highway.add(t, p.city)
  let climbs = 0, tried = 0
  for (const t of p.city.tiles.values()) for (const e of t.edges) if (freeway(e)) for (let s = 20; s < e.len; s += 60) {
    const c = crossing(p.city, () => 0, e, s, undefined, highway.walls)
    if (!c) continue
    tried++
    for (let i = 1; i < c.path.length; i++) {
      const a = c.path[i - 1], b = c.path[i], cuts = highway.walls((a.x + b.x) / 2, (a.z + b.z) / 2, 25).some((w) => {
        const side = (px, pz, qx, qz, x, z) => (qx - px) * (z - pz) - (qz - pz) * (x - px)
        return side(a.x, a.z, b.x, b.z, w.ax, w.az) * side(a.x, a.z, b.x, b.z, w.bx, w.bz) < 0 && side(w.ax, w.az, w.bx, w.bz, a.x, a.z) * side(w.ax, w.az, w.bx, w.bz, b.x, b.z) < 0
      })
      if (b.climb) climbs++
      else if (i < c.path.length - 1) assert.ok(!cuts, 'through a barrier')
    }
  }
  highway.dispose()
  assert.ok(tried > 20 && climbs > 10, tried + ' ' + climbs)
})

test('they judge a gap by the cars in it, and a car doing 200 as if it did 100', () => {
  assert.ok(clear(4, []))
  assert.ok(!clear(4, [{ d: 100, v: 30 }]) && clear(4, [{ d: 200, v: 30 }]) && clear(4, [{ d: -10, v: 30 }]))
  assert.ok(!clear(4, [], { d: 100, v: 27 }) && clear(4, [], { d: 150, v: 27 }))
  assert.ok(clear(4, [], { d: 150, v: 56 }), 'too fast for them')
  assert.ok(!clear(4, [], { d: 3, v: 0 }))
})

function start(h = HOTSPOTS[0], seed = 5) {
  const p = place(h), random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const scene = new THREE.Scene(), walkers = createWalkers({ scene, city: p.city, ground: () => 0, random, capacity: 40, shadows: false })
  const crossers = createCrossers({ scene, city: p.city, ground: () => 0, walkers, random, world })
  return { ...p, scene, walkers, crossers, traffic: { n: 0, x: [], z: [], h: [], v: [], stops: [] } }
}

test('they run over, climb the barrier, make traffic stop meanwhile, and walk away', { skip }, () => {
  const { walkers, crossers, traffic, c } = start(), car = { x: c.x - Math.sin(c.h) * 200, z: c.z + Math.cos(c.h) * 200, h: c.h, vx: 0, vz: 0, speed: 0 }
  assert.ok(crossers.spawn('cross', c.x, c.z))
  const o = crossers.out[0], from = { x: o.p.x, z: o.p.z }
  let stopped = 0, high = 0, fast = 0
  for (let t = 0; t < 90 && crossers.out.includes(o); t += 0.05) {
    crossers.frame(0.05, { car, traffic, quiet: true }); walkers.update(0.05, car, [], 0)
    stopped = Math.max(stopped, traffic.stops.length); high = Math.max(high, o.p.lift); fast = Math.max(fast, Math.hypot(o.p.vx, o.p.vz))
  }
  const last = c.path.at(-1)
  assert.ok(Math.hypot(o.p.x - last.x, o.p.z - last.z) < 8, 'got there: ' + Math.hypot(o.p.x - last.x, o.p.z - last.z))
  assert.ok(Math.hypot(o.p.x - from.x, o.p.z - from.z) > 18)
  assert.ok(stopped > 0 && high > 0.7 && fast > 2.5, [stopped, high, fast].join(' '))
  for (let i = 0; i < 200 && crossers.out.length; i++) { crossers.frame(0.5, { car, traffic, quiet: true }); walkers.update(0.05, car, [], 0) }
  assert.equal(traffic.stops.length, 0, 'nothing left standing in the traffic')
})

test('a car that comes too fast hits them, and the traffic stops for who lies there', { skip }, () => {
  const { walkers, crossers, traffic, c } = start(), f = [Math.sin(c.h), -Math.cos(c.h)], car = { x: c.x - f[0] * 200, z: c.z - f[1] * 200, h: c.h, vx: 0, vz: 0, speed: 0 }
  crossers.spawn('cross', c.x, c.z)
  const { p } = crossers.out[0]
  for (let t = 0; t < 60 && !(p.leg === 1 && p.path[1].off && Math.hypot(p.vx, p.vz) > 1); t += 0.05) { crossers.frame(0.05, { car, traffic, quiet: true }); walkers.update(0.05, car, [], 0) }
  Object.assign(car, { x: p.x - f[0] * 6, z: p.z - f[1] * 6, vx: f[0] * 40, vz: f[1] * 40, speed: 40 })
  let hit = false
  for (let i = 0; i < 40; i++) { car.x += car.vx * 0.016; car.z += car.vz * 0.016; crossers.frame(0.016, { car, traffic, quiet: true }); walkers.update(0.016, car, [{ x: car.x, z: car.z, h: car.h, vx: car.vx, vz: car.vz, length: 4.3, width: 1.8 }], 0); hit ||= p.state !== 'up' }
  assert.ok(hit)
})

test('they set out ahead of you on a hotspot, never more than a few, and not while racing', { skip }, () => {
  const { walkers, crossers, traffic, c } = start(), car = { x: c.x - Math.sin(c.h) * 230, z: c.z + Math.cos(c.h) * 230, h: c.h, vx: Math.sin(c.h) * 25, vz: -Math.cos(c.h) * 25, speed: 25 }
  for (let i = 0; i < 200; i++) crossers.frame(0.25, { car, traffic, quiet: true })
  assert.equal(crossers.out.length, 0)
  const news = []
  for (let i = 0; i < 400; i++) { news.push(...crossers.frame(0.25, { car, traffic })); assert.ok(crossers.out.length <= 5) }
  assert.ok(news.some((n) => n.kind === 'cross' && /N1/.test(n.road)), JSON.stringify(news))
})

test('a recycler pulls a trolley along the kerb, off the lanes', { skip }, () => {
  const [x, z] = world(-26.2475, 27.905), city = around(x, z)
  let seed = 3
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const walkers = createWalkers({ scene: new THREE.Scene(), city, ground: () => 0, random, capacity: 20, shadows: false }), crossers = createCrossers({ scene: new THREE.Scene(), city, ground: () => 0, walkers, random, world })
  let ok = false
  for (let i = 0; i < 12 && !ok; i++) ok = crossers.spawn('recycler', x + i * 40, z)
  assert.ok(ok)
  const t = crossers.pulling[0], car = { x: t.p.x + 40, z: t.p.z, h: 0, vx: 0, vz: 0, speed: 0 }
  for (let i = 0; i < 300; i++) { crossers.frame(0.05, { car, quiet: true }); walkers.update(0.05, car, [], 0) }
  const d = Math.hypot(t.x - t.p.x, t.z - t.p.z)
  assert.ok(d > 0.6 && d < 1.8, 'trolley ' + d)
  assert.equal(crossers.moving[0].count, 1)
})
