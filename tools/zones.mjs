// Drift zones and speed zones on real streets: writes public/map/zones.json for public/zones.js.
//
//   node tools/zones.mjs
//
// Each zone is a stretch of one named road, found in OpenStreetMap: the twistiest 0.8-1.3 km of a road for a
// drift zone, the straightest 2-2.6 km for a speed zone. The gates below are points on that stretch (start,
// two between, end); the route between them is planned on the map pack the way the racers plan theirs
// (freeway.js plan), so the zone follows the streets the game draws. Rerun after a pack rebuild.
//
// Par: a speed zone's ideal is the average speed the bends allow (freeway.js join line.fast, capped at
// 220 km/h); the stars ask for 45, 62 and 78% of it. A drift zone asks for 1.5, 3 and 4.5 drift points a metre
// (zones.js pays about 7 a metre for a clean, full-angle slide at 55 km/h).
import { writeFileSync } from 'node:fs'

const game = new URL('../', import.meta.url)
const { plan, join, at } = await import(new URL('public/freeway.js', game))
const { projection } = await import(new URL('public/geo.js', game))
const { manifest, tile } = await import(new URL('tests/tiles.mjs', game))
const proj = projection(manifest.projection)

// [id, kind, road, area, gates [lat, lon] in driving order]
const ZONES = [
  ['westcliff', 'drift', 'Westcliff Drive', 'Westcliff', [[-26.168596, 28.023645], [-26.168049, 28.024336], [-26.167558, 28.025312], [-26.167078, 28.026274], [-26.166685, 28.027609], [-26.166376, 28.028786], [-26.166218, 28.02985], [-26.166513, 28.031026]]],
  ['klapperkop', 'drift', 'Johann Rissik Drive', 'Groenkloof', [[-25.782879, 28.217865], [-25.782744, 28.217585], [-25.782818, 28.217298], [-25.783152, 28.217152], [-25.783424, 28.217432], [-25.783586, 28.218013], [-25.783734, 28.218555], [-25.783844, 28.218879], [-25.784136, 28.218988], [-25.784377, 28.218809], [-25.78444, 28.218508], [-25.784273, 28.217748], [-25.784099, 28.217305], [-25.78386, 28.216917], [-25.783662, 28.216654], [-25.783409, 28.216339], [-25.783109, 28.2161], [-25.782757, 28.215928], [-25.782501, 28.215749], [-25.782237, 28.2153]]],
  ['saxonwold', 'drift', 'Jan Smuts Avenue', 'Saxonwold', [[-26.158357, 28.034382], [-26.157498, 28.034121], [-26.156606, 28.034406], [-26.155792, 28.034717], [-26.154989, 28.034759], [-26.154272, 28.03432], [-26.153761, 28.03352], [-26.152834, 28.032956], [-26.151815, 28.0331]]],
  ['armadale', 'drift', 'Collinder Road', 'Armadale', [[-26.27124, 27.949901], [-26.270507, 27.949466], [-26.27007, 27.94853], [-26.269583, 27.94769], [-26.268788, 27.947172], [-26.268307, 27.947817], [-26.267506, 27.948826], [-26.266656, 27.947996], [-26.266225, 27.947174], [-26.265784, 27.946989]]],
  ['tembisa', 'drift', 'Thami Mnyele Drive', 'Tembisa', [[-26.009452, 28.238768], [-26.008969, 28.238053], [-26.008152, 28.238201], [-26.007863, 28.239319], [-26.007855, 28.241184], [-26.007866, 28.242085], [-26.008359, 28.242786], [-26.009139, 28.242679], [-26.0094, 28.242323]]],
  ['treu', 'drift', 'Treu Road', 'Mayfair', [[-26.21208, 28.018361], [-26.212352, 28.018345], [-26.212967, 28.018342], [-26.213302, 28.018346], [-26.213618, 28.018392], [-26.213888, 28.018587], [-26.214069, 28.018908], [-26.214105, 28.019229], [-26.214078, 28.01953], [-26.214019, 28.020145], [-26.213964, 28.020713], [-26.213908, 28.021325], [-26.213783, 28.02254], [-26.21375, 28.022921], [-26.213767, 28.023305], [-26.213932, 28.023624], [-26.214212, 28.023831], [-26.21463, 28.023878]]],
  ['klipspruit', 'drift', 'Klipspruit Valley Road', 'Soweto', [[-26.238032, 27.913912], [-26.239039, 27.913655], [-26.239903, 27.913303], [-26.240822, 27.912541], [-26.241439, 27.911901], [-26.242208, 27.911228], [-26.242984, 27.910893], [-26.243879, 27.910753], [-26.244747, 27.910552]]],
  ['beyers', 'speed', 'Beyers Naudé Drive', 'Randpark Ridge', [[-26.106694, 27.948292], [-26.100828, 27.944363], [-26.093887, 27.939729], [-26.086551, 27.934982]]],
  ['golden', 'speed', 'Golden Highway', 'Naturena', [[-26.26596, 27.975964], [-26.270137, 27.964196], [-26.272332, 27.957846], [-26.274473, 27.951742]]],
  ['lynnwood', 'speed', 'Lynnwood Road', 'Die Wilgers', [[-25.769161, 28.329409], [-25.766995, 28.320956], [-25.765653, 28.312244], [-25.766853, 28.30407]]],
  ['main-reef', 'speed', 'Main Reef Road', 'Bosmont', [[-26.19838, 27.937489], [-26.202571, 27.94904], [-26.205392, 27.956927], [-26.20676, 27.961759]]],
  ['potgieter', 'speed', 'Hendrik Potgieter Road', 'Constantia Kloof', [[-26.13605, 27.916355], [-26.142049, 27.920257], [-26.148031, 27.923477], [-26.157229, 27.927448]]],
  ['stockwell', 'speed', 'Stockwell Avenue', 'Nancefield', [[-26.310731, 27.918525], [-26.310063, 27.912427], [-26.309388, 27.902805], [-26.308673, 27.892651]]],
  ['atterbury', 'speed', 'Atterbury Road', 'Pretoria East', [[-25.817509, 28.339485], [-25.821535, 28.341822], [-25.825104, 28.343915], [-25.838177, 28.351596]]],
]
const STEP = 6 // m between stored path points
const CAP = 220 / 3.6
const round = (v) => Math.round(v * 10) / 10

const zones = []
for (const [id, kind, road, area, gates] of ZONES) {
  const named = gates.map(([lat, lon], i) => [i ? (i === gates.length - 1 ? 'end' : 'via' + i) : 'start', ...proj.world(lat, lon)])
  const why = []
  const legs = await plan(named, async (x, y) => tile(x, y), { roads: (e) => e.kind <= 6 && e.kind !== 0, reach: 40, why })
  if (!legs) { console.warn(`SKIPPED ${id}: no route on the pack (${why.join('; ')}). Move its gates onto the road.`); continue }
  const line = join(legs)
  const path = []
  for (let s = 0; s <= line.len; s += STEP) { const p = at(line, s); path.push(round(p.x), round(p.z)) }
  const end = at(line, line.len)
  path.push(round(end.x), round(end.z))
  const first = at(line, 0)
  let par, ideal = null
  if (kind === 'speed') {
    // The average speed of a run at the bends' limits: harmonic over the 10 m steps.
    let time = 0
    for (const v of line.fast) time += 10 / Math.min(CAP, v)
    ideal = (line.fast.length * 10) / time * 3.6
    par = [0.45, 0.62, 0.78].map((k) => Math.round(ideal * k))
  } else par = [1.5, 3, 4.5].map((k) => Math.round((k * line.len) / 50) * 50)
  zones.push({ id, kind, name: `${road} ${kind === 'drift' ? 'Drift' : 'Speed'}`, road, area, metres: Math.round(line.len), heading: Math.round(((first.h * 180) / Math.PI + 360) % 360), par, ideal: ideal && Math.round(ideal), path })
  console.log(`${id.padEnd(11)} ${kind.padEnd(5)} ${String(Math.round(line.len)).padStart(5)} m  par ${par.join(' / ')}${kind === 'speed' ? ' km/h (ideal ' + Math.round(ideal) + ')' : ' points'}`)
}
writeFileSync(new URL('public/map/zones.json', game), JSON.stringify({ note: 'Drift and speed zones on OpenStreetMap streets (c) OpenStreetMap contributors, ODbL 1.0. Built by tools/zones.mjs against pack ' + manifest.stamp + '. Path: x, z pairs in metres every ' + STEP + ' m.', stamp: manifest.stamp, zones }) + '\n')
console.log(zones.length, 'zones -> public/map/zones.json')
