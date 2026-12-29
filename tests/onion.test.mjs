import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import {
  MAX_CELL_BYTES,
  MAX_PAYLOAD_BYTES,
  createOnionKeypair,
  isValidOnionPublicKey,
  importOnionPublicKey,
  wrapLayers,
  peelLayer,
  encodeReturnCell,
  decodeReturnCell,
  createCircuitHandle,
  createCircuitRouter,
} from '../net/onion.mjs'

test('onion: keypair generation and public key validation', () => {
  const kp = createOnionKeypair()
  assert.equal(kp.publicKey.asymmetricKeyType, 'x25519')
  assert.equal(kp.privateKey.asymmetricKeyType, 'x25519')
  assert.match(kp.pubHex, /^[0-9a-f]{64}$/)
  assert.match(kp.pubBase64Url, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(isValidOnionPublicKey(kp.pubHex), true)
  assert.equal(isValidOnionPublicKey(kp.pubBase64Url), true)
  assert.equal(isValidOnionPublicKey(kp.publicKey), true)
  assert.equal(importOnionPublicKey(kp.pubHex).asymmetricKeyType, 'x25519')
  assert.equal(importOnionPublicKey(kp.pubBase64Url).asymmetricKeyType, 'x25519')

  // Reject all-zero low-order point, bad lengths, and non-canonical strings.
  for (const bad of [
    '0'.repeat(64),
    Buffer.alloc(32, 0),
    'A'.repeat(43),
    'abcd',
    'Z'.repeat(64),
    null,
    123,
    {},
  ]) {
    assert.equal(isValidOnionPublicKey(bad), false, `expected invalid key rejected: ${String(bad)}`)
    assert.throws(() => importOnionPublicKey(bad), TypeError)
  }
})

test('onion: 1-hop, 2-hop, and 3-hop wrapLayers / peelLayer roundtrip with intermediate opacity', () => {
  const hopsKeys = [createOnionKeypair(), createOnionKeypair(), createOnionKeypair()]
  const secretText = 'SECRET-GAMEPLAY-PACKET:x=123.45,z=-678.90,target=final-exit-peer'
  // Include all binary byte values 0x00..0xff alongside the secret marker.
  const allBytes = Buffer.from(Array.from({ length: 256 }, (_, i) => i))
  const payload = Buffer.concat([Buffer.from(secretText, 'utf8'), allBytes])

  // 1-hop (accepts base64url pubkey too)
  {
    const cid = randomBytes(8).toString('hex')
    const cell = wrapLayers([{ peerId: 'p1', pubHex: hopsKeys[0].pubBase64Url, next: null }], cid, payload)
    assert.ok(cell.length <= MAX_CELL_BYTES)
    const r = peelLayer(hopsKeys[0].privateKey, cell)
    assert.equal(r.ok, true)
    assert.equal(r.final, true)
    assert.equal(r.cid, cid)
    assert.equal(r.next, null)
    assert.deepEqual(r.payload, payload)
  }

  // 2-hop
  {
    const cid = randomBytes(8).toString('hex')
    const hop1Next = '93.184.216.34:41002'
    const finalNext = '45.33.32.156:41003'
    const hops = [
      { peerId: 'r1', pubHex: hopsKeys[0].pubHex, next: hop1Next },
      { peerId: 'r2', pubHex: hopsKeys[1].pubHex, next: finalNext },
    ]
    const cell = wrapLayers(hops, cid, payload)
    // Wire cell must not leak plaintext payload, cid, or any next hop address.
    assert.equal(cell.includes(Buffer.from(secretText)), false)
    assert.equal(cell.includes(Buffer.from(hop1Next)), false)
    assert.equal(cell.includes(Buffer.from(finalNext)), false)
    assert.equal(cell.includes(Buffer.from(cid)), false)

    const p1 = peelLayer(hopsKeys[0].privateKey, cell)
    assert.equal(p1.ok, true)
    assert.equal(p1.final, false)
    assert.equal(p1.cid, cid)
    assert.equal(p1.next, hop1Next)
    assert.ok(p1.payload.length < cell.length, 'peeling removes layer (no amplification)')
    // Hop 1 cannot read inner payload or final target!
    assert.equal(p1.payload.includes(Buffer.from(secretText)), false)
    assert.equal(p1.payload.includes(Buffer.from(finalNext)), false)
    assert.equal(peelLayer(hopsKeys[0].privateKey, p1.payload).ok, false)

    const p2 = peelLayer(hopsKeys[1].privateKey, p1.payload)
    assert.equal(p2.ok, true)
    assert.equal(p2.final, true)
    assert.equal(p2.cid, cid)
    assert.equal(p2.next, finalNext)
    assert.deepEqual(p2.payload, payload)
  }

  // 3-hop with distinct per-hop circuit IDs for maximum unlinkability
  {
    const hops = [
      { peerId: 'r1', pubHex: hopsKeys[0].pubHex, next: 'hop2.relay:41002', cid: 'hop1-cid-aa' },
      { peerId: 'r2', pubHex: hopsKeys[1].pubHex, next: 'hop3.exit:41003', cid: 'hop2-cid-bb' },
      { peerId: 'r3', pubHex: hopsKeys[2].pubHex, next: null, cid: 'hop3-cid-cc' },
    ]
    const cell = wrapLayers(hops, 'fallback-cid', payload)

    // Wrong key cannot peel outer layer.
    assert.equal(peelLayer(hopsKeys[1].privateKey, cell).ok, false)
    assert.equal(peelLayer(hopsKeys[2].privateKey, cell).ok, false)

    const p1 = peelLayer(hopsKeys[0].privateKey, cell)
    assert.equal(p1.ok, true)
    assert.equal(p1.final, false)
    assert.equal(p1.cid, 'hop1-cid-aa')
    assert.equal(p1.next, 'hop2.relay:41002')
    assert.equal(p1.payload.includes(Buffer.from('hop3.exit')), false)
    assert.equal(p1.payload.includes(Buffer.from('hop2-cid-bb')), false)
    assert.equal(p1.payload.includes(Buffer.from(secretText)), false)

    const p2 = peelLayer(hopsKeys[1].privateKey, p1.payload)
    assert.equal(p2.ok, true)
    assert.equal(p2.final, false)
    assert.equal(p2.cid, 'hop2-cid-bb')
    assert.equal(p2.next, 'hop3.exit:41003')
    assert.equal(p2.payload.includes(Buffer.from('hop3-cid-cc')), false)
    assert.equal(p2.payload.includes(Buffer.from(secretText)), false)

    const p3 = peelLayer(hopsKeys[2].privateKey, p2.payload)
    assert.equal(p3.ok, true)
    assert.equal(p3.final, true)
    assert.equal(p3.cid, 'hop3-cid-cc')
    assert.equal(p3.next, null)
    assert.deepEqual(p3.payload, payload)
  }

  // Reject 0 hops or > 3 hops and oversized payload.
  assert.throws(() => wrapLayers([], 'c1', payload), RangeError)
  assert.throws(
    () =>
      wrapLayers(
        Array.from({ length: 4 }, () => ({ peerId: 'x', pubHex: hopsKeys[0].pubHex, next: null })),
        'c1',
        payload,
      ),
    RangeError,
  )
  assert.throws(
    () => wrapLayers([{ peerId: 'x', pubHex: hopsKeys[0].pubHex, next: null }], 'c1', Buffer.alloc(MAX_PAYLOAD_BYTES + 1)),
    RangeError,
  )
})

test('onion: tamper rejection, oversized rejection, and sliding nonce replay window', () => {
  const hop = createOnionKeypair()
  const cid = randomBytes(8).toString('hex')
  const hops = [{ peerId: 'r1', pubHex: hop.pubHex, next: null }]
  const original = wrapLayers(hops, cid, Buffer.from('hello-world'), { seq: 10n })

  // Tampering with header, ephemPub, seq, ciphertext, or auth tag MUST fail without polluting replay state.
  for (const idx of [0, 1, 2, 5, 36, 44, original.length - 1, original.length - 10]) {
    const mutated = Buffer.from(original)
    mutated[idx] ^= 0x01
    const res = peelLayer(hop.privateKey, mutated)
    assert.equal(res.ok, false, `mutation at byte ${idx} must be rejected`)
  }

  // Oversized cell rejected immediately.
  assert.equal(peelLayer(hop.privateKey, Buffer.alloc(MAX_CELL_BYTES + 1)).reason, 'invalid-size')
  assert.equal(peelLayer(hop.privateKey, Buffer.alloc(10)).reason, 'invalid-size')

  // Authentic original cell still succeeds because forged packets did not advance replay window!
  const ok1 = peelLayer(hop.privateKey, original)
  assert.equal(ok1.ok, true)
  assert.equal(ok1.payload.toString('utf8'), 'hello-world')

  // Replaying exact same cell fails.
  const rep = peelLayer(hop.privateKey, original)
  assert.equal(rep.ok, false)
  assert.equal(rep.reason, 'replay')

  // Out-of-order within window succeeds, duplicates fail.
  const c5 = wrapLayers(hops, cid, Buffer.from('m5'), { seq: 5n })
  const c20 = wrapLayers(hops, cid, Buffer.from('m20'), { seq: 20n })
  const c15 = wrapLayers(hops, cid, Buffer.from('m15'), { seq: 15n })
  assert.equal(peelLayer(hop.privateKey, c5).ok, true)
  assert.equal(peelLayer(hop.privateKey, c20).ok, true)
  assert.equal(peelLayer(hop.privateKey, c15).ok, true)
  assert.equal(peelLayer(hop.privateKey, c5).reason, 'replay')
  assert.equal(peelLayer(hop.privateKey, c15).reason, 'replay')

  // Large forward jump resets sliding window safely without OOM; stale seq behind window is rejected.
  const cJump = wrapLayers(hops, cid, Buffer.from('jump'), { seq: 10_000_000n })
  assert.equal(peelLayer(hop.privateKey, cJump).ok, true)
  const cStale = wrapLayers(hops, cid, Buffer.from('stale'), { seq: 10_000_000n - 1024n })
  assert.equal(peelLayer(hop.privateKey, cStale).reason, 'replay')
  const cEdge = wrapLayers(hops, cid, Buffer.from('edge'), { seq: 10_000_000n - 1023n })
  assert.equal(peelLayer(hop.privateKey, cEdge).ok, true)
})

test('onion: createCircuitRouter handles 3-hop forward & return cells (standard and AEAD-layered)', () => {
  let t = 1_000_000
  const k1 = createOnionKeypair()
  const k2 = createOnionKeypair()
  const k3 = createOnionKeypair()
  const r1 = createCircuitRouter({ privateKey: k1.privateKey, now: () => t })
  const r2 = createCircuitRouter({ privateKey: k2.privateKey, now: () => t })
  const r3 = createCircuitRouter({ privateKey: k3.privateKey, now: () => t })

  const cid = randomBytes(8).toString('hex')
  const hops = [
    { peerId: 'r1', pubHex: k1.pubHex, next: 'udp:hop2' },
    { peerId: 'r2', pubHex: k2.pubHex, next: 'udp:hop3' },
    { peerId: 'r3', pubHex: k3.pubHex, next: 'udp:targetB' },
  ]
  const handle = createCircuitHandle(hops, cid)

  // Forward pass through all 3 routers.
  const fwdMsg = Buffer.from('forward-car-state-1')
  const cell0 = handle.wrapForward(fwdMsg)
  const f1 = r1.handleCell(cell0, 'udp:clientA')
  assert.equal(f1.ok, true)
  assert.equal(f1.direction, 'forward')
  assert.equal(f1.final, false)
  assert.equal(f1.next, 'udp:hop2')

  const f2 = r2.handleCell(f1.payload, 'udp:hop1')
  assert.equal(f2.ok, true)
  assert.equal(f2.final, false)
  assert.equal(f2.next, 'udp:hop3')

  const f3 = r3.handleCell(f2.payload, 'udp:hop2')
  assert.equal(f3.ok, true)
  assert.equal(f3.final, true)
  assert.equal(f3.next, 'udp:targetB')
  assert.deepEqual(f3.payload, fwdMsg)

  // Hijack attempt on forward path from wrong source is rejected.
  const cell1 = handle.wrapForward(Buffer.from('forward-2'))
  assert.equal(r1.handleCell(cell1, 'udp:attacker').reason, 'unexpected-source')
  // Authentic clientA still succeeds.
  assert.equal(r1.handleCell(cell1, 'udp:clientA').ok, true)

  // Standard return pass (e.g. carrying E2E-encrypted session.mjs frame): targetB -> r3 -> r2 -> r1 -> clientA.
  const reply1 = Buffer.from('e2e-sealed-return-frame')
  const retCell = encodeReturnCell(cid, reply1)
  // Return from wrong source rejected!
  assert.equal(r3.handleCell(retCell, 'udp:stranger').reason, 'unexpected-source')

  const b3 = r3.handleCell(retCell, 'udp:targetB')
  assert.equal(b3.ok, true)
  assert.equal(b3.direction, 'return')
  assert.equal(b3.next, 'udp:hop2')

  const b2 = r2.handleCell(b3.cell, 'udp:hop3')
  assert.equal(b2.ok, true)
  assert.equal(b2.next, 'udp:hop1')

  const b1 = r1.handleCell(b2.cell, 'udp:hop2')
  assert.equal(b1.ok, true)
  assert.equal(b1.next, 'udp:clientA')
  assert.deepEqual(decodeReturnCell(b1.cell).payload, reply1)
  assert.deepEqual(handle.peelReturn(b1.cell).payload, reply1)

  // Replaying return cell is rejected!
  assert.equal(r3.handleCell(retCell, 'udp:targetB').reason, 'replay')

  // Layered AEAD return pass: every relay encrypts with its circuit returnKey, so intermediate relays cannot read reply.
  const secretReply = Buffer.from('top-secret-return-state-from-targetB')
  const layeredRet = encodeReturnCell(cid, secretReply, { layered: true })
  const lb3 = r3.handleCell(layeredRet, 'udp:targetB')
  assert.equal(lb3.ok, true)
  assert.equal(lb3.cell.includes(secretReply), false, 'r3 encrypted return layer')
  const lb2 = r2.handleCell(lb3.cell, 'udp:hop3')
  assert.equal(lb2.ok, true)
  assert.equal(lb2.cell.includes(secretReply), false, 'r2 encrypted return layer')
  const lb1 = r1.handleCell(lb2.cell, 'udp:hop2')
  assert.equal(lb1.ok, true)
  assert.equal(lb1.cell.includes(secretReply), false, 'r1 encrypted return layer')

  const opened = handle.peelReturn(lb1.cell)
  assert.equal(opened.ok, true)
  assert.deepEqual(opened.payload, secretReply)
  // Replaying at client fails too.
  assert.equal(handle.peelReturn(lb1.cell).reason, 'replay')
})

test('onion: createCircuitRouter enforces maxCircuits, idleMs pruning, and rate/burst DoS caps', () => {
  let t = 5_000_000
  const kp = createOnionKeypair()
  const router = createCircuitRouter({
    privateKey: kp.privateKey,
    maxCircuits: 3,
    idleMs: 10_000,
    ratePerSec: 10,
    burst: 5,
    now: () => t,
  })
  const hop = [{ peerId: 'r1', pubHex: kp.pubHex, next: 'udp:dest' }]

  // Fill up to maxCircuits (3).
  for (let i = 1; i <= 3; i++) {
    const res = router.handleForward(wrapLayers(hop, `circ-${i}`, Buffer.from('ok')), `udp:src-${i}`)
    assert.equal(res.ok, true)
  }
  assert.equal(router.size, 3)

  // 4th circuit rejected with max-circuits!
  const c4 = router.handleForward(wrapLayers(hop, 'circ-4', Buffer.from('blocked')), 'udp:src-4')
  assert.equal(c4.ok, false)
  assert.equal(c4.reason, 'max-circuits')

  // Rate limit on circ-1: already consumed 1 of burst 5 -> 4 more succeed, 6th is rate-limited.
  for (let j = 0; j < 4; j++) {
    const ok = router.handleForward(wrapLayers(hop, 'circ-1', Buffer.from('pkt-' + j)), 'udp:src-1')
    assert.equal(ok.ok, true, `burst packet ${j} should succeed`)
  }
  const limited = router.handleForward(wrapLayers(hop, 'circ-1', Buffer.from('too-fast')), 'udp:src-1')
  assert.equal(limited.ok, false)
  assert.equal(limited.reason, 'rate-limited')

  // Advance clock by 200ms -> 2 tokens refilled (10/sec * 0.2s = 2).
  t += 200
  assert.equal(router.handleForward(wrapLayers(hop, 'circ-1', Buffer.from('refilled-1')), 'udp:src-1').ok, true)
  assert.equal(router.handleForward(wrapLayers(hop, 'circ-1', Buffer.from('refilled-2')), 'udp:src-1').ok, true)
  assert.equal(router.handleForward(wrapLayers(hop, 'circ-1', Buffer.from('refilled-3')), 'udp:src-1').reason, 'rate-limited')

  // Advance clock past idleMs (10s) -> circ-2 and circ-3 expire, circ-1 also expires -> pruned!
  t += 15_000
  assert.equal(router.prune(), 3)
  assert.equal(router.size, 0)
  assert.equal(router.stats().pruned, 3)

  // Now circ-4 succeeds!
  const c4After = router.handleForward(wrapLayers(hop, 'circ-4', Buffer.from('now-ok')), 'udp:src-4')
  assert.equal(c4After.ok, true)
  assert.equal(router.size, 1)

  // Replaying an already-processed cell from a pruned circuit is STILL rejected!
  const oldCell = wrapLayers(hop, 'circ-replay-test', Buffer.from('once'), { seq: 77n })
  assert.equal(router.handleForward(oldCell, 'udp:src-r').ok, true)
  t += 15_000
  router.prune()
  assert.equal(router.handleForward(oldCell, 'udp:src-r').reason, 'replay')
})
