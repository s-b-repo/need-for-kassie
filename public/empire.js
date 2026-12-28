// Crime Syndicate / Business Empire loop for Need for Kassie.
// 100% fictional Gauteng fronts, crews, and enforcement (KSS, Task Force Ndlovu,
// Ghost Plates, The Ledger, Copper Kings). Pure logic: host modules wire spend/earn
// callbacks, wanted heat, driving supply runs, raid encounters, and HUD alerts.
//
// Persisted under `need-for-kassie:empire:1` (compatible with accounts.js namespaced
// storage `{ getItem, setItem }`). Hardened against corrupted JSON, NaN/Infinity,
// negative values, oversized numbers, and prototype-pollution keys.

//
// With opts.street the same business stands on the street (empireStreet.js has its rules, empireLife.js the road):
// people with names and wages, raids there is time to drive to, a wash that takes its time, texts that want an answer.
// Without it everything is as it always was.
import { COLLECT, RUNNER, SUPPLY, RAID, WASH, AWAY, CHOICES, EVENT_GAP, EVENT_FIRST, EVENT_LONG, PAYDAY, deadline as raidTime, guardOdds as holdOdds, somebody, cleanPeople, bearing, choiceSum, sellFor, awayHours } from './empireStreet.js'

export const EMPIRE_KEY = 'need-for-kassie:empire:1'
export const SAVE_VERSION = 1

export const MAX_TIER = 5
export const TIER_INCOME_MULT = 1.65
export const SUPPLY_BOOST_SEC = 600 // 10 min double yield
export const SUPPLY_BOOST_MULT = 2
export const RAID_DEADLINE_SEC = 120 // 2 min to defend or bribe
export const RAID_TRIGGER_RISK = 65
export const RAID_COOLDOWN_SEC = 90
export const COLLECT_FEE = 0.10 // 10% unlaundered rush-collection skim
export const BASE_LAUNDER_FEE = 0.08 // 8% base wash fee, lowered by vault & accountants
export const MIN_LAUNDER_FEE = 0.02
export const MAX_LAUNDER_FEE = 0.18
export const BASE_LAUNDER_RATE = 600 // R/min baseline wash throughput
export const MAX_ACTIVE_EVENTS = 3
export const EVENT_FIRST_DELAY_SEC = 45
export const EVENT_INTERVAL_SEC = 95
export const MAX_DIRTY_MINUTES = 180 // per-front uncollected storage cap in minutes of yield

// The street has only so much money. What all fronts bring together above TAPER.from rand a minute grows by its power, so
// the first fronts pay in full and a whole empire stays in reach of rent, taxis and jobs.
export const TAPER = Object.freeze({ from: 4000, power: 0.7 })
export const tapered = (rate) => (rate > TAPER.from ? TAPER.from * Math.pow(rate / TAPER.from, TAPER.power) : rate)

const MAX_CASH = 1e12
const MAX_XP = 1e9
const MAX_COUNT = 1e7
const MAX_TICK_DT = 3600 // hard clamp single tick call to 1 hour
const SIM_STEP_SEC = 15 // internal stepping chunk for smooth event/raid/boost transitions
const SAVE_EVERY = 10 // seconds of play between two saves of money that only trickled in
const DEFAULT_DAY_MS = 86_400_000
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const RIVAL_NAMES = Object.freeze({
  ghost: 'Ghost Plates',
  ledger: 'The Ledger',
  copper: 'Copper Kings',
  line: 'The Long Line',
  silk: 'Silk Purse',
})

const isSafeKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 64 && !FORBIDDEN_KEYS.has(k) && !k.includes('\0')
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const clamp = (n, lo, hi) => (n < lo ? lo : n > hi ? hi : n)
const finNum = (n, fallback = 0) => (typeof n === 'number' && Number.isFinite(n) ? n : fallback)
const nonNeg = (n, max = MAX_CASH) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0)
const nonNegInt = (n, max = MAX_COUNT) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), max) : 0)
const roundMoney = (n) => Math.round(nonNeg(n))

function memoryStorage() {
  const data = new Map()
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }
}

export const BUSINESSES = Object.freeze([
  Object.freeze({
    id: 'plates',
    name: 'Ghost Plates Workshop',
    cost: 25_000,
    baseIncome: 120,
    suburb: 'Turffontein',
    heat: 2,
    crew: 'Ghost Plates',
    perkLabel: 'Lowers plate heat decay',
    perk: Object.freeze({ heatDecayBonus: 0.12 }),
    maxTier: MAX_TIER,
  }),
  Object.freeze({
    id: 'spaza',
    name: 'Spaza Supply Depot',
    cost: 60_000,
    baseIncome: 260,
    suburb: 'Soweto',
    heat: 1,
    crew: 'Copper Kings',
    perkLabel: 'Cheap kota/boost supplies',
    perk: Object.freeze({ supplyBonus: 0.15, kotaDiscount: 0.2 }),
    maxTier: MAX_TIER,
  }),
  Object.freeze({
    id: 'chopshop',
    name: 'Panel & Clone Yard',
    cost: 180_000,
    baseIncome: 720,
    suburb: 'Wynberg',
    heat: 3,
    crew: 'Ghost Plates',
    perkLabel: 'Repair discount',
    perk: Object.freeze({ repairDiscount: 0.2 }),
    maxTier: MAX_TIER,
  }),
  Object.freeze({
    id: 'tavern',
    name: 'Township Lounge Front',
    cost: 420_000,
    baseIncome: 1_500,
    suburb: 'Alexandra',
    heat: 2,
    crew: 'The Ledger',
    perkLabel: 'Faster laundering',
    perk: Object.freeze({ launderSpeed: 0.35, launderRate: 1_500 }),
    maxTier: MAX_TIER,
  }),
  Object.freeze({
    id: 'towfleet',
    name: 'Private Tow Fleet',
    cost: 950_000,
    baseIncome: 3_400,
    suburb: 'Centurion',
    heat: 2,
    crew: 'Copper Kings',
    perkLabel: 'Lower impound/fine fees',
    perk: Object.freeze({ fineDiscount: 0.25 }),
    maxTier: MAX_TIER,
  }),
  Object.freeze({
    id: 'vault',
    name: 'Ledger Vault Office',
    cost: 2_500_000,
    baseIncome: 9_000,
    suburb: 'Sandton',
    heat: 4,
    crew: 'The Ledger',
    perkLabel: 'High-yield syndicate laundering & mega contracts',
    perk: Object.freeze({ launderSpeed: 0.65, launderRate: 5_000, launderFeeDiscount: 0.025, megaContractBonus: 0.25 }),
    maxTier: MAX_TIER,
  }),
])

export const BUSINESS_IDS = Object.freeze(BUSINESSES.map((b) => b.id))
const BUSINESS_MAP = new Map(BUSINESSES.map((b) => [b.id, b]))

export const STAFF_ROLES = Object.freeze([
  Object.freeze({
    id: 'guard',
    name: 'Guard',
    max: 3,
    baseCost: 2_500,
    costRatio: 0.08,
    growth: 1.45,
    lossReduction: 0.22,
    autoDefendOdds: 0.25,
    riskReduction: 0.1,
    effect: 'Cuts raid loss & boosts auto-defend odds',
  }),
  Object.freeze({
    id: 'driver',
    name: 'Driver',
    max: 3,
    baseCost: 3_000,
    costRatio: 0.09,
    growth: 1.45,
    incomeBonus: 0.12,
    supplyBonus: 0.1,
    effect: 'Boosts passive yield & supply payout',
  }),
  Object.freeze({
    id: 'accountant',
    name: 'Accountant',
    max: 3,
    baseCost: 3_500,
    costRatio: 0.11,
    growth: 1.45,
    launderSpeed: 0.18,
    launderRate: 400,
    feeReduction: 0.006,
    auditHeatReduction: 0.12,
    effect: 'Speeds laundering & lowers KSS audit heat',
  }),
])

export const STAFF_ROLE_IDS = Object.freeze(STAFF_ROLES.map((r) => r.id))
const STAFF_MAP = new Map(STAFF_ROLES.map((r) => [r.id, r]))

export const EVENTS = Object.freeze([
  Object.freeze({
    id: 'power-cut-surge',
    name: 'Stage 6 Surge',
    duration: 90,
    subtitle: 'Grid drops across Gauteng — generator deliveries pay +35% while alarms stay blind.',
    modifiers: Object.freeze({ incomeMult: 1.35, riskMult: 1.15 }),
    bonusCash: 0,
    riskDelta: 4,
  }),
  Object.freeze({
    id: 'heist-tip',
    name: 'Heist Tip-Off',
    duration: 60,
    subtitle: 'Task Force Ndlovu rotated off the N1 ramp. Quick drop adds bonus dirty cash.',
    modifiers: Object.freeze({ supplyMult: 1.2 }),
    bonusCash: 15_000,
    riskDelta: 10,
  }),
  Object.freeze({
    id: 'rival-hijack',
    name: 'Rival Hijack Attempt',
    duration: 75,
    subtitle: 'Copper Kings tailing a courier — output dips and raid pressure surges.',
    modifiers: Object.freeze({ incomeMult: 0.85, riskMult: 1.35 }),
    bonusCash: 0,
    riskDelta: 18,
  }),
  Object.freeze({
    id: 'bribe-leak',
    name: 'Bribe List Leak',
    duration: 120,
    subtitle: 'A clerk inside KSS slipped the patrol schedule — heat cools and wash fees drop.',
    modifiers: Object.freeze({ riskMult: 0.55, launderFeeDelta: -0.015 }),
    bonusCash: 0,
    riskDelta: -20,
  }),
  Object.freeze({
    id: 'black-market-drop',
    name: 'Black Market Drop',
    duration: 60,
    subtitle: 'Unmarked crate landed near Soweto Highway. Bonus stash and +50% supply payout.',
    modifiers: Object.freeze({ supplyMult: 1.5 }),
    bonusCash: 25_000,
    riskDelta: 6,
  }),
  Object.freeze({
    id: 'convoy-schedule',
    name: 'Convoy Schedule',
    duration: 100,
    subtitle: 'Timed the armoured runs — supply payouts jump +60% and fronts run hotter.',
    modifiers: Object.freeze({ supplyMult: 1.6, incomeMult: 1.2 }),
    bonusCash: 0,
    riskDelta: 5,
  }),
  Object.freeze({
    id: 'double-payout',
    name: 'Double Payout Window',
    duration: 90,
    subtitle: 'Payday rush across Jozi — every front pays 2x dirty cash.',
    modifiers: Object.freeze({ incomeMult: 2.0, riskMult: 1.2 }),
    bonusCash: 0,
    riskDelta: 6,
  }),
  Object.freeze({
    id: 'sting-warning',
    name: 'KSS Sting Warning',
    duration: 90,
    subtitle: 'Task Force Ndlovu staked out Sandton ramps — audit risk spikes sharply.',
    modifiers: Object.freeze({ riskMult: 1.65, launderMult: 0.8 }),
    bonusCash: 0,
    riskDelta: 15,
  }),
  Object.freeze({
    id: 'turf-tax',
    name: 'Turf Tax Squeeze',
    duration: 80,
    subtitle: 'Rival bosses squeezed the Wynberg strip — income dips 25% until it cools.',
    modifiers: Object.freeze({ incomeMult: 0.75 }),
    bonusCash: 0,
    riskDelta: 8,
  }),
  Object.freeze({
    id: 'duel-challenge',
    name: 'Crew Duel Challenge',
    duration: 90,
    subtitle: 'Ghost Plates called a midnight run — +25% yield, +40% supplies, +50% XP.',
    modifiers: Object.freeze({ incomeMult: 1.25, supplyMult: 1.4, xpMult: 1.5 }),
    bonusCash: 0,
    riskDelta: 5,
  }),
  Object.freeze({
    id: 'clone-rush',
    name: 'Clone Plate Rush',
    duration: 100,
    subtitle: 'Back-to-back orders in Turffontein — +45% yield across the syndicate.',
    modifiers: Object.freeze({ incomeMult: 1.45, riskMult: 1.1, targetBiz: 'plates', targetMult: 1.25 }),
    bonusCash: 0,
    riskDelta: 4,
  }),
  Object.freeze({
    id: 'tax-audit',
    name: 'Ledger Audit Alert',
    duration: 110,
    subtitle: 'Auditors prowl around The Ledger books — laundering slows and fees nudge up.',
    modifiers: Object.freeze({ launderMult: 0.7, launderFeeDelta: 0.02 }),
    bonusCash: 0,
    riskDelta: 12,
  }),
])

export const EVENT_IDS = Object.freeze(EVENTS.map((e) => e.id))
const EVENT_MAP = new Map(EVENTS.map((e) => [e.id, e]))

export const RANKS = Object.freeze([
  Object.freeze({ title: 'Street Hustler', xp: 0 }),
  Object.freeze({ title: 'Corner Operator', xp: 250 }),
  Object.freeze({ title: 'District Boss', xp: 900 }),
  Object.freeze({ title: 'Jozi Kingpin', xp: 2_500 }),
  Object.freeze({ title: 'Gauteng Syndicate', xp: 6_000 }),
])

export const ACHIEVEMENTS = Object.freeze([
  Object.freeze({ id: 'first-front', name: 'First Keys', text: 'Buy your first Gauteng front.', bonus: 10_000, xp: 50 }),
  Object.freeze({ id: 'empire-builder', name: 'Empire Builder', text: 'Own at least 3 fronts.', bonus: 50_000, xp: 150 }),
  Object.freeze({ id: 'launderer', name: 'Clean Hands', text: 'Launder R25,000 in dirty cash.', bonus: 15_000, xp: 75 }),
  Object.freeze({ id: 'raid-defender', name: 'Hold the Line', text: 'Defend or hold a front against a raid.', bonus: 20_000, xp: 100 }),
  Object.freeze({ id: 'supply-runner', name: 'Night Courier', text: 'Complete 3 supply runs.', bonus: 25_000, xp: 120 }),
  Object.freeze({ id: 'million-clean', name: 'First Million', text: 'Bank R1,000,000 in clean earnings.', bonus: 100_000, xp: 300 }),
  Object.freeze({ id: 'ten-million-clean', name: 'Ten Bar Vault', text: 'Bank R10,000,000 in clean earnings.', bonus: 500_000, xp: 750 }),
  Object.freeze({ id: 'max-tier', name: 'Top Floor', text: 'Upgrade any front to Tier 5.', bonus: 75_000, xp: 250 }),
  Object.freeze({ id: 'syndicate-boss', name: 'Jozi Kingpin', text: 'Reach the Jozi Kingpin rank.', bonus: 150_000, xp: 200 }),
  Object.freeze({ id: 'zero-loss-streak', name: 'Untouchable', text: 'Win or hold 5 raids in a row.', bonus: 120_000, xp: 300 }),
  Object.freeze({ id: 'full-staff', name: 'Full Crew', text: 'Max out every staff role at a front.', bonus: 60_000, xp: 180 }),
  Object.freeze({ id: 'gauteng-owner', name: 'Gauteng Syndicate', text: 'Own all 6 fronts across Gauteng.', bonus: 350_000, xp: 500 }),
])

export const ACHIEVEMENT_IDS = Object.freeze(ACHIEVEMENTS.map((a) => a.id))
const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((a) => [a.id, a]))

export function upgradeCost(id, tier) {
  if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return Infinity
  const t = Number(tier)
  if (!Number.isInteger(t) || t < 1 || t >= MAX_TIER) return Infinity
  const biz = BUSINESS_MAP.get(id)
  return Math.round(biz.cost * 0.75 * Math.pow(TIER_INCOME_MULT, t - 1))
}

export function staffCost(id, role, currentCount) {
  if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return Infinity
  if (!isSafeKey(role) || !STAFF_MAP.has(role)) return Infinity
  const spec = STAFF_MAP.get(role)
  const count = Number(currentCount)
  if (!Number.isInteger(count) || count < 0 || count >= spec.max) return Infinity
  const biz = BUSINESS_MAP.get(id)
  return Math.round((spec.baseCost + biz.cost * spec.costRatio) * Math.pow(spec.growth, count))
}

export function rankForXp(xp) {
  const cleanXp = nonNeg(xp, MAX_XP)
  let idx = 0
  for (let i = 1; i < RANKS.length; i++) {
    if (cleanXp >= RANKS[i].xp) idx = i
  }
  const current = RANKS[idx]
  const next = RANKS[idx + 1] ?? null
  return {
    index: idx,
    title: current.title,
    xp: cleanXp,
    nextRank: next ? { title: next.title, xp: next.xp, need: Math.max(0, next.xp - cleanXp) } : null,
  }
}

function freshFront(id) {
  return {
    id,
    owned: false,
    tier: 0,
    dirty: 0,
    staff: { guard: 0, driver: 0, accountant: 0 },
    boostLeft: 0,
    people: [], // with opts.street: { n, role, trait, bond, more }, see empireStreet.js
    owed: 0, // wages since the last payday
    crewWait: SUPPLY.every, // until the drivers fetch supplies by themselves
    supply: null, // null | { startedAt }
    raid: null, // null | { attacker, attackerName, demand, left, deadline }
  }
}

function freshDaily(day) {
  return {
    day,
    earnings: 0,
    laundered: 0,
    raidsWon: 0,
    raidsLost: 0,
    suppliesRun: 0,
    eventsTriggered: 0,
    bribesPaid: 0,
  }
}

function freshLifetime() {
  return {
    earnings: 0,
    cleanEarned: 0,
    laundered: 0,
    raidsWon: 0,
    raidsLost: 0,
    guardsHeld: 0,
    suppliesRun: 0,
    suppliesFailed: 0,
    eventsTriggered: 0,
    bribesPaid: 0,
  }
}

function safeCallSpend(spend, amount, label) {
  if (typeof spend !== 'function') return { ok: false, reason: 'no-spend' }
  const cost = Math.ceil(nonNeg(amount))
  if (cost <= 0) return { ok: false, reason: 'invalid-amount' }
  try {
    const res = spend(cost, label)
    if (res === true) return { ok: true, cost }
    return { ok: false, reason: 'insufficient-funds' }
  } catch {
    return { ok: false, reason: 'spend-failed' }
  }
}

function safeCallEarn(earn, amount, label) {
  if (typeof earn !== 'function') return { ok: false, reason: 'no-earn' }
  const payout = Math.floor(nonNeg(amount))
  if (payout <= 0) return { ok: false, reason: 'invalid-amount' }
  try {
    const res = earn(payout, label)
    if (res === false) return { ok: false, reason: 'earn-failed' }
    return { ok: true, amount: payout }
  } catch {
    return { ok: false, reason: 'earn-failed' }
  }
}

export function createEmpire(storage = memoryStorage(), opts = {}) {
  const store = storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function'
    ? storage
    : memoryStorage()
  const nowFn = typeof opts?.now === 'function' ? opts.now : () => Date.now()
  const defaultRng = typeof opts?.random === 'function' ? opts.random : Math.random
  const onEvent = typeof opts?.onEvent === 'function' ? opts.onEvent : null
  const dayMs = finNum(opts?.dayMs, DEFAULT_DAY_MS) > 0 ? finNum(opts.dayMs, DEFAULT_DAY_MS) : DEFAULT_DAY_MS

  // metres(id): how far the player is from a front. rival(id): { id, name } of the network that holds its suburb, or null
  // when it leaves him in peace. calm(): nothing is going on that a raid would come on top of.
  const street = opts?.street ? { metres: () => 3000, rival: () => ({ id: 'copper', name: 'Copper Kings' }), calm: () => true, ...opts.street } : null // .rules: the glue fills it in

  const currentDay = () => {
    const t = nowFn()
    return Number.isFinite(t) && t >= 0 ? Math.floor(t / dayMs) : 0
  }

  let stored = true
  let vault = 0
  let stashDirty = 0
  let risk = 0
  let raidCooldown = 0
  let unsavedFor = 0
  let eventCooldown = EVENT_FIRST_DELAY_SEC
  let xp = 0
  let raidWinStreak = 0
  let bestRaidWinStreak = 0
  let fronts = new Map(BUSINESS_IDS.map((id) => [id, freshFront(id)]))
  let activeEvents = []
  let unlockedAchievements = new Map() // id -> timestamp
  let daily = freshDaily(currentDay())
  let lifetime = freshLifetime()
  // The street's own: what turns in the wash, when the quick way is open again, the bag in the car, the next payday, a
  // number for new faces at the door, and what came in while nobody was there.
  let washing = { n: 0, of: 0, fee: 0 }, expressRest = 0, bag = null, payday = PAYDAY, faces = 1, away = null
  let heldRaid = null

  function clearStreet() {
    washing = { n: 0, of: 0, fee: 0 }
    expressRest = 0
    bag = away = heldRaid = null
    payday = PAYDAY
    faces = 1
    if (street) { raidCooldown = RAID.rest / 2; eventCooldown = EVENT_FIRST }
  }

  function clearState() {
    vault = 0
    stashDirty = 0
    risk = 0
    raidCooldown = 0
    eventCooldown = EVENT_FIRST_DELAY_SEC
    xp = 0
    raidWinStreak = 0
    bestRaidWinStreak = 0
    fronts = new Map(BUSINESS_IDS.map((id) => [id, freshFront(id)]))
    activeEvents = []
    unlockedAchievements = new Map()
    daily = freshDaily(currentDay())
    lifetime = freshLifetime()
    clearStreet()
  }

  function load() {
    let raw = null
    try {
      raw = store.getItem(EMPIRE_KEY)
    } catch {
      stored = false
      return
    }
    clearStreet()
    if (raw == null || raw === '') return
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      stored = false
      return
    }
    if (!isPlainObj(parsed) || parsed.v !== SAVE_VERSION) {
      stored = false
      return
    }

    vault = nonNeg(parsed.vault)
    stashDirty = nonNeg(parsed.stashDirty)
    risk = clamp(nonNeg(parsed.risk, 100), 0, 100)
    raidCooldown = clamp(nonNeg(parsed.raidCooldown, 3600), 0, 3600)
    eventCooldown = clamp(finNum(parsed.eventCooldown, EVENT_FIRST_DELAY_SEC), 0, 3600)
    xp = nonNeg(parsed.xp, MAX_XP)
    raidWinStreak = nonNegInt(parsed.raidWinStreak)
    bestRaidWinStreak = Math.max(raidWinStreak, nonNegInt(parsed.bestRaidWinStreak))

    if (isPlainObj(parsed.fronts)) {
      for (const id of BUSINESS_IDS) {
        if (!Object.hasOwn(parsed.fronts, id)) continue
        const src = parsed.fronts[id]
        if (!isPlainObj(src)) continue
        const f = freshFront(id)
        f.owned = src.owned === true
        if (f.owned) {
          const tier = Number(src.tier)
          f.tier = Number.isFinite(tier) ? clamp(Math.floor(tier), 1, MAX_TIER) : 1
          f.dirty = nonNeg(src.dirty)
          if (isPlainObj(src.staff)) {
            for (const role of STAFF_ROLE_IDS) {
              if (!Object.hasOwn(src.staff, role)) continue
              const spec = STAFF_MAP.get(role)
              f.staff[role] = nonNegInt(src.staff[role], spec.max)
            }
          }
          f.boostLeft = clamp(nonNeg(src.boostLeft, SUPPLY_BOOST_SEC * 2), 0, SUPPLY_BOOST_SEC * 2)
          if (isPlainObj(src.supply)) {
            const startedAt = nonNeg(src.supply.startedAt, 1e15)
            f.supply = { startedAt }
          }
          if (isPlainObj(src.raid)) {
            const attacker = src.raid.attacker === 'KSS' || src.raid.attacker === 'rival' ? src.raid.attacker : 'KSS'
            const most = street ? 420 : RAID_DEADLINE_SEC * 2
            const left = clamp(nonNeg(src.raid.left, most), 0, most)
            if (left > 0) {
              const savedRival = attacker !== 'KSS' && isSafeKey(src.raid.rival) ? src.raid.rival : null
              const savedName = attacker !== 'KSS' && typeof src.raid.attackerName === 'string' && src.raid.attackerName.trim().length > 0 && src.raid.attackerName.length <= 64
                ? src.raid.attackerName.trim()
                : savedRival && Object.hasOwn(RIVAL_NAMES, savedRival) ? RIVAL_NAMES[savedRival] : null
              const fallback = street && attacker !== 'KSS' && !savedRival ? rivalOf(id) : null
              f.raid = {
                attacker,
                attackerName: attacker === 'KSS' ? 'KSS' : savedName ?? fallback?.attackerName ?? 'Copper Kings',
                ...(savedRival ? { rival: savedRival } : fallback ? { rival: fallback.rival } : null),
                demand: Math.max(500, roundMoney(src.raid.demand)),
                left,
                deadline: nonNeg(src.raid.deadline, 1e15),
              }
            }
          }
        }
        fronts.set(id, f)
      }
    }

    if (Array.isArray(parsed.activeEvents)) {
      const seen = new Set()
      activeEvents = []
      for (const ev of parsed.activeEvents) {
        if (!isPlainObj(ev) || !isSafeKey(ev.id) || !EVENT_MAP.has(ev.id) || seen.has(ev.id)) continue
        const spec = EVENT_MAP.get(ev.id)
        const left = clamp(nonNeg(ev.left, spec.duration * EVENT_LONG), 0, spec.duration * (street ? EVENT_LONG : 2))
        if (left <= 0) continue
        seen.add(ev.id)
        activeEvents.push({ id: ev.id, left })
        if (activeEvents.length >= MAX_ACTIVE_EVENTS) break
      }
    }

    if (isPlainObj(parsed.achievements)) {
      for (const id of ACHIEVEMENT_IDS) {
        if (!Object.hasOwn(parsed.achievements, id)) continue
        const ts = parsed.achievements[id]
        if (typeof ts === 'number' && Number.isFinite(ts) && ts >= 0) {
          unlockedAchievements.set(id, ts)
        }
      }
    }

    const today = currentDay()
    if (isPlainObj(parsed.daily)) {
      const d = parsed.daily
      if (nonNegInt(d.day, 1e9) === today) {
        daily = {
          day: today,
          earnings: nonNeg(d.earnings),
          laundered: nonNeg(d.laundered),
          raidsWon: nonNegInt(d.raidsWon),
          raidsLost: nonNegInt(d.raidsLost),
          suppliesRun: nonNegInt(d.suppliesRun),
          eventsTriggered: nonNegInt(d.eventsTriggered),
          bribesPaid: nonNegInt(d.bribesPaid),
        }
      } else {
        daily = freshDaily(today)
      }
    }

    if (isPlainObj(parsed.lifetime)) {
      const l = parsed.lifetime
      lifetime = {
        earnings: nonNeg(l.earnings),
        cleanEarned: nonNeg(l.cleanEarned),
        laundered: nonNeg(l.laundered),
        raidsWon: nonNegInt(l.raidsWon),
        raidsLost: nonNegInt(l.raidsLost),
        guardsHeld: nonNegInt(l.guardsHeld),
        suppliesRun: nonNegInt(l.suppliesRun),
        suppliesFailed: nonNegInt(l.suppliesFailed),
        eventsTriggered: nonNegInt(l.eventsTriggered),
        bribesPaid: nonNegInt(l.bribesPaid),
      }
    }
    if (street) loadStreet(parsed)
  }

  function loadStreet(parsed) {
    faces = Math.max(1, nonNegInt(parsed.faces, 1e9))
    payday = clamp(finNum(parsed.payday, PAYDAY), 1, PAYDAY)
    expressRest = clamp(nonNeg(parsed.expressRest), 0, WASH.rest)
    if (isPlainObj(parsed.washing)) {
      const n = nonNeg(parsed.washing.n)
      washing = { n, of: Math.max(n, nonNeg(parsed.washing.of)), fee: nonNeg(parsed.washing.fee) }
    }
    // A bag that was still in the car when the game was closed got home.
    if (isPlainObj(parsed.bag)) vault = Math.min(MAX_CASH, vault + nonNeg(parsed.bag.n))
    const names = []
    for (const [k, id] of BUSINESS_IDS.entries()) {
      const f = fronts.get(id), src = isPlainObj(parsed.fronts) && Object.hasOwn(parsed.fronts, id) && isPlainObj(parsed.fronts[id]) ? parsed.fronts[id] : {}
      f.supply = null // the load of a run that was cut short went back
      if (!f.owned) continue
      f.people = cleanPeople(src.people, f.staff, 100 + k, names)
      for (const p of f.people) names.push(p.n)
      f.owed = nonNeg(src.owed)
      f.crewWait = clamp(finNum(src.crewWait, SUPPLY.every), 0, SUPPLY.every)
    }
    const h = parsed.seen > 0 ? awayHours(nowFn() - parsed.seen) : 0
    if (!h) return
    let sum = 0
    for (const f of ownedFronts()) {
      const more = clamp(frontIncomePerMin(f.id, true) * (1 - bearing(f.people).wage) * 60 * h * AWAY.share, 0, Math.max(0, storageOf(f) - f.dirty))
      f.dirty += more
      sum += more
    }
    if (sum >= 1) away = { hours: h, n: Math.floor(sum) }
  }

  // What a till holds before it has to be emptied.
  const storageOf = (f) => Math.max(BUSINESS_MAP.get(f.id).baseIncome * MAX_DIRTY_MINUTES * Math.pow(TIER_INCOME_MULT, f.tier - 1), BUSINESS_MAP.get(f.id).cost * 0.5)
  const rivalOf = (id) => { const r = street.rival(id); return r ? { rival: r.id, attackerName: r.name } : null }

  function rollDay() {
    const today = currentDay()
    if (daily.day !== today) {
      daily = freshDaily(today)
    }
  }

  function serialize() {
    const frontObj = {}
    for (const id of BUSINESS_IDS) {
      const f = fronts.get(id)
      frontObj[id] = {
        owned: f.owned,
        tier: f.tier,
        dirty: Math.round(f.dirty * 100) / 100,
        staff: {
          guard: f.staff.guard,
          driver: f.staff.driver,
          accountant: f.staff.accountant,
        },
        boostLeft: Math.round(f.boostLeft * 100) / 100,
        supply: f.supply ? { startedAt: f.supply.startedAt } : null,
        raid: f.raid
          ? {
              attacker: f.raid.attacker,
              ...(f.raid.attackerName && { attackerName: f.raid.attackerName }),
              demand: f.raid.demand,
              left: Math.round(f.raid.left * 100) / 100,
              deadline: f.raid.deadline,
              ...(f.raid.rival && { rival: f.raid.rival }),
            }
          : null,
        ...(street && f.owned && { people: f.people.map((p) => ({ ...p })), owed: Math.round(f.owed), crewWait: Math.round(f.crewWait) }),
      }
    }
    const achObj = {}
    for (const [id, ts] of unlockedAchievements.entries()) {
      achObj[id] = ts
    }
    return {
      v: SAVE_VERSION,
      vault: Math.round(vault * 100) / 100,
      stashDirty: Math.round(stashDirty * 100) / 100,
      risk: Math.round(risk * 100) / 100,
      raidCooldown: Math.round(raidCooldown * 100) / 100,
      eventCooldown: Math.round(eventCooldown * 100) / 100,
      xp: Math.round(xp * 100) / 100,
      raidWinStreak,
      bestRaidWinStreak,
      fronts: frontObj,
      activeEvents: activeEvents.map((ev) => ({ id: ev.id, left: Math.round(ev.left * 100) / 100 })),
      achievements: achObj,
      daily: { ...daily },
      lifetime: { ...lifetime },
      ...(street && { faces, payday: Math.round(payday), expressRest: Math.round(expressRest), washing: { n: Math.round(washing.n), of: Math.round(washing.of), fee: washing.fee }, bag: bag && { ...bag }, seen: nowFn() }),
    }
  }

  function save() {
    rollDay()
    unsavedFor = 0
    try {
      store.setItem(EMPIRE_KEY, JSON.stringify(serialize()))
      stored = true
    } catch {
      stored = false
    }
    try {
      empire.onchange?.()
    } catch {}
    return stored
  }

  function notify(item) {
    if (onEvent && item) {
      try {
        onEvent(item)
      } catch {}
    }
    return item
  }

  function totalDirty() {
    let sum = stashDirty
    for (const f of fronts.values()) {
      if (f.owned) sum += f.dirty
    }
    return nonNeg(sum)
  }

  function ownedFronts() {
    const out = []
    for (const f of fronts.values()) if (f.owned) out.push(f)
    return out
  }

  function activeEventModifiers() {
    let incomeMult = 1
    let launderMult = 1
    let riskMult = 1
    let supplyMult = 1
    let xpMult = 1
    let launderFeeDelta = 0
    const targetMults = new Map()
    for (const active of activeEvents) {
      const spec = EVENT_MAP.get(active.id)
      if (!spec) continue
      const m = spec.modifiers
      if (m.incomeMult) incomeMult *= m.incomeMult
      if (m.launderMult) launderMult *= m.launderMult
      if (m.riskMult) riskMult *= m.riskMult
      if (m.supplyMult) supplyMult *= m.supplyMult
      if (m.xpMult) xpMult *= m.xpMult
      if (m.launderFeeDelta) launderFeeDelta += m.launderFeeDelta
      if (m.targetBiz && m.targetMult) {
        targetMults.set(m.targetBiz, (targetMults.get(m.targetBiz) ?? 1) * m.targetMult)
      }
    }
    return { incomeMult, launderMult, riskMult, supplyMult, xpMult, launderFeeDelta, targetMults }
  }

  function addDirty(amount, preferredId = null) {
    const val = nonNeg(amount)
    if (val <= 0) return 0
    if (preferredId && fronts.has(preferredId) && fronts.get(preferredId).owned) {
      const f = fronts.get(preferredId)
      f.dirty = Math.min(MAX_CASH, f.dirty + val)
    } else {
      stashDirty = Math.min(MAX_CASH, stashDirty + val)
    }
    return val
  }

  function deductDirty(amount) {
    let remaining = Math.min(totalDirty(), nonNeg(amount))
    const takenTotal = remaining
    if (remaining <= 0) return 0
    // Pull from central stash first, then highest-dirty fronts.
    if (stashDirty > 0) {
      const take = Math.min(stashDirty, remaining)
      stashDirty = Math.max(0, stashDirty - take)
      remaining -= take
    }
    if (remaining > 0) {
      const ranked = ownedFronts().sort((a, b) => b.dirty - a.dirty)
      for (const f of ranked) {
        if (remaining <= 0) break
        const take = Math.min(f.dirty, remaining)
        f.dirty = Math.max(0, f.dirty - take)
        remaining -= take
      }
    }
    return Math.max(0, takenTotal - remaining)
  }

  function deductDirtyFromFrontFirst(id, amount) {
    let remaining = Math.min(totalDirty(), nonNeg(amount))
    const takenTotal = remaining
    if (remaining <= 0) return 0
    const target = fronts.get(id)
    if (target?.owned && target.dirty > 0) {
      const take = Math.min(target.dirty, remaining)
      target.dirty = Math.max(0, target.dirty - take)
      remaining -= take
    }
    if (remaining > 0) {
      return (takenTotal - remaining) + deductDirty(remaining)
    }
    return takenTotal - remaining
  }

  function recordCleanEarnings(amount, { isLaunder = false, grossLaundered = 0 } = {}) {
    rollDay()
    const clean = nonNeg(amount)
    if (clean > 0) {
      vault = Math.min(MAX_CASH, vault + clean)
      daily.earnings = Math.min(MAX_CASH, daily.earnings + clean)
      lifetime.earnings = Math.min(MAX_CASH, lifetime.earnings + clean)
      lifetime.cleanEarned = Math.min(MAX_CASH, lifetime.cleanEarned + clean)
    }
    if (isLaunder && grossLaundered > 0) {
      daily.laundered = Math.min(MAX_CASH, daily.laundered + grossLaundered)
      lifetime.laundered = Math.min(MAX_CASH, lifetime.laundered + grossLaundered)
    }
  }

  function grantXp(baseAmount, out = null) {
    const { xpMult } = activeEventModifiers()
    const gained = Math.round(nonNeg(baseAmount, MAX_XP) * xpMult)
    if (gained <= 0) return 0
    const before = rankForXp(xp)
    xp = Math.min(MAX_XP, xp + gained)
    const after = rankForXp(xp)
    if (out && after.index > before.index) {
      out.push(notify({ type: 'rank-up', rank: after.title, previous: before.title, xp }))
    }
    return gained
  }

  function perks() {
    let repairDiscount = 0
    let heatDecayBonus = 0
    let fineDiscount = 0
    let supplyBonus = 0
    let kotaDiscount = 0
    let megaContractBonus = 0
    let launderSpeedBoost = 0
    let launderRateFlat = 0
    let launderFeeDiscount = 0
    let totalDrivers = 0
    let totalGuards = 0
    let totalAccountants = 0
    let auditHeatReduction = 0
    let maxGuardOdds = 0
    let maxLossReduction = 0

    for (const biz of BUSINESSES) {
      const f = fronts.get(biz.id)
      if (!f.owned) continue
      const tierScale = 1 + (f.tier - 1) * 0.15
      const p = biz.perk
      if (p.repairDiscount) repairDiscount += p.repairDiscount * tierScale
      if (p.heatDecayBonus) heatDecayBonus += p.heatDecayBonus * tierScale
      if (p.fineDiscount) fineDiscount += p.fineDiscount * tierScale
      if (p.supplyBonus) supplyBonus += p.supplyBonus * tierScale
      if (p.kotaDiscount) kotaDiscount += p.kotaDiscount * tierScale
      if (p.megaContractBonus) megaContractBonus += p.megaContractBonus * tierScale
      if (p.launderSpeed) launderSpeedBoost += p.launderSpeed * tierScale
      if (p.launderRate) launderRateFlat += p.launderRate * Math.pow(TIER_INCOME_MULT, f.tier - 1)
      if (p.launderFeeDiscount) launderFeeDiscount += p.launderFeeDiscount * (1 + (f.tier - 1) * 0.1)

      totalDrivers += f.staff.driver
      totalGuards += f.staff.guard
      totalAccountants += f.staff.accountant

      const guardSpec = STAFF_MAP.get('guard')
      const guardOdds = f.staff.guard > 0 ? Math.min(0.92, f.staff.guard * guardSpec.autoDefendOdds + (f.tier - 1) * 0.05) : 0
      const lossCut = Math.min(0.85, f.staff.guard * guardSpec.lossReduction + (f.tier - 1) * 0.06)
      if (guardOdds > maxGuardOdds) maxGuardOdds = guardOdds
      if (lossCut > maxLossReduction) maxLossReduction = lossCut
    }

    const driverSpec = STAFF_MAP.get('driver')
    const acctSpec = STAFF_MAP.get('accountant')
    supplyBonus += totalDrivers * driverSpec.supplyBonus
    launderSpeedBoost += totalAccountants * acctSpec.launderSpeed
    launderRateFlat += totalAccountants * acctSpec.launderRate
    launderFeeDiscount += totalAccountants * acctSpec.feeReduction
    if (street) for (const f of ownedFronts()) {
      const b = bearing(f.people)
      launderSpeedBoost += b.wash
      launderFeeDiscount += b.fee
      // A front can wash what it could have sold.
      launderRateFlat += frontIncomePerMin(f.id, true)
    }
    if (street) launderFeeDiscount += clamp(finNum(street.fee?.(), 0), 0, 0.05)
    auditHeatReduction = clamp(totalAccountants * acctSpec.auditHeatReduction, 0, 0.75)

    const evMods = activeEventModifiers()
    const launderSpeedMult = Math.max(0.25, (1 + launderSpeedBoost) * evMods.launderMult)
    const launderRatePerMin = Math.round((BASE_LAUNDER_RATE + launderRateFlat) * launderSpeedMult)
    const launderFeeRate = clamp(
      Math.round((BASE_LAUNDER_FEE - launderFeeDiscount + evMods.launderFeeDelta) * 10000) / 10000,
      MIN_LAUNDER_FEE,
      MAX_LAUNDER_FEE
    )
    const incomeMult = Math.round(
      (1 + totalDrivers * driverSpec.incomeBonus * 0.25) * evMods.incomeMult * 1000
    ) / 1000

    return {
      repairDiscount: clamp(Math.round(repairDiscount * 1000) / 1000, 0, 0.6),
      heatDecayBonus: clamp(Math.round(heatDecayBonus * 1000) / 1000, 0, 0.6),
      fineDiscount: clamp(Math.round(fineDiscount * 1000) / 1000, 0, 0.6),
      supplyBonus: clamp(Math.round(supplyBonus * 1000) / 1000, 0, 2.0),
      incomeMult,
      kotaDiscount: clamp(Math.round(kotaDiscount * 1000) / 1000, 0, 0.5),
      megaContractBonus: clamp(Math.round(megaContractBonus * 1000) / 1000, 0, 0.8),
      launderSpeedMult: Math.round(launderSpeedMult * 1000) / 1000,
      launderRatePerMin,
      launderFeeRate,
      auditHeatReduction: Math.round(auditHeatReduction * 1000) / 1000,
      raidLossReduction: Math.round(maxLossReduction * 1000) / 1000,
      autoDefendMax: Math.round(maxGuardOdds * 1000) / 1000,
    }
  }

  // What a front would bring if it were the only one.
  function ownRate(f) {
    return BUSINESS_MAP.get(f.id).baseIncome * Math.pow(TIER_INCOME_MULT, Math.max(0, f.tier - 1)) * (1 + f.staff.driver * STAFF_MAP.get('driver').incomeBonus) * (street ? 1 + bearing(f.people).yield : 1)
  }
  // The share of that which is left with everything he owns taken together: 1 for a small business.
  function margin() {
    if (!street) return 1
    let sum = 0
    for (const f of ownedFronts()) sum += ownRate(f)
    return sum > 0 ? tapered(sum) / sum : 1
  }

  function frontIncomePerMin(id, plain = false) {
    const biz = BUSINESS_MAP.get(id)
    const f = fronts.get(id)
    if (!biz || !f || !f.owned) return 0
    const rate = ownRate(f) * margin()
    const boostMult = f.boostLeft > 0 && !plain ? SUPPLY_BOOST_MULT : 1
    if (plain) return rate
    const evMods = activeEventModifiers()
    const targetMult = evMods.targetMults.get(id) ?? 1
    return rate * boostMult * evMods.incomeMult * targetMult
  }

  function incomePerMin(id) {
    if (id !== undefined) {
      if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return 0
      return Math.round(frontIncomePerMin(id) * 100) / 100
    }
    let sum = 0
    for (const idKey of BUSINESS_IDS) sum += frontIncomePerMin(idKey)
    return Math.round(sum * 100) / 100
  }

  function checkAchievements(out = []) {
    const owned = ownedFronts()
    const ownedCount = owned.length
    const cleanTotal = Math.max(vault, lifetime.cleanEarned)
    const hasMaxTier = owned.some((f) => f.tier >= MAX_TIER)
    const hasFullStaff = owned.some((f) => STAFF_ROLES.every((r) => f.staff[r.id] >= r.max))
    const rankIdx = rankForXp(xp).index
    const tests = {
      'first-front': ownedCount >= 1,
      'empire-builder': ownedCount >= 3,
      launderer: lifetime.laundered >= 25_000,
      'raid-defender': lifetime.raidsWon >= 1,
      'supply-runner': lifetime.suppliesRun >= 3,
      'million-clean': cleanTotal >= 1_000_000,
      'ten-million-clean': cleanTotal >= 10_000_000,
      'max-tier': hasMaxTier,
      'syndicate-boss': rankIdx >= 3,
      'zero-loss-streak': bestRaidWinStreak >= 5,
      'full-staff': hasFullStaff,
      'gauteng-owner': ownedCount >= BUSINESSES.length,
    }

    // Re-loop if an achievement bonus unlocks a subsequent clean milestone (e.g. million-clean).
    let unlockedAny = true
    let guard = 0
    while (unlockedAny && guard < ACHIEVEMENTS.length) {
      unlockedAny = false
      guard++
      for (const ach of ACHIEVEMENTS) {
        if (unlockedAchievements.has(ach.id)) continue
        const cleanNow = Math.max(vault, lifetime.cleanEarned)
        const rankNow = rankForXp(xp).index
        const met =
          ach.id === 'million-clean'
            ? cleanNow >= 1_000_000
            : ach.id === 'ten-million-clean'
              ? cleanNow >= 10_000_000
              : ach.id === 'syndicate-boss'
                ? rankNow >= 3
                : Boolean(tests[ach.id])
        if (!met) continue
        const ts = nowFn()
        unlockedAchievements.set(ach.id, Number.isFinite(ts) ? ts : 0)
        recordCleanEarnings(ach.bonus)
        const xpGained = grantXp(ach.xp, out)
        const note = notify({
          type: 'achievement',
          id: ach.id,
          name: ach.name,
          text: ach.text,
          bonus: ach.bonus,
          xpGained,
        })
        out.push(note)
        unlockedAny = true
      }
    }
    return out
  }

  function applyEvent(spec, out) {
    rollDay()
    const bonusBase = street ? 0 : spec.bonusCash || 0 // on the street a tip has to be driven to
    const lasts = spec.duration * (street ? EVENT_LONG : 1)
    const owned = ownedFronts()
    const highestTier = owned.reduce((m, f) => Math.max(m, f.tier), 1)
    const bonusCash = bonusBase > 0 ? Math.round(bonusBase * (1 + (highestTier - 1) * 0.25)) : 0
    if (bonusCash > 0) {
      const target = owned.sort((a, b) => b.tier - a.tier)[0]
      addDirty(bonusCash, target?.id ?? null)
    }
    if (spec.riskDelta) {
      risk = clamp(risk + spec.riskDelta, 0, 100)
    }
    const existing = activeEvents.find((e) => e.id === spec.id)
    if (existing) {
      existing.left = lasts
    } else {
      if (activeEvents.length >= MAX_ACTIVE_EVENTS) activeEvents.shift()
      activeEvents.push({ id: spec.id, left: lasts })
    }
    daily.eventsTriggered++
    lifetime.eventsTriggered++
    const alert = notify({
      type: 'event',
      id: spec.id,
      name: spec.name,
      subtitle: spec.subtitle,
      duration: lasts,
      left: lasts,
      modifiers: { ...spec.modifiers },
      bonusCash,
      riskDelta: spec.riskDelta || 0,
    })
    out.push(alert)
    return alert
  }

  function triggerEvent(id) {
    if (!isSafeKey(id) || !EVENT_MAP.has(id)) return null
    const out = []
    const alert = applyEvent(EVENT_MAP.get(id), out)
    checkAchievements(out)
    save()
    return alert
  }

  function spawnRaid(heat, rng, out) {
    const candidates = ownedFronts().filter((f) => !f.raid)
    if (!candidates.length) return null
    // Prefer fronts carrying the most dirty cash or heat.
    candidates.sort((a, b) => {
      const scoreA = a.dirty + BUSINESS_MAP.get(a.id).heat * 500
      const scoreB = b.dirty + BUSINESS_MAP.get(b.id).heat * 500
      return scoreB - scoreA
    })
    const pickPool = candidates.slice(0, Math.min(3, candidates.length))
    const chosen = pickPool[Math.min(pickPool.length - 1, Math.floor(rng() * pickPool.length))]
    const biz = BUSINESS_MAP.get(chosen.id)
    const kssBias = clamp(0.45 + (heat / 10) * 0.3 + biz.heat * 0.04 - chosen.staff.accountant * 0.06, 0.2, 0.9)
    const attacker = rng() < kssBias ? 'KSS' : 'rival'
    const rival = street && attacker === 'rival' ? rivalOf(chosen.id) : null
    // The network of that suburb leaves him in peace, or somebody at the front knows a constable.
    if (street && (attacker === 'rival' ? !rival : rng() < bearing(chosen.people).raids)) {
      risk = Math.max(20, risk - 35)
      raidCooldown = RAID.rest / 2
      out.push(notify({ type: 'raid-off', id: chosen.id, name: biz.name, attacker }))
      return null
    }
    const attackerName = attacker === 'KSS' ? 'KSS' : rival?.attackerName ?? 'Copper Kings', time = street ? raidTime(street.metres(chosen.id)) : RAID_DEADLINE_SEC
    const exposure = Math.max(totalDirty(), biz.baseIncome * 15)
    const demand = Math.max(1_500, Math.round(exposure * 0.2 + biz.cost * 0.04))
    const deadline = nowFn() + time * 1000
    chosen.raid = {
      attacker,
      attackerName,
      demand,
      left: time,
      deadline,
      ...(rival && { rival: rival.rival }),
    }
    risk = Math.max(20, risk - 35)
    raidCooldown = street ? RAID.rest : RAID_COOLDOWN_SEC
    const alert = notify({
      type: 'raid',
      id: chosen.id,
      name: biz.name,
      suburb: biz.suburb,
      attacker,
      attackerName,
      deadline,
      left: time,
      demand,
      ...(rival && { rival: rival.rival }),
    })
    out.push(alert)
    return alert
  }

  function resolveRaidLoss(f, baseSlice) {
    const guardSpec = STAFF_MAP.get('guard')
    const cut = f.staff.guard * guardSpec.lossReduction + Math.max(0, f.tier - 1) * 0.06
    const floor = f.staff.guard > 0 ? 0.05 : 0.1
    const pct = clamp(baseSlice * (1 - cut), floor, 0.5)
    // Raid loss targets the raided front's own dirty cash (never draining unrelated fronts),
    // falling back to stashDirty only when that front itself holds no cash yet.
    const frontPool = f.dirty > 0 ? f.dirty : stashDirty
    const lossRaw = Math.floor(frontPool * pct)
    return deductDirtyFromFrontFirst(f.id, lossRaw)
  }

  function buy(id, spend) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (f.owned) return { ok: false, reason: 'already-owned' }
    const biz = BUSINESS_MAP.get(id)
    const payment = safeCallSpend(spend, biz.cost, 'Buy front • ' + biz.name)
    if (!payment.ok) return { ok: false, reason: payment.reason, cost: biz.cost }
    f.owned = true
    f.tier = 1
    f.dirty = 0
    f.staff = { guard: 0, driver: 0, accountant: 0 }
    f.boostLeft = 0
    f.supply = null
    f.raid = null
    Object.assign(f, { people: [], owed: 0, crewWait: SUPPLY.every })
    const events = []
    const xpGained = grantXp(50 + biz.heat * 15, events)
    checkAchievements(events)
    save()
    return {
      ok: true,
      id,
      name: biz.name,
      cost: payment.cost,
      tier: 1,
      xpGained,
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function upgrade(id, spend) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned) return { ok: false, reason: 'not-owned' }
    if (f.tier >= MAX_TIER) return { ok: false, reason: 'max-tier' }
    const biz = BUSINESS_MAP.get(id)
    const cost = upgradeCost(id, f.tier)
    const payment = safeCallSpend(spend, cost, `Upgrade ${biz.name} T${f.tier + 1}`)
    if (!payment.ok) return { ok: false, reason: payment.reason, cost }
    f.tier++
    const events = []
    const xpGained = grantXp(40 * f.tier, events)
    checkAchievements(events)
    save()
    return {
      ok: true,
      id,
      tier: f.tier,
      cost: payment.cost,
      incomePerMin: incomePerMin(id),
      xpGained,
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function hire(id, role, spend) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    if (!isSafeKey(role) || !STAFF_MAP.has(role)) return { ok: false, reason: 'invalid-role' }
    const f = fronts.get(id)
    if (!f.owned) return { ok: false, reason: 'not-owned' }
    const spec = STAFF_MAP.get(role)
    const current = f.staff[role]
    if (current >= spec.max) return { ok: false, reason: 'max-staff' }
    const biz = BUSINESS_MAP.get(id)
    const cost = staffCost(id, role, current)
    const payment = safeCallSpend(spend, cost, `Hire ${spec.name} • ${biz.name}`)
    if (!payment.ok) return { ok: false, reason: payment.reason, cost }
    const person = street ? { ...atTheDoor(id, role), more: 0 } : null
    if (person) { f.people.push(person); faces++ }
    f.staff[role] = current + 1
    const events = []
    const xpGained = grantXp(25, events)
    checkAchievements(events)
    save()
    return {
      ok: true,
      id,
      role,
      count: f.staff[role],
      ...(person && { person }),
      max: spec.max,
      cost: payment.cost,
      xpGained,
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function collectWith(id, { robbed = false } = {}) {
    const collectAll = id === undefined || id === 'all'
    if (!collectAll && (!isSafeKey(id) || !BUSINESS_MAP.has(id))) {
      return { ok: false, reason: 'invalid-business' }
    }
    let gross = 0
    if (collectAll) {
      for (const f of ownedFronts()) {
        const take = tillOf(f)
        if (take > 0) {
          f.dirty = Math.max(0, f.dirty - take)
          gross += take
        }
      }
      const stashTake = Math.floor(stashDirty)
      if (stashTake > 0) {
        stashDirty = Math.max(0, stashDirty - stashTake)
        gross += stashTake
      }
    } else {
      const f = fronts.get(id)
      if (!f.owned) return { ok: false, reason: 'not-owned' }
      gross = tillOf(f)
      if (gross > 0) f.dirty = Math.max(0, f.dirty - gross)
    }
    if (gross <= 0) return { ok: false, reason: 'nothing-to-collect', gross: 0, fee: 0, net: 0, amount: 0 }
    const fee = Math.round(gross * COLLECT_FEE)
    const afterFee = Math.max(0, gross - fee)
    const lost = robbed ? Math.floor(afterFee * RUNNER.lost) : 0
    const net = Math.max(0, afterFee - lost)
    recordCleanEarnings(net)
    risk = Math.max(0, risk - Math.min(8, gross / 25_000))
    const events = []
    checkAchievements(events)
    save()
    return {
      ok: true,
      id: collectAll ? 'all' : id,
      gross,
      fee,
      feeRate: COLLECT_FEE,
      net,
      amount: net,
      ...(robbed ? { robbed: lost } : null),
      vault: Math.floor(vault),
      dirty: Math.floor(totalDirty()),
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function collect(id) {
    return collectWith(id)
  }

  function launder(pctOrAmount = 1) {
    if (typeof pctOrAmount !== 'number' || !Number.isFinite(pctOrAmount) || pctOrAmount <= 0) {
      return { ok: false, reason: 'invalid-amount' }
    }
    const available = Math.floor(totalDirty())
    if (available <= 0) return { ok: false, reason: 'no-dirty-cash' }
    const requested = pctOrAmount <= 1 ? Math.floor(available * pctOrAmount) : Math.floor(Math.min(available, pctOrAmount))
    if (requested <= 0) return { ok: false, reason: 'invalid-amount' }
    const gross = Math.floor(deductDirty(requested))
    if (gross <= 0) return { ok: false, reason: 'no-dirty-cash' }
    const p = perks()
    const feeRate = p.launderFeeRate
    const fee = Math.round(gross * feeRate)
    const net = Math.max(0, gross - fee)
    recordCleanEarnings(net, { isLaunder: true, grossLaundered: gross })
    risk = Math.max(0, risk - Math.min(18, gross / 15_000))
    const washTimeSec = p.launderRatePerMin > 0 ? Math.round((gross / (p.launderRatePerMin / 60)) * 100) / 100 : 0
    const events = []
    const xpGained = grantXp(Math.min(120, Math.max(5, Math.floor(gross / 2_000))), events)
    checkAchievements(events)
    save()
    return {
      ok: true,
      gross,
      fee,
      feeRate,
      net,
      amount: net,
      ratePerMin: p.launderRatePerMin,
      speedMult: p.launderSpeedMult,
      washTimeSec,
      vault: Math.floor(vault),
      dirty: Math.floor(totalDirty()),
      xpGained,
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function withdraw(amount, earn) {
    const avail = Math.floor(vault)
    let want
    if (amount === 'all') {
      want = avail
    } else if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
      want = Math.floor(amount)
    } else {
      return { ok: false, reason: 'invalid-amount' }
    }
    if (want <= 0) return { ok: false, reason: 'invalid-amount' }
    if (want > avail) return { ok: false, reason: 'insufficient-vault', vault: avail }
    const payout = safeCallEarn(earn, want, 'Empire vault withdrawal')
    if (!payout.ok) return { ok: false, reason: payout.reason, vault: avail }
    vault = Math.max(0, vault - payout.amount)
    save()
    return { ok: true, amount: payout.amount, vault: Math.floor(vault) }
  }

  // ---- on the street (opts.street) ---------------------------------------------------------------------------------
  // What can be taken out of a till: the wages of the week stay in it.
  const tillOf = (f) => Math.max(0, Math.floor(f.dirty - (street ? f.owed : 0)))
  const mine = (id) => (isSafeKey(id) && BUSINESS_MAP.has(id) && fronts.get(id).owned ? fronts.get(id) : null)
  // Who stands at the door of a front for a role: the same face until somebody is taken on.
  const atTheDoor = (id, role) => somebody(role, faces * 7 + BUSINESS_IDS.indexOf(id) * 131 + STAFF_ROLE_IDS.indexOf(role), 0, [...fronts.values()].flatMap((f) => f.people.map((p) => p.n)))
  // Done: what follows from it, and written.
  function done(result, events = []) {
    checkAchievements(events)
    save()
    return { ok: true, ...result, events }
  }

  // Emptied by himself: no fee. A small till is banked at once, a big one is a bag in the car (bankBag).
  function empty(id) {
    const f = mine(id)
    if (!f) return { ok: false, reason: 'not-owned' }
    const gross = tillOf(f)
    if (gross <= 0) return { ok: false, reason: 'nothing-to-collect', gross: 0 }
    f.dirty = Math.max(0, f.dirty - gross)
    risk = Math.max(0, risk - Math.min(8, gross / 25_000))
    const carried = gross >= COLLECT.bag || !!bag
    if (carried) bag = { id, n: (bag?.n ?? 0) + gross }
    else recordCleanEarnings(gross)
    return done({ id, gross, carried, vault: Math.floor(vault) })
  }
  // The bag is home, or what is left of it.
  function bankBag(share = 1) {
    if (!bag) return { ok: false, reason: 'no-bag' }
    const { n } = bag, net = Math.floor(n * clamp(finNum(share, 1), 0, 1))
    bag = null
    recordCleanEarnings(net)
    return done({ net, lost: n - net })
  }
  // Somebody is sent round: his tenth, and now and then he comes back with half of it.
  function runner(id = 'all', rng = defaultRng) {
    const robbed = rng() < RUNNER.odds, r = collectWith(id, { robbed })
    return { ...r, robbed: r.robbed ?? 0 }
  }

  function washInfo() {
    const p = perks(), rate = p.launderRatePerMin, holds = rate * WASH.hold
    const till = ownedFronts().reduce((n, f) => n + tillOf(f), Math.floor(stashDirty))
    return { n: Math.floor(washing.n), of: washing.of, rate, fee: p.launderFeeRate, holds, room: Math.max(0, Math.floor(holds - washing.n)), left: rate > 0 ? (washing.n / rate) * 60 : 0,
      till, express: Math.max(rate * WASH.express, WASH.least), expressFee: p.launderFeeRate + WASH.more, expressRest }
  }
  function takeTills(n) {
    let left = n
    const s = Math.min(stashDirty, left)
    stashDirty -= s
    left -= s
    for (const f of ownedFronts().sort((a, b) => b.dirty - a.dirty)) {
      const t = Math.min(tillOf(f), left)
      f.dirty -= t
      left -= t
    }
    return n - left
  }
  // Into the machine. take(n): where hot money comes from (it says how much it gave); without it the tills are emptied.
  function wash(n = Infinity, take = null) {
    if (!ownedFronts().length) return { ok: false, reason: 'not-owned' }
    const w = washInfo(), want = Math.floor(Math.min(n, w.room, take ? Infinity : w.till))
    if (!(want > 0)) return { ok: false, reason: w.room > 0 ? 'nothing-to-wash' : 'wash-full' }
    const got = nonNeg(take ? take(want) : takeTills(want))
    if (!(got > 0)) return { ok: false, reason: 'nothing-to-wash' }
    if (washing.n < 1) washing = { n: 0, of: 0, fee: 0 }
    washing.n += got
    washing.of += got
    return done({ gross: got, left: washInfo().left })
  }
  // The quick way: at once, for more.
  function express(n = Infinity, take = null) {
    const w = washInfo()
    if (!ownedFronts().length) return { ok: false, reason: 'not-owned' }
    if (expressRest > 0) return { ok: false, reason: 'resting', wait: expressRest }
    const want = Math.floor(Math.min(n, w.express, take ? Infinity : w.till))
    const gross = want > 0 ? Math.floor(nonNeg(take ? take(want) : takeTills(want))) : 0
    if (!gross) return { ok: false, reason: 'nothing-to-wash' }
    const fee = Math.ceil(gross * w.expressFee)
    expressRest = WASH.rest
    recordCleanEarnings(gross - fee, { isLaunder: true, grossLaundered: gross })
    const events = []
    grantXp(Math.min(120, Math.max(5, Math.floor(gross / 2_000))), events)
    return done({ gross, fee, net: gross - fee }, events)
  }

  function candidates(id) {
    const f = mine(id)
    return f ? STAFF_ROLES.filter((r) => f.staff[r.id] < r.max).map((r) => ({ role: r.id, cost: staffCost(id, r.id, f.staff[r.id]), person: atTheDoor(id, r.id) })) : []
  }
  function dismiss(id, n) {
    const f = mine(id), k = f ? f.people.findIndex((p) => p.n === n) : -1
    if (k < 0) return { ok: false, reason: 'nobody' }
    const [person] = f.people.splice(k, 1)
    f.staff[person.role] = Math.max(0, f.staff[person.role] - 1)
    faces++
    return done({ person })
  }
  // They know him better, or cost more from now on.
  function changed(id, n, { bond = 0, more = 0 } = {}) {
    const p = mine(id)?.people.find((x) => x.n === n)
    if (!p) return { ok: false, reason: 'nobody' }
    p.bond = clamp((p.bond ?? 0) + bond, 0, 3)
    p.more = clamp((p.more ?? 0) + more, 0, 2)
    return done({ person: { ...p } })
  }
  // Wages the till could not pay, out of his own pocket.
  function payWages(id, spend) {
    const f = mine(id), cost = f ? Math.ceil(f.owed) : 0
    if (!cost) return { ok: false, reason: 'nothing-owed' }
    const paid = safeCallSpend(spend, cost, 'Wages • ' + BUSINESS_MAP.get(id).name)
    if (!paid.ok) return { ok: false, reason: paid.reason, cost }
    f.owed = 0
    return done({ cost })
  }
  // Nobody was paid: the one who knows him least goes, and the rest let it be.
  function unpaid(id) {
    const f = mine(id), p = f && [...f.people].sort((a, b) => (a.bond ?? 0) - (b.bond ?? 0))[0]
    if (f) f.owed = 0
    return p ? dismiss(id, p.n) : { ok: false, reason: 'nobody' }
  }

  // What came of a text (CHOICES): yes is the first answer. A drive says how it went with won.
  function choose(event, id, yes, { spend = null, won = null } = {}) {
    const c = Object.hasOwn(CHOICES, event) ? CHOICES[event] : null, f = mine(id)
    if (!c || !f) return { ok: false, reason: 'invalid-event' }
    const spec = EVENT_MAP.get(event), sum = choiceSum(event, BUSINESS_MAP.get(id).cost, f.tier), out = []
    const nudge = (n) => { risk = clamp(risk + n, 0, 100) }
    const res = { event, id, sum, n: 0, cost: 0 }
    if (c.drive && yes) {
      if (event === 'rival-hijack') { res.n = won ? 0 : -deductDirtyFromFrontFirst(id, tillOf(f) * 0.4); nudge(won ? -8 : 8) }
      else if (won) { res.n = addDirty(sum, id); nudge(4) }
    } else if (event === 'heist-tip') res.n = addDirty(sellFor(sum), id)
    else if (event === 'black-market-drop') { res.n = addDirty(Math.round(sum / 2), id); nudge(spec.riskDelta) }
    else if (event === 'rival-hijack') { res.n = -deductDirtyFromFrontFirst(id, tillOf(f) * 0.4); nudge(8) }
    else if (yes) {
      const paid = safeCallSpend(spend, sum, spec.name + ' • ' + BUSINESS_MAP.get(id).name)
      if (!paid.ok) return { ok: false, reason: paid.reason, cost: sum }
      res.cost = paid.cost
      if (event === 'bribe-leak') applyEvent(spec, out)
    } else if (event !== 'bribe-leak') applyEvent(spec, out)
    return done(res, out)
  }

  // The part of a tick that only the street has.
  function tickStreet(step, out) {
    const owned = ownedFronts()
    if (expressRest > 0) expressRest = Math.max(0, expressRest - step)
    if (washing.n > 0) {
      const p = perks(), n = Math.min(washing.n, (p.launderRatePerMin / 60) * step), fee = n * p.launderFeeRate
      washing.n -= n
      washing.fee += fee
      recordCleanEarnings(n - fee, { isLaunder: true, grossLaundered: n })
      risk = Math.max(0, risk - Math.min(2, n / 15_000))
      if (washing.n < 1) {
        const { of, fee: kept } = washing
        vault += washing.n
        washing = { n: 0, of: 0, fee: 0 }
        grantXp(Math.min(120, Math.max(5, Math.floor(of / 2_000))), out)
        out.push(notify({ type: 'washed', gross: Math.round(of), fee: Math.round(kept) }))
      }
    }
    for (const f of owned) {
      if (f.staff.driver < SUPPLY.crew || f.supply || f.raid) continue
      f.crewWait -= step * (1 + bearing(f.people).crew)
      if (f.crewWait > 0) continue
      f.crewWait = SUPPLY.every
      const bonus = addDirty(supplyBonusOf(f) * SUPPLY.share, f.id)
      out.push(notify({ type: 'crew-supply', id: f.id, name: BUSINESS_MAP.get(f.id).name, bonus: Math.round(bonus), who: f.people.find((p) => p.role === 'driver') ?? null }))
    }
    if (owned.length && (payday -= step) <= 0) {
      payday = PAYDAY
      let paid = 0
      for (const f of owned) {
        const due = Math.ceil(f.owed)
        if (!due) continue
        if (f.dirty >= due) { f.dirty -= due; f.owed = 0; paid += due }
        else out.push(notify({ type: 'wages-short', id: f.id, name: BUSINESS_MAP.get(f.id).name, due, have: Math.floor(f.dirty) }))
      }
      if (paid) out.push(notify({ type: 'payday', paid }))
    }
  }

  // A load of supplies brought in: what it is worth on top of the doubled income.
  function supplyBonusOf(f) {
    const p = perks(), biz = BUSINESS_MAP.get(f.id), own = f.staff.driver * STAFF_MAP.get('driver').supplyBonus
    const base = biz.baseIncome * 3 * Math.pow(TIER_INCOME_MULT, f.tier - 1) * margin()
    // This front's own drivers are in p.supplyBonus already.
    return Math.round(base * (1 + own) * (1 + Math.max(0, p.supplyBonus - own)) * (1 + (street ? bearing(f.people).supply : 0)) * activeEventModifiers().supplyMult)
  }

  function startSupply(id) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned) return { ok: false, reason: 'not-owned' }
    if (f.supply) return { ok: false, reason: 'supply-active' }
    const startedAt = nowFn()
    f.supply = { startedAt }
    save()
    return {
      ok: true,
      id,
      name: BUSINESS_MAP.get(id).name,
      startedAt,
      boostSec: SUPPLY_BOOST_SEC,
      boostMult: SUPPLY_BOOST_MULT,
    }
  }

  // share: how much of the load is still there.
  function completeSupply(id, { share = 1 } = {}) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned) return { ok: false, reason: 'not-owned' }
    if (!f.supply) return { ok: false, reason: 'no-active-supply' }
    const biz = BUSINESS_MAP.get(id)
    const whole = clamp(finNum(share, 1), 0, 1)
    f.supply = null
    f.boostLeft = SUPPLY_BOOST_SEC * whole
    const bonus = Math.round(supplyBonusOf(f) * whole)
    addDirty(bonus, id)
    rollDay()
    daily.suppliesRun++
    lifetime.suppliesRun++
    const events = []
    const xpGained = grantXp(60 + biz.heat * 15 + f.staff.driver * 10, events)
    checkAchievements(events)
    save()
    return {
      ok: true,
      id,
      bonus,
      boostLeft: f.boostLeft,
      boostMult: SUPPLY_BOOST_MULT,
      xpGained,
      achievements: events.filter((e) => e.type === 'achievement'),
      events,
    }
  }

  function failSupply(id) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned) return { ok: false, reason: 'not-owned' }
    if (!f.supply) return { ok: false, reason: 'no-active-supply' }
    f.supply = null
    const riskAdded = 6
    risk = clamp(risk + riskAdded, 0, 100)
    lifetime.suppliesFailed++
    save()
    return { ok: true, id, riskAdded, risk }
  }

  function defendRaid(id, { won = false } = {}) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned || !f.raid) return { ok: false, reason: 'no-active-raid' }
    const biz = BUSINESS_MAP.get(id)
    const raid = f.raid
    f.raid = null
    rollDay()
    const events = []
    if (won === true) {
      daily.raidsWon++
      lifetime.raidsWon++
      raidWinStreak++
      bestRaidWinStreak = Math.max(bestRaidWinStreak, raidWinStreak)
      risk = Math.max(0, risk - 18)
      const bounty = Math.round(biz.baseIncome * 2 * Math.pow(TIER_INCOME_MULT, f.tier - 1) * margin())
      addDirty(bounty, id)
      const xpGained = grantXp(100 + biz.heat * 20, events)
      checkAchievements(events)
      const res = {
        ok: true,
        id,
        outcome: 'won',
        attacker: raid.attacker,
        bounty,
        lost: 0,
        raidWinStreak,
        xpGained,
        achievements: events.filter((e) => e.type === 'achievement'),
        events,
      }
      notify({ type: 'raid-resolved', id, outcome: 'won', attacker: raid.attacker, bounty, lost: 0 })
      save()
      return res
    }
    const lost = resolveRaidLoss(f, 0.3)
    daily.raidsLost++
    lifetime.raidsLost++
    raidWinStreak = 0
    notify({ type: 'raid-resolved', id, outcome: 'lost', attacker: raid.attacker, lost })
    save()
    return { ok: true, id, outcome: 'lost', attacker: raid.attacker, lost, raidWinStreak }
  }

  function payRaidBribe(id, spend) {
    if (!isSafeKey(id) || !BUSINESS_MAP.has(id)) return { ok: false, reason: 'invalid-business' }
    const f = fronts.get(id)
    if (!f.owned || !f.raid) return { ok: false, reason: 'no-active-raid' }
    const biz = BUSINESS_MAP.get(id)
    const raid = f.raid
    const demand = Math.max(0, Math.round(raid.demand * (1 - perks().fineDiscount)))
    const payment = safeCallSpend(spend, demand, `Raid payoff • ${biz.name}`)
    if (!payment.ok) return { ok: false, reason: payment.reason, demand }
    f.raid = null
    rollDay()
    daily.bribesPaid++
    lifetime.bribesPaid++
    risk = Math.max(0, risk - 25)
    const events = []
    const xpGained = grantXp(20, events)
    checkAchievements(events)
    notify({ type: 'raid-resolved', id, outcome: 'bribed', attacker: raid.attacker, paid: payment.cost })
    save()
    return { ok: true, id, outcome: 'bribed', attacker: raid.attacker, paid: payment.cost, risk, xpGained, events }
  }

  function tick(dt, { heat = 0, random } = {}) {
    const out = []
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) return out
    const totalDt = Math.min(dt, MAX_TICK_DT)
    const safeHeat = clamp(nonNeg(heat, 10), 0, 10)
    const rng = typeof random === 'function' ? random : defaultRng
    const safeRng = () => {
      const r = Number(rng())
      return Number.isFinite(r) ? clamp(r, 0, 0.999999) : 0.5
    }

    rollDay()
    let remaining = totalDt
    let mutated = false

    while (remaining > 0) {
      const step = Math.min(remaining, SIM_STEP_SEC)
      remaining -= step

      // 1. Passive income accrual & supply boost countdown.
      const owned = ownedFronts()
      for (const f of owned) {
        const biz = BUSINESS_MAP.get(f.id)
        const ratePerSec = frontIncomePerMin(f.id) / 60
        const maxStored = storageOf(f)
        if (ratePerSec > 0 && f.dirty < maxStored) {
          // Wages are a share of what came in, so they never come to more than that.
          if (street) f.owed += Math.min(ratePerSec * step, maxStored - f.dirty) * bearing(f.people).wage
          f.dirty = Math.min(maxStored, f.dirty + ratePerSec * step)
          mutated = true
        }
        if (f.boostLeft > 0) {
          f.boostLeft = Math.max(0, f.boostLeft - step)
          if (f.boostLeft === 0) {
            out.push(notify({ type: 'supply-boost-ended', id: f.id, name: biz.name }))
          }
          mutated = true
        }
      }

      // 2. Active event timers.
      for (let i = activeEvents.length - 1; i >= 0; i--) {
        activeEvents[i].left = Math.max(0, activeEvents[i].left - step)
        if (activeEvents[i].left <= 0) {
          activeEvents.splice(i, 1)
          mutated = true
        }
      }

      // 3. Risk accumulation / decay and raid spawn check.
      if (owned.length > 0) {
        const dirtyNow = totalDirty()
        const evMods = activeEventModifiers()
        const guardSpec = STAFF_MAP.get('guard')
        const acctSpec = STAFF_MAP.get('accountant')
        let heatContribution = 0
        let totalReduction = 0
        for (const f of owned) {
          const biz = BUSINESS_MAP.get(f.id)
          const tierRed = (f.tier - 1) * 0.08
          const guardRed = f.staff.guard * guardSpec.riskReduction
          const acctRed = f.staff.accountant * acctSpec.auditHeatReduction
          const localMult = clamp(1 - tierRed - guardRed - acctRed, 0.2, 1) * (street ? 1 + bearing(f.people).risk : 1)
          heatContribution += biz.heat * localMult
          totalReduction += f.staff.guard + f.staff.accountant
        }
        const dirtyPressure = Math.min(4, dirtyNow / 20_000)
        const pace = street ? RAID.slow : 1 // a raid is an evening's work there, not a line of text
        const baseRise = (safeHeat * 0.32 + dirtyPressure * 0.28 + heatContribution * 0.04) * evMods.riskMult
        if (safeHeat > 0 || dirtyNow > 500) {
          const decay = 0.08 + totalReduction * 0.02
          risk = clamp(risk + (baseRise - decay) * pace * step, 0, 100)
        } else {
          risk = clamp(risk - 0.25 * step, 0, 100)
        }
        mutated = true

        if (raidCooldown > 0) raidCooldown = Math.max(0, raidCooldown - step)
        const hasActiveRaid = owned.some((f) => f.raid !== null)
        if (!hasActiveRaid && raidCooldown <= 0 && risk >= RAID_TRIGGER_RISK && (!street || street.calm())) {
          const chance = clamp(((risk - (RAID_TRIGGER_RISK - 5)) / 35) * (step / 25), 0.02, 0.95)
          if (safeRng() < chance) {
            spawnRaid(safeHeat, safeRng, out)
          }
        }
      }

      // 4. Existing raids countdown & expiry.
      for (const f of owned) {
        if (!f.raid || heldRaid === f.id) continue
        f.raid.left = Math.max(0, f.raid.left - step)
        mutated = true
        if (f.raid.left <= 0) {
          const raid = f.raid
          f.raid = null
          const guardSpec = STAFF_MAP.get('guard')
          const autoOdds = f.staff.guard > 0
            ? Math.min(0.92, f.staff.guard * guardSpec.autoDefendOdds + (f.tier - 1) * 0.05 + (street ? bearing(f.people).odds : 0))
            : 0
          if (f.staff.guard > 0 && safeRng() < autoOdds) {
            daily.raidsWon++
            lifetime.raidsWon++
            lifetime.guardsHeld++
            raidWinStreak++
            bestRaidWinStreak = Math.max(bestRaidWinStreak, raidWinStreak)
            out.push(notify({
              type: 'raid-expired',
              id: f.id,
              ...(raid.rival && { rival: raid.rival }),
              outcome: 'held',
              attacker: raid.attacker,
              guards: f.staff.guard,
              lost: 0,
              autoDefendOdds: Math.round(autoOdds * 1000) / 1000,
            }))
          } else {
            const lost = resolveRaidLoss(f, 0.35)
            daily.raidsLost++
            lifetime.raidsLost++
            raidWinStreak = 0
            out.push(notify({
              type: 'raid-expired',
              id: f.id,
              outcome: 'lost',
              attacker: raid.attacker,
              guards: f.staff.guard,
              lost,
              autoDefendOdds: Math.round(autoOdds * 1000) / 1000,
            }))
          }
        }
      }

      if (street) tickStreet(step, out)

      // 5. Dynamic street event roll.
      if (owned.length > 0) {
        eventCooldown = Math.max(0, eventCooldown - step)
        if (eventCooldown <= 0 && (!street || street.calm())) {
          eventCooldown = street ? EVENT_GAP : EVENT_INTERVAL_SEC
          const pickIdx = Math.min(EVENTS.length - 1, Math.floor(safeRng() * EVENTS.length))
          const spec = EVENTS[pickIdx]
          // Half of them are a text that wants an answer first (choose).
          if (street && Object.hasOwn(CHOICES, spec.id)) {
            const f = owned[Math.min(owned.length - 1, Math.floor(safeRng() * owned.length))]
            out.push(notify({ type: 'choice', event: spec.id, id: f.id, name: BUSINESS_MAP.get(f.id).name, sum: choiceSum(spec.id, BUSINESS_MAP.get(f.id).cost, f.tier) }))
          } else applyEvent(spec, out)
          mutated = true
        }
      }
    }

    checkAchievements(out)
    // Income trickles in every frame. That is written every SAVE_EVERY seconds (and when a panel opens or the
    // page closes, by world.js); anything that happened is written at once.
    unsavedFor += totalDt
    if (out.length > 0 || (mutated && unsavedFor >= (street ? 15 : SAVE_EVERY))) save()
    return out
  }

  function snapshot() {
    rollDay()
    const rankInfo = rankForXp(xp)
    const p = perks()
    const frontList = BUSINESSES.map((biz) => {
      const f = fronts.get(biz.id)
      const rate = f.owned ? incomePerMin(biz.id) : 0
      const nextUpgrade = f.owned && f.tier < MAX_TIER ? upgradeCost(biz.id, f.tier) : null
      const staffState = {}
      const staffCosts = {}
      for (const role of STAFF_ROLES) {
        const count = f.staff[role.id]
        staffState[role.id] = count
        staffCosts[role.id] = f.owned && count < role.max ? staffCost(biz.id, role.id, count) : null
      }
      return {
        id: biz.id,
        name: biz.name,
        suburb: biz.suburb,
        crew: biz.crew,
        cost: biz.cost,
        baseIncome: biz.baseIncome,
        heat: biz.heat,
        perkLabel: biz.perkLabel,
        owned: f.owned,
        tier: f.tier,
        maxTier: MAX_TIER,
        dirty: Math.floor(f.dirty),
        dirtyExact: Math.round(f.dirty * 100) / 100,
        incomePerMin: rate,
        nextUpgradeCost: nextUpgrade,
        staff: staffState,
        staffCosts,
        boostLeft: Math.round(f.boostLeft * 100) / 100,
        supplyActive: f.supply !== null,
        ...(street && {
          people: f.people.map((p) => ({ ...p })), owed: Math.floor(f.owed), till: tillOf(f), holds: storageOf(f), wagePerMin: Math.round(rate * bearing(f.people).wage),
          odds: holdOdds(f.staff.guard, f.tier, bearing(f.people).odds), crewLeft: f.owned && f.staff.driver >= SUPPLY.crew ? f.crewWait : null, supplyBonus: f.owned ? supplyBonusOf(f) : 0,
        }),
        raid: f.raid
          ? {
              attacker: f.raid.attacker,
              attackerName: f.raid.attackerName,
              demand: f.raid.demand,
              left: Math.round(f.raid.left * 100) / 100,
              deadline: f.raid.deadline,
              ...(f.raid.rival && { rival: f.raid.rival }),
            }
          : null,
      }
    })
    const activeRaids = frontList.filter((f) => f.raid !== null).map((f) => ({
      type: 'raid',
      id: f.id,
      name: f.name,
      suburb: f.suburb,
      ...f.raid,
    }))
    const eventList = activeEvents.map((ev) => {
      const spec = EVENT_MAP.get(ev.id)
      return {
        id: ev.id,
        name: spec.name,
        subtitle: spec.subtitle,
        duration: spec.duration,
        left: Math.round(ev.left * 100) / 100,
        modifiers: { ...spec.modifiers },
      }
    })
    const achList = ACHIEVEMENTS.map((a) => ({
      id: a.id,
      name: a.name,
      text: a.text,
      bonus: a.bonus,
      xp: a.xp,
      unlocked: unlockedAchievements.has(a.id),
      unlockedAt: unlockedAchievements.get(a.id) ?? null,
    }))

    return {
      stored,
      dirty: Math.floor(totalDirty()),
      dirtyExact: Math.round(totalDirty() * 100) / 100,
      stashDirty: Math.floor(stashDirty),
      vault: Math.floor(vault),
      risk: Math.round(risk * 100) / 100,
      xp: Math.floor(xp),
      rank: rankInfo.title,
      nextRank: rankInfo.nextRank,
      ownedCount: frontList.filter((f) => f.owned).length,
      incomePerMin: incomePerMin(),
      launderRatePerMin: p.launderRatePerMin,
      launderFeeRate: p.launderFeeRate,
      fronts: frontList,
      activeRaids,
      activeEvents: eventList,
      achievements: achList,
      unlockedAchievementIds: [...unlockedAchievements.keys()],
      perks: p,
      ...(street && { wash: washInfo(), bag: bag && { ...bag }, payday, away }),
      ledger: {
        day: daily.day,
        earnings: Math.floor(daily.earnings),
        laundered: Math.floor(daily.laundered),
        raidsWon: daily.raidsWon,
        raidsLost: daily.raidsLost,
        suppliesRun: daily.suppliesRun,
        eventsTriggered: daily.eventsTriggered,
        bribesPaid: daily.bribesPaid,
        xp: Math.floor(xp),
        rank: rankInfo.title,
        nextRank: rankInfo.nextRank,
        raidWinStreak,
        bestRaidWinStreak,
        lifetime: {
          earnings: Math.floor(lifetime.earnings),
          cleanEarned: Math.floor(lifetime.cleanEarned),
          laundered: Math.floor(lifetime.laundered),
          raidsWon: lifetime.raidsWon,
          raidsLost: lifetime.raidsLost,
          guardsHeld: lifetime.guardsHeld,
          suppliesRun: lifetime.suppliesRun,
          suppliesFailed: lifetime.suppliesFailed,
          eventsTriggered: lifetime.eventsTriggered,
          bribesPaid: lifetime.bribesPaid,
        },
      },
    }
  }

  function reset() {
    clearState()
    try {
      if (typeof store.removeItem === 'function') {
        store.removeItem(EMPIRE_KEY)
      }
    } catch {}
    save()
    return snapshot()
  }

  const empire = {
    onchange: null,
    get stored() {
      return stored
    },
    get dirty() {
      return Math.floor(totalDirty())
    },
    get vault() {
      return Math.floor(vault)
    },
    get risk() {
      return Math.round(risk * 100) / 100
    },
    buy,
    upgrade,
    hire,
    collect,
    launder,
    withdraw,
    startSupply,
    completeSupply,
    failSupply,
    defendRaid,
    payRaidBribe,
    triggerEvent,
    tick,
    perks,
    incomePerMin,
    snapshot,
    save,
    reset,
    ...(street && {
      rules: street, empty, bankBag, runner, wash, express, candidates, dismiss, changed, payWages, unpaid, choose,
      // The clock of a raid stands still while he is at it; 'now' brings its end forward: left to the guards.
      holdRaid(id) { heldRaid = id },
      leaveRaid(id) { const f = mine(id); if (f?.raid) f.raid.left = Math.min(f.raid.left, 1) },
      owns: (id) => !!mine(id),
      carrying: () => bag && { ...bag },
      owned: () => ownedFronts().map((f) => f.id),
      // What came in while the game was closed, told once.
      takeAway() { const a = away; away = null; return a },
    }),
  }

  load()
  return empire
}
