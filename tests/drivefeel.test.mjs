import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createNitroFlow,
  createGridLaunch,
  createSteerResolver,
  bustProgress,
  pickFunTarget,
  LAUNCH_ZONE,
  LAUNCH_BOOST,
  AIR_BOOST_MIN,
  AIR_BOOST_MAX,
  EXIT_ACC_MULT,
} from '../public/drivefeel.js'
import { createRaceCrowd } from '../public/racecrowd.js'

test('createNitroFlow: drifting, oncoming, and clean jump landings refill boost; clean drift exit grants Apex Exit kick', () => {
  const nf = createNitroFlow()
  const car = { speed: 22, tank: 0.2, air: 0, fire: false, impact: 0 }

  // Sustained drift refills tank and arms Apex Exit.
  let totalAdded = 0
  for (let i = 0; i < 15; i++) {
    const r = nf.step(0.1, car, { drifting: true, slip: 0.4, gas: 1, cap: 1 })
    assert.ok(r.tankAdd > 0 && r.charging)
    totalAdded += r.tankAdd
    car.tank += r.tankAdd
  }
  assert.ok(totalAdded > 0.2, `drift should meaningfully refill boost, got ${totalAdded}`)
  assert.ok(nf.driftTime >= 1.4)

  // Straightening out cleanly under throttle triggers Apex Exit boost!
  const exit = nf.step(0.05, car, { drifting: false, slip: 0.05, gas: 1, cap: 1 })
  assert.equal(exit.event?.type, 'apex-exit')
  assert.equal(exit.exitActive, true)
  assert.equal(exit.exitAccMult, EXIT_ACC_MULT)
  assert.ok(exit.exitTopAdd > 0)

  // Hard crash cancels drift arming so hitting a wall never triggers Apex Exit.
  nf.reset()
  for (let i = 0; i < 15; i++) nf.step(0.1, car, { drifting: true, slip: 0.4, gas: 1, cap: 1 })
  nf.crash(6)
  const afterCrash = nf.step(0.05, car, { drifting: false, slip: 0.02, gas: 1, cap: 1 })
  assert.equal(afterCrash.event, null)
  assert.equal(afterCrash.exitActive, false)

  // Oncoming traffic refills boost while fast.
  car.tank = 0.2
  const onc = nf.step(0.2, car, { oncoming: true, gas: 1, cap: 1 })
  assert.ok(onc.tankAdd > 0 && onc.charging)

  // Clean airtime landing awards boost capped at worse.cap.
  car.tank = 0.4
  for (let i = 0; i < 8; i++) nf.step(0.1, { ...car, air: 0.2 + i * 0.1 }, { gas: 1, cap: 0.85 })
  const landed = nf.step(0.05, { ...car, air: 0, impact: 2 }, { gas: 1, cap: 0.85 })
  assert.equal(landed.event?.type, 'air-boost')
  assert.ok(landed.tankAdd >= AIR_BOOST_MIN && landed.tankAdd <= AIR_BOOST_MAX)

  // Never exceeds cap (damaged split tank) and yields zero when allowed=false (flat tyres/empty fuel).
  car.tank = 0.78
  const capped = nf.step(0.2, car, { drifting: true, slip: 0.4, cap: 0.8 })
  assert.ok(car.tank + capped.tankAdd <= 0.8 + 1e-9)
  const blocked = nf.step(0.2, car, { drifting: true, slip: 0.4, allowed: false })
  assert.equal(blocked.tankAdd, 0)
  assert.equal(blocked.exitActive, false)
})

test('createGridLaunch: emits 3-2-1 countdown beeps, revs on grid, and grades Perfect / Wheelspin / Normal launches', () => {
  const gl = createGridLaunch()
  const beeps = []
  let st
  // Count down from -3.0 toward 0, tapping throttle to land in the green LAUNCH_ZONE [0.62..0.82].
  for (let t = -3.0; t < 0; t += 0.1) {
    const gas = (st?.rpm ?? 0.12) < (LAUNCH_ZONE[0] + LAUNCH_ZONE[1]) * 0.5 ? 1 : 0
    st = gl.step(0.1, { time: t, gas, active: true })
    assert.equal(st.onGrid, true)
    if (st.event?.type === 'beep') beeps.push(st.event.count)
  }
  assert.deepEqual(beeps, [3, 2, 1])
  assert.equal(st.inZone, true, `expected RPM in green zone, got ${st.rpm}`)

  const go = gl.step(0.05, { time: 0.02, gas: 1, active: true })
  assert.equal(go.onGrid, false)
  assert.equal(go.event?.type, 'go')
  assert.equal(go.event?.grade, 'perfect')
  assert.equal(go.event?.boost, LAUNCH_BOOST)
  assert.ok(go.accMult > 1.1 && go.topAdd > 0 && go.visible)

  // Over-revving at full throttle throughout countdown produces wheelspin (never punishingly negative).
  gl.reset()
  for (let t = -2.5; t < 0; t += 0.1) gl.step(0.1, { time: t, gas: 1, active: true })
  const spin = gl.step(0.05, { time: 0.02, gas: 1, active: true })
  assert.equal(spin.event?.grade, 'wheelspin')
  assert.ok(spin.wheelspinLeft > 0 && spin.event.boost > 0)

  // Idle at GO produces normal launch.
  gl.reset()
  gl.step(0.1, { time: -1.0, gas: 0, active: true })
  const norm = gl.step(0.05, { time: 0.05, gas: 0, active: true })
  assert.equal(norm.event?.grade, 'normal')
  assert.equal(norm.event?.boost, 0)
})

test('createSteerResolver: last-key-wins prevents dead-center cancel during rapid countersteers', () => {
  const sr = createSteerResolver()
  assert.equal(sr.value(), 0)
  sr.press(-1)
  assert.equal(sr.value(), -1)
  // Pressing right BEFORE releasing left immediately snaps right instead of cancelling to 0.
  sr.press(1)
  assert.equal(sr.value(), 1)
  // Releasing right falls back cleanly to still-held left.
  sr.release(1)
  assert.equal(sr.value(), -1)
  // Pressing left again then right then releasing left stays right.
  sr.press(1)
  sr.release(-1)
  assert.equal(sr.value(), 1)
  sr.release(1)
  assert.equal(sr.value(), 0)
  // Analog pad still combines cleanly.
  assert.equal(sr.value(-0.6), -0.6)
  sr.press(1)
  sr.clear()
  assert.equal(sr.value(), 0)
})

test('bustProgress and pickFunTarget format chase arrest pressure and free-roam blitz/drop pointers cleanly', () => {
  assert.equal(bustProgress(0).active, false)
  assert.equal(bustProgress(0.1).active, false)
  const mid = bustProgress(1.3)
  assert.equal(mid.active, true)
  assert.equal(mid.pct, 50)
  assert.equal(mid.urgent, false)
  const hot = bustProgress(2.1)
  assert.equal(hot.urgent, true)
  assert.ok(hot.pct >= 80)

  const car = { x: 0, z: 0, h: 0 }
  const blitz = { x: 0, z: -200, targetKmh: 165, left: 24 }
  const drop = { x: 150, z: 0, left: 90 }
  // Yields whenever busy (job, GPS, race, strip, bust).
  assert.equal(pickFunTarget(car, { blitz, drop, busy: true }), null)
  // Prefers Speed Blitz over Cash Drop when both active.
  const b = pickFunTarget(car, { blitz, drop, busy: false })
  assert.equal(b.kind, 'blitz')
  assert.match(b.label, /165 km\/h/)
  assert.equal(b.dist, 200)
  assert.equal(b.distText, b.sub)
  assert.match(b.distText, /200 m · 24s/)
  assert.ok(Math.abs(b.angle) < 1e-6)
  // Falls back to Cash Drop when no blitz is active.
  const d = pickFunTarget(car, { blitz: null, drop, busy: false })
  assert.equal(d.kind, 'drop')
  assert.equal(d.dist, 150)
  assert.equal(d.distText, d.sub)
  assert.match(d.distText, /150 m · 90s/)
  assert.ok(d.angle > 1.5 && d.angle < 1.6)
})

test('racecrowd: fires lead-change, rival-wrecked, and final-stretch callouts and clears intro promptly at GO', () => {
  const el = (tag, cls = '', text = '') => {
    const n = {
      tag, className: cls, textContent: text, hidden: false, style: {}, children: [], removed: false,
      append(...a) { this.children.push(...a) },
      replaceChildren(...a) { this.children = [...a] },
      remove() { this.removed = true },
    }
    return n
  }
  const callouts = [], punches = [], tones = [], says = [], paid = []
  const root = el('div'), card = el('p')
  const job = {
    time: -2, ps: 100, place: 2, line: { len: 1000 },
    racers: [
      { s: 120, done: false, out: false, rival: { name: 'Kabelo "Ghost"', crew: 'Jozi', body: 1, paint: 2 } },
      { s: 80, done: false, out: false, rival: { name: 'Thabo "Flash"', crew: 'Jozi', body: 2, paint: 4 } },
    ],
  }
  const h = {
    el, root, $: () => card,
    car: { x: 0, z: 0 },
    say: (t) => says.push(t),
    money: (n) => 'R' + n,
    clockText: (t) => String(t),
    hustleOnly: () => {},
    hustle: { state: { live: false, total: 0 } },
    fame: { level: 2 },
    pay: (n) => paid.push(n),
    showCallout: (title, sub, tone) => callouts.push({ title, sub, tone }),
    punch: (s, stop) => punches.push([s, stop]),
    playToneFX: (k) => tones.push(k),
    get job() { return job },
    tick: 16,
  }
  const crowd = createRaceCrowd(h)
  crowd.began(job)
  const grid = root.children[0]
  assert.equal(grid.className, 'rw-field')

  // Grid clears promptly right after GO (t > 0.2) instead of blocking launch for 1.5s.
  job.time = 0.25
  crowd.frame()
  assert.equal(grid.removed, true)

  // Passing the leader mid-race triggers TAKEN THE LEAD!
  job.time = 10
  job.ps = 300
  job.racers[0].s = 285
  job.place = 1
  crowd.race({ type: 'passed', racer: job.racers[0] }, job)
  assert.equal(callouts.at(-1)?.title, 'TAKEN THE LEAD!')

  // Wrecking a rival triggers RIVAL WRECKED! callout + punch + streak tone + pay.
  crowd.race({ type: 'out', by: 'player', racer: job.racers[1] }, job)
  assert.equal(callouts.at(-1)?.title, 'RIVAL WRECKED!')
  assert.ok(punches.at(-1)[0] >= 0.5 && paid.length === 1)
  assert.equal(tones.at(-1), 'streak')

  // Close battle in final 15% triggers FINAL STRETCH once.
  job.ps = 880
  job.racers[0].s = 860
  job.racers[1].out = true
  crowd.frame()
  assert.equal(callouts.at(-1)?.title, 'FINAL STRETCH')
  const countBefore = callouts.length
  crowd.frame()
  assert.equal(callouts.length, countBefore, 'FINAL STRETCH fires once per race')
})

test('world.js & world.css wire engineAudio, camfeel, drivefeel, start lights, bust bar, fun-nav, rival FX, and host.backfire', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')
  for (const needle of [
    "from './engineAudio.js'",
    "from './camfeel.js'",
    "from './drivefeel.js'",
    'createEngineVoice(audio',
    'audioTriggers.step(',
    "cue('boost')",
    'camFeel.step(dt, car',
    "CAMERAS[cam] + ' camera'",
    'nitroFlow.step(dt, car',
    'APEX EXIT!',
    'gridLaunch.step(dt',
    'PERFECT LAUNCH!',
    'steerKeys.value(pad.dir)',
    "padDrive = [[12, 'Digit1'], [13, 'Digit2'], [14, 'KeyL'], [15, 'KeyE']]",
    'bustProgress(!bust && chase.heat > 0 ? chase.held : 0)',
    'pickFunTarget(car',
    'boost: !!c?.fire, drift: !!c && drifting(c)',
    'backfire: triggerBackfire',
    'STRIP PERSONAL BEST!',
    'NEW HUSTLE RECORD!',
    'id="rw-lights"',
    'id="rw-bust"',
    'id="rw-fun-nav"',
    'id="rw-shift-zone"',
    'voice.dispose()',
  ]) assert.ok(world.includes(needle), 'world.js missing: ' + needle)

  for (const sel of [
    '#rw-lights',
    '#rw-bust',
    '#rw-fun-nav',
    '#rw-shift-zone',
    '#rw-tank.charging',
    '#rw-hustle.t2',
    '#rw-hustle.max',
    '#rw-hustle.low',
    '#rw-tree.perfect',
  ]) assert.ok(css.includes(sel), 'world.css missing: ' + sel)
})
