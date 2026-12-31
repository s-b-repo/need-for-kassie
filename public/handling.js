// The driven car: how it accelerates, steers, slides, hits things and follows the ground.
// Used for the player, for pursuit units and for mission cars (roam.js re-exports everything here).
// Game space: x east, z south, y up, metres. Heading 0 faces north and grows clockwise:
// forward = (sin h, −cos h), right = (cos h, sin h).
//
// The planar model is a single-track ("bicycle") car. All forces are per unit mass, so they are
// accelerations in m/s². Each axle has a slip angle and a saturating tyre curve, the two share a
// friction circle with braking and drive, and braking or accelerating moves load between the axles.
// The engine drives through a six-speed automatic. Below walking pace the car is steered kinematically,
// because slip angles mean nothing at rest.
const { sin, cos, atan, atan2, abs, min, max, hypot, sign, exp, sqrt, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

// ---- tuning -----------------------------------------------------------------------------------
const G = 9.81
const STEP = 1 / 240 // longest internal step. A 1/60 s frame is four of them, 1/20 s is twelve.
// Tyres. Side force peaks at a slip angle of PEAK_F or PEAK_R radians and falls to 85 % when fully
// sideways. The front axle needs more angle for the same force (steering and suspension give), and the
// rear has a little more grip: together they make the car want to run straight and push at the limit.
const PEAK_F = 0.15, PEAK_R = 0.105, CURVE = 1.35, STIFF = Math.tan(PI / (2 * CURVE))
const tyre = (x) => sin(CURVE * atan(STIFF * x)) // x = slip angle / peak slip angle
const MU_SIDE = 1, MU_LONG = 1.1 // friction at spec grip 1 on dry tarmac
const GRIP_F = 0.97, GRIP_R = 1.03
const BRAKES = 0.9 // share of that the brakes reach before the anti-lock steps in
const MU_LOCKED = 0.8 // a locked, sliding wheel
const LOAD_FADE = 0.12 // grip lost per doubling of an axle's load
const SPIN_SIDE = 0.25 // side grip left on a wheel that is spinning or at the braking limit
// Chassis. Front share of weight and of drive torque; a spec may override the latter with `drive`.
const NOSE = 0.52, DRIVE_FRONT = 0.45, YAW_INERTIA = 0.95
// Engine and gearbox, sized from the spec: launch thrust is LAUNCH × acc, peak power is
// POWER × launch thrust × top speed, and top speed is reached at REV_TOP of the rev range in top gear.
const GEARS = 6, SPREAD = 4.2, RATIO = SPREAD ** (1 / (GEARS - 1))
const LAUNCH = 1.14, POWER = 0.5, REV_TOP = 0.88, IDLE = 0.12, STALL = 0.4
const torque = (r) => 1 - ((r - 0.58) / 0.75) ** 2 // share of peak torque at rev fraction r
const PEAK = 0.8609 * torque(0.8609) // the most r × torque(r) gets
const CUT = 0.1, HOLD = 0.35 // seconds without drive on an upshift, and before the next shift
const ROLL = 0.22 // rolling resistance, m/s²
// Body lean, for the visual: radians per m/s², natural frequency and damping.
const PITCH = 0.0042, LEAN = 0.0065, SPRING = 10, DAMP = 0.5
// Driver aids at env.assist = 1.
const AID = {
  window: 1.3, // most front slip, in peak slips, that steering may ask for
  brakeF: 0.8, brakeR: 0.4, // share of an axle's grip the brakes may take while it corners at its limit
  traction: 0.45, // the same for drive
  ease: 0.75, // share of the throttle let off when the wheel asks for more than the front tyres can turn
  catch: 0.9, // countersteer per radian of rear slip beyond its peak
  calm: 3, // yaw damping, 1/s, while the rear slides
  hold: 25, // yaw pull, 1/s², per radian of rear slip beyond its peak
  spin: 6, // pull, 1/s, on yaw faster than the tyres can bend the path
}
const DRIFT_BITE = 0.8 // drift mode lets the engine push a sliding axle this far
const CALM = 12.5 // m/s² off the line: up to here the aids ease the throttle by AID.ease, above it by more
// Street cornering at env.corner = 1 (the open world, for every car in it), scaled by the aids: raw stays raw.
const CORNER = {
  side: 0.5, // extra side grip; braking and drive keep their own
  brakeF: 0.5, brakeR: 0.3, // what AID.brakeF and brakeR become, so a braking car still turns
  ease: 0.45, // and AID.ease
  pull: 1, // handbrake: how hard the path is bent after the nose, as a share of tyre grip
  angle: 0.6, // handbrake: the slide angle held at speed, radians, instead of spinning round
  hold: 14, calm: 5, // the yaw pull, 1/s², and damping, 1/s, that hold it
}

// ---- the driven car ---------------------------------------------------------------------------
const SUP = {}, SLOPE_SUP = {}
// What drive() adds to a car. gear: −1 reverse, 0 engine dead, 1…6. rpm: 0…1 of the rev range.
// pitch and roll in radians, pitch > 0 nose up, roll > 0 right side up. slip: 0 gripping … 1 sliding.
// ax, ay: acceleration along the car and to its right, m/s². spool: 0…1 of a turbo's pressure, if the car has one.
// shift, lt, pv, rv are internal.
const MOTION = { gear: 1, rpm: IDLE, pitch: 0, roll: 0, slip: 0, ax: 0, ay: 0, shift: 0, lt: 0, pv: 0, rv: 0, spool: 0 }
export const makeCar = (x = 0, z = 0, h = 0) => ({
  x, z, h, vx: 0, vz: 0, w: 0, steer: 0, speed: 0, slide: 0, tank: 1, fire: false, damage: 0, impact: 0,
  off: 0, wet: false, brake: false, handbrake: false, nx: 0, nz: 0, odo: 0, air: 0, flat: 0,
  y: NaN, vy: 0, deck: 0, landed: 0, wall: null, through: 0, ...MOTION,
})
export const street = (s, tune = null) => {
  // Sprint specs are tuned for a closed course. Streets get a calmer, heavier car. Everything else in the
  // spec (armour, glass, casing: model.js protection) goes through unchanged.
  const out = {
    ...s, top: s.top * 0.86, acc: s.acc * 0.62, grip: s.grip, power: s.power * 0.8, duration: s.duration,
  }
  return tune ? applyTune(out, tune) : out
}
// Apply continuous fine-tuning sliders (tunes.js SLIDERS), Shaya Shaya overboost flash, and specialist Stage-3+
// perks onto a street spec. Neutral defaults produce zero change so existing specs stay bit-exact.
export function applyTune(s, tune) {
  if (!tune || typeof tune !== 'object') return s
  const raw = tune.sliders && typeof tune.sliders === 'object' ? tune.sliders : tune
  const fd = clamp(Number.isFinite(+raw.finalDrive) ? +raw.finalDrive : 0, -15, 15)
  const bb = clamp(Number.isFinite(+raw.brakeBias) ? +raw.brakeBias : 55, 40, 70)
  const rs = clamp(Number.isFinite(+raw.rideStiff) ? +raw.rideStiff : 50, 0, 100)
  const dl = clamp(Number.isFinite(+raw.diffLock) ? +raw.diffLock : 50, 0, 100)
  const bt = clamp(Number.isFinite(+raw.boostTrim) ? +raw.boostTrim : 0, -10, 15)
  const tp = clamp(Number.isFinite(+raw.tyrePressure) ? +raw.tyrePressure : 34, 26, 42)
  const overboost = !!(tune.overboost || raw.overboost)
  const perk = typeof tune.perk === 'string' ? tune.perk : (typeof raw.perk === 'string' ? raw.perk : '')
  const hasSlider = fd !== 0 || bb !== 55 || rs !== 50 || dl !== 50 || bt !== 0 || tp !== 34
  if (!hasSlider && !overboost && !perk) return s
  const out = { ...s }
  // Final drive: -15% shorter gears (quicker pull, lower top) to +15% taller gears (higher top, slower pull).
  if (fd !== 0) {
    const k = 1 + fd * 0.007
    out.top *= k
    out.geared = (out.geared ?? 1) * k
  }
  // Brake bias: 40%..70% front (55% neutral). Stored on spec for drive() axle split & optimal load transfer.
  if (bb !== 55) {
    const bias = (bb - 55) / 15 // -1 rear .. +1 front
    out.brakeBias = bias
    // Balanced forward shift around 58..63% improves straight stopping slightly; extreme rear loses straight stop for turn-in.
    const opt = 1 - ((bb - 60) / 25) ** 2 * 0.05 + 0.015
    const neutralOpt = 1 - ((55 - 60) / 25) ** 2 * 0.05 + 0.015
    out.brakes = (out.brakes ?? 1) * (opt / neutralOpt)
  }
  // Ride stiffness: 0% soft (verge compliance, softer roll) to 100% stiff (tarmac grip, taut body).
  if (rs !== 50) {
    const st = (rs - 50) / 50 // -1..+1
    out.rideStiff = st
    out.grip *= 1 + st * (st > 0 ? 0.045 : 0.03)
    if (st < 0) out.sure = min(1, max(out.sure ?? 0, -st * 0.38))
  }
  // Diff lock: 0% open (easier turn-in) to 100% locked (harder corner-exit drive).
  if (dl !== 50) {
    const d = (dl - 50) / 50 // -1..+1
    out.bite = clamp((out.bite ?? AID.traction) + d * (d > 0 ? 0.14 : 0.10), 0.25, 0.72)
    if (out.couple !== undefined || d !== 0) {
      const baseC = out.couple ?? 1
      out.couple = clamp(d > 0 ? baseC + (1 - baseC) * d * 0.6 : baseC * (1 + d * 0.35), 0.2, 1)
    }
  }
  // Boost trim: -10% cooler/longer to +15% hotter/harder power & turbo push.
  if (bt !== 0) {
    out.acc *= 1 + bt * 0.0055
    out.power *= 1 + bt * 0.012
    out.duration *= clamp(1 - bt * 0.008, 0.78, 1.15)
    if (out.turbo) out.turbo = max(0, out.turbo * (1 + bt * 0.015))
    out.heatRate = clamp(1 + (bt > 0 ? bt * 0.05 : bt * 0.015), 0.8, 2)
  }
  // Tyre pressure: 26 PSI low (bigger contact patch, more grip, slightly more drag) to 42 PSI high (less drag, slightly less grip).
  if (tp !== 34) {
    const p = (tp - 34) / 8 // -1..+1
    out.tyrePressure = p
    out.grip *= 1 - p * 0.045
    out.top *= 1 + p * 0.014
  }
  // Shaya Shaya Overboost Flash: +8% power/pull at higher wear & heat.
  if (overboost) {
    out.acc *= 1.08
    out.top *= 1.035
    out.power *= 1.08
    out.heatRate = (out.heatRate ?? 1) * 1.6
  }
  // Specialist Workshop Stage-3+ exclusive perks.
  if (perk === 'maseko-blueprint') out.top *= 1.03
  else if (perk === 'fairland-dogbox') out.acc *= 1.04
  else if (perk === 'marlboro-carbon') out.brakes = (out.brakes ?? 1) * 1.06
  else if (perk === 'zone6-angle') out.bite = min(0.75, (out.bite ?? AID.traction) + 0.08)
  else if (perk === 'mamelodi-antilag') {
    if (out.turbo) { out.turbo *= 1.05; out.lag = max(0.12, (out.lag ?? 0.4) * 0.7) }
    else out.power *= 1.05
  } else if (perk === 'crown-gusset') {
    out.armour = min(0.75, (out.armour ?? 0) + 0.08)
    out.sure = min(1, max(out.sure ?? 0, 0.25))
  }
  return out
}
const BODY = { length: 4.3, width: 1.8, wheelbase: 2.6 }
// input: { gas 0..1, brake 0..1, dir −1..1 (analog), hand, boost }.
// env: { dt, grip (weather: 1 dry), assist (0 raw … 1 keyboard aids, the default), corner (0 the plain
// tyres, the default … 1 street cornering) }.
// On a drag strip (drag.js) the car has two more: c.cut, the share of the drive that does not reach the road, and
// c.box, for gears changed by hand: 0 holds the gear, 1 takes the next one, 2 does so without a gap in the drive.
// Without them it is an automatic.
// body: { length, width, wheelbase, height }. spec: { top m/s, acc m/s², grip, power, duration }, and what a garage can
// change besides (model.js spec), each of which may be missing:
//   drive   the front axle's share of the pull (0 rear-wheel drive, 1 front-wheel drive)
//   couple  the share of what one axle cannot put down that the other one gets instead (1: all of it)
//   geared  the top speed its gears were cut for, as a share of what the engine was built for (below 1: short gears,
//           which pull harder and run out sooner)           turbo, lag  more pull at full pressure, and the seconds it takes
//   brakes  how much harder it stops                        bite        the share of an axle's grip left for the engine
//   sure    0 to 1: how much of what the verge costs is spared          while it corners at its limit
// The brake pedal reverses a car that is standing, and the throttle stops one that is rolling back.
export function drive(c, k, s, env, city, body = BODY) {
  const dt = env.dt
  if (c.gear === undefined) Object.assign(c, MOTION)
  let fx = sin(c.h), fz = -cos(c.h)
  const vf = c.vx * fx + c.vz * fz
  if (city && Number.isNaN(c.y)) {
    const g = city.terrain?.height(c.x, c.z) ?? 0
    c.y = city.surface(c.x, c.z, g, SUP).y
  }
  const y = city ? c.y : undefined
  c.off = city ? city.offRoad(c.x, c.z, y) : 0
  c.wet = city ? c.deck < 0.5 && !c.air && city.inWater(c.x, c.z) : false
  // Rubble where a building came down drags like rough ground.
  if (city?.down.size && c.deck < 0.5 && city.inBuilding(c.x, c.z, true)) c.off = max(c.off, 3)
  // c.sure, 0 to 1: how much of what the verge costs a driver who has learnt it (ladder.js) is spared.
  const sure = c.off > 0.5 ? max(c.sure ?? 0, s.sure ?? 0) : 0
  const surface = c.wet ? 0.5 : c.off > 0.5 ? 0.72 + 0.28 * sure : 1
  const hurt = 1 - 0.45 * clamp(c.damage, 0, 1)
  // Shredded tyres from a spike strip: half the grip, half the top speed and no boost until they are done.
  const flat = c.flat > 0
  if (flat) c.flat = max(0, c.flat - dt)
  const mu = max(0.2, s.grip * (env.grip ?? 1) * surface * (flat ? 0.5 : 1))
  const driftMode = !!env.drift
  const steerRate = clamp(env.steerRate ?? 1, 0.5, 2)
  const aid = clamp(env.assist ?? 1, 0, 1) * (driftMode ? 0.55 : 1)
  const arcade = clamp(env.corner ?? 0, 0, 1) * aid, muSide = MU_SIDE * (1 + CORNER.side * arcade)
  const brakeF = AID.brakeF + (CORNER.brakeF - AID.brakeF) * arcade, brakeR = AID.brakeR + (CORNER.brakeR - AID.brakeR) * arcade
  const stiffBody = s.rideStiff ?? 0
  const lean = (LEAN / (1 + CORNER.side * arcade)) * (1 - stiffBody * 0.35) // stiffer springs for the harder cornering
  const pitchGain = PITCH * (1 - stiffBody * 0.3)
  const rollDrag = ROLL * (1 - (s.tyrePressure ?? 0) * 0.3)
  const brakeBias = s.brakeBias ?? 0
  let letOff = AID.ease + (CORNER.ease - AID.ease) * arcade
  const dead = c.damage >= 1
  const gas = dead ? 0 : clamp(+k.gas || 0, 0, 1), pedal = clamp(+k.brake || 0, 0, 1)
  const want = clamp(+k.dir || 0, -1, 1), hand = !!k.hand
  c.fire = !!k.boost && c.tank > 0 && vf > 5 && gas > 0 && !pedal && !flat
  c.tank = clamp(c.tank + dt * (c.fire ? -1 / s.duration : k.boost ? 0 : 0.05), 0, 1)
  // The speed the car is held to: damage, rough ground, water and flat tyres all lower it.
  const top = (s.top + (c.fire ? s.power : 0)) * hurt * (c.off > 0.5 ? 0.55 + 0.45 * sure : 1) * (c.wet ? 0.25 : 1) * (flat ? 0.5 : 1)
  const drag = (c.off > 0.5 ? 2.2 * (1 - sure) : 0) + (c.wet ? 9 : 0)
  // Hills: gravity along the slope being climbed or descended.
  const slope = abs(vf) > 1.5 && !c.air ? G * clamp(c.vy / vf, -0.3, 0.3) : 0
  const flying = c.air > 0.05

  const front = clamp(s.drive ?? DRIVE_FRONT, 0, 1), couple = clamp(s.couple ?? 1, 0, 1), bite = max(s.bite ?? AID.traction, driftMode ? DRIFT_BITE : 0), brakes = s.brakes ?? 1

  // Engine and gearbox for this spec. Drag is sized so that full throttle in top gear settles at s.top. Short gears
  // (geared below 1) turn the same engine into more pull, long ones into less: the drag stays the body's own, but never
  // so much that the car could not reach the speed its gears are cut for.
  const geared = s.geared ?? 1, rated = s.top / geared, launch = (LAUNCH * s.acc) / geared, pull = (POWER * launch * rated) / PEAK
  // The stronger the engine, the more of it the aids take away from a driver who holds full lock on full throttle:
  // a tuned car then goes round the same corner as the one it was.
  const strong = launch * (1 + (s.turbo ?? 0)) * (1 + 2 * (bite - AID.traction))
  if (strong > CALM) letOff = 1 - (1 - letOff) * (CALM / strong) ** 2
  const last = s.top / REV_TOP, first = last / SPREAD
  const force = pull * torque(REV_TOP), sized = max(0, force / last - ROLL) / (s.top * s.top)
  const air = geared === 1 ? sized : min(sized, max(0, (force * geared * REV_TOP) / rated - ROLL) / (rated * rated))
  // Chassis: axle distances from the centre of mass, its height, and the weight on each axle at rest.
  const L = body.wheelbase, a = L * (1 - NOSE), b = L * NOSE
  const tall = clamp(0.2 + 0.2 * (body.height ?? 1.5), 0.45, 0.68) / L
  const restF = G * NOSE, restR = G * (1 - NOSE), inertia = YAW_INERTIA * a * b

  const n = max(1, Math.ceil(dt / STEP - 1e-9)), h = dt / n
  const settle = 1 - exp(-h / 0.09), ease = 1 - exp(-h * 14)
  let sumX = 0, sumY = 0
  for (let i = 0; i < n; i++) {
    const sh = sin(c.h), ch = cos(c.h)
    // Speed along the car, speed to its right, and over the ground.
    const u = c.vx * sh - c.vz * ch, v = c.vx * ch + c.vz * sh, sp = hypot(u, v)
    // How far the tyre model is trusted: not at all at rest, fully from a few m/s. A car travelling
    // backwards stays kinematic over the whole speed range of reverse gear, so backing out of a corner
    // does not turn into a spin.
    const back = clamp((-u - abs(v)) / 2, 0, 1)
    const real = flying ? 0 : smooth(1, 4, sp) * (1 - back) + smooth(12, 18, sp) * back
    const help = aid * real

    // ---- pedals and gearbox ----
    const backing = !dead && pedal > 0 && u <= 0.8
    let thrust = 0, stop = 0, hold = 0
    if (dead) c.gear = 0
    else if (backing || u < -0.5) c.gear = -1
    else if (c.gear < 1) c.gear = 1
    c.shift = max(0, c.shift - h)
    let revs = dead ? 0 : IDLE
    if (c.gear > 0) {
      // Shift points move up the rev range with the throttle, and braking drops gears early.
      const up = pedal > 0 ? 0.97 : 0.5 + 0.47 * gas, down = pedal > 0 ? 0.62 : 0.3 + 0.48 * gas
      let top1 = last / RATIO ** (GEARS - c.gear)
      // A car handed a speed (a spawn, a shove) takes the gear that fits at once.
      while (c.gear < GEARS && u > top1 * 1.05) { c.gear++; top1 *= RATIO }
      if (c.box !== undefined) {
        if (c.box > 0 && i === 0 && c.gear < GEARS) { c.gear++; top1 *= RATIO; c.shift = c.box > 1 ? HOLD - CUT : HOLD }
      } else if (c.shift <= 0) {
        if (c.gear < GEARS && u / top1 > up) { c.gear++; top1 *= RATIO; c.shift = HOLD }
        else if (c.gear > 1 && (u * RATIO) / top1 < down) {
          do { c.gear--; top1 /= RATIO } while (c.gear > 1 && (u * RATIO) / top1 < down)
          c.shift = HOLD - CUT
        }
      }
      const r = max(0, u) / top1
      // Pulling away, the converter lets the engine rev ahead of the wheels.
      revs = max(r, c.gear === 1 ? IDLE + (STALL - IDLE) * gas : IDLE)
      if (pedal > 0) stop = pedal
      else if (gas > 0) {
        thrust = min(launch, (pull * torque(min(revs, 1))) / top1) * gas * hurt
        thrust *= clamp((1.03 - r) / 0.03, 0, 1) * clamp(1 - (u - top) / (0.03 * top + 0.5), 0, 1)
        if (c.shift > HOLD - CUT) thrust *= 0.1
        if (c.cut) thrust *= 1 - c.cut
        if (s.turbo) thrust *= 1 + s.turbo * c.spool
      } else hold = (0.3 + r) * 1.6 * sqrt(first / top1) * clamp(u / 2, 0, 1) // engine braking
    } else if (c.gear < 0) {
      revs = max(IDLE, abs(u) / first)
      if (backing) thrust = -7 * pedal * clamp((u + 11.5) / 1.5, 0, 1)
      else if (gas > 0) stop = gas
      else hold = 1.2 * clamp(-u / 2, 0, 1)
    } else stop = pedal
    // A turbo builds its pressure while the engine pulls, and loses it in a third of the time.
    if (s.turbo) { const blow = thrust > 0 && revs > 0.35 ? gas : 0; c.spool += (blow - c.spool) * (1 - exp(-h / (blow > c.spool ? s.lag : s.lag / 3))) }
    c.rpm = clamp(c.rpm + (revs - c.rpm) * ease, 0, 1)
    let boost = c.fire && !flying ? 9 * clamp((top - u) / 2, 0, 1) : 0

    // ---- steering ----
    const quick = (abs(want) > abs(c.steer) ? 10 / (1 + abs(u) / 60) : 11) * steerRate
    c.steer += (want - c.steer) * (1 - exp(-h * (20 * steerRate + (quick - 20 * steerRate) * aid)))
    const lock = (driftMode ? 0.68 : 0.6) / (1 + (abs(u) / 26) ** 1.6)
    let turn = c.steer * lock
    const rearSlip = atan2(v - b * c.w, abs(u))
    if (help > 0 && u > 0) {
      // Keep the front tyres near their best slip angle instead of scrubbing past it.
      const going = atan2(v + a * c.w, u), most = AID.window * PEAK_F
      const asked = turn
      turn += help * (clamp(turn, going - most, going + most) - turn)
      // Full lock on full throttle (two keys held) would push the car wide: the aids lift off for the driver
      // until the front bites. Not in drift mode or on the handbrake, which are for sliding.
      if (!driftMode && !hand) {
        const wide = clamp((abs(asked) - abs(turn)) / 0.05, 0, 1) * help
        if (thrust > 0) thrust *= 1 - letOff * wide
        boost *= 1 - wide
      }
      // When the rear steps out, steer into the slide. The handbrake asks for the slide, so not then.
      const out = sign(rearSlip) * max(0, abs(rearSlip) - 1.2 * PEAK_R)
      turn = clamp(turn + (hand ? 0 : help * AID.catch * out), -0.6, 0.6)
    }

    // ---- forces ----
    let ax = 0, ay = 0, spinning = 0, grip = 0 // spinning: drive or braking past the limit. grip: slip angle over its peak.
    // Yaw and side speed of a car rolling without slip, used at low speed. Grip still caps the turn.
    const firm = muSide * mu * G, tight = firm / max(abs(u), 4)
    const yawK = clamp((u * Math.tan(turn)) / L, -tight, tight)
    let yaw = (yawK - c.w) * 10
    if (!flying) {
      const sd = sin(turn), cd = cos(turn)
      // Load on each axle: braking moves it forward, power moves it back.
      const moved = clamp(c.lt * tall, 0.6 - restR, restF - 0.6)
      const loadF = restF - moved, loadR = restR + moved
      const muF = GRIP_F * mu * (1 - LOAD_FADE * (loadF / restF - 1)), muR = GRIP_R * mu * (1 - LOAD_FADE * (loadR / restR - 1))
      const grab = stop > 0 ? MU_LONG * brakes : MU_LONG, capF = grab * muF * loadF, capR = grab * muR * loadR
      // Front wheel: speed along it and across it.
      const sideF = v + a * c.w, alongF = u * cd + sideF * sd, acrossF = sideF * cd - u * sd
      const sideR = v - b * c.w
      const angleF = atan2(acrossF, abs(alongF))
      const slipF = tyre(angleF / PEAK_F), slipR = tyre(rearSlip / PEAK_R)
      // Drive goes to the axles in the spec's shares. What one cannot put down goes to the other, as far as the
      // differential lets it. The handbrake holds the rear, so only the front share gets through.
      let driveF = thrust * front, driveR = hand ? 0 : thrust - driveF
      if (!hand && couple > 0) {
        if (abs(driveF) > capF) { driveR += (driveF - sign(driveF) * capF) * couple; driveF = sign(driveF) * capF }
        else if (abs(driveR) > capR) { driveF += (driveR - sign(driveR) * capR) * couple; driveR = sign(driveR) * capR }
      }
      // Brakes and engine braking act against each wheel's rolling. The brakes share by axle load, shifted by brakeBias.
      const rollF = clamp(alongF / 0.3, -1, 1), rollR = clamp(u / 0.3, -1, 1)
      const askF = driveF - rollF * (stop * BRAKES * (1 + brakeBias * 0.18) * capF + hold * front)
      const askR = driveR - rollR * (stop * BRAKES * (1 - brakeBias * 0.18) * capR + hold * (1 - front))
      // The friction circle. With aids, drive and braking give way to a tyre that is cornering hard;
      // raw, they take what they ask for and the tyre keeps only what is left for side force.
      const mostF = 1 - help * (1 - (askF * alongF > 0 ? bite : brakeF)) * slipF * slipF
      const mostR = 1 - help * (1 - (askR * u > 0 ? bite : brakeR)) * slipR * slipR
      // Raw, a wheel asked for more than it has spins or locks and holds a little less than its best.
      const overF = abs(askF) / capF, overR = abs(askR) / capR, past = 0.9 + 0.1 * aid
      const useF = clamp(askF / capF, -mostF, mostF) * (overF > 1 ? past : 1)
      const useR = clamp(askR / capR, -mostR, mostR) * (overR > 1 ? past : 1)
      spinning = (max(overF, overR, 1) - 1) * (1 - 0.6 * aid)
      const pushF = useF * capF, pushR = useR * capR
      // Side forces fade out with the tyre model at low speed.
      const acrossPushF = -real * muSide * muF * loadF * slipF * sqrt(max(1 - useF * useF, SPIN_SIDE * SPIN_SIDE))
      let sidePushR = -real * muSide * muR * loadR * slipR * sqrt(max(1 - useR * useR, SPIN_SIDE * SPIN_SIDE))
      let alongR = pushR
      if (hand) {
        // Locked rear wheels drag straight against the way they slide, so they hardly resist turning.
        const run = max(hypot(u, sideR), 0.6), scrub = MU_LOCKED * muR * loadR
        alongR = (-scrub * u) / run
        sidePushR = (-real * scrub * sideR) / run
        if (sp < 1) alongR -= 6 * clamp(u / 0.3, -1, 1) // and hold a standing car
      }
      const sideForceF = real * pushF * sd + acrossPushF * cd
      ax = pushF * cd - acrossPushF * sd + alongR
      const tyresY = sideForceF + sidePushR
      // Blend to the rolling car at low speed.
      ay = tyresY + (1 - real) * (clamp((b * yawK - v) * 10, -firm, firm) + u * c.w)
      let yawT = (a * sideForceF - b * sidePushR) / inertia
      if (help > 0 && !hand) {
        // Stability help: damp the yaw while the rear slides, and hold it near the rate the grip can follow.
        const most = (1.15 * firm) / max(abs(u), 6)
        yawT -= help * AID.calm * c.w * clamp((abs(rearSlip) - 1.2 * PEAK_R) / PEAK_R, 0, 1)
        yawT += help * AID.hold * sign(rearSlip) * clamp(abs(rearSlip) - PEAK_R, 0, 0.2)
        if (abs(c.w) > most) yawT -= help * AID.spin * (c.w - sign(c.w) * most)
      }
      if (hand && arcade > 0 && u > 0 && sp > 1) {
        // Handbrake turn: the path follows the nose (a push square to the travel, so it costs no speed),
        // and at speed the slide is held at an angle. Slowly, the car still swings right round.
        const skew = atan2(v, u), push = -arcade * real * CORNER.pull * mu * G * clamp(skew / 0.35, -1, 1)
        ax -= (push * v) / sp
        ay += (push * u) / sp
        const over = max(0, abs(skew) - CORNER.angle), keep = arcade * real * smooth(9, 16, sp)
        yawT += keep * (CORNER.hold * sign(skew) * over - CORNER.calm * c.w * clamp(over / 0.15, 0, 1))
      }
      yaw = yawT + (1 - real) * yaw
      grip = max(abs(rearSlip) / PEAK_R, abs(angleF) / PEAK_F)
      if (hand && sp > 2) spinning = 1
    } else yaw = 0
    ax += boost - slope
    // Resistances can stop the car but never push it the other way.
    const resist = air * u * u + (flying ? 0 : rollDrag + drag + (u > top ? min(8, 3 * (u - top)) : 0))
    let u1 = u + ax * h
    if (!thrust && !boost && u * u1 < 0) u1 = 0
    u1 -= sign(u1) * min(abs(u1), resist * h)
    const v1 = v + ay * h
    // Forces act along the axes the car had during this step; the heading then turns under it.
    c.w += yaw * h
    c.vx = sh * u1 + ch * v1
    c.vz = -ch * u1 + sh * v1
    c.h = wrap(c.h + c.w * h)
    c.x += c.vx * h
    c.z += c.vz * h
    const gx = (u1 - u) / h
    sumX += gx
    sumY += ay
    c.lt += (gx - c.lt) * settle
    // Sprung body: dives under braking, squats under power, leans out of a turn.
    c.pv += (SPRING * SPRING * (pitchGain * gx - c.pitch) - 2 * DAMP * SPRING * c.pv) * h
    c.pitch += c.pv * h
    c.rv += (SPRING * SPRING * (lean * ay - c.roll) - 2 * DAMP * SPRING * c.rv) * h
    c.roll = clamp(c.roll + c.rv * h, -0.115, 0.115) // the bump stops
    const loose = flying ? 0 : real * max(clamp((grip - 1) / 1.5, 0, 1), clamp(spinning / 0.3, 0, 1)) * clamp(sp / 3, 0, 1)
    c.slip += (loose - c.slip) * ease
  }
  c.ax = sumX / n
  c.ay = sumY / n
  c.slide = abs(c.vx * cos(c.h) + c.vz * sin(c.h))
  // At rest with the pedals up, stay there.
  if (!gas && !pedal && hypot(c.vx, c.vz) < 0.05) {
    c.vx = c.vz = 0
    if (abs(c.w) < 0.02) c.w = 0
  }
  if (c.slip < 1e-4) c.slip = 0
  if (abs(c.pitch) + abs(c.pv) < 1e-6) c.pitch = c.pv = 0
  if (abs(c.roll) + abs(c.rv) < 1e-6) c.roll = c.rv = 0
  if (abs(c.lt) < 1e-6) c.lt = 0
  c.impact = 0
  c.landed = 0
  c.wall = null
  if (city) {
    // Three circles along the body stand in for its outline.
    const r = body.width / 2 + 0.05, reach = body.length / 2 - r
    fx = sin(c.h); fz = -cos(c.h)
    for (const o of [reach, 0, -reach]) {
      const probe = { x: c.x + fx * o, z: c.z + fz * o, y: c.y, vx: c.vx, vz: c.vz }
      const hit = city.collide(probe, r)
      if (probe.x !== c.x + fx * o || probe.z !== c.z + fz * o) {
        c.x = probe.x - fx * o
        c.z = probe.z - fz * o
        c.vx = probe.vx
        c.vz = probe.vz
        if (hit > 0.5) {
          // A hit ahead or behind the centre turns the car away from the wall.
          c.w += clamp(((fx * probe.nz - fz * probe.nx) * o * hit) / 28, -2.5, 2.5)
          if (hit >= c.impact) { c.nx = probe.nx; c.nz = probe.nz; c.wall = probe.wall ?? c.wall }
        }
        c.impact = max(c.impact, hit)
      }
    }
    // Height: follow the ground or deck, or fall when it drops away faster than gravity.
    let on = city.surface(c.x, c.z, c.y, SUP)
    c.through = max(0, c.through - dt)
    if (on.e && on.lift > 1.2 && on.margin < 1 && !c.through && !c.air) {
      // The parapet of a raised deck. A hard square hit goes through it.
      const d = hypot(c.x - on.px, c.z - on.pz) || 1, nx = (c.x - on.px) / d, nz = (c.z - on.pz) / d, vn = c.vx * nx + c.vz * nz
      if (vn > 12) {
        const hit = vn * 0.7
        c.through = 1.5
        c.vx -= 0.45 * vn * nx
        c.vz -= 0.45 * vn * nz
        c.w += clamp((fz * nx - fx * nz) * vn * 0.04, -1.2, 1.2)
        if (hit >= c.impact) { c.nx = -nx; c.nz = -nz; c.impact = hit }
      }
      else {
        const push = 1 - on.margin
        c.x -= nx * push
        c.z -= nz * push
        if (vn > 0) {
          c.vx -= 1.2 * vn * nx
          c.vz -= 1.2 * vn * nz
          c.w += clamp((fz * nx - fx * nz) * vn * 0.05, -1.5, 1.5)
          if (vn >= c.impact) { c.nx = -nx; c.nz = -nz; c.impact = vn }
        }
        on = city.surface(c.x, c.z, c.y, SUP)
      }
    }
    // A speed hump or raised table (barriers.js, from OpenStreetMap) lifts the road under a car on plain
    // ground; never on a deck or a roof. Over one the car keeps to the ground only while the ground
    // falls away no faster than gravity, so taken fast the crest throws it up off its wheels.
    const hump = !on.e && !on.roof && city.mapped?.rise ? city.mapped.rise(c.x, c.z, c.h) : 0
    on.y += hump
    const free = c.y + c.vy * dt - 4.905 * dt * dt
    if (on.y >= free - (hump > 0 ? 0.0003 : 0.004)) {
      const run = hypot(c.vx, c.vz), most = 0.4 * run + 0.3
      // Local climb rate of the surface under the wheels, along travel: avoids launching on flat
      // crests, avoids stale ballistic vy injecting slope gravity, and avoids frame-phase landing bugs.
      let slopeVy = 0
      // Out of a pothole the car climbs with the hole's far side: that is no ramp, and must not throw it up.
      if (run > 0.05 && hump >= 0) {
        // Use a 1 m span on terrain/bridge decks so 1 cm segment seams never turn into ski jumps;
        // use 5 cm on speed humps/roundabouts so their crest slope stays crisp.
        const probe = hump > 0 ? 0.05 : 1.0, ax = c.x + (c.vx / run) * probe, az = c.z + (c.vz / run) * probe
        const ahead = city.surface(ax, az, on.y, SLOPE_SUP)
        const ah = hump > 0 && !ahead.e && !ahead.roof && city.mapped?.rise ? city.mapped.rise(ax, az, c.h) : 0
        const dy = ahead.y + ah - on.y
        // More than 20 cm in the metre is a step, unless it is half of that half way: then it is a steep street,
        // and the car must follow it down and not hop.
        const steep = abs(dy) > 0.2 && abs(dy) <= 0.45 && !hump && !!ahead.e === !!on.e && !!ahead.roof === !!on.roof &&
          abs(city.surface(c.x + (c.vx / run) * 0.5, c.z + (c.vz / run) * 0.5, on.y, SLOPE_SUP).y - on.y - dy / 2) < 0.05
        if (steep) slopeVy = clamp(dy, -0.4, 0.4) * run
        else if (abs(dy) <= 0.2 && (!!ahead.e === !!on.e || abs(dy) <= 0.05)) slopeVy = clamp(dy / probe, -0.4, 0.4) * run
      }
      const drop = slopeVy - c.vy
      if (c.air > 0.2 && drop > 4) {
        c.landed = drop
        c.impact = max(c.impact, drop * 0.7)
        if (drop > 6) c.damage = min(1, c.damage + (drop - 6) * 0.03 * (1 - (s.armour ?? 0)))
        // A hard landing scrubs speed.
        const keep = max(0.45, 1 - drop * 0.03)
        c.vx *= keep; c.vz *= keep
      }
      const rise = on.y - c.y
      // A raised kerb or speed hump (hump > 0) imparts its vertical kick when struck at speed; plain
      // terrain and bridge ramps use the local forward slope so flat lips never launch the car.
      const kerbVy = hump > 0 && rise > 0 ? rise / dt : -Infinity
      // A small step up between two decks (where a ramp meets a carriageway a little higher) is ridden over
      // within a metre or so, not in one frame.
      const climb = 0.6 * run * dt + 0.02
      c.y = on.e && !c.air && rise > climb && rise < 0.8 ? c.y + climb : on.y
      // Carry the local slope's climb rate (not the frame-averaged jump over a kerb or lip).
      c.vy = clamp(max(slopeVy, kerbVy), -most, most)
      c.air = 0
      c.deck = on.roof ? on.y - on.ground : on.lift
    } else {
      c.vy -= 9.81 * dt
      c.y = free
      if (c.y - on.y > 0.25) c.air += dt
      c.deck = c.y - on.ground
    }
    // Armour plating (model.js spec) takes its share off every hit.
    if (c.impact > 4) c.damage = min(1, c.damage + (c.impact - 4) * 0.011 * (1 - (s.armour ?? 0)))
  }
  c.speed = hypot(c.vx, c.vz)
  c.odo += c.speed * dt
  c.brake = !!k.brake
  c.handbrake = !!k.hand
  return c
}
// Move a stuck or drowned car to the nearest street, facing along it.
export function recover(c, city) {
  const y = Number.isFinite(c.y) ? c.y : undefined
  const r = (y !== undefined && city.nearestRoad(c.x, c.z, 400, (e) => e.kind < 10, y)) || city.nearestRoad(c.x, c.z, 400, (e) => e.kind < 10)
  if (!r) return false
  Object.assign(c, { x: r.x, z: r.z, y: r.y, h: r.h, vx: 0, vz: 0, vy: 0, w: 0, steer: 0, speed: 0, air: 0, deck: r.lift, through: 0 }, MOTION)
  return true
}
