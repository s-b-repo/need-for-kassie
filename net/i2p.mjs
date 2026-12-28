// I2P SAM v3 discovery-only adapter.
//
// Strictly exchanges signed compact peer discovery records (net/records.mjs) over a local
// loopback SAM v3 bridge (127.0.0.1 or ::1). Gameplay packets (mesh-car, positions, chat,
// world-event, guild payloads) are NEVER accepted or transmitted over I2P.
//
// Opt-in only: when port is null/0/'' (or invalid), status stays 'off' and zero sockets open.
// If SAM is unreachable or refuses the handshake, start() degrades to status='unreachable'
// without throwing or disturbing multiplayer.
import net from 'node:net'
import { randomBytes } from 'node:crypto'
import { checkRecord } from './records.mjs'
import { usable } from './addr.mjs'

export const DEFAULT_I2P_PORT = 7656
export const MAX_DISCOVERY_BYTES = 1536
export const MAX_SAM_LINE_BYTES = 8192
export const MAX_SAM_BUFFER_BYTES = 16384
export const MAX_SKIP_DATAGRAM_BYTES = 65536

const HEX64 = /^[0-9a-f]{64}$/
const HEX16 = /^[0-9a-f]{16}$/
const VER_RE = /^\d+\.\d+$/
const VERB_RE = /^[A-Z][A-Z0-9_]*(?: [A-Z][A-Z0-9_]*){0,2}$/
const PARAM_KEY_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,47}$/
const SESSION_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/
const LOOKUP_NAME_RE = /^[A-Za-z0-9._-]{1,253}$/
const DEST_RE = /^[A-Za-z0-9+~=-]{16,1024}$/
const IPV4_PORT_RE = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/
const CTRL_RE = /[\x00-\x1f\x7f]/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

const ALLOWED_ENVELOPE_KEYS = new Set(['r', 's'])
const ALLOWED_RECORD_KEYS = new Set(['id', 'pow', 'seq', 'at', 'ttl', 'addrs', 'world', 'relay', 'compat', 'players'])
const ALLOWED_FLAT_KEYS = new Set(['id', 'pk', 'addrs', 'ts', 'sig', 'pow', 'seq', 'at', 'ttl', 'world', 'relay', 'compat', 'players'])
const FORBIDDEN_GAMEPLAY_KEYS = new Set([
  'car', 'cars', 'mesh-car', 'pos', 'position', 'x', 'y', 'z', 'h', 'vx', 'vz',
  'event', 'world-event', 'chat', 'msg', 'message', 'text', 'callout', 'rally',
  'guild', 'shots', 'dance', 'k', 'type', 'payload', 'data', 'state',
])

const MAX_FUTURE_MS = 120e3
const MAX_FLAT_AGE_MS = 3600e3
const MAX_ADDRS = 4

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
        }
    if (!clean.id || !HEX64.test(clean.id) || !checkPublicAddrs(clean.addrs)) {
      return { ok: false, reason: 'invalid-verified-record' }
    }
    if (compat && clean.compat && clean.compat !== compat) return { ok: false, reason: 'compat-mismatch' }
    const signed = {
      r: {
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
      },
      s: obj.s,
    }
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

export function createI2pDiscovery({
  host = '127.0.0.1',
  port = null,
  compat,
  topic,
  destination = null,
  destinations = [],
  verifyRecord,
  connectFn,
  now = Date.now,
  difficulty,
  timeoutMs = 1500,
  maxDiscovered = 256,
  maxSeen = 1024,
} = {}) {
  if (!isLoopbackHost(host)) {
    throw new RangeError('i2p: host must be loopback (127.0.0.1 or ::1)')
  }
  const cleanPort = cleanI2pPort(port)
  const cleanCompat = typeof compat === 'string' && /^[\w.:-]{1,48}$/.test(compat) ? compat : undefined
  const cleanTopic = typeof topic === 'string' && /^[A-Za-z0-9._:-]{1,64}$/.test(topic) ? topic : null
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

  let status = 'off'
  let sock = null
  let sessionReady = false
  let published = 0
  let discovered = 0
  let rejected = 0
  let rawBuf = Buffer.alloc(0)
  let pendingDg = null
  let timers = new Set()
  let startWait = null
  const seen = new Set()
  const records = new Map() // id -> { record, expiresAt }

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
  }

  function pruneExpired() {
    const t = now()
    for (const [id, entry] of records) {
      if (entry.expiresAt < t) records.delete(id)
    }
  }

  function closeSocket() {
    const s = sock
    sock = null
    sessionReady = false
    rawBuf = Buffer.alloc(0)
    pendingDg = null
    if (s) {
      try { s.removeAllListeners?.('data') } catch {}
      try { s.removeAllListeners?.('error') } catch {}
      try { s.removeAllListeners?.('close') } catch {}
      try { s.destroy?.() } catch { try { s.end?.() } catch {} }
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
  }

  function recordSeenKey(rec) {
    const stamp = rec.seq ?? rec.at ?? rec.ts ?? 0
    return `${rec.id}:${stamp}:${rec.sig ?? ''}`
  }

  function handleDatagram(headerLine, payloadBuf) {
    const parsed = samDatagramParse(headerLine, payloadBuf, { compat: cleanCompat, verifyRecord, now, difficulty })
    if (!parsed) {
      rejected++
      return
    }
    const rec = parsed.record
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

  function handleLine(line) {
    const parsed = parseSamLine(line)
    if (!parsed) {
      rejected++
      if (line.startsWith('DATAGRAM RECEIVED')) abortSam()
      return
    }
    if (parsed.verb === 'HELLO REPLY') {
      if (startWait) {
        const done = startWait
        startWait = null
        if (parsed.params.RESULT === 'OK') {
          status = 'ready'
          try {
            sock?.write?.(samSessionCreate({ id: sessionId, destination: 'TRANSIENT' }))
          } catch {}
          done({ ok: true, status: 'ready', version: parsed.params.VERSION ?? null })
        } else {
          closeSocket()
          status = 'unreachable'
          done({ ok: false, status: 'unreachable' })
        }
      }
      return
    }
    if (parsed.verb === 'SESSION STATUS') {
      if (parsed.params.RESULT === 'OK') {
        sessionReady = true
      } else {
        sessionReady = false
        abortSam()
      }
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
      if (size > MAX_DISCOVERY_BYTES) {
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
    if (status === 'ready' && sock) {
      return Promise.resolve({ ok: true, status: 'ready' })
    }
    closeSocket()
    clearTimers()
    status = 'connecting'

    return new Promise((resolve) => {
      let settled = false
      const finish = (res) => {
        if (settled) return
        settled = true
        clearTimers()
        startWait = null
        resolve(res)
      }
      startWait = finish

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
    for (const dest of targets) {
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

  function stats() {
    return { status, host, port: cleanPort, published, discovered, rejected, sessionReady }
  }

  function stop() {
    clearTimers()
    if (startWait) {
      const done = startWait
      startWait = null
      done({ ok: false, status: 'off' })
    }
    closeSocket()
    status = 'off'
  }

  return { start, publishRecord, discover, stats, stop }
}
