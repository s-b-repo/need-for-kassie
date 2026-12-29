// DNS over HTTPS with a quorum. The mesh only needs DNS for its bootstrap routers and for optional seed
// domains, but a poisoned answer there would hand a player to an attacker's swarm. So every name is asked
// of several independent resolvers over HTTPS (RFC 8484 wire format, or the JSON form where a resolver
// offers it), and an address is used only if at
// least `quorum` of them return it. Nothing is asked of the local resolver.
//
//   const doh = createDoh()                          // Cloudflare, Google and Quad9; quorum 2
//   const { addresses, secure } = await doh.resolve('router.bittorrent.com')
//   const texts = await doh.txt('_peers.example.org') // seed records; each must also carry its own signature
//
// resolve() throws when fewer than `quorum` resolvers answer alike. `secure` is true when every agreeing
// resolver reported a DNSSEC-validated answer (the AD flag). Answers are cached for their TTL, clamped to
// 1-60 minutes.
import http2 from 'node:http2'
import { isIPv4 } from 'node:net'

export const RESOLVERS = [
  { name: 'cloudflare', url: 'https://cloudflare-dns.com/dns-query' },
  { name: 'google', url: 'https://dns.google/resolve' },
  // Quad9's JSON endpoint (port 5053) no longer answers; its standard endpoint takes the wire format,
  // over HTTP/2 only (RFC 8484 §5.2), which Node's fetch does not speak.
  { name: 'quad9', url: 'https://dns.quad9.net/dns-query', wire: true, h2: true },
]
const TYPES = { A: 1, AAAA: 28, TXT: 16 }
const NAME = /^(?=.{1,253}$)(?!-)[A-Za-z0-9_-]{1,63}(?<!-)(\.(?!-)[A-Za-z0-9_-]{1,63}(?<!-))*\.?$/

// RFC 8484 wire format: a query with id 0 (cache-friendly), recursion desired and AD requested.
export function encodeQuery(name, type) {
  const parts = [Buffer.from([0, 0, 0x01, 0x20, 0, 1, 0, 0, 0, 0, 0, 0])]
  for (const label of name.replace(/\.$/, '').split('.')) parts.push(Buffer.from([label.length]), Buffer.from(label, 'ascii'))
  parts.push(Buffer.from([0, TYPES[type] >> 8, TYPES[type] & 255, 0, 1]))
  return Buffer.concat(parts)
}
// A DNS response in the shape of the JSON form ({ Status, AD, Answer: [{ type, TTL, data }] }). Strict:
// it throws on truncation, bad labels and pointer loops, and reads at most 64 answers.
export function decodeAnswer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) throw new Error('dns: short message')
  const flags = buf.readUInt16BE(2), qd = buf.readUInt16BE(4), an = buf.readUInt16BE(6)
  if (!(flags & 0x8000) || qd > 4) throw new Error('dns: not an answer')
  let o = 12
  const skipName = () => {
    for (let labels = 0; labels < 128; labels++) {
      if (o >= buf.length) break
      const n = buf[o]
      if (n === 0) return void o++
      if ((n & 0xc0) === 0xc0) {
        if (o + 2 > buf.length) throw new Error('dns: truncated')
        return void (o += 2) // a pointer ends the name here
      }
      if (n & 0xc0) throw new Error('dns: bad label')
      if (o + 1 + n > buf.length) throw new Error('dns: truncated')
      o += 1 + n
    }
    throw new Error('dns: bad name')
  }
  for (let i = 0; i < qd; i++) { skipName(); o += 4; if (o > buf.length) throw new Error('dns: truncated') }
  const Answer = []
  for (let i = 0; i < Math.min(an, 64); i++) {
    skipName()
    if (o + 10 > buf.length) throw new Error('dns: truncated')
    const type = buf.readUInt16BE(o), TTL = buf.readUInt32BE(o + 4), len = buf.readUInt16BE(o + 8)
    o += 10
    if (o + len > buf.length) throw new Error('dns: truncated')
    const rd = buf.subarray(o, (o += len))
    let data = null
    if (type === 1 && len === 4) data = [...rd].join('.')
    else if (type === 28 && len === 16) data = [0, 2, 4, 6, 8, 10, 12, 14].map((j) => rd.readUInt16BE(j).toString(16)).join(':')
    else if (type === 16) {
      const strings = []
      for (let j = 0; j < rd.length; ) {
        const slen = rd[j]
        if (j + 1 + slen > rd.length) throw new Error('dns: truncated')
        strings.push(rd.subarray(j + 1, j + 1 + slen).toString('latin1'))
        j += 1 + slen
      }
      data = strings.join('')
    }
    if (data !== null) Answer.push({ type, TTL, data })
  }
  return { Status: flags & 0xf, AD: !!(flags & 0x20), Answer }
}
// A GET over HTTP/2 shaped like fetch's answer. TLS is verified as usual; the body is capped at 64 KB.
export function h2fetch(url, { headers = {}, signal } = {}) {
  return new Promise((resolve, reject) => {
    const client = http2.connect(url.origin)
    let settled = false
    const done = (e, v) => { if (settled) return; settled = true; client.close(); e ? reject(e) : resolve(v) }
    client.on('error', done)
    signal?.addEventListener('abort', () => { client.destroy(); done(new Error('aborted')) }, { once: true })
    const req = client.request({ ':method': 'GET', ':path': url.pathname + url.search, ...headers })
    const chunks = []
    let size = 0, status = 0
    req.on('response', (h) => { status = h[':status'] })
    req.on('data', (c) => { if ((size += c.length) > 64 * 1024) { req.close(); done(new Error('answer too long')) } else chunks.push(c) })
    req.on('end', () => { const body = Buffer.concat(chunks); done(null, { ok: status >= 200 && status < 300, status, arrayBuffer: async () => body, text: async () => body.toString() }) })
    req.on('error', done)
    req.end()
  })
}

// One spelling per IP address, rejecting malformed answers before quorum voting.
function canon(type, v) {
  if (type === 'A') return isIPv4(v) ? v : null
  if (type === 'AAAA') {
    try { return new URL(`http://[${v}]`).hostname.slice(1, -1) } catch { return null }
  }
  return v
}

export function createDoh({ fetch = globalThis.fetch, resolvers = RESOLVERS, quorum = 2, timeout = 4000, now = Date.now } = {}) {
  const cache = new Map()
  async function ask(r, name, type) {
    const url = new URL(r.url)
    if (url.protocol !== 'https:') throw new Error('doh: https required')
    if (r.wire) url.searchParams.set('dns', encodeQuery(name, type).toString('base64url'))
    else { url.searchParams.set('name', name); url.searchParams.set('type', type) }
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeout)
    try {
      const get = r.h2 && fetch === globalThis.fetch ? h2fetch : fetch // a test's fake fetch serves every resolver
      const res = await get(url, { headers: { accept: r.wire ? 'application/dns-message' : 'application/dns-json' }, signal: ctl.signal, redirect: 'error' })
      if (!res.ok) throw new Error(r.name + ' ' + res.status)
      let j
      if (r.wire) {
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > 64 * 1024) throw new Error(r.name + ' answer too long')
        j = decodeAnswer(buf)
      } else {
        const text = await res.text()
        if (text.length > 64 * 1024) throw new Error(r.name + ' answer too long')
        j = JSON.parse(text)
      }
      if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error(r.name + ' bad response')
      if (j.Status !== 0) return { name: r.name, values: [], ad: !!j.AD, ttl: 300 }
      const want = TYPES[type]
      const rows = (Array.isArray(j.Answer) ? j.Answer : []).filter((a) => a && a.type === want && typeof a.data === 'string')
      const values = rows
        .map((a) => (type === 'TXT' ? (r.wire ? a.data : a.data.replace(/^"|"$/g, '').replace(/"\s*"/g, '')) : canon(type, a.data.trim())))
        .filter((v) => typeof v === 'string' && v.length <= 1024)
      const ttl = Math.min(...rows.map((a) => +a.TTL || 300), 3600)
      return { name: r.name, values, ad: !!j.AD, ttl }
    } finally { clearTimeout(timer) }
  }
  async function query(name, type, again = true) {
    if (typeof name !== 'string' || !NAME.test(name)) throw new Error('doh: bad name')
    if (!TYPES[type]) throw new Error('doh: bad type')
    const k = type + ' ' + name.toLowerCase(), hit = cache.get(k)
    if (hit && hit.until > now()) return hit.value
    const answers = (await Promise.allSettled(resolvers.map((r) => ask(r, name, type)))).filter((a) => a.status === 'fulfilled').map((a) => a.value)
    if (answers.length < quorum) throw new Error(`doh: only ${answers.length} of ${resolvers.length} resolvers answered`)
    const votes = new Map()
    for (const a of answers) for (const v of new Set(a.values)) votes.set(v, [...(votes.get(v) ?? []), a])
    const agreed = [...votes].filter(([, by]) => by.length >= quorum)
    if (!agreed.length && answers.some((a) => a.values.length)) {
      // Round-robin names can hand each resolver a different address: ask once more before giving up.
      if (again) { await new Promise((r) => setTimeout(r, 300)); return query(name, type, false) }
      throw new Error('doh: resolvers disagree')
    }
    const value = {
      values: agreed.map(([v]) => v),
      secure: agreed.length > 0 && agreed.every(([, by]) => by.every((a) => a.ad)),
      from: answers.map((a) => a.name),
    }
    const ttl = Math.max(60, Math.min(3600, ...answers.map((a) => a.ttl)))
    cache.set(k, { value, until: now() + ttl * 1000 })
    if (cache.size > 500) cache.delete(cache.keys().next().value)
    return value
  }
  return {
    async resolve(name, type = 'A') { const v = await query(name, type); return { addresses: v.values, secure: v.secure, from: v.from } },
    async txt(name) { return (await query(name, 'TXT')).values },
  }
}
