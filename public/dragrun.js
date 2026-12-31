// One drag race between two real cars: the other driver's hands and feet, the player's start and gears, the robot and
// the rev bar on the screen, and the time slip when both are home (drag.js has the rules). Where it is run, against
// whom and for what is dragstrip.js's business.
//
//   const runs = createDragRun(h)
//     runs.set({ kind, line, s0, length, foe, a, off, bottle, title })   → q, the race that is on: runs.now
//        kind       'robot' in the street, 'strip' on a closed road
//        line, s0   the road as a line (freeway.js), and the metres along it at which the player stands
//        foe        { first, react, start }: the other driver      a   their car (actors.js)      off   their lane
//        bottle     'shut' nobody has boost, 'open' the foe opens theirs, 'mine' the foe does when the player does
//        title      stands over the rev bar
//     q.phase       'offer' he may still say no, 'set' on the line, 'tree' it counts, 'over' it is decided
//     q.green       seconds since the green, below zero before it. Whoever has the robot keeps it
//     q.hint        the words under the rev bar before the start       q.level   the other car stands next to him
//     runs.step(dt)              after the car has moved        runs.key(e)    he changes up by hand
//     runs.idle(dt, on)          no race is on: whether his engine turns against the handbrake and the car stands
//     runs.frame(dt)             → { won, why, by } once, when it is decided, else null. why: 'line', 'foul', 'late',
//                                'road', 'wreck' or 'out'; by: the seconds between them
//     runs.slip(note)            the time slip, his against theirs
//     runs.show(head, won, box)  a slip on the screen for SHOWN seconds
//     runs.clear()               nothing of the race is left on his car
import { createRun, cutAfter, SHIFT } from './drag.js'
import { locate, raceLanes, Racer } from './freeway.js'

const { min, max, abs, round, hypot, sqrt, sin, cos } = Math
const OFF = 4, WAIT = 3 // seconds off the road that lose it, and seconds whoever is home waits for the other
const SHOWN = 7
const START = { perfect: 'Perfect start', bog: 'Not enough revs', spin: 'Wheelspin' }
const GRADE = { perfect: 'Perfect change', early: 'Too early', late: 'Too late' }
const alone = (off) => Object.assign([off], { own: 1 })
// Of a street's own lanes the one nearest to where it will stand.
export const nearest = (lanes, off) => lanes.slice(0, lanes.own).reduce((a, o) => (abs(o - off) < abs(a - off) ? o : a))
export const seconds = (t) => (t > 0 && t < 100 ? t.toFixed(2) + ' s' : '—')

// How it was lost or won, for the end of a sentence.
export const margin = (v) => ({ foul: 'too early', late: 'asleep at the green', road: 'off the road', wreck: 'your car is done', out: 'the other car is out of it' }[v.why] ?? (v.by === null ? 'by a street' : 'by ' + v.by.toFixed(2) + ' s'))

export function createDragRun(h) {
  const { car, city, traffic, el } = h
  let q = null, shown = null, engine = null
  const grip = () => h.weather?.grip ?? 1

  function set({ kind, line, s0, length, foe, a, off, bottle, title = '', stripKing = false, tyreHeat = 0 }) {
    const r = new Racer({ name: foe.first }, line, locate(line, a.car.x, a.car.z).s, off, a.tune, { pace: 1.3, corner: 1, nerve: kind === 'robot' ? 0.55 : 0, random: h.random })
    const run = (mine = false) => createRun({ length, wet: h.wet, stripKing: mine && stripKing, tyreHeat: mine ? tyreHeat : 0 })
    q = {
      kind, line, s0, length, foe, a, r, off, bottle, title, me: run(true), him: run(false), at: locate(line, car.x, car.z), from: r.s, phase: 'offer', green: -99, hint: '', level: false,
      lost: null, away: 0, home: 0, settle: 0, top: 0, used: false, note: '', flash: '', until: 0, tank: car.tank, burnoutBox: false,
    }
    a.mode = 'drive'
    a.think = drives
    a.block(true)
    a.car.tank = 1
    return q
  }
  function clear() {
    car.cut = 0
    car.box = undefined
    if (!q) return
    if (q.bottle === 'shut') car.tank = q.tank
    const { a } = q
    q = null
    a.car.cut = 0
    a.think = null
    a.mode = 'stand'
    a.rolls = 6
    a.block(false)
  }

  // Whoever is near a car, for its driver to go round.
  function others(c) {
    const list = [{ x: car.x, z: car.z, v: car.speed, h: car.h, player: true }], near = (x, z) => abs(x - c.x) < 110 && abs(z - c.z) < 110
    for (let i = 0; i < traffic.n; i++) if (near(traffic.x[i], traffic.z[i])) list.push({ x: traffic.x[i], z: traffic.z[i], v: traffic.v[i], h: traffic.h[i] })
    for (const a of h.actors.list) if (a.car !== c && near(a.car.x, a.car.z)) list.push({ x: a.car.x, z: a.car.z, v: a.car.speed, h: a.car.h })
    return list
  }
  // The other one: up to the line, on the handbrake until green and a moment longer, then flat out.
  function drives(dt, a) {
    if (!q || q.a !== a) return
    const { r, foe, him } = q, k = a.input, c = a.car, see = () => others(c)
    r.car = c
    if (him.state === 'line' && (q.phase !== 'tree' || q.green < foe.react)) {
      const left = q.phase === 'offer' ? q.at.s + car.hl - c.hl - r.s : 0
      r.cap = left > 0.5 ? sqrt(2 * 3.2 * max(0, left - 0.4)) + 0.4 : 0
      const road = left > 30 && city.roadAlong(c.x, c.z, c.h, 12)
      Object.assign(k, r.steer(dt, grip(), see, alone(road ? nearest(raceLanes(road.e, !!(road.e.flags & h.F.oneway)), q.off) : q.off)))
      q.level = abs(left) < 2.2 && c.speed < 1.2
      if (left < 0.5) Object.assign(k, { gas: 0, brake: c.speed > 1.5 ? 1 : 0, hand: true, boost: false })
      return
    }
    // Home: off the gas, on the strip to a stand. The brake pedal of a car that stands is reverse.
    const home = him.state === 'over'
    r.cap = !home ? Infinity : q.kind === 'strip' ? 0 : 15
    Object.assign(k, r.steer(dt, grip(), see, q.kind === 'strip' ? alone(q.off) : h.racefield.lanes(r) ?? alone(q.off)))
    k.hand = false
    k.boost = !home && (q.bottle === 'open' ? q.green > foe.react + 0.3 : q.bottle === 'mine' && q.used)
    if (home) { if (!r.cap && c.speed < 1.5) Object.assign(k, { gas: 0, brake: 0, hand: true }); return }
    if (him.state === 'line') Object.assign(him, { state: 'run', start: foe.start, react: foe.react })
    c.cut = cutAfter(foe.start, him.time)
    him.step(dt, { green: q.green, s: r.s - q.from, speed: c.speed, gas: 1, rpm: c.rpm, gear: c.gear })
  }

  function idle(dt, on) {
    if (!on) { if (engine) { engine = null; car.cut = 0 } return }
    engine ??= createRun()
    engine.step(dt, { green: -99, s: 0, speed: 0, gas: car.gas ?? 0, hand: true })
    car.cut = 1
    car.rpm = engine.revs
  }
  const tell = (text) => { q.note = text; q.until = h.now + 1.2 }
  function step(dt) {
    if (!q) return
    const { me } = q
    q.at = locate(q.line, car.x, car.z, q.at.s)
    if (q.phase === 'over') return
    // Before he has agreed the car is his own, but the engine may turn against the handbrake.
    // During 'set' on the strip, holding W+S (gas + brake) engages the Pre-Stage Burnout Box to warm tyres 0-100%.
    const offer = q.phase === 'offer', along = car.vx * sin(q.at.h) - car.vz * cos(q.at.h)
    const warming = q.kind === 'strip' && q.phase === 'set' && me.state === 'line' && (car.gas ?? 0) > 0.5 && (car.brake ?? 0) > 0.5
    q.burnoutBox = warming
    if (q.kind === 'strip' && me.state === 'line') me.burnout(dt, warming)
    for (const x of me.step(dt, { green: q.phase === 'tree' ? q.green : -99, s: q.at.s - q.s0, speed: max(0, along), gas: car.gas ?? 0, hand: offer || warming || car.handbrake, rpm: car.rpm, gear: car.gear })) {
      if (x.type === 'foul' || x.type === 'late') q.lost ??= x.type
      else if (x.type === 'away') {
        tell(START[x.start] + (x.react > 0 ? '  ·  ' + x.react.toFixed(2) + ' s' : ''))
        q.flash = x.start
        if (x.start === 'perfect') {
          h.backfire?.(1.15)
          h.punch?.(0.2, 0)
          h.playToneFX?.('drop', 0.45)
        }
      } else if (x.type === 'shift') {
        tell(GRADE.late)
        q.flash = 'late'
      }
    }
    const line = me.state === 'line', held = line && (car.handbrake || warming)
    car.cut = offer && !held ? 0 : me.cut
    car.box = me.box
    if (held) {
      car.rpm = me.revs
      if (warming) car.slip = max(car.slip, 0.94)
      else if (me.revs > me.window[1] + 0.05) car.slip = max(car.slip, 0.6) // the tyres sing: too much
    }
    if (me.start === 'spin' && me.time < 0.5) car.slip = max(car.slip, 0.9)
    if (q.bottle === 'shut' && !offer) car.tank = 0
    else {
      if (me.stripKing && !line && !car.fire && (car.tank ?? 0) < 1) {
        car.tank = min(1, (car.tank ?? 0) + dt * 0.045 * (me.boostSpool - 1))
      }
      if (car.fire && !line) q.used = true
    }
    q.top = max(q.top, car.speed)
  }
  function key(e) {
    if (!q || q.phase === 'offer' || (e.code !== 'KeyE' && e.code !== 'KeyB')) return false
    const grade = e.repeat ? null : q.me.up(car.rpm, car.gear)
    if (grade) {
      car.box = q.me.box
      tell(GRADE[grade])
      q.flash = grade
      if (grade === 'perfect') {
        h.backfire?.(1.0)
        h.punch?.(0.15, 0)
        h.playToneFX?.('drop', 0.4)
      }
    }
    return true
  }

  function verdict() {
    const me = q.me.slip, him = q.him.slip
    if (q.lost) return { won: false, why: q.lost, by: null }
    if (!me && !him) return { won: false, why: 'late', by: null }
    if (!him) return { won: true, why: q.a.car.damage >= 1 ? 'out' : 'line', by: null }
    return me ? { won: me.total <= him.total, why: 'line', by: abs(him.total - me.total) } : { won: false, why: 'line', by: null }
  }
  function frame(dt) {
    let end = null
    if (q?.phase === 'tree') {
      if (!q.me.slip && (h.bust || h.wreck > 0 || car.damage >= 1)) q.lost ??= 'wreck'
      q.away = q.green > 0 && !q.me.slip && (city.offRoad(car.x, car.z, car.y) > 3 || q.at.d > 25) ? q.away + dt : 0
      if (q.away > OFF) q.lost ??= 'road'
      if (!q.me.slip && q.green > 45) q.lost ??= 'late'
      if (q.me.slip || q.him.slip) q.home += dt
      const both = q.me.slip && (q.him.slip || q.a.car.damage >= 1)
      if (q.lost || both || q.home > WAIT) {
        // On the strip he rolls out a moment before the slip covers the road.
        if ((q.settle += dt) > (q.kind === 'strip' && !q.lost ? 1.6 : 0.4)) { q.phase = 'over'; end = verdict() }
      }
    }
    draw()
    return end
  }

  // ---- on the screen ------------------------------------------------------------------------------------------
  const box = el('div'), lamps = el('div', 'lamps'), side = el('div', 'side'), title = el('strong'), revs = el('div', 'revs')
  const zone = el('b'), needle = el('u'), words = el('p')
  let mode = '', light = '', span = ''
  box.id = 'rw-tree'
  box.hidden = true
  lamps.append(el('i', 'red'), el('i', 'amber'), el('i', 'green'))
  revs.append(zone, needle)
  side.append(title, revs, words)
  h.root.append(box)
  const put = (e, v) => { if (e.textContent !== v) e.textContent = v }
  function says() {
    const { me } = q
    if (me.state === 'line') {
      if (q.burnoutBox) return 'Burnout box · Tyres ' + round(me.tyreHeat * 100) + '% (window wider)'
      if (me.tyreHeat > 0.04) return q.hint + '  ·  Tyres ' + round(me.tyreHeat * 100) + '%'
      return q.hint
    }
    if (me.slip) return seconds(me.slip.time) + ' for ' + round(q.length) + ' m'
    if (h.now < q.until) return q.note
    const gap = round(q.at.s - q.s0 - (q.r.s - q.from)), left = max(0, round((q.length - (q.at.s - q.s0)) / 10) * 10)
    return (gap >= 0 ? gap + ' m ahead' : -gap + ' m behind') + '  ·  ' + left + ' m to go'
  }
  function draw() {
    if (shown && (q || h.now > shown.until)) shown = null
    const want = q && (q.phase !== 'offer' || q.a.dist < 30) ? 'race' : shown ? 'slip' : ''
    if (want !== mode || (shown && shown.fresh)) {
      mode = want
      box.hidden = !mode
      box.className = mode
      if (shown) { shown.fresh = false; box.replaceChildren(...shown.parts) } else if (mode) box.replaceChildren(lamps, side)
    }
    if (mode !== 'race') return
    const lit = q.green >= 0 ? 'green' : q.amber ? 'amber' : 'red'
    if (lit !== light) { light = lit; lamps.className = 'lamps ' + lit }
    // On the line the needle is the engine against the handbrake, after it the gear he is in.
    const line = q.me.state === 'line', w = line ? q.me.window : q.me.shiftWindow, at = min(1, line ? q.me.revs : car.rpm ?? 0), s = w[0].toFixed(2) + w[1].toFixed(2)
    if (s !== span) { span = s; zone.style.left = w[0] * 100 + '%'; zone.style.width = (w[1] - w[0]) * 100 + '%' }
    needle.style.left = at * 100 + '%'
    revs.classList.toggle('in', at >= w[0] && at <= w[1])
    box.classList.toggle('perfect', h.now < q.until && q.flash === 'perfect')
    put(title, q.title)
    put(words, says())
  }

  function slip(note = '') {
    const { me: { slip: me, react }, him: { slip: him, react: theirs } } = q, out = el('div', 'rw-slip')
    const row = (label, a, b, lead = 0) => { const r = el('div', lead < 0 ? 'won' : lead > 0 ? 'lost' : ''); r.append(el('span', '', label), el('b', '', a), el('b', '', b)); out.append(r) }
    const time = (label, a, b) => row(label, seconds(a), seconds(b), a > 0 && b > 0 ? a - b : 0), kmh = (x) => (x ? round(x.kmh) + ' km/h' : '—')
    row('', 'You', q.foe.first)
    row('Reaction', react === null ? '—' : react.toFixed(2) + ' s', theirs === null ? '—' : theirs.toFixed(2) + ' s', react !== null && theirs !== null ? react - theirs : 0)
    time('To 100 km/h', me?.t100, him?.t100)
    time(round(q.length / 2) + ' m', me?.half, him?.half)
    time(round(q.length) + ' m', me?.time, him?.time)
    row('Speed there', kmh(me), kmh(him), me && him ? him.kmh - me.kmh : 0)
    time('From the green', me?.total, him?.total)
    if (note) out.append(el('p', '', note))
    return out
  }

  return {
    set, clear, step, idle, frame, key, slip,
    show(head, won, table) { shown = { parts: [el('strong', won ? 'won' : 'lost', head), table], until: h.now + SHOWN, fresh: true } },
    get now() { return q },
  }
}
