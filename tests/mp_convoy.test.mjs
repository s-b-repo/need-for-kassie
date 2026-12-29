// Tests for public/mpConvoy.js (Convoys + Co-op Spin Meet) and spinshowlife.js online co-op integration.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONVOY_BONUS_MULT,
  CONVOY_ESCORT_BONUS,
  SPIN_MEET_PER_PEER,
  createMpConvoy,
  createMpSpinMeet,
} from '../public/mpConvoy.js'
import { createSpinShowLife } from '../public/spinshowlife.js'

const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)
const P3 = 'c'.repeat(64)

test('mpConvoy: invite/join, leader GPS sync, +25% proximity bonus, rally summon, escort assist & leader transfer', () => {
  let t = 10_000
  const c1 = createMpConvoy({ now: () => t })
  const c2 = createMpConvoy({ now: () => t })

  // P1 invites P2 -> auto-forms convoy
  const inv = c1.invite(P2, { me: P1, car: { x: 10, z: 20 }, map: 'm1' })
  assert.equal(inv.ok, true)
  const rxInv = c2.onEvent(inv.event, P1, { me: P2 })
  assert.equal(rxInv[0]?.type, 'invite')

  const acc = c2.acceptInvite(inv.event.id, { me: P2, map: 'm1' })
  assert.equal(acc.ok, true)
  const rxJoin = c1.onEvent(acc.event, P2, { me: P1 })
  assert.equal(rxJoin[0]?.type, 'member-joined')
  assert.equal(c1.snapshot().members.length, 2)

  // Leader GPS auto-syncs to convoy mate
  const gps = c1.broadcastGps({ x: 400, z: -600, label: 'Vilakazi St', me: P1, map: 'm1' })
  assert.equal(gps.ok, true)
  const rxGps = c2.onEvent(gps.event, P1, { me: P2 })
  assert.equal(rxGps[0]?.type, 'gps')
  assert.equal(rxGps[0]?.gps.label, 'Vilakazi St')

  // Rolling within 180 m activates +25% bonus and periodic cruise bonus
  const f1 = c1.frame(1.0, {
    car: { x: 0, z: 0, speed: 15 },
    peers: [{ id: P2, x: 90, z: 0, age: 50 }],
    me: P1,
  })
  assert.equal(f1[0]?.type, 'bonus-on')
  assert.equal(c1.payMultiplier(), CONVOY_BONUS_MULT)

  // Driving too far (> 180 m) disables proximity bonus cleanly
  c1.frame(1.0, {
    car: { x: 0, z: 0, speed: 15 },
    peers: [{ id: P2, x: 500, z: 0, age: 50 }],
    me: P1,
  })
  assert.equal(c1.payMultiplier(), 1)

  // Leader summon rally
  const rally = c1.summonRally({ car: { x: 50, z: -50 }, me: P1, map: 'm1' })
  assert.equal(rally.ok, true)
  const rxRally = c2.onEvent(rally.event, P1, { me: P2 })
  assert.equal(rxRally[0]?.type, 'rally')

  // Escort assist bonus when defending nearby convoy mate
  const escort = c1.noteEscortAssist({ car: { x: 0, z: 0 }, peers: [{ id: P2, x: 60, z: 0 }], me: P1 })
  assert.equal(escort?.cash, CONVOY_ESCORT_BONUS)

  // Leader disconnect promotes remaining mate deterministically
  const left = c2.onPeerLeave(P1)
  assert.equal(left[0]?.promoted, true)
  assert.equal(c2.snapshot().leader, P2)
})

test('mpSpinMeet & spinshowlife: co-op spinning stacks +35% per nearby spinner up to +105% and broadcasts 0.5 Hz', () => {
  let t = 5_000
  const meet = createMpSpinMeet({ now: () => t })

  // Broadcast throttled to 0.5 Hz (every 2 s)
  const b1 = meet.maybeBroadcast({ active: true, x: 100, z: -100, hype: 60, tier: 2, map: 'm1' })
  assert.equal(b1?.type, 'mp-spin-hype')
  assert.equal(meet.maybeBroadcast({ active: true, x: 100, z: -100, hype: 70, tier: 2, map: 'm1' }), null)
  t += 2100
  assert.ok(meet.maybeBroadcast({ active: true, x: 100, z: -100, hype: 80, tier: 2, map: 'm1' }))

  // Two remote spinners within 55 m stack +70% (1.7x)
  meet.onEvent({ type: 'mp-spin-hype', v: 1, map: 'm1', x: 110, z: -105, score: 90, combo: 2 }, P2, { me: P1 })
  meet.onEvent({ type: 'mp-spin-hype', v: 1, map: 'm1', x: 95, z: -90, score: 120, combo: 3 }, P3, { me: P1 })
  const bonus = meet.bonusAt(100, -100)
  assert.equal(bonus.count, 2)
  assert.equal(bonus.mult, Math.round((1 + 2 * SPIN_MEET_PER_PEER) * 100) / 100)

  // spinshowlife.js applies co-op Spin Meet multiplier on bank and broadcasts ticks when online
  const paid = [], ticks = []
  const h = {
    online: { active: true },
    car: { x: 100, z: -100, h: 0, speed: 6, w: 2.3, slip: 0.7, handbrake: true, rpm: 0.8 },
    build: { vehicle: 17, glow: 2 },
    city: { inBuilding: () => false, inWater: () => false },
    proj: { world: (lat, lon) => [lon * 100, lat * 100] },
    random: () => 0.4,
    money: (n) => 'R' + n,
    say() {}, showCallout() {}, cue() {},
    pay: (n, l) => paid.push([n, l]),
    raiseChase() {},
    deeds: { add() {}, top() {} },
    walkers: { people: [], scare() {} },
    features: {
      get: (id) => (id === 'mpsocial' ? {
        spinBonus: (x, z) => meet.bonusAt(x, z),
        onSpinTick: (st) => ticks.push(st),
      } : null),
    },
    chase: { heat: 0 },
  }
  const life = createSpinShowLife(h)
  life.heard('revpop')
  for (let i = 0; i < 25; i++) life.frame(0.2)
  assert.ok(ticks.length > 0, 'online spinning broadcasts spin ticks')
  h.car.speed = 0; h.car.w = 0; h.car.slip = 0; h.car.handbrake = false; h.car.x = 160
  life.frame(0.2)
  assert.equal(paid.length, 1)
  assert.ok(paid[0][1].includes('Co-op Spin Meet'), 'payout label records co-op Spin Meet')
  life.dispose()
})
