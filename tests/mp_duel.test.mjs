// Tests for public/mpDuel.js: Flash/Hoot-to-Duel P2P Outrun & 400 m Street Drag, relative delayMs
// countdown, stake cap + 90 s anti-farm cooldown, HEAT x1.75 bonus, drag foul/slip, and disconnect forfeit.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DUEL_ANTI_FARM_MS,
  DUEL_DRAG_LEN,
  DUEL_MAX_STAKE,
  clampDuelStake,
  createMpDuel,
  findChallengeTarget,
  pickDuelMode,
} from '../public/mpDuel.js'

const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)

test('mpDuel: findChallengeTarget & pickDuelMode detect brights forward cone vs hoot 360 and rolling vs drag', () => {
  const car = { x: 0, z: 0, h: 0, speed: 18 } // facing north (0, -1)
  const ahead = { id: P2, x: 5, z: -50, speed: 20, age: 50 }
  const behind = { id: 'c'.repeat(64), x: 0, z: 25, speed: 18, age: 50 }

  // Brights ignores car behind and locks onto car ahead
  const b = findChallengeTarget(car, [behind, ahead], { kind: 'brights', me: P1 })
  assert.equal(b?.peer.id, P2)
  assert.equal(b?.mode, 'outrun')

  // Hoot picks closest car in 360 degrees
  const h = findChallengeTarget(car, [behind, ahead], { kind: 'hoot', me: P1 })
  assert.equal(h?.peer.id, behind.id)

  // Stopped cars pick 400 m Drag
  assert.equal(pickDuelMode({ speed: 1 }, { speed: 0.5 }), 'drag')
  assert.equal(clampDuelStake(99999, 20_000), DUEL_MAX_STAKE)
  assert.equal(clampDuelStake(3000, 1250), 1200)
})

test('mpDuel: full P2P Outrun lifecycle with relative delayMs, HEAT x1.75 bonus, gap win, rematch & anti-farm', () => {
  let t = 10_000
  const d1 = createMpDuel({ now: () => t })
  const d2 = createMpDuel({ now: () => t })

  // 1. P1 flashes P2 for R2000 Outrun
  const req = d1.request({ me: P1, to: P2, mode: 'outrun', stake: 2000, car: { x: 0, z: 0, h: 0 }, walletCash: 10000, map: 'm1' })
  assert.equal(req.ok, true)

  // 2. P2 receives invite and accepts
  const rxReq = d2.onEvent(req.event, P1, { me: P2, car: { x: 0, z: -20, h: 0 }, map: 'm1' })
  assert.equal(rxReq[0]?.type, 'invite')

  const ans = d2.respond(req.id, { ok: true, me: P2, walletCash: 10000, map: 'm1' })
  assert.equal(ans.ok, true)
  assert.equal(ans.accepted, true)

  // 3. P1 gets acceptance and emits mp-duel-go with delayMs
  const rxAns = d1.onEvent(ans.event, P2, { me: P1, car: { x: 0, z: 0, h: 0 }, map: 'm1' })
  const goEv = rxAns.find((n) => n.type === 'send')?.event
  assert.equal(goEv?.type, 'mp-duel-go')

  // 4. P2 gets mp-duel-go (adjusted by rtt/2)
  const rxGo = d2.onEvent(goEv, P1, { me: P2, rttMs: 100, map: 'm1' })
  assert.equal(rxGo[0]?.type, 'go')
  assert.ok(d2.active.countdown < d1.active.countdown, 'defender countdown compensated by rtt/2')

  // 5. Countdown finishes -> active Outrun
  for (let i = 0; i < 20; i++) {
    t += 100
    d1.frame(0.1, { car: { x: 0, z: -20, h: 0 }, rivalPeer: { id: P2, x: 0, z: 0, h: 0, age: 20 }, map: 'm1' })
    d2.frame(0.1, { car: { x: 0, z: 0, h: 0 }, rivalPeer: { id: P1, x: 0, z: -20, h: 0, age: 20 }, map: 'm1' })
  }
  assert.equal(d1.active.phase, 'run')

  // 6. KSS joins -> HEAT OUTRUN x1.75! Then P1 pulls 260 m clear and holds 0.8 s -> P1 wins!
  let end1 = null
  for (let i = 0; i < 15 && !end1; i++) {
    t += 100
    const evs = d1.frame(0.1, {
      car: { x: 0, z: -270, h: 0 },
      rivalPeer: { id: P2, x: 0, z: 0, h: 0, age: 20 },
      heat: 2,
      map: 'm1',
    })
    end1 = evs.find((e) => e.type === 'end') ?? null
  }
  assert.ok(end1)
  assert.equal(end1.outcome, 'won')
  assert.equal(end1.heatBonus, true)
  assert.equal(end1.cash, 3500, '2000 * 1.75 HEAT bonus')
  assert.equal(d1.streak, 1)
  assert.ok(d1.rematch && d1.rematch.peerId === P2)

  // P2 receives P1's win event -> P2 loses cleanly
  const rxEnd = d2.onEvent(end1.event, P1, { me: P2, map: 'm1' })
  assert.equal(rxEnd[0]?.outcome, 'lost')

  // Anti-farm check: immediate rematch within 90 s tracks streak but pays 0 extra cash
  t += 12_000
  const req2 = d1.request({ me: P1, to: P2, mode: 'outrun', stake: 1000, car: { x: 0, z: 0, h: 0 }, walletCash: 10000, map: 'm1' })
  d2.onEvent(req2.event, P1, { me: P2, map: 'm1' })
  const ans2 = d2.respond(req2.id, { ok: true, me: P2, walletCash: 10000, map: 'm1' })
  d1.onEvent(ans2.event, P2, { me: P1, map: 'm1' })
  const disc = d1.onPeerLeave(P2, { map: 'm1' })
  assert.equal(disc[0]?.outcome, 'won')
  assert.equal(disc[0]?.cash, 0, 'anti-farm suppresses repeat payout within 90 s')
  assert.equal(d1.streak, 2)

  // After 90 s cooldown, payout works again (P2 reconnected cleanly)
  d2.reset()
  t += DUEL_ANTI_FARM_MS + 1000
  const req3 = d1.request({ me: P1, to: P2, mode: 'outrun', stake: 1000, car: { x: 0, z: 0, h: 0 }, walletCash: 10000, map: 'm1' })
  d2.onEvent(req3.event, P1, { me: P2, map: 'm1' })
  const ans3 = d2.respond(req3.id, { ok: true, me: P2, walletCash: 10000, map: 'm1' })
  d1.onEvent(ans3.event, P2, { me: P1, map: 'm1' })
  const disc3 = d1.onPeerLeave(P2, { map: 'm1' })
  assert.equal(disc3[0]?.cash, 1000)
})

test('mpDuel: 400 m Street Drag detects false-start foul and compares exact finish times', () => {
  let t = 50_000
  const d1 = createMpDuel({ now: () => t })
  const d2 = createMpDuel({ now: () => t })

  // Request Outrun, defender switches to Drag!
  const req = d1.request({ me: P1, to: P2, mode: 'outrun', stake: 1000, car: { x: 0, z: 0, h: 0 }, walletCash: 5000, map: 'm1' })
  d2.onEvent(req.event, P1, { me: P2, map: 'm1' })
  const ans = d2.respond(req.id, { ok: true, mode: 'drag', stake: 1000, me: P2, walletCash: 5000, map: 'm1' })
  const rxAns = d1.onEvent(ans.event, P2, { me: P1, car: { x: 0, z: 0, h: 0 }, map: 'm1' })
  const goEv = rxAns.find((n) => n.type === 'send').event
  d2.onEvent(goEv, P1, { me: P2, rttMs: 40, map: 'm1' })

  // Advance cleanly past 3.2 s countdown without moving
  for (let i = 0; i < 35; i++) {
    t += 100
    d1.frame(0.1, { car: { x: 0, z: 0, h: 0 }, rivalPeer: { id: P2, x: 4, z: 0, age: 10 }, map: 'm1' })
    d2.frame(0.1, { car: { x: 4, z: 0, h: 0 }, rivalPeer: { id: P1, x: 0, z: 0, age: 10 }, map: 'm1' })
  }
  assert.equal(d1.active.phase, 'run')
  assert.equal(d1.active.mode, 'drag')

  // P1 crosses 400 m in 10.0 s, P2 crosses in 10.4 s
  for (let i = 0; i < 99; i++) {
    t += 100
    d1.frame(0.1, { car: { x: 0, z: -380, h: 0 }, rivalPeer: { id: P2, x: 4, z: -360, age: 10 }, map: 'm1' })
    d2.frame(0.1, { car: { x: 4, z: -360, h: 0 }, rivalPeer: { id: P1, x: 0, z: -380, age: 10 }, map: 'm1' })
  }
  t += 100
  const fin1 = d1.frame(0.1, { car: { x: 0, z: -(DUEL_DRAG_LEN + 5), h: 0 }, rivalPeer: { id: P2, x: 4, z: -370, age: 10 }, map: 'm1' })
  const finEv1 = fin1.find((n) => n.type === 'send')?.event
  assert.equal(finEv1?.type, 'mp-duel-end')
  d2.onEvent(finEv1, P1, { me: P2, map: 'm1' })

  // P2 crosses 0.4 s later -> both resolve with exact margin!
  let end2 = null, finEv2 = null
  for (let i = 0; i < 4; i++) {
    t += 100
    const evs = d2.frame(0.1, { car: { x: 4, z: i === 3 ? -(DUEL_DRAG_LEN + 5) : -390, h: 0 }, rivalPeer: { id: P1, x: 0, z: -420, age: 10 }, map: 'm1' })
    finEv2 ??= evs.find((e) => e.type === 'send')?.event ?? null
    end2 ??= evs.find((e) => e.type === 'end') ?? null
  }
  assert.ok(end2 && end2.outcome === 'lost')
  const end1 = d1.onEvent(finEv2, P2, { me: P1, map: 'm1' }).find((e) => e.type === 'end')
  assert.ok(end1 && end1.outcome === 'won')
  assert.ok(end1.margin > 0.2 && end1.margin < 0.7)

  // False-start foul test on new drag
  t += 15_000
  const fReq = d1.request({ me: P1, to: P2, mode: 'drag', stake: 0, car: { x: 0, z: 0, h: 0 }, map: 'm1' })
  d2.onEvent(fReq.event, P1, { me: P2, map: 'm1' })
  const fAns = d2.respond(fReq.id, { ok: true, me: P2, map: 'm1' })
  d1.onEvent(fAns.event, P2, { me: P1, car: { x: 0, z: 0, h: 0 }, map: 'm1' })
  const foulEvs = d1.frame(0.1, { car: { x: 0, z: -5, h: 0 }, rivalPeer: { id: P2, x: 4, z: 0, age: 10 }, map: 'm1' })
  assert.equal(foulEvs.find((e) => e.type === 'end')?.reason, 'foul')
})
