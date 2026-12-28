// Pure gameplay feel systems for free roam & open-world races (zero DOM or Three.js dependencies):
//   1. createNitroFlow()    — Risk-reward nitro refill from drifting, oncoming driving & clean air
//                             landings, plus Drift-Exit Apex Boost when straightening cleanly out of
//                             a sustained drift. Kept outside handling.js so base physics invariants
//                             stay untouched.
//   2. createGridLaunch()   — Open-world race 3-2-1-GO countdown lights, stationary grid revving,
//                             and Perfect/Good/Wheelspin launch grading & boost reward.
//   3. createSteerResolver()— Last-key-wins keyboard steering so rapid A/D countersteers never
//                             cancel to zero when keys briefly overlap.
//   4. bustProgress()       — Formats pursuit bust-proximity gauge (chase.held / 2.6 s).
//   5. pickFunTarget()      — Selects active Speed Blitz or Cash Drop free-roam pointer (yields to
//                             any active job, race, GPS route, strip, dare, or bust).

const { abs, atan2, max, min, hypot, round, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)

// ---- 1. Risk-Reward Nitro Flow & Drift-Exit Apex Boost ------------------------------------------
export const DRIFT_REFILL = 0.12 // boost tank/sec at base drift slip
export const ONCOMING_REFILL = 0.07 // boost tank/sec while fast in oncoming lane
export const AIR_MIN = 0.45 // seconds airborne before landing awards boost
export const AIR_BOOST_MIN = 0.10
export const AIR_BOOST_MAX = 0.25
export const EXIT_MIN_DRIFT = 1.1 // seconds of clean drift to arm Apex Exit boost
export const EXIT_CALLOUT_DRIFT = 1.8 // longer drift earns a callout banner
export const EXIT_DURATION = 0.85 // seconds of exit surge
export const EXIT_ACC_MULT = 1.12
export const EXIT_TOP_ADD = 4 // m/s transient top-speed bump on drift exit

export function createNitroFlow() {
  let driftTime = 0
  let airTime = 0
  let exitLeft = 0
  let exitCd = 0

  function reset() {
    driftTime = 0
    airTime = 0
    exitLeft = 0
    exitCd = 0
  }

  function crash(strength = 0) {
    if (finite(strength, 0) >= 4) {
      driftTime = 0
      exitLeft = 0
    }
  }

  function step(dt, car, { drifting = false, oncoming = false, slip = 0, gas = 0, cap = 1, allowed = true } = {}) {
    const t = clamp(finite(dt, 0), 0, 0.25)
    exitCd = max(0, exitCd - t)
    if (exitLeft > 0) exitLeft = max(0, exitLeft - t)
    if (!car || !allowed || t <= 0) {
      if (!allowed) { driftTime = 0; airTime = 0; exitLeft = 0 }
      return { tankAdd: 0, exitActive: false, exitAccMult: 1, exitTopAdd: 0, charging: false, event: null }
    }

    const speed = max(0, finite(car.speed, 0))
    const absSlip = abs(finite(slip, 0))
    const firing = !!car.fire
    const airborne = !!(car.air > 0.05 || car.air === true)
    let tankAdd = 0
    let event = null
    let charging = false

    // Drift refill & arming for Apex Exit.
    if (drifting && !airborne && speed >= 10) {
      driftTime += t
      if (!firing) {
        const slipScale = clamp(absSlip / 0.26, 1, 1.6)
        tankAdd += DRIFT_REFILL * slipScale * t
        charging = true
      }
    } else {
      // Straightening out cleanly under throttle after a sustained drift triggers Apex Exit boost!
      if (driftTime >= EXIT_MIN_DRIFT && !airborne && absSlip < 0.14 && gas > 0.3 && speed > 10 && exitCd <= 0) {
        const held = driftTime
        exitLeft = EXIT_DURATION
        exitCd = 2.6
        event = { type: 'apex-exit', driftTime: round(held * 100) / 100, big: held >= EXIT_CALLOUT_DRIFT }
        driftTime = 0
      } else {
        driftTime = max(0, driftTime - t * 2.2)
      }
    }

    // Oncoming traffic risk refill.
    if (oncoming && !airborne && !firing && speed >= 14) {
      tankAdd += ONCOMING_REFILL * t
      charging = true
    }

    // Airtime landing boost (clean landing without heavy wreck impact).
    if (airborne && speed > 8) {
      airTime += t
    } else if (airTime > 0) {
      if (airTime >= AIR_MIN && finite(car.impact, 0) < 12) {
        const boost = clamp(AIR_BOOST_MIN + (airTime - AIR_MIN) * 0.16, AIR_BOOST_MIN, AIR_BOOST_MAX)
        tankAdd += boost
        charging = true
        event = { type: 'air-boost', boost: round(boost * 100) / 100, airTime: round(airTime * 100) / 100 }
      }
      airTime = 0
    }

    const curTank = clamp(finite(car.tank, 0), 0, 1)
    const maxCap = clamp(finite(cap, 1), 0, 1)
    if (curTank + tankAdd > maxCap) tankAdd = max(0, maxCap - curTank)

    const exitActive = exitLeft > 0
    return {
      tankAdd,
      exitActive,
      exitAccMult: exitActive ? EXIT_ACC_MULT : 1,
      exitTopAdd: exitActive ? EXIT_TOP_ADD : 0,
      charging: charging && tankAdd > 0,
      event,
    }
  }

  return {
    step,
    crash,
    reset,
    get driftTime() { return driftTime },
    get airTime() { return airTime },
    get exitLeft() { return exitLeft },
  }
}

// ---- 2. Open-World Race Start Lights, Grid Revving & Perfect Launch -----------------------------
export const LAUNCH_IDLE = 0.12
export const LAUNCH_ZONE = [0.62, 0.82]
export const LAUNCH_BOOST = 0.15
export const LAUNCH_GOOD_BOOST = 0.07
export const LAUNCH_SPIN_BOOST = 0.04
export const LAUNCH_SURGE_SEC = 1.1
export const LAUNCH_ACC_MULT = 1.18
export const LAUNCH_TOP_ADD = 5

export function createGridLaunch() {
  let rpm = LAUNCH_IDLE
  let lastCount = 0
  let armed = false
  let goFlash = 0
  let surgeLeft = 0
  let surgeGrade = 'normal'
  let wheelspinLeft = 0

  function reset() {
    rpm = LAUNCH_IDLE
    lastCount = 0
    armed = false
    goFlash = 0
    surgeLeft = 0
    surgeGrade = 'normal'
    wheelspinLeft = 0
  }

  function step(dt, { time = 0, gas = 0, active = false } = {}) {
    const t = clamp(finite(dt, 0), 0, 0.25)
    const g = clamp(finite(gas, 0), 0, 1)
    if (goFlash > 0) goFlash = max(0, goFlash - t / 0.95)
    if (surgeLeft > 0) surgeLeft = max(0, surgeLeft - t)
    if (wheelspinLeft > 0) wheelspinLeft = max(0, wheelspinLeft - t)

    if (!active) {
      if (armed) reset()
      return {
        onGrid: false,
        visible: false,
        count: 0,
        goFlash: 0,
        rpm: LAUNCH_IDLE,
        inZone: false,
        zone: LAUNCH_ZONE,
        surgeLeft: 0,
        wheelspinLeft: 0,
        accMult: 1,
        topAdd: 0,
        event: null,
      }
    }

    const raceT = finite(time, 0)
    let event = null

    if (raceT < 0) {
      armed = true
      // Rev engine up/down cleanly against the start brake.
      const target = LAUNCH_IDLE + (1 - LAUNCH_IDLE) * g
      rpm = target > rpm ? min(target, rpm + 1.35 * t) : max(target, rpm - 1.05 * t)
      const count = clamp(Math.ceil(-raceT), 1, 3)
      if (count !== lastCount) {
        lastCount = count
        event = { type: 'beep', count }
      }
      return {
        onGrid: true,
        visible: true,
        count,
        goFlash: 0,
        rpm,
        inZone: rpm >= LAUNCH_ZONE[0] && rpm <= LAUNCH_ZONE[1],
        zone: LAUNCH_ZONE,
        surgeLeft: 0,
        wheelspinLeft: 0,
        accMult: 1,
        topAdd: 0,
        event,
      }
    }

    // Crossing GO!
    if (armed) {
      armed = false
      goFlash = 1
      let grade = 'normal'
      let boost = 0
      let label = ''
      if (g > 0.1) {
        if (rpm >= LAUNCH_ZONE[0] && rpm <= LAUNCH_ZONE[1]) {
          grade = 'perfect'
          boost = LAUNCH_BOOST
          surgeLeft = LAUNCH_SURGE_SEC
          label = 'PERFECT LAUNCH!'
        } else if (rpm > LAUNCH_ZONE[1]) {
          grade = 'wheelspin'
          boost = LAUNCH_SPIN_BOOST
          wheelspinLeft = 0.45
          label = 'WHEELSPIN'
        } else if (rpm >= 0.42) {
          grade = 'good'
          boost = LAUNCH_GOOD_BOOST
          surgeLeft = 0.55
          label = 'GOOD LAUNCH'
        }
      }
      surgeGrade = grade
      event = { type: 'go', grade, boost, label }
    }

    const accMult = surgeLeft > 0 ? (surgeGrade === 'perfect' ? LAUNCH_ACC_MULT : 1.08) : 1
    const topAdd = surgeLeft > 0 ? (surgeGrade === 'perfect' ? LAUNCH_TOP_ADD : 2.5) : 0
    return {
      onGrid: false,
      visible: goFlash > 0.01,
      count: 0,
      goFlash,
      rpm,
      inZone: false,
      zone: LAUNCH_ZONE,
      surgeLeft,
      wheelspinLeft,
      accMult,
      topAdd,
      event,
    }
  }

  return { step, reset, get armed() { return armed }, get surgeLeft() { return surgeLeft } }
}

// ---- 3. Last-Key-Wins Keyboard Steering Resolver ------------------------------------------------
export function createSteerResolver() {
  let left = false
  let right = false
  let last = 0

  return {
    press(dir) {
      if (dir < 0) { left = true; last = -1 }
      else if (dir > 0) { right = true; last = 1 }
    },
    release(dir) {
      if (dir < 0) { left = false; if (right) last = 1; else if (last < 0) last = 0 }
      else if (dir > 0) { right = false; if (left) last = -1; else if (last > 0) last = 0 }
    },
    clear() { left = false; right = false; last = 0 },
    value(padDir = 0) {
      const k = left && right ? last : right ? 1 : left ? -1 : 0
      return clamp(k + finite(padDir, 0), -1, 1)
    },
  }
}

// ---- 4. Police Bust Proximity Gauge -------------------------------------------------------------
export const BUST_THRESHOLD = 2.6
export function bustProgress(held = 0, threshold = BUST_THRESHOLD) {
  const h = max(0, finite(held, 0))
  const lim = max(0.1, finite(threshold, BUST_THRESHOLD))
  const frac = clamp(h / lim, 0, 1)
  return {
    active: h > 0.15,
    frac,
    pct: round(frac * 100),
    urgent: frac >= 0.65,
  }
}

// ---- 5. Free-Roam Speed Blitz / Cash Drop HUD Pointer -------------------------------------------
export function pickFunTarget(car, { blitz = null, drop = null, busy = false } = {}) {
  if (busy || !car) return null
  const target = blitz ? { kind: 'blitz', item: blitz } : drop ? { kind: 'drop', item: drop } : null
  if (!target) return null
  const { kind, item } = target
  const dx = finite(item.x, 0) - finite(car.x, 0)
  const dz = finite(item.z, 0) - finite(car.z, 0)
  const dist = round(hypot(dx, dz))
  const bearing = atan2(dx, -dz)
  const angle = wrap(bearing - finite(car.h, 0))
  const rawDist = dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : dist + ' m'
  const sub = `${rawDist} · ${Math.ceil(max(0, finite(item.left, 0)))}s`
  if (kind === 'blitz') {
    const kmh = round(finite(item.targetKmh, 120))
    return {
      kind,
      label: `BLITZ ${kmh} km/h`,
      sub,
      distText: sub,
      dist,
      angle,
      x: item.x,
      z: item.z,
      targetKmh: kmh,
    }
  }
  return {
    kind,
    label: 'STASH DROP',
    sub,
    distText: sub,
    dist,
    angle,
    x: item.x,
    z: item.z,
    targetKmh: 0,
  }
}
