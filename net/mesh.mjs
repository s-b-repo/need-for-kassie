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
import {
  createOnionKeypair,
  createCircuitHandle,
  createCircuitRouter,
  decodeReturnCell,
  isValidOnionPublicKey,
  ONION_MAGIC,
  ONION_VERSION,
  CELL_FORWARD,
  CELL_RETURN,
  CELL_RETURN_AEAD,
  MAX_CELL_BYTES,
} from './onion.mjs'
import { createNetDb } from './netdb.mjs'
import { isValidB32 } from './i2p.mjs'
import { createTunnelHost, createTunnelClient, isValidTunnelUrl, TUNNEL_TOKEN_RE } from './tunnel.mjs'
import { createReferee } from '../public/anticheat.js'
import { usable, key } from './addr.mjs'
import { channelOf, isMpType, validateMpEvent } from './protocol.mjs'
import { isLocalLanIp, roomHashOf } from './lan.mjs'

export const PROTOCOL = 'nfk-mesh-1'
export const BOOTSTRAP = [
  { host: 'router.bittorrent.com', port: 6881 },
  { host: 'dht.transmissionbt.com', port: 6881 },
  { host: 'router.utorrent.com', port: 6881 },
]
export const BAN_MS = 30 * 60e3
const MAX_MSG = 40 * 1024, MAX_LINKS = 160, IDLE = 60e3, KEEPALIVE = 15e3, PING_MS = 5e3, REANNOUNCE = 10 * 60e3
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
const ONION_FRAG = 0x46 // 'F': small 2-3 chunk wrapper inside onion circuits so HELLO/WELCOME stay <= 1452 B UDP MTU
const ONION_CHUNK_MAX = 900, ONION_FRAG_MAX = 3, ONION_FRAG_TTL = 4000, NETDB_GOSSIP_MS = 30e3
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
  constructor({ identity, compat, port = 0, host = '0.0.0.0', bootstrap = BOOTSTRAP, doh = null, lan = false, lanOnly = false,
    onionOnly = false, i2pOnly = false, offlineOnly = false, relay = false, i2pTransport = null, netdbPath = null,
    tunnelFailover = false, tunnelOpts = null, tunnelFailoverMs = 4500,
    now = Date.now, specOf, difficulty, filter = null, maxPlayers = MAX_PLAYERS, seeds = [], known = [] } = {}) {
    super()
    if (!identity || !compat) throw new Error('mesh: identity and compat are required')
    Object.assign(this, {
      me: identity, compat, port, host, lan, lanOnly: !!lanOnly, onionOnly: !!onionOnly, i2pOnly: !!i2pOnly,
      offlineOnly: !!offlineOnly,
      relay: relay === true, relayMode: relay === 'auto' ? 'auto' : !!relay,
      tunnelFailover: tunnelFailover === 'auto' ? 'auto' : !!tunnelFailover,
      tunnelOpts: tunnelOpts && typeof tunnelOpts === 'object' ? tunnelOpts : null,
      tunnelFailoverMs: Number.isInteger(tunnelFailoverMs) && tunnelFailoverMs >= 50 ? tunnelFailoverMs : 4500,
      now, difficulty, filter, maxPlayers, seeds,
    })
    this.doh = doh ?? (lan || lanOnly || i2pOnly ? null : createDoh())
    this.book = new Book({ compat, lan, now, difficulty })
    this.netdbPath = typeof netdbPath === 'string' && netdbPath.length > 0 ? netdbPath : null
    this.netdb = createNetDb({ compat, lan: !!(lan || lanOnly), difficulty, selfId: identity.id, filePath: this.netdbPath, now })
    this.onionKeys = createOnionKeypair()
    this.onionRouter = createCircuitRouter({ privateKey: this.onionKeys.privateKey, now })
    this.onionCircuits = new Map() // cid -> { cid, path, peerId, hops, layers, firstHop, handle, createdAt }
    this.onionReturnFrom = new Map() // cid -> expected return srcPath (intermediate relay pinning)
    this.onionFrags = new Map() // 'in:<cid>' | 'out:<cid>' -> Map(id -> { n, parts, got, at })
    this.onionFragSeq = 0
    this.tunnelHost = null
    this.tunnelStatus = 'off' // 'off' | 'starting' | 'live' | 'missing-cloudflared' | 'error'
    this.tunnelHint = null
    this.tunnelClients = new Map() // clientId -> { client, url, peer, path }
    this.tunnelClientSeq = 0
    this.autoTunnelTried = false
    this.natSamples = new Map() // peerId -> { ip, port, at }
    this.natType = 'unknown' // 'unknown' | 'cone' | 'symmetric'
    this.reachable = false
    this.inboundUdpSeen = false
    this.i2p = i2pTransport ?? null
    this.i2pUnsub = null
    this.lastGossip = 0
    this.referee = createReferee({ specOf, now })
    this.links = new Map() // path -> link
    this.byIndex = new Map() // local session index -> link
    this.byPeer = new Map() // peer id -> link (the best one)
    this.lanPeers = new Map() // peerId -> { target: 'ip:port', seen } (verified by net/lan.mjs only)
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

  relayActive() {
    if (this.i2pOnly || this.lanOnly) return false
    if (this.relay) return true
    return this.relayMode === 'auto' && this.reachable && !this.onionOnly
  }
  i2pB32() {
    const b = this.i2p?.b32 ?? this.i2p?.stats?.().b32 ?? null
    return b && isValidB32(b) ? b : null
  }
  roomHash() {
    return roomHashOf(this.compat, this.room ?? null)
  }
  attachI2p(transport) {
    if (this.i2pUnsub) { try { this.i2pUnsub() } catch {} this.i2pUnsub = null }
    this.i2p = transport ?? null
    if (this.i2p && typeof this.i2p.onFrame === 'function') {
      this.i2pUnsub = this.i2p.onFrame((buf, meta) => this.receiveI2p(buf, meta))
    }
  }
  updateNatStatus() {
    if (this.i2pOnly || this.lanOnly) { this.natType = 'unknown'; this.reachable = false; return }
    const samples = [...this.natSamples.values()]
    if (samples.length < 2) {
      this.natType = 'unknown'
      this.reachable = false
      return
    }
    const byIp = new Map()
    for (const s of samples) {
      let ports = byIp.get(s.ip)
      if (!ports) byIp.set(s.ip, (ports = new Set()))
      ports.add(s.port)
    }
    let multiPort = false
    for (const ports of byIp.values()) if (ports.size >= 2) multiPort = true
    this.natType = multiPort ? 'symmetric' : 'cone'
    this.reachable = this.natType === 'cone' && this.inboundUdpSeen
    if (this.tunnelFailover === 'auto' && !this.autoTunnelTried && this.world && this.natType === 'symmetric' && this.tunnelAllowed()) {
      this.autoTunnelTried = true
      this.startTunnel().catch(() => {})
    }
  }
  tunnelAllowed() {
    return !this.closed && !this.i2pOnly && !this.lanOnly && !this.offlineOnly
  }
  tunnelInfo() {
    const live = !!(this.tunnelHost?.running && this.tunnelHost.url)
    return {
      url: live ? this.tunnelHost.url : null,
      token: live ? this.tunnelHost.token : null,
      peer: this.me.id,
      status: live ? 'live' : this.tunnelStatus,
      hint: this.tunnelHint,
    }
  }
  async startTunnel(opts = {}) {
    if (!this.tunnelAllowed()) {
      const reason = this.i2pOnly ? 'i2p-only' : this.lanOnly ? 'lan-only' : this.offlineOnly ? 'offline-only' : 'closed'
      return { ok: false, reason, hint: 'Cloudflare tunnel failover is disabled in I2P Only, LAN Wi-Fi, and --offline modes.' }
    }
    if (this.tunnelHost?.running && this.tunnelHost.url) {
      return { ok: true, url: this.tunnelHost.url, wssUrl: this.tunnelHost.wssUrl, token: this.tunnelHost.token, peer: this.me.id }
    }
    const merged = { ...(this.tunnelOpts ?? {}), ...(opts && typeof opts === 'object' ? opts : {}) }
    const allowLocalUrl = !!(merged.allowLocalUrl ?? this.lan)
    this.tunnelStatus = 'starting'
    this.tunnelHint = null
    this.emit('tunnel', this.tunnelInfo())
    const host = createTunnelHost({
      ...merged,
      allowLocalUrl,
      peerId: this.me.id,
      onFrame: (buf, connId) => this.receiveTunnel(buf, 'tunnel-in:' + connId),
      onPeerClose: (connId) => {
        const l = this.links.get('tunnel-in:' + connId)
        if (l) this.drop(l)
      },
      onExit: () => {
        if (this.tunnelHost === host) {
          this.tunnelStatus = 'error'
          this.tunnelHint = 'Cloudflare quick tunnel exited unexpectedly.'
          this.emit('tunnel', this.tunnelInfo())
        }
      },
    })
    this.tunnelHost = host
    const res = await host.start()
    if (this.closed || this.tunnelHost !== host) {
      await host.stop()
      return { ok: false, reason: 'stopped' }
    }
    if (!res?.ok) {
      this.tunnelHost = null
      this.tunnelStatus = res?.reason === 'missing-cloudflared' ? 'missing-cloudflared' : 'error'
      this.tunnelHint = res?.hint ?? res?.message ?? res?.reason ?? 'Cloudflare tunnel failed to start.'
      this.emit('tunnel', this.tunnelInfo())
      return res ?? { ok: false, reason: 'start-failed', hint: this.tunnelHint }
    }
    this.tunnelStatus = 'live'
    this.tunnelHint = null
    this.emit('tunnel', this.tunnelInfo())
    return { ok: true, url: host.url, wssUrl: host.wssUrl, token: host.token, peer: this.me.id }
  }
  async stopTunnel() {
    const h = this.tunnelHost
    this.tunnelHost = null
    for (const l of [...this.links.values()]) if (l.path.startsWith('tunnel-in:')) this.drop(l)
    if (h) await h.stop()
    this.tunnelStatus = 'off'
    this.tunnelHint = null
    this.emit('tunnel', this.tunnelInfo())
  }
  receiveTunnel(buf, srcPath) {
    if (this.closed || !this.tunnelAllowed() || !Buffer.isBuffer(buf) || buf.length === 0 || buf.length > MAX_CELL_BYTES) return
    if (buf[0] === ONION_MAGIC) return this.onOnionCell(buf, srcPath)
    if (typeOf(buf)) this.inbound(buf, srcPath)
  }
  async connectTunnel(tunnelSpec, opts = {}) {
    if (!this.tunnelAllowed()) throw new Error('tunnel disabled in current mode')
    if (!tunnelSpec || typeof tunnelSpec !== 'object') throw new Error('bad tunnel spec')
    const merged = { ...(this.tunnelOpts ?? {}), ...(opts && typeof opts === 'object' ? opts : {}) }
    const allowLocalUrl = !!(merged.allowLocalUrl ?? this.lan)
    if (!isValidTunnelUrl(tunnelSpec.url, { allowLocalUrl }) || typeof tunnelSpec.token !== 'string' || !TUNNEL_TOKEN_RE.test(tunnelSpec.token)) {
      throw new Error('invalid tunnel endpoint or token')
    }
    const clientId = 'c-' + (++this.tunnelClientSeq)
    const path = 'tunnel:' + clientId
    const client = createTunnelClient({
      url: tunnelSpec.url,
      token: tunnelSpec.token,
      allowLocalUrl,
      connectTimeoutMs: merged.connectTimeoutMs ?? 8000,
      ...(merged.WebSocketImpl ? { WebSocketImpl: merged.WebSocketImpl } : {}),
      onFrame: (buf) => this.receiveTunnel(buf, path),
      onClose: () => {
        this.tunnelClients.delete(clientId)
        const l = this.links.get(path)
        if (l) this.drop(l)
      },
    })
    const opened = await client.open()
    if (!opened?.ok || this.closed || !this.tunnelAllowed()) {
      client.close()
      throw new Error('tunnel open failed: ' + (opened?.reason ?? 'closed'))
    }
    this.tunnelClients.set(clientId, { client, url: client.url, peer: tunnelSpec.peer ?? null, path })
    try {
      const expect = typeof tunnelSpec.peer === 'string' && HEX64.test(tunnelSpec.peer) ? tunnelSpec.peer : null
      return await this.connect(path, expect, { tries: opts.tries ?? 3, gap: opts.gap ?? 450 })
    } catch (e) {
      this.tunnelClients.delete(clientId)
      client.close()
      throw e
    }
  }

  // ---- socket -----------------------------------------------------------------------------------
  listen() {
    if (this.netdbPath && !this.lanOnly && !this.i2pOnly) {
      try { this.netdb.load() } catch {}
    }
    if (this.i2p) this.attachI2p(this.i2p)
    // I2P-only mode binds ZERO clearnet UDP sockets (zero clearnet IP exposure).
    if (this.i2pOnly) {
      this.sock = null
      this.port = 0
      this.timers.push(setInterval(() => this.tick(), KEEPALIVE))
      this.timers.push(setInterval(() => this.pingMembers(), PING_MS))
      this.timers.forEach((t) => t.unref?.())
      return Promise.resolve(this)
    }
    return new Promise((resolve, reject) => {
      this.sock = dgram.createSocket({ type: 'udp4', reuseAddr: false })
      this.sock.on('error', (e) => this.emit('error', e))
      this.sock.on('message', (buf, r) => this.receive(buf, r))
      this.sock.once('error', reject)
      this.sock.bind(this.port, this.host, () => {
        this.port = this.sock.address().port
        this.timers.push(setInterval(() => this.tick(), KEEPALIVE))
        this.timers.push(setInterval(() => this.pingMembers(), PING_MS))
        this.timers.forEach((t) => t.unref?.())
        resolve(this)
      })
    })
  }
  sendRaw(buf, host, port) {
    if (this.i2pOnly) return
    if (this.filter && !this.filter('out', host, port)) return
    if (!this.sock || buf.length > 1452) return
    this.sock.send(buf, port, host, () => {})
  }
  receive(buf, r) {
    if (this.i2pOnly) return
    if (this.filter && !this.filter('in', r.address, r.port)) return
    if (buf.length > MAX_CELL_BYTES) return
    if (buf[0] === ONION_MAGIC) return this.onOnionCell(buf, `udp:${r.address}:${r.port}`)
    if (buf.length > 1500) return
    if (buf[0] === 0x64) return this.dht.handle(buf, r)
    if (typeOf(buf)) this.inbound(buf, `udp:${r.address}:${r.port}`)
  }
  receiveI2p(buf, meta) {
    if (this.closed || !Buffer.isBuffer(buf) || buf.length === 0 || buf.length > MAX_CELL_BYTES) return
    const b32 = meta?.b32
    if (!isValidB32(b32)) return
    const srcPath = 'i2p:' + b32
    if (buf[0] === ONION_MAGIC) return this.onOnionCell(buf, srcPath)
    if (typeOf(buf)) this.inbound(buf, srcPath)
  }
  sendOverlayCell(target, cell) {
    if (typeof target !== 'string' || !Buffer.isBuffer(cell) || cell.length > MAX_CELL_BYTES) return false
    if (target.startsWith('udp:')) {
      if (this.i2pOnly || !this.sock) return false
      const parts = target.split(':')
      if (parts.length !== 3) return false
      const h = parts[1], p = Number(parts[2])
      if (!usable(h, p, this.lan || this.lanOnly)) return false
      if (this.filter && !this.filter('out', h, p)) return false
      this.sock.send(cell, p, h, () => {})
      return true
    }
    if (target.startsWith('i2p:')) {
      const b32 = target.slice(4)
      if (!this.i2p || !isValidB32(b32)) return false
      this.i2p.sendFrame(b32, cell).catch(() => {})
      return true
    }
    return false
  }
  chunkOnionPayload(packet) {
    if (packet.length <= ONION_CHUNK_MAX) return [packet]
    const n = Math.ceil(packet.length / ONION_CHUNK_MAX)
    if (n > ONION_FRAG_MAX) return []
    const id = (++this.onionFragSeq) & 0xffff
    const out = []
    for (let i = 0; i < n; i++) {
      const hdr = Buffer.alloc(5)
      hdr[0] = ONION_FRAG
      hdr.writeUInt16BE(id, 1)
      hdr[3] = i
      hdr[4] = n
      out.push(Buffer.concat([hdr, packet.subarray(i * ONION_CHUNK_MAX, (i + 1) * ONION_CHUNK_MAX)]))
    }
    return out
  }
  unfragOnionPayload(key, buf) {
    if (!Buffer.isBuffer(buf) || buf.length === 0) return null
    if (buf[0] !== ONION_FRAG) return buf
    if (buf.length < 6) return null
    const id = buf.readUInt16BE(1), i = buf[3], n = buf[4], piece = buf.subarray(5)
    if (n < 2 || n > ONION_FRAG_MAX || i >= n || piece.length > ONION_CHUNK_MAX) return null
    const t = this.now()
    let map = this.onionFrags.get(key)
    if (!map) {
      if (this.onionFrags.size >= 128) this.onionFrags.delete(this.onionFrags.keys().next().value)
      this.onionFrags.set(key, (map = new Map()))
    }
    for (const [k, f] of map) if (t - f.at > ONION_FRAG_TTL) map.delete(k)
    let entry = map.get(id)
    if (!entry) {
      if (map.size >= 8) return null
      entry = { n, parts: new Array(n), got: 0, at: t }
      map.set(id, entry)
    }
    if (entry.n !== n || entry.parts[i]) return null
    entry.parts[i] = Buffer.from(piece)
    if (++entry.got < n) return null
    map.delete(id)
    const full = Buffer.concat(entry.parts)
    return full.length <= 1600 ? full : null
  }
  resolveOnionNext(next) {
    if (typeof next !== 'string') return null
    if (next.startsWith('peer:')) {
      const peerId = next.slice(5)
      if (!HEX64.test(peerId) || peerId === this.me.id || this.book.isBanned(peerId)) return null
      const l = this.byPeer.get(peerId)
      if (l?.session && !l.session.expired && (l.path.startsWith('udp:') || l.path.startsWith('i2p:'))) return l.path
      const rec = this.book.get(peerId) ?? this.netdb.get(peerId)
      if (rec) {
        if (!this.i2pOnly && Array.isArray(rec.addrs)) {
          for (const a of rec.addrs) {
            const [h, p] = a.split(':')
            if (usable(h, +p, this.lan)) return 'udp:' + a
          }
        }
        if (this.i2p && rec.i2p && isValidB32(rec.i2p)) return 'i2p:' + rec.i2p
      }
      return null
    }
    if (next.startsWith('udp:')) {
      if (this.i2pOnly) return null
      const parts = next.split(':')
      if (parts.length !== 3 || !usable(parts[1], Number(parts[2]), this.lan)) return null
      return next
    }
    if (next.startsWith('i2p:')) {
      const b32 = next.slice(4)
      if (!this.i2p || !isValidB32(b32)) return null
      return next
    }
    return null
  }
  onOnionCell(buf, srcPath) {
    if (this.closed || !Buffer.isBuffer(buf) || buf.length < 4 || buf.length > MAX_CELL_BYTES) return
    if (buf[0] !== ONION_MAGIC || buf[1] !== ONION_VERSION) return
    const flag = buf[2]
    if (flag === CELL_FORWARD) {
      const res = this.onionRouter.handleForward(buf, srcPath)
      if (!res.ok) return
      if (res.final) {
        const pkt = this.unfragOnionPayload('in:' + res.cid, res.payload)
        if (pkt && typeOf(pkt)) this.inbound(pkt, 'onion-in:' + res.cid)
        return
      }
      if (!this.relayActive()) {
        this.onionRouter.dropCircuit(res.cid)
        return
      }
      const targetPath = this.resolveOnionNext(res.next)
      if (!targetPath || targetPath === srcPath) return
      if (this.onionReturnFrom.size >= 256 && !this.onionReturnFrom.has(res.cid)) {
        this.onionReturnFrom.delete(this.onionReturnFrom.keys().next().value)
      }
      this.onionReturnFrom.set(res.cid, targetPath)
      this.sendOverlayCell(targetPath, res.payload)
      return
    }
    if (flag === CELL_RETURN || flag === CELL_RETURN_AEAD) {
      const peek = decodeReturnCell(buf, { maxCellBytes: MAX_CELL_BYTES })
      if (!peek.ok) return
      const circ = this.onionCircuits.get(peek.cid)
      if (circ) {
        if (circ.firstHop !== srcPath) return
        const opened = circ.handle.peelReturn(buf)
        if (!opened.ok) return
        const pkt = this.unfragOnionPayload('out:' + peek.cid, opened.payload)
        if (pkt && typeOf(pkt)) this.inbound(pkt, circ.path)
        return
      }
      if (!this.relayActive()) return
      const c = this.onionRouter.getCircuit(peek.cid)
      const expectedFrom = this.onionReturnFrom.get(peek.cid)
      if (!c || !expectedFrom || srcPath !== expectedFrom) return
      const ret = this.onionRouter.handleReturn(buf, c.next)
      if (!ret.ok || !ret.next) return
      this.sendOverlayCell(ret.next, ret.cell)
    }
  }
  // A path is a UDP address, I2P .b32.i2p destination, Onion circuit ('onion:<cid>' / 'onion-in:<cid>'),
  // or legacy relay route ('relay:<relay id>:<peer id>').
  transmit(path, packet) {
    if (path.startsWith('udp:')) {
      if (this.i2pOnly) return
      const [, h, p] = path.split(':')
      return this.sendRaw(packet, h, +p)
    }
    if (path.startsWith('i2p:')) {
      const b32 = path.slice(4)
      if (this.i2p && isValidB32(b32)) this.i2p.sendFrame(b32, packet).catch(() => {})
      return
    }
    if (path.startsWith('onion:')) {
      const cid = path.slice(6), circ = this.onionCircuits.get(cid)
      if (!circ) return
      for (const chunk of this.chunkOnionPayload(packet)) {
        try { this.sendOverlayCell(circ.firstHop, circ.handle.wrapForward(chunk)) } catch {}
      }
      return
    }
    if (path.startsWith('onion-in:')) {
      const cid = path.slice(9)
      for (const chunk of this.chunkOnionPayload(packet)) {
        const ret = this.onionRouter.buildReturn(cid, chunk, { layered: true })
        if (ret.ok && ret.next) this.sendOverlayCell(ret.next, ret.cell)
      }
      return
    }
    if (path.startsWith('tunnel-in:')) {
      const connId = path.slice(10)
      if (this.tunnelHost?.running) this.tunnelHost.send(connId, packet)
      return
    }
    if (path.startsWith('tunnel:')) {
      const cid = path.slice(7), entry = this.tunnelClients.get(cid)
      if (entry?.client?.connected) entry.client.send(packet)
      return
    }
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
    if (m && typeof m === 'object' && !Array.isArray(m) && typeof m.k === 'string') this.handle(link, m)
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
  pathRank(path) {
    if (this.i2pOnly) return path.startsWith('i2p:') ? 4 : 0
    if (this.onionOnly) return (path.startsWith('onion:') || path.startsWith('onion-in:')) ? 4 : path.startsWith('udp:') ? 2 : 1
    if (path.startsWith('udp:')) return 4
    if (path.startsWith('onion:') || path.startsWith('onion-in:')) return 3
    if (path.startsWith('relay:') || path.startsWith('i2p:')) return 2
    if (path.startsWith('tunnel:') || path.startsWith('tunnel-in:')) return 1
    return 1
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
    if (!link.dialled && link.path.startsWith('udp:')) {
      this.inboundUdpSeen = true
      this.updateNatStatus()
    }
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
    if (!best || !best.session || best.session.expired || this.pathRank(link.path) > this.pathRank(best.path)) this.byPeer.set(session.peer, link)
    const you = link.path.startsWith('udp:') ? link.path.slice(4) : undefined
    this.message(link, { k: 'rec', rec: this.record(), you })
    if (this.netdb.size > 0) {
      const batch = this.netdb.gossipBatch({ roomHash: this.roomHash(), limit: 6, exclude: session.peer, strictRoom: !!this.room })
      if (batch.length) this.message(link, { k: 'netdb', recs: batch })
    }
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
    if (link.path.startsWith('onion:')) {
      const cid = link.path.slice(6)
      this.onionCircuits.delete(cid)
      this.onionFrags.delete('out:' + cid)
    } else if (link.path.startsWith('onion-in:')) {
      const cid = link.path.slice(9)
      this.onionRouter.dropCircuit(cid)
      this.onionFrags.delete('in:' + cid)
    } else if (link.path.startsWith('tunnel:')) {
      const cid = link.path.slice(7)
      const entry = this.tunnelClients.get(cid)
      if (entry) {
        this.tunnelClients.delete(cid)
        entry.client.close()
      }
    }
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
    if (this.i2pOnly) return []
    const best = [...this.observed].sort((a, b) => b[1].size - a[1].size).map(([a]) => a)
    if (this.lan && this.port) best.push(`127.0.0.1:${this.port}`)
    return [...new Set(best)].filter((a) => { const [h, p] = a.split(':'); return usable(h, +p, this.lan) }).slice(0, 2)
  }
  record({ lanCompact = false } = {}) {
    const opts = {
      addrs: this.myAddrs(),
      world: this.world?.id ?? null,
      relay: this.relayActive(),
      compat: this.compat,
      players: this.world ? this.world.members.size + 1 : 0,
      seq: ++this.seq + this.now() * 1000,
      now: this.now,
      onion: this.onionKeys.pubHex,
    }
    const b32 = !lanCompact ? this.i2pB32() : null
    if (b32) opts.i2p = b32
    return makeRecord(this.me, opts)
  }
  addSignedRecord(signed, { roomHash } = {}) {
    if (!signed) return null
    const rec = this.book.add(signed)
    if (!this.book.isBanned(signed?.r?.id)) {
      this.netdb.ingest(signed, { roomHash: roomHash ?? (this.room ? this.roomHash() : null) })
    }
    return rec
  }
  broadcastRecord() {
    if (this.closed) return
    const rec = this.record()
    for (const l of this.links.values()) {
      if (l.session && !l.session.expired) this.message(l, { k: 'rec', rec })
    }
  }
  gossipNetDb() {
    if (this.closed || this.netdb.size === 0) return
    const live = [...this.byPeer.values()].filter((l) => l.session && !l.session.expired)
    if (!live.length) return
    const sample = live.sort(() => Math.random() - 0.5).slice(0, 3)
    const rh = this.room ? this.roomHash() : null
    for (const l of sample) {
      const recs = this.netdb.gossipBatch({ roomHash: rh, limit: 8, exclude: l.peer, strictRoom: !!this.room })
      if (recs.length) this.message(l, { k: 'netdb', recs })
    }
  }
  collectOnionRelays(excludeIds = new Set(), preferred = []) {
    const byId = new Map()
    const addCandidate = (cand) => {
      if (!cand) return
      const id = cand.id
      if (!HEX64.test(id) || id === this.me.id || excludeIds.has(id) || this.book.isBanned(id)) return
      const onion = cand.onion
      if (!isValidOnionPublicKey(onion)) return
      const liveLink = this.byPeer.get(id)
      const livePath = liveLink?.session && !liveLink.session.expired && (liveLink.path.startsWith('udp:') || liveLink.path.startsWith('i2p:')) ? liveLink.path : null
      const addrs = Array.isArray(cand.addrs) ? cand.addrs : (typeof cand.addr === 'string' ? [cand.addr] : [])
      let firstHop = livePath
      if (!firstHop && !this.i2pOnly) {
        for (const a of addrs) {
          const [h, p] = String(a).split(':')
          if (usable(h, +p, this.lan)) { firstHop = 'udp:' + a; break }
        }
      }
      if (!firstHop && this.i2p && cand.i2p && isValidB32(cand.i2p)) firstHop = 'i2p:' + cand.i2p
      if (!firstHop) return
      if (!byId.has(id)) byId.set(id, { id, onion, addrs, i2p: cand.i2p ?? null, firstHop, connected: !!livePath })
    }
    for (const p of preferred) {
      if (typeof p === 'string') {
        const rec = this.book.get(p) ?? this.netdb.get(p)
        if (rec?.relay) addCandidate(rec)
      } else if (p && typeof p === 'object') {
        addCandidate(p)
      }
    }
    for (const l of this.byPeer.values()) {
      if (!l.session || l.session.expired) continue
      const rec = this.book.get(l.peer) ?? this.netdb.get(l.peer)
      if (rec?.relay) addCandidate(rec)
    }
    for (const rec of this.netdb.relays({ limit: 8 })) addCandidate(rec)
    for (const { rec } of this.book.pick(8, (r) => r.relay)) addCandidate(rec)
    return [...byId.values()].sort((a, b) => Number(b.connected) - Number(a.connected))
  }
  async connectOnion(targetRec, preferredRelays = [], { tries = 3, gap = 650 } = {}) {
    if (this.closed) throw new Error('mesh closed')
    if (!targetRec || !HEX64.test(targetRec.id) || targetRec.id === this.me.id) throw new Error('bad onion target')
    if (!isValidOnionPublicKey(targetRec.onion)) throw new Error('target has no onion key')
    const existing = this.byPeer.get(targetRec.id)
    if (existing?.session && !existing.session.expired && (existing.path.startsWith('onion:') || existing.path.startsWith('onion-in:'))) {
      return existing
    }
    const relays = this.collectOnionRelays(new Set([targetRec.id]), preferredRelays)
    if (!relays.length) throw new Error('no onion relays available')
    // Build candidate chains: prefer a 2-relay (3-layer) circuit when >= 2 relays can chain, then 1-relay (2-layer) circuits.
    const chains = []
    if (relays.length >= 2) {
      for (let i = 0; i < Math.min(relays.length, 3); i++) {
        for (let j = 0; j < Math.min(relays.length, 3); j++) {
          if (i === j) continue
          const r1 = relays[i], r2 = relays[j]
          const r2Next = !this.i2pOnly && r2.addrs?.[0] ? 'udp:' + r2.addrs[0] : (this.i2p && r2.i2p ? 'i2p:' + r2.i2p : 'peer:' + r2.id)
          chains.push([
            { ...r1, next: r2Next },
            { ...r2, next: 'peer:' + targetRec.id },
          ])
          if (chains.length >= 2) break
        }
        if (chains.length >= 2) break
      }
    }
    for (const r of relays.slice(0, 4)) chains.push([{ ...r, next: 'peer:' + targetRec.id }])

    for (const chain of chains) {
      if (this.closed) throw new Error('mesh closed')
      const cid = randomBytes(6).toString('hex')
      const path = 'onion:' + cid
      const hops = [
        ...chain.map((r) => ({ peerId: r.id, pubHex: r.onion, next: r.next })),
        { peerId: targetRec.id, pubHex: targetRec.onion, next: null },
      ]
      const handle = createCircuitHandle(hops, cid)
      this.onionCircuits.set(cid, {
        cid,
        path,
        peerId: targetRec.id,
        hops: chain.length,
        layers: hops.length,
        firstHop: chain[0].firstHop,
        handle,
        createdAt: this.now(),
      })
      try {
        return await this.connect(path, targetRec.id, { tries, gap })
      } catch {
        this.onionCircuits.delete(cid)
      }
    }
    throw new Error('onion unreachable ' + targetRec.id.slice(0, 8))
  }
  onionHops() {
    let maxHops = 0
    for (const l of this.byPeer.values()) {
      if (!l.session || l.session.expired) continue
      if (l.path.startsWith('onion:')) {
        const c = this.onionCircuits.get(l.path.slice(6))
        if (c) maxHops = Math.max(maxHops, c.layers)
      } else if (l.path.startsWith('onion-in:')) {
        maxHops = Math.max(maxHops, 2)
      }
    }
    return maxHops
  }

  addLanPeer(entry) {
    if (!entry || !HEX64.test(entry.id) || entry.id === this.me.id || typeof entry.target !== 'string') return false
    const m = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/.exec(entry.target)
    if (!m || !isLocalLanIp(m[1], { allowLoopback: this.lan || this.lanOnly })) return false
    const port = Number(m[2])
    if (port < 1 || port > 65535) return false
    if (this.lanPeers.size >= 64 && !this.lanPeers.has(entry.id)) this.lanPeers.delete(this.lanPeers.keys().next().value)
    this.lanPeers.set(entry.id, { target: entry.target, seen: this.now() })
    if (entry.signed) this.addSignedRecord(entry.signed)
    return true
  }
  sendMemberPing(link, t = this.now()) {
    if (!link?.session || link.session.expired) return false
    for (const [pn, at] of link.pings) if (t - at > 10e3) link.pings.delete(pn)
    if (link.pings.size >= 8) return false
    const n = Math.floor(Math.random() * 2 ** 31)
    link.pings.set(n, t)
    return this.message(link, { k: 'ping', n })
  }
  pingMembers() {
    if (this.closed || !this.world) return
    const t = this.now()
    for (const id of this.world.members) {
      const l = this.byPeer.get(id)
      if (l?.session && !l.session.expired) this.sendMemberPing(l, t)
    }
  }

  // ---- messages ---------------------------------------------------------------------------------
  handle(link, m) {
    const peer = link.peer, k = m.k
    if (this.book.isBanned(peer)) return
    // What a peer may send us: states at 30 a second (the bridge sends at most 20), other messages bounded.
    const allow = k === 'state' ? (link.statesIn ??= bucket(30, 30)) : (link.msgsIn ??= bucket(20, 50))
    if (!allow()) return
    if (k === 'world-event') { // a 3D or structured mp-* event to the world: authenticate sender, validate shape/size, per-channel rate-limit
      if (!this.world || !this.world.members.has(peer)) return
      if (typeof m.map !== 'string' || !m.event || typeof m.event !== 'object' || Array.isArray(m.event)) return
      if (typeof m.event.type !== 'string' || !m.event.type || m.event.type.length > 64) return
      if (m.event.map !== m.map || !safeEventObject(m.event)) return
      const ch = channelOf(m.event.type)
      const buckets = (link.eventBuckets ??= {})
      const lim = (buckets[ch] ??=
        ch === 'gameplay' ? bucket(8, 20)
        : ch === 'social' ? bucket(2, 6)
        : ch === 'control' ? bucket(6, 12)
        : bucket(4, 10))
      if (!lim()) return
      let outEvent
      if (isMpType(m.event.type)) {
        const check = validateMpEvent(m.event, m.map)
        if (!check.ok) return
        outEvent = check.event
      } else {
        let json
        try { json = JSON.stringify(m.event) } catch { return }
        if (Buffer.byteLength(json) > 1024) return
        outEvent = JSON.parse(json)
      }
      // Pin `from` to the authenticated session peer id — never trust the sender-supplied field.
      this.emit('world-event', { map: m.map, event: outEvent, from: peer })
      return
    }
    if (k === 'rec') {
      if (m.rec?.r?.id !== peer) return // a player speaks only for itself here
      this.addSignedRecord(m.rec)
      // Where they see us: counted only from peers we dialled or world members, not strangers who dialled us.
      if (!this.i2pOnly && typeof m.you === 'string' && (link.dialled || this.world?.members.has(peer)) && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(m.you)) {
        const [h, p] = m.you.split(':')
        // One vote per peer: a new address from the same peer moves its vote, so no peer can fill the slots.
        const before = this.voted.get(peer)
        if (before && before !== m.you) { const v = this.observed.get(before); v?.delete(peer); if (v && !v.size) this.observed.delete(before) }
        const voters = this.observed.get(m.you) ?? (this.observed.size < 16 ? new Set() : null)
        if (usable(h, +p, this.lan) && voters && voters.size < 64) {
          this.observed.set(m.you, voters.add(peer))
          if (this.voted.size < 4096 || this.voted.has(peer)) this.voted.set(peer, m.you)
          if (this.natSamples.size >= 64 && !this.natSamples.has(peer)) this.natSamples.delete(this.natSamples.keys().next().value)
          this.natSamples.set(peer, { ip: h, port: +p, at: this.now() })
          this.updateNatStatus()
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
    if (k === 'pex' && Array.isArray(m.recs)) { let n = 0; for (const r of m.recs.slice(0, 24)) if (this.addSignedRecord(r)) n++; return this.emit('pex', peer, n) }
    if (k === 'netdbq') {
      const recs = this.netdb.gossipBatch({ roomHash: this.room ? this.roomHash() : null, limit: 8, exclude: peer, strictRoom: !!this.room })
      return this.message(link, { k: 'netdb', recs: recs.concat(this.record()) })
    }
    if (k === 'netdb' && Array.isArray(m.recs) && (link.netdbIn ??= bucket(2, 6))()) {
      let n = 0
      for (const r of m.recs.slice(0, 12)) if (this.addSignedRecord(r)) n++
      return this.emit('netdb', peer, n)
    }
    if (k === 'join' && typeof m.world === 'string') return this.onJoin(link, m.world, m.rec)
    if (k === 'welcome' || k === 'full') { // only from the member we asked
      const j = this.joins.get(m.world)
      if (j && j.via === peer) { this.joins.delete(m.world); k === 'welcome' ? j.resolve(m) : j.reject(new Error('world full')) }
      return
    }
    if (k === 'member' && this.world && m.world === this.world.id && this.world.members.has(peer)) {
      // A member vouches for a newcomer: admit it once its own session with us is up.
      const rec = this.addSignedRecord(m.rec) ?? this.book.get(m.rec?.r?.id)
      if (!rec || rec.id === this.me.id || this.book.isBanned(rec.id) || this.world.members.size + 1 >= this.maxPlayers) return
      if (this.byPeer.get(rec.id)?.session) { if (!this.world.members.has(rec.id)) { this.world.members.add(rec.id); this.emit('join', rec.id) } } else this.expected.add(rec.id)
      return
    }
    if (k === 'state' && this.world?.members.has(peer) && m.u && typeof m.u === 'object' && !Array.isArray(m.u) && safeEventObject(m.u)) return this.onState(peer, m.u)
    if (k === 'bye' && this.world?.members.has(peer)) return this.gone(peer)
    if (k === 'report' && this.world?.members.has(peer) && HEX64.test(m.subject)) return this.onReport(peer, m.subject)
    if (k === 'intro' && HEX64.test(m.to) && this.world?.members.has(peer)) return this.onIntro(link, m.to)
    // A punch: a member tells us where it sees a player we are about to meet. We dial only that address
    // (never addresses a record claims), only for a player we are reaching, expect or play with and have
    // no session with, and at a paced rate: a punch cannot turn us into a reflector.
    if (k === 'punch' && !this.i2pOnly && !this.onionOnly && m.rec && this.world?.members.has(peer) && typeof m.at === 'string' && (link.punches ??= bucket(1, 3))()) {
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
      if (this.addSignedRecord(m.rec) || this.book.get(id)) this.connect('udp:' + m.at, id, { tries: 3, gap: 300 }).catch(() => {})
      return
    }
  }

  // ---- worlds -----------------------------------------------------------------------------------
  async start() {
    if (this.closed) throw new Error('mesh closed')
    if (this.started) return this.started
    if (this.lanOnly || this.i2pOnly) {
      this.started = (async () => {
        if (this.i2p && this.i2p.stats?.().status !== 'ready') await this.i2p.start()
      })()
      return this.started
    }
    this.started = (async () => {
      await this.dht.bootstrap()
      if (this.closed) return
      for (const name of this.seeds) { // optional: signed records published as DNS TXT, read over DoH
        if (this.closed) return
        try { for (const t of await this.doh.txt(name)) this.addSignedRecord(JSON.parse(Buffer.from(t, 'base64').toString())) } catch {}
      }
    })()
    return this.started
  }
  async announce() {
    if (this.closed || this.lanOnly) return
    if (this.i2pOnly) {
      if (this.i2p?.stats?.().status === 'ready') {
        const rec = this.record()
        for (const p of this.i2p.peers?.() ?? []) {
          if (p.destination) try { this.i2p.publishRecord(rec, p.destination) } catch {}
        }
      }
      if (!this.closed) this.announced = this.now()
      return
    }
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
  async joinRandom({ candidates = 12, room = null, extraTargets = [], extraRelays = [], extraI2p = [],
    lanOnly = this.lanOnly, onionOnly = this.onionOnly, i2pOnly = this.i2pOnly,
    tunnelFailover = null, tunnelFailoverMs = this.tunnelFailoverMs } = {}) {
    if (this.closed) throw new Error('mesh closed')
    this.room = typeof room === 'string' && ROOM_RE.test(room.toUpperCase()) ? room.toUpperCase() : null
    await this.start()
    if (this.closed) throw new Error('mesh closed')

    const wantI2p = !!(i2pOnly || this.i2pOnly)
    const wantOnion = !wantI2p && !!(onionOnly || this.onionOnly)
    const wantLan = !wantI2p && !!(lanOnly || this.lanOnly)
    const canFailover = !!(tunnelFailover && !wantI2p && !wantLan && this.tunnelAllowed() && tunnelFailover.url && tunnelFailover.token)
    const failoverBudget = Number.isInteger(tunnelFailoverMs) && tunnelFailoverMs >= 50 ? tunnelFailoverMs : this.tunnelFailoverMs
    const dialOpts = canFailover ? { tries: 2, gap: Math.max(80, Math.min(400, Math.floor(failoverBudget / 3))) } : {}

    let links = []
    if (wantI2p) {
      // Full I2P-only join: zero clearnet UDP, zero DoH/DHT, dial .b32.i2p peers exclusively over SAM v3.
      const ownB32 = this.i2pB32()
      const b32Set = new Set()
      const addB32 = (v) => {
        if (typeof v !== 'string') return
        const low = v.trim().toLowerCase()
        if (isValidB32(low) && low !== ownB32) b32Set.add(low)
      }
      if (Array.isArray(extraI2p)) for (const b of extraI2p) addB32(b)
      if (this.i2p) {
        for (const p of this.i2p.peers?.() ?? []) addB32(p.b32)
        for (const d of this.i2p.discover?.() ?? []) {
          if (d?.signed) this.addSignedRecord(d.signed)
          addB32(d?.i2p)
        }
      }
      for (const p of this.netdb.i2pPeers({ limit: candidates })) addB32(p.i2p)
      const i2pTargets = [...b32Set].slice(0, candidates)
      links = (await Promise.allSettled(i2pTargets.map((b) => this.connect('i2p:' + b)))).filter((r) => r.status === 'fulfilled').map((r) => r.value)
      if (this.closed) throw new Error('mesh closed')
      await wait(150)
      if (this.closed) throw new Error('mesh closed')
      await Promise.allSettled(links.map(async (l) => { this.message(l, { k: 'pexq' }); this.message(l, { k: 'netdbq' }); await this.ping(l) }))
    } else if (wantOnion) {
      // Onion-only join: connect ONLY to guard relays directly over UDP, learn world peers via PEX/NetDB,
      // then open multi-hop encrypted Onion Circuits to every world peer (zero direct UDP to world peers!).
      const me = new Set(this.myAddrs().concat(this.port ? `127.0.0.1:${this.port}` : []))
      const relayAddrs = []
      const relayHints = []
      const addRelayHint = (r) => {
        if (!r) return
        if (typeof r === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(r)) {
          if (!me.has(r)) relayAddrs.push(r)
        } else if (typeof r === 'object') {
          const addr = r.addr ?? r.addrs?.[0]
          if (typeof addr === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(addr) && !me.has(addr)) relayAddrs.push(addr)
          if (r.id && isValidOnionPublicKey(r.onion)) relayHints.push(r)
        }
      }
      if (Array.isArray(extraRelays)) for (const r of extraRelays) addRelayHint(r)
      for (const r of this.netdb.relays({ limit: 8 })) addRelayHint(r)
      for (const { rec } of this.book.pick(8, (r) => r.relay)) addRelayHint(rec)
      if (!relayAddrs.length && !wantLan) {
        const keyHash = this.room ? infohash(this.compat, 'room', this.room) : infohash(this.compat, 'lobby')
        const res = await this.dht.lookup(keyHash)
        for (const p of res.peers) addRelayHint(key(p.host, p.port))
      }
      if (!relayAddrs.length && Array.isArray(extraTargets)) {
        for (const a of extraTargets) addRelayHint(a)
      }
      if (this.closed) throw new Error('mesh closed')
      const guardTargets = [...new Set(relayAddrs)].slice(0, candidates)
      const guardLinks = (await Promise.allSettled(guardTargets.map((a) => this.connect('udp:' + a, null, dialOpts)))).filter((r) => r.status === 'fulfilled').map((r) => r.value)
      if (this.closed) throw new Error('mesh closed')
      await wait(150)
      if (this.closed) throw new Error('mesh closed')
      await Promise.allSettled(guardLinks.map(async (l) => { this.message(l, { k: 'pexq' }); this.message(l, { k: 'netdbq' }) }))
      await wait(180)
      if (this.closed) throw new Error('mesh closed')
      const guardIds = new Set(guardLinks.map((l) => l.peer).filter(Boolean))
      // Open multi-hop Onion Circuits to open-world peers discovered via guard relays' NetDB/PEX.
      const worldPeers = this.book.pick(50, (r) => r.id !== this.me.id && r.world && r.players < this.maxPlayers && isValidOnionPublicKey(r.onion) && !this.book.isBanned(r.id))
      const onionLinks = (await Promise.allSettled(
        worldPeers.slice(0, candidates).map(({ rec }) => this.connectOnion(rec, [...guardIds, ...relayHints]))
      )).filter((r) => r.status === 'fulfilled').map((r) => r.value)
      if (this.closed) throw new Error('mesh closed')
      await wait(120)
      if (this.closed) throw new Error('mesh closed')
      await Promise.allSettled(onionLinks.map((l) => this.ping(l)))
      // Drop direct UDP links to non-relays so only guard relays & onion circuits remain.
      for (const l of guardLinks) {
        const rec = l.peer && this.book.get(l.peer)
        if (rec && !rec.relay && l.path.startsWith('udp:')) this.drop(l)
      }
      links = onionLinks
    } else {
      let dhtPeers = []
      if (!wantLan) {
        const keyHash = this.room ? infohash(this.compat, 'room', this.room) : infohash(this.compat, 'lobby')
        const res = await this.dht.lookup(keyHash)
        dhtPeers = res.peers
      }
      if (this.closed) throw new Error('mesh closed')
      const me = new Set(this.myAddrs().concat(this.port ? `127.0.0.1:${this.port}` : []))
      const dhtTargets = dhtPeers.map((p) => key(p.host, p.port))
      const extra = Array.isArray(extraTargets)
        ? extraTargets.filter((a) => typeof a === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(a))
        : []
      const relayAddrs = Array.isArray(extraRelays)
        ? extraRelays.map((r) => (typeof r === 'string' ? r : r?.addr ?? r?.addrs?.[0])).filter((a) => typeof a === 'string' && /^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(a))
        : []
      // Prioritize local LAN / explicit invite targets ahead of WAN DHT targets so same-Wi-Fi players meet instantly.
      const targets = [...new Set([...extra, ...relayAddrs, ...dhtTargets])].filter((a) => !me.has(a)).slice(0, candidates)
      const dialJobs = targets.map((a) => this.connect('udp:' + a, null, dialOpts))
      // Hybrid mode: also dial any explicit .b32.i2p peers when local I2P SAM transport is ready.
      if (this.i2p?.stats?.().status === 'ready' && Array.isArray(extraI2p)) {
        const ownB32 = this.i2pB32()
        for (const b of extraI2p.slice(0, 4)) {
          const low = typeof b === 'string' ? b.trim().toLowerCase() : ''
          if (isValidB32(low) && low !== ownB32) dialJobs.push(this.connect('i2p:' + low, null, dialOpts))
        }
      }
      const primaryPhase = Promise.allSettled(dialJobs)
      const settled = canFailover
        ? await Promise.race([primaryPhase, wait(failoverBudget).then(() => [])])
        : await primaryPhase
      links = settled.filter((r) => r.status === 'fulfilled').map((r) => r.value)
      if (this.closed) throw new Error('mesh closed')
      if (links.length) {
        await wait(150) // their records arrive just after the handshake
        if (this.closed) throw new Error('mesh closed')
        await Promise.allSettled(links.map(async (l) => { this.message(l, { k: 'pexq' }); this.message(l, { k: 'netdbq' }); await this.ping(l) }))
      }
    }

    if (this.closed) throw new Error('mesh closed')
    const pickChoice = (peerLinks) => {
      const found = new Set(peerLinks.map((l) => l.peer).filter(Boolean))
      const worlds = new Map()
      for (const { rec } of this.book.pick(500, (r) => found.has(r.id) && r.world && r.players < this.maxPlayers && !this.book.isBanned(r.id))) {
        const rtt = this.byPeer.get(rec.id)?.rtt ?? this.book.recs.get(rec.id)?.rtt
        const w = worlds.get(rec.world) ?? { id: rec.world, rtt: Infinity, via: null, players: 0 }
        if (rtt != null && rtt < w.rtt && this.byPeer.get(rec.id)?.session) Object.assign(w, { rtt, via: rec.id })
        w.players = Math.max(w.players, rec.players)
        worlds.set(rec.world, w)
      }
      const open = [...worlds.values()].filter((w) => w.via).sort((a, b) => a.rtt - b.rtt)
      const good = open.filter((w) => w.rtt <= Math.max(GOOD_RTT, (open[0]?.rtt ?? 0) * 1.5))
      return good[Math.floor(Math.random() * good.length)] ?? null
    }

    const choice = pickChoice(links)
    if (choice) {
      try { return await this.join(choice.id, choice.via) } catch (e) { if (this.closed) throw e; this.emit('warning', e) }
    }

    // Automatic Universal Invite Ticket failover: if LAN -> Direct UDP -> Onion -> I2P yielded no joinable
    // world and the ticket carries a validated Cloudflare Quick Tunnel, fail over to WSS port 443!
    if (canFailover && !this.closed) {
      try {
        const tLink = await this.connectTunnel(tunnelFailover)
        if (!this.closed && tLink?.session) {
          await wait(140)
          if (!this.closed) {
            this.message(tLink, { k: 'pexq' })
            this.message(tLink, { k: 'netdbq' })
            await this.ping(tLink, 2)
          }
          if (!this.closed) {
            const tChoice = pickChoice([tLink])
            if (tChoice) return await this.join(tChoice.id, tChoice.via)
          }
        }
      } catch (e) {
        if (this.closed) throw e
        this.emit('warning', e)
      }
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
    if (this.tunnelFailover === true && this.tunnelAllowed() && !this.tunnelHost?.running) {
      await this.startTunnel().catch(() => {})
      if (this.closed) throw new Error('mesh closed')
    }
    this.broadcastRecord()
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
      this.to(via, { k: 'join', world: worldId, rec: this.record() })
      w = await answer
    } finally {
      if (this.joins.get(worldId) === entry) this.joins.delete(worldId)
    }
    if (this.closed) throw new Error('mesh closed')
    this.world = { id: worldId, members: new Set([via]), since: this.now(), start: { ...WORLD_START } }
    const others = (Array.isArray(w.members) ? w.members.slice(0, this.maxPlayers) : []).map((s) => this.addSignedRecord(s) ?? this.book.get(s?.r?.id)).filter((r) => r && r.id !== this.me.id && r.id !== via)
    await Promise.allSettled(others.map((r) => this.reach(r, via)))
    if (this.closed || !this.world) { this.world = null; throw new Error('mesh closed') }
    for (const r of others) if (this.byPeer.get(r.id)?.session) this.world.members.add(r.id)
    this.broadcastRecord()
    this.announce().catch(() => {})
    this.emit('world', worldId, [...this.world.members])
    return { world: worldId, members: [...this.world.members], created: false }
  }
  // Reach a world member: respects i2pOnly / onionOnly, otherwise LAN -> direct UDP -> hole punch ->
  // legacy member relay -> multi-hop Onion Circuit -> I2P fallback.
  async reach(rec, via) {
    this.reaching.add(rec.id)
    try { return await this.reachOnce(rec, via) } finally { this.reaching.delete(rec.id) }
  }
  async reachOnce(rec, via) {
    if (this.closed) throw new Error('mesh closed')
    if (this.i2pOnly) {
      if (this.i2p && rec.i2p && isValidB32(rec.i2p)) {
        return await this.connect('i2p:' + rec.i2p, rec.id, { tries: 3, gap: 700 })
      }
      throw new Error('i2p unreachable ' + rec.id.slice(0, 8))
    }
    if (this.onionOnly) {
      return await this.connectOnion(rec, [via])
    }
    const lanHit = this.lanPeers.get(rec.id)
    if (lanHit && this.now() - lanHit.seen < 30e3) {
      try { return await this.connect('udp:' + lanHit.target, rec.id, { tries: 2, gap: 300 }) } catch {}
    }
    for (const a of rec.addrs) { if (this.closed) throw new Error('mesh closed'); try { return await this.connect('udp:' + a, rec.id, { tries: 2, gap: 500 }) } catch {} }
    if (this.closed) throw new Error('mesh closed')
    const punchSteps = this.natType === 'symmetric' ? 4 : 12
    this.to(via, { k: 'intro', to: rec.id })
    for (let i = 0; i < punchSteps && !this.closed && !this.byPeer.get(rec.id)?.session; i++) await wait(150)
    if (this.closed) throw new Error('mesh closed')
    if (this.byPeer.get(rec.id)?.session) return this.byPeer.get(rec.id)
    // Preserve direct world-member relay when `via` itself is a relay; then try multi-hop Onion Relay
    // across volunteer NetDB relays (works through CGNAT even when no world member is a relay!).
    if (via && this.byPeer.get(via)?.session && this.book.get(via)?.relay) {
      try { return await this.connect(`relay:${via}:${rec.id}`, rec.id, { tries: 3, gap: 600 }) } catch {}
    }
    if (this.closed) throw new Error('mesh closed')
    if (isValidOnionPublicKey(rec.onion)) {
      try { return await this.connectOnion(rec, [via]) } catch {}
    }
    const relays = this.book.pick(8, (r) => r.relay && r.id !== via).map((e) => e.rec.id).filter((id) => this.byPeer.get(id)?.session)
    for (const r of relays) { if (this.closed) throw new Error('mesh closed'); try { return await this.connect(`relay:${r}:${rec.id}`, rec.id, { tries: 3, gap: 600 }) } catch {} }
    if (this.i2p?.stats?.().status === 'ready' && rec.i2p && isValidB32(rec.i2p)) {
      try { return await this.connect('i2p:' + rec.i2p, rec.id, { tries: 3, gap: 700 }) } catch {}
    }
    throw new Error('unreachable ' + rec.id.slice(0, 8))
  }
  onJoin(link, worldId, newcomerRec = null) {
    if (!this.world || this.world.id !== worldId || this.world.members.size + 1 >= this.maxPlayers) return this.message(link, { k: 'full', world: worldId })
    if (newcomerRec?.r?.id === link.peer) this.addSignedRecord(newcomerRec)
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
    if (!this.relayActive() || !link.peer || to === link.peer) return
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
    if (refresh) this.broadcastRecord()
    if (t - this.lastGossip >= NETDB_GOSSIP_MS) {
      this.lastGossip = t
      this.gossipNetDb()
    }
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
      if (l.session && this.world?.members.has(l.peer)) this.sendMemberPing(l, t)
    }
    if (this.world && t - (this.announced ?? 0) > REANNOUNCE) this.announce().catch(() => {})
    for (const [id, entry] of this.lanPeers) if (t - entry.seen > 30e3) this.lanPeers.delete(id)
    this.onionRouter.prune(t)
    for (const cid of [...this.onionReturnFrom.keys()]) if (!this.onionRouter.getCircuit(cid)) this.onionReturnFrom.delete(cid)
    for (const [cid, c] of this.onionCircuits) if (!this.links.has(c.path)) this.onionCircuits.delete(cid)
    for (const [fk, map] of this.onionFrags) {
      for (const [id, f] of map) if (t - f.at > ONION_FRAG_TTL) map.delete(id)
      if (!map.size) this.onionFrags.delete(fk)
    }
    this.book.prune()
    this.netdb.prune(t)
    this.prunePending()
    this.emit('tick')
  }
  peers() {
    return [...this.byPeer.values()].filter((l) => l.session).map((l) => {
      const isLan = l.path.startsWith('udp:') && isLocalLanIp(l.path.split(':')[1], { allowLoopback: this.lan || this.lanOnly })
      const isI2p = l.path.startsWith('i2p:')
      const isOnion = l.path.startsWith('onion:') || l.path.startsWith('onion-in:')
      const isTunnel = l.path.startsWith('tunnel:') || l.path.startsWith('tunnel-in:')
      const isRelayed = l.path.startsWith('relay:')
      const transport = isI2p ? 'i2p' : isOnion ? 'onion' : isLan ? 'lan' : isTunnel ? 'cf-tunnel' : isRelayed ? 'relay' : 'direct'
      return {
        id: l.peer,
        path: l.path,
        rtt: l.rtt,
        member: !!this.world?.members.has(l.peer),
        lan: isLan,
        onion: isOnion,
        i2p: isI2p,
        tunnel: isTunnel,
        transport,
      }
    })
  }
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
      for (const [, entry] of this.tunnelClients) try { entry.client.close() } catch {}
      this.tunnelClients.clear()
      await this.stopTunnel()
      if (this.i2pUnsub) { try { this.i2pUnsub() } catch {} this.i2pUnsub = null }
      if (this.netdbPath && !this.lan && !this.lanOnly && !this.i2pOnly && this.netdb.size > 0) {
        try { this.netdb.save() } catch {}
      }
      this.onionRouter.clear()
      this.onionCircuits.clear()
      this.onionReturnFrom.clear()
      this.onionFrags.clear()
      this.dht.destroy()
      await new Promise((r) => (this.sock ? this.sock.close(r) : r()))
      this.sock = null
    })()
    return this.closing
  }
}
