// A small Mainline DHT node (BitTorrent BEP 5), so players find each other with no game server: a world
// is an info-hash, and "announce" / "get_peers" on it list who is playing there. It speaks to the public
// DHT through its usual bootstrap routers, or to any list of nodes (the tests use a private swarm).
//
//   const dht = new DHT({ send: (buf, host, port) => socket.send(buf, port, host), bootstrap, resolve })
//   socket.on('message', (buf, r) => buf[0] === 0x64 && dht.handle(buf, r))   // 'd': a bencoded packet
//   await dht.bootstrap()
//   const { peers } = await dht.lookup(infohash)        // [{ host, port }]
//   await dht.announce(infohash, myPort)
//
// Defences, because every packet is from a stranger: bounded strict bencode, replies accepted only from
// the address the query went to and only for a live transaction id, per-IP rate limits on queries,
// announce tokens (HMAC of the asker's IP, rotated every 5 minutes), capped tables and peer lists,
// and no private or reserved addresses learnt from others (unless lan is set, for tests on one machine).
// Not done: BEP 42 node-id hardening, IPv6 (BEP 32).
import { createHmac, randomBytes } from 'node:crypto'
import { encode, decode } from './bencode.mjs'
import { usable, packPeer, unpackPeer, packNodes, unpackNodes, key } from './addr.mjs'

export const K = 8, ALPHA = 3, PARALLEL = 6, MAX_QUERIES = 96 // ALPHA is kept for callers; lookups run PARALLEL at once
const PEER_TTL = 30 * 60e3, ROTATE = 5 * 60e3, MAX_HASHES = 2000, MAX_PEERS = 200, MAX_NODES = 2000, REPLY_PEERS = 50
// One announcing address may hold at most PER_IP entries in our store: a few hosts cannot fill it.
const PER_IP = 16

const bits = (a, b) => { // leading bits in common: the bucket
  for (let i = 0; i < 20; i++) { const x = a[i] ^ b[i]; if (x) return i * 8 + Math.clz32(x) - 24 }
  return 160
}
const nearer = (t) => (a, b) => { for (let i = 0; i < 20; i++) { const d = (a.id[i] ^ t[i]) - (b.id[i] ^ t[i]); if (d) return d } return 0 }
const is20 = (b) => Buffer.isBuffer(b) && b.length === 20

export class DHT {
  // known: nodes saved from an earlier run ({ host, port }), asked alongside the bootstrap routers.
  constructor({ send, id = randomBytes(20), bootstrap = [], known = [], resolve = async (h) => [h], lan = false, now = Date.now, timeout = 2000, rate = 30, readOnly = false } = {}) {
    Object.assign(this, { send, id: Buffer.from(id), bootstrapList: bootstrap, known, resolve, lan, now, timeout, rate, readOnly })
    this.nodes = new Map() // hex id -> { id, host, port, seen, fails }
    this.pending = new Map() // tid -> { resolve, reject, timer, host, port }
    this.store = new Map() // hex info-hash -> Map(host:port -> { host, port, until })
    this.perIp = new Map() // host -> how many store entries it holds
    this.secrets = [randomBytes(16), randomBytes(16)]
    this.rotated = now()
    this.limits = new Map() // ip -> { tokens, at }
    this.destroyed = false
    this.stats = { queries: 0, replies: 0, dropped: 0 }
  }

  // ---- routing table ----------------------------------------------------------------------------
  addNode(id, host, port) {
    if (!is20(id) || id.equals(this.id) || !usable(host, port, this.lan)) return
    const hex = id.toString('hex'), known = this.nodes.get(hex)
    if (known) { Object.assign(known, { host, port, seen: this.now(), fails: 0 }); return }
    const bucket = bits(id, this.id)
    const mates = [...this.nodes.values()].filter((n) => bits(n.id, this.id) === bucket)
    if (mates.length >= K) {
      const stale = mates.filter((n) => n.fails > 1 || this.now() - n.seen > 15 * 60e3).sort((a, b) => a.seen - b.seen)[0]
      if (!stale) return
      this.nodes.delete(stale.id.toString('hex'))
    }
    if (this.nodes.size >= MAX_NODES) this.nodes.delete([...this.nodes.values()].sort((a, b) => a.seen - b.seen)[0].id.toString('hex'))
    this.nodes.set(hex, { id: Buffer.from(id), host, port, seen: this.now(), fails: 0 })
  }
  closest(target, n = K) { return [...this.nodes.values()].sort(nearer(target)).slice(0, n) }

  // ---- tokens and rate limits -------------------------------------------------------------------
  rotate() {
    if (this.now() - this.rotated < ROTATE) return
    this.secrets = [randomBytes(16), this.secrets[0]]
    this.rotated = this.now()
    for (const [h, peers] of this.store) {
      for (const [k, p] of peers) if (p.until < this.now()) { peers.delete(k); this.uncount(p.host) }
      if (!peers.size) this.store.delete(h)
    }
  }
  uncount(host) {
    const n = (this.perIp.get(host) ?? 1) - 1
    if (n > 0) this.perIp.set(host, n)
    else this.perIp.delete(host)
  }
  token(ip, secret = this.secrets[0]) { return createHmac('sha1', secret).update(ip).digest().subarray(0, 8) }
  tokenOk(ip, t) { return Buffer.isBuffer(t) && this.secrets.some((s) => this.token(ip, s).equals(t)) }
  allow(ip) {
    const t = this.now(), b = this.limits.get(ip) ?? { tokens: this.rate * 2, at: t }
    b.tokens = Math.min(this.rate * 2, b.tokens + ((t - b.at) / 1000) * this.rate)
    b.at = t
    this.limits.set(ip, b)
    if (this.limits.size > 10000) this.limits.clear()
    if (b.tokens < 1) return false
    b.tokens--
    return true
  }

  // ---- wire -------------------------------------------------------------------------------------
  query(host, port, q, a = {}) {
    if (this.destroyed) return Promise.reject(new Error('closed'))
    return new Promise((resolve, reject) => {
      let t
      do t = randomBytes(2).toString('hex'); while (this.pending.has(t))
      const timer = setTimeout(() => {
        this.pending.delete(t)
        const n = [...this.nodes.values()].find((x) => x.host === host && x.port === port)
        if (n) n.fails++
        reject(new Error('timeout'))
      }, this.timeout)
      timer.unref?.()
      this.pending.set(t, { resolve, reject, timer, host, port })
      this.stats.queries++
      this.send(encode({ t: Buffer.from(t, 'hex'), y: 'q', q, a: { id: this.id, ...a }, ...(this.readOnly ? { ro: 1 } : {}) }), host, port)
    })
  }
  reply(host, port, t, r) { this.send(encode({ t, y: 'r', r: { id: this.id, ...r } }), host, port) }
  error(host, port, t, code, msg) { this.send(encode({ t, y: 'e', e: [code, msg] }), host, port) }

  handle(buf, { address: host, port }) {
    let m
    try { m = decode(buf) } catch { this.stats.dropped++; return }
    if (!m || typeof m !== 'object' || !Buffer.isBuffer(m.t) || m.t.length > 8 || !Buffer.isBuffer(m.y)) { this.stats.dropped++; return }
    const y = m.y.toString()
    if (y === 'r' || y === 'e') {
      const t = m.t.toString('hex'), p = this.pending.get(t)
      // Only the node we asked may answer, and only once.
      if (!p || p.host !== host || p.port !== port) { this.stats.dropped++; return }
      this.pending.delete(t)
      clearTimeout(p.timer)
      if (y === 'e' || !m.r || !is20(m.r.id)) return p.reject(new Error('dht error'))
      this.stats.replies++
      this.addNode(m.r.id, host, port)
      return p.resolve(m.r)
    }
    if (y !== 'q' || !Buffer.isBuffer(m.q) || !m.a || !is20(m.a.id)) { this.stats.dropped++; return }
    if (!this.allow(host)) { this.stats.dropped++; return }
    this.rotate()
    const q = m.q.toString(), a = m.a
    if (!m.ro) this.addNode(a.id, host, port)
    if (q === 'ping') return this.reply(host, port, m.t, {})
    if (q === 'find_node') {
      if (!is20(a.target)) return this.error(host, port, m.t, 203, 'bad target')
      return this.reply(host, port, m.t, { nodes: packNodes(this.closest(a.target)) })
    }
    if (q === 'get_peers') {
      if (!is20(a.info_hash)) return this.error(host, port, m.t, 203, 'bad info_hash')
      const peers = [...(this.store.get(a.info_hash.toString('hex'))?.values() ?? [])].filter((p) => p.until > this.now())
      const values = peers.sort(() => Math.random() - 0.5).slice(0, REPLY_PEERS).map((p) => packPeer(p.host, p.port))
      return this.reply(host, port, m.t, { token: this.token(host), nodes: packNodes(this.closest(a.info_hash)), ...(values.length ? { values } : {}) })
    }
    if (q === 'announce_peer') {
      if (!is20(a.info_hash) || !this.tokenOk(host, a.token)) return this.error(host, port, m.t, 203, 'bad token')
      const p = a.implied_port ? port : a.port
      if (!usable(host, p, this.lan)) return this.error(host, port, m.t, 203, 'bad port')
      const h = a.info_hash.toString('hex'), k = key(host, p)
      const fresh = !this.store.get(h)?.has(k)
      if (fresh && (this.perIp.get(host) ?? 0) >= PER_IP) return this.error(host, port, m.t, 202, 'full')
      if (!this.store.has(h)) { if (this.store.size >= MAX_HASHES) return this.error(host, port, m.t, 202, 'full'); this.store.set(h, new Map()) }
      const peers = this.store.get(h)
      if (peers.size >= MAX_PEERS && fresh) { const [oldest, was] = peers.entries().next().value; peers.delete(oldest); this.uncount(was.host) }
      if (fresh) this.perIp.set(host, (this.perIp.get(host) ?? 0) + 1)
      peers.set(k, { host, port: p, until: this.now() + PEER_TTL })
      return this.reply(host, port, m.t, {})
    }
    this.error(host, port, m.t, 204, 'method unknown')
  }

  // ---- lookups ----------------------------------------------------------------------------------
  async bootstrap() {
    const seeds = []
    await Promise.allSettled(this.bootstrapList.map(async ({ host, port }) => { for (const ip of await this.resolve(host)) seeds.push({ host: ip, port }) }))
    // Routers are chosen by us, not learnt from strangers, so LAN rules do not apply to them. Saved nodes
    // were learnt from strangers, so they do.
    for (const n of (Array.isArray(this.known) ? this.known : []).slice(0, 200)) if (usable(n?.host, n?.port, this.lan)) seeds.push({ host: n.host, port: n.port })
    await Promise.allSettled(seeds.map((s) => this.query(s.host, s.port, 'find_node', { target: this.id })
      .then((r) => { for (const n of unpackNodes(r.nodes)) this.addNode(n.id, n.host, n.port) })))
    if (this.nodes.size) await this.lookup(this.id, { peers: false })
    return this.nodes.size
  }

  async lookup(target, { peers: wantPeers = true } = {}) {
    target = Buffer.from(target)
    const seen = new Map(), asked = new Set(), failed = new Set(), found = new Map(), tokens = new Map()
    for (const n of this.closest(target, K * 2)) seen.set(key(n.host, n.port), n)
    // Asynchronous Kademlia: PARALLEL queries in flight, the next-closest unasked node starts as soon as
    // one answers or times out, so one dead node never stalls the rest. At most MAX_QUERIES in all.
    const replied = new Set()
    let inflight = 0, budget = MAX_QUERIES
    await new Promise((done) => {
      const pump = () => {
        if (!this.destroyed) {
          for (const n of [...seen.values()].filter((x) => !failed.has(key(x.host, x.port))).sort(nearer(target)).slice(0, K)) {
            if (inflight >= PARALLEL || budget <= 0) break
            const k = key(n.host, n.port)
            if (asked.has(k)) continue
            asked.add(k)
            inflight++
            budget--
            this.query(n.host, n.port, wantPeers ? 'get_peers' : 'find_node', wantPeers ? { info_hash: target } : { target }).then((r) => {
              replied.add(k)
              if (Buffer.isBuffer(r.token)) tokens.set(k, r.token)
              for (const c of unpackNodes(r.nodes)) {
                const ck = key(c.host, c.port)
                if (usable(c.host, c.port, this.lan) && !c.id.equals(this.id) && !seen.has(ck) && seen.size < 2000) seen.set(ck, c)
              }
              if (Array.isArray(r.values)) for (const v of r.values.slice(0, REPLY_PEERS)) {
                if (!Buffer.isBuffer(v) || v.length !== 6) continue
                const p = unpackPeer(v)
                if (usable(p.host, p.port, this.lan)) found.set(key(p.host, p.port), p)
              }
            }, () => { failed.add(k) }).finally(() => { inflight--; pump() })
          }
        }
        if (inflight === 0) done()
      }
      pump()
    })
    const nodes = [...seen.values()].filter((n) => replied.has(key(n.host, n.port))).sort(nearer(target)).slice(0, K)
      .map((n) => ({ ...n, token: tokens.get(key(n.host, n.port)) }))
    return { peers: [...found.values()], nodes }
  }

  async announce(infohash, port) {
    const { nodes } = await this.lookup(infohash)
    const done = await Promise.allSettled(nodes.filter((n) => n.token).map((n) =>
      this.query(n.host, n.port, 'announce_peer', { info_hash: Buffer.from(infohash), port, token: n.token, implied_port: 1 })))
    return done.filter((d) => d.status === 'fulfilled').length
  }

  // Up to n good nodes to save for the next run's bootstrap.
  saved(n = 64) { return this.closest(this.id, n).map(({ host, port }) => ({ host, port })) }
  destroy() {
    this.destroyed = true
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(new Error('closed')) }
    this.pending.clear()
  }
}
