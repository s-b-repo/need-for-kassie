// How a car's figures are shown, the same in the garage (game.js), at a workshop (workshop.js), at the dealer and before a
// race: the badge with the class, before and after for every figure, and the drawing of the pull. It makes markup out of
// numbers and names of our own only; nothing a player typed goes through here.
import { measure, compare, curve, dynoPull, limited, FROM, CLASSES } from './bench.js'
import { driveOf } from './model.js'
import { KINDS, SLIDERS, cleanSliders, isDefaultSliders } from './tunes.js'

const { max, min, ceil, round } = Math
export const badge = (letter, more = '') => `<b class="klass k${letter}${more}" title="Class ${letter}">${letter}</b>`

// One line on how a car drives, for the dealer: what you would say to a friend who wants to buy it.
export const CHARACTER = {
  0: 'Heavy, patient and never in a hurry. It gets away better than it looks',
  1: 'Light on its feet. Loves a bend, runs out of breath on the freeway',
  2: 'Long legs and a slow start. Give it a straight and wait',
  3: 'Pulls like a tractor, and leans like one',
  4: 'Four driven wheels and tyres that hold. Quick everywhere, in any weather',
  9: 'An honest family car. The back wheels do the pushing, gently',
  10: 'Front wheels that scrabble for grip and then drag you round the bend',
  11: 'More engine than tyre. Feed it in, or it steps out',
  12: 'The road has to be dry and your hands have to be quick',
  13: 'Built to go sideways. Forwards is the hard part',
  14: 'A sofa with a very big engine. It does not like to be rushed into a bend',
  15: 'Stuck to the road. The slowest thing in it is the driver',
  16: 'Weighs what a small house weighs, and shrugs off about as much',
  17: 'Light at the back and eager to turn round',
  18: 'A blue-light barge that goes like a car half its size',
  19: 'Low, loud and all shove from the rear',
  20: 'No gears to wait for, no mercy either. The quickest thing on the road',
  21: 'Pulls itself into a bend by the front wheels and holds on',
}
export const about = (vehicle) => ({ drive: driveOf(vehicle), line: CHARACTER[vehicle] ?? '' })

// What each tuning part does, in words, for the line under its row.
export const PART_ABOUT = {
  engine: ['Even pull from low down', 'More pull, a little less top speed', 'Top speed for the freeway, slower away'],
  tyres: ['Good at everything', 'Holds the bend, drags a little', 'Slides on purpose'],
  boost: ['Four seconds of push', 'A hard shove, soon over', 'A long, gentle push'],
  wing: null,
  stage: ['The engine as it came', 'A clean-up: filter, plugs, mapping', 'Cams and a fresh head', 'Everything. It idles like an argument'],
  turbo: ['No turbo', 'A small one: a little more, almost at once', 'A big one: a lot more, after a breath'],
  gears: ['As it came', 'Quicker up to speed, less at the top', 'More at the top, slower to get there'],
  brakes: ['As it came', 'Stops about 7 % shorter', 'Stops about 13 % shorter'],
  springs: ['As it came', 'The verge costs less than half as much', 'More grip on the tar'],
  weight: ['Seats, carpets and all', 'Lighter and quicker. Every knock does a quarter more harm'],
  diff: ['As it came', 'More of the engine out of a bend', 'Most of all out of a bend, and it runs a little wider'],
}
export const PART_LABELS = { engine: 'Engine', tyres: 'Tyres', boost: 'Boost kit', wing: 'Spoiler', stage: 'Engine stage', turbo: 'Turbo', gears: 'Gears', brakes: 'Brakes', springs: 'Springs', weight: 'Weight', diff: 'Differential' }
export const TUNE_ROWS = ['engine', 'stage', 'turbo', 'gears', 'tyres', 'brakes', 'springs', 'weight', 'diff', 'boost', 'wing']

// from: the car as it is paid for, or as it came; to: the car as it stands on the floor.
export function figures(from, to = from) {
  const a = measure(from), b = measure(to), rows = compare(from, to)
  const next = CLASSES[CLASSES.indexOf(b.letter) + 1], short = next ? FROM[CLASSES.indexOf(next)] - b.index : 0
  const moved = a.index !== b.index
  return `<div class="tv-class">${a.letter !== b.letter ? badge(a.letter) + '<span class="tv-to">to</span>' : ''}${badge(b.letter)}<span>${moved ? a.index + ' to ' + b.index : b.index}<small>${next ? short + ' more for class ' + next : 'As high as it goes'}</small></span></div>` +
    '<table class="tv-rows">' + rows.map((r) => `<tr class="${r.better > 0 ? 'up' : r.better < 0 ? 'down' : ''}"><th>${r.label}</th><td>${r.better ? r.was : ''}</td><td>${r.now}</td></tr>`).join('') + '</table>'
}
export const hint = (build) => (limited(build) ? 'Off the line the tyres are the limit, not the engine. More engine helps from about 80 km/h up; Grip tyres help at once.' : '')

// The pull against the speed: the car as it was in grey (ghost overlay), as it is now in yellow.
// Optional sweep (0..1) draws an animated live dyno pull cursor & filled sweep region.
export function graph(from, to = from, opts = null) {
  const W = 420, H = 150, L = 6, B = 20, T = 8, a = curve(from), b = curve(to), same = a === b && !opts?.ghost
  const fast = ceil(max(a.at(-1)[0], b.at(-1)[0]) / 50) * 50, strong = max(...a.map((p) => p[1]), ...b.map((p) => p[1])) * 1.08
  const X = (v) => L + (v / fast) * (W - 2 * L), Y = (p) => T + (1 - p / strong) * (H - T - B)
  const path = (list) => list.map(([v, p], i) => (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(p).toFixed(1)).join('')
  let grid = ''
  for (let v = 50; v < fast; v += 50) grid += `<path class="grid" d="M${X(v).toFixed(1)} ${T}V${H - B}"/><text x="${X(v).toFixed(1)}" y="${H - 6}" text-anchor="middle">${v}</text>`
  let needle = ''
  if (opts && Number.isFinite(opts.sweep) && opts.sweep >= 0) {
    const sw = max(0, min(1, opts.sweep))
    const maxKmh = b.at(-1)[0], curKmh = Number.isFinite(opts.kmh) ? min(maxKmh, max(0, opts.kmh)) : sw * maxKmh
    const idx = b.findIndex((p) => p[0] >= curKmh)
    const pt = idx > 0 ? b[idx] : b[0]
    const curPull = Number.isFinite(opts.pull) ? opts.pull : pt[1]
    const nx = X(curKmh).toFixed(1), ny = Y(curPull).toFixed(1)
    needle = `<line class="dyno-needle" x1="${nx}" y1="${T}" x2="${nx}" y2="${H - B}" stroke="#ffb62e" stroke-width="1.5" stroke-dasharray="3 2"/>` +
      `<circle class="dyno-dot" cx="${nx}" cy="${ny}" r="4.2" fill="#ffb62e" stroke="#0b1220" stroke-width="1.5"/>`
  }
  const ghostPath = same ? '' : `<path class="was" d="${path(a)}"/>`
  return `<svg class="tv-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pull against speed, up to ${b.at(-1)[0]} km/h"><path class="grid" d="M${L} ${H - B}H${W - L}"/>${grid}<text x="${W - L}" y="${H - 6}" text-anchor="end">km/h</text>${ghostPath}<path class="now" d="${path(b)}"/>${needle}<text x="${L + 4}" y="${T + 9}">Pull</text></svg>`
}

// Six fine-tuning slider rows (tunes.js SLIDERS) for workshop & garage panels.
export function sliderRows(sliders, baseSliders = null) {
  const cur = cleanSliders(sliders), base = cleanSliders(baseSliders)
  const resetDisabled = isDefaultSliders(cur) ? ' disabled' : ''
  return `<div class="tv-sliders">` +
    SLIDERS.map((s) => {
      const val = cur[s.id], diff = baseSliders && val !== base[s.id]
      const sign = s.min < 0 && val > 0 ? '+' : ''
      return `<label class="tv-slider${diff ? ' changed' : ''}">` +
        `<span><b>${s.label}</b><small>${s.low} ↔ ${s.high}</small></span>` +
        `<input type="range" data-slider="${s.id}" min="${s.min}" max="${s.max}" step="${s.step}" value="${val}" aria-label="${s.label}">` +
        `<output>${sign}${val}${s.unit}</output>` +
      `</label>`
    }).join('') +
    `<button type="button" class="tv-slider-reset" data-slider-reset="1"${resetDisabled}>Reset fine-tuning</button>` +
    `</div>`
}

// Pure, DOM-free animated Dyno Pull controller: sweeps through dynoPull() gear telemetry in ~2.8s.
export function createDynoRunner(build, beforeBuild = build, { duration = 2.8 } = {}) {
  const pullData = dynoPull(build)
  const beforeData = beforeBuild === build ? pullData : dynoPull(beforeBuild)
  const dur = max(0.4, Number(duration) || 2.8)
  let active = false, elapsed = 0, done = false
  const sampleAt = (p) => {
    const list = pullData.samples
    if (!list.length) return { t: 0, kmh: 0, rpm: 0.12, gear: 1, pull: 0, power: 0, spool: 0 }
    const idx = min(list.length - 1, max(0, Math.floor(p * (list.length - 1))))
    return list[idx]
  }
  return {
    pullData,
    beforeData,
    start() { active = true; elapsed = 0; done = false; return this.snapshot() },
    stop() { active = false; return this.snapshot() },
    step(dt) {
      if (!active) return this.snapshot()
      elapsed += max(0, min(0.25, Number(dt) || 0))
      if (elapsed >= dur) { elapsed = dur; active = false; done = true }
      return this.snapshot()
    },
    snapshot() {
      const progress = active || done ? min(1, elapsed / dur) : 0
      const sample = sampleAt(progress)
      return {
        active,
        done,
        progress,
        sample,
        kmh: sample.kmh,
        rpm: sample.rpm,
        gear: sample.gear,
        pull: sample.pull,
        power: sample.power,
        spool: sample.spool,
        peakPower: pullData.peakPower,
        beforePeakPower: beforeData.peakPower,
        powerDelta: round((pullData.peakPower.value - beforeData.peakPower.value) * 10) / 10,
        heatRisk: pullData.heatRisk,
      }
    },
  }
}

// Interactive Dyno Pull readout + ghost-overlay curve markup.
export function dynoPanel(from, to = from, snap = null) {
  const active = !!snap?.active, done = !!snap?.done
  const opts = snap && (active || done) ? { sweep: snap.progress, kmh: snap.kmh, pull: snap.pull, ghost: from !== to } : null
  const peak = snap?.peakPower ?? dynoPull(to).peakPower
  const delta = snap ? snap.powerDelta : 0
  const deltaText = delta ? ` (${delta > 0 ? '+' : ''}${delta.toFixed(1)} kW)` : ''
  const readout = snap && (active || done)
    ? `<div class="tv-dyno-readout"><span>Gear <b>${snap.gear}</b></span><span><b>${round(snap.kmh)}</b> km/h</span><span><b>${round(snap.rpm * 100)}%</b> RPM</span><span><b>${snap.power.toFixed(0)}</b> kW</span></div>`
    : `<div class="tv-dyno-readout"><span>Peak <b>${peak.value.toFixed(0)} kW</b>${deltaText} @ ${peak.kmh} km/h</span><span>${from !== to ? 'Grey: before  ·  Gold: after' : 'Ready on rollers'}</span></div>`
  return `<div class="tv-dyno">${graph(from, to, opts)}${readout}` +
    `<button type="button" class="tv-dyno-btn" data-dyno="1">${active ? 'Pulling on dyno…' : done ? 'Run Dyno Pull again' : 'Dyno Pull'}</button></div>`
}

// The three places for a set-up or a look (tunes.js), as buttons: data-fit puts one on, data-keep writes the car as it
// stands into it. Names were cut down to letters, figures, spaces and . ' - when they were kept, so they are safe here.
export function shelf(tunes, kind, build) {
  const list = tunes.list(kind, build.vehicle), on = tunes.now(kind, build.vehicle, build)
  const names = KINDS[kind].names
  return `<div class="tv-shelf" data-kind="${kind}">` + list.map((s, i) => `<span${i === on ? ' class="on"' : ''}><button data-fit="${i}" data-kind="${kind}"${s ? '' : ' disabled'} aria-label="${s ? 'Put on ' + s.name : names[i] + ', empty'}">${s?.name ?? names[i]}<small>${!s ? 'Empty' : i === on ? 'On the car' : 'Put on'}</small></button><button data-keep="${i}" data-kind="${kind}" aria-label="Keep the car as it is now under ${s?.name ?? names[i]}"${i === on ? ' disabled' : ''}>Keep</button></span>`).join('') + '</div>' +
    (on >= 0 ? `<label class="tv-name">Name<input data-name="${on}" data-kind="${kind}" maxlength="14" value="${list[on].name}" spellcheck="false" autocomplete="off"></label>` : '')
}
