import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { createHeaps, footing } from '../public/rubbleHeap.js'

function files(t) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const data = readFileSync(new URL(String(url).split('?')[0]))
    return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }
  })
}
const inside = (p, x, z) => {
  let c = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c
  return c
}
const block = (x, z, w, d, h = 12, turn = 0) => {
  const c = Math.cos(turn), s = Math.sin(turn)
  return { h, g: 3, low: 3, pts: [[0, 0], [w, 0], [w, d], [0, d]].flatMap(([a, b]) => [x + a * c - b * s, z + a * s + b * c]) }
}

test('the mound is fitted to the outline, turned with it, and never above what a car can cross', () => {
  const f = footing(block(100, -200, 30, 12, 60, 0.6))
  assert.ok(Math.abs(f.x - (100 + 15 * Math.cos(0.6) - 6 * Math.sin(0.6))) < 1e-6 && Math.abs(f.z - (-200 + 15 * Math.sin(0.6) + 6 * Math.cos(0.6))) < 1e-6)
  assert.ok(Math.abs(Math.abs(f.ux) - Math.cos(0.6)) < 1e-6 && Math.abs(Math.abs(f.uz) - Math.sin(0.6)) < 1e-6)
  assert.ok(f.along > 26 && f.along <= 30 && f.across > 10 && f.across <= 12)
  assert.equal(f.height, 2.4)
  assert.ok(Math.abs(f.area - 360) < 1e-6)
  assert.ok(footing(block(0, 0, 8, 6, 3)).height < 0.6)
  // An L: the mound shrinks towards the middle rather than spill out of the corner.
  const l = { h: 9, pts: [0, 0, 20, 0, 20, 8, 8, 8, 8, 20, 0, 20] }
  const g = footing(l)
  assert.ok(g.along * g.across < 20 * 20 * 0.62)
  assert.ok(g.along < 20 * 0.8)
})

test('heaps rise with the fall, share one draw, recycle the oldest and let go', async (t) => {
  files(t)
  const scene = new THREE.Scene()
  const heaps = createHeaps(scene, { cap: 3 })
  const first = block(0, 0, 20, 10)
  // Asked for before the model has arrived: remembered.
  assert.equal(heaps.settle(first, 0.5), true)
  assert.equal(await heaps.ready, true)
  const mesh = scene.getObjectByName('rubble-heaps')
  assert.ok(mesh.isInstancedMesh && mesh.geometry.index.count / 3 < 500)
  assert.equal(mesh.count, 1)
  const m = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3(), q = new THREE.Quaternion()
  const top = (b) => { mesh.getMatrixAt([...Array(mesh.count).keys()].find((i) => { mesh.getMatrixAt(i, m); m.decompose(at, q, size); return Math.abs(at.x - footing(b).x) < 1e-3 }), m); m.decompose(at, q, size); return size.y * 0.92 }
  const half = top(first)
  heaps.settle(first, 1)
  assert.equal(mesh.count, 1, 'the same building keeps its place')
  assert.ok(top(first) > half * 1.9 && top(first) <= 2.4 + 1e-6)
  assert.ok(Math.abs(at.y - 2.95) < 1e-6, 'on the ground the building stood on')
  assert.ok(m.determinant() > 0)
  // Every corner of the mound lies inside the outline.
  for (const [a, c] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
    const p = new THREE.Vector3(a, 0, c).applyMatrix4(m)
    assert.ok(inside(first.pts, p.x, p.z))
  }
  assert.equal(heaps.settle({ ...block(50, 0, 6, 0.3), made: true }), false, 'garden walls leave no mound')
  assert.equal(heaps.settle(block(60, 0, 3, 3)), false, 'nor does a shed')
  const more = [block(100, 0, 12, 12), block(200, 0, 12, 12), block(300, 0, 12, 12)]
  for (const b of more) assert.equal(heaps.settle(b), true)
  assert.equal(heaps.count, 3)
  assert.equal(mesh.count, 3)
  heaps.drop(first) // already recycled: nothing happens
  assert.equal(heaps.count, 3)
  heaps.drop(more[1])
  assert.equal(mesh.count, 2)
  assert.ok(top(more[2]) > 0.5, 'the heap that moved slot is still drawn')
  heaps.clear()
  assert.equal(mesh.count, 0)
  heaps.dispose()
  assert.equal(scene.getObjectByName('rubble-heaps'), undefined)
  assert.equal(heaps.settle(block(0, 0, 20, 10)), false)
})

test('a missing asset leaves the game without heaps, not without a frame', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 404 }))
  const scene = new THREE.Scene()
  const heaps = createHeaps(scene)
  assert.equal(await heaps.ready, false)
  assert.equal(heaps.settle(block(0, 0, 20, 10)), false)
  assert.equal(scene.children.length, 0)
  heaps.dispose()
})
