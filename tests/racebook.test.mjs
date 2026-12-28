// The race book (public/racebook.js): what is kept of every race, what is compared with what, and the medals.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { RACES_KEY, MEDALS, IDEAL_TOP, createRacebook, medalTimes, medalFor, medalPay, alike, wall, goals, tenth } from '../public/racebook.js'
import { sprints, ROADS, REACH, gateNames, idealTime } from '../public/sprints.js'
import { plan, join, Racer } from '../public/freeway.js'
import { rivals as rivalField } from '../public/rivals.js'
import { spec } from '../public/model.js'
import { street } from '../public/handling.js'
import { projection } from '../public/geo.js'
import { manifest, tile } from './tiles.mjs'

const shelf = (start = {}) => { const m = new Map(Object.entries(start)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const course = { name: 'Jozi Gold', town: true, gates: 3, metres: 3000, ideal: 80, vehicle: 1, klass: 'C', difficulty: 'pro', mode: 'race', day: 4 }
// One whole race: its splits, the last of them the finish.
function drive(book, splits, { place = 1, field = 4, paid = 0, damage = 0, ...over } = {}, id = 'jozi-gold') {
  book.start(id, { ...course, ...over })
  const gates = splits.slice(0, -1).map((t, i) => book.gate(i + 1, t))
  return { gates, news: book.finish({ place, field, time: splits.at(-1), paid, damage }) }
}

test('the first run is a first, a quicker one a best, and the splits say by how much', () => {
  const book = createRacebook(shelf())
  const a = drive(book, [30, 62, 100])
  assert.deepEqual(a.gates.map((g) => g.delta), [null, null])
  assert.ok(a.news.first && a.news.best && a.news.delta === null)
  const b = drive(book, [31, 60.5, 98.25])
  assert.deepEqual(b.gates.map((g) => g.delta), [1, -1.5])
  assert.deepEqual(b.gates.map((g) => g.faster), [false, true])
  assert.equal(b.news.delta, -1.75)
  assert.ok(b.news.best && !b.news.first)
  const c = drive(book, [29, 63, 105])
  assert.equal(c.news.best, false)
  assert.equal(c.news.delta, 6.75)
  assert.equal(book.course('jozi-gold').best.time, 98.25)
  assert.equal(book.course('jozi-gold').runs, 3)
})

test('the best sectors come from different runs, and a missed gate is filled in', () => {
  const book = createRacebook(shelf())
  drive(book, [30, 62, 100])
  const { news } = drive(book, [28, 65, 104])
  assert.equal(news.sectors, 1)
  assert.deepEqual(book.course('jozi-gold').modes.race.sectors, [28, 32, 38])
  assert.deepEqual(book.course('jozi-gold').modes.race.splits, [30, 62, 100], 'the splits stay those of the best run')
  book.start('jozi-gold', course)
  assert.equal(book.gate(2, 61).delta, -1)
  assert.equal(book.gate(1, 62), null, 'no going back')
  assert.equal(book.gate(2, 64), null)
  assert.deepEqual(book.running.splits, [61, 61])
})

test('only like is compared with like: gates, metres, and the mode before the rest', () => {
  assert.ok(alike({ gates: 5, metres: 3000 }, { gates: 5, metres: 3029 }))
  assert.ok(!alike({ gates: 5, metres: 3000 }, { gates: 5, metres: 3040 }))
  assert.ok(!alike({ gates: 5, metres: 3000 }, { gates: 4, metres: 3000 }))
  assert.ok(!alike(null, { gates: 5, metres: 3000 }))
  const s = shelf(), book = createRacebook(s)
  drive(book, [30, 62, 100])
  const late = drive(book, [31, 66], { gates: 2, metres: 2100 })
  assert.ok(late.news.first, 'a course that started a gate late is a run of its own')
  drive(book, [30, 60, 99])
  assert.equal(book.course('jozi-gold').best.time, 99)
  const dark = drive(book, [31, 63, 101], { mode: 'dark' })
  assert.equal(dark.gates[0].delta, 1, 'the first run in the dark is held against the best by day')
  assert.equal(dark.news.best, false)
  assert.ok(dark.news.modeBest)
  assert.equal(drive(book, [33, 64, 100.5], { mode: 'dark' }).gates[0].delta, 2, 'the second against the first in the dark')
  const again = createRacebook(s)
  assert.equal(again.reference('jozi-gold', 'race', { gates: 2, metres: 2100 }).time, 66)
  assert.equal(again.reference('jozi-gold', 'race', { gates: 9, metres: 2100 }), null)
})

test('an eliminator is timed to the gate it ended at and never becomes the best over the course', () => {
  const book = createRacebook(shelf())
  drive(book, [30, 62, 100])
  book.start('jozi-gold', { ...course, mode: 'elim' })
  assert.equal(book.gate(1, 29).delta, -1)
  const news = book.finish({ place: 1, field: 4, time: 61, gates: 2, metres: 2000 })
  assert.equal(news.medal, 0)
  assert.equal(news.medalPay, 0)
  assert.equal(book.course('jozi-gold').best.time, 100)
  assert.equal(book.course('jozi-gold').modes.elim.time, 61)
  assert.equal(book.course('jozi-gold').wins, 2)
})

test('medals: four times in order, each paid once, a high one pays those under it', () => {
  for (const town of [true, false]) {
    const t = medalTimes(100, town)
    assert.ok(t[0] > t[1] && t[1] > t[2] && t[2] > t[3], String(t))
    assert.deepEqual([t[0] + 1, ...t].map((x) => medalFor(x, t)), [0, 1, 2, 3, 4])
  }
  assert.deepEqual(MEDALS.map((_, i) => medalPay(i, 2500)), [0, 300, 700, 1500, 4000])
  assert.equal(medalPay(3, 9000), 4500)
  assert.equal(medalPay(4, 70000), 24000)
  const s = shelf(), book = createRacebook(s) // 80 s ideal: 120, 104, 94.4, 86.4
  const a = drive(book, [30, 60, 119]).news
  assert.deepEqual([a.medal, a.medals, a.medalPay, a.next.medal, a.next.left], [1, [1], 300, 2, 15])
  const b = drive(book, [30, 60, 94]).news
  assert.deepEqual([b.medal, b.medals, b.medalPay], [3, [2, 3], 2200])
  assert.deepEqual(drive(createRacebook(s), [30, 60, 94]).news.medals, [], 'not again after a restart')
  const c = drive(book, [30, 60, 110]).news
  assert.deepEqual([c.medal, c.held, c.medalPay, c.next.medal], [1, 3, 0, 4])
  assert.equal(drive(book, [30, 60, 86]).news.next, null)
  assert.equal(book.course('jozi-gold').next, null)
  assert.deepEqual(book.totals().medals, [0, 0, 0, 0, 1])
})

test('wins, places and retirements are counted by mode and difficulty, and the streak ends with the first loss', () => {
  const book = createRacebook(shelf())
  drive(book, [30, 60, 100])
  drive(book, [30, 60, 101], { difficulty: 'expert', heat: true })
  assert.equal(book.streak, 2)
  assert.deepEqual(book.wins('jozi-gold'), { street: 0, pro: 1, expert: 1, legend: 0 })
  assert.equal(book.wonToday('jozi-gold', 4), 2)
  assert.equal(book.wonToday('jozi-gold', 5), 0)
  const ministers = createRacebook(shelf())
  drive(ministers, [30, 60, 100], { purse: 'ministers' })
  drive(ministers, [30, 60, 100], { purse: 'ministers' }, 'hillbrow')
  assert.equal(ministers.wonToday('ministers', 4), 2, 'one purse on many courses')
  assert.equal(ministers.wonToday('hillbrow', 4), 0)
  drive(book, [30, 60, 90], { mode: 'attack', field: 1, difficulty: 'pro' })
  assert.equal(book.streak, 2, 'a time attack beats nobody')
  assert.equal(book.wins('jozi-gold').pro, 1)
  assert.equal(book.wonToday('jozi-gold', 4), 2)
  drive(book, [30, 60, 102], { place: 2, field: 4 })
  assert.equal(book.streak, 0)
  assert.equal(book.longest, 2)
  drive(book, [30, 60, 103], { place: 2, field: 2 })
  assert.equal(book.course('jozi-gold').podiums, 3, 'second of two is no podium')
  drive(book, [30, 60, 100])
  book.start('jozi-gold', course)
  book.gate(1, 30)
  assert.deepEqual(book.dnf('Car wrecked', { time: 41.234, field: 4 }), { gate: 1, why: 'Car wrecked' })
  assert.equal(book.streak, 0)
  assert.equal(book.dnf('twice'), null)
  assert.equal(book.finish({ time: 9 }), null)
  const c = book.course('jozi-gold')
  assert.deepEqual([c.runs, c.races, c.wins, c.out], [7, 6, 3, 1])
  const last = book.recent()[0]
  assert.deepEqual([last.why, last.place, last.time, last.day], ['Car wrecked', 0, 41.23, 4])
})

test('the best per class, the three quickest, and the last twenty', () => {
  const book = createRacebook(shelf())
  for (let i = 0; i < 26; i++) drive(book, [30, 60, 120 - i], { klass: i % 2 ? 'B' : 'D', vehicle: i % 2 ? 4 : 0, paid: 100 })
  const c = book.course('jozi-gold')
  assert.deepEqual(c.cars.map((x) => [x.klass, x.time, x.vehicle]), [['B', 95, 4], ['D', 96, 0]])
  assert.deepEqual(c.top.map((x) => x.time), [95, 96, 97])
  assert.equal(book.recent().length, 20)
  assert.equal(book.recent()[0].time, 95)
  assert.ok(book.recent().every((l) => l.paid >= 100))
})

test('the double of the day: once a day, and not by turning the clock', () => {
  const s = shelf(), book = createRacebook(s)
  assert.ok(book.doubles(3, 100))
  book.doubled(3, 100)
  assert.equal(book.doubles(3, 9000), false)
  assert.equal(createRacebook(s).doubles(4, 400), false, 'the next day came too soon')
  assert.ok(createRacebook(s).doubles(4, 2000))
  assert.ok(book.doubles(4, 20), 'a new game with the old book')
})

test('wagers are counted by the day, and the last choice is kept', () => {
  const s = shelf(), book = createRacebook(s)
  book.wagered(2, true)
  book.wagered(2, false)
  assert.equal(book.wagers(2), 2)
  assert.equal(book.wagers(3), 0)
  book.choose({ difficulty: 'expert' })
  book.choose({ heat: true })
  const again = createRacebook(s)
  assert.deepEqual(again.pick, { difficulty: 'expert', heat: true })
  assert.deepEqual([again.bets.won, again.bets.lost, again.wagers(2)], [1, 1, 2])
})

test('laps round the block are held against their own par', () => {
  const s = shelf(), book = createRacebook(s)
  assert.deepEqual(book.lap({ time: 100, par: 90, metres: 1500, where: 'Berea', medal: 1 }), { best: true, first: true })
  assert.deepEqual(book.lap({ time: 80, par: 70, medal: 1 }), { best: false, first: false })
  assert.deepEqual(book.lap({ time: 120, par: 125, where: 'Yeoville', medal: 0 }), { best: true, first: false })
  const { laps } = createRacebook(s)
  assert.deepEqual([laps.runs, laps.medals, laps.best.where], [3, [1, 2, 0], 'Yeoville'])
})

test('a damaged save loads as empty, a half-good one keeps what is good', () => {
  for (const bad of ['', 'null', '[]', '7', '{', '{"courses":[1,2]}', '{"courses":{"a":null,"b":7},"log":[null,3,{}],"streak":"x"}']) {
    const book = createRacebook(shelf({ [RACES_KEY]: bad }))
    assert.equal(book.list().length, 0, bad)
    assert.equal(book.streak, 0)
    assert.ok(drive(book, [30, 60, 100]).news.first)
  }
  const s = shelf(), book = createRacebook(s)
  drive(book, [30, 60, 100])
  const saved = JSON.parse(s.m.get(RACES_KEY)), c = saved.courses['jozi-gold']
  c.best.race[0].splits = [30, 20, 100] // time does not run backwards
  c.best.dark = [{ gates: 3, metres: -4, time: 'x' }]
  c.by['race:pro'].wins = -3
  c.medal = 900
  c.name = { evil: 1 }
  saved.log.push({ id: 'x'.repeat(500), name: 'y'.repeat(500), paid: 1e99 })
  const again = createRacebook(shelf({ [RACES_KEY]: JSON.stringify(saved) }))
  assert.equal(again.course('jozi-gold').best.time, 100)
  assert.deepEqual(again.course('jozi-gold').best.splits, [])
  assert.equal(again.course('jozi-gold').medal, 4)
  assert.equal(again.course('jozi-gold').wins, 0)
  assert.equal(again.course('jozi-gold').name, 'jozi-gold')
  assert.ok(again.recent()[0].name.length <= 60 && again.recent()[0].paid <= 1e9)
  assert.equal(drive(again, [30, 60, 99]).gates[0].delta, null, 'no splits to hold it against')
  const full = { getItem: () => null, setItem() { throw Error('full') } }
  assert.ok(drive(createRacebook(full), [30, 60, 100]).news.first)
})

test('the save stays small: every course in every mode', () => {
  const s = shelf(), book = createRacebook(s)
  for (let c = 0; c < 17; c++) for (const mode of ['race', 'dark', 'load', 'rush', 'wager', 'attack']) {
    const gates = c === 16 ? 58 : 6 + c, splits = Array.from({ length: gates }, (_, i) => 23.47 * (i + 1))
    drive(book, splits, { gates, mode, metres: gates * 1200 }, 'course-' + c)
  }
  assert.ok(s.m.get(RACES_KEY).length < 80000, String(s.m.get(RACES_KEY).length))
})

test('the wall: the same eight every time, in order, and a time finds its place among them', () => {
  const a = wall('jozi-gold', 82.5, true), b = wall('hillbrow', 68, true)
  assert.deepEqual(a, wall('jozi-gold', 82.5, true))
  assert.equal(a.rows.length, 8)
  assert.equal(new Set(a.rows.map((r) => r.name)).size, 8)
  assert.notDeepEqual(a.rows.map((r) => r.name), b.rows.map((r) => r.name))
  assert.ok(a.rows.every((r, i) => !i || r.time > a.rows[i - 1].time))
  assert.equal(wall('jozi-gold', 82.5, true, 500).rank, 9)
  assert.equal(wall('jozi-gold', 82.5, true, 1).rank, 1)
  const you = wall('jozi-gold', 82.5, true, a.rows[3].time - 0.1)
  assert.equal(you.rank, 4)
  assert.ok(you.rows[3].you)
  const book = createRacebook(shelf())
  assert.equal(drive(book, [30, 60, 130]).news.was, null)
  const up = drive(book, [30, 60, 84]).news
  assert.ok(up.was > up.rank, up.was + ' to ' + up.rank)
})

test('on every town course the crews a beginner meets are inside bronze, and gold takes more than they have', async () => {
  const proj = projection(manifest.projection)
  for (const c of sprints) {
    const names = gateNames(c), legs = await plan(c.gates.map(([la, lo], i) => [names[i], ...proj.world(la, lo)]), async (x, y) => tile(x, y), { roads: ROADS, reach: REACH })
    const line = join(legs), ideal = idealTime(line, { top: IDEAL_TOP }), times = medalTimes(ideal, true)
    const run = (level) => rivalField(3, 11, { level }).map((rv, k) => {
      const r = new Racer(rv, line, 20 - k * 8, 0, street(spec(rv.build)), { pace: 0.84 + 0.12 * level - k * 0.01, corner: 0.72 + 0.28 * level })
      let t = 0
      while (r.s < line.len - 3 && t < 900) { r.glide(0.05, 1); t += 0.05 }
      return t
    }).sort((a, b) => a - b)
    const crews = run(0.15)
    assert.ok(times[0] > crews[0], c.id + ': whoever wins a beginner’s race has bronze: ' + times[0] + ' against ' + crews[0])
    assert.ok(times[2] < crews[0], c.id + ': gold takes more: ' + times[2] + ' against ' + crews[0])
  }
})

test('what is left to do over a list of courses', () => {
  const book = createRacebook(shelf()), list = [{ id: 'a' }, { id: 'b' }], have = () => goals(book, list).map((g) => g.have)
  assert.deepEqual(goals(book, list).map((g) => [g.id, g.have, g.of]), [['won', 0, 2], ['gold', 0, 2], ['platinum', 0, 2], ['legend', 0, 2]])
  drive(book, [30, 62, 100], { place: 2 }, 'a')
  assert.deepEqual(have(), [0, 0, 0, 0])
  drive(book, [30, 62, 94], {}, 'a') // gold is 80 × 1.18
  assert.deepEqual(have(), [1, 1, 0, 0])
  drive(book, [20, 50, 80], { difficulty: 'legend' }, 'b')
  assert.deepEqual(have(), [2, 2, 1, 1])
  drive(book, [20, 50, 80], {}, 'somewhere-else')
  assert.deepEqual(have(), [2, 2, 1, 1])
  assert.equal(goals(book, []).every((g) => g.have === 0 && g.of === 0), true)
})

test('a time reads one way everywhere, and what is shown is what counts', () => {
  assert.deepEqual([5.849, 5.85, 5.844, 59.949, 0].map(tenth), [5.9, 5.9, 5.8, 60, 0])
  for (let t = 60; t < 61; t += 0.0013) assert.equal(tenth(t), tenth(Math.round(t * 100) / 100), String(t))
  const times = medalTimes(80, true) // 120, 104, 94.4, 86.4
  assert.deepEqual([94.4, 94.444, 94.45, 94.36].map((t) => medalFor(t, times)), [3, 3, 2, 3])
  const book = createRacebook(shelf()), { news } = drive(book, [30, 62, 94.45])
  assert.deepEqual([news.medal, news.next.medal, news.next.left], [2, 3, 0.1], 'never 0.0 seconds away')
  assert.equal(book.course('jozi-gold').next.left, 0.1)
})
