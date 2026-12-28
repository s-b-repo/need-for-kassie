// The Solo sprints, raced in free roam. The three courses of the arcade Solo mode (model.js tracks, in
// the same order: `track` is the index there, so career.js purse(track, won, heat) pays as Solo did)
// are laid on real streets of the map pack, each about as long as its arcade course:
//   Jozi Gold      Johannesburg CBD: east on Marshall Street through the old mining district, north up
//                  Goud Street, back west along Commissioner Street and down Simmonds Street.
//   Jacaranda Run  Arcadia, Pretoria: east on Stanza Bopape Street, south down Leyds Street, west by
//                  Jorissen, Celliers and Kotze streets, and north up Steve Biko Road.
//   Soweto Rush    Orlando West: east along Vilakazi Street, round by Khumalo Main Road and Mtipa
//                  Street, north up Butshingi Street to a finish on Pela Main Road.
// Five more are free-roam races only (track: null, their own purse and fee): Sandton Square Mile,
// Hillbrow Climb, Church Square (Pretoria), Pimville Straight (Chris Hani Road, Soweto) and Centurion
// Circuit. world.js lists every course on its City sprints board (J, then S).
//
// Same shape as the freeway routes in map/n1.json ({ id, name, from, to, metres, par, gates }), so
// world.js can race them with its freeway race: gates are [latitude, longitude], the first is the
// start, the last the finish. Plan them with freeway.js plan(gates, read, { roads: ROADS, reach: REACH }):
// its default keeps to motorways and trunk roads, and town streets need ROADS. A gate stands on a street
// that runs towards the next gate (plan() matches gates by heading); between gates the race takes the
// shortest legal drive, one-ways included, so gates a few hundred metres apart fix the route.
//
// metres: the planned line on pack b4379e618f04. par: an ideal run through the bends (bend speeds from
// freeway.js join, top speed TOP, accelerating at 4.5 m/s² and braking at 7) plus a quarter for
// traffic, rounded to 5 s. tests/sprints.test.mjs re-plans every course against the pack, checks the
// lengths, and has the bot (tests/saga-drive.mjs) drive each one inside par on empty streets.

export const ROADS = (e) => e.kind <= 6 && e.kind !== 0 // town streets, no motorway
export const REACH = 40 // metres from a gate to its street
export const RIVALS = 3 // a city street has room for a smaller field than a freeway
export const TOP = 38 // m/s, the top speed the par assumes on a straight

export const sprints = [
  {
    id: 'jozi-gold',
    track: 0,
    name: 'Jozi Gold',
    city: 'Johannesburg',
    from: 'Marshall Street',
    to: 'Simmonds Street',
    text: 'A lap of the Johannesburg CBD: Marshall Street through the old mining district, up Goud Street, back along Commissioner Street past the Carlton Centre and down Simmonds Street.',
    metres: 2528,
    par: 110,
    gates: [
      [-26.20738, 28.0434],
      [-26.20718, 28.0472],
      [-26.20448, 28.051],
      [-26.20517, 28.04482],
      [-26.20602, 28.03977],
      [-26.20738, 28.03998],
    ],
  },
  {
    id: 'jacaranda-run',
    track: 1,
    name: 'Jacaranda Run',
    city: 'Pretoria',
    from: 'Stanza Bopape Street',
    to: 'Steve Biko Road',
    text: 'Arcadia and Sunnyside under the jacarandas: east on Stanza Bopape Street, down the length of Leyds Street, back west by Jorissen, Celliers and Kotze streets, and up Steve Biko Road.',
    metres: 3236,
    par: 140,
    gates: [
      [-25.74528, 28.20488],
      [-25.7459, 28.20898],
      [-25.75, 28.20918],
      [-25.7558, 28.206],
      [-25.7509, 28.2039],
      [-25.74462, 28.20378],
    ],
  },
  {
    id: 'soweto-rush',
    track: 2,
    name: 'Soweto Rush',
    city: 'Soweto',
    from: 'Vilakazi Street',
    to: 'Pela Main Road',
    text: 'Orlando West: the length of Vilakazi Street, round by Khumalo Main Road and the long curve of Mtipa Street, then north up Butshingi Street to the line on Pela Main Road.',
    metres: 3640,
    par: 155,
    gates: [
      [-26.23802, 27.903],
      [-26.23871, 27.90881],
      [-26.24302, 27.90872],
      [-26.2447, 27.89965],
      [-26.241, 27.9008],
      [-26.23655, 27.90383],
    ],
  },
  // Free-roam courses beyond the arcade three (J, then S, in free roam). track: null; they pay their own
  // purse to the winner, a share of it to second and third and the fee to everyone else who finishes (racepay.js).
  // The arcade three pay three times their arcade purse out here.
  {
    id: 'sandton',
    track: null,
    name: 'Sandton Square Mile',
    city: 'Johannesburg',
    from: 'Rivonia Road',
    to: 'West Street',
    text: 'Glass towers and fast money: north up Rivonia Road, west along Grayston Drive, and back down West Street to the line by Sandton City.',
    purse: 9600,
    fee: 960,
    metres: 3146,
    par: 120,
    gates: [
      [-26.10971, 28.05531],
      [-26.10176, 28.05942],
      [-26.09946, 28.05405],
      [-26.102, 28.05156],
      [-26.10607, 28.05592],
    ],
  },
  {
    id: 'hillbrow',
    track: null,
    name: 'Hillbrow Climb',
    city: 'Johannesburg',
    from: 'Smit Street',
    to: 'Kotze Street',
    text: 'From Braamfontein into Hillbrow: east the length of Smit Street, up Twist Street and back west along Kotze Street to Constitution Hill.',
    purse: 7800,
    fee: 780,
    metres: 2511,
    par: 100,
    gates: [
      [-26.19556, 28.03209],
      [-26.19487, 28.03856],
      [-26.19427, 28.04379],
      [-26.1933, 28.0478],
      [-26.18993, 28.0468],
      [-26.1904, 28.0426],
    ],
  },
  {
    id: 'church-square',
    track: null,
    name: 'Church Square',
    city: 'Pretoria',
    from: 'Madiba Street',
    to: 'Madiba Street',
    text: 'A lap of the Pretoria city centre round Church Square: east on Madiba Street, down Sisulu Street, back along Pretorius Street and up Bosman Street.',
    purse: 8400,
    fee: 840,
    metres: 2900,
    par: 125,
    gates: [
      [-25.74528, 28.184],
      [-25.74475, 28.1915],
      [-25.746, 28.1954],
      [-25.74768, 28.1919],
      [-25.748, 28.188],
      [-25.7466, 28.18565],
      [-25.7451, 28.1868],
    ],
  },
  {
    id: 'pimville',
    track: null,
    name: 'Pimville Straight',
    city: 'Soweto',
    from: 'Chris Hani Road',
    to: 'Chris Hani Road',
    text: 'Flat out across Soweto: four and a half kilometres east along the dual carriageway of Chris Hani Road, from Klipspruit to the far side of Pimville.',
    purse: 10800,
    fee: 1080,
    metres: 4626,
    par: 160,
    gates: [
      [-26.26278, 27.88718],
      [-26.26088, 27.89994],
      [-26.25926, 27.91303],
      [-26.25931, 27.92229],
      [-26.25884, 27.93313],
    ],
  },
  {
    id: 'centurion',
    track: null,
    name: 'Centurion Circuit',
    city: 'Centurion',
    from: 'Jean Avenue',
    to: 'Gerhard Street',
    text: 'Round the lake: down Jean Avenue, across on South Street, up West Avenue past Centurion Lake and back along Gerhard Street.',
    purse: 10200,
    fee: 1020,
    metres: 3653,
    par: 145,
    gates: [
      [-25.84705, 28.19407],
      [-25.85157, 28.20009],
      [-25.85616, 28.2002],
      [-25.85792, 28.19549],
      [-25.85323, 28.18992],
      [-25.84844, 28.1899],
    ],
  },
]

// The gate names world.js shows: Start, Gate 1, ..., Finish.
export const gateNames = (course) => course.gates.map((_, i) => (i === course.gates.length - 1 ? 'Finish' : i ? 'Gate ' + i : 'Start'))

// An ideal run of a planned line (freeway.js join): through every bend at the speed it allows, no
// faster than top, from a standing start. Seconds.
export function idealTime(line, { top = TOP, accel = 4.5, brake = 7, step = 10 } = {}) {
  const fast = line.fast, n = fast.length, v = new Float64Array(n)
  for (let j = 0; j < n; j++) v[j] = Math.min(fast[j], top)
  for (let j = n - 2; j >= 0; j--) v[j] = Math.min(v[j], Math.sqrt(v[j + 1] ** 2 + 2 * brake * step))
  v[0] = 0
  for (let j = 1; j < n; j++) v[j] = Math.min(v[j], Math.sqrt(v[j - 1] ** 2 + 2 * accel * step))
  let t = 0
  for (let j = 1; j < n; j++) t += (2 * step) / Math.max(0.5, v[j] + v[j - 1])
  return t
}
// The par: the ideal run plus a quarter for traffic, rounded to 5 s.
export const parFor = (line) => 5 * Math.round((idealTime(line) * 1.25) / 5)
