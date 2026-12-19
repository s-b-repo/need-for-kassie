// Security cameras, rubbish, roadworks, building sites and potholes (public/streetExtras.js).
// Synthetic streets, no map pack, no GPU. The model pack itself is checked in streetExtras.test.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City, Traffic } from '../public/roam.js'
import { createExtras, plan, PROPS, KINDS, RATES, roadTop, HOLE_R, HOLE_DEPTH } from '../public/streetExtras.js'

const { hypot, abs, sin, cos, PI } = Math
// Map tiles hold decimetres from the tile's south-west corner; y runs north.
const dm = (list) => list.map((v) => v * 10)
const road = (kind, name, flags, width, x0, y0, x1, y1, rise) => [kind, name, flags, width * 10, 2, 0, 60, dm([x0, y0, x1, y1]), ...(rise ? [rise] : [])]
const block = (x, y, w, d, h, name = -1) => [h * 10, 0, 0, 5, name, dm([x, y, x + w, y, x + w, y + d, x, y + d])]
const HOUSES = [10, 30, 50, 70, 90, 110, 130, 150, 170, 190, 210, 270, 290, 310, 330, 350, 370, 390, 410, 430, 450, 470]

// A town: Main Road runs east along 100 m north, Cross Street runs north along 250 m east, three
// residential streets cross it higher up, and a lane runs behind the shops. Ten-storey blocks line
// Main Road, houses line the rest, and one named hall stands where a building site could be.
const town = {
  n: ['Main Road', 'Cross Street', 'First Avenue', 'Second Avenue', 'Third Avenue', 'Back Lane', 'Town Hall'],
  r: [
    road(3, 0, 0, 10, 0, 100, 250, 100), road(3, 0, 0, 10, 250, 100, 500, 100),
    ...[0, 100, 200, 300, 400].map((y) => road(4, 1, 0, 8, 250, y, 250, y + 100)),
    ...[200, 300, 400].flatMap((y, i) => [road(6, 2 + i, 0, 6.5, 0, y, 250, y), road(6, 2 + i, 0, 6.5, 250, y, 500, y)]),
    road(8, 5, 0, 4.5, 0, 30, 240, 30),
  ],
  b: [
    ...[10, 60, 110, 160, 205, 265, 310, 360, 410, 455].flatMap((x) => [block(x, 110, 38, 30, 32), block(x, 60, 38, 30, 32)]),
    ...[200, 300, 400].flatMap((y) => HOUSES.flatMap((x) => [block(x, y + 9, 12, 10, 4 + (x % 3) * 2.5), block(x, y - 19, 12, 10, 3.6)])),
    block(150, 440, 30, 20, 9, 6),
  ],
}
// Streets that carry nothing: a motorway, a trunk road, a bridge, a tunnel, gravel, a slip road.
const BARE = 2 | 4 | 8
const edge = {
  n: ['N1', 'R24', 'Bridge Street', 'Tunnel Street', 'Gravel Street', 'Slip Road', 'Quiet Street'],
  r: [
    road(0, 0, 1, 14, 0, 40, 500, 40), road(1, 1, 0, 12, 0, 110, 500, 110),
    [6, 2, 2, 70, 2, 1, 60, dm([0, 180, 150, 180, 350, 180, 500, 180]), [0, 60, 60, 0]],
    road(6, 3, 4, 7, 0, 250, 500, 250), road(6, 4, 8, 7, 0, 320, 500, 320), road(3, 5, 64, 7, 0, 390, 500, 390),
    road(6, 6, 0, 7, 0, 460, 500, 460),
  ],
  b: [40, 110, 180, 250, 320, 390, 460].flatMap((y) => HOUSES.flatMap((x) => [block(x, y + 10, 12, 10, 4), block(x, y - 21, 12, 10, 4)])),
}
function dress(city, tile, options) {
  const it = plan(tile, city, city.terrain, options)
  let step, steps = 0
  do { step = it.next(); steps++ } while (!step.done)
  return { ...step.value, steps }
}
const all = (out) => Object.values(out.items).flat()
// Where a point lies against a street: metres from its centre line, positive to the left of the way.
function lateral(e, x, z) {
  let best = Infinity, side = 0
  for (let i = 0; i < e.pts.length - 2; i += 2) {
    const ax = e.pts[i], az = e.pts[i + 1], dx = e.pts[i + 2] - ax, dz = e.pts[i + 3] - az, l2 = dx * dx + dz * dz
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = hypot(x - ax - dx * t, z - az - dz * t)
    // Heading h has forward (sin h, −cos h) and left (−cos h, −sin h): left of (dx, dz) is (dz, −dx).
    if (d < best) { best = d; side = (x - ax) * dz - (z - az) * dx >= 0 ? 1 : -1 }
  }
  return best * side
}
const fingerprint = (out) => JSON.stringify([Object.entries(out.items).map(([k, l]) => [k, l.map((i) => i.m)]), out.potholes.map((p) => [p.x, p.y, p.z, p.r, p.depth]), out.works.map((w) => [w.from, w.to])])
const forced = { works: 1, sites: 1 }

test('the same streets are always dressed the same way', () => {
  const city = new City()
  const tile = city.add(0, 0, town)
  const first = dress(city, tile, forced)
  assert.ok(all(first).length > 60 && first.potholes.length > 5, `${all(first).length} things, ${first.potholes.length} potholes`)
  assert.equal(fingerprint(dress(city, tile, forced)), fingerprint(first))
  // Another player, another session: the same map gives the same street.
  const other = new City()
  assert.equal(fingerprint(dress(other, other.add(0, 0, town), forced)), fingerprint(first))
  // Spread over many small steps, so a frame is never held up.
  assert.ok(first.steps >= 5)
  // The usual shares pick from the same places: nothing new appears, things are only left out.
  const usual = dress(city, tile)
  const places = new Set(all(first).map((i) => i.prop + i.m.join()))
  for (const it of all(usual)) if (it.prop !== 'bags' && it.prop !== 'litter' && it.prop !== 'cctv' && it.prop !== 'pole') assert.ok(places.has(it.prop + it.m.join()), it.prop)
  assert.ok(usual.items.scaffold.length < first.items.scaffold.length)
})

test('nothing stands in a building or in the open lanes, and cameras watch the road', () => {
  const city = new City()
  const tile = city.add(0, 0, town)
  const out = dress(city, tile, forced)
  for (const name of ['cctv', 'pole', 'bags', 'litter', 'cone', 'barrier', 'sign_works', 'scaffold', 'skip', 'sandpile', 'brickstack']) assert.ok(out.items[name].length > 0, `no ${name}`)
  for (const it of all(out)) {
    assert.equal(city.inBuilding(it.x, it.z), null, `${it.prop} inside a building`)
    assert.ok(it.m.every(Number.isFinite) && it.m.length === 16)
    // Right-handed, so faces are not turned inside out.
    assert.ok(new THREE.Matrix4().fromArray(it.m).determinant() > 0, it.prop)
    // On the ground, which is level here, but for the camera on its post and the upper lifts of scaffolding.
    if (it.prop !== 'scaffold') assert.ok(abs(it.y - (it.prop === 'cctv' ? 4.83 : 0)) < 0.12, `${it.prop} at height ${it.y}`)
    const near = city.nearestRoad(it.x, it.z, 40)
    if (it.works && it.prop !== 'sign_works') continue
    if (it.prop === 'litter' && it.gutter) {
      // Flat in the gutter: within a metre or so of the kerb, never an obstacle.
      const u = abs(lateral(it.e, it.x, it.z))
      assert.ok(u <= it.e.width / 2 && u >= it.e.width / 2 - 0.7, `gutter litter ${u} from the centre of a ${it.e.width} m street`)
      continue
    }
    assert.ok(near.d >= near.e.width / 2 + (it.prop === 'litter' ? 0 : 0.15), `${it.prop} ${near.d.toFixed(2)} m from the centre of a ${near.e.width} m street`)
  }
  // Roadworks: every qualifying street is closed along its left kerb, 1.6 m wide, and stays passable.
  assert.equal(out.works.length, 13, 'two pieces of Main Road, five of Cross Street, six residential')
  for (const w of out.works) {
    assert.ok(w.e.kind >= 3 && w.e.kind <= 6 && w.e.width >= 6 && w.e.width - w.width >= 4.4)
    assert.ok(w.s1 - w.s0 >= 25 && w.s1 - w.s0 <= 45 && w.from > 12 && w.to < w.e.len - 8)
    const mine = all(out).filter((i) => i.works === w)
    const count = (prop) => mine.filter((i) => i.prop === prop).length
    assert.equal(count('sign_works'), 1)
    assert.equal(count('sandpile'), 1)
    assert.equal(count('brickstack'), 1)
    assert.ok(count('barrier') >= 2 && count('barrier') <= 5 && count('cone') >= 10, `${count('barrier')} barriers, ${count('cone')} cones`)
    const half = w.e.width / 2, reach = { cone: 0.18, barrier: 0.24, sandpile: 0.69, brickstack: 0.53 }
    for (const it of mine) {
      const u = lateral(w.e, it.x, it.z)
      if (it.prop === 'sign_works') { assert.ok(u > half + 0.4, 'the warning stands on the left pavement'); continue }
      assert.ok(u - reach[it.prop] >= half - 1.6 - 0.01 && u + (it.prop === 'cone' ? 0 : reach[it.prop]) <= half + 0.01, `${it.prop} at ${u.toFixed(2)} on a street ${w.e.width} m wide`)
      assert.ok(abs(it.y - roadTop(w.e)) < 1e-6, 'on the tar')
    }
    // The warning is 30 m before the coned line, facing the traffic that reaches it.
    const board = mine.find((i) => i.prop === 'sign_works'), first = mine.filter((i) => i.prop === 'cone').reduce((a, b) => (hypot(a.x - board.x, a.z - board.z) < hypot(b.x - board.x, b.z - board.z) ? a : b))
    assert.ok(abs(hypot(first.x - board.x, first.z - board.z) - 25.5) < 7.5)
    assert.ok(board.m[8] * (first.x - board.x) + board.m[10] * (first.z - board.z) < 0, 'its face is turned away from the works')
  }
  // Cameras: one pole to a head, 5 m up, on a pavement in town, turned to the carriageway.
  assert.equal(out.items.pole.length, out.items.cctv.length)
  for (const pole of out.items.pole) {
    const head = pole.mate, near = city.nearestRoad(pole.x, pole.z, 30)
    assert.ok(head && abs(head.y - pole.y - 4.8) < 1e-6 && hypot(head.x - pole.x, head.z - pole.z) < 0.08)
    assert.ok(pole.e.kind >= 2 && pole.e.kind <= 7)
    assert.ok(near.d - near.e.width / 2 > 0.9 && near.d - near.e.width / 2 < 1.6, 'on the pavement')
    assert.ok(head.m[8] * (near.x - pole.x) + head.m[10] * (near.z - pole.z) > 0, 'the camera looks at the road')
    assert.ok(city.cell(Math.floor(pole.x / 25), Math.floor(pole.z / 25))?.walls.length || city.cell(Math.floor((pole.x + (pole.x - near.x) * 8) / 25), Math.floor((pole.z + (pole.z - near.z) * 8) / 25))?.walls.length, 'among buildings')
  }
  // The junction of Main Road and Cross Street has one watching it.
  assert.ok(out.items.pole.some((p) => hypot(p.x - 250, p.z + 100) < 22), 'no camera at the main junction')
  // Building sites: on plain buildings of a fair size, against the wall, no higher than three lifts.
  const sites = new Set(out.items.scaffold.map((s) => s.b))
  assert.ok(sites.size > 20)
  for (const b of sites) {
    assert.ok(!b.name && !b.made, 'a named building is left alone')
    const bays = out.items.scaffold.filter((s) => s.b === b)
    assert.ok(bays.length <= 15)
    for (const s of bays) {
      assert.ok(s.y >= b.g - 1.2 && s.y + 2 <= b.g + b.h + 0.51 && s.y < b.g + 6.1, `a bay at ${s.y} on a wall ${b.h} m high`)
      // Its back is against the wall and it stands out over the pavement, not over the road.
      assert.ok(city.inBuilding(s.x - s.m[8] * 0.3, s.z - s.m[10] * 0.3) === b)
      const out2 = city.nearestRoad(s.x + s.m[8] * 1.3, s.z + s.m[10] * 1.3, 40)
      assert.ok(out2.d > out2.e.width / 2)
    }
  }
  for (const it of [...out.items.skip, ...out.items.brickstack.filter((i) => i.b)]) assert.ok(sites.has(it.b), 'beside a building site')
  assert.ok(out.items.skip.length > 3 && out.items.skip.length < sites.size)
})

test('bridges, tunnels, gravel, slip roads and freeways carry none of it', () => {
  const city = new City()
  const tile = city.add(1, 0, edge)
  const out = dress(city, tile, forced)
  const bare = (e) => !!(e.flags & BARE) || !!e.lift
  assert.ok(tile.edges.some((e) => e.lift) && tile.edges.filter(bare).length === 3)
  for (const it of all(out)) {
    if (!it.e) continue
    assert.ok(!bare(it.e) && !(it.e.flags & 64) && it.e.kind >= 2, `${it.prop} on ${it.e.name}`)
  }
  // The one ordinary street in the tile is dressed, so the others were left bare on purpose.
  assert.ok(all(out).some((i) => i.e?.name === 'Quiet Street'))
  assert.deepEqual(out.works.map((w) => w.e.name), ['Quiet Street'])
  for (const p of out.potholes) assert.ok(!bare(p.e) && p.e.kind >= 2, `pothole on ${p.e.name}`)
  // No scaffolding leans out over a deck or into a tunnel mouth.
  for (const s of out.items.scaffold) {
    const near = city.nearestRoad(s.x + s.m[8] * 5, s.z + s.m[10] * 5, 24)
    assert.ok(near && !(near.e.flags & 4))
  }
})

test('potholes lie in the tar of the smaller streets, about one to 75 m, with bad streets and sound ones', () => {
  // Sixty kilometres of residential streets, each with its own name.
  const suburb = (kind) => {
    const city = new City(), outs = []
    for (let t = 0; t < 12; t++) {
      const names = Array.from({ length: 10 }, (_, k) => `Street ${t}-${k}`)
      const tile = city.add(t % 4, Math.floor(t / 4), { n: names, r: names.flatMap((_, k) => [road(kind, k, 0, 6.5, 0, 25 + 50 * k, 250, 25 + 50 * k), road(kind, k, 0, 6.5, 250, 25 + 50 * k, 500, 25 + 50 * k)]), b: [] })
      outs.push(dress(city, tile))
    }
    return { city, potholes: outs.flatMap((o) => o.potholes), items: outs.flatMap(all) }
  }
  const { city, potholes, items } = suburb(6)
  assert.ok(items.every((i) => i.works), 'open country: potholes and roadworks, nothing that belongs among buildings')
  const each = 60000 / potholes.length
  assert.ok(each >= 60 && each <= 90, `one pothole to ${each.toFixed(0)} m`)
  const per = new Map()
  for (const p of potholes) {
    assert.ok(p.r >= HOLE_R[0] && p.r <= HOLE_R[1] && p.depth >= HOLE_DEPTH[0] && p.depth <= HOLE_DEPTH[1], `r ${p.r} depth ${p.depth}`)
    // Inside the surface, clear of the kerb, at the height the road is drawn at.
    assert.ok(abs(lateral(p.e, p.x, p.z)) + p.r <= p.e.width / 2 - 0.1)
    assert.ok(abs(p.y - (city.terrain.height(p.x, p.z) + roadTop(p.e))) < 1e-6)
    assert.ok(abs(p.m[13] - p.y - 0.015) < 1e-6 && new THREE.Matrix4().fromArray(p.m).determinant() > 0)
    per.set(p.e.name, (per.get(p.e.name) ?? 0) + 1)
  }
  // Sizes from a hand-sized ravel to a crater that swallows a wheel: mostly small, the big ones deeper.
  const radii = potholes.map((p) => p.r).sort((a, b) => a - b), median = radii[radii.length >> 1]
  assert.ok(radii[0] < 0.2 && radii.at(-1) > 1.1 && median > 0.25 && median < 0.6, `radius ${radii[0].toFixed(2)} to ${radii.at(-1).toFixed(2)}, median ${median.toFixed(2)}`)
  const small = potholes.filter((p) => p.r < 0.3), big = potholes.filter((p) => p.r > 0.9)
  const mean = (l) => l.reduce((s, p) => s + p.depth, 0) / l.length
  assert.ok(big.length > 0.04 * potholes.length && mean(big) > 2 * mean(small), `${big.length} big, ${mean(big).toFixed(3)} m deep against ${mean(small).toFixed(3)} m`)
  // No two overlap, so a wheel is never in two at once.
  for (let i = 0; i < potholes.length; i++)
    for (let j = i + 1; j < potholes.length; j++) if (potholes[i].e === potholes[j].e) assert.ok(hypot(potholes[i].x - potholes[j].x, potholes[i].z - potholes[j].z) > potholes[i].r + potholes[j].r)
  // In the wheel tracks: most are well away from the crown of the road.
  assert.ok(potholes.filter((p) => abs(lateral(p.e, p.x, p.z)) > 0.5).length > potholes.length * 0.85)
  const sound = 120 - per.size, worst = Math.max(...per.values())
  assert.ok(sound >= 12 && sound <= 55, `${sound} of 120 streets are sound`)
  assert.ok(worst >= 2.5 * (potholes.length / 120), `the worst street has ${worst}`)
  // None on a freeway or a trunk road, few on a secondary road, most on the streets where people live.
  assert.equal(suburb(0).potholes.length, 0)
  assert.equal(suburb(1).potholes.length, 0)
  const main = suburb(3).potholes.length, link = suburb(4).potholes.length
  assert.ok(main > 0 && main < potholes.length * 0.25 && link > main && link < potholes.length * 0.7, `${main} on secondary, ${link} on tertiary, ${potholes.length} on residential`)
})

test('a wheel dropping into a pothole is reported once a pass, and never from the air', () => {
  const city = new City()
  const tile = city.add(0, 0, town)
  const extras = createExtras({ scene: new THREE.Scene() })
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  const holes = dress(city, tile).potholes
  assert.equal(extras.counts.pothole, holes.length)
  // A pothole with no other near it, on an east-west street, small enough for a car to straddle.
  // (A crater wider than the track always takes a wheel: see the last check.)
  const p = holes.find((h) => h.e.kind === 6 && h.r < 0.5 && holes.every((o) => o === h || hypot(o.x - h.x, o.z - h.z) > 9))
  assert.ok(p, 'no lone pothole in the test town')
  const body = { length: 4.3, width: 1.8, wheelbase: 2.6 }, track = body.width - 0.22
  // Heading east: forward (1, 0), right (0, 1). Put the left front tyre on the line through it.
  const drive = (car, from, to, step, wheel = -1) => {
    const events = []
    for (let d = from; step > 0 ? d <= to : d >= to; d += step) {
      car.x = p.x + d - body.wheelbase / 2
      car.z = p.z - (wheel * track) / 2
      const j = extras.jolt(car, body)
      if (j) events.push(j)
    }
    return events
  }
  const car = { x: 0, z: 0, h: PI / 2, y: 0, air: 0, speed: 10 }
  const once = drive(car, -4, 9, 0.1)
  assert.equal(once.length, 1, 'front and rear tyre cross it: one report')
  assert.deepEqual({ ...once[0] }, { depth: p.depth, r: p.r, side: -1, front: true, x: p.x, y: p.y, z: p.z })
  // The same pass again, and back over it in reverse: one report each, the rear tyre first in reverse.
  assert.equal(drive(car, -4, 9, 0.1).length, 1)
  const back = drive(car, 9, -4, -0.1)
  assert.equal(back.length, 1)
  assert.equal(back[0].front, false)
  // Fast enough to step right over it between two frames: still caught.
  const fast = drive({ ...car }, -6.05, 12, 1.3)
  assert.equal(fast.length, 1)
  // The right-hand tyres.
  const right = drive({ ...car }, -4, 9, 0.1, 1)
  assert.equal(right.length, 1)
  assert.equal(right[0].side, 1)
  // Straddled, with the hole between the wheels: nothing.
  const astride = { ...car }
  let felt = 0
  for (let d = -4; d <= 9; d += 0.1) { astride.x = p.x + d; astride.z = p.z; if (extras.jolt(astride, body)) felt++ }
  assert.equal(felt, 0)
  // In the air a car feels nothing, nor on a deck far above the street.
  assert.equal(drive({ ...car, air: 0.3 }, -4, 9, 0.1).length, 0)
  assert.equal(drive({ ...car, y: 7 }, -4, 9, 0.1).length, 0)
  // Parked with a tyre in it: one report, not one a frame.
  const parked = { ...car }
  parked.x = p.x - body.wheelbase / 2; parked.z = p.z + track / 2
  let reports = 0
  for (let i = 0; i < 50; i++) if (extras.jolt(parked, body)) reports++
  assert.equal(reports, 1)
  // A crater wider than the track cannot be straddled.
  const crater = holes.find((h) => h.e.kind === 6 && h.r > track / 2 + 0.2 && holes.every((o) => o === h || hypot(o.x - h.x, o.z - h.z) > 9))
  if (crater) {
    const over = { ...car, x: crater.x - 6, z: crater.z }
    let hits = 0
    for (let d = -6; d <= 9; d += 0.1) { over.x = crater.x + d; if (extras.jolt(over, body)) hits++ }
    assert.ok(hits >= 1, 'a crater is felt even when the car is centred on it')
  }
  // When the tile has gone, so have its potholes.
  extras.clear(tile)
  assert.equal(drive({ ...car }, -4, 9, 0.1).length, 0)
  extras.dispose()
})

test('the scene object fills within its budget, lets a car knock things over and lets go of tiles', () => {
  const scene = new THREE.Scene()
  const extras = createExtras({ scene, works: 1, sites: 1 })
  const city = new City()
  const tile = city.add(0, 0, town)
  const planned = dress(city, tile, forced)
  assert.deepEqual(Object.keys(extras.counts), KINDS)
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  const standing = extras.counts
  for (const k of KINDS) assert.equal(standing[k], k === 'pothole' ? planned.potholes.length : planned.items[k].length, k)
  // Twelve batches, and budgets that cannot add up to more than 64,000 triangles however full they are
  // (the bags' 10,000 is the user's choice, 18 December).
  assert.ok(Object.keys(PROPS).length <= 14)
  assert.ok(Object.values(PROPS).reduce((n, p) => n + p.budget, 0) <= 64000)
  const state = { x: 250, z: -200, heading: PI / 2, speed: 14, wet: 0 }
  extras.update(0.016, state)
  let most = { triangles: 0, draws: 0 }
  for (let x = 25; x < 500; x += 50)
    for (let z = -25; z > -500; z -= 50) {
      extras.update(1, { ...state, x, z })
      const s = extras.stats()
      assert.ok(s.draws <= 14 && s.triangles <= 60000, JSON.stringify(s))
      for (const name in PROPS) {
        const mesh = scene.getObjectByName('extras-' + name)
        assert.ok(mesh.count <= PROPS[name].cap && mesh.count * (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3 <= PROPS[name].budget, name)
      }
      if (s.triangles > most.triangles) most = s
    }
  assert.ok(most.props > 100 && most.draws >= 10, JSON.stringify(most))
  // Shadows only from what stands tall; nothing from what lies flat.
  for (const name in PROPS) assert.equal(scene.getObjectByName('extras-' + name).castShadow, ['pole', 'scaffold', 'skip', 'barrier'].includes(name), name)
  const hole = scene.getObjectByName('extras-pothole')
  assert.ok(hole.material.polygonOffset && hole.material.transparent && !hole.material.depthWrite)
  assert.equal(hole.geometry.attributes.color.itemSize, 4)
  // Rain fills them: darker and glossy.
  const dry = hole.material.roughness
  extras.update(0.016, { ...state, wet: 1 })
  assert.ok(hole.material.roughness < 0.2 && dry > 0.9 && hole.material.color.r < 0.7)
  extras.update(0.016, state)

  // A car runs into a cone.
  const cone = planned.items.cone[4]
  extras.update(1, { ...state, x: cone.x, z: cone.z })
  const cones = scene.getObjectByName('extras-cone'), before = cones.count
  const far = extras.strike(cone.x + 30, cone.z - 30, 1.7, 0)
  assert.deepEqual(far.filter((h) => h.prop === 'cone'), [])
  assert.deepEqual(extras.strike(cone.x, cone.z, 1.7, 40), [], 'nothing in reach from far above')
  const hit = extras.strike(cone.x, cone.z, 1.7, 0)
  assert.ok(hit.length >= 1 && hit.length <= 2)
  const report = hit.find((h) => h.x === cone.x && h.z === cone.z)
  assert.deepEqual(report, { prop: 'cone', x: cone.x, y: cone.y, z: cone.z, tint: report.tint, glass: false, loose: true, weight: report.weight })
  assert.ok(report.tint.length === 3 && report.tint[0] > report.tint[2] && report.weight > 0 && report.weight < 0.3)
  assert.equal(extras.counts.cone, standing.cone - hit.filter((h) => h.prop === 'cone').length)
  assert.deepEqual(extras.strike(cone.x, cone.z, 1.7, 0), [], 'it can only be knocked over once')
  // It tumbles away from where it stood, comes to rest, and is cleared away.
  extras.update(0.05, { ...state, x: cone.x, z: cone.z })
  assert.equal(cones.count, before, 'still drawn while it rolls')
  assert.ok(extras.stats().flying >= 1)
  const m = new THREE.Matrix4(), at = new THREE.Vector3()
  const where = () => { let best = Infinity; for (let i = 0; i < cones.count; i++) { cones.getMatrixAt(i, m); at.setFromMatrixPosition(m); best = Math.min(best, hypot(at.x - cone.x, at.z - cone.z)) } return best }
  for (let i = 0; i < 40; i++) extras.update(0.05, { ...state, x: cone.x, z: cone.z })
  assert.ok(where() > 0.5, 'nothing is left standing on the spot')
  for (let i = 0; i < 400; i++) extras.update(0.05, { ...state, x: cone.x, z: cone.z })
  assert.equal(extras.stats().flying, 0)
  assert.equal(cones.count, before - hit.filter((h) => h.prop === 'cone').length)
  // A camera post goes over with its camera, and is reported once, as glass and metal.
  const pole = planned.items.pole[0]
  const down = extras.strike(pole.x, pole.z, 1.7, pole.y)
  assert.deepEqual(down.filter((h) => h.prop === 'cctv').map((h) => [h.x, h.z, h.glass, h.weight]), [[pole.x, pole.z, true, 1]])
  assert.equal(extras.counts.cctv, standing.cctv - 1)
  for (let i = 0; i < 30; i++) extras.update(0.05, { ...state, x: pole.x, z: pole.z })
  const heads = scene.getObjectByName('extras-cctv')
  let low = Infinity
  for (let i = 0; i < heads.count; i++) { heads.getMatrixAt(i, m); at.setFromMatrixPosition(m); if (hypot(at.x - pole.x, at.z - pole.z) < 6) low = Math.min(low, at.y) }
  assert.ok(low < pole.y + 4, `the camera came down with its post: ${low}`)
  // Skips, scaffolding, sand and bricks are not for knocking over.
  const skip = planned.items.skip[0]
  assert.ok(!extras.strike(skip.x, skip.z, 1.7, skip.y).some((h) => ['skip', 'scaffold', 'sandpile', 'brickstack', 'litter'].includes(h.prop)))
  // A building brought down takes its scaffolding with it.
  extras.update(1, { ...state, x: planned.items.scaffold[0].x, z: planned.items.scaffold[0].z })
  const up = scene.getObjectByName('extras-scaffold').count
  for (const b of tile.buildings) b.down = true
  extras.update(1, { ...state, x: planned.items.scaffold[0].x, z: planned.items.scaffold[0].z })
  assert.ok(up > 0 && scene.getObjectByName('extras-scaffold').count === 0)
  for (const b of tile.buildings) b.down = false
  // The closed strip can be asked for, street by street.
  assert.equal(extras.works(planned.works[0].e.tile.edges.find((e) => e.kind === 6)).width, 1.6)
  assert.equal(extras.works(tile.edges.find((e) => e.kind === 8)), null)

  // The tile leaves: every instance is freed and every count is back to zero.
  extras.clear(tile)
  extras.update(1, state)
  for (const k of KINDS) assert.equal(extras.counts[k], 0, k)
  assert.deepEqual(extras.stats(), { props: 0, triangles: 0, tiles: 0, draws: 0, flying: 0, bodies: 0 })
  for (const name in PROPS) assert.equal(scene.getObjectByName('extras-' + name).count, 0)
  assert.deepEqual(extras.strike(cone.x, cone.z, 400, 0), [])
  assert.equal(extras.works(planned.works[0].e), null)
  // Streaming it in again puts the street back as it was, the cone and the camera too.
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  assert.deepEqual(extras.counts, standing)
  extras.clear(tile.id)
  for (const k of KINDS) assert.equal(extras.counts[k], 0, k)
  extras.dispose()
  assert.equal(scene.getObjectByName('street-extras'), undefined)
  assert.equal([...extras.furnish(tile, city, city.terrain)].length, 0)
})

test('a typical built-up tile at the usual shares stays far inside the budget, and low detail is thinner', (t) => {
  const scene = new THREE.Scene()
  const extras = createExtras({ scene })
  const city = new City()
  const tile = city.add(0, 0, town)
  let steps = 0
  for (const _ of extras.furnish(tile, city, city.terrain)) steps++
  assert.ok(steps >= 4, 'furnish yields between steps')
  const full = extras.counts
  let most = { triangles: 0 }
  for (let x = 25; x < 500; x += 50)
    for (let z = -25; z > -500; z -= 50) {
      extras.update(1, { x, z })
      if (extras.stats().triangles > most.triangles) most = extras.stats()
    }
  t.diagnostic(`built-up tile, usual shares: ${JSON.stringify(full)}; busiest view ${JSON.stringify(most)}`)
  assert.ok(most.draws <= 14 && most.triangles <= 60000)
  assert.ok(full.pothole > 0 && full.bags > 0 && full.litter > 0 && full.cctv > 0)
  // A tile that is removed while it is being dressed is not kept.
  const late = createExtras({ scene })
  const going = late.furnish(tile, city, city.terrain)
  going.next()
  city.remove(0, 0)
  for (const _ of going) {}
  assert.equal(late.stats().tiles, 0)
  assert.equal(late.counts.pothole, 0)
  late.dispose()
  extras.dispose()

  // Low detail: no litter, about half the bags and sites, and the very same potholes and roadworks,
  // because those are what the car feels.
  const again = new City(), same = again.add(0, 0, town)
  const rich = dress(again, same, forced), lean = dress(again, same, { ...forced, low: true })
  assert.equal(lean.items.litter.length, 0)
  assert.ok(lean.items.bags.length < rich.items.bags.length && lean.items.scaffold.length < rich.items.scaffold.length)
  assert.ok(lean.items.pole.length <= rich.items.pole.length)
  assert.deepEqual(lean.potholes.map((p) => [p.x, p.z, p.r, p.depth]), rich.potholes.map((p) => [p.x, p.z, p.r, p.depth]))
  for (const name of ['cone', 'barrier', 'sandpile', 'sign_works']) assert.deepEqual(lean.items[name].map((i) => i.m), rich.items[name].map((i) => i.m), name)
  const richPlaces = new Set(all(rich).map((i) => i.prop + i.m.join()))
  for (const it of all(lean)) assert.ok(richPlaces.has(it.prop + it.m.join()), `low detail invents nothing: ${it.prop}`)
  const slim = createExtras({ scene, low: true })
  for (const name in PROPS) assert.equal(scene.getObjectByName('extras-' + name).castShadow, false)
  slim.dispose()
  assert.deepEqual(Object.keys(RATES), ['works', 'sites'])
})

test('the model pack replaces the built-in shapes and keeps every instance where it was', async (t) => {
  // Without a page there is nothing to fetch: the built-in shapes stay.
  const plainly = createExtras({ scene: new THREE.Scene() })
  assert.equal(await plainly.ready, false)
  plainly.dispose()
  t.mock.method(globalThis, 'fetch', async (url) => {
    const data = readFileSync(new URL(String(url).split('?')[0]))
    return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }
  })
  const scene = new THREE.Scene()
  const extras = createExtras({ scene, load: true, stamp: 'abc', works: 1, sites: 1 })
  const city = new City()
  const tile = city.add(0, 0, town)
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  const state = { x: 120, z: -200 }
  extras.update(0.016, state)
  const builtIn = Object.fromEntries(Object.keys(PROPS).map((name) => [name, scene.getObjectByName('extras-' + name).geometry]))
  const count = (name) => scene.getObjectByName('extras-' + name).count
  const before = Object.fromEntries(Object.keys(PROPS).map((name) => [name, count(name)]))
  const first = new THREE.Matrix4(), then = new THREE.Matrix4()
  scene.getObjectByName('extras-cone').getMatrixAt(0, first)
  assert.equal(await extras.ready, true)
  extras.update(0.016, state)
  for (const name in PROPS) {
    const mesh = scene.getObjectByName('extras-' + name), swapped = name !== 'pole' && name !== 'pothole'
    assert.equal(mesh.geometry !== builtIn[name], swapped, name)
    assert.ok(mesh.geometry.attributes.color && mesh.geometry.attributes.normal, name)
    if (swapped) {
      // Its colours are the pack's paint, squared, for a stock material to read.
      const paint = mesh.geometry.attributes.paint, colour = mesh.geometry.attributes.color
      assert.ok(abs(colour.getX(3) - paint.getX(3) ** 2) < 1e-6 && abs(colour.getZ(5) - paint.getZ(5) ** 2) < 1e-6)
    }
    // A richer model is drawn fewer times, never over its share of the triangles.
    const triangles = (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3
    assert.ok(count(name) * triangles <= PROPS[name].budget, name)
    assert.ok(count(name) === before[name] || count(name) === Math.floor(PROPS[name].budget / triangles), `${name}: ${before[name]} then ${count(name)}`)
  }
  scene.getObjectByName('extras-cone').getMatrixAt(0, then)
  assert.deepEqual(then.elements, first.elements)
  for (let x = 25; x < 500; x += 50)
    for (let z = -25; z > -500; z -= 50) {
      extras.update(1, { x, z })
      assert.ok(extras.stats().draws <= 14 && extras.stats().triangles <= 60000, JSON.stringify(extras.stats()))
    }
  extras.dispose()
  // A pack that cannot be read leaves the built-in shapes and says so.
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 404 }))
  const bare = createExtras({ scene, load: true })
  assert.equal(await bare.ready, false)
  for (const _ of bare.furnish(tile, city, city.terrain)) {}
  bare.update(0.016, state)
  assert.ok(bare.stats().props > 0)
  bare.dispose()
})

test('skips, stacks, sand and scaffold legs are solid, and are let go with their tile', () => {
  const extras = createExtras({ works: 1, sites: 1, load: false })
  const city = new City()
  const tile = city.add(0, 0, town)
  const planned = dress(city, tile, forced)
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  let found = 0
  for (const prop of ['skip', 'brickstack', 'sandpile'])
    for (const it of planned.items[prop]) {
      const hit = extras.blocks(it.x, it.z, 0.3, it.y)
      assert.ok(hit.some((c) => c.prop === prop), prop)
      for (const c of hit) assert.ok(c.r > 0.1 && c.r < 1 && hypot(c.x - it.x, c.z - it.z) < 2.2)
      found++
    }
  assert.ok(found >= 3, 'the town has roadworks or a site')
  // A skip is covered end to end: both ends stop a car, 1.4 m along it from the middle.
  for (const it of planned.items.skip) {
    const sx = hypot(it.m[0], it.m[2])
    for (const a of [-1.4, 1.4]) assert.ok(extras.blocks(it.x + (it.m[0] / sx) * a, it.z + (it.m[2] / sx) * a, 0.2, it.y).length, 'skip end')
  }
  // Scaffolding stops a car at its outer legs only, once however many lifts stand on them.
  const legs = extras.blocks(250, -250, 2000).filter((c) => c.prop === 'scaffold')
  const bays = new Set(planned.items.scaffold.map((i) => Math.round(i.x * 4) + ':' + Math.round(i.z * 4))).size
  assert.equal(legs.length, bays * 2)
  // Nothing far from the height asked for, and nothing once the tile has gone.
  const any = planned.items.sandpile[0] ?? planned.items.brickstack[0]
  assert.equal(extras.blocks(any.x, any.z, 0.3, any.y + 9).length, 0)
  extras.clear(tile)
  assert.equal(extras.blocks(250, -250, 2000).length, 0)
  extras.dispose()
})

test('traffic moves over for roadworks, passes clear of the cones and takes its lane again', () => {
  const extras = createExtras({ works: 1, sites: 0, load: false })
  const city = new City()
  const tile = city.add(0, 0, town)
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  const strips = tile.edges.map((e) => extras.works(e)).filter(Boolean)
  assert.ok(strips.length >= 2)
  for (const strip of strips) {
    const e = strip.e, t = new Traffic(city, 1)
    t.closed = extras.works
    t.n = 1
    t.place(0, e, 1, Math.max(1, strip.from - 40))
    t.lane[0] = t.lanes(e) - 1
    t.off[0] = t.offset(e, t.lane[0])
    const lane = t.off[0]
    t.kind[0] = 0; t.v[0] = 8; t.pace[0] = 1
    const player = { x: 9000, z: 9000, y: 0, speed: 0 }
    let most = -Infinity, fastest = 0, passed = false
    for (let i = 0; i < 60 * 40 && t.edge[0] === e; i++) {
      t.update(1 / 60, player)
      if (t.edge[0] !== e) break
      if (t.s[0] > strip.s0 - 4.5 && t.s[0] < strip.s1 + 4.5) { most = Math.max(most, t.off[0]); fastest = Math.max(fastest, t.v[0]) }
      if (t.s[0] > strip.to) { passed = true; break }
    }
    assert.ok(passed, 'the car got past')
    // The cones stand 1.4 m in from the kerb; the car's left side stays right of them.
    assert.ok(most + 0.95 < e.width / 2 - 1.4 - 0.18, `clear of the cones: ${most} on a ${e.width} m street`)
    // A car that had to leave its lane does so at a crawl; one with room to spare just drives by.
    if (lane > e.width / 2 - strip.width - 1.25) { assert.ok(fastest <= 7.3, `at a crawl: ${fastest}`); assert.ok(most < lane - 0.2) }
    // And it is back in its lane a little further on, unless the street ends first.
    for (let i = 0; i < 60 * 6 && t.edge[0] === e; i++) t.update(1 / 60, player)
    if (t.edge[0] === e) assert.ok(abs(t.off[0] - lane) < 0.05)
    // A car going the other way is not on the closed side and keeps its lane.
    if (!(e.flags & 1)) {
      const o = new Traffic(city, 1)
      o.closed = extras.works
      o.n = 1
      o.place(0, e, -1, Math.min(e.len - 1, strip.to + 30))
      const own = o.off[0]
      o.kind[0] = 0; o.v[0] = 8; o.pace[0] = 1
      for (let i = 0; i < 60 * 5 && o.edge[0] === e; i++) { o.update(1 / 60, player); if (o.edge[0] === e) assert.equal(o.off[0], own) }
    }
  }
  extras.dispose()
})

test('on a narrow street a car waits at roadworks for one coming the other way', () => {
  const extras = createExtras({ works: 1, sites: 0, load: false })
  const city = new City()
  const tile = city.add(0, 0, town)
  for (const _ of extras.furnish(tile, city, city.terrain)) {}
  const strip = tile.edges.map((e) => extras.works(e)).filter(Boolean).sort((a, b) => a.e.width - b.e.width)[0]
  const e = strip.e
  assert.ok(e.width <= 7, 'the narrowest street with roadworks is a residential one')
  const t = new Traffic(city, 2)
  t.closed = extras.works
  t.n = 2
  t.place(0, e, 1, strip.from - 30)
  t.place(1, e, -1, strip.to + 15)
  for (const i of [0, 1]) { t.lane[i] = 0; t.off[i] = t.offset(e, 0); t.kind[i] = 0; t.pace[i] = 1 }
  t.v[0] = 8; t.v[1] = 0
  // Hold the oncoming car still: the first one must stop short of the cones.
  const player = { x: 9000, z: 9000, y: 0, speed: 0 }
  for (let i = 0; i < 60 * 12; i++) { t.update(1 / 60, player); t.v[1] = 0; t.s[1] = strip.to + 15 }
  assert.ok(t.edge[0] === e && t.s[0] < strip.from, `waiting before the strip: ${t.s[0]} of ${strip.from}`)
  assert.ok(t.v[0] < 0.2)
  // Once it has gone by, the way is clear.
  t.leave(1); t.n = 1
  for (let i = 0; i < 60 * 25 && t.edge[0] === e && t.s[0] < strip.to + 5; i++) t.update(1 / 60, player)
  assert.ok(t.edge[0] !== e || t.s[0] >= strip.to + 5)
})
