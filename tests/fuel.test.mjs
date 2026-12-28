// The tank, the price on the first Wednesday, the attendant's memory (public/fuel.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createFuel, createSlip, priceOn, nextPrice, queueAt, firstWednesday, station, load, costOf, litresFor, tankOf, electric, FUEL_KEY, MINUTES, FLOOR, LIMP, SERVICE, BAR, VETERAN, GOOD_FOR, MODES } from '../public/fuel.js'
import { drivable } from '../public/model.js'

const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
// Town driving: half the pedal, sixty, a robot now and then, a burst with the boost.
function minutes(fuel, car, hard = false) {
  let t = 0
  while (fuel.share(car) > 0 && t < 3 * 3600) {
    const at = t % 60
    fuel.burn(car, 0.5, hard ? { gas: 1, speed: 42, boost: true } : at < 10 ? { gas: 0, speed: 0 } : { gas: 0.62, speed: 17, boost: at > 55 })
    t += 0.5
  }
  return t / 60
}

test('a tank lasts what the setting promises, and half as long flat out', () => {
  for (const mode of ['easy', 'real']) {
    const f = createFuel(store())
    f.set(mode)
    const m = minutes(f, 0)
    assert.ok(m > MINUTES[mode] * 0.9 && m < MINUTES[mode] * 1.35, mode + ' ' + m)
    f.fill(0, 999)
    const hard = minutes(f, 0, true)
    assert.ok(hard > m * 0.35 && hard < m * 0.6, mode + ' flat out ' + hard)
  }
  const f = createFuel(store())
  f.set('off')
  minutes(f, 0)
  assert.equal(f.share(0), 1)
  assert.deepEqual(f.drive(0), { acc: 1, top: Infinity, boost: true })
  assert.ok(load({ gas: 1, speed: 90, boost: true }) <= 2)
})

test('empty limps and never strands; a race and a job with a clock are left alone', () => {
  const f = createFuel(store())
  minutes(f, 0)
  assert.equal(f.litres(0), 0)
  const d = f.drive(0)
  assert.equal(d.top, LIMP.top)
  assert.ok(d.acc > 0.3 && !d.boost)
  assert.equal(f.drive(0, { hold: 'free' }).top, Infinity)
  assert.equal(f.drive(0, { hold: 'floor' }).top, Infinity)
  f.fill(0, 999)
  for (let i = 0; i < 20000; i++) f.burn(0, 1, { gas: 1, speed: 40, hold: 'free' })
  assert.equal(f.share(0), 1)
  for (let i = 0; i < 20000; i++) f.burn(0, 1, { gas: 1, speed: 40, hold: 'floor' })
  assert.equal(f.share(0), FLOOR)
  // And what was below the floor already is not filled up by taking a job.
  f.burn(0, 60, { gas: 1, speed: 20 })
  const low = f.share(0)
  f.burn(0, 60, { gas: 1, speed: 20, hold: 'floor' })
  assert.equal(f.share(0), low)
})

test('the price moves on the first Wednesday and on no other day, by two to six per cent', () => {
  let last = null, changes = 0, ups = 0
  for (let i = 0; i < 365 * 6; i++) {
    const d = new Date(2026, 0, 1 + i, 9), p = priceOn(d)
    assert.equal(p, priceOn(new Date(2026, 0, 1 + i, 22)), 'the same all day')
    assert.ok(p >= 17 && p <= 28, String(p))
    if (last !== null && p !== last) {
      changes++
      assert.equal(d.getDay(), 3)
      assert.ok(d.getDate() <= 7 && d.getDate() === firstWednesday(d.getFullYear(), d.getMonth()))
      const by = Math.abs(p / last - 1)
      assert.ok(by > 0.018 && by < 0.063, String(by))
      if (p > last) ups++
      const eve = new Date(2026, 0, i, 18), n = nextPrice(eve)
      assert.deepEqual([n.days, n.price, n.up], [1, p, p > last])
    }
    last = p
  }
  assert.equal(changes, 72)
  assert.ok(ups > 30 && ups < 60, String(ups))
})

test('people queue on the evening before it goes up, and at no other time', () => {
  let nights = 0
  for (let i = 0; i < 730; i++) for (const hour of [3, 9, 14.9, 15, 20, 23]) {
    const d = new Date(2026, 0, 1 + i, floor(hour)), n = queueAt(d, hour, '12,-40'), soon = nextPrice(d)
    if (n) { nights++; assert.ok(n >= 4 && n <= 8 && hour >= 15 && hour < 23 && soon.days === 1 && soon.up) }
    else if (hour === 20) assert.ok(soon.days !== 1 || !soon.up)
  }
  assert.ok(nights > 10)
  function floor(h) { return Math.floor(h) }
})

test('a service is due after an hour of driving; late costs a little power and never more than twelve per cent', () => {
  const f = createFuel(store()), drive = (s, how) => { for (let i = 0; i < s; i += 10) { f.fill(0, 99); f.burn(0, 10, { gas: 0.4, speed: 15, ...how }) } }
  assert.equal(f.service(0).off, 0)
  drive(SERVICE.every)
  assert.equal(f.service(0).left, 0)
  assert.equal(f.service(0).off, 0, 'due is not late')
  drive(900)
  assert.ok(Math.abs(f.service(0).off - 0.03) < 1e-9)
  drive(20000)
  assert.equal(f.service(0).off, 0.12)
  assert.ok(Math.abs(f.drive(0).acc - 0.88) < 1e-9)
  assert.equal(f.service(1).off, 0, 'every car has its own')
  f.serviced(0)
  assert.equal(f.service(0).left, SERVICE.every)
  // Fresh oil: the hour lasts twice as long, for as far as it goes.
  drive(1000, { metres: 0 })
  assert.equal(f.service(0).left, SERVICE.every - 500)
  f.burn(0, 1, { speed: 20, metres: GOOD_FOR })
  assert.equal(f.good(0).oil, 0)
  for (const car of drivable) { const { cost } = f.service(car); assert.ok(cost >= 1000 && cost <= 60000 && cost % 50 === 0, car + ' ' + cost) }
  assert.ok(f.service(0).cost <= 2500, 'a taxi’s service is a few trips')
})

test('tips are remembered, and so is driving off', () => {
  let at = 100
  const box = store(), f = createFuel(box, { hours: () => at }), id = '100,-200'
  assert.equal(f.tip(id, 5).good, false)
  assert.equal(f.regular(id), false)
  const got = [1, 2, 3, 4, 5, 6, 7, 8].map(() => f.tip(id, 10))
  assert.deepEqual(got.map((g) => g.news), [false, false, false, true, false, false, false, true])
  assert.ok(!got[1].regular && got[2].regular && got[2].now && !got[3].now)
  assert.equal(f.stole(id), 1)
  assert.equal(f.regular(id), false, 'and the tips are forgotten')
  assert.equal(f.stole('1,2'), 2)
  assert.equal(f.stole('1,3'), 3)
  assert.equal(f.stole('1,4'), 3)
  assert.equal(f.barred(id), BAR)
  at += BAR
  assert.equal(f.barred(id), 0)
  assert.equal(f.stole('1,5'), 1)
  // The clock was put back a week: nobody is barred for that long.
  at = 10
  assert.equal(createFuel(box, { hours: () => at }).barred('1,5'), 0)
})

test('new players start on easy, old hands with it off and one line about it', () => {
  assert.equal(createFuel(store(), { played: () => 0 }).mode, 'easy')
  const box = store(), f = createFuel(box, { played: () => VETERAN + 1 })
  assert.deepEqual([f.mode, f.fresh], ['off', true])
  f.told()
  const again = createFuel(box, { played: () => VETERAN + 1 })
  assert.deepEqual([again.mode, again.fresh], ['off', false])
  again.set('real')
  assert.equal(createFuel(box, { played: () => 1e6 }).mode, 'real')
  again.set('nonsense')
  assert.equal(again.mode, 'real')
  // Played for an hour with it on, then for ten: still on.
  const young = store()
  createFuel(young, { played: () => 10 }).save()
  assert.equal(createFuel(young, { played: () => 36000 }).mode, 'easy')
})

test('a damaged save is a full tank, and what is good in it stays', () => {
  for (const bad of ['', '{', 'null', '[]', '7', '{"tank":7,"run":null,"tips":[1]}', '{"tank":{"0":"x","999":0.2,"__proto__":1},"bars":{"a":5}}', '{"mode":"warp"}']) {
    const f = createFuel(store({ [FUEL_KEY]: bad }))
    assert.equal(f.share(0), 1, bad)
    assert.ok(MODES.includes(f.mode))
    f.burn(0, 10, { gas: 1, speed: 10 })
    f.save()
  }
  const box = store({ [FUEL_KEY]: JSON.stringify({ mode: 'easy', tank: { 0: 0.5, 1: 9, 2: -3 }, tips: { '5,5': 4 }, run: { 0: 1200 } }) }), f = createFuel(box)
  assert.deepEqual([f.share(0), f.share(1), f.share(2), f.regular('5,5'), f.service(0).left], [0.5, 1, 0, true, 2400])
  f.fill(0, 1)
  assert.deepEqual([createFuel(box).share(0), createFuel(box).tips('5,5')], [f.share(0), 4].map((v, i) => (i ? v : Math.round(v * 1e4) / 1e4)))
})

test('the slip, the litres and the stations add up', () => {
  const slip = createSlip()
  slip.add('Petrol', 431.6)
  slip.add('Pie and cooldrink', 45)
  assert.equal(slip.total, 477)
  slip.clear()
  assert.equal(slip.total, 0)
  assert.equal(costOf(litresFor(200, 21.6), 21.6), 200)
  assert.equal(tankOf(0), 70)
  assert.equal(drivable.filter(electric).length, 1)
  const all = Array.from({ length: 3000 }, (_, i) => station(i * 317 - 40000, 90000 - i * 211)), dark = all.filter((s) => !s.generator).length / all.length
  assert.ok(dark > 0.55 && dark < 0.65, 'six in ten have no generator: ' + dark)
  assert.equal(new Set(all.map((s) => s.brand)).size, 3)
  assert.deepEqual(station(12, 40), station(12, 40))
  for (const s of all.slice(0, 50)) assert.ok(createFuel(store()).tip(s.id, 10).good, s.id)
})
