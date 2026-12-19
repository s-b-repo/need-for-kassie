// Dipped headlamp beams (public/beams.js): the cut-off, the kerb-side step for left-hand traffic, and the
// pieces built from the pattern.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { lowBeam, edge, poolAt, fan, createBeams, CUTOFF, KICK, SPREAD } from '../public/beams.js'

const deg = (d) => Math.tan((d * Math.PI) / 180) / Math.tan(SPREAD)

test('a sharp cut-off just below the horizon, dark above it on the right', () => {
  assert.ok(CUTOFF < 0 && CUTOFF > deg(-2))
  for (const x of [0, 0.2, 0.5]) {
    assert.ok(lowBeam(x, CUTOFF - 0.05) > 6 * lowBeam(x, CUTOFF + 0.05), `x ${x}`)
    assert.ok(lowBeam(x, deg(3)) < 0.05, 'no light into the eyes of oncoming drivers')
  }
})

test('the cut-off steps up on the left, the kerb side, by about 15 degrees', () => {
  assert.equal(edge(0.3), CUTOFF)
  assert.ok(edge(-0.4) > CUTOFF + 0.05)
  assert.ok(edge(-0.9) <= CUTOFF + KICK.most + 1e-9)
  // Just above the level cut-off, the left is lit and the right is not.
  const y = CUTOFF + 0.04
  assert.ok(lowBeam(-0.45, y) > 4 * lowBeam(0.45, y))
})

test('brightest just under the cut-off, a little left of centre, and softer right in front of the bumper', () => {
  let best = { v: 0 }
  for (let i = -20; i <= 20; i++) for (let j = -40; j <= 10; j++) {
    const x = i / 20, y = j / 40, v = lowBeam(x, y)
    if (v > best.v) best = { v, x, y }
  }
  assert.ok(best.x < 0.05 && best.x > -0.3, `hot spot at x ${best.x}`)
  assert.ok(best.y < edge(best.x) && best.y > edge(best.x) - 0.15, `hot spot at y ${best.y}`)
  assert.ok(lowBeam(0, -0.9) < 0.5 * best.v)
  // The pattern fades out before the frustum's square edge.
  for (const [x, y] of [[0.99, -0.3], [-0.99, -0.3], [0, -0.99]]) assert.ok(lowBeam(x, y) < 0.05)
})

test('the traffic pool lands as a fan from the bumper, wider and dimmer further out', () => {
  assert.ok(poolAt(0.5, 0.02) < poolAt(0.5, 0.25), 'the very front edge fades in')
  assert.ok(poolAt(0.5, 0.3) > poolAt(0.5, 0.95))
  assert.ok(poolAt(0.15, 0.85) > poolAt(0.15, 0.1), 'the side of the road far out is lit, not the side close in')
  const t = fan(THREE, 32)
  assert.equal(t.image.width, 32)
  assert.equal(Math.max(...t.image.data.filter((_, k) => k % 4 === 3)), 255)
})

test('the shafts are two cones ahead of the car, one draw, dark by day and shown at night in rain', () => {
  const b = createBeams(THREE, { width: 1.8, length: 4.4 })
  const box = new THREE.Box3().setFromBufferAttribute(b.mesh.geometry.attributes.position)
  assert.ok(box.max.z <= -2.2 + 1e-6, 'nothing behind the front bumper')
  assert.ok(box.min.z < -20, 'reaches ahead')
  assert.ok(box.min.y < 0.72 && box.max.y < 6)
  b.update({ night: 0 })
  assert.equal(b.mesh.material.uniforms.uStrength.value, 0)
  assert.equal(b.mesh.visible, true, 'shown once, so its program is built before night falls')
  b.update({ night: 0 })
  assert.equal(b.mesh.visible, false)
  b.update({ night: 1 })
  const clear = b.mesh.material.uniforms.uStrength.value
  b.update({ night: 1, wet: 1 })
  assert.ok(clear > 0 && b.mesh.material.uniforms.uStrength.value > 3 * clear)
  b.dispose()
})
