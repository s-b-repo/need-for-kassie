// Need for Kassie sponsor views: the checks and sums, with no Cloudflare in them, so the tests run in Node.
//
// The game (public/adslots.js) counts a view by the IAB / MRC intrinsic in-game rules and its server,
// play.mjs, posts a report about every 30 s of play:
//   { v: 1, game: 'need-for-kassie', version, session, day: 'YYYY-MM-DD', counts: { <creative id>: { views, seconds } } }
// These are the same checks as the game's own tools/ad-collector.mjs.

export const LIMITS = {
  bytes: 8192, // a report's body
  ids: 16, // adverts in one report
  views: 120, // views of one advert in one report (about 30 s of play)
  seconds: 900, // seconds in view of one advert in one report
  run: 2000, // views credited to one run in a day
  address: 20000, // views credited to one address in a day (players behind one mobile carrier's address share it)
  gap: 10, // seconds: a run may report at most this often
}
const ID = /^[\w-]{1,64}$/, SESSION = /^[a-z0-9]{4,16}$/
export const DAY = /^\d{4}-\d{2}-\d{2}$/

// A report as the game sends it, checked: { session, day, counts } or null.
export function check(body) {
  if (!body || typeof body !== 'object' || body.v !== 1 || body.game !== 'need-for-kassie') return null
  if (!SESSION.test(body.session ?? '') || !DAY.test(body.day ?? '')) return null
  const entries = Object.entries(body.counts ?? {})
  if (!entries.length || entries.length > LIMITS.ids) return null
  const counts = {}
  for (const [id, c] of entries) {
    const views = c?.views, seconds = c?.seconds
    if (!ID.test(id) || !Number.isInteger(views) || views < 0 || views > LIMITS.views) return null
    if (typeof seconds !== 'number' || !(seconds >= 0) || seconds > LIMITS.seconds) return null
    counts[id] = { views, seconds: Math.round(seconds * 10) / 10 }
  }
  return { session: body.session, day: body.day, counts }
}

const dayStart = (ms) => Date.parse(new Date(ms).toISOString().slice(0, 10) + 'T00:00:00Z')
// A report for today or yesterday (UTC): a run that crossed midnight, or a clock a little off.
export function dayOk(day, now) {
  const t = Date.parse(day + 'T00:00:00Z')
  return DAY.test(day) && Number.isFinite(t) && t <= dayStart(now) + 86400e3 && t >= dayStart(now) - 86400e3
}
export const today = (now) => new Date(now).toISOString().slice(0, 10)

// The adverts in the sponsors list that run on `day`: Map(id -> advertiser).
export function running(list, day) {
  const out = new Map()
  for (const c of Array.isArray(list?.creatives) ? list.creatives : []) {
    if (!c || !ID.test(c.id ?? '')) continue
    if ((c.start && day < c.start) || (c.end && day > c.end) || (c.weight ?? 1) <= 0) continue
    out.set(c.id, String(c.advertiser ?? ''))
  }
  return out
}

// Splits a report's counts into what is credited and what is refused, given the adverts running that day
// and how many views the run and its address may still be credited today. Seconds follow the views kept.
export function share(counts, live, room) {
  let run = Math.max(0, room.run), address = Math.max(0, room.address)
  const kept = {}, refused = []
  for (const [id, c] of Object.entries(counts)) {
    if (!live.has(id)) { if (c.views) refused.push([id, 'unknown', c.views]); continue }
    const can = Math.min(c.views, run, address)
    if (c.views > can) refused.push([id, run <= address ? 'run' : 'address', c.views - can])
    const seconds = c.views ? (c.seconds * can) / c.views : run > 0 && address > 0 ? c.seconds : 0
    if (can > 0 || seconds > 0) kept[id] = { views: can, seconds: Math.round(seconds * 10) / 10 }
    run -= can
    address -= can
  }
  return { kept, refused }
}

// A salted hash of the sender's address for one day: the same address gives a new value every day.
export async function who(salt, day, address) {
  const data = new TextEncoder().encode(`${salt}|${day}|${address}`)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  return [...hash.subarray(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Two strings compared in constant time, through their digests.
export async function same(given, key) {
  if (typeof given !== 'string' || typeof key !== 'string' || !key) return false
  const [a, b] = await Promise.all([given, key].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

// The invoice report as CSV. A field that starts with = + - @ is quoted with a leading ' so a spreadsheet
// never runs it as a formula (an advertiser's name comes from the sponsors list).
export function csv(rows, columns) {
  const cell = (v) => {
    let s = v == null ? '' : String(v)
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
  }
  return [columns.join(','), ...rows.map((r) => columns.map((c) => cell(r[c])).join(','))].join('\n') + '\n'
}
