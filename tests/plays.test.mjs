// The plays of the KSS (public/plays.js) with real cars on a long straight road: who can start them, how long the warning is,
// what a driver who does nothing gets, and that each way out works.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { City, Pursuit, makeCar, drive, street, rng } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { createPlays, PLAYS, WARN, RADIO, NET, OUT, REST } from '../public/plays.js'

const { sin, cos, hypot, min, max, PI } = Math
const DT = 1 / 120, MID = -100
let road = null
const long = () => {
  if (road) return road
  road = new City()
  road.scenery = false
  for (let x = 0; x < 20; x++) road.add(x, 0, { n: ['Long Street'], r: [[3, 0, 0, 140, 4, 0, 60, [0, 1000, 5000, 1000]]], b: [] })
  return road
}
const s = street(spec({ ...stock, vehicle: 2, engine: 2, tyres: 2, armour: 1 }))
// Keeps to z at speed v. The heading is east: PI / 2, and right of him is south, +z.
const keep = (car, z, v) => {
  const want = PI / 2 + max(-0.5, min(0.5, (z - car.z) * 0.06)), err = Math.atan2(sin(want - car.h), cos(want - car.h))
  return { gas: car.speed < v ? 1 : 0, brake: car.speed > v + 2 ? 0.8 : 0, dir: max(-1, min(1, err * 3)) }
}
// One play from a rolling start. steer(car, play, chase) drives; units: [kind, metres ahead, metres to the right].
function run(id, { units, stars = PLAYS[id].stars, steer = (car) => keep(car, MID, 24), seed = 3, speed = 24, night = 1, limit = 45, setup } = {}) {
  const city = long(), chase = new Pursuit(city, seed), car = makeCar(900, MID, PI / 2), env = { grip: 1, dt: DT, corner: 1 }
  Object.assign(car, { vx: speed, vz: 0, speed })
  chase.plays = createPlays({ random: rng(seed) })
  chase.night = night
  chase.next = () => null
  chase.firm = () => null
  chase.heat = stars
  const vary = rng(seed * 31) // no two starts alike
  for (const [kind, ahead, right] of units) {
    const c = makeCar(900 + ahead * (0.9 + 0.3 * vary()), MID + right * (0.8 + 0.4 * vary()), PI / 2)
    Object.assign(c, { vx: speed, vz: 0, speed })
    chase.units.push({ car: c, vehicle: 6, role: kind === 'kestrel' ? 1 : kind === 'patrol' ? 0 : 2, kind, path: null, think: 0, input: { gas: 0, brake: 0, dir: 0 }, stuck: 0, flank: true, side: right > 0 ? 1 : -1 })
  }
  setup?.(chase, car)
  chase.plays.call(id)
  const seen = [], out = { news: seen, chase, car }
  let warned = null
  for (let t = 0; t < limit; t += DT) {
    chase.heat = max(chase.heat, stars); chase.meter = 0; chase.blockIn = chase.stingIn = 99
    drive(car, steer(car, chase.plays.now, chase, t), s, env, city)
    chase.update(DT, car, s, env)
    for (const n of chase.plays.news.splice(0)) {
      seen.push(n.type)
      if (n.type === 'warn') { warned = t; assert.equal(n.id, id) }
      if (['beaten', 'landed', 'off'].includes(n.type)) return Object.assign(out, { end: n.type, took: t - warned, t })
    }
  }
  return Object.assign(out, { end: 'never', took: Infinity })
}
const three = [['patrol', -14, 2], ['kestrel', -20, -3], ['patrol', -32, 0]]
const pair = [['tactical', -90, 1], ['patrol', -80, -2], ['patrol', -30, 0]]

test('each play needs its stars and its cars, and a chase for one is refused below them', () => {
  const forces = { box: three, pit: [['kestrel', -20, 3]], rolling: pair, funnel: three, ram: [['rhino', -120, 0], ['patrol', -30, 0]] }
  for (const id in forces) {
    assert.ok(run(id, { units: forces[id], limit: 4 }).news.includes('warn'), id)
    if (id !== 'box') assert.deepEqual(run(id, { units: forces[id], stars: PLAYS[id].stars - 1, limit: 4 }).news, [], id + ' with a star too few')
    assert.deepEqual(run(id, { units: [['patrol', -30, 0]], limit: 4 }).news, [], id + ' with one car')
  }
  assert.deepEqual(run('net', { units: three, night: 0, limit: 4 }).news, [], 'no searchlight by day')
})

const ways = {
  box: [three, (car, p) => (p?.phase === 'on' && p.t > WARN + 1 && p.t < WARN + 4 ? { gas: 0, brake: car.speed > 9 ? 1 : 0, dir: 0 } : keep(car, MID, 24))],
  'box, by the open side': [three, (car, p) => keep(car, p?.phase === 'on' && p.t > WARN + 0.5 ? MID - p.side * 5.5 : MID, p?.phase === 'on' && p.t > WARN + 0.5 ? 40 : 24)],
  pit: [[['kestrel', -20, 3], ['patrol', -50, 0]], (car, p) => (p?.phase === 'on' && p.t > WARN - 0.3 ? { gas: 0, brake: 1, dir: 0 } : keep(car, MID, 24))],
  rolling: [pair, (car, p) => keep(car, p?.phase === 'on' && hypot(p.units[0].car.x - car.x, 0) < 90 ? MID + 5.8 : MID, 24)],
  funnel: [three, (car, p) => keep(car, p?.strip ? MID + (p.strip.z > MID ? -4.6 : 4.6) : MID, 24)],
  net: [three, (car, p, chase, t) => keep(car, MID, p?.phase === 'on' && p.t % 6 > 3 ? 3 : 34)],
  ram: [[['rhino', -120, 0], ['patrol', -40, 0]], (car, p) => (p?.lock ? { gas: 1, brake: 0, dir: car.z > MID - 2 && sin(car.h) > 0.9 ? -1 : car.z < MID - 3.5 ? 0.5 : 0 } : keep(car, MID, 24))],
}
for (const name in ways) test(name + ': said in time, over in time, and the way out works', () => {
  const [units, steer] = ways[name], id = name.split(',')[0]
  let beaten = 0, runs = 0
  for (let seed = 1; seed <= 6; seed++) {
    const r = run(id, { units, steer, seed })
    if (r.end === 'off') continue
    runs++
    assert.ok(r.news[0] === 'radio' && r.news[1] === 'warn', r.news.join())
    assert.ok(r.took >= 2.5, id + ' after ' + r.took)
    assert.ok(r.took <= WARN + PLAYS[id].time + 10, id + ' took ' + r.took)
    if (r.end === 'beaten') beaten++
    if (id === 'ram' && r.end === 'beaten') assert.ok(r.chase.units.some((u) => u.kind === 'rhino' && u.emp > OUT - 1), 'and it is out for a while')
  }
  assert.ok(runs >= 4, id + ' came off ' + runs + ' of 6 times')
  assert.ok(beaten >= runs * 0.6, id + ' beaten ' + beaten + ' of ' + runs)
})

test('one at a time, with a rest between, and none against story chases, hit squads and angry drivers', () => {
  const r = run('box', { units: three, steer: ways.box[1] })
  assert.equal(r.end, 'beaten')
  assert.equal(r.chase.plays.beaten, 1)
  assert.equal(r.chase.plays.now, null)
  assert.ok(r.chase.units.every((u) => !u.play && (u.brace ?? 1) === 1), 'and everybody drives for himself again')
  let t = 0, again = 0
  for (; t < REST[1] + 5 && !again; t += DT) {
    r.chase.heat = 3; r.chase.meter = 0; r.chase.blockIn = 99
    drive(r.car, keep(r.car, MID, 24), s, { grip: 1, dt: DT, corner: 1 }, long())
    r.chase.update(DT, r.car, s, { grip: 1, dt: DT })
    if (r.chase.plays.live) again = t
  }
  assert.ok(!again || again >= REST[0], 'again after ' + again)
  r.chase.clear()
  assert.equal(r.chase.plays.live, false)
  assert.equal(new Pursuit(long()).plays, null)
  assert.equal(new Pursuit(long(), 3, { civil: true }).plays, null)
  assert.equal(WARN + RADIO > 2.5 && WARN >= 2.5, true)
  assert.ok(NET.touch === 3 && OUT === 8)
})

test('who drives on as if nothing were happening is caught by most of them', () => {
  for (const id of Object.keys(PLAYS)) {
    let landed = 0
    for (let seed = 1; seed <= 6; seed++) if (run(id, { units: ways[id][0], seed }).end === 'landed') landed++
    assert.ok(landed >= 4, id + ' landed ' + landed + ' of 6')
  }
})
