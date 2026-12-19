// Mapped walls, fences, gates, booms, toll plazas and speed humps (public/barriers.js,
// tools/osm_barriers.py, tools/barrier_assets.py).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { CALMING, CAM_WARN, CROSSING, FUEL, KINDS, MASTS, MASONRY, PIECE, PROPS, RUNS, calmingRise, clear, createBarriers, decode, masonry, plan, planCamera } from '../public/barriers.js'
import { City, TILE } from '../public/roam.js'
import { load } from './tiles.mjs'

const { hypot, abs, PI, sin, cos, atan2 } = Math
const K = Object.fromEntries(KINDS.map((k, i) => [k, i]))
const tile = { id: '0_-1', tx: 0, ty: -1 } // x 0..500, z 0..500
// A row as barriers.json stores it: dm from the tile corner, y north, so z = -(ty * 500 + y / 10).
const row = (kind, h, look, pts) => [K[kind], round10(h), look, pts.flatMap(([x, z]) => [x * 10, (-z + 500) * 10])]
const point = (kind, [x, z], name = -1) => [K[kind], x * 10, (-z + 500) * 10, name]
function round10(h) { return Math.round(h * 10) }

// A fake city: one north-south street at x = 200 (8 m wide, two lanes), and a block of buildings
// around (100, 100) so that cells there count as town.
function city({ street = true, motorway = false, kind = 4 } = {}) {
  const e = { kind: motorway ? 0 : kind, width: motorway ? 11.7 : 8, lanes: motorway ? 3 : 2, flags: 0, lift: null }
  return {
    terrain: { height: () => 0 },
    cell: (cx, cz) => (cx >= 3 && cx <= 5 && cz >= 3 && cz <= 5 ? { walls: [{ building: { made: false } }] } : null),
    nearestRoad(x, z, reach = 30, filter) {
      if (!street || (filter && !filter(e))) return null
      const zz = Math.max(0, Math.min(500, z)), d = abs(x - 200)
      if (d > reach) return null
      // Northbound: heading 0, travelling towards -z.
      return { e, x: 200, z: zz, y: 0, d, h: 0, s: 500 - zz, seg: 0, t: 0 }
    },
  }
}

test('decode puts rows where the tile says, z south', () => {
  const d = decode([row('palisade', 1.8, -1, [[10, 20], [30, 20]]), point('boom', [50, 60])], tile)
  assert.deepEqual(d.lines[0].pts.map((v) => +v.toFixed(3)), [10, 20, 30, 20])
  assert.equal(d.lines[0].h, 1.8)
  assert.equal(d.points[0].kind, 'boom')
  assert.ok(abs(d.points[0].x - 50) < 1e-9 && abs(d.points[0].z - 60) < 1e-9)
})

test('masonry becomes thin outlines of at most PIECE metres, as thick as the wall', () => {
  const d = decode([row('wall', 2.1, 1, [[0, 0], [40, 0], [40, 25]]), row('palisade', 1.8, -1, [[0, 50], [10, 50]])], tile)
  const out = masonry(d, tile)
  assert.ok(out.length >= 5, 'a 65 m wall is at least five pieces')
  for (const p of out) {
    assert.equal(p.h, 2.1)
    assert.equal(p.look, 1)
    assert.equal(p.tile, tile.id)
    const n = p.pts.length / 2
    assert.ok(n >= 4 && n % 2 === 0)
    // Length along the middle: half the outline's perimeter, less the two ends.
    let per = 0
    for (let i = 0; i < n; i++) per += hypot(p.pts[2 * ((i + 1) % n)] - p.pts[2 * i], p.pts[2 * ((i + 1) % n) + 1] - p.pts[2 * i + 1])
    assert.ok((per - 2 * 0.23) / 2 <= PIECE + 0.5, `piece of ${(per / 2).toFixed(1)} m`)
    // The first and last points are the two faces of one end: the wall's thickness apart.
    assert.ok(abs(hypot(p.pts[0] - p.pts[2 * n - 2], p.pts[1] - p.pts[2 * n - 1]) - 0.23) < 0.01)
  }
  assert.ok(out.every((p) => MASONRY.has(p.kind)), 'fences are not masonry')
  // An untagged precast panel fence takes the precast finish.
  assert.equal(masonry(decode([row('panel', 1.8, -1, [[0, 0], [5, 0]])], tile), tile)[0].look, 2)
})

test('fences are laid as runs; an untyped fence is palisade in town and farm wire in the veld', () => {
  const d = decode([row('palisade', 2.4, -1, [[0, 0], [27.5, 0]]), row('fence', 1.8, -1, [[90, 100], [110, 100]]), row('fence', 1.2, -1, [[300, 400], [330, 400]])], tile)
  const p = plan(tile, city(), d)
  assert.equal(p.items.palisade.length, 10 + 7, 'ten panels of the palisade and seven of the town fence')
  assert.equal(p.items.farm.length, 10)
  // A 2.4 m palisade is the 1.8 m model stretched up.
  const m = p.items.palisade[0].m
  assert.ok(abs(m[5] - 2.4 / 1.8) < 1e-6)
  // Each panel is one wall piece, as tall as the fence.
  const own = p.walls.filter((w) => w.kind === 'palisade')
  assert.equal(own.length, 17)
  assert.equal(own[0].top, 2.4)
})

test('a wall or fence that crosses a street is open across it', () => {
  // The street at x = 200 is 8 m wide; a wall and a fence cross it.
  const d = decode([row('wall', 2, 0, [[150, 100], [250, 100]]), row('palisade', 1.8, -1, [[150, 300], [250, 300]])], tile)
  const runs = clear(d.lines[0].pts, city())
  assert.equal(runs.length, 2)
  assert.ok(abs(runs[0].at(-2) - 195.7) < 1.01 && abs(runs[1][0] - 204.3) < 1.01, `${runs[0].at(-2)} ${runs[1][0]}`)
  for (const p of masonry(d, tile, city())) for (let i = 0; i < p.pts.length; i += 2) assert.ok(abs(p.pts[i] - 200) > 4, 'no masonry on the street')
  const p = plan(tile, city(), d)
  for (const w of p.walls) assert.ok(abs(w.ax - 200) > 4 && abs(w.bx - 200) > 4, 'no fence panel on the street')
  assert.ok(p.items.palisade.length >= 32)
})

test('booms and gateways on a street stand open beside it; elsewhere they are left out', () => {
  const d = decode([point('boom', [201, 100]), point('roadgate', [199, 300]), point('boom', [400, 300]), point('boom', [200.5, 103])], tile)
  const p = plan(tile, city(), d)
  assert.equal(p.items.boom.length, 1, 'one boom: the second is the same gateway, the third is off the street')
  const b = p.items.boom[0]
  // On the left kerb (west of a northbound street), clear of the carriageway.
  assert.ok(b.x < 200 - 4, `boom at x ${b.x}`)
  assert.equal(p.items.pillar.length, 2)
  for (const q of p.items.pillar) assert.ok(abs(q.x - 200) > 4)
  // The gate leaf lies along the wall line, outside the road.
  const g = p.items.gate[0]
  assert.ok(abs(g.x - 200) > 4 + 2, `gate at x ${g.x}`)
  // Nothing that blocks stands on the carriageway.
  for (const bl of p.blocks) assert.ok(abs(bl.x - 200) - bl.r >= 4 - 1e-6, `${bl.kind} on the road`)
})

test('a toll plaza puts islands on the lane lines and a canopy over the road; a toll gantry spans the carriageway', () => {
  // Toll roads are primary roads or bigger: the plaza is on a two-lane primary.
  assert.equal(plan(tile, city(), decode([point('plaza', [205, 200])], tile)).items.canopy.length, 0, 'not on a minor street')
  const p = plan(tile, city({ kind: 2 }), decode([point('plaza', [205, 200]), point('plaza', [195, 230])], tile))
  assert.equal(p.items.canopy.length, 1, 'two nodes 30 m apart are one plaza')
  // Two lanes of 4 m: islands outside both edges and on the line between.
  assert.equal(p.items.booth.length, 3)
  const xs = p.items.booth.map((b) => b.x).sort((a, b) => a - b)
  assert.ok(xs[0] < 196 && abs(xs[1] - 200) < 1e-6 && xs[2] > 204)
  const islands = p.walls.filter((w) => w.kind === 'booth')
  assert.equal(islands.length, 3)
  for (const w of islands) assert.ok(abs(w.ax - w.bx) < 1e-6 && abs(w.az - w.bz) > 10, 'islands run along the road')

  const t = plan(tile, city({ motorway: true }), decode([point('tollgantry', [230, 250])], tile))
  assert.equal(t.items.tollgantry.length, 1)
  const legs = t.blocks.filter((b) => b.kind === 'tollgantry')
  assert.equal(legs.length, 2)
  for (const l of legs) assert.ok(abs(l.x - 200) > 11.7 / 2, 'legs stand off the carriageway')
  // Readers face the oncoming (southbound-looking) traffic: front (+z) towards +z for a northbound road.
  assert.ok(t.items.tollgantry[0].m[10] > 0.99)
})

test('a filling station: canopy set back off the road over its islands, a price sign at the kerb', () => {
  const forecourts = (p) => p.items.forecourt1.length + p.items.forecourt2.length + p.items.forecourt3.length
  const totems = (p) => p.items.totem1.length + p.items.totem2.length + p.items.totem3.length
  // Mapped 15 m east of the street's middle, and again 20 m along it (the forecourt's outline and its
  // node): one station.
  const p = plan(tile, city(), decode([point('fuel', [215, 250]), point('fuel', [215, 270])], tile))
  assert.equal(forecourts(p), 1)
  assert.equal(totems(p), 1)
  const c = [...p.items.forecourt1, ...p.items.forecourt2, ...p.items.forecourt3][0]
  assert.ok(abs(c.x - 215) < 1e-9 && abs(c.z - 250) < 1e-9)
  // The canopy's long side runs along the street (north-south here): its x axis is along z.
  assert.ok(abs(c.m[0]) < 1e-9 && abs(abs(c.m[2]) - 1) < 1e-9)
  // Twelve island blocks, none on the 8 m carriageway; the sign at the kerb beyond the canopy's end.
  const islands = p.blocks.filter((b) => b.kind === 'fuel')
  assert.equal(islands.length, 12)
  assert.ok(islands.every((b) => abs(b.x - 200) > 4 + b.r))
  const sign = [...p.items.totem1, ...p.items.totem2, ...p.items.totem3][0]
  assert.ok(abs(sign.x - 205.6) < 1e-9 && abs(abs(sign.z - 250) - (FUEL.long / 2 + 2)) < 1e-9)
  // Mapped on the street itself: the canopy still stands clear of it.
  const q = plan(tile, city(), decode([point('fuel', [202, 250])], tile))
  const k = [...q.items.forecourt1, ...q.items.forecourt2, ...q.items.forecourt3][0]
  assert.ok(k.x - FUEL.deep / 2 >= 4 + 3 - 1e-9, `canopy edge at ${k.x - FUEL.deep / 2}`)
  // Under a canopy the map has (an OSM roof, 30 by 14 m along the street): two rows of two islands.
  const roof = { made: false, src: 3, h: 5, kind: 11, g: 0, pts: [208, 235, 222, 235, 222, 265, 208, 265] }
  const mapped = { ...city(), inBuilding: (x, z) => (x > 208 && x < 222 && z > 235 && z < 265 ? roof : null) }
  const m = plan(tile, mapped, decode([point('fuel', [215, 250])], tile))
  assert.equal(forecourts(m), 0)
  assert.equal(m.items.pumps.length, 4)
  assert.ok(m.items.pumps.every((u) => abs(u.x - 215) > 2 && abs(u.x - 215) < 3 && abs(abs(u.z - 250) - 6) < 1e-9))
  // Where a low machine-traced outline covers the point (likely the canopy), only the sign.
  const traced = { ...city(), inBuilding: (x, z) => (abs(x - 215) < 10 && abs(z - 250) < 6 ? { made: false, src: 6, h: 6 } : null) }
  const t = plan(tile, traced, decode([point('fuel', [215, 250])], tile))
  assert.equal(forecourts(t), 0)
  assert.equal(totems(t), 1)
  // Not on a freeway.
  assert.equal(totems(plan(tile, city({ motorway: true }), decode([point('fuel', [215, 250])], tile))), 0)
})

test('a level crossing: a post on the left kerb of each approach, facing the traffic, off the road', () => {
  const p = plan(tile, city(), decode([point('railcross', [200, 300]), point('railcross', [200.5, 304])], tile))
  assert.equal(p.items.railcross.length, 2, 'one crossing, two posts')
  const [a, b] = p.items.railcross.sort((u, v) => u.x - v.x)
  // Northbound traffic meets the west post 5 m before the line; its crossbuck faces south, at them.
  assert.ok(abs(a.x - 195.4) < 1e-9 && abs(a.z - 305) < 1e-9)
  assert.ok(abs(a.m[8]) < 1e-9 && abs(a.m[10] - 1) < 1e-9)
  assert.ok(abs(b.x - 204.6) < 1e-9 && abs(b.z - 295) < 1e-9)
  assert.ok(abs(b.m[10] + 1) < 1e-9)
  assert.ok(p.blocks.filter((k) => k.kind === 'railcross').every((k) => abs(k.x - 200) > 4 + k.r))
})

test('a bus stop: a pole at the kerb on its side, a shelter facing the road where mapped or now and then', () => {
  // A shelter mapped east of the street: its open front to the road, the pole at its end.
  const p = plan(tile, city(), decode([point('shelter', [207, 250]), point('stop', [207, 258])], tile))
  assert.equal(p.items.shelter.length, 1, 'one stop for the two points 8 m apart')
  const sh = p.items.shelter[0]
  assert.ok(abs(sh.x - 206.1) < 1e-9 && abs(sh.z - 250) < 1e-9)
  assert.ok(abs(sh.m[8] + 1) < 1e-9 && abs(sh.m[10]) < 1e-9, 'facing west, at the road')
  assert.equal(p.items.busstop.length, 1)
  assert.ok(abs(p.items.busstop[0].x - 204.6) < 1e-9 && abs(abs(p.items.busstop[0].z - 250) - 2.6) < 1e-9)
  assert.ok(p.blocks.every((b) => abs(b.x - 200) >= 4 + b.r))
  // Mapped with no shelter: a pole only. Mapped on the road itself: on its left kerb (west, northbound).
  const q = plan(tile, city(), decode([point('busstop', [207, 100]), point('busstop', [200.2, 300])], tile))
  assert.equal(q.items.shelter.length, 0)
  assert.deepEqual(q.items.busstop.map((b) => b.x).sort(), [195.4, 204.6])
  // Untagged: shelters on about a third of main-road stops.
  const many = Array.from({ length: 30 }, (_, i) => point('stop', [207, 10 + i * 16]))
  const n = plan(tile, city({ kind: 3 }), decode(many, tile)).items.shelter.length
  assert.ok(n >= 4 && n <= 18, `${n} of 30`)
  // None on a freeway.
  assert.equal(plan(tile, city({ motorway: true }), decode([point('shelter', [210, 250])], tile)).items.busstop.length, 0)
})

test('a mast: where mapped, its tagged build and height, moved off the street, never in a building', () => {
  const mast = ([x, z], build = 0, h = 0) => [...point('mast', [x, z]), build, h * 10]
  const p = plan(tile, city(), decode([mast([100, 300], 1, 36), mast([110, 305]), mast([150, 50], 2)], tile))
  assert.equal(p.items.mastlattice.length, 1, 'the second, 11 m away, is the same site')
  const m = p.items.mastlattice[0]
  assert.ok(abs(m.x - 100) < 1e-9 && abs(m.z - 300) < 1e-9)
  assert.ok(abs(m.m[5] - 36 / MASTS.mastlattice) < 1e-9, 'stretched to its tagged 36 m')
  assert.equal(p.items.mastpole.length + p.items.mastpalm.length, 1, 'a tagged monopole: plain or palm')
  // The tower's foot and its cabinet stop a car.
  assert.equal(p.blocks.filter((b) => b.kind === 'mast').length, 4)
  // Mapped on the street, east of its middle: moved clear of it to the east.
  const q = plan(tile, city(), decode([mast([201, 200], 1)], tile))
  assert.ok(q.items.mastlattice[0].x >= 200 + 4 + 1.7 + 1, `at ${q.items.mastlattice[0].x}`)
  // Inside a building (a landmark tower the pack draws): none.
  const built = { ...city(), inBuilding: (x, z) => (abs(x - 100) < 8 && abs(z - 300) < 8 ? { made: false } : null) }
  const b = plan(tile, built, decode([mast([100, 300], 1)], tile))
  assert.equal(b.items.mastlattice.length + b.items.mastpole.length + b.items.mastpalm.length, 0)
})

test('a toll gantry beside a slip road spans the slip road rather than standing in it', () => {
  // A northbound freeway at x = 200 and its on-ramp alongside on the left (west), at x = 193.
  const fw = { kind: 0, width: 11.7, lanes: 3, flags: 0, lift: null }, ramp = { kind: 0, width: 4.7, lanes: 1, flags: 64, lift: null }
  const two = {
    terrain: { height: () => 0 },
    cell: () => null,
    nearestRoad(x, z, reach = 30, filter) {
      const hits = [[fw, 200], [ramp, 193]].filter(([e, cx]) => (!filter || filter(e)) && abs(x - cx) <= reach)
        .map(([e, cx]) => ({ e, x: cx, z, y: 0, d: abs(x - cx), h: 0, lift: 0 }))
      return hits.sort((p, q) => p.d - q.d)[0] ?? null
    },
  }
  const p = plan(tile, two, decode([point('tollgantry', [200, 250], 0)], tile, ['Test']))
  assert.equal(p.items.tollgantry.length, 1)
  const legs = p.blocks.filter((b) => b.kind === 'tollgantry')
  assert.equal(legs.length, 2)
  for (const l of legs) {
    assert.ok(abs(l.x - 200) > 11.7 / 2 + l.r, `leg at x ${l.x} is on the freeway`)
    assert.ok(abs(l.x - 193) > 4.7 / 2 + l.r, `leg at x ${l.x} is on the ramp`)
  }
  assert.ok(legs.some((l) => l.x < 193), 'the outer leg is beyond the ramp')
})

test('collide: a slow nudge glances off a palisade, a hard hit flattens a panel, guardrail always holds', () => {
  const data = { tiles: { [tile.id]: [row('palisade', 1.8, -1, [[0, 100], [27.5, 100]]), row('guardrail', 0.75, -1, [[0, 200], [40, 200]])] }, names: [] }
  const b = createBarriers({ data })
  b.add(tile, city({ street: false }))
  // Driving south (+z) into the palisade at 3 m/s: pushed back, still upright.
  let car = { x: 10, z: 99.2, y: 0, vx: 0, vz: 3 }
  let hits = b.collide(car, 0.9)
  assert.equal(hits.length, 1)
  assert.equal(hits[0].broke, false)
  assert.ok(car.z <= 100 - 0.9 - 0.08 + 1e-6 && car.vz < 0)
  // At 20 m/s it goes through: the panel lies flat and the car keeps most of its speed.
  car = { x: 10, z: 99.2, y: 0, vx: 0, vz: 20 }
  hits = b.collide(car, 0.9)
  assert.equal(hits[0].broke, true)
  assert.ok(car.vz > 12 && car.vz < 20)
  assert.equal(b.collide({ x: 10, z: 99.2, y: 0, vx: 0, vz: 20 }, 0.9).length, 0, 'the flattened panel no longer blocks')
  // The panel lies on the far side from the car: its up axis now points south (+z), away from it.
  b.update({ x: 10, z: 100 })
  const panels = b.group.children.find((m) => m.name === 'barrier-palisade')
  const flat = [...Array(panels.count).keys()].map((i) => panels.instanceMatrix.array.slice(16 * i, 16 * i + 16)).filter((m) => abs(m[5]) < 1e-6)
  assert.equal(flat.length, 1, 'one panel lies flat')
  assert.ok(flat[0][6] > 0.9)
  // Guardrail: no speed is enough.
  car = { x: 20, z: 199.3, y: 0, vx: 0, vz: 40 }
  hits = b.collide(car, 0.9)
  assert.equal(hits[0].broke, false)
  assert.ok(car.vz < 0)
  // A car flying over a fence is not stopped by it.
  assert.equal(b.collide({ x: 5, z: 99.2, y: 3, vx: 0, vz: 3 }, 0.9).length, 0)
  b.dispose()
})

test('covers() finds a mapped wall along a frontage and nothing where there is none', () => {
  const data = { tiles: { [tile.id]: [row('wall', 2, 0, [[0, 50], [60, 50]])] }, names: [] }
  const b = createBarriers({ data })
  b.add(tile, city({ street: false }))
  assert.equal(b.covers(10, 52, 24, 52), true)
  assert.equal(b.covers(10, 60, 24, 60), false)
  assert.equal(b.covers(50, 52, 64, 52), false, 'one end past the end of the wall')
  // Masonry is for the City, so it is not drawn or collided here.
  assert.equal(b.collide({ x: 10, z: 49.5, y: 0, vx: 0, vz: 5 }, 0.9).length, 0)
  assert.equal(b.pieces(tile).length, 5)
  b.remove(tile)
  assert.equal(b.covers(10, 52, 24, 52), false)
  b.dispose()
})

// The shipped files.
const file = JSON.parse(readFileSync(new URL('../public/map/barriers.json', import.meta.url)))
const idx = JSON.parse(readFileSync(new URL('../public/map/tiles.idx.json', import.meta.url)))
test('speed humps lie across the street they are mapped on, kerb to kerb, and never on a freeway', () => {
  const d = decode([point('hump', [200.4, 250]), point('hump', [200, 251]), point('bump', [200, 150]), point('table', [200, 350]), point('hump', [230, 300])], tile)
  const p = plan(tile, city({ kind: 6 }), d)
  // The second hump node a metre from the first is the same hump; the one 30 m off the street is no hump.
  // A 'bump' on a public street is the round-top street hump it is in South Africa.
  assert.equal(p.items.hump.length, 2)
  assert.equal(p.items.bump.length, 0)
  assert.equal(p.items.table.length, 1)
  assert.equal(p.humps.length, 3)
  // In a car park it is a short bump.
  assert.equal(plan(tile, city({ kind: 8 }), decode([point('bump', [200, 150])], tile)).items.bump.length, 1)
  const h = p.humps.find((u) => u.kind === 'hump' && u.z === 250)
  // On the street's middle line, as wide as the street.
  assert.ok(abs(h.x - 200) < 1e-9 && abs(h.z - 250) < 1e-9)
  // Kerb to kerb, less the guideline's drainage gap of 150 mm at each side.
  assert.ok(abs(h.w - 7.7) < 1e-9)
  // The model's x axis spans the street (east-west, as the street runs north-south), its y is up.
  const m = p.items.hump.find((q) => q.z === 250).m
  assert.ok(abs(hypot(m[0], m[1], m[2]) - 7.7) < 1e-9 && abs(m[2]) < 1e-9)
  assert.ok(abs(m[5] - 1) < 1e-9)
  // A freeway gets no humps; a rumble strip may be on any road.
  const fw = plan(tile, city({ motorway: true }), decode([point('hump', [200, 250]), point('rumble', [200, 300])], tile))
  assert.equal(fw.humps.length, 1)
  assert.equal(fw.humps[0].kind, 'rumble')
})

test('humps lift a car by their profile, averaged over its two axles', () => {
  const H = CALMING.hump.high, L = CALMING.hump.len
  assert.equal(calmingRise('hump', 0), H)
  assert.equal(calmingRise('hump', L / 2), 0)
  // The round-top hump is a segment of a circle: 100 mm over a 3.7 m chord is a radius of 17.16 m.
  const R = (L * L) / (8 * H) + H / 2
  assert.ok(abs(R - 17.16) < 0.01)
  assert.ok(abs(calmingRise('hump', L / 4) - (Math.sqrt(R * R - (L / 4) ** 2) - (R - H))) < 1e-12)
  assert.ok(calmingRise('hump', L / 2 - 0.01) > 0 && calmingRise('hump', L / 2 - 0.01) < 0.003)
  assert.equal(calmingRise('table', 0.5), CALMING.table.high)
  assert.ok(abs(calmingRise('table', 1.95) - CALMING.table.high / 2) < 1e-12, 'halfway up a 1:15 ramp')
  assert.ok(abs((CALMING.table.len - CALMING.table.top) / 2 / CALMING.table.high - 15) < 1e-9)
  assert.equal(calmingRise('rumble', -1.25), CALMING.rumble.high, 'on the first bar')
  assert.equal(calmingRise('rumble', -1.0), 0, 'between bars')
  const data = { kinds: KINDS, names: [], tiles: { [tile.id]: [point('hump', [200, 250])] } }
  const b = createBarriers({ data, load: false })
  b.add(tile, city({ kind: 6 }))
  assert.equal(b.rise(200, 250), H, 'at the crown')
  assert.equal(b.rise(203.8, 250), H, 'it runs nearly kerb to kerb')
  assert.equal(b.rise(203.95, 250), 0, 'the drainage gap')
  assert.equal(b.rise(200, 252), 0, 'past it')
  // Driving along the street with the hump under the middle of the car: the axles are 1.3 m either
  // side, low on its slopes. Crossing it sideways both axles are on the crown.
  assert.ok(abs(b.rise(200, 250, 0) - calmingRise('hump', 1.3)) < 1e-12)
  assert.equal(b.rise(200, 250, PI / 2), H)
  // Front axle on the crown, rear one off: half the height.
  assert.ok(abs(b.rise(200, 251.3, 0) - H / 2) < 1e-12)
  assert.equal(b.humps(200, 240, 20).length, 1)
  assert.equal(b.humps(200, 200, 20).length, 0)
  // Nothing to stop a car: humps are not walls or blocks.
  assert.equal(b.collide({ x: 200, z: 250, y: 0, vx: 0, vz: -20 }, 0.9).length, 0)
  b.remove(tile)
  assert.equal(b.rise(200, 250), 0)
})

test('barriers.json: only tiles of the map, known kinds, numbers in range, no operator or brand names', () => {
  assert.deepEqual(file.kinds, KINDS)
  assert.match(file.sources.data, /OpenStreetMap contributors, ODbL/)
  let lines = 0
  for (const [key, rows] of Object.entries(file.tiles)) {
    assert.ok(key in idx, key)
    for (const r of rows) {
      assert.ok(r[0] >= 0 && r[0] < KINDS.length)
      if (Array.isArray(r[3])) {
        lines++
        assert.ok(r[1] >= 3 && r[1] <= 80, `height ${r[1]} dm`)
        assert.ok(r[3].length >= 4 && r[3].every((v) => v >= 0 && v <= 5000))
      } else assert.ok(r[1] >= 0 && r[1] <= 5000 && r[2] >= 0 && r[2] <= 5000)
    }
  }
  assert.ok(lines > 10000)
  assert.ok(file.stats.wall.km > 500 && file.stats.boom.pieces > 1000)
  assert.doesNotMatch(JSON.stringify(file.names), /e-?toll|sanral|bakwena|concession|N3TC/i)
  assert.ok(file.names.includes('Pumulani Plaza'))
  assert.ok(file.stats.hump.pieces + file.stats.bump.pieces > 3000, 'the mapped speed humps')
  assert.ok(file.stats.fuel.pieces > 1000 && file.stats.railcross.pieces > 800, 'filling stations and level crossings')
  assert.ok(file.stats.stop.pieces + file.stats.shelter.pieces > 1000 && file.stats.mast.pieces > 800, 'bus stops and masts')
  assert.match(file.sources.calming.join(' '), /3\.7 m/)
})

test('barrier props: every one present, within its triangle budget and the size barriers.js assumes', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/assets/barrier-props.json', import.meta.url)))
  const byName = Object.fromEntries(meta.props.map((p) => [p.name, p]))
  for (const name of PROPS) assert.ok(byName[name], name)
  const budget = { palisade: 140, mesh: 70, farm: 40, hedge: 160, gate: 170, pillar: 110, bollard: 50, block: 80, boom: 170, booth: 260, canopy: 60, tollgantry: 320, guardrail: 120, jersey: 60,
    hump: 150, bump: 130, table: 60, rumble: 40 }
  // The pylons' budgets are checked in tests/power.test.mjs.
  for (const p of meta.props) if (p.name in budget) assert.ok(p.triangles <= budget[p.name], `${p.name}: ${p.triangles}`)
  for (const [kind, spec] of Object.entries(RUNS)) {
    const p = byName[spec.prop]
    assert.ok(abs(p.max[0] - p.min[0] - spec.run) < 0.2, `${kind} runs ${p.max[0] - p.min[0]} m, not ${spec.run}`)
    assert.ok(abs(p.max[1] - spec.tall) < 0.1, `${kind} stands ${p.max[1]} m, not ${spec.tall}`)
    assert.ok(abs(p.min[1]) < 0.06, `${kind} foot at ${p.min[1]}`)
  }
  // The forecourt is laid out as barriers.js places its islands.
  assert.deepEqual(meta.fuel, FUEL)
  for (const n of [1, 2, 3]) {
    const f = byName['forecourt' + n]
    assert.ok(abs(f.max[0] - f.min[0] - FUEL.long) < 0.1 && abs(f.max[2] - f.min[2] - FUEL.deep) < 0.1, `forecourt${n}`)
    // Eight dispensers with screens, nozzles and hoses under each canopy.
    assert.ok(f.triangles <= 1500 && byName['totem' + n].triangles <= 80)
  }
  assert.ok(abs(byName.pumps.max[0] - byName.pumps.min[0] - FUEL.island[0]) < 0.1 && byName.pumps.triangles <= 400)
  // Masts as tall as barriers.js stretches them from; bus stops within budget.
  assert.deepEqual(meta.masts, MASTS)
  for (const [name, h] of Object.entries(MASTS)) assert.ok(byName[name].max[1] >= h && byName[name].max[1] <= h + 2.5, `${name}: ${byName[name].max[1]}`)
  const more = { busstop: 60, shelter: 260, mastlattice: 520, mastpole: 220, mastpalm: 300 }
  for (const [name, most] of Object.entries(more)) assert.ok(byName[name].triangles <= most, `${name}: ${byName[name].triangles}`)
  assert.ok(abs(byName.shelter.max[0] - byName.shelter.min[0] - 4.3) < 0.1, 'the shelter is 4 m with its roof over')
  assert.ok(byName.railcross.triangles <= 200)
  // The humps are drawn with the profile barriers.js lifts cars by: same table, 1 m wide to stretch.
  assert.deepEqual(meta.calming, CALMING)
  for (const kind of Object.keys(CALMING)) {
    const p = byName[kind]
    assert.ok(abs(p.max[0] - p.min[0] - 1) < 1e-6, `${kind} is ${p.max[0] - p.min[0]} m wide`)
    assert.ok(abs(p.max[2] - p.min[2] - CALMING[kind].len) < 0.4, `${kind} is ${p.max[2] - p.min[2]} m long`)
    assert.ok(p.max[1] >= CALMING[kind].high - 1e-6 && p.max[1] <= CALMING[kind].high + 0.006, `${kind} top ${p.max[1]}`)
  }
})

test('a speed camera: on the left kerb of the way it measures, lens to the oncoming cars, a board 150 m before', () => {
  // Northbound (heading 0, towards -z): the left kerb is west of the street at x = 200 (8 m wide).
  const q = planCamera([200, 300, 0, 60], city())
  assert.ok(abs(q.cam.x - 195.1) < 1e-9 && abs(q.cam.z - 300) < 1e-9)
  assert.ok(abs(q.cam.m[8]) < 1e-9 && abs(q.cam.m[10] - 1) < 1e-9, 'the lens looks south, at the cars coming')
  assert.equal(q.signs.length, 1)
  assert.ok(abs(q.signs[0].x - 195.3) < 1e-9 && abs(q.signs[0].z - (300 + CAM_WARN)) < 1e-9 && abs(q.signs[0].m[10] - 1) < 1e-9)
  // Southbound: the east kerb, the board to the north.
  const s = planCamera([200, 300, 180, 60], city())
  assert.ok(abs(s.cam.x - 204.9) < 1e-9 && abs(s.cam.m[10] + 1) < 1e-9 && abs(s.signs[0].z - (300 - CAM_WARN)) < 1e-9)
  // No direction mapped: it measures both ways, a board on each approach.
  const both = planCamera([200, 300, null, null], city())
  assert.deepEqual(both.signs.map((g) => Math.round(g.z)).sort(), [150, 450])
  // Solid poles, off the carriageway.
  assert.ok(both.blocks.every((b) => abs(b.x - 200) > 4 + b.r))
  // Not until the camera's tile is loaded; a board whose tile is not in yet waits; never without a road.
  assert.equal(planCamera([200, 300, null, null], city(), (x, z) => z < 200), null)
  const part = planCamera([200, 300, null, null], city(), (x, z) => z > 200)
  assert.equal(part.signs.length, 1)
  assert.equal(part.waiting, 1)
  assert.equal(planCamera([200, 300, 0, 60], city({ street: false })), null)
  // createBarriers lays it out once the tiles under it are in, and drops it with them.
  const b = createBarriers({ data: { kinds: KINDS, names: [], tiles: {} }, cameras: { cameras: [[200, 300, 0, 60]] }, load: false })
  b.add(tile, city())
  assert.equal(b.speedCameras().length, 1)
  assert.equal(b.collide({ x: 195.1, z: 301, y: 0, vx: 0, vz: -10 }, 0.9)[0]?.kind, 'speedcam')
  b.update({ x: 200, z: 300 })
  assert.equal(b.group.getObjectByName('barrier-speedcam').count, 1)
  assert.equal(b.group.getObjectByName('barrier-camsign').count, 1)
  b.remove(tile)
  assert.equal(b.speedCameras().length, 0)
  // Across a tile edge: the camera comes with its own tile, its far board with the next one.
  const north = { id: '0_0', tx: 0, ty: 0 } // z -500..0
  const c2 = createBarriers({ data: { kinds: KINDS, names: [], tiles: {} }, cameras: { cameras: [[200, 60, 180, 60]] }, load: false })
  c2.add(tile, city())
  assert.equal(c2.speedCameras()[0].signs.length, 0, 'the board 150 m north waits for its tile')
  c2.add(north, city())
  assert.equal(c2.speedCameras().length, 1)
  assert.equal(c2.speedCameras()[0].signs.length, 1)
  assert.equal(c2.collide({ x: 204.9, z: 59, y: 0, vx: 0, vz: 10 }, 0.9).length, 1, 'filed once, not twice')
})

test('cameras.json: every mapped camera finds its carriageway on the map, boards on its approaches', () => {
  const rows = JSON.parse(readFileSync(new URL('../public/map/cameras.json', import.meta.url))).cameras
  assert.ok(rows.length >= 10)
  let boards = 0
  for (const row of rows) {
    const c = new City()
    c.scenery = false
    load(c, Math.floor(row[0] / TILE), Math.floor(-row[1] / TILE), 1)
    const q = planCamera(row, c)
    assert.ok(q, `camera at ${row[0]}, ${row[1]}`)
    // Within 25 m of where it is mapped, beside the road and not on it.
    assert.ok(hypot(q.cam.x - row[0], q.cam.z - row[1]) < 15, `camera ${row[0]}, ${row[1]} moved ${hypot(q.cam.x - row[0], q.cam.z - row[1])} m`)
    for (const p of [q.cam, ...q.signs]) {
      const r = c.nearestRoad(p.x, p.z, 20, (e) => e.kind < 10, p.y)
      assert.ok(!r || r.d > r.e.width / 2 + 0.3, `${row[0]}, ${row[1]}: a post stands in the road`)
    }
    if (row[2] !== null) assert.ok(Math.cos(q.cam.h - (row[2] * PI) / 180) > 0.5, 'facing the way it is mapped')
    boards += q.signs.length
  }
  assert.ok(boards >= rows.length, `${boards} boards for ${rows.length} cameras`)
})

test('a level crossing comes alive for a train: the boom swings down over the road, the lamps flash, then all goes back', () => {
  const data = { kinds: KINDS, names: [], tiles: { [tile.id]: [point('railcross', [200, 300])] } }
  const b = createBarriers({ data, load: false })
  b.add(tile, city())
  const mesh = (name) => b.group.children.find((m) => m.name === 'barrier-' + name)
  const boomTip = (k) => {
    // The tip of the boom (4.5 m up its own axis) where the instance puts it.
    const m = new THREE.Matrix4().fromArray(mesh('railboom').instanceMatrix.array, k * 16)
    return new THREE.Vector3(0, 4.5, 0).applyMatrix4(m)
  }
  let t = 100
  b.update({ x: 200, z: 300, time: t })
  assert.equal(mesh('railboom').count, 2, 'a boom on each post, raised')
  assert.equal(mesh('raillamp').count, 0, 'dark')
  assert.ok(boomTip(0).y > 5.5)
  assert.deepEqual(b.crossings(200, 300).map((c) => c.down), [false])
  // No train-spotter set: nothing moves however long it runs.
  for (let i = 0; i < 100; i++) b.update({ x: 200, z: 300, time: (t += 0.1) })
  assert.ok(boomTip(0).y > 5.5)
  let asked = null
  b.trainNear = (x, z, r) => { asked = [x, z, r]; return true }
  for (let i = 0; i < 25; i++) b.update({ x: 200, z: 300, time: (t += 0.1) })
  assert.ok(abs(asked[0] - 200) < 1e-9 && abs(asked[1] - 300) < 1e-9 && asked[2] === CROSSING.warn)
  assert.equal(mesh('raillamp').count, 2, 'one lamp lit on each post at a time')
  for (let i = 0; i < 30; i++) b.update({ x: 200, z: 300, time: (t += 0.1) })
  assert.ok(b.crossings(200, 300)[0].down)
  // Down: the tip is at the pivot's height, out over the street (x = 200 ± 4 m), not beyond its far kerb.
  for (const k of [0, 1]) {
    const tip = boomTip(k)
    assert.ok(abs(tip.y - CROSSING.pivot[1]) < 0.05, 'level')
    assert.ok(abs(tip.x - 200) < 4, 'over the road: ' + tip.x.toFixed(2))
  }
  // The lamps take turns.
  const lampAt = () => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(mesh('raillamp').instanceMatrix.array, 0))
  const a = lampAt()
  b.update({ x: 200, z: 300, time: (t += CROSSING.flash) })
  assert.ok(lampAt().distanceTo(a) > 0.5)
  // The train has gone: it rises and the lamps go dark.
  b.trainNear = () => false
  for (let i = 0; i < 60; i++) b.update({ x: 200, z: 300, time: (t += 0.1) })
  assert.ok(boomTip(0).y > 5.5)
  assert.equal(mesh('raillamp').count, 0)
  // A spotter that throws is treated as no train.
  b.trainNear = () => { throw Error('boom') }
  b.update({ x: 200, z: 300, time: (t += 0.1) })
  assert.ok(!b.crossings(200, 300)[0].down)
  b.dispose()
})
