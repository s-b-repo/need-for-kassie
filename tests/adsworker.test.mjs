// The sponsor-view Worker (tools/ads-worker), run in Node: node:sqlite (Node 22.5 or later) stands in for D1,
// with the real schema.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { makeWorker } from '../tools/ads-worker/src/index.js'
import { check, share, csv, dayOk, LIMITS } from '../tools/ads-worker/src/core.js'

// Just enough of D1: prepare().bind().first() / .all() / .run(), and batch() in one transaction.
function d1() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('../tools/ads-worker/schema.sql', import.meta.url), 'utf8'))
  const statement = (sql, args = []) => ({
    sql, args,
    bind: (...a) => statement(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => (db.prepare(sql).run(...args), { success: true }),
  })
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    async batch(list) {
      db.exec('BEGIN')
      try { for (const s of list) db.prepare(s.sql).run(...s.args); db.exec('COMMIT') } catch (e) { db.exec('ROLLBACK'); throw e }
      return list.map(() => ({ success: true }))
    },
  }
}

const SPONSORS = { creatives: [
  { id: 'acme-jan', advertiser: 'Acme Tyres', image: 'sponsor-acme-jan.webp', start: '2027-01-01', end: '2027-01-31' },
  { id: 'kota-king', advertiser: '=HYPERLINK("x")', image: 'sponsor-kota.webp' },
] }
const DAY = '2027-01-10'
function setup() {
  let t = Date.parse(DAY + 'T12:00:00Z')
  const worker = makeWorker({ fetchFn: async () => new Response(JSON.stringify(SPONSORS)), now: () => t })
  const env = { DB: d1(), SPONSORS: 'https://cybersec.org.za/need-for-kassie/ads/sponsors.json', ADS_KEY: 'k3y-for-tests', SALT: 'salt' }
  const post = (body, ip = '198.51.100.7') => worker.fetch(new Request('https://cybersec.org.za/need-for-kassie/ads/impressions', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip } }), env)
  const get = (q = '', key = env.ADS_KEY, path = 'report') => worker.fetch(new Request(`https://cybersec.org.za/need-for-kassie/ads/${path}${q}`, { headers: key ? { 'X-Ads-Key': key } : {} }), env)
  return { worker, env, post, get, tick: (s) => (t += s * 1000) }
}
const report = (session, counts, day = DAY) => ({ v: 1, game: 'need-for-kassie', version: '0.4.0', session, day, counts })

test('a report is credited, a made-up advert and junk are not', async () => {
  const { post, env, tick } = setup()
  assert.equal((await post(report('run1', { 'acme-jan': { views: 3, seconds: 7.5 }, 'nope-ad': { views: 5, seconds: 2 } }))).status, 204)
  const v = env.DB.raw.prepare('SELECT * FROM views').all()
  assert.deepEqual(v.map((r) => [r.creative, r.views, r.seconds]), [['acme-jan', 3, 7.5]])
  assert.equal(env.DB.raw.prepare("SELECT views FROM refused WHERE why = 'unknown'").get().views, 5)
  assert.equal((await post('{nope')).status, 400)
  assert.equal((await post(report('run2', { 'acme-jan': { views: 999, seconds: 1 } }))).status, 400, 'more views than 30 s of play can give')
  assert.equal((await post(report('run2', { 'acme-jan': { views: 1, seconds: 1 } }, '2026-01-01'))).status, 400, 'a day long past')
  assert.equal((await post('x'.repeat(LIMITS.bytes + 1))).status, 413)
  assert.equal((await post('é'.repeat(LIMITS.bytes / 2 + 1))).status, 413, 'UTF-8 byte length is enforced, not UTF-16 length')
  // An address is kept only as a salted hash.
  const who = env.DB.raw.prepare('SELECT who FROM runs').get().who
  assert.match(who, /^[0-9a-f]{24}$/)
  assert.ok(!JSON.stringify(env.DB.raw.prepare('SELECT * FROM runs').all()).includes('198.51.100.7'))
  // Too soon from the same run.
  assert.equal((await post(report('run1', { 'acme-jan': { views: 1, seconds: 1 } }))).status, 429)
  tick(LIMITS.gap)
  assert.equal((await post(report('run1', { 'acme-jan': { views: 1, seconds: 1 } }))).status, 204)
  assert.equal(env.DB.raw.prepare('SELECT views FROM views').get().views, 4)
})

test('daily caps per run and per address; the rest is refused with its reason', async () => {
  const { post, env, tick } = setup()
  for (let i = 0; i < 20; i++) { assert.equal((await post(report('greedy', { 'kota-king': { views: 120, seconds: 60 } }))).status, 204); tick(LIMITS.gap) }
  assert.equal(env.DB.raw.prepare("SELECT views FROM runs WHERE session = 'greedy'").get().views, LIMITS.run)
  assert.equal(env.DB.raw.prepare("SELECT views FROM refused WHERE why = 'run'").get().views, 20 * 120 - LIMITS.run)
  // Many made-up runs from one address stop at the address cap.
  let credited = 0
  for (let i = 0; i < 200; i++) { await post(report('fake' + i, { 'kota-king': { views: 120, seconds: 1 } }), '203.0.113.9'); }
  credited = env.DB.raw.prepare("SELECT SUM(views) AS n FROM runs WHERE session LIKE 'fake%'").get().n
  assert.equal(credited, LIMITS.address)
})

test('the invoice report needs the key, and is safe to open in a spreadsheet', async () => {
  const { post, get, tick, env } = setup()
  await post(report('run1', { 'acme-jan': { views: 10, seconds: 20 }, 'kota-king': { views: 4, seconds: 9 } }))
  tick(LIMITS.gap)
  await post(report('run2', { 'acme-jan': { views: 5, seconds: 5 } }), '192.0.2.44')
  env.DB.raw.prepare("INSERT INTO refused (day, creative, why, views) VALUES (?, ?, ?, ?)").run(DAY, 'acme-jan', 'bogus', 9)
  assert.equal((await get('', null)).status, 401)
  assert.equal((await get('', 'wrong')).status, 401)
  const r = await get('?from=2027-01-01&to=2027-01-31')
  assert.equal(r.status, 200)
  const lines = (await r.text()).trim().split('\n')
  assert.equal(lines[0], 'day,creative,advertiser,views,seconds,runs,addresses,refused_run,refused_address')
  assert.equal(lines[1], '2027-01-10,acme-jan,Acme Tyres,15,25,2,2,0,0')
  assert.ok(lines[2].startsWith(`2027-01-10,kota-king,"'=HYPERLINK(""x"")",4,`), lines[2])
  const j = await (await get('?from=2027-01-01&to=2027-01-31', undefined, 'report.json')).json()
  assert.equal(j.rows.length, 2)
  assert.ok(!('refused_bogus' in j.rows[0]), 'unknown refusal reasons never pollute the report')
  assert.equal((await get('?from=2027-02-01&to=2027-01-01')).status, 400)
})

test('core: the checks match the game', () => {
  assert.equal(check({ v: 1, game: 'other', session: 'abcd', day: DAY, counts: { a: { views: 1, seconds: 1 } } }), null)
  assert.ok(dayOk('2027-01-09', Date.parse('2027-01-10T00:30:00Z')))
  assert.ok(!dayOk('2027-01-07', Date.parse('2027-01-10T00:30:00Z')))
  const s = share({ a: { views: 10, seconds: 10 } }, new Map([['a', '']]), { run: 4, address: 100 })
  assert.deepEqual(s.kept.a, { views: 4, seconds: 4 })
  assert.deepEqual(s.refused, [['a', 'run', 6]])
  assert.equal(csv([{ a: '-1+2' }], ['a']), "a\n'-1+2\n")
})
