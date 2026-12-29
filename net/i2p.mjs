// I2P SAM v3 adapter & full bidirectional datagram transport.
//
// Connects ONLY to a local loopback SAM v3 bridge (127.0.0.1 or ::1).
// Supports BOTH:
//   1. Verified signed peer discovery records (JSON starting with '{', <= 1536 B) via
//      publishRecord() / discover() / samDatagramSend() / samDatagramParse().
//   2. Full bidirectional encrypted mesh gameplay tunnel frames (prefixed with 4-byte
//      I2P_FRAME_MAGIC 'NFK1', <= 1536 B payload) via sendFrame() / onFrame() / lookup().
//
// Opt-in only: when port is null/0/'' (or invalid), status stays 'off' and zero sockets open.
// If SAM is unreachable or refuses the handshake, start() degrades to status='unreachable'
// without throwing or disturbing multiplayer.
import net from 'node:net'
import { createHash, randomBytes } from 'node:crypto'
import { checkRecord, isValidOnionKey, isValidI2p } from './records.mjs'
import { usable } from './addr.mjs'

export const DEFAULT_I2P_PORT = 7656
export const MAX_DISCOVERY_BYTES = 1536
export const MAX_FRAME_BYTES = 1536
export const I2P_FRAME_MAGIC = Buffer.from([0x4e, 0x46, 0x4b, 0x31]) // 'NFK1'
export const MAX_SAM_LINE_BYTES = 8192
export const MAX_SAM_BUFFER_BYTES = 16384
export const MAX_SKIP_DATAGRAM_BYTES = 65536

const MAX_WIRE_DATAGRAM_BYTES = MAX_FRAME_BYTES + I2P_FRAME_MAGIC.length
const B32_ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'
const B32_RE = /^[a-z2-7]{52,56}\.b32\.i2p$/
const I2P_NAME_RE = /^(?:ME|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.i2p)$/i

const HEX64 = /^[0-9a-f]{64}$/
const HEX16 = /^[0-9a-f]{16}$/
const VER_RE = /^\d+\.\d+$/
const VERB_RE = /^[A-Z][A-Z0-9_]*(?: [A-Z][A-Z0-9_]*){0,2}$/
const PARAM_KEY_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,47}$/
const SESSION_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/
const LOOKUP_NAME_RE = /^[A-Za-z0-9._-]{1,253}$/
const DEST_RE = /^[A-Za-z0-9+~/_=-]{16,1024}$/
const IPV4_PORT_RE = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/
const CTRL_RE = /[\x00-\x1f\x7f]/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const ALLOWED_ENVELOPE_KEYS = new Set(['r', 's'])
const ALLOWED_RECORD_KEYS = new Set(['id', 'pow', 'seq', 'at', 'ttl', 'addrs', 'world', 'relay', 'compat', 'players', 'onion', 'i2p'])
const ALLOWED_FLAT_KEYS = new Set(['id', 'pk', 'addrs', 'ts', 'sig', 'pow', 'seq', 'at', 'ttl', 'world', 'relay', 'compat', 'players', 'onion', 'i2p'])
const FORBIDDEN_GAMEPLAY_KEYS = new Set([
  'car', 'cars', 'mesh-car', 'pos', 'position', 'x', 'y', 'z', 'h', 'vx', 'vz',
  'event', 'world-event', 'chat', 'msg', 'message', 'text', 'callout', 'rally',
  'guild', 'shots', 'dance', 'k', 'type', 'payload', 'data', 'state',
])

const MAX_FUTURE_MS = 120e3
const MAX_FLAT_AGE_MS = 3600e3
const MAX_ADDRS = 4
const DEFAULT_LOOKUP_TTL_MS = 10 * 60e3
const DEFAULT_LOOKUP_CACHE_MAX = 256
const MAX_PENDING_LOOKUPS = 32
const DEFAULT_MAX_KNOWN_PEERS = 256
const KNOWN_PEER_TTL_MS = 30 * 60e3

function encodeBase32(buf) {
  let out = ''
  let bits = 0
  let value = 0
  for (let i = 0; i < buf.length; i++) {
    value = (value << 8) | buf[i]
    bits += 8
    while (bits >= 5) {
      out += B32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) {
    out += B32_ALPHABET[(value << (5 - bits)) & 31]
  }
  return out
}

export function isValidB32(addr) {
  return typeof addr === 'string' && B32_RE.test(addr)
}

export function destinationToB32(base64Dest) {
  if (typeof base64Dest !== 'string' || !DEST_RE.test(base64Dest)) return null
  // Convert I2P base64 alphabet (- and ~) and base64url (_) to standard base64 (+ and /).
  const std = base64Dest.replace(/-/g, '+').replace(/[~_]/g, '/')
  const raw = Buffer.from(std, 'base64')
  if (raw.length === 0) return null
  const hash = createHash('sha256').update(raw).digest()
  return encodeBase32(hash) + '.b32.i2p'
}

export function isLoopbackHost(host) {
  return host === '127.0.0.1' || host === '::1'
}

export function cleanI2pPort(port) {
  if (port === null || port === undefined || port === '' || port === 0 || port === '0' || port === false) return null
  if (typeof port === 'number') {
    return Number.isInteger(port) && port >= 1024 && port <= 65535 ? port : null
  }
  if (typeof port === 'string') {
    if (!/^\d{4,5}$/.test(port)) return null
    const n = Number(port)
    return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : null
  }
  return null
}

function hasControl(str) {
  return CTRL_RE.test(str)
}

function hasBadKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasBadKeys(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasBadKeys(v[k], depth + 1)) return true
  }
  return false
}

function safeJsonParse(raw) {
  try {
    const str = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw
    if (typeof str !== 'string' || Buffer.byteLength(str, 'utf8') > MAX_DISCOVERY_BYTES) return null
    const obj = JSON.parse(str)
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || hasBadKeys(obj)) return null
    return obj
  } catch {
    return null
  }
}

function encodeSamValue(value) {
  const s = String(value)
  if (hasControl(s)) throw new TypeError('sam: control character rejected in parameter value')
  if (s === '' || /[\s"\\=]/.test(s)) {
    return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
  }
  return s
}

export function formatSamCommand(verb, params = {}) {
  if (typeof verb !== 'string' || hasControl(verb) || !VERB_RE.test(verb)) {
    throw new TypeError('sam: invalid command verb')
  }
  if (!params || typeof params !== 'object' || Array.isArray(params)) {
    throw new TypeError('sam: params must be an object')
  }
  const parts = [verb]
  for (const k of Object.keys(params)) {
    if (BAD_KEYS.has(k)) throw new TypeError('sam: forbidden parameter key')
    const v = params[k]
    if (v === undefined || v === null) continue
    if (typeof k !== 'string' || hasControl(k) || !PARAM_KEY_RE.test(k)) {
      throw new TypeError('sam: invalid parameter key')
    }
    parts.push(`${k}=${encodeSamValue(v)}`)
  }
  const line = parts.join(' ')
  if (hasControl(line) || Buffer.byteLength(line, 'utf8') > MAX_SAM_LINE_BYTES) {
    throw new TypeError('sam: command rejected')
  }
  return line + '\n'
}

export function parseSamLine(line) {
  if (typeof line !== 'string' || line.length === 0 || line.length > MAX_SAM_LINE_BYTES) return null
  const trimmed = line.endsWith('\r\n') ? line.slice(0, -2) : line.endsWith('\n') ? line.slice(0, -1) : line
  if (!trimmed || hasControl(trimmed)) return null

  const tokens = []
  let i = 0
  while (i < trimmed.length) {
    while (i < trimmed.length && trimmed[i] === ' ') i++
    if (i >= trimmed.length) break
    let tok = ''
    let inQuote = false
    while (i < trimmed.length) {
      const ch = trimmed[i]
      if (inQuote) {
        if (ch === '\\') {
          if (i + 1 >= trimmed.length) return null
          const next = trimmed[i + 1]
          if (next !== '"' && next !== '\\') return null
          tok += next
          i += 2
          continue
        }
        if (ch === '"') {
          inQuote = false
          i++
          continue
        }
        tok += ch
        i++
      } else {
        if (ch === ' ') break
        if (ch === '"') {
          inQuote = true
          i++
          continue
        }
        tok += ch
        i++
      }
    }
    if (inQuote) return null
    tokens.push(tok)
  }

  if (tokens.length === 0) return null
  const verbParts = []
  let idx = 0
  while (idx < tokens.length && !tokens[idx].includes('=') && verbParts.length < 3) {
    verbParts.push(tokens[idx])
    idx++
  }
  const verb = verbParts.join(' ')
  if (!VERB_RE.test(verb)) return null

  const params = Object.create(null)
  for (; idx < tokens.length; idx++) {
    const t = tokens[idx]
    const eq = t.indexOf('=')
    if (eq <= 0) return null
    const k = t.slice(0, eq)
    const v = t.slice(eq + 1)
    if (BAD_KEYS.has(k)) continue
    if (!PARAM_KEY_RE.test(k) || hasControl(v)) return null
    params[k] = v
  }
  return { verb, params }
}

export function samHello({ min = '3.0', max = '3.3' } = {}) {
  if (typeof min !== 'string' || typeof max !== 'string' || !VER_RE.test(min) || !VER_RE.test(max)) {
    throw new TypeError('sam: invalid hello version')
  }
  return formatSamCommand('HELLO VERSION', { MIN: min, MAX: max })
}

export function samSessionCreate({ style = 'DATAGRAM', id, destination = 'TRANSIENT', port, host, ...opts } = {}) {
  if (style !== 'DATAGRAM') {
    throw new TypeError('sam: discovery adapter only allows DATAGRAM sessions')
  }
  if (typeof id !== 'string' || !SESSION_ID_RE.test(id)) {
    throw new TypeError('sam: invalid session id')
  }
  if (destination !== 'TRANSIENT' && (typeof destination !== 'string' || !DEST_RE.test(destination))) {
    throw new TypeError('sam: invalid destination')
  }
  const params = { STYLE: 'DATAGRAM', ID: id, DESTINATION: destination }
  if (host !== undefined) {
    if (!isLoopbackHost(host)) throw new RangeError('sam: session host must be loopback')
    params.HOST = host
  }
  if (port !== undefined) {
    const p = cleanI2pPort(port)
    if (p === null) throw new RangeError('sam: invalid session port')
    params.PORT = p
  }
  for (const k of Object.keys(opts)) {
    if (BAD_KEYS.has(k)) throw new TypeError('sam: forbidden session option')
    const v = opts[k]
    if (v === undefined || v === null) continue
    if (typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
      throw new TypeError('sam: invalid session option value')
    }
    params[k] = v
  }
  return formatSamCommand('SESSION CREATE', params)
}

export function samNamingLookup(name) {
  if (typeof name !== 'string' || !LOOKUP_NAME_RE.test(name)) {
    throw new TypeError('sam: invalid naming lookup target')
  }
  return formatSamCommand('NAMING LOOKUP', { NAME: name })
}

function checkPublicAddrs(addrs) {
  if (!Array.isArray(addrs) || addrs.length > MAX_ADDRS) return false
  for (const a of addrs) {
    const m = typeof a === 'string' && IPV4_PORT_RE.exec(a)
    if (!m || !usable(m[1], Number(m[2]), false)) return false
  }
  return true
}

function isFlatDiscoveryCandidate(obj) {
  const keys = Object.keys(obj)
  for (const k of keys) {
    if (BAD_KEYS.has(k) || FORBIDDEN_GAMEPLAY_KEYS.has(k) || !ALLOWED_FLAT_KEYS.has(k)) return { ok: false, reason: 'non-discovery-field' }
  }
  if (typeof obj.id !== 'string' || !HEX64.test(obj.id)) return { ok: false, reason: 'invalid-id' }
  if (typeof obj.pow !== 'string' || !HEX16.test(obj.pow)) return { ok: false, reason: 'invalid-pow' }
  if (typeof obj.sig !== 'string' || obj.sig.length < 64 || obj.sig.length > 128 || hasControl(obj.sig)) return { ok: false, reason: 'invalid-sig' }
  if (obj.pk !== undefined && (typeof obj.pk !== 'string' || !HEX64.test(obj.pk))) return { ok: false, reason: 'invalid-pk' }
  if (obj.onion !== undefined && !isValidOnionKey(obj.onion)) return { ok: false, reason: 'invalid-onion' }
  if (obj.i2p !== undefined && !isValidI2p(obj.i2p)) return { ok: false, reason: 'invalid-i2p' }
  if (!checkPublicAddrs(obj.addrs)) return { ok: false, reason: 'invalid-addrs' }
  const ts = obj.ts ?? obj.at
  if (!Number.isSafeInteger(ts)) return { ok: false, reason: 'invalid-ts' }
  return { ok: true, kind: 'flat', ts }
}

function isSignedRecordCandidate(obj) {
  const keys = Object.keys(obj)
  for (const k of keys) {
    if (BAD_KEYS.has(k) || FORBIDDEN_GAMEPLAY_KEYS.has(k) || !ALLOWED_ENVELOPE_KEYS.has(k)) return { ok: false, reason: 'non-discovery-field' }
  }
  if (!obj.r || typeof obj.r !== 'object' || Array.isArray(obj.r)) return { ok: false, reason: 'missing-record' }
  if (typeof obj.s !== 'string' || obj.s.length !== 88 || hasControl(obj.s)) return { ok: false, reason: 'invalid-sig' }
  const rKeys = Object.keys(obj.r)
  for (const k of rKeys) {
    if (BAD_KEYS.has(k) || FORBIDDEN_GAMEPLAY_KEYS.has(k) || !ALLOWED_RECORD_KEYS.has(k)) return { ok: false, reason: 'non-discovery-field' }
  }
  if (obj.r.onion !== undefined && !isValidOnionKey(obj.r.onion)) return { ok: false, reason: 'invalid-onion' }
  if (obj.r.i2p !== undefined && !isValidI2p(obj.r.i2p)) return { ok: false, reason: 'invalid-i2p' }
  if (!checkPublicAddrs(obj.r.addrs)) return { ok: false, reason: 'invalid-addrs' }
  if (!Number.isSafeInteger(obj.r.at)) return { ok: false, reason: 'invalid-ts' }
  return { ok: true, kind: 'record', ts: obj.r.at }
}

function stripFlatRecord(obj) {
  const out = { id: obj.id, addrs: [...obj.addrs], pow: obj.pow, sig: obj.sig, ts: obj.ts ?? obj.at }
  if (obj.pk !== undefined) out.pk = obj.pk
  if (obj.seq !== undefined && Number.isSafeInteger(obj.seq) && obj.seq >= 0) out.seq = obj.seq
  if (obj.ttl !== undefined && Number.isInteger(obj.ttl) && obj.ttl >= 10 && obj.ttl <= 3600) out.ttl = obj.ttl
  if (obj.world === null || (typeof obj.world === 'string' && HEX16.test(obj.world))) out.world = obj.world
  if (typeof obj.relay === 'boolean') out.relay = obj.relay
  if (typeof obj.compat === 'string' && /^[\w.:-]{1,48}$/.test(obj.compat)) out.compat = obj.compat
  if (Number.isInteger(obj.players) && obj.players >= 0 && obj.players <= 70) out.players = obj.players
  if (obj.onion !== undefined && isValidOnionKey(obj.onion)) out.onion = obj.onion
  if (obj.i2p !== undefined && isValidI2p(obj.i2p)) out.i2p = obj.i2p
  return out
}

function validateDiscoveryRecord(raw, { compat, verifyRecord, now = Date.now, difficulty } = {}) {
  let obj = raw
  if (typeof raw === 'string' || Buffer.isBuffer(raw)) {
    obj = safeJsonParse(raw)
    if (!obj) return { ok: false, reason: 'invalid-json-or-size' }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || hasBadKeys(obj)) {
    return { ok: false, reason: 'invalid-payload' }
  }
  const encoded = JSON.stringify(obj)
  const bytes = Buffer.byteLength(encoded, 'utf8')
  if (bytes > MAX_DISCOVERY_BYTES) return { ok: false, reason: 'oversized' }

  const isEnvelope = 'r' in obj || 's' in obj
  const shape = isEnvelope ? isSignedRecordCandidate(obj) : isFlatDiscoveryCandidate(obj)
  if (!shape.ok) return shape

  const t = now()
  if (shape.kind === 'record') {
    const ttl = Number.isInteger(obj.r.ttl) ? obj.r.ttl : 0
    if (ttl < 10 || ttl > 3600 || shape.ts > t + MAX_FUTURE_MS || shape.ts + ttl * 1000 < t) {
      return { ok: false, reason: 'stale-record' }
    }
    const checked = verifyRecord
      ? verifyRecord(obj, { compat, lan: false, now, difficulty })
      : checkRecord(obj, { compat, lan: false, now, difficulty })
    if (!checked) return { ok: false, reason: 'invalid-signature' }
    const clean = checked === true
      ? {
          id: obj.r.id,
          seq: obj.r.seq,
          at: obj.r.at,
          ttl: obj.r.ttl,
          addrs: [...obj.r.addrs],
          world: obj.r.world,
          relay: obj.r.relay,
          compat: obj.r.compat,
          players: obj.r.players,
          ...(obj.r.onion !== undefined ? { onion: obj.r.onion } : {}),
          ...(obj.r.i2p !== undefined ? { i2p: obj.r.i2p } : {}),
        }
      : {
          id: checked.id,
          seq: checked.seq,
          at: checked.at,
          ttl: checked.ttl,
          addrs: Array.isArray(checked.addrs) ? [...checked.addrs] : [],
          world: checked.world ?? null,
          relay: !!checked.relay,
          compat: checked.compat,
          players: checked.players,
          ...(checked.onion !== undefined ? { onion: checked.onion } : {}),
          ...(checked.i2p !== undefined ? { i2p: checked.i2p } : {}),
        }
    if (!clean.id || !HEX64.test(clean.id) || !checkPublicAddrs(clean.addrs)) {
      return { ok: false, reason: 'invalid-verified-record' }
    }
    if (compat && clean.compat && clean.compat !== compat) return { ok: false, reason: 'compat-mismatch' }
    const signedR = {
      id: obj.r.id,
      pow: obj.r.pow,
      seq: obj.r.seq,
      at: obj.r.at,
      ttl: obj.r.ttl,
      addrs: [...obj.r.addrs],
      world: obj.r.world,
      relay: obj.r.relay,
      compat: obj.r.compat,
      players: obj.r.players,
    }
    if (obj.r.onion !== undefined) signedR.onion = obj.r.onion
    if (obj.r.i2p !== undefined) signedR.i2p = obj.r.i2p
    const signed = { r: signedR, s: obj.s }
    return { ok: true, kind: 'record', record: clean, signed, wire: encoded, bytes }
  }

  // Flat discovery records MUST be explicitly approved by verifyRecord; by default checkRecord rejects them.
  const ttl = Number.isInteger(obj.ttl) && obj.ttl >= 10 && obj.ttl <= 3600 ? obj.ttl : MAX_FLAT_AGE_MS / 1000
  if (shape.ts > t + MAX_FUTURE_MS || shape.ts + ttl * 1000 < t) {
    return { ok: false, reason: 'stale-record' }
  }
  if (!verifyRecord) return { ok: false, reason: 'unsigned-or-unverified' }
  const cleanFlat = stripFlatRecord(obj)
  const checked = verifyRecord(cleanFlat, { compat, lan: false, now, difficulty })
  if (!checked) return { ok: false, reason: 'invalid-signature' }
  const verified = checked === true ? cleanFlat : stripFlatRecord({ ...cleanFlat, ...checked })
  if (!checkPublicAddrs(verified.addrs)) return { ok: false, reason: 'invalid-addrs' }
  if (compat && verified.compat && verified.compat !== compat) return { ok: false, reason: 'compat-mismatch' }
  return { ok: true, kind: 'flat', record: verified, wire: JSON.stringify(cleanFlat), bytes }
}

export function samDatagramSend(destination, payload, opts = {}) {
  if (typeof destination !== 'string' || hasControl(destination) || !DEST_RE.test(destination)) {
    throw new TypeError('sam: invalid destination')
  }
  const checked = validateDiscoveryRecord(payload, opts)
  if (!checked.ok) {
    throw new TypeError(`sam: rejected non-discovery payload (${checked.reason})`)
  }
  const header = formatSamCommand('DATAGRAM SEND', { DESTINATION: destination, SIZE: checked.bytes })
  return header + checked.wire
}

export function samDatagramParse(lineOrFrame, payloadOrOpts, maybeOpts) {
  let headerLine = lineOrFrame
  let payload = payloadOrOpts
  let opts = maybeOpts ?? {}

  if (payloadOrOpts === undefined || (payloadOrOpts && typeof payloadOrOpts === 'object' && !Buffer.isBuffer(payloadOrOpts) && maybeOpts === undefined)) {
    opts = payloadOrOpts && typeof payloadOrOpts === 'object' ? payloadOrOpts : {}
    const str = Buffer.isBuffer(lineOrFrame) ? lineOrFrame.toString('utf8') : lineOrFrame
    if (typeof str !== 'string') return null
    const nl = str.indexOf('\n')
    if (nl <= 0) return null
    headerLine = str.slice(0, nl).endsWith('\r') ? str.slice(0, nl - 1) : str.slice(0, nl)
    payload = str.slice(nl + 1)
  }

  const parsed = parseSamLine(headerLine)
  if (!parsed || parsed.verb !== 'DATAGRAM RECEIVED') return null
  const destination = parsed.params.DESTINATION
  if (typeof destination !== 'string' || !DEST_RE.test(destination)) return null

  const buf = Buffer.isBuffer(payload) ? payload : typeof payload === 'string' ? Buffer.from(payload, 'utf8') : null
  if (!buf || buf.length === 0 || buf.length > MAX_DISCOVERY_BYTES) return null

  if (parsed.params.SIZE !== undefined) {
    if (!/^\d{1,4}$/.test(parsed.params.SIZE)) return null
    const expected = Number(parsed.params.SIZE)
    if (expected !== buf.length || expected > MAX_DISCOVERY_BYTES) return null
  }

  const checked = validateDiscoveryRecord(buf, opts)
  if (!checked.ok) return null
  return { destination, record: checked.record, ...(checked.signed ? { signed: checked.signed } : {}), bytes: buf.length }
}

export function samFrameSend(destination, frameBuf) {
  if (typeof destination !== 'string' || hasControl(destination) || !DEST_RE.test(destination)) {
    throw new TypeError('sam: invalid destination')
  }
  const buf = Buffer.isBuffer(frameBuf) ? frameBuf : frameBuf instanceof Uint8Array ? Buffer.from(frameBuf) : null
  if (!buf || buf.length === 0 || buf.length > MAX_FRAME_BYTES) {
    throw new RangeError(`sam: frame must be 1..${MAX_FRAME_BYTES} bytes`)
  }
  const wireLen = I2P_FRAME_MAGIC.length + buf.length
  const header = formatSamCommand('DATAGRAM SEND', { DESTINATION: destination, SIZE: wireLen })
  return Buffer.concat([Buffer.from(header, 'utf8'), I2P_FRAME_MAGIC, buf])
}

export function samFrameParse(headerLine, payloadBuf) {
  const parsed = parseSamLine(headerLine)
  if (!parsed || parsed.verb !== 'DATAGRAM RECEIVED') return null
  const destination = parsed.params.DESTINATION
  if (typeof destination !== 'string' || !DEST_RE.test(destination)) return null
  const buf = Buffer.isBuffer(payloadBuf) ? payloadBuf : payloadBuf instanceof Uint8Array ? Buffer.from(payloadBuf) : null
  if (!buf || buf.length <= I2P_FRAME_MAGIC.length || buf.length > MAX_WIRE_DATAGRAM_BYTES) return null
  if (!buf.subarray(0, I2P_FRAME_MAGIC.length).equals(I2P_FRAME_MAGIC)) return null
  if (parsed.params.SIZE !== undefined) {
    if (!/^\d{1,4}$/.test(parsed.params.SIZE)) return null
    const expected = Number(parsed.params.SIZE)
    if (expected !== buf.length || expected > MAX_WIRE_DATAGRAM_BYTES) return null
  }
  const frame = Buffer.from(buf.subarray(I2P_FRAME_MAGIC.length))
  return { destination, b32: destinationToB32(destination), frame, bytes: frame.length }
}

function isFrameMagic(buf) {
  return Buffer.isBuffer(buf) && buf.length >= I2P_FRAME_MAGIC.length && buf.subarray(0, I2P_FRAME_MAGIC.length).equals(I2P_FRAME_MAGIC)
}

export function createI2pDiscovery({
  host = '127.0.0.1',
  port = null,
  compat,
  topic,
  destination = null,
  destinations = [],
  sessionDestination = 'TRANSIENT',
  verifyRecord,
  connectFn,
  now = Date.now,
  difficulty,
  timeoutMs = 1500,
  maxDiscovered = 256,
  maxSeen = 1024,
  lookupTtlMs = DEFAULT_LOOKUP_TTL_MS,
  maxLookupCache = DEFAULT_LOOKUP_CACHE_MAX,
  maxKnownPeers = DEFAULT_MAX_KNOWN_PEERS,
  waitForSession = false,
} = {}) {
  if (!isLoopbackHost(host)) {
    throw new RangeError('i2p: host must be loopback (127.0.0.1 or ::1)')
  }
  const cleanPort = cleanI2pPort(port)
  const cleanCompat = typeof compat === 'string' && /^[\w.:-]{1,48}$/.test(compat) ? compat : undefined
  const cleanTopic = typeof topic === 'string' && /^[A-Za-z0-9._:-]{1,64}$/.test(topic) ? topic : null
  if (sessionDestination !== 'TRANSIENT' && (typeof sessionDestination !== 'string' || !DEST_RE.test(sessionDestination))) {
    throw new TypeError('i2p: invalid sessionDestination')
  }
  const destList = []
  if (destination !== null && destination !== undefined) {
    if (typeof destination !== 'string' || !DEST_RE.test(destination)) throw new TypeError('i2p: invalid destination')
    destList.push(destination)
  }
  if (Array.isArray(destinations)) {
    for (const d of destinations) {
      if (typeof d === 'string' && DEST_RE.test(d) && !destList.includes(d)) destList.push(d)
    }
  }
  const sessionId = `nfk-${cleanTopic ? cleanTopic.replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 16) : 'disc'}-${randomBytes(4).toString('hex')}`
  const safeTimeout = Number.isInteger(timeoutMs) && timeoutMs >= 50 && timeoutMs <= 30000 ? timeoutMs : 1500
  const maxDisc = Number.isInteger(maxDiscovered) && maxDiscovered >= 1 && maxDiscovered <= 2048 ? maxDiscovered : 256
  const maxSeenCap = Number.isInteger(maxSeen) && maxSeen >= 1 && maxSeen <= 8192 ? maxSeen : 1024
  const safeLookupTtl = Number.isFinite(lookupTtlMs) && lookupTtlMs >= 1000 ? lookupTtlMs : DEFAULT_LOOKUP_TTL_MS
  const safeLookupCap = Number.isInteger(maxLookupCache) && maxLookupCache >= 1 && maxLookupCache <= 2048 ? maxLookupCache : DEFAULT_LOOKUP_CACHE_MAX
  const safePeerCap = Number.isInteger(maxKnownPeers) && maxKnownPeers >= 1 && maxKnownPeers <= 2048 ? maxKnownPeers : DEFAULT_MAX_KNOWN_PEERS

  let status = 'off'
  let sock = null
  let sessionReady = false
  let localDestination = null
  let localB32 = null
  let samVersion = null
  let published = 0
  let discovered = 0
  let rejected = 0
  let framesSent = 0
  let framesReceived = 0
  let rawBuf = Buffer.alloc(0)
  let pendingDg = null
  let timers = new Set()
  let startWait = null
  let sessionWait = null
  let meResolveTimer = null
  const seen = new Set()
  const records = new Map() // id -> { record, signed, expiresAt }
  const frameListeners = new Set()
  const lookupCache = new Map() // name -> { destination, b32, expiresAt }
  const pendingLookups = new Map() // name -> { waiters: [], timer }
  const knownPeers = new Map() // b32 -> { b32, destination, lastSeen }

  function notePeer(dest, b32Hint = null) {
    const b32 = b32Hint && isValidB32(b32Hint) ? b32Hint : dest ? destinationToB32(dest) : null
    if (!b32) return null
    if (localB32 && b32 === localB32) return b32
    const t = now()
    for (const [k, v] of knownPeers) {
      if (t - v.lastSeen > KNOWN_PEER_TTL_MS) knownPeers.delete(k)
    }
    const existing = knownPeers.get(b32)
    if (!existing && knownPeers.size >= safePeerCap) {
      knownPeers.delete(knownPeers.keys().next().value)
    }
    knownPeers.set(b32, {
      b32,
      destination: dest && DEST_RE.test(dest) ? dest : existing?.destination ?? null,
      lastSeen: t,
    })
    return b32
  }

  for (const d of destList) notePeer(d)

  function addTimer(fn, ms) {
    const t = setTimeout(() => {
      timers.delete(t)
      fn()
    }, ms)
    t.unref?.()
    timers.add(t)
    return t
  }

  function clearTimers() {
    for (const t of timers) clearTimeout(t)
    timers.clear()
    if (meResolveTimer) {
      clearTimeout(meResolveTimer)
      meResolveTimer = null
    }
  }

  function pruneExpired() {
    const t = now()
    for (const [id, entry] of records) {
      if (entry.expiresAt < t) records.delete(id)
    }
    for (const [k, entry] of lookupCache) {
      if (entry.expiresAt < t) lookupCache.delete(k)
    }
    for (const [k, entry] of knownPeers) {
      if (t - entry.lastSeen > KNOWN_PEER_TTL_MS) knownPeers.delete(k)
    }
  }

  function failPendingLookups(reason) {
    for (const [name, pending] of pendingLookups) {
      clearTimeout(pending.timer)
      for (const resolve of pending.waiters) resolve({ ok: false, name, reason })
    }
    pendingLookups.clear()
  }

  function closeSocket() {
    const s = sock
    sock = null
    sessionReady = false
    rawBuf = Buffer.alloc(0)
    pendingDg = null
    failPendingLookups('closed')
    if (meResolveTimer) {
      clearTimeout(meResolveTimer)
      meResolveTimer = null
    }
    if (s) {
      try { s.removeAllListeners?.('data') } catch {}
      try { s.removeAllListeners?.('error') } catch {}
      try { s.removeAllListeners?.('close') } catch {}
      try { s.destroy?.() } catch { try { s.end?.() } catch {} }
    }
  }

  function finishSessionWait(res) {
    if (meResolveTimer) {
      clearTimeout(meResolveTimer)
      meResolveTimer = null
    }
    if (sessionWait) {
      const done = sessionWait
      sessionWait = null
      done(res)
    }
  }

  function abortSam() {
    closeSocket()
    status = 'unreachable'
    if (startWait) {
      const done = startWait
      startWait = null
      done({ ok: false, status: 'unreachable' })
    }
    finishSessionWait({ ok: false, status: 'unreachable' })
  }

  function recordSeenKey(rec) {
    const stamp = rec.seq ?? rec.at ?? rec.ts ?? 0
    return `${rec.id}:${stamp}:${rec.sig ?? ''}`
  }

  function handleDatagram(headerLine, payloadBuf) {
    // 1. Live mesh tunnel binary frame (prefixed with 'NFK1' magic, <= 1536 B payload).
    if (isFrameMagic(payloadBuf)) {
      const parsed = samFrameParse(headerLine, payloadBuf)
      if (!parsed) {
        rejected++
        return
      }
      framesReceived++
      notePeer(parsed.destination, parsed.b32)
      const meta = { destination: parsed.destination, b32: parsed.b32, bytes: parsed.bytes }
      for (const fn of frameListeners) {
        try { fn(Buffer.from(parsed.frame), meta) } catch {}
      }
      return
    }

    // 2. Signed peer discovery record (JSON, <= 1536 B).
    if (payloadBuf.length > MAX_DISCOVERY_BYTES) {
      rejected++
      return
    }
    const parsed = samDatagramParse(headerLine, payloadBuf, { compat: cleanCompat, verifyRecord, now, difficulty })
    if (!parsed) {
      rejected++
      return
    }
    notePeer(parsed.destination)
    const rec = parsed.record
    if (rec.i2p && isValidB32(rec.i2p)) notePeer(null, rec.i2p)

    const key = recordSeenKey(rec)
    const old = records.get(rec.id)
    const newSeq = rec.seq ?? rec.at ?? rec.ts ?? 0
    const oldSeq = old ? (old.record.seq ?? old.record.at ?? old.record.ts ?? 0) : -1
    if (seen.has(key) || (old && oldSeq >= newSeq)) return

    if (seen.size >= maxSeenCap) seen.delete(seen.values().next().value)
    seen.add(key)

    pruneExpired()
    if (!old && records.size >= maxDisc) records.delete(records.keys().next().value)
    const ttlMs = (Number.isInteger(rec.ttl) ? rec.ttl : MAX_FLAT_AGE_MS / 1000) * 1000
    const atMs = rec.at ?? rec.ts ?? now()
    records.set(rec.id, { record: rec, signed: parsed.signed ?? null, expiresAt: atMs + ttlMs })
    discovered++
  }

  function handleNamingReply(params) {
    const rawName = params.NAME
    const normKey = rawName === 'ME' ? 'ME' : typeof rawName === 'string' ? rawName.toLowerCase() : null
    const result = params.RESULT
    const value = params.VALUE

    if (normKey === 'ME') {
      if (result === 'OK' && typeof value === 'string' && DEST_RE.test(value)) {
        localDestination = value
        localB32 = destinationToB32(value)
        if (localB32) knownPeers.delete(localB32)
        if (localB32) {
          lookupCache.set('ME', { destination: value, b32: localB32, expiresAt: now() + safeLookupTtl })
        }
      }
      finishSessionWait({ ok: true, status: 'ready', version: samVersion, b32: localB32, destination: localDestination })
    }

    const pending = normKey ? pendingLookups.get(normKey) : null
    if (!pending) return
    pendingLookups.delete(normKey)
    clearTimeout(pending.timer)

    if (result !== 'OK' || typeof value !== 'string' || !DEST_RE.test(value)) {
      for (const resolve of pending.waiters) resolve({ ok: false, name: normKey, reason: result || 'lookup-failed' })
      return
    }

    const derivedB32 = destinationToB32(value)
    if (!derivedB32) {
      for (const resolve of pending.waiters) resolve({ ok: false, name: normKey, reason: 'invalid-destination' })
      return
    }
    // Pin standard 52-char .b32.i2p lookups to their SHA-256 base32 hash so SAM cannot return a mismatched destination.
    if (/^[a-z2-7]{52}\.b32\.i2p$/.test(normKey) && derivedB32 !== normKey) {
      rejected++
      for (const resolve of pending.waiters) resolve({ ok: false, name: normKey, reason: 'b32-mismatch' })
      return
    }

    pruneExpired()
    if (lookupCache.size >= safeLookupCap && !lookupCache.has(normKey)) {
      lookupCache.delete(lookupCache.keys().next().value)
    }
    lookupCache.set(normKey, { destination: value, b32: derivedB32, expiresAt: now() + safeLookupTtl })
    if (normKey !== 'ME') notePeer(value, derivedB32)
    const out = { ok: true, name: normKey, destination: value, b32: derivedB32, cached: false }
    for (const resolve of pending.waiters) resolve(out)
  }

  function handleLine(line) {
    const parsed = parseSamLine(line)
    if (!parsed) {
      rejected++
      if (line.startsWith('DATAGRAM RECEIVED')) abortSam()
      return
    }
    if (parsed.verb === 'HELLO REPLY') {
      if (parsed.params.RESULT === 'OK') {
        samVersion = parsed.params.VERSION ?? null
        status = 'ready'
        try {
          sock?.write?.(samSessionCreate({ id: sessionId, destination: sessionDestination }))
        } catch {}
        if (!waitForSession && startWait) {
          const done = startWait
          startWait = null
          done({ ok: true, status: 'ready', version: samVersion })
        }
      } else {
        closeSocket()
        status = 'unreachable'
        if (startWait) {
          const done = startWait
          startWait = null
          done({ ok: false, status: 'unreachable' })
        }
        finishSessionWait({ ok: false, status: 'unreachable' })
      }
      return
    }
    if (parsed.verb === 'SESSION STATUS') {
      if (parsed.params.RESULT === 'OK') {
        sessionReady = true
        if (typeof parsed.params.DESTINATION === 'string' && DEST_RE.test(parsed.params.DESTINATION)) {
          localDestination = parsed.params.DESTINATION
          localB32 = destinationToB32(localDestination)
          if (localB32) knownPeers.delete(localB32)
        }
        // Ask SAM for our canonical public Destination (important on real SAM v3 where SESSION STATUS
        // returns the private key blob rather than the public destination).
        try {
          sock?.write?.(samNamingLookup('ME'))
        } catch {}
        if (sessionWait) {
          // Give NAMING REPLY NAME=ME a brief window to override with the public destination,
          // then resolve cleanly even on minimal mocks that do not reply to NAMING LOOKUP ME.
          meResolveTimer = setTimeout(() => {
            meResolveTimer = null
            finishSessionWait({ ok: true, status: 'ready', version: samVersion, b32: localB32, destination: localDestination })
          }, 30)
          meResolveTimer.unref?.()
        }
      } else {
        sessionReady = false
        abortSam()
      }
      return
    }
    if (parsed.verb === 'NAMING REPLY') {
      handleNamingReply(parsed.params)
      return
    }
    if (parsed.verb === 'DATAGRAM RECEIVED') {
      const sizeStr = parsed.params.SIZE
      if (typeof sizeStr !== 'string' || !/^\d{1,5}$/.test(sizeStr)) {
        rejected++
        abortSam()
        return
      }
      const size = Number(sizeStr)
      if (!Number.isInteger(size) || size < 0 || size > MAX_SKIP_DATAGRAM_BYTES) {
        rejected++
        abortSam()
        return
      }
      if (size === 0) {
        rejected++
        return
      }
      if (size > MAX_WIRE_DATAGRAM_BYTES) {
        rejected++
        pendingDg = { headerLine: null, size }
        return
      }
      pendingDg = { headerLine: line, size }
    }
  }

  function onData(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8')
    let pos = 0

    while (pos < buf.length && sock) {
      if (pendingDg) {
        if (pendingDg.headerLine === null) {
          const skip = Math.min(pendingDg.size, buf.length - pos)
          pendingDg.size -= skip
          pos += skip
          if (pendingDg.size === 0) pendingDg = null
          continue
        }
        const need = pendingDg.size - rawBuf.length
        if (buf.length - pos < need) {
          if (rawBuf.length + (buf.length - pos) > MAX_SAM_BUFFER_BYTES) {
            rejected++
            abortSam()
            return
          }
          rawBuf = rawBuf.length ? Buffer.concat([rawBuf, buf.subarray(pos)]) : Buffer.from(buf.subarray(pos))
          break
        }
        const payload = rawBuf.length ? Buffer.concat([rawBuf, buf.subarray(pos, pos + need)]) : buf.subarray(pos, pos + need)
        rawBuf = Buffer.alloc(0)
        pos += need
        const { headerLine } = pendingDg
        pendingDg = null
        handleDatagram(headerLine, payload)
        continue
      }
      const nl = buf.indexOf(0x0a, pos)
      if (nl === -1) {
        if (rawBuf.length + (buf.length - pos) > MAX_SAM_BUFFER_BYTES) {
          rejected++
          abortSam()
          return
        }
        rawBuf = rawBuf.length ? Buffer.concat([rawBuf, buf.subarray(pos)]) : Buffer.from(buf.subarray(pos))
        break
      }
      if (rawBuf.length + (nl - pos) > MAX_SAM_BUFFER_BYTES) {
        rejected++
        abortSam()
        return
      }
      let lineBuf = rawBuf.length ? Buffer.concat([rawBuf, buf.subarray(pos, nl)]) : buf.subarray(pos, nl)
      rawBuf = Buffer.alloc(0)
      pos = nl + 1
      if (lineBuf.length > 0 && lineBuf[lineBuf.length - 1] === 0x0d) lineBuf = lineBuf.subarray(0, lineBuf.length - 1)
      handleLine(lineBuf.toString('utf8'))
    }
  }

  function start() {
    if (cleanPort === null) {
      status = 'off'
      return Promise.resolve({ ok: false, status: 'off' })
    }
    if (status === 'ready' && sock && (!waitForSession || sessionReady)) {
      return Promise.resolve({ ok: true, status: 'ready', version: samVersion, b32: localB32, destination: localDestination })
    }
    closeSocket()
    clearTimers()
    localDestination = null
    localB32 = null
    samVersion = null
    status = 'connecting'

    return new Promise((resolve) => {
      let settled = false
      const finish = (res) => {
        if (settled) return
        settled = true
        clearTimers()
        startWait = null
        sessionWait = null
        resolve(res)
      }
      if (waitForSession) {
        sessionWait = finish
        startWait = null
      } else {
        startWait = finish
        sessionWait = null
      }

      const fail = () => {
        closeSocket()
        status = 'unreachable'
        finish({ ok: false, status: 'unreachable' })
      }

      addTimer(fail, safeTimeout)

      try {
        const connector = connectFn ?? ((o) => net.createConnection(o))
        const s = connector({ host, port: cleanPort })
        if (!s) return fail()
        sock = s
        s.on?.('data', onData)
        s.on?.('error', () => {
          if (!settled) fail()
          else {
            closeSocket()
            status = 'unreachable'
          }
        })
        s.on?.('close', () => {
          if (!settled) fail()
          else if (status === 'ready') {
            sock = null
            sessionReady = false
            failPendingLookups('closed')
            status = 'unreachable'
          }
        })
        const sendHello = () => {
          try {
            s.write?.(samHello())
          } catch {
            fail()
          }
        }
        if (s.connecting === false || (connectFn && typeof s.on === 'function' && s.readyState === 'open')) {
          sendHello()
        } else {
          let helloSent = false
          const trigger = () => {
            if (helloSent || settled) return
            helloSent = true
            sendHello()
          }
          s.once?.('connect', trigger)
          if (connectFn) queueMicrotask(() => { if (!helloSent && !settled && sock === s) trigger() })
        }
      } catch {
        fail()
      }
    })
  }

  function lookup(b32OrName) {
    if (typeof b32OrName !== 'string' || !LOOKUP_NAME_RE.test(b32OrName) || !I2P_NAME_RE.test(b32OrName)) {
      return Promise.resolve({ ok: false, name: String(b32OrName ?? ''), reason: 'invalid-name' })
    }
    const norm = b32OrName === 'ME' ? 'ME' : b32OrName.toLowerCase()
    if (norm.endsWith('.b32.i2p') && !isValidB32(norm)) {
      return Promise.resolve({ ok: false, name: norm, reason: 'invalid-b32' })
    }
    pruneExpired()
    const cached = lookupCache.get(norm)
    if (cached && cached.expiresAt >= now()) {
      return Promise.resolve({ ok: true, name: norm, destination: cached.destination, b32: cached.b32, cached: true })
    }
    if (status !== 'ready' || !sock) {
      return Promise.resolve({ ok: false, name: norm, reason: status })
    }

    const existing = pendingLookups.get(norm)
    if (existing) {
      return new Promise((resolve) => existing.waiters.push(resolve))
    }
    if (pendingLookups.size >= MAX_PENDING_LOOKUPS) {
      return Promise.resolve({ ok: false, name: norm, reason: 'lookup-busy' })
    }

    return new Promise((resolve) => {
      const entry = {
        waiters: [resolve],
        timer: setTimeout(() => {
          pendingLookups.delete(norm)
          for (const done of entry.waiters) done({ ok: false, name: norm, reason: 'timeout' })
        }, safeTimeout),
      }
      entry.timer.unref?.()
      pendingLookups.set(norm, entry)
      try {
        sock.write?.(samNamingLookup(norm))
      } catch {
        pendingLookups.delete(norm)
        clearTimeout(entry.timer)
        resolve({ ok: false, name: norm, reason: 'write-failed' })
      }
    })
  }

  async function sendFrame(destOrB32, frameBuf) {
    const buf = Buffer.isBuffer(frameBuf) ? frameBuf : frameBuf instanceof Uint8Array ? Buffer.from(frameBuf) : null
    if (!buf || buf.length === 0) {
      rejected++
      return { ok: false, reason: 'empty-frame' }
    }
    if (buf.length > MAX_FRAME_BYTES) {
      rejected++
      return { ok: false, reason: 'oversized' }
    }
    if (status !== 'ready' || !sock) {
      return { ok: false, reason: status }
    }
    if (typeof destOrB32 !== 'string' || hasControl(destOrB32)) {
      rejected++
      return { ok: false, reason: 'invalid-destination' }
    }

    let dest = null
    let b32 = null
    const lower = destOrB32.toLowerCase()
    if (isValidB32(lower) || lower.endsWith('.i2p')) {
      const resolved = await lookup(lower)
      if (!resolved.ok) return { ok: false, reason: resolved.reason }
      dest = resolved.destination
      b32 = resolved.b32
    } else if (DEST_RE.test(destOrB32)) {
      dest = destOrB32
      b32 = destinationToB32(dest)
    } else {
      rejected++
      return { ok: false, reason: 'invalid-destination' }
    }

    if (status !== 'ready' || !sock) {
      return { ok: false, reason: status }
    }
    try {
      const wire = samFrameSend(dest, buf)
      sock.write?.(wire)
      framesSent++
      notePeer(dest, b32)
      return { ok: true, bytes: buf.length, destination: dest, b32 }
    } catch {
      rejected++
      return { ok: false, reason: 'send-failed' }
    }
  }

  function onFrame(fn) {
    if (typeof fn !== 'function') throw new TypeError('i2p: onFrame listener must be a function')
    frameListeners.add(fn)
    return () => {
      frameListeners.delete(fn)
    }
  }

  function publishRecord(rec, targetDest) {
    const checked = validateDiscoveryRecord(rec, { compat: cleanCompat, verifyRecord, now, difficulty })
    if (!checked.ok) {
      rejected++
      return { ok: false, reason: checked.reason }
    }
    if (status !== 'ready' || !sock) {
      return { ok: false, reason: status }
    }
    const targets = targetDest !== undefined ? [targetDest] : destList
    if (targets.length === 0) {
      return { ok: false, reason: 'no-destination' }
    }
    let sent = 0
    for (const rawDest of targets) {
      let dest = rawDest
      if (typeof rawDest === 'string' && isValidB32(rawDest.toLowerCase())) {
        const lower = rawDest.toLowerCase()
        const cached = lookupCache.get(lower)
        const known = knownPeers.get(lower)
        dest = (cached && cached.expiresAt >= now() ? cached.destination : null) ?? known?.destination ?? null
        if (!dest) {
          rejected++
          continue
        }
      }
      try {
        const frame = samDatagramSend(dest, rec, { compat: cleanCompat, verifyRecord, now, difficulty })
        sock.write?.(frame)
        sent++
      } catch {
        rejected++
      }
    }
    if (sent === 0) return { ok: false, reason: 'send-failed' }
    published += sent
    return { ok: true, sent, bytes: checked.bytes }
  }

  function discover() {
    pruneExpired()
    return [...records.values()].map((e) => ({
      ...e.record,
      addrs: [...e.record.addrs],
      ...(e.signed ? { signed: { r: { ...e.signed.r, addrs: [...e.signed.r.addrs] }, s: e.signed.s } } : {}),
    }))
  }

  function addPeer(destOrB32) {
    if (typeof destOrB32 !== 'string') return false
    const lower = destOrB32.toLowerCase()
    if (isValidB32(lower)) return notePeer(null, lower) !== null
    if (DEST_RE.test(destOrB32)) return notePeer(destOrB32) !== null
    return false
  }

  function peers() {
    pruneExpired()
    return [...knownPeers.values()].map((p) => ({
      b32: p.b32,
      destination: p.destination,
      lastSeen: p.lastSeen,
    }))
  }

  function stats() {
    return {
      status,
      host,
      port: cleanPort,
      published,
      discovered,
      rejected,
      sessionReady,
      b32: localB32,
      destination: localDestination,
      framesSent,
      framesReceived,
      peerCount: knownPeers.size,
    }
  }

  function stop() {
    clearTimers()
    if (startWait) {
      const done = startWait
      startWait = null
      done({ ok: false, status: 'off' })
    }
    finishSessionWait({ ok: false, status: 'off' })
    closeSocket()
    localDestination = null
    localB32 = null
    status = 'off'
  }

  return {
    get b32() { return localB32 },
    get destination() { return localDestination },
    start,
    publishRecord,
    discover,
    lookup,
    sendFrame,
    onFrame,
    addPeer,
    peers,
    stats,
    stop,
  }
}

export function createI2pTransport(opts = {}) {
  return createI2pDiscovery({ waitForSession: true, ...opts })
}
