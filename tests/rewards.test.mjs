// rewards.js: the four cars that are won, never bought.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRewards, REWARDS, rewardVehicles, KEY } from '../public/rewards.js'
import { bodies } from '../public/cars3d.js'
import { chapters } from '../public/saga.js'

const store = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }
}
const zones = (n, stars = 3) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`z${i}`, { score: 1, stars }]))

test('four reward cars, each a body of its own, none of them sold', () => {
  assert.deepEqual(rewardVehicles, [13, 14, 15, 16])
  assert.deepEqual(rewardVehicles.map((v) => bodies[v].style), ['spinner', 'royale', 'attack', 'brute'])
  for (const r of REWARDS) assert.ok(r.name && r.how && !('price' in r))
  const rewards = createRewards(store())
  for (const v of rewardVehicles) assert.equal(rewards.owned(v), false)
  for (const v of [0, 1, 9, 12]) assert.equal(rewards.owned(v), true, 'shop cars are not gated here')
})

test('each car is won by its feat, once, and kept', () => {
  const s = store()
  const rewards = createRewards(s)
  assert.deepEqual(rewards.check({}), [])
  assert.deepEqual(rewards.check({ reputation: 4, progress: chapters.length - 1, zones: zones(13), zoneCount: 14, takedowns: 49 }), [])
  // An empty zone list is not "all of them".
  assert.deepEqual(rewards.check({ zones: {}, zoneCount: 0 }), [])
  let news = rewards.check({ reputation: 5, takedowns: 50 })
  assert.deepEqual(news.map((n) => n.vehicle), [13, 16])
  assert.ok(news.every((n) => n.type === 'reward' && n.name && n.how))
  assert.deepEqual(rewards.check({ reputation: 5, takedowns: 80 }), [], 'won once')
  news = rewards.check({ progress: chapters.length, zones: { ...zones(14), extra: { stars: 1 } }, zoneCount: 14 })
  assert.deepEqual(news.map((n) => n.id), ['royale', 'attack'])
  // Saved, and kept by a fresh start even when the feats are gone.
  const again = createRewards(s)
  assert.deepEqual(again.won, [13, 16, 14, 15])
  assert.ok(rewardVehicles.every((v) => again.owned(v)))
  assert.deepEqual(again.check({}), [])
})

test('the garage line shows the feat and the count so far', () => {
  const rewards = createRewards(store())
  assert.equal(rewards.label(3), null)
  assert.equal(rewards.label(16, { takedowns: 12 }), 'Won by: Take down 50 units (12/50)')
  assert.equal(rewards.label(15, { zones: zones(3), zoneCount: 14 }), 'Won by: Three stars on every drift and flat-out strip (3/14)')
  assert.equal(rewards.label(14), 'Won by: Finish the story')
  rewards.check({ takedowns: 50 })
  assert.equal(rewards.label(16, { takedowns: 50 }), 'Won by: Take down 50 units')
  const status = rewards.status({ reputation: 2, takedowns: 60 })
  assert.deepEqual(status.map((r) => [r.vehicle, r.have, r.want, r.won]), [[13, 2, 5, false], [14, 0, chapters.length, false], [15, 0, 1, false], [16, 50, 50, true]])
})

test('a bad save or bad numbers never throw or unlock', () => {
  for (const saved of ['not json', '{"a":1}', '[99, "13", 13, 13]']) {
    const s = store()
    s.setItem(KEY, saved)
    const rewards = createRewards(s)
    assert.deepEqual(rewards.won, saved.startsWith('[') ? [13] : [])
  }
  const rewards = createRewards(store())
  assert.deepEqual(rewards.check({ reputation: NaN, progress: -4, takedowns: Infinity, zones: 'x', zoneCount: 'many' }), [])
  const broken = { getItem: () => { throw new Error('no storage') }, setItem: () => { throw new Error('no storage') } }
  assert.deepEqual(createRewards(broken).check({ takedowns: 50 }).map((n) => n.vehicle), [16])
})

test('the garage and the open world each keep a list: a car won in one is never lost by the other saving', async () => {
  const { createRewards } = await import('../public/rewards.js')
  const m = new Map(), storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
  const garage = createRewards(storage), world = createRewards(storage)
  assert.deepEqual(world.check({ reputation: 5, takedowns: 50 }).map((n) => n.vehicle), [13, 16])
  // A bust drops the street name; back in the garage, a check that wins nothing new must not lose 13.
  garage.check({ reputation: 4, takedowns: 50 })
  assert.ok(garage.owned(13) && garage.owned(16))
  assert.ok(createRewards(storage).owned(13), 'after a reload too')
})
