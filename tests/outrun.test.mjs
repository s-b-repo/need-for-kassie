import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createOutrun,
  pickRunner,
  stakeForOutrun,
  RUNNER_ROSTER,
  WIN_GAP,
  WIN_HOLD,
  HEAT_BONUS,
  CHAIN_WINDOW,
} from '../public/outrun.js'
import { createOutrunLife } from '../public/outrunlife.js'

test('roster builds use valid drivable vehicles and stake scaling respects player cash', () => {
  assert.equal(RUNNER_ROSTER.length, 8)
  for (const r of RUNNER_ROSTER) {
    assert.ok(r.build.vehicle >= 0 && r.build.vehicle <= 21)
    assert.ok(r.build.vehicle < 5 || r.build.vehicle > 8, 'runner must not drive a KSS vehicle')
  }
  assert.ok(pickRunner(2, () => 0.1).tier >= 1)
  assert.equal(stakeForOutrun(1, 0, 10000), 2200)
  assert.equal(stakeForOutrun(1, 1, 10000), 3300) // 1.5x streak
  assert.equal(stakeForOutrun(4, 0, 500), 400) // accessible even when low on cash
})

test('outrun swaps leader cleanly on overtake, applies HEAT OUTRUN +75%, and wins at 250m', () => {
  const duel = createOutrun({ stake: 2000, streak: 0, initialLeader: 'rival' })
  assert.equal(duel.state, 'run')
  assert.equal(duel.leader, 'rival')

  // Player overtakes rival heading north (h = 0, smaller z is further north)
  const swapEv = duel.step(0.1, {
    player: { x: 0, z: -20, h: 0, speed: 35 },
    rival: { x: 0, z: -5, h: 0, speed: 28 },
    heat: 0,
  })
  assert.ok(swapEv.some((e) => e.type === 'lead-change' && e.leader === 'player'))
  assert.equal(duel.leader, 'player')
  assert.ok(duel.gap > 0)

  // KSS arrives mid-duel -> +75% HEAT OUTRUN bonus
  const heatEv = duel.step(0.1, {
    player: { x: 0, z: -120, h: 0, speed: 40 },
    rival: { x: 0, z: -10, h: 0, speed: 30 },
    heat: 1.5,
  })
  assert.ok(heatEv.some((e) => e.type === 'heat-upgrade'))
  assert.equal(duel.heatBonus, true)
  assert.equal(duel.pot, Math.round(2000 * HEAT_BONUS))

  // Pull 260m clear and hold for WIN_HOLD
  let wonEv = null
  for (let i = 0; i < 12; i++) {
    const evs = duel.step(0.1, {
      player: { x: 0, z: -(WIN_GAP + 20), h: 0, speed: 45 },
      rival: { x: 0, z: 0, h: 0, speed: 30 },
      heat: 2,
    })
    const w = evs.find((e) => e.type === 'won')
    if (w) { wonEv = w; break }
  }
  assert.ok(wonEv, 'expected outrun win after holding WIN_GAP')
  assert.equal(duel.state, 'won')
  assert.equal(wonEv.cash, 3500)
  assert.equal(duel.chainLeft, CHAIN_WINDOW)

  // Chain window expires cleanly
  const exp = duel.step(CHAIN_WINDOW + 0.5)
  assert.ok(exp.some((e) => e.type === 'chain-expired'))
  assert.equal(duel.chainLeft, 0)
})

test('outrun loses when rival gaps player, player wrecks, or gets busted', () => {
  const d1 = createOutrun({ stake: 1200, initialLeader: 'rival' })
  let lost = null
  for (let i = 0; i < 12; i++) {
    const evs = d1.step(0.1, {
      player: { x: 0, z: 0, h: 0, speed: 20 },
      rival: { x: 0, z: -(WIN_GAP + 15), h: 0, speed: 40 },
    })
    const l = evs.find((e) => e.type === 'lost')
    if (l) { lost = l; break }
  }
  assert.ok(lost && lost.reason === 'dropped')
  assert.ok(WIN_HOLD > 0)

  const d2 = createOutrun({ stake: 1200 })
  assert.equal(d2.step(0.1, { busted: true })[0].reason, 'busted')

  const d3 = createOutrun({ stake: 1200 })
  assert.equal(d3.step(0.1, { rivalWrecked: true })[0].type, 'won')
})

test('outrunlife plugin spawns runner, launches on brights, pays deeds, and supports Double-or-Nothing chain', () => {
  // Straight north road edge of length 1200m for mock city
  const pts = []
  const cum = []
  for (let i = 0; i <= 12; i++) { pts.push(0, -i * 100); cum.push(i * 100) }
  const edge = { a: 'n0', b: 'n1', kind: 1, flags: 0, len: 1200, pts, cum, name: 'M1 North', lanes: 2 }
  const actorsList = []
  const paid = []
  const deedAdds = []
  const deedTops = []
  const goals = []

  const h = {
    car: { x: 0, y: 0, z: -20, h: 0, vx: 0, vz: -22, speed: 22, damage: 0 },
    city: {
      nodes: new Map(),
      has: () => true,
      roadAlong: (x, z) => ({ e: edge, s: Math.max(0, Math.min(1200, -z)), x: 0, z, h: 0, y: 0, d: Math.abs(x) }),
    },
    traffic: { n: 0, x: [], z: [] },
    actors: {
      list: actorsList,
      add(o) {
        const a = {
          ...o,
          car: { x: o.x, y: o.y ?? 0, z: o.z, h: o.h ?? 0, vx: 0, vz: -(o.speed ?? 0), speed: o.speed ?? 0, damage: 0 },
          input: { gas: 0, brake: 0, dir: 0, hand: false, boost: false },
          mode: 'stand',
          driver: null,
          gone: false,
          follow(line, opts) { a.mode = 'line'; a.driver = { line, s: opts.s ?? 0 } },
          remove() { a.gone = true; const i = actorsList.indexOf(a); if (i >= 0) actorsList.splice(i, 1) },
        }
        actorsList.push(a)
        return a
      },
    },
    wallet: { cash: 15000 },
    pay: (n, why) => paid.push({ n, why }),
    charge: () => {},
    deeds: {
      add: (k, n) => deedAdds.push({ k, n }),
      top: (k, v) => deedTops.push({ k, v }),
    },
    guild: { progressGoal: () => {} },
    features: { get: () => null },
    quiet: () => true,
    random: () => 0.25,
    goal: (g) => goals.push(g),
    showCallout: () => {},
    playToneFX: () => {},
    say: () => {},
    F: { oneway: 1, tunnel: 4 },
    TILE: 500,
  }

  const life = createOutrunLife(h)
  assert.equal(life.runners.length, 0)

  // Spawn runner and bring within brights range
  assert.ok(life.spawnRunner())
  assert.equal(life.runners.length, 1)
  const runnerActor = life.runners[0].a
  runnerActor.car.x = 0
  runnerActor.car.z = -70 // 50m ahead of player at z = -20
  assert.equal(life.marks().length, 1)

  // Flash brights -> instant rolling-start Outrun!
  assert.equal(life.heard('brights'), true)
  assert.ok(life.active)
  assert.equal(life.active.state, 'run')

  // Player overtakes & pulls 270m clear
  h.car.z = -95 // 25m ahead -> flips leader to player
  life.frame(0.1)
  assert.equal(life.active.leader, 'player')
  assert.equal(runnerActor.mode, 'drive') // rival switched to dynamic chase mode!

  h.car.z = -360 // 290m ahead of rival
  for (let i = 0; i < 10 && life.active; i++) life.frame(0.1)
  assert.equal(life.active, null)
  assert.equal(paid.length, 1)
  assert.equal(life.streak, 1)
  assert.ok(life.chainLeft > 0)
  assert.ok(deedAdds.some((d) => d.k === 'outrun-won'))
  assert.ok(deedTops.some((d) => d.k === 'outrun-streak' && d.v === 1))

  // Flash brights during chain window -> Double-or-Nothing streak 1!
  assert.equal(life.heard('brights'), true)
  assert.ok(life.active)
  assert.equal(life.active.streak, 1)

  // Dispose cleans up actors and goal
  life.dispose()
  assert.equal(life.active, null)
  assert.equal(life.runners.length, 0)
  assert.equal(goals.at(-1), null)
})

test('outrunlife yields hoot to closer Street Ladder racer and blocks while ladder duel is active', () => {
  const pts = [0, 0, 0, -400, 0, -800]
  const cum = [0, 400, 800]
  const edge = { a: 'n0', b: 'n1', kind: 1, flags: 0, len: 800, pts, cum, name: 'M1', lanes: 2 }
  const actorsList = []
  let ladderDuel = false
  const h = {
    car: { x: 0, y: 0, z: -20, h: 0, vx: 0, vz: -20, speed: 20, damage: 0 },
    city: { nodes: new Map(), has: () => true, roadAlong: (x, z) => ({ e: edge, s: -z, x: 0, z, h: 0, y: 0, d: 0 }) },
    traffic: { n: 0, x: [], z: [] },
    actors: {
      list: actorsList,
      add(o) {
        const a = { ...o, car: { x: o.x, y: 0, z: o.z, h: 0, speed: 20, damage: 0 }, input: {}, mode: 'stand', gone: false, follow() {}, remove() { a.gone = true } }
        actorsList.push(a)
        return a
      },
    },
    features: { get: (k) => (k === 'streetracers' ? { get duel() { return ladderDuel } } : null) },
    quiet: () => true,
    random: () => 0.1,
    F: { oneway: 1, tunnel: 4 },
    TILE: 500,
  }

  const life = createOutrunLife(h)
  assert.ok(life.spawnRunner())
  life.runners[0].a.car.z = -70 // 50m away

  // Closer Ladder racer at 25m -> hoot yields to streetracers.js!
  actorsList.push({ id: 'racer:sbu-rival', gone: false, car: { x: 0, z: -45 } })
  assert.equal(life.heard('hoot'), false)
  assert.equal(life.active, null)

  // Active ladder duel blocks brights too
  ladderDuel = true
  assert.equal(life.heard('brights'), false)
  assert.equal(life.active, null)

  // Once ladder duel ends, brights launches immediately (brights belongs to Outrun)
  ladderDuel = false
  assert.equal(life.heard('brights'), true)
  assert.ok(life.active)
  life.dispose()
})
