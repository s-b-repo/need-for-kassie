import test from 'node:test'
import assert from 'node:assert/strict'
import { KEEPERS, keeperAt, createCounter, SAUCE_EVERY } from '../public/keepers.js'
import { STOCK } from '../public/nightlife.js'
import { ITEMS } from '../public/inventory.js'

test('every kind of shop has several keepers, each with lines for everything and a sauce that works', () => {
  for (const kind of ['spaza', 'liquor', 'market']) assert.ok(KEEPERS.filter((k) => k.kinds.includes(kind)).length >= 3, kind)
  assert.equal(new Set(KEEPERS.map((k) => k.id)).size, KEEPERS.length)
  for (const k of KEEPERS) {
    for (const kind of k.kinds) assert.ok(STOCK[kind].some((id) => ITEMS[id].kind === 'food'), kind + ' sells something that earns the sauce')
    assert.ok(k.hello.length >= 3 && k.sold.length >= 3 && k.refuse.length >= 2 && k.sauce.lines.length >= 2, k.id)
    assert.ok(['boost', 'slowmo-fill'].includes(k.sauce.event), k.id)
    for (const line of [...k.hello, ...k.sold, ...k.refuse, ...k.sauce.lines]) assert.ok(line.length < 170 && !/undefined|  /.test(line), line)
  }
})

test('a shop keeps its keeper, and all of them are out there', () => {
  const met = new Set()
  for (let x = -5000; x < 5000; x += 310) for (const kind of ['spaza', 'liquor', 'market']) {
    const k = keeperAt(kind, x, x * 3 + 7)
    assert.equal(k, keeperAt(kind, x, x * 3 + 7))
    assert.ok(k.kinds.includes(kind))
    met.add(k.id)
  }
  assert.equal(met.size, KEEPERS.length)
  assert.equal(keeperAt('bank', 0, 0), null)
})

test('food earns the sauce once in a while, other things and a second plate do not', () => {
  let t = 0
  const c = createCounter({ random: () => 0, now: () => t }), k = KEEPERS[0]
  assert.equal(c.sold(k, false).sauce, null)
  assert.equal(c.sold(k, true).sauce.name, k.sauce.name)
  assert.equal(c.sold(k, true).sauce, null)
  assert.ok(c.sold(KEEPERS[1], true).sauce, 'another keeper has their own')
  t = SAUCE_EVERY
  assert.ok(c.sold(k, true).sauce)
  assert.notEqual(c.hello(k), c.hello(k), 'not the same line twice running')
})
