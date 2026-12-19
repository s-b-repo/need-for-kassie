// Soft-tissue motion for the street's people: a bust, a seat or a big belly moves a little with each
// step, as it does on a real person walking. Small and realistic, it follows the stride and is zero
// when standing still. Which vertices move, and how much, is baked into the people packs by
// tools/people_hd.py as `soft` (two bytes a vertex: chest or belly, then seat); the child, the limbs,
// hair and shoes are 0 there, so they never move.
//
// walkers.js (Gauteng's) adds `attribute vec2 aSoft;` and this chunk to its pose shader, and in the
// body branch (aLimb 0), before the body is leaned and turned, while p is still the rest pose:
//     p += wkSoft(p, aSoft, ph, g);
// streetPack.js reads the pack's `soft` into aSoft (Uint8, 2, normalised). A pack without it reads 0.
//
// How it moves. The hips rise and fall twice each stride; soft tissue follows about a fifth of a step
// late and settles with a smaller second swing (a damped spring driven by the bounce). Each side of
// the seat moves with its own leg's step. Walking, the chest moves about 1 cm; running, up to 2.5 cm.
// A sports bra or a firm top would move less: this is the clothed, everyday amount.
//
//   import { walkerSoft, softOffset, SOFT } from './softbody.js'
//   softOffset(x, chest, seat, ph, g) -> [dx, dy, dz]   the same sums in JavaScript, for tests and tools

export const SOFT = {
  chest: [0.01, 0.025], // metres at full weight: walking, running
  seat: [0.006, 0.014],
  lag: 1.2, // radians of the bounce the tissue trails by
  settle: 0.25, // the second, smaller swing
}

const n = (v) => Number(v).toFixed(4)

// GLSL. p: the rest-pose position; soft: aSoft; ph: stride phase 0..1; g: 0 standing, 1 walk, 2 run.
export const walkerSoft = /* glsl */ `
vec3 wkSoft(vec3 p, vec2 soft, float ph, float g) {
  float amp = smoothstep(0.15, 0.6, g);
  float run = clamp(g - 1.0, 0.0, 1.0);
  float b = 12.566371 * ph;
  float lagged = sin(b - ${n(SOFT.lag)}) + ${n(SOFT.settle)} * sin(2.0 * b - ${n(2 * SOFT.lag + 0.2)});
  float chest = soft.x * amp * mix(${n(SOFT.chest[0])}, ${n(SOFT.chest[1])}, run);
  float own = p.x < 0.0 ? 0.0 : 0.5;
  float step = sin(6.2831853 * (ph + own) - 1.0);
  float seat = soft.y * amp * mix(${n(SOFT.seat[0])}, ${n(SOFT.seat[1])}, run);
  return vec3(0.0, chest * lagged + seat * step, chest * 0.3 * cos(b - ${n(SOFT.lag)}) - seat * 0.25 * step);
}
`

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a + (b - a) * t
const r4 = (v) => Number(n(v))

// The same as wkSoft, in JavaScript (with the constants rounded as the shader gets them).
export function softOffset(x, chestW, seatW, ph, g) {
  const amp = smoothstep(0.15, 0.6, g)
  const run = Math.min(1, Math.max(0, g - 1))
  const b = 12.566371 * ph
  const lagged = Math.sin(b - r4(SOFT.lag)) + r4(SOFT.settle) * Math.sin(2 * b - r4(2 * SOFT.lag + 0.2))
  const chest = chestW * amp * mix(r4(SOFT.chest[0]), r4(SOFT.chest[1]), run)
  const own = x < 0 ? 0 : 0.5
  const step = Math.sin(6.2831853 * (ph + own) - 1)
  const seat = seatW * amp * mix(r4(SOFT.seat[0]), r4(SOFT.seat[1]), run)
  return [0, chest * lagged + seat * step, chest * 0.3 * Math.cos(b - r4(SOFT.lag)) - seat * 0.25 * step]
}
