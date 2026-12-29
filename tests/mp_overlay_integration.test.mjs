// End-to-end overlay integration tests:
// 1. Multi-hop Onion Relay gameplay (`onionOnly: true`, direct UDP blocked between peers):
//    verifies 2-peer `state` + `world-event` flow through volunteer relay(s) and relay cannot read inner plaintext.
// 2. Full Bidirectional I2P Only (`i2pOnly: true`) over mock loopback SAM v3 router:
//    verifies ZERO clearnet UDP sockets / ZERO DHT traffic, `.b32.i2p` lookup, `--offline` compatibility,
//    and bidirectional `mesh-state` + `mesh-world-event` gameplay.
// 3. Universal `nfk1:...` Invite Ticket join, signed NetDB gossip (`k: 'netdb'`), 0600 persistence,
//    and Observed-Address NAT reflection (`cone` vs `symmetric`).
import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createIdentity } from '../net/identity.mjs'
import { createMesh } from '../net/mesh.mjs'
import { MeshPeer } from '../net/bridge.mjs'
import { decodeInvite, isInviteTicket } from '../net/netdb.mjs'
import { destinationToB32, isValidB32, parseSamLine } from '../net/i2p.mjs'
import { ONION_MAGIC } from '../net/onion.mjs'
import { factory } from '../public/model.js'

const D = 8
const STAMP = 'abcd1234ef56'
const COMPAT = `nfk-mesh-1:0.10.0:${STAMP}`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 8000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await fn()) return true
    await wait(30)
  }
  return false
}

function toI2pBase64(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '~')
}

// In-process loopback TCP SAM v3 mock router supporting multiple sessions, NAMING LOOKUP (ME + .b32.i2p),
// and bidirectional DATAGRAM SEND / DATAGRAM RECEIVED frame routing.
function createMockSamServer() {
  const sessions = new Map()
  const directory = new Map()

  const server = net.createServer((socket) => {
    let raw = Buffer.alloc(0)
    let pendingSend = null
    let mySession = null

    function handleLine(line) {
      const parsed = parseSamLine(line)
      if (!parsed) return
      if (parsed.verb === 'HELLO VERSION') {
        socket.write('HELLO REPLY RESULT=OK VERSION=3.3\n')
        return
      }
      if (parsed.verb === 'SESSION CREATE') {
        const pubRaw = randomBytes(387)
        const privRaw = Buffer.concat([pubRaw, randomBytes(128)])
        const pubDest = toI2pBase64(pubRaw)
        const privDest = toI2pBase64(privRaw)
        const b32 = destinationToB32(pubDest)
        mySession = { socket, sessionId: parsed.params.ID, pubDest, privDest, b32 }
        sessions.set(pubDest, mySession)
        directory.set(b32, pubDest)
        socket.write(`SESSION STATUS RESULT=OK DESTINATION=${privDest}\n`)
        return
      }
      if (parsed.verb === 'NAMING LOOKUP') {
        const name = parsed.params.NAME
        if (name === 'ME' && mySession) {
          socket.write(`NAMING REPLY RESULT=OK NAME=ME VALUE=${mySession.pubDest}\n`)
          return
        }
        const key = String(name ?? '').toLowerCase()
        const found = directory.get(key)
        if (found) socket.write(`NAMING REPLY RESULT=OK NAME=${name} VALUE=${found}\n`)
        else socket.write(`NAMING REPLY RESULT=KEY_NOT_FOUND NAME=${name}\n`)
        return
      }
      if (parsed.verb === 'DATAGRAM SEND') {
        const dest = parsed.params.DESTINATION
        const size = Number(parsed.params.SIZE)
        if (dest && Number.isInteger(size) && size > 0) pendingSend = { dest, size }
      }
    }

    socket.on('data', (chunk) => {
      let pos = 0
      while (pos < chunk.length) {
        if (pendingSend) {
          const need = pendingSend.size - raw.length
          if (chunk.length - pos < need) {
            raw = raw.length ? Buffer.concat([raw, chunk.subarray(pos)]) : Buffer.from(chunk.subarray(pos))
            break
          }
          const body = raw.length ? Buffer.concat([raw, chunk.subarray(pos, pos + need)]) : chunk.subarray(pos, pos + need)
          raw = Buffer.alloc(0)
          pos += need
          const target = sessions.get(pendingSend.dest)
          pendingSend = null
          if (target && mySession && !target.socket.destroyed) {
            const hdr = Buffer.from(`DATAGRAM RECEIVED DESTINATION=${mySession.pubDest} SIZE=${body.length}\n`, 'utf8')
            target.socket.write(Buffer.concat([hdr, body]))
          }
          continue
        }
        const nl = chunk.indexOf(0x0a, pos)
        if (nl === -1) {
          raw = raw.length ? Buffer.concat([raw, chunk.subarray(pos)]) : Buffer.from(chunk.subarray(pos))
          break
        }
        let lineBuf = raw.length ? Buffer.concat([raw, chunk.subarray(pos, nl)]) : chunk.subarray(pos, nl)
        raw = Buffer.alloc(0)
        pos = nl + 1
        if (lineBuf.length && lineBuf[lineBuf.length - 1] === 0x0d) lineBuf = lineBuf.subarray(0, lineBuf.length - 1)
        handleLine(lineBuf.toString('utf8'))
      }
    })

    socket.on('close', () => {
      if (mySession) {
        sessions.delete(mySession.pubDest)
        directory.delete(mySession.b32)
      }
    })
  })

  return {
    async listen() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      return server.address().port
    },
    async close() {
      for (const s of sessions.values()) s.socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

test('overlay: 2-peer gameplay (state + world-event) over volunteer Onion Relay (onionOnly: true) hides inner plaintext from relay', { timeout: 30000 }, async () => {
  const [idR, idA, idB] = Array.from({ length: 3 }, () => createIdentity({ difficulty: D }))
  const ports = {}
  let directAttempted = 0
  const denyDirect = (otherKey) => (dir, host, port) => {
    if (ports[otherKey] && port === ports[otherKey]) {
      directAttempted++
      return false
    }
    return true
  }

  const R = await createMesh({
    identity: idR,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    host: '127.0.0.1',
    relay: true,
    difficulty: D,
  })
  const A = await createMesh({
    identity: idA,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    host: '127.0.0.1',
    onionOnly: true,
    difficulty: D,
    filter: denyDirect('B'),
  })
  const B = await createMesh({
    identity: idB,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    host: '127.0.0.1',
    onionOnly: true,
    difficulty: D,
    filter: denyDirect('A'),
  })
  ports.R = R.port
  ports.A = A.port
  ports.B = B.port

  // Tap EVERY raw UDP packet entering or leaving Relay R so we can prove R sees ONLY opaque onion ciphertext.
  const relayCaptured = []
  const origReceive = R.receive.bind(R)
  R.receive = (buf, r) => {
    relayCaptured.push(Buffer.from(buf))
    return origReceive(buf, r)
  }
  const origSendOverlay = R.sendOverlayCell.bind(R)
  R.sendOverlayCell = (target, cell) => {
    relayCaptured.push(Buffer.from(cell))
    return origSendOverlay(target, cell)
  }

  try {
    // R is a volunteer internet relay (NOT in A's world!).
    // A connects to guard relay R and creates a world.
    await A.connect(`udp:127.0.0.1:${R.port}`, idR.id)
    const created = await A.create()
    assert.equal(R.world, null, 'relay R is NOT a member of A/B world')
    assert.ok(await until(() => R.book.get(idA.id)?.world === created.world), 'R learns A world via signed record')

    // B joins with onionOnly: true, knowing ONLY guard relay R's address.
    const joined = await B.joinRandom({ onionOnly: true, extraRelays: [`127.0.0.1:${R.port}`] })
    assert.equal(joined.world, created.world, 'B discovered and joined A world through volunteer Onion Relay R')
    assert.equal(joined.created, false)
    assert.equal(directAttempted, 0, 'onionOnly peers must NEVER send direct UDP packets to each other')

    const linkBtoA = B.byPeer.get(idA.id)
    const linkAtoB = A.byPeer.get(idB.id)
    assert.ok(linkBtoA?.path.startsWith('onion:'), `expected B->A onion path, got ${linkBtoA?.path}`)
    assert.ok(linkAtoB?.path.startsWith('onion-in:'), `expected A->B onion-in path, got ${linkAtoB?.path}`)
    assert.equal(B.peers().find((p) => p.id === idA.id)?.onion, true)
    assert.equal(B.peers().find((p) => p.id === idA.id)?.transport, 'onion')
    assert.equal(B.onionHops(), 2)

    // Exchange bidirectional car states + structured mp-chat world-event through the Onion Circuit!
    const statesAtA = []
    const statesAtB = []
    const eventsAtA = []
    const eventsAtB = []
    A.on('state', (id, u) => id === idB.id && statesAtA.push(u))
    B.on('state', (id, u) => id === idA.id && statesAtB.push(u))
    A.on('world-event', (m) => eventsAtA.push(m))
    B.on('world-event', (m) => eventsAtB.push(m))

    const secretMarker = 'JOZI_ONION_SECRET_991'
    const chatFromB = { map: STAMP, type: 'mp-chat', v: 1, kind: 'text', text: secretMarker }
    const hornFromA = { map: STAMP, type: 'mp-horn', v: 1, kind: 'hoot', x: 120, z: -45 }
    assert.equal(B.to(idA.id, { k: 'world-event', map: STAMP, event: chatFromB }), true)
    assert.equal(A.to(idB.id, { k: 'world-event', map: STAMP, event: hornFromA }), true)

    for (let i = 1; i <= 5; i++) {
      B.send({ seq: i, t: Date.now(), x: i * 1.5, y: 0, z: 0, h: 0, vx: 25, vz: 0 })
      A.send({ seq: i, t: Date.now(), x: 100 + i * 1.5, y: 0, z: -20, h: 0, vx: 22, vz: 0 })
      await wait(55)
    }

    assert.ok(await until(() => statesAtA.length >= 3 && statesAtB.length >= 3), `states A=${statesAtA.length}, B=${statesAtB.length}`)
    assert.ok(await until(() => eventsAtA.length === 1 && eventsAtB.length === 1), 'world-events arrived bidirectionally')
    assert.equal(eventsAtA[0].from, idB.id)
    assert.equal(eventsAtA[0].event.text, secretMarker)
    assert.equal(eventsAtB[0].from, idA.id)
    assert.equal(eventsAtB[0].event.kind, 'hoot')

    // Verify Relay R forwarded onion cells AND NEVER saw inner gameplay plaintext!
    const rStats = R.onionRouter.stats()
    assert.ok(rStats.forwarded >= 5, `expected forwarded onion cells, got ${rStats.forwarded}`)
    assert.ok(rStats.returned >= 5, `expected returned onion cells, got ${rStats.returned}`)
    const onionCellsSeen = relayCaptured.filter((buf) => buf.length > 0 && buf[0] === ONION_MAGIC)
    assert.ok(onionCellsSeen.length >= 10, 'onion cells traversed R')
    for (const buf of relayCaptured) {
      const asText = buf.toString('utf8')
      assert.ok(!asText.includes(secretMarker), 'relay MUST NOT see inner chat plaintext')
      assert.ok(!asText.includes('mp-chat'), 'relay MUST NOT see inner event type')
      assert.ok(!asText.includes('mp-horn'), 'relay MUST NOT see inner horn event')
      assert.ok(!asText.includes('"world-event"'), 'relay MUST NOT see inner mesh JSON')
    }
  } finally {
    await Promise.all([A.close(), B.close(), R.close()])
  }
})

test('overlay: 3-layer (2-relay) Onion Circuit chains A -> R1 -> R2 -> B cleanly', { timeout: 30000 }, async () => {
  const [idR1, idR2, idA, idB] = Array.from({ length: 4 }, () => createIdentity({ difficulty: D }))
  const opts = (id, extra = {}) => ({ identity: id, compat: COMPAT, bootstrap: [], lan: true, host: '127.0.0.1', difficulty: D, ...extra })
  const R1 = await createMesh(opts(idR1, { relay: true }))
  const R2 = await createMesh(opts(idR2, { relay: true }))
  const A = await createMesh(opts(idA, { onionOnly: true }))
  const B = await createMesh(opts(idB, { onionOnly: true }))

  try {
    // R1 and R2 know each other; A connects to R2 (exit relay); B connects to R1 (entry guard).
    await R1.connect(`udp:127.0.0.1:${R2.port}`, idR2.id)
    await A.connect(`udp:127.0.0.1:${R2.port}`, idR2.id)
    await B.connect(`udp:127.0.0.1:${R1.port}`, idR1.id)
    await wait(120)

    // Seed B with R2's and A's verified signed records.
    B.addSignedRecord(R2.record())
    B.addSignedRecord(A.record())
    const link = await B.connectOnion(B.book.get(idA.id), [idR1.id, idR2.id])
    assert.ok(link.path.startsWith('onion:'))
    assert.equal(B.onionHops(), 3, '3 cryptographic layers (R1 -> R2 -> A)')
    assert.ok(R1.onionRouter.stats().forwarded >= 1 && R1.onionRouter.stats().returned >= 1, 'R1 forwarded & returned')
    assert.ok(R2.onionRouter.stats().forwarded >= 1 && R2.onionRouter.stats().returned >= 1, 'R2 forwarded & returned')
    assert.notEqual(await B.ping(link, 2), null, 'ping succeeds across 2-relay 3-layer onion circuit')
  } finally {
    await Promise.all([A.close(), B.close(), R1.close(), R2.close()])
  }
})

test('overlay: full bidirectional I2P Only (i2pOnly: true) gameplay over mock SAM v3 with ZERO clearnet UDP/DHT sockets', { timeout: 30000 }, async () => {
  const sam = createMockSamServer()
  const samPort = await sam.listen()
  const [idA, idB] = [createIdentity({ difficulty: D }), createIdentity({ difficulty: D })]
  const outA = [], outB = []

  // offlineOnly: true proves --offline permits loopback i2pOnly while still refusing clearnet WAN joins!
  const peerA = new MeshPeer((m) => outA.push(m), {
    identity: idA,
    compat: COMPAT,
    difficulty: D,
    offlineOnly: true,
    lanDiscovery: false,
  })
  const peerB = new MeshPeer((m) => outB.push(m), {
    identity: idB,
    compat: COMPAT,
    difficulty: D,
    offlineOnly: true,
    lanDiscovery: false,
  })

  try {
    // Under --offline, clearnet WAN join is still blocked.
    await peerA.command({ type: 'mesh-join', consent: true })
    assert.equal(peerA.mesh, null)
    assert.equal(outA.at(-1).type, 'mesh-error')

    // Peer A starts in I2P Only mode -> ZERO clearnet UDP socket bound!
    await peerA.command({ type: 'mesh-join', consent: true, i2pOnly: true, i2pPort: samPort })
    const worldA = outA.find((m) => m.type === 'mesh-world')
    assert.ok(worldA, 'peerA created I2P world')
    assert.equal(worldA.created, true)
    assert.equal(worldA.i2pOnly, true)
    assert.equal(worldA.transport, 'i2p')
    assert.equal(isValidB32(worldA.i2pB32), true)
    assert.equal(isInviteTicket(worldA.inviteTicket), true, 'I2P world produces shareable nfk1: invite ticket')
    assert.equal(peerA.mesh.sock, null, 'i2pOnly must bind ZERO clearnet UDP sockets')
    assert.equal(peerA.mesh.port, 0)

    // Peer B joins Peer A directly using Peer A's .b32.i2p address in I2P Only mode!
    await peerB.command({ type: 'mesh-join', consent: true, i2pOnly: true, i2pPort: samPort, b32: worldA.i2pB32 })
    const worldB = outB.find((m) => m.type === 'mesh-world')
    assert.ok(worldB, 'peerB joined via .b32.i2p')
    assert.equal(worldB.created, false)
    assert.equal(worldB.world, worldA.world, 'peerB joined peerA world over I2P SAM v3')
    assert.equal(worldB.transport, 'i2p')
    assert.equal(peerB.mesh.sock, null, 'peerB i2pOnly binds ZERO clearnet UDP sockets')

    // Exchange live car states & structured mp-chat world-event bidirectionally over I2P SAM v3!
    const build = factory[1]
    for (let i = 1; i <= 5; i++) {
      peerB.command({ type: 'mesh-state', u: { x: i * 2, y: 0, z: 5, h: 0.1, vx: 20, vz: 0, build } })
      peerA.command({ type: 'mesh-state', u: { x: 40 + i * 2, y: 0, z: -5, h: 0, vx: 18, vz: 0, build } })
      await wait(65)
    }
    peerA.command({ type: 'mesh-world-event', event: { map: STAMP, type: 'mp-chat', v: 1, kind: 'text', text: 'I2P Jozi midnight run!' } })
    peerB.command({ type: 'mesh-world-event', event: { map: STAMP, type: 'mp-horn', v: 1, kind: 'brights', x: 10, z: 5 } })

    assert.ok(await until(() => outA.some((m) => m.type === 'mesh-car' && m.id === idB.id)), 'peerA receives peerB cars over I2P')
    assert.ok(await until(() => outB.some((m) => m.type === 'mesh-car' && m.id === idA.id)), 'peerB receives peerA cars over I2P')
    assert.ok(await until(() => outB.some((m) => m.type === 'mesh-world-event' && m.event?.text === 'I2P Jozi midnight run!' && m.from === idA.id)), 'peerB receives chat over I2P')
    assert.ok(await until(() => outA.some((m) => m.type === 'mesh-world-event' && m.event?.kind === 'brights' && m.from === idB.id)), 'peerA receives horn over I2P')

    // Status exposes i2pB32, transport: 'i2p', and peers[].transport === 'i2p'.
    await peerB.command({ type: 'mesh-status' })
    const stB = outB.at(-1)
    assert.equal(stB.transport, 'i2p')
    assert.equal(stB.i2pOnly, true)
    assert.equal(stB.i2pB32, worldB.i2pB32)
    assert.equal(stB.peers.find((p) => p.id === idA.id)?.i2p, true)
    assert.equal(stB.peers.find((p) => p.id === idA.id)?.transport, 'i2p')
  } finally {
    await Promise.all([peerA.stop(), peerB.stop()])
    await sam.close()
  }
})

test('overlay: Universal nfk1: Invite Ticket join, signed NetDB gossip + 0600 persistence, and NAT reflection', { timeout: 30000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nfk-netdb-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const netdbFile = join(dir, 'netdb.json')

  const [idA, idB, idC] = Array.from({ length: 3 }, () => createIdentity({ difficulty: D }))
  const outA = [], outB = []

  // Zero DHT bootstrap & zero LAN discovery — discovery MUST happen solely via nfk1: Invite Ticket & NetDB gossip!
  const peerA = new MeshPeer((m) => outA.push(m), {
    identity: idA,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    lanDiscovery: false,
    host: '127.0.0.1',
    relay: true,
    difficulty: D,
  })
  const peerB = new MeshPeer((m) => outB.push(m), {
    identity: idB,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    lanDiscovery: false,
    host: '127.0.0.1',
    netdbPath: netdbFile,
    difficulty: D,
  })

  try {
    await peerA.command({ type: 'mesh-join', consent: true, room: 'JOZI77', relay: true })
    const worldA = outA.find((m) => m.type === 'mesh-world')
    assert.ok(worldA && worldA.created)
    assert.equal(worldA.room, 'JOZI77')
    assert.equal(isInviteTicket(worldA.inviteTicket), true, 'host generates nfk1: Universal Invite Ticket')

    const decoded = decodeInvite(worldA.inviteTicket, { compat: COMPAT, lan: true })
    assert.equal(decoded.room, 'JOZI77')
    assert.ok(decoded.peers.length >= 1)
    assert.ok(decoded.relays.length >= 1)

    // Pre-seed a 3rd verified signed record (idC) in peerA's NetDB so peerA gossips it to peerB via k:'netdb'!
    const meshC = await createMesh({ identity: idC, compat: COMPAT, bootstrap: [], lan: true, host: '127.0.0.1', relay: true, difficulty: D })
    try {
      peerA.mesh.addSignedRecord(meshC.record())
      assert.equal(peerA.mesh.netdb.has(idC.id), true)

      // Peer B joins ONLY using the nfk1: invite ticket (no room arg, no DHT, no LAN!).
      await peerB.command({ type: 'mesh-join', consent: true, ticket: worldA.inviteTicket })
      const worldB = outB.find((m) => m.type === 'mesh-world')
      assert.ok(worldB, 'peerB joined via nfk1: invite ticket')
      assert.equal(worldB.world, worldA.world)
      assert.equal(worldB.room, 'JOZI77')

      // Verify signed NetDB gossip delivered peerC's signed record from peerA -> peerB!
      assert.ok(await until(() => peerB.mesh.netdb.has(idC.id)), 'NetDB gossip propagated peerC record to peerB')
      await peerB.command({ type: 'mesh-status' })
      const stB = outB.at(-1)
      assert.ok(stB.netdbCount >= 2, `expected netdbCount >= 2, got ${stB.netdbCount}`)

      // Verify 0600 atomic NetDB save & reload on a fresh Mesh instance.
      const saved = peerB.mesh.netdb.save()
      assert.equal(saved.ok, true)
      assert.equal(statSync(netdbFile).mode & 0o777, 0o600)

      const reloaded = await createMesh({
        identity: createIdentity({ difficulty: D }),
        compat: COMPAT,
        bootstrap: [],
        lan: true,
        host: '127.0.0.1',
        difficulty: D,
        netdbPath: netdbFile,
      })
      try {
        assert.equal(reloaded.netdb.has(idC.id), true, 'fresh mesh reloaded signed NetDB records from disk')
      } finally {
        await reloaded.close()
      }

      // Verify Observed-Address NAT Reflection: same port -> cone, changing ports -> symmetric.
      const p1 = '11'.repeat(32), p2 = '22'.repeat(32)
      const mNat = peerB.mesh
      mNat.natSamples.clear()
      mNat.inboundUdpSeen = true
      mNat.natSamples.set(p1, { ip: '41.10.20.30', port: 41000, at: Date.now() })
      mNat.natSamples.set(p2, { ip: '41.10.20.30', port: 41000, at: Date.now() })
      mNat.updateNatStatus()
      assert.equal(mNat.natType, 'cone')
      assert.equal(mNat.reachable, true)

      mNat.natSamples.set(p2, { ip: '41.10.20.30', port: 52345, at: Date.now() })
      mNat.updateNatStatus()
      assert.equal(mNat.natType, 'symmetric')
      assert.equal(mNat.reachable, false)
    } finally {
      await meshC.close()
    }
  } finally {
    await Promise.all([peerA.stop(), peerB.stop()])
  }
})

// Helper: deterministic mock cloudflared child process that announces its loopback WS URL
// on stderr and records termination signals to verify zero orphan processes.
function createMockCloudflaredSpawn(log = []) {
  return (bin, args) => {
    const proc = new EventEmitter()
    proc.stdout = new EventEmitter()
    proc.stderr = new EventEmitter()
    proc.killed = false
    const entry = { bin, args: [...args], signals: [] }
    log.push(entry)
    const urlIdx = args.indexOf('--url')
    const localUrl = urlIdx >= 0 ? args[urlIdx + 1] : 'http://127.0.0.1:0'
    proc.kill = (sig = 'SIGTERM') => {
      entry.signals.push(sig)
      if (!proc.killed) {
        proc.killed = true
        queueMicrotask(() => {
          proc.emit('exit', 0, sig)
          proc.emit('close', 0, sig)
        })
      }
      return true
    }
    queueMicrotask(() => {
      if (!proc.killed) {
        proc.stderr.emit('data', Buffer.from(`INF | Your quick Tunnel has been created! Visit it at:\nINF | ${localUrl}\n`, 'utf8'))
      }
    })
    return proc
  }
}

test('overlay: Universal Invite Ticket automatic Cloudflare Quick Tunnel failover when UDP is blackholed', { timeout: 30000 }, async () => {
  const [idA, idB] = [createIdentity({ difficulty: D }), createIdentity({ difficulty: D })]
  const outA = [], outB = []
  const spawnLog = []
  let blockedUdp = 0

  const peerA = new MeshPeer((m) => outA.push(m), {
    identity: idA,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    lanDiscovery: false,
    host: '127.0.0.1',
    difficulty: D,
    tunnel: {
      allowLocalUrl: true,
      spawnImpl: createMockCloudflaredSpawn(spawnLog),
    },
  })

  const peerB = new MeshPeer((m) => outB.push(m), {
    identity: idB,
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    lanDiscovery: false,
    host: '127.0.0.1',
    difficulty: D,
    tunnelFailoverMs: 350,
    tunnel: { allowLocalUrl: true },
    // Blackhole ALL UDP packets to peerA's port so direct UDP MUST fail and auto-failover to CF WSS tunnel!
    filter: (dir, host, port) => {
      if (peerA.mesh?.port && port === peerA.mesh.port) {
        blockedUdp++
        return false
      }
      return true
    },
  })

  try {
    // 1. Host joins room JOZI88 and spins up Cloudflare Quick Tunnel via live mesh-tunnel-start command.
    await peerA.command({ type: 'mesh-join', consent: true, room: 'JOZI88' })
    const worldA = outA.find((m) => m.type === 'mesh-world')
    assert.ok(worldA && worldA.created)

    await peerA.command({ type: 'mesh-tunnel-start' })
    const stA = outA.findLast((m) => m.type === 'mesh-status')
    assert.equal(stA.tunnelStatus, 'live')
    assert.match(stA.tunnelUrl, /^http:\/\/127\.0\.0\.1:\d+$/)
    assert.equal(isInviteTicket(stA.inviteTicket), true)

    const decoded = decodeInvite(stA.inviteTicket, { compat: COMPAT, lan: true })
    assert.equal(decoded.room, 'JOZI88')
    assert.equal(decoded.tunnel.url, stA.tunnelUrl)
    assert.equal(decoded.tunnel.peer, idA.id)
    assert.ok(decoded.peers.includes(`127.0.0.1:${peerA.mesh.port}`), 'ticket includes direct UDP target AND tunnel failover')

    // 2. Joiner pastes Universal Invite Ticket -> UDP is blackholed -> automatic failover to WSS tunnel!
    await peerB.command({ type: 'mesh-join', consent: true, ticket: stA.inviteTicket })
    const worldB = outB.find((m) => m.type === 'mesh-world')
    assert.ok(worldB, 'peerB joined via automatic Cloudflare Quick Tunnel failover')
    assert.equal(worldB.created, false)
    assert.equal(worldB.world, worldA.world)
    assert.equal(worldB.transport, 'cf-tunnel')
    assert.ok(blockedUdp >= 1, 'direct UDP was attempted first before failing over to tunnel')

    // 3. Full encrypted post-quantum gameplay (`mesh-state` + `mesh-world-event`) flows bidirectionally over WSS tunnel!
    const build = factory[1]
    for (let i = 1; i <= 4; i++) {
      peerB.command({ type: 'mesh-state', u: { x: i * 3, y: 0, z: 2, h: 0, vx: 24, vz: 0, build } })
      peerA.command({ type: 'mesh-state', u: { x: 50 + i * 3, y: 0, z: -2, h: 0, vx: 21, vz: 0, build } })
      await wait(65)
    }
    peerA.command({ type: 'mesh-world-event', event: { map: STAMP, type: 'mp-chat', v: 1, kind: 'text', text: 'CF tunnel E2E live!' } })
    peerB.command({ type: 'mesh-world-event', event: { map: STAMP, type: 'mp-horn', v: 1, kind: 'hoot', x: 12, z: 2 } })

    assert.ok(await until(() => outA.some((m) => m.type === 'mesh-car' && m.id === idB.id)), 'host receives car states via CF tunnel')
    assert.ok(await until(() => outB.some((m) => m.type === 'mesh-car' && m.id === idA.id)), 'joiner receives car states via CF tunnel')
    assert.ok(await until(() => outB.some((m) => m.type === 'mesh-world-event' && m.event?.text === 'CF tunnel E2E live!' && m.from === idA.id)), 'joiner receives chat via CF tunnel')
    assert.ok(await until(() => outA.some((m) => m.type === 'mesh-world-event' && m.event?.kind === 'hoot' && m.from === idB.id)), 'host receives horn via CF tunnel')

    await peerB.command({ type: 'mesh-status' })
    const stB = outB.at(-1)
    assert.equal(stB.transport, 'cf-tunnel')
    assert.equal(stB.peers.find((p) => p.id === idA.id)?.tunnel, true)
    assert.equal(stB.peers.find((p) => p.id === idA.id)?.transport, 'cf-tunnel')

    // 4. Stopping tunnel cleanly terminates mock cloudflared child with SIGTERM (zero orphan processes).
    await peerA.command({ type: 'mesh-tunnel-stop' })
    assert.equal(outA.findLast((m) => m.type === 'mesh-status').tunnelStatus, 'off')
    assert.ok(spawnLog.length === 1 && spawnLog[0].signals.includes('SIGTERM'), 'cloudflared stopped with SIGTERM')
  } finally {
    await Promise.all([peerA.stop(), peerB.stop()])
  }
})

test('overlay: i2pOnly, lanOnly, and offlineOnly strictly refuse Cloudflare tunnel failover (0 clearnet leak) & missing cloudflared degrades cleanly', { timeout: 25000 }, async () => {
  const sam = createMockSamServer()
  const samPort = await sam.listen()
  const spawnLog = []
  const mockSpawn = createMockCloudflaredSpawn(spawnLog)

  const outI2p = [], outLan = [], outMiss = []
  const peerI2p = new MeshPeer((m) => outI2p.push(m), {
    identity: createIdentity({ difficulty: D }),
    compat: COMPAT,
    difficulty: D,
    lanDiscovery: false,
    tunnel: { allowLocalUrl: true, spawnImpl: mockSpawn },
  })
  const peerLan = new MeshPeer((m) => outLan.push(m), {
    identity: createIdentity({ difficulty: D }),
    compat: COMPAT,
    difficulty: D,
    lan: true,
    lanDiscovery: false,
    tunnel: { allowLocalUrl: true, spawnImpl: mockSpawn },
  })
  const peerMissing = new MeshPeer((m) => outMiss.push(m), {
    identity: createIdentity({ difficulty: D }),
    compat: COMPAT,
    bootstrap: [],
    lan: true,
    lanDiscovery: false,
    difficulty: D,
    tunnel: { cloudflaredBin: '/nonexistent/nfk-no-cloudflared-here', env: { PATH: '' } },
  })

  try {
    // 1. i2pOnly strictly refuses Cloudflare tunnel start (ZERO cloudflared spawn, ZERO clearnet socket).
    await peerI2p.command({ type: 'mesh-join', consent: true, i2pOnly: true, i2pPort: samPort, tunnelFailover: true })
    assert.equal(peerI2p.mesh.sock, null)
    const rI2p = await peerI2p.mesh.startTunnel()
    assert.equal(rI2p.ok, false)
    assert.equal(rI2p.reason, 'i2p-only')
    await peerI2p.command({ type: 'mesh-tunnel-start' })
    assert.equal(outI2p.at(-1).type, 'mesh-error')

    // 2. lanOnly strictly refuses Cloudflare tunnel start & ticket tunnel failover.
    await peerLan.command({ type: 'mesh-join', consent: true, lanOnly: true, tunnelFailover: true })
    const rLan = await peerLan.mesh.startTunnel()
    assert.equal(rLan.ok, false)
    assert.equal(rLan.reason, 'lan-only')
    await peerLan.command({ type: 'mesh-tunnel-start' })
    assert.equal(outLan.at(-1).type, 'mesh-error')
    assert.equal(spawnLog.length, 0, 'neither i2pOnly nor lanOnly may ever spawn cloudflared')

    // 3. Missing cloudflared binary degrades cleanly to tunnelStatus: 'missing-cloudflared' without crashing.
    await peerMissing.command({ type: 'mesh-join', consent: true })
    await peerMissing.command({ type: 'mesh-tunnel-start' })
    const stMiss = outMiss.findLast((m) => m.type === 'mesh-status')
    assert.equal(stMiss.tunnelStatus, 'missing-cloudflared')
    assert.ok(typeof stMiss.tunnelHint === 'string' && stMiss.tunnelHint.length > 0)
  } finally {
    await Promise.all([peerI2p.stop(), peerLan.stop(), peerMissing.stop()])
    await sam.close()
  }
})
