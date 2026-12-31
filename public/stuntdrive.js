// Stunt driving physics & trick detection: line-lock burnouts, launch control, Kasi Gusheshe
// donuts/spinning, Rockford J-turns, switchback drift chains, and touchdown drifts.
// Pure logic (no DOM, no Three.js) layered cleanly beside handling.js without touching baseline grip.
//
//   const stunts = createStuntDrive()
//   const out = stunts.step(dt, car, input, { vehicle, allowed, onRoad, wet })
//     out.overridePhysics  true while line-lock burnout or donut spinning controls velocity/yaw
//     out.vx, out.vz, out.w, out.h, out.rpm, out.slip, out.slide, out.smoke, out.pop, out.wheelspin
//     out.accMult, out.topAdd, out.boostAdd
//     out.events           [{ type, label, hustle, boost, ... }]
//     out.spinning         { active, spins, intensity, burnout, x, z, dir } (shared with spinshowlife.js)
//   stunts.crash(strength) cancels armed aerial / drift / launch chains on heavy impact
//   stunts.reset()         clears all state
//   stunts.spinning        latest spinning snapshot

const { abs, cos, exp, max, min, round, sign, sin, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))

export const BURNOUT_MAX_SPEED = 10 // m/s (~36 km/h) entry ceiling for line-lock / donuts
export const LAUNCH_ZONE = [0.64, 0.84] // normalised RPM sweet spot for perfect Launch Control
export const LAUNCH_SURGE_SEC = 1.4
export const LAUNCH_ACC_MULT = 1.38
export const LAUNCH_TOP_ADD = 4 // m/s extra top end during launch surge
export const SPIN_RING_RAD = 5.78 // ~331 deg counts as a completed Kasi donut
// Classic RWD spinners in model.js: Bhubesi SS (11), Shisa Spinner (13), Kasi Box 325 (17), Tlokwe Slam (19)
export const SPINNER_VEHICLES = new Set([11, 13, 17, 19])
export const JTURN_MIN_REV = 7.5 // m/s reversing speed to arm a Rockford J-turn
export const JTURN_MIN_FWD = 6.0 // m/s forward exit speed to land a J-turn
export const JTURN_ARC_MIN = 2.53 // 145 deg
export const JTURN_ARC_MAX = 3.93 // 225 deg
export const SWITCHBACK_WINDOW = 1.45 // s between left/right drifts to chain a switchback
export const TOUCHDOWN_AIR = 0.4 // s airborne before landing qualifies for Touchdown Drift
export const TOUCHDOWN_WINDOW = 1.1 // s after landing to initiate a clean drift

const DONUT_STEER = 0.25

export function createStuntDrive() {
  // Burnout & Launch Control state
  let mode = 'idle' // 'idle' | 'burnout' | 'donut'
  let burnRpm = 0
  let burnTime = 0
  let burnAnnounced = false
  let launchArmed = false
  let surgeLeft = 0
  let surgeAcc = 1
  let surgeTop = 0
  let launchSmokeLeft = 0
  let popCd = 0

  // Kasi Donut / Spinning state
  let spinDir = 0
  let spinArc = 0
  let spins = 0
  let totalArc = 0

  // Rockford J-Turn state
  let revTime = 0
  let jturnArmed = 0
  let jturnArc = 0
  let jturnPrevH = 0
  let jturnCd = 0

  // Switchback Drift state
  let driftDir = 0
  let driftHold = 0
  let lastDriftDir = 0
  let switchWindow = 0
  let switchChain = 0

  // Touchdown Drift state
  let airTime = 0
  let airArmed = false
  let wasAir = false
  let touchdownWindow = 0
  let crashGrace = 0

  let spinningState = { active: false, spins: 0, intensity: 0, burnout: false, x: 0, z: 0, dir: 0 }

  function gaugeSnapshot() {
    const visible = mode === 'burnout' || surgeLeft > 0
    const inZone = mode === 'burnout' && burnRpm >= LAUNCH_ZONE[0] && burnRpm <= LAUNCH_ZONE[1]
    const status = surgeLeft > 0
      ? 'launched'
      : mode !== 'burnout'
        ? 'idle'
        : inZone
          ? 'perfect'
          : burnRpm > LAUNCH_ZONE[1]
            ? 'overrev'
            : 'low'
    const label = status === 'launched'
      ? 'LAUNCH CONTROL!'
      : status === 'perfect'
        ? 'GREEN ZONE — RELEASE BRAKE!'
        : status === 'overrev'
          ? 'OVER-REV — WHEELSPIN!'
          : status === 'low'
            ? 'BUILDING REVS...'
            : ''
    return {
      visible,
      rpm: clamp(burnRpm, 0, 1),
      zone: LAUNCH_ZONE,
      inZone,
      status,
      label,
      armed: launchArmed,
      tyreHeat: mode === 'burnout' ? clamp(burnTime / 2.2, 0, 1) : 0,
      surge: surgeLeft > 0 ? clamp(surgeLeft / LAUNCH_SURGE_SEC, 0, 1) : 0,
    }
  }

  function reset() {
    mode = 'idle'
    burnRpm = 0
    burnTime = 0
    burnAnnounced = false
    launchArmed = false
    surgeLeft = 0
    surgeAcc = 1
    surgeTop = 0
    launchSmokeLeft = 0
    popCd = 0
    spinDir = 0
    spinArc = 0
    spins = 0
    totalArc = 0
    revTime = 0
    jturnArmed = 0
    jturnArc = 0
    jturnPrevH = 0
    jturnCd = 0
    driftDir = 0
    driftHold = 0
    lastDriftDir = 0
    switchWindow = 0
    switchChain = 0
    airTime = 0
    airArmed = false
    wasAir = false
    touchdownWindow = 0
    crashGrace = 0
    spinningState = { active: false, spins: 0, intensity: 0, burnout: false, x: 0, z: 0, dir: 0 }
  }

  function crash(strength = 1) {
    if (!(strength > 0)) return
    crashGrace = max(crashGrace, clamp(strength * 0.9, 0.5, 1.5))
    touchdownWindow = 0
    airArmed = false
    jturnArmed = 0
    revTime = 0
    switchChain = 0
    lastDriftDir = 0
    switchWindow = 0
    launchArmed = false
    surgeLeft = 0
    if (mode !== 'idle') {
      mode = 'idle'
      spins = 0
      spinArc = 0
      spinDir = 0
      burnRpm = 0
      burnTime = 0
      burnAnnounced = false
    }
  }

  function step(dt, car, input = {}, opts = {}) {
    const events = []
    if (!car || !(dt > 0)) {
      return {
        overridePhysics: false,
        vx: car?.vx ?? 0,
        vz: car?.vz ?? 0,
        w: car?.w ?? 0,
        h: car?.h ?? 0,
        rpm: car?.rpm ?? 0,
        slip: car?.slip ?? 0,
        slide: car?.slide ?? 0,
        smoke: 0,
        pop: false,
        accMult: 1,
        topAdd: 0,
        boostAdd: 0,
        wheelspin: 0,
        events,
        spinning: { ...spinningState },
        launchGauge: gaugeSnapshot(),
      }
    }

    const { vehicle = 0, allowed = true, wet = false } = opts
    const gas = +(input.gas ?? 0)
    const brake = +(input.brake ?? 0)
    const dir = clamp(+(input.dir ?? 0), -1, 1)
    const isSpinner = SPINNER_VEHICLES.has(vehicle)

    crashGrace = max(0, crashGrace - dt)
    jturnCd = max(0, jturnCd - dt)
    popCd = max(0, popCd - dt)
    launchSmokeLeft = max(0, launchSmokeLeft - dt)

    let boostAdd = 0
    let accMult = 1
    let topAdd = 0
    let smoke = launchSmokeLeft > 0 ? clamp(launchSmokeLeft * 1.1, 0, 0.75) : 0
    let pop = false
    let wheelspin = 0

    if (surgeLeft > 0) {
      surgeLeft = max(0, surgeLeft - dt)
      accMult = surgeAcc
      topAdd = surgeTop
      if (surgeLeft === 0) { surgeAcc = 1; surgeTop = 0 }
    }

    const air = !!car.air
    const speed = car.speed ?? Math.hypot(car.vx ?? 0, car.vz ?? 0)
    const speedCeiling = mode === 'idle' ? BURNOUT_MAX_SPEED : BURNOUT_MAX_SPEED + 4
    const wantsHold = allowed && !air && gas > 0.5 && brake > 0.5 && speed < speedCeiling

    let overridePhysics = false
    let vx = car.vx ?? 0
    let vz = car.vz ?? 0
    let w = car.w ?? 0
    let h = car.h ?? 0
    let rpm = car.rpm ?? 0
    let slip = car.slip ?? 0
    let slide = car.slide ?? 0

    if (wantsHold) {
      overridePhysics = true
      if (abs(dir) >= DONUT_STEER) {
        // Kasi Donut / Gusheshe Spinning
        const wantDir = sign(dir)
        if (mode === 'donut' && spinDir !== 0 && wantDir !== spinDir) {
          if (spins >= 1 || spinArc >= 2.2) {
            const bonus = 0.08
            boostAdd += bonus
            events.push({
              type: 'spin-switch',
              label: 'SPIN SWITCH!',
              hustle: 'donut-switch',
              boost: bonus,
              spins,
              isSpinner,
            })
          }
          spinArc = 0
        }
        mode = 'donut'
        launchArmed = false
        spinDir = wantDir

        const yawBase = isSpinner ? 2.15 : 1.85
        const wetScale = wet ? 1.08 : 1
        w = spinDir * yawBase * (0.8 + 0.25 * abs(dir)) * wetScale
        h = wrap(h + w * dt)

        // Tail-out circular drift orbit (~3.7-4.2m radius)
        const orbitSpeed = (isSpinner ? 8.1 : 7.3) * (wet ? 0.96 : 1)
        const travelH = h - spinDir * (isSpinner ? 0.82 : 0.72)
        vx = sin(travelH) * orbitSpeed
        vz = -cos(travelH) * orbitSpeed

        const dArc = abs(w * dt)
        spinArc += dArc
        totalArc += dArc
        while (spinArc >= SPIN_RING_RAD) {
          spinArc -= SPIN_RING_RAD
          spins++
          const boost = 0.08 + min(0.08, spins * 0.02)
          boostAdd += boost
          const label = spins === 1 ? 'KASI DONUT!' : spins === 2 ? 'DOUBLE SPIN! ×2' : 'GUSHESHE SPIN! ×' + spins
          events.push({
            type: 'donut',
            spins,
            label,
            hustle: spins >= 3 ? 'donut-crowd' : 'donut',
            boost,
            heatRisk: spins >= 3,
            isSpinner,
          })
        }

        rpm = clamp(0.8 + 0.14 * abs(sin(totalArc * 2.5)), 0.74, 0.96)
        slip = 0.96
        slide = spinDir * (isSpinner ? 0.95 : 0.88)
        smoke = isSpinner ? 1.0 : 0.85
        wheelspin = 1.0
        if (popCd <= 0) {
          pop = true
          popCd = isSpinner ? 0.55 : 0.8
        }
      } else {
        // Line-Lock Burnout / Launch Control staging
        mode = 'burnout'
        spinDir = 0
        spinArc = 0
        spins = 0
        totalArc = 0

        const decay = exp(-8 * dt)
        vx *= decay
        vz *= decay
        w *= exp(-10 * dt)

        burnTime += dt
        if (burnRpm < 0.24) burnRpm = 0.24
        else if (burnRpm < 0.95) burnRpm = min(0.96, burnRpm + 0.52 * dt)
        else burnRpm = 0.93 + 0.05 * abs(sin(burnTime * 18))

        launchArmed = true
        rpm = burnRpm
        slip = 0.95
        slide = 0
        smoke = clamp((burnRpm - 0.3) * 1.4, 0.25, 0.95)
        wheelspin = 1.0
        if (burnRpm >= 0.9 && popCd <= 0) {
          pop = true
          popCd = 0.48
        }
        if (burnTime >= 1.2 && !burnAnnounced) {
          burnAnnounced = true
          const boost = 0.05
          boostAdd += boost
          events.push({ type: 'burnout', label: 'LINE-LOCK BURNOUT!', hustle: 'burnout', boost })
        }
      }
    } else {
      // Released hold: check Launch Control release from burnout
      if (mode === 'burnout' && launchArmed && allowed && !air && gas > 0.5 && brake < 0.3) {
        if (burnRpm >= LAUNCH_ZONE[0] && burnRpm <= LAUNCH_ZONE[1]) {
          surgeLeft = LAUNCH_SURGE_SEC
          surgeAcc = LAUNCH_ACC_MULT
          surgeTop = LAUNCH_TOP_ADD
          accMult = surgeAcc
          topAdd = surgeTop
          const boost = 0.14
          boostAdd += boost
          launchSmokeLeft = 0.45
          smoke = max(smoke, 0.6)
          pop = true
          events.push({ type: 'launch-perfect', label: 'LAUNCH CONTROL!', hustle: 'launch', boost, rpm: burnRpm })
        } else if (burnRpm > LAUNCH_ZONE[1]) {
          surgeLeft = 0.7
          surgeAcc = 1.18
          surgeTop = 2
          accMult = surgeAcc
          topAdd = surgeTop
          const boost = 0.06
          boostAdd += boost
          launchSmokeLeft = 0.75
          smoke = max(smoke, 0.9)
          pop = true
          events.push({ type: 'launch-overrev', label: 'BURNOUT LAUNCH!', hustle: 'burnout', boost, rpm: burnRpm })
        }
      }

      mode = 'idle'
      burnRpm = 0
      burnTime = 0
      burnAnnounced = false
      launchArmed = false
      spinDir = 0
      spinArc = 0
      spins = 0
      totalArc = 0
    }

    // Automatic freestyle stunts (observed while driving freely)
    if (allowed && !overridePhysics) {
      const fwd = (car.vx ?? 0) * sin(car.h ?? 0) - (car.vz ?? 0) * cos(car.h ?? 0)

      // 1. Rockford J-Turn: fast reverse -> 180 flip -> forward drive
      if (!air && fwd <= -JTURN_MIN_REV) {
        revTime += dt
        if (revTime >= 0.25 && jturnCd <= 0) {
          jturnArmed = 2.4
          jturnArc = 0
          jturnPrevH = car.h ?? 0
        }
      } else {
        if (fwd > -2) revTime = 0
        if (jturnArmed > 0) {
          jturnArmed = max(0, jturnArmed - dt)
          jturnArc += wrap((car.h ?? 0) - jturnPrevH)
          jturnPrevH = car.h ?? 0
          const turned = abs(jturnArc)
          if (!air && fwd >= JTURN_MIN_FWD && turned >= JTURN_ARC_MIN && turned <= JTURN_ARC_MAX && crashGrace <= 0) {
            const boost = 0.16
            boostAdd += boost
            events.push({
              type: 'j-turn',
              label: 'ROCKFORD J-TURN!',
              hustle: 'jturn',
              boost,
              angleDeg: round((turned * 180) / PI),
            })
            jturnArmed = 0
            jturnCd = 3.0
          }
        }
      }

      // 2. Switchback Drift Chain: sustained left <-> right transition within SWITCHBACK_WINDOW
      const curSlide = car.slide ?? 0
      const curDriftDir = !air && speed > 10 && abs(curSlide) > 0.35 ? sign(curSlide) : 0
      if (switchWindow > 0) {
        switchWindow = max(0, switchWindow - dt)
        if (switchWindow === 0) { switchChain = 0; lastDriftDir = 0 }
      }
      if (curDriftDir !== 0) {
        if (curDriftDir === driftDir) driftHold += dt
        else { driftDir = curDriftDir; driftHold = dt }

        if (lastDriftDir !== 0 && curDriftDir === -lastDriftDir && driftHold >= 0.22 && switchWindow > 0 && crashGrace <= 0) {
          switchChain++
          lastDriftDir = curDriftDir
          switchWindow = SWITCHBACK_WINDOW
          const boost = 0.08 + min(0.08, switchChain * 0.02)
          boostAdd += boost
          events.push({
            type: 'switchback',
            chain: switchChain,
            label: switchChain === 1 ? 'SWITCHBACK!' : 'SWITCHBACK ×' + switchChain,
            hustle: 'switchback',
            boost,
          })
        } else if (lastDriftDir === 0 && driftHold >= 0.35) {
          lastDriftDir = curDriftDir
          switchWindow = SWITCHBACK_WINDOW
        } else if (lastDriftDir === curDriftDir && driftHold >= 0.25) {
          switchWindow = SWITCHBACK_WINDOW
        }
      } else {
        driftDir = 0
        driftHold = 0
      }

      // 3. Touchdown Drift: long jump -> clean landing straight into a slide
      if (air) {
        airTime += dt
        if (airTime >= TOUCHDOWN_AIR) airArmed = true
      } else {
        if (wasAir && airArmed && crashGrace <= 0) touchdownWindow = TOUCHDOWN_WINDOW
        airTime = 0
        airArmed = false
        if (touchdownWindow > 0) {
          touchdownWindow = max(0, touchdownWindow - dt)
          if (speed > 12 && abs(curSlide) > 0.35 && crashGrace <= 0) {
            const boost = 0.14
            boostAdd += boost
            events.push({ type: 'touchdown-drift', label: 'TOUCHDOWN DRIFT!', hustle: 'touchdown', boost })
            touchdownWindow = 0
          }
        }
      }
      wasAir = air
    } else {
      wasAir = air
      if (!air) { airTime = 0; airArmed = false }
    }

    const activeSpin = mode === 'donut' || mode === 'burnout'
    const intensity = mode === 'donut'
      ? clamp(0.45 + spins * 0.18 + (spinArc / SPIN_RING_RAD) * 0.2, 0.45, 1)
      : mode === 'burnout'
        ? clamp(burnRpm, 0.2, 0.85)
        : 0

    spinningState = {
      active: activeSpin,
      spins,
      intensity,
      burnout: mode === 'burnout',
      x: car.x ?? 0,
      z: car.z ?? 0,
      dir: mode === 'donut' ? spinDir : 0,
    }

    return {
      overridePhysics,
      vx,
      vz,
      w,
      h,
      rpm,
      slip,
      slide,
      smoke,
      pop,
      accMult,
      topAdd,
      boostAdd,
      wheelspin,
      events,
      spinning: { ...spinningState },
      launchGauge: gaugeSnapshot(),
    }
  }

  return {
    step,
    crash,
    reset,
    get spinning() { return { ...spinningState } },
    get launchZone() { return LAUNCH_ZONE },
    get launchGauge() { return gaugeSnapshot() },
    get state() {
      return {
        mode,
        burnRpm,
        launchArmed,
        surgeLeft,
        spins,
        switchChain,
        spinning: { ...spinningState },
        launchGauge: gaugeSnapshot(),
      }
    },
  }
}

// Optional freeroam Launch Control Rev Gauge HUD overlay (pure DOM only when explicitly instantiated).
export function createLaunchGaugeUI({ root, el = null, doc = globalThis.document } = {}) {
  const mk = el ?? ((tag, cls = '', text = '') => {
    const n = doc.createElement(tag)
    if (cls) n.className = cls
    if (text) n.textContent = text
    return n
  })
  const box = mk('div', 'rw-launch-gauge')
  box.id = 'rw-launch-gauge'
  box.hidden = true
  box.style.cssText = 'position:fixed;bottom:92px;left:50%;transform:translateX(-50%);width:240px;padding:8px 12px;border-radius:10px;background:rgba(8,14,24,0.86);border:1px solid rgba(56,189,248,0.45);color:#f8fafc;font:700 11px/1.3 system-ui,sans-serif;pointer-events:none;z-index:25'
  const head = mk('div', 'lg-head')
  head.style.cssText = 'display:flex;justify-content:space-between;margin-bottom:4px'
  const title = mk('span', 'lg-title', 'LAUNCH CONTROL')
  const heat = mk('span', 'lg-heat', '')
  head.append(title, heat)
  const bar = mk('div', 'lg-bar')
  bar.style.cssText = 'position:relative;height:12px;border-radius:999px;background:rgba(255,255,255,0.12);overflow:hidden'
  const zone = mk('b', 'lg-zone')
  zone.style.cssText = `position:absolute;top:0;bottom:0;left:${LAUNCH_ZONE[0] * 100}%;width:${(LAUNCH_ZONE[1] - LAUNCH_ZONE[0]) * 100}%;background:rgba(34,197,94,0.5)`
  const needle = mk('u', 'lg-needle')
  needle.style.cssText = 'position:absolute;top:0;bottom:0;left:0%;width:4px;background:#fff;transform:translateX(-50%)'
  bar.append(zone, needle)
  const label = mk('div', 'lg-label', '')
  label.style.cssText = 'margin-top:4px;text-align:center;font-size:11px;color:#94a3b8'
  box.append(head, bar, label)
  root?.append?.(box)

  function update(gauge) {
    if (!gauge || !gauge.visible) {
      box.hidden = true
      return
    }
    box.hidden = false
    const z = gauge.zone ?? LAUNCH_ZONE
    zone.style.left = z[0] * 100 + '%'
    zone.style.width = (z[1] - z[0]) * 100 + '%'
    needle.style.left = clamp(gauge.rpm ?? 0, 0, 1) * 100 + '%'
    heat.textContent = gauge.tyreHeat > 0.02 ? `TYRES ${round(gauge.tyreHeat * 100)}%` : ''
    label.textContent = gauge.label ?? ''
    label.style.color = gauge.status === 'perfect' || gauge.status === 'launched' ? '#4ade80' : gauge.status === 'overrev' ? '#f87171' : '#cbd5e1'
    box.dataset.status = gauge.status ?? 'idle'
  }

  return {
    node: box,
    update,
    dispose() { box.remove?.() },
  }
}
