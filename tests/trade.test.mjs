// Street trade (public/trade.js, tradeLife.js): prices that change with the day, a market that has enough, and no way to
// make money standing still.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KEY, COUNTERS, SHOPS, STALLS, CAP, WAVE, COST, LOOKS, createTrade, wave, worth } from '../public/trade.js'
import { ITEMS, bootOf, createInventory } from '../public/inventory.js'
import { STANDS } from '../public/traders.js'
import { STOCK } from '../public/nightlife.js'
import { NETWORKS } from '../public/networks.js'
import { FIGURES } from '../public/walkers.js'
import { createHoldup } from '../public/holdups.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const places = NETWORKS.flatMap((n) => n.spots.map((_, i) => ({ id: n.id + '-' + i, network: n.id })))
const cargo = Object.keys(ITEMS).filter((id) => ITEMS[id].kind === 'cargo')

test('the same day and thing is the same price, and it moves with the day', () => {
  const seen = new Set()
  for (let day = 0; day < 400; day++) for (const id of cargo) {
    const w = wave(day, id)
    assert.equal(w, wave(day, id))
    assert.ok(w >= WAVE[0] && w <= WAVE[1])
    seen.add(Math.round(w * 20))
  }
  assert.ok(seen.size >= 10, 'all over the range')
  for (let day = 0; day < 60; day++) for (const s of [-100, 0, 100]) for (const perk of [0, 0.15]) {
    const t = createTrade(null, { day: () => day, standing: () => s, perk: () => perk })
    for (const p of places) for (const id of t.wants(p)) {
      if (t.ask(id, p)) continue
      const x = t.price(id, p) / worth(id)
      assert.ok(x >= CAP[0] - 0.02 && x <= CAP[1] + 0.02, id + ' ' + x)
    }
  }
})

test('twenty sold and they have enough; time brings the price back, over a restart too', () => {
  let played = 1000
  const s = store(), t = createTrade(s, { played: () => played }), p = places.find((x) => x.network === 'silk')
  const first = t.price('phones', p)
  for (let i = 0; i < 20; i++) t.sold('phones')
  assert.ok(t.full('phones'))
  assert.ok(t.price('phones', p) < first * 0.45)
  played += 20 * 60
  const later = createTrade(s, { played: () => played })
  assert.ok(later.price('phones', p) > t.price('phones', p) - 1 && later.price('phones', p) < first)
  played += 200 * 60
  assert.equal(later.price('phones', p), first)
})

test('every kind of cargo has a buyer, and nobody makes money on the spot', () => {
  for (const id of cargo) assert.ok(places.some((p) => COUNTERS[p.network].buys.includes(id)), id)
  for (const c of Object.values(COUNTERS)) for (const id of [...c.buys, ...Object.keys(c.sells)]) assert.ok(ITEMS[id], id)
  for (let day = 0; day < 300; day++) for (const cost of [false, true]) {
    const t = createTrade(null, { day: () => day, standing: () => 100, perk: () => 0.15, cost: () => cost })
    for (const p of places) for (const id of t.stock(p)) assert.ok(t.price(id, p) < t.ask(id, p), p.id + ' ' + id)
    // Nor at one shop's counter.
    for (const [shop, stock] of [['spaza', STOCK.spaza], ['market-night', [...STOCK.market, ...STOCK['market-night']]]])
      for (const id of stock) if (SHOPS[shop].ids.includes(id)) assert.ok(t.price(id, { id: shop, shop }) < ITEMS[id].buy, shop + ' ' + id)
  }
})

test('a full boot across town pays, and never much more than twenty thousand', () => {
  let most = 0, sum = 0, n = 0
  for (let day = 0; day < 365; day++) for (const standing of [0, 100]) {
    const t = createTrade(null, { day: () => day, standing: () => standing, perk: () => (standing ? 0.15 : 0), cost: () => !!standing })
    for (const from of places) {
      let room = bootOf(0), profit = 0
      // The best he can do with what this one sells: the thing with the most in it for its size first.
      const goods = t.stock(from).map((id) => ({ id, best: t.best(id, places.filter((p) => p.id !== from.id)) })).filter((g) => g.best).sort((a, b) => (b.best.price - t.ask(b.id, from)) / ITEMS[b.id].size - (a.best.price - t.ask(a.id, from)) / ITEMS[a.id].size)
      for (const { id, best } of goods) {
        const k = Math.min(ITEMS[id].stack, Math.floor(room / ITEMS[id].size))
        let here = 0, top = 0
        const ask = t.ask(id, from)
        for (let i = 0; i < k; i++) { here += Math.round(best.price * Math.max(0.4, 1 - 0.06 * i)) - Math.round(ask * (1 + 0.03 * i)); top = Math.max(top, here) }
        profit += top
        if (top) room -= k * ITEMS[id].size
      }
      if (!t.stock(from).length) continue
      most = Math.max(most, profit); sum += profit; n++
    }
  }
  if (process.env.MONEY) console.log('full boot: most', most, 'mean', Math.round(sum / n))
  assert.ok(most > 6000 && most <= 22000, 'the best day of the year: ' + most)
  assert.ok(sum / n > 1000, 'and an ordinary one: ' + sum / n)
})

test('what he owns in the boot is there the next time, and nonsense in the save is not', () => {
  const s = store(), t = createTrade(s), inv = createInventory()
  inv.add('smokes', 3, 0)
  t.keep(inv.cargo())
  assert.deepEqual(createTrade(s).boot, { smokes: 3 })
  for (const bad of ['', '[]', 'x', '{"sold":{"phones":"x","__proto__":[1,2]},"boot":{"smokes":999,"pistol":3,"constructor":1},"look":-4}']) {
    const b = createTrade(store({ [KEY]: bad }))
    assert.ok(Number.isFinite(b.price('phones', places.find((p) => p.network === 'silk'))))
    assert.ok((b.boot.smokes ?? 0) <= ITEMS.smokes.stack && !b.boot.pistol && b.look === 0)
  }
})

test('every stall on the kerb has something to sell, and he has a face for every haircut', () => {
  assert.deepEqual(Object.keys(STALLS).sort(), Object.keys(STANDS).sort())
  for (const s of Object.values(STALLS)) for (const r of s.rows) assert.ok(r.item ? ITEMS[r.item]?.buy > 0 : r.price > 0 && ['wash', 'eat', 'boost', 'cut'].includes(r.does), r.name)
  for (const f of LOOKS) assert.ok(FIGURES[f] ?? (Array.isArray(FIGURES) && FIGURES.some((x) => x === f || x.id === f)), f)
  assert.ok(COST < 3200)
})

test('a runner is robbed without a shot: boxed in, three goods at most, and KSS hears of it', () => {
  const job = createHoldup('crew', { random: () => 0.99, network: 'line' }), news = []
  for (let i = 0; i < 200 && job.stage !== 'done'; i++) news.push(...job.frame(0.1, { car: { x: 0, z: 0, speed: 0 }, targets: { runner: { x: 5, z: 0, speed: 0 } } }))
  assert.equal(job.stage, 'done')
  assert.ok(news.some((n) => n.type === 'holdup-alarm' && n.heat === 3))
  assert.ok(job.take.items[0].n <= 3 && ITEMS[job.take.items[0].id].kind === 'cargo')
  assert.match(readFileSync(new URL('../public/gunwork.js', import.meta.url), 'utf8'), /const holdupKind = crew \? 'crew'/, 'and somebody starts them')
  assert.match(readFileSync(new URL('../public/gunwork.js', import.meta.url), 'utf8'), /job = createHoldup\(holdupKind, \{ random, network: crew\?\.network/, 'with the crew network')
})
