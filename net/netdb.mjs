// I2P-style decentralized signed peer NetDB + compact shareable universal invite tickets.
//
// Stores Ed25519+PoW verified signed peer records (clearnet direct, volunteer relay introducers,
// and .b32.i2p peers) with TTL expiry, /16 subnet anti-eclipse caps, room-aware gossip batching,
// and atomic 0600 disk persistence.
//
// Universal invite tickets (`nfk1:<base64url>`, <= 1200 chars) encode a room code, compat tag,
// direct peer endpoints, volunteer relays, and/or .b32.i2p addresses with strict validation and
// prototype-pollution / XSS hardening.
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { checkRecord, B32_RE, isValidOnionKey } from './records.mjs'
import { usable } from './addr.mjs'
import { isValidTunnelUrl, TUNNEL_TOKEN_RE } from './tunnel.mjs'

export const INVITE_PREFIX = 'nfk1:'
export const MAX_INVITE_CHARS = 1200
export const DEFAULT_MAX_PEERS = 256
export const DEFAULT_MAX_PER_SUBNET16 = 6

const MAX_NETDB_FILE_BYTES = 512 * 1024
const MAX_INVITE_PEERS = 8
const MAX_INVITE_RELAYS = 4
const MAX_INVITE_I2P = 4

const ROOM_RE = /^[A-Z0-9]{4,12}$/
const COMPAT_RE = /^[\w.:-]{1,48}$/
const ROOM_HASH_RE = /^[A-Za-z0-9._:-]{1,64}$/
const HEX64 = /^[0-9a-f]{64}$/
const IPV4_PORT_RE = /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/
const B64U_RE = /^[A-Za-z0-9_-]{2,1195}$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const ALLOWED_INVITE_WIRE_KEYS = new Set(['v', 'r', 'c', 'p', 'i', 'l', 't'])
const ALLOWED_RELAY_WIRE_KEYS = new Set(['a', 'o', 'd'])
const ALLOWED_TUNNEL_INPUT_KEYS = new Set(['url', 'token', 'peer'])
const ALLOWED_TUNNEL_WIRE_KEYS = new Set(['u', 'k', 'd'])

function hasBadKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasBadKeys(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasBadKeys(v[k], depth + 1)) return true
  }
  return false
}

export function subnet16Of(addr) {
  if (typeof addr !== 'string') return null
  const m = IPV4_PORT_RE.exec(addr)
  if (!m) return null
  const parts = m[1].split('.')
  return `${parts[0]}.${parts[1]}`
}

function cloneSigned(signed) {
  const r = {
    id: signed.r.id,
    pow: signed.r.pow,
    seq: signed.r.seq,
    at: signed.r.at,
    ttl: signed.r.ttl,
    addrs: [...signed.r.addrs],
    world: signed.r.world,
    relay: signed.r.relay,
    compat: signed.r.compat,
    players: signed.r.players,
  }
  if (signed.r.onion !== undefined) r.onion = signed.r.onion
  if (signed.r.i2p !== undefined) r.i2p = signed.r.i2p
  return { r, s: signed.s }
}

function clonePeer(entry) {
  const rec = entry.rec
  const out = {
    id: rec.id,
    seq: rec.seq,
    at: rec.at,
    ttl: rec.ttl,
    addrs: [...rec.addrs],
    world: rec.world,
    relay: rec.relay,
    compat: rec.compat,
    players: rec.players,
    signed: cloneSigned(entry.signed),
  }
  if (rec.onion !== undefined) out.onion = rec.onion
  if (rec.i2p !== undefined) out.i2p = rec.i2p
  if (entry.roomHash !== null) out.roomHash = entry.roomHash
  return out
}

function toExcludeSet(exclude) {
  if (!exclude) return null
  if (exclude instanceof Set) return exclude
  if (Array.isArray(exclude)) return new Set(exclude)
  if (typeof exclude === 'string') return new Set([exclude])
  return null
}

function shuffled(arr) {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = out[i]
    out[i] = out[j]
    out[j] = tmp
  }
  return out
}

export function createNetDb({
  compat,
  maxPeers = DEFAULT_MAX_PEERS,
  maxPerSubnet16 = DEFAULT_MAX_PER_SUBNET16,
  filePath = null,
  lan = false,
  difficulty,
  selfId = null,
  now = Date.now,
} = {}) {
  const peerCap = Number.isInteger(maxPeers) && maxPeers >= 1 && maxPeers <= 4096 ? maxPeers : DEFAULT_MAX_PEERS
  const subnetCap = Number.isInteger(maxPerSubnet16) && maxPerSubnet16 >= 1 && maxPerSubnet16 <= 256 ? maxPerSubnet16 : DEFAULT_MAX_PER_SUBNET16
  const cleanCompat = typeof compat === 'string' && COMPAT_RE.test(compat) ? compat : undefined
  const cleanFilePath = typeof filePath === 'string' && filePath.length > 0 ? filePath : null

  const entries = new Map() // peerId -> { rec, signed, subnets: Set<string>, expiresAt, roomHash }
  const subnetIndex = new Map() // 'a.b' -> Set<peerId>

  function removeEntry(id) {
    const existing = entries.get(id)
    if (!existing) return false
    for (const s of existing.subnets) {
      const set = subnetIndex.get(s)
      if (set) {
        set.delete(id)
        if (set.size === 0) subnetIndex.delete(s)
      }
    }
    entries.delete(id)
    return true
  }

  function prune(t = now()) {
    let removed = 0
    for (const [id, entry] of entries) {
      if (entry.expiresAt < t) {
        removeEntry(id)
        removed++
      }
    }
    return removed
  }

  function ingest(signedRecord, opts = {}) {
    const t = now()
    prune(t)
    const rec = checkRecord(signedRecord, {
      compat: cleanCompat,
      now,
      lan: opts.lan ?? lan,
      difficulty: opts.difficulty ?? difficulty,
    })
    if (!rec) return { ok: false, reason: 'invalid-record' }
    if ((selfId && rec.id === selfId) || (opts.selfId && rec.id === opts.selfId)) {
      return { ok: false, reason: 'self-record' }
    }

    const existing = entries.get(rec.id)
    if (existing && existing.rec.seq >= rec.seq) {
      return { ok: false, reason: 'stale-seq' }
    }

    const subnets = new Set()
    for (const addr of rec.addrs) {
      const s16 = subnet16Of(addr)
      if (s16) subnets.add(s16)
    }

    // Enforce /16 subnet anti-eclipse cap across distinct peer IDs.
    for (const s16 of subnets) {
      const holders = subnetIndex.get(s16)
      const countExcludingSelf = holders ? holders.size - (holders.has(rec.id) ? 1 : 0) : 0
      if (countExcludingSelf >= subnetCap) {
        return { ok: false, reason: 'subnet-cap', subnet: s16 }
      }
    }

    if (!existing && entries.size >= peerCap) {
      // Evict soonest-expiring non-relay peer first (or oldest entry overall).
      let victimId = null
      let victimScore = Infinity
      for (const [id, e] of entries) {
        const tierBonus = e.rec.relay ? 3_600_000 : e.rec.i2p ? 1_800_000 : 0
        const score = e.expiresAt + tierBonus
        if (score < victimScore) {
          victimScore = score
          victimId = id
        }
      }
      if (victimId) removeEntry(victimId)
    }

    // Update subnet index cleanly when replacing an existing peer.
    if (existing) {
      for (const oldS of existing.subnets) {
        if (!subnets.has(oldS)) {
          const set = subnetIndex.get(oldS)
          if (set) {
            set.delete(rec.id)
            if (set.size === 0) subnetIndex.delete(oldS)
          }
        }
      }
    }
    for (const s16 of subnets) {
      let set = subnetIndex.get(s16)
      if (!set) {
        set = new Set()
        subnetIndex.set(s16, set)
      }
      set.add(rec.id)
    }

    const roomHash =
      typeof opts.roomHash === 'string' && ROOM_HASH_RE.test(opts.roomHash)
        ? opts.roomHash
        : existing?.roomHash ?? null

    const signed = cloneSigned(signedRecord)
    const entry = {
      rec,
      signed,
      subnets,
      expiresAt: rec.at + rec.ttl * 1000,
      roomHash,
    }
    entries.set(rec.id, entry)
    return { ok: true, updated: !!existing, record: clonePeer(entry) }
  }

  function gossipBatch({ roomHash = null, limit = 8, exclude = null, strictRoom = false } = {}) {
    prune()
    const lim = Number.isInteger(limit) && limit > 0 ? Math.min(limit, peerCap) : 8
    const skip = toExcludeSet(exclude)
    const cleanRoom = typeof roomHash === 'string' && ROOM_HASH_RE.test(roomHash) ? roomHash : null

    const matching = []
    const globalRelays = []
    const globalPeers = []

    for (const [id, e] of entries) {
      if (skip?.has(id)) continue
      if (cleanRoom) {
        if (e.roomHash === cleanRoom || e.rec.world === cleanRoom) {
          matching.push(e)
        } else if (!strictRoom && e.roomHash === null) {
          if (e.rec.relay) globalRelays.push(e)
          else globalPeers.push(e)
        }
      } else {
        if (e.rec.relay) globalRelays.push(e)
        else globalPeers.push(e)
      }
    }

    const ordered = cleanRoom
      ? [...shuffled(matching), ...shuffled(globalRelays), ...shuffled(globalPeers)]
      : shuffled([...globalRelays, ...globalPeers])
    return ordered.slice(0, lim).map((e) => cloneSigned(e.signed))
  }

  function relays({ limit = 8, exclude = null } = {}) {
    prune()
    const lim = Number.isInteger(limit) && limit > 0 ? Math.min(limit, peerCap) : 8
    const skip = toExcludeSet(exclude)
    const withOnion = []
    const others = []
    for (const [id, e] of entries) {
      if (!e.rec.relay || skip?.has(id)) continue
      if (e.rec.onion) withOnion.push(e)
      else others.push(e)
    }
    return [...shuffled(withOnion), ...shuffled(others)].slice(0, lim).map(clonePeer)
  }

  function i2pPeers({ limit = 16, exclude = null } = {}) {
    prune()
    const lim = Number.isInteger(limit) && limit > 0 ? Math.min(limit, peerCap) : 16
    const skip = toExcludeSet(exclude)
    const list = []
    for (const [id, e] of entries) {
      if (!e.rec.i2p || skip?.has(id)) continue
      list.push(e)
    }
    return shuffled(list).slice(0, lim).map(clonePeer)
  }

  function peers({ limit, exclude = null } = {}) {
    prune()
    const skip = toExcludeSet(exclude)
    const list = []
    for (const [id, e] of entries) {
      if (skip?.has(id)) continue
      list.push(clonePeer(e))
      if (Number.isInteger(limit) && limit > 0 && list.length >= limit) break
    }
    return list
  }

  function get(id) {
    prune()
    const e = entries.get(id)
    return e ? clonePeer(e) : null
  }

  function has(id) {
    prune()
    return entries.has(id)
  }

  function save() {
    if (!cleanFilePath) return { ok: false, reason: 'no-file' }
    prune()
    const dir = dirname(cleanFilePath)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const records = [...entries.values()].map((e) => ({
      signed: cloneSigned(e.signed),
      ...(e.roomHash !== null ? { roomHash: e.roomHash } : {}),
    }))
    const body = JSON.stringify({
      v: 1,
      compat: cleanCompat ?? null,
      savedAt: now(),
      records,
    })
    const tmpPath = `${cleanFilePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`
    try {
      writeFileSync(tmpPath, body, { mode: 0o600 })
      try { chmodSync(tmpPath, 0o600) } catch {}
      renameSync(tmpPath, cleanFilePath)
      try { chmodSync(cleanFilePath, 0o600) } catch {}
      return { ok: true, count: records.length, filePath: cleanFilePath }
    } catch (err) {
      try { unlinkSync(tmpPath) } catch {}
      return { ok: false, reason: String(err?.code ?? err?.message ?? 'save-failed') }
    }
  }

  function load() {
    if (!cleanFilePath) return { ok: false, loaded: 0, rejected: 0, reason: 'no-file' }
    let raw
    try {
      const st = statSync(cleanFilePath)
      if (!st.isFile() || st.size > MAX_NETDB_FILE_BYTES) {
        return { ok: false, loaded: 0, rejected: 0, reason: 'invalid-file-size' }
      }
      raw = readFileSync(cleanFilePath, 'utf8')
    } catch {
      return { ok: false, loaded: 0, rejected: 0, reason: 'no-file' }
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      return { ok: false, loaded: 0, rejected: 0, reason: 'invalid-json' }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasBadKeys(parsed) || parsed.v !== 1 || !Array.isArray(parsed.records)) {
      return { ok: false, loaded: 0, rejected: 0, reason: 'invalid-format' }
    }
    let loaded = 0
    let rejected = 0
    for (const item of parsed.records.slice(0, peerCap * 2)) {
      if (!item || typeof item !== 'object' || Array.isArray(item) || hasBadKeys(item)) {
        rejected++
        continue
      }
      const res = ingest(item.signed, { roomHash: item.roomHash })
      if (res.ok) loaded++
      else rejected++
    }
    return { ok: true, loaded, rejected }
  }

  function stats() {
    prune()
    let relayCount = 0
    let i2pCount = 0
    for (const e of entries.values()) {
      if (e.rec.relay) relayCount++
      if (e.rec.i2p) i2pCount++
    }
    return {
      size: entries.size,
      maxPeers: peerCap,
      maxPerSubnet16: subnetCap,
      relays: relayCount,
      i2pPeers: i2pCount,
      subnets: subnetIndex.size,
    }
  }

  return {
    ingest,
    gossipBatch,
    relays,
    i2pPeers,
    peers,
    get,
    has,
    remove: removeEntry,
    prune,
    save,
    load,
    stats,
    get size() {
      prune()
      return entries.size
    },
  }
}

// ---- Universal Shareable Invite Tickets (`nfk1:<base64url>`, <= 1200 chars) ----

function validateHostPort(addr, lan) {
  if (typeof addr !== 'string') return null
  const m = IPV4_PORT_RE.exec(addr)
  if (!m || !usable(m[1], Number(m[2]), lan)) return null
  return addr
}

function validateRelayInput(item, lan) {
  if (typeof item === 'string') {
    const addr = validateHostPort(item, lan)
    if (!addr) return null
    return { wire: addr, clean: addr }
  }
  if (!item || typeof item !== 'object' || Array.isArray(item) || hasBadKeys(item)) return null
  const addr = validateHostPort(item.addr ?? item.a, lan)
  if (!addr) return null
  const wire = { a: addr }
  const clean = { addr }
  const onion = item.onion ?? item.o
  if (onion !== undefined) {
    if (!isValidOnionKey(onion)) return null
    wire.o = onion
    clean.onion = onion
  }
  const id = item.id ?? item.d
  if (id !== undefined) {
    if (typeof id !== 'string' || !HEX64.test(id)) return null
    wire.d = id
    clean.id = id
  }
  return { wire, clean }
}

function validateTunnelInput(tunnel, lan, fromWire = false) {
  if (!tunnel || typeof tunnel !== 'object' || Array.isArray(tunnel) || hasBadKeys(tunnel)) return null
  const allowed = fromWire ? ALLOWED_TUNNEL_WIRE_KEYS : ALLOWED_TUNNEL_INPUT_KEYS
  for (const k of Object.keys(tunnel)) {
    if (!allowed.has(k)) return null
  }
  const rawUrl = fromWire ? tunnel.u : tunnel.url
  if (typeof rawUrl !== 'string' || !isValidTunnelUrl(rawUrl, { allowLocalUrl: !!lan })) return null
  const normUrl = rawUrl.toLowerCase()
  const wire = { u: normUrl }
  const clean = { url: normUrl }

  const rawToken = fromWire ? tunnel.k : tunnel.token
  if (rawToken !== undefined && rawToken !== null) {
    if (typeof rawToken !== 'string' || !TUNNEL_TOKEN_RE.test(rawToken)) return null
    const normToken = rawToken.toLowerCase()
    wire.k = normToken
    clean.token = normToken
  }

  const rawPeer = fromWire ? tunnel.d : tunnel.peer
  if (rawPeer !== undefined && rawPeer !== null) {
    if (typeof rawPeer !== 'string' || !/^[0-9a-f]{64}$/i.test(rawPeer)) return null
    const normPeer = rawPeer.toLowerCase()
    wire.d = normPeer
    clean.peer = normPeer
  }
  return { wire, clean }
}

export function isInviteTicket(str) {
  if (typeof str !== 'string') return false
  const s = str.trim()
  if (s.length > MAX_INVITE_CHARS || !s.startsWith(INVITE_PREFIX)) return false
  return B64U_RE.test(s.slice(INVITE_PREFIX.length))
}

export function encodeInvite({ room, compat, peers, i2p, relays, tunnel, lan = false } = {}) {
  const wire = { v: 1 }
  let hasEndpointOrRoom = false

  if (room !== undefined && room !== null && room !== '') {
    if (typeof room !== 'string') throw new TypeError('invite: invalid room code')
    const norm = room.trim().toUpperCase()
    if (!ROOM_RE.test(norm)) throw new TypeError('invite: room code must be 4-12 A-Z/0-9 characters')
    wire.r = norm
    hasEndpointOrRoom = true
  }

  if (compat !== undefined && compat !== null && compat !== '') {
    if (typeof compat !== 'string' || !COMPAT_RE.test(compat)) {
      throw new TypeError('invite: invalid compat string')
    }
    wire.c = compat
  }

  if (peers !== undefined && peers !== null) {
    if (!Array.isArray(peers) || peers.length > MAX_INVITE_PEERS) {
      throw new TypeError(`invite: peers must be an array of at most ${MAX_INVITE_PEERS} host:port strings`)
    }
    const cleanPeers = []
    for (const p of peers) {
      const validAddr = validateHostPort(p, lan)
      if (!validAddr) throw new TypeError('invite: invalid peer host:port')
      if (!cleanPeers.includes(validAddr)) cleanPeers.push(validAddr)
    }
    if (cleanPeers.length) {
      wire.p = cleanPeers
      hasEndpointOrRoom = true
    }
  }

  if (i2p !== undefined && i2p !== null) {
    const rawList = typeof i2p === 'string' ? [i2p] : Array.isArray(i2p) ? i2p : null
    if (!rawList || rawList.length > MAX_INVITE_I2P) {
      throw new TypeError(`invite: i2p must be a .b32.i2p string or array of at most ${MAX_INVITE_I2P}`)
    }
    const cleanI2p = []
    for (const addr of rawList) {
      if (typeof addr !== 'string' || !B32_RE.test(addr)) {
        throw new TypeError('invite: invalid .b32.i2p address')
      }
      if (!cleanI2p.includes(addr)) cleanI2p.push(addr)
    }
    if (cleanI2p.length) {
      wire.i = cleanI2p
      hasEndpointOrRoom = true
    }
  }

  if (relays !== undefined && relays !== null) {
    if (!Array.isArray(relays) || relays.length > MAX_INVITE_RELAYS) {
      throw new TypeError(`invite: relays must be an array of at most ${MAX_INVITE_RELAYS} entries`)
    }
    const cleanRelays = []
    for (const r of relays) {
      const parsed = validateRelayInput(r, lan)
      if (!parsed) throw new TypeError('invite: invalid relay entry')
      cleanRelays.push(parsed.wire)
    }
    if (cleanRelays.length) {
      wire.l = cleanRelays
      hasEndpointOrRoom = true
    }
  }

  if (tunnel !== undefined && tunnel !== null) {
    const parsedTunnel = validateTunnelInput(tunnel, lan, false)
    if (!parsedTunnel) throw new TypeError('invite: invalid tunnel failover entry')
    wire.t = parsedTunnel.wire
    hasEndpointOrRoom = true
  }

  if (!hasEndpointOrRoom) {
    throw new TypeError('invite: at least one of room, peers, i2p, relays, or tunnel is required')
  }

  const encoded = INVITE_PREFIX + Buffer.from(JSON.stringify(wire), 'utf8').toString('base64url')
  if (encoded.length > MAX_INVITE_CHARS) {
    throw new RangeError(`invite: ticket exceeds ${MAX_INVITE_CHARS} chars (${encoded.length})`)
  }
  return encoded
}

export function decodeInvite(str, { compat, lan = false } = {}) {
  try {
    if (typeof str !== 'string') return null
    const trimmed = str.trim()
    if (trimmed.length === 0 || trimmed.length > MAX_INVITE_CHARS) return null
    if (!trimmed.startsWith(INVITE_PREFIX)) return null

    const body = trimmed.slice(INVITE_PREFIX.length)
    if (!B64U_RE.test(body)) return null
    const rawBuf = Buffer.from(body, 'base64url')
    if (rawBuf.length === 0 || rawBuf.toString('base64url') !== body) return null

    const obj = JSON.parse(rawBuf.toString('utf8'))
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || hasBadKeys(obj)) return null
    for (const k of Object.keys(obj)) {
      if (!ALLOWED_INVITE_WIRE_KEYS.has(k)) return null
    }
    if (obj.v !== 1) return null

    let room = null
    if (obj.r !== undefined) {
      if (typeof obj.r !== 'string' || !ROOM_RE.test(obj.r)) return null
      room = obj.r
    }

    let ticketCompat = null
    if (obj.c !== undefined) {
      if (typeof obj.c !== 'string' || !COMPAT_RE.test(obj.c)) return null
      if (compat && obj.c !== compat) return null
      ticketCompat = obj.c
    }

    const peers = []
    if (obj.p !== undefined) {
      if (!Array.isArray(obj.p) || obj.p.length > MAX_INVITE_PEERS) return null
      for (const p of obj.p) {
        const validAddr = validateHostPort(p, lan)
        if (!validAddr) return null
        if (!peers.includes(validAddr)) peers.push(validAddr)
      }
    }

    const i2p = []
    if (obj.i !== undefined) {
      if (!Array.isArray(obj.i) || obj.i.length > MAX_INVITE_I2P) return null
      for (const addr of obj.i) {
        if (typeof addr !== 'string' || !B32_RE.test(addr)) return null
        if (!i2p.includes(addr)) i2p.push(addr)
      }
    }

    const relays = []
    if (obj.l !== undefined) {
      if (!Array.isArray(obj.l) || obj.l.length > MAX_INVITE_RELAYS) return null
      for (const item of obj.l) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          for (const rk of Object.keys(item)) {
            if (!ALLOWED_RELAY_WIRE_KEYS.has(rk)) return null
          }
        }
        const parsed = validateRelayInput(item, lan)
        if (!parsed) return null
        relays.push(parsed.clean)
      }
    }

    let tunnel = null
    if (obj.t !== undefined) {
      const parsedTunnel = validateTunnelInput(obj.t, lan, true)
      if (!parsedTunnel) return null
      tunnel = parsedTunnel.clean
    }

    if (!room && peers.length === 0 && i2p.length === 0 && relays.length === 0 && !tunnel) return null

    const out = {
      v: 1,
      room,
      compat: ticketCompat,
      peers,
      i2p,
      relays,
    }
    if (tunnel) out.tunnel = tunnel
    return out
  } catch {
    return null
  }
}
