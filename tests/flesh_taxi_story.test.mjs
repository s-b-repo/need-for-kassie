// Comprehensive unit tests for Packages D & E:
// Living Taxi Fleet & Associations + Story Replay, Maseko Motor Works HQ, Multi-Archetype Contracts & Progression Spine.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  cleanRanks, expressRoutes, expressFare, EXPRESS_CORRIDORS,
  fuelSurcharge, fareFor, createTrip, CHARTERS, charterOf, charterRiderType,
  roadworthiness, headcount, ROADWORTHY_FINE, KSS_BRIBE, SEATS, MOOD,
} from '../public/taxi.js'
import { createDress, GEAR, LEGEND_SLOGANS, SLOGANS } from '../public/taxidress.js'
import {
  createAssociations, RULES, EXTRA_RULES, ALL_RULES, FLASHPOINT, CHAIR_UPGRADE, monthOf,
} from '../public/taxiassoc.js'
import {
  createFleet, checkIn, FLEET_UPGRADES, FLEET_SLOGANS, SLOGAN_PRICE,
  SENIOR_CHECKINS, SENIOR_BONUS, CALLS, COSTS, DRIVEN, PERIOD, RIDE, SERVICE, FLEET_KEY,
} from '../public/taxifleet.js'
import { LINES, createTongue } from '../public/taxitalk.js'
import { sprints, foes, sprintBonus, showdownBonus, bossSignature } from '../public/missionbeats.js'
import { chapters, allEndings, probationOffer, probationOutcome, sceneOf, court } from '../public/saga.js'
import { bossStep, REMATCH_PAY } from '../public/story.js'
import { createLegacy, HQ_TIERS, SCHOOL_TRIALS, CUP_GUESTS, LEFT } from '../public/legacy.js'
import {
  PLANS, ARCHETYPES, APPROACHES, PREP_SPEEDUP, NDLOVU_OP,
  planFor, payFor, speedUpWait, createNdlovuOp,
} from '../public/contracts.js'
import { createReputation, goods } from '../public/reputation.js'
import { createRewards, PRESTIGE_REWARDS, rewardVehicles } from '../public/rewards.js'
import { createHustle, POINTS, WINDOW } from '../public/hustle.js'
import { createLessons, LESSONS, STAGE2_LESSONS, PAY } from '../public/lessons.js'
import { createLessonsLife } from '../public/lessonslife.js'
import { createDeeds } from '../public/deeds.js'

const store = (seed = {}) => {
  const m = new Map(Object.entries(seed))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const purse = (cash = 1e7) => ({
  cash,
  spend(n) { if (n > this.cash) return false; this.cash -= n; return true },
  earn(n) { this.cash += n },
})
const seeded = (n = 7) => () => ((n = (n * 1664525 + 1013904223) >>> 0) / 4294967296)

// ---- 1. Taxi Fleet Upgrades, Driver Growth, 4 New Events, Pound Rescue, Rules & Spot Check --------------------

test('fleet taxis support Signwriter sound/seats/slogans and mechanical durability tiers with save persistence', () => {
  const s = store(), w = purse(500000)
  const fleet = createFleet(s, { random: seeded(3) })
  const line = { id: 'bree-street>soweto', name: 'Soweto', from: 'Bree Street', length: 'long', trips: DRIVEN }
  assert.ok(fleet.buy(5, w, line).ok)
  const id = fleet.taxis[0].id

  assert.equal(fleet.nextUpgrade(id, 'sound').name, FLEET_UPGRADES.sound[0].name)
  assert.ok(fleet.upgrade(id, 'sound', w).ok)
  assert.ok(fleet.upgrade(id, 'seats', w).ok)
  assert.ok(fleet.upgrade(id, 'durability', w).ok)
  assert.ok(fleet.paintSlogan(id, FLEET_SLOGANS[0], w).ok)
  assert.equal(fleet.paintSlogan(id, 'Not on the list', w).ok, false)

  // Persists across reloads and slows wear rate on tick.
  const again = createFleet(s, { random: seeded(3) })
  const t = again.get(id)
  assert.deepEqual(t.upgrades, { sound: 1, seats: 1, durability: 1, slogan: FLEET_SLOGANS[0] })
  again.hire(id, 4, 0)
  again.tick(30, { hour: 12 })
  assert.ok(again.get(id).worn < 30, 'durability tier slows mechanical wear accumulation')
})

test('fleet drivers level up skill & loyalty over clean check-ins and earn Senior Driver +15% bonus', () => {
  const s = store({
    [FLEET_KEY]: JSON.stringify({
      permit: true,
      taxis: [{
        id: 1,
        line: { id: 'bree-street>soweto', name: 'Soweto', from: 'Bree Street', length: 'long' },
        driver: { name: 'Bra Solly', skill: 3, honesty: 5, temper: 2, says: [3, 5, 2], loyal: 0, cleanRuns: 0 },
        worked: 0, worn: 0, off: null, earned: 0, ridden: RIDE,
      }],
    }),
  })
  const fleet = createFleet(s, { random: seeded(11) })
  const basePay = checkIn({ length: 'long', skill: 4, hour: 12, senior: false })
  const seniorPay = checkIn({ length: 'long', skill: 4, hour: 12, senior: true })
  assert.ok(seniorPay > basePay && Math.abs(seniorPay / basePay - (1 + SENIOR_BONUS)) < 0.03)

  let seniorEvents = 0
  for (let i = 0; i < PERIOD * (SENIOR_CHECKINS + 1); i += 10) {
    for (const n of fleet.tick(10, { hour: 12 })) {
      if (n.type === 'senior') seniorEvents++
      if (n.type === 'event') fleet.answer(0, { dispatcher: true })
    }
  }
  const d = fleet.get(1).driver
  assert.equal(seniorEvents, 1, 'Senior Driver badge fires once at threshold')
  assert.equal(d.senior, true)
  assert.ok(d.skill >= 4 && d.loyal >= 1, 'clean check-ins grow skill and loyalty')
})

test('4 new fleet phone events (shakedown, harass, charter, poach), physical pound rescue, rules & spot check', () => {
  for (const kind of ['shakedown', 'harass', 'charter', 'poach']) {
    assert.ok(typeof CALLS[kind] === 'function', kind)
    const s = store({
      [FLEET_KEY]: JSON.stringify({
        permit: true,
        taxis: [{
          id: 1,
          line: { id: 'bree-street>soweto', name: 'Soweto', from: 'Bree Street', length: 'long' },
          driver: { name: 'Bra Solly', skill: 5, honesty: 2, temper: 2, says: [5, 2, 2], loyal: 2 },
          worked: 0, worn: 0, off: null, earned: 0, ridden: RIDE,
        }],
        event: { taxi: 1, kind, left: 500, missing: 0 },
      }),
    })
    const fleet = createFleet(s, { random: seeded(5) })
    const opts = fleet.options({ dispatcher: true })
    assert.ok(opts.length >= 2 && opts.length <= 3, kind)
    const res = fleet.answer(0, { dispatcher: true })
    assert.ok(res && res.said.length > 5, kind)
    if (kind === 'charter') assert.equal(res.pay, COSTS.charterPay)
    if (kind === 'harass') assert.ok(res.tension > 0)
  }

  // Physical Pound rescue + association monthly RULES inheritance + Ride-Along Spot Check
  const s = store({
    [FLEET_KEY]: JSON.stringify({
      permit: true,
      taxis: [{
        id: 1,
        line: { id: 'bree-street>soweto', name: 'Soweto', from: 'Bree Street', length: 'long' },
        driver: { name: 'Bra Solly', skill: 4, honesty: 2, temper: 2, says: [4, 2, 2], loyal: 0 },
        worked: 0, worn: 500, off: { kind: 'pound', left: 0 }, earned: 0, ridden: RIDE,
      }],
    }),
  })
  const fleet = createFleet(s, { random: seeded(7) })
  assert.equal(fleet.impounded().length, 1)
  assert.equal(fleet.rescued(1), true)
  assert.equal(fleet.impounded().length, 0)
  assert.equal(fleet.get(1).driver.loyal, 1, 'rescuing taxi boosts loyalty')

  // Monthly RULES: late line lifts night rate, paint lifts check-in rate.
  const baseNight = fleet.rate(23)
  const lateNight = fleet.rate(23, { late: true })
  const paintDay = fleet.rate(12, { faster: 1.1 })
  assert.ok(lateNight > baseNight, 'late rule protects night fleet earnings')
  assert.ok(paintDay > fleet.rate(12), 'paint rule boosts fleet earnings')

  // Ride-Along Spot Check catches dishonest driver skimming live.
  const skim = fleet.spotCheck(1, 1000)
  assert.ok(skim && skim.caught && skim.recovered >= 400)
  assert.equal(fleet.spotCheck(1, 1100), null, 'cooldown prevents spam')
  const fixed = fleet.resolveSkim(1, 'warn')
  assert.equal(fixed.honesty, 3)
})

// ---- 2. Richer Charters, Inter-City Express, Roadworthiness & Fuel-Hike Hooks ---------------------------------

test('10 charters with typed passenger models, Inter-City Express corridors, roadworthiness & petrol-hike fares', () => {
  assert.equal(CHARTERS.length, 10)
  assert.equal(new Set(Array.from({ length: 10 }, (_, d) => charterOf(d).id)).size, 10, 'cycles all 10 charters')
  const byId = Object.fromEntries(CHARTERS.map((c) => [c.id, c]))
  assert.equal(charterRiderType(byId.choir, 0), 'choir')
  assert.equal(charterRiderType(byId.stokvel, 0), 'gogo')
  assert.equal(charterRiderType(byId.bakery, 0), 'sleeper')
  for (const id of ['campus', 'clinic', 'airport', 'funeral']) assert.ok(byId[id], id)
  assert.equal(byId.campus.stops, 3)

  // Inter-City Express corridors from real map ranks
  const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url)))
  const more = JSON.parse(readFileSync(new URL('../public/map/places.json', import.meta.url))).add.filter((p) => p[1] === 'rank')
  const ranks = cleanRanks(map.pois.concat(more), map.places)
  const expr = expressRoutes(ranks)
  assert.ok(expr.length >= EXPRESS_CORRIDORS.length * 2 - 2)
  assert.ok(expr.every((e) => e.express && e.fareMult > 1.2 && e.sign === 'up'))
  assert.ok(expressFare(10000, 1.45, 4) > fareFor(10000))

  // Petrol-hike fare adjustment (+R2 / +R4) and passenger grumbles
  assert.equal(fuelSurcharge(21.6), 0)
  assert.equal(fuelSurcharge(23.5), 2)
  assert.equal(fuelSurcharge(25.8), 4)
  assert.equal(fareFor(5500, { surcharge: 4 }), fareFor(5500) + 4)
  const tongue = createTongue(seeded(2))
  assert.ok(LINES.petrol.length >= 3 && tongue.line('petrol').text.length > 10)
  assert.ok(tongue.line('bribe').text && tongue.line('badge').text && tongue.line('roadworthy').text)

  // Roadworthiness checks in headcount() (while preserving default 5-key shape)
  assert.deepEqual(headcount({ taken: 15, permit: true }), { over: 0, squeeze: 0, paper: 0, fine: 0, warning: false })
  const rw = roadworthiness({ wheels: [0.6, 0, 0, 0], windows: { left: true, right: false }, brakes: 0.2 })
  assert.equal(rw.ok, false)
  assert.ok(rw.defects.length === 3 && rw.fine === ROADWORTHY_FINE * 2)
  const hc = headcount({ taken: 15, permit: true, wear: { wheels: [0.6, 0, 0, 0] } })
  assert.equal(hc.wearFine, ROADWORTHY_FINE)
  assert.equal(hc.fine, ROADWORTHY_FINE)
  assert.ok(KSS_BRIBE.price > 0)
})

// ---- 3. Association Flashpoints, 6 Monthly Rules & Functional Signwriter Gear ---------------------------------

test('association 6 monthly rules, NPC turf flashpoints, Chair rank, and Signwriter roof rack / bullbar / legend slogans', () => {
  assert.equal(Object.keys(RULES).length, 3, 'base RULES count stays 3 for backwards compat')
  assert.equal(Object.keys(EXTRA_RULES).length, 3)
  assert.equal(Object.keys(ALL_RULES).length, 6)

  const month = monthOf(new Date(2026, 6, 15))
  const a = createAssociations({ side: 'crown', standing: 150 })
  assert.equal(a.isChair, true)
  assert.equal(a.chairTitle, CHAIR_UPGRADE.name)
  assert.ok(a.chairBonus > 1)
  assert.equal(a.vote('fuel', month), true)
  assert.equal(a.fuelCut(month), 0.12)
  assert.equal(a.vote('workshop', month + 1), true)
  assert.equal(a.repairCut(month + 1), 0.15)
  assert.equal(a.vote('shield', month + 2), true)
  assert.equal(a.shield(month + 2), true)

  // NPC Turf Flashpoints when worst pair >= threshold
  const fp = a.flashpoint(100)
  assert.ok(fp && fp.surge === FLASHPOINT.surge && fp.rankIds.length >= 1)
  const calmed = a.calmFlashpoint(100)
  assert.ok(calmed && calmed.a && calmed.b)
  assert.equal(a.flashpoint(100), null, 'flashpoint calmed for today')

  // Functional Signwriter gear: Roof Rack (trader takes 1 seat) & Heavy Bullbar (halves scrape mood loss) + Legend Slogans
  const part = {}, d = createDress(part)
  assert.equal(SLOGANS.length, 40)
  assert.ok(LEGEND_SLOGANS.length >= 6)
  d.paint(LEGEND_SLOGANS[0], { legend: false })
  assert.equal(d.slogan, null, 'legend slogans require unlock')
  d.paint(LEGEND_SLOGANS[0], { legend: true })
  assert.equal(d.slogan, LEGEND_SLOGANS[0])
  assert.ok(d.fit('rack') && d.rack && d.traderSeats === 1)
  assert.ok(d.fit('bullbar') && d.bullbar && d.scrapeMult === 0.5)

  const tRack = createTrip({ metres: 5000, random: () => 0.5, roofRack: true, bullbar: true })
  const trader = tRack.board('trader')
  assert.equal(trader.seats, 1, 'Roof Rack cuts trader seats from 2 to 1')
  assert.equal(tRack.taken(), 1)
  tRack.leave()
  const beforeMood = tRack.mood
  tRack.hit('scrape')
  assert.equal(tRack.mood, beforeMood + Math.round(MOOD.scrape * 0.5), 'Heavy Bullbar halves scrape mood loss')
})

// ---- 4. Story Replay Depth, Boss Moves, Fight Club Rematch, What If & Probation Entry -------------------------

test('all 10 story sprints & 4 showdowns have side goals; all 4 bosses have distinct moves; What-If & Probation work', () => {
  const sprintChapters = chapters.filter((c) => c.track !== undefined)
  const foeChapters = chapters.filter((c) => c.foe)
  assert.equal(sprintChapters.length, 10)
  assert.equal(foeChapters.length, 4)

  for (const c of sprintChapters) {
    const b = sprintBonus(c.id)
    assert.ok(b && b.label && b.pay > 0 && typeof b.keep === 'function', c.id)
    assert.equal(b.keep({ hits: 0, halfLead: 10, minLead: 5 }), true, c.id + ' passes clean')
    assert.equal(b.keep({ hits: 5, halfLead: -80, minLead: -90 }), false, c.id + ' fails dirty')
  }
  for (const c of foeChapters) {
    const b = showdownBonus(c.foe), sig = bossSignature(c.foe)
    assert.ok(b && b.label && b.pay > 0, c.foe)
    assert.ok(sig && sig.id && sig.name && sig.desc, c.foe)
    assert.ok(REMATCH_PAY[c.foe] >= 10000, c.foe)
  }

  // Differentiated 4 boss moves in pure bossStep()
  const fuse2 = bossStep('Fuse', { turn: 1, doublePending: true, hits: 3, foe: 3 })
  assert.equal(fuse2.expected, 1)
  assert.match(fuse2.cue, /SECOND/i)

  const chromeTrap = bossStep('Chrome', { turn: 1, hits: 5, foe: 4 }, () => 0.1)
  assert.equal(chromeTrap.expected, -2)
  assert.equal(chromeTrap.trap, true)

  const koosCharge = bossStep('Koos', { turn: 1, armourBlocks: 1, hits: 6, foe: 5 })
  assert.equal(koosCharge.armourCharge, true)
  assert.equal(koosCharge.expected, 1)

  const steelOil = bossStep('Steel', { turn: 1, opening: true, hits: 7, foe: 6 })
  assert.equal(steelOil.oilWindow, true)
  assert.equal(steelOil.dmg, 2)

  // What-If all 4 endings & Act-II Captain Mokoena Probation Entry
  const ends = allEndings()
  assert.equal(ends.length, 4)
  assert.equal(new Set(ends.map((e) => e.ending.text)).size, 4)

  assert.equal(probationOffer({ progress: 15, joined: false, cases: 0 }), null, 'requires Act II Homecoming')
  const prob = probationOffer({ progress: 16, joined: false, ended: false, cases: 0 })
  assert.ok(prob && prob.scene === 'probation-offer' && prob.deal === court.probationDeal)
  assert.equal(probationOffer({ progress: 16, joined: true, cases: 0 }), null, 'already on blue side')
  assert.equal(probationOffer({ progress: 16, joined: false, cases: 1 }), null, 'already went through court')
  assert.equal(probationOutcome('taken').join, true)
  assert.equal(probationOutcome('refused').join, false)
  assert.ok(sceneOf('probation-offer', { captain: true }).lines.length >= 3)
})

// ---- 5. Maseko HQ, Weekly Clear Name, Maseko Cup Streak, Multi-Archetype Contracts & Progression Spine --------

test('Maseko Motor Works HQ upgrades scale takings R1500->R4500->R8000, weekly Clear Name, Cup Streak & Racing School', () => {
  const s = store({ 'need-for-kassie:career:2': '24' })
  // Friday 25 Dec 2026 -> next Monday 28 Dec 2026 recharges Clear Name!
  const l1 = createLegacy(s, { today: () => new Date(2026, 11, 25, 12) })
  assert.equal(l1.takings().rand, LEFT.takings.rand)
  assert.equal(l1.hq.tier, 0)
  assert.equal(l1.hq.maxTier, 2)
  assert.equal(l1.hq.canUpgrade, true)

  // Weekly Clear Name recharge
  assert.equal(l1.use('name'), true)
  assert.equal(l1.ready('name'), false)
  const lNextWeek = createLegacy(s, { today: () => new Date(2026, 11, 28, 12) })
  assert.equal(lNextWeek.ready('name'), true, 'Clear Name recharges every Monday')

  // Upgrade HQ Tier 0 -> 1 (R4500/day, 50% off fleet service) -> 2 (R8000/day, Racing School)
  const t1 = lNextWeek.upgradeHq()
  assert.equal(t1.daily, 4500)
  assert.equal(t1.fleetServiceCut, 0.5)
  assert.equal(lNextWeek.takings().rand, 4500)

  const t2 = lNextWeek.upgradeHq()
  assert.equal(t2.daily, 8000)
  assert.equal(lNextWeek.takings().rand, 8000)
  assert.equal(HQ_TIERS.length, 3)

  // Weekly Maseko Racing School trial
  assert.equal(lNextWeek.schoolReady(), true)
  assert.ok(SCHOOL_TRIALS.length >= 4)
  const schoolPay = lNextWeek.completeSchool(1)
  assert.ok(schoolPay >= 15000)
  assert.equal(lNextWeek.schoolReady(), false)

  // Maseko Cup Defending-Champion Streak & Rotating Guest Stars
  assert.equal(lNextWeek.cupGuest(0), null, 'no guest star before defending')
  assert.equal(lNextWeek.wonCup(), 1)
  assert.equal(lNextWeek.cupBonus, 10000)
  const guests = new Set([0, 1, 2].map((w) => lNextWeek.cupGuest(w).id))
  assert.equal(guests.size, CUP_GUESTS.length)
  assert.equal(lNextWeek.lostCup(), 0)
})

test('multi-archetype crew contracts, quiet/loud approach, speed-up prep & Task Force Ndlovu 3-part operation', () => {
  assert.equal(ARCHETYPES.syndicate.length, 3)
  assert.equal(ARCHETYPES.inkabi.length, 3)
  assert.equal(planFor('syndicate', 0).name, PLANS.syndicate.name)
  assert.equal(planFor('syndicate', 1).id, 'showroom')
  assert.equal(planFor('syndicate', 2).id, 'harbour')
  assert.equal(planFor('inkabi', 1).id, 'vault')
  assert.equal(planFor('inkabi', 2).id, 'blackout-extract')

  // Quiet vs Loud approach pay scaling (default untouched)
  const base = payFor(2)
  assert.ok(payFor(2, { approach: 'quiet' }) < base)
  assert.ok(payFor(2, { approach: 'loud' }) > base)
  assert.equal(APPROACHES.quiet.heatMod, -1)
  assert.equal(APPROACHES.loud.heatMod, 1)

  // Speed-Up Prep cuts REST timer cleanly
  assert.equal(speedUpWait(2000, 200, PREP_SPEEDUP.cut), 1100)
  assert.equal(speedUpWait(500, 200, PREP_SPEEDUP.cut), 200)

  // Parallel 3-part KSS Task Force Ndlovu Operation (Blue-Side Rank 4–5)
  const op = createNdlovuOp()
  assert.equal(op.canStart(3), false)
  assert.equal(op.canStart(4), true)
  assert.equal(op.start(4, 'loud', 100), true)
  assert.equal(op.currentStep.id, 'recon')
  const r1 = op.completeStep(100)
  assert.equal(r1.finished, false)
  assert.equal(op.currentStep.id, 'interdict')
  op.speedUp(100, 9999)
  const r2 = op.completeStep(100)
  assert.equal(r2.finished, false)
  assert.equal(op.currentStep.id, 'raid')
  op.speedUp(100, 9999)
  const r3 = op.completeStep(100)
  assert.equal(r3.finished, true)
  assert.equal(r3.pay, Math.round((NDLOVU_OP.pay * APPROACHES.loud.payMult) / 100) * 100)
  assert.equal(r3.reward.id, 'kss-liaison')
})

test('reputation Level 4–5 Black Market, 4 prestige rewards, stunt/outrun hustle & Stage-2 contextual lessons', () => {
  // Reputation Black Market Levels 4–5
  const ids = goods.map((g) => g.id)
  for (const id of ['prosecutor', 'etag', 'weapon-mods', 'spoofer']) assert.ok(ids.includes(id), id)
  const rep = createReputation(store()), w = purse(500000)
  while (rep.level < 4) rep.note('escaped', { peak: 6 })
  assert.equal(rep.buy('prosecutor', w).ok, true)
  assert.equal(rep.buy('etag', w).ok, true)
  assert.equal(rep.buy('weapon-mods', w).ok, true)
  assert.equal(rep.buy('spoofer', w).reason, 'level', 'spoofer requires Level 5')
  while (rep.level < 5) rep.note('escaped', { peak: 8 })
  assert.equal(rep.buy('spoofer', w).ok, true)
  assert.ok(rep.note('hustle-bank', { total: 4500 }).gained >= 3)
  assert.ok(rep.note('outrun-win', { streak: 3 }).gained >= 16)

  // 4 Prestige Rewards (while preserving rewardVehicles [13,14,15,16])
  assert.deepEqual(rewardVehicles, [13, 14, 15, 16])
  assert.equal(PRESTIGE_REWARDS.length, 4)
  const rs = store(), rewards = createRewards(rs)
  const pNews = rewards.checkPrestige({ taxiStep: 5, dragKing: 1, ladderOne: 1, ndlovuOp: 1 })
  assert.equal(pNews.length, 4)
  assert.equal(rewards.won.length, 0, 'prestige IDs never pollute vehicle won list')
  const rAgain = createRewards(rs)
  assert.deepEqual(rAgain.prestigeWon.sort(), ['drag-king', 'kss-liaison', 'ladder-one', 'taxi-legend'])

  // Hustle stuntdrive.js tricks & Outrun bonuses + high-tier bank bonuses
  const h = createHustle(store())
  for (const kind of ['burnout', 'launch', 'donut', 'donut-switch', 'donut-crowd', 'jturn', 'switchback', 'touchdown', 'outrun-win', 'outrun-streak', 'outrun-gap']) {
    assert.ok(POINTS[kind] > 0, kind)
    const ev = h.event(kind, { chain: 2, spins: 2, streak: 2 })
    assert.equal(ev[0].type, 'add', kind)
    assert.ok(ev[0].caption.length > 0, kind + ' caption')
  }
  assert.ok(h.stats.stunts >= 8 && h.stats.donuts >= 3 && h.stats.outruns >= 1)
  let bank = null
  for (let t = 0; t < WINDOW + 0.5; t += 0.1) {
    const out = h.frame(0.1, { speed: 20 })
    const b = out.find((n) => n.type === 'bank')
    if (b) bank = b
  }
  assert.ok(bank && bank.total >= 2000 && bank.repBonus > 0 && bank.masteryBonus > 0)

  // Stage-2 Contextual Lessons in lessons.js & lessonslife.js
  assert.equal(STAGE2_LESSONS.length, 6)
  const ls = store(), tutor = createLessons(ls)
  const baseNil = { speed: 0, tank: 0, damage: 0, turning: false, stuck: 0, idle: 0, minutes: 0, heat: 0, alone: false, blocked: false, asking: false, shop: false, scene: false, hideout: false, dark: false, texts: false, radio: false, slow: 0, night: false, queue: 0, tasks: 0, owed: 0, carrying: false, racer: false, kss: false, busy: false }
  assert.equal(tutor.frame(1, baseNil), null, 'Stage-2 stays silent before unlocked')
  const shown = tutor.frame(1, { ...baseNil, fleetOpen: true })
  assert.equal(shown?.type, 'show')
  assert.equal(shown?.lesson.id, 'fleet')
  const completed = tutor.did('fleet-taxi')
  assert.equal(completed[0].pay, PAY)
  assert.equal(tutor.done('fleet'), true)
  assert.equal(tutor.stage2Count, 1)
  assert.equal(tutor.count, 0, 'Stage-2 does not alter Stage-1 count')

  // lessonslife.js state exposes boolean Stage-2 flags safely
  const fakeNode = () => ({ children: [], hidden: true, className: '', append() {}, replaceChildren() {} })
  const lh = {
    storage: store(), played: 100, now: 0, mission: null, job: null, gps: null, bust: null, travelling: false, cutting: false, ask: null, wreck: 0, night: 0, radio: false, build: { vehicle: 0, stage: 1 },
    car: { x: 0, z: 0, h: 0, speed: 0, tank: 1, damage: 0, slip: 0 }, keys: new Set(), traffic: { n: 0, x: [], z: [], v: [] }, robot: null, chase: { heat: 0 }, wallet: { cash: 40 }, fixCost: () => 120,
    robots: {}, nightOut: { marks: [], open: false, inv: { list: () => [], add: () => 1 } }, moments: { live: [] }, cases: { inbox: [], inv: { file: 12 } }, slowmo: { state: { meter: 0, on: false } }, licence: { owed: () => [] }, prompts: {}, will: {}, free: {}, zones: { state: {} },
    features: { get: (id) => (id === 'workshop' ? {} : id === 'fleet' ? { open: true, fleet: { taxis: [] } } : null) },
    crime: { rank: () => 5, contract: null }, tactical: { owned: ['jammer'] },
    quiet: () => true, $: () => fakeNode(), el: () => fakeNode(), money: (n) => 'R' + n,
    pay() {}, playToneFX() {}, say() {}, cards: { honour() {} },
  }
  lh.deeds = createDeeds(lh.storage, { day: () => 0 })
  const life = createLessonsLife(lh)
  const st = life.state()
  assert.equal(st.dynoOpen, true)
  assert.equal(st.corkboardOpen, true)
  assert.equal(st.tacticalOwned, true)
  assert.equal(st.fleetOpen, true)
  assert.equal(st.contractsOpen, true)
  assert.equal(LESSONS.length, 24)
  life.dispose()
})
