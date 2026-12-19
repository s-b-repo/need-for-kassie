#!/usr/bin/env node
// The N1 at four lanes each way, as a game choice: the stretches where OpenStreetMap gives an N1
// carriageway fewer than four lanes, as game-space polylines, for networks.js and city.js to draw wider.
// The real road is two lanes a side for most of its length outside the Johannesburg–Pretoria stretch;
// this list says so (`was`) and marks every entry `game: true`. It is not a source fact.
//
// Reads public/map/n1.json (tools/n1_research.py) for the carriageway ways of each section, takes their
// geometry and tags from the extract with osmium (getid, then export), projects them with the game's own
// geo.js and writes n1.json `widen`, leaving every other key as it was:
//
//   widen: { lanes: 4, game: true, why, ways: [{ way, dir, was, lanes, side, bridge, points: [[x, z], ...] }] }
//     dir     'north' or 'south': the carriageway the way belongs to (n1.json directions)
//     was     the OSM lanes tag (null when the way has none)
//     side    where the new lanes go: 'left' of the way's direction of travel on a one-way carriageway
//             (the median is on the right in South Africa, so it stays put), 'both' on a two-way way
//     points  game space (x east, z south), metres, simplified to 0.5 m
//
// Only the parts inside the province outline are listed: the map, and the drive, stop there.
//
// Usage: node tools/n1_widen.mjs [--pbf data/osm/south-africa-*.osm.pbf] [--n1 public/map/n1.json]
// Needs osmium. Reads only the extract; nothing is fetched. About a minute: getid reads the whole file.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { projection } from '../public/geo.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
const n1Path = arg('--n1', join(ROOT, 'public/map/n1.json'))
const pbf = arg('--pbf', readdirSync(join(ROOT, 'data/osm')).filter((f) => /^south-africa-.*\.osm\.pbf$/.test(f)).sort().map((f) => join(ROOT, 'data/osm', f)).pop())
export const LANES = 4

const n1Text = readFileSync(n1Path, 'utf8')
const n1 = JSON.parse(n1Text)
const manifest = JSON.parse(readFileSync(join(ROOT, 'public/map/index.json'), 'utf8'))
// The province outline (overview.json boundary: rings of x east, y north). The map stops at it, and so
// does driving: past it the run ends (farewell.js), so nothing beyond needs widening.
const rings = JSON.parse(readFileSync(join(ROOT, 'public/map/overview.json'), 'utf8')).boundary
function inside(x, z) {
  const y = -z
  let odd = false
  for (const r of rings)
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
      if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd
  return odd
}
// The runs of a line inside the province, each with one point beyond at either end so it reaches the edge.
function clip(pts) {
  const runs = []
  let run = null
  pts.forEach((p, i) => {
    if (inside(p[0], p[1])) {
      if (!run) runs.push((run = i > 0 ? [pts[i - 1]] : []))
      run.push(p)
    } else if (run) {
      run.push(p)
      run = null
    }
  })
  return runs.filter((r) => r.length >= 2)
}
const proj = projection(manifest.projection)
if (n1.pack && n1.pack !== manifest.stamp) console.warn(`n1.json is for pack ${n1.pack}, the map is ${manifest.stamp}`)

// Each way's section, and the way the corridor runs there (toward higher km, which is 'north').
const sectionOf = new Map()
n1.sections.forEach((s, i) => s.osm.forEach((id) => sectionOf.set(id, i)))
const starts = n1.sections.map((s) => proj.world(s.start[0], s.start[1]))
const end = proj.world(...n1.carriageways.north.to)
const corridor = starts.map((p, i) => { const q = starts[i + 1] ?? end; return [q[0] - p[0], q[1] - p[1]] })

const tmp = mkdtempSync(join(tmpdir(), 'n1-widen-'))
let features
try {
  const ids = join(tmp, 'ids.txt'), ways = join(tmp, 'ways.osm.pbf'), out = join(tmp, 'ways.geojsonseq')
  writeFileSync(ids, [...sectionOf.keys()].map((id) => 'w' + id).join('\n') + '\n')
  execFileSync('osmium', ['getid', '-r', '-i', ids, pbf, '-o', ways, '--overwrite', '--no-progress'], { stdio: 'inherit' })
  execFileSync('osmium', ['export', ways, '-f', 'geojsonseq', '-a', 'id', '-o', out, '--overwrite', '--no-progress'], { stdio: 'inherit' })
  features = readFileSync(out, 'utf8').split('\n').map((l) => l.replace(/^\x1e/, '').trim()).filter(Boolean).map((l) => JSON.parse(l))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

// Douglas–Peucker in game space.
function simplify(pts, tol) {
  if (pts.length < 3) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = keep[pts.length - 1] = 1
  const stack = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()
    const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1
    let far = -1, at = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dz - (pts[i][1] - az) * dx) / len
      if (d > far) { far = d; at = i }
    }
    if (far > tol) { keep[at] = 1; stack.push([a, at], [at, b]) }
  }
  return pts.filter((_, i) => keep[i])
}

const widen = []
let seen = 0
for (const f of features) {
  const id = Number(String(f.properties['@id'] ?? f.properties.id ?? f.id ?? '').replace(/^w/, ''))
  if (!sectionOf.has(id) || f.geometry?.type !== 'LineString') continue
  seen++
  const tags = f.properties
  const was = Number.isFinite(parseInt(tags.lanes, 10)) ? parseInt(tags.lanes, 10) : null
  if (was !== null && was >= LANES) continue
  const all = f.geometry.coordinates.map(([lon, lat]) => proj.world(lat, lon))
  const oneway = tags.oneway === 'yes' || tags.oneway === '1' || tags.highway === 'motorway' && tags.oneway !== 'no'
  const c = corridor[sectionOf.get(id)], dx = all.at(-1)[0] - all[0][0], dz = all.at(-1)[1] - all[0][1]
  for (const pts of clip(all))
    widen.push({
      way: id,
      dir: dx * c[0] + dz * c[1] >= 0 ? 'north' : 'south',
      was,
      lanes: LANES,
      side: oneway ? 'left' : 'both',
      bridge: tags.bridge && tags.bridge !== 'no' ? true : undefined,
      points: simplify(pts, 0.5).map(([x, z]) => [Math.round(x * 10) / 10, Math.round(z * 10) / 10]),
    })
}
if (seen < sectionOf.size * 0.95) throw new Error(`only ${seen} of ${sectionOf.size} N1 ways found in ${pbf}`)
widen.sort((a, b) => a.way - b.way || a.points[0][1] - b.points[0][1])

const metres = (w) => w.points.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - w.points[i - 1][0], p[1] - w.points[i - 1][1]) : 0), 0)
n1.widen = {
  lanes: LANES,
  game: true,
  why: 'A game choice: the N1 is drawn with four lanes each way along its whole length in the map. OpenStreetMap, ' +
    'which these ways come from, gives them fewer (was); outside the Johannesburg–Pretoria stretch the real road is ' +
    'mostly two lanes a side. The new lanes go on the outside, so the median stays where it is. Only the parts ' +
    'inside the province outline (overview.json boundary), where the map is, are listed.',
  made: 'tools/n1_widen.mjs',
  ways: widen,
}
// Spliced in as the last key, so the rest of the file stays byte for byte as n1_research.py wrote it.
const body = n1Text.includes('\n "widen": ') ? n1Text.slice(0, n1Text.indexOf(',\n "widen": ')) : n1Text.trimEnd().replace(/\n}$/, '')
const block = JSON.stringify({ widen: n1.widen }, null, 1).slice(2, -2)
writeFileSync(n1Path, body + ',\n' + block + '\n}\n')
JSON.parse(readFileSync(n1Path, 'utf8'))
const km = { north: 0, south: 0 }
for (const w of widen) km[w.dir] += metres(w) / 1000
console.log(`${widen.length} of ${seen} N1 ways widened to ${LANES} lanes: ${km.north.toFixed(1)} km north, ${km.south.toFixed(1)} km south; ` +
  `${widen.filter((w) => w.bridge).length} on bridges, ${widen.filter((w) => w.side === 'both').length} two-way`)
