// Sbu's street name: what the criminal life has made of him in the eyes of the street, KSS and the
// black market. It sits beside the crews' ranks (crime.js) and does not repeat them: a crew rank pays
// better and hands over cars; a street name pays nothing. It decides whether people and units know the
// car (soundstage.js listens from KNOWN up) and what the black market will sell.
//
//   const street = createReputation(localStorage)
//   street.note(name, detail)   something happened  ->  { level, score, gained, up, down, title }
//   street.level, .score, .title, .next ({ title, need } or null)
//   street.market               the items, each with { id, name, price, level, text, owned, open }
//   street.buy(id, wallet)      ->  { ok: true, item }  or  { ok: false, reason: 'unknown' | 'owned' | 'level' | 'cash' }
//   street.owns(id)
//   street.lose(id)             a good taken away (a search seized the pistol): it can be bought again
//   street.scanner              true while the scanner is owned and switched on (pass it to the soundstage)
//   street.listen(on)           switch an owned scanner on or off; remembered
//
// Events note() understands (anything else is ignored):
//   'escaped' { peak }    got away from KSS; peak is the highest heat of the chase (1 to 8)
//   'busted'  { peak }    pulled over
//   'hot-job' { heat }    finished a job that brought KSS heat
//   'rammed-block'        forced a roadblock open
//   'takedown' { kind }   wrecked a unit (takedowns.js), more for heavier ones
//   'promoted'            a crew raised Sbu's rank
//   'neighbour'           let a neighbour charge a phone while the street was dark
//   'chapter' { id }      won a story chapter
//   'cup-won', 'cup-podium'   a trophy that was not on the shelf yet (cups.js)
//   'race-won' { difficulty, again }   won a race, more on a harder difficulty (racepay.js) and less when the same
//                         course was won here again and again today; 'race-podium' for second or third
//   'goal' { week }       a task of the day done, or the week's (goals.js)
// Pedestrians knocked down, red lights and the like are not rewarded.

import { difficulty, againShare, PODIUM_REP } from './racepay.js'

export const levels = [
  { title: 'Nobody', score: 0 },
  { title: 'Known at the rank', score: 40 },
  { title: 'Street name', score: 120 },
  { title: 'Wanted', score: 260 },
  { title: 'Most wanted', score: 480 },
  { title: 'Kasi legend', score: 800 },
]
// Invented goods. The scanner is what puts KSS and the private firms' radio traffic on the air; the two
// numbers open the bent contacts in corruption.js.
export const goods = [
  {
    id: 'scanner',
    name: 'Police scanner',
    price: 3500,
    level: 1,
    text: 'Hear KSS and the private firms on the air: where they are looking, and what they call in when they see you.',
  },
  // Bent contacts inside the fictional KSS (corruption.js): the number is bought once, each call is paid for.
  {
    id: 'dispatcher',
    name: 'The dispatcher’s number',
    price: 8000,
    level: 2,
    text: 'A KSS radio dispatcher with a private number. Mid-chase, for cash, the units chasing you get sent the wrong way.',
  },
  {
    id: 'clerk',
    name: 'The clerk’s number',
    price: 15000,
    level: 3,
    text: 'A records clerk at KSS Central. For a price, a docket goes missing and your wanted level drops by one.',
  },
  // gunplay.js: the host calls gun.give() when it is bought, and puts `give` (inventory.js 'pistol') in the
  // pockets. Rounds are bought by the box (gun.buyAmmo, with an inventory 'rounds' to match). If a search
  // seizes it: gun.seize() and street.lose('pistol').
  {
    id: 'pistol',
    name: 'A pistol, no questions',
    price: 6500,
    level: 2,
    text: 'An invented make with the serial filed off, and two magazines. Shooting puts you on the docket for good.',
    give: 'pistol',
  },
  // High-tier Level 4–5 Black Market underworld unlocks.
  {
    id: 'prosecutor',
    name: 'Bent prosecutor’s number',
    price: 35000,
    level: 4,
    text: 'A prosecutor who loses paperwork before court and swings magistrate hearings in your favour.',
  },
  {
    id: 'etag',
    name: 'Cloned e-Tag',
    price: 28000,
    level: 4,
    text: 'Cloned transponder that spoofs highway gantries and stops automated toll bills and plate alerts.',
  },
  {
    id: 'weapon-mods',
    name: 'Weapon mods & AP rounds',
    price: 22000,
    level: 4,
    text: 'Suppressor, extended magazine and armour-piercing rounds built to punch through heavy van plating.',
  },
  {
    id: 'spoofer',
    name: 'Radio spoofer',
    price: 55000,
    level: 5,
    text: 'Feeds a false last-known location onto KSS radio channels, pulling the manhunt search ring off your tail.',
  },
]

const key = 'need-for-kassie:street:1'
const most = 99999
const whole = (n) => (Number.isFinite(n) && n >= 0 ? Math.min(Math.floor(n), most) : 0)
const heat = (n) => Math.max(0, Math.min(8, Number.isFinite(+n) ? +n : 0))
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const levelOf = (score) => levels.findLastIndex((l) => score >= l.score)

// Points for each event. Escapes count most, and more the hotter the chase was.
const points = {
  escaped: (d) => Math.round(10 * Math.max(1, heat(d.peak))),
  busted: (d) => -Math.round(15 + 5 * heat(d.peak)),
  'hot-job': (d) => Math.round(8 * Math.max(1, heat(d.heat))),
  'rammed-block': () => 12,
  // A unit wrecked by Sbu's driving (takedowns.js); heavier units are talked about more.
  takedown: ({ kind }) => (kind === 'military' ? 30 : kind === 'rhino' ? 20 : kind === 'tactical' ? 12 : 8),
  // Refused what an association of taxi drivers asked for, at their own table (taxifeud.js).
  'stood-up': () => 1,
  // Somebody charged a phone at his wall while the street was dark (propertylife.js).
  neighbour: () => 2,
  promoted: () => 15,
  chapter: () => 20,
  'race-won': (d) => Math.round(difficulty(d.difficulty).rep * againShare(d.again)),
  'race-podium': () => PODIUM_REP,
  'cup-won': () => 25,
  'cup-podium': () => 10,
  // A task of the day, or the one of the week, that somebody saw through (goals.js).
  goal: ({ week }) => (week ? 12 : 2),
  // High-tier hustle banks & street outrun wins feed small reputation gains.
  'hustle-bank': (d) => Math.min(12, Math.floor(Math.max(0, +d.total || 0) / 1500)),
  'outrun-win': (d) => 8 + Math.min(12, Math.max(0, (+d.streak || 1) - 1) * 4),
}

export function createReputation(storage = memory()) {
  let score = 0, owned = [], on = true
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    if (s) {
      score = whole(s.score)
      if (Array.isArray(s.owned)) owned = [...new Set(s.owned.filter((id) => goods.some((g) => g.id === id)))]
      if (typeof s.on === 'boolean') on = s.on
    }
  } catch {}
  function save() {
    try { storage.setItem(key, JSON.stringify({ score, owned, on })) } catch {}
  }
  const item = (id) => goods.find((g) => g.id === id)
  const street = {
    get score() { return score },
    get level() { return levelOf(score) },
    get title() { return levels[levelOf(score)].title },
    get next() {
      const n = levels[levelOf(score) + 1]
      return n ? { title: n.title, need: n.score - score } : null
    },
    note(name, detail = {}) {
      if (!Object.hasOwn(points, name)) return null
      const before = levelOf(score)
      const gained = points[name](detail ?? {})
      score = whole(score + gained)
      save()
      const level = levelOf(score)
      return { level, score, gained, up: level > before, down: level < before, title: levels[level].title }
    },
    get market() {
      return goods.map((g) => ({ ...g, owned: owned.includes(g.id), open: levelOf(score) >= g.level }))
    },
    owns: (id) => owned.includes(id),
    // Buying is refused without the street name the seller wants, or the cash. What is bought is
    // never taken back, even if a bust costs the street name that opened it.
    buy(id, wallet) {
      const g = item(id)
      if (!g) return { ok: false, reason: 'unknown' }
      if (owned.includes(id)) return { ok: false, reason: 'owned' }
      if (levelOf(score) < g.level) return { ok: false, reason: 'level', need: levels[g.level].title }
      if (!wallet?.spend?.(g.price, 'Black market: ' + g.name)) return { ok: false, reason: 'cash' }
      owned.push(id)
      // The scanner comes switched on; buying anything else leaves the player's listen() choice alone.
      if (id === 'scanner') on = true
      save()
      return { ok: true, item: g }
    },
    lose(id) {
      const i = owned.indexOf(id)
      if (i < 0) return false
      owned.splice(i, 1)
      save()
      return true
    },
    get scanner() { return owned.includes('scanner') && on },
    get listening() { return on },
    listen(value) {
      on = !!value
      save()
      return street.scanner
    },
  }
  return street
}
