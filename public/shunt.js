// Active Burnout-style Shunt / Ram combat, PIT Counter-Parry, and Signature Takedown classification.
// Pure logic (no DOM, no Three.js) designed to sit cleanly beside takedowns.js and plays.js.
//
//   const shunt = createShuntCombat()
//   shunt.trigger(car, { dir, allowed, plays, units }) -> { ok, reason, dir, dvx, dvz, tankCost, parry, ... }
//   shunt.step(dt)
//   shunt.braceFactor()   -> 0.4 while impact-braced (60% incoming damage cut), 1.0 otherwise
//   shunt.impulseScale()  -> 1.65 while shunt lunge is active, 1.0 otherwise
//   shunt.noteContact(unitId, detail)    records player ram/shunt/PIT contact on a unit
//   shunt.noteUnitEnvHit(unitId, detail) records wall / traffic / drop / flyover hit on a unit
//   shunt.classifyWreck(unitId, { baseBounty, unitDeck, dropped, now }) -> signature bonus object

const { abs, cos, hypot, max, min, round, sin } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const SHUNT_COST = 0.22 // boost tank fraction consumed per shunt
export const SHUNT_MIN_SPEED = 7 // m/s minimum speed to shunt
export const SHUNT_COOLDOWN = 2.2 // s between shunts
export const SHUNT_DURATION = 0.38 // s active shunt impulse window
export const SHUNT_BRACE_SEC = 0.45 // s player damage resistance window
export const SHUNT_BRACE_CUT = 0.6 // 60% incoming damage reduction while braced
export const SHUNT_IMPULSE_MULT = 1.65 // extra impact transferred to rival/KSS during shunt
export const SHUNT_LATERAL_DV = 8.5 // m/s sideways kick
export const SHUNT_FORWARD_DV = 10.5 // m/s forward ram surge
export const ATTR_WINDOW = 3.5 // s attribution window after last player contact
export const PARRY_RANGE = 11 // m proximity check for enemy unit parry attribution

export const SIGNATURES = {
  flyover: { key: 'flyover', label: 'FLYOVER SEND!', mult: 2.0, boostAdd: 0.45, slowmo: 0.55 },
  drop: { key: 'drop', label: 'DROP CRUSH!', mult: 1.6, boostAdd: 0.35, slowmo: 0.45 },
  traffic: { key: 'traffic', label: 'TRAFFIC CHECK!', mult: 1.5, boostAdd: 0.3, slowmo: 0.38 },
  wall: { key: 'wall', label: 'WALL SLAM!', mult: 1.4, boostAdd: 0.25, slowmo: 0.35 },
  shunt: { key: 'shunt', label: 'SHUNT KO!', mult: 1.35, boostAdd: 0.25, slowmo: 0.32 },
  pit: { key: 'pit', label: 'PIT SPINOUT!', mult: 1.35, boostAdd: 0.22, slowmo: 0.3 },
  standard: { key: 'standard', label: 'TAKEDOWN!', mult: 1.0, boostAdd: 0.15, slowmo: 0.25 },
}

export function createShuntCombat() {
  let clock = 0
  let activeLeft = 0
  let braceLeft = 0
  let cooldown = 0
  let lastDir = 'forward'
  const contacts = new Map() // unitId -> { at, byShunt, side, speed, rearQuarter, spinRate, deck, envKind, envAt }

  function reset() {
    clock = 0
    activeLeft = 0
    braceLeft = 0
    cooldown = 0
    lastDir = 'forward'
    contacts.clear()
  }

  function step(dt) {
    if (!(dt > 0)) return
    clock += dt
    activeLeft = max(0, activeLeft - dt)
    braceLeft = max(0, braceLeft - dt)
    cooldown = max(0, cooldown - dt)
    for (const [id, rec] of contacts) {
      if (clock - rec.at > ATTR_WINDOW + 2) contacts.delete(id)
    }
  }

  function findParryUnit(car, mode, units) {
    if (!Array.isArray(units) || !units.length) return null
    const rx = cos(car.h ?? 0), rz = sin(car.h ?? 0)
    const fx = sin(car.h ?? 0), fz = -cos(car.h ?? 0)
    let best = null, bestD = PARRY_RANGE
    for (const u of units) {
      const uc = u?.car ?? u
      if (!uc || u.wrecked) continue
      const dx = (uc.x ?? 0) - (car.x ?? 0), dz = (uc.z ?? 0) - (car.z ?? 0)
      const d = hypot(dx, dz)
      if (d > bestD) continue
      const lat = dx * rx + dz * rz
      const lon = dx * fx + dz * fz
      const aligned = mode === 'left' ? lat < 1.5 : mode === 'right' ? lat > -1.5 : lon > -2
      if (aligned) { best = u; bestD = d }
    }
    return best
  }

  function trigger(car, { dir = 0, allowed = true, plays = null, units = null } = {}) {
    if (!allowed || !car) return { ok: false, reason: 'disallowed' }
    if (car.air) return { ok: false, reason: 'airborne' }
    const speed = car.speed ?? hypot(car.vx ?? 0, car.vz ?? 0)
    if (speed < SHUNT_MIN_SPEED) return { ok: false, reason: 'slow' }
    if (cooldown > 0) return { ok: false, reason: 'cooldown', cooldown }
    if ((car.tank ?? 0) < SHUNT_COST) return { ok: false, reason: 'no-boost' }

    const mode = dir < -0.15 ? 'left' : dir > 0.15 ? 'right' : 'forward'
    const h = car.h ?? 0
    const fx = sin(h), fz = -cos(h)
    const rx = cos(h), rz = sin(h)

    let dvx = 0, dvz = 0
    if (mode === 'left') { dvx = -rx * SHUNT_LATERAL_DV; dvz = -rz * SHUNT_LATERAL_DV }
    else if (mode === 'right') { dvx = rx * SHUNT_LATERAL_DV; dvz = rz * SHUNT_LATERAL_DV }
    else { dvx = fx * SHUNT_FORWARD_DV; dvz = fz * SHUNT_FORWARD_DV }

    // Counter-Shunt Parry against active KSS PIT or Box plays (plays.js)
    const activePlay = plays?.now ?? null
    const parryable = activePlay && (activePlay.kind === 'pit' || activePlay.kind === 'box') && activePlay.phase === 'on'
    const parryUnit = parryable ? findParryUnit(car, mode, units) : null
    const parry = Boolean(parryable)
    const parryCooldownCut = parry ? 0.5 : 0
    const parryBoost = parry ? 0.28 : 0
    const parrySpin = parry ? (mode === 'left' ? -4.8 : mode === 'right' ? 4.8 : 4.2) : 0

    activeLeft = SHUNT_DURATION
    braceLeft = SHUNT_BRACE_SEC
    cooldown = SHUNT_COOLDOWN * (1 - parryCooldownCut)
    lastDir = mode

    const label = parry
      ? (activePlay.kind === 'pit' ? 'PIT COUNTER!' : 'BOX BREAK!')
      : (mode === 'forward' ? 'RAM SHUNT!' : 'SIDE SHUNT!')

    return {
      ok: true,
      reason: null,
      dir: mode,
      dvx,
      dvz,
      tankCost: SHUNT_COST,
      parry,
      parryPlay: parry ? activePlay.kind : null,
      parryUnit,
      parrySpin,
      parryBoost,
      parryCooldownCut,
      label,
    }
  }

  function noteContact(unitId, detail = {}) {
    if (unitId === undefined || unitId === null) return
    const now = detail.now ?? clock
    const prev = contacts.get(unitId)
    contacts.set(unitId, {
      at: now,
      byShunt: detail.byShunt ?? activeLeft > 0,
      side: detail.side ?? lastDir,
      speed: detail.speed ?? 0,
      rearQuarter: Boolean(detail.rearQuarter),
      spinRate: detail.spinRate ?? 0,
      deck: detail.deck ?? prev?.deck ?? 0,
      envKind: prev && now - prev.envAt <= ATTR_WINDOW ? prev.envKind : null,
      envAt: prev && now - prev.envAt <= ATTR_WINDOW ? prev.envAt : -Infinity,
    })
  }

  function noteUnitEnvHit(unitId, detail = {}) {
    if (unitId === undefined || unitId === null) return
    const now = detail.now ?? clock
    const rec = contacts.get(unitId)
    if (!rec || now - rec.at > ATTR_WINDOW) return
    const kind = detail.kind ?? 'wall'
    // Preserve higher-priority environment hits (flyover > drop > traffic > wall)
    const rank = { wall: 1, traffic: 2, drop: 3, flyover: 4 }
    if (!rec.envKind || (rank[kind] ?? 0) >= (rank[rec.envKind] ?? 0)) {
      rec.envKind = kind
      rec.envAt = now
    }
    if (detail.deck !== undefined && detail.deck < rec.deck) {
      rec.envKind = 'flyover'
      rec.envAt = now
    }
  }

  function classifyWreck(unitId, { baseBounty = 500, unitDeck = null, dropped = false, now = clock } = {}) {
    const rec = contacts.get(unitId)
    contacts.delete(unitId)

    const fresh = rec && now - rec.at <= ATTR_WINDOW
    const envFresh = fresh && rec.envKind && now - rec.envAt <= ATTR_WINDOW
    const fellFromDeck = fresh && unitDeck !== null && rec.deck > 0 && unitDeck < rec.deck

    let sig = SIGNATURES.standard
    if (fellFromDeck || (envFresh && rec.envKind === 'flyover')) sig = SIGNATURES.flyover
    else if (dropped || (envFresh && rec.envKind === 'drop')) sig = SIGNATURES.drop
    else if (envFresh && rec.envKind === 'traffic') sig = SIGNATURES.traffic
    else if (envFresh && rec.envKind === 'wall') sig = SIGNATURES.wall
    else if (fresh && (rec.rearQuarter || abs(rec.spinRate) >= 2.6)) sig = SIGNATURES.pit
    else if (fresh && rec.byShunt) sig = SIGNATURES.shunt

    const totalBounty = round(baseBounty * sig.mult)
    const bonusCash = max(0, totalBounty - round(baseBounty))

    return {
      signature: sig.key,
      label: sig.label,
      mult: sig.mult,
      bonusCash,
      totalBounty,
      boostAdd: sig.boostAdd,
      slowmo: sig.slowmo,
      attributed: Boolean(fresh || dropped),
    }
  }

  return {
    trigger,
    step,
    braceFactor: () => (braceLeft > 0 ? 1 - SHUNT_BRACE_CUT : 1),
    impulseScale: () => (activeLeft > 0 ? SHUNT_IMPULSE_MULT : 1),
    noteContact,
    noteUnitEnvHit,
    classifyWreck,
    reset,
    get state() {
      return {
        active: activeLeft > 0,
        activeLeft,
        braced: braceLeft > 0,
        braceLeft,
        cooldown,
        cooldownFrac: clamp(cooldown / SHUNT_COOLDOWN, 0, 1),
        dir: lastDir,
      }
    },
  }
}
