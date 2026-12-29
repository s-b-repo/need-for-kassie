import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord, signRecord, checkRecord, isValidOnionKey, isValidI2p } from '../net/records.mjs'
import { createOnionKeypair } from '../net/onion.mjs'
import {
  INVITE_PREFIX,
  MAX_INVITE_CHARS,
  createNetDb,
  encodeInvite,
  decodeInvite,
  isInviteTicket,
  subnet16Of,
} from '../net/netdb.mjs'

const D = 8
const COMPAT = 'nfk-mesh-1:0.10.0:abcd1234ef56'
const VALID_B32 = 'a'.repeat(52) + '.b32.i2p'
const VALID_B32_56 = 'abcdefghijklmnopqrstuvwxyz234567abcdefghijklmnopqrstuvwx.b32.i2p'

test('records: backward-compatible additive onion, relay, and i2p fields with strict verification', () => {
  const me = createIdentity({ difficulty: D })
  const kp = createOnionKeypair()

  // Legacy record without onion/i2p has identical keys and stays verified.
  const legacy = makeRecord(me, { addrs: ['45.33.32.156:41000'], compat: COMPAT, players: 2, seq: 1 })
  assert.equal('onion' in legacy.r, false)
  assert.equal('i2p' in legacy.r, false)
  const chkLegacy = checkRecord(legacy, { compat: COMPAT, difficulty: D })
  assert.ok(chkLegacy)
  assert.equal(chkLegacy.onion, undefined)
  assert.equal(chkLegacy.i2p, undefined)
  // Attacker injecting onion or i2p onto a legacy signed record fails signature check!
  assert.equal(checkRecord({ r: { ...legacy.r, onion: kp.pubHex }, s: legacy.s }, { compat: COMPAT, difficulty: D }), null)
  assert.equal(checkRecord({ r: { ...legacy.r, i2p: VALID_B32 }, s: legacy.s }, { compat: COMPAT, difficulty: D }), null)

  // Extended record with onion (hex), relay, and .b32.i2p using signRecord alias.
  const ext = signRecord(me, {
    addrs: ['45.33.32.156:41000'],
    relay: true,
    onion: kp.pubHex,
    i2p: VALID_B32,
    compat: COMPAT,
    players: 5,
    seq: 2,
  })
  const chkExt = checkRecord(ext, { compat: COMPAT, difficulty: D })
  assert.ok(chkExt)
  assert.equal(chkExt.relay, true)
  assert.equal(chkExt.onion, kp.pubHex)
  assert.equal(chkExt.i2p, VALID_B32)

  // Extended record with base64url onion key and I2P-only (addrs: []) verifies cleanly!
  const i2pOnly = makeRecord(me, {
    addrs: [],
    relay: false,
    onion: kp.pubBase64Url,
    i2p: VALID_B32_56,
    compat: COMPAT,
    seq: 3,
  })
  const chkI2pOnly = checkRecord(i2pOnly, { compat: COMPAT, difficulty: D })
  assert.ok(chkI2pOnly)
  assert.deepEqual(chkI2pOnly.addrs, [])
  assert.equal(chkI2pOnly.onion, kp.pubBase64Url)
  assert.equal(chkI2pOnly.i2p, VALID_B32_56)

  // Stripping or altering onion/i2p invalidates signature.
  const stripped = { r: { ...ext.r }, s: ext.s }
  delete stripped.r.onion
  assert.equal(checkRecord(stripped, { compat: COMPAT, difficulty: D }), null)
  assert.equal(checkRecord({ r: { ...ext.r, i2p: VALID_B32_56 }, s: ext.s }, { compat: COMPAT, difficulty: D }), null)

  // Invalid onion or i2p values rejected even when freshly signed by owner.
  for (const badOnion of ['0'.repeat(64), 'short', 'A'.repeat(43), 'g'.repeat(64)]) {
    assert.equal(isValidOnionKey(badOnion), false)
    assert.equal(checkRecord(makeRecord(me, { compat: COMPAT, onion: badOnion }), { compat: COMPAT, difficulty: D }), null)
  }
  for (const badI2p of [
    'short.b32.i2p',
    'A'.repeat(52) + '.b32.i2p',
    '0189' + 'a'.repeat(48) + '.b32.i2p',
    'a'.repeat(57) + '.b32.i2p',
    'evil.example.com',
    '<script>alert(1)</script>',
  ]) {
    assert.equal(isValidI2p(badI2p), false)
    assert.equal(checkRecord(makeRecord(me, { compat: COMPAT, i2p: badI2p }), { compat: COMPAT, difficulty: D }), null)
  }
  // Valid destination tag also accepted.
  assert.equal(isValidI2p('dest:' + 'A'.repeat(64)), true)
  assert.ok(checkRecord(makeRecord(me, { compat: COMPAT, i2p: 'dest:' + 'A'.repeat(64) }), { compat: COMPAT, difficulty: D }))
})

test('netdb: signed record ingest, /16 anti-eclipse cap, TTL expiry, relays/i2pPeers queries, and gossip batching', () => {
  let t = 1_700_000_000_000
  const self = createIdentity({ difficulty: D })
  const db = createNetDb({
    compat: COMPAT,
    maxPeers: 64,
    maxPerSubnet16: 6,
    difficulty: D,
    selfId: self.id,
    now: () => t,
  })

  assert.equal(subnet16Of('45.33.32.156:41000'), '45.33')
  assert.equal(subnet16Of('bad'), null)

  // Reject self, tampered, private IP, wrong compat, and expired records.
  assert.equal(db.ingest(makeRecord(self, { addrs: ['45.33.1.1:41000'], compat: COMPAT, now: () => t })).reason, 'self-record')
  const stranger = createIdentity({ difficulty: D })
  const goodRec = makeRecord(stranger, { addrs: ['45.33.1.1:41000'], compat: COMPAT, seq: 10, now: () => t })
  assert.equal(db.ingest({ r: { ...goodRec.r, players: 9 }, s: goodRec.s }).reason, 'invalid-record')
  assert.equal(db.ingest(makeRecord(stranger, { addrs: ['192.168.1.5:41000'], compat: COMPAT, now: () => t })).reason, 'invalid-record')
  assert.equal(db.ingest(makeRecord(stranger, { addrs: ['45.33.1.1:41000'], compat: 'other:1', now: () => t })).reason, 'invalid-record')
  assert.equal(db.ingest(makeRecord(stranger, { addrs: ['45.33.1.1:41000'], compat: COMPAT, ttl: 60, now: () => t - 120_000 })).reason, 'invalid-record')

  // /16 anti-eclipse cap: 6 peers in 45.33.0.0/16 succeed; 7th distinct peer in 45.33.x.x is rejected!
  const subnetPeers = Array.from({ length: 7 }, () => createIdentity({ difficulty: D }))
  for (let i = 0; i < 6; i++) {
    const rec = makeRecord(subnetPeers[i], {
      addrs: [`45.33.${i + 1}.10:${41000 + i}`],
      relay: i < 2,
      onion: i < 2 ? createOnionKeypair().pubHex : undefined,
      compat: COMPAT,
      seq: 1,
      ttl: 300,
      now: () => t,
    })
    const res = db.ingest(rec, { roomHash: i === 0 ? 'room-alpha' : undefined })
    assert.equal(res.ok, true, `peer ${i} in /16 should succeed`)
  }
  const seventh = makeRecord(subnetPeers[6], {
    addrs: ['45.33.99.99:41099'],
    compat: COMPAT,
    seq: 1,
    now: () => t,
  })
  const blocked = db.ingest(seventh)
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'subnet-cap')
  assert.equal(blocked.subnet, '45.33')

  // Updating an existing peer in the full /16 with a higher seq MUST still succeed; stale seq rejected.
  const staleUpdate = makeRecord(subnetPeers[0], { addrs: ['45.33.1.10:41000'], compat: COMPAT, seq: 1, now: () => t })
  assert.equal(db.ingest(staleUpdate).reason, 'stale-seq')
  const freshUpdate = makeRecord(subnetPeers[0], {
    addrs: ['45.33.1.10:41000'],
    relay: true,
    onion: createOnionKeypair().pubHex,
    compat: COMPAT,
    seq: 2,
    ttl: 300,
    players: 4,
    now: () => t,
  })
  const updRes = db.ingest(freshUpdate)
  assert.equal(updRes.ok, true)
  assert.equal(updRes.updated, true)
  assert.equal(db.get(subnetPeers[0].id).players, 4)

  // Peers in another /16 and I2P-only peers (no clearnet IP) still ingest cleanly.
  const i2pPeerA = createIdentity({ difficulty: D })
  const i2pPeerB = createIdentity({ difficulty: D })
  const roomBetaPeer = createIdentity({ difficulty: D })
  assert.equal(
    db.ingest(makeRecord(i2pPeerA, { addrs: [], i2p: VALID_B32, relay: true, onion: createOnionKeypair().pubHex, compat: COMPAT, seq: 1, ttl: 600, now: () => t })).ok,
    true,
  )
  assert.equal(
    db.ingest(makeRecord(i2pPeerB, { addrs: ['93.184.216.34:42000'], i2p: VALID_B32_56, compat: COMPAT, seq: 1, ttl: 600, now: () => t }), { roomHash: 'room-alpha' }).ok,
    true,
  )
  assert.equal(
    db.ingest(makeRecord(roomBetaPeer, { addrs: ['8.8.4.4:42001'], compat: COMPAT, seq: 1, ttl: 600, now: () => t }), { roomHash: 'room-beta' }).ok,
    true,
  )

  // relays() & i2pPeers() queries + exclude support.
  const rels = db.relays({ limit: 8 })
  assert.equal(rels.length, 3)
  assert.ok(rels.every((r) => r.relay === true && r.signed))
  assert.equal(db.relays({ limit: 8, exclude: [subnetPeers[0].id] }).length, 2)

  const i2ps = db.i2pPeers({ limit: 16 })
  assert.equal(i2ps.length, 2)
  assert.ok(i2ps.every((p) => typeof p.i2p === 'string' && p.i2p.endsWith('.b32.i2p')))

  // gossipBatch: room-alpha prioritizes room-alpha peers, excludes room-beta-scoped peer, and another NetDB can ingest it!
  const batch = db.gossipBatch({ roomHash: 'room-alpha', limit: 8, exclude: [subnetPeers[5].id] })
  assert.ok(batch.length >= 2)
  const batchIds = batch.map((s) => s.r.id)
  assert.ok(batchIds.slice(0, 2).includes(subnetPeers[0].id) && batchIds.slice(0, 2).includes(i2pPeerB.id), 'room-alpha peers come first')
  assert.equal(batchIds.includes(roomBetaPeer.id), false, 'other room-scoped peers must not leak')
  assert.equal(batchIds.includes(subnetPeers[5].id), false, 'excluded peer omitted')

  const db2 = createNetDb({ compat: COMPAT, difficulty: D, now: () => t })
  for (const signed of batch) assert.equal(db2.ingest(signed).ok, true)
  assert.equal(db2.size, batch.length)

  // TTL expiry: advance past 300s (subnetPeers expire, i2p peers with 600s ttl survive).
  t += 350_000
  assert.equal(db.size, 3)
  assert.equal(db.peers().length, 3)
})

test('netdb: atomic save/load with 0600 permissions, tamper rejection, and optional filePath', () => {
  const dir = mkdtempSync(join(tmpdir(), 'nfk-netdb-'))
  try {
    // Omitted filePath works cleanly without touching disk.
    const memDb = createNetDb({ compat: COMPAT, difficulty: D })
    assert.deepEqual(memDb.save(), { ok: false, reason: 'no-file' })
    assert.deepEqual(memDb.load(), { ok: false, loaded: 0, rejected: 0, reason: 'no-file' })

    const filePath = join(dir, 'nested', 'netdb.json')
    const nowMs = Date.now()
    const db1 = createNetDb({ compat: COMPAT, filePath, difficulty: D, now: () => nowMs })
    const p1 = createIdentity({ difficulty: D })
    const p2 = createIdentity({ difficulty: D })
    db1.ingest(makeRecord(p1, { addrs: ['45.33.32.156:41000'], relay: true, onion: createOnionKeypair().pubHex, compat: COMPAT, now: () => nowMs }))
    db1.ingest(makeRecord(p2, { addrs: [], i2p: VALID_B32, compat: COMPAT, now: () => nowMs }), { roomHash: 'room-xyz' })

    const saved = db1.save()
    assert.equal(saved.ok, true)
    assert.equal(saved.count, 2)
    assert.equal(statSync(filePath).mode & 0o777, 0o600, 'netdb file must have 0600 permissions')
    assert.deepEqual(readdirSync(join(dir, 'nested')), ['netdb.json'], 'atomic rename leaves no .tmp artifacts')

    // Reload into fresh NetDB.
    const db2 = createNetDb({ compat: COMPAT, filePath, difficulty: D, now: () => nowMs })
    const loaded = db2.load()
    assert.deepEqual(loaded, { ok: true, loaded: 2, rejected: 0 })
    assert.equal(db2.size, 2)
    assert.equal(db2.relays().length, 1)
    assert.equal(db2.i2pPeers().length, 1)

    // Poisoned / tampered disk file rejects forged records & prototype pollution!
    const poisonFile = join(dir, 'poison.json')
    writeFileSync(poisonFile, '{"v":1,"__proto__":{"polluted":true},"records":[]}')
    const dbPoison = createNetDb({ compat: COMPAT, filePath: poisonFile, difficulty: D })
    assert.equal(dbPoison.load().ok, false)
    assert.equal(({}).polluted, undefined)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('netdb: universal invite tickets (nfk1:...) encode, decode, validate, and reject tamper/XSS/proto/oversized', () => {
  const relayKp = createOnionKeypair()
  const relayId = createIdentity({ difficulty: D }).id

  const ticket = encodeInvite({
    room: 'jozi48',
    compat: COMPAT,
    peers: ['45.33.32.156:41000', '93.184.216.34:41001'],
    i2p: [VALID_B32],
    relays: ['8.8.8.8:41002', { addr: '1.1.1.1:41003', onion: relayKp.pubHex, id: relayId }],
  })
  assert.ok(ticket.startsWith(INVITE_PREFIX))
  assert.ok(ticket.length <= MAX_INVITE_CHARS)
  assert.equal(isInviteTicket(ticket), true)

  const decoded = decodeInvite(ticket, { compat: COMPAT })
  assert.deepEqual(decoded, {
    v: 1,
    room: 'JOZI48',
    compat: COMPAT,
    peers: ['45.33.32.156:41000', '93.184.216.34:41001'],
    i2p: [VALID_B32],
    relays: ['8.8.8.8:41002', { addr: '1.1.1.1:41003', onion: relayKp.pubHex, id: relayId }],
  })

  // Compat mismatch rejected.
  assert.equal(decodeInvite(ticket, { compat: 'other:compat' }), null)

  // Single string i2p shorthand also works.
  const i2pTicket = encodeInvite({ i2p: VALID_B32 })
  assert.deepEqual(decodeInvite(i2pTicket), { v: 1, room: null, compat: null, peers: [], i2p: [VALID_B32], relays: [] })

  // Private/LAN peers rejected by default, accepted only with lan: true.
  assert.throws(() => encodeInvite({ peers: ['192.168.1.5:41000'] }), TypeError)
  const lanTicket = encodeInvite({ room: 'LAN1', peers: ['192.168.1.5:41000'], lan: true })
  assert.equal(decodeInvite(lanTicket), null, 'private IP invite rejected in default internet mode')
  assert.deepEqual(decodeInvite(lanTicket, { lan: true }).peers, ['192.168.1.5:41000'])

  // Malformed, XSS, prototype pollution, unknown keys, wrong version, and oversized tickets rejected!
  const mkRaw = (json) => INVITE_PREFIX + Buffer.from(json, 'utf8').toString('base64url')
  for (const bad of [
    '',
    null,
    'nfk2:abc',
    'nfk1:<script>alert(1)</script>',
    'nfk1:' + 'A'.repeat(MAX_INVITE_CHARS + 10),
    mkRaw('{"v":2,"r":"JOZI48"}'),
    mkRaw('{"v":1}'),
    mkRaw('{"v":1,"r":"<img src=x>"}'),
    mkRaw('{"v":1,"r":"JOZI48","evil":1}'),
    mkRaw('{"v":1,"r":"JOZI48","__proto__":{"pwn":1}}'),
    mkRaw('{"v":1,"p":["127.0.0.1:41000"]}'),
    mkRaw('{"v":1,"p":["javascript:alert(1)"]}'),
    mkRaw('{"v":1,"i":["evil.com"]}'),
    mkRaw('{"v":1,"i":["SHORT.b32.i2p"]}'),
    mkRaw('{"v":1,"l":[{"a":"45.33.32.156:41000","o":"0000000000000000000000000000000000000000000000000000000000000000"}]}'),
    mkRaw('{"v":1,"l":[{"a":"45.33.32.156:41000","extra":true}]}'),
  ]) {
    assert.equal(decodeInvite(bad), null, `expected invite rejected: ${String(bad).slice(0, 60)}`)
  }
  assert.equal(({}).pwn, undefined)
})

test('netdb: universal invite tickets support optional validated tunnel failover and reject SSRF/XSS tunnels', () => {
  const peerId = createIdentity({ difficulty: D }).id
  const tok = '0123456789abcdef01234567'
  const cfUrl = 'https://jozi-failover-88.trycloudflare.com'

  // Roundtrip with room + peers + i2p + tunnel failover (stays <= 1200 chars).
  const ticket = encodeInvite({
    room: 'JOZI88',
    compat: COMPAT,
    peers: ['45.33.32.156:41000'],
    i2p: [VALID_B32],
    tunnel: { url: cfUrl, token: tok, peer: peerId },
  })
  assert.ok(ticket.startsWith(INVITE_PREFIX))
  assert.ok(ticket.length <= MAX_INVITE_CHARS)
  assert.equal(isInviteTicket(ticket), true)

  const decoded = decodeInvite(ticket, { compat: COMPAT })
  assert.deepEqual(decoded, {
    v: 1,
    room: 'JOZI88',
    compat: COMPAT,
    peers: ['45.33.32.156:41000'],
    i2p: [VALID_B32],
    relays: [],
    tunnel: { url: cfUrl, token: tok, peer: peerId },
  })

  // Tunnel-only ticket (optional token/peer omitted) works cleanly.
  const tunnelOnly = encodeInvite({ tunnel: { url: cfUrl } })
  assert.deepEqual(decodeInvite(tunnelOnly), {
    v: 1,
    room: null,
    compat: null,
    peers: [],
    i2p: [],
    relays: [],
    tunnel: { url: cfUrl },
  })

  // Local 127.0.0.1 tunnel URL rejected in internet mode (SSRF protection), allowed ONLY when lan: true.
  assert.throws(() => encodeInvite({ tunnel: { url: 'http://127.0.0.1:45123', token: tok } }), TypeError)
  const lanTunnelTicket = encodeInvite({ tunnel: { url: 'http://127.0.0.1:45123', token: tok }, lan: true })
  assert.equal(decodeInvite(lanTunnelTicket), null, 'local tunnel URL rejected in default internet decodeInvite')
  assert.deepEqual(decodeInvite(lanTunnelTicket, { lan: true }).tunnel, { url: 'http://127.0.0.1:45123', token: tok })

  // Reject HTTP, non-trycloudflare, embedded creds, paths, queries, SSRF, bad token/peer, extra keys, and prototype pollution!
  const mkRaw = (json) => INVITE_PREFIX + Buffer.from(json, 'utf8').toString('base64url')
  for (const badTunnel of [
    { url: 'http://jozi-failover-88.trycloudflare.com' },
    { url: 'https://evil.example.com' },
    { url: 'https://user:pass@jozi-failover-88.trycloudflare.com' },
    { url: 'https://jozi-failover-88.trycloudflare.com/admin' },
    { url: 'https://169.254.169.254' },
    { url: 'javascript:alert(1)' },
    { url: cfUrl, token: 'too-short' },
    { url: cfUrl, token: '<script>alert(1)</script>' },
    { url: cfUrl, peer: 'not-64-hex' },
    { url: cfUrl, extra: 1 },
  ]) {
    assert.throws(() => encodeInvite({ tunnel: badTunnel }), TypeError, `encodeInvite must reject ${JSON.stringify(badTunnel)}`)
  }
  for (const badWire of [
    mkRaw('{"v":1,"t":{"u":"http://jozi-failover-88.trycloudflare.com"}}'),
    mkRaw('{"v":1,"t":{"u":"https://evil.example"}}'),
    mkRaw('{"v":1,"t":{"u":"https://169.254.169.254"}}'),
    mkRaw('{"v":1,"t":{"u":"https://jozi-failover-88.trycloudflare.com/path"}}'),
    mkRaw('{"v":1,"t":{"u":"https://jozi-failover-88.trycloudflare.com","k":"bad"}}'),
    mkRaw('{"v":1,"t":{"u":"https://jozi-failover-88.trycloudflare.com","d":"bad"}}'),
    mkRaw('{"v":1,"t":{"u":"https://jozi-failover-88.trycloudflare.com","extra":1}}'),
    mkRaw('{"v":1,"t":{"u":"https://jozi-failover-88.trycloudflare.com","__proto__":{"pwn":1}}}'),
  ]) {
    assert.equal(decodeInvite(badWire), null, `decodeInvite must reject ${badWire}`)
  }
  assert.equal(({}).pwn, undefined)
})
