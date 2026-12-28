// The cups (public/cups.js): the field, the points and who is ahead when they are level, leaving and carrying on, and
// that a prize is only paid once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CUPS, CUPS_KEY, SEASONS, POINTS, SHARES, createCups, cupOf, drawField, gridOf, officeOf, pointsOf, prizeOf, quickestOf, tableOf } from '../public/cups.js'
import { fits, letterOf } from '../public/raceclass.js'
import { raceMode } from '../public/racemodes.js'
import { sprints } from '../public/sprints.js'
import { valid } from '../public/model.js'
import { rewardVehicles } from '../public/rewards.js'
import { readFileSync } from 'node:fs'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), size: () => (m.get(CUPS_KEY) ?? '').length } }
const routes = ['n1', 'n14'].flatMap((f) => JSON.parse(readFileSync(new URL('../public/map/' + f + '.json', import.meta.url))).routes)
// One round of a cup: the ids in the order they came home, 'me' among them.
const come = (n, mine) => { const list = [...Array(n).keys()]; list.splice(mine - 1, 0, 'me'); return list }

test('five cups of three or four rounds on courses that exist, dearer and richer one after the other', () => {
  assert.equal(CUPS.length, 5)
  for (const c of CUPS) {
    assert.ok(c.rounds.length >= 3 && c.rounds.length <= 4, c.name)
    for (const [id, mode] of c.rounds) {
      assert.ok((c.town ? sprints : routes).some((r) => r.id === id), c.name + ' races on ' + id)
      assert.equal(raceMode(mode).id, mode)
    }
    assert.ok(c.fee >= 0 && c.fee <= 10000 && c.prize > 2 * c.fee, c.name)
  }
  assert.ok(CUPS.every((c, i) => !i || (c.fee > CUPS[i - 1].fee && c.prize > CUPS[i - 1].prize)))
  assert.equal(CUPS[0].fee, 0, 'the first one is free')
  assert.equal(prizeOf(CUPS[0], 0, 1), 12000)
  const top = prizeOf(cupOf('cabinet'), 2, 1)
  assert.ok(top > 190000 && top <= 200000, 'the richest prize there is: ' + top)
  assert.equal(prizeOf(CUPS[1], 0, 4), 0)
  assert.ok(CUPS.every((c) => c.perk.id && c.perk.text), 'and every one has a perk')
  assert.equal(new Set(CUPS.map((c) => c.perk.id)).size, 5)
})

test('the field: the right number, the right class, no name twice, and the same for the same seed', () => {
  for (const c of CUPS) for (const level of [0, 0.15, 0.5, 0.8, 1]) for (const seed of [1, 77, 123456, 4000000000]) {
    const field = drawField(c, seed, level)
    assert.equal(field.length, c.rivals, c.name + ' at ' + level)
    for (const r of field) {
      assert.ok(fits(r.build, c.classes), c.name + ': ' + letterOf(r.build))
      const { official, ...build } = r.build
      assert.ok(valid(build))
      if (!c.ministers) assert.ok(!rewardVehicles.includes(build.vehicle), 'no crew turns up in a car that is a prize')
    }
    if (!c.ministers) assert.equal(new Set(field.flatMap((r) => [r.name.split(' ')[0], /"(.+)"/.exec(r.name)[1]])).size, 2 * field.length, 'no name and no nickname twice')
    assert.deepEqual(drawField(c, seed, level), field)
  }
  assert.notDeepEqual(drawField(CUPS[0], 1, 0.5), drawField(CUPS[0], 2, 0.5))
})

test('they line up in another order each round, and the strongest is mostly in front', () => {
  let first = 0
  for (let seed = 1; seed <= 200; seed++) for (const round of [1, 2, 3]) {
    const g = gridOf(seed, 5, round)
    assert.deepEqual([...g].sort(), [0, 1, 2, 3, 4])
    first += g[0] === 0
  }
  assert.ok(first > 240 && first < 480, 'in front ' + first + ' times of 600')
  assert.deepEqual(gridOf(9, 4, 0), [0, 1, 2, 3], 'the first night they come as they are')
})

test('nobody in the cabinet keeps a job for two rounds, and no job is held twice', () => {
  for (let seed = 1; seed < 60; seed++) for (let round = 0; round < 4; round++) {
    const now = [0, 1, 2, 3].map((i) => officeOf(seed, i, round))
    assert.equal(new Set(now).size, 4)
    if (round) now.forEach((o, i) => assert.notEqual(o, officeOf(seed, i, round - 1)))
  }
})

test('points: ten for a win, one more for the quickest stretches and one for a clean run, nothing for a retirement', () => {
  assert.deepEqual(POINTS, [10, 7, 5, 3, 2, 1])
  const p = pointsOf({ order: [2, 'me', 0, 1, 3], out: [3, 1], fast: 'me', clean: ['me', 0, 3] })
  assert.equal(p.get(2).points, 10)
  assert.equal(p.get('me').points, 9)
  assert.equal(p.get(0).points, 6)
  assert.equal(p.get(1).points, 0)
  assert.equal(p.get(3).points, 0, 'a clean car that did not finish has nothing either')
  assert.equal(pointsOf({ order: [0, 'me'], out: ['me'], fast: 'me', clean: ['me'] }).get('me').points, 0)
})

test('the quickest is who was fastest on the most stretches, not who won', () => {
  assert.equal(quickestOf([[0, [10, 20, 30, 40]], ['me', [16, 25, 34, 43]]]), 'me', 'a bad start, and then a second a stretch quicker')
  assert.equal(quickestOf([[0, [10, 20, 30, 40]], ['me', [9, 20, 31, 40.5]]]), 0)
  assert.equal(quickestOf([[1, [10, 20]], ['me', [9, 20]]]), 1, 'one stretch each: who came home first')
  assert.equal(quickestOf([['me', [9, 20]], [0, [10]]]), 'me', 'somebody still on the way counts as far as he has come')
  assert.equal(quickestOf([]), null)
})

test('level on points: more wins, then more seconds, then the last round', () => {
  const run = (...rounds) => ({ field: [{}, {}], rounds: rounds.map(([order, clean = [], out = []]) => ({ order, out, fast: null, clean })) })
  // me 10 + 5, 0 has 7 + 7 + a clean one: 15 all, and one win against none.
  let t = tableOf(run([['me', 0, 1]], [[1, 0, 'me'], [0]]))
  assert.deepEqual(t.map((r) => [r.id, r.points]), [[1, 15], ['me', 15], [0, 15]], 'two with a win each: the last round decides, and the one without is third')
  t = tableOf(run([['me', 0, 1]], [[0, 'me', 1]]))
  assert.deepEqual(t.map((r) => r.id), [0, 'me', 1], '17 all, a win and a second each: who won last')
  t = tableOf(run([['me', 0, 1]], [[0, 'me', 1], ['me']]))
  assert.equal(t[0].id, 'me')
  assert.deepEqual(tableOf(run()).map((r) => r.place), [1, 2, 3], 'and before the first round there is a table too')
})

test('left after a round and carried on later: the same field, points, damage and next course', () => {
  const s = store(), a = createCups(s)
  assert.ok(a.enter('kasi', { seed: 5, level: 0.3, vehicle: 1 }))
  assert.equal(a.enter('kasi', { seed: 6 }), null, 'not twice at a time')
  assert.deepEqual(a.next('kasi'), { index: 0, course: 'soweto-rush', mode: 'race', last: false })
  a.result('kasi', { order: come(4, 2), fast: 'me', clean: ['me'], damage: 0.31 })
  const field = a.run('kasi').field, table = a.table('kasi')
  for (let i = 0; i < 2; i++) {
    const b = createCups(s)
    assert.deepEqual(b.run('kasi').field, field)
    assert.deepEqual(b.table('kasi'), table)
    assert.equal(b.run('kasi').damage, 0.31)
    assert.equal(b.next('kasi').course, 'pimville')
    assert.deepEqual(b.running, ['kasi'])
  }
  const c = createCups(s)
  c.hurt('kasi', 0.1)
  c.result('kasi', { order: come(4, 1) })
  assert.equal(createCups(s).next('kasi').last, true)
  assert.equal(createCups(s).run('kasi').damage, 0)
  assert.ok(s.size() < 6000, 'a run of a cup is ' + s.size() + ' bytes')
  c.leave('kasi')
  assert.equal(createCups(s).run('kasi'), null)
})

test('the last round: a trophy, the prize once, the perk for the winner and the next season', () => {
  const s = store(), cups = createCups(s), play = (places, season = 0) => {
    assert.ok(cups.enter('nights', { season, seed: 3, level: 0.5 }), 'let in')
    return places.map((p) => cups.result('nights', { order: come(4, p) })).at(-1)
  }
  assert.equal(cups.can('nights', 0), '')
  assert.equal(cups.can('nights', 1), 'Win season 1 first')
  assert.equal(cups.enter('nights', { season: 1 }), null)
  let n = play([3, 3, 3])
  assert.equal(n.done, true)
  assert.equal(n.trophy, n.place === 2 ? 'silver' : 'bronze')
  const first = n.prize
  assert.equal(first, prizeOf(cupOf('nights'), 0, n.place))
  assert.equal(cups.perk('dark'), false)
  assert.ok(cups.can('nights', 1))
  n = play([4, 5, 5])
  assert.equal(n.prize, 0, 'worse than before pays nothing')
  assert.ok(cups.trophies('nights')[0].place <= 3, 'and takes nothing away')
  n = play([1, 1, 1])
  assert.equal(n.trophy, 'gold')
  assert.equal(first + n.prize, 20000, 'the difference to what was paid before')
  assert.equal(n.perk, true)
  assert.equal(n.opens, true)
  assert.equal(cups.perk('dark'), true)
  assert.equal(cups.can('nights', 1), '')
  n = play([1, 1, 1])
  assert.equal(n.prize, 0, 'and winning it again is for the fun of it')
  assert.equal(n.perk, false)
  n = play([1, 1, 1], 1)
  assert.equal(n.prize, 30000)
  const after = createCups(s)
  assert.deepEqual(after.trophies('nights').map((t) => t?.place ?? null), [1, 1, null])
  assert.equal(after.perk('dark'), true)
  assert.equal(after.can('nights', 2), '')
  assert.equal(after.can('nights', 3), 'No such cup')
})

test('a field from first to last, and three seasons of prizes, never come to more than the prize says', () => {
  for (const c of CUPS) for (let season = 0; season < SEASONS.length; season++) assert.ok(prizeOf(c, season, 1) > prizeOf(c, season, 2) && prizeOf(c, season, 2) > prizeOf(c, season, 3) && prizeOf(c, season, 3) > 0)
  assert.ok(SHARES[0] === 1)
})

test('a save that is damaged keeps what holds up and never throws', () => {
  const s = store(), a = createCups(s)
  a.enter('kasi', { seed: 5, vehicle: 1 })
  a.enter('jacaranda', { seed: 5, vehicle: 1 })
  a.enter('masters', { seed: 8, level: 0.6 })
  for (const p of [1, 1, 1]) a.result('kasi', { order: come(4, p) })
  const good = JSON.parse(s.getItem(CUPS_KEY))
  const load = (edit) => { const x = structuredClone(good); edit(x); return createCups(store({ [CUPS_KEY]: JSON.stringify(x) })) }
  assert.equal(load((x) => { x.runs.jacaranda.field[0].build.vehicle = 6 }).run('jacaranda'), null, 'a KSS car is nobody’s entry')
  assert.equal(load((x) => { x.runs.jacaranda.field.pop() }).run('jacaranda'), null)
  assert.equal(load((x) => { x.runs.jacaranda.rounds = [{ order: ['me', 0, 0, 1, 2] }] }).run('jacaranda'), null)
  assert.ok(load((x) => { x.runs.jacaranda.level = 'NaN'; x.runs.jacaranda.damage = 7 }).run('jacaranda').damage === 1)
  assert.equal(load((x) => { x.runs.jacaranda = 4 }).trophies('kasi')[0].place, 1, 'the trophies stay')
  assert.ok(load((x) => { x.trophies.kasi = 'gone' }).run('masters'))
  for (const bad of ['', '[]', '{', 'null', '7', '{"runs":[],"trophies":{"kasi":[{"place":"x"}]}}']) {
    const c = createCups(store({ [CUPS_KEY]: bad }))
    assert.deepEqual(c.running, [])
    assert.ok(c.enter('kasi', {}))
  }
  const full = createCups({ getItem: () => null, setItem() { throw Error('full') } })
  assert.ok(full.enter('kasi', {}), 'a full disk does not stop a cup')
})
