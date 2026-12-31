// Pure interactive 3D garage showroom controller: live revving with engineAudio.js parameters,
// chassis torque rock, exhaust backfire pops, turbo spool/BOV flutter, horn flash, headlights/hazards,
// smooth camera angle presets, and Studio / Jozi Night / Wet Sheen lighting moods.
// Zero DOM or Three.js dependencies so Node tests can verify every curve and state transition.

import { vehicles, factory } from './model.js'
import { isElectricVehicle } from './engineAudio.js'
import { measure, compare, curve } from './bench.js'
import { badge, about } from './tuneview.js'

const { max, min, sin, exp, ceil, round, abs, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))

export const HERO_ANGLE = PI - 0.62
export const IDLE_RPM = 0.13
export const REV_LIMIT = 0.98
export const IDLE_LINGER = 6.5 // seconds engine stays gently audible after revving before fading quiet
export const WASH_DURATION = 1.8 // seconds for the animated showroom Wash & Detail scrub preview

export const CAMERA_PRESETS = [
  { id: 'hero', label: 'Hero 3/4', angle: HERO_ANGLE, elev: 0.34, dist: 1.72, lookY: 0.36, fov: 24 },
  { id: 'rear', label: 'Rear Exhaust', angle: -0.46, elev: 0.25, dist: 1.56, lookY: 0.30, fov: 25 },
  { id: 'wheel', label: 'Wheel & Stance', angle: PI * 0.52, elev: 0.16, dist: 1.38, lookY: 0.26, fov: 22 },
  { id: 'low', label: 'Low Hero', angle: PI + 0.56, elev: 0.14, dist: 1.50, lookY: 0.32, fov: 27 },
]

export const SHOWROOM_MOODS = [
  { id: 'studio', label: 'Studio', dim: 0, wet: false, night: 0, key: 1.9, hemi: 0.42, rim: 1.35, fill: 0.55, env: 1.32, glow: 0.28, poolOp: 0.22 },
  { id: 'night', label: 'Jozi Night', dim: 1, wet: false, night: 0.9, key: 0.62, hemi: 0.15, rim: 1.05, fill: 0.26, env: 0.60, glow: 1.18, poolOp: 0.68 },
  { id: 'wet', label: 'Wet Sheen', dim: 0.52, wet: true, night: 0.35, key: 1.25, hemi: 0.28, rim: 1.55, fill: 0.45, env: 1.48, glow: 0.78, poolOp: 0.52 },
]

export const LIGHT_MODES = [
  { id: 'on', label: 'Lights On', lights: true, brake: false, hazard: false, dark: false },
  { id: 'flash', label: 'High Beams', lights: true, brake: false, hazard: false, dark: false, brights: true },
  { id: 'hazard', label: 'Hazards', lights: true, brake: true, hazard: true, dark: false },
  { id: 'off', label: 'Stealth', lights: false, brake: false, hazard: false, dark: true },
]

// Tuning/exhaust parts whose selection triggers a tactile showroom blip-rev preview.
export const UPGRADE_REV_PARTS = new Set(['engine', 'stage', 'turbo', 'exhaust', 'boost', 'gears', 'diff'])

export function showroomMoodById(id) {
  if (id === 'default') return SHOWROOM_MOODS[0]
  if (id === 'lights') return SHOWROOM_MOODS[1]
  return SHOWROOM_MOODS.find((m) => m.id === id) ?? SHOWROOM_MOODS[0]
}

export function cameraPresetById(id) {
  return CAMERA_PRESETS.find((c) => c.id === id) ?? CAMERA_PRESETS[0]
}

// Smooth exponential angle/camera interpolation helper for garage3d.js.
export function lerpCameraPose(cur, target, dt) {
  const k = 1 - exp(-clamp(finite(dt, 0), 0, 0.25) * 7.2)
  return {
    angle: cur.angle + wrap(target.angle - cur.angle) * k,
    elev: cur.elev + (target.elev - cur.elev) * k,
    dist: cur.dist + (target.dist - cur.dist) * k,
    lookY: cur.lookY + (target.lookY - cur.lookY) * k,
    fov: cur.fov + (target.fov - cur.fov) * k,
  }
}

// Convert a carwear.js wear snapshot into live showroom grime & vertex-dent preview inputs.
export function wearToPreview(wearState, { grime = null } = {}) {
  if (!wearState || typeof wearState !== 'object') return { dirt: clamp(finite(grime, 0), 0, 1), dents: null }
  const dmg = clamp(finite(wearState.damage, 0), 0, 1)
  const eng = clamp(finite(wearState.engine, 0), 0, 1)
  const tank = clamp(finite(wearState.tank, 0), 0, 1)
  const left = clamp(finite(wearState.doors?.left, 0), 0, 1)
  const right = clamp(finite(wearState.doors?.right, 0), 0, 1)
  const front = clamp(max(eng * 0.72, dmg * 0.55), 0, 1)
  const rear = clamp(max(tank * 0.68, dmg * 0.35), 0, 1)
  const hasDents = front > 0.04 || rear > 0.04 || left > 0.04 || right > 0.04
  const autoDirt = clamp(dmg * 0.5 + (1 - clamp(finite(wearState.tread, 1), 0, 1)) * 0.35 + (1 - clamp(finite(wearState.oil, 1), 0, 1)) * 0.2, 0, 0.92)
  return {
    dirt: grime !== null && Number.isFinite(+grime) ? clamp(+grime, 0, 1) : round(autoDirt * 100) / 100,
    dents: hasDents ? { front, rear, left, right, at: { front: 0.15, rear: -0.1, left: 0.1, right: -0.1 } } : null,
  }
}

// Side-by-side car / build comparison data using bench.js real-physics measurements.
export function compareBuilds(buildA, buildB, { labelA = null, labelB = null } = {}) {
  const a = buildA && typeof buildA === 'object' ? buildA : factory[0]
  const b = buildB && typeof buildB === 'object' ? buildB : factory[1]
  const ma = measure(a), mb = measure(b)
  const diff = compare(a, b)
  const norms = { top: 340, t100: 8, t402: 14, grip: 2.4, stop: 55, exit: 160 }
  const lowerBetter = new Set(['t100', 't402', 'stop'])
  const rows = diff.map((r) => {
    const va = ma[r.id], vb = mb[r.id], scale = norms[r.id] || 100
    const aBar = clamp(lowerBetter.has(r.id) ? 1 - va / (scale * 1.15) : va / scale, 0.08, 1)
    const bBar = clamp(lowerBetter.has(r.id) ? 1 - vb / (scale * 1.15) : vb / scale, 0.08, 1)
    const winner = r.better > 0 ? 'b' : r.better < 0 ? 'a' : 'tie'
    return { id: r.id, label: r.label, aText: r.was, bText: r.now, aRaw: va, bRaw: vb, aBar: round(aBar * 100), bBar: round(bBar * 100), winner, delta: round((vb - va) * 100) / 100 }
  })
  const nameA = labelA ?? vehicles[a.vehicle]?.name ?? 'Car A'
  const nameB = labelB ?? vehicles[b.vehicle]?.name ?? 'Car B'
  const indexDelta = mb.index - ma.index
  return {
    a: { vehicle: a.vehicle, name: nameA, letter: ma.letter, index: ma.index, drive: about(a.vehicle).drive, measure: ma, curve: curve(a) },
    b: { vehicle: b.vehicle, name: nameB, letter: mb.letter, index: mb.index, drive: about(b.vehicle).drive, measure: mb, curve: curve(b) },
    rows,
    indexDelta,
    winner: indexDelta > 0 ? 'b' : indexDelta < 0 ? 'a' : 'tie',
  }
}

// Safe markup for side-by-side car comparison (stat bars + dual overlaid torque/pull curves).
export function compareMarkup(buildA, buildB, opts = {}) {
  const c = compareBuilds(buildA, buildB, opts)
  const W = 420, H = 136, L = 6, B = 20, T = 8
  const ca = c.a.curve, cb = c.b.curve
  const fast = ceil(max(ca.at(-1)[0], cb.at(-1)[0]) / 50) * 50
  const strong = max(...ca.map((p) => p[1]), ...cb.map((p) => p[1])) * 1.08
  const X = (v) => L + (v / fast) * (W - 2 * L), Y = (p) => T + (1 - p / strong) * (H - T - B)
  const path = (list) => list.map(([v, p], i) => (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(p).toFixed(1)).join('')
  const svg = `<svg class="tv-graph sr-cmp-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparison curve">` +
    `<path class="grid" d="M${L} ${H - B}H${W - L}"/>` +
    `<path class="was" d="${path(ca)}"/><path class="now" d="${path(cb)}"/>` +
    `<text x="${L + 4}" y="${T + 9}">Pull</text><text x="${W - L}" y="${H - 6}" text-anchor="end">km/h</text></svg>`
  const head = `<div class="sr-cmp-head">` +
    `<div class="sr-cmp-col a">${badge(c.a.letter)}<strong>${c.a.name}</strong><small>${c.a.index} PI · ${c.a.drive}</small></div>` +
    `<span class="sr-cmp-vs">VS</span>` +
    `<div class="sr-cmp-col b">${badge(c.b.letter)}<strong>${c.b.name}</strong><small>${c.b.index} PI · ${c.b.drive}</small></div></div>`
  const rows = c.rows.map((r) =>
    `<div class="sr-cmp-row">` +
    `<span class="val a${r.winner === 'a' ? ' win' : ''}">${r.aText}</span>` +
    `<div class="bars"><i class="a" style="width:${r.aBar}%"></i><small>${r.label}</small><i class="b" style="width:${r.bBar}%"></i></div>` +
    `<span class="val b${r.winner === 'b' ? ' win' : ''}">${r.bText}</span></div>`).join('')
  return `<div class="sr-compare">${head}<div class="sr-cmp-rows">${rows}</div>${svg}</div>`
}

// Safe markup for daily Used Forecourt Specials and Trade-In quotes in the dealer modal.
export function usedLotMarkup(specials = [], { owns = () => false, money = (n) => 'R' + n } = {}) {
  if (!Array.isArray(specials) || !specials.length) return ''
  return `<div class="sr-used-lot"><h4>Used Forecourt Specials</h4>` +
    specials.map((sp) => {
      const name = vehicles[sp.vehicle]?.name ?? ('Car ' + sp.vehicle)
      const owned = owns(sp.vehicle)
      const cond = Math.round((1 - (sp.wear?.damage ?? 0)) * 100)
      return `<div class="sr-used-card" data-used="${sp.vehicle}">` +
        `<div><strong>${name}</strong><small>${sp.discountPct}% off · Body ${cond}% · Oil ${Math.round((sp.wear?.oil ?? 1) * 100)}%</small><p>${sp.note}</p></div>` +
        `<div class="sr-used-price"><s>${money(sp.retail)}</s><b>${money(sp.price)}</b>` +
        `<button type="button" data-buy-used="${sp.vehicle}"${owned ? ' disabled' : ''}>${owned ? 'Owned' : 'Inspect / Buy'}</button></div></div>`
    }).join('') + `</div>`
}

export function tradeInMarkup(car, value, { money = (n) => 'R' + n } = {}) {
  const name = vehicles[car]?.name ?? ('Car ' + car)
  if (!(value > 0)) return `<div class="sr-tradein"><span>${name} cannot be traded in.</span></div>`
  return `<div class="sr-tradein" data-tradein="${car}"><span>Trade-in / Sell <strong>${name}</strong></span><b>${money(value)}</b>` +
    `<button type="button" data-sell-car="${car}">Sell for ${money(value)}</button></div>`
}

export function createShowroom({ build = null } = {}) {
  let vehicle = 0
  let stage = 0
  let turbo = 0
  let exhaust = 0
  let engine = 0
  let voicePitch = 1
  let electric = false

  let revHeld = false
  let blipLeft = 0
  let blipTarget = 0.78
  let rpm = IDLE_RPM
  let prevGas = 0
  let spool = 0
  let backfire = 0
  let rockRoll = 0
  let rockPitch = 0
  let rockVel = 0
  let awakeLeft = 0
  let honkFlash = 0
  let brightsFlash = 0
  let popCd = 0
  let bovCd = 0
  let limiterPhase = 0

  let camIdx = 0
  let moodIdx = 0
  let moodPinned = false
  let tabDim = false
  let lightIdx = 0

  let curBuild = build ? { ...build } : { ...factory[0] }
  let compareTarget = null
  let dirt = 0
  let dents = null
  let washLeft = 0
  let washStartDirt = 0
  let detailShine = 0

  function setBuild(b) {
    const v = Number.isInteger(b?.vehicle) ? b.vehicle : 0
    const changed = v !== vehicle
    curBuild = b ? { ...b } : { ...factory[v] }
    vehicle = v
    stage = clamp(Number(b?.stage) || 0, 0, 3)
    turbo = clamp(Number(b?.turbo) || 0, 0, 2)
    exhaust = clamp(Number(b?.exhaust) || 0, 0, 4)
    engine = clamp(Number(b?.engine) || 0, 0, 2)
    voicePitch = clamp(vehicles[v]?.voice ?? 1, 0.5, 2.2)
    electric = isElectricVehicle(v)
    if (changed) {
      revHeld = false
      blipLeft = 0
      rpm = IDLE_RPM
      spool = 0
      backfire = 0
      rockRoll = 0
      rockPitch = 0
      rockVel = 0
      awakeLeft = 0
      prevGas = 0
      washLeft = 0
      detailShine = 0
    }
  }
  if (build) setBuild(build)

  function setCondition({ dirt: d = undefined, dents: dn = undefined, wear = null } = {}) {
    if (wear) {
      const p = wearToPreview(wear, { grime: d })
      dirt = p.dirt
      dents = dn !== undefined ? dn : p.dents
    } else {
      if (d !== undefined) dirt = clamp(finite(d, 0), 0, 1)
      if (dn !== undefined) dents = dn ? { ...dn, at: dn.at ? { ...dn.at } : { front: 0, rear: 0, left: 0, right: 0 } } : null
    }
    washLeft = 0
    return { dirt, dents }
  }

  function washAndDetail() {
    washStartDirt = dirt
    washLeft = WASH_DURATION
    detailShine = 0.25
    return { washing: true, duration: WASH_DURATION, startDirt: washStartDirt }
  }

  function setCompare(otherBuild) {
    compareTarget = otherBuild && typeof otherBuild === 'object' ? { ...otherBuild } : null
    return compareTarget ? compareBuilds(curBuild, compareTarget) : null
  }
  function clearCompare() { compareTarget = null }
  function compareData() { return compareTarget ? compareBuilds(curBuild, compareTarget) : null }

  function effectiveMood() {
    if (moodPinned) return SHOWROOM_MOODS[moodIdx]
    return tabDim ? SHOWROOM_MOODS[1] : SHOWROOM_MOODS[moodIdx]
  }

  function setRev(on) {
    const next = !!on
    if (next && !revHeld) {
      awakeLeft = max(awakeLeft, IDLE_LINGER)
      // Initial throttle crack kicks a crisp chassis torque roll.
      rockVel += electric ? 0.14 : (0.34 + stage * 0.06 + (voicePitch < 0.85 ? 0.12 : 0))
    }
    revHeld = next
    return revHeld
  }

  function blip({ strength = 0.78, duration = 0.48, startup = false } = {}) {
    blipTarget = clamp(finite(strength, 0.78), 0.45, 0.96)
    blipLeft = max(blipLeft, clamp(finite(duration, 0.48), 0.15, 1.4))
    awakeLeft = max(awakeLeft, IDLE_LINGER)
    rockVel += (startup ? 0.44 : 0.28) * (electric ? 0.35 : 1)
    return { blipTarget, blipLeft, startup }
  }

  function honk() {
    honkFlash = 0.34
    const kind = vehicle === 0 ? 'taxi' : 'car'
    return { kind, vehicle, flash: honkFlash }
  }

  function setCamera(idOrIdx) {
    const idx = typeof idOrIdx === 'number'
      ? ((idOrIdx % CAMERA_PRESETS.length) + CAMERA_PRESETS.length) % CAMERA_PRESETS.length
      : CAMERA_PRESETS.findIndex((c) => c.id === idOrIdx)
    if (idx >= 0) camIdx = idx
    return CAMERA_PRESETS[camIdx]
  }

  function cycleCamera() {
    camIdx = (camIdx + 1) % CAMERA_PRESETS.length
    return CAMERA_PRESETS[camIdx]
  }

  function setMood(idOrIdx, { pinned = true } = {}) {
    const idx = typeof idOrIdx === 'number'
      ? ((idOrIdx % SHOWROOM_MOODS.length) + SHOWROOM_MOODS.length) % SHOWROOM_MOODS.length
      : SHOWROOM_MOODS.findIndex((m) => m.id === idOrIdx || (idOrIdx === 'default' && m.id === 'studio') || (idOrIdx === 'lights' && m.id === 'night'))
    if (idx >= 0) {
      moodIdx = idx
      moodPinned = !!pinned
    }
    return effectiveMood()
  }

  function cycleMood() {
    const cur = effectiveMood()
    const next = (SHOWROOM_MOODS.indexOf(cur) + 1) % SHOWROOM_MOODS.length
    moodIdx = next
    moodPinned = true
    return SHOWROOM_MOODS[moodIdx]
  }

  function setTabDim(on) {
    tabDim = !!on
    if (!tabDim && moodPinned && SHOWROOM_MOODS[moodIdx]?.id === 'night') return effectiveMood()
    return effectiveMood()
  }

  function setLights(idOrIdx) {
    const idx = typeof idOrIdx === 'number'
      ? ((idOrIdx % LIGHT_MODES.length) + LIGHT_MODES.length) % LIGHT_MODES.length
      : LIGHT_MODES.findIndex((l) => l.id === idOrIdx)
    if (idx >= 0) {
      lightIdx = idx
      brightsFlash = LIGHT_MODES[lightIdx].id === 'flash' ? 0.52 : 0
      if (LIGHT_MODES[lightIdx].id === 'off') honkFlash = 0
    }
    return LIGHT_MODES[lightIdx]
  }

  function cycleLights() {
    lightIdx = (lightIdx + 1) % LIGHT_MODES.length
    brightsFlash = LIGHT_MODES[lightIdx].id === 'flash' ? 0.52 : 0
    if (LIGHT_MODES[lightIdx].id === 'off') honkFlash = 0
    return LIGHT_MODES[lightIdx]
  }

  function silence() {
    revHeld = false
    blipLeft = 0
    awakeLeft = 0
    rpm = IDLE_RPM
    spool = 0
    backfire = 0
    rockRoll = 0
    rockPitch = 0
    rockVel = 0
    prevGas = 0
  }

  function step(dt, { time = 0 } = {}) {
    const t = clamp(finite(dt, 0), 0, 0.1)
    popCd = max(0, popCd - t)
    bovCd = max(0, bovCd - t)
    honkFlash = max(0, honkFlash - t)
    brightsFlash = max(0, brightsFlash - t)

    let washDone = false
    if (washLeft > 0) {
      washLeft = max(0, washLeft - t)
      const p = 1 - washLeft / WASH_DURATION
      dirt = round(washStartDirt * max(0, 1 - p) * 1000) / 1000
      detailShine = round((0.25 + 0.75 * p) * 1000) / 1000
      if (washLeft <= 0) { dirt = 0; detailShine = 1; washDone = true }
    } else if (detailShine > 0) {
      detailShine = max(0, detailShine - t * 0.12)
    }

    if (blipLeft > 0) blipLeft = max(0, blipLeft - t)
    const activeThrottle = revHeld || blipLeft > 0
    const gas = revHeld ? 1 : blipLeft > 0 ? (rpm < blipTarget ? 0.92 : 0.25) : 0
    if (activeThrottle) awakeLeft = IDLE_LINGER
    else if (awakeLeft > 0) awakeLeft = max(0, awakeLeft - t)

    // Rev response scales with stage & engine character (High rev snaps quickest).
    const riseRate = (electric ? 2.6 : 1.85 + stage * 0.22 + (engine === 2 ? 0.25 : 0))
    const fallRate = electric ? 2.2 : 1.15 + stage * 0.08
    const targetRpm = revHeld ? REV_LIMIT : blipLeft > 0 ? blipTarget : IDLE_RPM

    if (activeThrottle) {
      rpm = min(REV_LIMIT, rpm + riseRate * t)
      if (!revHeld && rpm > blipTarget) rpm = blipTarget
    } else {
      rpm = max(IDLE_RPM, rpm - fallRate * t)
    }

    // Soft rev-limiter bounce when held near redline on combustion engines.
    let limiterPop = 0
    if (revHeld && !electric && rpm >= REV_LIMIT - 0.03) {
      limiterPhase += t * 14
      const bounce = sin(limiterPhase * PI * 2)
      rpm = clamp(REV_LIMIT - 0.045 + 0.045 * bounce, 0.88, REV_LIMIT)
      if (bounce < -0.75 && popCd <= 0 && (stage >= 1 || exhaust >= 1)) {
        limiterPop = 0.72 + stage * 0.08 + (exhaust >= 2 ? 0.12 : 0)
        popCd = 0.24
      }
    } else {
      limiterPhase = 0
    }

    // Turbo spool pressure builds under free-rev on turbo or Stage 2+ cars.
    const hasTurbo = !electric && (turbo > 0 || stage >= 2)
    const maxSpool = turbo === 2 ? 1 : turbo === 1 ? 0.76 : stage >= 2 ? 0.55 : 0
    if (hasTurbo && gas > 0.45 && rpm > 0.4) {
      spool = min(maxSpool, spool + (1.35 + (turbo === 1 ? 0.4 : 0)) * t)
    } else {
      spool = max(0, spool - 1.9 * t)
    }

    // Lift-off exhaust backfire pop & turbo BOV flutter on throttle release (always pops from high RPM).
    let pop = limiterPop
    let bov = 0
    const lifted = prevGas > 0.5 && gas < 0.15
    if (lifted && !electric && rpm > 0.58) {
      pop = clamp(0.74 + stage * 0.1 + (exhaust > 0 ? 0.14 : 0), 0.7, 1.2)
      popCd = 0.22
    }
    if (lifted && hasTurbo && spool > 0.36 && bovCd <= 0) {
      bov = clamp(spool, 0.45, 1)
      bovCd = 0.45
    }
    prevGas = gas

    if (pop > 0) {
      backfire = max(backfire, clamp(pop, 0.55, 1))
      rockVel -= 0.18 * pop
    } else {
      backfire = max(0, backfire - t * 4.6)
    }

    // Damped spring chassis torque rock (V8s rock hardest; EVs stay crisp & taut).
    const torqueBias = activeThrottle ? (electric ? 0.004 : (0.015 + stage * 0.003 + (voicePitch < 0.85 ? 0.008 : 0))) * gas : 0
    const springF = (torqueBias - rockRoll) * 58 - rockVel * 9.5
    rockVel += springF * t
    rockRoll = clamp(rockRoll + rockVel * t, -0.055, 0.055)
    rockPitch = clamp(rockRoll * 0.42 + (backfire > 0.2 ? -0.008 * backfire : 0), -0.03, 0.03)

    const lm = LIGHT_MODES[lightIdx]
    const bElapsed = 0.52 - brightsFlash
    const brightsPulse = brightsFlash > 0 && ((bElapsed >= 0 && bElapsed < 0.15) || (bElapsed >= 0.28 && bElapsed < 0.45))
    const brights = !!lm.brights || brightsPulse || honkFlash > 0.06
    const lights = brights ? true : lm.lights
    const dark = brights ? false : lm.dark
    const mood = effectiveMood()
    const camera = CAMERA_PRESETS[camIdx]
    const audioActive = awakeLeft > 0.01 || activeThrottle

    // Slight pitch enrichment from stage & aftermarket exhaust.
    const tunedPitch = clamp(voicePitch * (1 + stage * 0.025 - (exhaust === 2 ? 0.04 : 0)), 0.5, 2.3)
    const voiceState = {
      rpm: clamp(rpm, 0, 1.05),
      gear: 1,
      gas,
      speed: 0,
      spool,
      fire: revHeld && rpm > 0.85 && stage >= 3,
      surge: false,
      voicePitch: tunedPitch,
      electric,
      slowmo: 1,
      shiftCut: 0,
      damage: 0,
      dead: false,
    }

    return {
      rpm,
      rpmPct: Math.round(clamp((rpm - IDLE_RPM) / (REV_LIMIT - IDLE_RPM), 0, 1) * 100),
      spool,
      backfire,
      boostFlame: false,
      rockRoll,
      rockPitch,
      audioActive,
      revving: activeThrottle,
      voiceState,
      pop,
      bov,
      lights,
      brake: lm.brake,
      hazard: lm.hazard,
      dark,
      brights,
      mood,
      camera,
      lightMode: lm,
      dirt,
      dents,
      washing: washLeft > 0,
      washProgress: washLeft > 0 ? round((1 - washLeft / WASH_DURATION) * 100) / 100 : (washDone ? 1 : 0),
      washDone,
      detailShine,
      comparing: !!compareTarget,
      time,
    }
  }

  return {
    setBuild,
    setRev,
    blip,
    honk,
    setCamera,
    cycleCamera,
    setMood,
    cycleMood,
    setTabDim,
    setLights,
    cycleLights,
    setCondition,
    washAndDetail,
    setCompare,
    clearCompare,
    compareData,
    silence,
    step,
    get revving() { return revHeld || blipLeft > 0 },
    get rpm() { return rpm },
    get spool() { return spool },
    get camera() { return CAMERA_PRESETS[camIdx] },
    get mood() { return effectiveMood() },
    get lightMode() { return LIGHT_MODES[lightIdx] },
    get electric() { return electric },
    get dirt() { return dirt },
    get dents() { return dents },
    get washing() { return washLeft > 0 },
    get comparing() { return !!compareTarget },
    get compareBuild() { return compareTarget ? { ...compareTarget } : null },
  }
}
