// Rival drivers for the open-world races: invented people in invented street-racing crews, each
// in a car built from the garage's own parts, so cars3d.js buildCar() draws it like the player's.
//
//   rivals(n, seed, { level })  ->  [{ name, crew, body, build, paint, glow }]
//     body   the vehicle index (model.js drivable, never a KSS unit): buildCar(build, { detail }) reads it from build
//     build  a whole build (model.js), valid for a player's car
//     paint  the body colour as '#rrggbb', glow the underglow colour or null, for the HUD and map
//     level  0..1: how good the parts are that a crew fits (engine, tyres, wing), worst to best as GRADES has them;
//     town   a town course: its best engine is the one that pulls hardest, on a freeway the one that runs longest
//   habits(rival, skill)  ->  how its crew drives, for freeway.js Racer: { boost, nerve, block, corner, pace }
//   words(rival)          ->  one line on how they drive, for whoever stands beside them on the grid
//   colourOf(rival)       ->  the crew's colour, for the maps
//
// The same n, seed, level and town always give the same field, so two peers racing the same seed see
// the same rivals. Crews and names are fictional; none stands for a real club, gang or person.
import { parts, stock, drivable, whole, valid, paints, lights } from './model.js'

// The parts that matter, from the slowest to the quickest, by the time one car needs alone on the road with each
// (tests/race-drive.mjs, Jozi Gold and the Western Bypass): tyres that slide lose 3 s in a town course, the motor
// that pulls hardest wins one there and loses 13 on the freeway to the one with the highest top speed. The bottles
// are within half a second of each other, so any will do.
export const GRADES = { tyres: [2, 0, 1], wing: [0, 1, 3, 2, 4], engine: { town: [2, 0, 1], freeway: [1, 0, 2] } }

// Each crew drives its own kind of car in its own colours, fits its own parts and has its own way of driving.
//   colour: its dot on the map and in the list of who is ahead;
//   ways: what it does more of than others (added to what its skill gives, habits()); line: that in words.
//   bodies: vehicle indices it drives; rich: faster cars it brings out only at level 0.6 and up;
//   paint, glow: palette indices; looks: parts it fits, as { part: [index, ...] } to pick from;
//   graphics: livery indices.
export const CREWS = [
  {
    name: 'Reef Runners',
    colour: '#ffb01f',
    about: 'Hatchbacks tuned on the old mine roads of the West Rand.',
    ways: { corner: 0.03 }, line: 'quick through the bends',
    bodies: [1, 4, 10],
    paint: [1, 0],
    glow: [2, 0],
    graphics: [1, 3],
    looks: { coat: [0, 1], stance: [1], front: [1], kit: [1], exhaust: [1], calipers: [2] },
  },
  {
    name: 'Highveld Static',
    colour: '#8fe3ff',
    about: 'Coupés in pearl and chrome; never seen before dark.',
    ways: { boost: 0.3 }, line: 'lights the bottle on every straight',
    bodies: [2],
    rich: [12],
    paint: [5, 4, 7],
    glow: [5, 6],
    graphics: [0, 3],
    looks: { coat: [3, 4], tint: [2, 3], stance: [1], kit: [2], exhaust: [2], calipers: [1, 3] },
  },
  {
    name: 'Kasi Torque',
    colour: '#ff6a5a',
    about: 'Minibus taxis with more engine than seats, and the odd old saloon.',
    ways: { nerve: 0.3 }, line: 'drives on the hooter, on any side of the road',
    bodies: [0, 0, 9],
    paint: [7, 1, 3],
    glow: [4, 2],
    graphics: [1, 2],
    looks: { coat: [0, 1], tint: [1], front: [1, 2], roof: [1], kit: [1], exhaust: [1, 2] },
  },
  {
    name: 'Dust Devils',
    colour: '#d9a066',
    about: 'Bakkies and rally hatches that take the verge when the lanes are full.',
    ways: { nerve: 0.15, corner: 0.015 }, line: 'finds a gap where there is none',
    bodies: [3, 4],
    paint: [0, 2, 1],
    glow: [0, 3],
    graphics: [0, 2],
    looks: { coat: [2], stance: [2], front: [1, 2], roof: [1, 2], kit: [1, 2], exhaust: [2], calipers: [2] },
  },
  {
    name: 'Night Toll',
    colour: '#b78cff',
    about: 'Matte paint, dark glass, no lights until the last kilometre.',
    ways: { block: 0.4 }, line: 'shuts every door',
    bodies: [2, 1],
    rich: [11],
    paint: [7, 4, 6],
    glow: [0, 1],
    graphics: [0],
    looks: { coat: [2], tint: [2], stance: [1], front: [1], kit: [1, 2], exhaust: [1], calipers: [1] },
  },
]

// First names from across Gauteng's languages, and the names a crew gives its drivers.
export const FIRST = ['Lerato', 'Sipho', 'Thandi', 'Ruan', 'Ayesha', 'Kagiso', 'Naledi', 'Musa', 'Priya', 'Bongani', 'Chantelle', 'Tumi', 'Jaco', 'Lindiwe', 'Themba', 'Mpho', 'Zanele', 'Karabo']
export const NICKS = ['Clutch', 'Redline', 'Apex', 'Two-Step', 'Slipstream', 'Kick-down', 'Late Brake', 'Gearbox', 'Tollgate', 'Overrun', 'Heel-Toe', 'Launch']

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
function random(seed) {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// What the crews have had done to the engine by then: nothing for a beginner, the third stage only at the very top.
export const stageAt = (level) => clamp(Math.floor((level - 0.4) * 5 + 1e-9), 0, 3)
const pick = (r, list) => list[Math.floor(r() * list.length)]
// n distinct items from list, in a shuffled order (all of them, repeated, when n > list.length).
function deal(r, list, n) {
  const out = []
  while (out.length < n) {
    const deck = [...list]
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    out.push(...deck)
  }
  return out.slice(0, n)
}

// How a crew's driver of that skill (0..1) drives. A beginner never lights the bottle, a middling one on half of the
// straights, the best on all of them; from a good third up they pull out into the oncoming lane to pass.
export function habits(rival, skill = 0.5) {
  const k = clamp(skill, 0, 1), w = crewOf(rival)?.ways ?? {}
  return {
    boost: k <= 0.15 ? 0 : clamp((k - 0.15) / 0.7 + (w.boost ?? 0), 0, 1),
    nerve: clamp(0.1 + 0.75 * k + (w.nerve ?? 0), 0, 1),
    block: clamp(0.7 * k - 0.05 + (w.block ?? 0), 0, 1),
    corner: w.corner ?? 0,
    pace: w.pace ?? 0,
  }
}
export const crewOf = (rival) => CREWS.find((c) => c.name === rival?.crew) ?? null
export const colourOf = (rival) => rival?.colour ?? crewOf(rival)?.colour ?? '#d7e3f0'
export const words = (rival) => rival?.line ?? crewOf(rival)?.line ?? 'nobody knows how they drive'

export function rivals(n, seed = 1, { level = 0.5, town = true } = {}) {
  const r = random(Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9)
  const firsts = deal(r, FIRST, n), nicks = deal(r, NICKS, n)
  // Crews in turn, so a field of five or more has every crew in it.
  const crews = deal(r, CREWS, Math.min(n, CREWS.length))
  const used = new Set()
  return Array.from({ length: n }, (_, i) => {
    const crew = crews[i % crews.length]
    const body = pick(r, level >= 0.6 && crew.rich ? [...crew.bodies, ...crew.rich] : crew.bodies)
    // Two rivals of one crew in the same car wear different colours where the crew has them.
    let paint = pick(r, crew.paint)
    for (const p of crew.paint) if (used.has(body * 16 + paint)) paint = p
    used.add(body * 16 + paint)
    // A part of the grade the level pays for, a little better or worse; at the top nobody fits the worst.
    const up = (grades) => grades[Math.max(level >= 0.95 ? 1 : 0, Math.min(grades.length - 1, Math.floor((level + r() * 0.5 - 0.1) * grades.length)))]
    const build = whole({
      ...stock,
      vehicle: body,
      paint,
      glow: pick(r, crew.glow),
      graphics: pick(r, crew.graphics),
      rims: Math.floor(r() * parts.rims.length),
      finish: Math.floor(r() * parts.finish.length),
      wing: up(GRADES.wing),
      engine: up(GRADES.engine[town ? 'town' : 'freeway']),
      tyres: up(GRADES.tyres),
      boost: Math.floor(r() * parts.boost.length),
      stage: stageAt(level),
      brakes: Math.max(0, stageAt(level) - 1),
    })
    // Each looks part with a chance, so no two cars of a crew are dressed alike.
    for (const [k, options] of Object.entries(crew.looks)) if (r() < 0.75) build[k] = pick(r, options)
    if (!valid(build) || !drivable.includes(build.vehicle)) throw Error('rivals: built an invalid car for ' + crew.name)
    return {
      name: `${firsts[i]} "${nicks[i]}"`,
      crew: crew.name,
      body,
      build,
      paint: paints[build.paint],
      glow: build.glow ? lights[build.glow] : null,
    }
  })
}