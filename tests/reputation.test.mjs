import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createReputation, levels, goods } from '../public/reputation.js'
import { createWallet } from '../public/career.js'
import { KNOWN } from '../public/soundstage.js'

function store(initial = {}) {
  const data = new Map(Object.entries(initial))
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), data }
}

test('the street name starts at nobody and climbs with escapes, more for hotter chases', () => {
  const street = createReputation(store())
  assert.equal(street.level, 0)
  assert.equal(street.title, 'Nobody')
  assert.deepEqual(street.next, { title: levels[1].title, need: levels[1].score })
  const cool = street.note('escaped', { peak: 1 }).gained
  const hot = street.note('escaped', { peak: 5 }).gained
  assert.ok(hot > cool && cool > 0)
  assert.ok(street.note('hot-job', { heat: 2 }).gained > 0)
  assert.ok(street.note('rammed-block').gained > 0)
  assert.ok(street.note('promoted').gained > 0)
  assert.ok(street.note('chapter', { id: 'heat' }).gained > 0)
  // Running people over and unknown events earn nothing.
  for (const name of ['knocked', 'offence', 'toString', '__proto__', 'no-such-event']) assert.equal(street.note(name), null)
  assert.equal(street.note('escaped', { peak: 'lots' }).gained, 10)
})

test('levels follow the score both ways, and a bust can cost a level', () => {
  const street = createReputation(store())
  let r
  do r = street.note('escaped', { peak: 5 })
  while (!r.up)
  assert.equal(r.level, 1)
  assert.equal(r.title, levels[1].title)
  while (street.level < KNOWN) street.note('escaped', { peak: 5 })
  assert.equal(street.level, KNOWN)
  let down
  do down = street.note('busted', { peak: 5 })
  while (!down.down)
  assert.equal(down.level, KNOWN - 1)
  for (let i = 0; i < 100; i++) street.note('busted', { peak: 5 })
  assert.equal(street.score, 0)
  assert.equal(street.level, 0)
  for (let i = 0; i < 1000; i++) street.note('escaped', { peak: 5 })
  assert.equal(street.level, levels.length - 1)
  assert.equal(street.next, null)
})

test('the black market wants the street name first, then the cash, and sells once', () => {
  const wallet = createWallet(store())
  const street = createReputation(store())
  const scanner = goods.find((g) => g.id === 'scanner')
  assert.ok(scanner && scanner.level >= 1 && scanner.price > 0)
  assert.deepEqual(street.buy('nonsense', wallet), { ok: false, reason: 'unknown' })
  assert.equal(street.buy('scanner', wallet).reason, 'level')
  assert.equal(street.scanner, false)
  while (street.level < scanner.level) street.note('escaped', { peak: 3 })
  assert.equal(street.market.find((g) => g.id === 'scanner').open, true)
  assert.ok(wallet.cash < scanner.price)
  assert.equal(street.buy('scanner', wallet).reason, 'cash')
  wallet.earn(scanner.price + 100, 'Test')
  const cash = wallet.cash
  const bought = street.buy('scanner', wallet)
  assert.equal(bought.ok, true)
  assert.equal(wallet.cash, cash - scanner.price)
  assert.equal(street.owns('scanner'), true)
  assert.equal(street.scanner, true)
  assert.equal(street.buy('scanner', wallet).reason, 'owned')
  assert.equal(wallet.cash, cash - scanner.price)
  // Switched off and on again; a bust does not take it back.
  assert.equal(street.listen(false), false)
  assert.equal(street.scanner, false)
  for (let i = 0; i < 50; i++) street.note('busted', { peak: 5 })
  assert.equal(street.listen(true), true)
  assert.equal(street.market.find((g) => g.id === 'scanner').owned, true)
})

test('the street name and the scanner survive a reload and a damaged save', () => {
  const s = store()
  const a = createReputation(s)
  while (a.level < 1) a.note('escaped', { peak: 4 })
  const wallet = createWallet(store())
  wallet.earn(10000, 'Test')
  a.buy('scanner', wallet)
  a.listen(false)
  const b = createReputation(s)
  assert.equal(b.score, a.score)
  assert.equal(b.owns('scanner'), true)
  assert.equal(b.scanner, false)
  for (const bad of ['{', 'null', '[]', '{"score":-5,"owned":"scanner","on":"yes"}', '{"score":1e12,"owned":["scanner","jetpack"]}']) {
    const c = createReputation(store({ 'need-for-kassie:street:1': bad }))
    assert.ok(Number.isFinite(c.score) && c.score >= 0 && c.score <= 99999, bad)
    assert.ok(c.level >= 0 && c.level < levels.length, bad)
    assert.ok(!c.owns('jetpack'), bad)
  }
  // Storage that throws must not break the game.
  const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  const d = createReputation(broken)
  assert.ok(d.note('escaped', { peak: 2 }).gained > 0)
  assert.equal(d.scanner, false)
})

test('the black market sells the bent contacts’ numbers, each once, the clerk only to the better known', async () => {
  const { contacts } = await import('../public/corruption.js')
  for (const [id, c] of Object.entries(contacts)) assert.ok(goods.some((g) => g.id === (c.number ?? id)), id + ' is sold')
  const dispatcher = goods.find((g) => g.id === 'dispatcher'), clerk = goods.find((g) => g.id === 'clerk')
  assert.ok(clerk.level > dispatcher.level && clerk.price > dispatcher.price)
  const street = createReputation()
  let cash = 50000
  const wallet = { spend: (n) => (cash >= n ? ((cash -= n), true) : false) }
  assert.equal(street.buy('clerk', wallet).reason, 'level')
  while (street.level < clerk.level) street.note('escaped', { peak: 5 })
  assert.ok(street.buy('dispatcher', wallet).ok && street.buy('clerk', wallet).ok)
  assert.equal(street.buy('clerk', wallet).reason, 'owned')
  assert.ok(street.owns('dispatcher') && street.owns('clerk'))
  assert.equal(street.scanner, false, 'a number is not a scanner')
})

test('a seized pistol can be bought again', async () => {
  const street = createReputation()
  while (street.level < 2) street.note('escaped', { peak: 5 })
  const wallet = { spend: () => true }
  const r = street.buy('pistol', wallet)
  assert.ok(r.ok); assert.equal(r.item.give, 'pistol')
  assert.equal(street.buy('pistol', wallet).reason, 'owned')
  assert.equal(street.lose('pistol'), true)
  assert.ok(street.buy('pistol', wallet).ok)
  const { createGun } = await import('../public/gunplay.js')
  const gun = createGun(); gun.give(); gun.seize()
  assert.equal(gun.owned, false); assert.equal(gun.ammo, 0)
  assert.equal(gun.fire({ x: 0, z: 0, aim: 0 }).reason, 'no gun')
})
