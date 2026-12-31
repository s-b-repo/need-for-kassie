// A 3-Stage Test Drive: a minute in a car out of the dealer's window (stock or tuned-spec preview),
// on real streets, putting it through 0–100 Launch, Corner G Check, and 100–0 Stop before returning
// to the dealer. The car is lent (world.js trial), so nothing done to it is kept or charged.
import { measure } from './bench.js'
import { factory, tuning } from './model.js'

const { abs, max, min, ceil, round } = Math
const KMH_100 = 100 / 3.6
const KMH_95 = 95 / 3.6
const G = 9.81

export const TRIAL_STAGES = [
  { id: 'launch', label: '0–100 Launch', target: 'Hit 100 km/h from standing' },
  { id: 'corner', label: 'Corner G Check', target: 'Pull 0.75 g+ through a bend' },
  { id: 'stop', label: '100–0 Stop', target: 'Brake cleanly from 100 km/h to 0' },
]

export const TUNED_PRESETS = {
  stock: {},
  street: { stage: 1, tyres: 1, brakes: 1, springs: 2 },
  full: { stage: 2, turbo: 1, tyres: 1, brakes: 2, diff: 1, springs: 2, sliders: { finalDrive: -5, brakeBias: 58, rideStiff: 70, diffLock: 65, boostTrim: 5, tyrePressure: 32 } },
}

// Build a stock or tuned-spec preview build without mutating factory[vehicle].
export function tunedPreviewBuild(baseBuild, preset = 'street') {
  const v = Number.isInteger(baseBuild?.vehicle) ? baseBuild.vehicle : 0
  const base = { ...(factory[v] ?? {}), ...(baseBuild ?? {}), vehicle: v }
  const over = typeof preset === 'string' ? (TUNED_PRESETS[preset] ?? TUNED_PRESETS.street) : (preset && typeof preset === 'object' ? preset : {})
  const out = { ...base, ...over }
  if (over.sliders) out.sliders = { ...(base.sliders ?? {}), ...over.sliders }
  return out
}

export function isTunedBuild(build) {
  if (!build || !factory[build.vehicle]) return false
  const f = factory[build.vehicle]
  if (tuning.some((k) => (build[k] ?? 0) !== (f[k] ?? 0))) return true
  if (['engine', 'tyres', 'boost', 'wing'].some((k) => build[k] !== undefined && build[k] !== f[k])) return true
  if (build.sliders && Object.values(build.sliders).some((v) => v !== undefined)) return true
  return false
}

export function gradeTrial(results, benchmark) {
  const doneCount = [results.t100, results.peakG, results.stopMetres].filter((v) => v !== null).length
  if (doneCount === 0) return '—'
  if (doneCount < 3) return doneCount === 2 ? 'B' : 'C'
  let score = 0
  if (benchmark && results.t100 <= benchmark.t100 * 1.15) score++
  if (results.peakG >= 0.9) score++
  if (benchmark && results.stopMetres <= benchmark.stop * 1.15) score++
  return score >= 3 ? 'S' : score >= 2 ? 'A' : 'B'
}

export function createTrial(h) {
  if (!h.trial) return null
  const { say } = h, name = h.FLEET[h.build.vehicle].name
  const tuned = !!h.trialTuned || isTunedBuild(h.build)
  const benchmark = h.build && factory[h.build.vehicle] ? measure({ ...factory[h.build.vehicle], ...h.build }) : null
  let left = h.trial, back = false, told = 0, shown = -1

  // 3-Stage live telemetry state.
  let stageIdx = 0
  let launchArmed = true, launchClock = -1
  let cornerHold = 0, cornerBest = 0
  let stopArmed = false, stopBraking = false, stopDist = 0
  const results = { t100: null, peakG: null, stopMetres: null }
  const completed = [false, false, false]

  const metaFor = () => {
    if (left <= 0) return 'Time is up'
    if (stageIdx >= TRIAL_STAGES.length) {
      const g = gradeTrial(results, benchmark)
      return `All 3 checks done (Grade ${g}) · ${results.t100.toFixed(2)}s · ${results.peakG.toFixed(2)}g · ${results.stopMetres.toFixed(1)}m`
    }
    const st = TRIAL_STAGES[stageIdx]
    return `Stage ${stageIdx + 1}/3 · ${st.label}: ${st.target}`
  }

  function writeGoal() {
    h.goal({
      title: tuned ? 'Test drive · Tuned spec' : 'Test drive',
      text: name,
      meta: metaFor(),
      left: max(0, shown),
      progress: 1 - max(0, left) / h.trial,
    })
  }

  function stepStages(dt) {
    const car = h.car
    if (!car || stageIdx >= TRIAL_STAGES.length) return false
    const sp = max(0, Number(car.speed) || 0)
    let advanced = false
    if (stageIdx === 0) {
      // Stage 1: 0–100 Launch
      if (sp < 2.2) { launchArmed = true; launchClock = -1 }
      if (launchArmed && launchClock < 0 && sp >= 1.2) launchClock = 0
      if (launchClock >= 0) {
        launchClock += dt
        if (sp >= KMH_100) {
          results.t100 = round(launchClock * 100) / 100
          completed[0] = true
          stageIdx = 1
          advanced = true
          say(`0–100 km/h in ${results.t100.toFixed(2)} s! Next: ${TRIAL_STAGES[1].label} (${TRIAL_STAGES[1].target})`, 4)
        }
      }
    } else if (stageIdx === 1) {
      // Stage 2: Corner G Check
      const latG = max(abs(Number(car.ay) || 0), abs(Number(car.w) || 0) * sp) / G
      if (sp >= 10 && latG >= 0.75) {
        cornerHold += dt
        cornerBest = max(cornerBest, latG)
        if (cornerHold >= 0.25) {
          results.peakG = round(cornerBest * 100) / 100
          completed[1] = true
          stageIdx = 2
          advanced = true
          say(`Corner check: ${results.peakG.toFixed(2)} g! Final stage: ${TRIAL_STAGES[2].label}`, 4)
        }
      } else {
        cornerHold = max(0, cornerHold - dt * 1.5)
      }
    } else if (stageIdx === 2) {
      // Stage 3: 100–0 Stop
      if (!stopBraking && sp >= KMH_95) stopArmed = true
      if (stopArmed && !stopBraking && (car.brake || (Number(car.ax) || 0) < -3.5)) {
        stopBraking = true
        stopDist = 0
      }
      if (stopBraking) {
        stopDist += sp * dt
        if (sp <= 1.2) {
          results.stopMetres = round(max(1, stopDist) * 10) / 10
          completed[2] = true
          stageIdx = 3
          advanced = true
          const grade = gradeTrial(results, benchmark)
          say(`100–0 in ${results.stopMetres.toFixed(1)} m! All 3 checks complete — Grade ${grade}`, 5)
        } else if (!car.brake && (Number(car.ax) || 0) > 1.5 && sp < KMH_95 * 0.7) {
          // Released brake early: re-arm once back up to speed.
          stopBraking = false
          stopArmed = false
          stopDist = 0
        }
      }
    }
    return advanced
  }

  return {
    // No work, no race and no load: the minute is for driving.
    hold() { say('Not in the dealer’s car. Buy it first', 3); return true },
    get state() {
      return {
        stageIndex: stageIdx,
        stages: TRIAL_STAGES.map((st, i) => ({ ...st, done: completed[i] })),
        completedAll: stageIdx >= TRIAL_STAGES.length,
        results: { ...results },
        tuned,
        grade: gradeTrial(results, benchmark),
        benchmark: benchmark ? { t100: benchmark.t100, grip: benchmark.grip, stop: benchmark.stop, letter: benchmark.letter, index: benchmark.index } : null,
        left: max(0, left),
      }
    },
    frame(dt) {
      if (h.travelling || back) return
      left -= dt
      const stageChanged = stepStages(dt)
      // The card is written again when the clock on it changes or a stage completes, not every frame.
      if (ceil(left) !== shown || stageChanged) {
        shown = ceil(left)
        writeGoal()
      }
      if (!told) { told = 1; say('One minute, and whatever you do to it stays with the dealer. Esc brings it back sooner', 6, { level: 'story' }) }
      if (told === 1 && left < 10) { told = 2; say('Ten seconds. He wants it back', 3) }
      if (left > 0 && !(h.wreck > 0)) return
      back = true
      const doneNote = stageIdx >= TRIAL_STAGES.length ? ` · Grade ${gradeTrial(results, benchmark)}` : ''
      h.sayNow(h.wreck > 0 ? 'The dealer saw that. He says it was like that when you took it' : 'Time is up. Back to the dealer' + doneNote, 3)
      h.schedule(() => h.leave(), 2200)
    },
    dispose() { h.goal(null) },
  }
}
