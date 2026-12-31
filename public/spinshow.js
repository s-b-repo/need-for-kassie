// Kasi Spinning Ring & Offline Car-Showoff Crowd Hype — pure rules (zero DOM / Three.js).
//
// Low-speed tight donuts, rev-pops, and car-dance moves draw a safe spectator ring around the car,
// climb a 4-tier Hype Meter, earn rolling crowd tips, and risk a KSS noise complaint past Tier 3.
// Touching any spectator immediately voids tips and scatters the crowd ("people are never points").
//
//   SPIN_PITCHES                       6 Gauteng spinning / showoff hotspots ([lat, lon])
//   TIERS                              4 hype tiers: Curb Lookers -> Gusheshe Legend
//   SPINNER_VEHICLES                   vehicles with +25% Kasi spinning authenticity bonus
//   createSpinShow({ random, rating }) -> { frame, poke, hitSpectator, ringSpots, state, reset }

const { abs, cos, floor, hypot, max, min, PI, round, sin } = Math
const TAU = 2 * PI

export const SPIN_PITCHES = [
  {
    id: 'soweto-vilakazi', name: 'Orlando West Spin Corner', suburb: 'Orlando West', at: [-26.2389, 27.9089], radius: 44,
    par: [110, 180, 250, 320],
    king: { id: 'king-soweto', name: 'Bra Vuyo "Smoke Cloud"', vehicle: 17, target: 320, skill: 0.78, style: 'deep Gusheshe angle' },
  },
  {
    id: 'newtown-square', name: 'Newtown Precinct Pitch', suburb: 'Newtown', at: [-26.2018, 28.0332], radius: 44,
    par: [120, 195, 270, 345],
    king: { id: 'king-newtown', name: 'Dudu "Switchblade"', vehicle: 13, target: 345, skill: 0.82, style: 'rapid switchback chains' },
  },
  {
    id: 'alex-pan', name: 'Alex Pan-Africa Ring', suburb: 'Alexandra', at: [-26.1038, 28.0972], radius: 44,
    par: [115, 190, 265, 340],
    king: { id: 'king-alex', name: 'Mphoza "Rubber King"', vehicle: 17, target: 340, skill: 0.84, style: 'relentless tyre smoke' },
  },
  {
    id: 'tembisa-plaza', name: 'Tembisa Corner Pitch', suburb: 'Tembisa', at: [-25.9968, 28.2275], radius: 44,
    par: [125, 205, 285, 365],
    king: { id: 'king-tembisa', name: 'Lefa "Backfire"', vehicle: 11, target: 365, skill: 0.86, style: 'flame pops & V8 thunder' },
  },
  {
    id: 'vosloorus-lot', name: 'Vosloorus Sunday Lot', suburb: 'Vosloorus', at: [-26.3578, 28.2082], radius: 44,
    par: [130, 215, 300, 385],
    king: { id: 'king-vosloorus', name: 'Sindi "Tar Dancer"', vehicle: 13, target: 385, skill: 0.90, style: 'crowd call-out variety' },
  },
  {
    id: 'pretoria-west', name: 'Pretoria West Showground', suburb: 'Pretoria West', at: [-25.7518, 28.1588], radius: 44,
    par: [140, 230, 320, 410],
    king: { id: 'king-pta', name: 'Oom Koosie "Diff Welded"', vehicle: 19, target: 410, skill: 0.93, style: 'full-lock bakkie spins' },
  },
]

// 13 = Shisa Spinner, 17 = Kasi Box 325 (model.js).
export const SPINNER_VEHICLES = [13, 17]
export const PITCH_RECORD_PREFIX = 'spin-pitch:'
export const PITCH_KING_PREFIX = 'spin-king:'
export const SPINOFF_TURN = 30 // seconds per alternating Spin-Off turn
export const TYRE_WEAR_RATE = 0.045 // rear tyre wear per second of intense donut spinning
export const TYRE_WEAR_STEP = 0.15 // notify host every 15% accumulated rear tyre burn

// Timed Crowd Call-Out Challenges triggered during Tier 2+ shows
export const CALLOUT_CHALLENGES = [
  { id: 'donuts-3', label: 'HOLD 3x DONUTS!', kind: 'donut', goal: 3, time: 14, hype: 28, cash: 450, mult: 1.35 },
  { id: 'switchback', label: 'SWITCHBACK CHAIN!', kind: 'flick', goal: 2, time: 13, hype: 32, cash: 520, mult: 1.4 },
  { id: 'flame-pop', label: 'FLAME BACKFIRE!', kind: 'flame', goal: 2, time: 10, hype: 24, cash: 380, mult: 1.25 },
  { id: 'car-bounce', label: 'BOUNCE THE SUSPENSION!', kind: 'dance', goal: 2, time: 11, hype: 26, cash: 400, mult: 1.3 },
]

export function pitchRecords(deeds) {
  return SPIN_PITCHES.map((p) => {
    const best = deeds?.best?.(PITCH_RECORD_PREFIX + p.id) ?? 0
    const kingWins = deeds?.count?.(PITCH_KING_PREFIX + p.id) ?? 0
    const crowned = best >= p.king.target || kingWins > 0
    const stars = p.par.slice(0, 3).filter((t) => best >= t).length
    return {
      id: p.id,
      name: p.name,
      suburb: p.suburb,
      par: p.par,
      king: p.king,
      best: best > 0 ? round(best) : null,
      stars,
      crowned,
      kingWins,
    }
  })
}

export function recordPitchScore(deeds, pitchId, score) {
  const pitch = SPIN_PITCHES.find((p) => p.id === pitchId)
  if (!pitch || !(score > 0)) return { isRecord: false, newlyCrowned: false, kingBeaten: false, best: 0, pitch: pitch ?? null }
  const cleanScore = round(score)
  const prevBest = deeds?.best?.(PITCH_RECORD_PREFIX + pitchId) ?? 0
  const wasCrowned = prevBest >= pitch.king.target || (deeds?.count?.(PITCH_KING_PREFIX + pitchId) ?? 0) > 0
  deeds?.top?.(PITCH_RECORD_PREFIX + pitchId, cleanScore)
  const kingBeaten = cleanScore >= pitch.king.target
  if (kingBeaten) deeds?.add?.(PITCH_KING_PREFIX + pitchId, 1)
  return {
    isRecord: cleanScore > prevBest,
    newlyCrowned: !wasCrowned && kingBeaten,
    kingBeaten,
    best: max(prevBest, cleanScore),
    previous: prevBest > 0 ? prevBest : null,
    pitch,
  }
}

export function isSpinKingAll(deeds) {
  return pitchRecords(deeds).every((r) => r.crowned)
}

export const SAFE_RING_MIN = 10.5
export const SAFE_RING_MAX = 13.8
export const MAX_TIPS = 4500
export const NOISE_WARN_AT = 8 // seconds at Tier 3+ before warning
export const NOISE_ALERT_AT = 15 // seconds at Tier 3+ before KSS is called
export const BANK_IDLE = 4.2 // calm seconds before rolling tips bank cleanly
export const EXIT_DIST = 34 // metres driven away from ring anchor to cleanly exit & bank

export const TIERS = [
  { tier: 0, at: 0, title: '', crowd: 0, tipRate: 0 },
  { tier: 1, at: 18, title: 'Curb Lookers', crowd: 6, tipRate: 28 },
  { tier: 2, at: 50, title: 'Corner Crowd', crowd: 9, tipRate: 54 },
  { tier: 3, at: 100, title: 'Kasi Block Party', crowd: 12, tipRate: 88 },
  { tier: 4, at: 165, title: 'Gusheshe Legend', crowd: 14, tipRate: 132 },
]

const RATING = { clean: 0, mild: 1, strong: 2 }
// [text, minRating]
export const HYPE_LINES = {
  cheer: [
    ['SHAYA! SHAYA!', 'clean'],
    ['SPIN IT, MY BRA!', 'clean'],
    ['YOH! SMELL THAT RUBBER!', 'clean'],
    ['GUSHESHE ENERGY!', 'clean'],
    ['HOLD THE ANGLE! HOLD IT!', 'clean'],
    ['WAIT FOR THE FLAME!', 'clean'],
    ['SOMEBODY FILM THIS!', 'clean'],
    ['THIS ONE KNOWS THE TAR!', 'clean'],
    ['MY TYRES ARE CRYING FOR YOU!', 'clean'],
    ['CALL HIS MOTHER, HE IS COOKING!', 'clean'],
    ['JOZI! WE HAVE A SHOW!', 'clean'],
    ['HAIBO! DO IT AGAIN!', 'clean'],
    ['CLEANER THAN SUNDAY SHOES!', 'clean'],
    ['EISH, MOER THAT TARMAC!', 'mild'],
  ],
  dance: [
    ['LOOK AT THE SUSPENSION!', 'clean'],
    ['BOUNCE IT, BOSS!', 'clean'],
    ['THE CAR HAS RHYTHM!', 'clean'],
    ['YES! PUT THE LIGHTS ON!', 'clean'],
  ],
  flame: [
    ['BOOM! DID YOU HEAR THAT?!', 'clean'],
    ['FIRE OUT THE BACK!', 'clean'],
    ['SOUNDED LIKE NEW YEAR!', 'clean'],
  ],
  noise: [
    ['Eish, somebody phoned KSS!', 'clean'],
    ['Wrap it up, blue lights coming!', 'clean'],
    ['Too loud! Time to dip, my bra!', 'clean'],
  ],
}

export function tierOf(hype) {
  let cur = TIERS[0]
  for (const t of TIERS) if (hype >= t.at) cur = t
  return cur
}

export function nearestPitch(pitches, x, z, maxDist = Infinity) {
  let best = null, bd = maxDist
  for (const p of pitches ?? []) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.z)) continue
    const d = hypot(p.x - x, p.z - z)
    if (d < bd) { bd = d; best = { ...p, d } }
  }
  return best
}

// Compute safe spectator ring spots (10.5..13.8 m) around center, facing inward.
export function ringSpots(center, count, { seed = 0, minR = SAFE_RING_MIN, maxR = SAFE_RING_MAX } = {}) {
  const n = max(0, min(14, floor(count || 0)))
  if (!n || !center) return []
  const out = []
  const acts = ['film', 'dance', 'point', 'film', 'dance']
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + ((seed * 1.618 + i * 0.37) % 0.35)
    const r = minR + ((i * 0.6180339 + seed) % 1) * (maxR - minR)
    const x = center.x + sin(a) * r
    const z = center.z - cos(a) * r
    // Facing back toward the car at center.
    const h = Math.atan2(center.x - x, center.z - z)
    out.push({ i, x, z, h, act: acts[(i + floor(seed * 7)) % acts.length] })
  }
  return out
}

export function createSpinShow({ random = Math.random, rating = 'strong' } = {}) {
  const allowed = (list) => {
    const lim = RATING[typeof rating === 'function' ? rating() : rating] ?? 2
    const pool = list.filter(([, r]) => (RATING[r] ?? 0) <= lim)
    return pool.length ? pool : list
  }
  const pick = (list) => {
    const pool = allowed(list)
    return pool[min(pool.length - 1, floor(random() * pool.length))][0]
  }

  let active = false
  let hype = 0
  let tier = 0
  let spins = 0
  let switchbacks = 0
  let accumYaw = 0
  let lastDir = 0
  let dirTimer = 0
  let tips = 0
  let idle = 0
  let cheerIn = 2.2
  let noise = 0
  let warned = false
  let alerted = false
  let anchor = null
  let pitch = null
  let bestHype = 0
  let totalShows = 0
  let lastHoot = -99
  let clock = 0
  // Timed Crowd Call-Out Challenge state (Tier 2+)
  let callout = null // { def, have, left }
  let calloutCd = 3.5
  let calloutsWon = 0
  let tipMult = 1
  // Rear tyre wear accumulator during spinning
  let tyreWear = 0
  let tyreReported = 0
  const tricks = new Set()

  function resetShow() {
    active = false
    hype = 0
    tier = 0
    spins = 0
    switchbacks = 0
    accumYaw = 0
    lastDir = 0
    dirTimer = 0
    tips = 0
    idle = 0
    cheerIn = 2.2
    noise = 0
    warned = false
    alerted = false
    anchor = null
    pitch = null
    callout = null
    calloutCd = 3.5
    calloutsWon = 0
    tipMult = 1
    tyreWear = 0
    tyreReported = 0
    tricks.clear()
  }

  function showScore() {
    return round(hype + spins * 18 + switchbacks * 25 + calloutsWon * 45 + tricks.size * 15)
  }

  function startCallout(news) {
    const def = CALLOUT_CHALLENGES[min(CALLOUT_CHALLENGES.length - 1, floor(random() * CALLOUT_CHALLENGES.length))]
    callout = { def, have: 0, left: def.time }
    news.push({
      type: 'callout-start',
      id: def.id,
      label: def.label,
      kind: def.kind,
      goal: def.goal,
      left: def.time,
      cash: def.cash,
      mult: def.mult,
    })
  }

  function progressCallout(kind, ctx, news) {
    if (!callout || callout.def.kind !== kind) return
    callout.have++
    if (callout.have >= callout.def.goal) {
      const def = callout.def
      callout = null
      calloutCd = 7
      calloutsWon++
      tipMult = min(2.2, tipMult * def.mult)
      tips = min(MAX_TIPS, tips + def.cash)
      applyHype(def.hype, ctx, news)
      news.push({
        type: 'callout-done',
        id: def.id,
        label: def.label,
        cash: def.cash,
        hype: def.hype,
        mult: round(tipMult * 100) / 100,
      })
    } else {
      news.push({
        type: 'callout-progress',
        id: callout.def.id,
        label: callout.def.label,
        have: callout.have,
        goal: callout.def.goal,
        left: round(callout.left * 10) / 10,
      })
    }
  }

  function multOf(ctx = {}) {
    let m = 1
    if (SPINNER_VEHICLES.includes(ctx.vehicle)) m *= 1.25
    if (ctx.atPitch || ctx.nearHotspot) m *= 1.2
    if (ctx.boombox) m *= 1.2
    if (ctx.shine) m *= 1.15
    if (ctx.underglow && (ctx.night ?? 0) > 0.35) m *= 1.1
    m *= 1 + 0.08 * min(4, tricks.size)
    return m
  }

  function applyHype(delta, ctx, news) {
    if (!(delta > 0)) return
    const prevTier = tier
    hype = min(220, hype + delta * multOf(ctx))
    idle = 0
    if (!active && hype >= 10) {
      active = true
      anchor = { x: ctx.x ?? 0, z: ctx.z ?? 0 }
      pitch = ctx.atPitch ?? null
      news.push({ type: 'start', anchor: { ...anchor }, pitch })
    }
    const next = tierOf(hype)
    if (next.tier > prevTier) {
      tier = next.tier
      const bonus = round(tier * 140 * (ctx.atPitch ? 1.25 : 1))
      tips = min(MAX_TIPS, tips + bonus)
      news.push({ type: 'tier', tier, title: next.title, crowd: next.crowd, cash: bonus })
    }
    if (hype > bestHype) bestHype = round(hype)
  }

  function bank(news) {
    const cash = tier >= 1 ? min(MAX_TIPS, max(250, round(tips / 10) * 10)) : 0
    const summary = {
      type: 'bank',
      cash,
      hype: round(hype),
      score: showScore(),
      tier,
      title: tierOf(hype).title,
      spins,
      switchbacks,
      calloutsWon,
      tyreWear: round(tyreWear * 1000) / 1000,
      pitch,
    }
    if (cash > 0) totalShows++
    resetShow()
    if (cash > 0) news.push(summary)
    return news
  }

  return {
    get state() {
      const t = tierOf(hype)
      return {
        active,
        hype: round(hype),
        score: active ? showScore() : 0,
        tier,
        title: t.title,
        crowd: active ? max(tier >= 1 ? t.crowd : 4, t.crowd) : 0,
        spins,
        switchbacks,
        tips: round(tips),
        noise: round(noise * 10) / 10,
        warned,
        alerted,
        anchor: anchor ? { ...anchor } : null,
        pitch,
        bestHype,
        totalShows,
        tricks: [...tricks],
        callout: callout ? { id: callout.def.id, label: callout.def.label, kind: callout.def.kind, have: callout.have, goal: callout.def.goal, left: round(callout.left * 10) / 10 } : null,
        calloutsWon,
        tipMult: round(tipMult * 100) / 100,
        tyreWear: round(tyreWear * 1000) / 1000,
      }
    },

    poke(kind, ctx = {}) {
      const news = []
      if (ctx.busy) return news
      if (kind === 'revpop') {
        tricks.add('flame')
        applyHype(active ? 11 : 12, ctx, news)
        if (active) {
          news.push({ type: 'cheer', line: pick(HYPE_LINES.flame), flash: true })
          progressCallout('flame', ctx, news)
        }
      } else if (kind === 'car-dance') {
        tricks.add('dance')
        applyHype(active ? 9 : 11, ctx, news)
        if (active) {
          news.push({ type: 'cheer', line: pick(HYPE_LINES.dance), flash: false })
          progressCallout('dance', ctx, news)
        }
      } else if (kind === 'hoot' && active && clock - lastHoot >= 3) {
        lastHoot = clock
        tricks.add('hoot')
        applyHype(4, ctx, news)
        news.push({ type: 'cheer', line: pick(HYPE_LINES.cheer), flash: false })
      }
      return news
    },

    hitSpectator() {
      if (!active && hype <= 0) return []
      const lost = round(tips)
      resetShow()
      return [{ type: 'void', lost }]
    },

    frame(dt, ctx = {}) {
      const news = []
      dt = max(0, min(0.25, Number(dt) || 0))
      if (!dt) return news
      clock += dt
      if (ctx.busy) {
        if (active) resetShow()
        return news
      }

      const speed = abs(Number(ctx.speed) || 0)
      const yawRate = Number(ctx.yawRate) || 0
      const slip = abs(Number(ctx.slip) || 0)
      const extSpin = !!ctx.spinning?.active
      // Tight Kasi donut detection: low-to-mid speed high-yaw rotation, or stuntdrive's spinning state.
      const tightDonut = extSpin || (speed >= 2.2 && speed <= 15.5 && abs(yawRate) >= 1.25 && (slip >= 0.3 || !!ctx.handbrake))
      const revving = !!ctx.revving && speed < 2.5

      if (dirTimer > 0) dirTimer = max(0, dirTimer - dt)

      if (tightDonut) {
        tricks.add('donut')
        const intensity = extSpin ? max(0.8, min(1.8, Number(ctx.spinning.intensity) || 1.1)) : min(1.6, abs(yawRate) / 1.5)
        applyHype(16 * intensity * dt, ctx, news)
        // Rear tyre rubber burn during extended donuts / line-lock burnouts
        const wearDelta = TYRE_WEAR_RATE * intensity * dt
        tyreWear = min(1, tyreWear + wearDelta)
        if (tyreWear - tyreReported >= TYRE_WEAR_STEP) {
          const stepDelta = round((tyreWear - tyreReported) * 1000) / 1000
          tyreReported = tyreWear
          news.push({
            type: 'tyre-wear',
            delta: stepDelta,
            total: round(tyreWear * 1000) / 1000,
            hot: tyreWear >= 0.6,
            critical: tyreWear >= 0.9,
          })
        }
        const dir = yawRate >= 0 ? 1 : -1
        if (lastDir && dir !== lastDir && dirTimer > 0 && abs(yawRate) >= 1.3) {
          // Clean CW <-> CCW spin switchback!
          tricks.add('flick')
          switchbacks++
          applyHype(14, ctx, news)
          news.push({ type: 'donut', spins, flick: true })
          progressCallout('flick', ctx, news)
          dirTimer = 0
        }
        lastDir = dir
        dirTimer = 3.5
        accumYaw += max(abs(yawRate), extSpin ? 1.9 : 0) * dt
        if (accumYaw >= TAU) {
          accumYaw -= TAU
          spins++
          applyHype(12, ctx, news)
          news.push({ type: 'donut', spins, flick: false })
          progressCallout('donut', ctx, news)
        }
      } else if (revving) {
        tricks.add('rev')
        applyHype(8 * dt, ctx, news)
      } else if (active) {
        idle += dt
        hype = max(0, hype - dt * 5.5)
      } else if (hype > 0) {
        hype = max(0, hype - dt * 7)
      }

      if (!active) return news

      // Rolling tips while a crowd is watching (multiplied by won Crowd Call-Outs).
      const t = tierOf(hype)
      if (t.tier >= 1 && idle < 1.8) {
        tips = min(MAX_TIPS, tips + t.tipRate * dt * (ctx.atPitch ? 1.25 : 1) * tipMult)
      }

      // Timed Crowd Call-Out Challenges during Tier 2+ shows.
      if (callout) {
        callout.left = max(0, callout.left - dt)
        if (callout.left === 0) {
          const failed = callout.def
          callout = null
          calloutCd = 8
          news.push({ type: 'callout-fail', id: failed.id, label: failed.label })
        }
      } else if (t.tier >= 2 && idle < 1.5) {
        calloutCd -= dt
        if (calloutCd <= 0) startCallout(news)
      }

      // Periodic crowd cheers & camera flashes.
      if ((cheerIn -= dt) <= 0 && t.tier >= 1) {
        cheerIn = max(2.2, 4.4 - t.tier * 0.5)
        news.push({ type: 'cheer', line: pick(HYPE_LINES.cheer), flash: t.tier >= 2 })
      }

      // KSS noise escalation at Tier 3+ (when not already in a high chase).
      if (t.tier >= 3 && idle < 2 && !(ctx.heat >= 2)) {
        noise += dt
        if (!warned && noise >= NOISE_WARN_AT) {
          warned = true
          news.push({ type: 'noise-warn', left: round(NOISE_ALERT_AT - noise), line: pick(HYPE_LINES.noise) })
        } else if (!alerted && noise >= NOISE_ALERT_AT) {
          alerted = true
          news.push({ type: 'noise-alert' })
        }
      } else if (noise > 0) {
        noise = max(0, noise - dt * 0.8)
      }

      // Clean exit: drove out of the ring or stopped showing off.
      const away = anchor ? hypot((ctx.x ?? 0) - anchor.x, (ctx.z ?? 0) - anchor.z) : 0
      if (idle >= BANK_IDLE || away > EXIT_DIST) return bank(news)

      return news
    },

    ringSpots,
    reset: resetShow,
  }
}

// ---- Head-to-Head AI Spin-Off Battle (alternating 30s turns judged on Angle, Smoke & Variety) ----
export function createSpinOff({
  pitch = SPIN_PITCHES[0],
  rival = pitch?.king ?? SPIN_PITCHES[0].king,
  stake = 1500,
  turnSec = SPINOFF_TURN,
  rounds = 1,
  random = Math.random,
} = {}) {
  const totalTurns = max(1, floor(rounds)) * 2
  let turnIndex = 0
  let phase = 'player' // 'player' | 'rival' | 'done'
  let left = turnSec
  let started = false
  let outcome = null

  const player = { angle: 0, smoke: 0, variety: 0, tricks: new Set(), spins: 0, accumYaw: 0, lastDir: 0, dirTimer: 0 }
  const ai = { angle: 0, smoke: 0, variety: 0, tricks: new Set(), spins: 0 }
  const totalOf = (s) => round(s.angle + s.smoke + s.variety)
  const snapOf = (s) => ({ angle: round(s.angle), smoke: round(s.smoke), variety: round(s.variety), total: totalOf(s), tricks: [...s.tricks], spins: s.spins })

  // AI pace calibrated to pitch king skill so 30s yields a competitive realistic score
  const skill = rival?.skill ?? 0.82
  const aiRates = {
    angle: (2.8 + skill * 2.4) * (0.9 + random() * 0.2),
    smoke: (2.2 + skill * 2.1) * (0.9 + random() * 0.2),
    varietyGoal: 4 + floor(skill * 2),
  }

  function finish(reason = 'judged', forceLoss = false) {
    phase = 'done'
    const pTot = totalOf(player), rTot = totalOf(ai)
    const won = !forceLoss && pTot > rTot
    const tie = !forceLoss && pTot === rTot
    const cash = won ? stake * 2 : tie ? stake : 0
    outcome = {
      type: 'spinoff-done',
      won,
      tie,
      reason,
      stake,
      cash,
      playerScore: pTot,
      rivalScore: rTot,
      breakdown: { player: snapOf(player), rival: snapOf(ai) },
      pitch,
      rival,
    }
    return [outcome]
  }

  function advanceTurn(news) {
    news.push({
      type: 'turn-end',
      who: phase,
      turn: turnIndex + 1,
      score: phase === 'player' ? totalOf(player) : totalOf(ai),
      breakdown: phase === 'player' ? snapOf(player) : snapOf(ai),
    })
    turnIndex++
    if (turnIndex >= totalTurns) {
      news.push(...finish('judged', false))
      return
    }
    phase = turnIndex % 2 === 0 ? 'player' : 'rival'
    left = turnSec
    news.push({ type: 'turn-start', who: phase, turn: turnIndex + 1, totalTurns, left })
  }

  function stepRival(dt) {
    ai.angle += aiRates.angle * dt
    ai.smoke += aiRates.smoke * dt
    const aiTricks = ['donut', 'flick', 'flame', 'burnout', 'dance', 'hoot']
    const want = min(aiRates.varietyGoal, 1 + floor(((turnSec - left) / max(1, turnSec)) * aiRates.varietyGoal))
    for (let i = 0; i < want; i++) ai.tricks.add(aiTricks[i])
    ai.variety = ai.tricks.size * 16
    ai.spins = floor(ai.angle / 28)
  }

  return {
    get state() {
      return {
        phase,
        turn: turnIndex + 1,
        totalTurns,
        left: round(left * 10) / 10,
        stake,
        pitch,
        rival,
        player: snapOf(player),
        ai: snapOf(ai),
        done: phase === 'done',
        outcome,
      }
    },

    poke(kind) {
      if (phase !== 'player') return []
      if (kind === 'revpop') {
        player.tricks.add('flame')
        player.smoke += 14
        player.variety = player.tricks.size * 18
      } else if (kind === 'car-dance') {
        player.tricks.add('dance')
        player.angle += 8
        player.variety = player.tricks.size * 18
      } else if (kind === 'hoot') {
        player.tricks.add('hoot')
        player.variety = player.tricks.size * 18
      }
      return []
    },

    hitSpectator() {
      if (phase === 'done') return []
      return finish('spectator-dq', true)
    },

    skipRivalTurn() {
      if (phase !== 'rival') return []
      const rem = left
      stepRival(rem)
      left = 0
      const news = []
      advanceTurn(news)
      return news
    },

    cancel() {
      phase = 'done'
    },

    frame(dt, ctx = {}) {
      const news = []
      dt = max(0, min(0.25, Number(dt) || 0))
      if (!dt || phase === 'done') return news
      if (!started) {
        started = true
        news.push({ type: 'turn-start', who: phase, turn: 1, totalTurns, left })
      }
      left = max(0, left - dt)

      if (phase === 'player') {
        const speed = abs(Number(ctx.speed) || 0)
        const yawRate = Number(ctx.yawRate) || 0
        const slip = abs(Number(ctx.slip) || 0)
        const extSpin = !!ctx.spinning?.active
        const isBurnout = !!ctx.spinning?.burnout
        const spinning = extSpin || (speed >= 2 && speed <= 18 && abs(yawRate) >= 1.1 && (slip >= 0.25 || !!ctx.handbrake))
        const mult = SPINNER_VEHICLES.includes(ctx.vehicle) ? 1.15 : 1

        if (player.dirTimer > 0) player.dirTimer = max(0, player.dirTimer - dt)
        if (spinning) {
          player.tricks.add(isBurnout ? 'burnout' : 'donut')
          const intensity = extSpin ? max(0.8, min(1.8, Number(ctx.spinning.intensity) || 1.1)) : min(1.6, abs(yawRate) / 1.4)
          // Angle score from yaw/slip; Smoke score from wheelspin intensity
          player.angle += (isBurnout ? 1.2 : 4.2) * intensity * mult * dt
          player.smoke += (isBurnout ? 5.2 : 3.6) * intensity * mult * dt

          const dir = yawRate >= 0 ? 1 : -1
          if (!isBurnout && player.lastDir && dir !== player.lastDir && player.dirTimer > 0 && abs(yawRate) >= 1.2) {
            player.tricks.add('flick')
            player.angle += 10 * mult
            player.dirTimer = 0
          }
          if (!isBurnout) {
            player.lastDir = dir
            player.dirTimer = 3.5
            player.accumYaw += max(abs(yawRate), extSpin ? 1.9 : 0) * dt
            if (player.accumYaw >= TAU) {
              player.accumYaw -= TAU
              player.spins++
              player.angle += 12 * mult
              player.smoke += 6 * mult
            }
          }
          player.variety = player.tricks.size * 18
        }
      } else if (phase === 'rival') {
        stepRival(dt)
      }

      if (left <= 0) advanceTurn(news)
      return news
    },
  }
}
