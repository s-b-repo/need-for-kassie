// Graphics realism verification suite for Need for Kassie (gfx-real):
// Checks shader GLSL structure, #ifdef scoping, uniform declarations, PBR roughness separation,
// bloom/exposure calibration, software-WebGL shedding, blackout sign dimming, and clean disposal.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { createKeeper, detectSoftwareRenderer, calibrateLookOptions } from '../public/look.js'
import { createWeather, sunVector } from '../public/weather.js'
import { applySurfaces, detailTexture, turfTexture } from '../public/surfaces.js'
import { lacquer, setCoat } from '../public/carPaint.js'
import { createFlora } from '../public/flora.js'

const stdShader = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.standard.vertexShader,
  fragmentShader: THREE.ShaderLib.standard.fragmentShader,
})

const lambertShader = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.lambert.vertexShader,
  fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
})

const depthShader = () => ({
  uniforms: {},
  vertexShader: THREE.ShaderLib.depth.vertexShader,
  fragmentShader: THREE.ShaderLib.depth.fragmentShader,
})

function checkBalancedBraces(src, label) {
  let depth = 0
  for (const ch of src) {
    if (ch === '{') depth++
    else if (ch === '}') depth--
    assert.ok(depth >= 0, `${label}: unmatched closing brace`)
  }
  assert.equal(depth, 0, `${label}: unbalanced braces (${depth})`)
}

function checkBalancedIfdefs(src, label) {
  let depth = 0
  for (const raw of src.split('\n')) {
    const line = raw.trim()
    if (/^#(if|ifdef|ifndef)\b/.test(line)) depth++
    else if (/^#endif\b/.test(line)) depth--
    assert.ok(depth >= 0, `${label}: unmatched #endif at "${line}"`)
  }
  assert.equal(depth, 0, `${label}: unbalanced #if/#endif (${depth})`)
}

test('look.js: software WebGL detection and weather-adaptive bloom/AO/vignette calibration', () => {
  const mockGL = (name) => ({
    getContext: () => ({
      RENDERER: 0x1f01,
      UNMASKED_RENDERER_WEBGL: 0x9246,
      getExtension: (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : null),
      getParameter: () => name,
    }),
  })
  assert.equal(detectSoftwareRenderer(mockGL('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')), true)
  assert.equal(detectSoftwareRenderer(mockGL('llvmpipe (LLVM 15.0.6, 256 bits)')), true)
  assert.equal(detectSoftwareRenderer(mockGL('Microsoft Basic Render Driver')), true)
  assert.equal(detectSoftwareRenderer(mockGL('ANGLE (NVIDIA GeForce RTX 4070)')), false)
  assert.equal(detectSoftwareRenderer(null), false)

  // Daylight trims bloom so sunlit white cars never blow out; night/wet/flash lift it cleanly.
  const day = calibrateLookOptions({ bloom: 0.35, shade: 0.85, vignette: 0.26, grain: 0.014, night: 0 }, { night: 0, wetness: 0, snow: 0, cover: 0.2, flash: 0, sunDirection: sunVector(12) }, { effects: 2 })
  const night = calibrateLookOptions({ bloom: 0.75, shade: 0.85, vignette: 0.26, grain: 0.034, night: 1 }, { night: 1, wetness: 0, snow: 0, cover: 0.2, flash: 0, sunDirection: sunVector(0) }, { effects: 2 })
  const wet = calibrateLookOptions({ bloom: 0.35, shade: 0.85, night: 0 }, { night: 0, wetness: 1, snow: 0, cover: 0.9, flash: 0, sunDirection: sunVector(13) }, { effects: 2 })
  const flash = calibrateLookOptions({ bloom: 0.35, shade: 0.85, night: 0 }, { night: 0, wetness: 1, snow: 0, cover: 1, flash: 1, sunDirection: sunVector(13) }, { effects: 2 })
  const ultraDay = calibrateLookOptions({ bloom: 0.35, shade: 0.85, rush: 0.06, night: 0 }, { night: 0, wetness: 0, snow: 0, cover: 0.2, flash: 0, sunDirection: sunVector(12) }, { effects: 3 })
  const soft = calibrateLookOptions({ bloom: 0.5, shade: 0.85, night: 0 }, { night: 0, wetness: 0, snow: 0, cover: 0.2, flash: 0, sunDirection: sunVector(12) }, { effects: 3, software: true })
  const plain = calibrateLookOptions({ bloom: 0.5, shade: 0.85, lens: 0.4, rush: 0.05, grain: 0.03, vignette: 0.5, night: 1 }, null, { effects: 0 })
  const zeroes = calibrateLookOptions({ bloom: 0, shade: 0, vignette: 0, grain: 0, night: 0 }, { night: 0, wetness: 1, snow: 0, cover: 0.2, flash: 1, sunDirection: sunVector(12) }, { effects: 2 })

  assert.ok(day.bloom < 0.25, `day bloom stays selective (${day.bloom})`)
  assert.ok(night.bloom > day.bloom * 2.5, 'night bloom sings for lights/neon')
  assert.ok(wet.bloom > day.bloom, 'wet streets get slight specular bloom lift')
  assert.ok(flash.bloom > wet.bloom, 'lightning flash boosts bloom momentarily')
  assert.equal(ultraDay.ultra, true)
  assert.ok(ultraDay.shade >= day.shade && ultraDay.bloom <= day.bloom)
  assert.equal(soft.ultra, false, 'software WebGL sheds ultra MSAA')
  assert.equal(soft.shade, 0, 'software WebGL skips heavy AO')
  assert.equal(plain.plain, true)
  assert.equal(plain.shade, 0)
  assert.equal(plain.lens, 0)
  assert.equal(zeroes.bloom, 0, 'explicit bloom: 0 preserved')
  assert.equal(zeroes.vignette, 0, 'explicit vignette: 0 preserved')
  assert.equal(zeroes.grain, 0, 'explicit grain: 0 preserved')

  // Keeper contract remains intact.
  const k = createKeeper(2)
  assert.equal(k.wanted, 2)
})

test('weather.js: calibrated Gauteng exposure, shadow bias, golden-hour warmth, and balanced sky GLSL', () => {
  const src = readFileSync('public/weather.js', 'utf8')
  assert.ok(src.includes('venusBand'), 'anti-solar twilight arch present')
  assert.ok(src.includes('silver'), 'cloud silver-lining scatter present')
  assert.ok(src.includes('branchPath'), 'secondary forked lightning branch present')
  assert.ok(src.includes('forkTaper'), 'forked lightning jitter tapers from branch root')
  assert.ok(!src.includes('float warp = fbm('), 'cloud warp uses 2-octave value noise (14 total calls/px < 15)')
  assert.ok(!src.includes('for (int i = 0; i < 5; i++)'), 'fbm kept at 4 octaves for FPS')

  const scene = new THREE.Scene()
  const renderer = { toneMapping: 0, toneMappingExposure: 1, shadowMap: {} }
  const weather = createWeather({ scene, renderer, camera: new THREE.PerspectiveCamera() })
  const focus = new THREE.Vector3()
  weather.setTime(12)
  weather.update(0.016, focus)
  const expNoon = renderer.toneMappingExposure
  assert.ok(expNoon >= 1.0 && expNoon <= 1.25, `noon exposure tamed against white blowout (${expNoon})`)
  assert.ok(weather.sun.shadow.bias > -0.00035 && weather.sun.shadow.normalBias < 0.08)

  weather.setTime(17.5)
  weather.update(0.016, focus)
  assert.ok(renderer.toneMappingExposure > expNoon, 'golden hour lifts gently vs midday')

  weather.setTime(23)
  weather.update(0.016, focus)
  assert.ok(renderer.toneMappingExposure > expNoon && renderer.toneMappingExposure < 1.3, 'night exposure balanced')
  assert.ok(weather.sky.material.fragmentShader.includes('uSunDir'))
  checkBalancedBraces(weather.sky.material.vertexShader, 'weather sky vertex')
  checkBalancedBraces(weather.sky.material.fragmentShader, 'weather sky fragment')
  weather.dispose()
})

test('surfaces.js: 512x512 cached detail/turf textures, pool hook for neon.js, dry vs wet PBR roughness & safe GLSL', () => {
  const det = detailTexture()
  const trf = turfTexture()
  assert.equal(det.image.width, 512)
  assert.equal(det.image.height, 512)
  assert.equal(det.anisotropy, 8)
  assert.equal(trf.image.width, 512)
  assert.equal(trf.anisotropy, 8)
  det.dispose()
  trf.dispose()

  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x88aadd, 0.0002)
  const materials = {
    walls: new THREE.MeshStandardMaterial({ vertexColors: true }),
    roads: new THREE.MeshStandardMaterial({ vertexColors: true }),
    paving: new THREE.MeshStandardMaterial({ vertexColors: true }),
    land: new THREE.MeshStandardMaterial({ vertexColors: true }),
    roofs: new THREE.MeshStandardMaterial({ vertexColors: true }),
    ground: new THREE.MeshStandardMaterial(),
  }
  const uniforms = {
    uNight: { value: 0 },
    uWet: { value: 0 },
    uSnow: { value: 0 },
    uGround: { value: null },
    uGroundBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uGroundGain: { value: 1 },
  }
  const dispose = applySurfaces(scene, materials, uniforms, null)

  for (const [name, mat] of Object.entries(materials)) {
    const s = stdShader()
    mat.onBeforeCompile(s)
    assert.ok(s.uniforms.uPatina && s.uniforms.uTurf && s.uniforms.uSkyTint && s.uniforms.uLights, `${name} uniforms wired`)
    checkBalancedBraces(s.vertexShader, `surfaces:${name} vert`)
    checkBalancedBraces(s.fragmentShader, `surfaces:${name} frag`)
    checkBalancedIfdefs(s.vertexShader, `surfaces:${name} vert ifdef`)
    checkBalancedIfdefs(s.fragmentShader, `surfaces:${name} frag ifdef`)
    if (name === 'roads') {
      assert.match(s.fragmentShader, /\bfloat\s+pool\s*=/, 'neon.js pool regex contract preserved')
      assert.ok(s.fragmentShader.includes('dryRoadRough') && s.fragmentShader.includes('oilSpot'), 'dry/damp/puddle roughness & oil spot present')
      assert.ok(s.fragmentShader.includes('roughnessFactor=gRoadRough;'), 'puddles keep crisp 0.048 mirror roughness')
      assert.ok(s.fragmentShader.includes('abs(rdet)>1e-6'), 'road bump determinant NaN-guarded')
    }
    if (name === 'walls') {
      assert.ok(s.fragmentShader.includes('gFacadeRough') && s.fragmentShader.includes('gPaneJitter') && s.fragmentShader.includes('gShopGlow'))
      assert.ok(s.fragmentShader.includes('uLights'), 'lit windows & shop glow respect blackout mode')
      assert.ok(s.fragmentShader.includes('abs(wdet)>1e-6'), 'facade bump determinant NaN-guarded')
    }
    if (name === 'paving') assert.ok(s.fragmentShader.includes('gPaveWet') && s.fragmentShader.includes('abs(pdet)>1e-6'))
    if (name === 'roofs') assert.ok(s.fragmentShader.includes('gRoofRough') && s.fragmentShader.includes('abs(fdet)>1e-6'))
  }
  dispose()
  for (const mat of Object.values(materials)) mat.dispose()
})

test('carPaint.js: dual-lobe clearcoat, matte/chrome bounds, uniform-flow wet derivatives, negative-diffuse fix', () => {
  for (const cfg of [
    { mixed: true },
    { mixed: true, finish: { strength: 0.1, trim: [0.9, 0] } },
    { mixed: true, finish: { strength: 2.6, pearl: 0.4, trim: [0.9, 0] } },
    { glass: true },
  ]) {
    const m = lacquer(new THREE.MeshStandardMaterial(), cfg)
    const s = stdShader()
    m.onBeforeCompile(s)
    checkBalancedBraces(s.vertexShader, 'carPaint vert')
    checkBalancedBraces(s.fragmentShader, 'carPaint frag')
    checkBalancedIfdefs(s.vertexShader, 'carPaint vert ifdef')
    checkBalancedIfdefs(s.fragmentShader, 'carPaint frag ifdef')
    assert.ok(s.fragmentShader.includes('saturate(1.0 - 0.55 * min(coatAmount, 1.25))'), 'diffuse conservation clamped against negative values on wet chrome')
    assert.ok(s.fragmentShader.includes('if (uCoatGain > 1.08)'), 'rain-bead derivatives run inside uniform branch')
    assert.ok(s.fragmentShader.indexOf('if (uCoatGain > 1.08)') < s.fragmentShader.indexOf('if (coatPaint > 0.01)'), 'rain-bead derivatives run outside non-uniform vCoat branch')
    assert.ok(s.fragmentShader.includes('lobeTight') && s.fragmentShader.includes('lobeSoft'), 'dual-lobe clearcoat active')
    assert.ok(s.fragmentShader.includes('flakeHue'), 'metallic micro-flake shimmer active')
    m.dispose()
  }
  setCoat(1.9, 0.8)
  setCoat(1, 0)
})

test('flora.js: #ifdef FLORA_SHADED scoping, crown gradient, backlit translucency, and depth pass sync', () => {
  const src = readFileSync('public/flora.js', 'utf8')
  assert.ok(src.includes('#ifdef FLORA_SHADED'))
  const flora = createFlora()
  const ls = lambertShader()
  flora.material.onBeforeCompile(ls)
  checkBalancedBraces(ls.vertexShader, 'flora mat vert')
  checkBalancedBraces(ls.fragmentShader, 'flora mat frag')
  checkBalancedIfdefs(ls.vertexShader, 'flora mat vert ifdef')
  checkBalancedIfdefs(ls.fragmentShader, 'flora mat frag ifdef')
  assert.ok(ls.vertexShader.includes('vFloraRad') && ls.fragmentShader.includes('vFloraRad'))
  assert.ok(ls.fragmentShader.includes('min(fAO * fGrad * fTint, vec3(1.22))'), 'sunlit crown multiplier capped against bloom blowout')
  assert.ok(ls.fragmentShader.includes('fBack') && ls.fragmentShader.includes('#if NUM_DIR_LIGHTS > 0'))

  const ds = depthShader()
  flora.depth.onBeforeCompile(ds)
  checkBalancedBraces(ds.vertexShader, 'flora depth vert')
  checkBalancedBraces(ds.fragmentShader, 'flora depth frag')
  checkBalancedIfdefs(ds.vertexShader, 'flora depth vert ifdef')
  assert.ok(!ds.vertexShader.includes('#define FLORA_SHADED'), 'depth shader must not enable FLORA_SHADED')
  assert.ok(ds.vertexShader.includes('crossLean') && ls.vertexShader.includes('crossLean'), 'depth shadows match multi-phase sway')
  flora.dispose()
})

test('city.js: blackout sign dimming, calibrated wet roughness, per-building tint variation', () => {
  const src = readFileSync('public/city.js', 'utf8')
  assert.ok(src.includes('signs.emissiveIntensity = (0.05 + 0.55 * night) * (0.14 + 0.86 * lights)'), 'signs dim during blackout')
  assert.ok(src.includes('roads.roughness = 0.92 - 0.5 * wet'), 'non-puddle damp road roughness stays realistic')
  assert.ok(src.includes('const tintL = 0.91 + 0.18 * hash'), 'per-building warm/cool tint variation active')
  assert.ok(src.includes('SOFFIT = rgb(0x5b5a55)'), 'bridge soffit contrast deepened')
})
