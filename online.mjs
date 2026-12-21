// What the local game service (play.mjs) fetches from the internet, and the checks on it:
//   - the game's version against the GitHub releases of the project, so the start screen can say
//     whether this copy is the latest one;
//   - the paid adverts for the billboards (public/adslots.js), listed and pictured on cybersec.org.za,
//     and the view counts sent back there when its list asks for them.
// The page never talks to either site: play.mjs fetches, checks and serves the results on the game's
// own address, so the page's Content-Security-Policy stays 'self'. Nothing about the player goes out:
// a fixed User-Agent, no cookies, no address; a view report holds a random id for the run, the day and
// views and seconds per advert. `--offline` or KASSIE_OFFLINE=1 turns all of it off.
//
//   checkVersion({ version, fetch, repo, online })  ->  { version, latest, state, url, checked, error? }
//       state: 'current' | 'outdated' | 'development' (newer than any release) | 'no-release'
//              | 'offline' | 'unknown' (the check failed)
//   latestRelease(list, repo)  the highest vMAJOR.MINOR.PATCH release that is not a draft or pre-release
//   compareVersions(a, b)      -1, 0 or 1; NaN when either is not MAJOR.MINOR.PATCH
//   const ads = createAdSource({ fetch, base, online, now })
//       ads.sponsors()   the advert list from `base`/sponsors.json, checked (cleanSponsors), cached for
//                        LIMITS.ttl; null when offline or it cannot be had (the host serves its own)
//       ads.image(name)  a picture the list names, a real WebP of at most LIMITS.image bytes, or null
//       ads.report(r)    send a checked view report on to the list's own `report` address, if it has one
//   cleanSponsors(json, host)  ->  { sponsors, forward } | null   sponsors in adslots.js's format; its
//                        `report` is '/ads/impressions' when the list names an https address on `host`
//                        (then `forward`), else null

export const REPO = 's-b-repo/need-for-kassie'
export const ADS_HOST = 'cybersec.org.za'
export const ADS = `https://${ADS_HOST}/need-for-kassie/ads/`
export const AGENT = 'need-for-kassie-game'
export const LIMITS = { releases: 512 * 1024, manifest: 64 * 1024, image: 2 * 1024 * 1024, images: 16, creatives: 8, ttl: 10 * 60 * 1000, timeout: 6000 }

const VERSION = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/
const ID = /^[\w-]{1,64}$/, IMAGE = /^[\w-]{1,64}\.webp$/, DAY = /^\d{4}-\d{2}-\d{2}$/

export const parseVersion = (s) => VERSION.exec(String(s ?? '').trim())?.slice(1).map(Number) ?? null
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b)
  if (!x || !y) return NaN
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  return 0
}
export function latestRelease(list, repo = REPO) {
  let best = null
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || r.draft || r.prerelease || !parseVersion(r.tag_name)) continue
    if (!best || compareVersions(r.tag_name, best.tag_name) > 0) best = r
  }
  if (!best) return null
  const page = `https://github.com/${repo}/`
  return {
    tag: best.tag_name,
    version: parseVersion(best.tag_name).join('.'),
    url: typeof best.html_url === 'string' && best.html_url.startsWith(page) ? best.html_url : page + 'releases',
    published: typeof best.published_at === 'string' ? best.published_at : null,
  }
}

// A GET or POST with a time limit, no redirects (to anywhere) and a cap on what is read.
async function get(fetchFn, url, { cap, accept = null, method = 'GET', body = null, type = null }) {
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), LIMITS.timeout)
  try {
    const headers = { 'User-Agent': AGENT }
    if (accept) headers.Accept = accept
    if (type) headers['Content-Type'] = type
    const r = await fetchFn(url, { method, body, headers, signal: abort.signal, redirect: 'error', credentials: 'omit' })
    if (!r.ok) return { ok: false, status: r.status, bytes: null }
    if (+(r.headers?.get?.('content-length') ?? 0) > cap) throw Error('too large')
    let bytes
    if (r.body?.getReader) {
      const reader = r.body.getReader(), parts = []
      let n = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        n += value.length
        if (n > cap) { reader.cancel().catch(() => {}); throw Error('too large') }
        parts.push(Buffer.from(value))
      }
      bytes = Buffer.concat(parts)
    } else {
      bytes = Buffer.from(await r.arrayBuffer())
      if (bytes.length > cap) throw Error('too large')
    }
    return { ok: true, status: r.status, bytes }
  } finally {
    clearTimeout(timer)
  }
}

export async function checkVersion({ version, fetch: fetchFn = globalThis.fetch, repo = REPO, online = true } = {}) {
  const out = { version, latest: null, state: 'unknown', url: `https://github.com/${repo}/releases`, checked: new Date().toISOString() }
  if (!online) return { ...out, state: 'offline' }
  if (!parseVersion(version)) return { ...out, error: 'no version' }
  try {
    const r = await get(fetchFn, `https://api.github.com/repos/${repo}/releases?per_page=30`, { cap: LIMITS.releases, accept: 'application/vnd.github+json' })
    if (!r.ok) return { ...out, error: 'HTTP ' + r.status }
    const best = latestRelease(JSON.parse(r.bytes.toString('utf8')), repo)
    if (!best) return { ...out, state: 'no-release' }
    const c = compareVersions(version, best.version)
    return { ...out, latest: best.version, url: best.url, state: c < 0 ? 'outdated' : c > 0 ? 'development' : 'current' }
  } catch (e) {
    return { ...out, error: String(e?.message ?? e).slice(0, 80) }
  }
}

// A sponsor's picture is kept only if its WebP header declares a canvas of at most MAX_SIDE: a few KB can
// otherwise declare 16383 × 16383, about a gigabyte once decoded. The same reading as public/adslots.js
// webpSize (which also checks in the page); tests/online.test.mjs checks that the two agree.
export const MAX_SIDE = [4096, 2048]
// A creative's optional `tall` picture, for the upright places (bus shelter panels, wall posters): portrait
// 2:3 within 0.02, at most TALL_SIDE.
export const TALL_SIDE = [1024, 1536]
export const PLACES = ['billboard', 'board', 'roadside', 'shelter', 'wall', 'rank']
const UPRIGHT = new Set(['shelter', 'wall'])
export function webpSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 30) return null
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null
  const kind = tag(12)
  if (kind === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
  if (kind === 'VP8L') {
    if (b[20] !== 0x2f) return null
    const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
    return { w: 1 + (v & 0x3fff), h: 1 + ((v >>> 14) & 0x3fff) }
  }
  if (kind === 'VP8 ') {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null
    return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff }
  }
  return null
}
const isWebp = (b, tall = false) => {
  const s = webpSize(b)
  if (!s || s.w <= 0 || s.h <= 0) return false
  if (!tall) return s.w <= MAX_SIDE[0] && s.h <= MAX_SIDE[1]
  return s.w <= TALL_SIDE[0] && s.h <= TALL_SIDE[1] && Math.abs(s.w / s.h - 2 / 3) <= 0.02
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export function cleanSponsors(json, host = ADS_HOST) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return null
  const creatives = (Array.isArray(json.creatives) ? json.creatives : [])
    .filter((c) => c && typeof c === 'object' && ID.test(c.id ?? '') && IMAGE.test(c.image ?? ''))
    .slice(0, LIMITS.creatives)
    .map((c) => {
      // The upright places show only a tall picture: without one they are dropped from the creative.
      const tall = IMAGE.test(c.tall ?? '') && c.tall !== c.image ? c.tall : null
      const places = [...new Set((Array.isArray(c.places) ? c.places : []).filter((p) => PLACES.includes(p) && (tall || !UPRIGHT.has(p))))]
      const out = { id: c.id, advertiser: String(c.advertiser ?? '').slice(0, 80), image: c.image, weight: c.weight == null ? 1 : clamp(+c.weight || 0, 0, 100), places: places.length ? places : ['billboard'] }
      if (tall) out.tall = tall
      if (DAY.test(c.start ?? '')) out.start = c.start
      if (DAY.test(c.end ?? '')) out.end = c.end
      return out
    })
  let forward = null
  try {
    const u = new URL(json.report)
    if (u.protocol === 'https:' && u.hostname === host && !u.port && !u.username && !u.password) forward = u.href
  } catch {}
  return { sponsors: { report: forward ? '/ads/impressions' : null, rotate: clamp(+json.rotate || 0, 0, 3600), creatives }, forward }
}

export function createAdSource({ fetch: fetchFn = globalThis.fetch, base = ADS, host = ADS_HOST, online = true, now = Date.now } = {}) {
  let list = null, forward = null, at = -Infinity, pending = null
  const images = new Map()
  async function sponsors() {
    if (!online) return null
    if (now() - at < LIMITS.ttl) return list
    pending ??= (async () => {
      let next = null
      try {
        const r = await get(fetchFn, base + 'sponsors.json', { cap: LIMITS.manifest, accept: 'application/json' })
        next = r.ok ? cleanSponsors(JSON.parse(r.bytes.toString('utf8')), host) : null
      } catch {}
      list = next?.sponsors ?? null
      forward = next?.forward ?? null
      at = now()
      // Pictures the new list no longer names are dropped.
      for (const name of images.keys()) if (!list?.creatives.some((c) => c.image === name || c.tall === name)) images.delete(name)
      return list
    })().finally(() => { pending = null })
    return pending
  }
  async function image(name) {
    if (!online || !IMAGE.test(name ?? '')) return null
    const list = (await sponsors())?.creatives ?? []
    const wide = list.some((c) => c.image === name), tall = list.some((c) => c.tall === name)
    if (!wide && !tall) return null
    if (images.has(name)) return images.get(name)
    try {
      const r = await get(fetchFn, base + name, { cap: LIMITS.image, accept: 'image/webp' })
      // A wide picture of at most MAX_SIDE, or a tall one of the right shape; a bad tall picture is refused
      // here, and the page then shows the creative only where its wide picture goes.
      if (!r.ok || !((wide && isWebp(r.bytes)) || (tall && isWebp(r.bytes, true)))) return null
      if (images.size >= LIMITS.images) images.delete(images.keys().next().value)
      images.set(name, r.bytes)
      return r.bytes
    } catch {
      return null
    }
  }
  async function report(r) {
    if (!online || !forward || !r) return false
    try {
      return (await get(fetchFn, forward, { cap: 4096, method: 'POST', body: JSON.stringify(r), type: 'application/json' })).ok
    } catch {
      return false
    }
  }
  return { sponsors, image, report, get forward() { return forward } }
}
