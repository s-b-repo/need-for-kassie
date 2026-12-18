// What is left where a building stood: a modelled mound of broken slabs, beams and bent
// reinforcing steel (the 'heap' in assets/debris-props, made by tools/street_assets.py), laid
// over the footprint. One instanced draw for every heap in sight.
//
//   const heaps = createHeaps(scene, { low })
//   heaps.settle(b, t)      while a building falls (t 0 → 1) and when a fallen one streams in (t = 1)
//   heaps.drop(b)           its tile has gone, or it has been rebuilt
//   heaps.clear()  heaps.dispose()
//
// The mound stays inside the outline and no higher than the 2.4 m the driving model allows for.
import * as THREE from './three.module.min.js'
import { streetPack } from './streetPack.js'

const { hypot, min, max, abs, sin, floor, sqrt } = Math
const MASONRY = [0xb9ad98, 0x9a4f3a, 0x8f9196, 0xd9cfb8, 0x6f7479, 0x7c4636].map((h) => new THREE.Color(h))
const TOP = 0.92 // height of the unit heap, from debris-props.json

// The box the mound is fitted to: centre, the direction of the longest wall, and the size along
// and across it, shrunk so that an L or a T shaped outline still holds the whole mound.
export function footing(b) {
  const p = b.pts, n = p.length / 2
  let best = 0, ux = 1, uz = 0, area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = p[2 * j] - p[2 * i], dz = p[2 * j + 1] - p[2 * i + 1], l = hypot(dx, dz)
    if (l > best) { best = l; ux = dx / l; uz = dz / l }
    area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
  }
  area = abs(area) / 2
  let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity
  for (let i = 0; i < n; i++) {
    const a = p[2 * i] * ux + p[2 * i + 1] * uz, c = -p[2 * i] * uz + p[2 * i + 1] * ux
    a0 = min(a0, a); a1 = max(a1, a); c0 = min(c0, c); c1 = max(c1, c)
  }
  const along = a1 - a0, across = c1 - c0, ma = (a0 + a1) / 2, mc = (c0 + c1) / 2
  const fill = along * across > 0 ? area / (along * across) : 0
  const keep = max(0.5, min(0.94, 0.94 * sqrt(fill)))
  return { x: ma * ux - mc * uz, z: ma * uz + mc * ux, ux, uz, along: along * keep, across: across * keep, area, height: min(2.4, 0.45 + 0.045 * (b.h ?? 6)) }
}

export function createHeaps(scene, { low = false, cap = low ? 8 : 24, base, stamp = '' } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.02 })
  material.customProgramCacheKey = () => 'kassie-rubble-heap'
  material.onBeforeCompile = (s) => {
    // paint.rgb is the baked shade, squared on the way in. Alpha says whether the face takes the
    // colour of its building (masonry) or keeps its own (rusted steel).
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 paint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n  vColor = paint.rgb * paint.rgb * (paint.a > 0.07 ? vColor : vec3(1.0));\n#endif')
  }
  const slots = [] // slot -> building
  const where = new Map() // building -> slot
  const m = new THREE.Matrix4(), tint = new THREE.Color()
  let mesh = null, gone = false, next = 0
  const pending = new Map() // building -> t, kept until the model has loaded
  const ready = streetPack('debris-props', base, stamp ? '?v=' + stamp : '').then((pack) => {
    for (const g of pack) if (g.name !== 'heap') g.dispose()
    const heap = pack.find((g) => g.name === 'heap')
    if (gone || !heap) { heap?.dispose(); gone = true; pending.clear(); return false }
    mesh = new THREE.InstancedMesh(heap, material, cap)
    mesh.name = 'rubble-heaps'
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = !low
    mesh.setColorAt(0, tint.set(0xffffff))
    scene.add(mesh)
    for (const [b, t] of pending) settle(b, t)
    pending.clear()
    return true
  }).catch(() => { gone = true; pending.clear(); return false })

  function write(slot, b, t) {
    const f = b.heap ??= footing(b)
    const sy = (f.height * max(0.02, min(1, t))) / TOP
    // Columns: along the longest wall, up, across.
    m.set(f.ux * f.along, 0, -f.uz * f.across, f.x, 0, sy, 0, (b.low ?? b.g ?? 0) - 0.05, f.uz * f.along, 0, f.ux * f.across, f.z, 0, 0, 0, 1)
    mesh.setMatrixAt(slot, m)
    mesh.instanceMatrix.needsUpdate = true
  }
  function settle(b, t = 1) {
    if (gone || !b?.pts || b.pts.length < 6) return false
    if (b.made) return false // a garden wall leaves bricks, not a mound
    if (!mesh) { pending.set(b, t); return true }
    let slot = where.get(b)
    if (slot === undefined) {
      const f = b.heap ??= footing(b)
      if (f.area < 18 || min(f.along, f.across) < 2.5) return false
      // Full: the oldest heap gives up its place.
      slot = slots.length < cap ? slots.length : next++ % cap
      if (slots[slot]) where.delete(slots[slot])
      slots[slot] = b
      where.set(b, slot)
      mesh.count = slots.length
      const h = sin(b.pts[0] * 12.9898 + b.pts[1] * 78.233) * 43758.5453
      mesh.setColorAt(slot, tint.copy(MASONRY[floor((h - floor(h)) * MASONRY.length)]).multiplyScalar(1.1))
      mesh.instanceColor.needsUpdate = true
    }
    write(slot, b, t)
    return true
  }
  function drop(b) {
    pending.delete(b)
    const slot = where.get(b)
    if (slot === undefined || !mesh) return
    where.delete(b)
    const last = slots.length - 1, moved = slots[last]
    slots.pop()
    if (slot !== last) {
      slots[slot] = moved
      where.set(moved, slot)
      mesh.getMatrixAt(last, m); mesh.setMatrixAt(slot, m)
      mesh.getColorAt(last, tint); mesh.setColorAt(slot, tint)
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true
    }
    mesh.count = slots.length
    next = 0
  }
  return {
    ready, settle, drop,
    get count() { return slots.length },
    clear() { pending.clear(); where.clear(); slots.length = 0; next = 0; if (mesh) mesh.count = 0 },
    dispose() {
      gone = true
      pending.clear(); where.clear(); slots.length = 0
      if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); mesh.dispose() }
      material.dispose()
    },
  }
}
