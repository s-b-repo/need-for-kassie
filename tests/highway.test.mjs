// Freeway furniture (public/highway.js, tools/highway_assets.py) and the freeway research files
// (public/map/n1.json and n14.json, tools/n1_research.py).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, createHighway, motorway, lit, RUN, KINDS } from '../public/highway.js'
import { flags as F } from '../public/roam.js'
import { streetPack } from '../public/streetPack.js'

const { hypot, atan2, abs, PI, cos, sin } = Math

function edge(pts, { kind = 0, width = 15.2, lanes = 4, flags = F.oneway, lift = null } = {}) {
  const cum = [0]
  for (let i = 2; i < pts.length; i += 2) cum.push(cum.at(-1) + hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]))
  return { kind, width, lanes, flags, lift, pts: Float64Array.from(pts), cum, len: cum.at(-1), name: '' }
}
// Just enough of roam.js's City: the nearest road, its height (flat ground) and no buildings.
function city(edges, inBuilding = () => false) {
  return {
    roadY: () => 0,
    inBuilding,
    nearestRoad(x, z, reach = 30, filter) {
      let best = null, bd = reach
      for (const e of edges) {
        if (filter && !filter(e)) continue
        const p = e.pts
        for (let s = 0; s + 3 < p.length; s += 2) {
          const ax = p[s], az = p[s + 1], dx = p[s + 2] - ax, dz = p[s + 3] - az, l2 = dx * dx + dz * dz
          const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
          const px = ax + dx * t, pz = az + dz * t, d = hypot(x - px, z - pz)
          if (d < bd) bd = d, best = { e, seg: s / 2, t, x: px, z: pz, y: 0, d, s: e.cum[s / 2] + Math.sqrt(l2) * t, h: atan2(dx, -dz) }
        }
      }
      return best
    },
  }
}
// Tile (0, -1) covers x 0..500 and z 0..500.
const tileOf = (edges) => ({ tx: 0, ty: -1, edges })
// A north-south freeway: northbound on the west, southbound on the east, centres 20 m apart.
const north = (o) => edge([200, 480, 200, 20], o)
const south = (o) => edge([220, 20, 220, 480], o)
const ends = (it) => {
  const m = it.m
  return [[m[12] - (m[0] * RUN) / 2, m[14] - (m[2] * RUN) / 2], [m[12] + (m[0] * RUN) / 2, m[14] + (m[2] * RUN) / 2]]
}

test('a dual carriageway gets one barrier down the middle of the median, lit by masts standing on it', () => {
  const edges = [north(), south()], out = plan(tileOf(edges), city(edges))
  const { median, mast, lamp } = out.items
  assert.ok(median.length >= 114 && median.length <= 116, `${median.length} pieces`)
  for (const it of median) assert.ok(abs(it.x - 210) < 0.01, `barrier at x ${it.x}`)
  // Pieces meet end to end.
  const sorted = [...median].sort((a, b) => a.z - b.z)
  for (let i = 1; i < sorted.length; i++) {
    const a = ends(sorted[i - 1]), b = ends(sorted[i])
    const gap = Math.min(...a.flatMap((p) => b.map((q) => hypot(p[0] - q[0], p[1] - q[1]))))
    assert.ok(gap < 0.01, `pieces ${i - 1} and ${i} are ${gap.toFixed(3)} m apart`)
  }
  assert.equal(out.walls.length, median.length)
  assert.ok(mast.length >= 9 && mast.length <= 10, `${mast.length} masts`)
  for (const it of mast) assert.ok(abs(it.x - 210) < 0.01)
  assert.equal(lamp.length, 0)
  // A pool of light under each arm, over each carriageway.
  assert.equal(out.pools.length, 2 * mast.length)
  assert.ok(out.pools.some((q) => q.x < 210) && out.pools.some((q) => q.x > 210))
})

test('a rural two-lane freeway is dark: no masts or lamps, delineators along its verge', () => {
  const o = { lanes: 2, width: 8.2 }, edges = [north(o), south(o)], out = plan(tileOf(edges), city(edges))
  assert.equal(out.items.mast.length + out.items.lamp.length, 0)
  assert.ok(out.items.median.length > 100)
  const posts = out.items.delineator.length + out.items.sos.length
  assert.ok(posts >= 16 && posts <= 20, `${posts} posts`)
  // Northbound posts stand on the west verge, southbound on the east, facing the traffic.
  for (const it of out.items.delineator) assert.ok(it.x < 200 - 4.1 + 0.01 || it.x > 220 + 4.1 - 0.01, `post at ${it.x}`)
  assert.ok(lit({ flags: F.lit, lanes: 2 }) && !lit({ flags: 0, lanes: 2 }) && lit({ flags: 0, lanes: 4 }))
})

test('a lit carriageway with nothing beside it gets lamps on its left verge, arms over the road', () => {
  const edges = [north({ lanes: 3, width: 11.7 })], out = plan(tileOf(edges), city(edges))
  assert.equal(out.items.median.length, 0)
  assert.equal(out.items.mast.length, 0)
  assert.ok(out.items.lamp.length >= 8)
  for (const it of out.items.lamp) {
    assert.ok(abs(it.x - (200 - 11.7 / 2 - 2.4)) < 0.01, `lamp at ${it.x}`)
    // Its front (+z), where the arm reaches, is turned east, over the carriageway.
    assert.ok(abs(it.m[8] - 1) < 1e-9 && abs(it.m[10]) < 1e-9)
  }
  // Posts on both verges when no median is beside.
  assert.ok(out.items.delineator.some((it) => it.x > 200) && out.items.delineator.some((it) => it.x < 200))
})

test('slip roads, tunnels and ordinary streets are left to world.js', () => {
  const edges = [north({ flags: F.oneway | F.link }), south({ flags: F.oneway | F.tunnel }), edge([100, 100, 400, 100], { kind: 2, flags: 0 })]
  const out = plan(tileOf(edges), city(edges))
  for (const k of KINDS) assert.equal(out.items[k].length, 0, k)
  assert.deepEqual(edges.map(motorway), [false, false, false])
  assert.equal(motorway(north()), true)
})

test('a gantry stands over the carriageway going its way, legs clear of the road, the exit board on the left', () => {
  const edges = [north(), south()]
  const boards = [{ kind: 'exit', exit: '95', routes: ['M81'], to: ['Sandton'], distance: '1 km' }, { kind: 'through', routes: ['N1'], to: ['Pretoria'] }]
  const gantries = [
    { x: 201, z: 250, h: 0.05, exit: '95', side: 'north', before: 1000, boards },
    { x: 201, z: 300, h: PI / 2, exit: '96', side: 'north', before: 0, boards }, // matches no carriageway
    { x: 701, z: 250, h: 0, exit: '97', side: 'north', before: 0, boards }, // another tile's
  ]
  const out = plan(tileOf(edges), city(edges), { gantries })
  assert.equal(out.items.gantry.length, 1)
  const g = out.items.gantry[0]
  assert.equal(g.exit, '95')
  // Its x axis runs east (to the right of northbound traffic), stretched to the span.
  assert.ok(g.m[0] > 0.8 && abs(g.m[2]) < 1e-9)
  // Its front faces south, towards the traffic coming north.
  assert.ok(abs(g.m[10] - 1) < 1e-9)
  const legs = out.blocks.filter((b) => b.r === 0.6).map((b) => b.x).sort((a, b) => a - b)
  assert.equal(legs.length, 2)
  assert.ok(legs[0] < 200 - 7.6 && legs[1] > 200 + 7.6 && legs[1] < 210, `legs at ${legs}`)
  assert.equal(out.boards.length, 2)
  const [exit, through] = out.boards
  assert.ok(exit.at.x < 200 && through.at.x > 200, `boards at ${exit.at.x}, ${through.at.x}`)
  assert.ok(exit.at.z > 250 && exit.at.y > 6 && exit.at.y < 7.5)
  // Guardrail shields the leg on the verge.
  assert.ok(out.items.guardrail.length >= 6)
  for (const it of out.items.guardrail) assert.ok(it.z > 245 && it.z < 280 && it.x < 200 - 7.6, `rail at ${it.x}, ${it.z}`)
})

test('carriageways whose mapped widths touch or overlap still get a barrier between them', () => {
  // Centres 21 m apart, each 22.2 m wide: 1.2 m of overlap.
  const o = { lanes: 6, width: 22.2 }, edges = [edge([200, 480, 200, 20], o), edge([221, 20, 221, 480], o)]
  const out = plan(tileOf(edges), city(edges))
  assert.ok(out.items.median.length > 100)
  for (const it of out.items.median) assert.ok(abs(it.x - 210.5) < 0.01, `barrier at ${it.x}`)
  assert.ok(out.items.mast.length > 5 && out.items.lamp.length === 0)
})

test('the same map always gives the same furniture', () => {
  const a = [north(), south()], b = [north(), south()]
  assert.deepEqual(JSON.stringify(plan(tileOf(a), city(a)).items), JSON.stringify(plan(tileOf(b), city(b)).items))
})

test('createHighway draws what is near, answers for walls and posts, and lets a tile go', () => {
  const edges = [north(), south()], tile = tileOf(edges)
  const hw = createHighway({ load: false })
  hw.add(tile, city(edges))
  hw.update({ x: 210, z: 250 })
  const drawn = (name) => hw.group.children.filter((m) => m.name === 'highway-' + name).reduce((n, m) => Math.max(n, m.count), 0)
  assert.ok(drawn('median') > 100 && drawn('mast') > 5)
  assert.ok(hw.counts.median > 100)
  const near = hw.walls(210, 250, 3)
  assert.ok(near.length >= 2 && near.every((w) => w.top === 0.9))
  assert.ok(hw.blocks(210, 250, 50).length >= 1)
  assert.equal(hw.owns(edges[0]), true)
  hw.remove(tile)
  hw.update({ x: 210, z: 250 })
  assert.equal(drawn('median'), 0)
  assert.equal(hw.walls(210, 250, 3).length, 0)
  hw.dispose()
})

// The Blender pack.
const LIMITS = { median: 60, guardrail: 120, mast: 260, lamp: 160, gantry: 1400, delineator: 90, sos: 160 }
test('every highway prop loads, keeps to its triangle limit and stands where the planner expects', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const data = readFileSync(url)
    return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }
  })
  const pack = await streetPack('highway-props')
  assert.deepEqual(pack.map((g) => g.name).sort(), Object.keys(LIMITS).sort())
  for (const g of pack) {
    const a = g.attributes
    assert.ok(g.index.count / 3 <= LIMITS[g.name], `${g.name}: ${g.index.count / 3} triangles`)
    assert.ok(a.position.array.every(Number.isFinite))
    g.computeBoundingBox()
    const { min, max } = g.boundingBox
    // The mast stands on top of the barrier, 0.9 m up; everything else on the ground.
    assert.ok(abs(min.y - (g.name === 'mast' ? 0.9 : 0)) < 0.02, `${g.name} foot at ${min.y}`)
    if (g.name === 'median' || g.name === 'guardrail') assert.ok(abs(max.x - min.x - RUN) < 0.01)
    if (g.name === 'gantry') assert.ok(max.x - min.x > 20 && max.x - min.x < 22 && max.y > 7.8)
    // Lamps and reflectors are faces of kind 5 (alpha 5/7).
    let glow = 0
    for (let k = 0; k < a.paint.count; k++) if (a.paint.getW(k) > 0.5) glow++
    if (['mast', 'lamp', 'delineator', 'median', 'guardrail'].includes(g.name)) assert.ok(glow > 0, `${g.name} has no lamp faces`)
    g.dispose()
  }
})

// The research file.
const n1 = JSON.parse(readFileSync(new URL('../public/map/n1.json', import.meta.url)))
const index = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url)))
test('n1.json: cited, inside the map, with N1 race routes and signs that name no business', () => {
  const osm = n1.sources.find((s) => s.id === 'osm')
  assert.equal(osm.licence, 'ODbL 1.0')
  assert.ok(n1.sources.every((s) => s.id === 'osm' || /^https:\/\//.test(s.url)))
  const [w, s, e, nn] = index.bounds
  const inside = ([lat, lon]) => lat >= s - 0.05 && lat <= nn + 0.05 && lon >= w - 0.05 && lon <= e + 0.05
  assert.ok(n1.routes.length >= 4)
  for (const r of n1.routes) {
    assert.ok(r.gates.length >= 3 && r.metres > 5000 && r.par > 60, r.id)
    assert.ok(['north', 'south'].includes(r.direction))
    for (let i = 1; i < r.gates.length; i++) {
      const [a, b] = [r.gates[i - 1], r.gates[i]]
      const d = hypot((b[0] - a[0]) * 111195, (b[1] - a[1]) * 111195 * cos((a[0] * PI) / 180))
      assert.ok(d > 300 && d < 1600, `${r.id} gate ${i}: ${d.toFixed(0)} m`)
    }
    assert.ok(r.gates.every(inside), r.id)
  }
  // The urban N1 is four lanes a side or more, as the map and the cited upgrade both say.
  const s20 = n1.sections.filter((x) => +x.exit_from >= 75 && +x.exit_to <= 100 && +x.exit_from < +x.exit_to)
  assert.ok(s20.length >= 5)
  for (const x of s20) assert.ok(x.lanes.north.lanes >= 4 && x.lanes.south.lanes >= 4, `${x.from} to ${x.to}`)
  for (const g of n1.gantries) {
    assert.ok(g.bearing >= 0 && g.bearing < 360 && inside(g.at))
    assert.deepEqual(g.boards.map((b) => b.kind), ['exit', 'through'])
  }
  assert.doesNotMatch(JSON.stringify(n1), /petroport|ultra city/i)
})

test('n14.json: Pretoria to Krugersdorp, westbound races, signs on both carriageways', () => {
  const n14 = JSON.parse(readFileSync(new URL('../public/map/n14.json', import.meta.url)))
  assert.equal(n14.sources.find((s) => s.id === 'osm').licence, 'ODbL 1.0')
  assert.deepEqual(Object.keys(n14.carriageways).sort(), ['east', 'west'])
  const [w, s, e, nn] = index.bounds
  const inside = ([lat, lon]) => lat >= s - 0.05 && lat <= nn + 0.05 && lon >= w - 0.05 && lon <= e + 0.05
  const ids = n14.routes.map((r) => r.id)
  for (const id of ['brakfontein-lanseria', 'lanseria-krugersdorp', 'pitori-krugersdorp']) assert.ok(ids.includes(id), id)
  for (const r of n14.routes) {
    assert.equal(r.direction, 'west')
    assert.ok(r.gates.length >= 3 && r.metres > 5000 && r.gates.every(inside), r.id)
    // Westbound runs south-west: each run ends south and west of where it starts.
    const [a, b] = [r.gates[0], r.gates.at(-1)]
    assert.ok(b[0] < a[0] && b[1] < a[1], r.id)
  }
  const sides = new Set(n14.gantries.map((g) => g.side))
  assert.deepEqual([...sides].sort(), ['east', 'west'])
  for (const g of n14.gantries) {
    assert.ok(inside(g.at))
    assert.deepEqual(g.boards[1].routes, ['N14'])
  }
  // The exit number the N14 shares with the N1 at Brakfontein is on it.
  assert.ok(n14.exits.some((x) => x.ref === '124'))
})

test('highway.js fetches the gantries of both freeway files', async () => {
  const { FREEWAYS } = await import('../public/highway.js')
  assert.deepEqual(FREEWAYS, ['n1', 'n14'])
})
