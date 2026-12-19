// Where a car is hit decides what breaks. car.damage stays the running total that wrecks the car at 1;
// this keeps the parts under it, and what each part does to the driving. Pure logic, no three.js:
// world.js feeds it every blow and hands effects() to handling.js, the HUD and cars3d.js.
//
//   const wear = createDamage()
//   wear.hit({ zone, at, harm, glass, wall, round })  a blow to one face of the car (round: a gunshot through the
//       side glass, which breaks standard or laminated glass whatever the harm; bulletproof glass holds)
//       zone, at   which face and where along it, as impacts.js zoneOf gives them: 'front' | 'rear' |
//                  'left' | 'right'; at −1..1, front and rear from left to right, sides from rear to front
//       harm       the damage the blow added to car.damage (after armour)
//       glass      the car's glass part (model.js protection: 0 standard, 1 laminated, 2 bulletproof)
//       wall       true for a wall, pole, fence or kerb: harm is then scaled by FACE (a door gives way
//                  more than a bumper); a car-to-car hit from impacts.js already shares it by stiffness
//     -> { harm, news }  harm: what to add to car.damage; news: [{ name: 'part-damaged' | 'part-broken', part, label }]
//   wear.under(harm, wheel?)   a blow from below: a pothole under one wheel (0 fl, 1 fr, 2 rl, 3 rr), or a
//                              hard landing or a kerb under all four (no wheel)
//   faceOf(car, nx, nz)        the zone and at of a blow from a wall whose normal (nx, nz) points at the car
//   wear.effects(t)            what the parts do now (t: the clock in seconds, for an engine that misfires)
//     { top, acc, grip, gas, pull, wobble, boost, cap, leak, sag, smoke, dead, windows: { left, right }, doors }
//       top, acc, grip, boost   multipliers on the spec's top speed, acceleration, grip and boost power
//       gas      0..1 on the throttle: a dying engine misfires
//       pull     added to the steering (−1 left … 1 right input units): a bent front wheel pulls that way
//       wobble   0..1 shimmy of a bent wheel (steering and camera shake, tyre noise)
//       cap      the most the boost tank holds; leak: tank lost per second
//       sag      0..1 tired suspension (the body sits lower and bounces)
//       smoke    0..1 from under the bonnet; dead: the engine has stopped (the car is wrecked)
//       windows  a smashed side window: { left, right }. The left is the kerb side, where a smash-and-grab
//                happens: robots.js frame({ open }) then finds nothing to break
//   wear.repair(k)    a workshop or a hideout: every part mends by k (0..1); k ≥ 0.1 also refits the glass
//   wear.reset(level) after a wreck the car comes back with no part worse than level
//   wear.worst()      { part, label, level } of the worst part, or null when nothing is hurt
//   wear.parts        { engine, tank, suspension, wheels: [fl, fr, rl, rr], doors: { left, right }, windows }
//
// The parts fill about twice as fast as the total, so where the hits land matters: three hard hits
// to the nose stop the engine long before the total wrecks the car, while a car hit along its doors
// drives on until the total gives out.
const { abs, min, max, sin } = Math
const clamp = (x, a, b) => min(b, max(a, x))
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1)

// How much of a wall blow each face passes on: a bumper and its crumple zone take it, a door does not.
export const FACE = { front: 1, rear: 0.9, left: 1.3, right: 1.3 }
// How hard a blow to a door's middle must be to break its window, by glass part.
export const GLASS = [0.04, 0.09, 0.3]
// Damaged at half, broken at one.
export const DAMAGED = 0.5
export const PULL = 0.06 // the most a bent wheel adds to the steering (-1..1)
export const WHEELS = ['fl', 'fr', 'rl', 'rr']
const WHEEL_NAMES = ['Front left wheel', 'Front right wheel', 'Rear left wheel', 'Rear right wheel']
const LABELS = {
  engine: ['Engine smoking', 'Engine dead'],
  tank: ['Boost tank leaking', 'Boost tank split'],
  suspension: ['Suspension sagging', 'Suspension broken'],
  'door-left': ['Left doors dented', 'Left doors stoved in'],
  'door-right': ['Right doors dented', 'Right doors stoved in'],
}
const label = (part, level) => {
  if (part.startsWith('wheel-')) return WHEEL_NAMES[WHEELS.indexOf(part.slice(6))] + (level >= 1 ? ' smashed' : ' bent')
  if (part.startsWith('window-')) return (part === 'window-left' ? 'Left' : 'Right') + ' window smashed'
  return LABELS[part][level >= 1 ? 1 : 0]
}

// The zone and at of a blow from a wall, kerb or pole whose surface normal (nx, nz) points out at the car.
// A car square on to the wall hits with the middle of a face; at an angle, a corner goes in first.
export function faceOf(car, nx, nz) {
  const dx = -nx, dz = -nz // from the car towards what it hit
  const fx = sin(car.h), fz = -Math.cos(car.h), rx = Math.cos(car.h), rz = sin(car.h)
  const f = dx * fx + dz * fz, s = dx * rx + dz * rz
  if (abs(f) >= abs(s)) return { zone: f >= 0 ? 'front' : 'rear', at: clamp((2 * s) / (abs(f) || 1), -1, 1) || 0 }
  return { zone: s >= 0 ? 'right' : 'left', at: clamp((2 * f) / (abs(s) || 1), -1, 1) || 0 }
}

export function createDamage() {
  const parts = { engine: 0, tank: 0, suspension: 0, wheels: [0, 0, 0, 0], doors: { left: 0, right: 0 }, windows: { left: false, right: false } }
  let mended = 0 // small repairs since a window broke (a workshop hideout mends a little every frame)
  let news = []
  const level = (part) => (part.startsWith('wheel-') ? parts.wheels[WHEELS.indexOf(part.slice(6))] : part.startsWith('door-') ? parts.doors[part.slice(5)] : parts[part])
  function add(part, amount) {
    if (!(amount > 0)) return
    const was = level(part), now = min(1, was + amount)
    if (part.startsWith('wheel-')) parts.wheels[WHEELS.indexOf(part.slice(6))] = now
    else if (part.startsWith('door-')) parts.doors[part.slice(5)] = now
    else parts[part] = now
    if (was < 1 && now >= 1) news.push({ name: 'part-broken', part, label: label(part, 1) })
    else if (was < DAMAGED && now >= DAMAGED) news.push({ name: 'part-damaged', part, label: label(part, DAMAGED) })
  }
  const take = () => { const out = news; news = []; return out }

  function hit({ zone, at = 0, harm = 0, glass = 0, wall = false, round = false } = {}) {
    if (!FACE[zone] || !(harm > 0)) return { harm: 0, news: [] }
    const h = wall ? harm * FACE[zone] : harm
    const a = clamp(+at || 0, -1, 1), corner = ramp(abs(a), 0.45, 1)
    if (zone === 'front') {
      add('engine', h * 2.2 * (1 - 0.6 * abs(a)))
      add(a >= 0 ? 'wheel-fr' : 'wheel-fl', h * 2.5 * corner)
    } else if (zone === 'rear') {
      add('tank', h * 2.2 * (1 - 0.6 * abs(a)))
      add(a >= 0 ? 'wheel-rr' : 'wheel-rl', h * 2.5 * corner)
    } else {
      add('door-' + zone, h * 2 * (1 - 0.5 * corner))
      // The ends of a side are the wheel arches; the front quarter reaches the engine bay.
      if (a > 0.5) add(zone === 'left' ? 'wheel-fl' : 'wheel-fr', h * 2.5 * ramp(a, 0.5, 1))
      if (a < -0.5) add(zone === 'left' ? 'wheel-rl' : 'wheel-rr', h * 2.5 * ramp(-a, 0.5, 1))
      add('engine', h * 0.6 * ramp(a, 0.6, 1))
      const g = round && (+glass || 0) < 2 ? 0 : GLASS[clamp(Math.floor(+glass || 0), 0, 2)]
      if (abs(a) < 0.6 && h >= g && !parts.windows[zone]) {
        parts.windows[zone] = true
        mended = 0
        news.push({ name: 'part-broken', part: 'window-' + zone, label: label('window-' + zone, 1) })
      }
    }
    return { harm: h, news: take() }
  }

  function under(harm, wheel) {
    if (!(harm > 0)) return { news: [] }
    if (wheel >= 0 && wheel < 4) {
      add('wheel-' + WHEELS[wheel], harm * 2)
      add('suspension', harm * 0.8)
    } else {
      add('suspension', harm * 1.6)
      for (const w of WHEELS) add('wheel-' + w, harm * 0.4)
    }
    return { news: take() }
  }

  function effects(t = 0) {
    const E = parts.engine, T = parts.tank, S = parts.suspension, W = parts.wheels
    const worstWheel = max(...W), meanWheel = (W[0] + W[1] + W[2] + W[3]) / 4, gone = W.filter((w) => w >= 1).length
    // A dying engine misfires: two beats that line up more often the worse it gets.
    const miss = E > 0.75 && sin(t * 7.1) + sin(t * 2.9 + 1) > 2 - (E - 0.75) * 4
    return {
      top: (1 - 0.3 * E) * (1 - 0.12 * worstWheel) * (1 - 0.08 * S) * (gone ? 0.5 : 1),
      acc: 1 - 0.45 * E,
      grip: (1 - 0.2 * meanWheel) * (1 - 0.15 * S) * (gone ? 0.6 : 1),
      gas: E >= 1 ? 0 : miss ? 0.15 : 1,
      // A bent wheel drifts the car that way, never more than a keyboard tap can hold: at 0.15 (the old value)
      // a car left alone turned 80 degrees in 8 s, and with keys (full lock or none) it could not be held.
      pull: clamp(0.05 * (W[1] - W[0]) + 0.02 * (W[3] - W[2]), -PULL, PULL),
      wobble: worstWheel >= 0.4 ? worstWheel : 0,
      boost: 1 - T,
      cap: 1 - 0.9 * T,
      leak: T > DAMAGED ? 0.03 * T : 0,
      sag: S,
      smoke: ramp(E, 0.35, 1),
      dead: E >= 1,
      windows: { ...parts.windows },
      doors: { ...parts.doors },
    }
  }

  function repair(k) {
    const m = clamp(+k || 0, 0, 1) * 2
    if (m <= 0) return
    parts.engine = max(0, parts.engine - m)
    parts.tank = max(0, parts.tank - m)
    parts.suspension = max(0, parts.suspension - m)
    parts.wheels = parts.wheels.map((w) => max(0, w - m))
    for (const s of ['left', 'right']) parts.doors[s] = max(0, parts.doors[s] - m)
    // Glass is refitted by one real repair, or by enough small ones (a workshop hideout, a little a frame).
    if (k >= 0.1 || (mended += k) >= 0.1) { parts.windows = { left: false, right: false }; mended = 0 }
  }

  function reset(level = 0) {
    const l = clamp(+level || 0, 0, 1)
    for (const p of ['engine', 'tank', 'suspension']) parts[p] = min(parts[p], l)
    parts.wheels = parts.wheels.map((w) => min(w, l))
    for (const s of ['left', 'right']) parts.doors[s] = min(parts.doors[s], l)
    parts.windows = { left: false, right: false }
  }

  function worst() {
    const all = [['engine', parts.engine], ['tank', parts.tank], ['suspension', parts.suspension],
      ...WHEELS.map((w, i) => ['wheel-' + w, parts.wheels[i]]), ['door-left', parts.doors.left], ['door-right', parts.doors.right]]
    let best = null
    for (const [part, l] of all) if (l > 0.05 && (!best || l > best.level)) best = { part, level: l }
    if (best) return { ...best, label: label(best.part, best.level) }
    for (const s of ['left', 'right']) if (parts.windows[s]) return { part: 'window-' + s, level: 1, label: label('window-' + s, 1) }
    return null
  }

  return { hit, under, effects, repair, reset, worst, get parts() { return parts } }
}
