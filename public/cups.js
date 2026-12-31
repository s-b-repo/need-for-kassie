// Cups: a series of three or four races against the same field, with points for every place. The damage of one round
// is still there in the next, the series can be left after any round and carried on later, and the prize for a place is
// paid once per season. Pure rules and the save; cupday.js runs them on the street.
//
//   CUPS                     the five series: courses, modes, classes, entry fee, prize and the winner's perk
//   SEASONS                  each cup three times over, harder and dearer: Pro, Expert, Kasi legend
//   createCups(storage, { now })
//     .can(id, season)       '' when that season is open, else what is still wanted
//     .enter(id, { season, seed, level, vehicle })   a new run of the cup, with its field drawn
//     .run(id)               the run that is on, or null: { season, seed, level, vehicle, field, rounds, damage }
//     .next(id)              { index, course, mode, last } of the round to be raced, or null
//     .grid(id)              the field as it lines up for that round: [{ id, rival }], the quickest first
//     .result(id, { order, out, fast, clean, damage })   a round is over; the news of it, and of the cup when it was
//                            the last: { round, points, table, done, place, trophy, better, prize, perk }
//     .table(id)             the standings: [{ id, name, crew, vehicle, you, points, per, place }]
//     .hurt(id, damage)      the car was knocked about, or mended, between two rounds
//     .leave(id)             out of the cup; the fee is gone
//     .trophies(id)          [first season, second, third]: { place, points, vehicle, at } or null
//     .perk(name)            is that winner's perk held
//
// A driver is 'me' or the place in the field, from 0. order names everybody from first to last; out are those who did
// not finish, and get nothing. fast is the one who was quickest on the most stretches from gate to gate: in a race that
// starts all together the shortest time is the winner's anyway, so the point goes to the quickest driving.
import { rivals } from './rivals.js'
import { ministers, FIELD as OFFICIALS } from './ministers.js'
import { fits } from './raceclass.js'
import { valid, whole } from './model.js'

export const CUPS_KEY = 'need-for-kassie:cups:1'
export const POINTS = [10, 7, 5, 3, 2, 1]
export const CLEAN = 0.03 // of the damage bar: a rub is nothing, a knock is not clean
export const SHARES = [1, 0.45, 0.25] // of the prize, for the podium
export const SEASONS = [{ difficulty: 'pro', pay: 1 }, { difficulty: 'expert', pay: 1.5 }, { difficulty: 'legend', pay: 2.2 }]

export const CUPS = [
  {
    id: 'kasi', name: 'Kasi Cup', town: true, rivals: 4, classes: ['D', 'C'], also: [11, 18], fee: 0, prize: 12000,
    line: 'Three courses for small cars, and nothing to pay at the gate. Every name in Jozi started here.',
    rounds: [['soweto-rush', 'race'], ['pimville', 'race'], ['hillbrow', 'race']],
    perk: { id: 'mend', text: 'The cup’s mechanic looks after you: a quarter of the damage is gone after every race you finish.' },
  },
  {
    id: 'nights', name: 'Jozi Nights', town: true, rivals: 4, classes: null, fee: 1500, prize: 20000,
    line: 'Three rounds in load-shedding: dead robots, dark streets and nobody giving way.',
    rounds: [['jozi-gold', 'dark'], ['sandton', 'dark'], ['hillbrow', 'dark']],
    perk: { id: 'dark', text: 'Lights out pays you 50% on top of the purse instead of 35%.' },
  },
  {
    id: 'jacaranda', name: 'Jacaranda Cup', town: true, rivals: 4, classes: null, fee: 2500, prize: 28000,
    line: 'Pretoria end to end, with the middle round in the rush hour.',
    rounds: [['jacaranda-run', 'race'], ['church-square', 'rush'], ['centurion', 'race']],
    perk: { id: 'town', text: 'Every purse in town is 10% higher for you.' },
  },
  {
    id: 'masters', name: 'N1 Masters', town: false, rivals: 5, classes: ['B', 'A', 'S'], fee: 5000, prize: 60000,
    line: 'Four freeways flat out. Small cars need not apply.',
    rounds: [['western-bypass', 'race'], ['midrand-south', 'race'], ['lanseria-krugersdorp', 'race'], ['ben-schoeman', 'race']],
    perk: { id: 'freeway', text: 'Every purse on a freeway is 10% higher for you.' },
  },
  {
    id: 'cabinet', name: 'Cabinet Reshuffle', town: true, rivals: 4, classes: null, fee: 10000, prize: 90000, ministers: true, night: true,
    line: 'Four nights against the same four ministers, who have a new job after every round.',
    rounds: [['church-square', 'race'], ['sandton', 'race'], ['centurion', 'race'], ['pimville', 'race']],
    perk: { id: 'heat', text: 'Somebody owes you a favour: with police heat on, KSS starts one star lower.' },
  },
]

// Three additional specialty cup series (preserving all 5 classic CUPS untouched).
export const SPECIAL_CUPS = [
  {
    id: 'spin-cup', name: 'Kasi Spin Cup', town: true, rivals: 4, classes: ['D', 'C', 'B', 'A'], also: [11, 13, 17, 19],
    rivalVehicles: [17, 11, 19, 1], fee: 2000, prize: 26000, specialty: 'spin',
    line: 'Three tyre-smoking street rounds celebrating Kasi spinning culture across Soweto and Jozi.',
    rounds: [['soweto-rush', 'race'], ['hillbrow', 'rush'], ['jozi-gold', 'dark']],
    perk: { id: 'spin-cup', text: 'Spin show crowd tips and drift zone rewards pay 20% more.' },
  },
  {
    id: 'drag-series', name: 'Gauteng Drag Series', town: true, rivals: 4, classes: ['C', 'B', 'A', 'S'],
    fee: 3500, prize: 42000, specialty: 'drag',
    line: 'Flat-out straight-line sprints down Gauteng’s widest boulevards: launch hard or get gapped.',
    rounds: [['pimville', 'race'], ['sandton', 'race'], ['centurion', 'rush']],
    perk: { id: 'drag-series', text: 'Every street sprint and drag strip purse pays 10% more.' },
  },
  {
    id: 'bakkie-rally', name: 'Highveld Bakkie Rally', town: true, rivals: 4, classes: null,
    vehicles: [3, 16, 18, 19], rivalVehicles: [3, 19, 18], fee: 1800, prize: 32000, specialty: 'bakkie',
    line: 'Four bruising rounds for bakkies and heavy SUVs — including a fragile loaded run through Soweto.',
    rounds: [['centurion', 'race'], ['jacaranda-run', 'rush'], ['soweto-rush', 'load'], ['pimville', 'race']],
    perk: { id: 'bakkie-rally', text: 'Heavy utility chassis perk: 20% discount on cup workshop pit stops.' },
  },
]
export const ALL_CUPS = [...CUPS, ...SPECIAL_CUPS]
export const cupOf = (id) => ALL_CUPS.find((c) => c.id === id) ?? null
export const canEnterCup = (build, cup, baseEnters = null) => {
  if (!cup || !build) return false
  if (Array.isArray(cup.vehicles) && !cup.vehicles.includes(build.vehicle)) return false
  return baseEnters ? baseEnters(build, cup) : fits(build, cup.classes)
}
export const prizeOf = (cup, season, place) => Math.round((cup.prize * SEASONS[season].pay * (SHARES[place - 1] ?? 0)) / 10) * 10
export const METALS = [null, 'gold', 'silver', 'bronze'] // by place

const { floor, min, max, imul } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const mix = (...n) => { let h = 2166136261; for (const v of n) { h = imul(h ^ (v & 0xffff), 16777619); h = imul(h ^ (v >>> 16), 16777619); h ^= h >>> 13 } return h >>> 0 }

// ---- the field ------------------------------------------------------------------------------------
// The ministers of the Cabinet Reshuffle. The people stay, the jobs go round: nobody keeps his for two rounds.
const HONOURABLES = ['Hon. N. Comment', 'Hon. P. Tender', 'Hon. B. Lights', 'Hon. M. T. Pocket', 'Hon. G. Ravytrain']
const OFFICES = [...OFFICIALS.map((m) => m.name), 'Minister of Speed Humps', 'Minister of Orange Cones', 'Deputy Minister of Load-shedding']
export function officeOf(seed, i, round) {
  const deck = OFFICES.map((o, k) => [mix(seed, k), o]).sort((a, b) => a[0] - b[0]).map(([, o]) => o)
  return deck[(i + round * 3) % deck.length]
}
// Who drives in a cup: the crews of rivals.js in cars of the right class, no two of the same name or nickname, or the
// ministers. Where the cars of that street name are too quick or too slow for the cup, somebody a little lower or
// higher is asked.
const names = (r) => [r.name.split(' ')[0], /"(.+)"/.exec(r.name)?.[1] ?? r.name]
export function drawField(cup, seed, level) {
  if (cup.ministers) return ministers(cup.rivals, seed, { level }).map((m, i) => ({ ...m, name: HONOURABLES[(seed + i) % HONOURABLES.length] }))
  const out = [], step = cup.classes?.includes('D') ? -0.1 : 0.1
  for (let k = 0; out.length < cup.rivals && k < 80; k++) {
    for (const r of rivals(6, mix(seed, k) & 0xffffff, { level: clamp(level + floor(k / 8) * step, 0, 1) })) {
      let cand = r
      if (Array.isArray(cup.rivalVehicles) && cup.rivalVehicles.length) {
        const v = cup.rivalVehicles[(out.length + k) % cup.rivalVehicles.length]
        const build = whole({ ...r.build, vehicle: v })
        if (valid(build)) cand = { ...r, body: v, build }
      }
      if (out.length < cup.rivals && fits(cand.build, cup.classes) && !out.some((o) => names(o).some((n) => names(cand).includes(n)))) out.push(cand)
    }
  }
  return out
}
// The order they line up in, the quickest first (world.js raceField() makes the first of a field the quickest). The
// one who is best over the series is not best every night.
export function gridOf(seed, n, round) {
  return Array.from({ length: n }, (_, i) => [i + (round ? ((mix(seed, i, round) % 1000) / 1000) * 4 : 0), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i)
}

// ---- the points -----------------------------------------------------------------------------------
// Who drove the quickest: the one who was fastest on the most stretches from gate to gate. times: [[id, [seconds at
// every gate passed]]], those who came home first in front, who win when it is level.
export function quickestOf(times) {
  const won = new Map(), most = max(0, ...times.map(([, t]) => t.length))
  for (let k = 0; k < most; k++) {
    let best = Infinity, who = null
    for (const [id, t] of times) if (t[k] !== undefined && t[k] - (k ? t[k - 1] : 0) < best) { best = t[k] - (k ? t[k - 1] : 0); who = id }
    if (who !== null) won.set(who, (won.get(who) ?? 0) + 1)
  }
  let top = null
  for (const [id] of times) if ((won.get(id) ?? 0) > (won.get(top) ?? 0)) top = id
  return top
}
export function pointsOf(round) {
  const out = new Map()
  round.order.forEach((id, i) => {
    const gone = round.out.includes(id), fast = !gone && round.fast === id, clean = !gone && round.clean.includes(id)
    out.set(id, { place: i + 1, out: gone, fast, clean, points: gone ? 0 : (POINTS[i] ?? 0) + fast + clean })
  })
  return out
}
// The standings. Level on points, more wins come first, then more second places and so on, then the last round.
export function tableOf(run) {
  const rounds = run.rounds.map(pointsOf), ids = ['me', ...run.field.keys()]
  const rows = ids.map((id) => {
    const per = rounds.map((r) => r.get(id) ?? { place: ids.length, out: true, fast: false, clean: false, points: 0 })
    return { id, you: id === 'me', per, points: per.reduce((n, p) => n + p.points, 0), count: ids.map((_, k) => per.filter((p) => !p.out && p.place === k + 1).length) }
  })
  rows.sort((a, b) => {
    if (a.points !== b.points) return b.points - a.points
    for (let k = 0; k < ids.length; k++) if (a.count[k] !== b.count[k]) return b.count[k] - a.count[k]
    const x = a.per.at(-1)?.place ?? 0, y = b.per.at(-1)?.place ?? 0
    return x - y || (a.you ? -1 : b.you ? 1 : a.id - b.id)
  })
  return rows.map((r, i) => ({ ...r, place: i + 1 }))
}

// ---- the save -------------------------------------------------------------------------------------
const num = (v, a, b) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : null)
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const text = (v, most = 40) => (typeof v === 'string' ? v.slice(0, most) : '')
function cleanDriver(r) {
  const { official = false, ...build } = plain(r?.build)
  if (!text(r?.name) || !valid(whole(build))) return null
  return { name: text(r.name), crew: text(r.crew), body: build.vehicle, build: official ? { ...whole(build), official: true } : whole(build), paint: text(r.paint, 9) || '#8899aa', glow: text(r.glow, 9) || null }
}
function cleanRound(r, n) {
  const id = (v) => v === 'me' || (Number.isInteger(v) && v >= 0 && v < n), list = (a) => (Array.isArray(a) ? a.filter(id) : [])
  const order = list(r?.order)
  return order.length === n + 1 && new Set(order).size === n + 1 ? { order, out: list(r.out), fast: id(r.fast) ? r.fast : null, clean: list(r.clean) } : null
}
function cleanRun(cup, r) {
  const season = num(r?.season, 0, SEASONS.length - 1), field = Array.isArray(r?.field) ? r.field.map(cleanDriver) : []
  if (season === null || field.length !== cup.rivals || field.includes(null) || !Array.isArray(r.rounds)) return null
  const rounds = r.rounds.map((x) => cleanRound(x, field.length))
  // A run that has every round is over, and one with a round that does not add up cannot be carried on.
  if (rounds.includes(null) || rounds.length >= cup.rounds.length) return null
  return { season: floor(season), seed: floor(num(r.seed, 0, 4294967295) ?? 1), level: num(r.level, 0, 1) ?? 0.5, vehicle: floor(num(r.vehicle, 0, 99) ?? 0), field, rounds, damage: num(r.damage, 0, 1) ?? 0, at: num(r.at, 0, 1e14) ?? 0 }
}
const cleanTrophy = (t) => { const place = num(t?.place, 1, 9); return place === null ? null : { place: floor(place), points: floor(num(t.points, 0, 99) ?? 0), vehicle: floor(num(t.vehicle, 0, 99) ?? 0), at: num(t.at, 0, 1e14) ?? 0, paid: num(t.paid, 0, 1e7) ?? 0 } }

function memory() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

export function createCups(storage = memory(), { now = () => Date.now() } = {}) {
  const runs = {}, held = Object.fromEntries(ALL_CUPS.map((c) => [c.id, SEASONS.map(() => null)]))
  try {
    const s = plain(JSON.parse(storage.getItem(CUPS_KEY) ?? 'null'))
    for (const c of ALL_CUPS) {
      const run = plain(s.runs)[c.id], list = plain(s.trophies)[c.id]
      if (run) { const r = cleanRun(c, run); if (r) runs[c.id] = r }
      if (Array.isArray(list)) held[c.id] = SEASONS.map((_, i) => (list[i] ? cleanTrophy(list[i]) : null))
    }
  } catch {}
  function save() {
    try { storage.setItem(CUPS_KEY, JSON.stringify({ version: 1, runs, trophies: held })) } catch {}
  }
  const cups = {
    // A season opens when the one before it was won.
    can(id, season) {
      if (!cupOf(id) || !SEASONS[season]) return 'No such cup'
      return season === 0 || held[id][season - 1]?.place === 1 ? '' : 'Win season ' + season + ' first'
    },
    enter(id, { season = 0, seed = 1, level = 0.5, vehicle = 0 } = {}) {
      const cup = cupOf(id)
      if (!cup || runs[id] || cups.can(id, season)) return null
      const field = drawField(cup, seed >>> 0, clamp(level, 0, 1))
      if (field.length !== cup.rivals) return null
      runs[id] = { season, seed: seed >>> 0, level: clamp(level, 0, 1), vehicle, field, rounds: [], damage: 0, at: now() }
      save()
      return runs[id]
    },
    run: (id) => runs[id] ?? null,
    get running() { return ALL_CUPS.filter((c) => runs[c.id]).map((c) => c.id) },
    next(id) {
      const run = runs[id], cup = cupOf(id)
      if (!run) return null
      const index = run.rounds.length, [course, mode] = cup.rounds[index]
      return { index, course, mode, last: index === cup.rounds.length - 1 }
    },
    grid(id) {
      const run = runs[id], cup = cupOf(id)
      if (!run) return []
      return gridOf(run.seed, run.field.length, run.rounds.length).map((i) => ({ id: i, rival: cup.ministers ? { ...run.field[i], crew: officeOf(run.seed, i, run.rounds.length) } : run.field[i] }))
    },
    table(id) {
      const run = runs[id]
      return run ? named(cupOf(id), run, tableOf(run)) : []
    },
    result(id, { order, out = [], fast = null, clean = [], damage = 0, vehicle = null }) {
      const run = runs[id], cup = cupOf(id), round = run && cleanRound({ order, out, fast, clean }, run.field.length)
      if (!round) return null
      run.rounds.push(round)
      run.damage = clamp(damage, 0, 1)
      if (vehicle !== null) run.vehicle = vehicle
      run.at = now()
      const table = named(cup, run, tableOf(run)), mine = table.find((r) => r.you)
      const news = { cup, season: run.season, round: run.rounds.length, rounds: cup.rounds.length, points: pointsOf(round), table, place: mine.place, done: run.rounds.length === cup.rounds.length, trophy: null, better: false, prize: 0, perk: false }
      if (news.done) {
        const was = held[id][run.season], perk = cups.perk(cup.perk.id), owed = prizeOf(cup, run.season, mine.place)
        news.trophy = METALS[mine.place] ?? null
        news.better = !was || mine.place < was.place
        // Racing for a better place pays the difference, racing for the same one again pays nothing.
        news.prize = max(0, owed - (was?.paid ?? 0))
        if (news.better) held[id][run.season] = { place: mine.place, points: mine.points, vehicle: run.vehicle, at: now(), paid: max(was?.paid ?? 0, owed) }
        news.perk = !perk && cups.perk(cup.perk.id)
        news.opens = mine.place === 1 && (was?.place !== 1) && run.season + 1 < SEASONS.length
        delete runs[id]
      }
      save()
      return news
    },
    hurt(id, damage) {
      const run = runs[id], d = clamp(damage, 0, 1)
      if (!run || Math.abs(run.damage - d) < 0.005) return
      run.damage = d
      save()
    },
    leave(id) { if (runs[id]) { delete runs[id]; save() } },
    trophies: (id) => held[id] ?? [],
    perk: (name) => ALL_CUPS.some((c) => c.perk.id === name && held[c.id].some((t) => t?.place === 1)),
  }
  return cups
}
function named(cup, run, rows) {
  const round = max(0, run.rounds.length - 1)
  return rows.map((r) => (r.you ? { ...r, name: 'You', crew: '', vehicle: run.vehicle } : { ...r, name: run.field[r.id].name, crew: cup.ministers ? officeOf(run.seed, r.id, min(run.rounds.length, cup.rounds.length - 1)) : run.field[r.id].crew, vehicle: run.field[r.id].build.vehicle, was: cup.ministers ? officeOf(run.seed, r.id, round) : null }))
}
