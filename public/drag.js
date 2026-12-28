// A quarter of a mile from robot to robot: the rules of a drag race, for one that starts at a red light and for the
// drag nights. The revs before the green, the start itself (too early, a bog, wheelspin), changing up by hand, the
// time slip, the eight people of the drag nights, when and where those are, and what was saved.
// Pure: dragstrip.js puts the cars to it.
//
//   createRun({ length, wet })          one car's run from the line
//     run.step(dt, { green, s, speed, gas, hand, rpm, gear })   → [{ type }]: foul, away, half, shift, home
//        green: seconds since the robot went green, below zero before      s: metres since the line
//     run.revs, run.window            the needle on the line, and where the tyres just hold
//     run.cut, run.box                what drive() has to know of it (handling.js car.cut and car.box)
//     run.up(rpm, gear)               he changes up himself: 'perfect', 'early', 'late', or null in top
//     run.slip                        { react, start, t100, half, time, total, kmh, shifts } once he is home
//   elapsed({ tune, body, react, start, bottle, box })   the slip of a car on an empty strip, driven by nobody
//   createTree({ random })              the robot over the strip: red, amber, green
//   meeting(date, hour)                 the drag night that is on: { site, stamp }, or null
//   nextMeeting(date, hour)             the next one: { site, day, hours }
//   bracket(rung)                       who the other three are, and what it costs and pays
//   createDrags(storage)                how far he is, his best slips, what he won tonight
import { makeCar, drive } from './handling.js'
import { person } from './ladder.js'

const { max, min, floor, round, exp } = Math
const clamp = (v, a, b) => max(a, min(b, v))

export const DRAG_KEY = 'need-for-kassie:drag:1'
export const LENGTH = 402.336 // a quarter of a mile
export const FOUL = 0.35 // metres a car may creep before the green
export const SHIFT = [0.86, 0.99] // the needle, between which a change of gear costs nothing
const HUNDRED = 100 / 3.6
const IDLE = 0.12, RISE = 1.15, FALL = 0.85 // the needle on the line, and how fast it goes, a second
const MIDDLE = 0.67, HALF = 0.085 // the window on a dry road and half its width
// A start with too few revs bogs down, one with too many spins its wheels: seconds, and the share of the drive lost.
const LOST = { bog: [0.35, 0.72], spin: [0.5, 0.5] }
const LIMITER = 0.55 // seconds against the limiter before the box helps itself
const LATE = 12 // seconds after the green at which nobody waits for him any more

export const cutAfter = (start, t) => (LOST[start] && t < LOST[start][0] ? LOST[start][1] : 0)

export function createRun({ length = LENGTH, wet = 0 } = {}) {
  const middle = MIDDLE - 0.09 * wet, half = HALF - 0.025 * wet
  let clock = 0, limiter = 0, held = false, byHand = false, t100 = null, mid = null
  const run = {
    window: [middle - half, middle + half], state: 'line', revs: IDLE, cut: 0, box: undefined,
    start: null, react: null, slip: null, shifts: [],
    get time() { return clock },
    up(rpm, gear) {
      if (run.state !== 'run' || gear >= 6 || gear < 1) return null
      const grade = rpm < SHIFT[0] ? 'early' : rpm > SHIFT[1] ? 'late' : 'perfect'
      byHand = true
      limiter = 0
      run.shifts.push(grade)
      run.box = grade === 'perfect' ? 2 : 1
      return grade
    },
    step(dt, { green, s, speed, gas = 0, hand = false, rpm = 0, gear = 1 }) {
      const news = []
      if (run.state === 'over') return news
      if (run.state === 'line') {
        const to = IDLE + (1 - IDLE) * gas
        run.revs = to > run.revs ? min(to, run.revs + RISE * dt) : max(to, run.revs - FALL * dt)
        if (hand && speed < 1) {
          // On the handbrake: the engine turns, the car stands.
          run.cut = 1
          if (gas > 0.05) held = true
        } else {
          run.cut = 0
          if (!hand && gas > 0.05) {
            run.start = !held || run.revs < run.window[0] ? 'bog' : run.revs > run.window[1] ? 'spin' : 'perfect'
            run.react = max(0, green)
            run.state = 'run'
            news.push({ type: 'away', start: run.start, react: run.react })
          } else if (!gas) held = held && hand
        }
        if (run.state === 'line') {
          if (green > LATE) { run.state = 'over'; news.push({ type: 'late' }) }
          return news
        }
      }
      clock += dt
      if (green < 0 && s > FOUL) {
        run.state = 'over'
        run.cut = 0
        run.box = undefined
        news.push({ type: 'foul' })
        return news
      }
      run.cut = cutAfter(run.start, clock)
      // drive() has taken the gear by now. Against the limiter for too long in one he holds himself, the box takes the next.
      run.box = byHand ? 0 : undefined
      if (byHand && gear < 6 && rpm > 0.995) {
        if ((limiter += dt) > LIMITER) { limiter = 0; run.box = 1; run.shifts.push('late'); news.push({ type: 'shift', grade: 'late' }) }
      } else limiter = 0
      if (t100 === null && speed >= HUNDRED) t100 = clock
      if (mid === null && s >= length / 2) { mid = clock - (s - length / 2) / max(1, speed); news.push({ type: 'half', time: mid }) }
      if (s >= length) {
        const past = (s - length) / max(1, speed)
        run.state = 'over'
        run.cut = 0
        run.box = undefined
        run.slip = { react: run.react, start: run.start, t100, half: mid, time: clock - past, total: green - past, kmh: speed * 3.6, shifts: run.shifts.slice() }
        news.push({ type: 'home', slip: run.slip })
      }
      return news
    },
  }
  return run
}

// box: null the automatic, or a grade for all five changes by hand.
export function elapsed({ tune, body, react = 0.25, start = 'perfect', bottle = false, box = null, length = LENGTH, grip = 1 }) {
  const dt = 1 / 120, c = makeCar(0, 0, 0), run = createRun({ length }), env = { grip, corner: 1, assist: 1, dt }, mid = (run.window[0] + run.window[1]) / 2
  const gas = start === 'spin' ? 1 : start === 'bog' ? 0.1 : (mid - IDLE) / (1 - IDLE)
  let t = -2
  while (t < 60 && !run.slip) {
    const go = t >= react
    c.cut = run.cut
    c.box = run.box
    drive(c, { gas: go ? 1 : gas, brake: 0, dir: 0, hand: !go, boost: bottle && go }, tune, env, null, body)
    t += dt
    run.step(dt, { green: t, s: -c.z, speed: c.speed, gas: go ? 1 : gas, hand: !go, rpm: c.rpm, gear: c.gear })
    if (box && run.state === 'run' && c.gear < 6 && c.shift <= 0 && (box === 'early' ? c.rpm > 0.72 : box === 'perfect' && c.rpm > 0.915 - 0.02 * (c.gear < 2))) run.up(c.rpm, c.gear)
    // Late: by hand from the first change on, and then he waits for the limiter.
    if (box === 'late' && run.state === 'run' && !run.shifts.length && c.rpm > 0.6) { run.up(c.rpm, c.gear); run.shifts.length = 0 }
  }
  return run.slip
}

// The robot over the strip. The red takes a moment that nobody knows, the amber always the same.
export const AMBER = 0.9
export function createTree({ random = Math.random } = {}) {
  const red = 1.3 + random() * 1.5
  let t = -red - AMBER
  const tree = {
    light: 'red',
    get since() { return t },
    step(dt) {
      t += dt
      const light = t >= 0 ? 'green' : t >= -AMBER ? 'amber' : 'red'
      if (light === tree.light) return null
      return (tree.light = light)
    },
  }
  return tree
}

// ---- the people of the drag nights -----------------------------------------------------------------------------------
// From the bottom up, five on the motor alone and three with a bottle of boost. Some are on the Street Ladder too
// (ladder.js). react: seconds; start: how theirs usually is; miss: how often it is a poor one.
export const STRIP = [
  {
    id: 'frikkie', first: 'Frikkie', nick: 'Choke', from: 'Brakpan', react: 0.5, start: 'bog', miss: 0,
    car: { vehicle: 9, paint: 7, glow: 0, graphics: 0, rims: 0, exhaust: 1 },
    line: 'lets the engine warm up until the neighbours complain',
    says: { dare: 'She is old, she is loud, and she is paid off', win: 'Slow and steady! Well, steady', lose: 'You could have waited for me at the other end' },
  },
  {
    id: 'dineo', first: 'Dineo', nick: 'Smoke Break', from: 'Tsakane', react: 0.34, start: 'spin', miss: 0,
    car: { vehicle: 1, paint: 6, glow: 6, graphics: 2, rims: 2, exhaust: 2, front: 1 },
    line: 'all smoke for the first fifty metres, all car after that',
    says: { dare: 'If you can still see me, I am not trying', win: 'That smell? That is winning', lose: 'My tyres left before I did' },
  },
  { id: 'karabo', react: 0.22, start: 'perfect', miss: 0.15 },
  {
    id: 'refilwe', first: 'Refilwe', nick: 'Redband', from: 'Atteridgeville', react: 0.45, start: 'perfect', miss: 0.15,
    car: { vehicle: 21, paint: 0, glow: 1, graphics: 3, rims: 3, exhaust: 2, kit: 1 },
    line: 'changes gear like other people snap their fingers',
    says: { dare: 'Listen to the changes. That is how it should sound', win: 'Five gears, five gifts', lose: 'You were in my mirror and then you were my view' },
  },
  {
    id: 'wikus', first: 'Wikus', nick: 'Diff Lock', from: 'Vanderbijlpark', react: 0.38, start: 'perfect', miss: 0.12,
    car: { vehicle: 19, paint: 1, glow: 2, graphics: 4, rims: 4, exhaust: 3, coat: 2, stance: 1, stage: 1, diff: 2 },
    line: 'brings two tons to the line and gets all of it moving',
    says: { dare: 'Everybody laughs at the bakkie. Once', win: 'And I have the braai in the back', lose: 'I will take out the braai. Then we go again' },
  },
  { id: 'naledi', react: 0.3, start: 'perfect', miss: 0.12, car: { engine: 1, boost: 0 } },
  {
    id: 'vusi', first: 'Vusi', nick: 'Half Track', from: 'Tembisa', react: 0.42, start: 'perfect', miss: 0.1,
    car: { vehicle: 12, paint: 3, glow: 4, graphics: 5, rims: 5, exhaust: 4, kit: 2, engine: 1 },
    line: 'is behind at the half, every time, and never at the end',
    says: { dare: 'Enjoy the first two hundred metres. They are yours', win: 'The race has two halves, my friend', lose: 'Now I know what it looks like from there' },
  },
  { id: 'sipho', react: 0.14, start: 'perfect', miss: 0.06, car: { engine: 1, boost: 2, stage: 1 } },
]
export const MOTOR = 5 // so many of them run without a bottle, and so does whoever runs against them
for (const p of STRIP) {
  const known = person(p.id)
  if (known) Object.assign(p, { ladder: true, first: known.first, nick: known.nick, from: known.from, line: known.line, car: { ...known.car, ...p.car }, says: known.says })
}
export const racer = (id) => STRIP.find((p) => p.id === id) ?? null

// Cars that pull up next to him at a red robot, one for about every pace.
export const STRANGERS = [
  { name: 'Silver Bafana', car: { vehicle: 9, paint: 7, exhaust: 3, rims: 3 } },
  { name: 'Pink Spaza GT', car: { vehicle: 1, paint: 6, glow: 6, exhaust: 2 } },
  { name: 'Yellow Vaya', car: { vehicle: 0, paint: 1, glow: 2, graphics: 2, roof: 1 } },
  { name: 'Lime Kasi Turbo', car: { vehicle: 10, paint: 2, glow: 3, graphics: 4, kit: 1 } },
  { name: 'Blue Bergwind', car: { vehicle: 21, paint: 4, glow: 4, exhaust: 2 } },
  { name: 'Purple Kasi Box', car: { vehicle: 17, paint: 5, glow: 5, rims: 4, exhaust: 3 } },
  { name: 'Silver Bhubesi', car: { vehicle: 11, paint: 7, tint: 2, exhaust: 4 } },
  { name: 'Orange Highveld RS', car: { vehicle: 4, paint: 0, graphics: 3, front: 1 } },
  { name: 'Orange Ingwe', car: { vehicle: 12, paint: 0, glow: 1, kit: 2 } },
  { name: 'Blue Igoli', car: { vehicle: 20, paint: 4, glow: 11, kit: 1 } },
]

// How somebody gets off the line this time.
export function mood(p, random = Math.random) {
  const poor = random() < p.miss
  return { react: max(0.05, p.react + (random() - 0.5) * 0.12 + (poor ? 0.12 : 0)), start: poor ? (random() < 0.5 ? 'bog' : 'spin') : p.start }
}

// ---- when and where ----------------------------------------------------------------------------------------------------
// Friday nights in town, Saturday nights out where the road is long: two straights by turns. from, to: latitude and
// longitude. Metres from the middle of the road: side, each of the two on the line; park, the cars that wait; stand,
// the people. Simmonds Street has its strip in dash.js.
export const OPENS = 19, CLOSES = 2
export const SITES = {
  simmonds: { id: 'simmonds', name: 'Simmonds Street', area: 'Newtown', side: 1.85, park: 5.7, stand: 8.6 },
  orient: { id: 'orient', name: 'the Orient Hills straight', area: 'Magaliesburg road', from: [-26.056254, 27.623282], to: [-26.053396, 27.635634], side: 2.5, park: 8, stand: 10.5 },
  bronkhorst: { id: 'bronkhorst', name: 'the Bronkhorstspruit straight', area: 'east of Pretoria', from: [-25.739259, 28.706523], to: [-25.727478, 28.703333], side: 2.5, park: 8, stand: 10.5 },
}
const DAY = 86400000
const stampOf = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()
// The site of the night that begins on this day, or null.
function siteOf(d) {
  if (d.getDay() === 5) return SITES.simmonds
  if (d.getDay() !== 6) return null
  return floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY + 4) / 7) % 2 ? SITES.orient : SITES.bronkhorst
}
export function meeting(date, hour) {
  const d = new Date(date)
  if (hour < CLOSES) d.setDate(d.getDate() - 1)
  else if (hour < OPENS) return null
  const site = siteOf(d)
  return site && { site, stamp: stampOf(d) }
}
export function nextMeeting(date, hour) {
  const d = new Date(date)
  for (let k = hour < OPENS ? 0 : 1; ; k++) {
    const e = new Date(d)
    e.setDate(e.getDate() + k)
    const site = siteOf(e)
    if (site) return { site, day: e.getDay() === 5 ? 'Friday' : 'Saturday', days: k, hours: k * 24 + OPENS - hour }
  }
}

// ---- the bracket -----------------------------------------------------------------------------------------------------------
// Four cars, two runs. The other three are the next above him: the lowest of them first, and in the final whoever wins
// the other run. From the top he defends his place against the last three.
export function bracket(rung) {
  const at = clamp(rung, 0, STRIP.length - 3)
  return { first: STRIP[at], others: [STRIP[at + 1], STRIP[at + 2]], entry: ENTRY[at], purse: PURSE[at] }
}
export const ENTRY = [200, 300, 500, 800, 1200, 2000]
export const PURSE = [1600, 2400, 4000, 6500, 10000, 18000]
// The same night again pays half, then a quarter, and after NIGHTLY wins they do not take his name any more.
export const NIGHTLY = 3
export const purse = (rung, wins) => round((bracket(rung).purse * [1, 0.5, 0.25][min(2, wins)]) / 50) * 50
// Whether the bottle stays shut in a run between these.
export const motorOnly = (...people) => people.every((p) => STRIP.indexOf(p) < MOTOR)

// ---- what is remembered -------------------------------------------------------------------------------------------------------
const whole = (v, least, most) => Number.isInteger(v) && v >= least && v <= most
export function createDrags(storage) {
  let rung = 0, best = {}, night = { stamp: 0, wins: 0 }, runs = [0, 0]
  try {
    const s = JSON.parse(storage?.getItem(DRAG_KEY) ?? 'null')
    if (whole(s?.rung, 0, STRIP.length)) rung = s.rung
    if (Array.isArray(s?.runs) && s.runs.length === 2 && s.runs.every((n) => whole(n, 0, 1e6))) runs = s.runs
    if (whole(s?.night?.stamp, 0, 1e8) && whole(s.night.wins, 0, 1e4)) night = { stamp: s.night.stamp, wins: s.night.wins }
    for (const [at, list] of Object.entries(s?.best ?? {})) if (at === 'robot' || SITES[at]) for (const [v, b] of Object.entries(list ?? {})) {
      if (whole(Number(v), 0, 99) && Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(n) && n >= 0) && b[0] > 4) (best[at] ??= {})[v] = b
    }
  } catch {}
  function save() { try { storage?.setItem(DRAG_KEY, JSON.stringify({ rung, best, night, runs })) } catch {} }
  const drags = {
    get rung() { return rung },
    get top() { return rung >= STRIP.length },
    get runs() { return { won: runs[0], lost: runs[1] } },
    // How often he has won this night's bracket.
    wins: (stamp) => (night.stamp === stamp ? night.wins : 0),
    best(at, vehicle) { const b = best[at]?.[vehicle]; return b ? { time: b[0], half: b[1], kmh: b[2], react: b[3] } : null },
    // His quickest slip over any strip, with any car.
    get quickest() {
      let q = null
      for (const [at, list] of Object.entries(best)) for (const [v, b] of Object.entries(list)) if (!q || b[0] < q.time) q = { at, vehicle: Number(v), time: b[0], kmh: b[2] }
      return q
    },
    // A run is over; slip: null when he never got home. Whether it was his best here with this car.
    ran(at, vehicle, slip, won) {
      runs[won ? 0 : 1]++
      const old = drags.best(at, vehicle), better = !!slip && slip.time > 4 && (!old || slip.time < old.time)
      if (better) (best[at] ??= {})[vehicle] = [slip.time, slip.half ?? 0, slip.kmh, slip.react].map((n) => round(n * 1000) / 1000)
      save()
      return better
    },
    // He beat somebody of the strip: their place is behind him. Whether he went up.
    beat(id) {
      const i = STRIP.findIndex((p) => p.id === id)
      if (i < rung) return false
      rung = i + 1
      save()
      return true
    },
    won(stamp) {
      night = { stamp, wins: drags.wins(stamp) + 1 }
      save()
    },
  }
  return drags
}
