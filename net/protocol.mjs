// Structured multiplayer event protocol & fail-closed validator/sanitizer (Node + pure JS).
//
// Validates every `mp-*` event traveling inside `mesh-world-event` before the mesh broadcasts
// or delivers it to any page:
//   - strict JSON byte cap (<= MAX_MP_EVENT_BYTES = 960 B, safely inside 1024 B event cap & 2048 B WS cap)
//   - fail-closed nesting depth (<= MAX_MP_DEPTH = 5) and prototype-key rejection (objects & arrays)
//   - strict per-type schema validation with bounded finite numbers & capped arrays
//   - XSS / control-char / bidi-override / unsafe-URI-scheme sanitization on all text fields
//   - per-channel rate-limit classification: 'gameplay' | 'social' | 'control' | 'legacy'
//   - deterministic coordinator election for host-disconnect handover
export const PROTOCOL_VERSION = 1
export const MAX_MP_EVENT_BYTES = 960
export const MAX_MP_DEPTH = 5

const HEX64 = /^[0-9a-f]{64}$/
const ID_RE = /^[A-Za-z0-9_-]{3,24}$/
const EID_RE = /^[A-Za-z0-9_-]{4,16}$/
const COURSE_RE = /^[A-Za-z0-9_.:-]{1,32}$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const CTRL_RE = /[\x00-\x1f\x7f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
const UNSAFE_SCHEME_RE = /\b(?:javascript|vbscript|data)\s*:/gi
const WORLD_LIM = 2e5

export const MP_CHANNELS = Object.freeze({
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
  'mp-chat': 'social',
  'mp-horn': 'social',
  'mp-spin-hype': 'social',
  'mp-ping': 'control',
  'mp-ack': 'control',
  'mp-sync-req': 'control',
  'mp-sync-res': 'control',
})

export const MP_TYPES = new Set(Object.keys(MP_CHANNELS))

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

export function channelOf(type) {
  if (typeof type !== 'string') return 'legacy'
  return MP_CHANNELS[type] ?? 'legacy'
}

export function isMpType(type) {
  return typeof type === 'string' && MP_TYPES.has(type)
}

export function hasUnsafeKey(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > MAX_MP_DEPTH) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasUnsafeKey(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasUnsafeKey(v[k], depth + 1)) return true
  }
  return false
}

export function sanitizeText(raw, maxLen = 80) {
  if (typeof raw !== 'string') return ''
  const cleaned = raw
    .replace(CTRL_RE, '')
    .replace(UNSAFE_SCHEME_RE, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length <= maxLen ? cleaned : cleaned.slice(0, maxLen).trimEnd()
}

const finite = (v, lo, hi, dec = 2) => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) return null
  const m = 10 ** dec
  return Math.round(v * m) / m
}
const intIn = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null)
const boolOpt = (v, fallback) => (v === undefined ? fallback : typeof v === 'boolean' ? v : null)
const peerIdOk = (v) => typeof v === 'string' && HEX64.test(v)
const idOk = (v) => typeof v === 'string' && ID_RE.test(v)

function cleanPoints(pts) {
  if (!Array.isArray(pts) || pts.length < 2 || pts.length > 12) return null
  const out = []
  for (const p of pts) {
    let x, z
    if (Array.isArray(p) && p.length === 2) {
      x = finite(p[0], -WORLD_LIM, WORLD_LIM, 1)
      z = finite(p[1], -WORLD_LIM, WORLD_LIM, 1)
      if (x === null || z === null) return null
      out.push([x, z])
    } else if (p && typeof p === 'object' && !Array.isArray(p)) {
      x = finite(p.x, -WORLD_LIM, WORLD_LIM, 1)
      z = finite(p.z, -WORLD_LIM, WORLD_LIM, 1)
      if (x === null || z === null) return null
      out.push({ x, z })
    } else return null
  }
  return out
}

function cleanPeerNumMap(obj, lo, hi, maxEntries = 16, integer = false) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null
  const keys = Object.keys(obj)
  if (keys.length > maxEntries) return null
  const out = {}
  for (const k of keys) {
    if (!peerIdOk(k)) return null
    const val = integer ? intIn(obj[k], lo, hi) : finite(obj[k], lo, hi, 2)
    if (val === null) return null
    out[k] = val
  }
  return out
}

function cleanPeerList(arr, minLen = 1, maxLen = 16) {
  if (!Array.isArray(arr) || arr.length < minLen || arr.length > maxLen) return null
  const out = []
  const seen = new Set()
  for (const id of arr) {
    if (!peerIdOk(id) || seen.has(id)) return null
    seen.add(id)
    out.push(id)
  }
  return out
}

function validatePayload(type, ev, base) {
  const err = (msg) => ({ ok: false, error: `${type}: ${msg}` })

  // ---- Street Races ----
  if (type === 'mp-race-host') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const name = sanitizeText(ev.name ?? '', 40)
    if (!name) return err('name required')
    const out = { ...base, id, name }
    if (ev.courseId !== undefined) {
      if (typeof ev.courseId !== 'string' || !COURSE_RE.test(ev.courseId)) return err('invalid courseId')
      out.courseId = ev.courseId
    }
    const pts = ev.pts ?? ev.checkpoints
    if (pts !== undefined) {
      const cp = cleanPoints(pts)
      if (!cp) return err('invalid checkpoints')
      out.pts = cp
    }
    if (ev.laps !== undefined) {
      const laps = intIn(ev.laps, 1, 5)
      if (laps === null) return err('invalid laps')
      out.laps = laps
    }
    for (const bk of ['contact', 'heat', 'traffic']) {
      if (ev[bk] !== undefined) {
        if (typeof ev[bk] !== 'boolean') return err(`invalid ${bk}`)
        out[bk] = ev[bk]
      }
    }
    const pot = ev.pot ?? ev.stake
    if (pot !== undefined) {
      const n = intIn(pot, 0, 50000)
      if (n === null) return err('invalid pot')
      out.pot = n
    }
    const waitS = ev.waitS ?? ev.startsIn
    if (waitS !== undefined) {
      const n = intIn(waitS, 3, 60)
      if (n === null) return err('invalid waitS')
      out.waitS = n
    }
    if (ev.x !== undefined || ev.z !== undefined) {
      const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1), z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
      if (x === null || z === null) return err('invalid coords')
      out.x = x; out.z = z
    }
    if (ev.h !== undefined) {
      const h = finite(ev.h, -100, 100, 3)
      if (h === null) return err('invalid heading')
      out.h = h
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-race-join') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const ready = boolOpt(ev.ready, true)
    if (ready === null) return err('invalid ready')
    const out = { ...base, id, ready }
    const vIdx = ev.vIdx ?? ev.vehicle
    if (vIdx !== undefined) {
      const n = intIn(vIdx, 0, 31)
      if (n === null) return err('invalid vehicle')
      out.vIdx = n
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-race-leave') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const out = { ...base, id }
    const why = ev.why ?? ev.reason
    if (why !== undefined) {
      if (why !== 'forfeit' && why !== 'cancel' && why !== 'disconnect') return err('invalid why')
      out.why = why
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-race-go') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const delayMs = intIn(ev.delayMs ?? ev.goInMs, 500, 8000)
    if (delayMs === null) return err('invalid delayMs')
    const grid = cleanPeerList(ev.grid, 1, 16)
    if (!grid) return err('invalid grid')
    const out = { ...base, id, delayMs, grid }
    if (ev.seed !== undefined) {
      const seed = intIn(ev.seed, 0, 0x7fffffff)
      if (seed === null) return err('invalid seed')
      out.seed = seed
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-race-prog') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const gate = intIn(ev.gate ?? ev.cp, 0, 128)
    const s = finite(ev.s ?? 0, 0, WORLD_LIM, 1)
    const t = finite(ev.t ?? (ev.elapsedMs != null ? ev.elapsedMs / 1000 : 0), 0, 7200, 3)
    if (gate === null || s === null || t === null) return err('invalid progress')
    const out = { ...base, id, gate, s, t }
    if (ev.lap !== undefined) {
      const lap = intIn(ev.lap, 1, 5)
      if (lap === null) return err('invalid lap')
      out.lap = lap
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-race-fin') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const t = finite(ev.t ?? (ev.timeMs != null ? ev.timeMs / 1000 : null), 0, 7200, 3)
    const dnf = boolOpt(ev.dnf, false)
    if (t === null || dnf === null) return err('invalid finish')
    const out = { ...base, id, t }
    if (dnf) out.dnf = true
    return { ok: true, event: out }
  }

  if (type === 'mp-race-witness') {
    const id = ev.id ?? ev.raceId
    if (!idOk(id)) return err('invalid race id')
    const order = cleanPeerList(ev.order, 1, 16)
    const times = cleanPeerNumMap(ev.times ?? {}, 0, 7200, 16, false)
    if (!order || !times) return err('invalid witness')
    return { ok: true, event: { ...base, id, order, times } }
  }

  // ---- Instant P2P Duels ----
  if (type === 'mp-duel-req') {
    const id = ev.id ?? ev.duelId
    if (!idOk(id)) return err('invalid duel id')
    if (ev.mode !== 'outrun' && ev.mode !== 'drag') return err('invalid mode')
    const stake = intIn(ev.stake ?? 0, 0, 25000)
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    const h = finite(ev.h ?? 0, -100, 100, 3)
    if (stake === null || x === null || z === null || h === null) return err('invalid duel params')
    const out = { ...base, id, mode: ev.mode, stake, x, z, h }
    if (ev.len !== undefined || ev.dist !== undefined) {
      const len = intIn(ev.len ?? ev.dist, 100, 2000)
      if (len === null) return err('invalid len')
      out.len = len
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-duel-ans') {
    const id = ev.id ?? ev.duelId
    if (!idOk(id)) return err('invalid duel id')
    const ok = boolOpt(ev.ok ?? ev.accept, null)
    if (ok === null) return err('invalid ok')
    const out = { ...base, id, ok }
    if (ev.mode !== undefined) {
      if (ev.mode !== 'outrun' && ev.mode !== 'drag') return err('invalid mode')
      out.mode = ev.mode
    }
    if (ev.stake !== undefined) {
      const stake = intIn(ev.stake, 0, 25000)
      if (stake === null) return err('invalid stake')
      out.stake = stake
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-duel-go') {
    const id = ev.id ?? ev.duelId
    if (!idOk(id)) return err('invalid duel id')
    if (ev.mode !== 'outrun' && ev.mode !== 'drag') return err('invalid mode')
    const delayMs = intIn(ev.delayMs, 500, 6000)
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    const h = finite(ev.h, -100, 100, 3)
    if (delayMs === null || x === null || z === null || h === null) return err('invalid go params')
    const out = { ...base, id, mode: ev.mode, delayMs, x, z, h }
    if (ev.len !== undefined) {
      const len = intIn(ev.len, 100, 2000)
      if (len === null) return err('invalid len')
      out.len = len
    }
    if (ev.stake !== undefined) {
      const stake = intIn(ev.stake, 0, 25000)
      if (stake === null) return err('invalid stake')
      out.stake = stake
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-duel-end') {
    const id = ev.id ?? ev.duelId
    if (!idOk(id)) return err('invalid duel id')
    const why = ev.why ?? 'done'
    if (!['win', 'forfeit', 'draw', 'foul', 'done'].includes(why)) return err('invalid why')
    const out = { ...base, id, why }
    if (ev.t !== undefined) {
      const t = finite(ev.t, 0, 3600, 3)
      if (t === null) return err('invalid time')
      out.t = t
    }
    if (ev.winner !== undefined) {
      if (ev.winner !== null && ev.winner !== 'draw' && !peerIdOk(ev.winner)) return err('invalid winner')
      out.winner = ev.winner
    }
    return { ok: true, event: out }
  }

  // ---- Kasi Crown ----
  if (type === 'mp-crown-start') {
    const id = ev.id ?? ev.matchId
    if (!idOk(id)) return err('invalid match id')
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    const r = intIn(ev.r ?? ev.radius ?? 650, 200, 2500)
    const durS = intIn(ev.durS ?? ev.durationS ?? 120, 30, 360)
    if (x === null || z === null || r === null || durS === null) return err('invalid crown params')
    return { ok: true, event: { ...base, id, x, z, r, durS } }
  }

  if (type === 'mp-crown-join') {
    const id = ev.id ?? ev.matchId
    if (!idOk(id)) return err('invalid match id')
    return { ok: true, event: { ...base, id } }
  }

  if (type === 'mp-crown-take') {
    const id = ev.id ?? ev.matchId
    if (!idOk(id)) return err('invalid match id')
    const holder = ev.holder
    if (holder !== null && !peerIdOk(holder)) return err('invalid holder')
    const seq = intIn(ev.seq, 0, 100000)
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    if (seq === null || x === null || z === null) return err('invalid crown take')
    const out = { ...base, id, holder, seq, x, z }
    if (ev.prev !== undefined) {
      if (ev.prev !== null && !peerIdOk(ev.prev)) return err('invalid prev')
      out.prev = ev.prev
    }
    if (ev.drop !== undefined) {
      if (typeof ev.drop !== 'boolean') return err('invalid drop')
      out.drop = ev.drop
    }
    if (ev.via !== undefined) {
      if (!['pickup', 'shunt', 'tag', 'drop'].includes(ev.via)) return err('invalid via')
      out.via = ev.via
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-crown-score') {
    const id = ev.id ?? ev.matchId
    if (!idOk(id)) return err('invalid match id')
    const pts = ev.pts ?? ev.scores
    if (typeof pts === 'number') {
      const n = intIn(Math.round(pts), 0, 99999)
      if (n === null) return err('invalid pts')
      return { ok: true, event: { ...base, id, pts: n } }
    }
    const mapPts = cleanPeerNumMap(pts, 0, 99999, 16, true)
    if (!mapPts) return err('invalid pts map')
    const out = { ...base, id, pts: mapPts }
    if (ev.leftS !== undefined) {
      const leftS = intIn(ev.leftS, 0, 360)
      if (leftS === null) return err('invalid leftS')
      out.leftS = leftS
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-crown-end') {
    const id = ev.id ?? ev.matchId
    if (!idOk(id)) return err('invalid match id')
    const winner = ev.winner ?? null
    if (winner !== null && !peerIdOk(winner)) return err('invalid winner')
    const pts = cleanPeerNumMap(ev.pts ?? ev.scores ?? {}, 0, 99999, 16, true)
    if (!pts) return err('invalid pts')
    return { ok: true, event: { ...base, id, winner, pts } }
  }

  // ---- Convoys & Spin Meets ----
  if (type === 'mp-convoy-inv') {
    const id = ev.id ?? ev.convoyId
    if (!idOk(id)) return err('invalid convoy id')
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    if (x === null || z === null) return err('invalid coords')
    const out = { ...base, id, x, z }
    if (ev.name !== undefined) {
      const name = sanitizeText(ev.name, 32)
      if (name) out.name = name
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-convoy-mem') {
    const id = ev.id ?? ev.convoyId
    if (!idOk(id)) return err('invalid convoy id')
    const join = boolOpt(ev.join, true)
    if (join === null) return err('invalid join')
    const out = { ...base, id, join }
    if (ev.leader !== undefined) {
      if (!peerIdOk(ev.leader)) return err('invalid leader')
      out.leader = ev.leader
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-convoy-gps' || type === 'mp-convoy-rally') {
    const id = ev.id ?? ev.convoyId
    if (!idOk(id)) return err('invalid convoy id')
    const x = finite(ev.x ?? ev.destX, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z ?? ev.destZ, -WORLD_LIM, WORLD_LIM, 1)
    if (x === null || z === null) return err('invalid coords')
    const out = { ...base, id, x, z }
    if (ev.label !== undefined) {
      const label = sanitizeText(ev.label, 40)
      if (label) out.label = label
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-spin-hype') {
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    const score = intIn(Math.round(ev.score ?? 0), 0, 500000)
    if (x === null || z === null || score === null) return err('invalid spin hype')
    const out = { ...base, x, z, score }
    if (ev.combo !== undefined) {
      const combo = intIn(ev.combo, 0, 99)
      if (combo === null) return err('invalid combo')
      out.combo = combo
    }
    return { ok: true, event: out }
  }

  // ---- Physics Shunt ----
  if (type === 'mp-shunt') {
    const dvx = finite(ev.dvx, -14, 14, 2)
    const dvz = finite(ev.dvz, -14, 14, 2)
    const dw = finite(ev.dw ?? 0, -3, 3, 2)
    const dmg = finite(ev.dmg ?? 0, 0, 0.35, 3)
    const rel = finite(ev.rel ?? 0, 0, 60, 2)
    const shunt = boolOpt(ev.shunt, false)
    if (dvx === null || dvz === null || dw === null || dmg === null || rel === null || shunt === null) {
      return err('invalid shunt impulse')
    }
    return { ok: true, event: { ...base, dvx, dvz, dw, dmg, shunt, rel } }
  }

  // ---- Social: Chat & Horn ----
  if (type === 'mp-chat') {
    const kind = ev.kind ?? (ev.q !== undefined || ev.quickId !== undefined ? 'quick' : 'text')
    if (kind !== 'quick' && kind !== 'text') return err('invalid chat kind')
    const out = { ...base, kind }
    if (kind === 'quick') {
      const q = intIn(ev.q ?? ev.quickId, 0, 15)
      if (q === null) return err('invalid quick id')
      out.q = q
    } else {
      const text = sanitizeText(ev.text ?? '', 80)
      if (!text) return err('empty text')
      out.text = text
    }
    if (ev.x !== undefined || ev.z !== undefined) {
      const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
      const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
      if (x === null || z === null) return err('invalid chat coords')
      out.x = x; out.z = z
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-horn') {
    if (!['hoot', 'brights', 'hazard', 'whistle'].includes(ev.kind)) return err('invalid horn kind')
    const x = finite(ev.x, -WORLD_LIM, WORLD_LIM, 1)
    const z = finite(ev.z, -WORLD_LIM, WORLD_LIM, 1)
    if (x === null || z === null) return err('invalid horn coords')
    return { ok: true, event: { ...base, kind: ev.kind, x, z } }
  }

  // ---- Control: Ping, ACK, Late-Join Sync ----
  if (type === 'mp-ping') {
    const n = intIn(ev.n, 0, 0x7fffffff)
    const pong = boolOpt(ev.pong, false)
    if (n === null || pong === null) return err('invalid ping')
    const out = { ...base, n }
    if (pong) out.pong = true
    if (ev.t0 !== undefined) {
      const t0 = intIn(ev.t0, 0, Number.MAX_SAFE_INTEGER)
      if (t0 === null) return err('invalid t0')
      out.t0 = t0
    }
    return { ok: true, event: out }
  }

  if (type === 'mp-ack') {
    if (typeof ev.eid !== 'string' || !EID_RE.test(ev.eid)) return err('invalid eid')
    return { ok: true, event: { ...base, eid: ev.eid } }
  }

  if (type === 'mp-sync-req') {
    return { ok: true, event: base }
  }

  if (type === 'mp-sync-res') {
    const out = { ...base }
    if (ev.active !== undefined) {
      if (!ev.active || typeof ev.active !== 'object' || Array.isArray(ev.active)) return err('invalid active summary')
      const active = {}
      for (const modeKey of ['race', 'crown', 'convoy']) {
        const s = ev.active[modeKey]
        if (!s) continue
        if (typeof s !== 'object' || Array.isArray(s) || !idOk(s.id)) return err(`invalid active.${modeKey}`)
        const entry = { id: s.id }
        if (s.name !== undefined) entry.name = sanitizeText(s.name, 32)
        if (s.host !== undefined && peerIdOk(s.host)) entry.host = s.host
        if (s.x !== undefined && s.z !== undefined) {
          const x = finite(s.x, -WORLD_LIM, WORLD_LIM, 1), z = finite(s.z, -WORLD_LIM, WORLD_LIM, 1)
          if (x === null || z === null) return err(`invalid active.${modeKey} coords`)
          entry.x = x; entry.z = z
        }
        if (s.leftS !== undefined) {
          const leftS = intIn(s.leftS, 0, 360)
          if (leftS === null) return err(`invalid active.${modeKey}.leftS`)
          entry.leftS = leftS
        }
        active[modeKey] = entry
      }
      out.active = active
    }
    return { ok: true, event: out }
  }

  return err('unknown mp event type')
}

export function validateMpEvent(ev, stamp) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return { ok: false, error: 'mp-event: must be an object' }
  if (hasUnsafeKey(ev)) return { ok: false, error: 'mp-event: unsafe key rejected' }
  let rawJson
  try { rawJson = JSON.stringify(ev) } catch { return { ok: false, error: 'mp-event: not serializable' } }
  if (Buffer.byteLength(rawJson, 'utf8') > MAX_MP_EVENT_BYTES) {
    return { ok: false, error: `mp-event: exceeds ${MAX_MP_EVENT_BYTES} bytes` }
  }
  if (typeof stamp !== 'string' || !stamp || ev.map !== stamp) return { ok: false, error: 'mp-event: map stamp mismatch' }
  if (typeof ev.type !== 'string' || !MP_TYPES.has(ev.type)) return { ok: false, error: 'mp-event: unsupported event type' }
  if (ev.v !== undefined && ev.v !== PROTOCOL_VERSION) return { ok: false, error: 'mp-event: unsupported protocol version' }

  const base = { map: stamp, type: ev.type, v: PROTOCOL_VERSION }
  if (ev.eid !== undefined) {
    if (typeof ev.eid !== 'string' || !EID_RE.test(ev.eid)) return { ok: false, error: 'mp-event: invalid eid' }
    base.eid = ev.eid
  }
  let to = null
  if (ev.to !== undefined) {
    if (!peerIdOk(ev.to)) return { ok: false, error: 'mp-event: invalid target peer id' }
    base.to = ev.to
    to = ev.to
  }

  const res = validatePayload(ev.type, ev, base)
  if (!res.ok) return res

  let json
  try { json = JSON.stringify(res.event) } catch { return { ok: false, error: 'mp-event: not serializable' } }
  if (Buffer.byteLength(json, 'utf8') > MAX_MP_EVENT_BYTES) {
    return { ok: false, error: `mp-event: exceeds ${MAX_MP_EVENT_BYTES} bytes` }
  }
  return { ok: true, event: JSON.parse(json), channel: channelOf(ev.type), to }
}

// Deterministic host-disconnect coordinator election: lexicographically lowest live peerId.
export function electCoordinator(participants, liveMembers) {
  const live = liveMembers instanceof Set ? liveMembers : new Set(Array.isArray(liveMembers) ? liveMembers : [])
  const pool = []
  for (const id of Array.isArray(participants) ? participants : participants instanceof Set ? participants : []) {
    if (peerIdOk(id) && live.has(id) && !pool.includes(id)) pool.push(id)
  }
  if (!pool.length) return null
  pool.sort()
  return pool[0]
}
