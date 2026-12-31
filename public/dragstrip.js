// Drag racing in the world (drag.js has the rules, dragrun.js puts two cars to them). At a red robot somebody pulls up
// in the next lane: revs on the handbrake say yes, on green it goes, for some 400 metres. On Friday and Saturday
// nights four cars meet on a closed strip, and whoever wins two runs has won the night. Glue for world.js (features.js).
//
//   const drags = features.get('drags')
//     drags.pull(n)     somebody pulls up at the red robot he stands at: a stranger, or n of the ladder's people who is
//                       near (streetracers.js). False when there is no lane for it, or too little of the red left
//     drags.race        the race that is on (dragrun.js), or null
//     drags.meeting     the meeting that is on (drag.js), or null      drags.enter()   his name goes down for it
//     drags.busy        he revs at a robot, races from one or stands at the strip: nobody comes to his window
import {
  createTree, createDrags, elapsed, meeting, nextMeeting, bracket, purse, motorOnly, mood,
  classBracket, classPurse, CLASS_BRACKETS, DISTANCES, distanceOf, distancesForSite,
  sideBetOdds, resolveSideBet, SIDE_BET_STAKES, STRIP_KING_PERK,
  STRIP, STRANGERS, LENGTH, NIGHTLY, OPENS, CLOSES,
} from './drag.js'
import { letterOf } from './bench.js'
import { createDragRun, margin, nearest, seconds } from './dragrun.js'
import { goesOn } from './wayahead.js'
import { at as lineAt, join, locate, raceLanes } from './freeway.js'
import { untilGreen } from './signals.js'
import { stakeFor } from './duels.js'
import { colourOf } from './rivals.js'
import { position as simmonds } from './dash.js'

const { min, max, abs, floor, round, hypot, sin, cos, atan2 } = Math
const FIRST = 150, EVERY = [260, 460] // seconds of driving before a stranger pulls up at a robot
const CALL = 1, AGAIN = 60 // seconds of revs at a red robot that bring one, and seconds after the last race before they do
const STAKES = [500, 500, 1000, 1000, 1000, 1500, 2000, 2500, 3500, 5000] // each, by the stranger's car (drag.js)
const BEHIND = 72, NEEDS = 8.5 // metres behind him from where one comes, and the seconds of red that takes
const REVS = 0.6 // seconds on handbrake and gas that say yes
const ROOM = 1.4, SHORT = 160 // metres of road to the next robot for each metre raced, and the shortest race there is
const BEND = 0.4 // radians the road may turn on the way
const JAM = 7 // seconds after the green in which one of them must have got away
const SEEN = 38, NOTICED = 0.18 // m/s at which KSS may look up, and how often it does
const HERE = 50, ABOUT = 420 // metres from the line at which he can put his name down, and the place is dressed
const CARD = 'drag-night', TOLD = 'drag-told', ROBOT = 'drag-robot-told', COLOUR = '#ff9b4a'

// The way a line goes over the next thirty metres: a kink in the map is no bend.
const way = (line, s) => { const a = lineAt(line, s), b = lineAt(line, s + 30); return atan2(b.x - a.x, a.z - b.z) }

export function createDragStrip(h) {
  const { car, city, traffic, el, money, say } = h
  const drags = createDrags(h.storage), runs = createDragRun(h), times = []
  let wait = FIRST, again = 0, look = 0, still = 0, revving = 0, gone = null
  const life = () => h.features.get('ladder'), streets = () => h.features.get('streetracers')
  const free = () => !h.online?.active && !streets()?.duel && !runs.now
  const pick = (list) => list[floor(h.random() * list.length)]
  const full = (p) => p.first + ' “' + p.nick + '”'
  // The engine turns against the handbrake (dragrun.js keeps the needle meanwhile).
  const revs = () => car.handbrake && car.rpm > 0.35 && car.speed < 1

  // ---- at a red robot --------------------------------------------------------------------------------------------
  // First in line at a robot that works and is red.
  const waiting = () => { const s = h.robot; return s && s.kind === 'live' && s.code === 'red' && s.gap <= 7 && s.gap >= -1 ? s : null }
  // Somebody with a car about as quick as his, on the motor alone.
  function stranger() {
    while (times.length < STRANGERS.length) time()
    const mine = elapsed({ tune: h.spec_, body: h.body, react: 0 }).time
    const k = pick(times.map((t, i) => [abs(t - mine), i]).sort((a, b) => a[0] - b[0]).slice(0, 3))[1], s = STRANGERS[k]
    return { first: s.name, build: s.car, stake: min(STAKES[k], floor(h.wallet.cash / 200) * 100), colour: '#e8eef5', ...mood({ react: 0.32, start: 'perfect', miss: 0.35 }, h.random) }
  }
  const time = () => { const b = { ...h.stock, ...STRANGERS[times.length].car }; times.push(elapsed({ tune: h.street(h.spec(b)), body: h.bodies[b.vehicle], react: 0 }).time) }
  function known(n) {
    const s = STRIP.find((x) => x.id === n.id) ?? { react: 0.28, start: 'perfect', miss: 0.25 }
    return { first: n.p.first, id: n.id, stake: stakeFor(life().ladder.rankOf(n.id), h.wallet.cash).stake, ...mood(s, h.random) }
  }
  function pull(n = null) {
    const sig = waiting()
    if (!sig || !free() || (!n && streets()?.near.length >= (h.low ? 1 : 3))) return false
    const left = untilGreen(sig.node, sig.arm.h, traffic.time, traffic.signalMode)
    if (left === null || left < (n ? 3 + max(0, -10 - n.gap) / 12 : NEEDS)) return false
    const lanes = raceLanes(sig.arm.e, !!(sig.arm.e.flags & h.F.oneway)), here = { x: car.x, z: car.z, h: sig.arm.h }
    if (lanes.own < 2) return false
    const on = goesOn(city, here, 700), back = goesOn(city, here, 110, { back: true })
    if (!on || !back || back.metres < BEHIND + 14) return false
    const line = join([back, on]), me = locate(line, car.x, car.z)
    const mine = lanes.reduce((a, o, k) => (k < lanes.own && abs(o - me.off) < abs(lanes[a] - me.off) ? k : a), 0)
    if (abs(lanes[mine] - me.off) > 1.6) return false
    // How far: to the next robot that leaves room for a race and for the brakes, while the road goes straight on.
    let length = min(LENGTH, on.metres - 90)
    const robots = on.stops.filter((s) => s.node.signal && s.node !== sig.node), end = robots.find((s) => s.at > SHORT * ROOM + 8)
    if (end) length = min(length, (end.at - 8) / ROOM)
    const first = way(line, me.s - 10), turns = (s) => cos(way(line, me.s + s) - first) < cos(BEND)
    for (let s = 20; s < length; s += 10) if (turns(s)) length = s
    if (length < SHORT || (!n && [-BEHIND, -50, -30].some(turns))) return false
    // Whether a lane is empty from one place along the line to another.
    const empty = (off, a, b) => {
      for (let i = 0; i < traffic.n; i++) {
        if (abs(traffic.x[i] - car.x) > 110 || abs(traffic.z[i] - car.z) > 110) continue
        const p = locate(line, traffic.x[i], traffic.z[i])
        if (p.d < 14 && abs(p.off - off) < 2.2 && p.s > a && p.s < b) return false
      }
      return true
    }
    if (!empty(me.off, me.s + 1, me.s + car.hl + sig.gap + 3)) return false
    for (const k of [mine + 1, mine - 1]) {
      if (k < 0 || k >= lanes.own) continue
      const off = lanes[k]
      let a, foe
      if (n) {
        // Next to him already, or far enough back to come up in the other lane.
        const o = locate(line, n.a.car.x, n.a.car.z)
        if (o.d > 14 || o.s > me.s + sig.gap + 3 || (abs(o.off - off) > 1.6 && me.s - o.s < 18) || !empty(off, o.s + 3, me.s + 8)) continue
        foe = known(n)
        a = streets().lend(n)
      } else {
        // Back there the road may have fewer lanes: from the one nearest to his.
        const c = lineAt(line, me.s - BEHIND), road = city.roadAlong(c.x, c.z, c.h, 14)
        if (!road || cos(c.h - first) < cos(BEND) || !empty(off, me.s - BEHIND - 12, me.s + 8)) continue
        const p = lineAt(line, me.s - BEHIND, nearest(raceLanes(road.e, !!(road.e.flags & h.F.oneway)), off))
        gone?.remove()
        gone = null
        foe = stranger()
        a = h.actors.add({ id: 'drag:robot', build: foe.build, x: p.x, z: p.z, h: p.h, y: road.y, speed: 14, name: foe.first, colour: foe.colour })
      }
      const q = runs.set({ kind: 'robot', line, s0: me.s, length, foe, a, off, bottle: 'mine', title: foe.first + '  ·  ' + (foe.stake ? money(foe.stake) + ' each' : 'no money') + '  ·  ' + round(length) + ' m' })
      Object.assign(q, { n, node: sig.node, arm: sig.arm, before: me.s + sig.gap + car.hl, robots: robots.filter((s) => s.at < length + 60), held: [], stake: 0, revs: 0, green: -left, hint: 'Pulls up next to you' })
      return true
    }
    return false
  }
  // The race is off, or over: the robots are their own again, and the other car drives on.
  function part() {
    const { a, n, line, r, held } = runs.now
    for (const node of held) delete node.wave
    runs.clear()
    h.beacon.visible = false
    again = h.now + AGAIN
    if (n) return streets().giveBack(n)
    a.follow(line, { s: r.s, off: r.off, pace: 0.8, corner: 0.8 })
    a.driver.cap = 18
    gone = a
  }
  function off(text = '') {
    const { stake, foe } = runs.now
    if (stake) {
      h.pay(stake, 'Stake back  ·  ' + foe.first, 'races')
      if (foe.id) life().ladder.release()
    }
    if (text) say(text, 3, { key: 'drag' })
    part()
  }
  function agree(q) {
    const { foe } = q
    q.stake = foe.stake && h.charge(foe.stake, 'Stake  ·  ' + foe.first, 'stakes') ? foe.stake : 0
    if (q.stake && foe.id) life().ladder.hold(foe.id, q.stake)
    q.phase = 'tree'
    q.from = q.r.s
    q.hint = 'Needle in the green. Let go of Space when the robot is green'
    // Somebody holds the next robots for them from now on, so that the road ahead is empty when it goes.
    for (const s of q.robots) if (s.node.wave === undefined) { s.node.wave = s.h; q.held.push(s.node) }
    h.deeds.add('drag-robot')
    h.playToneFX('hoot', 0.4)
  }
  // The robot counts for both of them.
  function robot(q, dt) {
    const left = q.green < 0 ? untilGreen(q.node, q.arm.h, traffic.time, traffic.signalMode) : 0
    if (left === null) return off('The robot is out  ·  no race')
    q.green = left > 0 ? -left : q.green < 0 ? 0 : q.green + dt
    if (q.phase === 'tree') {
      // Neither of them gets away: something stands in the crossing.
      if (q.green > JAM && max(q.at.s - q.s0, q.r.s - q.from) < 45 && !q.lost) off('The road is blocked  ·  stakes back')
      return
    }
    if (q.phase !== 'offer') return
    if (!h.quiet() || h.job || q.a.dist > 130) return off()
    if (q.green >= 0 || q.at.s > q.before + 1) return off(q.level ? q.foe.first + ' is off without you' : '')
    if (!q.level) return
    q.hint = 'Hold Space and W to race'
    if (!h.deeds.count(ROBOT)) {
      h.deeds.add(ROBOT)
      say('A race from this robot: hold Space and W to agree. Keep the needle in the green, and let go of Space when the robot goes green', 8, { level: 'story' })
    }
    q.revs = revs() ? q.revs + dt : 0
    if (q.revs > REVS) agree(q)
  }
  function robotOver(q, v) {
    const { foe, stake, me } = q, whole = abs(q.length - LENGTH) < 1
    const best = drags.ran('robot', h.build.vehicle, whole ? me.slip : null, v.won), table = runs.slip(best ? 'Your best from a robot with the ' + h.FLEET[h.build.vehicle].name : '')
    if (stake && foe.id) life().ladder.release()
    if (stake && v.won) h.pay(stake * 2, 'Robot to robot  ·  ' + foe.first, 'races')
    if (v.won) {
      h.deeds.add('drag-robot-won')
      h.hustleOnly('overtake')
      h.guild.progressGoal('duels', 1)
      h.playToneFX('streak')
    }
    h.cue(v.won ? 'race-won' : 'race-lost', { place: v.won ? 1 : 2 })
    if (best) h.cue('new-best')
    if (whole && me.slip) h.deeds.low('drag-time', me.slip.time)
    if (foe.id) life().street(foe.id, v.won, { kind: 'street', close: v.by !== null && v.by < 0.2, clean: true, wrecked: false })
    runs.show((v.won ? 'You take it ' + margin(v) : v.why === 'line' ? foe.first + ' takes it ' + margin(v) : 'Lost  ·  ' + margin(v)) + (stake ? '  ·  ' + (v.won ? '+' : '−') + money(stake) : ''), v.won, table)
    if (q.top > SEEN && h.random() < NOTICED && h.chase.heat <= 0 && h.deeds.count('drag-robot') > 1) { h.raiseChase(1); say('KSS saw that', 4) }
    wait = EVERY[0] + h.random() * (EVERY[1] - EVERY[0])
    part()
  }

  // ---- drag nights ------------------------------------------------------------------------------------------------
  // dressed: the place as he finds it, { m, s, b, cars }. night: his own evening in the bracket.
  const strips = {}
  let dressed = null, night = null, built = [], lamps = [], told = 0, paid = 0, formatId = 'quarter'
  const myClass = () => { try { return letterOf(h.build) } catch { return 'C' } }
  // A strip: at(m, off) is m metres past the line and off metres right of the middle; line, the same road for a racer.
  function strip(site) {
    if (strips[site.id]) return strips[site.id]
    const s = { ...site }
    if (site.id === 'simmonds') Object.assign(s, simmonds(0, 0))
    else {
      const [ax, az] = h.proj.world(...site.from), [bx, bz] = h.proj.world(...site.to)
      s.h = atan2(bx - ax, az - bz)
      s.x = ax + sin(s.h) * 30
      s.z = az - cos(s.h) * 30
    }
    s.at = (m, off = 0) => ({ x: s.x + sin(s.h) * m + cos(s.h) * off, z: s.z - cos(s.h) * m + sin(s.h) * off, h: s.h })
    const a = s.at(-12), b = s.at(site.id === 'simmonds' ? 660 : 1150)
    s.line = join([{ points: [a.x, a.z, b.x, b.z] }])
    return (strips[site.id] = s)
  }
  const tonight = () => (h.online?.active || h.mission ? null : meeting(h.calendar.date, h.hour))
  const height = (p) => city.surface(p.x, p.z, h.ground(p.x, p.z) + 1).y
  const from = (p) => hypot(p.x - car.x, p.z - car.z)

  // While he is about, the others of the bracket stand beside the line, and people along the strip (people below).
  function dress(m) {
    const s = strip(m.site), b = bracket(drags.rung), list = [b.first, ...b.others]
    dressed = { m, s, b, cars: new Map(), asked: false }
    for (const [k, p] of (h.low ? list.slice(0, 1) : list).entries()) {
      const at = s.at(3 + 7 * k, (k % 2 ? 1 : -1) * s.park)
      dressed.cars.set(p.id, { at, a: h.actors.add({ id: 'strip:' + p.id, build: p.car, ...at, y: height(at), name: full(p) }) })
    }
  }
  function undress() {
    if (dressed) for (const { a } of dressed.cars.values()) a.remove()
    dressed = null
  }
  const put = (c, p, more) => Object.assign(c, p, { y: height(p), vx: 0, vz: 0, w: 0, speed: 0, steer: 0 }, more)
  function park() {
    for (const { a, at } of dressed?.cars.values() ?? []) { put(a.car, at, { damage: 0 }); a.mode = 'stand'; a.rolls = 0 }
  }
  function invite(m) {
    const b = bracket(drags.rung), wins = drags.wins(m.stamp)
    if (wins >= NIGHTLY) return say('Won three times tonight. They will not take your name again before the next meeting', 5)
    const avail = distancesForSite(m.site.id)
    if (!avail.some((d) => d.id === formatId)) formatId = 'quarter'
    const dist = distanceOf(formatId), klass = myClass(), cb = classBracket(klass, dist.id), cPay = classPurse(klass, wins, dist.id)
    const nextDist = avail[(avail.findIndex((d) => d.id === dist.id) + 1) % avail.length]
    h.prompts.ask({
      id: CARD, who: 'Drag night  ·  ' + m.site.name, colour: COLOUR, seconds: 20, wait: 3,
      text: 'Four cars, two runs. First ' + full(b.first) + ', then whoever wins the other run. Or run your Class ' + klass + ' bracket (' + dist.name + ').',
      options: [
        { label: 'Put your name down', note: money(b.entry) + ', wins ' + money(purse(drags.rung, wins)), side: 'hustle', can: () => h.wallet.cash >= b.entry, fn: () => enter() },
        { label: 'Class ' + klass + ' bracket (' + dist.short + ')', note: money(cb.entry) + ', wins ' + money(cPay), side: 'hustle', can: () => h.wallet.cash >= cb.entry, fn: () => enter({ mode: 'class', klass, distance: dist.id }) },
        ...(avail.length > 1 ? [{ label: 'Distance: ' + dist.name + ' → ' + nextDist.name, side: 'duty', fn: () => { formatId = nextDist.id; invite(m) } }] : []),
        { label: 'Just looking', side: 'heart', fn: () => 'Stand back from the line, then' },
      ],
    })
  }
  // What goes wrong is told as text, for the card or a toast.
  function enter(opts = {}) {
    const m = tonight()
    if (!m || h.job || h.travelling || !free()) return 'Not now'
    const mode = opts?.mode === 'class' ? 'class' : 'classic'
    const avail = distancesForSite(m.site.id)
    const wantDist = opts?.distance && avail.some((d) => d.id === opts.distance) ? opts.distance : 'quarter'
    const dist = distanceOf(mode === 'class' || opts?.distance ? wantDist : 'quarter')
    const klass = mode === 'class' ? (opts.klass && CLASS_BRACKETS[opts.klass] ? opts.klass : myClass()) : null
    if (dressed?.m.stamp !== m.stamp || dressed.b.first !== bracket(drags.rung).first) { undress(); dress(m) }
    const wins = drags.wins(m.stamp)
    if (wins >= NIGHTLY) return 'You have won three times tonight'
    const b = mode === 'class' ? classBracket(klass, dist.id) : bracket(drags.rung)
    const entryFee = mode === 'class' ? b.entry : round((b.entry * dist.payMult) / 50) * 50
    const cupBoost = h.features?.get?.('races')?.cups?.perk?.('drag-series') ? 1.1 : 1
    const basePrize = mode === 'class' ? classPurse(klass, wins, dist.id) : round((purse(drags.rung, wins) * dist.payMult) / 50) * 50
    const prize = cupBoost > 1 ? round((basePrize * cupBoost) / 50) * 50 : basePrize
    if (!h.charge(entryFee, 'Drag night', 'stakes')) return 'You are ' + money(entryFee - h.wallet.cash) + ' short'
    const bottleOpen = mode === 'class' ? b.bottle : !motorOnly(...b.others)
    // Project the other semi-final and compute fair odds so the player can bet on or watch the heat between rounds.
    const sim = (p, useMood = true) => {
      const c = { ...h.stock, ...p.car }
      const m0 = useMood ? mood(p, h.random) : { react: p.react, start: p.start }
      return { p, ...elapsed({ tune: h.street(h.spec(c)), body: h.bodies[c.vehicle], ...m0, bottle: bottleOpen, length: dist.length }) }
    }
    const [estA, estB] = b.others.map((p) => sim(p, false))
    const odds = sideBetOdds(estA.total, estB.total)
    const [x, y] = b.others.map((p) => sim(p, true)), x1 = x.total <= y.total
    night = {
      m, b, mode, klass, distance: dist, length: dist.length, entryFee,
      stage: 0, foe: b.first, next: x1 ? x : y, beaten: x1 ? y : x, prize, warned: false,
      otherSemi: { contenders: [x, y], odds, winner: x1 ? x : y, loser: x1 ? y : x, watched: false, bet: null },
    }
    h.clearUnrestStops()
    while (traffic.n) traffic.leave(--traffic.n)
    h.closePanel()
    h.deeds.add('drag-night')
    h.begin({ id: 'drag-night', name: mode === 'class' ? 'Drag night · Class ' + klass : 'Drag night', kind: 'dash', pay: 0, text: 'Four cars, two runs, one winner.', run: card })
    build(dressed.s, dist.length)
    lineUp()
    return null
  }
  function placeSideBet(pickId, stake = SIDE_BET_STAKES[0]) {
    if (!night?.otherSemi || night.otherSemi.bet) return null
    const semi = night.otherSemi
    const idx = semi.contenders.findIndex((c) => c.p.id === pickId)
    if (idx < 0) return null
    if (!(stake > 0) || !h.charge(stake, 'Drag side bet  ·  ' + semi.contenders[idx].p.first, 'stakes')) return null
    const res = resolveSideBet({ pickId, stake, odds: semi.odds[idx], winnerId: semi.winner.p.id })
    if (res.won && res.payout > 0) h.pay(res.payout, 'Drag side bet  ·  ' + semi.winner.p.first, 'races')
    drags.recordSideBet(res)
    semi.bet = { ...res, pick: semi.contenders[idx].p }
    semi.watched = true
    return semi.bet
  }
  // The line, the robot over the road just past it (one mesh for each light, one of them shown), and the finish.
  function build(s, len = LENGTH) {
    // Its posts stand between the cars that wait and the people.
    const colours = [0xff2a1c, 0xffa200, 0x00d468], post = (s.park + s.stand) / 2, arm = [[post * 2 + 0.2, 0.18, 0.18, 0, 5.9, 0, 0x33404f]]
    for (const k of [-1, 1]) arm.push([0.2, 6, 0.2, k * post, 3, 0, 0x33404f], [0.62, 1.95, 0.24, k * s.side, 4.8, 0, 0x0a0f16])
    lamps = colours.map((_, lit) => h.boxes([...arm, ...[-1, 1].flatMap((k) => colours.map((c, i) => [0.44, 0.44, 0.08, k * s.side, 5.4 - 0.6 * i, 0.14, i === lit ? c : 0x1b2430]))], s.at(12), s.h))
    built = [...lamps, h.boxes([[s.side * 4, 0.016, 0.3, 0, 0.114, 0, 0xf4f1e6]], s.at(2.7), s.h), h.stripGate(s.at(len), s.h)]
    light(0)
  }
  const light = (k) => lamps.forEach((m, i) => { m.visible = i === k })
  // Both cars to the line.
  function lineUp() {
    const { s, cars } = dressed, { foe, mode, length, distance } = night, mood1 = mood(foe, h.random)
    park()
    const { damage } = car
    Object.assign(car, h.makeCar(0, 0, 0))
    put(car, s.at(0, -s.side), { damage, gas: 0 })
    car.surge = 0
    car.hidden = false
    const there = s.at(0, s.side)
    if (!cars.has(foe.id)) cars.set(foe.id, { at: s.at(3, -s.park), a: h.actors.add({ id: 'strip:' + foe.id, build: foe.car, ...there, y: height(there), name: full(foe) }) })
    light(0)
    const { a } = cars.get(foe.id), first = !h.deeds.count(TOLD)
    put(a.car, there, { damage: 0 })
    const bottle = mode === 'class' ? (night.b.bottle ? 'open' : 'shut') : (motorOnly(foe) ? 'shut' : 'open')
    const distTag = distance && distance.id !== 'quarter' ? '  ·  ' + distance.short : ''
    const q = runs.set({ kind: 'strip', line: s.line, s0: 12, length: length ?? LENGTH, foe: { ...mood1, first: foe.first }, a, off: s.side, bottle, stripKing: drags.stripKing, title: (night.stage ? 'The final  ·  ' : 'First run  ·  ') + full(foe) + distTag })
    Object.assign(q, { phase: 'set', pause: first ? 5 : 1.5, burnGrace: 0, tree: createTree({ random: h.random }), from: q.r.s, hint: 'W+S to warm tyres, or hold Space when ready' })
    if (first) {
      h.deeds.add(TOLD)
      say('Hold W+S in the pre-stage burnout box to warm your tyres, then hold Space and W with the needle in the green. Let go of Space on green; press E in the green to shift quicker', 10, { level: 'story' })
    }
  }
  function stripStep(q, dt) {
    if (q.phase === 'set') {
      // Pre-stage burnout box (W+S) holds staging for up to 6s while warming tyres 0-100%.
      if (q.burnoutBox && q.burnGrace < 6) { q.burnGrace += dt; return }
      // The robot starts when he holds the car on the line; the crowd does not wait for ever.
      q.pause -= dt
      if (q.pause <= 0 && (car.handbrake || q.pause < -12)) { q.phase = 'tree'; q.hint = 'Needle in the green. Let go of Space on green' }
      return
    }
    const lit = q.tree.step(dt)
    q.green = q.tree.since
    q.amber = q.tree.light === 'amber'
    if (lit === 'amber') { light(1); h.playToneFX('drop', 0.35) }
    if (lit === 'green') { light(2); h.stage.event('race-go') }
  }
  // The goal card of the evening.
  function card() {
    if (!night) return null
    const q = runs.now
    const shut = night.mode === 'class' ? !night.b.bottle : motorOnly(night.foe)
    return { text: (night.stage ? 'Final against ' : 'First run against ') + night.foe.first, meta: (shut ? 'Motor only, boost shut' : 'Boost open') + '  ·  ' + night.distance.short + '  ·  ' + money(night.prize) + ' to win', progress: (night.stage + (q?.me.slip ? 1 : 0)) / 2 }
  }
  const word = (p, k) => { const t = p.says?.[k]; return t ? el('p', 'rw-quote', '“' + t + '”  ' + p.first) : '' }
  function semiCard(semi) {
    const [a, b] = semi.contenders, box = el('div', 'rw-slip')
    const row = (l, v1, v2, lead = 0) => { const r = el('div', lead < 0 ? 'won' : lead > 0 ? 'lost' : ''); r.append(el('span', '', l), el('b', '', v1), el('b', '', v2)); box.append(r) }
    row('Other semi-final', a.p.first, b.p.first)
    row('Reaction', seconds(a.react), seconds(b.react), a.react - b.react)
    row('Half', seconds(a.half), seconds(b.half), a.half - b.half)
    row('Finish', seconds(a.total), seconds(b.total), a.total - b.total)
    row('Trap speed', round(a.kmh) + ' km/h', round(b.kmh) + ' km/h', b.kmh - a.kmh)
    return box
  }
  function stripOver(q, v) {
    const { foe, m, b, prize, stage, mode, klass, distance, entryFee } = night, site = m.site.id, name = h.FLEET[h.build.vehicle].name
    // The first start too early of an evening is forgiven.
    if (v.why === 'foul' && !night.warned) {
      night.warned = true
      say('Too early. That is your one warning  ·  back to the line', 4, { level: 'alarm' })
      runs.clear()
      return lineUp()
    }
    const isQuarter = !distance || distance.id === 'quarter'
    const best = isQuarter ? drags.ran(site, h.build.vehicle, q.me.slip, v.won) : drags.ranFormat(distance.id, h.build.vehicle, q.me.slip, v.won)
    const was = isQuarter ? drags.best(site, h.build.vehicle) : drags.bestFormat(distance.id, h.build.vehicle)
    const table = runs.slip(best ? 'Your best here with the ' + name : was ? 'Your best here with the ' + name + ': ' + seconds(was.time) : '')
    const up = mode === 'classic' && v.won && drags.beat(foe.id), quote = word(foe, v.won ? 'lose' : 'win')
    if (q.me.slip && isQuarter) h.deeds.low('drag-time', q.me.slip.time)
    if (best) h.cue('new-best')
    runs.clear()
    if (v.won && !stage) {
      const { next, beaten, otherSemi } = night
      const title = 'You beat ' + foe.first + ' ' + margin(v)
      const [cA, cB] = otherSemi.contenders
      const showFinal = () => {
        if (!night?.waitingFinal) return
        const parts = [quote, table]
        if (otherSemi.watched) {
          parts.push(semiCard(otherSemi))
          const betNote = otherSemi.bet
            ? (otherSemi.bet.won ? 'Side bet won! +' + money(otherSemi.bet.profit) + ' on ' + otherSemi.bet.pick.first + ' (' + otherSemi.bet.odds + '×).' : 'Side bet lost (−' + money(otherSemi.bet.stake) + ' on ' + otherSemi.bet.pick.first + ').')
            : full(next.p) + ' beat ' + beaten.p.first + ' in ' + seconds(next.total) + '.'
          parts.push(el('p', '', betNote + ' Your final is against ' + full(next.p) + ' for ' + money(prize) + '.'))
        } else {
          parts.push(el('p', '', 'Other semi-final on the line: ' + full(cA.p) + ' (' + otherSemi.odds[0] + '×) vs ' + full(cB.p) + ' (' + otherSemi.odds[1] + '×). Back a runner with a side bet, watch the heat, or head straight to the final for ' + money(prize) + '.'))
          const stake = SIDE_BET_STAKES.find((s) => s <= h.wallet.cash) ?? 0
          if (stake > 0) {
            parts.push(
              h.button('Side bet ' + money(stake) + ' on ' + cA.p.first + ' (' + otherSemi.odds[0] + '×)', () => { placeSideBet(cA.p.id, stake); showFinal() }),
              h.button('Side bet ' + money(stake) + ' on ' + cB.p.first + ' (' + otherSemi.odds[1] + '×)', () => { placeSideBet(cB.p.id, stake); showFinal() }),
            )
          }
          parts.push(h.button('Watch other semi-final', () => { otherSemi.watched = true; showFinal() }))
        }
        parts.push(
          h.button('To the line, against ' + next.p.first, () => { if (!night) return; night.waitingFinal = null; h.closePanel(); Object.assign(night, { stage: 1, foe: next.p }); lineUp() }, 'rw-main'),
          h.button('Leave the strip', () => { if (night) night.waitingFinal = null; leave(false, 'Left the strip'); h.closePanel() }),
        )
        h.panel(title, parts)
      }
      night.waitingFinal = { title, show: showFinal }
      return showFinal()
    }
    // Second place gets its entry back.
    if (!v.won && stage) h.pay(entryFee ?? b.entry, 'Drag night  ·  second place', 'races')
    const wasKing = drags.stripKing
    if (v.won) {
      h.job.pay = prize
      drags.won(m.stamp)
      if (mode === 'class' && klass) drags.wonClass(klass)
      h.deeds.add('drag-night-won')
      h.deeds.tell('drag-night', { name: foe.first })
    }
    const newlyKing = v.won && !wasKing && drags.stripKing
    leave(v.won, v.why === 'line' ? foe.first + ' was quicker' : 'Out  ·  ' + margin(v))
    if (v.won) {
      h.playToneFX('streak')
      h.showCallout(newlyKing || (up && drags.top) ? 'King of the strip' : mode === 'class' ? 'Class ' + klass + ' bracket won' : 'Drag night won', '+' + money(paid) + '  ·  ' + (newlyKing ? STRIP_KING_PERK.text : rungs()), 'gold', 4)
    }
    const left = NIGHTLY - drags.wins(m.stamp), next = bracket(drags.rung)
    h.panel(v.won ? (up && drags.top ? 'Nobody left to beat' : 'The night is yours') : stage ? 'Second tonight' : 'Out  ·  ' + margin(v), [quote, table,
      el('p', '', (v.won ? money(paid) + ' for the winner. ' : stage ? 'Second place gets the ' + money(entryFee ?? b.entry) + ' entry back. ' : '') + (newlyKing ? 'Strip King unlocked: ' + STRIP_KING_PERK.text + ' ' : '') + (drags.top ? 'Everybody on the strip is behind you.' : full(STRIP[drags.rung]) + ' is the next one above you.')),
      left > 0 && h.button('Again  ·  ' + money(next.entry) + ' in, ' + money(purse(drags.rung, drags.wins(m.stamp))) + ' to win', () => { h.closePanel(); const t = enter(); if (t) say(t, 4) }, v.won ? '' : 'rw-main'),
      h.button('Back to the streets', h.closePanel, v.won || left <= 0 ? 'rw-main' : '')].filter(Boolean))
  }
  // The evening is over for him, one way or another: the road opens again.
  function leave(won, why) {
    night = null
    paid = 0
    if (h.job?.id === 'drag-night') h.end(won, why)
    h.$('result').hidden = true // the panel of the strip says it all
    close()
  }
  function close() {
    if (runs.now?.kind === 'strip') runs.clear()
    park()
    for (const m of built) { h.scene.remove(m); m.geometry.dispose(); m.material.dispose() }
    built = []
    lamps = []
  }

  // ---- the board and the Papers -----------------------------------------------------------------------------------------
  const rungs = () => (drags.top ? 'everybody on the strip beaten' : drags.rung + ' of ' + STRIP.length + ' beaten')
  const when = (n) => (n.days ? n.day : 'today') + ' at ' + OPENS + ':00'
  function board({ button, tags }) {
    const m = tonight(), n = m ? null : nextMeeting(h.calendar.date, h.hour), site = (m ?? n).site, s = strip(site), d = from(s), here = m && d < HERE
    const row = button('', () => { h.closePanel(); if (here) return invite(m); h.setGps('Drag night', s.x, s.z); say('Sat-nav  ·  to the drag night at ' + site.name, 4) }, 'rw-strip rw-wide')
    row.dataset.key = 'G'
    row.append(el('strong', '', 'G  ' + site.name + '   ·   ' + (m ? 'on now, until ' + h.clockOf(CLOSES) + '' : when(n))),
      el('small', '', 'Four cars, two runs of 402 m from a green robot. ' + (here ? 'You are at the line: put your name down.' : 'The sat-nav shows the way.')),
      tags([['pay', money(purse(drags.rung, m ? drags.wins(m.stamp) : 0)) + ' to win'], ['', money(bracket(drags.rung).entry) + ' to enter'], ['', rungs()], ['', d < 1000 ? round(d / 10) * 10 + ' m away' : round(d / 1000) + ' km away']]))
    return [row, !m && !h.job && button('Wait until ' + (n.days ? when(n) : OPENS + ':00'), () => { h.closePanel(); if (h.staying?.()) return; h.passTime(n.hours + 0.05); say(h.calendar.label + '  ·  ' + h.clockOf(h.hour), 4, { key: 'time' }) })].filter(Boolean)
  }
  function rung(p, i) {
    const r = el('div', 'rw-rung' + (i === drags.rung ? ' next' : '')), dot = el('i')
    dot.style.background = i < drags.rung ? 'var(--mint)' : '#5c6a7a'
    r.append(el('b', '', STRIP.length - i + ''), dot, el('strong', '', full(p)), el('span', '', i < drags.rung ? 'Beaten' : i === drags.rung ? 'Next' : ''),
      el('small', '', h.FLEET[p.car.vehicle].name + '  ·  ' + p.from + '  ·  ' + (motorOnly(p) ? 'motor only' : 'with boost') + '  ·  ' + p.line))
    return r
  }

  return {
    pull, enter, placeSideBet, drags,
    get format() { return formatId },
    set format(id) { if (DISTANCES[id]) formatId = id },
    get race() { return runs.now },
    get meeting() { return tonight() },
    get night() { return night },
    get busy() { return !!runs.now || revving > 0 || (!!dressed && from(dressed.s) < HERE) },
    key: runs.key,
    step(dt) {
      const q = runs.now
      if (!q) return runs.idle(dt, !h.job && !!waiting() && car.handbrake && car.speed < 1.2)
      if (q.kind === 'robot') robot(q, dt)
      else stripStep(q, dt)
      runs.step(dt)
    },
    frame(dt) {
      const v = runs.frame(dt), q = runs.now
      if (v) { if (q.kind === 'robot') robotOver(q, v); else stripOver(q, v) }
      else if (q?.kind === 'robot' && q.phase === 'tree' && q.green >= 0) {
        const p = lineAt(q.line, q.s0 + q.length)
        h.beacon.visible = true
        h.beacon.position.set(p.x, h.ground(p.x, p.z) + 60, p.z)
      } else if (night?.waitingFinal && !q && !h.bust && !h.travelling && h.$('panel')?.hidden) {
        night.waitingFinal.show()
      }
      if (gone && (gone.gone || gone.dist > 240)) { gone.remove(); gone = null }
      // Dear when all at once: how quick the strangers' cars are, one a frame.
      if (h.now > 5 && times.length < STRANGERS.length) time()
      if ((look -= dt) > 0) return
      look = 0.25
      if (!night) about()
      if (!h.job) red()
    },
    began(job) {
      if (runs.now?.kind === 'robot') off()
      if (job.id !== 'drag-night') undress()
    },
    ended({ job, paid: sum }) {
      if (job.id !== 'drag-night') return
      paid = sum
      // Not by leave(): he dropped the job, or KSS did it for him.
      if (night) { night = null; close() }
    },
    landed() {
      const q = runs.now
      if (q?.kind === 'robot') { if (q.phase === 'offer' || q.green < 0) off(); else q.lost ??= 'road' } else if (q) q.lost ??= 'road'
      gone?.remove()
      gone = null
      if (dressed && !night && from(dressed.s) > ABOUT) undress()
    },
    people() {
      if (!dressed) return []
      const { s, m } = dressed, list = []
      for (const [i, m1] of [-7, 14, 30, 52, 90, LENGTH - 8].entries()) for (const k of [-1, 1]) if (!h.low || (i + (k > 0)) % 2) list.push({ key: 'strip' + m.stamp + i + k, kind: 'group', n: i === 1 ? 4 : 3, drunk: 0.15, ...s.at(m1, k * s.stand) })
      return list
    },
    marks() {
      const m = tonight(), s = m && strip(m.site)
      return s ? [{ x: s.x, z: s.z, colour: COLOUR, r: 5.5, edge: from(s) < 2500 }] : []
    },
    map(g, { X, Y }) {
      const m = tonight()
      if (!m) return
      const s = strip(m.site), x = X(s.x), y = Y(-s.z)
      g.font = '700 13px Space, sans-serif'
      g.lineWidth = 3.5
      g.strokeStyle = '#061020'
      g.fillStyle = COLOUR
      g.beginPath(); g.arc(x, y, 5, 0, 7); g.stroke(); g.fill()
      g.strokeText('Drag night', x + 9, y - 8); g.fillText('Drag night', x + 9, y - 8)
    },
    jobs: (b) => [{ tab: 'races', title: 'Drag nights', rows: board(b) }],
    papers: () => [{
      tab: 'Drag nights', at: 21,
      body() {
        const r = drags.runs, q = drags.quickest, chips = el('div', 'rw-status'), list = el('div', 'rw-ladder'), n = tonight() ? null : nextMeeting(h.calendar.date, h.hour)
        chips.append(h.chip('Beaten', drags.rung + ' of ' + STRIP.length), h.chip('Runs won', r.won + ' of ' + (r.won + r.lost)), h.chip('Quickest', q ? seconds(q.time) : '—'), h.chip('With the', q ? h.FLEET[q.vehicle].name : '—'))
        list.append(...STRIP.map(rung).reverse())
        const clsRow = el('div', 'rw-status')
        for (const k of Object.keys(CLASS_BRACKETS)) clsRow.append(h.chip('Class ' + k, drags.classWins(k) ? drags.classWins(k) + ' won' : '—'))
        const sb = drags.sideBets
        const kingLine = el('p', '', drags.stripKing ? 'Strip King perk active: ' + STRIP_KING_PERK.text : 'Beat all 8 rungs or win every Class D–S bracket to unlock Strip King (' + STRIP_KING_PERK.text + ').')
        const betLine = el('p', '', 'Distance formats: 1/8 mile, 1/4 mile, and 1/2 mile (out-of-town strips). Pre-stage burnout (W+S) widens the green launch window. Side bets: ' + sb.won + ' won, ' + sb.lost + ' lost' + (sb.won + sb.lost ? ' (' + (sb.profit >= 0 ? '+' : '−') + money(abs(sb.profit)) + ')' : '') + '.')
        return [el('p', '', 'Fridays in Simmonds Street, Saturdays on a long road out of town, from ' + OPENS + ':00 until ' + h.clockOf(CLOSES) + '. ' + (n ? 'Next: ' + n.site.name + ', ' + when(n) + '.' : 'It is on now.') + ' The board shows the way: J, then G.'), chips, kingLine, clsRow, betLine,
          el('p', '', 'Hold Space and W with the needle in the green, and let go of Space when the robot goes green. The gears change by themselves; press E in the green and it is quicker. The same start works at any red robot with two lanes: hold Space and W, and somebody may pull up.'), list]
      },
    }],
    dispose() { if (runs.now) runs.clear(); undress(); close(); gone?.remove() },
  }

  // Four times a second: the meeting is dressed while he is about, and takes his name at the line.
  function about() {
    const m = tonight(), s = m && strip(m.site), d = s ? from(s) : Infinity
    if (dressed && (m?.stamp !== dressed.m.stamp || d > ABOUT + 120)) undress()
    if (!m) return
    if (!dressed && d < ABOUT && !h.job && !h.travelling && city.has(floor(s.x / h.TILE), floor(-s.z / h.TILE))) dress(m)
    if (dressed && d < HERE && car.speed < 3 && !dressed.asked && free() && h.quiet()) { dressed.asked = true; invite(m) }
    if (d > HERE * 2.5 && dressed) dressed.asked = false
    // Word goes round, once a night.
    if (told !== m.stamp && h.now > 20 && free() && h.quiet()) { told = m.stamp; say('Drag night at ' + m.site.name + ' until ' + h.clockOf(CLOSES) + '  ·  J, then G', 6, { level: 'story' }) }
  }
  // And whether he stands first at a red robot, and who sees him there.
  function red() {
    if (car.speed > 2) wait -= 0.25
    if (!waiting() || car.speed > 0.6 || !free()) { still = revving = 0; return }
    still += 0.25
    revving = revs() ? revving + 0.25 : 0
    const n = streets()?.near.find((x) => ['coming', 'ahead', 'cruise', 'company'].includes(x.state) && x.same && abs(x.gap) < 80 && !x.dragged)
    // One who is asking for a duel on the card is not pulled away from it, unless he revs.
    if (n && still >= 0.5 && (n.card ? revving >= CALL : h.quiet()) && pull(n)) { n.dragged = true; return }
    if (still < 0.5 || !h.quiet() || (revving < CALL || h.now < again) && (wait > 0 || !h.spotlight.free)) return
    if (!pull() && wait <= 0) wait = 3
  }
}
