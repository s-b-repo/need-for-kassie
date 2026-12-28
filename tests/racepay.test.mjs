// What a race asks and pays (public/racepay.js), and the modes and the race of the day (public/racemodes.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DIFFICULTIES, SHARES, AGAIN, STREAK_MOST, basePurse, raceTerms, racePay, payTable, bonuses, isOpen, bestOpen, levelFor, tough, streakBonus } from '../public/racepay.js'
import { MODES, raceMode, createEliminator, glassLeft, GLASS, STAKES, ODDS, stakes, wagerPay, raceOfTheDay, SLOT } from '../public/racemodes.js'
import { sprints } from '../public/sprints.js'
import { purses, purse } from '../public/career.js'

const routes = ['n1', 'n14'].flatMap((f) => JSON.parse(readFileSync(new URL('../public/map/' + f + '.json', import.meta.url), 'utf8')).routes)

test('a race on real streets is worth three times the arcade purse, and the arcade keeps its own', () => {
  assert.deepEqual(sprints.filter((c) => c.track !== null).map((c) => basePurse(c).purse), purses.map((n) => n * 3))
  assert.equal(purse(0, true), 1500)
  for (const c of [...sprints, ...routes]) {
    const { purse: p, fee } = basePurse(c)
    assert.ok(p >= 4500 && fee > 0 && fee <= p * 0.1 + 5, c.id + ' ' + p + ' ' + fee)
  }
  for (const c of sprints) assert.ok(basePurse(c).purse <= 12000, c.id)
  assert.equal(basePurse(routes.find((r) => r.id === 'western-bypass')).purse, 13890)
  // A race that brings its own money (the ministers, a duel) keeps it.
  assert.deepEqual(basePurse({ track: null, purse: 24000, fee: 1500 }), { purse: 24000, fee: 1500 })
  assert.deepEqual(basePurse({ track: null, purse: 1000 }), { purse: 1000, fee: 100 })
})

test('the podium shares the purse, the last car never does, and nobody is paid more than the winner', () => {
  const t = raceTerms({ purse: 10000, fee: 1000 })
  assert.deepEqual([1, 2, 3, 4].map((p) => racePay(t, p, { field: 4 }).total), [10000, 4500, 2500, 1000])
  assert.deepEqual([1, 2].map((p) => racePay(t, p, { field: 2 }).total), [10000, 1000], 'second of two is last')
  assert.equal(racePay(t, 3, { field: 3 }).total, 1000)
  assert.equal(racePay(t, 1, { field: 1 }).total, 10000)
  assert.ok(SHARES.every((s, i) => s <= 1 && (!i || s < SHARES[i - 1])))
  for (const d of DIFFICULTIES) for (const heat of [false, true]) for (const streak of [0, 2, 40]) for (const mode of MODES) {
    const terms = raceTerms({ purse: 7800, fee: 780, difficulty: d.id, heat, streak, mode }), pays = [1, 2, 3, 4, 5, 6].map((p) => racePay(terms, p, { field: 6 }).total)
    for (let i = 1; i < pays.length; i++) assert.ok(pays[i] <= pays[i - 1], d.id + ' ' + mode.id + ' ' + pays)
    assert.ok(pays.every((n) => n % 10 === 0 && n >= 0))
  }
})

test('the purse rises with the difficulty, heat, a row of wins and the mode, and every rand is accounted for', () => {
  const at = (o) => racePay(raceTerms({ purse: 10000, fee: 1000, ...o }), 1, { field: 4 })
  const sums = DIFFICULTIES.map((d) => at({ difficulty: d.id }).total)
  assert.deepEqual(sums, [8000, 10000, 16000, 22000])
  assert.equal(at({ heat: true }).total, 15000)
  assert.equal(at({ streak: 3 }).total, 13000)
  assert.equal(at({ streak: 30 }).total, 10000 * (1 + STREAK_MOST))
  assert.equal(streakBonus(-1), 0)
  assert.equal(at({ heat: true, streak: 3 }).total, 18000, 'added up, not multiplied')
  assert.equal(at({ mode: raceMode('dark') }).total, 13500)
  assert.equal(at({ mode: raceMode('rush') }).total, 12500)
  assert.equal(at({ double: true }).total, 20000)
  assert.equal(at({ extra: [['Kasi Cup', 0.1]] }).total, 11000)
  const { lines } = at({ difficulty: 'legend', heat: true, streak: 1, double: true, mode: raceMode('dark') })
  assert.deepEqual(lines, [['Purse', 10000], ['Kasi legend', '×2.2'], ['Police heat', '+50%'], ['Won the last race', '+10%'], ['Lights out', '+35%'], ['First win of the day', '×2']])
  assert.deepEqual(racePay(raceTerms({ purse: 10000, fee: 1000 }), 2, { field: 4 }).lines, [['Purse', 10000], ['2nd place', '45%']])
  assert.deepEqual(racePay(raceTerms({ purse: 10000, fee: 1000 }), 4, { field: 4 }), { total: 1000, lines: [['Start fee', 1000]] })
})

test('winning the same course all day pays less from the fourth time on', () => {
  const pays = AGAIN.concat(0).map((_, n) => racePay(raceTerms({ purse: 10000, fee: 1000, again: n }), 1, { field: 4 }).total)
  assert.deepEqual(pays, [10000, 10000, 10000, 7500, 5000, 5000])
  assert.deepEqual(racePay(raceTerms({ purse: 10000, again: 3 }), 1).lines[1], ['4th win here today', '×0.75'])
})

test('a load of glass: whole it adds half, broken it takes half away', () => {
  const t = raceTerms({ purse: 10000, fee: 1000, mode: raceMode('load') })
  assert.deepEqual([1, 0.5, 0].map((glass) => racePay(t, 1, { field: 4, glass }).total), [15000, 10000, 5000])
  assert.equal(glassLeft(0), 1)
  assert.equal(glassLeft(-1), 1)
  assert.equal(glassLeft(GLASS), 0)
  assert.equal(glassLeft(5), 0)
  assert.equal(glassLeft(NaN), 1)
  assert.match(bonuses(t, { glass: 0.8 })[0][0], /80% of the glass/)
})

test('the start panel shows what the line will pay', () => {
  for (const field of [1, 2, 3, 4, 6]) for (const d of DIFFICULTIES) {
    const t = raceTerms({ purse: 9600, fee: 960, difficulty: d.id, heat: true, streak: 2 }), table = payTable(t, field)
    assert.equal(table[0][1], racePay(t, 1, { field }).total)
    if (field > 1) assert.equal(table.at(-1)[1], racePay(t, field, { field }).total)
    assert.ok(table.length <= 4 && table.every(([label, n]) => label && n > 0))
  }
  assert.deepEqual(payTable(raceTerms({ purse: 1000, fee: 100 }), 6).map(([l]) => l), ['1st', '2nd', '3rd', 'The rest'])
  assert.deepEqual(payTable(raceTerms({ purse: 1000, fee: 100 }), 2).map(([l]) => l), ['1st', '2nd'])
})

test('difficulties open in order, one course at a time', () => {
  const open = (wins) => DIFFICULTIES.filter((d) => isOpen(d.id, wins)).map((d) => d.id)
  assert.deepEqual(open({}), ['street', 'pro'])
  assert.deepEqual(open({ street: 9 }), ['street', 'pro'])
  assert.deepEqual(open({ pro: 1 }), ['street', 'pro', 'expert'])
  assert.deepEqual(open({ pro: 1, expert: 1 }), ['street', 'pro', 'expert', 'legend'])
  assert.equal(isOpen('nonsense', { pro: 1 }), false)
  assert.equal(bestOpen('legend', { pro: 1 }), 'expert')
  assert.equal(bestOpen('legend', {}), 'pro')
  assert.equal(bestOpen('street', {}), 'street')
})

test('harder crews are quicker, dare more and err less, and are never beginners', () => {
  for (let i = 1; i < DIFFICULTIES.length; i++) {
    const a = DIFFICULTIES[i - 1], b = DIFFICULTIES[i]
    assert.ok(b.pace > a.pace && b.corner > a.corner && b.errors < a.errors && b.pay > a.pay && b.rep > a.rep && b.floor >= a.floor, b.id)
  }
  assert.deepEqual(tough('pro'), { pace: 0, corner: 0, errors: 1 })
  assert.equal(levelFor('pro', 0.15), 0.15)
  assert.ok(levelFor('legend', 0.15) > levelFor('expert', 0.15))
  assert.equal(levelFor('legend', 1), 1)
})

test('the eliminator: somebody goes at every second gate until one car is left', () => {
  for (const [field, gates, end] of [[4, 9, 6], [6, 12, 10]]) {
    const ids = Array.from({ length: field }, (_, i) => 'c' + i), e = createEliminator(ids, gates), out = []
    let last = null
    // Everybody drives in the same order all race long.
    for (let g = 1; g < gates && !last; g++) for (const id of ids) for (const n of e.pass(id, g)) n.type === 'cut' ? out.push([n.id, n.gate, n.place]) : (last = n)
    assert.deepEqual(out, Array.from({ length: field - 1 }, (_, k) => ['c' + (field - 1 - k), 2 * (k + 1), field - k]))
    assert.equal(last.id, 'c0')
    assert.equal(last.gate, end)
    assert.deepEqual(e.left, ['c0'])
    assert.equal(e.next, null)
  }
})
test('the eliminator: a short course leaves the rest to the finish, a wreck saves nobody, and gates count once', () => {
  const e = createEliminator(['me', 'a', 'b', 'c'], 4)
  assert.equal(e.next, 2)
  assert.deepEqual(e.pass('a', 1), [])
  for (const id of ['a', 'b', 'c']) assert.deepEqual(id === 'c' ? [] : e.pass(id, 2), [])
  assert.deepEqual(e.pass('c', 2), [{ type: 'cut', id: 'me', gate: 2, place: 4 }], 'the player goes too')
  assert.deepEqual(e.pass('c', 2), [])
  assert.deepEqual(e.pass('me', 3), [], 'a car that is out passes no more gates')
  assert.equal(e.next, null, 'the finish is no cut')
  const w = createEliminator(['me', 'a', 'b'], 9)
  assert.deepEqual(w.gone('a'), [])
  assert.deepEqual(w.gone('a'), [])
  assert.deepEqual(w.pass('me', 2), [{ type: 'cut', id: 'b', gate: 2, place: 2 }, { type: 'last', id: 'me', gate: 2 }])
  const alone = createEliminator(['me', 'a'], 9)
  assert.deepEqual(alone.gone('a'), [{ type: 'last', id: 'me', gate: 0 }])
})

test('the eliminator pays for the gates survived, whatever the place', () => {
  const t = raceTerms({ purse: 10000, fee: 1000, mode: raceMode('elim') })
  assert.equal(racePay(t, 4, { field: 4, gates: 1 }).total, 1400)
  assert.equal(racePay(t, 1, { field: 4, gates: 5 }).total, 12000)
  assert.deepEqual(racePay(t, 4, { field: 4, gates: 1 }).lines, [['Start fee', 1000], ['1 gate survived', 400]])
  assert.equal(racePay(raceTerms({ purse: 10000, fee: 1000, difficulty: 'legend', mode: raceMode('elim') }), 6, { field: 6, gates: 2 }).total, 2200 + 1760)
})

test('a wager: never more than half the wallet, better odds against better drivers', () => {
  assert.deepEqual(stakes(0), [])
  assert.deepEqual(stakes(999), [])
  assert.deepEqual(stakes(1000), [500])
  assert.deepEqual(stakes(5e6), STAKES)
  assert.equal(STAKES[0], 500)
  assert.equal(STAKES.at(-1), 20000)
  for (const cash of [40, 1500, 7000, 39999]) for (const n of stakes(cash)) assert.ok(n <= cash / 2)
  const pays = DIFFICULTIES.map((d) => wagerPay(1000, d.id))
  assert.deepEqual(pays, [1600, 2000, 2500, 3000])
  assert.ok(DIFFICULTIES.every((d) => ODDS[d.id] > 0))
})

test('the race of the day: the same for the same hour, another one later, every course in turn', () => {
  const all = [...sprints, ...routes.slice(0, 4)], known = new Set(MODES.map((m) => m.id))
  assert.deepEqual(raceOfTheDay(all, 3, 19), raceOfTheDay(all, 3, 19))
  assert.equal(raceOfTheDay([], 3, 19), null)
  const seen = new Map()
  let was = null, changes = 0
  for (let day = 0; day < 40; day++) for (let hour = 0; hour < 24; hour++) {
    const r = raceOfTheDay(all, day, hour)
    assert.ok(all.some((c) => c.id === r.id) && known.has(r.mode) && !['wager', 'attack'].includes(r.mode))
    assert.ok(r.left > 0 && r.left <= SLOT, day + ' ' + hour + ' ' + r.left)
    if (r.mode === 'elim') assert.ok(all.find((c) => c.id === r.id).gates.length > 5)
    if (r.mode === 'dark') assert.ok(hour >= 18 || hour < 6, 'lights out by night: ' + hour)
    if (was && was.slot !== r.slot) { changes++; assert.notEqual(was.id, r.id, 'not the same course twice running') }
    seen.set(r.id, (seen.get(r.id) ?? 0) + (was?.slot === r.slot ? 0 : 1))
    was = r
  }
  assert.equal(changes, 40 * 6)
  assert.equal(seen.size, all.length)
  assert.ok(Math.max(...seen.values()) - Math.min(...seen.values()) <= 2, 'every course gets its turn')
  assert.equal(raceOfTheDay(all, 2, 20).name, 'Tonight’s race')
  assert.equal(raceOfTheDay(all, 2, 9).name, 'Today’s race')
})
