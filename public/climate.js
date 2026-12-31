// The weather of the Highveld, planned a day at a time: blue mornings and a storm that builds after lunch in summer,
// dry cold and smoke in winter, mist in the low places at dawn. A day's plan comes from the date and one saved number
// and from nothing else, so the forecast is not a guess: it reads the same plan the sky will follow, and a restart does
// not change it. Pure logic: climatelife.js brings it to the street, weather.js draws it.
//
//   const sky = createClimate(storage, { now, date, random })
//     now()   hours since day 0 (worldclock.js total)     date()   the calendar day that is
//   sky.day(n)        the plan of day n: { spells, mist, haze, ice, cold, warm }, hours of that day
//                     spells: [{ from, to, kind, hail: [from, to] or null }], in order; between them it is clear
//   sky.at(t)         { kind, brew, hail, mist, haze, ice, oil, flood, degrees, spell }: kind as weather.js has it, the
//                     others 0 to 1. brew: a storm is building. oil: the first rain after a dry day lifts it off the tar.
//                     flood: how full the dips in the road are
//   sky.next(t, within, ok)     the next spell ok(spell) likes: { from, to, kind, hail } in total hours, or null
//   sky.forecast(t, hours)      [{ at, kind, hail, mist, degrees }] for the hours to come, the worst of each hour
import { season, storm, sun } from './rhythm.js'

export const CLIMATE_KEY = 'need-for-kassie:climate:1'
const { floor, min, max, sin, imul, PI } = Math
const MIN = 1 / 60 // of an hour
export const BREW = 20 * MIN // how long a storm is seen coming: 50 seconds of play
export const OIL = 2 // hours the first rain after a dry day stays greasy: five minutes of play
export const DRY = 24 // hours without rain that count as a dry day
export const FLOOD = 1 // hours the dips stay under water after a storm
export const RANK = { clear: 0, cloudy: 1, rain: 2, storm: 3, snow: 4 }
// By month: how often a day has ordinary rain in it, and the morning's and the afternoon's degrees.
const RAIN = [0.2, 0.18, 0.18, 0.13, 0.05, 0.02, 0.01, 0.02, 0.05, 0.14, 0.2, 0.2]
const COLD = [15, 14, 13, 10, 6, 3, 2, 5, 9, 12, 13, 14], WARM = [27, 26, 25, 22, 20, 17, 17, 20, 24, 25, 26, 27]
const SNOW = 0.006 // of the winter mornings: once in two winters or so
const EPS = 1e-5
const mod = (a, n) => ((a % n) + n) % n
const ramp = (t, a, b) => max(0, min(1, (t - a) / (b - a)))
// In over the first share of it, out over the last.
const swell = (t, from, to, edge) => (t <= from || t >= to ? 0 : min(1, (t - from) / edge, (to - t) / edge))

export function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = imul(s ^ (s >>> 15), 1 | s)
    t = (t + imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// One day. date: its calendar day. The chance of a storm in any hour is rhythm.js storm(): the numbers below are how
// that chance is dealt out as whole storms with a beginning and an end.
export function planDay(seed, date) {
  const y = date.getFullYear(), m = date.getMonth(), r = seeded(seed ^ imul(y * 400 + m * 32 + date.getDate(), 2654435761)), when = season(date), light = sun(date)
  const spells = [], free = (a, b) => a >= 0 && b <= 24 && spells.every((s) => b <= s.from || a >= s.to)
  // Whole minutes on the clock.
  const put = (a0, b0, kind, hail = null) => { const from = Math.round(a0 * 60) / 60, to = Math.round(b0 * 60) / 60; if (to - from > 0.05 && free(from, to)) { spells.push({ from, to, kind, hail }); return true } return false }
  function thunder(from, long, chance) {
    const sure = r() < chance, at = from[0] + r() * (from[1] - from[0]), len = long[0] + r() * (long[1] - long[0]), stones = r(), when_ = r(), size = r(), tail = r()
    if (!sure || !put(at, min(24, at + len), 'storm')) return
    const s = spells.at(-1)
    // Hail: a minute to a minute and a half of play, in one storm of three, from September to April.
    if (stones < 0.34 && (m >= 8 || m <= 3)) { const a = s.from + 0.12 + when_ * max(0, s.to - s.from - 0.9); s.hail = [a, a + 0.4 + 0.2 * size] }
    put(max(0, s.from - 1.2), s.from, 'cloudy')
    if (put(s.to, min(24, s.to + 0.25 + 0.5 * tail), 'rain')) put(spells.at(-1).to, min(24, spells.at(-1).to + 0.6), 'cloudy')
  }
  const k = storm(date, 15)
  thunder([14.5, 17], [1.1, 2.3], k * 2.7)
  thunder([19.2, 21.2], [0.8, 1.3], k * 1)
  thunder([12, 12.9], [0.7, 1], k * 0.4)
  thunder([0, 10], [0.8, 1.3], k * 0.8)
  const wet = r() < RAIN[m], a = r() * 20, len = 1.2 + r() * 2.6
  if (wet && when !== 'winter' ? put(a, a + len, 'rain') : wet && put(a, a + 1, 'rain')) { put(max(0, a - 1), a, 'cloudy') }
  const frost = r() < SNOW, s0 = 3 + r() * 2
  const white = when === 'winter' && frost && put(s0, s0 + 2 + r(), 'snow')
  if (white) put(max(0, s0 - 1.5), s0, 'cloudy')
  for (let i = 0; i < 2; i++) { const from = r() * 21, to = from + 1 + r() * 2.5, grey = r() < (when === 'winter' ? 0.12 : 0.34); if (grey) put(from, to, 'cloudy') }
  spells.sort((p, q) => p.from - q.from)
  // What lies in the air and on the road when it is dry and cold.
  const calm = (from, to) => spells.every((s) => s.to <= from || s.from >= to || s.kind === 'clear'), swing = (r() - 0.5) * 6
  const dew = r(), smoke = r(), freeze = r()
  const mist = dew < (when === 'winter' ? 0.42 : when === 'summer' ? 0.08 : 0.16) && calm(light.rise - 1.6, light.rise + 1.6) ? [light.rise - 1.8, light.rise + 1.7] : null
  const haze = (when === 'winter' || m === 8) && smoke < 0.75 ? [light.set - 1, min(23.9, light.set + 4.5)] : null
  const ice = when === 'winter' && (white || freeze < 0.4) ? [2.5, 7] : null
  return { spells, mist, haze, ice, cold: COLD[m] + swing - (ice ? 4 : 0), warm: WARM[m] + swing }
}

export function createClimate(storage, { now = () => 0, date = () => new Date(), random = Math.random } = {}) {
  let seed = 0
  try {
    const s = JSON.parse(storage?.getItem(CLIMATE_KEY) ?? 'null')
    if (Number.isInteger(s?.seed) && s.seed > 0) seed = s.seed
  } catch {}
  if (!seed) {
    seed = 1 + floor(random() * 2147483646)
    try { storage?.setItem(CLIMATE_KEY, JSON.stringify({ seed })) } catch {}
  }
  const plans = new Map()
  function day(n) {
    const d = new Date(date()), today = floor(now() / 24)
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() + n - today)
    const key = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate()
    if (!plans.has(key)) { if (plans.size > 12) plans.clear(); plans.set(key, planDay(seed, d)) }
    return plans.get(key)
  }
  const spellAt = (t) => { const n = floor(t / 24), h = t - n * 24, s = day(n).spells.find((x) => h >= x.from && h < x.to); return s && shift(s, n) }
  const shift = (s, n) => ({ kind: s.kind, from: s.from + n * 24, to: s.to + n * 24, hail: s.hail && [s.hail[0] + n * 24, s.hail[1] + n * 24] })
  const wetKind = (k) => k === 'rain' || k === 'storm'
  // The spells of the hours before t, the last first.
  function before(t, hours, ok) {
    const out = []
    for (let n = floor(t / 24); n >= floor((t - hours) / 24); n--) for (const s of day(n).spells.toReversed()) { const x = shift(s, n); if (x.from < t && x.to > t - hours && ok(x)) out.push(x) }
    return out
  }
  function next(t, within = 24, ok = () => true) {
    for (let n = floor(t / 24); n <= floor((t + within) / 24); n++) for (const s of day(n).spells) { const x = shift(s, n); if (x.from > t && x.from <= t + within && ok(x)) return x }
    return null
  }
  // How long ago this rain began when the day before it was dry, or -1.
  function firstRain(t) {
    const list = before(t, DRY + 30, (s) => wetKind(s.kind))
    if (!list.length || t >= list[0].to) return -1
    let from = list[0].from
    for (const s of list.slice(1)) { if (from - s.to < 0.02) from = s.from; else return from - s.to >= DRY ? t - from : -1 }
    return t - from
  }
  function at(t) {
    const n = floor(t / 24), h = t - n * 24, d = day(n), s = spellAt(t), kind = s?.kind ?? 'clear', coming = next(t, BREW, (x) => x.kind === 'storm'), first = wetKind(kind) ? firstRain(t) : -1
    let flood = 0
    for (const x of before(t, FLOOD + 6, (q) => q.kind === 'storm')) flood = max(flood, t < x.to ? ramp(t, x.from + 0.25, x.from + 0.7) : 1 - ramp(t, x.to + FLOOD - 0.2, x.to + FLOOD))
    return {
      kind, spell: s ?? null, flood,
      brew: coming ? 1 - (coming.from - t) / BREW : 0,
      hail: s?.hail ? swell(t, s.hail[0], s.hail[1], 0.03) : 0,
      mist: d.mist ? swell(h, d.mist[0], d.mist[1], 0.7) : 0,
      haze: d.haze ? swell(h, d.haze[0], d.haze[1], 1) : 0,
      ice: d.ice && h >= d.ice[0] && h < d.ice[1] ? 1 : 0,
      oil: first >= 0 && first < OIL ? min(1, (OIL - first) / 0.3) : 0,
      degrees: Math.round(d.cold + (d.warm - d.cold) * (0.5 + 0.5 * sin(((mod(h - 9, 24)) / 24) * 2 * PI)) - (kind === 'storm' ? 5 : kind === 'rain' ? 3 : kind === 'snow' ? 6 : 0)),
    }
  }
  function forecast(t = now(), hours = 12) {
    const out = [], first = floor(t)
    for (let i = 0; i < hours; i++) {
      const a = max(t, first + i), b = first + i + 1, n = floor(a / 24), noon = at((a + b) / 2)
      let kind = spellAt(a + EPS)?.kind ?? 'clear', hail = false
      for (const s of day(n).spells) { const x = shift(s, n); if (x.from < b - EPS && x.to > a + EPS) { if (RANK[x.kind] > RANK[kind]) kind = x.kind; if (x.hail && x.hail[0] < b && x.hail[1] > a) hail = true } }
      out.push({ at: first + i, kind, hail, mist: noon.mist > 0.3, degrees: noon.degrees })
    }
    return out
  }
  return { day, at, next, forecast, get seed() { return seed } }
}

// Concise road-hazard badge for #rw-clock / HUD pill, prioritising active acute hazards.
export function hazardBadge(state, berg = null, { ice = false, mist = 0, wetness = 0 } = {}) {
  if (!state) return berg?.warning || ''
  if (state.hail > 0.1) return 'HAIL'
  if (ice || state.ice > 0.5) return 'BLACK ICE'
  if (state.flood > 0.35) return 'FLOOD'
  if (state.oil > 0.45 && (wetness > 0.15 || state.kind === 'rain' || state.kind === 'storm')) return 'OIL'
  if (berg?.smoke > 0.3) return 'VELD SMOKE'
  if (berg?.devil > 0.35) return 'DUST DEVIL'
  if (berg?.dust > 0.28) return 'BERG WIND'
  if (mist > 0.35) return 'MIST'
  if (state.brew > 0.15 && state.kind !== 'storm') return 'STORM BREWING'
  if (state.kind === 'storm') return 'STORM'
  if (state.kind === 'snow') return 'SNOW'
  return ''
}

// Compact ambient temperature + active weather/hazard tag for #rw-clock (e.g. '28°C · OIL', '11°C · HAIL').
export function formatClockTag(state, berg = null, opts = {}) {
  const deg = Number.isFinite(state?.degrees) ? Math.round(state.degrees) + '°C' : ''
  const badge = hazardBadge(state, berg, opts)
  const label = badge || state?.kind || 'clear'
  return deg ? `${deg} · ${label}` : label
}
