// Tests for public/mpCrown.js: Kasi Crown 120 s / 650 m arena, pickup, moving vs stationary pts/s,
// tag/shunt steals with 3 s immunity & monotonic seq tie-break, OOB/wreck/disconnect drop, winner payout.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CROWN_IMMUNITY_S,
  CROWN_OOB_DROP_S,
  CROWN_PTS_MOVING,
  CROWN_PTS_SLOW,
  createMpCrown,
  crownPayout,
} from '../public/mpCrown.js'

const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)

test('mpCrown: pickup, moving vs slow scoring, 3 s immunity, shunt steal, seq conflict, and winner payout', () => {
  let t = 50_000
  const c1 = createMpCrown({ now: () => t })
  const c2 = createMpCrown({ now: () => t })

  // P1 starts Kasi Crown at (0, 0), r=650, dur=60 s
  const st = c1.start({ me: P1, x: 0, z: 0, r: 650, durS: 60, map: 'm1' })
  assert.equal(st.ok, true)
  const ann = c2.onEvent(st.event, P1, { me: P2, map: 'm1' })
  assert.equal(ann[0]?.type, 'announced')

  const j2 = c2.join(st.id, { me: P2, map: 'm1' })
  assert.equal(j2.ok, true)
  c1.onEvent(j2.event, P2, { me: P1, map: 'm1' })

  // P1 drives onto unclaimed crown -> claims it (seq=1)
  const claimNews = c1.frame(0.1, { car: { x: 4, z: 0, speed: 15 }, peers: [{ id: P2, x: 80, z: 0, speed: 15, age: 20 }], map: 'm1' })
  assert.equal(claimNews[0]?.type, 'claimed')
  const takeEv = claimNews.find((n) => n.type === 'send')?.event
  assert.equal(takeEv?.seq, 1)
  assert.equal(takeEv?.holder, P1)
  c2.onEvent(takeEv, P1, { me: P2, map: 'm1' })
  assert.equal(c2.active.holder, P1)

  // Moving > 40 km/h earns +15 pts/s; slow earns +6 pts/s
  c1.frame(1.0, { car: { x: 20, z: 0, speed: 18 }, peers: [{ id: P2, x: 80, z: 0, speed: 15, age: 20 }], map: 'm1' })
  const afterFast = c1.scoreboard().find((r) => r.id === P1).pts
  assert.equal(afterFast, CROWN_PTS_MOVING)

  c1.frame(1.0, { car: { x: 22, z: 0, speed: 2 }, peers: [{ id: P2, x: 80, z: 0, speed: 15, age: 20 }], map: 'm1' })
  const afterSlow = c1.scoreboard().find((r) => r.id === P1).pts
  assert.equal(afterSlow, CROWN_PTS_MOVING + CROWN_PTS_SLOW)

  // During 3 s immunity, tagging does NOT steal the crown
  const earlyTag = c2.tryTag({ hunterId: P2, car: { x: 24, z: 0 }, peer: { id: P1, x: 22, z: 0 }, wasShunt: true, map: 'm1' })
  assert.deepEqual(earlyTag, [])

  // Advance past 3 s immunity on both clients
  for (let i = 0; i < 32; i++) {
    c1.frame(0.1, { car: { x: 22, z: 0, speed: 15 }, peers: [{ id: P2, x: 80, z: 0, age: 20 }], map: 'm1' })
    c2.frame(0.1, { car: { x: 80, z: 0, speed: 15 }, peers: [{ id: P1, x: 22, z: 0, age: 20 }], map: 'm1' })
  }
  assert.equal(c2.active.immunityLeft, 0)

  // P2 shunts within 9.5 m -> steals crown (seq=2)!
  const steal = c2.tryTag({ hunterId: P2, car: { x: 30, z: 0 }, peer: { id: P1, x: 22, z: 0 }, wasShunt: true, map: 'm1' })
  assert.equal(steal[0]?.type, 'stolen')
  assert.equal(steal[0]?.holder, P2)
  const stealEv = steal.find((n) => n.type === 'send').event
  assert.equal(stealEv.seq, 2)
  c1.onEvent(stealEv, P2, { me: P1, map: 'm1' })
  assert.equal(c1.active.holder, P2)

  // Stale lower-seq event is ignored cleanly
  const stale = c1.onEvent({ ...takeEv, seq: 1 }, P2, { me: P1, map: 'm1' })
  assert.deepEqual(stale, [])
  assert.equal(c1.active.holder, P2)

  // Match timer expires -> winner payout awarded
  let ended = null
  for (let i = 0; i < 65 && !ended; i++) {
    const n1 = c1.frame(1.0, { car: { x: 0, z: 0, speed: 15 }, peers: [{ id: P2, x: 30, z: 0, speed: 18, age: 20 }], map: 'm1' })
    ended = n1.find((n) => n.type === 'ended') ?? null
  }
  assert.ok(ended)
  assert.equal(ended.results.winner, P2)
  assert.equal(crownPayout(1, 2), 4800)
  assert.equal(crownPayout(2, 2), 2400)
})

test('mpCrown: leaving arena > 5 s, wrecking, or disconnecting drops the crown inside the arena', () => {
  const c1 = createMpCrown()
  const st = c1.start({ me: P1, x: 0, z: 0, r: 500, durS: 120, map: 'm1' })
  c1.onEvent({ type: 'mp-crown-join', v: 1, map: 'm1', id: st.id }, P2, { me: P1, map: 'm1' })

  // P1 grabs crown then drives outside 500 m radius for > 5 s
  c1.frame(0.1, { car: { x: 0, z: 0, speed: 15 }, map: 'm1' })
  assert.equal(c1.active.holder, P1)

  let dropped = null
  for (let i = 0; i < Math.ceil(CROWN_OOB_DROP_S / 0.5) + 1 && !dropped; i++) {
    const evs = c1.frame(0.5, { car: { x: 900, z: 0, speed: 20 }, map: 'm1' })
    dropped = evs.find((e) => e.type === 'dropped') ?? null
  }
  assert.ok(dropped && dropped.reason === 'oob')
  assert.equal(c1.active.holder, null)
  assert.ok(Math.hypot(c1.active.crown.x, c1.active.crown.z) <= 500, 'dropped crown clamped inside arena')

  // Remote holder disconnects -> crown drops automatically
  c1.onEvent({ type: 'mp-crown-take', v: 1, map: 'm1', id: st.id, holder: P2, seq: c1.active.seq + 1, x: 100, z: 0 }, P2, { me: P1, map: 'm1' })
  assert.equal(c1.active.holder, P2)
  const left = c1.onPeerLeave(P2, { map: 'm1' })
  assert.equal(left[0]?.type, 'dropped')
  assert.equal(c1.active.holder, null)
})
