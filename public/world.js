// Free roam on real Gauteng streets at 1:1 scale. Streets, footprints and tagged heights are
import * as dash from './dash.js'
import { planLeg, guidance } from './navigation.js'
// OpenStreetMap data (c) OpenStreetMap contributors, ODbL 1.0. See map/index.json for limits.
import * as THREE from './three.module.min.js'
import { projection } from './geo.js'
import { City, Traffic, Pursuit, makeCar, drive, recover, street, along, inside, clamp, wrap, rng, TILE, flags as F, trafficLength, builtFor, RUB, laneCount, laneOffset, busLane } from './roam.js'
import { mend, dent, overlap, collide, apply as impact, BUILT, VEHICLE_BUILT } from './impacts.js'
import { createDamage, faceOf } from './carDamage.js'
import { createCloseCalls, scrape } from './closecalls.js'
import { createHustle } from './hustle.js'
import { frontPage } from './banter.js'
import { showFrontPage, grabFrame } from './frontpage.js'
import { buildUnit, buildChopper } from './units3d.js'
import { createSparks } from './sparks.js'
import { createCameras, createLicence } from './cameras.js'
import { createCleanPlates, patrolSees, held, wreckEnd, backOnRoad, BACK } from './cleanplates.js'
import { traffic as roadsAt } from './rhythm.js'
import { decode as decodeLooks } from './looks.js'
import { createCity } from './city.js'
import { Terrain } from './terrain.js'
import { modes as SIGNAL_MODES, outage as signalOutage, signal, modeOf, layout, armFor, DriverSignals, StopOrder, stopArms, stopLine } from './signals.js'
import { createCommuters, palette as CAR_COLOURS, KIND_VEHICLE, paintFor } from './commuters.js'
import { roadside, robotGeometry, junctionDetails, stopSign } from './junctions.js'
import { createStreetDebris } from './streetDebris.js'
import { createMarshal } from './marshals.js'
import { createRenderer, createLook } from './look.js'
import { createFlora } from './flora.js'
import { createWear, planHeaves } from './roadwear.js'
import { openGround } from './ground.js'
import { FIGURES, createWalkers } from './walkers.js'
import { createMoments } from './streetmoments.js'
import { createCrimes } from './crimes.js'
import { createOpenMic } from './openmic.js'
import { createBubbles, createReactions, clipOf, voiceId, voiceOf } from './reactions.js'
import { createBlood } from './blood.js'
import { createHighway } from './highway.js'
import { createBarriers } from './barriers.js'
import { createDwellings } from './dwellings.js'
import { createGrass } from './grass.js'
import { createFarland } from './farland.js'
import { createIslands } from './roundabouts.js'
import { createClipRecorder, save as saveClip } from './cliprec.js'
import { pathShot } from './pathshot.js'
import { createSatnav, SIGNS as GPS_SIGNS, roundedDistance } from './satnav.js'
import { createZones } from './zones.js'
import { createSlowmo } from './slowmo.js'
import { createTakedowns } from './takedowns.js'
import { createBoards } from './boards.js'
import { createBreakers } from './breakers.js'
import { createAdBoards } from './adboards.js'
import { createAdSites } from './adsites.js'
import { createTransit } from './transit.js'
import { createLaneArrows } from './lanearrows.js'
import { createTrains } from './trains.js'
import { createRaceWrecks } from './racewrecks.js'
import { createMistakes } from './mistakes.js'
import { createRoadRage, grudge } from './roadrage.js'
import { ministers as ministerField, dark as ministersOut, PURSE as MINISTER_PURSE, FEE as MINISTER_FEE } from './ministers.js'
import { createAero } from './aero.js'
import { createZoneMarks } from './zonemarks.js'
import { openPhotoMode } from './photomode.js'
import { createNetworks, NETWORKS, routable } from './networks.js'
import { adSlots, OPT_OUT as ADS_OPT_OUT } from './adslots.js'
import { loadAdNetworks, consented, CONSENT_KEY as ADS_KEY, NETWORK_ORDER } from './adnetwork.js'
import { plan as planRace, join as raceLine, at as lineAt, locate, lanes as laneCentres } from './freeway.js'
import { createRacefield, lineUp, FLOW } from './racefield.js'
import { topBy } from './slipstream.js'
import { rivals as rivalField } from './rivals.js'
import { missions as SAGA, cast as SAGA_CAST, sceneOf } from './saga.js'
import { drives, jobBeats, actionAt, createDirector, createView, allowed, kept, reason, mark, takeUp, file as fileRun } from './missionbeats.js'
import { line as protestLine } from './protest.js'
import { createNeon } from './neon.js'
import { createExtras } from './streetExtras.js'
import { createSoundstage } from './soundstage.js'
import { crime, paths as CREWS } from './crime.js'
import { streetScene, sceneFor, cast as STREET_CAST } from './streetscenes.js'
import { createReputation } from './reputation.js'
import { createWanted } from './wanted.js'
import { offer, attempt, createCorruption, createTraps, contacts as BENT } from './corruption.js'
import { createHideouts, coolChase } from './hideouts.js'
import { PLOTS } from './property.js'
import { createCasework } from './casework.js'
import { createGunwork } from './gunwork.js'
import { bloodOn } from './bloodfx.js'
import { createBorder } from './border.js'
import { showFarewell } from './farewell.js'
import { createRewards } from './rewards.js'
import { createNightlife } from './nightlife.js'
import { createNetplay } from './netplay.js'
import { emotePose } from './dance.js'
import { createVisions } from './visions.js'
import { taal, streetName, GLOSSARY, LEVELS as TAAL_LEVELS, LEVEL_NAMES as TAAL_NAMES, readTaal, saveTaal } from './taal.js'
import { createWorldEvents } from './worldevents.js'
import { moderationGateOf } from './mpProtocol.js'
import { cleanRoomCode, parseJoinTarget, transportBadge } from './mpLobby.js'
import { content as contentNow } from './rating.js'
import { createRobots, ASK } from './robots.js'
import { createBlueLights, TIERS } from './bluelights.js'
import { createCornerPerson } from './corners.js'
import { createHotspots, REACH as HOT_REACH } from './hotspots.js'
import { createHijack } from './hijack.js'
import { createStreetTrade } from './streetTrade.js'
import { wallet } from './career.js'
import { sprints, ROADS as SPRINT_ROADS, REACH as SPRINT_REACH, RIVALS as SPRINT_RIVALS } from './sprints.js'
import { basePurse, raceTerms, racePay } from './racepay.js'
import { raceTime } from './raceview.js'
import { setCoat, finish } from './carPaint.js'
import { createEngineVoice, createAudioTriggers, isElectricVehicle } from './engineAudio.js'
import { createCamFeel } from './camfeel.js'
import { createNitroFlow, createGridLaunch, createSteerResolver, bustProgress, pickFunTarget } from './drivefeel.js'
import { createStuntDrive } from './stuntdrive.js'
import { createShuntCombat } from './shunt.js'
import { createCarLights } from './carlights.js'
import { evaluateRoadblockBreach, createBreakerSpectacle } from './breach.js'
import { createHustlePush } from './hustlepush.js'
import { TOY_SLICES, pickNearestFun, createToyWheel } from './toywheel.js'
import { createCueController } from './actioncues.js'
import { createDashFeel, nextSpeedLimiter } from './dashfeel.js'
import { SHOPS as WORKSHOP_SHOPS } from './workshop.js'
import { createHeaps } from './rubbleHeap.js'
import { createEmpire } from './empire.js'
import { createGuild, GUILD_COLOURS } from './guild.js'
import { isArrow, navigate } from './menuNav.js'
import { createInstanceCull } from './instanceCull.js'
import { createLandmarks } from './landmarks.js'
import { onGround } from './yard.js'
import { createTollgates } from './tollgates.js'
import { createTraders } from './traders.js'
import { createCrossers } from './crossers.js'
import { createOddballs } from './oddballs.js'
import { createSight } from './sight.js'
import { createModeration } from './moderation.js'
import { spec, valid, stock, factory, vehicles as FLEET, lights as GLOW_COLOURS, parts as CAR_PARTS, partName } from './model.js'
import { ITEMS as GOODS } from './inventory.js'
import { cookie as lowBeamCookie, createBeams, createSearchlight, SPREAD as BEAM_SPREAD } from './beams.js'
import { createSmokeFx } from './smokeFx.js'
import { createSkidmarks } from './skidmarks.js'
import { createGrid, clock as gridClock, trading } from './grid.js'
import { power, lampPower } from './powermap.js'
import { gridStatus, LOAD_SHEDDING, SHED_MODES, PROVINCES, PROVINCE_CODES, formatPlate, createTolls, pitstopFor, loadControls, saveControls, GLOW_MODES, GLOW_MODE_LABELS, compassOf, applySpeedLimiter } from './saFeatures.js'
import { createUpgrades } from './upgrades.js'
import { travelStrip } from './loading.js'
import { createFreeWill, DARES, CLOCK, LEVELS, STAKES, PATHS, clockFor } from './freewill.js'
import { createImpulse, createSbu, ACTS, RANKS, ANSWER } from './impulse.js'
import { GADGETS, gadgetById, createTacticalStore, createTacticalRuntime, armourHud } from './tactical.js'
import { createCashDrops, hootEffect, createSpeedBlitz, createStreetMultiplier, createJackpotTracker, drifting, escapeBonus } from './streetFun.js'
import { createFeatures, createSpotlight } from './features.js'
import { FEATURES } from './featureList.js'
import { createToasts, createCards } from './toasts.js'
import { createPrompts, createPromptCard } from './prompts.js'
import { createWorldClock } from './worldclock.js'
import { createDeeds } from './deeds.js'
import { FIRST, keyLine } from './keymap.js'
import { createMoney } from './money.js'
import { createActors } from './actors.js'
import { spoken } from './places.js'
import { createViewPrefs, LAYERS } from './viewprefs.js'

const { sin, cos, hypot, abs, min, max, floor, atan2, PI, sqrt, round } = Math
const el = (tag, cls, text) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text !== undefined) n.textContent = text
  return n
}
const money = (n) => 'R' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
const GLOW_BY_DAY = 0.015, GLOW_BY_NIGHT = 0.7 // how much of the underglow shows on the road
const KSS = 'KSS' // fictional Kassie Street Squad
// Story routes use real places. Coordinates are latitude and longitude.
export const MISSIONS = {
  'rank-run': {
    title: 'Rank run', limit: 420, vehicle: 0, start: [-26.2021, 28.0312, 20],
    brief: 'Load up at Newtown and make every stop before the clock runs out.',
    stops: [['Nelson Mandela Bridge', -26.1969, 28.0343], ['Braamfontein', -26.1929, 28.0349], ['Constitution Hill', -26.1899, 28.0432], ['Hillbrow', -26.1905, 28.0497], ['Ponte City', -26.1905, 28.0571]],
  },
  'lose-tail': {
    title: 'Lose the tail', limit: 300, start: [-26.2046, 28.0406, 90], heat: 3,
    brief: 'An unmarked ' + KSS + ' unit is on you. Break its line of sight until the heat is gone.',
  },
}
// The rest of the campaign's drives (saga.js, the dev-tools session's): same shape, plus optional
// hours, weather and music, and taken (a recovery firm follows the car). Ours win a clash of ids.
for (const [id, def] of Object.entries(SAGA ?? {})) MISSIONS[id] ??= def
// Short HUD notices for the events the pursuit reports but has no voice of its own.
const CHASE_NEWS = {
  kestrel: KSS + ' Kestrels are on you  ·  unmarked cars',
  tactical: KSS + ' Tactical unit deployed',
  block: 'Roadblock ahead. The gap carries a spike strip',
  spiked: 'Spike strip! Shredded tyres',
  air: KSS + ' air unit overhead  ·  get under a bridge to lose it',
  'air-off': 'Air unit away to refuel',
  'rammed-block': 'Roadblock forced open',
  'unit-wrecked': KSS + ' unit wrecked. Another is on its way',
  escalate: 'KSS is escalating the chase',
  recovery: 'Jackal Recovery has the tracker signal of this car',
  'armed-response': 'Ironhorn Response has joined the chase',
  rhino: KSS + ' Rhino armoured truck inbound',
  stinger: 'Stinger thrown ahead  ·  watch the road',
  closure: KSS + ' is closing the roads ahead',
  military: 'Task Force Ndlovu deployed  ·  the army is in it now',
  'military-air': 'Military helicopter overhead',
  'spikes-held': 'The tyres held: the spikes did nothing',
}
const JOBS = [
  { id: 'taxi', name: 'Lift club', kind: 'run', text: 'Take your lift club to {place}. Paid on arrival. In the Vaya 16 this is the taxi trade.', per: 150, base: 180, pace: 11 },
  { id: 'parts', name: 'Hot parts', kind: 'run', text: 'A chop shop wants a boot-load moved to {place}. ' + KSS + ' already has the plate.', per: 420, base: 700, pace: 13, heat: 2 },
  { id: 'cable', name: 'Cable crew', kind: 'stop', text: 'A bakkie is stripping copper for the Copper Kings. Ram it to a standstill.', pay: 2600, vehicle: 2, limit: 150 },
  { id: 'van', name: 'Cash van tail', kind: 'stop', text: 'A crew is shadowing a cash van. Take their car off the road before they strike.', pay: 4200, vehicle: 0, limit: 150 },
  { id: 'dash', name: 'Simmonds Dash', kind: 'dash', text: 'Race the pink coupé on a closed 680 m strip in Jozi. Win R900.', pay: 900, limit: 55 },
  // Izinkabi: hired guns, here two invented men in a fast hatchback. Nothing is shown but the driving.
  { id: 'inkabi', name: 'Izinkabi on the road', kind: 'stop', text: 'Two hired guns are driving to settle a rank dispute that is not theirs. Ram their hatchback to a standstill before they get there.', pay: 5200, vehicle: 1, limit: 170, quick: 0.86, health: 7 },
  { id: 'wheel', name: 'Wheelman', kind: 'run', text: 'Two izinkabi want a driver away from a job they will not talk about. ' + KSS + ' Kestrels are already looking for the car. Get them to {place}.', per: 520, base: 1600, pace: 14, heat: 3 },
  { id: 'witness', name: 'Witness run', kind: 'run', text: 'A witness against a hit squad has to reach {place}. The squad is in the cars behind you. Do not get boxed in.', per: 380, base: 1200, pace: 12, hunt: 2 },
  // Work for the two crews (crime.js): Ghost Plates, a car-theft ring, and The Ledger, hired guns
  // who need a driver. Both are invented. A crew offers more as the player's rank with it rises,
  // and pays more. The first eight entries above keep their places: keys and tests count on them.
  { id: 'boost', name: 'Boost and deliver', kind: 'run', text: 'Ghost Plates lifted a car an hour ago and the tracker is still live. Get it to the chop shop at {place} before ' + KSS + ' reads the plate.', per: 460, base: 900, pace: 13, heat: 2 },
  { id: 'plates', name: 'Plate swap', kind: 'run', text: 'A box of cloned plates has to be at the yard in {place}. Drive like someone with nothing in the boot.', per: 380, base: 1500, pace: 12, heat: 1 },
  { id: 'rival', name: 'Rival crew', kind: 'stop', text: 'Another crew is driving off in a car Ghost Plates had marked. Ram it to a standstill before it leaves the city.', pay: 4800, vehicle: 2, limit: 160 },
  { id: 'border', name: 'Border run', kind: 'run', text: 'Three taken cars leave tonight and you lead. ' + KSS + ' Kestrels and the air unit are out. Reach {place}.', per: 600, base: 3200, pace: 14, heat: 4 },
  { id: 'tracker', name: 'Tracker van', kind: 'stop', text: 'A recovery crew is following the signal of a taken car. Take their car off the road before it finds the yard.', pay: 7500, vehicle: 0, limit: 170, health: 9 },
  { id: 'drop', name: 'Drop-off', kind: 'run', text: 'Two izinkabi have to be outside a rank office in {place}. Drive. Ask nothing.', per: 420, base: 1300, pace: 13 },
  { id: 'mark', name: 'The mark', kind: 'stop', text: 'The Ledger has a name, and he is in the hatchback ahead. Ram it to a standstill. The two men with you do the rest, and you do not look.', pay: 6500, vehicle: 1, limit: 170, quick: 0.9, health: 6 },
  { id: 'guard', name: 'Guard car', kind: 'stop', text: 'The man The Ledger wants travels with a guard car. Put the guard car off the road first.', pay: 9000, vehicle: 0, limit: 180, health: 10 },
  { id: 'silence', name: 'Loose end', kind: 'stop', text: 'A man who talked is being driven out of town. The Ledger wants the car stopped before it gets there, and ' + KSS + ' Kestrels are escorting it.', pay: 12000, vehicle: 1, limit: 170, health: 8, heat: 3 },
  { id: 'boss', name: 'Rank boss', kind: 'stop', text: 'A taxi boss moves in a heavy bakkie with ' + KSS + ' Tactical close behind. The Ledger wants the bakkie stopped.', pay: 20000, vehicle: 2, limit: 190, health: 14, heat: 4 },
  // A timed lap of the streets around the player: four gates, through whatever traffic there is.
  { id: 'sprint', name: 'Street sprint', kind: 'run', race: true, text: 'Four gates through the streets around you and back to where you stand, in traffic. Beat the par time for the whole purse; a slower lap pays less.', pace: 16 },
  // Minister & blue-light brigade missions (bluelights.js TIERS) and extra SA street crime work (indices 19+).
  { id: 'convoy-hit', name: 'Motorcade intercept', kind: 'convoy', category: 'minister', tier: 'minister', text: 'The Minister of Infrastructure is moving in an armoured Indlovu V8 with KSS escorts. Break the motorcade and grab the dossier.', pay: 14500, heat: 4, limit: 210 },
  { id: 'cabinet-raid', name: 'Cabinet summit', kind: 'convoy', category: 'minister', tier: 'cabinet', text: 'Six-car Cabinet motorcade rolling north with tactical armour. Disable a convoy vehicle and pull the sealed dossier.', pay: 26000, heat: 5, limit: 240 },
  { id: 'blue-decoy', name: 'Blue-light decoy', kind: 'run', category: 'minister', text: 'Pull KSS eyes off the minister’s quiet transfer route. Lead the heat across town to {place}.', per: 650, base: 3800, pace: 14, heat: 3 },
  { id: 'hush-money', name: 'Hush money run', kind: 'run', category: 'minister', text: 'A sealed ministerial envelope needs to reach {place}. Somebody hired a chase car to intercept it.', per: 550, base: 2800, pace: 13, heat: 2, hunt: 1 },
  { id: 'toll-dash', name: 'Tollgate dash', kind: 'run', category: 'crime', text: 'High-speed night run past the freeway gantries to {place}. Beat the tight clock before cameras flag the plate.', per: 500, base: 2200, pace: 15, heat: 2 },
  { id: 'blackout-run', name: 'Load-shedding run', kind: 'run', category: 'crime', dark: true, text: 'Stage 6 cuts the power across Gauteng. Hauling inverters and battery packs through dark robots to {place}.', per: 650, base: 3500, pace: 13, heat: 3 },
  { id: 'copper-convoy', name: 'Substation haul', kind: 'run', category: 'crime', text: 'Move stripped cable away from a substation yard to {place}. Rival Copper Kings runners are watching the road.', per: 540, base: 2400, pace: 12, heat: 2, hunt: 1 },
  { id: 'spaza-drop', name: 'Shisanyama night run', kind: 'run', category: 'crime', text: 'Quick after-hours township delivery to {place}. Keep it tidy and beat the last-orders bell.', per: 400, base: 1500, pace: 12, heat: 1 },
  // High-stakes fictional motorcade intercept contracts (pure driving / vehicle takedown; invented offices & republic).
  { id: 'deputy-hit', name: 'Deputy minister intercept', kind: 'convoy', category: 'minister', tier: 'deputy', text: 'Break the Deputy Minister’s 3-car escort, disable the flagship SUV, and pull the sealed tender dossier. R2.5 million payout.', pay: 2500000, heat: 3, limit: 210 },
  { id: 'senate-hit', name: 'Senior cabinet strike', kind: 'convoy', category: 'minister', tier: 'cabinet', text: 'Armoured 6-car senior cabinet convoy running on the arterial corridor. Force the flagship to a halt and escape the full tactical lockdown for R85 million.', pay: 85000000, heat: 6, limit: 260 },
  { id: 'president-hit', name: 'Statehouse intercept', kind: 'convoy', category: 'minister', tier: 'state', text: 'The fictional President’s 8-car armoured Statehouse motorcade is rolling through Gauteng. Stop the Indlovu V8 flagship, grab the vault dossier, and survive 8-star Task Force Ndlovu for R950 million.', pay: 950000000, heat: 8, limit: 300 },
  // Ministers.js: only after dark. startJob hands it to ministerRace().
  { id: 'minister-race', name: 'Midnight ministers', kind: 'run', race: true, ministers: true, category: 'minister', text: 'After dark the Cabinet takes the official cars out and races them through town. No escort, no blue lights, and ' + KSS + ' looks the other way. They drive the way they govern.' },
]
// Taxi loads (the user's "high risk, low effort" runs): a minibus taxi full of drugs and a short drive
// across town, for the best pay on the board. On the way a KSS patrol may clock the taxi and flag it
// down. Stopping means a search that finds the load (no cooldrink covers this much), so the only answer
// is to run. The drop does not open with KSS behind the taxi. Pay rises from dagga to cocaine to
// mushrooms, as the user set it. The supplier, the drop and everyone in it are invented.
//   item, n: inventory.js cargo put in the taxi's boot. base, per: rand, and rand a km. chance: that each
//   check point brings a patrol. heat: the stars for failing to stop.
export const LOADS = [
  { id: 'load-dagga', name: 'Seats full of dagga', drug: 'Dagga', item: 'bale', n: 5, base: 3500, per: 700, checks: 1, chance: 0.6, heat: 2,
    text: 'Five bales under the seats of a minibus taxi, for a yard in {place}. Short drive, good money. If ' + KSS + ' flags you down, do not stop.' },
  { id: 'load-coke', name: 'Powder under the floor', drug: 'Cocaine', item: 'brick', n: 18, base: 8000, per: 1500, checks: 1, chance: 0.8, heat: 3,
    text: 'Eighteen bricks taped under the floor of a minibus taxi, for a garage in {place}. If ' + KSS + ' flags you down, run.' },
  { id: 'load-shrooms', name: 'Crates of mushrooms', drug: 'Mushrooms', item: 'crate', n: 6, base: 14000, per: 2500, checks: 2, chance: 0.95, heat: 4,
    text: 'Six crates of mushrooms stacked where the passengers sit, for a back door in {place}. The best pay there is, and ' + KSS + ' will be looking. Run if they flag you.' },
]
// Additional multi-vehicle contraband cargo runs (bakkies, SUVs, saloons & taxis). Kept separate
// from LOADS so taxi drug-load invariants stay exact.
export const CARGO_LOADS = [
  { id: 'load-smokes', name: 'Untaxed cigarettes', drug: 'Smuggled goods', item: 'smokes', n: 4, vehicles: [0, 3, 9, 14, 16, 18, 19], base: 4500, per: 950, checks: 1, chance: 0.65, heat: 2,
    text: 'Four master cases with no tax stamps for a depot in {place}. Fits a taxi, saloon, bakkie or SUV. Keep moving past patrols.' },
  { id: 'load-copper', name: 'Substation copper', drug: 'Copper cable', item: 'cable', n: 3, vehicles: [0, 3, 16, 18, 19], base: 5800, per: 1100, checks: 1, chance: 0.75, heat: 3,
    text: 'Three heavy coils of stripped copper for a scrap yard in {place}. Needs a bakkie, SUV or taxi boot. Do not stop if ' + KSS + ' sees you.' },
]
// Finishing these two works against The Ledger and costs a job of standing with it.
const AGAINST = { inkabi: 'inkabi', witness: 'inkabi' }
const CLOSING = { syndicate: 'Delivered. Nobody saw you.', inkabi: 'The contract is closed.' }
const WEATHER = ['clear', 'cloudy', 'rain', 'storm', 'snow']
const CAMERAS = ['Chase', 'Dashcam', 'Far', 'Overhead']

// Client-side XSS & JSON sanitization helpers for untrusted peer/persisted inputs.
const BAD_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}
export function safeJsonParse(raw, fallback = null) {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    const parsed = JSON.parse(raw, (k, v) => (BAD_JSON_KEYS.has(k) ? undefined : v))
    return parsed ?? fallback
  } catch {
    return fallback
  }
}
export function sanitizePeerText(s, maxLen = 80) {
  return String(s ?? '')
    .replace(/[\x00-\x1f\x7f-\x9f]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

function merged(parts) {
  const p = [], n = [], c = []
  for (const [w, h, l, x, y, z, color] of parts) {
    const g = new THREE.BoxGeometry(w, h, l).toNonIndexed()
    g.translate(x, y, z)
    p.push(...g.attributes.position.array)
    n.push(...g.attributes.normal.array)
    const col = new THREE.Color(color)
    for (let i = 0; i < g.attributes.position.count; i++) c.push(col.r, col.g, col.b)
    g.dispose()
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  return geo
}
// Fixed-capacity instance pool with reusable slots.
class Pool {
  constructor(scene, geometry, material, capacity, shadow) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = !!shadow
    this.mesh.count = 0
    this.free = []
    this.used = 0
    this.cap = capacity
    this.m = new THREE.Matrix4()
    this.q = new THREE.Quaternion()
    this.e = new THREE.Euler(0, 0, 0, 'YXZ')
    this.p = new THREE.Vector3()
    this.s = new THREE.Vector3(1, 1, 1)
    this.dirty = false
    scene.add(this.mesh)
  }
  alloc() {
    if (this.free.length) return this.free.pop()
    if (this.used >= this.cap) return -1
    this.mesh.count = ++this.used
    return this.used - 1
  }
  set(slot, x, y, z, yaw, s = 1, tiltX = 0, tiltZ = 0) {
    if (slot < 0) return
    this.e.set(tiltX, yaw, tiltZ, 'YXZ')
    this.q.setFromEuler(this.e)
    this.p.set(x, y, z)
    this.s.set(s, s, s)
    this.m.compose(this.p, this.q, this.s)
    this.mesh.setMatrixAt(slot, this.m)
    this.dirty = true
  }
  tint(slot, color) {
    if (slot >= 0) this.mesh.setColorAt(slot, color)
  }
  release(slot) {
    if (slot < 0) return
    this.set(slot, 0, -500, 0, 0, 0.0001)
    this.free.push(slot)
  }
  flush() {
    if (!this.dirty) return
    this.dirty = false
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}

export async function openWorld({ build, race = null, mission = null, audio = null, sound = () => true, music = null, musicEnabled = () => true, progress = null, opened = null, earn = () => {}, fine = () => 0, cash = () => 0, exit = () => {}, quality, online = null, storage: accountStorage = null, upgrades: extUpgrades = null, tactical: extTactical = null, onBuildChange = null, garage = null, cancelled = null, trial = 0 } = {}) {
  if (!valid(build)) build = { ...stock }
  const base = new URL('./map/', import.meta.url)
  const get = async (name) => {
    const r = await fetch(new URL(name, base))
    if (!r.ok) throw Error('Street map missing. Run tools/osm_tiles.py to import it.')
    return r.json()
  }
  const [manifest, overview] = await Promise.all([get('index.json'), get('overview.json')])
  const proj = projection(manifest.projection)
  // Ground heights. A map pack without them is driven as flat ground.
  await progress?.('Raising the hills', 0.2, MISSIONS[mission]?.title)
  let terrain = new Terrain()
  // Scripted checks may supply their own heights: { meta, buffer }.
  if (window.__kassieTestHeights) terrain = new Terrain(window.__kassieTestHeights.meta, window.__kassieTestHeights.buffer)
  else if (manifest.heights) {
    const r = await fetch(new URL(manifest.heights.file + '?v=' + manifest.stamp, base))
    if (!r.ok) throw Error('Elevation data missing. Check public/map/' + manifest.heights.file + '.')
    terrain = new Terrain(manifest.heights, await r.arrayBuffer())
  }
  await progress?.('Rolling out the cars', 0.3)
  const probe = document.createElement('canvas')
  const gl = probe.getContext('webgl2')
  if (!gl) throw Error('This computer has no WebGL 2 graphics support, which free roam needs.')
  const software = /SwiftShader|llvmpipe|Software/i.test(String(gl.getParameter(gl.RENDERER)) + (gl.getExtension('WEBGL_debug_renderer_info') ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : ''))
  const low = quality === 'low' || software
  gl.getExtension("WEBGL_lose_context")?.loseContext()
  const [{ buildCar, bodies }, weatherModule, unrestModule] = await Promise.all([
    import('./cars3d.js'),
    import('./weather.js').catch(() => null),
    import('./unrest.js').catch(() => null),
  ])

  // ---- page ---------------------------------------------------------------------------------
  if (!document.getElementById('roam-style')) {
    const link = el('link')
    link.id = 'roam-style'
    link.rel = 'stylesheet'
    link.href = new URL('./world.css', import.meta.url).pathname
    document.head.append(link)
  }
  const root = el('section')
  // Sbu's street name (reputation.js), made first: the HUD, the menus and arrive() read it.
  // The caller passes the active local profile's storage (accounts.js, via game.js) so every
  // save below stays with that profile; without one, free roam uses localStorage as before.
  let storage = accountStorage ?? null
  if (!storage) try { storage = localStorage } catch {}
  const fame = storage ? createReputation(storage) : createReputation()
  let hotPeak = 0, wasHot = 0
  // The day and the hour (worldclock.js; a story drive brings its own hour), what he has done (deeds.js), where
  // the money comes from and goes (money.js), and what hooks into all of it (features.js): the features are
  // added once the world stands, just before the start.
  const calendar = createWorldClock(storage ?? undefined, { hour: mission ? MISSIONS[mission]?.hours ?? (mission === 'lose-tail' ? 21 + 50 / 60 : mission === 'rank-run' ? 22.5 : 17.85) : null })
  const deeds = createDeeds(storage ?? undefined, { day: () => calendar.day })
  const book = createMoney(storage ?? undefined, { played: () => played, day: () => calendar.day })
  const features = createFeatures()
  const tuned = (what, value, detail) => features.tune(what, value, detail) // what the features make of a number (features.js)
  root.id = 'roam-world'
  if (low) root.classList.add('low-gfx')
  root.innerHTML = `<canvas id="rw-view"></canvas><div id="rw-cam" hidden><i></i><b>● REC</b><span id="rw-stamp"></span></div>
    <div id="rw-top"><div id="rw-street"><small id="rw-suburb"></small><strong id="rw-name"></strong></div>
      <div id="rw-goal" hidden><div class="rw-goal-head"><small id="rw-goal-title"></small><b id="rw-goal-pay"></b></div><strong id="rw-goal-text"></strong><div class="rw-goal-row"><span id="rw-goal-meta"></span><span id="rw-goal-clock"></span></div><div id="rw-goal-bar"><div></div></div><p id="rw-goal-rivals" hidden></p></div>
      <div id="rw-status"><span id="rw-clock"></span><span id="rw-cash"><b></b><i></i></span><span id="rw-hot" hidden></span><div id="rw-heat" aria-label="Heat"></div><span id="rw-mult" hidden></span><span id="rw-fame"></span><span id="rw-bounty"></span><span id="rw-turf"></span><span id="rw-grid"></span><div id="rw-hustle" hidden><b id="rw-hustle-score"></b><span id="rw-hustle-line"></span><i id="rw-hustle-bar"></i></div><div id="rw-docket" hidden><small id="rw-docket-title"></small><b id="rw-docket-pips"></b><div><i id="rw-docket-bar"></i></div></div></div></div>
    <div id="rw-route" hidden><span>↑</span></div>
    <div id="rw-fun-nav" hidden role="button" tabindex="0" title="Click to route GPS"><i id="rw-fun-arrow">↑</i><strong id="rw-fun-label"></strong><small id="rw-fun-dist"></small></div>
    <div id="rw-lights" hidden><div class="rw-bulbs"><i id="rw-bulb-1"></i><i id="rw-bulb-2"></i><i id="rw-bulb-3"></i></div><strong id="rw-lights-word"></strong><small id="rw-lights-hint">HOLD W IN GREEN FOR PERFECT LAUNCH</small></div>
    <div id="rw-rec" hidden>REC</div>
    <div id="rw-gps" hidden><b id="rw-gps-sign"></b><span><strong id="rw-gps-dist"></strong><small id="rw-gps-name"></small></span><p id="rw-gps-line"></p></div>
    <div id="rw-telemetry" hidden></div>
    <canvas id="rw-map" width="232" height="232"></canvas>
    <div id="rw-dash">
      <div id="rw-def-badges"><span id="rw-armour-badge"></span><span id="rw-glass-badge"></span><span id="rw-tyre-badge"></span></div>
      <div class="rw-dash-acts"><button id="rw-gadget" type="button" title="Tactical gadget (1)" aria-label="Tactical gadget"></button><button id="rw-toys-btn" type="button" title="Quick-Action Toy Wheel (\`)" aria-label="Quick-Action Toy Wheel">TOYS</button></div>
      <div id="rw-bars"><label>Boost</label><div><i id="rw-tank"></i></div><label id="rw-draft-label" hidden>Draft</label><div id="rw-draft-box" hidden><i id="rw-draft"></i></div><label id="rw-body-word">Body</label><div><i id="rw-body"></i></div><label>Armour</label><div><i id="rw-armour"></i></div><label>Slow</label><div><i id="rw-slow"></i></div><label id="rw-fuel-word" hidden>Fuel</label><div id="rw-fuel-box" hidden><i id="rw-fuel"></i></div></div>
      <div id="rw-speed"><strong>0</strong><small>km/h</small><em id="rw-limit" role="button" tabindex="0" title="Click to cycle speed limiter (Off · 60 · 120)"></em></div>
      <div id="rw-power" hidden><small id="rw-power-lbl">PSI</small><div><i id="rw-power-bar"></i></div></div>
      <div id="rw-shift"><i></i><b id="rw-shift-zone" hidden></b></div>
      <div id="rw-signal" hidden></div>
    </div>
    <div id="rw-bust" hidden><small id="rw-bust-label">BUSTING…</small><div class="rw-bust-track"><i id="rw-bust-bar"></i></div></div>
    <div id="rw-offer" hidden></div>
    <div id="rw-call" role="group" aria-label="Somebody asks" hidden></div>
    <div id="rw-ask" role="group" aria-label="A question" hidden></div>
    <div id="rw-free" role="group" aria-label="Just because" hidden></div>
    <div id="rw-callout" hidden aria-live="polite"><small id="rw-callout-sub"></small><strong id="rw-callout-main"></strong></div>
    <div id="rw-toast" aria-live="polite"></div><div id="rw-flash"></div><div id="rw-air" hidden></div><div id="rw-result" hidden aria-live="polite"></div>
    <aside id="rw-customizer" hidden aria-label="Live car customizer"></aside>
    <div id="rw-hint" hidden><strong>Driving</strong>${FIRST.map(([k, what]) => `<kbd>${k}</kbd><span>${what}</span>`).join('')}</div>
    <a id="rw-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors · ODbL</a>
    <div id="rw-toys" hidden role="menu" aria-label="Quick-Action Toy Wheel"><div class="rw-toys-ring"><div class="rw-toys-hub"><small>TOYS · \`</small><strong id="rw-toys-title">Quick Actions</strong><span id="rw-toys-desc">Click or press 1–8 · Esc closes</span></div>${TOY_SLICES.map((s, i) => `<button type="button" class="rw-toy-slice tone-${s.tone}" data-toy="${s.id}" data-idx="${i}" role="menuitem" style="--a:${i * 45}deg"><kbd>${s.key}</kbd><b>${s.short}</b><em>${s.hint}</em></button>`).join('')}</div><div id="rw-toys-mp" class="rw-toys-mp" hidden><button type="button" data-mp="hub">Online Hub</button><button type="button" data-mp="chat">Quick-Chat</button><button type="button" data-mp="race">Host Race</button><button type="button" data-mp="crown">Kasi Crown</button></div></div>
    <div id="rw-panel" hidden></div>
    <div id="rw-loading"><label>Gauteng &nbsp; / &nbsp; South Africa</label><strong>Loading streets…</strong><span>Reading the local map</span></div>`
  // Esc on the loading dialog went back to the garage: no world opens over it.
  if (cancelled?.()) return
  document.querySelector('main').append(root)
  const $ = (id) => root.querySelector('#rw-' + id)
  // Every data source in the map pack is credited on screen.
  // Satellite ground colour, when the map pack has it.
  await progress?.('Painting the veld', 0.4)
  const imagery = await openGround(base, { stamp: manifest.stamp })
  let credits = (manifest.sources?.length ? manifest.sources.map((q) => q.attribution).filter(Boolean).join('  ·  ') : '© OpenStreetMap contributors · ODbL') + (imagery.on ? '  ·  ' + (imagery.meta.source?.attribution ?? 'Contains modified Copernicus Sentinel data') : '')
  // The driving view carries a short line. The full notices are in the pause menu and public/map/NOTICE.txt.
  const brief = { dem: 'Copernicus DEM', footprints: 'Microsoft footprints' }
  $('credit').textContent = manifest.sources?.length ? manifest.sources.map((q) => brief[q.id] ?? (q.attribution.length < 40 ? q.attribution : q.data)).join(' · ') + (imagery.on ? ' · Sentinel-2' : '') : credits
  // With many sources the line would run under the key tips: OpenStreetMap stays, the rest are a key away.
  if ((manifest.sources?.length ?? 0) + (imagery.on ? 1 : 0) > 3) $('credit').textContent = '© OpenStreetMap contributors · Copernicus · all sources: Esc'
  const canvas = $('view')
  const renderer = createRenderer({ canvas, low })
  const maxAniso = renderer.capabilities?.getMaxAnisotropy?.() || 4
  const texAniso = min(low ? 4 : 8, maxAniso)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 6000)
  let weather = null
  try {
    weather = weatherModule?.createWeather({ scene, renderer, camera, shadows: low ? 'near' : 'wide', low }) ?? null
  } catch (e) {
    console.error('weather', e)
  }
  if (low) renderer.shadowMap.enabled = false
  if (!weather) {
    scene.background = new THREE.Color(0x9fc3e6)
    scene.fog = new THREE.Fog(0xb9cfe0, 300, 2600)
    scene.add(new THREE.HemisphereLight(0xcfe2ff, 0x6b6350, 1.1))
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4)
    sun.position.set(-300, 500, -200)
    scene.add(sun)
  }
  const unrestStopIds = new Set()
  const pendingTimers = new Set()
  const schedule = (fn, ms) => {
    const id = setTimeout(() => { pendingTimers.delete(id); fn() }, ms)
    pendingTimers.add(id)
    return id
  }
  function clearUnrestStops() {
    for (const z of unrest?.zones ?? []) unrestStopIds.add(z.id)
    unrest?.clear()
    if (unrestStopIds.size) {
      traffic.stops = traffic.stops.filter((st) => !unrestStopIds.has(st.id))
      unrestStopIds.clear()
    }
  }
  let unrest = null
  try {
    unrest = unrestModule?.createUnrest({ scene }) ?? null
  } catch (e) {
    console.error('unrest', e)
  }
  const city = new City(terrain)
  city.plots = mission ? [] : PLOTS.map((p) => ({ ...p }))
  city.scenery = 'later' // garden walls are added a tile at a time, between frames (see settle)
  // Published heights of well-known buildings, when the map pack lists any.
  try {
    const r = await fetch(new URL('landmarks.json?v=' + manifest.stamp, base))
    if (r.status === 200)
      city.landmarks = (await r.json()).filter((m) => m.height_m > 2 && m.height_m < 400).map((m) => {
        const [x, z] = proj.world(m.lat, m.lon)
        return { x, z, h: m.height_m, name: m.name }
      })
  } catch {}
  if (city.landmarks.length) credits += '  ·  Landmark heights: CTBUH Skyscraper Center, Wikidata'
  // Bottle stores, taverns, cannabis clubs, markets, spaza shops and police stations (tools/osm_shops.py).
  await progress?.('Opening the taverns', 0.5)
  let shopsDoc = null
  try {
    const r = await fetch(new URL('shops.json?v=' + manifest.stamp, base))
    if (r.status === 200) shopsDoc = await r.json()
  } catch {}
  // Walk-in places the shops file does not hold (tools/venues.mjs): cannabis lounges, clubs, parlours.
  let venuesDoc = null
  try {
    const r = await fetch(new URL('venues.json?v=' + manifest.stamp, base))
    if (r.status === 200) venuesDoc = await r.json()
  } catch {}
  // Bus lanes, BRT stations, give-way signs and marked crossings (tools/osm_transit.py, read by transit.js),
  // and the named outlines the pack's points of interest miss (places.json: OR Tambo, FNB Stadium, Sandton
  // City, Wits, the Union Buildings), which search then finds. Zoo enclosures leave the list of sights.
  // Not cached by stamp: both are rebuilt from the same pack by a separate tool.
  let transitDoc = null
  try {
    const r = await fetch(new URL('transit.json', base), { cache: 'no-store' })
    if (r.status === 200) transitDoc = await r.json()
  } catch {}
  try {
    const r = await fetch(new URL('places.json', base), { cache: 'no-store' })
    const d = r.status === 200 ? await r.json() : null
    if (d?.add) {
      manifest.mapped = manifest.pois // as the pack has them (taxiwork.js: its ranks are planned on these)
      const hidden = new Set((d.hide ?? []).map((h) => h[0] + '@' + Math.round(h[1] / 50) + ',' + Math.round(h[2] / 50)))
      manifest.pois = manifest.pois.filter((p) => !hidden.has(p[0] + '@' + Math.round(p[2] / 50) + ',' + Math.round(p[3] / 50))).concat(d.add)
    }
  } catch {}
  credits += '  ·  Carjacking hotspots: SAPS crime statistics, 2024/25 Q1 and Q3'
  // What each building is likely to be (public/looks.js, looks.pack): used only when built for this pack.
  // looksOn: their version (a hash of looks.pack, which changes when the rules do; the stamp does not),
  // so a browser never keeps looks from before a rebuild.
  let looksOn = null
  try {
    const r = await fetch(new URL('looks.json', base), { cache: 'no-store' })
    const d = r.status === 200 ? await r.json() : null
    if (d?.stamp === manifest.stamp) looksOn = d.version ?? manifest.stamp
  } catch {}
  // Fixed speed cameras mapped in OpenStreetMap (tools/osm_cameras.py; barriers.js draws them).
  let cameraRows = []
  try {
    const r = await fetch(new URL('cameras.json?v=' + manifest.stamp, base))
    if (r.status === 200) cameraRows = (await r.json()).cameras ?? []
  } catch {}
  await progress?.('Waking up the taxis', 0.6)
  const ground = (x, z) => terrain.height(x, z)
  // A bridge pier may stand where no street at ground level passes.
  // True where another raised deck covers (x, z) at about height y.
  const deckJoined = (x, z, y, own) => {
    const cx = floor(x / 25), cz = floor(z / 25)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = city.cell(cx + i, cz + j)
        if (!c) continue
        for (const { e, i: k } of c.decks) {
          if (e === own) continue
          const q = e.pts, ax = q[2 * k], az = q[2 * k + 1], dx = q[2 * k + 2] - ax, dz = q[2 * k + 3] - az, l2 = dx * dx + dz * dz
          const t = l2 ? ((x - ax) * dx + (z - az) * dz) / l2 : -1
          if (t < 0 || t > 1 || hypot(x - ax - dx * t, z - az - dz * t) > e.width / 2 + 0.3) continue
          // As far down as City.surface lets a car roll off one deck onto the next.
          const rise = city.roadY(e, k, t, x, z) - y
          if (rise < 0.7 && rise > -0.95) return true
        }
      }
    return false
  }
  // A pier may stand only where nothing it would pass through lies between the ground and its top:
  // no street, ramp or lower deck, no railway (at ground or on its own bridge) and no building.
  // The footing is checked corner to corner, at the size city.js draws it (its structure()).
  const pierClear = (x, z, own, top = Infinity) => {
    if (landmarks.carries(own)) return false
    const near = (px, pz, ax, az, bx, bz) => {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0
      return [hypot(px - ax - dx * t, pz - az - dz * t), t]
    }
    // The footing's own direction, from the nearest stretch of its deck.
    let fx = 1, fz = 0, bd = Infinity
    if (own?.pts)
      for (let i = 0; i + 3 < own.pts.length; i += 2) {
        const [d] = near(x, z, own.pts[i], own.pts[i + 1], own.pts[i + 2], own.pts[i + 3])
        if (d >= bd) continue
        bd = d
        const len = hypot(own.pts[i + 2] - own.pts[i], own.pts[i + 3] - own.pts[i + 1]) || 1
        fx = (own.pts[i + 2] - own.pts[i]) / len
        fz = (own.pts[i + 3] - own.pts[i + 1]) / len
      }
    const a = 0.7, b = min((own?.width ?? 8) * 0.3, 2.6), reach = hypot(a, b)
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + fx * a * u - fz * b * v, z + fz * a * u + fx * b * v])
    const foot = [[x, z], ...corners, ...corners.map(([px, pz], i) => [(px + corners[(i + 1) % 4][0]) / 2, (pz + corners[(i + 1) % 4][1]) / 2])]
    const cx = floor(x / 25), cz = floor(z / 25)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const c = city.cell(cx + i, cz + j)
        if (!c) continue
        for (const { e, i: k } of c.roads) {
          if (e === own) continue
          const q = e.pts
          const [d, t] = near(x, z, q[2 * k], q[2 * k + 1], q[2 * k + 2], q[2 * k + 3])
          if (d >= e.width / 2 + reach + 0.55) continue
          // A deck passing above the pier's top is clear of it (the pier stands under it); any lower is in the way.
          if (e.lift && city.roadY(e, k, t, x, z) > top + 0.3) continue
          if (foot.some(([px, pz]) => near(px, pz, q[2 * k], q[2 * k + 1], q[2 * k + 2], q[2 * k + 3])[0] < e.width / 2 + 0.55)) return false
        }
      }
    // Railways (not in the cells): the lines of the tiles round the point.
    const tx = floor(x / TILE), ty = floor(-z / TILE)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const t = city.tiles.get(tx + i + '_' + (ty + j))
        for (const l of t?.lines ?? []) {
          if (l.kind !== 0) continue
          const q = l.pts
          for (let k = 0; k + 3 < q.length; k += 2) {
            const m = 1.9 + reach + 1
            if (min(q[k], q[k + 2]) > x + m || max(q[k], q[k + 2]) < x - m || min(q[k + 1], q[k + 3]) > z + m || max(q[k + 1], q[k + 3]) < z - m) continue
            const [d, s] = near(x, z, q[k], q[k + 1], q[k + 2], q[k + 3])
            if (d >= 1.9 + reach) continue
            if (l.lift) { const n = k / 2, y = l.top[n] + (l.top[n + 1] - l.top[n]) * s; if (y > top + 0.3) continue }
            if (foot.some(([px, pz]) => near(px, pz, q[k], q[k + 1], q[k + 2], q[k + 3])[0] < 1.9)) return false
          }
        }
      }
    // Buildings: any footing point inside one that stands between the ground and the pier's top.
    // (base is the building's floor height above the ground, as city.cells keep it.)
    const rise = top - ground(x, z)
    for (const [px, pz] of foot) {
      const bld = city.inBuilding(px, pz)
      if (bld && !bld.over && bld.base < rise) return false
    }
    return true
  }
  // Night signs, their light on the street and their reflection in wet tar (neon.js).
  const neon = createNeon({ scene, low, anisotropy: min(4, renderer.capabilities.getMaxAnisotropy()), stamp: manifest.stamp })
  // Security cameras, rubbish, roadworks, building sites and potholes (streetExtras.js).
  const extras = createExtras({ scene, low, stamp: manifest.stamp })
  // Freeway furniture (highway.js): median barrier with lighting masts, guardrail, delineators,
  // emergency phones and the N1 exit gantries. It lights the freeways itself.
  const highway = createHighway({ scene, low, proj, stamp: manifest.stamp })
  // Mapped walls, fences, gates, booms and toll plazas (barriers.js, from the Blender session). The
  // masonry is filed by the City as thin buildings; the rest it draws and collides itself.
  const barriers = createBarriers({ scene, low, stamp: manifest.stamp })
  // Ponte, the Hillbrow and Orlando towers, FNB Stadium, the Mandela Bridge... as they are (landmarks.js), and
  // the toll gantries and plazas with their booms (tollgates.js), where barriers.js found their places.
  const landmarks = createLandmarks({ scene, world: (lat, lon) => proj.world(lat, lon), ground })
  barriers.lend(landmarks.blocks)
  // The Indian shopping streets, and the traders on the kerb (traders.js).
  const traders = createTraders({ scene, world: (lat, lon) => proj.world(lat, lon), ground })
  barriers.lend(traders.blocks)
  const tollgates = createTollgates({ scene, low, nameAt: tollName })
  barriers.tollModels = true
  let tollSeen = -1
  // Passenger trains on the mapped lines to a timetable from the clock (the marketing session's trains.js,
  // map/rail.json). They lower the level-crossing booms and lamps (barriers.js) as they come.
  const trains = createTrains({ scene, city, ground, low, stamp: manifest.stamp })
  barriers.trainNear = (x, z, r) => !!trains.near(x, z, r)
  // Shacks, backyard rooms, outbuildings and township houses as built models (dwellings.js); city.js
  // leaves out their boxes but keeps the outlines for collision.
  const homes = createDwellings({ scene, low, stamp: manifest.stamp })
  // Swaying grass round the car, and the bushes (roam.js shrubs) a car can hide in.
  const greens = createGrass({ scene, city, ground, imagery, low })
  // The land past the streamed tiles, out to the horizon (farland.js): ridges and mountains.
  const farland = createFarland({ scene, terrain, low })
  let inCover = false
  // Free-roam extras (dev-tools' logic, Blender's drawing): drift and flat-out strips on real streets,
  // ad boards to smash and collect, drops to bring down on a chase, slow motion, takedown bounties and
  // photo mode. The names on screen are the game's own.
  const readMap = (name, empty) => fetch(new URL(name, base), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : empty)).catch(() => empty)
  const [stripData, boardData] = await Promise.all([readMap('zones.json', { zones: [] }), readMap('boards.json', { boards: [] })])
  const zones = createZones(stripData, storage ?? undefined)
  const marks = createZoneMarks({ scene, zones: stripData.zones ?? [], low })
  const boards = createBoards(boardData, storage ?? undefined)
  // The one paid-advert counter that breakers.js, adboards.js and adsites.js share (initialized with per-profile storage first).
  const paidAds = adSlots({ storage: storage ?? undefined })
  const ads = createAdBoards({ scene, low, paid: paidAds })
  // Sponsors' ad sites (Blender's adsites.js): roadside monopoles, rank banners, wall posters and the bus
  // shelters' lit panels, house adverts where nobody has booked. The monopoles are solid through barriers.js.
  const adSites = createAdSites({ scene, low, barriers, ground, paid: paidAds })
  const slowmo = createSlowmo()
  const takedowns = createTakedowns(storage ?? undefined)
  const drops = createBreakers({ scene, low, paid: paidAds, clear: (x, z, r) => !barriers.walls(x, z, r).length && !barriers.blocks(x, z, r).length && !extras.blocks(x, z, r).length })
  const stuntDrive = createStuntDrive()
  const shuntCombat = createShuntCombat()
  const carLights = createCarLights()
  const breakerSpec = createBreakerSpectacle()
  const hustlePush = createHustlePush()
  const toyWheel = createToyWheel()
  const actionCue = createCueController({ minHold: 0.55 })
  const dashFeel = createDashFeel()
  let roadLimitKmh = 0, lastFunTarget = null, offerCue = null, offerRacerKind = '', offerVenueKerb = false, cueScanAt = -1, cachedCueBits = null
  let stuntSmokeBoost = 0, stuntAccMult = 1, stuntTopAdd = 0, stuntWheelspin = 0
  let lastLightsOut = carLights.output(null, {}), lastStuntSpin = stuntDrive.spinning, earlyBankPending = false
  const STRIP = { drift: 'Drift strip', speed: 'Flat-out strip' }
  // zones.json names end in Drift or Speed; the label says which, so the street name is enough.
  const stripName = (name = '') => name.replace(/\s+(Drift|Speed)$/, '')
  const UNIT_NAMES = { patrol: 'KSS patrol car', kestrel: 'Kestrel', firm: 'Private security bakkie', tactical: 'Tactical unit', rhino: 'Rhino', military: 'Ndlovu carrier', recovery: 'Recovery bakkie', response: 'Armed response car' }
  let nearBoards = [], boardsIn = 0, stripShown = false, photo = null
  // The takedown camera: a moment's look back, in slow motion, at a unit the player has just wrecked.
  let shot = null, shotAt = -99
  // Ad networks (adnetwork.js: Anzu, Gadsme, Adverty, Frameplay) fill cells no direct sponsor has.
  // Nothing loads unless an SDK is installed under public/vendor/<id>/ and the player consented (game.js).
  // The pause menu shows the switch only where at least one SDK is installed (adsInstalled).
  let adNet = null, adOff = null, adGone = false, adsInstalled = false, adEpoch = 0
  const startAds = () => {
    const epoch = ++adEpoch
    if (!consented()) return Promise.resolve()
    return loadAdNetworks().then((net) => {
      if (!net) return
      if (epoch !== adEpoch || adGone || !consented() || adNet) return net.dispose?.()
      adNet = net
      adOff = paidAds.attach(net)
    }).catch((e) => console.warn('adnetwork:', e?.message ?? e))
  }
  const stopAds = () => { adEpoch++; adOff?.(); adOff = null; adNet?.dispose?.(); adNet = null }
  if (!globalThis.bridge) {
    Promise.all(NETWORK_ORDER.map((id) => fetch(`vendor/${id}/${id === 'anzu' ? 'anzu' : 'config'}.json`, { cache: 'no-store' }).then((r) => r.status === 200, () => false)))
      .then((hits) => { adsInstalled = hits.some(Boolean) })
    startAds()
  }
  // Crime networks (networks.js): five invented networks with turf, fronts and feuds. A network that has
  // marked the car sends its people on its own ground; the job board (U) gives their runs and hits.
  const nets = createNetworks({ places: manifest.places.map((p) => ({ name: p[0], x: p[2], z: -p[3] })), world: (lat, lon) => proj.world(lat, lon), storage: storage ?? undefined })
  const NET = Object.fromEntries(NETWORKS.map((n) => [n.id, n]))
  let netSquad = null, netIn = 0, netAt = null, netSaid = -99
  // Roundabout islands (roundabouts.js): a kerbed mound in every mapped roundabout, which a car can
  // jump. Their lift adds to the speed humps' in the one hook handling.js and the traffic read.
  const islands = createIslands({ scene, city, ground })
  const transit = createTransit({ scene, city, ground, low, data: transitDoc ?? { tiles: {} } })
  barriers.lend((x, z, reach) => transit.blocks(x, z, reach))
  // Turn arrows in the lanes before junctions (the marketing session's lanearrows.js, OSM turn:lanes).
  const laneArrows = createLaneArrows({ scene, city, ground, low, stamp: manifest.stamp })
  // Airfields (the marketing session's aero.js): runways, taxiways and aprons laid and painted on the ground.
  const aero = createAero({ scene, city, terrain, low, stamp: manifest.stamp })
  city.airfield = (x, z) => aero.paved(x, z) || landmarks.covers(x, z) || onGround(x, z)
  // The road itself rises over tree roots and sinks in potholes (roadwear.js, streetExtras.js).
  const roots = createWear()
  city.mapped = Object.assign(Object.create(barriers), { rise: (x, z, h) => barriers.rise(x, z, h) + islands.rise(x, z, h) + roots.rise(x, z, h) + extras.rise(x, z, h) })
  // Modelled heaps of brick and bent steel that stand where a building came down (rubbleHeap.js).
  const heaps = createHeaps(scene, { low, stamp: manifest.stamp })
  const cityView = createCity(scene, { anisotropy: texAniso, terrain, low, clear: pierClear, joined: deckJoined, imagery, neon })
  const controls = loadControls(storage)
  const persistControls = () => saveControls(storage, controls)
  const shop = extUpgrades ?? createUpgrades(storage ?? undefined)
  const tacticalShop = extTactical ?? createTacticalStore(storage ?? undefined)
  const activeGadgetId = () => (tacticalShop.owns(controls.gadget) ? controls.gadget : 'none')
  const tactical = createTacticalRuntime(activeGadgetId)
  let customTab = 'lights'
  let tacPulseAge = 0
  let tacPulseKind = ''
  const empire = createEmpire(storage ?? undefined, { street: {} })
  const guild = createGuild(storage ?? undefined)
  const mod = createModeration(storage ?? undefined)
  const knownPeers = new Set()
  const filteredListeners = new Set()
  const listenerWraps = new Map()
  const emitLeaveLocal = (id) => {
    for (const fn of filteredListeners) try { fn({ type: 'mesh-leave', id }) } catch {}
  }
  const filteredOnline = online ? {
    ...online,
    send: (...a) => online.send?.(...a),
    event: (...a) => online.event?.(...a),
    on(fn) {
      if (listenerWraps.has(fn)) return
      const wrap = (m) => {
        if (m?.type === 'mesh-left') {
          knownPeers.clear()
        } else if (m?.type === 'mesh-world') {
          knownPeers.clear()
          if (Array.isArray(m.members)) for (const id of m.members) knownPeers.add(id)
        } else if (m?.type === 'mesh-join' && typeof m.id === 'string') {
          knownPeers.add(m.id)
          if (!mod.allowInvite(m.id)) return
        } else if ((m?.type === 'mesh-leave' || m?.type === 'mesh-kicked') && typeof m.id === 'string') {
          knownPeers.delete(m.id)
        } else if (m?.type === 'mesh-car' && typeof m.id === 'string') {
          knownPeers.add(m.id)
          if (!mod.allowCar(m.id)) return
        } else if (m?.type === 'mesh-world-event' && typeof m.from === 'string') {
          const gate = moderationGateOf(m.event?.type)
          if (gate === 'chat' && !mod.allowMessage(m.from)) return
          if ((gate === 'invite' || gate === 'gameplay') && !mod.allowInvite(m.from)) return
          if (gate === 'car' && !mod.allowCar(m.from)) return
        }
        fn(m)
      }
      listenerWraps.set(fn, wrap)
      filteredListeners.add(fn)
      return online.on?.(wrap)
    },
    off(fn) {
      filteredListeners.delete(fn)
      const w = listenerWraps.get(fn) ?? fn
      listenerWraps.delete(fn)
      return online.off?.(w)
    },
    get active() { return online.active },
    get state() { return online.state },
    get room() { return online.room },
    get lanOnly() { return online.lanOnly },
    get onionOnly() { return online.onionOnly },
    get i2pOnly() { return online.i2pOnly },
    get relay() { return online.relay },
    get tunnelFailover() { return online.tunnelFailover },
    get tunnelStatus() { return online.tunnelStatus },
    get tunnelUrl() { return online.tunnelUrl },
    get tunnelHint() { return online.tunnelHint },
    get transport() { return online.transport },
    get onionHops() { return online.onionHops },
    get inviteTicket() { return online.inviteTicket },
    get ownB32() { return online.ownB32 },
    get i2pB32() { return online.i2pB32 },
    get netdbCount() { return online.netdbCount },
    get i2p() { return online.i2p },
    get lanRooms() { return online.lanRooms },
    get peers() { return online.peers },
    get members() { return online.members },
    get i2pPort() { return online.i2pPort },
    get mapStamp() { return online.mapStamp },
    set mapStamp(v) { online.mapStamp = v },
    lanScan: (...a) => online.lanScan?.(...a),
    startTunnel: (...a) => online.startTunnel?.(...a),
    stopTunnel: (...a) => online.stopTunnel?.(...a),
    joinRoom: (...a) => online.joinRoom?.(...a),
    leave: (...a) => online.leave?.(...a),
    setRoom: (...a) => online.setRoom?.(...a),
    setI2pPort: (...a) => online.setI2pPort?.(...a),
    onPillClick: (...a) => online.onPillClick?.(...a),
    toggle: () => online.toggle?.(holdWorld),
  } : online
  // One fact in the strip along the top of a menu.
  const chip = (label, value) => {
    const c = el('span', 'rw-chip')
    c.append(el('small', '', label), el('b', '', value))
    return c
  }
  // The office of his own business (empirePages.js).
  function empirePanel() {
    features.get('empire')?.open()
    if (!hushed && !$('panel').hidden) { hushed = true; stage.hush?.(true) }
  }
  function guildPanel() {
    const g = guild.snapshot()
    const actions = el('div', 'rw-actions')
    actions.append(button('Back', closePanel, 'rw-main'))
    const col = el('div', 'rw-settings')
    if (!g) {
      const box = el('div', 'rw-group')
      const nameIn = el('input', ''); nameIn.placeholder = 'Guild name (e.g. Jozi Runners)'
      const tagIn = el('input', ''); tagIn.placeholder = 'TAG (2–5 chars)'; tagIn.maxLength = 5
      box.append(el('h3', '', 'Start a Multiplayer Guild'), nameIn, tagIn, button('Create Guild', () => {
        const r = guild.create({ name: nameIn.value, tag: tagIn.value, colour: GUILD_COLOURS[0] })
        say(r.ok ? `Guild [${r.guild.tag}] created` : r.error || 'Invalid guild details', 3)
        guildPanel()
      }, 'rw-main'))
      col.append(box)
    } else {
      const memList = Object.values(g.members ?? {})
      const info = el('div', 'rw-group')
      const safeTag = sanitizePeerText(g.tag, 5)
      const safeName = sanitizePeerText(g.name, 28)
      info.append(
        el('h3', '', `[${safeTag}] ${safeName}`),
        el('p', '', `Bank: ${money(g.bank)} · Members: ${memList.length}`),
        button('Deposit R5 000', () => {
          if (!wallet.spend(5000, 'Guild bank deposit')) return say('Need R5 000', 2)
          const r = guild.deposit(5000)
          if (!r.ok) {
            wallet.earn(5000, 'Guild deposit refund')
            say(r.error || 'Deposit failed', 2)
          } else {
            const refund = 5000 - (r.delta ?? 5000)
            if (refund > 0) wallet.earn(refund, 'Guild deposit refund')
            say(`Deposited ${money(r.delta ?? 5000)} to guild bank`, 2)
          }
          guildPanel()
        }),
        button('Withdraw R5 000', () => {
          const n = min(5000, guild.snapshot()?.bank ?? 0), r = guild.withdraw(n)
          if (r.ok) wallet.earn(n, 'Guild bank withdrawal')
          say(r.ok ? `Withdrew ${money(n)} from the guild bank` : n > 0 ? 'Only a boss or underboss can withdraw' : 'The guild bank is empty', 2)
          guildPanel()
        }),
        button('Drop Guild Rally Beacon', () => {
          const ev = guild.rally('Guild meet', round(car.x), round(car.z))
          if (ev && online?.active && online?.event && online.mapStamp) {
            online.event({ ...ev, map: online.mapStamp })
            say('Guild rally beacon broadcast', 3)
          } else {
            rallyPin = { x: car.x, z: car.z, until: clock + 60 }
            say('Guild rally pinned locally', 3)
          }
        }, 'rw-main'),
        button('Send Guild Callout', () => {
          const ev = guild.callout('Rolling out now!')
          if (ev && online?.active && online?.event && online.mapStamp) {
            online.event({ ...ev, map: online.mapStamp })
            say('Guild callout sent', 2)
          } else say('Guild callout ready when online', 2)
        }),
        button('Leave Guild', () => {
          // The bank is this player's own deposits and bonuses: it comes along.
          const bank = guild.snapshot()?.bank ?? 0
          guild.leave()
          if (bank > 0) wallet.earn(bank, 'Guild bank')
          say('Left guild' + (bank > 0 ? '  ·  ' + money(bank) + ' back from its bank' : ''), 3)
          guildPanel()
        }),
      )
      const goalsBox = el('div', 'rw-group')
      goalsBox.append(el('h3', '', 'Shared Guild Goals'))
      for (const gl of guild.goals) goalsBox.append(el('p', '', `${gl.done ? '✓' : '·'} ${gl.label}: ${gl.progress}/${gl.target} (+${money(gl.bonus)})`))
      const memBox = el('div', 'rw-group')
      memBox.append(el('h3', '', 'Members'))
      for (const m of memList) {
        const memName = sanitizePeerText(m.name, 24)
        const memRank = sanitizePeerText(m.rank, 16)
        memBox.append(el('p', '', `${memName} (${memRank})`))
        if (m.id !== g.me && m.rank !== 'boss') {
          memBox.append(
            button(`Promote ${memName}`, () => { const r = guild.promote(m.id); if (!r.ok) say(r.error || 'Cannot promote', 2); guildPanel() }),
            button(`Kick ${memName}`, () => { const r = guild.kick(m.id); if (!r.ok) say(r.error || 'Cannot kick', 2); guildPanel() }),
          )
        }
      }
      col.append(info, goalsBox, memBox)
    }
    panel('Guild & Crew', [actions, col])
    if (!hushed) { hushed = true; stage.hush?.(true) }
    $('panel').dataset.menu = 'guild'
  }
  function modPanel() {
    const lists = mod.list()
    const actions = el('div', 'rw-actions')
    actions.append(button('Back', closePanel, 'rw-main'))
    const col = el('div', 'rw-settings')
    const roomBox = el('div', 'rw-group')
    const curRoom = cleanRoomCode(online?.room ?? '')
    const lanRooms = Array.isArray(online?.lanRooms) ? online.lanRooms : []
    const tunnelStatus = typeof online?.tunnelStatus === 'string' ? online.tunnelStatus : 'off'
    const tunnelHint = typeof online?.tunnelHint === 'string' ? online.tunnelHint : ''
    const badge = transportBadge({
      online: !!online?.active,
      state: online?.state ?? 'offline',
      transport: online?.transport ?? null,
      lanOnly: !!online?.lanOnly,
      onionOnly: !!online?.onionOnly,
      i2pOnly: !!online?.i2pOnly,
      onionHops: online?.onionHops ?? 2,
      tunnelStatus,
      peers: online?.peers ?? [],
      members: online?.members ?? [],
      i2p: online?.i2p ?? null,
      netdbCount: online?.netdbCount ?? 0,
    })
    const netdbCount = Number(online?.netdbCount) || 0
    const ownB32 = typeof online?.ownB32 === 'string' ? online.ownB32 : ''
    const inviteTicket = typeof online?.inviteTicket === 'string' ? online.inviteTicket : ''
    const canCfTunnel = !!online?.active && !online?.lanOnly && !online?.i2pOnly
    const roomIn = el('input', '')
    roomIn.placeholder = 'Room code, nfk1: ticket, or .b32.i2p'
    roomIn.maxLength = 1200
    roomIn.value = curRoom
    roomBox.append(
      el('h3', '', `Online Room & Overlay (${online?.active ? `${badge.label} · ${curRoom ? 'Room ' + curRoom : 'Public'}` : 'Offline'})`),
      el('p', '', `Transport: ${badge.label} · NetDB: ${netdbCount} peer${netdbCount === 1 ? '' : 's'}${online?.relay ? ' · Relaying' : ''}${tunnelStatus === 'live' ? ' · CF TUNNEL LIVE' : tunnelStatus === 'starting' ? ' · CF Tunnel starting…' : ''}`),
      ...(tunnelHint && (tunnelStatus === 'missing-cloudflared' || tunnelStatus === 'error') ? [el('p', '', sanitizePeerText(tunnelHint, 160))] : []),
      roomIn,
      button('Copy Room Code', () => {
        const code = cleanRoomCode(roomIn.value)
        if (!code) return say('No room code to copy', 2)
        try { navigator.clipboard?.writeText(code); say(`Copied room code ${code}`, 2) }
        catch { say(`Room code: ${code}`, 3) }
      }),
      ...(inviteTicket ? [button(tunnelStatus === 'live' ? 'Copy Invite Ticket (incl. CF Tunnel)' : 'Copy Invite Ticket', () => {
        try { navigator.clipboard?.writeText(inviteTicket); say('Copied nfk1: Universal Invite Ticket', 2.5) }
        catch { say('Invite ticket ready in clipboard', 2.5) }
      })] : []),
      ...(ownB32 ? [button('Copy .b32.i2p', () => {
        try { navigator.clipboard?.writeText(ownB32); say('Copied your .b32.i2p address', 2.5) }
        catch { say(ownB32, 3.5) }
      })] : []),
      ...(canCfTunnel ? [button(
        tunnelStatus === 'live' ? 'Stop CF Tunnel' : tunnelStatus === 'starting' ? 'CF Tunnel Starting…' : 'Spin up CF Tunnel',
        () => {
          if (tunnelStatus === 'live') {
            online?.stopTunnel?.()
            say('Stopped Cloudflare Quick Tunnel', 2.2)
          } else {
            online?.startTunnel?.()
            say('Starting Cloudflare Quick Tunnel (port-443 failover)…', 2.8)
          }
          schedule(() => { if ($('panel').dataset.menu === 'mod' && !$('panel').hidden) modPanel() }, 900)
        },
      )] : []),
      button('Join / Switch Target', () => {
        const parsed = parseJoinTarget(roomIn.value)
        if (parsed.kind === 'invalid') return say(parsed.reason || 'Invalid room, ticket, or .b32.i2p', 3)
        if (parsed.kind === 'room') online?.setRoom?.(parsed.room)
        if (online?.joinRoom) {
          online.joinRoom({
            room: parsed.kind === 'room' ? parsed.room : '',
            ticket: parsed.kind === 'ticket' ? parsed.ticket : '',
            b32: parsed.kind === 'b32' ? parsed.b32 : '',
            lanOnly: parsed.kind === 'b32' ? false : !!online.lanOnly,
            onionOnly: parsed.kind === 'b32' ? false : !!online.onionOnly,
            i2pOnly: parsed.kind === 'b32' ? true : !!online.i2pOnly,
          })
        }
        say(
          parsed.kind === 'ticket' ? 'Joining Universal Invite Ticket…'
          : parsed.kind === 'b32' ? 'Dialling peer over I2P .b32…'
          : parsed.kind === 'room' ? `Joining room ${parsed.room}…`
          : 'Joining public lobby…',
          3,
        )
        closePanel()
      }, 'rw-main'),
      button('Switch to Onion Relay', () => {
        online?.joinRoom?.({ mode: 'onion', room: cleanRoomCode(roomIn.value), lanOnly: false, onionOnly: true, i2pOnly: false })
        say('Connecting via Multi-Hop Onion Relay…', 3)
        closePanel()
      }),
      button('Switch to I2P Only (.b32)', () => {
        online?.joinRoom?.({ mode: 'i2p', room: cleanRoomCode(roomIn.value), lanOnly: false, onionOnly: false, i2pOnly: true, i2pPort: online?.i2pPort || '7656' })
        say('Connecting via I2P Only (zero clearnet IP)…', 3)
        closePanel()
      }),
      button(`Scan LAN (${lanRooms.length} nearby)`, () => {
        online?.lanScan?.()
        say('Scanning local Wi-Fi for nearby worlds…', 2)
        schedule(() => { if ($('panel').dataset.menu === 'mod' && !$('panel').hidden) modPanel() }, 250)
      }),
    )
    for (const lr of lanRooms.slice(0, 4)) {
      const label = sanitizePeerText(lr.room ? `Room ${lr.room}` : lr.label || 'Local Gauteng', 28)
      roomBox.append(button(`Join LAN: ${label} (${lr.players ?? 1}/${lr.maxPlayers ?? 70})`, () => {
        online?.joinRoom?.({ room: lr.room ? cleanRoomCode(lr.room) : '', lanOnly: true, onionOnly: false, i2pOnly: false })
        say(`Joining LAN ${label}…`, 3)
        closePanel()
      }))
    }
    const i2pBox = el('div', 'rw-group')
    const i2pIn = el('input', '')
    i2pIn.placeholder = '7656 (blank = off)'
    i2pIn.value = online?.i2pPort ?? ''
    i2pBox.append(
      el('h3', '', 'I2P SAM v3 Tunnel Port'),
      el('p', '', 'Loopback SAM v3 only (127.0.0.1). Carries full bidirectional I2P Only gameplay (.b32.i2p) or hybrid I2P discovery with zero clearnet IP leak in I2P Only mode.'),
      ...(ownB32 ? [el('p', '', `Your tunnel: ${ownB32}`)] : []),
      i2pIn,
      button('Save I2P port', () => {
        online?.setI2pPort?.(i2pIn.value)
        say(online?.i2pPort ? `I2P SAM port set to ${online.i2pPort} (next join)` : 'I2P disabled', 3)
        modPanel()
      }),
    )
    const peersBox = el('div', 'rw-group')
    peersBox.append(el('h3', '', `Nearby Players (${knownPeers.size})`))
    if (!knownPeers.size) peersBox.append(el('p', '', 'No other players in this session yet.'))
    for (const id of knownPeers) {
      const short = sanitizePeerText(id, 8) || 'peer'
      const driverName = sanitizePeerText(streetName(id), 24) || `Driver ${short}`
      peersBox.append(
        el('p', '', `${driverName} (${short}) · car:${mod.allowCar(id) ? 'shown' : 'hidden'} · msg:${mod.allowMessage(id) ? 'on' : 'muted'}`),
        button(`Mute ${driverName}`, () => { mod.mute(id, 'player'); say(`Muted ${driverName}`, 2); modPanel() }),
        button(`Hide car ${driverName}`, () => { mod.hide(id, 'player'); emitLeaveLocal(id); say(`Removed ${driverName} from your view`, 2); modPanel() }),
        button(`Block ${driverName}`, () => { mod.block(id, 'player'); emitLeaveLocal(id); say(`Blocked ${driverName}`, 2); modPanel() }),
        button(`Report ${driverName}`, () => {
          const r = mod.report(id, 'disruptive', 'Reported from in-game moderation menu')
          say(r.ok ? `Saved local report for ${driverName}` : r.error || 'Report cooldown active', 3)
        }),
      )
    }
    const blkBox = el('div', 'rw-group')
    blkBox.append(el('h3', '', `Removed / Muted (${lists.blocked.length} blocked · ${lists.hidden.length} hidden · ${lists.muted.length} muted)`))
    for (const entry of lists.blocked) blkBox.append(button(`Unblock ${sanitizePeerText(streetName(entry.peerId), 20)}`, () => { mod.unblock(entry.peerId); modPanel() }))
    for (const entry of lists.hidden) blkBox.append(button(`Unhide ${sanitizePeerText(streetName(entry.peerId), 20)}`, () => { mod.unhide(entry.peerId); modPanel() }))
    for (const entry of lists.muted) blkBox.append(button(`Unmute ${sanitizePeerText(streetName(entry.peerId), 20)}`, () => { mod.unmute(entry.peerId); modPanel() }))
    blkBox.append(button(`Export reports (${lists.reports.length})`, () => {
      try { navigator.clipboard?.writeText(mod.exportReports()); say('Copied local moderation reports JSON', 3) }
      catch { say(`${lists.reports.length} local reports stored`, 3) }
    }))
    col.append(roomBox, i2pBox, peersBox, blkBox)
    panel('Online Room, Moderation & I2P', [actions, col])
    if (!hushed) { hushed = true; stage.hush?.(true) }
    $('panel').dataset.menu = 'mod'
  }
  const tolls = createTolls((lat, lon) => proj.world(lat, lon))
  // The name of the surveyed toll nearest to a point, within half a kilometre.
  function tollName(x, z) {
    let best = '', near = 500
    for (const g of tolls.gates) for (const [px, pz] of g.points) { const d = hypot(px - x, pz - z); if (d < near) { near = d; best = g.name.replace(/ Gantry$/, '') } }
    return best
  }
  const viewPrefs = createViewPrefs(storage ?? undefined, { low })
  const settings = { traffic: viewPrefs.get('traffic', low ? 650 : 3500), radius: low ? 1 : 2, unrest: viewPrefs.get('unrest', true), effects: low ? 0 : viewPrefs.get('effects', 2) }
  const perf = { tiles: 0, sim: 0, scene: 0, draw: 0, worst: 0 }
  renderer.info.autoReset = false
  // Camera effects: 0 off, 1 lens, bloom and grain, 2 adds contact shading. The look (look.js) holds the
  // sun shadows, the sky, the sky light and post-processing, and sheds stages when frames run long.
  // What stands behind a building is not drawn (sight.js), by the tiles whose streets are up.
  const sight = createSight({ camera, height: () => renderer.domElement.height, ground: (x, z) => terrain.height(x, z), *tiles() { for (const id of views.keys()) { const t = city.tiles.get(id); if (t) yield t } } })
  const look = createLook({ renderer, scene, camera, weather, low, settings, unseen: sight.hides, needless: sight.hidesShadeOf, shadows: viewPrefs.get('shadows', true) })
  const traffic = new Traffic(city, 5000)
  // Traffic moves over for the strips that roadworks close.
  traffic.closed = extras.works
  traffic.target = 0
  const chase = new Pursuit(city)
  // Mission cars that hunt the player the way units do, without being police.
  const hunters = new Pursuit(city, 23, { civil: true })
  const random = rng(Date.now() & 0xffff)
  // Units and drivers who get it wrong (mistakes.js), drivers who lose their temper (roadrage.js), and the one
  // who has come after the player: a mission car like the hunters', in the car they were driving.
  const slips = createMistakes({ random }), rage = createRoadRage({ random })
  const ragers = new Pursuit(city, 31, { civil: true })
  chase.slips = hunters.slips = ragers.slips = slips

  // ---- vehicles -----------------------------------------------------------------------------
  let body = bodies[build.vehicle] ?? bodies[1]
  const s = street(spec(build))
  // Armour and tyre casing weigh the player's car down; the police drive the same car without them.
  if (s.armour || s.casing) s.base = street(spec({ ...build, armour: 0, casing: 0 }))
  // Full plating comes with bulletproof glass: every system that reads the player's glass
  // (gunfire, smash-and-grabs, the hijackers' door work) sees the glass as built and plated.
  const glassOf = () => Math.max(s.glass ?? 0, (s.armour ?? 0) >= 0.5 ? 2 : 0)
  let mesh = buildCar(build)
  scene.add(mesh)
  let carDirt = mesh.userData.dirt?.() ?? 0.12
  const setCarDirty = (v) => {
    carDirt = clamp(Number(v) || 0, 0, 1)
    mesh?.userData?.dirt?.(carDirt)
    return carDirt
  }
  function rebuildPlayerCar() {
    const oldDirt = mesh.userData.dirt?.() ?? carDirt
    const oldDents = mesh.userData.dents?.() ?? null
    scene.remove(mesh)
    mesh.userData.dispose?.()
    mesh = buildCar(build)
    mesh.add(shadow)
    setCarDirty(oldDirt)
    if (oldDents) mesh.userData.dents?.(oldDents)
    if (typeof beam !== 'undefined') beam.color.setHex(mesh.userData.headlightBeam ?? 0xfff2d8)
    mesh.visible = cam !== 1
    scene.add(mesh)
    plateUp()
    syncBuildSpec()
    voice?.setElectric?.(isElectricVehicle(build.vehicle))
    audioTriggers.reset()
    dashFeel.reset()
  }
  // His own number on his own car. It stays on this machine: nothing of it goes to other players.
  function plateUp(turn = 1) {
    if (!own) mesh.userData.plate?.(formatPlate(controls.plateProv, controls.plateText, build.vehicle), controls.plateProv, turn)
  }
  let flipping = 0, flipFrom = null
  function syncBuildSpec() {
    const next = street(spec(build))
    // A part taken off takes its number with it: the optional ones (a turbo, a shorter gear) are only there when fitted.
    for (const k in s) if (!(k in next)) delete s[k]
    Object.assign(s, next)
    if (s.armour || s.casing) s.base = street(spec({ ...build, armour: 0, casing: 0 }))
    else delete s.base
    fitCar()
    if (!own) onBuildChange?.({ ...build })
  }
  // Somebody else's car for a while (a job): lend(build) has him sit in it where he is, lend(null) gives him back his own
  // as he left it. Nothing of a borrowed car is saved, and nobody tunes it.
  // A car out of the dealer's window (trial, seconds) is lent from the start: nothing he does to it is kept or charged.
  let own = trial ? { build: { ...build }, state: { damage: 0, flat: 0, tank: 1, dents: null }, parts: null } : null
  function lend(other) {
    if (!other === !own || trial) return false
    if (other) closeCustomizer()
    const was = own
    own = other ? { build: { ...build }, state: { damage: car.damage, flat: car.flat, tank: car.tank, dents: car.dents }, parts: safeJsonParse(JSON.stringify(wear.parts), {}) } : null
    sitIn(other ?? was.build, was?.state, was?.parts)
    if (was) wreck = 0 // what happened to the other car did not happen to his
    return true
  }
  function sitIn(next, state, parts) {
    for (const k in build) delete build[k]
    Object.assign(build, next)
    const from = body
    body = bodies[build.vehicle] ?? from
    shadow.scale.set((shadow.scale.x * body.width) / from.width, (shadow.scale.y * body.length) / from.length, 1)
    fitCar()
    Object.assign(car, { damage: 0, flat: 0, tank: 1, dents: null }, state)
    wear.reset(0)
    if (parts) Object.assign(wear.parts, parts)
    camPos.set(0, 0, 0)
    camFeel.reset()
    nitroFlow.reset()
    rebuildPlayerCar()
  }
  // Another car of his own. Each keeps its own knocks (workshop.js), so the one he leaves is written down first, and the main
  // garage opens with this one too. The pound keeps the one he came in (courtlife.js), which may be a wreck.
  function changeCar(other, home = false) {
    if (!other || own || trial) return false
    features.run('save')
    sitIn(other)
    garage?.drive(other.vehicle)
    onBuildChange?.({ ...build })
    const shed = features.get('workshop')
    if (home) shed?.swapped()
    else shed?.changed?.()
    return true
  }
  // What stands in his garage at home: all that is his and not in the pound.
  const ownCars = () => (garage?.cars() ?? []).filter((c) => !features.get('court')?.court.holds(c.vehicle))
  function takeCar(vehicle) {
    const next = ownCars().find((c) => c.vehicle === vehicle)
    return !!next && !mission && !job && !!bodies[vehicle] && vehicle !== build.vehicle && changeCar(next, true)
  }
  // Sculpted rounded-chassis contact shadow with wheel-well darkening (replaces circular blot).
  const shadowPaper = el('canvas')
  shadowPaper.width = shadowPaper.height = 128
  const shadowInk = shadowPaper.getContext('2d')
  const shadowImg = shadowInk.createImageData(128, 128)
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = ((x + 0.5) / 128) * 2 - 1, v = ((y + 0.5) / 128) * 2 - 1
    const qx = max(0, abs(u) - 0.34), qy = max(0, abs(v) - 0.5)
    const sd = hypot(qx, qy) - 0.14
    const bodyFade = clamp(1 - (sd + 0.06) / 0.44, 0, 1)
    const soft = bodyFade * bodyFade * (3 - 2 * bodyFade)
    const wx = abs(u) - 0.34, wy = abs(v) - 0.42
    const wheel = Math.exp(-(wx * wx * 28 + wy * wy * 22)) * 0.28
    const a = min(1, soft * 0.84 + wheel * soft)
    shadowImg.data[(y * 128 + x) * 4 + 3] = round(255 * a)
  }
  shadowInk.putImageData(shadowImg, 0, 0)
  const shadowTex = new THREE.CanvasTexture(shadowPaper)
  shadowTex.anisotropy = texAniso
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(body.width*1.95,body.length*1.47),
    new THREE.MeshBasicMaterial({map:shadowTex,transparent:true,depthWrite:false}))
  shadow.rotation.x = -PI/2
  shadow.position.y = .037
  shadow.renderOrder = -2
  mesh.add(shadow)
  // Lights ride with the car on their own mount, so they stay lit when the body is hidden for the dashcam.
  const mount = new THREE.Group()
  scene.add(mount)
  const bounce = new THREE.PointLight(0xcadeff,0,12,1.8)
  mount.add(bounce)
  bounce.position.set(-1.9,4.4,4.5)
  // Dipped headlamps (beams.js): one spotlight, aimed level, whose map is the low beam's pattern: a flat,
  // wide band with a sharp cut-off below the horizon that steps up on the kerb side. The map is there from
  // the first frame, so the lit materials are built with it once and never recompiled.
  const beam = new THREE.SpotLight(mesh.userData.headlightBeam ?? 0xfff2d8, 0, 130, BEAM_SPREAD, 0.12, 1.5)
  beam.map = lowBeamCookie(THREE)
  beam.position.set(0, 0.72, -body.length / 2)
  beam.target.position.set(0, 0.72, -40)
  mount.add(beam, beam.target)
  // What the eye sees of the beams in the air (rain, mist), and the tail lamps' glow on the road behind.
  const shafts = createBeams(THREE, { width: body.width, length: body.length, height: 0.72 })
  mount.add(shafts.mesh)
  const tailGlow = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r; g.fillRect(0, 0, 64, 64)
    const tailMap = new THREE.CanvasTexture(c)
    tailMap.anisotropy = texAniso
    const m = new THREE.Mesh(new THREE.PlaneGeometry(body.width * 1.3, 2.6).rotateX(-PI / 2), new THREE.MeshBasicMaterial({
      map: tailMap, color: 0xff1a0a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }))
    m.position.set(0, 0.045, body.length / 2 + 0.75) // just above the contact shadow (0.037 on the car), so on the road
    m.renderOrder = -1
    mount.add(m)
    return m
  })()
  // Dynamic underglow pools projected onto the tarmac: rounded chassis-rail falloff hugs sills cleanly.
  const glowTex = (() => {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d'), img = g.createImageData(128, 128)
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const u = ((x + 0.5) / 128) * 2 - 1, v = ((y + 0.5) / 128) * 2 - 1
      const qx = max(0, abs(u) - 0.3), qy = max(0, abs(v) - 0.46)
      const d = hypot(qx, qy)
      const fall = clamp(1 - d / 0.56, 0, 1)
      const rail = fall * fall * (3 - 2 * fall) * (0.68 + 0.32 * Math.exp(-d * d * 12))
      const o = (y * 128 + x) * 4
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255
      img.data[o + 3] = round(255 * rail)
    }
    g.putImageData(img, 0, 0)
    const t = new THREE.CanvasTexture(c)
    t.anisotropy = texAniso
    return t
  })()
  const makeGlowPool = (w, l, x, z) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, l).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    )
    m.position.set(x, 0.041, z)
    m.renderOrder = -1
    mount.add(m)
    return m
  }
  const underGlow = makeGlowPool(body.width * 2.15, body.length * 1.48, 0, 0)
  const sideGlowL = makeGlowPool(1.45, body.length * 0.92, -body.width * 0.62, 0)
  const sideGlowR = makeGlowPool(1.45, body.length * 0.92, body.width * 0.62, 0)
  const frontGlow = makeGlowPool(body.width * 1.65, 1.55, 0, -body.length * 0.56)
  const rearGlow = makeGlowPool(body.width * 1.65, 1.55, 0, body.length * 0.56)
  const underGlowCol = new THREE.Color()
  const underGlowAlt = new THREE.Color()
  const tacRing = new THREE.Mesh(
    new THREE.RingGeometry(0.84, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0x45ffd0, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  )
  tacRing.rotation.x = -PI / 2
  tacRing.position.y = 0.25
  mount.add(tacRing)
  // Pooled 3D smoke puffs for the Smoke Screen tactical gadget.
  const smokeGeo = new THREE.SphereGeometry(1, 10, 8)
  const tacSmoke = Array.from({ length: 18 }, () => {
    const m = new THREE.Mesh(
      smokeGeo,
      new THREE.MeshBasicMaterial({ color: 0xd6dce4, transparent: true, opacity: 0, depthWrite: false }),
    )
    m.visible = false
    scene.add(m)
    return { m, age: 0, life: 0, vx: 0, vy: 0, vz: 0 }
  })
  let smokeSpawnIn = 0
  const emitSmokePuff = () => {
    const slot = tacSmoke.find((p) => p.life <= 0) ?? tacSmoke[0]
    const bx = car.x - sin(car.h) * (body.length * 0.55) + (random() - 0.5) * 1.4
    const bz = car.z + cos(car.h) * (body.length * 0.55) + (random() - 0.5) * 1.4
    slot.m.position.set(bx, car.y + 0.55, bz)
    slot.m.scale.setScalar(0.8 + random() * 0.5)
    slot.m.material.opacity = 0.48
    slot.m.visible = false
    slot.age = 0
    slot.life = 2.2 + random() * 0.6
    slot.vx = (random() - 0.5) * 2.2 - car.vx * 0.12
    slot.vy = 1.4 + random() * 1.1
    slot.vz = (random() - 0.5) * 2.2 - car.vz * 0.12
  }
  // Glowing Cash Drop Beacons (streetFun.js): pulsing vertical pillar + rotating ground ring.
  const cashDrops = createCashDrops({ rng: random })
  const dropGroup = new THREE.Group()
  const dropBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 2.2, 62, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd147, transparent: true, opacity: 0.24, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  )
  dropBeam.position.y = 31
  const dropRing = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.6, 32),
    new THREE.MeshBasicMaterial({ color: 0x45ffd0, transparent: true, opacity: 0.78, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  )
  dropRing.rotation.x = -PI / 2
  dropRing.position.y = 0.22
  dropGroup.add(dropBeam, dropRing)
  dropGroup.visible = false
  scene.add(dropGroup)
  // Pooled rear-tyre drift smoke puffs (reuses smokeGeo, zero per-frame allocations, disposed in leave()).
  const driftSmoke = Array.from({ length: low ? 12 : 28 }, () => {
    const m = new THREE.Mesh(
      smokeGeo,
      new THREE.MeshBasicMaterial({ color: 0xe6e8ec, transparent: true, opacity: 0, depthWrite: false }),
    )
    m.visible = false
    scene.add(m)
    return { m, age: 0, life: 0, vx: 0, vy: 0, vz: 0, base: 0.35 }
  })
  let driftSmokeIn = 0
  let driftSmokeCursor = 0
  const emitDriftSmoke = (side) => {
    const slot = driftSmoke[driftSmokeCursor++ % driftSmoke.length]
    const sh = sin(car.h), ch = cos(car.h)
    const rx = ch * (body.track * 0.48) * side
    const rz = sh * (body.track * 0.48) * side
    const bx = car.x - sh * (body.rear || body.length * 0.3) + rx + (random() - 0.5) * 0.25
    const bz = car.z + ch * (body.rear || body.length * 0.3) + rz + (random() - 0.5) * 0.25
    slot.m.position.set(bx, car.y + 0.22, bz)
    slot.base = 0.28 + random() * 0.22
    slot.m.scale.setScalar(slot.base)
    slot.m.material.opacity = 0.36
    slot.m.visible = false
    slot.age = 0
    slot.life = 0.72 + random() * 0.36
    slot.vx = (random() - 0.5) * 1.4 - car.vx * 0.08
    slot.vy = 0.65 + random() * 0.75
    slot.vz = (random() - 0.5) * 1.4 - car.vz * 0.08
  }
  // Pooled exhaust backfire pop flashes (zero per-frame allocations, disposed in leave()).
  const backfireGeo = new THREE.SphereGeometry(0.16, 6, 5)
  const backfirePool = Array.from({ length: 8 }, () => {
    const m = new THREE.Mesh(
      backfireGeo,
      new THREE.MeshBasicMaterial({ color: 0xffa638, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    )
    m.visible = false
    scene.add(m)
    return { m, age: 0, life: 0, vx: 0, vy: 0, vz: 0 }
  })
  let backfireCursor = 0
  let exhaustPop = 0
  const emitBackfireFlash = (power = 1) => {
    const sh = sin(car.h), ch = cos(car.h)
    const anchors = mesh.userData.anchors?.exhaust
    const count = anchors?.length ? min(2, anchors.length) : 1
    for (let i = 0; i < count; i++) {
      const slot = backfirePool[backfireCursor++ % backfirePool.length]
      const ax = anchors?.[i]?.x ?? 0
      const ay = anchors?.[i]?.y ?? 0.28
      const az = anchors?.[i]?.z ?? body.length * 0.52
      // Convert car-local anchor (x right, -z forward) into world space.
      const wx = car.x + ax * ch - az * sh
      const wy = car.y + 0.07 + ay
      const wz = car.z + ax * sh + az * ch
      slot.m.position.set(wx, wy, wz)
      slot.m.scale.setScalar((0.75 + random() * 0.45) * power)
      slot.m.material.color.setHex(car.surge > 0 ? 0x9bdcff : random() < 0.35 ? 0xffe49a : 0xff7b1a)
      slot.m.material.opacity = 0.88
      slot.m.visible = false
      slot.age = 0
      slot.life = 0.12 + random() * 0.08
      slot.vx = -sh * (4 + random() * 3) + car.vx * 0.55
      slot.vy = (random() - 0.3) * 0.9
      slot.vz = ch * (4 + random() * 3) + car.vz * 0.55
    }
  }
  // Soft volumetric smoke + anisotropic backfire renderer (smokeFx.js) & persistent tyre skidmarks/spray (skidmarks.js).
  const smokeFx = createSmokeFx(scene, { low })
  const skidmarks = createSkidmarks(scene, { low })
  // Dynamic Speed Blitz checkpoint gates + Street Multiplier + Jackpots (streetFun.js).
  const streetMult = createStreetMultiplier()
  const speedBlitz = createSpeedBlitz({ rng: random })
  const jackpots = createJackpotTracker()
  const isFunRoadEdge = (e) => e.kind >= 1 && e.kind <= 6 && !(e.flags & F.tunnel)
  const funRoad = (x, z, r) => city.nearestRoad(x, z, r, isFunRoadEdge)
  const blitzGroup = new THREE.Group()
  const blitzPylonGeo = new THREE.BoxGeometry(0.45, 7.6, 0.45)
  const blitzBarGeo = new THREE.BoxGeometry(14.4, 0.55, 0.45)
  const blitzStripGeo = new THREE.PlaneGeometry(13.6, 1.35).rotateX(-PI / 2)
  const blitzPylonMat = new THREE.MeshBasicMaterial({ color: 0x38d6ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const blitzBarMat = new THREE.MeshBasicMaterial({ color: 0xffd147, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const blitzStripMat = new THREE.MeshBasicMaterial({ color: 0x45ffd0, transparent: true, opacity: 0.42, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const blitzPylonL = new THREE.Mesh(blitzPylonGeo, blitzPylonMat)
  blitzPylonL.position.set(-7, 3.8, 0)
  const blitzPylonR = new THREE.Mesh(blitzPylonGeo, blitzPylonMat)
  blitzPylonR.position.set(7, 3.8, 0)
  const blitzBar = new THREE.Mesh(blitzBarGeo, blitzBarMat)
  blitzBar.position.set(0, 7.6, 0)
  const blitzStrip = new THREE.Mesh(blitzStripGeo, blitzStripMat)
  blitzStrip.position.set(0, 0.19, 0)
  blitzGroup.add(blitzPylonL, blitzPylonR, blitzBar, blitzStrip)
  blitzGroup.visible = false
  scene.add(blitzGroup)
  // Punchy micro-shake, subtle hit-stop, and Arcade Callout Banner (#rw-callout).
  let hitStopLeft = 0
  const calloutEl = $('callout')
  const calloutSubEl = $('callout-sub')
  const calloutMainEl = $('callout-main')
  const punch = (strength = 0.4, stopSec = 0) => {
    shake = min(1, shake + strength)
    if (stopSec > 0 && !racing()) hitStopLeft = max(hitStopLeft, stopSec)
  }
  // The card in the middle of the screen (toasts.js): an arcade hit takes the place of the last one; a rank,
  // an honour or a first time has its turn, and no hit covers it.
  const cards = createCards({
    now: () => clock,
    show: (c) => {
      calloutMainEl.textContent = c.title
      calloutSubEl.textContent = c.sub
      calloutEl.className = c.tone + (c.honour ? ' honour' : '')
      setHidden('calloutHidden', calloutEl, false)
      // Restart CSS pop animation cleanly only when a new callout fires.
      calloutEl.style.animation = 'none'
      void calloutEl.offsetWidth
      calloutEl.style.animation = ''
    },
    hide: () => setHidden('calloutHidden', calloutEl, true),
  })
  const showCallout = (title, sub = '', tone = 'gold', duration = 2.1) => cards.hit(title, sub, tone, duration)
  // Cached HUD element references + memoized previous values to avoid redundant DOM/layout writes.
  const hud = {
    dash: $('dash'),
    speedNum: $('speed').firstChild,
    speedUnit: $('speed').children[1],
    limit: $('limit'),
    power: $('power'),
    powerLbl: $('power-lbl'),
    powerBar: $('power-bar'),
    shift: $('shift'),
    shiftBar: $('shift').firstChild,
    shiftZone: $('shift-zone'),
    offer: $('offer'),
    toys: $('toys'),
    toysBtn: $('toys-btn'),
    toysTitle: $('toys-title'),
    toysDesc: $('toys-desc'),
    toysMp: $('toys-mp'),
    lights: $('lights'),
    bulb1: $('bulb-1'),
    bulb2: $('bulb-2'),
    bulb3: $('bulb-3'),
    lightsWord: $('lights-word'),
    lightsHint: $('lights-hint'),
    bustBox: $('bust'),
    bustLabel: $('bust-label'),
    bustBar: $('bust-bar'),
    funNav: $('fun-nav'),
    funArrow: $('fun-arrow'),
    funLabel: $('fun-label'),
    funDist: $('fun-dist'),
    tank: $('tank'),
    body: $('body'),
    bodyWord: $('body-word'),
    slow: $('slow'),
    armour: $('armour'),
    armourBadge: $('armour-badge'),
    glassBadge: $('glass-badge'),
    tyreBadge: $('tyre-badge'),
    gadget: $('gadget'),
    clock: $('clock'),
    cash: $('cash'),
    cashNow: $('cash').firstChild,
    cashRun: $('cash').lastChild,
    hot: $('hot'),
    heat: $('heat'),
    mult: $('mult'),
    fame: $('fame'),
    bounty: $('bounty'),
    turf: $('turf'),
    goal: $('goal'),
    goalTitle: $('goal-title'),
    goalText: $('goal-text'),
    goalMeta: $('goal-meta'),
    goalPay: $('goal-pay'),
    goalClock: $('goal-clock'),
    goalBar: $('goal-bar'),
    goalBarFill: $('goal-bar').firstChild,
    hustle: $('hustle'),
    hustleScore: $('hustle-score'),
    hustleLine: $('hustle-line'),
    hustleBar: $('hustle-bar'),
    docket: $('docket'),
    docketTitle: $('docket-title'),
    docketPips: $('docket-pips'),
    docketBar: $('docket-bar'),
    stamp: $('stamp'),
    telemetry: $('telemetry'),
    cam: $('cam'),
    loading: $('loading'),
    flash: $('flash'),
    toast: $('toast'),
  }
  let loadingHidden = false
  const hudMemo = {}
  const setText = (k, node, val) => { if (node && hudMemo[k] !== val) { hudMemo[k] = val; node.textContent = val } }
  const setCls = (k, node, val) => { if (node && hudMemo[k] !== val) { hudMemo[k] = val; node.className = val } }
  const setHidden = (k, node, val) => { if (node && hudMemo[k] !== val) { hudMemo[k] = val; node.hidden = val } }
  const setScaleX = (k, node, frac) => {
    const q = round(max(0, min(1, frac)) * 200) / 200
    if (node && hudMemo[k] !== q) { hudMemo[k] = q; node.style.transform = `scaleX(${q})` }
  }
  const playToneFX = (kind, loud = 1) => {
    if (!audio || !sound()) return
    try {
      const t = audio.currentTime
      const out = audio.createGain(), level = audio.createGain()
      level.gain.value = loud
      out.connect(level)
      level.connect(audio.destination)
      if (kind === 'whistle') {
        // Two fingers: up, and then up and away.
        for (const [at, from, to, long] of [[0, 1500, 2500, 0.16], [0.24, 1700, 3100, 0.34]]) {
          const o = audio.createOscillator(), g = audio.createGain()
          o.type = 'sine'
          o.frequency.setValueAtTime(from, t + at)
          o.frequency.exponentialRampToValueAtTime(to, t + at + long * 0.55)
          o.frequency.exponentialRampToValueAtTime(from * 1.1, t + at + long)
          g.gain.setValueAtTime(0.0001, t + at)
          g.gain.linearRampToValueAtTime(0.07, t + at + 0.03)
          g.gain.exponentialRampToValueAtTime(0.0001, t + at + long)
          o.connect(g); g.connect(out)
          o.start(t + at); o.stop(t + at + long + 0.02)
        }
      } else if (kind === 'hoot') {
        out.gain.setValueAtTime(0.001, t)
        out.gain.linearRampToValueAtTime(0.08, t + 0.02)
        out.gain.setValueAtTime(0.08, t + 0.22)
        out.gain.exponentialRampToValueAtTime(0.001, t + 0.34)
        for (const freq of [392, 494]) {
          const o = audio.createOscillator()
          o.type = 'sawtooth'
          o.frequency.setValueAtTime(freq, t)
          o.connect(out)
          o.start(t)
          o.stop(t + 0.36)
        }
      } else if (kind === 'beep' || kind === 'go') {
        const o = audio.createOscillator()
        o.type = 'triangle'
        const freq = kind === 'go' ? 880 : 460
        const dur = kind === 'go' ? 0.28 : 0.14
        o.frequency.setValueAtTime(freq, t)
        if (kind === 'go') o.frequency.exponentialRampToValueAtTime(1120, t + dur)
        out.gain.setValueAtTime(0.001, t)
        out.gain.linearRampToValueAtTime(0.095, t + 0.01)
        out.gain.exponentialRampToValueAtTime(0.0005, t + dur)
        o.connect(out)
        o.start(t)
        o.stop(t + dur + 0.02)
      } else {
        const notes = kind === 'streak' ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99]
        out.gain.setValueAtTime(0.075, t)
        out.gain.exponentialRampToValueAtTime(0.001, t + notes.length * 0.085 + 0.22)
        notes.forEach((f, idx) => {
          const o = audio.createOscillator()
          o.type = 'triangle'
          o.frequency.setValueAtTime(f, t + idx * 0.08)
          o.connect(out)
          o.start(t + idx * 0.08)
          o.stop(t + idx * 0.08 + 0.22)
        })
      }
    } catch {}
  }
  const emitHorn = (kind) => {
    const stamp = online?.mapStamp ?? null
    if (online?.active && stamp) online.event?.({ map: stamp, type: 'mp-horn', v: 1, kind, x: round(car.x), z: round(car.z) })
  }
  let lastHootAt = -9
  const honkHoot = () => {
    if (clock - lastHootAt < 0.7) return
    lastHootAt = clock
    playToneFX('hoot')
    emitHorn('hoot')
    features.run('heard', 'hoot', {})
    crimes.alarm(car, 'hoot')
    if (!oddballs.hoot(car)) bother.poke(car, 'hoot', mood())
    const r = hootEffect(car, traffic, null, { range: 38 * (features.get('ladder')?.reach ?? 1) }), answered = features.get('streetracers')?.hoot()
    for (let i = 0; i < traffic.n; i++) {
      const dx = traffic.x[i] - car.x, dz = traffic.z[i] - car.z, lon = dx * sin(car.h) - dz * cos(car.h)
      if (lon > 2 && lon < 22 && abs(dx * cos(car.h) + dz * sin(car.h)) < 2.5) rage.provoke(traffic, i, 'hoot')
    }
    if (r.cleared && !answered) say(`HOOT! ${r.cleared} car${r.cleared === 1 ? '' : 's'} moved aside`, 1.8)
  }
  const triggerBrights = (holding = false) => {
    const nightNow = (weather?.night ?? 0) > 0.3 || blackout
    const r = carLights.flashBrights({ holding, car, traffic, chase, night: nightNow, clock })
    playToneFX('beep', 0.22)
    if (!holding) emitHorn('brights')
    features.run('heard', 'brights', { range: r.range })
    if (r.yielded.length) say(`BRIGHTS! ${r.yielded.length} car${r.yielded.length === 1 ? '' : 's'} pulled left`, 1.6, { key: 'brights' })
    if (r.dazzled.length) {
      for (const dz of r.dazzled) {
        const u = chase.units[dz.index]
        if (u && !u.wrecked) { u.emp = max(u.emp ?? 0, dz.duration * 0.8); if (u.car) u.car.w = (u.car.w ?? 0) + dz.sway }
      }
      showCallout('HIGHBEAM DAZZLE!', `Oncoming ${KSS} blinded`, 'blue', 1.5)
    }
    return r
  }
  const tapHazards = () => {
    const r = carLights.pressHazards({ clock, car, rage, traffic, chase, inRace: racing(), justPassed: false })
    emitHorn('hazard')
    if (r.kind === 'thanks') {
      if (r.cash > 0) pay(r.cash, 'SA road courtesy')
      if (r.coolRage && !rage.hunting) rage.stop()
      showCallout(r.callout, r.cash > 0 ? `+${money(r.cash)} · Road respect` : 'Road respect', 'mint', 1.6)
      playToneFX('drop', 0.35)
    } else if (r.kind === 'taunt') {
      if (r.hustleExtend > 0) hustleOnly('overtake')
      showCallout(r.callout, 'Combo extended!', 'gold', 1.5)
    } else say(r.callout, 1.3, { key: 'hazards' })
    return r
  }
  const toggleHazards = () => {
    if (carLights.state.hazardsOn) return tapHazards()
    carLights.pressHazards({ clock, car, rage, traffic, chase, inRace: racing() })
    return tapHazards()
  }
  const triggerShunt = () => {
    const allowed = running && !paused && !travelling && !bust && !(wreck > 0) && !visions?.held && !(job?.grid && job.time < 0) && !features.get('drags')?.race
    const activePlay = chase.plays?.now ? { ...chase.plays.now, kind: chase.plays.now.kind ?? chase.plays.now.id } : null
    const allUnits = chase.units.concat(hunters.units, ragers.units)
    const r = shuntCombat.trigger(car, { dir: steerKeys.value(padState.dir), allowed, plays: { now: activePlay }, units: allUnits })
    if (!r.ok) {
      if (r.reason === 'no-boost') say('Shunt needs 22% boost', 1.4, { key: 'shunt' })
      else if (r.reason === 'slow') say('Pick up speed to shunt', 1.2, { key: 'shunt' })
      return r
    }
    car.tank = max(0, car.tank - r.tankCost)
    if (r.parry) car.tank = min(worse.cap, car.tank + r.parryBoost)
    car.vx += r.dvx; car.vz += r.dvz; car.speed = hypot(car.vx, car.vz)
    if (r.parry && r.parryUnit?.car) {
      r.parryUnit.car.w = (r.parryUnit.car.w ?? 0) + r.parrySpin
      r.parryUnit.byPlayer = true
      shuntCombat.noteContact(r.parryUnit, { byShunt: true, rearQuarter: true, spinRate: r.parrySpin, deck: r.parryUnit.car.deck ?? 0 })
      stage.play('crash-heavy', 0.6, 1.1)
      showCallout(r.label, '+28% Boost · -50% Shunt CD', 'gold', 1.8)
      punch(0.42, 0.06)
    } else {
      thump(6)
      triggerBackfire(0.9)
      punch(0.18, 0.02)
      showCallout(r.label, 'Braced · -60% damage', 'fire', 1.1)
    }
    return r
  }
  const triggerFlamePurge = () => {
    const allowed = running && !paused && !travelling && !bust && !(wreck > 0)
    const hs = hustle.state
    if (allowed && hustlePush.canEarlyBank({ hustleLive: hs.live, speed: car.speed, seen: !!(chase.heat > 0 && chase.seen) })) {
      earlyBankPending = true
      hustled(hustle.frame(5, { speed: 0, slip: 0, air: false, oncoming: false, stars: floor(chase.heat) }))
      earlyBankPending = false
      return { ok: true, mode: 'early-bank' }
    }
    const r = hustlePush.triggerPurge({ car, hustleLive: hs.live, hustleTotal: hs.total, allowed, electric: isElectricVehicle(build.vehicle) })
    if (!r.ok) return r
    features.run('heard', 'revpop', { x: car.x, z: car.z, mode: r.mode, stacks: r.stacks })
    if (r.tankCost > 0) car.tank = max(0, car.tank - r.tankCost)
    if (r.mode === 'overclock') {
      hustleOnly('overtake')
      if (r.instantHeat) raiseChase(max(1, floor(chase.heat) + 1))
      else if (r.heatAlert) offence(1, 220)
      showCallout(r.callout, 'Bank calm for bonus · Crash loses all!', r.stacks >= 3 ? 'fire' : 'gold', 1.9)
      punch(0.22, 0)
    } else say(r.callout, 1.3, { key: 'purge' })
    return r
  }
  const carLightsState = () => ({ ...carLights.state, output: lastLightsOut })
  // Offline solo 5-8 car dances (auto-cancelled above 15 km/h; online path stays in netplay.js).
  const SOLO_DANCE_KEYS = ['Digit5', 'Digit6', 'Digit7', 'Digit8']
  const SOLO_DANCE_NAMES = ['hop', 'sway', 'lights', 'rev']
  const SOLO_DANCE_LABELS = ['Hydraulic Hop', 'Side Sway', 'Light Show', 'Beat Rev']
  let soloDance = 'none'
  const triggerSoloDance = (idx = 0) => {
    const i = max(0, min(3, floor(Number(idx) || 0)))
    const name = SOLO_DANCE_NAMES[i]
    if (netplay?.online) {
      netplay.key({ code: SOLO_DANCE_KEYS[i] })
      features.run('heard', 'car-dance', { index: i, emote: name })
      return name
    }
    if (abs(car.speed ?? 0) > 15 / 3.6) {
      say('Slow under 15 km/h for car dance', 2, { key: 'dance' })
      return 'none'
    }
    soloDance = soloDance === name ? 'none' : name
    if (toyWheel.soloDance !== soloDance) toyWheel.setSoloDance(soloDance)
    if (soloDance !== 'none') {
      features.run('heard', 'car-dance', { index: i, emote: soloDance })
      say(`Car dance: ${SOLO_DANCE_LABELS[i]} (press ${5 + i} again to stop)`, 2.2, { key: 'dance' })
    } else say('Car dance off', 1.6, { key: 'dance' })
    return soloDance
  }
  // What is going on around whoever is hooted or whistled at (reactions.js).
  const mood = () => ({ night: (weather?.night ?? 0) > 0.6, wet: (weather?.wetness ?? 0) > 0.5, chase: chase.heat > 0, fast: car.speed > 14 })
  let lastWhistleAt = -9
  const whistle = () => {
    if (clock - lastWhistleAt < 0.9) return
    lastWhistleAt = clock
    playToneFX('whistle')
    crimes.alarm(car, 'whistle')
    bother.poke(car, 'whistle', mood())
  }
  let quickTierIdx = 0, calledUp = false // calledUp: the convoy on the road was ordered from the menu
  const quickTiers = ['deputy', 'minister', 'cabinet', 'state', 'night']
  const triggerGadget = () => {
    const cur = gadgetById(controls.gadget)
    if (cur.id === 'none') {
      say('No tactical gadget fitted — open F3 Tech tab', 3)
      openCustomizer('tech')
      return
    }
    if (!tacticalShop.owns(cur.id)) {
      say(`Buy ${cur.name} (${money(cur.price)}) in F3 Tech tab`, 3)
      openCustomizer('tech')
      return
    }
    const number = { text: formatPlate(controls.plateProv, controls.plateText, build.vehicle), prov: controls.plateProv }
    const r = tactical.activate({ chase, hunters, car, controls })
    if (!r.ok) {
      if (r.reason === 'active') say(`${r.name} active · ${Math.ceil(r.left)}s left`, 1.8)
      else if (r.reason === 'cooldown') say(`${r.name} recharging · ${Math.ceil(r.left)}s`, 1.8)
      return
    }
    tacPulseAge = 0.001
    tacPulseKind = r.id
    cue('radio')
    const tone = r.id === 'emp' ? 'blue' : r.id === 'overdrive' ? 'fire' : r.id === 'flipper' ? 'gold' : 'mint'
    const sub = r.id === 'emp'
      ? `${r.affected} car${r.affected === 1 ? '' : 's'} stalled${r.synergy ? ' · ' + r.synergy : ''}`
      : r.id === 'flipper'
        ? `Plate ${r.plate}${r.starsDropped > 0 ? ` · -${r.starsDropped}★` : ''}${r.synergy ? ' · ' + r.synergy : ''}`
        : (r.synergy || r.comboTag || r.name)
    showCallout(r.callout || r.name, sub, tone, 2.2)
    punch(r.id === 'emp' ? 0.5 : r.id === 'overdrive' ? 0.34 : 0.2, r.id === 'emp' ? 0.06 : 0)
    if (r.id === 'jammer') say(`Radio jammer live · ${r.duration}s (KSS dispatch blocked)`, 4)
    else if (r.id === 'emp') say(`EMP pulse! ${r.affected} pursuit car${r.affected === 1 ? '' : 's'} stalled`, 4)
    else if (r.id === 'smoke') say(`Smoke screen deployed · sight cut to 20 m (${r.duration}s)`, 4)
    else if (r.id === 'flipper') {
      persistControls()
      flipping = 0.001
      flipFrom = number
      say(`Plate flipped to ${r.plate}${r.starsDropped > 0 ? ` · -${r.starsDropped} star` : ''}`, 4)
    } else if (r.id === 'overdrive') say(`Boost overcharge · 100% tank + ${r.duration}s surge`, 4)
    renderDefenseHud()
  }
  const renderDefenseHud = () => {
    const def = armourHud(build, s, car.damage, car.flat)
    setScaleX('armBar', hud.armour, def.barFill)
    setCls('armCls', hud.armour, def.tier === 2 ? 'max' : def.tier === 1 ? 'mid' : '')
    setText('abTxt', hud.armourBadge, def.badge)
    setCls('abCls', hud.armourBadge, def.tier > 0 ? 'on' : '')
    setText('gbTxt', hud.glassBadge, def.glassLabel)
    setCls('gbCls', hud.glassBadge, def.glassLabel === 'BP' ? 'on' : '')
    setText('tbTxt', hud.tyreBadge, def.casingLabel)
    setCls('tbCls', hud.tyreBadge, def.flatLeft > 0 ? 'flat' : def.spikeProof ? 'proof' : '')
    const btn = hud.gadget
    if (btn) {
      const st = tactical.status()
      let txt, cls
      if (st.state === 'off') { txt = 'TECH [F3]'; cls = 'off' }
      else if (st.state === 'active') { txt = `${st.badge} ${Math.ceil(st.activeLeft)}s`; cls = 'active' }
      else if (st.state === 'cooldown') { txt = `${st.badge} ${Math.ceil(st.cooldownLeft)}s`; cls = 'cool' }
      else { txt = `${st.badge} [1]`; cls = 'ready' }
      setText('gTxt', btn, txt)
      setCls('gCls', btn, cls)
      const pct = st.progressPct ?? round((st.pct ?? 0) * 100)
      if (hudMemo.gPct !== pct) { hudMemo.gPct = pct; btn.style.setProperty('--g-pct', `${pct}%`) }
    }
  }
  $('gadget').onclick = (e) => { e.stopPropagation(); triggerGadget() }
  // Tactile speed limiter cycle on #rw-limit (dashfeel.js).
  function syncLimitSign() {
    const lim = controls.speedLimiter
    const txt = lim > 0 ? String(lim) : roadLimitKmh > 0 ? String(roadLimitKmh) : ''
    setText('limitTxt', hud.limit, txt)
    setCls('limitCls', hud.limit, lim > 0 ? 'lim-on' : '')
    const tip = lim > 0
      ? `Speed limiter ${lim} km/h — click to cycle (Off · 60 · 120)`
      : 'Road speed limit — click to set speed limiter (60 · 120)'
    if (hud.limit && hudMemo.limitTip !== tip) { hudMemo.limitTip = tip; hud.limit.title = tip }
  }
  const cycleSpeedLimiter = () => {
    const next = nextSpeedLimiter(controls.speedLimiter)
    controls.speedLimiter = next.value
    persistControls()
    playToneFX('beep', 0.3)
    syncLimitSign()
    say(next.label, 1.8, { key: 'limiter' })
  }
  $('limit').onclick = (e) => { e.stopPropagation(); cycleSpeedLimiter() }
  $('limit').onkeydown = (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); cycleSpeedLimiter() } }
  // Click-to-GPS on #rw-fun-nav floating Blitz/Stash badge.
  const routeActiveFunNav = () => {
    if (!lastFunTarget) return
    setGps(lastFunTarget.label, lastFunTarget.x, lastFunTarget.z)
    playToneFX('beep', 0.28)
    say(`GPS → ${lastFunTarget.label} (${lastFunTarget.distText})`, 2.6, { key: 'gps-fun' })
  }
  $('fun-nav').onclick = (e) => { e.stopPropagation(); routeActiveFunNav() }
  $('fun-nav').onkeydown = (e) => { if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); e.stopPropagation(); routeActiveFunNav() } }
  // Radial Quick-Action Toy Wheel (toywheel.js): 8 interactive street toys via ` or #rw-toys-btn.
  const toySliceEls = [...$('toys').querySelectorAll('.rw-toy-slice')]
  function nearestFunTarget() {
    let racer = null, bestRd = Infinity
    const outNear = features.get('outrun')?.nearestRunner?.(1200)
    if (outNear?.entry?.a?.car) {
      bestRd = outNear.dist
      racer = { x: outNear.entry.a.car.x, z: outNear.entry.a.car.z, name: outNear.entry.runner?.name || 'Outrun runner' }
    }
    for (const a of actors.list ?? []) {
      if (!a || a.gone || !String(a.id ?? '').startsWith('racer:')) continue
      const d = hypot(a.car.x - car.x, a.car.z - car.z)
      if (d < 1200 && d < bestRd) { bestRd = d; racer = { x: a.car.x, z: a.car.z, name: a.name || 'Street racer' } }
    }
    let workshop = null, bestWd = Infinity
    const wsMarks = features.get('workshop')?.marks?.() ?? []
    wsMarks.forEach((m, i) => {
      const d = hypot(m.x - car.x, m.z - car.z)
      if (d < bestWd) { bestWd = d; workshop = { x: m.x, z: m.z, name: WORKSHOP_SHOPS[i]?.name || 'Workshop' } }
    })
    return pickNearestFun(car, {
      blitz: speedBlitz.active,
      drop: cashDrops.active,
      racer,
      strips: zones.list,
      spinPitches: features.get('spinshow')?.pitches ?? [],
      workshop,
    })
  }
  function gpsToNearestFun() {
    const dest = nearestFunTarget()
    if (!dest) { say('No nearby action to route right now', 2, { key: 'gps-fun' }); return null }
    setGps(dest.name, dest.x, dest.z)
    playToneFX('beep', 0.3)
    say(`GPS → ${dest.name} (${dest.distText})${dest.note ? ' · ' + dest.note : ''}`, 3.2, { key: 'gps-fun' })
    return dest
  }
  function cycleNeonMode() {
    controls.glowMode = GLOW_MODES[(GLOW_MODES.indexOf(controls.glowMode) + 1) % GLOW_MODES.length]
    persistControls()
    onBuildChange?.({ ...build })
    if (!$('customizer').hidden) renderCustomizer()
    const lbl = GLOW_MODE_LABELS[controls.glowMode] ?? controls.glowMode
    playToneFX('beep', 0.25)
    say((build.glow ?? 0) > 0 ? `Underglow: ${lbl}` : `Glow pattern: ${lbl} (fit underglow in F3)`, 2, { key: 'neon' })
    return controls.glowMode
  }
  function syncToysUi() {
    toyWheel.setHazards(carLights.state.hazardsOn)
    const list = toyWheel.items({ carDark: car.dark, glowMode: controls.glowMode, nearest: nearestFunTarget() })
    let focus = null
    list.forEach((item, i) => {
      const btn = toySliceEls[i]
      if (!btn) return
      btn.classList.toggle('active', item.active)
      btn.classList.toggle('hover', item.hovered)
      const em = btn.querySelector('em')
      if (em && em.textContent !== item.badge) em.textContent = item.badge
      if (item.hovered) focus = item
    })
    setText('toysTitle', hud.toysTitle, focus ? focus.label : 'Quick Actions')
    setText('toysDesc', hud.toysDesc, focus ? focus.desc : 'Click or press 1–8 · Esc closes')
    setCls('toysBtnCls', hud.toysBtn, (toyWheel.open ? 'open' : '') + (carLights.state.hazardsOn || soloDance !== 'none' ? ' active' : ''))
    setHidden('toysMpHidden', hud.toysMp, !online?.active)
  }
  function closeToyWheel() {
    if (!toyWheel.open && hud.toys.hidden) return
    toyWheel.closeWheel()
    setHidden('toysHidden', hud.toys, true)
    setCls('toysBtnCls', hud.toysBtn, carLights.state.hazardsOn || soloDance !== 'none' ? 'active' : '')
  }
  function openToyWheel() {
    if (!running || paused || travelling || bust || wreck > 0 || !$('panel').hidden || farewell || cutting?.done) return
    toyWheel.openWheel()
    syncToysUi()
    setHidden('toysHidden', hud.toys, false)
    playToneFX('beep', 0.18)
  }
  function toggleToyWheel() { if (toyWheel.open) closeToyWheel(); else openToyWheel() }
  function fireToySlice(idOrIdx) {
    const res = toyWheel.trigger(idOrIdx, {
      triggerBrights: () => triggerBrights(false),
      triggerFlamePurge: () => triggerFlamePurge(),
      triggerSoloDance: (next) => {
        if (next === 'none') {
          soloDance = 'none'
          say('Car dance off', 1.6, { key: 'dance' })
          return 'none'
        }
        const idx = SOLO_DANCE_NAMES.indexOf(next)
        if (idx < 0) return 'none'
        if (netplay?.online) return triggerSoloDance(idx)
        if (abs(car.speed ?? 0) > 15 / 3.6) {
          soloDance = 'none'
          toyWheel.setSoloDance('none')
          say('Slow under 15 km/h for car dance', 2, { key: 'dance' })
          return 'none'
        }
        if (soloDance === next) soloDance = 'none'
        return triggerSoloDance(idx)
      },
      toggleHazards: () => { const r = toggleHazards(); toyWheel.setHazards(carLights.state.hazardsOn); return r },
      cycleNeon: () => cycleNeonMode(),
      toggleLights: () => { setDark(!car.dark); playToneFX('beep', 0.22); return !car.dark },
      openPhoto: () => photoMode(),
      gpsNearestFun: () => gpsToNearestFun(),
    })
    setHidden('toysHidden', hud.toys, true)
    setCls('toysBtnCls', hud.toysBtn, carLights.state.hazardsOn || soloDance !== 'none' ? 'active' : '')
    return res
  }
  $('toys-btn').onclick = (e) => { e.stopPropagation(); toggleToyWheel() }
  $('toys').addEventListener('click', (e) => {
    const mpBtn = e.target.closest?.('[data-mp]')
    if (mpBtn) {
      e.stopPropagation()
      closeToyWheel()
      const act = mpBtn.dataset.mp
      if (act === 'hub') features.get('mpsocial')?.openHub?.()
      else if (act === 'chat') features.get('mpsocial')?.openChat?.()
      else if (act === 'race') features.get('mparena')?.openHostRacePanel?.()
      else if (act === 'crown') features.get('mparena')?.startCrownMatch?.()
      return
    }
    const btn = e.target.closest?.('.rw-toy-slice')
    if (btn) { e.stopPropagation(); fireToySlice(Number(btn.dataset.idx)); return }
    if (e.target === $('toys') || e.target.closest?.('.rw-toys-hub')) closeToyWheel()
  })
  $('toys').addEventListener('pointermove', (e) => {
    if (!toyWheel.open) return
    const rect = $('toys').firstElementChild.getBoundingClientRect()
    const prev = toyWheel.hovered
    const next = toyWheel.hoverVector(e.clientX - (rect.left + rect.width / 2), e.clientY - (rect.top + rect.height / 2), 36)
    if (next !== prev) syncToysUi()
  })
  for (const btn of toySliceEls) {
    btn.addEventListener('pointerenter', () => {
      if (!toyWheel.open) return
      const idx = Number(btn.dataset.idx)
      if (toyWheel.hovered !== idx) { toyWheel.hoverIndex(idx); syncToysUi() }
    })
  }
  // Clickable nearby action cue pill (#rw-offer, actioncues.js).
  $('offer').onclick = (e) => {
    if (!offerCue?.clickable) return
    e.stopPropagation()
    const act = offerCue.action
    if (act === 'hoot') {
      if (offerRacerKind === 'outrun') triggerBrights(false)
      else honkHoot()
    } else if (act === 'film') moments.key({ code: 'Digit3' })
    else if (act === 'enter') {
      if (offerVenueKerb) honkHoot()
      else nightOut?.key?.({ code: 'Digit4' })
    } else if (act === 'tip-guard') features.get('streetvoice')?.key?.({ code: 'KeyG' })
    else if (act === 'workshop') {
      const ws = features.get('workshop')?.near?.()
      if (ws && !ws.hide) features.get('workshop')?.show?.(ws)
      else openCustomizer('tune')
    } else if (act === 'fine') answer('fine')
    else if (act === 'phone') cases.phone?.open?.()
  }
  const LIVE_PART_LABELS = {
    paint: 'Body paint', coat: 'Paint finish', glow: 'Underglow', glowZone: 'Glow zone',
    headlight: 'Headlights', tint: 'Glass tint', rims: 'Wheels', finish: 'Wheel finish',
    calipers: 'Calipers', graphics: 'Livery', wing: 'Spoiler', stance: 'Stance',
    front: 'Front end', roof: 'Roof', kit: 'Body kit', exhaust: 'Exhaust',
    engine: 'Engine', tyres: 'Tyres', boost: 'Boost kit',
    armour: 'Armour', glass: 'Glass', casing: 'Tyre casing',
  }
  const LIVE_COLOUR_NAMES = {
    paint: ['Solar flare', 'Marigold', 'Citron', 'Lagoon', 'Cobalt', 'Orchid', 'Punch', 'Frost'],
    glow: ['Off', 'Inferno', 'Gold', 'Lime', 'Mint', 'Ice blue', 'Ultraviolet', 'Hot pink', 'Mzansi green', 'Jozi sunset', 'Xenon white', 'Highveld gold'],
  }
  function closeCustomizer() {
    $('customizer').hidden = true
  }
  let resprayed = false
  function setLivePart(part, nextIdx) {
    const opts = CAR_PARTS[part]
    if (!opts) return
    if (own) return say('Not with somebody else’s car', 3)
    const i = ((nextIdx % opts.length) + opts.length) % opts.length
    if (!crime.unlocked(part, i)) {
      const l = crime.lock(part, i)
      say(l ? `Locked: ${l.crew} · ${l.title}` : 'Locked', 2.5)
      return
    }
    const cost = shop.price(build.vehicle, part, i)
    // With stars on him a respray is done in the street, out of sight (features.js respray).
    if (part === 'paint' && i !== (build.paint ?? 0) && !resprayed && chase.heat > 0 && features.first('respray', i, () => { resprayed = true; try { setLivePart(part, i) } finally { resprayed = false } })) return
    if (cost > 0 && !resprayed) {
      const res = shop.buy(build.vehicle, part, i, wallet)
      if (!res.ok) return say(`Need ${money(cost)} for ${LIVE_PART_LABELS[part] ?? part}`, 2.5)
      say(`Fitted ${LIVE_PART_LABELS[part] ?? part} (-${money(res.paid)})`, 2.5)
    } else if (resprayed) {
      shop.adopt({ vehicle: build.vehicle, [part]: i })
    }
    build[part] = i
    if (part === 'casing' && i === 2) car.flat = 0
    rebuildPlayerCar()
    renderDefenseHud()
    renderCustomizer()
  }
  // His own lights out (car.dark): harder to see at night (search.js), and he sees less himself. Nothing is taken away
  // or added: the lamps are turned down.
  function setDark(on) {
    car.dark = !!on
    say(on ? 'Lights out. Harder to see at night, for you as well' : 'Lights on', 3, { key: 'lights' })
    if (!$('customizer').hidden) renderCustomizer()
  }
  function stepLivePart(part, dir) {
    const opts = CAR_PARTS[part]
    if (!opts) return
    if (own) return say('Not with somebody else’s car', 3)
    let cur = build[part] ?? 0
    for (let d = 1; d <= opts.length; d++) {
      const candidate = (cur + dir * d + opts.length) % opts.length
      if (crime.unlocked(part, candidate)) { setLivePart(part, candidate); return }
    }
  }
  function renderCustomizer() {
    const box = $('customizer')
    if (box.hidden) return
    const head = el('div', 'rw-cust-head')
    head.append(el('strong', '', 'Live Car Editor · F3'))
    const xBtn = el('button', 'rw-cust-close', '×')
    xBtn.setAttribute('aria-label', 'Close live editor')
    xBtn.onclick = closeCustomizer
    head.append(xBtn)
    const tabs = el('div', 'rw-cust-tabs')
    for (const [id, lbl] of [['lights', 'Lights'], ['look', 'Look'], ['tune', 'Tune'], ['tech', 'Tech']]) {
      const t = el('button', customTab === id ? 'active' : '', lbl)
      t.onclick = () => { customTab = id; renderCustomizer() }
      tabs.append(t)
    }
    const bodyEl = el('div', 'rw-cust-body')
    const swatchStrip = (part) => {
      const wrapEl = el('div', 'rw-cust-sec')
      const curName = LIVE_COLOUR_NAMES[part][build[part] ?? 0] ?? ''
      const price = shop.price(build.vehicle, part, build[part] ?? 0)
      wrapEl.append(el('div', 'rw-cust-lbl', `${LIVE_PART_LABELS[part]} · ${curName}${price > 0 ? ' · ' + money(price) : ''}`))
      const grid = el('div', 'rw-swatches')
      CAR_PARTS[part].forEach((hex, i) => {
        const sw = el('button', (build[part] ?? 0) === i ? 'chosen' : '', hex === 'off' ? '∅' : '')
        sw.style.background = hex === 'off' ? '#18212b' : hex
        sw.title = LIVE_COLOUR_NAMES[part][i] ?? String(i)
        sw.onclick = () => setLivePart(part, i)
        grid.append(sw)
      })
      wrapEl.append(grid)
      return wrapEl
    }
    const cycleRow = (part, extra = '') => {
      const rowEl = el('div', 'rw-cust-row')
      const idx = build[part] ?? 0
      const name = partName(build.vehicle, part, idx) ?? String(idx)
      const price = shop.price(build.vehicle, part, idx)
      const labelSpan = el('span', '', LIVE_PART_LABELS[part] ?? part)
      if (extra) labelSpan.append(el('small', 'badge', ' ' + extra))
      const ctrl = el('div', 'rw-cust-ctrl')
      const prev = el('button', '', '‹'), next = el('button', '', '›')
      prev.onclick = () => stepLivePart(part, -1)
      next.onclick = () => stepLivePart(part, 1)
      ctrl.append(prev, el('b', '', `${name}${price > 0 ? ' · ' + money(price) : ''}`), next)
      rowEl.append(labelSpan, ctrl)
      return rowEl
    }
    if (customTab === 'lights') {
      bodyEl.append(swatchStrip('glow'))
      const modeRow = el('div', 'rw-cust-row')
      const modeCtrl = el('div', 'rw-cust-ctrl')
      const mp = el('button', '', '‹'), mn = el('button', '', '›')
      const shiftMode = (dir) => {
        controls.glowMode = GLOW_MODES[(GLOW_MODES.indexOf(controls.glowMode) + dir + GLOW_MODES.length) % GLOW_MODES.length]
        persistControls(); onBuildChange?.({ ...build }); renderCustomizer()
      }
      mp.onclick = () => shiftMode(-1)
      mn.onclick = () => shiftMode(1)
      modeCtrl.append(mp, el('b', '', GLOW_MODE_LABELS[controls.glowMode] ?? 'Solid'), mn)
      modeRow.append(el('span', '', 'Glow pattern'), modeCtrl)
      const darkRow = el('div', 'rw-cust-row'), dark = el('button', 'rw-cust-dark', car.dark ? 'Off' : 'On')
      dark.setAttribute('aria-pressed', String(!car.dark))
      dark.onclick = () => setDark(!car.dark)
      darkRow.append(el('span', '', 'Lights'), dark)
      bodyEl.append(darkRow)
      bodyEl.append(
        modeRow,
        cycleRow('glowZone'),
        cycleRow('headlight'),
        cycleRow('tint'),
        cycleRow('coat'),
        cycleRow('finish'),
        cycleRow('calipers'),
      )
    } else if (customTab === 'look') {
      features.get('workshop')?.lookTab?.(bodyEl)
      bodyEl.append(
        swatchStrip('paint'),
        cycleRow('graphics'),
        cycleRow('rims'),
        cycleRow('wing'),
        cycleRow('stance'),
        cycleRow('front'),
        cycleRow('roof'),
        cycleRow('kit'),
        cycleRow('exhaust'),
      )
    } else if (customTab === 'tune' && features.get('workshop')) {
      features.get('workshop').tuneTab(bodyEl)
    } else {
      const def = armourHud(build, s, car.damage, car.flat)
      bodyEl.append(
        cycleRow('armour', def.tier > 0 ? def.short : ''),
        cycleRow('glass', def.glassLabel),
        cycleRow('casing', def.spikeProof ? 'SPIKE-PROOF' : ''),
      )
      const gHead = el('div', 'rw-cust-lbl', 'Tactical ability · press 1 in-game')
      gHead.style.marginTop = '0.6rem'
      bodyEl.append(gHead)
      for (const g of GADGETS) {
        const owned = tacticalShop.owns(g.id)
        const equipped = controls.gadget === g.id
        const card = el('button', 'rw-gadget-card' + (equipped ? ' chosen' : ''))
        card.append(
          el('strong', '', `${g.name}${equipped ? '  ·  EQUIPPED' : owned ? '  ·  Owned' : '  ·  ' + money(g.price)}`),
          el('small', '', g.desc),
        )
        card.onclick = () => {
          if (!owned) {
            const res = tacticalShop.buy(g.id, wallet)
            if (!res.ok) return say(`Need ${money(g.price)} for ${g.name}`, 2.5)
            say(`Unlocked ${g.name} (-${money(res.paid)})`, 3)
          }
          controls.gadget = g.id
          persistControls()
          onBuildChange?.({ ...build })
          renderDefenseHud()
          renderCustomizer()
        }
        bodyEl.append(card)
      }
      const fire = el('button', 'rw-cust-fire', `Trigger ${gadgetById(controls.gadget).name} [1]`)
      fire.onclick = () => triggerGadget()
      bodyEl.append(fire)
    }
    box.replaceChildren(head, tabs, bodyEl)
  }
  function openCustomizer(tabName = customTab) {
    if (travelling || bust || farewell || cutting?.done) return
    if (inCells()) return
    if (own) return say('Not with somebody else’s car', 3)
    if (!$('panel').hidden) closePanel()
    customTab = tabName
    $('customizer').hidden = false
    renderCustomizer()
  }
  function toggleCustomizer() {
    if ($('customizer').hidden) openCustomizer()
    else closeCustomizer()
  }
  const unitMeshes = new Map()
  // Crash dents (impacts.js) to a car mesh (cars3d.js userData.dents), only when they change.
  let dentWas = 0
  const dentsTo = (m, c) => {
    const d = c.dents, key = d ? ((d.front * 97 + d.rear * 31 + d.left * 7 + d.right) * 1000) | 0 : -1
    if (m.userData.dentKey === key) return
    m.userData.dentKey = key
    m.userData.dents?.(d ? { front: d.front, rear: d.rear, left: d.left, right: d.right, at: { ...d.at } } : null)
  }
  const car = makeCar()
  // What this driver gets out of this car (mastery.js): nothing special until he has come to know it.
  const knack = { grip: 1, duration: 1, harm: 1 }
  // How much worse a knock is for this car: a stripped one has nothing left to give way (model.js frail).
  const harmOf = () => (s.frail ?? 1) * knack.harm
  // Its footprint in a crash (impacts.js): half the body's width and length.
  // Its crash weight (impacts.js BUILT) from its vehicle: a bigger vehicle takes less damage.
  function fitCar() {
    const { mass, tough } = VEHICLE_BUILT[build.vehicle] ?? BUILT.player
    Object.assign(car, { hw: body.width / 2, hl: body.length / 2, mass, tough: tough / harmOf() })
  }
  fitCar()
  // Where the car has been hit decides what breaks (carDamage.js), and what that does to the driving:
  // the spec handed to drive() each frame is this one, with the parts' effects on it.
  const wear = createDamage()
  const driven = { ...s }
  let worse = wear.effects(0), rubbing = 0
  // Near misses and gaps threaded (closecalls.js): a little boost for each.
  const calls = createCloseCalls()
  // Sparks where metal drags on metal: a scrape along another car or a wall (sparks.js, one draw).
  const sparks = createSparks(scene, { random: Math.random })
  const callPool = []
  // News from the parts: a line on the HUD and the sound stage's event.
  const worn = (news) => {
    for (const n of news ?? []) { say(n.label, 3); cue(n.name, { part: n.part }) }
  }
  // A crash the car took (impacts.js part, harm already added to car.damage): the parts under it.
  const crashed = (part, harm) => { if (part && harm > 0) worn(wear.hit({ zone: part.zone, at: part.at, harm, glass: glassOf() }).news) }
  // A scrape (already on car.damage and its dents): the side's parts.
  const scuffed = (sc) => {
    if (!sc) return
    // One scrape a contact for the hustle meter, however many frames it rubs.
    if (clock - scrapedAt > 0.6) hustleOnly('scrape')
    scrapedAt = clock
    rubbing = 1
    const k = sc.side === 'right' ? 1 : -1
    sparks.emit(car.x + cos(car.h) * car.hw * k, car.y + 0.35, car.z + sin(car.h) * car.hw * k, car.vx, car.vz, min(1, car.speed / 20))
    if (sc.harm > 0) worn(wear.hit({ zone: sc.side, at: 0, harm: sc.harm, glass: glassOf() }).news)
  }
  const paints = [0xe9ecef, 0xe9ecef, 0xe9ecef, 0xc9ccd1, 0x8e9499, 0x2a2d33, 0x15171a, 0x9c1f1f, 0x1f3f7a, 0xc8a24a, 0x3d5a3a, 0x6b6f7a].map((h) => new THREE.Color(h))
  const glass = 0x10161c, tyre = 0x0b0b0c
  const wheels = (w, l, r = 0.34) => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [0.24, r * 2, r * 2, (a * (w - 0.2)) / 2, r, (b * l) / 2, tyre])
  const shapes = [
    [[1.78, 0.62, 4.5, 0, 0.62, 0, 0xffffff], [1.6, 0.52, 2.3, 0, 1.18, 0.15, glass], ...wheels(1.78, 2.7)],
    [[1.72, 0.66, 3.95, 0, 0.64, 0, 0xffffff], [1.56, 0.54, 2.3, 0, 1.22, 0.35, glass], ...wheels(1.72, 2.4)],
    [[1.86, 0.7, 5.2, 0, 0.78, 0, 0xffffff], [1.7, 0.62, 1.7, 0, 1.42, -0.55, glass], [1.7, 0.3, 2, 0, 1.2, 1.5, 0x16181b], ...wheels(1.86, 3.1, 0.4)],
    [[1.9, 1.45, 5.1, 0, 1.12, 0, 0xffffff], [1.92, 0.5, 4.4, 0, 1.5, -0.1, glass], [1.94, 0.12, 5.12, 0, 0.92, 0, 0xe5b52e], ...wheels(1.9, 3.0, 0.36)],
    [[2.4, 2.5, 5.9, 0, 1.95, 1.3, 0xffffff], [2.3, 1.9, 2.1, 0, 1.55, -3.0, 0xffffff], [2.2, 0.8, 0.1, 0, 2.0, -4.06, glass], ...wheels(2.4, 6.2, 0.5)],
    [[1.78, 0.66, 4.4, 0, 0.64, 0, 0xffffff], [1.6, 0.52, 2.3, 0, 1.2, 0.2, glass], [1.1, 0.14, 0.3, 0, 1.54, 0.2, 0x2a7cff], [1.8, 0.2, 4.42, 0, 0.72, 0, 0x163a7a], ...wheels(1.78, 2.7)],
  ]
  const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 })
  const fleet = shapes.map((parts) => {
    const m = new THREE.InstancedMesh(merged(parts), paintMat, 4000)
    m.frustumCulled = false
    // Only the detailed cars near the player are shaded on the ground. These are the distant ones.
    m.castShadow = false
    m.count = 0
    m.setColorAt(0, paints[0])
    scene.add(m)
    return m
  })
  const lampGeo = merged([[0.4, 0.16, 0.06, -0.62, 0.72, -0.5, 0xfff3d0], [0.4, 0.16, 0.06, 0.62, 0.72, -0.5, 0xfff3d0], [0.4, 0.14, 0.06, -0.62, 0.78, 0.5, 0xff1a1a], [0.4, 0.14, 0.06, 0.62, 0.78, 0.5, 0xff1a1a]])
  const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), 4000)
  lamps.frustumCulled = false
  lamps.count = 0
  scene.add(lamps)

  // ---- street furniture: knocked loose on impact -----------------------------------------------
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.2 })
  // Trees are painted cards (flora.js), one pool per kind.
  const flora = createFlora({ anisotropy: min(4, renderer.capabilities.getMaxAnisotropy()), worker: true })
  const PROPS = [
    { name: 'lamp', r: 0.22, loose: true, cap: 7000, geo: merged([[0.17, 7.6, 0.17, 0, 3.8, 0, 0x6f7479], [1.9, 0.12, 0.12, 0.9, 7.5, 0, 0x6f7479], [0.6, 0.14, 0.26, 1.7, 7.42, 0, 0xd9d4c4]]) },
    { name: 'signal', r: 0.24, loose: true, cap: 2200, geo: robotGeometry() },
    { name: 'sign', r: 0.16, loose: true, cap: 2500, geo: merged([[0.08, 2.4, 0.08, 0, 1.2, 0, 0x8a8f94], [0.62, 0.62, 0.05, 0, 2.5, 0, 0xc41f1f]]) },
    ...flora.kinds.map((k, i) => ({ name: k.name, tree: true, r: 0.4, loose: false, cap: [6000, 2600, 600, 2600, 3200][i] ?? 1500, geo: k.geometry, mat: flora.material, height: k.height })),
  ]
  const TREE = 3 // first tree kind: plane, jacaranda, jacaranda in flower, bluegum, thorn tree
  // Cars standing in driveways: a saloon, a hatchback and a bakkie. Near the player they are drawn
  // as full models (parkedDetail); these boxes stand in further off. They block as long as they are.
  const PARKED = PROPS.length
  for (const k of [0, 1, 2]) PROPS.push({ name: 'parked car', r: 0.95, length: trafficLength[k], loose: false, cap: 900, geo: merged(shapes[k]) })
  // Stop signs at junctions without robots (signals.js decides which approaches carry one).
  const STOP = PROPS.length, stopArt = stopSign()
  PROPS.push({ name: 'stop sign', r: 0.14, loose: true, cap: 9000, geo: stopArt.geometry, mat: stopArt.material })
  // Give-way signs where OpenStreetMap maps one (transit.js): the same material, so no new program.
  const YIELD = PROPS.length
  PROPS.push({ name: 'give way sign', r: 0.14, loose: true, cap: 1500, geo: stopArt.yieldGeometry, mat: stopArt.material })
  const pools = PROPS.map((p) => new Pool(scene, p.geo, p.mat ?? propMat, low ? p.cap >> 2 : p.cap, !low && p.name !== 'signal'))
  // Smooth Gaussian radial texture for streetlamp ground pools + soft overhead bulb corona (zero polygon banding).
  const lampPoolTex = (() => {
    const sz = 128, data = new Uint8Array(sz * sz * 4)
    for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
      const u = ((x + 0.5) / sz) * 2 - 1, v = ((y + 0.5) / sz) * 2 - 1
      const r2 = u * u + v * v
      const fall = r2 >= 1 ? 0 : Math.exp(-r2 * 4.1) * (1 - r2)
      const o = (y * sz + x) * 4
      data[o] = data[o + 1] = data[o + 2] = 255
      data[o + 3] = min(255, round(255 * fall))
    }
    const t = new THREE.DataTexture(data, sz, sz)
    t.magFilter = t.minFilter = THREE.LinearFilter
    t.needsUpdate = true
    return t
  })()
  const glowGeo = (() => {
    const pos = [], uv = [], col = []
    const addQuad = (g, r, gr, b) => {
      const p = g.attributes.position, u = g.attributes.uv
      for (let i = 0; i < p.count; i++) {
        pos.push(p.getX(i), p.getY(i), p.getZ(i))
        uv.push(u.getX(i), u.getY(i))
        col.push(r, gr, b)
      }
      g.dispose()
    }
    const pool = new THREE.PlaneGeometry(24, 24).toNonIndexed()
    pool.rotateX(-PI / 2)
    pool.translate(1.7, 0.12, 0)
    addQuad(pool, 0.88, 0.64, 0.34)
    // Crossed soft glow corona around the lamp fixture head.
    for (const rotY of [0, PI / 2]) {
      const aura = new THREE.PlaneGeometry(2.7, 2.7).toNonIndexed()
      if (rotY) aura.rotateY(rotY)
      aura.translate(1.7, 7.34, 0)
      addQuad(aura, 0.72, 0.56, 0.34)
    }
    const head = merged([[0.7, 0.2, 0.34, 1.7, 7.34, 0, 0xffe2a8]])
    const hp = head.attributes.position, hc = head.attributes.color
    for (let i = 0; i < hp.count; i++) {
      pos.push(hp.getX(i), hp.getY(i), hp.getZ(i))
      uv.push(0.5, 0.5)
      col.push(hc.getX(i), hc.getY(i), hc.getZ(i))
    }
    head.dispose()
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    return geo
  })()
  const glowMat = lampPower(new THREE.MeshBasicMaterial({ map: lampPoolTex, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }))
  const glow = new Pool(scene, glowGeo, glowMat, pools[0].cap)
  // Only the instances a pass can see are drawn: props, parked and distant cars from here, and as their
  // packs load, the people and the breakable stands. (Not the trees: their material looks at its own mesh.)
  const cull = createInstanceCull({ scene, camera, sunLights: () => look.sunShadows?.csm.lights ?? [], sight })
  pools.forEach((p, i) => { if (!PROPS[i].tree) cull.add(p.mesh) })
  for (const m of fleet) cull.add(m)
  for (const m of tollgates.moving) cull.add(m)
  function cullLoaded() {
    for (const o of scene.children) if (o.isInstancedMesh && o.name.startsWith('walker-') && !cull.has(o)) cull.add(o, { slack: 1.6 }) // limbs move in the shader
    for (const o of scene.getObjectByName('drops')?.children ?? []) if (o.name.startsWith('drop-') && !cull.has(o)) cull.add(o)
    for (const g of scene.children) if (g.name.startsWith('unrest-')) for (const o of g.children) if (o.name === 'unrest-figure' && !cull.has(o)) cull.add(o, { slack: 1.6 })
  }
  const propGrid = new Map()
  const gridKey = (x, z) => (floor(x / 25) + 32768) * 65536 + floor(z / 25) + 32768
  const debris = []
  const leafTone = new THREE.Color()
  // Plant a tree. town: among buildings (street and garden trees) or out in the open (veld and plantation kinds).
  function plant(tile, x, z, town) {
    if (landmarks.covers(x, z) || onGround(x, z)) return null // not on the pitch, nor between the cones of a testing yard
    const u = random()
    const kind = town ? (u < 0.56 ? 0 : u < 0.82 ? 1 : u < 0.88 ? 2 : u < 0.96 ? 3 : 4) : u < 0.5 ? 4 : u < 0.84 ? 3 : 0
    const [lo, hi] = PROPS[TREE + kind].height, h = lo + (hi - lo) * random()
    // Its crown hides a car stopped under it from the air unit (roam.js coverAt).
    if (h > 4) city.addCrown(tile, x, z, max(1.6, h * 0.27), h)
    return addProp(tile, TREE + kind, x, z, random() * 6.28, h)
  }
  function addProp(tile, type, x, z, yaw, scale = 1, y = ground(x, z)) {
    const pool = pools[type], slot = pool.alloc()
    if (slot < 0) return null
    pool.set(slot, x, y, z, yaw, scale)
    const p = { type, x, y, z, yaw, slot, scale, glow: -1, tile }
    if (type === STOP || type === YIELD) pool.tint(slot, paints[0])
    else if (type >= PARKED) pool.tint(slot, CAR_COLOURS[p.tint = floor(random() * CAR_COLOURS.length)])
    else if (type >= TREE) pool.tint(slot, leafTone.setScalar(0.78 + 0.3 * random()))
    else pool.tint(slot, paints[0])
    if (type === 0) {
      p.glow = glow.alloc()
      glow.set(p.glow, x, y, z, yaw)
    }
    const k = gridKey(x, z)
    if (!propGrid.has(k)) propGrid.set(k, [])
    propGrid.get(k).push(p)
    tile.props.push(p)
    return p
  }
  function dropProp(p) {
    if (!p || p.gone) return
    const list = propGrid.get(gridKey(p.x, p.z))
    if (list) {
      const idx = list.indexOf(p)
      if (idx >= 0) list.splice(idx, 1)
      if (!list.length) propGrid.delete(gridKey(p.x, p.z))
    }
    p.node?.heads?.delete(p)
    p.post?.posts?.delete(p)
    p.gone = true
    if (p.glow >= 0) glow.release(p.glow)
    p.glow = -1
  }
  // A junction's traffic lights and stop signs are shared by every tile that meets there. A
  // sign stands on the street it controls, so it belongs to the tile that street comes from:
  // that tile takes the sign with it when it goes, and the junction is dressed again when it
  // comes back. Any tile that furnishes dresses what is still missing, so the order the tiles
  // stream in does not decide whether a boundary crossing gets its lights.
  const decidedHeads = new WeakMap(), decidedPosts = new WeakMap()
  function dressHeads(node) {
    if (!node || !node.signal || node.edges.length < 3) return
    let done = decidedHeads.get(node)
    if (!done) decidedHeads.set(node, (done = new WeakSet()))
    node.heads ??= new Set()
    for (const h of node.heads) if (h.gone) node.heads.delete(h)
    for (const a of layout(node).inlets) {
      if (done.has(a.e)) continue
      const owner = a.e.tile
      owner.props ??= []
      const [x, z] = roadside(node, a.h, -a.w / 2 - 0.53, a.line - 0.9)
      const head = addProp(owner, 1, x, z, PI - a.h, 1, ground(x, z) + nodeY(node) - ground(node.x, node.z))
      if (head) {
        Object.assign(head, { node, arm: a.h, cross: a.cross })
        node.heads.add(head)
        done.add(a.e)
      }
    }
  }
  function dressPosts(node) {
    if (!node || node.signal) return
    const arms = stopArms(node)
    if (!arms.length) return
    let done = decidedPosts.get(node)
    if (!done) decidedPosts.set(node, (done = new WeakSet()))
    node.posts ??= new Set()
    for (const p of node.posts) if (p.gone) node.posts.delete(p)
    for (const a of arms) {
      if (done.has(a.e)) continue
      const owner = a.e.tile
      owner.props ??= []
      const [x, z] = roadside(node, a.h, -a.w / 2 - 0.75, stopLine(a) + 0.6)
      // A sign inside a building has no spot here, and one day the pool may be full: either
      // way the approach is left for another tile to dress again.
      if (city.inBuilding(x, z)) { done.add(a.e); continue }
      const post = addProp(owner, node.yields?.has(a.e) ? YIELD : STOP, x, z, PI - a.h, 1)
      if (post) { post.post = node; node.posts.add(post); done.add(a.e) }
    }
  }
  // Every junction this tile touches: its own street ends, and any mapped signal point it holds.
  function junctionsOf(tile) {
    const nodes = new Set()
    for (const e of tile.edges) if (e.kind <= 7) {
      nodes.add(city.nodes.get(e.a))
      nodes.add(city.nodes.get(e.b))
    }
    for (const p of tile.points) if (p.kind === 0 && p.junction) nodes.add(p.junction)
    return nodes
  }
  function furnish(tile) {
    tile.props ??= []
    let count = 0
    for (const e of tile.edges) {
      const busway = e.kind === 11
      if ((e.kind > 6 && !busway) || e.flags & (F.link | F.unpaved | F.tunnel) || count > (low ? 60 : 200) || highway.owns(e)) continue
      const out = {}
      for (let d = 23 + (e.len % 9); d < e.len - 12; d += 46) {
        const p = along(e, d, out), side = floor(d / 46) % 2 ? 1 : -1, raised = p.lift > 0.3, off = e.width / 2 + (raised ? 0.3 : 1.5)
        // Left of the way is (−cos h, −sin h). The arm reaches back over the carriageway.
        const x = p.x - cos(p.h) * off * side, z = p.z - sin(p.h) * off * side
        if (!raised && (city.inBuilding(x, z) || city.onPlot(x, z))) continue
        // A busway often runs in the median of a main road: its lamp only where it stands clear of every road.
        if (busway && !raised && city.offRoad(x, z) < 0.2) continue
        addProp(tile, 0, x, z, -p.h + (side > 0 ? 0 : PI), 1, raised ? city.roadY(e, p.i, p.t, x, z) : undefined)
        count++
      }
    }
    // Stop signs: one on the left of every approach that has to stop, a little before its line. A mapped
    // give-way sign makes that approach a yield (transit.js node.yields); where no stop sign would stand,
    // the yield sign stands on its own at the kerb.
    for (const node of junctionsOf(tile)) dressPosts(node)
    for (const g of transit.signs(tile)) {
      if (stopArms(g.node).some((a) => a.e === g.e) || city.inBuilding(g.x, g.z)) continue
      addProp(tile, YIELD, g.x, g.z, PI - g.h, 1)
    }
    for (const p of tile.points) {
      if (p.kind > 3) continue
      if (p.kind === 1) plant(tile, p.x, p.z, true)
      else {
        const r = city.nearestRoad(p.x, p.z, 25)
        if (!r) continue
        const off = r.e.width / 2 + 0.9
        if (p.kind === 2) {
          // A mapped street lamp: a lamp with its night glow (it was once drawn as the red sign, prop 2),
          // on the side of the street it was mapped on, its arm over the carriageway. One already standing
          // within 12 m (the generated ones every 46 m) is the same lamp.
          const side = (p.x - r.x) * -cos(r.h) + (p.z - r.z) * -sin(r.h) >= 0 ? 1 : -1, reach = r.e.width / 2 + (r.lift > 0.3 ? 0.3 : 1.5)
          const x = r.x - cos(r.h) * reach * side, z = r.z - sin(r.h) * reach * side
          let near = false
          for (let i = -1; i <= 1 && !near; i++) for (let j = -1; j <= 1 && !near; j++)
            near = !!propGrid.get(gridKey(x + i * 25, z + j * 25))?.some((q) => q.type === 0 && hypot(q.x - x, q.z - z) < 12)
          if (near) continue
          if (r.lift <= 0.3 && city.inBuilding(x, z)) continue
          addProp(tile, 0, x, z, -r.h + (side > 0 ? 0 : PI), 1, r.lift > 0.3 ? r.y : undefined)
          continue
        }
        if (p.kind !== 0) {
          // A mapped sign at a junction that already has its generated signs is the same sign.
          const near = [r.e.a, r.e.b].map((k) => city.nodes.get(k)).some((n) => n?.posts?.size && hypot(n.x - p.x, n.z - p.z) < 40)
          if (!near) addProp(tile, p.kind === 3 ? STOP : 2, r.x - cos(r.h) * off, r.z - sin(r.h) * off, p.kind === 3 ? PI - r.h : -r.h + PI, 1, r.lift > 0.3 ? r.y : undefined)
          continue
        }
        // Each traffic direction gets a head on its left, on the street it controls, whether or not
        // this tile owns that street: a boundary junction is dressed by whichever tile arrives.
        dressHeads(p.junction)
      }
    }
    for (const node of junctionsOf(tile)) dressHeads(node)
    for (const h of tile.heaves ?? []) plant(tile, h.tree.x, h.tree.z, true) // the trees whose roots lift the road
    for (const d of tile.drives) addProp(tile, PARKED + floor(random() * 3), d.x, d.z, -d.h)
    let trees = 0
    const limit = low ? 50 : 320, tone = [0, 0, 0]
    const town = (x, z) => !!city.cell(floor(x / 25), floor(z / 25))?.walls.length
    for (const a of tile.areas) {
      if (a.kind !== 0 && a.kind !== 4) continue
      const step = a.kind === 4 ? 13 : 27
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
      for (let i = 0; i < a.pts.length; i += 2) { x0 = min(x0, a.pts[i]); x1 = max(x1, a.pts[i]); z0 = min(z0, a.pts[i + 1]); z1 = max(z1, a.pts[i + 1]) }
      for (let x = x0; x < x1 && trees < limit * 0.6; x += step)
        for (let z = z0; z < z1 && trees < limit * 0.6; z += step) {
          const jx = x + random() * step, jz = z + random() * step
          if (!inside(a.pts, jx, jz) || city.offRoad(jx, jz) < 2.5 || city.inBuilding(jx, jz) || city.onPlot(jx, jz, 2)) continue
          plant(tile, jx, jz, a.kind === 0)
          trees++
        }
    }
    // Where the satellite picture shows dark green, a tree stands: gardens, street trees, plantations.
    if (imagery.on) {
      const step = low ? 22 : 11, ox = tile.tx * TILE, oz = -(tile.ty + 1) * TILE
      for (let x = ox; x < ox + TILE && trees < limit; x += step)
        for (let z = oz; z < oz + TILE && trees < limit; z += step) {
          const jx = x + random() * step, jz = z + random() * step
          if (!imagery.sample(jx, jz, tone)) continue
          const [r, g, b] = tone, sum = r + g + b + 1, green = (2 * g - r - b) / sum, dark = 1 - sum / (3 * imagery.level)
          const chance = clamp((green - imagery.green) * 9, 0, 1) * clamp(0.35 + dark * 1.6, 0.08, 1)
          if (random() > chance || city.offRoad(jx, jz) < 3 || city.inBuilding(jx, jz) || city.inWater(jx, jz) || city.onPlot(jx, jz, 2)) continue
          plant(tile, jx, jz, town(jx, jz))
          trees++
        }
    }
  }

  // ---- tile streaming ---------------------------------------------------------------------------
  // Static-host fallback (e.g. Playgama CDN without play.mjs): slice gzipped members directly from
  // tiles.pack / looks.pack using HTTP Range requests and native DecompressionStream('gzip').
  let staticPacks = false
  const packIdx = {}, packFull = {}
  async function readPackMember(name, key, asJson) {
    if (!packIdx[name]) {
      packIdx[name] = fetch(new URL(`${name}.idx.json`, base)).then((r) => (r.ok ? r.json() : null)).catch(() => { delete packIdx[name]; return null })
    }
    const idx = await packIdx[name]
    const span = idx?.[key]
    if (!Array.isArray(span) || span.length !== 2) return null
    const [off, len] = span
    if (!(Number.isFinite(off) && off >= 0 && Number.isFinite(len) && len > 0)) return null
    let raw
    if (packFull[name]) {
      const full = await packFull[name]
      if (!full) return null
      raw = full.slice(off, off + len)
    } else {
      const r = await fetch(new URL(`${name}.pack`, base), { headers: { Range: `bytes=${off}-${off + len - 1}` } })
      if (r.status === 206) {
        raw = await r.arrayBuffer()
      } else if (r.status === 200) {
        // Cache the full pack once so concurrent reads never re-download 148 MB when Range is ignored.
        packFull[name] = r.arrayBuffer().catch(() => { delete packFull[name]; return null })
        const full = await packFull[name]
        if (!full) return null
        raw = full.slice(off, off + len)
      } else {
        return null
      }
    }
    const ds = new DecompressionStream('gzip')
    const out = new Response(new Blob([raw]).stream().pipeThrough(ds))
    return asJson ? out.json() : new Uint8Array(await out.arrayBuffer())
  }
  async function readTile(x, y) {
    if (!exists(x, y)) return null
    const key = x + '_' + y
    if (staticPacks) {
      const [data, , lookBytes] = await Promise.all([
        readPackMember('tiles', key, true),
        imagery.move(car.x, car.z),
        looksOn ? readPackMember('looks', key, false).catch(() => null) : null,
      ])
      if (!data) throw Error('Map pack missing or incomplete. Check public/map/tiles.pack.')
      if (lookBytes) {
        const d = decodeLooks(lookBytes)
        if (d && d.count === (data.b?.length ?? 0)) data.looks = d
      }
      return data
    }
    const [r, , lr] = await Promise.all([
      fetch(new URL(`t_${x}_${y}.json?v=${manifest.stamp}`, base)),
      imagery.move(car.x, car.z),
      looksOn ? fetch(new URL(`l_${x}_${y}.bin?v=${looksOn}`, base)).catch(() => null) : null,
    ])
    if ((r.status === 404 || r.status === 403) && typeof DecompressionStream !== 'undefined') {
      staticPacks = true
      return readTile(x, y)
    }
    if (r.status !== 200) throw Error('Map pack missing or incomplete. Check public/map/tiles.pack.')
    const data = await r.json()
    // The tile's building looks, if they are for exactly these buildings.
    if (lr?.status === 200) {
      const d = decodeLooks(new Uint8Array(await lr.arrayBuffer()))
      if (d && d.count === (data.b?.length ?? 0)) data.looks = d
    }
    return data
  }
  // Streets only, cached: route planning (planLeg, planRace) needs names and roads, not the
  // building outlines or the looks. Fetching, parsing and decoding whole tiles on every replan
  // is what made the sat-nav recalculation freeze the game; a light tile is cached for the run.
  const streetsCache = new Map()
  async function readStreets(x, y) {
    const id = x + '_' + y
    if (streetsCache.has(id)) return streetsCache.get(id)
    if (!exists(x, y)) return null
    let data = null
    if (staticPacks) {
      data = await readPackMember('tiles', id, true)
    } else {
      const r = await fetch(new URL(`t_${x}_${y}.json?v=${manifest.stamp}`, base))
      if ((r.status === 404 || r.status === 403) && typeof DecompressionStream !== 'undefined') {
        staticPacks = true
        data = await readPackMember('tiles', id, true)
      } else if (r.status === 200) {
        data = await r.json()
      }
    }
    if (!data) return null
    const light = { n: data.n, r: data.r }
    if (streetsCache.size > 600) streetsCache.clear()
    streetsCache.set(id, light)
    return light
  }
  const pending = new Map(), ready = [], views = new Map()
  // Tiles whose fetch failed: id -> when it may be fetched again. A failed tile must not be
  // cached as an empty one, or its streets stay missing until the player drives a tile beyond R.
  const retry = new Map()
  let loading = 0
  const exists = (tx, ty) => manifest.rows[ty]?.some(([a, b]) => tx >= a && tx <= b)
  function stream() {
    const cx = floor(car.x / TILE), cy = floor(-car.z / TILE), R = settings.radius
    imagery.move(car.x, car.z)
    const want = []
    for (let x = cx - R; x <= cx + R; x++)
      for (let y = cy - R; y <= cy + R; y++) {
        const id = x + '_' + y
        if (city.has(x, y) || pending.has(id)) continue
        if (retry.get(id) > performance.now()) continue
        retry.delete(id)
        if (!exists(x, y)) { city.add(x, y, null); continue }
        want.push([hypot(x - cx, y - cy), x, y, id])
      }
    want.sort((a, b) => a[0] - b[0])
    for (const [, x, y, id] of want) {
      if (loading >= 6) break
      loading++
      pending.set(id, true)
      readTile(x, y)
        .catch((err) => {
          if (running) say(err.message, 6)
          return null
        })
        .then((data) => {
          loading--
          ready.push([x, y, id, data])
        })
    }
    for (const [id, view] of views) {
      const t = city.tiles.get(id)
      if (t) cityView.detail(view, abs(t.tx - cx) <= 1 && abs(t.ty - cy) <= 1)
    }
    for (const tile of [...city.tiles.values()])
      if (abs(tile.tx - cx) > R + 1 || abs(tile.ty - cy) > R + 1) {
        for (const p of tile.props ?? []) {
          if (!p.gone) dropProp(p)
          if (!p.flying) pools[p.type].release(p.slot)
        }
        if (making?.tile === tile) making = null
        neon.clear(tile)
        extras.clear(tile)
        highway.remove(tile)
        barriers.remove(tile)
        landmarks.remove(tile); traders.remove(tile)
        islands.remove(tile); roots.remove(tile)
        transit.remove(tile); laneArrows.remove(tile)
        aero.remove(tile)
        trains.remove(tile)
        drops.remove(tile)
        homes.remove(tile)
        greens.remove(tile)
        for (const b of tile.buildings) if (b.down) heaps.drop(b)
        const view = views.get(tile.id)
        if (view) cityView.remove(view)
        views.delete(tile.id)
        city.remove(tile.tx, tile.ty)
      }
  }
  // While driving, a tile is built a few milliseconds at a time (slice), so streets streaming in
  // do not stall a frame. On arrival somewhere new, whole tiles are built at once.
  let making = null
  function settle(budget = 1, slice = 0) {
    const start = performance.now()
    while (budget > 0) {
      if (!making) {
        if (!ready.length) return
        const [x, y, id, data] = ready.shift()
        pending.delete(id)
        if (abs(x - floor(car.x / TILE)) > settings.radius + 1 || abs(y - floor(-car.z / TILE)) > settings.radius + 1) continue
        if (!data) {
          retry.set(id, performance.now() + 8000)
          continue
        }
        const tile = city.add(x, y, data)
        landmarks.add(tile, city) // before cityView draws the buildings it replaces
        traders.add(tile, city)
        transit.add(tile); laneArrows.add(tile) // marks the bus lanes before cityView draws the streets
        aero.add(tile)
        trains.add(tile) // after city.add: its rails give the trains their height on bridges, and tunnels
        highway.add(tile, city)
        barriers.add(tile, city)
        islands.add(tile); roots.add(tile, planHeaves(tile, city)) // before cityView draws the streets
        drops.add(tile, city)
        homes.add(tile, city)
        making = { id, tile, it: cityView.parts(tile) }
        perf.worst = max(perf.worst, performance.now() - start)
        if (slice) return
      }
      if (!making.tile.enclosed) {
        city.enclose(making.tile)
        traders.settle(making.tile, city) // clear of the garden walls
        city.shrubs(making.tile)
        greens.add(making.tile)
        if (slice) return
      }
      for (;;) {
        const step = making.dress ? making.dress.next() : making.it.next()
        if (step.done && making.dress) {
          // Signs first, then cameras, rubbish, roadworks and potholes.
          if (!making.more) { making.more = true; making.dress = extras.furnish(making.tile, city, terrain); continue }
          making = null
          budget--
          break
        }
        if (step.done) {
          views.set(making.id, step.value)
          furnish(making.tile)
          // A building brought down earlier comes back as its heap.
          for (const b of making.tile.buildings) if (b.down && !b.made) heaps.settle(b, 1)
          // Signs are hung a few at a time after the streets are up.
          making.dress = neon.furnish(making.tile, city, terrain)
        }
        if (slice && performance.now() - start > slice) return
      }
      if (slice) return
    }
  }
  async function arrive(x, z, h) {
    Object.assign(car, { x, z, y: NaN, h: h ?? 0, vx: 0, vz: 0, vy: 0, w: 0, speed: 0, air: 0, deck: 0 })
    camPos.set(0,0,0)
    watch.reset()
    junctions = []
    traffic.order = new StopOrder()
    while (traffic.n) traffic.leave(--traffic.n)
    skidmarks.clear(); smokeFx.clear()
    oddballs.clear(); crimes.clear(); bother.clear(); streetTalk.clear(); walkers.clear(); moments.clear(); crossers.clear()
    $('name').textContent = ''
    await imagery.move(x, z)
    for (let i = 0; i < 400 && running; i++) {
      stream()
      settle(8)
      progress?.('Laying the streets', 0.7 + 0.28 * min(1, views.size / (2 * settings.radius + 1) ** 2))
      const cx = floor(car.x / TILE), cy = floor(-car.z / TILE)
      if (city.has(cx, cy) && !loading && !ready.length && !making) break
      await new Promise((r) => setTimeout(r, 25))
    }
    if (!running) return false
    if (!city.edges.size) return false
    // Frames drawn while the streets loaded stood the car on the bare land: find its height afresh, or a car
    // sent to a bridge would start underneath it.
    car.y = NaN
    if (h === undefined || city.offRoad(car.x, car.z) > 0 || city.inBuilding(car.x, car.z)) recover(car, city)
    if (h !== undefined) {
      car.h = (h * PI) / 180
      // On the road that runs that way, up on its deck if it has one, not on the land under the bridge.
      const r = city.roadAlong(car.x, car.z, car.h, 15, (e) => e.kind < 10)
      if (r && r.d < r.e.width / 2 + 1) { car.y = city.surface(car.x, car.z, r.y + 0.3).y; car.deck = r.lift }
    }
    if (!Number.isFinite(car.y)) car.y = ground(car.x, car.z)
    chase.clear()
    wasHot = hotPeak = 0
    features.run('landed', car.x, car.z)
    return city.offRoad(car.x, car.z) === 0
  }

  // ---- state ------------------------------------------------------------------------------------
  const keys = new Set()
  let running = true, travelling = true, paused = false, frameId = 0, last = performance.now(), clock = 0, cam = 0, zoom = 0, mapOpen = false
  let patchedAt = -99 // the last patch-up on a forecourt (the attendant speaks once a visit)
  let caught = null // a story drive lost to a bust: { busted, stars, top, world } for exit()
  let earned = 0, fined = 0, peak = 0, completed = false, job = null, wreck = 0, chaseWrecked = false, soak = 0, flash = 0, shake = 0, speeding = 0, weatherTimer = 0, unrestTimer = 25, tick = 0
  const camPos = new THREE.Vector3(), camAim = new THREE.Vector3(), focus = new THREE.Vector3()
  const camFeel = createCamFeel()
  const nitroFlow = createNitroFlow()
  const gridLaunch = createGridLaunch()
  const steerKeys = createSteerResolver()
  const audioTriggers = createAudioTriggers()
  const reducedMotion = () => { try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false } }
  const blockedWall = (x0, z0, x1, z1) => city.blocked(x0, z0, x1, z1, 2.2, false)
  let gridState = null, nitroCharging = false, nitroExitMult = 1, nitroExitTop = 0, slowmoScale = 1, lastStripStars = 0
  let rhythmIn = 0, busy = 1, roadsLabel = ''
  // Time goes by in the calendar (worldclock.js) and nowhere else, so midnight turns the day; hours is its hour,
  // for the many that read it. A story drive keeps to the first day's load-shedding, whatever day it is.
  let hours = calendar.hour
  const clockOf = (h) => String(floor(h)).padStart(2, '0') + ':' + String(floor((h % 1) * 60)).padStart(2, '0')
  const gridDay = () => (mission ? 0 : calendar.day)
  // No free exits (cleanplates.js): with stars, a network's people behind him, a stop to settle, or locked in the cells,
  // nobody is trailered across town and the hours do not go by. A story drive has rules of its own.
  const inCells = () => !!features.get('court')?.court.booked
  const stays = () => (mission ? '' : held({ heat: chase.heat, squad: !!netSquad, bust: !!bust, wreck: wreck > 0 }))
  const heldNow = () => (!mission && inCells() ? 'You are in the cells. Deal with the desk sergeant first' : stays())
  let raceHeat = false // the stars are the ones a race with police heat brought
  function staying(race = false) {
    const why = race && raceHeat ? '' : heldNow()
    if (why) { if (!$('panel').hidden) closePanel(); say(why, 4, { key: 'stays' }) }
    return !!why
  }
  // How far the nearest police car is that can still drive.
  function unitNear() {
    let d2 = Infinity
    for (const u of chase.units) if (u.role !== 3) { const dx = u.car.x - car.x, dz = u.car.z - car.z; d2 = min(d2, dx * dx + dz * dz) }
    return sqrt(d2)
  }
  // R: in a chase it takes three seconds standing still, and nobody may be close.
  let backIn = 0
  function callBack() {
    if (wreck > 0) return
    const r = mission ? { ok: true, seconds: 0 } : backOnRoad({ heat: chase.heat, near: unitNear() })
    if (!r.ok) return say(r.why, 3, { key: 'back', level: 'alarm' })
    if (!r.seconds) { putBack(); return say('Back on the street', 3) }
    if (car.speed > BACK.slow && !car.wet) return say('Stop first. With ' + KSS + ' on you it takes ' + r.seconds + ' seconds standing still', 3, { key: 'back', level: 'alarm' })
    if (backIn <= 0) backIn = r.seconds
  }
  function backFrame(dt) {
    if (backIn <= 0) return
    const no = bust || wreck > 0 ? { ok: false } : backOnRoad({ heat: chase.heat, near: unitNear() })
    if (!no.ok) { backIn = 0; if (no.why) say(no.why, 3, { key: 'back', level: 'alarm' }); return }
    if ((backIn -= dt) > 0) return say('Back to the street in ' + Math.ceil(backIn) + ' s. Stay out of their hands', 1.2, { key: 'back', level: 'alarm' })
    backIn = 0
    putBack()
    say('Back on the street', 3, { key: 'back', level: 'alarm' })
  }
  // What he could not pay goes on the record (cameras.js owe): Z pays it, and an order comes for it in the end.
  const owe = (amount, label) => (mission ? 0 : licence.owe(amount, label, played))
  function passTime(h) {
    h = tuned('pass', h) // nobody sleeps through a day in court (courtlife.js)
    calendar.move(h)
    hours = calendar.hour
    weather?.setTime(hours)
    syncGrid(true)
  }
  // Load-shedding. In free roam by block, on a table (grid.js); a story drive has the whole province in the dark or in the
  // light at once (saga.js dark, saFeatures.js gridStatus), and a job may turn everything off for its own course (def.dark).
  // Everybody who wants to know asks litAt(x, z); blackout is whether the lights are out where the car is, and the
  // talking is done in gridlife.js. The switch in the menu wins over the table, the story over the switch.
  const missionDark = !!MISSIONS[mission]?.dark
  const mains = createGrid(mission ? null : storage ?? undefined, { now: () => calendar.total, date: () => calendar.date, mode: () => controls.loadShed, places: manifest.places, random })
  const blockAt = mains.blockAt, darkBlocks = Array(12).fill(false), darkBlock = (b) => darkBlocks[b]
  const litAt = (x, z) => !darkBlocks[blockAt(x, z)]
  // A robot keeps its block: this is asked for every car at every junction.
  signalOutage((n) => darkBlocks[(n.block ??= blockAt(n.x, n.z))])
  power.begin(blockAt)
  let gridNow = null, blackout = false, gridWait = 0
  syncGrid()
  function syncGrid() {
    const b = blockAt(car.x, car.z), all = missionDark || !!job?.dark
    const old = mission || all ? gridStatus(controls.loadShed, hours, { day: gridDay(), forced: all }) : null
    for (let i = 0; i < 12; i++) darkBlocks[i] = old ? old.dark : mains.off(i)
    blackout = darkBlocks[b]
    const now = LOAD_SHEDDING[old?.stage ?? mains.stage], real = !old && mains.real(b)
    // Hot work pays more in the dark, but only in a true outage, and where the job is when it is done.
    gridNow = { stage: now.stage, block: b, dark: blackout, real, extra: tuned('blackout', now.bonus), bonus: real ? tuned('blackout', now.bonus) : 1, label: old ? old.label : gridLabel(b) }
    const chip = $('grid')
    if (chip) {
      const text = gridNow.stage > 0 || blackout ? (blackout ? '⚡ ' : '') + gridNow.label : '', cls = blackout ? 'dark' : ''
      if (chip.textContent !== text) chip.textContent = text
      if (chip.className !== cls) chip.className = cls
    }
  }
  function gridLabel(b) {
    const o = mains.outage(b), n = o ?? mains.next(b, undefined, 24), stage = 'Stage ' + mains.stage + '  ·  Block ' + (b + 1)
    if (!mains.stage && !o) return 'No load-shedding'
    return (o && !mains.stage ? 'Block ' + (b + 1) : stage) + (o ? '  ·  off until ' + gridClock(o.to) : n ? '  ·  off ' + gridClock(n.from) + ' to ' + gridClock(n.to) : '')
  }
  // The line under the street name (toasts.js): each is read before the next takes its place, and the Papers
  // page keeps the last forty. how: { level, key } as toasts.js has them; sayNow cuts in. What is said while the
  // world stands still (a menu, a shop) shows at once.
  const toasts = createToasts({
    now: () => clock, money, stamp: () => calendar.label + '  ·  ' + clockOf(hours),
    show: (text, more, cut) => {
      hud.toast.textContent = text
      hud.toast.classList.toggle('cut', cut)
      if (more) hud.toast.dataset.more = '+' + more
      else delete hud.toast.dataset.more
    },
  })
  const say = (text, seconds = 4, how) => toasts.say(taal(text), seconds, paused ? { ...how, cut: true } : how)
  const sayNow = (text, seconds = 4) => say(text, seconds, { level: 'alarm' })
  // Whoever wants an answer on the keys 1 to 3 asks here (prompts.js): one question at a time, and none while
  // a street call or a text on the phone waits for the same keys.
  const prompts = createPrompts({ now: () => clock, taken: () => !!will.call || !!cases.phone?.asking })
  // The hustle meter (hustle.js): risky driving chained into a combo that banks as cash. Every sound event
  // also goes to it (cue), with the few it needs that make no sound (hustleOnly). Off in races, as the traps
  // and convoys are. A new outing starts a new run.
  const hustle = createHustle(storage ?? undefined, { rating: () => { try { return localStorage.getItem('kassie-voice-rating') || 'strong' } catch { return 'strong' } } })
  hustle.reset()
  let hustleCaption = '', hustleCaptionUntil = 0, scrapedAt = -9, roadAhead = null, roadAt = -9
  function hustled(news) {
    // Tricks fill the slow-motion meter.
    if (news?.length) slowmo.feed(news)
    for (const n of news ?? []) {
      if (n.type === 'add') { hustleCaption = n.caption ?? ''; hustleCaptionUntil = clock + 1.8 }
      else if (n.type === 'mult') stage.event('hustle-mult', { mult: n.mult })
      else if (n.type === 'bank') {
        stage.event('hustle-bank')
        hustleOnly('hustle-bank', { total: n.total })
        if (styling()) { hustlePush.onBank(0); features.run('race', { type: 'style', points: n.total }, job); continue }
        // Mushrooms: stunts pay more while it lasts (trip.js hustle).
        const baseWon = round(n.cash * (nightOut?.feel.hustle ?? 1))
        const oc = hustlePush.onBank(baseWon, { early: earlyBankPending })
        earlyBankPending = false
        const cashWon = tuned('pay', oc.total, { kind: 'hustle' })
        const ocTag = oc.stacksUsed > 0 ? (oc.early ? `  ·  Safe Early ×${oc.stacksUsed}` : `  ·  Overclock ×${oc.stacksUsed}`) : ''
        pay(cashWon, 'Hustle banked  ·  ' + n.title + ocTag + (n.best ? '  ·  personal best' : ''))
        if (n.best || cashWon >= 1500 || oc.stacksUsed > 0) {
          showCallout(n.best ? 'NEW HUSTLE RECORD!' : oc.stacksUsed > 0 ? `OVERCLOCK BANKED ×${oc.stacksUsed}` : 'HUSTLE BANKED', `${n.title}  ·  +${money(cashWon)}`, n.best || oc.stacksUsed > 0 ? 'gold' : 'mint', 2.2)
          punch(n.best ? 0.3 : 0.16, 0)
        }
      } else if (n.type === 'wreck' || n.type === 'busted') {
        hustlePush.onLose(n.type); earlyBankPending = false
        stage.event('hustle-wreck')
        if (n.caption) { hustleCaption = n.caption; hustleCaptionUntil = clock + 2.5 }
      } else if (n.type === 'void') {
        hustlePush.onLose('void'); earlyBankPending = false
        if (n.caption) { hustleCaption = n.caption; hustleCaptionUntil = clock + 2.5 }
      }
      else if (n.type === 'honour') { say(n.title + '  ·  ' + n.text, 5, { level: 'story' }); cards.honour(n.title, n.text, 'gold') }
    }
  }
  const HUSTLING = { drift: 'DRIFTING…', oncoming: 'WRONG SIDE…', speed: 'FLAT OUT…', air: 'AIR…', 'big-air': 'BIG AIR…' }
  // The Daily Gogga (banter.js frontPage, drawn by frontpage.js): the tabloid's take on the run, after a bust
  // and on leaving free roam. Its photo is the next rendered frame (snap), or a drawn one if none comes.
  let snap = null, gogga = null
  function headlines(done = () => {}) {
    const st = hustle.stats
    if (gogga || (!st.busted && st.metres < 300 && !st.peakStars)) return done()
    let shown = false
    const show = (photo) => {
      if (shown) return
      if (!running) return done()
      shown = true
      snap = null
      const page = frontPage(st, { car: FLEET[build.vehicle]?.name ?? 'car', place: $('suburb')?.textContent || 'Jozi' })
      // The world holds still while the paper is read.
      paused = true
      gogga = showFrontPage(root, page, { photo, onClose: () => { gogga = null; paused = !$('panel').hidden; done() } })
    }
    snap = show
    schedule(() => show(null), 400)
  }
  // Free will (freewill.js, F8): dares he sets himself, any place against the clock, and what the street asks.
  const will = createFreeWill(storage ?? undefined, { random })
  let willCar = null, willShown = false, saidUntil = 0
  let willTab = 'free', willLevel = 0, willStake = 0
  function willed(news) {
    for (const n of news) {
      if (n.type === 'won') {
        if (n.repair) { car.damage = max(0, car.damage - n.repair); wear.repair(n.repair) }
        if (n.boost) car.tank = min(1, car.tank + n.boost)
        stage.event('job-won')
        pay(n.cash, (n.first ? 'First time  ·  ' : 'Dare won  ·  ') + n.name)
        hustleOnly('dare-won', { id: n.id })
      } else if (n.type === 'lost') {
        stage.event('job-lost')
        say(n.name + '  ·  ' + n.why + (n.stake ? '  ·  ' + money(n.stake) + ' gone' : ''), 5)
      } else if (n.type === 'level') { say('Free will ' + n.level + '  ·  ' + n.title, 5, { level: 'story' }); cards.honour(n.title, 'Free will ' + n.level, 'mint') }
      else if (n.type === 'path') say(PATHS[n.side].name + '  ·  ' + n.title + '  ·  ' + n.perk, 6, { level: 'story' })
      else if (n.type === 'maxed') pay(n.cash, 'Free will maxed out  ·  you did everything')
    }
  }
  function answerCall(i) {
    const r = will.choose(i, cash())
    if (!r.ok) return r.why && say(r.why, 3)
    hustleOnly('street-call', { side: r.side })
    if (r.cash > 0) { earned += r.cash; earn(r.cash, 'Street call') } else if (r.cash < 0) wallet.spend(-r.cash, 'Street call')
    if (r.repair) { car.damage = max(0, car.damage - r.repair); wear.repair(r.repair) }
    if (r.boost) car.tank = min(1, car.tank + r.boost)
    // What came of it, in the same box: the toast is anybody's.
    $('call').replaceChildren(el('small', '', PATHS[r.side].name), el('p', 'said ' + r.side, r.say + (r.cash ? '  ' + (r.cash > 0 ? '+' : '−') + money(abs(r.cash)) : '')))
    willShown = false
    saidUntil = clock + 5
    if (r.heat) raiseChase(r.heat, r.heat)
    willed(r.news)
  }
  function drawCall() {
    const c = will.call, box = $('call')
    if (saidUntil && (c || clock > saidUntil)) { saidUntil = 0; box.hidden = !c }
    if (!c === !willShown) { if (c) box.lastChild.style.transform = 'scaleX(' + clamp(c.left / 22, 0, 1) + ')'; return }
    willShown = !!c
    box.hidden = !c
    if (!c) return
    box.replaceChildren(el('small', '', c.who), el('p', '', c.text), ...c.options.map((o, i) => {
      const b = button('', () => answerCall(i), o.side)
      b.append(el('kbd', '', i + 1), el('span', '', o.label), el('em', '', o.cost ? money(o.cost) : PATHS[o.side].name))
      return b
    }), el('i'))
  }
  function willFrame(dt) {
    if (!willCar) return
    const quiet = !job && !mission && !dueling() && !bust && !ask && !chase.heat && !will.active && !free.active && !cutting && !wreck && traps.state !== 'stopped' && !zones.state.active && !prompts.asking && !cases.phone?.asking
    willed(will.frame(dt, willCar, { busy: !quiet }))
    willCar = null
    drawCall()
  }
  // Just because (impulse.js): he stops, gets out and does something for no reason. F8, or . for whatever pays best.
  const free = createImpulse(storage ?? undefined, { random }), leaning = new Set()
  let sbu = null, freeAt = 0, freeUntil = 0, freeKey = ''
  const freeBusy = () => !!(job || mission || bust || cutting || wreck || travelling || will.active || chase.heat > 0 || traps.state === 'stopped' || zones.state.active)
  const joinable = () => moments.live.find((m) => m.def.free && hypot(m.x - car.x, m.z - car.z) < 20)
  function startFree(id = null) {
    if (free.active) return
    if (freeBusy()) return say('Not now. Finish what you are busy with', 3)
    const them = joinable()
    id ??= them?.def.free ?? free.any()
    const r = free.start(id, { speed: car.speed, duet: them?.def.free === id })
    if (!r.ok) return say(r.why, 3)
    sbu ??= createSbu({ city, walkers, random, look: () => features.get('trade')?.figure })
    if (!sbu.out(ACTS.find((a) => a.id === id), car, them)) { free.quit(); return say('No pavement to stand on here. Try a street with houses or shops', 4) }
    leaning.clear()
    freeAt = clock
    freeUntil = 0
    closePanel()
    drawFree()
  }
  function freeFrame(dt) {
    if (free.active) {
      const gone = clock - freeAt > 1.5 && sbu.gone()
      const end = gone ? free.quit() : free.frame(dt, { lean: (leaning.has('KeyD') || leaning.has('ArrowRight') ? 1 : 0) - (leaning.has('KeyA') || leaning.has('ArrowLeft') ? 1 : 0), speed: car.speed, busy: freeBusy() })
      if (end) endFree(end)
      else drawFree()
    } else if (freeUntil && clock > freeUntil) { freeUntil = 0; $('free').hidden = true; sbu?.away() }
  }
  function endFree(end) {
    const box = $('free')
    freeKey = ''
    if (end.left) { sbu.away(); box.hidden = true; return say('You left before the good part', 3) }
    for (const role of ['other', 'late']) sbu.react(role, end.stars >= 2 ? 5 : end.stars ? 2 : 6)
    sbu.react('sbu', end.stars >= 2 ? 5 : end.stars ? 2 : 7)
    if (end.stars) { cue('photo'); hustleOnly('free-act', { stars: end.stars }); earned += end.cash; earn(end.cash, 'Clip: ' + end.name) }
    const n = (v) => String(v).replace(/(?=(?:[0-9]{3})+$)(?!^)/g, ' ')
    const stars = clamp(end.stars ?? 0, 0, 3)
    box.replaceChildren(el('small', '', 'When I remember I have free will'), el('strong', '', '★'.repeat(stars) + '☆'.repeat(3 - stars) + '  ' + end.name), el('p', '', end.text),
      el('p', 'got', n(end.views) + ' views' + (end.cash ? '  ·  +' + money(end.cash) + '  ·  ' + n(end.followers) + ' followers' : '  ·  it flopped')))
    if (end.rank) box.append(el('p', 'got', 'Now: ' + RANKS[end.rank][1] + '. Clips pay ' + round(RANKS[end.rank][2] * 100) + '% more'))
    freeUntil = clock + 6
  }
  function drawFree() {
    const a = free.active, box = $('free')
    if (!a) return
    // Built once per act or question, then only moved.
    const key = a.id + freeAt + (a.kind === 'talk' ? a.n : '')
    if (freeKey !== key) {
      freeKey = key
      box.hidden = false
      box.replaceChildren(el('small', '', 'Just because'), el('strong', '', a.name), el('p', '', a.kind === 'talk' ? a.mood : a.text))
      if (a.kind === 'talk') a.say.forEach((text, i) => { const b = button('', () => free.press(i)); b.append(el('kbd', '', i + 1), el('span', '', text)); box.append(b) })
      else {
        const bar = el('div', 'bar ' + a.kind)
        bar.append(el('b'), el('i'))
        box.append(bar, el('p', 'keys', a.kind === 'beat' ? 'Space when the line is in the green' : 'Tap A and D to stay in the middle'))
      }
      box.append(el('p', 'score'))
    }
    const bar = box.querySelector('.bar'), score = box.querySelector('.score')
    if (a.kind === 'beat') {
      bar.firstChild.style.left = (a.mark - a.wide / 2) * 100 + '%'
      bar.firstChild.style.width = a.wide * 100 + '%'
      bar.lastChild.style.left = clamp(a.at, 0, 1) * 100 + '%'
      bar.dataset.last = a.last === null || a.at > 0.3 ? '' : a.last ? 'hit' : 'miss'
    } else if (a.kind === 'balance') { bar.lastChild.style.left = 50 + a.x * 50 + '%'; bar.dataset.last = abs(a.x) > 0.6 ? 'miss' : '' }
    const text = a.kind === 'balance' ? max(0, a.of - a.t).toFixed(1) + ' s left' : a.hits + ' good  ·  ' + min(a.n + 1, a.of) + ' of ' + a.of + (a.kind === 'talk' ? '  ·  ' + max(0, Math.ceil(ANSWER - a.t)) + ' s' : '')
    if (score.textContent !== text) score.textContent = text
  }
  // The keys of whatever he is doing; anything else (W to drive off) goes where it always went.
  function freeKeyDown(e) {
    const a = free.active
    if (a?.kind === 'beat' && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); free.press(); return true }
    if (a?.kind === 'balance' && ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { e.preventDefault(); leaning.add(e.code); return true }
    if (a?.kind === 'talk' && /^Digit[123]$/.test(e.code)) { free.press(e.code.slice(-1) - 1); return true }
    if (e.code === 'Period') { startFree(); return true }
    return false
  }
  function startDare(id, place = null) {
    if (job || mission) return say('Finish the job first', 3)
    if (free.active) return
    const r = will.start(id, willLevel, willStake, { cash: cash(), place, from: car, stakes: tuned('stakes', STAKES) })
    if (!r.ok) return say(r.why, 3)
    if (willStake && !wallet.spend(willStake, 'Dare stake')) { will.quit(); return say('You do not have that to put down', 3) }
    if (place) { gpsDest = { ...place }; gpsPlan() }
    closePanel()
    drawCall()
    stage.event('race-go')
    say(will.active.name + '  ·  ' + will.active.text, 4)
  }
  function willPanel() {
    const st = will.state, now = will.active
    const status = el('div', 'rw-status')
    status.append(chip('Free will', st.level + '  ·  ' + st.title), chip('Done', round(st.progress.part * 100) + '%'), chip('Cash', money(cash())))
    const tabs = el('div', 'rw-tabs')
    const tab = (on, text, fn, cls = 'rw-tab') => { const b = button(text, () => { fn(); willPanel() }, on ? cls + ' active' : cls); b.setAttribute('aria-pressed', String(on)); return b }
    for (const [id, text] of [['free', 'Just because'], ['dares', 'Dares'], ['clock', 'Race the clock'], ['who', 'Who you are']]) tabs.append(tab(willTab === id, text, () => { willTab = id }))
    const body = [status, tabs]
    if (now) {
      const stop = button('', () => { willed(will.quit()); closePanel() }, 'rw-leave')
      stop.append(el('strong', '', 'Give up: ' + now.name), el('small', '', now.text + (now.stake ? '. ' + money(now.stake) + ' is on it, and it is lost.' : '.')))
      body.push(stop)
    }
    if (willTab === 'dares' || willTab === 'clock') {
      const how = el('div', 'rw-sorts'), bet = el('div', 'rw-sorts')
      LEVELS.forEach((name, k) => how.append(tab(willLevel === k, name, () => { willLevel = k }, 'rw-sort')))
      tuned('stakes', STAKES).forEach((n) => bet.append(tab(willStake === n, n ? 'Bet ' + money(n) : 'No bet', () => { willStake = n }, 'rw-sort')))
      body.push(how, bet)
    }
    const row = (title, text, fn) => { const b = button('', fn); b.disabled = !!now; b.append(el('strong', '', title), el('small', '', text)); return b }
    const ticks = (id) => LEVELS.map((_, k) => (st.wins[id][k] ? '★' : '☆')).join('')
    if (willTab === 'free') {
      const f = free.state, them = joinable()
      body.push(el('p', '', 'Stop by a pavement, get out and do something for no reason. Something different every time pays more. On the road, the full stop key picks one for you.'))
      body.push(el('p', '', f.title + '  ·  ' + f.followers + ' followers' + (f.bonus ? '  ·  clips pay ' + round(f.bonus * 100) + '% more' : '') + (f.next ? '  ·  next at ' + f.next : '')))
      for (const a of [...ACTS].sort((x, y) => (y.id === them?.def.free) - (x.id === them?.def.free)))
        body.push(row((a.id === them?.def.free ? 'Join in: ' : '') + a.name + '  ' + '★'.repeat(f.best[a.id]) + '☆'.repeat(3 - f.best[a.id]), a.text + ' ' + { beat: 'Keep the beat.', balance: 'Keep your balance.', talk: 'Read the person.' }[a.kind] + (free.worth(a.id) < 1 ? ' They have seen this one.' : ''), () => startFree(a.id)))
    } else if (willTab === 'dares') {
      for (const d of DARES) body.push(row(d.name + '  ' + ticks(d.id), d.text(willLevel) + ', in ' + clockOfSeconds(d.time[willLevel]) + '. Win ' + money(will.prize(d.id, willLevel, willStake)) + '.', () => startDare(d.id)))
      body.push(row('Surprise me', 'Any dare, at this level and this bet.', () => startDare(DARES[floor(random() * DARES.length)].id)))
    } else if (willTab === 'clock') {
      const to = (p, note = '') => {
        const m = hypot(p.x - car.x, p.z - car.z)
        return row(p.name, note + (m / 1000).toFixed(1) + ' km off, ' + clockOfSeconds(clockFor(m, willLevel)) + '. Win ' + money(will.prize('clock', willLevel, willStake, m)) + '.', () => startDare('clock', p))
      }
      body.push(el('p', '', CLOCK.name + '  ' + ticks('clock') + '  ·  For anywhere else, set the sat-nav on the map (Tab) and come back here.'))
      if (gpsDest) body.push(to({ name: gpsDest.name, x: gpsDest.x, z: gpsDest.z }, 'Your sat-nav. '))
      const near = manifest.places.map((p) => ({ name: p[0], x: p[2], z: -p[3], m: hypot(p[2] - car.x, -p[3] - car.z) })).filter((p) => p.name && p.m > 1200 && p.m < 26000).sort((a, b) => a.m - b.m)
      // Near ones, and a few further out.
      for (const k of [0, 1, 2, 4, 8, 14, 24, 40]) if (near[k]) body.push(to(near[k]))
    } else {
      for (const p of st.paths) {
        const card = el('div', 'rw-will ' + p.id)
        card.append(el('strong', '', p.name + (p.title ? '  ·  ' + p.title : '')), el('small', '', (p.perk || 'No title yet') + '. ' + p.count + (p.next ? ' of ' + p.next + ' answers' : ' answers')))
        const bar = el('i')
        const share = p.next ? min(1, p.count / p.next) : p.count > 0 ? 1 : 0
        bar.style.transform = 'scaleX(' + share + ')'
        card.append(bar)
        body.push(card)
      }
      body.push(el('p', '', 'Drive around and the street asks things of you. 1, 2 and 3 answer; driving on is an answer too. Some people come back.'))
      body.push(el('p', '', st.progress.list.map((x) => x.name + ' ' + x.done + '/' + x.of).join('  ·  ') + '.  Everything done pays ' + money(250000) + '.'))
    }
    body.push(button('Back', closePanel, 'rw-main'))
    panel('Free will', body)
  }
  const clockOfSeconds = (s) => floor(s / 60) + ':' + String(floor(s % 60)).padStart(2, '0')
  function hustleOnly(kind, detail) {
    if (kind === 'overtake') carLights.notePass(clock)
    willed(will.event(kind, detail))
    let off = true
    try { off = racing() && !styling(); hustle.pays = !styling() } catch {}
    if (!off) hustled(hustle.event(kind, detail))
    deeds.add(kind)
    features.run('heard', kind, detail)
  }
  function cue(name, detail) {
    stage.event(name, detail)
    const d = name === 'star' ? { stars: detail?.level ?? floor(chase.heat) } : name === 'escaped' || name === 'busted' ? { peak: max(peak, hotPeak) } : detail
    hustleOnly(name === 'star' ? 'stars' : name, d)
  }
  // Every rand in and out of the wallet, whoever moves it, goes through onmove (career.js) into the book. from:
  // what it is (money.js SOURCES and COSTS), for a label that does not say so itself.
  let moneyFrom = null, runIn = 0, runOut = 0
  wallet.onmove = (amount, label) => {
    book.note(amount, label, moneyFrom)
    if (amount > 0) runIn += amount
    else runOut -= amount
    features.run('moved', amount, label)
  }
  const pay = (amount, label, from = null) => {
    if (!(amount > 0)) return
    earned += amount
    moneyFrom = from
    try {
      earn(amount, label)
    } catch {}
    moneyFrom = null
    toasts.paid(taal(label), amount)
  }
  // Paying for something: false, and nothing taken, when there is not enough.
  const charge = (amount, label, from = null) => {
    moneyFrom = from
    const ok = wallet.spend(amount, label)
    moneyFrom = null
    return ok
  }
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 120, 18, 1, true), new THREE.MeshBasicMaterial({ color: 0xffce38, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }))
  beacon.visible = false
  scene.add(beacon)
  const targetMesh = { mesh: null }

  // ---- freeway races ------------------------------------------------------------------------------
  // Rival crews (rivals.js) race the routes in n1.json and n14.json (tools/n1_research.py): about a
  // kilometre and a quarter between gates along one carriageway, in whatever traffic there is.
  // Every leg is laid out before the start (freeway.js plan), the player is trailered to the grid,
  // and the rivals drive the same line: with the player's handling model when near, gliding along
  // the line at the speed they would hold when out of sight.
  const FREEWAY_RIVALS = 5
  let raceRoutes = null
  async function freewayRoutes() {
    if (raceRoutes) return raceRoutes
    const read = (f) => fetch(new URL('./map/' + f + '?v=' + manifest.stamp, import.meta.url)).then((r) => (r.status === 200 ? r.json() : null)).catch(() => null)
    const files = await Promise.all([read('n1.json'), read('n14.json')])
    raceRoutes = files.flatMap((d, k) => (d?.routes ?? []).filter((r) => r.gates?.length > 1).map((r) => ({ ...r, road: k ? 'N14' : 'N1' })))
    return raceRoutes
  }
  // Drift strips and flat-out strips (zones.js): each is free to drive any time, from its start gate.
  function stripBoard() {
    if (job || mission) return jobBoard()
    const rows = zones.list.map((z, n) => {
      const b = button('', () => toStrip(z))
      if (n < 9) b.dataset.key = String(n + 1)
      const unit = z.kind === 'drift' ? ' points' : ' km/h'
      b.append(el('strong', '', `${n < 9 ? n + 1 + '  ' : ''}${stripName(z.name)}   ·   ${STRIP[z.kind]}   ${'★'.repeat(z.stars)}${'☆'.repeat(3 - z.stars)}`),
        el('small', '', `${z.area ? z.area + '. ' : ''}${(z.metres / 1000).toFixed(1)} km. Stars at ${z.par.join(', ')}${unit}. Best: ${z.best === null ? 'none yet' : round(z.best) + unit}.`))
      return b
    })
    panel('Drift and flat-out strips', [...rows, el('p', '', 'Drive through a strip\'s start gate the right way and the run begins: drift points on a drift strip, average speed on a flat-out strip. Leave the road or turn back and it is off. Stars pay once each, a new best pays again. You are taken to the start.'), button('Back', () => jobBoard(), 'rw-main')])
    $('panel').dataset.board = 'strips'
  }
  async function toStrip(z) {
    if (job || mission || travelling || staying()) return
    travelling = true
    panel('Travelling to ' + stripName(z.name), [travelStrip()])
    const fx = sin(z.heading), fz = -cos(z.heading), prev = { x: car.x, z: car.z }
    const ok = await arrive(z.x - fx * 45, z.z - fz * 45, (z.heading * 180) / PI)
    if (!ok) await arrive(prev.x, prev.z)
    travelling = false
    if (!running) return
    closePanel()
    say(ok ? `${STRIP[z.kind]}: ${stripName(z.name)}. The gate is just ahead` : 'No street there. Back where you were', 4)
  }
  // The boards of the courses, the panel before a start and all that comes after a race are raceday.js's.
  const sprintBoard = () => features.get('races')?.board('town'), freewayBoard = () => features.get('races')?.board('freeway')
  const beforeRace = (route, how) => features.get('races')?.open(route, how) ?? freewayRace(route, how)
  const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th')
  const seedOf = (text) => { let h = 2166136261; for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0 }
  // A race against rival crews from gate to gate: on a freeway (n1.json, n14.json) or, with city, one of
  // the town-street courses in sprints.js (heat: the police are told at GO, and the purse is half again).
  // Ministers race too, once it is dark (ministers.js): one of the town courses, for the board's biggest purse.
  function ministerRace() {
    if (!ministersOut(hours)) { closePanel(); return say('Ministers only race after dark, from 20:00 to 05:00. T moves the clock on', 5) }
    const courses = sprints.filter((r) => r.track == null), r = courses[floor(random() * courses.length)]
    return beforeRace({ ...r, name: 'Midnight ministers  ·  ' + r.name, purse: MINISTER_PURSE, fee: MINISTER_FEE }, { city: true, ministers: true })
  }
  // How hard the crews are, for a street name (0.15 for nobody, 1 at the top). tough moves it for one race:
  // { pace, corner } added to theirs, errors times as many mistakes.
  const raceLevel = () => clamp(fame.level / 5, 0.15, 1)
  // Who is on the grid: the racers, each in its place, and what can go wrong with them. They are people of the
  // Street Ladder (ladder.js); field: a list of rivals (rivals.js, ladder.rival()) to race instead of them; seed: which of the possible fields. Somebody else every time
  // unless it is given: job.seed, for the same race again.
  let raceRuns = 0
  function raceField(route, { line, slots, rivals, town, ministers, level, tough = {}, field = null, seed = null }) {
    seed ??= seedOf([route.id, calendar.day, floor(played), ++raceRuns].join(' '))
    const list = field ?? (ministers ? ministerField(rivals, floor(random() * 1e6), { level }) : features.get('ladder')?.field(rivals, { seed, town }) ?? rivalField(rivals, seed, { level, town }))
    const racers = lineUp(list, { line, slots, town, level, tough, tune: (b) => street(spec(b)), random })
    if (ministers) for (const r of racers) r.skill = 0.2 // fast cars, bad drivers
    // Rivals who err, crash and can be put out of the race (dev-tools' racewrecks.js). Ministers drive worse
    // than any crew.
    const wrecks = createRaceWrecks({ level: ministers ? 0.2 : level, town, rate: (ministers ? 1.6 : 1) * (tough.errors ?? 1) })
    return { racers, wrecks, seed, flow: FLOW[town ? 'town' : 'freeway'] }
  }
  // What a course asks and pays (racepay.js), with what the features make of the start fee of a solo course.
  const purseOf = (route) => { const p = basePurse(route); return route.track != null ? { ...p, fee: tuned('fee', p.fee) } : p }
  // The way from gate to gate and the line it makes, planned once for each course: the panel before the start draws
  // it, the race drives it, and racing it again does not plan it again.
  const laidRaces = new Map()
  async function layRace(route, town = false) {
    const id = route.id + town + route.gates.join(' ')
    if (laidRaces.has(id)) return laidRaces.get(id)
    const gates = route.gates.map(([lat, lon], i) => [i === route.gates.length - 1 ? 'Finish' : 'Gate ' + i, ...proj.world(lat, lon)])
    const legs = await planRace(gates, readStreets, town ? { roads: SPRINT_ROADS, reach: SPRINT_REACH } : undefined).catch(() => null)
    if (!legs) return null
    const laid = { legs, line: raceLine(legs) }
    laidRaces.set(id, laid)
    if (laidRaces.size > 20) laidRaces.delete(laidRaces.keys().next().value)
    return laid
  }
  // extra: what a race may bring of its own: tough, field, seed and level (raceField), rivals (how many), and more for
  // the job itself: terms (racepay.js raceTerms, what it pays), pay (a purse of its own, without terms), text, rows.
  async function freewayRace(route, { city: town = false, heat = false, ministers = false, more = null, ...extra } = {}) {
    if (job || mission || travelling || setting) return
    // The stars a race with police heat brought are the race's own: it may be run again with them.
    if (staying(true)) return
    setting = true
    panel(route.name, [el('p', '', 'Setting out the gates…')])
    const laid = await layRace(route, town)
    setting = false
    if (!running || job || mission || travelling) return
    if (!laid) { closePanel(); return say('That race could not be laid out on this map.', 5) }
    const { legs, line } = laid, usual = town ? SPRINT_RIVALS : FREEWAY_RIVALS, RIVALS = extra.field?.length ?? extra.rivals ?? usual
    // Enough rows of the carriageway's lanes for the usual field, 11 m apart, behind the start: a run alone starts
    // from the same spot, so its time can be held against a race. The 12 m take one car more, for a cup in town.
    const probe = lineAt(line, 0), lanesThere = max(1, min(4, city.nearestRoad(probe.x, probe.z, 25)?.e.lanes ?? 2))
    const S0 = 12 + Math.ceil((max(RIVALS - 1, usual) + 1) / lanesThere) * 11, start = lineAt(line, S0)
    travelling = true
    panel(route.name, [el('p', '', 'Trailering you to the start…')])
    const ok = await arrive(start.x, start.z, (start.h * 180) / PI)
    travelling = false
    if (!running || job || mission) return
    closePanel()
    if (!ok) return say('The start cannot be reached at the moment.', 4)
    // The grid: three rows of the carriageway's lanes, 11 m apart. The player starts in the second
    // lane from the left of the front row (the only lane, on a narrow road).
    const at0 = city.nearestRoad(car.x, car.z, 25), centres = laneCentres(at0?.e, !at0 || !!(at0.e.flags & F.oneway))
    const slots = []
    for (let row = 0; slots.length < RIVALS + 1; row++) for (const o of centres) slots.push([S0 - row * 11, o])
    const [ms, mo] = slots.splice(min(1, centres.length - 1), 1)[0], me = lineAt(line, ms, mo)
    Object.assign(car, { x: me.x, z: me.z, h: me.h, vx: 0, vz: 0, w: 0, speed: 0 })
    car.y = city.roadAlong(me.x, me.z, me.h, 12)?.y ?? car.y
    const { racers, wrecks, seed, flow } = raceField(route, { line, slots, rivals: RIVALS, town, ministers, level: raceLevel(), ...extra })
    clearUnrestStops()
    const terms = more?.terms ?? raceTerms({ ...(more?.pay != null ? { purse: more.pay, fee: more.fee ?? 0 } : purseOf(route)), heat })
    const crews = RIVALS === 1 ? 'One rival' : RIVALS + ' rival crews'
    begin({ id: town ? 'sprint-' + route.id : 'freeway', name: route.name, kind: 'run', race: true }, {
      stops: legs.map((l) => l.stop), legs, line, racers, route, course: route, ps: ms, par: route.par, limit: route.par * 2.5, grid: true, time: -3.5,
      sprint: town || heat ? { track: route.track ?? null, heat: !!heat, told: false } : null,
      wrecks, seed, flow, town, slowmo: extra.tough?.slowmo ?? 0,
      ministers,
      terms,
      pay: racePay(terms, 1, { field: RIVALS + 1 }).total,
      text: ministers
        ? `${route.text} ${RIVALS} ministers in their official cars, blue lights off. KSS has orders to look the other way. First across the line takes the purse.`
        : `${town ? route.text : `${route.road} ${route.direction}bound, ${route.from} to ${route.to}.`} ${crews}, traffic as it comes${heat ? ', and ' + KSS + ' is told at the start' : ''}. First across the line takes the purse.`,
      ...more,
    })
    say(`${route.name}  ·  ${(line.len / 1000).toFixed(1)} km${RIVALS ? '  ·  ' + (RIVALS === 1 ? 'one rival' : RIVALS + ' rivals') : ''}${heat ? '  ·  with heat' : ''}`, 4)
  }
  // Two cars rubbing: pushed apart, and the faster one's closing speed shared between them.
  // Two racing cars touch as boxes (impacts.js): side by side and slow to close they rub
  // (closecalls.js scrape), anything else is a crash that dents and damages both. Returns the
  // closing speed of a crash, 0 for a scrape or no touch.
  // soft: the share of his own damage the player is spared, by a car that is there to be rammed (actors.js).
  function rub(a, b, dt = 1 / 60, soft = 0) {
    if (abs(a.x - b.x) > 7 || abs(a.z - b.z) > 7 || abs((a.y || 0) - (b.y || 0)) > 2.5) return 0
    const touch = overlap(a, b)
    if (!touch) return 0
    const armour = a === car ? max(soft, (s.armour ?? 0) >= 0.5 ? 1 : s.armour ?? 0) : 0
    const sc = scrape(a, b, touch)
    if (sc) {
      const k = min(1, RUB * dt), keep = sc.keep ** k, h = sc.harm * k * (1 - armour)
      a.x += sc.push[0]; a.z += sc.push[1]; a.vx *= keep; a.vz *= keep
      if (h > 0) { a.damage = min(1, a.damage + h); dent(a, sc.side, h, 0) }
      if (a === car) scuffed({ side: sc.side, harm: h })
      return 0
    }
    const r = collide(a, b)
    if (!r) return 0
    const harm = impact(a, r.a, { armour })
    impact(b, r.b)
    if (a === car) crashed(r.a, harm)
    return r.rel
  }
  // Everybody else drives by the same rules, but not by the player's own settings: his assist, drift mode and
  // steering sensitivity are his.
  const envOthers = {}
  const fair = (dt = env.dt) => Object.assign(envOthers, env, { assist: 1, drift: false, steerRate: 1, dt })
  // A car that dropped a wheel into a pothole or ran over the works signs slows and is thrown about as the player's is.
  function roadHurts(c, shape) {
    const hole = extras.jolt(c, shape)
    if (hole) {
      const k = min(1.6, hole.depth / 0.12), hard = k * min(1, c.speed / 18)
      c.vx *= 1 - 0.035 * hard; c.vz *= 1 - 0.035 * hard
      c.w += hole.side * (hole.front ? 0.5 : 0.2) * hard
      c.damage = min(1, c.damage + (0.004 * k * max(0, c.speed - 12)) / 20)
    }
    if (c.speed < 4) return
    const fx = c.vx / c.speed, fz = c.vz / c.speed
    for (const h of extras.strike(c.x + fx * 2.2, c.z + fz * 2.2, 1.7, c.y)) { c.vx *= 1 - 0.06 * h.weight; c.vz *= 1 - 0.06 * h.weight }
  }
  // The rivals on the road (racefield.js): who is near enough to be a real car, who meets whom, what there is to tell.
  const racefield = createRacefield({
    car, city, traffic, bodies, makeCar, drive, fair, rub, roadHurts, ground, random,
    built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, grip: () => env.grip ?? 1, props: (c) => props(c, false), cars: () => actors.list,
    touched(k, speed) { calls.touched(1000 + k); if (speed > 2.5) bump(speed) },
  })
  function raceStep(dt) {
    const list = job.racers, wrecks = job.wrecks
    // The race marshal and the rivals call the race (soundstage race-* and rival-* lines): the grid, the
    // go, a rival's opening shot, the last stretch, and who has just passed whom.
    const said = (job.said ??= { pass: 0 })
    if (!said.ready) { said.ready = true; cue('race-ready') }
    if (job.time < 0) return
    wrecks?.tick(dt)
    if (!said.go) { said.go = true; cue('race-go') }
    if (!said.start && job.time > 2.5) { said.start = true; cue('race-start') }
    job.ps = locate(job.line, car.x, car.z, job.ps).s
    for (const n of racefield.step(job, dt)) {
      if (n.type === 'out' && n.by === 'player') stage.event('takedown')
      features.run('race', n, job)
    }
    const was = job.place
    job.place = 1 + list.filter((r) => !wrecks?.out(r) && (r.done || r.s > job.ps)).length
    if (was && job.place !== was && job.time > 6 && job.time > said.pass) {
      said.pass = job.time + 8
      cue(job.place > was ? 'rival-ahead' : 'rival-beaten')
    }
    if (!said.final && job.ps > job.line.len * 0.85) { said.final = true; cue('race-final') }
  }
  // car.speed has no sign. For the wheels it needs one, and a car backing up is not braking (the same pedal).
  const backing = (c) => c.speed > 0.3 && c.vx * sin(c.h) - c.vz * cos(c.h) < -0.3
  const racerMeshes = new Map()
  function drawRacers(dt, night) {
    const list = job?.racers ?? []
    for (const r of list) {
      let m = racerMeshes.get(r)
      const c = r.car, p = c ?? lineAt(r.line, r.s, r.off)
      // A wreck left behind out of range has no car any more: it is not drawn back on the line.
      if (hypot(p.x - car.x, p.z - car.z) > 1500 || r.done || (!c && job?.wrecks?.out(r))) { if (m) m.visible = false; continue }
      if (!m) { m = buildCar(r.rival.build, { detail: low ? 1 : 2 }); scene.add(m); racerMeshes.set(r, m) }
      r.lean ??= { pitch: 0, roll: 0 }
      m.visible = true
      const live = c && !Number.isNaN(c.y)
      if (live) tilt(c, bodies[r.rival.body] ?? body, r.lean, dt || 0.016)
      m.position.set(p.x, (live ? c.y : r.y ?? ground(p.x, p.z)) + 0.07, p.z)
      m.rotation.set(live ? r.lean.pitch : 0, -(c ? c.h : p.h), live ? r.lean.roll : 0, 'YXZ')
      // A rival put out of the race: hazards on, and smoke from the bonnet once it is badly hurt.
      const wrecked = job?.wrecks?.state(r)
      const back = !!c && backing(c)
      m.userData.update?.({ speed: back ? -c.speed : c?.speed ?? r.v, steer: c?.steer ?? 0, brake: !!c?.brake && !back, boost: !!c?.fire, drift: !!c && drifting(c), lights: night > 0.3, time: clock, dt, hazard: !!wrecked?.out })
      if (c) dentsTo(m, c)
      if (wrecked && (wrecked.smoke > 0) !== !!r.smoking) { r.smoking = wrecked.smoke > 0; m.userData.wear?.(r.smoking ? { smoke: wrecked.smoke } : {}, {}) }
    }
    for (const [r, m] of racerMeshes) if (!list.includes(r)) { scene.remove(m); m.userData.dispose?.(); racerMeshes.delete(r) }
  }

  // ---- jobs and story missions ----------------------------------------------------------------
  function place(distance) {
    const all = manifest.places.concat(manifest.pois.filter((p) => p[1] === 'rank' || p[1] === 'station' || p[1] === 'mall'))
    let best = null
    for (const p of all) {
      const d = hypot(p[2] - car.x, -p[3] - car.z)
      if (d > distance * 0.6 && d < distance * 1.6 && (!best || abs(d - distance) < abs(best.d - distance))) best = { name: p[0], kind: p[1], x: p[2], z: -p[3], d }
    }
    // As people say it, not as the map has it ('Taxi Rank ER011').
    if (best) best.name = spoken(best.name, best.kind, suburbAt(best.x, best.z)?.[0]) ?? best.name
    return best
  }
  // The mapped place nearest to a point (manifest.places: [name, kind, x, y]), within reach metres.
  function suburbAt(x, z, reach = 4e3) {
    let best = null, near = reach
    for (const p of manifest.places) {
      const d = hypot(p[2] - x, -p[3] - z)
      if (d < near) { near = d; best = p }
    }
    return best
  }
  async function routeToStop(again = false) {
    const current = job, i = current.step
    // A freeway race routed every leg before the start.
    if (current.legs?.[i]) { current.route = current.legs[i]; current.routing = false; return }
    const old = again ? current.route : null
    current.route = null
    current.routing = true
    const leg = await planLeg({x: car.x, z: car.z}, current.stops[i], readStreets).catch(() => null)
    if (!running || current !== job || i !== current.step) return
    current.routing = false
    if (!leg) {
      // No new way from here: the one already planned still leads there.
      if (old) { current.route = old; return }
      // Keep the story playable in areas where the street graph is incomplete.
      if (current.story) return say('No route found. Follow the gold beacon.', 4)
      // A network run whose drop the street graph cannot reach goes to its next drop instead.
      const next = current.drops?.shift()
      if (next && i === current.stops.length - 1) {
        current.stops[i] = [next.label, next.x, next.z]
        say(`Change of plan: take it to the ${next.label}`, 4)
        return routeToStop()
      }
      return end(false, 'No connected route here. Try another job or location.')
    }
    current.route = leg
    current.stops[i] = leg.stop
    if (!current.story && !current.race && !again) current.limit = max(current.limit, 30 + leg.metres / current.pace)
  }
  // Street sprint: gates about 400 m apart at the corners of a block, the last one back here.
  // Every leg is routed before the start, so the par time is known and the lap is possible.
  let setting = false
  async function sprint(def) {
    if (setting) return
    const fx = sin(car.h), fz = -cos(car.h), side = random() < 0.5 ? 1 : -1, rx = cos(car.h) * side, rz = sin(car.h) * side
    const gates = []
    for (const [f, r] of [[430, 0], [430, 390], [0, 390], [0, 0]]) {
      const at = city.nearestRoad(car.x + fx * f + rx * r, car.z + fz * f + rz * r, 170, (e) => e.kind >= 2 && e.kind < 8 && !(e.flags & (F.tunnel | F.link)))
      if (!at || gates.some((g) => hypot(g[1] - at.x, g[2] - at.z) < 150)) { closePanel(); return say('No room for a sprint here. Try a part of town with a street grid.', 5) }
      gates.push([gates.length === 3 ? 'Finish' : 'Gate ' + (gates.length + 1), at.x, at.z])
    }
    closePanel()
    say('Setting out the gates…', 30)
    setting = true
    let from = { x: car.x, z: car.z }, metres = 0, first = null
    try {
      for (let i = 0; i < gates.length; i++) {
        const leg = await planLeg(from, gates[i], readStreets).catch(() => null)
        if (!leg) { metres = 0; break }
        if (!i) first = leg
        gates[i] = leg.stop
        metres += leg.metres
        from = { x: leg.stop[1], z: leg.stop[2] }
      }
    } finally { setting = false }
    if (!running || job || mission || travelling) return
    if (!metres || metres > 4200) return say('No connected lap here. Try another part of town.', 5)
    // Par is a clean lap at about 58 km/h with a few seconds for each corner gate.
    const par = metres / def.pace + 3 * gates.length
    begin(def, { stops: gates, par, limit: par * 2.2, pay: round((600 + metres * 0.9) / 10) * 10, metres, text: def.text })
    say(`Street sprint  ·  ${(metres / 1000).toFixed(1)} km  ·  par ${clockText(par)}  ·  go`, 6)
  }
  function begin(def, extra = {}) {
    job = { time: 0, step: 0, ...def, ...extra }
    gridLaunch.reset(); gridState = null
    nitroFlow.reset(); nitroCharging = false; nitroExitMult = 1; nitroExitTop = 0
    // A crew pays its own people more: the rate at the rank held when the job is taken.
    job.path = crime.pathOf(job.id)
    if (job.path && job.pay) job.pay = crime.pay(job.path, job.pay)
    if (job.stops) routeToStop()
    // raise() stops at five stars unless told otherwise: a job that starts at seven or eight says so.
    if (job.heat) chase.raise(job.heat, max(5, job.heat))
    // A job takes over from a network's people: they drop back.
    if (netSquad) { hunters.clear(); netSquad = null }
    // A jammer or smoke let off before the job must not blunt a squad that had not come yet.
    if (job.hunt) { hunters.jammed = hunters.blind = 0; hunters.raise(job.hunt) }
    // The people on the phone and in the seats (missionbeats.js): they talk through the job and answer what happens.
    job.beats = job.story ? drives[mission] ?? null : jobBeats(job, random)
    job.talk = job.beats ? createDirector(job.beats, { ok: allowed, step: job.step, delay: job.story ? 3 : 6 }) : null
    if (job.talk) {
      talkView ??= createView(root, { goal: hud.goal, colours: talkColours })
      const c = job.beats.open?.[0]?.[0]
      if (job.beats.colour && c) talkColours[c] = job.beats.colour
      talkView.say(null)
      talkView.task(null)
      talkView.bonus(null)
    }
    // A story drive names its chapter (saga.js chapterOf), so the soundstage says the chapter's intro line.
    cue('job-start', { id: job.id, mission: job.story ? mission : undefined })
    setHidden('goalHidden', hud.goal, false)
    setText('goalTitle', hud.goalTitle, job.title ?? job.name)
    hudMemo.goalText = hudMemo.goalMeta = null
    goalCard({ pay: job.story ? '' : job.racers || job.race ? (job.pay ? 'Purse ' + money(job.pay) : '') : job.pay ? money(job.pay) : '' })
    music?.track?.(job.kind === 'dash' ? 0 : job.heat || job.kind === 'stop' ? 2 : 1)
    features.run('began', job)
  }
  // One frame of the talk during a job, and of its side goal. Voiced lines go first: this waits for them.
  let talkView = null
  const talkColours = Object.fromEntries(Object.entries(SAGA_CAST).map(([k, c]) => [k, c.colour]))
  const runNow = () => ({ damage: car.damage, time: job.time, limit: job.limit, knocks: job.talk?.knocks ?? 0 })
  function talkFrame(dt) {
    if (!job?.talk) return
    const quiet = (stage.busy ?? 0) <= 0 && !bust
    let near = Infinity
    if (job.hunt) for (const u of hunters.units) near = min(near, hypot(u.car.x - car.x, u.car.z - car.z))
    const parts = job.stops?.length ?? 1
    const line = job.talk.frame(dt, {
      time: job.time, step: job.step, progress: job.progress, leg: job.stops ? clamp((job.progress ?? 0) * parts - job.step, 0, 1) : 0,
      left: job.limit - job.time, damage: car.damage, heat: floor(chase.heat), seen: chase.heat > 0 && !!chase.seen, near, quiet,
    })
    if (line !== undefined) talkView.say(line)
    talkView.hush(job.talk.held)
    if (job.story && job.beats.bonus) talkView.bonus(job.beats.bonus, kept(job.beats.bonus, runNow()))
  }
  // The end of the talk: the last word, and for a story drive what the result card shows (story.js).
  function talkOver(won, why) {
    if (!job.talk) return
    const b = job.beats, gone = why === 'Job abandoned'
    const line = gone ? null : job.story ? (won ? null : b.fail?.[reason(why)] ?? b.fail?.time ?? null) : (won ? b.won : b.lost) ?? null
    if (job.story) {
      fileRun({ mission, won, line, bonus: won && b.bonus ? { label: b.bonus.label, pay: b.bonus.pay, kept: kept(b.bonus, runNow()) } : null })
      if (won) mark(null)
    }
    talkView.task(null)
    talkView.bonus(null)
    talkView.hush(false)
    talkView.say(line)
    if (line) schedule(() => { if (!job) talkView.say(null) }, 4500)
  }
  // What a finished job does to the player's name with the crews: a job for a crew counts
  // towards its ranks, and a rank pays a bonus once, hands over cars and opens garage parts.
  function standing(done) {
    try {
      if (AGAINST[done.id]) crime.cross(AGAINST[done.id], 1)
      if (!done.path) return
      const r = crime.done(done.path, done.id)
      if (!r) return
      const got = crime.settle(wallet)
      if (r.promoted) {
        earned += got.bonus
        cue('rep-up')
        const sn = fame.note('promoted')
        const lines = [`${r.crew}  ·  ${r.title}`]
        if (sn) { stage.rep = sn.level; if (sn.up) lines.push('Street name: ' + sn.title) }
        if (got.bonus) lines.push('Bonus  +' + money(got.bonus))
        for (const i of r.cars) lines.push((FLEET[i]?.name ?? 'A car') + ' is in your garage')
        if (r.parts.length) lines.push('New in the garage')
        if (r.offers.length) lines.push('New work on the job board')
        say(lines.join('   ·   '), 8, { level: 'story' })
        cards.honour(r.title, r.crew)
        flash = max(flash, 0.5)
      } else say(`${CLOSING[done.path]}  +${money(done.pay)}${r.next ? `   ·   ${r.next.need} more for ${r.next.title}` : ''}`, 6)
      // The crew's scene: meeting them after the first job for them, then each promotion.
      crewScene(r.jobs === 1 ? sceneFor('crime-first', { path: r.path }) : r.promoted ? sceneFor('crime-rank', { path: r.path, rank: r.rank }) : null)
    } catch {}
  }
  // A scene (streetscenes.js or saga.js by its id, or one ready to play; a list is played in one go) on its own set,
  // drawn by cutscene.js with its own renderer, or in the street round the car (set 'world') with the game's. It waits
  // for the job's closing line, and only plays in free driving: never in a story drive, a chase, a bust, a panel, photo
  // mode or the paper. The world holds still and draws nothing while it has the screen. Space or a click for the next
  // line, Esc to skip. One after the other when more are asked for. wait: ms before it may start; done(shown).
  const scenesDue = []
  function crewScene(what, { wait = 3000, captain = false, done = null } = {}) {
    if (!what || mission) return false
    const told = { rating: stage.rating, captain }
    const list = [what].flat().map((x) => (typeof x === 'string' ? streetScene(x, told) ?? sceneOf(x, told) : x)).filter(Boolean)
    if (!list.length) return false
    scenesDue.push({ list, wait, done })
    if (!cutting) nextScene()
    return true
  }
  function nextScene() {
    const { list, wait, done } = scenesDue.shift() ?? {}
    if (!list) return
    cutting = 'waiting'
    const calm = () => running && !mission && !job && !bust && chase.heat <= 0 && !photo && !gogga && !travelling && !farewell && $('panel').hidden
    const over = (shown) => { cutting = null; if (running) { done?.(shown); if (!cutting) nextScene() } }
    // Round the car there has to be room for the camera and for whoever comes, and the car has to stand. Somebody who
    // drives on is told in the office.
    const street = list.some((sc) => sc.set === 'world')
    const free = (right, ahead) => !city.inBuilding(car.x + cos(car.h) * right + sin(car.h) * ahead, car.z + sin(car.h) * right - cos(car.h) * ahead)
    const outside = () => ({ renderer, scene, anchor: car, draw: (eye) => look.from(eye, { shade: settings.effects > 1 ? 0.85 : 0, bloom: 0.4, grain: 0.014, vignette: 0.3, night: settings.effects > 0 ? weather?.night ?? 0 : 0, time: clock }) })
    const inside = (sc) => ({ set: 'office', cast: Object.fromEntries(Object.keys(sc.cast ?? {}).map((who) => [who, 'desk-up'])) })
    const start = async (tries, stands = street ? 40 : 0) => {
      if (!running) return
      if (!calm()) { if (tries > 0) schedule(() => start(tries - 1, stands), 4000); else over(false); return }
      if (car.speed > 0.6 && stands > 0) return void schedule(() => start(tries, stands - 1), 500)
      const room = street && car.speed <= 0.6 && !car.air && free(8, 11) && free(-3.2, 1.6)
      paused = true
      keys.clear()
      try {
        const { playCutscene } = await import('./cutscene.js')
        const colours = Object.fromEntries(Object.entries(STREET_CAST).map(([k, c]) => [k, c.colour]))
        for (const sc of list) {
          const world = sc.set === 'world'
          root.classList.toggle('rw-scene', world && room)
          cutting = playCutscene({ ...sc, ...(world && (room ? outside() : inside(sc))), root: document.body, low, colours, onLine: (step) => stage.scene?.(step?.id ?? null) })
          if ((await cutting.done).skipped) break
        }
      } catch (e) { console.error('scene', e) }
      root.classList.remove('rw-scene')
      try { stage.scene?.(null) } catch {}
      if (running) { paused = !$('panel').hidden; keys.clear() }
      over(true)
    }
    schedule(() => start(15), max(wait, (stage.busy ?? 0) * 1000 + 600))
  }
  function end(won, why) {
    if (!job) return
    const was = job, story = job.story
    talkOver(won, why)
    features.run('ending', { job, won, why })
    // What it pays is settled before anything names a sum: load-shedding pays hot work extra, and most of what a
    // motorcade contract pays is notes no bank will take (money.js).
    const bonus = won && !story && blackout && job.heat ? gridNow.bonus : 1
    const total = won && !story ? tuned('pay', round((job.pay ?? 0) * bonus * (1 + (job.style ?? 0) / 100)) || 0, job) : 0
    const { clean, hot } = total ? book.won(job.id, total) : { clean: 0, hot: 0 }
    if (total) { job.pay = total; job.hot = hot }
    if (!story) result(won, job, why)
    if (won && story) say('Route complete')
    else if (won) {
      pay(clean, (job.title ?? job.name) + (bonus > 1 ? ' (Blackout bonus)' : ''), jobSource(job))
      if (hot) say(money(hot) + ' of it is hot money. It buys on the black market, or wash it first: F10, Money', 7, { level: 'story' })
      standing(job); networked(job); if (job.heat) { noted('hot-job', { heat: job.heat }); filed('hot-job', { heat: job.heat }) }
    }
    else say(why ?? 'Job failed', 5)
    if (job.target) job.target.done = true
    // A load leaves the boot when the run ends: delivered, seized in a search, or collected by the supplier.
    if (job.load) nightOut?.inv?.remove(job.load.item, job.load.n)
    if (job.convoy) vip.clear()
    if (job.racers) racefield.clear()
    hunters.clear()
    netSquad = null
    cue(won ? 'job-won' : 'job-lost')
    if (!mission) music?.track?.(chase.heat ? 2 : 1)
    clearStrip()
    gridLaunch.reset(); gridState = null
    job = null
    features.run('ended', { job: was, won, why, paid: total })
    $('route').hidden = true
    setHidden('goalHidden', hud.goal, true)
    hudMemo.goalTitle = hudMemo.goalText = hudMemo.goalMeta = null
    beacon.visible = false
    if (story) {
      completed = won
      // Not before the chapter's closing line has been said: leaving disposes of the soundstage.
      schedule(() => leave(), Math.max(won ? 2600 : 3200, (stage.busy ?? 0) * 1000 + 400))
    }
  }
  // Which line of the money book (money.js) a job's pay goes on.
  const jobSource = (j) => j.from ?? (j.id === 'taxi' ? 'taxi' : j.racers || j.race || j.kind === 'dash' ? 'races' : j.convoy ? 'contracts' : j.load ? 'loads' : j.path || j.network ? 'crews' : 'jobs')
  // This event temporarily closes the road, then returns to normal free driving.
  let dashCar, gate
  function clearStrip() {
    if (!dashCar) return
    scene.remove(dashCar,gate)
    dashCar.userData.dispose()
    gate.geometry.dispose()
    gate.material.dispose()
    gate = dashCar = null
  }
  // Coloured boxes at a place on the road, [width, height, length, x, y, z, colour] each, in one mesh.
  function boxes(parts, p, h) {
    const g = new THREE.Mesh(merged(parts), new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}))
    g.position.set(p.x,ground(p.x,p.z),p.z)
    g.rotation.y = -h
    scene.add(g)
    return g
  }
  // The finish of a strip: two posts and a chequered beam over the road and on it.
  function stripGate(finish, h) {
    const parts = []
    for (const side of [-1,1]) {
      parts.push([.27,5,.28,side*7.4,2.5,0,0xffce38], [.57,.55,.55,side*7.4,.3,0,0x122237])
    }
    for(let i=0;i<32;i++) for(let j=0;j<2;j++) {
      const col = (i+j)%2 ? 0xfff1da : 0x191523
      parts.push([.47,.45,.22,(i-15.5)*.47,4.85+.45*j,0,col])
      parts.push([.47,.016,.47,(i-15.5)*.47,.114,.47*j,col])
    }
    return boxes(parts, finish, h)
  }
  async function grid(def) {
    travelling = true
    panel(def.name, [el('p','','Preparing the starting grid…')])
    const start = dash.position(0,-1.85)
    const ok = await arrive(start.x,start.z)
    if (!running) return
    travelling = false
    closePanel()
    if (!ok) return say('The starting street is unavailable')
    clearUnrestStops()
    Object.assign(car,makeCar(start.x,start.z,start.h))
    // drive() finds the height, but it does not run before GO: without one the countdown was a black screen.
    car.y = city.surface(car.x, car.z, ground(car.x, car.z) + 1).y
    wear.reset(0)
    car.surge = 0; car.hidden = false; car.dents = null
    soak = wreck = speeding = 0
    dashCar = buildCar({...stock, vehicle: 2, paint: 6, glow: 7, wing: 2})
    const finish = dash.position(dash.length)
    gate = stripGate(finish, start.h)
    scene.add(dashCar)
    begin(def, { time:-3, route:{points:[start.x,start.z,finish.x,finish.z]} })
    say('Hold W to launch   •   Hold Shift for boost', 3)
  }
  function timeStrip(dt) {
    const distance = dash.progress(car), t = job.time, racer = dash.rivalAt(t)
    dashCar.position.set(racer.x,ground(racer.x,racer.z)+.07,racer.z)
    dashCar.rotation.y = -racer.h
    dashCar.userData.update({speed:racer.speed,steer:0,lights:weather?.night>.3,time:clock,dt})
    setText('goalText', hud.goalText, t < 0 ? 'Ready  •  ' + Math.ceil(-t) : t < .75 ? 'GO!' :
      distance >= racer.distance ? '1 / 2   •   Leading' : '2 / 2   •   Chase')
    setText('goalMeta', hud.goalMeta, max(0,dash.length-round(distance))+' m  ·  '+max(0,t).toFixed(2)+' s')
    if (distance >= dash.length || t >= job.limit) {
      const finish = distance >= dash.length && dash.insideGate(car)
      const seconds = max(0, t - (finish ? clamp((distance-dash.length)/max(1,car.speed),0,dt) : 0))
      const won = finish && seconds < dash.rivalTime
      // record() gives the best back, new or old: only what was there before tells whether it was beaten.
      const was = dash.record(build.vehicle, undefined, storage ?? undefined), pb = dash.record(build.vehicle, finish ? seconds : null, storage ?? undefined)
      job.dash = { time: finish ? seconds : null, was }
      end(won, 'Dash ended')
      cue(won ? 'race-won' : 'race-lost')
      if (was && pb < was) cue('new-best')
      say(won ? 'Simmonds Dash   +R900' : 'Simmonds Dash finished')
      panel(won ? 'Victory' : finish ? 'Second place' : 'Missed finish', [
        el('p','','Simmonds Dash   /   680 m   •   '+ (won ? '+R900' : 'No prize')),
        el('p','','You   '+(finish ? seconds.toFixed(2)+' s' : 'DNF')+'     •     Rival   '+dash.rivalTime.toFixed(2)+' s'+(pb?'     •     Best   '+pb.toFixed(2)+' s':'')),
        button('Race again',()=>grid(JOBS[4]),'rw-main'),
        button('Back to the streets', closePanel),
        button('Return to garage',()=>leave()),
      ])
    }
  }
  const startJob = (i) => startDef(JOBS[i])
  // What stands between him and one of the three big contracts (money.js), in words; '' when nothing does.
  function contractShut(id) {
    const c = book.contract(id, { level: fame.level })
    return !c || c.open ? '' : c.needs.length ? 'It takes ' + c.needs.join(' and ') : 'They lie low after the last one. Ask again in ' + Math.ceil(c.wait / 60) + ' min'
  }
  function startDef(def, asked = false) {
    if (!def || job || mission || travelling) return
    // In the Vaya 16 this is the taxi trade (taxiwork.js): a load from the kerb where he stands.
    if (def.id === 'taxi' && build.vehicle === 0 && features.get('taxi')) return void features.get('taxi').kerb()
    const needs = crime.open(def.id) ? null : crime.needs(def.id)
    if (needs) return say(`${needs.crew} wants a ${needs.title} for that`, 4)
    const shut = contractShut(def.id)
    if (shut) return say(shut, 4)
    if (!asked && features.first('hold', def, () => startDef(def, true))) return
    if (def.kind === 'dash') return staying() ? undefined : grid(def)
    if (def.ministers) return ministerRace()
    if (def.race) return sprint(def)
    if (def.kind === 'convoy') {
      if (vip.on) vip.clear()
      const ok = vip.spawn(car, def.tier ?? 'minister', { forced: true, ahead: 150, trip: 6000 })
      if (!ok) { closePanel(); return say('Get onto a main road to intercept the motorcade', 4) }
      begin(def, { convoy: def.tier ?? 'minister' })
      closePanel()
      say(`${vip.title} ahead (${vip.cars.length || (TIERS[def.tier ?? 'minister']?.roles.length ?? 4)} vehicles). Disable a convoy car and hold beside it to grab the dossier.`, 7)
      return
    }
    if (def.kind === 'run') {
      const to = place(1600 + random() * 1600)
      if (!to) { closePanel(); return say('No destination in range. Try a busier area.') }
      const km = to.d / 1000
      begin(def, { stops: [[to.name, to.x, to.z]], limit: 30 + (to.d * 1.5) / def.pace, pay: round((def.base + def.per * km) / 10) * 10, text: def.text.replace('{place}', to.name) })
      if (def.dark) syncGrid(true)
    } else {
      const r = city.nearestRoad(car.x + sin(car.h) * 90, car.z - cos(car.h) * 90, 140, (e) => e.kind < 8 && e.len > 30)
      if (!r) { closePanel(); return say('No street nearby for that job') }
        const t = { car: makeCar(r.x, r.z, r.h), kind: def.vehicle, health: def.health ?? 5, think: 0, input: { gas: 1, brake: 0, dir: 0 }, node: null }
      t.car.y = r.y
      begin(def, { target: t })
    }
    closePanel()
    say(job.text, 6)
  }
  // Where a fleeing car steers next: the next vertex along the street it is on, then the first
  // vertex of the next street once it reaches the end of this one. Following the polyline keeps
  // it on the carriageway around a bend; at the junction it takes the street that carries on and
  // points away from the player, so it neither cuts a corner nor turns back towards them.
  function fleeAim(t) {
    const c = t.car
    const r = city.nearestRoad(c.x, c.z, 45, (e) => !e.dead && e.kind < 8)
    if (!r) return t.aim ?? null
    const e = r.e, p = e.pts, n = p.length / 2, ahead = cos(r.h - c.h) >= 0
    t.node = city.nodes.get(ahead ? e.b : e.a)
    for (let i = ahead ? 1 : n - 2; i >= 0 && i < n; i += ahead ? 1 : -1)
      if (ahead ? e.cum[i] > r.s + 6 : e.cum[i] < r.s - 6) return { x: p[2 * i], z: p[2 * i + 1] }
    // The end of this street: choose the next one at the junction.
    const node = t.node
    let best = null, score = -Infinity
    for (const o of node?.edges ?? []) {
      if (o === e || o.dead || o.kind > 7) continue
      const forward = o.a === node.key
      if (!forward && o.flags & F.oneway) continue
      const to = city.nodes.get(forward ? o.b : o.a)
      if (!to) continue
      const q = o.pts, i = forward ? 0 : q.length - 2, j = forward ? 2 : q.length - 4
      const h = atan2(q[j] - q[i], -(q[j + 1] - q[i + 1]))
      const sc = hypot(to.x - car.x, to.z - car.z) + cos(wrap(h - c.h)) * 80 + random() * 30
      if (sc > score) { score = sc; best = { e: o, forward, to } }
    }
    if (!best) {
      // A dead end: back the way he came.
      t.node = city.nodes.get(ahead ? e.a : e.b)
      for (let i = ahead ? n - 1 : 0; i >= 0 && i < n; i += ahead ? -1 : 1)
        if (ahead ? e.cum[i] < r.s - 6 : e.cum[i] > r.s + 6) return { x: p[2 * i], z: p[2 * i + 1] }
      return null
    }
    t.node = best.to
    const q = best.e.pts, i = best.forward ? 1 : q.length / 2 - 2
    return { x: q[2 * i], z: q[2 * i + 1] }
  }
  // A sat-nav trip to a place picked on the Tab map, outside jobs. Past about 4.5 km it is planned a
  // stretch at a time (planLeg reads at most a 12-tile square), each stretch ending ~4 km on.
  // route: the way there, when whoever sends him knows it (navigation.js planLeg), else the sat-nav finds one.
  function setGps(name, x, z, route = null) {
    gpsDest = { name, x, z, route }
    if (!route) gpsPlan()
    if (!String(name ?? '').startsWith('Convoy ·')) features.get('mpsocial')?.onGpsSet?.(name, x, z)
  }
  async function gpsPlan() {
    const d = gpsDest
    if (!d || d.routing) return
    d.routing = true
    d.planned = clock
    const dist = hypot(d.x - car.x, d.z - car.z)
    let leg = null
    for (const reach of dist > 4500 ? [4000, 2800, 1800] : [Infinity]) {
      const k = min(1, reach / dist)
      leg = await planLeg({ x: car.x, z: car.z }, [d.name, car.x + (d.x - car.x) * k, car.z + (d.z - car.z) * k], readStreets).catch(() => null)
      if (gpsDest !== d || !running) return
      if (leg) { leg.partial = k < 1; break }
    }
    d.routing = false
    if (leg) { d.route = leg; return }
    if (!d.route) { gpsDest = null; say('No street route to ' + d.name + ' from here', 4) }
  }
  function gpsFrame(dt, road) {
    const route = job?.stops ? job.route : !job && gpsDest ? gpsDest.route : null
    if (route !== gpsSeen) {
      gpsSeen = route
      satnav.route(route)
      if (route) {
        // A new trip gets her opening remark; a plan made again after getting lost, perhaps a word on that.
        const trip = job ?? gpsDest, fresh = trip !== gpsJob
        gpsJob = trip
        if (!racing()) gpsSay(satnav.event(fresh && !(job && job.step > 0) ? 'start' : gpsReplanned ? 'rerouted' : null))
        gpsReplanned = false
      }
    }
    const box = $('gps')
    if (!route || gpsMode === 'off') {
      box.hidden = true
      if (!job && !gpsDest) $('gps-line').textContent = ''
      if (!job && gpsDest) $('route').hidden = true
      return
    }
    const nav = guidance(car, route.points), total = route.metres, along = total - (nav.left - nav.distance)
    if (islands.riseAt(car.x, car.z) > 0.2) islandAt = clock
    const spoke = satnav.update({
      along, off: nav.distance, speed: car.speed, dt, heat: chase.heat, air: car.air,
      limit: road?.e?.speed ?? 0, stopped: car.speed < 0.5, island: clock - islandAt < 1.5,
    })
    // Nobody has arrived at a gate in the middle of a race.
    if (!job?.racers || job.step === job.stops.length - 1 || spoke?.sign !== 'arrive') gpsSay(spoke)
    box.hidden = false
    const n = satnav.next(along)
    $('gps-sign').textContent = n ? GPS_SIGNS[n.sign] ?? '↑' : '↑'
    $('gps-dist').textContent = !n ? '' : n.sign === 'arrive' && n.distance < 15 ? 'Here' : roundedDistance(n.distance)
    $('gps-name').textContent = !n ? '' : n.sign === 'arrive' ? n.name : n.name ? 'onto ' + n.name : route.partial && gpsDest ? 'towards ' + gpsDest.name : ''
    if (clock > gpsLineUntil) $('gps-line').textContent = ''
    // Lost: plan again from here (a race's gates are fixed; it waits for the player to come back).
    if (satnav.lost) {
      if (job?.stops && !job.legs && !job.routing) { gpsReplanned = true; routeToStop(true) }
      else if (!job && gpsDest && !gpsDest.routing && clock - (gpsDest.planned ?? -99) > 6) { gpsDest.planned = clock; gpsReplanned = true; gpsPlan() }
    }
    if (job || !gpsDest) return
    // The free-roam trip: the arrow and the beacon, the next stretch planned before this one runs out,
    // and the end of it.
    const d = gpsDest, far = hypot(d.x - car.x, d.z - car.z)
    beacon.visible = far < 2500
    beacon.position.set(d.x, ground(d.x, d.z) + 60, d.z)
    $('route').hidden = false
    $('route').firstChild.style.transform = 'rotate(' + nav.angle + 'rad)'
    if (route.partial && nav.left < 350 && !d.routing && clock - (d.planned ?? -99) > 6) gpsPlan()
    if (!route.partial && nav.left < 25 && car.speed < 12) {
      gpsDest = null
      beacon.visible = false
      $('route').hidden = true
      say('Arrived  ·  ' + d.name, 3)
    }
  }
  // Across the line against rivals. Paid by place (racepay.js) on the terms the race was started on: the course's
  // purse, and not something from job.route, which is the leg being driven. glass and placed: what is left of a load,
  // and the place an eliminator was over at before the finish (raceday.js).
  function raceFinish() {
    const place = job.placed ?? 1 + job.racers.filter((r) => r.done).length, n = job.racers.length + 1
    const got = racePay(job.terms, place, { field: n, glass: job.glass, gates: job.placed ? job.step : job.stops.length })
    job.place = place
    job.pay = got.total
    job.sums = got.lines
    job.title = `${n > 1 ? `${ordinal(place)} of ${n}  ·  ` : ''}${job.name}  ${raceTime(job.time)}`
    job.medal = min(2, place - 1)
    if (n > 1) cue(place === 1 ? 'race-won' : 'race-lost', { place })
    features.run('line', job)
  }
  // A lap on his own: gold inside par, silver within a fifth over it, bronze for finishing at all.
  function lapFinish() {
    const medal = job.time <= job.par ? 0 : job.time <= job.par * 1.2 ? 1 : 2
    job.pay = round((job.pay * [1, 0.6, 0.3][medal]) / 10) * 10
    job.title = `${['Gold', 'Silver', 'Bronze'][medal]} lap  ${job.time.toFixed(1)} s  (par ${job.par.toFixed(1)} s)`
    job.medal = medal
    features.run('line', job)
  }
  function runJob(dt) {
    if (!job) return
    if (!job.routing) job.time += dt
    if (job.sprint?.heat && !job.sprint.told && job.time >= 0) {
      job.sprint.told = true
      raceHeat = chase.heat <= 0
      chase.raise(job.stars ?? 2)
      say(KSS + ' has the race on the radio', 3)
      music?.track?.(2)
    }
    if (job.kind === 'dash' && !job.run) return timeStrip(dt)
    // A feature's own job (features.js): it runs itself and says what the card shows, { text, meta, left, progress }.
    if (job.run) {
      const mine = job, card = job.run(dt, job)
      if (job !== mine || !card) return
      job.progress = card.progress
      setText('goalText', hud.goalText, card.text ?? '')
      setText('goalMeta', hud.goalMeta, card.meta ?? '')
      goalCard({ left: card.left ?? null, progress: card.progress })
      talkFrame(dt)
      if (card.left != null && card.left <= 0) end(false, 'Out of time')
      return
    }
    if (job.racers) raceStep(dt)
    const left = job.limit - job.time
    let text = '', meta = ''
    if (job.stops) {
      const [name, x, z] = job.stops[job.step]
      const d = hypot(x - car.x, z - car.z)
      beacon.visible = true
      beacon.position.set(x, ground(x, z) + 60, z)
      text = name
      const nav = job.route ? guidance(car, job.route.points) : null
      const distance = nav?.left ?? d
      $('route').hidden = false
      $('route').firstChild.style.transform = 'rotate(' + (nav?.angle ?? atan2(x - car.x, car.z - z) - car.h) + 'rad)'
      const stage = job.stops.length > 1 ? (job.step + 1) + '/' + job.stops.length + '  ·  ' : ''
      // How far along: the legs done, and this leg's distance against where it started.
      if (job.legStep !== job.step || !(job.legFrom > 0)) { job.legStep = job.step; job.legFrom = max(1, distance) }
      job.progress = (job.step + clamp(1 - distance / job.legFrom, 0, 1)) / job.stops.length
      if (job.racers && job.time < 0) meta = job.time < -0.5 ? 'Starts in ' + Math.ceil(-job.time - 0.5) : 'GO'
      else meta = job.routing ? 'Finding a street route…' : (job.racers?.length ? ordinal(job.place ?? 1) + ' of ' + (job.field ?? job.racers.length + 1) + '  ·  ' : '') + stage + (distance > 950 ? (distance / 1000).toFixed(1) + ' km' : round(distance) + ' m') + '  ·  ' + (job.racers ? '' : job.race ? 'par ' + clockText(job.par) : clockText(left))
      loadFrame(d)
      // A story stop with something to do there: stand still until it is done.
      const act = job.story ? actionAt(mission, job.step) : null
      const here = !!act && !job.routing && d < 22
      if (here) {
        beacon.visible = false // it stands on the stop, and would fill the camera while the car waits
        job.held = clamp((job.held ?? 0) + (car.speed < 2 ? dt : -dt / 2), 0, act.hold)
        talkView?.task(car.speed < 2 ? act.doing : 'Stop here  ·  ' + act.doing, job.held / act.hold)
      } else if (job.held !== undefined) { job.held = undefined; talkView?.task(null) }
      const shut = job.load && chase.heat > 0 // the drop does not open with KSS behind the taxi
      if (shut && d < 22) meta = 'Lose ' + KSS + ' first: the drop will not open'
      else if (here && job.held < act.hold) meta = car.speed < 2 ? act.doing : 'Stop at the beacon'
      else if (!job.routing && d < 22 && (car.speed < 9 || job.race || job.step < job.stops.length - 1)) {
        job.step++
        job.held = undefined
        if (act) talkView?.task(null)
        job.talk?.arrive(job.step - 1)
        if (job.step === job.stops.length) {
          if (job.racers) raceFinish()
          else if (job.race) lapFinish()
          return end(true)
        }
        if (job.race) features.run('gate', job.step, job)
        routeToStop()
        // A story drive lost from here on can be taken up at this stop (story.js offers it).
        if (job.story) mark({ mission, step: job.step, name, time: job.time, x: car.x, z: car.z, h: car.h })
        // A race with a card of its own (raceday.js) has said it there.
        if (!job.race) say('Stop ' + job.step + ' of ' + job.stops.length + ' made' + (job.story ? '  ·  checkpoint' : ''))
        else if (!job.card) say(`Gate ${job.step} of ${job.stops.length}  ·  ${clockText(job.time)}`)
      } else if (d < 22) meta = 'Slow down to drop off'
    } else if (job.target) {
      const t = job.target, c = t.car, d = hypot(c.x - car.x, c.z - car.z)
      // The target flees along the streets, away from the player where it can. It follows the
      // polyline of the street it is on: a bend is taken as the street bends and not straight
      // across the block, and the next street is chosen at the far end of this one.
      if ((t.think -= dt) <= 0 || !t.aim || hypot(t.aim.x - c.x, t.aim.z - c.z) < 9) { t.think = 1.2; t.aim = fleeAim(t) }
      if (t.aim) {
        const err = wrap(atan2(t.aim.x - c.x, -(t.aim.z - c.z)) - c.h)
        t.input.dir = clamp(err * 2.2, -1, 1)
        // Brake in time for the junction it is heading to, and hold still once stopped.
        const room = (t.node ? hypot(t.node.x - c.x, t.node.z - c.z) : hypot(t.aim.x - c.x, t.aim.z - c.z)) - 10
        const late = c.speed * c.speed > 144 + 13 * (env.grip ?? 1) * max(0, room)
        t.input.brake = t.health > 0 ? (late || (abs(err) > 0.7 && c.speed > 14) ? 0.8 : 0) : c.speed > 1 ? 1 : 0
        t.input.gas = t.health > 0 && !t.input.brake ? (abs(err) > 1 ? 0.5 : 1) : 0
        t.input.hand = t.health <= 0 && c.speed <= 1
      }
      const tune = { ...s, top: s.top * (job.quick ?? 0.74), acc: s.acc * 0.8 }
      for (let remaining = dt; remaining > 0; remaining -= 1 / 120)
        drive(c, t.input, tune, fair(min(1 / 120, remaining)), city, bodies[t.kind])
      roadHurts(c, bodies[t.kind])
      $('route').hidden = false
      $('route').firstChild.style.transform = 'rotate(' + (atan2(c.x - car.x, car.z - c.z) - car.h) + 'rad)'
      if (d < 3.1 && d > 0.01 && !(abs(c.y - car.y) > 2.5)) {
        const nx = (c.x - car.x) / d, nz = (c.z - car.z) / d, rel = (car.vx - c.vx) * nx + (car.vz - c.vz) * nz
        c.x += nx * (3.1 - d) * 0.5; c.z += nz * (3.1 - d) * 0.5; car.x -= nx * (3.1 - d) * 0.5; car.z -= nz * (3.1 - d) * 0.5
        if (rel > 2.5) {
          car.vx -= nx * rel * 0.55; car.vz -= nz * rel * 0.55; c.vx += nx * rel * 0.6; c.vz += nz * rel * 0.6
          c.w += (random() - 0.5) * rel * 0.25
          t.health -= rel > 9 ? 2 : 1
          car.damage = min(1, car.damage + rel * 0.004)
          bump(rel)
          say(t.health > 0 ? 'Hit. ' + max(1, Math.ceil(t.health / 2)) + ' more' : 'Stopped', 2)
        }
      }
      beacon.visible = true
      beacon.position.set(c.x, (Number.isNaN(c.y) ? ground(c.x, c.z) : c.y) + 60, c.z)
      text = 'Stop the ' + (job.id === 'cable' ? 'bakkie' : job.id === 'inkabi' ? 'hit car' : 'crew car')
      meta = round(d) + ' m away  ·  ' + max(0, Math.ceil(t.health / 2)) + (Math.ceil(t.health / 2) === 1 ? ' hit' : ' hits') + ' to stop it'
      job.progress = 1 - max(0, t.health) / (JOBS.find((j) => j.id === job.id)?.health ?? 5)
      if (t.health <= 0 && c.speed < 1.5) return end(true)
      if (d > 700) return end(false, 'They got away')
    } else if (job.convoy) {
      if (!vip.on) return end(false, 'The motorcade got away')
      const targetCar = vip.principal ?? vip.cars[0]
      if (!targetCar) return end(false, 'Lost the motorcade')
      const d = hypot(targetCar.x - car.x, targetCar.z - car.z)
      $('route').hidden = false
      $('route').firstChild.style.transform = 'rotate(' + (atan2(targetCar.x - car.x, car.z - targetCar.z) - car.h) + 'rad)'
      beacon.visible = true
      beacon.position.set(targetCar.x, (targetCar.y ?? ground(targetCar.x, targetCar.z)) + 60, targetCar.z)
      if (vip.brokenRole) {
        text = 'Hold beside the stopped motorcade'
        meta = round(d) + ' m away  ·  grabbing sealed dossier'
        job.progress = 0.85
      } else {
        text = 'Intercept ' + vip.minister
        meta = round(d) + ' m away  ·  ram to disable'
        job.progress = clamp(max(...vip.hurt) * 0.8, 0, 0.8)
      }
      if (vip.grabbed) return end(true)
    } else if (job.heat) {
      text = chase.seen ? 'In sight. Break away' : inCover ? 'Out of sight. Stay still in cover' : 'Out of sight. Keep moving'
      meta = chase.heat > 0 ? floor(chase.heat) + (floor(chase.heat) === 1 ? ' star' : ' stars') + ' on you' : 'Clear'
      job.progress = job.time / job.limit
      if (chase.heat === 0 && job.time > 3) return end(true)
    }
    setText('goalText', hud.goalText, text)
    setText('goalMeta', hud.goalMeta, meta.replace(/\s+·\s+(\d+:\d\d)?$/, ''))
    // A race shows the time it has taken; the time that is left only once it is running out.
    if (job.race && left > 30) goalCard({ time: job.time, progress: job.progress })
    else goalCard({ left: job.limit ? left : null, progress: job.progress })
    talkFrame(dt)
    if (left <= 0) end(false, 'Out of time')
  }
  const clockText = (t) => floor(max(0, t) / 60) + ':' + String(floor(max(0, t) % 60)).padStart(2, '0')
  // A job's facts as small tags under its text: [kind, text] pairs, kind 'pay', 'risk' or ''; empty ones dropped.
  const tags = (list) => {
    const t = el('span', 'rw-tags')
    for (const x of list) if (x && x[1]) t.append(el('span', x[0] || '', x[1]))
    return t
  }
  // The mission card under the street name: pay, a clock that warns as it runs down, and a bar for how far
  // along the job is. Only what is given changes.
  function goalCard({ pay, left, time, progress } = {}) {
    if (pay !== undefined) {
      setText('goalPay', hud.goalPay, pay)
      setHidden('goalPayHidden', hud.goalPay, !pay)
    }
    if (left !== undefined) {
      setText('goalClock', hud.goalClock, left === null ? '' : clockText(left))
      setCls('goalClockCls', hud.goalClock, left !== null && left < 10 ? 'crit' : left !== null && left < 30 ? 'low' : '')
    } else if (time !== undefined) {
      setText('goalClock', hud.goalClock, raceTime(time))
      setCls('goalClockCls', hud.goalClock, '')
    }
    if (progress !== undefined) {
      const ok = Number.isFinite(progress)
      setHidden('goalBarHidden', hud.goalBar, !ok)
      if (ok) setScaleX('goalBarFill', hud.goalBarFill, clamp(progress, 0, 1))
    }
  }
  // The end of a job, said in one card for a few seconds: what it paid, how long it took, or why it failed.
  // It takes no clicks and no keys; the toast and the crew lines still say the rest.
  let resultTimer = 0
  function result(won, j, why) {
    const r = $('result')
    const place = j.racers && won ? j.place : 0
    const head = j.head ?? (!won ? (why === 'Job abandoned' ? 'Abandoned' : why === 'Out of time' ? 'Out of time' : j.race ? 'Out of the race' : 'Job failed')
      : place ? ordinal(place) + ' place' : j.medal !== undefined && j.race ? ['Gold', 'Silver', 'Bronze'][j.medal] + ' lap'
      : j.kind === 'stop' ? 'Stopped' : j.load ? 'Delivered' : j.kind === 'run' ? 'Delivered' : 'Done')
    const rows = [[j.name, won && j.pay ? '+' + money(j.pay) : won ? '' : '—'], ['Time', (j.racers ? raceTime : clockText)(j.time)]]
    if (won && j.hot) rows.push(['Hot money', money(j.hot)])
    if (!won && why && !['Out of time', 'Job abandoned'].includes(why)) rows.push(['Why', why])
    for (const row of j.rows ?? []) rows.push(row)
    r.replaceChildren(el('small', '', j.race ? 'Race over' : won ? 'Job done' : 'Job over'), el('strong', '', head),
      ...rows.map(([a, b]) => { const d = el('div', 'rw-row'); d.append(el('span', '', a), el('b', '', b)); return d }))
    r.className = won ? 'won' : 'lost'
    r.hidden = false
    clearTimeout(resultTimer)
    resultTimer = setTimeout(() => { r.hidden = true }, 4800)
  }

  // ---- panels -----------------------------------------------------------------------------------
  // The pause menu hushes the sound stage (soundstage.js hush: master bus down, the line being said
  // held, the chase track paused) and closing it brings everything back. Other panels keep their sound:
  // race results and the tip line carry speech.
  let hushed = false
  function closePanel() {
    $('panel').hidden = true
    if (hushed) { hushed = false; stage.hush?.(false) }
    paused = false
    mapOpen = false
    last = performance.now()
  }
  function panel(title, body, pause = true) {
    closeToyWheel()
    flushSaves() // opening any panel (pause included) banks the throttled savers' last seconds
    if (pause && cases.phone?.isOpen) cases.phone.close() // its keys are dead behind a panel, so it could not be put away
    const p = $('panel')
    p.hidden = false
    p.replaceChildren(el('label', '', 'Free roam'), el('h2', '', title), ...body)
    delete p.dataset.board
    delete p.dataset.menu
    // Every entry with a key shows it as a key cap, and its title loses the key it began with.
    for (const b of p.querySelectorAll('button[data-key]')) {
      const s = b.querySelector('strong'), k = b.dataset.key
      if (s && s.textContent.startsWith(k + ' ')) s.textContent = s.textContent.slice(k.length).trim()
      if (!b.querySelector(':scope > .rw-key')) b.prepend(el('kbd', 'rw-key', k))
    }
    paused = pause
    keys.clear()
  }
  const button = (text, fn, cls = '') => {
    const b = el('button', cls, text)
    b.onclick = fn
    return b
  }
  let pauseTab = 'Driving'
  function taalPanel() {
    const list = el('div', 'rw-taal')
    for (const [word, means] of GLOSSARY) { const row = el('p'); row.append(el('b', '', word), el('span', '', means)); list.append(row) }
    const cycle = button('', () => { const l = TAAL_LEVELS; saveTaal(l[(l.indexOf(readTaal()) + 1) % l.length]); taalPanel() }, 'rw-set')
    cycle.append(el('span', '', 'Kasi taal on the screen'), el('b', '', TAAL_NAMES[readTaal()]))
    panel('Kasi taal', [cycle, list, button('Back', () => pauseMenu())])
  }
  function pauseMenu() {
    if (farewell) return // the credits are rolling: the world stays paused under them
    closeCustomizer()
    const st = manifest.stats
    const gNow = gadgetById(controls.gadget)
    const gStat = tactical.status()
    const def = armourHud(build, s, car.damage, car.flat)
    // A setting is one row: what it is on the left, what it is set to on the right; a click moves it on.
    const setting = (label, value, fn) => {
      const b = button('', () => {
        fn()
        pauseMenu()
        // The menu was drawn afresh: the same row keeps the focus.
        for (const r of $('panel').querySelectorAll('.rw-set')) if (r.firstChild.textContent === label) r.focus({ preventScroll: true })
      }, 'rw-set')
      b.append(el('span', '', label), el('b', '', value))
      return b
    }
    // An action closes the menu itself and gets on with it: the menu must not open again on top.
    const action = (label, value, fn) => {
      const b = button('', fn, 'rw-set')
      b.append(el('span', '', label), el('b', '', value))
      return b
    }
    const group = (title, rows) => {
      const g = el('div', 'rw-group')
      g.append(el('h3', '', title), ...rows)
      return g
    }
    const status = el('div', 'rw-status')
    status.append(
      chip('Time', calendar.label + '  ·  ' + clockOf(hours) + '  ·  ' + (weather?.kind ?? 'clear')),
      chip('Cash', money(cash()) + (book.hot ? '  +  ' + money(book.hot) + ' hot' : '')),
      chip('Armour', `${def.short} · ${def.glassLabel} · ${def.casingLabel}`),
      chip('Street name', fame.title + (fame.next ? `  ·  ${fame.next.need} to ${fame.next.title}` : '')),
      chip('Docket', docket.title),
    )
    const actions = el('div', 'rw-actions')
    const go = (label, key, fn, cls = '') => {
      const b = button('', fn, cls)
      b.append(el('span', '', label), ...(key ? [el('kbd', '', key)] : []))
      return b
    }
    actions.append(
      button('Resume', closePanel, 'rw-main'),
      go('Map and fast travel', 'Tab', () => bigMap()),
      go('Jobs', 'J', () => jobBoard(), jobOffer ? 'rw-waiting' : ''),
      go('Car and lights', 'F3', () => openCustomizer('lights')),
      gNow.id === 'none'
        ? go('Tactical tech', '', () => openCustomizer('tech'))
        : go(`${gNow.name}: ${gStat.state === 'active' ? Math.ceil(gStat.activeLeft) + ' s on' : gStat.state === 'cooldown' ? Math.ceil(gStat.cooldownLeft) + ' s' : 'ready'}`, '1', () => { closePanel(); triggerGadget() }),
      go('Free will: dares and choices', 'F8', () => willPanel()),
      go('Crime empire', 'F4', () => empirePanel()),
      go('Guild and crew', 'F6', () => guildPanel()),
      go('Moderation and I2P', 'F7', () => modPanel()),
      go('Photo mode', 'V', () => photoMode()),
      go('Kasi taal: what the words mean', '', () => taalPanel()),
      go('Boot and carry', 'I', () => { closePanel(); nightOut?.key?.({ code: 'KeyI', preventDefault() {} }) }),
      go('Recover car', 'R', () => { closePanel(); callBack() }),
      go(mission ? 'Back to story' : 'Leave free roam', '', () => { if (mission) return leave(); const go = () => { closePanel(); headlines(() => leave()) }; if (!features.get('court')?.leaving?.(go)) go() }, 'rw-leave'),
    )
    const settingsCol = el('div', 'rw-settings')
    const plateLabel = formatPlate(controls.plateProv, controls.plateText, build.vehicle)
    // One tab for each group; a click on a setting comes back to the tab it is on.
    const groups = [
      group('Driving', [
        setting('Driving assist', controls.assist === 0 ? 'Raw (Drift)' : controls.assist === 0.5 ? 'Sport' : 'Street', () => {
          controls.assist = controls.assist === 1 ? 0.5 : controls.assist === 0.5 ? 0 : 1
          persistControls()
        }),
        setting('Steering sensitivity', controls.steerSens === 0.7 ? 'Calm' : controls.steerSens === 1 ? 'Standard' : 'Sharp', () => {
          controls.steerSens = controls.steerSens === 0.7 ? 1 : controls.steerSens === 1 ? 1.3 : 0.7
          persistControls()
        }),
        setting('Drift / Spin mode', controls.driftMode ? 'on' : 'off', () => {
          controls.driftMode = !controls.driftMode
          persistControls()
        }),
        setting('Pad deadzone', Math.round(controls.deadzone * 100) + '%', () => {
          controls.deadzone = controls.deadzone === 0.05 ? 0.1 : controls.deadzone === 0.1 ? 0.16 : 0.05
          persistControls()
        }),
        setting('Speed limiter', controls.speedLimiter ? controls.speedLimiter + ' km/h' : 'off', () => {
          controls.speedLimiter = nextSpeedLimiter(controls.speedLimiter).value
          persistControls()
          syncLimitSign()
        }),
        setting('Camera FOV', controls.camFov === 0 ? 'Normal' : controls.camFov === 8 ? 'Wide' : 'Cinema', () => {
          controls.camFov = controls.camFov === 0 ? 8 : controls.camFov === 8 ? 14 : 0
          persistControls()
        }),
        setting('Camera  ·  C', CAMERAS[cam], () => { cam = (cam + 1) % 4 }),
      ]),
      group('Car', [
        setting('Underglow colour', LIVE_COLOUR_NAMES.glow[build.glow ?? 0] ?? 'Off', () => {
          stepLivePart('glow', 1)
        }),
        setting('Glow zone', CAR_PARTS.glowZone[build.glowZone ?? 0] ?? 'Full', () => {
          stepLivePart('glowZone', 1)
        }),
        setting('Glow pattern', GLOW_MODE_LABELS[controls.glowMode] ?? 'Solid', () => {
          controls.glowMode = GLOW_MODES[(GLOW_MODES.indexOf(controls.glowMode) + 1) % GLOW_MODES.length]
          persistControls()
        }),
        setting('Headlights', CAR_PARTS.headlight[build.headlight ?? 0] ?? 'Halogen', () => {
          stepLivePart('headlight', 1)
        }),
        setting('Glass tint', CAR_PARTS.tint[build.tint ?? 0] ?? 'Clear', () => {
          stepLivePart('tint', 1)
        }),
        setting('Paint finish', CAR_PARTS.coat[build.coat ?? 0] ?? 'Gloss', () => {
          stepLivePart('coat', 1)
        }),
        setting('Wheel finish', CAR_PARTS.finish[build.finish ?? 0] ?? 'Alloy', () => {
          stepLivePart('finish', 1)
        }),
        setting('Calipers', CAR_PARTS.calipers[build.calipers ?? 0] ?? 'Grey', () => {
          stepLivePart('calipers', 1)
        }),
      ]),
      group('World', [
        setting('Time of day', clockOf(hours) + (heldNow() ? '  ·  not now' : ''), () => { if (!heldNow()) passTime(3) }),
        setting('Weather', weather?.kind ?? 'clear', () => nextWeather()),
        setting('Load-shedding', controls.loadShed === 'auto' ? `Auto (${gridNow.label})` : controls.loadShed === 'off' ? 'Off' : `Stage ${controls.loadShed}`, () => {
          controls.loadShed = SHED_MODES[(SHED_MODES.indexOf(controls.loadShed) + 1) % SHED_MODES.length]
          persistControls()
          syncGrid(true)
        }),
        setting('Plate province', `${controls.plateProv} · ${PROVINCES[controls.plateProv]}`, () => {
          controls.plateProv = PROVINCE_CODES[(PROVINCE_CODES.indexOf(controls.plateProv) + 1) % PROVINCE_CODES.length]
          persistControls()
          plateUp()
        }),
        setting('Traffic', settings.traffic + ' vehicles', () => { settings.traffic = viewPrefs.set('traffic', settings.traffic >= 5000 ? 500 : min(5000, settings.traffic + 500)) }),
        setting('Robots  ·  B', SIGNAL_MODES[traffic.signalMode], () => cycleSignals()),
        setting('Street unrest', settings.unrest ? 'on' : 'off', () => { settings.unrest = viewPrefs.set('unrest', !settings.unrest); if (!settings.unrest) clearUnrestStops() }),
      ]),
      group('Picture', [
        ...(look.post ? [setting('Camera effects', ['off', 'lens and bloom', 'full', 'ultra (UE5)'][settings.effects] ?? 'full', () => look.choose(viewPrefs.set('effects', (settings.effects + 3) % 4)))] : []),
        ...(weather && !low ? [setting('Sun shadows', look.sunShadows ? 'far' : 'near the car', () => look.castShadows(viewPrefs.set('shadows', !look.sunShadows)))] : []),
        setting('Street & police talk', { clean: 'clean', mild: 'mild', strong: 'strong' }[stage.rating] ?? 'mild', () => {
          const next = { clean: 'mild', mild: 'strong', strong: 'clean' }[stage.rating] ?? 'mild'
          stage.rating = next
          try { localStorage.setItem('kassie-voice-rating', next) } catch {}
        }),
        ...(fame.owns('scanner') ? [setting('Police scanner', fame.scanner ? 'listening' : 'off', () => { stage.scanner = fame.listen(!fame.listening) })] : []),
      ]),
      group('Action', [
        action('Spawn minister convoy', quickTiers[quickTierIdx % quickTiers.length].toUpperCase(), () => {
          const tier = quickTiers[quickTierIdx++ % quickTiers.length]
          if (vip.on) vip.clear()
          const ok = vip.spawn(car, tier, { forced: true, ahead: 160, trip: 6000 })
          closePanel()
          calledUp = ok
          if (ok) say(`${vip.title} rolling 160 m ahead · catch it!`, 4)
          else say('Find an arterial road to spawn a convoy', 3)
        }),
        action('Instant 3★ chase', 'HEAT', () => {
          chase.raise(3, 5)
          music?.track?.(2)
          closePanel()
          say('KSS dispatch alerted · 3 stars live!', 3)
        }),
        action('Spawn cash drop', book.drop() ? Math.ceil(book.drop() / 60) + ' min' : 'BEACON', () => {
          if (book.drop()) { closePanel(); return say('The next stash is not packed yet. Ask again in ' + Math.ceil(book.drop() / 60) + ' min', 3) }
          const d = cashDrops.spawnNow(car, (x, z, r) => city.nearestRoad(x, z, r, (e) => e.kind >= 1 && e.kind <= 6 && !(e.flags & F.tunnel)))
          closePanel()
          if (d) book.dropped()
          if (d) say(`Stash drop spotted ${round(hypot(d.x - car.x, d.z - car.z))} m away · follow the gold beam!`, 4)
          else say('Drive onto a main road to spawn a cash drop', 3)
        }),
        action('Taxi hoot  ·  2', 'Clear lane', () => { closePanel(); honkHoot() }),
        action('Random street sprint', 'GO', () => {
          const pick = sprints[floor(random() * sprints.length)]
          closePanel()
          if (pick) beforeRace(pick, { city: true })
        }),
      ]),
      group('Services', [
        setting('Radio / Next track  ·  O', 'Skip', () => document.getElementById('next-track')?.click()),
        action('Online world  ·  U', online?.active ? 'on' : 'off', () => { closePanel(); filteredOnline?.toggle?.() }),
        action('Give at robot  ·  G', 'Tip', () => { closePanel(); giveAtRobot() }),
        action('Traffic fines and licence', owedTotal > 0 ? money(owedTotal) + ' due' : licence.suspended(played) ? 'suspended' : 'nothing due', () => features.get('papers')?.open('Licence')),
        setting('Telemetry HUD  ·  F2', controls.telemetry ? 'on' : 'off', () => {
          controls.telemetry = !controls.telemetry
          persistControls()
          $('telemetry').hidden = !controls.telemetry
        }),
        ...(() => {
          const nearShop = trade.near?.(car.x, car.z, 45)
          if (!nearShop) return []
          const ps = pitstopFor(nearShop.kind)
          if (ps.id === 'patch') return [] // the roadside patch has a row of its own (workshop.js)
          const pCost = ps.id === 'kota' ? round(ps.cost * (1 - empire.perks().kotaDiscount)) : ps.cost
          return [setting(`Nearby ${nearShop.kind}: ${ps.name}`, money(pCost), () => {
            if (!wallet.spend(pCost, ps.name)) return say(`Need ${money(pCost)} for ${ps.name}`, 3)
            if (ps.id === 'wash') { setCarDirty(0); say('Car washed · gleaming', 3) }
            else { car.tank = 1; say('Boost tank topped up · lekker', 3) }
          })]
        })(),
        setting('Car wash', 'R30', () => {
          if (wallet.spend(30, 'Car wash')) { setCarDirty(0); cue('pitstop-wash'); say('Car washed · gleaming', 3) }
          else say('Need R30 for a wash', 3)
        }),
        setting('Shisanyama & kota', money(round(60 * (1 - empire.perks().kotaDiscount))), () => {
          const kCost = round(60 * (1 - empire.perks().kotaDiscount))
          if (wallet.spend(kCost, 'Shisanyama & kota')) { car.tank = 1; cue('pitstop-kota'); say('Boost tank topped up · lekker', 3) }
          else say(`Need ${money(kCost)} for a kota`, 3)
        }),
        action('Clip recorder  ·  F9', clip?.recording ? 'Stop' : 'Start', () => { closePanel(); recordClip() }),
      ]),
      // Ad settings: direct sponsor view reporting (always available) and Anzu brand adverts (where installed).
      group('Adverts', [
        setting('Sponsor view reports', (() => { try { return (storage ?? localStorage).getItem(ADS_OPT_OUT) === 'off' ? 'off' : 'on' } catch { return 'on' } })(), () => {
          const store = storage ?? localStorage
          let cur = 'on'
          try { cur = store.getItem(ADS_OPT_OUT) === 'off' ? 'off' : 'on' } catch {}
          try { store.setItem(ADS_OPT_OUT, cur === 'off' ? 'on' : 'off') } catch {}
          say(cur === 'off' ? 'Sponsor view reports enabled' : 'Sponsor view reports paused', 2)
        }),
        setting('Ad views this run', `${Object.values(paidAds.totals()).reduce((n, r) => n + r.views, 0)}`, () => {
          const n = Object.values(paidAds.totals()).reduce((s, r) => s + r.views, 0)
          const flushed = paidAds.flush()
          say(flushed ? `Synced ${n} ad views` : `${n} ad views counted this run`, 2)
        }),
        ...(adsInstalled ? [setting('Brand ad networks', adNet || consented() ? (adNet?.names ? adNet.names.join(', ') : adNet?.name ?? 'allowed') : 'off', () => {
          const on = !consented()
          try { localStorage.setItem(ADS_KEY, on ? 'on' : 'off') } catch {}
          if (on) startAds(); else stopAds()
        })] : []),
      ]),
    ]
    const titleOf = (g) => g.firstChild.textContent
    // What the features add (features.js menu): actions on the left, rows to a group here, or a group of their own.
    for (const { group: title, rows, first } of features.gather('menu', { setting, action, go })) {
      const g = groups.find((x) => titleOf(x) === title)
      if (title === 'go' && first) actions.firstChild.after(...rows)
      else if (title === 'go') for (const row of rows) actions.lastChild.before(row)
      else if (title === 'status') status.append(...rows)
      else if (g) g.append(...rows)
      else groups.push(group(title, rows))
    }
    if (!groups.some((g) => titleOf(g) === pauseTab)) pauseTab = titleOf(groups[0])
    const tabs = el('div', 'rw-tabs')
    tabs.append(...groups.map((g) => {
      const name = titleOf(g)
      const b = button(name, () => {
        pauseTab = name
        pauseMenu()
        $('panel').querySelector('.rw-tab.active')?.focus({ preventScroll: true })
      }, name === pauseTab ? 'rw-tab active' : 'rw-tab')
      b.setAttribute('aria-pressed', name === pauseTab)
      return b
    }))
    settingsCol.append(tabs, groups.find((g) => titleOf(g) === pauseTab))
    status.append(chip('Plate', plateLabel), chip('Grid', gridNow.label))
    const about = el('details', 'rw-about')
    about.append(
      el('summary', '', 'Controls, keys & map credits'),
      el('p', '', keyLine()),
      el('p', '', 'Street name: escapes, hot jobs, forced roadblocks, crew ranks and story wins raise it; a bust lowers it.'),
      el('p', '', `${manifest.name}: ${st.drivable_km.toLocaleString()} km of streets and ${(st.building_records ?? st.buildings).toLocaleString()} building outlines at 1:1 scale. ${terrain.flat ? 'This map pack has no elevation, so the ground is flat.' : 'Ground heights come from a 30 m satellite elevation model, smoothed to bare earth. Bridge decks are modelled.'} ${st.footprint_buildings ? 'Most outlines were detected by machine from imagery and some are wrong. ' : ''}Facades, garden walls, trees, parked cars and people are generated. ${st.height_estimator?.height_dataset ? 'Most building heights are estimated from satellite imagery, and a tall building without a mapped height is usually drawn too low.' : 'Nearly all building heights are estimates.'}`),
      el('p', '', credits),
    )
    panel('Paused', [status, actions, settingsCol, about])
    if (!hushed) { hushed = true; stage.hush?.(true) }
    $('panel').dataset.menu = 'pause'
  }
  let jobFilter = 'all', jobSort = 'default'
  const jobPayVal = (j) => {
    const path = crime.pathOf(j.id), rate = path ? crime.rate(path) : 1
    if (j.kind === 'run' && j.base) return round((j.base + j.per * 2.4) * rate)
    return round((j.pay ?? 0) * rate)
  }
  const sortList = (list) => {
    const arr = list.slice()
    if (jobSort === 'pay') arr.sort((a, b) => jobPayVal(b) - jobPayVal(a))
    else if (jobSort === 'heat') arr.sort((a, b) => (a.heat ?? 0) - (b.heat ?? 0))
    else if (jobSort === 'open') arr.sort((a, b) => Number(crime.open(b.id)) - Number(crime.open(a.id)))
    return arr
  }
  function jobBoard(crew = null, tab = null) {
    if (mission && !job) return
    if (tab) jobFilter = tab
    if (netSquad && !job) return say(`${NET[netSquad.network].name} are on you. Lose them first`, 3)
    if (job) return panel(job.title ?? job.name, [el('p', '', job.text ?? job.brief ?? ''), button('Abandon job', () => { end(false, 'Job abandoned'); closePanel() }), button('Back', closePanel, 'rw-main')])
    const entry = (j, key) => {
      const i = JOBS.indexOf(j), needs = crime.open(j.id) ? null : crime.needs(j.id), path = crime.pathOf(j.id)
      const b = button('', () => startJob(i), j.kind === 'dash' ? 'rw-strip' : j.category === 'minister' ? 'rw-minister' : '')
      b.dataset.job = i
      if (key !== undefined && key !== '') b.dataset.key = key
      b.append(el('strong', '', (key !== undefined && key !== '' ? key + '  ' : '') + j.name + (path && !crew ? '   ·   ' + CREWS[path].crew : '')))
      if (needs) {
        b.disabled = true
        b.append(el('small', '', `Locked. ${needs.crew} gives this to a ${needs.title}.`))
        return b
      }
      const shut = contractShut(j.id)
      if (shut) {
        b.disabled = true
        b.append(el('small', '', shut + '.'), tags([['pay', money(j.pay)], ['risk', '★'.repeat(j.heat ?? 0)]]))
        return b
      }
      b.append(el('small', '', j.text.replace('{place}', 'a stop across town')))
      const rate = path ? crime.rate(path) : 1, blackoutMul = !mission && j.heat && mains.stage > 0 && controls.loadShed === 'auto' ? gridNow.extra : 1
      const r10 = (n) => round((n * rate) / 10) * 10
      const pays = j.ministers ? money(MINISTER_PURSE) : j.race ? 'Purse by lap' : j.kind === 'run' && j.base ? `${money(r10(j.base + j.per * 1.6))}–${money(r10(j.base + j.per * 3.2))}` : j.pay ? money(r10(j.pay)) : ''
      const best = j.kind === 'dash' ? dash.record(build.vehicle, undefined, storage ?? undefined) : 0
      b.append(tags([
        pays && ['pay', pays],
        ['', j.race ? 'Race' : j.kind === 'convoy' ? 'Convoy' : { run: 'Delivery', stop: 'Takedown', dash: 'Race' }[j.kind] ?? 'Job'],
        j.category === 'minister' && ['risk', 'Minister'],
        j.dark && ['risk', 'Stage 6'],
        j.ministers && ['risk', ministersOut(hours) ? 'Racing now' : 'From 20:00 to 05:00'],
        j.heat ? ['risk', '★'.repeat(j.heat)] : j.kind === 'stop' ? ['risk', 'Ram it'] : null,
        blackoutMul > 1 && ['pay', `+${round((blackoutMul - 1) * 100)}% where the power is out`],
        rate > 1 && ['', '×' + rate + ' at your rank'],
        best && ['', 'Best ' + best.toFixed(2) + ' s'],
      ]))
      return b
    }
    if (crew) {
      // One crew's page: every job it has, open or still locked, in the order the ranks give them.
      const c = CREWS[crew], me = crime.summary().find((x) => x.path === crew)
      const list = c.ranks.flatMap((r) => r.offers ?? []).map((id) => JOBS.find((j) => j.id === id)).filter(Boolean)
      const body = [
        el('p', '', `${c.trade}. ${c.about}`),
        el('p', '', `Your rank: ${me.title}, after ${me.jobs} ${me.jobs === 1 ? 'job' : 'jobs'}. Pay ×${me.rate}.` + (me.next ? ` ${me.next.need} more for ${me.next.title}.` : ' There is no rank above it.')),
        ...(features.get('contracts')?.page(crew) ?? []),
        ...list.map((j, n) => entry(j, n + 1)),
        button('Back to all jobs', () => jobBoard()),
        button('Close', closePanel, 'rw-main'),
        el('p', '', 'The crew and everyone in it are invented. Nothing is shown but the driving.'),
      ]
      panel(c.crew, body)
      $('panel').dataset.board = crew
      return
    }
    const bar = el('div', 'rw-tabs')
    // More work from the features (features.js jobs): a section on one of these tabs, or on a tab of their own.
    const more = features.gather('jobs', { entry, tags, button, tab: jobFilter })
    const tabsNow = [['all', 'All'], ['work', 'Work'], ['minister', 'Minister'], ['crime', 'Crime'], ['races', 'Races'], ['street', 'Crews & Market']]
    for (const m of more) if (m.label && !tabsNow.some(([id]) => id === m.tab)) tabsNow.splice(1, 0, [m.tab, m.label])
    if (!tabsNow.some(([id]) => id === jobFilter)) jobFilter = 'all'
    for (const [id, lbl] of tabsNow) {
      const t = button(lbl, () => { jobFilter = id; jobBoard() }, jobFilter === id ? 'rw-tab active' : 'rw-tab')
      const key = more.find((m) => m.tab === id && m.key)?.key
      if (key) t.dataset.key = key
      t.setAttribute('aria-pressed', String(jobFilter === id))
      bar.append(t)
    }
    const sorts = el('div', 'rw-sorts')
    for (const [id, lbl] of [['default', 'Order'], ['pay', 'Pay ↓'], ['heat', 'Heat ↑'], ['open', 'Open first']]) {
      const t = button(lbl, () => { jobSort = id; jobBoard() }, jobSort === id ? 'rw-sort active' : 'rw-sort')
      t.setAttribute('aria-pressed', String(jobSort === id))
      sorts.append(t)
    }
    const crews = Object.keys(CREWS).map((p, n) => {
      const c = CREWS[p], me = crime.summary().find((x) => x.path === p), key = n ? 0 : 9
      const b = button('', () => jobBoard(p))
      b.dataset.key = key
      b.dataset.crew = p
      b.append(el('strong', '', `${key}  ${c.crew}   ·   ${c.trade}`), el('small', '', `${me.title}, ${me.jobs} ${me.jobs === 1 ? 'job' : 'jobs'} done. Pay ×${me.rate}. Ranks bring more work, money and cars.`))
      return b
    })
    const shop = button('', () => market())
    shop.dataset.key = 'M'
    shop.append(el('strong', '', 'M  Black market'), el('small', '', `Street name: ${fame.title}. What the market sells depends on it.`))
    const lap = entry(JOBS.find((j) => j.id === 'sprint'), 'R')
    lap.className = 'rw-strip'
    const town = button('', () => sprintBoard(), 'rw-strip')
    town.dataset.key = 'S'
    town.append(el('strong', '', 'S  City sprints'), el('small', '', `${sprints.length} courses on town streets, ${SPRINT_RIVALS} rival crews, robots and traffic as they come.`))
    const races = button('', () => freewayBoard(), 'rw-strip')
    races.dataset.key = 'N'
    races.append(el('strong', '', 'N  Freeway races'), el('small', '', 'Rival crews on the N1 and the N14, gate to gate at full speed through the traffic. First across the line takes the purse.'))
    const strips = button('', () => stripBoard(), 'rw-strip')
    strips.dataset.key = 'D'
    const three = zones.list.filter((z) => z.stars >= 3).length
    strips.append(el('strong', '', 'D  Drift and flat-out strips'), el('small', '', `${zones.list.length} strips on real streets, scored to three stars. ${three} with three stars. Ad boards found: ${boards.state.found} of ${boards.state.total}.`))
    const nets_ = button('', () => netBoard())
    nets_.dataset.key = 'U'
    const marked = nets.list.filter((n) => n.standing <= -20).map((n) => n.name)
    nets_.append(el('strong', '', 'U  Crime networks'), el('small', '', 'Five networks, their turf, fronts and feuds. Runs and hits for the ones who trust you.' + (marked.length ? ` Marked by ${marked.join(', ')}.` : '')))
    const loads = button('', () => loadBoard())
    loads.dataset.key = 'T'
    loads.append(el('strong', '', 'T  Cargo & taxi loads'), el('small', '', 'Dagga, cocaine, mushrooms, untaxed smokes & copper cable across town. Big money; if ' + KSS + ' flags you down, run.'))

    // The first job is the taxi trade in the Vaya 16: that has its own part of the board (taxiwork.js).
    const workEntries = sortList([...JOBS.slice(0, 4), ...JOBS.slice(5, 8)]).filter((j) => j.id !== 'taxi' || build.vehicle !== 0).map((j) => {
      const idx = JOBS.indexOf(j)
      return entry(j, idx < 4 ? idx + 1 : idx + 1)
    })
    const ministerJobs = sortList(JOBS.filter((j) => j.category === 'minister')).map((j) => entry(j))
    const extraCrime = sortList(JOBS.filter((j) => j.category === 'crime')).map((j) => entry(j))
    const show = (tab) => jobFilter === 'all' || jobFilter === tab
    const extra = (first) => more.filter((m) => !!m.first === first && m.rows?.length && show(m.tab)).sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).flatMap((m) => [el('h3', 'rw-sec', m.title), ...m.rows])

    // On a tab of a feature's own there is nothing to sort, and other keys work.
    const theirs = more.find((m) => m.label && m.tab === jobFilter)
    const body = [
      bar,
      ...(theirs ? [] : [sorts]),
      ...(jobOffer && (show('work') || show('street') || show('crime')) ? [el('h3', 'rw-sec', 'On your phone'), jobOfferRow()] : []),
      ...extra(true),
      ...(show('minister') && ministerJobs.length ? [el('h3', 'rw-sec', `Minister & Blue-Light Brigade (${ministerJobs.length})`), ...ministerJobs] : []),
      ...(show('crime') && extraCrime.length ? [el('h3', 'rw-sec', `High-Heat SA Crime (${extraCrime.length})`), ...extraCrime] : []),
      ...(show('work') ? [el('h3', 'rw-sec', `Work (${workEntries.length})`), ...workEntries] : []),
      ...(show('races') ? [el('h3', 'rw-sec', 'Races & Strips (5)'), entry(JOBS[4], 5), lap, town, races, strips] : []),
      ...(show('street') ? [el('h3', 'rw-sec', 'Crews, Loads & Black Market (5)'), loads, nets_, ...crews, shop] : []),
      ...extra(false),
      button('Back', closePanel, 'rw-main'),
      el('p', '', 'All crews, units, ministers and firms here are invented. ' + (theirs ? theirs.keys ?? '' : 'Keys H goals, 1–8 and R start an event, L the Street Ladder, G drag nights, V the race of the day, C cups, B race records, S city sprints, N freeway races, D strips, U networks, T cargo loads, 9/0 crews, M black market.')),
    ]
    panel('Jobs', body)
    $('panel').dataset.board = 'all'
  }
  // The taxi & boot loads page (LOADS + CARGO_LOADS): what each pays across town, and which vehicles can carry it.
  function loadBoard() {
    const inv = nightOut?.inv
    const rows = [...LOADS, ...CARGO_LOADS].map((L, n) => {
      const b = button('', () => startLoad(L))
      b.dataset.key = String(n + 1)
      b.append(el('strong', '', `${n + 1}  ${L.name}`))
      const okVehicles = L.vehicles ?? [0]
      const fitsCar = okVehicles.includes(build.vehicle)
      const low = round((L.base + L.per * 1.4) / 100) * 100, high = round((L.base + L.per * 3.0) / 100) * 100
      b.append(el('small', '', L.text.replace('{place}', 'a stop across town')))
      b.append(tags([['pay', `${money(low)}–${money(high)}`], ['', L.drug], ['risk', (L.checks > 1 ? 'Expect patrols' : L.chance > 0.7 ? 'Patrol likely' : 'Patrol may come') + '  ·  run: ' + '★'.repeat(L.heat)]]))
      const why = !fitsCar ? `Drive ${okVehicles.map((id) => FLEET[id]?.name).filter(Boolean).slice(0, 3).join(', ')}${okVehicles.length > 3 ? '…' : ''} (pick it in the garage).` : !GOODS[L.item] ? 'Nobody has that load ready yet.' : !inv ? 'Nobody is loading right now.' : ''
      if (why) { b.disabled = true; b.append(el('small', '', why)) }
      return b
    })
    panel('Cargo & taxi loads', [
      el('p', '', 'High risk, big reward. Haul contraband across town and get paid at the door. Stop for ' + KSS + ' and they search the boot: seized load and docket charges. So run. The drop only opens once the heat is gone.'),
      ...rows,
      button('Back to all jobs', () => jobBoard()),
      button('Close', closePanel, 'rw-main'),
      el('p', '', 'The supplier, the drops and everyone in them are invented. Nothing is shown but the driving.'),
    ])
    $('panel').dataset.board = 'loads'
  }
  function startLoad(L, asked = false) {
    if (job || mission || travelling) return
    if (chase.heat > 0) return say('Nobody loads a car with ' + KSS + ' on you. Lose them first', 4)
    if (!asked && features.first('hold', L, () => startLoad(L, true))) return
    const inv = nightOut?.inv
    if (L.vehicles ? (!L.vehicles.includes(build.vehicle) || !inv || !GOODS[L.item]) : false) return
    if (!L.vehicles) { if (build.vehicle !== 0 || !inv || !GOODS[L.item]) return }
    const to = place(1400 + random() * 1600)
    if (!to) { closePanel(); return say('No drop in range. Try a busier area.') }
    // As much as fits in the boot. Less than half, and the supplier keeps it.
    const n = inv.add(L.item, L.n, build.vehicle)
    if (n < Math.ceil(L.n / 2)) {
      if (n) inv.remove(L.item, n)
      closePanel()
      return say('The boot is too full for the load. Clear it out first (I opens the inventory)', 5)
    }
    // Where along the way a patrol may clock the taxi: one point in the middle of the drive, or two.
    const at = L.checks > 1 ? [0.2 + 0.2 * random(), 0.55 + 0.25 * random()] : [0.3 + 0.35 * random()]
    const km = to.d / 1000
    begin({ id: L.id, name: L.name, kind: 'run', pace: 11 }, {
      stops: [[to.name, to.x, to.z]], limit: 90 + (to.d * 3) / 11,
      pay: round(((L.base + L.per * km) * (n / L.n)) / 10) * 10,
      text: L.text.replace('{place}', to.name) + (n < L.n ? ` (${n} of ${L.n} fitted)` : ''),
      load: { ...L, n, from: to.d, at, flagged: 0, ran: false },
    })
    closePanel()
    say(job.text, 7)
  }
  // A loaded taxi on its way: the check points, a patrol flagging it down, and running from it.
  function loadFrame(d) {
    const L = job?.load
    if (!L || job.routing) return
    if (L.at.length && 1 - d / max(1, L.from) >= L.at[0]) {
      L.at.shift()
      if (chase.heat <= 0 && !bust && !wreck && random() < L.chance) {
        chase.raise(1)
        L.flagged = clock
        say(KSS + ' patrol has clocked the taxi. Blue lights: pull over. They will search it and find the ' + L.drug.toLowerCase() + '. Run.', 6)
      }
    }
    // Driving on with a unit close is failing to stop: they call it in, and it is the load's stars.
    if (L.flagged && !L.ran && chase.heat > 0) {
      for (const u of chase.units) {
        if (hypot(u.car.x - car.x, u.car.z - car.z) > 55 || car.speed < 8) continue
        L.ran = true
        chase.raise(max(0, L.heat - floor(chase.heat)), max(5, L.heat))
        seenDoing(L.heat)
        say('Failing to stop with a loaded taxi. ' + KSS + ' calls it in', 4)
        break
      }
    }
  }
  // The black market: goods that need a street name to be offered, paid from the wallet.
  function market(note = '') {
    const rows = fame.market.map((g) => {
      const b = button('', () => {
        const r = fame.buy(g.id, wallet)
        if (r.ok) {
          cue('market-bought')
          if (g.id === 'scanner') stage.scanner = fame.scanner
          return market(`${g.name} bought.` + (g.id === 'scanner' ? ' Switch it on and off in the pause menu.' : ''))
        }
        if (r.reason === 'level') { cue('market-refused'); return market(`Nobody sells that to a ${fame.title}. Come back as ${r.need}.`) }
        if (r.reason === 'cash') return market(`${money(g.price)} needed, ${money(max(0, g.price - cash()))} short.`)
      })
      b.disabled = g.owned
      b.append(el('strong', '', `${g.name}   ·   ${g.owned ? 'yours' : money(g.price)}`), el('small', '', g.text))
      if (!g.owned && !g.open) b.append(el('small', '', 'Not offered until your street name is ' + ['Nobody', 'Known at the rank', 'Street name', 'Wanted', 'Most wanted', 'Kasi legend'][g.level] + '.'))
      return b
    })
    panel('Black market', [
      el('p', '', `Your street name: ${fame.title}` + (fame.next ? `. ${fame.next.need} points to ${fame.next.title}.` : '.') + ` Cash: ${money(cash())}.`),
      ...(note ? [el('p', '', note)] : []),
      ...rows,
      ...(fame.owns('pistol') ? [button('A box of 30 rounds   ·   ' + money(450), () => {
        const r = guns.buyAmmo(wallet)
        market(r.ok ? 'Thirty rounds. Shooting puts you on the docket for good.' : r.reason)
      })] : []),
      button('Back to jobs', () => jobBoard()),
      button('Close', closePanel, 'rw-main'),
      el('p', '', 'Invented goods from invented sellers.'),
    ])
    $('panel').dataset.board = 'market'
  }
  function bigMap() {
    mapOpen = true
    const c = el('canvas')
    c.width = 900
    c.height = 760
    const list = el('div', 'rw-places'), sidebar = el('div','rw-sidebar')
    const search = el('input')
    search.type = 'search'
    search.placeholder = 'Find a suburb, a shop, petrol'
    search.setAttribute('aria-label', 'Find a place')
    const label = el('small', '', job || mission ? 'Travel is locked during a job' : 'Choose a place to fast travel')
    const pin = el('div', 'rw-pin')
    const map = el('div', 'rw-overview')
    map.append(c, pin)
    // Two ways to use a place: go there now, or have the sat-nav take you (a click on the map works too).
    // Online adds a 3rd mode: MP Race Pin to drop 1-5 custom checkpoints and launch a street race.
    let navMode = !!(job || mission), pinMode = false
    const modes = el('div', 'rw-modes'), fast = button('Fast travel', () => mode('fast')), sat = button('Sat-nav', () => mode('sat'))
    const pinBtn = online?.active ? button('MP Race Pin', () => mode('pin')) : null
    const pinBar = el('div', 'rw-modes mp-pin-bar')
    const hostPinBtn = button('Host Custom Race', () => {
      const ar = features.get('mparena')
      if (!ar || ar.customPins.length < 2) return say('Click at least 1 checkpoint on the map first', 2.5)
      closePanel()
      ar.openHostRacePanel(ar.customPins)
    }, 'rw-main')
    const clearPinBtn = button('Clear Pins', () => { features.get('mparena')?.clearCustomPins?.(); syncPinBar(); paint() })
    pinBar.append(hostPinBtn, clearPinBtn)
    const syncPinBar = () => {
      const n = features.get('mparena')?.customPins?.length ?? 0
      pinBar.hidden = !(online?.active && (pinMode || n >= 2))
      hostPinBtn.disabled = n < 2
      hostPinBtn.textContent = n >= 2 ? `Host Custom Race (${n - 1} pt${n > 2 ? 's' : ''})` : 'Host Custom Race'
    }
    const clear = button('Clear sat-nav route', () => { gpsDest = null; beacon.visible = !!job && beacon.visible; if (!job) $('route').hidden = true; closePanel() })
    clear.hidden = !gpsDest
    modes.append(fast, sat, ...(pinBtn ? [pinBtn] : []))
    function mode(which) {
      const m = typeof which === 'string' ? which : (which ? 'sat' : 'fast')
      navMode = m === 'sat'
      pinMode = m === 'pin' && !!online?.active
      fast.setAttribute('aria-pressed', String(m === 'fast'))
      sat.setAttribute('aria-pressed', String(m === 'sat'))
      pinBtn?.setAttribute('aria-pressed', String(pinMode))
      for (const b of list.querySelectorAll('button')) b.setAttribute('aria-disabled', String(m === 'fast' && (!!job || !!mission || !!heldNow())))
      label.textContent = pinMode
        ? 'Click the map to drop 1–5 race checkpoints from your car, then Host Custom Race'
        : navMode
          ? (job || mission ? 'The sat-nav takes you there after this job' : 'Choose a place, or click the map, for the sat-nav')
          : job || mission ? 'Travel is locked during a job' : heldNow() ? 'No fast travel now. ' + heldNow() + '.' : 'Choose a place to fast travel'
      label.classList.toggle('shut', m === 'fast' && !job && !mission && !!heldNow())
      syncPinBar()
    }
    mode(navMode ? 'sat' : 'fast')
    function guide(name, x, z) {
      gpsDest = { name, x, z }
      gpsPlan()
      features.get('mpsocial')?.onGpsSet?.(name, x, z)
      closePanel()
      say('Sat-nav  ·  ' + name, 3)
    }
    c.onclick = (e) => {
      const px = (e.offsetX * c.width) / c.clientWidth, py = (e.offsetY * c.height) / c.clientHeight
      const wx = px / k + x0, wz = -((c.height - py) / k + y0)
      if (pinMode) {
        const count = features.get('mparena')?.addCustomPin?.(wx, wz) ?? 0
        syncPinBar()
        paint()
        if (count >= 2) say(`Race checkpoint #${count - 1} placed (${count >= 6 ? 'max 5' : 'click for more or Host'})`, 2)
        return
      }
      if (!navMode) return
      guide('the pin on the map', wx, wz)
    }
    // What is on the map: the switches stay as he left them (viewprefs.js).
    const layers = el('details', 'rw-layers'), sum = el('summary', ''), chips = el('div', '')
    const every = button('', () => { viewPrefs.showAll(viewPrefs.hidden > 0); layered() })
    const marks_ = LAYERS.map((l) => { const b = button(l.name, () => { viewPrefs.show(l.id, !viewPrefs.shows(l.id)); layered() }); chips.append(b); return [l, b] })
    chips.append(every)
    layers.append(sum, chips)
    function layered(draw = true) {
      for (const [l, b] of marks_) b.setAttribute('aria-pressed', String(viewPrefs.shows(l.id)))
      sum.textContent = 'On the map' + (viewPrefs.hidden ? '  ·  ' + viewPrefs.hidden + ' hidden' : '')
      every.textContent = viewPrefs.hidden ? 'Show everything' : 'Hide everything'
      if (draw) paint()
    }
    layered(false)
    sidebar.append(modes, pinBar, label, layers, search, list, clear)
    async function travel(p) {
      if (job || mission || travelling || stays() || inCells()) return
      travelling = true
      const prev = {x:car.x,z:car.z}
      panel('Travelling to ' + p[0], [travelStrip()])
      const arrived = await arrive(p[2], -p[3], p[4])
      if (!arrived) await arrive(prev.x, prev.z)
      travelling = false
      if (!running) return
      closePanel()
      say(arrived ? p[0] : 'No street at that location. Returned to your starting point.')
    }
    function populate() {
      const q = search.value.trim().toLowerCase()
      list.replaceChildren()
      const seen = new Set()
      pin.hidden = true
      // What is his comes first: home, a lock-up.
      for (const p of features.gather('places')) if (p.name.toLowerCase().includes(q)) {
        const item = button('', () => (navMode ? guide(p.name, p.x, p.z) : travel([p.at ?? p.name, '', p.x, -p.z, p.h])), 'mine')
        item.append(el('strong', '', p.name), el('small', '', p.note ?? ''))
        item.setAttribute('aria-disabled', String(!navMode && (!!job || !!mission || !!heldNow())))
        list.append(item)
      }
      // Shops, petrol and whatever else a feature can point at (features.js find): always by sat-nav, the nearest first.
      for (const f of features.gather('find', q)) {
        const item = button('', () => guide(f.name, f.x, f.z), 'rw-found')
        item.append(el('strong', '', f.name), el('small', '', f.note ?? ''))
        item.onmouseenter = item.onfocus = () => { pin.hidden = false; pin.style.left = (X(f.x) * 100 / c.width) + '%'; pin.style.top = (Y(-f.z) * 100 / c.height) + '%' }
        list.append(item)
      }
      for (const p of (q ? manifest.places.concat(manifest.pois) : manifest.places)) {
        if (!p[0] || !p[0].toLowerCase().includes(q) || seen.has(p[0])) continue
        seen.add(p[0])
        const item = button(p[0], () => (navMode ? guide(p[0], p[2], -p[3]) : travel(p)))
        item.setAttribute('aria-disabled', String(!navMode && (!!job || !!mission || !!heldNow())))
        item.onmouseenter = item.onfocus = () => {
          pin.hidden = false
          pin.style.left = (X(p[2]) * 100 / c.width) + '%'
          pin.style.top = (Y(p[3]) * 100 / c.height) + '%'
        }
        list.append(item)
        if (seen.size === 80) break
      }
      if (!list.children.length) list.append(el('p','','No matching places'))
      list.scrollTop = 0
    }
    search.oninput = populate
    search.onkeydown = e => {
      if (e.code === 'Enter') list.querySelector('button')?.click()
    }
    panel('Gauteng', [map, sidebar, button('Back', closePanel, 'rw-main')])
    populate()
    const g = c.getContext('2d'), b = manifest.range
    const x0 = b[0] * TILE, x1 = (b[2] + 1) * TILE, y0 = b[1] * TILE, y1 = (b[3] + 1) * TILE
    const k = min(c.width / (x1 - x0), c.height / (y1 - y0))
    const X = (x) => (x - x0) * k, Y = (y) => c.height - (y - y0) * k
    const paint = () => {
    const skip = viewPrefs.skip
    g.fillStyle = '#0a111b'
    g.fillRect(0, 0, c.width, c.height)
    const path = (flat) => {
      g.beginPath()
      for (let i = 0; i < flat.length; i += 2) g[i ? 'lineTo' : 'moveTo'](X(flat[i]), Y(flat[i + 1]))
    }
    g.fillStyle = '#121d2b'
    for (const r of overview.boundary ?? []) { path(r); g.fill() }
    g.fillStyle = '#1f4a5c'
    for (const r of overview.water) { path(r); g.fill() }
    for (const pass of [3, 2, 1, 0])
      for (const [kind, , flat] of overview.roads) {
        if (kind !== pass) continue
        path(flat)
        g.strokeStyle = ['#ffce38', '#f0a35a', '#b9c2cf', '#5d6b7d'][kind]
        g.lineWidth = [1.6, 1.3, 0.8, 0.4][kind]
        g.stroke()
      }
    g.font = '700 20px Space, sans-serif'
    g.fillStyle = '#fff'
    g.lineWidth = 5
    g.strokeStyle = '#061020'
    const labels = []
    for (const p of manifest.places.filter((p) => p[1] === 'city' || p[1] === 'town').slice(0, 40)) {
      const x = X(p[2]) + 8, y = Y(p[3]) - 4
      if (labels.some(([u,v]) => abs(x-u) < 151 && abs(y-v)<23)) continue
      labels.push([x,y])
      g.strokeText(p[0], x,y)
      g.fillText(p[0], x,y)
    }
    // Carjacking hotspots: the police station's ground, darker the more cases it reported.
    if (viewPrefs.shows('law')) for (const h of hotspots.list) {
      const x = X(h.x), y = Y(-h.z), r = abs(X(h.x + HOT_REACH) - x)
      g.fillStyle = `rgba(214, 40, 40, ${0.12 + 0.28 * h.danger})`
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
    }
    // Crime networks: a faint disc in the network's colour over each suburb it holds, and the fronts found.
    if (viewPrefs.shows('crews')) for (const h of nets.holdings) {
      const x = X(h.x), y = Y(-h.z), r = max(3, abs(X(h.x + 900) - x))
      g.globalAlpha = 0.16
      g.fillStyle = NET[h.network].colour
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
    }
    g.globalAlpha = 1
    const diamond = (x, y, r) => { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.fill() }
    if (viewPrefs.shows('crews')) for (const f of nets.fronts) if (nets.known(f.id)) {
      const x = X(f.x), y = Y(-f.z)
      g.fillStyle = '#080e17'; diamond(x, y, 9)
      g.fillStyle = NET[f.network].colour; diamond(x, y, 6)
    }
    // Hideouts, with their suburb.
    g.font = '700 15px Space, sans-serif'
    if (viewPrefs.shows('homes')) for (const h of hide.spots) {
      const x = X(h.x), y = Y(-h.z)
      g.fillStyle = '#080e17'
      g.fillRect(x - 7, y - 7, 14, 14)
      g.fillStyle = hide.colourOf(h.id)
      g.fillRect(x - 5, y - 5, 10, 10)
      g.lineWidth = 4
      g.strokeText(h.place, x + 10, y + 5)
      g.fillText(h.place, x + 10, y + 5)
    }
    if (job?.stops) {
      const [,x,z] = job.stops[job.step]
      g.fillStyle = '#ffce38'
      g.beginPath()
      g.arc(X(x), Y(-z), 9, 0, 7)
      g.fill()
    }
    g.save()
    features.run('map', g, { X, Y, k, path, width: c.width, height: c.height }, skip)
    g.restore()
    for (const m of features.gather('marks', undefined, undefined, skip)) if (m.map !== false) {
      g.fillStyle = m.colour
      g.beginPath()
      g.arc(X(m.x), Y(-m.z), (m.r ?? 4) + 1, 0, 7)
      g.fill()
    }
    // Live roaming vehicles across Gauteng (constantly driving real overview roads).
    if (viewPrefs.shows('cars')) for (const rv of roamers) {
      g.fillStyle = '#4f9dff'
      g.beginPath()
      g.arc(X(rv.x), Y(-rv.z), 4.5, 0, 7)
      g.fill()
    }
    if (rallyPin && clock < rallyPin.until) {
      g.fillStyle = '#45ffd0'
      g.beginPath()
      g.arc(X(rallyPin.x), Y(-rallyPin.z), 8, 0, 7)
      g.fill()
    }
    g.fillStyle = '#31eac4'
    g.beginPath()
    g.arc(X(car.x), Y(-car.z), 6, 0, 7)
    g.fill()
    }
    paint()
  }
  // F9 records a clip of the game with its sound (cliprec.js), up to three minutes, saved as an MP4.
  let clip = null, clipRun = 0
  async function recordClip() {
    if (clip?.recording) {
      const run = clipRun
      say('Saving the clip…', 2)
      const file = await clip.stop()
      if (run !== clipRun) return
      $('rec').hidden = true
      if (file) { saveClip(file); say(`Clip saved: ${Math.round(file.seconds)} s, ${(file.blob.size / 1048576).toFixed(1)} MB`, 4) }
      else say('The clip could not be saved', 3)
      return
    }
    clip ??= createClipRecorder({ canvas: renderer.domElement, audio, onLimit: () => recordClip() })
    try {
      if (!(await clip.start())) return say('This machine cannot record video', 3)
    } catch (e) {
      console.warn('clip', e)
      return say('This machine cannot record video', 3)
    }
    clipRun++
    $('rec').hidden = false
    say('Recording: F9 again to stop', 2.5)
  }
  function nextWeather(kind) {
    if (!weather) return
    weather.set(kind ?? WEATHER[(WEATHER.indexOf(weather.kind) + 1) % WEATHER.length])
    weatherTimer = 240
    say('Weather: ' + weather.kind)
  }

  // ---- sound ------------------------------------------------------------------------------------
  // Effects, chase tension and unit radio lines with subtitles (soundstage.js). Safe without audio.
  // Sbu's street name (reputation.js): what escapes, busts and hot jobs have made of him. It pays
  // nothing; it decides what the black market sells, and the scanner bought there is what puts KSS
  // and the private firms' radio traffic on the air.
  const stage = createSoundstage({ audio, sound, host: root, scanner: fame.scanner, rep: fame.level, chaseMusic: true, musicEnabled: () => musicEnabled() })
  // The sat-nav (satnav.js): Mavis reads out the turns of whatever route is up (a job's, a race's, or a
  // place picked on the Tab map) and has views on the driving. Her recorded clips are soundstage lines
  // gps-*; where one is missing the system's speech voice reads it, and the box shows it either way.
  // localStorage kassie-satnav: 'off' silences her and hides the box, 'quiet' keeps the box only.
  const gpsMode = (() => { try { return localStorage.getItem('kassie-satnav') || 'on' } catch { return 'on' } })()
  const satnav = createSatnav({ rating: () => { try { return localStorage.getItem('kassie-voice-rating') || 'strong' } catch { return 'strong' } } })
  const speech = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null
  let gpsSeen = null, gpsJob = null, gpsLineUntil = 0, gpsDest = null, gpsReplanned = false, islandAt = -9
  function gpsSpeak(text) {
    if (!speech || !sound() || gpsMode !== 'on') return
    const voices = speech.getVoices()
    if (!voices.length) return
    const british = voices.filter((v) => /en[-_]GB/i.test(v.lang))
    const v = british.find((v) => /female|fiona|kate|serena|libby|sonia|hazel|susan|martha/i.test(v.name)) ?? british[0] ?? voices.find((v) => /^en/i.test(v.lang))
    const u = new SpeechSynthesisUtterance(text)
    if (v) u.voice = v
    u.lang = v?.lang ?? 'en-GB'
    // Prim and a touch high, a little brisk: the voice she would have if she had one.
    u.pitch = 1.3; u.rate = 1.04; u.volume = 0.9
    speech.cancel()
    speech.speak(u)
  }
  function gpsSay(line) {
    if (!line || gpsMode === 'off' || !gpsSeen) return
    $('gps-line').textContent = line.text
    gpsLineUntil = clock + max(3.5, line.text.length * 0.075)
    if (gpsMode !== 'on') return
    // Rank 1: a GPS line never talks over one in progress (a chapter's intro, a bust); the screen still shows it.
    if ((stage.busy ?? 0) > 0) return
    if (stage.scene(line.id, { rank: 1 }) === undefined) gpsSpeak(line.text)
  }
  // Something the street hears about. Returns the result, after saying any change of name.
  function noted(name, detail) {
    const r = fame.note(name, detail)
    features.run('noted', name, detail)
    if (!r) return null
    stage.rep = r.level
    if (r.up || r.down) {
      cue(r.up ? 'rep-up' : 'rep-down')
      say(`Street name: ${r.title}`, 5, { level: 'story' })
      if (r.up) cards.honour(r.title, 'Street name', 'gold')
    }
    return r
  }
  let voice = audio ? createEngineVoice(audio, { electric: isElectricVehicle(build.vehicle) }) : null
  const triggerBackfire = (power = 1) => {
    exhaustPop = max(exhaustPop, clamp(power, 0.3, 1.3))
    emitBackfireFlash(power)
    if (sound() && !paused && !travelling && !isElectricVehicle(build.vehicle)) voice?.pop(power)
  }
  function thump(strength) {
    if (!audio || !sound()) return
    const o = audio.createOscillator(), g = audio.createGain()
    o.frequency.value = 90
    o.frequency.exponentialRampToValueAtTime(34, audio.currentTime + 0.18)
    g.gain.value = min(0.3, 0.05 + strength * 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.25)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.26)
  }
  // Crash debris: masonry, glass and trim thrown from the point of impact. Purely visual.
  const rubbleMat = new THREE.MeshStandardMaterial({ roughness: 0.85 })
  const rubble = createStreetDebris(rubbleMat, low)
  const chips = [], chipMatrix = new THREE.Matrix4(), chipTurn = new THREE.Quaternion(), chipEuler = new THREE.Euler(), chipAt = new THREE.Vector3(), chipSize = new THREE.Vector3()
  const MASONRY = [0xb9ad98, 0x9a4f3a, 0x8f9196, 0xd9cfb8, 0x6f7479, 0x7c4636].map((h) => new THREE.Color(h))
  const TRIM = [0x15171a, 0xd82a1e, 0xe9ecef, 0x9fc4d6, 0x2a2d33].map((h) => new THREE.Color(h))
  let chipNext = 0
  chipMatrix.makeScale(0, 0, 0)
  for (let i = 0; i < rubble.count; i++) { rubble.setMatrixAt(i, chipMatrix); rubble.setColorAt(i, MASONRY[0]) }
  scene.add(rubble)
  function burst(x, z, nx, nz, strength, palette = MASONRY, y = ground(x, z), many = 1) {
    const n = min(low ? 8 : 34, floor(4 + strength * 1.6)) * many
    for (let i = 0; i < n; i++) {
      const slot = chipNext++ % rubble.count, a = random() * 6.283, out = 1.5 + random() * strength * 0.28
      const old = chips.findIndex((c) => c.slot === slot)
      if (old >= 0) chips.splice(old, 1)
      chips.push({
        slot, x: x + (random() - 0.5) * 1.6, y: y + 0.3 + random() * 1.9, z: z + (random() - 0.5) * 1.6, g: y,
        vx: nx * out + cos(a) * 2.2, vy: 1.5 + random() * (2.5 + strength * 0.22), vz: nz * out + sin(a) * 2.2,
        rx: random() * 6, ry: random() * 6, spin: (random() - 0.5) * 14, size: 0.45 + random() * 1.25, life: 16 + random() * 10,
      })
      rubble.setColorAt(slot, palette[floor(random() * palette.length)], palette === TRIM)
    }
    rubble.instanceColor.needsUpdate = true
  }
  function drawRubble(dt) {
    if (!chips.length) return
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i]
      if (c.y > c.g + 0.08 || c.vy > 0) {
        c.vy -= 9.8 * dt
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt
        c.rx += c.spin * dt; c.ry += c.spin * 0.7 * dt
        // Thrown off a deck, a chip falls on to the ground beneath.
        if (c.y < c.g + 0.08) { const g = ground(c.x, c.z); if (g < c.g - 1) c.g = g }
        if (c.y < c.g + 0.08) { c.y = c.g + 0.08; c.vy = c.vy < -2 ? -c.vy * 0.32 : 0; c.vx *= 0.55; c.vz *= 0.55; c.spin *= 0.4 }
      }
      c.life -= dt
      const fade = min(1, c.life / 2)
      chipEuler.set(c.rx, c.ry, 0)
      chipSize.setScalar(max(0.0001, c.size * fade))
      rubble.setMatrixAt(c.slot, chipMatrix.compose(chipAt.set(c.x, c.y, c.z), chipTurn.setFromEuler(chipEuler), chipSize))
      if (c.life <= 0) chips.splice(i, 1)
    }
    rubble.instanceMatrix.needsUpdate = true
  }
  function bump(strength) {
    cue('crash', { strength })
    for (const n of zones.event('crash', { strength })) stripNews(n)
    if (strength > 7) gpsSay(satnav.event('crash'))
    shake = min(1, shake + strength * 0.05)
    if (strength > 3) thump(strength)
  }
  const sirenUnits = []
  function soundFrame() {
    const live = sound() && !paused && !travelling
    let nearest = Infinity, firmNear = Infinity, firm = null
    for (const u of chase.units) {
      const d = hypot(u.car.x - car.x, u.car.z - car.z)
      if (d < nearest) nearest = d
      // The private firm of the nearest firm car: a recovery truck or an armed-response bakkie.
      if (u.firm && d < firmNear) { firmNear = d; firm = u.firm }
    }
    // Each unit's siren: how far, how fast it closes in (for doppler) and on which side (for pan).
    // Reuse the array and slots to avoid per-frame allocations during chases.
    const units = sirenUnits
    let un = 0
    for (const u of chase.units) {
      const dx = u.car.x - car.x, dz = u.car.z - car.z, d = hypot(dx, dz) || 1
      const o = (units[un++] ??= {})
      o.kind = u.kind; o.distance = d
      o.closing = -((u.car.vx - car.vx) * dx + (u.car.vz - car.vz) * dz) / d
      o.side = (dx * cos(car.h) + dz * sin(car.h)) / d
    }
    // KSS cars that are somebody's (actors.js), and the light on the player's own dash.
    for (const a of actors.list) if (a.siren && a.dist < 420) {
      const dx = a.car.x - car.x, dz = a.car.z - car.z, d = hypot(dx, dz) || 1, o = (units[un++] ??= {})
      o.kind = 'patrol'; o.distance = d
      o.closing = -((a.car.vx - car.vx) * dx + (a.car.vz - car.vz) * dz) / d
      o.side = (dx * cos(car.h) + dz * sin(car.h)) / d
    }
    if (escort.siren) { const o = (units[un++] ??= {}); o.kind = escort.siren; o.distance = 24; o.closing = 0; o.side = 0 }
    // The convoy's lead car has a siren of its own.
    const lead = vip.cars[0]
    if (lead) {
      const dx = lead.x - car.x, dz = lead.z - car.z, d = hypot(dx, dz) || 1, lvx = sin(lead.h) * lead.speed, lvz = -cos(lead.h) * lead.speed
      const o = (units[un++] ??= {})
      o.kind = 'vip'; o.distance = d
      o.closing = -((lvx - car.vx) * dx + (lvz - car.vz) * dz) / d
      o.side = (dx * cos(car.h) + dz * sin(car.h)) / d
    }
    units.length = un
    let crowd = Infinity
    for (const z of unrest?.zones ?? []) crowd = min(crowd, hypot(z.x - car.x, z.z - car.z))
    stage.frame({
      units, crowd,
      on: live, heat: chase.heat, speed: car.speed, near: nearest < 260, distance: nearest, seen: chase.seen,
      skid: car.slide, slip: car.slip, air: chase.air.on, night: weather?.night ?? 0, wet: weather?.wetness ?? 0, fleeing: walkers.fleeing, people: walkers.count,
      scanner: tuned('scanner', fame.scanner), firm: firmNear < 300 ? firm : null, rep: fame.level, dt: env.dt || 0.016,
      // The car itself: rubbing along another car or a wall, and a split tank or a smoking engine hissing.
      scrape: rubbing, leak: clamp(worse.leak * 20 + worse.smoke * 0.4, 0, 1),
    })
    rubbing = max(0, rubbing - (env.dt || 0.016) * 4)
    if (chase.heat > 0) hotPeak = max(hotPeak, chase.heat)
    if (wasHot > 0 && chase.heat === 0 && !chase.busted && !wreck) {
      cue('escaped')
      noted('escaped', { peak: hotPeak })
      guild.progressGoal('escapes', 1)
      const eb = escapeBonus(hotPeak, { mult: streetMult.mult, clean: !wreck && !chase.busted })
      if (eb.cash > 0) {
        streetMult.hit('escape', 0)
        tactical.reduceCooldown(eb.cooldownCut)
        pay(eb.cash, eb.label)
        showCallout(eb.label, `+${money(eb.cash)} · -${eb.cooldownCut}s tech`, eb.stars >= 5 ? 'purple' : 'mint', 2.8)
        playToneFX('streak')
        punch(0.32, 0.06)
      }
      bankBounty()
      filed('escaped', { peak: hotPeak })
    }
    if (chase.heat === 0) hotPeak = 0
    wasHot = chase.heat
    if (!voice) return
    const on = sound() && !paused && !travelling
    const electric = isElectricVehicle(build.vehicle)
    const onGridRev = !!gridState?.onGrid
    const voicePitch = FLEET[build.vehicle]?.voice ?? 1
    const shiftCut = car.shift > 0.25 ? 1 : 0
    const rainGain = weather ? 0.05 * weather.wetness * (weather.kind === 'rain' || weather.kind === 'storm' ? 1 : 0) : 0
    voice.update({
      rpm: onGridRev ? gridState.rpm : (car.rpm ?? 0.12),
      gear: onGridRev ? 1 : (car.gear ?? 1),
      gas: car.gas ?? 0,
      speed: car.speed,
      spool: car.spool ?? 0,
      fire: !!car.fire,
      surge: (car.surge ?? 0) > 0,
      voicePitch,
      electric,
      slowmo: slowmoScale,
      shiftCut,
      damage: car.damage ?? 0,
      dead: !!worse.dead,
    }, { on, rainGain })
  }

  // ---- input ------------------------------------------------------------------------------------
  const down = (...list) => list.some((k) => keys.has(k))
  // nightlife.js and netplay.js (dev-tools session), made after the gun below; tripFilter: the canvas filter set.
  let nightOut = null, netplay = null, worldEvents = null, tripFilter = '', visions = null, seenHigh = 0, zakesIn = 100, zakesText = null
  let farewell = null // farewell.js, once Sbu has left Gauteng
  let cutting = null // a crew cut scene: 'waiting' for a calm moment, then the playing scene (crewScene)
  function onKey(e) {
    if (e.type === 'keyup') {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') steerKeys.release(-1)
      else if (e.code === 'KeyD' || e.code === 'ArrowRight') steerKeys.release(1)
      else if (e.code === 'BracketRight') carLights.releaseBrights()
      leaning.delete(e.code)
      return keys.delete(e.code)
    }
    if (farewell || cutting?.done) return
    if (document.getElementById('overlay')?.hidden === false) {
      if (e.code === 'Escape' && !e.repeat) document.getElementById('close')?.click()
      return
    }
    if (travelling) { if (e.code === 'Tab') e.preventDefault(); return }
    // A shop, a stop, a venue or the paper has the screen: the world's keys wait for it to close.
    if (paused && $('panel').hidden && $('customizer').hidden) return
    if (e.repeat) return
    if (e.target.tagName === 'INPUT' && !['Escape','Tab'].includes(e.code)) return
    const booked = inCells()
    const cellsLocked = booked && !$('panel').hidden && $('panel').dataset.board === 'cells'
    if (e.code === 'Escape') {
      if (features.get('mpsocial')?.chatOpen) { features.get('mpsocial').closeChat(); return }
      if (toyWheel.open) return closeToyWheel()
      if (!$('customizer').hidden) return closeCustomizer()
      if (cellsLocked) return
      return $('panel').hidden ? pauseMenu() : closePanel()
    }
    if (e.code === 'F3') { e.preventDefault(); closeToyWheel(); if (!$('customizer').hidden) return closeCustomizer(); if (booked) return; return openCustomizer() }
    if (e.code === 'Tab') {
      e.preventDefault()
      closeToyWheel()
      if (booked) return
      return mapOpen ? closePanel() : bigMap()
    }
    if (!$('panel').hidden) {
      if (isArrow(e.code)) { e.preventDefault(); return void navigate($('panel'), e.code) }
      // On a job board the numbers and letters press the entry that shows them.
      if (/^(Digit\d|Key[A-Z])$/.test(e.code) && !job && $('panel').dataset.board) {
        const b = [...$('panel').querySelectorAll('button')].find((x) => x.dataset.key === e.code.slice(-1))
        if (b) { if (!b.disabled) b.click(); return }
      }
      if (e.code === 'KeyJ' && !cellsLocked) closePanel()
      return
    }
    if (toyWheel.open) {
      if (e.code === 'Backquote') { e.preventDefault(); closeToyWheel(); return }
      const m = /^Digit([1-8])$/.exec(e.code)
      if (m) { e.preventDefault(); fireToySlice(Number(m[1]) - 1); return }
    }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
    if (!paused && freeKeyDown(e)) return
    // When online, U opens the Online Hub (with Roster, Modes & Go Offline); offline U toggles online directly via netplay.
    if (!paused && e.code === 'KeyU' && online?.active) { features.get('mpsocial')?.openHub?.(); return }
    // I the pockets and boot, 4 walk in / buy / tip; 5-8 car dances (solo or online), 9 fair game, 0 a dance-off (online).
    if (!paused && (nightOut?.key(e) || netplay?.key(e))) return
    const soloIdx = SOLO_DANCE_KEYS.indexOf(e.code)
    if (!paused && !netplay?.online && soloIdx >= 0) { triggerSoloDance(soloIdx); return }
    if (will.call && !paused && /^Digit[123]$/.test(e.code)) return answerCall(e.code.slice(-1) - 1)
    if (prompts.asking && !paused && /^Digit[123]$/.test(e.code)) return void prompts.answer(e.code.slice(-1) - 1)
    if (!paused && features.first('key', e)) return
    if (e.code === 'KeyC') { cam = (cam + 1) % 4; camPos.set(0,0,0); camFeel.reset(); say(CAMERAS[cam] + ' camera', 1.6, { key: 'cam' }) }
    else if (e.code === 'Digit1') triggerGadget()
    else if (e.code === 'Digit2') honkHoot()
    else if (e.code === 'Digit3') moments.key(e)
    else if (e.code === 'Digit0') whistle()
    else if (e.code === 'KeyN') zoom = (zoom + 1) % 3
    else if (e.code === 'KeyJ') jobBoard()
    else if (e.code === 'F4') empirePanel()
    else if (e.code === 'F6') guildPanel()
    else if (e.code === 'F7') modPanel()
    else if (e.code === 'F8') { e.preventDefault(); willPanel() }
    else if (e.code === 'KeyB') cycleSignals()
    else if (e.code === 'KeyZ') answer('fine')
    else if (e.code === 'KeyX') answer('bribe')
    else if (e.code === 'KeyG') giveAtRobot()
    else if (e.code === 'KeyQ') { if (chase.heat > 0) callContact('dispatcher', 'Q'); else cases.dispatcher('Q') }
    else if (e.code === 'Enter' && keysFree() && !(e.composedPath?.()[0] ?? e.target)?.closest?.('input, textarea, button, select')) guns.trigger()
    else if (e.code === 'KeyE') callContact('clerk', 'E')
    else if (e.code === 'KeyK') nextWeather()
    else if (e.code === 'F9') recordClip()
    else if (e.code === 'KeyT') { if (staying()) return; passTime(3); say(calendar.label + '  ·  ' + clockOf(hours), 4, { key: 'time' }) }
    else if (e.code === 'KeyR') { visions?.wake('left'); callBack() }
    else if (e.code === 'KeyH') pauseMenu()
    else if (e.code === 'KeyV') photoMode()
    else if (e.code === 'KeyY' && online?.active && online?.event) {
      if (features.get('mpsocial')?.toggleChat?.()) return
      const text = CALLOUTS[calloutIdx++ % CALLOUTS.length]
      const stamp = online.mapStamp ?? null
      if (stamp) online.event({ map: stamp, type: 'callout', text, x: round(car.x), z: round(car.z) })
      else say('Callout ready once online world connects', 2)
    }
    else if (e.code === 'F2') {
      controls.telemetry = !controls.telemetry
      persistControls()
      $('telemetry').hidden = !controls.telemetry
      say(controls.telemetry ? 'Telemetry HUD on' : 'Telemetry HUD off', 2)
    }
    else if (e.code === 'Backquote') { e.preventDefault(); toggleToyWheel() }
    else if (e.code === 'Digit4' && offerCue?.id === 'venue' && offerVenueKerb) honkHoot()
    else if (e.code === 'BracketRight') triggerBrights(true)
    else if (e.code === 'Semicolon') tapHazards()
    else if (e.code === 'Slash') triggerShunt()
    else if (e.code === 'Comma') triggerFlamePurge()
    else if (e.code === 'Minus') { const sgn = carLights.toggleSignal(-1, car.h); say(sgn ? 'Left indicator' : 'Indicator off', 1.1, { key: 'sig' }) }
    else if (e.code === 'Equal') { const sgn = carLights.toggleSignal(1, car.h); say(sgn ? 'Right indicator' : 'Indicator off', 1.1, { key: 'sig' }) }
    else if (e.code === 'KeyL') {
      const r = slowmo.press()
      if (!r.on && r.reason) say(r.reason === 'empty' ? 'Slow motion: drift, jump and drive on the edge to fill the meter' : 'No slow motion in a race, a job or a story drive', 3)
    }
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') steerKeys.press(-1)
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') steerKeys.press(1)
    keys.add(e.code)
  }
  const onBlur = () => { keys.clear(); steerKeys.clear(); carLights.releaseBrights(); closeToyWheel() }
  const onHide = () => { if (!farewell && !travelling && document.hidden && !paused && $('panel').hidden) pauseMenu() }
  // Fullscreen can take Esc for itself (game.js asks for the keyboard lock, which not every browser gives):
  // leaving fullscreen with no key or click the page saw was that Esc, so the world pauses as Esc would.
  let inputAt = 0
  const onInput = () => { inputAt = performance.now() }
  const onFull = () => {
    if (document.fullscreenElement || performance.now() - inputAt < 400) return
    if (!farewell && !travelling && running && !paused && $('panel').hidden) pauseMenu()
  }
  let viewW = 1440, viewH = 810
  const onSize = () => {
    const w = root.clientWidth || 1440, h = root.clientHeight || 810
    viewW = w; viewH = h
    if (software) renderer.setPixelRatio(min(1, 640 / w))
    else if (low) renderer.setPixelRatio(min(1, 1040 / w))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', onBlur)
  window.addEventListener('resize', onSize)
  document.addEventListener('visibilitychange', onHide)
  document.addEventListener('fullscreenchange', onFull)
  window.addEventListener('keydown', onInput, true)
  window.addEventListener('pointerdown', onInput, true)

  // ---- signals, marshals and nearby traffic ------------------------------------------------------
  // Signal heads show the state the traffic obeys. During a power cut they are dark and a junction
  // works as a four-way stop. Where a marshal stands, the marshal directs and the lights stay off.
  const marshals = [0, 1, 2].map(() => {
    const group = createMarshal()
    group.visible = false
    group.rotation.order = 'YXZ' // yaw, then pitch/roll: a driven-over marshal tips around his own feet
    scene.add(group)
    return { group, node: null, unit: null, heading: 0, down: false, fall: 0, fallX: 0, fallZ: 0 }
  })
  const commuters = createCommuters(scene, { low, anisotropy: texAniso })
  // Parked cars near the player get the same full models as the traffic, standing unlit, and their
  // stand-in boxes are put away while they are shown.
  const parkedNear = createCommuters(scene, { low, parked: true, limit: low ? 20 : 44, reach: low ? 70 : 95, anisotropy: texAniso })
  const PARKED_MAX = 320
  const parkedView = { n: 0, x: new Float64Array(PARKED_MAX), y: new Float64Array(PARKED_MAX), z: new Float64Array(PARKED_MAX), h: new Float64Array(PARKED_MAX), kind: new Uint8Array(PARKED_MAX), tint: new Uint8Array(PARKED_MAX), v: new Float32Array(PARKED_MAX) }
  const parkedProps = new Array(PARKED_MAX)
  let parkedShown = new Set(), parkedNext = new Set()
  // Minibus taxis hoot: a short double tap as one pulls in for a passenger, and a long blast with
  // a few words when the player's car is in its way.
  let taxiWords = -1e9
  function taxiHorns() {
    for (const h of traffic.honks) {
      const d = hypot(h.x - car.x, h.z - car.z)
      if (d > 60) continue
      if (h.kind === 'rank') cue('rank')
      else if (h.kind === 'car') stage.play('horn-car', clamp(0.8 - d / 90, 0.2, 0.8), 0.95 + random() * 0.1)
      else {
        stage.play('horn-taxi', clamp(0.9 - d / 80, 0.25, 0.9), 0.96 + random() * 0.08)
        if (clock - taxiWords > 9 && random() < 0.45) { taxiWords = clock; stage.speak('traffic-angry') }
      }
    }
    traffic.honks.length = 0
  }
  function parkedDetail(night) {
    const reach = low ? 70 : 95, v = parkedView
    v.n = 0
    const x0 = floor((car.x - reach) / 25), x1 = floor((car.x + reach) / 25)
    const z0 = floor((car.z - reach) / 25), z1 = floor((car.z + reach) / 25)
    for (let gx = x0; gx <= x1; gx++)
      for (let gz = z0; gz <= z1; gz++) {
        const list = propGrid.get((gx + 32768) * 65536 + gz + 32768)
        if (!list) continue
        for (const p of list) {
          if (p.type < PARKED || p.type > PARKED + 2 || p.gone || v.n >= PARKED_MAX) continue
          const dx = p.x - car.x, dz = p.z - car.z
          if (dx * dx + dz * dz > reach * reach) continue
          const i = v.n++
          v.x[i] = p.x; v.y[i] = p.y; v.z[i] = p.z; v.h[i] = -p.yaw
          v.kind[i] = p.type - PARKED; v.tint[i] = p.tint ?? 0; v.v[i] = 0
          parkedProps[i] = p
        }
      }
    const chosen = parkedNear.update(v, car, night, clock)
    parkedNext.clear()
    for (const i of chosen) parkedNext.add(parkedProps[i])
    for (const p of parkedShown) if (!parkedNext.has(p) && !p.gone) pools[p.type].set(p.slot, p.x, p.y, p.z, p.yaw, p.scale)
    for (const p of parkedNext) if (!parkedShown.has(p)) pools[p.type].set(p.slot, p.x, -500, p.z, p.yaw, 0.0001)
    ;[parkedShown, parkedNext] = [parkedNext, parkedShown]
  }
  // The parked car he has stopped beside, or null: a key that stays the same, its place and the way it faces.
  function parkedBy() {
    let best = null, near = 4.6
    for (let i = 0; i < parkedView.n; i++) {
      const p = parkedProps[i], dx = p.x - car.x, dz = p.z - car.z, side = abs(dx * cos(car.h) + dz * sin(car.h))
      if (p.gone || side > near || abs(dx * sin(car.h) - dz * cos(car.h)) > 3.4 || abs(p.y - car.y) > 2) continue
      near = side
      best = p
    }
    return best && { key: round(best.x * 4) + ',' + round(best.z * 4), x: best.x, y: best.y, z: best.z, h: -best.yaw }
  }
  // People on the pavements. They get out of the way when they can. A car that reaches one at speed
  // knocks them down: a tumble, some seconds on the ground, then back on their feet.
  // The detailed figures (people3, about 2,200 triangles each) on the full preset; people2 on low.
  const walkers = createWalkers({ scene, city, ground, random, capacity: low ? 30 : 110, shadows: !low, packs: low ? ['people2', 'people'] : ['people3', 'people2', 'people'], close: low ? null : 'people4' })
  const blood = createBlood(scene, { cap: low ? 120 : 260, random })
  // The protest crowd (unrest.js): people knocked down, bodies at rest, cars rolling over them.
  let protestHit = -1e9, protestSaid = -1e9
  function protestHits() {
    let mine = 0, hardest = 0
    for (const h of unrest.hits) {
      if (h.kind === 'hit') {
        if (h.by !== 0) cue('protest-hit', { distance: hypot(h.x - car.x, h.z - car.z) })
        if (h.speed > 4 && bloodOn(storage)) blood.spatter(h.x, ground(h.x, h.z), h.z, h.vx, h.vz, h.speed)
        protestHit = clock
        if (h.by === 0) { mine++; hardest = max(hardest, h.speed) }
      } else if (h.kind === 'rest') {
        if ((h.stays || h.speed > 5) && bloodOn(storage)) blood.pool(h.x, ground(h.x, h.z), h.z, h.h, { stays: h.stays, speed: h.speed })
      } else if (h.kind === 'over' && h.by === 0) {
        thump(3 + h.speed * 0.25)
        bump(2 + h.speed * 0.2)
      }
    }
    unrest.hits.length = 0
    if (!mine) return
    struck += mine
    cue('knocked', { speed: hardest })
    cue('protest-hit', { distance: 0, count: mine })
    bump(2 + mine * 1.5 + hardest * 0.2)
    car.damage = min(1, car.damage + 0.012 * mine)
    car.vx *= 0.95 ** mine; car.vz *= 0.95 ** mine
    if (clock - protestSaid > 4) { protestSaid = clock; say(mine > 1 ? 'You ploughed into the protest  ·  ' + mine + ' down' : 'You hit a protester', 3) }
    // Running down a crowd is seen by everyone: the police come, and come harder in a chase.
    if (chase.heat > 0) { chase.raise(1); music?.track?.(2) } else offence(2, 170)
  }
  // Everyone in the crowd is shouting. Bubbles over the nearest people say what, with the meaning
  // underneath; the sound stage carries the voices when it has recordings for them.
  const yellLayer = el('div')
  yellLayer.id = 'rw-yells'
  root.append(yellLayer)
  const bubbles = [] // { el, zone, figure, until }
  const lifted = new THREE.Vector3()
  let nextYell = 0, lastChant = null, nextChantSound = 0, nextShoutSound = 0
  function protestVoices(dt) {
    for (let k = bubbles.length - 1; k >= 0; k--) if (clock > bubbles[k].until || !unrest?.zones.some((z) => z.id === bubbles[k].zone)) { bubbles[k].el.remove(); bubbles.splice(k, 1) }
    let zone = null, far = 140
    for (const z of unrest?.zones ?? []) { const d = hypot(z.x - car.x, z.z - car.z); if (d < far) { far = d; zone = z } }
    if (!zone || paused) { for (const b of bubbles) b.el.hidden = true; return }
    const speed = hypot(car.vx, car.vz), inside = far < zone.radius + 12
    const mood = clock - protestHit < 14 ? 'hit' : inside && speed > 2 ? 'shout' : 'chant'
    const people = unrest.figures(zone.id)
    if (clock >= nextYell && bubbles.length < (mood === 'chant' ? 4 : 7)) {
      // Someone standing, near the camera, not already talking.
      for (let tries = 0; tries < 8; tries++) {
        const i = floor(random() * people.length), p = people[i]
        if (!p || p.down || bubbles.some((b) => b.zone === zone.id && b.figure === i)) continue
        if (hypot(p.x - camera.position.x, p.z - camera.position.z) > 75) continue
        const said = mood === 'chant' ? (lastChant = protestLine('chant', random, lastChant)) : protestLine(mood, random)
        const b = el('div', 'yell' + (mood === 'chant' ? '' : ' angry'))
        b.append(el('b', '', said.text))
        if (said.meaning) b.append(el('small', '', said.meaning))
        yellLayer.append(b)
        bubbles.push({ el: b, zone: zone.id, figure: i, until: clock + 1.7 + random() * 1.1, w: b.offsetWidth, h: b.offsetHeight })
        break
      }
      nextYell = clock + (mood === 'chant' ? 0.55 : 0.22) + random() * (mood === 'chant' ? 0.7 : 0.4)
    }
    // Recorded crowd voices: the chant while near, shouts and screams when the car is among them.
    if (clock >= nextChantSound) { nextChantSound = clock + 7 + random() * 5; cue('protest-chant', { distance: far }) }
    if (mood !== 'chant' && clock >= nextShoutSound) { nextShoutSound = clock + 1.6 + random() * 1.6; cue('protest-yell', { distance: far }) }
    const w = viewW || canvas.clientWidth, h = viewH || canvas.clientHeight, placed = []
    for (const b of bubbles) {
      const bz = b.zone === zone.id ? zone : unrest?.zones.find((z) => z.id === b.zone)
      const list = bz ? (bz.id === zone.id ? people : unrest.figures(bz.id)) : null
      const p = list?.[b.figure]
      if (!p || p.down) { b.until = 0; b.el.hidden = true; continue }
      lifted.set(p.x, (bz.y ?? ground(p.x, p.z)) + 2.05, p.z).project(camera)
      // Not through walls: only people the camera can see have a bubble.
      b.el.hidden = lifted.z > 1 || abs(lifted.x) > 1.1 || abs(lifted.y) > 1.1 || city.blocked(camera.position.x, camera.position.z, p.x, p.z, 2.2, false)
      if (b.el.hidden) continue
      // Over the speaker's head, lifted clear of any bubble already placed so none covers another.
      const x = (lifted.x + 1) / 2 * w
      let y = (1 - lifted.y) / 2 * h
      for (let moved = true, guard = 0; moved && guard < 8; guard++) {
        moved = false
        for (const o of placed)
          if (abs(o.x - x) < (o.w + b.w) / 2 + 4 && y > o.y - o.h - 3 && y - b.h < o.y + 3) { y = o.y - o.h - 6; moved = true }
      }
      placed.push({ x, y, w: b.w, h: b.h })
      b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
    }
  }
  // Drama, dancers and phones on the pavement (streetmoments.js).
  const moments = createMoments({ scene, city, ground, random, walkers, layer: yellLayer, say, pay, cue, voice: (id, o) => stage.pavement(id, o), clean: () => { try { return localStorage.getItem('kassie-voice-rating') === 'clean' } catch { return false } } })
  // Crimes to break up (crimes.js), and what people do when they are hooted or whistled at (reactions.js).
  const streetTalk = createBubbles({
    layer: yellLayer, city,
    speak(p, text) {
      const { rate } = voiceOf(p), dx = p.x - car.x, dz = p.z - car.z, d = hypot(dx, dz)
      stage.street(clipOf(text, p), { distance: d, rate, pan: d > 1 ? (dx * cos(car.h) + dz * sin(car.h)) / d : 0 })
    },
  }), bother = createReactions({ walkers, bubbles: streetTalk, random })
  const crimes = createCrimes({
    scene, city, ground, random, walkers, bubbles: streetTalk, storage, say, pay,
    buildCar: (look) => buildCar(look, { detail: low ? 0 : 1 }),
    looks: () => ({ ...stock, vehicle: 1 + floor(random() * 2), paint: floor(random() * 8), glow: 0 }),
    cue: (name, detail) => {
      if (name === 'crime-glass') stage.play('glass', clamp(1 - (detail?.distance ?? 0) / 90, 0.1, 0.9))
      else if (name === 'impact') { stage.event('crash', { strength: detail.speed }); bump(min(8, detail.speed * 0.5)) }
      else if (name === 'crime-hit') { stage.play('body-thud', 0.9); bump(2 + detail.speed * 0.2) }
      else if (name === 'crime-stopped') hustleOnly(name, detail)
    },
  })
  // A rare evening on the police radio (openmic.js), and everybody with something to say about it.
  const mic = createOpenMic({ storage, random, tell: (l) => stage.broadcast(l), noise: (name, gain) => stage.play(name, gain), file: (who, text) => voiceId(who + text) + '-r.ogg' })
  let remarkIn = 8, jobRemarkIn = 25
  function micFrame(dt) {
    const on = mic.frame(dt, { hours, free: !racing() && !bust && !travelling && !cutting && chase.heat <= 0, clear: !cutting && !bust && !travelling })
    if (on === 'start') { remarkIn = 22; jobRemarkIn = 40; say('Somebody has left a police radio on. All of Gauteng can hear this', 5) }
    else if (on === 'end') say('The channel goes quiet. Nobody will forget that', 4)
    else if (on === 'next-day') say('The whole city is talking about Constable Mokoena', 5)
    if (!mic.live && !mic.after) return
    // Whoever is on the job with you has heard it as well.
    if (mic.live && (job || mission) && (jobRemarkIn -= dt) <= 0) { jobRemarkIn = 50 + 30 * random(); say('Mavis: “' + mic.remark('job') + '”', 6) }
    if ((remarkIn -= dt) > 0) return
    remarkIn = 2
    let best = null, bd = 26
    for (const p of walkers.people) {
      if (p.state !== 'up' || p.pin || p.path || p.crime || p.odd || p.drunk || p.fear > 0 || p.dodge > 0 || FIGURES[p.kind] === 'child') continue
      const d = hypot(p.x - car.x, p.z - car.z)
      if (d < bd) { bd = d; best = p }
    }
    if (!best) return
    remarkIn = mic.live ? 9 + 7 * random() : 16 + 18 * random()
    // To somebody beside them, if there is anybody.
    const to = walkers.people.find((q) => q !== best && q.state === 'up' && hypot(q.x - best.x, q.z - best.z) < 5) ?? car
    best.wait = 4.5; best.act = mic.live && random() < 0.4 ? 1 : 2; best.face = atan2(to.x - best.x, best.z - to.z)
    streetTalk.say(best, mic.remark(mic.live ? 'live' : 'after'))
  }
  function talkBack(dt) {
    micFrame(dt)
    // Held down, the hooter goes on hooting.
    if (!paused && $('panel').hidden && keys.has('Digit2')) honkHoot()
    for (const n of bother.frame(dt, car)) {
      if (n.kind === 'kick') { stage.play('body-thud', 1); bump(3); say('They kicked your car. Fair enough', 3) }
      else if (n.kind === 'bill') { const r = wallet.spend(20, 'Listening fee'); say(r === false || r?.ok === false ? 'They want R20 for listening. You don’t have it' : 'Listening fee: R20', 3) }
      else if (n.kind === 'film') pay(40, 'You are in their video')
    }
    streetTalk.frame(dt)
  }
  // The characters of the pavement: photographers, dancers, skelms and people on their way to work (oddballs.js).
  const oddballs = createOddballs({ scene, city, ground, random, walkers, layer: yellLayer, low })
  // People on foot on the freeways, and the recyclers with their trolleys (crossers.js).
  const crossers = createCrossers({ scene, city, ground, walkers, random, world: (lat, lon) => proj.world(lat, lon), walls: highway.walls })
  for (const m of crossers.moving) cull.add(m)
  let crossSaid = -99
  const watch = new DriverSignals()
  let robotNow = null // the junction ahead that he must obey (signals.js DriverSignals), until he is over its line
  let junctions = [], level = [], detailed = null, signalText = ''
  // Height of a junction: the ground there plus the lift of the streets that meet at it.
  const nodeY = (n) => {
    if (n.y === undefined) {
      let lift = 0
      for (const e of n.edges) if (e.lift) lift = max(lift, hypot(e.pts[0] - n.x, e.pts[1] - n.z) < 1 ? e.lift[0] : e.lift[e.lift.length - 1])
      n.y = ground(n.x, n.z) + lift
    }
    return n.y
  }
  const junctionArt = junctionDetails(scene,ground,nodeY,low)
  let junctionVersion = -1
  function cycleSignals() {
    if (blackout) return say('No power: the robots are out', 2)
    traffic.signalMode = (traffic.signalMode + 1) % SIGNAL_MODES.length
    traffic.order = new StopOrder()
    watch.reset()
    say('Robots  ·  ' + SIGNAL_MODES[traffic.signalMode], 2)
  }
  function drawSignals() {
    if ((tick & 31) === 1 || city.version !== junctionVersion || !junctions.length) {
      junctions = []
      junctionVersion = city.version
      for (const n of city.nodes.values()) {
        if (n.edges.length < 3) continue
        const dx = abs(n.x - car.x), dz = abs(n.z - car.z)
        if (n.signal ? dx < 260 && dz < 260 : dx < 170 && dz < 170 && stopArms(n).length) junctions.push(n)
      }
      junctions.sort((a,b) => hypot(a.x-car.x,a.z-car.z)-hypot(b.x-car.x,b.z-car.z))
    }
    const closed = job?.kind === 'dash'
    junctionArt.update(junctions, car, junctionVersion, traffic, closed, { night: weather?.night ?? 0, wet: (weather?.wetness ?? 0) * (1 - (weather?.snow ?? 0)) })
    const need = closed ? [] : junctions.filter(n => n.signal && modeOf(n,traffic.signalMode) === 'metro' && hypot(n.x-car.x,n.z-car.z)<140 && layout(n).inlets.length).slice(0,marshals.length)
    for (const m of marshals) if (m.node && !need.includes(m.node)) {
      m.node = null
      m.group.visible = false
      if (m.unit) m.unit.visible = false
    }
    for (const n of need) {
      let m = marshals.find(q => q.node === n)
      if (!m) {
        m = marshals.find(q => !q.node)
        if (!m) continue
        m.node = n
        m.group.visible = true
        const a = layout(n).inlets[0]
        // Point duty at the corner, protected by the cones. Stand outside both
        // traffic streams. The unit parks further up the same kerb if it fits.
        const lift = nodeY(n)-ground(n.x,n.z)
        const [x,z] = roadside(n,a.h,-a.w*.5+.54,a.line-4.35)
        m.group.position.set(x,ground(x,z)+lift+.105,z)
        m.heading = a.h
        m.group.rotation.y = -a.h
        m.group.rotation.x = m.group.rotation.z = 0
        m.down = false
        m.fall = 0
        const [px,pz] = roadside(n,a.h,-a.w/2-.32,a.line+4.2)
        if (lift<.4 && a.e.len>a.line+7 && !city.inBuilding(px,pz) && !city.inWater(px,pz)) {
          if (!m.unit) {
            m.unit = buildCar({...stock,vehicle:6,paint:7,glow:0},{detail:low?0:1})
            scene.add(m.unit)
          }
          m.unit.visible = true
          m.unit.position.set(px,ground(px,pz)+.1,pz)
          m.unit.rotation.y = -a.h-.035
        }
      }
      if (m.unit?.visible) m.unit.userData.update?.({speed:0,steer:0,lights:true,siren:true,time:clock,dt:env.dt})
      // Face a road, not the camera. Turn only when addressing another approach.
      const arm = armFor(n,car.h)
      if (arm && cos(arm.h-car.h)>.72 && (n.x-car.x)*sin(arm.h)-(n.z-car.z)*cos(arm.h)>0) m.heading = arm.h
      m.group.rotation.y += wrap(-m.heading-m.group.rotation.y)*.17
      if (m.down && m.fall < 1) { m.fall = min(1, m.fall + env.dt * 2.4); m.group.rotation.x = m.fallX * m.fall; m.group.rotation.z = m.fallZ * m.fall }
      m.group.userData.update(clock, signal(n,m.heading,traffic.time,traffic.signalMode)==='hold')
    }
  }
  function obey() {
    // Signals on the street below a flyover, or on a bridge overhead, are not the driver's.
    level.length = 0
    for (const n of junctions) if (abs(nodeY(n) - car.y) < 4) level.push(n)
    const sig = job?.kind === 'dash' ? null : watch.update(level, car, traffic, body.length / 2)
    robotNow = sig && !sig.passed ? sig : null
    const action = !sig || sig.passed ? '' : {
      green: 'Green', go: 'Metro  ·  Go', amber: 'Amber', red: 'Red  ·  Stop', hold: 'Metro  ·  Hold',
      stop: sig.kind==='sign'?(stopArms(sig.node).all?'4-way stop':'Stop sign'):sig.kind==='flash'?'Flashing red  ·  Stop':'Robots out  ·  4-way stop', wait: 'Wait your turn', proceed: sig.kind==='sign'?'Clear to go':'Your turn'
    }[sig.action] ?? ''
    const text = action && action + '   /   ' + max(0,round(sig.gap)) + '\u00A0m'
    if (text !== signalText) {
      signalText = text
      const label = el('small','', sig ? (sig.kind==='metro'?'Robots out   /   ':'') + sig.arm.cross : '')
      $('signal').replaceChildren(label, text)
      $('signal').hidden = !text
      $('signal').className = !sig ? '' : ['green', 'go', 'proceed'].includes(sig.action) ? 'go' : sig.action === 'amber' ? 'amber' : 'stop'
      // A junction a traffic marshal runs: the marshal waves and calls (soundstage 'marshal' lines).
      if (text && sig?.kind === 'metro' && marshals.some((m) => m.node === sig.node)) cue('marshal')
    }
    if (!sig?.event || job?.kind === 'dash' || letRace()) return
    if (sig.event === 'missed') { if (sig.kind === 'live') { hustleOnly('red-light'); gpsSay(satnav.event('red')) } say(sig.kind === 'live' ? 'Ran a red light' : sig.kind === 'sign' ? 'Ran a stop sign' : 'Did not stop at a dead signal', 3); offence(1, 150) }
    else if (sig.event === 'ignored') { say('Ignored the marshal', 3); offence(1, 150) }
    else if (sig.event === 'bonus' && !mission) pay(150, 'Three clean stops')
    else if (sig.event === 'clean') say('Clean stop  ' + sig.stamps + ' / 3', 2)
  }

  // ---- simulation -------------------------------------------------------------------------------
  // corner: street cornering (handling.js), for the player and, through fair(), for everybody else.
  const env = { grip: 1, dt: 1 / 120, corner: 1 }
  function collideBlocks(c, isPlayer, halfW, list) {
    for (let i = 0, len = list.length; i < len; i++) {
      const p = list[i]
      if (p.y !== undefined && abs(p.y - c.y) > 3) continue
      const dx = c.x - p.x, dz = c.z - p.z, d = hypot(dx, dz), reach = p.r + halfW
      if (d > reach || d < 1e-3) continue
      const nx = dx / d, nz = dz / d, vn = c.vx * nx + c.vz * nz, soft = p.prop === 'sandpile'
      c.x += nx * (reach - d); c.z += nz * (reach - d)
      if (vn < 0) {
        c.vx -= (soft ? 1 : 1.2) * vn * nx; c.vz -= (soft ? 1 : 1.2) * vn * nz
        if (soft) { c.vx *= 0.9; c.vz *= 0.9 }
        if (isPlayer && -vn > 3) { c.damage = min(1, c.damage + -vn * (soft ? 0.004 : 0.012)); bump(soft ? -vn * 0.4 : -vn) }
      }
    }
  }
  function props(c, isPlayer) {
    const kx = floor(c.x / 25), kz = floor(c.z / 25)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = propGrid.get((kx + i + 32768) * 65536 + kz + j + 32768)
        if (!list) continue
        for (let n = list.length - 1; n >= 0; n--) {
          const p = list[n], spec = PROPS[p.type], reach = spec.r + body.width / 2
          // A parked car is a capsule along its length: measure from the nearest point of its spine.
          let ox = p.x, oz = p.z
          if (spec.length) {
            const fx = -sin(p.yaw), fz = -cos(p.yaw), half = spec.length / 2 - spec.r
            const a = clamp((c.x - p.x) * fx + (c.z - p.z) * fz, -half, half)
            ox += fx * a; oz += fz * a
          }
          const dx = c.x - ox, dz = c.z - oz, d = hypot(dx, dz)
          if (d > reach || d < 1e-3 || abs(p.y - c.y) > 3) continue
          const nx = dx / d, nz = dz / d, vn = c.vx * nx + c.vz * nz
          if (spec.loose && -vn > 4) {
            // Poles and signs shear off and tumble.
            dropProp(p)
            p.flying = true
            debris.push({ p, x: p.x, y: p.y, g: p.y, z: p.z, vx: c.vx * 0.7 + nx * -2, vy: 3 + -vn * 0.16, vz: c.vz * 0.7 + nz * -2, tx: 0, tz: 0, sx: (random() - 0.5) * 5, sz: 2 + random() * 3, life: 9 })
            c.vx *= 0.9; c.vz *= 0.9
            if (isPlayer) { c.damage = min(1, c.damage + 0.012); bump(-vn * 0.5); offence(1, 110) }
          } else {
            c.x += nx * (reach - d); c.z += nz * (reach - d)
            if (vn < 0) {
              c.vx -= 1.2 * vn * nx; c.vz -= 1.2 * vn * nz
              if (isPlayer && -vn > 3) { c.damage = min(1, c.damage + -vn * 0.012); bump(-vn) }
            }
          }
        }
      }
    // The freeway median barrier and guardrail: the car glances off along them.
    for (const w of highway.walls(c.x, c.z, 12)) {
      if (c.y > w.y + w.top + 0.6 || c.y < w.y - 2.5) continue
      const sx = w.bx - w.ax, sz = w.bz - w.az, l2 = sx * sx + sz * sz
      const t = l2 ? clamp(((c.x - w.ax) * sx + (c.z - w.az) * sz) / l2, 0, 1) : 0
      const dx = c.x - (w.ax + sx * t), dz = c.z - (w.az + sz * t), d = hypot(dx, dz), reach = w.r + body.width / 2
      if (d > reach || d < 1e-3) continue
      const nx = dx / d, nz = dz / d, vn = c.vx * nx + c.vz * nz
      c.x += nx * (reach - d); c.z += nz * (reach - d)
      if (vn < 0) {
        c.vx -= 1.15 * vn * nx; c.vz -= 1.15 * vn * nz
        if (isPlayer && -vn > 3) { c.damage = min(1, c.damage + -vn * 0.01); bump(-vn * 0.8) }
      }
    }
    // Mapped fences, hedges and gates give way to a hard enough hit; guardrail, concrete barriers,
    // plaza islands, bollards and gantry legs do not. Breaking someone's fence is damage to property.
    for (const h of barriers.collide(c, body.width / 2)) {
      if (!isPlayer || h.speed <= 3) continue
      c.damage = min(1, c.damage + h.speed * (h.broke ? 0.006 : 0.01))
      bump(h.speed * (h.broke ? 0.5 : 0.8))
      if (h.broke) offence(1, 110)
    }
    // A train does not stop for a car: pushed clear, carried along at its speed.
    for (const h of trains.collide(c, body.width / 2)) {
      if (!isPlayer || h.speed <= 3) continue
      c.damage = min(1, c.damage + h.speed * 0.012)
      bump(h.speed * 0.9)
    }
    // Drops (breakers.js): hit hard enough at the foot, one comes down across the street behind the car.
    for (const h of drops.collide(c, body.width / 2)) {
      if (!isPlayer || h.debris) continue
      if (h.broke) {
        const tr = breakerSpec.onDropTrigger(h, { boosting: !!car.fire, shuntActive: shuntCombat.state.active, speed: c.speed })
        if (tr.powered) {
          const curS = hypot(c.vx, c.vz)
          if (curS > 0.5 && curS < tr.minExitSpeed) { const k = tr.minExitSpeed / curS; c.vx *= k; c.vz *= k }
        }
        bump(h.speed * 0.4); c.damage = min(1, c.damage + 0.01); stage.play('crash-heavy', 0.5, 0.9); punch(0.3, tr.hitStop)
      }
      else if (h.speed > 3) { c.damage = min(1, c.damage + h.speed * 0.008); bump(h.speed * 0.7) }
    }
    // Masts, gantry legs, lamps and phones, with the skips, brick stacks, sand piles and scaffold
    // legs: none of them move. Sand gives a little.
    const halfW = body.width / 2
    collideBlocks(c, isPlayer, halfW, highway.blocks(c.x, c.z, 4))
    collideBlocks(c, isPlayer, halfW, extras.blocks(c.x, c.z, halfW, c.y))
  }
  // Everybody in uniform on the street (cleanplates.js): patrols in the traffic, the roving ones, marshals at the robots.
  const uniforms = { traffic, roamers: null, marshals: null }
  const patrolNear = (range) => { uniforms.roamers = roamers; uniforms.marshals = marshals; return patrolSees(uniforms, car, range, walled) }
  const walled = (x0, z0, x1, z1) => city.blocked(x0, z0, x1, z1)
  // An offence only counts when a unit is close enough to see it.
  function offence(level, range) {
    // Nobody pulls over a race the Cabinet is in.
    if (job?.ministers && chase.heat <= 0) return
    // Nor somebody who is driving for them, unless he runs a person down or brings a house down.
    if (job?.police && level < 2) return
    // Nor somebody who is stopping a crime, for what gets scratched on the way (crimes.js).
    if (level <= 1 && chase.heat <= 0 && (crimes.after || (mic.live && random() < 0.6))) return // or while they are all listening (openmic.js)
    // And one who knows the face may let a small thing go (features.js tune).
    const letGo = () => level <= 1 && chase.heat <= 0 && random() < tuned('lenient', 0) && (say('“I know you. You are the one who helps people. Slow down, hey”', 4), true)
    cue('offence')
    if (chase.heat > 0) {
      // While they look for him (search.js) it takes somebody who sees it.
      if (chase.search?.hunting && !patrolNear(range)) return
      if (chase.heat < 3) seenDoing(level)
      return chase.raise(chase.heat < 3 ? 1 : 0)
    }
    const saw = patrolNear(range)
    if (!saw || letGo()) return
    seenDoing(level)
    platesNews(plates.offence())
    chase.raise(level)
    say(saw.kind === 'marshal' ? 'Metro called it in  ·  ' + KSS + ' responding' : KSS + ' patrol saw that', 3)
    music?.track?.(2)
  }
  // ---- the street: the docket, bribes, speed traps, bent contacts, hideouts, robots, the convoy ----
  // The rules live in wanted.js, corruption.js, hideouts.js, robots.js and bluelights.js (the dev-tools
  // session's modules, with their own tests). This is where they meet the car, the chase, the wallet and
  // the HUD. Everyone on the take is in the fictional KSS; the minister and the convoy are invented.
  const docket = createWanted(storage ?? undefined)
  const bent = createCorruption(storage ?? undefined)
  const traps = createTraps({ random })
  const hide = createHideouts((lat, lon) => proj.world(lat, lon))
  const robots = createRobots(city)
  const vip = createBlueLights(city, { random })
  // The investigation, the phone and the undercover tail (casework.js), and the gun and the hold-ups
  // (gunwork.js): the Blender session's modules, wired on 2026-12-19. Their rules and tests are there.
  const keysFree = () => running && !paused && !travelling && $('panel').hidden
  const raiseChase = (level, cap) => { chase.raise(level, cap); music?.track?.(2) }
  const cases = createCasework({ scene, root, storage: storage ?? undefined, say, cue, raise: raiseChase, burn: (id) => hide.burn?.(id),
    owns: (id) => fame.owns(id), bent, wallet, audio, sound, enabled: keysFree, taken: () => !!will.call || prompts.asking, spare: () => !!(online?.active && online?.event), low, blocked: (x0, z0, x1, z1) => city.blocked(x0, z0, x1, z1), random })
  // A round that hit the car: the parts it broke, and its harm on the damage bar.
  function hurtBy(b) {
    const r = wear.hit({ ...b, glass: glassOf() })
    car.damage = min(1, car.damage + (r.harm ?? 0))
    worn(r.news)
  }
  const guns = createGunwork({ scene, root, storage: storage ?? undefined, city, sparks, walkers, traffic, chase, hunters, cases, say, cue,
    raise: raiseChase, offence, filed, pay: (n, label) => earn(n, label), hurt: hurtBy,
    glass: () => glassOf(), armour: () => s.armour ?? 0, ground, nearestRoad: (x, z, reach) => city.nearestRoad(x, z, reach, (e) => e.kind >= 1 && e.kind <= 5 && !(e.flags & F.tunnel)),
    route: (a, b) => planLeg(a, ['', b.x, b.z], readStreets), owns: (id) => fame.owns(id), enabled: keysFree, low, random,
    extra: () => netplay?.targets() ?? [], onShot: (r) => netplay?.shot(r.aimed),
    pocket: (id) => nightOut?.inv?.add(id, 1, build.vehicle) })
  // ---- job offers by phone -----------------------------------------------------------------------
  // Criminal work finds you: the hotter the docket, the sooner people call, and the hotter work
  // (taxi loads, crew jobs, then the Kluis van) only reaches a phone the docket has marked.
  // An offer is a text (casework.js text(), answered in/out like the hold-up offer), and the same
  // offer sits at the top of the job board until it runs out, so the phone, the jobs menu and the
  // pause menu all show the one piece of work. streetLife() runs the clock.
  let jobOffer = null, offerWait = 75
  const offerGap = () => [240, 180, 140, 110, 90, 75][clamp(docket.level, 0, 5)] * (0.7 + random() * 0.6)
  function jobOfferPool() {
    const pool = features.gather('offers'), lvl = docket.level
    for (const o of nets.offers(car.x, car.z)) {
      const hit = o.kind === 'hit'
      if (!hit || lvl >= 3) pool.push({ kind: 'net', o, from: NET[o.network].boss, title: o.name, pay: o.pay, text: o.text })
    }
    if (lvl >= 1) {
      JOBS.forEach((j, i) => {
        const path = crime.pathOf(j.id)
        if (path && crime.open(j.id)) {
          const rate = crime.rate(path)
          const pay = j.race ? 0 : j.kind === 'run' && j.base ? round(((j.base + j.per * 2.2) * rate) / 10) * 10 : j.pay ? round((j.pay * rate) / 10) * 10 : 0
          pool.push({ kind: 'crew', i, from: CREWS[path].crew, title: j.name, pay, text: j.text.replace('{place}', 'a stop across town') })
        } else if (j.category === 'minister' && lvl >= (j.tier === 'cabinet' ? 3 : 2)) {
          const pay = j.kind === 'run' && j.base ? round((j.base + j.per * 2.2) / 10) * 10 : j.pay ?? 0
          pool.push({ kind: 'crew', i, from: 'Blue-Light Tip', title: j.name, pay, text: j.text.replace('{place}', 'a stop across town') })
        } else if (j.category === 'crime' && lvl >= 1) {
          const pay = j.kind === 'run' && j.base ? round((j.base + j.per * 2.2) / 10) * 10 : j.pay ?? 0
          pool.push({ kind: 'crew', i, from: 'Gauteng Fixer', title: j.name, pay, text: j.text.replace('{place}', 'a stop across town') })
        }
      })
      for (const L of [...LOADS, ...CARGO_LOADS])
        if (GOODS[L.item] && (L.vehicles ?? [0]).includes(build.vehicle))
          pool.push({ kind: 'load', L, from: 'The rank', title: L.name, pay: round(((L.base + L.per * 2) * 1) / 100) * 100, text: L.text.replace('{place}', 'a yard across town') })
    }
    if (lvl >= 2 && fame.owns('pistol'))
      pool.push({ kind: 'holdup', from: 'Two-Hats', title: 'Kluis van round', pay: 0, text: 'A Kluis van does its round near you in a few minutes. The escort car is the problem.' })
    return pool
  }
  function takeJobOffer(mine) {
    if (mine.take) mine.take()
    else if (mine.kind === 'holdup') guns.start().then((r) => { if (r !== 'started') say('Two-Hats: "Not tonight then."', 4) }).catch(() => {})
    else if (mine.kind === 'load') startLoad(mine.L)
    else if (mine.kind === 'crew') { closePanel(); startJob(mine.i) }
    else startNet(mine.o)
  }
  function sendJobOffer(pick) {
    const mine = { ...pick, until: clock + 180, id: null }
    jobOffer = mine
    mine.sent?.()
    const reply = (choice) => {
      if (jobOffer !== mine) { if (choice === 'in') say('Too late. That work is gone', 4); return }
      jobOffer = null
      offerWait = offerGap()
      if (choice === 'in' && (job || mission || travelling)) return say('Busy with another job. That one is gone', 4)
      if (choice === 'in') takeJobOffer(mine)
    }
    mine.id = cases.text(mine.from, mine.text.replace(/\.*\s*$/, '') + (mine.pay ? ` — ${money(mine.pay)}.` : '.') + ' You in?',
      [{ id: 'in', text: 'I’m in.' }, { id: 'out', text: 'Not tonight.' }], reply)
  }
  // The offer as a row at the top of the job board: accepting it there answers the text too.
  function jobOfferRow() {
    const m = jobOffer
    const b = button('', () => { if (jobOffer !== m) return; jobOffer = null; cases.close(m.id); offerWait = offerGap(); closePanel(); takeJobOffer(m) })
    b.append(el('strong', '', 'Phone offer  ·  ' + m.title), el('small', '', m.text + (m.pay ? ' ' + money(m.pay) + '.' : '')), el('small', '', `From ${m.from}. Runs out in ${max(0, Math.ceil((m.until - clock) / 60))} min.`))
    return b
  }
  // The gun's aim follows the mouse across the screen; left click fires, right click triggers Kinetic Shunt.
  const onPointer = (e) => {
    if (e.type === 'pointermove') guns.pointer(e.clientX / (innerWidth || 1))
    else if (e.button === 0 && (e.target === canvas || e.target === renderer.domElement)) guns.trigger()
    else if (e.button === 2 && (e.target === canvas || e.target === renderer.domElement) && keysFree()) triggerShunt()
  }
  const onContext = (e) => { if (e.target === canvas || e.target === renderer.domElement) e.preventDefault() }
  window.addEventListener('pointermove', onPointer)
  window.addEventListener('pointerdown', onPointer)
  window.addEventListener('contextmenu', onContext)
  // Leaving the province (border.js): a warning, 20 s to turn back, then farewell.js and the menu.
  // The reward cars (rewards.js) are checked every few seconds and announced when won.
  const border = createBorder(overview.boundary)
  const rewards = createRewards(storage ?? undefined)
  let rewardWait = 3
  function abandoned() {
    if (farewell || !running) return
    closePanel()
    paused = true
    keys.clear()
    cue('rep-up')
    farewell = showFarewell(root, { stats: hustle.stats, onDone: () => leave() })
  }
  // A night out and the street (nightlife.js): walk-in venues and shops, roadside stops, the dance crews at
  // the ranks, the pockets and the boot, and drink and drugs on the wheel and the view. Online play
  // (netplay.js): the others' cars, car dances, fair-game shooting and dance-offs. The adult venues open
  // only for a player who confirmed 18+ at the strong rating (rating.js).
  const holdWorld = (on) => { paused = !!on || !$('panel').hidden; keys.clear(); if (!on) last = performance.now() }
  nightOut = createNightlife({ root, storage: storage ?? null, shops: shopsDoc, venues: venuesDoc, wallet, random,
    ranks: manifest.pois.filter((p) => p[1] === 'rank').map((p) => [p[2], -p[3]]),
    fine: (n, label) => {
      let paid = 0
      try { paid = fine(n, label) || 0 } catch {}
      fined += paid
      const owed = owe(n - paid, label || KSS + ' fine')
      if (owed) schedule(() => say(money(owed) + ' of that fine goes on your record. Z pays what you owe', 5), 4200)
      return paid
    },
    filed, say, cue, voice: (id) => stage.scene?.(id), hold: holdWorld,
    later: (minutes) => { if (minutes > 0) passTime(minutes / 60) },
    lose: (id) => fame.lose?.(id), seize: () => guns.gun?.seize?.(), use: useItem, took: (effect, level) => { if (!job && !mission) visions?.took(effect, level) }, folk: () => features.get('keepers'),
    adult: () => contentNow(localStorage).venues, tips: () => tuned('tip', 1), sells: (...a) => features.get('trade')?.counter(...a) ?? [] })
  // What he sees when he has had too much (visions.js): up a wall, tokoloshes, ghost taxis. Bra Zakes sends
  // the jobs by phone. Nobody else sees any of it, and it is a crime.
  visions = createVisions({ scene, root, storage: storage ?? null, random, say, pay,
    makeCar: (vehicle) => buildCar({ ...stock, vehicle, paint: 7, glow: 0 }, { detail: low ? 0 : 1 }),
    cue: (name, detail) => { if (name === 'vision-pop') playToneFX('drop'); else if (name === 'vision-ghost' || name === 'vision-wall') playToneFX('hoot'); else if (name.startsWith('vision-')) playToneFX('streak'); else cue(name, detail) },
    onWake: ({ kind, won, seconds }) => {
      if (kind !== 'wall') return
      car.damage = min(1, car.damage + 0.08)
      if (bust) return
      schedule(() => {
        if (!running || bust) return
        filed('charge', { law: 'drug-driving' })
        chase.raise(won ? 2 : 1)
        music?.track?.(2)
        say(`What everybody else saw: a car against a wall for ${round(seconds)} seconds, wheels spinning. Somebody called ${KSS}`, 7)
      }, 1400)
    } })
  // Drunk or tripping past a patrol: they see the swerving, and it goes on the docket.
  function highFrame(dt) {
    const f = nightOut.feel, busy = racing() || !!mission || !!bust || !!job || wreck > 0
    if (visions.held && (bust || wreck > 0 || busy)) visions.wake('busted')
    const drink = f.drunk > 0.3, high = drink || f.trip > 0.3 || f.haze > 0.6
    let near = false
    if (high && chase.heat === 0 && !busy && !car.hidden && car.speed > 4) near = !!patrolNear(40)
    seenHigh = near ? seenHigh + dt : max(0, seenHigh - dt)
    if (seenHigh > 3) {
      seenHigh = 0
      chase.raise(1)
      filed('charge', { law: drink ? 'drunk-driving' : 'drug-driving' })
      say(KSS + ' saw you swerving. Pull over or baleka', 5)
      music?.track?.(2)
    }
    // Bra Zakes's next job, when nothing else is going on.
    if (busy || chase.heat > 0 || visions.active || zakesText || (zakesIn -= dt) > 0) return
    // After the five he asks for one of them again, now and then, for half the money.
    const j = visions.next() ?? visions.again()
    if (!j) { zakesIn = 1e9; return }
    zakesText = cases.text('Bra Zakes', j.text + ' Pay: ' + money(j.pay) + '.', [{ id: 'in', text: 'Sharp, I’m in.' }, { id: 'out', text: 'Aowa, I’m driving.' }], (choice) => {
      zakesText = null
      zakesIn = j.again ? 1500 : 420
      if (choice !== 'in') return
      visions.start(j.id, !!j.again)
      let got = 0, all = 0
      for (const [id, n] of Object.entries(j.gives)) { all += n; got += max(nightOut.inv.add(id, n, build.vehicle), min(n, nightOut.inv.count(id))) }
      say(got < all ? 'No room for it all. Make space, then buy the rest at the night market' : j.title + ': it is in your pocket. Press I and use it', 7)
    })
  }
  // Cargo belongs to a run, and no run outlives the session: what a closed tab left in the boot goes back. What is his own
  // is kept by tradeLife.js and put back by it.
  for (const { id, n } of nightOut.inv.cargo()) nightOut.inv.remove(id, n)
  netplay = createNetplay({
    scene, root, online: filteredOnline, build: () => build, say, cue, hurt: hurtBy,
    glass: () => glassOf(), armour: () => s.armour ?? 0, detail: low ? 1 : 2,
    smokeFx, audio, sound,
    onBoardClick: () => features.get('mpsocial')?.openHub?.(),
    badge: (id) => features.get('mparena')?.badge?.(id) || features.get('mpsocial')?.badge?.(id) || '',
  })
  online?.onPillClick?.(() => {
    const hub = features.get('mpsocial')?.openHub
    if (typeof hub === 'function') hub()
    else modPanel()
  })
  // Hoisted zero-alloc scratch objects for netplay.frame() vivid FX & collision sync.
  const netplayFx = {
    boost: false, surge: false, brake: false, drift: false, lights: false, brights: false,
    hazard: false, signal: 0, siren: false, dark: false, shunt: false,
    steer: 0, damage: 0, backfire: 0, glowMode: 'solid',
  }
  const netplayFrameArg = {
    car, night: 0, clock: 0, ground, stuck: false, fx: netplayFx, shuntCombat, contact: true,
  }
  // Dynamic world-event registry for multiplayer gameplay plugins (mpsocial, mparena).
  const worldEventSubs = new Map()
  const onWorldEvent = (type, fn) => {
    if (typeof type !== 'string' || typeof fn !== 'function') return () => {}
    let set = worldEventSubs.get(type)
    if (!set) worldEventSubs.set(type, (set = new Set()))
    set.add(fn)
    return () => { set.delete(fn); if (!set.size) worldEventSubs.delete(type) }
  }
  const emitWorldEvent = (ev, opts = {}) => {
    if (!ev || typeof ev !== 'object' || !online?.active) return false
    const stamp = ev.map ?? meshMapStamp ?? online.mapStamp ?? null
    if (!stamp) return false
    const stamped = ev.map === stamp ? ev : { ...ev, map: stamp }
    if (opts?.reliable && netplay?.transport?.sendReliable) {
      return !!netplay.transport.sendReliable(stamped, opts)
    }
    online.event?.(stamped, opts)
    return true
  }
  // World events (worldevents.js): the other drivers' 3D events for this map, and the shared start
  // of the world we joined. Supports quick SA callouts, headlight/glow flashes, and rally beacons.
  const CALLOUTS = ['Sharp!', 'Pull up by Sandton!', 'Race me?', 'Blue lights ahead!', 'Watch the speed trap!', 'Load-shedding!']
  let calloutIdx = 0, rallyPin = null, meshMapStamp = null
  const worldEventHandlers = {
    note: (event) => say('World event: ' + (sanitizePeerText(event?.type, 40) || 'unknown'), 3),
    callout: (event, ctx) => {
      const tag = sanitizePeerText(ctx?.from, 6) || 'peer'
      const txt = sanitizePeerText(event?.text, 80)
      if (txt) say(`Driver ${tag}: ${txt}`, 4)
      if (Number.isFinite(event?.x) && Number.isFinite(event?.z)) rallyPin = { x: event.x, z: event.z, until: clock + 25 }
    },
    flash: () => { flash = max(flash, 0.25) },
    rally: (event) => {
      if (Number.isFinite(event?.x) && Number.isFinite(event?.z)) {
        rallyPin = { x: event.x, z: event.z, until: clock + 60 }
        say('Rally beacon dropped on the map', 4)
      }
    },
    'guild-rally': (event, ctx) => {
      const r = guild.applyEvent(event, ctx?.from)
      if (r.ok && Number.isFinite(event?.x) && Number.isFinite(event?.z)) {
        rallyPin = { x: event.x, z: event.z, until: clock + 90 }
        say(`Guild rally: ${sanitizePeerText(event.name, 32) || 'Meetup'}`, 4)
      }
    },
    'guild-callout': (event, ctx) => {
      const r = guild.applyEvent(event, ctx?.from)
      const txt = sanitizePeerText(event?.text, 64)
      if (r.ok && txt) say(`[Guild] ${sanitizePeerText(ctx?.from, 6) || 'peer'}: ${txt}`, 4)
    },
    'guild-sync': (event, ctx) => { guild.applyEvent(event, ctx?.from) },
  }
  // Patrols that rove the main roads of Gauteng all the time. The racers out there are people: streetracers.js.
  const roamerMeshes = new Map()
  const roamers = (() => {
    const pool = (overview.roads ?? []).filter((r) => r[0] <= 2 && r[2]?.length >= 8)
    const out = []
    for (let i = 0; i < min(4, pool.length); i++) {
      const road = pool[floor((i * pool.length) / min(4, pool.length))]
      out.push({ road: road[2], seg: floor(random() * (road[2].length / 2 - 1)), t: random(), dir: i % 2 ? 1 : -1, speed: 24, x: road[2][0], z: -road[2][1], y: undefined, h: 0, kind: 'patrol' })
    }
    return out
  })()
  let patrols = 0
  function tickRoamers(dt) {
    for (const rv of roamers) {
      // Parked beside a radio, or suspended for laughing (openmic.js). Never while you are looking at them.
      if (rv.kind === 'patrol') {
        rv.post ??= ((patrols++ % 4) + 0.4) / 4
        if (rv.post < mic.away && (rv.gone || hypot(rv.x - car.x, rv.z - car.z) > 400)) { rv.gone = true; rv.x = rv.z = 1e7; continue }
        rv.gone = false
      }
      const pts = rv.road, n = pts.length / 2
      if (n < 2) continue
      const i0 = clamp(rv.seg, 0, n - 2), i1 = i0 + 1
      const ax = pts[2 * i0], az = -pts[2 * i0 + 1], bx = pts[2 * i1], bz = -pts[2 * i1 + 1]
      const segLen = max(1, hypot(bx - ax, bz - az))
      rv.t += (rv.dir * rv.speed * dt) / segLen
      if (rv.t >= 1) {
        if (rv.seg + 1 < n - 1) { rv.t = 0; rv.seg++ }
        else { rv.t = 1; rv.dir = -1 }
      } else if (rv.t <= 0) {
        if (rv.seg > 0) { rv.t = 1; rv.seg-- }
        else { rv.t = 0; rv.dir = 1 }
      }
      rv.x = ax + (bx - ax) * rv.t
      rv.z = az + (bz - az) * rv.t
      rv.h = atan2((bx - ax) * rv.dir, -(bz - az) * rv.dir)
    }
  }
  function drawRoamers(dt, night) {
    for (const rv of roamers) {
      const near = hypot(rv.x - car.x, rv.z - car.z) <= 550
      let m = roamerMeshes.get(rv)
      if (!near) {
        if (m) { scene.remove(m); m.userData.dispose?.(); roamerMeshes.delete(rv) }
        continue
      }
      if (!m) {
        m = buildCar({ ...stock, vehicle: 5, paint: 7, glow: 5 }, { detail: low ? 0 : 1 })
        scene.add(m)
        roamerMeshes.set(rv, m)
      }
      const surf = city.surface(rv.x, rv.z, (rv.y ?? terrain.height(rv.x, rv.z)) + 4, SUP)
      rv.y = surf.y + (!surf.e && !surf.roof && city.mapped?.rise ? city.mapped.rise(rv.x, rv.z) : 0)
      m.position.set(rv.x, rv.y + 0.07, rv.z)
      m.rotation.set(0, -rv.h, 0, 'YXZ')
      m.userData.update?.({ speed: rv.speed, steer: 0, lights: night > 0.3, siren: true, time: clock, dt })
    }
  }
  let pendingWorldStart = null, worldReady = false
  const moveToWorldStart = (start) => {
    if (!start || !Number.isFinite(start.x) || !Number.isFinite(start.z)) return
    // Trailered there like any fast travel (streets loaded, on the ground), and never out of a job or a chase.
    if (!running || travelling || setting || paused || job || mission || bust || chase.heat > 0) return
    const prev = { x: car.x, z: car.z }
    travelling = true
    panel('Joining the world', [travelStrip()])
    void (async () => {
      try { if (!await arrive(start.x, start.z)) await arrive(prev.x, prev.z) } finally { travelling = false }
      if (running) closePanel()
    })()
  }
  const onMeshWorld = (m) => {
    if (m?.type === 'mesh-left') { meshMapStamp = null; if (online) online.mapStamp = null; return }
    if (m?.type === 'mesh-world') {
      if (typeof m.map === 'string') { meshMapStamp = m.map; if (online) online.mapStamp = m.map }
      if (typeof m.me === 'string' && m.me) {
        guild.setMe?.(m.me)
        const ev = guild.syncEvent?.()
        if (ev && online?.active && online?.event && online.mapStamp) online.event({ ...ev, map: online.mapStamp })
      }
    }
  }
  online?.on?.(onMeshWorld)
  const onDynamicWorldEvent = (m) => {
    if (m?.type !== 'mesh-world-event' || !meshMapStamp || m.map !== meshMapStamp) return
    const ev = m.event
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string' || !ev.type) return
    const ctx = { map: m.map, from: m.from, event: ev }
    const byType = worldEventSubs.get(ev.type)
    if (byType) for (const fn of byType) try { fn(ev, ctx) } catch {}
    const any = worldEventSubs.get('*')
    if (any) for (const fn of any) try { fn(ev, ctx) } catch {}
  }
  filteredOnline?.on?.(onDynamicWorldEvent)
  worldEvents = createWorldEvents({
    online: filteredOnline,
    events: worldEventHandlers,
    onStart: (start) => {
      if (!start || !Number.isFinite(start.x) || !Number.isFinite(start.z)) return
      if (!worldReady) { pendingWorldStart = start; return }
      moveToWorldStart(start)
    }
  })
  // The takedown bounty: paid when KSS is shaken off, gone with a bust or a wrecked car.
  function bankBounty() {
    for (const n of takedowns.escaped()) if (n.type === 'bounty' && n.cash > 0) { stage.event('bounty'); pay(round(n.cash), `Bounty banked  ·  ${n.count} takedown${n.count === 1 ? '' : 's'}`) }
  }
  function loseBounty() {
    for (const n of takedowns.busted()) if (n.type === 'bounty-lost' && n.lost > 0) say('Bounty confiscated: ' + money(n.lost), 4)
  }
  // An item used from the pockets or the boot (inventory.js events).
  function useItem(ev, much = 1) {
    if (ev === 'repair') { car.damage = max(0, car.damage - 0.15); wear.repair(0.15) }
    else if (ev === 'wheel') wear.repair(0.2)
    else if (ev === 'boost') car.tank = min(worse?.cap ?? 1, car.tank + 0.6 * much)
    else if (ev === 'slowmo-fill') slowmo.gain(0.35 * much)
    else if (ev === 'plates' && car.hidden) { chase.clear(); hunters.clear(); if (netSquad) netSquad = null; recog = 0; wasHot = 0; hotPeak = 0; bankBounty(); tools.cloned = clock + 600; plates.fit(); say('New plates on: ' + plates.plate + '. For half an hour no patrol, camera or gantry knows this car. Two offences in front of them, or a unit right behind you, and they are burnt', 8, { level: 'story' }) }
    // Out of sight in the street: the chase goes on, for a car with other plates (search.js).
    else if (ev === 'plates') { plates.fit(); tools.cloned = clock + plates.left; say('New plates on: ' + plates.plate + (chase.heat > 0 ? (features.get('manhunt')?.changed ? '. Now they look for a car that is not on the road' : '. Another colour as well, and they look for a car that is not there') : '. For half an hour no patrol, camera or gantry knows this car'), 7, { level: 'story' }) }
    else if (ev === 'spikes') {
      let n = 0
      for (const u of chase.units) {
        const dx = u.car.x - car.x, dz = u.car.z - car.z
        if (dx * dx + dz * dz < 1600 && dx * sin(car.h) - dz * cos(car.h) < 0) { u.car.vx *= 0.25; u.car.vz *= 0.25; n++ }
      }
      say(n ? `Spikes down: ${n} behind you ran over them` : 'Spikes down. Nobody close enough behind', 3)
    } else if (ev === 'gemmer') { car.tank = min(worse?.cap ?? 1, car.tank + 0.2) }
    else if (ev === 'draw') say('Pistol: Enter or a left click fires', 3)
    else features.first('item', ev)
  }
  // Carjacking hotspots (hotspots.js: the police's own top-30 station lists) and the attempts in them.
  // Speed cameras and the licence's demerit points (cameras.js, after AARTO). The licence keeps the times
  // of its fines, so it runs on a clock that keeps counting between sessions: total seconds played.
  const PLAYED = 'need-for-kassie:played:1'
  let played = Number((storage ?? localStorage).getItem(PLAYED)) || 0, playedSaved = played, owedTotal = 0, orderIn = 20, wasSuspended = false
  // In load-shedding: cameras without a battery (seven of ten), and the plaza whose booms stand up. A place that trades is
  // on a generator, by candle, or shut (grid.js).
  const camDead = (c) => !litAt(c.x, c.z) && (floor(abs(c.x) + abs(c.z)) % 10) < 7
  const tollOut = (t) => !litAt(t.x, t.z)
  const tradingAt = (kind, x, z) => (mains.resting('fuel:' + round(x) + ',' + round(z)) ? 'generator' : trading(kind, x, z, litAt(x, z)))
  const cams = createCameras(cameraRows), licence = createLicence(storage ?? undefined), camWarned = new Map()
  // Somebody else's number plates (cleanplates.js).
  const plates = createCleanPlates(licence, { now: () => played, random })
  function platesNews(n) {
    if (n === 'strike') schedule(() => { if (plates.on) say('They have half of this number plate. One more offence in front of them and it is burnt', 4) }, 3200)
    else if (n === 'blown') { tools.cloned = 0; say('The cloned plates are burnt. They know this car again', 5, { level: 'alarm', key: 'plates' }) }
    else if (n === 'over') say('The cloned plates are on the list now. They are no use any more', 5, { key: 'plates' })
  }
  let newcomer = played < 60, drivenFor = 0
  const savePlayed = () => { try { (storage ?? localStorage).setItem(PLAYED, String(round(played))); playedSaved = played } catch {} }
  // The throttled savers (docket points, bent-contact clocks, hustle lifetime) only write every
  // few seconds while driving. Flush them when a panel opens (above), when free roam is left
  // (leave()) and when the page goes away, so the last seconds are not lost on reload.
  function flushSaves() { try { docket.save(); bent.save(); hustle.save(); licence.tick(played); savePlayed(); empire.save(); guild.save(); mod.save(); calendar.save(); deeds.save(); book.save() } catch {} features.run('save') }
  const flushOnHide = (e) => { if (e?.type !== 'visibilitychange' || document.hidden) flushSaves() }
  window.addEventListener('pagehide', flushOnHide)
  document.addEventListener('visibilitychange', flushOnHide)
  function cameraRules(dt, limitKmh) {
    played += dt
    // A new player's key card (#rw-hint): up until they have driven for twelve seconds.
    if (newcomer) {
      if (car.speed > 5) drivenFor += dt
      newcomer = drivenFor < 12
      $('hint').hidden = !newcomer
    }
    if (played - playedSaved > 15) savePlayed()
    for (const e of cams.frame(car, { limit: limitKmh, now: played, dead: camDead })) {
      if (plates.on && !job?.police) {
        flash = max(flash, 0.7)
        say('Speed camera: ' + e.kmh + ' in a ' + e.limit + '  ·  somebody else gets that fine', 4)
        continue
      }
      const t = job?.police ? null : licence.speeding(e.kmh, e.limit, played)
      if (!t) continue
      flash = max(flash, 0.7)
      cue('camera-flash', { kmh: e.kmh, limit: e.limit, fine: t.fine })
      say('Speed camera: ' + e.kmh + ' in a ' + e.limit + '  ·  ' + (t.court ? 'summons, ' : money(t.fine) + ', ') + t.points + (t.points === 1 ? ' point' : ' points') + '  ·  ' + licence.points + ' of 12', 5)
      if (t.court) filed('speeding')
    }
    // A warning board's worth of notice: once per camera ahead of the car, within 250 m.
    for (const c of cams.near(car.x, car.z, 250)) {
      const ahead = (c.x - car.x) * sin(car.h) - (c.z - car.z) * cos(car.h)
      if (ahead < 40 || (camWarned.get(c.id) ?? -Infinity) > played - 120) continue
      if (c.facing !== null && abs(atan2(sin(car.h - (c.facing * PI) / 180), cos(car.h - (c.facing * PI) / 180))) > 1.2) continue
      camWarned.set(c.id, played)
      say('Speed camera ahead' + (c.limit ? '  ·  ' + c.limit : ''), 3)
    }
    if ((tick & 31) === 0) {
      licence.tick(played)
      owedTotal = licence.owed(played).reduce((n, f) => n + f.due, 0)
      const out = licence.suspended(played)
      if (out && !wasSuspended) { say('Licence suspended: over ' + 12 + ' demerit points', 5); hustleOnly('suspended') }
      wasSuspended = out
    }
    // An unpaid fine turned enforcement order: any unit or Metro officer who sees the car stops it.
    if (owedTotal > 0 && chase.heat === 0 && !racing() && (orderIn -= dt) <= 0) {
      orderIn = 40
      if (licence.order(played)) offence(1, 140)
    }
  }
  function payFines() {
    if (!licence.owed(played).length) return false
    const r = licence.pay(wallet, played)
    fined += r.paid
    if (r.paid) hustleOnly('fine', { amount: r.paid, paid: r.paid })
    owedTotal = licence.owed(played).reduce((n, f) => n + f.due, 0)
    say(r.count ? 'Traffic fines paid  ·  ' + money(r.paid) : 'Not enough cash for the traffic fines', 3)
    return true
  }
  const hotspots = createHotspots((lat, lon) => proj.world(lat, lon), shopsDoc?.police ?? [])
  const jack = createHijack({ random })
  const trade = createStreetTrade({ scene, city, ground, shops: shopsDoc, random,
    ranks: manifest.pois.filter((p) => p[1] === 'rank').map((p) => [p[2], -p[3]]) })
  let zone = null, zoneSaid = new Map(), drunkLook = 0
  // A blue light on the player's own dash (a feature sets it): what traffic makes way for, as for a convoy, and the
  // siren. And what the tools in the pockets need to know (inventory.js use()): a parked car alongside, somebody after
  // him by radio or by a tracker, whether he drives for the KSS, until when (clock) his plates say somebody else, and
  // what the pocket panel says about a thing as it stands now, hint(id).
  const escort = { clear: null, siren: '' }, tools = { parked: false, tracked: false, blue: false, cloned: 0, hint: null }
  // bust: pulled over with a cooldrink possible { o, t, fine }; ask: the person at the window (robots.js news);
  // call: a contact's price on screen, waiting for the second key press.
  let bust = null, ask = null, call = null, recog = 0, wasChase = 0, lastFiled = -9, offerShown = ''
  const racing = () => job?.kind === 'dash' || !!job?.grid || !!job?.racers
  // With the police heat off nobody minds the speed and the robots of a race: a patrol comes for what gets hit in front of
  // it. Once there is a chase on, all of it counts again.
  const letRace = () => racing() && chase.heat <= 0
  // Against rivals the hustle goes on: what it banks there is style, a share of the purse (hustle.js styleOf).
  const styling = () => !!job?.racers && job.time > 0
  // A duel in the street is no job (streetracers.js), but nobody else starts something in the middle of one.
  const dueling = () => !!features.get('streetracers')?.duel || features.get('drags')?.race?.phase === 'tree'
  // Something KSS puts on the docket. Says so when the level goes up.
  function filed(name, detail) {
    const r = docket.note(name, detail)
    cases.note(name, detail)
    if (r?.up) { cue('wanted-up'); say('Docket: ' + r.title, 5, { level: 'story' }) }
    features.run('filed', name, detail)
    return r
  }
  // An offence a unit or a marshal saw, at most one charge every two seconds.
  function seenDoing(level) {
    if (clock - lastFiled < 2) return
    lastFiled = clock
    filed('offence', { level })
  }
  // The fine. times 2 when a cooldrink was refused. why: said first. tow: what the tow truck wants on top.
  function pulledOver(times = 1, why = '', tow = 0) {
    // They may keep him this time (features.js caught): then nothing is settled at the roadside.
    const kept = !mission && !!features.first('caught', { peak: max(peak, hotPeak), times, tow, borrowed: !!own })
    // In free roam the bust makes the paper, and the next run starts clean.
    if (!mission && !job && !kept) schedule(() => { if (running && !gogga && $('panel').hidden) headlines(() => hustle.reset()) }, 1800)
    noted('busted', { peak: max(peak, hotPeak) })
    filed('busted', { peak: max(peak, hotPeak) })
    // A story drive lost to a bust goes to game.js as one (story.finish: the court case reads the stars).
    if (mission && job) caught = { busted: true, stars: Math.ceil(max(peak, hotPeak)), top: 8, world: true }
    // They search the car (inventory.js): charges for what they find, and the pistol is taken.
    nightOut?.search(1)
    chase.clear()
    wasHot = hotPeak = 0
    // The fine grows with how far the chase escalated. It is taken from the wallet, never below zero.
    const due = kept ? 0 : max(0, round((400 + 350 * Math.ceil(peak) + (job?.heat ? 500 : 0)) * times * (1 - tuned('fine', empire.perks().fineDiscount, { due: true }))))
    let paid = 0
    try { if (due) paid = fine(due, KSS + ' fine') || 0 } catch {}
    fined += paid
    if (due) hustleOnly('fine', { amount: due, paid })
    peak = 0
    const towed = kept || !tow ? '' : towAway(tow), owed = kept ? 0 : owe(due - paid, KSS + ' fine')
    if (owed) say((why ? why + ' ' : '') + 'Fined ' + money(due) + ': ' + (paid ? money(paid) + ' paid, ' + money(owed) + ' on your record.' : 'nothing on you, so all of it goes on your record.') + towed + (tow ? '' : ' Car released at the roadside.') + ' Z pays what you owe', 7, { level: 'alarm' })
    else if (towed) say(why + ' Fined ' + money(paid) + '.' + towed, 7, { level: 'alarm' })
    else if (!kept) say((why ? why + ' ' : '') + 'Pulled over by ' + KSS + '. ' + (paid >= due ? 'Fined ' + money(paid) + '.' : paid ? 'Fined ' + money(due) + '. ' + money(paid) + ' was all you had.' : 'Fined ' + money(due) + ', but your pockets are empty.') + ' Car released at the roadside.', 6, { level: 'alarm' })
    flash = 1
    Object.assign(car, { vx: 0, vz: 0, w: 0 })
    if (job) end(false, 'Pulled over')
    music?.track?.(1)
    return kept
  }
  // Sharp Sharp Towing brings the car back, for money: what is not in the wallet goes on the record.
  function towAway(tow) {
    let paid = 0
    try { paid = fine(tow, 'Sharp Sharp Towing, the tow') || 0 } catch {}
    fined += paid
    const owed = owe(tow - paid, 'Sharp Sharp Towing')
    return ' Sharp Sharp Towing: ' + money(tow) + (owed >= tow ? ', all of it on your record.' : owed ? ', ' + money(owed) + ' of it on your record.' : '.')
  }
  // A wreck in a chase (cleanplates.js wreckEnd): they pull him out of it, or nobody saw and he walks away without it.
  function wreckedOut(w) {
    bust = null
    cue(w.end === 'bust' ? 'busted' : 'on-foot')
    loseBounty()
    if (w.end === 'bust') return pulledOver(1, 'They pulled you out of the wreck.', w.tow)
    chase.clear()
    peak = wasHot = hotPeak = 0
    say('You left the car and walked. Nobody saw you go.' + towAway(w.tow), 7, { level: 'story' })
    music?.track?.(1)
    return false
  }
  // The officer gets the paperwork wrong (mistakes.js): the ticket goes to somebody else and the car goes free.
  function wrongTicket() {
    chase.clear()
    wasHot = hotPeak = peak = 0
    say('The officer wrote down the wrong number plate. Somebody else is paying for this. Go!', 6)
    music?.track?.(1)
  }
  function settleBust(choice) {
    const b = bust
    if (!b) return
    if (choice === 'bribe' && wallet.cash < b.o.price) return say('Not enough cash on you for that', 2)
    bust = null
    if (choice !== 'bribe') return !job && slips.paperwork() ? wrongTicket() : pulledOver(1)
    const r = attempt(b.o, random)
    bent.bribed(r, r === 'accepted' ? b.o.price : 0)
    if (r === 'accepted') {
      wallet.spend(b.o.price, KSS + ' cooldrink')
      fined += b.o.price
      filed('bribe')
      cue('bribe-accepted')
      chase.clear()
      wasHot = hotPeak = 0
      peak = 0
      say('The officer pockets ' + money(b.o.price) + ' and waves you on', 4)
      music?.track?.(1)
    } else if (r === 'sting') {
      const top = max(peak, hotPeak)
      filed('sting')
      cue('bribe-sting')
      chase.clear()
      chase.raise(min(8, Math.ceil(top) + 2), 8)
      sayNow('Undercover! That was a sting. Drive!', 4)
      music?.track?.(2)
    } else {
      filed('bribe-refused')
      cue('bribe-refused')
      pulledOver(2, 'The officer will not take it. The fine is doubled.')
    }
  }
  function settleTrap(choice) {
    const t = traps.ticket
    if (!t) return
    if (choice === 'bribe' && wallet.cash < t.bribe) return say('Not enough cash on you for that', 2)
    const r = traps.settle(choice, random, { cash: wallet.cash })
    if (!r) return
    if (r.outcome === 'paid' || r.outcome === 'refused') {
      const trapDue = max(0, round(r.paid * (1 - tuned('fine', empire.perks().fineDiscount, { due: true }))))
      let paid = 0
      try { paid = fine(trapDue, KSS + ' speeding fine') || 0 } catch {}
      fined += paid
      hustleOnly('fine', { amount: trapDue, paid })
      const owed = owe(trapDue - paid, KSS + ' speeding fine'), short = owed ? '  ·  ' + money(owed) + ' of it on your record' : paid < trapDue ? '  ·  ' + money(paid) + ' was all you had' : ''
      if (r.outcome === 'refused') {
        bent.bribed('refused')
        filed('bribe-refused')
        cue('trap-refused')
        say('The officer will not take it. Speeding fine doubled: ' + money(trapDue) + short, 5)
      } else { cue('trap-paid'); say('Speeding fine ' + money(trapDue) + short, 4) }
    } else if (r.outcome === 'bribed') {
      wallet.spend(r.paid, KSS + ' cooldrink')
      fined += r.paid
      bent.bribed('accepted', r.paid)
      filed('bribe')
      cue('trap-bribed')
      say(money(r.paid) + ' for a cooldrink. The officer waves you on', 4)
    } else {
      bent.bribed('sting')
      filed('sting')
      cue('bribe-sting')
      chase.raise(3)
      sayNow('Undercover! The officer radios it in', 4)
      music?.track?.(2)
    }
  }
  // Z (pay) and X (cooldrink) answer whichever officer is waiting: a bust first, then a speed trap. F is
  // fullscreen everywhere (game.js).
  function answer(choice) {
    if (bust) settleBust(choice)
    else if (traps.state === 'stopped') settleTrap(choice)
    else if (choice === 'fine') payFines()
  }
  function giveAtRobot() {
    const p = robots.asking
    if (!p || !ask) return
    const amount = ask.ask ?? ASK[p.kind] ?? 10
    const label = p.kind === 'vendor' ? 'Bought ' + (p.item || 'something') + ' at the robot' : p.kind === 'washer' ? 'Window wash' : 'Given at the robot'
    if (!wallet.spend(amount, label)) return say('No cash on you', 2)
    robots.give(amount)
    hustleOnly('gift')
    ask = null
  }
  // The bent contacts bought on the black market. The first press shows the price, a second within 4 s pays.
  function callContact(id, key) {
    const c = BENT[id]
    if (!fame.owns(id)) return say('You do not have ' + c.name.toLowerCase() + '’s number. The black market sells it.', 3)
    const q = bent.quote(id, { heat: chase.heat, level: docket.level, marked: docket.marked ?? 0 })
    if (!q.ok) return say(q.why, 3)
    if (call?.id !== id || clock > call.until) {
      call = { id, until: clock + 4 }
      return say((id === 'dispatcher' ? tuned('dispatcher', c.name) : c.name) + ': ' + money(q.price) + '. Press ' + key + ' again to pay.', 4)
    }
    call = null
    const r = bent.use(id, { heat: chase.heat, level: docket.level, marked: docket.marked ?? 0, pay: (n, l) => wallet.spend(n, l) })
    if (!r.ok) return say(r.why === 'cash' ? 'Not enough cash: ' + money(r.price) : r.why, 3)
    fined += r.price
    cue(id)
    if (id === 'dispatcher') {
      chase.heat = max(1, chase.heat - r.stars)
      chase.unseen = max(chase.unseen, 30)
      chase.blind = max(chase.blind ?? 0, r.blind ?? 10)
      say(tuned('dispatcher', 'The dispatcher') + ' sends them the wrong way' + (r.stars ? '  ·  ' + r.stars + (r.stars > 1 ? ' stars' : ' star') + ' off' : ''), 4)
    } else {
      docket.drop()
      say('The docket goes missing. Now: ' + docket.title, 5)
    }
  }
  // Where a speed trap parks: the left verge of a main road ahead, facing the way the car is going.
  function trapPlace(x, z) {
    const r = city.nearestRoad(x, z, 90, (e) => e.kind <= 4 && !e.lift && !(e.flags & (F.link | F.bridge | F.tunnel)) && e.len > 80)
    if (!r) return null
    const h = cos(r.h - car.h) >= 0 ? r.h : r.h + PI, off = r.e.width / 2 + 2.6
    const x1 = r.x - cos(h) * off, z1 = r.z - sin(h) * off
    if (city.inBuilding(x1, z1)) return null
    return { x: x1, z: z1, h, y: r.y }
  }
  const ROUGH = 0.35
  const HIDE_SAY = {
    'hideout-near': (p) => 'Hideout: the ' + p.kind.toLowerCase() + ' in ' + p.place + '. Pull in out of sight and stop to lay low',
    'hideout-in': (p) => 'Laying low in ' + p.place + (p.repair ? '  ·  the workshop is patching the car up' : ''),
    'hideout-burnt': (p) => hide.keeper?.has(p.id) ? KSS + ' saw you turn in at your own lock-up. Shut for a minute, and lose them first next time' : KSS + ' saw you go in. The ' + p.kind.toLowerCase() + ' in ' + p.place + ' is burnt for five minutes',
    'hideout-clear': () => 'The heat is off. Nobody followed you in',
  }
  function streetLife(dt, road) {
    bent.tick(dt)
    backFrame(dt)
    if (chase.heat <= 0 && !job?.racers) raceHeat = false
    if (licence.clean) {
      platesNews(plates.frame(dt, { heat: chase.heat, near: chase.heat > 0 ? unitNear() : Infinity, seen: chase.seen }))
      tools.cloned = plates.on ? clock + plates.left : 0
    }
    // The docket: time in sight of a unit, and time at large.
    if (!racing() && !mission && docket.tick(dt, { heat: chase.heat, seen: chase.seen, hidden: !!car.hidden })) { cue('wanted-up'); say('Docket: ' + docket.title, 5, { level: 'story' }) }
    const fx = docket.effects
    chase.blockScale = tuned('block', fx.block)
    traffic.patrols = tuned('patrols', 1) // KSS cars among the others, times so many
    // A fresh chase opens at the docket's floor, or at what the features make of it: a warrant, hot ground.
    const open = tuned('open', fx.open)
    if (chase.heat > 0 && wasChase === 0 && open > 1 && chase.heat < open) chase.raise(open - floor(chase.heat), open)
    wasChase = chase.heat
    // A patrol that knows the plates: close, in view, and the car slow enough to read them.
    if (chase.heat === 0 && fx.recognise < Infinity && !bust && !car.hidden && !job?.police && !plates.on) {
      const near = car.speed < 8 && !!patrolNear(40)
      recog = near ? recog + dt * (nightOut?.feel.seen ?? 1) : max(0, recog - dt)
      if (recog > fx.recognise && recog > fx.recognise * tuned('grace', 1)) {
        recog = 0
        chase.raise(open, 5)
        sayNow(KSS + ' patrol ran the plates  ·  ' + docket.title, 4)
        music?.track?.(2)
      }
    } else recog = 0
    // Hideouts: laid low, the car is out of sight, the chase cools faster and the docket's bar drains.
    const h = hide.frame(dt, car, chase)
    car.hidden = h.laying
    if (h.laying) {
      if (chase.heat > 0) coolChase(chase, dt, h.cool * (1 + empire.perks().heatDecayBonus))
      else docket.lay(dt)
      // Rough work in the dark: enough to drive on, and the rest is for a workshop (workshop.js).
      if (h.repair && car.damage > ROUGH) { car.damage = max(ROUGH, car.damage - h.repair * dt); wear.repair(h.repair * dt) }
    } else if (chase.heat > 0.5 && !chase.seen && chase.unseen > 8 + min(floor(chase.heat), 5)) {
      // The empire's perk, and a hoodie or a mellow driver (trip.js cool).
      const cool = (1 + empire.perks().heatDecayBonus) * (nightOut?.feel.cool ?? 1)
      if (cool > 1) coolChase(chase, dt, cool)
    }
    for (const n of h.news) {
      cue(n.name)
      const spot = n.spot ?? h.spot
      if (spot && HIDE_SAY[n.name]) say(HIDE_SAY[n.name](spot), 5)
    }
    // The case KSS is building, the tail, the phone; the gun and any hold-up under way.
    if (!racing() && !mission) cases.frame(dt, { car, level: docket.level, marked: docket.marked ?? 0, heat: chase.heat, racing: racing(), story: !!mission, bust: !!bust, hideout: h, night: weather?.night ?? 0, people: walkers.people })
    guns.frame(dt, { car, racing: racing(), story: !!mission, bust: !!bust, job: !!job, night: weather?.night ?? 0 })
    // Job offers by phone (the offer block by the gun): the hotter the docket, the sooner people call.
    if (!job && !mission && !bust && chase.heat <= 0 && !netSquad) {
      if (jobOffer && clock > jobOffer.until) { cases.close(jobOffer.id); jobOffer = null; offerWait = offerGap() }
      if (!jobOffer && (offerWait -= dt) <= 0) {
        const pool = jobOfferPool()
        // What is said only once, such as the race of the day, goes before the work that is always there.
        if (pool.length) sendJobOffer(pool.find((o) => o.sent) ?? pool[floor(random() * pool.length)])
        else offerWait = 30
      }
    }
    for (const n of border.frame(dt, car.x, car.z, { hold: racing() || !!mission || !!bust })) {
      if (n.type === 'border-out') sayNow(`You are leaving Gauteng. Turn back within ${n.left} s`, 4)
      else if (n.type === 'border-left' && n.left <= 10) say(`Leaving Gauteng  ·  ${n.left} s`, 1.1, { key: 'border', level: 'alarm' })
      else if (n.type === 'border-back') say('Back in Gauteng', 2, { key: 'border' })
      else if (n.type === 'border-gone') abandoned()
    }
    if ((rewardWait -= dt) <= 0) {
      rewardWait = 3
      const state = { progress: Number(storage?.getItem('need-for-kassie:career:2')) || 0, reputation: fame.level, zones: zones.bests, zoneCount: zones.list.length, takedowns: takedowns.state.total }
      for (const n of rewards.check(state)) { cue('rep-up'); say(`${n.name} won  ·  ${n.how}. It is waiting in your garage`, 7, { level: 'story' }); cards.honour(n.name, 'Won: it is in your garage') }
    }
    nightOut.frame(dt, { power: tradingAt, car: { x: car.x, z: car.z, h: car.h, speed: car.speed }, hour: hours, day: calendar.weekday, date: calendar.date.getDate(), heat: chase.heat, vehicle: build.vehicle,
      busy: racing() || !!mission || !!bust || !!job || wreck > 0 || !!heldNow(), hidden: !!car.hidden || !!features.get('manhunt')?.unwatched, boost: car.tank, broken: car.damage,
      wheel: (worse?.pull ?? 0) !== 0 || (worse?.wobble ?? 0) > 0, parked: tools.parked, tracked: tools.tracked, blue: tools.blue, hint: tools.hint })
    netplayFx.boost = !!car.fire
    netplayFx.surge = (car.surge ?? 0) > 0
    netplayFx.brake = !!(car.brake && !car.reversing)
    netplayFx.drift = drifting(car)
    netplayFx.lights = !!lastLightsOut.lights
    netplayFx.brights = !!lastLightsOut.brights
    netplayFx.hazard = !!lastLightsOut.hazard
    netplayFx.signal = lastLightsOut.signal ?? 0
    netplayFx.siren = !!escort.siren
    netplayFx.dark = !!car.dark
    netplayFx.shunt = !!shuntCombat.state.active
    netplayFx.steer = car.steer ?? 0
    netplayFx.damage = car.damage ?? 0
    netplayFx.backfire = exhaustPop
    netplayFx.glowMode = controls.glowMode ?? 'solid'
    car.length = car.hl * 2
    car.width = car.hw * 2
    netplayFrameArg.car = car
    netplayFrameArg.night = weather?.night ?? 0
    netplayFrameArg.clock = clock
    netplayFrameArg.stuck = !!visions.held
    netplayFrameArg.contact = features.get('mparena')?.contactAllowed?.() ?? true
    netplay.frame(dt, netplayFrameArg)
    if (netplay.glare > 0) flash = max(flash, netplay.glare)
    highFrame(dt)
    // Speed traps on the main roads, out of a chase and never in a race.
    if (racing() || job?.police) { if (traps.state !== 'none') traps.clear() }
    else if (!bust)
      for (const n of traps.frame(dt, car, road, chase.heat, trapPlace)) {
        cue(n.name)
        if (n.name === 'trap-flagged') { filed('speeding'); sayNow('Speed trap: ' + n.over + ' km/h over the limit. Pull over within 350 m', 5) }
        else if (n.name === 'trap-evaded') {
          chase.raise(2)
          filed('evaded-trap')
          sayNow('You drove off from a speed trap. ' + KSS + ' is coming', 4)
          music?.track?.(2)
        }
      }
    // The people at the robots, and what waits there at night: not where a drag race is on (dragstrip.js).
    const crowd = !!features.get('drags')?.busy
    const guardedBlock = !!features.get('streetvoice')?.guarded?.(car.x, car.z)
    for (const n of robots.frame(dt, crowd ? { x: car.x, z: car.z, h: car.h, speed: 9 } : car, { night: guardedBlock ? 0 : (weather?.night ?? 0), glass: glassOf(), cash: wallet.cash, random, wet: weather?.wetness ?? 0, danger: guardedBlock ? 0 : (zone?.danger ?? 0) * (blackout ? 1.3 : 1), open: worse.windows.left })) {
      cue(n.name, n) // the kind decides the line (washer, vendor) and whether the glass held
      if (n.name === 'robot-ask') ask = n
      else if (n.name === 'robot-thanks') say(n.kind === 'vendor' ? 'Sharp, thank you' : n.kind === 'washer' ? 'Clean windscreen. Thank you' : 'Thank you. God bless', 3)
      else if (n.name === 'robot-grab') { if (n.held) say('Someone tried the passenger window. The glass held', 4) }
      else if (n.name === 'robot-grabbed') {
        const take = min(n.lost, wallet.cash)
        if (take > 0) wallet.spend(take, 'Smash-and-grab')
        car.damage = min(1, car.damage + 0.02)
        say(take ? 'Smash-and-grab: ' + money(take) + ' gone through the passenger window' : 'Smash-and-grab: a broken window, and nothing on the seat to take', 5)
      } else if (n.name === 'robot-grab-escaped') say('Someone was going for the passenger window. You pulled off in time', 3)
    }
    if (!robots.asking) ask = null
    // Carjacking hotspots: said on the way in, once in a while per station.
    zone = hotspots.at(car.x, car.z)
    if (zone && clock - (zoneSaid.get(zone.station) ?? -1e9) > 600) {
      zoneSaid.set(zone.station, clock)
      say('Carjacking hotspot  ·  ' + zone.note + '. Do not stop for long', 7)
      gpsSay(satnav.event('hotspot'))
    }
    // A try only out of a chase, in free roam or an ordinary job; never in a race or a story drive.
    if (racing() || crowd || bust || mission || chase.heat > 0 || car.hidden || traps.state === 'stopped' || features.get('empire')?.guarded || guardedBlock) { if (jack.state !== 'none') jack.clear() }
    else
      for (const n of jack.frame(dt, car, { danger: (zone?.danger ?? 0) * (blackout ? 1.35 : 1), night: weather?.night ?? 0, glass: glassOf(), armour: s.armour ?? 0 })) {
        cue(n.name)
        if (n.name === 'hijack-start') { sayNow('Boxed in! A car has cut across your nose. Drive, now', 4); music?.track?.(2) }
        else if (n.name === 'hijack-escaped') say('You got away from a carjacking', 4)
        else if (n.name === 'hijack-held') say('They tried the doors and the glass held. They ran', 5)
        else if (n.name === 'hijacked') {
          // Taken at gunpoint; Sbu is left at the roadside unhurt. The car is tracked down and returned.
          const take = min(wallet.cash, 2000), fee = min(wallet.cash - take, 1200)
          if (take > 0) wallet.spend(take, 'Carjacked')
          if (fee > 0) wallet.spend(fee, 'Vehicle recovery')
          car.damage = min(1, car.damage + 0.2)
          car.vx = car.vz = 0
          say('Carjacked at gunpoint. You were left at the roadside, unhurt. Jackal Recovery tracked the car down' + (take ? '  ·  ' + money(take) + ' cash gone' : '') + (fee ? '  ·  recovery ' + money(fee) : ''), 8, { level: 'alarm' })
          if (job) end(false, 'Carjacked: the job is lost')
        }
      }
    // The car across the nose is solid: drive round it or back out.
    const jb = jack.block
    if (jb) {
      const dx = car.x - jb.x, dz = car.z - jb.z, d = hypot(dx, dz)
      if (d < 2.7 && d > 1e-3) { car.x = jb.x + (dx / d) * 2.7; car.z = jb.z + (dz / d) * 2.7 }
    }
    // Live load-shedding schedule & grid status chip.
    if ((gridWait -= dt) <= 0) { gridWait = 1; syncGrid(true) }
    tickRoamers(dt)
    for (const ev of empire.tick(dt, { heat: chase.heat })) features.get('empire')?.news(ev)
    // A boom not waited for.
    for (const n of tollgates.update(dt, { car, traffic, out: tollOut })) {
      car.damage = min(1, car.damage + 0.015)
      bump(n.speed * 0.25)
      say(`Boom broken · ${n.name}`, 3)
    }
    // Toll gantries and plazas along Gauteng's freeways.
    if (!racing() && !bust)
      for (const n of tolls.frame(clock, car, { drafting: vip.draft, platesSwapped: !!car.hidden || plates.on || !!features.get('networks')?.tollFree, chasing: chase.heat > 0, deferred: true })) {
        if (n.name === 'toll-paid') {
          n.fee = tuned('toll', n.fee, n) // nothing while they are scrapped (gantrylife.js)
          if (!n.fee) say(`${n.gantry} · nobody is counting this week`, 2.5)
          else if (wallet.spend(n.fee, n.gantry)) {
            n.commit?.()
            say(`${n.gantry} · e-tag −${money(n.fee)}`, 2.5)
          } else cue('toll-unpaid', { gantry: n.gantry, fee: n.fee })
        } else if (n.name === 'toll-dodged') {
          say(`${n.gantry} dodged at ${n.kmh} km/h`, 3)
          cue('toll-dodged', { gantry: n.gantry, fee: n.fee })
        } else if (n.name === 'toll-exempt') {
          say(`${n.gantry} cleared · ${n.why === 'convoy' ? 'minister convoy draft' : plates.on || car.hidden ? 'clean plates' : 'the Long Line knows the man'}`, 2.5)
          cue('toll-exempt')
        }
      }
    // The blue-light convoy: free roam only (unless a convoy mission spawned it).
    if (!vip.on) calledUp = false
    if (racing() || bust) { if (vip.on) vip.clear() }
    else {
      const blockers = []
      if (vip.on) {
        if (chase.block) {
          for (const u of chase.units) if (u.role === 3) blockers.push({ x: u.car.x, z: u.car.z, y: u.car.y, radius: 4, hard: true })
          blockers.push({ x: chase.block.cx, z: chase.block.cz, y: chase.block.y, radius: chase.block.half ? min(9, chase.block.half + 1.5) : 9, hard: true })
        }
        for (const w of chase.wrecks) blockers.push({ x: w.car.x, z: w.car.z, y: w.car.y, radius: 2.8, hard: true })
        for (const w of hunters.wrecks) blockers.push({ x: w.car.x, z: w.car.z, y: w.car.y, radius: 2.8, hard: true })
        for (const o of unrest?.obstacles ?? []) blockers.push({ x: o.x, z: o.z, y: o.y, radius: (o.r ?? 1.2) + 1.5, hard: !!o.fixed })
        const lead = vip.cars[0]
        if (lead && extras?.blocks) {
          for (const b of extras.blocks(lead.x, lead.z, 28, lead.y)) blockers.push({ x: b.x, z: b.z, y: b.y, radius: (b.r ?? 1) + 1, hard: true })
        }
      }
      const holdVip = !!(job && !job.convoy) || !!mission || racing() || !!bust
      vip.docket = docket.level
      for (const n of vip.frame(dt, car, job?.convoy ? 0 : chase.heat, { hold: holdVip, blockers, night: ministersOut(hours) })) {
        if (n.name === 'vip-slip') {
          if (n.distance < 160) say(n.who + (n.kind === 'wide' ? ' runs wide' : n.kind === 'lockup' ? ' locks the brakes' : ' spins it'), 2.5)
          continue
        }
        if (n.name === 'vip-outrun') {
          cue('race-won')
          pay(n.prize, 'You outran the Cabinet')
          continue
        }
        const racing_ = n.tier === 'night'
        cue(racing_ && n.name === 'vip-coming' ? 'minister-race' : n.name)
        if (racing_ && n.name === 'vip-coming') say(`${n.count} ministers are racing each other behind you, no escort. Stay in front of them for ten seconds and it pays`, 6)
        else if (racing_ && n.name === 'vip-broken') say(`A minister is out of the race! Stop beside the car for the dashcam (${money(n.dossier)})`, 6)
        else if (racing_ && n.name === 'vip-dossier') {
          // Who would they report it to? No stars for this one.
          pay(round(n.amount * (1 + empire.perks().megaContractBonus)), 'Dashcam of a racing minister')
        }
        else if (n.name === 'vip-coming') {
          if (n.tier === 'state') cue('vip-state')
          else if (n.tier === 'cabinet') cue('vip-cabinet')
          else if (n.tier === 'deputy') cue('vip-deputy')
          say(`Blue lights in the mirror: ${n.title ?? 'a minister’s convoy'} (${n.count ?? vip.cars.length} cars). Keep left and let it by`, 5)
        }
        else if (n.name === 'vip-broken') say(n.role === 'principal' ? `The ${vip.minister}’s car is broken! Stop beside it to grab the dossier (${money(n.dossier ?? vip.dossier)})` : `A convoy car is broken! Hold beside the motorcade to grab the dossier (${money(n.dossier ?? vip.dossier)})`, 6)
        else if (n.name === 'vip-dossier') {
          const payout = round((calledUp ? book.forced(n.amount) : n.amount) * (1 + empire.perks().megaContractBonus))
          // Sold on the spot, unless a feature asks him what to do with it first (features.js dossier).
          const sell = () => pay(payout, `Minister dossier · ${n.title}`), kept = !job?.convoy && features.first('dossier', { amount: payout, title: n.title }, sell)
          if (!job?.convoy && !kept) sell()
          book.convoy()
          guild.progressGoal('dossiers', 1)
          fame.note('hot-job', { heat: n.tier === 'state' ? 8 : 4 })
          raiseChase(n.tier === 'state' ? 8 : n.tier === 'cabinet' ? 6 : 4, n.tier === 'state' ? 8 : 6)
          say(`Sealed dossier grabbed!${job?.convoy || kept ? '' : ' +' + money(payout)} · ${n.tier === 'state' ? 'Task Force Ndlovu deployed' : 'every KSS unit in Gauteng wants you'}`, 6)
        } else if (n.name === 'vip-obstructed') {
          chase.raise(2)
          filed('convoy', { level: 1 })
          say('You are holding up the minister’s convoy. The escort has called it in', 4)
          music?.track?.(2)
        } else if (n.name === 'vip-draft') say('Tucked in behind the convoy: slipstream boost & zero speeding fines', 3)
      }
      // Drafting behind the blue-light brigade feeds a smooth boost refill and slight slipstream pull.
      if (vip.draft && car.speed > 20) {
        car.tank = min(1, car.tank + dt * 0.08)
        car.vx += sin(car.h) * dt * 1.4
        car.vz -= cos(car.h) * dt * 1.4
      }
    }
    for (const c of vip.cars) {
      const sy = city.surface(c.x, c.z, (c.y ?? terrain.height(c.x, c.z)) + 4, SUP)
      c.y = sy.y + (!sy.e && !sy.roof && city.mapped?.rise ? city.mapped.rise(c.x, c.z) : 0)
    }
    traffic.yieldTo = vip.on ? vip.clearAhead : escort.clear
    traffic.plough = vip.on ? vip : null
    if (vip.on) {
      const hit = vip.contact(car.x, car.z, car.vx, car.vz, { y: car.y, h: car.h, hw: car.hw, hl: car.hl })
      const armour = (s.armour ?? 0) >= 0.5 ? 1 : s.armour ?? 0
      if (hit?.shove) {
        // The escort drove into you to clear the road: shoved towards the kerb, spun a little. No offence.
        car.vx += hit.push[0]; car.vz += hit.push[1]
        car.w = (car.w ?? 0) + hit.spin
        car.damage = min(1, car.damage + (hit.damage ?? 0.05) * (1 - armour))
        bump(min(12, 4 + (hit.rel ?? 0) * 0.5))
        cue(hit.news?.name ?? 'vip-shoved', { role: hit.role })
        say(hit.role === 'racer' ? 'A minister put you on the kerb. No apology' : 'The minister’s escort shoved you out of the way', 3)
      } else if (hit) {
        bump(min(12, hit.rel * 0.6))
        if (hit.role !== 'racer') cue('vip-rammed', { role: hit.role })
        if (hit.role === 'racer') say('You hit a racing minister. They are not going to report it', 3)
        else if (hit.role === 'principal') {
          chase.raise(4, 5)
          filed('convoy', { level: 2 })
          say('You hit the minister’s car. Every unit in the city wants you', 5)
        } else { chase.raise(2); say('You hit the minister’s escort', 4) }
        if (hit.role !== 'racer') music?.track?.(2)
      }
      // The convoy's cars are not pushed by anything: separate and impulse-bounce the player via collide().
      for (const c of vip.cars) {
        if (abs((c.y ?? car.y) - car.y) >= 2.5) continue
        const cb = bodies[c.build.vehicle] ?? bodies[1]
        const vc = { x: c.x, z: c.z, h: c.h, vx: sin(c.h) * c.speed, vz: -cos(c.h) * c.speed, w: 0, hw: (cb?.width ?? 1.9) / 2, hl: (cb?.length ?? 4.8) / 2, mass: 20, tough: 20 }
        const r = collide(car, vc)
        if (!r) continue
        const harm = impact(car, r.a, { armour })
        if (harm > 0) crashed(r.a, harm)
      }
    }
  }
  // Police units, the private firms' cars, the hit squad and the minister's convoy drive into traffic as
  // hard as anyone: an ordinary car in the way is knocked aside (Traffic.contact), the heavier the unit
  // the further. Roadblock vehicles stand still and are left out. Heard when it is close.
  // The convoy's cars as traffic meets them: heavy, armoured, never harmed (no damage field).
  const convoyProbe = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, hw: 1.0, hl: 2.6 }
  // Near misses and gaps threaded (closecalls.js): every car within 25 m as its footprint, ids by kind
  // (traffic its index, rivals 1000+, units 2000+). Each call tops up the boost tank.
  // Wrecked traffic near the player is drawn as the full car (cars3d.js), with its dents and its
  // hazards flashing, in place of the instanced one (commuters.js skips it). At most six at once.
  const wreckMeshes = new Map(), crashSpots = []
  let crashesHeard = 0
  function drawWrecked(dt) {
    for (const [i, m] of wreckMeshes)
      if (!traffic.wrecked[i] || !traffic.state[i] || hypot(traffic.x[i] - car.x, traffic.z[i] - car.z) > 140) { scene.remove(m); m.userData.dispose?.(); wreckMeshes.delete(i) }
    for (let i = 0; i < traffic.n && wreckMeshes.size < 6; i++) {
      if (!traffic.wrecked[i] || !traffic.state[i] || wreckMeshes.has(i) || KIND_VEHICLE[traffic.kind[i]] == null) continue
      if (hypot(traffic.x[i] - car.x, traffic.z[i] - car.z) > 120) continue
      const k = traffic.kind[i], vehicle = KIND_VEHICLE[k]
      const m = buildCar({ ...factory[vehicle], vehicle, paint: paintFor(traffic.tint[i]), graphics: k === 3 ? 1 : 0, wing: 0, glow: 0 }, { detail: low ? 0 : 1 })
      scene.add(m)
      wreckMeshes.set(i, m)
    }
    for (const [i, m] of wreckMeshes) {
      // Scaled to the traffic car's length, as commuters.js draws it.
      const want = trafficLength[traffic.kind[i]] / (bodies[KIND_VEHICLE[traffic.kind[i]]]?.length ?? trafficLength[traffic.kind[i]])
      m.scale.setScalar(want)
      m.position.set(traffic.x[i], traffic.y[i] + 0.07, traffic.z[i])
      m.rotation.set(0, -traffic.h[i], 0, 'YXZ')
      m.userData.update?.({ speed: traffic.v[i], steer: 0, lights: false, hazard: true, time: clock, dt })
      dentsTo(m, { dents: traffic.dents[i] })
    }
  }
  const callOthers = []
  function nearMisses(dt) {
    let n = 0
    callOthers.length = 0
    const cx = car.x, cy = car.y, cz = car.z
    for (let i = 0, tn = traffic.n; i < tn; i++) {
      if (abs(traffic.x[i] - cx) > 25 || abs(traffic.z[i] - cz) > 25 || abs(traffic.y[i] - cy) > 3) continue
      const loose = traffic.state[i], k = traffic.kind[i], th = traffic.h[i]
      const o = (callPool[n++] ??= {})
      o.id = i; o.x = traffic.x[i]; o.z = traffic.z[i]; o.h = th
      o.vx = loose ? traffic.vx[i] : sin(th) * traffic.v[i]
      o.vz = loose ? traffic.vz[i] : -cos(th) * traffic.v[i]
      o.hw = k === 4 ? 1.25 : 0.9; o.hl = trafficLength[k] / 2
      callOthers.push(o)
    }
    const racers = job?.racers
    if (racers) {
      for (let j = 0, rl = racers.length; j < rl; j++) {
        const c = racers[j].car
        if (c && abs(c.x - cx) < 25 && abs(c.z - cz) < 25) {
          const o = (callPool[n++] ??= {})
          o.id = 1000 + j; o.x = c.x; o.z = c.z; o.h = c.h; o.vx = c.vx; o.vz = c.vz; o.hw = 0.93; o.hl = 2.25
          callOthers.push(o)
        }
      }
    }
    const cUnits = chase.units
    for (let j = 0, ul = cUnits.length; j < ul; j++) {
      const u = cUnits[j], c = u.car
      if (abs(c.x - cx) < 25 && abs(c.z - cz) < 25) {
        const b = builtFor(u), o = (callPool[n++] ??= {})
        o.id = 2000 + j; o.x = c.x; o.z = c.z; o.h = c.h; o.vx = c.vx; o.vz = c.vz; o.hw = b.hw; o.hl = b.hl
        callOthers.push(o)
      }
    }
    for (const e of calls.frame(car, callOthers, dt)) {
      car.tank = min(worse.cap, car.tank + e.boost)
      carLights.noteNearMiss(clock)
      const streak = e.streak > 1 ? '  ·  x' + e.streak : ''
      say((e.name === 'thread' ? 'Threaded the gap' : 'Near miss') + streak, 1.6)
      cue(e.name, { side: e.side, streak: e.streak })
      if (e.name === 'thread') punch(0.14, 0)
      if (e.id < 1000) rage.provoke(traffic, e.id, 'pass')
      const jp = jackpots.noteCloseCall(e.streak)
      if (jp) {
        const m = streetMult.hit('close', jp.cash)
        pay(m.scaledCash, jp.label)
        showCallout(jp.label, `+${money(m.scaledCash)} · ×${m.mult}`, 'blue', 2.0)
        playToneFX('drop')
        punch(0.22, 0)
      }
    }
  }
  // The hustle meter's lasting tricks: slip (heading against travel), air, and the opposing lanes. The street
  // under the car is looked up five times a second. South Africa keeps left: the wrong side of a two-way
  // street, or against a one-way, is oncoming.
  // Strips, ad boards and drops, every frame the world steps.
  function extrasFrame(dt) {
    const night = weather?.night ?? 0
    if (job || mission || bust) { if (zones.state.active) zones.cancel() }
    else {
      const fwd = car.vx * sin(car.h) - car.vz * cos(car.h), side = car.vx * cos(car.h) + car.vz * sin(car.h)
      const slip = car.speed > 3 ? abs(atan2(side, abs(fwd))) : 0
      for (const n of zones.frame(dt, { x: car.x, z: car.z, heading: car.h, speed: car.speed, slip, air: !!car.air })) stripNews(n)
    }
    marks.update(dt, { state: zones.state, city, time: clock, night })
    // Ad boards: found by driving through them fast; they never stop the car.
    if ((boardsIn -= dt) <= 0) { boardsIn = 0.25; nearBoards = boards.near(car.x, car.z, 350) }
    for (const n of boards.frame({ x: car.x, z: car.z, speed: car.speed, above: max(0, (car.y ?? 0) - ground(car.x, car.z)) })) {
      if (n.type !== 'board') continue
      ads.smash(n.i, { vx: car.vx, vz: car.vz })
      car.vx *= 0.97; car.vz *= 0.97
      thump(3)
      stage.event('board')
      hustleOnly('board')
      pay(n.reward, `Ad board ${n.found} of ${n.total}` + (n.milestone ? '  ·  every tenth pays extra' : ''))
      boardsIn = 0
    }
    ads.update(dt, { near: nearBoards, city, night, time: clock })
    adSites.update(dt, { x: car.x, z: car.z, night })
    trains.update(dt, { car })
    // Drops: the pieces fall, and a KSS unit they reach is wrecked as the player's takedown.
    const r = drops.update(dt, { car, units: chase.units, chase: chase.heat > 0, night, time: clock })
    const caughtUnits = []
    for (const u of r.caught) { if (!u.civil) { u.byPlayer = true; u.dropped = true; u.car.damage = 1; caughtUnits.push(u) } }
    let impactDrop = null
    for (const d of r.drops) {
      if (d.phase === 'start') say(d.name + '!', 2)
      else if (d.phase === 'impact') {
        impactDrop = d
        const far = hypot(d.x - car.x, d.z - car.z)
        bump(max(0, 9 - far / 6))
        if (sound() && far < 200) stage.play('crash-heavy', clamp(0.8 - far / 250, 0.1, 0.8), 0.8)
        walkers.scare(d.x, d.z, d.radius + 25)
      }
    }
    if (caughtUnits.length || impactDrop) {
      const cr = breakerSpec.onDropCatch(impactDrop?.key ?? 'drop', caughtUnits, {
        stars: floor(chase.heat),
        x: impactDrop?.x ?? caughtUnits[0]?.car?.x ?? car.x,
        z: impactDrop?.z ?? caughtUnits[0]?.car?.z ?? car.z,
      })
      if (cr.count > 0) {
        car.tank = min(worse.cap, car.tank + cr.boostAdd)
        if (cr.bonusCash > 0) pay(cr.bonusCash, cr.label)
        showCallout(cr.label, cr.bonusCash > 0 ? `+${money(cr.bonusCash)} · Dust blind 4s` : '+Boost · Dust blind 4s', 'fire', 2.4)
        punch(0.62, cr.hitStop)
      }
    }
    if (r.player) { car.damage = min(1, car.damage + 0.03); thump(5) }
    takedowns.frame(dt)
    netFrame(dt)
  }
  function stripNews(n) {
    const unit = n.kind === 'drift' ? ' points' : ' km/h'
    if (n.type === 'zone-start') { lastStripStars = 0; stage.event('zone-start'); say(`${STRIP[n.kind]}: ${stripName(n.name)}. Three stars at ${n.par[2]}${unit}`, 3) }
    else if (n.type === 'zone-done') {
      stage.event('zone-done')
      const stars = '★'.repeat(n.stars) + '☆'.repeat(3 - n.stars)
      say(`${stripName(n.name)}: ${round(n.score)}${unit}  ${stars}` + (n.best ? '  ·  personal best' : ''), 5)
      if (n.reward > 0) pay(n.reward, `${STRIP[n.kind]}  ·  ${stripName(n.name)}`)
      hustleOnly('zone', { id: n.id, stars: n.stars, threeStars: n.threeStars })
      if (n.stars > 0 || n.best) {
        showCallout(
          n.best ? 'STRIP PERSONAL BEST!' : `${STRIP[n.kind].toUpperCase()} ${stars}`,
          `${stripName(n.name)} · ${round(n.score)}${unit}${n.reward > 0 ? ' · +' + money(n.reward) : ''}`,
          n.stars >= 3 ? 'gold' : 'mint',
          2.6,
        )
        playToneFX(n.stars >= 3 || n.best ? 'streak' : 'drop', 0.85)
        punch(n.stars >= 3 ? 0.34 : 0.18, n.stars >= 3 ? 0.04 : 0)
      }
      lastStripStars = 0
    } else if (n.type === 'zone-fail') {
      lastStripStars = 0
      stage.event('zone-fail')
      say(`${stripName(n.name)}: run off. ` + (n.reason === 'back' ? 'You turned back' : 'You left the road'), 3)
    } else if (n.type === 'zone-hit') say(`Crash: ${round(n.lost)} drift points lost`, 2)
  }
  function tookDown(news, w, sig = null) {
    for (const n of news) {
      if (n.type !== 'takedown') continue
      hustleOnly('takedown', { kind: n.kind })
      noted('takedown', { kind: n.kind })
      stage.event('takedown')
      const m = streetMult.hit('takedown', 0)
      tactical.reduceCooldown(8)
      if (sig?.boostAdd > 0) car.tank = min(worse.cap, car.tank + sig.boostAdd)
      const title = sig && sig.signature !== 'standard' ? sig.label : 'TAKEDOWN!'
      const sigTag = sig && sig.mult > 1 ? ` · ×${sig.mult}` : ''
      showCallout(title, `${UNIT_NAMES[n.kind] ?? 'Unit'}${sigTag}${n.streak > 1 ? ` · ×${n.streak}` : ''} · ×${m.mult} · -8s tech`, 'fire', 2.3)
      punch(0.68, 0.11)
      say(`${title} ${UNIT_NAMES[n.kind] ?? 'unit'}  ·  bounty ${money(round(n.held))}` + (n.streak > 1 ? `  ·  ${n.streak} in a row` : ''), 3)
      if (w && clock - shotAt > 8) { shot = { car: w.car, t: 1.6, a: car.h + PI * 0.7 }; shotAt = clock }
    }
  }
  // ---- crime networks (networks.js) ---------------------------------------------------------------
  // The two crews of crime.js belong to two of the networks: work for a crew counts with its network.
  const CREW_NET = { syndicate: 'ghost', inkabi: 'ledger' }
  // What a finished job does to the networks: work for one raises the player's standing with it and
  // lowers it with its rivals; a job against one hurts it, and the networks it supplies.
  function networked(done) {
    const news = []
    try {
      if (done.network && done.kind === 'run') news.push(...nets.note('cargo', { network: done.network }))
      if (done.against) news.push(...nets.note(done.police ? 'raid' : 'runner-hit', { network: done.against }), ...nets.note('job', { network: done.network }))
      if (CREW_NET[done.path]) news.push(...nets.note('job', { network: CREW_NET[done.path] }))
      if (AGAINST[done.id]) news.push(...nets.note('crossed', { network: CREW_NET[AGAINST[done.id]] }))
      if (done.id === 'cable') news.push(...nets.note('runner-hit', { network: 'copper' }))
    } catch {}
    netNews(news)
  }
  function netNews(news) {
    let told = false
    for (const n of news) {
      const net = NET[n.network]
      if (n.type === 'turf') {
        netAt = n.network ? n : null
        if (n.network && n.hostile && clock - netSaid > 30) { netSaid = clock; say(`${net.name} ground  ·  ${n.suburb}. They have marked you: keep moving`, 4) }
      } else if (n.type === 'lookout') say(`A lookout in ${n.suburb} is on the phone. ${net.name} know you are here`, 4)
      else if (n.type === 'squad') {
        if (job || mission || bust || racing() || netSquad) continue
        netSquad = { network: n.network, level: n.level, t: 0 }
        hunters.clear()
        hunters.raise(n.level)
        say(`${net.name} have sent their people. Get off their streets`, 4)
        music?.track?.(2)
      } else if (n.type === 'front-found') say(`Spotted: ${NET[n.front.network].name} ${n.front.kind} in ${n.front.suburb}. It is on your map`, 4)
      else if (n.type === 'title') say(`${net.name}: ${n.title}` + (n.title === 'Marked' ? '. Their people will come for you on their ground' : ''), 5)
      else if (n.type === 'turf-won' && !told) { told = true; say(`${net.name} have taken ${n.suburb}` + (n.from ? ` from ${NET[n.from].name}` : ''), 4) }
      else if (n.type === 'traced') say(`${net.name} worked out who called ${KSS}. They have marked you`, 5)
    }
  }
  // Turf, lookouts and fronts, looked at four times a second.
  function netFrame(dt) {
    netIn += dt
    if (netIn < 0.25) return
    const step = netIn
    netIn = 0
    if (!mission && !racing()) netNews(nets.frame(step, { x: car.x, z: car.z, speed: car.speed, night: weather?.night ?? 0 }, random))
  }
  // Boxed in by a network's people: they take some cash and let the car go. Nobody is hurt.
  function squadCaught() {
    features.run('heard', 'squad-caught', { network: netSquad.network })
    const net = NET[netSquad.network], take = min(wallet.cash, max(500, round((wallet.cash * 0.2) / 50) * 50))
    hunters.clear()
    netSquad = null
    Object.assign(car, { vx: 0, vz: 0, w: 0 })
    if (take > 0 && wallet.spend(take, net.name)) say(`Boxed in. ${net.name} took ${money(take)} off you and let you go. Stay off their streets`, 6)
    else say(`Boxed in. ${net.name} found nothing worth taking and let you go`, 5)
    if (!chase.heat) music?.track?.(1)
  }
  async function startNet(o, asked = false) {
    if (job || mission || travelling || netSquad || staying()) return
    if (!asked && features.first('hold', o, () => startNet(o, true))) return
    if (o.kind === 'run' && (hypot(o.from.x - car.x, o.from.z - car.z) > 1200 || !routable(car, o.from))) {
      // A pick-up across town: go there first, as the strips do, and start 220 m short of it.
      travelling = true
      panel('Travelling to the ' + o.from.label, [travelStrip()])
      const ax = o.from.x - o.to.x, az = o.from.z - o.to.z, k = 220 / max(1, hypot(ax, az)), prev = { x: car.x, z: car.z }
      const ok = await arrive(o.from.x + ax * k, o.from.z + az * k, (atan2(-ax, az) * 180) / PI)
      if (!ok) await arrive(prev.x, prev.z)
      travelling = false
      if (!running) return
      if (!ok) { closePanel(); return say('No street there. Back where you were', 4) }
    }
    closePanel()
    if (o.kind === 'run') {
      const reach = hypot(o.from.x - car.x, o.from.z - car.z) + o.d
      begin({ id: 'net-run', name: o.name, kind: 'run', pace: 13, heat: o.heat, network: o.network },
        { stops: [[o.from.label, o.from.x, o.from.z], [o.to.label, o.to.x, o.to.z]], drops: [...o.drops], limit: 60 + (reach * 1.4) / 13, pay: o.pay, text: o.text })
    } else {
      const r = city.nearestRoad(car.x + sin(car.h) * 90, car.z - cos(car.h) * 90, 140, (e) => e.kind < 8 && e.len > 30)
      if (!r) return say('No street nearby for that job')
      const t = { car: makeCar(r.x, r.z, r.h), kind: o.vehicle, health: 6, think: 0, input: { gas: 1, brake: 0, dir: 0 }, node: null }
      t.car.y = r.y
      begin({ id: 'net-hit', name: o.name, kind: 'stop', limit: 170, network: o.network, against: o.against }, { target: t, pay: o.pay, text: o.text })
    }
    say(job.text, 6)
  }
  const linkText = (id) => {
    const name = (x) => NET[x].name, of = (kind, a) => nets.links.filter((l) => l[2] === kind && l[a] === id).map((l) => name(l[1 - a]))
    const parts = [], to = of('supplies', 0), from = of('supplies', 1), war = nets.links.filter((l) => l[2] === 'rivals' && l.includes(id)).map((l) => name(l[0] === id ? l[1] : l[0]))
    const guards = of('protects', 0), guarded = of('protects', 1)
    if (to.length) parts.push('Supplies ' + to.join(' and '))
    if (from.length) parts.push('buys from ' + from.join(' and '))
    if (guards.length) parts.push('protects ' + guards.join(' and '))
    if (guarded.length) parts.push('protected by ' + guarded.join(' and '))
    if (war.length) parts.push('at war with ' + war.join(' and '))
    return parts.join(', ').replace(/^./, (c) => c.toUpperCase()) + '.'
  }
  // The networks page of the job board (U): who they are, where they stand with the player, their work.
  function netBoard() {
    if (job || mission) return jobBoard()
    if (netSquad) { closePanel(); return say(`${NET[netSquad.network].name} are on you. Lose them first`, 3) }
    const rows = nets.list.map((n) => {
      const d = el('div', 'rw-net')
      d.style.borderLeftColor = n.colour
      const known = n.fronts.filter((f) => f.known).length
      d.append(
        el('strong', '', `${n.name}   ·   ${n.trade}   ·   ${n.title}`),
        el('small', '', `Boss: ${n.boss}. Holds ${n.turf.length} ${n.turf.length === 1 ? 'suburb' : 'suburbs'}, strength ${round(n.influence * 100)} %. Fronts found: ${known} of ${n.fronts.length}. ${linkText(n.id)}`),
        el('small', '', n.about), ...(features.get('networks')?.standing(n) ?? []),
      )
      return d
    })
    const more = features.get('networks')
    const work = [...nets.offers(car.x, car.z), ...more.offers()].sort((a, b) => nets.standing(b.network) - nets.standing(a.network)).map((o, i) => {
      const b = more.row(o, i, () => (o.kind === 'run' || o.kind === 'hit' ? startNet(o) : more.start(o)))
      if (o.kind === 'run') b.append(el('small', '', `Pick-up ${(hypot(o.from.x - car.x, o.from.z - car.z) / 1000).toFixed(1)} km away, then ${(o.d / 1000).toFixed(1)} km to the drop`))
      return b
    })
    const tip = button('', () => tipBoard())
    tip.dataset.key = 'T'
    tip.append(el('strong', '', `T  ${KSS} tip line`), el('small', '', 'Give ' + KSS + ' a front you have found and collect the reward. The network loses strength, and may work out who talked.'))
    panel('Crime networks', [
      el('p', '', more.warText()), ...rows,
      ...(work.length ? work : [el('p', '', 'No network has work for you near here. Networks that have marked you give none.')]),
      tip,
      button('Back to all jobs', () => jobBoard()),
      button('Close', closePanel, 'rw-main'),
      el('p', '', 'All five networks and everyone in them are invented. Fronts are spots on the street, never a mapped business. Hurt a network and its people will come for you on its ground; lose them, or hide.'),
    ])
    $('panel').dataset.board = 'nets'
  }
  function tipBoard() {
    const open = nets.list.flatMap((n) => n.fronts.filter((f) => f.known && !f.raided))
    const rows = open.slice(0, 9).map((f, i) => {
      const b = button('', () => {
        const r = nets.tip(f.id, random)
        if (!r) return
        closePanel()
        pay(tuned('front', r.cash), `${KSS} tip line  ·  ${f.label}`)
        netNews(r.news)
      })
      b.dataset.key = String(i + 1)
      b.append(el('strong', '', `${i + 1}  ${NET[f.network].name}   ·   ${f.label}`), el('small', '', `${KSS} raids it within the hour. ${NET[f.network].name}: ${nets.title(f.network)}.`))
      return b
    })
    panel(`${KSS} tip line`, [
      ...(rows.length ? rows : [el('p', '', 'You know no front to give. Drive past one and it goes on your map.')]),
      el('p', '', 'A network that trusts you is quicker to work out who talked.'),
      button('Back', () => netBoard()),
      button('Close', closePanel, 'rw-main'),
    ])
    $('panel').dataset.board = 'tip'
  }
  // Photo mode (photomode.js): the world holds still and photo mode draws until it is closed.
  // A path-traced studio picture of the car under the sky photo (pathshot.js), from the camera as it stands.
  async function studioShot(options = {}) {
    const sky = look.photos?.photo
    // The tracer draws into the game's canvas: the world holds still and draws nothing meanwhile.
    const held = paused
    paused = true
    try {
      return await pathShot({ renderer, car: mesh, camera, photo: sky, rotation: sky ? look.photos.rotation.y : 0, ground: ground(car.x, car.z), level: weather ? weather.ambient.intensity * 0.45 : 1, ...options })
    } finally {
      paused = held
    }
  }
  function photoMode() {
    if (photo || travelling || gogga) return
    closeToyWheel()
    closePanel()
    paused = true
    keys.clear()
    const night = weather?.night ?? 0
    const savedPose = {
      dirt: carDirt,
      lights: !!lastLightsOut.lights,
      dark: !!car.dark,
      hazard: !!lastLightsOut.hazard,
      signal: lastLightsOut.signal ?? 0,
      steer: car.steer ?? 0,
      brake: !!(car.brake && !car.reversing),
      boost: !!car.fire,
      surge: (car.surge ?? 0) > 0,
      backfire: exhaustPop,
      glowMode: controls.glowMode,
      beamIntensity: beam.intensity,
      tailOpacity: tailGlow.material.opacity,
      underOp: underGlow.material.opacity,
      sideLOp: sideGlowL.material.opacity,
      sideROp: sideGlowR.material.opacity,
      frontOp: frontGlow.material.opacity,
      rearOp: rearGlow.material.opacity,
    }
    const applyPhotoPose = (payload, opts = {}) => {
      if (opts?.restore || !payload) {
        mesh?.userData?.dirt?.(savedPose.dirt)
        mesh?.userData?.update?.({
          speed: 0, steer: savedPose.steer, brake: savedPose.brake, boost: savedPose.boost,
          surge: savedPose.surge, backfire: savedPose.backfire, drift: false,
          glowMode: savedPose.glowMode, lights: savedPose.lights, dark: savedPose.dark,
          hazard: savedPose.hazard, signal: savedPose.signal, time: clock, dt: 0,
        })
        beam.intensity = savedPose.beamIntensity
        tailGlow.material.opacity = savedPose.tailOpacity
        underGlow.material.opacity = savedPose.underOp
        sideGlowL.material.opacity = savedPose.sideLOp
        sideGlowR.material.opacity = savedPose.sideROp
        frontGlow.material.opacity = savedPose.frontOp
        rearGlow.material.opacity = savedPose.rearOp
        return
      }
      const pTime = opts?.time ?? clock
      mesh?.userData?.dirt?.(payload.clean ? 0 : savedPose.dirt)
      const l = payload.lights?.id === 'auto'
        ? { lights: savedPose.lights, brake: savedPose.brake, hazard: savedPose.hazard, dark: savedPose.dark }
        : (payload.lights ?? {})
      const gMode = payload.glow?.id === 'auto' ? savedPose.glowMode : (payload.glow?.id ?? savedPose.glowMode)
      const fl = payload.flames ?? {}
      mesh?.userData?.update?.({
        speed: 0,
        steer: payload.steer?.value ?? 0,
        brake: !!l.brake,
        boost: !!fl.boost,
        surge: !!fl.surge,
        backfire: fl.backfire ?? 0,
        drift: false,
        glowMode: gMode,
        lights: !!l.lights,
        dark: !!l.dark,
        hazard: !!l.hazard,
        signal: 0,
        time: pTime,
        dt: 1 / 60,
      })
      beam.intensity = l.lights && !l.dark ? max(savedPose.beamIntensity, night > 0.2 ? 800 * max(night, 0.5) : 340) : 0
      tailGlow.material.opacity = l.dark ? 0 : l.brake ? 0.65 : l.lights ? max(savedPose.tailOpacity, 0.2) : 0
      const gHex = GLOW_COLOURS[build.glow]
      const gZone = build.glowZone ?? 0
      if (gHex && gHex !== 'off' && !l.dark) {
        let mul = night > 0.15 || blackout ? 0.6 : 0.28
        if (gMode === 'pulse') mul *= 0.45 + 0.75 * Math.pow(0.5 + 0.5 * sin(pTime * 8), 2)
        else if (gMode === 'breathe') mul *= 0.35 + 0.8 * (0.5 + 0.5 * sin(pTime * 2.4))
        if (gMode === 'rainbow') underGlowCol.setHSL((pTime * 0.28) % 1, 1, 0.55)
        else underGlowCol.set(gHex)
        underGlowAlt.setRGB(1 - underGlowCol.r * 0.7, 1 - underGlowCol.g * 0.7, 1 - underGlowCol.b * 0.7)
        const op = clamp(mul * finish.glow, 0, 0.94)
        underGlow.material.color.copy(underGlowCol); underGlow.material.opacity = gZone === 0 ? op : 0
        const sideOp = gZone === 1 || gZone === 3 || gZone === 5 ? op * 0.95 : 0
        sideGlowL.material.color.copy(underGlowCol); sideGlowL.material.opacity = sideOp
        sideGlowR.material.color.copy(gZone === 5 ? underGlowAlt : underGlowCol); sideGlowR.material.opacity = sideOp
        frontGlow.material.color.copy(underGlowCol); frontGlow.material.opacity = gZone === 2 || gZone === 3 ? op : 0
        rearGlow.material.color.copy(gMode === 'split' ? underGlowAlt : underGlowCol); rearGlow.material.opacity = gZone === 4 ? op : 0
      } else {
        underGlow.material.opacity = sideGlowL.material.opacity = sideGlowR.material.opacity = frontGlow.material.opacity = rearGlow.material.opacity = 0
      }
    }
    photo = openPhotoMode({
      renderer, scene, camera, target: mesh, post: look.post, ground, heading: car.h, pose: applyPhotoPose,
      hud: [...root.children].filter((n) => n.id !== 'rw-view'),
      effects: { shade: settings.effects > 1 ? 0.85 : 0, bloom: 0.35 + 0.4 * night, grain: 0.014 * (1 + 1.4 * night), vignette: 0.26, night: settings.effects > 0 ? night : 0, time: clock },
      onClose: () => { photo = null; paused = !$('panel').hidden; keys.clear(); steerKeys.clear(); camPos.set(0, 0, 0); camFeel.reset() },
    })
  }
  function checkOncoming() {
    if (clock - roadAt > 0.2) { roadAt = clock; roadAhead = car.speed > 8 ? city.nearestRoad(car.x, car.z, 9, (e) => e.kind < 10, car.y) : null }
    const r = roadAhead
    if (!r || r.lift || car.deck) return false
    const along = car.vx * sin(r.h) - car.vz * cos(r.h), lat = (car.x - r.x) * cos(r.h) + (car.z - r.z) * sin(r.h)
    return !!(r.e.flags & F.oneway ? along < -4 : r.e.lanes >= 2 && ((along > 4 && lat > 1.2) || (along < -4 && lat < -1.2)))
  }
  const hustleState = { speed: 0, slip: 0, air: false, oncoming: false, stars: 0 }
  const willCarBuf = { x: 0, z: 0, speed: 0, slip: 0, air: false, oncoming: false }
  function hustleFrame(dt) {
    let off = true
    const race = styling()
    try { off = racing() && !race } catch {}
    hustle.pays = !race
    // Nobody stops him for a chat in a race.
    if (off) { if (will.call || saidUntil) { will.frame(0, car, { busy: true }); drawCall() } return }
    const fwd = car.vx * sin(car.h) - car.vz * cos(car.h), side = car.vx * cos(car.h) + car.vz * sin(car.h)
    const slip = car.speed > 3 ? abs(atan2(side, abs(fwd))) : 0
    const oncoming = checkOncoming()
    hustleState.speed = car.speed; hustleState.slip = slip; hustleState.air = !!car.air; hustleState.oncoming = oncoming; hustleState.stars = floor(chase.heat)
    hustled(hustle.frame(dt, hustleState))
    if (race) { if (will.call || saidUntil) { will.frame(0, car, { busy: true }); drawCall() } return }
    willCarBuf.x = car.x; willCarBuf.z = car.z; willCarBuf.speed = car.speed; willCarBuf.slip = slip; willCarBuf.air = !!car.air; willCarBuf.oncoming = oncoming
    willCar = willCarBuf
    willFrame(dt)
  }
  const wreckSources = [chase, hunters, ragers]
  function shoveTraffic(dt = 1 / 60) {
    let loud = 0, lx = 0, lz = 0
    // Box against box (impacts.js): each unit by what it is (roam.js builtFor), so a patrol car that
    // ploughs through traffic is dented and can be wrecked by it, and a Rhino barely notices.
    const hit = (c, mass, tough, rigid = false) => {
      const worst = traffic.contact(c, mass, 0, tough, dt, rigid)
      if (worst > loud) { loud = worst; lx = c.x; lz = c.z }
      if (worst > 4) { const u = chase.units.find((x) => x.car === c); if (u) shuntCombat.noteUnitEnvHit(u, { kind: 'traffic', speed: worst, deck: c.deck ?? 0 }) }
    }
    for (const u of chase.units) { const b = builtFor(u); hit(u.car, b.mass, b.tough, u.role === 3) }
    for (const u of hunters.units) { const b = builtFor(u); hit(u.car, b.mass, b.tough) }
    for (const u of ragers.units) { const b = builtFor(u); hit(u.car, b.mass, b.tough) }
    for (const c of vip.cars) {
      // The convoy keeps to its path; only the traffic moves.
      const cb = bodies[c.build.vehicle] ?? bodies[1]
      Object.assign(convoyProbe, { x: c.x, y: c.y ?? terrain.height(c.x, c.z), z: c.z, h: c.h, vx: sin(c.h) * c.speed, vz: -cos(c.h) * c.speed, hw: (cb?.width ?? 1.9) / 2, hl: (cb?.length ?? 4.8) / 2 })
      hit(convoyProbe, 6, 4, true)
    }
    // Wrecks, police or not, close their lane: traffic waits behind them, as at any crash.
    let sw = 0
    for (let i = 0, sl = traffic.stops.length; i < sl; i++) {
      if (traffic.stops[i].id !== 'wreck') traffic.stops[sw++] = traffic.stops[i]
    }
    traffic.stops.length = sw
    for (let li = 0; li < wreckSources.length; li++) {
      const list = wreckSources[li].wrecks
      for (let i = 0, wl = list.length; i < wl; i++) {
        const w = list[i]
        if (hypot(w.car.x - car.x, w.car.z - car.z) < 400) traffic.stops.push({ id: 'wreck', x: w.car.x, y: w.car.y, z: w.car.z, radius: 1.6 })
      }
    }
    let wrecked = 0
    for (let i = 0; i < traffic.n && wrecked < 10; i++)
      if ((traffic.wrecked[i] || traffic.crashed[i] > 0) && traffic.state[i]) { traffic.stops.push({ id: 'wreck', x: traffic.x[i], y: traffic.y[i], z: traffic.z[i], radius: 1.4 }); wrecked++ }
    const d = hypot(lx - car.x, lz - car.z)
    if (loud > 3 && d < 140 && sound()) stage.play(loud > 9 ? 'crash-heavy' : 'crash-light', clamp(0.75 - d / 190, 0.08, 0.75), 0.94 + random() * 0.12)
  }
  // The officer's offer, the person at the window, or a nearby street action cue (actioncues.js):
  // legal/robot prompts always win verbatim; calm street cues surface at most one clickable pill.
  const KERB_CUE_KINDS = ['wash', 'braai', 'kota', 'mielies', 'magwinya', 'chicken']
  const KERB_CUE_NAMES = { wash: 'Kasi Car Wash', braai: 'Shisanyama Braai', kota: 'Kota Stand', mielies: 'Mielies Stand', magwinya: 'Magwinya Stand', chicken: 'Chicken Dust', bunny: 'Bunny & Roti', samoosa: 'Samoosa Stop', mithai: 'Mithai House', masala: 'Masala Corner', oudh: 'Oudh & Attar', butchery: 'Baba Butchery' }
  const VENUE_CUE_NAMES = { tavern: 'Tavern', pub: 'Pub', club: 'Club', cannabis: 'Lounge', strip: 'Club', parlour: 'Lounge', spaza: 'Spaza shop', liquor: 'Bottle store', market: 'Market' }
  function offerLine(dt = 1 / 60) {
    let legalText = ''
    if (bust) legalText = 'Pulled over  ·  [Z] Fine ' + money(bust.fine) + '  ·  [X] Cooldrink ' + money(bust.o.price) + '  ·  ' + Math.ceil(bust.t)
    else if (traps.state === 'stopped' && traps.ticket) legalText = 'Speed trap, ' + traps.ticket.over + ' km/h over  ·  [Z] Fine ' + money(round(traps.ticket.fine * (1 - tuned('fine', empire.perks().fineDiscount)))) + '  ·  [X] Cooldrink ' + money(traps.ticket.bribe)
    else if (ask && robots.asking) {
      const p = robots.asking, amount = ask.ask ?? ASK[p.kind]
      legalText = p.kind === 'asker' ? '“' + (p.sign || 'Anything helps') + '”  ·  [G] Give ' + money(amount) : p.kind === 'washer' ? 'Window wash  ·  [G] Pay ' + money(amount) : 'Selling ' + (p.item || 'goods') + '  ·  [G] Buy ' + money(amount)
    }
    const finesText = !legalText && owedTotal > 0 && car.speed < 2 && !job ? 'Traffic fines ' + money(owedTotal) + '  ·  [Z] Pay' : ''
    const busy = !!(paused || travelling || job || mission || bust || wreck > 0 || !$('panel').hidden || !$('customizer').hidden || toyWheel.open || prompts.asking || will.call || cases.phone?.asking || cases.phone?.isOpen || free.active || cutting || farewell || nightOut?.open || features.get('outrun')?.active || features.get('streetracers')?.duel || features.get('drags')?.race || zones.state.active || will.active)
    if (!legalText && !busy && chase.heat <= 0 && (clock - cueScanAt > 0.18 || !cachedCueBits)) {
      cueScanAt = clock
      let racer = null, racerKind = ''
      const outNear = features.get('outrun')?.near
      if (outNear?.entry?.runner) { racer = { name: outNear.entry.runner.name }; racerKind = 'outrun' }
      else {
        for (const a of actors.list ?? []) {
          if (!a || a.gone || !String(a.id ?? '').startsWith('racer:')) continue
          if (hypot(a.car.x - car.x, a.car.z - car.z) < 58) { racer = { name: a.name || 'Street racer' }; racerKind = 'ladder'; break }
        }
      }
      const nearScene = !moments.filming && abs(car.speed) < 6.5 ? moments.live.find((m) => !m.filmed && hypot(m.x - car.x, m.z - car.z) < 20) : null
      let venue = null, venueKerb = false
      if (abs(car.speed) < 3.2) {
        const nlPlaces = nightOut?.within?.(car.x, car.z, 28) ?? []
        if (nlPlaces.length) {
          let best = null, bd = 29
          for (const p of nlPlaces) { const d = hypot(p.x - car.x, p.z - car.z); if (d < bd) { bd = d; best = p } }
          if (best && nightOut?.marks?.some((m) => hypot(m.x - best.x, m.z - best.z) < 6)) {
            venue = { name: VENUE_CUE_NAMES[best.kind] || best.kind, verb: 'Enter' }
          }
        }
        if (!venue && !features.get('kerbservice')?.active) {
          const stand = traders.near?.(car.x, car.z, 13, KERB_CUE_KINDS)
          const shop = traders.nearShop?.(car.x, car.z, 15)
          const spot = stand && (!shop || hypot(stand.x - car.x, stand.z - car.z) <= shop.d) ? stand : shop
          if (spot) { venue = { name: (KERB_CUE_NAMES[spot.kind] || spot.name || 'Kerb stand') + ' (or [2] Hoot)', verb: 'Visit' }; venueKerb = true }
        }
      }
      const guard = abs(car.speed) < 2.2 && !features.get('streetvoice')?.guarded?.(car.x, car.z) ? !!oddballs?.nearGuard?.(car, 16) : false
      const ws = features.get('workshop')?.near?.() ?? null
      const nearStrip = zones.state.near?.[0] && zones.state.near[0].distance < 85 ? { name: stripName(zones.state.near[0].name), kind: zones.state.near[0].kind } : null
      const spinPitch = abs(car.speed) < 6.5 && !features.get('spinshow')?.active
        ? (features.get('spinshow')?.pitches ?? []).find((p) => hypot(p.x - car.x, p.z - car.z) < 42) ?? null
        : null
      const unreadTexts = abs(car.speed) < 2.5 ? !!(cases.inv?.inbox?.some((m) => !m.read)) : false
      cachedCueBits = { racer, racerKind, scene: nearScene ? { title: nearScene.def?.title || 'street scene' } : null, venue, venueKerb, guard, workshop: ws, strip: nearStrip, spinPitch, unreadTexts }
    }
    const bits = !legalText && !busy && chase.heat <= 0 ? (cachedCueBits ?? {}) : {}
    offerRacerKind = bits.racerKind ?? ''
    offerVenueKerb = !!bits.venueKerb
    const cueNow = actionCue.update(dt, {
      legalText,
      finesText,
      busy,
      speed: car.speed,
      heat: chase.heat,
      racer: bits.racer ?? null,
      scene: bits.scene ?? null,
      venue: bits.venue ?? null,
      guard: !!bits.guard,
      workshop: bits.workshop ?? null,
      damaged: car.damage > 0.12,
      strip: bits.strip ?? null,
      spinPitch: bits.spinPitch ?? null,
      unreadTexts: !!bits.unreadTexts,
    })
    const text = cueNow?.text ?? ''
    const cls = cueNow ? (cueNow.clickable ? `clickable tone-${cueNow.tone}` : `tone-${cueNow.tone}`) : ''
    offerCue = cueNow
    offerShown = text
    setText('offerTxt', hud.offer, text)
    setHidden('offerHidden', hud.offer, !text)
    setCls('offerCls', hud.offer, cls)
    const role = cueNow?.clickable ? 'button' : 'status'
    if (hud.offer && hudMemo.offerRole !== role) {
      hudMemo.offerRole = role
      hud.offer.setAttribute('role', role)
      hud.offer.tabIndex = cueNow?.clickable ? 0 : -1
    }
  }
  // The patrol and officer at a speed trap, the people at the robots, the convoy.
  let trapView = null
  const cornerViews = new Map(), vipViews = []
  let jackView = null
  function drawJack(dt, night) {
    const b = jack.block
    if (!b) {
      if (jackView) {
        scene.remove(jackView.car, ...jackView.men)
        jackView.car.userData.dispose?.()
        for (const m of jackView.men) m.userData.dispose?.()
        jackView = null
      }
      return
    }
    if (!jackView) {
      // An ordinary-looking car and two men in ordinary clothes. No weapon is shown.
      // A hatchback or a coupé: not a minibus taxi, so no trade is cast as the criminals.
      const look = { ...stock, vehicle: 1 + floor(random() * 2), paint: [0, 1, 3, 6][floor(random() * 4)], glow: 0 }
      jackView = { car: buildCar(look, { detail: low ? 0 : 1 }), men: [0, 1].map((i) => createCornerPerson({ kind: 'plain', seed: floor(random() * 1e6) + i })), at: clock, h0: car.h }
      scene.add(jackView.car, ...jackView.men)
    }
    // The blocking car swings in across the nose over the boxing seconds (hijack.js BOX),
    // instead of appearing already across it.
    const bk = min(1, max(0, (clock - jackView.at) / 1.2)), be = bk * bk * (3 - 2 * bk)
    const side = Math.sign(wrap(b.h - jackView.h0)) || 1
    const bx = b.x + (sin(jackView.h0) * 20 + cos(jackView.h0) * side * 7) * (1 - be)
    const bz = b.z + (-cos(jackView.h0) * 20 + sin(jackView.h0) * side * 7) * (1 - be)
    jackView.car.position.set(bx, ground(bx, bz) + 0.07, bz)
    jackView.car.rotation.set(0, -(jackView.h0 + wrap(b.h - jackView.h0) * be), 0, 'YXZ')
    jackView.car.userData.update?.({ speed: bk < 1 ? 14 : 0, steer: 0, lights: night > 0.3, siren: false, time: clock, dt })
    jackView.men.forEach((m, i) => {
      const p = jack.people[i]
      m.visible = !!p
      if (!p) return
      m.position.set(p.x, ground(p.x, p.z), p.z)
      m.rotation.y = PI - p.h
      m.userData.update?.(clock, p.walking ? 'walking' : 'window')
    })
  }
  function drawStreet(dt, night) {
    drawJack(dt, night)
    const u = traps.unit
    if (!u || hypot(u.x - car.x, u.z - car.z) > 500) {
      if (trapView) { scene.remove(trapView.car, trapView.officer); trapView.car.userData.dispose?.(); trapView.officer.userData.dispose?.(); trapView = null }
    } else {
      if (!trapView) {
        trapView = { car: buildCar({ ...stock, vehicle: 5, paint: 7, glow: 0 }, { detail: low ? 0 : 1 }), officer: createMarshal() }
        scene.add(trapView.car, trapView.officer)
      }
      const y = u.y ?? ground(u.x, u.z)
      trapView.car.position.set(u.x, y + 0.07, u.z)
      trapView.car.rotation.set(0, -u.h, 0, 'YXZ')
      trapView.car.userData.update?.({ speed: 0, steer: 0, lights: night > 0.3, siren: false, time: clock, dt })
      // Beside the boot, on the road side, facing the oncoming traffic.
      trapView.officer.position.set(u.x + cos(u.h) * 1.9 - sin(u.h) * 3.2, y, u.z + sin(u.h) * 1.9 + cos(u.h) * 3.2)
      trapView.officer.rotation.y = -u.h
      trapView.officer.userData.update?.(clock, traps.state === 'flagged' || traps.state === 'stopped')
    }
    const live = new Set()
    for (const p of robots.people) {
      if (abs(p.x - car.x) > 140 || abs(p.z - car.z) > 140) continue
      live.add(p.id)
      let v = cornerViews.get(p.id)
      if (!v) { v = createCornerPerson(p); scene.add(v); cornerViews.set(p.id, v) }
      // At the kerb they watch the traffic: towards the car.
      const h = p.state === 'kerb' ? atan2(car.x - p.x, -(car.z - p.z)) : p.h
      v.position.set(p.x, ground(p.x, p.z) + 0.12, p.z)
      v.rotation.y = PI - h
      v.userData.update(clock, p.state)
    }
    for (const [id, v] of cornerViews) if (!live.has(id)) { scene.remove(v); v.userData.dispose(); cornerViews.delete(id) }
    const cars = vip.cars
    for (let i = 0; i < max(cars.length, vipViews.length); i++) {
      const c = cars[i]
      let v = vipViews[i]
      if (v && (!c || v.role !== c.role || v.vehicle !== c.build.vehicle)) { scene.remove(v.mesh); v.mesh.userData.dispose?.(); v = vipViews[i] = null }
      if (!c) continue
      if (!v) {
        const s0 = city.surface(c.x, c.z, terrain.height(c.x, c.z) + 4, SUP)
        const y0 = s0.y + (!s0.e && !s0.roof && city.mapped?.rise ? city.mapped.rise(c.x, c.z) : 0)
        v = vipViews[i] = { role: c.role, vehicle: c.build.vehicle, mesh: buildCar(c.build, { detail: low ? 0 : 1 }), y: y0 }
        scene.add(v.mesh)
      }
      const sv = city.surface(c.x, c.z, v.y + 2.5, SUP)
      v.y = sv.y + (!sv.e && !sv.roof && city.mapped?.rise ? city.mapped.rise(c.x, c.z) : 0)
      v.mesh.position.set(c.x, v.y + 0.07, c.z)
      v.mesh.rotation.set(0, -c.h, c.broken ? 0.045 : 0, 'YXZ')
      v.mesh.userData.update?.({ speed: c.speed, steer: 0, lights: true, siren: c.role !== 'principal' && c.role !== 'racer' && !c.broken, hazard: !!c.broken, time: clock, dt })
      if (c.broken) v.mesh.userData.wear?.({ smoke: 0.75 }, {})
      c.y = v.y
    }
    vipViews.length = cars.length
  }
  // A controller, if one is plugged in: left stick steers, right trigger accelerates, left trigger
  // brakes and reverses, A handbrake, B or right bumper boost, Y camera, X recover, Start pause, Back jobs.
  const padState = { gas: 0, brake: 0, dir: 0, hand: false, boost: false, held: 0, seen: false }
  const padKeys = [[3, 'KeyC'], [2, 'KeyR'], [9, 'Escape'], [8, 'KeyJ'], [4, 'KeyB']]
  const padMenu = [[12, 'ArrowUp'], [13, 'ArrowDown'], [14, 'ArrowLeft'], [15, 'ArrowRight'], [0, 'Enter'], [1, 'Escape']]
  const padDrive = [[12, 'Digit1'], [13, 'Digit2'], [14, 'KeyL'], [15, 'KeyE']]
  function gamepad() {
    const p = padState
    p.gas = p.brake = p.dir = 0; p.hand = p.boost = false
    let g = null
    try { for (const q of navigator.getGamepads?.() ?? []) if (q?.connected && q.mapping === 'standard') { g = q; break } } catch {}
    if (!g) { p.held = 0; return p }
    if (!p.seen) { p.seen = true; say('Controller connected', 3) }
    const press = (i) => g.buttons[i]?.value ?? 0
    let bits = 0
    for (const [i, code] of padKeys) if (press(i) > 0.5) { bits |= 1 << i; if (!(p.held & (1 << i))) onKey({ type: 'keydown', code, target: document.body, preventDefault() {} }) }
    // In a menu the d-pad moves, A presses and B goes back.
    if (!$('panel').hidden) {
      for (const [i, code] of padMenu) if (press(i) > 0.5) {
        bits |= 1 << i
        if (p.held & (1 << i)) continue
        if (code === 'Enter') { if ($('panel').contains(document.activeElement)) document.activeElement.click() }
        else onKey({ type: 'keydown', code, target: document.body, preventDefault() {} })
      }
      p.held = bits
      return p
    }
    for (const [i, code] of padDrive) if (press(i) > 0.5) {
      bits |= 1 << i
      if (!(p.held & (1 << i))) onKey({ type: 'keydown', code, target: document.body, preventDefault() {} })
    }
    p.held = bits
    // Deadzone from player's controls settings, then a gentle curve around centre.
    const dz = controls.deadzone ?? 0.1
    const x = g.axes[0] ?? 0, a = max(0, abs(x) - dz) / (1 - dz)
    p.dir = Math.sign(x) * a * (0.45 + 0.55 * a)
    p.gas = press(7); p.brake = press(6)
    p.hand = press(0) > 0.5
    p.boost = press(1) > 0.5 || press(5) > 0.5
    return p
  }
  let inBusLane = false // in a painted one, or on a street for buses only
  let handNow = false // the hand brake is on, by whatever he pulls it with
  const stepInput = { gas: 0, brake: 0, dir: 0, hand: false, boost: false }
  const zeroInput = { gas: 0, brake: 0, dir: 0, hand: false, boost: false }
  const dreamInput = { gas: 0, brake: 0, dir: 0 }
  const stillPos = { x: 0, z: 0, h: 0 }
  const stuntOpts = { vehicle: 0, allowed: false, wet: false }
  const nitroOpts = { drifting: false, oncoming: false, slip: 0, gas: 0, cap: 1, allowed: false }
  const blockUnitsBuf = []
  function step(dt) {
    // The weather of the day (climatelife.js): oil on the tar, ice on a bridge, an engine full of water.
    const sky = env.sky
    env.grip = (weather?.grip ?? 1) * (sky?.grip ?? 1)
    env.dt = dt
    env.assist = controls.assist
    env.drift = controls.driftMode
    env.steerRate = controls.steerSens
    const pad = gamepad()
    const rawGas = max(down('KeyW', 'ArrowUp') ? 1 : 0, pad.gas)
    const input = stepInput
    if (wreck > 0 || bust) {
      input.gas = 0; input.brake = bust ? 1 : 0.4; input.dir = 0; input.hand = false; input.boost = false
    } else {
      input.gas = applySpeedLimiter(rawGas, car.speed, controls.speedLimiter)
      input.brake = max(down('KeyS', 'ArrowDown') ? 1 : 0, pad.brake)
      input.dir = steerKeys.value(pad.dir)
      input.hand = down('Space') || pad.hand
      input.boost = down('ShiftLeft', 'ShiftRight') || pad.boost
    }
    handNow = !!input.hand
    // The parts' effects (carDamage.js): a weaker engine, bent wheels pulling and shaking the wheel,
    // a split boost tank that holds less and leaks.
    worse = wear.effects(clock)
    Object.assign(driven, s) // parts bought on the road (syncBuildSpec) count at once
    for (const k in driven) if (!(k in s)) delete driven[k] // and one taken off stops counting
    driven.top = s.top * worse.top; driven.acc = s.acc * worse.acc; driven.grip = s.grip * worse.grip * knack.grip; driven.duration = s.duration * knack.duration; driven.power = s.power * worse.boost
    input.gas *= worse.gas * (sky?.gas ?? 1)
    // Drink and drugs (nightlife.js, trip.js): the wheel answers late and drifts.
    if (nightOut) input.dir = nightOut.steer(input.dir, dt)
    if (car.speed > 2) input.dir = clamp(input.dir + worse.pull + worse.wobble * 0.12 * sin(clock * 19) * min(1, car.speed / 12), -1, 1)
    // The brake lamps follow the pedal (cars3d.js update, and the glow behind), not just slowing down.
    car.brake = input.brake > 0.05 && !bust
    car.gas = input.gas
    car.reversing = car.speed > 0.3 && car.vx * sin(car.h) - car.vz * cos(car.h) < -0.3
    tactical.tick(dt)
    if (car.surge > 0) {
      car.surge = max(0, car.surge - dt)
      driven.top *= 1.18
      driven.acc *= 1.25
    } else if (car.draft > 0) driven.top *= topBy(car.draft) // in a slipstream: one or the other, never both
    // An empty tank limps, and an engine that has missed its service is a little tired (forecourt.js).
    const thirst = env.fuel
    if (thirst) { driven.acc *= thirst.acc; driven.top = min(driven.top, thirst.top); if (!thirst.boost) input.boost = false }
    if (nitroExitMult > 1) { driven.acc *= nitroExitMult; driven.top += nitroExitTop }
    if (gridState?.surgeLeft > 0) { driven.acc *= gridState.accMult; driven.top += gridState.topAdd }
    if (stuntAccMult > 1) { driven.acc *= stuntAccMult; driven.top += stuntTopAdd }
    shuntCombat.step(dt)
    carLights.step(dt, car, { chase })
    breakerSpec.step(dt)
    const hpStep = hustlePush.step(dt)
    if (hpStep.pops > 0) triggerBackfire(1.05)
    const before = car.damage
    // Up a wall that is not there (visions.js): the real car stands against the real one.
    const dreaming = !!visions?.held
    if (dreaming) { stillPos.x = car.x; stillPos.z = car.z; stillPos.h = car.h }
    if (dreaming || nightOut) {
      let vIn = input
      if (dreaming) { dreamInput.gas = rawGas; dreamInput.brake = input.brake; dreamInput.dir = input.dir; vIn = dreamInput }
      visions?.frame(dt, { car, input: vIn, feel: nightOut?.feel, ground, busy: racing() || !!mission || !!bust || !!job || wreck > 0 })
    }
    if (backIn > 0) { input.gas = input.dir = 0; input.brake = 0; input.boost = false; input.hand = true }
    if (dreaming) { input.gas = 0; input.brake = 1; input.boost = false; input.dir = 0; car.vx = car.vz = car.w = 0 }
    stuntOpts.vehicle = build.vehicle
    stuntOpts.allowed = !bust && !(wreck > 0) && !dreaming && !(job?.grid && job.time < 0) && !features.get('drags')?.race && backIn <= 0
    stuntOpts.wet = (weather?.wetness ?? 0) > 0.35
    const st = stuntDrive.step(dt, car, input, stuntOpts)
    drive(car, st.overridePhysics ? zeroInput : input, driven, env, city, body)
    if (st.overridePhysics) {
      car.vx = st.vx; car.vz = st.vz; car.w = st.w; car.h = st.h
      car.speed = hypot(car.vx, car.vz); car.rpm = st.rpm; car.slip = st.slip; car.slide = st.slide
    }
    stuntAccMult = st.accMult; stuntTopAdd = st.topAdd; stuntSmokeBoost = st.smoke; stuntWheelspin = st.wheelspin; lastStuntSpin = st.spinning
    if (st.pop) triggerBackfire(0.85)
    if (st.boostAdd > 0) car.tank = min(worse.cap, car.tank + st.boostAdd)
    for (const ev of st.events) {
      hustleOnly(ev.type === 'burnout' ? 'overtake' : 'slingshot')
      const sub = ev.type === 'donut' ? `Spin ×${ev.spins} · +Boost` : ev.type === 'launch-perfect' ? 'Green-zone launch surge!' : '+Boost'
      showCallout(ev.label, sub, ev.type === 'launch-perfect' || ev.type === 'j-turn' ? 'gold' : 'mint', 1.6)
      playToneFX(ev.type === 'launch-perfect' || ev.type === 'j-turn' ? 'streak' : 'drop', 0.65)
      if (ev.heatRisk) offence(1, 160)
    }
    if (gridState?.wheelspinLeft > 0) car.slip = max(car.slip ?? 0, 0.75)
    if (dreaming) { car.x = stillPos.x; car.z = stillPos.z; car.h = stillPos.h; car.vx = car.vz = car.w = 0 }
    car.tank = max(0, min(car.tank, worse.cap) - worse.leak * dt)
    if (car.impact >= 4) nitroFlow.crash(car.impact)
    if (car.impact >= 5) stuntDrive.crash(car.impact / 8)
    nitroOpts.drifting = drifting(car, 10)
    nitroOpts.oncoming = checkOncoming()
    nitroOpts.slip = car.slip ?? 0
    nitroOpts.gas = input.gas
    nitroOpts.cap = worse.cap
    nitroOpts.allowed = !bust && !(wreck > 0) && !dreaming && features.get('drags')?.race?.bottle !== 'shut'
    const nf = nitroFlow.step(dt, car, nitroOpts)
    if (nf.tankAdd > 0) car.tank = min(worse.cap, car.tank + nf.tankAdd)
    nitroCharging = nf.charging
    nitroExitMult = nf.exitAccMult
    nitroExitTop = nf.exitTopAdd
    if (nf.event?.type === 'apex-exit') {
      triggerBackfire(nf.event.big ? 1.1 : 0.85)
      punch(nf.event.big ? 0.18 : 0.1, 0)
      if (nf.event.big) {
        showCallout('APEX EXIT!', `Clean ${nf.event.driftTime.toFixed(1)}s drift boost`, 'mint', 1.6)
        playToneFX('drop', 0.45)
      }
    } else if (nf.event?.type === 'air-boost') {
      playToneFX('drop', 0.35)
    }
    // What drive() added: a wall, pole or kerb (by the face that met it), or a landing (from below).
    const added = (car.damage - before) * harmOf()
    if (added > 0) {
      car.damage = min(1, before + added)
      if (car.impact > 4 && (car.nx || car.nz)) {
        const f = faceOf(car, car.nx, car.nz), r = wear.hit({ zone: f.zone, at: f.at, harm: added, glass: glassOf(), wall: true })
        car.damage = min(1, before + r.harm)
        dent(car, f.zone, r.harm, f.at)
        worn(r.news)
      } else worn(wear.under(added).news)
    }
    if (worse.dead && car.damage < 1) { car.damage = 1; say('The engine has died', 4) }
    // Grinding along a wall: the scrape loop and sparks where the body meets it.
    if (car.wall && car.speed > 6 && (car.nx || car.nz)) {
      rubbing = max(rubbing, min(1, car.speed / 25))
      sparks.emit(car.x - car.nx * car.hw, car.y + 0.35, car.z - car.nz * car.hw, car.vx, car.vz, min(1, car.speed / 25))
    }
    if (car.impact > 2) {
      bump(car.impact)
      if (car.impact > 3.5) burst(car.x - car.nx * body.width * 0.55, car.z - car.nz * body.width * 0.55, car.nx, car.nz, car.impact, MASONRY, car.y)
      if (car.wall) strike(car.wall.building, car.impact, true)
      if (car.wall && !car.air && nightOut && nightOut.feel.trip > 0.35 && !bust && !job && !mission && wreck <= 0 && car.damage < 1 && abs(car.nx * sin(car.h) - car.nz * cos(car.h)) > 0.6)
        visions?.crash({ x: car.x, y: car.y, z: car.z, nx: car.nx, nz: car.nz, impact: car.impact, length: body.length })
    }
    if (car.landed > 4) say(car.landed > 9 ? 'Hard landing' : 'Landed', 2)
    props(car, true)
    const hit = traffic.contact(car, 1, (s.armour ?? 0) >= 0.5 ? 1 : s.armour ?? 0, 1, dt)
    if (traffic.lastHarm > 0) crashed(traffic.lastHit?.a, traffic.lastHarm)
    if (hit > 1.5) rage.provoke(traffic, traffic.struck, 'hit', clamp(hit / 6, 0.5, 1.6))
    else if (traffic.scraped) for (const i of traffic.touched) rage.provoke(traffic, i, 'scrape', dt * 4)
    scuffed(traffic.scraped)
    for (const i of traffic.touched) calls.touched(i)
    nearMisses(dt)
    hustleFrame(dt)
    if (hit > 1.5) {
      bump(hit)
      offence(1, 140)
      if (hit > 4 && traffic.struck !== undefined) burst((car.x + traffic.x[traffic.struck]) / 2, (car.z + traffic.z[traffic.struck]) / 2, -sin(car.h), cos(car.h), hit * 0.7, TRIM, car.y)
    }
    if (unrest)
      for (let i = unrest.obstacles.length - 1; i >= 0; i--) {
        const o = unrest.obstacles[i], dx = car.x - o.x, dz = car.z - o.z, d = hypot(dx, dz), reach = o.r + body.width / 2
        if (d > reach || d < 1e-3 || car.deck > 2.5) continue
        const nx = dx / d, nz = dz / d, vn = car.vx * nx + car.vz * nz
        if (!o.fixed && -vn > 2) {
          unrest.hit(o.id, car.vx, car.vz)
          car.vx *= 0.88; car.vz *= 0.88
          bump(-vn * 0.6)
        } else {
          car.x += nx * (reach - d); car.z += nz * (reach - d)
          if (vn < 0) { car.vx -= 1.25 * vn * nx; car.vz -= 1.25 * vn * nz; if (-vn > 3) { car.damage = min(1, car.damage + -vn * 0.014); bump(-vn) } }
        }
      }
    for (const m of marshals) {
      // Nobody is run down: the car is turned aside, as by a post.
      if (!m.node) continue
      if (m.unit?.visible) {
        const p = m.unit.position, h = -m.unit.rotation.y
        const d = clamp((car.x-p.x)*sin(h)-(car.z-p.z)*cos(h),-1.25,1.25)
        const ax = car.x-p.x-d*sin(h), az = car.z-p.z+d*cos(h), distance = hypot(ax,az)
        if (distance < 1.85 && distance > 1e-4 && abs(p.y-car.y)<2) {
          const nx = ax/distance, nz = az/distance, vn = car.vx*nx+car.vz*nz
          car.x += (1.85-distance)*nx; car.z += (1.85-distance)*nz
          if (vn<0) { car.vx -= 1.12*vn*nx; car.vz -= 1.12*vn*nz }
          if (vn < -3) { bump(-vn); offence(1,150) }
        }
      }
      if (m.down) continue // already under: the car goes over him and the cones where he fell
      const dx = car.x - m.group.position.x, dz = car.z - m.group.position.z, d = hypot(dx, dz)
      if (d > 1.3 || d < 1e-3 || abs(m.group.position.y - car.y) > 2) continue
      const nx = dx / d, nz = dz / d, vn = car.vx * nx + car.vz * nz
      if (vn < -1.2) {
        // Driven over like anyone else on foot: he goes down along the car's travel, the car
        // slows a little and carries on. Slow nudges still turn the car aside, as before.
        m.down = true
        m.fall = 0
        const ry = m.group.rotation.y, ffx = sin(car.h), ffz = -cos(car.h)
        m.fallX = 1.45 * (ffx * sin(ry) + ffz * cos(ry))
        m.fallZ = -1.45 * (ffx * cos(ry) - ffz * sin(ry))
        car.vx *= 0.93; car.vz *= 0.93
        bump(-vn * 0.5)
        if (vn < -3) offence(1, 150)
      } else {
        car.x += nx * (1.3 - d); car.z += nz * (1.3 - d)
        if (vn < 0) { car.vx -= 1.1 * vn * nx; car.vz -= 1.1 * vn * nz }
      }
    }
    // A car taken for Ghost Plates carries a tracker that a recovery firm follows.
    chase.taken = job?.path === 'syndicate' || !!job?.taken
    // Pulled over with an offer on the table, the units wait for the answer.
    if (chase.heat > 0) {
      if (breakerSpec.isBlinded(car.x, car.z)) chase.blind = max(chase.blind ?? 0, 0.25)
      if (lastLightsOut.bluffing && chase.search) chase.search.scale = min(chase.search.scale, 1 / lastLightsOut.graceMult)
    }
    const preChaseDmg = car.damage, preChaseSpd = car.speed, preChaseVx = car.vx, preChaseVz = car.vz
    if (!bust) chase.update(dt, car, s, fair())
    // Active Shunt impact brace (-60% incoming damage), knockback boost, and Roadblock Domino Breach
    const brace = shuntCombat.braceFactor()
    if (brace < 1 && car.damage > preChaseDmg) car.damage = min(1, preChaseDmg + (car.damage - preChaseDmg) * brace)
    const blockUnits = blockUnitsBuf
    blockUnits.length = 0
    if (chase.block) for (let i = 0, n = chase.units.length; i < n; i++) if (chase.units[i].role === 3) blockUnits.push(chase.units[i])
    for (const u of chase.units) {
      if (!(u.rammed > 0)) continue
      shuntCombat.noteContact(u, { byShunt: shuntCombat.state.active, speed: u.rammed, rearQuarter: abs(u.car.w ?? 0) >= 2.2, spinRate: u.car.w ?? 0, deck: u.car.deck ?? 0 })
      if (shuntCombat.state.active) {
        const ex = shuntCombat.impulseScale() - 1
        u.car.vx += (preChaseVx - u.car.vx) * ex * 0.45
        u.car.vz += (preChaseVz - u.car.vz) * ex * 0.45
        u.car.damage = min(1, (u.car.damage ?? 0) + 0.22)
      }
      if (u.role === 3) {
        const br = evaluateRoadblockBreach({ ...car, speed: preChaseSpd }, u, blockUnits, { shuntActive: shuntCombat.state.active, isBlock: true })
        if (br.breached) {
          const curS = hypot(car.vx, car.vz) || 1
          const wantS = max(curS, preChaseSpd * br.speedKeep)
          if (preChaseSpd > 1) { car.vx = (preChaseVx / preChaseSpd) * wantS; car.vz = (preChaseVz / preChaseSpd) * wantS; car.speed = wantS }
          if (car.damage > preChaseDmg) car.damage = min(1, preChaseDmg + (car.damage - preChaseDmg) * br.damageMult)
          u.car.vx = br.unitImpulse.vx; u.car.vz = br.unitImpulse.vz; u.car.w = br.unitImpulse.spin
          u.car.damage = min(1, (u.car.damage ?? 0) + br.unitImpulse.damage); u.role = 0; u.byPlayer = true
          if (br.dominoTarget?.unit?.car) {
            const dtg = br.dominoTarget, du = dtg.unit
            du.car.vx = dtg.vx; du.car.vz = dtg.vz; du.car.w = dtg.spin
            du.car.damage = min(1, (du.car.damage ?? 0) + dtg.damage); du.role = 0; du.byPlayer = true
          }
          car.tank = min(worse.cap, car.tank + br.boostAdd)
          tactical.reduceCooldown(br.gadgetCdCut)
          showCallout(br.label, `+${round(br.boostAdd * 100)}% Boost · -${br.gadgetCdCut}s tech`, 'fire', 2.0)
          punch(0.55, br.hitStop)
        }
      }
      u.rammed = 0
    }
    // Crashes with units and wrecks (roam.js crash): the parts under each blow, and any scrape.
    for (const r of chase.hits ?? []) crashed(r.a, r.harm)
    if (chase.hits) chase.hits.length = 0
    scuffed(chase.scraped); chase.scraped = null
    // Surface the pursuit's own events as HUD notices; the newest one wins when several land together.
    for (const n of chase.news) {
      cue(n, n === 'star' ? { level: floor(chase.heat) } : undefined)
      if (n === 'block') {
        traffic.stops = traffic.stops.filter((st) => st.id !== 'kss-block')
        traffic.stops.push({ id: 'kss-block', x: chase.block.cx, y: chase.block.y, z: chase.block.cz, radius: 9 })
      }
      else if (n === 'spiked') { thump(8); bump(6) }
      else if (n === 'rammed-block') {
        bump(9); noted('rammed-block'); filed('rammed-block')
        const m = streetMult.hit('roadblock', 1200)
        tactical.reduceCooldown(5)
        pay(m.scaledCash, 'Roadblock shredded')
        showCallout('ROADBLOCK SHRED', `+${money(m.scaledCash)} · ×${m.mult} · -5s tech`, 'fire', 2.2)
        punch(0.58, 0.085)
      }
      else if (n === 'rammed-unit') filed('rammed-unit')
    }
    // A star on its own needs no words: the HUD shows it. Any other notice that lands with it wins.
    const notice = chase.news.filter((n) => n !== 'star' && n !== 'rammed-unit').at(-1)
    if (notice && !(notice === 'air-off' && chase.heat < 1)) sayNow(CHASE_NEWS[notice] ?? notice, 4)
    chase.news.length = 0
    // Takedowns (takedowns.js): a unit wrecked by the player's driving, or caught under a drop, adds to the bounty.
    for (const w of chase.wrecks) if (!w.told) {
      w.told = true
      if (!racing()) {
        const sig = shuntCombat.classifyWreck(w.unit ?? w, { baseBounty: 600, unitDeck: w.car?.deck ?? null, dropped: !!(w.dropped || w.unit?.dropped) })
        tookDown(takedowns.wrecked({ kind: w.firm ? 'firm' : w.kind ?? 'patrol', byPlayer: !!w.byPlayer, stars: floor(chase.heat), times: tuned('bounty', 1, w) * sig.mult }), w, sig)
      }
    }
    if (chase.block && !traffic.stops.some((st) => st.id === 'kss-block')) traffic.stops.push({ id: 'kss-block', x: chase.block.cx, y: chase.block.y, z: chase.block.cz, radius: 9 })
    else if (!chase.block && traffic.stops.some((st) => st.id === 'kss-block')) traffic.stops = traffic.stops.filter((st) => st.id !== 'kss-block')
    if (!bust && (job?.hunt || netSquad)) {
      // The hit squad never loses interest: it keeps coming until the drop-off. A network's people give
      // up once they have lost the car for a while.
      hunters.heat = job?.hunt ?? netSquad.level
      if (job?.hunt) hunters.unseen = 0
      hunters.update(dt, car, s, fair())
      for (const r of hunters.hits ?? []) crashed(r.a, r.harm)
      if (hunters.hits) hunters.hits.length = 0
      scuffed(hunters.scraped); hunters.scraped = null
      if (hunters.news.includes('unit-wrecked')) {
        if (netSquad) { say(`A ${NET[netSquad.network].name} car is wrecked`, 3); netNews(nets.note('squad-wrecked', { network: netSquad.network })) }
        else say('One of the hit squad is wrecked', 3)
      }
      hunters.news.length = 0
      if (hunters.busted) { if (job?.hunt) end(false, 'Boxed in by the hit squad'); else if (netSquad) squadCaught() }
      else if (netSquad && ((netSquad.t += dt) > 150 || hunters.unseen > 18)) {
        say(`${NET[netSquad.network].name} have lost you`, 4)
        hunters.clear()
        netSquad = null
        if (!chase.heat) music?.track?.(1)
      }
    }
    rageStep(dt)
    peak = max(peak, chase.heat)
    for (const u of chase.units) {
      props(u.car, false)
      if (u.car.wall && u.car.impact > 6) {
        strike(u.car.wall.building, u.car.impact, false)
        shuntCombat.noteUnitEnvHit(u, { kind: 'wall', speed: u.car.impact, deck: u.car.deck ?? 0 })
      }
    }
    for (const u of hunters.units) {
      props(u.car, false)
      if (u.car.wall && u.car.impact > 6) strike(u.car.wall.building, u.car.impact, false)
    }
    if (features.has('step')) features.run('step', dt)
  }
  // ---- mistakes and road rage ----------------------------------------------------------------------
  const WHO = { patrol: 'A ' + KSS + ' car', kestrel: 'A Kestrel', tactical: 'The Tactical unit', rhino: 'A Rhino', military: 'An army carrier', recovery: 'Jackal Recovery', response: 'Ironhorn Response', civil: 'The car behind you' }
  const DID = { wide: 'missed the turn', lockup: 'locked its brakes', spin: 'has spun out', stall: 'stalled', lost: 'took a wrong turn' }
  let slipSaid = -99
  // The driver who snapped, one physics step: their car hunts the player's (roam.js Pursuit, civil).
  function rageStep(dt) {
    const u = ragers.units[0]
    if (!u && !ragers.wrecks.length) return
    ragers.heat = rage.hunting ? 1 : 0
    ragers.unseen = 0
    // They have the engine they came with, not the player's.
    const base = s.base ?? s
    ragers.update(dt, car, { ...s, base: { ...base, top: base.top * 0.82, acc: base.acc * 0.8 } }, fair())
    for (const r of ragers.hits ?? []) crashed(r.a, r.harm)
    if (ragers.hits) ragers.hits.length = 0
    scuffed(ragers.scraped); ragers.scraped = null
    ragers.news.length = 0
    ragers.held = 0
    ragers.busted = false
    if (!u) return
    if (u.car.wall && u.car.impact > 6) strike(u.car.wall.building, u.car.impact, false)
    if (!rage.hunting) return
    const how = rage.hunt(dt, u, car, { police: chase.heat >= 1, wrecked: !ragers.units.includes(u) })
    if (!how) return
    if (how === 'vented') { car.damage = min(1, car.damage + 0.02); thump(4); stage.speak('traffic-angry') }
    say({ cooled: 'The angry driver has given up', lost: 'You lost the angry driver', vented: 'They slapped your roof, said it to your face and feel better', police: 'The angry driver saw the blue lights and left it there', wrecked: 'The angry driver has wrecked their own car' }[how], 4)
  }
  // Traffic car i leaves the flow and becomes a driven car.
  function rageChase(i) {
    const vehicle = KIND_VEHICLE[traffic.kind[i]] ?? 1
    const c = makeCar(traffic.x[i], traffic.z[i], traffic.h[i])
    c.y = traffic.y[i]
    c.vx = sin(c.h) * traffic.v[i]; c.vz = -cos(c.h) * traffic.v[i]; c.speed = traffic.v[i]
    c.damage = min(0.6, traffic.harm[i] * 0.6)
    c.dents = traffic.dents[i] ?? null
    ragers.clear()
    ragers.units.push({ car: c, vehicle, role: 0, kind: 'civil', civil: true, temper: 1.8, paint: paintFor(traffic.tint[i]), path: null, think: 0, input: { gas: 0, brake: 0, dir: 0 }, stuck: 0, flank: false, side: 1, kindOf: traffic.kind[i], tint: traffic.tint[i] })
    if (!traffic.spawn(i, car.x, car.z, car.h)) { traffic.leave(i); traffic.x[i] = traffic.z[i] = 1e7 }
  }
  // Calmed down: back into the traffic, once they are on the road and pointing along it.
  function rageHome() {
    const u = ragers.units[0]
    if (!u || rage.hunting) return
    const c = u.car, r = city.nearestRoad(c.x, c.z, 8, (e) => e.kind < 8 && !e.dead && e.len > 30, c.y)
    if (!r) return
    const dir = cos(c.h - r.h) >= 0 ? 1 : -1
    if (abs(cos(c.h - r.h)) < 0.9 || (dir < 0 && r.e.flags & F.oneway)) return
    let slot = -1
    for (let i = 0; i < traffic.n && slot < 0; i++) if (!traffic.wrecked[i] && hypot(traffic.x[i] - car.x, traffic.z[i] - car.z) > 450) slot = i
    if (slot < 0) return
    traffic.place(slot, r.e, dir, r.s)
    const h = dir > 0 ? r.h : r.h + PI
    traffic.kind[slot] = u.kindOf; traffic.tint[slot] = u.tint; traffic.bold[slot] = 0
    if (u.kindOf === 3) { traffic.drv[slot] = null; traffic.due[slot] = 30 } else traffic.dare[slot] = 0
    traffic.off[slot] = clamp(-((c.x - r.x) * cos(h) + (c.z - r.z) * sin(h)), -r.e.width / 2 + 0.6, r.e.width / 2 - 0.6)
    traffic.v[slot] = c.speed
    traffic.harm[slot] = min(0.95, c.damage ?? 0); traffic.dents[slot] = c.dents ?? null
    traffic.pose(slot)
    ragers.units.length = 0
  }
  function temperFrame(dt) {
    chase.night = hunters.night = ragers.night = weather?.night ?? 0
    // Without street lights they see him from less than half as far at night.
    chase.sight = hunters.sight = (blackout && chase.night > 0.5 ? 0.45 : 1) * (env.sky?.sight ?? 1)
    slips.traffic(traffic, dt, car, { night: weather?.night ?? 0, wet: weather?.wetness ?? 0 })
    for (const n of slips.news) {
      if (n.who !== 'unit' || clock - slipSaid < 12 || hypot(n.unit.car.x - car.x, n.unit.car.z - car.z) > 130) continue
      slipSaid = clock
      say((WHO[n.unit.firm ?? n.unit.kind] ?? WHO.patrol) + ' ' + DID[n.kind], 2.5)
    }
    // KSS control sends them to the wrong street, or they stop somebody else's car.
    const wrong = bust ? null : slips.dispatch(dt, { heat: chase.heat, seen: chase.seen, unseen: chase.unseen })
    if (wrong) {
      chase.blind = max(chase.blind, wrong.seconds)
      say(wrong.kind === 'wrong-car' ? KSS + ' has pulled over the wrong car. Go!' : KSS + ' control sent the units to the wrong street', 4)
    }
    // Not in a race, a story drive, a stop or a chase: there is enough going on.
    const calm = !racing() && !mission && !bust && !job?.hunt && !netSquad && !travelling && chase.heat <= 0
    if (rage.hunting && (racing() || bust || !ragers.units.length)) rage.stop()
    const red = () => {
      const n = city.nearestNode(car.x, car.z, 40)
      return !!n?.signal && !['go', 'green'].includes(signal(n, car.h, traffic.time, traffic.signalMode))
    }
    for (const n of rage.frame(dt, car, traffic, { chase: calm && !ragers.units.length, red })) {
      if (n.type === 'hoot') {
        const d = hypot(n.x - car.x, n.z - car.z)
        if (d < 70) stage.play(traffic.kind[n.i] === 3 ? 'horn-taxi' : traffic.kind[n.i] === 4 ? 'horn-truck' : 'horn-car', clamp(0.8 - d / 100, 0.15, 0.8), 0.94 + random() * 0.12)
      } else if (n.type === 'shout') { say('“' + n.line + '”', 3); stage.speak('traffic-angry') }
      else if (n.type === 'chase') {
        rageChase(n.i)
        say('Road rage! “' + n.line + '” They are coming after you because ' + grudge(n.why), 6)
        stage.speak('traffic-angry')
      }
    }
    rageHome()
  }
  // ---- buildings that come down ------------------------------------------------------------------
  // Every building has a strength that grows with its volume. A shack goes at the first hard knock,
  // a house at about 50 km/h, a block of flats only after repeated ramming that also wrecks the car.
  const falling = []
  const dustPaper = el('canvas')
  dustPaper.width = dustPaper.height = 64
  {
    const g = dustPaper.getContext('2d'), f = g.createRadialGradient(32, 32, 2, 32, 32, 32)
    f.addColorStop(0, '#ffffffd0'); f.addColorStop(0.5, '#ffffff60'); f.addColorStop(1, '#ffffff00')
    g.fillStyle = f
    g.fillRect(0, 0, 64, 64)
  }
  const dustMap = new THREE.CanvasTexture(dustPaper)
  const clouds = []
  function dust(x, y, z, radius, height) {
    const n = low ? 40 : 110, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const a = random() * 6.283, r = sqrt(random()) * radius
      pos[3 * i] = x + cos(a) * r; pos[3 * i + 1] = y + random() * min(height, 9); pos[3 * i + 2] = z + sin(a) * r
      vel[3 * i] = cos(a) * (1.5 + random() * 4); vel[3 * i + 1] = 0.6 + random() * 2.2; vel[3 * i + 2] = sin(a) * (1.5 + random() * 4)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ map: dustMap, color: 0xb7ab98, size: max(9, radius * 1.1), transparent: true, opacity: 0, depthWrite: false, sizeAttenuation: true })
    const points = new THREE.Points(geo, mat)
    points.frustumCulled = false
    scene.add(points)
    clouds.push({ points, vel, age: 0, life: 11 })
  }
  function drawDust(dt, night) {
    for (let i = clouds.length - 1; i >= 0; i--) {
      const c = clouds[i], a = c.points.geometry.attributes.position.array
      c.age += dt
      const slow = Math.exp(-c.age * 0.5)
      for (let k = 0; k < a.length; k += 3) { a[k] += c.vel[k] * dt * slow; a[k + 1] += c.vel[k + 1] * dt * (0.3 + slow); a[k + 2] += c.vel[k + 2] * dt * slow }
      c.points.geometry.attributes.position.needsUpdate = true
      c.points.material.opacity = 0.55 * min(1, c.age / 0.5) * max(0, 1 - c.age / c.life)
      c.points.material.color.setHex(0xb7ab98).multiplyScalar(1 - 0.82 * night)
      c.points.material.size += dt * 1.6
      if (c.age > c.life) { scene.remove(c.points); c.points.geometry.dispose(); c.points.material.dispose(); clouds.splice(i, 1) }
    }
  }
  function footprint(b) {
    if (b.area !== undefined) return b.area
    let a = 0
    for (let i = 0, n = b.pts.length; i < n; i += 2) a += b.pts[i] * b.pts[(i + 3) % n] - b.pts[(i + 2) % n] * b.pts[i + 1]
    return (b.area = abs(a) / 2)
  }
  // A car can bring down a house, a shed or a small shop. Anything over about four storeys, or
  // with the bulk of a warehouse, only loses masonry.
  const solid = (b) => b.made === 'tunnel' || b.made === 'home' || b.h > 12.5 || footprint(b) * b.h > 6000
  function strike(b, speed, mine) {
    if (!b || b.down || speed < 5) return
    if (solid(b)) {
      if (mine && speed > 14) say('Too solid to bring down', 2)
      return
    }
    const strength = clamp((footprint(b) * b.h) / 350, 1, 80)
    b.harm += (speed - 5) ** 2 / 30
    if (b.harm < strength) {
      if (mine && speed > 9) say(b.harm > strength * 0.6 ? 'The wall is giving way' : 'Structure damaged', 2)
      return
    }
    bringDown(b, mine)
  }
  function bringDown(b, mine = true) {
    if (b.down || b.replica || b.bazaar) return
    city.fell(b)
    if (b.tile) homes.fell(b.tile, b.tile.buildings.indexOf(b))
    falling.push({ b, t: 0, time: clamp(1.3 + b.h * 0.05, 1.5, 4.5) })
    const v = b.view, r = sqrt(footprint(b))
    const cx = v?.cx ?? b.pts[0], cz = v?.cz ?? b.pts[1]
    walkers.scare(cx, cz, 45 + r, 9)
    dust(cx, b.low, cz, r * 0.7, b.h)
    for (let i = 0; i < b.pts.length; i += 2) burst(b.pts[i], b.pts[i + 1], (b.pts[i] - cx) / (r || 1), (b.pts[i + 1] - cz) / (r || 1), 9, MASONRY, b.low)
    shake = b.made ? 0.35 : 1
    thump(b.made ? 8 : 20)
    if (mine) {
      say(b.made === 'mapped' ? 'Wall flattened' : b.made ? 'Garden wall flattened' : b.h > 12 ? 'The building has come down' : 'The structure has come down', b.made ? 2 : 4)
      offence(b.made ? 1 : 2, b.made ? 60 : 320)
    }
  }
  function drawCollapse(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]
      f.t = min(1, f.t + dt / f.time)
      // The street may have streamed out mid-fall. It is rebuilt as rubble when it returns.
      if (city.tiles.get(f.b.tile.id) === f.b.tile) { cityView.collapse(f.b, f.t); if (!f.b.made) heaps.settle(f.b, f.t) }
      else f.t = 1
      if (f.t >= 1) falling.splice(i, 1)
    }
  }
  function slow(dt) {
    // Per-frame rules that do not need the physics rate.
    const road = city.nearestRoad(car.x, car.z, 30, undefined, car.y)
    if (!road) {
      $('name').textContent = 'Off road'
      roadLimitKmh = 0
      syncLimitSign()
    }
    if (!road) inBusLane = false
    if (road && (!$('name').textContent || (tick & 7) === 0)) {
      inBusLane = false
      $('name').textContent = road.e.name || ['Motorway', 'Trunk road', 'Main road', 'Road', 'Road', 'Road', 'Street', 'Street', 'Service road', 'Track', 'Walkway', 'Bus lane', 'Circuit'][road.e.kind]
      // In a painted bus lane (transit.js): the lane the car is in, from its offset left of travel.
      if (road.e.name && (road.e.bus || road.e.busOnly)) {
        const dir = cos(car.h - road.h) >= 0 ? 1 : -1, h = road.h + (dir < 0 ? PI : 0)
        const off = (car.x - road.x) * -cos(h) + (car.z - road.z) * -sin(h)
        let k = 0, best = Infinity
        for (let j = 0; j < laneCount(road.e); j++) { const d = abs(laneOffset(road.e, j) - off); if (d < best) { best = d; k = j } }
        if (busLane(road.e, dir, k, road.s)) { inBusLane = true; $('name').textContent += '  ·  Bus lane' }
      }
      roadLimitKmh = round(road.e.speed * 3.6)
      syncLimitSign()
      $('suburb').textContent = suburbAt(car.x, car.z)?.[0] ?? manifest.name
    }
    const limit = road ? road.e.speed : 16
    cameraRules(dt, round(limit * 3.6))
    speeding = car.speed > limit * 1.45 + 6 ? speeding + dt : 0
    // Tucked in behind a blue-light convoy, nobody pulls a car over for speed.
    if (speeding > 1.5 && speeding > 1.5 * tuned('grace', 1)) { speeding = 0; if (!vip.draft && !letRace()) offence(1, 90) }
    if (chase.busted && !bust && !(wreck > 0)) {
      cue('busted')
      loseBounty()
      if (netSquad) { hunters.clear(); netSquad = null }
      Object.assign(car, { vx: 0, vz: 0, w: 0 })
      // The nearest unit decides whether cash is worth trying (corruption.js): never the army or a road closure.
      let kind = 'patrol', nearest = Infinity, unit = null
      for (const u of chase.units) {
        const d = hypot(u.car.x - car.x, u.car.z - car.z)
        if (d < nearest) { nearest = d; unit = u; kind = u.firm ? 'firm' : u.kind ?? 'patrol' }
      }
      const o = job?.load ? { can: false, why: 'They search the taxi and find the ' + job.load.drug.toLowerCase() + '. No cooldrink covers that.' } : offer({ heat: max(peak, hotPeak), kind, level: docket.level, story: !!mission })
      // An officer with a name may be cheaper, or not for sale at all (kssfaces.js).
      const times = o.can ? tuned('bribe', 1, { unit }) : 1
      if (times > 0) o.price = round((o.price * times) / 10) * 10
      else Object.assign(o, { can: false, why: 'This one cannot be bought.' })
      if (o.can) bust = { o, t: 6, fine: round((400 + 350 * Math.ceil(peak) + (job?.heat ? 500 : 0)) * (1 - tuned('fine', empire.perks().fineDiscount))) }
      else pulledOver(1, o.why)
      // Stopped by the police in a race is out of it, cooldrink or not.
      if (job?.racers) end(false, 'Pulled over: out of the race')
    }
    if (bust && (bust.t -= dt) <= 0) settleBust('fine')
    if (car.wet) {
      soak += dt
      if (soak > 3.5) { putBack(); car.damage = min(1, car.damage + 0.15); soak = 0; say('Engine flooded. Towed back to the street.') }
    } else soak = 0
    if (car.damage >= 1 && !wreck) { wreck = 5; chaseWrecked = false; backIn = 0; say(mission || !(chase.heat >= 1) ? 'Wrecked. Recovery is on the way.' : chase.seen ? 'Wrecked, and ' + KSS + ' is right there' : 'Wrecked. Out of the car and walk, before they find it', 5); if (job) end(false, 'Car wrecked') }
    if (wreck > 0 && !bust && (wreck -= dt) <= 0) {
      const w = mission ? null : wreckEnd({ heat: chase.heat, unseen: chase.unseen, cash: wallet.cash })
      wreck = 0
      chaseWrecked = !!w
      const kept = w ? !!wreckedOut(w) : false
      if (!(kept && features.get('court')?.court.booked?.pound)) {
        car.damage = tuned('wreck', 0.35)
        wear.reset(car.damage)
        putBack()
      }
      chase.clear()
      peak = 0
      wasHot = hotPeak = 0
      loseBounty()
    }
    if (!chase.heat && !chase.units.length) peak = 0
    // Somebody at a filling station offers to patch the car up (workshop.js). The attendant and the mechanic speak
    // once a visit (soundstage 'fuel' and 'repair').
    // A station counts by its mapped point (the pack's kind 5) or by the pump islands barriers.js lays out,
    // which also stand at the stations mapped only as an area (about one in three).
    // With nothing going on in free roam the whole station belongs to forecourt.js; in a job or a chase it is only this patch.
    if (car.speed < 1 && car.damage > 0.02 && (tick & 15) === 0 && (!features.get('fuel') || job || chase.heat > 0)) {
      let station = barriers.blocks(car.x, car.z, 25).some((b) => b.kind === 'fuel')
      if (!station) for (const t of city.tiles.values()) if (t.points.some((p) => p.kind === 5 && hypot(p.x - car.x, p.z - car.z) < 30)) { station = true; break }
      if (station) {
        if (clock - patchedAt > 45) { cue(patchedAt < 0 || random() < 0.5 ? 'fuel' : 'repair'); features.get('workshop')?.forecourt() }
        patchedAt = clock
      }
    }
    calendar.tick(dt)
    hours = calendar.hour
    if (weather) {
      weather.setTime(hours)
      // The day's own weather is climatelife.js's; one chosen by hand (K) stays for so long.
      weatherTimer = max(0, weatherTimer - dt)
    }
    // Roadblocks appear on larger streets ahead and are cleared once left behind.
    if (unrest && settings.unrest && !mission && job?.kind !== 'dash') {
      for (const z of [...unrest.zones]) if (hypot(z.x - car.x, z.z - car.z) > 900) { unrest.remove(z.id); unrestStopIds.delete(z.id); traffic.stops = traffic.stops.filter((st) => st.id !== z.id) }
      // A course stays clear: a barricade that goes up in the middle of a race costs one car the race.
      if ((unrestTimer -= dt) < 0 && unrest.zones.length < 2 && !racing()) {
        unrestTimer = 70 + random() * 80
        const a = car.h + (random() - 0.5) * 1.2, d = 280 + random() * 160
        // Not on a ramp, a link, a bridge or in a tunnel: a barricade belongs on an ordinary street.
        const r = city.nearestRoad(car.x + sin(a) * d, car.z - cos(a) * d, 120, (e) => e.kind >= 2 && e.kind <= 5 && e.len > 60 && !e.lift && !(e.flags & (F.link | F.bridge | F.tunnel)))
        if (r && hypot(r.x - car.x, r.z - car.z) > 200) {
          const id = unrest.spawn({ x: r.x, y: r.y, z: r.z, heading: r.h, width: r.e.width, seed: floor(random() * 1e6) })
          unrestStopIds.add(id)
          traffic.stops.push({ id, x: r.x, y: r.y, z: r.z, radius: r.e.width / 2 + 3 })
          say('Reports of a street protest on ' + (r.e.name || 'the road ahead'), 5)
        }
      }
    }
    streetLife(dt, road)
    shoveTraffic(dt)
    runJob(dt)
    gpsFrame(dt, road)
    actors.frame(dt)
    features.run('frame', dt, road)
    // The kilometres, the top speed, and the two books: written now and then, as the docket is.
    rolled += car.speed * dt
    if ((keepIn -= dt) <= 0) {
      keepIn = 2
      if (rolled > 1) deeds.add('km', rolled / 1000)
      if (car.speed > 20) deeds.top('speed', round(car.speed * 3.6))
      rolled = 0
      deeds.tick(2)
      if (++keeps % 10 === 0) book.save()
    }
  }
  let rolled = 0, keepIn = 2, keeps = 0
  // Back on the nearest road (R, the tow truck): everybody who follows the car is told it jumped.
  function putBack() {
    recover(car, city)
    skidmarks.clear()
    netplay?.moved()
    features.run('landed', car.x, car.z)
  }

  // ---- drawing ----------------------------------------------------------------------------------
  const m4 = new THREE.Matrix4(), tmpColor = new THREE.Color()
  const grade = {}
  const fleetCounts = new Int32Array(6), fleetPrev = new Int32Array(6)
  let lampsPrev = 0
  function drawTraffic() {
    fleetCounts.fill(0)
    let lit = 0
    const night = weather?.night ?? 0, la = lamps.instanceMatrix.array
    for (let i = 0; i < traffic.n; i++) {
      const dx = traffic.x[i] - car.x, dz = traffic.z[i] - car.z
      if (abs(dx) > 1300 || abs(dz) > 1300 || detailed?.has(i)) continue
      const k = traffic.kind[i], mesh = fleet[k], n = fleetCounts[k]++, a = mesh.instanceMatrix.array, o = n * 16
      const c = cos(traffic.h[i]), sn = sin(traffic.h[i])
      // Nose up or down with the slope being driven.
      terrain.slope(traffic.x[i], traffic.z[i], grade)
      const g = grade.east * sn + grade.north * c, l = 1 / sqrt(1 + g * g), y = traffic.y[i] + 0.07
      a[o] = c; a[o + 1] = 0; a[o + 2] = sn; a[o + 3] = 0
      a[o + 4] = -g * sn * l; a[o + 5] = l; a[o + 6] = g * c * l; a[o + 7] = 0
      a[o + 8] = -sn * l; a[o + 9] = -g * l; a[o + 10] = c * l; a[o + 11] = 0
      a[o + 12] = traffic.x[i]; a[o + 13] = y; a[o + 14] = traffic.z[i]; a[o + 15] = 1
      const col = k === 3 ? paints[0] : k === 5 ? paints[0] : paints[traffic.tint[i]]
      mesh.instanceColor.array[n * 3] = col.r; mesh.instanceColor.array[n * 3 + 1] = col.g; mesh.instanceColor.array[n * 3 + 2] = col.b
      if (night > 0.3 && abs(dx) < 1000 && abs(dz) < 1000) {
        const l = trafficLength[k], q = lit++ * 16
        la[q] = c; la[q + 1] = 0; la[q + 2] = sn; la[q + 3] = 0; la[q + 4] = 0; la[q + 5] = 1; la[q + 6] = 0; la[q + 7] = 0
        la[q + 8] = -sn * l; la[q + 9] = 0; la[q + 10] = c * l; la[q + 11] = 0; la[q + 12] = traffic.x[i]; la[q + 13] = y; la[q + 14] = traffic.z[i]; la[q + 15] = 1
      }
    }
    for (let k = 0, fl = fleet.length; k < fl; k++) {
      const mesh = fleet[k], c = fleetCounts[k]
      mesh.count = c
      mesh.visible = c > 0
      if (c === 0 && fleetPrev[k] === 0) continue
      fleetPrev[k] = c
      if (c > 0) {
        if (mesh.instanceMatrix.clearUpdateRanges) {
          mesh.instanceMatrix.clearUpdateRanges()
          mesh.instanceMatrix.addUpdateRange(0, c * 16)
          mesh.instanceColor.clearUpdateRanges()
          mesh.instanceColor.addUpdateRange(0, c * 3)
        }
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor.needsUpdate = true
      }
    }
    // Only the lamps that are lit are sent: the whole buffer is 250 KB, and by day none are.
    if (lit > 0 || lampsPrev > 0) {
      lampsPrev = lit
      lamps.count = lit
      lamps.visible = lit > 0
      if (lit > 0) {
        lamps.instanceMatrix.clearUpdateRanges()
        lamps.instanceMatrix.addUpdateRange(0, lit * 16)
        lamps.instanceMatrix.needsUpdate = true
      }
    }
  }
  function drawDebris(dt) {
    for (let i = debris.length - 1; i >= 0; i--) {
      const d = debris[i]
      d.vy -= 9.8 * dt
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt
      d.tx = min(PI / 2, d.tx + d.sz * dt)
      if (d.y < d.g + 0.15) { const g = ground(d.x, d.z); if (g < d.g - 1) d.g = g }
      if (d.y < d.g + 0.15) { d.y = d.g + 0.15; d.vy = d.vy < -1.5 ? -d.vy * 0.3 : 0; d.vx *= 0.9; d.vz *= 0.9 }
      pools[d.p.type].set(d.p.slot, d.x, d.y, d.z, d.p.yaw + d.tx * 0.4, 1, d.tx, 0)
      if ((d.life -= dt) < 0) {
        pools[d.p.type].release(d.p.slot)
        d.p.flying = false
        debris.splice(i, 1)
      }
    }
  }
  const mapCtx = $('map').getContext('2d')
  const MAP_W = 232, MAP_SCALES = [0.42, 0.2, 0.09], EMPTY_DASH = [], STINGER_DASH = [0, 0]
  const mapVig = mapCtx.createRadialGradient(MAP_W / 2, MAP_W * 0.56, MAP_W * 0.34, MAP_W / 2, MAP_W / 2, MAP_W * 0.72)
  mapVig.addColorStop(0, 'rgba(6, 12, 22, 0)')
  mapVig.addColorStop(1, 'rgba(4, 9, 18, 0.56)')
  let mapScaleNow = 0.42, mapReachNow = 340
  function mapDot(x, z, r, color) {
    mapCtx.fillStyle = color; mapCtx.beginPath(); mapCtx.arc(x, z, r / mapScaleNow, 0, 7); mapCtx.fill()
  }
  function mapRim(x, z, outer, r, color) {
    const dx = (x - car.x) * mapScaleNow, dz = (z - car.z) * mapScaleNow
    const u = dx * cos(car.h) + dz * sin(car.h), v = dz * cos(car.h) - dx * sin(car.h)
    const k = max(1, abs(u) / 103, -v / 130, v / 76), rx = car.x + (x - car.x) / k, rz = car.z + (z - car.z) / k
    mapDot(rx, rz, outer, '#071222')
    mapDot(rx, rz, r, color)
  }
  function mapMark(m, r) {
    if (m.edge) mapRim(m.x, m.z, r + 1.8, r, m.colour)
    else if (abs(m.x - car.x) < mapReachNow && abs(m.z - car.z) < mapReachNow) mapDot(m.x, m.z, r, m.colour)
  }
  function drawHazardBar(b, isStinger, scale, reach) {
    if (!b) return
    const bx = b.cx ?? b.x, bz = b.cz ?? b.z
    if (abs(bx - car.x) > reach + 40 || abs(bz - car.z) > reach + 40) return
    const len = max(b.half ?? 6, 5), ux = cos(b.h) * len, uz = sin(b.h) * len
    mapCtx.save()
    mapCtx.strokeStyle = isStinger ? '#ffdf47' : '#ff3b30'
    mapCtx.lineWidth = (isStinger ? 3 : 4.5) / scale
    if (isStinger) { STINGER_DASH[0] = 3 / scale; STINGER_DASH[1] = 2.5 / scale; mapCtx.setLineDash(STINGER_DASH) }
    else mapCtx.setLineDash(EMPTY_DASH)
    mapCtx.beginPath()
    mapCtx.moveTo(bx - ux, bz - uz)
    mapCtx.lineTo(bx + ux, bz + uz)
    mapCtx.stroke()
    mapCtx.restore()
  }
  function drawMap() {
    const g = mapCtx, W = MAP_W, scale = MAP_SCALES[zoom], reach = W / 2 / scale + 60
    mapScaleNow = scale; mapReachNow = reach
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, W, W)
    g.fillStyle = '#0b121dd9'
    g.fillRect(0, 0, W, W)
    g.translate(W / 2, W * 0.62)
    g.rotate(-car.h)
    g.scale(scale, scale)
    g.translate(-car.x, -car.z)
    g.lineCap = 'round'
    for (const t of city.tiles.values()) {
      if (abs((t.tx + 0.5) * TILE - car.x) > reach + 250 || abs(-(t.ty + 0.5) * TILE - car.z) > reach + 250) continue
      for (const a of t.areas) if (a.kind === 1 || a.kind === 0 || a.kind === 4) {
        g.fillStyle = a.kind === 1 ? '#1d4658' : '#1b2f22'
        g.beginPath()
        for (let i = 0; i < a.pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](a.pts[i], a.pts[i + 1])
        g.fill()
      }
      for (const e of t.edges) {
        if (zoom === 2 && e.kind > 6) continue
        g.strokeStyle = e.kind <= 1 ? '#f2c74a' : e.kind <= 3 ? '#d5dbe4' : e.kind <= 7 ? '#8a94a3' : '#4c5665'
        g.lineWidth = max(e.width, 1.6 / scale)
        g.beginPath()
        for (let i = 0; i < e.pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](e.pts[i], e.pts[i + 1])
        g.stroke()
      }
    }
    if (features.has('radar')) features.run('radar', g, { scale, reach })
    for (const z of unrest?.zones ?? []) mapDot(z.x, z.z, 7, '#ff7a2ecc')
    // Hideouts (hideouts.js): a square, greyed while KSS knows the spot.
    for (const h of hide.spots) if (abs(h.x - car.x) < reach && abs(h.z - car.z) < reach) {
      const r = 6 / scale
      g.fillStyle = '#080e17'
      g.fillRect(h.x - r - 1.5 / scale, h.z - r - 1.5 / scale, 2 * r + 3 / scale, 2 * r + 3 / scale)
      g.fillStyle = hide.colourOf(h.id)
      g.fillRect(h.x - r, h.z - r, 2 * r, 2 * r)
    }
    // Fronts of the crime networks the player has found, in the network's colour.
    for (const f of nets.fronts) if (nets.known(f.id) && abs(f.x - car.x) < reach && abs(f.z - car.z) < reach) mapDot(f.x, f.z, 5, NET[f.network].colour)
    // Real-time ambient traffic & province-wide roaming cars on the minimap.
    for (let i = 0; i < traffic.n; i++) {
      if (abs(traffic.x[i] - car.x) > reach || abs(traffic.z[i] - car.z) > reach) continue
      // A patrol looks like any other car until a lookout on the burner phone points it out (trip.js radar).
      const patrol = traffic.kind[i] === 5 && nightOut?.feel.radar
      mapDot(traffic.x[i], traffic.z[i], patrol ? 3.2 : 1.7, patrol ? '#66aaff' : '#c8d6e666')
    }
    for (const rv of roamers) if (abs(rv.x - car.x) < reach && abs(rv.z - car.z) < reach) mapDot(rv.x, rv.z, 4.2, '#4f9dff')
    if (rallyPin && clock < rallyPin.until) mapDot(rallyPin.x, rallyPin.z, 6, '#45ffd0')
    const strobeFlip = floor(clock * 4) % 2
    for (const c of vip.cars) mapDot(c.x, c.z, 4, strobeFlip ? '#3d8bff' : '#e9ecef')
    for (const u of chase.units) if (!(u.veil >= 1)) {
      if (u.veil > 0) g.globalAlpha = 1 - u.veil
      mapDot(u.car.x, u.car.z, 4.5, strobeFlip ? '#3d8bff' : '#ff4a4a')
      g.globalAlpha = 1
    }
    for (const m of guns.marks) mapDot(m.x, m.z, 4.5, m.colour)
    for (const m of nightOut?.marks ?? []) if (abs(m.x - car.x) < reach && abs(m.z - car.z) < reach) mapDot(m.x, m.z, 3, m.colour)
    for (const m of netplay?.marks ?? []) mapDot(m.x, m.z, 5, m.colour)
    for (const u of hunters.units) mapDot(u.car.x, u.car.z, 4.5, '#ff9a2e')
    if (rage.hunting) for (const u of ragers.units) mapDot(u.car.x, u.car.z, 4.5, '#ff2e6e')
    if (chase.air.on) mapDot(chase.air.x, chase.air.z, 6, '#ffffff')
    // Roadblock & Kestrel stinger hazard bars on the minimap so players can read gaps ahead.
    drawHazardBar(chase.block, false, scale, reach)
    drawHazardBar(chase.stinger, true, scale, reach)
    // Strip starts (magenta drift, cyan flat-out), ad boards still to find, and in a chase the drops.
    for (const z of zones.state.near) mapDot(z.x, z.z, 6, z.kind === 'drift' ? '#ff40a8' : '#38d6ff')
    for (const b of nearBoards) if (!b.found) mapDot(b.x, b.z, 3.5, '#ffd34a')
    if (chase.heat > 0) for (const d of drops.list(car.x, car.z, 600)) mapDot(d.x, d.z, 5, '#ffb020')
    if (cashDrops.active) mapRim(cashDrops.active.x, cashDrops.active.z, 6.5, 4.8, '#ffd147')
    if (speedBlitz.active) mapRim(speedBlitz.active.x, speedBlitz.active.z, 6.5, 4.6, '#38d6ff')
    for (const m of features.gather('marks')) mapMark(m, m.r ?? 4)
    for (const a of actors.list) if (a.colour && !a.hidden) {
      if (a.edge) mapRim(a.car.x, a.car.z, 6.3, 4.5, a.colour)
      else if (abs(a.car.x - car.x) < reach && abs(a.car.z - car.z) < reach) mapDot(a.car.x, a.car.z, 4.5, a.colour)
    }
    const way = job ? job.route : gpsMode === 'off' ? null : gpsDest?.route
    if (way) {
      const pts = way.points
      g.lineJoin = 'round'
      g.beginPath()
      for (let i = 0; i < pts.length; i += 2) g[i ? 'lineTo' : 'moveTo'](pts[i], pts[i + 1])
      g.lineWidth = 7 / scale
      g.strokeStyle = '#172034'
      g.stroke()
      g.lineWidth = 4 / scale
      g.strokeStyle = '#ffce38'
      g.stroke()
    }
    if (job?.kind === 'dash' && !job.run) {
      const rival = dash.rivalAt(job.time)
      mapDot(rival.x, rival.z, 5, '#ff508a')
    }
    if (job?.target || job?.stops) {
      const to = job.stops?.[job.step]
      if (job.target || to) mapRim(job.target?.car.x ?? to[1], job.target?.car.z ?? to[2], 8, 5.5, job.target ? '#ff508a' : '#ffce38')
    }
    // Subtle radial depth vignette & rotating North (N) compass badge on the minimap bezel.
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.fillStyle = mapVig
    g.fillRect(0, 0, W, W)
    // World North is (0, -1); rotated by -car.h around the player center.
    const ndx = sin(-car.h), ndy = -cos(-car.h)
    const nk = max(abs(ndx), abs(ndy)) || 1
    const nrx = W / 2 + (ndx / nk) * (W / 2 - 14), nry = W / 2 + (ndy / nk) * (W / 2 - 14)
    g.fillStyle = '#07101de6'
    g.beginPath(); g.arc(nrx, nry, 9, 0, PI * 2); g.fill()
    g.strokeStyle = '#ffce38aa'; g.lineWidth = 1.2; g.stroke()
    g.fillStyle = '#ffce38'
    g.font = '700 10px Space, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('N', nrx, nry + 0.5)
    // Glowing player chevron with crisp dark outline for instant readability.
    g.setTransform(1, 0, 0, 1, W / 2, W * 0.62)
    g.save()
    g.shadowColor = '#31eac4cc'
    g.shadowBlur = 7
    g.fillStyle = '#31eac4'
    g.strokeStyle = '#06111e'
    g.lineWidth = 2.2
    g.lineJoin = 'round'
    g.beginPath()
    g.moveTo(0, -10); g.lineTo(6.5, 7); g.lineTo(0, 3); g.lineTo(-6.5, 7); g.closePath()
    g.stroke()
    g.fill()
    g.restore()
  }
  // Nose and side tilt of a driven car, from what its wheels stand on.
  const SUP = {}
  // The spike strip in the gap of a roadblock, and the air unit with its searchlight.
  // A stinger is the same strip, thrown across the road ahead by a Kestrel at six stars and more.
  const strips = [null, null]
  let chopper = null, searchlight = null
  const DOWN = new THREE.Vector3(0, -1, 0), beamAim = new THREE.Vector3(), beamFrom = new THREE.Vector3()
  // The plain stand-in helicopter, for when the units3d.js pack has not loaded.
  function boxChopper() {
    // Nose towards −z, like the cars.
    const g = new THREE.Group()
    const hull = new THREE.Mesh(merged([
      [1.7, 1.6, 3.6, 0, 0, 0, 0xe9ecef], [1.5, 1.0, 1.3, 0, -0.2, -2.2, 0x1f3f7a], [1.3, 0.7, 0.9, 0, 0.15, -1.9, 0x10151c],
      [0.42, 0.42, 4.6, 0, 0.35, 4.0, 0xe9ecef], [0.12, 1.5, 0.8, 0, 0.9, 6.0, 0x1f3f7a], [1.9, 0.16, 0.5, 0, 0.35, 5.6, 0x1f3f7a],
      [0.34, 0.5, 0.5, 0, 1.0, 0, 0x3a3f45], [1.72, 0.34, 3.62, 0, -0.45, 0, 0x1f3f7a],
      [0.1, 0.1, 3.2, -0.95, -1.35, -0.1, 0x2a2d33], [0.1, 0.1, 3.2, 0.95, -1.35, -0.1, 0x2a2d33],
      [0.08, 0.6, 0.08, -0.9, -1.05, -1.0, 0x2a2d33], [0.08, 0.6, 0.08, 0.9, -1.05, -1.0, 0x2a2d33], [0.08, 0.6, 0.08, -0.9, -1.05, 0.9, 0x2a2d33], [0.08, 0.6, 0.08, 0.9, -1.05, 0.9, 0x2a2d33],
    ]), propMat)
    hull.castShadow = !low
    const rotor = new THREE.Mesh(merged([[10.6, 0.05, 0.3, 0, 1.3, 0, 0x2a2d33], [0.3, 0.05, 10.6, 0, 1.3, 0, 0x2a2d33]]), propMat)
    g.add(hull, rotor)
    Object.assign(g.userData, { rotor, boxes: true, dispose: () => { hull.geometry.dispose(); rotor.geometry.dispose() } })
    return g
  }
  function placeStrip(k, b) {
    let strip = strips[k]
    if (b) {
      if (!strip) {
        const parts = [[1, 0.035, 0.34, 0, 0.02, 0, 0x1b1d20]]
        for (let i = 0; i < 24; i++) parts.push([0.012, 0.075, 0.012, -0.48 + i * 0.0417, 0.07, i % 2 ? 0.09 : -0.09, 0xb9bec4])
        strip = strips[k] = new THREE.Mesh(merged(parts), propMat)
        scene.add(strip)
      }
      strip.visible = true
      strip.position.set(b.x, (b.y ?? ground(b.x, b.z)) + 0.02, b.z)
      strip.rotation.y = -b.h
      strip.scale.set(b.half * 2, 1, 1)
    } else if (strip) strip.visible = false
  }
  function drawPursuit(dt, night) {
    placeStrip(0, chase.block)
    placeStrip(1, chase.stinger)
    const a = chase.air
    if (a.on) {
      // The KSS air unit, or the army's helicopter at eight stars (units3d.js), each with its own rotors and lamps.
      const kind = a.military ? 'army' : 'kss'
      if (chopper && (chopper.userData.kind !== kind || chopper.userData.boxes)) {
        const better = buildChopper(kind, { detail: low ? 0 : 1 })
        if (better || chopper.userData.kind !== kind) { scene.remove(chopper); chopper.userData.dispose?.(); chopper = better }
        if (chopper) chopper.userData.kind = kind
      }
      if (!chopper) {
        chopper = buildChopper(kind, { detail: low ? 0 : 1 }) ?? boxChopper()
        chopper.userData.kind = kind
      }
      if (!chopper.parent) scene.add(chopper)
      if (!searchlight) {
        searchlight = createSearchlight(THREE, { radius: 6.8 })
        scene.add(searchlight.cone, searchlight.pool)
      }
      chopper.visible = true
      chopper.position.set(a.x, a.y, a.z)
      // A helicopter flying forward dips its nose.
      chopper.rotation.set(-0.12, -a.h, 0, 'YXZ')
      if (chopper.userData.update) chopper.userData.update({ dt, time: clock, night, sees: a.sees })
      else chopper.userData.rotor.rotation.y += dt * 38
      // The light follows the car while the crew can see it, from the searchlight where there is one. In a night net it
      // has to find him first (plays.js).
      const net = chase.plays?.beam, spot = net ?? car
      const lit = night > 0.25 && (a.sees || !!net)
      if (lit) {
        chopper.updateMatrixWorld()
        const light = chopper.userData.anchors?.light
        if (light) chopper.localToWorld(beamFrom.copy(light))
        else beamFrom.set(a.x, a.y - 1, a.z)
        searchlight.update({ from: beamFrom, target: { x: spot.x, y: car.y, z: spot.z }, night, haze: scene.fog?.density ?? 0, wet: weather?.wetness ?? 0, time: clock, lit: true, radius: 6.8 })
      } else searchlight.update({ lit: false })
    } else if (chopper) { chopper.visible = false; searchlight?.update({ lit: false }) }
  }
  function tilt(c, b, state, dt) {
    if (!state) return state
    if (!Number.isFinite(state.pitch)) state.pitch = 0
    if (!Number.isFinite(state.roll)) state.roll = 0
    if (!b || !Number.isFinite(b.length) || b.length <= 0 || !Number.isFinite(b.width) || b.width <= 0) return state
    if (!c.air) {
      const fx = sin(c.h), fz = -cos(c.h), a = b.length * 0.32, w = b.width * 0.45, y = c.y + 0.6
      // A speed hump (barriers.js) under one axle tips the body too, on plain ground only.
      const under = (x, z) => { const s = city.surface(x, z, y, SUP); return s.y + (!s.e && !s.roof && city.mapped?.rise ? city.mapped.rise(x, z) : 0) }
      // Asked under each wheel, so that one wheel in a pothole or over a root drops or lifts its own corner.
      const fl = under(c.x + fx * a + fz * w, c.z + fz * a - fx * w), fr = under(c.x + fx * a - fz * w, c.z + fz * a + fx * w)
      const bl = under(c.x - fx * a + fz * w, c.z - fz * a - fx * w), br = under(c.x - fx * a - fz * w, c.z - fz * a + fx * w)
      const pitch = atan2((fl + fr - bl - br) / 2, 2 * a), roll = atan2((fr + br - fl - bl) / 2, 2 * w)
      const k = 1 - Math.exp(-dt * 12)
      // The slope of the ground, plus the body's own dive, squat and lean from the handling model.
      state.pitch += (clamp(pitch + (c.pitch ?? 0), -0.5, 0.5) - state.pitch) * k
      state.roll += (clamp(roll + (c.roll ?? 0), -0.4, 0.4) - state.roll) * k
    } else state.pitch = max(-0.6, state.pitch - dt * 0.5)
    return state
  }
  const lean = { pitch: 0, roll: 0 }, movers = []
  let shownGear = ''
  let potholes = 0, struck = 0
  const camFeelOpts = { cam: 0, back: 7.7, up: 3.3, bodyHeight: 1.4, reducedMotion: false, blocked: null, ground }
  function view(dt) {
    const fx = sin(car.h), fz = -cos(car.h), speed = car.speed, cy = car.y
    shake = max(0, shake - dt * 2.2)
    const jx = (random() - 0.5) * shake * 0.5, jy = (random() - 0.5) * shake * 0.4
    let fov = 60 + (controls.camFov ?? 0) + min(20, speed * 0.27) + (car.fire ? 7.5 : 0) + (car.surge > 0 ? 9 : 0) + (car.surge > 0 && speed > 28 ? 2.5 : 0) + (drifting(car, 14) ? 2.5 : 0)
    let dynRoll = 0
    if (cam === 1) {
      // Dashcam: a wide lens fixed to the cabin, with body roll and road buzz.
      camPos.set(car.x + fx * 0.35, cy + min(1.9, body.height * 0.78) + jy + sin(clock * 31) * 0.004 * min(1, speed / 20), car.z + fz * 0.35)
      camAim.set(car.x + fx * 30 + jx * 3, cy + 1.05 + Math.tan(lean.pitch) * 30, car.z + fz * 30)
      camera.position.copy(camPos)
      camera.up.set(sin(car.steer * 0.05 + jx * 0.1) * cos(car.h), 1, sin(car.steer * 0.05 + jx * 0.1) * sin(car.h))
      fov = 96
    } else {
      const back = cam === 2 ? 15 : cam === 3 ? 0.1 : 7.7
      const up = cam === 2 ? 6.5 : cam === 3 ? 70 + speed : 2.65 + body.height * 0.41
      camFeelOpts.cam = cam; camFeelOpts.back = back; camFeelOpts.up = up; camFeelOpts.bodyHeight = body.height
      camFeelOpts.reducedMotion = reducedMotion(); camFeelOpts.blocked = cam !== 3 ? blockedWall : null
      const pose = camFeel.step(dt, car, camFeelOpts)
      camPos.set(pose.eyeX + jx, pose.eyeY + jy, pose.eyeZ)
      camera.position.copy(camPos)
      camera.up.set(cam === 3 ? fx : 0, cam === 3 ? 0 : 1, cam === 3 ? fz : 0)
      camAim.set(pose.aimX, pose.aimY, pose.aimZ)
      dynRoll = pose.roll
    }
    // The takedown camera: low beside the wreck, turning slowly round it.
    if (shot) {
      const w = shot.car, a = shot.a + (1.6 - shot.t) * 0.4, wy = w.y ?? car.y
      camera.position.set(w.x + sin(a) * 8.5, max(wy + 2.4, ground(w.x + sin(a) * 8.5, w.z - cos(a) * 8.5) + 1.2), w.z - cos(a) * 8.5)
      camAim.set(w.x, wy + 0.9, w.z)
    }
    // Out of the car (impulse.js): on him and whoever is watching, from above the roofs of passing cars.
    const him = (free.active || freeUntil) && sbu?.view
    if (him) {
      const gy = ground(him.x, him.z), sway = sin(clock * 0.5) * 0.35
      camera.position.set(him.x + him.dx * 4.8 - him.dz * sway, gy + 3, him.z + him.dz * 4.8 + him.dx * sway)
      camera.up.set(0, 1, 0)
      camAim.set(him.x, gy + 1.15, him.z)
      fov = 58
    }
    camera.lookAt(camAim)
    // Drink and drugs (trip.js via nightlife.js): the view rolls, the lens breathes, the canvas is filtered.
    const upWall = visions?.draw(mesh, camera, dt)
    const totalRoll = (!shot && !him && !upWall ? dynRoll : 0) + (!upWall ? (nightOut?.feel.roll ?? 0) : 0)
    if (totalRoll) camera.rotateZ(totalRoll)
    fov += nightOut?.feel.fov ?? 0
    const tf = nightOut?.feel.filter ?? ''
    if (tf !== tripFilter) { tripFilter = tf; renderer.domElement.style.filter = tf }
    if (abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * min(1, dt * (fov > camera.fov ? 6.5 : 4.5))
      camera.updateProjectionMatrix()
    }
    mesh.visible = cam !== 1 || upWall
    setHidden('camHidden', hud.cam, cam !== 1)
    if (cam === 1 && (!hudMemo.stamp || (tick & 7) === 0)) {
      const [lat, lon] = proj.geo(car.x, car.z)
      setText('stamp', hud.stamp, `${clockOf(hours)}:${String(floor(clock % 60)).padStart(2, '0')}   ${round(speed * 3.6)} km/h   S${abs(lat).toFixed(5)} E${lon.toFixed(5)}${terrain.flat ? '' : '   ' + round(terrain.sea(car.y)) + ' m'}`)
    }
  }
  const skidState = {
    time: 0, x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0,
    speed: 0, slip: 0, braking: false, handbrake: false,
    air: false, track: 1.65, rear: 1.35, wet: 0, snow: 0,
    offRoad: false, night: 0, taillight: false,
  }
  const smokeMeta = { night: 0, time: 0 }
  const lookOpts = {
    shade: 0, bloom: 0, lens: 0, rush: 0, grain: 0, vignette: 0,
    night: 0, boost: 0, surge: 0, impact: 0, rain: 0, slowmo: 0, pursuit: 0, time: 0,
  }
  const lookMeta = { dt: 0, busy: false, began: 0 }
  const reflectHide = [mesh, mount]
  const reflectOpts = { x: 0, y: 0, z: 0, hide: reflectHide, dt: 0 }
  const dashFeelOpts = { turbo: 0, electric: false, gridLaunch: null }
  const cashDropOpts = { hold: false, findRoad: funRoad }
  const speedBlitzOpts = { hold: false, findRoad: funRoad, mult: 1 }
  const jackpotOpts = { hold: false }
  const pursuerBuf = [], wreckBuf = [], unrestCarsBuf = [], unrestCarsPool = []
  function unrestCar(x, z, vx, vz, r, strikes) {
    const i = unrestCarsBuf.length
    const o = (unrestCarsPool[i] ??= { x: 0, z: 0, vx: 0, vz: 0, r: 1.6, strikes: false })
    o.x = x; o.z = z; o.vx = vx; o.vz = vz; o.r = r; o.strikes = strikes
    return o
  }
  function frame(now) {
    if (!running) return
    frameId = requestAnimationFrame(frame)
    let dt = clamp((now - last) / 1000, 0, 0.1)
    last = now
    tick++
    renderer.info.reset()
    const t0 = performance.now()
    stream()
    settle(1, 2.5)
    const t1 = performance.now()
    perf.worst = max(perf.worst * 0.999, t1 - t0)
    // A panel is open: the world is not stepped, but a controller must still be read, or Start
    // (close the panel) and Back (the job board) stop answering as soon as one is opened.
    if (paused) gamepad()
    if (paused || travelling) { soundFrame(); return }
    // Slow motion (slowmo.js, key L), or the takedown camera's moment: the world's clock runs slow.
    // Never in a job, a story drive or a bust, and in a race only as often as it says (job.slowmo, from tough.slowmo).
    const sm = slowmo.frame(dt, { allowed: (!job || job.slowmo > 0) && !mission && !bust })
    if (sm.changed) stage.event(sm.changed === 'on' ? 'slowmo-on' : 'slowmo-off')
    if (sm.changed === 'off' && job?.slowmo) job.slowmo--
    if (shot && (shot.t -= dt) <= 0) shot = null
    const realDt = dt
    if (hitStopLeft > 0) hitStopLeft = max(0, hitStopLeft - realDt)
    slowmoScale = shot ? min(sm.scale, 0.3) : hitStopLeft > 0 ? min(sm.scale, 0.28) : sm.scale
    dt *= slowmoScale
    const slowmoCls = sm.on || !!shot
    if (hudMemo.slowmoCls !== slowmoCls) { hudMemo.slowmoCls = slowmoCls; root.classList.toggle('slowmo', slowmoCls) }
    clock += dt
    // Open-world race 3-2-1-GO gantry, stationary grid revving & Perfect Launch grading (drivefeel.js).
    const onRaceGrid = !!(job?.grid && job?.racers)
    if (onRaceGrid && job.time < 0) gamepad()
    const gridGas = onRaceGrid ? max(down('KeyW', 'ArrowUp') ? 1 : 0, padState.gas) : 0
    gridState = gridLaunch.step(dt, { time: job?.time ?? 0, gas: gridGas, active: onRaceGrid })
    if (gridState.onGrid) {
      car.gas = gridGas
      car.rpm = gridState.rpm
      if (gridState.rpm > gridState.zone[1] + 0.05 && dt > 0) {
        driftSmokeIn -= dt
        if (driftSmokeIn <= 0) { driftSmokeIn = low ? 0.14 : 0.09; emitDriftSmoke(-1); emitDriftSmoke(1) }
      }
    }
    if (gridState.event?.type === 'beep') playToneFX('beep', 0.55)
    else if (gridState.event?.type === 'go') {
      const ev = gridState.event
      if (ev.boost > 0) car.tank = min(worse.cap, car.tank + ev.boost)
      if (ev.grade === 'perfect') {
        triggerBackfire(1.2)
        punch(0.24, 0)
        playToneFX('streak', 0.75)
        showCallout('PERFECT LAUNCH!', '+15% Boost · Quick getaway', 'gold', 1.9)
      } else if (ev.grade === 'wheelspin') {
        car.slip = max(car.slip ?? 0, 0.9)
        emitDriftSmoke(-1); emitDriftSmoke(1)
        playToneFX('go', 0.65)
        showCallout('WHEELSPIN', 'Hold revs in the green zone', 'fire', 1.4)
      } else if (ev.grade === 'good') {
        triggerBackfire(0.8)
        punch(0.12, 0)
        playToneFX('go', 0.7)
        showCallout('GOOD LAUNCH', '+7% Boost', 'mint', 1.4)
      } else playToneFX('go', 0.65)
    }
    // No movement before GO. Only count the live fraction of the final countdown frame.
    let left = (job?.kind === 'dash' || job?.grid) && job.time < 0 ? max(0, dt + job.time) : dt
    while (left > 1e-5) {
      const h = min(left, 1 / 120)
      step(h)
      left -= h
    }
    if (dt) extrasFrame(dt)
    if (dt) {
      // How busy the roads are (rhythm.js): the game's hour on the player's own date (worldclock.js), so rush hours,
      // Sundays, payday weekends, holidays and the empty festive season come round as they do.
      if ((rhythmIn -= dt) <= 0) {
        rhythmIn = 10
        const today = calendar.date, town = roadsAt(today, floor(hours)), road = roadsAt(today, floor(hours), { freeway: true })
        busy = town.density
        traffic.mix = { town: town.mix, freeway: road.mix }
        traffic.drink = town.impaired; traffic.dawdle = town.slow
        traffic.night = weather?.night ?? 0; traffic.wet = weather?.wetness ?? 0
        if (town.label && town.label !== roadsLabel && clock > 5) { roadsLabel = town.label; say(town.label, 4) }
      }
      // A race may bring its own share of it (raceday.js): a rush hour at midnight, a quiet road for a time attack; thin: less
      // of it again, for somebody new. Through town a race has lookouts at the side streets: little more than half the
      // traffic, or nobody would finish.
      traffic.target = job?.kind === 'dash' ? 0 : min(traffic.cap, floor(min(settings.traffic, city.edges.size * 1.15) * (job?.traffic ?? min(1, max(0.45, busy))) * (job?.racers && job.town ? 0.55 : 1) * (job?.thin ?? 1)))
      traffic.update(dt, car, env)
      // A crash in the traffic (drivers.js): heard if it is near.
      if (traffic.crashes !== crashesHeard) {
        crashesHeard = traffic.crashes
        const c = traffic.lastCrash, far = c ? hypot(c.x - car.x, c.z - car.z) : Infinity
        if (far < 160 && sound()) stage.play(c.kind === 'rear-end' ? 'crash-heavy' : 'crash-light', clamp(0.7 - far / 230, 0.08, 0.7), 0.95 + random() * 0.1)
      }
      taxiHorns()
      temperFrame(dt)
      slow(dt)
      obey()
      drawDebris(dt)
      drawRubble(dt)
      drawCollapse(dt)
      // Shop signs, vending machines, stalls, bins and awnings just ahead of the bumper break off.
      if (abs(car.speed) > 4) {
        // Along the way the car is moving, so it works in reverse too.
        const fx = car.vx / car.speed, fz = car.vz / car.speed
        const broke = neon.strike(car.x + fx * 2.2, car.z + fz * 2.2, 1.7, car.y)
        for (const h of broke) burst(h.x, h.z, -fx, -fz, 7, h.glass ? TRIM : MASONRY, h.y)
        if (broke.length) { thump(5); car.vx *= 0.94; car.vz *= 0.94 }
        // Cones, barriers, rubbish bags, works signs and camera posts go flying. The heavier, the more it costs.
        for (const h of extras.strike(car.x + fx * 2.2, car.z + fz * 2.2, 1.7, car.y)) {
          if (h.glass) burst(h.x, h.z, -fx, -fz, 6, TRIM, h.y)
          car.vx *= 1 - 0.06 * h.weight; car.vz *= 1 - 0.06 * h.weight
          thump(1 + 4 * h.weight)
        }
      }
      // A wheel dropping into a pothole: a jolt, a tug at the steering, and damage at speed.
      const hole = extras.jolt(car, body)
      if (hole) {
        // Deep holes jolt no harder than this (streetExtras.js holes run to 0.25 m).
        const v = car.speed, k = min(1.6, hole.depth / 0.12), hard = k * min(1, v / 18)
        car.vx *= 1 - 0.035 * hard; car.vz *= 1 - 0.035 * hard
        car.w += hole.side * (hole.front ? 0.5 : 0.2) * hard
        const jolt = (0.004 * k * max(0, v - 12)) / 20
        car.damage = min(1, car.damage + jolt)
        worn(wear.under(jolt, (hole.front ? 0 : 2) + (hole.side > 0 ? 1 : 0)).news)
        lean.roll += hole.side * 0.05 * hard
        lean.pitch += (hole.front ? -0.04 : 0.03) * hard
        bump(1.5 + 5 * hard)
        cue('pothole', { depth: hole.depth })
        if (hole.depth > 0.08) gpsSay(satnav.event('pothole'))
        potholes++
      }
      drawDust(dt, weather?.night ?? 0)
    }
    // Player and unit meshes.
    const t2 = performance.now()
    const night = weather?.night ?? 0
    if (!paused && !travelling && abs(car.speed ?? 0) > 2 && dt > 0) {
      const offDirt = city.offRoad(car.x, car.z) > 0.25 && !(car.deck > 0.2)
      const dirtMult = features.get('kerbservice')?.dirtMultiplier ?? 1
      const addDirt = (0.00045 + (offDirt ? 0.004 : 0) + (weather?.wetness ?? 0) * 0.0018) * min(2, abs(car.speed) / 18) * dirtMult * dt
      carDirt = min(1, carDirt + addDirt)
      if ((tick & 15) === 0) mesh?.userData?.dirt?.(carDirt)
    }
    if (soloDance !== 'none' && (netplay?.online || abs(car.speed ?? 0) > 15 / 3.6 || bust || wreck > 0)) {
      soloDance = 'none'
      if (toyWheel.soloDance !== 'none') toyWheel.setSoloDance('none')
    }
    const baseDance = netplay?.pose?.(clock) ?? (soloDance !== 'none' ? emotePose(soloDance, clock) : null)
    const bassPose = features.get('boombox')?.pose?.(clock) ?? null
    const dancePose = baseDance || bassPose ? {
      lift: (baseDance?.lift ?? 0) + (bassPose?.lift ?? 0),
      pitch: (baseDance?.pitch ?? 0) + (bassPose?.pitch ?? 0),
      roll: (baseDance?.roll ?? 0) + (bassPose?.roll ?? 0),
      lights: baseDance?.lights ?? 0,
      rev: baseDance?.rev ?? 0,
      glowMul: bassPose?.glowMul ?? 1,
    } : null
    tilt(car, body, lean, dt || 0.016)
    mesh.position.set(car.x, car.y + 0.07 + (dancePose?.lift ?? 0), car.z)
    mesh.rotation.set(lean.pitch + (dancePose?.pitch ?? 0), -car.h, lean.roll + (dancePose?.roll ?? 0), 'YXZ')
    mount.position.copy(mesh.position)
    mount.rotation.copy(mesh.rotation)
    const hardDrift = drifting(car)
    const trig = !paused && dt > 0 ? audioTriggers.step(dt, {
      gear: car.gear ?? 1,
      gas: car.gas ?? 0,
      rpm: car.rpm ?? 0,
      spool: car.spool ?? 0,
      fire: !!car.fire,
      speed: car.speed,
      electric: isElectricVehicle(build.vehicle),
      dead: !!worse.dead,
    }) : { pop: 0, bov: 0, boostIgnite: false }
    if (trig.boostIgnite) {
      cue('boost')
      punch(0.16, 0)
    }
    if (trig.pop > 0) {
      exhaustPop = max(exhaustPop, trig.pop)
      emitBackfireFlash(trig.boostIgnite ? 1.25 : trig.pop)
      if (sound() && !paused && !travelling) voice?.pop(trig.pop)
    } else if (dt > 0) exhaustPop = max(0, exhaustPop - dt * 5.2)
    if (trig.bov > 0 && sound() && !paused && !travelling) voice?.bov(trig.bov)
    lastLightsOut = carLights.output(car, { night: night > 0.3, blackout, wreck: wreck > 0, bust: !!bust, dead: !!worse.dead })
    mesh.userData.update?.({ speed: (dancePose?.rev ?? 0) > 0 ? 9 : car.reversing ? -car.speed : car.speed, steer: car.steer, brake: car.brake && !car.reversing, boost: car.fire, surge: (car.surge ?? 0) > 0, backfire: exhaustPop, drift: hardDrift || stuntSmokeBoost > 0.3, glowMode: controls.glowMode, lights: lastLightsOut.lights || dancePose?.lights === 1, dark: car.dark && !lastLightsOut.brights, hazard: lastLightsOut.hazard, signal: lastLightsOut.signal, time: clock, dt })
    // Dynamic road glow beneath the car (full perimeter, sideways rails, front lip, rear diffuser, or split side).
    const gHex = GLOW_COLOURS[build.glow]
    const zone = build.glowZone ?? 0
    if (gHex && gHex !== 'off' && !car.dark) {
      const mode = controls.glowMode
      let mul = (night > 0.15 || blackout ? 0.52 : 0.18) + (car.fire ? 0.32 : 0) + (hardDrift ? 0.2 : 0)
      if (dancePose?.glowMul && dancePose.glowMul !== 1) mul *= dancePose.glowMul
      if (mode === 'pulse') mul *= 0.45 + 0.75 * Math.pow(0.5 + 0.5 * sin(clock * 8), 2)
      else if (mode === 'breathe') mul *= 0.35 + 0.8 * (0.5 + 0.5 * sin(clock * 2.4))
      if (mode === 'rainbow') underGlowCol.setHSL((clock * 0.28) % 1, 1, 0.55)
      else underGlowCol.set(gHex)
      underGlowAlt.setRGB(1 - underGlowCol.r * 0.7, 1 - underGlowCol.g * 0.7, 1 - underGlowCol.b * 0.7)
      const op = clamp(mul * finish.glow * (1 + 0.35 * (weather?.wetness ?? 0)), 0, 0.94)
      underGlow.material.color.copy(underGlowCol)
      underGlow.material.opacity = zone === 0 ? op : 0
      const sideOp = zone === 1 || zone === 3 || zone === 5 ? op * 0.95 : 0
      sideGlowL.material.color.copy(underGlowCol)
      sideGlowL.material.opacity = sideOp
      sideGlowR.material.color.copy(zone === 5 ? underGlowAlt : underGlowCol)
      sideGlowR.material.opacity = sideOp
      frontGlow.material.color.copy(underGlowCol)
      frontGlow.material.opacity = zone === 2 || zone === 3 ? op : 0
      rearGlow.material.color.copy(mode === 'split' ? underGlowAlt : underGlowCol)
      rearGlow.material.opacity = zone === 4 ? op : 0
    } else {
      underGlow.material.opacity = 0
      sideGlowL.material.opacity = 0
      sideGlowR.material.opacity = 0
      frontGlow.material.opacity = 0
      rearGlow.material.opacity = 0
    }
    if (controls.telemetry && (tick & 3) === 0) {
      setHidden('telHidden', hud.telemetry, false)
      const gLoad = (hypot(car.ax ?? 0, car.ay ?? 0) / 9.81).toFixed(2)
      const slipDeg = round(abs(car.slip ?? 0) * 57.3)
      const lim = controls.speedLimiter ? ` · LIM ${controls.speedLimiter}` : ''
      const vipTxt = vip.on ? ` · ${vip.minister} ${round(hypot((vip.principal ?? vip.cars[0]).x - car.x, (vip.principal ?? vip.cars[0]).z - car.z))}m` : ''
      setText('telTxt', hud.telemetry, `G${car.gear < 0 ? 'R' : car.gear} · ${round((car.rpm ?? 0) * 100)}% RPM · ${gLoad}G · Slip ${slipDeg}° · ${compassOf(car.h)} · ${terrain.flat ? '1750' : round(terrain.sea(car.y))}m · ${formatPlate(controls.plateProv, controls.plateText, build.vehicle)}${lim}${vipTxt}`)
    } else if (!controls.telemetry) setHidden('telHidden', hud.telemetry, true)
    // What the parts show (cars3d.js wear): steam from a hurt engine, a bent wheel, a sagging ride, a smashed window.
    mesh.userData.wear?.(worse, wear.parts)
    // Repairs (workshop, hideout, recovery) take the dents out in step with the damage.
    if (car.dents && car.damage < dentWas - 1e-4) mend(car, dentWas > 0 ? 1 - car.damage / dentWas : 1)
    dentWas = car.damage
    dentsTo(mesh, car)
    beam.intensity = (night > 0.3 && !car.dark ? 800 * night : 0) * lastLightsOut.beamMult + (lastLightsOut.brights && (night <= 0.3 || car.dark) ? 480 : 0)
    bounce.intensity = night * 20
    shafts.update({ night: car.dark && !lastLightsOut.brights ? 0 : max(night, lastLightsOut.brights ? 0.65 : 0), haze: (scene.fog?.density ?? 0) * (lastLightsOut.brights ? 1.45 : 1), wet: weather?.rain ?? 0 })
    // Red on the road behind, brighter under braking; white when reversing.
    const glowOn = night > 0.25 ? min(1, (night - 0.25) * 2.5) : 0
    tailGlow.material.opacity = glowOn * (car.reversing ? 0.45 : car.brake ? 0.6 : car.dark ? 0 : 0.12) * (1 + 0.4 * (weather?.wetness ?? 0))
    tailGlow.material.color.setHex(car.reversing ? 0xfff2e0 : 0xff1a0a)
    let pursuers = chase.units
    if (hunters.units.length || ragers.units.length) {
      pursuerBuf.length = 0
      for (const u of chase.units) pursuerBuf.push(u)
      for (const u of hunters.units) pursuerBuf.push(u)
      for (const u of ragers.units) pursuerBuf.push(u)
      pursuers = pursuerBuf
    }
    for (const u of pursuers) {
      let um = unitMeshes.get(u)
      // Tactical, the Rhinos and Task Force Ndlovu have their own armoured models (units3d.js) once that pack
      // is in; patrols, Kestrels and the firms' bakkies are cars.
      if (um?.userData.stand && !u.firm && !u.civil) {
        const better = buildUnit(u.kind, { detail: low ? 0 : 1 })
        if (better) { scene.remove(um); um.userData.dispose?.(); um = null; unitMeshes.delete(u); u.look = better; u.lean = null }
      }
      if (!um) {
        um = u.look ?? (!u.firm && !u.civil && buildUnit(u.kind, { detail: low ? 0 : 1 }))
        u.look = null
        if (!um) {
          um = buildCar({ ...stock, vehicle: u.vehicle, paint: u.paint ?? (u.civil ? 6 : 7), glow: 0 }, { detail: low ? 0 : 1 })
          // Standing in for an armoured model until its pack has loaded.
          if (!u.firm && !u.civil && ['tactical', 'rhino', 'military'].includes(u.kind)) um.userData.stand = true
        }
        scene.add(um)
        unitMeshes.set(u, um)
      }
      u.lean ??= { pitch: 0, roll: 0 }
      const ub = um.userData.body
      const dim = ub?.length && ub?.width ? ub : ub?.hl && ub?.hw ? { length: 2 * ub.hl, width: 2 * ub.hw } : bodies[u.vehicle] ?? body
      tilt(u.car, dim, u.lean, dt || 0.016)
      um.position.set(u.car.x, u.car.y + 0.07, u.car.z)
      um.rotation.set(u.lean.pitch, -u.car.h, u.lean.roll, 'YXZ')
      const back = backing(u.car)
      um.userData.update?.({ speed: back ? -u.car.speed : u.car.speed, steer: u.car.steer, brake: !!u.car.brake && !back, lights: night > 0.3, siren: !u.civil && !u.firm, time: clock, dt })
      dentsTo(um, u.car)
    }
    // Wrecked units stay where they stopped, dark, dented, until the player is well away (roam.js).
    let wrecks = chase.wrecks
    if (hunters.wrecks.length || ragers.wrecks.length) {
      wreckBuf.length = 0
      for (const w of chase.wrecks) wreckBuf.push(w)
      for (const w of hunters.wrecks) wreckBuf.push(w)
      for (const w of ragers.wrecks) wreckBuf.push(w)
      wrecks = wreckBuf
    }
    for (const w of wrecks) {
      if (!w.unit) continue
      let um = unitMeshes.get(w.unit)
      if (!um) {
        const u = w.unit
        um = (!u.firm && !u.civil && buildUnit(u.kind, { detail: low ? 0 : 1 })) || buildCar({ ...stock, vehicle: u.vehicle, paint: u.paint ?? (u.civil ? 6 : 7), glow: 0 }, { detail: low ? 0 : 1 })
        scene.add(um)
        unitMeshes.set(u, um)
      }
      um.position.set(w.car.x, w.car.y + 0.07, w.car.z)
      um.rotation.set(0, -w.car.h, 0, 'YXZ')
      um.userData.update?.({ speed: 0, steer: 0, lights: false, siren: false, hazard: true, time: clock, dt })
      dentsTo(um, w.car)
    }
    drawPursuit(dt || 0.016, night)
    for (const [u, um] of unitMeshes) if (!pursuers.includes(u) && !wrecks.some((w) => w.unit === u)) { scene.remove(um); um.userData.dispose?.(); unitMeshes.delete(u) }
    if (job?.target && !job.target.done) {
      const t = job.target
      if (!targetMesh.mesh) { targetMesh.mesh = buildCar({ ...stock, vehicle: t.kind === 2 ? 3 : 2, paint: t.kind === 2 ? 7 : 5, glow: 0 }, { detail: low ? 0 : 1 }); scene.add(targetMesh.mesh) }
      t.lean ??= { pitch: 0, roll: 0 }
      if (!Number.isNaN(t.car.y)) tilt(t.car, body, t.lean, dt || 0.016)
      targetMesh.mesh.position.set(t.car.x, (Number.isNaN(t.car.y) ? ground(t.car.x, t.car.z) : t.car.y) + 0.07, t.car.z)
      targetMesh.mesh.rotation.set(t.lean.pitch, -t.car.h, t.lean.roll, 'YXZ')
      targetMesh.mesh.userData.update?.({ speed: t.car.speed, steer: t.car.steer, brake: !!t.car.brake && !backing(t.car), time: clock, dt })
    } else if (targetMesh.mesh) { scene.remove(targetMesh.mesh); targetMesh.mesh.userData.dispose?.(); targetMesh.mesh = null }
    drawRacers(dt, night)
    actors.draw(dt || 0.016, night)
    drawStreet(dt || 0.016, night)
    drawRoamers(dt || 0.016, night)
    drawWrecked(dt || 0.016)
    detailed = commuters.update(traffic, car, night, clock, wreckMeshes)
    parkedDetail(night)
    // The player first, then every car that leaves its lane: units, the hit squad, a fleeing target.
    movers.length = 0
    car.length = body.length; car.width = body.width
    movers.push(car)
    for (const u of pursuers) movers.push(u.car)
    if (job?.target && !job.target.done) movers.push(job.target.car)
    for (const r of job?.racers ?? []) if (r.car) movers.push(r.car)
    for (const a of actors.list) if (a.live && a.car.speed > 0.5) movers.push(a.car)
    for (const c of features.gather('movers')) movers.push(c)
    // The people at the stalls and taverns, and the drivers standing by a crash (drivers.js) near the car.
    const spots = trade.update(dt, car, { night, rain: weather?.wetness ?? 0, power: tradingAt })
    if (spots && (tick & 15) === 0) {
      crashSpots.length = 0
      for (let i = 0; i < traffic.n && crashSpots.length < 4; i++) {
        if (!(traffic.crashed[i] > 0) || abs(traffic.x[i] - car.x) > 90 || abs(traffic.z[i] - car.z) > 90) continue
        const h = traffic.h[i], side = traffic.state[i] ? 1 : -1
        // On the kerb side of the car (left), out of the traffic, facing it.
        crashSpots.push({ key: 'crash' + i + '.' + traffic.ids[i], kind: 'group', n: 1 + (traffic.random() < 0.5 ? 1 : 0), drunk: 0, x: traffic.x[i] - cos(h) * 2.6 * -side, z: traffic.z[i] - sin(h) * 2.6 * -side, h: h + PI / 2 * side })
      }
    }
    const held = spots && crashSpots.length ? spots.concat(crashSpots) : spots
    // The dance crews at the ranks (nightlife.js) stand with them.
    const scenes = moments.frame(dt, { car, hour: hours, wet: weather?.wetness ?? 0, busy: !!(job || mission || bust || travelling || free.active || chase.heat > 0), bars: trade.sites })
    freeFrame(dt)
    walkers.hold(held.concat(sbu?.spot ? [sbu.spot] : [], nightOut?.spots ?? [], scenes, traders.people(car, { night, wet: weather?.wetness ?? 0 }), features.gather('people')))
    for (const n of crossers.frame(dt, { car, traffic, night, wet: weather?.wetness ?? 0, quiet: racing() || travelling }))
      if (n.kind === 'cross' && clock - crossSaid > 45) { crossSaid = clock; say('People crossing the ' + n.road + ' ahead', 3.5) }
    oddballs.frame(dt, { car, hour: hours, wet: weather?.wetness ?? 0, parked: parkedView, quiet: racing() || travelling })
    sparks.frame(dt)
    if (dt) { crimes.frame(dt, { car, often: blackout ? 1.4 : 1, busy: racing() || travelling || !!mission || !!bust || chase.heat > 0 || (weather?.wetness ?? 0) > 0.8 }); talkBack(dt) }
    walkers.update(dt, car, movers, (1 - 0.75 * night) * (1 - 0.5 * (weather?.wetness ?? 0)))
    moments.after(camera, viewW, viewH)
    oddballs.after(camera, viewW, viewH)
    streetTalk.after(camera, viewW, viewH)
    // A drunk on the pavement says something as the car goes by (soundstage keeps it to one in 8 s).
    if ((drunkLook -= dt) <= 0) {
      drunkLook = 1
      let nd = 45
      for (const p of walkers.people) if (p.drunk > 0.3 && !p.role && p.state === 'up' && !moments.bar) nd = min(nd, hypot(p.x - car.x, p.z - car.z))
      if (nd < 45) cue('drunk', { distance: nd })
    }
    for (const h of walkers.hits) {
      walkers.scare(h.x, h.z, 30, 6)
      // Blood where they were hit, flung the way the car was going, and where they landed.
      if (h.speed > 4 && bloodOn(storage)) {
        const by = h.by === 0 ? car : movers[h.by] ?? car, v = hypot(by.vx, by.vz) || 1, gy = ground(h.x, h.z)
        blood.spatter(h.x, gy, h.z, by.vx, by.vz, h.speed)
        const thrown = min(9, 1.2 + h.speed * 0.35), fx = by.vx / v, fz = by.vz / v
        blood.pool(h.x + fx * thrown, ground(h.x + fx * thrown, h.z + fz * thrown), h.z + fz * thrown, atan2(fx, fz), { stays: h.speed > 14, speed: h.speed })
      }
      if (h.by !== 0) continue
      if (crimes.struck(h)) { cue('crook-down'); continue } // a crook, stopped: no offence
      struck++
      cue('knocked', { speed: h.speed })
      bump(2 + h.speed * 0.25)
      car.vx *= 0.97; car.vz *= 0.97
      say('You knocked someone down', 3)
      // Seen by a unit it is a serious offence. In a chase it brings more of them.
      if (chase.heat > 0) { chase.raise(1); music?.track?.(2) } else offence(2, 170)
    }
    drawTraffic()
    drawSignals()
    for (const p of pools) p.flush()
    if (tick % 30 === 0) cullLoaded()
    glow.flush()
    glow.mesh.visible = night > 0.25
    power.look(car.x, car.z, darkBlock)
    glowMat.opacity = night
    view(dt || 0.016)
    // Sun shadows cover a square of ground: centre it ahead of the camera, where the player is looking.
    camera.getWorldDirection(focus)
    const flat = hypot(focus.x, focus.z), ahead = flat > 0.25 ? (low ? 30 : 60) / flat : 0
    focus.set(car.x + focus.x * ahead, car.y, car.z + focus.z * ahead)
    weather?.update(dt, focus)
    look.frame()
    focus.set(car.x, car.y, car.z)
    // Fade the edge of the resident street grid as the next tiles stream.
    const naturalFog = scene.fog?.isFogExp2 ? scene.fog.density : undefined
    // (Thinner since farland.js draws the land beyond the tiles: 0.00125 made everything past 800 m sky blue.)
    if (scene.fog?.isFogExp2) scene.fog.density = max(scene.fog.density, low ? .0013 : .0009)
    if (unrest && dt) {
      // The player and the police can drive into the crowd; other traffic stops short of it.
      const cars = unrestCarsBuf
      cars.length = 0
      cars.push(unrestCar(car.x, car.z, car.vx, car.vz, 1.6, car.deck < 2.5))
      for (const u of chase.units) cars.push(unrestCar(u.car.x, u.car.z, u.car.vx, u.car.vz, 1.6, true))
      for (const u of hunters.units) cars.push(unrestCar(u.car.x, u.car.z, u.car.vx, u.car.vz, 1.6, true))
      for (const u of ragers.units) cars.push(unrestCar(u.car.x, u.car.z, u.car.vx, u.car.vz, 1.6, true))
      for (const c of vip.cars) cars.push(unrestCar(c.x, c.z, sin(c.h) * c.speed, -cos(c.h) * c.speed, 1.7, true))
      for (const r of job?.racers ?? []) if (r.car) cars.push(unrestCar(r.car.x, r.car.z, r.car.vx, r.car.vz, 1.6, true))
      for (const a of actors.list) if (a.live) cars.push(unrestCar(a.car.x, a.car.z, a.car.vx, a.car.vz, 1.6, true))
      if (unrest.zones.length) for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - car.x) < 300 && abs(traffic.z[i] - car.z) < 300) cars.push(unrestCar(traffic.x[i], traffic.z[i], sin(traffic.h[i]) * traffic.v[i], -cos(traffic.h[i]) * traffic.v[i], 1.7, false))
      unrest.update(dt, { cars, night, focus: camera.position })
      protestHits()
    }
    blood.update(dt)
    protestVoices(dt)
    cityView.update(clock, { night, wetness: weather?.wetness ?? 0, snow: weather?.snow ?? 0, lights: 1 })
    // How fast the car is going along its own nose: positive forward, negative in reverse. The
    // street furniture is thrown the way the car is travelling, so reversing throws it back.
    const forward = car.vx * sin(car.h) - car.vz * cos(car.h)
    extras.update(dt, { x: car.x, z: car.z, heading: car.h, speed: forward, wet: (weather?.wetness ?? 0) * (1 - (weather?.snow ?? 0)) })
    highway.update({ x: car.x, z: car.z, night: weather?.night ?? 0 })
    barriers.update({ x: car.x, z: car.z, night: weather?.night ?? 0 })
    landmarks.update({ night: weather?.night ?? 0 })
    traders.update({ night: (weather?.night ?? 0) * (blackout ? 0.2 : 1) })
    if (tollSeen !== barriers.tollVersion()) { tollSeen = barriers.tollVersion(); tollgates.sync(barriers.tolls()) }
    homes.update({ x: car.x, z: car.z, night: weather?.night ?? 0, snow: weather?.snow ?? 0 })
    // Wind from the weather (m/s) bends the trees and the grass alike.
    if (weather?.wind) {
      const w = weather.wind, ms = hypot(w.x, w.z)
      if (ms > 0.1) { const k = max(0.25, ms / 6.5), hd = atan2(w.x, -w.z); flora.setWind(k, hd); greens.setWind(k, hd) }
    }
    greens.update({ x: car.x, z: car.z, speed: car.speed, snow: weather?.snow ?? 0, wet: weather?.wetness ?? 0 })
    {
      const R = settings.radius, tx = floor(car.x / TILE), ty = floor(-car.z / TILE)
      farland.update({ x: car.x, z: car.z, density: naturalFog, box: [(tx - R) * TILE, -(ty + R + 1) * TILE, (tx + R + 1) * TILE, -(ty - R) * TILE] })
    }
    // Stopped in a bush, or under a tree with the helicopter up, during a chase: say so once.
    const covered = chase.heat > 0 && car.speed < 2.5 && (!!city.coverAt(car.x, car.z) || (!!chase.air?.on && !!city.coverAt(car.x, car.z, true)))
    if (covered && !inCover) say(city.coverAt(car.x, car.z) ? 'In the bushes. Stay still and let them pass' : 'Under the trees: the helicopter has lost you', 3)
    inCover = covered
    neon.update(dt, { x: car.x, z: car.z, heading: car.h, speed: car.speed, night, wet: (weather?.wetness ?? 0) * (1 - (weather?.snow ?? 0)), snow: weather?.snow ?? 0, time: clock, camera, effects: settings.effects })
    // Car lacquer shines harder in the wet and picks up lit windows after dark (UE5-style clearcoat).
    setCoat(1 + 0.95 * (weather?.wetness ?? 0), night)
    finish.glow = GLOW_BY_DAY + (GLOW_BY_NIGHT - GLOW_BY_DAY) * night
    cityView.follow(car.x, car.z)
    if (weather?.flash) flash = max(flash, weather.flash * 0.5)
    // Paid adverts on the boards (Blender's adslots.js): views counted from this frame's camera, in real
    // time. Nothing to do until sponsors.json books one.
    paidAds.measure(camera, { dt: realDt, blocked: (x0, z0, x1, z1) => city.blocked(x0, z0, x1, z1, 2.2, false) })
    // Persistent tyre skidmarks & rear-wheel wet/snow/dust spray + soft volumetric smoke/backfire pass.
    skidState.time = clock; skidState.x = car.x; skidState.y = car.y; skidState.z = car.z; skidState.heading = car.h
    skidState.vx = car.vx; skidState.vz = car.vz; skidState.speed = car.speed
    skidState.slip = max(car.slip ?? 0, stuntWheelspin > 0 ? 0.95 : 0)
    skidState.braking = !!(car.brake && !car.reversing); skidState.handbrake = !!handNow; skidState.air = !!car.air
    skidState.track = body.track; skidState.rear = body.rear || body.length * 0.3
    skidState.wet = weather?.wetness ?? 0; skidState.snow = weather?.snow ?? 0
    skidState.offRoad = city.offRoad(car.x, car.z) > 0.25 && !(car.deck > 0.2)
    skidState.night = night; skidState.taillight = !car.dark && (night > 0.25 || !!car.brake)
    skidmarks.update(dt, skidState)
    smokeMeta.night = night; smokeMeta.time = clock
    smokeFx.syncFromPools(driftSmoke, tacSmoke, backfirePool, smokeMeta)
    const t3 = performance.now()
    // Subtle rear-pursuit blue/red peripheral edge wash when KSS units are tight on the player's bumper.
    let closeCop = 0
    if (chase.heat > 0 && chase.units.length) {
      let bestD = 999
      for (const u of chase.units) { const d = hypot(u.car.x - car.x, u.car.z - car.z); if (d < bestD) bestD = d }
      closeCop = clamp(1 - (bestD - 10) / 38, 0, 1) * clamp(chase.heat / 4, 0.35, 1)
    }
    // Effects off still draws through post, plainly; the look sheds stages when frames run long. Frames
    // that are long because streets are being built say little about what the look costs.
    lookOpts.shade = settings.effects > 1 ? 0.85 : 0
    lookOpts.bloom = 0.35 + 0.4 * night
    lookOpts.lens = cam === 1 ? 0.42 : 0
    lookOpts.rush = settings.effects > 1 ? clamp((abs(car.speed) - 22) / 45, 0, 1) * (cam === 1 ? 0.075 : 0.05) : 0
    lookOpts.grain = (cam === 1 ? 0.035 : 0.014) * (1 + 1.4 * night)
    lookOpts.vignette = cam === 1 ? 0.5 : 0.1
    lookOpts.night = settings.effects > 0 ? night : 0
    lookOpts.boost = car.fire ? 1 : 0
    lookOpts.surge = (car.surge ?? 0) > 0 ? 1 : 0
    lookOpts.impact = clamp(shake * 0.9, 0, 1)
    lookOpts.rain = cam === 1 ? (weather?.rain ?? 0) : 0
    lookOpts.slowmo = slowmo.state.on ? 1 : 0
    lookOpts.pursuit = closeCop
    lookOpts.time = clock
    lookMeta.dt = dt; lookMeta.busy = !!(making || ready.length); lookMeta.began = t0
    look.draw(lookOpts, lookMeta)
    // The front page's photo and a recording clip take the frame straight after it is drawn (the canvas keeps no copy).
    clip?.frame()
    if (snap) { let photo = null; try { photo = grabFrame(renderer.domElement) } catch {} ; snap(photo) }
    reflectHide[0] = mesh; reflectHide[1] = mount
    reflectOpts.x = car.x; reflectOpts.y = car.y; reflectOpts.z = car.z; reflectOpts.dt = realDt
    look.reflect(reflectOpts)
    // Rolling cost of each part of a frame in milliseconds, for the self-test.
    const t4 = performance.now(), mixk = 0.05
    perf.tiles += (t1 - t0 - perf.tiles) * mixk; perf.sim += (t2 - t1 - perf.sim) * mixk; perf.scene += (t3 - t2 - perf.scene) * mixk; perf.draw += (t4 - t3 - perf.draw) * mixk
    if (!loadingHidden) { loadingHidden = true; hud.loading.hidden = true; opened?.() }
    // Memoized Heads-up Display: only write DOM nodes when quantized values actually change.
    dashFeelOpts.turbo = s.turbo ?? 0; dashFeelOpts.electric = isElectricVehicle(build.vehicle); dashFeelOpts.gridLaunch = gridState
    const df = dashFeel.step(dt, car, dashFeelOpts)
    const kmh = round((visions?.wall ? visions.wall.v : car.speed) * 3.6)
    setText('speed', hud.speedNum, String(kmh))
    const gear = car.gear < 0 ? 'R' : car.gear > 0 ? car.gear : 'N'
    if (gear !== shownGear) { shownGear = gear; setText('gearUnit', hud.speedUnit, 'km/h  ·  ' + gear) }
    setCls('gearCls', hud.speedUnit, df.gearPop > 0.05 ? (df.shiftDir < 0 ? 'pop down' : 'pop') : '')
    const dashBase = (car.surge ?? 0) > 0 ? 'surging' : car.fire ? 'boosting' : ''
    setCls('dashCls', hud.dash, (dashBase + (df.milestonePulse > 0.05 ? ' milestone' : '')).trim())
    const rpmFrac = clamp(gridState?.onGrid ? gridState.rpm : (car.rpm ?? 0), 0, 1)
    setScaleX('shiftBar', hud.shiftBar, rpmFrac)
    setHidden('shiftZoneHidden', hud.shiftZone, !gridState?.onGrid)
    const shiftBase = df.shiftStage === 'launch-green' ? 'launch in-zone' : df.shiftStage === 'launch' ? 'launch' : df.shiftStage === 'redline' ? 'redline' : df.shiftStage === 'sweet' ? 'sweet' : df.shiftStage === 'mid' ? 'mid' : ''
    setCls('shiftCls', hud.shift, (shiftBase + (df.shiftFlash > 0.08 ? ' flash' : '')).trim())
    setHidden('powerHidden', hud.power, !df.powerBar.visible)
    if (df.powerBar.visible) {
      setText('powerLbl', hud.powerLbl, df.powerBar.label)
      setScaleX('powerBar', hud.powerBar, df.powerBar.frac)
      setCls('powerCls', hud.power, df.powerBar.mode + (df.powerBar.hot ? ' hot' : ''))
    }
    setCls('toysBtnCls', hud.toysBtn, ((toyWheel.open ? 'open ' : '') + (carLights.state.hazardsOn || soloDance !== 'none' ? 'active' : '')).trim())
    if (toyWheel.open && (tick & 7) === 0) syncToysUi()
    const showLights = !!gridState?.visible
    setHidden('lightsHidden', hud.lights, !showLights)
    if (showLights) {
      const go = !gridState.onGrid
      setCls('lightsCls', hud.lights, go ? 'go' : 'count')
      setCls('bulb1Cls', hud.bulb1, go ? 'green' : gridState.count <= 3 ? 'red' : '')
      setCls('bulb2Cls', hud.bulb2, go ? 'green' : gridState.count <= 2 ? 'red' : '')
      setCls('bulb3Cls', hud.bulb3, go ? 'green' : gridState.count <= 1 ? 'red' : '')
      setText('lightsWord', hud.lightsWord, go ? 'GO!' : String(gridState.count))
      setHidden('lightsHintHidden', hud.lightsHint, go)
    }
    const bp = bustProgress(!bust && chase.heat > 0 ? chase.held : 0)
    setHidden('bustHidden', hud.bustBox, !bp.active)
    if (bp.active) {
      setScaleX('bustBar', hud.bustBar, bp.frac)
      setCls('bustCls', hud.bustBox, bp.urgent ? 'urgent' : '')
      setText('bustLabel', hud.bustLabel, bp.urgent ? 'ALMOST BUSTED — GAS IT!' : 'BUSTING…')
    }
    // The plate flipper: once round to the edge with the old number, and back with the new one.
    if (flipping > 0) {
      flipping += realDt
      const p = min(1, flipping / 0.7), old = flipFrom
      if (old && p < 0.5) mesh.userData.plate?.(old.text, old.prov, cos(p * PI))
      else plateUp(p < 1 ? abs(cos(p * PI)) : 1)
      if (p >= 1) { flipping = 0; flipFrom = null }
    }
    if (tacPulseAge > 0) {
      tacPulseAge += realDt
      const maxAge = tacPulseKind === 'emp' ? 0.9 : 1.1
      if (tacPulseAge >= maxAge) {
        tacPulseAge = 0
        tacRing.material.opacity = 0
      } else {
        const p = tacPulseAge / maxAge
        const rad = tacPulseKind === 'emp' ? 2 + p * 34 : 3 + p * 8 + sin(clock * 6) * 0.4
        tacRing.scale.set(rad, rad, 1)
        tacRing.material.color.setHex(tacPulseKind === 'emp' ? 0x3ba4ff : tacPulseKind === 'smoke' ? 0xcfd6e0 : 0x45ffd0)
        tacRing.material.opacity = (1 - p) * (tacPulseKind === 'emp' ? 0.85 : 0.45)
      }
    } else if ((chase.jammed ?? 0) > 0) {
      const pulse = 0.5 + 0.5 * sin(clock * 8)
      const rad = 3.2 + pulse * 1.4
      tacRing.scale.set(rad, rad, 1)
      tacRing.material.color.setHex(0x45ffd0)
      tacRing.material.opacity = 0.14 + pulse * 0.22
    } else {
      tacRing.material.opacity = 0
    }
    // Smoke Screen 3D billowing plume behind the player car.
    const tacSt = tactical.status()
    if (tacSt.id === 'smoke' && tacSt.state === 'active') {
      smokeSpawnIn -= dt
      if (smokeSpawnIn <= 0) { smokeSpawnIn = 0.08; emitSmokePuff() }
    }
    for (const sp of tacSmoke) {
      if (sp.life <= 0) continue
      sp.age += dt
      if (sp.age >= sp.life) { sp.life = 0; sp.m.visible = false; continue }
      const p = sp.age / sp.life
      sp.m.position.x += sp.vx * dt
      sp.m.position.y += sp.vy * dt
      sp.m.position.z += sp.vz * dt
      sp.m.scale.setScalar(0.9 + p * 3.8)
      sp.m.material.opacity = (1 - p) * 0.48
    }
    // Rear-tyre drift smoke puffs when sliding hard or spinning/burning out.
    if ((hardDrift || stuntSmokeBoost > 0.2) && dt > 0) {
      driftSmokeIn -= dt
      if (driftSmokeIn <= 0) {
        driftSmokeIn = stuntSmokeBoost > 0.5 ? (low ? 0.055 : 0.03) : (low ? 0.08 : 0.045)
        emitDriftSmoke(-1)
        emitDriftSmoke(1)
      }
    }
    for (const dp of driftSmoke) {
      if (dp.life <= 0) continue
      dp.age += dt
      if (dp.age >= dp.life) { dp.life = 0; dp.m.visible = false; continue }
      const p = dp.age / dp.life
      dp.m.position.x += dp.vx * dt
      dp.m.position.y += dp.vy * dt
      dp.m.position.z += dp.vz * dt
      dp.m.scale.setScalar(dp.base + p * 1.45)
      dp.m.material.opacity = (1 - p) * (1 - p) * 0.36
    }
    // Exhaust backfire flash bursts.
    for (const bp of backfirePool) {
      if (bp.life <= 0) continue
      bp.age += dt
      if (bp.age >= bp.life) { bp.life = 0; bp.m.visible = false; continue }
      const p = bp.age / bp.life
      bp.m.position.x += bp.vx * dt
      bp.m.position.y += bp.vy * dt
      bp.m.position.z += bp.vz * dt
      bp.m.scale.multiplyScalar(1 - dt * 2.5)
      bp.m.material.opacity = (1 - p) * 0.88
    }
    // Escalating Street Multiplier, Cash Drops, Speed Blitz Gates & Jackpot Callouts (streetFun.js).
    const holdFun = racing() || !!mission || !!bust
    if (!holdFun && streetMult.tick(dt)?.type === 'mult-lost') hudMemo.multTxt = null
    cashDropOpts.hold = holdFun
    for (const ev of cashDrops.frame(dt, car, cashDropOpts)) {
      if (ev.type === 'drop-hit') {
        const m = streetMult.hit('drop', ev.total)
        const reward = m.scaledCash
        pay(reward, ev.isStreak ? `Stash drop ×${ev.streak} hot streak` : 'Stash drop')
        car.tank = 1
        car.damage = max(0, car.damage - 0.25)
        wear.repair(0.25)
        bump(4)
        hustleOnly('thread')
        playToneFX(ev.isStreak ? 'streak' : 'drop')
        if (ev.isStreak) {
          tactical.reduceCooldown(6)
          showCallout(`HOT STREAK ×${ev.streak}`, `+${money(reward)} · ×${m.mult} · full boost`, 'gold', 2.5)
          punch(0.42, 0.07)
        } else showCallout('STASH DROP', `+${money(reward)} · ×${m.mult}`, 'mint', 2.0)
        say(ev.isStreak ? `HOT STREAK ×${ev.streak}! +${money(reward)} · full boost & patch` : `Stash drop! +${money(reward)} · full boost & patch`, 4)
      }
    }
    if (cashDrops.active) {
      const cd = cashDrops.active
      dropGroup.visible = true
      dropGroup.position.set(cd.x, cd.y, cd.z)
      dropRing.rotation.z = clock * 2.1
      dropRing.scale.setScalar(0.95 + 0.16 * sin(clock * 5))
      dropBeam.material.opacity = 0.18 + 0.1 * sin(clock * 4)
    } else dropGroup.visible = false
    speedBlitzOpts.hold = holdFun; speedBlitzOpts.mult = streetMult.mult
    for (const ev of speedBlitz.frame(dt, car, speedBlitzOpts)) {
      if (ev.type === 'blitz-spawn') say(`Speed gate ahead · ${ev.gate.targetKmh} km/h for ${money(ev.gate.cash)}`, 3.2)
      else if (ev.type === 'blitz-clear') {
        streetMult.hit('blitz', 0)
        tactical.reduceCooldown(5)
        car.tank = min(worse.cap, car.tank + 0.45)
        pay(ev.total, ev.label)
        playToneFX('streak')
        showCallout(ev.label, `${ev.speedKmh} km/h · +${money(ev.total)} · ×${ev.mult} · -5s tech`, 'blue', 2.4)
        punch(0.44, 0.07)
        say(`${ev.label}! ${ev.speedKmh}/${ev.targetKmh} km/h · +${money(ev.total)}`, 4)
      } else if (ev.type === 'blitz-slow') {
        showCallout('TOO SLOW', `${ev.speedKmh} / ${ev.targetKmh} km/h`, 'purple', 1.6)
      }
    }
    if (speedBlitz.active) {
      const bg = speedBlitz.active
      blitzGroup.visible = true
      blitzGroup.position.set(bg.x, bg.y, bg.z)
      blitzGroup.rotation.y = -bg.h
      const pulse = 0.65 + 0.35 * sin(clock * 7)
      blitzPylonMat.opacity = 0.58 + 0.28 * pulse
      blitzBarMat.opacity = 0.68 + 0.24 * pulse
      blitzStripMat.opacity = 0.28 + 0.2 * pulse
    } else blitzGroup.visible = false
    jackpotOpts.hold = holdFun
    for (const jp of jackpots.frame(dt, car, jackpotOpts)) {
      const m = streetMult.hit(jp.kind, jp.cash)
      pay(m.scaledCash, jp.label)
      playToneFX('drop')
      showCallout(jp.label, `+${money(m.scaledCash)} · ×${m.mult}`, jp.kind === 'air' ? 'blue' : 'gold', 2.0)
      punch(0.24, 0)
    }
    cards.frame()
    setScaleX('tank', hud.tank, car.tank)
    setCls('tankCls', hud.tank, nitroCharging ? 'charging' : '')
    setScaleX('body', hud.body, 1 - car.damage)
    setCls('bodyCls', hud.body, car.damage > 0.65 ? 'bad' : '')
    // Once a part goes, its name stands where Body stood (carDamage.js worst).
    if ((tick & 15) === 0) {
      const bad = wear.worst(), says = !!bad && bad.level >= 0.5
      setText('bodyWord', hud.bodyWord, says ? bad.label : 'Body')
      setCls('bodyWordCls', hud.bodyWord, says ? 'says' : '')
    }
    setScaleX('slow', hud.slow, slowmo.state.meter)
    setCls('slowCls', hud.slow, slowmo.state.on ? 'on' : slowmo.state.meter >= 0.2 ? 'ready' : '')
    if ((tick & 3) === 0) renderDefenseHud()
    if (!hudMemo.clock || (tick & 7) === 0) {
      setText('clock', hud.clock, (mission ? '' : calendar.label.slice(0, 3) + ' ') + clockOf(hours) + '  ·  ' + (weather?.label || (weather?.kind ?? 'clear')))
      // What is in the wallet, counting up or down to it, and what came in and went out since the garage.
      const has = cash(), gap = has - cashShown
      cashShown = abs(gap) < 1 ? has : cashShown + gap * 0.3
      setText('cash', hud.cashNow, money(cashShown))
      setText('cashRun', hud.cashRun, (runIn ? '+' + money(runIn) : '') + (runOut ? '  −' + money(runOut) : ''))
      setCls('cashCls', hud.cash, abs(gap) < 1 ? '' : gap > 0 ? 'up' : 'down')
      setHidden('hotHidden', hud.hot, !book.hot)
      if (book.hot) setText('hot', hud.hot, 'Hot ' + money(book.hot))
      // Escalating Street Multiplier badge.
      const ms = streetMult.status()
      setHidden('multHidden', hud.mult, !ms.active)
      if (ms.active) {
        setText('multTxt', hud.mult, `STREET ×${ms.mult}  ·  ${Math.ceil(ms.secondsLeft)}s`)
        setCls('multCls', hud.mult, ms.mult >= 3 ? 'max' : ms.mult >= 2 ? 'hot' : '')
      }
      // Up to eight stars: offences give the first five, time on the run the rest.
      const level = clamp(Math.ceil(chase.heat), 0, 8)
      const jammedNow = (chase.jammed ?? 0) > 0
      setCls('heatCls', hud.heat, jammedNow ? 'on jammed' : level ? (level > 5 ? 'on high' : 'on') : '')
      // The next star fills as time in sight builds the pursuit's meter (roam.js chase.meter); not while
      // the stars are fading after the car was lost.
      const meter = !jammedNow && level >= 1 && level < 8 && level === floor(chase.heat) ? clamp(chase.meter ?? 0, 0, 1) : 0
      const mPct = round(meter * 100)
      const heatKey = jammedNow ? `j${level}` : meter > 0.02 ? `m${level}:${mPct}` : `s${level}`
      if (heatKey !== hudMemo.heatKey) {
        hudMemo.heatKey = heatKey
        if (jammedNow) hud.heat.textContent = '★'.repeat(level) + '☆'.repeat(max(0, 8 - level)) + ' JAM'
        else if (meter > 0.02) {
          const next = el('span', 'next', '★')
          next.style.setProperty('--m', mPct + '%')
          hud.heat.replaceChildren('★'.repeat(level), next, '☆'.repeat(7 - level))
        } else hud.heat.textContent = '★'.repeat(level) + '☆'.repeat(max(0, 8 - level))
      }
      setText('fame', hud.fame, fame.level ? fame.title : '')
      setText('bounty', hud.bounty, takedowns.state.held ? 'Bounty ' + money(round(takedowns.state.held)) : '')
      // Whose ground the car is on, and whether their people are after it.
      const turf = netSquad ? NET[netSquad.network] : netAt ? NET[netAt.network] : null
      setText('turf', hud.turf, turf ? (netSquad ? turf.name + ' are after you' : turf.name + ' ground') : '')
      if (turf && hudMemo.turfCol !== turf.colour) { hudMemo.turfCol = turf.colour; hud.turf.style.color = turf.colour }
      const isHostile = !!(netSquad || netAt?.hostile)
      if (hudMemo.turfHostile !== isHostile) { hudMemo.turfHostile = isHostile; hud.turf.classList.toggle('hostile', isHostile) }
      // A strip run in progress takes the goal panel, when no job has it.
      const run = !job && zones.state.active
      if (run) {
        if (run.stars > lastStripStars) {
          lastStripStars = run.stars
          playToneFX(run.stars >= 3 ? 'streak' : 'drop', 0.7)
          punch(0.12, 0)
        }
        const unit = run.kind === 'drift' ? ' pts' : ' km/h'
        setHidden('goalHidden', hud.goal, false)
        setText('goalTitle', hud.goalTitle, STRIP[run.kind] + '  ·  ' + stripName(run.name))
        setText('goalText', hud.goalText, round(run.score) + unit)
        setText('goalMeta', hud.goalMeta, '★'.repeat(run.stars) + '☆'.repeat(3 - run.stars) + (run.stars < 3 ? '  ·  next ' + run.par[run.stars] + unit : '') + '  ·  ' + round(run.progress * 100) + ' %')
        stripShown = true
      } else if (!job && will.active) {
        const w = will.active, have = w.goal === 1 && !w.unit ? '' : w.unit === 's' ? min(w.goal, w.have).toFixed(1) + ' / ' + w.goal + ' s' : floor(min(w.goal, w.have)) + ' / ' + w.goal + ' ' + w.unit
        setHidden('goalHidden', hud.goal, false)
        setText('goalTitle', hud.goalTitle, 'Dare  ·  ' + LEVELS[w.level] + (w.stake ? '  ·  ' + money(w.stake) : ''))
        setText('goalText', hud.goalText, have || (w.place ? w.name + '  ·  ' + ((w.metresLeft ?? w.metres) / 1000).toFixed(1) + ' km' : w.name))
        setText('goalMeta', hud.goalMeta, (have ? w.name + '  ·  ' : '') + clockOfSeconds(w.left) + ' left')
        setHidden('goalBarHidden', hud.goalBar, false)
        setScaleX('goalBarFill', hud.goalBarFill, clamp(w.place ? 1 - (w.metresLeft ?? w.metres) / w.metres : w.have / w.goal, 0, 1))
        stripShown = true
      } else if (stripShown) { stripShown = false; if (!job) setHidden('goalHidden', hud.goal, true) }
      // The hustle: the open combo's points and multiplier, its newest trick, and the time left to chain.
      const hs = hustle.state, showHustle = hs.live || clock < hustleCaptionUntil
      setHidden('hustleHidden', hud.hustle, !showHustle)
      if (showHustle) {
        const hTier = hs.live ? (hs.mult >= 8 ? 'max' : hs.mult >= 6 ? 't6' : hs.mult >= 4 ? 't4' : hs.mult >= 2 ? 't2' : '') + (hs.left < 0.25 ? ' low' : '') : ''
        setCls('hustleCls', hud.hustle, hTier.trim())
        setText('hustleScore', hud.hustleScore, hs.live ? round(hs.score + (hs.pending ?? 0)).toLocaleString('en-ZA') + '  ×' + hs.mult : '')
        setText('hustleLine', hud.hustleLine, clock < hustleCaptionUntil ? hustleCaption : HUSTLING[hs.doing] ?? hs.title ?? '')
        setScaleX('hustleBar', hud.hustleBar, hs.live ? clamp(hs.left, 0, 1) : 0)
      }
      // Free-roam Speed Blitz / Cash Drop floating directional pointer (yields to any active job, GPS, strip, dare, or bust).
      const ft = pickFunTarget(car, {
        blitz: speedBlitz.active,
        drop: cashDrops.active,
        busy: !!job || !!mission || !!bust || !!gpsDest || !!zones.state.active || !!will.active,
      })
      lastFunTarget = ft
      setHidden('funNavHidden', hud.funNav, !ft)
      if (ft) {
        setCls('funNavCls', hud.funNav, ft.kind)
        setText('funLabel', hud.funLabel, ft.label)
        setText('funDist', hud.funDist, ft.distText)
        const deg = round((ft.angle * 180) / PI)
        if (hudMemo.funAng !== deg) { hudMemo.funAng = deg; hud.funArrow.style.transform = `rotate(${deg}deg)` }
      }
      // The docket (wanted.js): its rank, a pip per level and the bar to the next one. Shown once there is one.
      setHidden('docketHidden', hud.docket, !docket.points)
      if (docket.points) {
        setText('docketTitle', hud.docketTitle, 'Docket: ' + docket.title)
        setText('docketPips', hud.docketPips, '◆'.repeat(docket.level) + '◇'.repeat(5 - docket.level))
        setScaleX('docketBar', hud.docketBar, docket.level >= 5 ? 1 : docket.bar)
      }
    }
    offerLine(dt)
    toasts.frame()
    prompts.frame(dt, !!bust || !!wreck || !!free.active)
    askCard.frame()
    if (flash > 0.01) { flash *= 0.9; hud.flash.style.opacity = flash } else if (flash) { flash = 0; hud.flash.style.opacity = 0 }
    if ((tick === 1 || low || (tick & 3) === 0) && !mapOpen) drawMap()
    soundFrame()
    music?.(sound() && musicEnabled() && !stage.chasing, clamp(car.speed / 45 + (chase.heat ? 0.4 : 0), 0, 1))
  }
  function leave(failed = false) {
    if (!running) return
    // Away from the police by the garage door: they remember (court.js).
    if (!failed && !mission) features.get('court')?.left?.()
    flushSaves()
    window.removeEventListener('pagehide', flushOnHide)
    document.removeEventListener('visibilitychange', flushOnHide)
    running = false
    closeToyWheel()
    toyWheel.reset()
    actionCue.clear()
    dashFeel.reset()
    gogga?.close?.()
    cancelAnimationFrame(frameId)
    clearTimeout(resultTimer)
    for (const id of pendingTimers) clearTimeout(id)
    pendingTimers.clear()
    vip.clear()
    window.removeEventListener('keydown', onKey)
    online?.off?.(onMeshWorld)
    online?.onPillClick?.(null)
    filteredOnline?.off?.(onDynamicWorldEvent)
    worldEventSubs.clear()
    if (job?.load) nightOut?.inv?.remove(job.load.item, job.load.n)
    visions?.dispose()
    nightOut?.dispose()
    netplay?.dispose()
    worldEvents?.dispose()
    window.removeEventListener('keyup', onKey)
    window.removeEventListener('pointermove', onPointer)
    cutting?.skip?.()
    window.removeEventListener('pointerdown', onPointer)
    window.removeEventListener('contextmenu', onContext)
    cases.dispose()
    guns.dispose()
    window.removeEventListener('blur', onBlur)
    window.removeEventListener('resize', onSize)
    document.removeEventListener('visibilitychange', onHide)
    document.removeEventListener('fullscreenchange', onFull)
    window.removeEventListener('keydown', onInput, true)
    window.removeEventListener('pointerdown', onInput, true)
    stage.dispose()
    if (voice) { voice.dispose(); voice = null }
    music?.track?.(0)
    unrest?.dispose()
    cull.dispose()
    oddballs.dispose()
    crimes.dispose(); streetTalk.clear()
    moments.dispose()
    walkers.dispose()
    trade.dispose()
    sparks.dispose()
    blood.dispose()
    stopArt.dispose()
    weather?.dispose()
    for (const v of views.values()) cityView.remove(v)
    cityView.dispose()
    shadow.material.map.dispose()
    shadow.material.dispose()
    shadow.geometry.dispose()
    shafts.dispose()
    beam.map?.dispose()
    tailGlow.geometry.dispose(); tailGlow.material.map.dispose(); tailGlow.material.dispose()
    for (const gp of [underGlow, sideGlowL, sideGlowR, frontGlow, rearGlow, tacRing, dropBeam, dropRing]) { gp.geometry.dispose(); gp.material.dispose() }
    for (const res of [blitzPylonGeo, blitzBarGeo, blitzStripGeo, blitzPylonMat, blitzBarMat, blitzStripMat]) res.dispose()
    for (const sp of tacSmoke) { scene.remove(sp.m); sp.m.material.dispose() }
    for (const dp of driftSmoke) { scene.remove(dp.m); dp.m.material.dispose() }
    for (const bp of backfirePool) { scene.remove(bp.m); bp.m.material.dispose() }
    smokeGeo.dispose()
    backfireGeo.dispose()
    smokeFx.dispose()
    skidmarks.dispose()
    searchlight?.dispose?.()
    lampPoolTex.dispose()
    scene.remove(dropGroup, blitzGroup)
    glowTex.dispose()
    mesh.userData.dispose?.()
    clearStrip()
    targetMesh.mesh?.userData.dispose?.()
    for (const m of racerMeshes.values()) m.userData.dispose?.()
    for (const um of unitMeshes.values()) um.userData.dispose?.()
    for (const m of wreckMeshes.values()) { scene.remove(m); m.userData.dispose?.() }
    for (const v of vipViews) if (v?.mesh) { scene.remove(v.mesh); v.mesh.userData.dispose?.() }
    vipViews.length = 0
    if (trapView) { scene.remove(trapView.car, trapView.officer); trapView.car.userData.dispose?.(); trapView.officer.userData.dispose?.(); trapView = null }
    if (jackView) { scene.remove(jackView.car, ...jackView.men); jackView.car.userData.dispose?.(); for (const m of jackView.men) m.userData.dispose?.(); jackView = null }
    for (const v of cornerViews.values()) { scene.remove(v); v.userData.dispose?.() }
    cornerViews.clear()
    for (const m of roamerMeshes.values()) { scene.remove(m); m.userData.dispose?.() }
    roamerMeshes.clear()
    for (const p of [...pools, glow]) { p.mesh.geometry.dispose(); scene.remove(p.mesh) }
    for (const f of fleet) f.geometry.dispose()
    propMat.dispose(); paintMat.dispose(); glowMat.dispose()
    flora.dispose(); imagery.dispose(); neon.dispose(); extras.dispose(); highway.dispose(); landmarks.dispose(); tollgates.dispose(); traders.dispose(); crossers.dispose(); barriers.dispose(); homes.dispose(); greens.dispose(); farland.dispose(); islands.dispose(); transit.dispose(); laneArrows.dispose(); trains.dispose(); aero.dispose(); speech?.cancel(); look.dispose(); finish.glow = 1; clipRun++; clip?.stop().then(saveClip); drops.dispose(); ads.dispose(); adSites.dispose(); adGone = true; stopAds(); marks.dispose(); photo?.close?.(); chopper?.userData.dispose?.(); heaps.dispose()
    scene.remove(rubble); rubble.dispose(); rubbleMat.dispose()
    for (const c of clouds) { c.points.geometry.dispose(); c.points.material.dispose() }
    dustMap.dispose()
    features.run('dispose')
    actors.clear()
    wallet.onmove = null
    commuters.dispose()
    parkedNear.dispose()
    for (const m of marshals) { m.group.userData.dispose(); m.unit?.userData.dispose?.() }
    junctionArt.dispose()
    signalOutage(null)
    renderer.dispose()
    renderer.forceContextLoss()
    root.remove()
    delete window.__roam
    if (!failed) exit({ completed, earned, fined, seconds: clock, ...(caught ?? {}) })
  }

  // ---- features ---------------------------------------------------------------------------------
  // Cars that are somebody (actors.js): a rival at the robots, a tow truck, a partner in the next lane.
  const actors = createActors({
    car, scene, city, traffic, bodies, stock, low, buildCar, makeCar, drive, fair, tilt, rub, props, roadHurts, dentsTo, backing, bump,
    spec: (b) => street(spec(b)), built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, oneway: (e) => !!(e.flags & F.oneway),
    surfaceY: (x, z) => city.surface(x, z, ground(x, z) + 1).y, planLeg: (from, to) => planLeg(from, to, readStreets),
    now: () => clock, grip: () => env.grip ?? 1,
  })
  const askCard = createPromptCard($('ask'), prompts, { el, button })
  let cashShown = cash()
  // Nothing is going on that something new would talk over.
  const quietNow = () => running && !paused && !features.get('court')?.court.booked && !travelling && !job && !mission && !dueling() && !bust && !ask && !wreck && !cutting && !farewell && !photo && !netSquad && !vip.on && chase.heat <= 0
    && !will.active && !will.call && !free.active && !prompts.asking && !zones.state.active && !rage.hunting && !guns.job && !visions?.held && traps.state === 'none' && jack.state === 'none'
  const spotlight = createSpotlight({ now: () => clock, quiet: quietNow })
  // The goal panel for something that is not a job: { title, text, meta, left, progress, pay }, or null to put it away.
  function goal(g) {
    if (job) return
    setHidden('goalHidden', hud.goal, !g)
    if (!g) return
    setText('goalTitle', hud.goalTitle, g.title ?? '')
    setText('goalText', hud.goalText, g.text ?? '')
    setText('goalMeta', hud.goalMeta, g.meta ?? '')
    goalCard({ pay: g.pay ?? '', left: g.left ?? null, progress: g.progress })
  }
  // To somewhere across town on the trailer: the same strip as fast travel. Resolves true when it got there.
  async function trailer(name, x, z, degrees) {
    if (travelling || !running || staying()) return false
    travelling = true
    const prev = { x: car.x, z: car.z }
    panel('Travelling to ' + name, [travelStrip()])
    const there = await arrive(x, z, degrees)
    if (!there) await arrive(prev.x, prev.z)
    travelling = false
    if (!running) return false
    closePanel()
    if (!there) say('No street there. Back where you were', 4)
    return there
  }
  // What a feature may use (features.js). Things that stay are here as they are; what changes is a getter, so a
  // feature always reads what is true now. Prefer these to reaching into the page.
  const host = {
    // the page
    root, canvas, renderer, scene, camera, low, el, $, button, tags, chip, panel, closePanel, pauseMenu, jobBoard, bigMap, holdWorld, hud, setText, setCls, setHidden, setScaleX, playScene: crewScene,
    // saying things: say(text, seconds, { level, key }), sayNow, cards.honour and showCallout, a question (prompts.ask), a sound (cue)
    say, sayNow, toasts, cards, showCallout, prompts, cue, stage, playToneFX, thump, bump, burst, punch, backfire: triggerBackfire, satnav, schedule, taal, audio, sound, music,
    money, clockText, clockOf, ordinal, goal, goalCard, result,
    // money: pay and charge name the line of the book they go on
    wallet, pay, charge, book, repairCut: () => tuned('repair', empire.perks().repairDiscount), mendBy: () => tuned('mend', 0.35), fixCost: () => round(120 * (1 - tuned('repair', empire.perks().repairDiscount))), fine: (n, label) => { let paid = 0; try { paid = fine(n, label) || 0 } catch {} ; fined += paid; return paid },
    // the ledgers
    storage: storage ?? undefined, deeds, calendar, passTime, features, spotlight, random, controls, persistControls, settings,
    // the city
    manifest, overview, proj, city, terrain, ground, traffic, nodes: city.nodes, readStreets, readTile, suburbAt, litAt, blockAt, mains, tradingAt, place, routable, planLeg: (from, to) => planLeg(from, to, readStreets), guidance, spoken, F, TILE,
    weather, nextWeather, syncGrid, unrest, extras, barriers, landmarks, tollgates, tolls, trade, traders, trains, walkers, moments, crimes, oddballs, bother, streetTalk, mic, sparks, blood,
    // cars
    car, env, actors, buildCar, bodies, FLEET, stock, factory, spec, street, makeCar, drive, fair, rub, props, roadHurts, tilt, dentsTo, backing, wear, crashed, glassOf, rebuildPlayerCar, lend, changeCar, takeCar, cars: () => garage?.cars() ?? [], ownCars, fitCar, plateUp, knack, shop, openCustomizer, renderCustomizer, get borrowed() { return !!own }, trial, leave,
    // the law and the street
    payFines, contacts: BENT, plate: () => formatPlate(controls.plateProv, controls.plateText, build.vehicle),
    KSS, chase, hunters, ragers, rage, slips, raiseChase, offence, seenDoing, noted, filed, pulledOver, fame, crime, docket, bent, licence, cams, cases, guns, hotspots, hotspotRows: shopsDoc?.police ?? [], jack, robots, traps, hide, vip, nets, NET, netNews, empire, guild, mod,
    escort, tools, hustle, hustleOnly, will, free, zones, boards, takedowns, streetMult, cashDrops, speedBlitz, jackpots, tactical, slowmo, border,
    stuntDrive, shuntCombat, carLights, breakerSpec, hustlePush,
    toyWheel, toggleToyWheel, closeToyWheel, gpsToNearestFun,
    triggerBrights, tapHazards, toggleHazards, triggerFlamePurge, triggerShunt, carLightsState,
    setCarDirty, triggerSoloDance,
    get spinning() { return lastStuntSpin },
    // jobs: startDef(def) as the board does, begin(def, extra) with run(dt, job) for one that runs itself, end(won, why)
    JOBS, startJob, startDef, begin, end, routeToStop, fleeAim, freewayRace, freewayRoutes, purseOf, layRace, finishRace() { if (job?.racers) { raceFinish(); end(true) } }, raceLevel, arrive, putBack, trailer, setGps, clearGps() { gpsDest = null; if (!job) { beacon.visible = false; $('route').hidden = true } }, beacon,
    quiet: quietNow, racing, racefield, boxes, stripGate, clearUnrestStops, get robot() { return robotNow },
    get job() { return job }, get mission() { return mission }, get build() { return build }, get spec_() { return s }, parkedBy, get body() { return body }, get mesh() { return mesh },
    get now() { return clock }, get hour() { return hours }, get day() { return calendar.day }, get played() { return played }, get night() { return weather?.night ?? 0 }, get wet() { return weather?.wetness ?? 0 }, get skyHeld() { return weatherTimer }, // seconds a weather chosen by hand still has
    get tick() { return tick }, get hand() { return handNow }, get busLane() { return inBusLane },
    get blackout() { return blackout }, get grid() { return gridNow }, get bust() { return bust }, get zone() { return zone }, get ask() { return ask }, get wreck() { return wreck }, get chaseWrecked() { return chaseWrecked },
    get paused() { return paused }, get travelling() { return travelling }, get running() { return running }, get cutting() { return cutting }, get netAt() { return netAt }, get netSquad() { return netSquad },
    get nightOut() { return nightOut }, get netplay() { return netplay }, get visions() { return visions }, get online() { return filteredOnline }, onWorldEvent, emitWorldEvent, get peak() { return max(peak, hotPeak) }, get cam() { return cam }, get keys() { return keys }, get gps() { return gpsDest },
    get radio() { return sound() && musicEnabled() }, // whether the car radio plays
    stays: heldNow, staying, setDark, patrolNear, plates, owe, get worse() { return worse }, get earned() { return earned }, get board() { return $('panel').dataset.board ?? '' }, set board(id) { $('panel').dataset.board = id },
  }
  for (const [id, make] of FEATURES) features.add(id, () => make(host))

  // ---- start ------------------------------------------------------------------------------------
  onSize()
  const def = mission ? MISSIONS[mission] : null
  const start = def?.start ?? [-26.20328, 28.0393989] // Simmonds Street, Johannesburg
  // From the last stop made, if the story asked for that (missionbeats.js), else from the start.
  const from = def ? takeUp(mission, def.limit, def.stops?.length ?? 0) : null
  const [sx, sz] = from ? [from.x, from.z] : proj.world(start[0], start[1])
  weather?.setTime(hours)
  weather?.set(def?.weather ?? (mission === 'lose-tail' ? 'rain' : 'clear'), true)
  try {
    // The mission's third start coordinate is the heading in degrees; without one the street picks it.
    // The mapped walls come from one file: let it arrive (or give up after 4 s) before the first
    // tiles are enclosed, so their walls are filed with them.
    await Promise.race([barriers.ready?.catch?.(() => null), new Promise((r) => setTimeout(r, 4000))])
    if (!await arrive(sx, sz, from ? (from.h * 180) / PI : start[2])) throw Error('Could not load the starting streets. Check public/map/tiles.pack.')
  } catch (error) {
    leave(true)
    throw error
  }
  // The graphics driver builds the shaders for the first picture and keeps them for the next start.
  await progress?.('Drawing the city. The first time takes longest', 0.98)
  // The menu theme plays until the streets are there.
  music?.track?.(def?.music ?? (mission === 'lose-tail' ? 2 : 1))
  travelling = false
  worldReady = true
  if (pendingWorldStart && !def) {
    const startPose = pendingWorldStart
    pendingWorldStart = null
    moveToWorldStart(startPose)
  }
  const first = city.nearestRoad(car.x, car.z, 60)
  if (first && start[2] === undefined) car.h = first.h
  else if (first) {
    // Keep the mission's heading, squared up with the street: its direction or the reverse,
    // whichever is nearer, unless the street runs well across the heading.
    const off = (a) => abs(atan2(sin(a - car.h), cos(a - car.h))), h = off(first.h) <= off(first.h + PI) ? first.h : first.h + PI
    if (off(h) < PI / 4) car.h = h
  }
  if (!def && first && (first.e.flags & F.oneway)) {
    // Enter in a lane. Seed ordinary, moving traffic in the otherwise empty
    // spawn radius, then let the normal AI take it through the crossing.
    const n = city.nodes.get(first.e.b)
    if (n?.signal && layout(n).demo) {
      const lane = traffic.offset(first.e,1)
      car.x -= cos(car.h)*lane
      car.z -= sin(car.h)*lane
      car.y = city.surface(car.x, car.z, Number.isFinite(car.y) ? car.y + 1 : ground(car.x, car.z)).y
      function queue(a,metres,kind,lane,speed) {
        if (!a || a.e.len < metres+1) return
        const i=traffic.n++, dir=a.e.b===n.key?1:-1
        traffic.place(i,a.e,dir,dir>0?a.e.len-metres:metres)
        traffic.kind[i]=kind
        traffic.tint[i]=i*3%12
        traffic.pace[i]=.94
        traffic.lane[i]=lane
        traffic.off[i]=traffic.offset(a.e,lane)
        traffic.v[i]=speed
        traffic.pose(i)
      }
      const [main,left,right] = layout(n).inlets
      queue(main,main.line+3.2,1,1,0)
      queue(main,main.line+5.3,2,0,0)
      queue(left,15,3,0,7)
      queue(right,23,0,0,7.6)
      queue(left,42,1,0,9)
    }
  }
  if (def) {
    begin({ ...def, story: true, step: from?.step ?? 0, time: from?.time ?? 0, text: def.brief, stops: def.stops?.map(([name, lat, lon]) => [name, ...proj.world(lat, lon)]) })
    say(from ? 'From ' + from.name : def.brief, from ? 4 : 7)
  } else if (race) {
    // Solo from the menu: the chosen course in the open world. The player stays in free roam after it.
    const course = sprints.find((c) => c.id === race.id) ?? sprints[race.track ?? 0]
    if (course) schedule(() => beforeRace(course, { city: true, heat: !!race.heat }), 600)
  } else say('Jozi   /   Simmonds Street    •    Esc for menu', 3)
  // Scripted checks and the desktop self-test drive the world through this handle.
  window.__roam = {
    crimes, bother, streetTalk, mic, roamers,
    // What the radio's talk between songs knows about the drive (banter.js segment).
    get radioState() { return { car: FLEET[build.vehicle]?.name ?? 'car', road: $('name')?.textContent || '', place: $('suburb')?.textContent || '', kmh: car.speed * 3.6, stars: floor(chase.heat), dark: blackout, rain: /rain|storm/.test(weather?.kind ?? ''), night: (weather?.night ?? 0) > 0.5 } },
    car, city, traffic, chase, hunters, ragers, rage, slips, ministerRace, extras, hustle, get potholes() { return potholes }, get struck() { return struck }, manifest, settings, proj, keys, weather, unrest, terrain, marshals, watch, junctionArt, rubble,
    get job() { return job }, get earned() { return earned }, get fined() { return fined }, get views() { return views.size },
    get falling() { return falling.length }, get detailed() { return detailed?.size ?? 0 }, get nearParked() { return parkedShown.size }, freewayRoutes, freewayRace, get jobRacers() { return job?.racers ?? null }, get race() { return job?.racers ? { place: job.place, step: job.step, gates: job.stops.length, time: job.time, ps: job.ps, len: job.line.len, racers: job.racers.map((r) => ({ name: r.rival.name, crew: r.rival.crew, s: r.s, live: !!r.car, v: r.car?.speed ?? r.v, done: r.done, damage: r.car?.damage ?? 0, idle: r.idle })) } : null }, get signalText() { return signalText },
    landmarks, tollgates, tolls, traders, crossers, oddballs, strike, bringDown, solid, lean, perf, walkers, moments, imagery, scene, neon, cityView, greens, cull, sight, smokeFx, skidmarks,
    paidAds, get adNet() { return adNet }, empire, guild, mod, tactical, openCustomizer, closeCustomizer, triggerGadget, pauseMenu, adSites, transit, laneArrows, trains, aero, farland, islands, get post() { return look.post }, get sunShadows() { return look.sunShadows }, castShadows: look.castShadows, get air() { return look.air }, look, get clip() { return clip }, recordClip, studioShot, renderer, satnav, get gps() { return gpsDest }, setGps(name, x, z) { gpsDest = { name, x, z }; gpsPlan() }, camera, zones, boards, ads, marks, drops, slowmo, takedowns, photoMode, stripBoard, nets, netBoard, tipBoard, get netSquad() { return netSquad }, get netAt() { return netAt }, get shot() { return shot }, get photo() { return photo },
    will, willPanel, free, startFree, get sbu() { return sbu }, cue, docket, bent, traps, hide, robots, vip, answer, giveAtRobot, callContact, get bust() { return bust }, cases, visions, guns, get jobOffer() { return jobOffer }, nightOut, netplay, crewScene, get cutting() { return cutting }, get paused() { return paused },
    hotspots, jack, trade, wear, calls, get zone() { return zone }, get jackView() { return !!jackView },
    endJob: (won = false, why) => end(won, why),
    get street() { return { corners: cornerViews.size, trap: !!trapView, convoy: vipViews.filter(Boolean).length, offer: offerShown, hidden: !!car.hidden } },
    info: () => renderer.info.render, arrive, startJob, nextWeather, leave, say,
    setCamera: (i) => (cam = i), setTime: (h) => { calendar.set(h); hours = calendar.hour; weather?.setTime(h) },
    features, host, calendar, deeds, book, toasts, cards, prompts, actors, passTime,
    toyWheel, dashFeel, actionCue, toggleToyWheel, gpsToNearestFun,
    spawnUnrest: (d = 60) => {
      const r = city.nearestRoad(car.x + sin(car.h) * d, car.z - cos(car.h) * d, 80)
      if (!r || !unrest) return null
      const id = unrest.spawn({ x: r.x, y: r.y, z: r.z, heading: r.h, width: r.e.width, seed: 5 })
      unrestStopIds.add(id)
      traffic.stops.push({ id, x: r.x, y: r.y, z: r.z, radius: r.e.width / 2 + 3 })
      return id
    },
  }
  last = performance.now()
  frameId = requestAnimationFrame(frame)
}
