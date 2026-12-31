// How well he knows a car: every one of them on its own, by driving it. Twenty levels, a handful of small things a car
// gives back for them, and what is written in its logbook: kilometres, races, a name, the days worth remembering.
//
//   const mastery = createMastery(storage)
//     mastery.of(car)                { level, xp, next, share, km, races, wins, top, name, log: [{ day, text }] }
//                                    next: points to the next level (0 at the last one); share: 0 to 1 of the way there
//     mastery.drive(car, metres)     mastery.race(car, won, day, text)   mastery.star(car, n)   mastery.takedown(car)
//     mastery.delivery(car)          each returns the levels reached by it: [] most of the time
//     mastery.fast(car, kmh)         the fastest it has been
//     mastery.name(car, text)        mastery.note(car, day, text)
//     mastery.has(car, perk)         mastery.knack(car)   { grip, duration, harm } for the driving (world.js knack)
//     mastery.save(force)            written now and then, at every level and when free roam is left
//   partsCut(storage, car)           what a car's level takes off its own parts (upgrades.js)
//
// The caps, all perks of every kind together: parts never more than PARTS_MOST off (ladder.js 10 % and this 10 %),
// repairs never more than carwear.js CUT, race purses never more than PURSE_MOST times what they were (ladder.js 15 % at
// night and 10 % for number one, legacy.js 10 %, a cup's 10 %, and this 10 %).
import { vehicles } from './model.js'
import { cleanName } from './tunes.js'

export const MASTERY_KEY = 'need-for-kassie:mastery:1'
export const LEVELS = 20
export const XP = { km: 10, race: 60, win: 120, star: 80, takedown: 40, delivery: 30, drift: 15, fare: 35 }
export const stepTo = (level) => 75 + 45 * level // points from the level below
export const PERKS = [
  { level: 4, id: 'parts', by: 0.1, text: 'Parts for this car cost 10 % less' },
  { level: 8, id: 'boost', by: 0.05, text: 'The boost lasts 5 % longer' },
  { level: 12, id: 'care', by: 0.15, text: 'Knocks do 15 % less harm' },
  { level: 16, id: 'grip', by: 0.02, text: 'It holds the road 2 % better' },
  { level: 20, id: 'purse', by: 0.1, text: 'Race purses pay 10 % more in this car' },
]
// Lv10 & Lv20 Signature flair/prestige unlocks (cosmetic/audio/badge — never alter speed).
export const SIGNATURES = [
  { level: 10, id: 'crackles', badge: 'Lv10 Specialist', title: 'Signature Exhaust Crackles & Custom Calliper', text: 'Overrun exhaust crackles on throttle lift and signature custom calliper flair for this car' },
  { level: 20, id: 'master-badge', badge: 'Lv20 Master', title: 'Car Master Badge', text: 'Gold Master Crest on the car card, showroom presence and permanent street recognition' },
]
export const PARTS_MOST = 0.2, PURSE_MOST = 1.7
const LOG = 6, EVERY = 25
const { min, max, floor, round } = Math
const TOTAL = Array.from({ length: LEVELS + 1 }, (_, i) => { let n = 0; for (let l = 1; l <= i; l++) n += stepTo(l); return n })
export const MOST = TOTAL[LEVELS]
export const levelAt = (xp) => TOTAL.findLastIndex((n) => xp >= n)

// 3 per-car mastery challenges tailored to each vehicle's body archetype.
const CHALLENGE_SETS = {
  taxi: [
    { id: 'fares', title: 'Clean Fare Run', desc: 'Complete 5 clean fares or deliveries', metric: 'deliveries', target: 5, unit: 'runs', xp: 200 },
    { id: 'top', title: 'N1 Express', desc: 'Clock 195 km/h on the open road', metric: 'top', target: 195, unit: 'km/h', xp: 180 },
    { id: 'drift', title: 'Rank Sideways', desc: 'Hold 800 m of controlled drift', metric: 'drift', target: 800, unit: 'm', xp: 220 },
  ],
  spinner: [
    { id: 'drift', title: 'Smoke Machine', desc: 'Lay down 2 500 m of drift smoke', metric: 'drift', target: 2500, unit: 'm', xp: 250 },
    { id: 'wins', title: 'Street King', desc: 'Win 3 street or sprint races', metric: 'wins', target: 3, unit: 'wins', xp: 240 },
    { id: 'top', title: 'Freeway Pull', desc: 'Break 230 km/h top trap speed', metric: 'top', target: 230, unit: 'km/h', xp: 200 },
  ],
  bakkie: [
    { id: 'takedowns', title: 'Bullbar Bruiser', desc: 'Score 5 KSS or rival takedowns', metric: 'takedowns', target: 5, unit: 'takedowns', xp: 240 },
    { id: 'deliveries', title: 'Heavy Hauler', desc: 'Complete 5 deliveries or hauls', metric: 'deliveries', target: 5, unit: 'runs', xp: 200 },
    { id: 'km', title: 'Highveld Miles', desc: 'Put 30 km on the clock', metric: 'km', target: 30, unit: 'km', xp: 180 },
  ],
  super: [
    { id: 'top', title: 'Triple-Two Plus', desc: 'Break 270 km/h on Gauteng tar', metric: 'top', target: 270, unit: 'km/h', xp: 260 },
    { id: 'wins', title: 'Podium Habit', desc: 'Take 5 first-place race victories', metric: 'wins', target: 5, unit: 'wins', xp: 280 },
    { id: 'stars', title: 'Strip Legend', desc: 'Earn 6 stars on speed or drift strips', metric: 'stars', target: 6, unit: 'stars', xp: 220 },
  ],
  street: [
    { id: 'drift', title: 'Apex Slide', desc: 'Slide 1 500 m through Jozi corners', metric: 'drift', target: 1500, unit: 'm', xp: 220 },
    { id: 'wins', title: 'Sunday Winner', desc: 'Win 3 races in this car', metric: 'wins', target: 3, unit: 'wins', xp: 240 },
    { id: 'top', title: 'Trap Speed', desc: 'Clock 225 km/h top speed', metric: 'top', target: 225, unit: 'km/h', xp: 200 },
  ],
}
export function archetypeOf(car) {
  const body = String(vehicles[car]?.body ?? '').toLowerCase()
  if (car === 0 || /taxi|minibus/.test(body)) return 'taxi'
  if (/spinner|muscle/.test(body)) return 'spinner'
  if (/bakkie|suv|double-cab/.test(body)) return 'bakkie'
  if (/supercar|time-attack|hyper|rally/.test(body)) return 'super'
  return 'street'
}
export function challengesFor(car) {
  if (!vehicles[car]) return []
  return CHALLENGE_SETS[archetypeOf(car)].map((c) => ({ ...c }))
}

const num = (v, most) => (Number.isFinite(+v) && +v > 0 ? min(most, +v) : 0)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
function clean(o) {
  const s = plain(o)
  return {
    xp: num(s.xp, MOST),
    m: num(s.m, 1e10),
    races: floor(num(s.races, 1e6)),
    wins: floor(num(s.wins, 1e6)),
    top: round(num(s.top, 500)),
    name: cleanName(s.name),
    drift: num(s.drift, 1e9),
    deliveries: floor(num(s.deliveries, 1e6)),
    takedowns: floor(num(s.takedowns, 1e6)),
    stars: floor(num(s.stars, 1e6)),
    done: (Array.isArray(s.done) ? s.done : []).filter((id) => typeof id === 'string').slice(0, 8),
    log: (Array.isArray(s.log) ? s.log : []).filter((l) => typeof l?.text === 'string').slice(0, LOG).map((l) => ({ day: floor(num(l.day, 1e6)), text: l.text.slice(0, 80) })),
  }
}
function read(storage) {
  const cars = {}
  try { for (const [car, s] of Object.entries(plain(plain(JSON.parse(storage?.getItem(MASTERY_KEY) ?? 'null')).cars))) if (vehicles[car]) cars[car] = clean(s) } catch {}
  return cars
}
export const partsCut = (storage, car) => (levelAt(read(storage)[car]?.xp ?? 0) >= PERKS[0].level ? PERKS[0].by : 0)

export function createMastery(storage, { now = () => Date.now() / 1000 } = {}) {
  const cars = read(storage)
  let dirty = false, at = now(), events = []
  const on = (car) => (vehicles[car] ? (cars[car] ??= clean(null)) : null)
  const metricOf = (c, metric) => (metric === 'km' ? c.m / 1000 : c[metric] ?? 0)
  function checkChallenges(car) {
    const c = cars[car]
    if (!c) return 0
    let bonus = 0
    for (const ch of challengesFor(car)) {
      if (c.done.includes(ch.id)) continue
      if (metricOf(c, ch.metric) >= ch.target) {
        c.done.push(ch.id)
        bonus += ch.xp
        dirty = true
        events.push({ type: 'challenge', car, challenge: ch })
      }
    }
    return bonus
  }
  function add(car, points, reason = '') {
    const c = on(car)
    if (!c) return []
    const bonus = checkChallenges(car)
    const totalPts = (points > 0 ? points : 0) + bonus
    if (!(totalPts > 0)) return []
    const was = levelAt(c.xp)
    c.xp = min(MOST, c.xp + totalPts)
    dirty = true
    const is = levelAt(c.xp), out = []
    for (let l = was + 1; l <= is; l++) {
      out.push(l)
      const sig = SIGNATURES.find((s) => s.level === l)
      if (sig) events.push({ type: 'signature', car, signature: sig })
    }
    if (reason && points > 0) events.push({ type: 'xp', car, xp: points, reason, level: is })
    if (out.length || bonus > 0) mastery.save(true)
    return out
  }
  const mastery = {
    of(car) {
      const c = cars[car] ?? clean(null), level = levelAt(c.xp), next = level < LEVELS ? TOTAL[level + 1] - c.xp : 0
      return {
        level, xp: floor(c.xp), next: Math.ceil(next), share: level < LEVELS ? 1 - next / stepTo(level + 1) : 1,
        km: c.m / 1000, races: c.races, wins: c.wins, top: c.top, name: c.name,
        drift: round(c.drift), deliveries: c.deliveries, takedowns: c.takedowns, stars: c.stars,
        log: c.log.map((l) => ({ ...l })),
      }
    },
    drive(car, metres) {
      const c = on(car)
      if (!c || !(metres > 0)) return []
      c.m += metres
      return add(car, (metres / 1000) * XP.km, 'Driving')
    },
    drift(car, metres) {
      const c = on(car)
      if (!c || !(metres > 0)) return []
      c.drift += metres
      return add(car, (metres / 1000) * XP.drift, 'Drift')
    },
    race(car, won, day = 0, text = '') {
      const c = on(car)
      if (!c) return []
      c.races++
      if (won) { c.wins++; if (text) mastery.note(car, day, text) }
      return add(car, XP.race + (won ? XP.win : 0), won ? 'Race win' : 'Race finish')
    },
    star(car, n = 1) {
      const c = on(car), gained = max(0, min(3, n))
      if (!c || !gained) return []
      c.stars += gained
      return add(car, XP.star * gained, 'Strip star')
    },
    takedown(car) {
      const c = on(car)
      if (!c) return []
      c.takedowns++
      return add(car, XP.takedown, 'Takedown')
    },
    delivery(car) {
      const c = on(car)
      if (!c) return []
      c.deliveries++
      return add(car, XP.delivery, 'Delivery')
    },
    fare(car) {
      const c = on(car)
      if (!c) return []
      c.deliveries++
      return add(car, XP.fare, 'Clean fare')
    },
    fast(car, kmh) {
      const c = on(car), v = round(kmh)
      if (!c || v <= c.top) return []
      c.top = min(500, v)
      dirty = true
      return add(car, 0)
    },
    challenges(car) {
      const c = cars[car] ?? clean(null)
      return challengesFor(car).map((ch) => {
        const cur = metricOf(c, ch.metric)
        const done = c.done.includes(ch.id) || cur >= ch.target
        return { ...ch, current: ch.metric === 'km' ? Math.round(cur * 10) / 10 : round(cur), share: min(1, cur / ch.target), done }
      })
    },
    signatures(car) {
      const lv = levelAt(cars[car]?.xp ?? 0)
      return SIGNATURES.map((s) => ({ ...s, unlocked: lv >= s.level }))
    },
    hasSignature: (car, id) => {
      const s = SIGNATURES.find((q) => q.id === id)
      return !!s && levelAt(cars[car]?.xp ?? 0) >= s.level
    },
    badges(car) {
      const out = []
      const lv = levelAt(cars[car]?.xp ?? 0)
      for (const s of SIGNATURES) if (lv >= s.level) out.push({ id: s.id, label: s.badge, title: s.title, level: s.level })
      const list = mastery.challenges(car)
      if (list.length && list.every((ch) => ch.done)) out.push({ id: 'challenges-all', label: '3/3 Challenges', title: 'All Car Challenges Complete', level: lv })
      return out
    },
    takeEvents() { const out = events; events = []; return out },
    name(car, text) { const c = on(car); if (c) { c.name = cleanName(text); dirty = true; mastery.save(true) } },
    note(car, day, text) { const c = on(car); if (c && text) { c.log = [{ day: floor(day) || 0, text: String(text).slice(0, 80) }, ...c.log].slice(0, LOG); dirty = true } },
    has: (car, perk) => { const p = PERKS.find((q) => q.id === perk); return !!p && levelAt(cars[car]?.xp ?? 0) >= p.level },
    knack(car) {
      const by = (id) => (mastery.has(car, id) ? PERKS.find((p) => p.id === id).by : 0)
      return { grip: 1 + by('grip'), duration: 1 + by('boost'), harm: 1 - by('care') }
    },
    save(force = false) {
      if (!dirty || (!force && now() - at < EVERY)) return false
      dirty = false
      at = now()
      try { storage?.setItem(MASTERY_KEY, JSON.stringify({ v: 1, cars })) } catch {}
      return true
    },
  }
  return mastery
}

// The ring round a level, for a card or a page. small: only the ring and the number.
export function ring({ level, share }, size = 40) {
  const r = 16, c = 2 * Math.PI * r
  return `<svg class="ms-ring${level >= LEVELS ? ' full' : ''}" viewBox="0 0 40 40" width="${size}" height="${size}" role="img" aria-label="Level ${level}"><circle cx="20" cy="20" r="${r}"/><circle class="on" cx="20" cy="20" r="${r}" stroke-dasharray="${(c * share).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 20 20)"/><text x="20" y="25.5" text-anchor="middle">${level}</text></svg>`
}
