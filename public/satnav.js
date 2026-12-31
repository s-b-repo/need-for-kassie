// The sat-nav: turn-by-turn directions along a planned route (navigation.js planLeg), read out by
// Mavis, a prim English sat-nav lady who did not ask to be posted to Gauteng. She gives every
// direction straight, three times as the turn comes up (400 m when you are quick, 200 m, now), and
// says what she thinks of your driving in between: leaving the route, speeding, crashes, flying off
// a roundabout, police behind you, potholes, hijack hotspots.
//
// Pure logic: no DOM, no audio. world.js shows each line in the sat-nav box, plays the recorded clip
// with the same id (soundstage.js scene(id); the clips are `gps-*` in soundstage.json once recorded)
// and falls back to the browser's speech voice where there is no clip.
//
//   manoeuvres(leg)          the turns along a leg: [{ at, sign, exit, name, turn }], metres along it
//   const nav = createSatnav({ rating, random })
//   nav.route(leg)           a new route (or null for none); says nothing by itself
//   nav.update(s)            every frame, s = { along, off, speed, limit, dt, heat, air, stopped, island }
//                            along: metres along the route; off: metres from it. Returns a line to say
//                            ({ id, text, sign, kind: 'direction' | 'quip' }) or null.
//   nav.event(name)          'start', 'crash', 'pothole', 'hotspot', 'red', 'rerouted' -> a line or null
//   nav.next()               { sign, exit, name, distance } for the panel, or null
//   nav.lost                 true while off the route long enough to plan a new one (world.js replans)
//   LINES                    every line she can say: { id, text, rating }; the voice script
//   SIGNS                    the panel's arrow for each sign
const { hypot, atan2, abs, max, min, PI, round } = Math

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth']
const ACTION = {
  left: 'turn left', right: 'turn right', 'slight-left': 'bear left', 'slight-right': 'bear right',
  'sharp-left': 'take a sharp left', 'sharp-right': 'take a sharp right', uturn: 'make a U-turn, where permitted',
  'keep-left': 'keep left', 'keep-right': 'keep right',
  ...Object.fromEntries(ORDINAL.map((o, i) => ['round-' + (i + 1), `at the roundabout, take the ${o} exit`])),
}
// The panel's arrow for each sign (a glyph in the HUD font).
export const SIGNS = {
  left: '↰', right: '↱', 'slight-left': '↖', 'slight-right': '↗', 'sharp-left': '↙', 'sharp-right': '↘', uturn: '↶',
  'keep-left': '↖', 'keep-right': '↗', arrive: '⚑', ...Object.fromEntries(ORDINAL.map((o, i) => ['round-' + (i + 1), '⟳' + (i + 1)])),
}
const cap = (t) => t[0].toUpperCase() + t.slice(1)

// Her quips, by what set them off. Rated clean or mild: she is rude about the driving, never crude.
const QUIPS = {
  start: [
    ['Route found. Please drive as though someone is watching. I am.', 'clean'],
    ['Right then. Off we go.', 'clean'],
    ['Calculating route. Do try to follow it this time.', 'clean'],
    ['Route set. I have also set my expectations. Low.', 'clean'],
  ],
  off: [
    ['Recalculating.', 'clean'],
    ['Recalculating. Again.', 'clean'],
    ["You've left the route. I'll just redraw the whole of Gauteng, shall I?", 'clean'],
    ["Recalculating. I'm not cross. I'm simply disappointed.", 'clean'],
    ["That wasn't a road. That was an opinion.", 'clean'],
    ['Interesting choice. Recalculating.', 'clean'],
    ['Off the route again. I do wonder why I bother.', 'clean'],
  ],
  speed: [
    ['The limit here is a number, not a challenge.', 'clean'],
    ["Gosh. We are in a hurry, aren't we.", 'clean'],
    ["I've updated our arrival time. And your next of kin.", 'mild'],
    ["Speed limit, dear. It's on the little round sign.", 'clean'],
    ['At this speed I can barely finish a sentence before the', 'clean'],
  ],
  chase: [
    ['There appear to be blue lights behind us. Shall I find a quieter route?', 'clean'],
    ["Police. Behind you. I'm only mentioning it.", 'clean'],
    ["I'm adding a detour. It's called prison.", 'mild'],
    ["Please don't tell them I helped.", 'clean'],
  ],
  air: [
    ["We appear to be flying. I don't have directions for flying.", 'clean'],
    ['Wheels on the road, please. All four. Ideally at once.', 'clean'],
  ],
  island: [
    ['Roundabouts go around, dear. Not over.', 'clean'],
    ['That was the middle of the roundabout. You drove over the middle of the roundabout.', 'clean'],
  ],
  crash: [
    ["Was that part of the route? It wasn't.", 'clean'],
    ['Ouch. I felt that in my circuits.', 'clean'],
    ["Please stop hitting things. I'm stuck to the windscreen.", 'clean'],
    ['I shall assume that was the other driver.', 'clean'],
  ],
  idle: [
    ["Whenever you're ready.", 'clean'],
    ['Shall I put the kettle on?', 'clean'],
  ],
  red: [
    ['That traffic light was red. A robot, I mean. They call them robots here. I am learning.', 'clean'],
    ['Red means stop. Even in Joburg. Especially in Joburg.', 'clean'],
  ],
  pothole: [
    ['Pothole. You found it. Well done.', 'clean'],
    ["That pothole isn't on my map. It is now.", 'clean'],
  ],
  hotspot: [
    ['This is a hijacking hotspot. Windows up, keep moving, and do stay alert.', 'clean'],
  ],
  rerouted: [
    ['New route. Same driver, sadly.', 'clean'],
    ["I've found another way. Please don't find another one of your own.", 'clean'],
  ],
  blackout: [
    ['Eish, robots are out ahead. Please treat every junction as a four-way stop.', 'clean'],
    ['Load-shedding on this block. Dark robots ahead, do keep your wits about you.', 'clean'],
  ],
  hail: [
    ['Highveld hail on the route. Do consider finding a bridge or roof, dear.', 'clean'],
    ['Hailstones ahead. Your paintwork is looking rather nervous.', 'clean'],
  ],
  barricade: [
    ['Protest barricade on the road ahead. Recalculating a calmer way.', 'clean'],
    ['Burning tyres blocking the street ahead. Finding a sensible detour.', 'clean'],
  ],
  flood: [
    ['Flooded dip ahead. Keep under forty or the engine will drink it.', 'clean'],
    ['Standing water across the tar ahead. Easy on the throttle, please.', 'clean'],
  ],
  lecture: [
    ['I did try to warn you about that hooter, dear.', 'clean'],
    ['Perhaps listen to the lady on the pavement. She sounds sensible.', 'clean'],
  ],
}
// How long each kind of quip keeps quiet after it is said, seconds.
const REST = {
  start: 0, off: 14, speed: 40, chase: 60, air: 20, island: 30, crash: 12, idle: 45, red: 30, pothole: 25, hotspot: 120, rerouted: 30,
  blackout: 65, hail: 75, barricade: 45, flood: 55, lecture: 40,
}

// Every line, with its voice id: the voice script for the recording, and what the tests check.
export const LINES = (() => {
  const out = []
  for (const sign of Object.keys(ACTION)) {
    out.push({ id: `gps-${sign}-far`, text: `In four hundred metres, ${ACTION[sign]}.`, rating: 'clean' })
    out.push({ id: `gps-${sign}-near`, text: `In two hundred metres, ${ACTION[sign]}.`, rating: 'clean' })
    out.push({ id: `gps-${sign}-now`, text: cap(ACTION[sign]) + '.', rating: 'clean' })
  }
  out.push({ id: 'gps-left-now-2', text: 'Left here. Do try to indicate.', rating: 'clean' })
  out.push({ id: 'gps-right-now-2', text: 'Right here. Mind the taxi.', rating: 'clean' })
  out.push({ id: 'gps-arrive-near', text: "In two hundred metres, you'll arrive. Do try to stop.", rating: 'clean' })
  out.push({ id: 'gps-arrive-now', text: "You have arrived. I'd say well done, but I was watching.", rating: 'clean' })
  out.push({ id: 'gps-arrive-now-2', text: 'You have arrived. Somehow.', rating: 'clean' })
  for (const [kind, list] of Object.entries(QUIPS)) list.forEach(([text, rating], i) => out.push({ id: `gps-${kind}-${i + 1}`, text, rating }))
  return out
})()
const BY_ID = new Map(LINES.map((l) => [l.id, l]))
const RATED = { clean: 0, mild: 1, strong: 2 }

// The heading along the route at `s` metres, looking `span` metres ahead (span < 0: behind).
function headingAt(points, cum, s, span) {
  const a = pointAt(points, cum, span < 0 ? s + span : s), b = pointAt(points, cum, span < 0 ? s : s + span)
  return atan2(b[0] - a[0], -(b[1] - a[1]))
}
function pointAt(points, cum, s) {
  const n = cum.length
  if (s <= 0) return [points[0], points[1]]
  if (s >= cum[n - 1]) return [points[2 * n - 2], points[2 * n - 1]]
  let lo = 0, hi = n - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m }
  const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1)
  return [points[2 * lo] + (points[2 * hi] - points[2 * lo]) * t, points[2 * lo + 1] + (points[2 * hi + 1] - points[2 * lo + 1]) * t]
}
const wrapDeg = (a) => ((((a * 180) / PI + 540) % 360) - 180)

// Turn angle at `s` metres: positive to the right (headings grow clockwise).
const turnAt = (points, cum, s) => wrapDeg(headingAt(points, cum, s, 18) - headingAt(points, cum, s, -18))

function classify(t) {
  const a = abs(t), side = t < 0 ? 'left' : 'right'
  if (a < 22) return null
  if (a < 50) return 'slight-' + side
  if (a < 125) return side
  if (a < 165) return 'sharp-' + side
  return 'uturn'
}

export function manoeuvres(leg) {
  const points = leg?.points
  if (!points || points.length < 4) return []
  const cum = [0]
  for (let i = 2; i < points.length; i += 2) cum.push(cum.at(-1) + hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]))
  const total = cum.at(-1), out = []
  const streets = leg.streets
  if (streets?.length) {
    for (let k = 0; k < streets.length; k++) {
      const st = streets[k], at = cum[st.at / 2], prev = streets[k - 1]
      // A roundabout, including one the route starts on.
      if (st.round && !prev?.round) {
        // A roundabout: the exit is counted at every junction on the ring a car could leave by.
        let j = k + 1, exit = 1
        for (; j < streets.length && streets[j].round; j++) exit += streets[j].out
        if (j >= streets.length) continue // the route ends on the ring
        out.push({ at, sign: 'round-' + min(6, max(1, exit)), exit: min(6, max(1, exit)), name: streets[j].name, turn: 0 })
        k = j
        continue
      }
      if (!prev || st.ways < 3) continue // the start, or the street only bends or changes name: nothing to say
      const t = turnAt(points, cum, at)
      let sign = classify(t)
      // Onto a slip road off a bigger road: keep to its side, however gently it leaves.
      if (st.link && !prev.link && (!sign || sign.startsWith('slight'))) sign = t < 0 ? 'keep-left' : 'keep-right'
      if (!sign) continue
      out.push({ at, sign, exit: 0, name: st.name, turn: t })
    }
  } else {
    // A route with no street records: turns from its shape alone, at the sharp corners.
    for (let s = 30; s < total - 20; s += 6) {
      const t = turnAt(points, cum, s)
      if (abs(t) < 50) continue
      if (out.length && s - out.at(-1).at < 40) { if (abs(t) > abs(out.at(-1).turn)) Object.assign(out.at(-1), { at: s, turn: t, sign: classify(t) }); continue }
      out.push({ at: s, sign: classify(t), exit: 0, name: '', turn: t })
    }
  }
  // Two turns within a few metres are one junction: keep the larger.
  const merged = []
  for (const m of out) {
    const last = merged.at(-1)
    if (last && m.at - last.at < 12) { if (abs(m.turn) > abs(last.turn) || m.exit) merged[merged.length - 1] = m; continue }
    merged.push(m)
  }
  // A leg that is one stretch of a longer trip (leg.partial) ends where the next is planned, not at an arrival.
  if (!leg.partial) merged.push({ at: total, sign: 'arrive', exit: 0, name: leg.stop?.[0] ?? '', turn: 0 })
  return merged
}

// rating: 'clean' | 'mild' | 'strong', or a function returning one, read at every quip, so a change in
// the pause menu holds at once.
export function createSatnav({ rating = 'mild', random = Math.random } = {}) {
  const most = () => RATED[typeof rating === 'function' ? rating() : rating] ?? 1
  let list = [], next = 0, said = new Set(), clock = 0, lastLine = -99
  let offFor = 0, wasOff = false, fastFor = 0, airFor = 0, idleFor = 0, heatWas = 0
  const rested = new Map()
  const state = { lost: false }

  const line = (id, kind, sign = '') => {
    const l = BY_ID.get(id)
    if (!l) return null
    lastLine = clock
    return { id, text: l.text, sign, kind }
  }
  // A quip of this kind, if it has rested and nothing was said a moment ago.
  const quip = (kind, force = false) => {
    if (!force && (clock - lastLine < 4 || clock - (rested.get(kind) ?? -999) < REST[kind])) return null
    const pool = LINES.filter((l) => l.id.startsWith(`gps-${kind}-`) && RATED[l.rating] <= most())
    if (!pool.length) return null
    rested.set(kind, clock)
    return line(pool[Math.floor(random() * pool.length)].id, 'quip')
  }

  return {
    get lost() { return state.lost },
    route(leg) {
      list = leg ? manoeuvres(leg) : []
      next = 0
      said = new Set()
      offFor = 0; wasOff = false; state.lost = false
    },
    next(along = null) {
      const m = list[next]
      if (!m) return null
      return { sign: m.sign, exit: m.exit, name: m.name, distance: along === null ? null : max(0, m.at - along) }
    },
    event(name) {
      if (!(name in QUIPS)) return null
      return quip(name, name === 'start')
    },
    update({ along = 0, off = 0, speed = 0, limit = 0, dt = 1 / 60, heat = 0, air = 0, stopped = false, island = false } = {}) {
      clock += dt
      // Off the route: a quip once, and `lost` after a few seconds so the host plans a new way.
      if (list.length) {
        offFor = off > 35 ? offFor + dt : 0
        if (offFor > 2 && !wasOff) { wasOff = true; const q = quip('off'); if (q) return q }
        if (offFor > 4) state.lost = true
        if (off < 15) wasOff = false
      }
      // The directions, as each turn comes up. Passed turns are dropped.
      while (list[next] && along > list[next].at + 8 && list[next].sign !== 'arrive') next++
      const m = list[next], quiet = clock - lastLine > 2.5
      if (m && offFor === 0) {
        const d = m.at - along, key = next + ':'
        const now = max(28, speed * 2.4)
        if (m.sign === 'arrive') {
          if (d < 230 && d > 120 && quiet && !said.has(key + 'near')) { said.add(key + 'near'); return line('gps-arrive-near', 'direction', 'arrive') }
          if (d < max(20, speed * 1.5) && !said.has(key + 'now')) {
            said.add(key + 'now')
            return line(random() < 0.35 ? 'gps-arrive-now-2' : 'gps-arrive-now', 'direction', 'arrive')
          }
        } else {
          if (d < 450 && d > 330 && speed > 13 && quiet && !said.has(key + 'far')) { said.add(key + 'far'); return line(`gps-${m.sign}-far`, 'direction', m.sign) }
          if (d < 230 && d > now + 40 && quiet && !said.has(key + 'near')) { said.add(key + 'near'); return line(`gps-${m.sign}-near`, 'direction', m.sign) }
          if (d < now && d > -6 && !said.has(key + 'now')) {
            said.add(key + 'now')
            const alt = `gps-${m.sign}-now-2`
            return line(BY_ID.has(alt) && random() < 0.3 ? alt : `gps-${m.sign}-now`, 'direction', m.sign)
          }
        }
      }
      // Her opinions, when she has nothing to direct.
      fastFor = limit > 0 && speed > limit + 30 / 3.6 ? fastFor + dt : 0
      airFor = air > 0 ? airFor + dt : 0
      idleFor = stopped && list.length ? idleFor + dt : 0
      if (heat >= 2 && heatWas < 2) { heatWas = heat; return quip('chase') }
      if (heat < 1) heatWas = 0
      if (airFor > 0.5 && island) { airFor = -99; return quip('island') ?? quip('air') }
      if (airFor > 0.9) { airFor = -99; return quip('air') }
      if (fastFor > 4) { fastFor = 0; return quip('speed') }
      if (idleFor > 25) { idleFor = 0; return quip('idle') }
      return null
    },
  }
}
// What a line says, by id (for captions of clips played elsewhere).
export const lineText = (id) => BY_ID.get(id)?.text ?? ''
export const roundedDistance = (d) => (d >= 950 ? (d / 1000).toFixed(1) + ' km' : d >= 100 ? round(d / 50) * 50 + ' m' : round(d / 10) * 10 + ' m')
