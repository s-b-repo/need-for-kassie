// Persistent tyre skidmarks & rear-tyre wet-road / gravel / snow spray plumes (2 draw calls total).
// Zero per-frame heap allocations: pre-allocated dynamic ring buffers for left & right rear ribbons
// and rear-wheel rooster-tail mist particles.
//
//   const skids = createSkidmarks(scene, { low })
//   skids.update(dt, { time, x, y, z, heading, vx, vz, speed, slip, braking, handbrake, air,
//                      track, rear, wet, snow, offRoad, night, taillight })
//   skids.clear()
//   skids.dispose()
import * as THREE from './three.module.min.js'

const { sin, cos, abs, min, max, hypot, random } = Math

// Surface-aware skidmark styling: dark rubber on dry tar, warm red-earth rut off-road, cleared dark
// water track on rain-soaked asphalt, and slushy packed rut on snow.
export function surfaceMarkStyle({ offRoad = false, wet = 0, snow = 0 } = {}) {
  const w = min(1, max(0, Number(wet) || 0))
  const s = min(1, max(0, Number(snow) || 0))
  if (s > 0.25) return { color: [0.16, 0.18, 0.22], opacity: 0.42 + 0.18 * s, width: 0.3 }
  if (offRoad) return { color: [0.22, 0.13, 0.07], opacity: 0.58, width: 0.28 }
  if (w > 0.35) return { color: [0.03, 0.04, 0.06], opacity: 0.34 + 0.18 * (1 - w), width: 0.26 }
  return { color: [0.025, 0.026, 0.03], opacity: 0.68, width: 0.24 }
}

const MARK_VERT = /* glsl */ `
attribute vec3 aColor;
attribute vec2 aStamp; // x: birthTime, y: opacity
varying vec2 vUv;
varying vec3 vCol;
varying vec2 vStamp;
varying float vCamDist;
void main() {
  vUv = uv;
  vCol = aColor;
  vStamp = aStamp;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vCamDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`

const MARK_FRAG = /* glsl */ `
uniform float uTime;
uniform float uFadeStart;
uniform float uFadeEnd;
varying vec2 vUv;
varying vec3 vCol;
varying vec2 vStamp;
varying float vCamDist;
void main() {
  if (vStamp.y <= 0.004) discard;
  float age = uTime - vStamp.x;
  float ageFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, age);
  if (ageFade <= 0.004) discard;
  float distFade = 1.0 - smoothstep(75.0, 125.0, vCamDist);
  // Dual tyre-tread edge profile with subtle longitudinal grooves across the tyre contact patch.
  float across = abs(vUv.x * 2.0 - 1.0);
  float edge = 1.0 - smoothstep(0.64, 1.0, across);
  float groove = 0.78 + 0.22 * cos(vUv.x * 18.8495);
  float a = vStamp.y * ageFade * distFade * edge * groove;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vCol, a);
}`

const SPRAY_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aTint;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vAlpha = aAlpha;
  vTint = aTint;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * (270.0 / max(1.5, -mv.z)), 2.0, 88.0);
}`

const SPRAY_FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vTint;
void main() {
  if (vAlpha <= 0.004) discard;
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 >= 1.0) discard;
  float soft = exp(-r2 * 3.1) * (1.0 - smoothstep(0.65, 1.0, sqrt(r2)));
  float a = soft * vAlpha;
  if (a <= 0.004) discard;
  gl_FragColor = vec4(vTint, a);
}`

export function createSkidmarks(scene, { low = false, maxSegments = low ? 180 : 420, maxSpray = low ? 36 : 104 } = {}) {
  // ---- Skidmark ring buffer (1 draw) ----
  const verts = maxSegments * 4
  const mPos = new Float32Array(verts * 3)
  const mUv = new Float32Array(verts * 2)
  const mCol = new Float32Array(verts * 3)
  const mStamp = new Float32Array(verts * 2)
  const mIdx = new Uint16Array(maxSegments * 6)
  for (let i = 0; i < maxSegments; i++) {
    const v = i * 4, o = i * 6
    mIdx[o] = v; mIdx[o + 1] = v + 1; mIdx[o + 2] = v + 2
    mIdx[o + 3] = v; mIdx[o + 4] = v + 2; mIdx[o + 5] = v + 3
    mUv[v * 2] = 0; mUv[v * 2 + 1] = 0
    mUv[(v + 1) * 2] = 1; mUv[(v + 1) * 2 + 1] = 0
    mUv[(v + 2) * 2] = 1; mUv[(v + 2) * 2 + 1] = 1
    mUv[(v + 3) * 2] = 0; mUv[(v + 3) * 2 + 1] = 1
  }
  const marksGeo = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(mPos, 3).setUsage(THREE.DynamicDrawUsage)
  const uvAttr = new THREE.BufferAttribute(mUv, 2)
  const colAttr = new THREE.BufferAttribute(mCol, 3).setUsage(THREE.DynamicDrawUsage)
  const stampAttr = new THREE.BufferAttribute(mStamp, 2).setUsage(THREE.DynamicDrawUsage)
  marksGeo.setAttribute('position', posAttr)
  marksGeo.setAttribute('uv', uvAttr)
  marksGeo.setAttribute('aColor', colAttr)
  marksGeo.setAttribute('aStamp', stampAttr)
  marksGeo.setIndex(new THREE.BufferAttribute(mIdx, 1))
  marksGeo.setDrawRange(0, 0)

  const marksMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFadeStart: { value: 13 }, uFadeEnd: { value: 22 } },
    vertexShader: MARK_VERT,
    fragmentShader: MARK_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -4,
  })
  const marksMesh = new THREE.Mesh(marksGeo, marksMat)
  marksMesh.name = 'tyre-skidmarks'
  marksMesh.frustumCulled = false
  marksMesh.renderOrder = -1
  marksMesh.visible = false

  // ---- Wet/gravel/snow tyre spray Points (1 draw) ----
  const pPos = new Float32Array(maxSpray * 3)
  const pSize = new Float32Array(maxSpray)
  const pAlpha = new Float32Array(maxSpray)
  const pTint = new Float32Array(maxSpray * 3)
  const pPosAttr = new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage)
  const pSizeAttr = new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage)
  const pAlphaAttr = new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage)
  const pTintAttr = new THREE.BufferAttribute(pTint, 3).setUsage(THREE.DynamicDrawUsage)
  const sprayGeo = new THREE.BufferGeometry()
  sprayGeo.setAttribute('position', pPosAttr)
  sprayGeo.setAttribute('aSize', pSizeAttr)
  sprayGeo.setAttribute('aAlpha', pAlphaAttr)
  sprayGeo.setAttribute('aTint', pTintAttr)
  sprayGeo.setDrawRange(0, 0)

  const sprayMat = new THREE.ShaderMaterial({
    vertexShader: SPRAY_VERT,
    fragmentShader: SPRAY_FRAG,
    transparent: true,
    depthWrite: false,
  })
  const sprayMesh = new THREE.Points(sprayGeo, sprayMat)
  sprayMesh.name = 'tyre-spray-plume'
  sprayMesh.frustumCulled = false
  sprayMesh.renderOrder = 2
  sprayMesh.visible = false

  const group = new THREE.Group()
  group.name = 'skidmarks-fx'
  group.add(marksMesh, sprayMesh)
  scene?.add(group)

  // Pre-allocated contact points for rear-left (0) and rear-right (1) — zero per-frame allocations.
  const prev = [
    { active: false, x: 0, y: 0, z: 0 },
    { active: false, x: 0, y: 0, z: 0 },
  ]
  const sprayPool = Array.from({ length: maxSpray }, () => ({
    age: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0.4, maxA: 0.3, r: 0.8, g: 0.86, b: 0.92,
  }))
  let segHead = 0, segCount = 0, sprayHead = 0, sprayTimer = 0
  let prevSprayActive = 0, prevMarksCount = 0, disposed = false

  function writeQuad(ax, ay, az, bx, by, bz, nx, nz, halfW, time, cr, cg, cb, opacity) {
    const slot = segHead++ % maxSegments
    if (segCount < maxSegments) segCount++
    const v = slot * 4
    const ox = nx * halfW, oz = nz * halfW
    let o3 = v * 3, o2 = v * 2
    mPos[o3] = ax - ox; mPos[o3 + 1] = ay; mPos[o3 + 2] = az - oz
    mCol[o3] = cr; mCol[o3 + 1] = cg; mCol[o3 + 2] = cb
    mStamp[o2] = time; mStamp[o2 + 1] = opacity
    o3 += 3; o2 += 2
    mPos[o3] = ax + ox; mPos[o3 + 1] = ay; mPos[o3 + 2] = az + oz
    mCol[o3] = cr; mCol[o3 + 1] = cg; mCol[o3 + 2] = cb
    mStamp[o2] = time; mStamp[o2 + 1] = opacity
    o3 += 3; o2 += 2
    mPos[o3] = bx + ox; mPos[o3 + 1] = by; mPos[o3 + 2] = bz + oz
    mCol[o3] = cr; mCol[o3 + 1] = cg; mCol[o3 + 2] = cb
    mStamp[o2] = time; mStamp[o2 + 1] = opacity
    o3 += 3; o2 += 2
    mPos[o3] = bx - ox; mPos[o3 + 1] = by; mPos[o3 + 2] = bz - oz
    mCol[o3] = cr; mCol[o3 + 1] = cg; mCol[o3 + 2] = cb
    mStamp[o2] = time; mStamp[o2 + 1] = opacity
  }

  function emitSpray(x, y, z, vx, vy, vz, size, life, alpha, tr, tg, tb) {
    const p = sprayPool[sprayHead++ % maxSpray]
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz
    p.age = 0; p.life = life; p.size = size; p.maxA = alpha
    p.r = tr; p.g = tg; p.b = tb
  }

  function update(dt = 0.016, state = {}) {
    if (disposed) return { segments: 0, spray: 0 }
    const step = min(0.1, max(0, dt))
    const time = Number(state.time) || 0

    const speed = abs(Number(state.speed) || 0)
    const slip = abs(Number(state.slip) || 0)
    const wet = min(1, max(0, Number(state.wet) || 0))
    const snow = min(1, max(0, Number(state.snow) || 0))
    const night = min(1, max(0, Number(state.night) || 0))
    const offRoad = !!state.offRoad
    const air = !!state.air
    const heading = Number(state.heading) || 0
    const track = Number(state.track) || 1.65
    const rear = Number(state.rear) || 1.35
    const sh = sin(heading), ch = cos(heading)
    const carX = Number(state.x) || 0, carY = (Number(state.y) || 0) + 0.032, carZ = Number(state.z) || 0

    // Lay rear tyre skid ribbons when sliding, locking brakes, pulling handbrake, or carving snow/dirt.
    const intensity = air || speed < 2.2
      ? 0
      : max(
          slip > 0.14 ? min(1, (slip - 0.12) * 2.4) : 0,
          state.handbrake && speed > 3 ? 0.92 : 0,
          state.braking && speed > 13 ? min(0.85, (speed - 12) * 0.06) : 0,
          (snow > 0.25 || offRoad) && speed > 4 ? 0.42 : 0,
        )

    let marksDirty = false
    if (intensity > 0.06) {
      let cr, cg, cb, opacity, width
      if (snow > 0.25) { cr = 0.16; cg = 0.18; cb = 0.22; opacity = 0.42 + 0.18 * snow; width = 0.3 }
      else if (offRoad) { cr = 0.22; cg = 0.13; cb = 0.07; opacity = 0.58; width = 0.28 }
      else if (wet > 0.35) { cr = 0.03; cg = 0.04; cb = 0.06; opacity = 0.34 + 0.18 * (1 - wet); width = 0.26 }
      else { cr = 0.025; cg = 0.026; cb = 0.03; opacity = 0.68; width = 0.24 }
      const halfW = width * 0.5
      const op = opacity * intensity
      for (let wi = 0; wi < 2; wi++) {
        const side = wi === 0 ? -1 : 1
        const wx = carX - sh * rear + ch * (track * 0.48) * side
        const wz = carZ + ch * rear + sh * (track * 0.48) * side
        const last = prev[wi]
        if (last.active) {
          const dx = wx - last.x, dz = wz - last.z, dist = hypot(dx, dz)
          if (dist > 0.24 && dist < 4.5) {
            // Side normal perpendicular to the travel segment for crisp continuous ribbons.
            const nx = -dz / dist, nz = dx / dist
            writeQuad(last.x, last.y, last.z, wx, carY, wz, nx, nz, halfW, time, cr, cg, cb, op)
            marksDirty = true
            last.x = wx; last.y = carY; last.z = wz
          } else if (dist >= 4.5) {
            last.x = wx; last.y = carY; last.z = wz
          }
        } else {
          last.active = true; last.x = wx; last.y = carY; last.z = wz
        }
      }
    } else {
      prev[0].active = prev[1].active = false
    }

    if (marksDirty) {
      marksGeo.setDrawRange(0, segCount * 6)
      posAttr.needsUpdate = colAttr.needsUpdate = stampAttr.needsUpdate = true
    }
    if (segCount > 0 || prevMarksCount > 0) {
      prevMarksCount = segCount
      marksMesh.visible = segCount > 0
      if (segCount > 0) marksMat.uniforms.uTime.value = time
    }

    // Emit rear-tyre water rooster-tails in rain, icy mist in snow, or redveld dust off-road.
    const wetMode = wet * (1 - snow) > 0.22 && speed > 8.5
    const snowMode = snow > 0.25 && speed > 9
    const dustMode = offRoad && speed > 7 && wet < 0.45 && snow < 0.2
    if (!air && (wetMode || snowMode || dustMode)) {
      const rate = (low ? 0.055 : 0.024) / max(0.6, min(2.2, speed / 22))
      sprayTimer -= step
      if (sprayTimer <= 0) {
        sprayTimer = rate
        const vx = Number(state.vx) || 0, vz = Number(state.vz) || 0
        const strength = min(1, (speed - 7) / 28)
        const baseLit = 1 - 0.62 * night
        const tailBoost = (state.taillight ? 1 : 0) * night * 0.45
        let tr, tg, tb
        if (dustMode) { tr = 0.64 * baseLit; tg = 0.41 * baseLit; tb = 0.24 * baseLit }
        else if (snowMode) { tr = 0.88 * baseLit + tailBoost * 0.4; tg = 0.92 * baseLit; tb = 0.98 * baseLit }
        else { tr = 0.76 * baseLit + tailBoost * 0.75; tg = 0.82 * baseLit + tailBoost * 0.14; tb = 0.88 * baseLit + tailBoost * 0.1 }
        const alphaBase = (0.2 + 0.24 * strength) * (dustMode ? 1 : max(wet, snow))
        for (let wi = 0; wi < 2; wi++) {
          const side = wi === 0 ? -1 : 1
          const wx = carX - sh * (rear + 0.35) + ch * (track * 0.49) * side + (random() - 0.5) * 0.2
          const wz = carZ + ch * (rear + 0.35) + sh * (track * 0.49) * side + (random() - 0.5) * 0.2
          const pvX = vx * 0.28 + ch * side * (0.5 + random() * 0.9) - sh * (1.2 + strength * 2.5)
          const pvY = 0.7 + strength * 1.45 + random() * 0.65
          const pvZ = vz * 0.28 + sh * side * (0.5 + random() * 0.9) + ch * (1.2 + strength * 2.5)
          emitSpray(wx, carY + 0.16, wz, pvX, pvY, pvZ, 0.38 + strength * 0.42, 0.36 + random() * 0.22, alphaBase, tr, tg, tb)
        }
      }
    }

    // Step active spray particles.
    let active = 0
    for (let i = 0; i < maxSpray; i++) {
      const p = sprayPool[i]
      if (p.life <= 0) continue
      p.age += step
      if (p.age >= p.life) { p.life = 0; continue }
      const u = p.age / p.life
      p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step
      p.vy -= 2.2 * step
      p.vx *= max(0, 1 - step * 2.1); p.vz *= max(0, 1 - step * 2.1)
      const o3 = active * 3
      pPos[o3] = p.x; pPos[o3 + 1] = max(carY - 0.2, p.y); pPos[o3 + 2] = p.z
      pSize[active] = p.size * (1 + u * 2.4)
      pAlpha[active] = p.maxA * min(1, u * 5) * (1 - u) * (1 - u)
      pTint[o3] = p.r; pTint[o3 + 1] = p.g; pTint[o3 + 2] = p.b
      active++
    }
    if (active > 0 || prevSprayActive > 0) {
      prevSprayActive = active
      sprayGeo.setDrawRange(0, active)
      sprayMesh.visible = active > 0
      if (active > 0) {
        if (pPosAttr.clearUpdateRanges) {
          pPosAttr.clearUpdateRanges(); pPosAttr.addUpdateRange(0, active * 3)
          pSizeAttr.clearUpdateRanges(); pSizeAttr.addUpdateRange(0, active)
          pAlphaAttr.clearUpdateRanges(); pAlphaAttr.addUpdateRange(0, active)
          pTintAttr.clearUpdateRanges(); pTintAttr.addUpdateRange(0, active * 3)
        }
        pPosAttr.needsUpdate = pSizeAttr.needsUpdate = pAlphaAttr.needsUpdate = pTintAttr.needsUpdate = true
      }
    }
    return { segments: segCount, spray: active }
  }

  function clear() {
    segHead = segCount = prevMarksCount = prevSprayActive = 0
    prev[0].active = prev[1].active = false
    mStamp.fill(0)
    marksGeo.setDrawRange(0, 0)
    stampAttr.needsUpdate = true
    for (let i = 0; i < maxSpray; i++) sprayPool[i].life = 0
    sprayGeo.setDrawRange(0, 0)
    marksMesh.visible = sprayMesh.visible = false
  }

  function dispose() {
    if (disposed) return
    disposed = true
    group.removeFromParent()
    marksGeo.dispose()
    marksMat.dispose()
    sprayGeo.dispose()
    sprayMat.dispose()
  }

  return { group, marksMesh, sprayMesh, update, clear, dispose }
}
