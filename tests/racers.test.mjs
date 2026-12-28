// Rivals who drive like people: they pass, wait, boost, shut the door, err under pressure (public/freeway.js Racer,
// public/racefield.js, public/racewrecks.js, the habits and parts of public/rivals.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { join, at, straight, raceLanes, lanes, Racer, GUARD, MEET } from '../public/freeway.js'
import { createRacefield, lineUp, FLOW } from '../public/racefield.js'
import { createRaceWrecks, MISTAKES } from '../public/racewrecks.js'
import { rivals, habits, words, colourOf, GRADES, CREWS } from '../public/rivals.js'
import { City, makeCar, drive, street } from '../public/roam.js'
import { signal, untilGreen } from '../public/signals.js'
import { spec, stock, parts } from '../public/model.js'
import { lay, race, seeded } from './race-drive.mjs'

const { abs, min, max, sin, cos, hypot } = Math
const STEP = 1 / 120
const north = (metres) => join([{ points: [0, 0, 0, -metres] }])
const tune = street(spec({ ...stock, vehicle: 2, tyres: 1 }))

// A racer on an empty road with others that hold their speed: [{ s, off, v, back }], back for one that comes the
// other way. each(r, t, others) after every step; returns what went on.
function run(line, r, others, seconds, { ways = null, each = null } = {}) {
  const p = at(line, r.s, r.off), city = new City(), env = { grip: 1, corner: 1, assist: 1, dt: STEP }
  r.car ??= Object.assign(makeCar(p.x, p.z, p.h), { vx: sin(p.h) * r.v, vz: -cos(p.h) * r.v, speed: r.v })
  const seen = { hits: 0, wrong: 0, least: 1, lit: 0 }
  const list = () => others.map((o) => { const q = at(line, o.s, o.off); return { x: q.x, z: q.z, v: o.v, h: o.back ? q.h + Math.PI : q.h, player: o.player } })
  for (let t = 0; t < seconds; t += STEP) {
    for (const o of others) o.s += (o.back ? -1 : 1) * o.v * STEP
    r.steer(STEP, 1, list, ways)
    drive(r.car, r.input, r.tune, env, city)
    if (others.some((o) => abs(o.s - r.s) < 4.4 && abs(o.off - r.off) < 1.75)) seen.hits++
    if (r.off > 0) seen.wrong++
    seen.least = min(seen.least, r.car.tank)
    if (r.input.boost) seen.lit++
    each?.(r, t, others)
  }
  return seen
}
const town = { width: 8, lanes: 2, kind: 4, flags: 0 }

test('the lanes of a street: its own side, and with nerve the other one', () => {
  assert.deepEqual([...raceLanes({ width: 8, lanes: 2 }, false)], [-2])
  const both = raceLanes({ width: 14, lanes: 4 }, false, { oncoming: true })
  assert.deepEqual([...both], [-5.25, -1.75, 1.75, 5.25])
  assert.equal(both.own, 2)
  const one = raceLanes({ width: 14, lanes: 4 }, true, { oncoming: true })
  assert.equal(one.own, 4)
  assert.equal(raceLanes({ width: 5, lanes: 2 }, false, { oncoming: true }).length, 1, 'no room for two')
  const e = { width: 8, lanes: 2 }
  assert.equal(raceLanes(e, false), raceLanes(e, false), 'made once for a road')
  assert.deepEqual(lanes({ width: 8, lanes: 2 }, false), [-2])
})

test('a slow car on a two-way street is passed when nothing comes, and followed when something does', () => {
  const line = north(4000), ways = raceLanes(town, false, { oncoming: true })
  const start = () => Object.assign(new Racer({}, line, 0, -2, tune, { nerve: 0.9, random: seeded(3) }), { v: 25 })
  let r = start()
  const free = run(line, r, [{ s: 60, off: -2, v: 12 }], 16, { ways })
  assert.ok(free.wrong > 60, 'it goes out into the other lane')
  assert.ok(r.s > 60 + 12 * 16 + 20, 'and by')
  assert.equal(free.hits, 0)
  assert.ok(abs(r.off + 2) < 0.6, 'and back to its own side')
  // A steady stream the other way: the gaps are two seconds, not the four it wants.
  r = start()
  const stream = [{ s: 60, off: -2, v: 12 }, ...Array.from({ length: 40 }, (_, i) => ({ s: 90 + i * 60, off: 2, v: 15, back: true }))]
  const held = run(line, r, stream, 16, { ways })
  assert.equal(held.wrong, 0, 'it stays in its lane')
  assert.equal(held.hits, 0)
  assert.ok(r.s < 60 + 12 * 16 - 4 && r.s > 12 * 16, 'behind the slow one')
  // Without the nerve it waits, whatever the road is like.
  r = Object.assign(new Racer({}, line, 0, -2, tune, { nerve: 0.2 }), { v: 25 })
  assert.equal(run(line, r, [{ s: 60, off: -2, v: 12 }], 12, { ways }).wrong, 0)
})

test('one that is out when a car appears gets back in time', () => {
  const line = north(4000), ways = raceLanes(town, false, { oncoming: true })
  let hits = 0
  for (let k = 0; k < 12; k++) {
    const r = Object.assign(new Racer({}, line, 0, -2, tune, { nerve: 1, random: seeded(k) }), { v: 24 })
    hits += run(line, r, [{ s: 40, off: -2, v: 12 }, { s: 190 + k * 22, off: 2, v: 17, back: true }], 12, { ways }).hits
  }
  assert.equal(hits, 0)
})

test('the boost burns on straights only, from more than a third of a tank, and as often as it dares', () => {
  const line = north(6000)
  const go = (boost, s = 1) => { const r = Object.assign(new Racer({}, line, 0, 0, tune, { boost, random: seeded(s) }), { v: 30 }); return [run(line, r, [], 12), r] }
  const [bold, r] = go(1)
  assert.ok(bold.lit > 200, 'lit on an open road')
  assert.ok(bold.least >= 0 && bold.least < 0.2, 'burnt down, never below nothing: ' + bold.least)
  assert.ok(r.s > go(0)[1].s + 15, 'and it is worth something: ' + (r.s - go(0)[1].s).toFixed(0) + ' m')
  assert.equal(go(0)[0].lit, 0, 'a beginner never lights it')
  // Half of the straights at a half: one draw for each straight.
  let lit = 0
  for (let k = 0; k < 40; k++) if (go(0.5, k)[0].lit) lit++
  assert.ok(lit > 10 && lit < 30, lit + ' of 40')
  // A bend within 180 m that it could not take 15 % faster: no boost.
  const p = [0, 0, 0, -150]
  for (let a = 0; a <= 90; a += 6) p.push(25 - 25 * cos((a * Math.PI) / 180), -150 - 25 * sin((a * Math.PI) / 180))
  const bent = join([{ points: p.concat([400, -175]) }])
  assert.equal(straight(bent, 0, 30), false)
  assert.equal(straight(line, 0, 60), true)
  const b = Object.assign(new Racer({}, bent, 0, 0, tune, { boost: 1 }), { v: 30 })
  assert.equal(run(bent, b, [], 2).lit, 0)
})

test('told to go no faster it does not, keeps the bottle shut, and goes on when it may', () => {
  const line = north(6000), r = Object.assign(new Racer({}, line, 0, 0, tune, { pace: 1, boost: 1 }), { v: 15 })
  r.cap = 15
  let top = 0
  const held = run(line, r, [], 20, { each: (q) => { top = max(top, q.car.speed) } })
  assert.ok(top < 17.5 && r.car.speed > 12, 'about 15 m/s: ' + top.toFixed(1))
  assert.equal(held.lit, 0)
  r.cap = 0
  run(line, r, [], 8)
  assert.ok(r.car.speed < 1, 'at a stand: ' + r.car.speed.toFixed(2))
  r.cap = Infinity
  assert.ok(run(line, r, [], 12).lit > 0 && r.car.speed > 30)
})

test('out of sight the boost burns by the same rule, and the traffic nobody sees slows it', () => {
  const line = north(6000), go = (more, flow = 1) => { const r = new Racer({}, line, 0, 0, tune, more); r.flow = flow; let least = 1; for (let i = 0; i < 120 * 40; i++) { r.glide(STEP); least = min(least, r.tank) } return [r.s, least] }
  const [plain] = go({}), [fast, least] = go({ boost: 1, random: seeded(1) }), [slow] = go({}, 0.7)
  assert.ok(fast > plain + 60 && least >= 0 && least < 0.4)
  assert.ok(slow < plain * 0.85 && slow > plain * 0.65, (slow / plain).toFixed(2))
})

test('the door is shut on the player at most once in two and a half seconds, and never under braking', () => {
  const line = north(6000), ways = [-3.6, 0, 3.6]
  const shut = (block, him, seconds = 12) => {
    const r = Object.assign(new Racer({}, line, 40, 0, tune, { block, random: seeded(2) }), { v: 30 }), times = []
    let was = 0
    run(line, r, [him], seconds, { ways, each: (q, t, [o]) => { if ((q.doors ?? 0) > was) { was = q.doors; times.push(t) } o.off = q.off + (Math.floor(t) % 2 ? 1.9 : -1.9); o.s = q.s - 14; o.v = q.v } })
    return times
  }
  const times = shut(1, { s: 26, off: 1.9, v: 30, player: true })
  assert.ok(times.length >= 2, 'it blocks: ' + times.length)
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= GUARD - 0.01, 'moves ' + (times[i] - times[i - 1]).toFixed(2) + ' s apart')
  assert.equal(shut(1, { s: 26, off: 1.9, v: 30 }).length, 0, 'only on the player')
  assert.equal(shut(0, { s: 26, off: 1.9, v: 30, player: true }).length, 0, 'and only if it is that kind')
  // Under braking it holds its lane.
  const p = [0, 0, 0, -300]
  for (let a = 0; a <= 90; a += 6) p.push(20 - 20 * cos((a * Math.PI) / 180), -300 - 20 * sin((a * Math.PI) / 180))
  const bent = join([{ points: p.concat([400, -320]) }]), r = Object.assign(new Racer({}, bent, 200, 0, tune, { block: 1 }), { v: 50 })
  run(bent, r, [{ s: 186, off: 1.9, v: 50, player: true }], 1, { ways })
  assert.equal(r.doors ?? 0, 0)
})

test('somebody in the mirrors makes a driver err, and one who has nerves the more', () => {
  const line = north(2000), base = () => ({ rival: { name: 'T' }, tune, pace: 0.9, want: () => tune.top * 0.9, input: { gas: 1, brake: 0, dir: 0, hand: false }, car: { x: 0, z: 0, h: 0, vx: 0, vz: -30, speed: 30, damage: 0 }, v: 30, s: 100, line })
  const count = (more) => {
    let n = 0
    for (let k = 0; k < 60; k++) {
      const w = createRaceWrecks({ level: 0.5, random: seeded(k + 1), rate: 20 }), r = Object.assign(base(), more)
      for (let i = 0; i < 600; i++) { w.tick(1 / 60); w.steer(r, 1 / 60, 1) }
      n += w.news.length
    }
    return n
  }
  const calm = count({}), short = count({ pressed: 2 }), long = count({ pressed: 4 }), nerves = count({ pressed: 4, nerves: 3 })
  assert.ok(abs(short / calm - 1) < 0.15, 'not before three seconds')
  assert.ok(long / calm > 1.4 && long / calm < 2.1, 'then ' + (long / calm).toFixed(2) + ' times, wanted about ' + MISTAKES.pressed)
  assert.ok(nerves > long * 1.15)
  assert.ok(count({ skill: 1 }) < calm * 0.6, 'a better driver than the race errs less')
})

test('a wreck stops and stays stopped: the brake pedal would back it down the road', () => {
  const line = north(500), w = createRaceWrecks({ random: () => 0.99 }), city = new City()
  const r = new Racer({ name: 'T' }, line, 0, 0, tune)
  r.car = Object.assign(makeCar(0, 0, 0), { vz: -30, speed: 30, damage: 1 })
  w.tick(0.1)
  assert.equal(w.frame(r), true)
  let back = 0
  for (let t = 0; t < 20; t += STEP) {
    w.steer(r, STEP, 1)
    drive(r.car, r.input, tune, { grip: 1, assist: 1, dt: STEP }, city)
    back = max(back, r.car.vz)
  }
  assert.ok(back < 0.3 && r.car.speed < 0.3, 'rolled back at ' + back.toFixed(1))
})

test('who put it out: the traffic it met by itself is nobody’s, shoved into the traffic it is the shover’s', () => {
  const out = (story) => {
    const w = createRaceWrecks({}), r = { rival: { name: 'T' }, car: { damage: 0 }, s: 10 }
    for (const [dt, by] of story) { w.tick(dt); if (by) w.touched(r, by) }
    r.car.damage = 1
    w.frame(r)
    return w.news[0].by
  }
  assert.equal(out([[1, 'traffic']]), 'traffic')
  assert.equal(out([[1, 'player'], [1, 'traffic']]), 'player')
  assert.equal(out([[1, 'player'], [2.5, 'traffic']]), 'traffic')
  assert.equal(out([[1, 'player'], [5, null]]), 'self')
})

test('parts by what they are worth on the road, and habits by crew and skill', () => {
  assert.equal(GRADES.tyres.length, parts.tyres.length)
  assert.equal(GRADES.wing.length, parts.wing.length)
  for (const town of [true, false]) {
    const best = GRADES.engine[town ? 'town' : 'freeway'].at(-1)
    for (let seed = 1; seed <= 40; seed++) for (const r of rivals(5, seed, { level: 1, town })) {
      assert.notEqual(r.build.tyres, 2, 'nobody at the top slides')
      assert.equal(r.build.engine, best)
    }
  }
  const grade = (level) => { let n = 0; for (let seed = 1; seed <= 40; seed++) for (const r of rivals(5, seed, { level })) n += GRADES.tyres.indexOf(r.build.tyres) + GRADES.wing.indexOf(r.build.wing) + GRADES.engine.town.indexOf(r.build.engine); return n }
  assert.ok(grade(0) < grade(0.5) && grade(0.5) < grade(1))
  for (const c of CREWS) {
    const r = { name: 'T', crew: c.name }, low = habits(r, 0.15), mid = habits(r, 0.5), top = habits(r, 1)
    assert.equal(low.boost, 0, 'a beginner leaves the bottle alone')
    if (!c.ways.boost) assert.ok(abs(mid.boost - 0.5) < 0.01)
    assert.equal(top.boost, 1)
    assert.ok(low.nerve <= mid.nerve && mid.nerve <= top.nerve)
    assert.ok(words(r).length > 10 && /^#[0-9a-f]{6}$/.test(colourOf(r)))
  }
})

test('the grid: everybody in a place of their own, the better ones ahead, as hard as the race asks', () => {
  const line = north(3000), slots = [[40, -1.8], [40, 1.8], [29, -1.8], [29, 1.8]]
  const field = (level, more = {}) => lineUp(rivals(4, 5, { level }), { line, slots, town: true, level, tune: (b) => street(spec(b)), random: seeded(1), ...more })
  const easy = field(0.15), hard = field(1), legend = field(0.5, { tough: { pace: 0.07, corner: 0.08 } }), street5 = field(0.5, { tough: { pace: -0.06, corner: -0.08 } })
  assert.deepEqual(easy.map((r) => [r.s, r.off]), slots)
  const mean = (list, k) => list.reduce((a, r) => a + r[k], 0) / list.length
  assert.ok(mean(easy, 'pace') < mean(hard, 'pace') && mean(easy, 'corner') < mean(hard, 'corner'))
  assert.ok(mean(legend, 'pace') > mean(street5, 'pace') + 0.12 && mean(legend, 'corner') > mean(street5, 'corner') + 0.15)
  assert.ok(easy[0].skill > easy[3].skill)
  const own = lineUp([{ ...rivals(1, 1)[0], skill: 0.9, habits: { block: 1 } }], { line, slots, level: 0.1, tune: (b) => street(spec(b)) })[0]
  assert.ok(own.skill === 0.9 && own.block === 1, 'somebody known drives as they always do')
})

// The whole thing on the real map: one town course in the game's traffic.
test('a town race in the traffic: the field gets round, and leaves nothing behind', async () => {
  const c = await lay('jozi-gold')
  const said = new Set()
  let held = 0, stops = 0
  const r = race(c, { seed: 2, level: 0.5, player: 0.95, log(job, n, traffic) { if (n) said.add(n.type); if (!n && traffic) { stops = max(stops, traffic.stops.length); if (held < 3) held = [...c.city.nodes.values()].filter((q) => q.wave !== undefined).length } } })
  assert.ok(r.times.filter(Boolean).length + r.out === 3, 'everybody is home or out')
  assert.ok(r.times.filter(Boolean).length >= 2, 'finished: ' + r.times.map((t) => t?.toFixed(0)))
  for (const t of r.times) if (t) assert.ok(t > c.ideal * 0.8 && t < c.route.par * 1.7, 'in ' + t.toFixed(0) + ' s')
  assert.ok(said.has('home') && (said.has('passed') || said.has('lost')))
  assert.ok(held >= 3, 'the robots of the course are held for it')
  assert.ok([...c.city.nodes.values()].every((q) => q.wave === undefined), 'and let go')
  assert.ok(FLOW.town < FLOW.freeway)
})

test('a robot held for a race is green the way it goes and red across it', () => {
  const node = { key: 'x', x: 0, z: 0, signal: true, edges: [], wave: 0.3 }
  for (const t of [0, 5, 12, 17, 25, 31]) {
    assert.equal(signal(node, 0.3, t, 1), 'green')
    assert.equal(signal(node, 0.3 + Math.PI, t, 1), 'green')
    assert.equal(signal(node, 0.3 + Math.PI / 2, t, 1), 'red')
    assert.equal(signal(node, 0.3, t, 2), 'dark', 'no lookout lights a dead one')
  }
})

test('how long a robot stays red is known, unless it is out or somebody holds it', () => {
  const node = { key: 'x', x: 40, z: 7, signal: true, edges: [] }
  for (const h of [0, Math.PI / 2]) for (let t = 0; t < 64; t += 1.5) {
    const left = untilGreen(node, h, t, 1)
    if (signal(node, h, t, 1) === 'green') assert.equal(left, 0)
    else {
      assert.ok(left > 0 && left <= 20)
      assert.notEqual(signal(node, h, t + left - 0.01, 1), 'green')
      assert.equal(signal(node, h, t + left + 0.01, 1), 'green')
    }
    assert.equal(untilGreen(node, h, t, 2), null)
    assert.equal(untilGreen(node, h, t, 3), null)
    assert.equal(untilGreen({ ...node, wave: h }, h, t, 1), null)
  }
})
