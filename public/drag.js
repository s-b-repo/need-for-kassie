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
export const BURNOUT_WIDEN = 0.065 // extra half-window width at 100% tyre heat from pre-stage burnout
export const BURNOUT_HEAT_RATE = 0.42 // tyre heat gained per second during line-lock burnout
export const BURNOUT_COOL_RATE = 0.05 // tyre heat lost per second while idling
export const STRIP_KING_SHIFT_PAD = 0.035 // Strip King perk widens perfect-shift sweet spot
export const STRIP_KING_BOOST_SPOOL = 1.25 // Strip King perk: 25% faster boost spool
export const STRIP_KING_PERK = {
  id: 'strip-king',
  name: 'Strip King',
  text: '25% faster boost spool on the strip & wider perfect-shift bonus window.',
}
export const DISTANCES = {
  eighth: { id: 'eighth', name: '1/8 mile', short: '1/8 mi', length: 201.168, payMult: 0.75, sites: ['simmonds', 'orient', 'bronkhorst'] },
  quarter: { id: 'quarter', name: '1/4 mile', short: '1/4 mi', length: LENGTH, payMult: 1.0, sites: ['simmonds', 'orient', 'bronkhorst'] },
  half: { id: 'half', name: '1/2 mile', short: '1/2 mi', length: 804.672, payMult: 1.45, sites: ['orient', 'bronkhorst'] },
}
export const DISTANCE_LIST = [DISTANCES.eighth, DISTANCES.quarter, DISTANCES.half]
export const distanceOf = (id = 'quarter') => DISTANCES[id] ?? DISTANCES.quarter
export const distancesForSite = (siteId) => DISTANCE_LIST.filter((d) => !siteId || d.sites.includes(siteId))

const HUNDRED = 100 / 3.6
const IDLE = 0.12, RISE = 1.15, FALL = 0.85 // the needle on the line, and how fast it goes, a second
const MIDDLE = 0.67, HALF = 0.085 // the window on a dry road and half its width
// A start with too few revs bogs down, one with too many spins its wheels: seconds, and the share of the drive lost.
const LOST = { bog: [0.35, 0.72], spin: [0.5, 0.5] }
const LIMITER = 0.55 // seconds against the limiter before the box helps itself
const LATE = 12 // seconds after the green at which nobody waits for him any more

export const cutAfter = (start, t) => (LOST[start] && t < LOST[start][0] ? LOST[start][1] : 0)

export function createRun({ length = LENGTH, wet = 0, tyreHeat = 0, stripKing = false } = {}) {
  const middle = MIDDLE - 0.09 * wet, baseHalf = HALF - 0.025 * wet
  let heat = clamp(Number(tyreHeat) || 0, 0, 1)
  const calcWindow = () => {
    const h = baseHalf + BURNOUT_WIDEN * heat
    return [clamp(middle - h, 0.18, 0.9), clamp(middle + h, 0.25, 0.96)]
  }
  const shiftWin = stripKing ? [max(0.75, SHIFT[0] - STRIP_KING_SHIFT_PAD), min(0.998, SHIFT[1] + 0.006)] : SHIFT
  let clock = 0, limiter = 0, held = false, byHand = false, t100 = null, mid = null
  const run = {
    window: calcWindow(), state: 'line', revs: IDLE, cut: 0, box: undefined,
    start: null, react: null, slip: null, shifts: [],
    get time() { return clock },
    get tyreHeat() { return heat },
    get burnoutReady() { return heat >= 0.75 },
    get stripKing() { return !!stripKing },
    get shiftWindow() { return shiftWin },
    get boostSpool() { return stripKing ? STRIP_KING_BOOST_SPOOL : 1 },
    burnout(dt, active = false) {
      if (run.state !== 'line' || !(dt > 0)) return { tyreHeat: heat, ready: heat >= 0.75, width: run.window[1] - run.window[0] }
      heat = active ? min(1, heat + BURNOUT_HEAT_RATE * dt) : max(0, heat - BURNOUT_COOL_RATE * dt)
      run.window = calcWindow()
      return { tyreHeat: heat, ready: heat >= 0.75, width: run.window[1] - run.window[0] }
    },
    up(rpm, gear) {
      if (run.state !== 'run' || gear >= 6 || gear < 1) return null
      const grade = rpm < shiftWin[0] ? 'early' : rpm > shiftWin[1] ? 'late' : 'perfect'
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

// ---- class brackets (D / C / B / A / S) & semi-final side bets --------------------------------------------------------
export const CLASS_BRACKETS = {
  D: {
    klass: 'D', name: 'Class D Street', entry: 300, purse: 2200, bottle: false,
    racers: [
      { id: 'd-piet', first: 'Piet', nick: 'Carburetor', from: 'Springs', react: 0.44, start: 'bog', miss: 0.12,
        car: { vehicle: 9, paint: 7, glow: 0, graphics: 0, rims: 0, wing: 0, engine: 0, tyres: 0 },
        line: 'tunes his idle by ear at the robot', says: { dare: 'Stock versus stock — no excuses', win: 'Carb beats computer tonight', lose: 'Needs a fresh set of plugs' } },
      { id: 'd-mbali', first: 'Mbali', nick: 'Rank Express', from: 'Dobsonville', react: 0.36, start: 'perfect', miss: 0.15,
        car: { vehicle: 0, paint: 1, glow: 2, graphics: 1, rims: 2, wing: 0, engine: 0, tyres: 0 },
        line: 'leaves the taxi rank in second gear', says: { dare: 'Sixteen seats and still quicker than you', win: 'Next stop is the finish line', lose: 'Forgot to drop the spare wheel' } },
      { id: 'd-gideon', first: 'Gideon', nick: 'Flat Floor', from: 'Kempton Park', react: 0.31, start: 'perfect', miss: 0.1,
        car: { vehicle: 0, paint: 3, glow: 0, graphics: 2, rims: 3, wing: 1, engine: 0, tyres: 0, exhaust: 2 },
        line: 'never lifts between shifts', says: { dare: 'Class D crown runs through me', win: 'Pure mechanical grip, boet', lose: 'Clean run — you earned Class D' } },
    ],
  },
  C: {
    klass: 'C', name: 'Class C Clubsport', entry: 600, purse: 4400, bottle: false,
    racers: [
      { id: 'c-zola', first: 'Zola', nick: 'Short Shift', from: 'Meadowlands', react: 0.34, start: 'perfect', miss: 0.14,
        car: { vehicle: 1, paint: 6, glow: 4, graphics: 1, rims: 2, wing: 1, engine: 0, tyres: 0 },
        line: 'clicks gears cleaner than a stopwatch', says: { dare: 'Light hatch, fast hands', win: 'Weight beats horsepower off the line', lose: 'You hooked up better than I expected' } },
      { id: 'c-nkosi', first: 'Nkosi', nick: 'Box Noise', from: 'KwaThema', react: 0.30, start: 'spin', miss: 0.12,
        car: { vehicle: 17, paint: 0, glow: 9, graphics: 1, rims: 4, wing: 1, engine: 0, tyres: 2, exhaust: 3 },
        line: 'leaves twin stripes all the way through first', says: { dare: 'Watch the smoke clear when I am gone', win: 'Box-shape still owns the tar', lose: 'Spun the rears a hair too long' } },
      { id: 'c-helen', first: 'Helen', nick: 'Two-Litre', from: 'Benoni', react: 0.25, start: 'perfect', miss: 0.1,
        car: { vehicle: 2, paint: 4, glow: 5, graphics: 3, rims: 3, wing: 2, engine: 0, tyres: 0, exhaust: 2 },
        line: 'cuts a razor reaction time on every tree', says: { dare: 'Do not sleep on the amber', win: 'Won it on the light', lose: 'Alright, you were awake tonight' } },
    ],
  },
  B: {
    klass: 'B', name: 'Class B Modified', entry: 1200, purse: 8600, bottle: false,
    racers: [
      { id: 'b-kobus', first: 'Kobus', nick: 'Slam Cab', from: 'Alberton', react: 0.32, start: 'perfect', miss: 0.12,
        car: { vehicle: 19, paint: 4, glow: 8, graphics: 3, rims: 4, wing: 1, engine: 0, tyres: 0, stance: 1 },
        line: 'hooks a slammed bakkie like a dragster', says: { dare: 'Lowered for business, not looks', win: 'Bakkie power takes the semi', lose: 'Wait till I bolt the slicks on' } },
      { id: 'b-ayanda', first: 'Ayanda', nick: 'Spool Up', from: 'Midrand', react: 0.26, start: 'perfect', miss: 0.1,
        car: { vehicle: 10, paint: 6, glow: 3, graphics: 1, rims: 5, wing: 1, engine: 0, tyres: 1, exhaust: 2 },
        line: 'builds full boost on the line-lock', says: { dare: 'Hear that whistle? That is your warning', win: 'Turbo spooled, race over', lose: 'Fair play — hot pass!' } },
      { id: 'b-devon', first: 'Devon', nick: 'Berg Wind', from: 'Randburg', react: 0.22, start: 'perfect', miss: 0.08,
        car: { vehicle: 21, paint: 3, glow: 5, graphics: 0, rims: 5, wing: 1, engine: 0, tyres: 0, exhaust: 3 },
        line: 'holds top speed past the traps', says: { dare: 'Class B title is mine until you prove otherwise', win: 'Pulls harder every gear', lose: 'Solid pass — Class B is yours' } },
    ],
  },
  A: {
    klass: 'A', name: 'Class A Superstreet', entry: 2200, purse: 15500, bottle: true,
    racers: [
      { id: 'a-sandile', first: 'Sandile', nick: 'Heavy V8', from: 'Fourways', react: 0.28, start: 'perfect', miss: 0.1,
        car: { vehicle: 18, paint: 7, glow: 0, graphics: 0, rims: 4, wing: 0, engine: 1, tyres: 0, tint: 2 },
        line: 'launches three tons like a catapult', says: { dare: 'Big V8, big money', win: 'Torque does not negotiate', lose: 'Too quick off the tree!' } },
      { id: 'a-marcus', first: 'Marcus', nick: 'Lion Heart', from: 'Edenvale', react: 0.22, start: 'perfect', miss: 0.08,
        car: { vehicle: 11, paint: 0, glow: 1, graphics: 3, rims: 5, wing: 1, engine: 2, tyres: 0, stage: 1, boost: 1 },
        line: 'cracks the bottle right at the sixty-foot mark', says: { dare: 'Warm your tyres — you are going to need them', win: 'Bottle opened, lights out', lose: 'What a trap speed!' } },
      { id: 'a-nthabi', first: 'Nthabi', nick: 'Rally Cut', from: 'Centurion', react: 0.18, start: 'perfect', miss: 0.06,
        car: { vehicle: 4, paint: 4, glow: 2, graphics: 0, rims: 6, wing: 2, engine: 0, tyres: 1, boost: 1 },
        line: 'all four wheels hook with zero wheelspin', says: { dare: 'AWD launch — blink and I am gone', win: 'Hooked clean from zero to traps', lose: 'You actually ran me down!' } },
    ],
  },
  S: {
    klass: 'S', name: 'Class S Outlaw', entry: 3800, purse: 26000, bottle: true,
    racers: [
      { id: 's-kieran', first: 'Kieran', nick: 'Nine Second', from: 'Bryanston', react: 0.20, start: 'perfect', miss: 0.08,
        car: { vehicle: 12, paint: 2, glow: 5, graphics: 0, rims: 7, wing: 2, engine: 2, tyres: 1, boost: 1, stage: 1 },
        line: 'runs nine-second passes like a commute', says: { dare: 'Outlaw class: bring boost or stay parked', win: 'Clean nine-second ticket', lose: 'Serious hardware you built there' } },
      { id: 's-tshepo', first: 'Tshepo', nick: 'High Volt', from: 'Sandton', react: 0.16, start: 'perfect', miss: 0.06,
        car: { vehicle: 20, paint: 3, glow: 10, graphics: 0, rims: 7, wing: 2, engine: 2, tyres: 1, boost: 1, stage: 1 },
        line: 'instant torque leaves petrol cars guessing', says: { dare: 'Silent launch, loud time slip', win: 'Zero lag, zero chance', lose: 'How did you hold that top end?!' } },
      { id: 's-reggie', first: 'Reggie', nick: 'Trap King', from: 'Pretoria East', react: 0.13, start: 'perfect', miss: 0.05,
        car: { vehicle: 20, paint: 5, glow: 11, graphics: 6, rims: 7, wing: 4, engine: 2, tyres: 1, boost: 2, stage: 2 },
        line: 'holds the quickest trap speed in Gauteng', says: { dare: 'Class S Outlaw final — no mercy on the tree', win: 'Still the fastest slip on the strip', lose: 'Respect! That pass belongs on the wall' } },
    ],
  },
}

export function classBracket(klass = 'C', distanceId = 'quarter') {
  const b = CLASS_BRACKETS[klass] ?? CLASS_BRACKETS.C
  const dist = distanceOf(distanceId)
  return {
    klass: b.klass,
    name: b.name,
    distance: dist,
    length: dist.length,
    bottle: b.bottle,
    first: b.racers[0],
    others: [b.racers[1], b.racers[2]],
    entry: round((b.entry * dist.payMult) / 50) * 50,
    purse: round((b.purse * dist.payMult) / 50) * 50,
  }
}
export const classPurse = (klass, wins = 0, distanceId = 'quarter') => round((classBracket(klass, distanceId).purse * [1, 0.5, 0.25][min(2, max(0, wins))]) / 50) * 50

export const SIDE_BET_STAKES = [500, 1000, 2500, 5000]
// Fair decimal odds for the two contenders in the other semi-final based on expected times.
export function sideBetOdds(timeA, timeB) {
  const ta = Number.isFinite(timeA) && timeA > 0 ? timeA : 10
  const tb = Number.isFinite(timeB) && timeB > 0 ? timeB : 10
  const diff = clamp(tb - ta, -1.5, 1.5) // > 0 means A is faster
  const probA = clamp(1 / (1 + exp(-diff * 2.1)), 0.24, 0.76)
  const probB = 1 - probA
  const toOdds = (p) => round(clamp(0.95 / p, 1.35, 3.5) * 100) / 100
  return [toOdds(probA), toOdds(probB)]
}
export function resolveSideBet({ pickId, stake = 0, odds = 1.8, winnerId }) {
  const won = Boolean(pickId && pickId === winnerId)
  const payout = won ? round((stake * odds) / 10) * 10 : 0
  return { won, stake, odds, payout, profit: won ? payout - stake : -stake }
}

// ---- what is remembered -------------------------------------------------------------------------------------------------------
const whole = (v, least, most) => Number.isInteger(v) && v >= least && v <= most
const CLASS_KEYS = Object.keys(CLASS_BRACKETS)
export function createDrags(storage) {
  let rung = 0, best = {}, night = { stamp: 0, wins: 0 }, runs = [0, 0]
  let classes = Object.fromEntries(CLASS_KEYS.map((k) => [k, 0]))
  let formats = {}
  let bets = { won: 0, lost: 0, profit: 0 }
  try {
    const s = JSON.parse(storage?.getItem(DRAG_KEY) ?? 'null')
    if (whole(s?.rung, 0, STRIP.length)) rung = s.rung
    if (Array.isArray(s?.runs) && s.runs.length === 2 && s.runs.every((n) => whole(n, 0, 1e6))) runs = s.runs
    if (whole(s?.night?.stamp, 0, 1e8) && whole(s.night.wins, 0, 1e4)) night = { stamp: s.night.stamp, wins: s.night.wins }
    for (const [at, list] of Object.entries(s?.best ?? {})) if (at === 'robot' || SITES[at]) for (const [v, b] of Object.entries(list ?? {})) {
      if (whole(Number(v), 0, 99) && Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(n) && n >= 0) && b[0] > 4) (best[at] ??= {})[v] = b
    }
    if (s?.classes && typeof s.classes === 'object' && !Array.isArray(s.classes)) {
      for (const k of CLASS_KEYS) if (whole(s.classes[k], 0, 1e4)) classes[k] = s.classes[k]
    }
    for (const [fmt, list] of Object.entries(s?.formats ?? {})) if (DISTANCES[fmt]) for (const [v, b] of Object.entries(list ?? {})) {
      if (whole(Number(v), 0, 99) && Array.isArray(b) && b.length === 4 && b.every((n) => Number.isFinite(n) && n >= 0) && b[0] > 2) (formats[fmt] ??= {})[v] = b
    }
    if (s?.bets && typeof s.bets === 'object') {
      if (whole(s.bets.won, 0, 1e6)) bets.won = s.bets.won
      if (whole(s.bets.lost, 0, 1e6)) bets.lost = s.bets.lost
      if (Number.isFinite(s.bets.profit) && Math.abs(s.bets.profit) <= 1e9) bets.profit = round(s.bets.profit)
    }
  } catch {}
  function save() { try { storage?.setItem(DRAG_KEY, JSON.stringify({ rung, best, night, runs, classes, formats, bets })) } catch {} }
  const drags = {
    get rung() { return rung },
    get top() { return rung >= STRIP.length },
    get stripKing() { return rung >= STRIP.length || CLASS_KEYS.every((k) => classes[k] > 0) },
    get perk() { return drags.stripKing ? STRIP_KING_PERK : null },
    get runs() { return { won: runs[0], lost: runs[1] } },
    get classes() { return { ...classes } },
    get sideBets() { return { ...bets } },
    classWins: (klass) => classes[klass] ?? 0,
    // How often he has won this night's bracket.
    wins: (stamp) => (night.stamp === stamp ? night.wins : 0),
    best(at, vehicle) { const b = best[at]?.[vehicle]; return b ? { time: b[0], half: b[1], kmh: b[2], react: b[3] } : null },
    bestFormat(fmt, vehicle) { const b = formats[fmt]?.[vehicle]; return b ? { time: b[0], half: b[1], kmh: b[2], react: b[3] } : null },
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
    ranFormat(fmt, vehicle, slip, won) {
      if (!DISTANCES[fmt]) return false
      runs[won ? 0 : 1]++
      const minT = fmt === 'eighth' ? 2 : 4
      const old = drags.bestFormat(fmt, vehicle), better = !!slip && slip.time > minT && (!old || slip.time < old.time)
      if (better) (formats[fmt] ??= {})[vehicle] = [slip.time, slip.half ?? 0, slip.kmh, slip.react].map((n) => round(n * 1000) / 1000)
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
    wonClass(klass) {
      if (!(klass in classes)) return false
      classes[klass]++
      save()
      return true
    },
    recordSideBet({ won = false, profit = 0 } = {}) {
      if (won) bets.won++
      else bets.lost++
      bets.profit += round(Number(profit) || 0)
      save()
    },
    won(stamp) {
      night = { stamp, wins: drags.wins(stamp) + 1 }
      save()
    },
  }
  return drags
}
