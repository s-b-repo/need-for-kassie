// The networks as something to be in with: perks at 20 and 60, the war of the week, and what the work asks of him.
import test from 'node:test'
import assert from 'node:assert/strict'
import { NETWORKS, PERKS, WARS, SPOILS, createNetworks, levelOf, warOf, weekOf } from '../public/networks.js'
import { TAIL, WATCH, debtPay, tailZone } from '../public/networkLife.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const KEY = 'need-for-kassie:networks:1'
// Places in a grid round the anchors, enough for ground to change hands.
const world = (lat, lon) => [(lon - 28.04) * 99700, -(lat + 26.2) * 110900]
const places = Array.from({ length: 900 }, (_, i) => ({ name: 'P' + i, x: -22000 + (i % 30) * 1500, z: -66000 + Math.floor(i / 30) * 2800 }))

test('two marks on the bar, and something behind both for all five', () => {
  assert.deepEqual([-100, 19.9, 20, 59, 60, 100].map(levelOf), [0, 0, 1, 1, 2, 2])
  for (const n of NETWORKS) assert.ok(PERKS[n.id].name && PERKS[n.id].text.length === 2, n.id)
})

test('a perk rests on the clock of play, over a restart, and is not there for a stranger', () => {
  const s = store({ [KEY]: JSON.stringify({ standing: { ghost: 20, ledger: 10 } }) }), nets = createNetworks({ storage: s })
  assert.equal(nets.perkLeft('ledger', 0), null)
  assert.equal(nets.perkLeft('line', 0), null, 'nothing to press there')
  assert.ok(!nets.usePerk('ledger', 0))
  assert.ok(nets.usePerk('ghost', 100) && !nets.usePerk('ghost', 200))
  const again = createNetworks({ storage: s })
  assert.equal(again.perkLeft('ghost', 100), 1200)
  assert.equal(again.perkLeft('ghost', 1300), 0)
  for (const bad of ['{"used":{"ghost":"x","__proto__":3},"war":{"week":"a"}}', '{"used":[],"war":{"week":3,"side":"silk"}}']) {
    const b = createNetworks({ storage: store({ [KEY]: bad }) })
    assert.equal(b.war.side, null)
  }
})

test('the war of the week: the first one he helps holds two suburbs more until Monday', () => {
  assert.equal(weekOf(4), weekOf(10)); assert.notEqual(weekOf(3), weekOf(4)) // 5 January 1970 was a Monday
  assert.equal(new Set(Array.from({ length: 60 }, (_, w) => warOf(w).join())).size, WARS.length, 'both pairs get their turn')
  for (const week of [2900, 2901, 2902, 2903, 2904]) for (const k of [0, 1]) {
    const s = store(), nets = createNetworks({ places, world, storage: s }), count = (id) => nets.holdings.filter((x) => x.network === id).length
    assert.equal(nets.week(week)[0].type, 'war')
    const id = warOf(week)[k], before = count(id)
    assert.ok(before > 2)
    assert.deepEqual(nets.help('silk'), [], 'not their war')
    const news = nets.help(id)
    assert.ok(news.some((n) => n.type === 'war-side') && news.some((n) => n.type === 'turf-won'))
    assert.equal(count(id), before + SPOILS)
    assert.deepEqual(nets.help(warOf(week)[1 - k]), [], 'one side a week')
    assert.equal(createNetworks({ places, world, storage: s }).holdings.filter((x) => x.network === id).length, before + SPOILS, 'kept')
    nets.week(week + 1)
    assert.equal(count(id), before, 'and over')
  }
})

test('how near a tail is, and what a debt is worth', () => {
  assert.deepEqual([5, 19, 20, 60, 61].map(tailZone), ['close', 'close', 'good', 'good', 'far'])
  assert.ok(TAIL.hold < TAIL.limit && WATCH.near < WATCH.far)
  assert.deepEqual([-10, 0, 50, 100].map(debtPay), [4200, 4200, 5700, 7200])
})

test('favours, tails and watching move the standing, and the rivals like none of it', () => {
  const nets = createNetworks()
  nets.note('favour', { network: 'ghost' }); assert.equal(nets.standing('ghost'), 8)
  nets.note('refused', { network: 'ghost' }); assert.equal(nets.standing('ghost'), 4)
  nets.note('tail', { network: 'ghost' }); assert.equal(nets.standing('copper'), -2)
})
