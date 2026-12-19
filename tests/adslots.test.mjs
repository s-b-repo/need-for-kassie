// Paid adverts on the billboards (public/adslots.js), counted by view, and the counter that receives
// the counts (tools/ad-collector.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as THREE from '../public/three.module.min.js'
import { VIEW, ATLAS, CANVAS, TALL, TALL_PLACES, PLACES, OPT_OUT, createAdSlots, createTally, crop, pick, running, viewable, webpSize, MAX_SIDE } from '../public/adslots.js'
import { createBreakers, NAMES } from '../public/breakers.js'
import { createAdBoards } from '../public/adboards.js'
import { readUnits } from '../public/units3d.js'
import { LIMITS, check, createCollector } from '../tools/ad-collector.mjs'

const { PI, sin, cos, abs } = Math
const assets = new URL('../public/assets/', import.meta.url)
const pack = () => {
  const meta = JSON.parse(readFileSync(new URL('breaker-props.json', assets)))
  const bin = readFileSync(new URL('breaker-props.bin', assets))
  return readUnits(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))
}
const SPONSORS = {
  report: '/ads/impressions',
  creatives: [
    { id: 'acme', advertiser: 'Acme', image: 'sponsor-acme.webp', weight: 3 },
    { id: 'braai', advertiser: 'Braai Co', image: 'sponsor-braai.webp', weight: 1, places: ['billboard', 'board'] },
    { id: 'later', image: 'sponsor-later.webp', start: '2099-01-01' },
    { id: 'over', image: 'sponsor-over.webp', end: '2000-01-01' },
  ],
}
// A 7 x 3 m board 8 m up at the origin, facing south (+z), and a camera in the street looking at it.
const BOARD = { corners: [[-3.5, 8, 0], [3.5, 8, 0], [3.5, 11, 0], [-3.5, 11, 0]].map((c) => new THREE.Vector3(...c)), normal: new THREE.Vector3(0, 0, 1) }
function camera(x, y, z, look = [0, 9.5, 0], fov = 60) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.5, 3000)
  c.position.set(x, y, z)
  c.lookAt(...look)
  c.updateMatrixWorld()
  return c
}

test('adverts run on their dates and places, by weight, the same one for the same board', () => {
  const today = '2027-06-01'
  assert.deepEqual(running(SPONSORS.creatives, 'billboard', today).map((c) => c.id), ['acme', 'braai'])
  // The smashed ad boards only take adverts that ask for them.
  assert.deepEqual(running(SPONSORS.creatives, 'board', today).map((c) => c.id), ['braai'])
  const counts = { acme: 0, braai: 0 }
  for (let i = 0; i < 4000; i++) counts[pick(SPONSORS.creatives, 'k' + i, 'billboard', { today }).id]++
  assert.ok(abs(counts.acme / 4000 - 0.75) < 0.04, `weight 3 of 4: ${counts.acme}`)
  assert.equal(pick(SPONSORS.creatives, 'k7', 'billboard', { today }).id, pick(SPONSORS.creatives, 'k7', 'billboard', { today }).id)
  assert.equal(pick([], 'k', 'billboard'), null)
  // A face wider than 2:1 shows a band of the picture, never a stretched one.
  const [x, y, w, h] = crop([0.25, 0.5, 0.25, 0.5], 4)
  assert.ok(abs(w / h - 1) < 1e-9 && abs(y - 0.625) < 1e-9 && x === 0.25)
  assert.deepEqual(crop([0, 0, 0.25, 0.5], 2), [0, 0, 0.25, 0.5])
})

test('a view needs 1.5 % of the screen, half the ad in sight, a 55° angle at most', () => {
  // Square on from 20 m: about 2 % of the screen (at 40 m a 7 x 3 m board is only 0.5 %).
  const near = viewable(BOARD, camera(0, 1.5, 20))
  assert.ok(near.ok && near.share > VIEW.share && near.visible === 1, JSON.stringify(near))
  // Far off it is too small.
  assert.ok(!viewable(BOARD, camera(0, 1.5, 40)).ok)
  // From well to the side the board is edge on.
  const side = viewable(BOARD, camera(30, 1.5, 10))
  assert.ok(!side.ok && side.facing < cos(VIEW.angle))
  // From behind, nothing.
  assert.ok(!viewable(BOARD, camera(0, 1.5, -20)).ok)
  // Looking away, nothing; and a building in between hides it.
  assert.ok(!viewable(BOARD, camera(0, 1.5, 20, [0, 1.5, 80])).ok)
  assert.ok(!viewable(BOARD, camera(0, 1.5, 20), { blocked: () => true }).ok)
  // Partly off the edge of the screen only what is on it counts. A long lens from 60 m, so the
  // picture is nearly flat: turned until the board's middle is on the left edge, half of it is left.
  const whole = viewable(BOARD, camera(0, 9.5, 60, [0, 9.5, 0], 10))
  const half = Math.atan(Math.tan((5 * PI) / 180) * (16 / 9))
  const edge = viewable(BOARD, camera(0, 9.5, 60, [60 * Math.tan(half), 9.5, 0], 10))
  assert.ok(abs(edge.share / whole.share - 0.5) < 0.05, `clipped to the screen: ${edge.share} of ${whole.share}`)
})

test('the tally counts one view per second in sight, again only after a break', () => {
  const t = createTally(), dt = 0.1
  let now = 0, views = 0
  // Steps of a tenth of a second.
  const run = (steps, ok) => { for (let s = 0; s < steps; s++) { now += dt; if (t.frame('b', 'acme', ok, dt, now)) views++ } }
  run(9, true)
  assert.equal(views, 0, 'not before a second')
  run(50, true)
  assert.equal(views, 1, 'one view for one long look')
  run(10, false)
  run(30, true)
  assert.equal(views, 1, 'a short break is the same look')
  run(30, false)
  run(15, true)
  assert.equal(views, 2, 'a new look after two seconds away, ten since the last')
  run(30, false)
  run(15, true)
  assert.equal(views, 2, 'but not within ten seconds of the last')
  assert.ok(abs(t.counts.get('acme').seconds - 11.9) < 1e-6, String(t.counts.get('acme').seconds))
})

test('boards show sponsors, count their views and report them; opting out stops the sending', async () => {
  const sent = [], store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  let now = 0
  const paid = createAdSlots({ manifest: SPONSORS, storage, send: (url, body) => sent.push([url, JSON.parse(body)]), now: () => now, clock: () => Date.parse('2027-06-01T10:00:00Z') })
  assert.equal(await paid.ready, 4)
  const a = paid.assign('d1', 'billboard', 7 / 3)
  assert.ok(['acme', 'braai'].includes(a.id))
  // In the atlas's pixels the part shown is the face's shape.
  assert.ok(a.rect.every((v) => v >= 0 && v <= 1))
  assert.ok(abs((a.rect[2] * CANVAS[0]) / (a.rect[3] * CANVAS[1]) - 7 / 3) < 1e-6)
  paid.show('d1', 'billboard', BOARD.corners, BOARD.normal, a.id)
  const cam = camera(0, 1.5, 20)
  let counted = []
  for (let i = 0; i < 90; i++) { now += 1 / 60; counted.push(...paid.measure(cam, { dt: 1 / 60 })) }
  assert.equal(counted.length, 1)
  assert.equal(paid.totals()[a.id].views, 1)
  const body = paid.flush()
  assert.equal(body.counts[a.id].views, 1)
  assert.deepEqual(Object.keys(body).sort(), ['counts', 'day', 'game', 'session', 'v'], 'nothing about the player')
  assert.equal(sent.length, 1)
  assert.equal(sent[0][0], '/ads/impressions')
  assert.equal(paid.flush(), null, 'nothing new, nothing sent')
  assert.equal(JSON.parse(store.get('need-for-kassie:adviews:1'))['2027-06-01'][a.id].views, 1, 'kept on this machine too')
  // Hidden (knocked down, out of range) it counts no more.
  paid.hide('d1')
  for (let i = 0; i < 120; i++) { now += 1 / 60; paid.measure(cam, { dt: 1 / 60 }) }
  assert.equal(paid.totals()[a.id].views, 1)
  // A player who opts out still sees the boards, but nothing is sent.
  store.set(OPT_OUT, 'off')
  paid.show('d1', 'billboard', BOARD.corners, BOARD.normal, a.id)
  now += 20
  for (let i = 0; i < 120; i++) { now += 1 / 60; paid.measure(cam, { dt: 1 / 60 }) }
  assert.ok(paid.flush())
  assert.equal(sent.length, 1)
  // A report path off the site is refused.
  const off = createAdSlots({ manifest: { ...SPONSORS, report: '//elsewhere.example/x' }, storage, send: (u) => sent.push(u) })
  await off.ready
  off.show('d2', 'billboard', BOARD.corners, BOARD.normal, 'acme')
  for (let i = 0; i < 90; i++) off.measure(cam, { dt: 1 / 60 })
  off.flush()
  assert.equal(sent.length, 1)
  // With no sponsors the boards keep the game's own ads.
  const none = createAdSlots({ manifest: { creatives: [] } })
  await none.ready
  assert.equal(none.assign('d1', 'billboard'), null)
})

test('a billboard drop and an ad board carry the sponsor, and stop counting once knocked down', async () => {
  const paid = createAdSlots({ manifest: SPONSORS, storage: null })
  await paid.ready
  const city = { terrain: { height: () => 0 } }
  const br = createBreakers({ pack: pack(), paid })
  const spec = { key: '0_0:1:billboard', kind: 'billboard', name: NAMES.billboard, x: 0, y: 0, z: 0, h: 0, side: 1, e: null, at: 0 }
  br.inject(spec, city)
  await br.ready
  assert.equal(paid.shown, 1)
  const d = br.drop(spec.key)
  assert.ok(d.paid && ['acme', 'braai'].includes(d.paid.id))
  // The poster faces the street the drop falls across (−z): a driver there sees it.
  let views = 0
  const cam = camera(0, 1.5, -18, [0, 9, 0])
  for (let i = 0; i < 30; i++) views += paid.measure(cam, { dt: 0.1 }).length
  assert.equal(views, 1)
  // Its back, seen from behind, is never a view.
  const back = camera(0, 1.5, 18, [0, 9, 0])
  for (let i = 0; i < 150; i++) views += paid.measure(back, { dt: 0.1 }).length
  assert.equal(views, 1)
  br.knock(spec.key, { vx: 0, vz: -20 })
  assert.equal(paid.shown, 0)
  br.dispose()
  // The smashed ad boards: only adverts booked for them.
  const ads = createAdBoards({ pack: pack(), paid })
  await ads.ready
  ads.update(1 / 60, { near: [{ i: 3, x: 0, z: 0, facing: 0, ad: { id: 'x' } }], city })
  assert.equal(paid.shown, 1)
  assert.equal(ads.board(3).paid.id, 'braai')
  ads.smash(3, { vx: 5, vz: 0 })
  assert.equal(paid.shown, 0)
  ads.dispose()
})

test('the counter takes honest reports only, keeps no address and adds them up by day', () => {
  const good = { v: 1, game: 'need-for-kassie', session: 'abc123de', day: '2027-06-01', counts: { acme: { views: 3, seconds: 14.26 } } }
  assert.deepEqual(check(good).counts, { acme: { views: 3, seconds: 14.3 } })
  for (const bad of [null, { ...good, v: 2 }, { ...good, session: 'NOT OK' }, { ...good, counts: {} }, { ...good, counts: { 'a b': { views: 1, seconds: 1 } } },
    { ...good, counts: { acme: { views: LIMITS.views + 1, seconds: 1 } } }, { ...good, counts: { acme: { views: 1.5, seconds: 1 } } }, { ...good, counts: { acme: { views: 1, seconds: -1 } } }])
    assert.equal(check(bad), null, JSON.stringify(bad))
  const dir = mkdtempSync(join(tmpdir(), 'kassie-ads-'))
  try {
    const now = () => new Date('2027-06-02T08:00:00Z')
    const ads = createCollector({ dir, now })
    assert.ok(ads.accept(good))
    assert.ok(ads.accept({ ...good, session: 'zzz999', counts: { acme: { views: 2, seconds: 5 }, braai: { views: 1, seconds: 2 } } }))
    assert.deepEqual(readdirSync(dir), ['2027-06-02.jsonl'], 'filed under the day it arrived')
    const line = JSON.parse(readFileSync(join(dir, '2027-06-02.jsonl'), 'utf8').split('\n')[0])
    assert.deepEqual(Object.keys(line).sort(), ['counts', 'session', 't'])
    assert.deepEqual(ads.rows(), [
      { day: '2027-06-02', creative: 'acme', views: 5, seconds: 19, runs: 2 },
      { day: '2027-06-02', creative: 'braai', views: 1, seconds: 2, runs: 1 },
    ])
    assert.match(ads.csv(), /^day,creative,views,seconds_in_view,runs\n2027-06-02,acme,5,19,2\n/)
    // One run cannot claim more than a day of play could show.
    let n = 0
    while (ads.accept({ ...good, session: 'flood1', counts: { acme: { views: LIMITS.views, seconds: 1 } } })) n++
    assert.ok(n * LIMITS.views <= LIMITS.perDay)
    // A restarted counter reads back what it kept.
    assert.equal(createCollector({ dir, now }).rows()[0].views, ads.rows()[0].views)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the shipped sponsor list is valid and every picture it names is there', () => {
  const list = JSON.parse(readFileSync(new URL('sponsors.json', assets)))
  assert.ok(Array.isArray(list.creatives) && list.creatives.length <= ATLAS.cols * ATLAS.rows)
  for (const c of list.creatives) {
    assert.match(c.id, /^[\w-]{1,64}$/)
    assert.match(c.image, /^[\w-]+\.webp$/)
    assert.ok(readFileSync(new URL(c.image, assets)).length > 0, c.image)
  }
  assert.ok(list.report === null || /^\/(?![\/\\])/.test(list.report))
})

test('the report is shown only to this machine, or with the key', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kassie-ads-'))
  const ask = (ads, url, address, headers = {}) =>
    new Promise((done) => {
      const res = { code: 0, writeHead(c) { this.code = c }, end() { done(this.code) } }
      ads.handle({ method: 'GET', url, socket: { remoteAddress: address }, headers }, res)
    })
  try {
    const open = createCollector({ dir })
    assert.equal(await ask(open, '/ads/report', '127.0.0.1'), 200)
    assert.equal(await ask(open, '/ads/report', '203.0.113.9'), 403)
    assert.equal(await ask(open, '/ads/report', '127.0.0.1', { 'x-forwarded-for': '203.0.113.9' }), 403, 'through a proxy it is not local')
    const keyed = createCollector({ dir, key: 's3cret-key' })
    assert.equal(await ask(keyed, '/ads/report.json?key=s3cret-key', '203.0.113.9'), 200)
    assert.equal(await ask(keyed, '/ads/report.json?key=wrong', '127.0.0.1'), 403)
    // Every way a proxy says it forwarded the request, and a public Host name, are not this machine.
    for (const h of [{ 'x-real-ip': '203.0.113.9' }, { forwarded: 'for=203.0.113.9' }, { via: '1.1 proxy' }, { host: 'ads.example.org' }])
      assert.equal(await ask(open, '/ads/report', '127.0.0.1', h), 403, JSON.stringify(h))
    assert.equal(await ask(open, '/ads/report', '127.0.0.1', { host: 'localhost:8787' }), 200)
    // The key in a header, compared in constant time; a wrong length is just wrong.
    assert.equal(await ask(keyed, '/ads/report', '203.0.113.9', { 'x-ads-key': 's3cret-key' }), 200)
    assert.equal(await ask(keyed, '/ads/report', '203.0.113.9', { 'x-ads-key': 's' }), 403)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('a sponsor picture\'s size is read from its WebP header before it is decoded; a huge canvas is refused', () => {
  const hex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16))
  // The first 30 bytes of real 300 × 150 files made by ImageMagick: lossy, lossless, and lossy with alpha.
  assert.deepEqual(webpSize(hex('52494646b80000005745425056503820ac000000b00d009d012a2c019600')), { w: 300, h: 150 })
  assert.deepEqual(webpSize(hex('5249464624000000574542505650384c170000002f2b4125000710fd8ffe')), { w: 300, h: 150 })
  assert.deepEqual(webpSize(hex('52494646e400000057454250565038580a000000100000002b0100950000')), { w: 300, h: 150 })
  // A lossless header declaring 16383 × 16383: a few bytes that would decode to a gigabyte.
  const bomb = hex('5249464624000000574542505650384c170000002f2b4125000710fd8ffe')
  bomb[21] = 0xfe; bomb[22] = 0xff; bomb[23] = 0xff; bomb[24] = 0x0f
  const big = webpSize(bomb)
  assert.ok(big.w > MAX_SIDE[0] && big.h > MAX_SIDE[1], 'the bomb is seen as too big')
  // Not a WebP at all.
  assert.equal(webpSize(new Uint8Array(40)), null)
  assert.equal(webpSize(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null)
})

test('the collector takes a bounded number of reports and runs a day, so made-up runs cannot fill the disk', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kassie-ads-'))
  let day = '2026-12-19T10:00:00Z'
  const now = () => new Date(day)
  const report = (session) => ({ v: 1, game: 'test', session, day: '2026-12-19', counts: { acme: { views: 1, seconds: 1 } } })
  try {
    const ads = createCollector({ dir, now, maxLines: 50, maxRuns: 10 })
    let ok = 0
    for (let i = 0; i < 40; i++) if (ads.accept(report('run' + String(i).padStart(2, '0')))) ok++
    assert.equal(ok, 10, 'ten runs a day')
    for (let i = 0; i < 80; i++) ads.accept(report('run00'))
    assert.equal(readFileSync(join(dir, '2026-12-19.jsonl'), 'utf8').trim().split('\n').length, 50, 'fifty lines a day')
    // The next day starts afresh.
    day = '2026-12-20T10:00:00Z'
    assert.ok(ads.accept(report('run99')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('upright places show a creative\'s tall picture, cropped from its 2:3 cell; no tall, not shown there', async () => {
  const manifest = { creatives: [
    { id: 'wide', image: 'sponsor-wide.webp', places: ['roadside', 'shelter', 'wall', 'rank'] },
    { id: 'both', image: 'sponsor-both.webp', tall: 'sponsor-both-tall.webp', places: ['shelter', 'roadside'] },
    { id: 'upright', tall: 'sponsor-up-tall.webp', places: ['wall', 'roadside'] },
    { id: 'bad', tall: '../x.webp', places: ['wall'] },
  ] }
  const ads = createAdSlots({ manifest, load: false })
  await ads.ready
  assert.deepEqual(ads.creatives.map((c) => c.id), ['wide', 'both', 'upright'])
  assert.ok(['roadside', 'rank', 'shelter', 'wall'].every((p) => PLACES.includes(p)) && TALL_PLACES.join() === 'shelter,wall')
  for (let i = 0; i < 40; i++) {
    const s = ads.assign('shelter:' + i, 'shelter', 1.16 / 1.66)
    assert.equal(s.id, 'both')
    // In the upright row (v below the landscape cells), and the face's own shape in pixels.
    assert.ok(s.rect[1] >= 0 && s.rect[1] + s.rect[3] <= TALL.h / CANVAS[1] + 1e-9)
    assert.ok(abs((s.rect[2] * CANVAS[0]) / (s.rect[3] * CANVAS[1]) - 1.16 / 1.66) < 1e-6)
    const w = ads.assign('wall:' + i, 'wall')
    assert.ok(['both', 'upright'].includes(w?.id) || w === null)
    const r = ads.assign('road:' + i, 'roadside', 2)
    assert.ok(['wide', 'both'].includes(r.id), 'a tall-only advert is not on a wide face')
    assert.ok(r.rect[1] >= TALL.h / CANVAS[1] - 1e-9)
  }
  assert.ok(abs(crop([0, 0, 0.125, 0.4], 2 / 3, 2 / 3)[2] - 0.125) < 1e-12)
})

test('an ad network takes the cells the sponsors leave, hears its views, and none of them is ours to report', async () => {
  let now = 0
  const sent = []
  const paid = createAdSlots({ manifest: SPONSORS, send: (u, b) => sent.push(JSON.parse(b)), now: () => now, clock: () => Date.parse('2027-06-01T10:00:00Z'), storage: { getItem: () => null, setItem() {} } })
  await paid.ready
  const heard = [], frames = []
  let fn = null, list = [
    { id: 'net-w1', places: ['billboard', 'roadside'], wide: true },
    { id: 'net-t1', places: ['shelter', 'wall'], tall: true },
    { id: 'acme', places: ['billboard'], wide: true }, // a sponsor's id: refused
    { id: '../x', places: ['billboard'] },
  ]
  const net = {
    get creatives() { return list },
    draw: () => false, frame: (dt) => frames.push(dt), seen: (id, v) => heard.push([id, v]),
    changed(f) { fn = f; return () => { fn = null } }, disposed: false, dispose() { this.disposed = true },
  }
  let told = 0
  paid.changed(() => told++)
  const detach = paid.attach(net)
  assert.ok(told >= 1, 'the boards are told to look again')
  assert.deepEqual(paid.creatives.filter((c) => c.network).map((c) => c.id), ['net-w1', 'net-t1'])
  // Upright places can only get the network's tall one; roadside only the wide one.
  assert.equal(paid.assign('s1', 'shelter').id, 'net-t1')
  assert.equal(paid.assign('r1', 'roadside').id, 'net-w1')
  // A board carrying it: the network hears its best view; ours never counts it.
  paid.show('n1', 'billboard', BOARD.corners, BOARD.normal, 'net-w1')
  const cam = camera(0, 1.5, 20)
  for (let i = 0; i < 90; i++) { now += 1 / 60; paid.measure(cam, { dt: 1 / 60 }) }
  assert.equal(frames.length, 90, 'net.frame every frame')
  const w1 = heard.filter(([id]) => id === 'net-w1'), t1 = heard.filter(([id]) => id === 'net-t1')
  assert.ok(w1.length >= 8 && w1.every(([, v]) => v && v.share > 0.015 && v.visible > 0.5))
  assert.ok(t1.length >= 8 && t1.every(([, v]) => v === null), 'not on any board: told so')
  assert.equal(paid.totals()['net-w1'], undefined)
  paid.flush()
  assert.ok(!sent.some((b) => b.counts['net-w1']))
  // It loses its tall advert: relisted.
  list = list.filter((c) => c.id !== 'net-t1')
  fn()
  assert.equal(paid.assign('s2', 'shelter'), null)
  detach()
  assert.ok(!paid.creatives.some((c) => c.network))
  assert.equal(fn, null)
  paid.attach(net)
  paid.dispose()
  assert.ok(net.disposed)
})
