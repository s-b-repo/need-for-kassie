// kassie-ads: a Cloudflare Worker that counts the views of sponsors' adverts in Need for Kassie, so the
// billboard and poster space can be invoiced per thousand views. It sits on two paths of cybersec.org.za
// (wrangler.toml routes); everything else on the site stays on Cloudflare Pages.
//
//   POST /need-for-kassie/ads/impressions   a view report from a player's game (its play.mjs forwards
//                                           what adslots.js counted). 204 when taken; 400, 413, 429 not.
//   GET  /need-for-kassie/ads/report        the counts for invoices, as CSV (report.json: JSON).
//        ?from=YYYY-MM-DD&to=YYYY-MM-DD     default: the last 31 days. Needs the header X-Ads-Key: <ADS_KEY>.
//
// Bindings (wrangler.toml): DB, the D1 database (schema.sql); SPONSORS, the URL of the sponsors list on
// the site. Secrets (npx wrangler secret put ...): ADS_KEY, for the report; SALT, for address hashes.
//
// What is credited: only adverts in the sponsors list on the report's day; at most LIMITS.run views per
// run and LIMITS.address per address a day; a run at most one report every LIMITS.gap seconds. The rest
// is kept as refused, by reason, so the invoice can show it. Players can still make numbers up: these
// are the game's own counts, filtered, not an audit.
import { LIMITS, check, dayOk, running, share, who, same, csv, today, DAY } from './core.js'

const BASE = '/need-for-kassie/ads/'
const encoder = new TextEncoder()
const text = (status, body = '', headers = {}) => new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers } })

export function makeWorker({ fetchFn = (...a) => fetch(...a), now = () => Date.now() } = {}) {
  let list = null, listAt = -Infinity
  // The sponsors list, kept 5 minutes. A list that cannot be read keeps the last one.
  async function sponsors(env) {
    if (now() - listAt < 300e3 && list) return list
    try {
      const r = await fetchFn(env.SPONSORS, { cf: { cacheTtl: 300 } })
      if (r.ok) { list = await r.json(); listAt = now() }
    } catch {}
    return list ?? { creatives: [] }
  }

  async function impressions(req, env) {
    if (req.method !== 'POST') return text(405, 'POST a report', { Allow: 'POST' })
    if (+(req.headers.get('Content-Length') ?? 0) > LIMITS.bytes) return text(413, 'too big')
    const raw = await req.text()
    if (encoder.encode(raw).length > LIMITS.bytes) return text(413, 'too big')
    let body = null
    try { body = JSON.parse(raw) } catch {}
    const r = check(body)
    const t = now()
    if (!r || !dayOk(r.day, t)) return text(400, 'not a report')
    const address = req.headers.get('CF-Connecting-IP') ?? 'unknown'
    const from = await who(env.SALT ?? '', r.day, address)
    const db = env.DB
    const run = await db.prepare('SELECT views, last FROM runs WHERE day = ? AND session = ?').bind(r.day, r.session).first()
    if (run && t - run.last < LIMITS.gap * 1000) return text(429, 'too often', { 'Retry-After': String(LIMITS.gap) })
    const source = await db.prepare('SELECT views FROM sources WHERE day = ? AND who = ?').bind(r.day, from).first()
    const live = running(await sponsors(env), r.day)
    const { kept, refused } = share(r.counts, live, { run: LIMITS.run - (run?.views ?? 0), address: LIMITS.address - (source?.views ?? 0) })
    const credited = Object.values(kept).reduce((n, c) => n + c.views, 0)
    const steps = [
      ...Object.entries(kept).map(([id, c]) =>
        db.prepare('INSERT INTO views (day, creative, session, views, seconds) VALUES (?, ?, ?, ?, ?) ON CONFLICT (day, creative, session) DO UPDATE SET views = views + excluded.views, seconds = seconds + excluded.seconds')
          .bind(r.day, id, r.session, c.views, c.seconds)),
      ...refused.map(([id, why, n]) =>
        db.prepare('INSERT INTO refused (day, creative, why, views) VALUES (?, ?, ?, ?) ON CONFLICT (day, creative, why) DO UPDATE SET views = views + excluded.views')
          .bind(r.day, id, why, n)),
      db.prepare('INSERT INTO runs (day, session, who, views, reports, last) VALUES (?, ?, ?, ?, 1, ?) ON CONFLICT (day, session) DO UPDATE SET views = views + excluded.views, reports = reports + 1, last = excluded.last')
        .bind(r.day, r.session, from, credited, t),
      db.prepare('INSERT INTO sources (day, who, views, reports) VALUES (?, ?, ?, 1) ON CONFLICT (day, who) DO UPDATE SET views = views + excluded.views, reports = reports + 1')
        .bind(r.day, from, credited),
    ]
    await db.batch(steps)
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  }

  async function report(req, env, url) {
    if (req.method !== 'GET') return text(405, 'GET the report', { Allow: 'GET' })
    if (!env.ADS_KEY) return text(503, 'set the ADS_KEY secret first')
    if (!(await same(req.headers.get('X-Ads-Key'), env.ADS_KEY))) return text(401, 'send the key in the X-Ads-Key header')
    const t = now()
    const to = url.searchParams.get('to') ?? today(t)
    const from = url.searchParams.get('from') ?? today(t - 30 * 86400e3)
    if (!DAY.test(from) || !DAY.test(to) || from > to) return text(400, 'from and to are YYYY-MM-DD, from first')
    const db = env.DB
    const { results: counted } = await db.prepare(
      `SELECT v.day, v.creative, SUM(v.views) AS views, ROUND(SUM(v.seconds), 1) AS seconds, COUNT(*) AS runs, COUNT(DISTINCT r.who) AS addresses
         FROM views v LEFT JOIN runs r ON r.day = v.day AND r.session = v.session
        WHERE v.day BETWEEN ? AND ? GROUP BY v.day, v.creative ORDER BY v.day, v.creative`).bind(from, to).all()
    const { results: lost } = await db.prepare(
      'SELECT day, creative, why, SUM(views) AS views FROM refused WHERE day BETWEEN ? AND ? GROUP BY day, creative, why').bind(from, to).all()
    // Every advert in the list, whatever its dates, for the advertiser's name.
    const names = new Map(((await sponsors(env)).creatives ?? []).filter((c) => c?.id).map((c) => [c.id, String(c.advertiser ?? '')]))
    const rows = new Map()
    for (const c of counted) rows.set(c.day + '|' + c.creative, { ...c, advertiser: names.get(c.creative) ?? '', refused_run: 0, refused_address: 0 })
    for (const l of lost) {
      if (l.why !== 'run' && l.why !== 'address') continue // made-up ids or unknown reasons: never billed
      const k = l.day + '|' + l.creative
      const row = rows.get(k) ?? { day: l.day, creative: l.creative, advertiser: names.get(l.creative) ?? '', views: 0, seconds: 0, runs: 0, addresses: 0, refused_run: 0, refused_address: 0 }
      row['refused_' + l.why] += l.views
      rows.set(k, row)
    }
    const out = [...rows.values()].sort((a, b) => (a.day + a.creative < b.day + b.creative ? -1 : 1))
    if (url.pathname.endsWith('.json')) return new Response(JSON.stringify({ from, to, rows: out }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
    return text(200, csv(out, ['day', 'creative', 'advertiser', 'views', 'seconds', 'runs', 'addresses', 'refused_run', 'refused_address']), {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="kassie-ads-${from}-${to}.csv"` })
  }

  return {
    async fetch(req, env) {
      const url = new URL(req.url)
      if (url.pathname === BASE + 'impressions') return impressions(req, env)
      if (url.pathname === BASE + 'report' || url.pathname === BASE + 'report.csv' || url.pathname === BASE + 'report.json') return report(req, env, url)
      return text(404, 'not here')
    },
  }
}

export default makeWorker()
