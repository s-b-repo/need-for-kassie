// Pure multiplayer Kasi Crown (King of the Hill / Keep-Away) arcade match state machine.
// Zero DOM / Three.js dependencies (browser + Node safe).
//
// Rules:
//   - 120 s round in a 650 m arena ring (customizable 60-300 s, 300-1500 m)
//   - Unclaimed Golden Crown spawns at arena center; first player within 11 m claims it
//   - Holding earns +15 pts/s moving (> 40 km/h) or +6 pts/s slow/stationary (anti-camping!)
//   - Hunters steal by tagging (< 6.5 m) or shunting (< 9.5 m / peer contact) after 3.0 s immunity
//   - Monotonic `seq` + deterministic peerId tie-break resolves concurrent steals cleanly
//   - Leaving arena > 5 s, wrecking, bust, or disconnect drops the Crown back inside the arena
//   - Top-3 live scoreboard + winner cash payout (with anti-farm cooldown)
//
// Wire events aligned 1-to-1 with net/protocol.mjs:
//   mp-crown-start { map, type, v:1, eid, id, x, z, r: 300..1500, durS: 60..300 }
//   mp-crown-join  { map, type, v:1, id }
//   mp-crown-take  { map, type, v:1, eid, id, holder: peerId|null, prev?, seq, x, z, drop? }
//   mp-crown-score { map, type, v:1, id, pts: { [peerId]: int }, leftS? }
//   mp-crown-end   { map, type, v:1, eid, id, winner: peerId|null, pts: { [peerId]: int } }

import { buildMpEvent, cleanMatchId, cleanPeerId, electCoordinator, makeMatchId, validateMpEvent } from './mpProtocol.js'

const { floor, hypot, max, min, round } = Math

export const CROWN_DEFAULT_RADIUS = 650
export const CROWN_DEFAULT_DUR_S = 120
export const CROWN_PICKUP_DIST = 11.0
export const CROWN_TAG_DIST = 6.5
export const CROWN_SHUNT_DIST = 9.5
export const CROWN_IMMUNITY_S = 3.0
export const CROWN_MOVE_SPEED = 11.1 // m/s (~40 km/h)
export const CROWN_PTS_MOVING = 15
export const CROWN_PTS_SLOW = 6
export const CROWN_OOB_DROP_S = 5.0
export const CROWN_SCORE_SYNC_S = 2.0
export const CROWN_ANTI_FARM_MS = 90_000

export function crownPayout(place, playerCount) {
  if (!Number.isInteger(place) || place < 1) return 0
  const n = max(1, Number(playerCount) || 1)
  if (n < 2) return 0
  const first = min(12_000, 4000 + 800 * (n - 1))
  if (place === 1) return round(first)
  if (place === 2) return round(first * 0.5)
  if (place === 3) return round(first * 0.25)
  return 500
}

export function createMpCrown({ now = Date.now, random = Math.random } = {}) {
  let match = null // active match state
  let offered = null // latest announced match we haven't joined yet
  let lastPaidAt = -Infinity

  function makeState({ id, host, me, x, z, r, durS, joined = true }) {
    const participants = new Set([host])
    if (joined && me) participants.add(me)
    const scores = new Map()
    for (const p of participants) scores.set(p, 0)
    return {
      id,
      host,
      me,
      joined,
      phase: 'active', // 'active' | 'ended'
      arena: { x: round(x * 10) / 10, z: round(z * 10) / 10, r },
      crown: { x: round(x * 10) / 10, z: round(z * 10) / 10 },
      durS,
      leftS: durS,
      holder: null,
      seq: 0,
      immunityLeft: 0,
      oobLeft: CROWN_OOB_DROP_S,
      syncIn: CROWN_SCORE_SYNC_S,
      participants,
      scores,
      results: null,
    }
  }

  function start({ me, x = 0, z = 0, r = CROWN_DEFAULT_RADIUS, durS = CROWN_DEFAULT_DUR_S, map = null } = {}) {
    const idMe = cleanPeerId(me)
    if (!idMe) return { ok: false, error: 'invalid-me' }
    if (match && match.phase === 'active') return { ok: false, error: 'busy' }
    const id = makeMatchId(random)
    const cleanR = max(300, min(1500, round(r)))
    const cleanDur = max(60, min(300, round(durS)))
    const rx = round((Number(x) || 0) * 10) / 10
    const rz = round((Number(z) || 0) * 10) / 10
    const event = buildMpEvent('mp-crown-start', { id, x: rx, z: rz, r: cleanR, durS: cleanDur }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }
    match = makeState({ id, host: idMe, me: idMe, x: rx, z: rz, r: cleanR, durS: cleanDur, joined: true })
    offered = null
    return { ok: true, id, event, match: snapshot() }
  }

  function join(matchId, { me, map = null } = {}) {
    const id = cleanMatchId(matchId)
    const idMe = cleanPeerId(me)
    if (!id || !idMe) return { ok: false, error: 'invalid-args' }
    const src = match?.id === id ? match : offered?.id === id ? offered : null
    if (!src || src.phase !== 'active') return { ok: false, error: 'not-found' }
    match = src
    offered = null
    match.me = idMe
    match.joined = true
    match.participants.add(idMe)
    if (!match.scores.has(idMe)) match.scores.set(idMe, 0)
    const event = buildMpEvent('mp-crown-join', { id }, { map, random })
    return { ok: true, event, match: snapshot() }
  }

  function leave() {
    if (!match) return { ok: false, error: 'no-match' }
    match = null
    return { ok: true }
  }

  function clampInsideArena(x, z, arena) {
    const dx = x - arena.x
    const dz = z - arena.z
    const d = hypot(dx, dz)
    const lim = arena.r * 0.85
    if (d <= lim || d === 0) return { x: round(x * 10) / 10, z: round(z * 10) / 10 }
    const k = lim / d
    return {
      x: round((arena.x + dx * k) * 10) / 10,
      z: round((arena.z + dz * k) * 10) / 10,
    }
  }

  function applyTake(m, { holder, prev = null, seq, x, z, drop = false }) {
    // Deterministic conflict resolution: higher seq always wins; equal seq prefers active holder with lower peerId.
    if (seq < m.seq) return false
    if (seq === m.seq) {
      if (holder === m.holder) return false
      if (holder === null) return false
      if (m.holder !== null && holder > m.holder) return false
    }
    m.seq = seq
    m.holder = holder
    m.crown = { x: round(x * 10) / 10, z: round(z * 10) / 10 }
    m.immunityLeft = holder ? CROWN_IMMUNITY_S : 0
    m.oobLeft = CROWN_OOB_DROP_S
    if (holder) {
      m.participants.add(holder)
      if (!m.scores.has(holder)) m.scores.set(holder, 0)
    }
    return { holder, prev, seq, x: m.crown.x, z: m.crown.z, drop: !!drop }
  }

  function emitTake(m, { holder, prev, x, z, drop = false, map = null }) {
    const nextSeq = min(9999, m.seq + 1)
    const pos = clampInsideArena(x, z, m.arena)
    applyTake(m, { holder, prev, seq: nextSeq, x: pos.x, z: pos.z, drop })
    const payload = {
      id: m.id,
      holder,
      seq: nextSeq,
      x: pos.x,
      z: pos.z,
      ...(prev ? { prev } : {}),
      ...(drop ? { drop: true } : {}),
    }
    return buildMpEvent('mp-crown-take', payload, { map, random })
  }

  function scoreboard(m = match) {
    if (!m) return []
    const rows = []
    for (const id of m.participants) {
      rows.push({ id, pts: round(m.scores.get(id) ?? 0), holding: m.holder === id })
    }
    rows.sort((a, b) => b.pts - a.pts || (a.holding !== b.holding ? (a.holding ? -1 : 1) : a.id.localeCompare(b.id)))
    return rows.map((r, i) => ({ place: i + 1, ...r }))
  }

  function ptsMap(m) {
    const out = Object.create(null)
    for (const row of scoreboard(m).slice(0, 24)) out[row.id] = min(9999, max(0, row.pts))
    return out
  }

  function finishMatch(m, { map = null, broadcast = true } = {}) {
    if (!m || m.phase === 'ended') return null
    m.phase = 'ended'
    m.leftS = 0
    const board = scoreboard(m)
    const winner = board[0]?.pts > 0 ? board[0].id : null
    const mine = board.find((r) => r.id === m.me)
    const t = now()
    let cash = 0
    if (mine && mine.pts > 0) {
      const canPay = board.length >= 3 || t - lastPaidAt >= CROWN_ANTI_FARM_MS
      if (canPay) {
        cash = crownPayout(mine.place, board.length)
        if (cash > 0) lastPaidAt = t
      }
    }
    const pts = ptsMap(m)
    let event = null
    if (broadcast) {
      event = buildMpEvent('mp-crown-end', { id: m.id, winner, pts }, { map, random })
    }
    m.results = {
      id: m.id,
      winner,
      scoreboard: board,
      myPlace: mine?.place ?? board.length,
      myPts: mine?.pts ?? 0,
      cash,
    }
    return { type: 'ended', results: m.results, event }
  }

  // Triggered either by frame proximity or mpFx.js onPeerContact shunt/collision callback!
  function tryTag({ hunterId, car, peer, wasShunt = false, map = null } = {}) {
    if (!match || !match.joined || match.phase !== 'active') return []
    const m = match
    if (!m.holder || m.immunityLeft > 0) return []
    const hunter = cleanPeerId(hunterId)
    if (!hunter || hunter === m.holder) return []
    const dist = car && peer && Number.isFinite(peer.x) && Number.isFinite(peer.z)
      ? hypot(car.x - peer.x, car.z - peer.z)
      : Infinity
    const reach = wasShunt ? CROWN_SHUNT_DIST : CROWN_TAG_DIST
    if (dist > reach) return []
    const prev = m.holder
    const pos = hunter === m.me ? car : peer
    const ev = emitTake(m, { holder: hunter, prev, x: pos.x, z: pos.z, map })
    const out = [{ type: 'stolen', holder: hunter, prev, seq: m.seq, wasShunt }]
    if (ev) out.push({ type: 'send', event: ev })
    return out
  }

  function onEvent(rawEvent, fromPeer, { me, map = null } = {}) {
    const from = cleanPeerId(fromPeer)
    const idMe = cleanPeerId(me)
    if (!from || !idMe || from === idMe) return []
    const check = validateMpEvent(rawEvent)
    if (!check.ok) return []
    const ev = check.event
    const news = []

    if (ev.type === 'mp-crown-start') {
      const m = makeState({ id: ev.id, host: from, me: idMe, x: ev.x, z: ev.z, r: ev.r, durS: ev.durS, joined: false })
      offered = m
      news.push({ type: 'announced', match: snapshotOf(m) })
      return news
    }

    const target = match?.id === ev.id ? match : offered?.id === ev.id ? offered : null
    if (!target) return news

    if (ev.type === 'mp-crown-join') {
      target.participants.add(from)
      if (!target.scores.has(from)) target.scores.set(from, 0)
      news.push({ type: 'joined', id: ev.id, peerId: from, count: target.participants.size })
      return news
    }

    if (ev.type === 'mp-crown-take') {
      const applied = applyTake(target, ev)
      if (applied) {
        news.push({
          type: ev.drop || !ev.holder ? 'dropped' : ev.prev ? 'stolen' : 'claimed',
          holder: ev.holder,
          prev: ev.prev ?? null,
          seq: ev.seq,
          x: applied.x,
          z: applied.z,
        })
      }
      return news
    }

    if (ev.type === 'mp-crown-score') {
      // Merge highest scores per participant to stay resilient to packet jitter.
      for (const [pid, pts] of Object.entries(ev.pts)) {
        target.participants.add(pid)
        const cur = target.scores.get(pid) ?? 0
        if (pts > cur) target.scores.set(pid, pts)
      }
      if (Number.isInteger(ev.leftS) && ev.leftS < target.leftS) target.leftS = ev.leftS
      return news
    }

    if (ev.type === 'mp-crown-end') {
      for (const [pid, pts] of Object.entries(ev.pts)) {
        target.participants.add(pid)
        target.scores.set(pid, max(pts, target.scores.get(pid) ?? 0))
      }
      if (target === match && target.phase === 'active') {
        const fin = finishMatch(target, { map, broadcast: false })
        if (fin) news.push(fin)
      } else if (target === offered) {
        offered = null
      }
      return news
    }

    return news
  }

  function onPeerLeave(peerId, { map = null } = {}) {
    const id = cleanPeerId(peerId)
    if (!id) return []
    const news = []
    if (offered?.host === id) offered.participants.delete(id)
    if (!match || match.phase !== 'active') return news
    match.participants.delete(id)
    if (match.holder === id) {
      const coord = electCoordinator([...match.participants])
      const pos = clampInsideArena(match.crown.x, match.crown.z, match.arena)
      if (coord === match.me) {
        const ev = emitTake(match, { holder: null, prev: id, x: pos.x, z: pos.z, drop: true, map })
        news.push({ type: 'dropped', prev: id, reason: 'disconnect', x: pos.x, z: pos.z })
        if (ev) news.push({ type: 'send', event: ev })
      } else {
        applyTake(match, { holder: null, prev: id, seq: min(9999, match.seq + 1), x: pos.x, z: pos.z, drop: true })
        news.push({ type: 'dropped', prev: id, reason: 'disconnect', x: pos.x, z: pos.z })
      }
    }
    return news
  }

  function frame(dt, { car, peers = [], wrecked = false, busted = false, shunting = false, map = null } = {}) {
    const news = []
    if (!(dt > 0)) return news
    if (offered) {
      offered.leftS = max(0, offered.leftS - dt)
      if (offered.leftS <= 0) offered = null
    }
    if (!match || !match.joined || match.phase !== 'active') return news

    const m = match
    m.leftS = max(0, m.leftS - dt)
    if (m.immunityLeft > 0) m.immunityLeft = max(0, m.immunityLeft - dt)

    // Update crown world coordinates if held.
    if (m.holder === m.me && car) {
      m.crown = { x: round(car.x * 10) / 10, z: round(car.z * 10) / 10 }
    } else if (m.holder) {
      const hp = peers.find((p) => p && p.id === m.holder)
      if (hp && Number.isFinite(hp.x) && Number.isFinite(hp.z)) {
        m.crown = { x: round(hp.x * 10) / 10, z: round(hp.z * 10) / 10 }
      }
    }

    // Score ticks for current holder (local simulation keeps scoreboard smooth between 0.5 Hz syncs).
    if (m.holder) {
      let speed = 0
      if (m.holder === m.me) speed = Number(car?.speed) || 0
      else speed = Number(peers.find((p) => p && p.id === m.holder)?.speed) || 0
      const rate = speed >= CROWN_MOVE_SPEED ? CROWN_PTS_MOVING : CROWN_PTS_SLOW
      m.scores.set(m.holder, min(9999, (m.scores.get(m.holder) ?? 0) + rate * dt))
    }

    // Local pickup if crown is unclaimed.
    if (!m.holder && car && !wrecked && !busted) {
      const d = hypot(car.x - m.crown.x, car.z - m.crown.z)
      if (d <= CROWN_PICKUP_DIST) {
        const ev = emitTake(m, { holder: m.me, prev: null, x: car.x, z: car.z, map })
        news.push({ type: 'claimed', holder: m.me, seq: m.seq, x: m.crown.x, z: m.crown.z })
        if (ev) news.push({ type: 'send', event: ev })
      }
    } else if (m.holder === m.me && car) {
      // Drop crown on wreck/bust or staying outside arena > 5 s.
      const outDist = hypot(car.x - m.arena.x, car.z - m.arena.z)
      if (wrecked || busted) {
        const ev = emitTake(m, { holder: null, prev: m.me, x: car.x, z: car.z, drop: true, map })
        news.push({ type: 'dropped', prev: m.me, reason: busted ? 'busted' : 'wrecked', x: m.crown.x, z: m.crown.z })
        if (ev) news.push({ type: 'send', event: ev })
      } else if (outDist > m.arena.r) {
        m.oobLeft = max(0, m.oobLeft - dt)
        if (m.oobLeft <= 0) {
          const ev = emitTake(m, { holder: null, prev: m.me, x: car.x, z: car.z, drop: true, map })
          news.push({ type: 'dropped', prev: m.me, reason: 'oob', x: m.crown.x, z: m.crown.z })
          if (ev) news.push({ type: 'send', event: ev })
        }
      } else {
        m.oobLeft = CROWN_OOB_DROP_S
      }

      // Authoritative check: did a hunter tag us?
      if (m.holder === m.me && m.immunityLeft <= 0) {
        for (const p of peers) {
          if (!p || p.id === m.me || (p.age != null && p.age > 3000)) continue
          if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
          const d = hypot(car.x - p.x, car.z - p.z)
          const pShunt = !!(p.fx && (p.fx & 2048))
          if (d <= (pShunt ? CROWN_SHUNT_DIST : CROWN_TAG_DIST)) {
            const ev = emitTake(m, { holder: p.id, prev: m.me, x: p.x, z: p.z, map })
            news.push({ type: 'stolen', holder: p.id, prev: m.me, seq: m.seq, wasShunt: pShunt })
            if (ev) news.push({ type: 'send', event: ev })
            break
          }
        }
      }
    } else if (m.holder && m.holder !== m.me && car && m.immunityLeft <= 0 && !wrecked && !busted) {
      // Local hunter check against remote holder.
      const holderPeer = peers.find((p) => p && p.id === m.holder)
      if (holderPeer && (holderPeer.age == null || holderPeer.age < 3000)) {
        const tagNews = tryTag({ hunterId: m.me, car, peer: holderPeer, wasShunt: shunting, map })
        if (tagNews.length) news.push(...tagNews)
      }
    }

    // Periodic 0.5 Hz score sync by holder or coordinator.
    if ((m.syncIn -= dt) <= 0) {
      m.syncIn = CROWN_SCORE_SYNC_S
      const coord = electCoordinator([...m.participants])
      if (m.holder === m.me || (!m.holder && coord === m.me)) {
        const syncEv = buildMpEvent('mp-crown-score', {
          id: m.id,
          pts: ptsMap(m),
          leftS: max(0, min(300, round(m.leftS))),
        }, { map, random })
        if (syncEv) news.push({ type: 'send', event: syncEv })
      }
    }

    // Round end!
    if (m.leftS <= 0) {
      const coord = electCoordinator([...m.participants])
      const fin = finishMatch(m, { map, broadcast: coord === m.me })
      if (fin) news.push(fin)
    }

    return news
  }

  function snapshotOf(m) {
    if (!m) return null
    return {
      id: m.id,
      host: m.host,
      joined: m.joined,
      phase: m.phase,
      arena: { ...m.arena },
      crown: { ...m.crown },
      durS: m.durS,
      leftS: max(0, round(m.leftS)),
      holder: m.holder,
      isHolding: m.holder === m.me,
      seq: m.seq,
      immunityLeft: round(m.immunityLeft * 10) / 10,
      oobLeft: round(m.oobLeft * 10) / 10,
      count: m.participants.size,
      scoreboard: scoreboard(m),
      results: m.results ? { ...m.results } : null,
    }
  }

  function snapshot() {
    return snapshotOf(match)
  }

  function clearEnded() {
    if (match?.phase === 'ended') match = null
  }

  function reset() {
    match = null
    offered = null
  }

  return {
    start,
    join,
    leave,
    tryTag,
    onEvent,
    onPeerLeave,
    frame,
    scoreboard,
    snapshot,
    clearEnded,
    reset,
    get active() { return snapshot() },
    get offered() { return snapshotOf(offered) },
  }
}
