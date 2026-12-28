// The ledgers of the open world: what was done (deeds.js), the money (money.js) and what places are called
// (places.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDeeds, dateId, weekId, DEEDS_KEY, NAMES, TOLD } from '../public/deeds.js'
import { createMoney, sourceOf, costOf, CONTRACTS, SOURCES, COSTS, CLEAN, FORCED, CALL, WASH, MONEY_KEY } from '../public/money.js'
import { createWallet } from '../public/career.js'
import { spoken } from '../public/places.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, writes: 0, getItem: (k) => data.get(k) ?? null, setItem(k, v) { this.writes++; data.set(k, String(v)) } } }

test('deeds are counted for the run, the day, the week and life, each on its own calendar', () => {
  let day = 3, date = new Date(2026, 11, 25)
  const s = store(), make = () => createDeeds(s, { day: () => day, today: () => date }), d = make()
  d.add('escaped'); d.add('escaped'); d.add('km', 1.5); d.top('speed', 180); d.top('speed', 150); d.low('sprint-1', 61.2); d.low('sprint-1', 70)
  assert.equal(d.count('escaped'), 2); assert.equal(d.count('escaped', 'run'), 2)
  assert.equal(d.best('speed'), 180); assert.equal(d.least('sprint-1', 'today'), 61.2)
  assert.equal(d.least('never'), Infinity); assert.equal(d.count('never', 'week'), 0); assert.equal(d.count('escaped', 'no such span'), 0)
  d.save()
  const e = make()
  assert.equal(e.count('escaped', 'run'), 0, 'a new run')
  assert.equal(e.count('escaped', 'day'), 2)
  day = 4
  assert.equal(e.count('escaped', 'day'), 0); assert.equal(e.count('escaped', 'today'), 2, 'the player’s day is still the same')
  date = new Date(2026, 11, 26); assert.equal(e.count('escaped', 'today'), 0); assert.equal(e.count('escaped', 'week'), 2)
  date = new Date(2026, 11, 28); assert.equal(e.count('escaped', 'week'), 0, 'Monday'); assert.equal(e.count('escaped'), 2)
})

test('weeks are named after their Monday, over the end of a year too', () => {
  assert.equal(dateId(new Date(2026, 0, 5)), '2026-01-05')
  assert.equal(weekId(new Date(2026, 11, 25)), '2026-12-21')
  assert.equal(weekId(new Date(2026, 11, 27)), '2026-12-21', 'Sunday belongs to the week before')
  assert.equal(weekId(new Date(2027, 0, 1)), '2026-12-28')
})

test('deeds: who listens hears, tales are kept with their day, and a damaged save is no trouble', () => {
  const s = store(), d = createDeeds(s, { day: () => 9 }), heard = []
  const stop = d.on((name, n) => heard.push(name + n))
  d.add('gate', 2); stop(); d.add('gate', 5)
  assert.deepEqual(heard, ['gate2'])
  for (let k = 0; k < TOLD + 5; k++) d.tell('heist', { n: k, place: 'Benoni' })
  assert.equal(d.told.length, TOLD); assert.deepEqual(d.told.at(-1), { n: TOLD + 4, place: 'Benoni', type: 'heist', day: 9 })
  d.tick(30); assert.equal(s.writes, 1); d.tick(30); assert.equal(s.writes, 1, 'nothing new, nothing written')
  for (const bad of ['', '[]', '{"spans":[]}', '{"spans":{"life":{"n":{"x":"9","y":null,"__proto__":{"z":1}}}},"told":[1,{"type":2}]}']) {
    const e = createDeeds(store({ [DEEDS_KEY]: bad }))
    e.add('x'); assert.equal(e.count('x'), 1, bad); assert.equal(e.told.length, 0)
  }
  const many = createDeeds()
  for (let k = 0; k < NAMES + 50; k++) many.add('n' + k)
  assert.equal(many.count('n0'), 1); assert.equal(many.count('n' + (NAMES + 10)), 0, 'a runaway name does not fill the storage')
  many.add('toString'); many.add('', 1); many.add('nan', NaN); assert.equal(many.count('constructor'), 0)
})

test('every way money comes and goes lands on one line of the book', () => {
  const into = { 'Rank run': 'taxi', 'Fare  ·  Soweto to Bree': 'taxi', 'Hustle banked  ·  Drift king': 'street', 'Dare won  ·  Wrong side': 'street', 'Stash drop ×3 hot streak': 'street',
    'Minister dossier · Cabinet': 'contracts', 'KSS tip line  ·  a shebeen': 'duty', 'Story · The Soweto job': 'story', '2nd of 6  ·  Louis Botha  1:12': 'races', 'Simmonds Dash': 'races',
    'Street duel passed': 'races', 'Kluis van': 'crews', 'Ghost Plates  •  Runner': 'crews', 'Ad board 3 of 60': 'street', 'Something new': 'other' }
  for (const [label, k] of Object.entries(into)) assert.equal(sourceOf(label), k, label)
  const out = { 'KSS fine': 'fines', 'Court fine': 'fines', 'KSS cooldrink': 'bribes', 'Smash-and-grab': 'stolen', Carjacked: 'stolen', 'Vehicle recovery': 'repairs', 'Back-street fix': 'repairs',
    'Shisanyama & kota': 'food', 'Car 12': 'cars', 'Dare stake': 'stakes', 'Tip at the stage': 'food', 'Car wash': 'parts', Unheard: 'other' }
  for (const [label, k] of Object.entries(out)) assert.equal(costOf(label), k, label)
  const b = createMoney(store())
  b.note(500, 'Rank run'); b.note(-100, 'KSS fine'); b.note(70, 'anything', 'taxi'); b.note(-20, 'anything', 'fuel'); b.note(9, 'x', 'no such'); b.note(0, 'x'); b.note(NaN, 'x')
  assert.deepEqual(b.by('run'), { taxi: 570, other: 9 }); assert.deepEqual(b.out(), { fines: 100, fuel: 20 })
  for (const k of Object.values(into)) assert.ok(SOURCES[k]); for (const k of Object.values(out)) assert.ok(COSTS[k])
})

test('the three contracts are earned: a street name, motorcades, and a rest after each', () => {
  let played = 1000
  const s = store(), b = createMoney(s, { played: () => played })
  assert.equal(b.contract('taxi', { level: 0 }), null)
  assert.deepEqual(b.contract('deputy-hit', { level: 0 }), { open: false, needs: ['the street name Wanted', '3 more motorcades broken'], wait: 0 })
  b.convoy(); b.convoy()
  assert.deepEqual(b.contract('deputy-hit', { level: 3 }).needs, ['1 more motorcade broken'])
  b.convoy()
  assert.ok(b.contract('deputy-hit', { level: 3 }).open && !b.contract('deputy-hit', { level: 2 }).open && !b.contract('senate-hit', { level: 5 }).open)
  assert.deepEqual(b.won('deputy-hit', 2500000), { clean: 250000, hot: 2250000 })
  assert.equal(b.hot, 2250000)
  const shut = b.contract('deputy-hit', { level: 3 })
  assert.ok(!shut.open && !shut.needs.length && shut.wait === CONTRACTS['deputy-hit'].rest)
  // It is played time, kept in the save: a reload does not open it.
  const c = createMoney(s, { played: () => played })
  assert.equal(c.contract('deputy-hit', { level: 3 }).wait, CONTRACTS['deputy-hit'].rest)
  played += CONTRACTS['deputy-hit'].rest
  assert.ok(c.contract('deputy-hit', { level: 3 }).open)
  assert.deepEqual(c.won('taxi', 640), { clean: 640, hot: 0 })
  assert.equal(c.convoys, 3)
  // The names in the book are those of the street, and the contracts are on the job board.
  for (const id in CONTRACTS) assert.ok(readFileSync(new URL('../public/reputation.js', import.meta.url), 'utf8').includes("'" + CONTRACTS[id].name + "'"), CONTRACTS[id].name)
  for (const id in CONTRACTS) assert.ok(readFileSync(new URL('../public/world.js', import.meta.url), 'utf8').includes("id: '" + id + "'"), id)
  assert.ok(CLEAN > 0 && CLEAN < 1)
})

test('hot money buys what hot money buys, is washed so much a day, and washing never makes money', () => {
  let day = 1
  const s = store(), b = createMoney(s, { day: () => day }), wallet = createWallet(store())
  assert.ok(!b.spend(1)); assert.equal(b.washable(), 0); assert.ok(!b.wash(100).ok)
  b.heat(300000); b.heat(-5); b.heat(NaN)
  assert.equal(b.hot, 300000)
  assert.ok(b.pay(100000, wallet, 'A front')); assert.equal(b.hot, 200000); assert.equal(wallet.cash, 40)
  assert.ok(b.pay(200030, wallet, 'A front')); assert.deepEqual([b.hot, wallet.cash], [0, 10], 'hot money first, the wallet for the rest')
  assert.ok(!b.pay(11, wallet, 'A front')); assert.equal(wallet.cash, 10)
  b.heat(1000000)
  const w = b.wash(1e9)
  assert.deepEqual([w.ok, w.gross, w.net + w.fee, w.left], [true, WASH.day, WASH.day, 0])
  assert.equal(w.net, Math.floor(WASH.day * (1 - WASH.fee)))
  assert.ok(!b.wash(1).ok); assert.ok(!createMoney(s, { day: () => day }).wash(1).ok, 'nor after a reload')
  day++
  const v = b.wash(1000, { fee: 0.02, day: 5e6 })
  assert.deepEqual([v.gross, v.net], [1000, 980]); assert.equal(v.left, 749000, 'all that is left of the hot money')
  assert.equal(b.wash(7, { fee: 0.5 }).net, 3)
})

test('called up from the menu: a convoy pays no more than the Cabinet one, and drops keep their distance', () => {
  let played = 50
  const s = store(), b = createMoney(s, { played: () => played })
  assert.equal(b.forced(25000000), FORCED); assert.equal(b.forced(6500), 6500)
  assert.equal(b.drop(), 0); b.dropped(); assert.equal(b.drop(), CALL)
  assert.equal(createMoney(s, { played: () => played }).drop(), CALL)
  played += CALL; assert.equal(b.drop(), 0)
  for (const bad of ['', '[]', '{"hot":-5,"by":{"taxi":"a"},"next":4,"washed":9,"convoys":1e99}']) { const c = createMoney(store({ [MONEY_KEY]: bad })); assert.equal(c.hot, 0, bad); assert.deepEqual(c.by(), {}); assert.equal(c.washable(), 0) }
})

test('places are called what people call them, and no company is named', () => {
  const said = (n, k = 'rank', s = 'Benoni') => spoken(n, k, s)
  assert.equal(said('Rosebank Taxi Rank'), 'Rosebank taxi rank')
  assert.equal(said('Killarney Taxi Rank - JR069'), 'Killarney taxi rank')
  assert.equal(said('Taxi Rank ER011'), 'the rank in Benoni')
  assert.equal(said('Minibus taxi rank'), 'the rank in Benoni')
  assert.equal(said('Bus to Maseru directly (R390, as of Sept 2026)'), 'the rank in Benoni')
  assert.equal(said('Taxi to Hatfield', 'rank', ''), null)
  assert.equal(said('Parktown (T1, C4, C5)'), 'Parktown rank')
  assert.equal(said('Danville taxi'), 'Danville rank')
  assert.equal(said('Gautrain Rosebank Bus Terminus'), 'Rosebank bus terminus')
  assert.equal(said('Gautrain Bus'), 'the rank in Benoni')
  assert.equal(said('Dube', 'station'), 'Dube station'); assert.equal(said('Ellis Park Station', 'station'), 'Ellis Park station')
  assert.equal(said('Carlton Centre', 'mall'), 'Carlton Centre'); assert.equal(said('cal', 'mall'), 'the mall in Benoni'); assert.equal(said('Sign-A-Rama', 'mall'), 'the mall in Benoni')
  assert.equal(said('Soweto', 'town'), 'Soweto'); assert.equal(said('', 'town'), null)
  // Every point of the map, as it is.
  const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url), 'utf8'))
  let bare = 0
  for (const [name, kind] of map.pois) {
    if (!['rank', 'station', 'mall'].includes(kind)) continue
    const s = spoken(name, kind, 'Benoni')
    assert.ok(s && s.length > 5 && s.length < 60, name)
    assert.doesNotMatch(s, /gautrain|putco|autopax|rea vaya|metrobus|\(|\)|\d/i, name)
    if (s.startsWith('the ')) bare++
  }
  assert.ok(bare < 40, bare + ' without a name of their own')
})
