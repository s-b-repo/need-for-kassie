// softbody.js: soft-tissue motion for walkers, and its JavaScript mirror.
import test from 'node:test'
import assert from 'node:assert/strict'
import { walkerSoft, softOffset, SOFT } from '../public/softbody.js'

// Run the GLSL as JavaScript: the chunk is scalar sums on a vec2 and a vec3, so a few renames do it.
function glslAsJs() {
  const body = walkerSoft
    .replace(/vec3 wkSoft\(vec3 p, vec2 soft, float ph, float g\)/, 'function wkSoft(p, soft, ph, g)')
    .replace(/\bfloat\s+/g, 'let ')
    .replace(/\bvec3\(/g, 'v3(')
  const make = new Function('smoothstep', 'clamp', 'mix', 'sin', 'cos', 'v3', body + '\nreturn wkSoft')
  return make(
    (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) },
    (x, a, b) => Math.min(b, Math.max(a, x)),
    (a, b, t) => a + (b - a) * t,
    Math.sin, Math.cos,
    (x, y, z) => [x, y, z],
  )
}

test('the shader chunk and its JavaScript mirror agree', () => {
  const wk = glslAsJs()
  for (const [x, c, s, ph, g] of [[0.1, 1, 0, 0.13, 1], [-0.08, 0, 1, 0.77, 1.6], [0.05, 0.4, 0.7, 0.5, 2], [0, 1, 1, 0.01, 0.3]]) {
    const a = wk({ x }, { x: c, y: s }, ph, g), b = softOffset(x, c, s, ph, g)
    a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${i}: ${v} against ${b[i]}`))
  }
})

test('still when standing, nothing where the pack says rigid, small and realistic when moving', () => {
  for (let ph = 0; ph < 1; ph += 0.05) {
    assert.deepEqual(softOffset(0.1, 1, 1, ph, 0).map(Math.abs), [0, 0, 0], 'standing')
    assert.deepEqual(softOffset(0.1, 0, 0, ph, 2).map(Math.abs), [0, 0, 0], 'a rigid vertex')
  }
  const peak = (c, s, g) => {
    let most = 0
    for (let ph = 0; ph < 1; ph += 0.005) most = Math.max(most, Math.hypot(...softOffset(0.1, c, s, ph, g)))
    return most
  }
  const walk = peak(1, 0, 1), run = peak(1, 0, 2)
  assert.ok(walk > 0.006 && walk < 0.016, `chest walking ${walk}`)
  assert.ok(run > walk * 2 && run < 0.04, `chest running ${run}`)
  assert.ok(peak(0, 1, 1) < walk && peak(0, 1, 2) < 0.02, 'the seat moves less than the chest')
  assert.ok(SOFT.chest[1] <= 0.03 && SOFT.seat[1] <= 0.02)
})

test('the motion runs smoothly round the stride, and each side of the seat goes with its own leg', () => {
  // The stride is a loop: phase 0 and 1 are the same moment.
  softOffset(0.1, 1, 1, 0, 1.4).forEach((v, i) => assert.ok(Math.abs(v - softOffset(0.1, 1, 1, 1, 1.4)[i]) < 1e-6))
  // No jumps between nearby phases.
  for (let ph = 0; ph < 1; ph += 0.01) {
    const a = softOffset(0.1, 1, 1, ph, 1), b = softOffset(0.1, 1, 1, ph + 0.01, 1)
    assert.ok(Math.hypot(a[1] - b[1], a[2] - b[2]) < 0.003, `step at ${ph}`)
  }
  // Left and right halves of the seat are half a stride apart: opposite at the same moment.
  for (const ph of [0.1, 0.35, 0.6]) {
    const l = softOffset(-0.08, 0, 1, ph, 1)[1], r = softOffset(0.08, 0, 1, ph, 1)[1]
    assert.ok(Math.abs(l + r) < 1e-9, `seat sides at ${ph}: ${l}, ${r}`)
  }
})
