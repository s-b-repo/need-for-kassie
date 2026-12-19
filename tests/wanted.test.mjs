// The docket (wanted.js), bribes, bent contacts and speed traps (corruption.js).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWanted, ranks, effectsByLevel, TOP, IN_SIGHT, LAY_LOW } from '../public/wanted.js'
import { offer, attempt, createCorruption, contacts, createTraps, fineFor, ODDS, TRAP } from '../public/corruption.js'
import { LAWS, createInventory } from '../public/inventory.js'
import { LAWS as VENUE_LAWS } from '../public/venues.js'

function store() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), data }
}
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length] }

test('the docket fills with offences and time in sight, and its level never falls by itself', () => {
  const s = store()
  const d = createWanted(s)
  assert.equal(d.level, 0)
  assert.equal(d.title, 'Clean')
  assert.equal(d.note('nonsense'), null)
  const r = d.note('escaped', { peak: 5 })
  assert.equal(r.gained, 30)
  assert.equal(d.charges['Evading arrest'], 1)
  // Two minutes in sight at four stars: the bar rises with time.
  let up = false
  for (let t = 0; t < 120; t += 0.1) up = d.tick(0.1, { heat: 4, seen: true }) || up
  assert.ok(Math.abs(d.points - (30 + 120 * IN_SIGHT * 4)) < 0.5, String(d.points))
  assert.ok(up && d.level >= 1)
  // Out of sight with no chase at level 0 or 1, nothing happens.
  const before = d.points
  for (let t = 0; t < 60; t += 0.1) d.tick(0.1, { heat: 0 })
  if (d.level < 2) assert.equal(d.points, before)
  // Laying low drains the bar to the floor of the level, never through it.
  const level = d.level
  for (let t = 0; t < 600; t += 0.1) d.lay(0.1)
  assert.equal(d.level, level)
  assert.equal(d.points, ranks[level].points)
  assert.equal(d.bar, 0)
  // Saved and read back.
  const again = createWanted(s)
  assert.equal(again.level, d.level)
  assert.equal(again.points, d.points)
  assert.deepEqual(again.charges, d.charges)
})

test('at large with a level of two or more the docket creeps up; only a bought drop lowers the level', () => {
  const d = createWanted(store())
  while (d.level < 3) d.note('rammed-block')
  const p = d.points
  for (let t = 0; t < 600; t += 0.25) d.tick(0.25, { heat: 0, seen: false })
  assert.ok(d.points > p, 'ten minutes at large add to the docket')
  assert.ok(d.points - p < 30, 'but only a little: ' + (d.points - p))
  // Hidden in a hideout, it does not creep.
  const q = d.points
  for (let t = 0; t < 60; t += 0.25) d.tick(0.25, { heat: 0, hidden: true })
  assert.equal(d.points, q)
  assert.equal(d.drop(), 2)
  assert.equal(d.level, 2)
  assert.equal(d.points, ranks[2].points)
  while (d.level) d.drop()
  assert.equal(d.drop(), 0)
})

test('levels raise the stakes in order, and a corrupt save is read safely', () => {
  assert.equal(ranks.length, effectsByLevel.length)
  assert.equal(TOP, 5)
  for (let i = 1; i < ranks.length; i++) {
    assert.ok(ranks[i].points > ranks[i - 1].points)
    const a = effectsByLevel[i - 1], b = effectsByLevel[i]
    assert.ok(b.recognise <= a.recognise && b.open >= a.open && b.block <= a.block && b.price >= a.price && b.trust <= a.trust, 'level ' + i)
  }
  const s = store()
  s.setItem('need-for-kassie:wanted:1', '{"points":-5,"floor":99,"charges":{"Made up":3,"Speeding":-1}}')
  const d = createWanted(s)
  assert.equal(d.points, 0)
  assert.equal(d.level, TOP)
  assert.deepEqual(d.charges, {})
  s.setItem('need-for-kassie:wanted:1', 'not json')
  assert.equal(createWanted(s).level, 0)
  // The top level's bar still moves.
  const top = createWanted()
  while (top.level < TOP) top.note('sting')
  const b = top.bar
  top.note('sting')
  assert.ok(top.bar > b && top.bar <= 1)
  assert.equal(top.next, null)
  assert.ok(LAY_LOW > 0)
})

test('a bribe costs less than the fine, is taken less often by harder units and higher levels, and the army never takes one', () => {
  const low = offer({ heat: 2 })
  assert.ok(low.can && low.price < low.fine, JSON.stringify(low))
  assert.equal(low.fine, fineFor(2))
  for (const kind of Object.keys(ODDS)) {
    const o = offer({ heat: 3, kind })
    if (kind === 'military') assert.equal(o.can, false)
    else assert.ok(o.chance > 0 && o.chance <= 0.95, kind)
  }
  assert.ok(offer({ heat: 3, kind: 'tactical' }).chance < offer({ heat: 3, kind: 'patrol' }).chance)
  assert.ok(offer({ heat: 3, level: 4 }).chance < offer({ heat: 3, level: 0 }).chance)
  assert.ok(offer({ heat: 3, level: 4 }).price > offer({ heat: 3, level: 0 }).price)
  assert.equal(offer({ heat: 7 }).can, false)
  assert.equal(offer({ heat: 8, kind: 'patrol' }).can, false)
  assert.ok(offer({ heat: 2, story: true }).chance < low.chance)
  // attempt: accepted below the chance, a sting just above it, refused after that.
  const o = { can: true, chance: 0.5, sting: 0.1 }
  assert.equal(attempt(o, () => 0.2), 'accepted')
  assert.equal(attempt(o, () => 0.55), 'sting')
  assert.equal(attempt(o, () => 0.9), 'refused')
  assert.equal(attempt({ can: false }, () => 0), 'refused')
})

test('bent contacts cost money, keep a cool-down in played time and say why they will not help', () => {
  const s = store()
  const bent = createCorruption(s)
  let cash = 100000
  const pay = (n) => (cash >= n ? ((cash -= n), true) : false)
  assert.equal(bent.quote('dispatcher', { heat: 0 }).ok, false)
  assert.equal(bent.quote('dispatcher', { heat: 8 }).ok, false)
  assert.equal(bent.quote('clerk', { level: 0 }).ok, false)
  const q = bent.quote('dispatcher', { heat: 4, level: 2 })
  assert.ok(q.ok && q.price === contacts.dispatcher.price(4, 2))
  const r = bent.use('dispatcher', { heat: 4, level: 2, pay })
  assert.ok(r.ok && r.stars === 2 && r.blind > 0)
  assert.equal(cash, 100000 - q.price)
  assert.equal(bent.use('dispatcher', { heat: 4, pay }).ok, false, 'not answering yet')
  for (let t = 0; t < contacts.dispatcher.wait; t += 0.25) bent.tick(0.25)
  assert.ok(bent.quote('dispatcher', { heat: 1 }).ok)
  assert.equal(bent.use('dispatcher', { heat: 1, pay }).stars, 0, 'one star cannot drop below one')
  const c = bent.use('clerk', { level: 3, pay })
  assert.ok(c.ok && c.price === 45000)
  assert.equal(bent.use('clerk', { level: 5, pay: () => false }).ok, false)
  bent.bribed('accepted', 700)
  bent.bribed('refused')
  bent.bribed('sting')
  const again = createCorruption(s).record
  assert.equal(again.bribes, 1)
  assert.equal(again.refused, 1)
  assert.equal(again.stings, 1)
  assert.equal(again.calls, 2)
  assert.equal(again.dockets, 1)
  assert.equal(again.paid, 100000 - cash + 700)
})

test('a speed trap flags a fast car, waits for it to pull over, and starts a chase if it does not', () => {
  const road = { e: { kind: 2, speed: 60 / 3.6 } }
  const place = (x, z) => ({ x, z, h: 0 })
  const run = (traps, car, seconds, heat = 0) => {
    const news = []
    for (let t = 0; t < seconds; t += 0.1) news.push(...traps.frame(0.1, car, road, heat, place).map((n) => n.name))
    return news
  }
  // No trap on a side street or in a chase.
  const quiet = createTraps({ random: () => 0 })
  assert.deepEqual(run(quiet, { x: 0, z: 0, h: 0, speed: 30 }, 200, 2), [])
  assert.deepEqual(run(quiet, { x: 0, z: 0, h: 0, speed: 30 }, 200, 0).slice(0, 1), ['trap-set'])
  // Set 260 m ahead (north is -z); drive past it fast, then stop.
  const traps = createTraps({ random: () => 0 })
  const car = { x: 0, z: 0, h: 0, speed: 25 }
  run(traps, car, TRAP.every[0] + 1)
  assert.equal(traps.state, 'set')
  car.z = traps.unit.z + 20
  assert.ok(run(traps, car, 0.2).includes('trap-flagged'))
  car.speed = 0
  assert.ok(run(traps, car, 0.2).includes('trap-stopped'))
  const t = traps.ticket
  assert.ok(t.fine > 500 && t.bribe < t.fine && t.over > 20)
  assert.deepEqual(traps.settle('bribe', () => 0.1), { outcome: 'bribed', paid: t.bribe })
  assert.equal(traps.state, 'none')
  // Again, slowly: nothing. Then fast and away: evaded.
  const t2 = createTraps({ random: () => 0 })
  const c2 = { x: 0, z: 0, h: 0, speed: 10 }
  run(t2, c2, TRAP.every[0] + 1)
  c2.z = t2.unit.z + 10
  assert.ok(!run(t2, c2, 1).includes('trap-flagged'))
  const t3 = createTraps({ random: () => 0 })
  const c3 = { x: 0, z: 0, h: 0, speed: 30 }
  run(t3, c3, TRAP.every[0] + 1)
  c3.z = t3.unit.z
  assert.ok(run(t3, c3, 0.2).includes('trap-flagged'))
  assert.ok(run(t3, c3, TRAP.grace + 1).includes('trap-evaded'))
  // Refused, the fine doubles.
  const t4 = createTraps({ random: () => 0 })
  const c4 = { x: 0, z: 0, h: 0, speed: 30 }
  run(t4, c4, TRAP.every[0] + 1)
  c4.z = t4.unit.z; run(t4, c4, 0.2); c4.speed = 0; run(t4, c4, 0.2)
  const f = t4.ticket.fine
  assert.deepEqual(t4.settle('bribe', seq(0.99)), { outcome: 'refused', paid: f * 2 })
})

test('a search goes on the docket: points and charge names from inventory.js LAWS; a personal amount does not', () => {
  const s = store()
  const d = createWanted(s)
  for (const [id, law] of Object.entries(LAWS)) {
    const before = d.points
    const r = d.note('charge', { law: id })
    if (law.warn || !law.points) { assert.equal(r, null, id); continue }
    assert.equal(r.gained, law.points, id)
    assert.equal(d.points - before, law.points)
    assert.equal(d.charges[law.label], 1)
  }
  for (const [id, law] of Object.entries(VENUE_LAWS)) assert.equal(d.note('charge', { law: id }).gained, law.points, id)
  assert.equal(d.charges['Driving under the influence of alcohol'], 1)
  assert.equal(d.note('charge', { law: 'nonsense' }), null)
  assert.equal(d.note('charge', { law: '__proto__' }), null)
  assert.equal(d.note('charge'), null)
  // The charges survive a reload, under their own names.
  assert.deepEqual(createWanted(s).charges, d.charges)
  // What search() returns feeds note() directly.
  const inv = createInventory()
  assert.equal(typeof inv.search, 'function')
})

test('a shooting jumps the docket a level and marks it; the clerk cannot buy it off, and it survives a reload', async () => {
  const { createWanted, ranks, SHOOTINGS } = await import('../public/wanted.js')
  const d = {}, storage = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v } }
  const docket = createWanted(storage)
  docket.note('speeding'); docket.note('speeding')
  assert.equal(docket.level, 0)
  const r = docket.note('shooting')
  assert.equal(r.level, 1); assert.ok(r.up)
  docket.note('shot-officer')
  assert.equal(docket.level, 2); assert.equal(docket.marked, 2)
  assert.equal(docket.drop(), 2)
  docket.note('sting') // more points by other means: the clerk may take those back to the mark
  const again = createWanted(storage)
  assert.equal(again.marked, 2); assert.equal(again.shootings, 2)
  assert.ok(again.charges['Attempted murder of a KSS officer'] === 1)
  for (const k of SHOOTINGS) assert.ok(createWanted().note(k).up, k + ' jumps a level')
  // At the top a shooting still counts, with nowhere higher to go.
  const top = createWanted()
  for (let i = 0; i < 8; i++) top.note('shot-person')
  assert.equal(top.level, ranks.length - 1); assert.equal(top.drop(), ranks.length - 1)
})

test('a hideout can be burnt from outside, by a tail that followed the car in', async () => {
  const { createHideouts, BURN } = await import('../public/hideouts.js')
  const hide = createHideouts(() => [0, 0])
  const id = hide.spots[0].id
  assert.equal(hide.burnt(id), 0)
  assert.equal(hide.burn(id), true)
  assert.equal(hide.burnt(id), BURN)
  assert.equal(hide.burn('nowhere'), false)
})

test('the dispatcher says who is on your tail; the clerk will not touch a shooting', () => {
  let cash = 1e6
  const pay = (n) => (cash >= n ? ((cash -= n), true) : false)
  const bent = createCorruption()
  const q = bent.quote('dispatcher-tail', { level: 2 })
  assert.ok(q.ok); assert.equal(q.price, 1600)
  const tip = { tail: { vehicle: 9, paint: 6, name: 'Bafana 1.6' }, line: "There's a grey Bafana on you." }
  const r = bent.use('dispatcher-tail', { level: 2, pay, tipoff: tip })
  assert.deepEqual([r.ok, r.tail, r.line], [true, tip.tail, tip.line])
  assert.equal(bent.quote('dispatcher-tail', { level: 2 }).ok, false, 'he needs a while before the next call')
  assert.equal(bent.quote('dispatcher', { heat: 2 }).ok, true, 'the blind has its own wait')
  assert.ok(createCorruption().use('dispatcher-tail', { level: 1, pay }).line, 'a line even with no tip-off')
  assert.equal(contacts['dispatcher-tail'].number, 'dispatcher')
  // The clerk: a level a shooting marked is not for sale.
  assert.equal(bent.quote('clerk', { level: 2, marked: 2 }).ok, false)
  assert.equal(bent.quote('clerk', { level: 3, marked: 2 }).ok, true)
})
