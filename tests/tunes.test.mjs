import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTunes, TUNES_KEY, KINDS, SLOTS, cleanName } from '../public/tunes.js'
import { createUpgrades } from '../public/upgrades.js'
import { factory, drivable, parts, valid } from '../public/model.js'
import { memoryStorage } from '../public/accounts.js'

test('a set-up and a look come back as they were kept, for every car, after a reload', () => {
  const storage = memoryStorage()
  for (const v of drivable) {
    const tunes = createTunes(storage)
    const fast = { ...factory[v], engine: 2, tyres: 1, gears: 2, brakes: 1, paint: 3, glow: 2 }
    tunes.keep('setup', v, 1, fast)
    tunes.keep('look', v, 2, fast, { name: 'Sunday', extra: { glowMode: 'pulse', prov: 'ZN', text: 'kx 24 ft' } })
    const again = createTunes(storage), set = again.fit('setup', v, 1, factory[v]), look = again.fit('look', v, 2, factory[v])
    assert.ok(valid(set.build), 'car ' + v)
    for (const k of KINDS.setup.parts) assert.equal(set.build[k] ?? 0, fast[k] ?? 0, v + ' ' + k)
    assert.equal(set.build.paint, factory[v].paint, 'a set-up leaves the paint alone')
    for (const k of KINDS.look.parts) assert.equal(look.build[k] ?? 0, fast[k] ?? 0, v + ' ' + k)
    assert.equal(look.build.engine, factory[v].engine, 'a look leaves the engine alone')
    assert.equal(again.list('setup', v)[1].name, 'Freeway')
    assert.equal(again.list('look', v)[2].name, 'Sunday')
    assert.equal(again.now('setup', v, set.build), 1)
    assert.equal(again.now('setup', v, { ...set.build, tyres: 2 }), -1)
    assert.equal(again.list('setup', v)[0], null)
    assert.deepEqual(look.extra, { glowMode: 'pulse', prov: 'ZN', text: 'KX 24 FT' })
  }
})

test('a part the car does not own stays off, and is named; nothing is bought', () => {
  const storage = memoryStorage(), tunes = createTunes(storage), shop = createUpgrades(storage)
  tunes.keep('setup', 0, 0, { ...factory[0], stage: 2, turbo: 1, tyres: 1 })
  shop.adopt({ ...factory[0], tyres: 1 })
  const r = tunes.fit('setup', 0, 0, factory[0], { owns: (part, level) => shop.owns(0, part, level) })
  assert.equal(r.build.tyres, 1)
  assert.equal(r.build.stage ?? 0, 0)
  assert.deepEqual(r.missing, [{ part: 'stage', level: 2 }, { part: 'turbo', level: 1 }])
  assert.ok(r.changed)
  assert.ok(!shop.owns(0, 'stage', 2))
})

test('the build handed in is not touched, and fitting what is on already changes nothing', () => {
  const tunes = createTunes(memoryStorage()), b = Object.freeze({ ...factory[4] })
  tunes.keep('setup', 4, 0, b)
  assert.equal(tunes.fit('setup', 4, 0, b).changed, false)
  assert.equal(tunes.fit('setup', 4, 2, b), null)
})

test('a part or option this version does not know loads as the standard one', () => {
  const storage = memoryStorage()
  storage.setItem(TUNES_KEY, JSON.stringify({ v: 1, cars: { 1: { setup: [{ name: 'Old', parts: { engine: 99, turbo: 'big', jets: 3, gears: 1 } }] }, 99: { setup: [{ parts: {} }] }, 5: 3 } }))
  const s = createTunes(storage).list('setup', 1)[0]
  assert.equal(s.parts.engine, 0)
  assert.equal(s.parts.turbo, 0)
  assert.equal(s.parts.gears, 1)
  assert.ok(!('jets' in s.parts))
})

test('a damaged save, or no storage at all, is an empty shelf', () => {
  for (const bad of ['{', '[]', 'null', '7', '{"cars":[1,2]}', '{"cars":{"0":{"setup":"x"}}}']) {
    const storage = memoryStorage()
    storage.setItem(TUNES_KEY, bad)
    assert.deepEqual(createTunes(storage).list('setup', 0), [null, null, null], bad)
  }
  assert.ok(createTunes(null).keep('look', 0, 0, factory[0]))
})

test('names are short and plain, and a place can be renamed and emptied', () => {
  assert.equal(cleanName('  <b>Kasi</b>   night & day out  '), 'bKasib night d'.trim())
  assert.equal(cleanName(null), '')
  const storage = memoryStorage(), tunes = createTunes(storage)
  assert.equal(tunes.name('setup', 0, 0, 'x'), false)
  tunes.keep('setup', 0, 0, factory[0])
  tunes.name('setup', 0, 0, 'N1 South')
  assert.equal(createTunes(storage).list('setup', 0)[0].name, 'N1 South')
  tunes.keep('setup', 0, 0, { ...factory[0], tyres: 1 })
  assert.equal(tunes.list('setup', 0)[0].name, 'N1 South', 'kept over keeps its name')
  tunes.drop('setup', 0, 0)
  assert.equal(createTunes(storage).list('setup', 0)[0], null)
})

test('only real places, kinds and cars are written', () => {
  const tunes = createTunes(memoryStorage())
  assert.equal(tunes.keep('setup', 0, SLOTS, factory[0]), null)
  assert.equal(tunes.keep('setup', 77, 0, factory[0]), null)
  assert.equal(tunes.keep('horse', 0, 0, factory[0]), null)
  for (const k of [...KINDS.setup.parts, ...KINDS.look.parts]) assert.ok(parts[k], k)
})
