// tools/sponsor.mjs: the sponsor list it writes is one the game shows as written, the pictures obey the game's
// own size rules, and the report turns views into amounts.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { main, picture } from '../tools/sponsor.mjs'
import { cleanSponsors, ADS } from '../online.mjs'

// A WebP header (VP8X) declaring a w x h canvas: all the game reads before decoding.
function webp(w, h, pad = 0) {
  const b = Buffer.alloc(30 + pad)
  b.write('RIFF', 0); b.writeUInt32LE(22 + pad, 4); b.write('WEBP', 8); b.write('VP8X', 12); b.writeUInt32LE(10, 16)
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3)
  return b
}
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'kassie-sponsor-')), site = join(dir, 'site'), lines = []
  const file = (name, bytes) => { writeFileSync(join(dir, name), bytes); return join(dir, name) }
  const run = (...argv) => main([...argv, '--site', site], { env: {}, out: (l) => lines.push(l), now: () => Date.parse('2027-02-10T12:00:00Z') })
  const list = () => JSON.parse(readFileSync(join(site, 'need-for-kassie', 'ads', 'sponsors.json'), 'utf8'))
  return { dir, site, file, run, list, lines, done: () => rmSync(dir, { recursive: true, force: true }) }
}

test('pictures: 2:1 wide and 2:3 tall WebP within the game\'s limits', () => {
  assert.deepEqual(picture(webp(1024, 512)), { w: 1024, h: 512 })
  assert.deepEqual(picture(webp(512, 768), true), { w: 512, h: 768 })
  assert.throws(() => picture(webp(1000, 1000)), /not 2:1/)
  assert.throws(() => picture(webp(1024, 512), true), /not 2:3/)
  assert.throws(() => picture(webp(8192, 4096)), /at most 4096 x 2048/)
  assert.throws(() => picture(webp(1200, 1800), true), /at most 1024 x 1536/)
  assert.throws(() => picture(Buffer.from('a PNG, not a WebP, honestly......')), /not a WebP/)
  assert.throws(() => picture(webp(1024, 512, 2.1 * 1024 * 1024)), /at most 2 MB/)
})

test('add, list, stop and remove write a list the game shows as written', async () => {
  const t = setup()
  try {
    const wide = t.file('w.webp', webp(1024, 512)), tall = t.file('t.webp', webp(512, 768))
    await t.run('add', 'acme-winter', '--advertiser', 'Acme Tyres', '--image', wide, '--tall', tall, '--start', '2027-01-01', '--end', '2027-03-31')
    let json = t.list()
    assert.equal(json.report, ADS + 'impressions')
    const c = json.creatives[0]
    assert.deepEqual(c, { id: 'acme-winter', advertiser: 'Acme Tyres', image: 'acme-winter.webp', places: ['billboard', 'board', 'roadside', 'shelter', 'wall', 'rank'], weight: 1, tall: 'acme-winter-tall.webp', start: '2027-01-01', end: '2027-03-31' })
    assert.deepEqual(readdirSync(join(t.site, 'need-for-kassie', 'ads')).sort(), ['acme-winter-tall.webp', 'acme-winter.webp', 'sponsors.json'])
    // The game's own reading keeps every field and forwards the views.
    const seen = cleanSponsors(json)
    assert.ok(seen.forward)
    assert.deepEqual(seen.sponsors.creatives[0], c)
    // Without a tall picture the upright places are refused, and the default leaves them out.
    await assert.rejects(t.run('add', 'b', '--advertiser', 'B', '--image', wide, '--places', 'roadside,wall'), /wall needs a --tall picture/)
    await t.run('add', 'b', '--advertiser', 'B', '--image', wide)
    assert.deepEqual(t.list().creatives[1].places, ['billboard', 'board', 'roadside', 'rank'])
    // Bad input never reaches the list.
    await assert.rejects(t.run('add', 'Bad Id', '--advertiser', 'X', '--image', wide), /advert id/)
    await assert.rejects(t.run('add', 'x', '--advertiser', 'X', '--image', t.file('sq.webp', webp(600, 600))), /not 2:1/)
    await assert.rejects(t.run('add', 'x', '--advertiser', 'X', '--image', wide, '--weight', '0'), /weight/)
    await assert.rejects(t.run('add', 'x', '--advertiser', 'X', '--image', wide, '--start', '2027-05-01', '--end', '2027-04-01'), /after/)
    await assert.rejects(t.run('add', 'x', '--advertiser', 'X', '--image', wide, '--places', 'moon'), /no place called moon/)
    assert.equal(t.list().creatives.length, 2)
    // At most 8.
    for (let i = 0; i < 6; i++) await t.run('add', 'n' + i, '--advertiser', 'N', '--image', wide)
    await assert.rejects(t.run('add', 'n9', '--advertiser', 'N', '--image', wide), /already 8/)
    await t.run('add', 'n0', '--advertiser', 'N2', '--image', wide) // replacing is fine
    assert.equal(t.list().creatives.find((x) => x.id === 'n0').advertiser, 'N2')
    // stop ends it yesterday; remove deletes it and its pictures.
    await t.run('stop', 'acme-winter')
    assert.equal(t.list().creatives[0].end, '2027-02-09')
    await t.run('remove', 'acme-winter')
    json = t.list()
    assert.ok(!json.creatives.some((x) => x.id === 'acme-winter'))
    assert.ok(!existsSync(join(t.site, 'need-for-kassie', 'ads', 'acme-winter.webp')))
    assert.ok(!existsSync(join(t.site, 'need-for-kassie', 'ads', 'acme-winter-tall.webp')))
    await t.run('list')
    assert.ok(t.lines.some((l) => l.startsWith('b ')))
    await assert.rejects(main(['list'], { env: {}, out: () => {} }), /--site DIR/)
  } finally { t.done() }
})

test('report: views by advert, priced per thousand, the key only in a header', async () => {
  const t = setup()
  try {
    const calls = []
    const fetch = async (url, opts) => {
      calls.push({ url, opts })
      return { ok: true, status: 200, json: async () => ({ from: '2027-01-01', to: '2027-01-31', rows: [
        { day: '2027-01-01', creative: 'acme-winter', advertiser: 'Acme Tyres', views: 1500, seconds: 4000, runs: 9, addresses: 7, refused_run: 0, refused_address: 0 },
        { day: '2027-01-02', creative: 'acme-winter', advertiser: 'Acme Tyres', views: 500, seconds: 1000, runs: 3, addresses: 3, refused_run: 20, refused_address: 0 },
        { day: '2027-01-02', creative: 'b', advertiser: '=SUM(A1)', views: 250, seconds: 600, runs: 2, addresses: 2, refused_run: 0, refused_address: 0 },
      ] }) }
    }
    const rates = t.file('rates.json', JSON.stringify({ 'Acme Tyres': 40, b: 80 })), csv = join(t.dir, 'out.csv'), lines = []
    const r = await main(['report', '--from', '2027-01-01', '--to', '2027-01-31', '--rates', rates, '--csv', csv], { env: { KASSIE_ADS_KEY: 'k3y' }, fetch, out: (l) => lines.push(l) })
    assert.equal(calls[0].url, ADS + 'report.json?from=2027-01-01&to=2027-01-31')
    assert.equal(calls[0].opts.headers['X-Ads-Key'], 'k3y')
    assert.ok(!lines.join('\n').includes('k3y'), 'the key is never printed')
    assert.equal(r.total, 2000 / 1000 * 40 + 250 / 1000 * 80)
    const acme = r.list.find((a) => a.creative === 'acme-winter')
    assert.equal(acme.views, 2000)
    assert.equal(acme.refused, 20)
    const text = readFileSync(csv, 'utf8')
    assert.match(text, /^advertiser,creative,views/)
    assert.match(text, /\n'=SUM\(A1\),b,250/, 'a formula-like cell is defused for spreadsheets')
    await assert.rejects(main(['report'], { env: {}, fetch, out: () => {} }), /KASSIE_ADS_KEY/)
    await assert.rejects(main(['report'], { env: { KASSIE_ADS_KEY: 'x' }, fetch: async () => ({ ok: false, status: 401 }), out: () => {} }), /wrong key/)
  } finally { t.done() }
})
