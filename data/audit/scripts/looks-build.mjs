// Building looks: what each building in the map pack is likely to be, from its outline, its height, its
// neighbours and OpenStreetMap's land use and businesses (looks-context.mjs). Writes public/map/looks.pack and
// public/map/looks.idx.json, which public/looks.js reads.
//
//   node looks-build.mjs <context.json>                    every tile: writes the pack and prints the counts
//   node looks-build.mjs <context.json> --sample lat,lon …  features and looks within 150 m of each point
//
// Each tile's entry is one gzip member holding: uint32 building count (little-endian), then two bytes per
// building in the tile's record order: look, sign (indices into LOOKS and SIGNS in public/looks.js).
// Nothing here is a survey: the looks are inferences for drawing, and a wrong one only changes a facade.
import { readFileSync, writeFileSync, openSync, writeSync, closeSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const game = new URL('../../../', import.meta.url)
const { box, BIGGEST } = await import(new URL('../../../public/dwellings.js', import.meta.url))
const { tile } = await import(new URL('tests/tiles.mjs', game))
const { projection } = await import(new URL('public/geo.js', game))
const { LOOKS, SIGNS } = await import(new URL('public/looks.js', game))
const manifest = JSON.parse(readFileSync(new URL('public/map/index.json', game)))
const index = JSON.parse(readFileSync(new URL('public/map/tiles.idx.json', game)))
const TILE = manifest.tile
const ctx = JSON.parse(readFileSync(process.argv[2]))
const AREA = Object.fromEntries(ctx.areaClasses.map((c, i) => [c, i]))
const L = Object.fromEntries(LOOKS.map((c, i) => [c, i])), S = Object.fromEntries(SIGNS.map((c, i) => [c, i]))
const TYPES = manifest.building_types
const { hypot, floor, min, max, abs, atan2, cos, sin, PI, sqrt } = Math

// ---- context indexes ------------------------------------------------------------------------------
const keyOf = (tx, ty) => tx + '_' + ty
const areaTiles = new Map(), pointTiles = new Map()
for (let i = 0; i < ctx.areas.length; i++) {
  const [, rings] = ctx.areas[i]
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const r of rings) for (let k = 0; k < r.length; k += 2) { x0 = min(x0, r[k]); x1 = max(x1, r[k]); z0 = min(z0, r[k + 1]); z1 = max(z1, r[k + 1]) }
  ctx.areas[i].box = [x0, x1, z0, z1]
  for (let tx = floor(x0 / TILE); tx <= floor(x1 / TILE); tx++)
    for (let ty = floor(-z1 / TILE); ty <= floor(-z0 / TILE); ty++) {
      const k = keyOf(tx, ty)
      if (!areaTiles.has(k)) areaTiles.set(k, [])
      areaTiles.get(k).push(i)
    }
}
for (const p of ctx.points) {
  const k = keyOf(floor(p[1] / TILE), floor(-p[2] / TILE))
  if (!pointTiles.has(k)) pointTiles.set(k, [])
  pointTiles.get(k).push(p)
}
function insideRings(rings, x, z) {
  let inside = false
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
    }
  return inside
}
function classesAt(x, z) {
  const out = new Set()
  for (const i of areaTiles.get(keyOf(floor(x / TILE), floor(-z / TILE))) ?? []) {
    const a = ctx.areas[i], [x0, x1, z0, z1] = a.box
    if (x < x0 || x > x1 || z < z0 || z > z1) continue
    if (insideRings(a[1], x, z)) out.add(ctx.areaClasses[a[0]])
  }
  return out
}

// ---- buildings -------------------------------------------------------------------------------------
function decode(tx, ty) {
  const t = tile(tx, ty)
  if (!t) return []
  const ox = tx * TILE, oy = ty * TILE
  return (t.b ?? []).map((b, i) => {
    const f = b[5], n = f.length / 2, pts = new Float64Array(f.length)
    for (let k = 0; k < f.length; k += 2) { pts[k] = ox + f[k] / 10; pts[k + 1] = -(oy + f[k + 1] / 10) }
    let a = 0, cx = 0, cz = 0, longest = 0, ang = 0
    for (let k = 0; k < n; k++) {
      const x0 = pts[2 * k], z0 = pts[2 * k + 1], x1 = pts[(2 * k + 2) % f.length], z1 = pts[(2 * k + 3) % f.length]
      const c = x0 * z1 - x1 * z0
      a += c; cx += (x0 + x1) * c; cz += (z0 + z1) * c
      const len = hypot(x1 - x0, z1 - z0)
      if (len > longest) { longest = len; ang = atan2(z1 - z0, x1 - x0) }
    }
    a /= 2
    if (abs(a) > 1e-6) { cx /= 6 * a; cz /= 6 * a } else { cx = pts[0]; cz = pts[1] }
    return { key: keyOf(tx, ty), i, h: b[0] / 10, base: b[1] / 10, src: b[2], type: TYPES[b[3]] ?? 'yes', over: b[4] > 0, pts, area: abs(a), cx, cz, ang, sign: 0 }
  })
}

// Signs: every shop or business point goes to the building it stands in, or the nearest one within 10 m.
function distToOutline(b, x, z) {
  const p = b.pts, n = p.length / 2
  let d = Infinity
  for (let k = 0; k < n; k++) {
    const x0 = p[2 * k], z0 = p[2 * k + 1], x1 = p[(2 * k + 2) % p.length], z1 = p[(2 * k + 3) % p.length]
    const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1, t = max(0, min(1, ((x - x0) * dx + (z - z0) * dz) / l2))
    d = min(d, hypot(x - x0 - t * dx, z - z0 - t * dz))
  }
  return d
}

const CELL = 20
function hashOf(list) {
  const h = new Map()
  for (const b of list) {
    const k = floor(b.cx / CELL) + ',' + floor(b.cz / CELL)
    if (!h.has(k)) h.set(k, [])
    h.get(k).push(b)
  }
  return h
}
function around(h, x, z, r) {
  const out = []
  for (let gx = floor((x - r) / CELL); gx <= floor((x + r) / CELL); gx++)
    for (let gz = floor((z - r) / CELL); gz <= floor((z + r) / CELL); gz++)
      for (const b of h.get(gx + ',' + gz) ?? []) if (hypot(b.cx - x, b.cz - z) <= r) out.push(b)
  return out
}

function features(b, h) {
  const near = around(h, b.cx, b.cz, 40)
  let small = 0, nn = Infinity, sc = 0, ss = 0
  const areas = [], heights = []
  for (const o of near) {
    areas.push(o.area)
    heights.push(o.h)
    if (o.area < 45) small++
    if (o !== b) nn = min(nn, hypot(o.cx - b.cx, o.cz - b.cz))
    sc += cos(4 * o.ang); ss += sin(4 * o.ang)
  }
  areas.sort((p, q) => p - q)
  heights.sort((p, q) => p - q)
  // Businesses mapped within 120 m (shops, bars, takeaways…; not churches, schools or clinics).
  let shops = 0
  const tx = floor(b.cx / TILE), ty = floor(-b.cz / TILE)
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++)
      for (const p of pointTiles.get(keyOf(tx + dx, ty + dy)) ?? [])
        if (p[0] < S.church && hypot(p[1] - b.cx, p[2] - b.cz) <= 120) shops++
  return {
    shops,
    height: heights[floor(heights.length / 2)],
    density: near.length / ((PI * 40 * 40) / 1e4), // buildings a hectare
    small: small / near.length,
    nn,
    median: areas[floor(areas.length / 2)],
    order: hypot(sc, ss) / near.length, // 1: every outline on the same grid; ~0: every which way
  }
}

// ---- the looks -------------------------------------------------------------------------------------

// An outline takes a small-home look only when it is small enough to be one (drawn() in
// public/dwellings.js): on the ground, not carried over a street, and an oriented box within BIGGEST
// and at least 1.6 deep.
function smallEnough(b) {
  if ((b.base ?? 0) > 0.5 || b.over) return false
  const bx = box(b.pts)
  return !!bx && bx.L <= BIGGEST[0] && bx.D <= BIGGEST[1] && bx.D >= 1.6
}

// The features the look rules read: shacks, townships, township extensions, an inner city, industry,
// retail and commercial land, and what counts as residential.
function signals(b, f, cls) {
  // Shacks: small outlines packed close. Informal settlements here are often laid out in rows, so the
  // orientation of the outlines says little; their size and number say most.
  const informal = cls.has('informal') || (f.small >= 0.6 && f.median < 45 && f.density >= 30) || (f.density >= 70 && f.small >= 0.45 && f.median < 60)
  const township = !informal && f.density >= 28 && f.median < 120
  // Township extensions (RDP and bonded houses on their own plots, e.g. Diepsloot by Service Road, Protea Glen,
  // Soshanguve) are less dense but their neighbours are still small. Only houses are read this way: a small
  // outbuilding there stays brick rather than becoming a backyard shack.
  const extension = !informal && f.density >= 12 && f.median < 80
  const suburb = cls.has('suburb') || (!informal && !township)
  // An inner city: big footprints, tall neighbours (CBD, Hillbrow, Pretoria centre). Low and big is industry.
  // A business district (Rosebank, Sandton, a high street) shows in its mapped businesses as well.
  const centre = !informal && f.small <= 0.15 && ((f.median >= 220 && f.height >= 9) || (f.median >= 150 && f.shops >= 8))
  const works = !informal && !centre && f.median >= 600 && f.height < 9
  const industrial = cls.has('industrial') || (works && !cls.has('residential')), retail = cls.has('retail') || cls.has('mall'), commercial = cls.has('commercial')
  const resi = cls.has('residential') || cls.has('flats') || cls.has('suburb') || cls.has('informal')
  return { informal, township, extension, suburb, centre, industrial, retail, commercial, resi }
}

// The small-home looks (dwellings.js MINE).
const SMALL_LOOKS = new Set(['shack', 'backyard', 'outbuilding', 'township'])

function lookOf(b, f, cls) {
  const look = guess(b, f, cls)
  // A raised part (a tower on a podium) has no street frontage: it takes the look of the floors over the shops.
  if (b.base > 0.5 && (look === 'shop' || look === 'mixed')) return cls.has('residential') || cls.has('flats') ? 'flats' : 'office'
  return look
}
function guess0(b, f, cls, allowSmall = true) {
  const t = b.type, h = b.h, a = b.area, tagged = b.src === 1 || b.src === 2
  const { informal, township, extension, centre, industrial, retail, commercial, resi } = signals(b, f, cls)
  const sign = SIGNS[b.sign]
  // OpenStreetMap's own building type comes first.
  // A building:part is read like any other outline; the structures below keep city.js's own look.
  if (['tank', 'tower', 'cooling_tower', 'chimney', 'stadium', 'station', 'roof'].includes(t)) return 'keep'
  if (t === 'apartments') return h >= 45 && !resi ? 'tower' : 'flats'
  if (t === 'school' || t === 'university') return 'school'
  if (t === 'church') return 'church'
  if (t === 'hospital') return 'clinic'
  if (t === 'office') return h >= 45 ? 'tower' : 'office'
  if (t === 'industrial' || t === 'warehouse') return 'warehouse'
  if (t === 'retail') return a >= 3000 ? 'mall' : h >= 9 ? 'mixed' : 'shop'
  if (t === 'commercial') return h >= 13 ? (h >= 45 ? 'tower' : 'office') : a >= 3000 ? 'mall' : 'shop'
  if (t === 'hotel') return h >= 13 ? 'flats' : 'house'
  if (t === 'shed' || t === 'garage') { if (allowSmall) return informal ? 'shack' : township ? 'backyard' : 'outbuilding' }
  if (t === 'hut') { if (allowSmall) return informal || township ? 'shack' : 'outbuilding' }
  // A business inside: its sign, on a shop, a shop with floors over it, or a mall.
  if (sign && !['church', 'school', 'clinic'].includes(sign)) {
    if (a >= 4000 && h < 25) return 'mall'
    if (a >= 25) return h >= 9 ? 'mixed' : 'shop'
  }
  if (sign === 'church' && a >= 60) return 'church'
  if (sign === 'school' && a >= 60) return 'school'
  if (sign === 'clinic' && a >= 60) return 'clinic'
  // Land that says what it is for.
  if (cls.has('school') && a >= 80) return 'school'
  if (cls.has('church') && a >= 80) return 'church'
  if (cls.has('clinic') && a >= 80) return 'clinic'
  if (cls.has('mall') && a >= 400) return 'mall'
  // Tall: towers in business districts, flats where people live (Hillbrow, Berea, Sunnyside).
  if (h >= 45 && !tagged && a < 200) return 'keep' // a mast or a chimney read as a building
  if (h >= 45) return resi || cls.has('flats') ? 'flats' : 'tower'
  // Inner-city blocks have shops along the street and flats or offices over them.
  if (centre && !industrial && a >= 4000 && h < 25) return 'mall'
  if (centre && !industrial && h >= 9) return 'mixed'
  if (centre && !industrial && h >= 4 && a >= 80) return 'shop'
  if (h >= 13) return resi ? 'flats' : commercial || retail ? 'office' : industrial ? (a >= 1500 ? 'warehouse' : 'office') : 'keep'
  // Low.
  if (allowSmall && informal && h < 4.5 && a < 120) return 'shack'
  // Joined shacks: in a dense pocket of small neighbours, a big low outline is several shacks the
  // imagery joined into one (Alexandra, parts of Soweto). A suburb is far too sparse to be caught,
  // and a township's own houses are under 110 m².
  if (allowSmall && h < 4.5 && a >= 110 && f.density >= 40 && f.median < 90 && f.small >= 0.25) return 'shack'
  if (industrial) {
    if (a >= 150) return 'warehouse'
    if (allowSmall) return 'outbuilding'
  }
  if (allowSmall && a < 45) return township ? 'backyard' : 'outbuilding'
  // Shops where the land is for shops; office parks where it is only for business.
  if (retail) {
    if (a >= 3000) return 'mall'
    if (a >= 100) return h >= 9 ? 'mixed' : 'shop'
    if (allowSmall) return 'outbuilding'
  }
  if (commercial) {
    if (a >= 100) return h >= 6 ? 'office' : a >= 1500 ? 'warehouse' : 'shop'
    if (allowSmall) return 'outbuilding'
  }
  if (allowSmall && h < 5.5 && (township ? a < 110 : extension && a < 160)) return 'township'
  if (a < 110 && h < 5.5) return 'house'
  if (a < 700 && h < 10) return 'house'
  if (a >= 2500 && h < 13) return 'warehouse'
  if (h >= 7) return 'flats'
  return 'keep'
}

// An outline that is not small enough to be one (drawn() in public/dwellings.js) never takes a
// small-home look: its look is decided by the general rules.
function guess(b, f, cls) {
  if (!smallEnough(b)) return guess0(b, f, cls, false)
  let look = guess0(b, f, cls)
  // A building that is small enough to be one home takes a small-home look, whatever the general
  // rules concluded.
  if (!SMALL_LOOKS.has(look)) look = pickSmallLook(b, f, cls)
  return look
}

// Which small-home look a small enough outline falls back to: informal settlements are shacks,
// townships are townships, everything else is an outbuilding.
function pickSmallLook(b, f, cls) {
  const s = signals(b, f, cls)
  if (s.informal) return 'shack'
  if (s.township || s.extension) return 'township'
  return 'outbuilding'
}

// ---- run -------------------------------------------------------------------------------------------
const keys = Object.keys(index).map((k) => k.split('_').map(Number)).sort((p, q) => p[1] - q[1] || p[0] - q[0])
const rows = new Map()
for (const [tx, ty] of keys) { if (!rows.has(ty)) rows.set(ty, []); rows.get(ty).push(tx) }
const sample = process.argv.indexOf('--sample')
const proj = projection(manifest.projection)

function processRow(ty, cache, want = null) {
  const band = []
  for (const y of [ty - 1, ty, ty + 1]) {
    if (!cache.has(y)) {
      const list = []
      for (const tx of rows.get(y) ?? []) for (const b of decode(tx, y)) list.push(b)
      cache.set(y, list)
    }
    for (const b of cache.get(y)) band.push(b)
  }
  const h = hashOf(band)
  const out = new Map()
  for (const tx of rows.get(ty) ?? []) {
    const key = keyOf(tx, ty)
    if (want && !want.has(key)) continue
    const list = cache.get(ty).filter((b) => b.key === key)
    // Signs from the points in and around this tile.
    for (const p of pointTiles.get(key) ?? []) {
      let best = null, bd = 10
      for (const b of around(h, p[1], p[2], 60)) {
        const d = insideRings([b.pts], p[1], p[2]) ? 0 : distToOutline(b, p[1], p[2])
        if (d < bd || (d === 0 && best && b.area < best.area)) { bd = d; best = b }
      }
      if (best && best.area < 20000 && !best.sign) best.sign = p[0]
    }
    out.set(key, list.map((b) => {
      const f = features(b, h), cls = classesAt(b.cx, b.cz)
      return { b, f, cls, look: lookOf(b, f, cls) }
    }))
  }
  return out
}

if (sample > 0) {
  for (const arg of process.argv.slice(sample + 1)) {
    const [lat, lon] = arg.split(',').map(Number), [x, z] = proj.world(lat, lon)
    const tx = floor(x / TILE), ty = floor(-z / TILE), want = new Set()
    for (let dx = -1; dx <= 1; dx++) want.add(keyOf(tx + dx, ty))
    const res = []
    for (const y of [ty - 1, ty, ty + 1]) {
      const cache = new Map()
      const got = processRow(y, cache, new Set([...want].map((k) => k.replace(/_-?\d+$/, '_' + y))))
      for (const list of got.values()) for (const r of list) if (hypot(r.b.cx - x, r.b.cz - z) < 150) res.push(r)
    }
    const counts = {}
    for (const r of res) counts[r.look] = (counts[r.look] ?? 0) + 1
    const med = (k) => { const v = res.map((r) => r.f[k]).sort((p, q) => p - q); return v[floor(v.length / 2)] }
    console.log(`${arg}: ${res.length} buildings · density ${med('density').toFixed(0)}/ha · small ${med('small').toFixed(2)} · order ${med('order').toFixed(2)} · median area ${med('median').toFixed(0)} m² · classes ${[...new Set(res.flatMap((r) => [...r.cls]))].join(',') || '-'}`)
    console.log('   looks', JSON.stringify(counts), ' signs', res.filter((r) => r.b.sign).length)
    // DETAIL=house prints each building given that look, to see why.
    for (const r of res) if (r.look === process.env.DETAIL) console.log(`     ${JSON.stringify(r.f, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))} ${r.b.type} src${r.b.src} ${r.b.area.toFixed(0)} m² ${r.b.h} m base ${r.b.base} · ${[...r.cls].join(',') || '-'} · sign ${SIGNS[r.b.sign] || '-'} · ${proj.geo(r.b.cx, r.b.cz).map((v) => v.toFixed(5)).join(',')}`)
  }
} else {
  const fd = openSync(new URL('public/map/looks.pack', game), 'w')
  const idx = {}, counts = Object.fromEntries(LOOKS.map((l) => [l, 0])), signs = Object.fromEntries(SIGNS.map((s) => [s, 0]))
  let at = 0, done = 0, total = 0
  const cache = new Map()
  const order = [...rows.keys()].sort((p, q) => p - q)
  const started = Date.now()
  for (const ty of order) {
    const got = processRow(ty, cache)
    for (const [key, list] of got) {
      const buf = Buffer.alloc(4 + 2 * list.length)
      buf.writeUInt32LE(list.length, 0)
      list.forEach((r, k) => {
        const look = r.look === 'keep' ? 0 : L[r.look]
        buf[4 + 2 * k] = look
        buf[5 + 2 * k] = r.b.sign
        counts[LOOKS[look]]++
        if (r.b.sign) signs[SIGNS[r.b.sign]]++
      })
      total += list.length
      const z = gzipSync(buf, { level: 9 })
      writeSync(fd, z, 0, z.length, at)
      idx[key] = [at, z.length]
      at += z.length
    }
    cache.delete(ty - 1)
    if (++done % 25 === 0) process.stderr.write(`row ${done}/${order.length} · ${total} buildings · ${((Date.now() - started) / 1000).toFixed(0)} s\n`)
  }
  closeSync(fd)
  writeFileSync(new URL('public/map/looks.idx.json', game), JSON.stringify(idx))
  // version changes whenever the looks do (the map stamp does not), for cache-busting the tile requests.
  const version = createHash('sha1').update(readFileSync(new URL('public/map/looks.pack', game))).digest('hex').slice(0, 12)
  const meta = { stamp: manifest.stamp, version, buildings: total, bytes: at, counts, signs }
  writeFileSync(new URL('public/map/looks.json', game), JSON.stringify(meta, null, 1) + '\n')
  console.log(JSON.stringify(meta, null, 1))
}
