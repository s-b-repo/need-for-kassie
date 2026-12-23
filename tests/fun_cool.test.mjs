import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import {
  createCashDrops,
  createStreetMultiplier,
  createSpeedBlitz,
  createJackpotTracker,
  escapeBonus,
  hootEffect,
  BLITZ_LIFE,
  MULT_MAX,
  MULT_DECAY_SECONDS,
} from '../public/streetFun.js'
import { GADGETS, createTacticalRuntime } from '../public/tactical.js'
import { buildCar } from '../public/cars3d.js'
import { factory, playable } from '../public/model.js'

test('streetFun: escalating street multiplier scales x1..x5 and decays cleanly', () => {
  const m = createStreetMultiplier({ decay: 10, maxMult: 5 })
  assert.equal(m.mult, 1)
  assert.equal(m.status().active, false)

  const h1 = m.hit('drop', 1000)
  assert.equal(h1.mult, 1)
  assert.equal(h1.scaledCash, 1000)
  assert.equal(h1.escalated, false)

  const h2 = m.hit('blitz', 1000)
  assert.equal(h2.mult, 2)
  assert.equal(h2.scaledCash, 2000)
  assert.equal(h2.bonus, 1000)
  assert.equal(h2.escalated, true)

  for (let i = 0; i < 6; i++) m.hit('duel', 500)
  assert.equal(m.mult, MULT_MAX)
  assert.equal(m.peak, MULT_MAX)
  assert.equal(m.status().active, true)
  assert.equal(m.hit('takedown', 1000).scaledCash, 5000)

  assert.equal(m.tick(5), null)
  assert.ok(m.left > 0.45 && m.left < 0.55)
  const lost = m.tick(6)
  assert.equal(lost?.type, 'mult-lost')
  assert.equal(m.mult, 1)
  assert.equal(m.chain, 0)
  assert.equal(m.status().active, false)
  assert.ok(MULT_DECAY_SECONDS > 0)
})

test('streetFun: Speed Blitz spawns on roads, guards hold/elevation, awards overspeed & handles slow/expiry', () => {
  const blitz = createSpeedBlitz({ rng: () => 0.5 })
  const car = { x: 0, y: 12, z: 0, h: 0, speed: 30 }
  const findRoad = (x, z) => ({ x, z, y: 12, h: 0 })

  // Hold suppresses spawning during races/missions/bust.
  assert.deepEqual(blitz.frame(20, car, { hold: true, findRoad }), [])
  assert.equal(blitz.active, null)

  // Spawns automatically once timer elapses.
  const spawned = blitz.frame(15, car, { findRoad })
  assert.equal(spawned[0]?.type, 'blitz-spawn')
  assert.ok(blitz.active)

  // Different bridge deck elevation does not trigger the gate.
  const g = blitz.active
  assert.deepEqual(blitz.frame(0.1, { x: g.x, y: 24, z: g.z, speed: 60 }, { findRoad }), [])
  assert.ok(blitz.active)

  // Fast pass clears the gate and scales with multiplier.
  const clearEv = blitz.frame(0.1, { x: g.x, y: 12, z: g.z, speed: (g.targetKmh + 45) / 3.6 }, { findRoad, mult: 2 })
  assert.equal(clearEv[0]?.type, 'blitz-clear')
  assert.equal(clearEv[0].streak, 1)
  assert.equal(clearEv[0].label, 'OVERDRIVE BLITZ!')
  assert.ok(clearEv[0].total > g.cash * 2)

  // Slow pass resets streak.
  const g2 = blitz.spawnNow(car, findRoad)
  const slowEv = blitz.frame(0.1, { x: g2.x, y: 12, z: g2.z, speed: 10 }, { findRoad })
  assert.equal(slowEv[0]?.type, 'blitz-slow')
  assert.equal(blitz.streak, 0)

  // Expiry clears active gate.
  blitz.spawnNow(car, findRoad)
  const expEv = blitz.frame(BLITZ_LIFE + 1, car, { findRoad })
  assert.equal(expEv[0]?.type, 'blitz-expired')
  assert.equal(blitz.active, null)
})

test('streetFun: air, drift, close-call jackpots and heat-escape bonus scaling', () => {
  const jp = createJackpotTracker()
  const airborne = { air: true, speed: 30, slide: 0 }
  assert.deepEqual(jp.frame(0.8, airborne), [])
  const land = jp.frame(0.1, { air: false, speed: 30, slide: 0 })
  assert.equal(land[0]?.type, 'jackpot')
  assert.equal(land[0]?.kind, 'air')
  assert.ok(land[0].cash >= 2000)

  // car.slide is in m/s: half a metre a second sideways at 24 m/s is a bend taken well, not a drift.
  for (let i = 0; i < 20; i++) assert.deepEqual(jp.frame(0.5, { air: false, speed: 24, slide: 0.65 }), [])
  const drift = jp.frame(2.5, { air: false, speed: 24, slide: 9 })
  assert.equal(drift[0]?.kind, 'drift')
  assert.equal(drift[0]?.label, 'DRIFT KING')
  // A slide held for ever pays once more and then no more.
  let more = 0
  for (let i = 0; i < 60; i++) more += jp.frame(0.5, { air: false, speed: 24, slide: 9 }).length
  assert.equal(more, 1)

  assert.equal(jp.noteCloseCall(2), null)
  const cc = jp.noteCloseCall(3)
  assert.equal(cc?.kind, 'close')
  assert.equal(cc?.label, 'CLOSE-CALL JACKPOT')
  // Cooldown suppresses spam immediately after.
  assert.equal(jp.noteCloseCall(6), null)

  assert.equal(escapeBonus(0).cash, 0)
  const e2 = escapeBonus(2, { mult: 1, clean: true })
  const e6 = escapeBonus(6, { mult: 3, clean: true })
  assert.ok(e6.cash > e2.cash * 10)
  assert.ok(e6.cooldownCut > e2.cooldownCut)
  assert.match(e6.label, /GHOST ESCAPE/)
  assert.ok(escapeBonus(4, { clean: true }).cash > escapeBonus(4, { clean: false }).cash)

  // Backwards-compatibility smoke check on createCashDrops + hootEffect.
  const cd = createCashDrops({ rng: () => 0.5 })
  assert.ok(cd.spawnNow({ x: 0, y: 0, z: 0, h: 0 }, (x, z) => ({ x, z, y: 0 })))
  assert.deepEqual(hootEffect({ x: 0, y: 0, z: 0, h: 0 }), { cleared: 0, challenged: 0 })
})

test('tactical: comboTag metadata, synergy flags, progressPct, and reduceCooldown()', () => {
  for (const g of GADGETS) {
    assert.ok(typeof g.comboTag === 'string' && g.comboTag.length > 0)
    assert.ok(typeof g.accent === 'string' && g.accent.startsWith('#'))
  }

  const rt = createTacticalRuntime(() => 'emp')
  assert.equal(rt.status().progressPct, 100)
  assert.equal(rt.status().comboTag, 'SYSTEM SHOCK')

  const chase = {
    heat: 4,
    blind: 0,
    units: [
      { role: 0, car: { x: 8, z: 0, vx: 20, vz: 0, speed: 20 } },
      { role: 0, car: { x: -12, z: 0, vx: 20, vz: 0, speed: 20 } },
    ],
  }
  const res = rt.activate({ chase, car: { x: 0, z: 0 } })
  assert.equal(res.ok, true)
  assert.equal(res.comboTag, 'SYSTEM SHOCK')
  assert.equal(res.callout, 'EMP DISRUPTION')
  assert.equal(res.synergy, 'MULTI-STALL')

  rt.tick(6.1)
  const mid = rt.status()
  assert.equal(mid.state, 'cooldown')
  assert.ok(mid.progressPct >= 0 && mid.progressPct <= 100)
  const beforeCd = mid.cooldownLeft

  // Invalid inputs are ignored safely.
  assert.equal(rt.reduceCooldown(-5).reduced, 0)
  assert.equal(rt.reduceCooldown(NaN).reduced, 0)

  const cut = rt.reduceCooldown(10)
  assert.equal(cut.reduced, 10)
  assert.ok(cut.cooldownLeft < beforeCd)
  assert.equal(rt.reduceCooldown(999).ready, true)
  assert.equal(rt.status().state, 'ready')
})

test('cars3d: heated brake glow, boost/surge/backfire flame reset, smooth KSS strobe, and budgets', () => {
  const car = buildCar({ ...factory[2], calipers: 1, glow: 5, glowZone: 0 })
  const brakes = car.getObjectByName('brakes')
  const fx = car.getObjectByName('fx')
  assert.ok(brakes && fx)

  const basePos = Float32Array.from(fx.geometry.attributes.position.array)

  // Brake heat ramps under high-speed braking and cools back down cleanly.
  assert.equal(brakes.material.emissiveIntensity, 0)
  for (let i = 0; i < 12; i++) car.userData.update({ speed: 40, brake: true, time: i * 0.1, dt: 0.1 })
  assert.ok(brakes.material.emissiveIntensity > 0.5, 'heated brake glow activates')
  assert.ok(brakes.material.emissive.r > brakes.material.emissive.g)
  for (let i = 0; i < 80; i++) car.userData.update({ speed: 30, brake: false, time: 2 + i * 0.1, dt: 0.1 })
  assert.equal(brakes.material.emissiveIntensity, 0, 'brakes cool back off')

  // Backfire flash stretches exhaust cones and tints amber/orange; surge tints overdrive; off restores exact base verts.
  car.userData.update({ speed: 30, backfire: 0.9, time: 1.05, dt: 0.016 })
  const bfPos = fx.geometry.attributes.position.array
  assert.ok(bfPos.some((val, i) => Math.abs(val - basePos[i]) > 1e-4), 'backfire stretches flame cone')

  car.userData.update({ speed: 45, boost: true, surge: true, glowMode: 'rainbow', time: 1.2, dt: 0.016 })
  const surgePos = fx.geometry.attributes.position.array
  assert.ok(surgePos.some((val, i) => Math.abs(val - basePos[i]) > 0.05), 'surge extends jet flame')

  car.userData.update({ speed: 20, boost: false, surge: false, backfire: 0, time: 1.3, dt: 0.016 })
  const resetPos = fx.geometry.attributes.position.array
  for (let i = 0; i < basePos.length; i++) assert.ok(Math.abs(resetPos[i] - basePos[i]) < 1e-6, `vertex ${i} restored`)
  car.userData.dispose()

  // Smooth KSS blue strobe halo decay on patrol unit (vehicle 5).
  const kss = buildCar({ ...factory[5] }, { detail: 1 })
  kss.userData.update({ siren: true, time: 0.01, dt: 0.016 }) // beat 0 peak
  const peakQ = kss.userData.state.haloLQ
  kss.userData.update({ siren: true, time: 0.11, dt: 0.016 }) // beat 1 decay tail
  const decayQ = kss.userData.state.haloLQ
  assert.ok(peakQ > decayQ && decayQ > 0, `expected smooth halo decay, got peak=${peakQ} decay=${decayQ}`)
  kss.userData.dispose()

  // Verify strict triangle & draw budgets stay respected across playable cars.
  for (let v = 0; v < playable; v++) {
    const c = buildCar({ ...factory[v], calipers: 1, glow: 5 })
    let tris = 0, draws = 0
    c.traverse((o) => {
      if (!o.isMesh) return
      draws++
      tris += (o.geometry.attributes.position.count / 3) * (o.isInstancedMesh ? o.count : 1)
    })
    assert.ok(tris <= 15000 && draws <= 8, `vehicle ${v}: ${tris} tris, ${draws} draws`)
    c.userData.dispose()
  }
})

test('world.js, CSS, and HTML wire callouts, FX pools, disposal, memoized HUD, and preserve invariants', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const worldCss = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')
  const styleCss = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')

  for (const needle of [
    'id="rw-callout"',
    'id="rw-mult"',
    'id="rw-shift"',
    'driftSmoke',
    'backfirePool',
    'blitzGroup',
    'ROADBLOCK SHRED',
    'TAKEDOWN!',
    'DUEL WON',
    'tactical.reduceCooldown',
    'hudMemo',
    'hitStopLeft',
    'id="rw-hint" hidden',
    "if (!holdFun && streetMult.tick(dt)?.type === 'mult-lost')",
    "setHidden('goalHidden', hud.goal, false)",
    "setHidden('goalHidden', hud.goal, true)",
    'isFunRoadEdge',
    "root.classList.add('low-gfx')",
  ]) assert.ok(world.includes(needle), `world.js missing ${needle}`)
  assert.ok(!world.includes("$('goal').hidden"), 'no raw $(\'goal\').hidden writes bypassing hudMemo')
  assert.ok(!world.includes("$('goal-title').textContent"), 'no raw $(\'goal-title\').textContent writes bypassing hudMemo')
  assert.ok(!world.includes("$('goal-text').textContent"), 'no raw $(\'goal-text\').textContent writes bypassing hudMemo')
  assert.ok(!world.includes("$('goal-meta').textContent"), 'no raw $(\'goal-meta\').textContent writes bypassing hudMemo')

  // Disposal in leave().
  const leaveIdx = world.indexOf('function leave(failed = false)')
  const leaveSrc = world.slice(leaveIdx, leaveIdx + 3600)
  for (const d of ['driftSmoke', 'backfirePool', 'backfireGeo', 'blitzPylonGeo', 'blitzBarGeo', 'blitzStripGeo', 'blitzGroup']) {
    assert.ok(leaveSrc.includes(d), `leave() disposes ${d}`)
  }

  // CSS rules & animations.
  assert.match(worldCss, /#rw-hint\s*\{\s*display:\s*none\s*!important;/)
  assert.match(worldCss, /#rw-callout\s*\{/)
  assert.match(worldCss, /@keyframes rw-ready-pulse/)
  assert.match(worldCss, /#rw-shift/)
  assert.match(worldCss, /#rw-mult\.max/)
  assert.match(worldCss, /#roam-world\.low-gfx/)
  assert.match(styleCss, /backdrop-filter:\s*blur/)
  assert.match(styleCss, /label\s*\{/)
  assert.match(styleCss, /em\s*\{/)

  // HTML IDs preserved intact.
  for (const id of ['looks', 'lights', 'tune', 'bay', 'garage', 'fleet', 'parts', 'race', 'solo', 'multi', 'roam']) {
    assert.ok(html.includes(`id="${id}"`), `index.html preserves #${id}`)
  }
  assert.doesNotMatch(html, /popup|interstitial/i)
})
