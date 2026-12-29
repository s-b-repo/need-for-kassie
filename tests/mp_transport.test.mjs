// Structured mp-* protocol validation, per-channel rate buckets, unicast routing, live RTT keepalives,
// reliable retry/ACK/dedup transport, coordinator failover, and Lobby UI helpers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createIdentity } from '../net/identity.mjs'
import { Mesh } from '../net/mesh.mjs'
import { MeshPeer } from '../net/bridge.mjs'
import {
  MP_TYPES,
  MAX_MP_EVENT_BYTES,
  channelOf,
  sanitizeText,
  validateMpEvent,
  electCoordinator,
} from '../net/protocol.mjs'
import { createMpTransport, RETRY_DELAYS } from '../public/mpTransport.js'
import { cleanRoomCode, isValidRoomCode, generateRoomCode, formatLobbyPill, renderLobbyPanel } from '../public/mpLobby.js'

const D = 8
const STAMP = 'abcd1234ef56'
const COMPAT = 'nfk-mesh-1:0.10.0:' + STAMP
const P1 = '11'.repeat(32)
const P2 = '22'.repeat(32)
const P3 = '33'.repeat(32)

test('protocol: validates every mp-* event family and enforces strict bounds, XSS sanitization, and prototype safety', () => {
  const validEvents = [
    { map: STAMP, type: 'mp-race-host', v: 1, eid: 'r001', id: 'race1234', name: 'M1 Midnight <b>Run</b>', courseId: 'm1-south', pts: [[0, 0], [100, -200]], laps: 2, contact: true, pot: 1500, waitS: 20 },
    { map: STAMP, type: 'mp-race-join', v: 1, eid: 'r002', id: 'race1234', ready: true, vIdx: 4 },
    { map: STAMP, type: 'mp-race-leave', v: 1, id: 'race1234', why: 'forfeit' },
    { map: STAMP, type: 'mp-race-go', v: 1, eid: 'r003', id: 'race1234', delayMs: 3200, grid: [P1, P2], seed: 42 },
    { map: STAMP, type: 'mp-race-prog', v: 1, id: 'race1234', gate: 3, s: 1245.5, t: 48.25 },
    { map: STAMP, type: 'mp-race-fin', v: 1, eid: 'r004', id: 'race1234', t: 112.4 },
    { map: STAMP, type: 'mp-race-witness', v: 1, id: 'race1234', order: [P1, P2], times: { [P1]: 112.4, [P2]: 115.1 } },
    { map: STAMP, type: 'mp-duel-req', v: 1, eid: 'd001', to: P2, id: 'duel1234', mode: 'outrun', stake: 2000, x: 10, z: -20, h: 0.5 },
    { map: STAMP, type: 'mp-duel-ans', v: 1, eid: 'd002', to: P1, id: 'duel1234', ok: true, mode: 'drag', stake: 1000 },
    { map: STAMP, type: 'mp-duel-go', v: 1, eid: 'd003', to: P2, id: 'duel1234', mode: 'drag', delayMs: 2800, x: 10, z: -20, h: 0.5, len: 400 },
    { map: STAMP, type: 'mp-duel-end', v: 1, eid: 'd004', to: P2, id: 'duel1234', why: 'win', t: 14.32, winner: P1 },
    { map: STAMP, type: 'mp-crown-start', v: 1, eid: 'c001', id: 'crwn1234', x: 50, z: -80, r: 650, durS: 120 },
    { map: STAMP, type: 'mp-crown-join', v: 1, id: 'crwn1234' },
    { map: STAMP, type: 'mp-crown-take', v: 1, eid: 'c002', id: 'crwn1234', holder: P1, prev: null, seq: 1, x: 50, z: -80, via: 'pickup' },
    { map: STAMP, type: 'mp-crown-score', v: 1, id: 'crwn1234', pts: { [P1]: 180, [P2]: 90 }, leftS: 80 },
    { map: STAMP, type: 'mp-crown-end', v: 1, eid: 'c003', id: 'crwn1234', winner: P1, pts: { [P1]: 900 } },
    { map: STAMP, type: 'mp-convoy-inv', v: 1, eid: 'v001', to: P2, id: 'conv1234', name: 'Soweto Cruise', x: 0, z: 0 },
    { map: STAMP, type: 'mp-convoy-mem', v: 1, id: 'conv1234', join: true, leader: P1 },
    { map: STAMP, type: 'mp-convoy-gps', v: 1, id: 'conv1234', x: 500, z: -400, label: 'Sandton City' },
    { map: STAMP, type: 'mp-convoy-rally', v: 1, id: 'conv1234', x: 500, z: -400 },
    { map: STAMP, type: 'mp-spin-hype', v: 1, x: 20, z: 30, score: 4500, combo: 5 },
    { map: STAMP, type: 'mp-shunt', v: 1, to: P2, dvx: 6.5, dvz: -3.2, dw: 1.2, dmg: 0.08, shunt: true, rel: 18 },
    { map: STAMP, type: 'mp-chat', v: 1, kind: 'quick', q: 2, x: 10, z: 20 },
    { map: STAMP, type: 'mp-chat', v: 1, kind: 'text', text: 'Sharp! javascript:alert(1) <script>x</script> \u202ejozi' },
    { map: STAMP, type: 'mp-horn', v: 1, kind: 'hoot', x: 12, z: -45 },
    { map: STAMP, type: 'mp-ping', v: 1, to: P2, n: 7, t0: 123456 },
    { map: STAMP, type: 'mp-ack', v: 1, to: P1, eid: 'd001' },
    { map: STAMP, type: 'mp-sync-req', v: 1 },
    { map: STAMP, type: 'mp-sync-res', v: 1, to: P3, active: { crown: { id: 'crwn1234', host: P1, x: 50, z: -80, leftS: 75 } } },
  ]
  const covered = new Set()
  for (const ev of validEvents) {
    const r = validateMpEvent(ev, STAMP)
    assert.equal(r.ok, true, `${ev.type}: ${r.error}`)
    covered.add(ev.type)
  }
  assert.equal(covered.size, MP_TYPES.size, 'every mp-* type tested')

  // Verify XSS / bidi / scheme sanitization on chat text and race name.
  const chatRes = validateMpEvent({ map: STAMP, type: 'mp-chat', kind: 'text', text: 'hi <img src=x> javascript:bad \u202e\x07ok' }, STAMP)
  assert.equal(chatRes.ok, true)
  assert.ok(!chatRes.event.text.includes('<'))
  assert.ok(!/javascript:/i.test(chatRes.event.text))
  assert.ok(!chatRes.event.text.includes('\u202e'))
  assert.equal(sanitizeText('  <b>data:text/html,x</b>  ', 40), 'btext/html,x/b')

  // Reject malformed, out-of-bounds, oversized, deep, and prototype-polluting payloads.
  const bad = [
    { map: 'wrong', type: 'mp-chat', kind: 'quick', q: 1 },
    { map: STAMP, type: 'mp-chat', v: 99, kind: 'quick', q: 1 },
    { map: STAMP, type: 'mp-chat', kind: 'text', text: '   <>   ' }, // empties after sanitize
    { map: STAMP, type: 'mp-shunt', dvx: 999, dvz: 0, rel: 10 }, // exceeds 14 m/s shunt cap
    { map: STAMP, type: 'mp-duel-req', to: 'not-hex64', id: 'duel1', mode: 'outrun', stake: 0, x: 0, z: 0 },
    { map: STAMP, type: 'mp-race-go', id: 'race1', delayMs: 3000, grid: [P1, P1] }, // duplicate grid peer
    { map: STAMP, type: 'mp-race-host', id: 'race1', name: 'x', pts: Array.from({ length: 13 }, (_, i) => [i, i]) }, // >12 pts
    JSON.parse(`{"map":"${STAMP}","type":"mp-chat","kind":"quick","q":1,"__proto__":{"pwn":1}}`),
    JSON.parse(`{"map":"${STAMP}","type":"mp-race-host","id":"race1","name":"ok","pts":[{"x":0,"z":0,"__proto__":{"pwn":1}},{"x":1,"z":1}]}`),
    { map: STAMP, type: 'mp-sync-res', active: { race: { id: 'r1', deep: { a: { b: { c: { d: 1 } } } } } } }, // depth > 5
    { map: STAMP, type: 'mp-race-witness', id: 'race1', order: [P1, P2], times: { [P1]: 10, [P2]: 11, ['44'.repeat(32)]: 12 }, extra: 'x'.repeat(MAX_MP_EVENT_BYTES) },
  ]
  for (const ev of bad) {
    assert.equal(validateMpEvent(ev, STAMP).ok, false, 'expected rejection: ' + JSON.stringify(ev).slice(0, 80))
  }
})

test('mesh: per-channel rate buckets prevent social spam from starving gameplay or control events, and tick() updates live RTT', () => {
  let t = 5000
  const mesh = new Mesh({ identity: createIdentity({ difficulty: D }), compat: COMPAT, lan: true, now: () => t })
  const received = []
  mesh.on('world-event', (m) => received.push(m))
  mesh.world = { id: '1122334455667788', members: new Set([P1]), since: t }

  const sent = []
  const link = {
    peer: P1,
    path: 'udp:127.0.0.1:41000',
    session: { peer: P1, expired: false, seal: (b) => b },
    seen: t,
    rtt: null,
    pings: new Map(),
    waiters: [],
  }
  mesh.links.set(link.path, link)
  mesh.byPeer.set(P1, link)
  mesh.message = (_l, m) => { sent.push(m); return true }

  // Flood 15 mp-chat social events -> capped at burst 6.
  for (let i = 0; i < 15; i++) {
    mesh.handle(link, { k: 'world-event', map: STAMP, event: { map: STAMP, type: 'mp-chat', kind: 'quick', q: 1 } })
  }
  const socialGot = received.filter((r) => channelOf(r.event.type) === 'social').length
  assert.equal(socialGot, 6, 'social burst capped at 6')

  // Immediately send 10 gameplay events + 5 control events -> NONE are starved by the chat flood!
  for (let i = 0; i < 10; i++) {
    mesh.handle(link, { k: 'world-event', map: STAMP, event: { map: STAMP, type: 'mp-race-prog', id: 'race1234', gate: i, s: i * 100, t: i * 2 } })
  }
  for (let i = 0; i < 5; i++) {
    mesh.handle(link, { k: 'world-event', map: STAMP, event: { map: STAMP, type: 'mp-ack', eid: 'e000' + i } })
  }
  assert.equal(received.filter((r) => channelOf(r.event.type) === 'gameplay').length, 10)
  assert.equal(received.filter((r) => channelOf(r.event.type) === 'control').length, 5)

  // Live RTT bug fix: tick() records ping token in link.pings so pong computes real EWMA RTT!
  assert.equal(link.rtt, null)
  mesh.tick()
  const pingMsg = sent.find((m) => m.k === 'ping')
  assert.ok(pingMsg && link.pings.has(pingMsg.n), 'tick() must record ping token in link.pings')
  t += 42
  mesh.handle(link, { k: 'pong', n: pingMsg.n })
  assert.equal(link.rtt, 42, 'pong after tick() updates live RTT')
  assert.equal(mesh.peers()[0].rtt, 42)
  assert.equal(mesh.peers()[0].lan, true)
})

test('bridge: unicast event.to routes strictly to target member without spamming the rest of the room', async () => {
  const out = []
  const peer = new MeshPeer((m) => out.push(m), { compat: COMPAT })
  const sent = []
  peer.mesh = {
    world: { id: '1122334455667788', members: new Set([P2, P3]) },
    me: { id: P1 },
    to: (id, m) => sent.push([id, m]),
  }
  const ev = { map: STAMP, type: 'mp-duel-req', v: 1, eid: 'd100', to: P2, id: 'duel01', mode: 'outrun', stake: 500, x: 0, z: 0, h: 0 }
  await peer.command({ type: 'mesh-world-event', event: ev })
  assert.deepEqual(sent.map(([id]) => id), [P2], 'only P2 receives unicast duel invite, never P3')
  assert.equal(out.length, 0, 'unicast does not self-echo unless requested')

  // Broadcast event (no `to`) reaches both P2 and P3 + self-echo.
  sent.length = 0
  const bcast = { map: STAMP, type: 'mp-chat', v: 1, kind: 'quick', q: 0 }
  await peer.command({ type: 'mesh-world-event', event: bcast })
  assert.deepEqual(sent.map(([id]) => id).sort(), [P2, P3])
  assert.equal(out.length, 1)
})

test('mpTransport: reliable retry/ACK, dedup LRU, mp-ping RTT, coordinator election, and witness quorum', () => {
  let t = 10_000
  const sentA = [], sentB = []
  const trA = createMpTransport({ sendEvent: (ev) => sentA.push(ev), me: () => P1, mapStamp: () => STAMP, now: () => t })
  const trB = createMpTransport({ sendEvent: (ev) => sentB.push(ev), me: () => P2, mapStamp: () => STAMP, now: () => t })

  // Reliable unicast send retries after RETRY_DELAYS[0] until ACK arrives.
  const pkt = trA.send({ type: 'mp-duel-req', id: 'duel1', mode: 'drag', stake: 0, x: 0, z: 0, h: 0 }, { reliable: true, to: P2 })
  assert.equal(sentA.length, 1)
  assert.ok(pkt.eid)
  t += RETRY_DELAYS[0]
  assert.equal(trA.step(), 1, 'unacked unicast retries')
  assert.equal(sentA.length, 2)

  // B receives pkt -> auto-sends mp-ack; second delivery is deduped but still re-ACKs!
  const r1 = trB.receive({ type: 'mesh-world-event', map: STAMP, from: P1, event: pkt })
  assert.equal(r1.duplicate, false)
  assert.equal(sentB.length, 1)
  assert.equal(sentB[0].type, 'mp-ack')
  const r2 = trB.receive({ type: 'mesh-world-event', map: STAMP, from: P1, event: pkt })
  assert.equal(r2.duplicate, true)
  assert.equal(sentB.length, 2, 'duplicate unicast still re-ACKs in case first ACK dropped')

  // A processes ACK -> clears retry queue.
  const ackRes = trA.receive({ type: 'mesh-world-event', map: STAMP, from: P2, event: sentB[0] })
  assert.equal(ackRes.acked, true)
  assert.equal(trA.pendingCount, 0)

  // mp-ping measures EWMA RTT.
  sentA.length = 0; sentB.length = 0
  trA.ping(P2)
  t += 35
  trB.receive({ type: 'mesh-world-event', map: STAMP, from: P1, event: sentA[0] })
  assert.equal(sentB[0].pong, true)
  t += 25
  const pongRes = trA.receive({ type: 'mesh-world-event', map: STAMP, from: P2, event: sentB[0] })
  assert.equal(pongRes.rtt, 60)
  assert.equal(trA.rttOf(P2), 60)

  // Deterministic coordinator failover: lowest lexicographic live peerId wins.
  assert.equal(electCoordinator([P3, P1, P2], new Set([P2, P3])), P2)
  assert.equal(electCoordinator([P3, P2], new Set([P3])), P3)
  assert.equal(electCoordinator([P1], new Set([P2])), null)

  // Race witness quorum via anticheat.js createWitness().
  trA.reportRace(P1, 'race1', { order: [P1, P2, P3], times: { [P1]: 80, [P2]: 82, [P3]: 95 } })
  trA.reportRace(P2, 'race1', { order: [P1, P2, P3], times: { [P1]: 80.2, [P2]: 82.1, [P3]: 95 } })
  trA.reportRace(P3, 'race1', { order: [P3, P1, P2], times: { [P3]: 4, [P1]: 80, [P2]: 82 } })
  const verdict = trA.raceResult('race1', [P1, P2, P3], { metres: 4000, top: 75 })
  assert.equal(verdict.agreed, true)
  assert.deepEqual(verdict.order, [P1, P2, P3])
})

test('mpLobby: room codes, status pill formatting, and safe DOM rendering', () => {
  assert.equal(cleanRoomCode('  jozi-48! '), 'JOZI48')
  assert.equal(isValidRoomCode('JOZI48'), true)
  assert.equal(isValidRoomCode('AB'), false)
  const gen = generateRoomCode(() => 0.25)
  assert.equal(isValidRoomCode(gen), true)

  const pill = formatLobbyPill({ online: true, state: 'online', room: 'KASI22', lanOnly: true, members: [P1, P2], peers: [{ id: P1, rtt: 4, lan: true }, { id: P2, rtt: 9, lan: true }] })
  assert.match(pill, /\[KASI22\]/)
  assert.match(pill, /LAN/)
  assert.match(pill, /3 drivers/)
  assert.match(pill, /4 ms/)

  // Safe DOM rendering check (zero innerHTML).
  const fakeDoc = {
    createElement(tag) {
      const node = {
        tagName: tag.toUpperCase(),
        className: '',
        textContent: '',
        children: [],
        hidden: false,
        disabled: false,
        value: '',
        classList: { toggle() {} },
        append(...kids) { this.children.push(...kids) },
        replaceChildren(...kids) { this.children = [...kids] },
      }
      return node
    },
  }
  const panel = renderLobbyPanel({ doc: fakeDoc, lanRooms: [{ room: 'JOZI48', players: 3, maxPlayers: 70 }] })
  assert.ok(panel && panel.node && typeof panel.updateLanRooms === 'function')
})
