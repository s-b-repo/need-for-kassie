// Mapped power lines: pylons, conductors and substation yards (public/power.js, drawn and collided
// through public/barriers.js; data by tools/osm_power.py, models by tools/power_assets.py).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARMS, CATENARY, LEGS, MODELS, SAG, decodePower, planPower, site } from '../public/power.js'
import { KINDS, createBarriers } from '../public/barriers.js'

const { hypot, abs, PI, min } = Math
const M = Object.fromEntries(MODELS.map((k, i) => [k, i]))
const tile = { id: '0_-1', tx: 0, ty: -1 } // x 0..500, z 0..500
const dm = ([x, z]) => [x * 10, (-z + 500) * 10]
const pylon = (model, at, deg) => [0, ...dm(at), M[model], deg * 10]
const span = (a, m0, b, m1, deg, phases = 0) => [1, [...dm(a), ...dm(b)], M[m0], deg * 10, M[m1], deg * 10, phases]

// A fake city: one north-south street at x = 200, 8 m wide.
function city({ street = true } = {}) {
  const e = { kind: 4, width: 8, lanes: 2, flags: 0, lift: null }
  return {
    terrain: { height: () => 0 },
    cell: () => null,
    inBuilding: () => null,
    nearestRoad(x, z, reach = 30, filter) {
      if (!street || (filter && !filter(e)) || abs(x - 200) > reach) return null
      return { e, x: 200, z: Math.max(0, Math.min(500, z)), y: 0, d: abs(x - 200), h: 0, s: 0, seg: 0, t: 0 }
    },
  }
}

test('decodePower puts pylons, spans and yards where the tile says, z south', () => {
  const d = decodePower([pylon('delta', [100, 50], 90), span([100, 50], 'delta', [100, 450], 'lattice', 180, 3), [2, [...dm([10, 10]), ...dm([60, 10]), ...dm([60, 60])], 88]], tile)
  assert.equal(d.pylons[0].model, 'delta')
  assert.ok(abs(d.pylons[0].x - 100) < 1e-9 && abs(d.pylons[0].z - 50) < 1e-9)
  assert.ok(abs(d.pylons[0].a - PI / 2) < 1e-9)
  assert.equal(d.spans[0].m1, 'lattice')
  assert.equal(d.spans[0].phases, 3)
  assert.equal(d.subs[0].kv, 88)
  assert.deepEqual(d.subs[0].pts.map((v) => +v.toFixed(3)), [10, 10, 60, 10, 60, 60])
})

test('a pylon stands where it is mapped, or is moved just off the street', () => {
  // Far from the street: where mapped.
  assert.deepEqual(site(city(), 120, 100, 'delta'), [120, 100])
  // A 400 kV tower mapped 4 m from the middle of the street: its legs (4.5 m out, diagonally 6.4 m)
  // would stand in the road, so it moves off to the side it was on, foot clear of the kerb.
  const [x] = site(city(), 196, 100, 'delta')
  assert.ok(x < 196)
  for (const [lx, , r] of LEGS.delta) assert.ok(abs(x + lx - 200) >= 4 + r, `leg at ${(x + lx).toFixed(2)}`)
  // A pole on the pavement 4.5 m from the middle: 0.16 m thick, clear already.
  assert.deepEqual(site(city(), 204.8, 100, 'pole'), [204.8, 100])
  // On the middle line: stepped to the road's left (west for a northbound street).
  assert.ok(site(city(), 200, 100, 'pole')[0] < 200)
})

test('conductors hang from the arms of both pylons and sag in the middle', () => {
  // Two 400 kV towers 400 m apart on a line running north (bearing 0).
  const d = decodePower([pylon('delta', [100, 450], 0), pylon('delta', [100, 50], 0), span([100, 450], 'delta', [100, 50], 'delta', 0)], tile)
  const q = planPower(tile, city({ street: false }), d)
  assert.equal(q.items.delta.length, 2)
  // Three phases and two earth wires, ten segments each, two points of three numbers per segment.
  assert.equal(q.wires.length, 5 * 10 * 6)
  // The first wire starts at the first phase's string: for a line heading north the arms' -x side is
  // east of the tower (the model's x points to the line's left, west).
  const w = q.wires
  const arm = ARMS.delta.phases[0]
  assert.ok(abs(w[0] - (100 - arm[0])) < 1e-6 && abs(w[1] - arm[1]) < 1e-6 && abs(w[2] - 450) < 1e-6)
  // Its lowest point, mid-span, sags 3 % of the span: 12 m.
  let low = Infinity
  for (let k = 0; k < 10; k++) low = min(low, w[6 * k + 4])
  assert.ok(abs(arm[1] - low - SAG * 400) < 1e-6)
  assert.ok(low > 7, 'clear of the ground')
  // Legs are solid: four for each 400 kV tower.
  assert.equal(q.blocks.filter((b) => b.kind === 'pylon').length, 8)
})

test('a single circuit on double-circuit towers strings three conductors; a 400 kV tower meets a 132 kV one', () => {
  const one = planPower(tile, null, decodePower([span([100, 450], 'lattice', [100, 200], 'lattice', 0, 3)], tile))
  assert.equal(one.wires.length, (3 + 1) * 10 * 6, 'three phases and the earth wire')
  const mixed = planPower(tile, null, decodePower([span([100, 450], 'delta', [100, 200], 'lattice', 0)], tile))
  assert.equal(mixed.wires.length, (3 + 1) * 10 * 6, 'the three phases of the smaller end, and one earth wire')
})

test('a substation yard gets transformers inside it, clear of its edge, and a fence', () => {
  const yard = [[50, 50], [130, 50], [130, 110], [50, 110], [50, 50]]
  const q = planPower(tile, city({ street: false }), decodePower([[2, yard.flatMap(dm), 132]], tile))
  assert.ok(q.items.transformer.length >= 4 && q.items.transformer.length <= 12, `${q.items.transformer.length} transformers`)
  for (const t of q.items.transformer) assert.ok(t.x >= 55 && t.x <= 125 && t.z >= 55 && t.z <= 105)
  assert.equal(q.fences.length, 1)
  // Through barriers.js: a palisade where no fence is mapped, none along a side that has one.
  const fenced = (rows) => {
    const b = createBarriers({ data: { kinds: KINDS, names: [], tiles: { [tile.id]: rows } }, power: { tiles: { [tile.id]: [[2, yard.flatMap(dm), 132]] } }, load: false })
    b.add(tile, city({ street: false }))
    return b.walls(90, 80, 80).filter((w) => w.kind === 'palisade').length
  }
  const all = fenced([])
  assert.ok(all >= 90, `${all} panels round 280 m`)
  const K = Object.fromEntries(KINDS.map((k, i) => [k, i]))
  const north = fenced([[K.mesh, 18, -1, [...dm([50, 50]), ...dm([130, 50])]]])
  assert.ok(all - north >= 25, 'the mapped mesh fence along the north side is not doubled')
})

test('through barriers.js: pylon legs stop a car, the wires are one mesh per tile, and go with it', () => {
  const rows = [pylon('lattice', [100, 300], 0), pylon('lattice', [100, 100], 0), span([100, 300], 'lattice', [100, 100], 'lattice', 0)]
  const b = createBarriers({ data: { kinds: KINDS, names: [], tiles: {} }, power: { tiles: { [tile.id]: rows } }, load: false })
  b.add(tile, city({ street: false }))
  assert.equal(b.group.children.filter((m) => m.name === 'power-lines').length, 1)
  // Driving east into the north-west leg of the first tower.
  const car = { x: 100 - 2.6 - 0.3 - 0.9 + 0.2, z: 300 - 2.6, y: 0, vx: 15, vz: 0 }
  const hits = b.collide(car, 0.9)
  assert.ok(hits.some((h) => h.kind === 'pylon' && !h.broke))
  assert.ok(car.vx < 0, 'bounced off')
  // Between the legs there is room: nothing in the middle of the tower's foot.
  assert.equal(b.collide({ x: 100, z: 300, y: 0, vx: 0, vz: 0 }, 0.9).length, 0)
  b.update({ x: 100, z: 200 })
  assert.equal(b.counts.lattice, 2)
  b.remove(tile)
  assert.equal(b.group.children.filter((m) => m.name === 'power-lines').length, 0)
  assert.equal(b.blocks(100, 300, 10).length, 0)
})

test('power.json: map tiles only, rows well formed, models as power.js has them, sources credited', () => {
  const file = JSON.parse(readFileSync(new URL('../public/map/power.json', import.meta.url)))
  const idx = JSON.parse(readFileSync(new URL('../public/map/tiles.idx.json', import.meta.url)))
  assert.deepEqual(file.models, MODELS)
  assert.match(file.sources.data, /OpenStreetMap contributors, ODbL/)
  let pylons = 0, spans = 0
  for (const [key, rows] of Object.entries(file.tiles)) {
    assert.ok(key in idx, key)
    for (const r of rows) {
      if (r[0] === 0) {
        pylons++
        assert.ok(r[1] >= 0 && r[1] <= 5000 && r[2] >= 0 && r[2] <= 5000 && r[3] >= 0 && r[3] < MODELS.length && r[4] >= 0 && r[4] < 3600)
      } else if (r[0] === 1) {
        spans++
        assert.ok(r[1].length === 4 && hypot(r[1][2] - r[1][0], r[1][3] - r[1][1]) <= 7600, 'no span over 760 m')
      } else if (r[0] === 3) assert.equal(r[1].length, 4)
      else assert.equal(r[0], 2)
    }
  }
  assert.ok(pylons > 30000 && spans > 30000, `${pylons} pylons, ${spans} spans`)
  assert.ok(file.stats.km.line > 15000)
})

test('railways get masts every 60 m beside the track and the contact wires over it', () => {
  // A northbound track at x = 100, 460 m long in this tile.
  const rail = (x, extra = {}) => ({ kind: 0, flags: 0, pts: [x, 480, x, 20], ...extra })
  const one = planPower({ ...tile, lines: [rail(100)] }, city({ street: false }), decodePower([], tile))
  const masts = one.items.catmast
  assert.equal(masts.length, 7)
  // On the line's left (west), its arm (+x) reaching east over the track.
  for (const m of masts) assert.ok(abs(m.x - (100 - CATENARY.reach)) < 1e-9 && abs(m.m[0] - 1) < 1e-9 && abs(m.m[2]) < 1e-9)
  assert.deepEqual(masts.map((m) => +m.z.toFixed(6)), [450, 390, 330, 270, 210, 150, 90])
  // Wires from both ends of the tile's piece through every mast: 8 spans, contact and messenger.
  assert.equal(one.wires.length, 8 * 2 * 6)
  assert.ok(abs(one.wires[1] - CATENARY.contact) < 1e-5 && abs(one.wires[7] - CATENARY.messenger) < 1e-5, 'float32 heights')
  assert.equal(one.blocks.filter((b) => b.kind === 'catmast').length, 7)
  // A second track 4 m west: its neighbour's masts move to the east side, out of the way.
  const two = planPower({ ...tile, lines: [rail(100), rail(96)] }, null, decodePower([], tile))
  const xs = [...new Set(two.items.catmast.map((m) => +m.x.toFixed(6)))].sort((a, b) => a - b)
  assert.deepEqual(xs, [96 - CATENARY.reach, 100 + CATENARY.reach])
  // A stretch mapped without wires: no masts or wires along it. In a tunnel: none at all.
  const bare = planPower({ ...tile, lines: [rail(100)] }, null, decodePower([[3, [1000, 2800, 1000, 1500]]], tile))
  // (y 280 m to 150 m north of the tile's south edge: z 220 to 350.)
  assert.ok(bare.items.catmast.every((m) => m.z < 220 - 6 || m.z > 350 + 6))
  assert.ok(bare.items.catmast.length < 7 && bare.wires.length < one.wires.length)
  assert.equal(planPower({ ...tile, lines: [rail(100, { flags: 4 })] }, null, decodePower([], tile)).items.catmast.length, 0)
  // Across a street (the fake city's, at x = 200): no mast on it, the wires carry on over.
  const east = { kind: 0, flags: 0, pts: [50, 250, 480, 250] }
  const cross = planPower({ ...tile, lines: [east] }, city(), decodePower([], tile))
  assert.ok(cross.items.catmast.every((m) => abs(m.x - 200) > 4))
  assert.equal(cross.items.catmast.length, 6, 'the mast at x = 200 is left out')
  assert.equal(cross.wires.length, 8 * 2 * 6)
  // Through barriers.js, a tile with a railway and no power rows still gets them.
  const b = createBarriers({ data: { kinds: KINDS, names: [], tiles: {} }, power: { tiles: {} }, load: false })
  b.add({ ...tile, lines: [rail(100)] }, city({ street: false }))
  assert.equal(b.group.children.filter((m) => m.name === 'power-lines').length, 1)
  assert.equal(b.blocks(97.1, 270, 3).length, 1)
})

test('pylon models: in the pack, within budget, conductors where ARMS says', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/assets/barrier-props.json', import.meta.url)))
  const byName = Object.fromEntries(meta.props.map((p) => [p.name, p]))
  assert.deepEqual(meta.arms, ARMS)
  const budget = { delta: 520, guyedv: 200, lattice: 480, monopole: 260, hframe: 160, pole: 90, portal: 220, transformer: 140, catmast: 140 }
  // The railway mast's arm reaches the track's middle, above the messenger wire.
  assert.ok(abs(byName.catmast.max[0] - CATENARY.reach) < 0.3 && byName.catmast.max[1] >= CATENARY.messenger)
  for (const [name, most] of Object.entries(budget)) {
    assert.ok(byName[name], name)
    assert.ok(byName[name].triangles <= most, `${name}: ${byName[name].triangles}`)
  }
  for (const name of MODELS) {
    const top = Math.max(...ARMS[name].phases.map((p) => p[1]), ...ARMS[name].earth.map((p) => p[1]))
    assert.ok(byName[name].max[1] >= top - 0.05 && byName[name].max[1] <= top + 2, `${name} is ${byName[name].max[1]} m, arms to ${top}`)
  }
})
