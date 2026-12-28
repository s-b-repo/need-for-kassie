// Free-roam Outrun life plugin (features.js): spawns glowing street runners cruising Gauteng's
// main roads. Flash high-beams (F) or hoot (H) near a runner for an instant zero-menu rolling-start
// Outrun battle (outrun.js). Uses deeds.js for persistence so no new storage keys are required.
//
//   const outrun = createOutrunLife(h)
//   outrun.frame(dt, road)
//   outrun.heard(name, detail)   reacts to 'brights' and 'hoot'
//   outrun.marks()               minimap marks for roaming runners and active rival
//   outrun.began(job) / outrun.landed() / outrun.dispose()
//   outrun.active / outrun.near / outrun.streak / outrun.chainLeft

import { createOutrun, pickRunner, stakeForOutrun, CHALLENGE_RANGE, HOOT_RANGE, WIN_GAP } from './outrun.js'
import { goesOn } from './wayahead.js'
import { at as lineAt, join, raceLanes } from './freeway.js'

const { abs, atan2, cos, floor, hypot, max, min, round, sin, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))

export const MAX_RUNNERS = 2
export const SPAWN_FIRST = 16 // s before first roaming runner spawns
export const SPAWN_EVERY = 35 // s between runner spawns
export const DESPAWN_DIST = 540 // m beyond which idle runners despawn
const CRUISE_MIN = 14
const CRUISE_MAX = 25

export function createOutrunLife(h) {
  const { car, city, traffic } = h
  const F = h.F ?? { oneway: 1, tunnel: 4 }
  const TILE = h.TILE ?? 500
  const rng = () => (h.random ? h.random() : Math.random())
  const most = h.low ? 1 : MAX_RUNNERS

  const runners = [] // [{ id, runner, a, line, state, t, hazardLeft, stuck, back }]
  let active = null // { duel, entry, stake, lastLeader }
  let chainOffer = null // { runner, entry, streak, left }
  let spawnWait = SPAWN_FIRST
  let streak = 0
  let seq = 0

  const mainRoads = (e) => e.kind <= 3 && !(e.flags & F.tunnel)
  const anyRoads = (e) => e.kind < 8 && !(e.flags & F.tunnel)

  function playerClass() {
    try {
      const top = h.spec && h.build ? h.spec(h.build)?.top : 0
      if (!top) return 1
      if (top < 42) return 0
      if (top < 50) return 1
      if (top < 58) return 2
      if (top < 67) return 3
      return 4
    } catch {
      return 1
    }
  }

  function ladderDuelActive() {
    return Boolean(h.features?.get?.('streetracers')?.duel)
  }

  function calm() {
    const quiet = h.quiet ? h.quiet() : true
    return Boolean(quiet && !h.online?.active && !active && !ladderDuelActive())
  }

  function removeRunner(entry) {
    const idx = runners.indexOf(entry)
    if (idx >= 0) runners.splice(idx, 1)
    entry.gone = true
    entry.a?.remove?.()
  }

  function dropAll() {
    if (active) {
      active = null
      h.goal?.(null)
    }
    chainOffer = null
    for (const r of runners.slice()) removeRunner(r)
    spawnWait = SPAWN_FIRST
  }

  function extendRoute(entry, metres = 950) {
    if (!city?.roadAlong) return false
    const c = entry.a.car
    const way = goesOn(city, { x: c.x, z: c.z, h: c.h }, metres, { roads: mainRoads })
      ?? goesOn(city, { x: c.x, z: c.z, h: c.h }, metres, { roads: anyRoads })
    if (!way || way.metres < 120) return false
    const line = join([way])
    entry.line = line
    const road = city.roadAlong(c.x, c.z, c.h, 15)
    const off = road ? (raceLanes(road.e, !!(road.e.flags & F.oneway))[0] ?? 0) : 0
    const pace = active?.entry === entry ? (entry.runner.pace ?? 1.0) : 0.82
    entry.a.follow(line, { s: 4, off, pace, corner: active?.entry === entry ? 0.96 : 0.82, passes: true })
    return true
  }

  function spawnRunner(forcedRunner = null) {
    if (!city?.roadAlong || !h.actors?.add || !car) return false
    const from = { x: car.x, z: car.z, h: car.h ?? 0 }
    const way = goesOn(city, from, 950, { roads: mainRoads }) ?? goesOn(city, from, 800, { roads: anyRoads })
    if (!way || way.metres < 220) return false

    const line = join([way])
    const startBase = min(way.metres - 50, 155 + rng() * 110)
    let chosen = null
    for (let k = 0; k < 5 && !chosen; k++) {
      const s = clamp(startBase + k * 18, 65, max(65, way.metres - 35))
      const c = lineAt(line, s)
      const road = city.roadAlong(c.x, c.z, c.h, 14)
      if (!road) continue
      if (city.has && !city.has(floor(c.x / TILE), floor(-c.z / TILE))) continue
      const off = raceLanes(road.e, !!(road.e.flags & F.oneway))[0] ?? 0
      const p = lineAt(line, s, off)
      if (hypot(p.x - car.x, p.z - car.z) < 55) continue
      let clear = true
      if (traffic?.n) {
        for (let i = 0; i < traffic.n && clear; i++) {
          if (abs(traffic.x[i] - p.x) < 9 && abs(traffic.z[i] - p.z) < 9) clear = false
        }
      }
      if (clear) chosen = { s, p, off, y: road.y ?? (car.y ?? 0) }
    }
    if (!chosen) return false

    const runner = forcedRunner ?? pickRunner(playerClass(), rng, runners.map((r) => r.runner.id))
    const speed = clamp((car.speed ?? 0) * 0.8 + 10, CRUISE_MIN, CRUISE_MAX)
    const id = 'outrun:' + runner.id + ':' + ++seq
    const entry = {
      id,
      runner,
      a: null,
      line,
      state: 'cruise',
      t: 0,
      hazardLeft: 0,
      stuck: 0,
      back: 0,
      gone: false,
    }
    const a = h.actors.add({
      id,
      build: runner.build,
      x: chosen.p.x,
      z: chosen.p.z,
      h: chosen.p.h,
      y: chosen.y,
      speed,
      name: runner.name,
      colour: runner.colour,
      edge: true,
      onHit: () => {
        if (!active && !entry.sore) {
          entry.sore = true
          h.say?.(runner.name + ': Flash your brights if you want to run!', 3)
        }
      },
    })
    a.lights = true
    a.follow(line, { s: chosen.s, off: chosen.off, pace: 0.82, corner: 0.82, passes: true })
    entry.a = a
    runners.push(entry)
    return entry
  }

  // Dynamic chase controller when the player leads and calls the route
  function chasePlayer(dt, actor, entry) {
    const c = actor.car
    const dx = car.x - c.x, dz = car.z - c.z
    const dist = hypot(dx, dz)
    // Aim slightly ahead of player's nose for natural pursuit arc
    const leadT = clamp(dist / 45, 0.15, 0.9)
    const tx = car.x + (car.vx ?? 0) * leadT
    const tz = car.z + (car.vz ?? 0) * leadT
    const wantH = atan2(tx - c.x, -(tz - c.z))
    const err = wrap(wantH - (c.h ?? 0))

    if (entry.back > 0) {
      entry.back = max(0, entry.back - dt)
      Object.assign(actor.input, { gas: 0, brake: 1, dir: err >= 0 ? -0.7 : 0.7, hand: false, boost: false })
      return
    }

    entry.stuck = (c.speed ?? 0) < 1.8 && dist > 16 ? entry.stuck + dt : 0
    if (entry.stuck > 2.6) {
      entry.stuck = 0
      entry.back = 1.1
      return
    }

    const dir = clamp(err * 2.1, -1, 1)
    const sharp = abs(err) > 0.75 && (c.speed ?? 0) > 16
    const pace = entry.runner.pace ?? 1.0
    const wantBoost = dist > 38 && abs(err) < 0.25 && (c.speed ?? 0) > 15 && pace >= 0.96
    Object.assign(actor.input, {
      gas: sharp ? 0.2 : 1,
      brake: sharp ? 0.65 : 0,
      dir,
      hand: abs(err) > 1.35 && (c.speed ?? 0) > 12,
      boost: wantBoost,
    })
  }

  function applyLeaderAI(entry, leader) {
    if (!entry?.a) return
    if (leader === 'player') {
      entry.a.mode = 'drive'
      entry.a.think = (dt, actor) => chasePlayer(dt, actor, entry)
    } else {
      entry.a.think = null
      if (!extendRoute(entry, 1100) && entry.line) {
        entry.a.follow(entry.line, { s: entry.a.driver?.s ?? 0, off: 0, pace: entry.runner.pace ?? 1.0, corner: 0.96, passes: true })
      }
    }
  }

  function nearestRunner(range = CHALLENGE_RANGE) {
    if (!car) return null
    let best = null, bestD = range
    for (const r of runners) {
      if (r.gone || !r.a?.car) continue
      const c = r.a.car
      if (abs((c.y ?? 0) - (car.y ?? 0)) > 6) continue
      const d = hypot(c.x - car.x, c.z - car.z)
      if (d <= bestD) { best = r; bestD = d }
    }
    return best ? { entry: best, dist: bestD } : null
  }

  function ladderRacerCloser(dist) {
    const list = h.actors?.list
    if (!Array.isArray(list) || !car) return false
    for (const a of list) {
      if (!a || a.gone || !String(a.id ?? '').startsWith('racer:')) continue
      if (hypot(a.car.x - car.x, a.car.z - car.z) < dist) return true
    }
    return false
  }

  function startDuel(entry, nextStreak = 0) {
    if (!entry || active || h.online?.active || ladderDuelActive()) return false
    if (h.quiet && !h.quiet()) return false

    const stake = stakeForOutrun(playerClass(), nextStreak, h.wallet?.cash ?? Infinity)
    const c = entry.a.car
    const ahead = (car.x - c.x) * sin(car.h ?? 0) - (car.z - c.z) * cos(car.h ?? 0)
    const initialLeader = ahead > 6 ? 'player' : 'rival'
    const duel = createOutrun({ stake, streak: nextStreak, runner: entry.runner, initialLeader })

    entry.state = 'duel'
    entry.hazardLeft = 1.1
    entry.a.hazard = true
    entry.a.lights = true
    chainOffer = null

    active = { duel, entry, stake, lastLeader: duel.leader }
    applyLeaderAI(entry, duel.leader)

    const prefix = nextStreak > 0 ? 'DOUBLE-OR-NOTHING ×' + (nextStreak + 1) + '! ' : 'OUTRUN! '
    h.showCallout?.(prefix + entry.runner.name.toUpperCase() + ' — R' + stake, '#f59e0b')
    h.playToneFX?.('race_go')
    h.say?.(entry.runner.name + ': You flashed — now hold the road! First to ' + WIN_GAP + 'm takes R' + stake + '.', 4)
    updateGoal()
    return true
  }

  function updateGoal() {
    if (!active) return
    const d = active.duel
    const leadLabel = d.leader === 'player' ? 'YOU LEAD +' : d.runner.name + ' LEADS -'
    const heatTag = d.heatBonus ? ' · HEAT ×1.75' : ''
    h.goal?.({
      title: 'OUTRUN · ' + d.runner.name,
      sub: leadLabel + round(abs(d.gap)) + 'm / ' + d.winGap + 'm · R' + d.pot + heatTag,
      progress: (d.progress + 1) * 0.5,
    })
  }

  function finishDuel(ev) {
    if (!active) return
    const { duel, entry, stake } = active
    active = null
    h.goal?.(null)

    if (ev.type === 'won') {
      if (h.pay) h.pay(ev.cash, 'outrun')
      else h.wallet?.add?.(ev.cash)
      streak = ev.streak
      h.deeds?.add?.('outrun-won', 1)
      if (ev.heatBonus) h.deeds?.add?.('outrun-heat-won', 1)
      h.deeds?.top?.('outrun-streak', streak)
      h.guild?.progressGoal?.('duels', 1)
      chainOffer = { runner: duel.runner, entry, streak, left: duel.chainLeft }
      entry.state = 'cool'
      h.showCallout?.(ev.callout + ' +R' + ev.cash + ' — FLASH F FOR DOUBLE-OR-NOTHING!', '#22c55e')
      h.playToneFX?.('race_win')
    } else if (ev.type === 'lost') {
      if (h.charge) h.charge(stake, 'outrun')
      streak = 0
      chainOffer = null
      entry.state = 'cool'
      h.showCallout?.(ev.callout, '#ef4444')
      h.playToneFX?.('race_lose')
    } else {
      chainOffer = null
      entry.state = 'cool'
      h.showCallout?.(ev.callout, '#94a3b8')
    }
  }

  function heard(name, detail = {}) {
    if (name !== 'brights' && name !== 'hoot') return false
    if (active || h.online?.active || ladderDuelActive()) return false

    // Double-or-Nothing chain re-challenge on brights flash right after a win
    if (name === 'brights' && chainOffer && chainOffer.left > 0) {
      let target = chainOffer.entry
      if (!target || target.gone || !target.a?.car || hypot(target.a.car.x - car.x, target.a.car.z - car.z) > 220) {
        target = spawnRunner(chainOffer.runner)
      }
      if (target) return startDuel(target, chainOffer.streak)
      return false
    }

    const range = name === 'brights' ? (detail.range ?? CHALLENGE_RANGE) : HOOT_RANGE
    const cand = nearestRunner(range)
    if (!cand) return false
    if (name === 'hoot' && ladderRacerCloser(cand.dist)) return false
    return startDuel(cand.entry, 0)
  }

  function frame(dt) {
    if (!(dt > 0)) return

    if (chainOffer) {
      chainOffer.left = max(0, chainOffer.left - dt)
      if (chainOffer.left === 0) {
        chainOffer = null
        streak = 0
      }
    }

    if (active) {
      const { duel, entry } = active
      if (entry.hazardLeft > 0) {
        entry.hazardLeft = max(0, entry.hazardLeft - dt)
        if (entry.hazardLeft === 0 && entry.a) entry.a.hazard = false
      }
      if (entry.gone || !entry.a?.car) {
        active = null
        h.goal?.(null)
        return
      }

      const rc = entry.a.car
      const events = duel.step(dt, {
        player: { x: car.x, z: car.z, h: car.h ?? 0, speed: car.speed ?? 0 },
        rival: { x: rc.x, z: rc.z, h: rc.h ?? 0, speed: rc.speed ?? 0 },
        heat: h.chase?.heat ?? 0,
        playerWrecked: Boolean(h.wreck || (car.damage ?? 0) >= 1),
        rivalWrecked: Boolean((rc.damage ?? 0) >= 1),
        busted: Boolean(h.bust),
      })

      for (const ev of events) {
        if (ev.type === 'lead-change') {
          h.showCallout?.(ev.callout, ev.leader === 'player' ? '#22c55e' : '#f59e0b')
          applyLeaderAI(entry, ev.leader)
        } else if (ev.type === 'heat-upgrade') {
          h.showCallout?.(ev.callout, '#ef4444')
          h.playToneFX?.('siren_alert')
        } else if (ev.type === 'won' || ev.type === 'lost' || ev.type === 'draw') {
          finishDuel(ev)
          return
        }
      }

      // Keep rival's freeform line extending ahead whenever rival leads
      if (duel.leader === 'rival' && entry.a.driver && entry.line) {
        if (entry.line.len - entry.a.driver.s < 260) extendRoute(entry, 950)
      }
      updateGoal()
      return
    }

    // Idle runner lifecycle: cruise, extend routes, despawn far, spawn new when calm
    for (const entry of runners.slice()) {
      entry.t += dt
      if (entry.gone || !entry.a?.car) { removeRunner(entry); continue }
      const d = hypot(entry.a.car.x - car.x, entry.a.car.z - car.z)
      if (d > DESPAWN_DIST || (entry.state === 'cool' && entry.t > 25 && d > 180)) {
        removeRunner(entry)
        continue
      }
      if (entry.a.driver && entry.line && entry.line.len - entry.a.driver.s < 200) {
        extendRoute(entry, 850)
      }
      entry.a.car.damage = min(entry.a.car.damage ?? 0, 0.35)
    }

    if (calm() && runners.length < most) {
      spawnWait -= dt
      if (spawnWait <= 0) {
        const ok = spawnRunner()
        spawnWait = ok ? SPAWN_EVERY : 10
      }
    }
  }

  function marks() {
    const out = []
    for (const r of runners) {
      if (r.gone || !r.a?.car) continue
      out.push({
        x: r.a.car.x,
        z: r.a.car.z,
        colour: r.runner.colour,
        kind: active?.entry === r ? 'outrun-rival' : 'outrun',
        label: r.runner.name,
      })
    }
    return out
  }

  return {
    frame,
    heard,
    marks,
    began: () => dropAll(),
    landed: () => dropAll(),
    dispose: () => dropAll(),
    nearestRunner,
    spawnRunner,
    get active() { return active ? active.duel : null },
    get near() { return nearestRunner(CHALLENGE_RANGE) },
    get streak() { return streak },
    get chainLeft() { return chainOffer?.left ?? 0 },
    get runners() { return runners.slice() },
  }
}
