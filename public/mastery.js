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
export const XP = { km: 10, race: 60, win: 120, star: 80, takedown: 40, delivery: 30 }
export const stepTo = (level) => 75 + 45 * level // points from the level below
export const PERKS = [
  { level: 4, id: 'parts', by: 0.1, text: 'Parts for this car cost 10 % less' },
  { level: 8, id: 'boost', by: 0.05, text: 'The boost lasts 5 % longer' },
  { level: 12, id: 'care', by: 0.15, text: 'Knocks do 15 % less harm' },
  { level: 16, id: 'grip', by: 0.02, text: 'It holds the road 2 % better' },
  { level: 20, id: 'purse', by: 0.1, text: 'Race purses pay 10 % more in this car' },
]
export const PARTS_MOST = 0.2, PURSE_MOST = 1.7
const LOG = 6, EVERY = 25
const { min, max, floor, round } = Math
const TOTAL = Array.from({ length: LEVELS + 1 }, (_, i) => { let n = 0; for (let l = 1; l <= i; l++) n += stepTo(l); return n })
export const MOST = TOTAL[LEVELS]
export const levelAt = (xp) => TOTAL.findLastIndex((n) => xp >= n)

const num = (v, most) => (Number.isFinite(+v) && +v > 0 ? min(most, +v) : 0)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
function clean(o) {
  const s = plain(o)
  return { xp: num(s.xp, MOST), m: num(s.m, 1e10), races: floor(num(s.races, 1e6)), wins: floor(num(s.wins, 1e6)), top: round(num(s.top, 500)), name: cleanName(s.name),
    log: (Array.isArray(s.log) ? s.log : []).filter((l) => typeof l?.text === 'string').slice(0, LOG).map((l) => ({ day: floor(num(l.day, 1e6)), text: l.text.slice(0, 80) })) }
}
function read(storage) {
  const cars = {}
  try { for (const [car, s] of Object.entries(plain(plain(JSON.parse(storage?.getItem(MASTERY_KEY) ?? 'null')).cars))) if (vehicles[car]) cars[car] = clean(s) } catch {}
  return cars
}
export const partsCut = (storage, car) => (levelAt(read(storage)[car]?.xp ?? 0) >= PERKS[0].level ? PERKS[0].by : 0)

export function createMastery(storage, { now = () => Date.now() / 1000 } = {}) {
  const cars = read(storage)
  let dirty = false, at = now()
  const on = (car) => (vehicles[car] ? (cars[car] ??= clean(null)) : null)
  function add(car, points) {
    const c = on(car)
    if (!c || !(points > 0)) return []
    const was = levelAt(c.xp)
    c.xp = min(MOST, c.xp + points)
    dirty = true
    const is = levelAt(c.xp), out = []
    for (let l = was + 1; l <= is; l++) out.push(l)
    if (out.length) mastery.save(true)
    return out
  }
  const mastery = {
    of(car) {
      const c = cars[car] ?? clean(null), level = levelAt(c.xp), next = level < LEVELS ? TOTAL[level + 1] - c.xp : 0
      return { level, xp: floor(c.xp), next: Math.ceil(next), share: level < LEVELS ? 1 - next / stepTo(level + 1) : 1, km: c.m / 1000, races: c.races, wins: c.wins, top: c.top, name: c.name, log: c.log.map((l) => ({ ...l })) }
    },
    drive(car, metres) {
      const c = on(car)
      if (!c || !(metres > 0)) return []
      c.m += metres
      return add(car, (metres / 1000) * XP.km)
    },
    race(car, won, day = 0, text = '') {
      const c = on(car)
      if (!c) return []
      c.races++
      if (won) { c.wins++; if (text) mastery.note(car, day, text) }
      return add(car, XP.race + (won ? XP.win : 0))
    },
    star: (car, n = 1) => add(car, XP.star * max(0, min(3, n))),
    takedown: (car) => add(car, XP.takedown),
    delivery: (car) => add(car, XP.delivery),
    fast(car, kmh) { const c = on(car), v = round(kmh); if (c && v > c.top) { c.top = min(500, v); dirty = true } },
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
