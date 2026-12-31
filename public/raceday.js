// Races as the player meets them: the boards of courses, the race of the day, the panel before a start, what the card
// says during a race and at each gate, and the results. The rules are elsewhere and pure: racebook.js remembers,
// racepay.js pays, racemodes.js has the ways to race, raceline.js reads the road. world.js freewayRace() sets out the
// course and runs the race, raceField() there fills the grid, and racemarks.js puts the arrows and gates on the road.
//
//   open(route, { city, heat, ministers, mode, difficulty, tonight })   the panel before a start
//   launch(ask)                   start what open() asked for, without asking again
//   board('town' | 'freeway')     the courses
//   tonight()                     the race of the day: on the job board, and by text once in every slot of the clock
// The cups are run by cupday.js, which this makes: a round is a race like any other, with more riding on it.
import { createRacebook, medalTimes, medalPay, wall, goals, IDEAL_TOP, MEDALS } from './racebook.js'
import { DIFFICULTIES, difficulty, basePurse, raceTerms, racePay, payTable, gatePay, isOpen, bestOpen, levelFor, tough, nth } from './racepay.js'
import { MODES, raceMode, createEliminator, raceOrder, glassLeft, glassState, stakes, wagerPay, counterRaise, WAGERS_A_DAY, raceOfTheDay } from './racemodes.js'
import { daredevilBonus } from './closecalls.js'
import { outrunBlacklist } from './outrun.js'
import { pitchRecords } from './spinshow.js'
import { createRaceView, raceTime, split, lead, plural, listed, withA } from './raceview.js'
import { allowed, allowedAt, stopsAt, profile, along, timeAt } from './raceline.js'
import { createGhosts, createRecorder, distances, passedAt, LONGEST as GHOST_LONGEST } from './ghosts.js'
import { createRaceMarks } from './racemarks.js'
import { sprints, idealTime, RIVALS as TOWN_RIVALS } from './sprints.js'
import { at as lineAt, join, locate } from './freeway.js'
import { rivals as crewsFor } from './rivals.js'
import { ministers as cabinet, dark } from './ministers.js'
import { letterOf, indexOf, spare } from './raceclass.js'
import { createRecordroom } from './recordroom.js'
import { createCupday } from './cupday.js'
import { createStarts } from './racestarts.js'
import { record as dashRecord } from './dash.js'
import { drivable } from './model.js'

const { min, max, round, floor, ceil, abs, imul } = Math
const FREEWAY_RIVALS = 5
const RESULTS_IN = 2.2 // seconds from the line to the results
const GATE_FOR = 3.5, SPLIT_FOR = 7 // seconds the gate, and the split there, stay on the card
const CLOSE = 110 // metres from a gate at which its frame is enough, and the beacon would only hide the road
const ROLL = 13 // m/s: how fast the car still rolls when the results are closed
const LATE = 1.12 // so many times the speed the bends ahead allow is too late to talk about it: brake
const LONGEST = 20000 // metres: a race of the day is over in a few minutes
const HURT = 0.1 // so much damage is worth a word before the start, and a fix
const GIVEN_UP = { 'Job abandoned': 'Given up', 'Started again': 'Started again' } // what the book calls it when the player ended it
const STARTER = 'Flag Refilwe' // she starts the races, and sends the texts about them
const DARK_FROM = 19.5, DARK_UNTIL = 5 // a race with the lights out starts after dark
const hash = (text) => { let h = 2166136261; for (const ch of text) h = imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0 }

export function createRaceday(h) {
  const { el, button, tags, panel, money, car } = h
  const book = createRacebook(h.storage), view = createRaceView({ el, money, carName: (i) => h.FLEET[i]?.name ?? 'Car' })
  const marks = createRaceMarks({ scene: h.scene, city: h.city, ground: h.ground, low: h.low }), ghosts = createGhosts(h.storage)
  let routes = [], ask = null, run = null, after = null, last = null // after: the results on their way; last: those of the last race
  let against = null, shade = null // the ghost: the one asked for last, and the one on the road
  const loaded = h.freewayRoutes().then((r) => { routes = r ?? []; lines = [...linesOf(sprints, true), ...linesOf(routes, false)] }).catch(() => {})
  const day = () => h.calendar.day
  const listOf = (town) => (town ? sprints : routes)
  const carOf = (i) => h.FLEET[i]?.name ?? 'car'
  const cupday = createCupday({ h, view, listOf, open, seed: hash, levelOf: (d) => levelFor(d, h.raceLevel()), starter: STARTER, records }), { cups } = cupday

  // ---- the race of the day ----------------------------------------------------------------------------
  function tonight() {
    const all = [...sprints, ...routes.filter((r) => r.metres <= LONGEST)], t = raceOfTheDay(all, day(), h.hour), route = all.find((c) => c.id === t.id)
    return { ...t, route, town: sprints.includes(route), double: book.doubles(day(), h.played) }
  }
  const openTonight = (t = tonight()) => open(t.route, { city: t.town, mode: t.mode, tonight: t })
  // How long until the next one, in the game's own hours.
  const until = (t) => { const m = max(1, round(t.left * 60)); return m >= 60 ? floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') : m + ' min' }
  function tonightRow(key = true) {
    const t = tonight(), m = raceMode(t.mode), b = button('', () => openTonight(), 'rc-tonight'), pro = raceTerms({ ...basePurse(t.route), double: t.double, mode: m })
    if (key) b.dataset.key = 'V'
    b.append(el('strong', '', `${key ? 'V  ' : ''}${t.name}  ·  ${t.route.name}`), el('small', '', `${m.id === 'race' ? 'A race from gate to gate' : m.name}, ${(t.route.metres / 1000).toFixed(1)} km. The next one is up in ${until(t)} of the clock.`),
      tags([['pay', 'Up to ' + money(racePay(pro, 1, { field: fieldSize(t.town) + 1 }).total) + ' on Pro'], t.double ? ['medal', 'First win today pays double'] : ['', 'Today’s double is paid']]))
    return b
  }
  // A text about it, once in every slot of the clock and only while there is a double to be had.
  let texted = null
  function offers() {
    const t = tonight()
    if (!t.double || texted === t.slot) return cupday.offers()
    const m = raceMode(t.mode), what = m.id === 'race' ? 'A race' : m.id === 'elim' ? 'An eliminator' : m.name
    return [{
      from: STARTER, title: t.name + ': ' + t.route.name, pay: 0,
      text: `${what} on ${t.route.name}, ${(t.route.metres / 1000).toFixed(1)} km, up for the next ${until(t)}. The first win of the day pays double.`,
      sent() { texted = t.slot },
      take() { openTonight() },
    }, ...cupday.offers()]
  }

  // ---- the boards ---------------------------------------------------------------------------------
  // One course as a row: where it runs, what it pays, and what is still to be had there.
  function row(r, n, town, now) {
    const b = button('', () => open(r, { city: town })), c = book.course(r.id), { purse } = basePurse(r)
    if (n < 10) b.dataset.key = String(n)
    b.dataset.race = r.id
    b.append(el('strong', '', `${n < 10 ? n + '  ' : ''}${r.name}   ·   ${town ? r.city : r.road + ' ' + r.direction + 'bound'}`),
      el('small', '', `${r.from} to ${r.to}. ${(r.metres / 1000).toFixed(1)} km, ${r.gates.length - 1} gates.`))
    b.append(tags([
      ['pay', money(purse)],
      now.id === r.id ? ['medal', now.name] : null,
      c?.best ? ['', 'Best ' + raceTime(c.best.time)] : ['', 'Not raced yet'],
      c?.medal ? ['medal', MEDALS[c.medal].name] : null,
      c?.next && c.best ? ['', MEDALS[c.next.medal].name + ' at ' + raceTime(c.next.time)] : null,
      c?.races ? ['', 'Won ' + c.wins + ' of ' + c.races] : null,
    ]))
    return b
  }
  function board(which) {
    if (h.job || h.mission) return h.jobBoard()
    const town = which === 'town', list = listOf(town), title = town ? 'City sprints' : 'Freeway races', back = button('Back', () => h.jobBoard())
    if (!town && !list.length) {
      panel(title, [el('p', '', 'Reading the routes…')])
      return loaded.then(() => { if (routes.length) board(which); else if (h.$('panel').querySelector('h2')?.textContent === title) panel(title, [el('p', '', 'This map pack has no race routes.'), back]) })
    }
    const now = tonight()
    panel(title, [
      ...list.slice(0, 9).map((r, n) => row(r, n + 1, town, now)),
      el('p', '', (town ? `Town streets, gate to gate, against ${TOWN_RIVALS} rival crews.` : `One carriageway, a gate every kilometre or so, ${FREEWAY_RIVALS} rival crews.`) + ' You choose how hard and which way to race before the start. A chequered frame hangs over the road where a course begins, and a small chequered flag marks it on the map: stop under it to race from there. The crews are invented. Nobody minds the speed and the robots in a race, but a patrol that sees you hit something comes after you.'),
      button('Records', () => records(which)), back, button('Close', h.closePanel, 'rw-main'),
    ])
    h.board = town ? 'sprints' : 'freeway'
  }

  // ---- the starts in the city ---------------------------------------------------------------------------
  // racestarts.js says when one is near and when somebody stands under it.
  const starts = createStarts()
  let lines = []
  // Where each course begins, and the way it leaves from there.
  function linesOf(list, town) {
    return list.map((route) => { const [[x, z], [u, v]] = route.gates.slice(0, 2).map(([lat, lon]) => h.proj.world(lat, lon)); return { id: route.id, route, town, x, z, h: Math.atan2(u - x, z - v) } })
  }
  function putUp(s) {
    const road = h.city.roadAlong(s.x, s.z, s.h, 25)
    if (!road) return starts.reset()
    const a = Math.cos(road.h - s.h) < 0 ? road.h + Math.PI : road.h, x = Math.sin(a) * 40, z = -Math.cos(a) * 40
    Object.assign(s, { x: road.x, z: road.z })
    marks.gate(join([[s.x - x, s.z - z, s.x + x, s.z + z]]), 40, true)
    if (!book.totals().runs) h.say('That frame over the road is the start of ' + s.route.name + '. Stop under it to race', 6, { key: 'race-start' })
  }
  function invite({ route, town }) {
    const best = book.course(route.id)?.best, difficulty = bestOpen(book.pick.difficulty ?? (h.fame.level > 0 ? 'pro' : 'street'), book.wins(route.id))
    h.prompts.ask({
      id: 'race-here', who: STARTER, text: route.name + ' starts here, ' + (route.metres / 1000).toFixed(1) + ' km. ' + (best ? 'Your best is ' + raceTime(best.time) + '.' : 'You have not raced it yet.') + ' Shall I call the crews?',
      options: [{ label: 'Race', note: money(racePay(termsOf({ route, town, difficulty, mode: 'race' }), 1, { field: fieldSize(town) + 1 }).total) + ' to win', side: 'hustle', fn: () => { open(route, { city: town }) } }, { label: 'Not now', fn() {} }],
    })
  }
  function roaming(dt) {
    const news = starts.frame(dt, car, lines, h.quiet())
    if (!news) return
    if (news.type === 'near') putUp(news.start)
    else if (news.type === 'far') marks.gate(null)
    else invite(news.start)
  }
  // A small chequered flag on the Tab map for each of them.
  function map(g, { X, Y }) {
    for (const s of lines) {
      const x = Math.round(X(s.x)), y = Math.round(Y(-s.z))
      g.fillStyle = '#080e17'
      g.fillRect(x - 7, y - 7, 14, 14)
      g.fillStyle = '#ffffff'
      for (const [i, j] of [[-5, -5], [0, 0]]) g.fillRect(x + i, y + j, 5, 5)
    }
  }

  // ---- the pages of records, in the Papers ------------------------------------------------------------
  const room = createRecordroom({
    book, ghosts, cups, view, money, carName: carOf, courses: () => sprints, freeways: () => routes, strips: () => h.zones.list,
    dash: () => drivable.map((vehicle) => ({ vehicle, time: dashRecord(vehicle, undefined, h.storage) })).filter((r) => r.time).sort((a, b) => a.time - b.time),
    outrun: h.deeds ? () => h.features.get('outrun')?.blacklist?.() ?? outrunBlacklist(h.deeds) : null,
    spin: h.deeds ? () => h.features.get('spinshow')?.records?.() ?? pitchRecords(h.deeds) : null,
    race: (c, town) => open(c, { city: town }), raceLabel: () => (h.job || h.mission ? '' : 'Race here'),
  })
  function records(tab) {
    if (tab) room.node(tab)
    h.features.get('papers')?.open('Races')
  }
  function recordsRow() {
    const b = button('', () => records()), t = book.totals(), medals = t.medals.slice(1).reduce((n, m) => n + m, 0)
    b.dataset.key = 'B'
    b.append(el('strong', '', 'B  Race records'), el('small', '', 'Best times and splits, the wall at every start, the last races, and the shelf with your cups.'),
      tags([['', t.runs ? 'Won ' + t.wins + ' of ' + t.runs : 'Nothing raced yet'], medals ? ['medal', plural(medals, 'medal')] : null, t.streak > 1 ? ['', t.streak + ' wins in a row'] : null]))
    return b
  }
  // The results of the last race once more: with the police about there was no time for them.
  function lastRow() {
    const { job } = last, n = job.racers.length + 1, b = button('', () => over(last), 'rc-tonight')
    b.append(el('strong', '', 'The last race  ·  ' + job.course.name), el('small', '', (n > 1 ? nth(job.place) + ' of ' + n + ' in ' : 'A time attack in ') + raceTime(job.time) + '. See the results again.'))
    return b
  }
  const papers = () => [{ tab: 'Races', at: 20, body: () => [...(h.job || h.mission ? [] : [last && lastRow(), tonightRow(false)].filter(Boolean)), room.node()] }]

  // ---- the panel before a start ---------------------------------------------------------------------
  // What the player asks for, kept while the panel is changed: { route, town, ministers, tonight, difficulty, heat,
  // mode, stake, seed, wins } and, once the course is laid out, { laid, ideal, like, picture }.
  const fieldSize = (town) => (town ? TOWN_RIVALS : FREEWAY_RIVALS)
  const rivalsOf = (a) => a.cup?.grid.length ?? raceMode(a.mode).rivals ?? fieldSize(a.town)
  // A harder race has the quickest cars of more crews in it, the quickest in front.
  function crewsOf(a) {
    if (a.cup) return a.cup.grid.map((g) => g.rival)
    if (a.ministers) return cabinet(rivalsOf(a), a.seed, { level: h.raceLevel() })
    // Where there is a Street Ladder (ladderlife.js) it says who turns up: every race counts for the places on it.
    const n = rivalsOf(a), { pick } = difficulty(a.difficulty), { seed, town } = a
    const list = h.features.get('ladder')?.field?.(n * pick, { seed, town }) ?? crewsFor(n * pick, seed, { level: levelFor(a.difficulty, h.raceLevel()) })
    return pick === 1 ? list : list.map((r) => ({ r, fast: indexOf(r.build) })).sort((p, q) => q.fast - p.fast).slice(0, n).map(({ r }) => r)
  }
  // What the winner of a cup has for good, as far as it is money.
  const perks = (a) => [
    cups.perk(a.town ? 'town' : 'freeway') && [a.town ? 'Jacaranda Cup winner' : 'N1 Masters winner', 0.1],
    a.town && cups.perk('drag-series') && ['Gauteng Drag Series winner', 0.1],
    raceMode(a.mode).dark && cups.perk('dark') && ['Jozi Nights winner', 0.15],
  ].filter(Boolean)
  const stars = () => (cups.perk('heat') ? 1 : 2)
  function activeWager(a) {
    const base = a.stake ?? stakes(h.wallet.cash)[0] ?? 0
    const lvl = a.raiseLevel ?? 0
    if (lvl > 0) return counterRaise(base, h.wallet.cash, { difficulty: a.difficulty, level: lvl })
    return { level: 0, stake: base, extra: 0, back: wagerPay(base, a.difficulty), canRaise: false, rivalLine: '' }
  }
  function termsOf(a) {
    const { purse, fee } = h.purseOf(a.route), mode = raceMode(a.mode)
    if (a.cup) return raceTerms({ purse, fee, difficulty: a.difficulty, streak: book.streak, again: book.wonToday(a.route.id, day()), mode, extra: perks(a) })
    if (a.ministers) return raceTerms({ purse, fee, again: book.wonToday('ministers', day()) })
    if (mode.id === 'attack') return raceTerms({ difficulty: a.difficulty, mode })
    if (mode.id === 'wager') {
      const w = activeWager(a)
      return raceTerms({ difficulty: a.difficulty, mode, stake: w.stake, back: w.back })
    }
    return raceTerms({ purse, fee, difficulty: a.difficulty, heat: a.heat, streak: book.streak, again: book.wonToday(a.route.id, day()), mode, extra: perks(a), double: !!a.tonight && book.doubles(day(), h.played) })
  }
  async function open(route, { city: town = false, heat = null, ministers = false, mode = 'race', difficulty: want = null, tonight: t = null, cup = null } = {}) {
    if (h.trial) return h.say('Not in the dealer’s car. Buy it first', 3)
    if (h.job || h.mission || h.travelling) return
    const wins = book.wins(route.id)
    const mine = ask = {
      route, town, ministers, tonight: t, mode, cup, heat: ministers || cup ? false : heat ?? book.pick.heat, wins, stake: null,
      // Somebody new starts on Street; somebody with a street name on Pro; after that it is what was raced last.
      difficulty: cup ? cup.difficulty : ministers ? 'pro' : bestOpen(want ?? book.pick.difficulty ?? (h.fame.level > 0 ? 'pro' : 'street'), wins),
      // The field changes when the course was won or the day is over, not when the panel is opened again.
      seed: t?.seed ?? hash([route.id, day(), book.wonToday(route.id, day())].join(':')),
    }
    draw()
    const laid = await h.layRace(route, town)
    if (ask !== mine) return
    mine.laid = laid
    mine.failed = !laid
    if (laid) {
      const speeds = allowed(laid.line)
      mine.ideal = idealTime(laid.line, { top: IDEAL_TOP })
      mine.like = { gates: laid.legs.length, metres: round(laid.line.len) }
      mine.picture = view.course({ len: laid.line.len, at: (s) => lineAt(laid.line, s), speed: (s) => allowedAt(speeds, s), stops: stopsAt(laid.line, laid.legs), name: route.name })
    }
    if (h.board === 'race' && !h.$('panel').hidden) draw()
  }
  // A button of the panel that changes something and draws it again, keeping the focus.
  function choice(key, cls, on, fn, parts, shut = false) {
    const b = button('', () => {
      fn()
      draw()
      for (const x of h.$('panel').querySelectorAll('button')) if (x.dataset.choice === key) x.focus({ preventScroll: true })
    }, 'rc-pick ' + cls + (on ? ' on' : ''))
    b.dataset.choice = key
    if (key.length === 1) b.dataset.key = key
    b.setAttribute('aria-pressed', String(on))
    b.disabled = shut
    b.append(...parts)
    return b
  }
  const card = (title, line) => [el('strong', '', title), el('small', '', line)]
  const hurt = () => card('Back-street fix', round(car.damage * 100) + '% damaged  ·  ' + (h.features.get('workshop').patched ? 'patched, it needs a workshop' : money(h.fixCost())))
  function about(a) {
    const { route } = a, c = book.course(route.id), best = book.reference(route.id, 'race', a.like ?? {}) ?? c?.best ?? null, box = el('div', 'rc-about'), n = rivalsOf(a)
    box.append(el('p', 'rc-where', a.town ? route.text : `${route.road} ${route.direction}bound, ${route.from} to ${route.to}.`), tags([
      ['', ((a.laid?.line.len ?? route.metres) / 1000).toFixed(1) + ' km'], ['', plural(a.laid?.legs.length ?? route.gates.length - 1, 'gate')],
      ['', n ? plural(n, a.ministers ? 'minister' : 'rival') : 'No rivals'], c?.races ? ['', 'Won ' + c.wins + ' of ' + c.races] : null,
    ]))
    box.append(el('p', 'rc-best', best ? 'Your best: ' + raceTime(best.time) : 'You have not raced here yet'), el('small', 'rc-how', best ? view.how(best) : 'A medal pays once, the first time you are inside its time'))
    const mine = el('div', 'rc-mycar'), kept = h.features.get('workshop').sets?.() ?? []
    mine.append(el('b', 'klass k' + letterOf(h.build), letterOf(h.build)), el('strong', '', carOf(h.build.vehicle)), ...kept.map((s) => choice('set' + s.i, 'rc-chip', s.on, () => h.features.get('workshop').use(s.i), [el('small', '', s.name)])))
    box.append(mine)
    if (a.ideal) box.append(view.medals(medalTimes(a.ideal, a.town), c?.medal ?? 0, a.like.metres), el('p', 'rc-how', wallLine(a, best)))
    return box
  }
  // The eight on the wall in one line: who leads, and who is next to be passed.
  function wallLine(a, best) {
    const { rows, rank } = wall(a.route.id, a.ideal, a.town, best?.time ?? null), first = rows[0]
    if (rank === 1) return 'Top of the wall here, ahead of ' + rows[1].name + ' and ' + raceTime(rows[1].time)
    if (!rank) return 'The wall here is led by ' + first.name + ' with ' + raceTime(first.time)
    const up = rows[rank - 2]
    return nth(rank) + ' of ' + rows.length + ' on the wall here. Next: ' + up.name + ', ' + raceTime(up.time)
  }
  function levels(a, terms) {
    const box = el('div', 'rc-levels'), wager = a.mode === 'wager'
    DIFFICULTIES.forEach((d, i) => {
      const w = wager ? activeWager({ ...a, difficulty: d.id }) : null
      const can = isOpen(d.id, a.wins), pays = wager ? w.back : racePay({ ...terms, difficulty: d.id }, 1, { field: rivalsOf(a) + 1 }).total
      box.append(choice(String(i + 1), 'rc-level', a.difficulty === d.id, () => { a.difficulty = d.id }, card(d.name, can ? money(wager ? pays - w.stake : pays) + ' to win' : 'Win here on ' + DIFFICULTIES[i - 1].name + ' first'), !can))
    })
    return box
  }
  // Why a way of racing cannot be had now, or ''.
  function shut(a, m) {
    if (a.ministers && !a.cup && !dark(h.hour)) return 'Ministers only race after dark, from 20:00 to 05:00'
    if (a.tonight && m.id !== a.tonight.mode) return 'Not in ' + a.tonight.name.toLowerCase()
    if (m.id === 'elim' && (a.laid?.legs.length ?? 9) < 4) return 'Too few gates here'
    if (m.id === 'wager') {
      if (book.wagers(day()) >= WAGERS_A_DAY) return 'No more takers today'
      if (!stakes(h.wallet.cash).length) return 'Takes R1 000 in hand'
    }
    return ''
  }
  const bare = (a) => a.mode === 'wager' || a.mode === 'attack' // there is no purse for the police to raise
  function ways(a) {
    const box = el('div', 'rc-extras')
    box.append(choice('5', 'rc-chip', a.heat && !bare(a), () => { a.heat = !a.heat }, card('Police heat', bare(a) ? 'Only with a purse' : a.heat ? (stars() === 1 ? 'One star, +50%' : 'Two stars, +50%') : 'Off'), bare(a)))
    for (const m of MODES) {
      if (!m.key || (a.tonight && m.id !== a.tonight.mode)) continue
      const why = shut(a, m), more = m.add ? '+' + round(m.add * 100) + '%' : m.gate ? money(gatePay(m, a.difficulty)) + ' a gate' : m.id === 'wager' ? 'Your money or theirs' : 'You and the clock'
      box.append(choice(m.key, 'rc-chip', a.mode === m.id, () => { a.mode = a.mode === m.id && !a.tonight ? 'race' : m.id; if (m.id === 'wager') a.stake ??= stakes(h.wallet.cash)[0] }, card(m.name, why || more), !!why))
    }
    if (car.damage >= HURT) {
      const b = choice('F', 'rc-chip hurt', false, cupday.fix, hurt(), !cupday.fixable())
      b.removeAttribute('aria-pressed')
      box.append(b)
    }
    return box
  }
  // What there is to chase in a time attack: the best run as a ghost, the pace of the next medal and of gold, nothing.
  function chases(a) {
    const held = book.course(a.route.id)?.medal ?? 0, times = a.ideal ? medalTimes(a.ideal, a.town) : [], own = ghosts.get(a.route.id, a.like), out = []
    if (own) out.push({ id: 'best', name: 'Your best', time: own.time, own })
    if (times.length) { const m = min(4, held + 1); out.push({ id: 'next', name: MEDALS[m].name + ' pace', time: times[m - 1], medal: m }) }
    if (times.length && held < 2) out.push({ id: 'gold', name: 'Gold pace', time: times[2], medal: 3 })
    return [...out, { id: 'off', name: 'No ghost' }]
  }
  const chase = (a) => { const all = chases(a); return all.find((c) => c.id === (a.chase ?? against)) ?? all[0] }
  function shades(a) {
    const box = el('div', 'rc-levels'), on = chase(a)
    chases(a).forEach((c, i) => box.append(choice(String(i + 1), 'rc-level', on.id === c.id, () => { a.chase = against = c.id }, card(c.name, c.time ? raceTime(c.time) : 'Only the clock'))))
    return box
  }
  // What the chosen way adds and against whom, in a few words under the choices.
  function details(a, terms) {
    const box = el('div', 'rc-pay'), mode = raceMode(a.mode), field = rivalsOf(a) + 1, late = mode.dark && h.hour > DARK_UNTIL && h.hour < DARK_FROM
    if (mode.id === 'wager') {
      const chips = el('div', 'rc-stakes')
      chips.append(el('span', '', 'You put up'))
      for (const n of stakes(h.wallet.cash)) chips.append(choice('stake ' + n, 'rc-stake', a.stake === n, () => { a.stake = n; a.raiseLevel = 0 }, [el('span', '', money(n))]))
      box.append(chips)
      const curLvl = a.raiseLevel ?? 0, nextLvl = (curLvl + 1) % 3
      const nextR = counterRaise(a.stake ?? stakes(h.wallet.cash)[0] ?? 0, h.wallet.cash, { difficulty: a.difficulty, level: nextLvl })
      const curR = activeWager(a)
      if (nextLvl === 0 || nextR.canRaise) {
        const label = nextLvl === 0 ? 'Drop counter-raise (back to ' + money(a.stake) + ')' : 'Counter-raise to ' + money(nextR.stake) + ' (+' + (nextLvl === 2 ? '20' : '10') + '% odds)'
        box.append(choice('raise', 'rc-chip rc-raise', curLvl > 0, () => { a.raiseLevel = nextLvl }, [el('strong', '', label)]))
      }
      if (curR.rivalLine) box.append(el('p', 'rc-how', curR.rivalLine))
    }
    if (mode.id === 'attack') {
      const held = book.course(a.route.id)?.medal ?? 0, left = MEDALS.slice(held + 1).map((m, i) => m.name.toLowerCase() + ' ' + money(medalPay(held + 1 + i, a.like?.metres ?? a.route.metres)))
      box.append(el('p', '', left.length ? 'Still to be had here: ' + listed(left, false) + '.' : 'You have every medal here. What is left is your own time.'))
      return box
    }
    const why = racePay(terms, 1, { field }).lines.slice(1).filter(([, x]) => typeof x === 'string').map(([label, x]) => ['', label + '  ' + x])
    if (why.length) box.append(tags(why))
    box.append(el('p', '', 'Against ' + listed(crewsOf(a).map((r) => (/Minister/.test(r.name) ? 'the ' : '') + r.name + ' in ' + withA(carOf(r.build.vehicle))), false) + '.' + (late ? ' You wait at the start until half past seven in the evening.' : '')))
    return box
  }
  // The purse for every place, beside the start button.
  function purse(a, terms) {
    const box = el('div', 'rc-table'), next = a.mode === 'attack' && a.ideal ? book.course(a.route.id)?.medal ?? 0 : null
    const rows = a.mode === 'wager' ? [['If you win', '+' + money(terms.back - terms.stake)], ['If you lose', '−' + money(terms.stake)]]
      : a.mode === 'attack' ? (next !== null && next < 4 ? [[MEDALS[next + 1].name + ' at ' + raceTime(medalTimes(a.ideal, a.town)[next]), money(medalPay(next + 1, a.like.metres))]] : [])
      : payTable(terms, rivalsOf(a) + 1).map(([label, n]) => [label, money(n)])
    for (const [label, n] of rows) { const d = el('div'); d.append(el('span', '', label), el('b', '', n)); box.append(d) }
    return box
  }
  // A heading with what is chosen under it said beside it.
  function section(title, line) { const s = el('h3', 'rw-sec rc-sec', title); s.append(el('span', '', line)); return s }
  function draw() {
    const a = ask, terms = termsOf(a), top = el('div', 'rc-top'), map = el('div', 'rc-map'), mode = raceMode(a.mode)
    map.append(a.picture ?? el('p', '', a.failed ? 'This course cannot be laid out on this map.' : 'Reading the course…'))
    top.append(map, about(a))
    const body = [top]
    if (a.cup) body.push(section(a.cup.cup.name, a.cup.cup.line), cupday.strip(a, () => draw()))
    else if (!a.ministers) {
      if (mode.id === 'attack') body.push(section('What to chase', a.laid && a.laid.line.len > GHOST_LONGEST ? 'This course is too long to keep a run of yours as a ghost.' : 'A see-through car on the road. Nothing can touch it.'), shades(a))
      else body.push(section('How hard', difficulty(a.difficulty).line), levels(a, terms))
      body.push(section('Which way', mode.line), ways(a))
    }
    body.push(details(a, terms))
    const start = button('Start', () => launch(a), 'rw-main'), foot = el('div', 'rc-foot')
    start.dataset.key = 'R'
    start.disabled = !a.laid || !!shut(a, mode)
    foot.append(button('Back', () => (a.cup ? cupday.page(a.cup.id) : a.ministers || a.tonight ? h.jobBoard() : board(a.town ? 'town' : 'freeway'))), purse(a, terms), start)
    panel(a.cup ? a.cup.title + '  ·  ' + a.route.name : a.tonight ? a.tonight.name + '  ·  ' + a.route.name : a.route.name, [...body, foot])
    h.board = 'race'
  }
  // The ghost is built while the car is on the trailer: nothing new is made on the road.
  const TINT = [0xffffff, 0xffc9a0, 0xf4f8ff, 0xffe27a, 0xa8fff0]
  function raise(a) {
    lay()
    const c = chase(a)
    if (c.id === 'off') return null
    const g = { name: c.name, time: c.time, own: c.own ?? null, medal: c.medal ?? 0 }
    try {
      const made = h.buildCar({ ...h.stock, vehicle: c.own?.vehicle ?? h.build.vehicle, glow: 0 }, { detail: h.low ? 0 : 1 })
      shade = marks.ghost(made, TINT[g.medal])
      marks.warm(h.renderer, h.camera, made)
    } catch { return null }
    return g
  }
  function lay() { shade?.dispose(); shade = null }
  function launch(a) {
    if (!a.laid || h.job || h.travelling) return
    if (h.staying?.(true)) return // not out of a chase
    const d = difficulty(a.difficulty), mode = raceMode(a.mode), terms = termsOf(a)
    if (!a.ministers && !a.cup) book.choose({ difficulty: a.difficulty, heat: a.heat })
    ask = null
    if (a.cup) cupday.set(a)
    const ghost = mode.id === 'attack' ? raise(a) : null
    // Lights out is for the night: whoever asks for it by day waits at the start.
    if (mode.dark && h.hour > DARK_UNTIL && h.hour < DARK_FROM) h.passTime(DARK_FROM - h.hour)
    return h.freewayRace(a.route, {
      city: a.town, heat: terms.heat, ministers: a.ministers,
      field: crewsOf(a),
      ...(a.ministers && !a.cup ? {} : { tough: tough(d.id), level: a.cup?.level ?? levelFor(d.id, h.raceLevel()) }),
      more: {
        terms, difficulty: d.id, mode: mode.id, asked: a, dark: !!mode.dark, ghost, cup: a.cup, stars: stars(),
        // Nobody is there to talk before the start of a time attack.
        ...(mode.rivals === 0 ? { said: { pass: 0, start: true } } : {}),
        ...(mode.traffic ? { traffic: h.low ? min(1, mode.traffic) : mode.traffic } : { thin: d.thin }),
        ...(a.cup ? { title: a.cup.title, text: a.route.name + '. ' + mode.line } : mode.id === 'race' || a.ministers ? {} : { title: a.route.name + '  ·  ' + mode.name, text: a.route.name + '. ' + mode.line }),
      },
    })
  }

  // ---- what the card shows during a race ------------------------------------------------------------
  const live = el('div')
  live.id = 'rc-live'
  live.hidden = true
  const said = el('span'), told = el('b')
  live.append(said, told)
  h.hud.goal.append(live)
  let shown = ''
  function show(left, right = '', tone = '') {
    const now = left + '|' + right + '|' + tone
    if (now === shown) return
    shown = now
    said.textContent = left
    told.textContent = right
    live.className = tone
    live.hidden = !left && !right
  }
  const nick = (r) => /"([^"]+)"/.exec(r.rival.name)?.[1] ?? r.rival.name
  // Two short notes, made here as they are only ever heard in a race: low and hard means brake; at a gate they go up
  // when you are quicker than your best and down when you are not, so that nobody has to read it at 200 km/h.
  function notes(list, type, loud) {
    if (!h.audio || !h.sound()) return
    list.forEach((pitch, i) => {
      const o = h.audio.createOscillator(), g = h.audio.createGain(), t = h.audio.currentTime + i * 0.13
      o.type = type
      o.frequency.value = pitch
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(loud, t + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1)
      o.connect(g); g.connect(h.audio.destination)
      o.start(t); o.stop(t + 0.11)
    })
  }
  const warn = () => notes([330, 330], 'square', 0.045)
  const chime = (d) => notes(d === null ? [784] : d <= 0 ? [784, 1047] : [784, 587], 'triangle', 0.09)

  // ---- the race -------------------------------------------------------------------------------------
  function began(job) {
    run = after = null
    show('')
    if (starts.near) { marks.gate(null); starts.reset() }
    if (!job.race || !job.racers || !job.line) return
    const town = job.id !== 'freeway', id = job.course.id, mode = raceMode(job.mode), d = difficulty(job.difficulty)
    run = {
      job, town, id, mode, d, known: listOf(town).some((c) => c.id === id), stops: stopsAt(job.line, job.legs), speeds: allowed(job.line, h.env.grip ?? 1),
      vehicle: h.build.vehicle, ideal: idealTime(job.line, { top: IDEAL_TOP }), arrows: d.id === 'street' && !job.ministers,
      split: null, told: '', since: -99, text: 0, warned: 0, damage: car.damage, harm: 0,
      glassJolt: 0, glassStage: 0,
      closeCalls: { count: 0, threads: 0, maxStreak: 0, crashes: 0 },
      elim: mode.id === 'elim' ? createEliminator(['me', ...job.racers.keys()], job.stops.length) : null, passed: job.racers.map(() => 0), cuts: {}, verdict: null,
      seen: job.cup ? job.racers.map(() => []) : null, // when each of them came past every gate, for the points of a cup
    }
    job.card = true
    // The best crews take a bend at its limit already; in a harder race they use what their tyres have left as well.
    if (d.over) for (const r of job.racers) if (r.corner >= 1) r.corner = max(r.corner, 1 + d.over * spare(r.tune?.grip ?? 1))
    run.rec = run.known && mode.timed && job.line.len <= GHOST_LONGEST ? createRecorder() : null
    run.ghost = job.ghost ? haunt(job) : null
    if (job.terms?.stake) h.charge(job.terms.stake, 'Wager on ' + job.course.name, 'stakes')
    if (job.dark) h.syncGrid(false)
    marks.gate(job.line, run.stops[0], run.stops.length === 1)
    if (!run.known) return
    const r = book.start(id, {
      name: listOf(town).find((c) => c.id === id).name, town, gates: job.legs.length, metres: job.line.len, ideal: run.ideal, vehicle: run.vehicle, klass: letterOf(h.build), heat: !!job.sprint?.heat,
      difficulty: d.id, mode: job.ministers ? 'ministers' : mode.id, wet: h.wet, night: h.night, day: day(), purse: job.ministers ? 'ministers' : mode.id === 'wager' ? 'wager' : id, event: job.cup ? `${job.cup.cup.name}, round ${job.cup.index + 1}` : '',
    })
    // As it was before this run: the book goes on changing it.
    run.ref = r.ref ? { ...r.ref } : null
    // While the lights count down: what there is to beat.
    const known = book.course(id), next = known ? known.next : { medal: 1, time: medalTimes(run.ideal, town)[0] }
    if (run.ghost) show('Against ' + run.ghost.name.toLowerCase(), raceTime(run.ghost.time))
    else if (mode.timed) show(run.ref ? 'Your best  ' + raceTime(run.ref.time) : 'Your first time here', next && MEDALS[next.medal].name + '  ' + raceTime(next.time))
    else if (run.elim) show(`Last car at gate ${run.elim.next} is out`, money(gatePay(mode, d.id)) + ' a gate')
  }
  // What a ghost needs on the road: where it is after t seconds, and when it came past a place.
  function haunt(job) {
    const g = job.ghost, { line } = job, s0 = job.ps
    if (g.own) {
      const dist = distances(g.own.run, (x, z, near) => locate(line, x, z, near).s)
      return { ...g, at: (t) => g.own.run.at(t), passed: (s) => passedAt(dist, s) ?? g.time + (s - dist.at(-1)) / 25 }
    }
    // The pace of a medal: a perfect run of the empty road, slowed down until it takes that long.
    const times = profile(line, { top: IDEAL_TOP, from: s0 }), k = times.at(-1) / g.time, off = s0 - along(times, 0)
    return { ...g, at: (t) => lineAt(line, along(times, t * k) + off), passed: (s) => timeAt(times, s - off) / k }
  }
  function shadow(job) {
    const t = max(0, job.time), p = run.ghost.at(t), d = Math.hypot(p.x - car.x, p.z - car.z), on = job.time < run.ghost.time && d > 2 && d < 900
    run.ghost.x = p.x
    run.ghost.z = p.z
    if (on) {
      shade.near(d)
      shade.put(p.x, h.city.roadAlong(p.x, p.z, p.h, 12)?.y ?? h.ground(p.x, p.z), p.z, p.h)
    }
    shade.show(on)
  }

  function gate(step, job) {
    if (!run || run.job !== job) return
    const news = run.known ? book.gate(step, job.time) : null, d = news?.delta ?? null
    run.split = d
    run.told = `Gate ${step} of ${job.stops.length}  ·  ${raceTime(job.time)}`
    run.since = h.now
    run.text = 0
    chime(d)
    marks.gate(job.line, run.stops[step], step === run.stops.length - 1)
    if (run.elim) judge(run.elim.pass('me', step))
  }
  // The eliminator: who is out, and whether that settles it. The race ends in frame(), not in the middle of the
  // step that found it out.
  function judge(news) {
    const { job } = run
    for (const n of news) {
      if (n.type === 'last') { if (n.id === 'me') run.verdict = 1 }
      else if (n.id === 'me') { run.verdict = n.place; run.cuts.me = n.gate }
      else {
        run.cuts[n.id] = n.gate
        job.wrecks?.retire?.(job.racers[n.id])
        job.field = n.place - 1
        h.say(`${job.racers[n.id].rival.name} is out at gate ${n.gate}  ·  ${plural(n.place - 1, 'car')} left`, 3, { level: 'story' })
      }
    }
  }
  function eliminate(job) {
    job.racers.forEach((r, i) => {
      if (!run.elim.has(i)) return
      if (job.wrecks?.out(r)) { job.field = run.elim.left.length - 1; return judge(run.elim.gone(i)) }
      while (run.passed[i] < run.stops.length && r.s >= run.stops[run.passed[i]] - 4) { run.passed[i]++; judge(run.elim.pass(i, run.passed[i])) }
    })
    if (run.verdict === null) return false
    job.placed = run.verdict
    job.head = run.verdict === 1 ? 'Last one running' : 'Out at gate ' + run.cuts.me
    h.finishRace()
    return true
  }
  // The car ahead, or the one behind when nobody is: who, and how many seconds away. Not where the card names both
  // already (racecrowd.js).
  function near(job) {
    if (h.features.get('racecrowd')) return ''
    let ahead = null, behind = null
    for (const r of job.racers) {
      if (r.done || job.wrecks?.out(r)) continue
      if (r.s > job.ps) { if (!ahead || r.s < ahead.s) ahead = r } else if (!behind || r.s > behind.s) behind = r
    }
    const r = ahead ?? behind
    if (!r) return ''
    const t = abs(r.s - job.ps) / max(9, ahead ? car.speed : r.car?.speed ?? r.v)
    return t > 60 ? '' : t < 0.15 ? 'Level with ' + nick(r) : nick(r) + ' is ' + t.toFixed(1) + ' s ' + (ahead ? 'ahead' : 'behind')
  }
  function frame(dt) {
    if (after) results(dt)
    if (!h.job && !h.mission) roaming(dt)
    if (!run || run.job !== h.job) return
    const job = run.job
    // Damage can be patched up on the way; what broke in the boot stays broken.
    if (car.damage > run.damage) {
      const dh = car.damage - run.damage
      run.harm += dh
      if (dh >= 0.06) run.closeCalls.crashes++
      if (run.mode.glass) run.glassJolt = min(1, run.glassJolt + dh * 4.5 + 0.25)
    }
    run.damage = car.damage
    if (run.mode.glass) {
      run.glassJolt = max(0, run.glassJolt - dt * 1.4)
      const gs = glassState(run.harm, { jolt: run.glassJolt, speed: car.speed ?? 0 })
      job.glass = gs.left
      job.glassState = gs
      if (gs.cracks > run.glassStage) {
        run.glassStage = gs.cracks
        warn()
        if (gs.warning) h.say?.('Loaded run: ' + gs.warning + ' (' + gs.pct + '% left)', 2.5, { key: 'glass-warn' })
      }
    }
    if (run.arrows) marks.arrows(job.line, run.speeds, job.ps, car.speed)
    if (run.stops[job.step] - job.ps < CLOSE) h.beacon.visible = false
    if (run.ghost && shade) shadow(job)
    if (job.time < 0) return
    if (run.elim && eliminate(job)) return
    if (run.seen) job.racers.forEach((r, i) => { const t = run.seen[i]; while (t.length < run.stops.length && r.s >= run.stops[t.length] - 4) t.push(job.time) })
    run.rec?.add(job.time, car.x, car.z, car.h)
    if ((run.text -= dt) > 0) return
    run.text = 0.2
    if (run.arrows && car.speed > 12 && car.speed > LATE * allowedAt(run.speeds, job.ps)) {
      if (h.now - run.warned > 1.4) { run.warned = h.now; warn() }
      return show('Too fast for the bend', 'Brake', 'brake')
    }
    const ago = h.now - run.since
    if (run.ghost) {
      const gap = job.time - run.ghost.passed(job.ps)
      return show(ago < GATE_FOR ? run.told : 'Against ' + run.ghost.name.toLowerCase(), split(gap), lead(gap))
    }
    if (ago < SPLIT_FOR && (run.split !== null || ago < GATE_FOR)) return show(ago < GATE_FOR ? run.told : near(job), run.split === null ? '' : split(run.split), lead(run.split))
    if (run.mode.glass) {
      const gs = job.glassState ?? glassState(run.harm, { jolt: run.glassJolt, speed: car.speed ?? 0 })
      const leftTxt = gs.warning || near(job) || gs.pips
      const tone = gs.left < 0.5 ? 'bad' : gs.shake > 0.35 ? 'brake' : ''
      return show(leftTxt, 'Glass ' + gs.pct + '% ' + gs.pips, tone)
    }
    if (run.elim) {
      const next = run.elim.next, last = job.place === job.field
      return show(next ? 'Last car at gate ' + next + ' is out' : 'The finish decides', last && next ? 'You are last' : '', 'bad')
    }
    show(near(job))
  }

  // Over the line: the book, and what the small card says of it.
  function line(job) {
    if (!job.racers) return lap(job)
    if (!run || run.job !== job) return
    const splits = book.running?.splits ?? [], cut = run.elim && job.step < job.stops.length
    // Active Clean Daredevil close-call race purse bonus (closecalls.js).
    const dd = daredevilBonus(run.closeCalls)
    if (dd.bonus > 0 && job.pay > 0 && !job.terms?.stake) {
      const addPay = round((job.pay * dd.bonus) / 10) * 10
      if (addPay > 0) {
        job.pay += addPay
        ;(job.sums ??= []).push([dd.name, addPay])
        ;(job.rows ??= []).push([dd.name, '+' + dd.pct + '%'])
      }
    }
    run.order = standings(job)
    run.splits = cut ? splits.slice() : [...splits, job.time]
    run.due = job.pay
    if (!run.known) return
    const field = job.racers.length + 1, before = goals(book, listOf(run.town))
    // An eliminator that ended on the way is timed to the last gate passed; out before the first, there is no time —
    // unless every other car went out first and he is the last one running.
    if (cut && !splits.length && job.place !== 1) { book.dnf(job.head, { field, paid: job.pay }); return }
    const news = run.news = book.finish({
      place: job.place, field, time: cut && splits.length ? splits.at(-1) : max(0.01, job.time),
      damage: run.harm, paid: job.pay,
      ...(cut ? { gates: splits.length, metres: splits.length ? run.stops[splits.length - 1] : max(1, round(job.ps ?? 0)) } : {}),
    })
    if (!news) return
    // The last course of a list done: that is said once.
    run.feats = goals(book, listOf(run.town)).filter((g, i) => g.have === g.of && before[i].have < g.of).map((g) => [g.all + ' ' + (run.town ? 'town course' : 'freeway'), 'All ' + g.of])
    if (news.best && run.rec) ghosts.keep(run.id, { time: job.time, gates: job.legs.length, metres: job.line.len, vehicle: run.vehicle, at: Date.now() }, run.rec)
    if (field === 1) job.head = raceTime(job.time)
    const rows = (job.rows ??= [])
    if (news.delta !== null && !cut) rows.push(news.best || (news.modeBest && news.against === run.mode.id) ? ['New best', split(news.delta)] : ['Your best', raceTime(job.time - news.delta)])
    if (news.medals.length) rows.push([MEDALS[news.medals.at(-1)].name + ' medal', '+' + money(news.medalPay)])
    if (h.chase.heat > 0 && !job.cup) rows.push(['All results', 'In the Papers, F10'])
  }
  function lap(job) {
    book.lap({ time: job.time, par: job.par, metres: job.metres, where: h.suburbAt(car.x, car.z)?.[0] ?? '', vehicle: h.build.vehicle, medal: job.medal, day: day(), paid: job.pay })
  }
  // Everybody in the order they came or will come home (racemodes.js raceOrder). gone: the player did not.
  function standings(job, gone = false) {
    const passed = (s) => run.stops.filter((x) => x <= s).length
    const list = job.racers.map((r, i) => ({
      id: job.cup?.grid[i].id ?? i, name: r.rival.name, crew: r.rival.crew, car: h.FLEET[r.rival.build.vehicle]?.name ?? '', s: r.s, time: r.done ? r.time : null,
      out: !r.done && job.wrecks?.out(r) ? run.cuts[i] ?? passed(r.s) : null, cut: i in run.cuts,
    }))
    const early = !!run.elim && job.step < job.stops.length && job.placed !== undefined
    list.push({ id: 'me', name: 'You', crew: '', car: h.FLEET[run.vehicle]?.name ?? '', you: true, s: early || gone ? job.ps : job.line.len, time: early || gone ? null : job.time, out: gone ? job.step : run.cuts.me ?? null, cut: 'me' in run.cuts })
    return raceOrder(list, { time: job.time, len: job.line.len, early })
  }

  function ended({ job, won, why, paid }) {
    // The Simmonds Dash runs itself (world.js timeStrip); it belongs among the last races all the same.
    if (job.dash) book.also({ id: 'dash', name: 'Simmonds Dash', place: won ? 1 : job.dash.time ? 2 : 0, field: 2, time: job.dash.time ?? 0, mode: 'dash', vehicle: h.build.vehicle, day: day(), paid, best: !!job.dash.was && job.dash.time < job.dash.was, why: job.dash.time ? '' : 'Missed the finish' })
    if (!run || run.job !== job) return
    const r = run, n = job.racers.length + 1
    // In a cup a race that was not finished is a round without points. One that was left before GO is still to be raced.
    const lost = !won && !!job.cup && job.time > 0
    if (lost) { r.order = standings(job, true); r.splits = book.running?.splits.slice() ?? [] }
    run = null
    show('')
    marks.arrows(null)
    marks.gate(null)
    starts.reset()
    lay()
    if (job.dark) h.syncGrid(false)
    // Left before GO: nobody raced, so nothing is lost and there is nothing to remember.
    if (!won && !(job.time > 0)) {
      if (job.terms?.stake) h.pay(job.terms.stake, 'Wager called off', 'races')
      if (r.known) book.forget()
      return
    }
    if (job.terms?.stake) book.wagered(day(), won && job.place === 1)
    if (!won) {
      if (r.known) book.dnf(GIVEN_UP[why] ?? why ?? '', { time: job.time, field: n })
      if (lost) after = { ...r, paid, cup: cupday.result(r), in: RESULTS_IN, tries: 0 }
      else if (r.known && job.asked && !GIVEN_UP[why]) after = { ...r, out: true, in: RESULTS_IN, tries: 0 }
      return
    }
    if (r.known) book.topUp(paid - r.due)
    const mended = cupday.mend()
    if (mended) (job.rows ??= []).push(['The Kasi Cup’s mechanic', round(mended * 100) + '% of the damage gone'])
    if (r.news?.medalPay) {
      const top = MEDALS[r.news.medals.at(-1)].name
      h.pay(r.news.medalPay, job.course.name + ' ' + top.toLowerCase() + ' medal', 'races')
      // The results say it too; with the police about there are none.
      if (h.chase.heat > 0) h.cards.honour(top + ' medal', job.course.name, r.news.medal > 2 ? 'gold' : '')
    }
    if (h.chase.heat > 0 || job.cup) for (const [title, line] of r.feats ?? []) h.cards.honour(title, line, 'gold')
    if (r.news?.best && (n === 1 || !r.news.first)) h.cue('new-best')
    if (n > 1 && r.known) {
      if (job.place === 1) {
        h.noted('race-won', { difficulty: r.d.id, again: job.terms?.again ?? 0 })
        if (job.terms?.double) book.doubled(day(), h.played)
      } else if (job.place <= 3 && job.place < n) h.noted('race-podium')
    }
    after = { ...r, paid, cup: job.cup ? cupday.result(r) : null, in: RESULTS_IN, tries: 0 }
    if (r.known && !job.cup) last = after
  }

  // ---- the results ------------------------------------------------------------------------------------
  // They come up once the car has rolled out, unless the police are on it: then the small card is all.
  function results(dt) {
    if ((after.in -= dt) > 0) return
    const a = after
    const drop = () => { after = null; if (a.cup) cupday.brief(a.cup) }, wait = (most) => { if (++a.tries > most) drop(); else a.in = 0.25 }
    if (h.job || h.mission || h.chase.heat > 0) return drop()
    // The table of a cup waits for the tow truck, and so does the question whether to race again.
    if (h.bust || h.wreck || h.travelling || h.cutting) return a.cup || a.out ? wait(160) : drop()
    if (!h.$('panel').hidden || h.ask) return wait(40)
    after = null
    // The line under the street name is still telling how it went, and the page says all of that.
    if (!a.out && h.toasts.text.startsWith(a.job.title)) h.say('')
    if (a.out) again(a)
    else if (a.cup) cupday.over({ ...a, close }, a.cup)
    else over(a)
  }
  // Out of the race with nothing said about it: she offers to line them up once more.
  function again(a) {
    const { asked } = a.job, terms = termsOf(asked)
    if (shut(asked, raceMode(asked.mode))) return
    h.prompts.ask({
      id: 'race-again', who: STARTER, text: asked.mode === 'attack' ? 'No time on ' + a.job.course.name + ' like that. Shall I set the clock again?' : a.job.course.name + ' went on without you. Shall I line them up again?', seconds: 10,
      options: [{ label: 'Race again', note: asked.mode === 'attack' ? '' : money(asked.mode === 'wager' ? terms.back - terms.stake : racePay(terms, 1, { field: rivalsOf(asked) + 1 }).total) + ' to win', side: 'hustle', fn: () => { retry(a) } }, { label: 'Not now', fn() {} }],
    })
  }
  // From the menu, in the middle of a race: back to the start line. For the book that race was given up, and a stake or
  // a round of a cup cannot be had again.
  const restarts = () => !!run?.known && !!run.job.asked && !run.job.cup && !run.job.terms?.stake && !shut(run.job.asked, run.mode)
  function restart() {
    const { job } = run
    h.end(false, 'Started again')
    h.$('result').hidden = true
    retry({ job, town: job.asked.town })
  }
  function over(a) {
    const { job, news, order } = a, n = job.racers.length + 1, course = job.course, cut = a.elim && job.step < job.stops.length
    const left = el('div'), right = el('div'), two = el('div', 'rc-two')
    if (n > 1) left.append(el('h3', 'rw-sec', cut ? 'Who lasted' : 'How they came home'), view.standings(order))
    const lines = [...(job.sums ?? [])]
    if (news?.medalPay) lines.push([listed(news.medals.map((m) => MEDALS[m].name)) + (news.medals.length > 1 ? ' medals' : ' medal'), news.medalPay])
    const extra = (job.rows ?? []).filter(([label]) => !/ medal$|best$|^All results$/.test(label))
    if (n === 1 && news?.times) right.append(el('h3', 'rw-sec', 'Medals'), view.medals(news.times, news.held, job.line.len), el('h3', 'rw-sec', 'The wall here'), view.wallList(a.id, a.ideal, a.town, book.course(a.id)?.best?.time ?? null, 6))
    ;(n > 1 ? left : right).append(el('h3', 'rw-sec', 'What it paid'), lines.length ? view.sums(lines, a.paid + (news?.medalPay ?? 0)) : el('p', 'rw-none', 'Nothing but the time.'))
    for (const [label, x] of extra) { const d = el('div', 'rc-more'); d.append(el('span', '', label), el('b', '', x)); left.append(d) }
    if (news || a.splits.length) {
      const box = n > 1 ? right : left
      box.append(el('h3', 'rw-sec', 'The clock'))
      if (news) box.append(clockOf(a, news, cut))
      if (a.splits.length) box.append(view.splits(a.splits, a.ref, { sectors: a.ref?.sectors, home: !cut }))
    }
    // The next start is one key away: a car that came home hurt is patched up here.
    if (car.damage >= HURT) {
      const b = button('', () => { cupday.fix(); over(a) }, 'rc-pick rc-chip hurt')
      b.dataset.key = 'F'
      b.disabled = !cupday.fixable()
      b.append(...hurt())
      right.append(b)
    }
    two.append(left, right)
    // The first win on one difficulty opens the next.
    const wins = book.wins(a.id), opened = job.place === 1 && job.asked && DIFFICULTIES.find((d) => isOpen(d.id, wins) && !isOpen(d.id, job.asked.wins))
    const list = listOf(a.town), i = list.findIndex((c) => c.id === a.id), next = i >= 0 && !job.ministers ? list[(i + 1) % list.length] : null
    const own = list[i] ?? course // the course by itself: against the ministers it runs under their name and for their purse
    for (const [title, line] of a.feats ?? []) { const d = el('div', 'rc-more open'); d.append(el('span', '', title), el('b', '', line)); left.append(d) }
    if (opened) { const d = el('div', 'rc-more open'); d.append(el('span', '', opened.name + ' is open here now'), el('b', '', money(racePay(termsOf({ route: own, town: a.town, mode: 'race', heat: book.pick.heat, difficulty: opened.id }), 1, { field: fieldSize(a.town) + 1 }).total) + ' to win')); left.append(d) }
    const once = button('Race again', () => retry(a), 'rw-main'), foot = el('div', 'rc-foot')
    once.dataset.key = 'R'
    if (next) { const b = button('Next: ' + next.name, () => open(next, { city: a.town })); b.dataset.key = 'N'; foot.append(b) }
    if (opened) { const b = button('Try ' + opened.name, () => open(own, { city: a.town, difficulty: opened.id })); b.dataset.key = 'E'; foot.append(b) }
    foot.append(button('Close', close), once)
    const title = n === 1 ? 'Over the line' : job.place === 1 ? 'You won' : cut ? job.head : nth(job.place) + ' of ' + n
    panel(title, [el('p', 'rc-sub', [course.name, n > 1 && a.d.name, a.mode.id !== 'race' && a.mode.name, job.sprint?.heat && 'with heat', carOf(a.vehicle)].filter(Boolean).join('  ·  ')), two, foot])
    h.board = 'results'
  }
  // The time, what it was against the best, and how far the next medal is.
  function clockOf(a, news, cut) {
    const box = el('div', 'rc-clock'), small = (text) => box.append(el('small', '', text))
    box.append(el('strong', '', raceTime(news.run.time)))
    if (cut) { small((a.splits.length ? 'To gate ' + news.run.gates : 'Before gate 1') + '. An eliminator has no medals.'); return box }
    const like = news.against && news.against !== a.mode.id && a.mode.id !== 'race' ? 'your best race here' : 'your best'
    box.append(el('span', lead(news.delta), news.first ? (a.ref ? 'Your first ' + a.mode.name.toLowerCase() + ' here' : 'Your first time here') : split(news.delta) + ' on ' + like + (news.best ? '. That is the new one' : '')))
    if (!news.best && news.modeBest && a.mode.id !== 'race') small('Your best ' + a.mode.name.toLowerCase() + ' here')
    if (news.next?.left > 0) small(`${MEDALS[news.next.medal].name} is ${news.next.left.toFixed(1)} s away, at ${raceTime(news.next.time)}`)
    if (news.rank && news.rank !== news.was) small(news.was ? `Up from ${nth(news.was)} to ${nth(news.rank)} on the wall` : nth(news.rank) + ' on the wall here')
    if (news.sectors) small(plural(news.sectors, 'stretch', 'stretches') + ' quicker than ever before')
    return box
  }
  // Back to the street at the end of the results: the car rolls on, but not at the speed it crossed the line with.
  function close() {
    if (car.speed > ROLL) { const k = ROLL / car.speed; car.vx *= k; car.vz *= k; car.speed = ROLL }
    h.closePanel()
  }
  // The same again: against the same crews when they won, and at what the course pays now.
  function retry(a) {
    const was = a.job.asked
    if (!was) return open(a.job.course, { city: a.town, ministers: !!a.job.ministers })
    const now = { ...was, wins: book.wins(was.route.id) }
    const why = shut(now, raceMode(now.mode))
    if (why && now.ministers) { h.closePanel(); return h.say(why, 5) }
    if (why) return open(was.route, { city: was.town })
    if (now.mode === 'wager') now.stake = min(now.stake, stakes(h.wallet.cash).at(-1))
    return launch(now)
  }

  function heard(name, detail = {}) {
    if (!run || !h.job || run.job !== h.job) return
    if (name === 'close-pass' || name === 'thread') {
      run.closeCalls.count++
      if (name === 'thread') run.closeCalls.threads++
      run.closeCalls.maxStreak = max(run.closeCalls.maxStreak, detail?.streak ?? 1)
    }
  }

  return {
    book, open, launch, board, tonight, began, gate, line, ended, frame, heard,
    jobs: () => [{ tab: 'races', first: true, title: 'Race of the day and cups', rows: [tonightRow(), cupday.row(), recordsRow()] }],
    save: cupday.save, cups, cupday,
    offers, papers, records,
    menu: ({ go }) => (restarts() ? [{ group: 'go', first: true, rows: [go(book.streak > 1 && run.job.time > 0 ? `Start again (ends ${book.streak} wins in a row)` : 'Start the race again', '', () => { h.closePanel(); restart() })] }] : []),
    get run() { return run },
    get road() { return marks },
    ghosts,
    // The ghost on the small map and the big one, and the start line that is near.
    marks: () => (run?.ghost && shade ? [{ x: run.ghost.x ?? car.x, z: run.ghost.z ?? car.z, colour: '#dff4ff', r: 3.4 }] : !h.job && starts.near ? [{ x: starts.near.x, z: starts.near.z, colour: '#ffffff', r: 4, map: false }] : []),
    map,
    dispose() { live.remove(); lay(); marks.dispose() },
  }
}
