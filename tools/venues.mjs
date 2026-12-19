// Extra walk-in venues for public/venues.js: writes public/map/venues.json. Taverns, pubs, clubs and the
// mapped cannabis clubs are already in public/map/shops.json (tools/osm_shops.py); this adds the rest.
//
//   osmium tags-filter <south-africa.osm.pbf> nwr/amenity=stripclub nwr/shop=massage \
//       n/place=suburb,neighbourhood,quarter,town,city -o venues.osm.pbf
//   osmium export venues.osm.pbf -f geojsonseq -o venues.geojsonseq
//   node tools/venues.mjs venues.geojsonseq
//
// - cannabis: a lounge in each suburb where a Gauteng cannabis chain publishes branches. The chain's own
//   website, budboxjhb.co.za, read on 2026-12-18, lists suburbs and opening hours but no street addresses.
//   The suburb comes from OpenStreetMap's place node; the lounge goes in the nearest shopfront building
//   (looks.js shop, mixed or mall) with a street in front. A suburb that already has a mapped cannabis
//   club within 600 m is skipped.
// - strip: every amenity=stripclub OpenStreetMap maps, and invented clubs near the busiest nightlife.
// - parlour: invented, near the busiest nightlife. Never within 400 m of a massage business that
//   OpenStreetMap maps, so no real business is implied.
// No adult venue goes within 300 m of a school, church or clinic.
// No names: the game signs each by its kind. Rerun after a pack rebuild.
import { readFileSync, writeFileSync, openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

const game = new URL('../', import.meta.url)
const { projection } = await import(new URL('public/geo.js', game))
const { manifest, tile } = await import(new URL('tests/tiles.mjs', game))
const { City, TILE } = await import(new URL('public/roam.js', game))
const { LOOKS, decode } = await import(new URL('public/looks.js', game))
const proj = projection(manifest.projection)
const shops = JSON.parse(readFileSync(new URL('public/map/shops.json', game)))

// The chain's published Gauteng branches, by suburb. Two of its names are a road and a centre, not
// suburbs; they map to the suburb they stand in. "Northland" and "Stormvoel" could not be placed.
const CHAIN = ['Melville', 'Linden', 'Randpark Ridge', 'Fourways', 'Weltevreden Park', 'Petervale', 'Ferndale',
  'Wilro Park', 'Sunninghill', 'Blairgowrie', 'Florida', 'Midrand', 'Robin Hills', 'Benoni', 'Honeydew', 'Sandton',
  'Bedfordview', 'Moreleta Park', 'Waterkloof', 'Wierda Park']
const STRIP_INVENTED = 6, PARLOURS = 8

const L = Object.fromEntries(LOOKS.map((c, i) => [c, i]))
const FRONT = new Set([L.shop, L.mixed, L.mall])
const QUIET = new Set([L.school, L.church, L.clinic])
const lidx = JSON.parse(readFileSync(new URL('public/map/looks.idx.json', game)))
const lpack = openSync(new URL('public/map/looks.pack', game))
function looksOf(key) {
  const r = lidx[key]
  if (!r) return null
  const b = Buffer.alloc(r[1]); readSync(lpack, b, 0, r[1], r[0])
  return decode(new Uint8Array(b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b))
}

// Buildings of a tile: centre in game metres (x east, z south) and look.
const btiles = new Map()
function buildings(tx, ty) {
  const key = tx + '_' + ty
  if (btiles.has(key)) return btiles.get(key)
  const t = tile(tx, ty), lk = looksOf(key), out = []
  if (t?.b && lk && lk.count === t.b.length)
    t.b.forEach((rec, i) => {
      const ring = rec[5]
      if (!Array.isArray(ring) || ring.length < 6) return
      let sx = 0, sy = 0
      for (let j = 0; j < ring.length; j += 2) { sx += ring[j]; sy += ring[j + 1] }
      const n = ring.length / 2
      out.push({ x: tx * TILE + (sx / n) * 0.1, z: -(ty * TILE + (sy / n) * 0.1), look: lk.looks[i], h: rec[0] / 10 })
    })
  btiles.set(key, out)
  return out
}
function around(x, z, r) {
  const out = [], t0 = Math.floor((x - r) / TILE), t1 = Math.floor((x + r) / TILE)
  const u0 = Math.floor((-z - r) / TILE), u1 = Math.floor((-z + r) / TILE)
  for (let tx = t0; tx <= t1; tx++) for (let ty = u0; ty <= u1; ty++)
    for (const b of buildings(tx, ty)) if (Math.hypot(b.x - x, b.z - z) <= r) out.push(b)
  return out
}

const city = new City(), loaded = new Set()
function streets(x, z) {
  const tx = Math.floor(x / TILE), ty = Math.floor(-z / TILE)
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const k = tx + i + '_' + (ty + j)
    if (loaded.has(k)) continue
    loaded.add(k)
    const t = tile(tx + i, ty + j)
    if (t) city.add(tx + i, ty + j, t)
  }
}
const fronting = (b) => { streets(b.x, b.z); return !!city.nearestRoad(b.x, b.z, 45, (e) => e.kind >= 1 && e.kind <= 8 && !e.lift) }

// Read the OpenStreetMap extract. Place names match without case or spaces (Weltevredenpark).
const squash = (n) => n.toLowerCase().replace(/[^a-z]/g, '')
const places = new Map(), strips = [], massage = []
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  if (!line.trim()) continue
  const f = JSON.parse(line.replace(/^\x1e/, '')), p = f.properties
  let c = f.geometry.coordinates
  while (Array.isArray(c[0])) c = c[0]
  const [lon, lat] = c
  if (!(lat > -27.15 && lat < -25.09 && lon > 27.03 && lon < 29.1)) continue
  const [x, z] = proj.world(lat, lon)
  if (p.amenity === 'stripclub') strips.push([x, z])
  else if (p.shop === 'massage') massage.push([x, z])
  else if (p.place && p.name) { const k = squash(p.name); if (!places.has(k)) places.set(k, [x, z]) }
}

const kindIx = Object.fromEntries(shops.kinds.map((k, i) => [k, i]))
const mapped = (kind) => shops.places.filter((r) => r[0] === kindIx[kind]).map((r) => [r[1], r[2]])
const cannabisMapped = mapped('cannabis')
const near = (list, x, z, r) => list.some(([a, b]) => Math.hypot(a - x, b - z) < r)
const out = []
const taken = (x, z, r) => out.some((v) => Math.hypot(v[1] - x, v[2] - z) < r)
const quiet = (x, z) => around(x, z, 300).some((b) => QUIET.has(b.look))

// The best shopfront near a point: closest to `want` metres away, fronting a street, not yet used.
function shopfront(x, z, { reach = 1500, want = 0, adult = false } = {}) {
  const c = around(x, z, reach).filter((b) => FRONT.has(b.look) && !taken(b.x, b.z, 120))
  c.sort((a, b) => Math.abs(Math.hypot(a.x - x, a.z - z) - want) - Math.abs(Math.hypot(b.x - x, b.z - z) - want))
  for (const b of c.slice(0, 60)) {
    if (adult && (quiet(b.x, b.z) || near(massage, b.x, b.z, 400))) continue
    if (fronting(b)) return b
  }
  return null
}

const KINDS = ['cannabis', 'strip', 'parlour'], suburbs = []
const add = (kind, b, suburb = -1) => out.push([KINDS.indexOf(kind), Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10, suburb])
const report = { cannabis: { placed: [], skipped: [] }, strip: { mapped: 0, invented: 0 }, parlour: 0 }

for (const name of CHAIN) {
  const p = places.get(squash(name))
  if (!p) { report.cannabis.skipped.push(name + ' (no place node)'); continue }
  const b = shopfront(p[0], p[1])
  if (!b) { report.cannabis.skipped.push(name + ' (no shopfront)'); continue }
  if (near(cannabisMapped, b.x, b.z, 600)) { report.cannabis.skipped.push(name + ' (already mapped)'); continue }
  suburbs.push(name); add('cannabis', b, suburbs.length - 1); report.cannabis.placed.push(name)
}
for (const [x, z] of strips) {
  const b = around(x, z, 60).sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z))[0] ?? { x, z }
  add('strip', b); report.strip.mapped++
}

// Nightlife: pubs, clubs and taverns within 1 km, densest first, centres at least 4 km apart.
const night = [...mapped('pub'), ...mapped('club'), ...mapped('tavern')]
const scored = night.map(([x, z]) => ({ x, z, n: night.filter(([a, b]) => Math.hypot(a - x, b - z) < 1000).length }))
scored.sort((a, b) => b.n - a.n || a.x - b.x)
const centres = []
for (const s of scored) if (centres.every((c) => Math.hypot(c.x - s.x, c.z - s.z) >= 4000)) centres.push(s)
let si = 0, pi = 0
for (const c of centres) {
  if (si < STRIP_INVENTED && !near(strips, c.x, c.z, 3000)) {
    const b = shopfront(c.x, c.z, { reach: 1200, want: 350, adult: true })
    if (b) { add('strip', b); si++; report.strip.invented++ }
  }
  if (pi < PARLOURS) {
    const b = shopfront(c.x, c.z, { reach: 1200, want: 600, adult: true })
    if (b) { add('parlour', b); pi++; report.parlour++ }
  }
  if (si >= STRIP_INVENTED && pi >= PARLOURS) break
}

const doc = {
  note: 'Walk-in venues for public/venues.js that public/map/shops.json does not have, by kind only: no names. Coordinates are game metres (x east, z south). Rows: [kind, x, z, suburb] (suburb: index into suburbs, or -1).',
  source: 'OpenStreetMap (ODbL 1.0): amenity=stripclub, place names, and shop=massage to keep parlours clear of real businesses. Cannabis lounge suburbs: the published branch list of a Gauteng cannabis chain (suburbs only, read 2026-12-18). Strip clubs beyond the mapped ones, and every parlour, are invented and placed by the game.',
  stamp: manifest.stamp,
  kinds: KINDS,
  suburbs,
  places: out,
}
writeFileSync(new URL('public/map/venues.json', game), JSON.stringify(doc) + '\n')
console.log(JSON.stringify(report, null, 1))
console.log(out.length, 'venues')
