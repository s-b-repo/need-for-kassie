// Regression tests for all 10 physics & traffic audit fixes (board #16):
// #1 handling.js dead car braking / no reverse thrust
// #2 crimes.js hijacked getaway stop > 240 m from original scene
// #3 handling.js bridge parapet collision yaw torque sign
// #4 signals.js DriverSignals latches granted at dark/flash robots
// #5 transit.js busLetters partial reverse-side bus lane coordinates
// #6 transit.js BRT station solidMesh castShadow without zebra crossings
// #7 handling.js weaker secondary probe/parapet hit preserves strongest c.nx/c.nz
// #8 baddrivers.js parking-bay theft checks remaining distance on current edge e
// #9 tollgates.js narrow-lane toll plazas mount boom cabinets only on outer islands
// #10 signals.js untilGreen returns null for held robots
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { makeCar, street, drive } from '../public/handling.js'
import { spec, factory } from '../public/model.js'
import { City, BUSWAY, flags as F, laneOffset } from '../public/roam.js'
import { createWalkers } from '../public/walkers.js'
import { createBubbles } from '../public/reactions.js'
import { CRIMES, createCrimes } from '../public/crimes.js'
import { DriverSignals, StopOrder, hold, release, signal, modeOf, untilGreen } from '../public/signals.js'
import { createTransit } from '../public/transit.js'
import { antics, DOING } from '../public/baddrivers.js'
import { createTollgates, lanesOf, PAY } from '../public/tollgates.js'

const { abs, cos, hypot, sin, PI } = Math
const taxi = street(spec(factory[0]))
const dry = { grip: 1, dt: 1 / 60 }

test('#1 handling.js: dead/wrecked car brakes cleanly in either direction and never accelerates in reverse', () => {
  // Moving forward at 20 m/s: brake pedal slows it promptly (not zero-brake coasting) and holds at 0.
  const fwd = Object.assign(makeCar(0, 0, 0), { vz: -20, speed: 20, damage: 1 })
  const coast = Object.assign(makeCar(0, 0, 0), { vz: -20, speed: 20, damage: 1 })
  for (let i = 0; i < 60; i++) {
    drive(fwd, { gas: 0, brake: 1, dir: 0 }, taxi, dry, null)
    drive(coast, { gas: 0, brake: 0, dir: 0 }, taxi, dry, null)
  }
  assert.ok(fwd.speed < coast.speed - 5, `braking dead car (${fwd.speed.toFixed(2)}) must slow far faster than coasting (${coast.speed.toFixed(2)})`)
  for (let i = 0; i < 300; i++) {
    drive(fwd, { gas: 0, brake: 0.4, dir: 0 }, taxi, dry, null)
    assert.equal(fwd.gear, 0, 'dead car stays in gear 0')
    assert.ok(fwd.vz <= 1e-6, `dead car must never reverse: vz=${fwd.vz}`)
  }
  assert.equal(fwd.speed, 0)
  assert.ok(fwd.rpm < 0.01)

  // Standing dead car with brake held stays stationary.
  const still = Object.assign(makeCar(0, 0, 0), { damage: 1 })
  for (let i = 0; i < 180; i++) drive(still, { gas: 0, brake: 1, dir: 0 }, taxi, dry, null)
  assert.equal(still.gear, 0)
  assert.equal(still.speed, 0)
  assert.equal(still.z, 0)
  assert.ok(still.rpm < 0.01)

  // Dead car rolling backwards slows under braking instead of accelerating further backwards.
  const rev = Object.assign(makeCar(0, 0, 0), { vz: 15, speed: 15, damage: 1 })
  for (let i = 0; i < 60; i++) {
    drive(rev, { gas: 0, brake: 1, dir: 0 }, taxi, dry, null)
    assert.equal(rev.gear, 0)
  }
  assert.ok(rev.vz < 8, `braking dead car rolling backwards must decelerate: vz=${rev.vz.toFixed(2)}`)
  for (let i = 0; i < 240; i++) drive(rev, { gas: 0, brake: 1, dir: 0 }, taxi, dry, null)
  assert.equal(rev.speed, 0)
  assert.equal(rev.gear, 0)
})

test('#2 crimes.js: stopping a hijacked getaway car > 240 m from the original scene keeps the crime active and pays out', () => {
  const city = new City()
  // Long 1500 m straight street across three tiles so getaway exceeds LOST = 240 m in either direction.
  for (const tx of [-1, 0, 1]) {
    city.add(tx, 0, {
      n: ['Main Road'],
      r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]],
      b: [[45, 0, 0, 1, -1, [200, 760, 4800, 760, 4800, 850, 200, 850]]],
    })
  }
  let seed = 17
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scene = new THREE.Scene()
  const walkers = createWalkers({ scene, city, ground: () => 0, random, capacity: 40, shadows: false })
  const bubbles = createBubbles({})
  const paid = [], said = []
  const crimes = createCrimes({
    scene, city, ground: () => 0, random, walkers, bubbles,
    buildCar: () => new THREE.Group(),
    say: (t) => said.push(t),
    pay: (n, why) => paid.push([n, why]),
  })
  const car = { x: 80, z: -100, vx: 0, vz: 0, h: PI / 2 }
  const c = crimes.spawn('hijack', 120, -100)
  assert.ok(c)
  const origX = c.x, origZ = c.z
  // Let hijackers take the car and drive > 280 m from the original crime scene while player follows.
  const step = (dt) => {
    crimes.frame(dt, { car, busy: true })
    walkers.update(dt, car, [car], 0)
  }
  for (let i = 0; i < (CRIMES.hijack.time + 1) * 20; i++) step(0.05)
  assert.equal(c.ride.moving, true)
  for (let i = 0; i < 600 && hypot(c.ride.x - origX, c.ride.z - origZ) < 280; i++) {
    car.x = c.ride.x - sin(c.ride.h) * 20
    car.z = c.ride.z + cos(c.ride.h) * 20
    step(0.05)
  }
  assert.ok(hypot(c.ride.x - origX, c.ride.z - origZ) >= 280, 'getaway exceeded LOST=240m')

  // Ram the fleeing car head-on to stop it.
  const r = c.ride
  car.h = r.h + PI
  car.x = r.x + sin(r.h) * 1.6
  car.z = r.z - cos(r.h) * 1.6
  car.vx = -sin(r.h) * 12
  car.vz = cos(r.h) * 12
  step(0.05)
  car.vx = car.vz = 0
  assert.equal(r.moving, false, 'ram stopped the getaway car')
  assert.equal(c.x, r.x, 'c.x updated to stopped car x')
  assert.equal(c.z, r.z, 'c.z updated to stopped car z')
  assert.equal(c.crooks.length, 2, 'hijackers bailed out on foot')

  // Subsequent frames must NOT fail/delete the crime or drop police exemption (crimes.after).
  step(0.05)
  assert.ok(crimes.live.includes(c), 'crime survives after stopping > 240 m from origin')
  assert.ok(!said.includes(CRIMES.hijack.lost), 'must not announce hijackers got away')
  assert.equal(crimes.after, true, 'police exemption stays active near stopped car')

  // Finish the foot chase -> pays out and keeps the stopped scene briefly instead of instant despawn.
  for (let i = 0; i < 700 && c.phase !== 'over'; i++) step(0.05)
  assert.equal(c.phase, 'over')
  assert.equal(crimes.state.stopped, 1)
  assert.equal(paid.length, 1)
  step(0.05)
  assert.ok(crimes.live.includes(c), 'stopped car is not despawned immediately on finish')
  crimes.dispose()
})

test('#3 handling.js: bridge parapet collisions deflect the car away from the barrier, not into it', () => {
  const bridgeCity = (px) => ({
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(), collide: () => 0,
    surface: (x, z, _y, out = {}) => Object.assign(out, {
      y: 6, ground: 0, e: { width: 10 }, lift: 6, margin: 0.4, roof: null, cover: null, px, pz: z,
    }),
  })
  // Grazing East parapet (nx = +1, nz = 0) heading NE (h = +0.3): must yaw counter-clockwise (w < 0) back toward North.
  const eastGraze = Object.assign(makeCar(5, 0, 0.3), { y: 6, vx: 6, vz: -18, speed: hypot(6, 18) })
  drive(eastGraze, {}, taxi, dry, bridgeCity(0))
  assert.ok(eastGraze.w < -0.1, `East parapet graze should deflect left (w < 0), got w=${eastGraze.w}`)

  // Grazing West parapet (nx = -1, nz = 0) heading NW (h = -0.3): must yaw clockwise (w > 0) back toward North.
  const westGraze = Object.assign(makeCar(-5, 0, -0.3), { y: 6, vx: -6, vz: -18, speed: hypot(6, 18) })
  drive(westGraze, {}, taxi, dry, bridgeCity(0))
  assert.ok(westGraze.w > 0.1, `West parapet graze should deflect right (w > 0), got w=${westGraze.w}`)

  // Hard East parapet punch-through (vn > 12) heading NE (h = +0.5): must also yaw counter-clockwise (w < 0).
  const eastHard = Object.assign(makeCar(5, 0, 0.5), { y: 6, vx: 16, vz: -20, speed: hypot(16, 20) })
  drive(eastHard, {}, taxi, dry, bridgeCity(0))
  assert.ok(eastHard.through > 1, 'hard hit broke through parapet')
  assert.ok(eastHard.w < -0.1, `East parapet hard hit should deflect left (w < 0), got w=${eastHard.w}`)
})

test('#4 signals.js: DriverSignals latches granted at dark and flash robots across fast jumps and slow crossings', () => {
  const makeNode = (x, z) => {
    const e = { a: 's', b: 'n', pts: [x, z + 60, x, z], width: 8, kind: 4, flags: 0, dead: false, len: 60 }
    return { key: `${x}_${z}`, x, z, signal: true, edges: [e] }
  }
  // Heading north (h = 0, toward -z) approaching node at (x, 0) from south (+z): arm.line = 8.0, halfLength = 2 -> gap = car.z - 10.
  const carAt = (x, gap, speed) => ({ x: x - 1.5, z: gap + 10, h: 0, speed })

  // Path (a): jump from gap = -0.2 to gap = -1.3 in a single frame (skipping [-1.0, -0.6]) after being granted.
  const watch = new DriverSignals(), traffic = { order: new StopOrder(), signalMode: 2, time: 0 }
  const n1 = makeNode(0, 0)
  for (let i = 0; i < 10; i++) { traffic.time = i * 0.1; watch.update([n1], carAt(0, 1, 0), traffic, 2) }
  traffic.time = 1.0
  assert.equal(watch.update([n1], carAt(0, -0.2, 8), traffic, 2).action, 'proceed')
  traffic.time = 1.1
  const fastCross = watch.update([n1], carAt(0, -1.3, 15), traffic, 2)
  assert.equal(fastCross.action, 'proceed')
  assert.equal(fastCross.event, 'clean')
  assert.equal(watch.stamps.size, 1)

  // Path (b): stop at gap = 5, wait until granted, then take > 3.35 s (past line.until) to cross gap < -0.6.
  const n2 = makeNode(100, 0)
  for (let i = 0; i < 10; i++) { traffic.time = 10 + i * 0.1; watch.update([n2], carAt(100, 5, 0), traffic, 2) }
  traffic.time = 11.0
  assert.equal(watch.update([n2], carAt(100, 4.5, 0.5), traffic, 2).action, 'proceed')
  // Advance 4.5 s (exceeds StopOrder's 3.35 s clearance window) while moving > 0.65 m/s.
  traffic.time = 15.5
  const slowCross = watch.update([n2], carAt(100, -0.8, 2.0), traffic, 2)
  assert.equal(slowCross.action, 'proceed')
  assert.equal(slowCross.event, 'clean')
  assert.equal(watch.stamps.size, 2)

  // Control: never stopping and jumping straight to gap = -1.3 still counts as 'missed'.
  const n3 = makeNode(200, 0)
  traffic.time = 20.0
  assert.equal(watch.update([n3], carAt(200, 1.0, 15), traffic, 2).action, 'stop')
  traffic.time = 20.1
  const blown = watch.update([n3], carAt(200, -1.3, 15), traffic, 2)
  assert.equal(blown.event, 'missed')
  assert.equal(watch.stamps.size, 0)
})

test('#5 transit.js: partial bus lanes on reverse carriageways (side === 1) paint BUS letters inside [s0, s1]', () => {
  const city = new City()
  city.scenery = false
  // 300 m eastbound street at z = -100, x = 0..300 (a->b is east, side 1 is westbound b->a).
  const tile = city.add(0, 0, { n: ['Westbound Ave'], r: [[3, 0, 0, 130, 4, 0, 60, [0, 1000, 3000, 1000]]], b: [] })
  const e = tile.edges[0]
  // Partial reverse bus lane from x = 20..160 (s0 = 20, s1 = 160 in e.a -> e.b coordinates), kerb lane bit 0 -> lane 1.
  // Data row: [dir=-1, mask=1, n=2, x0_dm, y0_dm, x1_dm, y1_dm] (y north -> z = -y/10).
  const data = { tiles: { [tile.id]: { b: [[-1, 1, 2, 260, 1000, 1540, 1000]], p: [], g: [], c: [] } } }
  const t = createTransit({ city, ground: () => 0, data })
  t.add(tile)
  assert.ok(e.bus?.[1], 'reverse bus lane matched')
  const r = e.bus[1]
  assert.ok(r.s0 >= 15 && r.s0 <= 30 && r.s1 >= 150 && r.s1 <= 165, `span [${r.s0}, ${r.s1}]`)

  const letters = t.group.children.find((o) => o.isInstancedMesh)
  assert.ok(letters.count >= 1, 'BUS letters placed')
  const pos = new THREE.Vector3(), m = new THREE.Matrix4()
  const expectedZ = -100 + laneOffset(e, 1) // westbound (h = -PI/2): left-of-travel is +z (south)
  for (let i = 0; i < letters.count; i++) {
    letters.getMatrixAt(i, m)
    pos.setFromMatrixPosition(m)
    assert.ok(pos.x > r.s0 && pos.x < r.s1, `BUS letter x=${pos.x.toFixed(1)} must be inside [${r.s0}, ${r.s1}]`)
    assert.ok(abs(pos.z - expectedZ) < 0.05, `BUS letter z=${pos.z.toFixed(2)} on reverse kerb lane (${expectedZ.toFixed(2)})`)
  }
  t.dispose()
})

test('#6 transit.js: BRT station solid mesh casts shadows even when tile has no zebra crossings (glass never casts)', () => {
  const makeTileWithStation = (withZebra) => {
    const city = new City()
    city.scenery = false
    const tile = city.add(0, 0, {
      n: ['Rea Vaya', 'Cross St'],
      r: [
        [BUSWAY, 0, F.oneway, 70, 2, 0, 60, [0, 1000, 3000, 1000]],
        [4, 1, 0, 80, 2, 0, 60, [2000, 200, 2000, 2000]],
      ],
      b: [],
    })
    // Closed platform polygon (10 m x 4 m) beside the busway at x = 100..110, y = 104..108 (dm: 1000..1100, 1040..1080).
    const plat = [0, 1, 1000, 1040, 1100, 1040, 1100, 1080, 1000, 1080]
    const cross = withZebra ? [[0, 2000, 500]] : []
    const t = createTransit({ city, ground: () => 0, low: false, data: { tiles: { [tile.id]: { b: [], p: [plat], g: [], c: cross } } } })
    t.add(tile)
    const viewGroup = t.group.children.find((o) => o.type === 'Group')
    const meshes = viewGroup.children
    const solid = meshes.find((m) => m.geometry.attributes.color)
    const glass = meshes.find((m) => m.material.transparent)
    const paint = meshes.find((m) => !m.geometry.attributes.color && !m.material.transparent)
    return { t, solid, glass, paint }
  }

  // Without zebra crossings: solid is children[0], glass is children[1].
  const noZebra = makeTileWithStation(false)
  assert.ok(noZebra.solid && noZebra.glass && !noZebra.paint)
  assert.equal(noZebra.solid.castShadow, true, 'solid BRT station mesh must cast shadows without zebras')
  assert.equal(noZebra.glass.castShadow, false, 'transparent glass must not cast shadows')
  noZebra.t.dispose()

  // With zebra crossings: paint, solid, glass all present.
  const withZebra = makeTileWithStation(true)
  assert.ok(withZebra.paint && withZebra.solid && withZebra.glass)
  assert.equal(withZebra.paint.castShadow, false)
  assert.equal(withZebra.solid.castShadow, true)
  assert.equal(withZebra.glass.castShadow, false)
  withZebra.t.dispose()
})

test('#7 handling.js: weaker secondary probe or parapet hits do not overwrite stronger c.nx/c.nz', () => {
  const wallFront = { id: 'front' }, wallSide = { id: 'side' }
  // Three probes: front (o > 0) hits hard (hit = 12, normal = (0, 1)), rear (o < 0) brushes lightly (hit = 1.5, normal = (-1, 0)).
  let call = 0
  const cityProbes = {
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(),
    collide(probe) {
      call++
      if (call === 1) { probe.z += 0.2; probe.nx = 0; probe.nz = 1; probe.wall = wallFront; return 12 }
      if (call === 3) { probe.x -= 0.05; probe.nx = -1; probe.nz = 0; probe.wall = wallSide; return 1.5 }
      return 0
    },
    surface: (x, z, _y, out = {}) => Object.assign(out, { y: 0, ground: 0, e: null, lift: 0, margin: Infinity, roof: null, cover: null, px: x, pz: z }),
  }
  const c1 = Object.assign(makeCar(0, 0, 0), { y: 0, vz: -15, speed: 15 })
  drive(c1, {}, taxi, dry, cityProbes)
  assert.equal(c1.impact, 12)
  assert.deepEqual([c1.nx, c1.nz], [0, 1], 'strongest front probe normal preserved')
  assert.equal(c1.wall, wallFront)

  // Strong wall hit (hit = 10, normal = (0, 1)) followed by weak parapet graze (vn = 2, normal = (-1, 0)).
  let wallHit = false
  const cityWallThenParapet = {
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(),
    collide(probe) {
      if (!wallHit) { wallHit = true; probe.z += 0.2; probe.nx = 0; probe.nz = 1; probe.wall = wallFront; return 10 }
      return 0
    },
    surface: (x, z, _y, out = {}) => Object.assign(out, { y: 6, ground: 0, e: { width: 10 }, lift: 6, margin: 0.5, roof: null, cover: null, px: 0, pz: z }),
  }
  const c2 = Object.assign(makeCar(5, 0, 0), { y: 6, vx: 2, vz: -10, speed: hypot(2, 10) })
  drive(c2, {}, taxi, dry, cityWallThenParapet)
  assert.equal(c2.impact, 10)
  assert.deepEqual([c2.nx, c2.nz], [0, 1], 'weak parapet graze must not overwrite strong wall normal')

  // Light wall brush (hit = 1.5) followed by stronger parapet hit (vn = 8, outward (+1, 0) -> inward (-1, 0)).
  let lightHit = false
  const cityLightWallThenParapet = {
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(),
    collide(probe) {
      if (!lightHit) { lightHit = true; probe.z += 0.05; probe.nx = 0; probe.nz = 1; return 1.5 }
      return 0
    },
    surface: (x, z, _y, out = {}) => Object.assign(out, { y: 6, ground: 0, e: { width: 10 }, lift: 6, margin: 0.5, roof: null, cover: null, px: 0, pz: z }),
  }
  const c3 = Object.assign(makeCar(5, 0, 0), { y: 6, vx: 8, vz: -10, speed: hypot(8, 10) })
  drive(c3, {}, taxi, dry, cityLightWallThenParapet)
  assert.ok(c3.impact >= 7.5 && abs(c3.nx + 1) < 1e-6 && abs(c3.nz) < 1e-6, 'stronger parapet hit updates c.nx/c.nz')
})

test('#8 baddrivers.js: parking-bay theft requires room on the current edge e, not combined multi-edge left', () => {
  const makeSplit = (e1Len, e2Len) => {
    const e1 = { a: 'a', b: 'm', pts: [0, 0, 0, -e1Len], cum: [0, e1Len], len: e1Len, kind: 5, width: 7, lanes: 2, flags: 0, speed: 16, lift: null, cars: [0, 1], tile: { props: [] } }
    const e2 = { a: 'm', b: 'c', pts: [0, -e1Len, 0, -(e1Len + e2Len)], cum: [0, e2Len], len: e2Len, kind: 5, width: 7, lanes: 2, flags: 0, speed: 16, lift: null, cars: [], tile: { props: [] } }
    const nodes = new Map([
      ['a', { key: 'a', x: 0, z: 0, edges: [e1] }],
      ['m', { key: 'm', x: 0, z: -e1Len, edges: [e1, e2] }],
      ['c', { key: 'c', x: 0, z: -(e1Len + e2Len), edges: [e2] }],
    ])
    const city = { nodes, inBuilding: () => false, blocked: () => false }
    const t = {
      city, time: 100, nextTheft: 0, random: () => 0.5, antics: [0, 0, 0, 0, 0, 0], honks: [],
      edge: [e1, e1], dir: [1, 1], s: [0, 0], v: [10, 8], lane: [0, 0], kind: [0, 0], state: [0, 0],
      x: [0, 0], y: [0, 0], z: [0, 0], h: [0, 0],
      drv: [{ type: 'senseless' }, { type: 'careful' }],
      bad: [0, 0], badS: [0, 0], badT: [0, 0], plan: [null, null], verge: [0, 0], thief: [-1, -1],
      offset: () => 1.75,
    }
    return { t, e1 }
  }

  // Case A: Split street e1 = 50 m + e2 = 120 m (combined left > 85), car j at s = 20 -> jLeft = 30 <= 35, c.left = 45 > 40.
  // Theft MUST NOT start because spot + 9.5 would be at s = 45.5 (too close to edge end / past 35 m guard).
  const a = makeSplit(50, 120)
  a.t.s = [5, 20]; a.t.z = [-5, -20]
  antics(a.t, 0, 0.05, { want: 14, left: 45, lanes: 1, lead: 1, lg: 15, player: { x: 0, y: 0, z: 20, vx: 0, vz: 0 } })
  assert.notEqual(a.t.bad[0], DOING.stealing, 'must not steal bay when jLeft <= 35 on split edge')
  assert.equal(a.t.bad[1], DOING.none)
  assert.equal(a.t.nextTheft, 0, 'cooldown must not be consumed')

  // Case B: Reverse direction (d = -1), car j near s = 0 (jLeft = 20 <= 35), combined left with preceding edge > 85.
  const b = makeSplit(50, 120)
  const e0 = { a: 'p', b: 'a', pts: [0, 120, 0, 0], cum: [0, 120], len: 120, kind: 5, width: 7, lanes: 2, flags: 0, speed: 16, lift: null, cars: [], tile: { props: [] } }
  b.t.city.nodes.get('a').edges.push(e0)
  b.t.dir = [-1, -1]; b.t.h = [PI, PI]; b.t.s = [42, 20]; b.t.z = [-42, -20]
  antics(b.t, 0, 0.05, { want: 14, left: 42, lanes: 1, lead: 1, lg: 22, player: { x: 0, y: 0, z: -60, vx: 0, vz: 0 } })
  assert.notEqual(b.t.bad[0], DOING.stealing, 'must not steal bay going d=-1 when jLeft <= 35')
  assert.equal(b.t.bad[1], DOING.none)
  assert.equal(b.t.nextTheft, 0)

  // Case C: Plenty of room on e1 itself (e1 = 120 m, i at s = 20 -> c.left = 100, j at s = 35 -> jLeft = 85 > 35).
  const ok = makeSplit(120, 100)
  ok.t.s = [20, 35]; ok.t.z = [-20, -35]
  antics(ok.t, 0, 0.05, { want: 14, left: 100, lanes: 1, lead: 1, lg: 15, player: { x: 0, y: 0, z: 0, vx: 0, vz: 0 } })
  assert.equal(ok.t.bad[0], DOING.stealing)
  assert.equal(ok.t.bad[1], DOING.robbed)
  assert.ok(ok.t.badS[0] > 0 && ok.t.badS[0] < 120 && ok.t.badS[1] > 0 && ok.t.badS[1] < 120)
})

test('#9 tollgates.js: narrow-lane plazas mount boom cabinets only on outer concrete islands and swing across their lanes', () => {
  const narrowPlazas = [
    { kind: 'plaza', name: 'Narrow 2W 2L', x: 0, y: 0, z: 0, h: 0, width: 6, lanes: 2, offs: [-3.8, 3.8], oneway: false, roofed: false },
    { kind: 'plaza', name: 'Narrow 1W 2L', x: 0, y: 0, z: 0, h: 0, width: 6, lanes: 2, offs: [-3.8, 3.8], oneway: true, roofed: false },
    { kind: 'plaza', name: 'Narrow 1W 3L', x: 0, y: 0, z: 0, h: 0, width: 9, lanes: 3, offs: [-5.3, 5.3], oneway: true, roofed: false },
    { kind: 'plaza', name: 'Narrow 2W 4L', x: 0, y: 0, z: 0, h: 0, width: 12, lanes: 4, offs: [-6.8, 6.8], oneway: false, roofed: false },
  ]
  for (const t of narrowPlazas) {
    const gates = lanesOf(t)
    assert.equal(gates.length, 2, `${t.name}: two outer-island booms`)
    for (const g of gates) {
      // Cabinet (half-width 0.17) must sit completely on one of the concrete islands (half-width 0.6) in t.offs.
      assert.ok(
        t.offs.some((o) => abs(g.px - o) + 0.17 <= 0.6 + 1e-9),
        `${t.name}: cabinet px=${g.px} must sit on an island in [${t.offs}]`,
      )
      // Boom tip extends across its lane past mid and stays inside the lane.
      const end = g.px - g.post * g.len
      assert.ok(abs(end - g.mid) < g.half + 0.01 && (end - g.mid) * g.post < 0, `${t.name}: boom tip ${end} vs lane [${g.mid - g.half}, ${g.mid + g.half}]`)
    }
    // Check 3D boom instance transforms: base at g.px, tip at end (not protruding off the road!).
    const tg = createTollgates({})
    tg.sync([t])
    tg.update(0.016, { car: { x: 0, y: 0, z: 100, vx: 0, vz: 0 } })
    const booms = tg.moving[0]
    assert.equal(booms.count, 2, t.name)
    const m = new THREE.Matrix4()
    for (let i = 0; i < 2; i++) {
      booms.getMatrixAt(i, m)
      const base = new THREE.Vector3(0, 0, 0).applyMatrix4(m)
      const tip = new THREE.Vector3(1, 0, 0).applyMatrix4(m)
      const g = t.gates[i], expectedEnd = g.px - g.post * g.len
      assert.ok(abs(base.x - g.px) < 1e-4 && abs(tip.x - expectedEnd) < 1e-4, `${t.name} gate ${i}: base ${base.x.toFixed(2)}, tip ${tip.x.toFixed(2)} vs ${expectedEnd.toFixed(2)}`)
    }
    tg.dispose()
  }

  // Verify slow car opens and fast car breaks lane 0 (left outer island, post = -1) on a narrow 2-way plaza.
  const t = { kind: 'plaza', name: 'Narrow Drive', x: 0, y: 0, z: 0, h: 0, width: 6, lanes: 2, offs: [-3.8, 3.8], oneway: false, roofed: false }
  const tg = createTollgates({})
  tg.sync([t])
  const slowCar = { x: -1.5, y: 0, z: 40, vx: 0, vz: -(PAY - 3), speed: PAY - 3 }
  let peakUp = 0, broken = []
  for (let k = 0; k < 400 && slowCar.z > -10; k++) {
    slowCar.z -= (PAY - 3) / 60
    broken.push(...tg.update(1 / 60, { car: slowCar }))
    peakUp = Math.max(peakUp, t.gates[0].up)
  }
  assert.equal(broken.length, 0)
  assert.ok(peakUp > 0.9, 'narrow lane 0 boom lifts for slow car')
  tg.dispose()
})

test('#10 signals.js: untilGreen returns null while a robot is held via hold(), and resumes after release()', () => {
  const node = { key: 'held-test', x: 120, z: 340, signal: true, edges: [] }
  try {
    assert.equal(typeof untilGreen(node, 0, 5, 1), 'number')
    hold(node, 0, 50)
    assert.equal(modeOf(node, 1), 'live')
    assert.equal(signal(node, 0, 10, 1), 'green')
    assert.equal(signal(node, PI / 2, 10, 1), 'red')
    // Documented contract: null when out, flashing, or held — for both green and red approaches and any mode.
    for (const mode of [0, 1, 2, 3]) {
      assert.equal(untilGreen(node, 0, 10, mode), null, `held green approach mode=${mode}`)
      assert.equal(untilGreen(node, PI / 2, 10, mode), null, `held red approach mode=${mode}`)
    }
    release(50)
    assert.equal(typeof untilGreen(node, 0, 55, 1), 'number', 'resumes after release')
    assert.equal(typeof untilGreen(node, PI / 2, 55, 1), 'number', 'resumes after release')
  } finally {
    release(Infinity)
  }
})
