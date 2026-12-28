import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWear, snapshot, restore, sound, bill, mend, patch, towCost, WEAR_KEY, BASE, LEAST, CUT, BACK, TOW } from '../public/carwear.js'
import { createDamage } from '../public/carDamage.js'
import { classOf } from '../public/upgrades.js'
import { drivable } from '../public/model.js'
import { memoryStorage } from '../public/accounts.js'

const bent = () => {
  const w = createDamage()
  w.hit({ zone: 'front', at: 0.8, harm: 0.3 }); w.hit({ zone: 'left', at: 0, harm: 0.4 }); w.under(0.2, 2)
  return snapshot(0.55, w.parts)
}

test('every car keeps its own knocks, and they come back into the car as they were', () => {
  const storage = memoryStorage()
  for (const v of drivable) createWear(storage).keep(v, { ...bent(), damage: 0.1 + v / 100 })
  for (const v of drivable) {
    const s = createWear(storage).of(v), live = createDamage(), damage = restore(s, live.parts)
    assert.equal(damage, +(0.1 + v / 100).toFixed(3))
    assert.deepEqual(snapshot(damage, live.parts), s, 'car ' + v)
    assert.ok(live.effects(0).acc < 1 && live.effects(0).windows.left)
  }
  const w = createWear(storage)
  assert.equal(w.keep(0, w.of(0)), false, 'nothing is written when nothing changed')
  w.keep(0, sound())
  assert.equal(createWear(storage).hurt(0), 0)
})

test('a damaged save is a sound car, and numbers outside 0 to 1 are brought in', () => {
  for (const bad of ['{', 'null', '[]', '{"cars":4}', '{"cars":{"0":"x","77":{}}}']) {
    const storage = memoryStorage()
    storage.setItem(WEAR_KEY, bad)
    assert.deepEqual(createWear(storage).of(0), sound(), bad)
  }
  assert.deepEqual(snapshot(9, { engine: -3, wheels: [2, NaN], doors: null }).wheels, [1, 0, 0, 0])
})

test('a part costs more on a dearer car and the worse it is, and nothing is billed for a scratch', () => {
  assert.deepEqual(bill(sound(), 0), [])
  assert.deepEqual(bill({ engine: 0.04, damage: 0.02 }, 0), [])
  for (const v of drivable) {
    const [dead] = bill({ engine: 1 }, v), [rough] = bill({ engine: 0.1 }, v)
    assert.ok(Math.abs(dead.price - BASE.engine * classOf(v)) <= 5, 'car ' + v)
    assert.ok(rough.price < dead.price && rough.price >= BASE.engine * classOf(v) * LEAST - 5)
  }
  assert.equal(bill({ engine: 1 }, 0)[0].price, 1800)
  assert.ok(bill({ engine: 1 }, 4)[0].price > bill({ engine: 1 }, 0)[0].price * 4)
  assert.deepEqual(bill({ engine: 0.3, suspension: 0.9, wheels: [0, 0.5, 0, 0] }, 0).map((b) => b.id), ['suspension', 'wheel-1', 'engine'], 'worst first')
  assert.equal(bill({ engine: 0.6 }, 0)[0].state, 'smoking')
})

test('discounts stop at the cap, and the back street asks a little over half', () => {
  const full = bill({ engine: 1 }, 4)[0].price
  assert.ok(Math.abs(bill({ engine: 1 }, 4, { cut: 0.95 })[0].price - full * (1 - CUT)) <= 10)
  assert.equal(bill({ engine: 1 }, 4, { cut: -3 })[0].price, full)
  assert.ok(Math.abs(bill({ engine: 1 }, 4, { share: BACK })[0].price - full * BACK) <= 10)
})

test('only what was ticked is mended; a job half done is half as bad; a real job takes the patch off', () => {
  const s = { ...bent(), patched: true }, done = mend(s, ['door-left'])
  assert.equal(done.doors.left, 0)
  assert.equal(done.engine, s.engine)
  assert.equal(done.patched, false)
  assert.equal(mend(s, []).patched, true)
  assert.equal(mend({ engine: 0.8 }, ['engine'], { half: 'engine' }).engine, 0.4)
  assert.equal(mend({ windows: { left: true } }, ['window-left'], { half: 'window-left' }).windows.left, false, 'a window is in or it is not')
  const all = mend(s, bill(s, 0).map((b) => b.id))
  assert.deepEqual(all, sound())
})

test('one patch, and then a workshop', () => {
  const s = snapshot(0.8, { engine: 0.9 }), p = patch(s)
  assert.equal(p.damage, 0.45)
  assert.ok(Math.abs(p.engine - 0.2) < 1e-9)
  assert.equal(patch(p), null)
  assert.equal(patch(sound()), null)
  assert.ok(patch(mend(p, ['engine'])), 'after a real repair there is another')
})

test('the tow never ruins anybody, and never costs more than its cap', () => {
  for (const v of drivable) for (const cash of [0, 9, 40, 900, 12000, 4e6]) {
    const t = towCost(v, cash)
    assert.ok(t >= 0 && t <= cash * TOW.purse && t <= TOW.most, v + ' ' + cash)
  }
  assert.equal(towCost(0, 1e6), 350)
  assert.equal(towCost(4, 1e7), 8150)
  assert.equal(towCost(20, 1e7), 15000)
  assert.equal(towCost(4, NaN), 0)
})

test('the worst part is the one the car talks about', () => {
  const w = createDamage()
  assert.equal(w.worst(), null)
  Object.assign(w.parts, { engine: 0.4, suspension: 0.7 })
  assert.equal(w.worst().label, 'Suspension sagging')
  w.parts.engine = 1
  assert.equal(w.worst().label, 'Engine dead')
})
