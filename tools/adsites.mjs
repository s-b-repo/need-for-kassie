// Ad sites: where sponsors' billboards and posters stand in the open world. Writes public/map/adsites.json,
// which public/adsites.js (Blender session) draws, showing the paid adverts of public/adslots.js or, when no
// sponsor has booked the place, the game's own invented ones.
//
//   osmium tags-filter <south-africa.osm.pbf> n/advertising -o adv.osm.pbf
//   osmium export adv.osm.pbf -f geojsonseq -o adv.geojsonseq
//   node tools/adsites.mjs adv.geojsonseq                    (a few minutes; rerun after a pack rebuild)
//
// Kinds (sizes in SIZES below):
//   roadside  12 x 6 m billboards, back to back on a monopole, beside motorways, trunk, primary and secondary
//             roads (Soweto's arterials are secondary): first
//             every billboard OpenStreetMap maps in the pack, then one every SPACING metres. The pole stands on
//             the verge SETBACK metres beyond the carriageway edge, clear of every road by at least POLE_CLEAR,
//             outside buildings and water, with both ends of the face off every carriageway. The faces stand
//             square to the road, one to each direction of traffic; the row's point is the front face, POLE_BACK
//             in front of the pole (public/adsites.js's monopole).
//   shelter   none in this file: public/adsites.js puts those on the lit panels of barriers.js's shelters at
//             run time (kinds keeps the name so its index never moves).
//   wall      paste-up posters, 2:3, on side and corner walls of shops, shops with floors over them and malls
//             (looks.js) that a driver on a street within WALL_REACH can see: not on the shopfront facing the
//             street, where city.js paints the sign. At most one a building, WALL_APART apart.
//   rank      two 3 x 1.5 m banners on posts at each taxi rank the pack maps (index.json pois), facing the street.
//
// public/map/adsites.json:
//   { about, stamp, kinds, sizes, stats, tiles: { "tx_ty": [[kind, x dm, y dm, heading, width dm, height dm,
//     bottom dm, sides?], ...] } }
//   500 m tiles; x and y in dm from the tile's corner, y north (game z = -(ty * 500 + y / 10)). heading: integer
//   degrees, 0 north, clockwise, the way the printed face looks (its outward normal). (x, y): the face's bottom
//   centre, on its plane; for a wall, the wall's outer surface. bottom: the face's lowest edge above the ground.
//   sides: 2 for a back-to-back billboard (the second face looks heading + 180), left out for one face.
//   Rows are sorted by kind, then y, then x: for one pack stamp a row's index never changes, so public/adsites.js
//   can key a face `${tile}:${row}`.
// (c) OpenStreetMap contributors, ODbL 1.0, through the map pack.
import { readFileSync, writeFileSync, openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const game = new URL('../', import.meta.url)
const { projection } = await import(new URL('public/geo.js', game))
const manifest = JSON.parse(readFileSync(new URL('public/map/index.json', game)))
const { City, TILE } = await import(new URL('public/roam.js', game))
const { decode: lookDecode, LOOKS } = await import(new URL('public/looks.js', game))

export const KINDS = ['roadside', 'shelter', 'wall', 'rank']
// [width, height, bottom] in dm, as written to the rows.
export const SIZES = { roadside: [120, 60, 70], wall: [[12, 18, 5], [24, 36, 8]], rank: [30, 15, 22] }
const SPACING = { 0: 1200, 1: 1200, 2: 1500, 3: 2000 } // m between roadside billboards, by road kind (motorway, trunk, primary, secondary)
const SAMPLE = 150 // m between candidate spots along a road
const SETBACK = [9, 12, 15, 7, 18] // m beyond the carriageway edge, tried in turn
const POLE_CLEAR = 5 // m: the pole clear of every road (offRoad also allows 1 m of verge)
const POLE_BACK = 0.8 // m from a back-to-back face to the pole's axis (public/adsites.js)
const WALL_REACH = 30, WALL_APART = 150, WALL_CAP = 6000
const SHOPS = new Set(['shop', 'mixed', 'mall'].map((n) => LOOKS.indexOf(n)))
const F = { oneway: 1, bridge: 2, tunnel: 4, link: 64 }
const { sin, cos, atan2, hypot, floor, round, PI } = Math

const proj = projection(manifest.projection)
const index = JSON.parse(readFileSync(new URL('public/map/tiles.idx.json', game)))
// The whole pack in memory: one long read instead of tens of thousands of small ones on a slow drive.
const pack = readFileSync(new URL('public/map/tiles.pack', game))
function tile(tx, ty) {
  const r = index[tx + '_' + ty]
  return r ? JSON.parse(gunzipSync(pack.subarray(r[0], r[0] + r[1]))) : null
}
const looksIdx = JSON.parse(readFileSync(new URL('public/map/looks.idx.json', game)))
const looksMeta = JSON.parse(readFileSync(new URL('public/map/looks.json', game)))
if (looksMeta.stamp !== manifest.stamp) throw new Error('looks.pack belongs to another map pack: rebuild it first')
const looksFd = openSync(new URL('public/map/looks.pack', game))
function looksOf(key) {
  const r = looksIdx[key]
  if (!r) return null
  const buf = Buffer.alloc(r[1])
  readSync(looksFd, buf, 0, r[1], r[0])
  return lookDecode(gunzipSync(buf))
}
const hash = (x, z) => { const s = sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - floor(s) }
const heading = (vx, vz) => ((round((atan2(vx, -vz) * 180) / PI) % 360) + 360) % 360
const keyAt = (x, z) => floor(x / TILE) + '_' + floor(-z / TILE)

// ---- pass 1: candidates, from the raw tiles ------------------------------------------------------------
const mapped = []
if (process.argv[2])
  for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
    if (!line.trim()) continue
    const f = JSON.parse(line.replace(/^\x1e/, ''))
    if (f.properties?.advertising !== 'billboard' || f.geometry?.type !== 'Point') continue
    const [lon, lat] = f.geometry.coordinates, [x, z] = proj.world(lat, lon)
    if (index[keyAt(x, z)]) mapped.push({ x, z, id: f.properties['@id'] ?? f.id ?? '' })
  }
const spots = [], walls = []
let tiles = 0
for (const key of Object.keys(index).sort()) {
  const [tx, ty] = key.split('_').map(Number), data = tile(tx, ty)
  if (!data) continue
  tiles++
  const ox = tx * TILE, oy = ty * TILE
  const main = []
  for (const [kind, , fl, width, , , , flat] of data.r ?? []) {
    if (kind > 6 || fl & (F.bridge | F.tunnel)) continue
    const pts = []
    for (let i = 0; i < flat.length; i += 2) pts.push([ox + flat[i] / 10, -(oy + flat[i + 1] / 10)])
    main.push({ kind, pts })
    if (kind > 3 || fl & F.link) continue
    // Spots every SAMPLE metres along the main roads, from a point fixed by the road's own start.
    let run = SAMPLE / 2
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = hypot(bx - ax, bz - az)
      let at = SAMPLE - run
      while (at <= l) { spots.push({ x: ax + ((bx - ax) * at) / l, z: az + ((bz - az) * at) / l, kind }); at += SAMPLE }
      run = (run + l) % SAMPLE
    }
  }
  // Shop buildings near a street of tertiary class or above.
  const b = data.b ?? []
  if (!b.length) continue
  const looks = looksOf(key)
  if (!looks || looks.count !== b.length) continue
  b.forEach((r, i) => {
    if (!SHOPS.has(looks.looks[i]) || r[1] > 0 || r[0] < 28) return
    const f = r[5]
    let cx = 0, cz = 0
    for (let k = 0; k < f.length; k += 2) { cx += ox + f[k] / 10; cz += -(oy + f[k + 1] / 10) }
    cx /= f.length / 2; cz /= f.length / 2
    let best = Infinity, cls = 9
    for (const m of main) {
      if (m.kind > 4) continue
      for (let k = 1; k < m.pts.length; k++) {
        const [ax, az] = m.pts[k - 1], [bx, bz] = m.pts[k], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz
        const t = l2 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / l2)) : 0
        const d = hypot(cx - ax - dx * t, cz - az - dz * t)
        if (d < best) { best = d; cls = m.kind }
      }
    }
    if (best < 45) walls.push({ key, i, x: cx, z: cz, score: cls * 100 + best })
  })
}

// Thinning on a coarse grid: keep a candidate only if nothing kept is within `apart`.
function thin(list, apartOf) {
  const kept = [], grid = new Map(), C = 1000
  for (const c of list) {
    const apart = apartOf(c), r = Math.ceil(apart / C), gx = floor(c.x / C), gz = floor(c.z / C)
    let ok = true
    for (let i = -r; i <= r && ok; i++)
      for (let j = -r; j <= r && ok; j++)
        for (const o of grid.get(gx + i + ',' + (gz + j)) ?? []) if (hypot(o.x - c.x, o.z - c.z) < apart) { ok = false; break }
    if (!ok) continue
    kept.push(c)
    const k = gx + ',' + gz
    grid.set(k, [...(grid.get(k) ?? []), c])
  }
  return kept
}

// ---- pass 2: exact places, against a City of the tiles around ------------------------------------------
// The window slides: tiles that leave it are removed and new ones added, and it starts afresh now and then.
let city = null, held = new Set(), moves = 0
function cityAt(key) {
  const [tx, ty] = key.split('_').map(Number), want = new Set()
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) want.add(tx + i + '_' + (ty + j))
  if (!city || ++moves % 300 === 0) { city = new City(); held = new Set() }
  for (const k of held) if (!want.has(k)) { const [x, y] = k.split('_').map(Number); city.remove(x, y); held.delete(k) }
  for (const k of want) if (!held.has(k)) { const [x, y] = k.split('_').map(Number); city.add(x, y, tile(x, y)); held.add(k) }
  return city
}
// Candidates grouped by tile, the tiles in grid order (by column, then row), so the window mostly slides.
const byTile = (list) => {
  const m = new Map()
  for (const c of list) m.set(keyAt(c.x, c.z), [...(m.get(keyAt(c.x, c.z)) ?? []), c])
  const num = (k) => k.split('_').map(Number)
  return [...m].sort((a, b) => { const [ax, ay] = num(a[0]), [bx, by] = num(b[0]); return ax - bx || ay - by })
}
const out = [] // [kind, x, z, heading, w, h, bottom, sides?]

// A billboard by the main road nearest (x, z). side: +1 left of the road's own direction, -1 right, 0 any.
function billboard(c, x, z, reach, near = null) {
  const main = (e) => e.kind <= 3 && !(e.flags & (F.bridge | F.tunnel | F.link))
  const r = c.nearestRoad(x, z, reach, main)
  if (!r) return null
  // The traffic the face is read by goes along h: on a one-way carriageway its own direction; on a two-way
  // road, the side the mapped billboard stands on, else a fixed coin.
  let h = r.h
  const lx = -cos(h), lz = -sin(h)
  if (near) { if (!(r.e.flags & F.oneway) && (near.x - r.x) * lx + (near.z - r.z) * lz < 0) h += PI }
  else if (!(r.e.flags & F.oneway) && hash(r.x, r.z) < 0.5) h += PI
  const dx = sin(h), dz = -cos(h), leftX = -cos(h), leftZ = -sin(h)
  // A mapped billboard keeps its own distance from the road, up to 25 m beyond the edge.
  const steps = near ? [Math.min(25, Math.max(4, (near.x - r.x) * leftX + (near.z - r.z) * leftZ - r.e.width / 2)), ...SETBACK] : SETBACK
  for (const back of steps) {
    const px = r.x + leftX * (r.e.width / 2 + back), pz = r.z + leftZ * (r.e.width / 2 + back)
    if (c.offRoad(px, pz) < POLE_CLEAR || c.inBuilding(px, pz) || c.inWater(px, pz)) continue
    // The front face looks back along the road at the traffic it is read by; the back face at the other way.
    const nx = -dx, nz = -dz
    // 12 m wide across the road, 7 m up, with a catwalk 1.64 m out on both sides: the ends must not hang over a
    // carriageway, and nothing taller than 6 m may stand under the head.
    const ends = [-6.2, 6.2].map((k) => [px + leftX * k, pz + leftZ * k])
    if (ends.some(([x, z]) => c.offRoad(x, z) < 1.5 || (c.inBuilding(x, z)?.h ?? 0) > 6)) continue
    if ([-2.5, 2.5].some((k) => (c.inBuilding(px + nx * k, pz + nz * k)?.h ?? 0) > 6)) continue
    // Near a junction the pole can end up nearer another main road, a ramp or a bridge: it must still stand
    // square to the nearest.
    const again = c.nearestRoad(px, pz, 40, (e) => e.kind <= 3)
    if (!again || Math.abs(nx * sin(again.h) - nz * cos(again.h)) < 0.96) continue
    return [0, px + nx * POLE_BACK, pz + nz * POLE_BACK, heading(nx, nz), ...SIZES.roadside, 2]
  }
  return null
}

const placed = []
for (const m of mapped) placed.push({ ...m, mapped: true, kind: 0 })
spots.sort((a, b) => a.kind - b.kind || hash(a.x, a.z) - hash(b.x, b.z))
const roadside = thin([...placed, ...spots], (c) => (c.mapped ? 400 : SPACING[c.kind]))
let fromMap = 0
for (const [key, list] of byTile(roadside)) {
  const c = cityAt(key)
  for (const s of list) {
    const row = s.mapped ? billboard(c, s.x, s.z, 60, s) : billboard(c, s.x, s.z, 20)
    if (!row) continue
    if (out.some((o) => o[0] === 0 && hypot(o[1] - row[1], o[2] - row[2]) < 300)) continue
    out.push(row)
    if (s.mapped) fromMap++
  }
}

// Walls: the side or corner wall of a shop a driver sees from the street, not the front with the sign.
walls.sort((a, b) => a.score - b.score || hash(a.x, a.z) - hash(b.x, b.z))
const wallsKept = thin(walls, () => WALL_APART)
const wallRows = []
const inside = (pts, x, z) => {
  let c = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}
for (const [key, list] of byTile(wallsKept)) {
  const c = cityAt(key)
  for (const w of list) {
    // The building as the game holds it: City carries one drawn across a street over it on posts (no walls on
    // the ground), and gives it the height its look makes believable.
    const cb = c.tiles.get(w.key)?.buildings[w.i]
    if (!cb || cb.over || cb.base > 0 || cb.holes.length) continue
    const tall = cb.h, pts = []
    for (let k = 0; k < cb.pts.length; k += 2) pts.push([cb.pts[k], cb.pts[k + 1]])
    let best = null
    for (let k = 0; k < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[(k + 1) % pts.length], L = hypot(bx - ax, bz - az)
      if (L < 2) continue
      const ux = (bx - ax) / L, uz = (bz - az) / L
      let nx = -uz, nz = ux
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      if (inside(pts, mx + nx * 0.5, mz + nz * 0.5)) { nx = -nx; nz = -nz }
      const r = c.nearestRoad(mx, mz, WALL_REACH, (e) => e.kind <= 6 && !(e.flags & (F.bridge | F.tunnel)))
      if (!r) continue
      const vx = r.x - mx, vz = r.z - mz, vl = hypot(vx, vz) || 1, facing = (nx * vx + nz * vz) / vl
      if (facing > 0.8 || facing < 0.05) continue // the shopfront itself, or turned away from the street
      const big = tall >= 6 && L >= 4
      const [wd, ht, bot] = SIZES.wall[big ? 1 : 0]
      if (bot / 10 + ht / 10 > tall - 0.3) continue
      // Along the wall, at the end nearer the street.
      const toA = hypot(ax - r.x, az - r.z) < hypot(bx - r.x, bz - r.z)
      const along = Math.min(L / 2, wd / 20 + 0.5)
      const px = toA ? ax + ux * along : bx - ux * along, pz = toA ? az + uz * along : bz - uz * along
      if (c.inBuilding(px + nx * 1, pz + nz * 1) || c.inBuilding(px + nx * 4, pz + nz * 4)) continue
      if (c.blocked(r.x, r.z, px + nx * 1, pz + nz * 1)) continue
      const score = r.e.kind * 100 + r.d - L
      if (!best || score < best.score) best = { score, row: [2, px, pz, heading(nx, nz), wd, ht, bot] }
    }
    if (best) wallRows.push({ score: w.score, row: best.row })
  }
}
// The best WALL_CAP: busiest streets first, wherever they are.
wallRows.sort((a, b) => a.score - b.score || hash(a.row[1], a.row[2]) - hash(b.row[1], b.row[2]))
for (const w of wallRows.slice(0, WALL_CAP)) out.push(w.row)
const wallCount = Math.min(wallRows.length, WALL_CAP)

// Taxi ranks: two banners on posts by the street, facing it.
const ranks = manifest.pois.filter((p) => p[1] === 'rank').map((p) => ({ x: p[2], z: -p[3] }))
let rankCount = 0
for (const [key, list] of byTile(ranks)) {
  const c = cityAt(key)
  for (const p of list) {
    const r = c.nearestRoad(p.x, p.z, 60, (e) => e.kind <= 6 && !(e.flags & (F.bridge | F.tunnel)))
    if (!r) continue
    const fx = sin(r.h), fz = -cos(r.h)
    let sx = -cos(r.h), sz = -sin(r.h)
    if ((p.x - r.x) * sx + (p.z - r.z) * sz < 0) { sx = -sx; sz = -sz }
    let made = 0
    for (const [along, back] of [-6, 6, -10, 10, -14, 14, -18, 18, -24, 24].flatMap((a) => [[a, 2.5], [a, 4], [a, 6]])) {
      if (made >= 2) break
      const px = r.x + fx * along + sx * (r.e.width / 2 + back), pz = r.z + fz * along + sz * (r.e.width / 2 + back)
      // The banner and its two posts (1.62 m either side of the middle) on open ground, off the carriageway.
      const posts = [-1.62, 1.62].map((k) => [px + fx * k, pz + fz * k])
      if ([[px, pz], ...posts].some(([x, z]) => c.offRoad(x, z) < 1.2 || c.inBuilding(x, z) || c.inWater(x, z))) continue
      if (out.some((o) => o[0] === 3 && hypot(o[1] - px, o[2] - pz) < 7)) continue
      out.push([3, px, pz, heading(-sx, -sz), ...SIZES.rank])
      made++
    }
    rankCount += made
  }
}

// ---- write ----------------------------------------------------------------------------------------------
const rows = {}
for (const [kind, x, z, hd, w, h, bot, sides] of out) {
  const tx = floor(x / TILE), ty = floor(-z / TILE), k = tx + '_' + ty
  const row = [kind, round((x - tx * TILE) * 10), round((-z - ty * TILE) * 10), hd, w, h, bot]
  if (sides === 2) row.push(2)
  ;(rows[k] ??= []).push(row)
}
const tilesOut = {}
for (const k of Object.keys(rows).sort()) tilesOut[k] = rows[k].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1])
const stats = { roadside: out.filter((o) => o[0] === 0).length, mapped: fromMap, wall: wallCount, rank: rankCount, tilesRead: tiles }
writeFileSync(new URL('public/map/adsites.json', game), JSON.stringify({
  about: 'Ad sites for sponsors\' billboards and posters (tools/adsites.mjs). Rows: [kind, x dm, y dm, heading, width dm, height dm, bottom dm, sides?]; 500 m tiles, dm from the tile corner, y north; heading 0 north, clockwise, the face\'s outward normal; (x, y) the face\'s bottom centre. Shelter faces are placed at run time on barriers.js shelters. (c) OpenStreetMap contributors, ODbL 1.0.',
  stamp: manifest.stamp, kinds: KINDS, sizes: SIZES, stats, tiles: tilesOut,
}) + '\n')
console.log(`${mapped.length} mapped billboards, ${spots.length} road spots, ${walls.length} shop buildings -> ` + JSON.stringify(stats))
