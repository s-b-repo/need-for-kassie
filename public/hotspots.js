// Carjacking hotspots: the Gauteng police stations in the South African Police Service's own lists of the
// thirty stations with the most carjackings in the country, for two quarters of the 2024/2025 year. The
// counts are as printed in those releases (cases reported to the police at that station; carjacking is
// "robbery of a motor vehicle, excluding trucks"). Nothing here is invented: a station that is not in a
// list has no count for that quarter, and a station with no open position is listed and not placed.
//
// Where: each station's point from OpenStreetMap (amenity=police, ODbL), or, where the station is not
// mapped, the OpenStreetMap point of the town or suburb it is named after (`at: 'place'`; Tembisa: the
// Tembisa railway station). A police precinct's real boundary is not used; the game takes the area within
// REACH of the station that is nearer to it than to any other mapped police station. That is an
// approximation and the game's notes say so.
//
// What the game does with it is a game choice, not a statistic: in a hotspot a car stopped at a robot, in
// traffic or at a stop street can be boxed in and hijacked (hijack.js), more often after dark, and the
// odds follow the station's count. Laminated glass buys a few seconds; bulletproof glass and armour hold.
//
//   const spots = createHotspots((lat, lon) => projection.world(lat, lon), police)
//       police: [[name, x, z]] every mapped station (shops.json), to share the ground out; optional
//   spots.at(x, z)  ->  { station, danger 0..1, count, period, rank, note } or null
//   spots.list      the placed stations with x, z, for the map
export const SOURCE = [
  'South African Police Service, Police Recorded Crime Statistics, Republic of South Africa, First Quarter of 2024-2025 '
    + 'Financial year (April 2024 to June 2024): Carjacking, TOP 30 stations.',
  'South African Police Service, Police Recorded Crime Statistics, Republic of South Africa, Third Quarter of 2024-2025 '
    + 'Financial year (October 2024 to December 2024): Carjacking, TOP 30 stations.',
]
export const PERIOD = { q1: 'April to June 2024', q3: 'October to December 2024' }
// station, [count, national position] for each quarter (null: not in that quarter's top 30), position.
export const STATIONS = [
  { station: 'Ivory Park', q1: [68, 7], q3: [77, 1], at: 'station', ll: [-25.99009, 28.20205] },
  { station: 'Orange Farms', q1: [81, 4], q3: [66, 5], at: 'station', ll: [-26.47838, 27.86719] },
  { station: 'Tembisa', q1: [42, 22], q3: [63, 6], at: 'place', ll: [-26.00972, 28.23146] },
  { station: 'Mamelodi East', q1: [50, 15], q3: [59, 7], at: 'place', ll: [-25.71581, 28.38083] },
  { station: 'Eldorado Park', q1: [64, 8], q3: null, at: 'station', ll: [-26.29149, 27.90067] },
  { station: 'Pretoria West', q1: [58, 9], q3: null, at: 'station', ll: [-25.74812, 28.15824] },
  { station: 'Germiston', q1: [56, 10], q3: [40, 21], at: 'place', ll: [-26.229444, 28.180556] },
  { station: 'Loate', q1: [53, 12], q3: null, at: 'station', ll: [-25.49501, 28.07379] },
  { station: 'Akasia', q1: null, q3: [47, 11], at: 'place', ll: [-25.655556, 28.096944] },
  { station: 'Jeppe', q1: [42, 21], q3: [47, 12], at: 'station', ll: [-26.20206, 28.06058] },
  { station: 'Lenasia', q1: null, q3: [46, 13], at: 'station', ll: [-26.3221, 27.82471] },
  { station: 'Ennerdale', q1: [44, 18], q3: null, at: 'station', ll: [-26.40393, 27.83204] },
  { station: 'Sandringham', q1: [39, 26], q3: [43, 15], at: 'station', ll: [-26.13661, 28.11824] },
  { station: 'Vosloorus', q1: null, q3: [42, 16], at: 'station', ll: [-26.34256, 28.21132] },
  { station: 'Soshanguve', q1: null, q3: [42, 17], at: 'station', ll: [-25.52816, 28.11198] },
  { station: 'Sandton', q1: null, q3: [42, 18], at: 'station', ll: [-26.07978, 28.06164] },
  { station: 'Midrand', q1: [42, 23], q3: [38, 25], at: 'station', ll: [-25.99337, 28.12008] },
  { station: 'Rietgat', q1: [41, 24], q3: null, at: 'station', ll: [-25.49774, 28.09017] },
  { station: 'JHB Central', q1: null, q3: [39, 23], at: 'station', ll: [-26.20618, 28.03189] },
  { station: 'Kempton Park', q1: [38, 27], q3: null, at: 'place', ll: [-26.0964372, 28.2336325] },
  { station: 'Bramley', q1: [36, 29], q3: [37, 26], at: 'station', ll: [-26.12103, 28.08416] },
  { station: 'Olievenhoutbosch', q1: null, q3: [37, 27], at: null, ll: null },
  { station: 'De Deur', q1: [36, 28], q3: null, at: 'place', ll: [-26.5019666, 27.9320667] },
  { station: 'Lenasia South', q1: null, q3: [36, 29], at: 'station', ll: [-26.39442, 27.85902] },
  { station: 'Alexandra', q1: null, q3: [36, 30], at: 'station', ll: [-26.10574, 28.10074] },
  { station: 'Boksburg North', q1: [35, 30], q3: null, at: 'place', ll: [-26.2022222, 28.2472222] },
]
export const REACH = 3500 // metres from the station that can count as its ground
const TOP = Math.max(...STATIONS.flatMap((s) => [s.q1?.[0] ?? 0, s.q3?.[0] ?? 0]))

// The quarter with the higher count, for what the game says and for the danger.
export function worst(s) {
  const a = s.q1?.[0] ?? -1, b = s.q3?.[0] ?? -1
  return b >= a ? { count: b, rank: s.q3[1], period: PERIOD.q3 } : { count: a, rank: s.q1[1], period: PERIOD.q1 }
}
export function note(s) {
  const w = worst(s)
  return `${s.station} police: ${w.count} carjackings reported, ${w.period}` + (w.rank === 1 ? ', the most of any station in South Africa' : `, number ${w.rank} in South Africa`)
}

export function createHotspots(world, police = []) {
  const list = STATIONS.filter((s) => s.ll).map((s) => {
    const [x, z] = world(s.ll[0], s.ll[1])
    const w = worst(s)
    return { ...s, x, z, ...w, danger: w.count / TOP, note: note(s) }
  })
  // Every other mapped station: a point nearer to one of those is not this hotspot's ground.
  const others = police.filter(([, x, z]) => !list.some((s) => Math.hypot(s.x - x, s.z - z) < 400)).map(([, x, z]) => [x, z])
  const grid = new Map()
  const cell = (x, z) => Math.floor(x / 2000) * 100000 + Math.floor(z / 2000)
  for (const p of others) {
    const k = cell(p[0], p[1])
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(p)
  }
  return {
    list,
    at(x, z) {
      let best = null, bd = REACH
      for (const s of list) {
        const d = Math.hypot(s.x - x, s.z - z)
        if (d < bd) { bd = d; best = s }
      }
      if (!best) return null
      const gx = Math.floor(x / 2000), gz = Math.floor(z / 2000)
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          for (const p of grid.get((gx + i) * 100000 + gz + j) ?? []) if (Math.hypot(p[0] - x, p[1] - z) < bd) return null
      return best
    },
  }
}
