// The serverless multiplayer mesh. One UDP port carries both the BitTorrent DHT (to find players) and
// the game's own encrypted sessions (to play with them). No game server exists anywhere.
//
//   const mesh = await createMesh({ identity, compat: 'nfk1:<map stamp>:<build hash>' })
//   const { world, members } = await mesh.joinRandom()   // the open world nearest in round-trip time
//   mesh.on('state', (peerId, update) => drawCar(peerId, update))
//   mesh.send({ seq, t, x, y, z, h, vx, vz, build })       // ~10-20 times a second
//   mesh.on('kicked', (peerId, flags) => ...)              // a cheater, removed from this player's world
//   await mesh.close()
//
// Finding a world. Every player announces itself on the DHT under the lobby info-hash
// sha1('nfk-mesh-1|<compat>|lobby'), so only identical game builds and map packs meet. A newcomer
// looks that up, opens sessions with up to 12 of the players found, learns their signed records
// (which world, how full) and more records by peer exchange, pings them, and joins the world whose
// nearest member answers fastest. If no world has room it starts one.
//
// Layers of protection, outermost first:
//   1. DNS for the DHT bootstrap routers goes over HTTPS to three resolvers; two must agree (doh.mjs).
//   2. The DHT drops malformed, unsolicited and excessive packets, and private addresses (dht.mjs).
//   3. Players are Ed25519 keys with a proof of work, so fake players are costly (identity.mjs).
//   4. Records about players are signed by them; peers pass them on but cannot alter them (records.mjs).
//   5. Sessions are hybrid post-quantum (X25519 + ML-KEM-768), mutually authenticated, AEAD-sealed
//      and replay-proof, and pinned to the id in the record dialled (session.mjs).
//   6. Messages are size-capped JSON with strict shapes; HELLOs and relays are rate-limited.
//   7. Every member referees every other member's car (public/anticheat.js). A cheater is kicked,
//      banned for BAN_MS and reported; enough reports from other members ban it everywhere.
//   8. Relays forward sealed packets they cannot read or alter; they can only drop them.
//
// NAT. A player learns its public address from what peers see ('you' in their first message). When
// two members cannot reach each other directly, a member both know introduces them and both send
// HELLOs at once, which opens most home routers ('intro' / 'punch'). Where that fails, a member that
// offers to relay (`relay: true`, and a reachable address) carries their sealed packets.
//
// Privacy: joining announces this machine's public IP address on the public DHT, as any BitTorrent
// client does. Hosts must only start the mesh after the player has agreed to that.
import dgram from 'node:dgram'
import { createHash, randomBytes } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { isIPv4 } from 'node:net'
import { DHT } from './dht.mjs'
import { createDoh } from './doh.mjs'
import { hello, welcome, finish, confirm, typeOf, indexOf, TYPE } from './session.mjs'
import { makeRecord, Book, MAX_PLAYERS } from './records.mjs'
import { createReferee } from '../public/anticheat.js'
import { usable, key } from './addr.mjs'

export const PROTOCOL = 'nfk-mesh-1'
export const BOOTSTRAP = [
  { host: 'router.bittorrent.com', port: 6881 },
  { host: 'dht.transmissionbt.com', port: 6881 },
  { host: 'router.utorrent.com', port: 6881 },
]
export const BAN_MS = 30 * 60e3
const MAX_MSG = 16 * 1024, MAX_LINKS = 96, IDLE = 60e3, KEEPALIVE = 15e3, REANNOUNCE = 10 * 60e3
const HEX64 = /^[0-9a-f]{64}$/, HEX16 = /^[0-9a-f]{16}$/
const RELAY = 1, RELAYED = 2, FRAG = 3 // binary frame kinds (JSON messages start with '{')
// One sealed datagram carries at most ONE bytes of message, even when a relay wraps it again
// (+64 bytes); bigger messages go as sealed fragments of PIECE bytes, at most MAX_FRAGS of them.
const ONE = 1300, PIECE = 1280, MAX_FRAGS = Math.ceil(16 * 1024 / PIECE), PENDING_MS = 5000
export const infohash = (...parts) => createHash('sha1').update([PROTOCOL, ...parts].join('|')).digest()

function bucket(rate, burst) { // token bucket: allow() -> bool
  let tokens = burst, at = Date.now()
  return () => { const t = Date.now(); tokens = Math.min(burst, tokens + ((t - at) / 1000) * rate); at = t; if (tokens < 1) return false; tokens--; return true }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms).unref?.())
const within = (p, ms, why = 'timeout') => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(why)), ms).unref?.())])

export async function createMesh(o = {}) {
  const mesh = new Mesh(o)
  await mesh.listen()
  return mesh
}

export class Mesh extends EventEmitter {
  constructor({ identity, compat, port = 0, host = '0.0.0.0', bootstrap = BOOTSTRAP, doh = null, lan = false, relay = false,
    now = Date.now, specOf, difficulty, filter = null, maxPlayers = MAX_PLAYERS, seeds = [], known = [] } = {}) {
    super()
    if (!identity || !compat) throw new Error('mesh: identity and compat are required')
    Object.assign(this, { me: identity, compat, port, host, lan, relay, now, difficulty, filter, maxPlayers, seeds })
    this.doh = doh ?? (lan ? null : createDoh())
    this.book = new Book({ compat, lan, now, difficulty })
    this.referee = createReferee({ specOf, now })
    this.links = new Map() // path -> link
    this.byIndex = new Map() // local session index -> link
    this.byPeer = new Map() // peer id -> link (the best one)
    this.world = null // { id, members: Set(peerId) }
    this.joins = new Map() // world -> { resolve, reject }
    this.expected = new Set() // newcomers a member has vouched for, admitted when their session is up
    this.reports = new Map() // subject -> Set(reporter)
    this.seenHello = new Map()
    this.helloLimits = new Map()
    this.relayLimits = new Map()
    this.observed = new Map() // 'ip:port' -> Set of peers who saw us there (their 'you')
    this.seq = 0
    this.timers = []
    this.dht = new DHT({ send: (b, h, p) => this.sendRaw(b, h, p), bootstrap, known, lan, now,
      resolve: async (h) => (isIPv4(h) ? [h] : this.doh ? (await this.doh.resolve(h)).addresses : []) })
  }

  // ---- socket -----------------------------------------------------------------------------------
  listen() {
    return new Promise((resolve, reject) => {
      this.sock = dgram.createSocket({ type: 'udp4', reuseAddr: false })
      this.sock.on('error', (e) => this.emit('error', e))
      this.sock.on('message', (buf, r) => this.receive(buf, r))
      this.sock.once('error', reject)
      this.sock.bind(this.port, this.host, () => {
        this.port = this.sock.address().port
        this.timers.push(setInterval(() => this.tick(), KEEPALIVE))
        this.timers.forEach((t) => t.unref?.())
        resolve(this)
      })
    })
  }
  sendRaw(buf, host, port) {
    if (this.filter && !this.filter('out', host, port)) return
    if (!this.sock || buf.length > 1452) return
    this.sock.send(buf, port, host, () => {})
  }
  receive(buf, r) {
    if (this.filter && !this.filter('in', r.address, r.port)) return
    if (buf.length > 1500) return
    if (buf[0] === 0x64) return this.dht.handle(buf, r)
    if (typeOf(buf)) this.inbound(buf, `udp:${r.address}:${r.port}`)
  }
  // A path is either a UDP address or a relay route: 'relay:<relay id>:<peer id>'.
  transmit(path, packet) {
    if (path.startsWith('udp:')) { const [, h, p] = path.split(':'); return this.sendRaw(packet, h, +p) }
    const [, via, to] = path.split(':'), l = this.byPeer.get(via)
    if (l?.session) this.binary(l, RELAY, to, packet)
  }
  // Relay traffic travels as binary inside a sealed frame, [kind][32-byte peer id][packet], so a
  // relayed HELLO (the largest packet) still fits one datagram: about 1,373 bytes in all.
  binary(link, kind, peer, packet) {
    if (!link?.session || link.session.expired) return false
    this.transmit(link.path, link.session.seal(Buffer.concat([Buffer.from([kind]), Buffer.from(peer, 'hex'), packet])))
    return true
  }

  // ---- sessions ---------------------------------------------------------------------------------
  inbound(packet, path) {
    const type = typeOf(packet)
    try {
      if (type === TYPE.HELLO) {
        const host = path.split(':')[1]
        let allow = this.helloLimits.get(host)
        if (!allow) { if (this.helloLimits.size > 5000) this.helloLimits.clear(); this.helloLimits.set(host, (allow = bucket(4, 8))) }
        if (!allow()) return
        if (this.links.size >= MAX_LINKS) this.prunePending()
        if (this.links.size >= MAX_LINKS) return
        const index = this.freshIndex()
        const w = welcome(this.me, packet, { index, now: this.now, seen: this.seenHello, difficulty: this.difficulty })
        if (!w || this.book.isBanned(w.pending.peer.toString('hex'))) return
        const link = this.link(path)
        Object.assign(link, { pendingResp: w.pending, index })
        this.byIndex.set(index, link)
        return this.transmit(path, w.packet)
      }
      const link = this.byIndex.get(indexOf(packet))
      if (!link) return
      if (type === TYPE.WELCOME && link.pendingInit) {
        const f = finish(link.pendingInit, packet, { expect: link.expect, difficulty: this.difficulty })
        if (!f) return
        link.pendingInit = null
        this.transmit(link.path, f.packet)
        return this.up(link, f.session)
      }
      if (type === TYPE.CONFIRM && link.pendingResp) {
        const s = confirm(link.pendingResp, packet)
        if (!s) return
        link.pendingResp = null
        return this.up(link, s)
      }
      if (type === TYPE.DATA && link.session) {
        const out = link.session.open(packet)
        if (!out || out.length > MAX_MSG) return
        link.seen = this.now()
        // An authenticated packet from a new UDP address: the peer's NAT moved it. Follow it.
        if (path !== link.path && path.startsWith('udp:') && link.path.startsWith('udp:')) { this.links.delete(link.path); link.path = path; this.links.set(path, link) }
        if ((out[0] === RELAY || out[0] === RELAYED) && out.length > 33) {
          const peer = out.subarray(1, 33).toString('hex'), inner = out.subarray(33)
          if (this.book.isBanned(link.peer) && out[0] === RELAY) return
          return out[0] === RELAY ? this.onRelay(link, peer, inner) : link.peer && this.inbound(Buffer.from(inner), `relay:${link.peer}:${peer}`)
        }
        if (out[0] === FRAG && out.length > 7) return this.fragment(link, out)
        this.deliver(link, out)
      }
    } catch (e) { this.emit('warning', e) }
  }
  deliver(link, out) {
    if (out[0] !== 0x7b) return // '{': messages are JSON objects
    let m
    try { m = JSON.parse(out.toString()) } catch { return }
    if (m && typeof m === 'object' && typeof m.k === 'string') this.handle(link, m)
  }
  // Reassemble [FRAG][id 4][index][count][piece]. Each piece was sealed on its own, so a stranger cannot
  // inject one; the limits only bound what a misbehaving peer can make us hold: 4 messages, 5 seconds.
  fragment(link, out) {
    const id = out.readUInt32BE(1), i = out[5], n = out[6], piece = out.subarray(7)
    if (n < 2 || n > MAX_FRAGS || i >= n || piece.length > PIECE) return
    const t = this.now(), frags = (link.frags ??= new Map())
    for (const [k, f] of frags) if (t - f.at > PENDING_MS) frags.delete(k)
    let f = frags.get(id)
    if (!f) { if (frags.size >= 4) return; f = { n, parts: new Array(n), got: 0, at: t }; frags.set(id, f) }
    if (f.n !== n || f.parts[i]) return
    f.parts[i] = Buffer.from(piece)
    if (++f.got < n) return
    frags.delete(id)
    this.deliver(link, Buffer.concat(f.parts))
  }
  // Half-open handshakes from strangers must not hold every slot: drop those older than PENDING_MS.
  prunePending() {
    const t = this.now()
    for (const l of [...this.links.values()]) if (!l.session && t - l.seen > PENDING_MS && !l.waiters.length) this.drop(l)
  }
  freshIndex() { let i; do i = randomBytes(4).readUInt32BE(); while (this.byIndex.has(i)); return i }
  link(path) {
    let l = this.links.get(path)
    if (!l) {
      if (this.links.size >= MAX_LINKS) { // evict a stranger's half-open link first, a world member's last
        const rank = (x) => (x.session ? 1 : 0) + (this.world?.members.has(x.peer) ? 2 : 0)
        this.drop([...this.links.values()].sort((a, b) => rank(a) - rank(b) || a.seen - b.seen)[0])
      }
      l = { path, session: null, peer: null, seen: this.now(), rtt: null, pings: new Map(), waiters: [] }
      this.links.set(path, l)
    }
    return l
  }
  up(link, session) {
    if (link.index !== undefined) this.byIndex.set(link.index, link)
    link.session = session
    link.peer = session.peer
    link.seen = this.now()
    if (this.world && this.expected.delete(session.peer)) { this.world.members.add(session.peer); this.emit('join', session.peer) }
    const best = this.byPeer.get(session.peer)
    if (!best || !best.session || (best.path.startsWith('relay:') && link.path.startsWith('udp:'))) this.byPeer.set(session.peer, link)
    const you = link.path.startsWith('udp:') ? link.path.slice(4) : undefined
    this.message(link, { k: 'rec', rec: this.record(), you })
    for (const w of link.waiters.splice(0)) w.resolve(link)
    this.emit('link', session.peer, link.path)
  }
  // Open a session along a path; `expect` pins the peer's id (hex) when we know whom we are calling.
  connect(path, expect = null, { tries = 3, gap = 700 } = {}) {
    const old = this.links.get(path)
    if (old?.session && !old.session.expired) return Promise.resolve(old)
    if (old) this.drop(old)
    const link = this.link(path)
    link.expect = expect ? Buffer.from(expect, 'hex') : null
    const done = new Promise((resolve, reject) => link.waiters.push({ resolve, reject }))
    ;(async () => {
      for (let i = 0; i < tries && !link.session && this.links.get(path) === link; i++) {
        // A fresh HELLO each try: a repeated one is refused as a replay.
        if (link.index !== undefined) this.byIndex.delete(link.index)
        link.index = this.freshIndex()
        const h = hello(this.me, { index: link.index, now: this.now })
        link.pendingInit = h.state
        this.byIndex.set(link.index, link)
        this.transmit(path, h.packet)
        await wait(gap)
      }
      if (!link.session) { for (const w of link.waiters.splice(0)) w.reject(new Error('no answer')); this.drop(link) }
    })()
    return done
  }
  drop(link) {
    if (!link) return
    this.links.delete(link.path)
    if (link.index !== undefined) this.byIndex.delete(link.index)
    if (link.peer && this.byPeer.get(link.peer) === link) {
      this.byPeer.delete(link.peer)
      const other = [...this.links.values()].find((l) => l.peer === link.peer && l.session)
      if (other) this.byPeer.set(link.peer, other)
    }
  }
  message(link, m) {
    if (!link?.session || link.session.expired) return false
    const body = Buffer.from(JSON.stringify(m))
    if (body.length > MAX_MSG) return false
    if (body.length <= ONE) { this.transmit(link.path, link.session.seal(body)); return true }
    const id = randomBytes(4), n = Math.ceil(body.length / PIECE)
    for (let i = 0; i < n; i++) this.transmit(link.path, link.session.seal(Buffer.concat([Buffer.from([FRAG]), id, Buffer.from([i, n]), body.subarray(i * PIECE, (i + 1) * PIECE)])))
    return true
  }
  to(peer, m) { return this.message(this.byPeer.get(peer), m) }

  // ---- records ----------------------------------------------------------------------------------
  myAddrs() {
    const best = [...this.observed].sort((a, b) => b[1].size - a[1].size).map(([a]) => a)
    if (this.lan) best.push(`127.0.0.1:${this.port}`)
    return [...new Set(best)].filter((a) => { const [h, p] = a.split(':'); return usable(h, +p, this.lan) }).slice(0, 2)
  }
  record() {
    return makeRecord(this.me, { addrs: this.myAddrs(), world: this.world?.id ?? null, relay: this.relay, compat: this.compat,
      players: this.world ? this.world.members.size + 1 : 0, seq: ++this.seq + this.now() * 1000, now: this.now })
  }

  // ---- messages ---------------------------------------------------------------------------------
  handle(link, m) {
    const peer = link.peer, k = m.k
    if (this.book.isBanned(peer)) return
    if (k === 'rec') {
      if (m.rec?.r?.id !== peer) return // a player speaks only for itself here
      this.book.add(m.rec)
      if (typeof m.you === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(m.you)) {
        const [h, p] = m.you.split(':')
        const voters = this.observed.get(m.you) ?? (this.observed.size < 16 ? new Set() : null)
        if (usable(h, +p, this.lan) && voters && voters.size < 64) this.observed.set(m.you, voters.add(peer)) // one vote per peer
      }
      return this.emit('record', peer)
    }
    if (k === 'ping' && Number.isSafeInteger(m.n)) return this.message(link, { k: 'pong', n: m.n })
    if (k === 'pong' && link.pings.has(m.n)) {
      const ms = this.now() - link.pings.get(m.n)
      link.pings.delete(m.n)
      link.rtt = link.rtt == null ? ms : link.rtt * 0.7 + ms * 0.3
      this.book.rtt(peer, ms)
      return
    }
    if (k === 'pexq') return this.message(link, { k: 'pex', recs: this.book.pick(20, (r) => r.id !== peer).map((e) => e.signed).concat(this.record()) })
    if (k === 'pex' && Array.isArray(m.recs)) { let n = 0; for (const r of m.recs.slice(0, 24)) if (this.book.add(r)) n++; return this.emit('pex', peer, n) }
    if (k === 'join' && typeof m.world === 'string') return this.onJoin(link, m.world)
    if (k === 'welcome' || k === 'full') { const j = this.joins.get(m.world); if (j) { this.joins.delete(m.world); k === 'welcome' ? j.resolve(m) : j.reject(new Error('world full')) } return }
    if (k === 'member' && this.world && m.world === this.world.id && this.world.members.has(peer)) {
      // A member vouches for a newcomer: admit it once its own session with us is up.
      const rec = this.book.add(m.rec) ?? this.book.get(m.rec?.r?.id)
      if (!rec || rec.id === this.me.id || this.book.isBanned(rec.id) || this.world.members.size + 1 >= this.maxPlayers) return
      if (this.byPeer.get(rec.id)?.session) { if (!this.world.members.has(rec.id)) { this.world.members.add(rec.id); this.emit('join', rec.id) } } else this.expected.add(rec.id)
      return
    }
    if (k === 'state' && this.world?.members.has(peer) && m.u && typeof m.u === 'object') return this.onState(peer, m.u)
    if (k === 'bye' && this.world?.members.delete(peer)) { this.referee.forget(peer); return this.emit('leave', peer) }
    if (k === 'report' && this.world?.members.has(peer) && HEX64.test(m.subject)) return this.onReport(peer, m.subject)
    if (k === 'intro' && HEX64.test(m.to)) return this.onIntro(link, m.to)
    if (k === 'punch' && m.rec && (link.punches ??= bucket(1, 3))()) {
      const rec = this.book.add(m.rec) ?? this.book.get(m.rec?.r?.id)
      if (rec && rec.id === m.rec.r.id) for (const a of rec.addrs) this.connect('udp:' + a, rec.id, { tries: 4, gap: 300 }).catch(() => {})
      return
    }
  }

  // ---- worlds -----------------------------------------------------------------------------------
  async start() {
    if (this.started) return this.started
    this.started = (async () => {
      await this.dht.bootstrap()
      for (const name of this.seeds) { // optional: signed records published as DNS TXT, read over DoH
        try { for (const t of await this.doh.txt(name)) this.book.add(JSON.parse(Buffer.from(t, 'base64').toString())) } catch {}
      }
    })()
    return this.started
  }
  async announce() {
    const jobs = [this.dht.announce(infohash(this.compat, 'lobby'), this.port)]
    if (this.world) jobs.push(this.dht.announce(infohash(this.compat, 'world', this.world.id), this.port))
    await Promise.allSettled(jobs)
    this.announced = this.now()
  }
  async ping(link, n = 3) {
    for (let i = 0; i < n; i++) {
      const id = Math.floor(Math.random() * 2 ** 31)
      link.pings.set(id, this.now())
      this.message(link, { k: 'ping', n: id })
      await wait(120)
    }
    await wait(250)
    for (const id of link.pings.keys()) link.pings.delete(id)
    return link.rtt
  }
  async joinRandom({ candidates = 12 } = {}) {
    await this.start()
    const { peers } = await this.dht.lookup(infohash(this.compat, 'lobby'))
    const me = new Set(this.myAddrs().concat(`127.0.0.1:${this.port}`))
    const targets = peers.map((p) => key(p.host, p.port)).filter((a) => !me.has(a)).slice(0, candidates)
    const links = (await Promise.allSettled(targets.map((a) => this.connect('udp:' + a)))).filter((r) => r.status === 'fulfilled').map((r) => r.value)
    await wait(150) // their records arrive just after the handshake
    await Promise.allSettled(links.map(async (l) => { this.message(l, { k: 'pexq' }); await this.ping(l) }))
    // The open world whose nearest member we reach fastest; a fuller world wins a tie.
    const worlds = new Map()
    for (const { rec } of this.book.pick(500, (r) => r.world && r.players < this.maxPlayers && !this.book.isBanned(r.id))) {
      const rtt = this.byPeer.get(rec.id)?.rtt ?? this.book.recs.get(rec.id)?.rtt
      const w = worlds.get(rec.world) ?? { id: rec.world, rtt: Infinity, via: null, players: 0 }
      if (rtt != null && rtt < w.rtt && this.byPeer.get(rec.id)?.session) Object.assign(w, { rtt, via: rec.id })
      w.players = Math.max(w.players, rec.players)
      worlds.set(rec.world, w)
    }
    const choice = [...worlds.values()].filter((w) => w.via).sort((a, b) => a.rtt - b.rtt || b.players - a.players)[0]
    if (choice) {
      try { return await this.join(choice.id, choice.via) } catch (e) { this.emit('warning', e) }
    }
    return this.create()
  }
  async create() {
    await this.start()
    await this.leave()
    this.world = { id: randomBytes(8).toString('hex'), members: new Set() }
    this.announce().catch(() => {})
    this.emit('world', this.world.id, [])
    return { world: this.world.id, members: [], created: true }
  }
  async join(worldId, via) {
    if (!HEX16.test(worldId)) throw new Error('bad world')
    if (!this.byPeer.get(via)?.session) throw new Error('no session with ' + String(via).slice(0, 8))
    await this.leave()
    const answer = within(new Promise((resolve, reject) => this.joins.set(worldId, { resolve, reject })), 4000, 'join timed out')
    this.to(via, { k: 'join', world: worldId })
    const w = await answer
    this.world = { id: worldId, members: new Set([via]) }
    const others = (Array.isArray(w.members) ? w.members.slice(0, this.maxPlayers) : []).map((s) => this.book.add(s) ?? this.book.get(s?.r?.id)).filter((r) => r && r.id !== this.me.id && r.id !== via)
    await Promise.allSettled(others.map((r) => this.reach(r, via)))
    for (const r of others) if (this.byPeer.get(r.id)?.session) this.world.members.add(r.id)
    this.announce().catch(() => {})
    this.emit('world', worldId, [...this.world.members])
    return { world: worldId, members: [...this.world.members], created: false }
  }
  // Reach a world member: directly, then by an introduction (hole punch), then through a relay.
  async reach(rec, via) {
    for (const a of rec.addrs) { try { return await this.connect('udp:' + a, rec.id, { tries: 2, gap: 500 }) } catch {} }
    this.to(via, { k: 'intro', to: rec.id })
    for (let i = 0; i < 12 && !this.byPeer.get(rec.id)?.session; i++) await wait(150)
    if (this.byPeer.get(rec.id)?.session) return this.byPeer.get(rec.id)
    const relays = [via, ...this.book.pick(8, (r) => r.relay).map((e) => e.rec.id)].filter((id) => this.byPeer.get(id)?.session && this.book.get(id)?.relay)
    for (const r of relays) { try { return await this.connect(`relay:${r}:${rec.id}`, rec.id, { tries: 3, gap: 600 }) } catch {} }
    throw new Error('unreachable ' + rec.id.slice(0, 8))
  }
  onJoin(link, worldId) {
    if (!this.world || this.world.id !== worldId || this.world.members.size + 1 >= this.maxPlayers) return this.message(link, { k: 'full', world: worldId })
    const members = [...this.world.members].map((id) => this.book.signed(id)).filter(Boolean).concat(this.record())
    for (const id of this.world.members) this.to(id, { k: 'member', world: worldId, rec: this.book.signed(link.peer) })
    this.world.members.add(link.peer)
    this.message(link, { k: 'welcome', world: worldId, members })
    this.emit('join', link.peer)
  }
  async leave() {
    if (!this.world) return
    for (const id of this.world.members) this.to(id, { k: 'bye' })
    this.world = null
    this.expected.clear()
  }

  // ---- play -------------------------------------------------------------------------------------
  send(update) {
    if (!this.world) return 0
    let n = 0
    for (const id of this.world.members) if (this.to(id, { k: 'state', u: update })) n++
    return n
  }
  onState(peer, u) {
    const v = this.referee.observe(peer, u)
    if (v.verdict === 'kick') return this.kick(peer, v.flags)
    if (v.ok) this.emit('state', peer, u, v)
    else if (v.flags.length && v.flags[0] !== 'stale') this.emit('suspect', peer, v)
  }
  kick(peer, flags = []) {
    if (!this.world?.members.has(peer)) return
    this.world.members.delete(peer)
    this.book.ban(peer, BAN_MS)
    for (const id of this.world.members) this.to(id, { k: 'report', subject: peer })
    this.to(peer, { k: 'bye' })
    for (const l of [...this.links.values()]) if (l.peer === peer) this.drop(l)
    this.referee.forget(peer)
    this.emit('kicked', peer, flags)
  }
  onReport(reporter, subject) {
    if (subject === this.me.id) return this.emit('reported', reporter)
    const set = this.reports.get(subject) ?? new Set()
    set.add(reporter)
    this.reports.set(subject, set)
    const others = this.world ? this.world.members.size : 1
    if (set.size >= Math.max(2, Math.ceil(others / 2))) this.kick(subject, ['reported'])
  }

  // ---- NAT help -------------------------------------------------------------------------------
  onIntro(link, target) {
    const there = this.byPeer.get(target)
    if (!there?.session || !link.peer) return
    const a = this.book.signed(link.peer), b = this.book.signed(target)
    if (!a || !b) return
    this.message(there, { k: 'punch', rec: a })
    this.message(link, { k: 'punch', rec: b })
  }
  onRelay(link, to, p) {
    if (!this.relay || !link.peer || to === link.peer) return
    const there = this.byPeer.get(to)
    if (!there?.session || !there.path.startsWith('udp:') || p.length > 1400) return
    const pair = link.peer + to
    let allow = this.relayLimits.get(pair)
    if (!allow) { if (this.relayLimits.size > 2000) this.relayLimits.clear(); this.relayLimits.set(pair, (allow = bucket(60, 120))) }
    if (allow()) this.binary(there, RELAYED, link.peer, p)
  }

  // ---- housekeeping -----------------------------------------------------------------------------
  tick() {
    const t = this.now()
    for (const l of [...this.links.values()]) {
      if (t - l.seen > IDLE && !(this.world?.members.has(l.peer))) { this.drop(l); continue }
      if (l.session?.expired) { // a session lives LIFETIME; a member's is renewed, through another member if need be
        const peer = l.peer
        this.drop(l)
        const r = peer && this.world?.members.has(peer) && this.book.get(peer)
        const via = r && ([...this.world.members].find((id) => id !== peer && this.byPeer.get(id)?.session) ?? peer)
        if (r) this.reach(r, via).catch(() => {})
        continue
      }
      if (l.session && this.world?.members.has(l.peer)) this.message(l, { k: 'ping', n: Math.floor(Math.random() * 2 ** 31) })
    }
    if (this.world && t - (this.announced ?? 0) > REANNOUNCE) this.announce().catch(() => {})
    this.book.prune()
    this.prunePending()
  }
  peers() { return [...this.byPeer.values()].filter((l) => l.session).map((l) => ({ id: l.peer, path: l.path, rtt: l.rtt, member: !!this.world?.members.has(l.peer) })) }
  async close() {
    await this.leave()
    for (const t of this.timers) clearInterval(t)
    this.dht.destroy()
    await new Promise((r) => (this.sock ? this.sock.close(r) : r()))
    this.sock = null
  }
}
