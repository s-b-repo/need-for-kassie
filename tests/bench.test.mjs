// What a car does on the street, measured (public/bench.js), the character of every car and the tuning parts (model.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, indexOf, letterOf, letterFor, FROM } from '../public/bench.js'
import * as raceclass from '../public/raceclass.js'
import { factory, drivable, vehicles, spec, stock, parts, tuning, whole, valid, later, protection, driveOf } from '../public/model.js'
import { drive, makeCar, street } from '../public/handling.js'
import { CUPS } from '../public/cups.js'
import { rivals, stageAt } from '../public/rivals.js'
import { prices } from '../public/career.js'
const { abs, max, PI } = Math
const at = (name) => vehicles.findIndex((v) => v.name.startsWith(name)), car = (name, more = {}) => ({ ...factory[at(name)], ...more })

test('the class of every car as it leaves the factory', () => {
  const by = {}
  for (const i of drivable) (by[letterOf(factory[i])] ??= []).push(vehicles[i].name)
  assert.deepEqual(by, {
    D: ['Vaya 16', 'Bafana 1.6', 'Shisa Spinner'],
    C: ['Spaza GT', 'Kairo R7', 'Veld 4×4', 'Inyathi Armour', 'Kasi Box 325'],
    B: ['Kasi Turbo', 'Bhubesi SS', 'Inkosi Royale', 'Tlokwe Slam', 'Bergwind R'],
    A: ['Highveld RS', 'Phezulu TA', 'Indlovu V8'],
    S: ['Ingwe X1', 'Igoli Hyper'],
  })
  assert.deepEqual([0, FROM[1] - 1, FROM[1], FROM[4], 999].map(letterFor), ['D', 'D', 'C', 'S', 'S'])
  // One idea of class: the races and the cups read this very function.
  assert.equal(raceclass.indexOf, indexOf)
  // Money buys pace: the five dearest cars are quicker than the five cheapest, every one of them.
  const sold = drivable.filter((i) => prices[i] > 0).sort((a, b) => prices[a] - prices[b])
  assert.ok(Math.min(...sold.slice(-5).map((i) => indexOf(factory[i]))) > max(...sold.slice(0, 5).map((i) => indexOf(factory[i]))))
})

test('the free taxi and the Spaza GT are what they were', () => {
  const was = [[0, 222.4, 2.97, 10.7], [1, 229, 3.17, 10.84]]
  for (const [i, top, t100, t402] of was) {
    const m = measure(factory[i])
    assert.ok(abs(m.top - top) < 1 && abs(m.t100 - t100) < 0.03 && abs(m.t402 - t402) < 0.03, JSON.stringify(m))
    const s = spec(factory[i])
    for (const k of ['drive', 'couple', 'geared', 'turbo', 'brakes', 'bite', 'sure', 'frail']) assert.ok(!(k in s), k)
  }
})

test('the cups take every car they took before the cars had a character of their own', () => {
  const kasi = CUPS.find((c) => c.id === 'kasi'), masters = CUPS.find((c) => c.id === 'masters')
  for (const n of ['Vaya', 'Spaza', 'Kairo', 'Veld', 'Bafana', 'Bhubesi', 'Shisa', 'Inyathi', 'Kasi Box', 'Indlovu']) assert.ok(raceclass.enters(car(n), kasi), n)
  for (const n of ['Highveld', 'Kasi Turbo', 'Ingwe', 'Inkosi', 'Phezulu', 'Tlokwe', 'Igoli', 'Bergwind']) assert.ok(raceclass.enters(car(n), masters) && !raceclass.enters(car(n), kasi), n)
  assert.ok(!raceclass.enters(car('Bhubesi', { stage: 3 }), kasi), 'tuned beyond the factory it is too quick for the first cup')
})

test('no engine that costs money is slower at everything, on any car', () => {
  for (const i of drivable) {
    const [street0, torque, rev] = [0, 1, 2].map((engine) => measure({ ...factory[i], engine }))
    // Where the tyres of the car are the limit already, more pull needs better ones first, and the garage says so.
    const grippy = [0, 1].map((engine) => measure({ ...factory[i], engine, tyres: 1 }))
    assert.ok(torque.t402 < street0.t402 || (grippy[1].t402 < grippy[0].t402 && torque.t402 < street0.t402 + 0.06), vehicles[i].name + ' torque')
    assert.ok(rev.top > street0.top + 10, vehicles[i].name + ' high rev')
  }
})

test('which wheels pull can be told from the start line', () => {
  assert.equal(driveOf(at('Kasi Turbo')), 'Front-wheel drive')
  assert.equal(driveOf(at('Bhubesi')), 'Rear-wheel drive')
  assert.equal(driveOf(0), 'All-wheel drive')
  const s = street(spec(car('Kasi Turbo'))), time = (more) => { const c = makeCar(); let t = 0; while (c.speed < 100 / 3.6 && t < 20) { drive(c, { gas: 1 }, { ...s, ...more }, { dt: 1 / 120, grip: 1, assist: 1, corner: 1 }, null); t += 1 / 120 } return t }
  assert.ok(time({}) > time({ drive: 0.45, couple: 1 }) + 0.1, 'front wheels spin where four would not')
  assert.ok(abs(time({}) - time({ drive: 0, couple: 0.75 })) > 0.02)
})

test('tuning is a list of its own, and a build without it is the car as it came', () => {
  assert.deepEqual(tuning.filter((k) => later.includes(k) || protection.includes(k)), [])
  for (const k of tuning) assert.ok(parts[k].length >= 2 && stock[k] === 0, k)
  const old = { ...factory[2] }
  for (const k of tuning) delete old[k]
  assert.ok(valid(old))
  assert.deepEqual(spec(old), spec(factory[2]))
  assert.deepEqual(tuning.map((k) => whole(old)[k]), tuning.map(() => 0))
  assert.ok(!valid({ ...factory[2], stage: 4 }) && !valid({ ...factory[2], turbo: 1.5 }))
})

test('every stage beats the one below it, on every car', () => {
  for (const i of drivable) {
    const m = [0, 1, 2, 3].map((stage) => measure({ ...factory[i], stage }))
    for (let k = 1; k < 4; k++) {
      assert.ok(m[k].t402 < m[k - 1].t402 - 0.02 && m[k].top > m[k - 1].top + 4 && m[k].t100 < m[k - 1].t100 + 0.02, vehicles[i].name + ' stage ' + k)
      assert.ok(m[k].index > m[k - 1].index, vehicles[i].name)
    }
  }
})

test('the other parts do what they say, and take what they say', () => {
  for (const n of ['Vaya', 'Kairo', 'Kasi Turbo', 'Ingwe']) {
    const base = measure(car(n)), m = (more) => measure(car(n, more))
    assert.ok(m({ turbo: 2 }).t402 < m({ turbo: 1 }).t402 && m({ turbo: 1 }).t402 < base.t402, n + ' turbo')
    assert.ok(m({ gears: 1 }).t402 < base.t402 && m({ gears: 1 }).top < base.top - 10, n + ' short gears')
    assert.ok(m({ gears: 2 }).top > base.top + 10 && m({ gears: 2 }).t402 > base.t402, n + ' long gears')
    assert.ok(m({ brakes: 2 }).stop < m({ brakes: 1 }).stop - 1 && m({ brakes: 1 }).stop < base.stop - 1, n + ' brakes')
    assert.ok(m({ springs: 2 }).grip > base.grip + 0.02 && m({ springs: 2 }).stop < base.stop, n + ' hard springs')
    assert.ok(m({ weight: 1 }).t402 < base.t402, n + ' stripped')
    assert.ok(m({ diff: 2 }).exit > m({ diff: 1 }).exit + 1 && m({ diff: 1 }).exit > base.exit + 1, n + ' differential')
  }
  // Soft springs: what the verge costs is spared, and nothing changes on the tar.
  const s = street(spec(car('Vaya', { springs: 1 }))), rough = { offRoad: () => 1, inWater: () => false, down: { size: 0 }, surface: (x, z, y, out) => Object.assign(out, { y: 0, ground: 0, lift: 0, margin: 9, e: null, roof: false }), collide: () => 0 }
  const run = (q) => { const c = makeCar(); c.y = 0; for (let i = 0; i < 1200; i++) drive(c, { gas: 1 }, q, { dt: 1 / 120, grip: 1, assist: 1, corner: 1 }, rough); return c.speed }
  assert.ok(run(s) > run(street(spec(car('Vaya')))) * 1.1)
})

test('a turbo comes late and goes quickly', () => {
  const s = street(spec(car('Vaya', { turbo: 2 }))), c = makeCar(), env = { dt: 1 / 120, grip: 1, assist: 1, corner: 1 }
  for (let i = 0; i < 60; i++) drive(c, { gas: 1 }, s, env, null)
  assert.ok(c.spool > 0.2 && c.spool < 0.6, String(c.spool))
  for (let i = 0; i < 360; i++) drive(c, { gas: 1 }, s, env, null)
  assert.ok(c.spool > 0.95)
  for (let i = 0; i < 90; i++) drive(c, { gas: 0 }, s, env, null)
  assert.ok(c.spool < 0.15)
})

test('with everything on it every car still turns on the throttle', () => {
  const corner = (s, v0, k) => { const c = makeCar(); c.vz = -v0; c.speed = v0; for (let t = 0; t < 10 && abs(c.h) < PI / 2; t += 1 / 120) drive(c, { gas: 0, brake: 0, dir: 1, ...k }, s, { dt: 1 / 120, grip: 1, assist: 1 }, null); return max(abs(c.x), abs(c.z)) }
  for (const i of drivable)
    for (const more of [{ stage: 1 }, { stage: 2 }, { stage: 3 }, { stage: 3, turbo: 2 }, { stage: 3, turbo: 2, engine: 1, gears: 1, weight: 1, diff: 2 }]) {
      const s = street(spec({ ...factory[i], ...more }))
      for (const v of [12, 17, 25]) {
        const lift = corner(s, v, {})
        assert.ok(corner(s, v, { gas: 1 }) < lift * 2.5 && corner(s, v, { gas: 1, boost: true }) < lift * 3, vehicles[i].name + ' ' + JSON.stringify(more) + ' at ' + v)
      }
    }
})

test('the crews tune their cars too, the higher the street name the more', () => {
  assert.deepEqual([0, 0.5, 0.6, 0.8, 1].map(stageAt), [0, 0, 1, 2, 3])
  const mean = (level) => rivals(15, 4, { level }).reduce((n, r) => n + indexOf(r.build), 0) / 15
  assert.ok(mean(0.2) < mean(0.65) && mean(0.65) + 60 < mean(1))
  assert.ok(rivals(15, 4, { level: 0.3 }).every((r) => !r.build.stage) && rivals(15, 4, { level: 1 }).every((r) => r.build.stage === 3 && valid(r.build)))
})
