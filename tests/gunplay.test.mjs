import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGun, rayHit, rayPerson, partOf, incoming, fairGame, struck, MAG, CARRY, BOX, BOX_PRICE, RELOAD } from '../public/gunplay.js'
import { createHoldup, shooters, GRAB_TIME, BOX_TIME } from '../public/holdups.js'

const still = () => 0.5 // no spread: the shot goes where it is aimed
const wallet = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })
const store = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v } } }
// A car 20 m north of the shooter, facing east (its right side towards the shooter at the south).
const car = (o = {}) => ({ id: 'a', x: 0, z: -20, h: Math.PI / 2, length: 4.4, width: 1.8, kind: 'hunter', ...o })

test('a ray meets a car where it should, and the part hit follows where on the car', () => {
  const r = rayHit(0, 0, 0, car())
  assert.ok(Math.abs(r.d - 19.1) < 0.01, `distance ${r.d}`)
  assert.equal(partOf(r).part, 'glass') // the middle of the side
  // Aim at the front wheel: 1.5 m along its length from the centre (the car faces east: +x).
  const w = rayHit(1.5, 0, 0, car())
  assert.deepEqual(partOf(w), { part: 'tyre', wheel: 1 })
  assert.equal(rayHit(0, 0, Math.PI, car()), null, 'behind the shooter')
  assert.equal(rayHit(0, 0, 0, car({ z: -200 })), null, 'out of range')
  // Head on: the front face is the engine.
  assert.equal(partOf(rayHit(0, 0, 0, car({ h: Math.PI }))).part, 'engine')
})

test('the gun: bought once, rounds by the box, a magazine and a reload', () => {
  const s = store(), gun = createGun({ storage: s, random: still })
  assert.equal(gun.fire({ x: 0, z: 0, aim: 0 }).shot, false)
  gun.give()
  assert.equal(gun.ammo, MAG * 2); assert.equal(gun.mag, MAG)
  assert.equal(createGun({ storage: s }).owned, true, 'saved')
  for (let i = 0; i < MAG; i++) assert.equal(gun.fire({ x: 0, z: 0, aim: 0 }).shot, true)
  const empty = gun.fire({ x: 0, z: 0, aim: 0 })
  assert.equal(empty.shot, false); assert.equal(empty.reason, 'empty')
  assert.equal(gun.reloading, true)
  assert.deepEqual(gun.frame(RELOAD + 0.1), [{ type: 'reload' }])
  assert.equal(gun.mag, MAG)
  const w = wallet(BOX_PRICE * 10)
  assert.equal(gun.buyAmmo(w).ok, true); assert.equal(gun.ammo, MAG + BOX)
  while (gun.ammo < CARRY) assert.equal(gun.buyAmmo(w).ok, true)
  assert.equal(gun.buyAmmo(w).ok, false)
  assert.equal(gun.fire({ x: 0, z: 0, aim: 0, race: true }).reason, 'not in a race')
})

test('two hits flatten a tyre, two flats or eight engine hits disable a car, and its people bail out', () => {
  const gun = createGun({ random: still }); gun.give(); gun.buyAmmo(wallet(1e6))
  const t = car()
  let r = gun.fire({ x: 1.5, z: 0, aim: 0, targets: [t] })
  assert.equal(r.hit.part, 'tyre'); assert.equal(r.hit.flat, false)
  r = gun.fire({ x: 1.5, z: 0, aim: 0, targets: [t] })
  assert.equal(r.hit.flat, true)
  gun.fire({ x: -1.5, z: 0, aim: 0, targets: [t] })
  r = gun.fire({ x: -1.5, z: 0, aim: 0, targets: [t] })
  assert.equal(r.hit.disabled, true); assert.equal(r.hit.bailed, true)
  assert.ok(r.news.some((n) => n.type === 'bailed'))
  assert.equal(gun.state('a').disabled, true)
  // Solid tyres never go flat; armour turns most engine hits away.
  const g2 = createGun({ random: still }); g2.give()
  const solid = car({ id: 'b', tyres: 'solid' })
  for (let i = 0; i < 4; i++) assert.equal(g2.fire({ x: 1.5, z: 0, aim: 0, targets: [solid] }).hit.flat, false)
  const g3 = createGun({ random: () => 0.5 }); g3.give()
  const van = car({ id: 'v', h: Math.PI, armour: 0.9 })
  assert.ok(!g3.fire({ x: 0, z: 0, aim: 0, targets: [van] }).news.some((n) => n.type === 'engine'))
})

test('shots at a KSS unit raise the chase to 3, and every shooting goes on the docket', async () => {
  const { createWanted, ranks } = await import('../public/wanted.js')
  const gun = createGun({ random: still }); gun.give()
  const r = gun.fire({ x: 0, z: 0, aim: 0, targets: [car({ id: 'u1', unit: true, kind: 'patrol' })] })
  assert.equal(r.heat, 1); assert.equal(r.least, 3)
  assert.deepEqual(r.charges, ['shooting', 'shot-unit'])
  assert.deepEqual(r.news[0], { type: 'shot', x: 0, z: 0 }, 'where, so people nearby run')
  // The same incident: the unit is not charged twice, and the shooting is one.
  gun.frame(5)
  assert.deepEqual(gun.fire({ x: 0, z: 0, aim: 0, targets: [car({ id: 'u1', unit: true })] }).charges, [])
  assert.equal(gun.fire({ x: 0, z: 0, aim: 0, targets: [car({ id: 't', kind: 'traffic' })] }).heat, 0)
  // Later, a new incident.
  gun.frame(30)
  assert.deepEqual(gun.fire({ x: 0, z: 0, aim: Math.PI }).charges, ['shooting'])
  // Every charge is a docket event, and each puts the docket up a level for good.
  const docket = createWanted()
  for (const c of r.charges) docket.note(c)
  assert.equal(docket.level, 2); assert.equal(docket.marked, 2); assert.equal(docket.shootings, 2)
  assert.equal(docket.drop(), 2, 'the bent clerk cannot buy a shooting off')
  assert.equal(docket.points, ranks[2].points)
})

test('people on foot can be shot: they go down once, and the chase follows', () => {
  assert.ok(rayPerson(0, 0, 0, { x: 0.2, z: -10 }))
  assert.equal(rayPerson(0, 0, 0, { x: 1, z: -10 }), null)
  assert.equal(rayPerson(0, 0, 0, { x: 0, z: 10 }), null, 'behind')
  const gun = createGun({ random: still }); gun.give()
  const r = gun.fire({ x: 0, z: 0, aim: 0, targets: [{ id: 'p1', x: 0, z: -12, person: true }, car({ id: 'behind', z: -30 })] })
  assert.equal(r.hit.id, 'p1'); assert.equal(r.hit.down, true)
  assert.equal(r.least, 2); assert.deepEqual(r.charges, ['shooting', 'shot-person'])
  assert.ok(r.news.some((n) => n.type === 'down' && n.id === 'p1' && !n.unit))
  // Already down: the next shot goes past.
  assert.equal(gun.fire({ x: 0, z: 0, aim: 0, targets: [{ id: 'p1', x: 0, z: -12, person: true }] }).hit, null)
  const o = gun.fire({ x: 0, z: 0, aim: 0, targets: [{ id: 'cop', x: 0, z: -8, person: true, unit: true }] })
  assert.equal(o.least, 3); assert.ok(o.news.some((n) => n.type === 'down' && n.unit))
  assert.deepEqual(o.charges, ['shot-officer'], 'the same incident: no second shooting charge')
})

test('online: only between players who both switched it on, and the one hit decides', () => {
  assert.equal(fairGame({ pvp: true }, { pvp: true }), true)
  assert.equal(fairGame({ pvp: true }, {}), false)
  const gun = createGun({ random: still }); gun.give()
  // The shooter's own game does not apply damage to another player's car.
  const r = gun.fire({ x: 0, z: 0, aim: 0, targets: [car({ id: 'peer', player: true })] })
  assert.equal(r.hit.remote, true); assert.equal(gun.state('peer'), null)
  // The other player's game traces the shot against its own car.
  const mine = { x: 0, z: -20, h: Math.PI / 2, length: 4.4, width: 1.8 }
  const theirs = { x: 0, z: 0, pvp: true, shots: [r.aimed] }
  const blows = struck(theirs, mine, { me: { pvp: true } })
  assert.equal(blows.length, 1); assert.equal(blows[0].zone, 'right'); assert.ok(blows[0].harm > 0)
  assert.deepEqual(struck(theirs, mine, { me: {} }), [], 'this player has it off')
  assert.deepEqual(struck({ ...theirs, shots: [Math.PI] }, mine, { me: { pvp: true } }), [], 'a claimed shot that missed')
  assert.ok(struck(theirs, mine, { me: { pvp: true }, glass: 2 })[0].held, 'bulletproof glass')
})

test('the nearest car in the line of fire takes the shot', () => {
  const gun = createGun({ random: still }); gun.give()
  const r = gun.fire({ x: 0, z: 0, aim: 0, targets: [car({ id: 'far', z: -40 }), car({ id: 'near', z: -15 })] })
  assert.equal(r.hit.id, 'near')
  // Where it landed, and the gunfx.js kind: the near car's side faces the shooter 15 m north, 0.9 m in.
  assert.ok(Math.abs(r.hit.at.z + 14.1) < 0.01 && Math.abs(r.hit.at.x) < 0.01, JSON.stringify(r.hit.at))
  assert.equal(r.hit.fx, 'glass')
})

test('incoming fire: blows on the face towards the shooter; bulletproof glass holds, armour softens', () => {
  const me = { x: 0, z: 0, h: 0, speed: 0 } // facing north
  const right = { x: 10, z: 0, h: 0, speed: 0, rate: 50 }
  const hits = incoming(right, me, 1, { random: () => 0.1 })
  assert.ok(hits.length > 0)
  for (const h of hits) assert.equal(h.zone, 'right')
  assert.ok(incoming(right, me, 1, { random: () => 0.1, glass: 2 }).every((h) => h.held || h.harm > 0))
  const soft = incoming(right, me, 1, { random: () => 0.9, armour: 0.5 })
  assert.equal(soft.length, 0, 'every shot missed at 0.9')
  const plated = incoming(right, me, 1, { random: () => 0.5, armour: 0.5 }).filter((h) => !h.held)
  const bare = incoming(right, me, 1, { random: () => 0.5 }).filter((h) => !h.held)
  if (plated.length && bare.length) assert.ok(plated[0].harm < bare[0].harm)
  assert.deepEqual(incoming({ x: 100, z: 0, h: 0 }, me, 1), [], 'out of range')
})

test('a crew hold-up: disable the runner, pull up, load, and the network marks you', () => {
  const job = createHoldup('crew', { network: 'n1', random: () => 0.3 })
  const tg = (x, speed = 0) => ({ runner: { x, z: 0, speed } })
  assert.equal(shooters(job, tg(20)).length, 1)
  job.frame(0.1, { car: { x: 0, z: 0, speed: 10 }, targets: tg(20, 10) })
  job.note([{ type: 'disabled', id: 'runner' }])
  assert.deepEqual(job.frame(0.1, { car: { x: 0, z: 0, speed: 5 }, targets: tg(20) }).map((n) => n.type), ['holdup-stopped'])
  assert.equal(shooters(job, tg(20)).length, 0, 'they gave up')
  const grabbing = job.frame(0.1, { car: { x: 12, z: 0, speed: 0 }, targets: tg(20) })
  assert.deepEqual(grabbing.map((n) => n.type), ['holdup-alarm'])
  let done = null
  for (let t = 0; t < GRAB_TIME + 1 && !done; t += 0.5) done = job.frame(0.5, { car: { x: 12, z: 0, speed: 0 }, targets: tg(20) }).find((n) => n.type === 'holdup-done')
  assert.ok(done); assert.equal(done.network, 'n1'); assert.ok(done.take.items[0].n >= 1)
})

test('a cash convoy: the alarm at once, the escort first, and a big take', () => {
  const job = createHoldup('cash', { random: () => 0.5 })
  const tg = (speed) => ({ van: { x: 10, z: 0, speed }, escort: { x: 30, z: 0, speed } })
  const first = job.frame(0.1, { car: { x: 0, z: 0, speed: 0 }, targets: tg(0) })
  assert.equal(first[0].type, 'holdup-alarm'); assert.equal(first[0].heat, 5)
  // Boxed in with the escort still running: not stopped.
  for (let t = 0; t < BOX_TIME + 1; t += 0.5) job.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tg(0) })
  assert.equal(job.stage, 'tail')
  job.note([{ type: 'disabled', id: 'escort' }])
  for (let t = 0; t < BOX_TIME + 1; t += 0.5) job.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tg(0) })
  assert.equal(job.stage, 'grab')
  for (let t = 0; t < GRAB_TIME + 1; t += 0.5) job.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tg(0) })
  assert.equal(job.stage, 'done'); assert.ok(job.take.cash >= 40000)
  // The van's tough tyres: two of every three hits do not count.
  assert.deepEqual([job.tough('van'), job.tough('van'), job.tough('van')], [true, true, false])
})

test('a target that gets away is lost', () => {
  const job = createHoldup('crew')
  const out = job.frame(0.1, { car: { x: 0, z: 0, speed: 0 }, targets: { runner: { x: 500, z: 0, speed: 30 } } })
  assert.deepEqual(out.map((n) => n.type), ['holdup-lost'])
})
