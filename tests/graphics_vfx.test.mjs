// Graphics & visual VFX verification suite (Phase 2A):
// Verifies volumetric smoke & exhaust flares (smokeFx.js), persistent skidmarks & wet tyre spray
// (skidmarks.js), feathered helicopter searchlight cone fixing clipping veil (beams.js), reactive
// post/look calibration (post.js, look.js), concrete patina & water glints (city.js), pow-free
// farland breakup (farland.js), smooth highway pools (highway.js), robot signal halos & ground glow
// (junctions.js), sculpted commuter shadows & night glare (commuters.js), and photo grids (photomode.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { createSmokeFx, ambientSmokeTint } from '../public/smokeFx.js'
import { createSkidmarks, surfaceMarkStyle } from '../public/skidmarks.js'
import { createSearchlight } from '../public/beams.js'
import { calibrateLookOptions } from '../public/look.js'
import { sunVector } from '../public/weather.js'
import { createCity } from '../public/city.js'
import { createFarland } from '../public/farland.js'
import { createHighway } from '../public/highway.js'
import { junctionDetails } from '../public/junctions.js'
import { createCommuters } from '../public/commuters.js'
import { GRIDS } from '../public/photomode.js'
import { page } from './fakedom.mjs'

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

test('beams.js createSearchlight: feathered radial fade, near-camera clipping guard, soft ground pool', () => {
  const sl = createSearchlight(THREE, { radius: 6.5 })
  assert.equal(sl.cone.name, 'chopper-searchlight-cone')
  assert.equal(sl.pool.name, 'chopper-searchlight-pool')
  checkBalancedBraces(sl.cone.material.vertexShader, 'searchlight cone vert')
  checkBalancedBraces(sl.cone.material.fragmentShader, 'searchlight cone frag')
  checkBalancedBraces(sl.pool.material.vertexShader, 'searchlight pool vert')
  checkBalancedBraces(sl.pool.material.fragmentShader, 'searchlight pool frag')
  assert.ok(sl.cone.material.fragmentShader.includes('camFade'), 'near-camera fade guards against viewport clipping veil')
  assert.ok(sl.cone.material.fragmentShader.includes('radial = edge * edge * edge'), 'radial Fresnel dissolves cone silhouette')

  // Off in daytime, active at night and aims from helicopter to target cleanly.
  sl.update({ from: { x: 0, y: 45, z: 0 }, target: { x: 10, y: 0, z: 12 }, night: 0, lit: true })
  assert.equal(sl.cone.visible, false)
  assert.equal(sl.pool.visible, false)

  sl.update({ from: { x: 0, y: 45, z: 0 }, target: { x: 10, y: 0, z: 12 }, night: 0.9, wet: 0.8, time: 3.5, lit: true })
  assert.equal(sl.cone.visible, true)
  assert.equal(sl.pool.visible, true)
  assert.ok(sl.cone.material.uniforms.uStrength.value > 0.1 && sl.cone.material.uniforms.uStrength.value < 0.35)
  assert.ok(sl.pool.position.x === 10 && sl.pool.position.z === 12)
  assert.ok(Math.abs(sl.cone.scale.y - Math.hypot(10, -45, 12)) < 1e-4)

  sl.dispose()
})

test('smokeFx.js: 2 instanced draws, day/night ambient shading, direct emit and world.js pool bridge', () => {
  const day = ambientSmokeTint(0), night = ambientSmokeTint(1)
  assert.ok(night.day[0] < day.day[0] * 0.5, 'night smoke darkens instead of glowing flat white')
  assert.ok(night.rim[0] > 0.1, 'night smoke picks up warm sodium underside bounce')

  const scene = new THREE.Scene()
  const fx = createSmokeFx(scene, { low: false })
  checkBalancedBraces(fx.smokeMesh.material.vertexShader, 'smoke vert')
  checkBalancedBraces(fx.smokeMesh.material.fragmentShader, 'smoke frag')
  checkBalancedBraces(fx.flashMesh.material.vertexShader, 'flash vert')
  checkBalancedBraces(fx.flashMesh.material.fragmentShader, 'flash frag')

  fx.emitDrift(1, 0.3, 2, 0.2, 0.8, -0.5)
  fx.emitTactical(0, 0.6, 5, 0, 1.2, 0)
  fx.emitBackfire(0, 0.4, 2.2, 0, 0, 3, { surge: true })
  const counts = fx.update(0.05, { night: 0.7, time: 1.2 })
  assert.equal(counts.smoke, 2)
  assert.equal(counts.flash, 1)
  assert.equal(fx.smokeMesh.geometry.instanceCount, 2)
  assert.equal(fx.flashMesh.geometry.instanceCount, 1)

  // Drop-in bridge hides legacy sphere meshes and packs active slots into the 2 instanced meshes.
  const dummyMesh = (x, y, z, opacity = 0.4) => ({
    position: new THREE.Vector3(x, y, z),
    scale: new THREE.Vector3(0.7, 0.7, 0.7),
    material: { opacity, color: new THREE.Color(0xff9933) },
    visible: true,
  })
  const driftPool = [{ m: dummyMesh(3, 0.4, 4), age: 0.2, life: 0.8 }]
  const tacPool = [{ m: dummyMesh(5, 0.8, 6), age: 0.5, life: 2.0 }]
  const bfPool = [{ m: dummyMesh(1, 0.3, 2, 0.9), age: 0.04, life: 0.14 }]
  const synced = fx.syncFromPools(driftPool, tacPool, bfPool, { night: 0.9, time: 2 })
  assert.equal(synced.smoke, 2)
  assert.equal(synced.flash, 1)
  assert.equal(driftPool[0].m.visible, false, 'legacy drift sphere hidden')
  assert.equal(tacPool[0].m.visible, false, 'legacy tactical sphere hidden')
  assert.equal(bfPool[0].m.visible, false, 'legacy backfire sphere hidden')

  fx.clear()
  assert.equal(fx.smokeMesh.visible, false)
  assert.equal(fx.flashMesh.visible, false)
  fx.dispose()
  assert.equal(scene.children.length, 0)
})

test('skidmarks.js: continuous dual-wheel ribbons by surface type and wet/snow/dust tyre spray', () => {
  const dryTar = surfaceMarkStyle({ offRoad: false, wet: 0, snow: 0 })
  const dirt = surfaceMarkStyle({ offRoad: true, wet: 0, snow: 0 })
  const snow = surfaceMarkStyle({ offRoad: false, wet: 0.2, snow: 0.8 })
  assert.ok(dryTar.color[0] < 0.05 && dirt.color[0] > dryTar.color[0] * 3, 'dirt ruts warmer than tarmac rubber')
  assert.ok(snow.width > dryTar.width, 'snow ruts slightly wider')

  const scene = new THREE.Scene()
  const skids = createSkidmarks(scene, { low: false })
  checkBalancedBraces(skids.marksMesh.material.vertexShader, 'skid vert')
  checkBalancedBraces(skids.marksMesh.material.fragmentShader, 'skid frag')
  checkBalancedBraces(skids.sprayMesh.material.vertexShader, 'spray vert')
  checkBalancedBraces(skids.sprayMesh.material.fragmentShader, 'spray frag')

  // Simulate drifting in rain across 6 frames -> should lay continuous left+right segments & spray.
  let out
  for (let i = 0; i < 6; i++) {
    out = skids.update(0.05, {
      time: i * 0.05, x: 0, y: 0, z: -i * 1.4, heading: 0, vx: 0, vz: -28,
      speed: 28, slip: 0.45, braking: false, handbrake: true, air: false,
      track: 1.7, rear: 1.4, wet: 0.85, snow: 0, offRoad: false, night: 0.8, taillight: true,
    })
  }
  assert.ok(out.segments >= 8, `expected >= 8 skid quads, got ${out.segments}`)
  assert.ok(out.spray >= 2, `expected active wet tyre spray, got ${out.spray}`)
  assert.equal(skids.marksMesh.visible, true)
  assert.equal(skids.sprayMesh.visible, true)

  skids.clear()
  assert.equal(skids.marksMesh.visible, false)
  assert.equal(skids.sprayMesh.visible, false)
  skids.dispose()
  assert.equal(scene.children.length, 0)
})

test('look.js & post.js: reactive boost/surge rush, chroma, dashcam rain, golden hour & slow-mo/pursuit', () => {
  const postSrc = readFileSync('public/post.js', 'utf8')
  assert.ok(postSrc.includes('rainDrops('), 'dashcam raindrop shader present')
  assert.ok(postSrc.includes('uSunGlow') && postSrc.includes('uChroma') && postSrc.includes('uPursuit'))
  checkBalancedBraces(postSrc, 'post.js source')

  const duskWeather = { night: 0.05, wetness: 0.9, snow: 0, cover: 0.1, flash: 0, rain: 0.8, sunDirection: sunVector(17.6) }
  const idle = calibrateLookOptions({ rush: 0.02, lens: 0, night: 0.05 }, duskWeather, { effects: 2 })
  const boosted = calibrateLookOptions({ rush: 0.02, boost: 1, surge: 0.5, lens: 0.42, slowmo: 0.6, pursuit: 0.8, night: 0.05 }, duskWeather, { effects: 2 })
  const plain = calibrateLookOptions({ boost: 1, surge: 1, lens: 0.42, rain: 1, slowmo: 1, pursuit: 1 }, duskWeather, { effects: 0 })

  assert.ok(idle.golden > 0.35, `golden hour weight active (${idle.golden})`)
  assert.equal(idle.rain, 0, 'chase cam (lens 0) skips windshield raindrops')
  assert.ok(boosted.rush > idle.rush + 0.03, 'boost+surge lifts radial speed rush')
  assert.ok(boosted.chroma > 0.01, 'boost+surge adds peripheral chroma kick')
  assert.ok(boosted.rain > 0.7, 'dashcam in rain enables windshield beads')
  assert.equal(boosted.slowmo, 0.6)
  assert.equal(boosted.pursuit, 0.8)
  assert.equal(plain.plain, true)
  assert.equal(plain.rain, 0)
  assert.equal(plain.chroma, 0)
  assert.equal(plain.golden, 0)
  assert.equal(plain.pursuit, 0)
})

test('city.js concrete patina & water glints + farland.js pow-free terrain breakup compile cleanly', () => {
  const dom = page()
  try {
    const scene = new THREE.Scene()
    const city = createCity(scene, { low: true })
    const citySrc = readFileSync('public/city.js', 'utf8')
    assert.ok(citySrc.includes('kassie-concrete-patina'), 'bridge concrete weathering shader active')
    assert.ok(citySrc.includes('wGlint'), 'water capillary sun-glint active')
    city.dispose()

    const far = createFarland({ scene, terrain: { flat: false, height: () => 50 }, low: true })
    const fShader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <dithering_fragment>',
    }
    far.mesh.material.onBeforeCompile(fShader)
    assert.doesNotMatch(fShader.fragmentShader, /pow\s*\(/, 'farland stays strictly pow()-free')
    assert.ok(fShader.fragmentShader.includes('veldTint') && fShader.fragmentShader.includes('ridgeAir'))
    checkBalancedBraces(fShader.fragmentShader, 'farland frag')
    far.dispose()
  } finally {
    dom.leave()
  }
})

test('highway.js Gaussian lamp pools, junctions.js signal halos/ground glow, commuters.js glare & photomode GRIDS', () => {
  const dom = page()
  try {
    const hw = createHighway({ low: false, load: false })
    const poolMesh = hw.group.children.find((m) => m.name === 'highway-pools')
    assert.ok(poolMesh?.material?.map?.isDataTexture, 'highway lamp pools use smooth DataTexture instead of faceted circle')
    assert.equal(poolMesh?.material?.vertexColors, true, 'highway poolMaterial keeps vertexColors:true for powermap lampPower() vColor')
    assert.ok(poolMesh?.geometry?.getAttribute('color'), 'highway poolGeo provides color vertex attribute for lampPower()')
    hw.dispose()

    const scene = new THREE.Scene()
    const j = junctionDetails(scene, () => 0, () => 0, false)
    const nodes = [{
      x: 10, z: -10, signal: true, edges: [],
      heads: [{ arm: 0, x: 10, y: 0, z: -10, gone: false }],
    }]
    j.update(nodes, { x: 0, z: 0, h: 0 }, 1, { time: 2, signalMode: 'live' }, false, { night: 0.9, wet: 0.7 })
    assert.equal(j.lamp.count, 1)
    assert.equal(j.halo.count, 1)
    assert.equal(j.groundGlow.count, 1)
    assert.equal(j.halo.visible, true)
    assert.equal(j.groundGlow.visible, true)
    j.dispose()

    const comm = createCommuters(scene, { low: false, limit: 8, reach: 90 })
    const view = {
      n: 1, x: new Float64Array([10]), y: new Float64Array([0]), z: new Float64Array([-10]),
      h: new Float64Array([0]), kind: new Uint8Array([0]), tint: new Uint8Array([0]), v: new Float32Array([12]),
    }
    comm.update(view, { x: 0, z: 0 }, 0.95, 1.0)
    const root = scene.getObjectByName('commuters')
    const glare = root.getObjectByName('commuter-glare')
    const contact = root.getObjectByName('commuter-contact')
    assert.ok(contact?.material?.map?.isDataTexture, 'sculpted chassis contact shadow texture present')
    assert.ok(glare && glare.count === 4 && glare.visible, `expected 4 night headlight/taillight glare sprites, got ${glare?.count}`)
    comm.dispose()

    const garageSrc = readFileSync('public/garage3d.js', 'utf8')
    assert.ok(garageSrc.includes('ACESFilmicToneMapping'), 'garage3d uses ACESFilmicToneMapping')
    assert.ok(garageSrc.includes('setMood(') && garageSrc.includes('glowPool'), 'garage3d showroom mood & floor glow pool present')
    assert.ok(!garageSrc.includes('setCoat(1 + 0.2 * moodNow') && garageSrc.includes('setCoat(1, 0)'), 'garage3d keeps setCoat(1, 0) indoors (below 1.08 rain-bead threshold & night=0)')

    const surfSrc = readFileSync('public/surfaces.js', 'utf8')
    assert.ok(surfSrc.includes('float snowRut=0.;') && surfSrc.includes('snowSpark'), 'surfaces.js snow tyre-track ruts & crystal micro-sparkle present')
    assert.match(surfSrc, /\bfloat\s+pool\s*=/, 'neon.js pool contract preserved')

    const styleCss = readFileSync('public/style.css', 'utf8')
    assert.ok(styleCss.includes('aside::after') && styleCss.includes('#parts::-webkit-scrollbar'), 'garage #parts scroll fade & styled thin scrollbar present')

    const worldSrc = readFileSync('public/world.js', 'utf8')
    assert.ok(worldSrc.includes('createSearchlight(THREE'), 'world.js uses feathered createSearchlight fixing chopper clipping veil')
    assert.ok(worldSrc.includes('createSmokeFx(scene') && worldSrc.includes('smokeFx.syncFromPools('), 'world.js wires volumetric smokeFx')
    assert.ok(worldSrc.includes('createSkidmarks(scene') && worldSrc.includes('skidmarks.update('), 'world.js wires persistent skidmarks & spray')
    assert.ok(worldSrc.includes('lampPoolTex') && worldSrc.includes('lampPoolTex.dispose()'), 'world.js smooth streetlamp pool texture wired & disposed')
    assert.ok(worldSrc.includes('smokeFx.dispose()') && worldSrc.includes('skidmarks.dispose()') && worldSrc.includes('searchlight?.dispose?.()'), 'world.js disposes all new VFX in leave()')
    assert.ok(worldSrc.includes("g.fillText('N', nrx"), 'drawMap() renders rotating North compass badge')
    assert.ok(worldSrc.includes('\\u00A0m') || worldSrc.includes('\u00A0m'), 'signal distance uses non-breaking space')

    const worldCss = readFileSync('public/world.css', 'utf8')
    assert.ok(worldCss.includes('#rw-signal') && /#rw-signal\s*\{[^}]*white-space:\s*nowrap/.test(worldCss), 'world.css #rw-signal prevents orphan M wrap')

    assert.ok(Array.isArray(GRIDS) && GRIDS.length >= 4 && GRIDS[0].id === 'off')
    assert.ok(GRIDS.some((g) => g.id === 'thirds' && g.lines.length === 2))
  } finally {
    dom.leave()
  }
})
