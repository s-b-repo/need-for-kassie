// The walls, fences, gates, booms, toll plazas and speed humps that OpenStreetMap maps in Gauteng
// (public/map/barriers.json, made by tools/osm_barriers.py). The garden walls the city generates
// are invented; these are surveyed lines, so a car meets them where they really stand.
//
// Two halves:
//   - Masonry (boundary walls, retaining and noise walls, precast panel fences). pieces(tile) cuts
//     them into thin outlines at most PIECE metres long, which the City files like its own garden
//     walls (made 'mapped'), so they are drawn, block cars and sight lines, and fall like any small
//     structure.
//   - What is mostly air or steel: palisade, mesh and farm fences, hedges, guardrail, concrete
//     barriers, bollards, blocks, gates set into walls, gateways across roads, estate booms, toll
//     plazas and the open-road toll gantries. This module draws them, and collide() keeps a car out
//     of them. A fence, hedge or gate gives way to a hard enough hit and lies flat after.
//   - Traffic calming: speed humps, short bumps, raised tables and rumble strips, laid across the
//     street they are mapped on. rise() says how far one lifts a car, so the car rides over it.
//   - Filling stations: a price sign at the kerb in one of three invented colour schemes, and pump
//     islands: under the canopy where the map has one (building=roof), else under a canopy of ours
//     set back from the road where there is room clear of buildings, streets and the line cars drive
//     along the mapped driveways. Level crossings: a post with a boom, a crossbuck and two lamps on
//     each approach. The boom stands raised and the lamps dark until barriers.trainNear says a train
//     is coming: then the lamps flash in turn and the boom swings down over the near half of the road.
//   - Bus stops: a pole at the kerb, and a shelter where the map says so or, untagged, now and then.
//     Cell and radio masts: lattice towers, monopoles and palm-tree disguises, stretched to a tagged
//     height, moved off streets, never where a building stands.
//   - Fixed speed cameras (public/map/cameras.json, the mapped sites; cameras.js does the measuring):
//     a camera on a pole at the left kerb of the carriageway it measures, its lens to the oncoming
//     cars, and a warning board CAM_WARN metres before it on the same kerb. A camera mapped without
//     a direction measures both ways: a board on each approach. The pole is solid.
//   - Power lines (public/power.js, public/map/power.json): pylons and poles, their conductors, and
//     substation yards with transformers and a palisade where no fence is mapped. Legs are solid.
//     Over the railways the pack draws, overhead contact wires on masts every 60 m, except where
//     the map says a line has none.
//
//   const barriers = createBarriers({ scene, low, stamp })
//   barriers.add(tile, city)         after City.add: the tile's streets decide where gates, booms and
//                                    plazas stand, and its buildings whether an untyped fence is a
//                                    town palisade or a farm fence
//   barriers.remove(tile)
//   barriers.update({ x, z, night }) every frame
//   barriers.pieces(tile, city)      masonry for the City: [{ pts, h, look, kind, tile, id }], left
//                                    open where it crosses the city's streets (empty until
//                                    barriers.ready has settled)
//   barriers.covers(x0, z0, x1, z1)  true where a mapped wall or fence runs along that line, so the
//                                    City can leave out a generated garden wall there
//   barriers.collide(car, radius)    push a car (x, z, y, vx, vz) out of everything here; returns the
//                                    hits: [{ kind, speed, broke }]. world.js turns those into damage.
//   barriers.rise(x, z, h)           how far a hump lifts a car at (x, z) heading h, in metres (0 off
//                                    one): the mean of its front and rear axles over the profile.
//                                    Add it to the ground height of a street. Without h, at the point.
//   barriers.humps(x, z, reach)      the humps near a point: [{ x, z, y, h, w, kind, len }], for
//                                    traffic to slow down for
//   barriers.walls(x, z, reach), barriers.blocks(x, z, reach), counts, ready, dispose
//   barriers.shelters()              the bus shelters standing now: [{ key, m }], m the shelter's matrix
//                                    (column-major, model +z its open front to the road; its lit panel
//                                    is at model x -1.95), key stable for a tile; for adsites.js
//   barriers.trainNear = (x, z, r) => boolean    set by the host (trains.js): true while a train is
//                                    within r m of (x, z). Asked each frame for the crossings in sight.
//   barriers.crossings(x, z, reach)  the level crossings near: [{ x, z, h, down }], h the road's
//                                    heading, down while its booms are more than half lowered
//   barriers.lend(fn)                fn(x, z, reach) gives more solid posts [{ x, y, z, r, kind }] that
//                                    blocks() and collide() treat as their own (adsites.js's monopoles);
//                                    returns a function that takes them back
//
// Booms on a road stand open and gates across a road stand slid open: traffic never stops for them.
//
// Space: x east, y up, z south, metres. A road with heading h runs along (sin h, -cos h); its left,
// the kerb side in South Africa, is (-cos h, -sin h).
import * as THREE from './three.module.min.js'
import { TILE, flags as F } from './roam.js'
import { streetPack } from './streetPack.js'
import { decodePower, planPower, MODELS as PYLONS } from './power.js'

const { floor, min, max, abs, hypot, sqrt, ceil, PI, sin, cos, atan2, round } = Math

// The kinds in barriers.json, in its order.
export const KINDS = ['wall', 'retaining', 'noise', 'panel', 'palisade', 'mesh', 'farm', 'fence', 'hedge', 'guardrail', 'jersey',
  'gate', 'bollard', 'block', 'boom', 'plaza', 'tollgantry', 'roadgate', 'hump', 'bump', 'table', 'rumble', 'fuel', 'railcross',
  'stop', 'busstop', 'shelter', 'mast']
export const MASONRY = new Set(['wall', 'retaining', 'noise', 'panel'])
const THICK = { wall: 0.23, retaining: 0.35, noise: 0.25, panel: 0.12 }
export const PIECE = 14 // metres: the longest stretch of masonry handed to the City as one piece

// The props in public/assets/barrier-props (tools/barrier_assets.py).
export const PROPS = ['palisade', 'mesh', 'farm', 'hedge', 'gate', 'pillar', 'bollard', 'block', 'boom', 'booth', 'canopy', 'tollgantry', 'guardrail', 'jersey',
  'hump', 'bump', 'table', 'rumble', 'forecourt1', 'forecourt2', 'forecourt3', 'totem1', 'totem2', 'totem3', 'pumps', 'railcross', 'railboom', 'raillamp', 'busstop', 'shelter', 'mastlattice', 'mastpole', 'mastpalm', ...PYLONS, 'transformer', 'catmast', 'speedcam', 'camsign']
// How far each is drawn and how many copies at most.
const SHOW = {
  palisade: [260, 1200], mesh: [220, 600], farm: [200, 700], hedge: [260, 300], gate: [260, 200], pillar: [260, 120],
  bollard: [160, 300], block: [260, 120], boom: [450, 60], booth: [1200, 80], canopy: [1500, 24], tollgantry: [2000, 16],
  guardrail: [450, 240], jersey: [450, 240], hump: [200, 160], bump: [140, 120], table: [200, 60], rumble: [200, 40],
  forecourt1: [600, 30], forecourt2: [600, 30], forecourt3: [600, 30], totem1: [500, 30], totem2: [500, 30], totem3: [500, 30],
  pumps: [400, 60], railcross: [300, 60], railboom: [300, 60], raillamp: [300, 60], busstop: [250, 80], shelter: [400, 60],
  mastlattice: [2500, 60], mastpole: [2000, 60], mastpalm: [1200, 40], catmast: [900, 400],
  delta: [3000, 260], guyedv: [3000, 60], lattice: [2200, 400], monopole: [1600, 200], hframe: [1300, 200], pole: [700, 400],
  portal: [1000, 160], transformer: [700, 160], speedcam: [500, 12], camsign: [400, 24],
}
// Traffic calming profiles, metres along the road (len), height (high), flat top (top); the same
// table as tools/barrier_assets.py, which draws them. After the South African guideline (CSIR,
// Emslie 1997, "Design and implementation of speed humps: supplement to the National Guidelines for
// Traffic Calming"):
//   hump    round-top: a segment of a circle, 3.6 to 4 m long (typically 3.7 m), 120, 100 or 80 mm
//           high for 30, 40 or 50 km/h over it (its Table 5.1); drawn for 40 km/h. A 100 to 200 mm
//           drainage gap is left at each kerb.
//   table   flat-top (trapezoidal): 100 to 120 mm high, a 2 to 2.4 m top, ramps of 1:15 for cars.
//   bump    0.5 m long, 100 to 150 mm high: private property and shared spaces only, so the game
//           lays one only on service roads (see plan()).
//   rumble  six bars 150 mm wide and 12 mm high over 3 m: a typical figure, not from the guideline.
export const CALMING = {
  hump: { len: 3.7, high: 0.1, top: 0 },
  bump: { len: 0.5, high: 0.1, top: 0 },
  table: { len: 5.4, high: 0.1, top: 2.4 },
  rumble: { len: 3.0, high: 0.012, top: 0, bars: 6, bar: 0.15 },
}
const GAP = 0.15 // metres left open at each kerb for drainage
const AXLE = 1.3 // metres from a car's middle to each axle
// A forecourt's layout, as tools/barrier_assets.py builds it: canopy long (along the road) by deep,
// and the pump islands' middles (along, across) with their length and width.
export const FUEL = { long: 24.0, deep: 12.0, clear: 5.6, islands: [[-6, -2.8], [6, -2.8], [-6, 2.8], [6, 2.8]], island: [5.0, 1.2] }
const ROOF = 11 // the pack's building type 'roof' (index.json building_types): a mapped canopy or carport
export const CAM_WARN = 150 // metres from a speed camera's warning board to the camera
// The mast models' heights (tools/transit_assets.py), to stretch one to a tagged height.
export const MASTS = { mastlattice: 30, mastpole: 25, mastpalm: 20 }
// What stops a car at each: radius, and how far out the equipment cabinet stands on the model's x.
const MAST_FOOT = { mastlattice: 1.7, mastpole: 0.5, mastpalm: 0.45 }
// The height of a calming kind at s metres along the road from its middle.
export function calmingRise(kind, s) {
  const c = CALMING[kind], L = c.len, a = abs(s)
  if (a >= L / 2) return 0
  if (kind === 'table') return a <= c.top / 2 ? c.high : (c.high * (L / 2 - a)) / ((L - c.top) / 2)
  if (kind === 'rumble') {
    const step = L / c.bars
    return abs((((s + L / 2) % step) + step) % step - step / 2) <= c.bar / 2 ? c.high : 0
  }
  // A circular segment: chord L, rise c.high (written so the crown is exact).
  const R = (L * L) / (8 * c.high) + c.high / 2
  return max(0, c.high - (s * s) / (R + sqrt(R * R - s * s)))
}
// Lines drawn as runs of a prop. run: the prop's length; tall: its height, scaled to the line's;
// r: half its thickness, for collision; give: the closing speed (m/s) that knocks a piece flat;
// keep: the share of a car's speed left after going through one.
export const RUNS = {
  palisade: { prop: 'palisade', run: 2.75, tall: 1.8, r: 0.08, give: 12, keep: 0.72 },
  mesh: { prop: 'mesh', run: 2.75, tall: 1.82, r: 0.06, give: 9, keep: 0.8 },
  farm: { prop: 'farm', run: 3.0, tall: 1.25, r: 0.05, give: 3.5, keep: 0.93 },
  hedge: { prop: 'hedge', run: 2.0, tall: 1.8, r: 0.42, give: 7, keep: 0.7 },
  gate: { prop: 'gate', run: 4.0, tall: 1.75, r: 0.06, give: 10, keep: 0.7 },
  guardrail: { prop: 'guardrail', run: 4.0, tall: 0.755, r: 0.12, give: Infinity, keep: 1 },
  jersey: { prop: 'jersey', run: 4.0, tall: 0.9, r: 0.4, give: Infinity, keep: 1 },
}
const BOLLARD_STEP = 1.5
const BOOTH = { long: 16, columns: 5.2, canopy: 5.6, wide: 1.2 } // tools/barrier_assets.py
const TOLL_SPAN = 20, CANOPY_W = 4.7
// Streets a car drives at ground level.
const drivable = (e) => e.kind < 10 && !e.lift

function hash(...values) {
  let h = 2166136261
  for (const v of values) {
    h ^= floor(v) | 0
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 13
  h = Math.imul(h, 0x5bd1e995)
  return (h ^ (h >>> 15)) >>> 0
}

// ---- reading the file --------------------------------------------------------------------------
// One tile's rows in game space: lines { kind, h, look, pts: [x, z, ...] } and points { kind, x, z, name },
// masts with { build, h } too.
export function decode(rows, tile, names = []) {
  const ox = tile.tx * TILE, oy = tile.ty * TILE, lines = [], points = []
  for (const r of rows ?? []) {
    const kind = KINDS[r[0]]
    if (Array.isArray(r[3])) {
      const f = r[3], pts = new Array(f.length)
      for (let i = 0; i < f.length; i += 2) {
        pts[i] = ox + f[i] / 10
        pts[i + 1] = -(oy + f[i + 1] / 10)
      }
      lines.push({ kind, h: r[1] / 10, look: r[2], pts })
    } else {
      const p = { kind, x: ox + r[1] / 10, z: -(oy + r[2] / 10), name: r[3] >= 0 ? names[r[3]] ?? '' : '' }
      // A mast's build (0 unknown, 1 lattice, 2 pole) and its tagged height (0: none).
      if (r.length > 4) [p.build, p.h] = [r[4], r[5] / 10]
      points.push(p)
    }
  }
  return { lines, points }
}

// The filling stations of the whole file, one where two are mapped on the same forecourt.
export function stationsOf(file) {
  const out = [], kind = KINDS.indexOf('fuel')
  for (const [id, rows] of Object.entries(file?.tiles ?? {})) {
    if (!rows.some((r) => r[0] === kind)) continue
    const [tx, ty] = id.split('_').map(Number)
    for (const p of decode(rows.filter((r) => r[0] === kind), { tx, ty }).points) if (!out.some((o) => abs(o.x - p.x) < 45 && hypot(o.x - p.x, o.z - p.z) < 45)) out.push({ x: p.x, z: p.z })
  }
  return out
}

// Whether the map has a roof over a point: the canopy of a toll plaza, mapped as a building carried over the road.
function roofed(city, x, z) {
  for (const t of city.tiles?.values() ?? []) {
    if (abs((t.tx + 0.5) * TILE - x) > 400 || abs(-(t.ty + 0.5) * TILE - z) > 400) continue
    for (const b of t.buildings) {
      if (b.made || !(b.over || b.base >= 3 || b.kind === ROOF)) continue
      let odd = false
      for (let p = b.pts, n = p.length / 2, i = 0, j = n - 1; i < n; j = i++) if (p[2 * i + 1] > z !== p[2 * j + 1] > z && x < ((p[2 * j] - p[2 * i]) * (z - p[2 * i + 1])) / (p[2 * j + 1] - p[2 * i + 1]) + p[2 * i]) odd = !odd
      if (odd) return true
    }
  }
  return false
}

// ---- speed cameras -------------------------------------------------------------------------------
// One cameras.json row ([x, z, facing° or null, limit]) laid out on the city's streets: the camera
// on the left kerb (South Africa drives on the left) of the carriageway that runs the way it
// measures, and a board CAM_WARN metres before it on each approach. Null until the camera's own tile
// is loaded (loaded(x, z) says whether a point's tile is); a board whose tile is not loaded yet is
// left out and counted in `waiting`, so the host lays the site out again as tiles come in.
//   { cam: { x, y, z, h, m }, signs: [{ x, y, z, h, m }], blocks: [{ x, y, z, r, kind }], waiting }
// h: the heading of the traffic measured. Model fronts (+z) face the oncoming cars.
export function planCamera(row, city, loaded = () => true) {
  const [cx, cz, facing] = row ?? []
  if (!Number.isFinite(cx) || !Number.isFinite(cz) || !city?.nearestRoad || !loaded(cx, cz)) return null
  const ground = (x, z) => city.terrain?.height(x, z) ?? 0
  // Any street a camera can watch, raised ones too (a camera on a freeway viaduct stands on the deck).
  const kerbside = (e) => e.kind <= 8 && !(e.flags & F.tunnel)
  // The road at (x, z) that carries traffic heading about `want` (radians), or any road with want null:
  // a one-way the wrong way is skipped, so the camera stands by its own carriageway.
  function road(x, z, want, reach) {
    const tried = new Set()
    for (let k = 0; k < 4; k++) {
      const r = city.nearestRoad(x, z, reach, (e) => kerbside(e) && !tried.has(e))
      if (!r) return null
      const along = want === null ? 1 : cos(r.h - want)
      if (r.e.flags & F.oneway && along < -0.2) { tried.add(r.e); continue }
      return { r, h: along >= 0 ? r.h : r.h + PI }
    }
    return null
  }
  // On the kerb beside r, slid along it (up to 18 m) where a side street joins, so no post stands
  // in another road's mouth. Null if there is no clear spot.
  const kerb = ({ r, h }, out) => {
    const lx = -cos(h), lz = -sin(h), w = (r.e.width ?? 7) / 2 + out
    for (const a of [0, -6, 6, -12, 12, -18, 18]) {
      const x = r.x + lx * w + sin(h) * a, z = r.z + lz * w - cos(h) * a, y = r.e.lift ? r.y : ground(x, z)
      const o = city.nearestRoad(x, z, 15, (e) => e.kind < 10, y)
      if (o && o.d < (o.e.width ?? 7) / 2 + 0.4) continue
      if (city.inBuilding?.(x, z)) continue
      return { x, y, z, h }
    }
    return null
  }
  const want = Number.isFinite(facing) ? (facing * PI) / 180 : null
  const here = road(cx, cz, want, 40)
  if (!here) return null
  const cam = kerb(here, 0.9)
  if (!cam) return null
  cam.m = stand(cam.x, cam.y, cam.z, -sin(cam.h), cos(cam.h))
  const blocks = [{ x: cam.x, y: cam.y, z: cam.z, r: 0.12, kind: 'speedcam' }]
  const signs = []
  let waiting = 0
  approach: for (const h of want === null ? [here.h, here.h + PI] : [cam.h]) {
    // Back along the road from the camera: straight back, then onto the nearest road that runs the
    // same way. Nearer if the road has bent away.
    let at = null
    for (const back of [CAM_WARN, CAM_WARN * 0.75, CAM_WARN * 0.5]) {
      const x = cx - sin(h) * back, z = cz + cos(h) * back
      if (!loaded(x, z)) { waiting++; continue approach }
      const r = road(x, z, h, 35)
      if (r && cos(r.h - h) > 0.5) { at = r; break }
    }
    if (!at) continue
    const sign = kerb(at, 0.7)
    if (!sign) continue
    sign.m = stand(sign.x, sign.y, sign.z, -sin(sign.h), cos(sign.h))
    signs.push(sign)
    blocks.push({ x: sign.x, y: sign.y, z: sign.z, r: 0.06, kind: 'camsign' })
  }
  return { cam, signs, blocks, waiting }
}

// The outline of a band `half` metres either side of the polyline pts, mitred at the bends.
function outline(pts, half) {
  const n = pts.length / 2, out = new Float32Array(4 * n)
  const normal = (p, q) => {
    const dx = pts[2 * q] - pts[2 * p], dz = pts[2 * q + 1] - pts[2 * p + 1], l = hypot(dx, dz) || 1
    return [-dz / l, dx / l]
  }
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? normal(i - 1, i) : null, b = i < n - 1 ? normal(i, i + 1) : null
    let nx = (a?.[0] ?? 0) + (b?.[0] ?? 0), nz = (a?.[1] ?? 0) + (b?.[1] ?? 0)
    let l = hypot(nx, nz), mitre = 1
    if (a && b && l > 0.05) mitre = min(1.6, 2 / l)
    else if (l <= 0.05) [nx, nz, l] = [...(a ?? b), 1] // a hairpin: keep the incoming side
    const ox = (nx / l) * mitre * half, oz = (nz / l) * mitre * half, q = 2 * n - 1 - i
    out[2 * i] = pts[2 * i] + ox
    out[2 * i + 1] = pts[2 * i + 1] + oz
    out[2 * q] = pts[2 * i] - ox
    out[2 * q + 1] = pts[2 * i + 1] - oz
  }
  return out
}

// The polyline cut into stretches of at most `most` metres, at even spacing.
function chunks(pts, most) {
  const n = pts.length / 2, cum = [0]
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]))
  const total = cum[n - 1], parts = max(1, ceil(total / most - 1e-9)), out = []
  const at = (s) => {
    let i = 1
    while (i < n - 1 && cum[i] < s) i++
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
    return [pts[2 * i - 2] + (pts[2 * i] - pts[2 * i - 2]) * t, pts[2 * i - 1] + (pts[2 * i + 1] - pts[2 * i - 1]) * t]
  }
  for (let k = 0; k < parts; k++) {
    const s0 = (total * k) / parts, s1 = (total * (k + 1)) / parts, piece = [...at(s0)]
    for (let i = 1; i < n - 1; i++) if (cum[i] > s0 + 1e-6 && cum[i] < s1 - 1e-6) piece.push(pts[2 * i], pts[2 * i + 1])
    piece.push(...at(s1))
    out.push(piece)
  }
  return out
}

// The parts of a polyline that are off the street and outside buildings. Where a mapped wall or
// fence meets a street the real one has a gateway, and traffic does not stop for walls; where it
// runs inside a building's outline, the building's own walls stand there. Sampled every metre.
export function clear(pts, city) {
  if (!city?.nearestRoad) return [pts]
  const runs = []
  let run = [], lx = NaN, lz = NaN // the last sample off the street, not yet in the run
  const on = (x, z) => {
    const r = city.nearestRoad(x, z, 20, drivable)
    if (r && r.d < r.e.width / 2 + 0.3) return true
    const b = city.inBuilding?.(x, z)
    return !!b && !b.made
  }
  const close = () => {
    if (!Number.isNaN(lx)) run.push(lx, lz)
    if (run.length >= 4) runs.push(run)
    run = []
    lx = NaN
  }
  const n = pts.length / 2
  for (let i = 0; i + 1 < n; i++) {
    const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * i + 2], bz = pts[2 * i + 3], k = max(1, ceil(hypot(bx - ax, bz - az)))
    for (let s = i ? 1 : 0; s <= k; s++) {
      const x = ax + ((bx - ax) * s) / k, z = az + ((bz - az) * s) / k
      if (on(x, z)) {
        if (run.length) close()
        lx = NaN
      } else if (!run.length || s === k) {
        // The start of a run, or a corner of the line.
        run.push(x, z)
        lx = NaN
      } else [lx, lz] = [x, z]
    }
  }
  close()
  return runs
}

// Masonry as thin outlines for the City: [{ pts: Float32Array ring, h, look, kind, tile, id }].
// With the city, stretches across its streets are left out.
export function masonry(decoded, tile, city = null) {
  const out = []
  decoded.lines.forEach((line, i) => {
    if (!MASONRY.has(line.kind)) return
    const look = line.look >= 0 ? line.look : line.kind === 'panel' ? 2 : 0
    clear(line.pts, city).forEach((part, c) =>
      chunks(part, PIECE).forEach((piece, j) => {
        let len = 0
        for (let k = 2; k < piece.length; k += 2) len += hypot(piece[k] - piece[k - 2], piece[k + 1] - piece[k - 1])
        if (len < 0.3) return
        out.push({ pts: outline(piece, THICK[line.kind] / 2), h: line.h, look, kind: line.kind, tile: tile.id, id: tile.id + ':b' + i + '_' + c + '_' + j })
      }),
    )
  })
  return out
}

// ---- where things go ---------------------------------------------------------------------------
// Column-major 4 x 4: x along a to b over `run` metres of model, y up scaled by sy, z level.
function runMatrix(ax, ay, az, bx, by, bz, run, sy) {
  const X = [(bx - ax) / run, (by - ay) / run, (bz - az) / run], l = hypot(X[0], X[2]) || 1
  return [X[0], X[1], X[2], 0, 0, sy, 0, 0, -X[2] / l, 0, X[0] / l, 0, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, 1]
}
// Upright at (x, y, z), its front (+z) towards (dx, dz), x stretched by sx.
const stand = (x, y, z, dx, dz, sx = 1) => [dz * sx, 0, -dx * sx, 0, 0, 1, 0, 0, dx, 0, dz, 0, x, y, z, 1]
// The same piece knocked flat, falling towards side s (+1 or -1) of its level z axis.
function flatten(m, s) {
  const out = m.slice()
  const sy = hypot(m[4], m[5], m[6]) || 1
  // Turn a quarter about the piece's own x axis: up becomes the side it falls to, and that side down.
  for (let k = 0; k < 3; k++) {
    out[4 + k] = m[8 + k] * s * sy
    out[8 + k] = (k === 1 ? -s : 0)
  }
  out[13] = m[13] + 0.05
  return out
}

// plan() lays out one tile: { items: { prop: [{ x, z, m, piece? }] }, walls: [...], blocks: [...], humps: [...] }.
// walls: { ax, az, bx, bz, y, top, r, give, keep, kind, piece }; blocks: { x, y, z, r, kind };
// humps: { x, y, z, h, w, kind, len, fx, fz, rx, rz }.
// down: ids of pieces already knocked flat.
export function plan(tile, city, decoded, { down = new Set(), prefix = '' } = {}) {
  const items = Object.fromEntries(PROPS.map((k) => [k, []])), walls = [], blocks = [], humps = [], crossings = [], tolls = []
  const ground = (x, z) => city.terrain?.height(x, z) ?? 0
  const town = (x, z) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) if (city.cell?.(floor(x / 25) + i, floor(z / 25) + j)?.walls.some((w) => !w.building.made)) return true
    return false
  }
  decoded.lines.forEach((line, li) => {
    if (MASONRY.has(line.kind)) return
    let kind = line.kind
    if (kind === 'fence') {
      const m = floor(line.pts.length / 4) * 2
      kind = town(line.pts[m], line.pts[m + 1]) ? 'palisade' : 'farm'
    }
    clear(line.pts, city).forEach((p, ci) => lay(kind, line, p, li + '_' + ci))
  })
  function lay(kind, line, p, tag) {
    const n = p.length / 2
    if (kind === 'bollard') {
      for (let i = 0; i + 1 < n; i++) {
        const ax = p[2 * i], az = p[2 * i + 1], dx = p[2 * i + 2] - ax, dz = p[2 * i + 3] - az, l = hypot(dx, dz), k = max(1, round(l / BOLLARD_STEP))
        for (let s = i ? 1 : 0; s <= k; s++) {
          const x = ax + (dx * s) / k, z = az + (dz * s) / k, y = ground(x, z)
          items.bollard.push({ x, z, m: stand(x, y, z, 0, 1) })
          blocks.push({ x, y, z, r: 0.1, kind: 'bollard' })
        }
      }
      return
    }
    const spec = RUNS[kind]
    if (!spec) return
    const sy = line.h / spec.tall
    for (let i = 0; i + 1 < n; i++) {
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * i + 2], bz = p[2 * i + 3], l = hypot(bx - ax, bz - az)
      if (l < 0.2) continue
      const k = max(1, round(l / spec.run))
      for (let s = 0; s < k; s++) {
        const x0 = ax + ((bx - ax) * s) / k, z0 = az + ((bz - az) * s) / k, x1 = ax + ((bx - ax) * (s + 1)) / k, z1 = az + ((bz - az) * (s + 1)) / k
        const y0 = ground(x0, z0), y1 = ground(x1, z1), id = tile.id + ':' + prefix + tag + '_' + i + '_' + s
        const m = runMatrix(x0, y0, z0, x1, y1, z1, spec.run, sy)
        const piece = { x: (x0 + x1) / 2, z: (z0 + z1) / 2, m, id, down: down.has(id), up: m }
        if (piece.down) piece.m = flatten(m, hash(x0, z0) & 1 ? 1 : -1)
        items[spec.prop].push(piece)
        walls.push({ ax: x0, az: z0, bx: x1, bz: z1, y: min(y0, y1), top: line.h, r: spec.r, give: spec.give, keep: spec.keep, kind, piece })
      }
    }
  }

  // One of each kind of thing per stretch of street: the map often has a node on each carriageway
  // or several for one gateway.
  const done = []
  const near = (kind, e, x, z, d) => done.some((o) => o.kind === kind && o.e === e && hypot(o.x - x, o.z - z) < d)
  for (const pt of decoded.points) {
    if (CALMING[pt.kind]) {
      // Across the street it is mapped on, kerb to kerb, following the ground. Not on a freeway (a
      // mapping slip), and only on ground-level streets: never a bridge, tunnel or lifted way.
      const level = (e) => drivable(e) && !(e.flags & (F.bridge | F.tunnel))
      const r = city.nearestRoad?.(pt.x, pt.z, 6, (e) => level(e) && (pt.kind === 'rumble' || e.kind > 0))
      if (!r || r.d > r.e.width / 2 + 0.5 || r.lift > 0.3) continue
      // South African mappers tag the ordinary street hump 'bump', the local word for it (60 of 63 in
      // a sample were on public streets). There it is the round-top kind: the guideline keeps the
      // short bump to private property, so it stays in car parks and on estate and service roads.
      const kind = pt.kind === 'bump' && r.e.kind < 8 ? 'hump' : pt.kind, spec = CALMING[kind]
      if (near(kind, r.e, r.x, r.z, spec.len + 1)) continue
      done.push({ kind, e: r.e, x: r.x, z: r.z })
      const w = r.e.width - 2 * GAP, fx = sin(r.h), fz = -cos(r.h), rx = cos(r.h), rz = sin(r.h), L = spec.len
      const y = ground(r.x, r.z)
      const yF = ground(r.x + (fx * L) / 2, r.z + (fz * L) / 2), yB = ground(r.x - (fx * L) / 2, r.z - (fz * L) / 2)
      const yR = ground(r.x + (rx * w) / 2, r.z + (rz * w) / 2), yL = ground(r.x - (rx * w) / 2, r.z - (rz * w) / 2)
      // x across the road (the model is 1 m wide), z along it pointing back, y their normal: a proper
      // rotation, tilted with the street's slope both ways.
      const X = [rx * w, yR - yL, rz * w], zl = hypot(L, yF - yB), Z = [(-fx * L) / zl, -(yF - yB) / zl, (-fz * L) / zl]
      let Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]]
      const yl = hypot(...Y) || 1
      Y = Y.map((v) => v / yl)
      items[kind].push({ x: r.x, z: r.z, m: [...X, 0, ...Y, 0, ...Z, 0, r.x, y, r.z, 1] })
      humps.push({ x: r.x, y, z: r.z, h: r.h, w, kind, len: L, fx, fz, rx, rz })
      continue
    }
    if (pt.kind === 'fuel') {
      fuel(pt)
      continue
    }
    if (pt.kind === 'railcross') {
      // A post on the left kerb of each approach, 5 m before the crossing point, its crossbuck to the
      // traffic coming.
      const level = (e) => drivable(e) && !(e.flags & (F.bridge | F.tunnel))
      const r = city.nearestRoad?.(pt.x, pt.z, 8, level)
      if (!r || r.d > r.e.width / 2 + 1 || near('railcross', r.e, r.x, r.z, 15)) continue
      done.push({ kind: 'railcross', e: r.e, x: r.x, z: r.z })
      const w = r.e.width / 2, fx = sin(r.h), fz = -cos(r.h), lx = -cos(r.h), lz = -sin(r.h)
      const crossing = { x: r.x, z: r.z, h: r.h, posts: [], a: 0 }
      for (const s of [1, -1]) {
        const x = r.x - fx * s * 5 + lx * s * (w + 0.6), z = r.z - fz * s * 5 + lz * s * (w + 0.6)
        const o = city.nearestRoad(x, z, 20, drivable)
        if (o && o.d < o.e.width / 2 + 0.4) continue
        const y = ground(x, z)
        const m = stand(x, y, z, -fx * s, -fz * s)
        items.railcross.push({ x, z, m })
        crossing.posts.push(m)
        blocks.push({ x, y, z, r: 0.3, kind: 'railcross' })
      }
      if (crossing.posts.length) crossings.push(crossing)
      continue
    }
    if (pt.kind === 'stop' || pt.kind === 'busstop' || pt.kind === 'shelter') {
      stop(pt)
      continue
    }
    if (pt.kind === 'mast') {
      mast(pt)
      continue
    }
    if (pt.kind === 'bollard' || pt.kind === 'block') {
      const y = ground(pt.x, pt.z)
      const r = city.nearestRoad?.(pt.x, pt.z, 12, drivable)
      // One standing in a street the city drives would stand in its traffic: left out.
      if (r && r.d < r.e.width / 2 + 0.3) continue
      const h = r ? r.h + PI / 2 : 0
      items[pt.kind].push({ x: pt.x, z: pt.z, m: stand(pt.x, y, pt.z, sin(h), -cos(h)) })
      blocks.push({ x: pt.x, y, z: pt.z, r: pt.kind === 'block' ? 0.55 : 0.1, kind: pt.kind })
      continue
    }
    if (pt.kind === 'boom' || pt.kind === 'roadgate') {
      // Only where the gate is on a street the city drives: at an estate entrance, beside the kerb.
      const r = city.nearestRoad?.(pt.x, pt.z, 14, drivable)
      if (!r || r.d > r.e.width / 2 + 1.5 || near(pt.kind, r.e, r.x, r.z, 6)) continue
      done.push({ kind: pt.kind, e: r.e, x: r.x, z: r.z })
      const w = r.e.width / 2, lx = -cos(r.h), lz = -sin(r.h)
      // Estate entrances often map the way in and the way out as two streets side by side: nothing
      // goes on the other one.
      const free = (x, z, pad) => {
        const o = city.nearestRoad(x, z, 20, (e) => drivable(e) && e !== r.e)
        return !o || o.d > o.e.width / 2 + pad
      }
      if (pt.kind === 'boom') {
        // The cabinet on the left kerb, or the right one if the left is taken, its face to the road,
        // the arm raised.
        const side = [1, -1].find((s) => free(r.x + lx * s * (w + 0.5), r.z + lz * s * (w + 0.5), 0.5))
        if (side === undefined) continue
        const x = r.x + lx * side * (w + 0.5), z = r.z + lz * side * (w + 0.5), y = ground(x, z)
        items.boom.push({ x, z, m: stand(x, y, z, -lx * side, -lz * side) })
        blocks.push({ x, y, z, r: 0.3, kind: 'boom' })
      } else {
        // Brick pillars either side, and the gate slid open behind the left one, along the wall line.
        for (const s of [1, -1]) {
          const x = r.x + lx * s * (w + 0.35), z = r.z + lz * s * (w + 0.35), y = ground(x, z)
          if (!free(x, z, 0.4)) continue
          items.pillar.push({ x, z, m: stand(x, y, z, sin(r.h), -cos(r.h)) })
          blocks.push({ x, y, z, r: 0.32, kind: 'pillar' })
        }
        const a = w + 0.6, b = a + 4
        const x0 = r.x + lx * a, z0 = r.z + lz * a, x1 = r.x + lx * b, z1 = r.z + lz * b
        if (free(x0, z0, 0.2) && free(x1, z1, 0.2) && free((x0 + x1) / 2, (z0 + z1) / 2, 0.2))
          items.gate.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, m: runMatrix(x0, ground(x0, z0), z0, x1, ground(x1, z1), z1, 4, 1) })
      }
      continue
    }
    if (pt.kind === 'plaza') {
      const r = city.nearestRoad?.(pt.x, pt.z, 60, (e) => drivable(e) && e.kind <= 3)
      if (!r || near('plaza', r.e, r.x, r.z, 60)) continue
      done.push({ kind: 'plaza', e: r.e, x: r.x, z: r.z })
      const w = r.e.width, lanes = max(1, r.e.lanes || round(w / 3.5)), fx = sin(r.h), fz = -cos(r.h), rx = cos(r.h), rz = sin(r.h)
      // An island on each lane line, and one outside each edge. Narrow lanes keep only the outer two.
      const lane = w / lanes, offs = []
      offs.push(-w / 2 - BOOTH.wide / 2 - 0.2, w / 2 + BOOTH.wide / 2 + 0.2)
      if (lane >= 3.2) for (let i = 1; i < lanes; i++) offs.push(-w / 2 + i * lane)
      for (const o of offs) {
        const x = r.x + rx * o, z = r.z + rz * o, y = ground(x, z)
        items.booth.push({ x, z, m: stand(x, y, z, rx, rz) })
        const half = BOOTH.long / 2 - 0.6
        walls.push({ ax: x - fx * half, az: z - fz * half, bx: x + fx * half, bz: z + fz * half, y, top: 2.6, r: BOOTH.wide / 2, give: Infinity, keep: 1, kind: 'booth' })
      }
      const y = r.y, cover = roofed(city, r.x, r.z)
      tolls.push({ kind: 'plaza', name: pt.name, x: r.x, y, z: r.z, h: r.h, width: w, lanes, offs: offs.sort((a, b) => a - b), oneway: !!(r.e.flags & F.oneway), roofed: cover })
      items.canopy.push({ x: r.x, z: r.z, m: stand(r.x, y, r.z, fx, fz, (w + 2 * BOOTH.wide + 0.8) / CANOPY_W) })
      continue
    }
    if (pt.kind === 'tollgantry') {
      // A gantry over each carriageway of the freeway at the mapped site. Where the two run close,
      // they share a leg on the median.
      const main = (e) => e.kind === 0 && !(e.flags & F.link)
      const r = city.nearestRoad?.(pt.x, pt.z, 70, main)
      if (!r) continue
      const w = r.e.width / 2, rx = cos(r.h), rz = sin(r.h)
      const o = city.nearestRoad(r.x + rx * (w + 7), r.z + rz * (w + 7), 35, (e) => e !== r.e && main(e))
      const across = o ? (o.x - r.x) * rx + (o.z - r.z) * rz : 0
      const partner = o && sin(r.h) * sin(o.h) + cos(r.h) * cos(o.h) < -0.8 && across > 4 ? o : null
      const gap = partner ? across - w - partner.e.width / 2 : 0
      for (const q of partner ? [r, partner] : [r]) {
        if (near('tollgantry', q.e, q.x, q.z, 80)) continue
        done.push({ kind: 'tollgantry', e: q.e, x: q.x, z: q.z })
        const half = q.e.width / 2, qx = cos(q.h), qz = sin(q.h)
        // Lateral offsets of the legs, right of q's heading positive. The median leg is halfway across
        // the median; the outer one on the shoulder, or at the edge if another road is there.
        const median = partner ? half + max(0, gap) / 2 : half + 1.5
        let outer = -(half + 1.5)
        const others = (e) => drivable(e) && e !== q.e && e !== partner?.e && e !== r.e
        const taken = (off, pad) => {
          const o = city.nearestRoad(q.x + qx * off, q.z + qz * off, 20, others)
          return o && o.d < o.e.width / 2 + pad ? o : null
        }
        const other = taken(outer, 0.3)
        if (other) {
          // A slip road alongside: close in to the edge if that clears it, else span it too, as the
          // gantries do where a ramp runs beside the freeway.
          if (!taken(-(half + 0.5), 0.6)) outer = -(half + 0.5)
          else {
            const across = (other.x - q.x) * qx + (other.z - q.z) * qz, far = across - other.e.width / 2 - 1.5
            if (far < -(half + 1.5) && far > -(half + 20) && !taken(far, 0.6)) outer = far
            else outer = -(half + 0.5)
          }
        }
        const mid = (median + outer) / 2, span = median - outer, x = q.x + qx * mid, z = q.z + qz * mid
        // The readers face the traffic coming towards the gantry.
        items.tollgantry.push({ x, z, m: stand(x, q.y, z, -sin(q.h), cos(q.h), span / TOLL_SPAN) })
        tolls.push({ kind: 'gantry', name: pt.name, x, y: q.y, z, h: q.h, span, off: -mid, width: q.e.width, lanes: max(1, q.e.lanes || round(q.e.width / 3.5)) })
        for (const off of [median, outer]) blocks.push({ x: q.x + qx * off, y: q.y, z: q.z + qz * off, r: 0.5, kind: 'tollgantry' })
      }
    }
  }
  return { items, walls, blocks, humps, crossings, tolls }

  // A bus stop on the kerb of the public road nearest its mapped point, on the point's side (the left
  // where it is mapped on the road itself). A shelter where the map says so; where it says nothing,
  // on about a third of the main roads and an eighth of the side streets. A pole where there is no
  // room, or none is wanted.
  function stop(pt) {
    const pub = (e) => drivable(e) && e.kind >= 1 && e.kind <= 7 && !(e.flags & (F.bridge | F.tunnel))
    const r = city.nearestRoad?.(pt.x, pt.z, 25, pub)
    if (!r || done.some((o) => o.kind === 'stop' && hypot(o.x - r.x, o.z - r.z) < 15)) return
    done.push({ kind: 'stop', e: r.e, x: r.x, z: r.z })
    const fx = sin(r.h), fz = -cos(r.h), w = r.e.width / 2
    let nx = -cos(r.h), nz = -sin(r.h)
    if ((pt.x - r.x) * nx + (pt.z - r.z) * nz < -0.5) [nx, nz] = [-nx, -nz]
    const u = hash(round(pt.x), round(pt.z), 17) / 4294967296
    const want = pt.kind === 'shelter' || (pt.kind === 'stop' && u < (r.e.kind <= 4 ? 0.35 : 0.12))
    const clear = (x, z, gap) => {
      if (city.inBuilding?.(x, z)) return false
      const o = city.nearestRoad(x, z, 20, drivable)
      return !o || o.d >= o.e.width / 2 + gap
    }
    let along = null
    if (want)
      for (const a of [0, 4, -4, 8, -8]) {
        const cx = r.x + fx * a + nx * (w + 2.1), cz = r.z + fz * a + nz * (w + 2.1)
        const ok = [-1.9, 0, 1.9].every((k) => [-0.7, 0.7].every((j) => clear(cx + fx * k + nx * j, cz + fz * k + nz * j, 0.3)))
        if (!ok) continue
        const y = ground(cx, cz)
        // Its open front (the model's +z) to the road, its length along it.
        items.shelter.push({ x: cx, z: cz, m: stand(cx, y, cz, -nx, -nz) })
        for (const k of [-1.3, 0, 1.3]) blocks.push({ x: cx + fx * k + nx * 0.1, y, z: cz + fz * k + nz * 0.1, r: 0.75, kind: 'shelter' })
        along = a
        break
      }
    // The pole at the kerb, at the shelter's end where there is one.
    for (const a of along === null ? [0, 3, -3] : [along + 2.6, along - 2.6]) {
      const x = r.x + fx * a + nx * (w + 0.6), z = r.z + fz * a + nz * (w + 0.6)
      if (!clear(x, z, 0.4)) continue
      const y = ground(x, z)
      // The plate stands out along the kerb, read by the driver coming.
      items.busstop.push({ x, z, m: stand(x, y, z, nx, nz) })
      blocks.push({ x, y, z, r: 0.1, kind: 'busstop' })
      break
    }
  }

  // A radio or cell mast where mapped, moved off a street if it would stand on one. The map's
  // build and height where tagged; otherwise a lattice tower, a monopole or (in a fifth of them) a
  // monopole dressed as a palm. Not where a building stands: a tall tower is drawn by the map pack.
  function mast(pt) {
    if (done.some((o) => o.kind === 'mast' && hypot(o.x - pt.x, o.z - pt.z) < 15)) return
    const u = hash(round(pt.x), round(pt.z), 29) / 4294967296
    const model = pt.build === 1 ? 'mastlattice' : pt.build === 2 ? (u < 0.3 ? 'mastpalm' : 'mastpole') : u < 0.45 ? 'mastlattice' : u < 0.8 ? 'mastpole' : 'mastpalm'
    const foot = MAST_FOOT[model]
    let x = pt.x, z = pt.z
    for (let i = 0; i < 3; i++) {
      const r = city.nearestRoad?.(x, z, 30, drivable)
      if (!r || r.d >= r.e.width / 2 + foot + 1.5) break
      let nx = x - r.x, nz = z - r.z, d = hypot(nx, nz)
      if (d < 0.05) [nx, nz, d] = [-cos(r.h), -sin(r.h), 1]
      x = r.x + (nx / d) * (r.e.width / 2 + foot + 2)
      z = r.z + (nz / d) * (r.e.width / 2 + foot + 2)
    }
    const r = city.nearestRoad?.(x, z, 30, drivable)
    if ((r && r.d < r.e.width / 2 + foot + 1) || city.inBuilding?.(x, z) || city.inBuilding?.(x + 3.2, z)) return
    done.push({ kind: 'mast', x: pt.x, z: pt.z })
    const y = ground(x, z), s = pt.h >= 8 ? pt.h / MASTS[model] : 1
    const m = stand(x, y, z, 0, 1)
    for (const k of [4, 5, 6]) m[k] *= s
    items[model].push({ x, z, m })
    blocks.push({ x, y, z, r: foot, kind: 'mast' })
    // The cabinet: Blender y 0.5 is game z -0.5.
    blocks.push({ x: x + 3.2, y, z: z - 0.5, r: 0.7, kind: 'mast' })
  }

  // A filling station by the public road nearest its mapped point: the price sign at the kerb, and
  //   - under a canopy the map already has (an OSM building=roof over the point), pump islands only;
  //   - where a low machine-traced outline covers the point (likely the canopy, traced), the sign only;
  //   - otherwise the canopy over its islands, set back from the road and clear of buildings and side
  //     streets, between the road and the shop where the point is in the shop.
  function fuel(pt) {
    const pub = (e) => drivable(e) && e.kind >= 1 && e.kind <= 7 && !(e.flags & (F.bridge | F.tunnel))
    const r = city.nearestRoad?.(pt.x, pt.z, 80, pub)
    if (!r || done.some((o) => o.kind === 'fuel' && hypot(o.x - pt.x, o.z - pt.z) < 45)) return
    done.push({ kind: 'fuel', e: r.e, x: pt.x, z: pt.z })
    const scheme = (hash(round(pt.x), round(pt.z)) % 3) + 1
    const fx = sin(r.h), fz = -cos(r.h), w = r.e.width / 2
    let nx = pt.x - r.x, nz = pt.z - r.z, d = hypot(nx, nz)
    if (d < 0.5) [nx, nz, d] = [-cos(r.h), -sin(r.h), 1]
    nx /= d
    nz /= d
    // Inside a building, or on a street (its own too: it may bend), r clear of the kerb.
    const blocked = (x, z, roads, r = 0.5) => {
      if (city.inBuilding?.(x, z)) return true
      const o = city.nearestRoad(x, z, 25, roads)
      return !!o && o.d < o.e.width / 2 + r
    }
    // An island is fine beside a mapped forecourt driveway (they run between the islands), not on
    // the line a car drives along it, nor on a street.
    const inWay = (x, z) => {
      const o = city.nearestRoad(x, z, 25, drivable)
      return !!o && (o.d < 0.65 + 1.0 || (o.e.kind < 8 && o.d < o.e.width / 2 + 0.7))
    }
    const L = FUEL.long, D = FUEL.deep
    const there = city.inBuilding?.(pt.x, pt.z)
    const roofed = there && !there.made && there.kind === ROOF
    const traced = there && !there.made && there.src >= 4 && there.h <= 9
    let at = null
    if (roofed) {
      // Islands under the mapped canopy, along its longest side, two rows where it is deep enough.
      const q = there.pts, n = q.length / 2
      let cx = 0, cz = 0, best = 0, ax = 1, az = 0
      for (let i = 0; i < n; i++) {
        cx += q[2 * i] / n
        cz += q[2 * i + 1] / n
        const j = (i + 1) % n, l = hypot(q[2 * j] - q[2 * i], q[2 * j + 1] - q[2 * i + 1])
        if (l > best) [best, ax, az] = [l, (q[2 * j] - q[2 * i]) / l, (q[2 * j + 1] - q[2 * i + 1]) / l]
      }
      let deep = 0
      for (let i = 0; i < n; i++) deep = max(deep, abs((q[2 * i] - cx) * -az + (q[2 * i + 1] - cz) * ax))
      const rows = deep >= 4.5 ? [-2.8, 2.8] : [0], cols = best >= 18 ? [-6, 6] : [0]
      const y = there.g
      for (const u of cols)
        for (const v of rows) {
          const x = cx + ax * u - az * v, z = cz + az * u + ax * v
          const ends = [-1.8, 0, 1.8].map((k) => [x + ax * k, z + az * k])
          if (city.inBuilding(x, z) !== there || ends.some(([ex, ez]) => inWay(ex, ez))) continue
          items.pumps.push({ x, z, m: stand(x, y, z, -az, ax) })
          for (const [ex, ez] of ends) blocks.push({ x: ex, y, z: ez, r: 0.65, kind: 'fuel' })
        }
      at = { along: (cx - r.x) * fx + (cz - r.z) * fz }
    } else if (!traced) {
      // The first place clear of buildings and streets whose islands keep off the mapped driveways.
      const near = w + 3 + D / 2
      const isles = (cx, cz) => FUEL.islands.flatMap(([ix, iz]) => [-1, 0, 1].map((k) => {
        const u = ix + k * (FUEL.island[0] / 2 - 0.65)
        return [cx + fx * u - fz * iz, cz + fz * u + fx * iz]
      }))
      search: for (const back of [min(max(d, near), near + 12), near, near + 6, near + 12])
        for (const along of [0, 8, -8, 16, -16]) {
          const cx = r.x + fx * along + nx * back, cz = r.z + fz * along + nz * back
          for (let i = -2; i <= 2; i++)
            for (let j = -1; j <= 1; j++) if (blocked(cx + fx * (i * (L / 2 - 0.5)) / 2 + nx * j * (D / 2 - 0.5), cz + fz * (i * (L / 2 - 0.5)) / 2 + nz * j * (D / 2 - 0.5), pub)) continue search
          if (isles(cx, cz).some(([x, z]) => inWay(x, z))) continue
          at = { x: cx, z: cz, along }
          break search
        }
      if (at) {
        const y = ground(at.x, at.z)
        // Its x along the road, z across it.
        items['forecourt' + scheme].push({ x: at.x, z: at.z, m: stand(at.x, y, at.z, -fz, fx) })
        for (const [x, z] of isles(at.x, at.z)) blocks.push({ x, y, z, r: 0.65, kind: 'fuel' })
      }
    }
    // The sign: at the kerb beyond the forecourt's end, clear of its driveways.
    const along = (at?.along ?? 0) + L / 2 + 2
    for (const s of [1, -1]) {
      const x = r.x + fx * along * s + nx * (w + 1.6), z = r.z + fz * along * s + nz * (w + 1.6)
      if (blocked(x, z, drivable, 1.0)) continue
      const y = ground(x, z)
      items['totem' + scheme].push({ x, z, m: stand(x, y, z, fx, fz) })
      for (const k of [-0.5, 0.5]) blocks.push({ x: x + nx * k, y, z: z + nz * k, r: 0.4, kind: 'totem' })
      break
    }
  }
}

// ---- drawing -----------------------------------------------------------------------------------
// Stand-ins in the vertex format of the pack, for Node and for before the pack arrives.
function shape(name, parts) {
  const position = [], normal = [], paint = []
  for (const [g, colour, kind = 0] of parts) {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.attributes.position, nn = flat.attributes.normal
    for (let i = 0; i < p.count; i++) {
      position.push(p.getX(i), p.getY(i), p.getZ(i))
      normal.push(nn.getX(i), nn.getY(i), nn.getZ(i))
      paint.push(round(sqrt(colour[0]) * 255), round(sqrt(colour[1]) * 255), round(sqrt(colour[2]) * 255), round((kind / 7) * 255))
    }
    if (flat !== g) flat.dispose()
    g.dispose()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.name = name
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(paint), 4, true))
  return geometry
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const DARK = [0.11, 0.115, 0.12], GREY = [0.5, 0.51, 0.5], GREEN = [0.09, 0.2, 0.06]
const STANDIN = {
  palisade: () => shape('palisade', [[box(2.75, 1.8, 0.05, 0, 0.9), DARK]]),
  mesh: () => shape('mesh', [[box(2.75, 1.5, 0.02, 0, 0.75), DARK, 3], [box(0.08, 1.85, 0.06, -1.375, 0.92), DARK]]),
  farm: () => shape('farm', [[box(0.04, 1.25, 0.04, -1.5, 0.62), DARK], [box(3, 0.01, 0.01, 0, 0.7), GREY]]),
  hedge: () => shape('hedge', [[box(2, 1.7, 0.8, 0, 0.85), GREEN]]),
  gate: () => shape('gate', [[box(4, 1.75, 0.04, 0, 0.88), DARK]]),
  pillar: () => shape('pillar', [[box(0.5, 2.1, 0.5, 0, 1.05), [0.42, 0.2, 0.12]]]),
  bollard: () => shape('bollard', [[box(0.13, 0.9, 0.13, 0, 0.45), DARK]]),
  block: () => shape('block', [[box(1.2, 0.6, 0.6, 0, 0.3), [0.33, 0.32, 0.3]]]),
  boom: () => shape('boom', [[box(0.38, 1, 0.32, 0, 0.5), GREY], [box(0.06, 4.2, 0.09, 0.12, 3.1, 0.18), [0.85, 0.85, 0.83]]]),
  booth: () => shape('booth', [[box(16, 0.2, 1.2, 0, 0.1), [0.33, 0.32, 0.3]], [box(2.2, 2.4, 1, 0, 1.4), [0.7, 0.7, 0.68]]]),
  canopy: () => shape('canopy', [[box(4.7, 0.7, 12, 0, 5.95), [0.7, 0.71, 0.7]]]),
  tollgantry: () => shape('tollgantry', [[box(0.6, 7.8, 0.8, -10, 3.9), GREY], [box(0.6, 7.8, 0.8, 10, 3.9), GREY], [box(20.6, 1.5, 1, 0, 7.35), GREY]]),
  guardrail: () => shape('guardrail', [[box(4, 0.31, 0.1, 0, 0.6), [0.25, 0.27, 0.28]]]),
  jersey: () => shape('jersey', [[box(4, 0.9, 0.5, 0, 0.45), [0.3, 0.29, 0.27]]]),
  hump: () => shape('hump', [[box(1, 0.08, 2.4, 0, 0.03), [0.12, 0.12, 0.125]]]),
  bump: () => shape('bump', [[box(1, 0.06, 0.4, 0, 0.0), [0.85, 0.66, 0.05]]]),
  table: () => shape('table', [[box(1, 0.1, 3.6, 0, 0.02), [0.12, 0.12, 0.125]]]),
  rumble: () => shape('rumble', [[box(1, 0.012, 2.8, 0, 0.0), [0.62, 0.62, 0.6]]]),
  delta: () => shape('delta', [[box(1.2, 36, 1.2, 0, 18), GREY], [box(24, 0.6, 1.8, 0, 24.5), GREY]]),
  guyedv: () => shape('guyedv', [[box(18, 0.8, 0.8, 0, 30), GREY], [box(0.8, 30, 0.8, 0, 15), GREY]]),
  lattice: () => shape('lattice', [[box(1, 28.5, 1, 0, 14.2), GREY], [box(10, 0.3, 0.3, 0, 21), GREY]]),
  monopole: () => shape('monopole', [[box(0.6, 25, 0.6, 0, 12.5), GREY], [box(5.6, 0.2, 0.2, 0, 17.5), GREY]]),
  hframe: () => shape('hframe', [[box(0.35, 16, 0.35, -2.5, 8), DARK], [box(0.35, 16, 0.35, 2.5, 8), DARK], [box(10.4, 0.3, 0.3, 0, 14), DARK]]),
  pole: () => shape('pole', [[box(0.25, 11, 0.25, 0, 5.5), GREY], [box(2.4, 0.1, 0.1, 0, 10.2), DARK]]),
  portal: () => shape('portal', [[box(0.6, 12, 0.6, -5, 6), GREY], [box(0.6, 12, 0.6, 5, 6), GREY], [box(12, 0.4, 0.6, 0, 12), GREY]]),
  transformer: () => shape('transformer', [[box(3.6, 3, 2.4, 0, 1.6), [0.33, 0.36, 0.33]]]),
  forecourt1: () => shape('forecourt1', [[box(24, 1, 12, 0, 6.1), [0.0, 0.5, 0.52]]]),
  forecourt2: () => shape('forecourt2', [[box(24, 1, 12, 0, 6.1), [0.42, 0.08, 0.32]]]),
  forecourt3: () => shape('forecourt3', [[box(24, 1, 12, 0, 6.1), [0.95, 0.58, 0.05]]]),
  totem1: () => shape('totem1', [[box(1.8, 7, 0.5, 0, 3.5), [0.0, 0.5, 0.52]]]),
  totem2: () => shape('totem2', [[box(1.8, 7, 0.5, 0, 3.5), [0.42, 0.08, 0.32]]]),
  totem3: () => shape('totem3', [[box(1.8, 7, 0.5, 0, 3.5), [0.95, 0.58, 0.05]]]),
  pumps: () => shape('pumps', [[box(5, 0.16, 1.2, 0, 0.08), [0.33, 0.32, 0.3]], [box(0.9, 1.8, 0.5, -1.4, 1.06), [0.85, 0.85, 0.83]], [box(0.9, 1.8, 0.5, 1.4, 1.06), [0.85, 0.85, 0.83]]]),
  busstop: () => shape('busstop', [[box(0.08, 2.8, 0.08, 0, 1.4), [0.2, 0.22, 0.24]], [box(0.5, 0.62, 0.04, 0.27, 2.45), [0.82, 0.83, 0.8]]]),
  shelter: () => shape('shelter', [[box(4, 0.1, 1.6, 0, 2.4), [0.55, 0.57, 0.58]], [box(4, 2.2, 0.05, 0, 1.1, -0.75), [0.06, 0.08, 0.09]]]),
  mastlattice: () => shape('mastlattice', [[box(1.2, 30, 1.2, 0, 15), [0.42, 0.44, 0.45]]]),
  mastpole: () => shape('mastpole', [[box(0.6, 25, 0.6, 0, 12.5), [0.42, 0.44, 0.45]]]),
  mastpalm: () => shape('mastpalm', [[box(0.6, 20, 0.6, 0, 10), [0.36, 0.27, 0.18]], [box(8, 1.5, 8, 0, 20.5), [0.16, 0.3, 0.12]]]),
  speedcam: () => shape('speedcam', [[box(0.13, 3.7, 0.13, 0, 1.85), GREY], [box(0.46, 0.48, 0.62, 0, 3.95, -0.04), [0.55, 0.56, 0.55]], [box(0.2, 0.16, 0.02, -0.09, 3.99, 0.28), DARK]]),
  camsign: () => shape('camsign', [[box(0.08, 2.8, 0.08, 0, 1.4, -0.04), GREY], [box(0.9, 0.9, 0.03, 0, 2.25, 0.02), [0.85, 0.85, 0.83]]]),
  catmast: () => shape('catmast', [[box(0.25, 7.6, 0.25, 0, 3.8), [0.42, 0.44, 0.45]], [box(3.2, 0.1, 0.1, 1.5, 6.7), [0.42, 0.44, 0.45]]]),
  railcross: () => shape('railcross', [[box(0.16, 4, 0.16, 0, 2), [0.85, 0.85, 0.83]], [box(1.3, 0.22, 0.05, 0, 3.1), [0.85, 0.85, 0.83]]]),
  railboom: () => shape('railboom', [[box(0.1, 4.5, 0.12, 0, 2.25), [0.75, 0.06, 0.04]]]),
  raillamp: () => shape('raillamp', [[box(0.18, 0.18, 0.02, 0, 0, 0.01), [1, 0.09, 0.05], 5]]),
}
// Level crossings: the boom's pivot on its post, the lamps, and how the boom moves (s).
export const CROSSING = { pivot: [0.32, 1.3, 0], lamps: [[-0.3, 2.45, 0.2], [0.3, 2.45, 0.2]], warn: 300, swing: 4, flash: 0.5 }
// Three draws for each prop: its body, its see-through mesh (faces of kind 3), and its lamps and
// reflectors (kind 4 and up), which glow by themselves.
function split(geometry) {
  const paint = geometry.attributes.paint, index = geometry.index ? geometry.index.array : null
  const count = index ? index.length : geometry.attributes.position.count
  const parts = [[], [], []]
  for (let i = 0; i < count; i += 3) {
    const a = index ? index[i] : i, kind = round((paint.array[4 * a + 3] / 255) * 7)
    parts[kind >= 4 ? 2 : kind === 3 ? 1 : 0].push(...(index ? [index[i], index[i + 1], index[i + 2]] : [i, i + 1, i + 2]))
  }
  const colour = new Float32Array(paint.count * 3)
  for (let i = 0; i < paint.count; i++) for (let k = 0; k < 3; k++) colour[3 * i + k] = (paint.array[4 * i + k] / 255) ** 2
  return parts.map((list) => {
    if (!list.length) return null
    const g = new THREE.BufferGeometry()
    g.name = geometry.name
    g.setAttribute('position', geometry.attributes.position)
    g.setAttribute('normal', geometry.attributes.normal)
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3))
    g.setIndex(list)
    return g
  })
}

export function createBarriers({ scene = null, low = false, stamp = '', base, data = null, power = null, cameras = null, load = typeof document !== 'undefined' } = {}) {
  const group = new THREE.Group()
  group.name = 'barriers'
  scene?.add(group)
  // Fence pales and gate bars are single faces: both sides are drawn.
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide })
  const veilMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
  const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x23272b, transparent: true, opacity: 0.85 })
  const materials = [material, veilMaterial, glowMaterial, wireMaterial]
  const slots = {}
  const reachOf = (k) => SHOW[k][0] * (low ? 0.6 : 1)
  const capOf = (k) => (low ? SHOW[k][1] >> 1 : SHOW[k][1])
  function dress(name, geometry) {
    const old = slots[name]
    const parts = split(geometry)
    geometry.dispose()
    const meshes = []
    parts.forEach((g, i) => {
      if (!g) return
      const m = new THREE.InstancedMesh(g, materials[i], capOf(name))
      Object.assign(m, { name: 'barrier-' + name, frustumCulled: false, matrixAutoUpdate: false, count: 0 })
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.castShadow = !low && i === 0 && ['tollgantry', 'canopy', 'booth', 'boom'].includes(name)
      m.receiveShadow = i === 0
      group.add(m)
      meshes.push(m)
    })
    if (old) for (const m of old.meshes) { group.remove(m); m.geometry.dispose() }
    slots[name] = { meshes }
  }
  for (const name of PROPS) dress(name, STANDIN[name]())

  let file = data, lines = power, cams = cameras, gone = false, stale = true, lastX = 1e9, lastZ = 1e9, lastNight = NaN, totalCrossings = 0
  let tollVersion = 0 // goes up whenever a toll gantry or plaza comes or goes
  const tiles = new Map() // tile -> { city, decoded, plan }
  const down = new Set() // ids of pieces knocked flat, kept while the game runs
  const shown = Object.fromEntries(PROPS.map((k) => [k, 0]))
  const prevShown = Object.fromEntries(PROPS.map((k) => [k, -1]))
  const allCrossings = []
  function rebuildCrossings() {
    allCrossings.length = 0
    for (const { plan: p } of tiles.values()) {
      const cs = p.crossings
      if (cs) for (let i = 0; i < cs.length; i++) allCrossings.push(cs[i])
    }
    totalCrossings = allCrossings.length
  }

  // Walls, posts and every mapped line filed by 25 m cell, so a car asks about the few near it.
  const GRID = 25, grid = new Map()
  const cellKey = (cx, cz) => (cx + 1048576) * 2097152 + (cz + 1048576)
  function each(list, box, put) {
    for (const item of list) {
      const [x0, z0, x1, z1] = box(item)
      for (let cx = floor(x0 / GRID); cx <= floor(x1 / GRID); cx++) for (let cz = floor(z0 / GRID); cz <= floor(z1 / GRID); cz++) put(cellKey(cx, cz), item)
    }
  }
  function filing(entry, on) {
    const segs = entry.segs
    const lists = [['walls', entry.plan.walls, (w) => [min(w.ax, w.bx), min(w.az, w.bz), max(w.ax, w.bx), max(w.az, w.bz)]],
      ['blocks', entry.plan.blocks, (b) => [b.x - b.r, b.z - b.r, b.x + b.r, b.z + b.r]],
      ['lines', segs, (s) => [min(s[0], s[2]), min(s[1], s[3]), max(s[0], s[2]), max(s[1], s[3])]],
      ['humps', entry.plan.humps, (u) => { const r = max(u.w, u.len) / 2; return [u.x - r, u.z - r, u.x + r, u.z + r] }]]
    for (const [kind, list, bound] of lists)
      each(list, bound, (k, item) => {
        let c = grid.get(k)
        if (on) {
          if (!c) grid.set(k, (c = { walls: [], blocks: [], lines: [], humps: [] }))
          c[kind].push(item)
        } else if (c) {
          c[kind] = c[kind].filter((x) => x !== item)
          if (!c.walls.length && !c.blocks.length && !c.lines.length && !c.humps.length) grid.delete(k)
        }
      })
  }
  function decoded(tile) {
    return decode(file?.tiles?.[tile.id], tile, file?.names)
  }
  function add(tile, city) {
    if (gone || tiles.has(tile)) return
    const d = decoded(tile)
    // Every mapped wall and fence segment, for covers().
    const segs = []
    for (const line of d.lines) {
      if (line.kind === 'guardrail' || line.kind === 'jersey' || line.kind === 'bollard') continue
      for (let i = 0; i + 3 < line.pts.length; i += 2) segs.push([line.pts[i], line.pts[i + 1], line.pts[i + 2], line.pts[i + 3]])
    }
    const entry = { city, decoded: d, segs, plan: plan(tile, city, d, { down }), wires: null }
    tiles.set(tile, entry)
    if (entry.plan.tolls.length) tollVersion++
    filing(entry, true)
    // Power lines, and the contact wires over the railways the pack draws.
    if (lines && (lines.tiles?.[tile.id] || tile.lines?.some((l) => l.kind === 0))) powered(tile, city, entry)
    if (entry.plan.crossings?.length) rebuildCrossings()
    camerasNear(city)
    stale = true
  }
  // A speed camera is laid out once its tile is loaded, and again as the tiles under its boards come
  // in. Each is kept by the tiles it stands on, and dropped (to be laid out again) when one goes.
  const sites = new Map() // row index -> { plan, tiles: Set }
  const tileAt = (x, z) => {
    const tx = floor(x / TILE), ty = floor(-z / TILE)
    for (const t of tiles.keys()) if (t.tx === tx && t.ty === ty) return t
  }
  function camerasNear(city) {
    const rows = cams?.cameras
    if (!rows) return
    rows.forEach((row, i) => {
      const old = sites.get(i)
      if (old && !old.waiting) return
      const q = planCamera(row, city, (x, z) => !!tileAt(x, z))
      if (!q || (old && q.waiting >= old.waiting)) return
      const at = new Set([q.cam, ...q.signs].map((p) => tileAt(p.x, p.z)))
      if (at.has(undefined)) return
      if (old) filing({ plan: old.plan, segs: [] }, false)
      const p = { items: { speedcam: [q.cam], camsign: q.signs }, walls: [], blocks: q.blocks, humps: [] }
      for (const k of PROPS) p.items[k] ??= []
      sites.set(i, { plan: p, tiles: at, waiting: q.waiting })
      filing({ plan: p, segs: [] }, true)
      stale = true
    })
  }
  // The tile's power lines: pylons and transformers join its props and blocks, the conductors are
  // one line mesh, and a substation yard with no mapped fence along a side gets a palisade there.
  function powered(tile, city, entry) {
    const q = planPower(tile, city, decodePower(lines.tiles?.[tile.id] ?? [], tile))
    const fences = []
    for (const ring of q.fences) {
      const n = ring.length / 2
      let run = []
      for (let i = 0; i <= n; i++) {
        const k = i % n, x = ring[2 * k], z = ring[2 * k + 1]
        if (run.length && covers(run[run.length - 2], run[run.length - 1], x, z, 3)) {
          if (run.length >= 4) fences.push(run)
          run = []
        }
        run.push(x, z)
      }
      if (run.length >= 4) fences.push(run)
    }
    const yard = plan(tile, city, { lines: fences.map((pts) => ({ kind: 'palisade', h: 2.4, look: -1, pts })), points: [] }, { down, prefix: 'p' })
    const extra = { items: {}, walls: yard.walls, blocks: q.blocks, humps: [] }
    for (const k of PROPS) {
      extra.items[k] = [...(q.items[k] ?? []), ...yard.items[k]]
      entry.plan.items[k].push(...extra.items[k])
    }
    entry.plan.walls.push(...yard.walls)
    entry.plan.blocks.push(...q.blocks)
    filing({ plan: extra, segs: [] }, true)
    if (q.wires.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(q.wires, 3))
      const mesh = new THREE.LineSegments(g, wireMaterial)
      Object.assign(mesh, { name: 'power-lines', frustumCulled: true, matrixAutoUpdate: false })
      g.computeBoundingSphere()
      group.add(mesh)
      entry.wires = mesh
    }
  }
  function remove(tile) {
    const entry = tiles.get(tile)
    if (!entry) return
    for (const [i, site] of sites)
      if (site.tiles.has(tile)) {
        filing({ plan: site.plan, segs: [] }, false)
        sites.delete(i)
      }
    filing(entry, false)
    if (entry.wires) {
      group.remove(entry.wires)
      entry.wires.geometry.dispose()
    }
    tiles.delete(tile)
    if (entry.plan.tolls.length) tollVersion++
    if (entry.plan.crossings?.length) rebuildCrossings()
    stale = true
  }
  function pieces(tile, city = tiles.get(tile)?.city) {
    return file ? masonry(decoded(tile), tile, city) : []
  }

  const ready = (async () => {
    if (!load) return !!file
    const jobs = [streetPack('barrier-props', base, stamp ? '?v=' + stamp : '').then((pack) => {
      for (const g of pack) {
        if (gone || !slots[g.name]) { g.dispose(); continue }
        dress(g.name, g)
      }
      stale = true
    })]
    // Tiles that came before a file: lay them out again.
    const again = () => {
      for (const [tile, entry] of [...tiles]) {
        remove(tile)
        add(tile, entry.city)
      }
    }
    const fetchJson = (name) => fetch(new URL('./map/' + name + (stamp ? '?v=' + stamp : ''), import.meta.url)).then((r) => (r.status === 200 ? r.json() : null))
    if (!file)
      jobs.push(fetchJson('barriers.json').then((json) => {
        if (gone || !json) return
        file = json
        again()
      }))
    if (!lines)
      jobs.push(fetchJson('power.json').then((json) => {
        if (gone || !json) return
        lines = json
        again()
      }))
    if (!cams)
      jobs.push(fetchJson('cameras.json').then((json) => {
        if (gone || !json) return
        cams = json
        for (const entry of tiles.values()) camerasNear(entry.city)
      }))
    await Promise.allSettled(jobs)
    return !!file
  })()

  const counts = Object.fromEntries(PROPS.map((k) => [k, 0]))
  function update({ x = 0, z = 0, night = 0, time = (globalThis.performance?.now?.() ?? Date.now()) / 1000 } = {}) {
    if (!(abs(night - lastNight) < 0.002)) {
      lastNight = night
      glowMaterial.color.setScalar(0.35 + 1.4 * night)
    }
    swing(x, z, time)
    const dx = x - lastX, dz = z - lastZ
    if (!stale && dx * dx + dz * dz < 900) return
    stale = false
    lastX = x
    lastZ = z
    for (let ki = 0; ki < PROPS.length; ki++) { const k = PROPS[ki]; shown[k] = 0; counts[k] = 0 }
    const fillFrom = (p) => {
      for (let ki = 0; ki < PROPS.length; ki++) {
        const k = PROPS[ki]
        if (MOVING.has(k) || (api.tollModels && TOLLS.has(k))) continue
        const list = p.items[k], { meshes } = slots[k], reach = reachOf(k), cap = capOf(k)
        counts[k] += list.length
        for (let i = 0, len = list.length; i < len; i++) {
          const it = list[i]
          if (shown[k] >= cap || abs(it.x - x) > reach || abs(it.z - z) > reach) continue
          const off = shown[k]++ * 16
          for (let mi = 0; mi < meshes.length; mi++) meshes[mi].instanceMatrix.array.set(it.m, off)
        }
      }
    }
    for (const entry of tiles.values()) fillFrom(entry.plan)
    for (const site of sites.values()) fillFrom(site.plan)
    for (let ki = 0; ki < PROPS.length; ki++) {
      const k = PROPS[ki]
      if (MOVING.has(k)) continue
      const c = shown[k]
      if (c === 0 && prevShown[k] === 0) continue
      prevShown[k] = c
      const meshes = slots[k].meshes
      for (let mi = 0; mi < meshes.length; mi++) {
        meshes[mi].count = c
        meshes[mi].instanceMatrix.needsUpdate = true
      }
    }
  }
  const MOVING = new Set(['railboom', 'raillamp']), TOLLS = new Set(['tollgantry', 'booth', 'canopy'])
  const CM = new THREE.Matrix4(), CT = new THREE.Matrix4(), CR = new THREE.Matrix4()
  let clockWas = null, booms = 0, lamps = 0
  function swing(x, z, t) {
    const dt = clockWas === null ? 0 : min(0.25, max(0, t - clockWas))
    clockWas = t
    if (totalCrossings === 0 && !booms && !lamps) return
    const reach = reachOf('railcross'), ask = api.trainNear
    const capB = capOf('railboom'), capL = capOf('raillamp')
    const boomMeshes = slots.railboom.meshes, lampMeshes = slots.raillamp.meshes
    let nb = 0, nl = 0
    const beat = floor(t / CROSSING.flash) % 2
    const pv = CROSSING.pivot, lm = CROSSING.lamps[beat]
    for (let ci = 0; ci < totalCrossings; ci++) {
      const c = allCrossings[ci]
      if (abs(c.x - x) > reach || abs(c.z - z) > reach) continue
      let train = false
      if (typeof ask === 'function') try { train = !!ask(c.x, c.z, CROSSING.warn) } catch { train = false }
      c.a = train ? min(1, c.a + dt / CROSSING.swing) : max(0, c.a - dt / CROSSING.swing)
      c.train = train
      const k = c.a * c.a * (3 - 2 * c.a), angle = (k * PI) / 2
      const posts = c.posts
      for (let pi = 0; pi < posts.length; pi++) {
        const m = posts[pi]
        if (nb < capB) {
          CM.fromArray(m).multiply(CT.makeTranslation(pv[0], pv[1], pv[2])).multiply(CR.makeRotationZ(-angle))
          for (let mi = 0; mi < boomMeshes.length; mi++) CM.toArray(boomMeshes[mi].instanceMatrix.array, nb * 16)
          nb++
        }
        if ((train || c.a > 0) && nl < capL) {
          CM.fromArray(m).multiply(CT.makeTranslation(lm[0], lm[1], lm[2]))
          for (let mi = 0; mi < lampMeshes.length; mi++) CM.toArray(lampMeshes[mi].instanceMatrix.array, nl * 16)
          nl++
        }
      }
    }
    if (nb || booms) for (let mi = 0; mi < boomMeshes.length; mi++) { boomMeshes[mi].count = nb; boomMeshes[mi].instanceMatrix.needsUpdate = true }
    if (nl || lamps) for (let mi = 0; mi < lampMeshes.length; mi++) { lampMeshes[mi].count = nl; lampMeshes[mi].instanceMatrix.needsUpdate = true }
    booms = nb
    lamps = nl
  }
  function crossings(x, z, reach = 200) {
    const out = []
    for (const { plan: p } of tiles.values())
      for (const c of p.crossings ?? [])
        if (abs(c.x - x) <= reach && abs(c.z - z) <= reach) out.push({ x: c.x, z: c.z, h: c.h, down: c.a > 0.5, train: !!c.train })
    return out
  }

  function gather(kind, x, z, reach, near) {
    const out = [], seen = new Set()
    for (let cx = floor((x - reach) / GRID); cx <= floor((x + reach) / GRID); cx++)
      for (let cz = floor((z - reach) / GRID); cz <= floor((z + reach) / GRID); cz++) {
        const c = grid.get(cellKey(cx, cz))
        if (c) for (const item of c[kind]) if (!seen.has(item) && near(item)) seen.add(item), out.push(item)
      }
    return out
  }
  const walls = (x, z, reach = 20) =>
    gather('walls', x, z, reach, (w) => !w.piece?.down && !(min(w.ax, w.bx) - reach > x || max(w.ax, w.bx) + reach < x || min(w.az, w.bz) - reach > z || max(w.az, w.bz) + reach < z))
  const lent = new Set()
  const blocks = (x, z, reach = 20) => {
    const out = gather('blocks', x, z, reach, (b) => abs(b.x - x) <= reach && abs(b.z - z) <= reach)
    for (const fn of lent) for (const b of fn(x, z, reach) ?? []) out.push(b)
    return out
  }
  const lend = (fn) => { lent.add(fn); return () => lent.delete(fn) }
  function shelters() {
    const out = []
    for (const [tile, entry] of tiles) entry.plan.items.shelter?.forEach((it, i) => out.push({ key: tile.id + ':' + i, m: it.m, x: it.x, z: it.z }))
    return out
  }

  // Whether a mapped wall or fence runs along the line from (x0, z0) to (x1, z1): its middle and
  // both ends within `pad` metres of one.
  function covers(x0, z0, x1, z1, pad = 4) {
    const probe = (x, z) => gather('lines', x, z, pad, () => true).some((s) => {
      const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz, t = l2 ? max(0, min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l2)) : 0
      return hypot(x - s[0] - dx * t, z - s[1] - dz * t) < pad
    })
    return probe((x0 + x1) / 2, (z0 + z1) / 2) && probe(x0, z0) && probe(x1, z1)
  }

  // Traffic calming under a point: each hump is filed in every cell it touches, so one cell holds
  // all that can cover the point.
  function riseAt(x, z) {
    const c = grid.get(cellKey(floor(x / GRID), floor(z / GRID)))
    if (!c || !c.humps.length) return 0
    let best = 0
    for (const u of c.humps) {
      const dx = x - u.x, dz = z - u.z
      if (abs(dx * u.rx + dz * u.rz) > u.w / 2) continue
      const v = calmingRise(u.kind, dx * u.fx + dz * u.fz)
      if (v > best) best = v
    }
    return best
  }
  // A car rests on both axles: the lift is the mean of the two, so a short bump lifts it half as
  // much, twice, and a long hump rolls under it.
  function rise(x, z, h) {
    if (h === undefined || h === null) return riseAt(x, z)
    const ax = sin(h) * AXLE, az = -cos(h) * AXLE
    return (riseAt(x + ax, z + az) + riseAt(x - ax, z - az)) / 2
  }
  const humps = (x, z, reach = 30) => gather('humps', x, z, reach, (u) => hypot(u.x - x, u.z - z) <= reach)

  // Keep a car out of the fences, gates, islands and posts here. Hits it hard enough and a fence,
  // hedge or gate gives way: the piece lies flat, stops blocking, and the car keeps most of its speed.
  function collide(c, radius = 0.9) {
    const hits = []
    for (const w of walls(c.x, c.z, radius + 1)) {
      if (c.y > w.y + w.top + 0.4 || c.y < w.y - 2.5) continue
      const sx = w.bx - w.ax, sz = w.bz - w.az, l2 = sx * sx + sz * sz
      const t = l2 ? max(0, min(1, ((c.x - w.ax) * sx + (c.z - w.az) * sz) / l2)) : 0
      const dx = c.x - (w.ax + sx * t), dz = c.z - (w.az + sz * t), d = hypot(dx, dz), reach = w.r + radius
      if (d > reach || d < 1e-4) continue
      const nx = dx / d, nz = dz / d, vn = c.vx * nx + c.vz * nz
      if (-vn > w.give && w.piece) {
        // It falls away from the car: s is the side of the line the car is not on.
        knock(w.piece, nx * (w.az - w.bz) + nz * (w.bx - w.ax) > 0 ? -1 : 1)
        c.vx *= w.keep
        c.vz *= w.keep
        hits.push({ kind: w.kind, speed: -vn, broke: true })
        continue
      }
      c.x += nx * (reach - d)
      c.z += nz * (reach - d)
      if (vn < 0) {
        c.vx -= 1.15 * vn * nx
        c.vz -= 1.15 * vn * nz
        hits.push({ kind: w.kind, speed: -vn, broke: false })
      }
    }
    for (const b of blocks(c.x, c.z, radius + 1)) {
      if (abs(b.y - c.y) > 3) continue
      const dx = c.x - b.x, dz = c.z - b.z, d = hypot(dx, dz), reach = b.r + radius
      if (d > reach || d < 1e-4) continue
      const nx = dx / d, nz = dz / d, vn = c.vx * nx + c.vz * nz
      c.x += nx * (reach - d)
      c.z += nz * (reach - d)
      if (vn < 0) {
        c.vx -= 1.2 * vn * nx
        c.vz -= 1.2 * vn * nz
        hits.push({ kind: b.kind, speed: -vn, broke: false })
      }
    }
    return hits
  }
  // Lay a piece flat, falling to side s of its line.
  function knock(piece, s) {
    if (piece.down) return
    piece.down = true
    piece.m = flatten(piece.up, s)
    down.add(piece.id)
    stale = true
  }

  function dispose() {
    gone = true
    for (const entry of tiles.values()) if (entry.wires) entry.wires.geometry.dispose()
    tiles.clear()
    sites.clear()
    grid.clear()
    lent.clear()
    allCrossings.length = 0
    totalCrossings = 0
    for (const k of PROPS) for (const m of slots[k].meshes) { m.geometry.dispose(); m.dispose?.() }
    for (const m of materials) m.dispose()
    scene?.remove(group)
  }
  // The speed cameras laid out now: [{ x, z, h, signs: [{ x, z, h }] }].
  const speedCameras = () => [...sites.values()].map(({ plan: p }) => ({ ...pick(p.items.speedcam[0]), signs: p.items.camsign.map(pick) }))
  const pick = ({ x, z, h }) => ({ x, z, h })
  let stationList = null
  const api = { group, add, remove, update, pieces, covers, collide, walls, blocks, lend, shelters, crossings, rise, humps, counts, speedCameras, ready, dispose, trainNear: null,
    // The toll gantries and plazas standing now, for tollgates.js; set tollModels once it draws them.
    tolls: () => [...tiles.values()].flatMap((e) => e.plan.tolls ?? []), tollVersion: () => tollVersion, tollModels: false, get loaded() { return !!file },
    // Every filling station in the province, { x, z }: the mapped points, whether their streets are loaded or not.
    get stations() { return (stationList ??= file ? stationsOf(file) : null) ?? [] },
    // The power lines file as it is on disk, once it is here: the substations are in it (gridwork.js).
    get powerLines() { return lines } }
  return api
}
