// Comprehensive tests for Package C: Tactical Tech Mk1-Mk3, KSS On-Duty Patrol & Double-Agent Loop,
// Interactive Courtroom & 3-Verb Pound, Corruption/IPID/e-Tag/Precinct Lockdowns, and
// Weapon Mods, Multi-Scenario Hijacks, Hero Perks, Convoy Heist & 3-Way VIP Dossier Choices.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'

import {
  GADGET_SLOTS, MAX_TIER, TIER_LABELS, slotOf, gadgetSpec,
  createTacticalStore, createTacticalRuntime, TACTICAL_KEY,
} from '../public/tactical.js'
import { createSearch, createDescription, RING } from '../public/search.js'
import { createManhunt } from '../public/manhunt.js'
import { createHoldup, settleDyeCash, DYE_FENCE_FEE } from '../public/holdups.js'
import { createBlueSide, KESTREL_LOANER, TIP_NETWORKS } from '../public/blueside.js'
import { createPatrol, PATROL_TYPES, TIP_CHOICES, tipOffer } from '../public/bluework.js'
import { createFaces, FACES, NEMESIS_FROM, NEMESIS_PAIRS, pairOf, blueRecognition, pairCallout } from '../public/kssfaces.js'
import {
  createCourt, availableCards, weigh, createParcelTracker, parcelRule,
  MAX_CARDS, PROSECUTOR_PRICE, TOW_VEHICLES, POUND_TOW_FEE,
} from '../public/court.js'
import { PARCELS, CARD_LINES, hearingScene } from '../public/courtwords.js'
import {
  BRIBE_TIERS, IPID, PROSECUTOR_UNLOCK_PRICE, negotiate, contacts,
  createCorruption, createTraps, TRAP,
} from '../public/corruption.js'
import { createGantry, ETAG, CLONED_ETAG } from '../public/gantry.js'
import { createPrecincts, stationsOf, LOCKDOWN, WIPE_LOG, FAVOURS } from '../public/precincts.js'
import { createGun, WEAPON_MODS, SCARE } from '../public/gunplay.js'
import { createGunwork, AIM } from '../public/gunwork.js'
import { createHijack, SCENARIOS, FAKE_SCANNER_BONUS } from '../public/hijack.js'
import { createCrimes, CRIMES, HERO_PERKS, heroPerks, ROADSIDE_PATCH_HEAL, KEY as HERO_KEY } from '../public/crimes.js'
import { createBlueLights, DOSSIER_BUYERS, dossierPromptOptions, resolveDossierChoice } from '../public/bluelights.js'
import { City } from '../public/roam.js'
import { createWalkers } from '../public/walkers.js'
import { createBubbles } from '../public/reactions.js'

const mem = (seed = {}) => {
  const m = new Map(Object.entries(seed))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const purse = (cash = 250000) => ({
  cash,
  spent: [],
  spend(n, label = '') {
    if (n > this.cash) return false
    this.cash -= n
    this.spent.push([n, label])
    return true
  },
})

// =================================================================================================
// UPGRADE 1: Dual-Slot Upgradeable Tactical Tech Mk1–Mk3 + Cross-System Wiring
// =================================================================================================

test('1a. Tactical store supports dual slots (defensive + offensive), Mk1->Mk2->Mk3 upgrades, and legacy single-slot saves', () => {
  // Backwards-compatible v1 single-slot save loads cleanly at Mk1.
  const legacyStorage = mem({ [TACTICAL_KEY]: JSON.stringify({ version: 1, owned: ['none', 'jammer', 'emp'] }) })
  const legacy = createTacticalStore(legacyStorage)
  assert.equal(legacy.owns('jammer'), true)
  assert.equal(legacy.tier('jammer'), 1)
  assert.equal(legacy.tier('emp'), 1)
  assert.deepEqual(legacy.slots, { defensive: 'none', offensive: 'none' })

  // Buy, auto-equip into matching slot, and upgrade Mk1 -> Mk2 -> Mk3.
  const s = mem(), w = purse(500000), store = createTacticalStore(s)
  assert.equal(slotOf('jammer'), 'defensive')
  assert.equal(slotOf('emp'), 'offensive')
  assert.ok(GADGET_SLOTS.defensive.includes('flipper') && GADGET_SLOTS.offensive.includes('overdrive'))

  assert.equal(store.buy('jammer', w).tier, 1)
  assert.equal(store.buy('emp', w).tier, 1)
  assert.deepEqual(store.slots, { defensive: 'jammer', offensive: 'emp' })
  assert.equal(store.equip('defensive', 'emp').reason, 'slot', 'cannot put offensive gadget in defensive slot')

  const u2 = store.upgrade('jammer', w)
  assert.equal(u2.ok, true)
  assert.equal(u2.tier, 2)
  assert.equal(u2.label, 'Mk2')
  const u3 = store.upgrade('jammer', w)
  assert.equal(u3.ok, true)
  assert.equal(u3.tier, MAX_TIER)
  assert.equal(store.upgrade('jammer', w).reason, 'max')

  // Persists tiers and dual slots across reloads.
  const reloaded = createTacticalStore(s)
  assert.equal(reloaded.tier('jammer'), 3)
  assert.equal(reloaded.tier('emp'), 1)
  assert.deepEqual(reloaded.slots, { defensive: 'jammer', offensive: 'emp' })
  assert.equal(gadgetSpec('jammer', 3).tierLabel, TIER_LABELS[3])
})

test('1b. Dual-slot runtime fires Defensive & Offensive independently + Jammer Mk2/3 net blind, Kluis alarm delay & search ring stall', () => {
  const s = mem(), store = createTacticalStore(s)
  store.grant('jammer', 3)
  store.grant('emp', 3)
  store.equip('defensive', 'jammer')
  store.equip('offensive', 'emp')

  const rt = createTacticalRuntime({ store, random: () => 0.1 })
  const search = createSearch()
  let netReset = 0
  const chase = {
    heat: 5, meter: 0.5, seen: false, jammed: 0, blind: 0, search,
    air: { on: true, sees: true, x: 20, z: 0, rest: 0 },
    plays: { now: { id: 'net' }, reset() { netReset++ } },
    stinger: { x: 0, z: -40, hit: false },
    block: { x: 0, z: -55, hit: false },
    units: [{ role: 0, car: { x: 50, z: 0, vx: 20, vz: 0, speed: 20 } }],
  }
  const car = { x: 0, z: 0, speed: 22 }
  const holdup = createHoldup('cash')

  // Fire Defensive slot (Jammer Mk3): blinds helicopter net, delays Kluis alarm 20s, stalls search ring!
  const jr = rt.activateSlot('defensive', { chase, car, holdup, search })
  assert.equal(jr.ok, true)
  assert.equal(jr.tier, 3)
  assert.equal(jr.netBlinded, true)
  assert.equal(jr.alarmDelayed, 20)
  assert.equal(jr.ringStalled, 18)
  assert.equal(chase.air.sees, false)
  assert.equal(netReset, 1)
  assert.equal(holdup.alarmDelayed, true)

  // Verify Kluis alarm stays silent during the 20s jam window, then fires after 20s.
  const tgs = { van: { x: 15, z: 0, speed: 12 }, escort: { x: 30, z: 0, speed: 12 } }
  for (let i = 0; i < 15; i++) {
    const evs = holdup.frame(1, { car, targets: tgs })
    assert.ok(!evs.some((e) => e.type === 'holdup-alarm'), 'alarm must remain jammed')
  }
  let fired = false
  for (let i = 0; i < 8; i++) if (holdup.frame(1, { car, targets: tgs }).some((e) => e.type === 'holdup-alarm')) fired = true
  assert.equal(fired, true, 'alarm triggers once 20s jam expires')

  // Verify search.js ring does not expand while stalled by Jammer Mk3.
  search.step(0.1, true, false, { x: 0, z: 0, h: 0, vx: 0, vz: -20, speed: 20 }, chase)
  for (let i = 0; i < 20; i++) search.step(0.1, false, false, { x: 0, z: 0, h: 0, vx: 0, vz: -20, speed: 20 }, chase)
  assert.equal(search.state, 'search')
  const rBefore = search.ring.r
  for (let i = 0; i < 30; i++) search.step(0.1, false, false, { x: 0, z: 0, h: 0, vx: 0, vz: -20, speed: 20 }, chase)
  assert.equal(search.ring.r, rBefore, 'search ring frozen while jammed by Mk3')
  assert.equal(rBefore, RING.start)

  // Fire Offensive slot (EMP Mk3) AT THE SAME TIME while Defensive Jammer is active!
  const er = rt.activateSlot('offensive', { chase, car })
  assert.equal(er.ok, true)
  assert.equal(er.spikesCleared, 2, 'neutralizes stinger + roadblock spikes')
  assert.equal(er.affected, 1, 'wide-arc 65m hits unit at 50m')
  assert.equal(chase.stinger, null)
  assert.equal(chase.block.hit, true)
  assert.equal(rt.statuses().defensive.state, 'active')
  assert.equal(rt.statuses().offensive.state, 'active')
})

test('1c. Smoke Mk2/3 blind-spins close pursuers; Plate Flipper Mk2/3 syncs manhunt APB & 10s gantry spoof', () => {
  // Smoke Mk3 triggers blind-spin on close pursuer.
  const rtSmoke = createTacticalRuntime(() => 'smoke', { getTier: () => 3, random: () => 0.2 })
  const pursuer = { role: 0, car: { x: 15, z: 0, vx: 20, vz: 0, speed: 20, w: 0 } }
  const sr = rtSmoke.activate({ chase: { blind: 0, seen: true, units: [pursuer] }, car: { x: 0, z: 0 } })
  assert.equal(sr.ok, true)
  assert.equal(sr.spunUnits, 1)
  assert.equal(pursuer.smokeSpun, true)
  assert.ok(Math.abs(pursuer.car.w) >= 3)

  // Plate Flipper Mk3 syncs manhunt + search + description APB + gantry 10s spoof.
  const s = mem()
  const gantry = createGantry(s)
  const search = createSearch()
  const wanted = createDescription(s)
  const orig = { vehicle: 2, paint: 4, plate: 'OLD11GP' }
  search.now = { ...orig }
  wanted.put(orig, 10)
  for (let i = 0; i < 4; i++) search.step(1, true, true, { x: 0, z: 0, h: 0, vx: 0, vz: -10, speed: 10 }, { heat: 4, seen: true, units: [] })
  assert.deepEqual(search.known, orig)
  // Repaint already changed paint -> flipping plate clears search!
  search.now.paint = 1
  for (let i = 0; i < 20; i++) search.step(0.1, false, false, { x: 0, z: 0, h: 0, vx: 0, vz: -10, speed: 10 }, { heat: 4, seen: false, units: [] })

  const rtFlip = createTacticalRuntime(() => 'flipper', { getTier: () => 3 })
  const controls = { plateText: 'OLD11GP' }
  const chase = { heat: 4, meter: 0.7, seen: false, search }
  const fr = rtFlip.activate({ chase, controls, search, wanted, gantry })
  assert.equal(fr.ok, true)
  assert.equal(fr.manhuntSynced, true)
  assert.equal(fr.gantrySpoof, 10)
  assert.equal(search.state, 'cold', 'plate + paint change drops search to cold immediately')
  assert.equal(wanted.get(11), null, 'Mk3 flipper scrubs full APB out of sight')
  assert.equal(gantry.spoofing, true)
  assert.equal(gantry.pass(30, 12).mode, 'spoofed')
  assert.equal(gantry.pass(30, 12).fee, 0)

  // Verify manhunt.onPlateFlip wires cleanly as well.
  const el = () => ({ id: '', hidden: true, append() {}, after() {}, remove() {} })
  const mh = createManhunt({
    mission: null, storage: s, random: () => 0.5, calendar: { total: 20, day: 1 },
    chase: { heat: 3, seen: false, units: [] }, car: { x: 0, z: 0, speed: 0, dark: false },
    build: { vehicle: 2, paint: 1 }, controls: { plateProv: 'GP', plateText: 'AA11BB' },
    plates: { plate: '', on: false }, wallet: { cash: 9999 }, city: { blocked: () => false },
    el, $: () => el(), money: (n) => 'R' + n, setHidden() {}, setText() {}, setCls() {},
    deeds: { count: () => 1, add() {} }, say() {}, sayNow() {}, features: { get: () => null, tune: (w, v) => v },
    patrolNear: () => false, raiseChase() {}, pay() {}, charge: () => true, fame: { scanner: false }, streetMult: { mult: 1 },
  })
  const mres = mh.onPlateFlip('ZZ99ZZ', { tier: 3 })
  assert.equal(mres.plate, 'ZZ99ZZ')
  assert.equal(mh.spoofing, true)
  assert.equal(mh.tune('toll', 25), 0)
})

// =================================================================================================
// UPGRADE 2: KSS On-Duty Free Patrol, Double-Agent Tips, Rank 5 Kestrel Loaner & Nemesis Pairs
// =================================================================================================

test('2a. KSS On-Duty Free Patrol flags speeders, stolen cars, and crimes -> pays KSS pay, cools heat, drops suspicion', () => {
  const side = createBlueSide(mem())
  side.join('court')
  side.suspect('crew')
  side.suspect('crew')
  const susBefore = side.suspicion
  assert.equal(susBefore, 24)

  const patrol = createPatrol({ random: () => 0.1 })
  const car = { x: 0, z: 0, speed: 2 }
  const traffic = { n: 1, x: [0], z: [-40], v: [24], kind: [1], wrecked: [0] }

  // Dash light off -> nothing flagged.
  assert.equal(patrol.step(0.25, { active: false, car, traffic }), null)
  // Dash light ON -> flags speeder!
  const flag = patrol.step(0.25, { active: true, car, traffic })
  assert.equal(flag.event, 'flagged')
  assert.equal(flag.target.kind, 'speeder')
  assert.equal(PATROL_TYPES.speeder.heatCool, 8)

  // Pull up close and slow them down until intercepted.
  traffic.z[0] = -10
  let result = null
  for (let i = 0; i < 40 && !result; i++) {
    result = patrol.step(0.25, { active: true, car, traffic })
  }
  assert.equal(result?.event, 'intercepted')
  assert.equal(result.kind, 'speeder')
  assert.ok(result.pay >= 900)
  assert.equal(result.heatCool, 8)

  const recorded = side.patrolDone('speeder')
  assert.equal(recorded.ok, true)
  assert.equal(recorded.patrols, 1)
  assert.equal(side.suspicion, susBefore - 4)

  // Crime intercept test.
  const patrol2 = createPatrol({ random: () => 0.5 })
  const liveCrime = { key: 'c1', x: 10, z: -20, phase: 'on', good: false, def: { title: 'Hijacking' } }
  const f2 = patrol2.step(0.25, { active: true, car, crimes: { live: [liveCrime] } })
  assert.equal(f2.event, 'flagged')
  assert.equal(f2.target.kind, 'crime')
  liveCrime.phase = 'over'; liveCrime.good = true
  const done2 = patrol2.step(0.25, { active: true, car, crimes: { live: [liveCrime] } })
  assert.equal(done2.event, 'intercepted')
  assert.equal(done2.kind, 'crime')
})

test('2b. Double-agent sellTip targets Ghost Plates vs The Ledger (+rush bonus) & Rank 5 unlocks Kestrel loaner', () => {
  const s = mem(), side = createBlueSide(s)
  side.join('court')
  assert.equal(side.loanerAvailable(), false)

  // Tip targeting Ghost Plates vs The Ledger.
  assert.equal(TIP_CHOICES.length, 2)
  const t1 = side.tip(100, { network: 'ghost', rush: false })
  assert.equal(t1.ok, true)
  assert.equal(t1.target.id, TIP_NETWORKS.ghost.id)
  assert.equal(t1.standingGain, 8)
  assert.equal(t1.pay, 5000)

  const t2 = side.tip(1400, { network: 'ledger', rush: true })
  assert.equal(t2.ok, true)
  assert.equal(t2.target.id, TIP_NETWORKS.ledger.id)
  assert.equal(t2.standingGain, 12)
  assert.ok(t2.rushBonus > 0 && t2.pay === t2.basePay + t2.rushBonus)
  assert.equal(tipOffer(5, 'ledger', true).pay, 54000)

  // Rank 5 Task Force Liaison unlocks Kestrel loaner.
  for (let i = 0; i < 20; i++) side.done('kss-ride')
  assert.equal(side.rank(), 5)
  assert.equal(side.loanerAvailable(), true)
  assert.equal(side.perks().kestrelLoaner, true)
  assert.equal(side.summary().kestrelLoaner, true)
  assert.equal(KESTREL_LOANER.vehicle, 7)
})

test('2c. kssfaces.js 2-Officer Nemesis Pairs at 5+ stars recognize Blue-Side status', () => {
  assert.equal(NEMESIS_FROM, 5)
  assert.equal(NEMESIS_PAIRS.length, 5)
  assert.equal(pairOf('nkuna').partnerId, 'botha')

  const faces = createFaces(mem(), { random: () => 0.01 })
  const u1 = { kind: 'patrol', role: 0, car: { x: 0, z: 0 } }
  const u2 = { kind: 'patrol', role: 0, car: { x: 25, z: 0 } }

  // Below 5 stars -> no nemesis pair.
  assert.equal(faces.joinPair([u1, u2], 4, 10), null)

  // At 5+ stars -> pairs both officers and injects Blue-Side recognition callout!
  const pair = faces.joinPair([u1, u2], 5, 10, { blueside: { joined: true, rank: 5, suspicion: 60 } })
  assert.ok(pair)
  assert.equal(pair.primary.id, 'nkuna')
  assert.equal(pair.partner.id, 'botha')
  assert.equal(u1.face, 'nkuna')
  assert.equal(u2.face, 'botha')
  assert.equal(u2.partner, true)
  assert.match(pair.callout, /Handbrake & Kerbs/)
  assert.match(pair.blueLine, /Task force liaison/i)

  const blueLineMid = blueRecognition(FACES[3], { joined: true, rank: 2, suspicion: 15 })
  assert.match(blueLineMid, /Hendricks/)
  assert.equal(blueRecognition(FACES[3], { joined: false }), null)
  assert.match(pairCallout(FACES[0], FACES[1], { joined: true, rank: 2, suspicion: 55 }), /both sides/i)
})

// =================================================================================================
// UPGRADE 3: Interactive Courtroom Defence Cards, Mechanical Community Service & 3-Verb Pound
// =================================================================================================

test('3a. Courtroom Defence Cards (max 2) modify magistrate score, support Hero/Mokoena/Corkboard/Prosecutor, and Minister Immunity', () => {
  const s = mem(), court = createCourt(s, { random: () => 0.5 })
  court.book({ stars: 4, hours: 10 })
  court.settle('bail', 10)

  const f = {
    early: 0.5, docket: 2, shootings: 0, shots: 0, damage: 0.2, blood: 'sober',
    hero: 3, blueJoined: true, blueRank: 4, blueSuspicion: 20, emptyCorners: 4,
    prosecutorContact: true, cash: 50000,
  }
  const avail = availableCards(f)
  assert.equal(avail.length, 4)
  assert.ok(avail.every((c) => c.can))
  assert.equal(avail.find((c) => c.id === 'hero_letters').bonus, 15, 'Rank 4 Hero character witness = +15')
  assert.equal(avail.find((c) => c.id === 'mokoena_word').bonus, 20)
  assert.equal(avail.find((c) => c.id === 'missing_evidence').bonus, 16)
  assert.equal(avail.find((c) => c.id === 'bent_prosecutor').bonus, 22)

  // Playing 3 cards caps at MAX_CARDS (2).
  const base = weigh(f, 'silent').score
  const withCards = weigh({ ...f, cards: ['hero_letters', 'missing_evidence', 'bent_prosecutor'] }, 'silent')
  assert.equal(withCards.playedCards.length, MAX_CARDS)
  assert.equal(withCards.score, Math.min(100, base + 15 + 16))

  // Bent prosecutor card carries bribe cost and IPID Watch heat.
  const bentCard = weigh({ ...f, cards: ['bent_prosecutor', 'mokoena_word'] }, 'silent')
  assert.equal(bentCard.effects.bribeCost, PROSECUTOR_PRICE)
  assert.equal(bentCard.effects.ipid, 18)
  assert.equal(bentCard.effects.suspicion, 10)

  // Hearing scene includes card dialogue lines.
  const sc = hearingScene({ stars: 4, lawyer: true, plea: 'silent', verdict: 'dismissed', court: 'Protea', cards: ['hero_letters', 'missing_evidence'] })
  assert.ok(sc.lines.some(([, txt]) => txt === CARD_LINES.hero_letters[1]))
  assert.ok(sc.lines.some(([, txt]) => txt === CARD_LINES.missing_evidence[1]))

  // Minister Immunity forces instant dismissal with 0 fine.
  court.grantImmunity(1)
  assert.equal(court.immunity, 1)
  const v = court.hear({ ...f, docket: 5, blood: 'drunk', damage: 0.9 }, 'immunity', court.case.due)
  assert.equal(v.id, 'dismissed')
  assert.equal(v.immunityUsed, true)
  assert.equal(v.fine, 0)
  assert.equal(court.immunity, 0)
})

test('3b. Community Service PARCELS enforce real driving rules (soup spill limit, shoes speed cap, medicine timer)', () => {
  const soup = PARCELS.find((p) => p.id === 'soup')
  const shoes = PARCELS.find((p) => p.id === 'shoes')
  const med = PARCELS.find((p) => p.id === 'medicine')
  assert.ok(soup && shoes && med)
  assert.ok(parcelRule(med).timeScale < 0.8, 'medicine round has stricter timer')

  // Soup pot fails after 3 hard brake jolts.
  const stSoup = createParcelTracker(soup)
  let res = stSoup.step(0.1, { speed: 15 })
  for (let i = 0; i < 3; i++) {
    stSoup.step(0.5, { speed: 15 })
    stSoup.step(0.5, { speed: 15 }) // clear 0.8s jolt cooldown
    res = stSoup.step(0.1, { speed: 5 }) // decel = 100 m/s^2 > 9.5
  }
  assert.equal(res.failed, true)
  assert.match(res.reason, /soup/i)

  // School shoes fails after sustained speeding over 65 km/h (~18.1 m/s).
  const stShoes = createParcelTracker(shoes)
  for (let t = 0; t < 4; t += 0.5) res = stShoes.step(0.5, { speed: 24 })
  assert.equal(res.failed, true)
  assert.match(res.reason, /65 km\/h/)
})

test('3c. Impound Pound supports Daytime Guard Bribe (IPID risk + sting) and Tow-Truck Bluff (bakkie bonus)', () => {
  const court = createCourt(mem(), { random: () => 0.5 })
  court.impound(2, 100000, 10)
  assert.equal(court.holds(2), true)

  // Guard bribe blocked at night.
  assert.equal(court.bribeRelease(2, 22).reason, 'night')
  // Guard bribe sting triggers on low roll with high IPID.
  const stung = court.bribeRelease(2, 12, { ipid: 80, random: () => 0.05 })
  assert.equal(stung.ok, false)
  assert.equal(stung.outcome, 'sting')
  assert.equal(court.holds(2), true)
  // Guard bribe succeeds in daytime with clean roll.
  const bribed = court.bribeRelease(2, 12, { ipid: 0, random: () => 0.9 })
  assert.equal(bribed.ok, true)
  assert.equal(bribed.outcome, 'released')
  assert.equal(bribed.ipidGain, 15)
  assert.equal(court.holds(2), false)

  // Tow-Truck Bluff: bakkie (TOW_VEHICLES[0]) succeeds at 0.70 while regular coupe fails at 0.70.
  court.impound(4, 150000, 14)
  const failedNonTow = court.towBluff(4, { vehicleDriving: 2, random: () => 0.7 })
  assert.equal(failedNonTow.ok, false)
  assert.equal(failedNonTow.outcome, 'busted')
  assert.equal(court.holds(4), true)

  const okTow = court.towBluff(4, { vehicleDriving: TOW_VEHICLES[0], random: () => 0.7 })
  assert.equal(okTow.ok, true)
  assert.equal(okTow.outcome, 'bluffed')
  assert.equal(okTow.price, POUND_TOW_FEE)
  assert.equal(court.holds(4), false)
})

// =================================================================================================
// UPGRADE 4: Corruption Negotiation, IPID Watch, Bent Prosecutor, e-Tag & Precinct Lockdowns
// =================================================================================================

test('4a. Corruption 3-tier negotiation, IPID Watch sting risk, Bent Prosecutor Lv4, and speed trap scanner/bluff', () => {
  const low = negotiate({ heat: 2, tier: 'lowball' })
  const fair = negotiate({ heat: 2, tier: 'fair' })
  const intimWeak = negotiate({ heat: 2, tier: 'intimidate', repLevel: 0, armed: false })
  const intimStrong = negotiate({ heat: 2, tier: 'intimidate', repLevel: 5, armed: true })
  assert.ok(low.price < fair.price && low.chance < fair.chance)
  assert.equal(intimStrong.price, 0, 'high-rep armed intimidation demands free pass')
  assert.ok(intimStrong.chance > intimWeak.chance)
  assert.ok(BRIBE_TIERS.intimidate.ipid > BRIBE_TIERS.lowball.ipid)

  // IPID Watch climbs with bribes, raises sting risk, cools with time, and triggers undercover sting.
  const s = mem(), bent = createCorruption(s), w = purse(100000)
  for (let i = 0; i < 8; i++) bent.bribed('accepted', 500, { tier: 'fair' })
  assert.ok(bent.ipid >= IPID.sting)
  assert.equal(bent.ipidStatus, 'sting-risk')
  assert.equal(bent.stingRisk(), IPID.stingBonus)
  const sting = bent.checkUndercoverSting(() => 0.05)
  assert.equal(sting.sting, true)
  assert.equal(sting.stars, 3)

  // Bent Prosecutor Level-4 unlock & use.
  assert.equal(bent.buyProsecutor(w, 3).reason, 'level')
  assert.equal(bent.buyProsecutor(w, 4).ok, true)
  assert.equal(bent.hasProsecutor, true)
  assert.equal(PROSECUTOR_UNLOCK_PRICE, 22000)
  const used = bent.use('prosecutor', { level: 2, pay: (n) => w.spend(n) })
  assert.equal(used.ok, true)
  assert.equal(used.courtBonus, 22)
  assert.equal(contacts.prosecutor.level, 4)

  // Speed trap scanner warning + fake-plate bluff.
  const traps = createTraps({ random: () => 0 })
  const road = { e: { kind: 2, speed: 60 / 3.6 } }
  const car = { x: 0, z: 0, h: 0, speed: 28 }
  for (let t = 0; t < TRAP.every[0] + 1; t += 0.1) traps.frame(0.1, car, road, 0, (x, z) => ({ x, z, h: 0 }))
  car.z = traps.unit.z + 150
  const scanEvs = traps.frame(0.1, car, road, 0, () => null, { scanner: true })
  assert.ok(scanEvs.some((n) => n.name === 'trap-scanner'))
  car.z = traps.unit.z + 10
  traps.frame(0.1, car, road, 0, () => null)
  car.speed = 0
  traps.frame(0.1, car, road, 0, () => null)
  assert.deepEqual(traps.settle('bluff-plate', () => 0.5, { cleanPlates: true }), { outcome: 'bluffed', paid: 0 })
})

test('4b. Gantry Prepaid e-Tag (25% discount + top-up) and Cloned e-Tag Jammer', () => {
  const s = mem(), w = purse(50000), office = createGantry(s)
  assert.equal(office.buyEtag(w).ok, true)
  assert.equal(office.etag.owned, true)
  assert.equal(office.etag.balance, ETAG.initialCredit)

  // Passing a R20 gantry deducts R15 (25% off) from e-Tag balance!
  const p1 = office.pass(20, 10)
  assert.equal(p1.mode, 'etag')
  assert.equal(p1.fee, 0)
  assert.equal(p1.deducted, 15)
  assert.equal(office.etag.balance, ETAG.initialCredit - 15)

  assert.equal(office.topUpEtag(1000, w).ok, true)
  assert.equal(office.etag.balance, ETAG.initialCredit - 15 + 1000)

  // Cloned e-Tag Jammer bypasses tolls with small alert risk.
  assert.equal(office.buyClonedEtag(w).ok, true)
  assert.equal(office.clonedEtag.active, true)
  assert.equal(CLONED_ETAG.price, 18000)
  const p2 = office.pass(40, 12, { random: () => 0.01 })
  assert.equal(p2.mode, 'cloned')
  assert.equal(p2.fee, 0)
  assert.equal(p2.alerted, true)

  // Clean progress readout.
  office.clean(900, true)
  assert.equal(office.cleanProgress.pct, 50)

  // Persists across reload.
  const reloaded = createGantry(s)
  assert.equal(reloaded.etag.owned, true)
  assert.equal(reloaded.clonedEtag.owned, true)
})

test('4c. Precinct Commander Favours, 100-Heat Precinct Lockdown & Covert Wipe the Station Log', () => {
  const stations = stationsOf([['A', 0, 0], ['B', 2000, 0]], (x) => [x === 0 ? 'Orlando' : 'Diepkloof'])
  const s = mem(), p = createPrecincts(s, stations)
  const st = stations[0]

  // Raise attention to 100 -> Precinct Lockdown active!
  p.earn(300, st.x, st.z)
  assert.equal(p.attention(st.id), LOCKDOWN)
  assert.equal(p.locked(st.id), true)
  assert.equal(p.effects(st.id).lockdown, true)
  assert.equal(p.lockdowns().length, 1)

  // Covert "Wipe the Station Log" drops -55 attention and breaks Lockdown!
  const wiped = p.wipeLog(st.id)
  assert.equal(wiped.ok, true)
  assert.equal(wiped.dropped, WIPE_LOG.cool)
  assert.equal(wiped.brokeLockdown, true)
  assert.equal(p.locked(st.id), false)
  assert.equal(p.attention(st.id), 45)

  // Commander Favour cools station (-25) + neighbour (-8) and enforces 2-day cooldown.
  const favDef = p.favourOf(st.id)
  assert.ok(favDef && FAVOURS[st.trait].id === favDef.id)
  assert.equal(p.canFavour(st.id, 1), true)
  const doneFav = p.completeFavour(st.id, 1)
  assert.equal(doneFav.ok, true)
  assert.equal(doneFav.dropped, 25)
  assert.equal(p.attention(st.id), 20)
  assert.equal(p.canFavour(st.id, 2), false)
  assert.equal(p.canFavour(st.id, 3), true)
})

// =================================================================================================
// UPGRADE 5: Weapon Mods, Multi-Scenario Hijacks, Hero Perks, Convoy Heist & VIP Dossier Choices
// =================================================================================================

test('5a. Weapon Mods (Suppressor, Extended Mag, AP Rounds piercing Rhino solid tyres & armored vans)', () => {
  const s = mem(), w = purse(100000), gun = createGun({ storage: s, random: () => 0.5 })
  gun.give()

  // Suppressor reduces scare radius & adds call-in delay.
  assert.equal(gun.buyMod('suppressor', w).ok, true)
  const shot1 = gun.fire({ x: 0, z: 0, aim: 0 })
  assert.equal(shot1.suppressed, true)
  assert.equal(shot1.scareRadius, WEAPON_MODS.suppressor.scareRadius)
  assert.ok(shot1.scareRadius < SCARE)
  assert.equal(shot1.callDelay, 12)

  // Extended Mag raises mag to 24 and carry to 120.
  assert.equal(gun.buyMod('extmag', w).ok, true)
  assert.equal(gun.maxMag, 24)
  assert.equal(gun.maxCarry, 120)
  while (gun.buyAmmo(w).ok);
  assert.equal(gun.ammo, 120)

  // AP Rounds pierce armored Kluis van engine (0.9 -> 0.36) AND shred Rhino solid tyres in 4 hits!
  assert.equal(gun.buyMod('ap', w).ok, true)
  assert.equal(gun.ammoType, 'ap')
  const van = { id: 'van', x: 0, z: -20, h: Math.PI, length: 6.2, width: 2.2, kind: 'van', armour: 0.9, tyres: 'tough' }
  const apEng = gun.fire({ x: 0, z: 0, aim: 0, targets: [van] })
  assert.equal(apEng.hit.part, 'engine')
  assert.equal(apEng.hit.pierced, true)
  assert.ok(apEng.news.some((n) => n.type === 'engine'), 'AP penetrates 0.9 van armour at random=0.5')

  const rhino = { id: 'rhino', x: 0, z: -20, h: Math.PI / 2, length: 4.8, width: 1.9, kind: 'rhino', armour: 0.6, tyres: 'solid' }
  let popped = false
  for (let i = 0; i < 4; i++) {
    const r = gun.fire({ x: 1.6, z: 0, aim: 0, targets: [rhino] })
    if (r.hit?.flat) popped = true
  }
  assert.equal(popped, true, 'AP shreds solid Rhino tyres in 4 hits')

  // Mods persist across reload.
  const reloaded = createGun({ storage: s })
  assert.deepEqual(reloaded.mods, { suppressor: true, extmag: true, ap: true })
  assert.equal(reloaded.ammoType, 'ap')
})

test('5b. Hijack Fake Blue-Light (scanner detection), Follow-Home Driveway Ambush & gunwork gunshot abort', () => {
  assert.deepEqual(SCENARIOS, ['boxin', 'fake-bluelight', 'driveway'])

  // Fake Blue-Light hijackers spotted by police scanner grant extra reaction time.
  const jackFake = createHijack({ random: () => 0 })
  const evs = []
  for (let t = 0; t < 35; t += 0.1) evs.push(...jackFake.frame(0.1, { x: 0, z: 0, h: 0, speed: 0 }, { danger: 1, night: 0.9, scanner: true, scenario: 'fake-bluelight' }))
  assert.ok(evs.some((e) => e.name === 'hijack-fake-spotted'))
  assert.equal(jackFake.scenario, 'fake-bluelight')
  assert.equal(jackFake.fakeSpotted, true)
  assert.ok(jackFake.time > FAKE_SCANNER_BONUS)

  // Follow-Home Driveway Ambush blocks from behind when near home.
  const jackDrive = createHijack({ random: () => 0 })
  const evDrive = jackDrive.begin({ x: 0, z: 0, h: 0, speed: 0 }, 0, false, { scenario: 'driveway' })
  assert.equal(evDrive.scenario, 'driveway')
  assert.ok(jackDrive.block.z > 3, 'driveway ambush pulls in behind the car (+z when facing north)')
  assert.equal(jackDrive.block.driveway, true)

  // gunwork.js shots immediately abort and scatter active hijackers!
  const cues = [], said = []
  const gw = createGunwork({
    storage: mem(), hijack: jackDrive, owns: (id) => id === 'pistol',
    cue: (c) => cues.push(c), say: (t) => said.push(t),
    random: () => 0.5,
  })
  gw.frame(0.1, { car: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 } })
  const res = gw.trigger()
  assert.equal(res.shot, true)
  assert.equal(jackDrive.state, 'none', 'gunshot aborts active hijack')
  assert.ok(cues.includes('hijack-aborted'))
  assert.ok(said.some((t) => /scattered the hijackers/i.test(t)))
})

test('5c. crimes.js Hero Ranks 2–5 tangible perks + Armed Getaway chase', () => {
  assert.equal(HERO_PERKS.length, 4)
  assert.equal(heroPerks(0).roadsidePatch, false)
  assert.equal(heroPerks(3).roadsidePatch, true)
  assert.equal(heroPerks(10).dispatchAlerts, true)
  assert.equal(heroPerks(25).courtWitness, 15)
  assert.equal(heroPerks(60).shopDiscount, 0.1)

  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [[45, 0, 0, 1, -1, [500, 760, 4500, 760, 4500, 850, 500, 850]]] })
  const scene = new THREE.Scene()
  const walkers = createWalkers({ scene, city, ground: () => 0, random: () => 0.5, capacity: 30, shadows: false })
  const storage = mem({ [HERO_KEY]: JSON.stringify({ stopped: 60, helped: 20 }) })
  const cues = [], said = []
  const crimes = createCrimes({
    scene, city, ground: () => 0, random: () => 0.5, walkers, bubbles: createBubbles({}),
    storage, buildCar: () => new THREE.Group(), cue: (c) => cues.push(c), say: (t) => said.push(t),
  })
  assert.equal(crimes.perks.shopDiscount, 0.1)
  assert.equal(crimes.discount(10000), 9000, 'Kasi Protector 10% discount')

  // Grateful mechanic free roadside patch.
  const myCar = { x: 210, z: -100, h: Math.PI / 2, vx: 0, vz: 0, damage: 0.6 }
  const patched = crimes.useRoadsidePatch(myCar, 500)
  assert.equal(patched.ok, true)
  assert.equal(patched.healed, ROADSIDE_PATCH_HEAL)
  assert.ok(Math.abs(myCar.damage - 0.25) < 1e-6)
  assert.equal(crimes.useRoadsidePatch(myCar, 510).reason, 'cooldown')

  // Neighbourhood Watch dispatch alert & Armed Getaway crime.
  assert.ok(CRIMES.getaway.armed)
  const alert = crimes.dispatchAlert(myCar)
  assert.equal(alert.ok, true)
  crimes.clear()
  const g = crimes.spawn('getaway', 250, -100)
  assert.ok(g && g.def.armed)
  for (let t = 0; t < CRIMES.getaway.time + 4; t += 0.1) crimes.frame(0.1, { car: myCar, busy: true })
  assert.ok(g.ride.moving)
  assert.ok(cues.includes('crime-shots'), 'armed getaway fires warning shots during chase')
  crimes.dispose()
})

test('5d. Armored Convoy Escort Heist, Dye-Pack Cash Laundering & 3-Way VIP Dossier Buyer Choices', async () => {
  // Armored Convoy Escort Heist requires BOTH lead & tail escorts disabled before robbing van.
  const convoy = createHoldup('convoy', { random: () => 0.5 })
  assert.equal(convoy.vehicles.length, 3)
  assert.equal(convoy.heat, 6)
  assert.equal(convoy.dyePack, true)
  const tgs = { van: { x: 10, z: 0, speed: 0 }, lead: { x: 24, z: 0, speed: 0 }, tail: { x: -4, z: 0, speed: 0 } }
  convoy.note([{ type: 'disabled', id: 'lead' }])
  for (let t = 0; t < 4; t += 0.5) convoy.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tgs })
  assert.equal(convoy.stage, 'tail', 'still blocked while tail escort runs')

  convoy.note([{ type: 'disabled', id: 'tail' }])
  for (let t = 0; t < 4; t += 0.5) convoy.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tgs })
  assert.equal(convoy.stage, 'grab')
  for (let t = 0; t < 8; t += 0.5) convoy.frame(0.5, { car: { x: 0, z: 0, speed: 0 }, targets: tgs })
  assert.equal(convoy.stage, 'done')
  assert.ok(convoy.take.cash >= 120000 && convoy.take.dyePack === true)

  // Dye-pack cash laundering: front keeps 100%, fence loses 25%.
  const fenced = settleDyeCash(100000, 'fence')
  assert.equal(fenced.fee, 100000 * DYE_FENCE_FEE)
  assert.equal(fenced.net, 75000)
  assert.equal(settleDyeCash(100000, 'front', { hasFront: false }).reason, 'no-front')
  const washed = convoy.launder('front', { hasFront: true })
  assert.equal(washed.ok, true)
  assert.equal(washed.net, convoy.take.cash)
  assert.equal(washed.fee, 0)

  // Gunwork Armored Convoy + Dye-Pack end-to-end check.
  const paid = []
  const route = async (a) => ({ points: [a.x, a.z, a.x, a.z - 3000] })
  const gw = createGunwork({
    storage: mem(), owns: (id) => id === 'pistol', route,
    nearestRoad: (x, z) => ({ x, z }), pay: (n, l) => paid.push([n, l]),
    random: () => 0.5,
  })
  const me = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }
  gw.frame(0.1, { car: me })
  assert.equal(await gw.startConvoy(), 'started')
  assert.equal(gw.marks.length, 3, 'lead escort + van + tail escort')
  gw.dispose()

  // 3-Way VIP Dossier Buyer Choices (Press vs Blackmail Minister vs Hand to Mokoena).
  assert.deepEqual(Object.keys(DOSSIER_BUYERS), ['press', 'blackmail', 'mokoena'])
  const opts = dossierPromptOptions({ amount: 24000, title: 'Cabinet Summit', tier: 'cabinet', joined: true })
  assert.equal(opts.length, 3)
  assert.ok(opts.every((o) => o.can))

  const rPress = resolveDossierChoice('press', { amount: 24000, title: 'Cabinet Summit', tier: 'cabinet' })
  assert.equal(rPress.cash, 24000)
  assert.equal(rPress.repGain, 35)
  assert.equal(rPress.headline, true)

  const rBlackmail = resolveDossierChoice('blackmail', { amount: 24000, title: 'Cabinet Summit', tier: 'cabinet' })
  assert.equal(rBlackmail.courtImmunity, 1)
  assert.ok(rBlackmail.cash > 0 && rBlackmail.cash < 24000)

  const rMokoenaNo = resolveDossierChoice('mokoena', { amount: 24000, joined: false })
  assert.equal(rMokoenaNo.ok, false)
  const rMokoena = resolveDossierChoice('mokoena', { amount: 24000, joined: true })
  assert.equal(rMokoena.ok, true)
  assert.equal(rMokoena.suspicion, -25)

  // Live createBlueLights.chooseDossier integration with court + blueside.
  const e = { a: 'a', b: 'b', pts: [0, 0, 0, -3000], cum: [0, 3000], len: 3000, kind: 0, width: 10, flags: 0, dead: false }
  const roadCity = {
    nodes: new Map([['a', { key: 'a', x: 0, z: 0, edges: [e] }], ['b', { key: 'b', x: 0, z: -3000, edges: [e] }]]),
    nearestRoad: (x, z) => ({ e, x: 0, z, s: -z, h: 0, d: Math.abs(x) }),
    terrain: { height: () => 0 },
  }
  const vip = createBlueLights(roadCity, { random: () => 0.5 })
  vip.spawn({ x: 0, z: -1000, h: 0, speed: 20 }, 'minister', { forced: true, ahead: 100 })
  vip.frame(0.1, { x: 0, z: -1000, h: 0, speed: 20 }, 0)
  // Break principal car (ram head-on with vz=+40 while convoy drives north) and hold beside it 3s to grab dossier.
  for (let i = 0; i < 4 && !vip.brokenRole; i++) {
    const pCar = vip.principal
    vip.contact(pCar.x, pCar.z, 0, 40)
    for (let k = 0; k < 8; k++) vip.frame(0.25, { x: pCar.x, z: pCar.z, h: 0, speed: 0 }, 0)
  }
  assert.ok(vip.brokenRole, 'convoy principal broken')
  for (let i = 0; i < 20 && !vip.pendingDossier; i++) vip.frame(0.25, { x: vip.principal.x, z: vip.principal.z, h: 0, speed: 0 }, 0)
  assert.ok(vip.pendingDossier, 'pendingDossier populated on steal')
  const court = createCourt(mem())
  const chosen = vip.chooseDossier('blackmail', { court })
  assert.equal(chosen.ok, true)
  assert.equal(court.immunity, 1, 'blackmail grants 1 court immunity token')
  assert.equal(vip.pendingDossier, null)
})
