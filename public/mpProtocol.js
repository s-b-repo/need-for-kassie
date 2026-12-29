// Client-side multiplayer wire protocol builders, strict validators, sanitizers, and channel
// routing for Need for Kassie's serverless P2P world-events (browser + Node safe, zero DOM).
//
// Aligned 1-to-1 with net/protocol.mjs:
//   - All mp-* events carry v: 1, optional eid (for reliable/dedup), optional map stamp, <= 960 bytes UTF-8 JSON
//   - Strict fail-closed prototype-pollution guard (including arrays) & depth <= 5
//   - XSS / control / bidi-override / unsafe URI scheme sanitization
//   - Per-channel classification ('gameplay' | 'social' | 'control') + moderation gate classification
//   - Deterministic coordinator election (electCoordinator) for host-disconnect failover

export const MP_PROTOCOL_VERSION = 1
export const MAX_MP_EVENT_BYTES = 960
export const MAX_COORD = 200_000
export const MAX_CHAT_LEN = 80

const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const PEER_ID_RE = /^[A-Za-z0-9_:-]{3,64}$/
const EVENT_ID_RE = /^[0-9a-fA-F]{6,24}$/
const MATCH_ID_RE = /^[0-9a-fA-F]{8,16}$/
const COURSE_ID_RE = /^[A-Za-z0-9_-]{1,32}$/
const CTRL_BIDI_RE = /[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi
const encoder = new TextEncoder()

export const MP_EVENT_CHANNELS = Object.freeze({
  'mp-race-host': 'gameplay',
  'mp-race-join': 'gameplay',
  'mp-race-leave': 'gameplay',
  'mp-race-go': 'gameplay',
  'mp-race-prog': 'gameplay',
  'mp-race-fin': 'gameplay',
  'mp-race-witness': 'gameplay',
  'mp-duel-req': 'gameplay',
  'mp-duel-ans': 'gameplay',
  'mp-duel-go': 'gameplay',
  'mp-duel-end': 'gameplay',
  'mp-crown-start': 'gameplay',
  'mp-crown-join': 'gameplay',
  'mp-crown-take': 'gameplay',
  'mp-crown-score': 'gameplay',
  'mp-crown-end': 'gameplay',
  'mp-convoy-inv': 'gameplay',
  'mp-convoy-mem': 'gameplay',
  'mp-convoy-gps': 'gameplay',
  'mp-convoy-rally': 'gameplay',
  'mp-shunt': 'gameplay',
  'mp-spin-hype': 'social',
  'mp-chat': 'social',
  'mp-horn': 'social',
  'mp-ping': 'control',
  'mp-ack': 'control',
  'mp-sync-req': 'control',
  'mp-sync-res': 'control',
})

export const RELIABLE_TYPES = new Set([
  'mp-race-host',
  'mp-race-join',
  'mp-race-go',
  'mp-race-fin',
  'mp-duel-req',
  'mp-duel-ans',
  'mp-duel-go',
  'mp-duel-end',
  'mp-crown-start',
  'mp-crown-take',
  'mp-crown-end',
  'mp-convoy-inv',
])

const INVITE_TYPES = new Set([
  'mp-race-host',
  'mp-race-join',
  'mp-duel-req',
  'mp-duel-ans',
  'mp-crown-start',
  'mp-crown-join',
  'mp-convoy-inv',
  'mp-convoy-mem',
  'mp-convoy-rally',
])

const CHAT_TYPES = new Set(['mp-chat', 'mp-horn', 'callout', 'guild-callout'])

export function hasUnsafeKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasUnsafeKeys(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasUnsafeKeys(v[k], depth + 1)) return true
  }
  return false
}

export function byteLength(v) {
  try {
    const s = typeof v === 'string' ? v : JSON.stringify(v)
    return encoder.encode(s).length
  } catch {
    return Infinity
  }
}

export function sanitizeText(raw, maxLen = MAX_CHAT_LEN) {
  if (typeof raw !== 'string') return ''
  const cleaned = raw
    .replace(CTRL_BIDI_RE, '')
    .replace(UNSAFE_SCHEME_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
  const escaped = cleaned.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return escaped.length <= maxLen ? escaped : escaped.slice(0, maxLen).trimEnd()
}

export const sanitizeChat = (raw) => sanitizeText(raw, MAX_CHAT_LEN)

export function cleanPeerId(id) {
  if (typeof id !== 'string') return null
  const s = id.trim()
  if (!s || BAD_KEYS.has(s) || !PEER_ID_RE.test(s)) return null
  return s
}

export function cleanMatchId(id) {
  if (typeof id !== 'string') return null
  const s = id.trim().toLowerCase()
  return MATCH_ID_RE.test(s) ? s : null
}

export function cleanEid(eid) {
  if (typeof eid !== 'string') return null
  const s = eid.trim().toLowerCase()
  return EVENT_ID_RE.test(s) ? s : null
}

let eidSeq = 0
export function makeHexId(len = 12, random = Math.random) {
  eidSeq = (eidSeq + 1) & 0xffff
  let out = eidSeq.toString(16).padStart(4, '0')
  while (out.length < len) {
    out += Math.floor((Number(random()) || 0) * 0x10000)
      .toString(16)
      .padStart(4, '0')
  }
  return out.slice(0, len)
}

export const makeMatchId = (random = Math.random) => makeHexId(12, random)
export const makeEid = (random = Math.random) => makeHexId(10, random)

export function roundNum(v, min, max, decimals = 2) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  if (v < min || v > max) return null
  const f = 10 ** decimals
  return Math.round(v * f) / f
}

export function checkInt(v, min, max) {
  if (!Number.isInteger(v) || v < min || v > max) return null
  return v
}

export function channelOf(type) {
  return typeof type === 'string' && Object.prototype.hasOwnProperty.call(MP_EVENT_CHANNELS, type)
    ? MP_EVENT_CHANNELS[type]
    : 'legacy'
}

export function isReliableType(type) {
  return RELIABLE_TYPES.has(type)
}

// Which moderation.js check applies to an incoming world event type:
//   'chat'     -> mod.allowMessage(from) (mute + block)
//   'invite'   -> mod.allowInvite(from) (block only)
//   'car'      -> mod.allowCar(from) (hide + block)
//   'gameplay' -> mod.allowInvite(from) (block only; muting chat must not break active races/crown!)
export function moderationGateOf(type) {
  if (CHAT_TYPES.has(type)) return 'chat'
  if (type === 'mp-spin-hype') return 'car'
  if (INVITE_TYPES.has(type)) return 'invite'
  if (typeof type === 'string' && type.startsWith('mp-')) return 'gameplay'
  return 'chat'
}

// Deterministic host/coordinator election across peers: lowest live peerId in participants.
export function electCoordinator(participants, liveMembers = null) {
  const live = liveMembers instanceof Set ? liveMembers : Array.isArray(liveMembers) ? new Set(liveMembers) : null
  const list = []
  for (const raw of participants ?? []) {
    const id = cleanPeerId(raw)
    if (!id) continue
    if (live && !live.has(id)) continue
    if (!list.includes(id)) list.push(id)
  }
  list.sort()
  return list[0] ?? null
}

function cleanPeerList(arr, minLen, maxLen) {
  if (!Array.isArray(arr) || arr.length < minLen || arr.length > maxLen) return null
  const out = []
  for (const item of arr) {
    const id = cleanPeerId(item)
    if (!id || out.includes(id)) return null
    out.push(id)
  }
  return out
}

function cleanScoreMap(obj, maxEntries = 24, maxVal = 9999, isFloat = false) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || hasUnsafeKeys(obj)) return null
  const keys = Object.keys(obj)
  if (keys.length > maxEntries) return null
  const out = Object.create(null)
  for (const k of keys) {
    const id = cleanPeerId(k)
    if (!id) return null
    const val = isFloat ? roundNum(obj[k], 0, maxVal, 3) : checkInt(obj[k], 0, maxVal)
    if (val === null) return null
    out[id] = val
  }
  return out
}

function cleanPts(arr) {
  if (!Array.isArray(arr) || arr.length < 2 || arr.length > 8) return null
  const out = []
  for (const p of arr) {
    if (!Array.isArray(p) || p.length !== 2) return null
    const x = roundNum(p[0], -MAX_COORD, MAX_COORD, 1)
    const z = roundNum(p[1], -MAX_COORD, MAX_COORD, 1)
    if (x === null || z === null) return null
    out.push([x, z])
  }
  return out
}

export function validateMpEvent(raw, { expectedMap = null } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not-object' }
  if (hasUnsafeKeys(raw)) return { ok: false, error: 'unsafe-key' }
  if (byteLength(raw) > MAX_MP_EVENT_BYTES) return { ok: false, error: 'oversized' }

  const type = raw.type
  if (typeof type !== 'string' || !Object.prototype.hasOwnProperty.call(MP_EVENT_CHANNELS, type)) {
    return { ok: false, error: 'unknown-type' }
  }
  if (raw.v !== undefined && raw.v !== MP_PROTOCOL_VERSION) return { ok: false, error: 'bad-version' }
  if (expectedMap !== null) {
    if (typeof raw.map !== 'string' || raw.map !== expectedMap) return { ok: false, error: 'bad-map' }
  } else if (raw.map !== undefined && (typeof raw.map !== 'string' || !raw.map || raw.map.length > 64)) {
    return { ok: false, error: 'bad-map' }
  }

  const base = { type, v: MP_PROTOCOL_VERSION }
  if (typeof raw.map === 'string' && raw.map) base.map = raw.map
  if (raw.eid !== undefined) {
    const eid = cleanEid(raw.eid)
    if (!eid) return { ok: false, error: 'bad-eid' }
    base.eid = eid
  }
  if (raw.to !== undefined) {
    const to = cleanPeerId(raw.to)
    if (!to) return { ok: false, error: 'bad-to' }
    base.to = to
  }

  const fail = (error) => ({ ok: false, error })
  const finish = (ev) => (byteLength(ev) <= MAX_MP_EVENT_BYTES ? { ok: true, event: ev, channel: channelOf(type) } : fail('oversized'))

  switch (type) {
    case 'mp-race-host': {
      const id = cleanMatchId(raw.id)
      const name = sanitizeText(raw.name, 40)
      const waitS = checkInt(raw.waitS, 5, 45)
      if (!id || !name || waitS === null) return fail('invalid-race-host')
      const ev = { ...base, id, name, waitS }
      if (raw.courseId !== undefined) {
        if (typeof raw.courseId !== 'string' || !COURSE_ID_RE.test(raw.courseId)) return fail('invalid-courseId')
        ev.courseId = raw.courseId
      }
      if (raw.pts !== undefined) {
        const pts = cleanPts(raw.pts)
        if (!pts) return fail('invalid-pts')
        ev.pts = pts
      }
      if (!ev.courseId && !ev.pts) return fail('missing-course')
      if (raw.laps !== undefined) {
        const laps = checkInt(raw.laps, 1, 5)
        if (laps === null) return fail('invalid-laps')
        ev.laps = laps
      }
      if (raw.contact !== undefined) ev.contact = !!raw.contact
      if (raw.heat !== undefined) ev.heat = !!raw.heat
      if (raw.pot !== undefined) {
        const pot = checkInt(raw.pot, 0, 2500)
        if (pot === null) return fail('invalid-pot')
        ev.pot = pot
      }
      return finish(ev)
    }

    case 'mp-race-join': {
      const id = cleanMatchId(raw.id)
      if (!id || typeof raw.ready !== 'boolean') return fail('invalid-race-join')
      const ev = { ...base, id, ready: raw.ready }
      if (raw.vIdx !== undefined) {
        const vIdx = checkInt(raw.vIdx, 0, 21)
        if (vIdx === null) return fail('invalid-vIdx')
        ev.vIdx = vIdx
      }
      return finish(ev)
    }

    case 'mp-race-leave': {
      const id = cleanMatchId(raw.id)
      if (!id) return fail('invalid-race-leave')
      const ev = { ...base, id }
      if (raw.why !== undefined) {
        if (raw.why !== 'forfeit' && raw.why !== 'cancel') return fail('invalid-why')
        ev.why = raw.why
      }
      return finish(ev)
    }

    case 'mp-race-go': {
      const id = cleanMatchId(raw.id)
      const delayMs = checkInt(raw.delayMs, 1500, 6000)
      const grid = cleanPeerList(raw.grid, 1, 16)
      if (!id || delayMs === null || !grid) return fail('invalid-race-go')
      const ev = { ...base, id, delayMs, grid }
      if (raw.seed !== undefined) {
        const seed = checkInt(raw.seed, 0, 0x7fffffff)
        if (seed === null) return fail('invalid-seed')
        ev.seed = seed
      }
      return finish(ev)
    }

    case 'mp-race-prog': {
      const id = cleanMatchId(raw.id)
      const gate = checkInt(raw.gate, 0, 64)
      const s = roundNum(raw.s, 0, MAX_COORD, 1)
      const t = roundNum(raw.t, 0, 3600, 3)
      if (!id || gate === null || s === null || t === null) return fail('invalid-race-prog')
      return finish({ ...base, id, gate, s, t })
    }

    case 'mp-race-fin': {
      const id = cleanMatchId(raw.id)
      const t = roundNum(raw.t, 0, 3600, 3)
      if (!id || t === null) return fail('invalid-race-fin')
      if (!raw.dnf && t < 1) return fail('invalid-race-fin-time')
      const ev = { ...base, id, t }
      if (raw.dnf === true) ev.dnf = true
      return finish(ev)
    }

    case 'mp-race-witness': {
      const id = cleanMatchId(raw.id)
      const order = cleanPeerList(raw.order, 1, 16)
      const times = cleanScoreMap(raw.times, 16, 3600, true)
      if (!id || !order || !times) return fail('invalid-race-witness')
      return finish({ ...base, id, order, times })
    }

    case 'mp-duel-req': {
      const id = cleanMatchId(raw.id)
      const stake = checkInt(raw.stake, 0, 5000)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      const h = roundNum(raw.h, -100, 100, 3)
      if (!id || !base.to || (raw.mode !== 'outrun' && raw.mode !== 'drag') || stake === null || x === null || z === null || h === null) {
        return fail('invalid-duel-req')
      }
      return finish({ ...base, id, mode: raw.mode, stake, x, z, h })
    }

    case 'mp-duel-ans': {
      const id = cleanMatchId(raw.id)
      if (!id || !base.to || typeof raw.ok !== 'boolean') return fail('invalid-duel-ans')
      const ev = { ...base, id, ok: raw.ok }
      if (raw.mode !== undefined) {
        if (raw.mode !== 'outrun' && raw.mode !== 'drag') return fail('invalid-mode')
        ev.mode = raw.mode
      }
      if (raw.stake !== undefined) {
        const stake = checkInt(raw.stake, 0, 5000)
        if (stake === null) return fail('invalid-stake')
        ev.stake = stake
      }
      return finish(ev)
    }

    case 'mp-duel-go': {
      const id = cleanMatchId(raw.id)
      const delayMs = checkInt(raw.delayMs, 1000, 5000)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      const h = roundNum(raw.h, -100, 100, 3)
      if (!id || !base.to || (raw.mode !== 'outrun' && raw.mode !== 'drag') || delayMs === null || x === null || z === null || h === null) {
        return fail('invalid-duel-go')
      }
      const ev = { ...base, id, mode: raw.mode, delayMs, x, z, h }
      if (raw.len !== undefined) {
        const len = checkInt(raw.len, 150, 1200)
        if (len === null) return fail('invalid-len')
        ev.len = len
      }
      return finish(ev)
    }

    case 'mp-duel-end': {
      const id = cleanMatchId(raw.id)
      if (!id || !base.to || !['win', 'forfeit', 'draw', 'foul'].includes(raw.why)) return fail('invalid-duel-end')
      const ev = { ...base, id, why: raw.why }
      if (raw.t !== undefined) {
        const t = roundNum(raw.t, 0, 3600, 3)
        if (t === null) return fail('invalid-time')
        ev.t = t
      }
      return finish(ev)
    }

    case 'mp-crown-start': {
      const id = cleanMatchId(raw.id)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      const r = checkInt(raw.r, 300, 1500)
      const durS = checkInt(raw.durS, 60, 300)
      if (!id || x === null || z === null || r === null || durS === null) return fail('invalid-crown-start')
      return finish({ ...base, id, x, z, r, durS })
    }

    case 'mp-crown-join': {
      const id = cleanMatchId(raw.id)
      if (!id) return fail('invalid-crown-join')
      return finish({ ...base, id })
    }

    case 'mp-crown-take': {
      const id = cleanMatchId(raw.id)
      const seq = checkInt(raw.seq, 0, 9999)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      const holder = raw.holder === null ? null : cleanPeerId(raw.holder)
      if (!id || seq === null || x === null || z === null || (raw.holder !== null && !holder)) {
        return fail('invalid-crown-take')
      }
      const ev = { ...base, id, holder, seq, x, z }
      if (raw.prev !== undefined) {
        const prev = raw.prev === null ? null : cleanPeerId(raw.prev)
        if (raw.prev !== null && !prev) return fail('invalid-prev')
        ev.prev = prev
      }
      if (raw.drop === true) ev.drop = true
      return finish(ev)
    }

    case 'mp-crown-score': {
      const id = cleanMatchId(raw.id)
      const pts = cleanScoreMap(raw.pts, 24, 9999, false)
      if (!id || !pts) return fail('invalid-crown-score')
      const ev = { ...base, id, pts }
      if (raw.leftS !== undefined) {
        const leftS = checkInt(raw.leftS, 0, 300)
        if (leftS === null) return fail('invalid-leftS')
        ev.leftS = leftS
      }
      return finish(ev)
    }

    case 'mp-crown-end': {
      const id = cleanMatchId(raw.id)
      const pts = cleanScoreMap(raw.pts, 24, 9999, false)
      const winner = raw.winner === null ? null : cleanPeerId(raw.winner)
      if (!id || !pts || (raw.winner !== null && !winner)) return fail('invalid-crown-end')
      return finish({ ...base, id, winner, pts })
    }

    case 'mp-convoy-inv': {
      const id = cleanMatchId(raw.id)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      if (!id || !base.to || x === null || z === null) return fail('invalid-convoy-inv')
      const ev = { ...base, id, x, z }
      if (raw.name !== undefined) {
        const name = sanitizeText(raw.name, 32)
        if (name) ev.name = name
      }
      return finish(ev)
    }

    case 'mp-convoy-mem': {
      const id = cleanMatchId(raw.id)
      if (!id || typeof raw.join !== 'boolean') return fail('invalid-convoy-mem')
      const ev = { ...base, id, join: raw.join }
      if (raw.leader !== undefined) {
        const leader = cleanPeerId(raw.leader)
        if (!leader) return fail('invalid-leader')
        ev.leader = leader
      }
      return finish(ev)
    }

    case 'mp-convoy-gps': {
      const id = cleanMatchId(raw.id)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      if (!id || x === null || z === null) return fail('invalid-convoy-gps')
      const ev = { ...base, id, x, z }
      if (raw.label !== undefined) {
        const label = sanitizeText(raw.label, 40)
        if (label) ev.label = label
      }
      return finish(ev)
    }

    case 'mp-convoy-rally': {
      const id = cleanMatchId(raw.id)
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      if (!id || x === null || z === null) return fail('invalid-convoy-rally')
      return finish({ ...base, id, x, z })
    }

    case 'mp-spin-hype': {
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      const score = checkInt(raw.score, 0, 100000)
      if (x === null || z === null || score === null) return fail('invalid-spin-hype')
      const ev = { ...base, x, z, score }
      if (raw.combo !== undefined) {
        const combo = checkInt(raw.combo, 0, 99)
        if (combo === null) return fail('invalid-combo')
        ev.combo = combo
      }
      return finish(ev)
    }

    case 'mp-chat': {
      if (raw.kind !== 'quick' && raw.kind !== 'text') return fail('invalid-chat-kind')
      const ev = { ...base, kind: raw.kind }
      if (raw.kind === 'quick') {
        const q = checkInt(raw.q, 0, 15)
        if (q === null) return fail('invalid-quick-index')
        ev.q = q
      } else {
        const text = sanitizeChat(raw.text)
        if (!text) return fail('empty-chat')
        ev.text = text
      }
      if (raw.x !== undefined || raw.z !== undefined) {
        const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
        const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
        if (x === null || z === null) return fail('invalid-chat-coords')
        ev.x = x
        ev.z = z
      }
      return finish(ev)
    }

    case 'mp-horn': {
      const x = roundNum(raw.x, -MAX_COORD, MAX_COORD, 1)
      const z = roundNum(raw.z, -MAX_COORD, MAX_COORD, 1)
      if (!['hoot', 'brights', 'hazard', 'whistle'].includes(raw.kind) || x === null || z === null) {
        return fail('invalid-horn')
      }
      return finish({ ...base, kind: raw.kind, x, z })
    }

    case 'mp-shunt': {
      const dvx = roundNum(raw.dvx, -14, 14, 2)
      const dvz = roundNum(raw.dvz, -14, 14, 2)
      const dw = roundNum(raw.dw, -3, 3, 2)
      const dmg = roundNum(raw.dmg, 0, 0.35, 3)
      const rel = roundNum(raw.rel, 0, 60, 2)
      if (!base.to || dvx === null || dvz === null || dw === null || dmg === null || rel === null || typeof raw.shunt !== 'boolean') {
        return fail('invalid-shunt')
      }
      return finish({ ...base, dvx, dvz, dw, dmg, shunt: raw.shunt, rel })
    }

    case 'mp-ping':
    case 'mp-ack':
    case 'mp-sync-req':
    case 'mp-sync-res': {
      // Pass through bounded control events safely once unsafe keys & byte cap are verified.
      return finish({ ...raw, ...base })
    }

    default:
      return fail('unknown-type')
  }
}

// Helper to build a validated, stamped outbound mp-* event (adds v:1 and eid when reliable).
export function buildMpEvent(type, payload = {}, { map = null, random = Math.random } = {}) {
  const raw = { ...payload, type, v: MP_PROTOCOL_VERSION }
  if (map) raw.map = map
  if (isReliableType(type) && !raw.eid) raw.eid = makeEid(random)
  const check = validateMpEvent(raw, { expectedMap: map ?? null })
  return check.ok ? check.event : null
}

// Per-peer per-channel token-bucket rate limiter (client-side defense-in-depth).
export function createPeerRateLimiter({ now = Date.now } = {}) {
  const LIMITS = {
    gameplay: [8, 20],
    social: [2, 6],
    control: [6, 12],
    legacy: [4, 10],
  }
  const buckets = new Map()
  return {
    allow(peerId, channel = 'gameplay') {
      const id = cleanPeerId(peerId)
      if (!id) return false
      const [rate, burst] = LIMITS[channel] ?? LIMITS.legacy
      const key = `${id}:${channel}`
      const t = now()
      let b = buckets.get(key)
      if (!b) {
        if (buckets.size >= 512) buckets.delete(buckets.keys().next().value)
        b = { tokens: burst, at: t }
        buckets.set(key, b)
      }
      b.tokens = Math.min(burst, b.tokens + ((t - b.at) / 1000) * rate)
      b.at = t
      if (b.tokens < 1) return false
      b.tokens -= 1
      return true
    },
    forget(peerId) {
      for (const k of [...buckets.keys()]) if (k.startsWith(peerId + ':')) buckets.delete(k)
    },
    clear() {
      buckets.clear()
    },
  }
}
