// Spontaneous free-roam Outrun duels: flash brights or hoot behind a roaming runner to launch an
// instant rolling-start distance battle with zero menus. Leader calls the route on open Gauteng streets;
// pull 250 m clear to take the pot, risk Double-or-Nothing chain streaks, earn +75% HEAT OUTRUN bonus
// if KSS crashes the battle, clear the 8-runner Outrun Blacklist for the Midnight Crown (+15% night
// race/outrun purse), and unlock the Boss Outrun. Pure rules & state machine (no DOM, no Three.js).
import { CLASSES, letterOf } from './bench.js'
import { stock, whole, valid } from './model.js'

const { abs, cos, floor, hypot, max, min, round, sin } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const WIN_GAP = 250 // metres clear to win or lose
export const BOSS_WIN_GAP = 300 // metres clear for the Midnight Boss Outrun
export const WIN_HOLD = 0.8 // seconds holding >= WIN_GAP
export const STAKE_BASE = [1200, 2200, 3800, 6200, 9500] // by car class D..S (0..4)
export const HEAT_BONUS = 1.75 // +75% if KSS joins mid-duel
export const MIDNIGHT_CROWN_BONUS = 1.15 // +15% night race & outrun purse once all 8 runners are beaten
export const CHAIN_WINDOW = 5.5 // s after win to flash brights for Double-or-Nothing
export const CHAIN_MULTS = [1.0, 1.5, 2.0, 2.75] // streak 0, 1, 2, 3+
export const MAX_TIME = 180 // s max duel duration
export const CHALLENGE_RANGE = 95 // m brights challenge range
export const HOOT_RANGE = 65 // m hoot challenge range
export const BEAT_PREFIX = 'outrun-beat:'
export const CROWN_DEED = 'outrun-crown'
export const BOSS_DEED = 'outrun-boss-won'
const SWAP_DIST = 48 // m proximity within which an overtake swaps the leader
const SWAP_AHEAD = 8 // m lead required to flip leader cleanly (hysteresis)
const TAUNT_INTERVAL = 15 // s between mid-duel radio taunts

// 8 invented Jozi / Gauteng midnight outrun runners across classes D..S (valid model.js builds,
// deduplicated against ladder.js PEOPLE, drag.js STRIP, and saga.js story cast).
export const RUNNER_ROSTER = [
  {
    id: 'thabo', name: 'Thabo "Boostline"', crew: 'N1 Midnight', tier: 0, colour: '#f59e0b', pace: 0.92,
    build: { vehicle: 9, paint: 2, glow: 3, rims: 2, wing: 0, engine: 0, tyres: 0, boost: 1, exhaust: 1 },
    taunts: {
      start: ['Flashing brights at my Bafana? Let us see what you brought!', 'You wanted the road — try keep up past the off-ramp!'],
      ahead: ['Check your mirrors, boet — oh wait, I am in front!', 'Old saloon, fresh boost. Catch me if you can!'],
      behind: ['Hold on, my turbo is still waking up!', 'Do not get comfortable up front, I know every shortcut here!'],
      close: ['Door to door on the N1! This is how Jozi runs!', 'Careful with that paint, friend — lane is tight!'],
      heat: ['Blue lights! Good, now the pot gets real!', 'KSS wants in! Floor it — +75% if we drop them!'],
      win: ['Back to the garage, my bra. N1 Midnight stays undefeated!'],
      lose: ['Eish, fair play! Scratch my name off your list.'],
    },
  },
  {
    id: 'nomvula', name: 'Nomvula "M1 Ghost"', crew: 'Night Express', tier: 1, colour: '#a855f7', pace: 0.96,
    build: { vehicle: 1, paint: 5, glow: 6, rims: 4, wing: 1, engine: 0, tyres: 0, boost: 1, exhaust: 2 },
    taunts: {
      start: ['Brights accepted. Follow my tail lights if you can spot them.', 'M1 at midnight is mine. Show me your line.'],
      ahead: ['Like a ghost in the slipstream — gone!', 'Too slow through the sweepers, darling.'],
      behind: ['Nice pass. Let us see if you hold it past the next junction.', 'You call the route then — I am right on your boot.'],
      close: ['Clean driving! Keep it off the barriers.', 'Inches between us — do not blink now!'],
      heat: ['Siren behind us! Bigger money, zero brakes!', 'KSS crashed our run — stay sharp!'],
      win: ['Vanished before the toll. Better luck next night.'],
      lose: ['Sharp driving. You earned that check mark.'],
    },
  },
  {
    id: 'sizwe', name: 'Sizwe "Gusheshe"', crew: 'Soweto Drift', tier: 1, colour: '#ef4444', pace: 0.97,
    build: { vehicle: 17, paint: 1, glow: 2, rims: 5, wing: 1, engine: 0, tyres: 2, boost: 1, exhaust: 3 },
    taunts: {
      start: ['Haibo! Challenging a box-shape at night? Brave!', 'Let the tyres talk, my bra — 250 metres settles it!'],
      ahead: ['Smell that exhaust! Soweto Drift runs these streets!', 'Sideways and still pulling away!'],
      behind: ['Hey! Save some tarmac for me!', 'You are quick on the straight, wait for the next corner!'],
      close: ['Yoh, this is a proper run! Keep pushing!', 'Two cars, one street — love this vibe!'],
      heat: ['KSS sirens! Now it feels like a real Saturday night!', 'Blue lights make the pot sweeter — do not lift!'],
      win: ['The Gusheshe takes the cash! Come back with slicks.'],
      lose: ['Sho! Respect, chief. That car moves!'],
    },
  },
  {
    id: 'sello', name: 'Sello "Spaza"', crew: 'East Rand Run', tier: 2, colour: '#10b981', pace: 1.0,
    build: { vehicle: 10, paint: 4, glow: 4, rims: 3, wing: 1, engine: 1, tyres: 0, boost: 2, exhaust: 2 },
    taunts: {
      start: ['East Rand rules: no map, no excuses, first to 250m!', 'You flashed first — do not regret it!'],
      ahead: ['Too much turbo for you, chief!', 'Pulling bus lengths already!'],
      behind: ['Wait up — I just hit third gear!', 'Good route call, but I am reeling you in!'],
      close: ['Neck and neck! Whoever brakes first loses!', 'We are flying through these robots!'],
      heat: ['KSS on the radio! Hold flat and take the heat bonus!', 'Police want a piece of the action — double down!'],
      win: ['East Rand collects! See you at the next robot.'],
      lose: ['Hectic pace! You took my spot tonight.'],
    },
  },
  {
    id: 'khanyi', name: 'Khanyi "Highveld"', crew: 'Sandton Fast', tier: 2, colour: '#38bdf8', pace: 1.02,
    build: { vehicle: 21, paint: 6, glow: 8, rims: 6, wing: 2, engine: 1, tyres: 0, boost: 2, exhaust: 3 },
    taunts: {
      start: ['Sandton money on the tarmac. Hope your brakes are fresh.', 'Let us make this quick — I have somewhere to be.'],
      ahead: ['Effortless. Check the gap bar.', 'You are fading fast in my rear view!'],
      behind: ['Alright, you actually have pace. Pushing harder now.', 'Do not think 100 metres is safe!'],
      close: ['Fastest traffic weave I have seen all week!', 'Right on my bumper — try going round the outside!'],
      heat: ['Oh great, KSS. Fine — more cash when I drop you both!', 'Siren heat! Watch the roadblocks ahead!'],
      win: ['Sandton Fast stays paid. Try tuning up first.'],
      lose: ['Impressive. Put my name on your blacklist.'],
    },
  },
  {
    id: 'mdu', name: 'Mdu "Bhubesi"', crew: 'Vaal Thunder', tier: 3, colour: '#f97316', pace: 1.04,
    build: { vehicle: 4, paint: 3, glow: 1, rims: 5, wing: 2, engine: 1, tyres: 0, boost: 2, exhaust: 4 },
    taunts: {
      start: ['You hear that thunder? Vaal power, full send!', 'Two-fifty clear or bust. Let us go!'],
      ahead: ['The lion eats first! Dropping you hard!', 'Cannot hear your engine over mine!'],
      behind: ['Ja, you are quick — let us see your bottle hold out!', 'Right behind you, waiting for one mistake!'],
      close: ['Heavy speed! Hold your nerve through the gap!', 'Now this is midnight racing!'],
      heat: ['KSS joined the hunt! +75% pot — nobody backs off!', 'Let the sirens sing! We run till 250!'],
      win: ['Vaal Thunder takes the pot! Better bring an A-class next time.'],
      lose: ['Jislaaik, you actually gapped me! Respect!'],
    },
  },
  {
    id: 'busi', name: 'Busi "Bergwind"', crew: 'Midrand Rush', tier: 3, colour: '#ec4899', pace: 1.06,
    build: { vehicle: 11, paint: 7, glow: 9, rims: 7, wing: 3, engine: 2, tyres: 0, boost: 2, exhaust: 4, stage: 1 },
    taunts: {
      start: ['Hot wind off the escarpment. Try staying in my wake!', 'Midrand Rush does not lift for corners. Ready?'],
      ahead: ['Gone with the wind! Two hundred metres coming up!', 'Your headlights are getting awfully small!'],
      behind: ['Nice route! Keep looking in that mirror though!', 'Almost got your slipstream — watch out!'],
      close: ['Flat out at two-forty! Do not touch the kerb!', 'Every metre counts now!'],
      heat: ['Blue lights! Extra 75% on the line — hold it pinned!', 'KSS cannot keep up with us anyway!'],
      win: ['Midrand Rush owns the night. Catch your breath!'],
      lose: ['You beat the Bergwind. Only Jabu left above me!'],
    },
  },
  {
    id: 'jabu', name: 'Jabu "Ingwe"', crew: 'Gauteng Crown', tier: 4, colour: '#eab308', pace: 1.09,
    build: { vehicle: 12, paint: 0, glow: 10, rims: 7, wing: 4, engine: 2, tyres: 1, boost: 2, exhaust: 4, stage: 2 },
    taunts: {
      start: ['Top of the blacklist. Beat me and the Midnight Crown is within reach.', 'The Ingwe does not chase — it hunts. Go!'],
      ahead: ['Leopard pace! You are running out of road!', 'Nobody catches the Gauteng Crown on open tar!'],
      behind: ['So the rumours about you were true! Let us open the bottle!', 'Not done yet — one bad turn and I am gone!'],
      close: ['Three hundred km/h in city lights — pure adrenaline!', 'Show me everything that build has!'],
      heat: ['KSS on both our tails! This is what legends are made of!', 'Heat Outrun at top tier — winner takes a fortune!'],
      win: ['The Crown stays right here. Come back faster.'],
      lose: ['Unbelievable! You took down the Ingwe. The Midnight Crown is yours!'],
    },
  },
]

// Boss Outrun unlocked once all 8 midnight runners on the Outrun Blacklist are defeated.
export const MIDNIGHT_BOSS = {
  id: 'mandla',
  name: 'Mandla "Zero Hour"',
  crew: 'Midnight Crown',
  tier: 4,
  boss: true,
  colour: '#ffd700',
  pace: 1.13,
  stakeMult: 2.0,
  winGap: BOSS_WIN_GAP,
  heatStart: 2,
  build: { vehicle: 20, paint: 5, glow: 11, rims: 7, wing: 4, engine: 2, tyres: 1, boost: 2, exhaust: 4, stage: 3 },
  taunts: {
    start: ['Eight runners fell to you. Now meet Zero Hour — 300 metres, double stakes, full heat!'],
    ahead: ['Electric torque, zero mercy. Try keeping Zero Hour in sight!', 'Three hundred metres comes quick when I open up!'],
    behind: ['You really earned that Crown! Push harder — I am not lifting!', 'Hold your line! Zero Hour never gives up a street!'],
    close: ['Best midnight battle Gauteng has seen in years!', 'Flat out through the city — do not blink!'],
    heat: ['Task Force sirens in the dark! Only the Midnight King walks away paid!'],
    win: ['Zero Hour keeps the night. Bring everything you have next time.'],
    lose: ['You outran Zero Hour! Gauteng midnight belongs to you now.'],
  },
}

const DEFAULT_TAUNTS = {
  start: ['You flashed — now hold the road!'],
  ahead: ['Check the gap! Pulling away!'],
  behind: ['Right on your bumper — do not slip!'],
  close: ['Neck and neck! Keep it pinned!'],
  heat: ['KSS joined in! +75% pot!'],
  win: ['Better luck next run!'],
  lose: ['Fair run! Pot is yours.'],
}

export function classIdxOf(build) {
  if (!build || typeof build !== 'object') return 1
  try {
    const full = whole({ ...stock, ...build })
    if (!valid(full)) return 1
    const idx = CLASSES.indexOf(letterOf(full))
    return idx >= 0 ? idx : 1
  } catch {
    return 1
  }
}

export function classLetterOf(build) {
  return CLASSES[classIdxOf(build)] ?? 'C'
}

export function tauntFor(runner, situation = 'close', rng = Math.random) {
  const pool = runner?.taunts?.[situation] ?? DEFAULT_TAUNTS[situation] ?? DEFAULT_TAUNTS.close
  if (!Array.isArray(pool) || !pool.length) return ''
  return pool[min(pool.length - 1, floor(rng() * pool.length))]
}

export const isNightHour = (hour) => hour >= 19 || hour < 5

export function hasMidnightCrown(deeds) {
  if (!deeds) return false
  if ((deeds.count?.(CROWN_DEED) ?? 0) > 0) return true
  return RUNNER_ROSTER.every((r) => (deeds.count?.(BEAT_PREFIX + r.id) ?? 0) > 0)
}

export function midnightPurseMult(deeds, hour = 22) {
  return hasMidnightCrown(deeds) && isNightHour(hour) ? MIDNIGHT_CROWN_BONUS : 1
}

export function outrunBlacklist(deeds) {
  const list = RUNNER_ROSTER.map((r) => {
    const wins = deeds?.count?.(BEAT_PREFIX + r.id) ?? 0
    return {
      id: r.id,
      name: r.name,
      crew: r.crew,
      tier: r.tier,
      klass: CLASSES[r.tier] ?? 'C',
      colour: r.colour,
      vehicle: r.build.vehicle,
      wins,
      defeated: wins > 0,
    }
  })
  const defeated = list.filter((r) => r.defeated).length
  const crown = defeated >= RUNNER_ROSTER.length || (deeds?.count?.(CROWN_DEED) ?? 0) > 0
  const bossWins = deeds?.count?.(BOSS_DEED) ?? 0
  return {
    list,
    defeated,
    total: RUNNER_ROSTER.length,
    crown,
    bossAvailable: crown,
    bossDefeated: bossWins > 0,
    bossWins,
    boss: MIDNIGHT_BOSS,
    perkText: '+15% night race & outrun purses',
  }
}

export function recordOutrunDefeat(deeds, runner) {
  if (!deeds || !runner?.id) {
    return { firstDefeat: false, newlyCrowned: false, bossDefeated: false, defeated: 0, total: RUNNER_ROSTER.length }
  }
  if (runner.boss || runner.id === MIDNIGHT_BOSS.id) {
    const prev = deeds.count?.(BOSS_DEED) ?? 0
    deeds.add?.(BOSS_DEED, 1)
    return {
      firstDefeat: prev === 0,
      newlyCrowned: false,
      bossDefeated: true,
      defeated: RUNNER_ROSTER.length,
      total: RUNNER_ROSTER.length,
    }
  }
  const hadCrown = hasMidnightCrown(deeds)
  const key = BEAT_PREFIX + runner.id
  const prev = deeds.count?.(key) ?? 0
  deeds.add?.(key, 1)
  const defeated = RUNNER_ROSTER.filter((r) => r.id === runner.id || (deeds.count?.(BEAT_PREFIX + r.id) ?? 0) > 0).length
  const newlyCrowned = !hadCrown && defeated >= RUNNER_ROSTER.length
  if (newlyCrowned) deeds.add?.(CROWN_DEED, 1)
  return {
    firstDefeat: prev === 0,
    newlyCrowned,
    bossDefeated: false,
    defeated,
    total: RUNNER_ROSTER.length,
  }
}

export function pickRunner(classIdx = 1, rng = Math.random, excludeIds = null, { deeds = null } = {}) {
  const tier = clamp(round(classIdx), 0, 4)
  const skip = excludeIds ? new Set(excludeIds) : null
  const near = RUNNER_ROSTER.filter((r) => abs(r.tier - tier) <= 1 && (!skip || !skip.has(r.id)))
  // Gently prefer undefeated blacklist runners near the player's class so the checklist progresses organically
  const unbeatenNear = deeds ? near.filter((r) => (deeds.count?.(BEAT_PREFIX + r.id) ?? 0) === 0) : []
  const pool = unbeatenNear.length ? unbeatenNear : near.length ? near : RUNNER_ROSTER.filter((r) => !skip || !skip.has(r.id))
  const list = pool.length ? pool : RUNNER_ROSTER
  return list[min(list.length - 1, floor(rng() * list.length))]
}

export function chainMultFor(streak = 0) {
  return CHAIN_MULTS[clamp(floor(streak), 0, CHAIN_MULTS.length - 1)]
}

export function stakeForOutrun(classIdx = 1, streak = 0, cash = Infinity, { boss = false } = {}) {
  const base = STAKE_BASE[clamp(round(classIdx), 0, STAKE_BASE.length - 1)] * (boss ? MIDNIGHT_BOSS.stakeMult : 1)
  const raw = round((base * chainMultFor(streak)) / 50) * 50
  if (!Number.isFinite(cash)) return raw
  // Always keep outrun accessible even when broke (minimum R400 street wager)
  return max(400, min(raw, max(400, floor((cash * 0.6) / 50) * 50)))
}

export function createOutrun({
  winGap = null,
  winHold = WIN_HOLD,
  stake = STAKE_BASE[1],
  streak = 0,
  maxTime = MAX_TIME,
  runner = RUNNER_ROSTER[0],
  initialLeader = 'rival',
  isBoss = Boolean(runner?.boss),
  crownBonus = false,
  rng = Math.random,
} = {}) {
  const targetGap = winGap ?? (isBoss ? (runner?.winGap ?? BOSS_WIN_GAP) : WIN_GAP)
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
  let tauntCd = 6
  let saidAhead = false
  let saidBehind = false
  let lastTaunt = { speaker: runner.name, line: tauntFor(runner, 'start', rng), situation: 'start', at: 0 }
  const mult = chainMultFor(streak)
  const crownMult = crownBonus ? MIDNIGHT_CROWN_BONUS : 1

  const currentPot = () => round(stake * mult * (heatBonus ? HEAT_BONUS : 1) * crownMult)

  function emitTaunt(events, situation, force = false) {
    if (!force && tauntCd > 0) return
    const line = tauntFor(runner, situation, rng)
    if (!line) return
    tauntCd = TAUNT_INTERVAL
    lastTaunt = { speaker: runner.name, line, situation, at: elapsed }
    events.push({ type: 'taunt', speaker: runner.name, line, situation })
  }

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
    tauntCd = max(0, tauntCd - dt)

    if (heat >= 1 && !heatBonus) {
      heatBonus = true
      events.push({
        type: 'heat-upgrade',
        mult: HEAT_BONUS,
        pot: currentPot(),
        callout: 'HEAT OUTRUN! +75% PAYOUT!',
      })
      emitTaunt(events, 'heat', true)
    }

    if (busted) {
      finish('lost', 'busted', -stake)
      events.push({ type: 'lost', reason: 'busted', cash: -stake, callout: 'OUTRUN BUSTED!', taunt: tauntFor(runner, 'win', rng) })
      return events
    }
    if (playerWrecked) {
      finish('lost', 'wrecked', -stake)
      events.push({ type: 'lost', reason: 'wrecked', cash: -stake, callout: 'OUTRUN WRECKED!', taunt: tauntFor(runner, 'win', rng) })
      return events
    }
    if (rivalWrecked) {
      const pot = currentPot()
      finish('won', 'rival-wrecked', pot)
      events.push({ type: 'won', reason: 'rival-wrecked', cash: pot, streak: streak + 1, heatBonus, isBoss, callout: 'RIVAL WRECKED — OUTRUN WON!', taunt: tauntFor(runner, 'lose', rng) })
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
          emitTaunt(events, 'behind')
        } else if (leader === 'player' && rAhead > SWAP_AHEAD && pAhead < -4) {
          leader = 'rival'
          holdWin = 0
          events.push({ type: 'lead-change', leader: 'rival', callout: runner.name + ' TAKES THE LEAD!' })
          emitTaunt(events, 'ahead')
        }
      }

      gap = leader === 'player' ? dist : -dist

      if (gap <= -100 && !saidAhead) { saidAhead = true; emitTaunt(events, 'ahead') }
      else if (gap >= 120 && !saidBehind) { saidBehind = true; emitTaunt(events, 'behind') }
      else if (abs(gap) < 40 && tauntCd <= 0 && elapsed > 8) emitTaunt(events, 'close')

      if (gap >= targetGap) {
        holdWin += dt
        holdLose = 0
        if (holdWin >= winHold) {
          const pot = currentPot()
          finish('won', 'gapped', pot)
          events.push({ type: 'won', reason: 'gapped', cash: pot, streak: streak + 1, heatBonus, isBoss, callout: isBoss ? 'BOSS GAPPED! MIDNIGHT LEGEND!' : 'GAPPED! OUTRUN WON!', taunt: tauntFor(runner, 'lose', rng) })
          return events
        }
      } else if (gap <= -targetGap) {
        holdLose += dt
        holdWin = 0
        if (holdLose >= winHold) {
          finish('lost', 'dropped', -stake)
          events.push({ type: 'lost', reason: 'dropped', cash: -stake, callout: 'DROPPED! ' + runner.name + ' WINS!', taunt: tauntFor(runner, 'win', rng) })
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
        events.push({ type: 'won', reason: 'timeout-lead', cash: pot, streak: streak + 1, heatBonus, isBoss, callout: 'TIME UP — LEAD WIN!', taunt: tauntFor(runner, 'lose', rng) })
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
    get winGap() { return targetGap },
    get progress() { return clamp(gap / targetGap, -1, 1) },
    get stake() { return stake },
    get streak() { return streak },
    get pot() { return currentPot() },
    get heatBonus() { return heatBonus },
    get isBoss() { return isBoss },
    get crownBonus() { return crownBonus },
    get chainLeft() { return chainLeft },
    get elapsed() { return elapsed },
    get remaining() { return max(0, maxTime - elapsed) },
    get reason() { return reason },
    get payout() { return payout },
    get runner() { return runner },
    get taunt() { return lastTaunt },
    get hud() {
      return {
        gap: round(gap),
        winGap: targetGap,
        progress: clamp(gap / targetGap, -1, 1),
        leader,
        routeCall: leader === 'player' ? 'YOU CALL THE ROUTE' : runner.name.toUpperCase() + ' CALLS THE ROUTE',
        pot: currentPot(),
        heatBonus,
        isBoss,
        remaining: max(0, maxTime - elapsed),
        taunt: lastTaunt,
      }
    },
  }
}
