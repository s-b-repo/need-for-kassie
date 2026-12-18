// The drops (public/breakers.js): where they stand on the real map, how they fall, who they catch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { Body, GIVE, KINDS, LAYOUT, NAMES, SHAPES, createBreakers, planDrops } from '../public/breakers.js'
import { decode, plan } from '../public/barriers.js'
import { City } from '../public/roam.js'
import * as THREE from '../public/three.module.min.js'
import { load } from './tiles.mjs'

const { hypot, sin, cos, abs, min, max, floor } = Math
const map = new URL('../public/map/', import.meta.url)
const assets = new URL('../public/assets/', import.meta.url)

// Two built-up areas: around the start (Parkwood, Rosebank) and a Soweto-side one.
function world() {
  const city = new City()
  city.scenery = false
  for (const [tx, ty] of [[0, 0], [-30, -10]]) load(city, tx, ty, 2)
  return city
}
// The mapped walls, fences, gates and booms of the loaded tiles, as barriers.js lays them out.
function mapped(city) {
  const json = JSON.parse(readFileSync(new URL('barriers.json', map)))
  const walls = [], blocks = []
  for (const tile of city.tiles.values()) {
    const rows = json.tiles[tile.id]
    if (!rows) continue
    const p = plan(tile, city, decode(rows, tile, json.names))
    walls.push(...p.walls)
    blocks.push(...p.blocks)
  }
  const seg = (w, x, z) => {
    const sx = w.bx - w.ax, sz = w.bz - w.az, l2 = sx * sx + sz * sz
    const t = l2 ? max(0, min(1, ((x - w.ax) * sx + (z - w.az) * sz) / l2)) : 0
    return hypot(x - w.ax - sx * t, z - w.az - sz * t) - (w.r ?? 0)
  }
  return {
    walls, blocks,
    clear: (x, z, r) => !walls.some((w) => seg(w, x, z) < r) && !blocks.some((b) => hypot(b.x - x, b.z - z) < r + (b.r ?? 0)),
  }
}
// The footprint a drop covers on the ground, sampled: along the street and across its foot.
function footprint(d) {
  const L = LAYOUT[d.kind], out = []
  // Its local x axis (along the street) is (cos h, sin h); local −z (towards the street) is (sin h, −cos h).
  for (let u = -L.half; u <= L.half + 1e-6; u += L.half / 2)
    for (const v of [L.hinge, 0, -L.hinge]) out.push([d.x + cos(d.h) * u - sin(d.h) * v, d.z + sin(d.h) * u + cos(d.h) * v])
  return out
}

let shared = null
const area = () => (shared ??= (() => { const city = world(); return { city, ...mapped(city) } })())

test('drops stand on the verge: off every carriageway, out of buildings, clear of mapped walls and gates', () => {
  const { city, clear, walls } = area()
  assert.ok(walls.length > 100, `mapped walls loaded: ${walls.length}`)
  let n = 0
  const kinds = {}
  for (const tile of city.tiles.values()) {
    const drops = planDrops(tile, city, { clear })
    assert.ok(drops.length <= 2, `${tile.id}: at most two`)
    for (const d of drops) {
      n++
      kinds[d.kind] = (kinds[d.kind] ?? 0) + 1
      assert.ok(KINDS.includes(d.kind) && d.name === NAMES[d.kind])
      assert.match(d.key, /^-?\d+_-?\d+:\d+:[a-z]+$/)
      assert.equal(d.key, tile.id + ':' + tile.edges.indexOf(d.e) + ':' + d.kind)
      assert.ok(d.e.kind >= 2 && d.e.kind <= 6, 'beside a primary to residential street')
      for (const [x, z] of footprint(d)) {
        const r = city.nearestRoad(x, z, 30, (e) => e.kind < 10 && !e.lift)
        assert.ok(!r || r.d > r.e.width / 2 + 1, `${d.key}: foot ${r && (r.d - r.e.width / 2).toFixed(2)} m from a carriageway`)
        assert.ok(!city.inBuilding(x, z), `${d.key}: in a building`)
        assert.ok(clear(x, z, 0.3), `${d.key}: on a mapped wall or gate`)
      }
      // It falls towards its own street: its top lands on the carriageway.
      const L = LAYOUT[d.kind], reach = L.reach * 0.8 + L.hinge
      const tx = d.x + sin(d.h) * reach, tz = d.z - cos(d.h) * reach
      const r = city.nearestRoad(tx, tz, 30, (e) => e.kind < 10)
      assert.ok(r && r.d < r.e.width / 2 + 1.5, `${d.key}: falls onto the street`)
    }
  }
  assert.ok(n >= 60, `${n} drops in 50 tiles`)
  for (const k of KINDS) assert.ok(kinds[k] >= 3, `${k}: ${kinds[k] ?? 0}`)
})

test('the same drops, with the same keys, every time a tile streams in', () => {
  const { city, clear } = area()
  for (const tile of [...city.tiles.values()].slice(0, 20)) {
    const a = planDrops(tile, city, { clear }).map((d) => d.key + '@' + d.x.toFixed(2) + ',' + d.z.toFixed(2))
    const b = planDrops(tile, city, { clear }).map((d) => d.key + '@' + d.x.toFixed(2) + ',' + d.z.toFixed(2))
    assert.deepEqual(a, b)
  }
  // A drop brought down stays down when its tile comes back.
  const br = createBreakers({ load: false, clear })
  const tile = [...city.tiles.values()].find((t) => planDrops(t, city, { clear }).length)
  br.add(tile, city)
  const [first] = br.list(0, 0, 1e9)
  assert.ok(first)
  assert.ok(br.knock(first.key, { vx: 0, vz: 0 }))
  assert.ok(!br.knock(first.key), 'only once')
  br.remove(tile)
  br.add(tile, city)
  assert.ok(!br.list(0, 0, 1e9).some((d) => d.key === first.key), 'still down')
  assert.ok(br.down.has(first.key))
  br.dispose()
})

// Runs one drop down on flat ground and reports where its pieces came to rest.
function fall(kind, { units = [], seconds = 14, push = { vx: 0, vz: -20 } } = {}) {
  const city = { terrain: { height: () => 0 } }
  // A drop by hand: at the origin, falling north (−z) across a street running east-west.
  const br = createBreakers({ load: false })
  const spec = { key: '0_0:1:' + kind, kind, name: NAMES[kind], x: 0, y: 0, z: 0, h: 0, side: 1, e: null, at: 0 }
  br.inject(spec, city)
  const caught = [], events = []
  br.knock(spec.key, push)
  for (let t = 0; t < seconds; t += 1 / 60) {
    const out = br.update(1 / 60, { units })
    caught.push(...out.caught)
    events.push(...out.drops.map((d) => d.phase))
  }
  const d = br.drop(spec.key)
  return { d, caught, events, br }
}

test('a knocked drop falls across the street, scatters and settles; nothing sinks through the ground', () => {
  for (const kind of KINDS) {
    const { d, events } = fall(kind)
    assert.equal(events[0], 'start', kind)
    if (kind !== 'tyres') assert.ok(events.includes('impact'), `${kind}: lands`)
    assert.ok(d.state === 'settled' || d.state === 'loose', `${kind}: ${d.state}`)
    // It went towards the street (−z) and not far the other way; nothing fell through the ground.
    const zs = d.pieces.map((p) => p.p.z)
    assert.ok(min(...zs) < -LAYOUT[kind].reach * 0.35, `${kind}: reached ${min(...zs).toFixed(1)} m across`)
    assert.ok(max(...zs) < 4, `${kind}: thrown back ${max(...zs).toFixed(1)} m`)
    for (const b of d.bodies) {
      assert.ok(b.p.y > -0.15, `${kind} ${b.name}: below the ground at ${b.p.y.toFixed(2)}`)
      assert.ok(hypot(b.p.x, b.p.z) < 40, `${kind} ${b.name}: flew ${hypot(b.p.x, b.p.z).toFixed(1)} m`)
      assert.ok(Number.isFinite(b.q.x) && abs(b.q.length() - 1) < 1e-6)
    }
  }
})

test('a unit under the falling drop is caught once; one well clear is not', () => {
  const under = { car: { x: 0, y: 0, z: -6 } }, clear = { car: { x: 30, y: 0, z: -6 } }, behind = { car: { x: 0, y: 0, z: 12 } }
  for (const kind of KINDS) {
    const { caught } = fall(kind, { units: [under, clear, behind] })
    assert.deepEqual(caught, [under], kind)
  }
})

test('a slow knock stops the car at the foot; a fast one brings it down', () => {
  const city = { terrain: { height: () => 0 } }
  for (const kind of KINDS) {
    const br = createBreakers({ load: false })
    const spec = { key: '0_0:2:' + kind, kind, name: NAMES[kind], x: 0, y: 0, z: 0, h: 0, side: 1, e: null, at: 0 }
    br.inject(spec, city)
    const [fx, , fr] = LAYOUT[kind].foot[0]
    // From the street side (−z), heading +z into the foot.
    const slow = { x: fx, y: 0, z: -(fr + 0.8), vx: 0, vz: GIVE[kind] * 0.5 }
    let hits = br.collide(slow, 1)
    assert.equal(hits.length, 1, kind)
    assert.equal(hits[0].broke, false)
    assert.ok(slow.vz < 0, `${kind}: bounced`)
    assert.equal(br.drop(spec.key).state, 'standing')
    const fast = { x: fx, y: 0, z: -(fr + 0.8), vx: 0, vz: GIVE[kind] + 4 }
    hits = br.collide(fast, 1)
    assert.equal(hits[0].broke, true, kind)
    assert.ok(fast.vz > 0, `${kind}: drove through`)
    assert.notEqual(br.drop(spec.key).state, 'standing')
    // Debris a car runs into is shoved off and costs the car a little.
    for (let i = 0; i < 600; i++) br.update(1 / 60)
    const b = br.drop(spec.key).bodies[0], car = { x: b.p.x, y: 0, z: b.p.z - b.r * 0.5 - 0.9, vx: 0, vz: 15 }
    br.collide(car, 1)
    assert.ok(car.vz < 15 && car.vz > 0, `${kind}: ${car.vz.toFixed(2)}`)
    br.dispose()
  }
})

test('a lone body comes to rest on the ground without sinking or jittering', () => {
  for (const [name, shape] of Object.entries(SHAPES)) {
    const b = new Body(name, shape)
    b.p.set(0, 3, 0)
    b.q.setFromAxisAngle(new THREE.Vector3(0.6, 0.3, 0.74).normalize(), 0.7)
    b.w.set(1, 2, 0.5)
    for (let i = 0; i < 60 * 12; i++) b.step(1 / 60, () => 0)
    assert.ok(b.asleep, `${name}: still moving`)
    assert.ok(b.p.y > 0 && b.p.y < 2.2, `${name}: at ${b.p.y.toFixed(2)}`)
  }
})

test('the shapes match the models in the pack', { skip: !existsSync(new URL('breaker-props.json', assets)) }, () => {
  const meta = JSON.parse(readFileSync(new URL('breaker-props.json', assets)))
  const names = new Set()
  for (const L of Object.values(LAYOUT)) for (const p of L.pieces) names.add(p.name)
  for (const name of names) {
    const p = meta.props.find((q) => q.name === name), s = SHAPES[name]
    assert.ok(p, name)
    // The pack's bounds against the box or cylinder, each side within 25 cm.
    const half = s.box ?? (s.axis === 'x' ? [s.cyl[1], s.cyl[0], s.cyl[0]] : [s.cyl[0], s.cyl[1], s.cyl[0]])
    for (let k = 0; k < 3; k++) {
      const lo = s.c[k] - half[k], hi = s.c[k] + half[k]
      // The board's walkway and lamps hang out over the street; the shape need not cover them.
      if (name === 'bb-board' && k === 2) continue
      assert.ok(abs(p.min[k] - lo) < 0.25 && abs(p.max[k] - hi) < 0.25, `${name} axis ${k}: pack ${p.min[k]}..${p.max[k]}, shape ${lo.toFixed(2)}..${hi.toFixed(2)}`)
    }
    assert.ok(p.triangles <= 2400, `${name}: ${p.triangles} triangles`)
  }
})
