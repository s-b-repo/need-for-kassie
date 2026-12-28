// The people of the Street Ladder on the road (ladder.js has them, duels.js the rules of a duel). Each cruises round
// home, a name on the Tab map; near the player one becomes a real car (actors.js), and now and then one comes by
// wherever he is. Hoot at them, or wait until they hoot: the card says where to and what for, and once both are level
// it goes. In a duel the rival drives as in a race (racefield.js). Glue for world.js (features.js).
//
//   const racers = features.get('streetracers')
//     racers.hoot()       he hooted: true when one of them heard it
//     racers.duel         a duel is on, levelling up or running
//     racers.where(id)    { x, z } where one of them is about, or null while they stay at home
//     racers.find(id)     the sat-nav takes him there
//     racers.lend(n)      the car of one who is near, for a race from robot to robot (dragstrip.js); giveBack(n) after it
import { PEOPLE, person, nameOf } from './ladder.js'
import { createDuel, stakeFor, formPace, whoComes, GATE, LEVEL, LEAD } from './duels.js'
import { goesOn, cut, streetsOf, nameAt } from './wayahead.js'
import { at as lineAt, join, locate, raceLanes } from './freeway.js'
import { lineUp, FLOW } from './racefield.js'
import { createRaceWrecks } from './racewrecks.js'
import { colourOf } from './rivals.js'
import { TOW } from './slipstream.js'

const { min, max, abs, round, floor, hypot, sqrt, cos, sin, atan2, PI } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const wrap = (a) => a - 2 * PI * round(a / (2 * PI))
const FIRST = 100, EVERY = [240, 420], SOON = 45, RETRY = 14 // seconds of calm driving before somebody turns up
const AGAIN = 12 * 60 // seconds played before the same one does
const GRACE = 25 // seconds nobody turns up after free roam has opened
const HOOT = 60, TALK = 45 // metres at which they hear a hoot, and from which they start one themselves
const ANSWER = 0.9 // seconds until the card comes after his own hoot
const TURNS_REAL = 600, GONE = 460 // metres from the player at which a dot becomes a car, and a car is let go
const CRUISE = 14, STAY = 26 // m/s, and seconds one stays beside him without an answer
const EASE = 0.06 // the share of their pace a rival gives up LEAD metres ahead, and finds when as far behind
const SEEN = 44, NOTICED = 0.25 // m/s from which KSS may take an interest in a duel, and how often it does
const CARD = 'street-duel', TOLD = 'street-racer-told'
const BYE = ['Next time, then', 'I will be around', 'You know where the road is', 'Another day. Drive nicely']
const ERR = { wide: 'runs wide', lockup: 'locks the brakes', spin: 'spins', twitch: 'nearly loses it' }

export function createStreetRacers(h) {
  const { car, city, traffic, money, say } = h, most = h.low ? 1 : 3
  const near = [], met = new Map(), homes = new Map()
  let wait = FIRST, look = 0, deal = null, shown = false
  const life = () => h.features.get('ladder'), ladder = () => life().ladder
  const colour = (p) => p.colour ?? colourOf({ crew: p.crew })
  const pick = (list) => list[floor(h.random() * list.length)]
  // Calm enough for somebody new, and nobody else on the stage.
  const calm = () => h.quiet() && !h.online?.active && !deal

  // ---- where they are about ------------------------------------------------------------------------------
  // The bigger roads round everybody's home, from the map of all Gauteng: they go up and down one of them.
  function settle() {
    for (const p of PEOPLE) {
      const at = h.manifest.places.find((q) => q[0] === (p.at ?? p.from))
      if (at) homes.set(p.id, { x: at[2], z: -at[3], ways: [] })
    }
    for (const [kind, , flat] of h.overview.roads ?? []) {
      if (kind > 2 || flat.length < 8) continue
      for (const home of homes.values()) if (abs(home.x - flat[0]) < 2500 && abs(home.z + flat[1]) < 2500) {
        const cum = [0]
        for (let i = 2; i < flat.length; i += 2) cum.push(cum.at(-1) + hypot(flat[i] - flat[i - 2], flat[i + 1] - flat[i - 1]))
        home.ways.push({ flat, cum, len: cum.at(-1) })
      }
    }
    for (const home of homes.values()) home.ways = home.ways.sort((a, b) => b.len - a.len).slice(0, 4)
  }
  // The Night Toll only comes out when it is dark.
  const out = (p) => p.crew !== 'Night Toll' || h.hour >= 19 || h.hour < 5
  function where(id) {
    const n = near.find((x) => x.id === id)
    if (n) return { x: n.a.car.x, z: n.a.car.z, h: n.a.car.h }
    if (!homes.size) settle()
    const p = person(id), home = homes.get(id)
    if (!home || !out(p)) return null
    const way = home.ways[floor(h.played / 1200 + p.rank) % home.ways.length]
    if (!way) return { x: home.x, z: home.z, h: 0 }
    const run = (h.played * CRUISE + p.rank * 700) % (2 * way.len), back = run > way.len, s = back ? 2 * way.len - run : run
    let i = 1
    while (i < way.cum.length - 1 && way.cum[i] < s) i++
    const f = way.flat, t = (s - way.cum[i - 1]) / (way.cum[i] - way.cum[i - 1] || 1), dx = f[2 * i] - f[2 * i - 2], dz = f[2 * i - 1] - f[2 * i + 1]
    return { x: f[2 * i - 2] + dx * t, z: -f[2 * i - 1] + dz * t, h: atan2(dx, -dz) + (back ? PI : 0) }
  }

  // ---- one of them as a car --------------------------------------------------------------------------------
  // Somebody turns up on his road: from behind, or some way ahead. at: they are cruising there already.
  function bring(id, at = null) {
    const from = at ?? { x: car.x, z: car.z, h: car.h }, on = goesOn(city, from, 1100)
    if (!on || on.metres < 320) return false
    const back = at ? null : goesOn(city, from, 240, { back: true }), behind = !at && back?.metres > 170 && (h.random() < 0.7 || on.metres < 700)
    const legs = back ? [back, on] : [on], line = join(legs), base = back?.metres ?? 0
    const first = at ? 4 : behind ? base - 165 : base + min(on.metres - 40, 330)
    // Where nobody is in the way.
    let s = null, p, road, off
    for (let k = 0; k < 6 && s === null; k++) {
      const t = first + k * 14, c = lineAt(line, t)
      road = city.roadAlong(c.x, c.z, c.h, 12)
      if (!road || !city.has(floor(c.x / h.TILE), floor(-c.z / h.TILE))) continue
      off = raceLanes(road.e, !!(road.e.flags & h.F.oneway))[0]
      p = lineAt(line, t, off)
      let free = hypot(p.x - car.x, p.z - car.z) > 60
      for (let i = 0; i < traffic.n && free; i++) free = abs(traffic.x[i] - p.x) > 9 || abs(traffic.z[i] - p.z) > 9
      if (free) s = t
    }
    if (s === null) return false
    const who = person(id), e = ladder().entry(id), v = behind ? max(CRUISE, car.speed + 5) : CRUISE
    const a = h.actors.add({ id: 'racer:' + id, build: ladder().rival(id).build, x: p.x, z: p.z, h: p.h, y: road.y, speed: v, name: nameOf(who), colour: colour(who), edge: true, onHit: (hit) => shunted(n, hit) })
    a.follow(line, { s, off, pace: 0.9, corner: 0.8 })
    a.tow = e.mood === 'friend' ? TOW : 1
    const n = { id, p: who, a, legs, line, streets: streetsOf(legs), state: at ? 'cruise' : behind ? 'coming' : 'ahead', t: 0, look: 0, me: null, gap: 0, same: false, limit: CRUISE, apart: 0, asked: false, wants: e.mood === 'angry' || h.random() < 0.6, planning: false, fails: 0 }
    near.push(n)
    met.set(id, h.played)
    extend(n)
    return true
  }
  // Which way they are going: on to a suburb some kilometres further along, by the map's own routes.
  function aim(end) {
    const list = []
    for (const q of h.manifest.places) {
      const dx = q[2] - end.x, dz = -q[3] - end.z, d = hypot(dx, dz)
      if (d < 2200 || d > 5200) continue
      const turn = abs(wrap(atan2(dx, -dz) - end.h))
      // planLeg reads 144 tiles at most.
      if (turn < 1 && (abs(dx) / h.TILE + 3) * (abs(dz) / h.TILE + 3) < 135) list.push([turn + abs(d - 3800) / 3000, { name: q[0], x: q[2], z: -q[3] }])
    }
    list.sort((a, b) => a[0] - b[0])
    return list.length ? list[min(list.length - 1, floor(h.random() * 4))][1] : null
  }
  async function extend(n) {
    if (n.planning || n.fails > 6 || n.line.len > 25000) return
    n.planning = true
    const last = n.legs.at(-1), p = last.points, r = n.a.driver
    let kept = last, end = last.end ?? { x: p.at(-2), z: p.at(-1), h: atan2(p.at(-2) - p.at(-4), p.at(-3) - p.at(-1)) }
    // From where the road leads nowhere the map's route starts by going back: then from a junction before that.
    if (n.fails && last.stops) {
      const done = (r?.s ?? 0) + 150 - (n.line.len - last.metres), stops = last.stops.filter((s) => s.at > done), stop = stops[floor(stops.length * h.random())]
      if (stop) { kept = cut(last, stop); end = kept.end }
    }
    const to = aim(end), leg = to && await h.planLeg({ x: end.x, z: end.z }, [to.name, to.x, to.z]).catch(() => null)
    n.planning = false
    if (n.gone || deal?.n === n) return
    const q = leg?.points, k = q ? min(q.length - 2, 8) : 0, at = n.line.len - last.metres + kept.metres
    if (!q || leg.metres < 500 || abs(wrap(atan2(q[k] - q[0], q[1] - q[k + 1]) - end.h)) > 2 || (n.a.driver?.s ?? 0) > at - 60) { n.fails++; return }
    n.legs.splice(-1, 1, kept, leg)
    n.line = join(n.legs)
    n.streets = streetsOf(n.legs)
    if (n.a.driver) { n.a.driver.line = n.line; n.a.arrived = false }
  }
  function drop(n) {
    const i = near.indexOf(n)
    if (i >= 0) near.splice(i, 1)
    n.gone = true
    n.a.remove()
    if (!n.talked) wait = min(wait, SOON) // they never got near him: somebody else, before long
    if (h.prompts.has(CARD) && n.card) h.prompts.close(CARD)
    if (h.spotlight.holder === CARD) h.spotlight.give(CARD)
  }
  // Driven into, not in a duel: they remember it, once each time they meet.
  function shunted(n, hit) {
    if (hit < 4 || n.sore) return
    n.sore = true
    ladder().feel(n.id, 1)
    say(n.p.first + ': ' + ladder().say(n.id, 'wreck'), 4)
  }

  // ---- side by side ----------------------------------------------------------------------------------------------
  const level = (c) => abs((c.y ?? 0) - (car.y ?? 0)) < 5
  function along(n, dt) {
    const r = n.a.driver, c = n.a.car
    if (!r) return
    n.t += dt
    if ((n.look -= dt) <= 0) {
      n.look = 0.2
      const me = (n.me = locate(n.line, car.x, car.z, n.me && n.me.d < 60 ? n.me.s : null))
      n.gap = r.s - me.s
      n.same = me.d < 16 && cos(car.h - me.h) > 0.5 && level(c)
      n.limit = clamp(((c.speed > 2 && city.nearestRoad(c.x, c.z, 15, undefined, c.y)?.e.speed) || 16) * 0.95, 11, 32)
      if (n.line.len - r.s < 2700 && n.state !== 'leaving') extend(n)
    }
    const beside = n.same && abs(n.gap) < 70
    n.apart = beside ? 0 : n.apart + dt
    const go = (state) => { n.state = state; n.t = 0; n.apart = 0 }
    let want = n.limit
    if (n.state === 'coming') {
      want = max(n.limit, car.speed + 8)
      if (beside && n.gap > -16) go('company')
      else if (n.t > 40 || n.apart > 25) go('leaving')
    } else if (n.state === 'ahead' || n.state === 'cruise') {
      want = n.state === 'cruise' ? min(n.limit, CRUISE) : clamp(car.speed * 0.55, 7, n.limit)
      if (beside && abs(n.gap) < 40) go('company')
      else if (n.state === 'ahead' && n.apart > 60) go('leaving')
    } else if (n.state === 'company') {
      // Just ahead of him, at his speed: near enough to talk. At a red robot next to him, not out in the crossing.
      want = car.speed < 2 && n.gap > 3 ? 0 : max(4, car.speed + clamp((7 - n.gap) * 0.3, -8, 10))
      const sig = h.robot, line = sig && (sig.code === 'red' || sig.code === 'hold') && sig.gap < 70 ? sig.gap - n.gap : null
      if (line !== null) want = line > -1.5 ? min(want, sqrt(7 * max(0, line - 0.6))) : line > -25 ? max(want, 8) : want
      // The first time ever he reads what this is about before the question comes.
      if (!h.deeds.count(TOLD) && calm()) { tell(); n.t = -4 }
      if (!n.asked && n.t > 1.5 && beside && abs(n.gap) < TALK) {
        // Something else is going on: they keep him company a little longer.
        if (!calm()) { if ((n.waited = (n.waited ?? 0) + dt) < 40) n.t -= dt } else {
          const o = offer(n)
          if (o) { n.asked = n.talked = true; if (n.wants) ask(n, o, true); else greet(n) }
        }
      }
      if (n.apart > 12 || n.t > STAY) go('leaving')
    } else if (n.state === 'leaving') {
      // Off he goes, or he is let go by.
      want = n.gap < -20 ? 12 : max(n.limit + 6, car.speed + 9)
      if (n.t > 45 && n.a.dist > 160) return drop(n)
    }
    r.cap = min(want, 46)
    c.damage = min(c.damage, 0.4) // cruising nobody crashes out
    if (n.a.dist > (n.state === 'cruise' ? TURNS_REAL + 180 : GONE)) return drop(n)
    // By him at speed, without a word: no money in it any more, but the street likes it (hustle.js).
    if (n.same && n.was !== undefined && n.was > 4 && n.gap < -4 && car.speed > 18 && !n.passed) { n.passed = true; h.hustleOnly('overtake') }
    if (n.same && abs(n.gap) > 4) n.was = n.gap
  }

  // ---- what it is for ------------------------------------------------------------------------------------------------
  const record = (id) => { const r = ladder().street(id); return r.won + r.lost ? r.won + '–' + r.lost : 'first time' }
  // Where to, and for how much; null while the road ahead is not known far enough.
  function offer(n) {
    const r = n.a.driver, from = max(n.me?.s ?? 0, r.s), room = n.line.len - from - 80
    if (room < 1300) return null
    const s = from + min(room, 200 + GATE[0] + h.random() * (GATE[1] - GATE[0])), rank = ladder().rankOf(n.id)
    return { s, metres: round((s - from) / 100) / 10, name: nameAt(n.streets, s) || 'the gate', ...stakeFor(rank, h.wallet.cash), slip: ladder().slip(n.id, (v) => h.wallet.owns(v)) }
  }
  function tell() {
    h.deeds.add(TOLD)
    say('The Street Ladder drives these roads. Hoot (2) next to one of them and race to a gate for money', 6, { level: 'story' })
  }
  function greet(n) {
    const e = ladder().entry(n.id)
    h.showCallout(n.p.first + ' “' + n.p.nick + '”', 'Number ' + e.rank + '  ·  ' + record(n.id) + '  ·  hoot (2) to race', 'purple', 3)
  }
  function ask(n, o, theirs) {
    const p = n.p, l = ladder(), e = l.entry(n.id)
    if (theirs) { h.playToneFX('hoot', 0.5); h.schedule(() => h.playToneFX('hoot', 0.5), 320) }
    const line = theirs ? l.say(n.id, e.mood === 'angry' ? 'angry' : e.won + e.lost ? 'dare' : 'hello').replace(/[.!?]*$/, '') + '. ' : ''
    n.card = true
    const race = (kind) => () => { n.card = false; return accept(n, o, kind) }
    const no = () => { n.card = false; n.state = 'leaving'; n.t = 0; return pick(BYE) }
    const options = [{ label: 'Race to ' + o.name, note: o.free ? 'no money' : money(o.stake) + ' each', side: 'hustle', fn: race('street') }]
    // The hooter is on the 2 as well: whoever hoots back at the card has said yes, and it costs him nothing.
    if (!o.free) options.push({ label: e.rank < l.rank ? 'Only for the place' : 'Only for fun', note: 'no money', side: 'hustle', fn: race('free') })
    if (o.slip) options.push({ label: o.slip.vehicle === null ? 'All or nothing' : 'For the ' + h.FLEET[o.slip.vehicle].name, note: 'your ' + money(o.slip.stake), side: 'chaos', can: () => h.wallet.cash >= o.slip.stake, fn: race('slip') })
    if (options.length < 3) options.push({ label: 'Not today', side: 'heart', fn: no })
    h.prompts.ask({
      id: CARD, who: nameOf(p) + '  ·  ' + e.rank + '  ·  ' + record(n.id), colour: colour(p), seconds: 12, wait: 4, options, pass: no,
      text: line + 'To ' + o.name + ', ' + o.metres + ' km. Get level at 40 and it goes.',
    })
  }

  // ---- the duel ------------------------------------------------------------------------------------------------------
  function accept(n, o, kind) {
    if (n.gone || deal || !n.a.driver) return null
    const stake = kind === 'slip' ? o.slip.stake : kind === 'free' ? 0 : o.stake, p = n.p
    if (stake && !h.charge(stake, 'Stake  ·  ' + p.first, 'stakes')) return 'You are short of ' + money(stake)
    const l = ladder(), a = n.a, was = a.driver, rival = l.rival(n.id, { town: true, night: h.night, wet: h.wet, dark: !!h.blackout })
    if (stake) l.hold(n.id, stake)
    const [r] = lineUp([rival], { line: n.line, slots: [[was.s, was.off]], town: true, tough: { pace: formPace(l.form) }, tune: () => a.tune, random: h.random })
    Object.assign(r, { car: a.car, v: a.car.speed, aim: was.aim, react: 0, cap: CRUISE })
    a.car.damage = min(a.car.damage, 0.15)
    a.car.tank = 1
    a.mode = 'raced'
    // The race clock starts with the go; before that nobody errs and nothing counts.
    const job = { line: n.line, racers: [r], wrecks: null, time: 1, ps: n.me?.s ?? 0, flow: FLOW.town, town: false }
    const { x, z } = lineAt(n.line, o.s)
    deal = { n, r, job, kind, stake, slip: kind === 'slip' ? o.slip : null, duel: createDuel({ gate: o.s }), gate: o.s, name: o.name, x, z, me: n.me ?? locate(n.line, car.x, car.z), gps: h.gps && { ...h.gps }, voice: 0, base: r.base, corner: r.corner }
    h.spotlight.take(CARD, 400)
    h.stage.event('race-ready')
    guide()
    return 'Get level with ' + p.first + ', over 40. Three seconds later it goes'
  }
  // The sat-nav shows their road, not a shorter one.
  function guide() {
    const d = deal, points = [car.x, car.z], line = d.job.line, from = d.me.s + 15
    for (let i = 0; i < line.x.length; i++) if (line.cum[i] > from && line.cum[i] < d.gate) points.push(line.x[i], line.z[i])
    points.push(d.x, d.z)
    let metres = 0
    for (let i = 2; i < points.length; i += 2) metres += hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1])
    h.setGps(d.name, d.x, d.z, { stop: [d.name, d.x, d.z], points, metres })
  }
  function follow() {
    const { n, r } = deal, a = n.a
    if (r.car) { a.car = r.car; return }
    const q = r.at ?? lineAt(r.line, r.s, r.off)
    Object.assign(a.car, { x: q.x, z: q.z, h: q.h, y: r.y ?? a.car.y, speed: r.v, vx: sin(q.h) * r.v, vz: -cos(q.h) * r.v })
  }
  function run(dt) {
    const d = deal, { r, job, duel, n } = d, p = n.p
    // KSS, another world, or a story: nobody's fault.
    if (h.bust || h.mission || h.online?.active) return finish({ type: 'off', why: 'broken' })
    d.me = locate(job.line, car.x, car.z, d.me.d < 80 ? d.me.s : null)
    job.ps = d.me.s
    const racing = duel.state === 'run'
    if (racing) {
      job.time += dt
      job.wrecks.tick(dt)
      // Well ahead they look in the mirror, well behind they dig in: a duel is a duel to the end.
      const k = clamp((r.s - d.me.s) / LEAD, -1, 1)
      r.base = d.base * (1 - EASE * k)
      r.corner = d.corner * (1 - EASE * k * 0.6)
    } else r.cap = car.speed < 3 ? 6 : clamp(car.speed + (d.me.s - r.s + 3) * 0.35, 7, 40)
    for (const x of h.racefield.step(job, dt)) if (x.type === 'mistake') say(p.first + ' ' + ERR[x.kind], 2, { key: 'duel' })
    follow()
    const out = !!job.wrecks?.out(r), off = d.me.d > 22 || city.offRoad(car.x, car.z, car.y) > 5
    for (const x of duel.step(dt, { s: d.me.s, speed: car.speed, off, wrecked: h.wreck > 0 || car.damage >= 1 }, { s: r.s, speed: r.car?.speed ?? r.v, out, gone: n.a.dist > 380 })) {
      if (x.type === 'count') { h.playToneFX('drop', 0.35); say('Level  ·  ' + x.n, 1.2, { key: 'duel' }) }
      else if (x.type === 'early') say('Too early. Level again', 2.5, { key: 'duel' })
      else if (x.type === 'go') {
        r.cap = Infinity
        job.wrecks = createRaceWrecks({ level: 0.5, town: true, random: h.random, rate: 0.7 })
        job.time = 1
        d.go = duel.left
        h.stage.event('race-go')
        h.playToneFX('streak', 0.6)
        h.showCallout('Go', 'First to ' + d.name, 'gold', 1.4)
      } else if (x.type === 'lead') {
        if (x.mine) h.hustleOnly('overtake')
        if (h.now > d.voice) { d.voice = h.now + 9; h.stage.event(x.mine ? 'rival-beaten' : 'rival-ahead') }
      } else if (x.type === 'road') say('Back to the road  ·  ' + x.left + (x.left === 1 ? ' second' : ' seconds'), 1.6, { key: 'duel', level: 'alarm' })
      else return finish(x)
    }
    if (racing && !d.seen && car.speed > SEEN) {
      d.seen = true
      if (h.deeds.count('street-duel-run') > 1 && h.random() < NOTICED && h.chase.heat <= 0) { h.raiseChase(1); say('KSS saw that. The race is still on', 4) }
    }
    // The gate stands there with the sat-nav switched off too.
    h.beacon.visible = true
    h.beacon.position.set(d.x, h.ground(d.x, d.z) + 60, d.z)
    const gap = round(abs(duel.gap)), left = racing ? round(duel.left / 10) * 10 : 0
    shown = true
    h.goal({
      title: 'Street duel  ·  ' + p.first,
      text: racing ? (duel.gap >= 0 ? 'Leading by ' : 'Behind by ') + gap + ' m' : gap > 32 ? (duel.gap > 0 ? p.first + ' is ' + gap + ' m behind you' : p.first + ' is ' + gap + ' m ahead') : car.speed < 11 ? 'Faster: over 40' : 'Level with ' + p.first,
      meta: racing ? (left >= 1000 ? (left / 1000).toFixed(1) + ' km' : left + ' m') + ' to ' + d.name : 'To ' + d.name + '  ·  ' + (d.stake ? money(d.stake) + ' each' : 'no money'),
      progress: racing ? 1 - duel.left / max(1, d.go) : duel.count / LEVEL,
      pay: d.slip?.vehicle != null ? h.FLEET[d.slip.vehicle].name : d.stake ? money(d.stake * 2) : '',
    })
  }
  // x: what the duel ended with (duels.js).
  function finish(x) {
    const d = deal, { n, r, job, stake } = d, p = n.p, l = ladder()
    deal = null
    h.goal(null)
    shown = h.beacon.visible = false
    h.racefield.clear()
    if (d.gps?.name && !h.job) h.setGps(d.gps.name, d.gps.x, d.gps.z)
    else h.clearGps()
    h.spotlight.give(CARD)
    if (stake) l.release()
    // The rival drives on, or stands where the race ended for them.
    const a = n.a
    if (job.wrecks?.out(r)) { a.mode = 'stand'; a.hazard = true; a.rolls = 6; n.state = 'wreck'; n.t = 0 }
    else {
      a.car = r.car ?? a.car
      a.follow(n.line, { s: r.s, off: r.off, pace: 0.9, corner: 0.8 })
      n.state = 'leaving'
      n.t = 0
    }
    if (x.type === 'off') {
      if (stake) h.pay(stake, 'Stake back  ·  ' + p.first, 'races')
      return say(x.why === 'early' ? 'Three false starts. ' + p.first + ' laughs and drives on' : x.why === 'broken' ? 'The race with ' + p.first + ' is off. Stakes back' : p.first + ' is gone. No race, stakes back', 4)
    }
    h.deeds.add('street-duel-run')
    const s = job.wrecks?.state(r), more = { kind: d.slip ? 'slip' : 'street', close: x.close, wrecked: !!s?.out && s.by === 'player', clean: !((r.knocked ?? 0) > 2.5) }
    life().street(n.id, x.won, more)
    const score = record(n.id), how = { gate: x.close ? 'by a bumper' : 'first at ' + d.name, lead: 'out of sight', road: 'off the road', wreck: 'your car is done', out: p.first + ' is out of it', time: 'nobody gave in' }
    if (x.won) {
      const logbook = d.slip && d.slip.vehicle !== null && h.wallet.grant(d.slip.vehicle)
      if (stake) h.pay(logbook ? stake : stake * 2, (logbook ? 'Stake back  ·  ' : 'Street duel  ·  ') + p.first, 'races')
      h.cue('street-duel', { id: n.id })
      h.guild.progressGoal('duels', 1)
      h.tactical.reduceCooldown(4)
      h.deeds.add('street-duel-won')
      h.playToneFX('streak')
      h.punch(0.28, 0)
      h.showCallout(logbook ? 'The ' + h.FLEET[d.slip.vehicle].name + ' is yours' : 'Duel won', (stake && !logbook ? '+' + money(stake) + '  ·  ' : '') + how[x.why] + '  ·  ' + score, 'gold', 3.2)
      if (logbook) say(p.first + ' hands over the logbook. The ' + h.FLEET[d.slip.vehicle].name + ' stands in your garage', 6, { level: 'story' })
    } else {
      h.stage.event('rival-ahead')
      h.showCallout('Duel lost', (stake ? '−' + money(stake) + '  ·  ' : '') + (x.why === 'gate' ? p.first + ' was first at ' + d.name : x.why === 'lead' ? p.first + ' is out of sight' : how[x.why]) + '  ·  ' + score, 'fire', 3.2)
    }
  }

  return {
    where, bring,
    get duel() { return !!deal },
    get near() { return near },
    find(id) {
      const q = where(id), p = person(id)
      if (!q) return false
      h.setGps(p.first, q.x, q.z)
      say('Sat-nav  ·  to where ' + p.first + ' cruises. Hoot (2) when you see the car', 5)
      return true
    },
    lend(n) {
      if (n.card) h.prompts.close(CARD)
      n.card = false
      n.asked = n.talked = true
      n.state = 'lent'
      return n.a
    },
    // They go on along the road the race has left them on.
    giveBack(n) {
      if (n.gone) return
      const c = n.a.car, on = goesOn(city, c, 1100)
      if (!on) return drop(n)
      Object.assign(n, { legs: [on], line: join([on]), streets: streetsOf([on]), fails: 0, me: null, state: 'leaving', t: 0, apart: 0 })
      n.a.follow(n.line, { off: locate(n.line, c.x, c.z).off, pace: 0.9, corner: 0.8 })
      extend(n)
    },
    hoot() {
      const reach = HOOT * life().reach, n = near.filter((x) => x.a.dist < reach && x.state !== 'wreck' && x.state !== 'lent').sort((a, b) => a.a.dist - b.a.dist)[0]
      if (!n) return false
      h.schedule(() => h.playToneFX('hoot', 0.5), 380)
      if (deal || h.prompts.has(CARD) || !calm() || h.now < n.hooted) return true
      const o = n.same ? offer(n) : null
      if (o) {
        if (!h.deeds.count(TOLD)) h.deeds.add(TOLD)
        n.asked = n.talked = true
        n.state = 'company'
        n.t = 0
        // They hoot back first: the second of two quick hoots is no answer yet.
        n.hooted = h.now + ANSWER
        h.schedule(() => { const q = !n.gone && !deal && calm() && n.state === 'company' && offer(n); if (q) ask(n, q, false) }, ANSWER * 1000)
      }
      else say(n.same ? n.p.first + ' hoots back  ·  not on this road' : n.p.first + ' hoots back  ·  same road, same way, and it is a race', 3)
      return true
    },
    frame(dt) {
      if (deal) run(dt)
      for (const n of near.slice()) if (deal?.n !== n && n.state !== 'lent') {
        if (n.state === 'wreck') { n.t += dt; if (n.a.dist > 260 || n.t > 90) drop(n) } else along(n, dt)
      }
      if (deal || (look -= dt) > 0) return
      look = 0.5
      const full = near.length >= most || !calm() || h.wreck > 0 || h.now < GRACE
      if (!full && car.speed > 6) wait -= 0.5
      if (full) return
      const fresh = (id) => !near.some((n) => n.id === id) && h.played - (met.get(id) ?? -AGAIN) >= AGAIN
      // One of them cruises here.
      for (const p of PEOPLE) {
        if (!fresh(p.id)) continue
        const q = where(p.id)
        if (!q || hypot(q.x - car.x, q.z - car.z) > TURNS_REAL) continue
        const road = city.nearestRoad(q.x, q.z, 90, (e) => e.kind < 6)
        if (road && bring(p.id, { x: road.x, z: road.z, h: cos(road.h - q.h) > 0 || road.e.flags & h.F.oneway ? road.h : road.h + PI })) {
          if (h.gps?.name === p.first) h.clearGps()
          return
        }
      }
      if (wait > 0 || !h.spotlight.free || city.offRoad(car.x, car.z, car.y) > 1) return
      const id = whoComes(ladder().list(), ladder().rank, h.random, (x) => !fresh(x) || !out(person(x)))
      if (id && bring(id)) { h.spotlight.take(CARD, 90); wait = EVERY[0] + h.random() * (EVERY[1] - EVERY[0]) } else wait = RETRY
    },
    began(job) {
      // He left for something else: before the go it is off, after it he gave up.
      if (deal) finish(deal.duel.state === 'run' ? { type: 'over', won: false, why: 'road', close: false } : { type: 'off', why: 'gone' })
      if (job.racers) for (const n of near.slice()) drop(n)
      else for (const n of near) if (n.state !== 'wreck') { n.state = 'leaving'; n.t = 0 }
    },
    landed(x, z) {
      if (deal && hypot(x - deal.n.a.car.x, z - deal.n.a.car.z) > 420) finish(deal.duel.state === 'run' ? { type: 'over', won: false, why: 'road', close: false } : { type: 'off', why: 'gone' })
      for (const n of near.slice()) if (hypot(x - n.a.car.x, z - n.a.car.z) > GONE) drop(n)
    },
    marks: () => (deal ? [{ x: deal.x, z: deal.z, colour: '#ffce38', r: 5.5, edge: true }] : []),
    // Their names on the map of Gauteng: the next one first, then who has a grudge, then the captains; the rest where
    // there is room.
    map(g, { X, Y }) {
      const l = ladder(), weight = (e) => (e.rank === l.rank - 1 ? 0 : e.mood === 'angry' ? 1 : e.person.captain ? 2 : 3)
      const list = l.list().filter((e) => !e.you).map((e) => [e, where(e.id)]).filter(([, q]) => q).sort((a, b) => weight(a[0]) - weight(b[0])), taken = []
      g.font = '700 13px Space, sans-serif'
      g.lineWidth = 3.5
      g.strokeStyle = '#061020'
      for (const [e, q] of list) {
        const x = X(q.x), y = Y(-q.z), text = e.rank + ' ' + e.person.first
        g.fillStyle = '#061020'
        g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill()
        g.fillStyle = colour(e.person)
        g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill()
        if (taken.some(([u, v]) => abs(x - u) < 70 && abs(y - v) < 15)) continue
        taken.push([x, y])
        g.strokeText(text, x + 8, y + 4)
        g.fillText(text, x + 8, y + 4)
      }
    },
    dispose() { for (const n of near.slice()) drop(n); if (shown) h.goal(null) },
  }
}
