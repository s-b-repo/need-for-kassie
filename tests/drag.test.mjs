// A quarter of a mile from robot to robot (public/drag.js): the start, the box, the slip, the people of the drag
// nights, when and where those are, the money and the save.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createRun, elapsed, createTree, meeting, nextMeeting, bracket, purse, motorOnly, mood, createDrags, cutAfter,
  STRIP, STRANGERS, SITES, MOTOR, LENGTH, FOUL, SHIFT, AMBER, ENTRY, PURSE, DRAG_KEY,
} from '../public/drag.js'
import { person, PEOPLE } from '../public/ladder.js'
import { cast } from '../public/saga.js'
import { City, street } from '../public/roam.js'
import { spec, stock, valid, drivable } from '../public/model.js'
import { bodies } from '../public/cars3d.js'
import { projection } from '../public/geo.js'
import { load, manifest } from './tiles.mjs'

const { abs, hypot, floor, atan2, sin, cos } = Math
const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
const slip = (car, more = {}) => { const b = { ...stock, ...car }; return elapsed({ tune: street(spec(b)), body: bodies[b.vehicle], ...more }) }
const line = (p, more = {}) => slip(p.car, { react: p.react, start: p.start, bottle: STRIP.indexOf(p) >= MOTOR, ...more })
// On the line for so long with the pedal so far down, then away: how the start came out.
function start(seconds, gas, { wet = 0, hand = true } = {}) {
  const run = createRun({ wet }), dt = 1 / 120
  for (let t = -seconds; t < 0; t += dt) run.step(dt, { green: t, s: 0, speed: 0, gas, hand })
  return run.step(dt, { green: 0.2, s: 0, speed: 0, gas: 1, hand: false })[0]
}

test('the start: too early is a foul, creeping is not', () => {
  const run = createRun(), dt = 1 / 120
  assert.deepEqual(run.step(dt, { green: -1, s: 0, speed: 0, gas: 1, hand: true }), [])
  assert.equal(run.cut, 1, 'on the handbrake it stands')
  assert.equal(run.step(dt, { green: -0.5, s: 0, speed: 0.1, gas: 1, hand: false })[0].type, 'away')
  assert.deepEqual(run.step(dt, { green: -0.4, s: FOUL * 0.9, speed: 1, gas: 1 }), [])
  assert.equal(run.step(dt, { green: -0.3, s: FOUL * 1.1, speed: 2, gas: 1 })[0].type, 'foul')
  assert.equal(run.state, 'over')
  assert.deepEqual(run.step(dt, { green: 1, s: 5, speed: 9, gas: 1 }), [])
  // Off a hair too soon, and the green comes just in time.
  const sharp = createRun()
  sharp.step(dt, { green: -0.05, s: 0, speed: 0, gas: 1, hand: false })
  assert.deepEqual(sharp.step(dt, { green: 0.01, s: 0.1, speed: 1, gas: 1 }), [])
  assert.equal(sharp.react, 0)
  // Nobody waits for ever.
  const asleep = createRun()
  assert.equal(asleep.step(dt, { green: 13, s: 0, speed: 0, gas: 0 })[0].type, 'late')
})

test('the revs: a window that holds, a bog under it, wheelspin over it, and smaller in the rain', () => {
  const [lo, hi] = createRun().window
  assert.ok(lo > 0.4 && hi < 0.9 && hi - lo > 0.1 && hi - lo < 0.25)
  const mid = ((lo + hi) / 2 - 0.12) / 0.88
  assert.equal(start(2, mid).start, 'perfect')
  assert.equal(start(2, 0.2).start, 'bog')
  assert.equal(start(2, 1).start, 'spin')
  assert.equal(start(2, 0, { hand: false }).start, 'bog', 'without revs it bogs')
  assert.ok(start(0.2, 1).start === 'bog' && start(2, mid).react === 0.2)
  const wet = createRun({ wet: 1 }).window
  assert.ok(wet[1] < hi && wet[1] - wet[0] < hi - lo)
  // With a key there is full gas or none: he taps it, and a tenth of a second is not too fine for that.
  const run = createRun(), dt = 1 / 120
  let inside = 0
  for (let t = 0, gas = 1; t < 4; t += dt) {
    gas = run.revs > (lo + hi) / 2 + 0.03 ? 0 : run.revs < (lo + hi) / 2 - 0.03 ? 1 : gas
    run.step(dt, { green: -5, s: 0, speed: 0, gas, hand: true })
    if (t > 1 && run.revs > lo && run.revs < hi) inside += dt
  }
  assert.ok(inside > 2.9, 'held in the green: ' + inside.toFixed(2))
  const clean = slip({}).time
  for (const s of ['bog', 'spin']) { const lost = slip({}, { start: s }).time - clean; assert.ok(lost > 0.15 && lost < 0.35, s + ' ' + lost.toFixed(2)) }
  assert.ok(cutAfter('bog', 0.1) > 0 && cutAfter('bog', 1) === 0 && cutAfter('perfect', 0) === 0)
})

test('changing up by hand: five good ones beat the automatic, early and late cost', () => {
  for (const vehicle of drivable) {
    const auto = slip({ vehicle }), hand = slip({ vehicle }, { box: 'perfect' }), early = slip({ vehicle }, { box: 'early' }), late = slip({ vehicle }, { box: 'late' })
    assert.deepEqual(auto.shifts, [])
    assert.deepEqual(hand.shifts, Array(5).fill('perfect'), 'vehicle ' + vehicle)
    const won = auto.time - hand.time
    assert.ok(won > 0.1 && won < 0.35, vehicle + ' wins ' + won.toFixed(2))
    assert.ok(early.time > auto.time + 0.1 && late.time > auto.time + 0.2, vehicle + ' ' + early.time.toFixed(2) + ' ' + late.time.toFixed(2))
  }
  const run = createRun()
  assert.equal(run.up(0.9, 1), null, 'not before he is away')
  run.step(1 / 120, { green: 0, s: 0, speed: 0, gas: 1 })
  assert.equal(run.box, undefined, 'an automatic until he takes over')
  assert.equal(run.up(0.93, 1), 'perfect')
  assert.equal(run.box, 2)
  run.step(1 / 120, { green: 0.1, s: 1, speed: 9, gas: 1, rpm: 0.6, gear: 2 })
  assert.equal(run.box, 0, 'then the gear is his to hold')
  assert.equal(run.up(SHIFT[0] - 0.01, 2), 'early')
  assert.equal(run.up(1, 6), null, 'there is no seventh')
  let news = []
  for (let t = 0; t < 0.7 && !news.length; t += 1 / 120) news = run.step(1 / 120, { green: 1 + t, s: 9, speed: 20, gas: 1, rpm: 1, gear: 3 })
  assert.deepEqual([news[0].grade, run.box], ['late', 1], 'the box helps itself in the end')
})

test('the slip adds up, whatever the frame rate', () => {
  const a = 6 // m/s²: half of it after sqrt(length / a) seconds
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) {
    const run = createRun(), react = 0.3
    let green = -1, home = null
    while (!home && green < 30) {
      green += dt
      const t = green - react
      home = run.step(dt, { green, s: t > 0 ? (a * t * t) / 2 : 0, speed: t > 0 ? a * t : 0, gas: t > 0 ? 1 : 0.6, hand: t <= 0 }).find((x) => x.type === 'home')?.slip
    }
    const full = Math.sqrt((2 * LENGTH) / a)
    assert.ok(abs(home.total - full - react) < 0.01, dt + ' ' + home.total)
    assert.ok(abs(home.time + home.react - home.total) < dt + 0.001)
    assert.ok(abs(home.half - full / Math.SQRT2) < dt + 0.01 && abs(home.t100 - 100 / 3.6 / a) < 2 * dt)
    assert.ok(abs(home.kmh - a * full * 3.6) < 6)
  }
})

test('eight people of the strip, each a step quicker; three fall to the free taxi, four to a well driven one', () => {
  assert.equal(STRIP.length, 8)
  const times = STRIP.map((p) => line(p).total)
  for (let i = 1; i < 8; i++) assert.ok(times[i] < times[i - 1] - 0.12, STRIP[i].first + ' ' + times[i].toFixed(2) + ' after ' + times[i - 1].toFixed(2))
  assert.ok(times[MOTOR - 1] > 10 && times[MOTOR] < 9.2, 'and then come the bottles')
  const taxi = slip({}).total, best = slip({}, { box: 'perfect', react: 0.18 }).total
  assert.deepEqual(times.map((t) => taxi < t).slice(0, 5), [true, true, true, false, false])
  assert.deepEqual(times.map((t) => best < t).slice(0, 5), [true, true, true, true, false])
  assert.ok(slip({ vehicle: 12 }, { bottle: true, box: 'perfect', react: 0.2 }).total < times[7], 'the King can be beaten')
  // Their moods never turn the order of neighbours round for long, and a poor start is a chance.
  const seen = new Set()
  for (let i = 0, k = 0; i < 200; i++) { const m = mood(STRIP[2], () => ((k = (k * 16807 + 11) % 2147483647), k / 2147483647)); seen.add(m.start); assert.ok(m.react >= 0.05 && m.react < 0.5) }
  assert.ok(seen.size >= 2)
})

test('who they are: adults with a car anybody can drive, no two the same, none out of the story', () => {
  const story = new Set(Object.keys(cast).flatMap((n) => n.split(' ')).map((n) => n.toLowerCase()))
  const names = new Set()
  for (const p of STRIP) {
    assert.ok(p.first && p.nick && p.from && p.line && p.says.dare && p.says.win && p.says.lose, p.id)
    assert.ok(valid({ ...stock, ...p.car }), p.id)
    assert.ok(!names.has(p.first)); names.add(p.first)
    if (p.ladder) { assert.equal(p.first, person(p.id).first); continue }
    assert.ok(!PEOPLE.some((q) => q.first === p.first || q.nick === p.nick), p.first)
    for (const n of [p.first, ...p.nick.split(' ')]) assert.ok(!story.has(n.toLowerCase()), n)
  }
  assert.ok(STRIP.filter((p) => p.ladder).length === 3 && STRIP.at(-1).id === 'sipho', 'the King of the drag night')
  for (const s of STRANGERS) assert.ok(valid({ ...stock, ...s.car }), s.name)
  const pace = STRANGERS.map((s) => slip(s.car).time)
  for (let i = 1; i < pace.length; i++) assert.ok(pace[i] <= pace[i - 1] + 0.01, STRANGERS[i].name)
})

test('the robot: red, amber, green, and nobody knows when', () => {
  const reds = [0, 0.5, 0.99].map((r) => {
    const tree = createTree({ random: () => r }), dt = 1 / 120, seen = []
    let t = 0
    while (tree.light !== 'green') { t += dt; const x = tree.step(dt); if (x) seen.push([x, t]) }
    assert.deepEqual(seen.map((x) => x[0]), ['amber', 'green'])
    assert.ok(abs(seen[1][1] - seen[0][1] - AMBER) < 0.02 && abs(tree.since) < 0.01)
    return seen[0][1]
  })
  assert.ok(reds[2] - reds[0] > 1)
})

test('Friday in town, Saturday outside, and the small hours belong to the evening before', () => {
  const d = (s) => new Date(s + 'T12:00')
  assert.equal(meeting(d('2026-12-25'), 18.9), null)
  assert.equal(meeting(d('2026-12-25'), 19).site.id, 'simmonds')
  assert.deepEqual(meeting(d('2026-12-26'), 1.5), meeting(d('2026-12-25'), 23))
  assert.equal(meeting(d('2026-12-26'), 2), null)
  const a = meeting(d('2026-12-26'), 20), b = meeting(d('2027-01-02'), 20), c = meeting(d('2027-01-09'), 20)
  assert.ok(a.site !== b.site && a.site === c.site && a.stamp !== c.stamp && ![a, b].some((m) => m.site.id === 'simmonds'))
  assert.equal(meeting(d('2026-12-27'), 1).stamp, a.stamp)
  for (const day of ['2026-12-27', '2026-12-28', '2026-12-30', '2026-12-31']) assert.equal(meeting(d(day), 21), null, day)
  const n = nextMeeting(d('2026-12-28'), 10)
  assert.deepEqual([n.day, n.days, n.hours, n.site.id], ['Friday', 4, 105, 'simmonds'])
  assert.deepEqual([nextMeeting(d('2026-12-25'), 17).days, nextMeeting(d('2026-12-25'), 20).day], [0, 'Saturday'])
})

test('the strips lie on the map: straight, on the tar, with room to stop', () => {
  const proj = projection(manifest.projection)
  for (const site of [SITES.orient, SITES.bronkhorst]) {
    const [ax, az] = proj.world(...site.from), [bx, bz] = proj.world(...site.to), metres = hypot(bx - ax, bz - az), h = atan2(bx - ax, az - bz)
    assert.ok(metres > LENGTH + 500, site.id + ' ' + metres.toFixed(0))
    const city = new City()
    for (const [x, z] of [[ax, az], [(ax + bx) / 2, (az + bz) / 2], [bx, bz]]) load(city, floor(x / 500), floor(-z / 500), 1)
    for (let s = 30; s <= 700; s += 10) for (const side of [-site.side, site.side]) {
      const x = ax + sin(h) * s + cos(h) * side, z = az - cos(h) * s + sin(h) * side, road = city.nearestRoad(x, z, 12)
      assert.ok(road && road.d + 1.1 < road.e.width / 2, site.id + ' at ' + s + ' ' + side + ': ' + road?.d.toFixed(1) + ' of ' + road?.e.width)
    }
  }
})

test('the bracket: the next three, the purse halves within a night, and it always costs less than it brings', () => {
  assert.deepEqual([bracket(0).first.id, ...bracket(0).others.map((p) => p.id)], ['frikkie', 'dineo', 'karabo'])
  assert.deepEqual([bracket(8).first.id, ...bracket(8).others.map((p) => p.id)], ['naledi', 'vusi', 'sipho'])
  assert.ok(ENTRY.length === 6 && PURSE.length === 6)
  for (let r = 0; r <= 8; r++) {
    const b = bracket(r)
    assert.ok(b.purse >= b.entry * 7 && purse(r, 0) === b.purse && purse(r, 1) === b.purse / 2)
    assert.ok(purse(r, 2) === purse(r, 9) && purse(r, 9) > b.entry)
    if (r) assert.ok(b.purse >= bracket(r - 1).purse)
  }
  assert.ok(motorOnly(STRIP[0], STRIP[4]) && !motorOnly(STRIP[4], STRIP[5]))
})

test('what is remembered: places, the best slip per car and strip, the night; a damaged save is a new one', () => {
  const db = store(), d = createDrags(db)
  assert.deepEqual([d.rung, d.best('simmonds', 0), d.quickest, d.wins(20261225)], [0, null, null, 0])
  const s = { time: 10.7123, half: 7, kmh: 203.4, react: 0.21 }
  assert.ok(d.ran('simmonds', 0, s, true))
  assert.ok(!d.ran('simmonds', 0, { ...s, time: 10.8 }, false) && d.ran('orient', 0, { ...s, time: 10.6 }, false) && !d.ran('simmonds', 2, null, false))
  assert.ok(d.beat('frikkie') && !d.beat('frikkie') && d.beat('karabo') && !d.beat('dineo'))
  d.won(20261225); d.won(20261225)
  const again = createDrags(db)
  assert.deepEqual([again.rung, again.wins(20261225), again.wins(20261226), again.runs], [3, 2, 0, { won: 1, lost: 3 }])
  assert.deepEqual(again.best('simmonds', 0), { time: 10.712, half: 7, kmh: 203.4, react: 0.21 })
  assert.deepEqual([again.quickest.at, again.quickest.time], ['orient', 10.6])
  for (const bad of ['{', 'null', '[]', '{"rung":99,"best":{"simmonds":{"0":["x"]},"moon":{"0":[1,2,3,4]}},"night":5,"runs":[1]}']) {
    const e = createDrags(store({ [DRAG_KEY]: bad }))
    assert.deepEqual([e.rung, e.quickest, e.wins(5), e.runs], [0, null, 0, { won: 0, lost: 0 }], bad)
  }
  assert.ok(createDrags(null).ran('robot', 1, s, true), 'no storage, no trouble')
  assert.ok(readFileSync(new URL('../public/accounts.js', import.meta.url), 'utf8').includes("'" + DRAG_KEY + "'"), 'the accounts carry it along')
})
