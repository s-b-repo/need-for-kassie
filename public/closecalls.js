// Close calls: brushing past, threading a gap and near misses. Pure logic, no three.js. Cars are the
// real footprints impacts.js uses (oriented boxes), not circles, so a gap the car fits through is a gap.
//
//   clearance(a, b)      the gap between two footprints in metres along the axis that separates them most;
//                        negative when they overlap (then it is how deep). A car is { x, z, h, hw, hl }.
//   scrape(a, b, hit)    is this contact a scrape rather than a crash? hit: impacts.js overlap(a, b)
//                        ({ normal a → b, depth, point }). A scrape is side-on and slow to close: the host
//                        separates the cars, keeps most of the speed and skips the crash. Returns null for
//                        a crash, else { side, closing, push: [x, z] to move a, keep, harm }:
//                          side     'left' | 'right': the side of a that touched
//                          keep     multiply a's velocity by this (friction of the rub)
//                          harm     damage to a's side (carDamage.js hit({ zone: side, at, harm }))
//   const calls = createCloseCalls()
//   calls.frame(car, others, dt)   every frame. car { x, z, h, vx, vz, hw, hl }; others the cars about,
//                        [{ id, x, z, h, vx, vz, hw, hl }] (traffic, rivals, units). Returns news:
//     'close-pass' { id, gap, speed, side, streak, boost } passed within NEAR without touching, fast
//     'thread'    { gap, speed, streak, boost }             between two cars at once, one on each side
//   calls.touched(id)    the host reports a contact with that car: it is no longer a clean pass
//   boost is what to add to the boost tank (0..1). A streak is close calls less than STREAK s apart.
const { abs, min, max, sin, cos, hypot } = Math

export const NEAR = 0.9 // m of clear air beside the car that counts as a near miss
export const FAST = 14 // m/s (50 km/h): slower than this, nobody is impressed
export const PASSING = 6 // m/s: how much faster than the other car (or towards it) the pass must be
export const STREAK = 4 // s between close calls that keeps a streak going
export const SCRAPE = 3 // m/s: closing slower than this, side-on, is a scrape and not a crash
export const BOOST = { 'close-pass': 0.08, thread: 0.16 }

// Active Clean Daredevil race purse bonuses earned by chaining clean close calls & threads during races.
export const DAREDEVIL_TIERS = [
  { tier: 1, count: 3, name: 'Clean Daredevil', bonus: 0.08 },
  { tier: 2, count: 6, name: 'Thread Artist', bonus: 0.15 },
  { tier: 3, count: 10, name: 'Jozi Ghost', bonus: 0.25 },
]

export function daredevilBonus({ count = 0, threads = 0, maxStreak = 0, crashes = 0 } = {}) {
  const effective = max(0, count) + max(0, threads) + (maxStreak >= 4 ? 1 : 0)
  let best = { tier: 0, count: 0, name: '', bonus: 0 }
  for (const t of DAREDEVIL_TIERS) if (effective >= t.count) best = t
  const penalty = crashes >= 2 ? 0 : crashes === 1 ? 0.5 : 1
  const bonus = Math.round(best.bonus * penalty * 1000) / 1000
  return {
    tier: bonus > 0 ? best.tier : 0,
    name: bonus > 0 ? best.name : '',
    bonus,
    pct: Math.round(bonus * 100),
    effective,
    clean: crashes === 0,
  }
}

const fwd = (h) => [sin(h), -cos(h)]
const right = (h) => [cos(h), sin(h)]
function extent(c, [ax, az]) {
  const [fx, fz] = fwd(c.h), [rx, rz] = right(c.h)
  const mid = c.x * ax + c.z * az
  const r = abs(fx * ax + fz * az) * c.hl + abs(rx * ax + rz * az) * c.hw
  return [mid - r, mid + r]
}

export function clearance(a, b) {
  let best = -Infinity
  for (const axis of [fwd(a.h), right(a.h), fwd(b.h), right(b.h)]) {
    const [a0, a1] = extent(a, axis), [b0, b1] = extent(b, axis)
    best = max(best, max(b0 - a1, a0 - b1))
  }
  return best
}

export function scrape(a, b, hit) {
  if (!hit) return null
  const [nx, nz] = hit.normal
  const [rx, rz] = right(a.h), [fx, fz] = fwd(a.h)
  const sideways = nx * rx + nz * rz
  // Side-on: the contact normal is mostly across the car, not along it.
  if (abs(sideways) < 0.7) return null
  const closing = ((a.vx ?? 0) - (b.vx ?? 0)) * nx + ((a.vz ?? 0) - (b.vz ?? 0)) * nz
  if (closing > SCRAPE) return null
  const slide = abs(((a.vx ?? 0) - (b.vx ?? 0)) * fx + ((a.vz ?? 0) - (b.vz ?? 0)) * fz)
  const push = (hit.depth ?? 0) + 0.02
  return {
    side: sideways > 0 ? 'right' : 'left',
    closing: max(0, closing),
    push: [-nx * push, -nz * push],
    keep: max(0.9, 1 - 0.004 * slide),
    harm: min(0.03, 0.0008 * slide + 0.004 * max(0, closing)),
  }
}

export function createCloseCalls() {
  const passing = new Map() // id -> { least, side, touched, speed }
  let streak = 0, last = -Infinity, clock = 0, lastThread = -Infinity
  let racing = false, raceCount = 0, raceThreads = 0, raceMaxStreak = 0, raceCrashes = 0
  const touched = new Set()

  function frame(car, others = [], dt = 0) {
    clock += max(0, +dt || 0)
    const news = []
    const speed = hypot(car.vx ?? 0, car.vz ?? 0)
    const [fx, fz] = fwd(car.h), [rx, rz] = right(car.h)
    const beside = { left: Infinity, right: Infinity }
    const seen = new Set()
    for (const o of others) {
      const dx = o.x - car.x, dz = o.z - car.z
      const along = dx * fx + dz * fz, across = dx * rx + dz * rz
      const reach = car.hl + (o.hl ?? 2.2) + 1
      if (abs(along) > reach + 6 || abs(across) > 6) continue
      seen.add(o.id)
      let p = passing.get(o.id)
      if (!p) passing.set(o.id, (p = { least: Infinity, side: null, touched: false, speed: 0, ahead: along > 0 }))
      if (touched.has(o.id)) p.touched = true
      const gap = clearance(car, o)
      // How fast the car goes past it, or into its path: the oncoming lane counts double.
      const rel = abs((car.vx - (o.vx ?? 0)) * fx + (car.vz - (o.vz ?? 0)) * fz)
      if (abs(along) <= reach) {
        if (gap < p.least) { p.least = gap; p.side = across > 0 ? 'right' : 'left'; p.speed = min(speed, rel) }
        const s = across > 0 ? 'right' : 'left'
        if (gap >= 0 && speed >= FAST && rel >= PASSING) beside[s] = min(beside[s], gap)
      }
      // Passed: it was ahead or alongside and is now behind the car.
      if (along < -reach && !p.done) {
        p.done = true
        if (!p.touched && p.least >= 0 && p.least <= NEAR && speed >= FAST && p.speed >= PASSING) news.push(call('close-pass', { id: o.id, gap: p.least, speed, side: p.side }))
      }
    }
    for (const id of passing.keys()) if (!seen.has(id)) passing.delete(id)
    touched.clear()
    if (beside.left <= NEAR * 1.3 && beside.right <= NEAR * 1.3 && clock - lastThread > 1.5) {
      lastThread = clock
      news.push(call('thread', { gap: min(beside.left, beside.right), speed }))
    }
    return news
  }
  function call(name, detail) {
    streak = clock - last <= STREAK ? streak + 1 : 1
    last = clock
    if (racing) {
      raceCount++
      if (name === 'thread') raceThreads++
      raceMaxStreak = max(raceMaxStreak, streak)
    }
    const ev = { name, ...detail, streak, boost: min(0.3, BOOST[name] * (1 + 0.5 * (min(streak, 5) - 1))) }
    if (racing) ev.daredevil = daredevilBonus({ count: raceCount, threads: raceThreads, maxStreak: raceMaxStreak, crashes: raceCrashes })
    return ev
  }
  return {
    frame,
    touched(id) { touched.add(id); const p = passing.get(id); if (p) p.touched = true },
    beginRace() { racing = true; raceCount = 0; raceThreads = 0; raceMaxStreak = 0; raceCrashes = 0 },
    crash() { if (racing) raceCrashes++ },
    raceBonus() { return daredevilBonus({ count: raceCount, threads: raceThreads, maxStreak: raceMaxStreak, crashes: raceCrashes }) },
    endRace() {
      const res = daredevilBonus({ count: raceCount, threads: raceThreads, maxStreak: raceMaxStreak, crashes: raceCrashes })
      racing = false
      return res
    },
    get daredevil() { return daredevilBonus({ count: raceCount, threads: raceThreads, maxStreak: raceMaxStreak, crashes: raceCrashes }) },
    get streak() { return clock - last <= STREAK ? streak : 0 },
  }
}
