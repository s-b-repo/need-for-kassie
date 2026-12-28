// Sbu's standing with the two crews that pay for driving. Every job done for a crew counts
// towards its ranks; a rank raises what the crew pays, pays a bonus once, hands over cars and
// opens garage parts nobody sells. Both crews are invented, and so is everybody in them. The
// game shows the driving and nothing else.
//
//   crime.done(path, jobId)   a job for that crew was finished  ->  { rank, promoted, bonus, cars, parts, rate, ... }
//   crime.rate(path)          what the crew multiplies a job's pay by at the present rank
//   crime.offers(path)        ids of the jobs the crew will give at the present rank
//   crime.open(jobId)         false while a job is still above Sbu's rank; true for any other job
//   crime.unlocked(key, i)    whether garage part i of that kind may be fitted
//   crime.lock(key, i)        null, or { path, rank, crew, title } for the label on a locked part
//   crime.settle(wallet)      pay every bonus and hand over every car earned so far, once each
//
// At the top of a crew it is contracts (contracts.js: three parts, one pay). played: seconds ever played.
//   crime.sign(path, played)  takes one; crime.contract   { path, step, until, notes: { seen, bent, missed } } or null
//   crime.part(played, { seen, bent })   a part is done -> { step, until } or { pay, stars, up } at the end
//   crime.missed(played)      it went wrong: true while they let him try again
//   crime.closed(path, played)   seconds until this crew will talk to him again
//   crime.stars(path), crime.contracts(path)   crime.share(played)   what he is owed of the crews' business by now
//   crime.lastJob(path)       is the last job there to be done    crime.finish(path)   it is done: its paint is his
//
import { activeStorage } from './accounts.js'
import { perks as captains } from './ladder.js'
import { PLANS, FINALES, REST, AGAIN, TRIES, STAR, MOST, SHARE, STARS, CLOSED, starsFor, shareOf, payFor } from './contracts.js'

// Ranks are indexed from 0 (no standing). 'jobs' is the number of jobs that reaches the rank.
// 'cars' index model.js vehicles; 'parts' are [key, index] pairs into model.js parts.
export const paths = {
  syndicate: {
    crew: 'Ghost Plates',
    trade: 'Car-theft syndicate',
    about: 'Cars taken to order, re-plated and sold on. They pay in cash and in cars.',
    ranks: [
      { title: 'Outsider', jobs: 0, rate: 1, offers: ['parts', 'boost'] },
      { title: 'Spotter', jobs: 2, rate: 1.15, bonus: 2500, cars: [1], parts: [['exhaust', 2]], offers: ['plates'] },
      { title: 'Runner', jobs: 5, rate: 1.3, bonus: 8000, parts: [['coat', 3]], offers: ['rival'] },
      { title: 'Booster', jobs: 9, rate: 1.5, bonus: 20000, cars: [2], parts: [['kit', 2], ['casing', 1]], offers: ['border'] },
      { title: 'Foreman', jobs: 14, rate: 1.75, bonus: 45000, parts: [['coat', 4]], offers: ['tracker'] },
      { title: 'Partner', jobs: 20, rate: 2, bonus: 120000, cars: [4], parts: [['casing', 2]] },
    ],
  },
  inkabi: {
    crew: 'The Ledger',
    trade: 'Izinkabi',
    about: 'Hired guns who need a driver and no questions. They pay more than anyone, and late.',
    ranks: [
      { title: 'Stranger', jobs: 0, rate: 1, offers: ['wheel', 'drop'] },
      { title: 'Driver', jobs: 2, rate: 1.2, bonus: 4000, parts: [['tint', 2]], offers: ['mark'] },
      { title: 'Trusted', jobs: 5, rate: 1.4, bonus: 12000, cars: [3], parts: [['front', 2], ['armour', 1]], offers: ['guard'] },
      { title: 'Wheelman', jobs: 9, rate: 1.65, bonus: 30000, parts: [['roof', 2], ['glass', 2]], offers: ['silence'] },
      { title: 'Right hand', jobs: 14, rate: 1.9, bonus: 70000, parts: [['tint', 3], ['armour', 2]], offers: ['boss'] },
      { title: 'Ledger keeper', jobs: 20, rate: 2.25, bonus: 180000 },
    ],
  },
}
export const pathNames = Object.keys(paths)
// The last stage of an engine is not sold over the counter: somebody has to vouch for him. Either crew does from its
// third rank on, and so does any captain of the Street Ladder he has beaten.
export const VOUCH = 2

const key = 'need-for-kassie:crime:1'
const most = 9999
const count = (n) => (Number.isInteger(n) && n >= 0 ? Math.min(n, most) : 0)
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
// Which crew gives a job, and at which rank. A job no crew lists is open to everyone.
const gate = new Map()
// Which rank opens a part or hands over a car.
const partGate = new Map(), carGate = new Map()
for (const path of pathNames)
  paths[path].ranks.forEach((r, rank) => {
    for (const id of r.offers ?? []) gate.set(id, { path, rank })
    for (const [k, i] of r.parts ?? []) partGate.set(k + ':' + i, { path, rank })
    for (const i of r.cars ?? []) carGate.set(i, { path, rank })
  })
const rankOf = (path, jobs) => paths[path].ranks.findLastIndex((r) => jobs >= r.jobs)
const label = ({ path, rank }) => ({ path, rank, crew: paths[path].crew, title: paths[path].ranks[rank].title })

export function createCrime(storage = memory()) {
  const jobs = Object.fromEntries(pathNames.map((p) => [p, 0]))
  // The highest rank ever reached. Standing can slip; what a rank gave is never taken back.
  const best = Object.fromEntries(pathNames.map((p) => [p, 0]))
  let stored = true
  const top = { done: {}, closed: {}, last: {}, at: null, now: null } // contracts done, crews that are cross, last jobs, the share's clock, the contract
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    for (const p of pathNames) {
      jobs[p] = count(s?.jobs?.[p])
      best[p] = Math.max(rankOf(p, jobs[p]), Math.min(count(s?.best?.[p]), paths[p].ranks.length - 1))
    }
    const c = s?.top ?? {}, time = (n) => (Number.isFinite(n) && n >= 0 ? n : 0)
    for (const p of pathNames) {
      top.done[p] = count(c.done?.[p])
      top.closed[p] = time(c.closed?.[p])
      top.last[p] = c.last?.[p] === true
    }
    if (Number.isFinite(c.at) && c.at >= 0) top.at = c.at
    if (c.now && pathNames.includes(c.now.path) && [0, 1, 2].includes(c.now.step)) top.now = { path: c.now.path, step: c.now.step, until: time(c.now.until), notes: { seen: !!c.now.notes?.seen, bent: !!c.now.notes?.bent, missed: Math.min(TRIES, count(c.now.notes?.missed)) } }
  } catch {
    stored = false
  }
  const signed = () => top.now || top.at !== null || pathNames.some((p) => top.done[p] || top.closed[p] || top.last[p])
  function save() {
    try {
      storage.setItem(key, JSON.stringify({ jobs, best, ...(signed() && { top }) }))
      stored = true
    } catch {
      stored = false
    }
    crime.onchange?.()
  }
  const known = (path) => Object.hasOwn(paths, path)
  const rank = (path) => (known(path) ? rankOf(path, jobs[path]) : 0)
  const reached = ({ path, rank: r }) => best[path] >= r
  const lastCoat = (k, i) => (k === 'coat' ? pathNames.find((p) => FINALES[p].coat === i) : null)
  const crime = {
    onchange: null,
    get stored() {
      return stored
    },
    jobs: (path) => (known(path) ? jobs[path] : 0),
    rank,
    title: (path) => (known(path) ? paths[path].ranks[rank(path)].title : ''),
    rate: (path) => (known(path) ? Math.max(paths[path].ranks[rank(path)].rate, Math.min(MOST, Math.round((paths[path].ranks[rank(path)].rate + STAR * crime.stars(path)) * 100) / 100)) : 1),
    // A crew's pay for a job whose listed pay is amount.
    pay: (path, amount) => Math.round((Number(amount) || 0) * crime.rate(path)),
    // The next rank and how many more jobs reach it, or null at the top.
    next(path) {
      if (!known(path)) return null
      const r = paths[path].ranks[rank(path) + 1]
      return r ? { title: r.title, jobs: r.jobs, need: r.jobs - jobs[path] } : null
    },
    offers(path) {
      if (!known(path)) return []
      return paths[path].ranks.slice(0, rank(path) + 1).flatMap((r) => r.offers ?? [])
    },
    pathOf: (jobId) => gate.get(jobId)?.path ?? null,
    open(jobId) {
      const g = gate.get(jobId)
      return !g || rank(g.path) >= g.rank
    },
    // What stands between Sbu and a job, a part or a car: null when nothing does.
    needs(jobId) {
      const g = gate.get(jobId)
      return !g || rank(g.path) >= g.rank ? null : label(g)
    },
    // Does anybody vouch for him?
    get vouched() { return pathNames.some((p) => best[p] >= VOUCH) || captains(storage).size > 0 },
    unlocked(k, i) {
      const last = lastCoat(k, i)
      if (last) return !!top.last[last]
      if (k === 'stage' && i === 3) return crime.vouched
      const g = partGate.get(k + ':' + i)
      return !g || reached(g)
    },
    lock(k, i) {
      const last = lastCoat(k, i)
      if (last) return top.last[last] ? null : { path: last, rank: paths[last].ranks.length - 1, crew: paths[last].crew, title: 'the last job' }
      if (k === 'stage' && i === 3) return crime.vouched ? null : { path: null, rank: VOUCH, crew: 'Five jobs for a crew', title: 'or a captain beaten' }
      const g = partGate.get(k + ':' + i)
      return !g || reached(g) ? null : label(g)
    },
    // The crew and rank that hand over car i, whether or not it has been reached. null: none do.
    car(i) {
      const g = carGate.get(i)
      return g ? { ...label(g), reached: reached(g) } : null
    },
    // A build with every part Sbu may not fit yet put back to standard. Returns the same object.
    fit(build) {
      if (build) for (const k of Object.keys(build)) if (!crime.unlocked(k, build[k])) build[k] = 0
      return build
    },
    done(path, jobId = '') {
      if (!known(path)) return null
      const before = best[path]
      jobs[path] = Math.min(most, jobs[path] + 1)
      const now = rank(path)
      best[path] = Math.max(before, now)
      save()
      // Everything the ranks passed on this job give. Usually one rank, or none.
      const gained = paths[path].ranks.slice(before + 1, best[path] + 1)
      return {
        path,
        job: String(jobId),
        crew: paths[path].crew,
        jobs: jobs[path],
        rank: now,
        title: paths[path].ranks[now].title,
        promoted: best[path] > before,
        bonus: gained.reduce((sum, r) => sum + (r.bonus ?? 0), 0),
        cars: gained.flatMap((r) => r.cars ?? []),
        parts: gained.flatMap((r) => r.parts ?? []),
        offers: gained.flatMap((r) => r.offers ?? []),
        rate: paths[path].ranks[now].rate,
        next: crime.next(path),
      }
    },
    // Working against a crew costs standing with it: n jobs, never below nothing. Returns the rank.
    cross(path, n = 1) {
      if (!known(path) || !(n >= 1)) return rank(path)
      jobs[path] = Math.max(0, jobs[path] - Math.floor(n))
      save()
      return rank(path)
    },
    contracts: (path) => (known(path) ? top.done[path] ?? 0 : 0),
    stars: (path) => starsFor(crime.contracts(path)),
    closed: (path, played) => Math.max(0, (top.closed[path] ?? 0) - played),
    get contract() { return top.now && { ...top.now, notes: { ...top.now.notes } } },
    sign(path, played) {
      if (!known(path) || top.now || rank(path) < paths[path].ranks.length - 1 || crime.closed(path, played) > 0) return false
      top.now = { path, step: 0, until: played, notes: { seen: false, bent: false, missed: 0 } }
      for (const p of pathNames) if (p !== path) top.closed[p] = played + CLOSED
      save()
      return true
    },
    part(played, { seen = false, bent = false } = {}) {
      const c = top.now
      if (!c || played < c.until) return null
      if (seen) c.notes.seen = true
      if (bent) c.notes.bent = true
      if (c.step < PLANS[c.path].steps.length - 1) {
        c.step++
        c.until = played + REST
        save()
        return { step: c.step, until: c.until }
      }
      const before = crime.stars(c.path), pay = payFor(before, c.notes)
      top.done[c.path] = Math.min(most, crime.contracts(c.path) + 1)
      top.now = null
      if (top.at === null) top.at = played
      save()
      return { path: c.path, pay, notes: c.notes, stars: crime.stars(c.path), up: crime.stars(c.path) > before }
    },
    missed(played) {
      const c = top.now
      if (!c) return false
      c.notes.missed++
      c.until = played + AGAIN
      if (c.notes.missed >= TRIES) top.now = null
      save()
      return !!top.now
    },
    // Paid out every SHARE.every seconds of play, never more than one lot at a time.
    share(played) {
      if (top.at === null || (played >= top.at && played - top.at < SHARE.every)) return []
      const due = played >= top.at
      top.at = played
      save()
      return due ? pathNames.map((path) => ({ path, n: shareOf(crime.contracts(path)) })).filter((x) => x.n) : []
    },
    lastJob: (path) => crime.stars(path) >= STARS && !top.last[path] && !top.now,
    finished: (path) => !!top.last[path],
    finish(path) {
      if (!known(path) || top.last[path]) return false
      top.last[path] = true
      save()
      return true
    },
    // Pay out through the wallet. Safe to call at any time and as often as wanted: a bonus is an
    // award the wallet remembers by id, and a car is granted only to someone who lacks it.
    settle(wallet) {
      const got = { bonus: 0, cars: [] }
      if (!wallet) return got
      for (const p of pathNames)
        paths[p].ranks.forEach((r, i) => {
          if (i === 0 || i > best[p]) return
          if (r.bonus && wallet.award('crime:' + p + ':' + i, r.bonus, paths[p].crew + '  •  ' + r.title)) got.bonus += r.bonus
          for (const car of r.cars ?? []) if (wallet.grant(car)) got.cars.push(car)
        })
      return got
    },
    // For the garage panel: one entry a crew.
    summary: () =>
      pathNames.map((p) => ({
        path: p,
        crew: paths[p].crew,
        trade: paths[p].trade,
        about: paths[p].about,
        jobs: jobs[p],
        rank: rank(p),
        // The highest rank ever reached: everything up to it has been handed over.
        best: best[p],
        title: crime.title(p),
        rate: crime.rate(p),
        next: crime.next(p),
        top: paths[p].ranks.length - 1,
      })),
  }
  return crime
}

// Crew standing belongs to the active local profile (accounts.js); switching profile reloads.
let local
try {
  local = activeStorage(globalThis.localStorage ?? undefined)
} catch {
  local = undefined
}
export const crime = createCrime(local ?? memory())