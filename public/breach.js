// Pursuit Breakers spectacle upgrades & Roadblock Tail-Clip Domino Breaches.
// Pure logic (no DOM, no Three.js) layered cleanly beside breakers.js and roam.js.
//
//   evaluateRoadblockBreach(car, unit, blockUnits, { shuntActive })
//     Clips the nose/tail of a non-armoured roadblock cruiser at >= 70 km/h (or >= 50 km/h while shunting)
//     to keep 86% speed, cut player damage by 55%, fling the unit sideways into its neighbor (Domino),
//     refund +20% boost, shave 5s off gadget cooldown, and trigger hit-stop + slow-mo punch.
//
//   const spec = createBreakerSpectacle()
//   spec.onDropTrigger(drop, { boosting, shuntActive, speed })
//   spec.onDropCatch(dropKey, caughtUnits, { stars, baseBounty, x, z })
//   spec.isBlinded(x, z)   true inside a 4s debris dust cloud
//   spec.step(dt)          ticks hit-stop, camera focus, and dust clouds

const { abs, cos, hypot, max, min, round, sign, sin } = Math

export const BREACH_MIN_SPEED = 19.4 // m/s (~70 km/h)
export const BREACH_SHUNT_SPEED = 14 // m/s (~50 km/h while shunting)
export const BREACH_SPEED_KEEP = 0.86 // player keeps 86% speed through a clean breach
export const BREACH_DAMAGE_MULT = 0.45 // 55% player damage cut
export const BREACH_BOOST_ADD = 0.20
export const BREACH_CD_CUT = 5.0 // s shaved off tactical gadget cooldown
export const BREACH_SLOWMO = 0.30
export const BREACH_HITSTOP = 0.08
export const DROP_BLIND_SEC = 4.0 // s debris dust cloud breaks KSS line-of-sight
export const DROP_BLIND_RADIUS = 32 // m dust cloud radius
export const DROP_EXTRA_MULT = 0.60 // +60% bounty per extra cruiser crushed by one drop
const DOMINO_RANGE = 8.5 // m reach for secondary neighbor hit

export function evaluateRoadblockBreach(car, unit, blockUnits = [], { shuntActive = false, isBlock = null } = {}) {
  if (!car || !unit || !unit.car) return { breached: false, reason: 'invalid' }
  if (unit.hard) return { breached: false, reason: 'armoured' } // 8★ military armour stays solid

  const blocking = isBlock ?? Boolean(unit.block || unit.state === 'block')
  if (!blocking) return { breached: false, reason: 'not-block' }

  const speed = car.speed ?? hypot(car.vx ?? 0, car.vz ?? 0)
  const minSpeed = shuntActive ? BREACH_SHUNT_SPEED : BREACH_MIN_SPEED
  if (speed < minSpeed) return { breached: false, reason: 'too-slow' }

  const uc = unit.car
  const uh = uc.h ?? 0
  const hl = uc.hl ?? 2.3
  const dx = car.x - uc.x
  const dz = car.z - uc.z
  // Signed position along the blocking cruiser's length: >0 nose end, <0 tail end
  const along = dx * sin(uh) - dz * cos(uh)
  if (!shuntActive && abs(along) < hl * 0.45) {
    return { breached: false, reason: 'center-hit' }
  }

  // Fling direction: push the clipped cruiser away along its own axis + carry forward momentum
  const endSign = sign(along) || 1
  const pushDir = -endSign // clipping the nose (+along) whips the cruiser back (-along) and spins it
  const ch = car.h ?? 0
  const flingVx = sin(uh) * pushDir * 11 + sin(ch) * min(16, speed * 0.45)
  const flingVz = -cos(uh) * pushDir * 11 - cos(ch) * min(16, speed * 0.45)
  const spin = endSign * 6.5

  // Check for an adjacent roadblock cruiser in the domino path
  let neighbor = null
  let bestD = DOMINO_RANGE
  const fx = sin(uh) * pushDir, fz = -cos(uh) * pushDir
  for (const other of blockUnits) {
    if (!other || other === unit || other.wrecked || other.hard || !other.car) continue
    const ox = other.car.x - uc.x, oz = other.car.z - uc.z
    const d = hypot(ox, oz)
    if (d > bestD || d < 0.1) continue
    const align = (ox * fx + oz * fz) / d
    if (align > 0.35) { bestD = d; neighbor = other }
  }

  const domino = Boolean(neighbor)
  return {
    breached: true,
    reason: null,
    domino,
    label: domino ? 'DOMINO BREACH!' : 'ROADBLOCK BREACH!',
    speedKeep: BREACH_SPEED_KEEP,
    damageMult: BREACH_DAMAGE_MULT,
    boostAdd: domino ? BREACH_BOOST_ADD + 0.08 : BREACH_BOOST_ADD,
    gadgetCdCut: BREACH_CD_CUT,
    slowmo: domino ? BREACH_SLOWMO + 0.1 : BREACH_SLOWMO,
    hitStop: BREACH_HITSTOP,
    unitImpulse: { vx: flingVx, vz: flingVz, spin, damage: 0.72 },
    dominoTarget: neighbor
      ? { unit: neighbor, vx: flingVx * 0.7, vz: flingVz * 0.7, spin: -spin * 0.75, damage: 0.55 }
      : null,
  }
}

export function createBreakerSpectacle() {
  let hitStop = 0
  let camFocus = null // { x, z, left, zoomOut }
  let totalCrushed = 0
  const dust = [] // [{ x, z, radius, left }]

  function reset() {
    hitStop = 0
    camFocus = null
    totalCrushed = 0
    dust.length = 0
  }

  function step(dt) {
    if (!(dt > 0)) return
    hitStop = max(0, hitStop - dt)
    if (camFocus) {
      camFocus.left = max(0, camFocus.left - dt)
      if (camFocus.left <= 0) camFocus = null
    }
    for (let i = dust.length - 1; i >= 0; i--) {
      dust[i].left -= dt
      if (dust[i].left <= 0) dust.splice(i, 1)
    }
  }

  function onDropTrigger(drop, { boosting = false, shuntActive = false, speed = 0 } = {}) {
    const powered = Boolean(boosting || shuntActive)
    hitStop = max(hitStop, 0.05)
    return {
      key: drop?.key ?? null,
      speedRestore: powered ? 0.94 : 0.82,
      minExitSpeed: powered ? max(speed * 0.9, 18) : speed * 0.8,
      slowmo: powered ? 0.24 : 0.18,
      hitStop: 0.05,
      powered,
    }
  }

  function onDropCatch(dropKey, caughtUnits, { stars = 1, baseBounty = 600, x = 0, z = 0 } = {}) {
    const count = Array.isArray(caughtUnits) ? caughtUnits.length : max(0, caughtUnits | 0)
    dust.push({ x, z, radius: DROP_BLIND_RADIUS, left: DROP_BLIND_SEC })

    if (count <= 0) {
      return {
        key: dropKey,
        count: 0,
        label: 'BREAKER DROPPED!',
        bonusMult: 1.0,
        bonusCash: 0,
        slowmo: 0.18,
        boostAdd: 0.1,
        hitStop: 0.04,
        blindSec: DROP_BLIND_SEC,
        camFocus: null,
      }
    }

    totalCrushed += count
    const bonusMult = 1 + (count - 1) * DROP_EXTRA_MULT
    const label = count === 1
      ? 'DROP CRUSH!'
      : count === 2
        ? 'DROP DOUBLE-CRUSH! ×2'
        : 'DROP MULTI-CRUSH! ×' + count
    const slowmo = min(0.60, 0.30 + (count - 1) * 0.15)
    const boostAdd = min(0.55, 0.25 + (count - 1) * 0.12)
    const bonusCash = round(baseBounty * count * (bonusMult - 1) * (1 + 0.2 * max(0, stars)))

    hitStop = max(hitStop, 0.07)
    camFocus = { x, z, left: 0.9 + min(0.5, (count - 1) * 0.2), zoomOut: 1.25 + min(0.2, (count - 1) * 0.08) }

    return {
      key: dropKey,
      count,
      label,
      bonusMult,
      bonusCash,
      slowmo,
      boostAdd,
      hitStop: 0.07,
      blindSec: DROP_BLIND_SEC,
      camFocus: { ...camFocus },
    }
  }

  function isBlinded(x, z) {
    for (const c of dust) {
      if (hypot(x - c.x, z - c.z) <= c.radius) return true
    }
    return false
  }

  return {
    onDropTrigger,
    onDropCatch,
    isBlinded,
    step,
    reset,
    get state() {
      return {
        hitStop,
        camFocus: camFocus ? { ...camFocus } : null,
        dustCount: dust.length,
        totalCrushed,
      }
    },
  }
}
