// Pure multiplayer P2P Duel state machine: Flash-to-Duel Outrun (250 m rolling tug-of-war) &
// side-by-side 400 m Street Drag vs real human drivers. Zero DOM / Three.js dependencies.
//
// Wire events aligned 1-to-1 with net/protocol.mjs:
//   mp-duel-req { map, type, v:1, eid, to, id, mode: 'outrun'|'drag', stake: 0..5000, x, z, h }
//   mp-duel-ans { map, type, v:1, eid, to, id, ok: bool, mode?, stake? }
//   mp-duel-go  { map, type, v:1, eid, to, id, mode, delayMs: 1000..5000, x, z, h, len?: 150..1200 }
//   mp-duel-end { map, type, v:1, eid, to, id, why: 'win'|'forfeit'|'draw'|'foul', t?: num }

import { CHALLENGE_RANGE, HEAT_BONUS, HOOT_RANGE, MAX_TIME, WIN_GAP, WIN_HOLD } from './outrun.js'
import { buildMpEvent, cleanMatchId, cleanPeerId, makeMatchId, validateMpEvent } from './mpProtocol.js'

const { abs, cos, hypot, max, min, round, sin } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const DUEL_MAX_STAKE = 5000
export const DUEL_FRIENDLY_BONUS = 800
export const DUEL_INVITE_TTL_MS = 12_000
export const DUEL_PEER_COOLDOWN_MS = 10_000
export const DUEL_ANTI_FARM_MS = 90_000
export const DUEL_REMATCH_WINDOW_S = 8.0
export const DUEL_DRAG_LEN = 400
export const DUEL_DRAG_FOUL_M = 2.5
export const DUEL_DRAG_WAIT_S = 3.0
export const DUEL_OUTRUN_DELAY_MS = 1600
export const DUEL_DRAG_DELAY_MS = 3200
export const DUEL_STALE_FORFEIT_MS = 18_000
const SWAP_DIST = 48
const SWAP_AHEAD = 8

export function clampDuelStake(stake, walletCash = Infinity) {
  const n = max(0, min(DUEL_MAX_STAKE, round((Number(stake) || 0) / 100) * 100))
  if (!Number.isFinite(walletCash)) return n
  return max(0, min(n, Math.floor(max(0, walletCash) / 100) * 100))
}

// Smart mode picker: stopped/slow (< 16 km/h) suggests 400 m Drag, rolling suggests Outrun.
export function pickDuelMode(car, peer) {
  const sp1 = abs(Number(car?.speed) || 0)
  const sp2 = abs(Number(peer?.speed) || 0)
  return sp1 < 4.5 && sp2 < 4.5 ? 'drag' : 'outrun'
}

// Find the closest valid human peer in range (and forward cone for brights) to challenge.
export function findChallengeTarget(car, peers = [], { kind = 'brights', me = null } = {}) {
  if (!car || !Number.isFinite(car.x) || !Number.isFinite(car.z)) return null
  const range = kind === 'hoot' ? HOOT_RANGE : CHALLENGE_RANGE
  const h = Number.isFinite(car.h) ? car.h : 0
  const fx = sin(h), fz = -cos(h)
  let best = null
  let bestDist = range

  for (const p of peers ?? []) {
    if (!p || !p.id || p.id === me) continue
    if (p.age != null && p.age > 3500) continue
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z)) continue
    if (Number.isFinite(p.y) && Number.isFinite(car.y) && abs(p.y - car.y) > 7) continue
    const dx = p.x - car.x
    const dz = p.z - car.z
    const d = hypot(dx, dz)
    if (d < 1.5 || d > bestDist) continue
    // Brights require target roughly ahead (~75 deg cone); hoot accepts 360 deg nearby.
    if (kind === 'brights') {
      const dot = (dx * fx + dz * fz) / d
      if (dot < 0.25) continue
    }
    bestDist = d
    best = { peer: p, dist: round(d), mode: pickDuelMode(car, p) }
  }
  return best
}

export function createMpDuel({ now = Date.now, random = Math.random } = {}) {
  let outgoing = null // { id, to, mode, stake, at, x, z, h }
  let incoming = null // { id, from, mode, stake, at, x, z, h }
  let active = null // active duel state (countdown | run | wait-rival)
  let rematch = null // { peerId, mode, stake, left }
  let streak = 0
  let bestStreak = 0
  let wins = 0
  let losses = 0
  const peerCooldown = new Map() // peerId -> ms timestamp
  const lastPaidAt = new Map() // peerId -> ms timestamp (anti-farm)

  function canPayCash(rivalId) {
    const t = now()
    const prev = lastPaidAt.get(rivalId) ?? -Infinity
    return t - prev >= DUEL_ANTI_FARM_MS
  }

  function computePayout(rivalId, stake, won, heatBonus) {
    if (!won) return stake > 0 ? -stake : 0
    if (!canPayCash(rivalId)) return 0
    lastPaidAt.set(rivalId, now())
    const base = stake > 0 ? stake : DUEL_FRIENDLY_BONUS
    return round(base * (heatBonus ? HEAT_BONUS : 1))
  }

  function request({ me, to, mode = 'outrun', stake = 1000, car, walletCash = Infinity, map = null } = {}) {
    const idMe = cleanPeerId(me)
    const target = cleanPeerId(to)
    if (!idMe || !target || target === idMe) return { ok: false, error: 'invalid-target' }
    if (active) return { ok: false, error: 'busy' }
    const t = now()
    const cd = peerCooldown.get(target) ?? -Infinity
    if (t - cd < DUEL_PEER_COOLDOWN_MS) {
      return { ok: false, error: 'cooldown', waitMs: DUEL_PEER_COOLDOWN_MS - (t - cd) }
    }
    const cleanMode = mode === 'drag' ? 'drag' : 'outrun'
    const cleanStake = clampDuelStake(stake, walletCash)
    const id = makeMatchId(random)
    const x = Number.isFinite(car?.x) ? round(car.x * 10) / 10 : 0
    const z = Number.isFinite(car?.z) ? round(car.z * 10) / 10 : 0
    const h = Number.isFinite(car?.h) ? round(car.h * 1000) / 1000 : 0
    const event = buildMpEvent('mp-duel-req', { to: target, id, mode: cleanMode, stake: cleanStake, x, z, h }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }
    peerCooldown.set(target, t)
    outgoing = { id, to: target, mode: cleanMode, stake: cleanStake, at: t, x, z, h }
    rematch = null
    return { ok: true, id, event }
  }

  function respond(duelId, { ok = true, mode = null, stake = null, me, walletCash = Infinity, map = null } = {}) {
    const id = cleanMatchId(duelId)
    const idMe = cleanPeerId(me)
    if (!id || !idMe || !incoming || incoming.id !== id) return { ok: false, error: 'no-invite' }
    const inv = incoming
    incoming = null
    if (!ok) {
      const event = buildMpEvent('mp-duel-ans', { to: inv.from, id, ok: false }, { map, random })
      return { ok: true, accepted: false, event }
    }
    const chosenMode = mode === 'drag' || mode === 'outrun' ? mode : inv.mode
    const chosenStake = clampDuelStake(stake !== null ? stake : inv.stake, walletCash)
    const event = buildMpEvent('mp-duel-ans', {
      to: inv.from,
      id,
      ok: true,
      mode: chosenMode,
      stake: chosenStake,
    }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }
    // Wait for challenger's mp-duel-go with synchronized relative delayMs.
    active = {
      id,
      rival: inv.from,
      me: idMe,
      role: 'defender',
      mode: chosenMode,
      stake: chosenStake,
      phase: 'sync',
      syncLeft: 5.0,
      countdown: 0,
      elapsed: 0,
      origin: { x: inv.x, z: inv.z, h: inv.h },
      len: DUEL_DRAG_LEN,
      leader: 'rival',
      gap: -1,
      dist: 1,
      holdWin: 0,
      holdLose: 0,
      heatBonus: false,
      myFinish: null,
      rivalFinish: null,
      waitLeft: 0,
      lastRivalSeenAt: now(),
      sentEnd: false,
    }
    return { ok: true, accepted: true, event, duel: snapshot() }
  }

  function beginRun(d, { mode, delayMs, x, z, h, len, rttMs = 0, role }) {
    const halfRtt = role === 'defender' ? min(250, max(0, (Number(rttMs) || 0) / 2)) : 0
    const cdMs = max(250, delayMs - halfRtt)
    d.mode = mode
    d.phase = 'countdown'
    d.countdown = cdMs / 1000
    d.elapsed = 0
    d.origin = { x, z, h }
    d.len = len ?? DUEL_DRAG_LEN
    d.lastRivalSeenAt = now()
  }

  function conclude(result, { map = null, sendEnd = true } = {}) {
    if (!active) return null
    const d = active
    active = null
    const won = result.outcome === 'won'
    const draw = result.outcome === 'draw'
    const cash = draw ? 0 : computePayout(d.rival, d.stake, won, d.heatBonus)
    if (won) {
      wins++
      streak++
      bestStreak = max(bestStreak, streak)
      rematch = { peerId: d.rival, mode: d.mode, stake: d.stake, left: DUEL_REMATCH_WINDOW_S }
    } else if (!draw) {
      losses++
      streak = 0
      rematch = { peerId: d.rival, mode: d.mode, stake: d.stake, left: DUEL_REMATCH_WINDOW_S }
    } else {
      rematch = { peerId: d.rival, mode: d.mode, stake: d.stake, left: DUEL_REMATCH_WINDOW_S }
    }

    let event = null
    if (sendEnd && !d.sentEnd) {
      const why = result.wireWhy ?? (won ? 'win' : draw ? 'draw' : result.reason === 'foul' ? 'foul' : 'forfeit')
      const payload = { to: d.rival, id: d.id, why }
      if (Number.isFinite(result.time) && result.time > 0) payload.t = round(result.time * 1000) / 1000
      event = buildMpEvent('mp-duel-end', payload, { map, random })
    }

    return {
      type: 'end',
      id: d.id,
      rival: d.rival,
      mode: d.mode,
      outcome: result.outcome, // 'won' | 'lost' | 'draw'
      reason: result.reason,
      cash,
      stake: d.stake,
      heatBonus: d.heatBonus,
      streak,
      bestStreak,
      myTime: d.myFinish,
      rivalTime: d.rivalFinish,
      margin: Number.isFinite(d.myFinish) && Number.isFinite(d.rivalFinish)
        ? round(abs(d.rivalFinish - d.myFinish) * 100) / 100
        : null,
      event,
    }
  }

  function forfeit({ map = null } = {}) {
    if (!active) {
      outgoing = null
      incoming = null
      return null
    }
    return conclude({ outcome: 'lost', reason: 'forfeit', wireWhy: 'forfeit' }, { map, sendEnd: true })
  }

  function onEvent(rawEvent, fromPeer, { me, car, rttMs = 0, busy = false, map = null } = {}) {
    const from = cleanPeerId(fromPeer)
    const idMe = cleanPeerId(me)
    if (!from || !idMe || from === idMe) return []
    const check = validateMpEvent(rawEvent)
    if (!check.ok) return []
    const ev = check.event
    if (ev.to && ev.to !== idMe) return []
    const news = []

    if (ev.type === 'mp-duel-req') {
      if (busy || active || outgoing) {
        const decline = buildMpEvent('mp-duel-ans', { to: from, id: ev.id, ok: false }, { map, random })
        if (decline) news.push({ type: 'send', event: decline })
        return news
      }
      incoming = { id: ev.id, from, mode: ev.mode, stake: ev.stake, at: now(), x: ev.x, z: ev.z, h: ev.h }
      news.push({ type: 'invite', invite: { ...incoming } })
      return news
    }

    if (ev.type === 'mp-duel-ans') {
      if (!outgoing || outgoing.id !== ev.id || outgoing.to !== from) return news
      const req = outgoing
      outgoing = null
      if (!ev.ok) {
        news.push({ type: 'declined', id: ev.id, rival: from })
        return news
      }
      const mode = ev.mode ?? req.mode
      const stake = min(req.stake, ev.stake ?? req.stake)
      const delayMs = mode === 'drag' ? DUEL_DRAG_DELAY_MS : DUEL_OUTRUN_DELAY_MS
      const x = Number.isFinite(car?.x) ? round(car.x * 10) / 10 : req.x
      const z = Number.isFinite(car?.z) ? round(car.z * 10) / 10 : req.z
      const h = Number.isFinite(car?.h) ? round(car.h * 1000) / 1000 : req.h
      const goEv = buildMpEvent('mp-duel-go', {
        to: from,
        id: req.id,
        mode,
        delayMs,
        x,
        z,
        h,
        ...(mode === 'drag' ? { len: DUEL_DRAG_LEN } : {}),
      }, { map, random })
      active = {
        id: req.id,
        rival: from,
        me: idMe,
        role: 'challenger',
        mode,
        stake,
        phase: 'countdown',
        syncLeft: 0,
        countdown: delayMs / 1000,
        elapsed: 0,
        origin: { x, z, h },
        len: DUEL_DRAG_LEN,
        leader: idMe < from ? 'player' : 'rival',
        gap: 0,
        dist: 0,
        holdWin: 0,
        holdLose: 0,
        heatBonus: false,
        myFinish: null,
        rivalFinish: null,
        waitLeft: 0,
        lastRivalSeenAt: now(),
        sentEnd: false,
      }
      if (goEv) news.push({ type: 'send', event: goEv })
      news.push({ type: 'go', duel: snapshot() })
      return news
    }

    if (ev.type === 'mp-duel-go') {
      if (!active || active.id !== ev.id || active.rival !== from || active.phase !== 'sync') return news
      beginRun(active, {
        mode: ev.mode,
        delayMs: ev.delayMs,
        x: ev.x,
        z: ev.z,
        h: ev.h,
        len: ev.len ?? DUEL_DRAG_LEN,
        rttMs,
        role: 'defender',
      })
      news.push({ type: 'go', duel: snapshot() })
      return news
    }

    if (ev.type === 'mp-duel-end') {
      if (!active || active.id !== ev.id || active.rival !== from) return news
      if (ev.why === 'forfeit' || ev.why === 'foul') {
        const res = conclude({ outcome: 'won', reason: ev.why === 'foul' ? 'rival-foul' : 'rival-forfeit' }, { map, sendEnd: false })
        if (res) news.push(res)
        return news
      }
      if (ev.why === 'draw') {
        const res = conclude({ outcome: 'draw', reason: 'timeout' }, { map, sendEnd: false })
        if (res) news.push(res)
        return news
      }
      if (ev.why === 'win') {
        if (active.mode === 'drag' && Number.isFinite(ev.t)) {
          active.rivalFinish = ev.t
          if (active.myFinish !== null) {
            const outcome = active.myFinish < active.rivalFinish ? 'won' : active.myFinish > active.rivalFinish ? 'lost' : 'draw'
            const res = conclude({ outcome, reason: 'line', time: active.myFinish }, { map, sendEnd: false })
            if (res) news.push(res)
          } else {
            active.waitLeft = max(active.waitLeft, DUEL_DRAG_WAIT_S)
          }
          return news
        }
        const res = conclude({ outcome: 'lost', reason: 'dropped' }, { map, sendEnd: false })
        if (res) news.push(res)
      }
    }

    return news
  }

  function onPeerLeave(peerId, { map = null } = {}) {
    const id = cleanPeerId(peerId)
    if (!id) return []
    const news = []
    if (outgoing?.to === id) { outgoing = null; news.push({ type: 'declined', id: null, rival: id }) }
    if (incoming?.from === id) { incoming = null; news.push({ type: 'invite-expired', rival: id }) }
    if (rematch?.peerId === id) rematch = null
    if (active?.rival === id) {
      const res = conclude({ outcome: 'won', reason: 'rival-disconnect' }, { map, sendEnd: false })
      if (res) news.push(res)
    }
    return news
  }

  function frame(dt, { car, rivalPeer = null, heat = 0, wrecked = false, busted = false, map = null } = {}) {
    const news = []
    if (!(dt > 0)) return news
    const t = now()

    if (outgoing && t - outgoing.at > DUEL_INVITE_TTL_MS) {
      const expired = outgoing
      outgoing = null
      news.push({ type: 'outgoing-expired', id: expired.id, rival: expired.to })
    }
    if (incoming && t - incoming.at > DUEL_INVITE_TTL_MS) {
      const expired = incoming
      incoming = null
      news.push({ type: 'invite-expired', id: expired.id, rival: expired.from })
    }
    if (rematch) {
      rematch.left = max(0, rematch.left - dt)
      if (rematch.left === 0) rematch = null
    }
    if (!active) return news

    const d = active
    if (rivalPeer && Number.isFinite(rivalPeer.x) && Number.isFinite(rivalPeer.z) && (rivalPeer.age ?? 0) < 4000) {
      d.lastRivalSeenAt = t
    }
    if (t - d.lastRivalSeenAt > DUEL_STALE_FORFEIT_MS) {
      const res = conclude({ outcome: 'won', reason: 'rival-disconnect' }, { map, sendEnd: false })
      if (res) news.push(res)
      return news
    }

    if (d.phase === 'sync') {
      d.syncLeft -= dt
      if (d.syncLeft <= 0) {
        active = null
        news.push({ type: 'sync-timeout', id: d.id, rival: d.rival })
      }
      return news
    }

    if (busted || wrecked) {
      const res = conclude({ outcome: 'lost', reason: busted ? 'busted' : 'wrecked', wireWhy: 'forfeit' }, { map, sendEnd: true })
      if (res) news.push(res)
      return news
    }

    if (d.phase === 'countdown') {
      d.countdown -= dt
      // Drag false-start detection during countdown.
      if (d.mode === 'drag' && car && d.countdown > 0.05) {
        const dx = car.x - d.origin.x, dz = car.z - d.origin.z
        const along = dx * sin(d.origin.h) - dz * cos(d.origin.h)
        if (along > DUEL_DRAG_FOUL_M) {
          const res = conclude({ outcome: 'lost', reason: 'foul', wireWhy: 'foul' }, { map, sendEnd: true })
          if (res) news.push(res)
          return news
        }
      }
      if (d.countdown <= 0) {
        d.countdown = 0
        d.phase = 'run'
        // Set initial outrun leader cleanly at GO.
        if (d.mode === 'outrun' && car && rivalPeer) {
          const dx = car.x - rivalPeer.x, dz = car.z - rivalPeer.z
          const ahead = dx * sin(car.h ?? 0) - dz * cos(car.h ?? 0)
          d.leader = ahead > 3 ? 'player' : ahead < -3 ? 'rival' : (d.me < d.rival ? 'player' : 'rival')
        }
        news.push({ type: 'started', mode: d.mode, id: d.id })
      }
      return news
    }

    // Active run phase
    d.elapsed += dt

    if (d.mode === 'outrun') {
      if (heat >= 1 && !d.heatBonus) {
        d.heatBonus = true
        news.push({ type: 'heat-upgrade', mult: HEAT_BONUS })
      }
      if (car && rivalPeer && Number.isFinite(rivalPeer.x) && Number.isFinite(rivalPeer.z)) {
        const dx = car.x - rivalPeer.x
        const dz = car.z - rivalPeer.z
        d.dist = hypot(dx, dz)

        if (d.dist < SWAP_DIST) {
          const ph = car.h ?? 0
          const rh = rivalPeer.h ?? ph
          const pAhead = dx * sin(ph) - dz * cos(ph)
          const rAhead = -dx * sin(rh) + dz * cos(rh)
          if (d.leader === 'rival' && pAhead > SWAP_AHEAD && rAhead < -4) {
            d.leader = 'player'
            d.holdLose = 0
            news.push({ type: 'lead-change', leader: 'player' })
          } else if (d.leader === 'player' && rAhead > SWAP_AHEAD && pAhead < -4) {
            d.leader = 'rival'
            d.holdWin = 0
            news.push({ type: 'lead-change', leader: 'rival' })
          }
        }

        d.gap = d.leader === 'player' ? d.dist : -d.dist
        if (d.gap >= WIN_GAP) {
          d.holdWin += dt
          d.holdLose = 0
          if (d.holdWin >= WIN_HOLD) {
            const res = conclude({ outcome: 'won', reason: 'gapped', wireWhy: 'win', time: d.elapsed }, { map, sendEnd: true })
            if (res) news.push(res)
            return news
          }
        } else if (d.gap <= -WIN_GAP) {
          d.holdLose += dt
          d.holdWin = 0
          if (d.holdLose >= WIN_HOLD) {
            const res = conclude({ outcome: 'lost', reason: 'dropped', wireWhy: 'forfeit' }, { map, sendEnd: false })
            if (res) news.push(res)
            return news
          }
        } else {
          d.holdWin = max(0, d.holdWin - dt * 1.5)
          d.holdLose = max(0, d.holdLose - dt * 1.5)
        }
      }
      if (d.elapsed >= MAX_TIME) {
        if (d.leader === 'player' && d.gap >= 25) {
          const res = conclude({ outcome: 'won', reason: 'timeout-lead', wireWhy: 'win', time: d.elapsed }, { map, sendEnd: true })
          if (res) news.push(res)
        } else if (d.leader === 'rival' && d.gap <= -25) {
          const res = conclude({ outcome: 'lost', reason: 'timeout-trail', wireWhy: 'forfeit' }, { map, sendEnd: false })
          if (res) news.push(res)
        } else {
          const res = conclude({ outcome: 'draw', reason: 'timeout', wireWhy: 'draw' }, { map, sendEnd: true })
          if (res) news.push(res)
        }
      }
      return news
    }

    // 400 m Drag run phase
    if (d.mode === 'drag' && car) {
      const dx = car.x - d.origin.x
      const dz = car.z - d.origin.z
      const along = dx * sin(d.origin.h) - dz * cos(d.origin.h)
      d.dist = max(0, along)
      if (d.myFinish === null && along >= d.len) {
        d.myFinish = round(d.elapsed * 1000) / 1000
        d.sentEnd = true
        const finEv = buildMpEvent('mp-duel-end', { to: d.rival, id: d.id, why: 'win', t: d.myFinish }, { map, random })
        if (finEv) news.push({ type: 'send', event: finEv })
        if (d.rivalFinish !== null) {
          const outcome = d.myFinish < d.rivalFinish ? 'won' : d.myFinish > d.rivalFinish ? 'lost' : 'draw'
          const res = conclude({ outcome, reason: 'line', time: d.myFinish }, { map, sendEnd: false })
          if (res) news.push(res)
          return news
        }
        d.waitLeft = DUEL_DRAG_WAIT_S
      }
      if (d.myFinish !== null || d.rivalFinish !== null) {
        d.waitLeft -= dt
        if (d.waitLeft <= 0) {
          const outcome = d.myFinish !== null && (d.rivalFinish === null || d.myFinish <= d.rivalFinish) ? 'won' : 'lost'
          const res = conclude({ outcome, reason: 'line', time: d.myFinish ?? d.elapsed }, { map, sendEnd: false })
          if (res) news.push(res)
          return news
        }
      } else if (d.elapsed > 45) {
        const res = conclude({ outcome: 'draw', reason: 'timeout', wireWhy: 'draw' }, { map, sendEnd: true })
        if (res) news.push(res)
      }
    }

    return news
  }

  function snapshot() {
    if (!active) return null
    const d = active
    return {
      id: d.id,
      rival: d.rival,
      mode: d.mode,
      stake: d.stake,
      phase: d.phase,
      countdown: round(d.countdown * 100) / 100,
      elapsed: round(d.elapsed * 100) / 100,
      leader: d.leader,
      gap: round(d.gap),
      dist: round(d.dist),
      len: d.len,
      winGap: WIN_GAP,
      progress: d.mode === 'drag' ? clamp(d.dist / d.len, 0, 1) : clamp((d.gap / WIN_GAP + 1) * 0.5, 0, 1),
      heatBonus: d.heatBonus,
      origin: { ...d.origin },
    }
  }

  function reset() {
    outgoing = null
    incoming = null
    active = null
    rematch = null
    peerCooldown.clear()
  }

  return {
    request,
    respond,
    forfeit,
    onEvent,
    onPeerLeave,
    frame,
    snapshot,
    reset,
    get active() { return snapshot() },
    get outgoing() { return outgoing ? { ...outgoing } : null },
    get incoming() { return incoming ? { ...incoming } : null },
    get rematch() { return rematch ? { ...rematch } : null },
    get streak() { return streak },
    get bestStreak() { return bestStreak },
    get stats() { return { wins, losses, streak, bestStreak } },
  }
}
