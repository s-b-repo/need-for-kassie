#!/usr/bin/env node
// Counts the advert views the game reports (public/adslots.js), so billboard space can be sold per
// thousand views. Run it on the same site as the game: the game's CSP lets it report only to its own
// origin, so put this behind the same host name (a reverse proxy for /ads/), or mount its handler in
// the server that serves the game.
//
//   node tools/ad-collector.mjs [--port 8787] [--dir data/ads]      (key: env KASSIE_ADS_KEY)
//     POST /ads/impressions   a report: { v: 1, game, session, day, counts: { id: { views, seconds } } }
//     GET  /ads/report        CSV: day, creative, views, seconds in view, runs that saw it
//     GET  /ads/report.json   the same as JSON
//   The report shows every advertiser's numbers, so it is served only to this machine, or to anyone
//   who sends the key (header X-Ads-Key, or ?key=) when a key is set. Keep the key out of files that are
//   published. Without a key, "this machine" means a loopback socket, a loopback Host, and no proxy
//   header (Forwarded, X-Forwarded-For, X-Real-IP, Via): behind a reverse proxy, set a key.
//   Each day takes at most LIMITS.lines reports from at most LIMITS.sessions runs, so a flood of made-up
//   runs fills neither the disk nor the memory.
//
//   import { createCollector } from './tools/ad-collector.mjs'
//   const ads = createCollector({ dir }); server.on('request', (req, res) => ads.handle(req, res) || next())
//
// Each accepted report is appended to <dir>/<day>.jsonl as { t, session, counts }. Nothing else is
// kept: no address, no browser, no cookie. Reports that do not parse, or carry more than a run could
// honestly see, are refused. A player can still send made-up numbers: treat the totals as the game's
// own count, and use an ad network with fraud checks for campaigns that need audited figures.
import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { mkdirSync, appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const LIMITS = { bytes: 8192, ids: 16, views: 120, seconds: 900, perDay: 2000, lines: 200000, sessions: 20000 }
const ID = /^[\w-]{1,64}$/, SESSION = /^[a-z0-9]{4,16}$/, DAY = /^\d{4}-\d{2}-\d{2}$/

// A report as the game sends it, checked; null if it is not one. A report covers 30 s or so of
// play, so 120 views or 900 s in view for one advert is already far more than a run can see.
export function check(body) {
  if (!body || body.v !== 1 || typeof body.game !== 'string' || !SESSION.test(body.session ?? '') || !DAY.test(body.day ?? '')) return null
  const entries = Object.entries(body.counts ?? {})
  if (!entries.length || entries.length > LIMITS.ids) return null
  const counts = {}
  for (const [id, c] of entries) {
    const views = c?.views, seconds = c?.seconds
    if (!ID.test(id) || !Number.isInteger(views) || views < 0 || views > LIMITS.views || typeof seconds !== 'number' || !(seconds >= 0) || seconds > LIMITS.seconds) return null
    counts[id] = { views, seconds: Math.round(seconds * 10) / 10 }
  }
  return { session: body.session, day: body.day, counts }
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
const PROXIED = ['forwarded', 'x-forwarded-for', 'x-real-ip', 'via']
const digest = (s) => createHash('sha256').update(String(s)).digest()
// The key, compared in constant time.
const sameKey = (given, key) => typeof given === 'string' && timingSafeEqual(digest(given), digest(key))
// A request from this machine, not one passed on by a proxy.
export function local(req) {
  const h = req.headers ?? {}
  if (!LOOPBACK.has(req.socket?.remoteAddress) || PROXIED.some((k) => h[k] !== undefined)) return false
  const host = String(h.host ?? '127.0.0.1').toLowerCase().replace(/:\d+$/, '')
  return LOCAL_HOSTS.has(host)
}
export function createCollector({ dir = 'data/ads', now = () => new Date(), key = null, maxLines = LIMITS.lines, maxRuns = LIMITS.sessions } = {}) {
  mkdirSync(dir, { recursive: true })
  // day -> id -> { views, seconds, sessions: Set }; and per session and day, views so far.
  const totals = new Map(), seen = new Map()
  // Today's limits: reports filed and runs seen (the same file reloaded counts against them).
  let today = null, lines = 0, runs = new Set()
  const add = (day, session, counts) => {
    const d = totals.get(day) ?? new Map()
    totals.set(day, d)
    for (const [id, c] of Object.entries(counts)) {
      const row = d.get(id) ?? { views: 0, seconds: 0, sessions: new Set() }
      d.set(id, row)
      row.views += c.views
      row.seconds += c.seconds
      row.sessions.add(session)
    }
  }
  // What earlier runs of the collector kept.
  for (const f of readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(f)).sort())
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.trim()) continue
      try {
        const r = JSON.parse(line)
        add(f.slice(0, 10), r.session, r.counts)
      } catch {}
    }
  function accept(body) {
    const r = check(body)
    if (!r) return false
    // Reports are filed under the day they arrive, whatever day the game says.
    const day = now().toISOString().slice(0, 10), key = r.session + ':' + day
    if (day !== today) {
      // A new day: yesterday's per-run counts are no longer needed.
      today = day
      lines = 0
      runs = new Set()
      for (const k of seen.keys()) if (!k.endsWith(':' + day)) seen.delete(k)
      for (const row of totals.get(day)?.values() ?? []) for (const sn of row.sessions) runs.add(sn)
    }
    if (lines >= maxLines || (!runs.has(r.session) && runs.size >= maxRuns)) return false
    const total = Object.values(r.counts).reduce((s, c) => s + c.views, 0), had = seen.get(key) ?? 0
    if (had + total > LIMITS.perDay) return false
    seen.set(key, had + total)
    runs.add(r.session)
    lines++
    appendFileSync(join(dir, day + '.jsonl'), JSON.stringify({ t: now().toISOString(), session: r.session, counts: r.counts }) + '\n')
    add(day, r.session, r.counts)
    return true
  }
  function rows() {
    const out = []
    for (const [day, d] of [...totals].sort(([a], [b]) => (a < b ? -1 : 1)))
      for (const [id, row] of [...d].sort(([a], [b]) => (a < b ? -1 : 1))) out.push({ day, creative: id, views: row.views, seconds: Math.round(row.seconds), runs: row.sessions.size })
    return out
  }
  const csv = () => 'day,creative,views,seconds_in_view,runs\n' + rows().map((r) => [r.day, r.creative, r.views, r.seconds, r.runs].join(',')).join('\n') + '\n'
  // Handles /ads/ requests; returns false for anything else.
  function handle(req, res) {
    const path = (req.url ?? '').split('?')[0]
    if (!path.startsWith('/ads/')) return false
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body) }
    if (req.method === 'POST' && path === '/ads/impressions') {
      let size = 0
      const parts = []
      req.on('data', (c) => {
        size += c.length
        if (size > LIMITS.bytes) { send(413, 'text/plain', 'too large'); req.destroy() } else parts.push(c)
      })
      req.on('end', () => {
        if (size > LIMITS.bytes) return
        let body = null
        try { body = JSON.parse(Buffer.concat(parts).toString('utf8')) } catch {}
        if (accept(body)) send(204, 'text/plain', '')
        else send(400, 'text/plain', 'not a report')
      })
      return true
    }
    if (req.method === 'GET' && (path === '/ads/report' || path === '/ads/report.json')) {
      const given = req.headers?.['x-ads-key'] ?? new URLSearchParams((req.url ?? '').split('?')[1] ?? '').get('key')
      if (!(key ? sameKey(given, key) : local(req))) { send(403, 'text/plain', 'not allowed'); return true }
      if (path === '/ads/report') send(200, 'text/csv; charset=utf-8', csv())
      else send(200, 'application/json', JSON.stringify(rows()))
      return true
    }
    send(404, 'text/plain', 'not found')
    return true
  }
  return { handle, accept, rows, csv }
}

// Run directly (a path with spaces is %20 in the module's URL).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback }
  const port = +arg('port', 8787), dir = arg('dir', 'data/ads')
  const ads = createCollector({ dir, key: process.env.KASSIE_ADS_KEY || null })
  createServer((req, res) => { if (!ads.handle(req, res)) { res.writeHead(404); res.end() } }).listen(port, '127.0.0.1', () => {
    console.log(`ad views: http://127.0.0.1:${port}/ads/report  (kept in ${dir})`)
  })
}
