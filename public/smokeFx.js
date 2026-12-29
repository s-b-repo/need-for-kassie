// Soft volumetric billboard smoke clouds & glowing exhaust backfire flares (2 instanced draws total).
// Replaces up to 54 flat-shaded individual sphere draw calls (driftSmoke + tacSmoke + backfirePool)
// with procedural billowing wispy smoke clouds (day/night ambient shaded so night drift smoke picks up
// warm sodium/taillight bounce instead of glowing flat white) and crisp elongated exhaust fire flares.
//
//   const fx = createSmokeFx(scene, { low })
//   fx.syncFromPools(driftSmoke, tacSmoke, backfirePool, { night, time, surge })   // Phase 2B drop-in
//   // or direct pooled emission:
//   fx.emitDrift(x, y, z, vx, vy, vz, { size, life, tint })
//   fx.emitTactical(x, y, z, vx, vy, vz, { size, life })
//   fx.emitBackfire(x, y, z, vx, vy, vz, { scale, life, surge })
//   fx.update(dt, { night, time })
//   fx.dispose()
import * as THREE from './three.module.min.js'

const { min, max, abs, random } = Math

// Ambient smoke tint by time of day: sunlit Highveld warm-white by day, cool-sodium charcoal at night.
export function ambientSmokeTint(night = 0) {
  const n = min(1, max(0, Number(night) || 0))
  return {
    day: [0.94 - 0.56 * n, 0.94 - 0.59 * n, 0.95 - 0.6 * n],
    shadow: [0.56 - 0.4 * n, 0.58 - 0.43 * n, 0.62 - 0.45 * n],
    rim: [0.22 * n, 0.12 * n, 0.06 * n],
  }
}

const SMOKE_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aProps; // x: size, y: alpha, z: spin, w: seed
attribute vec3 aTint;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
void main() {
  vUv = uv;
  vAlpha = aProps.y;
  vSeed = aProps.w;
  vTint = aTint;
  float sz = aProps.x;
  float ang = aProps.z;
  float c = cos(ang), s = sin(ang);
  vec2 p = vec2(position.x * c - position.y * s, position.x * s + position.y * c) * sz;
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 worldPos = aPos + camRight * p.x + camUp * p.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}`

const SMOKE_FRAG = /* glsl */ `
uniform vec3 uTopCol;
uniform vec3 uBotCol;
uniform vec3 uNightRim;
uniform float uTime;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = h21(i), b = h21(i + vec2(1.0, 0.0));
  float c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
  if (vAlpha <= 0.004) discard;
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 >= 1.0) discard;
  float r = sqrt(r2);
  // Multi-lobe billowing cloud density (2-octave value noise warped gently over time).
  vec2 q = c * 2.3 + vec2(vSeed * 13.7, vSeed * 7.3 - uTime * 0.28);
  float n1 = vnoise(q);
  float n2 = vnoise(q * 2.15 + vec2(n1 * 1.4, -uTime * 0.45));
  float wisp = 0.58 * n1 + 0.42 * n2;
  float softDisc = 1.0 - smoothstep(0.18, 1.0, r);
  float cloud = smoothstep(0.16, 0.86, softDisc * (0.72 + 0.62 * wisp));
  float alpha = cloud * vAlpha * (1.0 - smoothstep(0.75, 1.0, r));
  if (alpha <= 0.004) discard;
  // Pseudo-volumetric top-to-bottom lighting plus warm sodium underside bounce at night.
  float lightH = clamp(0.5 + 0.5 * c.y + (wisp - 0.5) * 0.45, 0.0, 1.0);
  vec3 lit = mix(uBotCol, uTopCol, lightH) * vTint;
  lit += uNightRim * (1.0 - lightH) * (0.45 + 0.55 * softDisc);
  gl_FragColor = vec4(lit, alpha);
}`

const FLASH_VERT = /* glsl */ `
attribute vec3 aPos;
attribute vec4 aProps; // x: size, y: alpha, z: spin, w: stretch
attribute vec3 aTint;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vTint;
void main() {
  vUv = uv;
  vAlpha = aProps.y;
  vTint = aTint;
  float sz = aProps.x;
  float ang = aProps.z;
  float stretch = max(1.0, aProps.w);
  float c = cos(ang), s = sin(ang);
  vec2 base = vec2(position.x * stretch, position.y) * sz;
  vec2 p = vec2(base.x * c - base.y * s, base.x * s + base.y * c);
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 worldPos = aPos + camRight * p.x + camUp * p.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}`

const FLASH_FRAG = /* glsl */ `
varying vec2 vUv;
varying float vAlpha;
varying vec3 vTint;
void main() {
  if (vAlpha <= 0.004) discard;
  vec2 c = vUv * 2.0 - 1.0;
  float r2 = dot(c, c);
  if (r2 >= 1.0) discard;
  float r = sqrt(r2);
  // Hot white-gold core + crisp anisotropic star flare rays.
  float core = exp(-r2 * 10.5);
  float glow = exp(-r2 * 3.4);
  float rayX = exp(-abs(c.y) * 9.0) * (1.0 - smoothstep(0.0, 1.0, abs(c.x)));
  float rayY = exp(-abs(c.x) * 11.0) * (1.0 - smoothstep(0.0, 0.85, abs(c.y)));
  float intensity = (core * 1.45 + glow * 0.65 + (rayX * 0.5 + rayY * 0.25)) * (1.0 - smoothstep(0.75, 1.0, r));
  vec3 col = mix(vTint, vec3(1.0, 0.98, 0.92), clamp(core * 1.1, 0.0, 1.0));
  gl_FragColor = vec4(col * (intensity * vAlpha), 1.0);
}`

export function createSmokeFx(scene, { low = false, maxSmoke = low ? 32 : 64, maxFlash = 16 } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1)

  const smokeGeo = new THREE.InstancedBufferGeometry()
  smokeGeo.index = quad.index
  smokeGeo.attributes.position = quad.attributes.position
  smokeGeo.attributes.uv = quad.attributes.uv
  const sPos = new Float32Array(maxSmoke * 3)
  const sProps = new Float32Array(maxSmoke * 4)
  const sTint = new Float32Array(maxSmoke * 3)
  const sPosAttr = new THREE.InstancedBufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage)
  const sPropsAttr = new THREE.InstancedBufferAttribute(sProps, 4).setUsage(THREE.DynamicDrawUsage)
  const sTintAttr = new THREE.InstancedBufferAttribute(sTint, 3).setUsage(THREE.DynamicDrawUsage)
  smokeGeo.setAttribute('aPos', sPosAttr)
  smokeGeo.setAttribute('aProps', sPropsAttr)
  smokeGeo.setAttribute('aTint', sTintAttr)
  smokeGeo.instanceCount = 0

  const smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTopCol: { value: new THREE.Color(0.94, 0.94, 0.95) },
      uBotCol: { value: new THREE.Color(0.56, 0.58, 0.62) },
      uNightRim: { value: new THREE.Color(0, 0, 0) },
      uTime: { value: 0 },
    },
    vertexShader: SMOKE_VERT,
    fragmentShader: SMOKE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat)
  smokeMesh.name = 'volumetric-smoke-fx'
  smokeMesh.frustumCulled = false
  smokeMesh.renderOrder = 2
  smokeMesh.visible = false

  const flashGeo = new THREE.InstancedBufferGeometry()
  flashGeo.index = quad.index
  flashGeo.attributes.position = quad.attributes.position
  flashGeo.attributes.uv = quad.attributes.uv
  const fPos = new Float32Array(maxFlash * 3)
  const fProps = new Float32Array(maxFlash * 4)
  const fTint = new Float32Array(maxFlash * 3)
  const fPosAttr = new THREE.InstancedBufferAttribute(fPos, 3).setUsage(THREE.DynamicDrawUsage)
  const fPropsAttr = new THREE.InstancedBufferAttribute(fProps, 4).setUsage(THREE.DynamicDrawUsage)
  const fTintAttr = new THREE.InstancedBufferAttribute(fTint, 3).setUsage(THREE.DynamicDrawUsage)
  flashGeo.setAttribute('aPos', fPosAttr)
  flashGeo.setAttribute('aProps', fPropsAttr)
  flashGeo.setAttribute('aTint', fTintAttr)
  flashGeo.instanceCount = 0

  const flashMat = new THREE.ShaderMaterial({
    vertexShader: FLASH_VERT,
    fragmentShader: FLASH_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  })
  const flashMesh = new THREE.Mesh(flashGeo, flashMat)
  flashMesh.name = 'exhaust-backfire-fx'
  flashMesh.frustumCulled = false
  flashMesh.renderOrder = 3
  flashMesh.visible = false

  const group = new THREE.Group()
  group.name = 'smoke-fx'
  group.add(smokeMesh, flashMesh)
  scene?.add(group)

  // Optional internal simulation pools (used when calling emitDrift / emitTactical / emitBackfire directly).
  const smokePool = Array.from({ length: maxSmoke }, (_, i) => ({
    age: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, base: 0.4, grow: 2.5, maxA: 0.45,
    spin: (i * 1.618) % 6.283, spinRate: (i % 2 ? 1 : -1) * 0.55, seed: (i + 0.37) / maxSmoke, r: 0.94, g: 0.95, b: 0.97,
  }))
  const flashPool = Array.from({ length: maxFlash }, (_, i) => ({
    age: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, scale: 0.5, spin: (i * 2.17) % 6.283,
    stretch: 1.5, r: 1, g: 0.56, b: 0.14,
  }))
  let smokeCursor = 0, flashCursor = 0, prevSmokeCount = 0, prevFlashCount = 0, lastNight = -1, disposed = false

  function applyAmbient(night, time) {
    const n = min(1, max(0, Number(night) || 0))
    if (n !== lastNight) {
      lastNight = n
      smokeMat.uniforms.uTopCol.value.setRGB(0.94 - 0.56 * n, 0.94 - 0.59 * n, 0.95 - 0.6 * n)
      smokeMat.uniforms.uBotCol.value.setRGB(0.56 - 0.4 * n, 0.58 - 0.43 * n, 0.62 - 0.45 * n)
      smokeMat.uniforms.uNightRim.value.setRGB(0.22 * n, 0.12 * n, 0.06 * n)
    }
    smokeMat.uniforms.uTime.value = time
  }

  function uploadSmoke(sc) {
    if (sc === 0 && prevSmokeCount === 0) return
    prevSmokeCount = sc
    smokeGeo.instanceCount = sc
    smokeMesh.visible = sc > 0
    if (sc > 0) {
      if (sPosAttr.clearUpdateRanges) {
        sPosAttr.clearUpdateRanges(); sPosAttr.addUpdateRange(0, sc * 3)
        sPropsAttr.clearUpdateRanges(); sPropsAttr.addUpdateRange(0, sc * 4)
        sTintAttr.clearUpdateRanges(); sTintAttr.addUpdateRange(0, sc * 3)
      }
      sPosAttr.needsUpdate = sPropsAttr.needsUpdate = sTintAttr.needsUpdate = true
    }
  }

  function uploadFlash(fc) {
    if (fc === 0 && prevFlashCount === 0) return
    prevFlashCount = fc
    flashGeo.instanceCount = fc
    flashMesh.visible = fc > 0
    if (fc > 0) {
      if (fPosAttr.clearUpdateRanges) {
        fPosAttr.clearUpdateRanges(); fPosAttr.addUpdateRange(0, fc * 3)
        fPropsAttr.clearUpdateRanges(); fPropsAttr.addUpdateRange(0, fc * 4)
        fTintAttr.clearUpdateRanges(); fTintAttr.addUpdateRange(0, fc * 3)
      }
      fPosAttr.needsUpdate = fPropsAttr.needsUpdate = fTintAttr.needsUpdate = true
    }
  }

  function pushSmokePool(list, sc, mulSize, tintR, tintG, tintB, seedBase) {
    for (let i = 0, len = list.length; i < len && sc < maxSmoke; i++) {
      const p = list[i]
      if (p.m) p.m.visible = false
      if (!(p.life > 0) || p.age >= p.life) continue
      const u = p.age / p.life
      const alpha = (p.m?.material?.opacity ?? (1 - u) * 0.45) * 1.35
      if (alpha <= 0.004) continue
      const pos = p.m.position
      const sz = max(0.25, abs(p.m.scale?.x ?? 0.5)) * mulSize
      const o3 = sc * 3, o4 = sc * 4
      sPos[o3] = pos.x; sPos[o3 + 1] = pos.y; sPos[o3 + 2] = pos.z
      sProps[o4] = sz; sProps[o4 + 1] = min(0.88, alpha); sProps[o4 + 2] = (i * 1.7 + p.age * (i % 2 ? 0.65 : -0.65)); sProps[o4 + 3] = seedBase + i * 0.037
      sTint[o3] = tintR; sTint[o3 + 1] = tintG; sTint[o3 + 2] = tintB
      sc++
    }
    return sc
  }

  function emitDrift(x, y, z, vx = 0, vy = 0.8, vz = 0, { size = 0.42, life = 0.9, tint = null } = {}) {
    if (disposed) return
    const p = smokePool[smokeCursor++ % maxSmoke]
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz
    p.age = 0; p.life = max(0.15, life); p.base = size; p.grow = 3.2; p.maxA = 0.46
    p.spin = random() * 6.283; p.spinRate = (random() < 0.5 ? -1 : 1) * (0.45 + random() * 0.65)
    p.r = tint?.[0] ?? 0.93; p.g = tint?.[1] ?? 0.94; p.b = tint?.[2] ?? 0.97
  }

  function emitTactical(x, y, z, vx = 0, vy = 1.6, vz = 0, { size = 1.15, life = 2.5 } = {}) {
    if (disposed) return
    const p = smokePool[smokeCursor++ % maxSmoke]
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz
    p.age = 0; p.life = max(0.3, life); p.base = size; p.grow = 3.8; p.maxA = 0.72
    p.spin = random() * 6.283; p.spinRate = (random() < 0.5 ? -1 : 1) * (0.28 + random() * 0.4)
    p.r = 0.84; p.g = 0.88; p.b = 0.93
  }

  function emitBackfire(x, y, z, vx = 0, vy = 0, vz = 0, { scale = 0.58, life = 0.16, surge = false } = {}) {
    if (disposed) return
    const p = flashPool[flashCursor++ % maxFlash]
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz
    p.age = 0; p.life = max(0.05, life); p.scale = scale; p.stretch = 1.45 + random() * 0.55
    p.spin = random() * 6.283
    if (surge) { p.r = 0.56; p.g = 0.88; p.b = 1.0 }
    else { p.r = 1.0; p.g = 0.52 + random() * 0.34; p.b = 0.12 + random() * 0.14 }
  }

  // Step internal pools and pack into GPU instanced buffers (2 draws total).
  function update(dt = 0.016, { night = 0, time = 0 } = {}) {
    if (disposed) return { smoke: 0, flash: 0 }
    const step = min(0.1, max(0, dt))
    let sc = 0
    for (let i = 0; i < maxSmoke; i++) {
      const p = smokePool[i]
      if (p.life <= 0) continue
      p.age += step
      if (p.age >= p.life) { p.life = 0; continue }
      const u = p.age / p.life
      p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step
      p.vx *= max(0, 1 - step * 1.4); p.vz *= max(0, 1 - step * 1.4)
      p.spin += p.spinRate * step
      const fadeIn = min(1, u * 6)
      const fadeOut = (1 - u) * (1 - u)
      const sz = p.base * (1 + u * p.grow) * 2.1
      const o3 = sc * 3, o4 = sc * 4
      sPos[o3] = p.x; sPos[o3 + 1] = p.y; sPos[o3 + 2] = p.z
      sProps[o4] = sz; sProps[o4 + 1] = p.maxA * fadeIn * fadeOut; sProps[o4 + 2] = p.spin; sProps[o4 + 3] = p.seed
      sTint[o3] = p.r; sTint[o3 + 1] = p.g; sTint[o3 + 2] = p.b
      sc++
    }
    if (sc > 0) applyAmbient(night, time)
    uploadSmoke(sc)

    let fc = 0
    for (let i = 0; i < maxFlash; i++) {
      const p = flashPool[i]
      if (p.life <= 0) continue
      p.age += step
      if (p.age >= p.life) { p.life = 0; continue }
      const u = p.age / p.life
      p.x += p.vx * step; p.y += p.vy * step; p.z += p.vz * step
      const o3 = fc * 3, o4 = fc * 4
      fPos[o3] = p.x; fPos[o3 + 1] = p.y; fPos[o3 + 2] = p.z
      fProps[o4] = p.scale * (1.15 - u * 0.45); fProps[o4 + 1] = (1 - u) * 1.35; fProps[o4 + 2] = p.spin + u * 2.5; fProps[o4 + 3] = p.stretch
      fTint[o3] = p.r; fTint[o3 + 1] = p.g; fTint[o3 + 2] = p.b
      fc++
    }
    uploadFlash(fc)
    return { smoke: sc, flash: fc }
  }

  // Drop-in bridge for world.js Phase 2B: reads existing driftSmoke / tacSmoke / backfirePool slots
  // (hiding their legacy sphere meshes so zero sphere draw calls run while keeping pool names intact).
  function syncFromPools(driftSmoke = [], tacSmoke = [], backfirePool = [], { night = 0, time = 0 } = {}) {
    if (disposed) return { smoke: 0, flash: 0 }
    let sc = pushSmokePool(driftSmoke, 0, 2.35, 0.94, 0.95, 0.98, 0.11)
    sc = pushSmokePool(tacSmoke, sc, 2.5, 0.84, 0.88, 0.93, 0.57)
    if (sc > 0) applyAmbient(night, time)
    uploadSmoke(sc)

    let fc = 0
    for (let i = 0, len = backfirePool.length; i < len && fc < maxFlash; i++) {
      const p = backfirePool[i]
      if (p.m) p.m.visible = false
      if (!(p.life > 0) || p.age >= p.life) continue
      const u = p.age / p.life
      const pos = p.m.position
      const col = p.m.material?.color
      const o3 = fc * 3, o4 = fc * 4
      fPos[o3] = pos.x; fPos[o3 + 1] = pos.y; fPos[o3 + 2] = pos.z
      fProps[o4] = max(0.32, (p.m.scale?.x ?? 0.8) * 0.62); fProps[o4 + 1] = (1 - u) * 1.4; fProps[o4 + 2] = i * 2.3 + u * 3.1; fProps[o4 + 3] = 1.6
      fTint[o3] = col ? col.r : 1; fTint[o3 + 1] = col ? col.g : 0.6; fTint[o3 + 2] = col ? col.b : 0.18
      fc++
    }
    uploadFlash(fc)
    return { smoke: sc, flash: fc }
  }

  function clear() {
    for (let i = 0; i < maxSmoke; i++) smokePool[i].life = 0
    for (let i = 0; i < maxFlash; i++) flashPool[i].life = 0
    prevSmokeCount = prevFlashCount = 0
    smokeGeo.instanceCount = 0
    flashGeo.instanceCount = 0
    smokeMesh.visible = flashMesh.visible = false
  }

  function dispose() {
    if (disposed) return
    disposed = true
    group.removeFromParent()
    quad.dispose()
    smokeGeo.dispose()
    smokeMat.dispose()
    flashGeo.dispose()
    flashMat.dispose()
  }

  return { group, smokeMesh, flashMesh, emitDrift, emitTactical, emitBackfire, update, syncFromPools, clear, dispose }
}
