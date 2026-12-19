// What the effects of inventory.js do, frame by frame: the look of the screen, a sway in the camera,
// and what changes in the driving. Pure: the host applies the numbers.
//
//   import { feel } from './trip.js'
//   const f = feel(inventory.effects(), time)
//   canvas.style.filter = f.filter              '' when nothing is in effect (combine with any other)
//   camera.rotateZ(f.roll); camera.fov = base + f.fov (degrees)
//   steering response × f.steer, plus f.bias added to the steering input (-1..1 scale)
//   heat cooling out of sight × f.cool; the combo's multiplier gain × f.hustle
//   f.seen: how readily a unit recognises the driver (1 as usual; a disguise lowers it): scale spotting by it
//   f.lag: seconds the steering should trail the input (drink); f.ghost: pixels to offset a faint second
//   copy of the frame, for a host that can draw one (a CSS filter cannot), 0 when sober
//   f.radar: show every unit near the car on the map; f.label: the HUD's line ('Mellow · 0:42')
//
// Each effect fades in over FADE_IN seconds and out over its last FADE_OUT, so nothing snaps.
// The haze (dagga): warmer, flatter colour and a slower world. The trip (mushrooms): colour that
// drifts round the wheel and a road that breathes. Drink (venues.js): a soft blur, a slow lolling
// sway, a double image and steering that comes late. All make the car harder to drive, never easier.
const { min, max, sin, floor } = Math
export const FADE_IN = 4
export const FADE_OUT = 6

const strength = (e) => min(1, e.age / FADE_IN) * min(1, max(0, e.left) / FADE_OUT)

export function feel(effects = [], t = 0) {
  const f = { filter: '', roll: 0, fov: 0, steer: 1, bias: 0, lag: 0, ghost: 0, cool: 1, hustle: 1, radar: false, seen: 1, label: '', haze: 0, trip: 0, drunk: 0 }
  const parts = [], labels = []
  for (const e of effects) {
    const fx = e.effect, k = strength(e), L = e.level ?? 1
    if (!(k > 0)) continue
    f.steer *= 1 - (1 - fx.steer) * (0.7 + 0.3 * L) * k
    if (fx.wobble) f.bias += fx.wobble * (0.6 + 0.4 * L) * k * 0.07 * (sin(t * 0.53) + 0.5 * sin(t * 1.31 + 1))
    f.cool = max(f.cool, 1 + (fx.cool - 1) * k)
    f.hustle = max(f.hustle, 1 + (fx.hustle - 1) * k)
    if (fx.radar) f.radar = true
    if (fx.seen) f.seen = Math.min(f.seen, 1 - (1 - fx.seen) * k)
    if (fx.look === 'haze') f.haze = max(f.haze, k * (0.6 + 0.4 * min(L, 2) / 2))
    if (fx.look === 'trip') f.trip = max(f.trip, k * (0.5 + 0.25 * L))
    if (fx.look === 'drunk') f.drunk = max(f.drunk, k * min(L, 3) / 3)
    if (fx.lag) f.lag = max(f.lag, fx.lag * L * k)
    const s = max(0, floor(e.left))
    labels.push(`${fx.name}${L > 1 ? ' ×' + L : ''} · ${floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
  }
  if (f.haze > 0) {
    const h = f.haze
    parts.push(`sepia(${(0.22 * h).toFixed(3)})`, `saturate(${(1 - 0.18 * h).toFixed(3)})`, `contrast(${(1 - 0.12 * h).toFixed(3)})`, `brightness(${(1 + 0.05 * h).toFixed(3)})`)
    f.roll += 0.008 * h * sin(t * 0.31)
  }
  if (f.trip > 0) {
    const p = f.trip
    parts.push(`hue-rotate(${(70 * p * sin(t * 0.23)).toFixed(1)}deg)`, `saturate(${(1 + 0.7 * p).toFixed(3)})`, `contrast(${(1 + 0.08 * p).toFixed(3)})`)
    f.roll += 0.035 * p * sin(t * 0.41)
    f.fov += 4 * p * sin(t * 0.9)
  }
  if (f.drunk > 0) {
    const d = f.drunk
    parts.push(`blur(${(1.6 * d).toFixed(2)}px)`, `saturate(${(1 - 0.1 * d).toFixed(3)})`, `brightness(${(1 + 0.04 * d).toFixed(3)})`)
    f.roll += 0.03 * d * sin(t * 0.37) + 0.012 * d * sin(t * 0.83 + 2)
    f.ghost = 9 * d * (0.6 + 0.4 * sin(t * 0.29))
  }
  f.filter = parts.join(' ')
  f.label = labels.join('   ')
  return f
}
