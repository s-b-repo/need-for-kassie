// The business on the street: empireStreet.js, the street side of empire.js, and the queue of texts (inbox.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { City, TILE, flags as F } from '../public/roam.js'
import { load } from './tiles.mjs'
import { createEmpire, BUSINESS_IDS, BUSINESSES, EVENT_IDS, ACHIEVEMENT_IDS, EMPIRE_KEY, SUPPLY_BOOST_SEC } from '../public/empire.js'
import * as S from '../public/empireStreet.js'
import { createInbox, GAP } from '../public/inbox.js'

const store = (o = {}) => { const m = new Map(Object.entries(o)); let n = 0; return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { n++; m.set(k, String(v)) }, removeItem: (k) => m.delete(k), get writes() { return n } } }
const seeded = (s = 1) => () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((s ^ (s >>> 14)) >>> 0) / 4294967296 }
const rich = () => true
let clock = 1e12
const make = (o = {}, street = {}) => createEmpire(o.storage ?? store(), { now: () => o.now?.() ?? clock, random: o.random ?? seeded(5), street: { calm: () => false, ...street } })
// Seconds of play, in the steps the world takes.
const play = (e, s, o = {}, every = 1) => { const out = []; for (let t = 0; t < s; t += every) out.push(...e.tick(every, o)); return out }
const none = { random: () => 0.99 }

test('every front stands at the kerb of a street a car can get to, with room for its people', () => {
  assert.deepEqual(Object.keys(S.PLACES).sort(), [...BUSINESS_IDS].sort())
  for (const [id, p] of Object.entries(S.PLACES)) {
    const city = new City()
    load(city, Math.floor(p.x / TILE), Math.floor(-p.z / TILE), 1)
    const r = city.nearestRoad(p.x, p.z, 60, (e) => !e.dead && e.kind >= 3 && e.kind <= 7 && !e.lift && !(e.flags & (F.bridge | F.tunnel)))
    assert.ok(r && r.d < 8, id + ' is ' + r?.d + ' m from a street')
    assert.equal(r.e.name, p.road, id)
    // The front is on the left of somebody who stops there: its pavement is off the road and not in a house.
    for (const back of [2.6, 3.4]) {
      const x = p.x - Math.cos(p.h) * back, z = p.z - Math.sin(p.h) * back
      assert.equal(!!city.inBuilding(x, z), false, id + ' pavement')
      assert.ok(city.offRoad(x, z) > 0, id + ' kerb')
    }
  }
})

test('a raid leaves time to get there', () => {
  assert.equal(S.deadline(0), 120)
  assert.equal(S.deadline(1e6), 420)
  let last = 0
  for (let d = 0; d < 9000; d += 250) { const t = S.deadline(d); assert.ok(t >= last && t >= 120 && t <= 420); last = t }
  assert.ok(S.deadline(3000) > 3000 / 12)
})

test('collecting: nothing off in person, a tenth for a runner, and a big bag is in the car first', () => {
  const e = make()
  e.buy('plates', rich)
  play(e, 1200, none)
  const till = e.snapshot().fronts[0].till, before = e.vault
  const r = e.empty('plates')
  assert.equal(r.gross, till)
  assert.equal(e.vault - before, till)
  assert.equal(r.carried, false)
  const b = make()
  b.buy('vault', rich)
  play(b, 1200, none)
  const v = b.vault, big = b.empty('vault')
  assert.ok(big.gross >= S.COLLECT.bag && big.carried)
  assert.equal(b.vault, v)
  assert.equal(b.carrying().n, big.gross)
  const home = b.bankBag(1 - S.COLLECT.lost)
  assert.ok(Math.abs(home.net - big.gross * 0.6) <= 1)
  assert.equal(b.carrying(), null)
  play(b, 600, none)
  const w = b.vault, robbed = b.runner('vault', () => 0.01)
  assert.ok(robbed.robbed > 0 && robbed.net < robbed.gross * 0.5)
  assert.ok(Math.abs(b.vault - w - robbed.net) <= 1)
})

test('a bag still in the car when the game closes is home, and a cut-off run is not kept', () => {
  const storage = store(), b = make({ storage })
  b.buy('vault', rich)
  play(b, 1200, none)
  const v = b.vault, big = b.empty('vault')
  b.startSupply('vault')
  const again = make({ storage })
  assert.equal(again.vault, v + big.gross)
  assert.equal(again.carrying(), null)
  assert.equal(again.snapshot().fronts.find((f) => f.id === 'vault').supplyActive, false)
})

test('the wash takes its time, and makes no money', () => {
  const e = make()
  for (const id of ['plates', 'spaza']) e.buy(id, rich)
  play(e, 900, none)
  const { rate, fee, room } = e.snapshot().wash, vault = e.vault
  const r = e.wash(10000)
  assert.equal(r.gross, Math.min(10000, r.gross))
  assert.ok(r.gross <= room)
  play(e, 60, none)
  const got = e.vault - vault
  assert.ok(Math.abs(got - rate * (1 - fee)) <= 2, got + ' a minute, not ' + rate * (1 - fee))
  play(e, 1200, none)
  assert.ok(Math.abs(e.vault - vault - r.gross * (1 - fee)) <= 2)
  // Hot money goes through the same machine, no more than it holds.
  let hot = 1e6
  const w = e.wash(hot, (n) => { hot -= n; return n })
  assert.equal(w.gross, e.snapshot().wash.of)
  assert.ok(e.snapshot().wash.room < 1)
  assert.equal(e.wash(1000).ok, false)
  // The quick way: six points more, and then it rests.
  const x = e.express(100000, (n) => n)
  assert.equal(x.fee, Math.ceil(100000 * (fee + S.WASH.more)))
  assert.equal(e.express(1000, (n) => n).reason, 'resting')
  assert.ok(e.snapshot().wash.expressFee < 0.18, 'better than the cousin')
})

test('people: names are their own, a face at the door stays until somebody is hired, old saves get theirs', () => {
  const e = make()
  e.buy('plates', rich)
  const seen = e.candidates('plates')
  assert.deepEqual(e.candidates('plates'), seen)
  const r = e.hire('plates', seen[0].role, rich)
  assert.equal(r.person.n, seen[0].person.n)
  for (const role of ['guard', 'driver', 'accountant']) while (e.hire('plates', role, rich).ok);
  const people = e.snapshot().fronts[0].people
  assert.equal(people.length, 9)
  assert.equal(new Set(people.map((p) => p.n)).size, 9)
  const old = store({ [EMPIRE_KEY]: JSON.stringify({ v: 1, vault: 10, fronts: { plates: { owned: true, tier: 2, dirty: 100, staff: { guard: 2, driver: 1, accountant: 0 } }, spaza: { owned: true, tier: 1, staff: { guard: 3 }, people: [{ n: -4, role: 'guard', trait: '__proto__' }, 7, null] } } }) })
  const f = make({ storage: old }).snapshot().fronts
  assert.deepEqual(f[0].people.map((p) => p.role).sort(), ['driver', 'guard', 'guard'])
  assert.equal(f[1].people.length, 3)
  assert.equal(new Set([...f[0].people, ...f[1].people].map((p) => p.n)).size, 6)
})

test('wages are a share of what came in, stay in the till, and an unpaid one leaves', () => {
  const e = make()
  e.buy('chopshop', rich)
  for (const role of ['guard', 'driver', 'accountant']) while (e.hire('chopshop', role, rich).ok);
  const news = play(e, S.PAYDAY - 10, none), f = () => e.snapshot().fronts.find((x) => x.id === 'chopshop')
  assert.ok(!news.some((n) => n.type === 'payday'))
  assert.ok(f().owed > 0 && f().owed <= f().dirty * 0.6)
  e.empty('chopshop')
  assert.ok(f().dirty >= f().owed - 1, 'the wages stay behind')
  const paid = play(e, 20, none)
  assert.ok(paid.some((n) => n.type === 'payday'))
  assert.ok(f().owed < 100)
  // A raid took it: he pays, or the one who knows him least goes.
  play(e, 300, none)
  const n = f().people.length
  assert.ok(e.payWages('chopshop', () => true).ok)
  play(e, 60, none)
  const gone = e.unpaid('chopshop')
  assert.ok(gone.ok)
  assert.equal(f().people.length, n - 1)
  assert.equal(f().staff[gone.person.role], 2)
  for (const list of [[], Array(9).fill({ trait: 'late', more: 2 })]) assert.ok(S.bearing(list).wage <= 0.6)
})

test('supplies: what is left of the load counts, and two drivers fetch their own', () => {
  const load = S.createLoad(8)
  assert.equal(load.bump(0.01), 0)
  assert.equal(load.bump(0.05), 2)
  assert.equal(load.share, 0.75)
  const e = make()
  e.buy('spaza', rich)
  e.startSupply('spaza')
  const half = e.completeSupply('spaza', { share: 0.5 })
  assert.equal(half.boostLeft, SUPPLY_BOOST_SEC / 2)
  e.hire('spaza', 'driver', rich); e.hire('spaza', 'driver', rich)
  const news = play(e, S.SUPPLY.every + 60, none).filter((n) => n.type === 'crew-supply')
  assert.equal(news.length, 1)
  const f = e.snapshot().fronts.find((x) => x.id === 'spaza')
  assert.ok(news[0].bonus < f.supplyBonus)
  assert.equal(f.boostLeft, 0, 'their own run does not double anything')
})

test('raids: rare, announced with time, held while he is there, and bought off by standing', () => {
  let rival = { id: 'line', name: 'The Long Line' }
  const e = make({ random: seeded(3) }, { calm: () => true, metres: () => 4000, rival: () => rival })
  e.buy('vault', rich)
  const raids = []
  for (let t = 0; t < 7200; t++) for (const n of e.tick(1, { heat: 0 })) if (n.type === 'raid') { raids.push({ t, ...n }); e.payRaidBribe('vault', rich) }
  assert.ok(raids.length >= 3 && raids.length <= 9, raids.length + ' raids in two hours')
  for (const r of raids) { assert.equal(r.left, S.deadline(4000)); if (r.attacker === 'rival') assert.equal(r.attackerName, 'The Long Line') }
  for (let i = 1; i < raids.length; i++) assert.ok(raids[i].t - raids[i - 1].t >= S.RAID.rest)
  rival = null
  let friends = 0
  for (let t = 0; t < 7200; t++) for (const n of e.tick(1)) if (n.type === 'raid') { if (n.attacker === 'rival') friends++; e.payRaidBribe('vault', rich) }
  assert.equal(friends, 0)
  // Held: the clock stands still.
  let left = null
  for (let t = 0; t < 4000 && left === null; t++) { e.tick(1); const r = e.snapshot().activeRaids[0]; if (r) left = r.left }
  assert.ok(left > 0)
  e.holdRaid('vault')
  play(e, 100)
  assert.equal(e.snapshot().activeRaids[0].left, left)
  e.holdRaid(null)
  e.leaveRaid('vault')
  assert.ok(play(e, 3).some((n) => n.type === 'raid-expired'))
})

test('no raid and no text while something else is going on', () => {
  const e = make({ random: seeded(8) }, { calm: () => false })
  e.buy('vault', rich)
  assert.deepEqual(play(e, 3600).filter((n) => /raid|event|choice/.test(n.type)), [])
})

test('the texts that want an answer: six of the twelve events, and each answer does what it says', () => {
  for (const id of S.CHOICE_IDS) assert.ok(EVENT_IDS.includes(id))
  assert.equal(S.CHOICE_IDS.length, 6)
  const fresh = () => { const e = make(); e.buy('tavern', rich); play(e, 300, none); return e }
  const f = (e) => e.snapshot().fronts.find((x) => x.id === 'tavern')
  let e = fresh(), d = f(e).dirty
  let r = e.choose('heist-tip', 'tavern', true, { won: true })
  assert.ok(r.n > S.CHOICES['heist-tip'].sell && Math.abs(f(e).dirty - d - r.n) <= 1)
  assert.equal(e.choose('heist-tip', 'tavern', true, { won: false }).n, 0)
  assert.equal(e.choose('heist-tip', 'tavern', false).n, S.CHOICES['heist-tip'].sell)
  e = fresh(); d = f(e).dirty
  assert.ok(e.choose('rival-hijack', 'tavern', false).n < 0 && f(e).dirty < d)
  assert.equal(e.choose('rival-hijack', 'tavern', true, { won: true }).n, 0)
  let took = 0
  assert.equal(e.choose('turf-tax', 'tavern', true, { spend: () => false }).ok, false)
  r = e.choose('turf-tax', 'tavern', true, { spend: (n) => { took = n; return true } })
  assert.equal(took, 21000)
  assert.equal(e.snapshot().activeEvents.length, 0)
  e.choose('turf-tax', 'tavern', false)
  assert.equal(e.snapshot().activeEvents[0].id, 'turf-tax')
  assert.equal(e.choose('constructor', 'tavern', true).ok, false)
  for (const b of BUSINESSES) assert.ok(S.sellFor(S.choiceSum('heist-tip', b.cost, 1)) < S.choiceSum('heist-tip', b.cost, 1) * 0.6 || b.cost > 60000)
})

test('ten minutes of play write no more than sixty times, and an evening away is capped', () => {
  const storage = store(), e = make({ storage })
  e.buy('plates', rich)
  const n = storage.writes
  for (let t = 0; t < 600 * 60; t++) e.tick(1 / 60, none)
  assert.ok(storage.writes - n <= 60, storage.writes - n + ' writes')
  e.empty('plates')
  e.save()
  const away = (hours) => { const s = make({ storage: store({ [EMPIRE_KEY]: storage.getItem(EMPIRE_KEY) }), now: () => clock + hours * 3600e3 }); return { n: s.takeAway()?.n ?? 0, again: s.takeAway(), f: s.snapshot().fronts[0] } }
  assert.equal(away(0.1).n, 0)
  assert.equal(away(2).n, 120 * 120 * S.AWAY.share)
  assert.equal(away(2).again, null)
  assert.equal(away(8).n, away(500).n)
  assert.ok(away(500).f.dirty <= 120 * 180)
  assert.equal(away(-5).n, 0)
})

// ---- the money: what an hour of play brings, by the rules that were and the rules that are ------------------------
// Before: everything on the F4 page by clicking, so the income was doubled all the time and the wash instant.
const FLEETS = { beginner: { fronts: ['plates'], tier: 1, staff: 0 }, middle: { fronts: ['plates', 'spaza', 'chopshop'], tier: 2, staff: 1 }, full: { fronts: BUSINESS_IDS, tier: 5, staff: 3 } }
function stand(e, { fronts, tier, staff }) {
  for (const id of fronts) { e.buy(id, rich); while (tier > 1 && e.snapshot().fronts.find((f) => f.id === id).tier < tier) e.upgrade(id, rich); for (const r of ['guard', 'driver', 'accountant']) for (let i = 0; i < staff; i++) e.hire(id, r, rich) }
}
// The milestones pay once: they are out of it.
const seasoned = () => store({ [EMPIRE_KEY]: JSON.stringify({ v: 1, achievements: Object.fromEntries(ACHIEVEMENT_IDS.map((id) => [id, 1])) }) })
function hour(kind, how) {
  const e = how === 'before' ? createEmpire(seasoned(), { now: () => clock, random: seeded(11) }) : make({ storage: seasoned(), random: seeded(11) }, { calm: () => true, metres: () => 3000 })
  stand(e, FLEETS[kind])
  const from = e.vault + e.dirty
  let paid = 0
  const spend = (n) => { paid += n; return true }
  for (let t = 0; t < 3600; t++) {
    for (const n of e.tick(1)) {
      if (n.type === 'raid') { if (how === 'before') e.defendRaid(n.id, { won: true }); else if (how === 'driven') e.defendRaid(n.id, { won: t % 3 > 0 }); else e.leaveRaid(n.id) }
      if (n.type === 'choice') e.choose(n.event, n.id, how === 'driven' && !!S.CHOICES[n.event].drive, { won: true, spend })
      if (n.type === 'wages-short') e.payWages(n.id, spend)
    }
    if (how === 'before') { for (const f of e.snapshot().fronts) if (f.owned && !(f.boostLeft > 0)) { e.startSupply(f.id); e.completeSupply(f.id) } ; if (t % 300 === 299) e.launder(1) }
    // Somebody who plays: one supply run in twelve minutes, for the front that makes most, and the tills by hand on the way.
    if (how === 'driven' && t % 720 === 300) { const f = e.snapshot().fronts.filter((x) => x.owned).sort((a, b) => b.incomePerMin - a.incomePerMin)[0]; e.startSupply(f.id); e.completeSupply(f.id, { share: 0.85 }); e.empty(f.id); e.bankBag() }
    if (how !== 'before' && t % 300 === 299) e.wash()
  }
  if (how !== 'before') for (const f of e.snapshot().fronts) if (f.owned) { e.empty(f.id); e.bankBag() }
  if (how === 'before') e.launder(1)
  return Math.round((e.vault + (e.snapshot().wash?.n ?? 0) - paid - from) / 60)
}

test('the business does not earn more than it did, and driving for it pays best', () => {
  const table = {}
  for (const kind of Object.keys(FLEETS)) {
    const t = table[kind] = { before: hour(kind, 'before'), left: hour(kind, 'left'), driven: hour(kind, 'driven') }
    assert.ok(t.driven <= t.before, kind + ' ' + JSON.stringify(t))
    assert.ok(t.driven > t.left * 1.1, kind + ' ' + JSON.stringify(t))
    assert.ok(t.left > 0)
  }
  assert.ok(table.full.left > 35000 && table.full.left < 60000, 'a whole empire brings some five times what every house and taxi brings: ' + table.full.left)
  assert.ok(table.middle.driven > 2500, 'a small one is not touched by the taper')
  if (process.env.MONEY) console.log(JSON.stringify(table))
})

test('one text at a time, when it is calm, and not when it is too late', () => {
  let t = 100, calm = true, busy = false
  const sent = [], closed = [], did = []
  const inbox = createInbox({ now: () => t, calm: () => calm, busy: () => busy, send: (from, text, replies, on) => { sent.push({ text, on }); return sent.length }, close: (id) => closed.push(id) })
  const ask = (key, o = {}) => inbox.put({ key, from: 'x', text: key, replies: [{ label: 'a', fn: () => did.push(key + ' yes') }, { label: 'b' }], ...o })
  assert.ok(ask('one'))
  assert.equal(ask('one'), false)
  ask('two'); ask('old', { ok: () => false }); ask('late', { wait: 5, pass: () => did.push('late') })
  calm = false; inbox.frame(); assert.equal(sent.length, 0)
  calm = true; busy = true; inbox.frame(); assert.equal(sent.length, 0)
  busy = false; inbox.frame(); inbox.frame()
  assert.deepEqual(sent.map((s) => s.text), ['one'])
  t += 6; inbox.frame()
  assert.deepEqual(did, ['late'])
  sent[0].on('0'); sent[0].on('0')
  assert.deepEqual(did, ['late', 'one yes'])
  inbox.frame(); assert.equal(sent.length, 1, 'a breath between two')
  t += GAP + 1; inbox.frame()
  assert.deepEqual(sent.map((s) => s.text), ['one', 'two'])
  inbox.drop('two'); assert.equal(closed.length, 1)
  t += GAP + 1; inbox.frame()
  assert.equal(sent.length, 2, 'what is no longer true is not sent')
  ask('now', { urgent: true, ttl: 10, pass: () => did.push('no answer') }); inbox.frame(); t += 11; inbox.frame()
  assert.ok(did.includes('no answer'))
})
