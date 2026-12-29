import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { createHash, randomBytes } from 'node:crypto'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord } from '../net/records.mjs'
import { createOnionKeypair, wrapLayers, peelLayer } from '../net/onion.mjs'
import {
  MAX_DISCOVERY_BYTES,
  MAX_FRAME_BYTES,
  MAX_SAM_BUFFER_BYTES,
  MAX_SKIP_DATAGRAM_BYTES,
  I2P_FRAME_MAGIC,
  destinationToB32,
  isValidB32,
  parseSamLine,
  samFrameSend,
  samFrameParse,
  createI2pDiscovery,
  createI2pTransport,
} from '../net/i2p.mjs'

const D = 8
const COMPAT = 'nfk-mesh-1:0.10.0:abcd1234ef56'

// Independent RFC 4648 base32 encoder for verification.
function refBase32(buf) {
  const alpha = 'abcdefghijklmnopqrstuvwxyz234567'
  let bits = ''
  for (const b of buf) bits += b.toString(2).padStart(8, '0')
  while (bits.length % 5 !== 0) bits += '0'
  let out = ''
  for (let i = 0; i < bits.length; i += 5) out += alpha[parseInt(bits.slice(i, i + 5), 2)]
  return out
}

// Convert random bytes to I2P's modified base64 alphabet (- and ~ instead of + and /).
function toI2pBase64(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '~')
}

// Lightweight local TCP SAM v3 mock router supporting multiple sessions, NAMING LOOKUP (incl. ME),
// and bidirectional DATAGRAM SEND / DATAGRAM RECEIVED routing between connected virtual I2P peers.
function createMockSamServer() {
  const sessions = new Map() // pubDest -> { socket, sessionId, pubDest, privDest, b32 }
  const directory = new Map() // name/b32 -> pubDest
  const spoofMap = new Map() // optional name -> wrongDest for security testing
  let lookupCount = 0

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
        // Real I2P destination is >= 387 bytes; private key blob is larger than public destination!
        const pubRaw = randomBytes(387)
        const privRaw = Buffer.concat([pubRaw, randomBytes(128)])
        const pubDest = toI2pBase64(pubRaw)
        const privDest = toI2pBase64(privRaw)
        const b32 = destinationToB32(pubDest)
        mySession = { socket, sessionId: parsed.params.ID, pubDest, privDest, b32 }
        sessions.set(pubDest, mySession)
        directory.set(b32, pubDest)
        // Return privDest in SESSION STATUS just like real SAM v3!
        socket.write(`SESSION STATUS RESULT=OK DESTINATION=${privDest}\n`)
        return
      }
      if (parsed.verb === 'NAMING LOOKUP') {
        lookupCount++
        const name = parsed.params.NAME
        if (name === 'ME' && mySession) {
          socket.write(`NAMING REPLY RESULT=OK NAME=ME VALUE=${mySession.pubDest}\n`)
          return
        }
        const key = String(name ?? '').toLowerCase()
        if (spoofMap.has(key)) {
          socket.write(`NAMING REPLY RESULT=OK NAME=${name} VALUE=${spoofMap.get(key)}\n`)
          return
        }
        const found = directory.get(key)
        if (found) {
          socket.write(`NAMING REPLY RESULT=OK NAME=${name} VALUE=${found}\n`)
        } else {
          socket.write(`NAMING REPLY RESULT=KEY_NOT_FOUND NAME=${name}\n`)
        }
        return
      }
      if (parsed.verb === 'DATAGRAM SEND') {
        const dest = parsed.params.DESTINATION
        const size = Number(parsed.params.SIZE)
        if (dest && Number.isInteger(size) && size > 0) {
          pendingSend = { dest, size }
        }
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
    server,
    sessions,
    directory,
    spoofMap,
    get lookupCount() { return lookupCount },
    async listen() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      return server.address().port
    },
    async close() {
      for (const s of sessions.values()) s.socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
    pushRawTo(pubDest, data) {
      const s = sessions.get(pubDest)
      if (s && !s.socket.destroyed) s.socket.write(data)
    },
  }
}

test('i2p: destinationToB32 RFC 4648 base32 accuracy & isValidB32 strict validation', () => {
  // Real 387-byte I2P destination in I2P modified base64 (- and ~).
  const raw387 = Buffer.from(Array.from({ length: 387 }, (_, i) => (i * 37 + 13) & 0xff))
  const i2pB64 = toI2pBase64(raw387)
  assert.ok(i2pB64.includes('-') || i2pB64.includes('~'), 'uses I2P base64 chars')
  const expectedB32 = refBase32(createHash('sha256').update(raw387).digest()) + '.b32.i2p'
  assert.equal(expectedB32.length, 60)
  assert.equal(destinationToB32(i2pB64), expectedB32)
  assert.equal(destinationToB32(raw387.toString('base64')), expectedB32)
  assert.equal(isValidB32(expectedB32), true)

  // Valid 52..56 char b32 addresses.
  assert.equal(isValidB32('a'.repeat(52) + '.b32.i2p'), true)
  assert.equal(isValidB32('2'.repeat(56) + '.b32.i2p'), true)

  // Invalid b32 and destination inputs.
  for (const bad of [
    '',
    null,
    'a'.repeat(51) + '.b32.i2p',
    'a'.repeat(57) + '.b32.i2p',
    'A'.repeat(52) + '.b32.i2p',
    '0189' + 'a'.repeat(48) + '.b32.i2p',
    'example.i2p',
    '<script>.b32.i2p',
    'a'.repeat(52) + '.b32.i2p\r\n',
  ]) {
    assert.equal(isValidB32(bad), false, `expected rejected: ${String(bad)}`)
  }
  assert.equal(destinationToB32('short'), null)
  assert.equal(destinationToB32('bad space\n' + 'A'.repeat(30)), null)
})

test('i2p: end-to-end mock SAM v3 NAMING LOOKUP, bidirectional sendFrame/onFrame, onion cell transport & discovery coexistence', async () => {
  const sam = createMockSamServer()
  const port = await sam.listen()
  const idA = createIdentity({ difficulty: D })
  const idB = createIdentity({ difficulty: D })
  const kpB = createOnionKeypair()

  const peerA = createI2pTransport({ host: '127.0.0.1', port, compat: COMPAT, difficulty: D, lookupTtlMs: 60_000 })
  const peerB = createI2pTransport({ host: '127.0.0.1', port, compat: COMPAT, difficulty: D, lookupTtlMs: 60_000 })

  try {
    const [stA, stB] = await Promise.all([peerA.start(), peerB.start()])
    assert.equal(stA.ok, true)
    assert.equal(stB.ok, true)
    assert.equal(isValidB32(peerA.b32), true)
    assert.equal(isValidB32(peerB.b32), true)
    assert.notEqual(peerA.b32, peerB.b32)
    // Verify NAMING LOOKUP NAME=ME resolved true public destination (not the larger private key blob!).
    assert.equal(peerA.b32, destinationToB32(peerA.destination))
    assert.ok(sam.sessions.has(peerA.destination), 'peerA.destination is the canonical public destination')
    assert.ok(sam.sessions.has(peerB.destination), 'peerB.destination is the canonical public destination')

    // NAMING LOOKUP with TTL cache + coalescing + anti-spoof b32 pin.
    const lookupsBefore = sam.lookupCount
    const [r1, r2] = await Promise.all([peerA.lookup(peerB.b32), peerA.lookup(peerB.b32)])
    assert.equal(r1.ok, true)
    assert.equal(r1.destination, peerB.destination)
    assert.equal(r1.b32, peerB.b32)
    assert.equal(r1.cached, false)
    assert.equal(r2.ok, true)
    assert.equal(sam.lookupCount, lookupsBefore + 1, 'concurrent lookups coalesced to one SAM command')

    const rCached = await peerA.lookup(peerB.b32)
    assert.equal(rCached.ok, true)
    assert.equal(rCached.cached, true)
    assert.equal(sam.lookupCount, lookupsBefore + 1, 'second lookup served from TTL cache')

    const missingB32 = 'b'.repeat(52) + '.b32.i2p'
    const rMissing = await peerA.lookup(missingB32)
    assert.equal(rMissing.ok, false)
    assert.equal(rMissing.reason, 'KEY_NOT_FOUND')

    // Hostile/buggy SAM returning mismatched destination for a 52-char .b32.i2p address MUST be rejected!
    const spoofTarget = 'c'.repeat(52) + '.b32.i2p'
    sam.spoofMap.set(spoofTarget, peerB.destination)
    const rSpoof = await peerA.lookup(spoofTarget)
    assert.equal(rSpoof.ok, false)
    assert.equal(rSpoof.reason, 'b32-mismatch')

    // Bidirectional sendFrame / onFrame with arbitrary binary bytes (0x00..0xff, \r\n, max 1536B, and onion cells!).
    const gotAtB = []
    const gotAtA = []
    const unsubB = peerB.onFrame((buf, meta) => gotAtB.push({ buf, meta }))
    peerA.onFrame((buf, meta) => gotAtA.push({ buf, meta }))

    const binaryFrame = Buffer.concat([
      Buffer.from('SESSION STATUS RESULT=I2P_ERROR\r\n\0', 'utf8'),
      Buffer.from(Array.from({ length: 256 }, (_, i) => i)),
    ])
    const maxFrame = randomBytes(MAX_FRAME_BYTES)
    const onionCell = wrapLayers([{ peerId: idB.id, pubHex: kpB.pubHex, next: null }], 'i2p-circ-1', Buffer.from('car-state-over-i2p'))

    // Send using friend's .b32.i2p directly!
    assert.equal((await peerA.sendFrame(peerB.b32, binaryFrame)).ok, true)
    assert.equal((await peerA.sendFrame(peerB.b32, maxFrame)).ok, true)
    assert.equal((await peerA.sendFrame(peerB.b32, onionCell)).ok, true)

    // Oversized (1537 B) and empty (0 B) frames rejected cleanly.
    assert.equal((await peerA.sendFrame(peerB.b32, Buffer.alloc(MAX_FRAME_BYTES + 1))).reason, 'oversized')
    assert.equal((await peerA.sendFrame(peerB.b32, Buffer.alloc(0))).reason, 'empty-frame')

    // Wait for frames at B.
    const waitFor = async (cond, ms = 1500) => {
      const end = Date.now() + ms
      while (Date.now() < end) {
        if (cond()) return true
        await new Promise((r) => setTimeout(r, 15))
      }
      return false
    }
    assert.equal(await waitFor(() => gotAtB.length === 3), true)
    assert.deepEqual(gotAtB[0].buf, binaryFrame)
    assert.equal(gotAtB[0].meta.b32, peerA.b32)
    assert.deepEqual(gotAtB[1].buf, maxFrame)
    const peeled = peelLayer(kpB.privateKey, gotAtB[2].buf)
    assert.equal(peeled.ok, true)
    assert.equal(peeled.payload.toString('utf8'), 'car-state-over-i2p')

    // Reply from B back to A using A's .b32.i2p!
    const replyBuf = Buffer.from('pong-from-peerB-over-i2p')
    assert.equal((await peerB.sendFrame(peerA.b32, replyBuf)).ok, true)
    assert.equal(await waitFor(() => gotAtA.length === 1), true)
    assert.deepEqual(gotAtA[0].buf, replyBuf)
    assert.equal(gotAtA[0].meta.b32, peerB.b32)

    // Peer-list gossip helper tracks peerB at A and peerA at B.
    assert.ok(peerA.peers().some((p) => p.b32 === peerB.b32 && p.destination === peerB.destination))
    assert.ok(peerB.peers().some((p) => p.b32 === peerA.b32 && p.destination === peerA.destination))

    // Coexistence: signed discovery record with additive onion + i2p fields goes to discover(), NOT onFrame!
    const recA = makeRecord(idA, {
      addrs: ['45.33.32.156:41000'],
      relay: true,
      onion: kpB.pubHex,
      i2p: peerA.b32,
      compat: COMPAT,
      players: 3,
    })
    assert.equal(peerA.publishRecord(recA, peerB.destination).ok, true)
    assert.equal(await waitFor(() => peerB.discover().length === 1), true)
    assert.equal(gotAtB.length, 3, 'discovery record must not fire onFrame')
    assert.equal(peerB.discover()[0].id, idA.id)
    assert.equal(peerB.discover()[0].i2p, peerA.b32)
    assert.equal(peerB.discover()[0].onion, kpB.pubHex)
    assert.equal(peerA.discover().length, 0, 'binary frames must not pollute discover()')

    // Unsubscribe works cleanly.
    unsubB()
    assert.equal((await peerA.sendFrame(peerB.b32, Buffer.from('after-unsub'))).ok, true)
    await new Promise((r) => setTimeout(r, 40))
    assert.equal(gotAtB.length, 3)

    // Verify wire helpers directly.
    const wire = samFrameSend(peerB.destination, Buffer.from('abc'))
    const nl = wire.indexOf(0x0a)
    const parsedWire = samFrameParse(
      `DATAGRAM RECEIVED DESTINATION=${peerA.destination} SIZE=${I2P_FRAME_MAGIC.length + 3}`,
      wire.subarray(nl + 1),
    )
    assert.equal(parsedWire.frame.toString('utf8'), 'abc')
  } finally {
    peerA.stop()
    peerB.stop()
    await sam.close()
  }
})

test('i2p: #48 oversized-skip & control-line injection security preserved alongside live frame transport', async () => {
  const sam = createMockSamServer()
  const port = await sam.listen()
  const peerA = createI2pTransport({ host: '127.0.0.1', port, compat: COMPAT, difficulty: D })
  const peerB = createI2pTransport({ host: '127.0.0.1', port, compat: COMPAT, difficulty: D })

  try {
    await Promise.all([peerA.start(), peerB.start()])
    const got = []
    peerB.onFrame((buf) => got.push(buf))

    // Inject oversized datagram (2048 B) containing spoofed SAM control lines directly onto peerB's socket,
    // immediately followed by a legitimate NFK1 mesh frame!
    const spoofed = 'SESSION STATUS RESULT=I2P_ERROR\nNAMING REPLY RESULT=OK NAME=ME VALUE=BAD\n'
    const big = Buffer.from(spoofed + 'Z'.repeat(2048 - spoofed.length), 'utf8')
    assert.ok(big.length > MAX_DISCOVERY_BYTES && big.length <= MAX_SKIP_DATAGRAM_BYTES)

    const validPayload = Buffer.concat([I2P_FRAME_MAGIC, Buffer.from('survived-oversized-skip')])
    sam.pushRawTo(
      peerB.destination,
      Buffer.concat([
        Buffer.from(`DATAGRAM RECEIVED DESTINATION=${peerA.destination} SIZE=${big.length}\n`, 'utf8'),
        big,
        Buffer.from(`DATAGRAM RECEIVED DESTINATION=${peerA.destination} SIZE=${validPayload.length}\n`, 'utf8'),
        validPayload,
      ]),
    )

    const end = Date.now() + 1500
    while (got.length < 1 && Date.now() < end) await new Promise((r) => setTimeout(r, 15))

    assert.equal(peerB.stats().status, 'ready')
    assert.equal(peerB.stats().sessionReady, true)
    assert.ok(peerB.stats().rejected >= 1)
    assert.equal(got.length, 1)
    assert.equal(got[0].toString('utf8'), 'survived-oversized-skip')

    // Huge invalid SIZE (> MAX_SKIP_DATAGRAM_BYTES) or rawBuf overflow still kills SAM socket and marks unreachable!
    sam.pushRawTo(
      peerB.destination,
      Buffer.from(`DATAGRAM RECEIVED DESTINATION=${peerA.destination} SIZE=${MAX_SKIP_DATAGRAM_BYTES + 1}\n`, 'utf8'),
    )
    const end2 = Date.now() + 1500
    while (peerB.stats().status === 'ready' && Date.now() < end2) await new Promise((r) => setTimeout(r, 15))
    assert.equal(peerB.stats().status, 'unreachable')

    // Buffer overflow without newline on a fresh client also triggers unreachable.
    const peerC = createI2pDiscovery({ host: '127.0.0.1', port, compat: COMPAT, difficulty: D })
    await peerC.start()
    await new Promise((r) => setTimeout(r, 40))
    sam.pushRawTo(peerC.destination, Buffer.alloc(MAX_SAM_BUFFER_BYTES + 1, 0x41))
    const end3 = Date.now() + 1500
    while (peerC.stats().status === 'ready' && Date.now() < end3) await new Promise((r) => setTimeout(r, 15))
    assert.equal(peerC.stats().status, 'unreachable')
    peerC.stop()
  } finally {
    peerA.stop()
    peerB.stop()
    await sam.close()
  }
})
