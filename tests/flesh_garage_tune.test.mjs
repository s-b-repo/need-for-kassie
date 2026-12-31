// Comprehensive verification suite for Package A:
// 1. Fine-Tuning Sliders + Animated Dyno Pull (tunes.js, handling.js, bench.js, tuneview.js, workshop.js)
// 2. 6 Specialist Workshops + 3-Tier Loyalty + Shaya Shaya Black-Ops (upgrades.js, workshop.js)
// 3. Mechanical Service & Fatigue Loop (carwear.js, workshop.js, fuel.js compatibility)
// 4. Showroom Compare, Used-Car Lot, Trade-In, Grime/Wash & 3-Stage Test Drive (showroom.js, garage3d.js, career.js, trial.js)
// 5. Active Car Mastery Challenges, Lv10/Lv20 Signatures & HUD XP Feedback (mastery.js, masterylife.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createTunes, SLIDERS, DEFAULT_SLIDERS, cleanSliders, sameSliders, isDefaultSliders } from '../public/tunes.js'
import { applyTune, street, drive, makeCar } from '../public/handling.js'
import { measure, curve, dynoPull } from '../public/bench.js'
import { graph, dynoPanel, sliderRows, createDynoRunner } from '../public/tuneview.js'
import {
  createUpgrades, WORKSHOP_SPECIALTIES, SPECIALTY_CUT, LOYALTY_TIERS, SALVAGE_SHARE, SALVAGE_WEAR_MULT,
} from '../public/upgrades.js'
import {
  createWear, sound, fatigue, fatigueEffects, serviceBill, service, fullService, syncFuelService,
  SMOKE_OIL, FADE_PADS, BALD_TREAD, BLOWOUT_TREAD,
} from '../public/carwear.js'
import { createFuel } from '../public/fuel.js'
import { createWorkshop, SHOPS } from '../public/workshop.js'
import { createDamage } from '../public/carDamage.js'
import {
  createShowroom, compareBuilds, compareMarkup, usedLotMarkup, tradeInMarkup, wearToPreview, WASH_DURATION,
} from '../public/showroom.js'
import { createWallet, tradeInValue, usedSpecials, buyUsedSpecial, prices } from '../public/career.js'
import { createTrial, TRIAL_STAGES, tunedPreviewBuild, isTunedBuild } from '../public/trial.js'
import { createMastery, challengesFor, SIGNATURES, PERKS } from '../public/mastery.js'
import { createMasteryLife } from '../public/masterylife.js'
import { factory, spec, drivable, vehicles } from '../public/model.js'
import { memoryStorage } from '../public/accounts.js'

// ---- 1. Fine-Tuning Sliders + Animated Dyno Pull ------------------------------------------------------------

test('1A. tunes.js persists all 6 fine-tuning sliders in presets & per-car active tune with backwards-compat defaults', () => {
  assert.equal(SLIDERS.length, 6)
  assert.deepEqual(SLIDERS.map((s) => s.id), ['finalDrive', 'brakeBias', 'rideStiff', 'diffLock', 'boostTrim', 'tyrePressure'])
  assert.ok(isDefaultSliders(null) && isDefaultSliders(DEFAULT_SLIDERS))

  // Out-of-bounds and garbage values clamp/snap cleanly.
  const clamped = cleanSliders({ finalDrive: -99, brakeBias: 99, rideStiff: 73, diffLock: -5, boostTrim: 50, tyrePressure: 10 })
  assert.deepEqual(clamped, { finalDrive: -15, brakeBias: 70, rideStiff: 75, diffLock: 0, boostTrim: 15, tyrePressure: 26 })

  const store = memoryStorage()
  const tunes = createTunes(store)
  const customSliders = { finalDrive: -12, brakeBias: 62, rideStiff: 85, diffLock: 80, boostTrim: 10, tyrePressure: 30 }
  const b = { ...factory[2], stage: 1, sliders: customSliders }
  tunes.keep('setup', 2, 0, b, { name: 'Strip Spec' })

  const reloaded = createTunes(store)
  const slot = reloaded.list('setup', 2)[0]
  assert.equal(slot.name, 'Strip Spec')
  assert.deepEqual(slot.sliders, customSliders)
  assert.deepEqual(reloaded.sliders(2), customSliders)
  assert.equal(reloaded.now('setup', 2, b), 0)
  assert.equal(reloaded.now('setup', 2, { ...b, sliders: { ...customSliders, finalDrive: 10 } }), -1)

  const fitted = reloaded.fit('setup', 2, 0, { ...factory[2], stage: 1 })
  assert.equal(fitted.changed, true)
  assert.deepEqual(fitted.build.sliders, customSliders)
  assert.deepEqual(fitted.sliders, customSliders)
  assert.ok(sameSliders(fitted.build.sliders, customSliders))
})

test('1B. handling.js & bench.js wire all 6 fine-tuning sliders into real physics & dyno metrics', () => {
  const base = { ...factory[2], turbo: 1 }
  const baseM = measure(base)
  // Default sliders are bit-exact neutral.
  assert.equal(measure({ ...base, sliders: { ...DEFAULT_SLIDERS } }).index, baseM.index)
  assert.deepEqual(applyTune(street(spec(base)), DEFAULT_SLIDERS), street(spec(base)))

  // Final drive: -15% accelerates harder (lower 402m, lower top) vs +15% higher top speed.
  const shortFd = measure({ ...base, sliders: { finalDrive: -15 } })
  const tallFd = measure({ ...base, sliders: { finalDrive: 15 } })
  assert.ok(shortFd.t402 < baseM.t402 && shortFd.top < baseM.top - 10, `short FD: ${JSON.stringify(shortFd)}`)
  assert.ok(tallFd.top > baseM.top + 10 && tallFd.t402 > baseM.t402, `tall FD: ${JSON.stringify(tallFd)}`)

  // Brake bias: 60% front stops shorter than extreme 40% rear bias.
  const rearBias = measure({ ...base, sliders: { brakeBias: 40 } })
  const optBias = measure({ ...base, sliders: { brakeBias: 60 } })
  assert.ok(optBias.stop < rearBias.stop, `opt ${optBias.stop} vs rear ${rearBias.stop}`)

  // Ride stiffness: 100% stiff gives higher tarmac grip & less body roll than 0% soft; 0% soft gives verge compliance (sure).
  const soft = measure({ ...base, sliders: { rideStiff: 0 } })
  const stiff = measure({ ...base, sliders: { rideStiff: 100 } })
  assert.ok(stiff.grip > soft.grip + 0.05, `stiff ${stiff.grip} vs soft ${soft.grip}`)
  assert.ok((street(spec(base), { rideStiff: 0 }).sure ?? 0) > 0.3)

  // Diff lock: 100% locked exits corners faster than 0% open.
  const openDiff = measure({ ...base, sliders: { diffLock: 0 } })
  const lockDiff = measure({ ...base, sliders: { diffLock: 100 } })
  assert.ok(lockDiff.exit > openDiff.exit + 2, `locked ${lockDiff.exit} vs open ${openDiff.exit}`)

  // Boost trim: +15% speeds up 402m & elevates heatRate vs -10% safe trim.
  const safeBoost = measure({ ...base, sliders: { boostTrim: -10 } })
  const hotBoost = measure({ ...base, sliders: { boostTrim: 15 } })
  assert.ok(hotBoost.t402 < safeBoost.t402 - 0.1)
  assert.ok(street(spec(base), { boostTrim: 15 }).heatRate > 1.5)
  assert.ok(street(spec(base), { boostTrim: -10 }).heatRate < 1)

  // Tyre pressure: 26 PSI grips harder, 42 PSI has higher top speed.
  const lowPsi = measure({ ...base, sliders: { tyrePressure: 26 } })
  const highPsi = measure({ ...base, sliders: { tyrePressure: 42 } })
  assert.ok(lowPsi.grip > highPsi.grip + 0.05)
  assert.ok(highPsi.top > lowPsi.top + 3)
})

test('1C. bench.js dynoPull() & tuneview.js createDynoRunner() animate live sweep with before/after ghost curve', () => {
  const before = { ...factory[1] }
  const after = { ...factory[1], stage: 2, turbo: 1, sliders: { finalDrive: -8, boostTrim: 10 } }
  const pull = dynoPull(after)
  assert.ok(pull.samples.length >= 15)
  assert.ok(pull.peakPower.value > 0 && pull.peakPull.value > 0)
  assert.ok(pull.heatRisk > 0)

  const runner = createDynoRunner(after, before, { duration: 1.0 })
  const s0 = runner.start()
  assert.equal(s0.active, true)
  assert.equal(s0.progress, 0)
  let mid = s0
  for (let i = 0; i < 5; i++) mid = runner.step(0.1)
  assert.ok(mid.active && mid.progress >= 0.49 && mid.kmh > 0)
  assert.ok(mid.powerDelta > 0, `tuned build should beat stock peak power, got ${mid.powerDelta}`)
  let end = mid
  for (let i = 0; i < 6; i++) end = runner.step(0.1)
  assert.equal(end.active, false)
  assert.equal(end.done, true)
  assert.equal(end.progress, 1)

  const svg = graph(before, after, { sweep: mid.progress, kmh: mid.kmh, pull: mid.pull })
  assert.ok(svg.includes('class="was"') && svg.includes('class="now"') && svg.includes('class="dyno-needle"'))
  const panel = dynoPanel(before, after, mid)
  assert.ok(panel.includes('Pulling on dyno') && panel.includes('km/h'))
  const slHtml = sliderRows(after.sliders, before.sliders)
  assert.ok(slHtml.includes('data-slider="finalDrive"') && slHtml.includes('data-slider="tyrePressure"'))
})

// ---- 2. 6 Specialist Workshops + 3-Tier Loyalty + Shaya Shaya Black-Ops -------------------------------------

test('2A. upgrades.js & workshop.js define 6 distinct specialist workshops (-15% specialty, Stage-3+ perks) & 3-tier loyalty', () => {
  const legit = SHOPS.filter((s) => !s.back)
  assert.equal(legit.length, 6)
  const perkIds = new Set()
  for (const s of legit) {
    assert.ok(s.specialty && WORKSHOP_SPECIALTIES[s.id], s.id)
    assert.ok(s.specialty.mechanic && s.specialty.parts.length >= 3, s.id)
    perkIds.add(s.specialty.perk.id)
  }
  assert.equal(perkIds.size, 6, 'each legit workshop has a unique Stage-3+ perk')

  const store = memoryStorage()
  const shop = createUpgrades(store)
  const w = createWallet(store)
  w.earn(500000, 'test')

  // Specialty discount: -15% on specialty parts (e.g. Mamelodi Motors on turbo), full price on non-specialty parts.
  const fullTurbo = shop.price(2, 'turbo', 1)
  const mamelodiTurbo = shop.price(2, 'turbo', 1, { shopId: 'mamelodi' })
  const marlboroTurbo = shop.price(2, 'turbo', 1, { shopId: 'marlboro' })
  assert.ok(Math.abs(mamelodiTurbo - fullTurbo * (1 - SPECIALTY_CUT)) <= 50)
  assert.equal(marlboroTurbo, fullTurbo)

  // 3-tier loyalty progression: 2 visits -> Tier 1 (5%), 5 -> Tier 2 (10%), 10 -> Tier 3 (15%).
  assert.equal(LOYALTY_TIERS.length, 4)
  assert.equal(shop.loyalty('fairland').tier, 0)
  shop.visit('fairland')
  const t1 = shop.visit('fairland')
  assert.equal(t1.tier, 1)
  assert.equal(t1.promoted, true)
  assert.equal(t1.cut, 0.05)
  for (let i = 0; i < 3; i++) shop.visit('fairland')
  assert.equal(shop.loyalty('fairland').tier, 2)
  for (let i = 0; i < 5; i++) shop.visit('fairland')
  assert.equal(shop.loyalty('fairland').tier, 3)
  assert.equal(shop.loyalty('fairland').cut, 0.15)
  // Loyalty stacks with specialty discount.
  assert.ok(shop.price(2, 'gears', 1, { shopId: 'fairland' }) < shop.price(2, 'gears', 1))

  // Stage-3+ exclusive perk requires stage >= 3, free at Tier 3 loyalty, persists & boosts physics.
  assert.equal(shop.fitPerk(2, 'fairland', { ...factory[2], stage: 2 }, w).reason, 'stage')
  const fit = shop.fitPerk(2, 'fairland', { ...factory[2], stage: 3 }, w)
  assert.equal(fit.ok, true)
  assert.equal(fit.paid, 0, 'Family loyalty tier makes specialist perk free')
  assert.equal(fit.perk.id, 'fairland-dogbox')
  const again = createUpgrades(store)
  assert.equal(again.perkOf(2)?.id, 'fairland-dogbox')
  assert.equal(again.loyalty('fairland').tier, 3)
  assert.ok(measure({ ...factory[2], stage: 3, perk: 'fairland-dogbox' }).t402 < measure({ ...factory[2], stage: 3 }).t402)
})

test('2B. Shaya Shaya Black-Ops: Salvaged Used Parts (45% cost, 2x wear), Overboost Flash (+8% power) & Quick Respray + Plate Scrub', () => {
  const store = memoryStorage()
  const shop = createUpgrades(store)
  const w = createWallet(store)
  w.earn(200000, 'test')

  // Salvaged Used Parts: 45% cost, 2x wear rate, replaceable with genuine part.
  const fullStage = shop.price(1, 'stage', 1)
  const salvStage = shop.price(1, 'stage', 1, { shopId: 'jeppe', salvaged: true })
  assert.ok(Math.abs(salvStage - fullStage * SALVAGE_SHARE) <= 50)
  const bought = shop.buy(1, 'stage', 1, w, { shopId: 'jeppe', salvaged: true })
  assert.equal(bought.ok, true)
  assert.equal(bought.salvaged, true)
  assert.equal(shop.isSalvaged(1, 'stage', 1), true)
  assert.equal(shop.wearRate(1, { ...factory[1], stage: 1 }), SALVAGE_WEAR_MULT)
  assert.equal(createUpgrades(store).wearRate(1, { ...factory[1], stage: 1 }), 2)
  const replaced = shop.replaceSalvaged(1, 'stage', 1, w, { shopId: 'maseko' })
  assert.equal(replaced.ok, true)
  assert.equal(shop.wearRate(1, { ...factory[1], stage: 1 }), 1)

  // Overboost Flash: +8% power, higher heat/wear, persists & clearable.
  assert.equal(shop.hasOverboost(1), false)
  const flashed = shop.flashOverboost(1, w, 'jeppe')
  assert.equal(flashed.ok, true)
  assert.equal(createUpgrades(store).hasOverboost(1), true)
  assert.ok(measure({ ...factory[1], overboost: true }).t402 < measure(factory[1]).t402 - 0.1)
  assert.ok(measure({ ...factory[1], overboost: true }).top > measure(factory[1]).top + 4)
  assert.equal(shop.clearOverboost(1), true)
  assert.equal(shop.hasOverboost(1), false)

  // Quick Respray + Plate Scrub hook via createWorkshop().scrub() links directly to manhunt.js & plates!
  let plateFits = 0, rebuilds = 0
  const manhunt = { search: { now: { vehicle: 1, paint: 1, plate: 'OLD 1 GP' } } }
  const h = {
    car: { x: 7080, z: 22406, speed: 0, damage: 0 },
    wear: createDamage(),
    build: { ...factory[1], paint: 1 },
    wallet: w,
    shop,
    storage: store,
    controls: { plateProv: 'GP', plateText: 'OLD 1' },
    plates: { fit: () => plateFits++ },
    features: new Map([['manhunt', manhunt]]),
    chase: { heat: 2, seen: false, search: manhunt.search },
    proj: { world: () => [0, 0] },
    city: { nearestRoad: () => null },
    F: { bridge: 1, tunnel: 2 },
    money: (n) => 'R' + n,
    random: () => 0.37,
    charge: (n, lbl) => w.spend(n, lbl),
    repairCut: () => 0,
    mendBy: () => 0.35,
    fixCost: () => 120,
    plateUp() {},
    persistControls() {},
    rebuildPlayerCar() { rebuilds++ },
    say() {}, showCallout() {}, cue() {},
  }
  const ws = createWorkshop(h)
  const scrubbed = ws.scrub({ id: 'jeppe', name: 'Shaya Shaya Panel Beaters', back: true })
  assert.equal(scrubbed.ok, true)
  assert.notEqual(h.build.paint, 1, 'paint changed')
  assert.notEqual(h.controls.plateText, 'OLD 1', 'plate scrubbed')
  assert.equal(plateFits, 1)
  assert.equal(rebuilds, 1)
  assert.equal(manhunt.search.now.paint, h.build.paint)
  assert.equal(manhunt.search.now.plate, h.controls.plateText)
})

// ---- 3. Mechanical Service & Fatigue Loop -------------------------------------------------------------------

test('3A. carwear.js oil/pads/tread wear progressively, cause brake fade, wet-grip drop, smoking hood & blowout risk', () => {
  const s0 = sound()
  assert.deepEqual([s0.oil, s0.pads, s0.tread], [1, 1, 1])

  // Hard redline + boost + overboost wears oil; heavy braking wears pads; donuts + potholes wear tread.
  let st = s0
  for (let i = 0; i < 40; i++) {
    st = fatigue(st, 1, { rpm: 0.96, gas: 1, speed: 40, boost: true, overboost: true, salvaged: true }).state
  }
  assert.ok(st.oil < SMOKE_OIL, `expected oil below smoking threshold ${SMOKE_OIL}, got ${st.oil}`)
  const oilFx = fatigueEffects(st)
  assert.equal(oilFx.overheat, true)
  assert.ok(oilFx.smoke > 0.1 && oilFx.acc < 0.9)

  let brk = sound()
  for (let i = 0; i < 60; i++) brk = fatigue(brk, 1, { speed: 45, brake: 1, salvaged: true }).state
  assert.ok(brk.pads < FADE_PADS, `expected faded pads < ${FADE_PADS}, got ${brk.pads}`)
  const padFx = fatigueEffects(brk)
  assert.ok(padFx.fade > 0.2 && padFx.brakes < 0.9)

  // Marlboro Carbon-Ceramic perk slows pad wear by 35%.
  const normalPad = fatigue(sound(), 4, { speed: 40, brake: 1 }).state.pads
  const perkPad = fatigue(sound(), 4, { speed: 40, brake: 1, perk: 'marlboro-carbon' }).state.pads
  assert.ok(perkPad > normalPad)

  let trd = sound()
  for (let i = 0; i < 45; i++) trd = fatigue(trd, 1, { speed: 22, slip: 0.9, spinning: true, handbrake: true, pothole: 0.2 }).state
  assert.ok(trd.tread < BLOWOUT_TREAD, `expected bald tread < ${BLOWOUT_TREAD}, got ${trd.tread}`)
  const dryFx = fatigueEffects(trd, { wet: 0 })
  const wetFx = fatigueEffects(trd, { wet: 1 })
  assert.ok(wetFx.grip < dryFx.grip - 0.2, `wet grip ${wetFx.grip} must drop sharply vs dry ${dryFx.grip}`)
  assert.ok(dryFx.blowoutRisk > 0.2)

  // Ruined tread + spinning + low random roll triggers rear blowout.
  const blow = fatigue(trd, 1, { speed: 25, slip: 0.95, spinning: true, rand: 0.001 })
  assert.equal(blow.blowout, true)
  assert.ok(blow.warnings.includes('blowout'))
  assert.ok(blow.state.wheels[2] >= 0.85 || blow.state.wheels[3] >= 0.85)
})

test('3B. carwear.js & workshop.js servicing restores oil/pads/tread and syncs cleanly with fuel.js', () => {
  const store = memoryStorage()
  const fuel = createFuel(store, { played: () => 0, hours: () => 0 })
  // Drive past fuel service interval (3600s + 1800s overdue).
  fuel.burn(1, 5400, { gas: 0.5, speed: 15, metres: 50000 })
  assert.ok(fuel.service(1).late > 0)

  const worn = { ...sound(), oil: 0.18, pads: 0.25, tread: 0.12 }
  const bills = serviceBill(worn, 1)
  assert.equal(bills.length, 3)
  assert.equal(bills[0].id, 'tread', 'worst health billed first')

  const serviced = syncFuelService(worn, fuel, 1)
  assert.deepEqual([serviced.oil, serviced.pads, serviced.tread], [1, 1, 1])
  assert.equal(fuel.service(1).late, 0, 'fuel.js service timer reset')
  assert.ok(fuel.good(1).oil > 0 && fuel.good(1).tyres > 0)

  // Workshop service() method charges wallet, restores wear & syncs fuel.
  const wearStore = createWear(store)
  wearStore.keep(1, worn)
  const w = createWallet(store)
  w.earn(20000, 'test')
  const dmg = createDamage()
  const h = {
    car: { x: 0, z: 0, speed: 0, damage: 0 },
    wear: dmg,
    build: { ...factory[1] },
    wallet: w,
    shop: createUpgrades(store),
    storage: store,
    features: new Map([['fuel', { fuel }]]),
    chase: { heat: 0 },
    proj: { world: () => [0, 0] },
    city: { nearestRoad: () => null },
    F: { bridge: 1, tunnel: 2 },
    money: (n) => 'R' + n,
    random: () => 0.5,
    charge: (n, lbl) => w.spend(n, lbl),
    repairCut: () => 0,
    mendBy: () => 0.35,
    fixCost: () => 120,
    plateUp() {}, say() {}, showCallout() {}, cue() {},
  }
  const ws = createWorkshop(h)
  assert.ok(ws.fatigue().overheat === true && ws.fatigue().fade > 0)
  const res = ws.service(['oil', 'pads', 'tread'], { id: 'maseko', name: 'Maseko Motor Works' })
  assert.equal(res.ok, true)
  assert.equal(ws.fatigue().overheat, false)
  assert.equal(ws.fatigue().fade, 0)
  assert.equal(ws.state.oil, 1)
  assert.equal(ws.state.tread, 1)
  assert.equal(createWear(store).serviceNeed(1), 0)
})

// ---- 4. Showroom Compare, Used-Car Lot, Trade-In, Grime/Wash & 3-Stage Test Drive ---------------------------

test('4A. showroom.js side-by-side compare, live grime/dent preview & animated Wash & Detail + garage3d.js hooks', () => {
  const cmp = compareBuilds(factory[0], factory[4])
  assert.equal(cmp.winner, 'b')
  assert.equal(cmp.rows.length, 6)
  assert.ok(cmp.indexDelta > 100)
  const html = compareMarkup(factory[0], factory[4])
  assert.ok(html.includes('Vaya 16') && html.includes('Highveld RS') && html.includes('sr-cmp-graph'))

  const sr = createShowroom({ build: factory[2] })
  assert.equal(sr.comparing, false)
  assert.ok(sr.setCompare(factory[4]).winner === 'b')
  assert.equal(sr.comparing, true)
  sr.clearCompare()
  assert.equal(sr.comparing, false)

  // Wear -> grime/dent preview & Wash & Detail animated scrub.
  const preview = wearToPreview({ damage: 0.4, engine: 0.35, doors: { left: 0.3, right: 0 }, oil: 0.4, tread: 0.3 })
  assert.ok(preview.dirt > 0.3 && preview.dents && preview.dents.front > 0.2)
  sr.setCondition({ wear: { damage: 0.4, engine: 0.35, doors: { left: 0.3, right: 0 }, oil: 0.4, tread: 0.3 } })
  assert.ok(sr.dirt > 0.3 && sr.dents !== null)
  sr.washAndDetail()
  assert.equal(sr.washing, true)
  let snap
  for (let i = 0; i < 25; i++) snap = sr.step(WASH_DURATION / 20)
  assert.equal(sr.washing, false)
  assert.equal(sr.dirt, 0)
  assert.ok(snap.detailShine > 0.5)

  // garage3d.js exposes setCondition & washAndDetail while preserving setCoat(1, 0).
  const g3d = readFileSync(new URL('../public/garage3d.js', import.meta.url), 'utf8')
  assert.ok(g3d.includes('setCondition(') && g3d.includes('washAndDetail('))
  assert.ok(g3d.includes('setCoat(1, 0)'))
})

test('4B. career.js Trade-In / Sell valuation & execution + 2 rotating daily Used Forecourt Specials', () => {
  assert.equal(tradeInValue(0, { partsValue: 50000 }), 0, 'starter taxi cannot be sold')
  assert.equal(tradeInValue(6), 0, 'KSS unit cannot be sold')
  const cleanVal = tradeInValue(2, { partsValue: 20000, wear: 0 })
  const wornVal = tradeInValue(2, { partsValue: 20000, wear: 0.6, serviceWear: 0.5 })
  assert.equal(cleanVal, Math.round((prices[2] * 0.6 + 20000 * 0.4) / 50) * 50)
  assert.ok(wornVal < cleanVal * 0.85 && wornVal >= 500)

  const store = memoryStorage()
  const w = createWallet(store)
  w.earn(250000, 'seed')
  assert.equal(w.buy(2), true)
  assert.equal(w.sell(0).ok, false)

  // Short cash blocks trade-in cleanly; topping up completes atomic trade-in of Car 2 -> Car 11 (Bhubesi SS).
  const shortTi = w.tradeIn(2, 11, { partsValue: 10000, wear: 0.1 })
  assert.equal(shortTi.ok, false)
  assert.equal(shortTi.reason, 'cash')
  w.earn(50000, 'topup')
  const ti = w.tradeIn(2, 11, { partsValue: 10000, wear: 0.1 })
  assert.equal(ti.ok, true)
  assert.equal(w.owns(2), false)
  assert.equal(w.owns(11), true)
  assert.equal(createWallet(store).owns(11), true)
  assert.equal(createWallet(store).owns(2), false)

  // Sell Car 11 outright.
  const beforeCash = w.cash
  const sold = w.sell(11, { partsValue: 0, wear: 0 })
  assert.equal(sold.ok, true)
  assert.equal(w.owns(11), false)
  assert.equal(w.cash, beforeCash + sold.value)

  // 2 rotating daily Used Forecourt Specials at 25-35% off with carwear knocks.
  const dayA = usedSpecials(20400)
  const dayB = usedSpecials(20401)
  assert.equal(dayA.length, 2)
  assert.notEqual(dayA[0].vehicle, dayA[1].vehicle)
  for (const sp of dayA) {
    assert.ok(sp.discount >= 0.25 && sp.discount <= 0.35, `discount ${sp.discount}`)
    assert.ok(sp.price < sp.retail && sp.wear.damage > 0.1 && sp.wear.oil < 0.7 && sp.grime > 0.4)
  }
  assert.notDeepEqual(dayA.map((s) => s.id), dayB.map((s) => s.id))

  // Buying a used special deducts discounted price AND writes its pre-existing knocks into carwear.
  const wearStore = createWear(store)
  w.earn(2000000, 'lot budget')
  const chosen = dayA[0]
  const res = buyUsedSpecial(chosen, w, wearStore)
  assert.equal(res.ok, true)
  assert.equal(w.owns(chosen.vehicle), true)
  assert.ok(wearStore.hurt(chosen.vehicle) > 0.1)
  assert.ok(wearStore.serviceNeed(chosen.vehicle) > 0.2)

  assert.ok(usedLotMarkup(dayA).includes('Used Forecourt Specials'))
  assert.ok(tradeInMarkup(2, cleanVal).includes('Sell for'))
})

test('4C. trial.js runs 3-Stage Test Drive (0-100 Launch, Corner G, 100-0 Stop) with tuned-spec preview support', () => {
  assert.equal(TRIAL_STAGES.length, 3)
  const tuned = tunedPreviewBuild(factory[2], 'full')
  assert.equal(isTunedBuild(factory[2]), false)
  assert.equal(isTunedBuild(tuned), true)
  assert.ok(measure(tuned).index > measure(factory[2]).index)

  const car = { speed: 0, ax: 0, ay: 0, w: 0, brake: false }
  const h = {
    trial: 60, build: tuned, car, FLEET: vehicles, travelling: false, wreck: 0,
    said: [], goals: [], left: 0,
    say: (t) => h.said.push(t), sayNow: (t) => h.said.push(t),
    goal: (g) => h.goals.push(g), schedule: (fn) => fn(), leave: () => h.left++,
  }
  const t = createTrial(h)
  assert.equal(t.state.tuned, true)
  assert.equal(t.state.stageIndex, 0)

  // Stage 1: 0–100 Launch (accelerate from 0 to 30 m/s over ~3s).
  for (let i = 0; i < 32; i++) { car.speed = i * 1.0; t.frame(0.1) }
  assert.equal(t.state.stageIndex, 1)
  assert.ok(t.state.results.t100 > 2 && t.state.results.t100 < 4, `t100=${t.state.results.t100}`)

  // Stage 2: Corner G Check (hold 1.05 g lateral acceleration for 0.4s at 20 m/s).
  car.speed = 20; car.ay = 1.05 * 9.81
  for (let i = 0; i < 4; i++) t.frame(0.1)
  assert.equal(t.state.stageIndex, 2)
  assert.ok(t.state.results.peakG >= 1.0)

  // Stage 3: 100–0 Stop (arm above 95 km/h then brake to standstill).
  car.ay = 0; car.speed = 28; car.brake = false; t.frame(0.1)
  car.brake = true
  for (let i = 0; i < 30 && car.speed > 0; i++) {
    car.speed = Math.max(0, car.speed - 1.1)
    car.ax = -11
    t.frame(0.1)
  }
  assert.equal(t.state.completedAll, true)
  assert.ok(t.state.results.stopMetres > 20 && t.state.results.stopMetres < 60, `stop=${t.state.results.stopMetres}`)
  assert.ok(['S', 'A', 'B'].includes(t.state.grade))
  assert.ok(h.goals.at(-1).title.includes('Tuned spec'))
})

// ---- 5. Active Car Mastery ----------------------------------------------------------------------------------

test('5A. mastery.js provides 3 per-car challenges & Lv10/Lv20 signature perks/badges while preserving PERKS/knack', () => {
  assert.deepEqual(PERKS.map((p) => p.level), [4, 8, 12, 16, 20])
  assert.deepEqual(SIGNATURES.map((s) => s.level), [10, 20])
  for (const v of drivable) assert.equal(challengesFor(v).length, 3, 'car ' + v)

  const store = memoryStorage()
  const m = createMastery(store, { now: () => 0 })
  // Complete all 3 taxi challenges on Vaya 16 (car 0): 5 fares/deliveries, 195 km/h, 800 m drift.
  for (let i = 0; i < 5; i++) m.fare(0)
  m.fast(0, 200)
  m.drift(0, 900)
  const chs = m.challenges(0)
  assert.ok(chs.every((c) => c.done), 'all 3 challenges complete: ' + JSON.stringify(chs))
  assert.ok(m.badges(0).some((b) => b.id === 'challenges-all'))

  // Persists across reload.
  const reloaded = createMastery(store, { now: () => 0 })
  assert.ok(reloaded.challenges(0).every((c) => c.done))

  // Reach Lv10 -> crackles signature unlocked, Lv20 -> master-badge unlocked.
  reloaded.drive(0, 400000)
  assert.equal(reloaded.hasSignature(0, 'crackles'), true)
  assert.equal(reloaded.hasSignature(0, 'master-badge'), false)
  reloaded.drive(0, 2000000)
  assert.equal(reloaded.hasSignature(0, 'master-badge'), true)
  assert.equal(reloaded.badges(0).length, 3)
  assert.deepEqual(reloaded.knack(0), { grip: 1.02, duration: 1.05, harm: 0.85 })
})

test('5B. masterylife.js tracks live drift XP, emits HUD XP feedback & triggers Lv10 exhaust crackles', () => {
  const store = memoryStorage()
  const callouts = [], pops = []
  const car = { speed: 20, slip: 0.8, rpm: 0.85, gas: 0.9, air: false }
  const h = {
    mission: null,
    car,
    knack: { grip: 1, duration: 1, harm: 1 },
    storage: store,
    build: { vehicle: 1 },
    borrowed: false,
    netAt: false,
    wreck: 0,
    travelling: false,
    day: 4,
    fitCar() {},
    showCallout: (a, b) => callouts.push([a, b]),
    say() {},
    backfire: (p) => pops.push(p),
  }
  const life = createMasteryLife(h)
  assert.equal(life.hudState().visible, false)

  // Drive & drift for 3 seconds -> earns driving + drift XP and shows HUD XP bar.
  for (let i = 0; i < 30; i++) life.frame(0.1)
  assert.ok(life.rules.of(1).drift > 0)
  life.heard('takedown')
  const hud = life.hudState()
  assert.equal(hud.visible, true)
  assert.ok(hud.gained >= 40)
  assert.equal(hud.reason, 'Takedown')

  // Let HUD linger expire cleanly.
  car.speed = 0; car.slip = 0
  for (let i = 0; i < 45; i++) life.frame(0.1)
  assert.equal(life.hudState().visible, false)

  // Unlock Lv10 Signature Exhaust Crackles and lift off throttle at high RPM -> triggers backfire pop!
  life.rules.drive(1, 500000)
  assert.equal(life.rules.hasSignature(1, 'crackles'), true)
  car.speed = 25; car.rpm = 0.82; car.gas = 0.9
  life.frame(0.05)
  car.gas = 0.0
  life.frame(0.05)
  assert.ok(pops.length >= 1, 'Lv10 signature overrun crackle triggered')
  life.dispose()
})
