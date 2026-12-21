// What the game service fetches from the internet (online.mjs) and how play.mjs serves it: the version
// check against the GitHub releases and the adverts from cybersec.org.za. No test here touches the
// network: fetch is a fake, and play.mjs runs with --offline.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync } from 'node:fs'
import { REPO, ADS, ADS_HOST, AGENT, LIMITS, MAX_SIDE, TALL_SIDE, webpSize, parseVersion, compareVersions, latestRelease, checkVersion, cleanSponsors, createAdSource } from '../online.mjs'

// The first 30 bytes of a real 300 × 150 lossy WebP made by ImageMagick, padded.
const webp = (n = 64) => { const b = Buffer.alloc(n); Buffer.from('52494646b80000005745425056503820ac000000b00d009d012a2c019600', 'hex').copy(b); return b }
// A fake fetch: answers from a table of url -> body (object: JSON, Buffer: bytes, number: status).
function fake(table) {
  const calls = []
  const fn = async (url, opts) => {
    calls.push({ url, opts })
    const v = table[url]
    if (v === undefined || typeof v === 'number') return { ok: false, status: v ?? 404, headers: new Map() }
    if (v instanceof Error) throw v
    const bytes = Buffer.isBuffer(v) ? v : Buffer.from(JSON.stringify(v))
    return { ok: true, status: 200, headers: new Map([['content-length', String(bytes.length)]]), arrayBuffer: async () => bytes }
  }
  fn.calls = calls
  return fn
}
const RELEASES = `https://api.github.com/repos/${REPO}/releases?per_page=30`
const release = (tag, extra = {}) => ({ tag_name: tag, html_url: `https://github.com/${REPO}/releases/tag/${tag}`, draft: false, prerelease: false, ...extra })

test('versions are MAJOR.MINOR.PATCH, compared as numbers', () => {
  assert.deepEqual(parseVersion('v0.3.0'), [0, 3, 0])
  assert.deepEqual(parseVersion('1.10.2'), [1, 10, 2])
  assert.equal(parseVersion('map-b4379e618f04'), null)
  assert.equal(parseVersion('v1.2'), null)
  assert.equal(compareVersions('0.10.0', 'v0.9.9'), 1)
  assert.equal(compareVersions('v0.3.0', '0.3.0'), 0)
  assert.equal(compareVersions('0.3.0', '0.3.1'), -1)
  assert.ok(Number.isNaN(compareVersions('0.3', '0.3.0')))
})

test('the latest release: the highest version tag, never a draft, a pre-release or a map release', () => {
  const list = [release('map-b4379e618f04'), release('v0.9.9'), release('v0.10.0'), release('v0.11.0', { draft: true }), release('v1.0.0', { prerelease: true }), release('v0.4.0', { html_url: 'https://evil.example/x' })]
  const best = latestRelease(list)
  assert.equal(best.version, '0.10.0')
  assert.equal(best.url, `https://github.com/${REPO}/releases/tag/v0.10.0`)
  assert.equal(latestRelease([release('v0.4.0', { html_url: 'https://evil.example/x' })]).url, `https://github.com/${REPO}/releases`, 'a link off the project is not used')
  assert.equal(latestRelease([release('map-1')]), null)
  assert.equal(latestRelease(null), null)
})

test('the version check says whether this copy is current, older or newer, and fails quietly', async () => {
  const list = [release('v0.3.0'), release('map-b4379e618f04')]
  const f = fake({ [RELEASES]: list })
  assert.equal((await checkVersion({ version: '0.3.0', fetch: f })).state, 'current')
  const call = f.calls[0]
  assert.equal(call.url, RELEASES)
  assert.equal(call.opts.headers['User-Agent'], AGENT, 'a fixed name, nothing about the player')
  assert.equal(call.opts.redirect, 'error')
  assert.equal(call.opts.credentials, 'omit')
  const old = await checkVersion({ version: '0.2.9', fetch: f })
  assert.equal(old.state, 'outdated')
  assert.equal(old.latest, '0.3.0')
  assert.equal((await checkVersion({ version: '0.4.0', fetch: f })).state, 'development')
  assert.equal((await checkVersion({ version: '0.3.0', fetch: fake({ [RELEASES]: [release('map-1')] }) })).state, 'no-release')
  const limited = await checkVersion({ version: '0.3.0', fetch: fake({ [RELEASES]: 403 }) })
  assert.equal(limited.state, 'unknown')
  assert.match(limited.error, /403/)
  assert.equal((await checkVersion({ version: '0.3.0', fetch: fake({ [RELEASES]: new Error('ENOTFOUND') }) })).state, 'unknown')
  assert.equal((await checkVersion({ version: '0.3.0', fetch: fake({ [RELEASES]: Buffer.from('not json') }) })).state, 'unknown')
  assert.equal((await checkVersion({ version: '0.3.0', fetch: fake({ [RELEASES]: Buffer.alloc(LIMITS.releases + 1, 32) }) })).state, 'unknown', 'too large')
  const none = fake({})
  assert.equal((await checkVersion({ version: '0.3.0', fetch: none, online: false })).state, 'offline')
  assert.equal(none.calls.length, 0, 'offline: nothing is fetched')
})

test('an advert list is checked: names, pictures, places and where views may be sent', () => {
  const list = cleanSponsors({
    report: `https://${ADS_HOST}/need-for-kassie/ads/views`,
    rotate: 99999,
    creatives: [
      { id: 'ok-1', image: 'ok-1.webp', advertiser: 'A'.repeat(200), places: ['board', 'nowhere'], start: '2027-01-01', end: 'soon' },
      { id: 'bad id', image: 'x.webp' },
      { id: 'up', image: '../up.webp' },
      { id: 'png', image: 'x.png' },
      { id: 'far', image: 'https://evil.example/x.webp' },
      ...Array.from({ length: 12 }, (_, i) => ({ id: 'n' + i, image: `n${i}.webp` })),
    ],
  })
  assert.equal(list.forward, `https://${ADS_HOST}/need-for-kassie/ads/views`)
  assert.equal(list.sponsors.report, '/ads/impressions', 'the page reports to the game service only')
  assert.equal(list.sponsors.rotate, 3600)
  assert.equal(list.sponsors.creatives.length, LIMITS.creatives)
  const first = list.sponsors.creatives[0]
  assert.deepEqual([first.id, first.advertiser.length, first.places, first.start, first.end], ['ok-1', 80, ['board'], '2027-01-01', undefined])
  assert.ok(list.sponsors.creatives.slice(1).every((c) => /^n\d+$/.test(c.id) && c.places[0] === 'billboard'))
  for (const report of ['http://' + ADS_HOST + '/x', 'https://evil.example/x', `https://${ADS_HOST}.evil.example/x`, `https://${ADS_HOST}:8443/x`, `https://u:p@${ADS_HOST}/x`, '/ads/impressions', null]) {
    const c = cleanSponsors({ report, creatives: [] })
    assert.equal(c.forward, null, String(report))
    assert.equal(c.sponsors.report, null)
  }
  assert.equal(cleanSponsors(null), null)
  assert.equal(cleanSponsors([1, 2]), null)
})

test('the advert source: fetched from cybersec.org.za, cached, pictures checked, views sent on', async () => {
  let clock = 0
  const f = fake({
    [ADS + 'sponsors.json']: { report: `https://${ADS_HOST}/need-for-kassie/ads/views`, creatives: [{ id: 'a', image: 'a.webp' }, { id: 'b', image: 'b.webp' }] },
    [ADS + 'a.webp']: webp(),
    [ADS + 'b.webp']: Buffer.from('<html>not a picture</html>'),
    [`https://${ADS_HOST}/need-for-kassie/ads/views`]: {},
  })
  const ads = createAdSource({ fetch: f, now: () => clock })
  assert.equal(ADS.startsWith(`https://${ADS_HOST}/`), true)
  assert.equal((await ads.sponsors()).creatives.length, 2)
  await ads.sponsors()
  assert.equal(f.calls.filter((c) => c.url.endsWith('sponsors.json')).length, 1, 'cached')
  clock += LIMITS.ttl + 1
  await ads.sponsors()
  assert.equal(f.calls.filter((c) => c.url.endsWith('sponsors.json')).length, 2, 'fetched again after the cache time')
  assert.ok((await ads.image('a.webp')).equals(webp()))
  assert.equal(await ads.image('b.webp'), null, 'not a WebP')
  assert.equal(await ads.image('c.webp'), null, 'not on the list')
  assert.equal(await ads.image('../a.webp'), null)
  assert.ok(f.calls.every((c) => c.url.startsWith(`https://${ADS_HOST}/`) && c.opts.redirect === 'error'))
  assert.equal(await ads.report({ v: 1, session: 'abcd1234', day: '2026-12-18', counts: {} }), true)
  const sent = f.calls.at(-1)
  assert.equal(sent.opts.method, 'POST')
  assert.deepEqual(Object.keys(JSON.parse(sent.opts.body)), ['v', 'session', 'day', 'counts'])
  // No list, or no report address in it: nothing is sent.
  const quiet = createAdSource({ fetch: fake({ [ADS + 'sponsors.json']: { creatives: [] } }) })
  await quiet.sponsors()
  assert.equal(await quiet.report({ v: 1 }), false)
  const down = createAdSource({ fetch: fake({}) })
  assert.equal(await down.sponsors(), null)
  // Offline: nothing at all is fetched.
  const none = fake({})
  const off = createAdSource({ fetch: none, online: false })
  assert.equal(await off.sponsors(), null)
  assert.equal(await off.image('a.webp'), null)
  assert.equal(await off.report({ v: 1 }), false)
  assert.equal(none.calls.length, 0)
})

test('a sponsor picture is kept only if its WebP header declares a canvas of at most 4096 × 2048', async () => {
  const { webpSize: pageSize, MAX_SIDE: pageMax } = await import('../public/adslots.js')
  assert.deepEqual(MAX_SIDE, pageMax, 'the server and the page refuse the same sizes')
  // The first 30 bytes of real 300 × 150 files made by ImageMagick: lossy, lossless, and lossy with alpha.
  const real = ['52494646b80000005745425056503820ac000000b00d009d012a2c019600',
    '5249464624000000574542505650384c170000002f2b4125000710fd8ffe',
    '52494646e400000057454250565038580a000000100000002b0100950000'].map((h) => Buffer.from(h, 'hex'))
  for (const b of real) {
    assert.deepEqual(webpSize(b), { w: 300, h: 150 })
    assert.deepEqual(webpSize(b), pageSize(new Uint8Array(b)), 'the same reading as public/adslots.js')
  }
  // A lossless header declaring 16383 × 16383, and the bare magic bytes the old check let through.
  const bomb = Buffer.from(real[1]); bomb[21] = 0xfe; bomb[22] = 0xff; bomb[23] = 0xff; bomb[24] = 0x0f
  const bare = Buffer.alloc(64); bare.write('RIFF', 0, 'latin1'); bare.write('WEBP', 8, 'latin1')
  const f = fake({
    [ADS + 'sponsors.json']: { creatives: ['ok', 'bomb', 'bare'].map((id) => ({ id, image: id + '.webp' })) },
    [ADS + 'ok.webp']: webp(), [ADS + 'bomb.webp']: bomb, [ADS + 'bare.webp']: bare,
  })
  const ads = createAdSource({ fetch: f })
  assert.ok(await ads.image('ok.webp'))
  assert.equal(await ads.image('bomb.webp'), null, 'a huge canvas is refused before it is cached')
  assert.equal(await ads.image('bare.webp'), null, 'magic bytes alone are not a picture')
})

test('an advert may book the new places and carry a tall 2:3 picture, which is size-checked like the wide one', async () => {
  const listed = cleanSponsors({ creatives: [
    { id: 'a', image: 'a.webp', tall: 'a-tall.webp', places: ['roadside', 'shelter', 'wall', 'rank', 'billboard', 'nowhere'] },
    { id: 'b', image: 'b.webp', places: ['shelter', 'wall'] }, // upright places with no tall picture
    { id: 'c', image: 'c.webp', tall: '../c.webp', places: ['wall', 'rank'] },
  ] }).sponsors.creatives
  assert.deepEqual(listed[0].places, ['roadside', 'shelter', 'wall', 'rank', 'billboard'])
  assert.equal(listed[0].tall, 'a-tall.webp')
  assert.deepEqual(listed[1].places, ['billboard'], 'nothing left to show: the default place')
  assert.equal(listed[2].tall, undefined)
  assert.deepEqual(listed[2].places, ['rank'])
  assert.deepEqual(TALL_SIDE, [1024, 1536])
  // weight 0 is a paused advert (adslots.js and the view-report Worker both read it so), and stays 0.
  const w = cleanSponsors({ creatives: [{ id: 'p', image: 'p.webp', weight: 0 }, { id: 'q', image: 'q.webp' }] }).sponsors.creatives
  assert.deepEqual(w.map((c) => c.weight), [0, 1])
  // Real ImageMagick headers: 512 × 768 (2:3), 600 × 600 (square) and 1200 × 1800 (2:3 but too big).
  const head = (h) => { const b = Buffer.alloc(64); Buffer.from(h, 'hex').copy(b); return b }
  const good = head('524946466603000057454250565038205a030000f056009d012a00020003')
  const square = head('5249464624030000574542505650382018030000b051009d012a58025802')
  const big = head('524946462c100000574542505650382020100000f0cd019d012ab0040807')
  assert.deepEqual(webpSize(good), { w: 512, h: 768 })
  const f = fake({
    [ADS + 'sponsors.json']: { creatives: [
      { id: 'g', image: 'g.webp', tall: 'g-tall.webp', places: ['shelter'] },
      { id: 's', image: 's.webp', tall: 's-tall.webp', places: ['wall'] },
      { id: 'x', image: 'x.webp', tall: 'x-tall.webp', places: ['wall'] },
    ] },
    [ADS + 'g-tall.webp']: good, [ADS + 's-tall.webp']: square, [ADS + 'x-tall.webp']: big,
    [ADS + 'g.webp']: good,
  })
  const ads = createAdSource({ fetch: f })
  assert.ok(await ads.image('g-tall.webp'), 'a 2:3 picture inside the limit')
  assert.equal(await ads.image('s-tall.webp'), null, 'not 2:3')
  assert.equal(await ads.image('x-tall.webp'), null, 'too big for a tall picture')
  assert.ok(await ads.image('g.webp'), 'a portrait picture is still a valid wide one: it fits 4096 × 2048')
  // A tall image stays cached across a sponsor-list refresh (not evicted just because it is tall).
  const before = f.calls.filter((c) => c.url.endsWith('g-tall.webp')).length
  const refresh = fake({ [ADS + 'sponsors.json']: { creatives: [{ id: 'g', image: 'g.webp', tall: 'g-tall.webp', places: ['shelter'] }] }, [ADS + 'g-tall.webp']: good })
  let clock = 0
  const cached = createAdSource({ fetch: refresh, now: () => clock })
  assert.ok(await cached.image('g-tall.webp'))
  clock += LIMITS.ttl + 1
  await cached.sponsors()
  assert.ok(await cached.image('g-tall.webp'))
  assert.equal(refresh.calls.filter((c) => c.url.endsWith('g-tall.webp')).length, before, 'tall picture stays cached')
})

test('play.mjs --offline: the version says offline, the shipped advert list is served, other sites are refused', { timeout: 15000 }, async (t) => {
  const launcher = spawn(process.execPath, ['play.mjs', '--no-open', '--offline'], { cwd: new URL('../', import.meta.url), stdio: ['ignore', 'pipe', 'inherit'] })
  t.after(() => launcher.kill())
  const lines = createInterface({ input: launcher.stdout })[Symbol.asyncIterator]()
  await lines.next()
  const { host, origin } = new URL((await lines.next()).value)
  const at = (path) => `http://${host}${path}`
  // The page: no forms may post anywhere (form-action does not fall back to default-src).
  const page = await fetch(at('/'))
  assert.match(page.headers.get('content-security-policy') ?? '', /form-action 'none'/)
  await page.arrayBuffer()
  const v = await (await fetch(at('/version.json'))).json()
  assert.equal(v.state, 'offline')
  assert.ok(parseVersion(v.version))
  const list = await fetch(at('/ads/sponsors.json'))
  assert.equal(list.status, 200)
  assert.ok(Array.isArray((await list.json()).creatives))
  assert.equal((await fetch(at('/ads/none-such.webp'))).status, 404)
  const report = JSON.stringify({ v: 1, game: 'kassie', session: 'abcd1234', day: '2026-12-18', counts: { x: { views: 1, seconds: 1 } } })
  for (const o of ['http://evil.example', 'null']) assert.equal((await fetch(at('/ads/impressions'), { method: 'POST', body: report, headers: { Origin: o } })).status, 404, o)
  const had = existsSync(new URL('../data/ads/', import.meta.url))
  assert.equal((await fetch(at('/ads/impressions'), { method: 'POST', body: '{"v":2}', headers: { Origin: origin } })).status, 400)
  assert.equal(existsSync(new URL('../data/ads/', import.meta.url)), had, 'a refused report writes nothing')
})
