// Sparks where metal drags on metal: a car scraping past another (closecalls.js scrape), a door along a
// barrier, a bumper on the tar. Short bright streaks, white-yellow cooling to orange, that fly back from
// the scraping car, fall, skip once off the road and die within half a second. Sparks only: never flame.
// One LineSegments draw for the whole scene, additive; the simulation is a small ring of typed arrays.
//
//   const sparks = createSparks(scene, { capacity = 320, random = Math.random })
//   sparks.emit(x, y, z, dx, dz, strength = 1)
//       x, y, z  the contact point in world metres
//       dx, dz   the way the scraping car is moving (any length): the sparks stream back from it
//       strength 0..1: how hard the scrape is (closecalls.js scrape); more and faster sparks
//   sparks.frame(dt)   move, fall and fade them; call once a frame
//   sparks.count       sparks alive now
//   sparks.mesh        the LineSegments, for a host that wants to hide it
//   sparks.dispose()
import * as THREE from './three.module.min.js'

const { min, max, hypot, sqrt } = Math
export const LIFE = [0.2, 0.55] // seconds a spark lives
export const GRAVITY = 9.8
const STREAK = 0.028 // seconds of travel each streak shows behind its head

export function createSparks(scene, { capacity = 320, random = Math.random } = {}) {
  const px = new Float32Array(capacity), py = new Float32Array(capacity), pz = new Float32Array(capacity)
  const vx = new Float32Array(capacity), vy = new Float32Array(capacity), vz = new Float32Array(capacity)
  const age = new Float32Array(capacity), life = new Float32Array(capacity), floor = new Float32Array(capacity)
  const bounced = new Uint8Array(capacity)
  let next = 0, alive = 0
  life.fill(0)
  age.fill(1)

  const position = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const colour = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', colour)
  geometry.setDrawRange(0, 0)
  const material = new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false })
  const mesh = new THREE.LineSegments(geometry, material)
  mesh.name = 'sparks'
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  scene?.add(mesh)

  function emit(x, y, z, dx = 0, dz = 0, strength = 1) {
    const k = max(0, min(1, Number(strength) || 0))
    if (!(k > 0) || !Number.isFinite(x + y + z)) return 0
    const d = hypot(dx, dz) || 1, bx = -dx / d, bz = -dz / d
    const n = Math.round(3 + 12 * k)
    for (let i = 0; i < n; i++) {
      const j = next
      next = (next + 1) % capacity
      const speed = 2 + 6 * k * (0.4 + 0.6 * random()), side = (random() - 0.5) * 4 * (0.5 + k)
      px[j] = x; py[j] = y; pz[j] = z
      vx[j] = bx * speed - bz * side
      vz[j] = bz * speed + bx * side
      vy[j] = 0.4 + 2.6 * random() * (0.4 + 0.6 * k)
      age[j] = 0
      life[j] = LIFE[0] + (LIFE[1] - LIFE[0]) * random()
      floor[j] = y - 0.35
      bounced[j] = 0
    }
    return n
  }

  function frame(dt) {
    const t = max(0, min(0.1, Number(dt) || 0))
    const p = position.array, c = colour.array
    let o = 0
    alive = 0
    for (let j = 0; j < capacity; j++) {
      if (age[j] >= life[j]) continue
      age[j] += t
      if (age[j] >= life[j]) continue
      vy[j] -= GRAVITY * t
      const drag = 1 - 2.2 * t
      vx[j] *= drag; vz[j] *= drag
      px[j] += vx[j] * t; py[j] += vy[j] * t; pz[j] += vz[j] * t
      // Skip once off the road, then die on the next touch.
      if (py[j] < floor[j]) {
        if (bounced[j]) { age[j] = life[j]; continue }
        py[j] = floor[j]; vy[j] = -vy[j] * 0.3; vx[j] *= 0.6; vz[j] *= 0.6; bounced[j] = 1
      }
      alive++
      const f = age[j] / life[j], heat = 1 - f
      // White-yellow when fresh, orange, then a dull red as it cools; the tail fainter than the head.
      const r = 1.6 * heat + 0.25, g = 1.3 * heat * heat + 0.05, b = 0.8 * heat * heat * heat
      const len = STREAK * (1 + 0.5 * sqrt(vx[j] * vx[j] + vz[j] * vz[j]) / 6)
      p[o] = px[j]; p[o + 1] = py[j]; p[o + 2] = pz[j]
      p[o + 3] = px[j] - vx[j] * len; p[o + 4] = py[j] - vy[j] * len; p[o + 5] = pz[j] - vz[j] * len
      c[o] = r; c[o + 1] = g; c[o + 2] = b
      c[o + 3] = r * 0.25; c[o + 4] = g * 0.2; c[o + 5] = b * 0.1
      o += 6
    }
    geometry.setDrawRange(0, o / 3)
    if (o) {
      position.addUpdateRange?.(0, o)
      colour.addUpdateRange?.(0, o)
      position.needsUpdate = true
      colour.needsUpdate = true
    }
    mesh.visible = o > 0
    return alive
  }

  return {
    emit,
    frame,
    mesh,
    get count() { return alive },
    dispose() {
      scene?.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}
