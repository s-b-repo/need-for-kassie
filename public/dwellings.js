// Gauteng's homes, from shacks to suburban houses, drawn as built things instead of
// extruded boxes: informal shacks of mixed corrugated sheets with tyres and stones on their roofs,
// backyard rooms, brick outbuildings and garages, and township houses (the 40 m2 subsidised house,
// the four-room matchbox house, one with a room built on, later ones with tiles or a porch), and the
// houses of the suburbs: face-brick ranch houses, hipped tile roofs, the iron-roofed verandas of the
// old mining suburbs, townhouses, Tuscan and flat-roofed estate houses, thatch and Cape Dutch
// revival. The kind depends on the size of the outline and on where it stands: iron roofs round the
// old town centres, whole blocks of townhouses or estate houses elsewhere (pickHouse). Which house
// really stands there is not known: these are types, not portraits. Models: tools/dwelling_assets.py
// (public/assets/dwelling-props). Which outline is which comes from the look classifier
// (public/looks.js, public/map/looks.pack): every outline it calls shack, backyard, outbuilding or
// township, small enough to be one (drawn() says), is drawn here; city.js leaves out its walls and
// roof but keeps the outline as a building for collision, collapse and sight lines.
//
//   const homes = createDwellings({ scene, low, stamp })
//   homes.add(tile, city, looks)   after City.add. The look of each building is its b.type (city.js
//                                  reads looks.pack onto the tile), or looks.looks[i] when a looks.js
//                                  decode() result is given. Heights: b.h, through looks.js height()
//                                  (city.js has already done so: it is idempotent)
//   homes.remove(tile)
//   homes.update({ x, z, night })  every frame
//   homes.fell(tile, index)        the building at that record position collapses: it sinks out of
//                                  sight with the city's own (world.js bringDown)
//   drawn(look, building)          whether this module draws that building (so city.js skips it)
//   homes.counts, homes.circle, homes.entries(tile), homes.ready, homes.dispose()
//
// Two levels of detail. Within NEAR metres (fewer when that would overflow a model's copies) each
// home is its Blender model, stretched to its outline's oriented box. Everywhere else in the loaded
// tiles it is one 14-triangle shape per home, built in the vertex shader from its size and roof
// (lean-to or gable), one draw per tile. The far shape hides the homes inside the near circle on the
// GPU (uNear), so moving the car rewrites only the near copies.
//
// Face kinds (dwelling_assets.py): 1 corrugated sheet in its own colour, 2 masonry in the copy's wall
// colour (block, brick, plaster or, far off, sheets), 3 roof sheet in the copy's roof colour, 4 glass
// (lit in some homes after dark), 6 doors and trim in the copy's trim colour. The ribs, rust, mortar
// courses and dirt are the shader's.
//
// Space: x east, y up, z south. A model's length is its x, its front (door side) +z.
import * as THREE from './three.module.min.js'
import { streetPack } from './streetPack.js'
import { power, POWER_VERTEX } from './powermap.js'
import { LOOKS, height as lookHeight } from './looks.js'

const HIP = 2 // added to a hipped roof's inset (the ridge's distance from each end, a share of the length)
const { floor, min, max, abs, hypot, sqrt, sin, cos, atan2, PI } = Math

export const LOOK = { shack: LOOKS.indexOf('shack'), backyard: LOOKS.indexOf('backyard'), outbuilding: LOOKS.indexOf('outbuilding'), township: LOOKS.indexOf('township'), house: LOOKS.indexOf('house') }
const MINE = new Set(Object.values(LOOK))
// Each model's size as drawn in Blender ([length, depth] in metres), its wall height (to the eaves
// at the front; the pack's heights are walls), and its roof for the far shape: front and back eave
// and ridge heights as fractions of the wall, the ridge's place across the depth (+0.5 the front).
export const MODELS = {
  shack1: { size: [4.4, 3.4], wall: 2.35, roof: [1, 1.95 / 2.35, 1, 0.5] },
  shack2: { size: [6.4, 4.2], wall: 2.35, roof: [1, 1.95 / 2.35, 1, 0.5] },
  shack3: { size: [9.6, 5.4], wall: 2.35, roof: [1, 1.95 / 2.35, 1, 0.5] },
  room: { size: [4.4, 3.4], wall: 2.4, roof: [1, 2.1 / 2.4, 1, 0.5] },
  outbuild: { size: [6.2, 4.2], wall: 2.5, roof: [1, 2.15 / 2.5, 1, 0.5] },
  garage: { size: [6.4, 4.2], wall: 2.6, roof: [1, 2.3 / 2.6, 1, 0.5] },
  town1: { size: [6.8, 6.0], wall: 2.5, roof: [1, 1, 1 + (Math.tan((8 * PI) / 180) * 3.0) / 2.5, 0] },
  town2: { size: [9.4, 7.0], wall: 2.55, roof: [1, 1, 1 + (Math.tan((8 * PI) / 180) * 3.5) / 2.55, 0] },
  town3: { size: [12.8, 7.6], wall: 2.55, roof: [1, 1, 1 + (Math.tan((8 * PI) / 180) * 3.8) / 2.55, 0] },
  shack4: { size: [6.6, 5.0], wall: 2.3, roof: [0.9, 0.86, 1, 0.16] },
  shack5: { size: [6.0, 4.0], wall: 2.4, roof: [1, 2.05 / 2.4, 1, 0.5] },
  shack6: { size: [5.6, 4.4], wall: 2.35, roof: [4.6 / 2.35, 4.3 / 2.35, 4.6 / 2.35, 0.5] },
  shack7: { size: [7.4, 4.6], wall: 2.2, roof: [1, 1, 2.7 / 2.2, 0] },
  zozo: { size: [4.8, 3.2], wall: 2.1, roof: [1, 1, 2.5 / 2.1, 0] },
  rooms: { size: [10.2, 3.8], wall: 2.5, roof: [1, 2.2 / 2.5, 1, 0.5] },
  town4: { size: [7.0, 6.2], wall: 2.5, roof: [1, 1, 1 + (Math.tan((17 * PI) / 180) * 3.1) / 2.5, 0] },
  town5: { size: [10.6, 8.2], wall: 2.6, roof: [1, 1, 1 + (Math.tan((21 * PI) / 180) * 4.5) / 2.6, HIP + 0.39] },
  ranch: { size: [17.0, 10.0], wall: 2.7, roof: [1, 1, 1 + (Math.tan((22 * PI) / 180) * 4.6) / 2.7, 0] },
  hip: { size: [16.0, 11.0], wall: 2.75, roof: [1, 1, 1 + (Math.tan((25 * PI) / 180) * 5.2) / 2.75, HIP + 0.31] },
  iron: { size: [12.5, 11.0], wall: 3.1, roof: [1, 1, 1 + (Math.tan((32 * PI) / 180) * 4.8) / 3.1, HIP + 0.36] },
  thatch: { size: [14.5, 9.5], wall: 2.4, roof: [0.95, 0.95, 1 + (Math.tan((43 * PI) / 180) * 4.6) / 2.4, 0] },
  dutch: { size: [16.0, 9.0], wall: 2.9, roof: [1, 1, 1 + (Math.tan((36 * PI) / 180) * 4.4) / 2.9, 0] },
  simplex: { size: [10.5, 8.0], wall: 2.6, roof: [1, 1, 1 + (Math.tan((20 * PI) / 180) * 3.7) / 2.6, 0] },
  duplex: { size: [10.0, 8.6], wall: 5.3, roof: [1, 1, 1 + (Math.tan((22 * PI) / 180) * 4.0) / 5.3, 0] },
  tuscan: { size: [17.5, 12.5], wall: 5.8, roof: [1, 1, 1 + (Math.tan((20 * PI) / 180) * 5.4) / 5.8, HIP + 0.35] },
  modern: { size: [17.0, 11.5], wall: 6.0, roof: [1, 1, 1, 0] },
}
export const NAMES = Object.keys(MODELS)
export const NEAR = 140 // metres: the detailed models within this of the car
export const CAP = 420 // copies of each model at most
export const BIGGEST = [16, 11] // longer or deeper than this, an outline is not one small home
export const HOUSE = { most: [27, 19], least: [7, 5], fill: 0.85 } // a suburban outline a model fits: size, and share of its box
// The old town centres (x, z, metres round them), where iron roofs and verandas are common.
export const OLD_TOWN = [
  [4698,22159,5200], // Johannesburg
  [19565,-28125,4200], // Pretoria
  [16789,24052,1800], // Germiston
  [31987,20868,1500], // Benoni
  [-23208,11100,1500], // Krugersdorp
  [25783,23735,1300], // Boksburg
  [44157,27994,1500], // Springs
]

// Colours (linear). Walls: [r, g, b, finish] with finish 0 plaster, 1 block, 2 face brick, 3 sheets.
// South African houses: cream and ochre plaster and face brick, grey block, rusted brick, and for the
// corrugated roofs rusty, then galvanised, tin and painted ones.
const PLASTER = [[0.8, 0.75, 0.66], [0.78, 0.7, 0.52], [0.62, 0.66, 0.7], [0.8, 0.58, 0.45], [0.6, 0.7, 0.55], [0.8, 0.8, 0.78], [0.68, 0.55, 0.6], [0.82, 0.74, 0.62]]
const BLOCK = [0.42, 0.42, 0.4], BRICK = [0.45, 0.2, 0.12], SHEETWALL = [0.4, 0.37, 0.34]
const ROOFS = [[0.3, 0.16, 0.09], [0.4, 0.1, 0.07], [0.38, 0.4, 0.4], [0.45, 0.47, 0.48], [0.2, 0.34, 0.2], [0.32, 0.32, 0.31], [0.16, 0.16, 0.17], [0.15, 0.22, 0.36]]
// Suburban: concrete and clay tiles, thatch, painted iron; the walls and the woodwork.
const TILES = [[0.3, 0.12, 0.07], [0.36, 0.16, 0.09], [0.2, 0.1, 0.07], [0.13, 0.13, 0.135], [0.2, 0.2, 0.2], [0.28, 0.21, 0.15], [0.4, 0.2, 0.12]]
const IRON = [[0.3, 0.07, 0.05], [0.1, 0.2, 0.13], [0.42, 0.44, 0.45], [0.3, 0.32, 0.33], [0.13, 0.14, 0.15], [0.32, 0.17, 0.11]]
const FACE = [[0.36, 0.15, 0.09], [0.29, 0.12, 0.075], [0.42, 0.23, 0.13], [0.25, 0.13, 0.09], [0.46, 0.3, 0.19]]
const SUBURB = [[0.8, 0.76, 0.66], [0.72, 0.66, 0.54], [0.8, 0.79, 0.76], [0.62, 0.58, 0.5], [0.7, 0.6, 0.45], [0.55, 0.54, 0.51]]
const OCHRE = [[0.68, 0.5, 0.3], [0.62, 0.43, 0.27], [0.74, 0.6, 0.4], [0.66, 0.55, 0.42]]
const CRISP = [[0.82, 0.82, 0.8], [0.76, 0.75, 0.72], [0.5, 0.5, 0.49]]
const WOOD = [[0.3, 0.15, 0.07], [0.2, 0.1, 0.05], [0.75, 0.75, 0.73], [0.07, 0.07, 0.075], [0.06, 0.16, 0.1]]
const TILED = 2, THATCHED = 4, PLAINROOF = 6 // added to a roof's age: what it is covered with (0 sheet iron)
const TRIMS = [[0.08, 0.2, 0.5], [0.08, 0.34, 0.14], [0.55, 0.08, 0.05], [0.3, 0.17, 0.08], [0.78, 0.78, 0.76], [0.05, 0.05, 0.05], [0.7, 0.45, 0.05], [0.4, 0.06, 0.2], [0.25, 0.12, 0.05]]

function hash(...v) {
  let h = 2166136261
  for (const x of v) {
    h ^= Math.round(x * 10) | 0
    h = Math.imul(h, 16777619)
    h ^= h >>> 13
  }
  return ((h >>> 0) % 100000) / 100000
}

// The smallest-area rectangle round an outline, over its own edge directions: centre, length (the
// longer side) and depth, and the unit vector along the length.
export function box(pts) {
  const n = pts.length / 2
  let best = null
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = pts[2 * j] - pts[2 * i], ez = pts[2 * j + 1] - pts[2 * i + 1], l = hypot(ex, ez)
    if (l < 0.2) continue
    const ux = ex / l, uz = ez / l
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
    for (let k = 0; k < n; k++) {
      const a = pts[2 * k] * ux + pts[2 * k + 1] * uz, b = -pts[2 * k] * uz + pts[2 * k + 1] * ux
      if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b
    }
    const area = (a1 - a0) * (b1 - b0)
    if (!best || area < best.area) best = { area, a0, a1, b0, b1, ux, uz }
  }
  if (!best) return null
  const { a0, a1, b0, b1, ux, uz } = best, am = (a0 + a1) / 2, bm = (b0 + b1) / 2
  const x = am * ux - bm * uz, z = am * uz + bm * ux
  return a1 - a0 >= b1 - b0 ? { x, z, L: a1 - a0, D: b1 - b0, ux, uz } : { x, z, L: b1 - b0, D: a1 - a0, ux: -uz, uz: ux }
}

// Whether a building with this look is drawn here: one of the small-home looks, on the ground, not
// carried over a street, and small enough to be one home.
export function drawn(look, b, bx = b?.pts ? box(b.pts) : null) {
  // A landmark or a shopfront built onto the mapped wall, or an outline that has had a piece cut off, stays.
  if (!MINE.has(look) || !b || b.over || b.replica || b.bazaar || b.trimmed || (b.base ?? 0) > 0.5 || !bx) return false
  if (look === LOOK.house) {
    if (bx.L > HOUSE.most[0] || bx.D > HOUSE.most[1] || bx.L < HOUSE.least[0] || bx.D < HOUSE.least[1] || b.holes?.length || b.h > 9) return false
    const p = b.pts
    let a = 0
    for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; a += p[i] * p[j + 1] - p[j] * p[i + 1] }
    return abs(a) / 2 >= HOUSE.fill * bx.L * bx.D
  }
  return bx.L <= BIGGEST[0] && bx.D <= BIGGEST[1] && bx.D >= 1.6
}

// The model for an outline: by look and length, a little at random where both would do.
export function pickModel(look, L, u) {
  if (look === LOOK.township) return L < 8.2 ? (u < 0.3 ? 'town4' : 'town1') : L < 11.2 ? (u < 0.22 ? 'town5' : 'town2') : u < 0.2 ? 'town5' : 'town3'
  if (look === LOOK.outbuilding) return L < 5 ? 'room' : u < 0.7 ? 'outbuild' : 'garage'
  if (look === LOOK.backyard) {
    if (L >= 7.5 && u < 0.6) return 'rooms'
    if (u < 0.45 && L < 7.5) return L < 5.4 ? 'room' : 'outbuild'
    if (u > 0.85 && L < 6.5) return 'zozo'
  }
  if (L < 5.4) return u < 0.2 ? 'zozo' : u > 0.94 ? 'shack6' : 'shack1'
  if (L < 8.2) return u < 0.2 ? 'shack4' : u < 0.28 ? 'shack5' : u > 0.93 ? 'shack6' : u > 0.7 ? 'shack7' : 'shack2'
  return u < 0.25 ? 'shack7' : u > 0.85 ? 'shack4' : 'shack3'
}

// The model for a suburban outline: its length and depth, its height, how it is placed (old: beside an old
// town centre; poor: in a township or settlement; block: 0..1, the same for everything within a few streets), and a number of its own.
export function pickHouse(L, D, h, { old = false, poor = false, block = 0.5, u = 0.5 } = {}) {
  const from = (list) => { let s = u * list.reduce((n, [, w]) => n + w, 0); for (const [name, w] of list) if ((s -= w) < 0) return name; return list[0][0] }
  // Among shacks and four-room houses the bigger home is an extended one, not an estate mansion.
  if (poor) return h >= 4.6 ? 'duplex' : L < 13 ? from([['town5', 5], ['simplex', 3], ['town3', 2]]) : from([['hip', 5], ['ranch', 4], ['town3', D < 11 ? 2 : 0]])
  if (h >= 4.6) return L < 13 ? (old ? from([['duplex', 1]]) : from([['duplex', 4], ['modern', 1]])) : from([['tuscan', 5], ['modern', 4]])
  if (old) return L < 9.5 ? from([['iron', 5], ['simplex', 2]]) : L < 19 ? from([['iron', 11], ['hip', 4], ['ranch', 3], ['dutch', 1]]) : from([['ranch', 4], ['hip', 5], ['dutch', 2]])
  // Townhouse complexes are all one kind; so are estates, nearly.
  if (L < 13 && block < 0.32) return block < 0.2 ? 'simplex' : 'duplex'
  if (L >= 12 && block > 0.82) return from([['tuscan', 5], ['modern', block > 0.92 ? 7 : 1], ['hip', 2]])
  if (L < 11) return from([['simplex', 6], ['iron', 2], ['hip', 2], ['duplex', 1]])
  return from([['ranch', 9], ['hip', 8], ['thatch', D < 13 ? 1.2 : 0], ['dutch', D < 12 ? 0.8 : 0], ['iron', L < 16 ? 1.2 : 0], ['modern', 0.9], ['tuscan', 0.9]])
}

const pick = (list, u) => list[floor(u * list.length) % list.length]
// The copy's wall [r, g, b, finish], roof [r, g, b, rust] and trim [r, g, b, seed] colours.
function paints(model, look, u, v, w, block = 0.5) {
  if (look === LOOK.house) {
    const complex = model === 'simplex' || model === 'duplex'
    // A complex is one colour throughout; everyone else paints their own.
    const c = complex ? (block * 37.7) % 1 : u, r = complex ? (block * 91.3) % 1 : w, age = 0.15 + 0.7 * v
    const wall = model === 'ranch' ? (v < 0.75 ? [...pick(FACE, c), 2] : [...pick(SUBURB, c), 0])
      : model === 'tuscan' ? [...pick(OCHRE, c), 0] : model === 'modern' || model === 'dutch' ? [...pick(CRISP, model === 'dutch' ? 0 : c), 0]
      : complex && r < 0.5 ? [...pick(FACE, c), 2] : model === 'hip' && v < 0.25 ? [...pick(FACE, c), 2] : [...pick(SUBURB, c), 0]
    const roof = model === 'thatch' || (model === 'dutch' && v < 0.35) ? [0.24, 0.19, 0.12, THATCHED + age]
      : model === 'modern' ? [0.38, 0.37, 0.35, PLAINROOF] : model === 'iron' ? [...pick(IRON, r), 0.2 + 0.5 * v] : [...pick(TILES, r), TILED + age]
    if (model === 'town3') return [wall, [...pick(ROOFS, w), age], [...pick(TRIMS, u), v]]
    return [wall, roof, [...(model === 'iron' ? pick([WOOD[2], WOOD[4], [0.3, 0.05, 0.04]], w) : pick(WOOD, complex ? r : w)), v]]
  }
  if (model === 'town4' || model === 'town5') {
    const wall = model === 'town5' && v < 0.3 ? [...pick(FACE, u * 5), 2] : [...pick(PLASTER, v), 0]
    return [wall, [...pick(TILES, w), TILED + 0.2 + 0.5 * v], [...pick(TRIMS, (v * 5.3) % 1), v]]
  }
  if (model === 'zozo') return [[...SHEETWALL, 3], [...ROOFS[3], 0.3 + 0.3 * v], [...pick(TRIMS, w), u]]
  if (model.startsWith('shack')) return [[...SHEETWALL, 3], [...pick(ROOFS.slice(0, 4), u), 0.35 + 0.6 * v], [...pick(TRIMS, w), u]]
  let wall
  if (model === 'outbuild' || model === 'garage' || model === 'rooms') wall = v < 0.55 ? [...BRICK, 2] : v < 0.8 ? [...BLOCK, 1] : [...pick(PLASTER, u), 0]
  else if (model === 'room') wall = v < 0.6 ? [...BLOCK, 1] : [...pick(PLASTER, u), 0]
  else wall = v < 0.28 ? [...BLOCK, 1] : v < 0.38 ? [...BRICK, 2] : [...pick(PLASTER, u), 0]
  const roof = look === LOOK.township ? pick(ROOFS, w) : pick(ROOFS.slice(0, 6), w)
  return [wall, [...roof, model === 'room' ? 0.5 : 0.3 + 0.5 * u], [...pick(TRIMS, (u * 7.31 + w) % 1), v]]
}

// One tile's homes: [{ i, model, x, y, z, angle, L, D, h, wall, roof, trim, key }] in record order.
export function planDwellings(tile, looks = null, city = null) {
  const out = []
  if (!tile?.buildings) return out
  // Which blocks of 260 m are township: small homes against suburban houses.
  const cell = (x, z) => floor(x / 260) + '_' + floor(z / 260), share = new Map()
  tile.buildings.forEach((b, i) => {
    const look = looks?.looks ? looks.looks[i] : b.type
    if (look !== LOOK.house && look !== LOOK.shack && look !== LOOK.backyard && look !== LOOK.township) return
    const k = cell(b.pts[0], b.pts[1]), n = share.get(k) ?? [0, 0]
    n[look === LOOK.house ? 1 : 0]++
    share.set(k, n)
  })
  const township = (x, z) => { const n = share.get(cell(x, z)); return !!n && n[0] > 1.5 * n[1] }
  const road = (e) => e.kind < 10 && !e.lift
  tile.buildings.forEach((b, i) => {
    const look = looks?.looks ? looks.looks[i] : b.type
    if (!MINE.has(look)) return
    const bx = box(b.pts)
    if (!drawn(look, b, bx)) return
    const u = hash(bx.x, bx.z, 1), v = hash(bx.x, bx.z, 2), w = hash(bx.x, bx.z, 3)
    const house = look === LOOK.house, block = hash(floor(bx.x / 260), floor(bx.z / 260), 7)
    const model = house ? pickHouse(bx.L, bx.D, b.h, { old: OLD_TOWN.some(([x, z, r]) => hypot(bx.x - x, bx.z - z) < r), poor: township(bx.x, bx.z), block, u }) : pickModel(look, bx.L, u)
    // The length along x; the front to the nearest street for a house, either side for the rest.
    let angle = atan2(-bx.uz, bx.ux)
    let flip = w < 0.5
    if ((house || look === LOOK.township) && city?.nearestRoad) {
      const r = city.nearestRoad(bx.x, bx.z, house ? 45 : 30, road)
      if (r) flip = (r.x - bx.x) * -bx.uz + (r.z - bx.z) * bx.ux < 0
    }
    if (flip) angle += PI
    // city.js has already given a typed building a believable height, which collision uses too.
    let h = min(6, max(1.8, b.type === look ? b.h : lookHeight(look, b.h ?? 3, { seed: v })))
    // The map says 3 m for most houses: a two-storey kind stands as high as its two storeys.
    if (house) h = MODELS[model].wall > 5 ? max(h, 5.1 + 0.7 * v) : min(h, 3.4)
    const [wall, roof, trim] = paints(model, look, u, v, w, block)
    out.push({ i, key: b.key, model, x: bx.x, y: b.g ?? 0, z: bx.z, angle, L: bx.L, D: bx.D, h, wall, roof, trim, down: !!b.down, sink: b.down ? 99 : 0, fell: 0 })
  })
  return out
}

// ---- the far shape --------------------------------------------------------------------------------
// Four walls, two roof slopes and the two gable ends, every corner given as (x share, z share, level
// 0 ground / 1 eave / 2 ridge, face). Faces: 0 front, 1 back, 2 left, 3 right, 4 front slope, 5 back
// slope, 6 left end, 7 right end.
function farBase() {
  const corner = [], paint = [], index = []
  const enc = (c, kind) => [round255(sqrt(c)), round255(sqrt(c)), round255(sqrt(c)), round255(kind / 7)]
  const quad = (vs, face, kind, tri = false) => {
    const o = corner.length / 4
    for (const [sx, sz, lev] of vs) {
      corner.push(sx, sz, lev, face)
      paint.push(...enc(lev === 0 ? 0.62 : 1, kind))
    }
    index.push(o, o + 1, o + 2)
    if (!tri) index.push(o, o + 2, o + 3)
  }
  quad([[-0.5, 0.5, 0], [0.5, 0.5, 0], [0.5, 0.5, 1], [-0.5, 0.5, 1]], 0, 2)
  quad([[0.5, -0.5, 0], [-0.5, -0.5, 0], [-0.5, -0.5, 1], [0.5, -0.5, 1]], 1, 2)
  quad([[-0.5, -0.5, 0], [-0.5, 0.5, 0], [-0.5, 0.5, 1], [-0.5, -0.5, 1]], 2, 2)
  quad([[0.5, 0.5, 0], [0.5, -0.5, 0], [0.5, -0.5, 1], [0.5, 0.5, 1]], 3, 2)
  quad([[-0.5, 0.5, 1], [0.5, 0.5, 1], [0.5, 0, 2], [-0.5, 0, 2]], 4, 3)
  quad([[0.5, -0.5, 1], [-0.5, -0.5, 1], [-0.5, 0, 2], [0.5, 0, 2]], 5, 3)
  quad([[-0.5, -0.5, 1], [-0.5, 0.5, 1], [-0.5, 0, 2]], 6, 2, true)
  quad([[0.5, 0.5, 1], [0.5, -0.5, 1], [0.5, 0, 2]], 7, 2, true)
  const g = new THREE.InstancedBufferGeometry()
  const n = corner.length / 4
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0), 3))
  g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 4))
  g.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(paint), 4, true))
  g.setIndex(index)
  return g
}
const round255 = (x) => Math.round(max(0, min(1, x)) * 255)
export const FAR_TRIANGLES = 14

// ---- shading --------------------------------------------------------------------------------------
const PARS_V = POWER_VERTEX + /* glsl */ `
varying float vPower;
attribute vec4 paint;
attribute vec4 aWall;
attribute vec4 aRoof;
attribute vec4 aTrim;
varying vec4 vPaint;
varying vec4 vWall;
varying vec4 vRoof;
varying vec4 vTrim;
varying vec3 vDwP;
varying float vDwY;
varying float vRibU;
varying float vRibV;
varying vec3 vRibT;
#ifdef DW_FAR
varying float vDwTop;
#endif
`
const FAR_V = /* glsl */ `
attribute vec4 aCorner;
attribute vec4 aPlace;
attribute vec4 aSize;
attribute vec4 aShape;
uniform vec3 uNear;
`
// The far shape's corner and normal from its size and roof, in world space (the mesh sits at the origin).
const FAR_NORMAL = /* glsl */ `
float dwL = aSize.x, dwD = aSize.y, dwH = aSize.z;
float dwHip = aShape.w > 1.5 ? aShape.w - 2.0 : 0.0;
float eF = aShape.x * dwH, eB = aShape.y * dwH, ridge = aShape.z * dwH, rz = aShape.w > 1.5 ? 0.0 : aShape.w * dwD;
int face = int(aCorner.w + 0.5);
vec3 dwN = vec3(0.0, 0.0, 1.0);
if (face == 1) dwN = vec3(0.0, 0.0, -1.0);
else if (face == 2 || face == 6) dwN = vec3(-1.0, 0.0, 0.0);
else if (face == 3 || face == 7) dwN = vec3(1.0, 0.0, 0.0);
else if (face == 4) dwN = normalize(vec3(0.0, max(dwD * 0.5 - rz, 1e-3), ridge - eF));
else if (face == 5) dwN = normalize(vec3(0.0, max(rz + dwD * 0.5, 1e-3), eB - ridge));
if (dwHip > 0.0 && face > 5) dwN = normalize(vec3((face == 6 ? -1.0 : 1.0) * (ridge - eF), dwHip * dwL, 0.0));
float ca = cos(aPlace.w), sa = sin(aPlace.w);
vec3 objectNormal = vec3(ca * dwN.x + sa * dwN.z, dwN.y, -sa * dwN.x + ca * dwN.z);
#ifdef USE_TANGENT
vec3 objectTangent = vec3(1.0, 0.0, 0.0);
#endif
`
const FAR_BEGIN = /* glsl */ `
vec3 lp;
lp.x = aCorner.x * dwL * (aCorner.z > 1.5 ? 1.0 - 2.0 * dwHip : 1.0);
lp.z = aCorner.z > 1.5 ? rz : aCorner.y * dwD;
lp.y = aCorner.z < 0.5 ? -0.5 : (aCorner.z < 1.5 ? (aCorner.y > 0.0 ? eF : eB) : ridge);
vDwY = lp.y;
vec3 transformed = aPlace.xyz + vec3(ca * lp.x + sa * lp.z, lp.y - aSize.w, -sa * lp.x + ca * lp.z);
// Inside the near circle the detailed model stands here instead; fallen homes are gone.
vec2 dwNearD = aPlace.xz - uNear.xy;
if (dot(dwNearD, dwNearD) < uNear.z * uNear.z || aSize.w > dwH + 1.0) transformed = vec3(aPlace.x, -1.0e5, aPlace.z);
`
const NEAR_BEGIN = /* glsl */ `
#include <begin_vertex>
vDwY = position.y;
`
const VARY = /* glsl */ `
vPaint = paint;
vWall = aWall;
vRoof = aRoof;
vTrim = aTrim;
{
#ifdef DW_FAR
  // A hipped roof has slopes where a gable has its end walls.
  if (dwHip > 0.0 && aCorner.w > 5.5) vPaint = vec4(1.0, 1.0, 1.0, 3.0 / 7.0);
  vDwTop = aSize.z;
  vec4 dwWorld = vec4(transformed, 1.0);
  vec3 dwWN = normalize(objectNormal);
#else
  vec4 dwWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
  mat3 dwIm = mat3(instanceMatrix);
  vec3 dwWN = normalize(mat3(modelMatrix) * (dwIm * (objectNormal / vec3(dot(dwIm[0], dwIm[0]), dot(dwIm[1], dwIm[1]), dot(dwIm[2], dwIm[2])))));
#endif
  vDwP = dwWorld.xyz;
  vPower = powerAt(dwWorld.xz);
  // Across the corrugations: level, along the face.
  vec3 t = cross(dwWN, vec3(0.0, 1.0, 0.0));
  t = dot(t, t) < 0.01 ? vec3(1.0, 0.0, 0.0) : normalize(t);
  vRibU = dot(dwWorld.xyz, t);
  // Along the ribs: up a wall, down a roof's slope.
  vRibV = dot(dwWorld.xyz, cross(t, dwWN));
  vRibT = normalize((viewMatrix * vec4(t, 0.0)).xyz);
}
`
const PARS_F = /* glsl */ `
varying float vPower;
// Bulbs with power; without, a paraffin lamp or a candle in one home of eight (powermap.js).
float dwLit(float home) { return vPower > 0.5 ? step(0.42, home) : 0.55 * step(0.88, home); }
uniform float uNight;
uniform float uLow;
uniform float uSnow;
varying vec4 vPaint;
varying vec4 vWall;
varying vec4 vRoof;
varying vec4 vTrim;
varying vec3 vDwP;
varying float vDwY;
varying float vRibU;
varying float vRibV;
varying vec3 vRibT;
#ifdef DW_FAR
varying float vDwTop;
#endif
float dwHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dwNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dwHash(i), dwHash(i + vec3(1, 0, 0)), f.x), mix(dwHash(i + vec3(0, 1, 0)), dwHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dwHash(i + vec3(0, 0, 1)), dwHash(i + vec3(1, 0, 1)), f.x), mix(dwHash(i + vec3(0, 1, 1)), dwHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Sheets off other buildings: galvanised, dull, rusted and painted.
vec3 dwSheet(float h) {
  return h < 0.22 ? vec3(0.42, 0.44, 0.45) : h < 0.4 ? vec3(0.3, 0.31, 0.31) : h < 0.55 ? vec3(0.26, 0.13, 0.065)
    : h < 0.66 ? vec3(0.34, 0.2, 0.11) : h < 0.74 ? vec3(0.07, 0.15, 0.3) : h < 0.82 ? vec3(0.09, 0.21, 0.11)
    : h < 0.9 ? vec3(0.3, 0.06, 0.045) : vec3(0.55, 0.5, 0.38);
}
`
const COLOUR_F = /* glsl */ `
#include <color_fragment>
float dwKind = floor(vPaint.a * 7.0 + 0.5);
vec3 dwC = vPaint.rgb * vPaint.rgb;
float dwRough = 0.88, dwMetal = 0.0, dwRib = 0.0;
vec3 dwGlow = vec3(0.0);
float dwFade = 1.0 - uLow;
bool sheetWall = dwKind > 1.5 && dwKind < 2.5 && vWall.a > 2.5;
bool roofed = dwKind > 2.5 && dwKind < 3.5;
if (roofed && vRoof.a > 5.5) {
  dwC *= vRoof.rgb * (0.9 + 0.2 * dwNoise(vDwP * 0.9));
} else if (roofed && vRoof.a > 3.5) {
  // Thatch: combed reed, grey and darker with age, streaked down the slope.
  float reed = dwNoise(vec3(vRibU * 38.0, vRibV * 2.2, 1.0)), tuft = dwNoise(vec3(vRibU * 3.0, vRibV * 1.1, 7.0));
  dwC *= vRoof.rgb * mix(1.0, 0.62 + 0.76 * reed, dwFade * (1.0 - smoothstep(0.3, 0.9, fwidth(vRibU * 38.0)))) * (0.75 + 0.5 * tuft);
  dwC = mix(dwC, vec3(dot(dwC, vec3(0.4))), (vRoof.a - 4.0) * 0.7);
  dwRib = (reed - 0.5) * 0.5 * dwFade;
  dwRough = 1.0;
} else if (roofed && vRoof.a > 1.5) {
  // Tiles: 300 mm wide, courses 320 mm apart, each tile a shade of its own, lichen where it stays damp.
  float tu = vRibU / 0.3, tv = vRibV / 0.32;
  float tf = dwFade * (1.0 - smoothstep(0.3, 0.8, max(fwidth(tu), fwidth(tv))));
  float id = dwHash(vec3(floor(tu), floor(tv), 2.0)), course = fract(tv);
  dwC *= vRoof.rgb * mix(1.0, 0.84 + 0.32 * id, tf);
  dwC *= 1.0 - 0.5 * tf * smoothstep(0.8, 1.0, max(course, 1.0 - course * 8.0));
  float moss = smoothstep(0.55, 0.85, dwNoise(vec3(vDwP.xz * 0.8, 3.0)) * 0.7 + dwNoise(vDwP * 4.0) * 0.3 + (vRoof.a - 2.0) * 0.18 - 0.08);
  dwC = mix(dwC, dwC * 0.55 + vec3(0.035, 0.04, 0.025), moss * 0.7);
  dwRib = sin(6.2831853 * tu) * 0.3 * tf;
  dwRough = 0.82;
} else if (dwKind > 0.5 && dwKind < 1.5 || roofed || sheetWall) {
  // Corrugated iron: 76 mm ribs, faded out before they shimmer; lapped sheets of different paint and rust.
  float ph = vRibU / 0.076;
  float rib = cos(6.2831853 * ph);
  float f = dwFade * (1.0 - smoothstep(0.35, 0.8, fwidth(ph)));
  dwRib = rib * 0.36 * f;
  float strip = floor(vRibU / 0.78), across = fract(vRibU / 0.78);
  if (dwKind > 2.5) dwC *= vRoof.rgb;
  if (sheetWall) dwC *= dwSheet(dwHash(vec3(strip, vTrim.a * 91.0, 3.0))) * 2.2;
  // Rust: each sheet its own age (a roof's from the copy), in streaks that run along the ribs,
  // heavier at the laps, at the foot of a wall and where water runs off a roof's low edge.
  float age = dwKind > 2.5 ? vRoof.a : dwHash(vec3(strip, 11.0, vTrim.a * 53.0));
  float streak = dwNoise(vec3(vRibU * 2.6, vRibV * 0.4, strip * 1.7)) * 0.6 + dwNoise(vec3(vRibU * 11.0, vRibV * 1.6, 5.0)) * 0.4;
  float lap = 1.0 - smoothstep(0.0, 0.07, min(across, 1.0 - across));
  float low = 1.0 - smoothstep(0.0, 0.6, vDwY);
  float r = smoothstep(0.62, 0.92, age * 0.55 + streak * 0.5 + lap * 0.22 + low * 0.25 - 0.08);
  dwC = mix(dwC, mix(vec3(0.17, 0.07, 0.03), vec3(0.34, 0.13, 0.045), streak), r * 0.9);
  // The rib valleys hold shade and dust.
  dwC *= 0.86 + 0.14 * rib * f;
  // Zinc goes dull within a few years: a soft sheen, not a mirror of the sky.
  dwMetal = mix(0.3, 0.0, r);
  dwRough = mix(0.6, 0.95, r);
} else if (dwKind > 1.5 && dwKind < 2.5) {
  dwC *= vWall.rgb;
  float y = vDwP.y, u = vRibU;
  float fin = vWall.a;
  if (fin > 0.5) {
    // Block (390 x 190 mm) or face brick (222 x 73 mm), half bond, with mortar joints.
    float ch = fin < 1.5 ? 0.2 : 0.085, cl = fin < 1.5 ? 0.4 : 0.232;
    float row = floor(y / ch);
    float along = (u + mod(row, 2.0) * cl * 0.5) / cl;
    float id = dwHash(vec3(floor(along), row, 1.0));
    vec2 g = vec2(fract(along) * cl, fract(y / ch) * ch);
    float w = fwidth(y) * 1.5 + 0.004;
    float joint = 1.0 - smoothstep(0.004, 0.004 + w, min(min(g.x, cl - g.x), min(g.y, ch - g.y)));
    float jf = dwFade * (1.0 - smoothstep(0.02, 0.06, fwidth(y)));
    dwC *= mix(1.0, fin < 1.5 ? 0.78 : 1.35, joint * jf);
    dwC *= fin < 1.5 ? 0.94 + 0.12 * id : 0.82 + 0.36 * id;
  } else {
    dwC *= 0.93 + 0.1 * dwNoise(vDwP * 3.0);
  }
#ifdef DW_FAR
  // From afar the windows are painted on.
  if (fin < 2.5 && vDwTop > 2.55) {
    float wu = fract(u / 3.1), storey = mod(vDwY, 2.75);
    float pane = step(0.3, wu) * step(wu, 0.72) * step(1.0, storey) * step(storey, 2.15) * step(vDwY, vDwTop - 0.15) * step(0.0, vDwY);
    pane *= 1.0 - smoothstep(0.35, 0.9, fwidth(u) / 1.4);
    dwC = mix(dwC, vec3(0.045, 0.055, 0.065), pane * 0.85);
    dwGlow = vec3(1.0, 0.6, 0.28) * 0.3 * uNight * pane * dwLit(fract(vTrim.a * 7.13));
  }
#endif
  // Rain splash and dust low on the wall.
  dwC *= mix(0.72, 1.0, smoothstep(0.0, 0.6, vDwY));
} else if (dwKind > 5.5) {
  dwC *= vTrim.rgb;
  dwRough = 0.6;
} else if (dwKind > 3.5 && dwKind < 4.5) {
  dwRough = 0.12;
  // A bulb behind a curtain in a little over half the homes.
  dwGlow = vec3(1.0, 0.6, 0.28) * 0.45 * uNight * dwLit(fract(vTrim.a * 7.13));
}
diffuseColor.rgb = dwC;
// Settled snow on the roof sheets (kind 3); walls and windows keep their own weather.
if (dwKind > 2.5 && dwKind < 3.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .85, .9), uSnow * .92);
`
const ROUGH_F = /* glsl */ `
#include <metalnessmap_fragment>
roughnessFactor = dwRough;
metalnessFactor = dwMetal;
`
const NORMAL_F = /* glsl */ `
#include <normal_fragment_maps>
normal = normalize(normal + vRibT * dwRib);
`
const GLOW_F = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += dwGlow;
`

function material(far, uniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    if (far) s.defines = { ...(s.defines ?? {}), DW_FAR: '' }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + PARS_V + (far ? FAR_V : ''))
      .replace('#include <beginnormal_vertex>', far ? FAR_NORMAL : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', far ? FAR_BEGIN : NEAR_BEGIN)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n' + VARY)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS_F)
      .replace('#include <color_fragment>', COLOUR_F)
      .replace('#include <metalnessmap_fragment>', ROUGH_F)
      .replace('#include <normal_fragment_maps>', NORMAL_F)
      .replace('#include <emissivemap_fragment>', GLOW_F)
  }
  m.customProgramCacheKey = () => 'kassie-dwelling-' + (far ? 'far' : 'near')
  return m
}

export function createDwellings({ scene = null, low = false, stamp = '', base, load = typeof document !== 'undefined' } = {}) {
  const group = new THREE.Group()
  group.name = 'dwellings'
  scene?.add(group)
  const uniforms = { uNear: { value: new THREE.Vector3(0, 0, -1) }, uNight: { value: 0 }, uLow: { value: low ? 1 : 0 }, uSnow: { value: 0 }, ...power.uniforms }
  const nearMaterial = material(false, uniforms), farMaterial = material(true, uniforms)
  const reach = low ? NEAR * 0.6 : NEAR, cap = low ? CAP >> 1 : CAP
  const tiles = new Map() // tile -> { entries, byIndex, far }
  const counts = { homes: 0, near: 0, far: 0 }
  const close = Object.fromEntries(NAMES.map((n) => [n, []]))
  const prevNear = Object.fromEntries(NAMES.map((n) => [n, -1]))
  let gone = false, stale = true, lastX = 1e9, lastZ = 1e9, falling = 0, lastNight = NaN, lastSnow = NaN

  // Near: one InstancedMesh per model, with its copies' colours.
  const near = {}
  function dress(name, geometry) {
    const old = near[name]
    for (const [k, n] of [['aWall', 4], ['aRoof', 4], ['aTrim', 4]]) geometry.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage))
    const mesh = new THREE.InstancedMesh(geometry, nearMaterial, cap)
    Object.assign(mesh, { name: 'dwelling-' + name, frustumCulled: false, count: 0 })
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.castShadow = !low
    mesh.receiveShadow = true
    group.add(mesh)
    if (old) { group.remove(old); old.geometry.dispose() }
    near[name] = mesh
    stale = true
  }
  // Until the pack is in, each model is a plain box of its size, so nothing is missing.
  for (const name of NAMES) {
    const { size, wall } = MODELS[name]
    const g = new THREE.BoxGeometry(size[0], wall, size[1]).translate(0, wall / 2, 0)
    const n = g.attributes.position.count
    g.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(n * 4).map((_, i) => (i % 4 === 3 ? round255(2 / 7) : 230)), 4, true))
    dress(name, g)
  }
  const ready = (async () => {
    if (!load) return false
    try {
      const pack = await streetPack('dwelling-props', base, stamp ? '?v=' + stamp : '')
      for (const g of pack) {
        if (gone || !MODELS[g.name]) { g.dispose(); continue }
        dress(g.name, g)
      }
      return true
    } catch {
      return false
    }
  })()

  const far = farBase()
  function farMesh(entries) {
    const n = entries.length
    const g = new THREE.InstancedBufferGeometry()
    for (const k of ['position', 'normal', 'aCorner', 'paint']) g.setAttribute(k, far.attributes[k])
    g.setIndex(far.index)
    const place = new Float32Array(n * 4), size = new Float32Array(n * 4), shape = new Float32Array(n * 4)
    const wall = new Float32Array(n * 4), roof = new Float32Array(n * 4), trim = new Float32Array(n * 4)
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity
    entries.forEach((e, k) => {
      e.slot = k
      place.set([e.x, e.y, e.z, e.angle], 4 * k)
      size.set([e.L, e.D, e.h, e.sink], 4 * k)
      shape.set(MODELS[e.model].roof, 4 * k)
      wall.set(e.wall, 4 * k); roof.set(e.roof, 4 * k); trim.set(e.trim, 4 * k)
      x0 = min(x0, e.x); x1 = max(x1, e.x); z0 = min(z0, e.z); z1 = max(z1, e.z); y0 = min(y0, e.y); y1 = max(y1, e.y)
    })
    const set = (k, a) => g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4))
    set('aPlace', place); set('aSize', size); set('aShape', shape); set('aWall', wall); set('aRoof', roof); set('aTrim', trim)
    g.instanceCount = n
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), hypot(x1 - x0, z1 - z0, y1 - y0) / 2 + 20)
    const mesh = new THREE.Mesh(g, farMaterial)
    Object.assign(mesh, { name: 'dwellings-far', frustumCulled: true, matrixAutoUpdate: false })
    mesh.receiveShadow = true
    return mesh
  }

  function add(tile, city, looks) {
    if (gone || tiles.has(tile)) return
    const entries = planDwellings(tile, looks, city)
    const byIndex = new Map(entries.map((e) => [e.i, e]))
    const entry = { entries, byIndex, far: entries.length ? farMesh(entries) : null }
    if (entry.far) group.add(entry.far)
    tiles.set(tile, entry)
    counts.homes += entries.length
    stale = true
  }
  function remove(tile) {
    const entry = tiles.get(tile)
    if (!entry) return
    if (entry.far) {
      group.remove(entry.far)
      for (const k of ['aPlace', 'aSize', 'aShape', 'aWall', 'aRoof', 'aTrim']) entry.far.geometry.deleteAttribute(k)
      entry.far.geometry.dispose()
    }
    counts.homes -= entry.entries.length
    tiles.delete(tile)
    stale = true
  }
  // A home whose building collapses sinks into its dust over three seconds, like the city's.
  function fell(tile, index) {
    const e = tiles.get(tile)?.byIndex.get(index)
    if (!e || e.down) return false
    e.down = true
    e.fell = performance.now() / 1000
    falling++
    return true
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3()
  function update({ x = 0, z = 0, night = 0, snow = 0 } = {}) {
    if (!(abs(night - lastNight) < 0.002)) { uniforms.uNight.value = lastNight = night }
    if (!(abs(snow - lastSnow) < 0.002)) { uniforms.uSnow.value = lastSnow = snow }
    if (falling) {
      const now = performance.now() / 1000
      falling = 0
      for (const { entries, far: mesh } of tiles.values()) {
        let dirtyFar = false
        for (let i = 0, len = entries.length; i < len; i++) {
          const e = entries[i]
          if (!e.down || e.sink >= e.h + 1.5) continue
          e.sink = min(e.h + 1.5, ((now - e.fell) / 3) * (e.h + 1.5))
          if (e.sink < e.h + 1.5) falling++
          if (mesh) {
            mesh.geometry.attributes.aSize.array[4 * e.slot + 3] = e.sink
            dirtyFar = true
          }
        }
        if (dirtyFar) mesh.geometry.attributes.aSize.needsUpdate = true
      }
      stale = true
    }
    const dx = x - lastX, dz = z - lastZ
    if (!stale && dx * dx + dz * dz < 64) return
    stale = false
    lastX = x
    lastZ = z
    for (let ni = 0; ni < NAMES.length; ni++) close[NAMES[ni]].length = 0
    const reach2 = reach * reach
    for (const { entries } of tiles.values())
      for (let i = 0, len = entries.length; i < len; i++) {
        const e = entries[i]
        if (e.sink >= e.h + 1.5) continue
        const ex = e.x - x, ez = e.z - z, d2 = ex * ex + ez * ez
        if (d2 < reach2) { e._d2 = d2; close[e.model].push(e) }
      }
    let r2 = reach2
    for (let ni = 0; ni < NAMES.length; ni++) {
      const list = close[NAMES[ni]]
      if (list.length > cap) {
        list.sort((a, b) => a._d2 - b._d2)
        if (list[cap - 1]._d2 < r2) r2 = list[cap - 1]._d2
      }
    }
    const r = sqrt(r2)
    uniforms.uNear.value.set(x, z, r)
    counts.near = 0
    for (let ni = 0; ni < NAMES.length; ni++) {
      const name = NAMES[ni], mesh = near[name], g = mesh.geometry, { size, wall } = MODELS[name]
      const aw = g.attributes.aWall.array, ar = g.attributes.aRoof.array, at = g.attributes.aTrim.array
      const list = close[name]
      let k = 0
      for (let i = 0, len = list.length; i < len && k < cap; i++) {
        const e = list[i]
        if (e._d2 >= r2) continue
        q.setFromAxisAngle(up, e.angle)
        m4.compose(pos.set(e.x, e.y - e.sink, e.z), q, scl.set(e.L / size[0], e.h / wall, e.D / size[1]))
        mesh.setMatrixAt(k, m4)
        const o = 4 * k
        aw[o] = e.wall[0]; aw[o + 1] = e.wall[1]; aw[o + 2] = e.wall[2]; aw[o + 3] = e.wall[3]
        ar[o] = e.roof[0]; ar[o + 1] = e.roof[1]; ar[o + 2] = e.roof[2]; ar[o + 3] = e.roof[3]
        at[o] = e.trim[0]; at[o + 1] = e.trim[1]; at[o + 2] = e.trim[2]; at[o + 3] = e.trim[3]
        k++
      }
      mesh.count = k
      counts.near += k
      if (k > 0 || prevNear[name] > 0) {
        prevNear[name] = k
        mesh.instanceMatrix.needsUpdate = true
        g.attributes.aWall.needsUpdate = g.attributes.aRoof.needsUpdate = g.attributes.aTrim.needsUpdate = true
      }
    }
    counts.far = counts.homes - counts.near
  }

  function dispose() {
    gone = true
    for (const tile of [...tiles.keys()]) remove(tile)
    for (const mesh of Object.values(near)) { mesh.geometry.dispose(); mesh.dispose?.() }
    far.dispose()
    nearMaterial.dispose()
    farMaterial.dispose()
    scene?.remove(group)
  }
  // circle: (x, z, radius) inside which homes are drawn as models and the far shapes hide.
  return { group, add, remove, update, fell, counts, ready, dispose, entries: (tile) => tiles.get(tile)?.entries ?? [], get circle() { return uniforms.uNear.value } }
}
