// Pure multiplayer Street Race state machine: preset City/Freeway courses AND 1-5 custom map pin
// checkpoint races, room-wide join lobby with countdown, deterministic sorted grid, automatic host
// migration, sequential anti-skip gate progression, 60 FPS live standings, 25 s DNF grace timer,
// field-scaled payouts, and anticheat.js witness quorum integration. Zero DOM / Three.js.
//
// Wire events aligned 1-to-1 with net/protocol.mjs:
//   mp-race-host    { map, type, v:1, eid, id, name, courseId?, pts?, laps?, contact?, heat?, pot?, waitS }
//   mp-race-join    { map, type, v:1, eid, id, ready, vIdx? }
//   mp-race-leave   { map, type, v:1, id, why?: 'forfeit'|'cancel' }
//   mp-race-go      { map, type, v:1, eid, id, delayMs, grid: [peerId], seed? }
//   mp-race-prog    { map, type, v:1, id, gate, s, t }
//   mp-race-fin     { map, type, v:1, eid, id, t, dnf? }
//   mp-race-witness { map, type, v:1, id, order: [peerId], times: { [id]: num } }

import { createWitness } from './anticheat.js'
import { buildMpEvent, cleanMatchId, cleanPeerId, electCoordinator, makeMatchId, sanitizeText, validateMpEvent } from './mpProtocol.js'

const { floor, hypot, max, min, round } = Math

export const RACE_MAX_PLAYERS = 16
export const RACE_DEFAULT_WAIT_S = 20
export const RACE_GO_DELAY_MS = 3500
export const RACE_DNF_GRACE_S = 25
export const RACE_PROG_INTERVAL_S = 1.0
export const RACE_GATE_RADIUS = 24
export const RACE_ANTI_FARM_MS = 90_000
export const RACE_MAX_POT = 2500

// Deterministic staggered 2-wide grid slot for peerId in sorted grid array.
export function gridSlotOf(grid, peerId, { spacing = 9, laneOffsets = [-1.8, 1.8] } = {}) {
  const idx = Array.isArray(grid) ? grid.indexOf(peerId) : -1
  if (idx < 0) return null
  const lanes = laneOffsets.length || 1
  const row = floor(idx / lanes)
  const col = idx % lanes
  return {
    index: idx,
    row,
    col,
    backMetres: row * spacing,
    laneOff: laneOffsets[col] ?? 0,
  }
}

// Compute field-scaled cash payout for finish place (1-indexed) out of total racers.
export function mpRacePayout(place, fieldSize, { pot = 0, dnf = false } = {}) {
  if (dnf || !Number.isInteger(place) || place < 1) return 0
  const n = max(1, Number(fieldSize) || 1)
  if (n < 2) return 0 // solo test run pays no multiplayer prize
  const firstPrize = 2500 + 800 * min(10, n - 1) + max(0, min(RACE_MAX_POT, round(pot)))
  if (place === 1) return round(firstPrize)
  if (place === 2) return round(firstPrize * 0.55)
  if (place === 3) return round(firstPrize * 0.3)
  return 600
}

export function createMpRace({ now = Date.now, random = Math.random } = {}) {
  const lobbies = new Map() // raceId -> lobby object (so room can see available lobbies even before joining)
  let current = null // active lobby / countdown / racing / finished state that `me` is participating in
  const witness = createWitness()
  let lastPaidAt = -Infinity

  function makeLobby(ev, hostId) {
    return {
      id: ev.id,
      host: hostId,
      name: ev.name,
      courseId: ev.courseId ?? null,
      pts: ev.pts ? ev.pts.map(([x, z]) => [x, z]) : null,
      laps: ev.laps ?? 1,
      contact: ev.contact !== false,
      heat: !!ev.heat,
      pot: ev.pot ?? 0,
      waitS: ev.waitS,
      waitLeft: ev.waitS,
      createdAt: now(),
      participants: new Map([[hostId, { id: hostId, ready: true, vIdx: 0, joinedAt: now() }]]),
    }
  }

  function coordinatorOf(obj) {
    if (!obj) return null
    const ids = obj.participants ? [...obj.participants.keys()] : obj.racers ? [...obj.racers.keys()].filter((id) => !obj.racers.get(id).gone) : []
    if (obj.host && ids.includes(obj.host)) return obj.host
    return electCoordinator(ids)
  }

  function host({
    me,
    name = 'Street Race',
    courseId = null,
    pts = null,
    laps = 1,
    contact = true,
    heat = false,
    pot = 0,
    waitS = RACE_DEFAULT_WAIT_S,
    vIdx = 0,
    map = null,
  } = {}) {
    const idMe = cleanPeerId(me)
    if (!idMe) return { ok: false, error: 'invalid-me' }
    if (current && current.phase !== 'finished') return { ok: false, error: 'busy' }
    if (!courseId && (!Array.isArray(pts) || pts.length < 2 || pts.length > 8)) {
      return { ok: false, error: 'missing-course' }
    }
    const id = makeMatchId(random)
    const cleanName = sanitizeText(name, 40) || 'Street Race'
    const payload = {
      id,
      name: cleanName,
      waitS: max(5, min(45, round(waitS))),
      laps: max(1, min(5, round(laps))),
      contact: !!contact,
      heat: !!heat,
      pot: max(0, min(RACE_MAX_POT, round(pot))),
      ...(courseId ? { courseId } : {}),
      ...(pts ? { pts: pts.map(([x, z]) => [round(x * 10) / 10, round(z * 10) / 10]) } : {}),
    }
    const event = buildMpEvent('mp-race-host', payload, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }

    const lobby = makeLobby(event, idMe)
    lobby.participants.set(idMe, { id: idMe, ready: true, vIdx: max(0, min(21, round(vIdx))), joinedAt: now() })
    lobbies.set(id, lobby)
    current = {
      ...lobby,
      me: idMe,
      phase: 'lobby',
      grid: [],
      countdown: 0,
      elapsed: 0,
      totalGates: (pts ? pts.length - 1 : 1) * lobby.laps,
      courseMetres: 0,
      racers: new Map(),
      progIn: 0,
      graceLeft: null,
      witnessSent: false,
      results: null,
    }
    return { ok: true, id, event, race: snapshot() }
  }

  function join(raceId, { me, ready = true, vIdx = 0, map = null } = {}) {
    const id = cleanMatchId(raceId)
    const idMe = cleanPeerId(me)
    if (!id || !idMe) return { ok: false, error: 'invalid-args' }
    if (current && current.id !== id && current.phase !== 'finished') return { ok: false, error: 'busy' }
    const lobby = lobbies.get(id)
    if (!lobby) return { ok: false, error: 'not-found' }
    if (lobby.participants.size >= RACE_MAX_PLAYERS && !lobby.participants.has(idMe)) {
      return { ok: false, error: 'full' }
    }
    const cleanV = max(0, min(21, round(vIdx)))
    lobby.participants.set(idMe, { id: idMe, ready: !!ready, vIdx: cleanV, joinedAt: now() })
    const event = buildMpEvent('mp-race-join', { id, ready: !!ready, vIdx: cleanV }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }

    current = {
      ...lobby,
      me: idMe,
      phase: 'lobby',
      grid: [],
      countdown: 0,
      elapsed: 0,
      totalGates: (lobby.pts ? lobby.pts.length - 1 : 1) * lobby.laps,
      courseMetres: 0,
      racers: new Map(),
      progIn: 0,
      graceLeft: null,
      witnessSent: false,
      results: null,
    }
    return { ok: true, event, race: snapshot() }
  }

  function startNow({ me, map = null, delayMs = RACE_GO_DELAY_MS } = {}) {
    if (!current || current.phase !== 'lobby') return { ok: false, error: 'not-in-lobby' }
    const idMe = cleanPeerId(me ?? current.me)
    const coord = coordinatorOf(current)
    if (idMe !== coord) return { ok: false, error: 'not-coordinator' }
    const grid = [...current.participants.keys()].sort()
    if (!grid.length) return { ok: false, error: 'empty-grid' }
    const seed = floor(random() * 0x7fffffff)
    const cleanDelay = max(1500, min(6000, round(delayMs)))
    const event = buildMpEvent('mp-race-go', { id: current.id, delayMs: cleanDelay, grid, seed }, { map, random })
    if (!event) return { ok: false, error: 'invalid-event' }
    enterCountdown(current, { grid, delayMs: cleanDelay, rttMs: 0, isCoordinator: true })
    return { ok: true, event, race: snapshot() }
  }

  function enterCountdown(r, { grid, delayMs, rttMs = 0, isCoordinator = false }) {
    lobbies.delete(r.id)
    r.phase = 'countdown'
    r.grid = [...grid]
    const halfRtt = isCoordinator ? 0 : min(250, max(0, (Number(rttMs) || 0) / 2))
    r.countdown = max(0.3, (delayMs - halfRtt) / 1000)
    r.elapsed = 0
    r.racers = new Map()
    for (const id of grid) {
      r.racers.set(id, {
        id,
        gate: 0,
        s: 0,
        t: 0,
        finished: false,
        finishTime: null,
        dnf: false,
        gone: false,
      })
    }
  }

  // Configure course gate count & length once world.js lays out the road polyline.
  function configureCourse({ totalGates, courseMetres = 0 } = {}) {
    if (!current) return false
    if (Number.isInteger(totalGates) && totalGates >= 1) current.totalGates = totalGates
    if (Number.isFinite(courseMetres) && courseMetres > 0) current.courseMetres = round(courseMetres)
    return true
  }

  function leave({ me, why = 'forfeit', map = null } = {}) {
    if (!current) return { ok: false, error: 'no-race' }
    const idMe = cleanPeerId(me ?? current.me)
    const id = current.id
    const isCancel = current.phase === 'lobby' && coordinatorOf(current) === idMe && current.participants.size <= 1
    const cleanWhy = isCancel ? 'cancel' : why === 'cancel' ? 'cancel' : 'forfeit'
    const event = buildMpEvent('mp-race-leave', { id, why: cleanWhy }, { map, random })
    lobbies.delete(id)
    current = null
    return { ok: true, event }
  }

  // Compute live ordered standings (finished -> active by gate & s -> DNF).
  function standings(liveSByPeer = null) {
    if (!current) return []
    const getLiveS = (id) => (liveSByPeer instanceof Map ? liveSByPeer.get(id) : liveSByPeer?.[id])
    const rows = []
    for (const r of current.racers.values()) {
      const liveS = getLiveS(r.id)
      const s = !r.finished && !r.dnf && Number.isFinite(liveS) ? max(r.s, liveS) : r.s
      rows.push({ ...r, s })
    }
    rows.sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1
      if (a.finished && b.finished) return a.finishTime - b.finishTime
      if (a.dnf !== b.dnf) return a.dnf ? 1 : -1
      if (a.gate !== b.gate) return b.gate - a.gate
      if (a.s !== b.s) return b.s - a.s
      return a.id.localeCompare(b.id)
    })
    const leaderTime = rows[0]?.finished ? rows[0].finishTime : null
    const leaderS = rows[0]?.s ?? 0
    return rows.map((r, i) => ({
      place: i + 1,
      id: r.id,
      gate: r.gate,
      s: round(r.s),
      finished: r.finished,
      finishTime: r.finishTime,
      dnf: r.dnf,
      gapS: r.finished && leaderTime !== null ? round((r.finishTime - leaderTime) * 100) / 100 : null,
      gapM: !r.finished && !r.dnf ? max(0, round(leaderS - r.s)) : null,
    }))
  }

  function settle({ map = null } = {}) {
    if (!current || current.phase === 'finished') return null
    const r = current
    r.phase = 'finished'
    for (const racer of r.racers.values()) {
      if (!racer.finished) racer.dnf = true
    }
    const orderRows = standings()
    const order = orderRows.filter((x) => x.finished).map((x) => x.id)
    const times = Object.create(null)
    for (const x of orderRows) if (x.finished && Number.isFinite(x.finishTime)) times[x.id] = x.finishTime

    let witnessEvent = null
    if (!r.witnessSent && order.length >= 1) {
      r.witnessSent = true
      witness.report(r.me, r.id, { order, times })
      witnessEvent = buildMpEvent('mp-race-witness', { id: r.id, order, times }, { map, random })
    }

    const mine = orderRows.find((x) => x.id === r.me)
    const fieldSize = orderRows.length
    const t = now()
    let cash = 0
    if (mine && !mine.dnf) {
      const canPay = fieldSize >= 3 || t - lastPaidAt >= RACE_ANTI_FARM_MS
      if (canPay) {
        cash = mpRacePayout(mine.place, fieldSize, { pot: r.pot, dnf: false })
        if (cash > 0) lastPaidAt = t
      }
    }
    const verdict = witness.result(r.id, [...r.racers.keys()], { metres: r.courseMetres })
    r.results = {
      id: r.id,
      name: r.name,
      standings: orderRows,
      myPlace: mine?.place ?? fieldSize,
      myTime: mine?.finishTime ?? null,
      dnf: !!mine?.dnf,
      fieldSize,
      cash,
      witness: verdict,
    }
    return { type: 'finished', results: r.results, witnessEvent }
  }

  // Sequential anti-skip gate advancement for local player.
  function passGate({ s = 0, distToGate = Infinity, passRadius = RACE_GATE_RADIUS, map = null } = {}) {
    if (!current || current.phase !== 'racing') return []
    const r = current
    const mine = r.racers.get(r.me)
    if (!mine || mine.finished || mine.dnf) return []
    if (distToGate > passRadius) return []

    const news = []
    mine.gate += 1
    mine.s = max(mine.s, round(s * 10) / 10)
    mine.t = round(r.elapsed * 1000) / 1000

    if (mine.gate >= r.totalGates) {
      mine.finished = true
      mine.finishTime = max(1, mine.t)
      const finEv = buildMpEvent('mp-race-fin', { id: r.id, t: mine.finishTime }, { map, random })
      if (finEv) news.push({ type: 'send', event: finEv })
      news.push({ type: 'my-finish', time: mine.finishTime, standings: standings() })
      if (r.graceLeft === null) r.graceLeft = RACE_DNF_GRACE_S
      if (allDone(r)) {
        const done = settle({ map })
        if (done) news.push(done)
      }
    } else {
      const progEv = buildMpEvent('mp-race-prog', { id: r.id, gate: mine.gate, s: mine.s, t: mine.t }, { map, random })
      if (progEv) news.push({ type: 'send', event: progEv })
      r.progIn = RACE_PROG_INTERVAL_S
      news.push({ type: 'gate', gate: mine.gate, totalGates: r.totalGates, t: mine.t })
    }
    return news
  }

  const allDone = (r) => [...r.racers.values()].every((x) => x.finished || x.dnf)

  function onEvent(rawEvent, fromPeer, { me, rttMs = 0, map = null } = {}) {
    const from = cleanPeerId(fromPeer)
    const idMe = cleanPeerId(me)
    if (!from || !idMe || from === idMe) return []
    const check = validateMpEvent(rawEvent)
    if (!check.ok) return []
    const ev = check.event
    const news = []

    if (ev.type === 'mp-race-host') {
      const lobby = makeLobby(ev, from)
      lobbies.set(ev.id, lobby)
      news.push({ type: 'hosted', lobby: lobbySummary(lobby) })
      return news
    }

    if (ev.type === 'mp-race-join') {
      const lobby = lobbies.get(ev.id)
      if (lobby && lobby.participants.size < RACE_MAX_PLAYERS) {
        lobby.participants.set(from, { id: from, ready: ev.ready, vIdx: ev.vIdx ?? 0, joinedAt: now() })
        if (current && current.id === ev.id && current.phase === 'lobby') {
          current.participants = lobby.participants
        }
        news.push({ type: 'joined', id: ev.id, peerId: from, count: lobby.participants.size })
      }
      return news
    }

    if (ev.type === 'mp-race-leave') {
      const lobby = lobbies.get(ev.id)
      if (lobby) {
        lobby.participants.delete(from)
        if (ev.why === 'cancel' || lobby.participants.size === 0) {
          lobbies.delete(ev.id)
        } else if (lobby.host === from) {
          const next = electCoordinator([...lobby.participants.keys()])
          if (next) lobby.host = next
        }
      }
      if (current && current.id === ev.id) {
        if (current.phase === 'lobby') {
          current.participants.delete(from)
          if (ev.why === 'cancel' && from === current.host && current.participants.size <= 1) {
            current = null
            news.push({ type: 'cancelled', id: ev.id })
          } else {
            const migrated = handleHostMigration(current, from)
            if (migrated) news.push({ type: 'host-migrated', id: ev.id, host: current.host })
          }
        } else if (current.phase === 'countdown' || current.phase === 'racing') {
          const racer = current.racers.get(from)
          if (racer && !racer.finished) {
            racer.dnf = true
            racer.gone = true
            news.push({ type: 'racer-dnf', id: ev.id, peerId: from })
            if (allDone(current)) {
              const done = settle({ map })
              if (done) news.push(done)
            }
          }
        }
      }
      return news
    }

    if (ev.type === 'mp-race-go') {
      lobbies.delete(ev.id)
      if (!current || current.id !== ev.id || current.phase !== 'lobby') return news
      if (!ev.grid.includes(idMe)) return news
      enterCountdown(current, { grid: ev.grid, delayMs: ev.delayMs, rttMs, isCoordinator: false })
      news.push({ type: 'go', race: snapshot() })
      return news
    }

    if (ev.type === 'mp-race-prog') {
      if (!current || current.id !== ev.id || current.phase !== 'racing') return news
      const racer = current.racers.get(from)
      if (!racer || racer.finished || racer.dnf) return news
      // Anti-skip guard: peers cannot jump backwards or more than +2 gates per update.
      if (ev.gate >= racer.gate && ev.gate <= racer.gate + 2 && ev.gate <= current.totalGates) {
        racer.gate = ev.gate
      }
      racer.s = max(racer.s, ev.s)
      racer.t = ev.t
      return news
    }

    if (ev.type === 'mp-race-fin') {
      if (!current || current.id !== ev.id || (current.phase !== 'racing' && current.phase !== 'finished')) return news
      const racer = current.racers.get(from)
      if (!racer) return news
      if (ev.dnf) {
        racer.dnf = true
      } else if (!racer.finished) {
        racer.finished = true
        racer.finishTime = ev.t
        racer.gate = current.totalGates
        if (current.graceLeft === null) current.graceLeft = RACE_DNF_GRACE_S
        news.push({ type: 'racer-finished', id: ev.id, peerId: from, time: ev.t })
      }
      if (current.phase === 'racing' && allDone(current)) {
        const done = settle({ map })
        if (done) news.push(done)
      }
      return news
    }

    if (ev.type === 'mp-race-witness') {
      witness.report(from, ev.id, { order: ev.order, times: ev.times })
      if (current && current.id === ev.id && current.results) {
        current.results.witness = witness.result(ev.id, [...current.racers.keys()], { metres: current.courseMetres })
      }
      return news
    }

    return news
  }

  function handleHostMigration(r, gonePeer) {
    if (!r || r.host !== gonePeer) return false
    const next = electCoordinator([...r.participants.keys()])
    if (!next) return false
    r.host = next
    return true
  }

  function onPeerLeave(peerId, { map = null } = {}) {
    const id = cleanPeerId(peerId)
    if (!id) return []
    const news = []
    for (const [rid, lobby] of [...lobbies.entries()]) {
      if (!lobby.participants.delete(id)) continue
      if (lobby.participants.size === 0) lobbies.delete(rid)
      else if (lobby.host === id) {
        const next = electCoordinator([...lobby.participants.keys()])
        if (next) lobby.host = next
      }
    }
    if (!current) return news
    if (current.phase === 'lobby') {
      current.participants.delete(id)
      if (handleHostMigration(current, id)) {
        news.push({ type: 'host-migrated', id: current.id, host: current.host })
      }
    } else if (current.phase === 'countdown' || current.phase === 'racing') {
      const racer = current.racers.get(id)
      if (racer && !racer.finished) {
        racer.dnf = true
        racer.gone = true
        news.push({ type: 'racer-dnf', id: current.id, peerId: id })
        if (allDone(current)) {
          const done = settle({ map })
          if (done) news.push(done)
        }
      }
    }
    return news
  }

  function frame(dt, { myS = 0, liveSByPeer = null, map = null } = {}) {
    const news = []
    if (!(dt > 0)) return news
    for (const [rid, lobby] of [...lobbies.entries()]) {
      lobby.waitLeft -= dt
      if (lobby.waitLeft <= -5 && (!current || current.id !== rid)) lobbies.delete(rid)
    }
    if (!current) return news
    const r = current

    if (r.phase === 'lobby') {
      r.waitLeft = max(0, r.waitLeft - dt)
      const coord = coordinatorOf(r)
      if (r.waitLeft <= 0 && coord === r.me) {
        const go = startNow({ me: r.me, map })
        if (go.ok) {
          news.push({ type: 'send', event: go.event })
          news.push({ type: 'go', race: go.race })
        }
      }
      return news
    }

    if (r.phase === 'countdown') {
      r.countdown -= dt
      if (r.countdown <= 0) {
        r.countdown = 0
        r.phase = 'racing'
        r.elapsed = 0
        r.progIn = RACE_PROG_INTERVAL_S
        news.push({ type: 'started', id: r.id, name: r.name })
      }
      return news
    }

    if (r.phase === 'racing') {
      r.elapsed += dt
      const mine = r.racers.get(r.me)
      if (mine && !mine.finished && !mine.dnf) {
        mine.s = max(mine.s, round(max(0, myS) * 10) / 10)
        mine.t = round(r.elapsed * 1000) / 1000
        if ((r.progIn -= dt) <= 0) {
          r.progIn = RACE_PROG_INTERVAL_S
          const progEv = buildMpEvent('mp-race-prog', { id: r.id, gate: mine.gate, s: mine.s, t: mine.t }, { map, random })
          if (progEv) news.push({ type: 'send', event: progEv })
        }
      }
      if (r.graceLeft !== null) {
        r.graceLeft = max(0, r.graceLeft - dt)
        if (r.graceLeft <= 0 || allDone(r)) {
          const done = settle({ map })
          if (done) news.push(done)
        }
      }
      // Keep live standings fresh on snapshot requests.
      r.lastStandings = standings(liveSByPeer)
    }
    return news
  }

  function lobbySummary(l) {
    return {
      id: l.id,
      host: l.host,
      name: l.name,
      courseId: l.courseId,
      pts: l.pts ? l.pts.map(([x, z]) => [x, z]) : null,
      laps: l.laps,
      contact: l.contact,
      heat: l.heat,
      pot: l.pot,
      waitLeft: max(0, round(l.waitLeft)),
      count: l.participants.size,
      participants: [...l.participants.keys()],
    }
  }

  function snapshot(liveSByPeer = null) {
    if (!current) return null
    const r = current
    return {
      id: r.id,
      host: r.host,
      coordinator: coordinatorOf(r),
      name: r.name,
      courseId: r.courseId,
      pts: r.pts ? r.pts.map(([x, z]) => [x, z]) : null,
      laps: r.laps,
      contact: r.contact,
      heat: r.heat,
      pot: r.pot,
      phase: r.phase,
      waitLeft: max(0, round(r.waitLeft)),
      countdown: round(r.countdown * 100) / 100,
      elapsed: round(r.elapsed * 100) / 100,
      totalGates: r.totalGates,
      grid: [...r.grid],
      mySlot: gridSlotOf(r.grid, r.me),
      participants: [...r.participants.keys()],
      standings: r.phase === 'racing' || r.phase === 'finished' ? standings(liveSByPeer) : [],
      graceLeft: r.graceLeft !== null ? round(r.graceLeft) : null,
      results: r.results ? { ...r.results } : null,
    }
  }

  function clearFinished() {
    if (current?.phase === 'finished') current = null
  }

  function reset() {
    lobbies.clear()
    current = null
  }

  return {
    host,
    join,
    startNow,
    configureCourse,
    leave,
    passGate,
    standings,
    onEvent,
    onPeerLeave,
    frame,
    snapshot,
    clearFinished,
    reset,
    get active() { return snapshot() },
    get openLobbies() { return [...lobbies.values()].filter((l) => l.waitLeft > 0).map(lobbySummary) },
  }
}
