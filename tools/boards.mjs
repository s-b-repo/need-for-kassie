// Smashable ad boards to collect: writes public/map/boards.json for public/boards.js.
//
//   osmium tags-filter <gauteng.osm.pbf> w/highway=trunk,primary,secondary n/advertising -o boards.osm.pbf
//   osmium export boards.osm.pbf -f geojsonseq -o boards.geojsonseq
//   node tools/boards.mjs boards.geojsonseq
//
// Every billboard OpenStreetMap maps in the pack's core (34 at the end of 2026) gets a board. The rest stand
// beside main roads (trunk, primary, secondary) about every kilometre, picked at least 1.2 km apart, in the
// cities between Vereeniging and Pretoria. Each stands on the verge to the left of the traffic it faces, off the
// carriageway (checked with the pack's City.offRoad) and outside buildings. The faces are invented ads
// (banter.js BOARD_ADS). Rerun after a pack rebuild.
import { readFileSync, writeFileSync } from 'node:fs'

const game = new URL('../', import.meta.url)
const { projection } = await import(new URL('public/geo.js', game))
const { manifest, tile } = await import(new URL('tests/tiles.mjs', game))
const { City, TILE } = await import(new URL('public/roam.js', game))
const { BOARD_ADS } = await import(new URL('public/banter.js', game))
const proj = projection(manifest.projection)

const CORE = { lat: [-26.72, -25.6], lon: [27.7, 28.5] }
const EVERY = 1000, APART = 1200, TOTAL = 150
const inCore = (lat, lon) => lat >= CORE.lat[0] && lat <= CORE.lat[1] && lon >= CORE.lon[0] && lon <= CORE.lon[1]
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s) }

const mapped = [], beside = []
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  if (!line.trim()) continue
  const f = JSON.parse(line.replace(/^\x1e/, '')), p = f.properties, g = f.geometry
  if (p.advertising && g.type === 'Point') {
    const [lon, lat] = g.coordinates
    if (inCore(lat, lon)) mapped.push(proj.world(lat, lon))
  } else if (['trunk', 'primary', 'secondary'].includes(p.highway) && g.type === 'LineString') {
    let run = EVERY / 2
    for (let i = 1; i < g.coordinates.length; i++) {
      const [lo0, la0] = g.coordinates[i - 1], [lo1, la1] = g.coordinates[i]
      if (!inCore(la1, lo1)) continue
      const a = proj.world(la0, lo0), b = proj.world(la1, lo1), l = Math.hypot(b[0] - a[0], b[1] - a[1])
      run += l
      if (run >= EVERY) { run = 0; beside.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) }
    }
  }
}
// The City holds the streets of the tiles we look at; tiles load as needed.
const city = new City(), loaded = new Set()
function streets(x, z) {
  const tx = Math.floor(x / TILE), ty = Math.floor(-z / TILE)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const k = tx + i + '_' + (ty + j)
      if (loaded.has(k)) continue
      loaded.add(k)
      const t = tile(tx + i, ty + j)
      if (t) city.add(tx + i, ty + j, t)
    }
}
// A spot on the left verge of the nearest main road, facing the traffic that comes along it.
function place([x, z], reach) {
  streets(x, z)
  const r = city.nearestRoad(x, z, reach, (e) => e.kind >= 1 && e.kind <= 4)
  if (!r) return null
  for (const side of [1, -1]) {
    // Forward along the road is (sin h, -cos h); its left is (-cos h, -sin h).
    const h = side === 1 ? r.h : r.h + Math.PI
    const off = r.e.width / 2 + 4
    const bx = r.x - Math.cos(h) * off, bz = r.z - Math.sin(h) * off
    if (city.offRoad(bx, bz) < 1.5 || city.inBuilding(bx, bz)) continue
    // The board faces drivers coming towards it: back along the road.
    return [Math.round(bx * 10) / 10, Math.round(bz * 10) / 10, Math.round((((h * 180) / Math.PI + 180) % 360 + 360) % 360)]
  }
  return null
}
const boards = []
const far = (x, z, apart) => boards.every((b) => Math.hypot(b[0] - x, b[1] - z) >= apart)
for (const p of mapped) { const b = place(p, 40); if (b && far(b[0], b[1], 150)) boards.push(b) }
const fromMap = boards.length
beside.sort((a, b) => hash(a[0], a[1]) - hash(b[0], b[1]))
for (const p of beside) {
  if (boards.length >= TOTAL) break
  if (!far(p[0], p[1], APART)) continue
  const b = place(p, 25)
  if (b && far(b[0], b[1], APART)) boards.push(b)
}
const out = boards.map((b, i) => [...b, i % BOARD_ADS.length])
writeFileSync(new URL('public/map/boards.json', game), JSON.stringify({
  note: 'Smashable ad boards: [x, z, facing degrees (0 north), ad index into banter.js BOARD_ADS]. Beside OpenStreetMap roads and billboards, (c) OpenStreetMap contributors, ODbL 1.0. Built by tools/boards.mjs against pack ' + manifest.stamp + '.',
  stamp: manifest.stamp, mapped: fromMap, boards: out,
}) + '\n')
console.log(`${mapped.length} mapped billboards, ${beside.length} roadside spots -> ${out.length} boards -> public/map/boards.json`)
