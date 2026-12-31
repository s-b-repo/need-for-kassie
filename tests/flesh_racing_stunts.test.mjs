// Comprehensive unit & integration tests for Wave-1 Package B:
// Racing Depth, Drag Brackets, Outrun Progression, Spin Competitions, Street Ladder & Cups,
// Takedown Variants, Close-Call Clean Daredevil Synergy, and Class-Relative Zones + Best-Ghost.
import test from 'node:test'
import assert from 'node:assert/strict'
import { page } from './fakedom.mjs'
import { roam, store } from './racehost.mjs'
import { world as streetWorld } from './street-drive.mjs'
import { position as simmondsPos } from '../public/dash.js'
import { stock, factory, whole, valid, vehicles } from '../public/model.js'
import { letterOf } from '../public/bench.js'
import { sprints } from '../public/sprints.js'
import { cast } from '../public/saga.js'
import { createDeeds } from '../public/deeds.js'
import { createRacebook } from '../public/racebook.js'
import { createRaceView } from '../public/raceview.js'
import { createRecordroom } from '../public/recordroom.js'

import {
  RUNNER_ROSTER, MIDNIGHT_BOSS, MIDNIGHT_CROWN_BONUS, BOSS_WIN_GAP,
  classIdxOf, classLetterOf, tauntFor, outrunBlacklist, recordOutrunDefeat,
  hasMidnightCrown, midnightPurseMult, createOutrun, stakeForOutrun,
} from '../public/outrun.js'
import { createOutrunLife } from '../public/outrunlife.js'
import {
  STRIP, DISTANCES, DISTANCE_LIST, distanceOf, distancesForSite,
  CLASS_BRACKETS, classBracket, classPurse, BURNOUT_WIDEN,
  SIDE_BET_STAKES, sideBetOdds, resolveSideBet, STRIP_KING_PERK,
  createRun, createDrags, SHIFT,
} from '../public/drag.js'
import {
  SPIN_PITCHES, CALLOUT_CHALLENGES, SPINOFF_TURN,
  pitchRecords, recordPitchScore, isSpinKingAll, createSpinShow, createSpinOff,
} from '../public/spinshow.js'
import { createSpinShowLife } from '../public/spinshowlife.js'
import { createStuntDrive, createLaunchGaugeUI, LAUNCH_ZONE } from '../public/stuntdrive.js'
import {
  PEOPLE, GAUNTLET_CHALLENGERS, CREW_MEETS, CREW_PERKS,
  HIGH_SLIP_RANK, DEFENCE_DAYS, rematchBuildOf, createLadder,
} from '../public/ladder.js'
import { CUPS, SPECIAL_CUPS, ALL_CUPS, cupOf, canEnterCup, drawField, createCups } from '../public/cups.js'
import { pitStopCost } from '../public/cupday.js'
import { glassState, counterRaise, wagerPay, GLASS_PANES } from '../public/racemodes.js'
import { VARIANTS, TAKEDOWN_MILESTONES, classifyTakedown, bountyFor, createTakedowns } from '../public/takedowns.js'
import { DAREDEVIL_TIERS, daredevilBonus, createCloseCalls } from '../public/closecalls.js'
import { CLASS_PAR_SCALE, parForClass, starsForClass, createZones } from '../public/zones.js'

const memStore = (seed = {}) => {
  const m = new Map(Object.entries(seed))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}

// =================================================================================================
// 1. OUTRUN FULL CAREER INTEGRATION
// =================================================================================================
test('1. Outrun: deduplicated roster, bench.js class matching, taunts, Blacklist, Midnight Crown & Boss Outrun', () => {
  // Deduplication against ladder.js PEOPLE, drag.js STRIP, and saga.js cast
  const ladderFirsts = new Set(PEOPLE.map((p) => p.first.toLowerCase()))
  const ladderNicks = new Set(PEOPLE.map((p) => p.nick.toLowerCase()))
  const stripFirsts = new Set(STRIP.map((p) => p.first.toLowerCase()))
  const storyNames = new Set(Object.keys(cast).flatMap((n) => n.split(' ')).map((n) => n.toLowerCase()))

  assert.equal(RUNNER_ROSTER.length, 8)
  for (const r of [...RUNNER_ROSTER, MIDNIGHT_BOSS]) {
    const first = r.name.split(' ')[0].toLowerCase()
    const nick = (/"([^"]+)"/.exec(r.name)?.[1] ?? '').toLowerCase()
    assert.ok(!ladderFirsts.has(first), `runner first name ${first} collides with ladder.js`)
    assert.ok(!ladderNicks.has(nick), `runner nick ${nick} collides with ladder.js`)
    assert.ok(!stripFirsts.has(first), `runner first name ${first} collides with drag.js`)
    assert.ok(!storyNames.has(first), `runner first name ${first} collides with saga.js cast`)
    const full = whole({ ...stock, ...r.build })
    assert.ok(valid(full), `${r.id} has valid model.js build`)
    // Exact bench.js letterOf() class alignment
    assert.equal(classIdxOf(r.build), r.tier, `${r.id} classIdx matches tier`)
    assert.equal(classLetterOf(r.build), letterOf(full))
    assert.ok(tauntFor(r, 'start').length > 5)
    assert.ok(tauntFor(r, 'heat').length > 5)
  }

  // Radio taunts & HUD snapshot during duel
  const bossDuel = createOutrun({ runner: MIDNIGHT_BOSS, stake: stakeForOutrun(4, 0, Infinity, { boss: true }), crownBonus: true, initialLeader: 'rival' })
  assert.equal(bossDuel.isBoss, true)
  assert.equal(bossDuel.winGap, BOSS_WIN_GAP)
  assert.equal(bossDuel.hud.isBoss, true)
  assert.ok(bossDuel.hud.taunt.line.length > 5)
  const heatEvs = bossDuel.step(0.1, { player: { x: 0, z: -20, h: 0 }, rival: { x: 0, z: -5, h: 0 }, heat: 2 })
  assert.ok(heatEvs.some((e) => e.type === 'heat-upgrade'))
  assert.ok(heatEvs.some((e) => e.type === 'taunt' && e.situation === 'heat'))

  // Outrun Blacklist -> Midnight Crown (+15% night) -> Boss Outrun unlock
  const deeds = createDeeds(memStore())
  assert.equal(hasMidnightCrown(deeds), false)
  assert.equal(midnightPurseMult(deeds, 22), 1)
  for (let i = 0; i < RUNNER_ROSTER.length; i++) {
    const res = recordOutrunDefeat(deeds, RUNNER_ROSTER[i])
    assert.equal(res.firstDefeat, true)
    assert.equal(res.newlyCrowned, i === RUNNER_ROSTER.length - 1)
  }
  assert.equal(hasMidnightCrown(deeds), true)
  assert.equal(midnightPurseMult(deeds, 22), MIDNIGHT_CROWN_BONUS)
  assert.equal(midnightPurseMult(deeds, 12), 1, 'Crown bonus is night-only')
  const bl = outrunBlacklist(deeds)
  assert.equal(bl.defeated, 8)
  assert.equal(bl.crown, true)
  assert.equal(bl.bossAvailable, true)
  assert.equal(bl.bossDefeated, false)
  const bossRes = recordOutrunDefeat(deeds, MIDNIGHT_BOSS)
  assert.equal(bossRes.bossDefeated, true)
  assert.equal(outrunBlacklist(deeds).bossDefeated, true)
})

test('1b. OutrunLife: renders live +/-250m Gap Meter HUD, applies Midnight Crown to night races, and exposes Papers tab', () => {
  const stage = page()
  try {
    const pts = []
    const cum = []
    for (let i = 0; i <= 12; i++) { pts.push(0, -i * 100); cum.push(i * 100) }
    const edge = { a: 'n0', b: 'n1', kind: 1, flags: 0, len: 1200, pts, cum, name: 'M1', lanes: 2 }
    const root = document.createElement('div')
    const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n }
    const deeds = createDeeds(memStore())
    const actorsList = []
    const h = {
      root, el, chip: (a, b) => el('span', '', a + ' ' + b), button: (t, fn) => Object.assign(el('button', '', t), { onclick: fn }),
      FLEET: vehicles, hour: 22, build: factory[12], // S-class Ingwe X1
      car: { x: 0, y: 0, z: -20, h: 0, vx: 0, vz: -25, speed: 25, damage: 0 },
      city: { nodes: new Map(), has: () => true, roadAlong: (x, z) => ({ e: edge, s: Math.max(0, Math.min(1200, -z)), x: 0, z, h: 0, y: 0, d: Math.abs(x) }) },
      traffic: { n: 0, x: [], z: [] },
      actors: {
        list: actorsList,
        add(o) {
          const a = { ...o, car: { x: o.x, y: 0, z: o.z, h: 0, speed: 20, damage: 0 }, input: {}, mode: 'stand', gone: false, follow() {}, remove() { a.gone = true } }
          actorsList.push(a); return a
        },
      },
      wallet: { cash: 50000 }, deeds, pay() {}, charge() {}, showCallout() {}, playToneFX() {}, say() {}, goal() {},
      features: { get: () => null }, quiet: () => true, random: () => 0.1, F: { oneway: 1, tunnel: 4 }, TILE: 500,
    }
    const life = createOutrunLife(h)
    const entry = life.spawnRunner()
    assert.ok(entry)
    // Player in S-class (tier 4) gets matched against tier 3..4 runner via bench.js letterOf()
    assert.ok(entry.runner.tier >= 3, 'bench.js class matching selected high-tier runner: ' + entry.runner.tier)
    entry.a.car.x = 0; entry.a.car.z = -60
    assert.equal(life.heard('brights'), true)
    const hudEl = root.querySelector('#rw-outrun-hud')
    assert.ok(hudEl && !hudEl.hidden, 'Gap Meter HUD visible during duel')
    assert.match(hudEl.textContent, /±250 m/)
    assert.match(hudEl.textContent, /📻/)

    // Unlock Midnight Crown and verify ending() adds +15% to night race purse
    for (const r of RUNNER_ROSTER) recordOutrunDefeat(deeds, r)
    assert.equal(life.crown, true)
    const job = { pay: 10000, race: true, rows: [] }
    life.ending({ job, won: true })
    assert.equal(job.pay, 11500)
    assert.ok(job.rows.some(([k]) => k === 'Midnight Crown'))

    // Papers Outrun Blacklist tab renders cleanly with all 8 runners & Boss
    const [tab] = life.papers()
    assert.equal(tab.tab, 'Outrun')
    const txt = tab.body().map((n) => n.textContent).join(' ')
    for (const r of RUNNER_ROSTER) assert.ok(txt.includes(r.name), r.name)
    assert.ok(txt.includes(MIDNIGHT_BOSS.name))
    life.dispose()
  } finally {
    stage.leave()
  }
})

// =================================================================================================
// 2. DRAG STRIP CLASS BRACKETS, PRE-STAGE BURNOUT, SIDE BETS & STRIP KING
// =================================================================================================
test('2. Drag Strip: Class D-S brackets, 1/8-1/4-1/2 formats, Pre-Stage Burnout widening, Side Bets & Strip King', () => {
  // Distance formats & site availability
  assert.equal(DISTANCE_LIST.length, 3)
  assert.ok(DISTANCES.eighth.length < DISTANCES.quarter.length && DISTANCES.quarter.length < DISTANCES.half.length)
  assert.deepEqual(distancesForSite('simmonds').map((d) => d.id), ['eighth', 'quarter'])
  assert.deepEqual(distancesForSite('orient').map((d) => d.id), ['eighth', 'quarter', 'half'])

  // Class brackets D..S: every build valid and matches its exact bench.js class letter
  for (const k of ['D', 'C', 'B', 'A', 'S']) {
    const b = classBracket(k, 'quarter')
    assert.equal(b.klass, k)
    assert.equal(b.others.length, 2)
    for (const r of [b.first, ...b.others]) {
      const full = whole({ ...stock, ...r.car })
      assert.ok(valid(full), `${k} ${r.id} valid`)
      assert.equal(letterOf(full), k, `${k} ${r.id} exact bench class`)
    }
    assert.ok(classPurse(k, 0, 'half') > classPurse(k, 0, 'quarter'))
    assert.ok(classPurse(k, 0, 'quarter') > classPurse(k, 0, 'eighth'))
  }

  // Pre-Stage Burnout Box warms tyres 0 -> 100% and visibly widens the launch green window
  const run = createRun({ length: DISTANCES.quarter.length, wet: 0 })
  const baseWidth = run.window[1] - run.window[0]
  assert.equal(run.tyreHeat, 0)
  for (let i = 0; i < 30; i++) run.burnout(0.1, true)
  assert.equal(run.tyreHeat, 1)
  assert.equal(run.burnoutReady, true)
  const hotWidth = run.window[1] - run.window[0]
  assert.ok(hotWidth > baseWidth + BURNOUT_WIDEN * 1.8, `window widened: ${baseWidth.toFixed(3)} -> ${hotWidth.toFixed(3)}`)

  // Strip King perk: wider shift window + faster boost spool
  const kingRun = createRun({ stripKing: true })
  assert.ok(kingRun.shiftWindow[0] < SHIFT[0], 'Strip King widens perfect-shift window')
  assert.ok(kingRun.boostSpool > 1.2, 'Strip King boosts spool rate')
  kingRun.step(1 / 60, { green: 0.1, s: 0, speed: 0, gas: 1, hand: false })
  assert.equal(kingRun.up(SHIFT[0] - 0.02, 1), 'perfect', 'Strip King scores perfect shift inside widened zone')

  // Side bets odds & settlement + persistence inside DRAG_KEY
  const [oddsFast, oddsSlow] = sideBetOdds(9.8, 10.6)
  assert.ok(oddsFast < oddsSlow && oddsFast >= 1.35 && oddsSlow <= 3.5)
  const winBet = resolveSideBet({ pickId: 'a', stake: 1000, odds: oddsSlow, winnerId: 'a' })
  assert.equal(winBet.won, true)
  assert.ok(winBet.payout > 1000 && winBet.profit === winBet.payout - 1000)
  const loseBet = resolveSideBet({ pickId: 'b', stake: 1000, odds: oddsFast, winnerId: 'a' })
  assert.equal(loseBet.won, false)
  assert.equal(loseBet.profit, -1000)

  const db = memStore()
  const drags = createDrags(db)
  assert.equal(drags.stripKing, false)
  for (const k of ['D', 'C', 'B', 'A', 'S']) drags.wonClass(k)
  assert.equal(drags.stripKing, true)
  assert.equal(drags.perk.id, STRIP_KING_PERK.id)
  drags.recordSideBet(winBet)
  drags.ranFormat('eighth', 1, { time: 6.42, half: 4.1, kmh: 162, react: 0.19 }, true)
  const reload = createDrags(db)
  assert.equal(reload.stripKing, true)
  assert.equal(reload.classWins('S'), 1)
  assert.equal(reload.sideBets.won, 1)
  assert.equal(reload.bestFormat('eighth', 1).time, 6.42)
})

test('2b. DragStrip world glue: enters Class Bracket at 1/8 mile and settles Semi-Final Side Bet', () => {
  const FRIDAY = new Date(2026, 5, 12, 12)
  const w = streetWorld({ seed: 3, at: simmondsPos(-14, 0), hour: 19.6, date: FRIDAY, car: 0, parts: {}, cars: 20, cash: 8000 })
  Object.assign(w.car, { vx: 0, vz: 0, speed: 0 })
  w.me.hands = () => {
    const q = w.drags.race
    if (!q || q.me.state === 'over') return { brake: w.car.speed > 1.5 ? 1 : 0, hand: w.car.speed <= 1.5 }
    if (q.phase !== 'tree' || q.green < 0.15) return { hand: true, gas: 0.62 }
    return { gas: 1, boost: true }
  }
  assert.equal(w.drags.enter({ mode: 'class', klass: 'D', distance: 'eighth' }), null)
  assert.equal(w.drags.night.mode, 'class')
  assert.equal(w.drags.night.klass, 'D')
  assert.equal(w.drags.night.distance.id, 'eighth')
  assert.equal(w.drags.race.length, DISTANCES.eighth.length)
  // Place a cash side bet on the other semi-final winner!
  const semi = w.drags.night.otherSemi
  assert.ok(semi && semi.contenders.length === 2 && semi.odds.length === 2)
  const cashBefore = w.wallet.cash
  const bet = w.drags.placeSideBet(semi.winner.p.id, SIDE_BET_STAKES[0])
  assert.ok(bet && bet.won)
  assert.equal(w.wallet.cash, cashBefore + bet.profit)
  assert.equal(w.drags.drags.sideBets.won, 1)
  w.drags.dispose()
})

// =================================================================================================
// 3. SPIN SHOW COMPETITIONS, CROWD CALL-OUTS, TYRE WEAR & LAUNCH CONTROL GAUGE
// =================================================================================================
test('3. Spin Show: 6 Pitch Records, Tier 2+ Crowd Call-Outs, Rear Tyre Wear & Head-to-Head AI Spin-Off', () => {
  assert.equal(SPIN_PITCHES.length, 6)
  for (const p of SPIN_PITCHES) {
    assert.ok(p.king && p.king.name && p.king.target >= 300)
    assert.equal(p.par.length, 4)
  }
  assert.ok(CALLOUT_CHALLENGES.length >= 3)

  // Tier 2+ timed Crowd Call-Out Challenge + rear tyre wear events
  let seq = 0
  const show = createSpinShow({ random: () => (seq++ % 4) / 4 })
  const car = { x: 0, z: 0, speed: 7, yawRate: 2.3, slip: 0.75, handbrake: true, vehicle: 17, atPitch: SPIN_PITCHES[0] }
  const evs = []
  for (let i = 0; i < 95; i++) {
    evs.push(...show.frame(0.2, car))
    if (show.state.callout?.kind === 'flame') evs.push(...show.poke('revpop', car))
    if (show.state.callout?.kind === 'dance') evs.push(...show.poke('car-dance', car))
    if (show.state.callout?.kind === 'flick') car.yawRate = -car.yawRate
  }
  assert.ok(evs.some((e) => e.type === 'callout-start'), 'Crowd Call-Out triggered at Tier 2+')
  assert.ok(evs.some((e) => e.type === 'callout-done'), 'Crowd Call-Out completed and awarded bonus')
  assert.ok(evs.some((e) => e.type === 'tyre-wear'), 'Rear tyre wear event emitted during extended donuts')
  assert.ok(show.state.tyreWear > 0.3)

  // Pitch Records & Spin King progression across all 6 pitches
  const deeds = createDeeds(memStore())
  assert.equal(isSpinKingAll(deeds), false)
  for (const p of SPIN_PITCHES) {
    const r = recordPitchScore(deeds, p.id, p.king.target + 25)
    assert.equal(r.isRecord, true)
    assert.equal(r.newlyCrowned, true)
  }
  assert.equal(isSpinKingAll(deeds), true)
  assert.ok(pitchRecords(deeds).every((r) => r.crowned && r.best > r.king.target))

  // Head-to-Head AI Spin-Off alternating 30s turns judged on Angle, Smoke & Variety
  const spinoff = createSpinOff({ pitch: SPIN_PITCHES[0], stake: 2000, turnSec: SPINOFF_TURN, random: () => 0.4 })
  assert.equal(spinoff.state.phase, 'player')
  const spinEvs = []
  const spinCtx = { speed: 7, yawRate: 2.5, slip: 0.85, handbrake: true, vehicle: 17, spinning: { active: true, intensity: 1.5 } }
  for (let i = 0; i < 160; i++) {
    if (i === 10) spinoff.poke('revpop')
    if (i === 20) spinoff.poke('car-dance')
    if (i === 30) spinoff.poke('hoot')
    if (i === 40) spinCtx.yawRate = -2.5
    spinEvs.push(...spinoff.frame(0.2, spinCtx))
  }
  assert.ok(spinEvs.some((e) => e.type === 'turn-start' && e.who === 'player'))
  assert.ok(spinEvs.some((e) => e.type === 'turn-start' && e.who === 'rival'))
  // Fast-forward or step through rival 30s turn
  while (!spinoff.state.done) spinEvs.push(...spinoff.frame(0.2, spinCtx))
  const done = spinEvs.find((e) => e.type === 'spinoff-done')
  assert.ok(done && done.breakdown.player.angle > 0 && done.breakdown.player.smoke > 0 && done.breakdown.player.variety > 0)
  assert.ok(done.breakdown.rival.total > 0)
  assert.equal(done.won, true, `active spinner (${done.playerScore}) beats rival (${done.rivalScore})`)
  assert.equal(done.cash, 4000)

  // SpinShowLife rear tyre wear hook + Spin-Off integration
  const tyreNotified = [], paid = []
  const h = {
    car: { x: 0, z: 0, h: 0, speed: 6, w: 2.3, slip: 0.8, handbrake: true, rpm: 0.8 },
    build: { vehicle: 17, glow: 2 },
    wear: { parts: { wheels: [0, 0, 0, 0] } },
    onTyreWear: (info) => tyreNotified.push(info),
    city: { inBuilding: () => false, inWater: () => false },
    proj: { world: (lat, lon) => [lon * 100, lat * 100] },
    random: () => 0.4, money: (n) => 'R' + n, say() {}, showCallout() {}, cue() {}, goal() {},
    pay: (n, l) => paid.push([n, l]), charge: () => true,
    deeds: createDeeds(memStore()), walkers: { people: [], scare() {} }, features: { get: () => null }, chase: { heat: 0 },
  }
  const life = createSpinShowLife(h)
  for (let i = 0; i < 40; i++) life.frame(0.2)
  assert.ok(tyreNotified.length > 0, 'h.onTyreWear notified')
  assert.ok(h.wear.parts.wheels[2] > 0 && h.wear.parts.wheels[3] > 0, 'rear wheel wear applied')
  assert.ok(life.startSpinOff('soweto-vilakazi', { stake: 1500, turnSec: 2 }))
  assert.ok(life.spinoff && life.spinoff.phase === 'player')
  for (let i = 0; i < 30 && life.spinoff; i++) life.frame(0.2)
  assert.equal(life.spinoff, null)
  life.dispose()
})

test('3b. StuntDrive: freeroam Launch Control Rev Gauge state & UI helper', () => {
  const stage = page()
  try {
    const s = createStuntDrive()
    const root = document.createElement('div')
    const ui = createLaunchGaugeUI({ root })
    const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, speed: 0, steer: 0, slide: 0, slip: 0, rpm: 0.2, air: false }
    ui.update(s.launchGauge)
    assert.equal(ui.node.hidden, true)

    let out = null
    for (let i = 0; i < 40; i++) {
      out = s.step(0.05, car, { gas: 1, brake: 1, dir: 0 }, { vehicle: 17, allowed: true })
      ui.update(out.launchGauge)
      if (out.launchGauge.inZone) break
    }
    assert.equal(out.launchGauge.visible, true)
    assert.equal(out.launchGauge.status, 'perfect')
    assert.ok(out.launchGauge.rpm >= LAUNCH_ZONE[0] && out.launchGauge.rpm <= LAUNCH_ZONE[1])
    assert.equal(ui.node.hidden, false)
    assert.equal(ui.node.dataset.status, 'perfect')
    assert.match(ui.node.textContent, /GREEN ZONE/)

    const launched = s.step(0.05, car, { gas: 1, brake: 0, dir: 0 }, { vehicle: 17, allowed: true })
    ui.update(launched.launchGauge)
    assert.equal(launched.launchGauge.status, 'launched')
    ui.dispose()
  } finally {
    stage.leave()
  }
})

// =================================================================================================
// 4. STREET LADDER ENDGAME, CREW TURF MEETS, 3 NEW CUPS, PIT STOP, GLASS METER & COUNTER-RAISE
// =================================================================================================
test('4. Ladder: #1 Title Defence Gauntlet, upgraded Captain rematches, High-Stakes Pink Slips & Crew Turf Meets', () => {
  let today = 10
  const db = memStore()
  const l = createLadder(db, { day: () => today })

  // Climb all the way to Rank #1
  while (l.rank > 1) {
    if (l.wall) l.duel(l.wall.id, true, { kind: 'captain' })
    else l.raced({ met: l.list().filter((e) => e.rank < l.rank).map((e) => ({ id: e.id, beaten: true })) })
  }
  assert.equal(l.rank, 1)
  assert.equal(l.defenceDue(today), true)

  // Defence #1: upgraded Captain rematch
  const ch1 = l.challenger({ town: true })
  assert.ok(ch1 && ch1.isCaptainRematch)
  assert.equal(ch1.rival.build.stage, 3)
  assert.equal(ch1.rival.build.turbo, 2)
  assert.ok(valid(rematchBuildOf(ch1.person, true)))
  const def1 = l.defend(ch1.id, true)
  assert.equal(def1.defended, true)
  assert.equal(def1.count, 1)
  assert.equal(def1.streak, 1)
  assert.equal(l.defenceDue(today + 10), false)
  assert.equal(l.defenceDue(today + DEFENCE_DAYS), true)

  // Defence #2: outside monthly Gauntlet Challenger
  today += DEFENCE_DAYS
  const ch2 = l.challenger({ town: true })
  assert.ok(ch2 && !ch2.isCaptainRematch)
  assert.ok(GAUNTLET_CHALLENGERS.some((g) => g.id === ch2.id))
  for (const g of GAUNTLET_CHALLENGERS) assert.ok(valid(whole({ ...stock, ...g.car })), g.id)
  const def2 = l.defend(ch2.id, true)
  assert.equal(def2.count, 2)
  assert.equal(def2.streak, 2)

  // High-Stakes Pink Slips past R250k unlock once Rank <= 3 + 3-win street streak
  assert.ok(l.rank <= HIGH_SLIP_RANK)
  // Beat Ayesha (vehicle 20, R1,650,000) 3 times in a row in street duels
  for (let i = 0; i < 3; i++) l.duel('ayesha', true, { kind: 'street' })
  assert.equal(l.highSlipReady, true)
  const slip = l.slip('ayesha')
  assert.ok(slip && slip.highStakes === true && slip.vehicle === 20 && slip.stake >= 75000)

  // Crew Relay / Turf Meets for all 5 ladder crews
  assert.equal(CREW_MEETS.length, 5)
  assert.equal(Object.keys(CREW_PERKS).length, 5)
  const meet = l.crewMeet('kasi-torque')
  assert.ok(meet && meet.field.length >= 2)
  assert.equal(l.crewPerk('torque-respect'), false)
  const t1 = l.recordTurfMeet('kasi-torque', true)
  assert.equal(t1.respect, 50)
  assert.equal(t1.perkUnlocked, false)
  const t2 = l.recordTurfMeet('kasi-torque', true)
  assert.equal(t2.respect, 100)
  assert.equal(t2.perkUnlocked, true)
  assert.equal(t2.newlyUnlocked, true)
  assert.equal(l.crewPerk('torque-respect'), true)

  // Persistence round-trip inside LADDER_KEY
  const reload = createLadder(db)
  assert.equal(reload.defences.count, 2)
  assert.equal(reload.crewPerk('torque-respect'), true)
})

test('4b. Cups, CupDay & RaceDay: 3 Specialty Cups, Workshop Pit Stop Repair, Glass Shake Meter & Wager Counter-Raise', async () => {
  // 3 new specialty cups preserve CUPS (5) untouched while ALL_CUPS has 8
  assert.equal(CUPS.length, 5)
  assert.equal(SPECIAL_CUPS.length, 3)
  assert.equal(ALL_CUPS.length, 8)
  assert.deepEqual(SPECIAL_CUPS.map((c) => c.id), ['spin-cup', 'drag-series', 'bakkie-rally'])
  for (const c of SPECIAL_CUPS) {
    assert.equal(cupOf(c.id).id, c.id)
    const field = drawField(c, 42, 0.5)
    assert.equal(field.length, c.rivals)
    for (const r of field) assert.ok(valid(r.build), c.id)
  }
  assert.equal(canEnterCup({ ...stock, vehicle: 3 }, cupOf('bakkie-rally')), true)
  assert.equal(canEnterCup({ ...stock, vehicle: 1 }, cupOf('bakkie-rally')), false, 'hatchback cannot enter Bakkie Rally')

  // Full specialty cup completion awards trophy & perk cleanly
  const cups = createCups(memStore())
  assert.ok(cups.enter('bakkie-rally', { season: 0, seed: 9, vehicle: 3 }))
  for (let i = 0; i < 4; i++) cups.result('bakkie-rally', { order: ['me', 0, 1, 2, 3], clean: ['me'] })
  assert.equal(cups.perk('bakkie-rally'), true)

  // Glass Fragility / Shake Meter & Counter-Raise pure rules
  const g0 = glassState(0, { jolt: 0, speed: 20 })
  assert.equal(g0.panes, GLASS_PANES)
  assert.equal(g0.status, 'intact')
  const gShake = glassState(0.05, { jolt: 0.6, speed: 35 })
  assert.equal(gShake.status, 'rattling')
  assert.ok(gShake.warning.includes('RATTLING'))
  const gBad = glassState(0.26, { jolt: 0.2, speed: 25 })
  assert.equal(gBad.status, 'shattering')
  assert.ok(gBad.panes < 4)

  const cr1 = counterRaise(2500, 20000, { difficulty: 'pro', level: 1 })
  assert.equal(cr1.canRaise, true)
  assert.equal(cr1.stake, 3800)
  assert.ok(cr1.back > wagerPay(3800, 'pro'), 'Counter-raise grants odds bonus')
  assert.ok(cr1.rivalLine.length > 10)

  // Full fake-DOM integration via racehost: Pit Stop repair, Glass Meter, Counter-Raise & Clean Daredevil purse bonus
  const stage = page()
  try {
    const t = roam({ cash: 25000, vehicle: 3 })
    // Specialty cups appear on Cup board
    t.h.races.cupday.board()
    assert.match(t.text, /Kasi Spin Cup.*Gauteng Drag Series.*Highveld Bakkie Rally/)

    // Workshop Pit Stop Repair restores 100% damage even when back-street fix already used
    t.h.car.damage = 0.6
    t.h.others.workshop.patched = true
    t.h.races.cupday.page('bakkie-rally')
    const pCost = pitStopCost(0.6)
    assert.ok(pCost >= 1000)
    const cashBefore = t.h.wallet.cash
    await t.press('P')
    assert.equal(t.h.car.damage, 0)
    assert.equal(t.h.wallet.cash, cashBefore - pCost)
    assert.equal(t.h.others.workshop.patched, false)

    // Wager Counter-Raise on start panel
    t.h.races.open(sprints[0], { city: true })
    await t.settle()
    await t.press('0')
    await t.press('raise')
    const cashBeforeWager = t.h.wallet.cash
    await t.press('R')
    assert.ok(t.h.wallet.cash < cashBeforeWager - 500, 'Counter-raised wager deducted higher stake')
    t.drive({ me: 80, rivals: [110] })
    assert.ok(t.h.wallet.cash > cashBeforeWager, 'Counter-raised wager won big')
    t.wait()

    // Loaded run visual Glass Fragility / Shake Meter
    t.h.races.open(sprints[4], { city: true })
    await t.settle()
    await t.press('8')
    await t.press('R')
    t.drive({ until: 500 })
    t.h.car.damage = 0.2
    t.drive({ until: 700 })
    assert.ok(t.h.job.glassState && t.h.job.glassState.cracks >= 2)
    const live = t.h.hud.goal.querySelector('#rc-live')
    assert.match(live.textContent, /Glass \d+% [▮▯]+/)
    t.drive()
    t.wait()

    // Clean Daredevil race purse bonus via heard('close-pass' / 'thread')
    t.h.races.open(sprints[0], { city: true })
    await t.settle()
    await t.press('R')
    const baseWin = t.h.job.pay
    for (let i = 0; i < 4; i++) t.h.races.heard('close-pass', { streak: i + 1 })
    t.h.races.heard('thread', { streak: 5 })
    const job = t.drive()
    assert.ok(job.pay > baseWin, `Clean Daredevil raised purse ${baseWin} -> ${job.pay}`)
    assert.ok(job.rows.some(([k]) => /Thread Artist|Clean Daredevil|Jozi Ghost/.test(k)))
  } finally {
    stage.leave()
  }
})

// =================================================================================================
// 5. TAKEDOWN VARIANTS, CLOSE-CALL SYNERGY, ZONES CLASS PAR + GHOST & RECORDROOM TABS
// =================================================================================================
test('5. Takedowns: 4 technique variants, multipliers & milestones persisted safely', () => {
  assert.deepEqual(Object.keys(VARIANTS).sort(), ['rhino-topple', 'roadblock-shunt', 'traffic-check', 'wall-slam'])
  assert.equal(classifyTakedown({ wallHit: true }), 'wall-slam')
  assert.equal(classifyTakedown({ trafficHit: true }), 'traffic-check')
  assert.equal(classifyTakedown({ roadblock: true }), 'roadblock-shunt')
  assert.equal(classifyTakedown({ kind: 'rhino', heavyImpact: true }), 'rhino-topple')
  assert.equal(classifyTakedown({ kind: 'patrol' }), null)

  const db = memStore()
  const td = createTakedowns(db)
  const baseBounty = bountyFor('patrol', 2, 1)
  const slamBounty = bountyFor('patrol', 2, 1, 'wall-slam')
  assert.equal(slamBounty, Math.round(baseBounty * VARIANTS['wall-slam'].cashMult))

  const allEvs = []
  for (let i = 0; i < 3; i++) allEvs.push(...td.wrecked({ kind: 'patrol', byPlayer: true, stars: 2, wallHit: true }))
  const first = allEvs[0]
  assert.equal(first.variant, 'wall-slam')
  assert.equal(first.variantName, 'Wall-Slam')
  assert.equal(first.hustleMult, VARIANTS['wall-slam'].hustleMult)
  assert.equal(first.repMult, VARIANTS['wall-slam'].repMult)
  assert.ok(allEvs.some((e) => e.type === 'takedown-milestone' && e.id === 'wall-slam-3'), 'Wall-Slam milestone fired')

  const rhinoEvs = td.wrecked({ kind: 'rhino', byPlayer: true, stars: 5, heavyImpact: true })
  assert.equal(rhinoEvs[0].variant, 'rhino-topple')
  assert.equal(rhinoEvs[0].big, true)
  assert.ok(TAKEDOWN_MILESTONES.length >= 6)

  const reload = createTakedowns(db)
  assert.equal(reload.state.variants['wall-slam'], 3)
  assert.equal(reload.state.variants['rhino-topple'], 1)
  assert.ok(reload.state.milestones.includes('wall-slam-3'))
})

test('5b. CloseCalls Clean Daredevil synergy & Zones class-relative par + best-ghost tracking', () => {
  // CloseCalls Clean Daredevil tiers & crash penalty
  assert.equal(DAREDEVIL_TIERS.length, 3)
  assert.equal(daredevilBonus({ count: 3 }).name, 'Clean Daredevil')
  assert.equal(daredevilBonus({ count: 3 }).bonus, 0.08)
  assert.equal(daredevilBonus({ count: 4, threads: 2 }).name, 'Thread Artist')
  assert.equal(daredevilBonus({ count: 4, threads: 2, crashes: 1 }).bonus, 0.075, 'single crash halves bonus')
  assert.equal(daredevilBonus({ count: 10, crashes: 2 }).bonus, 0, '2+ crashes void Clean Daredevil')

  const cc = createCloseCalls()
  cc.beginRace()
  const me = { x: 0, z: 0, h: 0, vx: 0, vz: -32, hw: 0.9, hl: 2.2 }
  const left = { id: 1, x: -2.4, z: -40, h: 0, vx: 0, vz: -14, hw: 0.9, hl: 2.2 }
  const right = { id: 2, x: 2.4, z: -40, h: 0, vx: 0, vz: -14, hw: 0.9, hl: 2.2 }
  for (let t = 0; t < 4; t += 1 / 60) {
    for (const c of [me, left, right]) c.z += c.vz / 60
    cc.frame(me, [left, right], 1 / 60)
  }
  const dd = cc.endRace()
  assert.ok(dd.bonus >= 0.08, 'real threading & passes unlocked Clean Daredevil: ' + JSON.stringify(dd))

  // Zones class-relative par & best-ghost tracking
  const parSpeed = [100, 135, 170]
  const parD = parForClass(parSpeed, 'speed', 'D')
  const parS = parForClass(parSpeed, 'speed', 'S')
  assert.ok(parD[2] < parSpeed[2] && parS[2] > parSpeed[2], `D=${parD} vs S=${parS}`)
  assert.ok(CLASS_PAR_SCALE.speed.D < 1 && CLASS_PAR_SCALE.speed.S > 1)
  assert.equal(starsForClass(150, parSpeed, 'speed', 'D'), 3)
  assert.equal(starsForClass(150, parSpeed, 'speed', 'S'), 1)

  const path = []
  for (let i = 0; i <= 50; i++) path.push(0, -6 * i)
  const data = { zones: [{ id: 'sp1', kind: 'speed', name: 'Test Speed', area: 'Jozi', metres: 300, par: parSpeed, path }] }
  const db = memStore()
  const zones = createZones(data, db)
  const runZone = (speed, klass) => {
    const out = []
    for (let s = -10; s <= 310; s += speed * 0.05) {
      out.push(...zones.frame(0.05, { x: 0, z: -s, heading: 0, speed, klass }))
    }
    return out
  }
  const r1 = runZone(35, 'D')
  const done1 = r1.find((n) => n.type === 'zone-done')
  assert.equal(done1.klass, 'D')
  assert.ok(done1.classStars >= 2)
  assert.ok(zones.ghost('sp1')?.samples.length >= 4, 'best ghost recorded')
  const sampleMid = zones.ghostAt('sp1', 2.0)
  assert.ok(sampleMid && sampleMid.s > 30)

  // Second faster run beats saved ghost and reports live ghost delta
  let sawLiveGhost = false
  const out2 = []
  for (let s = -10; s <= 310; s += 45 * 0.05) {
    out2.push(...zones.frame(0.05, { x: 0, z: -s, heading: 0, speed: 45, klass: 'S' }))
    if (zones.state.active?.ghost) sawLiveGhost = true
  }
  assert.equal(sawLiveGhost, true, 'live ghost telemetry exposed during run')
  const done2 = out2.find((n) => n.type === 'zone-done')
  assert.equal(done2.beatGhost, true)
  const reload = createZones(data, db)
  assert.ok(reload.ghost('sp1') && reload.classBest('sp1', 'D') && reload.classBest('sp1', 'S'))
})

test('5c. Recordroom renders Outrun Blacklist, Spin King Pitch Records & Specialty Cups tabs cleanly', () => {
  const stage = page()
  try {
    const deeds = createDeeds(memStore())
    recordOutrunDefeat(deeds, RUNNER_ROSTER[0])
    recordPitchScore(deeds, SPIN_PITCHES[0].id, 350)
    const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n }
    const money = (n) => 'R' + n
    const carName = (i) => vehicles[i]?.name ?? 'Car'
    const room = createRecordroom({
      book: createRacebook(memStore()),
      cups: createCups(memStore()),
      outrun: () => outrunBlacklist(deeds),
      spin: () => pitchRecords(deeds),
      view: createRaceView({ el, money, carName }),
      money, carName,
      courses: () => sprints,
    })
    const outNode = room.node('outrun')
    assert.match(outNode.textContent, /Outrun Blacklist/)
    assert.match(outNode.textContent, /1 of 8 beaten/)
    assert.doesNotMatch(outNode.textContent, /undefined|NaN|null|\[object/)

    const spinNode = room.node('spin')
    assert.match(spinNode.textContent, /Spin King pitch records/)
    assert.match(spinNode.textContent, /1 of 6 crowns/)
    assert.doesNotMatch(spinNode.textContent, /undefined|NaN|null|\[object/)

    const cupNode = room.node('cups')
    assert.match(cupNode.textContent, /Kasi Spin Cup/)
    assert.match(cupNode.textContent, /Gauteng Drag Series/)
    assert.match(cupNode.textContent, /Highveld Bakkie Rally/)
  } finally {
    stage.leave()
  }
})
