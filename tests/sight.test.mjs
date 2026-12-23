// What the buildings hide from the camera (public/sight.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { Horizon, createSight, wallsOf } from '../public/sight.js'
import { classify } from '../public/instanceCull.js'

const block = (x0, z0, x1, z1, h) => ({ pts: [x0, z0, x1, z0, x1, z1, x0, z1], holes: [], base: 0, g: 0, h, view: { wn: 24, minor: 0 } })
function sweep(eye, blocks) {
  const sky = new Horizon()
  sky.open(...eye)
  for (const { walls: w, top } of wallsOf({ buildings: blocks })) for (let i = 0; i < w.length; i += 6) sky.wall(...w.slice(i, i + 6), top)
  sky.settle()
  return sky
}
// Whether the straight line from the eye to a point goes through a block.
function blocked([ex, ey, ez], [x, y, z], blocks) {
  return blocks.some((b) => {
    let t0 = 0, t1 = 1
    for (const [e, d, lo, hi] of [[ex, x - ex, b.pts[0], b.pts[2]], [ey, y - ey, -1, b.h], [ez, z - ez, b.pts[1], b.pts[5]]]) {
      if (Math.abs(d) < 1e-9) { if (e < lo || e > hi) return false; continue }
      const a = (lo - e) / d, c = (hi - e) / d
      t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c))
    }
    return t0 < t1
  })
}

test('a tower hides what stands behind it, and not what is beside it, above it or in front of it', () => {
  const sky = sweep([0, 2, 0], [block(-20, -60, 20, -40, 30)])
  assert.ok(sky.ball(0, 1, -100, 1))
  assert.ok(!sky.ball(60, 1, -100, 1), 'beside')
  assert.ok(!sky.ball(0, 90, -100, 1), 'above')
  assert.ok(!sky.ball(0, 1, -30, 1), 'in front')
  assert.ok(!sky.ball(0, 1, 100, 1), 'the other way')
  assert.ok(!sky.ball(0, 1, -100, 60), 'too big to be covered')
  assert.ok(sky.box(-30, -200, 30, -150, 20))
  assert.ok(!sky.box(-300, -200, 30, -150, 20))
  assert.ok(!sky.box(-30, -200, 30, 150, 20), 'the eye is over it')
})

test('nothing with a clear line to the eye is ever called hidden, all round and across the seam behind', () => {
  let seed = 7, hidden = 0
  const r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let town = 0; town < 12; town++) {
    const blocks = []
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i || j) blocks.push(block(i * 60 - 20 + r() * 8, j * 60 - 20 + r() * 8, i * 60 + 12 + r() * 8, j * 60 + 12 + r() * 8, 4 + r() * 50))
    const eye = [r() * 16 - 8, 1.5 + r() * 30, r() * 16 - 8], sky = sweep(eye, blocks)
    for (let k = 0; k < 3000; k++) {
      const a = r() * 7, d = 10 + r() * 400, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.5 + r() * 4, y = r() * 30
      if (!sky.ball(x, y, z, s)) continue
      hidden++
      for (let q = 0; q < 24; q++) {
        const u = r() * 7, v = r() * 2 - 1, w = Math.sqrt(1 - v * v) * s * 0.98
        const p = [x + Math.cos(u) * w, Math.max(0.05, y + v * s * 0.98), z + Math.sin(u) * w]
        // Directions are a sixth of a degree wide: a corner may cover something that much too soon.
        const near = [0, 0.0032, -0.0032].some((t) => {
          const dx = p[0] - eye[0], dz = p[2] - eye[2]
          return blocked(eye, [eye[0] + dx * Math.cos(t) - dz * Math.sin(t), p[1], eye[2] + dx * Math.sin(t) + dz * Math.cos(t)], blocks)
        })
        assert.ok(near, `seen at ${p} from ${eye}`)
      }
    }
  }
  assert.ok(hidden > 4000, String(hidden))
})

test('a building that has fallen hides nothing; one on stilts never did', () => {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 6000), tower = block(-20, -60, 20, -40, 30)
  const tile = { buildings: [tower, { ...block(100, -60, 140, -40, 30), base: 6 }] }
  camera.position.set(0, 2, 0)
  camera.updateMatrixWorld()
  const sight = createSight({ camera, tiles: () => [tile] })
  sight.look()
  assert.ok(sight.hidesBall(0, 1, -100, 1))
  assert.equal(wallsOf(tile).length, 1)
  // Out of the picture altogether: hidden too, whatever the distance.
  assert.ok(sight.hidesBall(0, 1, 20000, 300))
  // A marker drawn through walls stays; a mesh the renderer may not cull is left alone.
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial())
  mesh.position.set(0, 1, -100); mesh.updateMatrixWorld(); mesh.geometry.computeBoundingSphere()
  assert.ok(sight.hides(mesh, mesh.material))
  assert.ok(!sight.hides(mesh, new THREE.MeshBasicMaterial({ depthTest: false })))
  mesh.frustumCulled = false
  assert.ok(!sight.hides(mesh, mesh.material))
  tower.down = true
  sight.look()
  assert.ok(!sight.hidesBall(0, 1, -100, 1))
  sight.enabled = false
  assert.ok(!sight.hidesBall(0, 1, 20000, 300))
})

test('a shadow is only left out when the ground it falls on is hidden as well', () => {
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 6000)
  camera.position.set(0, 2, 0); camera.updateMatrixWorld()
  const sight = createSight({ camera, tiles: () => [{ buildings: [block(-20, -60, 20, -40, 30)] }] })
  const high = { x: 0.3, y: -0.9, z: 0.3 }, low = { x: 0.95, y: -0.31, z: 0 }
  sight.look(high)
  assert.ok(sight.hidesShade(0, 1, -100, 1))
  assert.ok(!sight.hidesShade(0, 20, -100, 1), 'on a roof')
  assert.ok(sight.hidesShade(35, 1, -100, 1), 'near the edge, with the sun high')
  sight.look(low)
  assert.ok(!sight.hidesShade(35, 1, -100, 1), 'near the edge, its long shadow reaching past it')
})

test('a covered instance leaves the picture but keeps its place in the shadow maps', () => {
  const all = [[1, 0, 0, 1e9]], out = new Uint8Array(2), m = new Float32Array(32)
  new THREE.Matrix4().toArray(m, 0); new THREE.Matrix4().makeTranslation(50, 0, 0).toArray(m, 16)
  classify(out, 2, m, new THREE.Vector3(), 1, [null, all, all, all], (x) => x > 10)
  assert.deepEqual([...out], [1, 2])
  classify(out, 2, m, new THREE.Vector3(), 1, [all, all, all, all], (x) => x > 10)
  assert.deepEqual([...out], [0, 0])
})
