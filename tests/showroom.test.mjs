// Interactive 3D Garage Showroom controller & garage3d/game/style integration checks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CAMERA_PRESETS,
  SHOWROOM_MOODS,
  LIGHT_MODES,
  UPGRADE_REV_PARTS,
  IDLE_RPM,
  REV_LIMIT,
  createShowroom,
  showroomMoodById,
  cameraPresetById,
  lerpCameraPose,
} from '../public/showroom.js'
import { engineParams } from '../public/engineAudio.js'
import { factory } from '../public/model.js'

test('showroom: hold-to-rev builds RPM, rocks chassis, spools turbo, and triggers lift-off pop + BOV', () => {
  const sr = createShowroom({ build: { ...factory[2], stage: 2, turbo: 2, exhaust: 2 } })
  assert.equal(sr.revving, false)
  assert.equal(sr.electric, false)

  // Idle initially stays quiet so garage doesn't drone before user interacts.
  const quiet = sr.step(0.05)
  assert.equal(quiet.audioActive, false)
  assert.equal(quiet.rpm, IDLE_RPM)

  // Hold rev: RPM climbs, audio activates, chassis rocks, turbo spools up.
  sr.setRev(true)
  let peakRpm = 0, peakSpool = 0, peakRock = 0
  for (let i = 0; i < 40; i++) {
    const s = sr.step(0.03)
    assert.equal(s.audioActive, true)
    peakRpm = Math.max(peakRpm, s.rpm)
    peakSpool = Math.max(peakSpool, s.spool)
    peakRock = Math.max(peakRock, Math.abs(s.rockRoll))
    // voiceState feeds engineParams() cleanly with finite audio params.
    const ep = engineParams(s.voiceState)
    assert.ok(Number.isFinite(ep.baseFreq) && ep.gain > 0)
  }
  assert.ok(peakRpm > 0.85, `expected high RPM, got ${peakRpm}`)
  assert.ok(peakSpool > 0.65, `expected turbo spool, got ${peakSpool}`)
  assert.ok(peakRock > 0.005, `expected chassis torque rock, got ${peakRock}`)

  // Releasing throttle from high RPM fires combustion exhaust pop + backfire + turbo BOV flutter!
  sr.setRev(false)
  const lift = sr.step(0.02)
  assert.ok(lift.pop > 0.5, `expected lift-off exhaust pop, got ${lift.pop}`)
  assert.ok(lift.bov > 0.4, `expected turbo BOV flutter, got ${lift.bov}`)
  assert.ok(lift.backfire > 0.5, `expected backfire flame flash, got ${lift.backfire}`)

  // After idle linger expires, audio settles back to quiet.
  let settled
  for (let i = 0; i < 120; i++) settled = sr.step(0.08)
  assert.equal(settled.audioActive, false)
  assert.equal(settled.backfire, 0)
})

test('showroom: electric Igoli Hyper uses inverter whine with zero combustion pops/spool', () => {
  const sr = createShowroom({ build: { ...factory[20], stage: 3, turbo: 2 } })
  assert.equal(sr.electric, true)
  sr.setRev(true)
  let s
  for (let i = 0; i < 25; i++) s = sr.step(0.03)
  assert.equal(s.voiceState.electric, true)
  assert.equal(s.spool, 0)
  const ep = engineParams(s.voiceState)
  assert.ok(ep.electricGain > 0 && ep.turboGain === 0)

  sr.setRev(false)
  const release = sr.step(0.02)
  assert.equal(release.pop, 0)
  assert.equal(release.bov, 0)
  assert.equal(release.backfire, 0)
})

test('showroom: blip rev, honk, lights/hazards, camera presets, moods, and silence work cleanly', () => {
  const sr = createShowroom({ build: factory[0] }) // Vaya 16 taxi
  const h = sr.honk()
  assert.equal(h.kind, 'taxi')
  const honkSnap = sr.step(0.05)
  assert.equal(honkSnap.brights, true)
  assert.equal(honkSnap.lights, true)

  // Upgrade blip revs cleanly and returns to idle.
  assert.ok(UPGRADE_REV_PARTS.has('turbo') && UPGRADE_REV_PARTS.has('exhaust'))
  sr.blip({ strength: 0.8, duration: 0.4 })
  let mid = sr.step(0.1)
  assert.ok(mid.revving && mid.rpm > IDLE_RPM)
  for (let i = 0; i < 15; i++) mid = sr.step(0.05)
  assert.equal(mid.revving, false)

  // Camera presets cycle and lerp smoothly.
  assert.equal(CAMERA_PRESETS.length, 4)
  assert.equal(sr.camera.id, 'hero')
  assert.equal(sr.cycleCamera().id, 'rear')
  assert.equal(sr.cycleCamera().id, 'wheel')
  assert.equal(sr.cycleCamera().id, 'low')
  assert.equal(sr.cycleCamera().id, 'hero')
  assert.equal(cameraPresetById('rear').id, 'rear')
  const lerped = lerpCameraPose(CAMERA_PRESETS[0], CAMERA_PRESETS[1], 0.1)
  assert.ok(Number.isFinite(lerped.angle) && lerped.dist < CAMERA_PRESETS[0].dist)

  // Lights tab auto-dim toggles until user manually cycles mood.
  assert.equal(sr.mood.id, 'studio')
  assert.equal(sr.setTabDim(true).id, 'night')
  assert.equal(sr.setTabDim(false).id, 'studio')
  assert.equal(sr.cycleMood().id, 'night')
  assert.equal(sr.cycleMood().id, 'wet')
  assert.equal(sr.mood.wet, true)
  assert.equal(sr.cycleMood().id, 'studio')
  assert.equal(showroomMoodById('default').id, 'studio')
  assert.equal(showroomMoodById('lights').id, 'night')

  // Light modes cycle On -> High Beams -> Hazards -> Stealth.
  assert.equal(LIGHT_MODES.length, 4)
  assert.equal(sr.cycleLights().id, 'flash')
  assert.equal(sr.cycleLights().id, 'hazard')
  assert.equal(sr.step(0.02).hazard, true)
  assert.equal(sr.cycleLights().id, 'off')
  assert.equal(sr.step(0.02).dark, true)

  // Silence zeroes everything immediately.
  sr.setRev(true)
  sr.step(0.1)
  sr.silence()
  assert.equal(sr.revving, false)
  assert.equal(sr.step(0).audioActive, false)
  assert.ok(REV_LIMIT <= 1)
})

test('garage3d.js, game.js, and style.css wire showroom controls while preserving graphics_vfx invariants', () => {
  const g3d = readFileSync(new URL('../public/garage3d.js', import.meta.url), 'utf8')
  const game = readFileSync(new URL('../public/game.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8')

  assert.ok(g3d.includes('setCamera(') && g3d.includes('setControls('))
  assert.ok(g3d.includes('glowMode: ctrl.glowMode'))
  assert.ok(g3d.includes('setCoat(1, 0)') && !g3d.includes('setCoat(1 + 0.2 * moodNow'))
  assert.ok(game.includes('id="showroom-bar"') && game.includes('createShowroom(') && game.includes('createEngineVoice('))
  assert.ok(game.includes('createClassTracker()') && game.includes('silenceShowroom()'))
  assert.ok(css.includes('#showroom-bar') && css.includes('.class-up'))
})
