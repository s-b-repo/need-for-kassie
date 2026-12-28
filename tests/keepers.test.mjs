import test from 'node:test'
import assert from 'node:assert/strict'
import { KEEPERS, keeperAt, createCounter, SAUCE_EVERY, createKeepers, createPot, momentOf, LEVELS, MOST, GAP, BOOK, RUN, HIDE, KEEPERS_KEY } from '../public/keepers.js'
import { TALK } from '../public/keepertalk.js'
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

const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

test('every keeper has something to say to every arrival, at every level, and about the others', () => {
  const parts = ['stars', 'fresh', 'wreck', 'dark', 'night', 'rain', 'taxi', 'known', 'gossip', 'full', 'half'], single = ['regular', 'family', 'counter', 'credit', 'due', 'late', 'paid', 'behind', 'run', 'none'], seen = new Set()
  for (const k of KEEPERS) {
    const t = TALK[k.id]
    assert.deepEqual(Object.keys(t).sort(), [...parts, ...single].sort(), k.id)
    for (const p of parts) assert.ok(t[p].length >= 2, k.id + p)
    for (const line of [...parts.flatMap((p) => t[p]), ...single.map((p) => t[p])]) {
      assert.ok(line.length < 170 && !/undefined|  /.test(line) && line.startsWith('“') && line.includes('”'), line)
      assert.ok(!seen.has(line), 'said by two: ' + line)
      seen.add(line)
    }
    assert.ok(t.run.includes('{to}'))
    // Gossip names somebody who exists.
    for (const g of t.gossip) assert.ok(/Emeka|Craig|Kobus|Yusuf|Blessing|Marlene|Thandi/.test(g), g)
  }
  assert.equal(momentOf({ heat: 2, damage: 1, wet: 1 }), 'stars')
  assert.equal(momentOf({ damage: 0.6, wet: 1 }), 'wreck')
  assert.equal(momentOf({ hour: 1 }), 'night')
  assert.equal(momentOf({ hour: 23 }), '')
  assert.equal(momentOf({ taxi: true }), 'taxi')
})

test('visits come from purchases, one a visit, and the discount never passes a fifth', () => {
  let t = 1000
  const box = store(), k = createKeepers(box, { played: () => t }), ups = []
  assert.equal(k.off('kobus'), 0)
  for (let i = 0; i < 60; i++) {
    const r = k.bought('kobus')
    if (r.up) ups.push([k.visits('kobus'), r.up, k.off('kobus')])
    assert.equal(k.bought('kobus').up, 0)
    assert.equal(k.visits('kobus'), i + 1, 'a second beer is the same visit')
    assert.ok(k.off('kobus') <= MOST)
    t += GAP
  }
  assert.deepEqual(ups, [[5, 1, 0.1], [15, 2, 0.15], [40, 3, 0.2]])
  assert.equal(k.bought('nobody').up, 0)
  assert.equal(createKeepers(box, { played: () => t }).visits('kobus'), 60)
  k.sulk(['kobus', 'craig'], 3600)
  assert.ok(Math.abs(k.off('kobus') - 0.15) < 1e-9)
  assert.equal(k.off('craig'), 0, 'never a surcharge')
  t += 3601
  assert.equal(k.off('kobus'), 0.2)
})

test('buying cheaply here and selling elsewhere is no business', () => {
  for (const [id, it] of Object.entries(ITEMS)) if (it.sell && it.buy) assert.ok(it.sell < it.buy * (1 - MOST), id)
})

test('the book: five hundred at most, an hour to pay, and a level lost by who does not', () => {
  let t = 0
  const box = store({ [KEEPERS_KEY]: JSON.stringify({ visits: { thandi: 16, craig: 6 } }) }), k = createKeepers(box, { played: () => t })
  assert.equal(k.room('craig'), 0, 'a regular has no page yet')
  assert.equal(k.lend('craig', 10), false)
  assert.equal(k.room('thandi'), BOOK.most)
  assert.ok(k.lend('thandi', 300) && !k.lend('thandi', 201) && k.lend('thandi', 200))
  assert.deepEqual([k.owed('thandi'), k.room('thandi')], [500, 0])
  assert.equal(k.settle('thandi'), 500)
  assert.equal(k.settle('thandi'), 0)
  k.lend('thandi', 120)
  t = BOOK.time - BOOK.warn + 1
  assert.deepEqual(k.frame(), [{ type: 'due', id: 'thandi', rand: 120 }])
  assert.deepEqual(k.frame(), [])
  t = BOOK.time + 1
  // Also after a restart, and only once.
  const again = createKeepers(box, { played: () => t })
  assert.deepEqual(again.frame(), [{ type: 'late', id: 'thandi', rand: 120 }])
  assert.deepEqual(again.frame(), [])
  assert.equal(LEVELS[again.level('thandi')].name, 'A regular')
  assert.equal(again.owed('thandi'), 120, 'and it is still owed')
  assert.equal(again.room('thandi'), 0)
  assert.equal(again.hello(KEEPERS.find((x) => x.id === 'thandi')), TALK.thandi.late)
  again.settle('thandi')
  assert.notEqual(again.hello(KEEPERS.find((x) => x.id === 'thandi')), TALK.thandi.late)
})

test('the pot: an ordinary corner spills nothing, and what is lost never pays', () => {
  const calm = createPot('kobus')
  for (let i = 0; i < 6000; i++) calm.frame(0.1, Math.sin(i / 20) * 3.4)
  assert.equal(calm.pay(), RUN.base + 100 * RUN.per)
  for (const { id } of KEEPERS) {
    const pot = createPot(id)
    let pay = pot.pay()
    for (let i = 0; i < 400; i++) {
      if (i % 40 === 0) pot.knock(3)
      pot.frame(0.05, 7)
      assert.ok(pot.pay() <= pay && pot.left >= 0)
      pay = pot.pay()
      assert.equal(pot.refused, pot.percent < 30)
      assert.equal(pay === 0, pot.refused)
    }
    assert.ok(pot.refused, id)
  }
  // A drive with a few brave corners still brings most of it.
  const brave = createPot('marlene')
  for (let i = 0; i < 12; i++) for (let j = 0; j < 20; j++) brave.frame(0.05, 5.5)
  assert.ok(brave.percent > 45 && brave.percent < 95, String(brave.percent))
  brave.knock(0.4)
  const was = brave.left
  brave.knock(2)
  assert.ok(brave.left < was - 5)
})

test('one run a keeper every twenty minutes, one hiding place every ten, and all seven sauces once', () => {
  let t = 0
  const box = store({ [KEEPERS_KEY]: JSON.stringify({ visits: { emeka: 15 } }) }), k = createKeepers(box, { played: () => t })
  assert.ok(k.canRun('emeka') && k.canHide('emeka') && !k.canHide('craig'))
  k.ran('emeka'); k.hid('emeka')
  assert.ok(!k.canRun('emeka') && k.canRun('craig') && !k.canHide('emeka'))
  t = HIDE.every
  assert.ok(k.canHide('emeka') && !k.canRun('emeka'))
  t = RUN.every
  assert.ok(k.canRun('emeka'))
  k.delivered(84); k.delivered(61)
  assert.deepEqual([k.runs, k.best], [2, 84])
  let boss = 0
  for (const round of [1, 2]) for (const { id } of KEEPERS) boss += k.taste(id).boss
  assert.equal(boss, 1)
  assert.ok(k.boss && createKeepers(box, { played: () => t }).boss)
})

test('a damaged book of keepers opens', () => {
  for (const bad of ['', '{', '[]', '3', '{"visits":[1],"book":{"thandi":"x"},"sauces":"all","sulk":4}', '{"visits":{"thandi":"many","nobody":9},"book":{"thandi":[900,null,7]}}']) {
    const k = createKeepers(store({ [KEEPERS_KEY]: bad }), { played: () => 10 })
    assert.equal(k.visits('thandi'), 0)
    assert.ok(k.owed('thandi') <= BOOK.most)
    k.frame()
    k.bought('thandi')
    assert.equal(k.visits('thandi'), 1)
  }
})
