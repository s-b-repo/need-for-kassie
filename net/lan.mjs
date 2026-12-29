// Zero-config UDPv4 LAN peer discovery (multicast + local subnet broadcast fallback).
//
// Two PCs on the same Wi-Fi / hotspot discover each other in < 200 ms with zero internet/DHT wait.
// Security invariants:
//   - STRICTLY local-subnet only: packets from non-RFC1918/non-link-local sources are rejected
//     (loopback 127.0.0.0/8 allowed only when allowLoopback: true for unit tests).
//   - WAN net/addr.mjs isPublic() is NEVER relaxed; DHT, PEX, and I2P still refuse private IPs.
//   - Every LAN beacon must carry a real Ed25519 + Proof-of-Work signed peer record matching our
//     exact compat string (`checkRecord(..., { compat, lan: true, difficulty })`).
//   - Discovered UDP target IP is ALWAYS pinned to the packet's actual `rinfo.address` (never an
//     attacker-chosen IP inside the JSON), preventing LAN reflection/spoofing.
//   - Room isolation: every beacon carries `roomHash`; `peers(room)` returns ONLY peers in that room,
//     while `rooms()` lets the Lobby UI list nearby LAN lobbies for one-click Join.
import dgram from 'node:dgram'
import { networkInterfaces } from 'node:os'
import { createHash } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { checkRecord, MAX_PLAYERS } from './records.mjs'
import { sanitizeText, hasUnsafeKey } from './protocol.mjs'

export const LAN_MCAST = '239.255.77.77'
export const LAN_PORT = 42779
export const LAN_MAGIC = 'nfk-lan-1'
export const MAX_LAN_BEACON = 768
export const MAX_LAN_PEERS = 64
export const LAN_TTL_MS = 12_000
export const LAN_BEACON_MS = 2_500

const HEX16 = /^[0-9a-f]{16}$/
const ROOM_RE = /^[A-Z0-9]{4,12}$/
const MODE_RE = /^[a-z0-9_-]{1,20}$/

const toInt = (ip) => ip.split('.').reduce((n, o) => ((n << 8) | Number(o)) >>> 0, 0)
const fromInt = (n) => `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`

export function isLocalLanIp(ip, { allowLoopback = false } = {}) {
  if (!isIPv4(ip)) return false
  const n = toInt(ip)
  const a = (n >>> 24) & 255
  const b = (n >>> 16) & 255
  if (a === 10) return true // 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12
  if (a === 192 && b === 168) return true // 192.168.0.0/16
  if (a === 169 && b === 254) return true // 169.254.0.0/16 link-local
  if (allowLoopback && a === 127) return true // 127.0.0.0/8 (tests)
  return false
}

export function localInterfaces() {
  const out = []
  try {
    for (const list of Object.values(networkInterfaces())) {
      for (const n of list ?? []) {
        if (n.family !== 'IPv4' || n.internal || !isLocalLanIp(n.address)) continue
        let broadcast = '255.255.255.255'
        if (isIPv4(n.netmask)) {
          const ipInt = toInt(n.address), maskInt = toInt(n.netmask)
          broadcast = fromInt((ipInt | (~maskInt >>> 0)) >>> 0)
        }
        out.push({ address: n.address, netmask: n.netmask ?? '255.255.255.0', broadcast })
      }
    }
  } catch {}
  return out
}

export function roomHashOf(compat, room = null) {
  const clean = typeof room === 'string' && ROOM_RE.test(room.toUpperCase()) ? room.toUpperCase() : null
  const tag = clean ? `room|${clean}` : 'lobby'
  return createHash('sha1').update(`nfk-mesh-1|${compat}|${tag}`).digest('hex').slice(0, 16)
}

export function encodeLanBeacon({ compat, room = null, hostPort, world = null, players = 1, maxPlayers = MAX_PLAYERS, mode = 'roam', label = '', rec }) {
  const cleanRoom = typeof room === 'string' && ROOM_RE.test(room.toUpperCase()) ? room.toUpperCase() : null
  const payload = {
    v: 1,
    magic: LAN_MAGIC,
    compat,
    roomHash: roomHashOf(compat, cleanRoom),
    ...(cleanRoom ? { room: cleanRoom } : {}),
    hostPort,
    world: typeof world === 'string' && HEX16.test(world) ? world : null,
    players: Math.max(0, Math.min(MAX_PLAYERS, Number(players) || 0)),
    maxPlayers: Math.max(1, Math.min(MAX_PLAYERS, Number(maxPlayers) || MAX_PLAYERS)),
    mode: typeof mode === 'string' && MODE_RE.test(mode) ? mode : 'roam',
    ...(label ? { label: sanitizeText(label, 24) } : {}),
    rec,
  }
  const buf = Buffer.from(JSON.stringify(payload), 'utf8')
  if (buf.length > MAX_LAN_BEACON) throw new RangeError('lan: beacon exceeds MAX_LAN_BEACON')
  return buf
}

export function encodeLanProbe(compat) {
  return Buffer.from(JSON.stringify({ v: 1, magic: LAN_MAGIC, probe: true, compat }), 'utf8')
}

export function decodeLanPacket(buf, rinfo, { compat, allowLoopback = false, difficulty, now = Date.now } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length < 2 || buf.length > MAX_LAN_BEACON) return null
  if (!rinfo || !isLocalLanIp(rinfo.address, { allowLoopback })) return null
  let obj
  try { obj = JSON.parse(buf.toString('utf8')) } catch { return null }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || hasUnsafeKey(obj)) return null
  if (obj.v !== 1 || obj.magic !== LAN_MAGIC || obj.compat !== compat) return null

  if (obj.probe === true) return { kind: 'probe', address: rinfo.address, port: rinfo.port }

  if (!Number.isInteger(obj.hostPort) || obj.hostPort < 1 || obj.hostPort > 65535) return null
  if (typeof obj.roomHash !== 'string' || !HEX16.test(obj.roomHash)) return null
  const room = obj.room !== undefined ? (typeof obj.room === 'string' && ROOM_RE.test(obj.room) ? obj.room : null) : null
  if (obj.room !== undefined && !room) return null
  if (room && roomHashOf(compat, room) !== obj.roomHash) return null
  if (!room && roomHashOf(compat, null) !== obj.roomHash) return null

  const world = obj.world === null ? null : (typeof obj.world === 'string' && HEX16.test(obj.world) ? obj.world : undefined)
  if (world === undefined) return null
  if (!Number.isInteger(obj.players) || obj.players < 0 || obj.players > MAX_PLAYERS) return null
  const maxPlayers = Number.isInteger(obj.maxPlayers) && obj.maxPlayers >= 1 && obj.maxPlayers <= MAX_PLAYERS ? obj.maxPlayers : MAX_PLAYERS
  const mode = typeof obj.mode === 'string' && MODE_RE.test(obj.mode) ? obj.mode : 'roam'
  const label = typeof obj.label === 'string' ? sanitizeText(obj.label, 24) : ''

  // Cryptographically verify Ed25519 signature + PoW on the sender's record (lan: true permits local IPs).
  const rec = checkRecord(obj.rec, { compat, lan: true, now, difficulty })
  if (!rec) return null

  // Pin target address strictly to actual packet source IP + declared mesh UDP port (never untrusted IPs).
  const target = `${rinfo.address}:${obj.hostPort}`
  return {
    kind: 'beacon',
    id: rec.id,
    address: rinfo.address,
    port: obj.hostPort,
    target,
    room,
    roomHash: obj.roomHash,
    world,
    players: obj.players,
    maxPlayers,
    mode,
    label,
    rec,
    signed: obj.rec,
  }
}

function makeBucket(rate, burst, now) {
  let tokens = burst, at = now()
  return () => {
    const t = now()
    tokens = Math.min(burst, tokens + ((t - at) / 1000) * rate)
    at = t
    if (tokens < 1) return false
    tokens--
    return true
  }
}

export function createLanDiscovery({
  compat,
  selfId = null,
  getBeacon = null,
  port = LAN_PORT,
  multicast = LAN_MCAST,
  allowLoopback = false,
  broadcast = true,
  difficulty,
  now = Date.now,
  onPeer = null,
  socketFactory = null,
} = {}) {
  if (typeof compat !== 'string' || !compat) throw new TypeError('lan: compat is required')

  let sock = null
  let timer = null
  let running = false
  let boundPort = port
  const found = new Map() // peerId -> { ...decoded, seen }
  const limits = new Map() // ip -> bucket

  function allowIp(ip) {
    let b = limits.get(ip)
    if (!b) {
      if (limits.size >= 256) limits.delete(limits.keys().next().value)
      limits.set(ip, (b = makeBucket(2, 6, now)))
    }
    return b()
  }

  function prune() {
    const t = now()
    for (const [id, entry] of found) {
      if (t - entry.seen > LAN_TTL_MS) found.delete(id)
    }
  }

  function sendPacket(buf, targetHost = null, targetPort = boundPort) {
    if (!sock || !running) return
    if (targetHost) {
      try { sock.send(buf, targetPort, targetHost, () => {}) } catch {}
      return
    }
    try { sock.send(buf, boundPort, multicast, () => {}) } catch {}
    if (allowLoopback) {
      try { sock.send(buf, boundPort, '127.0.0.1', () => {}) } catch {}
    }
    if (broadcast) {
      const sent = new Set()
      for (const iface of localInterfaces()) {
        if (sent.has(iface.broadcast)) continue
        sent.add(iface.broadcast)
        try { sock.send(buf, boundPort, iface.broadcast, () => {}) } catch {}
      }
      if (!sent.size && !allowLoopback) {
        try { sock.send(buf, boundPort, '255.255.255.255', () => {}) } catch {}
      }
    }
  }

  function announceNow(targetHost = null, targetPort = boundPort) {
    if (!running || typeof getBeacon !== 'function') return false
    const info = getBeacon()
    if (!info || !info.rec || !info.hostPort) return false
    try {
      const pkt = encodeLanBeacon({ compat, ...info })
      sendPacket(pkt, targetHost, targetPort)
      return true
    } catch {
      return false
    }
  }

  function handleMessage(buf, rinfo) {
    if (!running) return
    if (!rinfo || !isLocalLanIp(rinfo.address, { allowLoopback })) return
    if (!allowIp(rinfo.address)) return
    const decoded = decodeLanPacket(buf, rinfo, { compat, allowLoopback, difficulty, now })
    if (!decoded) return
    if (decoded.kind === 'probe') {
      announceNow(rinfo.address, rinfo.port)
      return
    }
    const myId = typeof selfId === 'function' ? selfId() : selfId
    if (myId && decoded.id === myId) return
    prune()
    if (!found.has(decoded.id) && found.size >= MAX_LAN_PEERS) {
      found.delete(found.keys().next().value)
    }
    const entry = { ...decoded, seen: now() }
    found.set(decoded.id, entry)
    try { onPeer?.(entry) } catch {}
  }

  function start() {
    if (running) return Promise.resolve({ ok: true, port: boundPort })
    return new Promise((resolve) => {
      try {
        const s = socketFactory ? socketFactory() : dgram.createSocket({ type: 'udp4', reuseAddr: true })
        sock = s
        s.on('error', () => {
          // Graceful degradation when multicast/port is restricted: never disturb multiplayer.
          if (!running) {
            try { s.close() } catch {}
            if (sock === s) sock = null
            resolve({ ok: false, port: null })
          }
        })
        s.on('message', handleMessage)
        s.bind(port, allowLoopback ? '127.0.0.1' : undefined, () => {
          running = true
          try { boundPort = s.address()?.port ?? port } catch { boundPort = port }
          try { s.setBroadcast?.(true) } catch {}
          try { s.setMulticastTTL?.(1) } catch {}
          try { s.setMulticastLoopback?.(!!allowLoopback) } catch {}
          if (!allowLoopback) {
            try { s.addMembership?.(multicast) } catch {}
          }
          timer = setInterval(() => {
            prune()
            announceNow()
          }, LAN_BEACON_MS)
          timer.unref?.()
          probe()
          announceNow()
          resolve({ ok: true, port: boundPort })
        })
      } catch {
        sock = null
        running = false
        resolve({ ok: false, port: null })
      }
    })
  }

  function probe() {
    if (!running) return false
    sendPacket(encodeLanProbe(compat))
    return true
  }

  function peers(room = undefined) {
    prune()
    const wantHash = room === undefined ? null : roomHashOf(compat, room)
    const out = []
    for (const e of found.values()) {
      if (wantHash && e.roomHash !== wantHash) continue
      out.push({
        id: e.id,
        address: e.address,
        port: e.port,
        target: e.target,
        room: e.room,
        roomHash: e.roomHash,
        world: e.world,
        players: e.players,
        maxPlayers: e.maxPlayers,
        mode: e.mode,
        label: e.label,
        signed: e.signed,
        seen: e.seen,
      })
    }
    return out
  }

  function rooms() {
    prune()
    const byWorld = new Map()
    for (const e of found.values()) {
      const k = (e.room ?? '') + ':' + (e.world ?? e.id)
      const prev = byWorld.get(k)
      if (!prev || e.players > prev.players || e.seen > prev.seen) {
        byWorld.set(k, {
          world: e.world,
          room: e.room,
          roomHash: e.roomHash,
          players: Math.max(1, e.players),
          maxPlayers: e.maxPlayers,
          mode: e.mode,
          label: e.label || (e.room ? `Room ${e.room}` : 'Local Gauteng'),
          hostAddr: e.target,
          peerId: e.id,
          seen: e.seen,
        })
      }
    }
    return [...byWorld.values()].sort((a, b) => b.players - a.players || b.seen - a.seen)
  }

  function stop() {
    running = false
    if (timer) { clearInterval(timer); timer = null }
    const s = sock
    sock = null
    if (s) {
      try { s.removeAllListeners?.('message') } catch {}
      try { s.removeAllListeners?.('error') } catch {}
      try { s.close?.() } catch {}
    }
    found.clear()
    limits.clear()
  }

  return {
    start,
    stop,
    probe,
    announceNow,
    peers,
    rooms,
    handleMessage, // exposed for deterministic unit tests
    get running() { return running },
    get port() { return boundPort },
  }
}
