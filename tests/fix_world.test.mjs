import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import * as THREE from '../public/three.module.min.js'
import { buildCar, bodies } from '../public/cars3d.js'
import { factory, stock } from '../public/model.js'
import { useUnits, buildUnit } from '../public/units3d.js'

const worldSrc = readFileSync('public/world.js', 'utf8')
const gameSrc = readFileSync('public/game.js', 'utf8')

function sliceFn(src, marker) {
  const start = src.indexOf(marker)
  assert.ok(start >= 0, `Could not find ${marker}`)
  const open = src.indexOf('{', start)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  throw new Error(`Unclosed block for ${marker}`)
}

test('tilt() and dim normalization keep all buildCar (0..20) and buildUnit meshes finite', async () => {
  const meta = JSON.parse(readFileSync('public/assets/unit-props.json', 'utf8'))
  const raw = readFileSync('public/assets/unit-props.bin')
  useUnits(meta, raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))

  // Extract the exact dim line and tilt() function from world.js so we test real shipped code.
  const dimMatch = worldSrc.match(/const dim = [^\n]+/)
  assert.ok(dimMatch, 'dim normalization line exists in world.js')
  const dimExpr = dimMatch[0].replace(/^const dim = /, '')
  const resolveDim = vm.runInNewContext(`(ub, bodies, u, body) => (${dimExpr})`)

  const tiltSrc = sliceFn(worldSrc, 'function tilt(c, b, state, dt)')
  const city = {
    surface: (_x, _z, y) => ({ y: Math.min(y, 0.2), e: null, roof: false }),
    mapped: { rise: () => 0 },
  }
  const tilt = vm.runInNewContext(
    `(${tiltSrc})`,
    { sin: Math.sin, cos: Math.cos, atan2: Math.atan2, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), max: Math.max, Math, city, SUP: 0.6 },
  )

  // Every buildCar vehicle (0..20) produces finite positive length/width and finite matrixWorld.
  for (let v = 0; v < bodies.length; v++) {
    const um = buildCar({ ...(factory[v] ?? stock), vehicle: v, glow: 0 }, { detail: 0 })
    try {
      const dim = resolveDim(um.userData.body, bodies, { vehicle: v }, bodies[1])
      assert.ok(Number.isFinite(dim.length) && dim.length > 0, `vehicle ${v} length finite: ${dim.length}`)
      assert.ok(Number.isFinite(dim.width) && dim.width > 0, `vehicle ${v} width finite: ${dim.width}`)
      const lean = { pitch: 0, roll: 0 }
      tilt({ x: 0, y: 0, z: 0, h: 0.5, air: false, pitch: 0.05, roll: -0.04 }, dim, lean, 0.016)
      assert.ok(Number.isFinite(lean.pitch) && Number.isFinite(lean.roll), `vehicle ${v} lean finite`)
      um.rotation.set(lean.pitch, -0.5, lean.roll, 'YXZ')
      um.updateMatrixWorld(true)
      assert.ok(um.quaternion.toArray().every(Number.isFinite), `vehicle ${v} quaternion finite`)
      assert.ok(Number.isFinite(um.matrixWorld.elements[0]), `vehicle ${v} matrixWorld finite`)
    } finally {
      um.userData.dispose?.()
    }
  }

  // Every heavy unit model produces finite dim and survives stand-in -> buildUnit upgrade with lean reset.
  for (const kind of ['tactical', 'rhino', 'military']) {
    const um = buildUnit(kind, { detail: 0 })
    assert.ok(um, `buildUnit('${kind}') built`)
    try {
      const dim = resolveDim(um.userData.body, bodies, { vehicle: 8 }, bodies[1])
      assert.ok(Number.isFinite(dim.length) && dim.length > 0, `${kind} length finite: ${dim.length}`)
      assert.ok(Number.isFinite(dim.width) && dim.width > 0, `${kind} width finite: ${dim.width}`)
      const lean = { pitch: NaN, roll: NaN }
      tilt({ x: 0, y: 0, z: 0, h: 0, air: false }, dim, lean, 0.016)
      assert.ok(Number.isFinite(lean.pitch) && Number.isFinite(lean.roll), `${kind} recovers from NaN lean`)
      um.rotation.set(lean.pitch, 0, lean.roll, 'YXZ')
      um.updateMatrixWorld(true)
      assert.ok(Number.isFinite(um.matrixWorld.elements[0]), `${kind} matrixWorld finite`)
    } finally {
      um.userData.dispose?.()
    }
  }

  // Non-finite body dimensions return early without poisoning lean.
  const badLean = { pitch: 0.1, roll: -0.1 }
  tilt({ x: 0, y: 0, z: 0, h: 0, air: false }, { length: NaN, width: 2 }, badLean, 0.016)
  assert.deepEqual(badLean, { pitch: 0.1, roll: -0.1 })
  tilt({ x: 0, y: 0, z: 0, h: 0, air: false }, { length: 0, width: 2 }, badLean, 0.016)
  assert.deepEqual(badLean, { pitch: 0.1, roll: -0.1 })
  const nanLean = { pitch: NaN, roll: Infinity }
  tilt({ x: 0, y: 0, z: 0, h: 0, air: false }, { length: NaN, width: NaN }, nanLean, 0.016)
  assert.deepEqual(nanLean, { pitch: 0, roll: 0 })
})

test('world.js invisible-car, wreck, roamer, and dashcam visibility fixes', () => {
  assert.match(worldSrc, /if \(better\) \{[^}]*u\.lean = null/, 'stand-in upgrade resets u.lean = null')
  assert.match(worldSrc, /for \(const w of wrecks\) \{[\s\S]{0,400}unitMeshes\.set\(u, um\)/, 'wrecks loop builds missing meshes')
  assert.doesNotMatch(worldSrc, /for \(const w of wrecks\) \{\s*const um = unitMeshes\.get\(w\.unit\)\s*if \(!um\) continue/, 'wrecks loop no longer skips missing mesh')
  assert.match(worldSrc, /function drawRoamers\([\s\S]{0,600}<= 550/, 'ambient roamers render within 550 m')
  assert.match(worldSrc, /for \(const m of roamerMeshes\.values\(\)\) \{ scene\.remove\(m\); m\.userData\.dispose\?\.\(\) \}/, 'roamer meshes disposed in leave()')
  const rebuildSrc = sliceFn(worldSrc, 'function rebuildPlayerCar()')
  assert.match(rebuildSrc, /mesh\.visible = cam !== 1/, 'rebuildPlayerCar preserves dashcam visibility')
})

test('world.js pauseMenu routes Lights & Glow through stepLivePart and protects shop/crime locks', () => {
  const pauseSrc = sliceFn(worldSrc, 'function pauseMenu()')
  for (const part of ['glow', 'glowZone', 'headlight', 'tint', 'coat', 'finish', 'calipers']) {
    assert.ok(pauseSrc.includes(`stepLivePart('${part}', 1)`), `pauseMenu uses stepLivePart('${part}', 1)`)
    assert.ok(!new RegExp(`build\\.${part}\\s*=`).test(pauseSrc), `pauseMenu does not mutate build.${part} directly`)
  }
})

test('world.js unrest toggle preserves kss-block and wreck stops and carries y elevation', () => {
  assert.ok(!worldSrc.includes('traffic.stops.length = 0'), 'never wipes all traffic.stops')
  const clearSrc = sliceFn(worldSrc, 'function clearUnrestStops()')
  assert.match(clearSrc, /traffic\.stops\.filter\(\(st\) => !unrestStopIds\.has\(st\.id\)\)/, 'clearUnrestStops removes only unrest IDs')
  assert.match(worldSrc, /if \(n === 'block'\) \{\s*traffic\.stops = traffic\.stops\.filter\(\(st\) => st\.id !== 'kss-block'\)\s*traffic\.stops\.push\(\{ id: 'kss-block', x: chase\.block\.cx, y: chase\.block\.y, z: chase\.block\.cz, radius: 9 \}\)/, 'kss-block dedupes and stores y')
  assert.match(worldSrc, /if \(chase\.block && !traffic\.stops\.some\(\(st\) => st\.id === 'kss-block'\)\) traffic\.stops\.push\(\{ id: 'kss-block', x: chase\.block\.cx, y: chase\.block\.y, z: chase\.block\.cz, radius: 9 \}\)/, 'kss-block stays synced while chase.block is active')
  assert.match(worldSrc, /id: 'wreck', x: w\.car\.x, y: w\.car\.y, z: w\.car\.z/, 'unit wreck stop includes y')
  assert.match(worldSrc, /id: 'wreck', x: traffic\.x\[i\], y: traffic\.y\[i\], z: traffic\.z\[i\]/, 'traffic wreck stop includes y')

  // Simulate clearUnrestStops filtering preserving kss-block and wreck stops.
  const stops = [
    { id: 'unrest-1', x: 1, z: 1 },
    { id: 'kss-block', x: 2, y: 10, z: 2 },
    { id: 'wreck', x: 3, y: 10, z: 3 },
  ]
  const ids = new Set(['unrest-1'])
  const kept = stops.filter((st) => !ids.has(st.id)).map((st) => st.id)
  assert.deepEqual(kept, ['kss-block', 'wreck'])
})

test('world.js VIP convoy guards, blockers, elevation, ordering, and collisions', () => {
  assert.match(worldSrc, /import \{ createBlueLights, TIERS \} from '\.\/bluelights\.js'/, 'imports TIERS')
  assert.match(worldSrc, /const holdVip = !!\(job && !job\.convoy\) \|\| !!mission \|\| racing\(\) \|\| !!bust/, 'holdVip guards auto-spawn')
  assert.match(worldSrc, /vip\.frame\(dt, car, job\?\.convoy \? 0 : chase\.heat, \{ hold: holdVip, blockers, night: ministersOut\(hours\) \}\)/, 'passes hold and blockers to vip.frame')
  assert.match(worldSrc, /u\.role === 3\) blockers\.push/, 'includes roadblock role 3 cars in blockers')
  assert.match(worldSrc, /chase\.wrecks\) blockers\.push/, 'includes chase.wrecks in blockers')
  assert.match(worldSrc, /hunters\.wrecks\) blockers\.push/, 'includes hunters.wrecks in blockers')
  assert.match(worldSrc, /unrest\?\.obstacles \?\? \[\]\) blockers\.push/, 'includes unrest.obstacles in blockers')
  assert.match(worldSrc, /extras\?\.blocks\) \{/, 'includes extras.blocks in blockers')

  const endSrc = sliceFn(worldSrc, 'function end(won, why)')
  assert.ok(endSrc.includes('if (job.convoy) vip.clear()'), 'end() clears vip on convoy job')
  const squadSrc = sliceFn(worldSrc, 'function squadCaught()')
  assert.ok(!squadSrc.includes('job.convoy'), 'squadCaught() does not dereference null job')

  assert.match(worldSrc, /TIERS\[def\.tier \?\? 'minister'\]\?\.roles\.length/, 'convoy toast uses TIERS role count')
  assert.doesNotMatch(worldSrc, /def\.tier === 'cabinet' \? 6 : 4/, 'no hardcoded cabinet?6:4')
  assert.match(worldSrc, /const s0 = city\.surface\(c\.x, c\.z, terrain\.height\(c\.x, c\.z\) \+ 4, SUP\)/, 'vipViews init uses terrain height, not car.y + 3')
  assert.doesNotMatch(worldSrc, /city\.surface\(c\.x, c\.z, car\.y \+ 3, SUP\)/, 'old car.y + 3 init removed')
  assert.match(worldSrc, /streetLife\(dt, road\)\s+shoveTraffic\(dt\)/, 'streetLife runs before shoveTraffic')
  const shoveSrc = sliceFn(worldSrc, 'function shoveTraffic(dt = 1 / 60)')
  assert.match(shoveSrc, /traffic\.contact\(c, mass, 0, tough, dt, rigid\)/, 'shoveTraffic forwards rigid flag')
  assert.match(shoveSrc, /for \(const u of chase\.units\) \{ const b = builtFor\(u\); hit\(u\.car, b\.mass, b\.tough, u\.role === 3\) \}/, 'shoveTraffic includes roadblock role 3 cars')
  assert.match(shoveSrc, /bodies\[c\.build\.vehicle\]/, 'convoy probe uses per-role body dimensions')
  assert.match(shoveSrc, /hit\(convoyProbe, 6, 4, true\)/, 'convoy probe is rigid')

  assert.match(worldSrc, /for \(const u of hunters\.units\) cars\.push/, 'unrest.update includes hunters.units')
  assert.match(worldSrc, /for \(const c of vip\.cars\) cars\.push/, 'unrest.update includes vip.cars')
  assert.match(worldSrc, /for \(const r of job\?\.racers \?\? \[\]\) if \(r\.car\) cars\.push/, 'unrest.update includes job.racers')
  assert.match(worldSrc, /for \(const u of hunters\.units\) \{\s*props\(u\.car, false\)/, 'hunters.units run props()')
  assert.match(worldSrc, /vip\.contact\(car\.x, car\.z, car\.vx, car\.vz, \{ y: car\.y, h: car\.h, hw: car\.hw, hl: car\.hl \}\)/, 'vip.contact receives player y/h/hw/hl')
  assert.ok(!worldSrc.includes('car.vx *= 0.6; car.vz *= 0.6'), 'replaced crude 0.6 damping with collide() impulse')
  assert.match(worldSrc, /const r = collide\(car, vc\)[\s\S]{0,120}crashed\(r\.a, harm\)/, 'convoy collision runs collide/impact/crashed')
})

test('world.js state hygiene, guards, tolls, and leave() cleanup', () => {
  assert.match(worldSrc, /if \(!bust && \(job\?\.hunt \|\| netSquad\)\)/, 'hunters.update gated on !bust')
  assert.match(worldSrc, /else if \(ev === 'plates' && car\.hidden\) \{ chase\.clear\(\); hunters\.clear\(\);/, 'plates clears hunters')
  assert.match(worldSrc, /chase\.blind = max\(chase\.blind \?\? 0, r\.blind \?\? 10\)/, 'chase.blind takes max')
  const gridSrc = sliceFn(worldSrc, 'async function grid(def)')
  assert.match(gridSrc, /wear\.reset\(0\)/, 'grid resets wear')
  assert.match(gridSrc, /car\.surge = 0; car\.hidden = false; car\.dents = null/, 'grid clears surge/hidden/dents')
  const custSrc = sliceFn(worldSrc, 'function openCustomizer(tabName = customTab)')
  assert.match(custSrc, /if \(travelling \|\| bust \|\| farewell \|\| cutting\?\.done\) return/, 'openCustomizer guarded, but not while a scene only waits')
  assert.match(worldSrc, /if \(!racing\(\) && !mission && docket\.tick\(/, 'docket.tick paused in race/mission')
  assert.match(worldSrc, /if \(!racing\(\) && !mission\) cases\.frame\(/, 'cases.frame paused in race/mission')
  assert.match(worldSrc, /if \(wallet\.spend\(n\.fee, n\.gantry\)\) \{\s*n\.commit\?\.\(\)/, 'toll only commits when spend succeeds')

  const leaveSrc = sliceFn(worldSrc, 'function leave(failed = false)')
  assert.ok(leaveSrc.includes('clearTimeout(resultTimer)'), 'leave clears resultTimer')
  assert.ok(leaveSrc.includes('pendingTimers'), 'leave clears pendingTimers')
  assert.ok(leaveSrc.includes('vip.clear()'), 'leave calls vip.clear()')
  for (const name of ['vipViews', 'trapView', 'jackView', 'cornerViews', 'roamerMeshes']) {
    assert.ok(leaveSrc.includes(name), `leave disposes ${name}`)
  }
})

test('game.js guards shared keys and isolates unowned gadget preview from driveControls.gadget', () => {
  assert.match(gameSrc, /if \(!gated && !\(roaming && \$\('rw-panel'\)\?\.hidden === false\)\) \{[\s\S]{0,260}KeyO[\s\S]{0,120}KeyP[\s\S]{0,120}KeyM[\s\S]{0,120}KeyF/, 'KeyO/P/M/F guarded against gated and open roam panel')
  assert.match(gameSrc, /let previewGadget = driveControls\.gadget/, 'previewGadget initialized')
  assert.match(gameSrc, /if \(btn\.dataset\.gadget\) \{[\s\S]{0,360}previewGadget = next\.id\s*if \(tacticalShop\.owns\(next\.id\)\) \{\s*driveControls\.gadget = next\.id/, 'cycling unowned gadget updates previewGadget without overwriting driveControls.gadget')
  assert.match(gameSrc, /if \(btn\.dataset\.buygadget\) \{[\s\S]{0,240}previewGadget = btn\.dataset\.buygadget\s*driveControls\.gadget = btn\.dataset\.buygadget/, 'buying gadget updates both previewGadget and driveControls.gadget')
  assert.match(gameSrc, /driveControls = loadControls\(acctStorage\)\s*previewGadget = driveControls\.gadget/, 'returning from roam syncs previewGadget')
})
