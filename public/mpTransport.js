// Client-side multiplayer transport reliability, deduplication, RTT probing, host-disconnect
// coordinator election, and anti-cheat race witness wrapper (browser + Node safe, zero DOM/Three.js).
import { createWitness } from './anticheat.js'

export const RETRY_DELAYS = [250, 600, 1200]
export const BROADCAST_RESEND_MS = 320
export const DEDUP_MAX = 512
export const DEDUP_TTL_MS = 60_000
export const PING_TIMEOUT_MS = 6_000

const HEX64 = /^[0-9a-f]{64}$/
const EID_RE = /^[A-Za-z0-9_-]{4,16}$/

export function makeEid(seq = 1, now = Date.now()) {
  const a = (Math.floor(now) & 0xfffff).toString(36)
  const b = (seq & 0xfff).toString(36)
  return `e${a}${b}`.slice(0, 12)
}

// Deterministic host-disconnect handover: lexicographically smallest live 64-hex peerId wins.
export function electCoordinator(participants, liveMembers) {
  const live = liveMembers instanceof Set ? liveMembers : new Set(Array.isArray(liveMembers) ? liveMembers : [])
  const pool = []
  for (const id of Array.isArray(participants) ? participants : participants instanceof Set ? participants : []) {
    if (typeof id === 'string' && HEX64.test(id) && live.has(id) && !pool.includes(id)) pool.push(id)
  }
  if (!pool.length) return null
  pool.sort()
  return pool[0]
}

export function createMpTransport({
  sendEvent = () => {},
  me = () => null,
  mapStamp = () => null,
  now = () => Date.now(),
  maxPending = 64,
} = {}) {
  let seq = 0
  let pingSeq = 1
  const pending = new Map() // key -> { ev, to, nextAt, tries, isBroadcast }
  const seen = new Map() // `${from}:${eid}` -> ts
  const pings = new Map() // n -> { to, at }
  const rtts = new Map() // peerId -> ewma ms
  const witness = createWitness()

  function pruneSeen(t) {
    for (const [k, at] of seen) {
      if (t - at > DEDUP_TTL_MS) seen.delete(k)
      else break
    }
    while (seen.size > DEDUP_MAX) seen.delete(seen.keys().next().value)
  }

  function rememberSeen(from, eid, t) {
    const k = `${from}:${eid}`
    if (seen.has(k)) return false
    pruneSeen(t)
    seen.set(k, t)
    return true
  }

  function send(event, { reliable = false, to = null } = {}) {
    if (!event || typeof event !== 'object' || typeof event.type !== 'string') return null
    const stamp = event.map ?? mapStamp()
    if (!stamp) return null
    const t = now()
    const target = typeof to === 'string' && HEX64.test(to) ? to : typeof event.to === 'string' && HEX64.test(event.to) ? event.to : null
    const eid = reliable
      ? (typeof event.eid === 'string' && EID_RE.test(event.eid) ? event.eid : makeEid(++seq, t))
      : event.eid
    const payload = {
      ...event,
      map: stamp,
      v: 1,
      ...(eid ? { eid } : {}),
      ...(target ? { to: target } : {}),
    }
    sendEvent(payload)
    if (reliable && eid) {
      const key = target ? `${target}:${eid}` : `bcast:${eid}`
      if (pending.size >= maxPending) pending.delete(pending.keys().next().value)
      pending.set(key, {
        ev: payload,
        to: target,
        nextAt: t + (target ? RETRY_DELAYS[0] : BROADCAST_RESEND_MS),
        tries: 0,
        isBroadcast: !target,
      })
    }
    return payload
  }

  function sendAck(to, eid) {
    const stamp = mapStamp()
    if (!stamp || !HEX64.test(to) || !EID_RE.test(eid)) return
    sendEvent({ map: stamp, type: 'mp-ack', v: 1, to, eid })
  }

  function ping(peerId) {
    const stamp = mapStamp()
    if (!stamp || !HEX64.test(peerId)) return null
    const t = now()
    const n = pingSeq++ & 0x7fffffff
    if (pings.size >= 64) pings.delete(pings.keys().next().value)
    pings.set(n, { to: peerId, at: t })
    sendEvent({ map: stamp, type: 'mp-ping', v: 1, to: peerId, n, t0: Math.trunc(t) })
    return n
  }

  function receive(msg) {
    if (!msg || msg.type !== 'mesh-world-event' || !msg.event || typeof msg.from !== 'string') {
      return { handled: false, duplicate: false }
    }
    const ev = msg.event
    const from = msg.from
    const self = me()
    const t = now()

    if (ev.type === 'mp-ack' && typeof ev.eid === 'string') {
      const removed = pending.delete(`${from}:${ev.eid}`)
      return { handled: true, duplicate: false, acked: removed, eid: ev.eid, from }
    }

    if (ev.type === 'mp-ping' && Number.isInteger(ev.n)) {
      if (from === self) return { handled: true, duplicate: false }
      if (!ev.pong) {
        const stamp = mapStamp()
        if (stamp) sendEvent({ map: stamp, type: 'mp-ping', v: 1, to: from, n: ev.n, pong: true, ...(Number.isInteger(ev.t0) ? { t0: ev.t0 } : {}) })
        return { handled: true, duplicate: false, ping: true, from }
      }
      const req = pings.get(ev.n)
      if (req && req.to === from) {
        pings.delete(ev.n)
        const rtt = Math.max(0, Math.round(t - req.at))
        const prev = rtts.get(from)
        rtts.set(from, prev == null ? rtt : Math.round(prev * 0.7 + rtt * 0.3))
        return { handled: true, duplicate: false, pong: true, rtt: rtts.get(from), from }
      }
      return { handled: true, duplicate: false, pong: false, from }
    }

    // Acknowledge unicast reliable messages addressed to us (even if duplicate, in case our previous ACK dropped).
    const forUs = ev.to && self && ev.to === self && from !== self
    if (forUs && typeof ev.eid === 'string' && EID_RE.test(ev.eid)) {
      sendAck(from, ev.eid)
    }

    if (typeof ev.eid === 'string' && EID_RE.test(ev.eid) && from !== self) {
      if (!rememberSeen(from, ev.eid, t)) {
        return { handled: true, duplicate: true, event: ev, from }
      }
    }

    return { handled: false, duplicate: false, event: ev, from }
  }

  function step() {
    const t = now()
    let resent = 0
    for (const [k, item] of pending) {
      if (t < item.nextAt) continue
      if (item.isBroadcast) {
        sendEvent(item.ev)
        pending.delete(k)
        resent++
        continue
      }
      item.tries++
      if (item.tries > RETRY_DELAYS.length) {
        pending.delete(k)
        continue
      }
      sendEvent(item.ev)
      resent++
      if (item.tries < RETRY_DELAYS.length) item.nextAt = t + RETRY_DELAYS[item.tries]
      else pending.delete(k)
    }
    for (const [n, req] of pings) {
      if (t - req.at > PING_TIMEOUT_MS) pings.delete(n)
    }
    pruneSeen(t)
    return resent
  }

  function forget(peerId) {
    if (!peerId) return
    rtts.delete(peerId)
    for (const [k, item] of pending) if (item.to === peerId) pending.delete(k)
    for (const [n, req] of pings) if (req.to === peerId) pings.delete(n)
  }

  function reset() {
    pending.clear()
    seen.clear()
    pings.clear()
    rtts.clear()
  }

  return {
    send,
    sendReliable: (event, opts = {}) => send(event, { ...opts, reliable: true }),
    ping,
    receive,
    step,
    forget,
    reset,
    rttOf: (peerId) => rtts.get(peerId) ?? null,
    electCoordinator,
    reportRace: (observer, raceId, payload) => witness.report(observer, raceId, payload),
    raceResult: (raceId, members, opts) => witness.result(raceId, members, opts),
    get pendingCount() { return pending.size },
  }
}
