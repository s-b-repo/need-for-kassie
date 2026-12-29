// UDPv4 LAN peer discovery (net/lan.mjs) & LAN-only / offline-mode MeshPeer integration.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord } from '../net/records.mjs'
import { isPublic } from '../net/addr.mjs'
import {
  LAN_MAGIC,
  LAN_TTL_MS,
  MAX_LAN_BEACON,
  isLocalLanIp,
  roomHashOf,
  encodeLanBeacon,
  encodeLanProbe,
  decodeLanPacket,
  createLanDiscovery,
} from '../net/lan.mjs'
import { MeshPeer } from '../net/bridge.mjs'

const D = 8
const STAMP = 'aabbccddeeff'
const COMPAT = 'nfk-mesh-1:0.10.0:' + STAMP
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// In-memory virtual LAN bus so tests never touch external multicast interfaces.
class VirtualLanBus {
  constructor() { this.sockets = new Set(); this.nextPort = 43000 }
  createSocket(localIp = '127.0.0.1') {
    const bus = this
    const sock = new EventEmitter()
    sock._port = 0
    sock._ip = localIp
    sock.setBroadcast = () => {}
    sock.setMulticastTTL = () => {}
    sock.setMulticastLoopback = () => {}
    sock.addMembership = () => {}
    sock.address = () => ({ address: sock._ip, port: sock._port })
    sock.bind = (port, _host, cb) => {
      sock._port = port || bus.nextPort++
      bus.sockets.add(sock)
      queueMicrotask(() => cb?.())
    }
    sock.send = (buf, port, _host, cb) => {
      const data = Buffer.from(buf)
      for (const peer of bus.sockets) {
        if (peer === sock) continue
        if (peer._port === port || port === 42779) {
          queueMicrotask(() => peer.emit('message', data, { address: sock._ip, port: sock._port }))
        }
      }
      cb?.(null)
    }
    sock.close = () => { bus.sockets.delete(sock) }
    return sock
  }
}

test('lan: isLocalLanIp allows only RFC1918 / link-local (and loopback only when opted in), leaving WAN isPublic strict', () => {
  for (const ip of ['10.0.0.5', '172.16.4.2', '172.31.255.9', '192.168.1.42', '169.254.10.2']) {
    assert.equal(isLocalLanIp(ip), true, ip)
    assert.equal(isPublic(ip), false, 'WAN isPublic must still reject private ' + ip)
  }
  assert.equal(isLocalLanIp('127.0.0.1'), false)
  assert.equal(isLocalLanIp('127.0.0.1', { allowLoopback: true }), true)
  for (const bad of ['8.8.8.8', '45.33.32.156', '172.15.0.1', '172.32.0.1', '239.255.77.77', '0.0.0.0', '255.255.255.255', 'not-an-ip']) {
    assert.equal(isLocalLanIp(bad, { allowLoopback: true }), false, bad)
  }
})

test('lan: beacon encode/decode verifies Ed25519+PoW, pins source IP, isolates rooms, and rejects WAN/proto/tamper', () => {
  const me = createIdentity({ difficulty: D })
  const rec = makeRecord(me, { addrs: [], world: '1122334455667788', compat: COMPAT, players: 3 })
  const buf = encodeLanBeacon({ compat: COMPAT, room: 'JOZI48', hostPort: 51234, world: '1122334455667788', players: 3, rec })
  assert.ok(buf.length <= MAX_LAN_BEACON)

  // Valid RFC1918 source -> decoded target is pinned strictly to rinfo.address:hostPort.
  const ok = decodeLanPacket(buf, { address: '192.168.1.77', port: 42779 }, { compat: COMPAT, difficulty: D })
  assert.ok(ok && ok.kind === 'beacon')
  assert.equal(ok.id, me.id)
  assert.equal(ok.target, '192.168.1.77:51234')
  assert.equal(ok.room, 'JOZI48')
  assert.equal(ok.roomHash, roomHashOf(COMPAT, 'JOZI48'))

  // Public WAN source is rejected even with valid signature.
  assert.equal(decodeLanPacket(buf, { address: '45.33.32.156', port: 42779 }, { compat: COMPAT, difficulty: D }), null)
  // Different compat rejected.
  assert.equal(decodeLanPacket(buf, { address: '192.168.1.77', port: 42779 }, { compat: 'nfk-mesh-1:0.9.0:other', difficulty: D }), null)
  // Tampered roomHash (spoofing another room) rejected.
  const raw = JSON.parse(buf.toString('utf8'))
  raw.roomHash = roomHashOf(COMPAT, 'OTHER1')
  assert.equal(decodeLanPacket(Buffer.from(JSON.stringify(raw)), { address: '192.168.1.77', port: 42779 }, { compat: COMPAT, difficulty: D }), null)
  // Tampered signature rejected.
  const badSig = JSON.parse(buf.toString('utf8'))
  badSig.rec.s = 'A'.repeat(88)
  assert.equal(decodeLanPacket(Buffer.from(JSON.stringify(badSig)), { address: '192.168.1.77', port: 42779 }, { compat: COMPAT, difficulty: D }), null)
  // Prototype-pollution key rejected.
  const protoBuf = Buffer.from(buf.toString('utf8').replace('"v":1,', '"v":1,"__proto__":{"pwn":1},'))
  assert.equal(decodeLanPacket(protoBuf, { address: '192.168.1.77', port: 42779 }, { compat: COMPAT, difficulty: D }), null)
  // Oversized buffer rejected.
  assert.equal(decodeLanPacket(Buffer.alloc(MAX_LAN_BEACON + 1, 0x20), { address: '192.168.1.77', port: 42779 }, { compat: COMPAT, difficulty: D }), null)
  // Probe packet decodes cleanly.
  const pr = decodeLanPacket(encodeLanProbe(COMPAT), { address: '10.0.0.9', port: 50000 }, { compat: COMPAT })
  assert.deepEqual(pr, { kind: 'probe', address: '10.0.0.9', port: 50000 })
})

test('lan: discovery probe/reply, room isolation, per-IP rate limit, and TTL expiry', async () => {
  let nowMs = 1_000_000
  const bus = new VirtualLanBus()
  const idA = createIdentity({ difficulty: D })
  const idB = createIdentity({ difficulty: D })
  const idC = createIdentity({ difficulty: D })

  const lanA = createLanDiscovery({
    compat: COMPAT, selfId: idA.id, difficulty: D, now: () => nowMs,
    socketFactory: () => bus.createSocket('192.168.1.10'),
    getBeacon: () => ({ room: 'KASI01', hostPort: 50001, world: 'aaaaaaaaaaaaaaaa', players: 2, rec: makeRecord(idA, { addrs: [], world: 'aaaaaaaaaaaaaaaa', compat: COMPAT, players: 2, now: () => nowMs }) }),
  })
  const lanB = createLanDiscovery({
    compat: COMPAT, selfId: idB.id, difficulty: D, now: () => nowMs,
    socketFactory: () => bus.createSocket('192.168.1.11'),
    getBeacon: () => ({ room: null, hostPort: 50002, world: 'bbbbbbbbbbbbbbbb', players: 4, rec: makeRecord(idB, { addrs: [], world: 'bbbbbbbbbbbbbbbb', compat: COMPAT, players: 4, now: () => nowMs }) }),
  })
  const lanC = createLanDiscovery({
    compat: COMPAT, selfId: idC.id, difficulty: D, now: () => nowMs,
    socketFactory: () => bus.createSocket('192.168.1.12'),
  })

  try {
    await Promise.all([lanA.start(), lanB.start(), lanC.start()])
    lanC.probe()
    await wait(25)

    // C sees both rooms in rooms() list, but peers(room) is strictly room-isolated!
    assert.equal(lanC.rooms().length, 2)
    assert.equal(lanC.peers('KASI01').length, 1)
    assert.equal(lanC.peers('KASI01')[0].id, idA.id)
    assert.equal(lanC.peers(null).length, 1)
    assert.equal(lanC.peers(null)[0].id, idB.id)
    assert.equal(lanC.peers('OTHER9').length, 0)

    // TTL expiry removes stale peers cleanly.
    nowMs += LAN_TTL_MS + 100
    assert.equal(lanC.peers().length, 0)
    assert.equal(lanC.rooms().length, 0)

    // Per-IP rate limit bounds burst from a noisy local sender (burst 6).
    const noisyId = createIdentity({ difficulty: D })
    const noisyBuf = encodeLanBeacon({ compat: COMPAT, hostPort: 55555, world: 'cccccccccccccccc', players: 1, rec: makeRecord(noisyId, { addrs: [], world: 'cccccccccccccccc', compat: COMPAT, players: 1, now: () => nowMs }) })
    let seenCount = 0
    const lanD = createLanDiscovery({ compat: COMPAT, selfId: idC.id, difficulty: D, now: () => nowMs, socketFactory: () => bus.createSocket('192.168.1.13'), onPeer: () => seenCount++ })
    await lanD.start()
    for (let i = 0; i < 20; i++) lanD.handleMessage(noisyBuf, { address: '192.168.1.99', port: 42779 })
    assert.ok(seenCount <= 6, `expected <= 6 within burst, got ${seenCount}`)
    lanD.stop()
  } finally {
    lanA.stop(); lanB.stop(); lanC.stop()
  }
})

test('bridge: two MeshPeers meet via LAN-only discovery with zero DHT/DoH, and offlineOnly blocks WAN while allowing LAN', { timeout: 20000 }, async () => {
  const bus = new VirtualLanBus()
  const [idA, idB] = [createIdentity({ difficulty: D }), createIdentity({ difficulty: D })]
  const inbox = [[], []]
  const makePeer = (idx, id, extra = {}) => new MeshPeer((m) => inbox[idx].push(m), {
    identity: id,
    compat: COMPAT,
    bootstrap: [], // ZERO DHT routers!
    host: '127.0.0.1',
    difficulty: D,
    offlineOnly: true,
    lanDiscovery: true,
    lanScanWaitMs: 60,
    lanOpts: { allowLoopback: true, socketFactory: () => bus.createSocket('127.0.0.1') },
    ...extra,
  })
  const A = makePeer(0, idA)
  const B = makePeer(1, idB)

  try {
    // Under offlineOnly: true, WAN join (without lanOnly: true) is strictly refused!
    await A.command({ type: 'mesh-join', consent: true })
    assert.equal(inbox[0].at(-1)?.type, 'mesh-error')
    assert.match(inbox[0].at(-1).message, /--offline|LAN/i)
    assert.equal(A.mesh, null)

    // A starts a LAN-only world in room WIFI99 (zero DHT/DoH).
    await A.command({ type: 'mesh-join', consent: true, lanOnly: true, room: 'WIFI99' })
    const wA = inbox[0].find((m) => m.type === 'mesh-world')
    assert.ok(wA && wA.created === true && wA.lanOnly === true && wA.room === 'WIFI99')

    // B scans LAN BEFORE joining and discovers A's room immediately.
    await B.command({ type: 'mesh-lan-scan' })
    const scanMsg = inbox[1].find((m) => m.type === 'mesh-lan-rooms')
    assert.ok(scanMsg && scanMsg.rooms.some((r) => r.room === 'WIFI99' && r.world === wA.world), 'B discovers A on LAN scan')

    // B joins room WIFI99 in LAN-only mode and lands directly in A's world!
    await B.command({ type: 'mesh-join', consent: true, lanOnly: true, room: 'WIFI99' })
    const wB = inbox[1].find((m) => m.type === 'mesh-world')
    assert.ok(wB && wB.created === false && wB.world === wA.world, 'B joined A via LAN without DHT')
    assert.ok(wB.members.includes(idA.id))

    // Status reports lanOnly, state: 'online', and peer.lan === true.
    await B.command({ type: 'mesh-status' })
    const stB = inbox[1].at(-1)
    assert.equal(stB.state, 'online')
    assert.equal(stB.lanOnly, true)
    assert.equal(stB.peers.find((p) => p.id === idA.id)?.lan, true)
  } finally {
    await Promise.all([A.stop(), B.stop()])
  }
})
