// The taxi trade, worked out away from the road (taxiwork.js puts it on the road): the ranks of the map and the three
// lines each of them runs, how fast a queue fills, what a seat costs, who sits in it and what they make of the drive,
// the change, the driver's way from spare driver to line legend, and the one save of it all. Nothing in here draws
// or looks at the page, so a thousand trips can be driven in a test.
//
//   cleanRanks(pois, places)          the ranks: [{ id, name, x, z, size, kind }]
//   routesOf(rank, lineEnds(ranks, pois, places))   its three lines, always the same: [{ id, length, name, x, z, sign, straight }]
//   flow(size, density, when)         people a minute who come to a rank
//   createTrip({ metres, ... })       one trip: who gets in and out, fares, tips, change, mood, pay
//   createTaxi(storage)               the driver: people carried, standing, permit, records; owner of TAXI_KEY
import { monthEnd, festive } from './rhythm.js'

const { abs, hypot, atan2, floor, round, min, max, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))

export const TAXI_KEY = 'need-for-kassie:taxi:1'
export const SEATS = 15, MOST = 18 // seats for passengers, and how many a driver can squeeze in
export const ENOUGH = 9 // with this many aboard a driver goes, and fills up on the road
export const REACH = 25 // metres from a rank, a stop or a raised hand that count as standing at it
export const HOOTS = 4 // times a load that hooting brings somebody running
export const PERMIT = { price: 1200, minutes: 120 } // minutes of play
export const FINES = { squeeze: 1500, permit: 2000 }
export const CHECKED = 0.12 // the share of trips that KSS stops to count heads

// ---- ranks and lines -------------------------------------------------------------------------------------------
// Ranks everybody knows and the map does not have, in the middle of their township: name, x, y (y is north).
const MADE = [['Soweto', -10992, -24686], ['Orlando East', -7202, -26359], ['Diepkloof', -4968, -26806], ['Protea Glen', -18285, -30172],
  ['Alexandra', 9892, -11575], ['Katlehong', 15085, -37524], ['Mamelodi', 38219, 31430], ['Soshanguve', 9996, 52465]]
const BIG = /^(Bree Street|Bosman|Bara|Noord)$/
// The map calls every bus stop with a roof a rank, too; 'Parktown (T1, C4, C5)' is one by the numbers of its lines.
const BUSES = /\b(bus|coach|depot|gautrain|metrobus|rea vaya|putco|autopax|terminus|terminal|campus|university|cabs)\b/i, LINES = /\([^)]*\b[TCF]\d/
const NO_STOP = /airport|fun train|rovos|kaserne|central|dallas|barracks|battery|bank\b|van der bijl|bosmanstraat|versveld|-wes$|-oos$|-noord$|redan|crown|geldenhuis|winternest|welgedag|schapenrust|magaliesburg|kookrus|queenswood|^katlehong/i
const NO_MALL = /\b(retail|discount|store|price|sign-a-rama|adams|shop|acres|poplar|sol|cal|kingsley|loftus|carreira|south gate|mall of|zambezi)\b/i
const SPELT = { Driezik: 'Drieziek' }
const APART = { rank: 1100, station: 2400, mall: 1800 } // metres between a new rank and the ones before it
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function nearestPlace(x, y, places, reach = 4e3) {
  let best = null, near = reach
  for (const p of places) { const d = hypot(p[2] - x, p[3] - y); if (d < near) { near = d; best = p } }
  return best
}
function rankName(raw, place) {
  const where = place ? (place[1] === 'city' ? place[0] + ' town' : place[0]) : ''
  // 'Danville taxi' and 'Marabastad to Midrand' say where the taxis go, not where they stand.
  if (/\bto\b|\btaxi(\s+\d+)?$/i.test(raw)) return where
  const s = raw.replace(/\s*\([^)]*\)?/g, '').replace(/\b(shopping mall|commuter centre|public transport facility)\b/i, '').replace(/-\s*[A-Z]{2}\d+.*$/, '').replace(/\b[A-Z]{2}\d{2,}\b/, '').replace(/\bext\.? ?\d+\b/i, '').replace(/\b(mini ?bus|taxis?|rank)\b/gi, '').replace(/\bStation\b/, 'station').replace(/\s+/g, ' ').trim()
  return s.length > 3 ? SPELT[s] ?? s : where
}

// The ranks of the map: the taxi ranks that are taxi ranks, the townships' own, and a small one at a station or a
// mall wherever there is nothing nearer. pois: [name, kind, x, y], places: [name, kind, x, y].
export function cleanRanks(pois = [], places = []) {
  const out = [], ids = new Set()
  const add = (name, x, y, size, kind) => {
    if (!name || out.some((r) => hypot(r.x - x, -r.z - y) < APART[kind])) return
    let id = slug(name)
    while (ids.has(id)) id += '-2'
    ids.add(id)
    out.push({ id, name: name + ' rank', at: name, x, z: -y, size, kind })
  }
  for (const [raw, kind, x, y] of pois) {
    if (kind !== 'rank' || BUSES.test(raw.replace(/\([^)]*\)/g, '')) || LINES.test(raw) || raw.length < 4 || (/station/i.test(raw) && !/taxi/i.test(raw))) continue
    const name = rankName(raw, nearestPlace(x, y, places))
    add(name, x, y, BIG.test(name) ? 1.5 : 1, 'rank')
  }
  for (const [name, x, y] of MADE) add(name, x, y, 1, 'rank')
  // A station out in the veld has trains and no taxis: only those in a suburb of the map, and first the ones a town or
  // a suburb is named after, so that Germiston has its own rank and not one at Germiston South.
  const named = new Map(places.map((p) => [p[0].toLowerCase(), p[1] === 'suburb' ? 1 : 2]))
  const stations = pois.filter(([raw, kind, x, y]) => kind === 'station' && !NO_STOP.test(raw) && raw.length > 3 && nearestPlace(x, y, places, 1300))
  const known = (p) => named.get(p[0].toLowerCase()) ?? 0
  for (const [raw, , x, y] of stations.sort((a, b) => known(b) - known(a))) add(raw.replace(/ station$/i, '') + ' station', x, y, 0.6, 'station')
  for (const [raw, kind, x, y] of pois) if (kind === 'mall' && !NO_MALL.test(raw) && nearestPlace(x, y, places, 3000)) add(raw, x, y, 0.6, 'mall')
  return out
}

// How far the end of a line lies as the crow flies, so that driving there comes to 2 to 3.5, 4 to 7 or 8 to 14 km.
export const LENGTHS = { short: [1500, 2500], middle: [3000, 5000], long: [6100, 9900] }
export const LINE = { short: 'short', middle: 'middle', long: 'long' }
const TOWNS = [[4969, -22713], [18853, 28134]] // Johannesburg and Pretoria: a finger up means town
const FARM = [-13434, -51648] // Orange Farm: a hand held as if there is an orange in it
const LOCAL = [['Diepsloot West', 250, 7150], ['Lenasia East', -15700, -35900], ['Klipgat South', 600, 54700]] // the other side of townships that have nothing else near them
export const SIGNS = {
  up: { name: 'finger up', means: 'Town' },
  down: { name: 'finger down', means: 'Local' },
  cup: { name: 'cupped hand', means: 'Orange Farm' },
}
function signFor(length, x, y, kind) {
  if (hypot(x - FARM[0], y - FARM[1]) < 5200) return 'cup'
  if (length === 'long' || kind === 'city' || TOWNS.some(([a, b]) => hypot(x - a, y - b) < 2600)) return 'up'
  return 'down'
}

// The sign for a place somebody is driven to that is not on a line (z is south).
export const signTo = (x, z, kind = '') => signFor('short', x, -z, kind)

// Ends that look near on the map and are not by road: a railway, a gate or a freeway with no way across lies between.
// Found by planning every line once with the streets of the map.
const NO_WAY = new Set(Object.entries({
  'alberton-city': 'jupiter-station', 'angus-station': 'kwesine-station vosloorus', 'atteridgeville-station': 'laudium',
  'atteridgeville': 'christoburg', 'centurion-station': 'brooklyn-mall lyttelton-manor', 'cosmo-city-mall': 'maroeladal bloubosrand', 'cullinan-station': 'refilwe',
  'daggafontein-station': 'struisbult', 'dunnottar-station': 'sharon-park',
  'faerie-glen': 'lynnwood-park lynnwood-ridge moreleta-kloof pretoriuspark the-wilds', 'hamberg-station': 'orlando-east',
  'hatfield-station': 'kloofsig-station', 'jupiter-station': 'alberton-city elandspark', 'klipgat': 'klippan', 'kliptown-station': 'lenasia',
  'kwaggastroom-station': 'eatonside-station', 'larrendale': 'leachville', 'lenasia': 'kliptown-station', 'luipaardsvlei-station': 'kenmare', 'lyttelton-manor': 'brooklyn-mall walker-street-station', 'mountain-view-station': 'florauna',
  'natalspruit-station': 'vosloorus', 'oakmoor-east': 'mthambeka motsu sivana limindlela-station tembisa-station mmangweni', 'soshanguve': 'klipgat-south', 'the-grove': 'garsfontein', 'vosloorus': 'natalspruit-station',
  'walker-street-station': 'lyttelton-manor',
  'westonaria-station': 'tenacres-ah',
}).flatMap(([from, to]) => to.split(' ').map((t) => from + '>' + t)))

// Everywhere a line may end, better ends first: ranks, towns, stations, suburbs.
export function lineEnds(ranks = [], pois = [], places = []) {
  const ends = ranks.map((r) => ({ name: r.at, x: r.x, z: r.z, to: r.id, worse: r.kind === 'rank' ? 0 : 0.12 }))
  const add = (name, x, y, kind, worse) => { if (!ends.some((e) => e.name === name || hypot(e.x - x, e.z + y) < 900)) ends.push({ name, x, z: -y, kind, worse }) }
  for (const [name, x, y] of LOCAL) add(name, x, y, 'suburb', 0.2)
  for (const [name, kind, x, y] of places) if (kind === 'town' || kind === 'city') add(name, x, y, kind, 0.2)
  for (const [name, kind, x, y] of pois) if (kind === 'station' && !NO_STOP.test(name) && name.length > 3 && nearestPlace(x, y, places, 1600)) add(name.replace(/ station$/i, '') + ' station', x, y, kind, 0.4)
  for (const [name, kind, x, y] of places) if (kind === 'suburb') add(name, x, y, kind, 0.45)
  return ends
}

export function routesOf(rank, ends = [], shut = NO_WAY) {
  const taken = [], out = {}
  // The long line first: it gets the best end, and the others go another way.
  for (const length of ['long', 'middle', 'short']) {
    const [lo, hi] = LENGTHS[length], mid = (lo + hi) / 2
    let best = null
    // Out in the country there may be nothing at the right distance: then something near it.
    for (const slack of [1, 1.4]) {
      if (best) break
      for (const e of ends) {
        const d = hypot(e.x - rank.x, e.z - rank.z)
        if (d < lo / slack || d > hi * slack || e.name === rank.at || out.long?.name === e.name || out.middle?.name === e.name || shut.has(rank.id + '>' + slug(e.name))) continue
        const h = atan2(e.x - rank.x, rank.z - e.z)
        let score = abs(d - mid) / (hi - lo) + e.worse
        for (const o of taken) { const turn = abs(((h - o + 3 * PI) % (2 * PI)) - PI); score += max(0, 1 - turn / 1.2) * 0.8 }
        if (!best || score < best.score - 1e-9) best = { ...e, d, h, score }
      }
    }
    if (!best) continue
    taken.push(best.h)
    out[length] = { id: rank.id + '>' + slug(best.name), from: rank.id, to: best.to ?? null, length, name: best.name, x: best.x, z: best.z, sign: signFor(length, best.x, -best.z, best.kind), straight: round(best.d) }
  }
  return [out.short, out.middle, out.long].filter(Boolean)
}

// ---- the queue ---------------------------------------------------------------------------------------------------
// People a minute who come to a rank. density is how full the roads are (rhythm.js): 36 a minute at seven on a weekday,
// 14 at noon, 8 at eight in the evening, 2 before midnight. From five to nine in the evening there are never fewer
// than six (nine at a big rank), or a Sunday in December would leave a driver with nobody to drive.
export function flow(size, density, { hour = 12, date = null, wet = 0, long = false, strike = false, boost = 1 } = {}) {
  let n = size * (1 + 35 * density * density)
  if (wet > 0.3) n *= 1.2
  if (date && monthEnd(date)) n *= 1.3
  if (date && long && festive(date)) n *= 2
  if (strike) n *= 2
  n *= boost
  return hour >= 5 && hour < 21 ? max(6 * max(1, size), n) : max(1, n)
}
// How many stand there already when a taxi pulls in: what came while nobody was loading, a little different at every
// rank and every hour, and the same whoever asks (the board, the map, the marshal).
// most: more than a rank would hold otherwise, after a train.
export function waiting(rank, people, { day = 0, hour = 12, left = null, since = 0, most = 0 } = {}) {
  let h = 2166136261
  for (const c of rank.id + day + '/' + floor(hour)) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const full = round(clamp(people * (0.45 + 0.4 * ((h >>> 0) / 4294967296)), people > 3 ? 3 : 1, 26))
  return left === null ? full : min(max(full, most), round(left + (people * since) / 60))
}

// ---- who gets in -------------------------------------------------------------------------------------------------
// seats: how many they take. pays: of an ordinary fare. slow: seconds to get in or out. likely(hour, weekday): against 60 ordinary people.
const work = (d) => d >= 1 && d <= 5
export const TYPES = {
  plain: { name: 'Passenger', likely: () => 60 },
  late: { name: 'Late for work', about: 'Likes it when you fly', likely: (h, d) => (work(d) && h >= 5 && h < 10 ? 30 : h >= 13 && h < 15 ? 8 : 3) },
  gogo: { name: 'Gogo with bags', about: 'Hates hard braking', slow: 4, likely: (h) => (h >= 7 && h < 18 ? 10 : 3) },
  student: { name: 'Student', about: 'Half fare on a student card', pays: 0.5, likely: (h, d) => (work(d) && h >= 7 && h < 20 ? 12 : 2) },
  choir: { name: 'Church choir', about: 'No radio: they sing', likely: (h, d) => (d === 0 && h >= 6 && h < 15 ? 34 : d === 6 && h >= 17 ? 10 : 1) },
  sleeper: { name: 'Fast asleep', about: 'Hoot before his stop', likely: (h) => (h >= 17 || h < 7 ? 12 : 4) },
  trader: { name: 'Trader with stock', about: 'Pays for two seats', seats: 2, pays: 2, slow: 3, likely: (h) => (h >= 5 && h < 18 ? 8 : 2) },
  uncle: { name: 'Uncle with a story', about: 'Ask him nothing', likely: (h) => (h >= 18 || h < 2 ? 14 : 0) },
  short: { name: 'R15 short', about: 'Let it go, or not', likely: () => 3 },
}
export function anybody(random, hour = 12, weekday = 3) {
  const all = Object.entries(TYPES).map(([id, t]) => [id, t.likely(hour, weekday)])
  let r = random() * all.reduce((n, [, w]) => n + w, 0)
  for (const [id, w] of all) if ((r -= w) < 0) return id
  return 'plain'
}

// ---- fares and change --------------------------------------------------------------------------------------------
export const FARE = { flag: 24, km: 4 }
export const FUEL_BASE = 21.6
// Temporary petrol-hike fare adjustment (+R2 from R23/L, +R4 from R25/L) when fuel prices climb.
export const fuelSurcharge = (price = FUEL_BASE) => (!Number.isFinite(price) || price < 23 ? 0 : price >= 25 ? 4 : 2)
export const fareFor = (metres, opts = null) => max(26, 2 * round((FARE.flag + (FARE.km * metres) / 1000) / 2)) + (opts && typeof opts === 'object' ? max(0, round(opts.surcharge || 0)) : 0)
export const CHANGE = { seconds: 9, little: -6, silent: -4, row: 5, prize: 50, slow: 40 / 3.6, gap: 13 }

// Inter-city express corridors: longer high-fare runs between major hubs (never alters routesOf()).
export const EXPRESS_CORRIDORS = [
  { id: 'express:bree-bosman', from: 'bree-street', to: 'bosman', name: 'Bree ↔ Bosman Express', fareMult: 1.45 },
  { id: 'express:soweto-sandton', from: 'soweto', to: 'sandton', name: 'Soweto ↔ Sandton Express', fareMult: 1.4 },
  { id: 'express:bara-noord', from: 'bara', to: 'noord', name: 'Bara ↔ Noord Express', fareMult: 1.35 },
  { id: 'express:mamelodi-bosman', from: 'mamelodi', to: 'bosman', name: 'Mamelodi ↔ Bosman Express', fareMult: 1.35 },
]
export function expressRoutes(ranks = []) {
  const byId = new Map(ranks.map((r) => [r.id, r]))
  const out = []
  for (const c of EXPRESS_CORRIDORS) {
    const a = byId.get(c.from), b = byId.get(c.to)
    if (!a || !b) continue
    const straight = round(hypot(b.x - a.x, b.z - a.z))
    out.push({ id: c.id, from: a.id, to: b.id, fromName: a.at, name: b.at, label: c.name, length: 'long', express: true, fareMult: c.fareMult, x: b.x, z: b.z, sign: 'up', straight })
    out.push({ id: c.id + ':rev', from: b.id, to: a.id, fromName: b.at, name: a.at, label: c.name, length: 'long', express: true, fareMult: c.fareMult, x: a.x, z: a.z, sign: 'up', straight })
  }
  return out
}
export const expressFare = (metres, mult = 1.4, surcharge = 0) => 2 * round((fareFor(metres, { surcharge }) * mult) / 2)

// A note comes forward for a few people: how much goes back? Three answers, all different, exactly one of them right;
// the wrong ones are the slips people make: one person too many or too few, or ten rand out.
export function changeQuestion(random, each) {
  let n = 1 + floor(random() * 4)
  while (n > 1 && n * each > 200) n--
  const due = n * each, notes = [50, 100, 200, 400].filter((x) => x >= due)
  const note = notes[random() < 0.8 ? 0 : min(1, notes.length - 1)] ?? due, right = note - due
  const pool = [right - each, right + each, right + 10, right - 10, right + 20, right - 20, right + 5].filter((x) => x >= 0 && x < note && x !== right)
  const wrong = []
  while (wrong.length < 2 && pool.length) { const x = pool.splice(floor(random() * pool.length), 1)[0]; if (!wrong.includes(x)) wrong.push(x) }
  for (let k = 1; wrong.length < 2; k++) if (!wrong.includes(right + 10 * k)) wrong.push(right + 10 * k)
  const answers = [...wrong]
  answers.splice(floor(random() * 3), 0, right)
  return { n, each, note, due, right, answers }
}

// ---- one trip ----------------------------------------------------------------------------------------------------
export const MOOD = {
  start: 70, crash: -15, scrape: -4, bumped: -2, jolt: -2, joltGap: 3, pothole: -3, speeding: -1, hurry: 0.5, music: 8, chase: -1, squeeze: -10,
  kerb: 3, off: -3, past: -8, wrong: -2, waiting: -1,
}
export const TIP = [2, 5], WAITED = 22 // seconds stood still for nothing before they start to sigh
const CLEAN = 1.2, HELP = 0.9

// metres: the way as driven. start: the mood they get in with. boom: how far the radio lifts it. rate: the driver's
// standing. times: what a seat costs against an ordinary day, cut: the driver's share of the load (taxiassoc.js has both).
// kerb: a load from the side of the road, not from a rank. fixed: a charter, paid with one sum: everybody rides
// to the end, and nobody has a fare or needs change.
export function createTrip({ metres, random = Math.random, hour = 12, weekday = 3, kerb = false, start = MOOD.start, boom = MOOD.music, rate = 1, helper = false, times = 1, cut = 1, fixed = 0, surcharge = 0, roofRack = false, bullbar = false, stops = 0 } = {}) {
  let serial = 0, done = 0, mood = clamp(start, 0, 100), carried = 0, fares = 0, tips = 0, wrong = 0, lifted = 0, sung = 0
  let owed = 0, asked = 0, clock = 0, askedAt = -1e9, quiet = 0, jolt = 0, lean = 0, sore = 0, away = false, dirty = false, closed = false
  const riders = [], why = {}, tally = { jolts: 0, fast: 0, hits: 0, holes: 0, blue: 0, clock: 0 } // what a charter is judged by
  // People who live near each other get out together: a few places along the way, not one for every head.
  const places = []
  const stopCount = stops > 0 ? stops : clamp(floor(metres / 850), 1, 6)
  for (let k = 0; k < stopCount; k++) places.push(metres * (0.4 + (0.5 * (k + 0.2 + 0.6 * random())) / stopCount))
  const taken = () => riders.reduce((n, r) => n + r.seats, 0)
  function feel(n, what) {
    const was = mood
    mood = clamp(mood + n, 0, 100)
    if (what) why[what] = (why[what] ?? 0) + mood - was
    return mood - was
  }

  // Somebody gets in; null when there is no seat for them. Past SEATS only while squeeze says so.
  function board(type = anybody(random, hour, weekday), { squeeze = false } = {}) {
    const t = TYPES[type] ?? TYPES.plain, seats = type === 'trader' && roofRack ? 1 : (t.seats ?? 1)
    if (closed || taken() + seats > (squeeze ? MOST : SEATS)) return null
    const later = places.filter((p) => p > done + max(450, (metres - done) * 0.25))
    const multiCharter = fixed && stops > 0 && later.length && random() < 0.65
    const to = (fixed && !multiCharter) || (!fixed && (random() < 0.6 || !later.length)) ? metres : later[floor(random() * later.length)]
    const fare = fixed ? 0 : 2 * round((fareFor(to - done, { surcharge }) * (t.pays ?? 1) * times) / 2)
    const r = { id: ++serial, type, seats, from: done, to, fare, asleep: type === 'sleeper' }
    riders.push(r)
    fares += fare
    carried++
    // At a rank the money comes forward row by row once they are moving; at the kerb about every second one has a note.
    if (away && !fixed && random() < 0.5) owed++
    return r
  }
  // The doors close: what the load is.
  function leave() {
    away = true
    if (!fixed) owed = kerb ? 1 : clamp(round(riders.length / 6), 1, metres < 4e3 ? 2 : metres < 7600 ? 3 : 4)
    if (taken() > SEATS) feel(MOOD.squeeze, 'squeezed in')
  }
  // The next place somebody wants to get out before the end, or null.
  function next() {
    let at = Infinity
    for (const r of riders) if (r.to < metres - 40 && r.to < at) at = r.to
    if (at === Infinity) return null
    // Whoever cuts a corner past two stops hears about it once.
    const who = riders.filter((r) => abs(r.to - at) < 60 || r.to < done - 60)
    return { at, who, asleep: who.every((r) => r.asleep) }
  }
  // One frame of the drive. s: { done: metres along the way, v: m/s, over: km/h above the limit, brake and turn: m/s²
  // felt in the seats, music, stars, stop: they stand still for a reason }. Returns what they have to say about it.
  function drive(dt, s) {
    const news = []
    clock += dt
    done = clamp(max(done, s.done ?? 0), 0, metres)
    if (!riders.length) return news
    tally.clock += dt
    const has = (t) => riders.some((r) => r.type === t)
    // A foot flat on the brake throws them forward; a dab does not. The same goes for a corner.
    jolt = max(0, jolt + (s.brake > 5.5 ? dt : -dt * 1.5))
    lean = max(0, lean + (s.turn > 5 ? dt : -dt * 1.5))
    sore -= dt
    if (sore <= 0 && (jolt > 0.9 || lean > 0.7)) {
      const what = jolt > 0.9 ? 'hard braking' : 'hard corners'
      feel(MOOD.jolt * (jolt > 0.9 && has('gogo') ? 2 : 1), what)
      tally.jolts++
      news.push(jolt > 0.9 ? 'brake' : 'corner')
      sore = MOOD.joltGap; jolt = lean = 0
    }
    if (s.over > 10) tally.fast += dt
    if (s.over > 20) {
      // Whoever is late for work enjoys it as much as the others do not.
      const hurry = riders.filter((r) => r.type === 'late').length / riders.length
      feel((MOOD.speeding + (MOOD.hurry - MOOD.speeding) * hurry) * dt, hurry > 0.67 ? 'flying' : 'speeding')
      news.push(hurry > 0.67 ? 'flying' : 'speeding')
    }
    if (s.stars > 0) { feel(MOOD.chase * dt, 'the chase'); dirty = true; tally.blue += dt; news.push('chase') }
    if (has('choir')) {
      if (s.music) { feel(-0.35 * dt, 'the radio'); news.push('radio') } else if (sung < 6 && s.v > 3) { sung += 0.2 * dt; feel(0.2 * dt, 'the singing'); news.push('song') }
    } else if (s.music && lifted < boom && s.v > 3) { lifted += 0.25 * dt; feel(0.25 * dt, 'the music') }
    quiet = s.v < 1 && !s.stop ? quiet + dt : 0
    if (quiet > WAITED) { feel(MOOD.waiting * 0.5 * dt, 'the waiting'); news.push('waiting') }
    return news
  }
  // kind: crash, scrape, pothole, or bumped: somebody drove into a taxi that stood still, and everybody saw who it was.
  function hit(kind) {
    if (!riders.length || MOOD[kind] === undefined) return 0
    if (kind === 'pothole') tally.holes++
    else if (kind !== 'bumped') { dirty = true; tally.hits++ }
    const delta = kind === 'scrape' && bullbar ? round(MOOD.scrape * 0.5) : MOOD[kind]
    return feel(delta, { crash: 'crashes', scrape: 'scrapes', pothole: 'potholes', bumped: 'other drivers' }[kind])
  }
  // The car stands off metres from where they asked to get out.
  function stop(off, who = next()?.who ?? []) {
    const out = who.filter((r) => riders.includes(r))
    if (!out.length || off > 60) return null
    let tip = 0
    for (const r of out) { riders.splice(riders.indexOf(r), 1); if (off <= REACH) tip += TIP[0] + floor(random() * (TIP[1] - TIP[0] + 1)) }
    tips += tip
    const n = off <= REACH ? feel(r2(out) ? 0 : MOOD.kerb, 'good stops') : feel(MOOD.off, 'walking back')
    return { out, tip, mood: n }
  }
  const r2 = (out) => out.every((r) => r.missed)
  // More than 60 m past it. They will take the next chance, and say so.
  function past(who = next()?.who ?? []) {
    const awake = who.filter((r) => !r.asleep), slept = who.filter((r) => r.asleep)
    // Nobody hooted: he sleeps to the end of the line, and will have to come back.
    for (const r of slept) { r.to = metres; r.lost = true }
    for (const r of awake) { r.missed = true; r.to = min(metres, done + 150) }
    if (awake.length) dirty = true
    return feel(awake.length ? MOOD.past : slept.length ? MOOD.off : 0, awake.length ? 'missed stops' : 'slept past it')
  }
  // The taxi was put down further along the way (a tow truck, a jump over the map): whoever was to get out before that
  // place rides on to the end, and nobody holds it against the driver.
  function skip(at) {
    done = clamp(max(done, at), 0, metres)
    for (const r of riders) if (r.to < done + 60) r.to = metres
  }
  // A hoot wakes whoever sleeps, if his stop is near.
  function wake(at = Infinity) {
    const up = riders.filter((r) => r.asleep && r.to < metres && r.to - done < at)
    for (const r of up) r.asleep = false
    return up
  }
  // Somebody at the kerb who wanted another line: he looks in, shakes his head and the light goes red.
  const mistaken = () => feel(riders.length ? MOOD.wrong : 0, 'wrong signs')

  // Money comes forward: a question, or null while there is none. Never two on top of each other.
  function ask() {
    if (owed <= 0 || helper || closed || !riders.length || clock - askedAt < CHANGE.gap) return null
    owed--
    asked++
    askedAt = clock
    return changeQuestion(random, 2 * round((fareFor(metres, { surcharge }) * times) / 2))
  }
  // given: the rand handed back, or null when nobody answered.
  function answer(q, given) {
    if (given === null || given === undefined) return { right: false, mood: feel(CHANGE.silent, 'the change') }
    if (given === q.right) return { right: true, mood: 0 }
    if (given < q.right) return { right: false, little: true, mood: feel(CHANGE.little, 'the change') }
    wrong += given - q.right
    return { right: false, lost: given - q.right, mood: 0 }
  }
  // One who is R15 short of the fare: let it go, or make him pay.
  function short(r, let_) {
    if (let_) { fares -= 15; r.fare -= 15; return feel(3, 'a kindness') }
    return feel(-5, 'hard words')
  }
  // Everybody out with their money back: a chase they did not ask for.
  function refund() {
    const n = riders.length, back = riders.reduce((k, r) => k + r.fare, 0)
    fares -= back
    riders.length = 0
    dirty = true
    return { n, back }
  }
  // The last ones in get out again until everybody has a seat, with their money back.
  function unload() {
    const out = []
    while (taken() > SEATS) out.push(riders.pop())
    fares -= out.reduce((k, r) => k + r.fare, 0)
    carried -= out.length
    return out
  }
  function tip(n) { tips += n }
  // The end of the line. Paid once. broken: a charter that went wrong.
  function finish({ broken = false } = {}) {
    const last = riders.length
    if (!closed && last && mood >= 50) tips += round((last * mood) / 70)
    // A charter is paid as it was agreed: what it was about can halve it, the mood cannot.
    if (fixed) {
      riders.length = 0
      closed = true
      const pay = 10 * round((fixed * (broken ? 0.5 : 1) + tips) / 10)
      return { pay, before: pay, fares: fixed, tips, wrong: 0, mood: round(mood), factor: 1, clean: !dirty, broken, carried, last, lost: 0, why: { ...why } }
    }
    const lost = riders.filter((r) => r.lost).length
    riders.length = 0
    closed = true
    const factor = 0.85 + (0.3 * mood) / 100, before = max(0, fares + tips - wrong), clean = !dirty && carried > 0
    const pay = 10 * round((before * factor * (clean ? CLEAN : 1) * (helper ? HELP : 1) * rate * cut) / 10)
    return { pay, before, fares, tips, wrong, mood: round(mood), factor, clean, helped: helper, carried, last, lost, why: { ...why } }
  }
  return {
    metres, riders, tally, board, leave, next, drive, hit, stop, past, skip, wake, mistaken, ask, answer, short, refund, unload, tip, finish, feel, taken,
    get done() { return done }, get mood() { return mood }, get carried() { return carried }, get fares() { return fixed || fares }, get tips() { return tips }, get wrong() { return wrong },
    get aboard() { return riders.length }, get free() { return max(0, SEATS - taken()) }, get away() { return away }, get owed() { return owed }, get asked() { return asked }, get clean() { return !dirty }, get why() { return why },
    foul() { dirty = true },
  }
}

// ---- charters ------------------------------------------------------------------------------------------------------
// From Route captain a load a day is booked for one sum, with one thing to look after; half of it when that goes wrong.
// wrong(tally, metres): what went wrong, in words, or null while it goes well. now(tally, metres): how it stands.
const seconds = (metres) => round(metres / 9 + 45)
export const CHARTERS = [
  { id: 'wedding', name: 'A wedding party', passengers: ['gogo', 'plain', 'plain'], text: 'Fourteen hats, and a cake with three floors on somebody’s lap.', rule: 'One jolt and no more: hard braking or a hard corner', wrong: (t) => (t.jolts > 1 ? 'The cake is on the floor' : null), now: (t) => (t.jolts ? 'One jolt already' : 'The cake stands') },
  { id: 'cup', name: 'Supporters with vuvuzelas', passengers: ['late', 'plain'], text: 'Kick-off does not wait, and neither do they.', rule: 'Be there before kick-off', wrong: (t, m) => (t.clock > seconds(m) ? 'They have kicked off' : null), now: (t, m) => 'Kick-off in ' + max(0, round(seconds(m) - t.clock)) + ' s' },
  { id: 'choir', name: 'The choir, on its way to a competition', passengers: ['choir'], text: 'They rehearse on the way, and they pray when you hurry.', rule: 'Never 10 km/h over the limit for more than five seconds', wrong: (t) => (t.fast > 5 ? 'They have lost their voices, and their nerves' : null), now: (t) => (t.fast > 0.5 ? 'Too fast for ' + round(t.fast) + ' s of 5' : 'They sing') },
  { id: 'stokvel', name: 'The stokvel and its plates', passengers: ['gogo'], text: 'Two hundred plates, a hundred glasses and one three-legged pot.', rule: 'Not one scratch on the taxi', wrong: (t) => (t.hits ? 'That was a hundred plates' : null), now: () => 'Not a plate broken' },
  { id: 'bakery', name: 'The night shift of a bakery', passengers: ['sleeper'], text: 'They sleep before the door is shut.', rule: 'Two potholes at the most', wrong: (t) => (t.holes > 2 ? 'They are all awake now' : null), now: (t) => (t.holes ? t.holes + (t.holes === 1 ? ' pothole' : ' potholes') + ' of 2' : 'Fast asleep') },
  { id: 'court', name: 'Witnesses for the court', passengers: ['plain', 'uncle'], text: 'They have seen enough blue lights for one lifetime.', rule: 'No blue lights behind you', wrong: (t) => (t.blue > 1 ? 'They have seen blue lights again' : null), now: () => 'Quiet behind you' },
  { id: 'campus', name: 'Morning campus run', passengers: ['student'], stops: 3, text: 'Fourteen students and two lecturers with papers at eight, and three stops along the way.', rule: 'Arrive before the lecture bell', wrong: (t, m) => (t.clock > round(seconds(m) * 1.15) ? 'The exam hall doors are shut' : null), now: (t, m) => 'Bell in ' + max(0, round(seconds(m) * 1.15 - t.clock)) + ' s' },
  { id: 'clinic', name: 'Hospital clinic shuttle', passengers: ['gogo', 'plain'], text: 'Nurses and outpatients heading to Bara for the early round.', rule: 'No hard braking and at most one pothole', wrong: (t) => (t.jolts > 0 ? 'Somebody dropped the clinic cooler' : t.holes > 1 ? 'Too rough for the clinic round' : null), now: (t) => (t.holes ? '1 pothole of 1' : 'Smooth and steady') },
  { id: 'airport', name: 'Airport express', passengers: ['late'], text: 'Suitcases stacked high and a boarding gate that closes without waiting.', rule: 'Beat the boarding clock with not a single hit', wrong: (t, m) => (t.hits ? 'A suitcase split open on the floor' : t.clock > round(seconds(m) * 0.88) ? 'The boarding gate has closed' : null), now: (t, m) => 'Boarding closes in ' + max(0, round(seconds(m) * 0.88 - t.clock)) + ' s' },
  { id: 'funeral', name: 'Funeral convoy', passengers: ['choir', 'gogo'], text: 'Dressed in black, white ribbons on the mirrors, keeping a dignified pace.', rule: 'No scrapes and never over the speed limit for more than two seconds', wrong: (t) => (t.hits ? 'The ribbon came off the mirror' : t.fast > 2 ? 'Too fast for a convoy' : null), now: (t) => (t.fast > 0.5 ? 'Ease back: ' + round(t.fast) + ' s of 2' : 'Keeping convoy pace') },
]
export const charterOf = (day) => CHARTERS[((floor(day) * 7 + 2) % CHARTERS.length + CHARTERS.length) % CHARTERS.length]
export const charterPay = (metres) => 10 * round(clamp(1500 + (230 * metres) / 1000, 2500, 4000) / 10)
export const charterRiderType = (charter, i = 0) => {
  const list = charter?.passengers
  return Array.isArray(list) && list.length ? list[i % list.length] : 'plain'
}

// ---- KSS counts heads & roadworthiness ---------------------------------------------------------------------------
export const ROADWORTHY_FINE = 750
export const KSS_BRIBE = { price: 450, risk: 0.2 }
// Checks carwear.js parts (or explicit lights/tyres/brakes metrics) for roadworthiness defects.
export function roadworthiness(wear = null) {
  if (!wear || typeof wear !== 'object') return { ok: true, defects: [], fine: 0 }
  const defects = []
  const wheels = Array.isArray(wear.wheels) ? wear.wheels : []
  if (wheels.some((w) => w >= 0.45) || (Number.isFinite(wear.tyres) && wear.tyres <= 0.25)) defects.push('worn tyres')
  if ((wear.lights === false || (Number.isFinite(wear.lights) && wear.lights <= 0.3)) || wear.windows?.left || wear.windows?.right) defects.push('broken lights or glass')
  if ((Number.isFinite(wear.brakes) && wear.brakes <= 0.3) || (Number.isFinite(wear.pads) && wear.pads <= 0.25) || (Number.isFinite(wear.suspension) && wear.suspension >= 0.55)) defects.push('worn brakes')
  if (Number.isFinite(wear.engine) && wear.engine >= 0.6) defects.push('smoking engine')
  const fine = min(ROADWORTHY_FINE * 2, defects.length * ROADWORTHY_FINE)
  return { ok: defects.length === 0, defects, fine }
}
// What it comes to at the side of the road. The first time without a permit is a warning.
export function headcount({ taken = 0, permit = true, warned = false, wear = null } = {}) {
  const over = max(0, taken - SEATS), squeeze = over ? FINES.squeeze : 0, paper = permit || !warned ? 0 : FINES.permit
  if (!wear) return { over, squeeze, paper, fine: squeeze + paper, warning: !permit && !warned }
  const rw = roadworthiness(wear)
  return { over, squeeze, paper, defects: rw.defects, wearFine: rw.fine, fine: squeeze + paper + rw.fine, warning: !permit && !warned }
}

// ---- the driver --------------------------------------------------------------------------------------------------
export const LADDER = [
  { at: 0, name: 'Spare driver', rate: 1, gives: 'Another man’s taxi on his day off' },
  { at: 60, name: 'Regular', rate: 1.08, gives: 'The long lines' },
  { at: 180, name: 'Front of the line', rate: 1.16, gives: 'A helper in the front seat who does the change' },
  { at: 450, name: 'Route captain', rate: 1.25, gives: 'Charters' },
  { at: 1000, name: 'Rank elder', rate: 1.35, gives: 'A home rank, where people wait for you' },
  { at: 2000, name: 'Line legend', rate: 1.5, gives: 'Every rank loads you as if it were home' },
]
// What a load brings a spare driver, from a poor trip to a good one (tests/taxirun.test.mjs drives a few hundred of each).
export const PAYS = { kerb: [300, 560], short: [480, 1000], middle: [660, 1300], long: [900, 1800] }
export const HOME = 1.25 // a queue at the home rank
export const stepAt = (carried) => { let i = 0; while (i < LADDER.length - 1 && carried >= LADDER[i + 1].at) i++; return i }
const ROUTES = 150 // records kept

export function createTaxi(storage = null) {
  const num = (x, most = 1e9) => (Number.isFinite(x) && x > 0 ? min(most, x) : 0)
  const whole = (x, most) => floor(num(x, most))
  let raw = null
  try { raw = JSON.parse(storage?.getItem(TAXI_KEY) ?? 'null') } catch {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) raw = {}
  const s = {
    v: 1, carried: whole(raw.carried, 1e7), trips: whole(raw.trips, 1e7), clean: whole(raw.clean, 1e7), best: whole(raw.best, 1e6), earned: whole(raw.earned), change: whole(raw.change, 1e6),
    permit: num(raw.permit), warned: raw.warned === true, charter: Number.isInteger(raw.charter) ? raw.charter : null, home: typeof raw.home === 'string' ? raw.home.slice(0, 60) : null, helper: raw.helper === true, routes: {}, parts: {},
  }
  s.clean = min(s.clean, s.trips)
  if (raw.routes && typeof raw.routes === 'object') for (const [id, r] of Object.entries(raw.routes).slice(0, ROUTES)) if (Array.isArray(r) && whole(r[0], 1e6) && id.length < 120) s.routes[id] = [whole(r[0], 1e6), whole(r[1], 1e6)]
  if (raw.parts && typeof raw.parts === 'object' && !Array.isArray(raw.parts)) s.parts = raw.parts
  let changed = false
  const save = () => { changed = false; try { storage?.setItem(TAXI_KEY, JSON.stringify(s)) } catch {} }

  const taxi = {
    get carried() { return s.carried }, get trips() { return s.trips }, get clean() { return s.clean }, get best() { return s.best }, get earned() { return s.earned }, get streak() { return s.change }, get home() { return s.home },
    get step() { return stepAt(s.carried) },
    get rank() { return LADDER[stepAt(s.carried)] },
    // The next rung, and how many people are still to be carried; null at the top.
    get next() { const n = LADDER[stepAt(s.carried) + 1]; return n ? { ...n, left: n.at - s.carried } : null },
    get rate() { return taxi.rank.rate },
    get long() { return taxi.step >= 1 }, get mayHelp() { return taxi.step >= 2 }, get mayCharter() { return taxi.step >= 3 }, get mayHome() { return taxi.step >= 4 },
    get helper() { return s.helper && taxi.mayHelp },
    set helper(on) { s.helper = !!on; changed = true },
    routes: s.routes,
    // What else belongs to the trade and lives in the same save (the associations, the way the taxi is dressed).
    part(name) { const p = s.parts[name]; return (s.parts[name] = p && typeof p === 'object' && !Array.isArray(p) ? p : {}) },
    dirty() { changed = true },
    save() { if (changed) save() },
    setHome(id) { if (!taxi.mayHome) return false; s.home = id; changed = true; return true },
    // How much sooner a rank fills for this driver.
    boost: (rank) => (taxi.step >= 5 || (taxi.mayHome && s.home === rank?.id) ? HOME : 1),
    permitLeft: (played) => max(0, s.permit - played),
    get warned() { return s.warned },
    warn() { s.warned = true; changed = true },
    // One charter a day of the game, whether it goes well or not.
    get chartered() { return s.charter },
    charter(day) { s.charter = floor(day); save() },
    // Another two hours on top of what is left.
    renew(played) { s.permit = max(played, s.permit) + PERMIT.minutes * 60; save() },
    // The change, right or wrong. Every fifth right one in a row pays.
    counted(right) { s.change = right ? s.change + 1 : 0; changed = true; return right && s.change % CHANGE.row === 0 },
    // A trip is over: r from trip.finish(), id the line it was driven on (null: from the kerb). Written once. hired: a
    // sum somebody agreed to, which is no record of a load.
    done(r, id = null, { hired = false } = {}) {
      const was = taxi.step
      s.carried += r.carried; s.earned += r.pay
      if (r.carried) s.trips++
      if (r.clean) s.clean++
      const record = !hired && r.pay > s.best && s.trips > 1
      if (!hired) s.best = max(s.best, r.pay)
      if (id) {
        const o = s.routes[id] ?? [0, 0], keys = Object.keys(s.routes)
        if (!s.routes[id] && keys.length >= ROUTES) delete s.routes[keys.reduce((a, b) => (s.routes[b][0] < s.routes[a][0] ? b : a))]
        s.routes[id] = [o[0] + 1, max(o[1], r.pay)]
      }
      save()
      return { up: taxi.step > was ? taxi.rank : null, record }
    },
  }
  return taxi
}
