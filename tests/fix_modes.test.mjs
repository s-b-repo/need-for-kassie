// Regression tests for Phase 2 mode fixes (#1-#6, #67, #68) and gameplay upgrades
// (racefield.js smooth final-stretch pacing, dragrun.js perfect launch/shift punch).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { page } from './fakedom.mjs'
import { openStreet } from './streetworld.mjs'
import { world as streetWorld } from './street-drive.mjs'
import { roam } from './racehost.mjs'
import { manifest } from './tiles.mjs'
import { projection } from '../public/geo.js'
import { City, Pursuit, makeCar, drive, street } from '../public/roam.js'
import { spec, stock, vehicles } from '../public/model.js'
import { join, at, Racer } from '../public/freeway.js'
import { createRacefield, BUNCH } from '../public/racefield.js'
import { createRaceWrecks } from '../public/racewrecks.js'
import { bodies } from '../public/cars3d.js'
import { createDragRun } from '../public/dragrun.js'
import { position } from '../public/dash.js'
import { createLegacyLife } from '../public/legacylife.js'
import { LEFT } from '../public/legacy.js'
import { createLadderLife } from '../public/ladderlife.js'
import { createDeeds } from '../public/deeds.js'
import { createWanted } from '../public/wanted.js'
import { createPrompts } from '../public/prompts.js'
import { createLicence } from '../public/cameras.js'
import { createHideouts } from '../public/hideouts.js'
import { createBlueLights } from '../public/bluelights.js'
import { sprints } from '../public/sprints.js'
import { campaign } from '../public/story.js'
import { blueside } from '../public/blueside.js'
import { court } from '../public/saga.js'

const { abs, sin, cos } = Math
const store = (o = {}) => {
  const m = new Map(Object.entries(o))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
const elOf = () => (tag, cls, text) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text !== undefined) n.textContent = text
  return n
}

// ---- Bug #1: legacylife.js Maseko Cup must not collide with cupday.js job.cup -----------------
test('bug #1: Maseko Cup uses masekoCup flag and regular cup wins do not consume its weekly cooldown', async () => {
  const leave = page()
  const storage = store({ 'need-for-kassie:career:2': '24', 'need-for-kassie:saga:1': JSON.stringify({ koos: 'spared', trust: 'street' }) })
  const p = manifest.places.find((q) => q[0] === 'Parkhurst')
  const w = await openStreet({ x: p[2], z: -p[3], storage })
  try {
    const { h } = w, el = elOf(), honours = []
    Object.assign(h, {
      chase: new Pursuit(h.city), el, night: 0, blackout: false, bust: null, cutting: null, zone: null, netSquad: null,
      fame: { level: 3 }, proj: projection(manifest.projection),
      scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {}, free: { pull: 1 },
      hide: createHideouts((x, z) => [x, z], []), traps: { state: 'none', unit: null }, hotspots: { at: () => null },
      vip: createBlueLights(h.city, { random: h.random }), docket: createWanted(storage), licence: createLicence(storage),
      wear: { reset() {} }, quiet: () => !h.job, clockText: (s) => Math.ceil(s / 60) + ' min',
      setGps() {}, showCallout() {}, cue() {}, cards: { honour: (a) => honours.push(a) },
      chip: (a, b) => el('span', '', a + ' ' + b),
      button: (text, fn, cls = '') => Object.assign(el('button', cls, text), { onclick: fn }),
      closePanel() {}, freewayRace: (course, o) => { w.race = { course, ...o }; return true },
      cases: { text() {}, close() {} }, wallet: { paid: () => false },
    })
    h.prompts = createPrompts({ now: () => w.clock })
    const life = createLegacyLife(h)
    life.cup.start()
    assert.equal(w.race.more.masekoCup, true, 'starts with masekoCup: true')
    assert.equal(w.race.more.cup, undefined, 'does not set job.cup colliding with cupday.js')

    // Winning a real cupday.js Cup round (job.cup is an object) must NOT consume Maseko Cup cooldown.
    life.ended({ job: { cup: { id: 'kasi', cup: { name: 'Kasi Cup' }, grid: [] }, medal: 0 }, won: true, paid: 12000 })
    assert.equal(life.cup.open, true, 'regular cup win leaves Maseko Cup open')
    assert.equal(honours.length, 0)

    // Winning the Maseko Cup itself consumes cooldown and awards the honour.
    life.ended({ job: { masekoCup: true, medal: 0 }, won: true, paid: LEFT.cup })
    assert.equal(life.cup.open, false, 'Maseko Cup win consumes weekly cooldown')
    assert.ok(honours.includes('The Maseko Cup'))
    life.dispose()
  } finally {
    leave.leave()
  }
})

// ---- Bug #2: dragstrip.js semifinal panel dismissal must not softlock 'drag-night' ------------
test('bug #2: dismissing Drag Night semifinal panel re-opens it instead of softlocking', () => {
  const FRIDAY = new Date(2026, 5, 12, 12)
  const w = streetWorld({ seed: 3, at: position(-14, 0), hour: 19.6, date: FRIDAY, car: 0, parts: {}, cars: 20, cash: 5000 })
  Object.assign(w.car, { vx: 0, vz: 0, speed: 0 })
  // Stateful panel element matching world.js ($('panel').hidden tracks open/closed).
  const panelEl = w.h.el('div')
  panelEl.hidden = true
  const origPanel = w.h.panel, origClose = w.h.closePanel
  w.h.$ = (id) => (id === 'panel' ? panelEl : w.h.el('div'))
  w.h.panel = (title, body) => { panelEl.hidden = false; origPanel(title, body) }
  w.h.closePanel = () => { panelEl.hidden = true; origClose() }

  w.me.hands = () => {
    const q = w.drags.race
    if (!q || q.me.state === 'over') return { brake: w.car.speed > 1.5 ? 1 : 0, hand: w.car.speed <= 1.5 }
    if (q.phase !== 'tree' || q.green < 0.15) return { hand: true, gas: 0.62 }
    if (w.car.gear < 6 && w.car.shift <= 0 && w.car.rpm > 0.9 && q.me.state === 'run') w.drags.key({ code: 'KeyE' })
    return { gas: 1, boost: true }
  }

  for (let k = 0; k < 120 && !w.prompts.current; k++) w.step(1 / 60)
  assert.ok(w.prompts.current, 'drag night invite prompt appeared')
  w.prompts.answer(0)
  for (let k = 0; k < 60 * 40 && !w.h.opened; k++) w.step(1 / 60)
  assert.ok(w.h.opened && /^You beat /.test(w.h.opened.title), 'semifinal won panel opened')
  assert.equal(w.drags.race, null, 'semifinal run cleared')
  assert.ok(w.drags.night?.waitingFinal, 'waitingFinal state persisted')

  // Simulate player pressing Esc / Tab / J / F3 dismissing the semifinal panel.
  w.h.closePanel()
  assert.equal(panelEl.hidden, true)
  assert.equal(w.h.opened, null)

  // Next frame re-opens the semifinal transition panel automatically.
  w.drags.frame(1 / 60)
  assert.equal(panelEl.hidden, false, 'semifinal transition panel re-opened')
  assert.ok(w.h.opened && /^You beat /.test(w.h.opened.title))

  // Clicking "To the line" clears waitingFinal and lines up the final.
  w.h.opened.press('To the line')
  assert.equal(w.drags.night.waitingFinal, null)
  assert.ok(w.drags.race && w.drags.night.stage === 1, 'final lined up cleanly')
})

// ---- Bugs #3 & #4: ladderlife.js early Eliminator loss & pre-GO 1v1 abandon ------------------
function makeLadderHost(storage = store()) {
  const paid = [], charged = [], said = []
  const h = {
    storage,
    el: (tag, cls, text) => ({ tag, cls, text, style: {}, dataset: {}, classList: { add() {} }, append() {} }),
    button: (text, fn) => ({ text, onclick: fn, dataset: {}, append() {} }),
    money: (n) => 'R' + n,
    say: (t) => said.push(t),
    pay: (n, label) => { paid.push([n, label]); h.wallet.cash += n },
    charge: (n, label) => { if (h.wallet.cash < n) return false; charged.push([n, label]); h.wallet.cash -= n; return true },
    wallet: { cash: 50000 },
    deeds: createDeeds(null),
    cases: { text() {}, close() {} },
    car: { x: 0, z: 0, sure: 0 },
    build: { vehicle: 0 },
    FLEET: vehicles,
    features: { get: () => null },
    hour: 21, day: 1, now: 100, played: 100, night: 0, wet: 0, blackout: false,
    random: () => 0.5,
    quiet: () => true,
    closePanel() {}, panel() {}, chip: () => ({}), tags: () => ({}),
    cue() {}, playToneFX() {}, showCallout() {},
    job: null, mission: null, travelling: false,
  }
  return { h, paid, charged, said, life: createLadderLife(h) }
}

test('bug #3: early Eliminator loss does not promote player over rivals still running', () => {
  const { life } = makeLadderHost()
  assert.equal(life.ladder.rank, 17)
  // Player eliminated 3rd of 4 at gate 2 (step 2 < stops.length 4).
  // Rivals ranked #14 (tumi) and #15 (jaco) are still running (out: false, done: false); #16 (karabo) was already out.
  const job = {
    time: 35,
    line: { len: 3000 },
    step: 2,
    stops: [750, 1500, 2250, 3000],
    placed: 3,
    racers: [
      { rival: { id: 'tumi' }, done: false, out: false, s: 1800, v: 40 },
      { rival: { id: 'jaco' }, done: false, out: false, s: 1700, v: 40 },
      { rival: { id: 'karabo' }, done: false, out: true, s: 800, v: 0 },
    ],
  }
  life.ending({ job, won: true })
  // Only karabo (#16, who was already eliminated) was beaten; tumi (#14) and jaco (#15) were NOT beaten.
  assert.equal(life.ladder.rank, 16, 'only passed the rival actually eliminated earlier, not faster running rivals')
  assert.equal(life.ladder.entry('tumi').won, 0, 'did not record a win over still-running tumi')
  assert.equal(life.ladder.entry('jaco').won, 0, 'did not record a win over still-running jaco')
  assert.equal(life.ladder.entry('karabo').won, 1, 'recorded win over previously eliminated karabo')

  // Player eliminated last (4th of 4) before anyone else is out -> zero promotion.
  const { life: life2 } = makeLadderHost()
  life2.ending({
    job: {
      time: 22, line: { len: 3000 }, step: 1, stops: [750, 1500, 2250, 3000], placed: 4,
      racers: [
        { rival: { id: 'tumi' }, done: false, out: false, s: 900, v: 40 },
        { rival: { id: 'jaco' }, done: false, out: false, s: 850, v: 40 },
        { rival: { id: 'karabo' }, done: false, out: false, s: 800, v: 40 },
      ],
    },
    won: true,
  })
  assert.equal(life2.ladder.rank, 17, 'eliminated last gives zero promotion')

  // Early Eliminator WIN ("Last one running", placed === 1) DOES beat all rivals.
  const { life: life3 } = makeLadderHost()
  life3.ending({
    job: {
      time: 20, line: { len: 3000 }, step: 1, stops: [750, 1500, 2250, 3000], placed: 1,
      racers: [
        { rival: { id: 'jaco' }, done: false, out: true, s: 500, v: 0 },
        { rival: { id: 'karabo' }, done: false, out: true, s: 400, v: 0 },
      ],
    },
    won: true,
  })
  assert.equal(life3.ladder.rank, 15, 'early Eliminator win promotes cleanly')
})

test('bug #4: pre-GO abandon of 1v1 ladder duel refunds stake and preserves rank', () => {
  const { h, paid, life } = makeLadderHost()
  // Promote player to rank 16 first so karabo (#17) can challenge for the place.
  life.ladder.raced({ met: [{ id: 'karabo', beaten: true }] })
  assert.equal(life.ladder.rank, 16)

  // Captain/grudge duel with R5000 stake abandoned during countdown (job.time = -2.4 <= 0).
  life.ladder.hold('bongani', 5000)
  h.wallet.cash -= 5000
  const cashBefore = h.wallet.cash
  life.ending({
    job: {
      time: -2.4,
      line: { len: 2500 },
      ladder: { kind: 'captain', id: 'bongani', stake: 5000 },
      racers: [{ rival: { id: 'bongani' }, done: false, s: 0, v: 0 }],
    },
    won: false,
  })
  assert.equal(h.wallet.cash, cashBefore + 5000, 'stake refunded on pre-GO abandon')
  assert.equal(life.ladder.held, null, 'ladder hold released')
  assert.equal(life.ladder.entry('bongani').lost, 0, 'no loss recorded')
  assert.equal(paid.at(-1)[0], 5000)

  // Place challenge abandoned pre-GO must not strip rank 16.
  life.ending({
    job: {
      time: 0,
      line: { len: 2500 },
      ladder: { kind: 'place', id: 'karabo', stake: 0 },
      racers: [{ rival: { id: 'karabo' }, done: false, s: 0, v: 0 }],
    },
    won: false,
  })
  assert.equal(life.ladder.rank, 16, 'rank preserved on pre-GO place duel abandon')

  // Abandon AFTER GO (job.time > 0) still forfeits stake and place as intended.
  life.ending({
    job: {
      time: 12.5,
      line: { len: 2500 },
      ladder: { kind: 'place', id: 'karabo', stake: 0 },
      racers: [{ rival: { id: 'karabo' }, done: false, s: 400, v: 35 }],
    },
    won: false,
  })
  assert.equal(life.ladder.rank, 17, 'post-GO abandon loses the place duel')
})

// ---- Bug #5: raceday.js winning Eliminator before Gate 1 must record win, not DNF -------------
test('bug #5: winning an Eliminator before Gate 1 ("Last one running") records win and preserves streak', async () => {
  const stage = page()
  try {
    const t = roam()
    const course = sprints.find((c) => c.id === 'sandton')
    // Build a 1-win streak first so we verify streak increments to 2 instead of resetting to 0.
    t.h.races.open(course, { city: true })
    await t.settle()
    await t.press('R')
    t.drive()
    t.wait()
    t.h.closePanel()
    assert.equal(t.h.races.book.streak, 1)

    // Start an Eliminator on Sandton, wreck all rivals before Gate 1 (ps < stops[0]).
    t.h.races.open(course, { city: true })
    await t.settle()
    await t.press('6')
    await t.press('R')
    const job = t.h.job
    assert.equal(job.mode, 'elim')
    // Drive 150 m (well before Gate 1) and wreck all rivals in job.wrecks so player is "Last one running".
    job.time = 8.4
    job.ps = 150
    for (const r of job.racers) job.wrecks.retire(r)
    t.h.races.frame(0.1)

    assert.equal(job.placed, 1, 'player placed 1st as Last one running')
    assert.equal(job.head, 'Last one running')
    assert.equal(t.h.races.book.streak, 2, 'streak incremented to 2 instead of reset by DNF')
    const [latest] = t.h.races.book.recent()
    assert.equal(latest.place, 1, 'recorded as 1st place win, not place 0 DNF')
    assert.equal(latest.why, '', 'no DNF reason recorded')
    t.wait()
    assert.equal(t.title, 'You won')
    assert.match(t.text, /Before gate 1\. An eliminator has no medals/)
  } finally {
    stage.leave()
  }
})

// ---- Bug #6: story.js refusing Mokoena's deal calls blueside.refuse() & hearing('refused') ----
test('bug #6: refusing Mokoena’s deal in story.js calls blueside.refuse() and blueside.hearing("refused")', async () => {
  blueside.reset()
  const keyListeners = []
  const prevWin = globalThis.window
  const prevDoc = globalThis.document
  const prevCAF = globalThis.cancelAnimationFrame
  const prevLS = globalThis.localStorage
  const ls = store()
  globalThis.localStorage = ls
  globalThis.cancelAnimationFrame = () => {}
  globalThis.window = { addEventListener: (type, fn) => { if (type === 'keydown') keyListeners.push(fn) } }

  const makeEl = () => ({
    id: '', onclick: null, textContent: '', innerHTML: '', hidden: false, style: { setProperty() {} }, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    append() {},
    replaceChildren() {},
    contains: () => false,
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
  })
  const root = makeEl(), main = makeEl()
  globalThis.document = {
    body: makeEl(),
    activeElement: null,
    createElement: () => root,
    querySelector: (sel) => (sel === 'main' ? main : makeEl()),
  }
  const press = (code) => {
    const e = { code, repeat: false, preventDefault() {}, stopPropagation() {} }
    for (const fn of keyListeners) fn(e)
  }

  try {
    const story = campaign({
      race() {},
      roam() {},
      exit() {},
    })
    assert.equal(court.from, 'fare')
    // Trigger busted finish on chapter 0 ('fare') with full raid (stars >= top) to enter trial() with Mokoena's deal.
    story.finish(false, 18, { busted: true, stars: court.raid, top: court.raid, world: false })

    // Step through opening court scene(s), refuse the deal with Digit2, and skip refusal scene.
    for (let i = 0; i < 40 && blueside.cases === 0; i++) {
      await new Promise((r) => setTimeout(r, 5))
      if (root.innerHTML.includes('The deal')) press('Digit2')
      else press('Escape')
    }
    const summary = blueside.summary()
    assert.equal(blueside.joined, false, 'player refused the deal')
    assert.equal(blueside.refused, 1, 'blueside.refuse() was called')
    assert.equal(summary.cases, 1, 'blueside.hearing() recorded the hearing')
    assert.equal(summary.last, 'refused', 'hearing recorded "refused" instead of "deal"')
  } finally {
    blueside.reset()
    globalThis.window = prevWin
    globalThis.document = prevDoc
    globalThis.cancelAnimationFrame = prevCAF
    globalThis.localStorage = prevLS
  }
})

// ---- Bug #67 + Smooth Fair Final-Stretch Pacing: racefield.js ---------------------------------
test('bug #67 & smooth pace: racefield clears wrecked/finished traffic stops, never respawns wrecks, and fades rubberband in final 300 m', () => {
  const line = join([{ points: [0, 0, 0, -2000] }])
  const city = new City()
  city.has = () => true
  city.roadAlong = (x, z, h) => ({ x, z, h, y: 0, e: { width: 10, lanes: 2, flags: 0 } })
  const traffic = { n: 0, x: [], z: [], vx: [], vz: [], v: [], h: [], stops: [], contact: () => 0 }
  const car = makeCar(0, 0, 0)
  const tune = street(spec({ ...stock, vehicle: 2, tyres: 1 }))
  const rf = createRacefield({
    car, city, traffic, bodies,
    makeCar, drive,
    random: () => 0.5,
    built: () => ({ mass: 1, tough: 1 }),
    grip: () => 1,
    fair: (dt) => ({ grip: 1, corner: 1, assist: 1, dt }),
    rub: () => 0,
    ground: () => 0,
  })

  // 1) Wrecked rival with slow r.stop: clears traffic.stops when leaving range and never respawns when re-approached.
  const wrecks = createRaceWrecks({ random: () => 0.99 })
  const wrecked = new Racer({ name: 'Wreck', body: 2 }, line, 100, 0, tune, { pace: 0.95 })
  wrecked.base = 0.95
  const job = { line, racers: [wrecked], wrecks, ps: 100, time: 10, town: false, flow: 1 }
  car.x = 0; car.z = -100
  rf.step(job, 1 / 60)
  assert.ok(wrecked.car, 'rival spawned while live')
  // Wreck it at low speed so mark() puts a stop in traffic.stops.
  wrecked.car.speed = 1; wrecked.car.vx = 0; wrecked.car.vz = -1; wrecked.car.damage = 1
  wrecks.tick(0.1)
  rf.step(job, 1 / 60)
  assert.equal(wrecks.out(wrecked), true, 'rival marked out')
  assert.ok(wrecked.stop && traffic.stops.includes(wrecked.stop), 'slow wrecked car registered stop while nearby')

  // Player drives far away (> NEAR = 220 m): wrecked rival drops r.car AND clears traffic.stops.
  car.z = -600; job.ps = 600
  rf.step(job, 1 / 60)
  assert.equal(wrecked.car, null, 'wrecked car cleared when out of range')
  assert.equal(wrecked.stop, null, 'wrecked stop cleared')
  assert.equal(traffic.stops.length, 0, 'no leaked traffic.stops entry')

  // Player returns right next to wrecked rival: must NOT respawn alive!
  car.z = -100; job.ps = 100
  rf.step(job, 1 / 60)
  assert.equal(wrecked.car, null, 'wrecked rival stays out and never respawns alive')
  assert.equal(traffic.stops.length, 0)

  // 2) Slow finisher removes its traffic.stops entry immediately when r.done becomes true.
  const finisher = new Racer({ name: 'SlowFinisher', body: 2 }, line, 1998, 0, tune, { pace: 0.95 })
  finisher.base = 0.95
  finisher.car = Object.assign(makeCar(0, -1998, 0), { speed: 4, vz: -4 })
  car.z = -1998; job.ps = 1998
  const jobFin = { line, racers: [finisher], wrecks: null, ps: 1998, time: 50, town: false, flow: 1 }
  const news = rf.step(jobFin, 1 / 60)
  assert.equal(finisher.done, true)
  assert.ok(news.some((n) => n.type === 'home' && n.racer === finisher))
  assert.equal(finisher.stop, null, 'slow finisher cleared r.stop on finish')
  assert.equal(traffic.stops.length, 0, 'no phantom finish-line roadblock')

  // 3) Smooth fair pacing: BUNCH exported, continuous across gaps, and fades cleanly to base in final 300 m.
  assert.equal(BUNCH, 350)
  const pacer = new Racer({ name: 'Pacer', body: 2 }, line, 500, 0, tune, { pace: 1.0 })
  pacer.base = 1.0
  // Keep pacer out of live range so glide only updates s slightly and we can sample pace cleanly.
  const samplePace = (rS, pS) => {
    pacer.car = null; pacer.done = false; pacer.s = rS; pacer.v = 0
    car.z = -pS; if (abs(rS - pS) < 250) city.has = () => false; else city.has = () => true
    rf.step({ line, racers: [pacer], wrecks: null, ps: pS, time: 10, town: false, flow: 1 }, 0)
    return pacer.pace
  }
  const even = samplePace(800, 800)
  const aheadMid = samplePace(1150, 800) // +BUNCH (+350 m)
  const aheadFar = samplePace(1500, 800) // +2*BUNCH (+700 m)
  const behindMid = samplePace(450, 800) // -BUNCH (-350 m)
  const behindFar = samplePace(100, 800) // -2*BUNCH (-700 m)
  assert.ok(abs(even - 1.0) < 1e-6, 'neutral at 0 gap')
  assert.ok(aheadFar < aheadMid && aheadMid < even, 'smooth monotonic slowdown when rival is ahead')
  assert.ok(behindFar > behindMid && behindMid > even, 'smooth monotonic catchup when rival is behind')
  assert.ok(abs(aheadFar - 0.88) < 1e-6 && abs(behindFar - 1.08) < 1e-6, 'caps at 0.88 / 1.08')
  // No abrupt jump across BUNCH boundary (+349 vs +351 m).
  assert.ok(abs(samplePace(1149, 800) - samplePace(1151, 800)) < 0.002, 'continuous across BUNCH boundary')
  // Final 300 m fade: 150 m left -> half strength; at finish (0 m left) -> exact 1.0 base!
  const midFade = samplePace(1150, 1850) // rival behind by 700 m, player 150 m from finish -> fade = 0.5
  const atFinish = samplePace(1300, 2000) // rival behind by 700 m, player at finish -> fade = 0
  assert.ok(abs(midFade - 1.04) < 1e-6, 'half rubberband 150 m from finish: ' + midFade)
  assert.ok(abs(atFinish - 1.0) < 1e-6, 'zero rubberband at finish line: ' + atFinish)
  rf.clear()
})

// ---- Bug #68 + Audiovisual Punch: dragrun.js --------------------------------------------------
test('bug #68 & dragrun punch: post-finish rollout wreck/timeout keeps win, and perfect launch/shift triggers backfire, punch & .perfect class', () => {
  const line = join([{ points: [0, 0, 0, -600] }])
  const city = { offRoad: () => 0, roadAlong: () => null }
  const traffic = { n: 0, x: [], z: [], v: [], h: [] }
  const makeEl = (tag = 'div', cls = '') => {
    const classes = new Set(cls ? cls.split(' ').filter(Boolean) : [])
    return {
      tag, id: '', hidden: false, textContent: '', style: {}, children: [],
      get className() { return [...classes].join(' ') },
      set className(v) { classes.clear(); for (const c of String(v).split(' ').filter(Boolean)) classes.add(c) },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, f) => { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c) } else if (f) classes.add(c); else classes.delete(c) },
      },
      append(...nodes) { this.children.push(...nodes) },
      replaceChildren(...nodes) { this.children = [...nodes] },
    }
  }
  const root = makeEl('div')
  const car = Object.assign(makeCar(0, 0, 0), { y: 0, hl: 2.2, gas: 0.62, handbrake: true, rpm: 0.62, gear: 1, tank: 1, damage: 0 })
  const foeCar = Object.assign(makeCar(3.5, 0, 0), { y: 0, hl: 2.2, speed: 0, damage: 0, tank: 1 })
  const backfires = [], punches = [], tones = []
  let now = 10
  const h = {
    car, city, traffic, el: makeEl, root,
    F: { oneway: 1 },
    actors: { list: [] },
    racefield: { lanes: () => null },
    random: () => 0.5,
    wet: 0, bust: null, wreck: 0,
    get now() { return now },
    backfire: (n) => backfires.push(n),
    punch: (a, b) => punches.push([a, b]),
    playToneFX: (name, level) => tones.push([name, level]),
  }
  const actor = { car: foeCar, tune: { top: 55, acc: 10, brake: 10, grip: 1 }, input: {}, mode: 'stand', think: null, block() {} }
  const runs = createDragRun(h)
  const q = runs.set({ kind: 'strip', line, s0: 0, length: 402, foe: { first: 'Frikkie', react: 0.3, start: 'perfect' }, a: actor, off: 3.5, bottle: 'open', title: 'First run' })
  const box = root.children.find((c) => c.id === 'rw-tree')

  // Hold on the line in the green rev window, then release handbrake on green for a Perfect Launch!
  q.phase = 'tree'
  q.green = -0.5
  for (let i = 0; i < 30; i++) {
    car.gas = 0.62; car.handbrake = true
    runs.step(1 / 60)
    now += 1 / 60
  }
  q.green = 0.12
  car.handbrake = false
  car.gas = 1
  runs.step(1 / 60)
  runs.frame(1 / 60)

  assert.equal(q.me.start, 'perfect', 'achieved perfect launch')
  assert.equal(backfires.length, 1)
  assert.equal(backfires[0], 1.15, 'perfect launch fires strong backfire')
  assert.deepEqual(punches[0], [0.2, 0], 'perfect launch punches camera')
  assert.deepEqual(tones[0], ['drop', 0.45], 'perfect launch plays loud drop chime')
  assert.equal(box.classList.contains('perfect'), true, '#rw-tree gains .perfect flash class')

  // Manual perfect upshift (KeyE at RPM inside SHIFT window [0.88, 0.96]).
  car.rpm = 0.92; car.gear = 1
  now += 0.2
  assert.equal(runs.key({ code: 'KeyE', repeat: false }), true)
  runs.frame(1 / 60)
  assert.equal(backfires.length, 2)
  assert.equal(backfires[1], 1.0, 'perfect shift fires backfire')
  assert.deepEqual(punches[1], [0.15, 0], 'perfect shift punches camera')
  assert.deepEqual(tones[1], ['drop', 0.4], 'perfect shift plays strong drop chime')
  assert.equal(box.classList.contains('perfect'), true)

  // Bug #68: Cross the 402 m finish line cleanly, THEN wreck during rollout AND exceed 45 s green.
  car.z = -405; car.vz = -45; car.speed = 45
  q.green = 11.2
  runs.step(1 / 60)
  assert.ok(q.me.slip, 'player recorded finish slip')

  // Rollout wreck + bust + 45 s timeout after crossing the finish line must NOT override win!
  car.damage = 1
  h.wreck = 3
  h.bust = true
  q.green = 48
  q.him.slip = { total: 13.5, time: 13.2, kmh: 170 }
  let verdict = null
  for (let i = 0; i < 120 && !verdict; i++) { now += 1 / 60; verdict = runs.frame(1 / 60) }
  assert.equal(q.lost, null, 'q.lost stays null once q.me.slip is recorded')
  assert.ok(verdict && verdict.won === true && verdict.why === 'line', 'completed drag win preserved: ' + JSON.stringify(verdict))

  // Verify pre-finish wreck (before q.me.slip) STILL counts as a wreck loss.
  runs.clear()
  car.z = 0; car.vz = 0; car.speed = 0; car.damage = 1; h.wreck = 0; h.bust = null
  const q2 = runs.set({ kind: 'strip', line, s0: 0, length: 402, foe: { first: 'Dineo', react: 0.3, start: 'perfect' }, a: actor, off: 3.5, bottle: 'open', title: 'Test' })
  q2.phase = 'tree'; q2.green = 2
  runs.frame(1 / 60)
  assert.equal(q2.lost, 'wreck', 'pre-finish wreck still sets q.lost = wreck')
  runs.clear()
})
