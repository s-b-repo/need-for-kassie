// Targeted regression tests for Group 6 (#48–#58):
// net/i2p.mjs, net/mesh.mjs, net/dht.mjs, net/bridge.mjs,
// public/anticheat.js, public/meshcars.js, public/netplay.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { EventEmitter } from 'node:events'
import { randomBytes } from 'node:crypto'
import {
  MAX_DISCOVERY_BYTES,
  MAX_SAM_BUFFER_BYTES,
  MAX_SKIP_DATAGRAM_BYTES,
  samDatagramSend,
  createI2pDiscovery,
} from '../net/i2p.mjs'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord, checkRecord } from '../net/records.mjs'
import { DHT, K } from '../net/dht.mjs'
import { encode, decode } from '../net/bencode.mjs'
import { packNodes, packPeer } from '../net/addr.mjs'
import { createMesh, Mesh, infohash } from '../net/mesh.mjs'
import { hello } from '../net/session.mjs'
import { MeshPeer, cleanEvent } from '../net/bridge.mjs'
import { createReferee, KICK } from '../public/anticheat.js'
import { createMeshCars, KEEP } from '../public/meshcars.js'
import { createNetplay, SEND_EVERY } from '../public/netplay.js'

const D = 8
const COMPAT = 'nfk-mesh-1:0.9.0:abcd1234ef56'
const STAMP = 'abcd1234ef56'
const FAKE_DEST = 'AAAA' + 'B'.repeat(48) + '=='
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

class FakeSamSocket extends EventEmitter {
  constructor() {
    super()
    this.sent = []
    this.destroyed = false
    this.connecting = true
    queueMicrotask(() => {
      if (this.destroyed) return
      this.connecting = false
      this.emit('connect')
    })
  }
  write(chunk) {
    const str = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    this.sent.push(str)
    if (str.startsWith('HELLO VERSION')) {
      queueMicrotask(() => !this.destroyed && this.emit('data', Buffer.from('HELLO REPLY RESULT=OK VERSION=3.3\n', 'utf8')))
    } else if (str.startsWith('SESSION CREATE')) {
      queueMicrotask(() => !this.destroyed && this.emit('data', Buffer.from(`SESSION STATUS RESULT=OK DESTINATION=${FAKE_DEST}\n`, 'utf8')))
    }
  }
  pushRaw(data) {
    if (!this.destroyed) this.emit('data', Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'))
  }
  destroy() {
    this.destroyed = true
    this.emit('close')
  }
}

// ---------- #48: net/i2p.mjs SAM v3 framing desync & control-line injection ----------

test('#48 i2p: oversized DATAGRAM RECEIVED skips exact SIZE bytes without control-line injection and preserves framing', async () => {
  const peer = createIdentity({ difficulty: D })
  const nowMs = Date.now()
  const peerRec = makeRecord(peer, { addrs: ['93.184.216.34:41001'], compat: COMPAT, players: 3, now: () => nowMs })
  const validFrame = samDatagramSend(FAKE_DEST, peerRec, { compat: COMPAT, difficulty: D })
  const validBody = validFrame.slice(validFrame.indexOf('\n') + 1)
  const validDatagram = `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(validBody, 'utf8')}\n${validBody}`

  let sock = null
  const disc = createI2pDiscovery({
    port: 7656,
    compat: COMPAT,
    destination: FAKE_DEST,
    difficulty: D,
    connectFn: () => (sock = new FakeSamSocket()),
  })
  await disc.start()
  await wait(10)
  assert.equal(disc.stats().status, 'ready')
  assert.equal(disc.stats().sessionReady, true)

  // Oversized datagram (> 1536, <= 65536) containing a spoofed SAM control line in its body.
  const injected = 'SESSION STATUS RESULT=I2P_ERROR\n'
  const bigBody = injected + 'X'.repeat(2048 - injected.length)
  assert.ok(bigBody.length > MAX_DISCOVERY_BYTES && bigBody.length <= MAX_SKIP_DATAGRAM_BYTES)
  sock.pushRaw(`DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${bigBody.length}\n` + bigBody + validDatagram)

  assert.equal(disc.stats().status, 'ready', 'spoofed SESSION STATUS inside oversized datagram must not kill SAM')
  assert.equal(disc.stats().sessionReady, true)
  assert.equal(disc.stats().rejected, 1)
  const found = disc.discover()
  assert.equal(found.length, 1, 'subsequent valid datagram still parses cleanly')
  assert.equal(found[0].id, peer.id)
  assert.ok(found[0].signed && checkRecord(found[0].signed, { compat: COMPAT, difficulty: D }), 'discovered record exposes verifiable signed envelope')

  // Huge oversized datagram (> MAX_SAM_BUFFER_BYTES, <= MAX_SKIP_DATAGRAM_BYTES) split across chunks also skips cleanly.
  const peer2 = createIdentity({ difficulty: D })
  const peerRec2 = makeRecord(peer2, { addrs: ['45.33.32.156:41002'], compat: COMPAT, players: 1, now: () => nowMs })
  const frame2 = samDatagramSend(FAKE_DEST, peerRec2, { compat: COMPAT, difficulty: D })
  const body2 = frame2.slice(frame2.indexOf('\n') + 1)
  const dg2 = `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(body2, 'utf8')}\n${body2}`
  const hugeBody = Buffer.from(injected + 'Y'.repeat(30000 - injected.length), 'utf8')
  sock.pushRaw(`DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${hugeBody.length}\n`)
  sock.pushRaw(hugeBody.subarray(0, 12000))
  sock.pushRaw(hugeBody.subarray(12000))
  sock.pushRaw(dg2)

  assert.equal(disc.stats().status, 'ready')
  assert.equal(disc.discover().length, 2)
  disc.stop()
})

test('#48 i2p: invalid/missing/huge SIZE or rawBuf overflow closes SAM socket and sets status unreachable', async () => {
  const cases = [
    `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST}\n`,
    `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=abc\n`,
    `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${MAX_SKIP_DATAGRAM_BYTES + 1}\n`,
    Buffer.alloc(MAX_SAM_BUFFER_BYTES + 1, 0x41),
  ]
  for (const payload of cases) {
    let sock = null
    const disc = createI2pDiscovery({
      port: 7656,
      compat: COMPAT,
      connectFn: () => (sock = new FakeSamSocket()),
    })
    await disc.start()
    await wait(10)
    assert.equal(disc.stats().status, 'ready')
    sock.pushRaw(payload)
    assert.equal(disc.stats().status, 'unreachable', 'expected unreachable for malformed framing/overflow')
    assert.equal(sock.destroyed, true, 'expected SAM socket closed on framing desync/overflow')
    disc.stop()
  }
})

// ---------- #49: net/mesh.mjs identity pinning, byPeer detachment & cross-peer session clobbering ----------

test('#49 mesh: connect() enforces expect on existing live session, inbound() refuses cross-peer overwrite, and up() detaches oldPeer', async () => {
  const [idA, idB, idC] = Array.from({ length: 3 }, () => createIdentity({ difficulty: D }))
  const A = await createMesh({ identity: idA, compat: COMPAT, bootstrap: [], lan: true, host: '127.0.0.1', difficulty: D })
  const B = await createMesh({ identity: idB, compat: COMPAT, bootstrap: [], lan: true, host: '127.0.0.1', difficulty: D })
  try {
    const pathB = 'udp:127.0.0.1:' + B.port
    const linkB = await A.connect(pathB, idB.id)
    assert.equal(linkB.peer, idB.id)

    // (a) connect(path, expect) must NOT return B's live session when expecting C, and must not tear down B's session.
    await assert.rejects(() => A.connect(pathB, idC.id), /peer mismatch/)
    assert.equal(A.byPeer.get(idB.id), linkB, 'existing live session to B remains intact')
    assert.ok(linkB.session && !linkB.session.expired)

    // (b) inbound() refuses to overwrite a live non-expired session in-place from a different peer C.
    const respBefore = linkB.respIndex
    const pendingBefore = linkB.pendingResp
    const fakeHelloC = hello(idC, { now: A.now }).packet
    A.inbound(fakeHelloC, pathB)
    assert.equal(linkB.respIndex, respBefore, 'live session link must not accept HELLO from a different peer')
    assert.equal(linkB.pendingResp, pendingBefore)
    assert.equal(linkB.peer, idB.id)

    // (c) up() detaches oldPeer from byPeer (falling back to another live link if any) and clears frags/pings.
    const altLinkB = { path: 'relay:' + idC.id + ':' + idB.id, peer: idB.id, session: { peer: idB.id, expired: false, seal: (x) => x }, seen: Date.now(), pings: new Map(), waiters: [] }
    A.links.set(altLinkB.path, altLinkB)
    linkB.frags = new Map([[1, { n: 2, parts: [], got: 0, at: Date.now() }]])
    linkB.pings.set(99, Date.now())
    const sessionC = { peer: idC.id, expired: false, seal: (x) => x }
    A.up(linkB, sessionC)
    assert.equal(linkB.frags.size, 0, 'stale fragments cleared on up()')
    assert.equal(linkB.pings.size, 0, 'stale pings cleared on up()')
    assert.equal(A.byPeer.get(idC.id), linkB)
    assert.equal(A.byPeer.get(idB.id), altLinkB, 'oldPeer falls back to its other live link instead of pointing at C')
    assert.equal(A.peers().filter((p) => p.id === idC.id).length, 1, 'no duplicate peer entries')

    // If oldPeer has no other live link, byPeer removes it completely.
    A.drop(altLinkB)
    assert.equal(A.byPeer.get(idB.id), undefined)
  } finally {
    await Promise.all([A.close(), B.close()])
  }
})

// ---------- #50: public/anticheat.js dt <= 0 teleport bypass ----------

test('#50 anticheat: u.t <= last.t rejects spoofed teleport without updating p.last or p.build', () => {
  let t = 1000
  const ref = createReferee({ specOf: (b) => ({ top: b?.fast ? 100 : 50, accel: 15 }), now: () => t })
  const first = ref.observe('cheater', { seq: 1, t, x: 0, y: 0, z: 0, h: 0, vx: 10, vz: 0, build: { fast: false } })
  assert.equal(first.ok, true)

  // Repeat u.t === last.t with a 50 km teleport + recover: true + faster build claim.
  t += 100
  const spoof = ref.observe('cheater', { seq: 2, t: 1000, x: 50000, y: 0, z: 0, h: 0, vx: 0, vz: 0, recover: true, build: { fast: true } })
  assert.equal(spoof.ok, false, 'dt <= 0 state must not be accepted')
  assert.ok(spoof.flags.includes('clock'))

  // Next legitimate timestamp from the spoofed 50 km position must be caught as a teleport relative to x=0, not x=50000.
  t += 100
  const follow = ref.observe('cheater', { seq: 3, t, x: 50001, y: 0, z: 0, h: 0, vx: 10, vz: 0 })
  assert.ok(follow.flags.includes('teleport'), 'p.last must stay at pre-spoof x=0')

  // Repeated dt <= 0 packets accumulate clock strikes and kick.
  t += 100
  const r2 = ref.observe('cheater', { seq: 4, t: 1000, x: 100000, y: 0, z: 0, h: 0, vx: 0, vz: 0 })
  assert.equal(r2.ok, false)
  assert.equal(r2.verdict, 'kick')
  assert.ok(r2.score >= KICK)
})

// ---------- #51: net/dht.mjs lookup() failed nodes & seen overwrite ----------

test('#51 dht: lookup() excludes failed nodes from top-K so dead/eclipse closest nodes do not stall discovery', async () => {
  const target = Buffer.alloc(20, 0xaa)
  // Place our own ID near target so nodes at different distances occupy different K-buckets (not evicted by bucket size K).
  const peerId = Buffer.from(target)
  peerId[19] ^= 0x00
  const liveHost = '127.0.0.1'
  const livePort = 41234
  const expectedPeer = { host: '45.33.32.156', port: 42000 }

  // Helper to build a node ID at XOR distance `dist` from target.
  const idAt = (dist) => {
    const b = Buffer.from(target)
    b[19] ^= dist & 0xff
    b[18] ^= (dist >> 8) & 0xff
    b[17] ^= (dist >> 16) & 0xff
    return b
  }

  // K unreachable nodes in buckets 156..159 (distances 1..8), plus 2 reachable nodes further away (distances 0x200, 0x400).
  const liveNodeId = idAt(0x0200)
  const responderId = idAt(0x0400)
  const eclipsePort = 41236
  const eclipseId = idAt(0x0100)
  let dht
  dht = new DHT({
    id: peerId,
    lan: true,
    timeout: 60,
    send: (buf, host, port) => {
      const msg = decode(buf)
      if (port === eclipsePort) {
        // Hostile node tries 1-node eclipse: returns K fake unreachable node IDs adjacent to target (dist 1..8)
        // plus attempts to overwrite responderId's existing host:port with a forged ID.
        const poison = []
        for (let i = 1; i <= K; i++) poison.push({ id: idAt(i), host: liveHost, port: 40100 + i })
        poison.push({ id: idAt(9), host: liveHost, port: 41235 })
        queueMicrotask(() => {
          dht.handle(
            encode({ t: msg.t, y: 'r', r: { id: eclipseId, token: Buffer.from('tokeclip'), nodes: packNodes(poison) } }),
            { address: host, port },
          )
        })
      } else if (port === livePort) {
        queueMicrotask(() => {
          dht.handle(
            encode({
              t: msg.t,
              y: 'r',
              r: {
                id: liveNodeId,
                token: Buffer.from('tok12345'),
                nodes: Buffer.alloc(0),
                values: [packPeer(expectedPeer.host, expectedPeer.port)],
              },
            }),
            { address: host, port },
          )
        })
      } else if (port === 41235) {
        queueMicrotask(() => {
          dht.handle(
            encode({ t: msg.t, y: 'r', r: { id: responderId, token: Buffer.from('tok67890'), nodes: Buffer.alloc(0) } }),
            { address: host, port },
          )
        })
      }
    },
  })

  // Seed K dead nodes closest to target (dist 16..23 -> different buckets from 0x100/0x200/0x400), plus eclipse + 2 real nodes.
  for (let i = 0; i < K; i++) dht.addNode(idAt(16 + i), liveHost, 40000 + i)
  dht.addNode(eclipseId, liveHost, eclipsePort)
  dht.addNode(liveNodeId, liveHost, livePort)
  dht.addNode(responderId, liveHost, 41235)
  assert.equal(dht.nodes.size, K + 3, 'all seeded nodes fit in routing table')

  const res = await dht.lookup(target)
  assert.ok(res.peers.some((p) => p.host === expectedPeer.host && p.port === expectedPeer.port), 'must reach live node after top-K + eclipse poison fail')
  const n41235 = res.nodes.find((n) => n.port === 41235)
  assert.ok(n41235, 'second reachable node queried')
  assert.ok(n41235.id.equals(responderId), 'existing seen entry ID must not be overwritten by hostile peer')
  dht.destroy()
})

// ---------- #52: net/bridge.mjs hasUnsafeKey & net/mesh.mjs safeEventObject fail closed on depth > 5 & arrays ----------

test('#52 bridge & mesh: world-event rejects depth > 5 and prototype keys nested inside objects or arrays', () => {
  const deepClean = { map: STAMP, type: 'x', a: { b: { c: { d: { e: { f: { ok: 1 } } } } } } }
  const deepProto = JSON.parse(`{"map":"${STAMP}","type":"x","a":{"b":{"c":{"d":{"e":{"f":{"__proto__":{"pwn":1}}}}}}}}`)
  const arrayProto = JSON.parse(`{"map":"${STAMP}","type":"x","items":[{"__proto__":{"pwn":1}}]}`)
  const deepArray = { map: STAMP, type: 'x', a: [[[[[[1]]]]]] }
  const shallowValid = { map: STAMP, type: 'x', a: { b: { c: [{ x: 1, z: 2 }] } } }

  assert.equal(cleanEvent(shallowValid, STAMP).ok, true)
  for (const bad of [deepClean, deepProto, arrayProto, deepArray]) {
    assert.equal(cleanEvent(bad, STAMP).ok, false, 'bridge cleanEvent must fail closed: ' + JSON.stringify(bad))
  }

  const mesh = new Mesh({ identity: createIdentity({ difficulty: D }), compat: COMPAT, lan: true })
  const received = []
  mesh.on('world-event', (m) => received.push(m))
  const member = 'ab'.repeat(32)
  mesh.world = { id: '1122334455667788', members: new Set([member]) }

  for (const bad of [deepClean, deepProto, arrayProto, deepArray]) {
    mesh.handle({ peer: member }, { k: 'world-event', map: STAMP, event: bad })
  }
  assert.equal(received.length, 0, 'mesh safeEventObject must reject depth > 5 and array prototype keys')

  mesh.handle({ peer: member }, { k: 'world-event', map: STAMP, event: shallowValid })
  assert.equal(received.length, 1)
})

// ---------- #53: net/mesh.mjs room isolation, close() race & join() timeout cleanup ----------

test('#53 mesh: joinRandom({ room }) does not leak worlds across rooms; close() aborts in-flight joinRandom; join() cleans up on timeout', { timeout: 30000 }, async () => {
  const sock = dgram.createSocket('udp4')
  await new Promise((r) => sock.bind(0, '127.0.0.1', r))
  const root = new DHT({ send: (b, h, p) => sock.send(b, p, h), lan: true, timeout: 400 })
  sock.on('message', (b, r) => root.handle(b, r))
  const bootstrap = [{ host: '127.0.0.1', port: sock.address().port }]
  const [idA, idB, idC] = Array.from({ length: 3 }, () => createIdentity({ difficulty: D }))
  const A = await createMesh({ identity: idA, compat: COMPAT, bootstrap, lan: true, host: '127.0.0.1', difficulty: D })
  const B = await createMesh({ identity: idB, compat: COMPAT, bootstrap, lan: true, host: '127.0.0.1', difficulty: D })
  const C = await createMesh({ identity: idC, compat: COMPAT, bootstrap, lan: true, host: '127.0.0.1', difficulty: D })
  try {
    // A creates a world in public lobby; B joins A.
    const pubWorld = await A.create()
    await A.announce()
    const bPub = await B.joinRandom()
    assert.equal(bPub.world, pubWorld.world, 'B joins A in public lobby')

    // Now B switches to private room ROOM99 on the SAME live mesh: must NOT rejoin A's public world!
    const bRoom = await B.joinRandom({ room: 'ROOM99' })
    assert.equal(bRoom.created, true, 'empty private room must create a new world instead of rejoining public lobby')
    assert.notEqual(bRoom.world, pubWorld.world)
    assert.deepEqual(bRoom.members, [])

    // Calling close() while joinRandom() is in flight must reject without creating a zombie world.
    let worldEmitted = false
    C.on('world', () => { worldEmitted = true })
    C.dht.lookup = () => new Promise((resolve) => {
      // Simulate dht.destroy() resolving lookup to { peers: [] } when closed.
      const timer = setInterval(() => { if (C.dht.destroyed) { clearInterval(timer); resolve({ peers: [], nodes: [] }) } }, 10)
      timer.unref?.()
    })
    const inflight = C.joinRandom()
    await wait(30)
    await C.close()
    await assert.rejects(() => inflight, /mesh closed/)
    assert.equal(C.world, null, 'closed mesh must not create a zombie world')
    assert.equal(worldEmitted, false)
    assert.equal(C.links.size, 0)
    assert.equal(C.joins.size, 0)

    // join() timeout cleans up this.joins entry in finally.
    // Connect B to A, suppress A's onJoin so join() times out (shortened via timer? Use a stub link with silent peer).
    const fakePeer = 'ef'.repeat(32)
    B.byPeer.set(fakePeer, { path: 'udp:127.0.0.1:9', peer: fakePeer, session: { peer: fakePeer, expired: false, seal: () => Buffer.alloc(0) }, pings: new Map(), waiters: [] })
    B.to = () => true
    await assert.rejects(() => B.join('1122334455667788', fakePeer), /join timed out/)
    assert.equal(B.joins.size, 0, 'timed-out join must not leak this.joins')
  } finally {
    await Promise.all([A.close(), B.close(), C.close()])
    root.destroy()
    sock.close()
  }
})

// ---------- #54 & #58: net/bridge.mjs I2P publish/consume, status() me/map & held shots hygiene ----------

test('#54 bridge: status() includes me/map, and MeshPeer ingests i2p.discover() records and publishes mesh.record()', async () => {
  const me = createIdentity({ difficulty: D })
  const remote = createIdentity({ difficulty: D })
  const nowMs = Date.now()
  const remoteRec = makeRecord(remote, { addrs: ['93.184.216.34:41111'], compat: COMPAT, players: 2, now: () => nowMs })
  const remoteFrame = samDatagramSend(FAKE_DEST, remoteRec, { compat: COMPAT, difficulty: D })
  const remoteBody = remoteFrame.slice(remoteFrame.indexOf('\n') + 1)
  const remoteDg = `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(remoteBody, 'utf8')}\n${remoteBody}`

  let samSock = null
  const out = []
  const peer = new MeshPeer((m) => out.push(m), {
    identity: me,
    compat: COMPAT,
    bootstrap: [],
    lan: false, // public-address mode so mesh.record() has valid public-only addrs for I2P publish
    host: '127.0.0.1',
    difficulty: D,
    i2pDestinations: [FAKE_DEST],
    i2p: { connectFn: () => (samSock = new FakeSamSocket()) },
  })
  try {
    // Offline status still includes me: null and map stamp.
    await peer.command({ type: 'mesh-status' })
    assert.equal(out.at(-1).me, null)
    assert.equal(out.at(-1).map, STAMP)

    await peer.command({ type: 'mesh-join', consent: true, i2pPort: 7656 })
    await wait(20)
    // Status online includes me and map.
    await peer.command({ type: 'mesh-status' })
    const st = out.at(-1)
    assert.equal(st.online, true)
    assert.equal(st.me, me.id)
    assert.equal(st.map, STAMP)

    // MeshPeer published our signed record to FAKE_DEST over SAM (note '=' in base64 dest is SAM-quoted).
    assert.ok(samSock.sent.some((s) => s.startsWith('DATAGRAM SEND ') && s.includes(FAKE_DEST)), 'MeshPeer must publish signed record over I2P')
    assert.ok(peer.i2p.stats().published >= 1)

    // Incoming I2P discovery record is ingested into mesh.book on tick().
    assert.equal(peer.mesh.book.get(remote.id), null)
    samSock.pushRaw(remoteDg)
    assert.equal(peer.i2p.discover().length, 1)
    peer.mesh.tick()
    const ingested = peer.mesh.book.get(remote.id)
    assert.ok(ingested, 'I2P discovered record must be ingested into mesh.book')
    assert.deepEqual(ingested.addrs, ['93.184.216.34:41111'])
  } finally {
    await peer.stop()
  }
})

test('#58 bridge: held shots survive an invalid state and are cleared across stop() and join()', async () => {
  const sent = []
  const peer = new MeshPeer(() => {}, { compat: COMPAT, lan: true, bootstrap: [], difficulty: D })
  peer.mesh = {
    world: { id: 'aabbccdd11223344', members: new Set() },
    me: { id: 'aa'.repeat(32) },
    send: (s) => sent.push(s),
    dht: { nodes: new Map() },
    close: async () => {},
  }
  const good = { x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, pvp: true }

  // First valid state sets last = now.
  peer.state(good)
  assert.equal(sent.length, 1)

  // Rate-limited state buffers shots in this.held.
  peer.state({ ...good, shots: [0.42, 0.84] })
  assert.equal(sent.length, 1)
  assert.deepEqual(peer.held, [0.42, 0.84])

  // Wait past RATE (50 ms), then send an INVALID state (x: NaN): buffered shots must NOT be lost.
  await wait(65)
  peer.state({ ...good, x: NaN })
  assert.equal(sent.length, 1)
  assert.deepEqual(peer.held, [0.42, 0.84], 'buffered shots must survive a single invalid state')

  // Next valid state sends the preserved buffered shots and then clears this.held.
  peer.state(good)
  assert.equal(sent.length, 2)
  assert.deepEqual(sent[1].shots, [0.42, 0.84])
  assert.equal(peer.held, null)

  // Buffer new shots, then stop(): held shots must be cleared so they never fire in the next world.
  peer.state({ ...good, shots: [1.23], recover: true })
  assert.deepEqual(peer.held, [1.23])
  assert.equal(peer.recover, true)
  await peer.stop()
  assert.equal(peer.held, null, 'stop() must clear buffered shots')
  assert.equal(peer.recover, false)
})

// ---------- #55 & #57: public/meshcars.js fallback mesh & nameplate pvp colour update ----------

test('#55 meshcars: builds fallback car mesh after > 40 packets without u.build despite KEEP = 24 cap', () => {
  let t = 0
  const added = new Set()
  const scene = { add: (m) => added.add(m), remove: (m) => added.delete(m) }
  const meshes = []
  const build = (b) => {
    const m = {
      visible: true,
      position: { set() {} },
      rotation: { set() {} },
      userData: { dispose() {}, update() {} },
      build: b,
    }
    meshes.push(m)
    return m
  }
  const others = createMeshCars({ scene, build, now: () => t })
  const u = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }

  assert.equal(KEEP, 24)
  for (let i = 1; i <= 40; i++) {
    t += 50
    others.message({ type: 'mesh-car', id: 'nobuild', u })
  }
  others.frame({ from: { x: 0, z: 0 } })
  assert.equal(meshes.length, 0, 'still waiting for build up to packet 40')

  t += 50
  others.message({ type: 'mesh-car', id: 'nobuild', u })
  others.frame({ from: { x: 0, z: 0 } })
  assert.equal(meshes.length, 1, 'packet 41 without build must trigger fallback car mesh')
  assert.deepEqual(meshes[0].build, {})
})

test('#57 meshcars: remote driver nameplate colour rebuilds when peer toggles Fair Game (pvp)', () => {
  const prevDoc = globalThis.document
  const stripes = []
  let disposedMaps = 0
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas')
      const canvas = { width: 0, height: 0, style: {} }
      canvas.getContext = () => ({
        font: '',
        fillStyle: '',
        textAlign: '',
        textBaseline: '',
        measureText: () => ({ width: 100 }),
        beginPath() {},
        roundRect() {},
        fill() {},
        fillRect() { stripes.push(this.fillStyle) },
        fillText() {},
      })
      return canvas
    },
  }
  try {
    let t = 0
    const sceneItems = new Set()
    const scene = { add: (m) => sceneItems.add(m), remove: (m) => sceneItems.delete(m) }
    const build = () => ({
      visible: true,
      position: { set() {} },
      rotation: { set() {} },
      userData: { dispose() {}, update() {} },
    })
    const others = createMeshCars({ scene, build, now: () => t, tag: (id) => 'Driver-' + id })

    // Initial state: pvp false -> cyan nameplate (#31eac4).
    t += 50
    others.message({ type: 'mesh-car', id: 'p1', u: { x: 10, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: { vehicle: 1 }, pvp: false } })
    others.frame({ from: { x: 0, z: 0 } })
    assert.deepEqual(stripes, ['#31eac4'])
    const firstPlate = [...sceneItems].find((x) => x.isSprite)
    assert.ok(firstPlate, 'plate sprite added to scene')
    const origDispose = firstPlate.material.map.dispose.bind(firstPlate.material.map)
    firstPlate.material.map.dispose = () => { disposedMaps++; origDispose() }

    // Peer enables Fair Game (pvp: true) -> old plate disposed, rebuilt with red stripe (#ff5d5d).
    t += 50
    others.message({ type: 'mesh-car', id: 'p1', u: { x: 10, y: 0, z: 0, h: 0, vx: 0, vz: 0, pvp: true } })
    others.frame({ from: { x: 0, z: 0 } })
    assert.deepEqual(stripes, ['#31eac4', '#ff5d5d'])
    assert.equal(disposedMaps, 1, 'old plate texture disposed on pvp toggle')
    assert.equal(sceneItems.has(firstPlate), false, 'old plate removed from scene')
    const secondPlate = [...sceneItems].find((x) => x.isSprite)
    assert.ok(secondPlate && secondPlate !== firstPlate)

    // Peer disables Fair Game again (pvp: false) -> rebuilt back to cyan (#31eac4).
    t += 50
    others.message({ type: 'mesh-car', id: 'p1', u: { x: 10, y: 0, z: 0, h: 0, vx: 0, vz: 0, pvp: false } })
    others.frame({ from: { x: 0, z: 0 } })
    assert.deepEqual(stripes, ['#31eac4', '#ff5d5d', '#31eac4'])
    others.dispose()
  } finally {
    globalThis.document = prevDoc
  }
})

// ---------- #56: public/netplay.js dance-off stops broadcasting invite on completion & walk-off ----------

test('#56 netplay: stops broadcasting dance-off invite after completion (keeping dscore tail) and after walk-off', () => {
  const prevDoc = globalThis.document
  const prevAdd = globalThis.addEventListener
  const prevRem = globalThis.removeEventListener
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame

  // Minimal fake DOM so openDanceOff mounts and accepts Escape / finishes cleanly.
  const keyListeners = []
  const rafQueue = new Map()
  let nextRaf = 1
  const makeEl = (tag = 'div') => {
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      style: {},
      attributes: {},
      children: [],
      hidden: false,
      clientHeight: 340,
      setAttribute(k, v) { this.attributes[k] = v },
      append(...nodes) { this.children.push(...nodes) },
      replaceChildren(...nodes) { this.children = [...nodes] },
      remove() { this.removed = true },
      classList: { add() {}, remove() {} },
      querySelector(sel) {
        if (!this._q) this._q = new Map()
        if (!this._q.has(sel)) {
          const child = makeEl('div')
          child.firstChild = makeEl('b')
          child.lastChild = makeEl('span')
          this._q.set(sel, child)
        }
        return this._q.get(sel)
      },
      attachShadow() {
        const sh = makeEl('shadow')
        sh.innerHTML = ''
        return sh
      },
    }
    return el
  }
  globalThis.document = { createElement: makeEl, body: makeEl('body') }
  globalThis.addEventListener = (ev, fn) => { if (ev === 'keydown') keyListeners.push(fn) }
  globalThis.removeEventListener = (ev, fn) => { const i = keyListeners.indexOf(fn); if (i >= 0) keyListeners.splice(i, 1) }
  globalThis.requestAnimationFrame = (cb) => { const id = nextRaf++; rafQueue.set(id, cb); return id }
  globalThis.cancelAnimationFrame = (id) => { rafQueue.delete(id) }

  try {
    const meId = 'a'.repeat(64)
    const peerId = 'b'.repeat(64)
    const sent = []
    const listeners = new Set()
    const online = {
      active: true,
      send: (u) => sent.push(u),
      on: (fn) => listeners.add(fn),
      off: (fn) => listeners.delete(fn),
    }
    const push = (m) => { for (const fn of listeners) fn(m) }
    const fakeMake = () => ({ visible: true, position: { set() {} }, rotation: { set() {} }, userData: { dispose() {}, update() {} } })
    const root = makeEl('div')
    const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }

    const net = createNetplay({ scene: { add() {}, remove() {} }, root, online, build: () => ({ vehicle: 1 }), make: fakeMake, names: false })

    // Defense-in-depth: mesh-status carrying `me` sets me even if mesh-world was missed.
    push({ type: 'mesh-status', online: true, me: meId, map: STAMP, peers: [] })
    push({ type: 'mesh-car', id: peerId, u: { x: 5, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: { vehicle: 1 }, invite: meId } })
    net.frame(SEND_EVERY, { car })

    // Accept dance-off with Digit0 -> panel opens.
    assert.equal(net.key({ code: 'Digit0' }), true)
    push({ type: 'mesh-car', id: peerId, u: { x: 5, y: 0, z: 0, h: 0, vx: 0, vz: 0, invite: meId } })
    sent.length = 0
    net.frame(SEND_EVERY, { car })
    assert.equal(sent.at(-1)?.invite, peerId, 'while panel is open, invite still names partner')
    assert.equal(typeof sent.at(-1)?.dscore, 'number')

    // Walk off via Escape -> panel closes with onDone(null): invite MUST stop immediately.
    assert.ok(keyListeners.length > 0, 'danceUI keydown listener registered')
    keyListeners.at(-1)({ code: 'Escape', stopImmediatePropagation() {}, preventDefault() {} })
    sent.length = 0
    net.frame(SEND_EVERY, { car })
    assert.equal(sent.at(-1)?.invite, undefined, 'after walk-off, invite must not be broadcast')
    assert.equal(sent.at(-1)?.dscore, undefined)

    // Clear walked flag (partner stops inviting), then start a second dance-off and let it finish normally.
    push({ type: 'mesh-car', id: peerId, u: { x: 5, y: 0, z: 0, h: 0, vx: 0, vz: 0 } })
    assert.equal(net.key({ code: 'Digit0' }), true)
    push({ type: 'mesh-car', id: peerId, u: { x: 5, y: 0, z: 0, h: 0, vx: 0, vz: 0, invite: meId } })
    assert.ok(keyListeners.length > 0)

    // Advance performance.now past chart end + settle by mocking performance.now while pumping rAF.
    const origPerfNow = performance.now.bind(performance)
    let fakePerf = origPerfNow()
    performance.now = () => fakePerf
    try {
      // Jump 60 seconds forward so draw() hits off.result(t) -> waitFor -> finish().
      fakePerf += 60_000
      for (let i = 0; i < 4; i++) {
        const cbs = [...rafQueue.values()]
        rafQueue.clear()
        for (const cb of cbs) cb()
        fakePerf += 4000
      }
    } finally {
      performance.now = origPerfNow
    }

    // Close completed dance-off panel with Enter -> onDone(result) runs (enters 20s SCORE_FOR tail).
    keyListeners.at(-1)({ code: 'Enter', stopImmediatePropagation() {}, preventDefault() {} })
    sent.length = 0
    net.frame(SEND_EVERY, { car })
    assert.equal(sent.at(-1)?.invite, undefined, 'post-match SCORE_FOR tail must NOT broadcast invite')
    assert.equal(typeof sent.at(-1)?.dscore, 'number', 'post-match SCORE_FOR tail must still send final dscore')

    net.dispose()
  } finally {
    globalThis.document = prevDoc
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRem
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCaf
  }
})
