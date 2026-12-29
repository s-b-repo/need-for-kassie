// Verification tests for client-side XSS/JSON hardening, zero-alloc hot loops & idle GPU upload
// skipping, anisotropic texture filtering, CSM/studio shadow crispness, and HUD tabular-nums polish.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as THREE from '../public/three.module.min.js'
import { createSmokeFx, ambientSmokeTint } from '../public/smokeFx.js'
import { createSkidmarks, surfaceMarkStyle } from '../public/skidmarks.js'
import { createCommuters } from '../public/commuters.js'
import { buildCar } from '../public/cars3d.js'
import { factory } from '../public/model.js'
import { detailTexture, turfTexture } from '../public/surfaces.js'
import { tuneCascadeShadows } from '../public/look.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const worldSrc = read('../public/world.js')
const gameSrc = read('../public/game.js')
const smokeSrc = read('../public/smokeFx.js')
const skidSrc = read('../public/skidmarks.js')
const walkersSrc = read('../public/walkers.js')
const roamSrc = read('../public/roam.js')
const citySrc = read('../public/city.js')
const carsSrc = read('../public/cars3d.js')
const garageSrc = read('../public/garage3d.js')
const postSrc = read('../public/post.js')
const worldCss = read('../public/world.css')
const styleCss = read('../public/style.css')

function sliceFn(src, marker) {
  const start = src.indexOf(marker)
  assert.ok(start >= 0, 'Could not find ' + marker)
  const open = src.indexOf('{', start)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  throw new Error('Unclosed block for ' + marker)
}

test('Client-side security: escapeHtml, safeJsonParse & sanitizePeerText neutralize XSS and prototype pollution', () => {
  const secCtx = { Set, String, JSON }
  const escapeHtml = vm.runInNewContext(`(${sliceFn(worldSrc, 'export function escapeHtml(s)').replace(/^export /, '')})`, secCtx)
  const badKeysLine = worldSrc.match(/const BAD_JSON_KEYS = [^\n]+/)
  assert.ok(badKeysLine, 'BAD_JSON_KEYS exists in world.js')
  const safeJsonParse = vm.runInNewContext(`(() => { ${badKeysLine[0]}; ${sliceFn(worldSrc, 'export function safeJsonParse(raw, fallback = null)').replace(/^export /, '')}; return safeJsonParse })()`, secCtx)
  const sanitizePeerText = vm.runInNewContext(`(${sliceFn(worldSrc, 'export function sanitizePeerText(s, maxLen = 80)').replace(/^export /, '')})`, secCtx)

  assert.equal(
    escapeHtml('<img src=x onerror="alert(\'xss\')">&'),
    '&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;',
  )
  assert.equal(escapeHtml(null), '')
  assert.equal(escapeHtml(undefined), '')

  // Prototype-polluting payloads must be stripped cleanly without mutating Object.prototype.
  const payload = '{"ok":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"bad":1}},"nested":{"prototype":{"x":2},"safe":"yes"}}'
  const parsed = safeJsonParse(payload, {})
  assert.equal(parsed.ok, 1)
  assert.equal(parsed.nested.safe, 'yes')
  assert.equal(Object.prototype.polluted, undefined)
  assert.equal(Object.prototype.bad, undefined)
  assert.equal(Object.hasOwn(parsed, '__proto__'), false)
  assert.equal(Object.hasOwn(parsed, 'constructor'), false)
  assert.equal(Object.hasOwn(parsed.nested, 'prototype'), false)

  // Malformed / empty JSON returns fallback safely.
  assert.deepEqual(safeJsonParse('{broken json', { fb: 1 }), { fb: 1 })
  assert.equal(safeJsonParse('', null), null)
  assert.equal(safeJsonParse(null, 42), 42)

  // Peer text sanitizer strips control characters, HTML tags/angle brackets, and clamps length.
  assert.equal(sanitizePeerText('<script>\x00alert(1)\n</script>  Sharp!'), 'script alert(1) /script Sharp!')
  assert.equal(sanitizePeerText('A'.repeat(200), 16).length, 16)
})

test('Client-side security: game.js and world.js escape dynamic HTML and guard JSON/WS/peer inputs', () => {
  // game.js escapes dynamic values interpolated into innerHTML templates.
  assert.ok(gameSrc.includes('value="${esc(driveControls.plateText)}"'), 'plateText escaped in plateRows')
  assert.ok(gameSrc.includes('${esc(driveControls.plateProv)}'), 'plateProv escaped in plateRows')
  assert.ok(gameSrc.includes('value="${esc(m.name)}"'), 'car name escaped in carPage')
  assert.ok(gameSrc.includes('${esc(unit.about)}'), 'unit.about escaped')
  assert.ok(gameSrc.includes('${esc(curGadget.name)}'), 'curGadget.name escaped')
  assert.ok(gameSrc.includes('${esc(c.crew)}'), 'crew name escaped')
  assert.ok(gameSrc.includes('esc(t.text)'), 'goal text escaped')
  assert.ok(gameSrc.includes('esc(tracks[id].name)'), 'peer race track name escaped')
  assert.ok(gameSrc.includes('esc(CONTAINS.join'), 'ageGate rating descriptors escaped')

  // game.js guards persisted garage JSON, WebSocket messages, WS hash token, and version URL.
  assert.match(gameSrc, /safeJsonParse\(acctStorage\.getItem\(GARAGE_KEY\)/, 'GARAGE_KEY uses safeJsonParse')
  assert.match(gameSrc, /socket\.onmessage = \(e\) => \{\s*const m = safeJsonParse\(e\.data, null\)/, 'socket.onmessage uses safeJsonParse')
  assert.match(gameSrc, /location\.hash\.slice\(1\) \|\| ''\)\.replace\(\/\[\^A-Za-z0-9\._~-\]\/g, ''\)/, 'WS token sanitized')
  assert.match(gameSrc, /\^https\?:\\\/\\\//, 'version tooltip URL scheme checked')

  // world.js sanitizes online peer callouts, guild events, and peer IDs.
  assert.ok(worldSrc.includes('sanitizePeerText(event?.text'), 'peer callout text sanitized')
  assert.ok(worldSrc.includes('sanitizePeerText(ctx?.from'), 'peer callout sender sanitized')
  assert.ok(worldSrc.includes('sanitizePeerText(event.name'), 'guild rally name sanitized')
  assert.ok(worldSrc.includes('safeJsonParse(JSON.stringify(wear.parts)'), 'lend() uses safeJsonParse')
})

test('smokeFx: zero idle GPU buffer uploads and zero per-frame closure/tint allocations', () => {
  const scene = new THREE.Scene()
  const fx = createSmokeFx(scene, { low: false })
  try {
    const sPos = fx.smokeMesh.geometry.attributes.aPos
    const fPos = fx.flashMesh.geometry.attributes.aPos
    assert.equal(fx.smokeMesh.visible, false, 'starts hidden when empty')
    assert.equal(fx.flashMesh.visible, false, 'flash starts hidden when empty')

    const v0s = sPos.version
    const v0f = fPos.version
    for (let i = 0; i < 10; i++) {
      const r = fx.update(0.016, { night: 0.3, time: i * 0.016 })
      assert.equal(r.smoke, 0)
      assert.equal(r.flash, 0)
      const s = fx.syncFromPools([], [], [], { night: 0.3, time: i * 0.016 })
      assert.equal(s.smoke, 0)
      assert.equal(s.flash, 0)
    }
    assert.equal(sPos.version, v0s, 'idle smoke never flags needsUpdate')
    assert.equal(fPos.version, v0f, 'idle flash never flags needsUpdate')

    // Emit active particles -> uploads once per active frame -> expires -> hides -> zero idle uploads.
    fx.emitDrift(0, 1, 0, 0, 1, 0, { life: 0.2 })
    fx.emitBackfire(0, 1, 0, 0, 0, 0, { life: 0.1 })
    const rActive = fx.update(0.05, { night: 0.5, time: 1 })
    assert.equal(rActive.smoke, 1)
    assert.equal(rActive.flash, 1)
    assert.equal(fx.smokeMesh.visible, true)
    assert.equal(fx.flashMesh.visible, true)
    assert.ok(sPos.version > v0s)
    assert.ok(fPos.version > v0f)

    // Advance past lifetime so both return to 0.
    for (let i = 0; i < 6; i++) fx.update(0.08, { night: 0.5, time: 2 + i * 0.08 })
    assert.equal(fx.smokeMesh.visible, false)
    assert.equal(fx.flashMesh.visible, false)
    const vIdleS = sPos.version
    const vIdleF = fPos.version
    for (let i = 0; i < 10; i++) fx.update(0.016, { night: 0.5, time: 4 + i * 0.016 })
    assert.equal(sPos.version, vIdleS, 'no GPU upload after returning to idle')
    assert.equal(fPos.version, vIdleF, 'no flash GPU upload after returning to idle')

    // Verify exported ambientSmokeTint contract still works, while applyAmbient computes inline.
    const tint = ambientSmokeTint(0.5)
    assert.equal(tint.day.length, 3)
    const applySrc = sliceFn(smokeSrc, 'function applyAmbient(night, time)')
    assert.ok(!applySrc.includes('ambientSmokeTint('), 'applyAmbient avoids per-frame tint object allocation')
    const syncSrc = sliceFn(smokeSrc, 'function syncFromPools(')
    assert.ok(!syncSrc.includes('const pushSmoke ='), 'pushSmokePool hoisted out of syncFromPools')
  } finally {
    fx.dispose()
  }
})

test('skidmarks: zero idle GPU uploads, batched single-frame quad upload, and zero-alloc writeQuad', () => {
  const scene = new THREE.Scene()
  const skids = createSkidmarks(scene, { low: false })
  try {
    const posAttr = skids.marksMesh.geometry.attributes.position
    const sprayAttr = skids.sprayMesh.geometry.attributes.position
    assert.equal(skids.marksMesh.visible, false)
    assert.equal(skids.sprayMesh.visible, false)

    const v0m = posAttr.version
    const v0p = sprayAttr.version
    for (let i = 0; i < 10; i++) {
      const r = skids.update(0.016, { time: i * 0.016, x: 0, y: 0, z: -i * 0.1, speed: 5, slip: 0, wet: 0 })
      assert.equal(r.segments, 0)
      assert.equal(r.spray, 0)
    }
    assert.equal(posAttr.version, v0m, 'idle skidmarks never upload')
    assert.equal(sprayAttr.version, v0p, 'idle spray never uploads')

    // Establish prev contact point, then slide forward 1m -> both rear tyres write quads, batched to 1 version bump.
    skids.update(0.016, { time: 1, x: 0, y: 0, z: 0, heading: 0, speed: 18, slip: 0.6, handbrake: true })
    const vBeforeQuad = posAttr.version
    const rSlide = skids.update(0.016, { time: 1.05, x: 0, y: 0, z: -1.0, heading: 0, speed: 18, slip: 0.6, handbrake: true })
    assert.equal(rSlide.segments, 2, 'both rear tyres wrote a segment')
    assert.equal(posAttr.version, vBeforeQuad + 1, 'both rear quads batched into one GPU upload per frame')
    assert.equal(skids.marksMesh.visible, true)

    // Stopping slide must not re-upload marks buffer on subsequent frames.
    const vAfterSlide = posAttr.version
    for (let i = 0; i < 5; i++) {
      skids.update(0.016, { time: 2 + i * 0.016, x: 0, y: 0, z: -2 - i, speed: 10, slip: 0 })
    }
    assert.equal(posAttr.version, vAfterSlide, 'non-sliding frames do not re-upload skidmark buffer')

    // Exported surfaceMarkStyle remains intact; writeQuad has no pts array allocation.
    assert.equal(surfaceMarkStyle({ offRoad: true }).width, 0.28)
    const wqSrc = sliceFn(skidSrc, 'function writeQuad(')
    assert.ok(!wqSrc.includes('const pts ='), 'writeQuad writes directly without allocating pts arrays')
  } finally {
    skids.dispose()
  }
})

test('commuters & cars3d: skip idle matrix uploads and preserve vehicle triangle/draw budgets', () => {
  const scene = new THREE.Scene()
  const comm = createCommuters(scene, { low: false, anisotropy: 8 })
  try {
    const emptyTraffic = { n: 0, x: new Float64Array(0), y: new Float64Array(0), z: new Float64Array(0), h: new Float64Array(0), v: new Float32Array(0), kind: new Uint8Array(0), tint: new Uint8Array(0) }
    const root = scene.getObjectByName('commuters')
    const versionsBefore = root.children.map((m) => m.instanceMatrix.version)
    for (let i = 0; i < 8; i++) comm.update(emptyTraffic, { x: 0, z: 0 }, 0, i * 0.016)
    const versionsAfter = root.children.map((m) => m.instanceMatrix.version)
    assert.deepEqual(versionsAfter, versionsBefore, 'empty commuters never upload instance matrices')
  } finally {
    comm.dispose()
  }

  // Stationary hero car skips redundant wheel/brake instanceMatrix uploads, while moving/dents updates them.
  const car = buildCar({ ...factory[1], glow: 2 }, { detail: 2 })
  try {
    const wheels = car.getObjectByName('wheels')
    const brakes = car.getObjectByName('brakes')
    assert.ok(wheels && brakes)
    let tris = 0, draws = 0
    car.traverse((o) => {
      if (o.isMesh || o.isInstancedMesh) {
        draws++
        const g = o.geometry
        const count = g.index ? g.index.count / 3 : g.attributes.position.count / 3
        tris += count * (o.isInstancedMesh ? o.count : 1)
      }
    })
    assert.ok(tris <= 32000 && draws <= 8, `hero car within budget (tris=${tris}, draws=${draws})`)

    car.userData.update({ speed: 0, steer: 0, time: 1, dt: 0.016 })
    const wv0 = wheels.instanceMatrix.version
    const bv0 = brakes.instanceMatrix.version
    for (let i = 0; i < 6; i++) car.userData.update({ speed: 0, steer: 0, time: 1.1 + i * 0.016, dt: 0.016 })
    assert.equal(wheels.instanceMatrix.version, wv0, 'stationary car skips wheel matrix upload')
    assert.equal(brakes.instanceMatrix.version, bv0, 'stationary car skips brake matrix upload')

    car.userData.update({ speed: 15, steer: 0.4, time: 2, dt: 0.016 })
    assert.ok(wheels.instanceMatrix.version > wv0, 'moving/steering car uploads wheel matrices')
    assert.ok(brakes.instanceMatrix.version > bv0, 'steering car uploads brake matrices')

    // Zero string allocations in update() for flameKey / glowDirtyKey.
    assert.ok(!carsSrc.includes('const flameKey = `'), 'no template-string flameKey allocation per frame')
    assert.ok(!carsSrc.includes('const key = `${mode}|'), 'no template-string glowDirtyKey allocation per frame')
  } finally {
    car.userData.dispose()
  }
})

test('Hot-loop zero-alloc & layout-thrash elimination in world.js, walkers.js, roam.js, and post.js', () => {
  const poolSetSrc = sliceFn(worldSrc, 'set(slot, x, y, z, yaw, s = 1, tiltX = 0, tiltZ = 0)')
  assert.ok(!poolSetSrc.includes('new THREE.Euler'), 'Pool.set reuses Euler without allocating')
  assert.ok(!poolSetSrc.includes('new THREE.Vector3'), 'Pool.set reuses Vector3 without allocating')

  const drawTrafficSrc = sliceFn(worldSrc, 'function drawTraffic()')
  assert.ok(drawTrafficSrc.includes('if (c === 0 && fleetPrev[k] === 0) continue'), 'drawTraffic skips idle fleet uploads')
  assert.ok(drawTrafficSrc.includes('addUpdateRange(0, c * 16)'), 'drawTraffic uploads only active instance range')

  const propsSrc = sliceFn(worldSrc, 'function props(c, isPlayer)')
  assert.ok(!propsSrc.includes('[...highway.blocks('), 'props() avoids spread array allocation')

  const nearSrc = sliceFn(worldSrc, 'function nearMisses(dt)')
  assert.ok(!nearSrc.includes('callPool.slice('), 'nearMisses() avoids slice allocation')

  const drawMapSrc = sliceFn(worldSrc, 'function drawMap()')
  assert.ok(!drawMapSrc.includes('createRadialGradient('), 'drawMap() caches radial vignette gradient')

  const frameSrc = sliceFn(worldSrc, 'function frame(now)')
  assert.ok(!frameSrc.includes('canvas.clientWidth'), 'frame() uses cached viewW/viewH instead of layout readback')
  assert.ok(frameSrc.includes("setHidden('telHidden', hud.telemetry"), 'telemetry HUD memoized via hudMemo')
  assert.ok(frameSrc.includes('hudMemo.slowmoCls'), 'slowmo class toggle memoized via hudMemo')
  assert.ok(frameSrc.includes('if (!loadingHidden)'), 'loading overlay check avoids per-frame DOM query')

  const walkersDrawSrc = sliceFn(walkersSrc, 'function draw()')
  assert.ok(walkersDrawSrc.includes('if (nPeople === 0 && lastTotalCount === 0 && !dirty) return'), 'walkers draw() early-outs when empty and unchanged')
  assert.ok(walkersDrawSrc.includes('const writeColours = dirty || fineChanged'), 'walkers skips static color uploads when fine rigs unchanged')

  const sepSrc = sliceFn(roamSrc, 'separate(u)')
  assert.ok(!sepSrc.includes('const pushAway ='), 'Pursuit.separate() hoists helpers to avoid per-substep closures')
  assert.ok(roamSrc.includes('this._steerEnv'), 'Pursuit.update() reuses steerEnv scratch object')

  assert.ok(postSrc.includes('(uLens > 0.0005 || uChroma > 0.0005)'), 'post.js skips 2 extra HDR taps when lens & chroma are zero')
  assert.ok(postSrc.includes('const plainOpts ='), 'post.js reuses plainOpts without allocating')
})

test('Rendering quality: capped anisotropy, CSM/studio shadow bias calibration, and showroom coat preserved', () => {
  // surfaces.js supports configurable anisotropy while keeping default 8 intact.
  const det8 = detailTexture(64)
  const trf8 = turfTexture(64)
  const det4 = detailTexture(64, 4)
  const trf4 = turfTexture(64, 4)
  try {
    assert.equal(det8.anisotropy, 8)
    assert.equal(trf8.anisotropy, 8)
    assert.equal(det4.anisotropy, 4)
    assert.equal(trf4.anisotropy, 4)
    assert.equal(det8.generateMipmaps, true)
    assert.equal(det8.minFilter, THREE.LinearMipmapLinearFilter)
  } finally {
    det8.dispose(); trf8.dispose(); det4.dispose(); trf4.dispose()
  }

  // world.js computes capped texAniso (8 on normal, 4 on low) and forwards it to city/commuters/ground decals.
  assert.match(worldSrc, /const texAniso = min\(low \? 4 : 8, maxAniso\)/, 'world.js caps anisotropy at 8 normal / 4 low')
  assert.ok(worldSrc.includes('createCity(scene, { anisotropy: texAniso'), 'world.js passes texAniso to createCity')
  assert.ok(citySrc.includes('groundMap.anisotropy = anisotropy'), 'city.js applies anisotropy to groundMap')
  assert.ok(citySrc.includes('shop.anisotropy = anisotropy'), 'city.js applies anisotropy to shop atlas')
  assert.ok(citySrc.includes('applySurfaces(scene, { walls, roads, paving, land, roofs, ground: ground.material }, uniforms, neon, { anisotropy })'), 'city.js forwards anisotropy to surfaces')
  assert.ok(carsSrc.includes('map.anisotropy = fine ? 8 : 4'), 'cars3d decal map uses sharp anisotropy')

  // look.js CSM per-cascade shadow bias & normalBias calibration.
  const mockCsm = {
    csm: {
      lights: [
        { shadow: { bias: -0.0003, normalBias: 0.06 } },
        { shadow: { bias: -0.0003, normalBias: 0.06 } },
        { shadow: { bias: -0.0003, normalBias: 0.06 } },
      ],
    },
  }
  assert.equal(tuneCascadeShadows(mockCsm), 3)
  assert.ok(mockCsm.csm.lights[0].shadow.normalBias < mockCsm.csm.lights[1].shadow.normalBias, 'near cascade has tighter normalBias than mid')
  assert.ok(mockCsm.csm.lights[1].shadow.normalBias < mockCsm.csm.lights[2].shadow.normalBias, 'mid cascade has tighter normalBias than far')
  assert.ok(mockCsm.csm.lights[0].shadow.normalBias <= 0.03, 'near cascade prevents tyre peter-panning')

  // garage3d.js refines turntable shadow bias + normalBias, adds anisotropy, and preserves setCoat(1, 0).
  assert.ok(garageSrc.includes('key.shadow.normalBias = 0.02'), 'garage3d key light sets normalBias')
  assert.ok(garageSrc.includes('key.shadow.bias = -0.00022'), 'garage3d key light refines shadow bias')
  assert.ok(garageSrc.includes('blotTex.anisotropy = texAniso'), 'garage3d contact shadow uses capped anisotropy')
  assert.ok(garageSrc.includes('setCoat(1, 0)'), 'garage3d preserves indoor setCoat(1, 0)')
})

test('UI/HUD visual crispness: tabular-nums on dynamic numeric readouts and layout containment in CSS', () => {
  // world.css reinforces tabular-nums on numeric readouts (even where font: shorthand is used).
  assert.match(worldCss, /#rw-speed strong \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-goal-clock \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-hustle-score \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-telemetry \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-fun-dist \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-gps strong \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(worldCss, /#rw-cam \{[^}]*font-variant-numeric:\s*tabular-nums/)

  // Isolated HUD panels apply contain: layout style, and low-gfx drops heavy filter effects.
  assert.match(worldCss, /#rw-street,\s*#rw-status,\s*#rw-goal \{[^}]*contain:\s*layout style/)
  assert.match(worldCss, /#rw-map \{[^}]*contain:\s*layout style/)
  assert.match(worldCss, /#rw-telemetry \{[^}]*contain:\s*layout style/)
  assert.match(worldCss, /#roam-world\.low-gfx #rw-dash[^}]*filter:\s*none/)

  // style.css sets tabular-nums on cash/specs/stats/repairs and contain: layout style on isolated panels.
  assert.match(styleCss, /#cash \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(styleCss, /#spec div \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(styleCss, /\.stat \{[^}]*font-variant-numeric:\s*tabular-nums/)
  assert.match(styleCss, /aside \{[^}]*contain:\s*layout style/)
  assert.match(styleCss, /#fleet \{[^}]*contain:\s*layout style/)
  assert.match(styleCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*#coupe\.switch/)
})
