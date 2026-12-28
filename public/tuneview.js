// How a car's figures are shown, the same in the garage (game.js), at a workshop (workshop.js), at the dealer and before a
// race: the badge with the class, before and after for every figure, and the drawing of the pull. It makes markup out of
// numbers and names of our own only; nothing a player typed goes through here.
import { measure, compare, curve, limited, FROM, CLASSES } from './bench.js'
import { driveOf } from './model.js'
import { KINDS } from './tunes.js'

const { max, ceil } = Math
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

// The pull against the speed: the car as it was in grey, as it is now in yellow.
export function graph(from, to = from) {
  const W = 420, H = 150, L = 6, B = 20, T = 8, a = curve(from), b = curve(to), same = a === b
  const fast = ceil(max(a.at(-1)[0], b.at(-1)[0]) / 50) * 50, strong = max(...a.map((p) => p[1]), ...b.map((p) => p[1])) * 1.08
  const X = (v) => L + (v / fast) * (W - 2 * L), Y = (p) => T + (1 - p / strong) * (H - T - B)
  const path = (list) => list.map(([v, p], i) => (i ? 'L' : 'M') + X(v).toFixed(1) + ' ' + Y(p).toFixed(1)).join('')
  let grid = ''
  for (let v = 50; v < fast; v += 50) grid += `<path class="grid" d="M${X(v).toFixed(1)} ${T}V${H - B}"/><text x="${X(v).toFixed(1)}" y="${H - 6}" text-anchor="middle">${v}</text>`
  return `<svg class="tv-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pull against speed, up to ${b.at(-1)[0]} km/h"><path class="grid" d="M${L} ${H - B}H${W - L}"/>${grid}<text x="${W - L}" y="${H - 6}" text-anchor="end">km/h</text>${same ? '' : `<path class="was" d="${path(a)}"/>`}<path class="now" d="${path(b)}"/><text x="${L + 4}" y="${T + 9}">Pull</text></svg>`
}

// The three places for a set-up or a look (tunes.js), as buttons: data-fit puts one on, data-keep writes the car as it
// stands into it. Names were cut down to letters, figures, spaces and . ' - when they were kept, so they are safe here.
export function shelf(tunes, kind, build) {
  const list = tunes.list(kind, build.vehicle), on = tunes.now(kind, build.vehicle, build)
  const names = KINDS[kind].names
  return `<div class="tv-shelf" data-kind="${kind}">` + list.map((s, i) => `<span${i === on ? ' class="on"' : ''}><button data-fit="${i}" data-kind="${kind}"${s ? '' : ' disabled'} aria-label="${s ? 'Put on ' + s.name : names[i] + ', empty'}">${s?.name ?? names[i]}<small>${!s ? 'Empty' : i === on ? 'On the car' : 'Put on'}</small></button><button data-keep="${i}" data-kind="${kind}" aria-label="Keep the car as it is now under ${s?.name ?? names[i]}"${i === on ? ' disabled' : ''}>Keep</button></span>`).join('') + '</div>' +
    (on >= 0 ? `<label class="tv-name">Name<input data-name="${on}" data-kind="${kind}" maxlength="14" value="${list[on].name}" spellcheck="false" autocomplete="off"></label>` : '')
}
