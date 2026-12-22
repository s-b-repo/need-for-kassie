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

export function gridStatus(mode = 'auto', hour = 12, { day = 0, forced = false } = {}) {
  if (forced) return { stage: 6, dark: true, bonus: LOAD_SHEDDING[6].bonus, label: 'Stage 6 · Outage' }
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
// Representative fictional corridor checkpoints on the N1/M1/N14 around Johannesburg & Pretoria.
export const TOLLS = [
  { id: 'n1-rivonia', name: 'Rivonia Gantry', lat: -26.0545, lon: 28.0598, fee: 18 },
  { id: 'n1-midrand', name: 'Allandale Gantry', lat: -25.9998, lon: 28.1282, fee: 24 },
  { id: 'n1-centurion', name: 'Brakfontein Gantry', lat: -25.8878, lon: 28.1765, fee: 28 },
  { id: 'm1-grayston', name: 'Grayston Arch', lat: -26.1032, lon: 28.0706, fee: 14 },
  { id: 'n12-south', name: 'Uncle Charlie’s Toll', lat: -26.2564, lon: 27.9974, fee: 20 },
  { id: 'n14-krugers', name: 'Diepsloot Gantry', lat: -25.9325, lon: 28.0155, fee: 22 },
  { id: 'r21-airport', name: 'Kempton Gantry', lat: -26.1365, lon: 28.2102, fee: 32 },
]

export function createTolls(world) {
  const gates = world
    ? TOLLS.map((t) => {
        const [x, z] = world(t.lat, t.lon)
        return { ...t, x, z, last: -1e9 }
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
        if (hypot(car.x - g.x, car.z - g.z) > 42) continue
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
