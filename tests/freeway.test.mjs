// Open-world freeway races (public/freeway.js): the race line and the rival drivers on it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { plan, join, at, locate, limit, lanes, Racer, LATERAL, BRAKE } from '../public/freeway.js'
import { City, makeCar, drive, street } from '../public/roam.js'
import { rivals } from '../public/rivals.js'
import { spec } from '../public/model.js'
import { manifest, tile } from './tiles.mjs'
import { projection } from '../public/geo.js'

const { hypot, sqrt, PI, cos, sin, abs, max } = Math

// North 200 m, then a quarter circle of radius 50 m to the east, then east 200 m.
function bend() {
  const p = [0, 0, 0, -200]
  for (let a = 0; a <= 90; a += 3) p.push(50 - 50 * cos((a * PI) / 180), -200 - 50 * sin((a * PI) / 180))
  p.push(250, -250)
  return p
}

test('a point placed on the race line is found again at the same distance and offset', () => {
  const line = join([{ points: bend() }])
  assert.ok(abs(line.len - (200 + (PI / 2) * 50 + 200)) < 1, `length ${line.len}`)
  for (const s of [10, 150, 230, 300, 400]) for (const off of [-5, 0, 3.5]) {
    const p = at(line, s, off), q = locate(line, p.x, p.z, s)
    assert.ok(abs(q.s - s) < 0.6 && abs(q.off - off) < 0.2, `s ${s} off ${off}: found ${q.s.toFixed(2)} ${q.off.toFixed(2)}`)
  }
  // Right of a northbound line is east.
  assert.ok(at(line, 50, 4).x > 3.9)
  // Legs that share their end points join without a repeated point.
  const two = join([{ points: [0, 0, 0, -100] }, { points: [0, -100, 0, -300] }])
  assert.equal(two.x.length, 3)
})

test('racers plan for the bend ahead: the speed limit is the bend’s, less the braking room', () => {
  const line = join([{ points: bend() }])
  const inBend = limit(line, 270)
  assert.ok(abs(inBend - sqrt(LATERAL * 50)) < 2.5, `in the bend ${inBend.toFixed(1)} m/s`)
  const before = limit(line, 100)
  assert.ok(before > inBend + 10 && before <= sqrt(LATERAL * 50 + 2 * BRAKE * 120) + 2, `100 m before ${before.toFixed(1)}`)
  assert.ok(limit(line, 0) > limit(line, 100), 'further back allows more')
  assert.ok(limit(line, 270, 0.6) < inBend, 'a wet road allows less')
  assert.deepEqual(lanes({ width: 14, lanes: 4 }), [-5.25, -1.75, 1.75, 5.25])
  assert.deepEqual(lanes({ width: 8, lanes: 2 }, false), [-2])
})

// The Western Bypass race from n1.json, routed on the real map as world.js routes it, driven by
// one rival with the player's handling model from start to finish.
test('a rival drives a whole N1 race on the real map, on the road and inside par', async () => {
  const n1 = JSON.parse(readFileSync(new URL('../public/map/n1.json', import.meta.url)))
  const route = n1.routes.find((r) => r.id === 'western-bypass')
  const proj = projection(manifest.projection)
  const gates = route.gates.map(([lat, lon], i) => ['Gate ' + i, ...proj.world(lat, lon)])
  const legs = await plan(gates, async (x, y) => tile(x, y))
  assert.ok(legs, 'the race could not be routed')
  assert.equal(legs.length, gates.length - 1)
  const line = join(legs)
  assert.ok(abs(line.len - route.metres) < route.metres * 0.08, `line ${line.len.toFixed(0)} m against ${route.metres} m`)
  // The city around the line, for the handling model's ground and kerbs.
  const city = new City()
  city.scenery = false
  const TILE = 500, seen = new Set()
  for (let s = 0; s <= line.len; s += 200) {
    const p = at(line, s), tx = Math.floor(p.x / TILE), ty = Math.floor(-p.z / TILE)
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const k = tx + dx + '_' + (ty + dy)
      if (seen.has(k)) continue
      seen.add(k)
      const t = tile(tx + dx, ty + dy)
      if (t) city.add(tx + dx, ty + dy, t)
    }
  }
  const [rival] = rivals(1, 7, { level: 0.6 })
  // As world.js sets a rival up: the calmer street spec the player's car also has in free roam.
  const tune = street(spec(rival.build))
  const start = at(line, 10)
  const r = new Racer(rival, line, 10, 0, tune, { pace: 0.9 })
  r.car = makeCar(start.x, start.z, start.h)
  const env = { grip: 1, dt: 1 / 120 }
  let worst = 0, off = 0, steps = 0, top = 0
  while (r.s < line.len - 5 && steps < 120 * 900) {
    r.steer(env.dt, env.grip, [], lanes(city.nearestRoad(r.car.x, r.car.z, 20)?.e))
    drive(r.car, r.input, tune, env, city)
    steps++
    top = max(top, r.car.speed)
    worst = max(worst, abs(r.off) > 12 ? abs(r.off) : 0)
    if (steps % 60 === 0 && city.offRoad(r.car.x, r.car.z) > 0) off++
  }
  const time = steps / 120
  if (process.env.SHOW) console.log(`western bypass: ${time.toFixed(1)} s, par ${route.par} s, top ${(top * 3.6).toFixed(0)} km/h, own top ${(tune.top * 3.6).toFixed(0)} km/h, off-road checks ${off}`)
  assert.ok(r.s >= line.len - 5, `stopped at ${r.s.toFixed(0)} of ${line.len.toFixed(0)} m after ${time.toFixed(0)} s`)
  assert.ok(time < route.par, `took ${time.toFixed(0)} s, par ${route.par} s`)
  assert.ok(time > line.len / (tune.top * 0.9) - 1, 'not faster than its own top speed allows')
  assert.equal(worst, 0, 'never more than 12 m from the line')
  assert.ok(off <= 2, `off the road in ${off} of ${Math.round(time)} checks`)
})

test('a rival out of sight glides along the line and slows for bends', () => {
  const line = join([{ points: bend() }])
  const r = new Racer({}, line, 0, 0, { top: 60, acc: 20 })
  let slowest = Infinity
  for (let i = 0; i < 120 * 40 && r.s < line.len; i++) {
    r.glide(1 / 120)
    if (r.s > 230 && r.s < 300) slowest = Math.min(slowest, r.v)
  }
  assert.ok(r.s >= line.len, 'reached the end')
  assert.ok(slowest < sqrt(LATERAL * 50) + 1.5, `through the bend at ${slowest.toFixed(1)} m/s`)
})

test('a rival changes lanes round a slow car and follows when every lane is taken', () => {
  const pts = [0, 0, 0, -2000]
  const line = join([{ points: pts }])
  const r = new Racer({}, line, 0, -1.75, { top: 40, acc: 20 })
  r.car = makeCar(-1.75, 0, 0)
  r.car.speed = 30; r.car.vx = 0; r.car.vz = -30
  const centres = [-1.75, 1.75]
  r.steer(1 / 120, 1, [{ x: -1.75, z: -60, v: 15 }], centres)
  assert.equal(r.aim, 1.75, 'moves out to pass')
  r.think = 0
  r.steer(1 / 120, 1, [{ x: -1.75, z: -40, v: 15 }, { x: 1.75, z: -35, v: 15 }], centres)
  assert.ok(r.input.brake > 0 || r.input.gas === 0, 'boxed in: lifts or brakes')
})

// Every race in n1.json and n14.json lays out on the real map through all its gates, as long as
// tools/n1_research.py measured it on OpenStreetMap.
test('every N1 and N14 race lays out through all its gates at its published length', async () => {
  const proj = projection(manifest.projection)
  let count = 0
  for (const file of ['n1.json', 'n14.json']) {
    const data = JSON.parse(readFileSync(new URL('../public/map/' + file, import.meta.url)))
    for (const route of data.routes) {
      const gates = route.gates.map(([lat, lon], i) => ['Gate ' + i, ...proj.world(lat, lon)])
      const why = [], legs = await plan(gates, async (x, y) => tile(x, y), { why })
      assert.ok(legs, `${route.id}: ${why.join('; ')}`)
      assert.equal(legs.length, gates.length - 1, `${route.id}: a gate was left out`)
      const len = join(legs).len
      assert.ok(abs(len - route.metres) < route.metres * 0.01, `${route.id}: ${len.toFixed(0)} m against ${route.metres} m`)
      count++
    }
  }
  assert.ok(count >= 8, `${count} races`)
})
