import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWallet, prices, purses, fees, purse, money, startCash } from '../public/career.js'
import { stages } from '../public/story.js'
import { acts } from '../public/saga.js'
import { vehicles, playable, drivable, tracks } from '../public/model.js'

function store(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
  }
}

test('Sbu starts with R40 and his aunt’s taxi', () => {
  const w = createWallet(store())
  assert.equal(w.cash, startCash)
  assert.equal(w.cash, 40)
  assert.deepEqual(w.owned, [0])
  assert.ok(w.owns(0) && !w.owns(1) && !w.owns(4))
  // Every drivable car has a price except the four reward cars (13 to 16, rewards.js); KSS units (5 to 8)
  // are not for sale either.
  assert.ok(drivable.every((i) => (i in prices) !== (i >= 13 && i <= 16)) && [5, 6, 7, 8].every((i) => !(i in prices)))
  assert.equal(prices[0], 0)
  assert.ok(prices.slice(1).every((p) => p > startCash))
})

test('a fine takes what the wallet holds and never more', () => {
  const w = createWallet()
  w.earn(1000, 'Job')
  const before = w.cash
  assert.equal(w.fine(300, 'KSS fine'), 300)
  assert.equal(w.cash, before - 300)
  assert.equal(w.log.at(-1).amount, -300)
  assert.equal(w.fine(1e9, 'KSS fine'), before - 300)
  assert.equal(w.cash, 0)
  assert.equal(w.fine(50), 0)
  for (const bad of [-5, 0, NaN, Infinity, '12', undefined, null]) assert.equal(w.fine(bad), 0)
  assert.equal(w.cash, 0)
})
test('earning, spending and buying keep one consistent ledger', () => {
  const w = createWallet(store())
  let changes = 0
  w.onchange = () => changes++
  assert.equal(w.buy(1), false)
  assert.equal(w.earn(4800, 'Story · Last forty rand'), 4840)
  assert.equal(w.buy(1), true)
  assert.equal(w.cash, 4840 - prices[1])
  assert.ok(w.owns(1))
  assert.equal(w.buy(1), false, 'a car is bought once')
  assert.equal(w.buy(2), false, 'too expensive')
  assert.equal(w.buy(7), false, 'KSS units are not for sale')
  assert.equal(w.buy(-1), false)
  assert.equal(w.spend(w.cash + 1), false)
  assert.equal(w.spend(40), true)
  assert.equal(w.earned, 4800)
  assert.equal(w.spent, prices[1] + 40)
  assert.equal(w.cash, startCash + w.earned - w.spent)
  assert.equal(changes, 3)
  assert.deepEqual(
    w.log.map((e) => e.amount),
    [4800, -prices[1], -40],
  )
})

test('bad amounts never change the balance', () => {
  const w = createWallet(store())
  for (const bad of [-5, 0, NaN, Infinity, '12', undefined, null]) {
    w.earn(bad)
    assert.equal(w.cash, 40)
  }
  for (const bad of [-5, NaN, Infinity, undefined]) assert.equal(w.spend(bad), false)
  assert.equal(w.earn(10.9), 50)
  w.earn(5e9)
  assert.ok(w.cash <= 999999999 && Number.isSafeInteger(w.cash))
})

test('a story prize is paid once', () => {
  const w = createWallet(store())
  assert.equal(w.award('story:fare', 4800, 'Story'), true)
  assert.equal(w.award('story:fare', 4800, 'Story'), false)
  assert.equal(w.cash, 4840)
  assert.ok(w.paid('story:fare') && !w.paid('story:cut'))
  assert.equal(w.award('story:cut', 0), true)
  assert.equal(w.cash, 4840)
})

test('the wallet survives a reload and rejects a damaged save', () => {
  const s = store()
  const w = createWallet(s)
  w.earn(200000)
  w.buy(2)
  w.award('story:fare', 10)
  const again = createWallet(s)
  assert.equal(again.cash, w.cash)
  assert.deepEqual(again.owned, [0, 2])
  assert.ok(again.paid('story:fare'))
  assert.equal(again.earned, 200010)
  for (const raw of ['{', '{"cash":-4}', '{"cash":"lots","earned":0,"spent":0}', 'null', '[]']) {
    const fresh = createWallet(store({ 'need-for-kassie:wallet:1': raw }))
    assert.equal(fresh.cash, 40)
    assert.deepEqual(fresh.owned, [0])
  }
  const odd = createWallet(
    store({
      'need-for-kassie:wallet:1': JSON.stringify({ cash: 9, earned: 0, spent: 0, owned: [3, 3, 8, 'x', -1] }),
    }),
  )
  assert.deepEqual(odd.owned, [0, 3])
  const failing = createWallet({
    getItem() {
      throw Error('blocked')
    },
    setItem() {
      throw Error('blocked')
    },
  })
  failing.earn(5)
  assert.equal(failing.cash, 45)
  assert.equal(failing.stored, false)
})

test('older saves can be handed the cars they already had', () => {
  const w = createWallet(store())
  assert.equal(w.grant(1), true)
  assert.equal(w.grant(1), false)
  assert.equal(w.grant(6), false)
  assert.equal(w.cash, 40)
  assert.ok(w.owns(1))
})

test('purses reward wins, pay a start fee and add a police heat bonus', () => {
  assert.equal(purses.length, tracks.length)
  for (let i = 0; i < tracks.length; i++) {
    assert.ok(purse(i, true) > purse(i, false) && purse(i, false) > 0)
    assert.equal(purse(i, true), purses[i])
    assert.equal(purse(i, false), fees[i])
    assert.equal(purse(i, true, true), purses[i] * 1.5)
  }
  assert.equal(money(3000000), 'R3 000 000')
  assert.equal(money(40), 'R40')
})

test('the story climbs from the first fare to the workshop with two real-street drives', () => {
  // Act I is the first release's story, still first, so a saved chapter count means the same chapters.
  const first = stages.filter((s) => s.act === 1)
  assert.equal(first.length, 8)
  assert.deepEqual(stages.slice(0, 8), first)
  assert.deepEqual(first.map((s) => s.id), ['fare', 'cut', 'rank', 'sponsor', 'tail', 'heat', 'boss', 'final'])
  assert.deepEqual(
    first.filter((s) => s.roam).map((s) => s.roam),
    ['rank-run', 'lose-tail'],
  )
  assert.equal(first.find((s) => s.roam === 'rank-run').vehicle, 0)
  assert.deepEqual(
    first.filter((s) => s.foe).map((s) => s.foe),
    ['Fuse', 'Chrome'],
  )
  for (const s of first) {
    assert.equal([s.foe, s.roam, s.track !== undefined].filter(Boolean).length, 1, s.id)
    if (s.track !== undefined) assert.ok(tracks[s.track] && s.pace >= 50 && s.pace <= 61)
    assert.ok(s.story && s.quote && s.result && s.reward)
  }
  assert.equal(first.filter((s) => s.police).length, 1)
  const prizes = first.filter((s) => s.prize).map((s) => s.prize)
  assert.deepEqual(prizes, [...prizes].sort((a, b) => a - b), 'prizes grow')
  // Each car becomes affordable at some point in the story, cheapest first.
  let cash = startCash
  const reachable = []
  for (const s of first) {
    cash += s.prize ?? 0
    reachable.push(prices.slice(0, playable).filter((p) => p && p <= cash).length) // the first five cars
  }
  assert.equal(reachable[0], 1, 'the first prize buys the hatchback')
  assert.equal(reachable.at(-1), playable - 1)
  assert.ok(vehicles.length > playable)
})

test('the saga runs three acts of eight chapters, each closing on a sprint through Soweto', () => {
  assert.equal(stages.length, 24)
  assert.equal(new Set(stages.map((s) => s.id)).size, 24)
  assert.deepEqual(acts.map((a) => a.from), [0, 8, 16])
  for (const a of acts) {
    const own = stages.slice(a.from, a.from + 8)
    assert.ok(own.every((s) => s.act === a.n), 'act ' + a.n)
    assert.equal(own.at(-1).track, 2, 'act ' + a.n + ' ends on Soweto Rush')
    // Within an act the sprints pay more as the story goes on.
    const sprints = own.filter((s) => s.track !== undefined).map((s) => s.prize)
    assert.deepEqual(sprints, [...sprints].sort((x, y) => x - y), 'act ' + a.n)
  }
  for (const s of stages) {
    assert.equal([s.foe, s.roam, s.track !== undefined].filter(Boolean).length, 1, s.id)
    if (s.track !== undefined) assert.ok(tracks[s.track] && s.pace >= 50 && s.pace <= 70, s.id)
    if (s.foe) assert.ok(s.hits >= 3 && s.hits <= 8, s.id)
    assert.ok(s.story && s.quote && s.result && s.reward && s.place && s.short, s.id)
  }
  // The last chapter pays the most, and the three showdowns get harder.
  assert.equal(Math.max(...stages.map((s) => s.prize ?? 0)), stages.at(-1).prize)
  const hits = stages.filter((s) => s.foe).map((s) => s.hits)
  assert.deepEqual(hits, [...hits].sort((x, y) => x - y))
})
