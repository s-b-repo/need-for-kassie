// The tasks of the day, the wall of honours and the logbook in the open city (rules: goals.js and honours.js): what is
// counted for them, the Goals panel, the line under the street name and the word when something is done.
//
//   part.goals        the rules (goals.js)     part.player()    him as honours.js wants him
//   part.open(tab)    the panel: 'today', 'honours' or 'logbook'
//   part.go(where)    a button that takes him to where a thing is done (GO)
//
// Everything counts through deeds.js. Most names in it are made by the features themselves; the ones only the goals
// ask for are made here, out of what the world already says: who won what (ended), what was driven where (km), and
// what the hustle meter adds up.
import { createGoals, STREAKS, rateOf } from './goals.js'
import { TIERS, METALS, TIER_PAY, MILESTONES, wall, due, summed, logbook, closest, number } from './honours.js'
import { sprints } from './sprints.js'
import { CUPS } from './cups.js'
import { STRIP } from './drag.js'
import { LADDER as RANKS } from './taxi.js'
import { RANKS as HEROES } from './crimes.js'
import { RANKS as CLIPS } from './impulse.js'
import { levels } from './reputation.js'
import { medalTimes } from './racebook.js'
import { raceTime } from './raceview.js'
import { paths as CREWS } from './crime.js'
import { BLUE } from './blueside.js'

const { floor, min, max, round, hypot, abs } = Math
// Parts of the province a task names: the middle, and the metres round it that still count.
export const AREAS = [['soweto', -26.255, 27.88, 8500], ['pretoria', -25.747, 28.2, 12000], ['east', -26.2, 28.29, 9500], ['sandton', -26.107, 28.057, 5500]]
export const LONG = { 'clean-4km': 4, 'smooth-6km': 6 } // kilometres without a fault
const DIRTY = ['crash', 'red-light', 'camera-flash', 'knocked', 'offence', 'busted', 'stars']
const TIDY = 0.04 // of the car: a rub, not a dent
const BIG = 2000 // hustle points at once
const EVERY = 2, REFLECT = 12 // seconds between two looks at the numbers, and at what they are worth
export const BORED = 90, HINTS = 300, SETTLED = 900 // seconds of nothing before he hears what is closest; between two of those; and none before he has driven this long

// The player as honours.js and goals.js read him, out of the modules that keep the numbers. routes: the freeway races.
export function playerOf(h, routes = []) {
  const part = (id) => h.features.get(id), life = h.hustle.lifetime, t = life.totals, n = (name) => h.deeds.count(name)
  const book = part('races')?.book, cups = part('races')?.cups, ladder = part('ladder')?.ladder, drags = part('drags')?.drags, taxi = part('taxi')?.taxi, kss = part('kss')?.side?.summary(), legacy = part('legacy')?.rules
  const known = new Set([...sprints, ...routes].map((c) => c.id)), list = (book?.list() ?? []).filter((c) => known.has(c.id)), totals = book?.totals() ?? { runs: 0, wins: 0, podiums: 0, longest: 0 }
  const zones = h.zones.list, will = h.will.state, free = h.free.state, hero = h.crimes.state, biz = h.empire.snapshot(), boards = h.boards.state
  const crew = (id) => ({ jobs: h.crime.jobs(id), rank: h.crime.rank(id), next: h.crime.next(id) }), plates = crew('syndicate'), ledger = crew('inkabi')
  const step = (name, have, of) => (of > have ? { name, have, of } : null)
  const crewNext = (id, c) => (c.next ? { crew: CREWS[id].crew, ...step(c.next.title, c.jobs, c.jobs + c.next.need) } : null)
  const unwon = [...sprints, ...routes].find((c) => !list.some((x) => x.id === c.id && x.wins)), dull = list.filter((c) => c.wins && c.medal < 3 && c.ideal).sort((a, b) => b.medal - a.medal)[0]
  return {
    minutes: h.played / 60, online: !!h.online?.active, taxi: h.build.vehicle === 0, loads: h.build.vehicle === 0, blue: !!kss?.joined, kssClosed: false,
    level: h.fame.level, points: h.licence.points, peak: h.hustle.stats.peakStars, bestHustle: life.best, honours: life.honours,
    runs: totals.runs, wins: totals.wins, podiums: totals.podiums, longest: totals.longest, courses: known.size, coursesWon: list.filter((c) => c.wins).length, golds: list.filter((c) => c.medal >= 3).length,
    trophies: CUPS.reduce((k, c) => k + (cups?.trophies(c.id) ?? []).filter((x) => x && x.place <= 3).length, 0), trophiesOf: CUPS.length * 3,
    ladder: ladder?.rank ?? 17, climbed: 17 - (ladder?.rank ?? 17), wall: !!ladder?.wall, duels: n('street-duel-won'), dragRobots: n('drag-robot-won'), strip: drags?.rung ?? 0, stripOf: STRIP.length,
    taxiPeople: taxi?.carried ?? 0, taxiTrips: taxi?.trips ?? 0, taxiClean: taxi?.clean ?? 0, taxiStep: taxi?.step ?? 0, taxiSteps: RANKS.length - 1,
    plates: plates.jobs, ledger: ledger.jobs, platesRank: plates.rank, ledgerRank: ledger.rank, crewJobs: plates.jobs + ledger.jobs, networks: n('job-network'),
    kssJobs: kss?.jobs ?? 0, kssRank: kss?.rank ?? 0, kssRanks: BLUE.ranks.length - 1,
    crimes: hero.stopped, helped: hero.helped, hero: hero.rank, heroRanks: HEROES.length - 1,
    boards: boards.found, boardsOf: boards.total, boardsLeft: boards.total - boards.found, stars: zones.reduce((k, z) => k + z.stars, 0), strips: zones.length, threeStars: t.threeStarZones,
    takedowns: h.takedowns.state.total, escapes: n('escaped'), gifts: t.gifts, bribes: t.bribes, threads: t.threads, drift: t.driftMetres, air: t.airSeconds, oncoming: t.oncomingMetres, crashes: t.crashes, potholes: t.potholes, cameras: t.cameras, convoys: t.convoy, sauces: t.sauces,
    followers: free.followers, fame: free.rank, fames: CLIPS.length - 1, will: will.level, willDone: will.progress.list.reduce((k, x) => k + x.done, 0), willOf: will.progress.list.reduce((k, x) => k + x.of, 0),
    fronts: biz.ownedCount, achievements: biz.achievements.filter((a) => a.unlocked).length, achievementsOf: biz.achievements.length, zakes: h.visions?.done.length ?? 0, zakesOf: h.visions ? 5 : 0,
    chapters: legacy?.won ?? 0, km: n('km'),
    heard: n('court-heard'), broken: n('raid-broken'), ghosts: n('ghost-escape'), sauceRuns: n('sauce-run-done'), checkIns: n('check-in'), service: h.features.get('court')?.court.service?.left ?? 0, fleet: h.features.get('fleet')?.fleet?.taxis?.filter((t) => t.driver).length ?? 0, keepers: n('keeper-level'),
    next: {
      taxi: taxi?.next && step(taxi.next.name, taxi.carried, taxi.next.at), ladder: ladder?.above ? { name: ladder.above.first, rank: ladder.rank - 1, wall: !!ladder.wall } : null,
      name: h.fame.next && step(h.fame.next.title, h.fame.score - levels[h.fame.level].score, h.fame.next.need + h.fame.score - levels[h.fame.level].score), plates: crewNext('syndicate', plates), ledger: crewNext('inkabi', ledger),
      kss: kss?.next ? step(kss.next.title, kss.jobs, kss.jobs + kss.next.need) : null, hero: hero.next && step(HEROES[hero.rank + 1][1], hero.stopped, hero.next), clips: free.next && step('“' + CLIPS[free.rank + 1][1] + '”', free.followers, free.next),
      course: unwon?.name ?? null, gold: dull ? { name: dull.name, time: raceTime(medalTimes(dull.ideal, dull.town)[2]) } : null, drag: STRIP[drags?.rung ?? 0]?.first,
    },
  }
}

export function createGoalsLife(h) {
  if (h.mission) return null
  const { el, button, tags, money, deeds, car } = h
  let routes = [], tab = 'today'
  h.freewayRoutes?.().then((r) => { routes = r ?? [] }).catch(() => {})
  const goals = createGoals(h.storage, { day: () => h.day, played: () => h.played, random: h.random })
  const player = () => ({ ...playerOf(h, routes), tasks: goals.done, bestStreak: goals.best })

  // ---- what is counted --------------------------------------------------------------------------------------
  const spots = AREAS.map(([id, lat, lon, r]) => { const [x, z] = h.proj.world(lat, lon); return { id: 'km-' + id, x, z, r } })
  const free = { 'clean-4km': 0, 'smooth-6km': 0 } // kilometres since the last fault
  const seen = () => { const t = h.hustle.lifetime.totals; return { drift: t.driftMetres, air: t.airSeconds, helped: h.crimes.state.helped } }
  let was = seen(), record = -1, before = null, look = 0, slow = 0, reflect = 6
  function drove(km) {
    for (const s of spots) if (hypot(car.x - s.x, car.z - s.z) < s.r) deeds.add(s.id, km)
    if (h.night > 0.6) deeds.add('km-night', km)
    if (h.online?.active) deeds.add('km-online', km)
    deeds.add('km-car-' + h.build.vehicle, km)
    for (const id in LONG) if ((free[id] += km) >= LONG[id]) { free[id] = 0; deeds.add(id) }
  }
  function heard(name, d) {
    if (name === 'escaped' && d?.peak >= 3) deeds.add('escaped-hot')
    else if (name === 'zone' && d?.stars >= 2) deeds.add('zone-two')
    else if (name === 'crime-stopped' && !d?.down) deeds.add('crime-hooted')
    else if (name === 'hustle-bank' && d?.total >= BIG) deeds.add('hustle-big')
    else if (name === 'new-best') record = h.now
    if (DIRTY.includes(name)) free['clean-4km'] = 0
    if (name === 'pothole') free['smooth-6km'] = 0
  }
  function began() { const t = h.features.get('taxi')?.taxi; before = { damage: car.damage, carried: t?.carried ?? 0, trips: t?.trips ?? 0, clean: t?.clean ?? 0 } }
  function ended({ job, won }) {
    const from = before
    before = null
    if (!won || !from) return
    const tidy = car.damage - from.damage < TIDY
    if (job.racers) {
      const field = job.racers.length + 1
      if (record === h.now) deeds.add('race-record')
      if (job.id === 'freeway') deeds.add('race-freeway')
      if (job.cup) deeds.add('cup-round')
      if (field < 2) return
      if (job.place <= 3 && job.place < field) deeds.add('race-top')
      if (job.place !== 1) return
      deeds.add('race-first')
      if (tidy) deeds.add('race-first-tidy')
      if (job.sprint?.heat) deeds.add('race-first-hot')
      return
    }
    if (job.race || job.kind === 'dash') return
    deeds.add('job-done')
    if (job.path) deeds.add('job-crew')
    if (job.network) deeds.add('job-network')
    if (job.load) deeds.add('job-load')
    if (job.heat && !job.police) deeds.add('job-hot')
    if (job.police && job.from === 'duty' && tidy) deeds.add('kss-tidy')
    if (job.from !== 'taxi') return
    const t = h.features.get('taxi').taxi
    if (t.carried > from.carried) deeds.add('taxi-people', t.carried - from.carried)
    if (t.trips > from.trips) deeds.add('taxi-trip')
    if (t.clean > from.clean) deeds.add('taxi-clean')
    if (job.id === 'taxi-charter') deeds.add('taxi-charter')
  }
  // The longest of everything, in one go. slide and up: the drift and the jump he is in.
  let slide = 0, rest = 0, up = 0, high = -Infinity
  function feats(dt) {
    if (car.speed > 11 && abs(car.slip ?? 0) > 0.26 && !car.air) { slide += car.speed * dt; rest = 0 } else if (slide && (rest += dt) > 0.4) { if (slide > 15) deeds.top('drift', round(slide)); slide = 0 }
    if (car.air) { up += dt; high = max(high, car.y) } else if (up) { if (up > 0.5) { deeds.top('air', round(up * 10) / 10); deeds.top('drop', round((high - car.y) * 10) / 10) } up = 0; high = -Infinity }
  }

  // ---- when something is done -------------------------------------------------------------------------------
  const stop = deeds.on((name, n) => {
    if (name === 'km') drove(n)
    const news = goals.note(name, n)
    for (const d of news) {
      deeds.add('goal-done')
      h.pay(d.pay + d.all, d.task.title + (d.all ? '  ·  all three today' : ''), 'street')
      h.noted('goal', { week: d.week })
      h.cards.honour(d.task.title, (d.week ? 'The week’s task' : d.all ? 'All three today' : 'Task done') + '  ·  +' + money(d.pay + d.all), 'mint', 3)
      h.playToneFX(d.week || d.all ? 'streak' : 'chime')
      const step = STREAKS.find((s) => s.at === d.streak)
      if (step) h.say(d.streak + ' days in a row. Every task pays ×' + step.rate + ' now', 6, { level: 'story' })
    }
  })
  // What the numbers have reached since the last look. A save with years in it reaches many at once: one sum, one line.
  function reward() {
    const list = due(player(), goals.paid)
    if (!list.length) return
    goals.pay(list.map((d) => d.id))
    const one = summed(list)
    h.pay(one.pay, list.length === 1 ? one.title + ', ' + one.sub.split('  ·  ')[0].toLowerCase() : one.title, 'other')
    h.cards.honour(one.title, [one.sub, '+' + money(one.pay)].filter(Boolean).join('  ·  '), 'gold', list.length > 1 ? 5 : 3.4)
    if (list.length > 3) h.say('For everything you did before anybody was counting: ' + money(one.pay) + '. The wall is in Goals: J, then H', 8, { level: 'story' })
  }
  const calm = () => !h.job && !h.travelling && !h.bust && h.chase.heat <= 0 && !h.cutting
  function check() {
    const now = seen()
    if (now.drift > was.drift) deeds.add('drift-metres', now.drift - was.drift)
    if (now.air > was.air) deeds.add('air-seconds', now.air - was.air)
    if (now.helped > was.helped) deeds.add('crime-helped', now.helped - was.helped)
    was = now
    nudge()
    if (!calm()) return
    const drawn = goals.refresh(player), first = !deeds.count('goal-list')
    if (drawn.day || drawn.week) deeds.add('goal-list')
    if (drawn.day && !first) h.say('Three new tasks for ' + h.calendar.label.split(',')[0] + '  ·  J, then H' + (goals.rate > 1 ? '  ·  they pay ×' + goals.rate : ''), 5, { key: 'goals' })
    if ((reflect -= EVERY) <= 0) { reflect = REFLECT; reward() }
  }

  // Nothing going on for a while: one of the things that are closest, another every time.
  let bored = 0, hint = -Infinity
  const told = []
  function nudge() {
    // A beggar at the window or a dare on the phone stops the count; only something to do starts it again.
    const quiet = h.quiet()
    bored = h.job || h.gps || h.chase.heat > 0 ? 0 : quiet ? bored + EVERY : bored
    if (!quiet || !goals.hints || bored < BORED || h.now - hint < HINTS || h.played < SETTLED || h.features.get('lessons')?.tutor?.now) return
    const three = closest(player(), 6), x = three.find((y) => !told.includes(y.id)) ?? three[0]
    if (!x) return
    hint = h.now
    bored = 0
    told.push(x.id)
    if (told.length > 5) told.shift()
    h.say(x.text + '  ·  ' + x.where, 7, { key: 'closest' })
  }

  // ---- the line on the screen -------------------------------------------------------------------------------
  const line = el('div'), what = el('span'), count = el('b'), bar = el('i')
  line.id = 'rw-task'
  line.hidden = true
  line.append(what, count, bar)
  h.root.append(line)
  const unit = (t) => (t.unit ? ' ' + t.unit : '')
  const tell = (v, t) => (t.unit === 'km' && v < t.of ? (floor(v * 10) / 10).toFixed(1) : number(v))
  // How far along: what has been counted, or the clean kilometres he is in the middle of.
  const far = (t) => { const long = LONG[t.event]; return long && !t.done ? { have: free[t.event], of: long, unit: 'km' } : t }
  const often = (t) => { const f = far(t); return f.of > 1 ? tell(f.have, f) + ' of ' + number(f.of) + unit(f) : t.done ? 'Done' : 'Not yet' }
  function draw() {
    const t = goals.pinned, on = !!t && calm() && !h.paused && !h.zones.state.active && !h.free.active && !h.will.active && h.hud.goal.hidden
    h.setHidden('taskHidden', line, !on)
    if (!on) return
    const f = far(t)
    h.setText('taskWhat', what, t.text)
    h.setText('taskCount', count, f.of > 1 ? tell(f.have, f) + ' / ' + number(f.of) + unit(f) : '')
    h.setScaleX('taskBar', bar, f.have / f.of)
  }

  // ---- the panel --------------------------------------------------------------------------------------------
  // Where a thing is done. A page of the job board is opened by its own key, as a player would.
  const press = (key) => { h.jobBoard(null, 'all'); const b = [...h.$('panel').querySelectorAll('button')].find((x) => x.dataset.key === key); if (b && !b.disabled) b.click() }
  const down = (code) => { h.closePanel(); h.root.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })) }
  const GO = {
    taxi: ['Taxi', () => h.jobBoard(null, 'taxi')], races: ['Races', () => h.jobBoard(null, 'races')], freeway: ['Freeway races', () => press('N')], strips: ['Strips', () => press('D')], jobs: ['Job board', () => h.jobBoard(null, 'work')],
    crews: ['Crews', () => h.jobBoard(null, 'street')], networks: ['Networks', () => press('U')], loads: ['Loads', () => press('T')], ladder: ['Street Ladder', () => press('L')], drags: ['Drag nights', () => press('G')], kss: ['KSS', () => h.jobBoard(null, 'kss')],
    map: ['Map', () => h.bigMap()], will: ['Free will', () => down('F8')], empire: ['Crime empire', () => down('F4')], today: ['Today', () => open('today')], keys: ['Keys', () => h.features.get('papers')?.open('Keys')],
  }
  function go(where) { GO[where]?.[1]() }
  const goButton = (where) => { if (!GO[where] || h.job) return null; const b = button(GO[where][0], () => go(where), 'go-small'); b.setAttribute('aria-label', 'Open ' + GO[where][0]); return b }
  const meter = (share) => { const m = el('div', 'go-bar'), i = el('i'); i.style.width = round(min(1, share) * 100) + '%'; m.append(i); return m }

  function taskCard(t, week = false) {
    const box = el('div', 'go-task' + (t.done ? ' done' : '') + (t.pinned ? ' pinned' : '')), f = far(t), row = el('div', 'go-row')
    const again = () => open('today')
    box.append(el('strong', '', t.title), el('b', 'pay', t.done ? 'Paid' : money(t.pay)), el('p', '', t.text), el('small', '', t.where))
    row.append(meter(t.done ? 1 : f.have / f.of), el('span', 'go-count', often(t)))
    box.append(row)
    if (!t.done) {
      const acts = el('div', 'go-acts'), pin = button(t.pinned ? 'On your screen' : 'Show on screen', () => { goals.pin(t.id); again() }, 'go-small')
      pin.setAttribute('aria-pressed', String(!!t.pinned))
      acts.append(pin)
      const g = goButton(t.go)
      if (g) acts.append(g)
      if (!week && goals.canSwap) acts.append(button('Swap', () => { if (goals.swap(t.id, player())) again() }, 'go-small'))
      box.append(acts)
    }
    return box
  }
  function todayPage(s) {
    const out = [], cards = el('div', 'go-tasks'), week = goals.week, next = goals.next, n = goals.streak
    cards.append(...goals.today.map((t) => taskCard(t)))
    const chips = el('div', 'rw-status')
    chips.append(h.chip('Days in a row', String(n) + (goals.best > n ? '  ·  best ' + goals.best : '')), h.chip('Tasks pay', '×' + rateOf(n)), h.chip(next ? 'At ' + next.at + ' days' : 'That is the most', next ? '×' + next.rate : '×2'), h.chip('Free day this week', goals.spare ? 'Still there' : 'Used'))
    out.push(chips, cards)
    if (week) { const box = el('div', 'go-tasks one'); box.append(taskCard(week, true)); out.push(el('h3', 'rw-sec', 'This week' + (week.done ? '' : '  ·  ' + week.left + (week.left === 1 ? ' day left' : ' days left'))), box) }
    const three = closest(s)
    if (three.length) {
      out.push(el('h3', 'rw-sec', 'What is closest'))
      const list = el('div', 'go-next')
      for (const x of three) {
        const r = el('div', 'go-line'), b = goButton(x.go)
        r.append(el('span', '', x.text), el('small', '', x.where), ...(b ? [b] : []))
        if (x.of > 1) r.append(meter(x.share))
        list.append(r)
      }
      out.push(list)
    }
    out.push(el('p', '', 'Three tasks a day of the game, and a new list after some driving. One done keeps the row of days; one missed day a week is forgiven, and days you do not play never count. All three pay ' + money(2500) + ' more.'))
    return out
  }
  function honoursPage(s) {
    const w = wall(s), out = [], chips = el('div', 'rw-status')
    chips.append(h.chip('On the wall', w.won + ' of ' + w.of), ...[3, 2, 1].map((k) => h.chip(METALS[k], String(w.tiers.filter((t) => t.tier >= k).length) + ' of ' + w.tiers.length)), h.chip('Pays, once each', TIER_PAY.slice(1).map((p) => money(p)).join('  ·  ')))
    out.push(chips)
    for (const group of [...new Set(TIERS.map((t) => t.group))]) {
      const box = el('div', 'go-wall')
      for (const t of w.tiers.filter((x) => x.group === group)) {
        const c = el('div', 'go-honour m' + t.tier), dots = el('span', 'go-dots')
        for (let k = 1; k <= 3; k++) dots.append(el('i', t.tier >= k ? 'm' + k : ''))
        dots.setAttribute('role', 'img')
        dots.setAttribute('aria-label', t.tier ? METALS[t.tier] : 'Not yet')
        const goal = t.next === null ? number(t.have) + unit(t) + '. Nothing left to win here' : t.level ? 'Level ' + number(t.have) + ', ' + METALS[t.tier + 1].toLowerCase() + ' at ' + t.next : number(t.have) + ' of ' + number(t.next) + ' for ' + METALS[t.tier + 1].toLowerCase()
        c.append(el('strong', '', t.title), dots, el('p', '', t.text.replace(/^./, (x) => x.toUpperCase())), el('span', 'go-count', goal), meter(t.next === null ? 1 : t.have / t.next), el('small', '', t.where))
        box.append(c)
      }
      out.push(el('h3', 'rw-sec', group), box)
    }
    const box = el('div', 'go-wall')
    for (const x of w.street) {
      const c = el('div', 'go-honour street' + (x.won ? ' m3' : ''))
      c.append(el('strong', '', x.title), el('span', 'go-dots', x.won ? '★' : '☆'), el('p', '', x.text), el('span', 'go-count', x.won ? 'Yours' : x.of > 1 ? number(x.have) + ' of ' + number(x.of) : 'In one time out'), meter(x.have / x.of), el('small', '', x.hint))
      box.append(c)
    }
    out.push(el('h3', 'rw-sec', 'The nineteen of the street  ·  ' + w.street.filter((x) => x.won).length + ' yours'), box)
    return out
  }
  function logPage(s) {
    const log = logbook(s), out = [], top = el('div', 'go-total'), life = h.hustle.lifetime, quick = h.features.get('drags')?.drags.quickest, streak = h.features.get('races')?.book?.totals().longest ?? 0
    const whole = log.share >= 1 ? 100 : min(99.9, floor(log.share * 1000) / 10)
    top.append(el('strong', '', whole + '%'), el('span', '', log.next ? round(log.next.at * 100) + '% pays ' + money(log.next.pay) : 'Everything. There is no more to do, and here you still are'), meter(log.share))
    for (const m of MILESTONES) { const k = el('i', 'go-mark' + (log.share >= m.at - 1e-9 ? ' on' : '')); k.style.left = m.at * 100 + '%'; top.append(k) }
    out.push(top)
    const parts = el('div', 'go-parts')
    for (const p of log.parts.slice().sort((a, b) => b.share - a.share)) { const r = el('div', p.share >= 1 ? 'full' : ''); r.append(el('span', '', p.name), el('b', '', number(p.have) + ' of ' + number(p.of)), meter(p.share)); parts.append(r) }
    out.push(el('h3', 'rw-sec', 'What it is made of'), parts)
    const cars = h.FLEET.map((f, v) => [f?.name, deeds.count('km-car-' + v)]).filter(([, km]) => km >= 1).sort((a, b) => b[1] - a[1]), best = (name, u) => (deeds.best(name) ? number(deeds.best(name)) + ' ' + u : '—'), tenths = (name, u) => (deeds.best(name) ? deeds.best(name).toFixed(1) + ' ' + u : '—')
    const facts = [
      ['The road', [['Driven', number(s.km) + ' km'], ['At night', number(deeds.count('km-night')) + ' km'], ['Favourite car', cars[0] ? cars[0][0] + ', ' + number(cars[0][1]) + ' km' : '—'], ['Top speed', best('speed', 'km/h')], ['Potholes', number(s.potholes)], ['Crashes', number(s.crashes)]]],
      ['The wheel', [['Best hustle', number(life.best)], ['Longest drift', best('drift', 'm')], ['Longest jump', tenths('air', 's')], ['Deepest drop', tenths('drop', 'm')], ['Gaps threaded', number(s.threads)], ['On the wrong side', number(s.oncoming) + ' m']]],
      ['Racing', [['Won', s.wins + ' of ' + s.runs], ['Most in a row', number(streak)], ['Street duels won', number(s.duels)], ['Robot races won', number(s.dragRobots)], ['Quickest 500 m', quick ? quick.time.toFixed(2) + ' s' : '—'], ['Place on the ladder', String(s.ladder)]]],
      ['The law', [['Escapes', number(s.escapes)], ['Busts', number(deeds.count('busted'))], ['Units taken down', number(s.takedowns)], ['Best bounty', money(h.takedowns.state.best)], ['Camera flashes', number(s.cameras)], ['Cooldrinks accepted', number(s.bribes)]]],
      ['People', [['Carried in the taxi', number(s.taxiPeople)], ['Gifts at robots', number(s.gifts)], ['Crimes stopped', number(s.crimes)], ['Helped after', number(s.helped)], ['Followers', number(s.followers)], ['Tasks done', number(goals.done)]]],
    ]
    const two = el('div', 'go-facts')
    for (const [title, rows] of facts) { const g = el('div'); g.append(el('h3', '', title)); for (const [k, v] of rows) { const r = el('p'); r.append(el('span', '', k), el('b', '', v)); g.append(r) } two.append(g) }
    out.push(el('h3', 'rw-sec', 'In numbers'), two, el('p', '', 'Every part weighs the same. What cannot be reached any more is not counted. Escapes, duels and kilometres are counted from the day the logbook was opened.'))
    return out
  }
  const PAGES = [['today', 'Today', todayPage], ['honours', 'Honours', honoursPage], ['logbook', 'Logbook', logPage]]
  function open(which = tab) {
    tab = PAGES.some(([id]) => id === which) ? which : 'today'
    if (!h.job) { goals.refresh(player); reward() }
    deeds.add('goals-open')
    const s = player(), bar = el('div', 'rw-tabs')
    for (const [id, name] of PAGES) {
      const b = button(name, () => { open(id); h.$('panel').querySelector('.rw-tab.active')?.focus({ preventScroll: true }) }, id === tab ? 'rw-tab active' : 'rw-tab')
      b.setAttribute('aria-pressed', String(id === tab))
      bar.append(b)
    }
    h.panel('Goals', [bar, ...PAGES.find(([id]) => id === tab)[2](s), button('Back', h.closePanel, 'rw-main')])
    h.$('panel').dataset.menu = 'goals'
  }
  const left = () => goals.today.filter((t) => !t.done).length

  return {
    goals, player, open, go,
    get left() { return left() },
    heard, began, ended,
    frame(dt) {
      feats(dt)
      if ((look -= dt) > 0) return
      look = EVERY / 8
      draw()
      if ((slow -= look) <= 0) { slow = EVERY; check() }
    },
    landed() { slide = up = 0; high = -Infinity },
    menu: ({ go: row, setting }) => [
      { group: 'go', first: true, rows: [row('Goals' + (left() ? ': ' + left() + ' for today' : ': all done today'), 'J H', () => open('today'))] },
      { group: 'Services', rows: [setting('Say what is closest', goals.hints ? 'when it is quiet' : 'off', () => { goals.hints = !goals.hints })] },
    ],
    jobs({ tab: at }) {
      const t = goals.pinned, b = button('', () => open('today'), 'rw-wide')
      b.dataset.key = 'H'
      b.append(el('strong', '', 'H  Goals'), el('small', '', left() ? goals.today.filter((x) => !x.done).map((x) => x.text).join('  ·  ') : 'All three done today. The wall of honours and the logbook are in here too.'), tags([t && ['pay', t.title + ' pays ' + money(t.pay)], goals.streak > 1 ? ['', goals.streak + ' days in a row'] : null]))
      return [{ tab: at, title: 'Today', rows: [b], first: at === 'all', at: -1 }]
    },
    save: goals.save,
    dispose() { stop(); goals.save(); line.remove() },
  }
}
