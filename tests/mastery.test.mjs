import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMastery, partsCut, levelAt, stepTo, ring, MASTERY_KEY, XP, PERKS, LEVELS, MOST, PARTS_MOST, PURSE_MOST } from '../public/mastery.js'
import { PERK_PARTS, PERK_NIGHT, PERK_CROWN, LADDER_KEY, captains } from '../public/ladder.js'
import { LEFT } from '../public/legacy.js'
import { createUpgrades } from '../public/upgrades.js'
import { spec, factory } from '../public/model.js'
import { memoryStorage } from '../public/accounts.js'

const clockless = (storage, at = { t: 0 }) => createMastery(storage, { now: () => at.t })

test('every level costs more than the one before, and the last one is some hours of driving away', () => {
  for (let l = 2; l <= LEVELS; l++) assert.ok(stepTo(l) > stepTo(l - 1))
  assert.equal(levelAt(0), 0)
  assert.equal(levelAt(stepTo(1)), 1)
  assert.equal(levelAt(stepTo(1) - 1), 0)
  assert.equal(levelAt(MOST), LEVELS)
  assert.ok(MOST > 9000 && MOST < 13000, MOST)
})

test('kilometres, races, stars, takedowns and deliveries each count, for the car they were done in', () => {
  const m = clockless(memoryStorage())
  m.drive(0, 1000); assert.equal(m.of(0).xp, XP.km)
  m.race(0, true, 3, 'Won: Jozi Gold'); assert.equal(m.of(0).xp, XP.km + XP.race + XP.win)
  m.race(0, false); m.star(0, 2); m.takedown(0); m.delivery(0)
  const o = m.of(0)
  assert.equal(o.xp, XP.km + 2 * XP.race + XP.win + 2 * XP.star + XP.takedown + XP.delivery)
  assert.deepEqual([o.races, o.wins, o.km, o.log], [2, 1, 1, [{ day: 3, text: 'Won: Jozi Gold' }]])
  assert.equal(m.of(1).xp, 0)
  assert.deepEqual(m.drive(0, 0), [])
  assert.deepEqual(m.drive(0, NaN), [])
  assert.deepEqual(m.drive(99, 5000), [])
})

test('levels are told once each, and it stops at the last', () => {
  const m = clockless(memoryStorage()), told = []
  for (let i = 0; i < 3000; i++) told.push(...m.drive(2, 1000))
  assert.deepEqual(told, Array.from({ length: LEVELS }, (_, i) => i + 1))
  const o = m.of(2)
  assert.deepEqual([o.level, o.next, o.share], [LEVELS, 0, 1])
  assert.equal(Math.round(o.km), 3000)
})

test('the perks open at 4, 8, 12, 16 and 20, and none of them makes a car faster', () => {
  assert.deepEqual(PERKS.map((p) => p.level), [4, 8, 12, 16, 20])
  const s = memoryStorage(), m = clockless(s)
  assert.deepEqual(m.knack(0), { grip: 1, duration: 1, harm: 1 })
  m.drive(0, 1e9)
  assert.deepEqual(m.knack(0), { grip: 1.02, duration: 1.05, harm: 0.85 })
  assert.ok(!('top' in m.knack(0)) && !('acc' in m.knack(0)))
  assert.ok(spec(factory[0]).grip * 1.02 < spec({ ...factory[0], tyres: 1 }).grip, 'less than a set of tyres')
})

test('it is written now and then, at a level and when told to; a round trip keeps all of it', () => {
  const at = { t: 0 }, s = memoryStorage(), m = clockless(s, at)
  m.drive(4, 100)
  assert.equal(m.save(), false, 'not at every step')
  at.t = 40
  assert.equal(m.save(), true)
  assert.equal(m.save(true), false, 'nothing new')
  m.name(4, '  <Mamba>  '); m.fast(4, 231.4); m.save(true)
  const o = clockless(s).of(4)
  assert.deepEqual([o.name, o.top, o.km], ['Mamba', 231, 0.1])
})

test('a damaged save starts afresh, and nothing in it can go over the top', () => {
  for (const bad of ['{', '[]', '{"cars":7}', '{"cars":{"0":[1]}}', '{"cars":{"0":{"xp":"x","log":"y"}}}']) {
    const s = memoryStorage()
    s.setItem(MASTERY_KEY, bad)
    assert.equal(createMastery(s).of(0).level, 0, bad)
  }
  const s = memoryStorage()
  s.setItem(MASTERY_KEY, '{"cars":{"0":{"xp":1e99,"m":-5}}}')
  assert.deepEqual([createMastery(s).of(0).level, createMastery(s).of(0).km], [LEVELS, 0])
  assert.match(ring(createMastery(s).of(0)), /Level 20/)
})

test('its parts are cheaper from level 4, for that car only, and never more than a fifth with the captains', () => {
  const s = memoryStorage(), shop = createUpgrades(s), full = shop.cost(0, 'stage', 1)
  createMastery(s).drive(0, 1e9)
  assert.equal(partsCut(s, 0), 0.1)
  assert.ok(Math.abs(shop.cost(0, 'stage', 1) - full * 0.9) <= 25)
  assert.equal(partsCut(s, 1), 0)
  s.setItem(LADDER_KEY, JSON.stringify({ beaten: Object.fromEntries(captains.map((c) => [c.id, 1])) }))
  assert.ok(shop.cost(0, 'stage', 1) >= full * (1 - PARTS_MOST) - 25)
  assert.ok(1 - PERK_PARTS * 0.9 <= PARTS_MOST)
})

test('every perk there is on one race purse stays under the cap it says', () => {
  assert.ok(1.1 * PERK_NIGHT * PERK_CROWN * (1 + LEFT.purse) * (1 + PERKS.at(-1).by) <= PURSE_MOST)
})
