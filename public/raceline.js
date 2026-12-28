// What the line of a race says about driving it (freeway.js join makes the line). Pure: raceday.js draws the arrows on
// the road and calls the braking with it, holds the splits against it, and paces the medal ghosts by it.
//
//   allowed(line, grip)          the highest speed at every STEP metres from which each bend ahead can still be taken
//   allowedAt(speeds, s)         and at any distance in between
//   needed(speed, there, metres) how hard it takes to be down to that speed there, in m/s²; below zero: no need
//   tone(speed, there, metres)   'go', 'lift' or 'brake': the colour of an arrow that far ahead
//   stopsAt(line, legs)          how far along the line each gate stands
//   profile(line, { top, from }) a perfect run of the empty road from a standing start: seconds at every STEP, the
//                                last one its time
//   along(times, t, s0)          how far such a run is after t seconds      timeAt(times, s)  and when it was at s
import { STEP, BRAKE, locate } from './freeway.js'

const { min, max, sqrt, floor, round } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export function allowed(line, grip = 1) {
  const n = line.fast.length, v = new Float32Array(n), g = clamp(grip, 0.2, 1.3)
  for (let j = n - 1; j >= 0; j--) v[j] = min(line.fast[j] * sqrt(g), j < n - 1 ? sqrt(v[j + 1] ** 2 + 2 * BRAKE * g * STEP) : Infinity)
  return v
}
const between = (list, s) => {
  const j = clamp(s / STEP, 0, list.length - 1), i = min(list.length - 1, floor(j)), k = min(list.length - 1, i + 1)
  return list[i] + (list[k] - list[i]) * (j - i)
}
export const allowedAt = between
export const needed = (speed, there, metres) => (speed * speed - there * there) / (2 * max(4, metres))
export function tone(speed, there, metres) {
  const a = needed(speed, there, metres)
  return a > BRAKE * 0.72 ? 'brake' : a > BRAKE * 0.32 ? 'lift' : 'go'
}

export function stopsAt(line, legs) {
  let s = 0
  return legs.map((l) => (s = max(s, locate(line, l.stop[1], l.stop[2], s + l.metres).s)))
}

// The same run as sprints.js idealTime, with the time at every step of it. from: where on the line it starts.
export function profile(line, { top = 62, accel = 4.5, brake = 7, from = 0 } = {}) {
  const n = line.fast.length, v = new Float64Array(n), t = new Float64Array(n), first = clamp(round(from / STEP), 0, n - 2)
  for (let j = 0; j < n; j++) v[j] = min(line.fast[j], top)
  for (let j = n - 2; j >= 0; j--) v[j] = min(v[j], sqrt(v[j + 1] ** 2 + 2 * brake * STEP))
  for (let j = 0; j <= first; j++) v[j] = 0
  for (let j = first + 1; j < n; j++) v[j] = min(v[j], sqrt(v[j - 1] ** 2 + 2 * accel * STEP))
  for (let j = first + 1; j < n; j++) t[j] = t[j - 1] + (2 * STEP) / max(0.5, v[j] + v[j - 1])
  return t
}
export const timeAt = between
// times rise all the way, so the place in them is found by halving.
export function along(times, t) {
  let a = 0, b = times.length - 1
  // Up to the start every time is nought: the last of them is where it stands.
  if (t <= 0) { while (a < b && times[a + 1] <= 0) a++; return a * STEP }
  if (t >= times[b]) return b * STEP
  while (b - a > 1) { const m = (a + b) >> 1; if (times[m] <= t) a = m; else b = m }
  return (a + (t - times[a]) / max(1e-6, times[b] - times[a])) * STEP
}
