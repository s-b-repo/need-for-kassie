// Sponsors' adverts in the game: edits the sponsor list the game reads from cybersec.org.za, and turns the view
// counts into amounts to invoice. Nothing here publishes anything: the list and pictures are written into the
// website's folder, and the site's own deploy puts them online.
//
//   KASSIE_SITE=<the website's folder>          (or --site DIR on any command)
//   node tools/sponsor.mjs list
//   node tools/sponsor.mjs add <id> --advertiser "Name" --image wide.webp [--tall tall.webp]
//        [--places roadside,rank,...] [--weight 1] [--start 2027-01-01] [--end 2027-03-31]
//   node tools/sponsor.mjs stop <id>             ends the campaign yesterday (it stays in the list for the report)
//   node tools/sponsor.mjs remove <id>           takes it out of the list and deletes its pictures from the site
//   KASSIE_ADS_KEY=... node tools/sponsor.mjs report [--from 2027-01-01] [--to 2027-01-31] [--rates rates.json] [--csv out.csv]
//
// Pictures (checked with the game's own rules, online.mjs webpSize, so what is listed is what players see):
//   image  WebP, 2:1 within 0.02, at most 4096 x 2048 (MAX_SIDE) and 2 MB; 1024 x 512 is plenty
//   tall   WebP, 2:3 within 0.02, at most 1024 x 1536 (TALL_SIDE) and 2 MB; 512 x 768 is plenty. Needed for the
//          upright places (bus shelter panels, wall posters).
// They are copied into <site>/need-for-kassie/ads/ as <id>.webp and <id>-tall.webp.
// Places: billboard (drop billboards), board (smashable ad boards), roadside (big monopoles), rank (taxi-rank
// banners), and with a tall picture shelter and wall. The default is every place the pictures allow.
// At most 8 adverts at a time (online.mjs LIMITS.creatives).
//
// report: GET https://cybersec.org.za/need-for-kassie/ads/report.json from the Worker in tools/ads-worker, with
// the key in the X-Ads-Key header (KASSIE_ADS_KEY; never written anywhere). rates.json holds the agreed price
// per thousand views in rand, by advertiser name or by advert id (the id wins): { "Acme": 45, "acme-winter": 60 }.
// Keep it outside the repository, or under data/ (ignored by git): prices are between you and the sponsor.
import { readFileSync, writeFileSync, copyFileSync, existsSync, unlinkSync, renameSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { webpSize, cleanSponsors, MAX_SIDE, TALL_SIDE, PLACES, LIMITS, ADS } from '../online.mjs'

export const ID = /^[a-z0-9][a-z0-9-]{0,49}$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const UPRIGHT = new Set(['shelter', 'wall'])
const MAX_BYTES = 2 * 1024 * 1024

class Refused extends Error {}
const refuse = (why) => { throw new Refused(why) }

// What a picture file is, or why it cannot be used.
export function picture(bytes, tall = false) {
  if (bytes.length > MAX_BYTES) refuse(`${(bytes.length / 1048576).toFixed(1)} MB: at most 2 MB`)
  const s = webpSize(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length))
  if (!s || s.w <= 0 || s.h <= 0) refuse('not a WebP picture (convert with: cwebp -q 85 in.png -o out.webp)')
  const [mw, mh] = tall ? TALL_SIDE : MAX_SIDE, want = tall ? 2 / 3 : 2
  if (s.w > mw || s.h > mh) refuse(`${s.w} x ${s.h}: at most ${mw} x ${mh}`)
  if (Math.abs(s.w / s.h - want) > 0.02) refuse(`${s.w} x ${s.h} is not ${tall ? '2:3 (portrait, e.g. 512 x 768)' : '2:1 (e.g. 1024 x 512)'}`)
  return s
}

const today = (t = Date.now()) => new Date(t).toISOString().slice(0, 10)
function args(argv) {
  const pos = [], opt = {}
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) {
      const k = argv[i].slice(2)
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--')) refuse(`--${k} needs a value`)
      opt[k] = argv[++i]
    } else pos.push(argv[i])
  }
  return { pos, opt }
}

function siteOf(opt, env) {
  const dir = opt.site ?? env.KASSIE_SITE
  if (!dir) refuse('say where the website is: --site DIR or KASSIE_SITE=DIR')
  const ads = join(resolve(dir), 'need-for-kassie', 'ads')
  return { ads, list: join(ads, 'sponsors.json') }
}
function readList(site) {
  if (!existsSync(site.list)) return { about: '', report: ADS + 'impressions', rotate: 0, creatives: [] }
  const json = JSON.parse(readFileSync(site.list, 'utf8'))
  if (!json || typeof json !== 'object' || !Array.isArray(json.creatives)) refuse(`${site.list} is not a sponsor list`)
  return json
}
// Written beside and moved in, so a site deploy never picks up half a file; then read back through the game's
// own cleaner, which must keep every advert as written.
function writeList(site, json) {
  const check = cleanSponsors(json)
  if (!check?.forward) refuse(`report must be ${ADS}impressions`)
  for (const c of json.creatives) {
    const kept = check.sponsors.creatives.find((k) => k.id === c.id)
    if (!kept || kept.image !== c.image || (kept.tall ?? null) !== (c.tall ?? null) || kept.places.join() !== c.places.join())
      refuse(`the game would not show ${c.id} as listed`)
  }
  mkdirSync(site.ads, { recursive: true })
  writeFileSync(site.list + '.part', JSON.stringify(json, null, 2) + '\n')
  renameSync(site.list + '.part', site.list)
}

const line = (c) => `${c.id.padEnd(24)} ${String(c.advertiser).padEnd(24)} ${(c.places ?? []).join(',').padEnd(42)} ${c.start ?? '…'} to ${c.end ?? '…'}  weight ${c.weight ?? 1}${c.tall ? '  +tall' : ''}`

export async function main(argv, { env = process.env, fetch: fetchFn = globalThis.fetch, out = console.log, now = Date.now } = {}) {
  const { pos, opt } = args(argv)
  const [cmd, id] = pos
  if (cmd === 'report') return report(opt, { env, fetchFn, out })
  if (!['list', 'add', 'stop', 'remove'].includes(cmd)) refuse('commands: list, add, stop, remove, report (see the top of tools/sponsor.mjs)')
  const site = siteOf(opt, env), json = readList(site)
  if (cmd === 'list') {
    if (!json.creatives.length) out('No adverts booked: every place shows the game\'s own invented ads.')
    for (const c of json.creatives) out(line(c))
    return json
  }
  if (!ID.test(id ?? '')) refuse('an advert id is 1-50 lowercase letters, digits and dashes, e.g. acme-winter-2027')
  const at = json.creatives.findIndex((c) => c.id === id)
  if (cmd === 'stop') {
    if (at < 0) refuse(`no advert ${id}`)
    json.creatives[at].end = today(now() - 86400e3)
    writeList(site, json)
    out(`${id} ended ${json.creatives[at].end}; its views stay in the report.`)
    return json
  }
  if (cmd === 'remove') {
    if (at < 0) refuse(`no advert ${id}`)
    const [gone] = json.creatives.splice(at, 1)
    writeList(site, json)
    for (const f of [gone.image, gone.tall]) if (f && !json.creatives.some((c) => c.image === f || c.tall === f) && existsSync(join(site.ads, f))) unlinkSync(join(site.ads, f))
    out(`${id} removed.`)
    return json
  }
  // add (or replace an advert with the same id)
  const advertiser = String(opt.advertiser ?? '').trim()
  if (!advertiser || advertiser.length > 80) refuse('--advertiser "Name" (at most 80 characters) is needed')
  if (!opt.image) refuse('--image wide.webp is needed')
  const wide = readFileSync(opt.image), size = picture(wide)
  const tallBytes = opt.tall ? readFileSync(opt.tall) : null, tallSize = tallBytes ? picture(tallBytes, true) : null
  const can = PLACES.filter((p) => tallBytes || !UPRIGHT.has(p))
  const places = opt.places ? [...new Set(opt.places.split(',').map((p) => p.trim()).filter(Boolean))] : can
  for (const p of places) if (!can.includes(p)) refuse(PLACES.includes(p) ? `${p} needs a --tall picture` : `no place called ${p}: ${PLACES.join(', ')}`)
  if (!places.length) refuse('--places is empty')
  const weight = opt.weight === undefined ? 1 : +opt.weight
  if (!(weight > 0 && weight <= 100)) refuse('--weight is more than 0 and at most 100 (to stop an advert: stop <id>)')
  for (const k of ['start', 'end']) if (opt[k] !== undefined && !DAY.test(opt[k])) refuse(`--${k} is YYYY-MM-DD`)
  if (opt.start && opt.end && opt.start > opt.end) refuse('--start is after --end')
  if (at < 0 && json.creatives.length >= LIMITS.creatives) refuse(`already ${LIMITS.creatives} adverts, the most the game shows: stop or remove one first`)
  const c = { id, advertiser, image: id + '.webp', places, weight }
  if (tallBytes) c.tall = id + '-tall.webp'
  if (opt.start) c.start = opt.start
  if (opt.end) c.end = opt.end
  mkdirSync(site.ads, { recursive: true })
  copyFileSync(opt.image, join(site.ads, c.image))
  if (tallBytes) copyFileSync(opt.tall, join(site.ads, c.tall))
  else if (at >= 0 && json.creatives[at].tall && existsSync(join(site.ads, json.creatives[at].tall))) unlinkSync(join(site.ads, json.creatives[at].tall))
  if (at >= 0) json.creatives[at] = c
  else json.creatives.push(c)
  writeList(site, json)
  out(`${at >= 0 ? 'Replaced' : 'Added'} ${id}: ${size.w} x ${size.h}${tallSize ? `, tall ${tallSize.w} x ${tallSize.h}` : ''}, on ${places.join(', ')}.`)
  out('Deploy the website to put it live; the game picks the list up within about 15 minutes.')
  return json
}

async function report(opt, { env, fetchFn, out }) {
  const key = env.KASSIE_ADS_KEY
  if (!key) refuse('set KASSIE_ADS_KEY to the report key (the ADS_KEY secret given to the Worker)')
  for (const k of ['from', 'to']) if (opt[k] !== undefined && !DAY.test(opt[k])) refuse(`--${k} is YYYY-MM-DD`)
  const q = new URLSearchParams()
  if (opt.from) q.set('from', opt.from)
  if (opt.to) q.set('to', opt.to)
  const r = await fetchFn(ADS + 'report.json' + (q.size ? '?' + q : ''), { headers: { 'X-Ads-Key': key, Accept: 'application/json' } })
  if (!r.ok) refuse(`the report server said ${r.status}${r.status === 401 ? ' (wrong key)' : r.status === 404 ? ' (is the Worker deployed?)' : ''}`)
  const { from, to, rows } = await r.json()
  const rates = opt.rates ? JSON.parse(readFileSync(opt.rates, 'utf8')) : {}
  const by = new Map()
  for (const row of rows ?? []) {
    const k = row.creative
    const a = by.get(k) ?? { creative: k, advertiser: row.advertiser ?? '', views: 0, seconds: 0, refused: 0 }
    a.views += +row.views || 0
    a.seconds += +row.seconds || 0
    a.refused += (+row.refused_run || 0) + (+row.refused_address || 0)
    by.set(k, a)
  }
  const list = [...by.values()].sort((a, b) => (a.advertiser + a.creative < b.advertiser + b.creative ? -1 : 1))
  let total = 0
  for (const a of list) {
    const cpm = rates[a.creative] ?? rates[a.advertiser]
    a.cpm = Number.isFinite(+cpm) ? +cpm : null
    a.amount = a.cpm === null ? null : Math.round((a.views / 1000) * a.cpm * 100) / 100
    total += a.amount ?? 0
  }
  out(`Views ${from} to ${to} (each at least 1 s on screen, 1.5 % of it, half visible: the IAB in-game rule)`)
  for (const a of list) out(`${a.advertiser.padEnd(24)} ${a.creative.padEnd(24)} ${String(a.views).padStart(9)} views ${String(Math.round(a.seconds)).padStart(9)} s` +
    (a.cpm === null ? '   no rate' : `   R${a.cpm}/1000 = R${a.amount.toFixed(2)}`) + (a.refused ? `   (${a.refused} not credited: over the caps)` : ''))
  if (opt.rates) out(`Total R${total.toFixed(2)}`)
  if (opt.csv) {
    const cell = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
    writeFileSync(opt.csv, ['advertiser,creative,views,seconds,not_credited,rate_per_1000,amount', ...list.map((a) => [a.advertiser, a.creative, a.views, Math.round(a.seconds), a.refused, a.cpm ?? '', a.amount ?? ''].map(cell).join(','))].join('\n') + '\n')
    out(`Written ${opt.csv}`)
  }
  return { from, to, list, total }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main(process.argv.slice(2)).catch((e) => { console.error(e instanceof Refused ? 'sponsor: ' + e.message : e); process.exit(1) })
