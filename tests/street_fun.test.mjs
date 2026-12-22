import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createCashDrops,
  hootEffect,
  DROP_BASE_CASH,
  DROP_STREAK_STEP,
  DROP_STREAK_BONUS,
  DROP_LIFE,
} from '../public/streetFun.js'
import { createEmpire, BUSINESSES, TIER_INCOME_MULT, STAFF_ROLES } from '../public/empire.js'

const mem = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const richWallet = () => {
  let cash = 50_000_000
  return {
    get cash() { return cash },
    spend(n) { if (n > cash) return false; cash -= n; return true },
  }
}

test('cash drops spawn near road, escalate rewards, pay 3-drop hot streak, respect elevation and hold', () => {
  const drops = createCashDrops({ rng: () => 0.5 })
  const car = { x: 0, y: 10, z: 0, h: 0 }
  const findRoad = (x, z) => ({ x, z, y: 10 })

  // Hold suppresses spawning during races/story/bust.
  assert.deepEqual(drops.frame(20, car, { hold: true, findRoad }), [])
  assert.equal(drops.active, null)

  // Spawns automatically once timer elapses.
  const spawned = drops.frame(9, car, { findRoad })
  assert.equal(spawned[0]?.type, 'drop-spawn')
  assert.ok(drops.active)
  assert.equal(drops.active.cash, DROP_BASE_CASH)

  // Different bridge deck elevation does not collect.
  assert.deepEqual(drops.frame(0.1, { x: drops.active.x, y: 20, z: drops.active.z }, { findRoad }), [])
  assert.ok(drops.active)

  // Same elevation collects #1, #2, and #3 (hot streak!).
  const r1 = drops.frame(0.1, { x: drops.active.x, y: 10, z: drops.active.z }, { findRoad })
  assert.equal(r1[0].type, 'drop-hit')
  assert.equal(r1[0].cash, DROP_BASE_CASH)
  assert.equal(r1[0].isStreak, false)

  drops.spawnNow(car, findRoad)
  const r2 = drops.frame(0.1, { x: drops.active.x, y: 10, z: drops.active.z }, { findRoad })
  assert.equal(r2[0].cash, DROP_BASE_CASH + DROP_STREAK_STEP)
  assert.equal(r2[0].isStreak, false)

  drops.spawnNow(car, findRoad)
  const r3 = drops.frame(0.1, { x: drops.active.x, y: 10, z: drops.active.z }, { findRoad })
  assert.equal(r3[0].isStreak, true)
  assert.equal(r3[0].bonus, DROP_STREAK_BONUS)
  assert.equal(r3[0].total, r3[0].cash + DROP_STREAK_BONUS)

  // Expiry resets streak.
  drops.spawnNow(car, findRoad)
  const exp = drops.frame(DROP_LIFE + 1, car, { findRoad })
  assert.equal(exp[0].type, 'drop-expired')
  assert.equal(drops.streak, 0)
})

test('taxi hoot scatters traffic ahead on same deck and challenges nearby street racers', () => {
  const car = { x: 0, y: 0, z: 0, h: 0 } // heading north (-z)
  const traffic = {
    n: 3,
    state: [0, 0, 0],
    x: [1.5, -1.5, 0],
    y: [0, 8, 0],
    z: [-20, -20, 20], // ahead same deck, ahead bridge above, behind
    verge: [0, 0, 0],
    vergeSide: [0, 0, 0],
  }
  const roamers = [
    { kind: 'racer', x: 10, z: -25, speed: 15, challenged: false },
    { kind: 'racer', x: 120, z: -25, speed: 15, challenged: false },
    { kind: 'patrol', x: 5, z: -10, speed: 15, challenged: false },
  ]
  const res = hootEffect(car, traffic, roamers)
  assert.equal(res.cleared, 1)
  assert.equal(traffic.verge[0], 2.5)
  assert.equal(traffic.vergeSide[0], 1)
  assert.equal(traffic.verge[1], 0, 'ignore upper bridge deck')
  assert.equal(traffic.verge[2], 0, 'ignore car behind')
  assert.equal(res.challenged, 1)
  assert.equal(roamers[0].challenged, true)
  assert.ok(roamers[0].speed >= 28)
  assert.equal(roamers[1].challenged, false)
})

test('empire completeSupply does not double-count front drivers and resolveRaidLoss spares unrelated fronts', () => {
  const w = richWallet()
  const e = createEmpire(mem())
  assert.equal(e.buy('plates', w.spend).ok, true)
  assert.equal(e.buy('spaza', w.spend).ok, true)
  e.hire('plates', 'driver', w.spend)
  e.hire('plates', 'driver', w.spend)
  e.startSupply('plates')
  const done = e.completeSupply('plates')
  const biz = BUSINESSES.find((b) => b.id === 'plates')
  const baseBonus = biz.baseIncome * 3 * Math.pow(TIER_INCOME_MULT, 0)
  const spazaPerk = BUSINESSES.find((b) => b.id === 'spaza').perk?.supplyBonus ?? 0
  const expectedDriverBonus = Math.round(baseBonus * (1 + 2 * STAFF_ROLES.find((r) => r.id === 'driver').supplyBonus) * (1 + spazaPerk))
  assert.equal(done.bonus, expectedDriverBonus, 'front drivers apply once, not squared')

  // Load dirty cash across both fronts, raid plates, and confirm spaza dirty cash stays untouched.
  e.tick(600, { heat: 0, random: () => 0.99 })
  const spazaDirtyBefore = e.snapshot().fronts.find((f) => f.id === 'spaza').dirty
  assert.ok(spazaDirtyBefore > 0)
  let raid = null
  for (let i = 0; i < 20 && !raid; i++) {
    const evs = e.tick(15, { heat: 10, random: () => 0 })
    raid = evs.find((x) => x.type === 'raid') ?? null
  }
  assert.ok(raid)
  const platesBefore = e.snapshot().fronts.find((f) => f.id === raid.id).dirty
  const otherId = raid.id === 'plates' ? 'spaza' : 'plates'
  const otherBefore = e.snapshot().fronts.find((f) => f.id === otherId).dirty
  const loss = e.defendRaid(raid.id, { won: false })
  assert.equal(loss.ok, true)
  const otherAfter = e.snapshot().fronts.find((f) => f.id === otherId).dirty
  assert.ok(loss.lost <= Math.max(platesBefore, 0), 'raid loss does not pull from unrelated front when raided front has cash')
  assert.equal(otherAfter, otherBefore, 'unrelated front dirty stash untouched')
})

test('world.js wires streetFun, smoke plume, surge FOV, jammed heat, quick actions, and plates reset', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  assert.match(world, /createCashDrops/)
  assert.match(world, /hootEffect/)
  assert.match(world, /else if \(e\.code === 'Digit2'\) honkHoot\(\)/)
  assert.match(world, /wasHot = 0; hotPeak = 0/)
  assert.match(world, /\(car\.surge > 0 \? 9 : 0\)/)
  assert.match(world, /emitSmokePuff/)
  assert.match(world, /group\('Quick Action'/)
  assert.match(world, /JAM/)
})
