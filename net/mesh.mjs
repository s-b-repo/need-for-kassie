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
// (which world, how full) and more records by peer exchange, pings them, and joins one of the open
// worlds at random among those whose nearest member answers quickly (within GOOD_RTT, or 1.5 times the
// best). If no world has room it starts one. A world holds MAX_PLAYERS (70) players.
// Every world carries the same shared start pose (WORLD_START): a fixed pose in the map's
// coordinate space, told to every member when the world is announced.
//
// Seventy cars at 20 states a second to everyone would be about 1,400 packets a second out. A car is
// sent at full rate only to members within NEAR metres of it, at FAR_MS to those within MID, and at
// DISTANT_MS to the rest; a state carrying shots or a dance-off invite goes to everyone it concerns.
// 3D events: a page publishes one with mesh-world-event (the bridge checks it: the event must be an
// object whose map is this machine's map stamp, with a non-empty type, at most 1024 bytes of JSON).
// The bridge tells its own page and sends an internal k:'world-event' message to the other members,
// each of which tells its own page.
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
const MAX_MSG = 40 * 1024, MAX_LINKS = 160, IDLE = 60e3, KEEPALIVE = 15e3, REANNOUNCE = 10 * 60e3
// Records last 600 s: each player sends a fresh one to its sessions this often, so members can always
// renew a session and vouch for each other. A member silent for MEMBER_IDLE has gone (no 'bye' needed).
const REFRESH = 4 * 60e3, MEMBER_IDLE = 90e3, REPORT_MS = 10 * 60e3
// Answers to strangers' HELLOs that are not sessions yet are capped on their own (HALF_OPEN), and all
// HELLOs share one budget, so a few hosts cannot hold every slot. A peer holds at most PER_PEER links.
const HALF_OPEN = 32, PER_PEER = 4
export const BUILD_MS = 5000 // how often an unchanged build is sent again
export const NEAR = 600, MID = 2500, FAR_MS = 200, DISTANT_MS = 1000, GOOD_RTT = 120
const HEX64 = /^[0-9a-f]{64}$/, HEX16 = /^[0-9a-f]{16}$/, ROOM_RE = /^[A-Z0-9]{4,12}$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
function safeEventObject(v, depth = 0) {
  if (!v || typeof v !== 'object') return true
  if (depth > 5) return false
  if (Array.isArray(v)) {
    for (const item of v) if (!safeEventObject(item, depth + 1)) return false
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return false
    return true
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || !safeEventObject(v[k], depth + 1)) return false
  }
  return true
}
const RELAY = 1, RELAYED = 2, FRAG = 3 // binary frame kinds (JSON messages start with '{')
// One sealed datagram carries at most ONE bytes of message, even when a relay wraps it again
// (+64 bytes); bigger messages go as sealed fragments of PIECE bytes, at most MAX_FRAGS of them.
const ONE = 1300, PIECE = 1280, MAX_FRAGS = Math.ceil(MAX_MSG / PIECE), PENDING_MS = 5000
export const infohash = (...parts) => createHash('sha1').update([PROTOCOL, ...parts].join('|')).digest()

// The shared start of every world: a fixed pose in the map's coordinate space (see MAP.md: game x points
// east, game z points south, and one game unit represents one projected metre). Members that join a
// world are told this start when they get the world's mesh-world message.
export const WORLD_START = { x: 0, z: 0 }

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
    this.world = null // { id, members: Set(peerId), start }
    this.joins = new Map() // world -> { resolve, reject }
    this.expected = new Set() // newcomers a member has vouched for, admitted when their session is up
    this.reports = new Map() // subject (a member) -> Map(reporter -> time)
    this.voted = new Map() // peer -> the 'you' address it last told us (one vote each)
    this.where = new Map() // member -> { x, z } from its last state, to pace what we send it
    this.sentAt = new Map() // member -> when our last state went to it
    this.builds = new Map() // member -> { look, at, n }: the build it was last sent, when and how often
    this.seenHello = new Map()
    this.helloLimits = new Map()
    this.helloAll = bucket(40, 80)
    this.relayLimits = new Map()
    this.reaching = new Set() // members we are trying to reach (reach()): a punch may name only these,
    this.punched = new Map() // 'id@ip:port' -> when we last dialled it for a punch
    this.punchAll = bucket(2, 4) // expected newcomers, or members; and punch dials are paced overall
    this.observed = new Map() // 'ip:port' -> Set of peers who saw us there (their 'you')
    this.seq = 0
    this.closed = false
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
        if (!allow) {
          if (this.helloLimits.size >= 5000) this.helloLimits.delete(this.helloLimits.keys().next().value) // the oldest host
          this.helloLimits.set(host, (allow = bucket(4, 8)))
        }
        if (!allow() || !this.helloAll()) return
        if (this.links.size >= MAX_LINKS) this.prunePending()
        const index = this.freshIndex()
        const w = welcome(this.me, packet, { index, now: this.now, seen: this.seenHello, difficulty: this.difficulty })
        if (!w) return
        const from = w.pending.peer.toString('hex')
        if (this.book.isBanned(from) || from === this.me.id) return
        const old = this.links.get(path)
        // Both sides dialling at once (a hole punch does exactly this): the larger id answers, the smaller
        // keeps its own dial, so both end with the same session. Likewise for a session made a moment ago.
        if (old && !old.session && old.pendingInit) {
          if (this.me.id < from || (old.expect && !old.expect.equals(w.pending.peer))) return
          if (this.byIndex.get(old.index) === old) this.byIndex.delete(old.index)
          old.pendingInit = null
          old.yielded = true // connect() stops sending HELLOs; its waiters resolve when our answer is confirmed
        }
        if (old?.session && !old.session.expired && old.peer !== from) return
        if (old?.session && this.now() - (old.upAt ?? 0) < 2000 && this.me.id < from) return
        // Strangers' half-open answers have their own cap: the oldest goes.
        const half = [...this.links.values()].filter((l) => l.pendingResp && !l.session && !l.waiters.length && l !== old)
        if (half.length >= HALF_OPEN) this.drop(half.sort((a, b) => a.seen - b.seen)[0])
        const link = this.link(path)
        if (link.respIndex !== undefined && this.byIndex.get(link.respIndex) === link) this.byIndex.delete(link.respIndex)
        Object.assign(link, { pendingResp: w.pending, respIndex: index })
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
        // Our answer's index is now the session's; an older one (an abandoned dial, the old session) goes.
        if (link.index !== undefined && link.index !== link.respIndex && this.byIndex.get(link.index) === link) this.byIndex.delete(link.index)
        link.index = link.respIndex
        return this.up(link, s)
      }
      if (type === TYPE.DATA && link.session) {
        const out = link.session.open(packet)
        if (!out || out.length > MAX_MSG) return
        link.seen = this.now()
        // An authenticated packet from a new UDP address: the peer's NAT moved it. Follow it.
        if (path !== link.path && path.startsWith('udp:') && link.path.startsWith('udp:')) {
          const there = this.links.get(path)
          if (there && there !== link) this.drop(there)
          if (this.links.get(link.path) === link) this.links.delete(link.path)
          link.path = path
          this.links.set(path, link)
        }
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
      if (this.links.size >= MAX_LINKS) { // evict a stranger's half-open link first, then our own dials, never a member
        const rank = (x) => (this.world?.members.has(x.peer) ? 9 : x.session ? 2 : x.waiters.length || x.pendingInit ? 1 : 0)
        const victim = [...this.links.values()].filter((x) => rank(x) < 9).sort((a, b) => rank(a) - rank(b) || a.seen - b.seen)[0]
        if (victim) this.drop(victim)
      }
      l = { path, session: null, peer: null, seen: this.now(), rtt: null, pings: new Map(), waiters: [] }
      this.links.set(path, l)
    }
    return l
  }
  up(link, session) {
    const oldPeer = link.peer
    if (link.index !== undefined) this.byIndex.set(link.index, link)
    if (link.respIndex !== undefined && link.respIndex !== link.index && this.byIndex.get(link.respIndex) === link) this.byIndex.delete(link.respIndex)
    link.frags?.clear?.()
    link.pings?.clear?.()
    link.session = session
    link.peer = session.peer
    link.seen = link.upAt = this.now()
    link.yielded = false
    if (oldPeer && oldPeer !== session.peer && this.byPeer.get(oldPeer) === link) {
      this.byPeer.delete(oldPeer)
      const other = [...this.links.values()].find((l) => l !== link && l.peer === oldPeer && l.session && !l.session.expired)
      if (other) this.byPeer.set(oldPeer, other)
    }
    // One peer, at most PER_PEER links (paths): the least recently heard go.
    const theirs = [...this.links.values()].filter((l) => l !== link && l.peer === session.peer && l.session).sort((a, b) => a.seen - b.seen)
    while (theirs.length >= PER_PEER) this.drop(theirs.shift())
    if (this.world && this.expected.delete(session.peer)) { this.world.members.add(session.peer); this.emit('join', session.peer) }
    const best = this.byPeer.get(session.peer)
    if (!best || !best.session || best.session.expired || (best.path.startsWith('relay:') && link.path.startsWith('udp:'))) this.byPeer.set(session.peer, link)
    const you = link.path.startsWith('udp:') ? link.path.slice(4) : undefined
    this.message(link, { k: 'rec', rec: this.record(), you })
    for (const w of link.waiters.splice(0)) w.resolve(link)
    this.emit('link', session.peer, link.path)
  }
  // Open a session along a path; `expect` pins the peer's id (hex) when we know whom we are calling.
  connect(path, expect = null, { tries = 3, gap = 700 } = {}) {
    if (this.closed) return Promise.reject(new Error('mesh closed'))
    const old = this.links.get(path)
    if (old?.session && !old.session.expired) {
      if (!expect || old.peer === expect) return Promise.resolve(old)
      return Promise.reject(new Error('peer mismatch'))
    }
    // A dial already on its way along this path, to the same peer: wait for it rather than restart it.
    if (old && !old.session && old.waiters.length && (old.pendingInit || old.yielded) && (!expect || old.expect?.toString('hex') === expect))
      return new Promise((resolve, reject) => old.waiters.push({ resolve, reject }))
    if (old) this.drop(old)
    const link = this.link(path)
    link.expect = expect ? Buffer.from(expect, 'hex') : null
    link.dialled = true
    const done = new Promise((resolve, reject) => link.waiters.push({ resolve, reject }))
    ;(async () => {
      for (let i = 0; i < tries && !this.closed && !link.session && this.links.get(path) === link; i++) {
        // A fresh HELLO each try: a repeated one is refused as a replay. Not once we answered theirs.
        if (!link.yielded) {
          if (link.index !== undefined && this.byIndex.get(link.index) === link) this.byIndex.delete(link.index)
          link.index = this.freshIndex()
          const h = hello(this.me, { index: link.index, now: this.now })
          link.pendingInit = h.state
          this.byIndex.set(link.index, link)
          this.transmit(path, h.packet)
        }
        await wait(gap)
      }
      if (!link.session) { for (const w of link.waiters.splice(0)) w.reject(new Error(this.closed ? 'mesh closed' : 'no answer')); this.drop(link) }
    })()
    return done
  }
  // Only what still points at this link is removed: a newer link on the same path keeps its entries.
  // Reject pending waiters and drop fragments/pings so evicted links never leak memory or hang.
  drop(link) {
    if (!link) return
    if (link.waiters?.length) for (const w of link.waiters.splice(0)) w.reject(new Error('link dropped'))
    link.frags?.clear?.()
    link.pings?.clear?.()
    if (this.links.get(link.path) === link) this.links.delete(link.path)
    for (const [i, l] of this.byIndex) if (l === link) this.byIndex.delete(i)
    if (link.peer && this.byPeer.get(link.peer) === link) {
      this.byPeer.delete(link.peer)
      const other = [...this.links.values()].find((l) => l !== link && l.peer === link.peer && l.session && !l.session.expired)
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
    // What a peer may send us: states at 30 a second (the bridge sends at most 20), anything else at 10.
    const allow = k === 'state' ? (link.statesIn ??= bucket(30, 30)) : (link.msgsIn ??= bucket(10, 40))
    if (!allow()) return
    if (k === 'world-event') { // a 3D event to the world: authenticate sender, validate shape/size, rate-limit
      if (!this.world || !this.world.members.has(peer)) return
      if (!(link.eventsIn ??= bucket(4, 10))()) return
      if (typeof m.map !== 'string' || !m.event || typeof m.event !== 'object' || Array.isArray(m.event)) return
      if (typeof m.event.type !== 'string' || !m.event.type || m.event.type.length > 64) return
      if (m.event.map !== m.map || !safeEventObject(m.event)) return
      let json
      try { json = JSON.stringify(m.event) } catch { return }
      if (Buffer.byteLength(json) > 1024) return
      // Pin `from` to the authenticated session peer id — never trust the sender-supplied field.
      this.emit('world-event', { map: m.map, event: JSON.parse(json), from: peer })
      return
    }
    if (k === 'rec') {
      if (m.rec?.r?.id !== peer) return // a player speaks only for itself here
      this.book.add(m.rec)
      // Where they see us: counted only from peers we dialled or world members, not strangers who dialled us.
      if (typeof m.you === 'string' && (link.dialled || this.world?.members.has(peer)) && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(m.you)) {
        const [h, p] = m.you.split(':')
        // One vote per peer: a new address from the same peer moves its vote, so no peer can fill the slots.
        const before = this.voted.get(peer)
        if (before && before !== m.you) { const v = this.observed.get(before); v?.delete(peer); if (v && !v.size) this.observed.delete(before) }
        const voters = this.observed.get(m.you) ?? (this.observed.size < 16 ? new Set() : null)
        if (usable(h, +p, this.lan) && voters && voters.size < 64) {
          this.observed.set(m.you, voters.add(peer))
          if (this.voted.size < 4096 || this.voted.has(peer)) this.voted.set(peer, m.you)
        }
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
    if (k === 'welcome' || k === 'full') { // only from the member we asked
      const j = this.joins.get(m.world)
      if (j && j.via === peer) { this.joins.delete(m.world); k === 'welcome' ? j.resolve(m) : j.reject(new Error('world full')) }
      return
    }
    if (k === 'member' && this.world && m.world === this.world.id && this.world.members.has(peer)) {
      // A member vouches for a newcomer: admit it once its own session with us is up.
      const rec = this.book.add(m.rec) ?? this.book.get(m.rec?.r?.id)
      if (!rec || rec.id === this.me.id || this.book.isBanned(rec.id) || this.world.members.size + 1 >= this.maxPlayers) return
      if (this.byPeer.get(rec.id)?.session) { if (!this.world.members.has(rec.id)) { this.world.members.add(rec.id); this.emit('join', rec.id) } } else this.expected.add(rec.id)
      return
    }
    if (k === 'state' && this.world?.members.has(peer) && m.u && typeof m.u === 'object') return this.onState(peer, m.u)
    if (k === 'bye' && this.world?.members.has(peer)) return this.gone(peer)
    if (k === 'report' && this.world?.members.has(peer) && HEX64.test(m.subject)) return this.onReport(peer, m.subject)
    if (k === 'intro' && HEX64.test(m.to) && this.world?.members.has(peer)) return this.onIntro(link, m.to)
    // A punch: a member tells us where it sees a player we are about to meet. We dial only that address
    // (never addresses a record claims), only for a player we are reaching, expect or play with and have
    // no session with, and at a paced rate: a punch cannot turn us into a reflector.
    if (k === 'punch' && m.rec && this.world?.members.has(peer) && typeof m.at === 'string' && (link.punches ??= bucket(1, 3))()) {
      const id = m.rec?.r?.id
      if (!HEX64.test(id) || id === peer || id === this.me.id || this.byPeer.get(id)?.session) return
      if (!this.reaching.has(id) && !this.expected.has(id) && !this.world.members.has(id)) return
      if (!/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(m.at)) return
      const [h, p] = m.at.split(':')
      if (!usable(h, +p, this.lan)) return
      const t = this.now(), mark = id + '@' + m.at
      if (t - (this.punched.get(mark) ?? -Infinity) < 10e3 || !this.punchAll()) return
      if (this.punched.size >= 512) this.punched.delete(this.punched.keys().next().value)
      this.punched.set(mark, t)
      if (this.book.add(m.rec) || this.book.get(id)) this.connect('udp:' + m.at, id, { tries: 3, gap: 300 }).catch(() => {})
      return
    }
  }

  // ---- worlds -----------------------------------------------------------------------------------
  async start() {
    if (this.closed) throw new Error('mesh closed')
    if (this.started) return this.started
    this.started = (async () => {
      await this.dht.bootstrap()
      if (this.closed) return
      for (const name of this.seeds) { // optional: signed records published as DNS TXT, read over DoH
        if (this.closed) return
        try { for (const t of await this.doh.txt(name)) this.book.add(JSON.parse(Buffer.from(t, 'base64').toString())) } catch {}
      }
    })()
    return this.started
  }
  async announce() {
    if (this.closed) return
    const lobbyKey = this.room ? infohash(this.compat, 'room', this.room) : infohash(this.compat, 'lobby')
    const jobs = [this.dht.announce(lobbyKey, this.port)]
    if (this.world) jobs.push(this.dht.announce(infohash(this.compat, 'world', this.world.id), this.port))
    await Promise.allSettled(jobs)
    if (!this.closed) this.announced = this.now()
  }
  async ping(link, n = 3) {
    for (let i = 0; i < n; i++) {
      if (this.closed || !link.session) break
      const id = Math.floor(Math.random() * 2 ** 31)
      link.pings.set(id, this.now())
      this.message(link, { k: 'ping', n: id })
      await wait(120)
    }
    if (!this.closed) await wait(250)
    for (const id of link.pings.keys()) link.pings.delete(id)
    return link.rtt
  }
  async joinRandom({ candidates = 12, room = null, extraTargets = [] } = {}) {
    if (this.closed) throw new Error('mesh closed')
    this.room = typeof room === 'string' && ROOM_RE.test(room.toUpperCase()) ? room.toUpperCase() : null
    await this.start()
    if (this.closed) throw new Error('mesh closed')
    const keyHash = this.room ? infohash(this.compat, 'room', this.room) : infohash(this.compat, 'lobby')
    const { peers } = await this.dht.lookup(keyHash)
    if (this.closed) throw new Error('mesh closed')
    const me = new Set(this.myAddrs().concat(`127.0.0.1:${this.port}`))
    const dhtTargets = peers.map((p) => key(p.host, p.port))
    const extra = Array.isArray(extraTargets)
      ? extraTargets.filter((a) => typeof a === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(a))
      : []
    const targets = [...new Set([...dhtTargets, ...extra])].filter((a) => !me.has(a)).slice(0, candidates)
    const links = (await Promise.allSettled(targets.map((a) => this.connect('udp:' + a)))).filter((r) => r.status === 'fulfilled').map((r) => r.value)
    if (this.closed) throw new Error('mesh closed')
    await wait(150) // their records arrive just after the handshake
    if (this.closed) throw new Error('mesh closed')
    await Promise.allSettled(links.map(async (l) => { this.message(l, { k: 'pexq' }); await this.ping(l) }))
    if (this.closed) throw new Error('mesh closed')
    const found = new Set(links.map((l) => l.peer).filter(Boolean))
    // The open world whose nearest member we reach fastest; a fuller world wins a tie.
    const worlds = new Map()
    for (const { rec } of this.book.pick(500, (r) => found.has(r.id) && r.world && r.players < this.maxPlayers && !this.book.isBanned(r.id))) {
      const rtt = this.byPeer.get(rec.id)?.rtt ?? this.book.recs.get(rec.id)?.rtt
      const w = worlds.get(rec.world) ?? { id: rec.world, rtt: Infinity, via: null, players: 0 }
      if (rtt != null && rtt < w.rtt && this.byPeer.get(rec.id)?.session) Object.assign(w, { rtt, via: rec.id })
      w.players = Math.max(w.players, rec.players)
      worlds.set(rec.world, w)
    }
    // Any open world whose nearest member answers quickly, picked at random: players meet anyone.
    const open = [...worlds.values()].filter((w) => w.via).sort((a, b) => a.rtt - b.rtt)
    const good = open.filter((w) => w.rtt <= Math.max(GOOD_RTT, (open[0]?.rtt ?? 0) * 1.5))
    const choice = good[Math.floor(Math.random() * good.length)]
    if (choice) {
      try { return await this.join(choice.id, choice.via) } catch (e) { if (this.closed) throw e; this.emit('warning', e) }
    }
    if (this.closed) throw new Error('mesh closed')
    return this.create()
  }
  async create() {
    if (this.closed) throw new Error('mesh closed')
    await this.start()
    if (this.closed) throw new Error('mesh closed')
    await this.leave()
    if (this.closed) throw new Error('mesh closed')
    this.world = { id: randomBytes(8).toString('hex'), members: new Set(), since: this.now(), start: { ...WORLD_START } }
    this.announce().catch(() => {})
    this.emit('world', this.world.id, [])
    return { world: this.world.id, members: [], created: true }
  }
  async join(worldId, via) {
    if (this.closed) throw new Error('mesh closed')
    if (!HEX16.test(worldId)) throw new Error('bad world')
    if (!this.byPeer.get(via)?.session) throw new Error('no session with ' + String(via).slice(0, 8))
    await this.leave()
    if (this.closed) throw new Error('mesh closed')
    const entry = { via }
    const pending = new Promise((resolve, reject) => Object.assign(entry, { resolve, reject }))
    this.joins.set(worldId, entry)
    let w
    try {
      const answer = within(pending, 4000, 'join timed out')
      this.to(via, { k: 'join', world: worldId })
      w = await answer
    } finally {
      if (this.joins.get(worldId) === entry) this.joins.delete(worldId)
    }
    if (this.closed) throw new Error('mesh closed')
    this.world = { id: worldId, members: new Set([via]), since: this.now(), start: { ...WORLD_START } }
    const others = (Array.isArray(w.members) ? w.members.slice(0, this.maxPlayers) : []).map((s) => this.book.add(s) ?? this.book.get(s?.r?.id)).filter((r) => r && r.id !== this.me.id && r.id !== via)
    await Promise.allSettled(others.map((r) => this.reach(r, via)))
    if (this.closed || !this.world) { this.world = null; throw new Error('mesh closed') }
    for (const r of others) if (this.byPeer.get(r.id)?.session) this.world.members.add(r.id)
    this.announce().catch(() => {})
    this.emit('world', worldId, [...this.world.members])
    return { world: worldId, members: [...this.world.members], created: false }
  }
  // Reach a world member: directly, then by an introduction (hole punch), then through a relay.
  async reach(rec, via) {
    this.reaching.add(rec.id)
    try { return await this.reachOnce(rec, via) } finally { this.reaching.delete(rec.id) }
  }
  async reachOnce(rec, via) {
    if (this.closed) throw new Error('mesh closed')
    for (const a of rec.addrs) { if (this.closed) throw new Error('mesh closed'); try { return await this.connect('udp:' + a, rec.id, { tries: 2, gap: 500 }) } catch {} }
    if (this.closed) throw new Error('mesh closed')
    this.to(via, { k: 'intro', to: rec.id })
    for (let i = 0; i < 12 && !this.closed && !this.byPeer.get(rec.id)?.session; i++) await wait(150)
    if (this.closed) throw new Error('mesh closed')
    if (this.byPeer.get(rec.id)?.session) return this.byPeer.get(rec.id)
    const relays = [via, ...this.book.pick(8, (r) => r.relay).map((e) => e.rec.id)].filter((id) => this.byPeer.get(id)?.session && this.book.get(id)?.relay)
    for (const r of relays) { if (this.closed) throw new Error('mesh closed'); try { return await this.connect(`relay:${r}:${rec.id}`, rec.id, { tries: 3, gap: 600 }) } catch {} }
    throw new Error('unreachable ' + rec.id.slice(0, 8))
  }
  onJoin(link, worldId) {
    if (!this.world || this.world.id !== worldId || this.world.members.size + 1 >= this.maxPlayers) return this.message(link, { k: 'full', world: worldId })
    const newcomer = this.book.signed(link.peer)
    if (!newcomer) return // require a verified signed record before vouching for the newcomer
    const members = [...this.world.members].map((id) => this.book.signed(id)).filter(Boolean).concat(this.record())
    for (const id of this.world.members) this.to(id, { k: 'member', world: worldId, rec: newcomer })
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
    const t = this.now(), urgent = Array.isArray(update.shots) && update.shots.length
    const builds = (this.builds ??= new Map())
    const { build, ...bare } = update, look = build ? JSON.stringify(build) : ''
    for (const id of this.world.members) {
      const w = this.where.get(id)
      const d = w && Number.isFinite(update.x) ? Math.hypot(w.x - update.x, w.z - update.z) : 0
      // Word of a reset goes to everyone at once: a referee who misses it sees a teleport.
      const gap = update.recover ? 0 : urgent && d < NEAR ? 0 : update.invite === id ? 0 : d < NEAR ? 0 : d < MID ? FAR_MS : DISTANT_MS
      if (gap && t - (this.sentAt.get(id) ?? -Infinity) < gap) continue
      // The build is most of a state's bytes and hardly ever changes: it goes with the first few states to a
      // member, whenever it changes, and once every BUILD_MS in case one was lost.
      const had = builds.get(id)
      const full = !had || had.look !== look || had.n < 3 || t - had.at > BUILD_MS || update.recover
      if (this.to(id, { k: 'state', u: full ? update : bare })) {
        n++
        this.sentAt.set(id, t)
        if (full) builds.set(id, { look, at: t, n: had?.look === look ? had.n + 1 : 1 })
      }
    }
    return n
  }
  // A member left (a 'bye', a kick, or silence): forget what we kept about it, and its reports.
  gone(peer, why = 'leave') {
    this.world?.members.delete(peer)
    this.referee.forget(peer)
    this.where.delete(peer)
    this.sentAt.delete(peer)
    this.builds.delete(peer)
    this.reports.delete(peer)
    for (const [subject, by] of this.reports) { by.delete(peer); if (!by.size) this.reports.delete(subject) }
    if (why === 'leave') this.emit('leave', peer)
  }
  onState(peer, u) {
    if (Number.isFinite(u.x) && Number.isFinite(u.z)) this.where.set(peer, { x: u.x, z: u.z })
    const v = this.referee.observe(peer, u)
    if (v.verdict === 'kick') return this.kick(peer, v.flags)
    if (v.ok) this.emit('state', peer, u, v)
    else if (v.flags.length && v.flags[0] !== 'stale') this.emit('suspect', peer, v)
  }
  kick(peer, flags = []) {
    if (!this.world?.members.has(peer)) return
    this.gone(peer, 'kicked')
    this.book.ban(peer, BAN_MS)
    for (const id of this.world.members) this.to(id, { k: 'report', subject: peer })
    this.to(peer, { k: 'bye' })
    for (const l of [...this.links.values()]) if (l.peer === peer) this.drop(l)
    this.emit('kicked', peer, flags)
  }
  // A member's report of another member. It counts while the reporter is still in the world and for
  // REPORT_MS; enough current members agreeing kicks the subject here too.
  onReport(reporter, subject) {
    if (subject === this.me.id) return this.emit('reported', reporter)
    if (!this.world?.members.has(subject)) return
    const by = this.reports.get(subject) ?? new Map()
    by.set(reporter, this.now())
    this.reports.set(subject, by)
    const t = this.now()
    const live = [...by].filter(([id, at]) => t - at < REPORT_MS && this.world.members.has(id)).length
    if (live >= Math.max(2, Math.ceil(this.world.members.size / 2))) this.kick(subject, ['reported'])
  }

  // ---- NAT help -------------------------------------------------------------------------------
  // A member asks us to introduce it to another member: each is told the address we see the other at.
  onIntro(link, target) {
    if (!link.peer || target === link.peer || !this.world?.members.has(target)) return
    const there = this.byPeer.get(target)
    if (!there?.session || !link.path.startsWith('udp:') || !there.path.startsWith('udp:')) return
    const a = this.book.signed(link.peer), b = this.book.signed(target)
    if (!a || !b) return
    this.message(there, { k: 'punch', rec: a, at: link.path.slice(4) })
    this.message(link, { k: 'punch', rec: b, at: there.path.slice(4) })
  }
  onRelay(link, to, p) {
    if (!this.relay || !link.peer || to === link.peer) return
    const there = this.byPeer.get(to)
    if (!there?.session || !there.path.startsWith('udp:') || p.length > 1400) return
    const pair = link.peer + to
    let allow = this.relayLimits.get(pair)
    if (!allow) { if (this.relayLimits.size >= 2000) this.relayLimits.delete(this.relayLimits.keys().next().value); this.relayLimits.set(pair, (allow = bucket(60, 120))) }
    if (allow()) this.binary(there, RELAYED, link.peer, p)
  }

  // ---- housekeeping -----------------------------------------------------------------------------
  tick() {
    if (this.closed) return
    const t = this.now()
    // A fresh signed record to every session now and then: records expire after 600 s.
    const refresh = t - (this.refreshed ?? t) >= REFRESH
    if (refresh || this.refreshed === undefined) this.refreshed = t
    if (refresh) { const rec = this.record(); for (const l of this.links.values()) if (l.session && !l.session.expired) this.message(l, { k: 'rec', rec }) }
    // A member nobody has heard from for MEMBER_IDLE has gone.
    for (const id of [...(this.world?.members ?? [])]) {
      const heard = Math.max(0, ...[...this.links.values()].filter((l) => l.peer === id).map((l) => l.seen))
      if (t - (heard || this.world.since || t) > MEMBER_IDLE) this.gone(id)
    }
    for (const [subject, by] of this.reports) { for (const [id, at] of by) if (t - at >= REPORT_MS) by.delete(id); if (!by.size) this.reports.delete(subject) }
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
    this.emit('tick')
  }
  peers() { return [...this.byPeer.values()].filter((l) => l.session).map((l) => ({ id: l.peer, path: l.path, rtt: l.rtt, member: !!this.world?.members.has(l.peer) })) }
  async close() {
    if (this.closing) return this.closing
    this.closed = true
    this.closing = (async () => {
      await this.leave()
      for (const t of this.timers) clearInterval(t)
      this.timers.length = 0
      for (const [, j] of this.joins) j.reject(new Error('mesh closed'))
      this.joins.clear()
      for (const l of [...this.links.values()]) this.drop(l)
      this.dht.destroy()
      await new Promise((r) => (this.sock ? this.sock.close(r) : r()))
      this.sock = null
    })()
    return this.closing
  }
}
