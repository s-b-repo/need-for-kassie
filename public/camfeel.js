// Dynamic arcade-grip chase camera math: velocity-blended drift swing, corner apex look-ahead,
// longitudinal boost/brake G pullback, subtle corner horizon roll, and smooth obstacle pull-in
// that eliminates 1-frame roof teleports in narrow Gauteng streets.
// Pure math (zero Three.js/DOM dependencies, zero per-frame object allocations).
//
//   const camFeel = createCamFeel()
//   const pose = camFeel.step(dt, car, { cam, back, up, bodyHeight, reducedMotion, blocked, ground })
//   pose: { eyeX, eyeY, eyeZ, aimX, aimY, aimZ, roll, backDist, driftLag }
//   camFeel.reset()

const { sin, cos, atan2, abs, min, max, hypot, exp, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)

export const DRIFT_BLEND = 0.48 // share of travel-angle lag during forward drifts
export const LOOK_AHEAD = 3.2 // metres of lateral apex look-ahead on chase cam
export const PULLBACK = { boost: 0.85, surge: 1.3, brake: -0.55, accelScale: 0.04 }
export const MAX_ROLL = 0.036 // ~2.1 degrees max dynamic corner roll
export const WALL_STEPS = [1, 0.72, 0.48, 0.28]

export function createCamFeel() {
  let ready = false
  let angle = 0
  let lookLat = 0
  let pull = 0
  let roll = 0
  let clearFrac = 1
  let wallLift = 0
  let eyeX = 0, eyeY = 0, eyeZ = 0

  const out = { eyeX: 0, eyeY: 0, eyeZ: 0, aimX: 0, aimY: 0, aimZ: 0, roll: 0, backDist: 7.7, driftLag: 0 }

  function reset() {
    ready = false
    lookLat = 0
    pull = 0
    roll = 0
    clearFrac = 1
    wallLift = 0
  }

  function step(dt, car, {
    cam = 0,
    back = 7.7,
    up = 2.65,
    bodyHeight = 1.5,
    reducedMotion = false,
    blocked = null,
    ground = null,
  } = {}) {
    const t = clamp(finite(dt, 0.016), 0, 0.1)
    const cx = finite(car?.x, 0), cy = finite(car?.y, 0), cz = finite(car?.z, 0)
    const ch = finite(car?.h, 0)
    const vx = finite(car?.vx, 0), vz = finite(car?.vz, 0)
    const speed = finite(car?.speed, hypot(vx, vz))
    const steer = clamp(finite(car?.steer, 0), -1, 1)
    const ax = finite(car?.ax, 0), ay = finite(car?.ay, 0)
    const fx = sin(ch), fz = -cos(ch)

    if (cam === 3) {
      // Overhead camera stays clean top-down, centered above the car.
      const wantX = cx - fx * back, wantY = cy + up, wantZ = cz - fz * back
      const k = 1 - exp(-t * 12)
      if (!ready || hypot(eyeX - wantX, eyeZ - wantZ) > 80) { eyeX = wantX; eyeY = wantY; eyeZ = wantZ; ready = true }
      else { eyeX += (wantX - eyeX) * k; eyeY += (wantY - eyeY) * k; eyeZ += (wantZ - eyeZ) * k }
      angle = ch; lookLat = 0; pull = 0; roll = 0; clearFrac = 1; wallLift = 0
      out.eyeX = eyeX; out.eyeY = eyeY; out.eyeZ = eyeZ
      out.aimX = cx; out.aimY = cy; out.aimZ = cz
      out.roll = 0; out.backDist = back; out.driftLag = 0
      return out
    }

    // 1. Velocity-blended chase heading: lets sideways drifts swing dramatically into frame
    //    without flipping 180 degrees when reversing.
    const fwd = vx * fx + vz * fz
    let driftDelta = 0
    if (fwd > 3 && speed > 5) {
      const velH = atan2(vx, -vz)
      const slip = clamp(wrap(velH - ch), -0.95, 0.95)
      driftDelta = slip * DRIFT_BLEND * smooth(5, 16, speed)
    }
    const wantAngle = wrap(ch + driftDelta)
    if (!ready) {
      angle = wantAngle
    } else {
      // Follow quickly when straightening out, lag slightly while sliding so the car's flank shines.
      const angRate = abs(driftDelta) > 0.08 ? 4.8 : 7.5
      angle = wrap(angle + wrap(wantAngle - angle) * (1 - exp(-t * angRate)))
    }

    // 2. Longitudinal boost/surge/braking G spring pullback.
    const wantPull = reducedMotion
      ? 0
      : (car?.surge > 0 ? PULLBACK.surge : car?.fire ? PULLBACK.boost : 0) +
        clamp(ax * PULLBACK.accelScale, PULLBACK.brake, 0.55)
    pull += (wantPull - pull) * (1 - exp(-t * 6.5))
    const backDist = max(2.2, back + pull)

    // 3. Corner apex look-ahead: shift aim into the corner the driver is steering/drifting toward.
    const lookScale = cam === 2 ? LOOK_AHEAD * 1.3 : LOOK_AHEAD
    const wantLook = (steer * lookScale * clamp(speed / 18, 0, 1)) + sin(driftDelta) * 2.2
    lookLat += (wantLook - lookLat) * (1 - exp(-t * 6))

    // 4. Subtle lateral G Dutch roll (never stacks awkwardly when reducedMotion is on).
    const wantRoll = reducedMotion ? 0 : clamp(-ay * 0.0024, -MAX_ROLL, MAX_ROLL)
    roll += (wantRoll - roll) * (1 - exp(-t * 7))

    // 5. Smooth wall avoidance: sample progressive pull-in fractions instead of teleporting to the roof.
    const axSin = sin(angle), axCos = cos(angle)
    let wantFrac = 1
    let wantLift = 0
    if (typeof blocked === 'function' && (car?.deck ?? 0) < 3) {
      let found = false
      for (let i = 0; i < WALL_STEPS.length; i++) {
        const f = WALL_STEPS[i]
        const px = cx - axSin * backDist * f
        const pz = cz + axCos * backDist * f
        if (!blocked(cx, cz, px, pz)) { wantFrac = f; found = true; break }
      }
      if (!found) { wantFrac = WALL_STEPS[WALL_STEPS.length - 1]; wantLift = 2.6 }
    }
    const clearRate = wantFrac < clearFrac ? 16 : 4.5
    clearFrac += (wantFrac - clearFrac) * (1 - exp(-t * clearRate))
    const liftRate = wantLift > wallLift ? 14 : 5
    wallLift += (wantLift - wallLift) * (1 - exp(-t * liftRate))

    const effBack = backDist * clearFrac
    const wantX = cx - axSin * effBack
    const wantZ = cz + axCos * effBack
    let wantY = cy + up + wallLift
    if (typeof ground === 'function') {
      const gy = finite(ground(wantX, wantZ), cy)
      wantY = max(wantY, gy + 1.4)
    }

    const followK = 1 - exp(-t * 8.5)
    if (!ready || hypot(eyeX - wantX, eyeZ - wantZ) > 80) {
      eyeX = wantX; eyeY = wantY; eyeZ = wantZ
      ready = true
    } else {
      eyeX += (wantX - eyeX) * followK
      eyeY += (wantY - eyeY) * followK
      eyeZ += (wantZ - eyeZ) * followK
    }
    if (typeof ground === 'function') {
      const gy = finite(ground(eyeX, eyeZ), cy)
      eyeY = max(eyeY, gy + 1.4)
    }

    // Aim point ahead along car/travel blend, shifted laterally into the corner.
    const aimFwd = cam === 2 ? 12 : 9.5
    const rx = axCos, rz = axSin
    out.eyeX = eyeX
    out.eyeY = eyeY
    out.eyeZ = eyeZ
    out.aimX = cx + fx * aimFwd + rx * lookLat
    out.aimY = cy + 1.15 + max(0, (bodyHeight - 1.5) * 0.25)
    out.aimZ = cz + fz * aimFwd + rz * lookLat
    out.roll = roll
    out.backDist = effBack
    out.driftLag = wrap(angle - ch)
    return out
  }

  return { step, reset, get ready() { return ready } }
}
