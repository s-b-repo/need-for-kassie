// Keep the physics ring in world.js independent of shape. Repack its live slots into
// per-shape instance buffers only when the simulation publishes a frame.
import * as THREE from './three.module.min.js'
import { streetPack } from './streetPack.js'

export function createStreetDebris(material, low) {
  const count = low ? 120 : 420
  const group = new THREE.Group()
  const poses = new Float32Array(count * 16), colours = new Float32Array(count * 3), trim = new Uint8Array(count)
  let gone = false
  const batches = {}
  function add(g, cap) {
    const mesh = new THREE.InstancedMesh(g, material, cap)
    mesh.castShadow = !low
    mesh.frustumCulled = false
    mesh.name = 'chip-' + g.name
    mesh.count = 0
    group.add(mesh)
    batches[g.name] = mesh
  }
  const masonry = ['brick', 'slab', 'sheet', 'lump', 'shard', 'plank']
  const car = ['trim', 'shard', 'sheet']
  const colour = new THREE.Color(), pose = new THREE.Matrix4()
  function flush() {
    for (const mesh of group.children) mesh.count = 0
    for (let i = 0; i < count; i++) {
      // world.js keeps an expired slot at scale 0.0001. Cull it entirely.
      const offset = i * 16
      if (poses[offset] ** 2 + poses[offset + 1] ** 2 + poses[offset + 2] ** 2 < 1e-6) continue
      const shapes = trim[i] ? car : masonry
      const mesh = batches.fallback || batches[shapes[i % shapes.length]]
      const j = mesh.count++
      mesh.setMatrixAt(j, pose.fromArray(poses, i * 16))
      if (mesh.geometry.name === 'shard') colour.setHex(0xbce4eb)
      else if (mesh.geometry.name === 'plank') colour.setHex(0xa98258)
      else colour.fromArray(colours, i * 3)
      mesh.setColorAt(j, colour)
    }
    for (const mesh of group.children) if (mesh.count) mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
  }
  function clear() {
    for (const mesh of [...group.children]) {
      group.remove(mesh)
      delete batches[mesh.geometry.name]
      mesh.geometry.dispose()
      mesh.dispose()
    }
  }
  const fallback = new THREE.BoxGeometry(0.24, 0.15, 0.32)
  fallback.name = 'fallback'
  add(fallback, count)
  group.count = count
  group.setMatrixAt = (i, matrix) => matrix.toArray(poses, 16 * i)
  group.setColorAt = (i, c, isTrim = false) => { c.toArray(colours, 3 * i); trim[i] = isTrim }
  // Colour changes are published with the pose on that same physics step.
  group.instanceColor = { needsUpdate: false }
  group.instanceMatrix = { set needsUpdate(value) { if (value) flush() } }
  group.dispose = () => { gone = true; clear() }
  group.ready = low ? Promise.resolve(false) : streetPack('debris-props').then(pack => {
    if (gone || [...masonry, ...car].some(name => !pack.some(g => g.name === name))) {
      for (const g of pack) g.dispose()
      return false
    }
    clear()
    for (const g of pack) {
      if (g.name === 'heap') g.dispose()
      else add(g, Math.ceil(count / 3) + Math.ceil(count / 6))
    }
    flush()
    return true
  }).catch(() => false)
  return group
}
