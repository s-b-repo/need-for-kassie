// The taxi associations, worked out away from the road (taxifeud.js puts them on it): who runs which rank, what each of
// them thinks of you, what a meeting settles, and the days on which nobody drives. There are five, and all five are
// invented, like everybody in them. It is a trade of hooting, blocking, money and talk: nobody in it carries anything
// but a phone and a grudge.
//
//   ownerOf(rank)                     the id of whoever runs that rank, or null: stations and malls are open to anybody
//   stayNow(date, hour, over)         'today', 'tomorrow' or null: the days nobody drives; the date alone decides which
//   mediatorRanks(ranks, from)        three ranks near a place for the drive that can end such a day
//   const assoc = createAssociations(part, { changed })   part: its place in the one save of the trade (taxi.js part())
//   assoc.tension(id)                 0 to 100, between your side and theirs
//   assoc.loaded(rank, { ... })       a load left that rank: { id, levy, crossed }; crossed: the lines it went over on
//                                     the way up, 'warn', 'talk', 'box', 'shut', each once a crossing
//   assoc.hailed(id, { ... })         a hand taken in front of one of their taxis
//   assoc.closedFor(rank, played)     seconds until a rank lets you load again; always 0 at your own and at an open one,
//                                     and as soon as they have calmed down: a talk over meat opens it at once
//   assoc.meet(id, answer)            'pay', 'share' or 'refuse'
import { ENOUGH } from './taxi.js'

const { abs, floor, hypot, max, min, round } = Math
const clamp = (x, a, b) => max(a, min(b, x))

// place: where they are at home on the map (metres, y is north).
export const ASSOCIATIONS = {
  crown: { name: 'Egoli Crown', area: 'Johannesburg and the northern suburbs', colour: '#ffce38', chair: 'Bra Lucky', place: [6500, -15500] },
  star: { name: 'Kasi Star', area: 'Soweto and the West Rand', colour: '#ff8a3d', chair: 'Ma Dineo', place: [-10500, -24500] },
  reef: { name: 'Reef Riders', area: 'The East Rand', colour: '#7fd0ff', chair: 'Oom Faan', place: [23000, -23000] },
  jacaranda: { name: 'Jacaranda Line', area: 'Pretoria and the north', colour: '#c9a2ff', chair: 'Mme Refilwe', place: [18500, 27000] },
  farm: { name: 'Farm and River', area: 'Orange Farm and the Vaal', colour: '#8ddb6a', chair: 'Baba Themba', place: [-6000, -53000] },
}
export const IDS = Object.keys(ASSOCIATIONS)
export const OPEN = '#dfe6ee' // the colour of a rank that nobody runs
// The middle of town belongs to nobody and is claimed by four of them, a rank each.
const CLAIMED = { 'bree-street': 'star', noord: 'crown', faraday: 'farm', eastgate: 'reef' }

export const JOIN = { people: 180, fee: 2500, levy: 20, faster: 1.2 }
// calm: seconds of play for each point that wears off. guest: a load of a driver who is too new to be a danger to
// anybody. stay: a load on a day on which nobody drives.
export const TENSION = { load: 6, guest: 2, hail: 2, stay: 10, away: 3, calm: 300, warn: 40, talk: 60, box: 70, shut: 90 }
export const SHUT_FOR = 20 * 60 // seconds of play
export const BOXED = 25 // points that go with it once they have had their way
export const MEETING = { price: 3000, to: 20, share: 0.3, trips: 10, more: 10 }
export const STANDING = [[0, 'New face'], [15, 'Known at the rank'], [40, 'A seat at the table'], [90, 'Vice-chair']]
export const KNOWN = 15, VOTE = 40, CHAIR = 90 // standing: more hoots a load, a vote a month, no levy
export const CHAIR_UPGRADE = { at: 150, name: 'Chair', cutBonus: 1.05, extraHoots: 1 }
export const RULES = {
  levy: { name: 'A lower levy', text: 'R10 a load and not R20', levy: 10 },
  late: { name: 'A late line', text: 'Their ranks load until midnight as they do at six', late: true },
  paint: { name: 'Paint for the ranks', text: 'A rank people like to stand at: a queue that fills a tenth faster', faster: 1.1 },
}
// Expanded monthly rules (bringing the full monthly ballot from 3 to 6 while keeping RULES intact).
export const EXTRA_RULES = {
  fuel: { name: 'Bulk fuel rebate', text: 'Twelve per cent off petrol at every forecourt this month', fuelCut: 0.12 },
  workshop: { name: 'Association workshop deal', text: 'Fifteen per cent off repairs and fleet servicing for Vaya 16s', repairCut: 0.15 },
  shield: { name: 'Fleet turf shield', text: 'Rivals leave your fleet drivers in peace all month', shield: true },
}
export const ALL_RULES = { ...RULES, ...EXTRA_RULES }
// NPC Turf Flashpoints when two associations' grudge climbs over the threshold.
export const FLASHPOINT = { threshold: 28, surge: 1.6, calm: 22, standing: 6, pay: 6500, seconds: 300, ranks: ['bree-street', 'noord', 'faraday', 'eastgate'] }
// How they get on among themselves when nobody does anything about it.
const GRUDGE = { 'crown|star': 34, 'crown|farm': 20, 'crown|reef': 22, 'crown|jacaranda': 14, 'farm|star': 28, 'reef|star': 10, 'farm|reef': 12, 'jacaranda|reef': 18, 'jacaranda|star': 6, 'farm|jacaranda': 8 }
const pair = (a, b) => (a < b ? a + '|' + b : b + '|' + a)

// Whose streets these are (z is south).
export function areaOf(x, z) {
  let best = null, near = Infinity
  for (const id of IDS) { const [a, b] = ASSOCIATIONS[id].place, d = hypot(x - a, -z - b); if (d < near) { near = d; best = id } }
  return best
}
export const ownerOf = (rank) => (!rank || rank.kind !== 'rank' ? null : CLAIMED[rank.id] ?? areaOf(rank.x, rank.z))
export const colourOf = (rank) => ASSOCIATIONS[ownerOf(rank)]?.colour ?? OPEN

// ---- the days nobody drives ------------------------------------------------------------------------------------
// One day in every fourteen, and the date says which: the same for everybody, never two in a row, known the evening before.
export const STAY = { from: 5, to: 20, told: 17, blockade: 0.25, block: 4000 } // a chance of a quarter for every four kilometres
export const dayOf = (date) => floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5)
export const monthOf = (date) => date.getFullYear() * 12 + date.getMonth()
const mix = (n) => { let h = Math.imul(n ^ 0x5bd1e995, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0 }
const DEMANDS = ['ranks with a roof on them', 'fewer fines for the same broken tail lamp', 'a petrol price somebody can drive on', 'permits that come in this lifetime', 'potholes that stay filled for a week', 'toilets at the ranks']
export function stayAway(date) {
  const n = dayOf(date), block = floor(n / 14)
  if (n - block * 14 !== 1 + (mix(block) % 12)) return null
  return { about: DEMANDS[mix(block + 7) % DEMANDS.length], times: 1.5 + (mix(block + 3) % 6) / 10 }
}
// over: the dayOf a stay-away that was called off.
export function stayNow(date, hour, over = null) {
  if (hour >= STAY.from && hour < STAY.to && stayAway(date)) return dayOf(date) === over ? null : 'today'
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 12)
  return (hour >= STAY.told && stayAway(next)) || (hour < STAY.from && stayAway(date)) ? 'tomorrow' : null
}
// What people pay on such a day: one and a half times the fare, up to two and a half when everybody wants to get to work or home.
export const stayFare = (day, hour) => clamp(round(10 * (day.times + ((hour >= 6 && hour < 9) || (hour >= 15 && hour < 18) ? 0.5 : 0))) / 10, 1.5, 2.5)
export const blockadeChance = (metres) => min(0.7, STAY.blockade * max(1, metres / STAY.block))

// The mediator is driven from rank to rank while everybody else sits in a hall. way: metres as the crow flies between
// the three that eight minutes are enough for, and not too much.
export const MEDIATOR = { seconds: 480, pay: 12000, calm: 40, standing: 10, way: 4200, talk: 5, tries: 2 }
// Three ranks near the car, of three owners where there are as many. He waits at the first.
export function mediatorRanks(ranks, from) {
  const near = ranks.filter((r) => ownerOf(r)).map((r) => ({ r, d: hypot(r.x - from.x, r.z - from.z) })).sort((a, b) => a.d - b.d).slice(0, 12)
  let best = null
  for (const a of near) for (const b of near) for (const c of near) {
    if (a === b || b === c || a === c) continue
    const way = hypot(a.r.x - b.r.x, a.r.z - b.r.z) + hypot(b.r.x - c.r.x, b.r.z - c.r.z), owners = new Set([a, b, c].map((o) => ownerOf(o.r))).size
    const n = abs(way - MEDIATOR.way) + (3 - owners) * 900 + a.d * 0.3
    if (!best || n < best.n) best = { n, way, ranks: [a.r, b.r, c.r] }
  }
  return best && { ranks: best.ranks, way: best.way }
}

// What the men who box you in take, in fifties: more the angrier they are.
export const boxPrice = (tension) => 50 * round((500 + (clamp(tension - TENSION.box, 0, 30) / 30) * 1000) / 50)
// Whether they come, when somebody loads at their rank: certainly the first time over seventy, then about every second
// load; on a day nobody drives they are out already, and it takes less. n: a number from 0 to 1.
export const theyCome = (tension, n, { first = false, stay = false } = {}) => (tension >= TENSION.box ? first || n < 0.55 : stay && tension >= TENSION.warn && n < 0.35)

// ---- you and them ------------------------------------------------------------------------------------------------
export function createAssociations(part = {}, { changed = () => {} } = {}) {
  const num = (x, a, b, or = a) => (Number.isFinite(x) ? clamp(x, a, b) : or), bag = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), day = (x) => (Number.isInteger(x) ? x : null)
  const s = part
  s.side = IDS.includes(s.side) ? s.side : null
  s.pairs = Object.fromEntries(Object.entries(bag(s.pairs)).filter(([k, v]) => /^[a-z]+\|[a-z]+$/.test(k) && Number.isFinite(v)).slice(0, 40).map(([k, v]) => [k, clamp(v, 0, 100)]))
  s.closed = Object.fromEntries(Object.entries(bag(s.closed)).filter(([, v]) => Number.isFinite(v)).slice(0, 40))
  s.share = Object.fromEntries(Object.entries(bag(s.share)).filter(([k, v]) => IDS.includes(k) && v > 0).map(([k, v]) => [k, floor(num(v, 0, MEETING.trips))]))
  s.standing = floor(num(s.standing, 0, 1e4))
  s.at = num(s.at, 0, 1e9)
  s.vote = s.vote && ALL_RULES[s.vote.rule] && Number.isInteger(s.vote.month) ? { rule: s.vote.rule, month: s.vote.month } : null
  s.met = floor(num(s.met, 0, 1e6))
  s.boxed = floor(num(s.boxed, 0, 1e6))
  s.over = day(s.over) // the last stay-away that was called off
  s.flashOver = day(s.flashOver) // the last NPC turf flashpoint that was calmed
  s.drives = Array.isArray(s.drives) && Number.isInteger(s.drives[0]) ? [s.drives[0], floor(num(s.drives[1], 0, 9))] : [0, 0] // the day of a mediator's drive, and how often it was tried

  const base = (id) => (s.side ? GRUDGE[pair(s.side, id)] ?? 0 : 0)
  const value = (id) => (id === s.side || !IDS.includes(id) ? 0 : s.pairs[pair(s.side ?? 'you', id)] ?? base(id))
  const quarrel = (a, b) => s.pairs[pair(a, b)] ?? GRUDGE[pair(a, b)] ?? 0
  const STEPS = ['warn', 'talk', 'box', 'shut'], step = (n) => STEPS.filter((name) => n >= TENSION[name]).length
  // Sets it, and says which lines it went over on the way up, the highest last.
  function set(id, n) {
    if (id === s.side || !IDS.includes(id)) return []
    const was = value(id), now = clamp(n, 0, 100)
    s.pairs[pair(s.side ?? 'you', id)] = now
    changed()
    return STEPS.slice(step(was), step(now))
  }
  // Raised past ninety, the rank it happened at is closed to you for a while.
  function raise(id, n, { rank = null, played = 0 } = {}) {
    const crossed = set(id, value(id) + n)
    if (value(id) >= TENSION.shut && rank && ownerOf(rank) === id && !(s.closed[rank.id] > played)) { s.closed[rank.id] = played + SHUT_FOR; if (!crossed.includes('shut')) crossed.push('shut') }
    return crossed
  }
  const isNew = (carried) => !s.side && carried < JOIN.people

  const assoc = {
    get side() { return s.side }, get standing() { return s.standing }, get met() { return s.met }, get boxed() { return s.boxed }, get over() { return s.over },
    get title() { return STANDING.reduce((t, [at, name]) => (s.standing >= at ? name : t), '') },
    get isChair() { return !!s.side && s.standing >= CHAIR_UPGRADE.at },
    get chairTitle() { return assoc.isChair ? CHAIR_UPGRADE.name : assoc.title },
    get chairBonus() { return assoc.isChair ? CHAIR_UPGRADE.cutBonus : 1 },
    tension: value, quarrel, raise,
    // All of them but your own, the angriest first.
    list: () => IDS.filter((id) => id !== s.side).map((id) => ({ id, ...ASSOCIATIONS[id], tension: value(id), share: s.share[id] ?? 0 })).sort((a, b) => b.tension - a.tension),
    // A point wears off every five minutes of play, down to the grudge there always was; and a quarrel that somebody
    // settled between two others slowly comes back.
    calm(played) {
      if (!s.at || s.at > played) { s.at = played; return }
      const n = floor((played - s.at) / TENSION.calm)
      if (n < 1) return
      s.at += n * TENSION.calm
      for (const id of IDS) { const v = value(id), low = min(v, base(id)); if (v > low) { s.pairs[pair(s.side ?? 'you', id)] = max(low, v - n); changed() } }
      for (const k in s.pairs) if (k in GRUDGE && s.pairs[k] < GRUDGE[k]) { s.pairs[k] = min(GRUDGE[k], s.pairs[k] + n / 2); changed() }
      for (const k in s.closed) if (s.closed[k] <= played) { delete s.closed[k]; changed() }
    },
    // A load leaves a rank. Your own takes a levy; at somebody else's it is noticed. stay: on a day nobody drives, your
    // own do not like it either. few: hardly anybody was in it.
    loaded(rank, { played = 0, carried = 0, month = 0, stay = false, people = 15 } = {}) {
      const id = ownerOf(rank)
      if (!id) return { id: null, levy: 0, crossed: [] }
      if (id === s.side) { if (stay) assoc.earn(-3); return { id, levy: stay ? 0 : assoc.levy(month), crossed: [] } }
      const n = isNew(carried) ? TENSION.guest : people < ENOUGH ? TENSION.load / 2 : TENSION.load
      return { id, levy: 0, crossed: raise(id, stay ? max(n, TENSION.stay) : n, { rank, played }) }
    },
    // A hand taken in front of one of their taxis.
    hailed: (id, { played = 0, carried = 0 } = {}) => (isNew(carried) ? [] : raise(id, TENSION.hail, { played })),
    ease(id, n) { set(id, value(id) - n) },
    closedFor(rank, played = 0) { const id = ownerOf(rank); return !id || value(id) < TENSION.talk ? 0 : max(0, (s.closed[rank.id] ?? 0) - played) },
    // They boxed the taxi in and had their way.
    box(id) { s.boxed++; set(id, value(id) - BOXED) },

    // ---- your own side ----
    // How much sooner their ranks fill for one of their own, and until when they load.
    faster: (rank, month = 0) => (s.side && ownerOf(rank) === s.side ? JOIN.faster * (assoc.rule(month)?.faster ?? 1) : 1),
    late: (rank, month = 0) => !!s.side && ownerOf(rank) === s.side && !!assoc.rule(month)?.late,
    levy: (month = 0) => (!s.side || s.standing >= CHAIR ? 0 : assoc.rule(month)?.levy ?? JOIN.levy),
    mayJoin(id, carried) {
      if (!IDS.includes(id) || id === s.side) return { ok: false, why: 'You drive for them already' }
      if (carried < JOIN.people) return { ok: false, why: 'From ' + JOIN.people + ' people carried' }
      if (value(id) >= TENSION.talk) return { ok: false, why: 'They want to talk first' }
      return { ok: true, why: '' }
    },
    // Their quarrels are yours from now on; what the others held against you alone is forgotten.
    join(id) {
      for (const k in s.pairs) if (k.includes('you')) delete s.pairs[k]
      s.side = id; s.standing = 0; s.vote = null; s.closed = {}
      delete s.share[id]
      changed()
    },
    // Standing up or down; the new title when it is a step up.
    earn(n) {
      if (!s.side || !n) return null
      const was = assoc.title
      s.standing = max(0, s.standing + n)
      changed()
      return n > 0 && assoc.title !== was ? assoc.title : null
    },
    get known() { return !!s.side && s.standing >= KNOWN },

    // ---- meetings ----
    // Paying costs money, sharing costs a third of ten loads, refusing costs peace and earns respect.
    meet(id, answer) {
      s.met++
      if (answer === 'pay') { set(id, min(value(id), MEETING.to)); return { pay: MEETING.price, respect: 0, crossed: [] } }
      if (answer === 'share') { s.share[id] = MEETING.trips; set(id, 0); return { pay: 0, respect: 0, crossed: [] } }
      return { pay: 0, respect: 1, crossed: set(id, value(id) + MEETING.more) }
    },
    // The share of a load that is yours at that rank, and how many loads that is still so.
    cut(rank) { const id = ownerOf(rank); return id && s.share[id] > 0 ? 1 - MEETING.share : 1 },
    shared(rank) { const id = ownerOf(rank); if (!id || !(s.share[id] > 0)) return 0; if (--s.share[id] <= 0) delete s.share[id]; changed(); return s.share[id] ?? 0 },

    // ---- one vote a month (all 6 rules) ----
    rule: (month) => (s.side && s.vote?.month === month ? { id: s.vote.rule, ...ALL_RULES[s.vote.rule] } : null),
    mayVote: (month) => !!s.side && s.standing >= VOTE && s.vote?.month !== month,
    vote(rule, month) { if (!ALL_RULES[rule] || !assoc.mayVote(month)) return false; s.vote = { rule, month }; changed(); return true },
    fuelCut: (month) => assoc.rule(month)?.fuelCut ?? 0,
    repairCut: (month) => assoc.rule(month)?.repairCut ?? 0,
    shield: (month) => !!assoc.rule(month)?.shield,

    // ---- NPC turf flashpoints ----
    flashpoint(today = null) {
      if (today !== null && s.flashOver === today) return null
      const w = assoc.worst()
      if (!w || w.n < FLASHPOINT.threshold) return null
      const rankIds = FLASHPOINT.ranks.filter((id) => CLAIMED[id] === w.a || CLAIMED[id] === w.b)
      return { a: w.a, b: w.b, tension: w.n, surge: FLASHPOINT.surge, rankIds: rankIds.length ? rankIds : FLASHPOINT.ranks.slice(0, 2) }
    },
    calmFlashpoint(today) {
      const w = assoc.worst()
      if (!w) return null
      s.flashOver = today
      s.pairs[pair(w.a, w.b)] = max(0, w.n - FLASHPOINT.calm)
      changed()
      return { a: w.a, b: w.b, title: assoc.earn(FLASHPOINT.standing) }
    },

    // ---- the mediator ----
    // The two who are angriest with each other, your own side among them.
    worst() {
      let best = null
      for (const [i, a] of IDS.entries()) for (const b of IDS.slice(i + 1)) { const n = quarrel(a, b); if (!best || n > best.n) best = { a, b, n } }
      return best
    },
    // He is driven once in a stay-away, and a second time if the first went wrong.
    mayDrive: (today) => s.over !== today && (s.drives[0] !== today || s.drives[1] < MEDIATOR.tries),
    tried(today) { s.drives = [today, s.drives[0] === today ? s.drives[1] + 1 : 1]; changed() },
    // Three ranks reached in time: the stay-away is over, the worst quarrel forty points smaller, and nobody is as
    // angry with the driver as before.
    settle(today) {
      const { a, b, n } = assoc.worst()
      s.over = today
      s.pairs[pair(a, b)] = max(0, n - MEDIATOR.calm)
      if (a !== s.side && b !== s.side) for (const id of IDS) if (value(id) > 0) set(id, value(id) - MEDIATOR.calm / 2)
      changed()
      return { a, b, title: assoc.earn(MEDIATOR.standing) }
    },
  }
  return assoc
}
