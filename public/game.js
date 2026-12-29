import { isArrow, navigate } from './menuNav.js'
import {
  paints,
  parts,
  factory,
  vehicles,
  playable,
  drivable,
  valid,
  spec,
  tracks,
  car,
  step,
  clamp,
  patrol,
  pursue,
  pacer,
  later,
  protection,
  garageNames,
  wingNames,
  whole,
  tuning,
} from './model.js'
import { coupe } from './coupe.js'
import { garage, preview, draw, clock } from './art.js'
import { radio, stationCount } from './radio.js'
import { createSoundstage } from './soundstage.js'
import { loadingScreen } from './loading.js'
import { createMapSetup } from './mapsetup.js'
import { createReputation } from './reputation.js'
import { campaign, stages as CHAPTERS } from './story.js'
import { wallet, money, purse } from './career.js'
import { purseOf } from './legacy.js'
import { sprints } from './sprints.js'
import { createUpgrades } from './upgrades.js'
import { segment, STATION } from './banter.js'
import { crime, paths as CREWS, pathNames } from './crime.js'
import { blueside, BLUE, DOOR } from './blueside.js'
import { adult, confirm as confirmAge, LABEL as RATED, CONTAINS } from './rating.js'
import { createRewards, rewardVehicles } from './rewards.js'
import { createTakedowns } from './takedowns.js'
import { createZones } from './zones.js'
import { createRacebook, MEDALS } from './racebook.js'
import { basePurse, HEAT } from './racepay.js'
import { createGhosts } from './ghosts.js'
import { createRaceView, raceTime } from './raceview.js'
import { createRecordroom } from './recordroom.js'
import { createGoals } from './goals.js'
import { createCups } from './cups.js'
import { record as dashRecord } from './dash.js'
import { CONSENT as ADS_CONSENT, CONSENT_KEY as ADS_KEY, NETWORK_ORDER } from './adnetwork.js'
import { createAccounts } from './accounts.js'
import { createSaveWarning } from './savewarn.js'
import { loadControls, saveControls, GLOW_MODES, GLOW_MODE_LABELS, PROVINCES, PROVINCE_CODES, formatPlate, cleanPlate } from './saFeatures.js'
import { GADGETS, gadgetById, createTacticalStore, armourHud } from './tactical.js'
import { SERVICES, serviceOf } from './services.js'
import { letterOf, measure } from './bench.js'
import { createTunes } from './tunes.js'
import { createWear, bill, mend } from './carwear.js'
import { createMastery, PERKS as KNOWING, ring } from './mastery.js'
import { createEmpire } from './empire.js'
import { createCourt } from './court.js'
import { createWorldClock } from './worldclock.js'
import { combine, createLegacy, LEFT } from './legacy.js'
import { figures, graph, hint, shelf, badge, about, PART_ABOUT, PART_LABELS, TUNE_ROWS } from './tuneview.js'
import { createEngineVoice } from './engineAudio.js'
import { createShowroom, UPGRADE_REV_PARTS } from './showroom.js'
import { renderLobbyPanel, formatLobbyPill, cleanRoomCode } from './mpLobby.js'
import { createClassTracker } from './dashfeel.js'

const $ = (id) => document.getElementById(id)
// Escape untrusted/persisted text before interpolating into HTML templates, and strip prototype-polluting keys from JSON.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const BAD_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
function safeJsonParse(raw, fallback = null) {
  if (typeof raw !== 'string' || !raw) return fallback
  try {
    const parsed = JSON.parse(raw, (k, v) => (BAD_JSON_KEYS.has(k) ? undefined : v))
    return parsed ?? fallback
  } catch {
    return fallback
  }
}
// Local profiles on this PC (accounts.js): no passwords, no online accounts — each named
// profile is a separate save namespace in this browser. On a first run this migrates the
// old single-profile save into "Player 1", losslessly. Every save below goes through
// acctStorage, so cash, cars, story and free-roam progress stay with the chosen profile.
// Switching profile (Player button) reloads the page into that profile.
let accountManager, acctStorage
try {
  accountManager = createAccounts(globalThis.localStorage ?? undefined)
} catch {
  accountManager = createAccounts()
}
acctStorage = accountManager.storageFor(accountManager.activeId())
createSaveWarning()
const GARAGE_KEY = 'need-for-kassie:garage:1'
let saved = {}
try {
  const parsedGarage = safeJsonParse(acctStorage.getItem(GARAGE_KEY), {})
  if (parsedGarage && typeof parsedGarage === 'object' && !Array.isArray(parsedGarage)) saved = parsedGarage
} catch {}
// The player's cars by vehicle number; 5 to 8 (the KSS units) are left empty.
const fleet = []
for (const i of drivable) {
  const build = saved.fleet?.[i], base = factory[i]
  // whole() writes out the looks-only parts an older save never stored: a build that lacks one
  // of them is a build with the standard part.
  fleet[i] = valid(build) && build.vehicle === i ? whole(build) : { ...base }
}
// Saves from before cars had prices keep the starter car and the two after it, plus whichever
// car the owner last drove, so a legacy build is never locked away behind its price tag.
if (saved.fleet && saved.v !== 2 && !wallet.earned && !wallet.spent) [1, 2, saved.car].forEach((i) => wallet.grant(i))
// Parts are paid for (upgrades.js): bought once per car, then switched between freely. A save from before
// that keeps, once, everything its owned cars have fitted.
let shop
try { shop = createUpgrades(acctStorage) } catch { shop = createUpgrades() }
let tacticalShop
try { tacticalShop = createTacticalStore(acctStorage) } catch { tacticalShop = createTacticalStore() }
if (saved.paid !== 1) fleet.forEach((build, i) => { if (wallet.owns(i)) shop.adopt(build) })
// Three set-ups and three looks for every car (tunes.js).
let tunes = createTunes(acctStorage)
// What is broken on each (carwear.js), and how well he knows them (mastery.js). Free roam writes to all three, so they are
// read afresh when he comes home.
let wear = createWear(acctStorage), mastery = createMastery(acctStorage)
const reread = () => { tunes = createTunes(acctStorage); wear = createWear(acctStorage); mastery = createMastery(acctStorage); mending = null }
let mending = null // the jobs ticked on the page My car: a Set of ids
function repairCut() {
  let cut = 0
  try { cut = createEmpire(acctStorage).perks().repairDiscount } catch {}
  try { if (createLegacy(acctStorage).has('lifts')) cut = Math.max(cut, combine(cut, LEFT.repair)) } catch {}
  return cut
}
const PRICED = Object.keys(parts).filter((k) => k !== 'vehicle')
// The four reward cars (rewards.js) are won, never bought: no price, a 'Won by' line while locked.
const rewards = createRewards(acctStorage)
let zoneCount = 0, zoneData = null
function rewardState() {
  const state = { progress: Number(acctStorage.getItem('need-for-kassie:career:2')) || 0, zoneCount }
  try { state.reputation = createReputation(acctStorage).level } catch {}
  try { state.takedowns = createTakedowns(acctStorage).state.total } catch {}
  try { state.zones = createZones(null, acctStorage).bests } catch {}
  return state
}
const prize = (i) => rewardVehicles.includes(i)
const owns = (i) => (prize(i) ? rewards.owned(i) : wallet.owns(i))
// Anything won since the garage last looked (world.js checks during a drive as well).
const rewardCheck = () => rewards.check(rewardState())
fetch('map/zones.json')
  .then((r) => r.json())
  .then((d) => { zoneData = d; zoneCount = d?.zones?.length ?? 0; if (rewardCheck().length && mode === 'garage') update() })
  .catch(() => {})
rewardCheck()
// The parts fitted to a build that are not bought yet, with what each costs.
const unpaid = (build) =>
  PRICED.filter((k) => build[k] !== undefined)
    .map((k) => ({ k, level: build[k], price: shop.price(build.vehicle, k, build[k]) }))
    .filter((p) => p.price > 0)
// What a build drives out with: a part not bought yet goes back to the one the car left the factory with.
function paidOnly(build) {
  const out = { ...build }
  for (const p of unpaid(build)) out[p.k] = factory[build.vehicle]?.[p.k] ?? 0
  return out
}
const COLOURS = [
  ['Solar flare', 'Marigold', 'Citron', 'Lagoon', 'Cobalt', 'Orchid', 'Punch', 'Frost'],
  ['Off', 'Inferno', 'Gold', 'Lime', 'Mint', 'Ice blue', 'Ultraviolet', 'Hot pink', 'Mzansi green', 'Jozi sunset', 'Xenon white', 'Highveld gold'],
]
const PART_NAMES = {
  paint: 'Body paint', glow: 'Underglow', graphics: 'Livery', rims: 'Wheels', finish: 'Wheel finish', wing: 'Spoiler',
  engine: 'Engine', tyres: 'Tyres', boost: 'Boost kit', coat: 'Paint finish', tint: 'Glass tint', stance: 'Stance',
  front: 'Front end', roof: 'Roof', kit: 'Body kit', exhaust: 'Exhaust', calipers: 'Calipers', glowZone: 'Glow zone', headlight: 'Headlights', armour: 'Armour',
  glass: 'Glass', casing: 'Tyre casing', ...PART_LABELS,
}
const optionName = (k, i) => (k === 'paint' ? COLOURS[0][i] : k === 'glow' ? COLOURS[1][i] : parts[k]?.[i]) ?? String(i)
// b is the car on the garage floor. unit is a services.js vehicle on show, which can't be driven.
// The save is only trusted as far as it checks out: a car number that is not a whole number ("length",
// "__proto__" from a damaged save) would make b a number or Array.prototype and stop the garage loading.
let b = (Number.isInteger(saved.car) && fleet[saved.car]) || fleet[0],
  unit = null,
  records = fleet.map((_, i) => (Array.isArray(saved.records?.[i]) ? saved.records[i] : [])),
  id = Number.isInteger(saved.id) && tracks[saved.id] ? saved.id : 0,
  // The town course a solo race runs on. Only the first three have an arcade track (id) as well, for a peer race.
  course = sprints.some((c) => c.id === saved.course) ? saved.course : sprints.find((c) => c.track === id).id
let station = Number.isInteger(saved.station) && saved.station >= 0 && saved.station < stationCount ? saved.station : 0
let bannerTimer
// Between songs on the open road the station talks first (banter.js segment): a traffic report about the
// player's own chase, an invented advert or an ident. Then the song is named, as before.
const aired = new Set()
function nowPlaying(title, talk = false) {
  const banner = $('now-playing')
  const show = (text, ms, cls) => {
    clearTimeout(bannerTimer)
    banner.textContent = text
    banner.className = cls
    banner.hidden = false
    bannerTimer = setTimeout(() => banner.hidden = true, ms)
  }
  const state = talk ? window.__roam?.radioState : null
  const lines = state ? segment(state, { played: aired }).lines.slice(0, 3) : []
  const next = () => {
    const line = lines.shift()
    if (!line) return show(STATION.name + '   /   ' + title, 3200, '')
    show(STATION.name + '   ·   ' + line, 2000 + line.length * 55, 'talk')
    bannerTimer = setTimeout(next, 2000 + line.length * 55)
  }
  next()
}
// Two switches, one key (P): the menus' music, on until it is turned off, and the car radio, off until
// it is turned on. The loading screen belongs to the menus.
const MENU = 3 // beat.js: the menu theme
let tuned = MENU, menuMusic = saved.menuMusic !== false, loader = null
const driving = () => tuned !== MENU || (mode === 'roam' && $('rw-loading')?.hidden === true)
const musicOn = () => sound && (driving() ? music : menuMusic && !document.hidden)
let music = saved.music === true,
  heat = saved.heat === true,
  playMusic,
  level = 0,
  launchKey,
  cue
const best = () => records[b.vehicle] ?? (records[b.vehicle] = [])
const shown = () => unit?.build ?? b
// The car taken to a race. A locked car on the floor never leaves the garage.
const ride = () => paidOnly(owns(b.vehicle) && !pounded(b.vehicle) ? b : garaged()[0] ?? fleet[0])
// In the KSS pound (court.js): not to be driven until it is paid for or fetched. There is always another one.
const pounded = (i) => createCourt(acctStorage).holds(i)
const garaged = () => fleet.filter((f, i) => owns(i) && !pounded(i))
let sound = saved.sound !== false,
  tab = 0,
  kind = 'solo',
  mode = 'garage',
  host = false,
  rtt = 0
let animation,
  self,
  rival,
  other,
  d = b,
  units = [],
  quest = null,
  pace = 61,
  remote,
  received,
  start,
  last,
  nextSend,
  paused,
  launched,
  firstFinish,
  world = 0
const keys = new Set()
let leaving = false // the active profile was just deleted and the page is reloading
function save() {
  try {
    acctStorage.setItem(GARAGE_KEY, JSON.stringify({
      v: 2,
      paid: 1,
      fleet,
      car: b.vehicle,
      id,
      course,
      records,
      sound,
      music,
      menuMusic,
      station,
      heat,
    }))
  } catch {
    $('save').textContent = 'Storage unavailable'
  }
}
// A Solo course is raced on the open world's streets: its length there (sprints.js), not the arcade track's.
const solo = () => sprints.find((c) => c.id === course)
const skyline = (c) => c.track ?? ({ Pretoria: 1, Centurion: 1, Soweto: 2 }[c.city] ?? 0) // the picture of a course: one of the three towns
function route() {
  const c = solo()
  $('distance').textContent = c.city + '  /  ' + (c.metres / 1000).toFixed(2) + ' km' + (heat ? '  /  KSS heat' : '')
  $('track').textContent = c.name
  preview($('preview'), skyline(c))
}
function choose(c) {
  course = c.id
  id = c.track ?? id
}
const icons = [
  'M2 22V6Q2 3 6 3H40Q44 3 46 9L50 16V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM6 6V13H15V6ZM18 6V13H27V6ZM30 6V13H36V6ZM39 6V13H46L42 6Z',
  'M2 22V13L6 4H31L41 13L49 16V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM9 7L7 13H20V7ZM23 7V13H36L30 7Z',
  'M1 22V13H9L21 5H32L41 13L50 17V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM15 13H24V8H22ZM27 8V13H37L31 8Z',
  'M2 22V12H21V5H35L42 12L50 15V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM24 8V12H38L34 8Z',
  'M2 22V13L6 4H31L41 13L49 16V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM9 7L7 13H20V7ZM23 7V13H36L30 7ZM0 0H10V2H0ZM3 2H5V4H3Z',
  'M2 22V10Q2 5 7 5H35Q39 5 42 10L49 13L50 22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM8 8V13H19V8ZM22 8V13H34V8Z',
  'M1 22V13L4 11L10 6Q12 5 15 5H29Q31 5 33 6L41 12L48 14Q50 15 50 18V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM14 8L10 12H22V8ZM25 8V12H36L30 8Z',
]
// KSS units reuse the body outlines with a light bar on the roof.
// Later cars borrow the outline closest to their body; 18 (Indlovu V8) uses the SUV silhouette.
const icon = (i) => (i < playable ? icons[i] : i > 8 ? icons[[2, 1, 2, 4, 2, 2, 4, 3, 2, 5, 3, 4, 6][i - 9]] : icons[i - playable] + 'M19 0H31V2H19Z')
const FLEET_CATS = {
  all: null,
  street: [0, 1, 9, 10, 17],
  perf: [2, 4, 11, 12, 20, 21],
  heavy: [3, 18, 19],
  prizes: [13, 14, 15, 16],
}
let fleetCat = 'all', inView = ''
// The class on each card. Measuring eighteen cars takes a moment, so it is done one at a time while nothing else is.
const klass = []
let classing = 0
function classCards() {
  clearTimeout(classing)
  const cards = [...$('fleet').querySelectorAll('[data-class]')]
  const next = () => {
    const el = cards.shift()
    if (!el || !el.isConnected) return
    const i = +el.dataset.class, was = klass[i]
    klass[i] = letterOf(owns(i) ? paidOnly(fleet[i]) : factory[i])
    if (was !== klass[i]) el.innerHTML = badge(klass[i])
    classing = setTimeout(next, 0)
  }
  classing = setTimeout(next, 30)
}
let driveControls = loadControls(acctStorage)
function strip() {
  const service = unit && serviceOf(unit)
  const allow = FLEET_CATS[fleetCat]
  const list = allow ? drivable.filter((i) => allow.includes(i)) : drivable
  const card = (key, i, name, on, price = '', mine = false) =>
    `<button id="${key}" aria-label="${name}" aria-pressed="${on}"${price ? ' class="locked"' : ''}><svg viewBox="0 0 52 28"><path fill-rule="evenodd" d="${icon(i)}"/><circle cx="11" cy="22" r="4"/><circle cx="40" cy="22" r="4"/></svg>${mine ? `<u data-class="${i}">${klass[i] ? badge(klass[i]) : ''}</u>` + (mastery.of(i).xp > 0 ? `<s>${ring(mastery.of(i), 24)}</s>` : '') : ''}<span>${name}${price ? '<small>' + price + '</small>' : ''}</span></button>`
  const was = $('fleet').querySelector('.fleet-rail')?.scrollLeft ?? 0
  const catBar = unit ? '<button data-service="">‹ &nbsp;My cars</button>' : [
    ['all', 'All'], ['street', 'Street'], ['perf', 'Performance'], ['heavy', 'Bakkie & SUV'], ['prizes', 'Prizes'],
  ].map(([k, lbl]) => `<button data-cat="${k}" aria-pressed="${fleetCat === k}">${lbl}</button>`).join('')
  $('fleet').innerHTML =
    `<div class="fleet-cats">${catBar}${SERVICES.map((s) => `<button class="service" id="${s.id}" data-service="${s.id}" aria-pressed="${s === service}" title="On show only. Fictional.">${s.name}</button>`).join('')}<span></span><button data-scroll="-1" aria-label="Earlier cars">‹</button><button data-scroll="1" aria-label="More cars">›</button></div><div class="fleet-rail">` +
    (service
      ? service.units.map((u) => card(u.id, u.build.vehicle, u.name, u === unit))
      : list.map((i) => card('car' + i, i, vehicles[i].name, b.vehicle === i, owns(i) ? (pounded(i) ? 'In the pound' : '') : prize(i) ? 'Prize' : money(wallet.price(i)), true))
    ).join('') +
    '</div>'
  classCards()
  // Keep the strip where it was, and bring a newly chosen car into view.
  const rail = $('fleet').querySelector('.fleet-rail'), chosen = $(unit?.id ?? 'car' + b.vehicle)
  rail.scrollLeft = was
  if (chosen && inView !== chosen.id + fleetCat) {
    inView = chosen.id + fleetCat
    const left = chosen.offsetLeft - rail.offsetLeft
    if (left < rail.scrollLeft + 40 || left + chosen.offsetWidth > rail.scrollLeft + rail.clientWidth - 40)
      rail.scrollLeft = left - (rail.clientWidth - chosen.offsetWidth) / 2
  }
}
$('fleet').addEventListener('wheel', (e) => {
  const rail = e.target.closest('.fleet-rail')
  if (!rail || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
  e.preventDefault()
  rail.scrollLeft += e.deltaY
}, { passive: false })
function arrive() {
  $('coupe').classList.remove('switch')
  void $('coupe').offsetWidth
  $('coupe').classList.add('switch')
  update()
}
function selectCar(i) {
  b = fleet[i]
  mending = null
  unit = null
  arrive()
}
$('fleet').onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn) return
  if (btn.dataset.cat) {
    fleetCat = btn.dataset.cat
    strip()
    return
  }
  if (btn.dataset.scroll) {
    const rail = $('fleet').querySelector('.fleet-rail')
    rail.scrollBy({ left: btn.dataset.scroll * rail.clientWidth * 0.8, behavior: 'smooth' })
    return
  }
  if (btn.dataset.service !== undefined) {
    unit = SERVICES.find((s) => s.id === btn.dataset.service)?.units[0] ?? null
    arrive()
    return
  }
  const next = unit && serviceOf(unit).units.find((u) => u.id === btn.id)
  if (next) {
    unit = next
    arrive()
  } else selectCar(Number(btn.id.slice(3)))
}
function label() {
  $('race').innerHTML =
    (unit
      ? 'View only'
      : !owns(b.vehicle)
        ? prize(b.vehicle) ? 'Locked' : 'Buy &nbsp;' + money(wallet.price(b.vehicle))
        : pounded(b.vehicle)
          ? 'In the pound'
        : unpaid(b).length
          ? 'Buy parts &nbsp;' + money(unpaid(b).reduce((t, p) => t + p.price, 0))
          : kind === 'multi'
          ? 'Pair drivers'
          : kind === 'roam'
            ? 'Drive Gauteng'
            : kind === 'online'
              ? 'Go online'
              : 'Start race') + ' <i></i>'
}
// The car on the garage floor in 3D (garage3d.js) once it has loaded. Until then, and on a machine
// that should not run it, the 2D art.
let turntable = null
const showroom = createShowroom({ build: b })
const classTrack = createClassTracker()
let showroomVoice = null, showroomRaf = 0, showroomLast = 0, spaceRevving = false
$('coupe').insertAdjacentHTML(
  'afterend',
  `<div id="showroom-bar" role="toolbar" aria-label="Showroom controls">` +
    `<button id="sr-rev" type="button" title="Hold to rev engine (Space)"><i></i><span>Rev</span></button>` +
    `<button id="sr-honk" type="button" title="Sound horn">Honk</button>` +
    `<button id="sr-lights" type="button" title="Cycle headlights &amp; hazards">Lights On</button>` +
    `<button id="sr-cam" type="button" title="Cycle showroom camera angle">Hero 3/4</button>` +
    `<button id="sr-mood" type="button" title="Cycle showroom lighting mood">Studio</button>` +
  `</div>`,
)
function syncShowroomBar(snap = null) {
  const revBtn = $('sr-rev')
  if (!revBtn) return
  const pct = snap ? snap.rpmPct : 0
  revBtn.classList.toggle('active', showroom.revving)
  revBtn.firstElementChild.style.transform = `scaleX(${(pct / 100).toFixed(3)})`
  $('sr-lights').textContent = showroom.lightMode.label
  $('sr-lights').classList.toggle('active', showroom.lightMode.id !== 'on')
  $('sr-cam').textContent = showroom.camera.label
  $('sr-cam').classList.toggle('active', showroom.camera.id !== 'hero')
  $('sr-mood').textContent = showroom.mood.label
  $('sr-mood').classList.toggle('active', showroom.mood.id !== 'studio')
  $('coupe').classList.toggle('revving', !turntable && showroom.revving)
}
function pushShowroomState(snap) {
  turntable?.setControls?.({
    glowMode: driveControls.glowMode,
    lights: snap.lights,
    brake: snap.brake,
    hazard: snap.hazard,
    dark: snap.dark,
    backfire: snap.backfire,
    boost: snap.boostFlame,
    brights: snap.brights,
    rockRoll: snap.rockRoll,
    rockPitch: snap.rockPitch,
    revving: snap.revving,
  })
}
function ensureShowroomVoice() {
  if (!sound || !audio) return null
  if (!showroomVoice) showroomVoice = createEngineVoice(audio, { electric: showroom.electric })
  else showroomVoice.setElectric(showroom.electric)
  return showroomVoice
}
function silenceShowroom() {
  spaceRevving = false
  showroom.silence()
  if (showroomRaf) { cancelAnimationFrame(showroomRaf); showroomRaf = 0 }
  showroomLast = 0
  showroomVoice?.update({ dead: true }, { on: false })
  const settled = showroom.step(0)
  pushShowroomState(settled)
  syncShowroomBar(settled)
}
function showroomTick(ms) {
  showroomRaf = 0
  if (mode !== 'garage' || document.hidden) return silenceShowroom()
  const dt = showroomLast ? Math.min(0.05, (ms - showroomLast) / 1000) : 1 / 60
  showroomLast = ms
  const s = showroom.step(dt, { time: ms / 1000 })
  pushShowroomState(s)
  syncShowroomBar(s)
  if (sound && audio && s.audioActive) {
    const v = ensureShowroomVoice()
    v?.update(s.voiceState, { on: true, rainGain: 0 })
    if (s.pop > 0) v?.pop(s.pop)
    if (s.bov > 0) v?.bov(s.bov)
  } else {
    showroomVoice?.update({ dead: true }, { on: false })
  }
  const busy = s.audioActive || s.backfire > 0.01 || Math.abs(s.rockRoll) > 0.0005 || s.brights || showroom.revving
  if (busy) showroomRaf = requestAnimationFrame(showroomTick)
  else showroomLast = 0
}
function wakeShowroom() {
  if (mode !== 'garage' || document.hidden) return
  if (!showroomRaf) {
    showroomLast = 0
    showroomRaf = requestAnimationFrame(showroomTick)
  }
}
function playShowroomHorn(kind = 'car') {
  if (!sound || !audio) return
  try {
    const t = audio.currentTime, out = audio.createGain()
    out.connect(audio.destination)
    out.gain.setValueAtTime(0.001, t)
    out.gain.linearRampToValueAtTime(0.075, t + 0.02)
    out.gain.setValueAtTime(0.075, t + 0.21)
    out.gain.exponentialRampToValueAtTime(0.001, t + 0.34)
    for (const freq of kind === 'taxi' ? [392, 494] : [415, 523]) {
      const o = audio.createOscillator()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(freq, t)
      o.connect(out)
      o.start(t)
      o.stop(t + 0.36)
    }
  } catch {}
}
function chime(notes = [523.25, 659.25, 783.99, 1046.5]) {
  if (!sound || !audio) return
  try {
    const t = audio.currentTime, out = audio.createGain()
    out.gain.setValueAtTime(0.068, t)
    out.gain.exponentialRampToValueAtTime(0.001, t + notes.length * 0.075 + 0.24)
    out.connect(audio.destination)
    notes.forEach((f, idx) => {
      const o = audio.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(f, t + idx * 0.07)
      o.connect(out)
      o.start(t + idx * 0.07)
      o.stop(t + idx * 0.07 + 0.22)
    })
  } catch {}
}
const startShowroomRev = () => {
  if (mode !== 'garage' || gated || !$('overlay').hidden) return
  unlock()
  showroom.setRev(true)
  wakeShowroom()
}
const stopShowroomRev = () => {
  if (!showroom.revving) return
  showroom.setRev(false)
  wakeShowroom()
}
$('sr-rev').addEventListener('pointerdown', (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); startShowroomRev() })
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('sr-rev').addEventListener(ev, stopShowroomRev)
$('sr-honk').onclick = () => {
  unlock()
  const h = showroom.honk()
  playShowroomHorn(h.kind)
  $('coupe').classList.remove('honk-flash')
  void $('coupe').offsetWidth
  $('coupe').classList.add('honk-flash')
  wakeShowroom()
}
$('sr-lights').onclick = () => {
  showroom.cycleLights()
  const s = showroom.step(0)
  pushShowroomState(s)
  syncShowroomBar(s)
  wakeShowroom()
}
$('sr-cam').onclick = () => {
  const p = showroom.cycleCamera()
  turntable?.setCamera?.(p)
  syncShowroomBar()
}
$('sr-mood').onclick = () => {
  const m = showroom.cycleMood()
  turntable?.setMood?.(m)
  syncShowroomBar()
}
import('./garage3d.js')
  .then((m) => m.createTurntable($('coupe')))
  .then((t) => {
    turntable = t
    if (t && mode === 'garage') {
      const mood = showroom.setTabDim(tab === 1)
      t.setMood?.(mood)
      t.setCamera?.(showroom.camera)
      pushShowroomState(showroom.step(0))
      update()
    }
  })
  .catch(() => {})
// A crew that hands a car over, for the small print under a locked car.
const earnedBy = (i) => {
  const c = crime.car(i)
  return c && !c.reached ? '  •  or earn it: ' + c.crew + ' ' + c.title : ''
}
let previewGadget = driveControls.gadget
// The car as it stood when it was rolled in: what every figure on the page is compared with. Paying for parts, or
// turning to another car, starts afresh.
let cameIn = null, touched = ''
const before = () => {
  if (cameIn?.vehicle !== b.vehicle) { cameIn = owns(b.vehicle) ? paidOnly(b) : { ...factory[b.vehicle] }; touched = '' }
  return cameIn
}
function quickFigures(v) {
  const now = measure(v), was = unit ? now : measure(before())
  const tier = unit ? { celebrate: false } : classTrack.check(v.vehicle, now.letter, now.index)
  if (tier.celebrate && mode === 'garage') chime()
  const one = (k, digits, label, better) => {
    const a = was[k].toFixed(digits), z = now[k].toFixed(digits), d = z - a
    return `<div>${z} <small>${label}</small>${d ? `<small class="${d * better > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(digits)}</small>` : ''}</div>`
  }
  return `<div class="klassy${tier.celebrate ? ' class-up' : ''}">${badge(now.letter)}<small>${now.index}</small></div>` + one('top', 0, 'km/h', 1) + one('t100', 2, 's to 100', -1) + one('t402', 2, 's on 402 m', -1) + one('grip', 2, 'g in a bend', 1)
}
function update() {
  // The lists below are written afresh: the button in use keeps its focus.
  const at = [...$('parts').querySelectorAll('button')].indexOf(document.activeElement)
  redraw()
  if (at >= 0) $('parts').querySelectorAll('button')[at]?.focus({ preventScroll: true })
}
function redraw() {
  const v = shown()
  $('name').textContent = (unit ?? vehicles[v.vehicle]).name
  $('bodytype').textContent = (unit ?? vehicles[v.vehicle]).body
  $('owner').textContent = unit
    ? '   •   ' + serviceOf(unit).owner
    : prize(b.vehicle)
      ? '   •   ' + rewards.label(b.vehicle, rewardState())
      : wallet.owns(b.vehicle)
      ? ''
      : '   •   Locked  ' + money(wallet.price(b.vehicle)) + earnedBy(b.vehicle)
  $('cash').textContent = money(wallet.cash)
  strip()
  label()
  // A body renames the looks-only parts it does not suit (model.js garageNames), and a crew rank
  // opens the rest of them one by one (crime.js).
  const options = {
    ...parts,
    ...(b.vehicle === 0 ? { graphics: ['Clean', 'Routes', 'Club 07', 'Twin stripe', 'Mzansi flag', 'Jozi gold', 'Carbon aero', 'Kasi checker', 'Apex drift', 'Night spec'] } : {}),
    ...(wingNames[b.vehicle] ? { wing: wingNames[b.vehicle] } : {}),
    ...(b.vehicle === 4 ? { graphics: ['Clean', 'Vector', 'Number 07', 'Twin stripe', 'Mzansi flag', 'Jozi gold', 'Carbon aero', 'Kasi checker', 'Apex drift', 'Night spec'] } : {}),
    ...(garageNames[b.vehicle] ?? {}),
  }
  const s = spec(v)
  showroom.setBuild(v)
  if (!turntable?.show(v, unit?.model, unit || !owns(b.vehicle) ? null : { text: formatPlate(driveControls.plateProv, driveControls.plateText, b.vehicle), prov: driveControls.plateProv })) $('coupe').innerHTML = coupe(v)
  pushShowroomState(showroom.step(0))
  syncShowroomBar()
  // A unit with its own model has no garage figures: its build here is only the 2D stand-in.
  $('spec').innerHTML = unit?.model ? '' :
    quickFigures(v)
  const rows =
    tab === 0
      ? ['graphics', 'rims', 'wing', 'stance', 'front', 'roof', 'kit', 'exhaust']
      : tab === 1
        ? ['glowZone', 'headlight', 'tint', 'coat', 'finish', 'calipers']
        : [...TUNE_ROWS.filter((k) => k !== 'wing'), ...protection]
  const labels = {
    graphics: 'Livery',
    rims: 'Wheels',
    finish: 'Wheel finish',
    wing: 'Spoiler',
    engine: 'Engine',
    tyres: 'Tyres',
    boost: 'Boost kit',
    coat: 'Paint finish',
    tint: 'Glass tint',
    stance: 'Stance',
    front: 'Front end',
    roof: 'Roof',
    kit: 'Body kit',
    exhaust: 'Exhaust',
    calipers: 'Calipers',
    glowZone: 'Glow zone',
    headlight: 'Headlights',
    armour: 'Armour',
    glass: 'Glass',
    casing: 'Tyre casing',
    ...Object.fromEntries(tuning.map((k) => [k, PART_LABELS[k]])),
  }
  // The crew part a row is still waiting on, for its small print.
  const opens = (k) => {
    for (let i = (b[k] ?? 0) + 1; i < parts[k].length; i++) {
      const l = crime.lock(k, i)
      if (l) return l
    }
    return null
  }
  const names = COLOURS
  // A part not bought for this car yet shows what it costs.
  const tag = (k, i = b[k]) => { const p = unit ? 0 : shop.price(b.vehicle, k, i); return p > 0 ? '  · ' + money(p).replace(/ /g, '&nbsp;') : '' }
  const swatchRow = (k, j) => `<div class="color">${j ? 'Underglow' : 'Body paint'}<small>${names[j][b[k]]}${tag(k)}</small></div>
 <div class="swatch">${parts[k].map((v, i) => `<button data-part="${k}" data-i="${i}" class="${b[k] === i ? 'chosen' : ''}" aria-label="${k} ${names[j][i]}" title="${names[j][i]}" style="background:${v === 'off' ? '#18212b' : v}">${v === 'off' ? '∅' : ''}</button>`).join('')}</div>`
  const paintSwatches = swatchRow('paint', 0)
  const lightSwatches =
    swatchRow('glow', 1) +
    `<div class="row">Glow pattern<button data-glowmode="1" aria-label="Glow pattern"><b>‹</b>${GLOW_MODE_LABELS[driveControls.glowMode] ?? 'Solid'}<b>›</b></button></div>`
  if (!tacticalShop.owns(previewGadget) && previewGadget === driveControls.gadget && !GADGETS.some((g) => g.id === previewGadget)) previewGadget = 'none'
  const curGadget = gadgetById(previewGadget)
  const gadgetOwned = tacticalShop.owns(curGadget.id)
  const gadgetEquipped = driveControls.gadget === curGadget.id && gadgetOwned
  const gadgetPrice = gadgetOwned ? 'Owned' : money(curGadget.price)
  const gadgetAction = !gadgetOwned && curGadget.price > 0
    ? `<div class="row"><span>${esc(curGadget.name)}<small class="badge">${esc(gadgetPrice)}</small></span><button data-buygadget="${esc(curGadget.id)}">Buy &amp; fit</button></div>`
    : ''
  const techBlock =
    `<span class="head">Unique tactical ability &amp; spike protection</span>` +
    `<div class="row">Gadget · Key 1<button data-gadget="1" aria-label="Tactical gadget"><b>‹</b>${esc(curGadget.name)}${gadgetEquipped ? '' : gadgetOwned ? ' · Owned' : ' · ' + esc(money(curGadget.price))}<b>›</b></button></div>` +
    `<p class="tactical-desc">${esc(curGadget.desc)}</p>` +
    gadgetAction
  const plateRows =
    `<div class="row">Plate province<button data-prov="1" aria-label="Plate province"><b>‹</b>${esc(driveControls.plateProv)} · ${esc(PROVINCES[driveControls.plateProv] ?? '')}<b>›</b></button></div>` +
    `<label class="tv-name">Number<input data-plate="1" maxlength="8" placeholder="KX 24 FT" value="${esc(driveControls.plateText)}" spellcheck="false" autocomplete="off" aria-label="Number plate, eight letters or figures at most"></label>`
  // The page of one car: how well he knows it, what is written in its logbook, what is broken and what that costs.
  function carPage() {
    if (!owns(b.vehicle)) return '<p class="unit">Not yours yet. What you do with a car is written down here from the day you drive it out.</p>'
    const m = mastery.of(b.vehicle), jobs = bill(wear.of(b.vehicle), b.vehicle, { cut: repairCut() })
    mending ??= new Set(jobs.map((j) => j.id))
    const sum = jobs.reduce((n, j) => n + (mending.has(j.id) ? j.price : 0), 0)
    return `<div class="ms-card">${ring(m, 64)}<div><input data-carname="1" maxlength="14" placeholder="Give it a name" value="${esc(m.name)}" spellcheck="false" autocomplete="off" aria-label="The name of this car"><small>${m.next ? 'Level ' + m.level + '  ·  ' + m.next + ' points to the next one' : 'You know all there is to know about it'}</small></div></div>` +
      `<p class="tactical-desc">${m.km < 100 ? m.km.toFixed(1) : Math.round(m.km)} km  ·  ${m.races} ${m.races === 1 ? 'race' : 'races'}, ${m.wins} won${m.top ? '  ·  fastest ' + m.top + ' km/h' : ''}</p>` +
      '<span class="head">What is broken</span>' +
      (jobs.length
        ? jobs.map((j) => `<div class="row"><span>${esc(j.label)}<small>${esc(j.state)}</small></span><button class="mend" data-mend="${esc(j.id)}" aria-pressed="${mending.has(j.id)}"><b>${mending.has(j.id) ? '✓' : ''}</b>${esc(money(j.price))}</button></div>`).join('') +
          `<button class="domend" data-domend="1"${!sum || sum > wallet.cash ? ' disabled' : ''}>${!sum ? 'Tick what must be done' : (sum > wallet.cash ? 'You need ' : 'Mend it for ') + esc(money(sum))}</button>`
        : '<p class="tactical-desc">Not a scratch worth paying for.</p>') +
      '<span class="head">Number plate</span>' + plateRows +
      '<span class="head">What it gives back</span>' +
      KNOWING.map((p) => `<div class="row know${m.level >= p.level ? ' got' : ''}"><span>${esc(p.text)}</span><small>${m.level >= p.level ? 'Yours' : 'Level ' + p.level}</small></div>`).join('') +
      '<p class="tactical-desc">10 points a kilometre, 60 a race and 120 more for a win, 80 a star on a strip, 40 a takedown, 30 a delivery.</p>' +
      (m.log.length ? '<span class="head">Its days</span>' + m.log.map((l) => `<div class="row know"><span>${esc(l.text)}</span><small>Day ${l.day}</small></div>`).join('') : '')
  }
  const def = armourHud(v, s, 0, 0)
  const stats = [
    ['Top speed', Math.round(s.top * 3.6) + ' km/h', s.top / 90],
    ['Acceleration', s.acc + ' m/s²', s.acc / 18],
    ['Road grip', Math.round(s.grip * 100) + '%', s.grip / 1.5],
    ['Boost', '+' + Math.round(s.power * 3.6) + ' km/h  ·  ' + s.duration + 's', s.power / 30],
    ['Armour', def.label + (def.spikeProof ? ' · Spike-proof' : ''), def.barFill],
  ]
    .map(
      ([k, v, n]) =>
        `<div class="stat">${esc(k)}<small>${esc(v)}</small></div><div class="meter"><div style="width:${Math.min(1, n) * 100}%"></div></div>`,
    )
    .join('')
  $('parts').innerHTML = unit
    ? `<p class="unit">${esc(unit.about)}</p><p class="unit">${esc(serviceOf(unit).about)}</p>` + (unit.model ? '' : stats)
    : tab === 3 ? carPage()
    : (tab === 0 ? '<span class="head">Three looks for this car</span>' + shelf(tunes, 'look', b) + paintSwatches : tab === 1 ? '<span class="head">Underglow, headlights, tint &amp; gloss — also editable live in-game (F3)</span>' + lightSwatches
        : '<span class="head">Three set-ups for this car</span>' + shelf(tunes, 'setup', b) + '<span class="head">Engine, gears &amp; chassis</span>') +
      rows
        .map((k) => {
          const gate = later.includes(k) || protection.includes(k) || k === 'stage' ? opens(k) : null
          const extra = k === 'casing' && b.casing === 2 ? ' <small class="badge">Spike-proof</small>' : k === 'armour' && (b.armour ?? 0) > 0 ? ` <small class="badge">${esc(def.short)}</small>` : ''
          return (
            (k === 'stance' ? '<span class="head">Body &amp; trim · looks only</span>' : '') +
            (k === 'armour' ? '<span class="head">Measured on a dry, level road</span>' + figures(before(), b) + graph(before(), b) + (hint(b) ? `<p class="tactical-desc">${esc(hint(b))}</p>` : '') : '') +
            (k === 'armour' ? '<span class="head">Armour &amp; spike-proof tyres</span>' : '') +
            `<div class="row">${esc(labels[k])}${extra}${gate ? `<small>${k === 'stage' ? 'Stage 3: five jobs for a crew, or a captain beaten' : esc(gate.crew) + ' · ' + esc(gate.title)}</small>` : ''}` +
            `<button data-part="${esc(k)}" aria-label="${esc(labels[k])}"><b>‹</b>${esc(options[k][b[k] ?? 0])}${tag(k)}<b>›</b></button></div>` +
            (tab === 2 && k === touched && PART_ABOUT[k] ? `<p class="tactical-desc">${esc(PART_ABOUT[k][b[k] ?? 0])}</p>` : '')
          )
        })
        .join('') +
      (tab === 2 ? techBlock : '')
  save()
}
// The next part of this kind a crew has opened: a locked one is stepped over, never fitted.
const nextFree = (k, step) => {
  const n = parts[k].length
  for (let d = 1; d <= n; d++) {
    const i = (((b[k] ?? 0) + step * d) % n + n) % n
    if (crime.unlocked(k, i)) return i
  }
  return b[k] ?? 0
}
wallet.onchange = () => ($('cash').textContent = money(wallet.cash))
$('parts').onclick = (e) => {
  const btn = e.target.closest('button')
  if (!btn || unit) return
  if (btn.dataset.glowmode) {
    const idx = GLOW_MODES.indexOf(driveControls.glowMode)
    const step = e.target.textContent === '‹' ? -1 : 1
    driveControls.glowMode = GLOW_MODES[(idx + step + GLOW_MODES.length) % GLOW_MODES.length]
    saveControls(acctStorage, driveControls)
    update()
    return
  }
  if (btn.dataset.gadget) {
    const idx = GADGETS.findIndex((g) => g.id === previewGadget)
    const step = e.target.textContent === '‹' ? -1 : 1
    const next = GADGETS[((idx < 0 ? 0 : idx) + step + GADGETS.length) % GADGETS.length]
    previewGadget = next.id
    if (tacticalShop.owns(next.id)) {
      driveControls.gadget = next.id
      saveControls(acctStorage, driveControls)
    }
    update()
    return
  }
  if (btn.dataset.buygadget) {
    const res = tacticalShop.buy(btn.dataset.buygadget, wallet)
    if (res.ok) {
      previewGadget = btn.dataset.buygadget
      driveControls.gadget = btn.dataset.buygadget
      saveControls(acctStorage, driveControls)
      beep(1040)
    }
    update()
    return
  }
  if (btn.dataset.prov) {
    const idx = PROVINCE_CODES.indexOf(driveControls.plateProv)
    const step = e.target.textContent === '‹' ? -1 : 1
    driveControls.plateProv = PROVINCE_CODES[((idx < 0 ? 0 : idx) + step + PROVINCE_CODES.length) % PROVINCE_CODES.length]
    saveControls(acctStorage, driveControls)
    update()
    return
  }
  if (btn.dataset.fit) {
    // On the garage floor a part not paid for goes on as well, like any other part tried on: Buy parts names it.
    const kind = btn.dataset.kind, r = tunes.fit(kind, b.vehicle, +btn.dataset.fit, b, { owns: (part, level) => crime.unlocked(part, level) })
    if (!r) return
    Object.assign(b, r.build)
    if (r.extra) {
      driveControls = { ...driveControls, glowMode: r.extra.glowMode, plateProv: r.extra.prov, plateText: r.extra.text }
      saveControls(acctStorage, driveControls)
    }
    return update()
  }
  if (btn.dataset.keep) {
    const kind = btn.dataset.kind
    tunes.keep(kind, b.vehicle, +btn.dataset.keep, b, { extra: { glowMode: driveControls.glowMode, prov: driveControls.plateProv, text: driveControls.plateText } })
    return update()
  }
  if (btn.dataset.mend) {
    if (mending.has(btn.dataset.mend)) mending.delete(btn.dataset.mend)
    else mending.add(btn.dataset.mend)
    return update()
  }
  if (btn.dataset.domend) {
    const jobs = bill(wear.of(b.vehicle), b.vehicle, { cut: repairCut() }).filter((j) => mending.has(j.id))
    if (jobs.length && wallet.spend(jobs.reduce((n, j) => n + j.price, 0), 'Maseko Motor Works: repairs')) {
      wear.keep(b.vehicle, mend(wear.of(b.vehicle), jobs.map((j) => j.id)))
      mending = null
      beep(1040)
    }
    return update()
  }
  const k = btn.dataset.part
  if (!k) return
  touched = k
  b[k] = btn.dataset.i !== undefined ? +btn.dataset.i : nextFree(k, e.target.textContent === '‹' ? -1 : 1)
  update()
  if (UPGRADE_REV_PARTS.has(k)) {
    unlock()
    showroom.blip({ strength: 0.76, duration: 0.44 })
    wakeShowroom()
  }
}
$('parts').onchange = (e) => {
  if (e.target.dataset.carname) { mastery.name(b.vehicle, e.target.value); return update() }
  if (e.target.dataset.plate) {
    driveControls.plateText = cleanPlate(e.target.value)
    saveControls(acctStorage, driveControls)
    return update()
  }
  if (e.target.dataset.name === undefined) return
  tunes.name(e.target.dataset.kind, b.vehicle, +e.target.dataset.name, e.target.value)
  update()
}
$('looks').onclick = $('lights').onclick = $('tune').onclick = $('mycar').onclick = (e) => {
  tab = e.target.id === 'lights' ? 1 : e.target.id === 'tune' ? 2 : e.target.id === 'mycar' ? 3 : 0
  mending = null
  $('parts').scrollTop = 0
  $('looks').classList.toggle('active', tab === 0)
  $('lights').classList.toggle('active', tab === 1)
  $('tune').classList.toggle('active', tab === 2)
  $('mycar').classList.toggle('active', tab === 3)
  turntable?.setMood?.(showroom.setTabDim(tab === 1))
  syncShowroomBar()
  update()
}
$('reset').onclick = () => {
  if (unit) return
  Object.assign(b, factory[b.vehicle])
  update()
}
// Online world: free roam shared with other players (net/, NETWORK.md). Made here so index.html stays as it is.
$('roam').insertAdjacentHTML(
  'afterend',
  '<button id="online"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" /><path d="M3 12H21M12 3Q17 12 12 21Q7 12 12 3" fill="none" stroke="currentColor" stroke-width="2" /></svg>Online</button>',
)
$('solo').onclick =
  $('multi').onclick =
  $('roam').onclick =
  $('online').onclick =
    (e) => {
      kind = e.currentTarget.id
      for (const k of ['solo', 'multi', 'roam', 'online']) $(k).classList.toggle('selected', k === kind)
      label()
    }
// Fullscreen takes Esc for itself: the browser (and Electron) leave fullscreen and the page never sees the
// key, so Esc could not pause. The keyboard lock gives Esc back to the game (holding it still leaves
// fullscreen). Where the lock is not offered, leaving fullscreen with no key or click the page saw is taken
// as that Esc, and pauses (world.js does the same for free roam).
$('full').onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen().then(() => navigator.keyboard?.lock?.(['Escape'])).catch(() => {})
let inputAt = 0
for (const t of ['keydown', 'pointerdown']) window.addEventListener(t, () => (inputAt = performance.now()), true)
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) return
  navigator.keyboard?.unlock?.()
  if (performance.now() - inputAt < 400) return
  if ((mode === 'solo' || mode === 'online') && !paused) pause()
})
let audio, osc, gain
// Effects and unit radio lines for the sprints (soundstage.js). Free roam has its own. Made on first
// need: the first race frame, or a cut-scene line voiced before any race (story.js voice).
let stage = null, wasHit = false
const soundStage = () => {
  if (!stage && audio) {
    let scanner = false, rep = 0
    try { const street = createReputation(acctStorage); scanner = street.scanner; rep = street.level } catch {}
    stage = createSoundstage({ audio, sound: () => sound, host: $('drive'), scanner, rep })
  }
  return stage
}
function audioIcon() {
  $('music').setAttribute('aria-pressed', menuMusic && sound)
  $('audio').setAttribute('aria-pressed', sound)
  $('audio').innerHTML =
    '<svg viewBox="0 0 24 24"><path d="M3 9H7L12 4V20L7 15H3Z ' +
    (sound ? 'M16 8Q20 12 16 16M19 5Q26 12 19 19' : 'M16 9L22 15M16 15L22 9') +
    '"/></svg>'
}
function unlock(prepare = false) {
  if ((!sound && !prepare) || !window.AudioContext) return
  if (!audio) {
    audio = new AudioContext()
    // Every part of the game's sound meets in one node before the speakers, so a clip recording
    // (cliprec.js) can hear all of it: modules connect to audio.destination as before.
    const speakers = audio.destination, mix = audio.createGain()
    mix.connect(speakers)
    Object.defineProperty(audio, 'destination', { value: mix, configurable: true })
    audio.speakers = speakers
    playMusic = radio(audio, station, (title) => nowPlaying(title, true), n => { station = n; save() })
    playMusic.track(tuned)
    playMusic(musicOn(), level)
    gain = audio.createGain()
    gain.gain.value = 0
    gain.connect(audio.destination)
    const filter = audio.createBiquadFilter()
    filter.frequency.value = 540
    filter.connect(gain)
    osc = [1, 1.014, 2.01].map(() => {
      const o = audio.createOscillator()
      o.type = 'sawtooth'
      o.connect(filter)
      o.start()
      return o
    })
  } else if (!driving()) playMusic(musicOn(), level) // a track the browser held back until now
  audio.resume()
}
function engine(on, keepStage = false) {
  // Leaving or finishing a race silences and releases the stage. A finish keeps it live for the
  // moment: the bust sting, the voice line and the cash are still saying.
  if (!on && !keepStage) { stage?.dispose(); stage = null }
  if (!audio) return
  gain.gain.setTargetAtTime(
    sound && on ? (self.hit ? 0.044 : self.fire ? 0.033 : 0.019) : 0,
    audio.currentTime,
    0.05,
  )
  if (on)
    osc.forEach((o, i) =>
      o.frequency.setTargetAtTime(
        (32 + self.v * 0.65 + (self.v % 17) * 2.8) * vehicles[d.vehicle].voice * [1, 1.014, 2.01][i],
        audio.currentTime,
        0.036,
      ),
    )
}
// Two-tone cue while KSS units are engaged.
let wail
function siren(on) {
  if (!audio) return
  if (!wail) {
    const o = audio.createOscillator(),
      v = audio.createGain()
    o.type = 'triangle'
    v.gain.value = 0
    o.connect(v)
    v.connect(audio.destination)
    o.start()
    wail = { o, v }
  }
  const t = audio.currentTime
  wail.v.gain.setTargetAtTime(sound && on ? 0.02 : 0, t, 0.08)
  if (on) wail.o.frequency.setTargetAtTime(Math.floor(t * 1.7) % 2 ? 620 : 830, t, 0.06)
}
// Pick the score and how hard it plays. MENU, 0 sprints, 2 police heat.
function tune(track, drive = 0) {
  tuned = track
  playMusic?.track?.(track)
  level = drive
  playMusic?.(musicOn(), drive)
}
function beep(freq = 530) {
  if (!sound || !audio) return
  const o = audio.createOscillator(),
    v = audio.createGain()
  o.frequency.value = freq
  v.gain.value = 0.06
  v.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.24)
  o.connect(v)
  v.connect(audio.destination)
  o.start()
  o.stop(audio.currentTime + 0.25)
}
$('music').onclick = () => {
  const on = driving() ? (music = !music) : (menuMusic = !menuMusic)
  if (on) sound = true
  unlock()
  playMusic?.(musicOn(), level)
  if (on && playMusic) nowPlaying(playMusic.describe())
  else $('now-playing').hidden = true
  audioIcon()
  save()
}
$('next-track').onclick = () => {
  // Picking a station in the garage turns the car radio on too.
  music = sound = true
  if (!driving()) menuMusic = true
  unlock()
  playMusic?.(true, level)
  playMusic?.next()
  audioIcon()
  save()
}
$('audio').onclick = () => {
  sound = !sound
  audioIcon()
  unlock()
  playMusic?.(musicOn(), level)
  engine(false)
  siren(false)
  if (!sound) silenceShowroom()
  save()
  beep()
}
document.addEventListener('visibilitychange', () => driving() || playMusic?.(musicOn(), level))
// The menus answer to the keyboard as well: the first key starts the sound like the first click.
document.addEventListener('keydown', () => audio || gated || unlock())
// Where sound needs no click first (the desktop window), the menu theme starts by itself.
async function startMusic() {
  if (gated || !menuMusic || !sound || !window.AudioContext) return
  const probe = new AudioContext()
  if (probe.state !== 'running') await new Promise((r) => { probe.onstatechange = r; setTimeout(r, 400) })
  const free = probe.state === 'running'
  probe.close()
  if (free && !audio) unlock()
}
document.addEventListener('click', (e) => {
  unlock()
  if (mode !== 'garage') return
  const btn = e.target?.closest?.('button')
  if (btn?.id === 'sr-rev' || btn?.id === 'sr-honk' || (btn?.dataset?.part && UPGRADE_REV_PARTS.has(btn.dataset.part))) return
  beep(760)
})
function modal(caption, title, html) {
  $('overlay').hidden = false
  $('caption').textContent = caption
  document.querySelector('h2').textContent = title
  $('dialogContent').innerHTML = html
  $('overlay').firstElementChild.scrollTop = 0
}
// A click beside a garage dialog closes it, unless something is being typed or hosted in it.
$('overlay').onclick = (e) => {
  if (e.target === $('overlay') && mode === 'garage' && !$('dialogContent').querySelector('input, select, textarea')) back()
}
const row = (label, v) => '<div class="row">' + label + '<b>' + v + '</b></div>'
let overlayCleanup = null
function clear(keepStage = false) {
  cancelAnimationFrame(animation)
  silenceShowroom()
  engine(false, keepStage)
  siren(false)
  if (socket.readyState === 1 && mode !== 'garage') send({ type: 'stop' })
  clearTimeout(pauseTimer)
  paused = 0
  quest = null
  units = []
  world++
  $('overlay').hidden = $('drive').hidden = true
  $('overlay').style.zIndex = ''
  $('close').onclick = back
  if (overlayCleanup) { const fn = overlayCleanup; overlayCleanup = null; fn() }
  keys.clear()
  loader?.done(true)
  loader = null
  tune(MENU)
}
function home() {
  if (meshOn) leaveOnline() // the garage is offline: also when the map was still loading
  clear()
  story.hide()
  mode = 'garage'
  $('garage').hidden = false
  turntable?.setMood?.(showroom.setTabDim(tab === 1))
  reread()
  route()
  rewardCheck()
  update()
}
// Leave a race. A story sprint returns to its chapter.
function leave() {
  if (!quest) return home()
  clear()
  mode = 'story'
  story.open()
}
$('home').onclick = home
$('cash').onclick = () =>
  modal(
    'Sbu’s wallet',
    money(wallet.cash),
    row('Lifetime winnings', money(wallet.earned)) +
      row('Spent on cars', money(wallet.spent)) +
      wallet.log
        .slice(-5)
        .reverse()
        .map((e) => {
          const name = e.label.startsWith('Car ') ? 'Car  •  ' + vehicles[+e.label.slice(4)]?.name : e.label
          return row(esc(name), (e.amount < 0 ? '−' : '+') + money(Math.abs(e.amount)))
        })
        .join('') +
      '<p>Solo sprints pay a purse for a win and a start fee for a loss. Story chapters pay once. Free roam pays for completed jobs.</p>',
  )
$('story').onclick = () => {
  unlock()
  clear()
  mode = 'story'
  $('garage').hidden = true
  story.open()
}
// The race book page by page (recordroom.js), read afresh each time: free roam writes it with a copy of its own.
let raceView = null, freeways = null
$('records').onclick = () => {
  const carName = (i) => vehicles[i]?.name ?? 'Car'
  raceView ??= createRaceView({ el: (tag, cls = '', text = '') => Object.assign(document.createElement(tag), { className: cls, textContent: text }), money, carName })
  const room = createRecordroom({
    book: createRacebook(acctStorage), ghosts: createGhosts(acctStorage), cups: createCups(acctStorage), view: raceView, money, carName, courses: () => sprints, freeways: () => freeways ?? [],
    strips: () => createZones(zoneData, acctStorage).list,
    dash: () => drivable.map((vehicle) => ({ vehicle, time: dashRecord(vehicle, undefined, acctStorage) })).filter((r) => r.time).sort((x, y) => x.time - y.time),
    race: (c) => { choose(c); $('solo').click(); home() },
    raceLabel: (c, town) => (town ? 'Take this course' : ''),
  })
  modal('Every race remembered', 'Records', '')
  $('dialogContent').append(room.node())
  if (!freeways) Promise.all(['n1', 'n14'].map((f) => fetch('map/' + f + '.json').then((r) => r.json()).then((d) => (d.routes ?? []).map((x) => ({ ...x, road: f.toUpperCase() }))).catch(() => []))).then((all) => { freeways = all.flat(); if ($('dialogContent').querySelector('.rr')) room.draw() })
}
// Crews: where Sbu stands with Ghost Plates and The Ledger, and what each rank gives (crime.js).
$('controls').insertAdjacentHTML('afterend', '<button id="crews">Crews</button>')
function crews() {
  // Anything a rank earned in free roam is in the wallet and the garage before it is listed.
  crime.settle(wallet)
  const gift = (r) =>
    [
      r.bonus ? money(r.bonus) : '',
      ...(r.cars ?? []).map((i) => vehicles[i].name),
      ...(r.parts ?? []).map(([k, i]) => parts[k][i]),
    ]
      .filter(Boolean)
      .join('  ·  ')
  const html = crime
    .summary()
    .map((c) => {
      const ranks = CREWS[c.path].ranks
      return (
        `<h3 style="margin:1.3rem 0 0.4rem;font:italic 800 1.6rem Barlow;color:#ffce38">${esc(c.crew)} <small style="font:normal 0.85rem Space;color:#b9c4d2">${esc(c.trade)}</small></h3>` +
        row('Standing', esc(c.title) + '  ·  ' + c.jobs + (c.jobs === 1 ? ' job' : ' jobs')) +
        row('Pay for crew work', '×' + c.rate) +
        row('Next rank', c.next ? esc(c.next.title) + ' in ' + c.next.need + (c.next.need === 1 ? ' job' : ' jobs') : 'Top of the crew') +
        ranks
          .slice(1)
          .map((r, j) => row((j + 1 <= c.best ? '✓ ' : '') + esc(r.title) + '  ·  ' + r.jobs + ' jobs', esc(gift(r)) || '—'))
          .join('') +
        `<p>${esc(c.about)}</p>`
      )
    })
    .join('')
  // The other side (blueside.js): the same card, or how anybody gets there.
  const kss = blueside.summary()
  const blue =
    `<h3 style="margin:1.3rem 0 0.4rem;font:italic 800 1.6rem Barlow;color:#5fb4ff">KSS <small style="font:normal 0.85rem Space;color:#b9c4d2">${kss.joined ? 'The blue side' : kss.ended ? 'The deal is off' : 'They have not asked you yet'}</small></h3>` +
    (kss.joined || kss.jobs
      ? row('Rank', kss.title + '  ·  ' + kss.jobs + (kss.jobs === 1 ? ' job' : ' jobs')) +
        row('Pay for KSS work', '×' + kss.rate) +
        row('Next rank', kss.next ? kss.next.title + ' in ' + kss.next.need + (kss.next.need === 1 ? ' job' : ' jobs') : 'The top') +
        BLUE.ranks
          .slice(1)
          .map((r, j) => row((j + 1 <= kss.rank ? '✓ ' : '') + r.title + '  ·  ' + r.jobs + ' jobs', money(r.bonus)))
          .join('')
      : '') +
    `<p>${kss.joined ? 'In free roam press J, then K. She must not hear too much about the work you do for the others.' : kss.ended ? 'There is a way back, and it has a price: press J in free roam, then K.' : 'A captain in Marshalltown collects drivers. She comes to the cells when a chase of ' + DOOR.peak + ' stars or more ends in handcuffs, or when the docket is thick enough.'}</p>`
  modal(
    'Free roam work',
    'Crews',
    html +
      blue +
      '<p>Crew work is on the job board in free roam: press J, then 9 for Ghost Plates or 0 for The Ledger. Every job counts towards the next rank. A rank pays a bonus once, raises what the crew pays, and can hand over a car or open garage parts nobody sells. Working against a crew costs standing with it, never what a rank already gave. Both crews and everyone in them are invented.</p>',
  )
}
$('crews').onclick = crews
// What is on the list for today (goals.js): read here, done out there.
$('crews').insertAdjacentHTML('beforebegin', '<button id="goals">Goals</button>')
$('goals').onclick = () => {
  const goals = createGoals(acctStorage), line = (t) => row((t.done ? '✓ ' : '') + esc(t.text) + '  ·  ' + esc(t.title), t.done ? 'Done' : Math.floor(t.have) + ' of ' + t.of + '  ·  ' + esc(money(t.pay)))
  modal(
    'Free roam',
    'Goals',
    goals.today.length
      ? goals.today.map(line).join('') + (goals.week ? '<h3>This week</h3>' + line(goals.week) : '') + row('Days in a row', goals.streak + (goals.streak ? '  ·  tasks pay ×' + goals.rate : ''))
          + '<p>In free roam press J, then H: the wall of honours, the logbook and what is closest are there too.</p>'
      : '<p>Three small tasks a day and one for the week. The first three are waiting in free roam: press J, then H.</p>',
  )
}
// Local profiles (accounts.js): several named saves on this PC. No passwords and no online
// accounts — a profile is just a name, and its cash, cars, story and free-roam progress are
// kept separate in this browser on this computer. Switching reloads into that profile.
$('crews').insertAdjacentHTML('afterend', '<button id="player">Player</button>')
function playerLabel() {
  const a = accountManager.active()
  $('player').textContent = 'Player: ' + (a?.name ?? '')
}
playerLabel()
function accountsPanel() {
  const active = accountManager.activeId()
  const rows = accountManager
    .list()
    .map(
      (a) =>
        `<div class="row" style="align-items:center"><span>${esc(a.name)}${a.id === active ? ' <b style="color:#ffce38">· current</b>' : ''}</span><span style="white-space:nowrap">` +
        (a.id === active
          ? ''
          : `<button class="choice" data-acct-switch="${esc(a.id)}">Switch</button> `) +
        `<button class="choice" data-acct-rename="${esc(a.id)}">Rename</button> ` +
        `<button class="choice" data-acct-delete="${esc(a.id)}">Delete</button></span></div>`,
    )
    .join('')
  modal(
    'Local profiles on this PC',
    'Player profiles',
    '<p>Each profile below is a separate save on <b>this computer only</b>. There are no passwords and no online accounts, and nothing about a profile leaves this PC. Switching profile reloads the game into that profile; its cash, cars, story progress, street name, wanted docket and free-roam progress are its own.</p>' +
      rows +
      '<div class="row"><span>New profile</span><span><input id="acct-new-name" maxlength="24" placeholder="Name" aria-label="New profile name" style="background:#10151d;color:#e9eef5;border:1px solid #33404f;border-radius:6px;padding:7px 9px;font:inherit" /> <button class="action" id="acct-create">Create profile</button></span></div>' +
      '<div id="acct-rename-box" hidden><div class="row"><span>Rename profile</span><span><input id="acct-rename-name" maxlength="24" aria-label="Profile name" style="background:#10151d;color:#e9eef5;border:1px solid #33404f;border-radius:6px;padding:7px 9px;font:inherit" /> <button class="action" id="acct-rename-save">Save name</button> <button class="choice" id="acct-rename-cancel">Cancel</button></span></div></div>' +
      '<div id="acct-delete-box" hidden><p id="acct-delete-text"></p><button class="action" id="acct-delete-confirm">Delete profile</button> <button class="choice" id="acct-delete-cancel">Cancel</button></div>',
  )
  const reloadInto = (id) => {
    save()
    accountManager.switchTo(id)
    location.reload()
  }
  document.querySelectorAll('[data-acct-switch]').forEach((b) => (b.onclick = () => reloadInto(b.dataset.acctSwitch)))
  document.querySelectorAll('[data-acct-rename]').forEach(
    (b) =>
      (b.onclick = () => {
        const a = accountManager.list().find((x) => x.id === b.dataset.acctRename)
        $('acct-rename-box').hidden = false
        $('acct-delete-box').hidden = true
        $('acct-rename-name').value = a?.name ?? ''
        $('acct-rename-save').dataset.id = b.dataset.acctRename
        $('acct-rename-name').focus()
      }),
  )
  document.querySelectorAll('[data-acct-delete]').forEach(
    (b) =>
      (b.onclick = () => {
        const a = accountManager.list().find((x) => x.id === b.dataset.acctDelete)
        $('acct-delete-box').hidden = false
        $('acct-rename-box').hidden = true
        $('acct-delete-text').textContent = `Delete “${a?.name ?? ''}” and all of its saves on this PC? This cannot be undone.`
        $('acct-delete-confirm').dataset.id = b.dataset.acctDelete
      }),
  )
  $('acct-create').onclick = () => {
    const made = accountManager.create($('acct-new-name').value)
    save()
    accountManager.switchTo(made.id)
    location.reload()
  }
  $('acct-new-name').onkeydown = (e) => {
    if (e.key === 'Enter') $('acct-create').click()
  }
  $('acct-rename-cancel').onclick = () => ($('acct-rename-box').hidden = true)
  $('acct-rename-save').onclick = (e) => {
    accountManager.rename(e.currentTarget.dataset.id, $('acct-rename-name').value)
    playerLabel()
    accountsPanel()
  }
  $('acct-delete-cancel').onclick = () => ($('acct-delete-box').hidden = true)
  $('acct-delete-confirm').onclick = (e) => {
    const id = e.currentTarget.dataset.id
    const wasActive = id === accountManager.activeId()
    accountManager.remove(id)
    if (wasActive) {
      leaving = true // its garage must not be written back on the way out
      location.reload()
    }
    else accountsPanel()
  }
}
$('player').onclick = accountsPanel
// A list of keys: each entry is its key caps, then what they do.
const keyGroup = (title, list) =>
  '<section><h3>' + title + '</h3>' +
  list.map((k) => '<div><span>' + k.at(-1) + '</span><span>' + k.slice(0, -1).map((c) => '<kbd>' + c + '</kbd>').join('') + '</span></div>').join('') + '</section>'
$('controls').onclick = () =>
  modal(
    'Keyboard',
    'Controls',
    '<div class="keys">' +
      keyGroup('Driving', [['W', 'S', 'Go · brake'], ['A', 'D', 'Steer'], ['Shift', 'Boost'], ['Space', 'Handbrake (sprint: boost)'], ['C', 'Camera'], ['R', 'Recover the car'], ['L', 'Slow motion'], ['1', 'Tactical gadget'], ['2', 'Taxi hoot'], ['3', 'Film a street scene (stopped beside it)']]) +
      keyGroup('Free roam', [['Tab', 'Map and fast travel'], ['J', 'Jobs'], ['F3', 'Car and light editor'], ['Q', 'E', 'Your contacts'], ['4', 'Walk in · buy · tip'], ['0', 'Whistle at somebody'], ['I', 'Pockets and boot'], ['U', 'Online'], ['Z', 'Pay a fine'], ['X', 'Offer a cooldrink'], ['G', 'Give at a robot']]) +
      keyGroup('World and picture', [['V', 'Photo mode'], ['K', 'Weather'], ['T', 'Time of day'], ['B', 'Robots'], ['N', 'Map zoom'], ['H', 'Pause'], ['F', 'Fullscreen']]) +
      keyGroup('Menus and sound', [['Esc', 'Pause · back'], ['←', '→', 'Change car · move in menus'], ['1 – 9', 'Pick a car in the garage'], ['M', 'Sound'], ['P', 'Menu music · car radio'], ['O', 'Next track'], ['J', 'K', 'L', 'Story showdown']]) +
      '</div><p>Press the accelerator just as GO appears for a quick launch. Hold the centre through fast bends to earn extra boost. Rivals can pass through each other. In a police heat, steer around KSS units and keep moving. A peer race pauses for both drivers, three times a race.</p>' +
      '<p class="credit">Free-roam streets and buildings: map data © OpenStreetMap contributors, ODbL 1.0. 3D rendering: three.js, MIT licence. The Kassie Street Squad and all people in the story are fictional.</p>',
  )
// The town courses of the open world. The purse is what a win pays on Pro; how hard, and which way to race, is asked at
// the start (raceday.js). Freeway races start from the job board there.
function courses() {
  const mine = createRacebook(acctStorage), at = (c) => (c.track === null ? 'sprint-' + c.id : 'track' + c.track)
  modal(
    'Gauteng sprint series',
    'Choose course',
    sprints
      .map((c) => {
        const k = mine.course(c.id), so = [k?.best && 'Best ' + raceTime(k.best.time), k?.medal && MEDALS[k.medal].name, k?.races && 'Won ' + k.wins + ' of ' + k.races].filter(Boolean).join(' · ')
        return `<button class="choice" id="${at(c)}" aria-pressed="${c.id === course}"><canvas width="300" height="140"></canvas><div class="trackName"><small>${c.city} · ${money(basePurse(c).purse * (heat ? 1 + HEAT : 1))} purse</small><strong>${c.name}</strong><em>${so || 'Not raced yet'}</em></div><span>${(c.metres / 1000).toFixed(2)} km</span><b>›</b></button>`
      })
      .join('') +
      `<button class="choice" id="heat" aria-pressed="${heat}"><div class="trackName"><small>Solo option · KSS is told at the start · +50% purse</small><strong>Police heat</strong></div><span>${heat ? 'On' : 'Off'}</span></button>`,
  )
  for (const c of sprints) {
    const b = $(at(c))
    preview(b.firstElementChild, skyline(c))
    b.onclick = () => {
      choose(c)
      home()
    }
  }
  $('heat').onclick = () => {
    heat = !heat
    save()
    route()
    courses()
  }
}
$('course').onclick = courses
const socket = (() => {
  const localWs = !globalThis.bridge && location.protocol === 'http:' && !!location.host
  if (!localWs) return { readyState: 3, send() {}, close() {}, onclose: null, onmessage: null }
  try {
    const wsToken = String(location.hash.slice(1) || '').replace(/[^A-Za-z0-9._~-]/g, '').slice(0, 128)
    return new WebSocket('ws://' + location.host + '/' + wsToken)
  } catch {
    return { readyState: 3, send() {}, close() {}, onclose: null, onmessage: null }
  }
})()
let ips = []
function send(m) {
  if (socket.readyState === 1) socket.send(JSON.stringify(m))
  else if (mode === 'pair' || mode === 'online')
    failed('Open the address printed by the running launcher.')
}
function failed(error) {
  home()
  modal('Direct connection', 'Race unavailable', '<p id="reason"></p>')
  $('reason').textContent = error
}
socket.onclose = () => {
  if (meshOn) { leaveOnline(); meshPill('Offline · the local launcher stopped') }
  if (mode === 'pair' || mode === 'online') failed('Local launcher stopped.')
}
socket.onmessage = (e) => {
  const m = safeJsonParse(e.data, null)
  if (!m || typeof m !== 'object' || Array.isArray(m)) return
  if (m.type === 'addresses') {
    ips = Array.isArray(m.ips) ? m.ips.filter((x) => typeof x === 'string') : []
    return
  }
  if (typeof m.type === 'string' && m.type.startsWith('mesh-')) return meshMessage(m)
  if (mode !== 'pair' && mode !== 'online') return
  switch (m.type) {
    case 'error':
      failed(m.error)
      break
    case 'invite':
      modal(
        'Waiting for driver',
        'Private invite',
        '<p>Send this one-use invite privately to your rival. Both cars launch automatically after pairing. Expires in 3 minutes.</p><textarea readonly id="invite"></textarea><button id="copy" class="action">Copy invite</button>',
      )
      $('invite').value = m.invite
      $('copy').onclick = async () => {
        $('invite').select()
        try {
          await navigator.clipboard.writeText(m.invite)
          $('copy').textContent = 'Copied'
        } catch {
          $('copy').textContent = 'Press Ctrl+C'
        }
      }
      break
    case 'paired':
      other = m.other
      id = m.track
      break
    case 'latency':
      rtt = m.rtt
      break
    case 'start':
      begin(true, m.delay)
      break
    case 'pause':
      // The other driver paused or resumed. A message that matches the state already here is ignored.
      if (!!m.on !== !!paused) pause('rival')
      break
    case 'state':
      remote = m
      received = performance.now()
      if (m.done && self.done) {
        rival = m
        results(true)
      }
      break
  }
}
function pair() {
  mode = 'pair'
  if (!ips.length) return failed('Open the local URL printed by the launcher.')
  modal(
    'Two drivers   /   Direct TLS',
    'Peer race',
    '<p>Host on an address your rival can reach. The host chooses the course: ' + esc(tracks[id].name) + '. Use 127.0.0.1 only for two windows on this device.</p><select id="ip"></select><div class="pair"><button class="action" id="host">Host race</button><button class="action" id="join">Join race</button></div>',
  )
  ips.forEach((ip) => $('ip').add(new Option(ip, ip)))
  $('host').onclick = () => {
    host = true
    const ip = $('ip').value
    modal('Host', 'Creating invite…', '')
    send({ type: 'host', ip, build: ride(), track: id })
  }
  $('join').onclick = () => {
    host = false
    modal(
      'Direct connection',
      'Join race',
      '<p>Paste an invite from someone you trust. The countdown begins on connection.</p><textarea id="code" placeholder="NFK1/…"></textarea><button id="connect" class="action">Connect & race</button>',
    )
    $('code').focus()
    $('connect').onclick = () => {
      const invite = $('code').value
      modal('Direct connection', 'Connecting…', '')
      send({ type: 'join', invite, build: ride() })
    }
  }
}
function dealer() {
  // A reward car is not for sale: what wins it, and how far along that is.
  if (prize(b.vehicle)) {
    const st = rewards.status(rewardState()).find((r) => r.vehicle === b.vehicle)
    modal('Maseko Motor Works  /  Not for sale', vehicles[b.vehicle].name,
      `<p>Nobody sells this one. ${st.how}.</p>` + row('So far', `${st.have} / ${st.want}`) + '<button class="choice" id="exit">Back</button>')
    $('exit').onclick = home
    return
  }
  const i = b.vehicle,
    price = wallet.price(i),
    short = price - wallet.cash
  modal(
    'Maseko Motor Works  /  Dealer',
    vehicles[i].name,
    `<p class="tv-about"><span>${about(i).drive}</span>${about(i).line}</p>` + figures(factory[i]) +
      row('Price', money(price)) +
      row('Your cash', money(wallet.cash)) +
      (short > 0
        ? `<p id="short">You need ${money(short)} more. Win solo sprints and story chapters to earn it.</p>`
        : `<button class="action" id="buy">Buy for ${money(price)}</button>`) +
      '<button class="choice" id="trial">Drive it for a minute first</button>' +
      '<button class="choice" id="exit">Not now</button>',
  )
  $('exit').onclick = home
  $('trial').onclick = () => testDrive(i)
  if ($('buy'))
    $('buy').onclick = () => {
      if (wallet.buy(i)) {
        chime()
        // A new car comes as it left the factory: parts tried on it in the showroom are not included.
        cameIn = null
        Object.assign(b, paidOnly(b))
        home()
        showroom.blip({ strength: 0.92, duration: 0.7, startup: true })
        wakeShowroom()
        return
      }
      home()
    }
}
// A minute in the car as it stands in the window, on the street, and back to this page (trial.js).
function testDrive(i) {
  explore(null, () => { home(); selectCar(i); dealer() }, { ...factory[i] }, null, 60)
}
// The car stands in the pound: pay for it here, or drive another and fetch it at night (courtlife.js).
function poundOffice() {
  const court = createCourt(acctStorage), i = b.vehicle, fee = court.fee(i, createWorldClock(acctStorage).total), short = fee - wallet.cash
  modal('KSS  /  The pound', vehicles[i].name,
    '<p>KSS put it on a truck and took it. It costs R600 more for every day it stands there, for ten days at most. In free roam you can also fetch it at the gate, and at night only two patrols watch it.</p>' +
      row('To pay', money(fee)) + row('Your cash', money(wallet.cash)) +
      (short > 0 ? `<p id="short">You need ${money(short)} more. Take another car so long.</p>` : `<button class="action" id="release">Pay ${money(fee)}</button>`) +
      '<button class="choice" id="other">Take another car</button><button class="choice" id="exit">Back to the garage</button>')
  $('exit').onclick = home
  $('other').onclick = () => { home(); selectCar(garaged()[0]?.vehicle ?? 0) }
  if ($('release')) $('release').onclick = () => {
    if (wallet.spend(fee, 'The pound')) { court.release(i); beep(1040) }
    home()
  }
}
// Parts on the car that are not bought yet: buy them, take them off, or go back. Never charged silently.
function checkout() {
  const list = unpaid(b), total = list.reduce((t, p) => t + p.price, 0), short = total - wallet.cash
  modal(
    'Maseko Motor Works  /  Parts',
    vehicles[b.vehicle].name,
    (measure(paidOnly(b)).index !== measure(b).index ? figures(paidOnly(b), b) : '') +
      list.map((p) => row(PART_NAMES[p.k] + ': ' + optionName(p.k, p.level), money(p.price))).join('') +
      row('Total', money(total)) +
      row('Your cash', money(wallet.cash)) +
      (short > 0
        ? `<p id="short">You need ${money(short)} more for these parts. Take them off, or win races and jobs first.</p>`
        : `<button class="action" id="buyparts">Buy for ${money(total)}</button>`) +
      '<button class="choice" id="unfit">Take them off</button><button class="choice" id="exit">Back to the garage</button>',
  )
  $('exit').onclick = home
  $('unfit').onclick = () => {
    cameIn = null
    Object.assign(b, paidOnly(b))
    home()
  }
  if ($('buyparts'))
    $('buyparts').onclick = () => {
      let ok = true
      for (const p of list) ok = shop.buy(b.vehicle, p.k, p.level, wallet).ok && ok
      cameIn = null
      if (ok) chime()
      home()
      if (ok) {
        showroom.blip({ strength: 0.88, duration: 0.6, startup: true })
        wakeShowroom()
      }
    }
}
// ---- online world ---------------------------------------------------------------------------------
// Joining publishes this machine's IP address on the public BitTorrent DHT, as any BitTorrent client
// does, so the player agrees once (kept in localStorage) before anything goes out. LAN-only play stays
// on the local Wi-Fi/hotspot with zero internet or DHT. The bridge refuses without consent: true.
const consentKey = 'need-for-kassie:online-consent:1'
let meshOn = false,
  meshPoll = 0,
  meshWorldMsg = null,
  meshStartMsg = null,
  meshLanOnly = false,
  meshOnionOnly = false,
  meshI2pOnly = false,
  meshRelay = false,
  meshTunnelFailover = false,
  meshTunnelStatus = 'off',
  meshTunnelUrl = '',
  meshTunnelHint = '',
  meshTransportMode = 'public',
  meshTransport = 'direct',
  meshOnionHops = 0,
  meshInviteTicket = '',
  meshOwnB32 = '',
  meshNetdbCount = 0,
  meshI2pStats = null,
  meshTicket = '',
  meshB32 = '',
  meshConnState = 'offline',
  meshLanRooms = [],
  meshPeers = [],
  meshMembers = [],
  meshPillClick = null,
  activeLobby = null
const meshListeners = new Set()
function meshPill(text) {
  let pill = $('mesh-pill')
  if (!pill) {
    pill = document.createElement('button')
    pill.id = 'mesh-pill'
    pill.type = 'button'
    pill.setAttribute('aria-live', 'polite')
    pill.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:60;padding:5px 12px;border:1px solid #31eac444;border-radius:14px;background:#0b1622dd;color:#9fe8ff;font:600 12px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums;letter-spacing:.04em;pointer-events:auto;cursor:pointer'
    pill.onclick = () => {
      if (typeof meshPillClick === 'function') return meshPillClick()
      goOnline(mode === 'roam')
    }
    document.body.append(pill)
  }
  pill.hidden = !text
  pill.textContent = text ?? ''
}
let meshRoom = ''
try { meshRoom = acctStorage.getItem('need-for-kassie:room:1') || '' } catch {}
let meshI2pPort = ''
try { meshI2pPort = acctStorage.getItem('need-for-kassie:i2p-port:1') || '' } catch {}
const cleanI2pUi = (v) => {
  const n = Number(String(v ?? '').trim())
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? String(n) : ''
}
// The line dropped (sleep, a new Wi-Fi network): everybody goes quiet at once. If a world that had drivers in it
// is empty for 12 s, probe LAN and look for drivers again with exponential backoff. Leaving by hand stops it.
let meshHad = false, meshAlone = 0, meshTries = 0
function meshKeep(members) {
  if (members > 0) { meshHad = true; meshAlone = 0; meshTries = 0; return }
  if (!meshHad) return
  meshAlone ||= Date.now()
  if (Date.now() - meshAlone < 12000 * 2 ** Math.min(meshTries, 3)) return
  meshTries++
  meshAlone = Date.now()
  meshConnState = 'reconnecting'
  meshPill(formatLobbyPill({
    online: true,
    state: 'reconnecting',
    room: meshRoom || null,
    lanOnly: meshLanOnly,
    onionOnly: meshOnionOnly,
    i2pOnly: meshI2pOnly,
  }))
  if (!meshI2pOnly && !meshOnionOnly) send({ type: 'mesh-lan-scan' })
  meshJoin()
}
function meshJoin() {
  meshWorldMsg = null
  meshStartMsg = null
  meshConnState = 'connecting'
  send({
    type: 'mesh-join',
    consent: true,
    ...(meshRoom.length >= 4 ? { room: meshRoom } : {}),
    ...(meshLanOnly ? { lanOnly: true } : {}),
    ...(meshOnionOnly ? { onionOnly: true } : {}),
    ...(meshI2pOnly ? { i2pOnly: true } : {}),
    ...(meshRelay && !meshLanOnly && !meshI2pOnly ? { relay: true } : {}),
    ...(meshTunnelFailover && !meshLanOnly && !meshI2pOnly ? { tunnelFailover: true } : {}),
    ...(meshTicket ? { ticket: meshTicket } : {}),
    ...(meshB32 ? { b32: meshB32 } : {}),
    ...(!meshLanOnly && meshI2pPort ? { i2pPort: Number(meshI2pPort) } : {}),
  })
}
function pushLobbyStatus() {
  activeLobby?.updateStatus?.({
    online: meshOn,
    state: meshConnState,
    transport: meshTransport,
    lanOnly: meshLanOnly,
    onionOnly: meshOnionOnly,
    i2pOnly: meshI2pOnly,
    onionHops: meshOnionHops,
    tunnelStatus: meshTunnelStatus,
    tunnelUrl: meshTunnelUrl,
    tunnelHint: meshTunnelHint,
    peers: meshPeers,
    members: meshMembers,
    i2p: meshI2pStats,
    inviteTicket: meshInviteTicket,
    ownB32: meshOwnB32,
    netdbCount: meshNetdbCount,
  })
}
function meshMessage(m) {
  if (m?.type === 'mesh-lan-rooms') {
    meshLanRooms = Array.isArray(m.rooms) ? m.rooms : []
    activeLobby?.updateLanRooms?.(meshLanRooms)
  }
  if (meshOn && m?.type === 'mesh-world') meshWorldMsg = m
  else if (meshOn && m?.type === 'mesh-start') meshStartMsg = m
  if (meshOn && m?.type === 'mesh-world') {
    meshConnState = 'online'
    meshLanOnly = !!m.lanOnly
    meshOnionOnly = !!m.onionOnly
    meshI2pOnly = !!m.i2pOnly
    meshRelay = !!m.relay
    meshTransport = m.transport ?? meshTransport
    meshOnionHops = Number(m.onionHops) || 0
    meshTunnelStatus = typeof m.tunnelStatus === 'string' ? m.tunnelStatus : 'off'
    meshTunnelUrl = typeof m.tunnelUrl === 'string' ? m.tunnelUrl : ''
    meshTunnelHint = typeof m.tunnelHint === 'string' ? m.tunnelHint : ''
    meshInviteTicket = typeof m.inviteTicket === 'string' ? m.inviteTicket : ''
    meshOwnB32 = typeof (m.i2pB32 ?? m.ownB32) === 'string' ? (m.i2pB32 ?? m.ownB32) : ''
    meshNetdbCount = Number(m.netdbCount) || 0
    meshI2pStats = m.i2p ?? null
    meshMembers = Array.isArray(m.members) ? m.members : []
    if (typeof m.room === 'string') meshRoom = cleanRoomCode(m.room)
    pushLobbyStatus()
  }
  for (const fn of meshListeners) try { fn(m) } catch {}
  if (!meshOn) return
  if (m.type === 'mesh-status') {
    meshConnState = m.state ?? (m.online ? 'online' : 'offline')
    meshLanOnly = !!m.lanOnly
    meshOnionOnly = !!m.onionOnly
    meshI2pOnly = !!m.i2pOnly
    meshRelay = !!m.relay
    meshTransport = m.transport ?? meshTransport
    meshOnionHops = Number(m.onionHops) || 0
    meshTunnelStatus = typeof m.tunnelStatus === 'string' ? m.tunnelStatus : 'off'
    meshTunnelUrl = typeof m.tunnelUrl === 'string' ? m.tunnelUrl : ''
    meshTunnelHint = typeof m.tunnelHint === 'string' ? m.tunnelHint : ''
    meshInviteTicket = typeof m.inviteTicket === 'string' ? m.inviteTicket : ''
    meshOwnB32 = typeof (m.i2pB32 ?? m.ownB32) === 'string' ? (m.i2pB32 ?? m.ownB32) : ''
    meshNetdbCount = Number(m.netdbCount) || 0
    meshI2pStats = m.i2p ?? null
    meshMembers = Array.isArray(m.members) ? m.members : []
    meshPeers = Array.isArray(m.peers) ? m.peers : []
    if (Array.isArray(m.lanRooms)) {
      meshLanRooms = m.lanRooms
      activeLobby?.updateLanRooms?.(meshLanRooms)
    }
    pushLobbyStatus()
    if (m.online) meshKeep(meshMembers.length)
  }
  if (m.type === 'mesh-world') {
    meshPill(formatLobbyPill({
      online: true,
      state: 'online',
      transport: meshTransport,
      room: m.room,
      lanOnly: !!m.lanOnly,
      onionOnly: !!m.onionOnly,
      i2pOnly: !!m.i2pOnly,
      tunnelStatus: meshTunnelStatus,
      members: m.members,
      peers: meshPeers,
      i2p: m.i2p,
      created: !!m.created,
    }))
  } else if (m.type === 'mesh-status') {
    meshPill(formatLobbyPill({
      online: !!m.online,
      state: meshConnState,
      transport: meshTransport,
      room: m.room,
      lanOnly: !!m.lanOnly,
      onionOnly: !!m.onionOnly,
      i2pOnly: !!m.i2pOnly,
      tunnelStatus: meshTunnelStatus,
      members: meshMembers,
      peers: meshPeers,
      i2p: m.i2p,
    }))
  } else if (m.type === 'mesh-kicked') meshPill('Online · a cheating driver was removed')
  else if (m.type === 'mesh-error') meshPill('Online · ' + m.message)
}
// stay: already in free roam (the U key there, netplay.js): go online without starting it again.
function joinOnline(stay = false, roomOrOpts = meshRoom, i2pPort = meshI2pPort, lanOnly = meshLanOnly) {
  if (socket.readyState !== 1) {
    if (stay) return meshPill('Online needs the running launcher')
    return failed('Online needs the running launcher. Open the address it printed.')
  }
  const opts = roomOrOpts && typeof roomOrOpts === 'object'
    ? roomOrOpts
    : { room: roomOrOpts, i2pPort, lanOnly }
  meshRoom = cleanRoomCode(opts.room ?? '')
  meshI2pPort = cleanI2pUi(opts.i2pPort ?? meshI2pPort)
  meshLanOnly = !!opts.lanOnly
  meshI2pOnly = !meshLanOnly && !!opts.i2pOnly
  meshOnionOnly = !meshLanOnly && !meshI2pOnly && !!opts.onionOnly
  meshRelay = !meshLanOnly && !meshI2pOnly && !!opts.relay
  meshTunnelFailover = !meshLanOnly && !meshI2pOnly && !!opts.tunnelFailover
  meshTunnelStatus = 'off'
  meshTunnelUrl = ''
  meshTunnelHint = ''
  meshTicket = typeof opts.ticket === 'string' ? opts.ticket.trim() : ''
  meshB32 = typeof opts.b32 === 'string' ? opts.b32.trim().toLowerCase() : ''
  meshTransportMode = opts.mode ?? (meshLanOnly ? 'lan' : meshI2pOnly ? 'i2p' : meshOnionOnly ? 'onion' : meshRoom ? 'room' : 'public')
  if (meshI2pOnly && !meshI2pPort) meshI2pPort = '7656'
  try { acctStorage.setItem('need-for-kassie:room:1', meshRoom) } catch {}
  try { acctStorage.setItem('need-for-kassie:i2p-port:1', meshI2pPort) } catch {}
  meshOn = true
  meshConnState = 'connecting'
  meshPill(formatLobbyPill({
    online: true,
    state: 'connecting',
    room: meshRoom || null,
    lanOnly: meshLanOnly,
    onionOnly: meshOnionOnly,
    i2pOnly: meshI2pOnly,
  }))
  meshHad = false
  meshAlone = meshTries = 0
  meshJoin()
  clearInterval(meshPoll)
  meshPoll = setInterval(() => meshOn && send({ type: 'mesh-status' }), 3000)
  if (!stay) explore()
}
// Free roam's listeners stay: going offline mid-drive keeps the world, and its netplay hears it went.
function leaveOnline() {
  meshOn = false
  meshConnState = 'offline'
  meshWorldMsg = null
  meshStartMsg = null
  meshMembers = []
  meshPeers = []
  meshInviteTicket = ''
  meshOwnB32 = ''
  meshNetdbCount = 0
  meshTunnelStatus = 'off'
  meshTunnelUrl = ''
  meshTunnelHint = ''
  meshTicket = ''
  meshB32 = ''
  meshI2pStats = null
  clearInterval(meshPoll)
  send({ type: 'mesh-leave' })
  meshPill(null)
  for (const fn of meshListeners) try { fn({ type: 'mesh-left' }) } catch {}
}
function goOnline(stay = false, hold = null) {
  let agreed = false
  try { agreed = acctStorage.getItem(consentKey) === 'yes' } catch {}
  if (stay && agreed) return joinOnline(stay)
  modal('Online world  /  Internet P2P, Onion & I2P', 'Drive with other players', '')
  // Asked from inside free roam (U): the question is raised over #roam-world (a later absolute section,
  // so on top; moving the overlay would trip explore()'s cover observer), and × and "Not now" only shut
  // it: back() would end the drive.
  if (stay) {
    $('overlay').style.zIndex = '5'
    hold?.(true)
  }
  const releaseHold = () => {
    activeLobby = null
    if (stay) hold?.(false)
  }
  const done = () => {
    if (overlayCleanup === releaseHold) overlayCleanup = null
    activeLobby = null
    $('overlay').hidden = true
    $('overlay').style.zIndex = ''
    $('close').onclick = back
    releaseHold()
  }
  if (stay) {
    overlayCleanup = releaseHold
    $('close').onclick = done
  } else {
    overlayCleanup = () => { activeLobby = null }
  }
  const lobby = renderLobbyPanel({
    doc: document,
    consented: agreed,
    stay,
    room: meshRoom,
    lanOnly: meshLanOnly,
    onionOnly: meshOnionOnly,
    i2pOnly: meshI2pOnly,
    transportMode: meshTransportMode,
    relay: meshRelay,
    tunnelFailover: meshTunnelFailover,
    tunnelStatus: meshTunnelStatus,
    tunnelUrl: meshTunnelUrl,
    tunnelHint: meshTunnelHint,
    i2pPort: meshI2pPort,
    lanRooms: meshLanRooms,
    inviteTicket: meshInviteTicket,
    ownB32: meshOwnB32,
    netdbCount: meshNetdbCount,
    online: meshOn,
    state: meshConnState,
    transport: meshTransport,
    members: meshMembers,
    peers: meshPeers,
    i2p: meshI2pStats,
    onScan: () => socket.readyState === 1 && send({ type: 'mesh-lan-scan' }),
    onCancel: done,
    onJoin: (payload) => {
      if (!payload.lanOnly && !payload.i2pOnly) {
        try { acctStorage.setItem(consentKey, 'yes') } catch {}
      }
      done()
      joinOnline(stay, payload)
    },
  })
  activeLobby = lobby
  if (lobby?.node) $('dialogContent').replaceChildren(lobby.node)
  if (socket.readyState === 1) send({ type: 'mesh-lan-scan' })
}
const mapSetup = createMapSetup({ root: $('garage') })
// Free roam lives in world.js, which loads on first use together with three.js and the map.
async function explore(mission = null, after = null, drive = ride(), race = null, trial = 0) {
  unlock(true)
  clear()
  const token = world
  mode = 'roam'
  modal('Gauteng  /  1:1 streets', 'Loading map…', '<p>Reading street and building tiles.</p>')
  // The loading screen stands over that dialog, which still holds Esc and Close until the world is there.
  const screen = (loader = loadingScreen(document.querySelector('main'), {
    place: race ? solo().city : 'Gauteng  /  1:1 streets',
    title: race ? solo().name : mission ? 'Story' : trial ? 'Test drive' : 'Free roam',
    path: icon(drive.vehicle), paint: paints[drive.paint], chased: !!(race?.heat || mission),
    onBack: () => $('close').click(),
  }))
  // The world covers the page with its own section. Drop this dialog as soon as that appears.
  const cover = () => {
    if (token === world && mode === 'roam' && $('roam-world')) {
      $('overlay').hidden = $('garage').hidden = true
      screen.lock()
    }
  }
  const watch = new MutationObserver(cover)
  watch.observe(document.querySelector('main'), { childList: true })
  let closed = false,
    loaded = false
  try {
    await screen.step('Starting the engine', 0.08)
    const cancelled = () => token !== world || mode !== 'roam'
    // A fresh copy may still be building its map.
    await mapSetup.ready(screen.step, cancelled)
    if (cancelled()) return watch.disconnect()
    const { openWorld } = await import('./world.js')
    if (cancelled()) return watch.disconnect()
    loaded = true
    story.hide()
    await openWorld({
      cancelled,
      progress: screen.step,
      opened: () => screen.done(),
      build: { ...drive },
      // Per-profile storage (accounts.js): free roam's saves stay with this profile.
      storage: acctStorage,
      upgrades: shop,
      tactical: tacticalShop,
      // His cars, for the garage at home and for the day the pound has one. drive: he has taken this one, so it is the one the garage opens with.
      garage: { cars: () => drivable.filter(owns).map((i) => ({ ...paidOnly(fleet[i]) })), drive: (vehicle) => { b = fleet[vehicle]; save() } },
      onBuildChange(nextBuild) {
        if (valid(nextBuild) && fleet[nextBuild.vehicle]) {
          Object.assign(fleet[nextBuild.vehicle], whole(nextBuild))
          if (b.vehicle === nextBuild.vehicle) Object.assign(b, fleet[nextBuild.vehicle])
          save()
        }
        driveControls = loadControls(acctStorage)
        previewGadget = driveControls.gadget
      },
      race,
      mission,
      trial,
      audio: audio ?? null,
      sound: () => sound,
      music: playMusic ?? null,
      musicEnabled: () => music,
      earn: (amount, label) => wallet.earn(amount, label),
      fine: (amount, label) => wallet.fine(amount, label),
      cash: () => wallet.cash,
      // Online world only: world.js draws the others (meshcars.js) and sends the player's car.
      // Always there: the U key in free roam goes online or offline (netplay.js), with the consent first.
      online: {
        send: (u) => meshOn && send({ type: 'mesh-state', u }),
        event: (ev, opts) => meshOn && send({
          type: 'mesh-world-event',
          event: ev,
          ...(opts?.to ? { to: opts.to } : {}),
          ...(opts?.echo !== undefined ? { echo: opts.echo } : {}),
        }),
        on: (fn) => {
          meshListeners.add(fn)
          if (meshOn) {
            if (meshStartMsg) try { fn(meshStartMsg) } catch {}
            if (meshWorldMsg) try { fn(meshWorldMsg) } catch {}
          }
        },
        off: (fn) => meshListeners.delete(fn),
        get active() { return meshOn },
        get state() { return meshConnState },
        get room() { return meshRoom },
        get lanOnly() { return meshLanOnly },
        get onionOnly() { return meshOnionOnly },
        get i2pOnly() { return meshI2pOnly },
        get relay() { return meshRelay },
        get tunnelFailover() { return meshTunnelFailover },
        get tunnelStatus() { return meshTunnelStatus },
        get tunnelUrl() { return meshTunnelUrl },
        get tunnelHint() { return meshTunnelHint },
        get transport() { return meshTransport },
        get onionHops() { return meshOnionHops },
        get inviteTicket() { return meshInviteTicket },
        get ownB32() { return meshOwnB32 },
        get i2pB32() { return meshOwnB32 },
        get netdbCount() { return meshNetdbCount },
        get i2p() { return meshI2pStats },
        get lanRooms() { return meshLanRooms },
        get peers() { return meshPeers },
        get members() { return meshMembers },
        lanScan: () => socket.readyState === 1 && send({ type: 'mesh-lan-scan' }),
        startTunnel: () => socket.readyState === 1 && send({ type: 'mesh-tunnel-start' }),
        stopTunnel: () => socket.readyState === 1 && send({ type: 'mesh-tunnel-stop' }),
        joinRoom: ({
          mode,
          room = meshRoom,
          ticket = '',
          b32 = '',
          lanOnly = meshLanOnly,
          onionOnly = meshOnionOnly,
          i2pOnly = meshI2pOnly,
          relay = meshRelay,
          tunnelFailover = meshTunnelFailover,
          i2pPort = meshI2pPort,
        } = {}) => joinOnline(true, { mode, room, ticket, b32, lanOnly, onionOnly, i2pOnly, relay, tunnelFailover, i2pPort }),
        leave: () => leaveOnline(),
        setRoom(code) { meshRoom = cleanRoomCode(code); try { acctStorage.setItem('need-for-kassie:room:1', meshRoom) } catch {} },
        get i2pPort() { return meshI2pPort },
        setI2pPort(port) { meshI2pPort = cleanI2pUi(port); try { acctStorage.setItem('need-for-kassie:i2p-port:1', meshI2pPort) } catch {} },
        onPillClick: (fn) => { meshPillClick = typeof fn === 'function' ? fn : null },
        toggle: (hold) => (meshOn ? leaveOnline() : goOnline(true, hold)),
      },
      exit: (result) => {
        if (closed || token !== world) return
        closed = true
        meshPillClick = null
        if (meshOn) leaveOnline()
        watch.disconnect()
        if (!after) return home()
        clear()
        mode = 'story'
        $('garage').hidden = true
        after(result ?? {})
      },
    })
    if (!closed) cover()
    watch.disconnect()
  } catch (e) {
    watch.disconnect()
    if (closed || token !== world) return
    closed = true
    if (meshOn) leaveOnline() // no world to drive in: off the DHT too
    $('roam-world')?.remove()
    home()
    modal('Free roam', 'Map unavailable', '<p id="reason"></p>')
    $('reason').textContent =
      (loaded || e?.map) && e?.message
        ? e.message
        : 'The Gauteng street map or the 3D engine is missing from this copy. Rebuild the map tiles, then try again.'
  }
}
$('race').onclick = () => {
  unlock()
  if (unit) return
  if (!owns(b.vehicle)) return dealer()
  if (pounded(b.vehicle)) return poundOffice()
  if (unpaid(b).length) return checkout()
  // Solo is the chosen course on the real streets of the open world, rivals, traffic and all (sprints.js);
  // the panel there says what it pays, and the player stays in free roam after the finish.
  kind === 'multi' ? pair() : kind === 'roam' ? explore() : kind === 'online' ? goOnline() : explore(null, null, ride(), { id: course, track: solo().track, heat })
}
function begin(net, delay, chapter = null) {
  mode = net ? 'online' : 'solo'
  pauses = { mine: 0, theirs: 0 }
  clearTimeout(pauseTimer)
  // A story chapter: pace, police and, for the voice lines, the chapter it is.
  quest = chapter
  d = ride()
  pace = chapter?.pace ?? 61
  units = patrol(net ? 0 : chapter ? chapter.police : heat ? 4 : 0, tracks[id])
  tune(units.length ? 2 : 0)
  if (!net) other = { ...factory[drivable[(drivable.indexOf(d.vehicle) + 1) % drivable.length]], paint: d.paint === 4 ? 6 : 4, glow: 7 }
  $('feedback').textContent = ''
  launchKey = -Infinity
  cue = 4
  $('overlay').hidden = $('garage').hidden = true
  $('drive').hidden = false
  self = car(net && !host ? 2.65 : -2.65)
  rival = car(-self.x)
  remote = null
  paused = 0
  launched = false
  firstFinish = 0
  start = performance.now() + delay
  last = nextSend = start
  keys.clear()
  animation = requestAnimationFrame(frame)
}
// A peer race pauses for both drivers: peer.mjs passes { type: 'pause', on } between them. Each driver
// has PAUSES a race, each at most PAUSE_SECONDS, and either driver may resume.
const PAUSES = 3, PAUSE_SECONDS = 60
let pauses = { mine: 0, theirs: 0 }, pauseTimer = 0
// by: 'me' (Esc, the buttons), 'rival' (a message from the other driver) or 'timer' (the time limit).
function pause(by = 'me') {
  const net = mode === 'online'
  if (paused) {
    cancelAnimationFrame(animation)
    const gap = performance.now() - paused
    start += gap
    last += gap
    if (net) nextSend += gap
    paused = 0
    clearTimeout(pauseTimer)
    if (net && by === 'me') send({ type: 'pause', on: false })
    $('overlay').hidden = true
    animation = requestAnimationFrame(frame)
    return
  }
  if (net) {
    if (by === 'me' && pauses.mine >= PAUSES) return noPauses()
    if (by === 'rival' && pauses.theirs >= PAUSES) return // out of pauses: the race goes on
    if (by === 'me') { pauses.mine++; send({ type: 'pause', on: true }) } else pauses.theirs++
    pauseTimer = setTimeout(() => paused && pause('timer'), PAUSE_SECONDS * 1000)
  }
  cancelAnimationFrame(animation)
  paused = performance.now()
  keys.clear()
  engine(false)
  siren(false)
  const left = PAUSES - pauses.mine
  modal(
    quest ? 'Story sprint' : net ? 'Peer race' : 'Solo sprint',
    net && by === 'rival' ? 'Your rival paused' : 'Paused',
    (net ? `<p>The race is paused for both drivers. It goes on by itself after ${PAUSE_SECONDS} seconds, and either driver can resume. You have ${left} ${left === 1 ? 'pause' : 'pauses'} left.</p>` : '') +
      `<button class="action" id="resume">Resume</button><button class="choice" id="exit">${quest ? 'Back to story' : net ? 'Leave the race' : 'Return to garage'}</button>`,
  )
  $('resume').onclick = () => pause()
  $('exit').onclick = leave
}
// Esc with no pauses left: the race does not stop, so the only question is whether to leave it.
function noPauses() {
  modal('Peer race', 'No pauses left',
    `<p>You have used your ${PAUSES} pauses. The race is still running.</p><button class="action" id="resume">Keep racing</button><button class="choice" id="exit">Leave the race</button>`)
  $('resume').onclick = () => ($('overlay').hidden = true)
  $('exit').onclick = leave
}
// Rated 18+ (rating.js): until the player says they are 18 or older, this is the only screen.
let gated = !adult()
function ageGate() {
  modal('Rated ' + RATED, 'Are you 18 or older?',
    '<p>Need for Kassie is for adults. It has ' + esc(CONTAINS.join(', ')) + '.</p>' +
    '<button class="action" id="age-adult">I am 18 or older</button><button class="choice" id="age-minor">I am under 18</button>')
  // Behind the question the garage takes no clicks, focus or keys.
  $('close').hidden = true
  $('garage').inert = true
  $('age-adult').onclick = () => {
    confirmAge()
    gated = false
    $('close').hidden = false
    $('garage').inert = false
    $('overlay').hidden = true
    adsQuestion()
  }
  $('age-minor').onclick = () => {
    $('dialogContent').innerHTML = '<p>Sorry. Need for Kassie is rated ' + esc(RATED) + ' and is for adults only.</p>'
  }
  $('age-adult').focus()
}
// Brand adverts from ad networks (adnetwork.js: Anzu, Gadsme, Adverty, Frameplay): asked once, after the age
// question, whenever at least one SDK is installed under public/vendor/<id>/. Without a yes nothing loads.
async function adsQuestion() {
  if (globalThis.bridge) return
  try { if (localStorage.getItem(ADS_KEY)) return } catch { return }
  const hits = await Promise.all(NETWORK_ORDER.map((id) => fetch(`vendor/${id}/${id === 'anzu' ? 'anzu' : 'config'}.json`, { cache: 'no-store' }).then((r) => r.status === 200, () => false)))
  if (!hits.some(Boolean) || gated || !$('overlay').hidden || mode !== 'garage') return
  modal('Adverts', ADS_CONSENT.title,
    '<p>' + esc(ADS_CONSENT.text) + '</p><button class="action" id="ads-yes">' + esc(ADS_CONSENT.yes) + '</button><button class="choice" id="ads-no">' + esc(ADS_CONSENT.no) + '</button>')
  const answer = (v) => { try { localStorage.setItem(ADS_KEY, v) } catch {} $('overlay').hidden = true }
  $('ads-yes').onclick = () => answer('on')
  $('ads-no').onclick = () => answer('off')
}
function back() {
  if (gated) return
  if (mode === 'online' && !paused && !$('overlay').hidden) return ($('overlay').hidden = true) // the no-pauses question
  if (mode === 'solo' || mode === 'online') pause()
  else home()
}
$('close').onclick = back
window.onblur = () => {
  keys.clear()
  if (spaceRevving || showroom.revving) stopShowroomRev()
}
// Keep the garage save (builds, records, settings) current when the page goes away.
window.addEventListener('pagehide', () => leaving || save())
document.addEventListener('visibilitychange', () => {
  if (document.hidden && !leaving) save()
  if (document.hidden) silenceShowroom()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'solo' && !paused) pause()
})
window.onkeydown = (e) => {
  // The open world reads its own keys, including Esc. Only the shared toggles stay here.
  const roaming = mode === 'roam' && $('roam-world')
  if (e.code === 'Escape' && !e.repeat && !roaming) return back()
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
  if (mode === 'garage' && isArrow(e.code)) {
    e.preventDefault()
    if (!$('overlay').hidden) return void navigate($('overlay'), e.code)
    const on = document.activeElement, side = e.code === 'ArrowLeft' ? 0 : 1
    // On a part's row left and right change the part; elsewhere on the page they change the car.
    if (on?.closest('aside')) {
      const ends = on.querySelectorAll('b')
      if (/Left|Right/.test(e.code) && ends.length === 2) ends[side].click()
      else navigate(document.querySelector('aside'), e.code)
      return
    }
    if (/Up|Down/.test(e.code)) return void navigate($('garage'), e.code)
    const cards = [...$('fleet').querySelectorAll('.fleet-rail button')]
    cards[cards.findIndex((c) => c.getAttribute('aria-pressed') === 'true') + (side ? 1 : -1)]?.click()
    return
  }
  if (mode === 'garage' && $('overlay').hidden && !gated && e.code === 'Space' && !e.repeat) {
    const tag = document.activeElement?.tagName
    if (!['BUTTON', 'INPUT', 'TEXTAREA', 'SELECT', 'A'].includes(tag)) {
      e.preventDefault()
      spaceRevving = true
      startShowroomRev()
      return
    }
  }
  if (mode === 'garage' && $('overlay').hidden && /^Digit[1-9]$/.test(e.code))
    selectCar(drivable[Number(e.code.slice(-1)) - 1])
  if (!gated && !(roaming && $('rw-panel')?.hidden === false)) {
    if (e.code === 'KeyO' && !e.repeat) $('next-track').click()
    if (e.code === 'KeyP' && !e.repeat) $('music').click()
    if (e.code === 'KeyM' && !e.repeat) $('audio').click()
    if (e.code === 'KeyF' && !e.repeat) $('full').click()
  }
  if (!['online', 'solo'].includes(mode) || paused) return
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
  if (!e.repeat && (e.code === 'KeyW' || e.code === 'ArrowUp')) launchKey = performance.now() - start
  keys.add(e.code)
}
window.onkeyup = (e) => {
  keys.delete(e.code)
  if (e.code === 'Space' && spaceRevving) {
    spaceRevving = false
    stopShowroomRev()
  }
}
function results(net) {
  const win = self.done && !self.busted && (!rival.done || self.time < rival.time)
  stage?.event(self.busted ? 'busted' : win ? 'job-won' : 'job-lost')
  if (quest) {
    // The chapter screen reports a story sprint and pays its prize.
    const seconds = self.done ? self.time : undefined
    if (quest.chapter) {
      stage?.event(win ? 'story-won' : 'story-lost', { id: quest.chapter.id })
      // The last chapter won is the end of the story: the epilogue closes on it.
      if (win && quest.chapter === CHAPTERS.at(-1)) stage?.event('story-epilogue')
      // The last chapter of Act II (the old Season 2) closes its season.
      else if (win && quest.chapter === CHAPTERS[15]) stage?.event('season-epilogue')
    }
    clear(true)
    mode = 'story'
    beep(win ? 1040 : 290)
    // A bust goes to the story too: at the first race it can go to court (saga.js courtCase). stars: the
    // raid units that joined the chase; top: all of the raid's units.
    const bust = self.busted ? { busted: true, stars: units.filter((u) => u.mode !== 'wait').length, top: units.length, world: false } : null
    return story.finish(win, seconds, bust)
  }
  const pb = !net && self.done && (!best()[id] || self.time < best()[id])
  if (pb) {
    best()[id] = self.time
    save()
    stage?.event('new-best')
  }
  // What the story's race parts and season pass add to it (legacy.js).
  const { pay, why } = net || self.busted ? { pay: 0, why: '' } : purseOf(acctStorage, purse(id, win, units.length > 0), win)
  if (pay) wallet.earn(pay, tracks[id].name + (win ? ' win' : ' start fee'))
  if (net)
    setTimeout(() => {
      if (mode === 'result') send({ type: 'stop' })
    }, 1500)
  mode = 'result'
  engine(false, true)
  siren(false)
  tune(0)
  beep(win ? 1040 : 290)
  modal(
    tracks[id].name + '   /   ' + (net ? 'Peer race' : units.length ? 'Police heat' : 'Solo sprint'),
    // A peer race can end with this driver never finishing: that is a DNF, not second place.
    self.busted ? 'Pulled over' : win ? 'Victory' : !self.done ? 'DNF' : self.time === rival.time ? 'Tie' : 'Second place',
    row(
      pb ? 'You  •  Personal best' : 'You',
      self.busted ? 'Stopped by KSS' : self.done ? clock(self.time) : 'DNF',
    ) +
      row(net ? 'Peer' : 'Rival', rival.done ? clock(rival.time) : self.busted ? 'Still racing' : 'DNF') +
      (net
        ? ''
        : self.busted
          ? row('Purse', 'Forfeited')
          : row((win ? 'Purse' : 'Start fee') + (why ? '  •  ' + why : ''), '<span id="pay">+' + money(pay) + '</span>')) +
      (self.busted ? '<p>KSS units boxed you in. Keep moving when one is close.</p>' : '') +
      '<button class="action" id="again">' +
      (net ? 'New pairing' : 'Race again') +
      '</button><button class="choice" id="exit">Return to garage</button>',
  )
  $('exit').onclick = home
  $('again').onclick = () => {
    home()
    $('race').click()
  }
}
const down = (...ks) => ks.some((k) => keys.has(k))
const sprintInput = { gas: false, brake: false, dir: 0, boost: false }
function frame(now) {
  const net = mode === 'online'
  if ((!net && mode !== 'solo') || paused) return
  const track = tracks[id],
    elapsed = (now - start) / 1000
  const input = sprintInput
  input.gas = down('KeyW', 'ArrowUp')
  input.brake = down('KeyS', 'ArrowDown')
  input.dir = +down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
  input.boost = down('ShiftLeft', 'ShiftRight', 'Space')
  self.brake = input.brake
  if (elapsed < 0 && Math.ceil(-elapsed) < cue) {
    cue = Math.ceil(-elapsed)
    beep(430)
  }
  if (elapsed >= 0) {
    // Made at the first race frame, so free roam alone does not load the effects twice.
    soundStage()
    // The scanner bought in free roam, and the street name, carry into the sprints. Read once a race.
    if (stage && !launched) {
      try { const street = createReputation(acctStorage); stage.rep = street.level } catch {}
    }
    if (input.gas && elapsed < 0.35 && launchKey >= -180 && launchKey <= 300) self.launch = true
    if (!launched) {
      beep(910)
      launched = true
      // The chapter opens with a voice: the foe's taunt in a showdown, the chapter's own line.
      if (quest?.chapter) stage?.event(quest.chapter.foe ? 'foe-taunt' : 'story-intro', quest.chapter.foe ? { foe: quest.chapter.foe } : { id: quest.chapter.id })
    }
    let dt = Math.min((now - last) / 1000, 5)
    if (now - last > 5000 && net) return failed('Race interrupted. Keep both race windows active.')
    last = now
    while (dt > 0) {
      const slice = Math.min(dt, 1 / 120)
      step(self, track, d, input, slice)
      if (units.length) pursue(units, self, track, d, slice)
      if (!net) pacer(rival, track, slice, pace, other)
      dt -= slice
    }
    if (net) {
      if (now >= nextSend || (self.done && !self.sent)) {
        send({ ...self, type: 'state' })
        nextSend = self.done ? Infinity : now + 32
        self.sent = self.done
      }
      if (remote) {
        const ahead = clamp((now - received + rtt / 2) / 1000, 0, 0.14)
        rival = {
          ...remote,
          z: Math.min(track.length, remote.z + (remote.done ? 0 : remote.v * ahead)),
        }
      }
    }
    if ((self.done || rival.done) && !firstFinish) firstFinish = now
    if (
      self.busted ||
      (self.done && rival.done) ||
      (firstFinish && (net || self.done) && now - firstFinish > 15000)
    )
      return results(net)
    engine(!self.done)
    if (units.length) siren(self.lit > 0 && !self.done)
    // The stage stays live across the line: a sprint can wait up to fifteen seconds for the rival
    // or the peer, and muting it there would cut the sting and the voice off at the finish.
    stage?.frame({ on: sound, heat: units.length ? (self.lit > 0 ? 2 : 0.5) : 0, speed: self.v, near: self.lit > 0, seen: self.lit > 0, skid: 0, dt: 1 / 60 })
    if (quest?.chapter) story.during(quest.chapter, { time: elapsed, lead: self.z - rival.z, progress: self.z / track.length, units: self.lit > 0 ? 1 : 0, hit: !!self.hit, over: !!self.done, quiet: (stage?.busy ?? 0) <= 0 })
    if (self.hit && !wasHit) stage?.event('crash', { strength: 5 })
    wasHit = !!self.hit
    const drive = Math.round(clamp(self.v / 80 + (self.fire ? 0.25 : 0), 0, 1) * 4) / 4
    if (drive !== level && !self.done) playMusic?.(musicOn(), (level = drive))
  }
  const message =
    elapsed < 0.9 || self.done
      ? ''
      : self.launch && elapsed < 2.2
        ? 'QUICK LAUNCH'
        : self.heat > 0.05
          ? 'KEEP MOVING'
          : self.line
          ? 'CLEAN LINE  +  BOOST'
          : ''
  if ($('feedback').textContent !== message) $('feedback').textContent = message
  draw($('view'), track, id, self, rival, d, other, elapsed, rtt, net, units)
  animation = requestAnimationFrame(frame)
}
const story = campaign({
  race(track, police, speed, chapter = null) {
    id = track
    begin(false, 3400, { police, pace: speed, chapter })
  },
  roam: (mission, vehicle) =>
    explore(mission, (r) => story.finish(!!r.completed, r.seconds, r.busted ? { busted: true, stars: r.stars ?? 0, top: r.top ?? 8, world: true } : null), fleet[vehicle] ? paidOnly(fleet[vehicle]) : ride()),
  exit: home,
  // Cut-scene lines are voiced through the sound stage; it returns the clip's length so the line holds.
  voice: (id) => {
    const seconds = soundStage()?.scene?.(id)
    if (seconds) playMusic?.duck(seconds)
    return seconds
  },
})
// Read-only snapshot for the scripted browser checks in tests/play.py.
window.kassieProbe = () => ({
  mode,
  track: id,
  account: accountManager.active()?.name ?? null,
  accounts: accountManager.list().map((a) => a.name),
  cash: wallet.cash,
  car: d.vehicle,
  ...(self
    ? { x: self.x, z: self.z, v: self.v, heat: self.heat ?? 0, busted: !!self.busted, done: self.done }
    : {}),
  units: units.map(({ x, z, mode }) => ({ x, z, mode })),
})
update()
audioIcon()
route()
document.fonts.ready.then(() => garage($('bay')))
if (gated) ageGate()
else adsQuestion()
startMusic()
$('boot').classList.add('out')
setTimeout(() => $('boot').remove(), 600)

// This copy's version, and whether a newer one is out on the project's GitHub releases: play.mjs asks
// GitHub once at start (online.mjs) and answers /version.json. Asked again while its check is running.
;(async () => {
  const say = { current: 'up to date', development: 'development build', 'no-release': 'no release yet', offline: 'offline' }
  for (let i = 0; i < 4; i++) {
    const v = await fetch('/version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    if (!v?.version) return
    const note = v.state === 'outdated' ? `v${v.latest} is out on GitHub` : say[v.state]
    $('version').textContent = 'v' + v.version + (note ? '  ·  ' + note : '')
    $('version').classList.toggle('outdated', v.state === 'outdated')
    if (v.state === 'outdated' && typeof v.url === 'string' && /^https?:\/\//i.test(v.url)) $('version').title = v.url
    if (v.state !== 'checking') return
    await new Promise((r) => setTimeout(r, 4000))
  }
})()

