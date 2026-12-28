// Pure tactile dash & progression feedback logic:
//   - Progressive shift-light stage (idle/mid/sweet/redline) & crisp upshift gear-pop pulse
//   - Live turbo PSI spool / electric hyper-GT power bar normalizer (hidden on N/A cars)
//   - Clickable speed limiter cycle (Off -> 60 -> 120 -> Off)
//   - Garage/Workshop performance class-up celebration detector (D -> C -> B -> A -> S)
// Zero DOM or Three.js dependencies so Node tests can verify every edge cleanly.

import { CLASSES } from './bench.js'

const { abs, max, min, round } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)

export const LIMITER_STEPS = [0, 60, 120]
export const SPEED_MILESTONES = [100, 160, 220, 280]

export function nextSpeedLimiter(current = 0) {
  const idx = LIMITER_STEPS.indexOf(Number(current))
  const value = LIMITER_STEPS[(idx + 1) % LIMITER_STEPS.length]
  return {
    value,
    active: value > 0,
    label: value > 0 ? `Speed limiter ${value} km/h` : 'Speed limiter off',
    badge: value > 0 ? `LIM ${value}` : '',
  }
}

export function createDashFeel() {
  let prevGear = 1
  let gearPop = 0
  let shiftFlash = 0
  let shiftDir = 0
  let lastMilestone = 0
  let milestonePulse = 0
  let milestoneKmh = 0

  function reset() {
    prevGear = 1
    gearPop = 0
    shiftFlash = 0
    shiftDir = 0
    lastMilestone = 0
    milestonePulse = 0
    milestoneKmh = 0
  }

  function step(dt, car = {}, { turbo = 0, electric = false, gridLaunch = null } = {}) {
    const t = clamp(finite(dt, 0), 0, 0.25)
    gearPop = max(0, gearPop - t / 0.16)
    shiftFlash = max(0, shiftFlash - t / 0.14)
    milestonePulse = max(0, milestonePulse - t / 0.45)

    const gear = Number.isFinite(car.gear) ? car.gear : 1
    const speed = max(0, finite(car.speed, 0))
    const kmh = speed * 3.6
    const rpm = clamp(gridLaunch?.onGrid ? finite(gridLaunch.rpm, 0.12) : finite(car.rpm, 0.12), 0, 1)
    const gas = clamp(finite(car.gas, 0), 0, 1)
    const spool = clamp(finite(car.spool, 0), 0, 1)

    let shifted = 0
    if (gear !== prevGear) {
      if (gear > prevGear && prevGear >= 1 && speed > 4) {
        shifted = 1
        shiftDir = 1
        gearPop = 1
        shiftFlash = 1
      } else if (gear < prevGear && gear >= 1 && prevGear >= 2) {
        shifted = -1
        shiftDir = -1
        gearPop = 0.65
      }
      prevGear = gear
    }

    // Progressive shift-light zone for #rw-shift styling.
    let shiftStage = 'idle'
    if (gridLaunch?.onGrid) shiftStage = gridLaunch.inZone ? 'launch-green' : 'launch'
    else if (rpm >= 0.88) shiftStage = 'redline'
    else if (rpm >= 0.78 && gear > 0 && gear < 6) shiftStage = 'sweet'
    else if (rpm >= 0.45) shiftStage = 'mid'

    // Speed milestone pulse when crossing 100 / 160 / 220 / 280 km/h upward.
    let hitMilestone = 0
    if (kmh < 70) {
      lastMilestone = 0
    } else {
      for (const m of SPEED_MILESTONES) {
        if (kmh >= m && m > lastMilestone) {
          lastMilestone = m
          hitMilestone = m
          milestoneKmh = m
          milestonePulse = 1
        }
      }
    }

    // Auxiliary power / boost-pressure micro-bar (only visible on turbo or electric builds).
    let powerBar
    if (electric) {
      const load = clamp(gas * (0.45 + 0.55 * min(1, speed / 55)) + (car.fire ? 0.3 : 0) + ((car.surge ?? 0) > 0 ? 0.35 : 0), 0, 1)
      powerBar = { mode: 'electric', visible: true, frac: load, hot: !!car.fire || (car.surge ?? 0) > 0, label: 'kW' }
    } else if (turbo > 0) {
      powerBar = { mode: 'turbo', visible: true, frac: spool, hot: spool >= 0.72, label: 'PSI' }
    } else {
      powerBar = { mode: 'none', visible: false, frac: 0, hot: false, label: '' }
    }

    return {
      gear,
      kmh: round(kmh),
      rpm,
      shifted,
      shiftDir,
      gearPop,
      shiftFlash,
      shiftStage,
      powerBar,
      hitMilestone,
      milestoneKmh,
      milestonePulse,
    }
  }

  return {
    step,
    reset,
    get prevGear() { return prevGear },
    get gearPop() { return gearPop },
  }
}

// Tracks a single vehicle's performance class so tuning upgrades trigger a celebration ONLY
// when the same car crosses upward (e.g. C -> B -> A -> S), never when merely browsing cars.
export function createClassTracker() {
  let vehicle = null
  let letter = null
  let index = 0

  return {
    check(v, nextLetter, nextIndex = 0) {
      const idx = finite(nextIndex, 0)
      const prevV = vehicle
      const prevLetter = letter
      const prevRank = CLASSES.indexOf(prevLetter)
      const nextRank = CLASSES.indexOf(nextLetter)

      vehicle = v
      letter = nextLetter
      index = idx

      if (prevV === null || prevV !== v || prevRank < 0 || nextRank < 0 || prevRank === nextRank) {
        return { changed: false, direction: 0, from: prevLetter, to: nextLetter, celebrate: false, index: idx }
      }
      const direction = nextRank > prevRank ? 1 : -1
      return {
        changed: true,
        direction,
        from: prevLetter,
        to: nextLetter,
        celebrate: direction > 0,
        index: idx,
      }
    },
    reset() {
      vehicle = null
      letter = null
      index = 0
    },
    get current() { return { vehicle, letter, index } },
  }
}
