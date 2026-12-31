// Highveld sky, light and weather for the free-roam world. One unit is one metre,
// X is east, Z is south (north is -Z) and Y is up. Everything here is generated in shaders.
//
// Renderer settings applied by createWeather (restored by dispose):
//   toneMapping = ACESFilmicToneMapping, outputColorSpace = SRGBColorSpace,
//   toneMappingExposure = 1.06 by day (lifting gently at golden hour) to 1.24 at night (8 % lower under storm cloud),
//   shadowMap.enabled = true, shadowMap.type = PCFSoftShadowMap.
// Draw calls: sky dome 1, rain 1 while raining, snow 1 while snowing, hail 2 while it hails. The sun adds one shadow pass.
import * as THREE from './three.module.min.js'

export const kinds = ['clear', 'cloudy', 'rain', 'storm', 'snow']

// cover: cloud cover, dark: cloud base darkness, fog: FogExp2 density, wind in m/s,
// sun: share of direct light that gets through, bolt: lightning.
const presets = {
  clear: { cover: 0.2, dark: 0, rain: 0, snow: 0, fog: 0.00014, wind: 2, sun: 1, bolt: 0 },
  cloudy: { cover: 0.74, dark: 0.28, rain: 0, snow: 0, fog: 0.00032, wind: 4, sun: 0.4, bolt: 0 },
  rain: { cover: 0.97, dark: 0.6, rain: 0.55, snow: 0, fog: 0.00125, wind: 6, sun: 0.14, bolt: 0 },
  storm: { cover: 1, dark: 0.94, rain: 1, snow: 0, fog: 0.00195, wind: 13, sun: 0.06, bolt: 1 },
  snow: { cover: 1, dark: 0.3, rain: 0, snow: 1, fog: 0.0024, wind: 2.5, sun: 0.2, bolt: 0 },
}
const fields = Object.keys(presets.clear), BREWS = ['cover', 'dark', 'wind', 'sun']
const LATITUDE = (-26.2 * Math.PI) / 180
const RAIN_MAX = 14000
const SNOW_MAX = 7000
const RAIN_BOX = [38, 26, 38]
const SNOW_BOX = [30, 20, 30]
const HAIL_BOX = [32, 22, 32], STONE_BOX = [40, 1, 40]
const SIGHT = 0.0125 // fog density at which 120 m is as far as anybody sees
// Sun shadows: a square of ground around the focus. wide: 280 m across at 6.8 cm a texel.
const SHADOWS = { near: { half: 90, map: 2048, distance: 220 }, wide: { half: 140, map: 4096, distance: 340 } }

const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
const mix = (a, b, t) => a + (b - a) * t

/** Unit vector towards the sun at a local solar hour. North is -Z, east is +X. */
export function sunVector(hours, target = new THREE.Vector3(), declination = -10) {
  const h = ((hours - 12) * 15 * Math.PI) / 180
  const d = (declination * Math.PI) / 180
  const east = -Math.cos(d) * Math.sin(h)
  const north = Math.cos(LATITUDE) * Math.sin(d) - Math.sin(LATITUDE) * Math.cos(d) * Math.cos(h)
  const up = Math.sin(LATITUDE) * Math.sin(d) + Math.cos(LATITUDE) * Math.cos(d) * Math.cos(h)
  return target.set(east, up, -north)
}

const noise = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float value(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * value(p);
    p = p * 2.04 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return s;
}`

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}`

const skyFragment = /* glsl */ `
uniform vec3 uZenith, uHorizon, uFog, uSunDir, uSunCol, uGlow, uMoonDir, uCloudLit, uCloudShade, uFlashDir;
uniform float uNight, uCover, uTime, uFlash, uBolt, uSunVis, uMoonVis, uAtmoMix, uAtmoScale, uMist;
uniform vec2 uScroll;
uniform samplerCube uAtmo;
varying vec3 vDir;
${noise}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float g = pow(1.0 - h, 3.35);
  float golden = (1.0 - smoothstep(-0.02, 0.36, uSunDir.y)) * (1.0 - uNight) * (1.0 - 0.72 * uCover * uCover);
  vec3 col = mix(uZenith, uHorizon, g);
  // On clear days the physical sky (atmosphere.js) under the clouds; it has its own glow round the sun.
  if (uAtmoMix > 0.0) col = mix(col, textureCube(uAtmo, vec3(d.x, max(d.y, 0.004), d.z)).rgb * uAtmoScale, uAtmoMix);
  float sd = max(dot(d, uSunDir), 0.0);
  // Highveld Rayleigh + Mie horizon warmth and crisp forward solar aureole.
  float mie = pow(sd, 5.5) * 0.5 + pow(sd, 34.0) * 0.85;
  col += uGlow * mie * (0.28 + 0.72 * g) * (1.0 - 0.62 * uAtmoMix);
  // Anti-solar rose-violet Belt of Venus twilight arch opposite a low Highveld sun.
  float antiSun = max(dot(d, -uSunDir), 0.0);
  float venusBand = smoothstep(0.0, 0.11, h) * (1.0 - smoothstep(0.11, 0.34, h));
  col += vec3(0.58, 0.24, 0.34) * golden * venusBand * (0.35 + 0.65 * antiSun) * 0.38;
  if (uNight > 0.02) {
    vec3 p = d * 190.0;
    vec3 f = fract(p) - 0.5;
    float r = hash3(floor(p));
    float star = step(0.9962, r) * pow(smoothstep(0.34, 0.0, length(f)), 2.0);
    star *= 0.55 + 0.45 * sin(uTime * 2.6 + r * 97.0);
    col += vec3(0.9, 0.95, 1.0) * star * uNight * uNight * smoothstep(0.02, 0.3, d.y) * (0.6 + 2.4 * fract(r * 211.0));
  }
  col += uSunCol * (smoothstep(0.99982, 0.99993, sd) * 20.0 + pow(sd, 1900.0) * 4.2 + pow(sd, 150.0) * 0.42) * uSunVis;
  float md = max(dot(d, uMoonDir), 0.0);
  float moon = smoothstep(0.99986, 0.99992, md);
  col += vec3(0.86, 0.92, 1.0) * (moon * (1.5 + 0.8 * value(d.xy * 260.0)) + pow(md, 500.0) * 0.14) * uMoonVis;
  float dens = 0.0;
  if (d.y > -0.03) {
    vec2 uv = d.xz / (d.y + 0.165) * 1.06 + uScroll;
    // Lightweight 2-octave domain warp (14 total value() calls/px, fewer than the old 15-call 5-octave fbm).
    float warp = value(uv * 1.15 - uScroll * 0.35) * 0.67 + value(uv * 2.35 + 11.4 - uScroll * 0.7) * 0.33;
    float f = fbm(uv + (warp - 0.5) * 0.28) * 0.72 + fbm(uv * 2.85 + 31.0) * 0.28;
    float edge = mix(0.74, 0.13, uCover);
    dens = smoothstep(edge, edge + 0.26, f) * smoothstep(-0.01, 0.125, d.y);
    // Directional self-shadowing & warm/silver forward scattering rims on cumulus ridges.
    vec2 toSun = normalize(uSunDir.xz + vec2(1e-4));
    float fSun = fbm(uv + toSun * 0.14);
    float lit = clamp(0.5 + (f - fSun) * 3.4, 0.0, 1.0) * (1.0 - 0.48 * smoothstep(edge + 0.1, edge + 0.48, f));
    vec3 cloud = mix(uCloudShade, uCloudLit, lit);
    float silver = (1.0 - smoothstep(edge, edge + 0.32, f)) * pow(sd, 6.0) * (0.35 + 0.65 * golden);
    cloud += uSunCol * silver * 0.85 * uSunVis;
    // Sheet lightning lights the storm anvil from within around the bolt bearing.
    cloud += uFlash * vec3(0.74, 0.83, 1.0) * (0.55 + 2.6 * pow(max(dot(d, uFlashDir), 0.0), 2.8));
    col = mix(col, cloud, dens);
  }
  if (uBolt > 0.0) {
    // A forked stroke between the cloud base and the horizon, plus a secondary branch.
    float a = atan(d.x, -d.z) - atan(uFlashDir.x, -uFlashDir.z);
    a = mod(a + 3.14159265, 6.2831853) - 3.14159265;
    float y = clamp(d.y, 0.0, 1.0);
    float path = (value(vec2(y * 26.0, uTime)) - 0.5) * 0.16 + (value(vec2(y * 90.0, 3.0)) - 0.5) * 0.03;
    float w = 0.0022 + 0.004 * y;
    float mainS = smoothstep(w, 0.0, abs(a - path * (1.2 - y)));
    float forkY = 0.32;
    float forkTaper = smoothstep(forkY, forkY - 0.06, y);
    float branchPath = path * (1.2 - y) + (forkY - y) * 0.38 + (value(vec2(y * 64.0, 7.0 + uTime)) - 0.5) * 0.024 * forkTaper;
    float branch = smoothstep(w * 0.65, 0.0, abs(a - branchPath)) * smoothstep(forkY, forkY - 0.02, y) * smoothstep(0.05, 0.14, y);
    float stroke = max(mainS, branch * 0.72) * smoothstep(0.46, 0.38, y) * step(0.0, d.y);
    col += vec3(0.84, 0.91, 1.0) * stroke * uBolt * 20.0;
  }
  // Fade into the fog colour so distant geometry meets the sky without a seam.
  // Mist stands higher than that, and hides the lower sky with it.
  col = mix(col, uFog, max(smoothstep(0.115, -0.01, d.y) * (0.84 + 0.16 * uCover), uMist * smoothstep(0.75, 0.05, d.y)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

const rainVertex = /* glsl */ `
attribute vec3 aSeed;
attribute float aRand;
uniform vec3 uBox, uOffsetA, uOffsetB, uStreak;
uniform float uWidth;
varying vec2 vUv;
varying float vFade;
void main() {
  vec3 forward = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 c = cameraPosition + forward * uBox.x * 0.27;
  c.y = cameraPosition.y + uBox.y * 0.18;
  float slow = step(0.5, aRand);
  vec3 p = aSeed * uBox + mix(uOffsetA, uOffsetB, slow);
  p = mod(p - c, uBox) - 0.5 * uBox + c;
  vec3 toCamera = p - cameraPosition;
  float dist = length(toCamera);
  vec3 axis = uStreak * (1.0 - 0.2 * slow) * (0.8 + 0.4 * fract(aRand * 7.0));
  float len = length(axis);
  vec3 along = axis / max(len, 1e-4);
  vec3 side = normalize(cross(along, toCamera));
  float w = max(uWidth, dist * 0.00085);
  vec3 world = p - along * position.y * len + side * position.x * w;
  vUv = uv;
  vFade = smoothstep(0.9, 3.6, dist) * (1.0 - smoothstep(uBox.x * 0.36, uBox.x * 0.5, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`
const rainFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying float vFade;
void main() {
  float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
  float along = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.45, vUv.y);
  gl_FragColor = vec4(uColor, uOpacity * vFade * across * along);
}`

const snowVertex = /* glsl */ `
attribute vec3 aSeed;
attribute float aRand;
uniform vec3 uBox, uOffsetA, uOffsetB;
uniform float uSize, uTime;
varying vec2 vUv;
varying float vFade;
void main() {
  vec3 forward = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 c = cameraPosition + forward * uBox.x * 0.26;
  c.y = cameraPosition.y + uBox.y * 0.12;
  vec3 p = aSeed * uBox + mix(uOffsetA, uOffsetB, step(0.5, aRand));
  p.x += sin(uTime * (0.5 + aRand) + aSeed.z * 40.0) * 0.42;
  p.z += cos(uTime * (0.4 + aRand * 0.8) + aSeed.x * 40.0) * 0.42;
  p = mod(p - c, uBox) - 0.5 * uBox + c;
  float dist = length(p - cameraPosition);
  float s = max(uSize * (0.55 + 0.9 * fract(aRand * 13.0)), dist * 0.0017);
  vec3 world = p + (right * position.x + up * (position.y - 0.5)) * s;
  vUv = uv;
  vFade = smoothstep(0.35, 1.6, dist) * (1.0 - smoothstep(uBox.x * 0.36, uBox.x * 0.5, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`
const snowFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
varying float vFade;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  gl_FragColor = vec4(uColor, uOpacity * vFade * smoothstep(1.0, 0.25, d));
}`

// Hail: white stones, faster than rain and hardly smeared; and the same stones jumping on the road, round the car.
const bounceVertex = /* glsl */ `
attribute vec3 aSeed;
attribute float aRand;
uniform vec3 uBox, uOffsetA, uOffsetB;
uniform float uTime, uSize, uGround;
varying vec2 vUv;
varying float vFade;
void main() {
  vec3 forward = -vec3(viewMatrix[0][2], 0.0, viewMatrix[2][2]);
  vec3 c = cameraPosition + forward * uBox.x * 0.34;
  // Every stone lands somewhere else each time: three little jumps, each half as high, and it lies still.
  float turn = uTime * (0.9 + 0.5 * aRand) + aSeed.y * 7.0, n = floor(turn), t = fract(turn) * 1.6;
  vec2 at = fract(aSeed.xz + vec2(n * 0.371, n * 0.713)) * uBox.xz;
  vec2 drift = (vec2(aSeed.y, aRand) - 0.5) * 1.1 * min(t, 1.0);
  at = mod(at - c.xz, uBox.xz) - 0.5 * uBox.xz + c.xz + drift;
  float jump = t < 0.4 ? t / 0.4 : t < 0.75 ? (t - 0.4) / 0.35 : t < 1.0 ? (t - 0.75) / 0.25 : 0.0;
  float high = t < 0.4 ? 0.42 : t < 0.75 ? 0.17 : 0.06;
  vec3 p = vec3(at.x, uGround + 0.03 + high * (0.5 + aRand) * 4.0 * jump * (1.0 - jump), at.y);
  float dist = length(p - cameraPosition);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float size = uSize * (0.7 + 0.7 * aSeed.x) * (1.0 + dist * 0.03);
  vUv = uv;
  vFade = smoothstep(1.0, 2.5, dist) * (1.0 - smoothstep(uBox.x * 0.55, uBox.x * 0.8, dist));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + right * position.x * size + up * (position.y - 0.5) * size, 1.0);
}`

function particles(count, box, vertexShader, fragmentShader, uniforms, seed) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2))
  geometry.setIndex([0, 1, 2, 2, 1, 3])
  const seeds = new Float32Array(count * 3),
    rand = new Float32Array(count)
  let s = seed
  const random = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
  for (let i = 0; i < count; i++) {
    seeds[i * 3] = random()
    seeds[i * 3 + 1] = random()
    seeds[i * 3 + 2] = random()
    rand[i] = random()
  }
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3))
  geometry.setAttribute('aRand', new THREE.InstancedBufferAttribute(rand, 1))
  geometry.instanceCount = 0
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uBox: { value: new THREE.Vector3(...box) },
      uOffsetA: { value: new THREE.Vector3() },
      uOffsetB: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color() },
      uOpacity: { value: 0 },
      ...uniforms,
    },
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.renderOrder = 900
  mesh.castShadow = mesh.receiveShadow = false
  return mesh
}

export function createWeather({ scene, renderer, camera, seed = 20261216, declination = -10, shadows = 'near', low = false } = {}) {
  const { half: SHADOW_HALF, map: SHADOW_MAP, distance: SHADOW_DISTANCE } = SHADOWS[shadows] ?? SHADOWS.near
  const previous = {
    fog: scene.fog,
    toneMapping: renderer?.toneMapping,
    exposure: renderer?.toneMappingExposure,
    colorSpace: renderer?.outputColorSpace,
    shadows: renderer?.shadowMap?.enabled,
    shadowType: renderer?.shadowMap?.type,
  }
  if (renderer) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.outputColorSpace = THREE.SRGBColorSpace
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFSoftShadowMap
    }
  }
  let rngState = seed >>> 0
  const random = () => {
    rngState = (rngState + 0x6d2b79f5) | 0
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const fog = new THREE.FogExp2(0x9fb4cf, presets.clear.fog)
  scene.fog = fog
  const ambient = new THREE.HemisphereLight(0xffffff, 0x6b5c47, 1)
  ambient.name = 'weather-ambient'
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.name = 'weather-sun'
  sun.castShadow = true
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP)
  const lens = sun.shadow.camera
  lens.left = lens.bottom = -SHADOW_HALF
  lens.right = lens.top = SHADOW_HALF
  lens.near = 1
  lens.far = SHADOW_DISTANCE * 2
  lens.updateProjectionMatrix?.()
  sun.shadow.bias = -0.00028
  sun.shadow.normalBias = SHADOW_HALF > 100 ? 0.075 : 0.055
  sun.shadow.radius = 2.4

  const skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uAtmo: { value: null },
    uAtmoMix: { value: 0 },
    uAtmoScale: { value: 1 },
    uFog: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunCol: { value: new THREE.Color() },
    uGlow: { value: new THREE.Color() },
    uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uCloudLit: { value: new THREE.Color() },
    uCloudShade: { value: new THREE.Color() },
    uFlashDir: { value: new THREE.Vector3(1, 0.25, 0).normalize() },
    uNight: { value: 0 },
    uCover: { value: 0 },
    uTime: { value: 0 },
    uFlash: { value: 0 },
    uBolt: { value: 0 },
    uSunVis: { value: 1 },
    uMoonVis: { value: 0 },
    uMist: { value: 0 },
    uScroll: { value: new THREE.Vector2() },
  }
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  )
  sky.name = 'weather-sky'
  sky.frustumCulled = false
  sky.renderOrder = 1000
  sky.matrixAutoUpdate = false
  const rainMax = low ? 1600 : RAIN_MAX
  const snowMax = low ? 1400 : SNOW_MAX
  const rain = particles(rainMax, RAIN_BOX, rainVertex, rainFragment, { uStreak: { value: new THREE.Vector3(0, -0.4, 0) }, uWidth: { value: low ? 0.022 : 0.014 } }, 9157)
  rain.name = 'weather-rain'
  const snowfall = particles(snowMax, SNOW_BOX, snowVertex, snowFragment, { uSize: { value: low ? 0.055 : 0.045 }, uTime: { value: 0 } }, 4421)
  snowfall.name = 'weather-snow'
  const HAIL = low || shadows === 'near' ? 900 : 3200
  const hailfall = particles(HAIL, HAIL_BOX, snowVertex, snowFragment, { uSize: { value: 0.05 }, uTime: { value: 0 } }, 7331)
  hailfall.name = 'weather-hail'
  const stones = particles(HAIL, STONE_BOX, bounceVertex, snowFragment, { uSize: { value: 0.055 }, uTime: { value: 0 }, uGround: { value: 0 } }, 6113)
  stones.name = 'weather-hailstones'
  // Bergwind blowing dust streaks: attached under sky so direct scene children stay within budget.
  const dustMax = low ? 320 : 1100
  const dustfall = particles(dustMax, RAIN_BOX, rainVertex, rainFragment, { uStreak: { value: new THREE.Vector3(0.6, -0.05, 0.4) }, uWidth: { value: low ? 0.032 : 0.024 } }, 8291)
  dustfall.name = 'weather-dust'
  dustfall.renderOrder = 905
  sky.add(dustfall)
  const added = [ambient, sun, sun.target, sky, rain, snowfall, hailfall, stones]
  scene.add(...added)

  // State. cur eases towards the preset of the chosen kind.
  const cur = { ...presets.clear }
  let kind = 'clear',
    hours = 13,
    clock = 0,
    wetness = 0,
    snow = 0,
    mist = 0,
    haze = 0,
    hail = 0,
    dust = 0,
    smoke = 0,
    white = 0,
    night = 0,
    flash = 0,
    daylight = 1,
    nextStrike = 3,
    strikeAge = Infinity,
    strikeStrength = 0,
    disposed = false
  const pulseAt = new Float32Array(4),
    pulseAmp = new Float32Array(4)
  const sunDir = new THREE.Vector3(),
    moonDir = new THREE.Vector3(),
    lightDir = new THREE.Vector3(0, 1, 0),
    wind = new THREE.Vector3(),
    eye = new THREE.Vector3(),
    lastEye = new THREE.Vector3(),
    eyeVelocity = new THREE.Vector3(),
    right = new THREE.Vector3(),
    up = new THREE.Vector3(),
    tmp = new THREE.Vector3(),
    origin = new THREE.Vector3(),
    rainTravel = new THREE.Vector3(),
    Y = new THREE.Vector3(0, 1, 0),
    X = new THREE.Vector3(1, 0, 0)
  let hasEye = false
  const c = {
    zenith: new THREE.Color(),
    horizon: new THREE.Color(),
    cloud: new THREE.Color(),
    a: new THREE.Color(),
    b: new THREE.Color(),
    air: new THREE.Color(),
  }
  const palette = {
    zenithDay: new THREE.Color(0.068, 0.215, 0.68),
    horizonDay: new THREE.Color(0.52, 0.68, 0.91),
    zenithDusk: new THREE.Color(0.075, 0.095, 0.29),
    horizonDusk: new THREE.Color(0.98, 0.42, 0.16),
    zenithNight: new THREE.Color(0.004, 0.007, 0.022),
    horizonNight: new THREE.Color(0.042, 0.029, 0.022), // sodium glow of the city
    sunHigh: new THREE.Color(1, 0.965, 0.89),
    sunLow: new THREE.Color(1, 0.47, 0.19),
    moon: new THREE.Color(0.62, 0.74, 1),
    overcast: new THREE.Color(0.59, 0.64, 0.71),
    stormBase: new THREE.Color(0.085, 0.105, 0.145),
    cloudNight: new THREE.Color(0.048, 0.038, 0.033),
    skyLightDay: new THREE.Color(0.93, 0.97, 1), // near white: skylight.js brings the sky's own colour
    skyLightNight: new THREE.Color(0.22, 0.29, 0.48),
    groundDay: new THREE.Color(0.44, 0.34, 0.24), // warm Gauteng red-earth & veld bounce
    groundNight: new THREE.Color(0.24, 0.17, 0.105),
    flash: new THREE.Color(0.76, 0.85, 1),
    smoke: new THREE.Color(0.5, 0.37, 0.27),
    dustTint: new THREE.Color(0.78, 0.54, 0.29), // Highveld Bergwind ochre dust
    veldSmoke: new THREE.Color(0.47, 0.35, 0.26), // peri-urban veld-fire plume
    white: new THREE.Color(1, 1, 1),
  }

  function strike() {
    const km = 0.3 + random() ** 1.5 * 6
    strikeStrength = clamp(1.12 - km / 6.5, 0.25, 1)
    strikeAge = 0
    pulseAt[0] = 0
    pulseAmp[0] = 1
    pulseAt[1] = 0.06 + random() * 0.06
    pulseAmp[1] = 0.5 + random() * 0.5
    pulseAt[2] = 0.17 + random() * 0.12
    pulseAmp[2] = random() < 0.6 ? 0.35 + random() * 0.5 : 0
    pulseAt[3] = 0.33 + random() * 0.1
    pulseAmp[3] = random() < 0.3 ? 0.4 : 0
    const azimuth = random() * Math.PI * 2
    skyUniforms.uFlashDir.value.set(Math.sin(azimuth), 0.22, -Math.cos(azimuth)).normalize()
    api.onThunder?.((km * 1000) / 343, strikeStrength)
  }

  function follow(focus) {
    // Snap the shadow box to whole texels in light space so edges do not crawl as the car moves.
    right.crossVectors(Y, lightDir)
    if (right.lengthSq() < 1e-6) right.copy(X)
    right.normalize()
    up.crossVectors(lightDir, right)
    const texel = (SHADOW_HALF * 2) / SHADOW_MAP
    const sx = Math.round(focus.dot(right) / texel) * texel,
      sy = Math.round(focus.dot(up) / texel) * texel
    tmp.copy(right).multiplyScalar(sx).addScaledVector(up, sy).addScaledVector(lightDir, focus.dot(lightDir))
    sun.target.position.copy(tmp)
    sun.position.copy(tmp).addScaledVector(lightDir, SHADOW_DISTANCE)
    sun.target.updateMatrixWorld()
  }

  function settle() {
    wetness = kind === 'rain' || kind === 'storm' ? 1 : kind === 'snow' ? 0.3 : 0
    snow = kind === 'snow' ? 1 : 0
  }

  function update(dt = 0, focus = origin) {
    if (disposed) return
    dt = clamp(Number(dt) || 0, 0, 0.25)
    clock += dt
    if (api.rate) hours = (((hours + api.rate * dt) % 24) + 24) % 24
    const target = presets[kind],
      ease = 1 - Math.exp(-dt / 2.4)
    for (const k of fields) cur[k] += (target[k] - cur[k]) * ease
    // A storm that is still building: its cloud and its wind come before its rain (climate.js brew).
    if (api.brew > 0 && kind !== 'storm') for (const k of BREWS) cur[k] += (presets.storm[k] * 0.92 - cur[k]) * ease * clamp(api.brew, 0, 1)
    mist += (clamp(api.mist, 0, 1) - mist) * ease
    haze += (clamp(api.haze, 0, 1) - haze) * ease
    hail += (clamp(api.hail, 0, 1) - hail) * (1 - Math.exp(-dt / 0.8))
    dust += (clamp(api.dust, 0, 1) - dust) * ease
    smoke += (clamp(api.smoke, 0, 1) - smoke) * ease

    // Sun, moon and the three blend factors everything else hangs on.
    sunVector(hours, sunDir, api.declination)
    sunVector(hours + 12, moonDir, 14)
    const alt = sunDir.y
    night = 1 - smooth(-0.12, 0.06, alt)
    const day = smooth(-0.03, 0.22, alt)
    const high = smooth(0, 0.32, alt)
    const dark = 1 - smooth(-0.2, 0.05, alt)
    const direct = day * cur.sun
    daylight = smooth(-0.14, 0.2, alt)

    // Road state.
    if (cur.rain > 0.02) wetness += dt * cur.rain * 0.075
    else if (cur.snow > 0.05) wetness += (0.3 - wetness) * (1 - Math.exp(-dt / 30))
    else wetness -= (dt / 100) * (1 + 1.5 * direct)
    if (cur.snow > 0.05) snow += (dt * cur.snow) / 75
    else if (snow > 0) {
      const melt = Math.min(snow, (dt / 140) * (1 + 2 * direct + 3 * cur.rain))
      snow -= melt
      wetness += melt * 0.8
    }
    // Hail lies white for a minute or two, and is not the slush that snow is.
    if (hail > 0.05) white = Math.min(0.55, white + (dt * hail) / 90)
    else white = Math.max(0, white - dt / 110)
    wetness = clamp(wetness, 0, 1)
    snow = clamp(snow, 0, 1)

    // Lightning.
    if (cur.bolt > 0.5 && kind === 'storm') {
      nextStrike -= dt
      if (nextStrike <= 0) {
        strike()
        nextStrike = 4 + random() * 11
      }
    } else nextStrike = Math.min(nextStrike, 1.5 + random() * 2.5)
    flash = 0
    let bolt = 0
    if (strikeAge < 0.8) {
      for (let i = 0; i < 4; i++) {
        const age = strikeAge - pulseAt[i]
        if (age >= 0) flash = Math.max(flash, pulseAmp[i] * Math.exp(-age / 0.055))
      }
      bolt = strikeAge < 0.16 ? strikeStrength * Math.exp(-strikeAge / 0.07) : 0
      flash = flash * strikeStrength < 0.004 ? 0 : clamp(flash * strikeStrength, 0, 1)
      strikeAge += dt
    }

    // Sky colours.
    c.zenith.copy(palette.zenithDusk).lerp(palette.zenithDay, high).lerp(palette.zenithNight, dark)
    c.horizon.copy(palette.horizonDusk).lerp(palette.horizonDay, high).lerp(palette.horizonNight, dark)
    const ambientLevel = mix(0.07, 1, daylight)
    c.cloud.copy(palette.overcast).lerp(palette.stormBase, cur.dark).multiplyScalar(ambientLevel)
    c.cloud.lerp(palette.cloudNight, dark * 0.85)
    const grey = cur.cover * cur.cover
    c.zenith.lerp(c.cloud, grey * 0.8)
    c.horizon.lerp(c.cloud, grey * 0.85)
    const sunColour = c.a.copy(palette.sunLow).lerp(palette.sunHigh, smooth(0.02, 0.4, alt))
    // A physical atmosphere (atmosphere.js, set by the host as api.atmosphere) colours the clear sky
    // and the sunlight; cloud and night keep the palette (the city's sodium glow is not in the model).
    const air = api.atmosphere?.ready ? api.atmosphere : null
    const physical = air ? (1 - grey) * (1 - dark) : 0
    if (air) {
      air.frame(sunDir, dt)
      if (alt > -0.04) sunColour.lerp(air.sunLight(sunDir, c.air), 1 - 0.6 * grey)
    }
    skyUniforms.uAtmo.value = physical > 0 ? air.texture : null
    skyUniforms.uAtmoMix.value = physical
    skyUniforms.uAtmoScale.value = air?.exposure ?? 1
    skyUniforms.uZenith.value.copy(c.zenith)
    skyUniforms.uHorizon.value.copy(c.horizon)
    skyUniforms.uSunDir.value.copy(sunDir)
    skyUniforms.uMoonDir.value.copy(moonDir)
    skyUniforms.uSunCol.value.copy(sunColour)
    skyUniforms.uSunVis.value = smooth(-0.05, 0.02, alt)
    skyUniforms.uMoonVis.value = night * smooth(-0.02, 0.1, moonDir.y)
    const golden = (1 - high) * (1 - dark) * (1 - 0.7 * grey)
    skyUniforms.uGlow.value.copy(palette.sunLow).multiplyScalar(golden * 1.5)
    skyUniforms.uCloudShade.value.copy(c.cloud)
    // Lit cloud tops take the sun colour by day and the city glow at night.
    c.b.copy(sunColour).multiplyScalar(mix(0.06, 1.25, day) * (1 - 0.86 * cur.dark))
    skyUniforms.uCloudLit.value.copy(c.cloud).lerp(c.b, 0.85 * (1 - 0.5 * dark)).lerp(palette.cloudNight, dark * 0.8)
    if (dark > 0) skyUniforms.uCloudLit.value.multiplyScalar(1 + 0.8 * dark)
    skyUniforms.uNight.value = night * (1 - grey)
    skyUniforms.uCover.value = cur.cover
    skyUniforms.uTime.value = clock % 3600
    skyUniforms.uFlash.value = flash
    skyUniforms.uBolt.value = bolt

    // Wind and cloud drift (plus Bergwind / outflow gust overlay).
    const gust = 1 + (cur.wind > 8 ? 0.3 * Math.sin(clock * 0.37) + 0.18 * Math.sin(clock * 1.31) : 0.1 * Math.sin(clock * 0.21))
    wind.set(0.82 * cur.wind * gust + (Number(api.gustX) || 0), 0, 0.57 * cur.wind * gust + (Number(api.gustZ) || 0))
    skyUniforms.uScroll.value.x += wind.x * dt * 0.0016
    skyUniforms.uScroll.value.y += wind.z * dt * 0.0016

    // Fog and lights.
    fog.density = cur.fog * (1 + 0.25 * night) + mist * mist * SIGHT + haze * 0.0011 + dust * 0.0022 + smoke * 0.0032
    fog.color.copy(c.horizon)
    if (physical > 0 && air.horizon) fog.color.lerp(air.horizon, 0.85 * physical)
    fog.color.lerp(c.cloud, cur.cover * 0.55)
    // Mist is white by day and grey before it; winter smoke is brown; Bergwind dust shifts ochre/amber.
    if (mist > 0.01) fog.color.lerp(c.b.copy(palette.overcast).multiplyScalar(mix(0.05, 0.95, daylight)), 0.75 * mist)
    if (haze > 0.01) fog.color.lerp(c.b.copy(palette.smoke).multiplyScalar(mix(0.1, 1, daylight)), 0.5 * haze)
    if (dust > 0.01) fog.color.lerp(c.b.copy(palette.dustTint).multiplyScalar(mix(0.12, 1, daylight)), 0.62 * dust)
    if (smoke > 0.01) fog.color.lerp(c.b.copy(palette.veldSmoke).multiplyScalar(mix(0.09, 0.95, daylight)), 0.65 * smoke)
    if (flash) fog.color.lerp(palette.flash, flash * 0.35)
    skyUniforms.uMist.value = Math.min(1, mist + 0.35 * haze + 0.42 * dust + 0.48 * smoke)
    skyUniforms.uFog.value.copy(fog.color)
    ambient.color.copy(palette.skyLightNight).lerp(palette.skyLightDay, daylight).lerp(palette.overcast, grey * daylight * 0.78)
    ambient.groundColor.copy(palette.groundNight).lerp(palette.groundDay, daylight)
    // Clear Highveld days are crisp hard light: warm sun, cool cerulean shadow fill, earthy bounce.
    ambient.intensity = mix(0.18, mix(0.72, 1.38, smooth(0.15, 0.85, cur.cover)) * (1 - 0.52 * cur.dark), daylight) + flash * 2.8
    if (flash) ambient.color.lerp(palette.flash, Math.min(1, flash))
    if (alt > -0.04) {
      lightDir.copy(sunDir)
      sun.color.copy(sunColour)
      sun.intensity = 3.7 * direct * (1 - 0.7 * mist)
    } else {
      lightDir.copy(moonDir)
      sun.color.copy(palette.moon)
      sun.intensity = 0.28 * night * smooth(-0.04, -0.14, alt) * (0.3 + 0.7 * (1 - grey)) * smooth(0, 0.12, moonDir.y)
    }
    follow(focus)
    if (renderer) renderer.toneMappingExposure = (mix(1.2, 1.26, night) + 0.04 * golden) * (1 - 0.08 * cur.dark * daylight)

    // Precipitation rides in a box around the camera and wraps in the shader.
    if (camera?.getWorldPosition) camera.getWorldPosition(eye)
    else eye.copy(focus)
    if (hasEye && dt > 0) {
      tmp.copy(eye).sub(lastEye).divideScalar(dt)
      if (tmp.lengthSq() > 70 * 70) tmp.set(0, 0, 0) // teleport
      eyeVelocity.lerp(tmp, 1 - Math.exp(-dt * 6))
    }
    lastEye.copy(eye)
    hasEye = true
    const particleLight = mix(0.3, 1, daylight * (1 - 0.42 * cur.dark)) + flash * 1.1
    const rainAmount = clamp(cur.rain, 0, 1),
      rainCount = rainAmount > 0.02 ? Math.floor(rainMax * rainAmount ** 0.8) : 0
    rain.visible = rainCount > 0
    rain.geometry.instanceCount = rainCount
    if (rainCount) {
      const u = rain.material.uniforms,
        fall = 9 + 2.5 * rainAmount
      rainTravel.set(wind.x * 0.9, -fall, wind.z * 0.9)
      advance(u.uOffsetA.value, rainTravel, dt, RAIN_BOX)
      advance(u.uOffsetB.value, rainTravel, dt * 0.8, RAIN_BOX)
      // The streak is the drop's motion relative to the moving camera over one exposure.
      tmp.copy(rainTravel).addScaledVector(eyeVelocity, -0.85).multiplyScalar(0.045)
      const len = tmp.length()
      tmp.multiplyScalar(clamp(len, 0.3, 2.2) / (len || 1))
      u.uStreak.value.copy(tmp)
      u.uColor.value.setRGB(0.75, 0.82, 0.91).multiplyScalar(particleLight)
      u.uOpacity.value = 0.32 + 0.16 * rainAmount
    }
    const snowAmount = clamp(cur.snow, 0, 1),
      snowCount = snowAmount > 0.02 ? Math.floor(snowMax * snowAmount) : 0
    snowfall.visible = snowCount > 0
    snowfall.geometry.instanceCount = snowCount
    if (snowCount) {
      const u = snowfall.material.uniforms
      rainTravel.set(wind.x * 0.5, -1.25, wind.z * 0.5)
      advance(u.uOffsetA.value, rainTravel, dt, SNOW_BOX)
      advance(u.uOffsetB.value, rainTravel, dt * 0.65, SNOW_BOX)
      u.uTime.value = clock % 3600
      u.uColor.value.setRGB(0.95, 0.97, 1).multiplyScalar(Math.min(1, particleLight + 0.08))
      u.uOpacity.value = 0.85
    }
    const hailCount = hail > 0.02 ? Math.floor(HAIL * hail) : 0
    hailfall.visible = stones.visible = hailCount > 0
    hailfall.geometry.instanceCount = stones.geometry.instanceCount = hailCount
    if (hailCount) {
      const u = hailfall.material.uniforms, v = stones.material.uniforms
      rainTravel.set(wind.x * 0.6, -21, wind.z * 0.6)
      advance(u.uOffsetA.value, rainTravel, dt, HAIL_BOX)
      advance(u.uOffsetB.value, rainTravel, dt * 0.85, HAIL_BOX)
      u.uTime.value = v.uTime.value = clock % 3600
      u.uColor.value.setRGB(0.95, 0.98, 1).multiplyScalar(Math.min(1.1, particleLight + 0.2))
      v.uColor.value.copy(u.uColor.value)
      u.uOpacity.value = v.uOpacity.value = 0.95
      v.uGround.value = focus.y
    }
    const dustCount = dust > 0.02 && rainAmount < 0.35 ? Math.floor(dustMax * dust) : 0
    dustfall.visible = dustCount > 0
    dustfall.geometry.instanceCount = dustCount
    if (dustCount) {
      const u = dustfall.material.uniforms
      rainTravel.set(wind.x * 1.15, -0.75, wind.z * 1.15)
      advance(u.uOffsetA.value, rainTravel, dt, RAIN_BOX)
      advance(u.uOffsetB.value, rainTravel, dt * 0.72, RAIN_BOX)
      tmp.copy(rainTravel).addScaledVector(eyeVelocity, -0.45).multiplyScalar(0.065)
      const len = tmp.length()
      tmp.multiplyScalar(clamp(len, 0.45, 2.4) / (len || 1))
      u.uStreak.value.copy(tmp)
      u.uColor.value.setRGB(0.84, 0.64, 0.38).multiplyScalar(Math.max(0.22, particleLight))
      u.uOpacity.value = 0.16 + 0.28 * dust
    }
  }
  function advance(offset, velocity, dt, box) {
    offset.x = (offset.x + velocity.x * dt) % box[0]
    offset.y = (offset.y + velocity.y * dt) % box[1]
    offset.z = (offset.z + velocity.z * dt) % box[2]
  }

  const api = {
    set(next, instant = false) {
      if (!presets[next]) next = 'clear'
      kind = next
      if (instant) {
        Object.assign(cur, presets[kind])
        settle()
        strikeAge = Infinity
        flash = 0
        nextStrike = 1.5 + random() * 2.5
        update(0, sun.target.position)
      }
      return kind
    },
    setTime(value) {
      hours = (((Number(value) || 0) % 24) + 24) % 24
      return hours
    },
    update,
    onThunder: null,
    /** What the plan of the day adds to the kind (climate.js / bergwind.js), 0 to 1 each: the host sets them, they ease in. */
    brew: 0,
    mist: 0,
    haze: 0,
    hail: 0,
    dust: 0,
    smoke: 0,
    gustX: 0,
    gustZ: 0,
    /** Eased Bergwind dust and veld-fire smoke levels, 0..1. */
    get dustLevel() {
      return dust
    },
    get smokeLevel() {
      return smoke
    },
    /** Where the sun stands on this day of the year, in degrees (rhythm.js declination). */
    declination,
    /** Hail that lies on the ground, 0 to 0.55. */
    get white() {
      return white
    },
    /** Metres anybody can see before the mist has it all: 120 in the thick of it. */
    get sight() {
      return Math.min(2000, 1.5 / Math.max(0.0001, fog.density))
    },
    /** Game hours that pass per real second. 0 keeps the clock where setTime put it. */
    rate: 0,
    sun,
    ambient,
    sky,
    fog,
    /** Direction towards the sun by day or the moon at night (what `sun` shines from). */
    lightDirection: lightDir,
    sunDirection: sunDir,
    /** Wind velocity in m/s. */
    wind,
    get kind() {
      return kind
    },
    get time() {
      return hours
    },
    set time(value) {
      api.setTime(value)
    },
    get grip() {
      return mix(mix(1, 0.72, wetness), 0.45, snow)
    },
    get wetness() {
      return wetness
    },
    get snow() {
      return snow
    },
    get night() {
      return night
    },
    /** 1 in full daylight, 0 at night. Eases slightly later than `night`, for ambient-driven tints. */
    get daylight() {
      return daylight
    },
    get flash() {
      return flash
    },
    /** Current eased cloud cover and precipitation rates, 0..1. */
    get cover() {
      return cur.cover
    },
    get rain() {
      return cur.rain
    },
    get snowfall() {
      return cur.snow
    },
    dispose() {
      if (disposed) return
      disposed = true
      scene.remove(...added)
      scene.fog = previous.fog ?? null
      sky.remove(dustfall)
      for (const mesh of [sky, rain, snowfall, hailfall, stones, dustfall]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      sun.shadow.dispose?.()
      sun.dispose?.()
      ambient.dispose?.()
      if (renderer) {
        renderer.toneMapping = previous.toneMapping
        renderer.toneMappingExposure = previous.exposure
        if (previous.colorSpace !== undefined) renderer.outputColorSpace = previous.colorSpace
        if (renderer.shadowMap) {
          renderer.shadowMap.enabled = previous.shadows
          renderer.shadowMap.type = previous.shadowType
        }
      }
    },
  }
  update(0, origin)
  return api
}
