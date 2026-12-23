// Who is behind the wheel of each traffic car: whether they indicate, how they change lanes, which lane they
// sit in, how fast they go, and how likely they are to crash. Pure logic: roam.js Traffic keeps one per car
// and asks it when a car changes lane or turns. Minibus taxis keep their own rules in roam.js (dare).
//
//   driver(random, { impaired, slow, senseless })  a new driver. impaired, slow: shares from rhythm.js traffic()
//     { type, pace, signal: { lead, chance }, swing, headway, fastLane, weave, risk, phase }
//       type      'careful' | 'ordinary' | 'chancer' | 'dawdler' | 'speedster' | 'impaired' | 'senseless' (baddrivers.js)
//       wild      1 has been drinking, 2 senseless, 0 neither; dark: a drinker who forgot the lights
//       pace      share of the speed limit they hold (a dawdler 0.33..0.5: 40 to 60 in a 120)
//       signal    lead: seconds they indicate before moving; chance: how often they indicate at all
//       swing     the most lanes they cross in one go: a chancer cuts across two to make a turn
//       headway   seconds they keep to the car ahead
//       fastLane  sits in the fast lane (lane 0, beside the centre line) where there are two or more lanes
//       weave     metres of wander inside the lane
//       risk      chance of a crash per minute of driving, before the conditions
//       phase     where their indicator is in its blink, so a queue does not flash in step
//   lane(d, lanes, random)   the lane they settle in: 0 the fast lane … lanes − 1 the kerb lane
//   move(d, random, { from, to })  the plan to go from lane `from` to lane `to` (a turn off a multi-lane road
//     is a move to the kerb lane, or to lane 0 for a right turn):
//     { signal: −1 left | 1 right | 0 none, lead, steps: [lanes in order], rate }
//       lead   seconds of indicating before the first step (0 when they do not bother)
//       steps  the lanes they pass through; a careful driver takes one lane at a time, a chancer all at once
//       rate   sideways speed, m/s
//   lamp(d, t)   is the indicator lit at time t (about 90 flashes a minute)
//   crash(d, dt, { night, wet, speed, busy, random })  a crash this frame, or null:
//     { kind: 'rear-end' | 'kerb' | 'spin', hold }  the host stops the car (and the car ahead, for a rear-end)
//     with hazard lights on for `hold` seconds, the lane blocked; walkers.hold() can stand the drivers beside it
//   hazards(t)   the hazard lights' blink, for a crashed or broken-down car
//
// Shares and numbers are game choices, not statistics. Nobody in a crash is hurt.
const { min, max, floor } = Math

export const TYPES = ['careful', 'ordinary', 'chancer', 'dawdler', 'speedster', 'impaired', 'senseless']
// Shares of an ordinary midday: dawdlers and impaired drivers come from rhythm.js.
const SHARE = { careful: 0.34, ordinary: 0.38, chancer: 0.14, speedster: 0.14 }
export const HOLD = [90, 240] // s a crashed car blocks its lane
const SPEC = {
  careful: { pace: [0.9, 1], signal: { lead: [2.5, 3.5], chance: 0.97 }, swing: 1, headway: [2.2, 3], weave: 0.05, risk: 0.0004, rate: 0.9 },
  ordinary: { pace: [0.95, 1.08], signal: { lead: [0.8, 1.8], chance: 0.75 }, swing: 1, headway: [1.4, 2], weave: 0.1, risk: 0.001, rate: 1.3 },
  chancer: { pace: [1.02, 1.15], signal: { lead: [0.2, 0.6], chance: 0.3 }, swing: 2, headway: [0.7, 1.1], weave: 0.15, risk: 0.003, rate: 2.4 },
  dawdler: { pace: [0.33, 0.5], signal: { lead: [3, 5], chance: 0.9 }, swing: 1, headway: [2.5, 3.5], weave: 0.2, risk: 0.0008, rate: 0.6, fastLane: true },
  speedster: { pace: [1.18, 1.35], signal: { lead: [0.3, 0.9], chance: 0.45 }, swing: 2, headway: [0.5, 0.9], weave: 0.1, risk: 0.004, rate: 2.8, fastLane: true },
  impaired: { pace: [0.8, 1.2], signal: { lead: [0, 2], chance: 0.25 }, swing: 2, headway: [0.8, 2.5], weave: 0.7, risk: 0.02, rate: 1.8 },
  senseless: { pace: [1.05, 1.3], signal: { lead: [0, 0.3], chance: 0.08 }, swing: 2, headway: [0.3, 0.7], weave: 0.12, risk: 0.006, rate: 2.8 },
}
const between = (random, [a, b]) => a + (b - a) * random()

export function driver(random = Math.random, { impaired = 0.003, slow = 0.07, senseless = 0 } = {}) {
  const r = random()
  let type
  if (r < impaired) type = 'impaired'
  else if (r < impaired + slow) type = 'dawdler'
  else if (r < impaired + slow + senseless) type = 'senseless'
  else {
    let x = random(), sum = 0
    type = 'ordinary'
    for (const [k, p] of Object.entries(SHARE)) { sum += p; if (x < sum) { type = k; break } }
  }
  const s = SPEC[type]
  const d = {
    type,
    pace: between(random, s.pace),
    signal: { lead: between(random, s.signal.lead), chance: s.signal.chance },
    swing: s.swing,
    headway: between(random, s.headway),
    fastLane: !!s.fastLane,
    weave: s.weave,
    risk: s.risk,
    rate: s.rate,
    phase: random(),
    wild: type === 'impaired' ? 1 : type === 'senseless' ? 2 : 0,
    dark: false,
  }
  // From a drink too many to hardly able to stand: over the line at worst. One in eight forgets the lights.
  if (d.wild === 1) { d.weave = 0.45 + 0.65 * d.phase; d.dark = (d.phase * 13.7) % 1 < 0.125 }
  return d
}

// The lane a driver settles in. Most keep left (the kerb side) unless overtaking; a dawdler or a speedster
// sits in the fast lane, which is how a car does 40 in the right-hand lane of a 120 freeway.
export function lane(d, lanes, random = Math.random) {
  const n = max(1, floor(lanes))
  if (n === 1) return 0
  if (d.fastLane) return 0
  // Others spread across the lanes, the kerb side a little more often.
  const x = random()
  return min(n - 1, floor(n * (1 - x * x)))
}

export function move(d, random = Math.random, { from = 0, to = 0 } = {}) {
  const dir = to === from ? 0 : to > from ? -1 : 1 // towards the kerb (higher lane) is left
  if (!dir) return { signal: 0, lead: 0, steps: [], rate: d.rate }
  const steps = []
  for (let l = from; l !== to; l += to > from ? 1 : -1) steps.push(l + (to > from ? 1 : -1))
  const shows = random() < d.signal.chance
  // One lane at a time, or straight across as many as the driver dares.
  const once = min(d.swing, steps.length)
  return {
    signal: shows ? dir : 0,
    lead: shows ? d.signal.lead : 0,
    steps: once > 1 ? [steps[once - 1], ...steps.slice(once)] : steps,
    rate: d.rate * (once > 1 ? 1.4 : 1),
  }
}

export const lamp = (d, t) => ((t * 1.5 + (d.phase ?? 0)) % 1) < 0.5
export const hazards = (t) => (t * 1.5) % 1 < 0.5

export function crash(d, dt, { night = 0, wet = 0, speed = 0, busy = 0.5, random = Math.random } = {}) {
  if (!(dt > 0) || speed < 3) return null
  // Per minute: the driver's own risk, more in the dark, the wet, at speed and in thick traffic.
  const perMin = d.risk * (1 + 1.5 * night) * (1 + 2 * wet) * (0.5 + min(2, speed / 20)) * (0.6 + 0.8 * busy)
  if (random() >= perMin * (dt / 60)) return null
  const x = random()
  const kind = busy > 0.5 && x < 0.6 ? 'rear-end' : x < 0.85 ? 'kerb' : 'spin'
  return { kind, hold: HOLD[0] + (HOLD[1] - HOLD[0]) * random() }
}

// Wander inside the lane: a few centimetres for most, half a lane for someone who has been drinking.
export const wander = (d, t) => d.weave * (Math.sin(t * 0.7 + d.phase * 6.28) * 0.7 + Math.sin(t * 1.9 + d.phase * 3.1) * 0.3)
export const typeCounts = (list) => Object.fromEntries(TYPES.map((k) => [k, list.filter((d) => d.type === k).length]))
