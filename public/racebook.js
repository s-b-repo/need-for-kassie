// Every race remembered. Per course: how often it was run and won on each difficulty and in each mode, the best run
// with its splits and what it was driven in, the best time through every sector, the three quickest runs, the best
// per car class, and the medal. Over all courses: the winning streak, the wagers and the last twenty results. Pure:
// raceday.js tells it what happened on the street, and the start panel, the results, the Papers page and the garage
// read it.
//
//   const book = createRacebook(storage, { now })      saved under RACES_KEY, at a finish, a retirement or a choice
//   book.start(id, { name, town, gates, metres, ideal, vehicle, klass, heat, difficulty, mode, wet, night, day, purse,
//                         event })   event: what the race belonged to, 'Kasi Cup, round 2'
//   book.gate(i, t)       through gate i (from 1): { time, delta, sector, faster }; delta against the run it is held to
//   book.finish({ place, field, time, damage, paid })   the news: { first, best, modeBest, delta, medal, medals,
//                         medalPay, next, rank, was, sectors, run }
//   book.dnf(why, { time, field, paid })                a race not finished
//   book.course(id)       what is known of a course, for the boards: { runs, wins, podiums, out, best, medal, next, ... }
//   book.topUp(more)      something came on top of what the last race paid, after the line
//   book.wins(id)         { street, pro, expert, legend }
//   book.wonToday(purse, day)   how often that purse was won this game day; the course's own unless start() was given
//                         another (the ministers bring one purse to many courses)
//   book.reference(id, mode, like)   the run the splits are held against: the best in that mode, or else over all
//   book.streak, book.recent(), book.list(), book.totals()
//   book.doubles(day, played), book.doubled(day, played)     the first win of the game day
//   book.wagers(day), book.wagered(day, won)                 how many wagers today, and one more
//   book.pick, book.choose({ difficulty, heat })             what was asked for last time
//   book.lap({ ... }), book.laps    the lap round the block, which is somewhere else every time
//   wall(id, ideal, town, best)     the board at the start line: eight locals, and where a time stands among them
//   goals(book, courses)  what there is to do on a list of courses: [{ id, name, all, have, of }]
//
// Only like is compared with like: the same number of gates and a length within one in a hundred. A route can start
// a gate late (freeway.js plan()), and that run is kept beside the others and not measured against them.
export const RACES_KEY = 'need-for-kassie:races:1'

const { round, min, max, abs, floor, imul } = Math
const clamp = (v, a, b) => min(b, max(a, v))

// A medal is a time: so many times what a perfect run of the empty road would take at 62 m/s (sprints.js idealTime
// with { top: 62 }). Each pays once per course, more for a longer one.
export const MEDALS = [
  { name: 'No medal', pay: 0 },
  { name: 'Bronze', pay: 300, town: 1.5, freeway: 1.35 },
  { name: 'Silver', pay: 700, town: 1.3, freeway: 1.2 },
  { name: 'Gold', pay: 1500, town: 1.18, freeway: 1.1 },
  { name: 'Platinum', pay: 4000, town: 1.08, freeway: 1 },
]
export const IDEAL_TOP = 62
export const medalTimes = (ideal, town) => MEDALS.slice(1).map((m) => round(ideal * m[town ? 'town' : 'freeway'] * 10) / 10)
// A time as the clock shows it, to the tenth. It goes by way of the hundredth, as the book keeps it, so that one time
// never reads two ways. What is shown is what counts: a time that reads the same as a medal's has that medal.
export const tenth = (t) => round(round(t * 100) / 10) / 10
export const medalFor = (time, times) => { let m = 0; times.forEach((t, i) => { if (tenth(time) <= t) m = i + 1 }); return m }
export const medalPay = (medal, metres) => round((MEDALS[medal]?.pay ?? 0) * clamp(metres / 3000, 1, 6) / 10) * 10
export const alike = (a, b) => !!a && !!b && a.gates === b.gates && abs(a.metres - b.metres) <= 0.01 * max(a.metres, b.metres)

// ---- the wall at the start line -------------------------------------------------------------------
// Eight people from round there and what they once drove it in: the same names and times for a course every time.
const LOCALS = ['Sis Nomvula', 'Bra Mandla', 'Oom Dawie', 'Tannie Bets', 'Two-tone Themba', 'Auntie Priya', 'Ma Dlamini', 'Slow Joe', 'Zinhle from Zone 4', 'Uncle Faizel', 'Gogo Rita', 'Lefty Mokoena',
  'Thabo the plumber', 'Miss Naidoo', 'Boeta Igsaan', 'Coach Sello', 'Nurse Palesa', 'Dr Potholes', 'Big Vusi', 'Ouma Sannie', 'Skaftin Sam', 'Kota Kagiso', 'Lerato on nights', 'Radio Rassie']
const WALL_TOWN = [1.05, 1.11, 1.17, 1.24, 1.31, 1.39, 1.47, 1.58], WALL_FREEWAY = [0.98, 1.03, 1.08, 1.13, 1.19, 1.25, 1.32, 1.41]
const hash = (text) => { let h = 2166136261; for (const ch of text) h = imul(h ^ ch.charCodeAt(0), 16777619); h ^= h >>> 15; return imul(h, 2246822507) >>> 0 }
export function wall(id, ideal, town, best = null) {
  const names = LOCALS.map((n) => [hash(id + n), n]).sort((a, b) => a[0] - b[0])
  const rows = (town ? WALL_TOWN : WALL_FREEWAY).map((f, i) => ({ name: names[i][1], time: round(ideal * (f + ((hash(id + ':' + i) % 100) / 100 - 0.5) * 0.04) * 10) / 10, you: false }))
  if (best) rows.push({ name: 'You', time: best, you: true })
  rows.sort((a, b) => a.time - b.time || a.you - b.you)
  return { rows, rank: best ? rows.findIndex((r) => r.you) + 1 : null }
}

// What is left to do, over a whole list of courses: all is said, with 'town course' or 'freeway' behind it, when the
// last one of the list is done.
const GOALS = [
  { id: 'won', name: 'Won', all: 'Won every', done: (book, id, c) => c.wins > 0 },
  { id: 'gold', name: 'Gold or better', all: 'Gold or better on every', done: (book, id, c) => c.medal >= 3 },
  { id: 'platinum', name: 'Platinum', all: 'Platinum on every', done: (book, id, c) => c.medal >= 4 },
  { id: 'legend', name: 'Won on Kasi legend', all: 'Kasi legend beaten on every', done: (book, id) => book.wins(id).legend > 0 },
]
export function goals(book, courses) {
  const known = courses.map((c) => [c.id, book.course(c.id)]).filter(([, c]) => c)
  return GOALS.map(({ id, name, all, done }) => ({ id, name, all, have: known.filter(([k, c]) => done(book, k, c)).length, of: courses.length }))
}

// ---- the book -------------------------------------------------------------------------------------
const KEEP_LOG = 20, KEEP_LAYOUTS = 3, KEEP_TOP = 3, MOST_COURSES = 80
const LEVELS = ['street', 'pro', 'expert', 'legend']
const DOUBLE_GAP = 1500 // seconds of play between two doubles, however often the clock is turned on

const num = (v, a = 0, b = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, a, b) : null)
const count = (v, b = 1e9) => floor(num(v, 0, b) ?? 0)
const text = (v, most = 60) => (typeof v === 'string' ? v.slice(0, most) : '')
const cent = (t) => round(t * 100) / 100
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const id_ = (v) => (/^[a-z]{2,12}$/.test(v) ? v : '')
function memory() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

const sectorsOf = (splits) => splits.map((t, i) => cent(t - (i ? splits[i - 1] : 0)))
// What a run was driven in: the same few facts beside every time that is kept.
const facts = (r) => ({
  vehicle: count(r?.vehicle, 99), klass: text(r?.klass, 2), heat: !!r?.heat, difficulty: id_(r?.difficulty) || 'pro', mode: id_(r?.mode) || 'race',
  wet: num(r?.wet, 0, 1) ?? 0, night: num(r?.night, 0, 1) ?? 0, damage: num(r?.damage, 0, 1) ?? 0, place: count(r?.place, 99), field: count(r?.field, 99), at: count(r?.at, 1e14),
})
const layout = (r) => { const gates = num(r?.gates, 1, 500), metres = num(r?.metres, 1), time = num(r?.time, 1, 36000); return gates && metres && time ? { gates: floor(gates), metres: round(metres), time: cent(time) } : null }
// A best run as it is saved, or null when it does not hold up. Splits that do not are dropped, the time stays.
function cleanRun(r) {
  const base = layout(r)
  if (!base) return null
  const list = (a) => (Array.isArray(a) && a.length === base.gates && a.every((t) => num(t) !== null && t >= 0) ? a.map(cent) : null)
  let splits = list(r.splits)
  if (splits?.some((t, i) => i && t < splits[i - 1])) splits = null
  return { ...base, splits: splits ?? [], sectors: (splits && list(r.sectors)) ?? sectorsOf(splits ?? []), ...facts(r) }
}
const cleanTop = (r) => { const base = layout(r); return base && { ...base, ...facts(r) } }
const tally = (t) => ({ runs: count(t?.runs), wins: count(t?.wins), podiums: count(t?.podiums), out: count(t?.out), time: num(t?.time, 1, 36000) })

function cleanCourse(id, c) {
  const out = { id, name: text(c.name) || id, town: c.town !== false, metres: count(c.metres), ideal: num(c.ideal, 1, 36000), gates: count(c.gates, 500), medal: count(c.medal, 4), last: count(c.last, 1e14), by: {}, best: {}, top: [], cars: {} }
  for (const [k, t] of Object.entries(plain(c.by)).slice(0, 40)) if (/^[a-z]{2,12}:[a-z]{2,12}$/.test(k)) out.by[k] = tally(t)
  for (const [m, list] of Object.entries(plain(c.best)).slice(0, 12)) if (id_(m) && Array.isArray(list)) {
    const runs = list.slice(0, KEEP_LAYOUTS).map(cleanRun).filter(Boolean)
    if (runs.length) out.best[m] = runs
  }
  if (Array.isArray(c.top)) out.top = c.top.map(cleanTop).filter(Boolean).sort((a, b) => a.time - b.time).slice(0, KEEP_TOP * KEEP_LAYOUTS)
  for (const [k, r] of Object.entries(plain(c.cars)).slice(0, 8)) if (/^[A-S]$/.test(k) && layout(r)) out.cars[k] = { ...layout(r), vehicle: count(r.vehicle, 99) }
  return out
}
const cleanLine = (l) => (l && typeof l === 'object' && text(l.id) ? {
  id: text(l.id), name: text(l.name) || text(l.id), event: text(l.event), time: cent(num(l.time, 0, 36000) ?? 0), medal: count(l.medal, 4), best: !!l.best, paid: count(l.paid), day: count(l.day, 1e6), why: text(l.why, 80), ...facts(l), difficulty: id_(l.difficulty),
} : null)

export function createRacebook(storage = memory(), { now = () => Date.now() } = {}) {
  const courses = new Map()
  let streak = 0, longest = 0, log = [], double = null, run = null
  let laps = { runs: 0, medals: [0, 0, 0], best: null }, won = { day: -1, by: {} }, bets = { day: -1, n: 0, won: 0, lost: 0 }, pick = { difficulty: null, heat: false }
  try {
    const s = plain(JSON.parse(storage.getItem(RACES_KEY) ?? 'null'))
    for (const [id, c] of Object.entries(plain(s.courses)).slice(0, MOST_COURSES)) if (c && typeof c === 'object') courses.set(id, cleanCourse(id, c))
    streak = count(s.streak, 9999)
    longest = max(streak, count(s.longest, 9999))
    if (Array.isArray(s.log)) log = s.log.map(cleanLine).filter(Boolean).slice(-KEEP_LOG)
    if (Number.isInteger(s.double?.day)) double = { day: s.double.day, played: num(s.double.played) ?? 0 }
    const l = plain(s.laps), m = Array.isArray(l.medals) ? l.medals : [], b = plain(s.bets)
    laps = { runs: count(l.runs), medals: [0, 1, 2].map((i) => count(m[i])), best: num(l.best?.time, 1, 3600) && num(l.best?.par, 1, 3600) ? { time: cent(l.best.time), par: cent(l.best.par), metres: count(l.best.metres), where: text(l.best.where), vehicle: count(l.best.vehicle, 99) } : null }
    bets = { day: Number.isInteger(b.day) ? b.day : -1, n: count(b.n, 99), won: count(b.won), lost: count(b.lost) }
    if (Number.isInteger(s.won?.day)) won = { day: s.won.day, by: Object.fromEntries(Object.entries(plain(s.won.by)).slice(0, MOST_COURSES).map(([k, n]) => [text(k), count(n, 999)])) }
    pick = { difficulty: LEVELS.includes(s.pick?.difficulty) ? s.pick.difficulty : null, heat: !!s.pick?.heat }
  } catch {}
  function save() {
    try { storage.setItem(RACES_KEY, JSON.stringify({ version: 1, streak, longest, double, won, bets, pick, laps, log, courses: Object.fromEntries(courses) })) } catch {}
  }
  const entry = (r) => {
    let c = courses.get(r.id)
    if (!c) courses.set(r.id, (c = cleanCourse(r.id, {})))
    return Object.assign(c, { name: r.name, town: r.town, metres: r.metres, ideal: r.ideal, gates: r.gates, last: now() })
  }
  const tallyOf = (c, r) => (c.by[r.mode + ':' + r.difficulty] ??= tally(null))
  const inMode = (c, mode, like) => c?.best[mode]?.find((b) => alike(b, like)) ?? null
  // The quickest over the whole course in any mode that is driven to the line, on the layout asked for.
  function quickest(c, like) {
    let best = null
    for (const [m, list] of Object.entries(c?.best ?? {})) if (m !== 'elim') for (const b of list) if (alike(b, like) && (!best || b.time < best.time)) best = b
    return best
  }
  function note(line) {
    log.push(cleanLine({ ...line, at: now() }))
    if (log.length > KEEP_LOG) log = log.slice(-KEEP_LOG)
  }
  // What a finish or a retirement does to the row of wins: only a race against somebody counts, and a wager is
  // between two people.
  function row(place, field, mode) {
    if (field < 2 || mode === 'wager') return
    streak = place === 1 ? streak + 1 : 0
    longest = max(longest, streak)
  }

  const book = {
    get streak() { return streak },
    get longest() { return longest },
    get running() { return run },
    get laps() { return laps },
    get pick() { return pick },
    get bets() { return bets },
    choose(p) { pick = { ...pick, ...p }; save() },
    start(id, r) {
      run = {
        id, name: r.name ?? id, town: r.town !== false, gates: r.gates, metres: round(r.metres), ideal: r.ideal ?? null, day: r.day ?? 0, purse: r.purse ?? id, event: r.event ?? '', splits: [], ...facts(r),
        difficulty: LEVELS.includes(r.difficulty) ? r.difficulty : 'pro',
      }
      run.ref = book.reference(id, run.mode, run)
      return run
    },
    reference: (id, mode, like) => inMode(courses.get(id), mode, like) ?? quickest(courses.get(id), like),
    gate(i, t) {
      if (!run || !(i > run.splits.length)) return null
      const last = run.splits.at(-1) ?? 0, ref = run.ref
      // A gate that was missed is filled in: the time there is the time at the gate after it.
      while (run.splits.length < i) run.splits.push(cent(t))
      const sector = cent(t - last), was = ref?.sectors[i - 1]
      return { time: t, delta: ref?.splits.length ? cent(t - ref.splits[i - 1]) : null, sector, faster: was !== undefined && sector < was }
    },
    finish({ place = 1, field = 1, time, damage = 0, paid = 0, gates = run?.gates, metres = run?.metres } = {}) {
      if (!run || !(time > 0)) return null
      const r = run, c = entry(r), n = tallyOf(c, r), t = cent(time)
      run = null
      n.runs++
      if (field > 1) { if (place === 1) n.wins++; if (place <= 3 && (place === 1 || place < field)) n.podiums++ }
      row(place, field, r.mode)
      if (field > 1 && place === 1) won = { day: r.day, by: { ...(won.day === r.day ? won.by : {}), [r.purse]: book.wonToday(r.purse, r.day) + 1 } }
      // An eliminator can be over long before the finish: its time is measured to the gate it ended at.
      const done = cleanRun({ ...r, gates, metres, time: t, splits: r.splits.slice(0, gates - 1).concat(t), sectors: null, damage, place, field, at: now() })
      const timed = r.mode !== 'elim', mine = inMode(c, r.mode, done), over = timed ? quickest(c, done) : mine, before = mine ?? over
      const news = {
        first: !before, best: !over || t < over.time, modeBest: !mine || t < mine.time, delta: before ? cent(t - before.time) : null, against: before?.mode ?? null,
        medal: 0, medals: [], medalPay: 0, next: null, times: null, rank: null, was: null, sectors: 0, run: done,
      }
      if (timed && (!n.time || t < n.time)) n.time = t
      // The best run of this mode on this layout keeps the best sectors of every run in it.
      const sectors = done.sectors.map((s, i) => { const was = mine?.sectors[i]; if (was !== undefined && s < was) news.sectors++; return was === undefined ? s : min(s, was) })
      if (news.modeBest) c.best[r.mode] = [{ ...done, sectors }, ...(c.best[r.mode] ?? []).filter((b) => b !== mine)].slice(0, KEEP_LAYOUTS)
      else mine.sectors = sectors
      if (timed && r.ideal) {
        news.times = medalTimes(r.ideal, r.town)
        news.medal = medalFor(t, news.times)
        for (let m = c.medal + 1; m <= news.medal; m++) news.medals.push(m)
        news.medalPay = news.medals.reduce((sum, m) => sum + medalPay(m, r.metres), 0)
        c.medal = max(c.medal, news.medal)
        const up = c.medal + 1
        news.next = up < MEDALS.length ? { medal: up, time: news.times[up - 1], left: tenth(tenth(t) - news.times[up - 1]) } : null
        news.was = over ? wall(r.id, r.ideal, r.town, over.time).rank : null
        news.rank = wall(r.id, r.ideal, r.town, min(t, over?.time ?? t)).rank
      }
      if (timed) {
        const top = cleanTop(done), same = c.top.filter((x) => alike(x, top)), other = c.top.filter((x) => !alike(x, top))
        c.top = [...same.concat(top).sort((a, b) => a.time - b.time).slice(0, KEEP_TOP), ...other].slice(0, KEEP_TOP * KEEP_LAYOUTS)
        const was = c.cars[r.klass]
        if (r.klass && (!was || !alike(was, done) || t < was.time)) c.cars[r.klass] = { gates: done.gates, metres: done.metres, time: t, vehicle: r.vehicle }
      }
      news.held = c.medal
      note({ ...r, place, field, time: t, medal: news.medals.at(-1) ?? 0, best: news.best && !news.first, paid: paid + news.medalPay, damage })
      save()
      return news
    },
    dnf(why = '', { time = 0, field = 4, paid = 0 } = {}) {
      if (!run) return null
      const r = run, n = tallyOf(entry(r), r)
      run = null
      n.runs++
      n.out++
      row(0, field, r.mode)
      note({ ...r, place: 0, field, time: cent(max(0, time)), why, paid })
      save()
      return { gate: r.splits.length, why }
    },
    // A race that was laid out and never started is nothing to remember.
    forget() { run = null },
    // Something came on top of what the last race paid, after the line.
    topUp(more) { const l = log.at(-1); if (l && more) { l.paid = max(0, round(l.paid + more)); save() } },
    wins(id) {
      const out = { street: 0, pro: 0, expert: 0, legend: 0 }
      for (const [k, t] of Object.entries(courses.get(id)?.by ?? {})) { const d = k.split(':')[1]; if (d in out) out[d] += t.wins }
      return out
    },
    wonToday: (purse, day) => (won.day === day ? won.by[purse] ?? 0 : 0),
    course(id) {
      const c = courses.get(id)
      if (!c) return null
      const sum = (k) => Object.values(c.by).reduce((n, t) => n + t[k], 0), best = quickest(c, c), times = c.ideal ? medalTimes(c.ideal, c.town) : null, up = c.medal + 1
      return {
        id, name: c.name, town: c.town, metres: c.metres, gates: c.gates, ideal: c.ideal, runs: sum('runs'), wins: sum('wins'), podiums: sum('podiums'), out: sum('out'),
        races: Object.entries(c.by).filter(([k]) => !k.startsWith('attack')).reduce((n, [, t]) => n + t.runs, 0),
        best, top: c.top.filter((x) => alike(x, c)), medal: c.medal, times, next: times && up < MEDALS.length ? { medal: up, time: times[up - 1], left: best ? tenth(tenth(best.time) - times[up - 1]) : null } : null,
        rank: c.ideal && best ? wall(id, c.ideal, c.town, best.time).rank : null,
        cars: Object.entries(c.cars).map(([klass, r]) => ({ klass, ...r })).sort((a, b) => a.time - b.time),
        by: Object.entries(c.by).map(([k, t]) => { const [mode, level] = k.split(':'); return { mode, difficulty: level, ...t } }),
        modes: Object.fromEntries(Object.entries(c.best).map(([m, list]) => [m, list[0]])), last: c.last,
      }
    },
    list: () => [...courses.keys()].map((id) => book.course(id)),
    recent: () => log.slice().reverse(),
    totals() {
      const out = { runs: 0, wins: 0, podiums: 0, out: 0, medals: [0, 0, 0, 0, 0], streak, longest }
      for (const c of book.list()) { for (const k of ['runs', 'wins', 'podiums', 'out']) out[k] += c[k]; out.medals[c.medal]++ }
      return out
    },
    // The first win of a game day pays double. The clock can be turned on with a key, so some driving has to go by too.
    doubles: (day, played = Infinity) => !double || (day !== double.day && !(played >= double.played && played - double.played < DOUBLE_GAP)),
    doubled(day, played = 0) { double = { day, played: round(played) }; save() },
    wagers: (day) => (bets.day === day ? bets.n : 0),
    wagered(day, won) { bets = { day, n: book.wagers(day) + 1, won: bets.won + (won ? 1 : 0), lost: bets.lost + (won ? 0 : 1) }; save() },
    // The lap round the block: no two are the same, so it is held against its own par.
    lap({ time, par, metres = 0, where = '', vehicle = 0, medal = 2, day = 0, paid = 0 }) {
      const was = laps.best, best = !was || time / par < was.time / was.par
      laps.runs++
      laps.medals[medal]++
      if (best) laps.best = { time: cent(time), par: cent(par), metres: round(metres), where: text(where), vehicle }
      note({ id: 'lap', name: 'Street sprint' + (where ? ', ' + where : ''), place: 1, field: 1, time: cent(time), mode: 'lap', vehicle, day, paid, best: best && !!was })
      save()
      return { best, first: !was }
    },
    // Something raced elsewhere (the Simmonds Dash) that belongs among the last results.
    also(line) { note(line); save() },
  }
  return book
}
