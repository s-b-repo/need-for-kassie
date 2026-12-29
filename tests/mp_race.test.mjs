// Tests for public/mpRace.js: preset & custom pin lobbies, deterministic grid slots, host
// migration on disconnect, sequential anti-skip gates, live standings, 25 s DNF grace, witness,
// and field-scaled payouts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { RACE_DNF_GRACE_S, createMpRace, gridSlotOf, mpRacePayout } from '../public/mpRace.js'

const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)
const P3 = 'c'.repeat(64)

test('mpRace: deterministic grid slots and field-scaled payouts', () => {
  const grid = [P1, P2, P3]
  assert.deepEqual(gridSlotOf(grid, P1), { index: 0, row: 0, col: 0, backMetres: 0, laneOff: -1.8 })
  assert.deepEqual(gridSlotOf(grid, P2), { index: 1, row: 0, col: 1, backMetres: 0, laneOff: 1.8 })
  assert.deepEqual(gridSlotOf(grid, P3), { index: 2, row: 1, col: 0, backMetres: 9, laneOff: -1.8 })

  assert.equal(mpRacePayout(1, 1), 0, 'solo run pays nothing')
  assert.ok(mpRacePayout(1, 4, { pot: 1000 }) > mpRacePayout(2, 4, { pot: 1000 }))
  assert.equal(mpRacePayout(1, 4, { dnf: true }), 0)
})

test('mpRace: full 3-player race flow with anti-skip gates, live standings, DNF grace & witness', () => {
  let t = 100_000
  const r1 = createMpRace({ now: () => t })
  const r2 = createMpRace({ now: () => t })
  const r3 = createMpRace({ now: () => t })

  // P1 hosts a custom 3-checkpoint pin race
  const hosted = r1.host({
    me: P1,
    name: 'Sandton Pin Run',
    pts: [[0, 0], [300, 0], [600, 0], [900, 0]],
    pot: 1000,
    waitS: 10,
    map: 'm1',
  })
  assert.equal(hosted.ok, true)
  assert.equal(hosted.race.totalGates, 3)

  r2.onEvent(hosted.event, P1, { me: P2, map: 'm1' })
  r3.onEvent(hosted.event, P1, { me: P3, map: 'm1' })
  assert.equal(r2.openLobbies.length, 1)

  const j2 = r2.join(hosted.id, { me: P2, map: 'm1' })
  const j3 = r3.join(hosted.id, { me: P3, map: 'm1' })
  r1.onEvent(j2.event, P2, { me: P1, map: 'm1' })
  r1.onEvent(j3.event, P3, { me: P1, map: 'm1' })
  r2.onEvent(j3.event, P3, { me: P2, map: 'm1' })
  r3.onEvent(j2.event, P2, { me: P3, map: 'm1' })
  assert.equal(r1.active.participants.length, 3)

  // Host starts race -> synced 3.5 s countdown
  const go = r1.startNow({ me: P1, map: 'm1', delayMs: 3500 })
  assert.equal(go.ok, true)
  r2.onEvent(go.event, P1, { me: P2, rttMs: 60, map: 'm1' })
  r3.onEvent(go.event, P1, { me: P3, rttMs: 80, map: 'm1' })
  assert.equal(r1.active.phase, 'countdown')
  assert.equal(r2.active.phase, 'countdown')

  // Countdown finishes
  for (let i = 0; i < 40; i++) {
    t += 100
    r1.frame(0.1, { myS: 0, map: 'm1' })
    r2.frame(0.1, { myS: 0, map: 'm1' })
    r3.frame(0.1, { myS: 0, map: 'm1' })
  }
  assert.equal(r1.active.phase, 'racing')

  // Advance 5 seconds of driving
  for (let i = 0; i < 50; i++) {
    t += 100
    r1.frame(0.1, { myS: 400, map: 'm1' })
    r2.frame(0.1, { myS: 350, map: 'm1' })
  }

  // Gate too far away is rejected (anti-skip!)
  assert.deepEqual(r1.passGate({ s: 300, distToGate: 80, map: 'm1' }), [])

  // P1 passes gates 1, 2, 3 sequentially and finishes!
  const g1 = r1.passGate({ s: 300, distToGate: 5, map: 'm1' })
  const g2 = r1.passGate({ s: 600, distToGate: 5, map: 'm1' })
  const g3 = r1.passGate({ s: 900, distToGate: 5, map: 'm1' })
  assert.equal(g1.some((n) => n.type === 'gate' && n.gate === 1), true)
  assert.equal(g2.some((n) => n.type === 'gate' && n.gate === 2), true)
  const finEv1 = g3.find((n) => n.type === 'send')?.event
  assert.equal(finEv1?.type, 'mp-race-fin')

  // P2 & P3 hear P1 finished -> 25 s DNF grace starts
  r2.onEvent(finEv1, P1, { me: P2, map: 'm1' })
  assert.equal(r2.active.graceLeft, RACE_DNF_GRACE_S)

  // Live standings place finished P1 first, then P2 ahead of P3 using live 20 Hz peer S
  const live = r2.standings(new Map([[P2, 620], [P3, 410]]))
  assert.equal(live[0].id, P1)
  assert.equal(live[1].id, P2)
  assert.equal(live[2].id, P3)

  // P3 disconnects mid-race -> marked DNF immediately
  r1.onPeerLeave(P3, { map: 'm1' })
  r2.onPeerLeave(P3, { map: 'm1' })

  // P2 crosses all 3 gates -> race settles immediately (everyone finished or DNF)
  r2.passGate({ s: 300, distToGate: 4, map: 'm1' })
  r2.passGate({ s: 600, distToGate: 4, map: 'm1' })
  const p2Done = r2.passGate({ s: 900, distToGate: 4, map: 'm1' })
  const finEv2 = p2Done.find((n) => n.type === 'send')?.event
  const p2Res = p2Done.find((n) => n.type === 'finished')
  assert.ok(p2Res)
  assert.equal(p2Res.results.myPlace, 2)
  assert.ok(p2Res.results.cash > 0)
  assert.equal(p2Res.witnessEvent?.type, 'mp-race-witness')

  // P1 receives P2's finish and witness report -> P1 settles in 1st with quorum witness
  const p1Done = r1.onEvent(finEv2, P2, { me: P1, map: 'm1' })
  const p1Res = p1Done.find((n) => n.type === 'finished')
  assert.equal(p1Res.results.myPlace, 1)
  r1.onEvent(p2Res.witnessEvent, P2, { me: P1, map: 'm1' })
  assert.equal(r1.active.results.witness.agreed, true)
})

test('mpRace: host disconnect in lobby migrates coordinator to lowest peerId and auto-starts on countdown 0', () => {
  const r2 = createMpRace()
  const hostEv = {
    type: 'mp-race-host', v: 1, map: 'm1', id: 'abcd1234',
    name: 'Jozi Gold', courseId: 'jozi-gold', waitS: 6,
  }
  r2.onEvent(hostEv, P1, { me: P2, map: 'm1' })
  r2.join('abcd1234', { me: P2, map: 'm1' })
  r2.onEvent({ type: 'mp-race-join', v: 1, map: 'm1', id: 'abcd1234', ready: true }, P3, { me: P2, map: 'm1' })

  // Original host P1 disconnects! P2 (< P3) becomes coordinator seamlessly
  const mig = r2.onPeerLeave(P1, { map: 'm1' })
  assert.equal(mig[0]?.type, 'host-migrated')
  assert.equal(mig[0]?.host, P2)

  // Lobby timer expires -> P2 auto-emits mp-race-go!
  let goMsg = null
  for (let i = 0; i < 70 && !goMsg; i++) {
    const news = r2.frame(0.1, { map: 'm1' })
    goMsg = news.find((n) => n.type === 'send' && n.event.type === 'mp-race-go') ?? null
  }
  assert.ok(goMsg)
  assert.deepEqual(goMsg.event.grid, [P2, P3])
  assert.equal(r2.active.phase, 'countdown')
})
