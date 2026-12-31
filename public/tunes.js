// What a player keeps of a car besides the parts it owns: three named set-ups (what is under the bonnet) and three named
// looks (what is on it), to be swapped with one press. Pure rules and the save.
//
//   const tunes = createTunes(storage)
//     tunes.list(kind, car)          [3] of { name, parts, extra } or null. kind: 'setup' or 'look'
//     tunes.keep(kind, car, i, build, { name, extra })   writes the build's parts of that kind into place i
//     tunes.fit(kind, car, i, build, { owns })   → { build, extra, missing: [{ part, level }], changed }   the build with
//                                    it on: a part that is not owned (owns(part, level) false) or not known here stays as
//                                    it is, and is named in missing. Nothing is bought and the build given is not touched
//     tunes.now(kind, car, build)    the place that is on the car as it stands, or -1
//     tunes.name(kind, car, i, name), tunes.drop(kind, car, i)
//
// A spoiler belongs to the set-up: it changes how the car drives. extra is what a look has that is no part: the pattern of
// the glow and the number plate { glowMode, prov, text }.
import { parts, tuning, vehicles, later } from './model.js'
import { cleanPlate, PROVINCES, GLOW_MODES } from './saFeatures.js'

export const TUNES_KEY = 'need-for-kassie:tunes:1'
export const SLOTS = 3
export const KINDS = {
  setup: { parts: ['engine', 'tyres', 'boost', 'wing', ...tuning], names: ['Town', 'Freeway', 'Strip'] },
  look: { parts: ['paint', 'glow', 'graphics', 'rims', 'finish', ...later], names: ['Everyday', 'Night out', 'Show'] },
}
// Six continuous fine-tuning sliders persisted inside each setup preset and per car.
// Neutral defaults produce zero physics delta so existing saves and stock cars behave identically.
export const SLIDERS = [
  { id: 'finalDrive', label: 'Final drive', unit: '%', min: -15, max: 15, step: 1, def: 0, low: 'Short (accel)', high: 'Tall (top speed)' },
  { id: 'brakeBias', label: 'Brake bias', unit: '% F', min: 40, max: 70, step: 1, def: 55, low: 'Rear (rotation)', high: 'Front (stability)' },
  { id: 'rideStiff', label: 'Ride stiffness', unit: '%', min: 0, max: 100, step: 5, def: 50, low: 'Soft (verge)', high: 'Stiff (tarmac)' },
  { id: 'diffLock', label: 'Diff lock', unit: '%', min: 0, max: 100, step: 5, def: 50, low: 'Open (turn-in)', high: 'Locked (exit)' },
  { id: 'boostTrim', label: 'Boost trim', unit: '%', min: -10, max: 15, step: 1, def: 0, low: 'Safe (-heat)', high: 'Hot (+power)' },
  { id: 'tyrePressure', label: 'Tyre pressure', unit: ' PSI', min: 26, max: 42, step: 1, def: 34, low: 'Low (grip)', high: 'High (speed)' },
]
export const DEFAULT_SLIDERS = Object.freeze(Object.fromEntries(SLIDERS.map((s) => [s.id, s.def])))

const NAME = 14
export const cleanName = (text) => String(text ?? '').replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME).trim()
const okPart = (part, level) => Number.isInteger(level) && level >= 0 && level < parts[part].length
const cleanExtra = (x) => {
  if (!x || typeof x !== 'object') return null
  return { glowMode: GLOW_MODES.includes(x.glowMode) ? x.glowMode : 'solid', prov: Object.hasOwn(PROVINCES, x.prov ?? '') ? x.prov : 'GP', text: cleanPlate(x.text) }
}
export function cleanSliders(raw) {
  const src = raw && typeof raw === 'object' ? raw : null
  const out = {}
  for (const s of SLIDERS) {
    const v = src ? Number(src[s.id]) : NaN
    if (!Number.isFinite(v)) { out[s.id] = s.def; continue }
    const snapped = Math.round((Math.min(s.max, Math.max(s.min, v)) - s.min) / s.step) * s.step + s.min
    out[s.id] = Math.min(s.max, Math.max(s.min, snapped))
  }
  return out
}
export function sameSliders(a, b) {
  const ca = cleanSliders(a), cb = cleanSliders(b)
  return SLIDERS.every((s) => ca[s.id] === cb[s.id])
}
export const isDefaultSliders = (raw) => sameSliders(raw, DEFAULT_SLIDERS)
export const sliderKey = (raw) => {
  if (!raw || isDefaultSliders(raw)) return ''
  const c = cleanSliders(raw)
  return SLIDERS.map((s) => c[s.id]).join(',')
}

function clean(kind, s) {
  if (!s || typeof s !== 'object' || !s.parts || typeof s.parts !== 'object') return null
  const out = {}
  // An option this version does not know is the standard part.
  for (const k of KINDS[kind].parts) out[k] = okPart(k, s.parts[k]) ? s.parts[k] : 0
  return {
    name: cleanName(s.name),
    parts: out,
    extra: kind === 'look' ? cleanExtra(s.extra) : null,
    ...(kind === 'setup' ? { sliders: cleanSliders(s.sliders) } : {}),
  }
}

export function createTunes(storage) {
  let all = {}
  let active = {}
  try {
    const s = JSON.parse(storage?.getItem(TUNES_KEY) ?? 'null')
    for (const [car, kinds] of Object.entries(s?.cars ?? {})) {
      if (!vehicles[car]) continue
      for (const kind of Object.keys(KINDS)) {
        const row = Array.isArray(kinds?.[kind]) ? kinds[kind] : []
        const kept = Array.from({ length: SLOTS }, (_, i) => clean(kind, row[i]))
        if (kept.some(Boolean)) (all[car] ??= {})[kind] = kept
      }
    }
    if (s?.active && typeof s.active === 'object') {
      for (const [car, raw] of Object.entries(s.active)) {
        if (!vehicles[car]) continue
        const c = cleanSliders(raw)
        if (!isDefaultSliders(c)) active[car] = c
      }
    }
  } catch { all = {}; active = {} }
  const save = () => {
    try {
      const payload = Object.keys(active).length ? { v: 1, cars: all, active } : { v: 1, cars: all }
      storage?.setItem(TUNES_KEY, JSON.stringify(payload))
    } catch {}
  }
  const row = (kind, car) => all[car]?.[kind] ?? [null, null, null]
  const tunes = {
    list: (kind, car) => row(kind, car).map((s, i) => s && {
      ...s,
      name: s.name || KINDS[kind].names[i],
      parts: { ...s.parts },
      ...(kind === 'setup' ? { sliders: cleanSliders(s.sliders) } : {}),
    }),
    keep(kind, car, i, build, { name = null, extra = null, sliders = null } = {}) {
      if (!KINDS[kind] || !vehicles[car] || !(i >= 0 && i < SLOTS)) return null
      const was = row(kind, car)[i]
      const made = clean(kind, {
        name: name ?? was?.name,
        parts: Object.fromEntries(KINDS[kind].parts.map((k) => [k, build[k] ?? 0])),
        extra,
        sliders: kind === 'setup' ? (sliders ?? build?.sliders ?? active[car] ?? null) : null,
      })
      const next = [...row(kind, car)]
      next[i] = made
      ;(all[car] ??= {})[kind] = next
      if (kind === 'setup') {
        const c = cleanSliders(made.sliders)
        if (isDefaultSliders(c)) delete active[car]
        else active[car] = c
      }
      save()
      return tunes.list(kind, car)[i]
    },
    fit(kind, car, i, build, { owns = () => true } = {}) {
      const s = row(kind, car)[i]
      if (!s) return null
      const out = { ...build }, missing = []
      let changed = false
      for (const k of KINDS[kind].parts) {
        if ((build[k] ?? 0) === s.parts[k]) continue
        if (!owns(k, s.parts[k])) { missing.push({ part: k, level: s.parts[k] }); continue }
        out[k] = s.parts[k]
        changed = true
      }
      let slidersOut = null
      if (kind === 'setup') {
        const target = cleanSliders(s.sliders)
        slidersOut = { ...target }
        if (!sameSliders(build?.sliders, target)) {
          out.sliders = { ...target }
          changed = true
        } else if (build?.sliders) {
          out.sliders = { ...target }
        }
        if (isDefaultSliders(target)) delete active[car]
        else active[car] = { ...target }
        if (changed) save()
      }
      return { build: out, extra: s.extra && { ...s.extra }, sliders: slidersOut, missing, changed }
    },
    now: (kind, car, build) => row(kind, car).findIndex((s) => s &&
      KINDS[kind].parts.every((k) => (build[k] ?? 0) === s.parts[k]) &&
      (kind !== 'setup' || sameSliders(s.sliders, build?.sliders))),
    sliders: (car) => cleanSliders(active[car]),
    setSliders(car, raw) {
      if (!vehicles[car]) return null
      const c = cleanSliders(raw)
      if (isDefaultSliders(c)) delete active[car]
      else active[car] = c
      save()
      return { ...c }
    },
    name(kind, car, i, name) {
      const s = row(kind, car)[i]
      if (!s) return false
      s.name = cleanName(name)
      save()
      return true
    },
    drop(kind, car, i) {
      if (!row(kind, car)[i]) return false
      all[car][kind][i] = null
      save()
      return true
    },
  }
  return tunes
}
