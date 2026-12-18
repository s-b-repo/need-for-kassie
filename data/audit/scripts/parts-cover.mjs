// How much of each OpenStreetMap building outline its building:parts cover (audit, read-only).
// tools/osm_tiles.py drops every outline that holds a part's representative point and draws the parts alone,
// so where mappers drew only the towers of a mall or a station, the rest of the building is missing in the
// game. This lists those outlines, worst first.
//
//   osmium tags-filter gauteng.osm.pbf w/building:part r/building:part -o parts.osm.pbf
//   osmium export parts.osm.pbf -f geojsonseq -o parts.geojsonseq --geometry-types=polygon
//   osmium tags-filter gauteng.osm.pbf w/building r/building -o b.osm.pbf
//   osmium export b.osm.pbf -f geojsonseq -o - --geometry-types=polygon -a id | node parts-cover.mjs parts.geojsonseq [out.csv]
//
// Coverage is sampled on a grid (about 3,000 points an outline) and ignores inner rings, so an outline
// with a courtyard reads a little less covered than it is.
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
const M = (lon, lat) => [lon * Math.cos((26 * Math.PI) / 180) * 111320, lat * 110540]
const ringM = (r) => r.map(([lo, la]) => M(lo, la))
const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c } return c }
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2) }
const box = (r) => { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of r) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; return a }
const outers = (g) => (g.type === 'Polygon' ? [g.coordinates[0]] : g.type === 'MultiPolygon' ? g.coordinates.map((p) => p[0]) : [])
// Parts and their representative points (centroid, or a vertex nudged inward when the centroid falls outside).
const parts = []
for (const line of readFileSync(process.argv[2], 'utf8').split('\n')) {
  if (!line.trim()) continue
  const f = JSON.parse(line.replace(/^\x1e/, ''))
  for (const o of outers(f.geometry)) {
    const r = ringM(o), b = box(r)
    let cx = 0, cy = 0; for (const [x, y] of r) { cx += x; cy += y } cx /= r.length; cy /= r.length
    if (!inside(r, cx, cy)) { cx = (r[0][0] + r[Math.floor(r.length / 2)][0]) / 2; cy = (r[0][1] + r[Math.floor(r.length / 2)][1]) / 2 }
    parts.push({ r, b, cx, cy })
  }
}
const G = 200, grid = new Map()
for (const p of parts) { const k = Math.floor(p.cx / G) + ',' + Math.floor(p.cy / G); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p) }
const rows = []
const rl = createInterface({ input: process.stdin })
for await (const line of rl) {
  if (!line.trim()) continue
  const f = JSON.parse(line.replace(/^\x1e/, ''))
  for (const o of outers(f.geometry)) {
    const r = ringM(o), b = box(r), mine = []
    for (let gx = Math.floor(b[0] / G); gx <= Math.floor(b[2] / G); gx++)
      for (let gy = Math.floor(b[1] / G); gy <= Math.floor(b[3] / G); gy++)
        for (const p of grid.get(gx + ',' + gy) ?? []) if (p.cx >= b[0] && p.cx <= b[2] && p.cy >= b[1] && p.cy <= b[3] && inside(r, p.cx, p.cy)) mine.push(p)
    if (!mine.length) continue
    const a = area(r), step = Math.max(1, Math.sqrt(a / 3000))
    let n = 0, hit = 0
    for (let x = b[0] + step / 2; x < b[2]; x += step)
      for (let y = b[1] + step / 2; y < b[3]; y += step) {
        if (!inside(r, x, y)) continue
        n++
        if (mine.some((p) => x >= p.b[0] && x <= p.b[2] && y >= p.b[1] && y <= p.b[3] && inside(p.r, x, y))) hit++
      }
    const cover = n ? hit / n : 1
    const [lo, la] = o[0]
    rows.push({ id: f.properties?.['@id'] ?? f.id ?? '', name: f.properties?.name ?? '', area: Math.round(a), parts: mine.length, cover: +cover.toFixed(2), lost: Math.round(a * (1 - cover)), at: `${la.toFixed(5)},${lo.toFixed(5)}` })
  }
}
rows.sort((a, b) => b.lost - a.lost)
const sum = (f) => rows.filter(f).length
console.log(`outlines dropped for parts: ${rows.length}; parts cover < 90%: ${sum((r) => r.cover < 0.9)}; < 50%: ${sum((r) => r.cover < 0.5)}; area lost ${Math.round(rows.reduce((s, r) => s + r.lost, 0) / 1000)} thousand m²`)
for (const r of rows.slice(0, 25)) console.log(JSON.stringify(r))
if (process.argv[3]) writeFileSync(process.argv[3], 'osm_way,name,area_m2,parts,cover,lost_m2,lat_lon\n' + rows.map((r) => [r.id, JSON.stringify(r.name), r.area, r.parts, r.cover, r.lost, JSON.stringify(r.at)].join(',')).join('\n') + '\n')
