// Real-world South African systems & driving control preferences. Pure logic, zero three.js,
// so every rule is unit-testable under Node. All ministries, gantry tags and pitstops are fictional.

import { GADGET_IDS } from './tactical.js'

const { floor, max, min, hypot, round } = Math

// ---- load-shedding schedule --------------------------------------------------------------------
// Cycles Gauteng power cuts across the 24-hour game clock when set to 'auto', or forces a stage.
// Stage 0 = grid healthy; 2/4/6 = progressively longer outage blocks and higher blackout job bonuses.
export const LOAD_SHEDDING = {
  0: { stage: 0, label: 'Grid OK', bonus: 1, slots: [] },
  2: { stage: 2, label: 'Stage 2', bonus: 1.15, slots: [[18, 20], [2, 4]] },
  4: { stage: 4, label: 'Stage 4', bonus: 1.25, slots: [[17, 20], [22, 1], [6, 8]] },
  6: { stage: 6, label: 'Stage 6', bonus: 1.4, slots: [[16, 20], [21, 1], [4, 8], [11, 13]] },
}
export const SHED_MODES = ['auto', 'off', '2', '4', '6']

export function shedStageAt(mode = 'auto', hour = 12, day = 0) {
  if (mode === 'off') return 0
  if (mode === '2' || mode === '4' || mode === '6') return Number(mode)
  // Auto rotates gently with the day/clock so evenings feel authentically unpredictable.
  const h = ((hour % 24) + 24) % 24
  const slot = (floor(absDay(day)) + (h >= 16 && h < 23 ? 1 : 0)) % 4
  return [0, 2, 4, 2][slot]
}
const absDay = (d) => (Number.isFinite(d) ? Math.abs(d) : 0)

function inSlot(hour, [a, b]) {
  const h = ((hour % 24) + 24) % 24
  return a < b ? h >= a && h < b : h >= a || h < b
}

export function isShedding(stage, hour) {
  const info = LOAD_SHEDDING[stage]
  if (!info || !info.slots.length) return false
  return info.slots.some((slot) => inSlot(hour, slot))
}

let liveGrid = null
export function bindGrid(grid) { liveGrid = grid ?? null }
export const activeGrid = () => liveGrid

export function gridStatus(mode = 'auto', hour = 12, { day = 0, forced = false, grid = null, x = null, z = null, block = null } = {}) {
  if (forced) return { stage: 6, dark: true, bonus: LOAD_SHEDDING[6].bonus, label: 'Stage 6 · Outage' }
  const g = grid ?? liveGrid
  if (g && typeof g.off === 'function') {
    const b = Number.isInteger(block) ? block : Number.isFinite(x) && Number.isFinite(z) && typeof g.blockAt === 'function' ? g.blockAt(x, z) : 0
    const stage = g.stage ?? 0
    const dark = !!g.off(b)
    const real = typeof g.real === 'function' ? !!g.real(b) : dark
    const info = LOAD_SHEDDING[stage] ?? LOAD_SHEDDING[0]
    const outage = typeof g.outage === 'function' ? g.outage(b) : null
    return {
      stage,
      dark,
      real,
      block: b,
      outage,
      bonus: dark && real ? info.bonus : 1,
      label: dark ? `${info.label} · Block ${b + 1} · Lights out` : stage > 0 ? `${info.label} · Block ${b + 1} · On` : 'Grid OK',
    }
  }
  const stage = shedStageAt(mode, hour, day)
  const dark = stage > 0 && isShedding(stage, hour)
  const info = LOAD_SHEDDING[stage] ?? LOAD_SHEDDING[0]
  return {
    stage,
    dark,
    bonus: dark ? info.bonus : 1,
    label: dark ? `${info.label} · Lights out` : stage > 0 ? `${info.label} · On` : 'Grid OK',
  }
}

// ---- South African provincial plates -----------------------------------------------------------
export const PROVINCES = {
  GP: 'Gauteng',
  WC: 'Western Cape',
  ZN: 'KwaZulu-Natal',
  MP: 'Mpumalanga',
  NW: 'North West',
  EC: 'Eastern Cape',
  FS: 'Free State',
  LP: 'Limpopo',
  NC: 'Northern Cape',
}
export const PROVINCE_CODES = Object.keys(PROVINCES)

export function cleanPlate(text = '') {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 8)
}

export function formatPlate(prov = 'GP', custom = '', vehicle = 0) {
  const p = PROVINCES[prov] ? prov : 'GP'
  const tag = cleanPlate(custom)
  if (tag) return `${tag} ${p}`
  return (vehicle === 2 || vehicle === 7 ? 'RK 07 ' : 'KX 24 FT ') + p
}

// ---- Gauteng e-toll / gantry checkpoints -------------------------------------------------------
// The open-road gantries and toll plazas that stand on the map (public/map/barriers.json, from OpenStreetMap),
// under their own names: the gantries are called after birds. at: [lat, lon] of each lane or carriageway surveyed.
// The gantries stopped charging in 2024; here they still do, and the fees are the game's own.
export const TOLLS = [
  { id: 'barbet', name: 'Barbet Gantry', fee: 18, at: [[-25.7561,28.27451],[-25.7561,28.2745]] },
  { id: 'bee-eater', name: 'Bee-Eater Gantry', fee: 22, at: [[-26.17831,28.29591],[-26.16738,28.38464]] },
  { id: 'blouvalk', name: 'Blouvalk Gantry', fee: 10, at: [[-26.03643,28.0442]] },
  { id: 'blue-crane', name: 'Blue-Crane Gantry', fee: 8, at: [[-25.95302,28.25688],[-25.95301,28.25686]] },
  { id: 'carousel-plaza', name: 'Carousel Plaza', fee: 22, at: [[-25.32308,28.298]] },
  { id: 'dalpark-plaza', name: 'Dalpark Plaza', fee: 19, at: [[-26.25618,28.32767],[-26.25642,28.32761]] },
  { id: 'de-hoek-plaza', name: 'De Hoek Plaza', fee: 35, at: [[-26.66393,28.38992],[-26.66396,28.38973],[-26.66392,28.39005],[-26.66399,28.38956]] },
  { id: 'denne-plaza', name: 'Denne Plaza', fee: 43, at: [[-26.26745,28.36194],[-26.26751,28.36071],[-26.26746,28.36074],[-26.26748,28.36191]] },
  { id: 'diamond-hill-plaza', name: 'Diamond Hill Plaza', fee: 19, at: [[-25.79793,28.55042],[-25.79817,28.55038]] },
  { id: 'donkerhoek-plaza', name: 'Donkerhoek Plaza', fee: 37, at: [[-25.77368,28.43301],[-25.77195,28.43253]] },
  { id: 'doornpoort-plaza', name: 'Doornpoort Plaza', fee: 29, at: [[-25.64343,28.25373],[-25.64365,28.25373],[-25.64336,28.25372],[-25.64328,28.25372],[-25.64318,28.25372]] },
  { id: 'doornpoort-ramp-plaza', name: 'Doornpoort Ramp Plaza', fee: 12, at: [[-25.64202,28.24276]] },
  { id: 'dr-swanepoel-ramp-plaza', name: 'Dr. Swanepoel Ramp Plaza', fee: 12, at: [[-25.64492,28.24663]] },
  { id: 'fiscal', name: 'Fiscal Gantry', fee: 23, at: [[-26.19818,27.95239]] },
  { id: 'gosforth-plaza', name: 'Gosforth Plaza', fee: 21, at: [[-26.25142,28.14009],[-26.25126,28.14293],[-26.24799,28.15824],[-26.24847,28.15834],[-26.24814,28.15827],[-26.24872,28.15839]] },
  { id: 'grasmere-plaza', name: 'Grasmere Plaza', fee: 51, at: [[-26.41151,27.88395],[-26.41162,27.88414],[-26.41137,27.88374],[-26.41176,27.88437],[-26.41711,27.88075],[-26.41561,27.87982]] },
  { id: 'gull', name: 'Gull Gantry', fee: 21, at: [[-26.17761,28.22047]] },
  { id: 'hadeda', name: 'Hadeda Gantry', fee: 18, at: [[-25.82037,28.239],[-25.82038,28.23899]] },
  { id: 'hammanskraal-plaza', name: 'Hammanskraal Plaza', fee: 38, at: [[-25.40414,28.29715],[-25.40404,28.29875]] },
  { id: 'heron', name: 'Heron Gantry', fee: 12, at: [[-25.92236,28.26153],[-25.92233,28.26152]] },
  { id: 'hornbill', name: 'Hornbill Gantry', fee: 14, at: [[-26.1286,28.22886],[-26.1286,28.22886]] },
  { id: 'ibis', name: 'Ibis Gantry', fee: 8, at: [[-26.09258,28.11717],[-26.0926,28.11715]] },
  { id: 'ihobe', name: 'Ihobe Gantry', fee: 18, at: [[-25.97022,28.12929]] },
  { id: 'ilanda', name: 'Ilanda Gantry', fee: 21, at: [[-26.17287,28.25997],[-26.17287,28.25997]] },
  { id: 'ilowo', name: 'Ilowo Gantry', fee: 11, at: [[-26.26812,27.95002],[-26.26812,27.95002]] },
  { id: 'indlazi', name: 'Indlazi Gantry', fee: 9, at: [[-25.84427,28.23028],[-25.84427,28.23028]] },
  { id: 'inolazi', name: 'Inolazi Gantry', fee: 19, at: [[-25.84793,28.22881],[-25.84796,28.2288]] },
  { id: 'ivusi', name: 'Ivusi Gantry', fee: 16, at: [[-25.89785,28.1633]] },
  { id: 'kiewiet', name: 'Kiewiet Gantry', fee: 9, at: [[-26.11562,28.13257],[-26.1156,28.13255]] },
  { id: 'king-fisher', name: 'King Fisher Gantry', fee: 14, at: [[-26.13137,27.93848],[-26.13137,27.93848]] },
  { id: 'kiwikkie', name: 'Kiwikkie Gantry', fee: 12, at: [[-26.15252,28.13229],[-26.15253,28.13227]] },
  { id: 'leeba', name: 'Leeba Gantry', fee: 18, at: [[-26.06195,28.10735],[-26.06195,28.10735]] },
  { id: 'lekgeaba', name: 'Lekgeaba Gantry', fee: 10, at: [[-26.25879,28.11464],[-26.25879,28.11464]] },
  { id: 'lenong', name: 'Lenong Gantry', fee: 23, at: [[-26.2667,28.07308],[-26.2667,28.07308]] },
  { id: 'letata', name: 'Letata Gantry', fee: 9, at: [[-25.99666,28.24985],[-25.99666,28.24984]] },
  { id: 'loerie', name: 'Loerie Gantry', fee: 23, at: [[-26.167,28.14075],[-26.167,28.14074]] },
  { id: 'maubane-plaza', name: 'Maubane Plaza', fee: 37, at: [[-25.28231,28.29919]] },
  { id: 'mossie', name: 'Mossie Gantry', fee: 19, at: [[-25.81884,28.25392],[-25.81882,28.25391]] },
  { id: 'mpshe', name: 'Mpshe Gantry', fee: 16, at: [[-26.24482,28.13494],[-26.24482,28.13494]] },
  { id: 'murrayhill-plaza', name: 'Murrayhill Plaza', fee: 18, at: [[-25.50343,28.28701],[-25.5042,28.28861]] },
  { id: 'ntsu', name: 'Ntsu Gantry', fee: 10, at: [[-25.85169,28.25144],[-25.85165,28.25142]] },
  { id: 'owl', name: 'Owl Gantry', fee: 17, at: [[-26.05953,27.98566]] },
  { id: 'oxpecker', name: 'Oxpecker Gantry', fee: 8, at: [[-26.27353,28.14942],[-26.27351,28.14941]] },
  { id: 'pelican', name: 'Pelican Gantry', fee: 17, at: [[-26.09237,27.96764],[-26.09239,27.96762]] },
  { id: 'pelindaba-plaza', name: 'Pelindaba Plaza', fee: 39, at: [[-25.77782,27.95977],[-25.77804,27.95981],[-25.778,27.95981],[-25.77786,27.95978]] },
  { id: 'phakwe', name: 'Phakwe Gantry', fee: 20, at: [[-26.2627,27.97555]] },
  { id: 'pikoko', name: 'Pikoko Gantry', fee: 9, at: [[-25.87292,28.18033]] },
  { id: 'pumulani-plaza', name: 'Pumulani Plaza', fee: 18, at: [[-25.6394,28.27528],[-25.63944,28.27568]] },
  { id: 'quaga-plaza', name: 'Quaga Plaza', fee: 55, at: [[-25.74932,28.11489],[-25.74923,28.11488]] },
  { id: 'rooivink', name: 'Rooivink Gantry', fee: 11, at: [[-26.22226,28.12784],[-26.22224,28.12783]] },
  { id: 'starling', name: 'Starling Gantry', fee: 9, at: [[-26.18737,28.13402],[-26.18737,28.13402]] },
  { id: 'stork', name: 'Stork Gantry', fee: 8, at: [[-26.23895,27.9615]] },
  { id: 'stormvoe-l-plaza', name: 'Stormvoël Plaza', fee: 40, at: [[-25.7128,28.26635],[-25.71244,28.26502]] },
  { id: 'sunbird', name: 'Sunbird Gantry', fee: 19, at: [[-26.03662,28.10747]] },
  { id: 'swael', name: 'Swael Gantry', fee: 9, at: [[-26.04313,28.27519],[-26.04312,28.27516]] },
  { id: 'swan', name: 'Swan Gantry', fee: 16, at: [[-26.14463,28.21968]] },
  { id: 'tarentaal', name: 'Tarentaal Gantry', fee: 12, at: [[-26.04076,28.07688],[-26.04077,28.07688]] },
  { id: 'thaba', name: 'Thaba Gantry', fee: 11, at: [[-26.26955,28.04939],[-26.26955,28.04939]] },
  { id: 'ukhozi', name: 'Ukhozi Gantry', fee: 8, at: [[-26.17674,27.94525],[-26.17672,27.94524]] },
  { id: 'wallmansthal-plaza', name: 'Wallmansthal Plaza', fee: 40, at: [[-25.58013,28.28249],[-25.57995,28.2807]] },
  { id: 'weaver', name: 'Weaver Gantry', fee: 14, at: [[-26.16266,28.22728],[-26.16265,28.22725]] },
  { id: 'zambesi-plaza', name: 'Zambesi Plaza', fee: 25, at: [[-25.68608,28.2806],[-25.68637,28.28243]] },
]
const TOLL_REACH = 34 // metres from a surveyed point

export function createTolls(world) {
  const gates = world
    ? TOLLS.map((t) => {
        const points = t.at.map(([lat, lon]) => world(lat, lon)), [x, z] = points[0]
        return { ...t, points, x, z, last: -1e9 }
      })
    : []
  let paid = 0, dodged = 0
  return {
    gates,
    get paid() { return paid },
    get dodged() { return dodged },
    frame(clock, car, { drafting = false, platesSwapped = false, chasing = false, paidOk = true, deferred = false } = {}) {
      const news = []
      if (!gates.length) return news
      for (const g of gates) {
        if (clock - g.last < 90) continue
        if (!g.points.some(([x, z]) => hypot(car.x - x, car.z - z) <= TOLL_REACH)) continue
        g.last = clock
        const kmh = (car.speed ?? 0) * 3.6
        if (drafting || platesSwapped) {
          dodged++
          news.push({ name: 'toll-exempt', gantry: g.name, why: drafting ? 'convoy' : 'plates' })
        } else if (chasing || kmh >= 145) {
          dodged++
          news.push({ name: 'toll-dodged', gantry: g.name, fee: g.fee, kmh: round(kmh) })
        } else {
          let committed = false
          const commit = () => {
            if (!committed) {
              committed = true
              paid += g.fee
            }
          }
          if (!deferred && paidOk) commit()
          news.push({ name: 'toll-paid', gantry: g.name, fee: g.fee, paid: committed, commit })
        }
      }
      return news
    },
    reset() {
      paid = dodged = 0
      for (const g of gates) g.last = -1e9
    },
  }
}

// ---- roadside pitstops: car wash, shisanyama & quick panel fix ---------------------------------
export const PITSTOPS = {
  wash: { id: 'wash', name: 'Car wash', cost: 30, desc: 'Wipes Highveld dust off the paint' },
  kota: { id: 'kota', name: 'Shisanyama & kota', cost: 60, desc: 'Fills boost tank & resets road nerves' },
  patch: { id: 'patch', name: 'Back-street fix', cost: 120, desc: 'Mends 35% body and part wear' },
}

export function pitstopFor(kind) {
  if (kind === 'spaza' || kind === 'market') return PITSTOPS.kota
  if (kind === 'tavern' || kind === 'pub' || kind === 'club') return PITSTOPS.wash
  return PITSTOPS.patch
}

// ---- driving control & tool preferences --------------------------------------------------------
export const CONTROLS_KEY = 'need-for-kassie:controls:1'
export const GLOW_MODES = ['solid', 'pulse', 'breathe', 'rainbow', 'split']
export const GLOW_MODE_LABELS = {
  solid: 'Solid',
  pulse: 'Pulse',
  breathe: 'Breathe',
  rainbow: 'Rainbow',
  split: 'Split',
}

export const CONTROL_DEFAULTS = {
  assist: 1, // 0 raw/drift, 0.5 sport, 1 street
  steerSens: 1, // 0.7 calm, 1 standard, 1.3 sharp
  deadzone: 0.1, // 0.05 tight, 0.1 standard, 0.16 wide
  driftMode: false,
  camFov: 0, // 0 normal, 8 wide, 14 cinema
  glowMode: 'solid',
  telemetry: false,
  speedLimiter: 0, // 0 off, 60 town, 120 freeway
  plateProv: 'GP',
  plateText: '',
  loadShed: 'auto',
  gadget: 'none',
}

export function sanitiseControls(raw = {}) {
  const s = raw && typeof raw === 'object' ? raw : {}
  const num = (v, allowed, fb) => {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return fb
    const n = Number(v)
    return allowed.includes(n) ? n : fb
  }
  return {
    assist: num(s.assist, [0, 0.5, 1], CONTROL_DEFAULTS.assist),
    steerSens: num(s.steerSens, [0.7, 1, 1.3], CONTROL_DEFAULTS.steerSens),
    deadzone: num(s.deadzone, [0.05, 0.1, 0.16], CONTROL_DEFAULTS.deadzone),
    driftMode: s.driftMode === true,
    camFov: num(s.camFov, [0, 8, 14], CONTROL_DEFAULTS.camFov),
    glowMode: GLOW_MODES.includes(s.glowMode) ? s.glowMode : CONTROL_DEFAULTS.glowMode,
    telemetry: s.telemetry === true,
    speedLimiter: num(s.speedLimiter, [0, 60, 120], CONTROL_DEFAULTS.speedLimiter),
    plateProv: PROVINCES[s.plateProv] ? s.plateProv : CONTROL_DEFAULTS.plateProv,
    plateText: cleanPlate(s.plateText),
    loadShed: SHED_MODES.includes(s.loadShed) ? s.loadShed : CONTROL_DEFAULTS.loadShed,
    gadget: GADGET_IDS.includes(s.gadget) ? s.gadget : CONTROL_DEFAULTS.gadget,
  }
}

export function loadControls(storage) {
  try {
    const raw = JSON.parse(storage?.getItem?.(CONTROLS_KEY) ?? 'null')
    return sanitiseControls(raw)
  } catch {
    return { ...CONTROL_DEFAULTS }
  }
}

export function saveControls(storage, prefs) {
  try {
    storage?.setItem?.(CONTROLS_KEY, JSON.stringify(sanitiseControls(prefs)))
    return true
  } catch {
    return false
  }
}

// Compass bearing for telemetry strip.
export function compassOf(h) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
  const deg = (((h * 180) / Math.PI) % 360 + 360) % 360
  return dirs[floor((deg + 22.5) / 45) % 8]
}

// Soft speed limiter clamp for cruise-friendly city/highway driving.
export function applySpeedLimiter(gas, speedMs, limitKmh) {
  if (!(limitKmh > 0)) return gas
  const lim = limitKmh / 3.6
  if (speedMs >= lim + 0.5) return 0
  if (speedMs > lim - 1.5) return min(gas, max(0, (lim + 0.5 - speedMs) / 2))
  return gas
}
