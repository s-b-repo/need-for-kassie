// Spontaneous free-roam Outrun duels: flash brights or hoot behind a roaming runner to launch an
// instant rolling-start distance battle with zero menus. Leader calls the route on open Gauteng streets;
// pull 250 m clear to take the pot, risk Double-or-Nothing chain streaks, or earn +75% HEAT OUTRUN bonus
// if KSS crashes the battle. Pure rules & state machine (no DOM, no Three.js).

const { abs, cos, floor, hypot, max, min, round, sin } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const WIN_GAP = 250 // metres clear to win or lose
export const WIN_HOLD = 0.8 // seconds holding >= WIN_GAP
export const STAKE_BASE = [1200, 2200, 3800, 6200, 9500] // by car class D..S (0..4)
export const HEAT_BONUS = 1.75 // +75% if KSS joins mid-duel
export const CHAIN_WINDOW = 5.5 // s after win to flash brights for Double-or-Nothing
export const CHAIN_MULTS = [1.0, 1.5, 2.0, 2.75] // streak 0, 1, 2, 3+
export const MAX_TIME = 180 // s max duel duration
export const CHALLENGE_RANGE = 95 // m brights challenge range
export const HOOT_RANGE = 65 // m hoot challenge range
const SWAP_DIST = 48 // m proximity within which an overtake swaps the leader
const SWAP_AHEAD = 8 // m lead required to flip leader cleanly (hysteresis)

// 8 invented Jozi / Gauteng midnight outrun runners across classes D..S (valid model.js vehicles/parts)
export const RUNNER_ROSTER = [
  { id: 'vusi', name: 'Vusi "Redline"', crew: 'N1 Midnight', tier: 0, colour: '#f59e0b', pace: 0.92,
    build: { vehicle: 1, paint: 2, glow: 3, rims: 2, wing: 1, engine: 1, tyres: 1, boost: 1, exhaust: 1 } },
  { id: 'lerato', name: 'Lerato "M1 Ghost"', crew: 'Night Toll', tier: 1, colour: '#a855f7', pace: 0.96,
    build: { vehicle: 10, paint: 5, glow: 6, rims: 4, wing: 2, engine: 1, tyres: 2, boost: 1, exhaust: 2 } },
  { id: 'themba', name: 'Themba "Gusheshe"', crew: 'Soweto Drift', tier: 1, colour: '#ef4444', pace: 0.97,
    build: { vehicle: 17, paint: 1, glow: 2, rims: 5, wing: 1, engine: 2, tyres: 1, boost: 1, exhaust: 3 } },
  { id: 'kagiso', name: 'Kagiso "Spaza"', crew: 'East Rand Run', tier: 2, colour: '#10b981', pace: 1.0,
    build: { vehicle: 2, paint: 4, glow: 4, rims: 3, wing: 2, engine: 2, tyres: 2, boost: 2, exhaust: 2 } },
  { id: 'naledi', name: 'Naledi "Highveld"', crew: 'Sandton Fast', tier: 2, colour: '#38bdf8', pace: 1.02,
    build: { vehicle: 4, paint: 6, glow: 8, rims: 6, wing: 3, engine: 2, tyres: 2, boost: 2, exhaust: 3 } },
  { id: 'mdu', name: 'Mdu "Bhubesi"', crew: 'Vaal Thunder', tier: 3, colour: '#f97316', pace: 1.04,
    build: { vehicle: 11, paint: 3, glow: 1, rims: 5, wing: 2, engine: 2, tyres: 2, boost: 2, exhaust: 4 } },
  { id: 'zinhle', name: 'Zinhle "Bergwind"', crew: 'Midrand Apex', tier: 3, colour: '#ec4899', pace: 1.06,
    build: { vehicle: 21, paint: 7, glow: 9, rims: 7, wing: 3, engine: 2, tyres: 2, boost: 2, exhaust: 4 } },
  { id: 'jabu', name: 'Jabu "Ingwe"', crew: 'Gauteng Crown', tier: 4, colour: '#eab308', pace: 1.09,
    build: { vehicle: 12, paint: 0, glow: 10, rims: 7, wing: 4, engine: 2, tyres: 2, boost: 2, exhaust: 4 } },
]

export function pickRunner(classIdx = 1, rng = Math.random, excludeIds = null) {
  const tier = clamp(round(classIdx), 0, 4)
  const skip = excludeIds ? new Set(excludeIds) : null
  const near = RUNNER_ROSTER.filter((r) => abs(r.tier - tier) <= 1 && (!skip || !skip.has(r.id)))
  const pool = near.length ? near : RUNNER_ROSTER.filter((r) => !skip || !skip.has(r.id))
  const list = pool.length ? pool : RUNNER_ROSTER
  return list[min(list.length - 1, floor(rng() * list.length))]
}

export function chainMultFor(streak = 0) {
  return CHAIN_MULTS[clamp(floor(streak), 0, CHAIN_MULTS.length - 1)]
}

export function stakeForOutrun(classIdx = 1, streak = 0, cash = Infinity) {
  const base = STAKE_BASE[clamp(round(classIdx), 0, STAKE_BASE.length - 1)]
  const raw = round((base * chainMultFor(streak)) / 50) * 50
  if (!Number.isFinite(cash)) return raw
  // Always keep outrun accessible even when broke (minimum R400 street wager)
  return max(400, min(raw, max(400, floor((cash * 0.6) / 50) * 50)))
}

export function createOutrun({
  winGap = WIN_GAP,
  winHold = WIN_HOLD,
  stake = STAKE_BASE[1],
  streak = 0,
  maxTime = MAX_TIME,
  runner = RUNNER_ROSTER[0],
  initialLeader = 'rival',
} = {}) {
  let state = 'run' // 'run' | 'won' | 'lost' | 'draw'
  let leader = initialLeader === 'player' ? 'player' : 'rival'
  let gap = leader === 'player' ? 1 : -1
  let dist = 1
  let elapsed = 0
  let holdWin = 0
  let holdLose = 0
  let heatBonus = false
  let chainLeft = 0
  let reason = null
  let payout = 0
  const mult = chainMultFor(streak)

  const currentPot = () => round(stake * mult * (heatBonus ? HEAT_BONUS : 1))

  function finish(nextState, why, cash) {
    state = nextState
    reason = why
    payout = cash
    if (nextState === 'won') chainLeft = CHAIN_WINDOW
    else chainLeft = 0
  }

  function step(dt, { player, rival, heat = 0, playerWrecked = false, rivalWrecked = false, busted = false } = {}) {
    const events = []
    if (!(dt > 0)) return events

    if (state === 'won') {
      if (chainLeft > 0) {
        chainLeft = max(0, chainLeft - dt)
        if (chainLeft === 0) events.push({ type: 'chain-expired' })
      }
      return events
    }
    if (state !== 'run') return events

    elapsed += dt

    if (heat >= 1 && !heatBonus) {
      heatBonus = true
      events.push({
        type: 'heat-upgrade',
        mult: HEAT_BONUS,
        pot: currentPot(),
        callout: 'HEAT OUTRUN! +75% PAYOUT!',
      })
    }

    if (busted) {
      finish('lost', 'busted', -stake)
      events.push({ type: 'lost', reason: 'busted', cash: -stake, callout: 'OUTRUN BUSTED!' })
      return events
    }
    if (playerWrecked) {
      finish('lost', 'wrecked', -stake)
      events.push({ type: 'lost', reason: 'wrecked', cash: -stake, callout: 'OUTRUN WRECKED!' })
      return events
    }
    if (rivalWrecked) {
      const pot = currentPot()
      finish('won', 'rival-wrecked', pot)
      events.push({ type: 'won', reason: 'rival-wrecked', cash: pot, streak: streak + 1, heatBonus, callout: 'RIVAL WRECKED — OUTRUN WON!' })
      return events
    }

    if (player && rival) {
      const dx = (player.x ?? 0) - (rival.x ?? 0)
      const dz = (player.z ?? 0) - (rival.z ?? 0)
      dist = hypot(dx, dz)

      // Hysteretic leader determination when cars are within overtaking proximity
      if (dist < SWAP_DIST) {
        const ph = player.h ?? 0, rh = rival.h ?? 0
        const pAhead = dx * sin(ph) - dz * cos(ph) // > 0 when rival is behind player's nose
        const rAhead = -dx * sin(rh) + dz * cos(rh) // > 0 when player is behind rival's nose
        if (leader === 'rival' && pAhead > SWAP_AHEAD && rAhead < -4) {
          leader = 'player'
          holdLose = 0
          events.push({ type: 'lead-change', leader: 'player', callout: 'YOU LEAD — CALL THE ROUTE!' })
        } else if (leader === 'player' && rAhead > SWAP_AHEAD && pAhead < -4) {
          leader = 'rival'
          holdWin = 0
          events.push({ type: 'lead-change', leader: 'rival', callout: runner.name + ' TAKES THE LEAD!' })
        }
      }

      gap = leader === 'player' ? dist : -dist

      if (gap >= winGap) {
        holdWin += dt
        holdLose = 0
        if (holdWin >= winHold) {
          const pot = currentPot()
          finish('won', 'gapped', pot)
          events.push({ type: 'won', reason: 'gapped', cash: pot, streak: streak + 1, heatBonus, callout: 'GAPPED! OUTRUN WON!' })
          return events
        }
      } else if (gap <= -winGap) {
        holdLose += dt
        holdWin = 0
        if (holdLose >= winHold) {
          finish('lost', 'dropped', -stake)
          events.push({ type: 'lost', reason: 'dropped', cash: -stake, callout: 'DROPPED! ' + runner.name + ' WINS!' })
          return events
        }
      } else {
        holdWin = max(0, holdWin - dt * 1.5)
        holdLose = max(0, holdLose - dt * 1.5)
      }
    }

    if (elapsed >= maxTime) {
      if (leader === 'player' && gap >= 25) {
        const pot = round(currentPot() * 0.5)
        finish('won', 'timeout-lead', pot)
        events.push({ type: 'won', reason: 'timeout-lead', cash: pot, streak: streak + 1, heatBonus, callout: 'TIME UP — LEAD WIN!' })
      } else {
        finish('draw', 'timeout', 0)
        events.push({ type: 'draw', reason: 'timeout', cash: 0, callout: 'OUTRUN TIME UP — DRAW' })
      }
    }

    return events
  }

  return {
    step,
    get state() { return state },
    get leader() { return leader },
    get gap() { return gap },
    get dist() { return dist },
    get winGap() { return winGap },
    get progress() { return clamp(gap / winGap, -1, 1) },
    get stake() { return stake },
    get streak() { return streak },
    get pot() { return currentPot() },
    get heatBonus() { return heatBonus },
    get chainLeft() { return chainLeft },
    get elapsed() { return elapsed },
    get remaining() { return max(0, maxTime - elapsed) },
    get reason() { return reason },
    get payout() { return payout },
    get runner() { return runner },
  }
}
