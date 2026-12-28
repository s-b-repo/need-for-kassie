// The small things that pay off: the slim jim, the jammer, a minister's dossier, the people at the robots, a good
// name (public/handy.js, handylife.js), and that nothing in the pockets is without an effect any more.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JIM, SEAT, JAM, DOSSIER, FROM_ROBOT, createJim, createDossiers, lenient, looking, price } from '../public/handy.js'
import { ITEMS, LAWS, createInventory } from '../public/inventory.js'
import { STOCK } from '../public/nightlife.js'
import { ITEMS as SOLD, KINDS, createRobots } from '../public/robots.js'
import { STATE, TIERS, createBlueLights } from '../public/bluelights.js'
import { createReputation } from '../public/reputation.js'
import { createHandyLife } from '../public/handylife.js'
import { createWanted } from '../public/wanted.js'
import { createPrompts } from '../public/prompts.js'
import { blueside } from '../public/blueside.js'
import { Pursuit } from '../public/roam.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const seeded = (a = 7) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const source = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')
const open = (jim, key, played) => { assert.ok(jim.begin(key)); let r = null; for (let i = 0; !r && i < 1000; i++) r = jim.frame(0.1, key, played); return r }

test('a parked car takes six seconds beside it, once, and driving off is the way out', () => {
  const jim = createJim({ random: () => 0.9 })
  assert.equal(jim.frame(1, 'a', 0), null, 'nothing goes on by itself')
  assert.ok(jim.begin('a') && !jim.begin('b'), 'one at a time')
  assert.equal(jim.frame(5.9, 'a', 0), null)
  const r = jim.frame(0.2, 'a', 0)
  assert.ok(r.cash >= JIM.cash[0] && r.cash <= JIM.cash[1] && r.cash % 10 === 0)
  assert.ok(jim.done('a') && !jim.begin('a'), 'the same car is empty')
  assert.ok(jim.begin('b'))
  assert.deepEqual(jim.frame(0.1, null, 0), { left: true })
  assert.ok(!jim.done('b') && jim.begin('b'), 'he may come back to one he never opened')
})

test('one in four screams, more of them when he goes down the whole street, and it is no living', () => {
  const random = seeded(), tally = { alarm: 0, cash: 0, thing: 0 }
  let took = 0
  for (let i = 0; i < 4000; i++) {
    const jim = createJim({ random }), r = open(jim, 'x', 0)
    tally[r.alarm ? 'alarm' : r.cash ? 'cash' : 'thing']++
    took += r.cash ?? 0
    if (r.thing) assert.ok(ITEMS[r.thing]?.pocket, r.thing)
  }
  assert.ok(Math.abs(tally.alarm / 4000 - JIM.alarm) < 0.03)
  assert.ok(Math.abs(tally.thing / 4000 - 0.75 * JIM.thing) < 0.03)
  const each = took / 4000 - (tally.alarm / 4000) * ITEMS.slimjim.buy
  assert.ok(each > 60 && each < 400, 'a car is worth a little after the tools it costs: ' + each)
  // Ten in a row on one street: the alarms catch up with him.
  const jim = createJim({ random })
  for (let i = 0; i < 10; i++) open(jim, 'c' + i, 100)
  assert.equal(jim.risk(100), JIM.most)
  assert.equal(jim.risk(100 + JIM.within + 1), JIM.alarm, 'ten minutes later it is an ordinary street again')
  assert.ok(SEAT.every(([id, w]) => ITEMS[id] && w > 0))
})

test('a dossier in the pocket keeps its worth, and what a search takes is gone', () => {
  const s = store(), d = createDossiers(s)
  assert.ok(d.keep({ amount: 6500, title: 'Deputy' }) && d.keep({ amount: 24000, title: 'Cabinet' }) && d.keep({ amount: 12500, title: 'Minister' }))
  assert.ok(!d.keep({ amount: 1, title: 'one too many' }))
  assert.deepEqual(createDossiers(s).list.map((x) => x.title), ['Cabinet', 'Minister', 'Deputy'])
  assert.equal(price(d.list[0], 'papers'), 24000)
  assert.equal(price(d.list[0], 'network'), 24000 * DOSSIER.network)
  assert.equal(d.take(false).title, 'Deputy', 'a favour costs the cheapest')
  assert.equal(d.take().title, 'Cabinet', 'a sale is the dearest')
  d.fit(0)
  assert.deepEqual(createDossiers(s).list, [])
  // A save from somewhere else does no harm.
  for (const bad of ['{', '{"list":4}', '{"list":[null,{"amount":-4},{"amount":"x"}]}']) assert.deepEqual(createDossiers(store({ 'need-for-kassie:dossiers:1': bad })).list, [])
  assert.equal(createDossiers(null).keep({ amount: 5, title: 'x' }), true)
})

test('it is a thing in the pocket that a search finds, never one a shop sells', () => {
  assert.ok(LAWS[ITEMS.dossier.law] && ITEMS.dossier.stack === DOSSIER.most)
  assert.ok(!Object.values(STOCK).flat().includes('dossier'))
  const inv = createInventory(store())
  inv.add('dossier', 1, 1)
  const r = inv.use('dossier')
  assert.ok(r.ok && r.event === 'dossier' && inv.count('dossier') === 1, 'looking at it does not use it up')
})

test('everything in the pockets that does something has somebody who does it', () => {
  const world = source('world.js'), life = source('handylife.js') + source('kss.js') + source('forecourt.js')
  for (const [id, item] of Object.entries(ITEMS)) if (item.use?.event) assert.match(world + life, new RegExp("ev(ent)? [!=]== '" + item.use.event + "'"), id + ': ' + item.use.event)
  // The tools are on the market table at night, now that they work.
  for (const id of ['slimjim', 'jammer']) assert.ok(STOCK['market-night'].includes(id), id)
})

test('what the vendors sell that fits in a pocket ends up there', () => {
  for (const [sold, id] of Object.entries(FROM_ROBOT)) { assert.ok(SOLD.includes(sold), sold); assert.ok(ITEMS[id].pocket && ITEMS[id].use, id) }
  assert.ok(KINDS.includes('washer') && typeof createRobots === 'function')
})

test('a good name: a small chance, never more than one in five', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9, undefined].map(lenient), [0, 0.05, 0.1, 0.15000000000000002, 0.2, 0.2, 0])
  assert.equal(looking(0), 'nobody is looking')
  assert.equal(looking(1), 'one person is looking')
  assert.equal(looking(3), '3 people are looking')
  assert.ok(JAM.radio === 10 && JAM.firm === 60)
})

test('the street name counts all eight stars', () => {
  const at = (peak) => { const r = createReputation(store()); return r.note('escaped', { peak }).score }
  assert.equal(at(5), 50)
  assert.equal(at(8), 80)
  assert.equal(at(12), 80)
  const r = createReputation(store())
  r.note('escaped', { peak: 8 }); r.note('escaped', { peak: 8 })
  assert.equal(r.note('busted', { peak: 8 }).gained, -55)
})

// One straight main road, for a convoy to come down.
function road(len = 3000) {
  const e = { a: 'a', b: 'b', pts: [0, 0, 0, -len], cum: [0, len], len, kind: 0, width: 10, flags: 0, dead: false }
  return {
    nodes: new Map([['a', { key: 'a', x: 0, z: 0, edges: [e] }], ['b', { key: 'b', x: 0, z: -len, edges: [e] }]]),
    nearestRoad: (x, z, reach, ok) => ((ok && !ok(e)) || Math.abs(x) > reach ? null : { e, x: 0, z: Math.min(0, Math.max(-len, z)), s: Math.max(0, Math.min(len, -z)), h: 0, d: Math.abs(x) }),
    offRoad: () => 0, inWater: () => false, inBuilding: () => null, down: new Set(), surface: () => ({ y: 0, e }), terrain: { height: () => 0 }, collide: () => null,
  }
}

test('the president comes by for somebody with a thick docket, one convoy in thirty or so, for what the papers pay', () => {
  const car = { x: 0, z: -2000, h: 0, speed: 20 }
  const met = (docket, n) => {
    const vip = createBlueLights(road(), { random: seeded(3) }), seen = {}
    vip.docket = docket
    for (let i = 0; i < n; i++) {
      for (let k = 0; !vip.on && k < 20000; k++) vip.frame(0.25, car, 0)
      seen[vip.tier] = (seen[vip.tier] ?? 0) + 1
      if (vip.tier === 'state') assert.equal(vip.dossier, STATE.met)
      else assert.equal(vip.dossier, TIERS[vip.tier].dossier)
      vip.clear()
    }
    return seen
  }
  const many = met(3, 700)
  assert.ok(many.state >= 8 && many.state <= 40, JSON.stringify(many))
  assert.ok(!met(2, 300).state)
  const vip = createBlueLights(road(), { random: seeded(3) })
  vip.spawn(car, 'state', { forced: true, ahead: 200 })
  assert.equal(vip.dossier, TIERS.state.dossier, 'the one the big contract is about keeps its price')
})

test('a jammed recovery firm turns round and stays away', () => {
  const chase = new Pursuit(road())
  chase.units.push({ firm: 'recovery' }, { firm: 'response' }, { kind: 'patrol' })
  chase.taken = true
  assert.equal(chase.unhook(60), 1)
  assert.equal(chase.units.length, 2)
  assert.equal(chase.firmIn, 60)
  chase.taken = false; chase.firmIn = 3
  assert.equal(chase.unhook(60), 0)
  assert.equal(chase.firmIn, 3, 'nobody was coming')
})

// The world as far as handylife.js looks at it.
function world({ people = [], cash = 0, random = () => 0.9, traffic = { n: 0, kind: [], x: [], z: [] } } = {}) {
  const said = [], paid = [], filed = [], raised = [], bubbles = [], notes = [], storage = store()
  const el = (tag, cls = '', text = '') => ({ tag, cls, text, dataset: {}, kids: [], append(...k) { this.kids.push(...k) } })
  const w = { said, paid, filed, raised, bubbles, notes, parked: { key: 'one', x: 2, y: 0, z: 0, h: 0 }, panel: null, clock: 0 }
  const h = {
    storage, random, car: { x: 0, z: 0, h: 0, speed: 0 }, tools: { parked: false, tracked: false, hint: null }, traffic,
    chase: { heat: 0, jammed: 0, unhook: () => 1 }, docket: createWanted(store()), city: { blocked: () => false }, money: (n) => 'R' + n,
    walkers: { people }, scene: { add() {}, remove() { w.gone = true } }, crimes: { state: { rank: 2, title: 'Street guardian' } },
    nightOut: { inv: createInventory(store()) }, build: { vehicle: 1 }, mesh: { userData: { dirt: (n) => { w.dirt = n } } },
    stage: { play() {} }, streetTalk: { say: (p, text) => bubbles.push(text) }, quiet: () => !w.busy, parkedBy: () => w.parked,
    get now() { return w.clock }, get played() { return w.clock }, el, chip: (a, b) => a + ': ' + b,
    say: (t) => said.push(t), sayNow: (t) => said.push(t), pay: (n, label, from) => paid.push([n, label, from]), filed: (id) => filed.push(id), raiseChase: (n) => raised.push(n),
    button: (text, fn, cls = '') => Object.assign(el('button', cls, text), { fn }), panel: (title, rows) => { w.panel = { title, rows } }, closePanel() { w.panel = null },
    nets: { list: [{ id: 'silk', name: 'Silk Purse', standing: 12, influence: 0.4 }, { id: 'ghost', name: 'Ghost Plates', standing: -80, influence: 1 }], note: (k, o) => { notes.push([k, o.network]); return [] } }, netNews() {},
    features: { get: () => ({ heardOf: (k) => notes.push(['captain', k]) }) },
  }
  h.prompts = createPrompts({ now: () => w.clock })
  w.h = h
  w.life = createHandyLife(h)
  w.run = (seconds) => { for (let t = 0; t < seconds; t += 0.1) { w.clock += 0.1; h.prompts.frame(0.1); w.life.frame(0.1) } }
  w.press = (word) => { const b = w.panel.rows.find((r) => r.tag === 'button' && (r.text + r.kids.map((k) => k.text).join(' ')).includes(word)); assert.ok(b && !b.disabled, word); b.fn() }
  return w
}
const man = (x, z = 0) => ({ x, z, state: 'up' })

test('on a quiet street a slim jim pays; with somebody looking it brings two stars and the charge', () => {
  const w = world(), inv = w.h.nightOut.inv
  inv.add('slimjim', 1, 1)
  w.run(1)
  assert.ok(w.h.tools.parked && /A parked car beside you, and nobody is looking/.test(w.h.tools.hint('slimjim')))
  assert.ok(w.said.some((s) => /slim jim in your pocket/.test(s)), 'said once, the first time it could be used')
  assert.ok(w.life.item('unlock'))
  w.run(3)
  assert.match(w.said.at(-1), /Opening it .* nobody is looking/)
  w.run(4)
  assert.equal(w.paid.length, 1)
  assert.deepEqual([w.filed, w.raised, inv.count('slimjim')], [[], [], 1])
  w.life.item('unlock')
  assert.equal(w.said.at(-1), 'You have been in that one')
  // The next one, and a man on the corner this time.
  w.parked = { key: 'two', x: 2, y: 0, z: 0, h: 0 }
  w.h.walkers.people.push(man(20), man(60))
  w.life.item('unlock')
  w.run(3)
  assert.match(w.said.at(-1), /one person is looking/)
  w.run(4)
  assert.deepEqual([w.filed, w.raised, w.bubbles.length, w.paid.length], [['law:break-in-tools'], [2], 1, 2])
})

test('driving off costs nothing, and an alarm costs the tool and is heard further', () => {
  const w = world({ random: () => 0 }), inv = w.h.nightOut.inv
  inv.add('slimjim', 2, 1)
  w.life.item('unlock')
  w.run(2)
  w.h.car.speed = 6
  w.run(1)
  assert.match(w.said.at(-1), /drove off/)
  assert.deepEqual([inv.count('slimjim'), w.paid.length], [2, 0])
  w.h.car.speed = 0
  w.h.walkers.people.push(man(60))
  w.life.item('unlock')
  w.run(7)
  assert.ok(w.said.some((s) => /The alarm/.test(s)))
  assert.deepEqual([inv.count('slimjim'), w.paid.length, w.raised], [1, 0, [2]], 'sixty metres off is near enough for an alarm')
  w.busy = true
  w.life.item('unlock')
  assert.equal(w.said.at(-1), 'Not now')
})

test('the jammer, the vendor and the washer', () => {
  const w = world(), inv = w.h.nightOut.inv
  w.h.chase.heat = 3
  w.run(1)
  assert.ok(w.h.tools.tracked)
  assert.ok(w.life.item('jam'))
  assert.equal(w.h.chase.jammed, JAM.radio)
  assert.match(w.said.at(-1), /dead for 10 seconds. The recovery firm has lost you/)
  w.life.heard('robot-thanks', { kind: 'vendor', item: 'peanuts' })
  assert.equal(inv.count('peanuts'), 1)
  w.life.heard('robot-thanks', { kind: 'vendor', item: 'roses' })
  w.life.heard('robot-thanks', { kind: 'washer' })
  assert.equal(w.dirt, 0)
  assert.equal(w.life.tune('lenient', 0), 0.1)
  assert.match(w.life.menu()[0].rows[0], /Street guardian .* 10%/)
  assert.ok(!w.life.item('bluelight'))
  w.life.dispose()
  assert.ok(w.gone)
})

test('a dossier: sold on the spot unless he keeps it, and the money comes exactly once however the question ends', () => {
  for (const how of ['sell', 'nothing', 'gone', 'leave']) {
    const w = world()
    let sold = 0
    assert.ok(w.life.dossier({ amount: 12500, title: 'The Minister of Potholes' }, () => sold++))
    assert.equal(sold, 0)
    if (how === 'sell') w.h.prompts.answer(0)
    if (how === 'gone') w.h.prompts.clear()
    if (how === 'leave') w.life.dispose()
    w.run(40)
    assert.equal(sold, 1, how)
  }
  const w = world(), inv = w.h.nightOut.inv
  let sold = 0
  w.life.dossier({ amount: 12500, title: 'The Minister of Potholes' }, () => sold++)
  // Any panel he opens while he thinks about it saves the game; that is not an answer.
  globalThis.document = { hidden: false }
  w.life.save()
  assert.equal(sold, 0)
  w.h.prompts.answer(1)
  w.run(40)
  assert.deepEqual([sold, inv.count('dossier'), w.life.dossiers.list.length], [0, 1, 1])
  // The page went away: sold, and no card is left to keep it as well.
  w.life.dossier({ amount: 9000, title: 'The Minister of Pylons' }, () => sold++)
  document.hidden = true
  w.life.save()
  delete globalThis.document
  assert.deepEqual([sold, w.h.prompts.current], [1, null])
  w.run(40)
  assert.deepEqual([sold, inv.count('dossier')], [1, 1])
  // No room for a third kind of trouble: then it is sold as it always was.
  inv.add('dossier', 2, 1)
  assert.equal(w.life.dossier({ amount: 1, title: 'x' }, () => {}), false)
})

test('what he kept goes to the papers, to a network that likes him, off the docket, or to the captain', () => {
  const w = world(), inv = w.h.nightOut.inv, keep = (amount) => { w.life.dossier({ amount, title: 'Minister ' + amount }, () => {}); w.h.prompts.answer(1); w.run(1) }
  keep(12500); keep(6500)
  assert.ok(w.life.item('dossier'))
  assert.match(JSON.stringify(w.panel.rows.map((r) => r.kids?.map((k) => k.text))), /R12500.*Silk Purse  ·  R20000/)
  assert.ok(w.panel.rows.find((r) => r.dataset?.key === '3').disabled, 'there is nothing on the docket yet')
  w.press('Silk Purse')
  assert.deepEqual(w.paid.at(-1), [20000, 'Minister dossier, to Silk Purse', 'crews'])
  assert.deepEqual([w.notes, inv.count('dossier'), w.panel], [[['cargo', 'silk']], 1, null])
  while (w.h.docket.level < 2) w.h.docket.note('escaped', { peak: 8 })
  w.life.item('dossier')
  w.press('docket')
  assert.deepEqual([w.h.docket.level, inv.count('dossier'), w.life.dossiers.list.length], [1, 0, 0])
  // For the captain, when there is something to make up for.
  blueside.reset()
  blueside.join('court')
  try {
    blueside.suspect('tip'); blueside.suspect('crew')
    const at = blueside.suspicion
    keep(9000)
    w.life.item('dossier')
    w.press('Hand it to')
    assert.equal(blueside.suspicion, at - 25)
    keep(9000)
    w.life.item('dossier')
    w.press('Silk Purse')
    assert.deepEqual(w.notes.at(-1), ['captain', 'network'], 'and she hears of the other kind of buyer')
  } finally { blueside.reset() }
})
