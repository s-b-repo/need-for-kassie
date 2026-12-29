// Pure multiplayer Convoy (up to 8 drivers, leader GPS sync, +25% proximity bonus, rally warp,
// co-op KSS escort bonus) & synchronized Kasi Spinning Meet hype aggregator.
// Zero DOM / Three.js dependencies (browser + Node safe).
//
// Wire events aligned with net/protocol.mjs:
//   mp-convoy-inv   { map, type, v:1, eid, to, id, name?, x, z }
//   mp-convoy-mem   { map, type, v:1, id, join: bool, leader? }
//   mp-convoy-gps   { map, type, v:1, id, x, z, label? }
//   mp-convoy-rally { map, type, v:1, id, x, z }
//   mp-spin-hype    { map, type, v:1, x, z, score, combo? }

import { buildMpEvent, cleanMatchId, cleanPeerId, electCoordinator, makeMatchId, sanitizeText, validateMpEvent } from './mpProtocol.js'

const { hypot, max, min, round } = Math

export const CONVOY_MAX_MEMBERS = 8
export const CONVOY_PROX_RADIUS = 180 // metres for +25% rolling convoy bonus
export const CONVOY_MIN_SPEED = 5.5 // m/s (~20 km/h) rolling speed
export const CONVOY_BONUS_MULT = 1.25 // +25% hustle / cruise cash bonus
export const CONVOY_INVITE_TTL_MS = 25_000
export const CONVOY_RALLY_COOLDOWN_MS = 15_000
export const CONVOY_ESCORT_BONUS = 500
export const CONVOY_ESCORT_COOLDOWN_MS = 20_000

export const SPIN_MEET_RADIUS = 55 // metres within which spinning peers form a Co-op Spin Meet
export const SPIN_MEET_TTL_MS = 6_000 // ms before a silent spinner drops out of the meet
export const SPIN_MEET_PER_PEER = 0.35 // +35% crowd hype/tips per extra spinner
export const SPIN_MEET_MAX_EXTRA = 3 // up to +105% (4+ cars spinning together)
export const SPIN_BROADCAST_EVERY_S = 2.0 // 0.5 Hz mp-spin-hype cadence

export function createMpConvoy({ now = Date.now, random = Math.random } = {}) {
  let convoy = null // { id, name, leader, members: Set<peerId>, gps: { x, z, label, at } | null }
  const incomingInvites = new Map() // convoyId -> { id, from, name, x, z, at }
  let lastRallyAt = -Infinity
  let lastEscortAt = -Infinity
  let nearbyCount = 0
  let bonusActive = false
  let cruiseAccum = 0

  function form({ me, name = 'Kasi Convoy' } = {}) {
    const idMe = cleanPeerId(me)
    if (!idMe) return { ok: false, error: 'invalid-me' }
    const id = makeMatchId(random)
    const cleanName = sanitizeText(name, 32) || 'Kasi Convoy'
    convoy = {
      id,
      name: cleanName,
      leader: idMe,
      members: new Set([idMe]),
      gps: null,
    }
    nearbyCount = 0
    bonusActive = false
    cruiseAccum = 0
    return { ok: true, convoy: snapshot() }
  }

  function invite(peerId, { me, car, map = null } = {}) {
    const idMe = cleanPeerId(me)
    const target = cleanPeerId(peerId)
    if (!idMe || !target || target === idMe) return { ok: false, error: 'invalid-target' }
    if (!convoy) form({ me: idMe })
    if (convoy.members.has(target)) return { ok: false, error: 'already-member' }
    if (convoy.members.size >= CONVOY_MAX_MEMBERS) return { ok: false, error: 'convoy-full' }
    const x = Number.isFinite(car?.x) ? round(car.x * 10) / 10 : 0
    const z = Number.isFinite(car?.z) ? round(car.z * 10) / 10 : 0
    const event = buildMpEvent('mp-convoy-inv', { to: target, id: convoy.id, name: convoy.name, x, z }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }
    return { ok: true, event, convoy: snapshot() }
  }

  function acceptInvite(convoyId, { me, map = null } = {}) {
    const cid = cleanMatchId(convoyId)
    const idMe = cleanPeerId(me)
    if (!cid || !idMe) return { ok: false, error: 'invalid-args' }
    const inv = incomingInvites.get(cid)
    if (!inv || now() - inv.at > CONVOY_INVITE_TTL_MS) {
      incomingInvites.delete(cid)
      return { ok: false, error: 'expired' }
    }
    incomingInvites.delete(cid)
    const leaveEvent = convoy && convoy.id !== cid
      ? buildMpEvent('mp-convoy-mem', { id: convoy.id, join: false }, { map, random })
      : null
    convoy = {
      id: cid,
      name: inv.name || 'Kasi Convoy',
      leader: inv.from,
      members: new Set([inv.from, idMe]),
      gps: null,
    }
    nearbyCount = 0
    bonusActive = false
    cruiseAccum = 0
    const event = buildMpEvent('mp-convoy-mem', { id: cid, join: true, leader: inv.from }, { map, random })
    return { ok: true, event, leaveEvent, convoy: snapshot() }
  }

  function declineInvite(convoyId) {
    const cid = cleanMatchId(convoyId)
    if (!cid) return false
    return incomingInvites.delete(cid)
  }

  function leave({ map = null } = {}) {
    if (!convoy) return { ok: false, error: 'no-convoy' }
    const cid = convoy.id
    convoy = null
    nearbyCount = 0
    bonusActive = false
    cruiseAccum = 0
    const event = buildMpEvent('mp-convoy-mem', { id: cid, join: false }, { map, random })
    return { ok: true, event }
  }

  function broadcastGps({ x, z, label = 'Convoy Waypoint', me, map = null } = {}) {
    if (!convoy || convoy.leader !== cleanPeerId(me)) return { ok: false, error: 'not-leader' }
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { ok: false, error: 'bad-coords' }
    const rx = round(x * 10) / 10
    const rz = round(z * 10) / 10
    const cleanLabel = sanitizeText(label, 40) || 'Convoy Waypoint'
    convoy.gps = { x: rx, z: rz, label: cleanLabel, at: now() }
    const event = buildMpEvent('mp-convoy-gps', { id: convoy.id, x: rx, z: rz, label: cleanLabel }, { map, random })
    return event ? { ok: true, event, gps: { ...convoy.gps } } : { ok: false, error: 'invalid-event' }
  }

  function summonRally({ car, me, map = null } = {}) {
    if (!convoy || convoy.leader !== cleanPeerId(me)) return { ok: false, error: 'not-leader' }
    const t = now()
    if (t - lastRallyAt < CONVOY_RALLY_COOLDOWN_MS) {
      return { ok: false, error: 'cooldown', waitMs: CONVOY_RALLY_COOLDOWN_MS - (t - lastRallyAt) }
    }
    if (!car || !Number.isFinite(car.x) || !Number.isFinite(car.z)) return { ok: false, error: 'bad-coords' }
    lastRallyAt = t
    const event = buildMpEvent('mp-convoy-rally', {
      id: convoy.id,
      x: round(car.x * 10) / 10,
      z: round(car.z * 10) / 10,
    }, { map, random })
    return event ? { ok: true, event } : { ok: false, error: 'invalid-event' }
  }

  function onEvent(rawEvent, fromPeer, { me } = {}) {
    const from = cleanPeerId(fromPeer)
    const idMe = cleanPeerId(me)
    if (!from || !idMe || from === idMe) return []
    const check = validateMpEvent(rawEvent)
    if (!check.ok) return []
    const ev = check.event
    const news = []

    if (ev.type === 'mp-convoy-inv') {
      if (ev.to !== idMe) return news
      if (convoy && convoy.id === ev.id) return news
      const inv = { id: ev.id, from, name: ev.name || 'Kasi Convoy', x: ev.x, z: ev.z, at: now() }
      incomingInvites.set(ev.id, inv)
      news.push({ type: 'invite', invite: { ...inv } })
      return news
    }

    if (!convoy || ev.id !== convoy.id) return news

    if (ev.type === 'mp-convoy-mem') {
      if (ev.join) {
        if (!convoy.members.has(from) && convoy.members.size < CONVOY_MAX_MEMBERS) {
          convoy.members.add(from)
          news.push({ type: 'member-joined', peerId: from, count: convoy.members.size })
        }
      } else if (convoy.members.delete(from)) {
        const promoted = promoteIfNeeded(from)
        news.push({ type: 'member-left', peerId: from, leader: convoy.leader, promoted })
      }
      return news
    }

    if (ev.type === 'mp-convoy-gps') {
      if (from !== convoy.leader) return news
      convoy.gps = { x: ev.x, z: ev.z, label: ev.label || 'Convoy Waypoint', at: now() }
      news.push({ type: 'gps', gps: { ...convoy.gps }, from })
      return news
    }

    if (ev.type === 'mp-convoy-rally') {
      if (from !== convoy.leader) return news
      news.push({ type: 'rally', x: ev.x, z: ev.z, from, convoyId: convoy.id })
      return news
    }

    return news
  }

  function promoteIfNeeded(gonePeer) {
    if (!convoy || convoy.leader !== gonePeer) return false
    const next = electCoordinator([...convoy.members])
    if (next) {
      convoy.leader = next
      return true
    }
    return false
  }

  function onPeerLeave(peerId) {
    const id = cleanPeerId(peerId)
    if (!id) return []
    for (const [cid, inv] of incomingInvites) if (inv.from === id) incomingInvites.delete(cid)
    if (!convoy || !convoy.members.has(id)) return []
    convoy.members.delete(id)
    const promoted = promoteIfNeeded(id)
    return [{ type: 'member-left', peerId: id, leader: convoy.leader, promoted }]
  }

  // Evaluate convoy proximity every frame: +25% bonus when >= 1 convoy mate is within 180 m and rolling.
  function frame(dt, { car, peers = [], me } = {}) {
    const t = now()
    for (const [cid, inv] of incomingInvites) if (t - inv.at > CONVOY_INVITE_TTL_MS) incomingInvites.delete(cid)
    const news = []
    if (!convoy || !car || !Number.isFinite(car.x) || !Number.isFinite(car.z)) {
      nearbyCount = 0
      bonusActive = false
      return news
    }
    const idMe = cleanPeerId(me)
    let near = 0
    for (const p of peers) {
      if (!p || p.id === idMe || !convoy.members.has(p.id)) continue
      if (p.age != null && p.age > 5000) continue
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
      if (hypot(p.x - car.x, p.z - car.z) <= CONVOY_PROX_RADIUS) near++
    }
    nearbyCount = near
    const rolling = (Number(car.speed) || 0) >= CONVOY_MIN_SPEED
    const wasActive = bonusActive
    bonusActive = near > 0 && rolling
    if (bonusActive && !wasActive) news.push({ type: 'bonus-on', near, mult: CONVOY_BONUS_MULT })
    if (bonusActive && dt > 0) {
      cruiseAccum += dt
      if (cruiseAccum >= 30) {
        cruiseAccum -= 30
        const bonus = min(600, 150 * near)
        news.push({ type: 'cruise-pay', cash: bonus, near })
      }
    }
    return news
  }

  // Award CONVOY ESCORT +R500 when the player lands a KSS shunt/takedown near a convoy mate.
  function noteEscortAssist({ car, peers = [], me } = {}) {
    if (!convoy || !car) return null
    const t = now()
    if (t - lastEscortAt < CONVOY_ESCORT_COOLDOWN_MS) return null
    const idMe = cleanPeerId(me)
    const nearMate = peers.find(
      (p) => p && p.id !== idMe && convoy.members.has(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z) && hypot(p.x - car.x, p.z - car.z) <= CONVOY_PROX_RADIUS,
    )
    if (!nearMate) return null
    lastEscortAt = t
    return { type: 'escort-bonus', cash: CONVOY_ESCORT_BONUS, peerId: nearMate.id }
  }

  function payMultiplier() {
    return bonusActive ? CONVOY_BONUS_MULT : 1
  }

  function snapshot() {
    if (!convoy) return null
    return {
      id: convoy.id,
      name: convoy.name,
      leader: convoy.leader,
      members: [...convoy.members],
      gps: convoy.gps ? { ...convoy.gps } : null,
      nearbyCount,
      bonusActive,
      mult: payMultiplier(),
    }
  }

  function reset() {
    convoy = null
    incomingInvites.clear()
    nearbyCount = 0
    bonusActive = false
    cruiseAccum = 0
  }

  return {
    form,
    invite,
    acceptInvite,
    declineInvite,
    leave,
    broadcastGps,
    summonRally,
    onEvent,
    onPeerLeave,
    frame,
    noteEscortAssist,
    payMultiplier,
    snapshot,
    reset,
    get active() { return !!convoy },
    get bonusActive() { return bonusActive },
    get nearbyCount() { return nearbyCount },
    get members() { return convoy ? new Set(convoy.members) : new Set() },
    get invites() { return [...incomingInvites.values()].map((i) => ({ ...i })) },
  }
}

// Synchronized multiplayer Kasi Spinning Meet aggregator.
export function createMpSpinMeet({ now = Date.now } = {}) {
  const spinners = new Map() // peerId -> { id, x, z, score, combo, at }
  let lastBroadcastAt = -Infinity

  function prune() {
    const t = now()
    for (const [id, s] of spinners) if (t - s.at > SPIN_MEET_TTL_MS) spinners.delete(id)
  }

  function maybeBroadcast({ active, x, z, hype = 0, tier = 0, map = null } = {}) {
    if (!active || !Number.isFinite(x) || !Number.isFinite(z)) return null
    const t = now()
    if (t - lastBroadcastAt < SPIN_BROADCAST_EVERY_S * 1000) return null
    lastBroadcastAt = t
    return buildMpEvent('mp-spin-hype', {
      x: round(x * 10) / 10,
      z: round(z * 10) / 10,
      score: max(0, min(100000, round(hype))),
      combo: max(0, min(99, round(tier))),
    }, { map })
  }

  function onEvent(rawEvent, fromPeer, { me = null } = {}) {
    const from = cleanPeerId(fromPeer)
    if (!from || from === me) return null
    const check = validateMpEvent(rawEvent)
    if (!check.ok || check.event.type !== 'mp-spin-hype') return null
    const ev = check.event
    const entry = { id: from, x: ev.x, z: ev.z, score: ev.score, combo: ev.combo ?? 0, at: now() }
    spinners.set(from, entry)
    prune()
    return entry
  }

  function onPeerLeave(peerId) {
    spinners.delete(peerId)
  }

  // Returns co-op multiplier & active spinner list near (x, z).
  function bonusAt(x, z) {
    prune()
    if (!Number.isFinite(x) || !Number.isFinite(z)) return { count: 0, mult: 1, peers: [] }
    const peers = []
    for (const s of spinners.values()) {
      if (hypot(s.x - x, s.z - z) <= SPIN_MEET_RADIUS) peers.push({ ...s })
    }
    const extra = min(SPIN_MEET_MAX_EXTRA, peers.length)
    return {
      count: peers.length,
      mult: round((1 + extra * SPIN_MEET_PER_PEER) * 100) / 100,
      peers,
    }
  }

  // Active spin beacons across the map so other players can GPS/Warp to a live Spin Meet!
  function hotspots() {
    prune()
    return [...spinners.values()].map((s) => ({ ...s }))
  }

  function reset() {
    spinners.clear()
    lastBroadcastAt = -Infinity
  }

  return {
    maybeBroadcast,
    onEvent,
    onPeerLeave,
    bonusAt,
    hotspots,
    reset,
  }
}
