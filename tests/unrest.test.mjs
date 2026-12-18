import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from '../public/three.module.min.js'
import { createUnrest } from '../public/unrest.js'

const CLEAR = 1.2
const make = () => {
  const scene = new THREE.Scene()
  return { scene, unrest: createUnrest({ scene }) }
}
// Seeded generator for repeatable paths.
function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0
    return a / 4294967296
  }
}
const snapshot = (u) => JSON.stringify([u.zones, u.obstacles.map(({ id, ...o }) => o), u.zones.map((z) => u.figures(z.id))])
// Road frame: u runs along the heading, v across it.
const local = (zone, p) => {
  const dx = p.x - zone.x,
    dz = p.z - zone.z
  return {
    u: dx * Math.sin(zone.heading) - dz * Math.cos(zone.heading),
    v: dx * Math.cos(zone.heading) + dz * Math.sin(zone.heading),
  }
}

test('a seed always builds the same roadblock and different seeds differ', () => {
  const build = (seed) => {
    const { unrest } = make()
    unrest.spawn({ x: 420, z: -1310, heading: 1.1, width: 9, seed })
    return snapshot(unrest)
  }
  assert.equal(build(7), build(7))
  assert.notEqual(build(7), build(8))
  const { unrest } = make()
  const a = unrest.spawn({ x: 0, z: 0, heading: 0, width: 8, seed: 3 })
  const b = unrest.spawn({ x: 300, z: 0, heading: 0, width: 8, seed: 3 })
  assert.ok(Number.isInteger(a) && Number.isInteger(b) && a !== b)
  assert.equal(unrest.zones.length, 2)
  const ids = unrest.obstacles.map((o) => o.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('the barricade closes the carriageway except for one car-wide gap', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const width = 5.5 + (seed % 9) * 1.7
    const heading = seed * 0.37
    const { unrest } = make()
    const id = unrest.spawn({ x: 50 * seed, z: -20 * seed, heading, width, seed })
    const zone = unrest.zones[0]
    assert.equal(zone.id, id)
    const spans = unrest.obstacles
      .map((o) => ({ o, ...local(zone, o) }))
      .filter((p) => Math.abs(p.u) < 1)
      .map((p) => [p.v - p.o.r, p.v + p.o.r])
      .sort((a, b) => a[0] - b[0])
    const gaps = []
    let edge = -width / 2
    for (const [from, to] of spans) {
      if (from > edge) gaps.push([edge, Math.min(from, width / 2)])
      edge = Math.max(edge, to)
    }
    if (edge < width / 2) gaps.push([edge, width / 2])
    const open = gaps.map(([a, b]) => b - a).filter((g) => g > 0.001)
    const wide = open.filter((g) => g >= 2.6)
    assert.equal(wide.length, 1, 'seed ' + seed + ' gaps ' + open)
    assert.ok(wide[0] <= 4, 'seed ' + seed + ' gap ' + wide[0])
    assert.ok(open.every((g) => g >= 2.6 || g < 0.7), 'seed ' + seed + ' gaps ' + open)
    assert.ok(Math.abs(wide[0] - zone.gap.width) < 0.05)
    const centre = local(zone, zone.gap)
    assert.ok(Math.abs(centre.u) < 1e-6 && Math.abs(centre.v) <= width / 2)
    // At least one fire, and every obstacle is a well-formed circle of a known kind.
    assert.ok(unrest.obstacles.some((o) => o.kind === 'tyres'))
    assert.ok(unrest.heat(...Object.values(unrest.obstacles.find((o) => o.kind === 'tyres')).slice(2, 4)) > 0.5)
    for (const o of unrest.obstacles) {
      assert.ok(['tyres', 'rock', 'barrier', 'bin', 'drum'].includes(o.kind))
      assert.equal(o.fixed, o.kind === 'tyres' || o.kind === 'barrier')
      assert.ok(o.zone === id && o.r > 0.1 && o.r < 1 && Number.isFinite(o.x + o.z))
    }
    assert.ok(zone.crowd >= 30 && zone.crowd <= 60)
    assert.equal(unrest.figures(id).length, zone.crowd)
  }
})

test('loose obstacles can be knocked away, fixed ones never', () => {
  const { unrest } = make()
  unrest.spawn({ x: 10, z: 20, heading: 0.4, width: 10, seed: 21 })
  const live = unrest.obstacles
  const before = live.length
  const fixed = live.filter((o) => o.fixed)
  const loose = live.filter((o) => !o.fixed)
  assert.ok(fixed.length && loose.length)
  for (const o of fixed) assert.equal(unrest.hit(o.id, 30, 0), false)
  assert.equal(live.length, before)
  assert.equal(unrest.hit(loose[0].id, 18, -6), true)
  assert.equal(unrest.hit(loose[0].id, 18, -6), false)
  assert.equal(unrest.hit(987654, 1, 1), false)
  assert.equal(live.length, before - 1)
  assert.equal(unrest.obstacles, live)
  assert.ok(!live.includes(loose[0]))
  // The debris flies, lands, settles and fades without errors or runaway values.
  for (let i = 0; i < 60 * 12; i++) unrest.update(1 / 60, { cars: [] })
  for (const o of loose.slice(1)) assert.equal(unrest.hit(o.id, -40, 40), true)
  for (let i = 0; i < 60 * 12; i++) unrest.update(1 / 60, { cars: [] })
  assert.ok(live.every((o) => o.fixed))
})

test('no crowd figure is ever inside a car clearance circle', () => {
  const dt = 1 / 60
  let closest = Infinity,
    checks = 0
  for (const speed of [5, 20, 60]) {
    for (let run = 0; run < 40; run++) {
      const rand = random(speed * 1000 + run)
      const { unrest } = make()
      const heading = rand() * 6.28
      const width = 6 + rand() * 10
      const id = unrest.spawn({ x: 200, z: -300, heading, width, seed: run + speed })
      const zone = unrest.zones[0]
      const people = unrest.figures(id)
      // One to three cars. Paths aim at figures, at the gap, along the pavements and past the zone.
      const cars = Array.from({ length: 1 + (run % 3) }, (_, k) => {
        const target =
          k === 0 && run % 4 === 0
            ? zone.gap
            : run % 4 === 1
              ? people[Math.floor(rand() * people.length)]
              : { x: zone.x + (rand() - 0.5) * 34, z: zone.z + (rand() - 0.5) * 34 }
        const a = rand() * 6.28
        const reach = 70 + rand() * 40
        return {
          x: target.x - Math.cos(a) * reach,
          z: target.z - Math.sin(a) * reach,
          vx: Math.cos(a) * speed,
          vz: Math.sin(a) * speed,
          r: 2 + rand() * 0.8,
          turn: run % 5 === 2 ? (rand() - 0.5) * 1.2 : 0,
          stop: run % 7 === 3 ? reach / speed : Infinity,
        }
      })
      const steps = Math.ceil((220 / speed + 2) / dt)
      for (let i = 0; i < steps; i++) {
        for (const car of cars) {
          // Some cars weave, some brake to a halt in the middle of the crowd, some jump sideways.
          if (car.turn) {
            const c = Math.cos(car.turn * dt),
              s = Math.sin(car.turn * dt)
            ;[car.vx, car.vz] = [car.vx * c - car.vz * s, car.vx * s + car.vz * c]
          }
          if (i * dt > car.stop) {
            car.vx *= 0.9
            car.vz *= 0.9
          }
          car.x += car.vx * dt
          car.z += car.vz * dt
          if (run % 11 === 5 && i % 97 === 0) car.x += (rand() - 0.5) * 6
        }
        unrest.update(dt, { cars, night: run % 2 })
        for (const p of unrest.figures(id))
          for (const car of cars) {
            const d = Math.hypot(p.x - car.x, p.z - car.z) - car.r
            checks++
            if (d < closest) closest = d
            if (d < CLEAR) assert.fail(`figure ${d.toFixed(3)} m from car edge at ${speed} m/s, run ${run}, step ${i}`)
          }
      }
    }
  }
  assert.ok(checks > 1e6 && closest >= CLEAR, 'closest ' + closest)
  // The brief asks for 0.3 m beyond the car circle. The module holds the full 1.2 m.
  assert.ok(closest >= 0.3)
})

test('a car parked on the crowd is cleared at once, and the crowd walks home afterwards', () => {
  const { unrest } = make()
  const id = unrest.spawn({ x: 0, z: 0, heading: 0, width: 9, seed: 4 })
  const home = unrest.figures(id)
  // Cars appear with no warning on top of people, two of them overlapping.
  const cars = [
    { x: home[3].homeX, z: home[3].homeZ, vx: 0, vz: 0, r: 2.4 },
    { x: home[3].homeX + 1.5, z: home[3].homeZ, vx: 0, vz: 0, r: 2.4 },
    { x: home[20].homeX, z: home[20].homeZ, vx: 0, vz: 0, r: 2.4 },
  ]
  unrest.update(1 / 60, { cars })
  for (const p of unrest.figures(id))
    for (const car of cars) assert.ok(Math.hypot(p.x - car.x, p.z - car.z) >= car.r + CLEAR)
  const displaced = unrest.figures(id).filter((p) => Math.hypot(p.x - p.homeX, p.z - p.homeZ) > 0.5).length
  assert.ok(displaced >= 2)
  // Cars leave. Everyone drifts back at walking pace, not in one jump.
  unrest.update(1 / 60, { cars: [] })
  const soon = unrest.figures(id).filter((p) => Math.hypot(p.x - p.homeX, p.z - p.homeZ) > 0.5).length
  assert.ok(soon >= 2)
  for (let i = 0; i < 60 * 20; i++) unrest.update(1 / 60, { cars: [] })
  for (const p of unrest.figures(id)) assert.ok(Math.hypot(p.x - p.homeX, p.z - p.homeZ) < 0.05)
})

test('fire lights are capped per zone and in total, nearest zones first', () => {
  const { scene, unrest } = make()
  const ids = [0, 1, 2, 3].map((i) => unrest.spawn({ x: i * 200, z: 0, heading: 0, width: 12, seed: 40 + i }))
  const lights = () => scene.children.filter((c) => c.isPointLight)
  assert.ok(lights().length <= 4)
  const focus = new THREE.Vector3(410, 2, 5)
  unrest.update(1 / 60, { cars: [], night: 1, focus })
  const lit = lights().filter((l) => l.intensity > 0)
  assert.ok(lit.length >= 2 && lit.length <= 4)
  const per = new Map()
  for (const l of lit) per.set(l.userData.zone, (per.get(l.userData.zone) ?? 0) + 1)
  assert.ok([...per.values()].every((n) => n <= 2))
  assert.ok(per.has(ids[2]) && !per.has(ids[0]))
  for (const l of lit) assert.ok(Math.abs(l.position.x - 400) < 30 || Math.abs(l.position.x - 600) < 30 || Math.abs(l.position.x - 200) < 30)
  // Daylight: no light contributes.
  unrest.update(1 / 60, { cars: [], night: 0, focus })
  assert.equal(lights().filter((l) => l.intensity > 0 && l.visible).length, 0)
  assert.equal(unrest.stats().lights, 0)
})

test('heat falls off with distance from a fire', () => {
  const { unrest } = make()
  unrest.spawn({ x: 0, z: 0, heading: 0.3, width: 8, seed: 9 })
  const fire = unrest.obstacles.find((o) => o.kind === 'tyres')
  const near = unrest.heat(fire.x, fire.z),
    mid = unrest.heat(fire.x + 30 * Math.sin(0.3), fire.z - 30 * Math.cos(0.3) * 0 + 6),
    far = unrest.heat(fire.x + 400, fire.z)
  assert.ok(near > 0.5 && near <= 1 && mid < near && far === 0)
})

test('zones stay within the draw-call budget and removal leaves the scene empty', () => {
  const { scene, unrest } = make()
  const zones = unrest.zones,
    obstacles = unrest.obstacles
  const a = unrest.spawn({ x: 0, z: 0, heading: 0, width: 8, seed: 1 })
  const b = unrest.spawn({ x: 500, z: 80, heading: 2, width: 14, seed: 2 })
  const c = unrest.spawn({ x: -500, z: 80, heading: 4, width: 6, seed: 3 })
  unrest.update(1 / 60, { cars: [], night: 1, focus: new THREE.Vector3(0, 2, 30) })
  assert.ok(unrest.stats().drawCalls <= 12 * 3)
  for (const group of scene.children.filter((g) => g.isGroup)) assert.ok(group.children.length <= 12)
  assert.equal(unrest.remove(b), true)
  assert.equal(unrest.remove(b), false)
  assert.equal(zones.length, 2)
  assert.ok(obstacles.every((o) => o.zone !== b) && obstacles.length > 0)
  assert.equal(scene.children.filter((g) => g.isGroup).length, 2)
  unrest.clear()
  assert.equal(scene.children.length, 0)
  assert.equal(zones.length, 0)
  assert.equal(obstacles.length, 0)
  assert.equal(unrest.zones, zones)
  assert.equal(unrest.obstacles, obstacles)
  assert.equal(unrest.heat(0, 0), 0)
  unrest.spawn({ x: 0, z: 0, heading: 0, width: 8, seed: 1 })
  unrest.update(1 / 60, { cars: [{ x: 0, z: 3, vx: 0, vz: -8, r: 2.3 }], night: 1 })
  unrest.dispose()
  assert.equal(scene.children.length, 0)
  void a
  void c
})

test('placards only carry generic words', () => {
  const { unrest } = make()
  assert.deepEqual(unrest.words, ['SERVICES NOW', 'WATER', 'JOBS', 'ENOUGH', 'LIGHTS ON', 'FIX OUR ROADS'])
})

test('one zone costs well under a millisecond a frame with traffic passing', () => {
  const { unrest } = make()
  unrest.spawn({ x: 0, z: 0, heading: 0, width: 10, seed: 12 })
  const focus = new THREE.Vector3(0, 2, 40)
  const cars = Array.from({ length: 8 }, (_, i) => ({ x: (i % 2 ? 2 : -2), z: 60 + i * 9, vx: 0, vz: -9, r: 2.3 }))
  const frame = () => {
    for (const car of cars) {
      car.z += car.vz / 60
      if (car.z < -60) car.z += 130
    }
    unrest.update(1 / 60, { cars, night: 1, focus })
  }
  for (let i = 0; i < 300; i++) frame()
  const start = performance.now()
  for (let i = 0; i < 2000; i++) frame()
  const each = (performance.now() - start) / 2000
  console.log('unrest update with 8 cars in the zone: ' + each.toFixed(3) + ' ms per frame')
  assert.ok(each < 1)
})

// Drives one striking car straight through a zone along the road and returns what it hit.
function drive(unrest, id, speed, dt = 1 / 60) {
  const zone = unrest.zones.find((z) => z.id === id)
  const fx = Math.sin(zone.heading),
    fz = -Math.cos(zone.heading)
  // Along the pavement on one side, where the crowd is thickest: 6 m off the centre line.
  const side = { x: Math.cos(zone.heading) * 6, z: Math.sin(zone.heading) * 6 }
  const car = { x: zone.x + side.x - fx * 60, z: zone.z + side.z - fz * 60, vx: fx * speed, vz: fz * speed, r: 1.6, strikes: true }
  const seen = []
  for (let t = 0; t < 120 / speed; t += dt) {
    car.x += car.vx * dt
    car.z += car.vz * dt
    unrest.update(dt, { cars: [car] })
    seen.push(...unrest.hits.splice(0))
  }
  return { car, seen }
}

test('a car driven into the crowd knocks people down; hit hard they stay down, hit softly they get up', () => {
  const { unrest } = make()
  const id = unrest.spawn({ x: 0, z: 0, heading: 0.4, width: 8, seed: 11 })
  const { seen } = drive(unrest, id, 16)
  const knocked = seen.filter((h) => h.kind === 'hit')
  assert.ok(knocked.length >= 2, 'knocked ' + knocked.length)
  for (const h of knocked) {
    assert.equal(h.by, 0)
    assert.ok(h.stays && h.speed > 15)
  }
  // Every one of them lands and lies still, a body length or more from where they were hit.
  for (let i = 0; i < 60 * 4; i++) {
    unrest.update(1 / 60, { cars: [] })
    seen.push(...unrest.hits.splice(0))
  }
  const rests = seen.filter((h) => h.kind === 'rest')
  assert.deepEqual(rests.map((h) => h.figure).sort(), knocked.map((h) => h.figure).sort())
  for (const r of rests) {
    const h = knocked.find((k) => k.figure === r.figure)
    assert.ok(Math.hypot(r.x - h.x, r.z - h.z) > 2, 'thrown ' + Math.hypot(r.x - h.x, r.z - h.z).toFixed(2))
  }
  // Nobody hit that hard gets up, while the rest of the crowd walks home.
  for (let i = 0; i < 60 * 30; i++) unrest.update(1 / 60, { cars: [] })
  const people = unrest.figures(id)
  for (const h of knocked) assert.ok(people[h.figure].down)
  assert.equal(people.filter((p) => p.down).length, knocked.length)

  // Slower, they are knocked over and are back on their feet and home within half a minute.
  const second = make().unrest
  const id2 = second.spawn({ x: 0, z: 0, heading: 0.4, width: 8, seed: 11 })
  const soft = drive(second, id2, 6).seen.filter((h) => h.kind === 'hit')
  assert.ok(soft.length >= 1, 'knocked at 6 m/s: ' + soft.length)
  assert.ok(soft.every((h) => !h.stays))
  for (let i = 0; i < 60 * 30; i++) second.update(1 / 60, { cars: [] })
  for (const p of second.figures(id2)) {
    assert.ok(!p.down)
    assert.ok(Math.hypot(p.x - p.homeX, p.z - p.homeZ) < 0.05)
  }
})

test('a striking car at walking pace only nudges people aside, and a car rolling over a body is felt', () => {
  const { unrest } = make()
  const id = unrest.spawn({ x: 0, z: 0, heading: 0.4, width: 8, seed: 11 })
  const slow = drive(unrest, id, 2.5).seen
  assert.equal(slow.filter((h) => h.kind === 'hit').length, 0)
  // Knock one down, then come back over them.
  const zone = unrest.zones[0]
  const fx = Math.sin(zone.heading), fz = -Math.cos(zone.heading)
  const { seen } = drive(unrest, id, 14)
  const rest = seen.filter((h) => h.kind === 'rest')
  for (let i = 0; i < 60 * 4; i++) {
    unrest.update(1 / 60, { cars: [] })
    rest.push(...unrest.hits.splice(0).filter((h) => h.kind === 'rest'))
  }
  assert.ok(rest.length >= 1)
  const body = rest[0]
  const car = { x: body.x - fx * 20, z: body.z - fz * 20, vx: fx * 8, vz: fz * 8, r: 1.6, strikes: true }
  const over = []
  for (let t = 0; t < 5; t += 1 / 60) {
    car.x += car.vx / 60
    car.z += car.vz / 60
    unrest.update(1 / 60, { cars: [car] })
    over.push(...unrest.hits.splice(0).filter((h) => h.kind === 'over' && h.figure === body.figure))
  }
  assert.equal(over.length, 1)
  assert.ok(seen.length >= 1)
})
