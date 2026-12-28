import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  stock,
  factory,
  vehicles,
  playable,
  drivable,
  car,
  step,
  tracks,
  valid,
  known,
  spec,
  bend,
  patrol,
  pursue,
  pacer,
} from '../public/model.js'
import { clock } from '../public/art.js'

test('all engines can pull away from either barrier', () => {
  for (let engine = 0; engine < 3; engine++)
    for (const x of [-7.4, 7.4]) {
      const c = car(x)
      for (let i = 0; i < 120; i++)
        step(c, tracks[0], { ...stock, engine }, { gas: true, dir: 0 }, 1 / 120)
      assert.ok(c.v > 5 && !c.hit)
    }
})
test('boost drains, recovers and braking slows the car', () => {
  const c = car()
  const run = (k) => {
    for (let i = 0; i < 120; i++) step(c, tracks[0], stock, { dir: 0, ...k }, 1 / 120)
  }
  run({ gas: true })
  run({ gas: true, boost: true })
  assert.ok(c.tank < 0.8 && c.v > 30)
  const v = c.v,
    q = c.tank
  run({ brake: true })
  assert.ok(c.tank > q && c.v < v)
})
test('tuning affects performance and invalid builds are refused', () => {
  assert.ok(valid(stock) && !valid({ ...stock, paint: -1 }))
  assert.ok(spec({ ...stock, engine: 1 }).acc > spec(stock).acc)
  assert.ok(spec({ ...stock, tyres: 1 }).grip > spec(stock).grip)
  assert.equal(clock(59.999), '01:00.00')
})
for (const t of tracks)
  test(t.name + ' rewards cornering and ends at the line', () => {
    const run = (steer) => {
      const c = car()
      while (!c.done && c.time < 120) {
        const direction = bend(t, c.z) * 0.85 - c.x * 0.6
        step(
          c,
          t,
          stock,
          { gas: true, dir: steer && Math.abs(direction) > 0.15 ? Math.sign(direction) : 0 },
          1 / 120,
        )
      }
      assert.ok(c.done && c.z === t.length)
      return c.time
    }
    assert.ok(run(true) < run(false))
  })

test('timed launch improves acceleration and a fast clean line restores boost', () => {
  const fast = car(),
    normal = car()
  fast.launch = true
  for (const c of [fast, normal])
    for (let i = 0; i < 120; i++) step(c, tracks[0], stock, { gas: true, dir: 0 }, 1 / 120)
  assert.ok(fast.v > normal.v)
  Object.assign(normal, { v: 48, z: 330, tank: 0.2 })
  step(normal, tracks[0], stock, { gas: true, dir: 0 }, 0.01)
  assert.ok(normal.line && normal.tank > 0.201)
})
test('vehicles differ in launch, steering and top speed', () => {
  const [taxi, hatch, coupe] = [0, 1, 2].map((vehicle) => spec({ ...stock, vehicle }))
  assert.ok(taxi.acc > hatch.acc && hatch.acc > coupe.acc)
  assert.ok(hatch.grip > taxi.grip && hatch.grip > coupe.grip)
  assert.ok(coupe.top > hatch.top && coupe.top > taxi.top)
})

test('eighteen cars are drivable (four of them won) and four KSS units are reserved for the game', () => {
  assert.equal(vehicles.length, 22)
  assert.equal(playable, 5)
  assert.deepEqual(drivable, [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21])
  assert.equal(factory.length, 22)
  factory.forEach((b, i) => {
    assert.equal(b.vehicle, i)
    assert.ok(known(b))
    assert.equal(valid(b), drivable.includes(i))
    assert.equal(/^KSS/.test(vehicles[i].name), !drivable.includes(i))
  })
  assert.equal(new Set(vehicles.map((v) => v.name)).size, 22)
  assert.ok(!known({ ...stock, vehicle: 22 }) && !known(null) && !valid({ ...stock, vehicle: 2.5 }) && !valid({ ...stock, vehicle: 6 }))
})
test('the bakkie out-launches the town cars and shrugs off barriers, the rally hatch is worth its price', () => {
  const s = factory.slice(0, playable).map((b) => spec({ ...stock, vehicle: b.vehicle }))
  const [taxi, hatch, coupe, bakkie, rally] = s
  assert.ok([taxi, hatch, coupe].every((x) => bakkie.acc > x.acc) && rally.acc > bakkie.acc)
  assert.ok(s.every((x) => bakkie.top <= x.top))
  assert.ok(s.every((x) => rally.grip >= x.grip) && rally.grip > hatch.grip)
  assert.ok(rally.top > coupe.top && coupe.top > hatch.top)
  const scrape = (vehicle) => {
    const c = car(7.3)
    c.v = 50
    for (let i = 0; i < 12; i++) step(c, tracks[0], { ...stock, vehicle }, { gas: false, dir: 1 }, 1 / 120)
    return c.v
  }
  assert.ok(scrape(3) > scrape(1))
})

// A driver who follows the road and steers around any unit in the way.
function heat(track, n, { vehicle = 0, stopAt = Infinity, dodge = true } = {}) {
  const t = tracks[track],
    b = factory[vehicle],
    c = car(-2.65),
    units = patrol(n, t)
  let bumps = 0
  while (!c.done && !c.busted && c.time < 240) {
    let want = bend(t, c.z) * 0.85 - c.x * 0.6
    if (dodge)
      for (const u of units) {
        const gap = u.z - c.z
        if (u.mode === 'block' && gap > 0 && gap < 60 && Math.abs(u.x - c.x) < 3.2)
          want = (c.x >= u.x ? 1 : -1) * (Math.abs(c.x) > 5 ? -1 : 1)
      }
    const stop = c.z >= stopAt
    step(c, t, b, { gas: !stop, brake: stop, dir: Math.abs(want) > 0.15 ? Math.sign(want) : 0 }, 1 / 120)
    pursue(units, c, t, b, 1 / 120)
    bumps += c.bump
  }
  return { c, units, bumps }
}
test('KSS units wait ahead, engage as the driver approaches and are the same every run', () => {
  const t = tracks[0]
  const units = patrol(5, t)
  assert.equal(units.length, 5)
  assert.deepEqual(patrol(5, t), units)
  assert.ok(units.every((u) => u.mode === 'wait' && u.v === 0 && u.z > 300 && u.z < t.length - 400))
  assert.ok(units.every((u) => u.vehicle >= playable && u.vehicle < vehicles.length))
  assert.ok(new Set(units.map((u) => u.vehicle)).size >= 4)
  assert.equal(patrol(0, t).length, 0)
  const c = car()
  pursue(units, c, t, stock, 1 / 120)
  assert.ok(units.every((u) => u.mode === 'wait') && !c.lit && !c.near && c.heat === 0)
  assert.deepEqual(heat(0, 5).c, heat(0, 5).c)
})
for (const [i, t] of tracks.entries())
  test(t.name + ' can be finished through a police heat without being pulled over', () => {
    for (const vehicle of [0, 2, 3]) {
      const free = heat(i, 0, { vehicle }).c
      const { c, units } = heat(i, 5, { vehicle })
      assert.ok(c.done && !c.busted && c.z === t.length)
      assert.ok(c.time >= free.time, 'units never speed a driver up')
      assert.ok(c.time < free.time + 15)
      assert.ok(units.every((u) => u.mode !== 'wait' && (u.mode === 'off' || u.z < c.z)), 'no unit is left ahead')
      assert.ok(units.some((u) => u.mode === 'off'), 'outrun units stand down')
    }
  })
test('running into a unit costs speed and stopping beside one ends in being pulled over', () => {
  const rammed = heat(0, 5, { dodge: false })
  assert.ok(rammed.bumps > 0 && rammed.c.done && !rammed.c.busted)
  assert.ok(rammed.c.time > heat(0, 0).c.time + 1)
  const { c, units } = heat(0, 5, { stopAt: 500 })
  assert.ok(c.busted && !c.done && c.heat === 1)
  assert.ok(c.time < 40 && c.z < 700)
  assert.ok(units.some((u) => u.mode === 'block' && Math.abs(u.z - c.z) < 28))
  // A driver who never meets a unit is never pulled over.
  const parked = car()
  const waiting = patrol(5, tracks[0])
  for (let i = 0; i < 1200; i++) pursue(waiting, parked, tracks[0], stock, 1 / 120)
  assert.ok(!parked.busted && parked.heat === 0)
})
test('the rival is slower at a lower pace and still finishes on the line', () => {
  const lap = (pace) => {
    const r = car()
    while (!r.done && r.time < 300) pacer(r, tracks[1], 1 / 120, pace)
    assert.equal(r.z, tracks[1].length)
    return r.time
  }
  assert.ok(lap(56) > lap(61))
  assert.ok(Math.abs(lap(61) - lap()) < 1e-9)
})
