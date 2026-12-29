// Tests for public/mpProtocol.js: wire schemas, prototype-pollution guards, byte cap, XSS/bidi
// sanitization, moderation gate classification, coordinator election, and per-peer rate limiting.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_MP_EVENT_BYTES,
  MP_PROTOCOL_VERSION,
  buildMpEvent,
  byteLength,
  channelOf,
  createPeerRateLimiter,
  electCoordinator,
  hasUnsafeKeys,
  isReliableType,
  moderationGateOf,
  sanitizeChat,
  validateMpEvent,
} from '../public/mpProtocol.js'

const MAP = 'b4379e618f04'
const P1 = 'a'.repeat(64)
const P2 = 'b'.repeat(64)

test('mpProtocol: builds and validates all mp-* event families cleanly under 960 bytes', () => {
  const samples = [
    ['mp-race-host', { id: 'a1b2c3d4', name: 'Jozi Gold', courseId: 'jozi-gold', laps: 1, contact: true, heat: false, pot: 1000, waitS: 20 }],
    ['mp-race-host', { id: 'a1b2c3d5', name: 'Pin Run', pts: [[10, 20], [500, -300], [900, -700]], waitS: 15 }],
    ['mp-race-join', { id: 'a1b2c3d4', ready: true, vIdx: 17 }],
    ['mp-race-leave', { id: 'a1b2c3d4', why: 'forfeit' }],
    ['mp-race-go', { id: 'a1b2c3d4', delayMs: 3500, grid: [P1, P2], seed: 42 }],
    ['mp-race-prog', { id: 'a1b2c3d4', gate: 3, s: 1245.5, t: 38.25 }],
    ['mp-race-fin', { id: 'a1b2c3d4', t: 94.12 }],
    ['mp-race-witness', { id: 'a1b2c3d4', order: [P1, P2], times: { [P1]: 94.12, [P2]: 96.5 } }],
    ['mp-duel-req', { to: P2, id: 'deadbeef', mode: 'outrun', stake: 2500, x: 100, z: -200, h: 1.5 }],
    ['mp-duel-ans', { to: P1, id: 'deadbeef', ok: true, mode: 'drag', stake: 1000 }],
    ['mp-duel-go', { to: P2, id: 'deadbeef', mode: 'drag', delayMs: 3200, x: 100, z: -200, h: 1.5, len: 400 }],
    ['mp-duel-end', { to: P2, id: 'deadbeef', why: 'win', t: 11.42 }],
    ['mp-crown-start', { id: 'cafe1234', x: 50, z: -50, r: 650, durS: 120 }],
    ['mp-crown-join', { id: 'cafe1234' }],
    ['mp-crown-take', { id: 'cafe1234', holder: P1, prev: P2, seq: 3, x: 80, z: -40 }],
    ['mp-crown-take', { id: 'cafe1234', holder: null, prev: P1, seq: 4, x: 80, z: -40, drop: true }],
    ['mp-crown-score', { id: 'cafe1234', pts: { [P1]: 240, [P2]: 180 }, leftS: 85 }],
    ['mp-crown-end', { id: 'cafe1234', winner: P1, pts: { [P1]: 600, [P2]: 410 } }],
    ['mp-convoy-inv', { to: P2, id: '1234abcd', name: 'Soweto Rollers', x: 10, z: 20 }],
    ['mp-convoy-mem', { id: '1234abcd', join: true, leader: P1 }],
    ['mp-convoy-gps', { id: '1234abcd', x: 300, z: -400, label: 'Orlando West' }],
    ['mp-convoy-rally', { id: '1234abcd', x: 300, z: -400 }],
    ['mp-spin-hype', { x: 100, z: -200, score: 185, combo: 4 }],
    ['mp-chat', { kind: 'quick', q: 2, x: 10, z: -20 }],
    ['mp-chat', { kind: 'text', text: 'Meet at Sandton!' }],
    ['mp-horn', { kind: 'hoot', x: 10, z: -20 }],
    ['mp-shunt', { to: P2, dvx: 5, dvz: -3, dw: 1.2, dmg: 0.12, shunt: true, rel: 18 }],
  ]

  for (const [type, payload] of samples) {
    const ev = buildMpEvent(type, payload, { map: MAP })
    assert.ok(ev, `failed to build ${type}`)
    assert.equal(ev.v, MP_PROTOCOL_VERSION)
    assert.equal(ev.map, MAP)
    assert.ok(byteLength(ev) <= MAX_MP_EVENT_BYTES, `${type} exceeds byte cap`)
    if (isReliableType(type)) assert.ok(ev.eid, `${type} should get an eid`)
    const recheck = validateMpEvent(ev, { expectedMap: MAP })
    assert.equal(recheck.ok, true, `${type} failed re-validation: ${recheck.error}`)
  }
})

test('mpProtocol: rejects prototype pollution, oversized payloads, bad maps, and malformed fields', () => {
  const poisoned = JSON.parse('{"type":"mp-chat","v":1,"map":"m","kind":"text","text":"hi","__proto__":{"pwn":1}}')
  assert.equal(hasUnsafeKeys(poisoned), true)
  assert.equal(validateMpEvent(poisoned).ok, false)

  const arrPoison = []
  Object.defineProperty(arrPoison, 'constructor', { value: 1, enumerable: true })
  assert.equal(hasUnsafeKeys({ pts: arrPoison }), true)

  // Oversized payload rejected (> 960 bytes)
  const big = { type: 'mp-race-witness', v: 1, map: MAP, id: 'a1b2c3d4', order: Array.from({ length: 16 }, (_, i) => String(i).padStart(64, 'a')), times: {} }
  assert.ok(byteLength(big) > MAX_MP_EVENT_BYTES)
  assert.equal(validateMpEvent(big, { expectedMap: MAP }).error, 'oversized')

  // Wrong map rejected
  const ev = buildMpEvent('mp-chat', { kind: 'quick', q: 0 }, { map: MAP })
  assert.equal(validateMpEvent(ev, { expectedMap: 'other-map' }).error, 'bad-map')

  // Missing courseId AND pts on race host rejected
  assert.equal(validateMpEvent({ type: 'mp-race-host', v: 1, id: 'a1b2c3d4', name: 'Bad', waitS: 15 }).ok, false)

  // Out-of-bounds stake & coords rejected
  assert.equal(validateMpEvent({ type: 'mp-duel-req', v: 1, to: P2, id: 'deadbeef', mode: 'outrun', stake: 99999, x: 0, z: 0, h: 0 }).ok, false)
  assert.equal(validateMpEvent({ type: 'mp-crown-start', v: 1, id: 'cafe1234', x: 9999999, z: 0, r: 650, durS: 120 }).ok, false)
})

test('mpProtocol: sanitizes XSS, bidi overrides, and unsafe URI schemes in chat & text', () => {
  const dirty = '<script>alert(1)</script> javascript:evil() \u202e   data:text/html,x  Sharp!'
  const clean = sanitizeChat(dirty)
  assert.ok(!clean.includes('<script>'))
  assert.ok(clean.includes('&lt;script&gt;'))
  assert.ok(!/javascript:/i.test(clean))
  assert.ok(!/data:/i.test(clean))
  assert.ok(!clean.includes('\u202e'))
  assert.ok(clean.length <= 80)
})

test('mpProtocol: classifies channels, moderation gates, deterministic coordinator, and rate limits', () => {
  assert.equal(channelOf('mp-race-prog'), 'gameplay')
  assert.equal(channelOf('mp-chat'), 'social')
  assert.equal(channelOf('mp-ack'), 'control')

  // Muting chat should gate mp-chat ('chat'), while active race/crown sync uses 'gameplay' (block-only)
  assert.equal(moderationGateOf('mp-chat'), 'chat')
  assert.equal(moderationGateOf('mp-race-host'), 'invite')
  assert.equal(moderationGateOf('mp-race-prog'), 'gameplay')
  assert.equal(moderationGateOf('mp-crown-take'), 'gameplay')
  assert.equal(moderationGateOf('mp-spin-hype'), 'car')

  // Coordinator election always picks lowest live peerId deterministically
  assert.equal(electCoordinator(['peer-c', 'peer-a', 'peer-b']), 'peer-a')
  assert.equal(electCoordinator(['peer-c', 'peer-a', 'peer-b'], ['peer-c', 'peer-b']), 'peer-b')

  // Per-peer per-channel limiter keeps social spam from starving gameplay
  let t = 1000
  const lim = createPeerRateLimiter({ now: () => t })
  for (let i = 0; i < 6; i++) assert.equal(lim.allow('peer-1', 'social'), true)
  assert.equal(lim.allow('peer-1', 'social'), false)
  assert.equal(lim.allow('peer-1', 'gameplay'), true, 'gameplay channel stays open despite social burst')
  t += 2000
  assert.equal(lim.allow('peer-1', 'social'), true, 'tokens refill over time')
})
