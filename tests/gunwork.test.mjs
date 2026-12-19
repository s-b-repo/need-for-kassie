// gunwork.js: the gun, its look and the hold-ups in the open world, against stand-ins for the host.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGunwork, pathOf, RATE, AIM, ENGAGE } from '../public/gunwork.js'

const seeded = (s = 5) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const scene = () => ({ kids: new Set(), add(m) { this.kids.add(m) }, remove(m) { this.kids.delete(m) } })
function trafficWith(cars) {
  const n = cars.length, f = () => new Float32Array(n)
  const t = { n, x: f(), z: f(), h: f(), v: f(), timer: f(), harm: f(), kind: new Uint8Array(n), wrecked: new Uint8Array(n), wrecks: 0, knocked: [], knock(i) { this.knocked.push(i) } }
  cars.forEach((c, i) => { t.x[i] = c.x; t.z[i] = c.z; t.h[i] = c.h ?? 0; t.v[i] = c.v ?? 10; t.kind[i] = c.kind ?? 0 })
  return t
}
function host(extra = {}) {
  const log = { filed: [], raised: [], offence: [], said: [], cues: [], fell: [], scared: 0, paid: [], noted: [], texts: [] }
  const walkers = { people: extra.people ?? [], scare: () => ++log.scared, fell: (x, z, r, from) => (log.fell.push([x, z]), 0) }
  const cases = { note: (n) => log.noted.push(n), text: (from, body, replies, on) => log.texts.push({ from, body, replies, on }) }
  let owned = false
  const g = createGunwork({
    scene: extra.scene ?? scene(), storage: store(), random: seeded(extra.seed ?? 7), walkers, traffic: extra.traffic ?? trafficWith([]),
    chase: extra.chase ?? { units: [], heat: 0 }, cases,
    say: (t) => log.said.push(t), cue: (c) => log.cues.push(c), raise: (l, c) => log.raised.push([l, c]), offence: (l, r) => log.offence.push([l, r]),
    filed: (n) => log.filed.push(n), pay: (n) => log.paid.push(n), owns: (id) => id === 'pistol' && owned,
    route: extra.route ?? (async () => null), nearestRoad: (x, z) => ({ x, z }),
    extra: extra.peers ?? (() => []), onShot: (r) => log.sent?.push(r.aimed),
  })
  return { g, log, own: () => (owned = true) }
}
test('another player (online, both allowed): the shot is sent, the hit changes nothing here', () => {
  const peers = () => [{ id: 'peer:abc', x: 0, z: -18, h: Math.PI / 2, length: 4.4, width: 1.8, kind: 'player', player: true }]
  const { g, log, own } = host({ peers })
  log.sent = []
  own()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  const shots = shoot(g, ctx, 8)
  assert.equal(log.sent.length, shots.filter((r) => r?.shot).length, 'every shot fired was sent')
  assert.ok(shots.some((r) => r?.hit?.id === 'peer:abc'), 'the other car was in the line of fire')
  assert.equal(log.fell.length, 0)
})

const car = (x = 0, z = 0, h = 0) => ({ x, y: 0, z, h, vx: 0, vz: 0 })
// Fire at will: each shot after the rate allows.
const shoot = (g, ctx, n) => { const out = []; for (let i = 0; i < n; i++) { g.frame(0.1, ctx); g.frame(0.1, ctx); out.push(g.trigger()) } return out }

test('no gun, no shot; bought on the black market, it is under the seat', () => {
  const { g, log, own } = host()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  assert.equal(g.trigger(), null)
  own()
  g.frame(0.1, ctx)
  assert.ok(g.gun.owned)
  assert.match(log.said.join(' '), /under the seat/)
  for (const flag of ['racing', 'story', 'bust']) {
    g.frame(RATE + 0.01, { ...ctx, [flag]: true })
    assert.equal(g.trigger(), null, 'no shooting: ' + flag)
  }
})

test('a car ahead: its tyres go, it stops with its driver gone; a shooting on the docket once, a patrol hears it', () => {
  const traffic = trafficWith([{ x: 0, z: -25, h: Math.PI / 2, v: 10 }])
  const { g, log, own } = host({ traffic })
  own()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  const shots = shoot(g, ctx, 15)
  assert.ok(shots.some((r) => r?.hit), 'something hit')
  assert.equal(log.filed.filter((c) => c === 'shooting').length, 1, 'one incident')
  assert.ok(log.offence.length > 0, 'a patrol in earshot can answer it')
  assert.ok(log.cues.includes('gun-fire') && log.cues.includes('shots-fired'))
  assert.ok(log.scared > 0, 'people near the shot run')
  if (shots.some((r) => r?.hit?.disabled)) { assert.equal(traffic.wrecked[0], 1); assert.deepEqual(traffic.knocked, [0]) }
  assert.ok(g.fx.count.flashes >= 0)
})

test('a person: falls and stays down (walkers.fell), on the docket, and the chase comes', () => {
  const { g, log, own } = host({ people: [{ x: 0.2, z: -12, state: 'up' }] })
  own()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  let r = null
  for (let i = 0; i < 12 && !r?.hit; i++) r = shoot(g, ctx, 1)[0]
  assert.ok(r?.hit, 'hit')
  assert.equal(log.fell.length, 1)
  assert.ok(log.filed.includes('shot-person'))
  assert.ok(log.raised.some(([l]) => l >= 2))
})

test('a KSS unit: shot-unit, three stars at least; disabled, it drops out', () => {
  const u = { kind: 'patrol', car: { x: 0, z: -20, h: Math.PI / 2, vx: 0, vz: 0, damage: 0 } }
  const { g, log, own } = host({ chase: { units: [u], heat: 1 } })
  own()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  shoot(g, ctx, 30)
  assert.ok(log.filed.includes('shot-unit'))
  assert.ok(log.raised.some(([l, c]) => l === 3 && c === 3))
})

test('the Kluis van: offered by text, driven along a real route, stopped, robbed, paid', async () => {
  const sc = scene()
  // A straight street north from 300 m ahead, 3 km long.
  const route = async (a, b) => ({ points: [a.x, a.z, a.x, a.z - 1500, a.x, a.z - 3000] })
  const { g, log, own } = host({ scene: sc, route, seed: 3 })
  own()
  const me = car(3.5, 0, 0)
  const ctx = { car: me, night: 1 }
  for (let t = 0; t < 1300 && !log.texts.length; t += 0.1) g.frame(0.1, ctx)
  assert.equal(log.texts.length, 1, 'a hold-up offer came by text')
  assert.deepEqual(log.texts[0].replies.map((r) => r.id), ['in', 'out'])
  log.texts[0].on('in')
  await new Promise((r) => setTimeout(r, 10))
  assert.ok(g.job, 'a job')
  assert.equal(g.marks.length, 2, 'van and escort on the map')
  assert.ok(sc.kids.size >= 2)
  // Drive alongside the escort, a little ahead of its middle, shooting out of the left window until it stops.
  const wallet = { cash: 1e6, spend(n) { this.cash -= n; return true } }
  const mark = (id) => g.marks.find((m) => m.colour === (id === 'van' ? '#2fbf71' : '#9fe8c0'))
  let escortOut = false
  for (let i = 0; i < 600 && !escortOut; i++) {
    const v = mark('escort')
    Object.assign(me, { x: v.x + 6, z: v.z - 1.5, h: 0, vx: 0, vz: -13 })
    g.pointer(0.5 + Math.atan2(v.x - me.x, -(v.z - me.z)) / (2 * AIM))
    if (g.gun.ammo < 3) g.buyAmmo(wallet)
    g.frame(0.1, ctx); g.frame(0.1, ctx)
    const r = g.trigger()
    if (r?.hit?.disabled && r.hit.id === 'escort') escortOut = true
  }
  assert.ok(escortOut, 'the escort is disabled')
  // Then box the van in: across its nose until it stops and the guards give up.
  for (let t = 0; t < 30 && g.job?.stage === 'tail'; t += 0.1) {
    const v = mark('van')
    Object.assign(me, { x: v.x, z: v.z - 6, vx: 0, vz: 0 })
    g.frame(0.1, ctx)
  }
  assert.notEqual(g.job?.stage, 'tail', 'stopped: ' + log.said.slice(-3).join(' | '))
  // Pull up beside it and wait for the cases.
  const van = g.marks.find((m) => m.colour === '#2fbf71')
  Object.assign(me, { x: van.x + 4, z: van.z, vx: 0, vz: 0 })
  for (let t = 0; t < 12 && !log.paid.length; t += 0.1) g.frame(0.1, ctx)
  assert.equal(log.paid.length, 1, 'paid: ' + log.said.slice(-4).join(' | '))
  assert.ok(log.paid[0] > 0)
  assert.ok(log.cues.includes('holdup-alarm') && log.cues.includes('holdup-done'))
  // Driving away clears the vehicles.
  Object.assign(me, { x: van.x + 2000, z: van.z })
  for (let t = 0; t < 8; t += 0.5) g.frame(0.5, ctx)
  assert.equal(g.marks.length, 0)
  g.dispose()
})

test('pathOf: distance along route points', () => {
  const p = pathOf([0, 0, 0, -100, 100, -100])
  assert.equal(p.length, 200)
  const a = p.at(150)
  assert.ok(Math.abs(a.x - 50) < 1e-9 && Math.abs(a.z + 100) < 1e-9 && Math.abs(a.h - Math.PI / 2) < 1e-9)
})

test('the van is just a van on its round until he closes in: no alarm, no stars, not lost from a standstill', async () => {
  const route = async (a) => ({ points: [a.x, a.z, a.x, a.z - 3000] })
  const { g, log, own } = host({ route })
  own()
  const me = car(3.5, 0, 0), ctx = { car: me }
  g.frame(0.1, ctx)
  assert.equal(await g.start(), 'started')
  for (let t = 0; t < 20; t += 0.1) g.frame(0.1, ctx)
  assert.deepEqual(log.raised, [], 'no stars for a van he never went near')
  assert.ok(g.job && g.job.stage === 'tail', 'still on: ' + log.said.slice(-2).join(' | '))
  // Up to it: now the crew sees him.
  const van = g.marks.find((m) => m.role === 'van')
  Object.assign(me, { x: van.x + 8, z: van.z + 30 })
  g.frame(0.1, ctx)
  assert.ok(log.cues.includes('holdup-alarm') && log.raised.length > 0)
  assert.ok(ENGAGE >= 100)
})

test('a second hold-up in the same run can be won: the last one\'s wear on the van and escort is forgotten', async () => {
  const route = async (a) => ({ points: [a.x, a.z, a.x, a.z - 3000] })
  const { g, log, own } = host({ route, seed: 3 })
  own()
  const me = car(3.5, 0, 0), ctx = { car: me, night: 1 }
  const wallet = { cash: 1e6, spend(n) { this.cash -= n; return true } }
  const mark = (role) => g.marks.find((m) => m.role === role)
  async function rob() {
    assert.equal(await g.start(), 'started')
    for (let i = 0; i < 600 && g.job && g.job.stage === 'tail' && !g.gun.state('escort')?.disabled; i++) {
      const v = mark('escort')
      Object.assign(me, { x: v.x + 6, z: v.z - 1.5, h: 0, vx: 0, vz: -13 })
      g.pointer(0.5 + Math.atan2(v.x - me.x, -(v.z - me.z)) / (2 * AIM))
      if (g.gun.ammo < 3) g.buyAmmo(wallet)
      g.frame(0.1, ctx); g.frame(0.1, ctx)
      g.trigger()
    }
    for (let t = 0; t < 30 && g.job?.stage === 'tail'; t += 0.1) { const v = mark('van'); Object.assign(me, { x: v.x + Math.sin(v.h) * 6, z: v.z - Math.cos(v.h) * 6, vx: 0, vz: 0 }); g.frame(0.1, ctx) }
    const van = mark('van')
    Object.assign(me, { x: van.x + Math.cos(van.h) * 4, z: van.z + Math.sin(van.h) * 4, vx: 0, vz: 0 })
    for (let t = 0; t < 12 && g.job; t += 0.1) g.frame(0.1, ctx)
    Object.assign(me, { x: me.x + 2000 })
    for (let t = 0; t < 10 && g.marks.length + (g.job ? 1 : 0); t += 0.5) g.frame(0.5, ctx)
    for (let t = 0; t < 300; t += 0.5) g.frame(0.5, ctx)
  }
  g.frame(0.1, ctx)
  await rob()
  await rob()
  assert.equal(log.paid.length, 2, 'paid twice: ' + log.said.slice(-3).join(' | '))
})

test('a reused traffic slot: the new car there can be stopped too', () => {
  const traffic = trafficWith([{ x: 0, z: -20, h: Math.PI / 2, v: 10 }])
  traffic.tint = new Uint8Array(1)
  const { g, own } = host({ traffic })
  own()
  const ctx = { car: car() }
  g.frame(0.1, ctx)
  const wallet = { cash: 1e6, spend(n) { this.cash -= n; return true } }
  const until = () => { for (let i = 0; i < 300; i++) { const r = shoot(g, ctx, 1)[0]; if (g.gun.ammo < 3) g.buyAmmo(wallet); if (r?.hit?.disabled) return true } return false }
  assert.ok(until(), 'the first car')
  // The slot respawns another car (a different look) where it was.
  traffic.wrecked[0] = 0; traffic.tint[0] = 3; traffic.x[0] = 0; traffic.z[0] = -20
  assert.ok(until(), 'the next car in that slot')
})
