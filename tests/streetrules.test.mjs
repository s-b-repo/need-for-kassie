// Rules of the street that had no test: cash drops, speed gates, the multiplier, jackpots, the hoot
// (streetFun.js), what a protest shouts (protest.js), and the kasi's own words (taal.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCashDrops, createSpeedBlitz, createStreetMultiplier, createJackpotTracker, escapeBonus, hootEffect, drifting, DROP_LIFE, DROP_STREAK_BONUS, DROP_MAX_CASH, BLITZ_MIN_KMH, BLITZ_MAX_KMH, BLITZ_MAX_CASH, BLITZ_LIFE, MULT_MAX, MULT_DECAY_SECONDS } from '../public/streetFun.js'
import { line, CHANTS, SHOUTS, HIT } from '../public/protest.js'
import { taal, readTaal, saveTaal, streetName, LEVELS, LEVEL_NAMES, GLOSSARY } from '../public/taal.js'

const road = (x, z) => ({ x, z, y: 0, h: 0 }), half = () => 0.5
const car = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, speed: 20, ...o })
const types = (n) => n.map((e) => e.type)

test('cash drops: they turn up, pay more in a row with a bonus every third, and a missed one ends the row', () => {
  const d = createCashDrops({ rng: half })
  let news = []
  for (let t = 0; t < 10 && !news.length; t++) news = d.frame(1, car(), { findRoad: road })
  assert.deepEqual(types(news), ['drop-spawn'])
  const paid = []
  for (let i = 0; i < 12; i++) {
    if (!d.active) d.spawnNow(car(), road)
    const [hit] = d.frame(0.1, car({ x: d.active.x, z: d.active.z }))
    assert.equal(hit.type, 'drop-hit')
    assert.equal(hit.bonus, (i + 1) % 3 ? 0 : DROP_STREAK_BONUS)
    assert.equal(hit.total, hit.cash + hit.bonus)
    paid.push(hit.cash)
  }
  assert.ok(paid[1] > paid[0] && Math.max(...paid) === DROP_MAX_CASH)
  assert.equal(d.totalCollected, 12)
  d.spawnNow(car(), road)
  assert.deepEqual(d.frame(0.1, car({ x: d.active.x, z: d.active.z, y: 9 })), [], 'not from the bridge above')
  assert.deepEqual(types(d.frame(DROP_LIFE + 1, car())), ['drop-expired'])
  assert.equal(d.streak, 0)
})

test('cash drops: held, far off, with no road, or with a bad step nothing goes wrong', () => {
  const d = createCashDrops({ rng: half })
  assert.equal(d.spawnNow(car(), () => null), null)
  assert.equal(d.spawnNow(null, road), null)
  d.spawnNow(car(), road)
  assert.deepEqual(d.frame(500, car(), { hold: true }), [])
  for (const dt of [0, -1, NaN]) assert.deepEqual(d.frame(dt, car()), [])
  assert.deepEqual(types(d.frame(0.1, car({ x: 9000 }))), ['drop-far'])
})

test('speed gates: fast enough clears it, too slow ends the row, and the target stays within reach', () => {
  const b = createSpeedBlitz({ rng: half })
  for (const speed of [0, 20, 50, 200]) { b.clear(); b.spawnNow(car({ speed }), road); assert.ok(b.active.targetKmh >= BLITZ_MIN_KMH && b.active.targetKmh <= BLITZ_MAX_KMH) }
  const through = (kmh, mult) => { b.clear(); b.spawnNow(car(), road); return b.frame(0.1, car({ x: b.active.x, z: b.active.z, speed: kmh / 3.6 }), { mult })[0] }
  const one = through(260, 1)
  assert.equal(one.type, 'blitz-clear')
  assert.equal(one.total, one.cash + one.bonus)
  const two = through(260, 99)
  assert.equal(two.mult, MULT_MAX, 'the multiplier has a top')
  for (let i = 0; i < 20; i++) assert.ok(through(260, 1).cash <= BLITZ_MAX_CASH)
  // The street is pocket money beside a race: the largest gate there can be is about one good win on the freeway.
  assert.equal(Math.max(...Array.from({ length: 9 }, () => through(400, 99).total)), 36000)
  assert.equal(through(40, 1).type, 'blitz-slow')
  assert.equal(b.streak, 0)
  b.clear(); b.spawnNow(car(), road)
  assert.deepEqual(types(b.frame(BLITZ_LIFE + 1, car())), ['blitz-expired'])
})

test('the multiplier climbs to its top, pays by it, and is lost once', () => {
  const m = createStreetMultiplier()
  const got = Array.from({ length: 8 }, () => m.hit('drop', 1000))
  assert.deepEqual(got.map((g) => g.mult), [1, 1.5, 2, 2.5, 3, 3, 3, 3])
  assert.equal(got[2].scaledCash, 2000)
  assert.equal(got[7].escalated, false)
  assert.equal(m.hit('odd', NaN).scaledCash, 0)
  assert.equal(m.tick(MULT_DECAY_SECONDS / 2), null)
  assert.ok(m.left > 0.4 && m.left < 0.6)
  assert.equal(m.tick(MULT_DECAY_SECONDS).type, 'mult-lost')
  assert.equal(m.tick(1), null)
  assert.deepEqual([m.mult, m.peak, m.status().active], [1, MULT_MAX, false])
})

test('jackpots: a long jump and a long slide pay, a hop does not, and one slide cannot be milked', () => {
  const run = (s, state) => { const j = createJackpotTracker(), out = []; for (let t = 0; t < s; t += 0.05) out.push(...j.frame(0.05, state)); out.push(...j.frame(0.05, car())); return out }
  assert.equal(run(0.4, car({ air: true })).length, 0)
  assert.ok(run(1.5, car({ air: true }))[0].cash > run(0.8, car({ air: true }))[0].cash)
  const slide = car({ slide: 9, speed: 25 })
  assert.ok(drifting(slide) && !drifting(car({ slide: 1 })) && !drifting({ ...slide, air: true }))
  assert.equal(run(1, slide).length, 0)
  assert.ok(run(60, slide).length <= 2)
  const j = createJackpotTracker()
  assert.equal(j.noteCloseCall(2), null)
  assert.ok(j.noteCloseCall(3).cash > 0)
  assert.equal(j.noteCloseCall(6), null, 'not twice in a breath')
})

test('getting away pays by the stars, more when clean, and never for nothing', () => {
  assert.equal(escapeBonus(0).cash, 0)
  for (let s = 1; s < 8; s++) assert.ok(escapeBonus(s + 1).cash > escapeBonus(s).cash)
  assert.ok(escapeBonus(4, { clean: true }).cash > escapeBonus(4, { clean: false }).cash)
  assert.equal(escapeBonus(99).stars, 8)
  assert.equal(escapeBonus(3, { mult: 500 }).mult, MULT_MAX)
})

test('the hoot moves what is right ahead and wakes racers, and nobody behind, beside or below', () => {
  const t = { n: 5, state: [0, 0, 0, 1, 0], x: [0, 0, 12, 0, 0], y: [0, 0, 0, 0, -6], z: [-15, 15, -15, -20, -10], h: [0, 0, 0, 0, 0], verge: [0, 0, 0, 0, 0], vergeSide: [0, 0, 0, 0, 0] }
  const racers = [{ kind: 'racer', x: 10, z: 10 }, { kind: 'racer', x: 500, z: 0 }, { kind: 'taxi', x: 0, z: 0 }]
  assert.deepEqual(hootEffect(car(), t, racers), { cleared: 1, challenged: 1 })
  assert.deepEqual(t.verge.map((v) => v > 0), [true, false, false, false, false])
  assert.ok(racers[0].challenged && racers[0].speed >= 28 && !racers[1].challenged)
  assert.deepEqual(hootEffect(null), { cleared: 0, challenged: 0 })
})

test('a protest: every line says what it means, calls are answered, and the mood picks the list', () => {
  for (const l of [...CHANTS, ...SHOUTS, ...HIT]) assert.ok(l.text && l.lang && (l.lang === 'English' || l.meaning || l.text.startsWith('Yoh')), l.text)
  const call = CHANTS.find((c) => c.reply)
  assert.deepEqual(line('chant', () => 0, call), { text: call.reply, lang: call.lang, answer: true })
  for (const [mood, list] of [['chant', CHANTS], ['shout', SHOUTS], ['hit', HIT], ['?', CHANTS]]) for (const r of [0, 0.5, 0.999999]) assert.ok(list.includes(line(mood, () => r)), mood)
})

test('taal: off changes nothing, numbers and names survive, and the setting is kept', () => {
  const say = 'Need R1 500 for Mags'
  assert.equal(taal(say, { level: 'off' }), say)
  assert.equal(taal(say, { level: 'some' }), say, 'instructions stay plain at a bit')
  const full = taal(say, { level: 'full' })
  assert.ok(full !== say && full.includes('R1 500') && full.includes('Mags'), full)
  for (const r of [0, 0.5, 0.999999]) assert.ok(taal('Hard landing', { level: 'some', random: () => r }).length > 5)
  assert.equal(taal(undefined, { level: 'full' }), undefined)
  assert.equal(taal('Nothing in the list says this', { level: 'full' }), 'Nothing in the list says this')
  const m = new Map(), box = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  assert.equal(readTaal(box), 'full')
  saveTaal('some', box); assert.equal(readTaal(box), 'some')
  saveTaal('shouting', box); assert.equal(readTaal(box), 'some')
  const broken = { getItem() { throw Error('blocked') }, setItem() { throw Error('full') } }
  saveTaal('off', broken); assert.equal(readTaal(broken), 'full')
  assert.ok(LEVELS.every((l) => LEVEL_NAMES[l]) && GLOSSARY.every((g) => g.length === 2 && g[0] && g[1]))
})

test('street names: the same id always has the same name, and ids that are close do not share one', () => {
  assert.equal(streetName('abc'), streetName('abc'))
  const all = new Set(Array.from({ length: 300 }, (_, i) => streetName('player-' + i)))
  assert.ok(all.size > 290, String(all.size))
  assert.match(streetName(undefined), /^\w+ \w+ \d\d$/)
})
