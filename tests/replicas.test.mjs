// The landmarks (public/landmarks.js) and the toll gantries and plazas (public/tollgates.js, saFeatures.js) on the real map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, openSync, readFileSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { City, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { LANDMARKS, createLandmarks, pylonsOf, SPANS } from '../public/landmarks.js'
import { createTollgates, gantryKit, plazaKit, lanesOf, PAY } from '../public/tollgates.js'
import { TOLLS } from '../public/saFeatures.js'
import { decode } from '../public/barriers.js'
import { wallsOf } from '../public/sight.js'

const map = new URL('../public/map/', import.meta.url), json = (f) => JSON.parse(readFileSync(new URL(f, map)))
const proj = projection(json('index.json').projection), world = (lat, lon) => proj.world(lat, lon)
const packed = existsSync(new URL('tiles.pack', map)), skip = !packed && 'tiles.pack not downloaded'
function around(lat, lon) {
  const idx = json('tiles.idx.json'), fd = openSync(new URL('tiles.pack', map)), city = new City(), [x, z] = world(lat, lon)
  city.scenery = false
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const tx = Math.floor(x / TILE) + i, ty = Math.floor(-z / TILE) + j, r = idx[tx + '_' + ty]
    if (!r) continue
    const b = Buffer.alloc(r[1])
    readSync(fd, b, 0, r[1], r[0])
    city.add(tx, ty, JSON.parse(gunzipSync(b)))
  }
  return city
}
const finite = (g) => g.attributes.position.array.every(Number.isFinite) && g.attributes.normal.array.every(Number.isFinite)

test('every landmark finds its own outlines, stands on them, and takes the plain walls away', { skip }, () => {
  for (const l of LANDMARKS) {
    const city = around(...l.at), marks = createLandmarks({ world, ground: () => 0 })
    for (const t of city.tiles.values()) marks.add(t, city)
    const s = marks.up.get(l.id), [x, z] = world(...l.at)
    assert.ok(s, l.id + ' found')
    assert.ok(Math.hypot(s.x - x, s.z - z) < 80, l.id + ' in its place')
    const gone = [...city.tiles.values()].flatMap((t) => t.buildings).filter((b) => b.replica)
    assert.ok(gone.length >= (l.need ?? 1) && gone.every((b) => b.replica === (l.how ?? 'gone')), l.id)
    const g = s.group.children[0].geometry
    assert.ok(finite(g), l.id)
    g.computeBoundingBox()
    const most = Math.max(...gone.map((b) => b.h))
    assert.ok(g.boundingBox.max.y > (l.id === 'union' ? 15 : l.tall ? l.tall * 0.9 : most * 0.95) && g.boundingBox.max.y < (l.tall ? l.tall * 1.12 : most + 20), `${l.id} is ${g.boundingBox.max.y} m, ${most} on the map`)
    assert.ok(s.triangles > 1500 && s.triangles < 45000, `${l.id}: ${s.triangles} triangles`)
    if (l.bowl) assert.ok(marks.covers(s.x, s.z) && !marks.covers(s.x + 260, s.z))
    // A thing drawn as a model hides nothing by its old outline.
    const t = [...city.tiles.values()].find((q) => q.buildings.some((b) => b.replica))
    for (const b of t.buildings) if (b.replica === 'gone') b.view = { wn: 0 }
    assert.ok(wallsOf(t).every((w) => w.b.replica !== 'gone'))
    for (const q of city.tiles.values()) marks.remove(q)
    assert.equal(marks.up.size, 0)
  }
})

test('the Mandela Bridge has its two pairs of pylons, the tall ones to the north, clear of the road', { skip }, () => {
  const city = around(-26.1969, 28.0342), marks = createLandmarks({ world, ground: () => 0 })
  for (const t of city.tiles.values()) marks.add(t, city)
  const s = marks.up.get('mandela')
  assert.ok(s)
  assert.equal(s.posts.length, 4)
  const zs = s.posts.map((p) => p.z), e = [...city.tiles.values()].flatMap((t) => t.edges).find((q) => /mandela bridge/i.test(q.name) && q.len > 150), q = pylonsOf(e)
  assert.ok(Math.abs(q.b - q.a - SPANS.main) < 1e-6 && q.a > 0 && q.b < q.L, 'both pylons stand on the mapped deck')
  assert.ok(Math.max(...zs) - Math.min(...zs) > 150)
  for (const p of s.posts) { const r = city.nearestRoad(p.x, p.z, 30, (o) => o === e); assert.ok(r.d > e.width / 2 + p.r, String(r.d)) }
})

test('every toll charged stands on a surveyed gantry or plaza, under its name', () => {
  const file = json('barriers.json'), points = Object.keys(file.tiles).flatMap((id) => { const [tx, ty] = id.split('_').map(Number); return decode(file.tiles[id], { tx, ty, id }, file.names).points.filter((p) => p.kind === 'plaza' || p.kind === 'tollgantry') })
  assert.ok(TOLLS.length > 50)
  assert.equal(new Set(TOLLS.map((t) => t.id)).size, TOLLS.length)
  for (const t of TOLLS) for (const [lat, lon] of t.at) {
    const [x, z] = world(lat, lon)
    assert.ok(points.some((p) => Math.hypot(p.x - x, p.z - z) < 3 && t.name.startsWith(p.name.replace(/ \((West|East)\)/, ''))), t.name)
  }
})

const plaza = (o = {}) => ({ kind: 'plaza', name: 'Test Plaza', x: 0, y: 0, z: 0, h: 0, width: 14, lanes: 4, offs: [-7.8, -3.5, 0, 3.5, 7.8], oneway: true, roofed: false, ...o })
test('a boom lifts for a car that slows down, and breaks for one that does not', () => {
  const run = (v, mph) => {
    const gates = createTollgates({}), t = plaza(), car = { x: -5.2, y: 0, z: 60, vx: 0, vz: -v, speed: v }
    gates.sync([t])
    const news = []
    let up = 0
    for (let k = 0; k < 900 && car.z > -20; k++) {
      car.z -= v / 60
      news.push(...gates.update(1 / 60, { car }))
      if (car.z < -1 && car.z > -4) up = Math.max(up, t.gates[0].up)
    }
    for (let k = 0; k < 120; k++) gates.update(1 / 60, { car })
    return { news, up, t, gates, mph }
  }
  const slow = run(PAY - 3), fast = run(30)
  assert.equal(slow.news.length, 0)
  assert.ok(slow.up > 0.9)
  assert.equal(slow.t.gates[0].up, 0, 'down again behind it')
  assert.equal(fast.news.length, 1)
  assert.equal(fast.news[0].name, 'Test Plaza')
  assert.ok(fast.t.gates[0].broken > 0 && fast.t.gates.slice(1).every((g) => !g.broken), 'only the lane it was in')
  for (let k = 0; k < 60 * 50; k++) fast.gates.update(1 / 60, { car: { x: 0, y: 0, z: -200, vx: 0, vz: 0 } })
  assert.equal(fast.t.gates[0].broken, 0, 'mended')
})

test('each lane of a plaza has one boom that reaches across it and not into the next; gantries fit their road', () => {
  for (const t of [plaza(), plaza({ oneway: false }), plaza({ lanes: 2, width: 7, offs: [-4.3, 0, 4.3], oneway: false })]) {
    const gates = lanesOf(t)
    assert.equal(gates.length, t.lanes)
    for (const g of gates) {
      const end = g.px - g.s * g.len
      assert.ok(Math.abs(end - g.mid) < g.half + 0.01 && (end - g.mid) * g.s < 0, 'past the middle of its lane, not beyond it')
    }
    t.gates = gates
    assert.ok(plazaKit(t).triangles < 16000)
  }
  for (const [span, lanes] of [[12, 2], [24, 5], [34, 6]]) {
    const k = gantryKit({ span, lanes, width: lanes * 3.5, off: 0 }), g = k.geometry()
    g.computeBoundingBox()
    assert.ok(finite(g) && k.triangles < 12000, String(k.triangles))
    // Nothing hangs into the traffic.
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < span / 2 - 1.3) assert.ok(p.getY(i) > 5.4, String(p.getY(i)))
  }
})
