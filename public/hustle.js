// The hustle meter: risky driving chained into a combo, the way arcade racers score it. Every trick adds
// points and lengthens the chain; the chain raises the multiplier; a few calm seconds bank the lot as cash and
// a title (banter.js tierOf). A real crash wrecks the combo, a bust confiscates it, and knocking somebody down
// voids it: people are never points. Repeating the same trick pays less each time, so variety wins.
// It also keeps the run's statistics (for The Daily Gogga, banter.js frontPage) and the lifetime totals that
// unlock the street honours. Pure logic: the host feeds events and frames and draws the news.
//
//   const hustle = createHustle(localStorage, { rating, rng })   rating: 'clean' | 'mild' | 'strong', or a function
//                                                                giving it now (the pause menu can change it)
//   hustle.event(kind, detail)  ->  news[]    something happened (kinds below)
//   hustle.frame(dt, car)       ->  news[]    every frame. car: { speed (m/s), slip (rad between heading and
//                                             travel), air (true while off the ground), oncoming (true in the
//                                             opposing lanes), stars }
//   hustle.state      { live, score, pending, doing, mult, total, left (0..1 of the window), title, events }:
//                     score is paid points, pending the trick under way (doing: 'drift', 'oncoming', 'speed',
//                     'air' or 'big-air', else null), total round(score × mult), title the tier of
//                     (score + pending) × mult, events the last five adds
//   hustle.stats      this run's statistics (frontPage reads them)
//   hustle.lifetime   { best, totals, honours: { id: time } }
//   hustle.reset()    a new run: banks nothing, clears the run's statistics
//
// News: { type: 'add', kind, points, score, mult, caption }
//       { type: 'mult', mult }                          the multiplier reached a new whole number
//       { type: 'bank', total, cash, title, best }      best: a new personal best
//       { type: 'wreck' | 'busted' | 'void', lost, caption }
//       { type: 'honour', id, title, text }
//
// Event kinds: 'close-pass', 'thread', 'scrape' (closecalls.js news), 'red-light', 'camera-flash' { kmh, limit,
// fine }, 'pothole', 'crash' { strength (m/s, as soundstage) }, 'escaped' { peak }, 'busted' { peak },
// 'stars' { stars }, 'rammed-unit', 'rammed-block', 'vip-obstructed', 'vip-rammed', 'knocked', 'offence',
// 'fine' { amount, paid }, 'gift' (gave at a robot), 'bribe-accepted', 'suspended' (licence), 'takedown' { kind }
// (takedowns.js), 'board' (boards.js), 'zone' { stars, threeStars } (zones.js), 'slingshot' (slipstream.js),
// 'overtake' (by a street racer, or by a rival in a race). Others are ignored.
//
//   hustle.pays = false   banks count as ever and pay no cash: in a race they are style, a share of the purse
//   styleOf(points)       that share: 1 % for every STYLE_POINTS, STYLE_MOST at most
import { caption, tierOf, HONOURS } from './banter.js'

export const WINDOW = 4 // s a combo stays open after the last trick
export const MAX_MULT = 8
export const WRECK = 4 // m/s of impact that ends a combo; softer knocks are scrapes
export const CASH = 1 / 20 // rand per banked point
export const POINTS = {
  'close-pass': 60, thread: 160, scrape: 25, 'red-light': 90, 'camera-flash': 70, pothole: 15,
  escaped: 400, 'rammed-unit': 250, 'rammed-block': 500, 'vip-obstructed': 200, 'vip-rammed': 300,
  takedown: 600, board: 150, zone: 250, slingshot: 180, overtake: 80,
  // stuntdrive.js tricks & Outrun bonuses
  burnout: 140, launch: 220, donut: 260, 'donut-switch': 240, 'donut-crowd': 420,
  jturn: 360, switchback: 210, touchdown: 340,
  'outrun-win': 450, 'outrun-streak': 300, 'outrun-gap': 180,
}
const STUNT_CAPTIONS = {
  burnout: 'LINE-LOCK SMOKE!', launch: 'PERFECT LAUNCH CONTROL!', donut: 'KASI DONUT!',
  'donut-switch': 'SPIN SWITCHBACK!', 'donut-crowd': 'GUSHESHE CROWD PLEASER!',
  jturn: 'ROCKFORD J-TURN!', switchback: 'SWITCHBACK CHAIN!', touchdown: 'TOUCHDOWN DRIFT!',
  'outrun-win': 'OUTRUN WINNER!', 'outrun-streak': 'DOUBLE OR NOTHING!', 'outrun-gap': 'LEFT THEM IN THE MIRROR!',
}
export const STYLE_POINTS = 1000, STYLE_MOST = 25
export const styleOf = (points) => Math.min(STYLE_MOST, Math.floor(Math.max(0, points || 0) / STYLE_POINTS))
// Points a second while the trick lasts, paid when it ends.
export const RATE = { drift: 80, oncoming: 45, speed: 30 }
const DRIFT_SPEED = 11, DRIFT_SLIP = 0.26, ONCOMING_SPEED = 14, FAST = 50 // m/s; rad
const REPEAT = [1, 0.75, 0.5, 0.35]
const KEY = 'need-for-kassie:hustle:1'
const TOTALS = ['potholes', 'cameras', 'convoy', 'threads', 'driftMetres', 'airSeconds', 'oncomingMetres', 'crashes', 'gifts', 'bribes', 'suspended', 'takedowns', 'boards', 'threeStarZones', 'sauces', 'stunts', 'donuts', 'outruns']

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const freshRun = () => ({
  topKmh: 0, metres: 0, crashes: 0, potholes: 0, cameras: 0, fines: 0, finesUnpaid: 0, threads: 0, closePasses: 0,
  peakStars: 0, escapes: 0, busted: false, convoy: 0, rammed: 0, bestHustle: 0, airSeconds: 0, driftMetres: 0,
  oncomingMetres: 0, knocked: 0, cleanMetres: 0, banked: 0, cash: 0, duty: 0, stunts: 0, donuts: 0, outruns: 0,
})

export function createHustle(storage = memory(), { rating = 'strong', rng = Math.random } = {}) {
  let saved = {}
  try { saved = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {} } catch {}
  const life = { best: +saved.best || 0, totals: Object.fromEntries(TOTALS.map((k) => [k, +saved.totals?.[k] || 0])), honours: { ...(saved.honours ?? {}) } }
  let run = freshRun(), clock = 0, sinceSave = 0, pays = true
  // The open combo.
  let live = false, score = 0, chain = 0, timer = 0, recent = [], events = []
  // Tricks that last: [points so far, seconds since it was last true].
  const going = { drift: [0, 9], oncoming: [0, 9], speed: [0, 9] }
  let air = 0, clean = 0

  const save = () => { sinceSave = 0; try { storage.setItem(KEY, JSON.stringify(life)) } catch {} }
  const mult = () => Math.min(MAX_MULT, 1 + 0.5 * Math.floor(chain / 2))
  const say = (kind) => caption(kind, { rng, rating: typeof rating === 'function' ? rating() : rating }) || STUNT_CAPTIONS[kind] || ''

  function add(kind, base, out) {
    const repeats = recent.filter((k) => k === kind).length
    const points = Math.round(base * REPEAT[Math.min(repeats, REPEAT.length - 1)])
    if (points <= 0) return
    const before = Math.floor(mult())
    live = true
    score += points
    chain++
    timer = WINDOW
    recent = [...recent, kind].slice(-4)
    const item = { type: 'add', kind, points, score, mult: mult(), caption: say(kind) }
    events = [...events, item].slice(-5)
    out.push(item)
    if (Math.floor(mult()) > before) out.push({ type: 'mult', mult: Math.floor(mult()) })
  }
  function close() {
    live = false; score = 0; chain = 0; timer = 0; recent = []; events = []
    for (const k in going) going[k][0] = 0
  }
  function bank(out) {
    if (!live) return
    // Tricks still under way are paid before the combo closes.
    for (const k in going) { if (going[k][0] >= 40) add(k, going[k][0], []); going[k][0] = 0 }
    if (!score) return close()
    const total = Math.round(score * mult())
    const best = total > life.best
    life.best = Math.max(life.best, total)
    run.bestHustle = Math.max(run.bestHustle, total)
    run.banked += total
    const cash = pays ? Math.round(total * CASH) : 0
    run.cash += cash
    const repBonus = total >= 2000 ? Math.min(12, Math.floor(total / 1500)) : 0
    const masteryBonus = total >= 2000 ? Math.min(80, Math.floor(total / 200)) : 0
    out.push({ type: 'bank', total, cash, title: tierOf(total).title, best, ...(repBonus ? { repBonus, masteryBonus } : {}) })
    close()
    honours(out)
    save()
  }
  function lose(type, captionKind, out) {
    if (!live) return
    for (const k in going) going[k][0] = 0
    out.push({ type, lost: Math.round(score * mult()), caption: say(captionKind) })
    close()
  }
  function honours(out) {
    for (const h of HONOURS) {
      if (life.honours[h.id]) continue
      let ok = false
      try { ok = h.test(run, life.totals) } catch {}
      if (ok) {
        life.honours[h.id] = Date.now()
        out.push({ type: 'honour', id: h.id, title: h.title, text: h.text })
        save()
      }
    }
  }
  const dirty = () => { clean = 0 }

  function event(kind, detail = {}) {
    const out = []
    const t = life.totals
    switch (kind) {
      case 'close-pass': run.closePasses++; add(kind, POINTS[kind], out); break
      case 'thread': run.threads++; t.threads++; add(kind, POINTS[kind], out); break
      case 'scrape': add(kind, POINTS[kind], out); break
      case 'red-light': dirty(); add(kind, POINTS[kind], out); break
      case 'camera-flash': {
        run.cameras++; t.cameras++; dirty()
        if (+detail.fine > 0) { run.fines += +detail.fine; run.finesUnpaid += +detail.fine }
        add(kind, POINTS[kind] + Math.max(0, (+detail.kmh || 0) - (+detail.limit || 0)), out)
        break
      }
      case 'pothole': run.potholes++; t.potholes++; add(kind, POINTS[kind], out); break
      case 'crash': {
        const s = +detail.strength || 0
        if (s < 2) break
        run.crashes++; t.crashes++; dirty()
        if (s >= WRECK) lose('wreck', 'wreck', out)
        break
      }
      case 'escaped': run.escapes++; add(kind, POINTS.escaped * Math.max(1, +detail.peak || run.peakStars || 1), out); break
      case 'busted': run.busted = true; run.peakStars = Math.max(run.peakStars, +detail.peak || 0); lose('busted', 'busted', out); break
      case 'stars': run.peakStars = Math.max(run.peakStars, +detail.stars || 0); break
      case 'rammed-unit': case 'rammed-block': run.rammed++; dirty(); add(kind, POINTS[kind], out); break
      case 'vip-obstructed': case 'vip-rammed': run.convoy++; t.convoy++; dirty(); add(kind, POINTS[kind], out); break
      case 'knocked': run.knocked++; dirty(); lose('void', 'void', out); break
      case 'offence': dirty(); break
      case 'fine': if (+detail.amount > 0) { run.fines += +detail.amount; if (!detail.paid) run.finesUnpaid += +detail.amount } break
      case 'takedown': {
        run.takedowns = (run.takedowns ?? 0) + 1; t.takedowns++; dirty()
        const big = ['rhino', 'military'].includes(detail.kind)
        add(big ? 'takedown-big' : 'takedown', POINTS.takedown * (big ? 2 : 1), out)
        break
      }
      case 'board': run.boards = (run.boards ?? 0) + 1; t.boards++; add('board', POINTS.board, out); break
      // A zone finished: points for its stars. threeStars is how many zones now hold three (zones.js).
      case 'zone':
        if (+detail.stars > 0) add(`zone-${Math.min(3, +detail.stars)}`, POINTS.zone * +detail.stars, out)
        if (+detail.threeStars >= 0) t.threeStarZones = Math.max(t.threeStarZones, +detail.threeStars)
        break
      case 'slingshot': case 'overtake': add(kind, POINTS[kind], out); break
      // stuntdrive.js tricks
      case 'burnout': case 'launch': case 'jturn': case 'switchback': case 'touchdown':
        run.stunts++; t.stunts++
        add(kind, POINTS[kind] * Math.max(1, Math.min(3, +detail.chain || 1)), out)
        break
      case 'donut': case 'donut-switch': case 'donut-crowd':
        run.stunts++; t.stunts++; run.donuts++; t.donuts++
        add(kind, POINTS[kind] + Math.min(300, Math.max(0, (+detail.spins || 1) - 1) * 60), out)
        break
      // Outrun bonuses
      case 'outrun-win':
        run.outruns++; t.outruns++
        add(kind, POINTS[kind] * Math.max(1, Math.min(4, +detail.streak || 1)), out)
        break
      case 'outrun-streak': case 'outrun-gap':
        add(kind, POINTS[kind], out)
        break
      case 'kss-job': run.duty++; break // a job for the KSS: the paper wonders who it was
      case 'gift': t.gifts++; break
      case 'sauce': t.sauces = Math.max(t.sauces, +detail.n || 0); break // how many keepers' sauces he has tasted
      case 'bribe-accepted': t.bribes++; break
      case 'suspended': t.suspended++; break
      default: return out
    }
    honours(out)
    return out
  }

  function frame(dt, car = {}) {
    const out = []
    if (!(dt > 0)) return out
    dt = Math.min(dt, 0.25)
    clock += dt
    sinceSave += dt
    const v = Math.max(0, +car.speed || 0), t = life.totals
    run.metres += v * dt
    run.topKmh = Math.max(run.topKmh, v * 3.6)
    clean += v * dt
    run.cleanMetres = Math.max(run.cleanMetres, clean)
    if (car.stars) run.peakStars = Math.max(run.peakStars, +car.stars)
    // Lasting tricks: points accrue while they last and are paid a beat after they stop.
    const on = {
      drift: v >= DRIFT_SPEED && Math.abs(+car.slip || 0) >= DRIFT_SLIP && !car.air,
      oncoming: v >= ONCOMING_SPEED && !!car.oncoming,
      speed: v >= FAST,
    }
    for (const k in going) {
      const g = going[k]
      if (on[k]) {
        const strength = k === 'drift' ? Math.min(2.5, Math.abs(car.slip) / DRIFT_SLIP) : 1
        g[0] += RATE[k] * strength * dt
        g[1] = 0
        if (k === 'drift') { run.driftMetres += v * dt; t.driftMetres += v * dt }
        if (k === 'oncoming') { run.oncomingMetres += v * dt; t.oncomingMetres += v * dt }
        if (live || g[0] >= 20) { live = true; timer = WINDOW }
      } else {
        g[1] += dt
        if (g[1] > 0.4 && g[0] > 0) {
          if (g[0] >= 40) add(k, g[0], out)
          g[0] = 0
        }
      }
    }
    // Air: paid on landing, more than in proportion to the time up.
    if (car.air) {
      air += dt
      run.airSeconds += dt
      t.airSeconds += dt
      if (live) timer = WINDOW
    } else if (air > 0) {
      if (air >= 0.35) add(air >= 1.2 ? 'big-air' : 'air', Math.round(120 * Math.pow(air / 0.5, 1.4)), out)
      air = 0
    }
    if (live) {
      timer -= dt
      if (timer <= 0) bank(out)
    }
    if (sinceSave > 30) { honours(out); save() }
    return out
  }

  return {
    event,
    frame,
    get pays() { return pays }, set pays(v) { pays = !!v },
    reset() { close(); air = 0; clean = 0; run = freshRun() },
    save,
    get state() {
      const total = Math.round(score * mult())
      // A trick still under way (a drift, the wrong side, time in the air) is paid when it ends; until then it
      // shows as pending so the HUD can count it up.
      let pending = 0, doing = null, most = 0
      for (const k in going) {
        if (going[k][0] > most && going[k][1] === 0) { most = going[k][0]; doing = k }
        pending += going[k][0]
      }
      if (air >= 0.35) { pending += 120 * Math.pow(air / 0.5, 1.4); doing = air >= 1.2 ? 'big-air' : 'air' }
      pending = Math.round(pending)
      return {
        live, score, pending, doing, mult: mult(), total, left: live ? Math.max(0, timer / WINDOW) : 0,
        title: tierOf(Math.round((score + pending) * mult())).title,
        events: events.map((e) => ({ kind: e.kind, points: e.points, caption: e.caption })),
      }
    },
    get stats() { return { ...run } },
    get lifetime() { return { best: life.best, totals: { ...life.totals }, honours: { ...life.honours } } },
  }
}
