// Encrypted, mutually authenticated sessions between two players, over UDP. Pure functions on packets;
// mesh.mjs moves them. The handshake is three packets and hybrid post-quantum, like the direct race's
// TLS (X25519MLKEM768): both an X25519 exchange and an ML-KEM-768 encapsulation feed the keys, so
// breaking one of them is not enough.
//
//   HELLO    initiator: index, time, random, X25519 key, ML-KEM-768 key, Ed25519 id key, proof of work
//   WELCOME  responder: both indexes, X25519 key, ML-KEM ciphertext, id key, work, signature over both
//   CONFIRM  initiator: signature over the whole transcript, plus an empty AEAD frame proving the keys
//   DATA     receiver index, 64-bit counter, ChaCha20-Poly1305 ciphertext; the header is authenticated
//
// What this buys:
//   - secrecy and forward secrecy (fresh ephemeral keys every session, hybrid with ML-KEM);
//   - authentication: each side signs the transcript with its long-term Ed25519 key, and `expect` pins
//     the responder to the id in its signed record, so nobody can sit in the middle;
//   - integrity and replay protection: every frame is AEAD-sealed under a per-direction key, with a
//     sliding 1024-frame replay window; a HELLO older than 2 minutes or seen before is refused;
//   - no amplification: a WELCOME is shorter than the HELLO that asked for it;
//   - limits: a session ends after 2^40 frames or 30 minutes and is made afresh.
import { createCipheriv, createDecipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, encapsulate, decapsulate } from 'node:crypto'
import { sign, verify, powOk } from './identity.mjs'

export const MAGIC = 0x4e, VERSION = 1
export const TYPE = { HELLO: 1, WELCOME: 2, CONFIRM: 3, DATA: 4 }
export const LIFETIME = 30 * 60e3
const SKEW = 120e3, KEM = 1206, CT = 1088, WINDOW = 1024n, MAX_CTR = 2n ** 40n
const HELLO_LEN = 3 + 4 + 8 + 16 + 32 + KEM + 32 + 8
const WELCOME_BODY = 3 + 4 + 4 + 32 + CT + 32 + 8
const head = (type) => Buffer.from([MAGIC, VERSION, type])
const sha = (...parts) => { const h = createHash('sha256'); for (const p of parts) h.update(p); return h.digest() }
const xPub = (key) => Buffer.from(key.export({ format: 'jwk' }).x, 'base64url')
const xImport = (raw) => createPublicKey({ key: { kty: 'OKP', crv: 'X25519', x: raw.toString('base64url') }, format: 'jwk' })
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }

export const typeOf = (p) => (Buffer.isBuffer(p) && p.length >= 7 && p[0] === MAGIC && p[1] === VERSION ? p[2] : 0)
// The local index a packet is addressed to (WELCOME: initiator's, CONFIRM and DATA: the receiver's).
export function indexOf(p) { const t = typeOf(p); return t === TYPE.WELCOME || t === TYPE.CONFIRM || t === TYPE.DATA ? p.readUInt32BE(3) : null }

function seal(key, ctr, aad, payload) {
  const nonce = Buffer.alloc(12)
  nonce.writeBigUInt64BE(ctr, 4)
  const c = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 })
  c.setAAD(aad, { plaintextLength: payload.length })
  return Buffer.concat([c.update(payload), c.final(), c.getAuthTag()])
}
function unseal(key, ctr, aad, box) {
  if (box.length < 16) return null
  const nonce = Buffer.alloc(12)
  nonce.writeBigUInt64BE(ctr, 4)
  try {
    const d = createDecipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 })
    d.setAAD(aad, { plaintextLength: box.length - 16 })
    d.setAuthTag(box.subarray(box.length - 16))
    return Buffer.concat([d.update(box.subarray(0, box.length - 16)), d.final()])
  } catch { return null }
}
function derive(x, kem, transcript) {
  if (x.every((b) => b === 0)) throw new Error('bad X25519 share')
  const k = Buffer.from(hkdfSync('sha256', Buffer.concat([x, kem]), transcript, 'nfk-mesh-1 keys', 64))
  return { i2r: k.subarray(0, 32), r2i: k.subarray(32, 64) }
}

function makeSession({ me, peer, local, remote, send, recv, initiator, now }) {
  let ctr = initiator ? 1n : 0n, top = initiator ? -1n : 0n, mask = initiator ? 0n : 1n // responder already saw counter 0
  const born = now()
  return {
    peer: peer.toString('hex'), pub: Buffer.from(peer), local, remote, initiator,
    get expired() { return ctr >= MAX_CTR || now() - born > LIFETIME },
    seal(payload) {
      if (this.expired) throw new Error('session expired')
      const h = Buffer.concat([head(TYPE.DATA), u32(remote), Buffer.alloc(8)])
      h.writeBigUInt64BE(ctr, 7)
      const box = seal(send, ctr++, h, Buffer.from(payload))
      return Buffer.concat([h, box])
    },
    open(p) {
      if (typeOf(p) !== TYPE.DATA || p.length < 15 + 16 || p.readUInt32BE(3) !== local) return null
      const c = p.readBigUInt64BE(7)
      if (c >= MAX_CTR || (top >= 0n && c + WINDOW <= top) || (c <= top && (mask >> (top - c)) & 1n)) return null
      const out = unseal(recv, c, p.subarray(0, 15), p.subarray(15))
      if (!out) return null
      // A jump of a whole window or more starts the mask afresh: shifting a BigInt by a peer-chosen
      // amount (2^30) would stall the process and allocate hundreds of megabytes.
      if (c > top) { mask = top < 0n || c - top >= WINDOW ? 1n : ((mask << (c - top)) | 1n) & ((1n << WINDOW) - 1n); top = c } else mask |= 1n << (top - c)
      return out
    },
  }
}

// Initiator, step 1.
export function hello(me, { index = randomBytes(4).readUInt32BE(), now = Date.now } = {}) {
  const x = generateKeyPairSync('x25519'), k = generateKeyPairSync('ml-kem-768')
  const kemPub = k.publicKey.export({ format: 'der', type: 'spki' })
  if (kemPub.length !== KEM) throw new Error('unexpected ML-KEM key size')
  const t = Buffer.alloc(8)
  t.writeBigUInt64BE(BigInt(now()))
  const packet = Buffer.concat([head(TYPE.HELLO), u32(index), t, randomBytes(16), xPub(x.publicKey), kemPub, me.pub, me.pow])
  return { packet, state: { me, index, x, k, packet, now } }
}

// Responder, step 2. `seen` remembers recent HELLO randoms (a Map rand -> time) to refuse replays.
export function welcome(me, p, { index = randomBytes(4).readUInt32BE(), now = Date.now, seen = new Map(), difficulty } = {}) {
  if (typeOf(p) !== TYPE.HELLO || p.length !== HELLO_LEN) return null
  const iI = p.readUInt32BE(3), t = Number(p.readBigUInt64BE(7)), rand = p.subarray(15, 31).toString('hex')
  if (Math.abs(now() - t) > SKEW || seen.has(rand)) return null
  const exI = p.subarray(31, 63), kemI = p.subarray(63, 63 + KEM), idI = p.subarray(63 + KEM, 95 + KEM), powI = p.subarray(95 + KEM, 103 + KEM)
  if (!powOk(Buffer.from(idI), Buffer.from(powI), difficulty) || idI.equals(me.pub)) return null
  let kemKey, xr, share, enc
  try {
    kemKey = createPublicKey({ key: Buffer.from(kemI), format: 'der', type: 'spki' })
    if (kemKey.asymmetricKeyType !== 'ml-kem-768') return null
    xr = generateKeyPairSync('x25519')
    share = diffieHellman({ privateKey: xr.privateKey, publicKey: xImport(Buffer.from(exI)) })
    enc = encapsulate(kemKey)
  } catch { return null }
  for (const [r, at] of seen) if (now() - at > SKEW * 2) seen.delete(r)
  if (seen.size < 50000) seen.set(rand, now())
  const body = Buffer.concat([head(TYPE.WELCOME), u32(iI), u32(index), xPub(xr.publicKey), enc.ciphertext, me.pub, me.pow])
  const transcript = sha(p, body)
  let keys
  try { keys = derive(share, enc.sharedKey, transcript) } catch { return null }
  const sig = sign(me, sha(Buffer.from('nfk-welcome'), transcript))
  return { packet: Buffer.concat([body, sig]), pending: { me, peer: Buffer.from(idI), local: index, remote: iI, keys, transcript, sig, now } }
}

// Initiator, step 3: check the WELCOME, answer with CONFIRM, and the session is ready.
// `expect` (a 32-byte id) pins who must answer: the id in the record we dialled.
export function finish(state, p, { expect = null, difficulty } = {}) {
  if (typeOf(p) !== TYPE.WELCOME || p.length !== WELCOME_BODY + 64 || p.readUInt32BE(3) !== state.index) return null
  const body = p.subarray(0, WELCOME_BODY), sig = p.subarray(WELCOME_BODY)
  const iR = p.readUInt32BE(7), exR = p.subarray(11, 43), ct = p.subarray(43, 43 + CT), idR = Buffer.from(p.subarray(43 + CT, 75 + CT)), powR = Buffer.from(p.subarray(75 + CT, 83 + CT))
  if (expect && !idR.equals(expect)) return null
  if (!powOk(idR, powR, difficulty) || idR.equals(state.me.pub)) return null
  const transcript = sha(state.packet, body)
  if (!verify(idR, sha(Buffer.from('nfk-welcome'), transcript), Buffer.from(sig))) return null
  let keys
  try {
    const share = diffieHellman({ privateKey: state.x.privateKey, publicKey: xImport(Buffer.from(exR)) })
    keys = derive(share, decapsulate(state.k.privateKey, Buffer.from(ct)), transcript)
  } catch { return null }
  const proof = sign(state.me, sha(Buffer.from('nfk-confirm'), transcript, sig))
  const h = Buffer.concat([head(TYPE.CONFIRM), u32(iR)])
  const ack = seal(keys.i2r, 0n, Buffer.concat([h, proof]), Buffer.alloc(0))
  const session = makeSession({ me: state.me, peer: idR, local: state.index, remote: iR, send: keys.i2r, recv: keys.r2i, initiator: true, now: state.now })
  return { packet: Buffer.concat([h, proof, ack]), session }
}

// Responder, step 4.
export function confirm(pending, p) {
  if (typeOf(p) !== TYPE.CONFIRM || p.length !== 7 + 64 + 16 || p.readUInt32BE(3) !== pending.local) return null
  const proof = p.subarray(7, 71)
  if (!verify(pending.peer, sha(Buffer.from('nfk-confirm'), pending.transcript, pending.sig), Buffer.from(proof))) return null
  if (!unseal(pending.keys.i2r, 0n, p.subarray(0, 71), p.subarray(71))) return null
  return makeSession({ me: pending.me, peer: pending.peer, local: pending.local, remote: pending.remote, send: pending.keys.r2i, recv: pending.keys.i2r, initiator: false, now: pending.now })
}
