// Paying for car parts (public/upgrades.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createUpgrades, PRICES, PARTS, STORAGE_KEY, classOf } from '../public/upgrades.js'
import { parts, factory, playable, vehicles, drivable as listed } from '../public/model.js'
// Every car the player can drive: drivable once model.js lists it (the new cars sit after the KSS units).
const drivable = listed ?? [...Array(playable).keys()]
import { createWallet } from '../public/career.js'

const store = () => {
  const m = new Map()
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const purse = (cash) => {
  const w = { cash, log: [], spend(n, label) { if (n > w.cash) return false; w.cash -= n; w.log.push([label, n]); return true } }
  return w
}

test('every part has a price for every option, and the standard part is free', () => {
  assert.ok(PARTS.length >= 20 && !PARTS.includes('vehicle'))
  for (const part of PARTS) {
    const p = PRICES[part]
    assert.ok(p !== undefined, part + ' is priced')
    if (Array.isArray(p)) assert.equal(p.length, parts[part].length, part + ': one price per option')
    else assert.ok(p > 0)
  }
  // Performance and protection cost more than looks.
  assert.ok(PRICES.engine[2] > PRICES.paint * 5 && PRICES.armour[2] > PRICES.kit[2] * 3 && PRICES.glass[2] > PRICES.glass[1])
})

test('what a car left the factory with is free; everything else is bought once per car', () => {
  const shop = createUpgrades(store())
  for (const car of drivable)
    for (const part of PARTS) assert.equal(shop.price(car, part, factory[car][part]), 0, `${vehicles[car].name} ${part}`)
  // The Kairo R7 (car 2) leaves the factory with the Street engine; High rev costs money.
  const cost = shop.price(2, 'engine', 2)
  assert.equal(cost, Math.round((PRICES.engine[2] * classOf(2)) / 50) * 50)
  const wallet = purse(100000)
  assert.deepEqual(shop.buy(2, 'engine', 2, wallet), { ok: true, paid: cost })
  assert.equal(wallet.cash, 100000 - cost)
  assert.equal(wallet.log[0][0], 'Kairo R7 · Engine: High rev')
  assert.ok(shop.owns(2, 'engine', 2) && shop.price(2, 'engine', 2) === 0)
  assert.deepEqual(shop.buy(2, 'engine', 2, wallet), { ok: false, reason: 'owned' })
  assert.equal(wallet.cash, 100000 - cost, 'not charged twice')
  // Not owned on another car.
  assert.ok(!shop.owns(1, 'engine', 2) && shop.price(1, 'engine', 2) > 0)
  // Not enough cash: nothing changes hands.
  const poor = purse(10)
  assert.deepEqual(shop.buy(1, 'armour', 2, poor), { ok: false, reason: 'cash' })
  assert.equal(poor.cash, 10)
  assert.ok(!shop.owns(1, 'armour', 2))
  // Nonsense.
  assert.equal(shop.buy(2, 'warp drive', 1, wallet).reason, 'part')
  assert.equal(shop.buy(2, 'engine', 9, wallet).reason, 'part')
  assert.equal(shop.buy(99, 'engine', 1, wallet).reason, 'part')
})

test('a dearer car pays more for the same part, and the garage can list a row with its prices', () => {
  const shop = createUpgrades(store())
  assert.equal(classOf(0), 1)
  for (const [part, level] of [['engine', 2], ['armour', 2], ['coat', 4], ['glass', 2]])
    for (const car of drivable.slice(1)) {
      const cheap = shop.cost(0, part, level), dear = shop.cost(car, part, level)
      if (classOf(car) > classOf(0) && factory[car][part] !== level) assert.ok(dear >= cheap, `${part} on ${vehicles[car].name}`)
    }
  assert.ok(shop.cost(4, 'glass', 2) > 4 * shop.cost(0, 'glass', 2), 'the Highveld RS pays about five times the Vaya')
  // The dearest car pays the most for the same part.
  const top = drivable.reduce((a, c) => (classOf(c) > classOf(a) ? c : a), drivable[0])
  for (const car of drivable) assert.ok(shop.cost(top, 'armour', 2) >= shop.cost(car, 'armour', 2), vehicles[car].name)
  const row = shop.options(2, 'engine')
  assert.equal(row.length, parts.engine.length)
  assert.deepEqual(row.map((o) => o.owned), [true, false, false])
  assert.ok(row[2].price > row[1].price && row[1].price > 0)
})

test('a save made while parts were free keeps what it has fitted, and ownership survives a reload', () => {
  const s = store()
  const shop = createUpgrades(s)
  const old = { ...factory[2], engine: 2, armour: 1, coat: 4 }
  assert.equal(shop.adopt(old), 3)
  assert.equal(shop.adopt(old), 0, 'once')
  for (const part of PARTS) assert.equal(shop.price(2, part, old[part]), 0, part)
  shop.buy(2, 'glass', 2, purse(1e6))
  const again = createUpgrades(s)
  assert.ok(again.owns(2, 'engine', 2) && again.owns(2, 'armour', 1) && again.owns(2, 'coat', 4) && again.owns(2, 'glass', 2))
  assert.ok(!again.owns(2, 'armour', 2))
  assert.ok(s.m.has(STORAGE_KEY))
  // A broken or tampered save is ignored, part by part.
  for (const bad of ['{', 'null', '[]', JSON.stringify({ owned: { 2: { engine: [7, 'x', 2], nonsense: [1] }, 99: { engine: [1] } } })]) {
    const t = store()
    t.setItem(STORAGE_KEY, bad)
    const shopped = createUpgrades(t)
    assert.ok(!shopped.owns(2, 'engine', 7) && !shopped.owns(99, 'engine', 1))
  }
  const t = store()
  t.setItem(STORAGE_KEY, JSON.stringify({ owned: { 2: { engine: [7, 'x', 2] } } }))
  assert.ok(createUpgrades(t).owns(2, 'engine', 2), 'the good entries of a damaged save are kept')
})

test('the real wallet pays for parts', () => {
  if (typeof createWallet !== 'function') return
  const shop = createUpgrades(store())
  const wallet = createWallet(store())
  wallet.earn(50000, 'test')
  const before = wallet.cash, r = shop.buy(3, 'casing', 2, wallet)
  assert.ok(r.ok)
  assert.equal(wallet.cash, before - r.paid)
})
