// The ad sites (public/adsites.js) and their models (tools/adsite_assets.py → adsite-props).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { readUnits } from '../public/units3d.js'
import { createAdSlots, TALL_PLACES } from '../public/adslots.js'
import { BOARD_ADS } from '../public/banter.js'
import { decodeSites, cornersOf, shelterFaces, createAdSites, houseAd, tallCell, KINDS, FACE, DEPTH, PANEL, POLE_R, CAP, TALL, RANGE } from '../public/adsites.js'

const { abs, hypot, PI, sin, cos } = Math
const near = (a, b, e = 1e-6) => abs(a - b) <= e
const assets = new URL('../public/assets/', import.meta.url)
function pack() {
  const meta = JSON.parse(readFileSync(new URL('adsite-props.json', assets)))
  const bin = readFileSync(new URL('adsite-props.bin', assets))
  return readUnits(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))
}
const maps = { wide: new THREE.DataTexture(new Uint8Array(4), 1, 1), tall: new THREE.DataTexture(new Uint8Array(4), 1, 1) }
// barriers.js's stand(): model +z (the shelter's open front) along (dx, dz).
const stand = (x, y, z, dx, dz) => [dz, 0, -dx, 0, 0, 1, 0, 0, dx, 0, dz, 0, x, y, z, 1]

const DATA = {
  stamp: 'test', kinds: KINDS,
  tiles: {
    // A one-faced board facing east, a back-to-back one facing north, a rank banner and a wall poster.
    '0_0': [[0, 1000, 1000, 90, 120, 60, 70, 1], [0, 2000, 1000, 0, 120, 60, 75, 2], [3, 1500, 1200, 180, 30, 15, 22], [2, 1600, 1100, 270, 24, 36, 6]],
    '1_0': [[1, 100, 100, 0, 12, 18, 3], ['wall', 'x', 1, 0, 12, 18, 5], [2, 100, 100, 0, 9999, 18, 5]],
    'bad': [[0, 1, 1, 0, 120, 60, 70]],
  },
}

test('rows become faces: dm from the tile corner, y north, heading the way the face looks; shelter rows and nonsense left out', () => {
  const s = decodeSites(DATA)
  assert.equal(s.length, 4)
  const [east, north, rank, wall] = s
  assert.equal(east.key, 'roadside:0_0:0')
  assert.ok(near(east.x, 100) && near(east.z, -100) && near(east.w, 12) && near(east.h, 6) && near(east.bottom, 7))
  assert.ok(near(east.nx, 1) && near(east.nz, 0, 1e-12), 'heading 90: the face looks east')
  assert.equal(east.sides, 1)
  // The column stands behind the face: DEPTH[0] for one face, halfway between two.
  assert.ok(near(east.pole.x, 100 - DEPTH[0]) && near(east.pole.z, -100))
  assert.equal(north.sides, 2)
  assert.ok(near(north.nz, -1) && near(north.pole.z, -100 + DEPTH[1] / 2))
  assert.equal(rank.kind, 'rank')
  assert.ok(near(rank.nz, 1), 'heading 180 looks south (+z)')
  assert.equal(wall.kind, 'wall')
  assert.ok(near(wall.nx, -1))
  assert.ok(!s.some((x) => x.kind === 'shelter'), 'shelters come from barriers.js')
})

test('a face\'s corners go round it as seen from in front, and its normal is the way it looks', () => {
  const [east] = decodeSites(DATA)
  const f = { origin: new THREE.Vector3(east.x, 7, east.z), normal: new THREE.Vector3(east.nx, 0, east.nz), w: east.w, h: east.h }
  const c = cornersOf(f)
  const n = c[1].clone().sub(c[0]).cross(c[3].clone().sub(c[0])).normalize()
  assert.ok(n.distanceTo(f.normal) < 1e-9)
  // Looking west at an east-facing face, the viewer's left is south.
  assert.ok(c[0].z > c[1].z && near(c[0].y, 7) && near(c[2].y, 13))
})

test('a shelter\'s panel: two faces on the model\'s panel, back to back, across the road edge', () => {
  // A road running north (heading 0); the kerb's outward side is west, the shelter's front looks east.
  const m = stand(10, 2, -50, 1, 0)
  const [o, i] = shelterFaces({ key: 't:0', m })
  assert.equal(o.key, 'shelter:t:0:o')
  assert.ok(o.normal.dot(i.normal) < -0.999, 'they look opposite ways')
  // Along the road (z), perpendicular to the shelter's front (x).
  assert.ok(abs(o.normal.x) < 1e-9 && abs(abs(o.normal.z) - 1) < 1e-9)
  assert.ok(near(o.origin.y, 2 + PANEL.bottom) && near(o.w, PANEL.w) && near(o.h, PANEL.h))
  // The panel is the shelter's -x end: model x -2.045 and -1.855 along the model's +x (world +z here,
  // as model +x is (dz, -dx) = (0, -1)·... from stand()).
  const ax = new THREE.Vector3(m[0], m[1], m[2])
  const along = (p) => p.clone().sub(new THREE.Vector3(10, 2, -50)).dot(ax)
  assert.ok(near(along(o.origin), PANEL.out) && near(along(i.origin), PANEL.in))
  // The outer face looks away from the shelter, the inner one into it.
  assert.ok(o.normal.dot(ax) < 0 && i.normal.dot(ax) > 0)
})

test('the models are in the pack, under their limits, and built to the sizes adsites.js scales from', () => {
  const p = pack()
  for (const name of ['ads-foot', 'ads-shaft', 'ads-head1', 'ads-head2', 'ads-rankpost', 'ads-rankframe']) assert.ok(p.props[name]?.shell, name)
  assert.deepEqual(p.meta.face, FACE)
  assert.deepEqual(p.meta.depth, DEPTH)
  const h1 = p.props['ads-head1'], h2 = p.props['ads-head2']
  assert.ok(h1.lamp && h2.lamp, 'floodlights')
  // Game axes: the face looks -z from z = 0; the column is behind it (+z).
  assert.ok(near(h1.max[0], FACE[0] / 2 + 0.25, 0.1) && near(h1.min[0], -FACE[0] / 2 - 0.25, 0.1))
  assert.ok(h1.max[2] > DEPTH[0] + 0.3 && h1.max[2] < DEPTH[0] + 0.9)
  assert.ok(h1.min[2] < -0.9 && h1.min[2] > -1.8, 'the catwalk and lights in front')
  assert.ok(h2.max[2] > DEPTH[1] + 0.9 && h2.max[2] < DEPTH[1] + 1.8, 'a catwalk behind the second face')
  // The column tube runs 0..1; the foot is a little over a metre.
  assert.ok(near(p.props['ads-shaft'].min[1], 0, 0.01) && near(p.props['ads-shaft'].max[1], 1, 0.01))
  assert.ok(p.props['ads-foot'].max[1] > 1.1 && p.props['ads-foot'].max[1] < 1.6, 'up to the hatch')
  // Within reach of the plinth for collisions.
  assert.ok(p.props['ads-foot'].max[0] <= POLE_R + 0.05)
  const total = Object.values(p.props).reduce((s, x) => s + x.triangles, 0)
  assert.ok(total < 5000, total + ' triangles')
})

test('drawn round the car: faces, structures and paid adverts where a sponsor booked the place', async () => {
  const paid = createAdSlots({ manifest: { creatives: [
    { id: 'wide-one', image: 'sponsor-w.webp', places: ['roadside', 'rank'] },
    { id: 'tall-one', image: 'sponsor-t.webp', tall: 'sponsor-t-tall.webp', places: ['shelter', 'wall'] },
  ] }, load: false })
  await paid.ready
  const shelters = [{ key: 'q:0', m: stand(150, 0, -60, 1, 0), x: 150, z: -60 }]
  const lent = []
  const barriers = { shelters: () => shelters, lend: (fn) => { lent.push(fn); return () => lent.splice(lent.indexOf(fn), 1) } }
  const scene = new THREE.Scene()
  const sites = createAdSites({ scene, barriers, data: DATA, pack: pack(), paid, maps, load: false, ground: () => 1 })
  await sites.ready
  sites.update(1, { x: 150, z: -100, night: 1 })
  assert.equal(sites.counts.roadside, 3, 'one face and a back-to-back pair')
  assert.equal(sites.counts.rank, 1)
  assert.equal(sites.counts.wall, 1)
  assert.equal(sites.counts.shelter, 2)
  assert.equal(paid.shown, 7, 'every face carries a booked advert')
  // A tall face takes the upright picture, a wide face the 2:1 one.
  const tall = sites.faces.find((f) => f.kind === 'wall'), wide = sites.faces.find((f) => f.kind === 'rank')
  assert.equal(paid.assign(tall.key, tall.place).id, 'tall-one')
  assert.equal(paid.assign(wide.key, wide.place).id, 'wide-one')
  // The quads stand where adslots measures them.
  const mesh = scene.getObjectByName('ad-faces-wide'), m = new THREE.Matrix4()
  const k = sites.faces.filter((f) => !TALL_PLACES.includes(f.place)).indexOf(wide)
  mesh.getMatrixAt(k, m)
  const want = cornersOf(wide)
  const quad = [[0.5, 0, 0], [-0.5, 0, 0], [-0.5, 1, 0], [0.5, 1, 0]].map((v) => new THREE.Vector3(...v).applyMatrix4(m))
  quad.forEach((q, i) => assert.ok(q.distanceTo(want[i]) < 1e-3, 'corner ' + i)) // float32 matrices
  // The structures: a foot, a column and a head per roadside board, a frame and two posts per banner.
  const count = (name) => scene.getObjectByName(name).count
  assert.equal(count('ads-foot'), 2)
  assert.equal(count('ads-shaft'), 2)
  assert.equal(count('ads-head1') + count('ads-head2'), 2)
  assert.equal(count('ads-rankpost'), 2)
  // The monopoles are solid, through barriers.js.
  assert.equal(lent.length, 1)
  const [pole] = lent[0](100 - DEPTH[0], -100, 5)
  assert.ok(pole && near(pole.r, POLE_R) && near(pole.y, 1))
  // Far away, nothing is drawn and nothing is counted.
  sites.update(1, { x: 50000, z: 50000 })
  assert.equal(sites.counts.faces, 0)
  assert.equal(paid.shown, 0)
  sites.dispose()
  assert.equal(lent.length, 0)
  assert.equal(scene.getObjectByName('ad-sites'), undefined)
})

test('the game\'s own adverts fill unbooked faces, the same one for the same face, upright on tall faces', async () => {
  const paid = createAdSlots({ manifest: { creatives: [] }, load: false })
  await paid.ready
  const scene = new THREE.Scene()
  const sites = createAdSites({ scene, data: DATA, pack: pack(), paid, maps, load: false })
  await sites.ready
  sites.update(1, { x: 150, z: -100 })
  assert.equal(paid.shown, 0)
  assert.ok(sites.counts.faces >= 5)
  for (const f of sites.faces) assert.ok(houseAd(f.key) >= 0 && houseAd(f.key) < BOARD_ADS.length)
  assert.equal(houseAd('wall:0_0:3'), houseAd('wall:0_0:3'))
  assert.ok(BOARD_ADS.length <= TALL.cols * TALL.rows, 'every advert has an upright cell')
  const c = tallCell(BOARD_ADS.length - 1)
  assert.ok(c[0] >= 0 && c[1] >= 0 && c[0] + c[2] <= 1 + 1e-9 && c[1] + c[3] <= 1 + 1e-9)
  // Caps hold however many sites are near.
  assert.ok(CAP.wide >= 64 && CAP.tall >= 64 && RANGE.roadside > RANGE.wall)
  sites.dispose()
})
