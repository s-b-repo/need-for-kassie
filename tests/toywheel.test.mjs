// In-world 8-slice Radial Quick-Action Toy Wheel & Solo Car Showoffs tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  TOY_SLICES,
  SOLO_DANCES,
  SOLO_DANCE_MAX_SPEED,
  sliceFromVector,
  pickNearestFun,
  createToyWheel,
} from '../public/toywheel.js'

test('toywheel: 8 unique slices map cleanly to radial vectors and deadzone', () => {
  assert.equal(TOY_SLICES.length, 8)
  assert.equal(new Set(TOY_SLICES.map((s) => s.id)).size, 8)
  assert.equal(new Set(TOY_SLICES.map((s) => s.key)).size, 8)

  // Center inside deadzone returns -1.
  assert.equal(sliceFromVector(0, 0), -1)
  assert.equal(sliceFromVector(10, -10, 24), -1)

  // Cardinal & diagonal directions map clockwise starting at top (0).
  assert.equal(sliceFromVector(0, -60), 0) // 12 o'clock -> brights
  assert.equal(sliceFromVector(50, -50), 1) // 1:30 -> revpop
  assert.equal(sliceFromVector(60, 0), 2) // 3 o'clock -> dance
  assert.equal(sliceFromVector(50, 50), 3) // 4:30 -> hazards
  assert.equal(sliceFromVector(0, 60), 4) // 6 o'clock -> neon
  assert.equal(sliceFromVector(-50, 50), 5) // 7:30 -> lights
  assert.equal(sliceFromVector(-60, 0), 6) // 9 o'clock -> photo
  assert.equal(sliceFromVector(-50, -50), 7) // 10:30 -> nearest
})

test('toywheel: triggers all 8 slices, toggles solo dances, and auto-cancels dance above speed limit', () => {
  const tw = createToyWheel()
  const calls = []
  const handlers = {
    triggerBrights: () => (calls.push('brights'), 'flashed'),
    triggerFlamePurge: () => (calls.push('revpop'), 'popped'),
    triggerSoloDance: (m) => (calls.push('dance:' + m), m),
    toggleHazards: (on) => (calls.push('hazards:' + on), on),
    cycleNeon: () => (calls.push('neon'), 'rainbow'),
    toggleLights: () => (calls.push('lights'), true),
    openPhoto: () => (calls.push('photo'), true),
    gpsNearestFun: () => (calls.push('nearest'), 'blitz'),
  }

  tw.openWheel()
  assert.equal(tw.open, true)
  const r0 = tw.trigger('brights', handlers)
  assert.equal(r0.ok, true)
  assert.equal(tw.open, false) // closes on trigger

  // Brights double-flash pulses cleanly.
  const bSnap = tw.step(0.02, { speed: 0, clock: 1 })
  assert.equal(bSnap.brightsOn, true)

  // Solo car dance cycles hop -> sway -> lights -> rev -> none and produces live emotePose!
  tw.trigger('dance', handlers)
  assert.equal(tw.soloDance, 'hop')
  const dSnap = tw.step(0.05, { speed: 0, clock: 0.1 })
  assert.ok(dSnap.pose && dSnap.pose.lift > 0)
  assert.equal(dSnap.cancelled, false)

  // Driving off above SOLO_DANCE_MAX_SPEED auto-cancels solo dance cleanly.
  const fastSnap = tw.step(0.05, { speed: SOLO_DANCE_MAX_SPEED + 2, clock: 0.2 })
  assert.equal(tw.soloDance, 'none')
  assert.equal(fastSnap.pose, null)
  assert.equal(fastSnap.cancelled, true)

  // Direct setSoloDance toggles off when pressed twice (matches offline 5-8 keys).
  assert.equal(tw.setSoloDance(2), 'sway')
  assert.equal(tw.setSoloDance(2), 'none')
  assert.equal(SOLO_DANCES.length, 5)

  // Remaining slices wire cleanly and items() reflects active badges.
  for (const id of ['revpop', 'hazards', 'neon', 'lights', 'photo', 'nearest']) {
    assert.equal(tw.trigger(id, handlers).ok, true)
  }
  assert.equal(tw.hazardsOn, true)
  const enriched = tw.items({ carDark: true, glowMode: 'rainbow', nearest: { distText: '320 m' } })
  assert.equal(enriched.find((s) => s.id === 'hazards').active, true)
  assert.equal(enriched.find((s) => s.id === 'lights').badge, 'OFF')
  assert.equal(enriched.find((s) => s.id === 'neon').badge, 'RAINBOW')
  assert.equal(enriched.find((s) => s.id === 'nearest').badge, '320 m')
  assert.ok(calls.includes('brights') && calls.includes('revpop') && calls.includes('photo') && calls.includes('nearest'))

  // Invalid slice fails gracefully.
  assert.equal(tw.trigger('nonexistent', handlers).ok, false)
})

test('pickNearestFun: prioritizes active blitz/drop > racer > un-3-starred strip > spin pitch > workshop', () => {
  const car = { x: 0, z: 0 }
  const workshop = { name: 'Maseko Motor Works', x: 200, z: 0 }
  const strips = [
    { name: 'Done Strip', kind: 'drift', x: 100, z: 0, stars: 3 },
    { name: 'Soweto Slide', kind: 'drift', x: 500, z: 0, stars: 1 },
  ]
  const spinPitches = [{ name: 'Orlando Pitch', x: 350, z: 0 }]

  // Active Speed Blitz beats everything within range.
  const p1 = pickNearestFun(car, { blitz: { x: 400, z: 0, targetKmh: 150 }, drop: { x: 250, z: 0 }, workshop })
  assert.equal(p1.kind, 'blitz')
  assert.equal(p1.dist, 400)
  assert.equal(p1.distText, '400 m')

  // Without blitz, Cash Drop wins.
  const p2 = pickNearestFun(car, { drop: { x: 1200, z: 0 }, workshop })
  assert.equal(p2.kind, 'drop')
  assert.equal(p2.distText, '1.2 km')

  // Skips 3-starred strips and picks un-3-starred strip over spin pitch/workshop.
  const p3 = pickNearestFun(car, { strips, spinPitches, workshop })
  assert.equal(p3.kind, 'strip')
  assert.equal(p3.name, 'Soweto Slide')

  // Falls back to spin pitch, then workshop, then null when empty.
  assert.equal(pickNearestFun(car, { spinPitches, workshop }).kind, 'spin')
  assert.equal(pickNearestFun(car, { workshop }).kind, 'workshop')
  assert.equal(pickNearestFun(car, {}), null)
  assert.equal(pickNearestFun(null, { workshop }), null)
})

test('world.js & world.css wire #rw-toys radial wheel, Backquote/Esc, all 8 slices, and photo pose', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')
  for (const needle of [
    'id="rw-toys"',
    'id="rw-toys-btn"',
    "e.code === 'Backquote'",
    'if (toyWheel.open) return closeToyWheel()',
    'triggerBrights:',
    'triggerFlamePurge:',
    'triggerSoloDance:',
    'toggleHazards:',
    'cycleNeon:',
    'toggleLights:',
    'openPhoto:',
    'gpsNearestFun:',
    'heading: car.h, pose: applyPhotoPose',
  ]) assert.ok(world.includes(needle), `world.js missing ${needle}`)
  assert.match(css, /#rw-toys\s*\{/)
  assert.match(css, /#rw-toys-btn\s*\{/)
  assert.match(css, /#rw-panel:not\(\[hidden\]\)\).*#rw-toys/)
  // Ensure global style.css `em` rule (width/border-top/margin) is explicitly reset and orbit avoids overlap.
  assert.match(css, /#rw-toys \.rw-toy-slice em\s*\{[^}]*width:\s*auto[^}]*border-top:\s*0/s)
  assert.match(css, /#rw-toys \.rw-toy-slice\s*\{[^}]*translateY\(-11\.4rem\)/s)
})
