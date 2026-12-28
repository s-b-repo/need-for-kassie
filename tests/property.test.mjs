// Lock-ups and homes (public/property.js): the money, the days, what KSS finds, and that nothing is ever lost by a closed game.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createProperty, LOCKUPS, UPGRADES, HOMES, homeId, PROPERTY_KEY, DAY, SHELF, STASH, SAFE, MISSED, RAID, TENANTS, PROBLEMS, INVERTER, DEEP, REST, windowLit, sleepHours } from '../public/property.js'
import { HIDEOUTS, createHideouts, BURN } from '../public/hideouts.js'
import { ITEMS } from '../public/inventory.js'
import { City, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { manifest, load } from './tiles.mjs'

const proj = projection(manifest.projection)
const memory = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
const seeded = (n) => () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296)
const purse = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })
function world(store = memory(), seed = 7) {
  const w = { played: 100, hours: 40, store, random: seeded(seed) }
  w.p = createProperty(store, { played: () => w.played, hours: () => w.hours, random: w.random })
  w.again = () => { const n = world(store, seed + 1); n.played = w.played; n.hours = w.hours; n.p = createProperty(store, { played: () => n.played, hours: () => n.hours, random: n.random }); return n }
  return w
}
const RICH = 1e9, lock = 'newtown', home = (id) => 'home-' + id

test('sixteen lock-ups for sixteen hideouts and eight homes, on open ground beside a street the car can stand in', () => {
  assert.deepEqual(Object.keys(LOCKUPS).sort(), HIDEOUTS.map((h) => h.id).sort())
  assert.equal(HOMES.length, 8)
  assert.equal(HOMES[0].price, 18000)
  assert.equal(HOMES.at(-1).price, 180000000)
  const spots = createHideouts((lat, lon) => proj.world(lat, lon)).spots, sites = [...Object.entries(LOCKUPS).map(([id, l]) => ({ id, at: l.at, wide: 4.4, deep: l.deep ?? DEEP, from: 1.4, spot: spots.find((s) => s.id === id) })), ...HOMES.map((h) => ({ ...h, from: 2.2 }))]
  for (const s of sites) {
    const [x, y, h] = s.at, city = new City()
    city.scenery = false
    load(city, Math.floor(x / TILE), Math.floor(y / TILE), 1)
    const r = city.nearestRoad(x, -y, 12, (e) => !e.dead && !e.lift)
    assert.ok(r && r.d < 9, s.id + ' has a street')
    assert.ok(Math.abs(Math.sin(r.h - h)) < 0.1, s.id + ' stands square to it')
    // Into the plot is to the right of the heading.
    for (let u = -s.wide / 2; u <= s.wide / 2; u += 1) for (let v = 0; v <= s.deep; v += 0.7) {
      const px = x + Math.cos(h) * v + Math.sin(h) * u, pz = -y + Math.sin(h) * v - Math.cos(h) * u
      assert.ok(!city.inBuilding(px, pz), s.id + ' stands in a building')
      assert.ok(city.offRoad(px, pz) > 0, s.id + ' stands in the road')
    }
    if (s.spot) assert.ok(Math.hypot(s.spot.x - x, s.spot.z + y) < 62, s.id + ' belongs to its hideout')
  }
})

test('buying: once, with the money for it, and never a second time', () => {
  const { p } = world(), w = purse(200000)
  assert.equal(p.buy(home('kensington'), w).reason, 'cash')
  assert.equal(w.cash, 200000)
  assert.equal(p.buy(lock, w).ok, true)
  assert.equal(w.cash, 200000 - LOCKUPS[lock].price)
  assert.equal(p.buy(lock, w).reason, 'owned')
  assert.equal(p.buy('nowhere', w).reason, 'unknown')
  assert.equal(p.buy('__proto__', w).reason, 'unknown')
  assert.equal(p.home, null)
  assert.equal(p.buy(home('soweto'), w).ok, true)
  assert.equal(p.home, home('soweto'), 'the first home is where he lives')
})

test('a stash holds what it says, and nothing is lost over a reload', () => {
  const w = world(), { p } = w
  p.buy(lock, purse(RICH))
  assert.equal(p.slots(lock), SHELF)
  assert.equal(p.put(lock, 'bale', 9), Math.floor(SHELF / ITEMS.bale.size))
  assert.ok(p.used(lock) <= SHELF)
  assert.equal(p.safeRoom(lock), 0)
  assert.equal(p.bank(lock, 100), 0, 'no safe on a shelf')
  p.fit(lock, 'stash', purse(RICH))
  assert.equal(p.slots(lock), STASH)
  assert.equal(p.bank(lock, SAFE + 999), SAFE)
  assert.equal(p.put(lock, 'brick', 500), STASH - p.used(lock) + p.stash(lock).find((x) => x.id === 'brick').n)
  assert.equal(p.used(lock), STASH)
  assert.equal(p.put(lock, 'kota', 1), 0)
  assert.equal(p.put(lock, 'constructor', 1), 0)
  const q = w.again().p
  assert.deepEqual(q.stash(lock).map((x) => [x.id, x.n]), p.stash(lock).map((x) => [x.id, x.n]))
  assert.equal(q.safe(lock), SAFE)
  assert.equal(q.take(lock, 'bale', 99), Math.floor(SHELF / ITEMS.bale.size))
  assert.equal(q.draw(lock, 1e9), SAFE)
  assert.equal(q.draw(lock, 1), 0)
})

test('followed there: hot for two days, one with a door; the third time they come, and take half', () => {
  const w = world(), { p } = w
  p.buy(lock, purse(RICH))
  p.fit(lock, 'stash', purse(RICH))
  p.put(lock, 'brick', 9)
  p.bank(lock, 100001)
  assert.equal(p.found(lock).type, 'found')
  assert.equal(p.found(lock), null, 'one tail is one find')
  assert.equal(p.hot(lock), 48)
  assert.equal(w.again().p.hot(lock), 48, 'kept over a reload')
  w.hours += 49
  assert.deepEqual(p.tick().map((n) => n.type), ['quiet'])
  p.fit(lock, 'door', purse(RICH))
  p.found(lock)
  assert.equal(p.hot(lock), 24)
  w.hours += 5
  const n = p.found(lock)
  assert.equal(n.type, 'coming')
  assert.equal(n.hours, RAID.notice)
  // Moved in time is not lost.
  assert.equal(p.draw(lock, 50000), 50000)
  w.hours += RAID.notice + 0.1
  const raid = p.tick().find((x) => x.type === 'raid')
  assert.equal(raid.lost.brick, 5)
  assert.equal(p.stash(lock)[0].n, 4)
  assert.equal(raid.cash, 25001)
  assert.equal(p.safe(lock), 25000)
  assert.equal(p.finds(lock), 0)
  assert.ok(p.has(lock), 'the place stays his')
  w.hours += 25
  p.tick()
  // A lookout gives twice the warning, and a find is forgotten after a week.
  p.fit(lock, 'lookout', purse(RICH))
  p.found(lock)
  w.hours += 24 * 7 + 1
  p.tick()
  assert.equal(p.finds(lock), 0)
  for (let i = 0; i < 2; i++) { p.found(lock); w.hours += 1 }
  assert.equal(p.found(lock).hours, RAID.lookout)
})

test('the hideouts ask the keeper only about the spots he has bought', () => {
  const w = world(), { p } = w, hide = createHideouts((lat, lon) => proj.world(lat, lon)), sec = (id) => p.hot(id) * 150
  hide.keeper = { has: p.has, hot: sec, found: p.found, door: (id) => p.fitted(id, 'door'), careless: 60, settle: 3 }
  p.buy(lock, purse(RICH))
  hide.burn('hillbrow')
  assert.equal(hide.burnt('hillbrow'), BURN)
  hide.burn(lock)
  assert.equal(hide.burnt(lock), 48 * 150)
  w.hours += 49; p.tick()
  assert.equal(hide.burnt(lock), 0)
  // Careless: seen near it a second ago. His own shuts for a minute, and that is no find.
  const spot = hide.spots.find((s) => s.id === lock), car = { x: spot.x, z: spot.z, speed: 3 }
  hide.frame(0.1, car, { seen: true, heat: 2 })
  assert.equal(hide.burnt(lock), 60)
  assert.equal(p.finds(lock), 1)
  for (let i = 0; i < 260; i++) hide.frame(0.25, { ...car, x: 0 }, {})
  // With a door it is enough that nobody looks at that moment, and three seconds do.
  p.fit(lock, 'door', purse(RICH))
  car.speed = 5
  hide.frame(0.1, { ...car, x: car.x + 30 }, { seen: true, heat: 2 })
  car.speed = 0
  let r
  for (let i = 0; i < 31; i++) r = hide.frame(0.1, car, { seen: false, heat: 2 })
  assert.equal(r.state, 'laying')
})

test('rates come once a day of play; three missed days cut the lights, never the house', () => {
  const w = world(), { p } = w
  p.buy(home('soweto'), purse(RICH))
  p.buy(home('hillbrow'), purse(RICH))
  assert.deepEqual(p.tick(), [])
  for (let i = 1; i <= MISSED; i++) {
    w.played += DAY
    const n = p.tick().find((x) => x.type === 'rates')
    assert.equal(n.amount, 260 * i, 'what was not paid is added up')
    assert.equal(p.settle(false), i === MISSED ? 'cut' : 'missed')
  }
  assert.ok(p.cut)
  assert.ok(w.again().p.cut)
  assert.equal(p.homes.length, 2)
  assert.equal(p.settle(true), 'back')
  assert.equal(p.bill.owed, 0)
  assert.ok(!p.cut)
  // A year away, and a save whose clock was lost.
  w.played += DAY * 365
  assert.ok(p.tick().filter((n) => n.type === 'rates').length <= 3)
  w.played = 50
  const q = w.again()
  assert.ok(q.p.bill.in <= DAY)
})

test('letting: not the home he lives in, not with his things in it; the rent is the same after a restart', () => {
  const w = world(), { p } = w, a = home('soweto'), b = home('hillbrow')
  p.buy(a, purse(RICH)); p.buy(b, purse(RICH))
  assert.match(p.mayLet(a), /live here/)
  p.put(b, 'kota', 1)
  assert.match(p.mayLet(b), /things/)
  p.take(b, 'kota', 1)
  const two = p.tenants(b)
  assert.equal(two.length, 2)
  assert.deepEqual(p.tenants(b), two, 'closing the page finds nobody better')
  assert.ok(p.let(b, 0))
  assert.equal(p.live(b), false)
  assert.equal(p.put(b, 'kota', 1), 0)
  assert.equal(p.rest(b, 1), 0)
  w.played += DAY
  const store = JSON.stringify([...w.store.m]), one = p.tick().find((n) => n.type === 'rent'), again = world(memory(Object.fromEntries(JSON.parse(store))))
  again.played = w.played; again.hours = w.hours
  assert.equal(createProperty(again.store, { played: () => w.played, hours: () => w.hours, random: () => 0.99 }).tick().find((n) => n.type === 'rent').amount, one.amount)
  assert.ok(p.evict(b))
  assert.equal(p.tenant(b), null)
})

test('about one rent in ten is a problem, more with some people than with others, and every answer does what it says', () => {
  const rate = (name) => {
    const w = world(memory(), 11)
    w.p.buy(home('soweto'), purse(RICH)); w.p.buy(home('hillbrow'), purse(RICH))
    let n = 0
    for (let i = 0; i < 3000; i++) {
      const save = JSON.parse(w.store.m.get(PROPERTY_KEY))
      save.let = { [home('hillbrow')]: { name, mood: 90, days: 1 } }
      save.bill.next = w.played
      w.store.m.set(PROPERTY_KEY, JSON.stringify(save))
      if (createProperty(w.store, { played: () => w.played, hours: () => 1, random: w.random }).tick().some((x) => x.type === 'problem')) n++
    }
    return n / 3000
  }
  const good = rate('Sister Palesa'), bad = rate('Sizwe')
  assert.ok(good < 0.06 && bad > 0.1 && bad < 0.18, good + ' ' + bad)
  for (const [kind, q] of Object.entries(PROBLEMS)) for (const i of [0, 1]) {
    const w = world(), id = home('hillbrow')
    w.p.buy(home('soweto'), purse(RICH)); w.p.buy(id, purse(RICH)); w.p.let(id, 0)
    const save = JSON.parse(w.store.m.get(PROPERTY_KEY))
    save.let[id].problem = kind
    w.store.m.set(PROPERTY_KEY, JSON.stringify(save))
    const p = w.again().p, cost = p.costOf(id, i), was = p.tenant(id).mood
    assert.equal(cost > 0, q.options[i].cost > 0)
    const r = p.answer(id, i)
    assert.ok(r.said.length > 10)
    if (!r.left) assert.equal(Math.sign(p.tenant(id).mood - was), Math.sign(q.options[i].mood))
    assert.equal(p.answer(id, i), null, 'answered once')
  }
})

test('houses are to live in: a year of rent never pays for the dearest, and rent less rates stays a small wage', () => {
  const top = HOMES.at(-1)
  assert.ok(365 * top.rent * 1.15 < top.price)
  for (const h of HOMES) assert.ok(h.rent * 0.9 * 0.95 > h.rates, h.id + ' earns something')
  const share = HOMES.map((h) => h.rent / h.price)
  assert.deepEqual(share, share.slice().sort((a, b) => b - a), 'the dearer, the less of its price it brings in')
})

test('a night at home mends once a day, and the clock says when', () => {
  const w = world(), { p } = w
  p.buy(home('soweto'), purse(RICH))
  assert.equal(p.rest(home('soweto'), 3), REST)
  assert.equal(p.rest(home('soweto'), 3), 0)
  assert.equal(p.rest(home('soweto'), 4), REST)
  assert.equal(p.rest(lock, 4), 0)
  assert.equal(sleepHours(22, 6), 8)
  assert.equal(sleepHours(6, 6), 24)
  assert.equal(windowLit({ night: 1, lit: false }), false)
  assert.equal(windowLit({ night: 1, lit: false, inverter: true }), true)
  assert.equal(windowLit({ night: 1, lit: true, inverter: true, cut: true }), false)
  assert.equal(windowLit({ night: 0 }), false)
  assert.equal(p.fit(home('soweto'), 'inverter', purse(INVERTER)).ok, true)
  assert.equal(p.fit(home('soweto'), 'door', purse(RICH)).ok, false)
})

test('a damaged save never throws, and keeps what is good', () => {
  for (const bad of ['', 'null', '[]', '{"owned":5}', '{"owned":["__proto__","newtown","newtown"],"store":[],"heat":{"newtown":"x"}}', 'not json', '{"bill":{"next":"x"},"let":{"home-soweto":{"name":"x"}}}']) {
    const { p } = world(memory({ [PROPERTY_KEY]: bad }))
    p.tick()
    assert.ok(p.owned.length <= 1)
  }
  const { p } = world(memory({ [PROPERTY_KEY]: JSON.stringify({ owned: ['newtown', 'home-soweto'], fit: { newtown: ['stash', 'stash', 'x'] }, store: { newtown: { brick: 3, nonsense: 4, kota: -2 }, crown: { brick: 9 } }, safe: { newtown: 1e30 }, heat: { newtown: { finds: 99, until: NaN } } }) }))
  assert.deepEqual(p.stash('newtown').map((x) => [x.id, x.n]), [['brick', 3]])
  assert.equal(p.finds('newtown'), RAID.finds)
  assert.ok(p.fitted('newtown', 'stash'))
  assert.equal(p.stash('crown').length, 0)
  assert.equal(p.home, 'home-soweto')
})

test('upgrades cost a share of the place, and everybody and everything has a plain name', () => {
  const { p } = world()
  for (const id of Object.keys(LOCKUPS)) for (const u of Object.keys(UPGRADES)) assert.ok(p.priceOf(id, u) >= UPGRADES[u].least && p.priceOf(id, u) % 500 === 0)
  assert.equal(p.priceOf(home('soweto'), 'door'), Infinity)
  const text = JSON.stringify([HOMES, TENANTS, PROBLEMS, UPGRADES])
  assert.doesNotMatch(text, /undefined|\b(SAPS|JMPD|Eskom|City Power|MTN|Vodacom|Uber|Bolt)\b/)
  assert.equal(homeId(HOMES[0]), 'home-soweto')
})
