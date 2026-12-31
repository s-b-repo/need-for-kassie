// What a car really does on the street: the open world's own car (handling.js) driven on an empty, flat, dry road with the
// open world's aids, timed, and kept per build. The garage, the dealer, the races and the cups all read these figures,
// so there is one idea of how fast a car is, and it is what the player gets.
//
//   measure(build)     { top, t100, t402, trap, grip, stop, exit, index, letter }
//       top    km/h, flat out without the bottle      t100   seconds from standing to 100 km/h
//       t402   seconds over a standing 402 m, trap km/h at its end
//       grip   g held in a bend                       stop   metres from 100 km/h to standing
//       exit   km/h reached 3 s after opening up half way round a bend taken at 45 km/h
//   indexOf(build)     that as one number, 0 to 999; letterFor(index), letterOf(build): the class, D, C, B, A or S
//   curve(build)       [[km/h, m/s²]] what the car pulls at every speed, for the drawing of it
//   compare(a, b)      [{ id, label, was, now, better }] what changes between two builds, in words a player reads
//   limited(build)     true when the tyres, and not the engine, decide how it gets away: more engine only helps later
//
// A build is measured when somebody asks and never again: one takes a few thousandths of a second, so nobody may ask for
// every car at once while the game loads.
import { spec, whole } from './model.js'
import { street, drive, makeCar } from './handling.js'
import { sliderKey, cleanSliders } from './tunes.js'

const { max, min, round, abs } = Math
const DT = 1 / 120, KMH = 3.6
const env = { dt: DT, grip: 1, assist: 1, corner: 1 }
export const CLASSES = ['D', 'C', 'B', 'A', 'S']
export const FROM = [0, 220, 300, 450, 600] // the lowest index of each class

const FLAT = { gas: 1 }
function sprint(s) {
  const c = makeCar(0, 0, 0)
  let t = 0, t100 = 0, before = 0
  while (t < 30) {
    before = -c.z
    drive(c, FLAT, s, env, null)
    t += DT
    if (!t100 && c.speed >= 100 / KMH) t100 = t
    if (-c.z >= 402) { t -= (DT * (-c.z - 402)) / max(1e-6, -c.z - before); break }
  }
  return { t100: t100 || 30, t402: t, trap: c.speed * KMH }
}
function flatOut(s) {
  const c = makeCar(0, 0, 0)
  c.vz = -s.top * 0.985
  c.speed = s.top * 0.985
  for (let t = 0, was = 0; t < 8; t += 0.5) {
    for (let i = 0; i < 0.5 / DT; i++) drive(c, FLAT, s, env, null)
    if (abs(c.speed - was) < 0.01) break
    was = c.speed
  }
  return c.speed * KMH
}
function halt(s) {
  const c = makeCar(0, 0, 0), v = 100 / KMH
  c.vz = -v
  c.speed = v
  for (let t = 0; t < 10 && c.speed > 0.2; t += DT) drive(c, { brake: 1 }, s, env, null)
  return -c.z
}
// Full lock at 72 km/h, held there with the throttle.
function pan(s) {
  const c = makeCar(0, 0, 0)
  c.vz = -20
  c.speed = 20
  let sum = 0, n = 0
  for (let t = 0; t < 3; t += DT) {
    drive(c, { gas: c.speed < 20 ? 1 : 0, dir: 1 }, s, env, null)
    if (t > 1.2) { sum += abs(c.w) * c.speed; n++ }
  }
  return sum / n / 9.81
}
function outOf(s) {
  const c = makeCar(0, 0, 0)
  c.vz = -12.5
  c.speed = 12.5
  for (let t = 0; t < 1; t += DT) drive(c, { gas: c.speed < 12.5 ? 0.5 : 0, dir: 0.5 }, s, env, null)
  for (let t = 0; t < 3; t += DT) drive(c, { gas: 1, dir: 0.5 }, s, env, null)
  return c.speed * KMH
}

const share = (x) => max(0, min(1, x))
export const scoreOf = (m) => max(0, min(999, round(1000 * (0.45 * share((11.2 - m.t402) / 2.8) + 0.3 * share((m.grip - 1.1) / 1.2) + 0.25 * share((m.top - 200) / 100)))))
export const letterFor = (index) => CLASSES[FROM.findLastIndex((n) => index >= n)]

// Only what changes the driving tells two builds apart: a livery is not driven again.
const DRIVEN = ['vehicle', 'wing', 'engine', 'tyres', 'armour', 'casing', 'stage', 'turbo', 'gears', 'brakes', 'springs', 'weight', 'diff']
const tuneOf = (b) => {
  const sk = sliderKey(b?.sliders)
  const ob = !!b?.overboost
  const pk = typeof b?.perk === 'string' ? b.perk : ''
  if (!sk && !ob && !pk) return null
  return { sliders: cleanSliders(b?.sliders), overboost: ob, perk: pk }
}
const keyOf = (b) => {
  const base = DRIVEN.map((k) => b[k] ?? 0).join()
  const sk = sliderKey(b?.sliders), ob = b?.overboost ? 1 : 0, pk = typeof b?.perk === 'string' ? b.perk : ''
  return sk || ob || pk ? `${base}|${sk}|${ob}|${pk}` : base
}
const streetFor = (b) => street(spec(b), tuneOf(b))
const kept = new Map()
export function measure(build) {
  const b = whole(build), key = keyOf(b)
  let m = kept.get(key)
  if (m) return m
  const s = streetFor(b)
  m = { top: flatOut(s), ...sprint(s), grip: pan(s) }
  m.index = scoreOf(m)
  m.letter = letterFor(m.index)
  if (kept.size > 600) kept.delete(kept.keys().next().value)
  // These two do not count for the class, so they are driven only for whoever reads them.
  const later = (name, run) => { let v; Object.defineProperty(m, name, { enumerable: true, get: () => (v ??= run(s)) }) }
  later('stop', halt)
  later('exit', outOf)
  kept.set(key, Object.freeze(m))
  return m
}
export const indexOf = (build) => measure(build).index
export const letterOf = (build) => measure(build).letter

// The pull at every speed, from standing to flat out, as [km/h, m/s²]. The gaps of the gear changes are left out.
const curves = new Map()
export function curve(build) {
  const b = whole(build), key = keyOf(b)
  if (curves.has(key)) return curves.get(key)
  const s = streetFor(b), c = makeCar(0, 0, 0), out = []
  let next = 4, last = 0
  for (let t = 0; t < 45 && next < 400; t += DT) {
    drive(c, FLAT, s, env, null)
    const v = c.speed * KMH
    if (v >= next && c.shift < 0.22) { out.push([round(v), max(0, c.ax)]); next = v + 5; last = t }
    if (t - last > 3) break
  }
  out.push([round(s.top * KMH), 0])
  if (curves.size > 60) curves.delete(curves.keys().next().value)
  curves.set(key, out)
  return out
}

// Interactive dyno pull simulation: runs the build from standing through every gear and records live
// telemetry samples (speed, rpm, gear, pull m/s², power proxy kW, spool) for animated workshop dyno pulls.
export function dynoPull(build, { maxSeconds = 18, stepSeconds = 0.12 } = {}) {
  const b = whole(build), s = streetFor(b), c = makeCar(0, 0, 0)
  const samples = []
  let nextSample = 0, peakPower = { value: 0, kmh: 0, rpm: 0, gear: 1 }, peakPull = { value: 0, kmh: 0, gear: 1 }
  let prevSpeed = 0, stallTime = 0
  for (let t = 0; t <= maxSeconds; t += DT) {
    drive(c, FLAT, s, env, null)
    const kmh = c.speed * KMH
    const pull = max(0, c.ax)
    // Power proxy in approximate wheel-kW (assuming 1.25 t road-car reference mass: F*v / 1000 = 1.25 * a * v).
    const power = round(1.25 * pull * c.speed * 10) / 10
    if (c.shift < 0.22) {
      if (power > peakPower.value) peakPower = { value: power, kmh: round(kmh), rpm: round(c.rpm * 100) / 100, gear: c.gear }
      if (pull > peakPull.value) peakPull = { value: round(pull * 100) / 100, kmh: round(kmh), gear: c.gear }
    }
    if (t >= nextSample) {
      samples.push({
        t: round(t * 100) / 100,
        kmh: round(kmh * 10) / 10,
        rpm: round(c.rpm * 1000) / 1000,
        gear: c.gear,
        pull: round(pull * 100) / 100,
        power,
        spool: round(c.spool * 100) / 100,
      })
      nextSample += stepSeconds
    }
    if (t > 2 && abs(c.speed - prevSpeed) < 0.004) {
      stallTime += DT
      if (stallTime > 1.2) break
    } else stallTime = 0
    prevSpeed = c.speed
  }
  const m = measure(b)
  const heatRisk = max(0, min(1, ((s.heatRate ?? 1) - 1) / 1.4))
  return {
    samples,
    peakPower,
    peakPull,
    top: m.top,
    t100: m.t100,
    t402: m.t402,
    trap: m.trap,
    index: m.index,
    letter: m.letter,
    heatRisk: round(heatRisk * 100) / 100,
    curve: curve(b),
  }
}

const LINES = [
  ['top', 'Top speed', (n) => round(n) + ' km/h', 1, 1],
  ['t100', '0 to 100 km/h', (n) => n.toFixed(2) + ' s', -1, 0.01],
  ['t402', '402 m', (n) => n.toFixed(2) + ' s', -1, 0.01],
  ['grip', 'Grip in a bend', (n) => n.toFixed(2) + ' g', 1, 0.01],
  ['stop', '100 to standing', (n) => n.toFixed(1) + ' m', -1, 0.1],
  ['exit', 'Out of a bend', (n) => round(n) + ' km/h', 1, 1],
]
// better: 1 when b is better than a at it, -1 when it is worse, 0 when nobody would read a difference.
export function compare(a, b = a) {
  const was = measure(a), now = measure(b)
  return LINES.map(([id, label, say, way, least]) => {
    const d = now[id] - was[id]
    return { id, label, was: say(was[id]), now: say(now[id]), better: abs(d) < least * 0.6 || say(was[id]) === say(now[id]) ? 0 : Math.sign(d) * way }
  })
}
export function limited(build) {
  const s = streetFor(whole(build))
  return sprint({ ...s, acc: s.acc * 1.12 }).t100 > measure(build).t100 - 0.03
}
