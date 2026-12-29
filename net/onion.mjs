// Layered multi-hop encrypted onion circuits using Node's built-in node:crypto
// (X25519 + HKDF-SHA256 + ChaCha20-Poly1305) — zero external dependencies.
//
// Each relay hop receives an onion cell and can ONLY decrypt its own routing header
// ({ cid, next, final }) and sees opaque ciphertext for inner hops, preventing any single
// relay from knowing both source and destination or reading gameplay packets.
//
//   const kp = createOnionKeypair()
//   const cell = wrapLayers([{ peerId, pubHex, next }], cid, payloadBuf)
//   const peeled = peelLayer(kp.privateKey, cell)
//   const router = createCircuitRouter({ privateKey: kp.privateKey })
import {
  createCipheriv,
  createDecipheriv,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from 'node:crypto'

export const ONION_MAGIC = 0x4f // 'O'
export const ONION_VERSION = 1
export const CELL_FORWARD = 0x00
export const CELL_RETURN = 0x01
export const CELL_RETURN_AEAD = 0x02

export const MAX_HOPS = 3
export const MAX_CELL_BYTES = 2048
export const MAX_PAYLOAD_BYTES = 1536
export const REPLAY_WINDOW = 1024

const MAX_SEQ = 2n ** 48n
const FWD_HDR_LEN = 3 + 32 + 8 // magic(1) + ver(1) + flags(1) + ephemPub(32) + seq(8)
const TAG_LEN = 16
const RET_NONCE_LEN = 12
const MAX_CID_BYTES = 64
const MAX_NEXT_BYTES = 255
const MAX_REPLAY_CIRCUITS = 512
const MAX_SEQ_TRACKED = 4096

const HEX64 = /^[0-9a-f]{64}$/
const B64U43 = /^[A-Za-z0-9_-]{43}$/
const CTRL_RE = /[\x00-\x1f\x7f]/
const INFO_PREFIX = Buffer.from('nfk-onion-v1|', 'utf8')
const RET_INFO_PREFIX = Buffer.from('nfk-onion-ret-v1|', 'utf8')

// Per-privateKey sliding replay state & cached raw public key (GC-safe via WeakMap).
const keyReplayState = new WeakMap()
const keyPubRawCache = new WeakMap()
// Monotonic sequence counters per circuitId for stateless wrapLayers() / encodeReturnCell() calls.
const circuitSeqCounters = new Map()
const returnSeqCounters = new Map()

function recipientPubRawFor(privateKey) {
  let raw = keyPubRawCache.get(privateKey)
  if (!raw) {
    raw = rawX25519Pub(createPublicKey(privateKey))
    keyPubRawCache.set(privateKey, raw)
  }
  return raw
}

function nextCounter(map, key) {
  let cur = map.get(key)
  if (cur === undefined) {
    if (map.size >= MAX_SEQ_TRACKED) map.delete(map.keys().next().value)
    cur = 1n
  } else {
    cur += 1n
  }
  if (cur >= MAX_SEQ) throw new RangeError('onion: circuit sequence exhausted')
  map.set(key, cur)
  return cur
}

function rawX25519Pub(keyObj) {
  if (!keyObj || keyObj.asymmetricKeyType !== 'x25519') {
    throw new TypeError('onion: expected X25519 key')
  }
  const raw = Buffer.from(keyObj.export({ format: 'jwk' }).x, 'base64url')
  if (raw.length !== 32 || raw.every((b) => b === 0)) {
    throw new TypeError('onion: invalid X25519 public key')
  }
  return raw
}

function decodePubRaw(pub) {
  if (!pub) return null
  if (typeof pub === 'object' && typeof pub.export === 'function') {
    try { return rawX25519Pub(pub) } catch { return null }
  }
  let buf = null
  if (Buffer.isBuffer(pub) || pub instanceof Uint8Array) {
    buf = Buffer.from(pub)
  } else if (typeof pub === 'string') {
    if (HEX64.test(pub)) {
      buf = Buffer.from(pub, 'hex')
    } else if (B64U43.test(pub)) {
      buf = Buffer.from(pub, 'base64url')
      if (buf.length !== 32 || buf.toString('base64url') !== pub) return null
    }
  }
  if (!buf || buf.length !== 32 || buf.every((b) => b === 0)) return null
  return buf
}

export function isValidOnionPublicKey(pub) {
  return decodePubRaw(pub) !== null
}

export function importOnionPublicKey(pub) {
  const raw = decodePubRaw(pub)
  if (!raw) throw new TypeError('onion: invalid X25519 public key')
  return createPublicKey({
    key: { kty: 'OKP', crv: 'X25519', x: raw.toString('base64url') },
    format: 'jwk',
  })
}

export function createOnionKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync('x25519')
  const pubRaw = rawX25519Pub(publicKey)
  return {
    publicKey,
    privateKey,
    pubHex: pubRaw.toString('hex'),
    pubBase64Url: pubRaw.toString('base64url'),
  }
}

function normalizeCircuitId(cid) {
  let str
  if (Buffer.isBuffer(cid) || cid instanceof Uint8Array) {
    if (cid.length === 0 || cid.length > 32) throw new TypeError('onion: invalid circuitId length')
    str = Buffer.from(cid).toString('hex')
  } else if (typeof cid === 'string') {
    str = cid
  } else {
    throw new TypeError('onion: circuitId must be a string or Buffer')
  }
  const buf = Buffer.from(str, 'utf8')
  if (buf.length === 0 || buf.length > MAX_CID_BYTES || CTRL_RE.test(str)) {
    throw new TypeError('onion: invalid circuitId')
  }
  return { str, buf }
}

function normalizeNext(next) {
  if (next === null || next === undefined || next === '') return { str: null, buf: Buffer.alloc(0) }
  if (typeof next !== 'string' || CTRL_RE.test(next)) {
    throw new TypeError('onion: invalid hop next target')
  }
  const buf = Buffer.from(next, 'utf8')
  if (buf.length > MAX_NEXT_BYTES) throw new RangeError('onion: hop next target too long')
  return { str: next, buf }
}

function normalizeSeq(seq) {
  if (typeof seq === 'bigint') {
    if (seq < 0n || seq >= MAX_SEQ) throw new RangeError('onion: seq out of range')
    return seq
  }
  if (Number.isSafeInteger(seq) && seq >= 0) {
    const b = BigInt(seq)
    if (b >= MAX_SEQ) throw new RangeError('onion: seq out of range')
    return b
  }
  throw new TypeError('onion: seq must be a non-negative integer or bigint')
}

function deriveLayerMaterial(sharedSecret, ephemPubRaw, recipientPubRaw) {
  if (!Buffer.isBuffer(sharedSecret) || sharedSecret.length !== 32 || sharedSecret.every((b) => b === 0)) {
    throw new Error('onion: invalid X25519 shared secret')
  }
  const info = Buffer.concat([INFO_PREFIX, ephemPubRaw, recipientPubRaw])
  const okm = Buffer.from(hkdfSync('sha256', sharedSecret, Buffer.alloc(0), info, 32 + 4 + 32))
  return {
    aeadKey: okm.subarray(0, 32),
    noncePrefix: okm.subarray(32, 36),
    returnKey: okm.subarray(36, 68),
  }
}

function aeadSeal(key, nonce, aad, plaintext) {
  const cipher = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: TAG_LEN })
  cipher.setAAD(aad, { plaintextLength: plaintext.length })
  return Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()])
}

function aeadOpen(key, nonce, aad, box) {
  if (box.length < TAG_LEN) return null
  try {
    const decipher = createDecipheriv('chacha20-poly1305', key, nonce, { authTagLength: TAG_LEN })
    decipher.setAAD(aad, { plaintextLength: box.length - TAG_LEN })
    decipher.setAuthTag(box.subarray(box.length - TAG_LEN))
    return Buffer.concat([decipher.update(box.subarray(0, box.length - TAG_LEN)), decipher.final()])
  } catch {
    return null
  }
}

export function createReplayWindow(windowSize = REPLAY_WINDOW) {
  const size = BigInt(Number.isInteger(windowSize) && windowSize >= 64 && windowSize <= 8192 ? windowSize : REPLAY_WINDOW)
  const maskBits = (1n << size) - 1n
  let top = -1n
  let mask = 0n

  function has(seq) {
    const c = typeof seq === 'bigint' ? seq : BigInt(seq)
    if (c < 0n || c >= MAX_SEQ) return true
    if (top >= 0n && c + size <= top) return true
    if (c <= top && ((mask >> (top - c)) & 1n) === 1n) return true
    return false
  }

  function checkAndMark(seq) {
    const c = typeof seq === 'bigint' ? seq : BigInt(seq)
    if (c < 0n || c >= MAX_SEQ) return false
    if (top >= 0n && c + size <= top) return false
    if (c <= top && ((mask >> (top - c)) & 1n) === 1n) return false
    if (c > top) {
      // Avoid allocating giant BigInts on large forward jumps.
      mask = top < 0n || c - top >= size ? 1n : ((mask << (c - top)) | 1n) & maskBits
      top = c
    } else {
      mask |= 1n << (top - c)
    }
    return true
  }

  function reset() {
    top = -1n
    mask = 0n
  }

  return { has, checkAndMark, reset }
}

function getReplayWindow(store, cid) {
  let win = store.get(cid)
  if (!win) {
    if (store.size >= MAX_REPLAY_CIRCUITS) store.delete(store.keys().next().value)
    win = createReplayWindow(REPLAY_WINDOW)
    store.set(cid, win)
  } else {
    // Refresh LRU position.
    store.delete(cid)
    store.set(cid, win)
  }
  return win
}

function getKeyReplayStore(privateKey) {
  let store = keyReplayState.get(privateKey)
  if (!store) {
    store = new Map()
    keyReplayState.set(privateKey, store)
  }
  return store
}

function wrapLayersInternal(hops, circuitId, payloadBuf, opts = {}) {
  if (!Array.isArray(hops) || hops.length < 1 || hops.length > MAX_HOPS) {
    throw new RangeError(`onion: hops must contain 1 to ${MAX_HOPS} entries`)
  }
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : payloadBuf instanceof Uint8Array ? Buffer.from(payloadBuf) : null
  if (!payload) throw new TypeError('onion: payloadBuf must be a Buffer or Uint8Array')
  const maxPayload = Number.isInteger(opts.maxPayloadBytes) && opts.maxPayloadBytes > 0 ? opts.maxPayloadBytes : MAX_PAYLOAD_BYTES
  if (payload.length > maxPayload) throw new RangeError('onion: payload exceeds maximum size')

  const defaultCid = normalizeCircuitId(circuitId)
  const seq = opts.seq !== undefined ? normalizeSeq(opts.seq) : nextCounter(circuitSeqCounters, defaultCid.str)
  const seqBuf = Buffer.alloc(8)
  seqBuf.writeBigUInt64BE(seq, 0)

  const parsedHops = hops.map((hop, idx) => {
    if (!hop || typeof hop !== 'object' || Array.isArray(hop)) {
      throw new TypeError(`onion: hop[${idx}] must be an object`)
    }
    const pubInput = hop.pubHex ?? hop.pub ?? hop.publicKey
    const recipientPubRaw = decodePubRaw(pubInput)
    if (!recipientPubRaw) throw new TypeError(`onion: hop[${idx}] has invalid X25519 public key`)
    const recipientPub = createPublicKey({
      key: { kty: 'OKP', crv: 'X25519', x: recipientPubRaw.toString('base64url') },
      format: 'jwk',
    })
    const cid = hop.cid !== undefined ? normalizeCircuitId(hop.cid) : defaultCid
    const next = normalizeNext(hop.next)
    return { recipientPubRaw, recipientPub, cid, next, final: idx === hops.length - 1 }
  })

  let current = payload
  const returnKeys = new Array(parsedHops.length)

  // Wrap innermost hop first so hop[0] is the outermost layer.
  for (let i = parsedHops.length - 1; i >= 0; i--) {
    const h = parsedHops[i]
    const ephem = generateKeyPairSync('x25519')
    const ephemPubRaw = rawX25519Pub(ephem.publicKey)
    const shared = diffieHellman({ privateKey: ephem.privateKey, publicKey: h.recipientPub })
    const { aeadKey, noncePrefix, returnKey } = deriveLayerMaterial(shared, ephemPubRaw, h.recipientPubRaw)
    returnKeys[i] = returnKey

    const outerHdr = Buffer.alloc(FWD_HDR_LEN)
    outerHdr[0] = ONION_MAGIC
    outerHdr[1] = ONION_VERSION
    outerHdr[2] = CELL_FORWARD
    ephemPubRaw.copy(outerHdr, 3)
    seqBuf.copy(outerHdr, 35)

    const innerHdr = Buffer.alloc(3 + h.cid.buf.length + h.next.buf.length)
    innerHdr[0] = h.final ? 1 : 0
    innerHdr[1] = h.cid.buf.length
    h.cid.buf.copy(innerHdr, 2)
    innerHdr[2 + h.cid.buf.length] = h.next.buf.length
    h.next.buf.copy(innerHdr, 3 + h.cid.buf.length)

    const plaintext = Buffer.concat([innerHdr, current])
    const nonce = Buffer.concat([noncePrefix, seqBuf])
    const box = aeadSeal(aeadKey, nonce, outerHdr, plaintext)
    current = Buffer.concat([outerHdr, box])
  }

  const maxCell = Number.isInteger(opts.maxCellBytes) && opts.maxCellBytes > 0 ? opts.maxCellBytes : MAX_CELL_BYTES
  if (current.length > maxCell) {
    throw new RangeError(`onion: wrapped cell exceeds maxCellBytes (${current.length} > ${maxCell})`)
  }
  return { cell: current, seq, cid: defaultCid.str, returnKeys }
}

export function wrapLayers(hops, circuitId, payloadBuf, opts = {}) {
  return wrapLayersInternal(hops, circuitId, payloadBuf, opts).cell
}

export function peelLayer(privateKey, cellBuf, opts = {}) {
  try {
    if (!privateKey || privateKey.asymmetricKeyType !== 'x25519') {
      return { ok: false, reason: 'invalid-key' }
    }
    const cell = Buffer.isBuffer(cellBuf) ? cellBuf : cellBuf instanceof Uint8Array ? Buffer.from(cellBuf) : null
    const maxCell = Number.isInteger(opts.maxCellBytes) && opts.maxCellBytes > 0 ? opts.maxCellBytes : MAX_CELL_BYTES
    if (!cell || cell.length < FWD_HDR_LEN + TAG_LEN + 4 || cell.length > maxCell) {
      return { ok: false, reason: 'invalid-size' }
    }
    if (cell[0] !== ONION_MAGIC || cell[1] !== ONION_VERSION || cell[2] !== CELL_FORWARD) {
      return { ok: false, reason: 'invalid-header' }
    }

    const ephemPubRaw = cell.subarray(3, 35)
    if (ephemPubRaw.every((b) => b === 0)) return { ok: false, reason: 'invalid-ephemeral-key' }
    const seqBuf = cell.subarray(35, 43)
    const seq = seqBuf.readBigUInt64BE(0)
    if (seq >= MAX_SEQ) return { ok: false, reason: 'invalid-seq' }

    const recipientPubRaw = recipientPubRawFor(privateKey)
    const ephemPub = createPublicKey({
      key: { kty: 'OKP', crv: 'X25519', x: ephemPubRaw.toString('base64url') },
      format: 'jwk',
    })
    const shared = diffieHellman({ privateKey, publicKey: ephemPub })
    const { aeadKey, noncePrefix, returnKey } = deriveLayerMaterial(shared, ephemPubRaw, recipientPubRaw)

    const outerHdr = cell.subarray(0, FWD_HDR_LEN)
    const nonce = Buffer.concat([noncePrefix, seqBuf])
    const plaintext = aeadOpen(aeadKey, nonce, outerHdr, cell.subarray(FWD_HDR_LEN))
    if (!plaintext || plaintext.length < 4) {
      return { ok: false, reason: 'auth-failed' }
    }

    const innerFlags = plaintext[0]
    if ((innerFlags & ~1) !== 0) return { ok: false, reason: 'invalid-flags' }
    const final = (innerFlags & 1) === 1
    const cidLen = plaintext[1]
    if (cidLen < 1 || cidLen > MAX_CID_BYTES || 3 + cidLen > plaintext.length) {
      return { ok: false, reason: 'invalid-cid' }
    }
    const cid = plaintext.subarray(2, 2 + cidLen).toString('utf8')
    if (CTRL_RE.test(cid)) return { ok: false, reason: 'invalid-cid' }
    const nextLen = plaintext[2 + cidLen]
    const payloadOffset = 3 + cidLen + nextLen
    if (payloadOffset > plaintext.length) return { ok: false, reason: 'invalid-next' }
    const next = nextLen > 0 ? plaintext.subarray(3 + cidLen, payloadOffset).toString('utf8') : null
    if (next !== null && CTRL_RE.test(next)) return { ok: false, reason: 'invalid-next' }
    const payload = Buffer.from(plaintext.subarray(payloadOffset))

    // Enforce per-circuit sliding nonce window ONLY after AEAD verification succeeds so forged
    // cells can never pollute or advance the window.
    if (opts.checkReplay !== false) {
      const store = opts.replayState ?? getKeyReplayStore(privateKey)
      const win = getReplayWindow(store, cid)
      if (!win.checkAndMark(seq)) {
        return { ok: false, reason: 'replay' }
      }
    }

    const res = { ok: true, final, cid, next, seq, payload }
    if (opts.includeReturnKey) res.returnKey = returnKey
    return res
  } catch {
    return { ok: false, reason: 'decrypt-error' }
  }
}

export function encodeReturnCell(circuitId, payloadBuf, opts = {}) {
  const cid = normalizeCircuitId(circuitId)
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : payloadBuf instanceof Uint8Array ? Buffer.from(payloadBuf) : null
  if (!payload) throw new TypeError('onion: payloadBuf must be a Buffer or Uint8Array')
  const seq = opts.seq !== undefined ? normalizeSeq(opts.seq) : nextCounter(returnSeqCounters, cid.str)
  const flag = opts.layered ? CELL_RETURN_AEAD : CELL_RETURN
  const hdr = Buffer.alloc(12 + cid.buf.length)
  hdr[0] = ONION_MAGIC
  hdr[1] = ONION_VERSION
  hdr[2] = flag
  hdr.writeBigUInt64BE(seq, 3)
  hdr[11] = cid.buf.length
  cid.buf.copy(hdr, 12)
  const cell = Buffer.concat([hdr, payload])
  const maxCell = Number.isInteger(opts.maxCellBytes) && opts.maxCellBytes > 0 ? opts.maxCellBytes : MAX_CELL_BYTES
  if (cell.length > maxCell) {
    throw new RangeError(`onion: return cell exceeds maxCellBytes (${cell.length} > ${maxCell})`)
  }
  return cell
}

export function decodeReturnCell(cellBuf, opts = {}) {
  const cell = Buffer.isBuffer(cellBuf) ? cellBuf : cellBuf instanceof Uint8Array ? Buffer.from(cellBuf) : null
  const maxCell = Number.isInteger(opts.maxCellBytes) && opts.maxCellBytes > 0 ? opts.maxCellBytes : MAX_CELL_BYTES
  if (!cell || cell.length < 13 || cell.length > maxCell) {
    return { ok: false, reason: 'invalid-size' }
  }
  if (cell[0] !== ONION_MAGIC || cell[1] !== ONION_VERSION || (cell[2] !== CELL_RETURN && cell[2] !== CELL_RETURN_AEAD)) {
    return { ok: false, reason: 'invalid-header' }
  }
  const layered = cell[2] === CELL_RETURN_AEAD
  const seq = cell.readBigUInt64BE(3)
  if (seq >= MAX_SEQ) return { ok: false, reason: 'invalid-seq' }
  const cidLen = cell[11]
  if (cidLen < 1 || cidLen > MAX_CID_BYTES || 12 + cidLen > cell.length) {
    return { ok: false, reason: 'invalid-cid' }
  }
  const cid = cell.subarray(12, 12 + cidLen).toString('utf8')
  if (CTRL_RE.test(cid)) return { ok: false, reason: 'invalid-cid' }
  const header = cell.subarray(0, 12 + cidLen)
  const payload = Buffer.from(cell.subarray(12 + cidLen))
  return { ok: true, layered, cid, seq, header, payload }
}

function deriveReturnWrapKey(returnKey, cidBuf) {
  return Buffer.from(hkdfSync('sha256', returnKey, cidBuf, RET_INFO_PREFIX, 32))
}

function wrapReturnAead(returnKey, header, payload) {
  const cidLen = header[11]
  const cidBuf = header.subarray(12, 12 + cidLen)
  const key = deriveReturnWrapKey(returnKey, cidBuf)
  const nonce = randomBytes(RET_NONCE_LEN)
  const box = aeadSeal(key, nonce, header, payload)
  return Buffer.concat([header, nonce, box])
}

function unwrapReturnAead(returnKey, header, payload) {
  if (payload.length < RET_NONCE_LEN + TAG_LEN) return null
  const cidLen = header[11]
  const cidBuf = header.subarray(12, 12 + cidLen)
  const key = deriveReturnWrapKey(returnKey, cidBuf)
  const nonce = payload.subarray(0, RET_NONCE_LEN)
  return aeadOpen(key, nonce, header, payload.subarray(RET_NONCE_LEN))
}

export function createCircuitHandle(hops, circuitId, opts = {}) {
  if (!Array.isArray(hops) || hops.length < 1 || hops.length > MAX_HOPS) {
    throw new RangeError(`onion: hops must contain 1 to ${MAX_HOPS} entries`)
  }
  const cid = normalizeCircuitId(circuitId).str
  let returnKeys = null
  const retReplay = createReplayWindow(REPLAY_WINDOW)

  function wrapForward(payloadBuf, wrapOpts = {}) {
    const wrapped = wrapLayersInternal(hops, cid, payloadBuf, { ...opts, ...wrapOpts })
    if (!returnKeys) returnKeys = wrapped.returnKeys
    return wrapped.cell
  }

  function peelReturn(cellBuf) {
    const parsed = decodeReturnCell(cellBuf, opts)
    if (!parsed.ok) return parsed
    if (parsed.cid !== cid) return { ok: false, reason: 'cid-mismatch' }
    if (!parsed.layered) {
      if (!retReplay.checkAndMark(parsed.seq)) return { ok: false, reason: 'replay' }
      return { ok: true, cid, seq: parsed.seq, payload: parsed.payload }
    }
    if (!returnKeys) return { ok: false, reason: 'circuit-not-established' }
    let buf = parsed.payload
    for (let i = 0; i < returnKeys.length; i++) {
      const opened = unwrapReturnAead(returnKeys[i], parsed.header, buf)
      if (!opened) return { ok: false, reason: 'auth-failed' }
      buf = opened
    }
    if (!retReplay.checkAndMark(parsed.seq)) return { ok: false, reason: 'replay' }
    return { ok: true, cid, seq: parsed.seq, payload: buf }
  }

  return { cid, hops: hops.length, wrapForward, peelReturn }
}

function makeBucket(ratePerSec, burst, now) {
  let tokens = burst
  let at = now()
  return () => {
    const t = now()
    if (t > at) {
      tokens = Math.min(burst, tokens + ((t - at) / 1000) * ratePerSec)
      at = t
    }
    if (tokens < 1) return false
    tokens -= 1
    return true
  }
}

export function createCircuitRouter({
  privateKey,
  maxCircuits = 64,
  idleMs = 90_000,
  ratePerSec = 40,
  burst = 80,
  maxCellBytes = MAX_CELL_BYTES,
  now = Date.now,
} = {}) {
  if (!privateKey || privateKey.asymmetricKeyType !== 'x25519') {
    throw new TypeError('onion: createCircuitRouter requires an X25519 privateKey')
  }
  const cap = Number.isInteger(maxCircuits) && maxCircuits >= 1 && maxCircuits <= 4096 ? maxCircuits : 64
  const idle = Number.isFinite(idleMs) && idleMs >= 1000 ? idleMs : 90_000
  const rate = Number.isFinite(ratePerSec) && ratePerSec > 0 ? ratePerSec : 40
  const burstCap = Number.isFinite(burst) && burst >= 1 ? burst : 80
  const cellCap = Number.isInteger(maxCellBytes) && maxCellBytes >= 128 && maxCellBytes <= 8192 ? maxCellBytes : MAX_CELL_BYTES

  const circuits = new Map() // cid -> circuit entry
  const prunedReplays = new Map() // recently-pruned cid -> forward ReplayWindow (bounded)
  let forwarded = 0
  let returned = 0
  let rejected = 0
  let pruned = 0

  function rememberPrunedReplay(cid, win) {
    if (prunedReplays.size >= MAX_REPLAY_CIRCUITS && !prunedReplays.has(cid)) {
      prunedReplays.delete(prunedReplays.keys().next().value)
    }
    prunedReplays.set(cid, win)
  }

  function prune(t = now()) {
    let removed = 0
    for (const [cid, c] of circuits) {
      if (t - c.lastSeen > idle) {
        rememberPrunedReplay(cid, c.fwdReplay)
        circuits.delete(cid)
        removed++
      }
    }
    pruned += removed
    return removed
  }

  function handleForward(cellBuf, from = null) {
    const t = now()
    const cell = Buffer.isBuffer(cellBuf) ? cellBuf : cellBuf instanceof Uint8Array ? Buffer.from(cellBuf) : null
    if (!cell || cell.length > cellCap) {
      rejected++
      return { ok: false, reason: 'invalid-size' }
    }
    const peeled = peelLayer(privateKey, cell, {
      maxCellBytes: cellCap,
      checkReplay: false,
      includeReturnKey: true,
    })
    if (!peeled.ok) {
      rejected++
      return peeled
    }

    prune(t)
    let c = circuits.get(peeled.cid)
    if (!c) {
      const oldWin = prunedReplays.get(peeled.cid)
      if (oldWin && oldWin.has(peeled.seq)) {
        rejected++
        return { ok: false, reason: 'replay' }
      }
      if (circuits.size >= cap) {
        rejected++
        return { ok: false, reason: 'max-circuits' }
      }
      const fwdReplay = oldWin ?? createReplayWindow(REPLAY_WINDOW)
      if (oldWin) prunedReplays.delete(peeled.cid)
      c = {
        cid: peeled.cid,
        prev: from ?? null,
        next: peeled.next,
        final: peeled.final,
        returnKey: peeled.returnKey,
        createdAt: t,
        lastSeen: t,
        fwdAllow: makeBucket(rate, burstCap, now),
        retAllow: makeBucket(rate, burstCap, now),
        fwdReplay,
        retReplay: createReplayWindow(REPLAY_WINDOW),
      }
      circuits.set(peeled.cid, c)
    } else {
      if (c.prev !== (from ?? null) || c.next !== peeled.next) {
        rejected++
        return { ok: false, reason: 'unexpected-source' }
      }
      if (c.fwdReplay.has(peeled.seq)) {
        rejected++
        return { ok: false, reason: 'replay' }
      }
    }

    if (!c.fwdAllow()) {
      rejected++
      return { ok: false, reason: 'rate-limited' }
    }
    if (!c.fwdReplay.checkAndMark(peeled.seq)) {
      rejected++
      return { ok: false, reason: 'replay' }
    }

    c.lastSeen = t
    forwarded++
    return {
      ok: true,
      direction: 'forward',
      cid: peeled.cid,
      final: peeled.final,
      from: c.prev,
      next: peeled.next,
      seq: peeled.seq,
      payload: peeled.payload,
    }
  }

  function handleReturn(cellBuf, from = null) {
    const t = now()
    prune(t)
    const parsed = decodeReturnCell(cellBuf, { maxCellBytes: cellCap })
    if (!parsed.ok) {
      rejected++
      return parsed
    }
    const c = circuits.get(parsed.cid)
    if (!c) {
      rejected++
      return { ok: false, reason: 'unknown-circuit' }
    }
    if (c.next !== (from ?? null)) {
      rejected++
      return { ok: false, reason: 'unexpected-source' }
    }
    if (!c.retAllow()) {
      rejected++
      return { ok: false, reason: 'rate-limited' }
    }
    if (!c.retReplay.checkAndMark(parsed.seq)) {
      rejected++
      return { ok: false, reason: 'replay' }
    }

    let outCell = Buffer.isBuffer(cellBuf) ? Buffer.from(cellBuf) : Buffer.from(cellBuf)
    if (parsed.layered) {
      outCell = wrapReturnAead(c.returnKey, parsed.header, parsed.payload)
      if (outCell.length > cellCap) {
        rejected++
        return { ok: false, reason: 'invalid-size' }
      }
    }

    c.lastSeen = t
    returned++
    return {
      ok: true,
      direction: 'return',
      cid: parsed.cid,
      from: c.next,
      next: c.prev,
      seq: parsed.seq,
      layered: parsed.layered,
      payload: parsed.payload,
      cell: outCell,
    }
  }

  function handleCell(cellBuf, from = null) {
    const cell = Buffer.isBuffer(cellBuf) ? cellBuf : cellBuf instanceof Uint8Array ? Buffer.from(cellBuf) : null
    if (!cell || cell.length < 3 || cell.length > cellCap) {
      rejected++
      return { ok: false, reason: 'invalid-size' }
    }
    if (cell[0] !== ONION_MAGIC || cell[1] !== ONION_VERSION) {
      rejected++
      return { ok: false, reason: 'invalid-header' }
    }
    if (cell[2] === CELL_FORWARD) return handleForward(cell, from)
    if (cell[2] === CELL_RETURN || cell[2] === CELL_RETURN_AEAD) return handleReturn(cell, from)
    rejected++
    return { ok: false, reason: 'invalid-header' }
  }

  function buildReturn(cid, payloadBuf, opts = {}) {
    const t = now()
    prune(t)
    const c = circuits.get(cid)
    if (!c) {
      rejected++
      return { ok: false, reason: 'unknown-circuit' }
    }
    if (!c.retAllow()) {
      rejected++
      return { ok: false, reason: 'rate-limited' }
    }
    try {
      let cell = encodeReturnCell(cid, payloadBuf, { ...opts, maxCellBytes: cellCap })
      if (opts.layered) {
        const parsed = decodeReturnCell(cell, { maxCellBytes: cellCap })
        cell = wrapReturnAead(c.returnKey, parsed.header, parsed.payload)
        if (cell.length > cellCap) {
          rejected++
          return { ok: false, reason: 'invalid-size' }
        }
      }
      c.lastSeen = t
      returned++
      return { ok: true, direction: 'return', cid, next: c.prev, cell }
    } catch {
      rejected++
      return { ok: false, reason: 'invalid-size' }
    }
  }

  function getCircuit(cid) {
    prune()
    const c = circuits.get(cid)
    if (!c) return null
    return { cid: c.cid, prev: c.prev, next: c.next, final: c.final, createdAt: c.createdAt, lastSeen: c.lastSeen }
  }

  function dropCircuit(cid) {
    const c = circuits.get(cid)
    if (c) rememberPrunedReplay(cid, c.fwdReplay)
    return circuits.delete(cid)
  }

  function clear() {
    circuits.clear()
    prunedReplays.clear()
  }

  function stats() {
    prune()
    return { activeCircuits: circuits.size, maxCircuits: cap, forwarded, returned, rejected, pruned }
  }

  return {
    handleForward,
    handleReturn,
    handleCell,
    buildReturn,
    prune,
    getCircuit,
    dropCircuit,
    clear,
    stats,
    get size() {
      prune()
      return circuits.size
    },
  }
}
