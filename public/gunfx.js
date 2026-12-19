// What a shot looks like (gunplay.js decides what it does). A muzzle flash, a tracer streak, and what the
// round finds at the far end: sparks off metal, a glint of glass, a puff of dust off the road, a wall or a
// tyre. Nothing at all off a person: a person who is hit falls (gunplay.js 'down'), with no blood, and that
// is the host's walker, not an effect here.
// Three draws for the whole scene, however many guns: the flashes (additive triangles), the tracers and
// glints (additive lines) and the dust (points, normal blending). The simulation is small typed arrays.
//
//   const fx = createGunFx(scene, { sparks, random, flashes = 24, streaks = 96, dust = 160 })
//     sparks   a sparks.js instance: metal hits throw sparks through it (optional)
//   fx.shot({ from: [x, y, z], to: [x, y, z], hit, tracer = true, speed = TRACER })
//     from     the muzzle (muzzleOf() for a gun out of a car window)
//     to       where the round stops: the hit point, or RANGE m along the aim
//     hit      'metal' | 'glass' | 'tyre' | 'ground' | 'wall' | 'person' | null (a miss: nothing at the end)
//   fx.frame(dt)        move and fade everything; once a frame
//   fx.light            0..1: how bright the newest flash is now, for one shared point light at fx.lightAt
//   fx.lightAt          [x, y, z] of the newest flash
//   fx.count            { flashes, streaks, dust } alive now
//   fx.meshes, fx.dispose()
//
//   muzzleOf(car, aim, { side })   the muzzle of a pistol held out of a car's window:
//       car { x, y = 0, z, h }, aim (radians, gunplay.js heading), side +1 driver (right: South African cars
//       are right-hand drive) or -1 passenger -> [x, y, z]
//   endOf(from, aim, range = RANGE, rise = 0)   the point a shot along heading `aim` stops at with no hit
import * as THREE from './three.module.min.js'

const { min, max, sin, cos, hypot, PI } = Math
export const FLASH = 0.06 // seconds a muzzle flash lasts
export const TRACER = 340 // metres a second a tracer is drawn at (slower than a round, so it can be seen)
export const STREAK = 2.2 // metres of tracer
export const RANGE = 80 // gunplay.js RANGE
export const DUST = [0.5, 1.1] // seconds a dust mote lives
const KINDS = ['metal', 'glass', 'tyre', 'ground', 'wall', 'person']
const VERTS = 48 // a flash: 2 flame quads (12 vertices) and a 12-triangle star (36)
const DARK = [0, 0, 0]

export function muzzleOf(car, aim, { side = 1 } = {}) {
  const h = car.h ?? 0, fx = sin(h), fz = -cos(h), rx = cos(h), rz = sin(h)
  // The window, then 0.45 m out along the aim: the hand is outside the car.
  const wx = car.x + rx * 0.92 * side + fx * 0.25, wz = car.z + rz * 0.92 * side + fz * 0.25
  return [wx + sin(aim) * 0.45, (car.y ?? 0) + 1.22, wz - cos(aim) * 0.45]
}
export const endOf = (from, aim, range = RANGE, rise = 0) => [from[0] + sin(aim) * range, from[1] + rise, from[2] - cos(aim) * range]

// A soft round dot for the dust, made without a canvas: white, alpha falling off from the middle.
function softDot(n = 32) {
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const r = hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2), o = (y * n + x) * 4
      data[o] = data[o + 1] = data[o + 2] = 255
      data[o + 3] = Math.round(255 * max(0, 1 - r) ** 1.6)
    }
  const tex = new THREE.DataTexture(data, n, n)
  tex.needsUpdate = true
  return tex
}

export function createGunFx(scene, { sparks = null, random = Math.random, flashes = 24, streaks = 96, dust = 160 } = {}) {
  // Flashes: two crossed flame quads along the aim and a six-pointed star across it (a fan, hot in the
  // middle and dark at its points), additive: 16 triangles a flash.
  const F = flashes
  const fAge = new Float32Array(F).fill(1), fLife = new Float32Array(F).fill(0), fSeed = new Float32Array(F)
  const fPos = new Float32Array(F * 3), fDir = new Float32Array(F * 3)
  let fNext = 0
  const fGeo = new THREE.BufferGeometry()
  const fPosition = new THREE.BufferAttribute(new Float32Array(F * VERTS * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const fColour = new THREE.BufferAttribute(new Float32Array(F * VERTS * 3), 3).setUsage(THREE.DynamicDrawUsage)
  fGeo.setAttribute('position', fPosition)
  fGeo.setAttribute('color', fColour)
  fGeo.setDrawRange(0, 0)
  const fMat = new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false })
  const fMesh = new THREE.Mesh(fGeo, fMat)
  // Streaks: tracers and glass glints, additive lines.
  const S = streaks
  const sAge = new Float32Array(S).fill(1), sLife = new Float32Array(S).fill(0), sKind = new Uint8Array(S)
  const sFrom = new Float32Array(S * 3), sTo = new Float32Array(S * 3), sVel = new Float32Array(S * 3), sHit = new Uint8Array(S)
  let sNext = 0
  const sGeo = new THREE.BufferGeometry()
  const sPosition = new THREE.BufferAttribute(new Float32Array(S * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const sColour = new THREE.BufferAttribute(new Float32Array(S * 6), 3).setUsage(THREE.DynamicDrawUsage)
  sGeo.setAttribute('position', sPosition)
  sGeo.setAttribute('color', sColour)
  sGeo.setDrawRange(0, 0)
  const sMat = new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false })
  const sMesh = new THREE.LineSegments(sGeo, sMat)
  // Dust: soft points, normal blending, fading.
  const D = dust
  const dAge = new Float32Array(D).fill(1), dLife = new Float32Array(D).fill(0)
  const dPos = new Float32Array(D * 3), dVel = new Float32Array(D * 3), dTone = new Float32Array(D)
  let dNext = 0
  const dGeo = new THREE.BufferGeometry()
  const dPosition = new THREE.BufferAttribute(new Float32Array(D * 3), 3).setUsage(THREE.DynamicDrawUsage)
  const dColour = new THREE.BufferAttribute(new Float32Array(D * 4), 4).setUsage(THREE.DynamicDrawUsage)
  dGeo.setAttribute('position', dPosition)
  dGeo.setAttribute('color', dColour)
  dGeo.setDrawRange(0, 0)
  const dMat = new THREE.PointsMaterial({ size: 0.26, map: softDot(), vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true })
  const dMesh = new THREE.Points(dGeo, dMat)
  const meshes = [fMesh, sMesh, dMesh]
  for (const [m, name, order] of [[fMesh, 'gun-flash', 5], [sMesh, 'gun-streaks', 5], [dMesh, 'gun-dust', 3]]) {
    m.name = name
    m.frustumCulled = false
    m.renderOrder = order
    m.visible = false
    scene?.add(m)
  }

  let light = 0, newest = -1
  const lightAt = [0, 0, 0]

  function puff(x, y, z, n, tone, spread = 1) {
    for (let i = 0; i < n; i++) {
      const j = dNext
      dNext = (dNext + 1) % D
      dPos[j * 3] = x; dPos[j * 3 + 1] = y; dPos[j * 3 + 2] = z
      const a = random() * 2 * PI, s = (0.4 + random() * 1.4) * spread
      dVel[j * 3] = cos(a) * s; dVel[j * 3 + 1] = 0.3 + random() * 1.3 * spread; dVel[j * 3 + 2] = sin(a) * s
      dAge[j] = 0
      dLife[j] = DUST[0] + (DUST[1] - DUST[0]) * random()
      dTone[j] = tone * (0.85 + random() * 0.3)
    }
  }
  function glint(x, y, z, n) {
    for (let i = 0; i < n; i++) {
      const j = sNext
      sNext = (sNext + 1) % S
      sKind[j] = 1
      sFrom[j * 3] = x; sFrom[j * 3 + 1] = y; sFrom[j * 3 + 2] = z
      const a = random() * 2 * PI, s = 1.5 + random() * 3
      sVel[j * 3] = cos(a) * s; sVel[j * 3 + 1] = 1 + random() * 2.5; sVel[j * 3 + 2] = sin(a) * s
      sAge[j] = 0
      sLife[j] = 0.25 + random() * 0.35
    }
  }
  // What a round finds at the end of its flight. Never anything off a person.
  function land(kind, x, y, z, dx, dz) {
    if (kind === 'metal') {
      sparks?.emit?.(x, y, z, -dx, -dz, 0.55)
      puff(x, y, z, 3, 0.55, 0.6)
    } else if (kind === 'glass') {
      glint(x, y, z, 7)
    } else if (kind === 'tyre') {
      puff(x, y, z, 7, 0.22, 0.8)
    } else if (kind === 'ground' || kind === 'wall') {
      puff(x, y, z, 6, kind === 'ground' ? 0.62 : 0.72, 1)
    }
  }

  function shot({ from, to, hit = null, tracer = true, speed = TRACER } = {}) {
    if (!Array.isArray(from) || !Array.isArray(to) || !Number.isFinite(from[0] + from[1] + from[2] + to[0] + to[1] + to[2])) return false
    const kind = KINDS.includes(hit) ? hit : null
    const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2], d = hypot(dx, dy, dz) || 1
    // The flash.
    const f = fNext
    fNext = (fNext + 1) % F
    fPos.set(from, f * 3)
    fDir[f * 3] = dx / d; fDir[f * 3 + 1] = dy / d; fDir[f * 3 + 2] = dz / d
    fAge[f] = 0
    fLife[f] = FLASH * (0.8 + random() * 0.4)
    fSeed[f] = random()
    newest = f
    lightAt[0] = from[0]; lightAt[1] = from[1]; lightAt[2] = from[2]
    light = 1
    // The tracer, landing whatever it hits when it gets there; with no tracer the hit lands at once.
    if (tracer) {
      const j = sNext
      sNext = (sNext + 1) % S
      sKind[j] = 0
      sFrom.set(from, j * 3)
      sTo.set(to, j * 3)
      sHit[j] = kind ? KINDS.indexOf(kind) + 1 : 0
      sAge[j] = 0
      sLife[j] = d / max(20, speed) + 0.02
    } else if (kind) land(kind, to[0], to[1], to[2], dx / d, dz / d)
    return true
  }

  // A quad from four corners into the flash buffer: a and d at the muzzle (colour near), b and c at the
  // tip (colour far).
  function quad(p, c, o, a, b, cc, dd, near, far) {
    for (const [v, col] of [[a, near], [b, far], [cc, far], [a, near], [cc, far], [dd, near]]) {
      p[o] = v[0]; p[o + 1] = v[1]; p[o + 2] = v[2]
      c[o] = col[0]; c[o + 1] = col[1]; c[o + 2] = col[2]
      o += 3
    }
    return o
  }
  function tri(p, c, o, a, b, cc, ca, cb) {
    for (const [v, col] of [[a, ca], [b, cb], [cc, cb]]) {
      p[o] = v[0]; p[o + 1] = v[1]; p[o + 2] = v[2]
      c[o] = col[0]; c[o + 1] = col[1]; c[o + 2] = col[2]
      o += 3
    }
    return o
  }

  function frame(dt) {
    const t = max(0, min(0.1, Number(dt) || 0))
    // Flashes.
    let o = 0, nf = 0
    const fp = fPosition.array, fc = fColour.array
    for (let f = 0; f < F; f++) {
      if (fAge[f] >= fLife[f]) continue
      fAge[f] += t
      if (fAge[f] >= fLife[f]) continue
      nf++
      const k = 1 - fAge[f] / fLife[f], len = 0.32 + 0.22 * fSeed[f], w = 0.09 + 0.05 * fSeed[f]
      const px = fPos[f * 3], py = fPos[f * 3 + 1], pz = fPos[f * 3 + 2]
      const ax = fDir[f * 3], ay = fDir[f * 3 + 1], az = fDir[f * 3 + 2]
      // Two axes across the aim.
      let ux = -az, uz = ax, ul = hypot(ux, uz) || 1
      ux /= ul; uz /= ul
      const vx = ay * uz, vy = az * ux - ax * uz, vz = -ay * ux
      // Yellow-white at the muzzle, orange, and a dull red at the flame's tip; the first frame hottest.
      const hot = [1.15 * k, 0.86 * k, 0.42 * k], warm = [0.95 * k, 0.42 * k, 0.08 * k], tipC = [0.28 * k, 0.06 * k, 0]
      const tip = [px + ax * len, py + ay * len, pz + az * len]
      // Along the aim: a flame-shaped quad in each plane, wide at the muzzle, narrow at the tip.
      for (const [sx, sy, sz] of [[ux, 0, uz], [vx, vy, vz]]) {
        o = quad(fp, fc, o,
          [px + sx * w, py + sy * w, pz + sz * w], [tip[0] + sx * w * 0.25, tip[1] + sy * w * 0.25, tip[2] + sz * w * 0.25],
          [tip[0] - sx * w * 0.25, tip[1] - sy * w * 0.25, tip[2] - sz * w * 0.25], [px - sx * w, py - sy * w, pz - sz * w], warm, tipC)
      }
      // Across the aim: a six-pointed star round the muzzle, turned by the seed, its points dark.
      const centre = [px + ax * 0.03, py + ay * 0.03, pz + az * 0.03], rim = []
      for (let q = 0; q < 12; q++) {
        const a = fSeed[f] * 6.283 + (q * PI) / 6, rr = w * (q % 2 ? 0.6 : 1.6 + 0.8 * fSeed[f])
        const ca = cos(a) * rr, sa = sin(a) * rr
        rim.push([px + ux * ca + vx * sa, py + vy * sa, pz + uz * ca + vz * sa])
      }
      for (let q = 0; q < 12; q++) o = tri(fp, fc, o, centre, rim[q], rim[(q + 1) % 12], hot, DARK)
    }
    fGeo.setDrawRange(0, o / 3)
    if (o) { fPosition.needsUpdate = true; fColour.needsUpdate = true }
    fMesh.visible = o > 0
    light = newest >= 0 && fAge[newest] < fLife[newest] ? 1 - fAge[newest] / fLife[newest] : 0
    // Tracers and glints.
    o = 0
    let ns = 0
    const sp = sPosition.array, sc = sColour.array
    for (let j = 0; j < S; j++) {
      if (sAge[j] >= sLife[j]) continue
      sAge[j] += t
      const i3 = j * 3
      if (sKind[j] === 0) {
        const fx0 = sFrom[i3], fy0 = sFrom[i3 + 1], fz0 = sFrom[i3 + 2]
        const dx = sTo[i3] - fx0, dy = sTo[i3 + 1] - fy0, dz = sTo[i3 + 2] - fz0, d = hypot(dx, dy, dz) || 1
        if (sAge[j] >= sLife[j]) {
          if (sHit[j]) land(KINDS[sHit[j] - 1], sTo[i3], sTo[i3 + 1], sTo[i3 + 2], dx / d, dz / d)
          continue
        }
        const head = min(1, sAge[j] / max(1e-3, sLife[j] - 0.02)), tail = max(0, head - STREAK / d)
        sp[o] = fx0 + dx * head; sp[o + 1] = fy0 + dy * head; sp[o + 2] = fz0 + dz * head
        sp[o + 3] = fx0 + dx * tail; sp[o + 4] = fy0 + dy * tail; sp[o + 5] = fz0 + dz * tail
        sc[o] = 2.2; sc[o + 1] = 1.7; sc[o + 2] = 0.9
        sc[o + 3] = 0.25; sc[o + 4] = 0.15; sc[o + 5] = 0.05
      } else {
        if (sAge[j] >= sLife[j]) continue
        sVel[i3 + 1] -= 9.8 * t
        sFrom[i3] += sVel[i3] * t; sFrom[i3 + 1] += sVel[i3 + 1] * t; sFrom[i3 + 2] += sVel[i3 + 2] * t
        const k = 1 - sAge[j] / sLife[j], twinkle = 0.5 + 0.5 * sin(sAge[j] * 60 + j)
        sp[o] = sFrom[i3]; sp[o + 1] = sFrom[i3 + 1]; sp[o + 2] = sFrom[i3 + 2]
        sp[o + 3] = sFrom[i3] - sVel[i3] * 0.012; sp[o + 4] = sFrom[i3 + 1] - sVel[i3 + 1] * 0.012; sp[o + 5] = sFrom[i3 + 2] - sVel[i3 + 2] * 0.012
        const g = 0.9 * k * twinkle
        sc[o] = g; sc[o + 1] = g * 1.05; sc[o + 2] = g * 1.15
        sc[o + 3] = g * 0.3; sc[o + 4] = g * 0.32; sc[o + 5] = g * 0.36
      }
      ns++
      o += 6
    }
    sGeo.setDrawRange(0, o / 3)
    if (o) { sPosition.needsUpdate = true; sColour.needsUpdate = true }
    sMesh.visible = o > 0
    // Dust.
    let nd = 0
    const dp = dPosition.array, dc = dColour.array
    for (let j = 0; j < D; j++) {
      if (dAge[j] >= dLife[j]) continue
      dAge[j] += t
      if (dAge[j] >= dLife[j]) continue
      const i3 = j * 3, drag = 1 - 3 * t
      dVel[i3] *= drag; dVel[i3 + 2] *= drag; dVel[i3 + 1] = dVel[i3 + 1] * drag - 0.6 * t
      dPos[i3] += dVel[i3] * t; dPos[i3 + 1] += dVel[i3 + 1] * t; dPos[i3 + 2] += dVel[i3 + 2] * t
      const k = 1 - dAge[j] / dLife[j], tone = dTone[j]
      dp[nd * 3] = dPos[i3]; dp[nd * 3 + 1] = dPos[i3 + 1]; dp[nd * 3 + 2] = dPos[i3 + 2]
      dc[nd * 4] = tone * 0.95; dc[nd * 4 + 1] = tone * 0.88; dc[nd * 4 + 2] = tone * 0.78; dc[nd * 4 + 3] = 0.6 * k
      nd++
    }
    dGeo.setDrawRange(0, nd)
    if (nd) { dPosition.needsUpdate = true; dColour.needsUpdate = true }
    dMesh.visible = nd > 0
    return nf + ns + nd
  }

  return {
    shot,
    frame,
    meshes,
    get light() { return light },
    lightAt,
    get count() {
      let flashes = 0, streaks = 0, motes = 0
      for (let f = 0; f < F; f++) if (fAge[f] < fLife[f]) flashes++
      for (let j = 0; j < S; j++) if (sAge[j] < sLife[j]) streaks++
      for (let j = 0; j < D; j++) if (dAge[j] < dLife[j]) motes++
      return { flashes, streaks, dust: motes }
    },
    dispose() {
      for (const m of meshes) {
        scene?.remove(m)
        m.geometry.dispose()
        m.material.map?.dispose()
        m.material.dispose()
      }
    },
  }
}
