// Pure multiplayer social systems: Quick-Chat & sanitized short text chat feed, live player
// roster view-models, and anti-cheat-aligned Warp-to-Friend eligibility & safe road placement.
// Zero DOM / Three.js dependencies (browser + Node safe).
//
// Anti-cheat alignment (anticheat.js):
//   - RESET_REACH = 400 m, RESET_GAP = 4000 ms (short jumps <= 400 m)
//   - TRAVEL_GAP = 60_000 ms (long jumps > 400 m)
//   Every warp must also flag netplay.moved() (recover: true) on the next state packet.

import { RESET_GAP, RESET_REACH, TRAVEL_GAP } from './anticheat.js'
import { buildMpEvent, cleanPeerId, sanitizeChat, validateMpEvent } from './mpProtocol.js'
import { streetName } from './taal.js'

const { cos, hypot, max, min, round, sin } = Math

export const QUICK_CHATS = Object.freeze([
  Object.freeze({ q: 0, label: 'Follow me!', pin: true, tone: 'mint', desc: 'Drops a 30 s rally pin at your spot' }),
  Object.freeze({ q: 1, label: 'Race?', pin: true, tone: 'gold', desc: 'Calls the room for a street race' }),
  Object.freeze({ q: 2, label: 'Spin pitch!', pin: true, tone: 'pink', desc: 'Calls spinners to the pitch' }),
  Object.freeze({ q: 3, label: 'KSS on me!', pin: true, tone: 'red', desc: 'Drops a heat alert beacon' }),
  Object.freeze({ q: 4, label: 'Sharp!', pin: false, tone: 'mint', desc: 'Classic Jozi nod / thanks' }),
  Object.freeze({ q: 5, label: 'GG!', pin: false, tone: 'gold', desc: 'Good game / clean run' }),
])

export const CHAT_MAX_FEED = 40
export const CHAT_SEND_COOLDOWN_MS = 1500
export const CHAT_BURST = 3
export const CHAT_DUP_COOLDOWN_MS = 5000
export const CHAT_FEED_TTL_MS = 14000
export const WARP_OFFSET_METRES = 20
export const WARP_SHORT_CD_MS = RESET_GAP + 500 // 4.5 s safe margin above anticheat RESET_GAP
export const WARP_LONG_CD_MS = TRAVEL_GAP + 1000 // 61 s safe margin above anticheat TRAVEL_GAP

export function pingQuality(rtt, relayed = false) {
  if (rtt == null || !Number.isFinite(rtt)) return 'wait'
  const eff = rtt + (relayed ? 60 : 0)
  return eff < 90 ? 'good' : eff < 200 ? 'fair' : 'poor'
}

export function formatDistance(metres) {
  if (!Number.isFinite(metres) || metres < 0) return '—'
  return metres < 1000 ? `${round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`
}

// Compute a safe road snap target ~20 m behind a friend's bumper so warping never lands inside them.
export function safeWarpSpot(target, offset = WARP_OFFSET_METRES) {
  if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.z)) return null
  const h = Number.isFinite(target.h) ? target.h : 0
  const d = max(12, min(40, Number(offset) || WARP_OFFSET_METRES))
  // Game heading convention: forward is (sin(h), -cos(h)); behind is (-sin(h), +cos(h)).
  return {
    x: round((target.x - sin(h) * d) * 10) / 10,
    z: round((target.z + cos(h) * d) * 10) / 10,
    h,
    deg: (h * 180) / Math.PI,
  }
}

export function createWarpGuard({ now = Date.now } = {}) {
  let lastShortAt = -Infinity
  let lastLongAt = -Infinity

  function check({ car, target, busy = false, heat = 0, online = false } = {}) {
    if (!online) return { ok: false, reason: 'offline', waitMs: 0 }
    if (busy) return { ok: false, reason: 'busy', waitMs: 0 }
    if (heat > 0) return { ok: false, reason: 'chase', waitMs: 0 }
    if (!car || !Number.isFinite(car.x) || !Number.isFinite(car.z)) return { ok: false, reason: 'no-car', waitMs: 0 }
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.z)) return { ok: false, reason: 'no-target', waitMs: 0 }

    const spot = safeWarpSpot(target)
    const dist = hypot(spot.x - car.x, spot.z - car.z)
    const t = now()
    const shortLeft = max(0, WARP_SHORT_CD_MS - (t - lastShortAt))
    if (shortLeft > 0) return { ok: false, reason: 'cooldown', waitMs: shortLeft, dist, long: dist > RESET_REACH }

    const isLong = dist > RESET_REACH
    if (isLong) {
      const longLeft = max(0, WARP_LONG_CD_MS - (t - lastLongAt))
      if (longLeft > 0) return { ok: false, reason: 'long-cooldown', waitMs: longLeft, dist, long: true }
    }
    return { ok: true, spot, dist: round(dist), long: isLong, waitMs: 0 }
  }

  function record(dist) {
    const t = now()
    lastShortAt = t
    if (Number.isFinite(dist) && dist > RESET_REACH) lastLongAt = t
  }

  function cooldownLeft(dist = RESET_REACH + 1) {
    const t = now()
    const shortLeft = max(0, WARP_SHORT_CD_MS - (t - lastShortAt))
    if (dist <= RESET_REACH) return shortLeft
    return max(shortLeft, max(0, WARP_LONG_CD_MS - (t - lastLongAt)))
  }

  function reset() {
    lastShortAt = -Infinity
    lastLongAt = -Infinity
  }

  return { check, record, cooldownLeft, reset }
}

// Build a sorted live roster view-model from netplay.peers() + active mode context.
export function buildRoster({
  peers = [],
  car = null,
  statuses = null, // Map<peerId, { label, tone }> or object
  guildTags = null, // Map<peerId, string> or object
  convoyMembers = null, // Set<peerId>
  carName = (v) => `Car #${v ?? 0}`,
  classLetter = () => '',
  suburbAt = () => '',
  mod = null,
  warpGuard = null,
  calm = true,
  heat = 0,
  online = true,
} = {}) {
  const getMap = (m, k) => (m instanceof Map ? m.get(k) : m && Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null)
  const inConvoy = (id) => (convoyMembers instanceof Set ? convoyMembers.has(id) : Array.isArray(convoyMembers) && convoyMembers.includes(id))

  const rows = []
  for (const p of peers ?? []) {
    const id = cleanPeerId(p?.id)
    if (!id) continue
    if (p.age != null && p.age > 15000) continue
    const x = Number.isFinite(p.x) ? p.x : null
    const z = Number.isFinite(p.z) ? p.z : null
    const dist = car && x !== null && z !== null && Number.isFinite(car.x) && Number.isFinite(car.z)
      ? round(hypot(x - car.x, z - car.z))
      : null
    const vehicle = Number.isInteger(p.build?.vehicle) ? p.build.vehicle : Number.isInteger(p.vehicle) ? p.vehicle : 0
    const modeStatus = getMap(statuses, id)
    let status = modeStatus?.label || ''
    let statusTone = modeStatus?.tone || 'neutral'
    if (!status) {
      if (inConvoy(id)) { status = 'Convoy'; statusTone = 'mint' }
      else if (p.pvp) { status = 'Fair Game PvP'; statusTone = 'red' }
      else if (p.emote && p.emote !== 'none') { status = `Dance: ${p.emote}`; statusTone = 'purple' }
      else { status = 'Cruising'; statusTone = 'neutral' }
    }
    const guildTag = getMap(guildTags, id) || ''
    const warp = warpGuard && x !== null && z !== null
      ? warpGuard.check({ car, target: p, busy: !calm, heat, online })
      : { ok: false, reason: 'unavailable', waitMs: 0 }
    const suburbRaw = x !== null && z !== null ? suburbAt(x, z) : ''
    const district = Array.isArray(suburbRaw) ? String(suburbRaw[0] ?? '') : String(suburbRaw ?? '')

    rows.push({
      id,
      name: p.name || streetName(id),
      guildTag,
      vehicle,
      carLabel: carName(vehicle),
      carClass: p.build ? classLetter(p.build) : '',
      district: district || 'Gauteng',
      x,
      z,
      h: Number.isFinite(p.h) ? p.h : 0,
      speed: Number.isFinite(p.speed) ? p.speed : 0,
      dist,
      distText: dist !== null ? formatDistance(dist) : '—',
      rtt: Number.isFinite(p.rtt) ? round(p.rtt) : null,
      relayed: !!p.relayed,
      lan: !!p.lan,
      quality: pingQuality(p.rtt, p.relayed),
      status,
      statusTone,
      inConvoy: inConvoy(id),
      pvp: !!p.pvp,
      muted: mod ? !mod.allowMessage(id) : false,
      hidden: mod ? !mod.allowCar(id) : false,
      blocked: mod ? !mod.allowInvite(id) : false,
      canWarp: warp.ok,
      warpReason: warp.ok ? '' : warp.reason,
      warpWaitS: warp.waitMs ? Math.ceil(warp.waitMs / 1000) : 0,
    })
  }

  rows.sort((a, b) => {
    if (a.inConvoy !== b.inConvoy) return a.inConvoy ? -1 : 1
    const da = a.dist ?? Infinity
    const db = b.dist ?? Infinity
    if (da !== db) return da - db
    return a.name.localeCompare(b.name)
  })
  return rows
}

export function createMpChat({ now = Date.now, mod = null, nameOf = streetName, maxFeed = CHAT_MAX_FEED } = {}) {
  const feed = [] // [{ id, from, name, text, kind, tone, x, z, at, system }]
  const senderState = new Map() // peerId -> { tokens, at, lastText, lastTextAt }
  let seq = 0

  function allowSender(peerId, text) {
    const t = now()
    let st = senderState.get(peerId)
    if (!st) {
      if (senderState.size >= 256) senderState.delete(senderState.keys().next().value)
      st = { tokens: CHAT_BURST, at: t, lastText: '', lastTextAt: -Infinity }
      senderState.set(peerId, st)
    }
    st.tokens = min(CHAT_BURST, st.tokens + ((t - st.at) / CHAT_SEND_COOLDOWN_MS))
    st.at = t
    if (st.tokens < 1) return { ok: false, error: 'rate-limited' }
    if (text && st.lastText === text && t - st.lastTextAt < CHAT_DUP_COOLDOWN_MS) {
      return { ok: false, error: 'duplicate' }
    }
    st.tokens -= 1
    st.lastText = text
    st.lastTextAt = t
    return { ok: true }
  }

  function pushEntry(entry) {
    feed.push(entry)
    while (feed.length > maxFeed) feed.shift()
    return entry
  }

  function sendQuick(index, { car = null, map = null, me = 'local' } = {}) {
    const preset = QUICK_CHATS[index]
    if (!preset) return { ok: false, error: 'invalid-preset' }
    const gate = allowSender(me, 'q:' + preset.q)
    if (!gate.ok) return gate
    const payload = { kind: 'quick', q: preset.q }
    if (preset.pin && car && Number.isFinite(car.x) && Number.isFinite(car.z)) {
      payload.x = round(car.x * 10) / 10
      payload.z = round(car.z * 10) / 10
    }
    const event = buildMpEvent('mp-chat', payload, { map })
    if (!event) return { ok: false, error: 'invalid-event' }
    return { ok: true, event, preset }
  }

  function sendText(rawText, { car = null, map = null, me = 'local' } = {}) {
    const clean = sanitizeChat(rawText)
    if (!clean) return { ok: false, error: 'empty' }
    const gate = allowSender(me, clean)
    if (!gate.ok) return gate
    const payload = { kind: 'text', text: clean }
    if (car && Number.isFinite(car.x) && Number.isFinite(car.z)) {
      payload.x = round(car.x * 10) / 10
      payload.z = round(car.z * 10) / 10
    }
    const event = buildMpEvent('mp-chat', payload, { map })
    if (!event) return { ok: false, error: 'invalid-event' }
    return { ok: true, event, text: clean }
  }

  function receive(rawEvent, fromPeer, { me = null } = {}) {
    const from = cleanPeerId(fromPeer)
    if (!from) return { ok: false, error: 'invalid-peer' }
    if (from !== me && mod && !mod.allowMessage(from)) return { ok: false, error: 'muted' }
    const check = validateMpEvent(rawEvent)
    if (!check.ok || check.event.type !== 'mp-chat') return { ok: false, error: check.error || 'invalid-event' }
    const ev = check.event

    let text = ''
    let tone = 'neutral'
    let pin = false
    if (ev.kind === 'quick') {
      const preset = QUICK_CHATS[ev.q]
      if (!preset) return { ok: false, error: 'unknown-preset' }
      text = preset.label
      tone = preset.tone
      pin = preset.pin
    } else {
      text = sanitizeChat(ev.text)
      if (!text) return { ok: false, error: 'empty' }
    }

    if (from !== me) {
      const gate = allowSender(from, ev.kind === 'quick' ? 'q:' + ev.q : text)
      if (!gate.ok) return gate
    }

    const entry = pushEntry({
      id: ++seq,
      from,
      name: from === me ? 'You' : nameOf(from),
      text,
      kind: ev.kind,
      q: ev.q ?? null,
      tone,
      pin: pin && Number.isFinite(ev.x) && Number.isFinite(ev.z),
      x: ev.x ?? null,
      z: ev.z ?? null,
      at: now(),
      system: false,
    })
    return { ok: true, entry }
  }

  function system(text, tone = 'gold') {
    const clean = sanitizeChat(text)
    if (!clean) return null
    return pushEntry({
      id: ++seq,
      from: 'system',
      name: 'KASI',
      text: clean,
      kind: 'system',
      q: null,
      tone,
      pin: false,
      x: null,
      z: null,
      at: now(),
      system: true,
    })
  }

  function recent(limit = 4, { activeOnly = false } = {}) {
    const t = now()
    const list = activeOnly ? feed.filter((m) => t - m.at <= CHAT_FEED_TTL_MS) : feed
    return list.slice(-max(1, limit)).map((m) => ({ ...m }))
  }

  function forgetPeer(peerId) {
    senderState.delete(peerId)
  }

  function clear() {
    feed.length = 0
    senderState.clear()
  }

  return {
    sendQuick,
    sendText,
    receive,
    system,
    recent,
    forgetPeer,
    clear,
    get count() { return feed.length },
  }
}
