import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPIRE_KEY,
  BUSINESSES,
  BUSINESS_IDS,
  STAFF_ROLES,
  EVENTS,
  EVENT_IDS,
  ACHIEVEMENTS,
  ACHIEVEMENT_IDS,
  RANKS,
  MAX_TIER,
  TIER_INCOME_MULT,
  SUPPLY_BOOST_SEC,
  SUPPLY_BOOST_MULT,
  RAID_DEADLINE_SEC,
  COLLECT_FEE,
  BASE_LAUNDER_FEE,
  MIN_LAUNDER_FEE,
  upgradeCost,
  staffCost,
  rankForXp,
  createEmpire,
} from '../public/empire.js'
import { createAccounts, memoryStorage } from '../public/accounts.js'
import { createWallet } from '../public/career.js'

function makeStore(initial = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
}

function makeCash(start = 50_000_000) {
  let cash = start
  return {
    get cash() {
      return cash
    },
    spend(amount) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0 || amount > cash) return false
      cash -= Math.ceil(amount)
      return true
    },
    earn(amount) {
      if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return false
      cash += Math.floor(amount)
      return cash
    },
  }
}

test('catalogs define all 6 Gauteng fronts, 12 events, 12 achievements, and 5 ranks with fictional lore', () => {
  assert.deepEqual(BUSINESS_IDS, ['plates', 'spaza', 'chopshop', 'tavern', 'towfleet', 'vault'])
  assert.equal(BUSINESSES.length, 6)
  assert.deepEqual(
    BUSINESSES.map((b) => [b.name, b.cost, b.baseIncome, b.suburb, b.heat]),
    [
      ['Ghost Plates Workshop', 25_000, 120, 'Turffontein', 2],
      ['Spaza Supply Depot', 60_000, 260, 'Soweto', 1],
      ['Panel & Clone Yard', 180_000, 720, 'Wynberg', 3],
      ['Township Lounge Front', 420_000, 1_500, 'Alexandra', 2],
      ['Private Tow Fleet', 950_000, 3_400, 'Centurion', 2],
      ['Ledger Vault Office', 2_500_000, 9_000, 'Sandton', 4],
    ]
  )

  assert.deepEqual(EVENT_IDS, [
    'power-cut-surge',
    'heist-tip',
    'rival-hijack',
    'bribe-leak',
    'black-market-drop',
    'convoy-schedule',
    'double-payout',
    'sting-warning',
    'turf-tax',
    'duel-challenge',
    'clone-rush',
    'tax-audit',
  ])
  assert.equal(EVENTS.length, 12)
  assert.equal(ACHIEVEMENTS.length, 12)
  assert.deepEqual(ACHIEVEMENT_IDS, [
    'first-front',
    'empire-builder',
    'launderer',
    'raid-defender',
    'supply-runner',
    'million-clean',
    'ten-million-clean',
    'max-tier',
    'syndicate-boss',
    'zero-loss-streak',
    'full-staff',
    'gauteng-owner',
  ])
  assert.deepEqual(RANKS.map((r) => r.title), [
    'Street Hustler',
    'Corner Operator',
    'District Boss',
    'Jozi Kingpin',
    'Gauteng Syndicate',
  ])

  const allText = JSON.stringify({ BUSINESSES, STAFF_ROLES, EVENTS, ACHIEVEMENTS, RANKS })
  for (const banned of ['SAPS', 'JMPD', 'Hawks', 'Flying Squad', 'Metro Police', 'MTN', 'Vodacom']) {
    assert.ok(!allText.toLowerCase().includes(banned.toLowerCase()), `Forbidden word leaked: ${banned}`)
  }
})

test('buy, reject invalid/duplicate/broke purchases, and unlock first-front achievement', () => {
  const s = makeStore()
  const cash = makeCash(25_000)
  const e = createEmpire(s, { now: () => 1_700_000_000_000 })

  assert.equal(e.buy('unknown', cash.spend).ok, false)
  assert.equal(e.buy('plates', null).ok, false)
  assert.equal(e.buy('spaza', cash.spend).ok, false)
  assert.equal(cash.cash, 25_000)

  const res = e.buy('plates', cash.spend)
  assert.equal(res.ok, true)
  assert.equal(res.tier, 1)
  assert.equal(res.cost, 25_000)
  assert.equal(cash.cash, 0)
  assert.ok(res.achievements.some((a) => a.id === 'first-front'))
  assert.equal(e.vault, 10_000) // first-front one-time bonus into vault

  const dup = e.buy('plates', makeCash(1_000_000).spend)
  assert.equal(dup.ok, false)
  assert.equal(dup.reason, 'already-owned')
  assert.equal(e.vault, 10_000) // never paid twice
})

test('upgrades scale income by x1.65 per tier up to tier 5 and unlock max-tier achievement', () => {
  const e = createEmpire(makeStore())
  const cash = makeCash(10_000_000)

  assert.equal(e.upgrade('plates', cash.spend).ok, false)
  e.buy('plates', cash.spend)
  assert.equal(e.incomePerMin('plates'), 120)

  let expectedCost = upgradeCost('plates', 1)
  for (let t = 2; t <= MAX_TIER; t++) {
    const beforeCash = cash.cash
    const r = e.upgrade('plates', cash.spend)
    assert.equal(r.ok, true)
    assert.equal(r.tier, t)
    assert.equal(r.cost, expectedCost)
    assert.equal(beforeCash - cash.cash, expectedCost)
    const expectedIncome = Math.round(120 * Math.pow(TIER_INCOME_MULT, t - 1) * 100) / 100
    assert.equal(e.incomePerMin('plates'), expectedIncome)
    if (t < MAX_TIER) expectedCost = upgradeCost('plates', t)
  }

  const capped = e.upgrade('plates', cash.spend)
  assert.equal(capped.ok, false)
  assert.equal(capped.reason, 'max-tier')
  assert.ok(e.snapshot().unlockedAchievementIds.includes('max-tier'))
  assert.equal(upgradeCost('plates', 5), Infinity)
})

test('staff hiring enforces max caps per role, scales costs, boosts yield/perks, and unlocks full-staff', () => {
  const e = createEmpire(makeStore())
  const cash = makeCash(5_000_000)

  assert.equal(e.hire('plates', 'guard', cash.spend).ok, false)
  e.buy('plates', cash.spend)
  assert.equal(e.hire('plates', 'hacker', cash.spend).ok, false)

  const baseIncome = e.incomePerMin('plates')
  const baseLaunderRate = e.perks().launderRatePerMin
  const baseFee = e.perks().launderFeeRate

  for (const role of STAFF_ROLES) {
    for (let i = 0; i < role.max; i++) {
      const c = staffCost('plates', role.id, i)
      const r = e.hire('plates', role.id, cash.spend)
      assert.equal(r.ok, true)
      assert.equal(r.cost, c)
      assert.equal(r.count, i + 1)
    }
    const over = e.hire('plates', role.id, cash.spend)
    assert.equal(over.ok, false)
    assert.equal(over.reason, 'max-staff')
  }

  const p = e.perks()
  assert.ok(e.incomePerMin('plates') > baseIncome, 'drivers boost passive yield')
  assert.ok(p.launderRatePerMin > baseLaunderRate, 'accountants boost laundering rate')
  assert.ok(p.launderFeeRate < baseFee, 'accountants reduce laundering fee')
  assert.ok(p.auditHeatReduction > 0, 'accountants cut audit heat')
  assert.ok(p.raidLossReduction > 0 && p.autoDefendMax > 0, 'guards protect fronts')
  assert.ok(e.snapshot().unlockedAchievementIds.includes('full-staff'))
})

test('passive income accrues to dirty, collect pulls into vault with rush skim, launder beats collect, withdraw pays wallet', () => {
  const e = createEmpire(makeStore())
  const w = createWallet(makeStore())
  w.earn(25_000, 'Seed')

  assert.equal(e.buy('plates', w.spend).ok, true)
  const startVault = e.vault // 10,000 from first-front

  // Tick 30s before first event cooldown (45s): plates earns R120/min = R60.
  e.tick(30, { heat: 0, random: () => 0.5 })
  assert.equal(e.dirty, 60)

  const col = e.collect('plates')
  assert.equal(col.ok, true)
  assert.equal(col.gross, 60)
  assert.equal(col.fee, Math.round(60 * COLLECT_FEE))
  assert.equal(col.net, 60 - Math.round(60 * COLLECT_FEE))
  assert.equal(e.dirty, 0)
  assert.equal(e.vault, startVault + col.net)
  assert.equal(e.collect('plates').ok, false)

  // Use a fresh empire to verify exact laundering math before any street event fires (eventCooldown = 45s).
  const el = createEmpire(makeStore())
  assert.equal(el.buy('plates', makeCash(25_000).spend).ok, true)
  el.tick(40, { heat: 0, random: () => 0.5 }) // 40s = R80 dirty
  assert.equal(el.dirty, 80)
  const baseRate = el.perks().launderRatePerMin
  const baseFee = el.perks().launderFeeRate
  assert.equal(baseFee, BASE_LAUNDER_FEE)

  const half = el.launder(0.5)
  assert.equal(half.ok, true)
  assert.equal(half.gross, 40)
  assert.equal(half.fee, Math.round(40 * BASE_LAUNDER_FEE))
  assert.equal(half.net, 40 - half.fee)
  assert.equal(el.dirty, 40)

  const rich = makeCash(10_000_000)
  el.buy('tavern', rich.spend)
  el.buy('vault', rich.spend)
  el.hire('vault', 'accountant', rich.spend)
  el.hire('vault', 'accountant', rich.spend)
  assert.ok(el.perks().launderRatePerMin > baseRate * 5, 'tavern + vault + accountants multiply launder rate')
  assert.ok(el.perks().launderFeeRate < baseFee, 'vault + accountants lower launder fee')
  assert.ok(el.perks().launderFeeRate >= MIN_LAUNDER_FEE)

  const rest = el.launder(1)
  assert.equal(rest.ok, true)
  assert.equal(rest.gross, 40)
  assert.equal(el.dirty, 0)
  assert.ok(rest.net > half.net, 'laundering fee improves with vault & accountants')

  // Verify double-payout triggered mid-tick boosts accrual accurately.
  const boosted = e.tick(40, { heat: 0, random: () => 0.5 }) // 15s base (30) + 25s @ 2x double-payout (100) = 130
  assert.ok(boosted.some((n) => n.type === 'event' && n.id === 'double-payout'))
  assert.equal(e.dirty, 130)
  // collect('all') sweeps fronts cleanly.
  const colAll = e.collect('all')
  assert.equal(colAll.ok, true)
  assert.equal(colAll.gross, 130)
  assert.equal(e.dirty, 0)

  // Reject invalid launder/withdraw amounts.
  for (const bad of [0, -10, NaN, Infinity, '50']) {
    assert.equal(el.launder(bad).ok, false)
    assert.equal(el.withdraw(bad, w.earn).ok, false)
  }
  assert.equal(el.withdraw(el.vault + 1, w.earn).ok, false)
  assert.equal(el.withdraw(500, null).ok, false)

  const failEarn = el.withdraw(500, () => false)
  assert.equal(failEarn.ok, false)

  const beforeWallet = w.cash
  const wd = el.withdraw(1000, (amt, label) => w.earn(amt, label))
  assert.equal(wd.ok, true)
  assert.equal(wd.amount, 1000)
  assert.equal(w.cash, beforeWallet + 1000)

  const wdAll = el.withdraw('all', (amt, label) => w.earn(amt, label))
  assert.equal(wdAll.ok, true)
  assert.equal(el.vault, 0)
})

test('supply runs double front yield for 10 min, award XP/bonus, handle failures, and unlock supply-runner', () => {
  const e = createEmpire(makeStore())
  const cash = makeCash(500_000)
  e.buy('plates', cash.spend)
  e.buy('spaza', cash.spend)
  e.hire('plates', 'driver', cash.spend)

  assert.equal(e.startSupply('towfleet').ok, false)
  assert.equal(e.completeSupply('plates').ok, false)
  assert.equal(e.failSupply('plates').ok, false)

  const baseYield = e.incomePerMin('plates')
  const start = e.startSupply('plates')
  assert.equal(start.ok, true)
  assert.equal(e.startSupply('plates').ok, false)

  const done = e.completeSupply('plates')
  assert.equal(done.ok, true)
  assert.equal(done.boostLeft, SUPPLY_BOOST_SEC)
  assert.equal(done.boostMult, SUPPLY_BOOST_MULT)
  assert.ok(done.bonus > 0)
  assert.ok(done.xpGained > 0)
  assert.equal(e.incomePerMin('plates'), Math.round(baseYield * SUPPLY_BOOST_MULT * 100) / 100)

  // Supply boost counts down during tick and expires cleanly.
  const notes = e.tick(SUPPLY_BOOST_SEC, { heat: 0, random: () => 0.99 })
  assert.ok(notes.some((n) => n.type === 'supply-boost-ended' && n.id === 'plates'))
  assert.equal(e.snapshot().fronts.find((f) => f.id === 'plates').boostLeft, 0)

  // Fail run adds risk below cap, and clamps cleanly at 100.
  const eFail = createEmpire(makeStore())
  eFail.buy('plates', makeCash(50_000).spend)
  const riskLow = eFail.risk
  eFail.startSupply('plates')
  const failedLow = eFail.failSupply('plates')
  assert.equal(failedLow.ok, true)
  assert.equal(eFail.risk, riskLow + failedLow.riskAdded)

  const riskBefore = e.risk
  e.startSupply('plates')
  const failed = e.failSupply('plates')
  assert.equal(failed.ok, true)
  assert.equal(e.risk, Math.min(100, riskBefore + failed.riskAdded))

  // Complete 2 more supplies to hit 3 total -> supply-runner achievement.
  for (let i = 0; i < 2; i++) {
    e.startSupply('spaza')
    e.completeSupply('spaza')
  }
  assert.ok(e.snapshot().unlockedAchievementIds.includes('supply-runner'))
  assert.equal(e.snapshot().ledger.lifetime.suppliesRun, 3)
  assert.equal(e.snapshot().ledger.lifetime.suppliesFailed, 1)
})

test('raids spawn under high heat + dirty cash, allow defend/bribe, and expire with guard auto-defend vs unguarded loss', () => {
  const cash = makeCash(5_000_000)

  // 1. Unguarded expiry loses ~35% of dirty cash.
  const e1 = createEmpire(makeStore())
  e1.buy('plates', cash.spend)
  e1.triggerEvent('black-market-drop') // +R25,000 dirty
  let raid = null
  for (let i = 0; i < 10 && !raid; i++) {
    const evs = e1.tick(15, { heat: 10, random: () => 0 })
    raid = evs.find((x) => x.type === 'raid') ?? null
  }
  assert.ok(raid, 'raid spawned under high heat & dirty cash')
  assert.equal(raid.attacker, 'KSS')
  assert.ok(raid.demand >= 1_500)
  assert.equal(raid.left, RAID_DEADLINE_SEC)

  const dirtyBeforeExpiry = e1.dirty
  const exp = e1.tick(RAID_DEADLINE_SEC + 1, { heat: 0, random: () => 0.99 })
  const expiredNote = exp.find((x) => x.type === 'raid-expired')
  assert.ok(expiredNote)
  assert.equal(expiredNote.outcome, 'lost')
  assert.ok(expiredNote.lost > 0 && e1.dirty < dirtyBeforeExpiry)
  assert.equal(e1.snapshot().ledger.raidsLost, 1)

  // 2. Guarded front auto-defends on expiry with zero loss when rng < autoDefendOdds.
  const e2 = createEmpire(makeStore())
  e2.buy('plates', cash.spend)
  e2.hire('plates', 'guard', cash.spend)
  e2.hire('plates', 'guard', cash.spend)
  e2.hire('plates', 'guard', cash.spend) // 0.75 auto-defend odds
  e2.triggerEvent('black-market-drop')
  let r2 = null
  for (let i = 0; i < 15 && !r2; i++) {
    const evs = e2.tick(15, { heat: 10, random: () => 0 })
    r2 = evs.find((x) => x.type === 'raid') ?? null
  }
  assert.ok(r2)
  const exp2 = e2.tick(RAID_DEADLINE_SEC + 1, { heat: 0, random: () => 0.1 })
  const heldNote = exp2.find((x) => x.type === 'raid-expired')
  assert.ok(heldNote)
  assert.equal(heldNote.outcome, 'held')
  assert.equal(heldNote.lost, 0)
  assert.equal(e2.snapshot().ledger.lifetime.guardsHeld, 1)
  assert.ok(e2.snapshot().unlockedAchievementIds.includes('raid-defender'))

  // 3. Defend won + pay bribe + guard cuts raid loss on defend lost.
  let r3 = null
  for (let i = 0; i < 20 && !r3; i++) {
    const evs = e2.tick(15, { heat: 10, random: () => 0.0 })
    r3 = evs.find((x) => x.type === 'raid') ?? null
  }
  assert.ok(r3)
  const brokeBribe = e2.payRaidBribe(r3.id, () => false)
  assert.equal(brokeBribe.ok, false)
  const paid = e2.payRaidBribe(r3.id, cash.spend)
  assert.equal(paid.ok, true)
  assert.equal(paid.outcome, 'bribed')
  assert.equal(e2.snapshot().ledger.bribesPaid, 1)

  // Rival attacker spawn when rng is near 0.9 on attacker roll.
  const e3 = createEmpire(makeStore())
  e3.buy('chopshop', cash.spend)
  e3.triggerEvent('black-market-drop')
  let seq = [0, 0.95] // spawn check=0 (<chance), pickPool=0.95, kssBias check=0.95 -> rival
  let idx = 0
  let r4 = null
  for (let i = 0; i < 15 && !r4; i++) {
    const evs = e3.tick(15, { heat: 8, random: () => seq[idx++ % seq.length] })
    r4 = evs.find((x) => x.type === 'raid') ?? null
  }
  assert.ok(r4)
  const won = e3.defendRaid(r4.id, { won: true })
  assert.equal(won.ok, true)
  assert.equal(won.outcome, 'won')
  assert.ok(won.bounty > 0)
  assert.equal(won.lost, 0)

  // Guards strictly cut raid loss when losing a manual defense vs unguarded front.
  const makeRaided = (guarded) => {
    const em = createEmpire(makeStore())
    em.buy('plates', makeCash(200_000).spend)
    if (guarded) {
      em.hire('plates', 'guard', makeCash(200_000).spend)
      em.hire('plates', 'guard', makeCash(200_000).spend)
      em.hire('plates', 'guard', makeCash(200_000).spend)
    }
    em.triggerEvent('black-market-drop') // +R25,000 dirty
    let r = null
    for (let i = 0; i < 20 && !r; i++) {
      const evs = em.tick(15, { heat: 10, random: () => 0 })
      r = evs.find((x) => x.type === 'raid') ?? null
    }
    assert.ok(r)
    const dirtyBefore = em.dirty
    const lost = em.defendRaid(r.id, { won: false })
    assert.equal(lost.ok, true)
    assert.equal(lost.outcome, 'lost')
    return lost.lost / dirtyBefore
  }
  const unguardedPct = makeRaided(false)
  const guardedPct = makeRaided(true)
  assert.ok(guardedPct < unguardedPct, `guarded loss (${guardedPct}) must be lower than unguarded (${unguardedPct})`)
})

test('all 12 dynamic street events fire and apply real modifiers', () => {
  const e = createEmpire(makeStore())
  e.buy('plates', makeCash(100_000).spend)
  const baseYield = e.incomePerMin('plates')

  const seen = new Set()
  for (const spec of EVENTS) {
    const ev = e.triggerEvent(spec.id)
    assert.ok(ev, `trigger ${spec.id}`)
    assert.equal(ev.type, 'event')
    assert.equal(ev.id, spec.id)
    assert.ok(ev.subtitle.length > 10)
    assert.equal(ev.duration, spec.duration)
    seen.add(ev.id)
    if (spec.id === 'double-payout') {
      assert.ok(e.incomePerMin('plates') > baseYield, 'double-payout increases income')
    }
    if (spec.id === 'heist-tip' || spec.id === 'black-market-drop') {
      assert.ok(ev.bonusCash > 0)
    }
  }
  assert.equal(seen.size, 12)
  assert.equal(e.snapshot().ledger.eventsTriggered, 12)
  assert.equal(e.triggerEvent('__proto__'), null)

  // Verify random tick roll triggers an event once cooldown elapses.
  const eTick = createEmpire(makeStore())
  eTick.buy('plates', makeCash(100_000).spend)
  const notes = eTick.tick(60, { heat: 0, random: () => 0.0 })
  assert.ok(notes.some((n) => n.type === 'event' && n.id === 'power-cut-surge'))
})

test('all 12 achievements unlock and pay one-time bonuses, including streaks, clean millions, kingpin, and Gauteng owner', () => {
  const e = createEmpire(makeStore())
  const cash = makeCash(50_000_000)

  // Buy all 6 fronts (unlocks first-front, empire-builder, gauteng-owner).
  for (const id of BUSINESS_IDS) {
    assert.equal(e.buy(id, cash.spend).ok, true)
  }
  // Max out vault tier & staff (unlocks max-tier, full-staff).
  for (let i = 0; i < 4; i++) assert.equal(e.upgrade('vault', cash.spend).ok, true)
  for (const role of STAFF_ROLES) {
    for (let i = 0; i < role.max; i++) assert.equal(e.hire('vault', role.id, cash.spend).ok, true)
  }

  // 3 supply runs (unlocks supply-runner).
  for (let i = 0; i < 3; i++) {
    e.startSupply('plates')
    e.completeSupply('plates')
  }

  // 5 raid wins in a row (unlocks raid-defender and zero-loss-streak).
  for (let i = 0; i < 5; i++) {
    e.triggerEvent('black-market-drop')
    let raid = null
    for (let j = 0; j < 20 && !raid; j++) {
      const evs = e.tick(15, { heat: 10, random: () => 0 })
      raid = evs.find((x) => x.type === 'raid') ?? null
    }
    assert.ok(raid, `raid ${i + 1} should spawn`)
    assert.equal(e.defendRaid(raid.id, { won: true }).ok, true)
  }

  // Launder big cash across ticks to hit launderer, million-clean, ten-million-clean, and syndicate-boss.
  for (let i = 0; i < 20; i++) {
    e.tick(600, { heat: 0, random: () => 0.45 }) // includes double-payout/convoy ticks
    if (e.dirty > 0) e.launder(1)
  }
  // Make sure clean earnings cross R10M cleanly if needed.
  if (!e.snapshot().unlockedAchievementIds.includes('ten-million-clean')) {
    for (let i = 0; i < 30; i++) {
      e.triggerEvent('double-payout')
      e.tick(600, { heat: 0, random: () => 0.49 })
      if (e.dirty > 0) e.launder(1)
      if (e.snapshot().unlockedAchievementIds.includes('ten-million-clean')) break
    }
  }

  // Verify rank reached at least Jozi Kingpin (syndicate-boss).
  const snap = e.snapshot()
  assert.equal(snap.unlockedAchievementIds.length, 12, `Unlocked: ${snap.unlockedAchievementIds.join(', ')}`)
  assert.deepEqual(new Set(snap.unlockedAchievementIds), new Set(ACHIEVEMENT_IDS))
  assert.ok(rankForXp(snap.xp).index >= 3)
})

test('perks summary reflects every owned front perk accurately', () => {
  const e = createEmpire(makeStore())
  const cash = makeCash(10_000_000)
  assert.equal(e.perks().repairDiscount, 0)
  assert.equal(e.perks().heatDecayBonus, 0)
  assert.equal(e.perks().fineDiscount, 0)
  assert.equal(e.perks().supplyBonus, 0)
  assert.equal(e.perks().incomeMult, 1)

  e.buy('plates', cash.spend)
  e.buy('spaza', cash.spend)
  e.buy('chopshop', cash.spend)
  e.buy('towfleet', cash.spend)
  const p = e.perks()
  assert.equal(p.heatDecayBonus, 0.12)
  assert.equal(p.supplyBonus, 0.15)
  assert.equal(p.kotaDiscount, 0.2)
  assert.equal(p.repairDiscount, 0.2)
  assert.equal(p.fineDiscount, 0.25)
  assert.ok(p.incomeMult >= 1)
})

test('persistence works with accounts.js namespaced storage and daily ledger rolls over on a new day', () => {
  let now = 1_700_000_000_000
  const raw = memoryStorage()
  const accounts = createAccounts(raw)
  const p1 = accounts.storageFor('p1')
  const p2 = accounts.storageFor('p2')

  const e1 = createEmpire(p1, { now: () => now })
  e1.buy('plates', makeCash(100_000).spend)
  e1.tick(30, { heat: 0, random: () => 0.5 })
  e1.launder(1)
  assert.ok(raw.getItem('need-for-kassie:p1:empire:1'), 'stored under namespaced profile key')
  assert.equal(raw.getItem(EMPIRE_KEY), null, 'did not pollute global key')

  // Profile p2 stays isolated.
  const e2 = createEmpire(p2, { now: () => now })
  assert.equal(e2.snapshot().ownedCount, 0)

  // Reload p1 on same day keeps daily & lifetime stats.
  const reloadSameDay = createEmpire(p1, { now: () => now })
  assert.equal(reloadSameDay.snapshot().ownedCount, 1)
  assert.equal(reloadSameDay.snapshot().ledger.laundered, 60)
  assert.equal(reloadSameDay.snapshot().ledger.lifetime.laundered, 60)

  // Advance 1 full day -> daily resets while lifetime persists!
  now += 86_400_000
  const reloadNextDay = createEmpire(p1, { now: () => now })
  assert.equal(reloadNextDay.snapshot().ledger.laundered, 0)
  assert.equal(reloadNextDay.snapshot().ledger.lifetime.laundered, 60)

  // Reset clears everything cleanly.
  const afterReset = reloadNextDay.reset()
  assert.equal(afterReset.ownedCount, 0)
  assert.equal(afterReset.vault, 0)
  assert.equal(afterReset.dirty, 0)
})

test('corrupted saves, NaN, negative values, and prototype-pollution payloads are safely rejected', () => {
  // 1. Corrupt JSON.
  const badJson = createEmpire(makeStore({ [EMPIRE_KEY]: '{not-valid-json' }))
  assert.equal(badJson.stored, false)
  assert.equal(badJson.snapshot().ownedCount, 0)

  // 2. Wrong version / non-object.
  const wrongVer = createEmpire(makeStore({ [EMPIRE_KEY]: JSON.stringify({ v: 99, vault: 500 }) }))
  assert.equal(wrongVer.stored, false)
  assert.equal(wrongVer.vault, 0)

  // 3. Prototype pollution + NaN + negative + oversized values in save.
  const malicious =
    '{"v":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"evil":true}},' +
    '"vault":-999,"stashDirty":1e30,"risk":999,"xp":"bad","raidWinStreak":-4,' +
    '"fronts":{"__proto__":{"owned":true},"plates":{"owned":true,"tier":99,"dirty":-50,' +
    '"staff":{"__proto__":9,"guard":99,"driver":-3,"accountant":null},' +
    '"boostLeft":999999,"raid":{"attacker":"alien","left":99999,"demand":-20}}},' +
    '"activeEvents":[{"id":"__proto__","left":50},{"id":"double-payout","left":-10},{"id":"heist-tip","left":30}],' +
    '"achievements":{"__proto__":1,"first-front":-5,"empire-builder":123}}'

  const safe = createEmpire(makeStore({ [EMPIRE_KEY]: malicious }))
  assert.equal(({}).polluted, undefined)
  assert.equal(({}).evil, undefined)
  assert.equal(safe.vault, 0)
  assert.equal(safe.risk, 100)
  assert.equal(safe.snapshot().xp, 0)
  const plates = safe.snapshot().fronts.find((f) => f.id === 'plates')
  assert.equal(plates.owned, true)
  assert.equal(plates.tier, MAX_TIER)
  assert.equal(plates.dirty, 0)
  assert.deepEqual(plates.staff, { guard: 3, driver: 0, accountant: 0 })
  assert.equal(plates.raid.attacker, 'KSS')
  assert.equal(plates.raid.demand, 500)
  assert.deepEqual(safe.snapshot().activeEvents.map((ev) => ev.id), ['heist-tip'])
  assert.deepEqual(safe.snapshot().unlockedAchievementIds, ['empire-builder'])

  // 4. Prototype-pollution keys passed to public mutators never mutate Object.prototype or succeed.
  const spend = makeCash(1_000_000).spend
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(safe.buy(key, spend).ok, false)
    assert.equal(safe.upgrade(key, spend).ok, false)
    assert.equal(safe.hire(key, 'guard', spend).ok, false)
    assert.equal(safe.hire('plates', key, spend).ok, false)
    assert.equal(safe.collect(key).ok, false)
    assert.equal(safe.startSupply(key).ok, false)
    assert.equal(safe.completeSupply(key).ok, false)
    assert.equal(safe.failSupply(key).ok, false)
    assert.equal(safe.defendRaid(key, { won: true }).ok, false)
    assert.equal(safe.payRaidBribe(key, spend).ok, false)
    assert.equal(safe.incomePerMin(key), 0)
    assert.equal(upgradeCost(key, 1), Infinity)
    assert.equal(staffCost('plates', key, 0), Infinity)
  }
  assert.equal(({}).polluted, undefined)

  // 5. Negative/NaN dt ticks are no-ops.
  const before = safe.dirty
  assert.deepEqual(safe.tick(-10), [])
  assert.deepEqual(safe.tick(NaN), [])
  assert.deepEqual(safe.tick(Infinity), [])
  assert.equal(safe.dirty, before)

  // 6. Throwing spend/earn callbacks and throwing storage never corrupt state or crash.
  const brokenStore = {
    getItem() { throw new Error('disk locked') },
    setItem() { throw new Error('quota exceeded') },
  }
  const resilient = createEmpire(brokenStore)
  assert.equal(resilient.stored, false)
  assert.equal(resilient.buy('plates', () => { throw new Error('boom') }).ok, false)
  assert.equal(resilient.buy('plates', () => 'yes').ok, false)
  assert.equal(resilient.buy('plates', () => 0).ok, false)
  assert.equal(resilient.snapshot().ownedCount, 0)
  let changed = 0
  resilient.onchange = () => { changed++ }
  assert.equal(resilient.buy('plates', () => true).ok, true)
  assert.ok(changed >= 1)
  assert.equal(resilient.stored, false)
  assert.equal(resilient.withdraw(100, () => { throw new Error('earn boom') }).ok, false)
  assert.equal(resilient.vault, 10_000)
})
