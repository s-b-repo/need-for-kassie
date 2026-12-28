// Cut scenes played in 3D: a set built in Blender (tools/scene_assets.py), the cast standing on their
// marks as people3 figures, and a camera that cuts from shot to shot while the lines run as subtitles
// under letterbox bars. Sets: a courtroom, a KSS interview room, a sweet shop, a KSS office, a chop shop
// and a tavern's back room, plus 'world': the game's own scene round the player's car. Everyone and
// everything is invented.
//
//   import { playCutscene, plan, SETS, LOOKS } from './cutscene.js'
//   const run = playCutscene({ set: 'court', lines, cast, title, renderer, scene, anchor, low, root })
//     lines   [[speaker, text, { shot, pose, to, wait }] ...] as saga.js scenes; speaker null is narration.
//             shot: a shot id of the set (below); without one the speaker's own close shot, or the
//             set's wide shot for narration. pose: 'talk' (default while speaking), 'fold', 'phone',
//             'still'. wait: seconds the line holds (default from its length).
//     cast    { speaker: mark } who stands where; the set's own `cast` fills in the rest.
//     title   { title, sub } a card over the first shot.
//     onLine  (step) => seconds | undefined: called as each line shows ({ speaker, text, id, ... }), so the
//             host can play its voice clip (id: opts.id) and hold the line for the clip; null at the end.
//     renderer  the game's WebGLRenderer to draw with (the host stops drawing while the scene runs),
//             or none: the scene makes its own full-screen canvas.
//     draw           (camera) for set 'world': how the game draws its street; straight to the canvas without it
//     scene, anchor  only for set 'world': the game's scene and { x, y, z, h } of the car. Shots and
//             marks there are in the car's frame: x right, y up, z ahead.
//   run.done  a promise: { skipped } when the scene has ended;  run.next(), run.skip(), run.line
//   Keys: Space, Enter or a click: the next line. Esc: skip the scene.
//
//   plan(set, lines, cast)  -> [{ speaker, text, mark, shot, seconds, pose }]   pure, for tests
//
// Shot ids, per set (what saga.js scene lines may name):
//   court      wide, bench, bench-close, dock, dock-close, prosecutor, defence, witness, captain, gallery,
//              door, clerk, orderly
//   cell       wide, cctv, suspect, officer, officer-up, mirror, door
//   sweetshop  front, sign, street, counter, keeper, buyer, jars, curtain
//   office     wide, desk, desk-up, visitor, wall, board, colonel, door, window
//   chopshop   wide, car, bench, plates, boss, sbu, worker, hoist, door, outside
//   tavern     wide, table, bookkeeper, sbu, ledger, heavies, heavy1, heavy2, tv, door
//   world      wide, low, high, side, driver, officer
// Marks, per set (where the cast may stand):
//   court      judge, clerk, witness, dock, orderly, prosecutor, defence, captain, captain-up, gallery1..6
//   cell       suspect, officer, officer-up, door
//   sweetshop  keeper, buyer, runner, street, lookout
//   office     desk, desk-up, visitor, wall, board, colonel, door
//   chopshop   boss, sbu, worker, worker2, door, lookout
//   tavern     bookkeeper, sbu, heavy1, heavy2, door
//   world      driver, officer, officer2
// Space: the game's (x east, y up, z south); in a set, its origin is the middle of the floor.
import * as THREE from './three.module.min.js'
import { readUnits } from './units3d.js'
import { streetPack } from './streetPack.js'
import { walkerDepthVertex, walkerVertex } from './walkers.js'
import { dressPeople } from './peoplelook.js'
import { MEMBERS, HEIR } from './stokvel.js'

const { PI, sin, cos, atan2, min, max, hypot, floor } = Math

// [x, floor y, z, facing]: facing is the turn about y; a figure at 0 faces +z (south).
const toward = (from, to) => atan2(to[0] - from[0], to[2] - from[2])
export const SETS = {
  court: {
    prop: 'court',
    marks: {
      judge: [0, 0.9, -8.3, 0], clerk: [-0.8, 0.3, -5.75, 0, { crouch: 0.4 }], witness: [4.8, 0.4, -4.3, -1.1],
      dock: [-3.95, 0.3, 1.6, 2.78], orderly: [-5.9, 0, 0.6, 2.6, { pose: 'fold' }],
      prosecutor: [1.2, 0, -0.75, PI], defence: [-1.2, 0, -0.75, PI],
      captain: [3.0, 0, 4.4, PI, { crouch: 0.42 }], 'captain-up': [2.2, 0, 2.6, -1.72],
      gallery1: [-2.0, 0, 4.4, PI, { crouch: 0.42 }], gallery2: [-3.6, 0, 5.4, PI, { crouch: 0.42 }], gallery3: [1.8, 0, 5.4, PI, { crouch: 0.42 }],
      gallery4: [-1.6, 0, 6.4, PI, { crouch: 0.42 }], gallery5: [4.4, 0, 6.4, PI, { crouch: 0.42 }], gallery6: [-4.8, 0, 7.4, PI, { crouch: 0.42 }],
    },
    shots: {
      wide: { from: [0.6, 3.4, 8.6], look: [0, 1.5, -6], fov: 50, to: [0.2, 3.1, 7.4] },
      bench: { from: [0.3, 1.6, -2.6], look: [0, 2.35, -8.3], fov: 34 },
      'bench-close': { from: [-0.5, 2.3, -5.2], look: [0, 2.45, -8.3], fov: 26 },
      dock: { from: [-2.0, 1.7, -1.5], look: [-3.95, 1.75, 1.6], fov: 32 },
      'dock-close': { from: [-3.85, 1.5, -0.5], look: [-3.95, 1.9, 1.6], fov: 26 },
      prosecutor: { from: [2.6, 1.55, -3.1], look: [1.2, 1.5, -0.75], fov: 30 },
      defence: { from: [-2.6, 1.55, -3.1], look: [-1.2, 1.5, -0.75], fov: 30 },
      witness: { from: [2.2, 1.85, -2.4], look: [4.8, 1.9, -4.3], fov: 30 },
      captain: { from: [0.6, 1.5, 1.0], look: [2.2, 1.55, 2.6], fov: 30 },
      gallery: { from: [0.2, 2.0, -1.6], look: [0, 1.1, 6], fov: 46 },
      door: { from: [0.4, 1.6, 3.6], look: [0, 1.3, 9], fov: 44 },
      clerk: { from: [-0.2, 1.75, -3.6], look: [-0.8, 1.8, -5.75], fov: 30 },
      orderly: { from: [-3.6, 1.6, -1.3], look: [-5.9, 1.6, 0.6], fov: 30 },
    },
    // Whose close shot is whose: a speaker on a mark gets the shot listed here.
    shotOf: { judge: 'bench-close', clerk: 'clerk', witness: 'witness', dock: 'dock-close', prosecutor: 'prosecutor', defence: 'defence', captain: 'gallery', 'captain-up': 'captain', orderly: 'orderly' },
    wide: 'wide',
    // The court's own people, named as saga.js names them. Mokoena is not in any set's cast: she is a
    // lieutenant in the court scenes and a captain later, and each scene puts her on a mark itself.
    cast: { Sbu: 'dock', 'Magistrate Mthembu': 'judge', 'Prosecutor Mahlangu': 'prosecutor', 'Mr Seabi': 'defence', 'Court clerk': 'clerk', 'Court orderly': 'orderly' },
    extras: { gallery1: 'Auntie Palesa', gallery2: 'Bra Zakes', gallery3: 'youth', gallery4: 'man', gallery5: 'woman', gallery6: 'braids' },
    light: 'court',
  },
  cell: {
    prop: 'cell',
    marks: {
      suspect: [0, 0, 0.55, PI, { crouch: 0.42 }], officer: [0, 0, -0.95, 0, { crouch: 0.42 }],
      'officer-up': [-1.3, 0, -1.7, 0.7, { pose: 'fold' }], door: [1.4, 0, 2.05, PI],
    },
    shots: {
      wide: { from: [1.7, 2.35, 2.2], look: [0, 0.9, -0.3], fov: 56 },
      cctv: { from: [1.95, 2.55, 2.3], look: [0, 0.7, -0.2], fov: 62, filter: 'grayscale(1) contrast(1.25) brightness(1.1)' },
      suspect: { from: [0.4, 1.45, -1.05], look: [0, 1.45, 0.55], fov: 34 },
      officer: { from: [-0.4, 1.42, 0.6], look: [0, 1.38, -0.95], fov: 34 },
      'officer-up': { from: [0.7, 1.45, 0.5], look: [-1.3, 1.62, -1.7], fov: 34 },
      mirror: { from: [-1.95, 1.45, 0.5], look: [0.1, 1.1, 0.0], fov: 42 },
      door: { from: [-0.6, 1.6, -1.2], look: [1.4, 1.5, 2.05], fov: 40 },
    },
    shotOf: { suspect: 'suspect', officer: 'officer', 'officer-up': 'officer-up', door: 'door' },
    wide: 'wide',
    cast: { Sbu: 'suspect' },
    extras: {},
    light: 'cell',
  },
  sweetshop: {
    prop: 'sweetshop',
    // The road in front is drawn here, not in the model: the set reaches out over it.
    extent: { max: [20, 20, 24] },
    marks: {
      keeper: [0.3, 0.12, -1.6, 0], buyer: [-0.3, 0.12, 0.35, PI], runner: [-2.5, 0.12, -3.4, 0.6],
      street: [1.6, 0, 4.2, PI], lookout: [-4.6, 0, 3.2, 1.3, { pose: 'phone' }],
    },
    shots: {
      front: { from: [0.4, 1.7, 9.5], look: [0, 1.9, 2], fov: 44, to: [0.2, 1.65, 8.2] },
      sign: { from: [0.8, 1.4, 6.2], look: [0, 3.3, 2], fov: 40 },
      street: { from: [6.2, 1.3, 7.2], look: [0, 1.4, 2.2], fov: 40 },
      counter: { from: [-0.95, 1.65, 1.3], look: [0.3, 1.55, -1.6], fov: 34 },
      keeper: { from: [0.95, 1.62, 0.55], look: [0.3, 1.7, -1.6], fov: 26 },
      buyer: { from: [0.7, 1.6, -1.15], look: [-0.3, 1.6, 0.35], fov: 30 },
      jars: { from: [1.6, 1.6, -1.9], look: [-1.0, 1.5, -3.7], fov: 40 },
      curtain: { from: [0.3, 1.6, -1.8], look: [-2.5, 1.4, -3.8], fov: 36 },
    },
    shotOf: { keeper: 'keeper', buyer: 'buyer', runner: 'curtain', street: 'street', lookout: 'street' },
    wide: 'front',
    cast: { Sbu: 'buyer', 'Mama Sugar': 'keeper' },
    extras: { lookout: 'Lucky' },
    light: 'sweetshop',
  },
  // A KSS office in Marshalltown: Mokoena's desk, the wall of cars that got away, the whiteboard.
  office: {
    prop: 'office',
    marks: {
      desk: [0, 0, -1.6, 0, { crouch: 0.42 }], 'desk-up': [1.1, 0, -1.3, -0.5],
      visitor: [0, 0, -0.05, PI, { crouch: 0.42 }], wall: [-2.2, 0, -0.2, -PI / 2],
      board: [2.3, 0, -0.3, PI / 2], colonel: [1.9, 0, 0.35, -2.0], door: [-1.8, 0, 2.05, PI],
    },
    shots: {
      wide: { from: [2.6, 2.3, 2.2], look: [-0.6, 0.9, -1.0], fov: 58 },
      desk: { from: [0.55, 1.42, 0.3], look: [0, 1.36, -1.6], fov: 32 },
      'desk-up': { from: [-0.1, 1.6, 0.4], look: [1.1, 1.62, -1.3], fov: 30 },
      visitor: { from: [-0.5, 1.42, -1.75], look: [0, 1.36, -0.05], fov: 34 },
      wall: { from: [-0.8, 1.65, 0.6], look: [-3.0, 1.55, -0.2], fov: 46 },
      board: { from: [0.8, 1.65, 0.7], look: [3.0, 1.5, -0.3], fov: 46 },
      colonel: { from: [0.1, 1.62, -0.75], look: [1.9, 1.62, 0.35], fov: 30 },
      door: { from: [0.6, 1.6, -1.5], look: [-1.8, 1.55, 2.05], fov: 40 },
      window: { from: [-0.4, 1.5, 0.9], look: [1.5, 1.6, -2.5], fov: 40 },
    },
    shotOf: { desk: 'desk', 'desk-up': 'desk-up', visitor: 'visitor', wall: 'wall', board: 'board', colonel: 'colonel', door: 'door' },
    wide: 'wide',
    cast: { Sbu: 'visitor' },
    extras: {},
    light: 'office',
  },
  // Ghost Plates' workshop in Booysens, open to its yard: a stripped car on stands, the hoist, the bench.
  chopshop: {
    prop: 'chopshop',
    extent: { min: [-9, -1, -5], max: [9, 7, 11] },
    marks: {
      boss: [3.7, 0, -0.6, -1.2], sbu: [1.0, 0, 1.6, PI - 0.5], worker: [-0.25, 0, -1.0, -PI / 2, { crouch: 0.5, pose: 'still' }],
      worker2: [2.2, 0, -2.6, -0.3], door: [-0.5, 0, 3.6, PI], lookout: [-3.5, 0, 6.2, 0.4, { pose: 'phone' }],
    },
    shots: {
      wide: { from: [3.5, 2.5, 3.6], look: [-1.2, 1.0, -0.6], fov: 60, to: [3.2, 2.3, 3.1] },
      car: { from: [1.2, 1.4, 1.8], look: [-1.5, 0.9, -0.5], fov: 44 },
      bench: { from: [1.6, 1.7, 0.6], look: [4.6, 1.3, -0.6], fov: 40 },
      plates: { from: [1.2, 1.9, -1.4], look: [1.2, 2.0, -3.95], fov: 38 },
      boss: { from: [2.3, 1.62, 0.6], look: [3.7, 1.42, -0.6], fov: 30 },
      sbu: { from: [2.5, 1.6, -0.1], look: [1.0, 1.62, 1.6], fov: 32 },
      worker: { from: [0.9, 1.3, -0.2], look: [-0.25, 1.35, -1.0], fov: 38 },
      hoist: { from: [0.6, 1.6, 0.2], look: [2.2, 1.62, -2.6], fov: 34 },
      door: { from: [0.5, 1.6, 0.2], look: [-0.5, 1.6, 3.6], fov: 36 },
      outside: { from: [-1.0, 1.5, 2.2], look: [-3.5, 1.5, 6.2], fov: 40 },
    },
    shotOf: { boss: 'boss', sbu: 'sbu', worker: 'worker', worker2: 'hoist', door: 'door', lookout: 'outside' },
    wide: 'wide',
    cast: { Sbu: 'sbu', Doc: 'boss' },
    extras: { worker: 'worker', worker2: 'man', lookout: 'youth' },
    light: 'chopshop',
  },
  // The back room of a tavern, where The Ledger keeps its book.
  tavern: {
    prop: 'tavern',
    marks: {
      bookkeeper: [0, 0, -1.0, 0, { crouch: 0.42 }], sbu: [0, 0, 0.4, PI, { crouch: 0.42 }],
      heavy1: [-1.9, 0, -0.9, 0.9, { pose: 'fold' }], heavy2: [1.7, 0, -1.2, -0.7, { pose: 'fold' }], door: [-1.5, 0, -2.15, 0],
    },
    shots: {
      wide: { from: [1.9, 2.1, 2.1], look: [-0.4, 0.9, -0.6], fov: 58 },
      table: { from: [0.9, 1.9, 1.3], look: [0, 0.8, -0.3], fov: 46 },
      bookkeeper: { from: [0.4, 1.42, 0.2], look: [0, 1.39, -1.0], fov: 30 },
      sbu: { from: [-0.4, 1.42, -0.75], look: [0, 1.39, 0.4], fov: 32 },
      ledger: { from: [0.55, 1.55, 0.3], look: [0, 0.79, -0.3], fov: 32 },
      heavies: { from: [0.3, 2.2, 1.9], look: [0, 1.4, -1.0], fov: 62 },
      heavy1: { from: [-0.6, 1.62, 0.3], look: [-1.9, 1.42, -0.9], fov: 32 },
      heavy2: { from: [0.7, 1.62, 0.2], look: [1.7, 1.42, -1.2], fov: 32 },
      tv: { from: [0.3, 1.6, 0.8], look: [0.9, 2.0, -2.45], fov: 40 },
      door: { from: [0.3, 1.55, 0.6], look: [-1.5, 1.55, -2.15], fov: 36 },
    },
    shotOf: { bookkeeper: 'bookkeeper', sbu: 'sbu', heavy1: 'heavy1', heavy2: 'heavy2', door: 'door' },
    wide: 'wide',
    cast: { Sbu: 'sbu', 'The Bookkeeper': 'bookkeeper' },
    extras: { heavy1: 'Quiet', heavy2: 'Two-Hats' },
    light: 'tavern',
  },
  world: {
    prop: null,
    marks: { driver: [-1.7, 0, 0.4, -1.2], officer: [-3.2, 0, 1.6, 2.0], officer2: [-2.6, 0, -1.4, 1.2] },
    shots: {
      wide: { from: [9, 4.5, 12], look: [0, 1, 0], fov: 46, to: [7, 3.8, 10] },
      low: { from: [2.8, 0.6, 5.5], look: [0, 0.9, 0], fov: 38 },
      high: { from: [0.5, 22, 3], look: [0, 0, 0], fov: 50 },
      side: { from: [-7, 1.5, 0.5], look: [0, 1, 0], fov: 40 },
      driver: { from: [-3.6, 1.6, 2.6], look: [-1.7, 1.6, 0.4], fov: 30 },
      officer: { from: [-0.8, 1.65, 0.0], look: [-3.2, 1.65, 1.6], fov: 30 },
    },
    shotOf: { driver: 'driver', officer: 'officer', officer2: 'officer' },
    wide: 'wide',
    cast: { Sbu: 'driver' },
    extras: {},
    light: null,
  },
}

// How the people look: a people3 figure and the colours of top, trousers and skin. Speakers not
// listed get one picked from their name.
export const LOOKS = {
  // Sbu is a mechanic, but not on a building site: short hair, no hard hat.
  Sbu: { figure: 'man', top: '#2f4a7a', legs: '#2c3e5e', skin: '#5a3a28' },
  'Captain Thandi Mokoena': { figure: 'lady', top: '#1f3557', legs: '#1a2233', skin: '#6b4630' },
  'Lieutenant Thandi Mokoena': { figure: 'lady', top: '#1f3557', legs: '#1a2233', skin: '#6b4630' },
  'Magistrate Mthembu': { figure: 'man', top: '#151515', legs: '#151515', skin: '#4a3022' },
  'Prosecutor Mahlangu': { figure: 'braids', top: '#3a3d44', legs: '#2a2c31', skin: '#7a5238' },
  'Mr Seabi': { figure: 'man', top: '#5b4636', legs: '#2e2a26', skin: '#5a3a28' },
  'Court clerk': { figure: 'woman', top: '#c96a2a', legs: '#23262e', skin: '#6b4630' },
  'Court orderly': { figure: 'guard', top: '#9db7d0', legs: '#23262e', skin: '#4a3022' },
  Lucky: { figure: 'youth', top: '#3a6b4a', legs: '#2c3e5e', skin: '#5a3a28' },
  Doc: { figure: 'elder', top: '#3d4a5c', legs: '#3d4a5c', skin: '#4a3022' },
  Tiny: { figure: 'man', top: '#6b6f74', legs: '#23262e', skin: '#5a3a28' },
  'The Bookkeeper': { figure: 'man', top: '#24252b', legs: '#24252b', skin: '#5a3a28' },
  Quiet: { figure: 'man', top: '#141414', legs: '#1d1f26', skin: '#4a3022' },
  'Two-Hats': { figure: 'elder', top: '#3b2f2a', legs: '#1d1f26', skin: '#6b4630' },
  worker: { figure: 'worker', top: '#2f4a7a', legs: '#2f4a7a', skin: '#4a3022' },
  officer: { figure: 'guard', top: '#1f3557', legs: '#1a2233', skin: '#5a3a28' },
  'Mama Sugar': { figure: 'gogo', top: '#ff7fb0', legs: '#4a4238', skin: '#5a3a28' },
  'Auntie Palesa': { figure: 'gogo', top: '#8a2f2a', legs: '#4a4238', skin: '#6b4630' },
  'Bra Zakes': { figure: 'man', top: '#3a6b4a', legs: '#23262e', skin: '#4a3022' },
  'Zee Dube': { figure: 'locs', top: '#ff5fa2', legs: '#1d1f26', skin: '#7a5238' },
  'Koos Venter': { figure: 'man', top: '#d9b23a', legs: '#4a4238', skin: '#b98a66' },
  'Colonel Dlamini': { figure: 'guard', top: '#4f5a35', legs: '#3c4429', skin: '#4a3022' },
  Chrome: { figure: 'man', top: '#c9d3dc', legs: '#1d1f26', skin: '#5a3a28' },
  runner: { figure: 'youth', top: '#3a6b4a', legs: '#2c3e5e', skin: '#5a3a28' },
  // The people of the stokvel, as they look on the Kasi page.
  ...Object.fromEntries([...MEMBERS.slice(1), { ...MEMBERS[9], ...HEIR }].map((m) => [m.name, { figure: m.figure, top: m.top, legs: '#23262e', skin: m.skin }])),
}
const FIGURES = ['man', 'worker', 'woman', 'lady', 'youth', 'elder', 'gogo', 'braids', 'locs', 'jogger']
const TOPS = ['#c9c4b8', '#2f4a7a', '#8a2f2a', '#3a6b4a', '#d9b23a', '#1d1f26', '#e8e6e0', '#6b4a8a', '#c96a2a', '#4f8fb8']
const LEGS = ['#23262e', '#2c3e5e', '#4a4238', '#6f6a5e', '#1a1c20']
const SKINS = ['#5a3a28', '#6b4630', '#7a5238', '#4a3022', '#8a6244']
const hash = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export function lookOf(name) {
  if (LOOKS[name]) return LOOKS[name]
  if (FIGURES.includes(name)) return { figure: name, top: TOPS[hash(name) % TOPS.length], legs: LEGS[hash(name + 'l') % LEGS.length], skin: SKINS[hash(name + 's') % SKINS.length] }
  const h = hash(String(name))
  return { figure: FIGURES[h % FIGURES.length], top: TOPS[(h >>> 4) % TOPS.length], legs: LEGS[(h >>> 8) % LEGS.length], skin: SKINS[(h >>> 12) % SKINS.length] }
}

// Where a figure's head is on a mark: a crouch lowers it about 0.3 m per unit (walkers.js).
export const headY = (at) => at[1] + 1.62 - 0.3 * (at[4]?.crouch ?? 0)

// Seconds a line holds: time to read it, never less than 2.6 s.
export const readTime = (text) => max(2.6, 1.2 + String(text ?? '').length * 0.052)

// Who stands where and which shot each line takes. Pure.
export function plan(set, lines = [], cast = {}) {
  const S = SETS[set]
  if (!S) throw Error('cutscene: no set ' + set)
  const where = { ...S.cast, ...cast }
  // A speaker who is one of the set's extras keeps that extra's mark; others get the free marks in order.
  const taken = new Set(Object.values(where))
  const extra = Object.fromEntries(Object.entries(S.extras).filter(([m]) => !taken.has(m)).map(([m, who]) => [who, m]))
  for (const m of Object.values(extra)) taken.add(m)
  const spare = Object.keys(S.marks).filter((m) => !taken.has(m))
  for (const [speaker] of lines) if (speaker && !where[speaker]) where[speaker] = extra[speaker] ?? spare.shift() ?? null
  return lines.map(([speaker, text, o = {}]) => {
    const mark = speaker ? where[speaker] ?? null : null
    let shot = o.shot && S.shots[o.shot] ? o.shot : mark ? S.shotOf[mark] ?? S.wide : S.wide
    return { speaker, text: String(text ?? ''), mark, shot, seconds: o.wait ?? readTime(text), pose: o.pose ?? (speaker ? 'talk' : null), id: o.id ?? null }
  })
}
// Everyone on stage: the cast of the lines, the set's own cast and its extras.
export function stage(set, lines = [], cast = {}) {
  const S = SETS[set], where = { ...S.cast, ...cast }
  const steps = plan(set, lines, cast)
  const on = new Map()
  for (const s of steps) if (s.speaker && s.mark) on.set(s.speaker, s.mark)
  for (const [who, mark] of Object.entries(where)) if (mark && S.marks[mark] && ![...on.values()].includes(mark)) on.set(who, mark)
  // An extra who is already on stage as somebody's cast (moved to another mark) is not drawn twice.
  for (const [mark, who] of Object.entries(S.extras)) if (![...on.values()].includes(mark) && !on.has(who)) on.set(who + '@' + mark, mark)
  return [...on].map(([who, mark]) => ({ who: who.split('@')[0], mark, at: S.marks[mark] }))
}

// ---- the atlas ----------------------------------------------------------------------------------
// Cells as tools/scene_assets.py CELLS; pixel rects [x, y, w, h], y down.
export const CELLS = {
  crest: [0, 0, 512, 512], clock: [512, 0, 256, 256], notice: [768, 0, 256, 256],
  poster1: [512, 256, 256, 256], poster2: [768, 256, 256, 256],
  sweets: [0, 512, 1024, 256], menu: [0, 768, 512, 256], room: [512, 768, 512, 128], warn: [512, 896, 512, 128],
  kss: [1024, 0, 512, 512], wall: [1536, 0, 512, 512], board: [1024, 512, 1024, 512], door: [0, 1792, 512, 128],
  plates: [0, 1024, 1024, 256], parts: [0, 1280, 512, 512], nosmoke: [512, 1280, 512, 256], calendar: [512, 1536, 512, 512],
  tv: [1024, 1024, 512, 288], lager: [1536, 1024, 256, 384], rules: [1024, 1344, 512, 128], ledger: [1024, 1536, 512, 384],
  tavern: [1536, 1408, 512, 128],
}
export const ATLAS = 2048
function atlas() {
  const c = document.createElement('canvas')
  c.width = c.height = ATLAS
  const g = c.getContext('2d')
  const text = (t, x, y, w, colour, weight, size, font = 'system-ui, sans-serif') => {
    g.fillStyle = colour
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let s = size
    do g.font = `${weight} ${s}px ${font}`
    while (g.measureText(t).width > w && --s > 8)
    g.fillText(t, x, y)
  }
  // The crest: a plain pair of scales in a ring, and the name of the court.
  {
    const [x, y, w] = CELLS.crest, cx = x + w / 2, cy = y + w / 2
    g.fillStyle = '#3e2615'
    g.fillRect(x, y, w, w)
    g.strokeStyle = '#c9a34a'
    g.lineWidth = 14
    g.beginPath(); g.arc(cx, cy - 30, 170, 0, 2 * PI); g.stroke()
    g.lineWidth = 10
    g.beginPath(); g.moveTo(cx, cy - 150); g.lineTo(cx, cy + 70); g.moveTo(cx - 120, cy - 100); g.lineTo(cx + 120, cy - 100); g.stroke()
    for (const sx of [-1, 1]) {
      g.beginPath(); g.moveTo(cx + sx * 120, cy - 100); g.lineTo(cx + sx * 155, cy - 10); g.lineTo(cx + sx * 85, cy - 10); g.closePath(); g.stroke()
      g.beginPath(); g.ellipse(cx + sx * 120, cy - 8, 42, 12, 0, 0, PI); g.fillStyle = '#c9a34a'; g.fill()
    }
    g.fillRect(cx - 50, cy + 66, 100, 14)
    text('REGIONAL COURT', cx, y + w - 50, w - 60, '#e9d08a', '700', 46, 'Georgia, serif')
  }
  // The clock: today's hour.
  {
    const [x, y, w] = CELLS.clock, cx = x + w / 2, cy = y + w / 2, d = new Date()
    g.fillStyle = '#f4f1e8'; g.fillRect(x, y, w, w)
    g.fillStyle = '#1d1d1d'
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; g.fillRect(cx + sin(a) * 100 - 4, cy - cos(a) * 100 - 4, 8, 8) }
    g.strokeStyle = '#1d1d1d'; g.lineCap = 'round'
    const hand = (a, r, wd) => { g.lineWidth = wd; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + sin(a) * r, cy - cos(a) * r); g.stroke() }
    hand(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * 2 * PI, 58, 10)
    hand((d.getMinutes() / 60) * 2 * PI, 88, 6)
  }
  {
    const [x, y, w, h] = CELLS.notice
    g.fillStyle = '#f4f1e8'; g.fillRect(x, y, w, h)
    g.fillStyle = '#1f3557'; g.fillRect(x, y, w, 56)
    text('KSS', x + w / 2, y + 30, w - 40, '#ffffff', '800', 40)
    text('INTERVIEW ROOM 2', x + w / 2, y + 92, w - 30, '#1f3557', '800', 28)
    text('Everything said here', x + w / 2, y + 150, w - 30, '#333', '500', 22)
    text('is recorded.', x + w / 2, y + 182, w - 30, '#333', '500', 22)
  }
  // Two invented posters for the shop front, the shop's own sign, its price board and its notice.
  {
    const [x, y, w, h] = CELLS.poster1
    g.fillStyle = '#d9342b'; g.fillRect(x, y, w, h)
    text('FIZZ-O', x + w / 2, y + 70, w - 30, '#ffffff', 'italic 900', 70)
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(x + w / 2, y + 160, 46, 0, 2 * PI); g.fill()
    text('R12', x + w / 2, y + 160, 80, '#d9342b', '900', 40)
    text('ICE COLD', x + w / 2, y + 228, w - 40, '#ffffff', '700', 26)
  }
  {
    const [x, y, w, h] = CELLS.poster2
    g.fillStyle = '#1f6fb2'; g.fillRect(x, y, w, h)
    text('AIRTIME', x + w / 2, y + 60, w - 30, '#ffffff', '900', 48)
    text('DATA', x + w / 2, y + 115, w - 30, '#ffd23f', '900', 56)
    text('SOLD HERE', x + w / 2, y + 190, w - 30, '#ffffff', '700', 30)
  }
  {
    const [x, y, w, h] = CELLS.sweets
    g.fillStyle = '#fff1d6'; g.fillRect(x, y, w, h)
    g.fillStyle = '#ff5fa2'; g.fillRect(x, y, w, 18); g.fillRect(x, y + h - 18, w, 18)
    text('LEKKER LEKKER SWEETS', x + w / 2, y + 108, w - 260, '#d9342b', 'italic 900', 120, 'Georgia, serif')
    text('SWEETS · COOLDRINK · AIRTIME · KOTA', x + w / 2, y + 196, w - 200, '#1f3557', '700', 40)
    for (const [cx, col] of [[90, '#53c7f0'], [w - 90, '#ffd23f']]) {
      g.fillStyle = '#f5f5f5'; g.fillRect(x + cx - 4, y + 120, 8, 100)
      g.fillStyle = col; g.beginPath(); g.arc(x + cx, y + 100, 54, 0, 2 * PI); g.fill()
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 8; g.beginPath(); g.arc(x + cx, y + 100, 30, 0, 4.2); g.stroke()
    }
  }
  {
    const [x, y, w, h] = CELLS.menu
    g.fillStyle = '#20262b'; g.fillRect(x, y, w, h)
    const rows = [['Lollipop', 'R2'], ['Toffee', 'R1'], ['Bubble gum', 'R1'], ['Kota', 'R35'], ['Ice', 'R5']]
    rows.forEach(([a, b], i) => {
      g.textAlign = 'left'; g.fillStyle = '#f4f1e8'; g.font = '600 34px system-ui, sans-serif'; g.fillText(a, x + 30, y + 34 + i * 46)
      g.textAlign = 'right'; g.fillStyle = '#ffd23f'; g.fillText(b, x + w - 30, y + 34 + i * 46)
    })
  }
  {
    const [x, y, w, h] = CELLS.room
    g.fillStyle = '#3e2615'; g.fillRect(x, y, w, h)
    text('COURTROOM 4', x + w / 2, y + h / 2, w - 40, '#e9d08a', '700', 70, 'Georgia, serif')
  }
  {
    const [x, y, w, h] = CELLS.warn
    g.fillStyle = '#ffd23f'; g.fillRect(x, y, w, h)
    text('NO CREDIT · NO LOITERING', x + w / 2, y + h / 2, w - 30, '#1d1d1d', '800', 50)
  }
  paintOffice(g, text)
  paintChopShop(g, text)
  paintTavern(g, text)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// The office: the KSS plaque, the wall of cars that got away, the whiteboard and the desk nameplate.
function paintOffice(g, text) {
  {
    const [x, y, w] = CELLS.kss, cx = x + w / 2
    g.fillStyle = '#e9e6dc'; g.fillRect(x, y, w, w)
    // A shield with a kestrel's outline: invented, like the force.
    g.fillStyle = '#1f3557'
    g.beginPath(); g.moveTo(cx - 150, y + 60); g.lineTo(cx + 150, y + 60); g.lineTo(cx + 150, y + 230); g.quadraticCurveTo(cx + 150, y + 340, cx, y + 400); g.quadraticCurveTo(cx - 150, y + 340, cx - 150, y + 230); g.closePath(); g.fill()
    g.strokeStyle = '#c9a34a'; g.lineWidth = 10; g.stroke()
    g.fillStyle = '#c9a34a'
    g.beginPath(); g.moveTo(cx, y + 150); g.lineTo(cx + 110, y + 190); g.lineTo(cx + 30, y + 200); g.lineTo(cx + 18, y + 290); g.lineTo(cx, y + 250); g.lineTo(cx - 18, y + 290); g.lineTo(cx - 30, y + 200); g.lineTo(cx - 110, y + 190); g.closePath(); g.fill()
    text('KSS', cx, y + 112, 200, '#ffffff', '900', 62)
    text('KASSIE STREET SQUAD', cx, y + 450, w - 40, '#1f3557', '800', 34)
  }
  {
    // Cork, pinned photographs of cars (drawn, not real), string to the one in the middle.
    const [x, y, w, h] = CELLS.wall
    g.fillStyle = '#b4875a'; g.fillRect(x, y, w, h)
    g.fillStyle = 'rgba(80,50,25,0.25)'
    for (let i = 0; i < 260; i++) g.fillRect(x + ((i * 97) % w), y + ((i * 61) % h), 3, 3)
    const photo = (px, py, body, label, tilt) => {
      g.save(); g.translate(px, py); g.rotate(tilt)
      g.fillStyle = '#f4f1e8'; g.fillRect(-62, -48, 124, 100)
      g.fillStyle = '#5b6470'; g.fillRect(-54, -40, 108, 66)
      g.fillStyle = body; g.fillRect(-40, -12, 80, 22); g.fillRect(-26, -26, 46, 16)
      g.fillStyle = '#111'; g.beginPath(); g.arc(-24, 12, 9, 0, 2 * PI); g.arc(24, 12, 9, 0, 2 * PI); g.fill()
      g.fillStyle = '#333'; g.font = '600 15px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(label, 0, 42)
      g.fillStyle = '#d9342b'; g.beginPath(); g.arc(0, -44, 6, 0, 2 * PI); g.fill()
      g.restore()
    }
    const at = [[90, 90, '#c23b3b', 'GOLF? N1', -0.06], [256, 80, '#2f6fd1', 'R21 x3', 0.04], [420, 96, '#e2b33a', 'BAKKIE', -0.03],
      [92, 420, '#3a6b4a', 'SOWETO', 0.05], [256, 432, '#a874ff', 'PURPLE?', -0.04], [420, 418, '#1d1f26', 'NO PLATES', 0.03]]
    g.strokeStyle = '#d9342b'; g.lineWidth = 3
    for (const [px, py] of at) { g.beginPath(); g.moveTo(x + 256, y + 214); g.lineTo(x + px, y + py - 44); g.stroke() }
    for (const [px, py, body, label, tilt] of at) photo(x + px, y + py, body, label, tilt)
    photo(x + 256, y + 258, '#e8e6e0', 'THE TAXI', 0)
    g.strokeStyle = '#d9342b'; g.lineWidth = 6; g.beginPath(); g.arc(x + 256, y + 258, 78, 0, 2 * PI); g.stroke()
  }
  {
    // The whiteboard: a route in blue, a circled place in red, the day's plan in black.
    const [x, y, w, h] = CELLS.board
    g.fillStyle = '#f7f7f4'; g.fillRect(x, y, w, h)
    g.strokeStyle = '#1d4fd1'; g.lineWidth = 7; g.lineJoin = 'round'
    g.beginPath(); g.moveTo(x + 80, y + 420); g.lineTo(x + 230, y + 330); g.lineTo(x + 300, y + 360); g.lineTo(x + 470, y + 210); g.lineTo(x + 560, y + 230); g.stroke()
    g.strokeStyle = '#d9342b'; g.lineWidth = 6
    g.beginPath(); g.ellipse(x + 560, y + 230, 70, 44, 0, 0, 2 * PI); g.stroke()
    const hand = (t, px, py, col, size) => { g.fillStyle = col; g.font = `italic 700 ${size}px "Comic Sans MS", system-ui, sans-serif`; g.textAlign = 'left'; g.fillText(t, px, py) }
    hand('OP. SWEET TOOTH', x + 60, y + 80, '#1d1d1d', 54)
    hand('front: sweet shop?', x + 520, y + 320, '#d9342b', 30)
    hand('06:00 brief', x + 680, y + 120, '#1d1d1d', 36)
    hand('2 units + raid team', x + 680, y + 170, '#1d1d1d', 32)
    hand('driver: MASEKO', x + 680, y + 220, '#1d4fd1', 34)
    hand('no sirens until door', x + 680, y + 270, '#1d1d1d', 30)
    hand('Orlando W', x + 200, y + 460, '#1d4fd1', 30)
  }
  {
    const [x, y, w, h] = CELLS.door
    g.fillStyle = '#141414'; g.fillRect(x, y, w, h)
    g.fillStyle = '#c9a34a'; g.fillRect(x + 8, y + 8, w - 16, 4); g.fillRect(x + 8, y + h - 12, w - 16, 4)
    text('T. MOKOENA', x + w / 2, y + h / 2 + 2, w - 60, '#e9d08a', '700', 64, 'Georgia, serif')
  }
}
// The chop shop: the plate rack, the price board, the house rules and a calendar.
function paintChopShop(g, text) {
  {
    const [x, y, w, h] = CELLS.plates
    g.fillStyle = '#3e3024'; g.fillRect(x, y, w, h)
    const plates = ['ND 44 TX GP', 'KL 09 PQ GP', 'BB 71 ZT GP', 'MJ 12 RW GP', 'FT 36 XH GP', 'HV 58 LC GP', 'WD 20 NK GP', 'PR 63 SJ GP']
    plates.forEach((t, i) => {
      const px = x + 20 + (i % 4) * 250, py = y + 22 + Math.floor(i / 4) * 118
      g.fillStyle = i % 3 ? '#f2d34a' : '#f4f4f0'; g.fillRect(px, py, 230, 96)
      g.strokeStyle = '#1d1d1d'; g.lineWidth = 4; g.strokeRect(px + 4, py + 4, 222, 88)
      text(t, px + 115, py + 50, 210, '#1d1d1d', '800', 40)
    })
  }
  {
    const [x, y, w, h] = CELLS.parts
    g.fillStyle = '#23292b'; g.fillRect(x, y, w, h)
    g.strokeStyle = '#7a5a3a'; g.lineWidth = 18; g.strokeRect(x + 9, y + 9, w - 18, h - 18)
    text('TODAY', x + w / 2, y + 70, w - 80, '#f4f1e8', '700', 52, '"Comic Sans MS", system-ui, sans-serif')
    const rows = [['Doors', '800'], ['Bonnet', '1 200'], ['Lights (pair)', '450'], ['Mags', '2 000'], ['Cats', 'ask Doc'], ['Seats', '600']]
    rows.forEach(([a, b], i) => {
      g.font = '600 36px "Comic Sans MS", system-ui, sans-serif'
      g.textAlign = 'left'; g.fillStyle = '#f4f1e8'; g.fillText(a, x + 50, y + 150 + i * 56)
      g.textAlign = 'right'; g.fillStyle = '#ffd23f'; g.fillText(b, x + w - 50, y + 150 + i * 56)
    })
  }
  {
    const [x, y, w, h] = CELLS.nosmoke
    g.fillStyle = '#f4f1e8'; g.fillRect(x, y, w, h)
    g.fillStyle = '#c23b3b'; g.fillRect(x, y, w, 60)
    text('HOUSE RULES', x + w / 2, y + 32, w - 40, '#ffffff', '900', 40)
    text('NO SMOKING · NO PHONES', x + w / 2, y + 120, w - 40, '#1d1d1d', '800', 40)
    text('NO NAMES', x + w / 2, y + 190, w - 40, '#c23b3b', '900', 56)
  }
  {
    // A wall calendar: a red car on top, the month below with a few days crossed out.
    const [x, y, w, h] = CELLS.calendar
    g.fillStyle = '#f4f1e8'; g.fillRect(x, y, w, h)
    g.fillStyle = '#1f6fb2'; g.fillRect(x, y, w, 230)
    g.fillStyle = '#c23b3b'; g.fillRect(x + 130, y + 120, 250, 60); g.fillRect(x + 190, y + 80, 140, 50)
    g.fillStyle = '#111'; g.beginPath(); g.arc(x + 185, y + 182, 24, 0, 2 * PI); g.arc(x + 330, y + 182, 24, 0, 2 * PI); g.fill()
    text('PANEL & PAINT · BOOYSENS', x + w / 2, y + 40, w - 40, '#ffffff', '800', 30)
    text('DECEMBER', x + w / 2, y + 270, w - 40, '#1d1d1d', '800', 40)
    g.strokeStyle = '#999'; g.lineWidth = 2
    for (let r = 0; r < 5; r++) for (let k = 0; k < 7; k++) {
      const cx = x + 40 + k * 62, cy = y + 300 + r * 40
      g.strokeRect(cx, cy, 60, 38)
      const d = r * 7 + k + 1
      if (d <= 31) { g.fillStyle = '#333'; g.font = '500 18px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(String(d), cx + 4, cy + 18) }
      if (d < 18) { g.strokeStyle = '#c23b3b'; g.beginPath(); g.moveTo(cx + 6, cy + 6); g.lineTo(cx + 54, cy + 34); g.stroke(); g.strokeStyle = '#999' }
    }
  }
}
// The tavern: a match on the TV, an invented lager, the rules, the ledger's page and the prices.
function paintTavern(g, text) {
  {
    const [x, y, w, h] = CELLS.tv
    g.fillStyle = '#2f8a3a'; g.fillRect(x, y, w, h)
    g.fillStyle = '#35993f'
    for (let k = 0; k < 8; k += 2) g.fillRect(x + k * (w / 8), y, w / 8, h)
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3
    g.strokeRect(x + 20, y + 20, w - 40, h - 40)
    g.beginPath(); g.moveTo(x + w / 2, y + 20); g.lineTo(x + w / 2, y + h - 20); g.stroke()
    g.beginPath(); g.arc(x + w / 2, y + h / 2, 40, 0, 2 * PI); g.stroke()
    for (let k = 0; k < 14; k++) { g.fillStyle = k % 2 ? '#ffd23f' : '#1d1d1d'; g.beginPath(); g.arc(x + 60 + ((k * 151) % (w - 120)), y + 50 + ((k * 89) % (h - 100)), 7, 0, 2 * PI); g.fill() }
    g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x + 14, y + 14, 200, 40)
    text('ORL 1 – 0 ALX   63′', x + 114, y + 34, 190, '#ffffff', '700', 24)
  }
  {
    const [x, y, w, h] = CELLS.lager
    g.fillStyle = '#1a2a4a'; g.fillRect(x, y, w, h)
    text('SHAYA', x + w / 2, y + 56, w - 30, '#ffd23f', 'italic 900', 58)
    text('LAGER', x + w / 2, y + 104, w - 30, '#ffffff', '800', 34)
    g.fillStyle = '#8a4f12'
    g.fillRect(x + w / 2 - 30, y + 170, 60, 150); g.fillRect(x + w / 2 - 12, y + 132, 24, 44)
    g.fillStyle = '#f4f1e8'; g.fillRect(x + w / 2 - 30, y + 220, 60, 50)
    text('COLD AS JHB WINTER', x + w / 2, y + 356, w - 20, '#ffd23f', '700', 18)
  }
  {
    const [x, y, w, h] = CELLS.rules
    g.fillStyle = '#f4f1e8'; g.fillRect(x, y, w, h)
    text('NO CREDIT · NO FIGHTS · NO KSS', x + w / 2, y + h / 2, w - 30, '#5a1f24', '900', 42)
  }
  {
    // The ledger: two pages of initials and amounts, ruled, a few lines struck through.
    const [x, y, w, h] = CELLS.ledger
    g.fillStyle = '#e2d6b6'; g.fillRect(x, y, w, h)
    g.fillStyle = '#b9a77c'; g.fillRect(x + w / 2 - 3, y, 6, h)
    g.strokeStyle = '#a9c4d9'; g.lineWidth = 2
    for (let r = 0; r < 12; r++) { g.beginPath(); g.moveTo(x + 10, y + 40 + r * 28); g.lineTo(x + w - 10, y + 40 + r * 28); g.stroke() }
    const rows = ['T.M.  4 500', 'J.K.  12 000', 'S.D.  7 250', 'M.M.  3 000', 'B.Z.  9 800', 'K.V.  1 200', 'L.N.  6 400', 'P.Q.  15 000', 'R.S.  2 750', 'X.  —', 'D.  5 500']
    g.fillStyle = '#10162a'; g.font = 'italic 700 23px Georgia, serif'; g.textAlign = 'left'
    rows.forEach((t, i) => {
      const side = i % 2, px = x + 20 + side * (w / 2), py = y + 34 + Math.floor(i / 2) * 56 + side * 28
      g.fillText(t, px, py)
      if (i === 3 || i === 9) { g.strokeStyle = '#8a1f24'; g.lineWidth = 2; g.beginPath(); g.moveTo(px - 4, py - 6); g.lineTo(px + 170, py - 6); g.stroke() }
    })
  }
  {
    const [x, y, w, h] = CELLS.tavern
    g.fillStyle = '#1d1d1d'; g.fillRect(x, y, w, h)
    text('QUART R35 · PAP & VLEIS R45 · KOTA R30', x + w / 2, y + h / 2, w - 30, '#ffd23f', '700', 34)
  }
}

// ---- loading ------------------------------------------------------------------------------------
let packed = null
export function loadSets(base = new URL('./assets/', import.meta.url)) {
  return (packed ??= Promise.all([fetch(new URL('scene-props.json', base)).then((r) => r.json()), fetch(new URL('scene-props.bin', base)).then((r) => r.arrayBuffer())]).then(([meta, bin]) => readUnits(meta, bin)).catch((e) => {
    packed = null
    throw e
  }))
}
let people = null
// The close-up people (people4), on a low setting or without them the lighter cast pack, else people3.
function loadPeople(low) {
  const one = (name) => Promise.all([streetPack(name), fetch(new URL(`./assets/${name}.json`, import.meta.url)).then((r) => r.json())]).then(([pack, meta]) => ({ pack, meta }))
  return (people ??= (low ? one('people3c') : one('people4').catch(() => one('people3c'))).catch(() => one('people3')).catch(() => (people = null)))
}

// ---- lights -------------------------------------------------------------------------------------
function light(scene, kind, low) {
  const add = (l) => { scene.add(l); return l }
  const shadow = (l, size = 1024) => {
    if (low) return l
    l.castShadow = true
    l.shadow.mapSize.set(size, size)
    l.shadow.bias = -0.0004
    l.shadow.normalBias = 0.02
    return l
  }
  if (kind === 'court') {
    scene.background = new THREE.Color('#1b1712')
    add(new THREE.HemisphereLight('#fff4e0', '#4a3a2a', 0.9))
    // Daylight through the blinds on the left, and the ceiling tubes overhead.
    const sun = shadow(add(new THREE.DirectionalLight('#ffe9c8', 1.6)), 2048)
    sun.position.set(-14, 9, 2)
    sun.target.position.set(0, 0, 0)
    scene.add(sun.target)
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 })
    for (const z of [-6, -2, 2, 6]) {
      const p = add(new THREE.PointLight('#fff8ec', 6, 9, 1.6))
      p.position.set(0, 4.7, z)
    }
    // A soft lamp over the dock and the well, so faces there are not lost.
    const well = add(new THREE.PointLight('#ffe8cc', 5, 8, 1.4))
    well.position.set(-2.6, 3.0, -0.2)
    const key = shadow(add(new THREE.SpotLight('#fff0d8', 40, 16, 0.5, 0.6, 1.4)))
    key.position.set(0, 4.8, -4)
    key.target.position.set(0, 1.5, -8)
    scene.add(key.target)
  } else if (kind === 'cell') {
    scene.background = new THREE.Color('#0c0e10')
    add(new THREE.HemisphereLight('#cfe0e6', '#1c2024', 0.35))
    const tube = shadow(add(new THREE.SpotLight('#e8f4ff', 30, 8, 1.1, 0.7, 1.3)))
    tube.position.set(0, 2.75, -0.2)
    tube.target.position.set(0, 0, -0.2)
    scene.add(tube.target)
    // The light the white table throws back up into faces.
    const bounce = add(new THREE.PointLight('#dfe8ee', 1.6, 3.2, 1.5))
    bounce.position.set(0, 0.95, -0.2)
  } else if (kind === 'sweetshop') {
    scene.background = new THREE.Color('#0a1020')
    scene.fog = new THREE.Fog('#0a1020', 14, 40)
    add(new THREE.HemisphereLight('#4a5f8a', '#14110e', 0.35))
    for (const z of [-1, -3]) {
      const p = add(new THREE.PointLight('#fff1d8', 7, 8, 1.5))
      p.position.set(0, 2.8, z)
    }
    const fridge = add(new THREE.PointLight('#cfe8ff', 2.5, 4, 1.6))
    fridge.position.set(2.6, 1.2, -1.8)
    const street = shadow(add(new THREE.SpotLight('#ffb766', 60, 22, 0.9, 0.5, 1.2)))
    street.position.set(-4.9, 5.4, 5.6)
    street.target.position.set(-1, 0, 3)
    scene.add(street.target)
    const sign = add(new THREE.SpotLight('#fff1d0', 6, 7, 1.1, 0.9, 1.2))
    sign.position.set(0, 4.2, 2.6)
    sign.target.position.set(0, 3.2, 2)
    scene.add(sign.target)
  } else if (kind === 'office') {
    scene.background = new THREE.Color('#11151a')
    add(new THREE.HemisphereLight('#eef4ff', '#3a3f46', 0.7))
    // Morning through the blinds behind the desk, the tubes overhead, a fill on the visitor's chair.
    const sun = shadow(add(new THREE.DirectionalLight('#fff1d8', 1.8)), 1024)
    sun.position.set(2.5, 5, -9)
    sun.target.position.set(0, 0.5, 0)
    scene.add(sun.target)
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 })
    for (const x of [-0.8, 1.4]) {
      const p = add(new THREE.PointLight('#f4f8ff', 5, 7, 1.5))
      p.position.set(x, 2.8, -0.4)
    }
    const fill = add(new THREE.PointLight('#ffe8cc', 2, 4, 1.5))
    fill.position.set(0.4, 1.8, 0.8)
  } else if (kind === 'chopshop') {
    scene.background = new THREE.Color('#070a10')
    scene.fog = new THREE.Fog('#070a10', 12, 30)
    add(new THREE.HemisphereLight('#c8d2dc', '#1c1a18', 0.4))
    for (const [x, z] of [[-1.5, 1.2], [-1.5, -2.0], [2.6, -0.4]]) {
      const p = add(new THREE.PointLight('#eef6ff', 9, 9, 1.5))
      p.position.set(x, 3.1, z)
    }
    // The inspection lamp in the engine bay, warm and hard.
    const work = shadow(add(new THREE.SpotLight('#ffd9a0', 24, 7, 0.9, 0.6, 1.4)))
    work.position.set(-1.1, 1.6, -2.3)
    work.target.position.set(-1.5, 0.9, -0.6)
    scene.add(work.target)
    const street = shadow(add(new THREE.SpotLight('#ffb766', 50, 20, 0.8, 0.5, 1.2)))
    street.position.set(5.4, 5.9, 9.0)
    street.target.position.set(1, 0, 4)
    scene.add(street.target)
  } else if (kind === 'tavern') {
    scene.background = new THREE.Color('#0b0807')
    add(new THREE.HemisphereLight('#ffd9b0', '#1a0e0a', 0.3))
    // One bulb under its shade, the TV's glow, the bar's light through the curtain, the fridge.
    const bulb = shadow(add(new THREE.SpotLight('#ffd7a0', 14, 6, 1.0, 0.6, 1.4)))
    bulb.position.set(0, 1.6, -0.3)
    bulb.target.position.set(0, 0, -0.3)
    scene.add(bulb.target)
    const glow = add(new THREE.PointLight('#ffe2bc', 2.2, 4, 1.5))
    glow.position.set(0, 1.9, -0.3)
    const tv = add(new THREE.PointLight('#8fc8ff', 1.6, 3.5, 1.5))
    tv.position.set(0.9, 2.0, -2.0)
    const bar = add(new THREE.PointLight('#ffb46a', 2.4, 4, 1.5))
    bar.position.set(-1.5, 1.2, -2.0)
    const fridge = add(new THREE.PointLight('#cfe8ff', 1.4, 3, 1.6))
    fridge.position.set(2.1, 1.0, -1.6)
  }
}

// ---- building a set -----------------------------------------------------------------------------
const LAMP_GLOW = { court: [3.2, 1, 1], cell: [2.6, 1, 1], sweetshop: [2.4, 1.6, 2.2], office: [2.6, 1, 1.5], chopshop: [2.8, 1, 2.2], tavern: [2.4, 1.4, 2.0] }
function setMeshes(pack, set, texture, low) {
  const p = pack.props[SETS[set].prop]
  const group = new THREE.Group(), owned = []
  if (!p) return { group, owned }
  const shell = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.04 })
  shell.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float coat;\nvarying float vCoat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoat = coat;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCoat;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vCoat > 1.5 ? 0.08 : vCoat > 0.5 ? 0.35 : roughnessFactor;')
  }
  shell.customProgramCacheKey = () => 'kassie-set-shell'
  owned.push(shell)
  const add = (g, m, shadows) => {
    if (!g) return null
    const mesh = new THREE.Mesh(g, m)
    mesh.castShadow = mesh.receiveShadow = shadows && !low
    group.add(mesh)
    return mesh
  }
  add(p.shell, shell, true)
  if (p.decal) {
    const m = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.6, emissiveMap: set === 'sweetshop' ? texture : null, emissive: set === 'sweetshop' ? 0xffffff : 0x000000, emissiveIntensity: set === 'sweetshop' ? 0.35 : 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    owned.push(m)
    add(p.decal, m, false).receiveShadow = !low
  }
  if (p.lamp) {
    const glow = LAMP_GLOW[set] ?? [2, 2, 2]
    const m = new THREE.MeshBasicMaterial({ vertexColors: true })
    m.onBeforeCompile = (s) => {
      s.uniforms.uGlow = { value: glow }
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLamp;\nvarying float vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = aLamp;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow[3];\nvarying float vLamp;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLamp < 0.5 ? uGlow[0] : vLamp < 1.5 ? uGlow[1] : uGlow[2];')
    }
    m.customProgramCacheKey = () => 'kassie-set-lamp'
    m.toneMapped = true
    owned.push(m)
    add(p.lamp, m, false)
  }
  if (set === 'sweetshop') {
    // The road beyond the kerb.
    const road = new THREE.Mesh(new THREE.PlaneGeometry(40, 18).rotateX(-PI / 2).translate(0, -0.15, 15.2), new THREE.MeshStandardMaterial({ color: '#1f2023', roughness: 0.92 }))
    road.receiveShadow = !low
    owned.push(road.geometry, road.material)
    group.add(road)
  }
  return { group, owned }
}

// The cast as people3 figures, posed by walkers.js's shader: one instanced draw per kind of figure.
// Hair colour and make-up, as peoplelook.js reads them.
const hairOf = (figure) => (figure === 'elder' || figure === 'gogo' ? 6 : ['woman', 'lady', 'braids', 'baddie', 'curvy', 'thick', 'hoodgirl'].includes(figure) ? 0.45 : 1)
function castMeshes(people, folk, low) {
  const group = new THREE.Group(), owned = [], rows = []
  if (!people) return { group, owned, rows, pose() {} }
  const time = { value: 0 }
  const material = dressPeople(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), time, walkerVertex)
  material.color.setScalar(1.6) // the sets are lit low: lift faces out of the dark
  // Shadows from the posed figure, not the rest pose (only spot and sun lights cast them here).
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  depth.onBeforeCompile = (s) => { s.uniforms.uTime = time; s.vertexShader = walkerDepthVertex(s.vertexShader) }
  owned.push(material, depth)
  const byFigure = new Map()
  for (const f of folk) {
    const look = lookOf(f.who)
    const name = people.pack.some((g) => g.name === look.figure) ? look.figure : 'man'
    if (!byFigure.has(name)) byFigure.set(name, [])
    byFigure.get(name).push({ ...f, look })
  }
  const colour = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  for (const [name, list] of byFigure) {
    const base = people.pack.find((g) => g.name === name), told = people.meta.figures.find((x) => x.name === name) ?? {}
    const g = base.clone()
    const n = list.length
    for (const k of ['aGait', 'aPose']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage))
    for (const k of ['aTop', 'aLegs']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('aSkin', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4))
    const mesh = new THREE.InstancedMesh(g, material, n)
    mesh.castShadow = !low
    mesh.customDepthMaterial = depth
    mesh.frustumCulled = false
    owned.push(g)
    list.forEach((f, i) => {
      const [x, y, z, face] = f.at, s = told.scale ?? 1
      q.setFromAxisAngle(up, face)
      m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s))
      mesh.setMatrixAt(i, m)
      g.attributes.aTop.setXYZ(i, ...colour.set(f.look.top).toArray())
      g.attributes.aLegs.setXYZ(i, ...colour.set(f.look.legs).toArray())
      g.attributes.aSkin.setXYZW(i, ...colour.set(f.look.skin).toArray(), hairOf(name))
      rows.push({ who: f.who, mark: f.mark, at: f.at, extra: f.at[4] ?? {}, mesh, i, armX: told.armX ?? 0.19, seed: (hash(f.who + f.mark) % 1000) / 1000 })
    })
    group.add(mesh)
  }
  const POSES = { still: 0, phone: 1, talk: 2, fold: 3 }
  // Each frame: who is speaking talks, the others turn their heads to them.
  function pose(t, speaker, how) {
    time.value = t
    const talker = rows.find((r) => r.who === speaker)
    for (const r of rows) {
      const gq = r.mesh.geometry.attributes, base = r.extra.pose ?? 'still'
      const act = r === talker ? POSES[how ?? 'talk'] ?? 2 : POSES[base] ?? 0
      let head = 0
      if (talker && talker !== r) {
        const want = toward(r.at, talker.at) - r.at[3]
        head = max(-0.9, min(0.9, Math.atan2(sin(want), cos(want))))
      }
      // Never a gait of exactly 0: the leg solver's forward reach is then ±0, and a renderer whose
      // atan(+0, y) gives π (seen in headless Chromium) throws that leg straight up behind the body.
      gq.aGait.setXYZW(r.i, (r.seed + t * 0.05) % 1, 0.002, 0, r.seed)
      gq.aPose.setXYZW(r.i, act + min(0.45, r.armX), head, 0, r.extra.crouch ?? 0)
      gq.aGait.needsUpdate = gq.aPose.needsUpdate = true
    }
  }
  return { group, owned, rows, pose }
}

// ---- the overlay --------------------------------------------------------------------------------
const CSS = `
:host { all: initial; }
.box { position: fixed; inset: 0; z-index: 60; pointer-events: auto; cursor: pointer; font-family: system-ui, sans-serif; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.bar { position: absolute; left: 0; right: 0; height: 11vh; background: #000; transition: height 0.6s ease; }
.top { top: 0; } .bottom { bottom: 0; }
.fade { position: absolute; inset: 0; background: #000; opacity: 1; transition: opacity 0.7s ease; pointer-events: none; }
.sub { position: absolute; left: 50%; bottom: 3.2vh; transform: translateX(-50%); width: min(880px, 86vw); text-align: center; color: #f6f1e6; }
.who { display: inline-block; font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 2px 10px; border-radius: 3px; margin-bottom: 6px; color: #111; }
.line { font-size: clamp(16px, 2.2vw, 23px); line-height: 1.35; text-shadow: 0 2px 6px rgba(0,0,0,0.9); }
.line.say { font-style: italic; color: #d9d2c2; }
.card { position: absolute; left: 6vw; top: 16vh; color: #fff; text-shadow: 0 2px 10px rgba(0,0,0,0.8); opacity: 0; transition: opacity 0.8s ease; }
.card b { display: block; font: 700 clamp(22px, 3.4vw, 40px) Georgia, serif; }
.card span { font-size: 15px; letter-spacing: 0.12em; text-transform: uppercase; color: #e7d9b6; }
.skip { position: absolute; right: 2vw; top: 3.4vh; color: rgba(255,255,255,0.6); font-size: 12px; letter-spacing: 0.06em; }
`
// Nameplate colours when the host passes none (saga.js cast has the same ones).
const NAMEPLATE = { Sbu: '#ffba26', 'Captain Thandi Mokoena': '#5fb4ff', 'Lieutenant Thandi Mokoena': '#5fb4ff', 'Magistrate Mthembu': '#e9d08a', 'Prosecutor Mahlangu': '#c9c4b8', 'Mr Seabi': '#d9a066', 'Court clerk': '#f0a56b', 'Court orderly': '#9db7d0', 'Mama Sugar': '#ff7fb0', Lucky: '#7fd36b', Doc: '#9ab7d9', Tiny: '#b8bcc0', 'The Bookkeeper': '#d9c49a', 'Colonel Dlamini': '#9bb069' }
const NAMES = { 'Mr Seabi': 'Mr Seabi (Legal Aid)' }

export function playCutscene({ set = 'court', lines = [], cast = {}, title = null, renderer = null, scene: host = null, anchor = null, low = false, root = typeof document !== 'undefined' ? document.body : null, names = {}, colours = {}, onLine = null, draw = null } = {}) {
  const S = SETS[set]
  if (!S) throw Error('cutscene: no set ' + set)
  const steps = plan(set, lines, cast)
  const folk = stage(set, lines, cast)
  // The overlay.
  const shell = document.createElement('div')
  const shadow = shell.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS
  const box = document.createElement('div')
  box.className = 'box'
  box.setAttribute('role', 'dialog')
  box.setAttribute('aria-label', 'Cut scene')
  const own = !renderer
  const gl = renderer ?? new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' })
  if (own) {
    gl.setPixelRatio(min(devicePixelRatio, low ? 1 : 1.5))
    gl.outputColorSpace = THREE.SRGBColorSpace
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = 1.05
    gl.shadowMap.enabled = !low
    gl.shadowMap.type = THREE.PCFSoftShadowMap
    box.append(gl.domElement)
  }
  const el = (cls, tag = 'div') => { const e = document.createElement(tag); e.className = cls; return e }
  const top = el('bar top'), bottom = el('bar bottom'), fade = el('fade'), sub = el('sub'), card = el('card'), skip = el('skip')
  skip.textContent = 'Space: next  ·  Esc: skip'
  const who = el('who', 'span'), say = el('line')
  sub.append(who, document.createElement('br'), say)
  sub.setAttribute('aria-live', 'polite')
  if (title) {
    const b = document.createElement('b'), s = document.createElement('span')
    b.textContent = title.title ?? ''
    s.textContent = title.sub ?? ''
    card.append(b, s)
  }
  box.append(top, bottom, card, sub, skip, fade)
  shadow.append(style, box)
  root.append(shell)

  // The world: a set of its own, or the game's scene round the car.
  const world = set === 'world' ? host : new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 400)
  const owned = []
  const group = new THREE.Group()
  world.add(group)
  // In 'world', marks and shots are in the car's frame.
  const frame = (p) => {
    if (set !== 'world' || !anchor) return p
    const h = anchor.h ?? 0, rx = cos(h), rz = sin(h), fx = sin(h), fz = -cos(h)
    return [anchor.x + p[0] * rx + p[2] * fx, (anchor.y ?? 0) + p[1], anchor.z + p[0] * rz + p[2] * fz, p[3] !== undefined ? p[3] + PI - h : undefined, p[4]]
  }
  let cast3d = { pose() {}, rows: [] }
  let texture = null
  const ready = (async () => {
    const [pack, folks] = await Promise.all([S.prop ? loadSets().catch(() => null) : null, loadPeople(low)])
    if (gone) return
    if (S.prop && pack) {
      texture = atlas()
      owned.push(texture)
      const built = setMeshes(pack, set, texture, low)
      group.add(built.group)
      owned.push(...built.owned)
      light(world, S.light, low)
    }
    const placed = folk.map((f) => ({ ...f, at: frame(f.at) }))
    cast3d = castMeshes(folks, placed, low)
    group.add(cast3d.group)
    owned.push(...cast3d.owned)
  })()

  let k = -1, t0 = 0, now = 0, gone = false, raf = 0, last = performance.now(), cardShown = false
  let finish
  const done = new Promise((r) => (finish = r))
  // The line on screen: after the last, the last holds through the fade out.
  const current = () => steps[min(k, steps.length - 1)]
  const shot = () => S.shots[current()?.shot ?? S.wide]
  function show() {
    const s = steps[k]
    if (!s) return
    const name = s.speaker ? names[s.speaker] ?? NAMES[s.speaker] ?? s.speaker : ''
    who.textContent = name
    who.style.display = name ? 'inline-block' : 'none'
    who.style.background = colours[s.speaker] ?? NAMEPLATE[s.speaker] ?? '#e7e1d2'
    say.textContent = s.text
    say.className = 'line' + (s.speaker ? '' : ' say')
    // The host plays the line's voice (opts.id, saga.js sceneOf) and may ask for the clip's length.
    try {
      const hold = onLine?.(s)
      if (Number.isFinite(hold)) s.seconds = max(s.seconds, hold + 0.3)
    } catch {}
    const f = shot().filter ?? ''
    gl.domElement.style.filter = f
    t0 = now
  }
  function next() {
    if (gone) return
    k++
    if (k >= steps.length) return end(false)
    show()
  }
  function end(skipped) {
    if (gone) return
    gone = true
    try { onLine?.(null) } catch {}
    fade.style.opacity = '1'
    setTimeout(() => {
      cancelAnimationFrame(raf)
      removeEventListener('keydown', key, true)
      world.remove(group)
      if (set !== 'world') world.traverse((o) => { if (o.isLight && o.shadow?.map) o.shadow.map.dispose() })
      for (const o of owned) o.dispose?.()
      gl.domElement.style.filter = ''
      if (own) gl.dispose()
      shell.remove()
      finish({ skipped })
    }, 700)
  }
  const V = new THREE.Vector3(), L = new THREE.Vector3()
  function loop(ms) {
    raf = requestAnimationFrame(loop)
    const dt = min(0.1, (ms - last) / 1000)
    last = ms
    now += dt
    if (k < 0 || !steps.length) return
    const s = current(), sh = shot(), u = min(1, (now - t0) / max(1, s.seconds))
    const ease = u * u * (3 - 2 * u)
    const from = frame(sh.from), to = sh.to ? frame(sh.to) : null, look = frame(sh.look)
    V.set(...from.slice(0, 3))
    L.set(...look.slice(0, 3))
    if (to) V.lerp(new THREE.Vector3(...to.slice(0, 3)), ease)
    else V.lerp(L, 0.04 * ease) // a slow push in
    camera.position.copy(V)
    camera.lookAt(L)
    camera.fov = sh.fov
    const w = own ? innerWidth : gl.domElement.clientWidth, h = own ? innerHeight : gl.domElement.clientHeight
    camera.aspect = w / max(1, h)
    camera.updateProjectionMatrix()
    if (own) gl.setSize(w, h, false)
    cast3d.pose(now, s.speaker, s.pose)
    // The host draws its own street, through the passes it always uses.
    if (draw) draw(camera)
    else { gl.setRenderTarget(null); gl.render(world, camera) }
    if (!gone && now - t0 > s.seconds + 0.4) next()
    if (title && !cardShown && k === 0) { cardShown = true; card.style.opacity = '1'; setTimeout(() => (card.style.opacity = '0'), 2800) }
  }
  function key(e) {
    if (!['Space', 'Enter', 'Escape', 'NumpadEnter'].includes(e.code)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.code === 'Escape') end(true)
    else next()
  }
  box.addEventListener('click', () => next())
  addEventListener('keydown', key, true)
  ready.finally(() => {
    if (gone) return
    next()
    requestAnimationFrame(() => (fade.style.opacity = '0'))
    raf = requestAnimationFrame(loop)
  })
  return {
    done,
    ready,
    next,
    skip: () => end(true),
    get line() { return steps[k] ?? null },
    camera,
  }
}
