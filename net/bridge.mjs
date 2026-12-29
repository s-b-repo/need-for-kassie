// The page's side of the mesh. play.mjs hands each page WebSocket a MeshPeer, the same way it hands
// it a Peer (peer.mjs) for invite play:
//
//   const m = new MeshPeer((msg) => w.send(JSON.stringify(msg)), { compat: compatOf(root) })
//   w.on('message', (raw) => m.command(JSON.parse(raw)))      // alongside Peer's commands
//   w.on('close', () => m.stop())
//
// Page -> Node:
//   { type: 'mesh-join', consent: true, room? }  go online and join the nearest open world (or private room code).
//                                          Without consent: true nothing is sent anywhere, because joining
//                                          publishes this machine's IP address on the BitTorrent DHT.
//   { type: 'mesh-state', u: { x, y, z, h, vx, vz, build, recover, air } }   our car, 10-20 times a second
//   { type: 'mesh-leave' }                 leave the world and go offline
//   { type: 'mesh-status' }
//   { type: 'mesh-world-event', event }   publish a 3D event to the current world. The event must be
//                                          an object whose map is this machine's map stamp, with a
//                                          non-empty type, and at most 1024 bytes of JSON. Anything else:
//                                          a mesh-error and nothing changes.
// Node -> page:
//   { type: 'mesh-status', online, world, members, peers: [{ id, rtt, relayed }] }
//   { type: 'mesh-world', world, members, created, me, map, start }   me: this player's own id (dance-off invites name it); map: this machine's map stamp; start: the world's shared start pose
//   { type: 'mesh-start', start }       the world's shared start pose, to the creator when a world is created
//   { type: 'mesh-car', id, u }            another player's car, already checked by the referee
//   { type: 'mesh-join', id } / { type: 'mesh-leave', id }
//   { type: 'mesh-world-event', map, event, from }   a 3D event, to every member of the current world
//   { type: 'mesh-kicked', id, flags }     a cheater this machine removed (flags say why)
//   { type: 'mesh-error', message }
//
// The bridge, not the page, stamps seq and t on our states, so an honest player's clock is always real
// time. It also strips every field but the ones above and drops builds the game would not allow.
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { createMesh, PROTOCOL } from './mesh.mjs'
import { createIdentity, saveIdentity, loadIdentity } from './identity.mjs'
import { createI2pTransport, cleanI2pPort, isValidB32 } from './i2p.mjs'
import { createLanDiscovery } from './lan.mjs'
import { encodeInvite, decodeInvite } from './netdb.mjs'
import { isMpType, validateMpEvent } from './protocol.mjs'
import { spec, valid, drivable, factory, stock } from '../public/model.js'
// A build carries only the model's own parts: anything else would only make other pages rebuild the car.
const PARTS = Object.keys(stock)

const HOME = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'need-for-kassie')
export const IDENTITY = join(HOME, 'mesh-identity.json')
// Public DHT nodes from the last session, like a BitTorrent client's dht.dat: the next start skips the
// slow cold bootstrap. Only node addresses; nothing about the player or other players' worlds.
export const NODES = join(HOME, 'dht-nodes.json')
// Signed NetDB peer & volunteer relay cache (mode 0600, atomic rename).
export const NETDB = join(HOME, 'netdb.json')
const RATE = 50 // ms: at most 20 states a second leave this machine

// Players meet only players on the same protocol, game version and map pack.
export function compatOf(root) {
  const version = JSON.parse(readFileSync(new URL('package.json', root))).version
  const stamp = JSON.parse(readFileSync(new URL('public/map/index.json', root))).stamp
  return `${PROTOCOL}:${version}:${stamp}`
}

// A key kept in a file, readable only by its owner. The game no longer uses it: every time the player
// goes online it makes a fresh key (MeshPeer.join), so the id that travels with the player's IP in signed
// records cannot link one online session to the next. Kept for tools and tests.
export function identity(file = IDENTITY) {
  // loadIdentity gives null for a missing or broken file: a new player gets a key here.
  try { const me = loadIdentity(file); if (me) return me } catch {}
  const me = createIdentity()
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  saveIdentity(file, me)
  return me
}

// The referee's limits for a car: its build's top speed and acceleration, with the boost on top. A build
// the game would not allow is judged as the slowest factory car (anticheat.js keeps each car's last build,
// so a cheater cannot claim a slow car and then drop the build to be judged as a fast one).
const slowest = factory.filter(valid).map((b) => ({ top: spec(b).top + spec(b).power, accel: spec(b).acc + spec(b).power })).sort((a, b) => a.top - b.top)[0]
export function specOf(build) {
  if (!valid(build)) return { ...slowest }
  const s = spec(build)
  return { top: s.top + s.power, accel: s.acc + s.power }
}

export function loadNodes(file = NODES) {
  try { const v = JSON.parse(readFileSync(file, 'utf8')); return Array.isArray(v) ? v.slice(0, 200) : [] } catch { return [] }
}
export function saveNodes(nodes, file = NODES) {
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    writeFileSync(file + '.part', JSON.stringify(nodes), { mode: 0o600 })
    renameSync(file + '.part', file)
  } catch {}
}

const ROOM_RE = /^[A-Z0-9]{4,12}$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
export function cleanRoom(room) {
  if (typeof room !== 'string') return null
  const r = room.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return ROOM_RE.test(r) ? r : null
}
function hasUnsafeKey(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasUnsafeKey(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasUnsafeKey(v[k], depth + 1)) return true
  }
  return false
}
export function cleanEvent(event, stamp) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return { ok: false, error: 'mesh-world-event: event must be an object' }
  if (hasUnsafeKey(event)) return { ok: false, error: 'mesh-world-event: unsafe key rejected' }
  if (typeof event.map !== 'string' || event.map !== stamp) return { ok: false, error: "mesh-world-event: event.map must be this machine's map stamp" }
  if (typeof event.type !== 'string' || !event.type || event.type.length > 64) return { ok: false, error: 'mesh-world-event: event.type must be a non-empty string' }
  if (isMpType(event.type)) return validateMpEvent(event, stamp)
  let json
  try { json = JSON.stringify(event) } catch { return { ok: false, error: 'mesh-world-event: event is not serializable' } }
  if (Buffer.byteLength(json) > 1024) return { ok: false, error: 'mesh-world-event: event must encode to at most 1024 bytes' }
  return { ok: true, event: JSON.parse(json) }
}

const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 100) / 100 : null)
export function clean(u, seq, t) {
  if (!u || typeof u !== 'object' || Array.isArray(u) || hasUnsafeKey(u)) return null
  const out = { seq, t }
  for (const [k, lim] of [['x', 2e5], ['y', 1e4], ['z', 2e5], ['h', 1e3], ['vx', 500], ['vz', 500]]) {
    if ((out[k] = num(u[k], lim)) === null) return null
  }
  if (u.build !== undefined) {
    if (!valid(u.build) || !drivable.includes(u.build.vehicle)) return null
    out.build = Object.fromEntries(PARTS.filter((k) => Number.isInteger(u.build[k])).map((k) => [k, u.build[k]]))
  }
  if (u.recover === true) out.recover = true
  if (u.air === true) out.air = true
  // Compact vivid remote-car visual/physics FX flags (all optional; omitted when 0/absent for backward compatibility).
  if (Number.isInteger(u.fx) && u.fx > 0 && u.fx <= 4095) out.fx = u.fx
  if (u.st !== undefined) { const st = num(u.st, 1); if (st !== null && Math.abs(st) > 0.02) out.st = st }
  if (u.dmg !== undefined) { const dmg = num(u.dmg, 1); if (dmg !== null && dmg >= 0.05) out.dmg = dmg }
  if (u.bf !== undefined) { const bf = num(u.bf, 1); if (bf !== null && bf >= 0.05) out.bf = bf }
  if (Number.isInteger(u.gm) && u.gm > 0 && u.gm <= 4) out.gm = u.gm
  // A car's dance (public/dance.js): an emote index, and the one player this player asks to a dance-off.
  if (Number.isInteger(u.emote) && u.emote > 0 && u.emote < 8) out.emote = u.emote
  if (typeof u.invite === 'string' && /^[0-9a-f]{64}$/.test(u.invite)) out.invite = u.invite
  if (Number.isInteger(u.dscore) && u.dscore >= 0 && u.dscore < 1e6) out.dscore = u.dscore // a dance-off's score so far
  // Shooting (public/gunplay.js): this player allows it, and the angles of this packet's shots (at most 4).
  // The player who is hit traces them against their own car (gunplay.js struck()).
  if (u.pvp === true) out.pvp = true
  if (Array.isArray(u.shots)) {
    const shots = u.shots.slice(0, 4).map((a) => num(a, 100)).filter((a) => a !== null)
    if (shots.length) out.shots = shots
  }
  return out
}

export class MeshPeer {
  constructor(emit, options = {}) {
    this.emit = emit
    this.options = options
    this.mesh = null
    this.i2p = null
    this.lan = null
    this.lanOnly = false
    this.onionOnly = false
    this.i2pOnly = false
    this.relay = false
    this.tunnelFailover = false
    this.connState = 'offline'
    this.i2pPublishedAt = 0
    this.held = null
    this.recover = false
    this.seq = 0
    this.last = 0
    this.run = 0 // goes up at every join and stop: a join that finds it changed was overtaken
  }
  lanEnabled() {
    if (this.options.lanDiscovery !== undefined) return !!this.options.lanDiscovery
    return !this.options.lan
  }
  async ensureLan() {
    if (!this.lanEnabled() || !this.options?.compat) return null
    if (this.lan?.running) return this.lan
    const makeLan = this.options.createLan ?? createLanDiscovery
    this.lan = makeLan({
      compat: this.options.compat,
      selfId: () => this.mesh?.me?.id ?? null,
      difficulty: this.options.difficulty,
      ...(this.options.lanOpts ?? {}),
      getBeacon: () => {
        if (!this.mesh?.world || !this.mesh.port || this.mesh.i2pOnly || this.mesh.onionOnly) return null
        return {
          room: this.mesh.room ?? null,
          hostPort: this.mesh.port,
          world: this.mesh.world.id,
          players: this.mesh.world.members.size + 1,
          maxPlayers: this.mesh.maxPlayers,
          rec: this.mesh.record({ lanCompact: true }),
        }
      },
      onPeer: (entry) => {
        if (this.mesh && !this.mesh.i2pOnly) this.mesh.addLanPeer(entry)
      },
    })
    await this.lan.start()
    return this.lan
  }
  async lanScan() {
    const lan = await this.ensureLan()
    if (!lan?.running) return this.emit({ type: 'mesh-lan-rooms', rooms: [] })
    lan.probe()
    const waitMs = Number.isInteger(this.options.lanScanWaitMs) ? this.options.lanScanWaitMs : 140
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs).unref?.())
    this.emit({ type: 'mesh-lan-rooms', rooms: lan.rooms() })
  }
  buildInviteTicket() {
    const m = this.mesh
    if (!m) return null
    const lan = !!(this.options.lan || this.lanOnly)
    const peers = !m.i2pOnly && !m.onionOnly ? m.myAddrs().slice(0, 4) : []
    const b32 = m.i2pB32?.() ?? this.i2p?.b32 ?? null
    const i2p = b32 ? [b32] : []
    const relays = []
    if (!m.i2pOnly) {
      const seenAddr = new Set()
      if (m.relayActive?.() && m.myAddrs().length) {
        const a = m.myAddrs()[0]
        seenAddr.add(a)
        relays.push({ addr: a, onion: m.onionKeys.pubHex, id: m.me.id })
      }
      for (const r of m.netdb?.relays?.({ limit: 4 }) ?? []) {
        if (relays.length >= 4) break
        const a = r.addrs?.[0]
        if (!a || seenAddr.has(a)) continue
        seenAddr.add(a)
        relays.push({ addr: a, ...(r.onion ? { onion: r.onion } : {}), id: r.id })
      }
      if (relays.length < 4) {
        for (const { rec } of m.book.pick(6, (r) => r.relay)) {
          if (relays.length >= 4) break
          const a = rec.addrs?.[0]
          if (!a || seenAddr.has(a)) continue
          seenAddr.add(a)
          relays.push({ addr: a, ...(rec.onion ? { onion: rec.onion } : {}), id: rec.id })
        }
      }
    }
    const tInfo = !m.i2pOnly && !m.lanOnly ? m.tunnelInfo?.() : null
    const tunnel = tInfo?.status === 'live' && tInfo.url && tInfo.token
      ? { url: tInfo.url, token: tInfo.token, peer: m.me.id }
      : undefined
    try {
      return encodeInvite({
        room: m.room || undefined,
        compat: this.options?.compat,
        peers: peers.length ? peers : undefined,
        i2p: i2p.length ? i2p : undefined,
        relays: relays.length ? relays : undefined,
        ...(tunnel ? { tunnel } : {}),
        lan,
      })
    } catch {
      return null
    }
  }
  overlayMeta(peerList = null) {
    const m = this.mesh
    const list = peerList ?? (m ? m.peers() : [])
    const memberPeers = m?.world ? list.filter((p) => m.world.members.has(p.id)) : list
    const i2pCount = memberPeers.filter((p) => p.i2p).length
    const onionCount = memberPeers.filter((p) => p.onion).length
    const lanCount = memberPeers.filter((p) => p.lan).length
    const tunnelCount = memberPeers.filter((p) => p.tunnel).length
    const directCount = memberPeers.filter((p) => !p.i2p && !p.onion && !p.lan && !p.tunnel).length
    let transport = 'direct'
    if (this.i2pOnly || (memberPeers.length > 0 && i2pCount === memberPeers.length)) transport = 'i2p'
    else if (this.onionOnly || (memberPeers.length > 0 && onionCount === memberPeers.length)) transport = 'onion'
    else if (this.lanOnly || (memberPeers.length > 0 && lanCount === memberPeers.length)) transport = 'lan'
    else if (memberPeers.length > 0 && tunnelCount === memberPeers.length) transport = 'cf-tunnel'
    else if (
      (i2pCount > 0 || onionCount > 0 || tunnelCount > 0 || this.i2p?.stats?.().status === 'ready') &&
      (directCount > 0 || lanCount > 0 || (i2pCount > 0 && onionCount > 0) || (tunnelCount > 0 && (i2pCount > 0 || onionCount > 0)))
    ) transport = 'hybrid'
    else if (onionCount > 0) transport = 'onion'
    else if (i2pCount > 0) transport = 'i2p'
    else if (tunnelCount > 0) transport = 'cf-tunnel'
    const i2pB32 = m?.i2pB32?.() ?? this.i2p?.b32 ?? null
    const activeHops = m?.onionHops?.() ?? 0
    const tInfo = m?.tunnelInfo?.() ?? { url: null, status: 'off', hint: null }
    return {
      transport,
      onionHops: activeHops || (this.onionOnly ? 2 : 0),
      onionOnly: !!this.onionOnly,
      i2pOnly: !!this.i2pOnly,
      relay: !!(m ? m.relayActive?.() : this.relay),
      i2pB32,
      ownB32: i2pB32,
      netdbCount: m?.netdb?.size ?? 0,
      natType: m?.natType ?? 'unknown',
      tunnelUrl: tInfo.url ?? null,
      tunnelStatus: tInfo.status ?? 'off',
      tunnelHint: tInfo.hint ?? null,
      tunnelFailover: this.tunnelFailover,
      inviteTicket: this.buildInviteTicket(),
    }
  }
  async startTunnel(msg = {}) {
    if (!this.mesh) {
      return this.emit({ type: 'mesh-error', message: 'Go online first before starting Cloudflare tunnel failover.' })
    }
    if (this.lanOnly || this.i2pOnly || this.options.offlineOnly) {
      return this.emit({ type: 'mesh-error', message: 'Cloudflare tunnel failover is disabled in LAN Wi-Fi, I2P Only, and --offline modes.' })
    }
    const res = await this.mesh.startTunnel(msg?.opts)
    this.status()
    if (!res?.ok) {
      this.emit({ type: 'mesh-error', message: String(res?.hint ?? res?.message ?? res?.reason ?? 'Cloudflare tunnel failed to start.').slice(0, 200) })
    }
  }
  async stopTunnel() {
    if (!this.mesh) return this.status()
    await this.mesh.stopTunnel()
    this.status()
  }
  async command(msg) {
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string' || !msg.type.startsWith('mesh-')) return
    for (const k of Object.keys(msg)) if (BAD_KEYS.has(k)) return
    try {
      if (msg.type === 'mesh-join') return await this.join(msg)
      if (msg.type === 'mesh-state') return this.state(msg.u)
      if (msg.type === 'mesh-leave') return await this.stop()
      if (msg.type === 'mesh-status') return this.status()
      if (msg.type === 'mesh-lan-scan') return await this.lanScan()
      if (msg.type === 'mesh-tunnel-start') return await this.startTunnel(msg)
      if (msg.type === 'mesh-tunnel-stop') return await this.stopTunnel()
      if (msg.type === 'mesh-world-event') return this.worldEvent(msg)
    } catch (e) {
      this.emit({ type: 'mesh-error', message: String(e?.message ?? e).slice(0, 200) })
    }
  }
  async join(msg) {
    if (msg.consent !== true) return this.emit({ type: 'mesh-error', message: 'Going online needs the player to agree first.' })
    const lanOnly = msg.lanOnly === true
    const i2pOnly = !lanOnly && msg.i2pOnly === true
    const onionOnly = !lanOnly && !i2pOnly && msg.onionOnly === true
    const relay = !lanOnly && !i2pOnly && (msg.relay === true || (msg.relay === undefined && this.options.relay === true))
    const rawTunnelFailover = msg.tunnelFailover !== undefined ? msg.tunnelFailover : this.options.tunnelFailover
    const tunnelFailover = (!lanOnly && !i2pOnly && !this.options.offlineOnly)
      ? (rawTunnelFailover === 'auto' ? 'auto' : rawTunnelFailover === true)
      : false
    if (this.options.offlineOnly && !lanOnly && !i2pOnly) {
      return this.emit({ type: 'mesh-error', message: 'Online worlds are off with --offline. Choose LAN Wi-Fi or local I2P Only.' })
    }
    // Optional Universal Invite Ticket (`nfk1:...`) & direct `.b32.i2p` peer target.
    let decodedTicket = null
    if (msg.ticket !== undefined && msg.ticket !== null && msg.ticket !== '') {
      decodedTicket = decodeInvite(String(msg.ticket), { compat: this.options?.compat, lan: !!(this.options.lan || lanOnly) })
      if (!decodedTicket) {
        return this.emit({ type: 'mesh-error', message: 'Invalid or incompatible nfk1: invite ticket.' })
      }
    }
    let directB32 = null
    if (msg.b32 !== undefined && msg.b32 !== null && msg.b32 !== '') {
      const low = String(msg.b32).trim().toLowerCase()
      if (!isValidB32(low)) {
        return this.emit({ type: 'mesh-error', message: 'Invalid .b32.i2p destination address.' })
      }
      directB32 = low
    }
    const rawRoom = msg.room ?? decodedTicket?.room ?? null
    const room = rawRoom ? cleanRoom(rawRoom) : null
    if (msg.room && !room) return this.emit({ type: 'mesh-error', message: 'Room code must be 4 to 12 letters or digits.' })
    const hasI2pPortInput = msg.i2pPort !== undefined && msg.i2pPort !== null && msg.i2pPort !== '' && msg.i2pPort !== 0
    const i2pPort = i2pOnly
      ? cleanI2pPort(hasI2pPortInput ? msg.i2pPort : (this.options?.i2p?.port ?? 7656))
      : !lanOnly && hasI2pPortInput
        ? cleanI2pPort(msg.i2pPort)
        : !lanOnly && (directB32 || decodedTicket?.i2p?.length) && this.options?.i2p?.port
          ? cleanI2pPort(this.options.i2p.port)
          : null
    if ((i2pOnly || (!lanOnly && hasI2pPortInput)) && i2pPort === null) {
      return this.emit({ type: 'mesh-error', message: 'I2P SAM port must be 1024 to 65535 (or empty to disable).' })
    }

    const run = ++this.run
    this.connState = 'connecting'
    this.i2p?.stop()
    this.i2p = null
    this.i2pPublishedAt = 0
    this.held = null
    this.recover = false

    // Start loopback-only I2P SAM v3 transport BEFORE creating Mesh so our .b32.i2p is ready for signed records.
    if (i2pPort) {
      try {
        const i2pOpts = {
          host: '127.0.0.1',
          port: i2pPort,
          compat: this.options?.compat,
          topic: room ?? 'open',
          difficulty: this.options?.difficulty,
          ...(this.options?.i2p ?? {}),
        }
        const destinations = [
          ...(Array.isArray(this.options?.i2pDestinations) ? this.options.i2pDestinations : []),
          ...(Array.isArray(this.options?.i2p?.destinations) ? this.options.i2p.destinations : []),
          ...(Array.isArray(msg.i2pDestinations) ? msg.i2pDestinations : []),
        ]
        if (destinations.length) i2pOpts.destinations = destinations
        if (typeof msg.i2pDestination === 'string') i2pOpts.destination = msg.i2pDestination
        else if (typeof this.options?.i2pDestination === 'string') i2pOpts.destination = this.options.i2pDestination
        const makeI2p = this.options?.createI2p ?? createI2pTransport
        const transport = makeI2p(i2pOpts)
        this.i2p = transport
        const started = await transport.start()
        if (run !== this.run) {
          transport.stop()
          if (this.i2p === transport) this.i2p = null
          return
        }
        if (i2pOnly && !started?.ok) {
          transport.stop()
          if (this.i2p === transport) this.i2p = null
          this.connState = 'offline'
          return this.emit({ type: 'mesh-error', message: `I2P SAM v3 unreachable on 127.0.0.1:${i2pPort}. Start i2pd or Java I2P with SAM enabled.` })
        }
      } catch {
        this.i2p = null
        if (i2pOnly) {
          this.connState = 'offline'
          return this.emit({ type: 'mesh-error', message: `I2P SAM v3 failed on 127.0.0.1:${i2pPort}.` })
        }
      }
    }
    if (run !== this.run) return

    // Recreate mesh if switching transport isolation mode (LAN-only / Onion-only / I2P-only / Relay).
    if (
      this.mesh &&
      (!!this.mesh.lanOnly !== lanOnly ||
        !!this.mesh.onionOnly !== onionOnly ||
        !!this.mesh.i2pOnly !== i2pOnly ||
        !!this.mesh.relay !== relay)
    ) {
      const old = this.mesh
      this.mesh = null
      await old.close()
      if (run !== this.run) return
    }
    this.lanOnly = lanOnly
    this.onionOnly = onionOnly
    this.i2pOnly = i2pOnly
    this.relay = relay
    this.tunnelFailover = tunnelFailover

    if (!this.mesh) {
      const o = this.options
      const netdbPath = o.netdbPath !== undefined ? o.netdbPath : (o.lan || lanOnly || i2pOnly ? null : NETDB)
      // A fresh key each time the player goes online (about a second of proof of work): see identity().
      const made = await createMesh({
        specOf,
        known: o.lan || lanOnly || i2pOnly ? [] : loadNodes(o.nodes),
        ...o,
        lanOnly,
        onionOnly,
        i2pOnly,
        offlineOnly: !!o.offlineOnly,
        relay,
        tunnelFailover,
        tunnelOpts: o.tunnel ?? o.tunnelOpts ?? null,
        tunnelFailoverMs: o.tunnelFailoverMs,
        i2pTransport: this.i2p,
        netdbPath,
        identity: o.identity ?? createIdentity(),
        compat: o.compat,
      })
      // Went offline (or asked again) while this one was being made.
      if (run !== this.run) return void (await made.close())
      this.mesh = made
      // Other players' states pass the same whitelist as ours before the page sees them.
      this.mesh.on('state', (id, u) => { const c = clean(u, u.seq, u.t); if (c) this.emit({ type: 'mesh-car', id, u: c }) })
      this.mesh.on('join', (id) => { this.lan?.announceNow(); this.emit({ type: 'mesh-join', id }) })
      this.mesh.on('leave', (id) => { this.lan?.announceNow(); this.emit({ type: 'mesh-leave', id }) })
      this.mesh.on('kicked', (id, flags) => this.emit({ type: 'mesh-kicked', id, flags }))
      this.mesh.on('error', (e) => this.emit({ type: 'mesh-error', message: String(e?.message ?? e).slice(0, 200) }))
      this.mesh.on('tunnel', () => { if (this.connState === 'online') this.status() })
      // A mesh tells us about a world event a member published: validate strictly before passing on.
      this.mesh.on('world-event', (m) => {
        const stamp = this.mapStamp()
        if (m?.map !== stamp || typeof m?.from !== 'string') return
        const check = cleanEvent(m.event, stamp)
        if (!check.ok) return
        this.emit({ type: 'mesh-world-event', map: stamp, event: check.event, from: m.from })
      })
      this.mesh.on('tick', () => {
        if (!this.i2p || !this.mesh) return
        const publish = !this.i2pPublishedAt || Date.now() - this.i2pPublishedAt >= 4 * 60e3
        this.syncI2p({ publish })
      })
    } else {
      this.mesh.attachI2p?.(this.i2p)
    }

    const extraTargets = []
    const extraRelays = []
    const extraI2p = []

    if (decodedTicket) {
      if (!i2pOnly) {
        for (const p of decodedTicket.peers) extraTargets.push(p)
        for (const r of decodedTicket.relays) extraRelays.push(r)
      }
      for (const b of decodedTicket.i2p) {
        extraI2p.push(b)
        this.i2p?.addPeer?.(b)
      }
    }
    if (directB32) {
      extraI2p.push(directB32)
      this.i2p?.addPeer?.(directB32)
      if (this.i2p?.lookup) {
        try { await this.i2p.lookup(directB32) } catch {}
      }
    }
    if (run !== this.run) return

    if (!i2pOnly && !onionOnly && this.lanEnabled()) {
      const lan = await this.ensureLan()
      if (run !== this.run) return
      if (lan?.running) {
        lan.probe()
        const waitMs = Number.isInteger(this.options.lanScanWaitMs) ? this.options.lanScanWaitMs : 120
        if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs).unref?.())
        if (run !== this.run) return
        for (const p of lan.peers(room)) {
          this.mesh.addLanPeer(p)
          extraTargets.push(p.target)
        }
      }
    }
    const i2pFound = this.syncI2p({ publish: false })
    if (!i2pOnly) for (const t of i2pFound.addrs) extraTargets.push(t)
    for (const b of i2pFound.i2p) extraI2p.push(b)

    if (!i2pOnly && this.mesh.netdb) {
      for (const r of this.mesh.netdb.relays({ limit: 6 })) extraRelays.push(r)
    }
    if (this.i2p && this.mesh.netdb) {
      for (const p of this.mesh.netdb.i2pPeers({ limit: 8 })) if (p.i2p) extraI2p.push(p.i2p)
    }

    const mesh = this.mesh
    mesh.tunnelFailover = tunnelFailover
    const ticketTunnel = !lanOnly && !i2pOnly && !this.options.offlineOnly ? (decodedTicket?.tunnel ?? null) : null
    let w
    try {
      w = await mesh.joinRandom({ room, extraTargets, extraRelays, extraI2p, lanOnly, onionOnly, i2pOnly, tunnelFailover: ticketTunnel })
    } catch (e) {
      if (run !== this.run) return
      this.connState = 'offline'
      throw e
    }
    if (run !== this.run) return
    this.held = null
    this.recover = false
    this.connState = 'online'
    this.syncI2p({ publish: true })
    this.lan?.announceNow()
    // The world knows its shared start pose; the page also learns this machine's map stamp.
    const start = this.mesh.world?.start
    const meta = this.overlayMeta()
    if (w.created) this.emit({ type: 'mesh-start', start }) // a created world's creator is told the start
    this.emit({
      type: 'mesh-world',
      world: w.world,
      members: w.members,
      created: !!w.created,
      me: this.mesh.me.id,
      map: this.mapStamp(),
      start,
      room: room ?? null,
      lanOnly,
      lanCount: this.lan?.peers(room).length ?? 0,
      i2p: this.i2p?.stats() ?? { status: 'off', host: '127.0.0.1', port: null },
      ...meta,
    })
  }

  // Exchange signed peer discovery records with the optional loopback I2P adapter.
  syncI2p({ publish = false } = {}) {
    if (!this.i2p || !this.mesh) return { addrs: [], i2p: [] }
    const addrs = []
    const i2p = []
    try {
      for (const d of this.i2p.discover()) {
        const signed = d?.r && d?.s ? d : d?.signed
        if (!signed) continue
        const rec = this.mesh.addSignedRecord(signed) ?? this.mesh.book.get(signed?.r?.id)
        if (rec && rec.id !== this.mesh.me.id) {
          for (const a of rec.addrs) addrs.push(a)
          if (rec.i2p && isValidB32(rec.i2p)) i2p.push(rec.i2p)
        }
      }
    } catch {}
    if (publish && this.i2p.stats?.().status === 'ready') {
      try {
        const res = this.i2p.publishRecord(this.mesh.record())
        if (res?.ok) this.i2pPublishedAt = Date.now()
      } catch {}
    }
    return { addrs, i2p }
  }

  // The map stamp: the third ':'-separated part of the compat string (protocol:version:stamp).
  mapStamp() { return this.options?.compat?.split(':')[2] }

  // A page publishes a 3D or structured mp-* event to the current world. Checked here, before the mesh is touched.
  // Optional `to` (on event.to or msg.to, 64-hex peerId) routes unicast to a single world member instead of broadcasting to 70 peers.
  worldEvent(msg) {
    const stamp = this.mapStamp()
    const check = cleanEvent(msg?.event, stamp)
    if (!check.ok) return this.emit({ type: 'mesh-error', message: check.error })
    const event = check.event
    const mesh = this.mesh
    if (!mesh?.world) return this.emit({ type: 'mesh-error', message: 'mesh-world-event: no world to publish to' })
    const to = check.to ?? (typeof msg?.to === 'string' && /^[0-9a-f]{64}$/.test(msg.to) ? msg.to : null)
    const wire = { k: 'world-event', map: stamp, event, from: mesh.me.id }
    if (to) {
      if (to === mesh.me.id) {
        this.emit({ type: 'mesh-world-event', map: stamp, event, from: mesh.me.id })
        return
      }
      if (mesh.world.members.has(to)) mesh.to(to, wire)
      if (msg?.echo === true) this.emit({ type: 'mesh-world-event', map: stamp, event, from: mesh.me.id })
      return
    }
    const broadcast = { type: 'mesh-world-event', map: stamp, event, from: mesh.me.id }
    this.emit(broadcast)
    for (const id of mesh.world.members) if (id !== mesh.me.id) mesh.to(id, wire)
  }

  state(u) {
    const t = Date.now()
    if (!this.mesh?.world) return
    // Too soon after the last one: this state is skipped, but its shots wait for the next (at most 4).
    if (t - this.last < RATE) {
      if (Array.isArray(u?.shots) && u.shots.length) this.held = (this.held ?? []).concat(u.shots).slice(-4)
      this.recover ||= u?.recover === true // and so does word of a reset
      return
    }
    const base = u && typeof u === 'object' ? u : null
    const payload = base
      ? {
          ...base,
          ...(this.recover ? { recover: true } : {}),
          ...(this.held?.length ? { shots: this.held.concat(Array.isArray(base.shots) ? base.shots : []).slice(-4) } : {}),
        }
      : u
    const s = clean(payload, this.seq + 1, t)
    if (!s) return
    this.seq++
    this.held = null
    this.last = t
    this.recover = false
    this.mesh.send(s)
  }
  status() {
    const m = this.mesh
    const rawPeers = m ? m.peers() : []
    const meta = this.overlayMeta(rawPeers)
    this.emit({
      type: 'mesh-status',
      online: !!m,
      state: m ? (m.world ? 'online' : 'connecting') : this.connState,
      world: m?.world?.id ?? null,
      room: m?.room ?? null,
      lanOnly: !!this.lanOnly,
      lanCount: this.lan?.peers(m?.room ?? undefined).length ?? 0,
      lanRooms: this.lan?.rooms() ?? [],
      me: m?.me?.id ?? null,
      map: this.mapStamp() ?? null,
      members: m?.world ? [...m.world.members] : [],
      peers: rawPeers.map((p) => ({
        id: p.id,
        rtt: p.rtt == null ? null : Math.round(p.rtt),
        relayed: p.path.startsWith('relay:'),
        lan: !!p.lan,
        onion: !!p.onion,
        i2p: !!p.i2p,
        tunnel: !!p.tunnel,
        transport: p.transport ?? (p.i2p ? 'i2p' : p.onion ? 'onion' : p.lan ? 'lan' : p.tunnel ? 'cf-tunnel' : p.path.startsWith('relay:') ? 'relay' : 'direct'),
      })),
      i2p: this.i2p?.stats() ?? { status: 'off', host: '127.0.0.1', port: null },
      ...meta,
    })
  }
  async stop() {
    this.run++
    this.connState = 'offline'
    this.lanOnly = false
    this.onionOnly = false
    this.i2pOnly = false
    this.relay = false
    this.tunnelFailover = false
    this.recover = false
    this.held = null
    this.i2pPublishedAt = 0
    this.i2p?.stop()
    this.i2p = null
    this.lan?.stop()
    this.lan = null
    const m = this.mesh
    this.mesh = null
    if (!m) return
    if (!this.options.lan && !m.lanOnly && !m.i2pOnly && m.dht.nodes.size >= 8) saveNodes(m.dht.saved(64), this.options.nodes)
    await m.close()
  }
}
