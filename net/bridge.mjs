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
import { createI2pDiscovery, cleanI2pPort } from './i2p.mjs'
import { spec, valid, drivable, factory, stock } from '../public/model.js'
// A build carries only the model's own parts: anything else would only make other pages rebuild the car.
const PARTS = Object.keys(stock)

const HOME = join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'need-for-kassie')
export const IDENTITY = join(HOME, 'mesh-identity.json')
// Public DHT nodes from the last session, like a BitTorrent client's dht.dat: the next start skips the
// slow cold bootstrap. Only node addresses; nothing about the player or other players' worlds.
export const NODES = join(HOME, 'dht-nodes.json')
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
  let json
  try { json = JSON.stringify(event) } catch { return { ok: false, error: 'mesh-world-event: event is not serializable' } }
  if (Buffer.byteLength(json) > 1024) return { ok: false, error: 'mesh-world-event: event must encode to at most 1024 bytes' }
  return { ok: true, event: JSON.parse(json) }
}

const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= lim ? Math.round(v * 100) / 100 : null)
export function clean(u, seq, t) {
  if (!u || typeof u !== 'object') return null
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
    this.i2pPublishedAt = 0
    this.held = null
    this.recover = false
    this.seq = 0
    this.last = 0
    this.run = 0 // goes up at every join and stop: a join that finds it changed was overtaken
  }
  async command(msg) {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('mesh-')) return
    try {
      if (msg.type === 'mesh-join') return await this.join(msg)
      if (msg.type === 'mesh-state') return this.state(msg.u)
      if (msg.type === 'mesh-leave') return await this.stop()
      if (msg.type === 'mesh-status') return this.status()
      if (msg.type === 'mesh-world-event') return this.worldEvent(msg)
    } catch (e) {
      this.emit({ type: 'mesh-error', message: String(e?.message ?? e).slice(0, 200) })
    }
  }
  async join(msg) {
    if (msg.consent !== true) return this.emit({ type: 'mesh-error', message: 'Going online needs the player to agree first.' })
    const run = ++this.run
    if (!this.mesh) {
      const o = this.options
      // A fresh key each time the player goes online (about a second of proof of work): see identity().
      const made = await createMesh({ specOf, known: o.lan ? [] : loadNodes(o.nodes), ...o, identity: o.identity ?? createIdentity(), compat: o.compat })
      // Went offline (or asked again) while this one was being made.
      if (run !== this.run) return void (await made.close())
      this.mesh = made
      // Other players' states pass the same whitelist as ours before the page sees them.
      this.mesh.on('state', (id, u) => { const c = clean(u, u.seq, u.t); if (c) this.emit({ type: 'mesh-car', id, u: c }) })
      this.mesh.on('join', (id) => this.emit({ type: 'mesh-join', id }))
      this.mesh.on('leave', (id) => this.emit({ type: 'mesh-leave', id }))
      this.mesh.on('kicked', (id, flags) => this.emit({ type: 'mesh-kicked', id, flags }))
      this.mesh.on('error', (e) => this.emit({ type: 'mesh-error', message: String(e?.message ?? e).slice(0, 200) }))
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
    }
    const room = msg.room ? cleanRoom(msg.room) : null
    if (msg.room && !room) return this.emit({ type: 'mesh-error', message: 'Room code must be 4 to 12 letters or digits.' })
    // Optional loopback-only I2P SAM v3 adapter — strictly peer discovery records only, zero game traffic over I2P.
    const i2pPort = msg.i2pPort !== undefined && msg.i2pPort !== null && msg.i2pPort !== '' && msg.i2pPort !== 0 ? cleanI2pPort(msg.i2pPort) : null
    if (msg.i2pPort !== undefined && msg.i2pPort !== null && msg.i2pPort !== '' && msg.i2pPort !== 0 && i2pPort === null) {
      return this.emit({ type: 'mesh-error', message: 'I2P SAM port must be 1024 to 65535 (or empty to disable).' })
    }
    this.i2p?.stop()
    this.i2p = null
    this.i2pPublishedAt = 0
    this.held = null
    this.recover = false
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
        const makeI2p = this.options?.createI2p ?? createI2pDiscovery
        const disc = makeI2p(i2pOpts)
        this.i2p = disc
        await disc.start()
        if (run !== this.run) {
          disc.stop()
          if (this.i2p === disc) this.i2p = null
          return
        }
      } catch {
        this.i2p = null
      }
    }
    if (run !== this.run) return
    const extraTargets = this.syncI2p({ publish: false })
    const mesh = this.mesh
    let w
    try { w = await mesh.joinRandom({ room, extraTargets }) } catch (e) { if (run !== this.run) return; throw e }
    if (run !== this.run) return
    this.held = null
    this.recover = false
    this.syncI2p({ publish: true })
    // The world knows its shared start pose; the page also learns this machine's map stamp.
    const start = this.mesh.world?.start
    if (w.created) this.emit({ type: 'mesh-start', start }) // a created world's creator is told the start
    this.emit({ type: 'mesh-world', world: w.world, members: w.members, created: !!w.created, me: this.mesh.me.id,
      map: this.mapStamp(), start, room: room ?? null, i2p: this.i2p?.stats() ?? { status: 'off', host: '127.0.0.1', port: null } })
  }

  // Exchange signed peer discovery records with the optional loopback I2P adapter (never gameplay packets).
  syncI2p({ publish = false } = {}) {
    if (!this.i2p || !this.mesh) return []
    const targets = []
    try {
      for (const d of this.i2p.discover()) {
        const signed = d?.r && d?.s ? d : d?.signed
        if (!signed) continue
        const rec = this.mesh.book.add(signed) ?? this.mesh.book.get(signed?.r?.id)
        if (rec && rec.id !== this.mesh.me.id) {
          for (const a of rec.addrs) targets.push(a)
        }
      }
    } catch {}
    if (publish && this.i2p.stats?.().status === 'ready') {
      try {
        const res = this.i2p.publishRecord(this.mesh.record())
        if (res?.ok) this.i2pPublishedAt = Date.now()
      } catch {}
    }
    return targets
  }

  // The map stamp: the third ':'-separated part of the compat string (protocol:version:stamp).
  mapStamp() { return this.options?.compat?.split(':')[2] }

  // A page publishes a 3D event to the current world. Checked here, before the mesh is touched.
  worldEvent(msg) {
    const stamp = this.mapStamp()
    const check = cleanEvent(msg?.event, stamp)
    if (!check.ok) return this.emit({ type: 'mesh-error', message: check.error })
    const event = check.event
    const mesh = this.mesh
    if (!mesh?.world) return this.emit({ type: 'mesh-error', message: 'mesh-world-event: no world to publish to' })
    const broadcast = { type: 'mesh-world-event', map: stamp, event, from: mesh.me.id }
    this.emit(broadcast)
    for (const id of mesh.world.members) if (id !== mesh.me.id) mesh.to(id, { k: 'world-event', map: stamp, event, from: mesh.me.id })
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
    this.emit({ type: 'mesh-status', online: !!m, world: m?.world?.id ?? null, room: m?.room ?? null,
      me: m?.me?.id ?? null, map: this.mapStamp() ?? null, members: m?.world ? [...m.world.members] : [],
      peers: m ? m.peers().map((p) => ({ id: p.id, rtt: p.rtt == null ? null : Math.round(p.rtt), relayed: p.path.startsWith('relay:') })) : [],
      i2p: this.i2p?.stats() ?? { status: 'off', host: '127.0.0.1', port: null } })
  }
  async stop() {
    this.run++
    this.recover = false
    this.held = null
    this.i2pPublishedAt = 0
    this.i2p?.stop()
    this.i2p = null
    const m = this.mesh
    this.mesh = null
    if (!m) return
    if (!this.options.lan && m.dht.nodes.size >= 8) saveNodes(m.dht.saved(64), this.options.nodes)
    await m.close()
  }
}
