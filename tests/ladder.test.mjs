// The Street Ladder (public/ladder.js): who may pass whom, the captains, the grudges, and the sixteen themselves.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createLadder, perks, PEOPLE, PERKS, captains, person, nameOf, buildOf, drivesAs, stakeAt, LADDER_KEY, LAST, YOU, PLACES, ANGRY, FRIEND, CALL_EVERY, CALL_STANDS } from '../public/ladder.js'
import { valid, drivable, vehicles } from '../public/model.js'
import { CREWS } from '../public/rivals.js'
import { cast } from '../public/saga.js'
import { sprints } from '../public/sprints.js'
import { lineUp } from '../public/racefield.js'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
const beat = (...ids) => ({ met: ids.map((id) => ({ id, beaten: true })) })
const lines = (l) => l.list().map((e) => e.id)

test('sixteen people, each with a car, a crew, a course of their own and something to say', () => {
  assert.equal(PEOPLE.length, 16)
  assert.deepEqual(PEOPLE.map((p) => p.rank), Array.from({ length: 16 }, (_, i) => 16 - i))
  for (const key of ['id', 'first', 'nick']) assert.equal(new Set(PEOPLE.map((p) => p[key])).size, 16, key)
  const courses = [...sprints.map((s) => s.id), 'western-bypass'], places = new Set(JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url))).places.map((q) => q[0]))
  for (const p of PEOPLE) {
    for (const town of [true, false]) {
      const b = buildOf(p, town)
      assert.ok(valid(b) && drivable.includes(b.vehicle), p.first)
      assert.equal(b.armour, 0)
    }
    assert.ok(p.crew === null || CREWS.some((c) => c.name === p.crew), p.first + ' ' + p.crew)
    assert.ok(courses.includes(p.home), p.first + ' ' + p.home)
    assert.ok(places.has(p.at ?? p.from), p.first + ' lives on the map')
    for (const v of Object.values(p.traits)) assert.ok(v >= 0 && v <= 1, p.first)
    for (const k of ['hello', 'dare', 'win', 'lose', 'wreck', 'friend', 'angry']) assert.ok(p.says[k]?.length > 5 && p.says[k].length < 110 && !p.says[k].endsWith('.'), p.first + ' ' + k)
    for (const [k, t] of Object.entries(p.again)) assert.ok(p.says[k] && t !== p.says[k] && t.length > 5 && t.length < 110 && !t.endsWith('.'), p.first + ' again ' + k)
    assert.equal('lose' in p.again, !p.captain, 'what a captain leaves behind is said when it is lost')
    assert.ok(p.line.length < 70 && !p.line.endsWith('.') && p.about.length < 150 && p.about.endsWith('.'), p.first)
  }
  // The better the place, the closer to the limit.
  for (let i = 1; i < 16; i++) assert.ok(PEOPLE[i].skill >= PEOPLE[i - 1].skill, PEOPLE[i].first)
})

test('nobody says the same thing twice running', () => {
  const l = createLadder(store()), { says, again } = person('jaco')
  assert.equal(l.say('jaco', 'dare'), says.dare)
  l.raced({ met: [{ id: 'jaco', beaten: false }] })
  assert.deepEqual(['dare', 'win', 'lose', 'wreck'].map((k) => l.say('jaco', k)), [again.dare, says.win, says.lose, says.wreck])
  l.raced(beat('jaco'))
  assert.deepEqual(['dare', 'win', 'lose', 'wreck'].map((k) => l.say('jaco', k)), [says.dare, again.win, again.lose, says.wreck])
  l.raced({ met: [{ id: 'bongani', beaten: false }] })
  l.duel('bongani', true, { kind: 'captain' })
  assert.equal(l.say('bongani', 'lose'), person('bongani').says.lose)
  assert.equal(l.say('nobody', 'win'), '')
})

test('none of them is somebody of the story', () => {
  const story = new Set(Object.keys(cast).flatMap((n) => n.split(' ')).map((n) => n.toLowerCase()))
  for (const n of ['lerato', 'thandi', 'zee', 'chrome', 'fuse', 'zakes', 'koos', 'mavis', 'kassie', 'sbu', 'gogo']) story.add(n)
  for (const p of PEOPLE) for (const n of [p.first, ...p.nick.split(' ')]) assert.ok(!story.has(n.toLowerCase()), n)
})

test('six captains, whose stakes rise with the place', () => {
  assert.deepEqual(captains.map((p) => p.stake), [5000, 10000, 20000, 35000, 60000, 150000])
  assert.deepEqual(captains.map((p) => p.rank), [12, 9, 6, 4, 2, 1])
  assert.equal(new Set(captains.map((p) => p.perk)).size, 6)
  for (const p of captains) assert.ok(PERKS[p.perk], p.perk)
  assert.equal(stakeAt(17), 1000)
  assert.equal(stakeAt(1), 10000)
})

test('he starts at the bottom; a win moves him to the place of the best he beat, by three at most', () => {
  const l = createLadder(store())
  assert.equal(l.rank, LAST)
  assert.equal(l.above.id, 'karabo')
  let r = l.raced(beat('jaco'))
  assert.deepEqual([r.from, r.to], [17, 15])
  assert.deepEqual(r.passed.map((p) => p.id), ['karabo', 'jaco'])
  const m = createLadder(store())
  r = m.raced(beat('ruan'))
  assert.equal(r.to, 17 - PLACES)
  assert.deepEqual(['tumi', 'jaco', 'karabo'].map(m.rankOf), [15, 16, 17], 'those he passed go down one')
  // Losing costs nothing, and beating somebody from below is worth nothing.
  r = m.raced({ met: [{ id: 'musa', beaten: false }, { id: 'karabo', beaten: true }] })
  assert.equal(r.to, 14)
  assert.deepEqual([m.entry('karabo').won, m.entry('karabo').lost, m.entry('musa').won, m.entry('musa').lost], [1, 0, 0, 1])
})

test('nobody gets past a captain he has not beaten one to one', () => {
  const l = createLadder(store())
  l.raced(beat('bongani', 'naledi', 'ayesha'))
  assert.equal(l.rank, 14)
  let r = l.raced(beat('bongani', 'naledi', 'ayesha'))
  assert.equal(l.rank, 13)
  assert.equal(r.wall.id, 'bongani')
  assert.equal(l.wall.id, 'bongani')
  for (let i = 0; i < 5; i++) l.raced(beat('bongani', 'ayesha'))
  assert.equal(l.rank, 13, 'however often')
  assert.equal(l.perk('hoot'), false)
  r = l.duel('bongani', false, { kind: 'captain' })
  assert.equal(l.rank, 13)
  assert.equal(r.opened, null)
  r = l.duel('bongani', true, { kind: 'captain' })
  assert.equal(r.opened.id, 'bongani')
  assert.equal(r.to, 12)
  assert.equal(l.perk('hoot'), true)
  assert.equal(l.wall, null)
  // A captain further up cannot be bought out of turn.
  assert.equal(l.duel('mpho', true, { kind: 'captain' }).opened, null)
  assert.equal(l.perk('paint'), false)
})

test('the whole way up: twelve wins at the least', () => {
  const s = store(), l = createLadder(s)
  let races = 0
  while (l.rank > 1 && races < 100) {
    races++
    if (l.wall) l.duel(l.wall.id, true, { kind: 'captain' })
    else l.raced({ met: l.list().filter((e) => e.rank < l.rank).map((e) => ({ id: e.id, beaten: true })) })
  }
  assert.equal(l.rank, 1)
  assert.equal(races, 12)
  assert.equal(l.above, null)
  assert.deepEqual([...perks(s)].sort(), Object.keys(PERKS).sort())
  assert.equal(l.field(3)[0].rank, 2, 'at the top the race is against the next below')
  assert.equal(new Set(lines(l)).size, LAST)
})

test('a grudge: up with wrecks and defeats, down with close clean races, never past five', () => {
  const l = createLadder(store()), g = (id) => l.entry(id).grudge
  l.raced({ met: [{ id: 'jaco', beaten: true, wrecked: true }] })
  assert.equal(g('jaco'), 2)
  l.raced({ met: [{ id: 'jaco', beaten: true }] })
  assert.equal(g('jaco'), 3)
  assert.equal(l.entry('jaco').mood, 'angry')
  assert.ok(l.rival('jaco').habits.block > drivesAs(person('jaco')).block || drivesAs(person('jaco')).block > 0.9)
  for (let i = 0; i < 9; i++) l.raced({ met: [{ id: 'jaco', beaten: true, wrecked: true }] })
  assert.equal(g('jaco'), 5)
  l.raced({ met: [{ id: 'jaco', beaten: false }] })
  assert.equal(g('jaco'), 4, 'winning cools them down')
  for (let i = 0; i < 20; i++) l.raced({ met: [{ id: 'tumi', beaten: i % 2 === 0, close: true, clean: true }] })
  assert.equal(g('tumi'), -5)
  assert.equal(l.entry('tumi').mood, 'friend')
  assert.equal(l.rival('tumi').habits.block, 0)
  assert.ok(ANGRY === 3 && FRIEND === -3)
})

test('a field: always the one right above, his part of the ladder, the same for the same seed', () => {
  const l = createLadder(store())
  l.raced(beat('tumi'))
  const seen = new Set()
  for (let seed = 1; seed < 60; seed++) for (const n of [3, 5]) {
    const f = l.field(n, { seed })
    assert.equal(f.length, n)
    assert.equal(new Set(f.map((r) => r.id)).size, n)
    assert.ok(f.some((r) => r.rank === l.rank - 1), 'the next above')
    for (const r of f) { assert.ok(r.rank >= l.rank - 5 && r.rank <= l.rank + 3, r.rank + ' for ' + l.rank); seen.add(r.id) }
    assert.deepEqual(f, l.field(n, { seed }))
    assert.deepEqual(f.map((r) => r.rank), f.map((r) => r.rank).sort((a, b) => a - b))
  }
  assert.ok(seen.size >= 7, 'not the same faces every time: ' + seen.size)
  assert.equal(l.field(16, { seed: 3 }).length, 16)
  // As lineUp() takes them.
  const racers = lineUp(l.field(3, { seed: 2 }), { line: { len: 100 }, slots: [[30, 0], [20, 0], [10, 0]], town: true, tune: () => ({ top: 60, acc: 8, brake: 9, grip: 1 }), random: () => 0.5 })
  for (const r of racers) assert.ok(r.skill > 0 && r.pace > 0.8 && r.pace < 1.05 && r.rival.name.includes('"'), r.rival.name)
})

test('habits follow the hour, the rain and the dark', () => {
  const at = (id, how) => drivesAs(person(id), how)
  assert.ok(at('naledi', { night: 1 }).pace > at('naledi', { night: 0 }).pace + 0.03)
  assert.ok(at('themba', { dark: true }).pace > at('themba', {}).pace)
  assert.ok(at('ruan', { wet: 1 }).corner < at('ruan', {}).corner)
  assert.ok(at('priya', { wet: 1 }).corner > at('priya', {}).corner)
  assert.ok(at('karabo').late < 5.5 && at('ruan').late > 7.5, 'who brakes early, who brakes late')
})

test('a call: from right below for the place, sooner from somebody with a grudge, and not every minute', () => {
  let t = 0
  const l = createLadder(store(), { played: () => t, random: () => 0 })
  assert.equal(l.call(), null, 'not in the first minutes')
  t = CALL_EVERY + 1
  assert.equal(l.call(), null, 'nobody is below the last')
  l.raced(beat('karabo'))
  const c = l.call()
  assert.deepEqual([c.person.id, c.kind, c.stake], ['karabo', 'place', 1000])
  assert.equal(l.call(t + 9999), null, 'one at a time')
  assert.equal(l.late(), false)
  const d = l.drop()
  assert.deepEqual([d.person.id, d.lost, d.rank], ['karabo', true, 17], 'turned down, and the place is gone')
  assert.equal(l.rank, 17)
  assert.equal(l.call(), null, 'and nothing for a while')
  t += CALL_EVERY + 1
  l.raced(beat('karabo'))
  l.feel('tumi', 5)
  const g = l.call()
  assert.deepEqual([g.person.id, g.kind], ['tumi', 'grudge'])
  t += CALL_STANDS + 1
  assert.equal(l.late(), true)
  assert.equal(l.drop().lost, false, 'a grudge does not cost the place')
  assert.equal(l.rank, 16)
  // Raced and lost: the place goes. Raced and won: it stays.
  t += CALL_EVERY + 1
  l.feel('tumi', -9)
  assert.equal(l.call().kind, 'place')
  const lost = l.duel('karabo', false, { kind: 'place' })
  assert.equal(lost.lostPlace, true)
  assert.equal(l.rank, 17)
  assert.equal(l.open, null)
})

test('a duel is worth one place, and no way round a captain', () => {
  const l = createLadder(store())
  assert.equal(l.duel('musa', true).to, 16)
  l.raced(beat('musa')); l.raced(beat('musa'))
  assert.equal(l.rank, 13)
  assert.equal(l.duel('bongani', true).to, 13, 'not without the stake')
})

test('street duels: counted apart, the last three remembered, and after three wins the logbooks', () => {
  const m = store(), l = createLadder(m)
  assert.deepEqual([l.street('jaco'), l.form, l.slip('jaco')], [{ won: 0, lost: 0 }, [], null])
  l.raced(beat('jaco'))
  assert.deepEqual(l.street('jaco'), { won: 0, lost: 0 }, 'a race is not a duel')
  for (const won of [true, false, true]) l.duel('jaco', won, { kind: 'street' })
  assert.deepEqual([l.street('jaco'), l.form], [{ won: 2, lost: 1 }, [true, false, true]])
  assert.equal(l.slip('jaco'), null)
  l.duel('jaco', true, { kind: 'street' })
  assert.deepEqual(l.form, [false, true, true])
  assert.deepEqual(l.slip('jaco'), { stake: 19000, vehicle: 3 }, 'half of what the car costs')
  assert.deepEqual(l.slip('jaco', (v) => v === 3), { stake: 19000, vehicle: null }, 'he has one: for money')
  l.duel('jaco', false, { kind: 'slip' })
  assert.ok(l.slip('jaco'), 'lost: it can be tried again')
  const again = createLadder(m)
  assert.deepEqual([again.street('jaco'), again.form, again.slip('jaco')?.stake], [{ won: 3, lost: 2 }, [true, true, false], 19000])
  again.duel('jaco', true, { kind: 'slip' })
  assert.equal(again.slip('jaco'), null, 'once')
  assert.equal(createLadder(m).slip('jaco'), null)
  // Nobody signs away a car worth more than a flat; the stakes stay within reach.
  for (const p of PEOPLE) {
    const s = createLadder(store({ [LADDER_KEY]: JSON.stringify({ street: { [p.id]: [3, 0, 0] } }) })).slip(p.id)
    assert.ok(s.stake >= 1500 && s.stake <= 60000 && s.stake % 500 === 0, p.first + ' ' + s.stake)
    assert.equal(s.vehicle === null, [0, 4, 12, 20].includes(p.car.vehicle), p.first)
  }
})

test('the same storage gives the same ladder, a damaged one a new one', () => {
  const s = store(), l = createLadder(s, { day: () => 4 })
  l.raced(beat('musa')); l.raced(beat('musa'))
  l.duel('bongani', true, { kind: 'captain' })
  l.hold('lindiwe', 10000)
  const again = createLadder(s)
  assert.deepEqual(lines(again), lines(l))
  assert.deepEqual(again.told, l.told)
  assert.equal(again.perk('hoot'), true)
  assert.deepEqual(again.release(), { id: 'lindiwe', stake: 10000 })
  assert.equal(createLadder(s).held, null)
  for (const bad of ['', '{', '[]', '7', 'null', '{"order":7}', '{"order":["you"]}', JSON.stringify({ order: [...lines(l).slice(1), 'karabo'] }), '{"rec":{"karabo":["x",null,{}]},"beaten":[1],"open":{"id":"x"},"told":[1,{"text":4}]}']) {
    const f = createLadder(store({ [LADDER_KEY]: bad }))
    assert.equal(f.rank, LAST, bad)
    assert.equal(f.list().length, LAST)
    assert.equal(f.above.id, 'karabo')
    assert.equal(f.open, null)
  }
  // Above a captain he has not beaten: put back under him.
  const cheat = [YOU, ...PEOPLE.map((p) => p.id).reverse()]
  assert.equal(createLadder(store({ [LADDER_KEY]: JSON.stringify({ order: cheat }) })).rank, 13)
  // Storage that throws does not stop the game.
  const broken = createLadder({ getItem() { throw Error('no') }, setItem() { throw Error('no') } })
  assert.equal(broken.raced(beat('karabo')).to, 16)
})

test('its save is one the accounts carry along', () => {
  assert.ok(readFileSync(new URL('../public/accounts.js', import.meta.url), 'utf8').includes("'" + LADDER_KEY + "'"))
})
