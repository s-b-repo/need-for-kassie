// Interactive driver lighting & South African road communication:
//   - High-beam brights flash (F): clears slow N1/M1 fast-lane traffic left onto the shoulder,
//     dazzles oncoming KSS units at night, and challenges roaming Outrun runners.
//   - SA courtesy hazards (V): single-tap 2-blink "Sharp! Thanks" (rewards courtesy after traffic
//     yields or near-misses) or "Hazard Taunt" after overtakes; double-tap locks continuous hazards
//     (enables low-heat breakdown bluff on the shoulder under 3★).
//   - Turn indicators (left / right): auto-cancel cleanly after completing a turn.
// Pure logic (no DOM, no Three.js).

const { abs, cos, max, min, round, sin, PI } = Math
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))

export const BRIGHTS_FLASH_SEC = 0.75
export const BRIGHTS_RANGE = 95 // m traffic yield reach
export const BRIGHTS_RACER_RANGE = 90 // m outrun challenge reach
export const HAZARD_THANKS_SEC = 1.6 // s 2-blink pulse duration
export const HAZARD_DOUBLE_TAP = 0.45 // s window to lock continuous hazards
export const COURTESY_WINDOW = 4.5 // s after yield / near-miss to flash thanks
export const COURTESY_COOLDOWN = 12 // s anti-farm cooldown on R50 courtesy bonus
export const COURTESY_CASH = 50
export const TAUNT_WINDOW = 4.5 // s after overtake / play beat to flash hazard taunt
export const TAUNT_EXTEND = 1.5 // s hustle combo extension on taunt
export const TAUNT_COOLDOWN = 6
export const DAZZLE_RANGE = 75 // m oncoming night KSS dazzle range
export const DAZZLE_COOLDOWN = 4.5 // s per unit between dazzles
export const BLUFF_MAX_HEAT = 2.99 // stars below which breakdown bluff slows KSS spotting
export const BLUFF_GRACE_MULT = 1.35

const YIELDING_TYPES = new Set(['dawdler', 'careful', 'ordinary'])
const STUBBORN_TYPES = new Set(['chancer', 'speedster'])

// Pure spatial check & gentle pull-left effect for SA traffic ahead in the same lane.
export function brightsTrafficEffect(car, traffic, { range = BRIGHTS_RANGE } = {}) {
  const yielded = []
  const stubborn = []
  if (!car || !traffic || !(traffic.n > 0)) return { yielded, stubborn }

  const h = car.h ?? 0
  const fx = sin(h), fz = -cos(h)
  const rx = cos(h), rz = sin(h)
  const cy = car.y ?? 0

  for (let i = 0; i < traffic.n; i++) {
    if (traffic.state?.[i] || traffic.wrecked?.[i]) continue
    const ty = traffic.y?.[i] ?? cy
    if (abs(ty - cy) > 4) continue

    const dx = traffic.x[i] - car.x
    const dz = traffic.z[i] - car.z
    const lon = dx * fx + dz * fz
    if (lon <= 4 || lon > range) continue
    const lat = dx * rx + dz * rz
    if (abs(lat) > 4.2) continue
    if (cos((traffic.h?.[i] ?? h) - h) < 0.75) continue

    const type = traffic.drv?.[i]?.type ?? 'ordinary'
    if (STUBBORN_TYPES.has(type)) {
      stubborn.push({ i, type, dist: lon })
      continue
    }
    if (YIELDING_TYPES.has(type)) {
      // SA drives left: vergeSide = 1 pulls to traffic car's own left shoulder
      if (traffic.verge && traffic.vergeSide) {
        traffic.verge[i] = max(traffic.verge[i] ?? 0, 3.8)
        traffic.vergeSide[i] = 1
      }
      yielded.push({ i, type, dist: lon, action: 'verge' })
    }
  }

  return { yielded, stubborn }
}

export function createCarLights() {
  let clock = 0
  let brightsTimer = 0
  let brightsHold = false
  let flashThrottle = 0

  let hazardsOn = false
  let hazardPulse = 0
  let lastHazardTap = -Infinity

  let activeSignal = 0 // -1 left, 0 off, 1 right
  let signalBaseH = 0
  let signalTurned = false

  let lastYieldAt = -Infinity
  let lastNearMissAt = -Infinity
  let lastPassAt = -Infinity
  let courtesyPayAt = -Infinity
  let tauntExtendAt = -Infinity
  let bluffing = false
  const dazzleAt = new Map() // unitKey -> timestamp

  function reset() {
    clock = 0
    brightsTimer = 0
    brightsHold = false
    flashThrottle = 0
    hazardsOn = false
    hazardPulse = 0
    lastHazardTap = -Infinity
    activeSignal = 0
    signalBaseH = 0
    signalTurned = false
    lastYieldAt = -Infinity
    lastNearMissAt = -Infinity
    lastPassAt = -Infinity
    courtesyPayAt = -Infinity
    tauntExtendAt = -Infinity
    bluffing = false
    dazzleAt.clear()
  }

  function flashBrights({ holding = false, car = null, traffic = null, chase = null, night = false, clock: nowIn = null } = {}) {
    const now = nowIn ?? clock
    brightsHold = Boolean(holding)
    brightsTimer = max(brightsTimer, BRIGHTS_FLASH_SEC)

    let yielded = []
    let stubborn = []
    const dazzled = []

    // Throttle world effects on continuous hold while keeping single taps instant
    if (!holding || flashThrottle <= 0) {
      flashThrottle = 0.35
      if (car && traffic) {
        const res = brightsTrafficEffect(car, traffic, { range: BRIGHTS_RANGE })
        yielded = res.yielded
        stubborn = res.stubborn
        if (yielded.length) lastYieldAt = now
      }
      if (night && car && Array.isArray(chase?.units)) {
        const h = car.h ?? 0
        const fx = sin(h), fz = -cos(h)
        const rx = cos(h), rz = sin(h)
        for (let idx = 0; idx < chase.units.length; idx++) {
          const u = chase.units[idx]
          const uc = u?.car
          if (!uc || u.wrecked) continue
          const dx = uc.x - car.x, dz = uc.z - car.z
          const lon = dx * fx + dz * fz
          if (lon <= 4 || lon > DAZZLE_RANGE) continue
          const lat = dx * rx + dz * rz
          if (abs(lat) > 10) continue
          if (cos((uc.h ?? 0) - h) > -0.55) continue // must be oncoming
          const key = u.id ?? idx
          if (now - (dazzleAt.get(key) ?? -Infinity) < DAZZLE_COOLDOWN) continue
          dazzleAt.set(key, now)
          dazzled.push({ id: key, index: idx, sway: 0.45, duration: 0.7, dist: lon })
        }
      }
    }

    return {
      active: true,
      holding: brightsHold,
      yielded,
      stubborn,
      dazzled,
      breaksStealth: true,
      heard: 'brights',
      range: BRIGHTS_RACER_RANGE,
    }
  }

  function releaseBrights() {
    brightsHold = false
  }

  function pressHazards({ clock: nowIn = null, car = null, rage = null, traffic = null, inRace = false, justPassed = false } = {}) {
    const now = nowIn ?? clock
    const isDouble = now - lastHazardTap <= HAZARD_DOUBLE_TAP
    lastHazardTap = now

    if (isDouble) {
      hazardsOn = !hazardsOn
      hazardPulse = 0
      return {
        mode: hazardsOn ? 'continuous-on' : 'continuous-off',
        hazardsOn,
        kind: null,
        callout: hazardsOn ? 'HAZARDS ON' : 'HAZARDS OFF',
        cash: 0,
        hustleExtend: 0,
        coolRage: false,
      }
    }

    // Single tap when continuous hazards are already locked ON turns them off cleanly
    if (hazardsOn) {
      hazardsOn = false
      hazardPulse = 0
      return {
        mode: 'continuous-off',
        hazardsOn: false,
        kind: null,
        callout: 'HAZARDS OFF',
        cash: 0,
        hustleExtend: 0,
        coolRage: false,
      }
    }

    // Single tap: 2-blink SA courtesy flash or taunt
    hazardPulse = HAZARD_THANKS_SEC
    const nearYield = now - lastYieldAt <= COURTESY_WINDOW
    const nearMiss = now - lastNearMissAt <= COURTESY_WINDOW
    const recentPass = justPassed || now - lastPassAt <= TAUNT_WINDOW

    let angryNearby = false
    if (rage?.anger && traffic && car) {
      for (let i = 0; i < (traffic.n ?? 0); i++) {
        const d2 = (traffic.x[i] - car.x) ** 2 + (traffic.z[i] - car.z) ** 2
        if (d2 <= 65 * 65 && rage.anger(traffic, i) >= 0.25) { angryNearby = true; break }
      }
    }

    if (nearYield || nearMiss || angryNearby) {
      const canPay = now - courtesyPayAt >= COURTESY_COOLDOWN
      if (canPay) courtesyPayAt = now
      return {
        mode: 'pulse',
        hazardsOn: false,
        kind: 'thanks',
        callout: 'SHARP! THANKS',
        cash: canPay ? COURTESY_CASH : 0,
        hustleExtend: 0,
        coolRage: angryNearby || nearMiss,
      }
    }

    if (recentPass || (inRace && (car?.speed ?? 0) > 18)) {
      const canExtend = now - tauntExtendAt >= TAUNT_COOLDOWN
      if (canExtend) tauntExtendAt = now
      return {
        mode: 'pulse',
        hazardsOn: false,
        kind: 'taunt',
        callout: 'HAZARD TAUNT!',
        cash: 0,
        hustleExtend: canExtend ? TAUNT_EXTEND : 0,
        hustleEvent: 'taunt',
        coolRage: false,
      }
    }

    return {
      mode: 'pulse',
      hazardsOn: false,
      kind: 'blink',
      callout: 'HAZARD FLASH',
      cash: 0,
      hustleExtend: 0,
      coolRage: false,
    }
  }

  function toggleSignal(side, heading = 0) {
    const want = side < 0 ? -1 : side > 0 ? 1 : 0
    if (want === 0 || want === activeSignal) {
      activeSignal = 0
      signalTurned = false
    } else {
      activeSignal = want
      signalBaseH = heading
      signalTurned = false
    }
    return activeSignal
  }

  function noteNearMiss(nowIn = null) { lastNearMissAt = nowIn ?? clock }
  function notePass(nowIn = null) { lastPassAt = nowIn ?? clock }

  function step(dt, car = null, { chase = null } = {}) {
    if (!(dt > 0)) return
    clock += dt
    brightsTimer = max(0, brightsTimer - dt)
    hazardPulse = max(0, hazardPulse - dt)
    flashThrottle = max(0, flashThrottle - dt)

    // Auto-cancel turn indicator after completing a real turn (>45 deg) and straightening steer
    if (activeSignal !== 0 && car) {
      const turned = abs(wrap((car.h ?? 0) - signalBaseH))
      if (turned >= 0.78) signalTurned = true
      if (signalTurned && abs(car.steer ?? 0) < 0.12 && abs(car.w ?? 0) < 0.25) {
        activeSignal = 0
        signalTurned = false
      }
    }

    // Low-heat breakdown bluff: stopped on shoulder with hazards on under 3 stars
    const heat = chase?.heat ?? 0
    bluffing = Boolean(hazardsOn && car && (car.speed ?? 0) < 2.5 && heat > 0 && heat <= BLUFF_MAX_HEAT)
  }

  function output(car = null, { night = false, blackout = false, wreck = false, bust = false, dead = false } = {}) {
    const brights = !dead && (brightsHold || brightsTimer > 0)
    const hazard = !dead && (hazardsOn || hazardPulse > 0 || wreck || bust)
    const signal = hazard || dead ? 0 : activeSignal
    const lights = !dead && (brights || (night && !blackout))
    return {
      lights,
      brights,
      beamMult: brights ? 1.85 : 1.0,
      shaftBoost: brights ? 2.2 : 1.0,
      signal,
      hazard,
      hazardsLocked: hazardsOn,
      breaksStealth: brights || hazardsOn,
      bluffing: !dead && bluffing,
      graceMult: !dead && bluffing ? BLUFF_GRACE_MULT : 1.0,
    }
  }

  return {
    flashBrights,
    releaseBrights,
    pressHazards,
    toggleSignal,
    noteNearMiss,
    notePass,
    step,
    output,
    reset,
    get state() {
      return {
        brights: brightsHold || brightsTimer > 0,
        hazardsOn,
        hazardPulse,
        signal: activeSignal,
        bluffing,
      }
    },
  }
}
