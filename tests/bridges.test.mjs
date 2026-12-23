// Raised freeways: one deck at a time, nothing across a slip road's lane, and no surface that draws as
// not-a-number (one of those turned every car black through the street mirror).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City, flags as F, makeCar, drive } from '../public/roam.js'
import { FIXES } from '../public/roadfixes.js'
import { spec as specOf, stock } from '../public/model.js'
import { tile as mapTile } from './tiles.mjs'
import { plan, inLane } from '../public/highway.js'

const spec = specOf(stock)
// Tile rows as the pack has them: [kind, name, flags, width dm, lanes, layer, km/h, [x, y, ...] dm, lifts dm].
const way = (flat, rise, { flags = F.oneway, width = 82, kind = 0 } = {}) => [kind, -1, flags, width, 2, 1, 100, flat, rise]
const cityOf = (...r) => { const city = new City(); city.scenery = false; const tile = city.add(0, 0, { n: [], r, b: [] }); return { city, tile } }

test('a car stays on its own deck where a ramp comes down over it', () => {
  // A level deck at 6 m; a ramp over the same line comes down from 8 m to meet it.
  const { city } = cityOf(way([0, 1000, 2000, 1000], [60, 60]), way([0, 1010, 2000, 1010], [80, 60], { flags: F.oneway | F.link, width: 47 }))
  let y = 6
  for (let x = 2; x < 198; x += 0.5) {
    const on = city.surface(x, -100, y, {})
    assert.ok(Math.abs(on.y - y) < 0.2, `a step of ${(on.y - y).toFixed(2)} m at ${x}`)
    y = on.y
  }
  // From above it is still the higher of the two, and the ramp's own car stays on the ramp.
  assert.ok(city.surface(20, -101, Infinity, {}).y > 7.5)
  assert.ok(city.surface(20, -101, 7.8, {}).y > 7.5)
})

test('where two streets cross, the height is that of the one running your way', () => {
  const { city } = cityOf(way([0, 1000, 2000, 1000], [60, 60]), way([1000, 0, 1000, 2000], null, { flags: 0, kind: 4 }))
  assert.ok(city.roadAlong(100, -101, Math.PI / 2).y > 5.9, 'eastbound: up on the deck')
  assert.ok(city.roadAlong(101, -100, 0).y < 0.1, 'northbound: the street below')
})

test('no guardrail stands in the lane of a slip road', () => {
  const main = way([0, 1000, 2000, 1000], [30, 30], { width: 117 })
  // Leaves to the left (north, as the way runs east) at the same height.
  const slip = way([600, 1000, 1000, 1080, 1600, 1300], [30, 30, 30], { flags: F.oneway | F.link, width: 47 })
  const alone = cityOf(main), both = cityOf(main, slip)
  const rails = ({ city, tile }) => plan(tile, city).walls.filter((w) => w.item)
  const before = rails(alone), after = rails(both)
  assert.ok(before.length > 40 && after.length > 10 && after.length < before.length, `${before.length} pieces, then ${after.length}`)
  assert.ok(before.some((w) => inLane(both.city, w)), 'the slip road does cross the line of the rail')
  assert.ok(!after.some((w) => inLane(both.city, w)))
})

test('the street mirror drops pixels that are not a number before the cars share them', () => {
  const code = readFileSync(new URL('../public/reflect.js', import.meta.url), 'utf8')
  assert.match(code, /setRenderTarget\(raw\)[\s\S]*setRenderTarget\(cube, step\)\s*renderer\.render\(copy, flat\)/)
})

test('every face of a raised road has a normal, where its parapet tapers away too', async () => {
  const had = globalThis.document
  const ctx = new Proxy({}, { get: (t, k) => t[k] ?? (k === 'createImageData' || k === 'getImageData' ? (a, b, c, d) => ({ data: new Uint8ClampedArray(4 * (c ? c * d : a * b)) }) : k === 'measureText' ? () => ({ width: 10 }) : /Gradient/.test(k) ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => ((t[k] = v), true) })
  globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => ctx }) }
  try {
    const { createCity } = await import('../public/city.js')
    // From the ground up to 6 m and back: the parapet starts from nothing at both ends.
    const { city, tile } = cityOf(way([0, 1000, 200, 1000, 400, 1000, 600, 1000, 800, 1000], [0, 30, 60, 6, 0]))
    const view = createCity(new THREE.Scene(), { terrain: city.terrain, low: true })
    const it = view.parts(tile)
    let step
    do step = it.next(); while (!step.done)
    let faces = 0
    const look = (o) => {
      const n = o?.geometry?.attributes?.normal
      if (n) for (let i = 0; i < n.count; i++, faces++) assert.ok(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5, 'a normal of no length')
    }
    const root = step.value.isObject3D ? step.value : step.value.group
    root.traverse(look)
    assert.ok(faces > 100)
  } finally { globalThis.document = had }
})

test('a deck has no invisible wall across its joints', () => {
  // A wide deck that bends: the joint behind the car is not the edge of the road.
  const { city } = cityOf(way([0, 1000, 60, 1000, 160, 985, 260, 955], [60, 60, 60, 60], { width: 152 }))
  const c = makeCar(1, -100 + 5.6, Math.PI / 2)
  c.y = 6; c.vx = c.speed = 9
  for (let i = 0; i < 90 && c.x < 20; i++) {
    drive(c, { gas: 0.4, brake: 0, dir: 0 }, spec, { dt: 1 / 60, grip: 1 }, city)
    assert.ok(c.impact < 1.5, `stopped dead at ${c.x.toFixed(1)}`)
  }
  assert.ok(c.x > 12)
})

test('a small step up onto a deck is ridden over, not jumped in one frame', () => {
  const { city } = cityOf(way([0, 1000, 500, 1000], [30, 30]), way([500, 1000, 1500, 1000], [35, 35]))
  const c = makeCar(30, -101, Math.PI / 2)
  c.y = 3; c.vx = c.speed = 12
  let most = 0
  for (let i = 0; i < 240 && c.x < 70; i++) {
    const y = c.y
    drive(c, { gas: 0.4, brake: 0, dir: 0 }, spec, { dt: 1 / 60, grip: 1 }, city)
    most = Math.max(most, c.y - y)
  }
  assert.ok(Math.abs(c.y - 3.5) < 0.1 && most < 0.25, `up to ${most.toFixed(2)} m in a frame, at ${c.y.toFixed(2)}`)
})

test('the corrections still fit the map pack', () => {
  let ways = 0
  for (const id in FIXES) {
    const [x, y] = id.split('_').map(Number), t = mapTile(x, y), fix = FIXES[id]
    assert.equal(t.r?.length ?? 0, fix.n, id)
    for (const i in fix.r) {
      const [x0, y0, length, flat, rise] = fix.r[i], was = t.r[i][7]
      assert.deepEqual([was[0], was[1], was.length], [x0, y0, length], id + ' way ' + i)
      assert.ok(flat.length >= length && flat.every(Number.isInteger) && (!rise || rise.length === flat.length / 2), id + ' way ' + i)
      ways++
    }
    for (const i in fix.b) {
      const f = fix.b[i]
      assert.equal(t.b.length, fix.m, id)
      // Never left out: moved, trimmed (every piece an outline), or carried over the road.
      assert.ok(Array.isArray(f) ? f.length === 2 : f.p ? f.p.length && f.p.every((r) => r[0].length >= 6) : f > 4, id + ' building ' + i)
    }
  }
  assert.ok(ways > 1000)
})

test('City.add applies them, and only to the streets they were made from', () => {
  const id = Object.keys(FIXES).find((k) => Object.keys(FIXES[k].r).length), [x, y] = id.split('_').map(Number)
  const i = +Object.keys(FIXES[id].r)[0], [, , , flat] = FIXES[id].r[i]
  const has = (data) => { const c = new City(); c.scenery = false; return c.add(x, y, data).edges.some((e) => e.pts.length === flat.length && Math.abs(e.pts[0] - (x * 500 + flat[0] / 10)) < 0.01 && Math.abs(e.pts[flat.length - 2] - (x * 500 + flat.at(-2) / 10)) < 0.01) }
  const data = mapTile(x, y)
  assert.ok(has(data))
  const other = structuredClone(data)
  other.r[i][7][0] += 7
  assert.ok(!has(other))
})

test('a car rolls off a wide road onto the ramp that dips below its edge', () => {
  // The ramp leaves the wide road's left side and is 0.8 m lower where the road's edge passes over it.
  const { city } = cityOf(way([0, 1000, 1000, 1000], [40, 40], { width: 144 }), way([0, 1040, 1000, 1100], [32, 32], { flags: F.oneway | F.link, width: 60 }))
  // Within a metre of the road's edge (7.2 m out) and well inside the ramp.
  const on = city.surface(60, -107, 4, {})
  assert.ok(Math.abs(on.y - 3.2) < 0.05 && on.margin >= 1, `${on.y.toFixed(2)} m, ${on.margin.toFixed(2)} from an edge`)
  // In the middle of the road the car stays on the road.
  assert.ok(Math.abs(city.surface(60, -101, 4, {}).y - 4) < 0.05)
})

test('no car falls through the outside of a bend onto the deck below', () => {
  const high = way([0, 1000, 500, 1000, 900, 700], [120, 120, 120], { width: 116 }), low = way([500, 0, 500, 2000], [60, 60], { width: 116 })
  const { city } = cityOf(high, low)
  // The wedge at the joint that neither straight piece covers.
  assert.ok(Math.abs(city.surface(51, -103, 12, {}).y - 12) < 0.05)
  assert.ok(Math.abs(city.surface(51, -103, 6, {}).y - 6) < 0.05)
})

test('a street back down on the ground is not held up by its own raised joint', () => {
  const { city } = cityOf(way([0, 1000, 100, 1000, 200, 1000, 300, 1000], [0, 0, 0, 6], { flags: 0, width: 144, kind: 6 }))
  assert.equal(city.surface(19, -101, 0, {}).y, 0)
  const back = cityOf(way([0, 1000, 100, 1000, 140, 1000, 300, 1000], [6, 4, 0, 0], { flags: 0, width: 144, kind: 6 }))
  assert.equal(back.city.surface(15, -101, 0, {}).y, 0)
})

test('buildings the map puts on a road are all still there, and off it', () => {
  // A mall that only has to move, one that is trimmed, and a toll gate that belongs over the road.
  const at = (id, i) => { const [x, y] = id.split('_').map(Number), c = new City(); c.scenery = false; const data = mapTile(x, y), t = c.add(x, y, data); return { c, t, b: t.buildings[i], data } }
  const mall = at('-60_-40', 0), shift = FIXES['-60_-40'].b[0]
  assert.ok(Math.abs(mall.b.pts[0] - (-60 * 500 + (mall.data.b[0][5][0] + shift[0]) / 10)) < 0.01 && !mall.b.over)
  const cut = at('-6_-29', 0), pieces = FIXES['-6_-29'].b[0].p
  assert.equal(cut.t.buildings.length, cut.data.b.length + pieces.length - 1)
  assert.equal(cut.b.name, 'Cresta Shopping Centre')
  assert.ok(!cut.b.over && cut.b.base === 0)
  assert.ok(at('50_78', 0).b.over)
  for (const { c, t, b } of [mall, cut]) for (const e of t.edges) {
    if (e.kind > 7 || e.flags & F.tunnel) continue
    for (let i = 0; i < e.pts.length; i += 2) assert.notEqual(c.inBuilding(e.pts[i], e.pts[i + 1]), b)
  }
})
