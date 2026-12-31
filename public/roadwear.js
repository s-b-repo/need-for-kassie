// What the streets of Gauteng are made of and how they have worn. Pure decisions and heights, no
// drawing: city.js and surfaces.js draw what is decided here, streetExtras.js digs the potholes, and
// world.js adds rise() to the ground under a car, so what is seen is what the wheels feel.
//
//   surfaceOf(e)          WORN grey tar, FRESH black tar, BRICK block paving, RAW (tar worn down to
//                         stone and soil) or GRAVEL (never tarred)
//   condition(e)          0 sound .. 1 ruined; one street keeps it for some 400 m
//   planHeaves(tile, city)   where the roots of a street tree lift the road: tile.heaves
//   heaveAt(h, x, z, out)    how high, how steep and how cracked the surface is there
//   createWear()          files heaves and potholes; rise(x, z, heading) is the road's height under a
//                         point, or under a car's four wheels, above or below the flat street
import { flags as F, along } from './roam.js'

const { floor, min, max, abs, hypot, sqrt, sin, cos, round, PI } = Math

// ---- hashing -----------------------------------------------------------------------------------
export const mix = (h, v) => {
  h = Math.imul(h ^ (v | 0), 0x9e3779b1)
  return (h ^ (h >>> 15)) >>> 0
}
export function seedOf(...values) {
  let h = 0x811c9dc5
  for (const v of values) h = mix(h, round(v))
  return h
}
export function textSeed(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
// Coordinates are whole decimetres in the map pack, so rounding them gives the same number on
// every machine.
export const edgeSeed = (e) => seedOf(e.pts[0] * 10, e.pts[1] * 10, e.pts[e.pts.length - 2] * 10, e.pts[e.pts.length - 1] * 10, e.kind)
// One street keeps one character for some 400 m, whichever of its pieces is asked.
export const streetSeed = (e) => (e.name ? mix(textSeed(e.name), seedOf(floor(e.pts[0] / 400), floor(e.pts[1] / 400))) : edgeSeed(e))

// ---- what a street is made of ------------------------------------------------------------------
export const WORN = 0, FRESH = 1, BRICK = 2, RAW = 3, GRAVEL = 4
export const SOUND = 0.3, BAD = 0.8 // condition: below SOUND no potholes, from BAD on many
export const condition = (e) => rng(streetSeed(e) ^ 0x51ed)()
export function surfaceOf(e) {
  if (e.flags & F.unpaved) return GRAVEL
  if (e.kind > 9 || e.lift || e.busOnly || e.flags & (F.bridge | F.tunnel)) return WORN
  // Freeways are resurfaced in long stretches, whatever their pieces are called.
  if (e.kind < 2 || e.flags & F.link) return rng(seedOf(e.pts[0] / 3000, e.pts[1] / 3000, 5))() < 0.45 ? FRESH : WORN
  const q = condition(e)
  if (q < SOUND) return e.kind >= 6 && q < 0.14 ? BRICK : FRESH
  return q >= BAD && e.kind >= 5 ? RAW : WORN
}
// The quieter streets have no yellow edge lines, and most have lost their centre line too.
export const unmarked = (e) => e.kind >= 7 || (e.kind >= 5 && surfaceOf(e) >= BRICK) || (e.kind === 6 && rng(streetSeed(e) ^ 0x3d11)() < 0.6)
// Grass and soil beside the tar instead of a paved footway.
export const bareVerge = (e) => (e.kind === 6 || e.kind === 7) && (surfaceOf(e) === RAW || (surfaceOf(e) === WORN && rng(streetSeed(e) ^ 0x7e26)() < 0.6))

// Pure surface tactile feedback (grip, rumble, dust) for HUD/wear/satnav consumers.
export function surfaceFeedback(e, { wet = 0, speed = 0 } = {}) {
  const s = e ? surfaceOf(e) : WORN
  const q = e ? condition(e) : 0.4
  const v = max(0, Number(speed) || 0)
  const damp = max(0, min(1, Number(wet) || 0))
  const gripBase = s === FRESH ? 1.0 : s === WORN ? 0.96 - q * 0.08 : s === BRICK ? 0.92 : s === RAW ? 0.84 : 0.78
  const grip = max(0.45, gripBase * (1 - damp * (s >= RAW ? 0.25 : 0.16)))
  const rumble = (s === FRESH ? 0.05 : s === WORN ? 0.15 + q * 0.35 : s === BRICK ? 0.35 : s === RAW ? 0.65 : 0.75) * min(1, v / 20)
  const dust = (s === GRAVEL ? 0.85 : s === RAW ? 0.45 : 0) * (1 - damp * 0.85) * min(1, v / 18)
  return { surface: s, condition: q, grip, rumble, dust }
}
export function potholeSeverity(dip = 0, speed = 0) {
  const d = max(0, Number(dip) || 0), v = max(0, Number(speed) || 0)
  const jolt = min(1, (d / 0.22) * min(1.5, v / 14))
  return { dip: d, jolt, warn: jolt >= 0.45, heavy: jolt >= 0.75 }
}

// ---- tree roots --------------------------------------------------------------------------------
// A tree on the verge, 1.3 m behind the kerb, whose roots run under the road. Each root is a ridge
// that winds out from the trunk; between them the whole slab is domed.
export const HEAVE = { most: 0.3, reach: 3.4, cap: 36 }
export function planHeaves(tile, city) {
  const out = tile.heaves = []
  for (const e of tile.edges) {
    if (out.length >= HEAVE.cap) break
    if (e.kind < 4 || e.kind > 7 || e.lift || e.len < 40 || e.flags & (F.bridge | F.tunnel | F.unpaved | F.link | F.roundabout)) continue
    if (surfaceOf(e) === FRESH || rng(streetSeed(e) ^ 0x4e0f)() > 0.45) continue
    const r = rng(edgeSeed(e) ^ 0x7ee5)
    for (let s = 14 + 40 * r(); s < e.len - 14 && out.length < HEAVE.cap; s += 38 + 90 * r()) {
      const side = r() < 0.5 ? 1 : -1, p = along(e, s, {}), lx = -cos(p.h) * side, lz = -sin(p.h) * side
      const off = e.width / 2, x = p.x + lx * (off + 1.3), z = p.z + lz * (off + 1.3)
      const size = 0.55 + 0.45 * r(), turn = r(), a0 = Math.atan2(-lz, -lx)
      // Never where another street, a wall or a street lamp already is.
      if (city.inBuilding(x, z) || city.inBuilding(x, z, true) || city.offRoad(x, z) < 0.2) continue // offRoad counts from a metre beyond the edge
      const roots = []
      for (let k = 0, n = 2 + floor(3 * r()); k < n; k++)
        roots.push({ a: a0 + ((k + 0.5) / n - 0.5) * 1.9 + 0.3 * (turn - 0.5), wave: 0.12 + 0.2 * r(), phase: 6.28 * r(), high: 0.7 + 0.3 * r(), long: 0.75 + 0.25 * r() })
      // The mound is centred a little way into the lane.
      out.push({ e, s, side, x: p.x + lx * (off - 0.7), z: p.z + lz * (off - 0.7), r: HEAVE.reach * (0.7 + 0.3 * size), high: HEAVE.most * size, tree: { x, z }, roots })
    }
  }
  return out
}
const height = (h, x, z) => {
  const d2 = ((x - h.x) ** 2 + (z - h.z) ** 2) / (h.r * h.r)
  if (d2 >= 1) return 0
  const fade = (1 - d2) ** 2, tx = x - h.tree.x, tz = z - h.tree.z
  let ridge = 0
  for (const k of h.roots) {
    const c = cos(k.a), s = sin(k.a), u = tx * c + tz * s
    if (u <= 0) continue
    const v = abs(tz * c - tx * s - k.wave * sin(u * 1.5 + k.phase)) / 0.62
    if (v < 1) ridge = max(ridge, (1 - v * v) ** 2 * k.high * min(1, u) * max(0, 1 - (u / (5.4 * k.long)) ** 3))
  }
  return h.high * fade * (0.38 + 0.62 * ridge)
}
// Fills out.y (metres up), out.gx and out.gz (its slope) and out.crack (0..1).
export function heaveAt(h, x, z, out = {}) {
  const e = 0.04
  out.y = height(h, x, z)
  out.gx = out.y ? (height(h, x + e, z) - height(h, x - e, z)) / (2 * e) : 0
  out.gz = out.y ? (height(h, x, z + e) - height(h, x, z - e)) / (2 * e) : 0
  out.crack = min(1, (out.y / h.high) * 1.6)
  return out
}

// ---- potholes ----------------------------------------------------------------------------------
// How far a tyre sinks at (x, z). A tyre is a 0.62 m wheel: it bridges a small hole and only reaches
// the floor of a wide one.
export function dipAt(p, x, z) {
  const d = hypot(x - p.x, z - p.z) / p.r
  if (d >= 1) return 0
  const t = min(1, (1 - d) / 0.42)
  return min(p.depth, (p.r * p.r) / 0.62) * t * t * (3 - 2 * t)
}

// Every car in the city asks each frame and nearly all stand on flat road, so one look in one cell must
// answer for all four wheels: things are filed a wheel's reach (PAD) wider than they are.
const GRID = 8, PAD = 1.6
const key = (cx, cz) => (cx << 16) ^ (cz & 0xffff)
export function createWear() {
  const grid = new Map(), tiles = new Map()
  const each = (o, f) => {
    for (let cx = floor((o.x - o.r - PAD) / GRID); cx <= floor((o.x + o.r + PAD) / GRID); cx++)
      for (let cz = floor((o.z - o.r - PAD) / GRID); cz <= floor((o.z + o.r + PAD) / GRID); cz++) f(key(cx, cz))
  }
  const file = (o) => each(o, (k) => { const l = grid.get(k); if (l) l.push(o); else grid.set(k, [o]) })
  const unfile = (o) => each(o, (k) => {
    const l = grid.get(k), i = l ? l.indexOf(o) : -1
    if (i >= 0) l.splice(i, 1)
    if (l && !l.length) grid.delete(k)
  })
  function at(list, x, z) {
    let up = 0, down = 0
    for (const o of list) {
      if (o.roots) up = max(up, height(o, x, z))
      else down = max(down, dipAt(o, x, z))
    }
    return up - down
  }
  return {
    // things: heaves or potholes of that tile. Called once for each.
    add(tile, things) {
      if (!things.length) return
      for (const o of things) file(o)
      const had = tiles.get(tile.id)
      if (had) had.push(...things)
      else tiles.set(tile.id, [...things])
    },
    remove(tile) {
      for (const o of tiles.get(tile.id) ?? []) unfile(o)
      tiles.delete(tile.id)
    },
    // Without a heading, the point itself; with one, the mean under the four wheels of a car.
    rise(x, z, h) {
      const list = grid.get(key(floor(x / GRID), floor(z / GRID)))
      if (!list) return 0
      if (h === undefined || h === null) return at(list, x, z)
      const fx = sin(h) * 1.3, fz = -cos(h) * 1.3, rx = cos(h) * 0.78, rz = sin(h) * 0.78
      return (at(list, x + fx + rx, z + fz + rz) + at(list, x + fx - rx, z + fz - rz) + at(list, x - fx + rx, z - fz + rz) + at(list, x - fx - rx, z - fz - rz)) / 4
    },
    get size() { return grid.size },
  }
}
