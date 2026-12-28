// No free exits (public/cleanplates.js), the unpaid part of a fine (cameras.js owe) and where world.js asks them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { held, wreckEnd, backOnRoad, patrolSees, createCleanPlates, madeUpPlate, TOW, BACK, CLEAN, ON_FOOT } from '../public/cleanplates.js'
import { createLicence, DISCOUNT, ORDER, STORAGE_KEY } from '../public/cameras.js'
import { rng } from '../public/roam.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const wallet = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })
const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')

test('nobody travels with stars, a squad, a stop to settle or a wreck; the reason is said', () => {
  assert.equal(held(), '')
  assert.equal(held({ heat: 0 }), '')
  for (const s of [{ heat: 0.4 }, { heat: 8 }, { squad: true }, { bust: true }, { wreck: true }]) assert.ok(held(s).length > 10, JSON.stringify(s))
  assert.notEqual(held({ heat: 1 }), held({ squad: true }))
})

test('a wreck in a chase is a bust, or an escape on foot when nobody saw it for a while', () => {
  assert.equal(wreckEnd({ heat: 0 }), null)
  assert.equal(wreckEnd({ heat: 0.6, unseen: 30 }), null, 'the chase was over already')
  assert.deepEqual(wreckEnd({ heat: 3, unseen: 2, cash: 1e6 }), { end: 'bust', tow: TOW.fee })
  assert.deepEqual(wreckEnd({ heat: 3, unseen: ON_FOOT, cash: 0 }), { end: 'foot', tow: TOW.fee })
  assert.equal(wreckEnd({ heat: 3, unseen: 20, cash: 100000 }).tow, 5000)
  assert.equal(wreckEnd({ heat: 8, unseen: 20, cash: 5e8 }).tow, TOW.most)
})

test('R in a chase takes three seconds, and not with a unit at the door', () => {
  assert.deepEqual(backOnRoad({ heat: 0, near: 1 }), { ok: true, seconds: 0 })
  assert.deepEqual(backOnRoad({ heat: 2, near: 50 }), { ok: true, seconds: BACK.seconds })
  assert.equal(backOnRoad({ heat: 2, near: BACK.near - 1 }).ok, false)
})

test('every kind of patrol sees: in the traffic, roving, and a marshal at the robots; walls hide', () => {
  const car = { x: 0, y: 0, z: 0 }, marshal = (x, y = 0, node = {}) => ({ node, group: { position: { x, y, z: 0 } } })
  const traffic = { n: 2, kind: [0, 5], x: [5, 60], z: [0, 0] }
  assert.equal(patrolSees({ traffic }, car, 40), null, 'an ordinary car is no witness')
  assert.equal(patrolSees({ traffic }, car, 90).kind, 'patrol')
  assert.equal(patrolSees({ traffic }, car, 90, () => true), null)
  assert.equal(patrolSees({ roamers: [{ kind: 'patrol', x: 30, z: 0 }] }, car, 40).x, 30)
  assert.equal(patrolSees({ roamers: [{ kind: 'patrol', x: 30, z: 0, gone: true }] }, car, 40), null)
  assert.equal(patrolSees({ marshals: [marshal(41)] }, car, 300).kind, 'marshal')
  assert.equal(patrolSees({ marshals: [marshal(60)] }, car, 300), null, 'a man on foot does not see that far')
  assert.equal(patrolSees({ marshals: [marshal(10, 9), marshal(10, 0, null)] }, car, 300), null, 'on the bridge above, or not there')
})

test('what could not be paid stays on the record at its full price, and becomes an order', () => {
  const s = store(), licence = createLicence(s)
  assert.equal(licence.owe(0, 'x', 10), 0)
  assert.equal(licence.owe(NaN, 'x', 10), 0)
  assert.equal(licence.owe(1250, 'KSS fine', 10), 1250)
  assert.deepEqual(licence.owed(20), [{ fine: 1250, due: 1250, label: 'KSS fine', half: 0, order: 2990 }], 'no discount for being broke')
  licence.speeding(85, 60, 10)
  assert.equal(licence.owed(20)[1].due, 375, 'a camera fine keeps its own')
  assert.equal(licence.order(DISCOUNT), false)
  assert.equal(createLicence(s).order(DISCOUNT + ORDER + 11), true, 'and it is still there tomorrow')
  const w = wallet(1300)
  assert.deepEqual(licence.pay(w, 20), { paid: 1250, count: 1 })
  for (let i = 0; i < 200; i++) licence.owe(10, 'KSS fine', 30)
  assert.ok(licence.owed(30).length <= 62, 'a long record is added up')
  assert.equal(licence.owed(30).filter((f) => f.label === 'KSS fine').reduce((n, f) => n + f.fine, 0), 2000, 'and nothing of it is lost')
})

test('cloned plates: half an hour, two offences, or a unit right behind', () => {
  let t = 100
  const s = store(), make = () => createCleanPlates(createLicence(s), { now: () => t, random: rng(3) }), plates = make()
  assert.equal(plates.on, false)
  assert.equal(plates.offence(), null)
  assert.match(plates.fit(), /^[A-Z]{2} \d\d [A-Z]{2} GP$/)
  assert.equal(plates.left, CLEAN.seconds)
  assert.equal(make().plate, plates.plate, 'kept with the licence')
  assert.equal(plates.offence(), 'strike')
  assert.equal(make().strikes, 1)
  assert.equal(plates.offence(), 'blown')
  assert.equal(plates.on, false)
  plates.fit()
  assert.equal(plates.frame(1, { heat: 2, near: 20, seen: true }), null, 'a moment is not enough to read them')
  assert.equal(plates.frame(1, { heat: 2, near: 60, seen: true }), null)
  assert.equal(plates.frame(1, { heat: 2, near: 20, seen: true }), null, 'and it starts again')
  assert.equal(plates.frame(1, { heat: 2, near: 20, seen: true }), 'blown')
  assert.equal(plates.frame(1, { heat: 2, near: 20, seen: true }), null)
  plates.fit()
  for (let i = 0; i < 20; i++) assert.equal(plates.frame(1, { heat: 0, near: 5, seen: true }), null, 'nobody reads them without a chase')
  t += CLEAN.seconds
  assert.equal(plates.frame(0.1, {}), 'over')
  assert.equal(plates.frame(0.1, {}), null, 'said once')
  s.setItem(STORAGE_KEY, JSON.stringify({ points: 1, fines: [], clean: { until: 'soon', strikes: -3 } }))
  assert.equal(make().on, false, 'a damaged save')
  assert.notEqual(madeUpPlate(rng(1)), madeUpPlate(rng(2)))
})

test('world.js asks before every way out, and a story drive keeps its own rules', () => {
  assert.match(world, /const stays = \(\) => \(mission \? '' : held\(\{ heat: chase\.heat, squad: !!netSquad, bust: !!bust, wreck: wreck > 0 \}\)\)/)
  for (const way of ['async function travel(p) {', 'async function toStrip(z) {', 'async function trailer(name', 'async function startNet(o', 'async function freewayRace(route'])
    assert.match(world.slice(world.indexOf(way), world.indexOf(way) + 420), /stay(s|ing)\((true)?\)/, way)
  assert.match(world, /'KeyT'\) \{ if \(staying\(\)\) return/)
  assert.match(world, /mission \? null : wreckEnd\(/)
  assert.match(world, /const owe = \(amount, label\) => \(mission \? 0 : licence\.owe/)
})
