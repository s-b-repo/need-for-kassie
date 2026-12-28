// The hole a car leaves in the air: sit close behind it at speed and it pulls you along, then pull out and use what
// that gave you. The same rule for the player and for every racer (racefield.js), behind anything on wheels.
// Pure logic; airstream.js is the glue for the player's car.
//
//   strengthBehind(me, o)          0..1: how much of its draft o gives me
//     me, o  { x, z, vx, vz, speed, h, hw, hl }: metres and m/s; h (the heading) for one without a velocity;
//            hw, hl half its width and length, a car's when missing; tow: how much further than FAR its draft
//            reaches (a friend on the ladder keeps you in it, TOW)
//   const air = createSlipstream()
//   air.step(dt, me, others)       every few steps; others: each also has a key that stays its own. Returns
//                                  'slingshot' when me has just pulled out of a draft and gone by, else null
//   air.strength, air.by           how much it is in now, and whose (the key)
//   topBy(strength)                times the car's top speed     fillBy(strength)  boost gained, a second
//
// Full at NEAR metres between the bumpers and nothing at FAR or WIDE to the side (a lorry's is as much wider as it
// is), both faster than FAST and going the same way within ANGLE. Going by within WINDOW seconds of leaving a draft
// that lasted HELD seconds is a slingshot: KICK of a tank. One that has been slung past counts again after REST.
const { sin, cos, abs, min, max, hypot, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))

export const NEAR = 4, FAR = 28, WIDE = 1.6, FAST = 25, ANGLE = (15 * PI) / 180
export const TOW = 1.7
export const TOP = 0.06, FILL = 0.05, KICK = 0.12, WINDOW = 1.5, HELD = 0.6, REST = 20
export const topBy = (strength) => 1 + TOP * clamp(strength || 0, 0, 1)
export const fillBy = (strength) => FILL * clamp(strength || 0, 0, 1)

// Unit vector a car goes along: its velocity, or its heading where only that is known.
function way(o, out) {
  const v = o.vx === undefined ? 0 : hypot(o.vx, o.vz)
  if (v > 0.5) { out.x = o.vx / v; out.z = o.vz / v; out.v = v } else { out.x = sin(o.h ?? 0); out.z = -cos(o.h ?? 0); out.v = o.speed ?? 0 }
  return out
}
const A = {}, B = {}
export function strengthBehind(me, o) {
  const dx = o.x - me.x, dz = o.z - me.z
  const far = FAR * (o.tow ?? 1)
  if (abs(dx) > far + 14 || abs(dz) > far + 14) return 0
  const a = way(me, A), b = way(o, B)
  if (a.v < FAST || b.v < FAST || a.x * b.x + a.z * b.z < cos(ANGLE)) return 0
  const along = dx * a.x + dz * a.z, side = abs(dz * a.x - dx * a.z), gap = along - (me.hl ?? 2.25) - (o.hl ?? 2.25)
  const wide = WIDE * max(1, (o.hw ?? 0.92) / 0.95)
  if (along <= 0 || gap >= far || side >= wide) return 0
  return clamp((far - gap) / (far - NEAR), 0, 1) * (1 - (side / wide) ** 2)
}
// How far in front of me o is, along the way I go.
const ahead = (me, o) => { const a = way(me, A); return (o.x - me.x) * a.x + (o.z - me.z) * a.z }

export function createSlipstream() {
  let clock = 0, held = 0, sling = null
  const slung = new Map()
  const air = {
    strength: 0, by: null, metres: 0,
    step(dt, me, others) {
      clock += dt
      let best = 0, who = null, target = null
      for (const o of others) {
        const s = strengthBehind(me, o)
        if (s > best) { best = s; who = o }
        if (sling && o.key === sling.key) target = o
      }
      // Out of the draft of the one it sat behind: a moment to make something of it.
      if (best > 0.12 && who.key === air.by) held += dt
      else {
        if (air.by !== null && held >= HELD) sling = { key: air.by, left: WINDOW }
        air.by = best > 0.12 ? who.key : null
        held = 0
      }
      air.strength = best > 0.12 ? best : 0
      air.metres += air.strength ? (me.speed ?? 0) * dt : 0
      if (!sling) return null
      if (sling.key === air.by) { sling = null; return null } // back in behind it
      target ??= [...others].find((o) => o.key === sling.key)
      const by = !!target && ahead(me, target) < 0
      if (by || (sling.left -= dt) <= 0) {
        const key = sling.key
        sling = null
        if (by && !(slung.get(key) > clock)) { slung.set(key, clock + REST); return 'slingshot' }
      }
      return null
    },
    reset() { held = 0; sling = null; air.by = null; air.strength = 0; air.metres = 0; slung.clear() },
  }
  return air
}
