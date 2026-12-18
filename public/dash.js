// A closed, straight 680 m strip measured in the Gauteng pack's projected metres.
// Its two lanes fit within the mapped M27 between the grid and the finish.
const x = 3925,
  z = 22424.7
const h = Math.atan2(85, -684.4),
  fx = Math.sin(h),
  fz = -Math.cos(h)
export const length = 680
export const position = (s, lane = 0) => ({ x: x + fx * s - fz * lane, z: z + fz * s + fx * lane, h })
export const progress = (car) => (car.x - x) * fx + (car.z - z) * fz
export const insideGate = (car) => Math.abs((car.z - z) * fx - (car.x - x) * fz) <= 7.5

// Non-contact pace car. Integrating the same curve analytically keeps its time frame-rate independent.
const top = 64,
  acceleration = 8.7,
  launch = top / acceleration
export const rivalTime = length / top + launch / 2
export function rivalAt(seconds) {
  const t = Math.max(0, seconds),
    a = Math.min(t, launch)
  const distance = (acceleration * a * a) / 2 + top * (t - a)
  return { ...position(Math.min(distance, length + 40), 1.85), speed: acceleration * a, distance }
}
export function record(vehicle, seconds, storage) {
  const key = 'need-for-kassie:simmonds:1:' + vehicle
  try {
    const db = storage ?? globalThis.localStorage
    const best = Number(db.getItem(key))
    if (Number.isFinite(seconds) && seconds > 0 && (!(best > 0) || seconds < best)) {
      db.setItem(key, String(seconds))
      return seconds
    }
    return best > 0 && Number.isFinite(best) ? best : null
  } catch {
    return null
  }
}
