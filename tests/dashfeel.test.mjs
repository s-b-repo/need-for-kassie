// Tactile dash feedback (shift pop, turbo/electric power bar, speed limiter cycle) & class-up detector tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  LIMITER_STEPS,
  SPEED_MILESTONES,
  nextSpeedLimiter,
  createDashFeel,
  createClassTracker,
} from '../public/dashfeel.js'

test('dashfeel: upshift/downshift pulses, progressive shift stages, power bar modes, and milestones', () => {
  const df = createDashFeel()

  // Naturally aspirated car hides power bar for zero clutter.
  const na = df.step(0.05, { gear: 1, speed: 12, rpm: 0.5, gas: 1, spool: 0 }, { turbo: 0, electric: false })
  assert.equal(na.powerBar.visible, false)
  assert.equal(na.powerBar.mode, 'none')
  assert.equal(na.shiftStage, 'mid')

  // Sweet-spot shift light and redline detection.
  const sweet = df.step(0.05, { gear: 2, speed: 20, rpm: 0.82, gas: 1, spool: 0.8 }, { turbo: 2 })
  assert.equal(sweet.shifted, 1)
  assert.equal(sweet.gearPop, 1)
  assert.equal(sweet.shiftFlash, 1)
  assert.equal(sweet.shiftStage, 'sweet')
  assert.equal(sweet.powerBar.visible, true)
  assert.equal(sweet.powerBar.mode, 'turbo')
  assert.equal(sweet.powerBar.label, 'PSI')
  assert.equal(sweet.powerBar.hot, true)

  // Redline & 100 km/h speed milestone crossing.
  const red = df.step(0.05, { gear: 2, speed: 30, rpm: 0.94, gas: 1, spool: 0.9 }, { turbo: 2 })
  assert.equal(red.shiftStage, 'redline')
  assert.equal(red.hitMilestone, 100)
  assert.equal(red.milestonePulse, 1)

  // Electric hyper-GT switches power bar to kW mode.
  const ev = df.step(0.05, { gear: 1, speed: 46, rpm: 0.7, gas: 1, fire: true }, { electric: true })
  assert.equal(ev.powerBar.visible, true)
  assert.equal(ev.powerBar.mode, 'electric')
  assert.equal(ev.powerBar.label, 'kW')
  assert.equal(ev.powerBar.hot, true)
  assert.equal(ev.hitMilestone, 160)

  // Grid launch green zone overrides shiftStage cleanly.
  const grid = df.step(0.05, { gear: 1, speed: 0, rpm: 0.7 }, { gridLaunch: { onGrid: true, inZone: true, rpm: 0.72 } })
  assert.equal(grid.shiftStage, 'launch-green')

  assert.ok(SPEED_MILESTONES.includes(220) && LIMITER_STEPS.length === 3)
})

test('nextSpeedLimiter: cycles 0 -> 60 -> 120 -> 0 cleanly', () => {
  const s1 = nextSpeedLimiter(0)
  assert.equal(s1.value, 60)
  assert.equal(s1.active, true)
  assert.equal(s1.badge, 'LIM 60')

  const s2 = nextSpeedLimiter(60)
  assert.equal(s2.value, 120)
  assert.equal(s2.badge, 'LIM 120')

  const s3 = nextSpeedLimiter(120)
  assert.equal(s3.value, 0)
  assert.equal(s3.active, false)
  assert.equal(s3.badge, '')
})

test('createClassTracker: celebrates same-car upward class crossing only, never vehicle switches', () => {
  const ct = createClassTracker()
  // Initial car check never celebrates.
  assert.equal(ct.check(1, 'C', 240).celebrate, false)
  // Same class tuning stays silent.
  assert.equal(ct.check(1, 'C', 280).changed, false)
  // Crossing C -> B on same car celebrates!
  const up = ct.check(1, 'B', 320)
  assert.equal(up.changed, true)
  assert.equal(up.direction, 1)
  assert.equal(up.from, 'C')
  assert.equal(up.to, 'B')
  assert.equal(up.celebrate, true)

  // Downgrading B -> C marks changed (-1) without celebrating.
  const down = ct.check(1, 'C', 260)
  assert.equal(down.changed, true)
  assert.equal(down.direction, -1)
  assert.equal(down.celebrate, false)

  // Switching to an S-class car does NOT falsely trigger class-up celebration.
  const swap = ct.check(12, 'S', 780)
  assert.equal(swap.changed, false)
  assert.equal(swap.celebrate, false)
})

test('world.js & world.css wire dashFeel, memoized #rw-power bar, and clickable #rw-limit cycle', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')
  for (const needle of [
    'const dashFeel = createDashFeel()',
    'id="rw-power"',
    'dashFeel.step(dt, car,',
    "setHidden('powerHidden', hud.power,",
    "setScaleX('powerBar', hud.powerBar,",
    'nextSpeedLimiter(controls.speedLimiter)',
    "$('limit').onclick =",
  ]) assert.ok(world.includes(needle), `world.js missing ${needle}`)
  assert.match(css, /#rw-power\s*\{/)
  assert.match(css, /#rw-limit\.lim-on\s*\{/)
  assert.match(css, /#rw-speed small\.pop\s*\{/)
})
