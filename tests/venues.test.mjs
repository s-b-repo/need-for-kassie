import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMembers, KINDS, MENU, ORDER, LAWS, LIMIT, visible, isOpen, price, createBlood, impair, drunkEffect, breathTest, breathOf, roadside, lift, createVisit } from '../public/venues.js'

const seq = (...v) => { let i = 0; return () => v[i++ % v.length] }
const wallet = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })

test('venue kinds: adult kinds only at the strong rating, every menu item exists', () => {
  assert.deepEqual(ORDER, ['tavern', 'pub', 'club', 'cannabis', 'strip', 'parlour'])
  for (const [id, k] of Object.entries(KINDS)) {
    for (const m of k.menu) assert.ok(MENU[m], `${id} sells ${m}`)
    assert.equal(k.hours.length, 7)
    assert.equal(visible(id, 'strong'), true)
    assert.equal(visible(id, 'mild'), !k.adult)
    assert.equal(visible(id, 'clean'), !k.adult)
  }
  assert.equal(KINDS.strip.adult && KINDS.parlour.adult, true)
  for (const m of Object.values(MENU)) if (m.kind === 'service') assert.equal(m.adult, true)
})

test('opening hours: late shifts run past midnight into the next day', () => {
  assert.equal(isOpen('club', 23, 5), true) // Friday night
  assert.equal(isOpen('club', 3, 6), true) // Saturday 03:00, Friday's shift
  assert.equal(isOpen('club', 4.5, 6), false)
  assert.equal(isOpen('club', 23, 2), false) // Tuesday: closed
  assert.equal(isOpen('cannabis', 10, 0), true)
  assert.equal(isOpen('cannabis', 18, 0), false) // Sunday closes at 17:00
  assert.equal(isOpen('tavern', 1, 6), true) // Friday runs to 02:00
  assert.equal(isOpen('tavern', 1, 3), false)
})

test('prices: markup by kind, services at a flat price', () => {
  assert.equal(price('tavern', 'dumpie'), 20)
  assert.equal(price('club', 'dumpie'), 40)
  assert.equal(price('strip', 'dumpie'), 50)
  assert.equal(price('parlour', 'extra'), 1500)
  assert.equal(price('pub', 'nothing'), null)
})

test('blood alcohol: Widmark peak, food lowers it, and it burns off at 0.015 an hour', () => {
  const b = createBlood({ weight: 78 })
  b.drink(MENU.quart.grams * 2)
  b.step(1)
  const peak = b.bac
  assert.ok(peak > 0.08 && peak < 0.13, `two quarts on an empty stomach: ${peak}`)
  const fed = createBlood({ weight: 78 }).eat(0.3).drink(MENU.quart.grams * 2)
  fed.step(1)
  assert.ok(fed.bac < peak, 'food lowers the peak')
  const before = b.bac
  b.step(1)
  assert.ok(Math.abs(before - b.bac - 0.015) < 0.004, `burns off about 0.015/h: ${before} → ${b.bac}`)
  for (let i = 0; i < 12; i++) b.step(1)
  assert.equal(b.bac, 0)
  const round = createBlood().drink(30); round.step(0.5)
  assert.equal(round.since, 0.5)
  const fx = drunkEffect(round, {})
  assert.equal(fx.age, 75); assert.ok(fx.left > 0)
  const again = createBlood().load(JSON.parse(JSON.stringify(createBlood().drink(20).save())))
  assert.equal(again.stomach, 20)
})

test('impairment: nothing below 0.02, three levels, worse with more', () => {
  assert.equal(impair(0.01).level, 0)
  assert.equal(impair(0.03).level, 1)
  assert.equal(impair(0.09).level, 2)
  assert.equal(impair(0.2).level, 3)
  assert.ok(impair(0.2).steer < impair(0.05).steer)
  assert.ok(impair(0.2).lag > impair(0.05).lag)
  assert.equal(drunkEffect(0.01), null)
  const e = drunkEffect(0.1, { name: 'Drunk' })
  assert.equal(e.id, 'drunk'); assert.equal(e.level, 2); assert.ok(e.left > 0); assert.equal(e.effect.name, 'Drunk')
})

test('breathalyser: SA limits for ordinary and professional drivers', () => {
  assert.ok(Math.abs(breathOf(LIMIT.blood) - 0.24) < 0.005)
  assert.ok(Math.abs(breathOf(LIMIT.professional) - 0.1) < 0.006)
  const mid = () => 0.5
  assert.equal(breathTest(0.04, { random: mid }).over, false)
  assert.equal(breathTest(0.04, { professional: true, random: mid }).over, true)
  assert.equal(breathTest(0.04, { professional: true, random: mid }).law, 'drunk-driving')
  assert.equal(breathTest(0.08, { random: mid }).over, true)
  assert.deepEqual(roadside({ bac: 0.01, random: mid }), [])
  assert.equal(roadside({ bac: 0.1, random: mid })[0].law, 'drunk-driving')
  assert.equal(roadside({ stoned: 2, random: () => 0.1 })[0].law, 'drug-driving')
  for (const id of ['drunk-driving', 'drug-driving', 'paying-for-sex']) assert.ok(LAWS[id].points > 0)
})

test('a night out: door fee, drinks into the blood, the bouncer, leaving', () => {
  const w = wallet(500), b = createBlood()
  const v = createVisit('club', { wallet: w, blood: b, hour: 23, day: 6, random: () => 0 })
  const e = v.enter()
  assert.equal(e.ok, true); assert.equal(e.fee, 100); assert.equal(w.cash, 400)
  assert.match(e.line, /^venue-club-welcome-0\d$/)
  const o = v.order('double')
  assert.equal(o.ok, true); assert.equal(o.cost, 75); assert.ok(b.stomach > 0)
  assert.equal(v.order('extra').ok, false, 'clubs do not sell that')
  const l = v.leave()
  assert.equal(l.spent, 175); assert.equal(l.drinks, 1)
  assert.equal(createVisit('club', { hour: 14, day: 3 }).enter().reason, 'closed')
  const drunk = createBlood(); drunk.drink(120); drunk.step(2)
  assert.equal(createVisit('club', { blood: drunk, hour: 23, day: 6, wallet: wallet(500) }).enter().reason, 'drunk')
  assert.equal(createVisit('club', { hour: 23, day: 6, wallet: wallet(20) }).enter().reason, 'cash')
})

test('cannabis lounge: membership once, the pre-roll is EFFECTS.mellow, the edible comes later', () => {
  const members = new Set(), w = wallet(1000), b = createBlood()
  const v = createVisit('cannabis', { wallet: w, blood: b, members, hour: 12, day: 2 })
  assert.equal(v.enter().fee, 150)
  assert.equal(createVisit('cannabis', { wallet: w, members, hour: 12, day: 2 }).enter().fee, 0)
  assert.equal(v.order('preroll').effect, 'mellow')
  const ed = v.order('edible')
  assert.equal(ed.effect, undefined)
  assert.deepEqual(b.step(0.3), [])
  assert.deepEqual(b.step(0.4), ['mellow'])
})

test('adult kinds: hidden below strong, off-screen services, a raid charges the client', () => {
  assert.equal(createVisit('strip', { rating: 'mild', hour: 22, day: 5, wallet: wallet(5000) }).enter().reason, 'rating')
  const v = createVisit('strip', { rating: 'strong', hour: 22, day: 5, wallet: wallet(5000), random: () => 0.9 })
  assert.equal(v.enter().ok, true)
  assert.ok(v.menu().some((m) => m.id === 'dance'))
  const d = v.order('dance')
  assert.equal(d.fade, true); assert.ok(d.text.length > 20)
  assert.equal(v.tip(5).ok, false)
  assert.equal(v.tip(50).ok, true)
  const p = createVisit('parlour', { rating: 'strong', hour: 22, day: 5, wallet: wallet(5000), random: seq(0.01) })
  p.enter()
  const x = p.order('extra')
  assert.equal(x.fade, false, 'a raid interrupts'); assert.equal(x.raid, true); assert.equal(x.law, 'paying-for-sex')
  assert.ok(!/worker|therapist|receptionist/i.test(x.law))
  const mild = createVisit('pub', { rating: 'mild', hour: 20, day: 5, wallet: wallet(500) })
  mild.enter()
  assert.ok(mild.menu().every((m) => !MENU[m.id].adult))
})

test('the after-texts stay non-explicit', () => {
  const banned = /\b(naked|nude|sex|breast|genital|orgasm|penis|vagina|thrust|moan)\w*/i
  const v = createVisit('parlour', { rating: 'strong', hour: 22, day: 5, wallet: wallet(1e6), random: seq(0.5, 0.99) })
  v.enter()
  for (let i = 0; i < 6; i++) for (const id of ['massage', 'extra']) assert.ok(!banned.test(v.order(id).text))
  const s = createVisit('strip', { rating: 'strong', hour: 22, day: 5, wallet: wallet(1e6), random: seq(0.1, 0.9) })
  s.enter()
  for (let i = 0; i < 4; i++) for (const id of ['dance', 'booth']) assert.ok(!banned.test(s.order(id).text))
})

test('a lift home', () => {
  assert.equal(lift(0), 35)
  assert.equal(lift(10000), 155)
  assert.ok(lift(10000, { night: true }) > lift(10000))
})

test('venues.json: built for this map pack, rows by kind only, no names', async () => {
  const { readFileSync } = await import('node:fs')
  const doc = JSON.parse(readFileSync(new URL('../public/map/venues.json', import.meta.url)))
  const index = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url)))
  assert.equal(doc.stamp, index.stamp, 'rerun node tools/venues.mjs after a pack rebuild')
  for (const k of doc.kinds) assert.ok(KINDS[k], k)
  const count = {}
  for (const r of doc.places) {
    assert.equal(r.length, 4)
    const [k, x, z, s] = r
    assert.ok(doc.kinds[k]); count[doc.kinds[k]] = (count[doc.kinds[k]] ?? 0) + 1
    assert.ok(Math.abs(x) < 100000 && Math.abs(z) < 130000)
    assert.ok(s === -1 || typeof doc.suburbs[s] === 'string')
  }
  assert.ok(count.cannabis >= 10 && count.strip >= 2 && count.parlour >= 1, JSON.stringify(count))
  // Suburb names only: no business words.
  for (const s of doc.suburbs) assert.match(s, /^[A-Z][a-z]+( [A-Z][a-z]+)*$/)
  assert.ok(!/bud ?box|teazers|palace/i.test(JSON.stringify(doc)))
})

test('memberships are saved, only for kinds that sell them', () => {
  const data = {}, storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v } }
  const m = createMembers(storage)
  m.add('cannabis'); m.add('club')
  assert.equal(createMembers(storage).has('cannabis'), true)
  assert.equal(createMembers(storage).has('club'), false)
  data['need-for-kassie:venues:1'] = 'not json'
  assert.equal(createMembers(storage).has('cannabis'), false)
})

test('a quart to take away is an inventory item for the thirsty cop', async () => {
  const { ITEMS } = await import('../public/inventory.js')
  const v = createVisit('tavern', { wallet: wallet(100), hour: 14, day: 3 })
  v.enter()
  const r = v.order('takeaway')
  assert.equal(r.give, 'quart'); assert.ok(ITEMS.quart, 'inventory.js has the quart')
  for (const m of Object.values(MENU)) if (m.give) assert.ok(ITEMS[m.give], m.give)
})

test('the club dance-off: once a visit, and a win pays into the wallet', async () => {
  const { createDanceOff } = await import('../public/dance.js')
  const w = { cash: 500, spend(n) { if (n > this.cash) return false; this.cash -= n; return true }, earn(n) { this.cash += n } }
  const v = createVisit('club', { wallet: w, hour: 23, day: 5, random: () => 0.5 })
  assert.equal(v.dance(), null, 'not before going in')
  v.enter()
  const cash = w.cash
  const d = v.dance()
  assert.ok(d.skill >= 0.35 && d.skill <= 0.75 && Number.isInteger(d.seed) && d.rival)
  assert.equal(v.dance(), null, 'once a visit')
  const off = createDanceOff({ seed: d.seed, skill: d.skill })
  for (const c of off.chart) off.press(c.key, c.t)
  const r = off.result()
  assert.equal(r.won, true)
  assert.deepEqual(v.danced(r), { ok: true, prize: r.prize })
  assert.equal(w.cash, cash + r.prize)
  assert.equal(v.danced({ won: false, prize: 0 }).ok, false)
  assert.equal(createVisit('tavern', { wallet: w, hour: 20, day: 5 }).dance(), null, 'only at the club')
})
