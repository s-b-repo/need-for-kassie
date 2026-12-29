// Cloudflare Quick Tunnel P2P Failover transport (zero new npm deps — uses existing `ws`
// plus Node's built-in node:http, node:child_process, node:crypto, node:fs).
//
// Used ONLY as a last-resort failover when direct UDP, hole-punching, Onion Relay, and I2P
// fail to connect peers from a Universal Invite Ticket (`nfk1:...`).
//
// Security properties:
//   - Local WS bridge binds strictly to 127.0.0.1:0 (never 0.0.0.0).
//   - Requires a 24-hex (96-bit) capability token (?t=<token>, constant-time checked) on /nfk-p2p
//     so internet scanners hitting the Quick Tunnel URL cannot attach.
//   - Strictly allowlists https://<label>.trycloudflare.com (rejecting HTTP, arbitrary hosts,
//     embedded credentials, ports, paths, queries, and SSRF targets; local 127.0.0.1 URLs are
//     accepted ONLY when allowLocalUrl: true in unit tests / explicit LAN mode).
//   - Carries opaque end-to-end encrypted Mesh session.mjs frames unchanged so Cloudflare's edge
//     cannot read or forge gameplay traffic.
//   - Enforces maxPeers, maxFrameBytes, per-connection token-bucket rate limiting, and guaranteed
//     SIGTERM -> SIGKILL child cleanup on stop() and process exit.
import http from 'node:http'
import { spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { accessSync, constants as fsConstants, statSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { WebSocket, WebSocketServer } from 'ws'
import { createNativeCloudflared } from './cfnative.mjs'

export const TRYCLOUDFLARE_RE = /^https:\/\/[a-z0-9](?:[a-z0-9-]{2,78}[a-z0-9])?\.trycloudflare\.com$/i
export const TUNNEL_ENGINES = Object.freeze(['auto', 'native', 'binary'])
export const TUNNEL_PATH = '/nfk-p2p'
export const TUNNEL_TOKEN_RE = /^[0-9a-f]{12,64}$/i
export const DEFAULT_MAX_PEERS = 64
export const DEFAULT_MAX_FRAME_BYTES = 2048
export const DEFAULT_RATE_PER_SEC = 60
export const DEFAULT_BURST = 120
export const DEFAULT_STARTUP_TIMEOUT_MS = 20_000

const PEER_ID_RE = /^[0-9a-f]{64}$/i
const LOCAL_TUNNEL_URL_RE = /^(?:http|ws):\/\/127\.0\.0\.1:(\d{1,5})$/
const TRYCF_FIND_RE = /https:\/\/[a-z0-9](?:[a-z0-9-]{2,78}[a-z0-9])?\.trycloudflare\.com(?=$|[\s|"'<>])/i
const LOCAL_FIND_RE = /http:\/\/127\.0\.0\.1:\d{1,5}(?=$|[\s|"'<>])/
const CTRL_OR_SPACE_RE = /[\s\x00-\x1f\x7f]/
const MAX_OUTPUT_BUF = 16_384

export function isValidTunnelUrl(url, { allowLocalUrl = false } = {}) {
  if (typeof url !== 'string' || url.length === 0 || url.length > 128 || CTRL_OR_SPACE_RE.test(url)) {
    return false
  }
  if (TRYCLOUDFLARE_RE.test(url)) {
    try {
      const u = new URL(url)
      return (
        u.protocol === 'https:' &&
        u.username === '' &&
        u.password === '' &&
        u.port === '' &&
        u.pathname === '/' &&
        u.search === '' &&
        u.hash === '' &&
        u.hostname.toLowerCase().endsWith('.trycloudflare.com')
      )
    } catch {
      return false
    }
  }
  if (allowLocalUrl) {
    const m = LOCAL_TUNNEL_URL_RE.exec(url)
    if (!m) return false
    const port = Number(m[1])
    return Number.isInteger(port) && port >= 1 && port <= 65535
  }
  return false
}

export function toWssUrl(httpsUrl, { allowLocalUrl = false, token } = {}) {
  if (!isValidTunnelUrl(httpsUrl, { allowLocalUrl })) {
    throw new TypeError('tunnel: invalid tunnel URL')
  }
  if (token !== undefined && token !== null) {
    if (typeof token !== 'string' || !TUNNEL_TOKEN_RE.test(token)) {
      throw new TypeError('tunnel: invalid tunnel token')
    }
  }
  const lower = httpsUrl.toLowerCase()
  let base
  if (lower.startsWith('https://')) {
    base = 'wss://' + lower.slice('https://'.length) + TUNNEL_PATH
  } else if (lower.startsWith('http://')) {
    base = 'ws://' + lower.slice('http://'.length) + TUNNEL_PATH
  } else {
    base = lower + TUNNEL_PATH
  }
  return token ? `${base}?t=${token.toLowerCase()}` : base
}

function isExecutableFile(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0 || /[\x00-\x1f\x7f]/.test(filePath)) return false
  try {
    const st = statSync(filePath)
    if (!st.isFile()) return false
    accessSync(filePath, process.platform === 'win32' ? fsConstants.F_OK : fsConstants.X_OK)
    return true
  } catch {
    return false
  }
}

export function findCloudflared(opts = {}) {
  const env = opts.env ?? process.env
  const cwd = typeof opts.cwd === 'string' && opts.cwd.length > 0 ? opts.cwd : process.cwd()
  const names = process.platform === 'win32' ? ['cloudflared.exe', 'cloudflared'] : ['cloudflared']
  const candidates = []

  if (typeof opts.bin === 'string' && opts.bin.trim()) {
    candidates.push(resolve(cwd, opts.bin.trim()))
  }
  if (typeof env?.NFK_CLOUDFLARED === 'string' && env.NFK_CLOUDFLARED.trim()) {
    candidates.push(resolve(cwd, env.NFK_CLOUDFLARED.trim()))
  }
  for (const name of names) {
    candidates.push(resolve(cwd, '.bin', name))
  }
  const pathVar = typeof env?.PATH === 'string' ? env.PATH : ''
  if (pathVar) {
    for (const dir of pathVar.split(delimiter)) {
      if (!dir) continue
      for (const name of names) candidates.push(join(dir, name))
    }
  }

  for (const cand of candidates) {
    if (isExecutableFile(cand)) return cand
  }
  return null
}

function safeTokenEqual(provided, expectedBuf) {
  if (typeof provided !== 'string' || !TUNNEL_TOKEN_RE.test(provided)) return false
  const a = Buffer.from(provided.toLowerCase(), 'utf8')
  if (a.length !== expectedBuf.length) return false
  return timingSafeEqual(a, expectedBuf)
}

function makeBucket(ratePerSec, burst, now) {
  let tokens = burst
  let at = now()
  return () => {
    const t = now()
    if (t > at) {
      tokens = Math.min(burst, tokens + ((t - at) / 1000) * ratePerSec)
      at = t
    }
    if (tokens < 1) return false
    tokens -= 1
    return true
  }
}

function toBuffer(data) {
  if (Buffer.isBuffer(data)) return data
  if (data instanceof Uint8Array) return Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  if (data instanceof ArrayBuffer) return Buffer.from(data)
  if (Array.isArray(data)) return Buffer.concat(data.map((c) => (Buffer.isBuffer(c) ? c : Buffer.from(c))))
  if (typeof data === 'string') return Buffer.from(data, 'utf8')
  return null
}

export function createTunnelHost({
  onFrame,
  onPeerOpen,
  onPeerClose,
  onExit,
  peerId = null,
  token = null,
  engine = 'auto',
  maxPeers = DEFAULT_MAX_PEERS,
  maxFrameBytes = DEFAULT_MAX_FRAME_BYTES,
  ratePerSec = DEFAULT_RATE_PER_SEC,
  burst = DEFAULT_BURST,
  startupTimeoutMs = DEFAULT_STARTUP_TIMEOUT_MS,
  killGraceMs = 1500,
  cloudflaredBin = null,
  spawnImpl = null,
  nativeOpts = null,
  allowLocalUrl = false,
  cwd,
  env,
  now = Date.now,
} = {}) {
  if (peerId !== null && (typeof peerId !== 'string' || !PEER_ID_RE.test(peerId))) {
    throw new TypeError('tunnel: invalid peerId')
  }
  const cleanEngine = TUNNEL_ENGINES.includes(engine) ? engine : 'auto'
  const hostToken =
    token !== null && token !== undefined
      ? (() => {
          if (typeof token !== 'string' || !TUNNEL_TOKEN_RE.test(token)) throw new TypeError('tunnel: invalid token')
          return token.toLowerCase()
        })()
      : randomBytes(12).toString('hex')
  const tokenBuf = Buffer.from(hostToken, 'utf8')
  const peerCap = Number.isInteger(maxPeers) && maxPeers >= 1 && maxPeers <= 512 ? maxPeers : DEFAULT_MAX_PEERS
  const frameCap = Number.isInteger(maxFrameBytes) && maxFrameBytes >= 64 && maxFrameBytes <= 65_536 ? maxFrameBytes : DEFAULT_MAX_FRAME_BYTES
  const rate = Number.isFinite(ratePerSec) && ratePerSec > 0 ? ratePerSec : DEFAULT_RATE_PER_SEC
  const burstCap = Number.isFinite(burst) && burst >= 1 ? burst : DEFAULT_BURST
  const startupTimeout = Number.isInteger(startupTimeoutMs) && startupTimeoutMs >= 50 && startupTimeoutMs <= 60_000 ? startupTimeoutMs : DEFAULT_STARTUP_TIMEOUT_MS
  const graceMs = Number.isInteger(killGraceMs) && killGraceMs >= 20 && killGraceMs <= 10_000 ? killGraceMs : 1500

  let status = 'off'
  let running = false
  let activeEngine = null
  let tunnelUrl = null
  let tunnelWssUrl = null
  let localPort = null
  let localUrl = null
  let server = null
  let wss = null
  let child = null
  let nativeClient = null
  let nextConnId = 0
  let framesSent = 0
  let framesReceived = 0
  let rejected = 0
  let rateLimited = 0
  let stopPromise = null
  let startAbort = null
  const conns = new Map() // connId -> { ws, allow, closed }

  function killChildForceSync() {
    const proc = child
    if (!proc) return
    try { proc.kill('SIGTERM') } catch {}
    try { proc.kill('SIGKILL') } catch {}
  }

  let exitHookInstalled = false
  function installExitHook() {
    if (exitHookInstalled) return
    exitHookInstalled = true
    process.once('exit', killChildForceSync)
  }
  function removeExitHook() {
    if (!exitHookInstalled) return
    exitHookInstalled = false
    process.removeListener('exit', killChildForceSync)
  }

  function closeServerAndSockets() {
    for (const [cid, entry] of conns) {
      entry.closed = true
      try { entry.ws.close(1001, 'host-closing') } catch {}
      try { entry.ws.terminate() } catch {}
      conns.delete(cid)
    }
    const w = wss
    wss = null
    if (w) {
      try { w.close() } catch {}
    }
    const s = server
    server = null
    if (s) {
      try { s.closeAllConnections?.() } catch {}
      try { s.close() } catch {}
    }
    localPort = null
    localUrl = null
  }

  function stopChild() {
    const proc = child
    child = null
    removeExitHook()
    if (!proc) return Promise.resolve()
    return new Promise((resolveDone) => {
      let finished = false
      const done = () => {
        if (finished) return
        finished = true
        clearTimeout(killTimer)
        clearTimeout(hardTimer)
        resolveDone()
      }
      proc.once?.('exit', done)
      proc.once?.('close', done)
      try {
        proc.kill?.('SIGTERM')
      } catch {
        done()
        return
      }
      const killTimer = setTimeout(() => {
        try { proc.kill?.('SIGKILL') } catch {}
      }, graceMs)
      killTimer.unref?.()
      const hardTimer = setTimeout(done, graceMs + 500)
      hardTimer.unref?.()
    })
  }

  function setupLocalServer() {
    return new Promise((resolveBind, rejectBind) => {
      const srv = http.createServer((req, res) => {
        res.writeHead(404, {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        })
        res.end('Not Found\n')
      })

      const wsSrv = new WebSocketServer({ noServer: true, maxPayload: frameCap })

      srv.on('upgrade', (req, socket, head) => {
        let parsed
        try {
          parsed = new URL(req.url ?? '/', 'http://127.0.0.1')
        } catch {
          rejected++
          socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n')
          socket.destroy()
          return
        }
        if (parsed.pathname !== TUNNEL_PATH) {
          rejected++
          socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n')
          socket.destroy()
          return
        }
        if (wsSrv.clients.size >= peerCap + 32) {
          rejected++
          socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n')
          socket.destroy()
          return
        }
        const providedToken = parsed.searchParams.get('t')
        const tokenOk = safeTokenEqual(providedToken, tokenBuf)

        wsSrv.handleUpgrade(req, socket, head, (ws) => {
          if (!tokenOk) {
            rejected++
            try { ws.close(4403, 'invalid-token') } catch {}
            const t = setTimeout(() => { try { ws.terminate() } catch {} }, 250)
            t.unref?.()
            return
          }
          if (conns.size >= peerCap) {
            rejected++
            try { ws.close(1013, 'max-peers') } catch {}
            const t = setTimeout(() => { try { ws.terminate() } catch {} }, 250)
            t.unref?.()
            return
          }

          const connId = `t-${++nextConnId}`
          const entry = { ws, allow: makeBucket(rate, burstCap, now), closed: false }
          conns.set(connId, entry)
          try { onPeerOpen?.(connId) } catch {}

          const cleanup = () => {
            if (entry.closed) return
            entry.closed = true
            conns.delete(connId)
            try { onPeerClose?.(connId) } catch {}
          }

          ws.on('message', (raw) => {
            if (entry.closed) return
            const buf = toBuffer(raw)
            if (!buf || buf.length === 0) {
              rejected++
              return
            }
            if (buf.length > frameCap) {
              rejected++
              try { ws.close(1009, 'frame-too-large') } catch {}
              return
            }
            if (!entry.allow()) {
              rateLimited++
              rejected++
              return
            }
            framesReceived++
            try { onFrame?.(buf, connId) } catch {}
          })
          ws.on('close', cleanup)
          ws.on('error', () => {
            rejected++
            cleanup()
          })
        })
      })

      srv.once('error', rejectBind)
      srv.listen(0, '127.0.0.1', () => {
        const addr = srv.address()
        server = srv
        wss = wsSrv
        localPort = addr.port
        localUrl = `http://127.0.0.1:${localPort}`
        resolveBind({ port: localPort, url: localUrl })
      })
    })
  }

  async function startNative() {
    status = 'starting'
    tunnelUrl = null
    tunnelWssUrl = null
    activeEngine = 'native'
    try {
      await setupLocalServer()
    } catch (err) {
      closeServerAndSockets()
      status = 'failed'
      activeEngine = null
      return { ok: false, reason: 'bind-failed', message: String(err?.message ?? err), engine: 'native' }
    }
    const nc = createNativeCloudflared({
      localPort,
      localHost: '127.0.0.1',
      allowLocalUrl,
      startupTimeoutMs: startupTimeout,
      ...(nativeOpts && typeof nativeOpts === 'object' ? nativeOpts : {}),
      onExit: (code, signal) => {
        if (nativeClient === nc && running) {
          running = false
          status = 'disconnected'
          nativeClient = null
          closeServerAndSockets()
          try { onExit?.(code, signal) } catch {}
        }
      },
    })
    nativeClient = nc
    const res = await nc.start()
    if (nativeClient !== nc) {
      await nc.stop()
      return { ok: false, reason: 'stopped', engine: 'native' }
    }
    if (!res?.ok || !isValidTunnelUrl(res.url, { allowLocalUrl })) {
      nativeClient = null
      await nc.stop()
      closeServerAndSockets()
      status = 'failed'
      running = false
      activeEngine = null
      return {
        ok: false,
        reason: res?.reason ?? 'native-start-failed',
        message: res?.message ?? 'Native Cloudflare Quick Tunnel failed to start.',
        engine: 'native',
      }
    }
    tunnelUrl = res.url.toLowerCase()
    tunnelWssUrl = toWssUrl(tunnelUrl, { allowLocalUrl })
    status = 'ready'
    running = true
    return {
      ok: true,
      engine: 'native',
      url: tunnelUrl,
      wssUrl: tunnelWssUrl,
      token: hostToken,
      localPort,
      localUrl,
      location: res.location ?? null,
    }
  }

  async function start() {
    if (running && tunnelUrl) {
      return { ok: true, engine: activeEngine, url: tunnelUrl, wssUrl: tunnelWssUrl, token: hostToken, localPort, localUrl }
    }
    if (stopPromise) await stopPromise

    if (cleanEngine === 'native') {
      return startNative()
    }

    const useSpawn = spawnImpl ?? spawn
    let binPath = null
    if (spawnImpl) {
      binPath = typeof cloudflaredBin === 'string' && cloudflaredBin.trim() ? cloudflaredBin.trim() : 'cloudflared'
    } else {
      binPath = findCloudflared({ bin: cloudflaredBin, cwd, env })
      if (!binPath) {
        // Hybrid auto-engine: when no external `cloudflared` binary is installed (and the caller did not
        // force binary-only mode, explicit cloudflaredBin path, or isolated empty-PATH probe), use our
        // built-in pure Node.js native Quick Tunnel port automatically with zero external downloads!
        const isolatedEmptyPath = env !== undefined && env?.PATH === '' && !nativeOpts
        if (cleanEngine === 'auto' && !cloudflaredBin && !isolatedEmptyPath) {
          return startNative()
        }
        status = 'unavailable'
        running = false
        activeEngine = null
        return {
          ok: false,
          reason: 'missing-cloudflared',
          hint: 'Install cloudflared or set NFK_CLOUDFLARED to enable Cloudflare Quick Tunnel failover.',
        }
      }
    }

    activeEngine = 'binary'
    status = 'starting'
    tunnelUrl = null
    tunnelWssUrl = null

    try {
      await setupLocalServer()
    } catch (err) {
      closeServerAndSockets()
      status = 'failed'
      return { ok: false, reason: 'bind-failed', message: String(err?.message ?? err) }
    }

    const args = ['tunnel', '--no-autoupdate', '--url', localUrl]
    let proc
    try {
      proc = useSpawn(binPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        ...(env ? { env } : {}),
      })
    } catch (err) {
      closeServerAndSockets()
      status = 'failed'
      return { ok: false, reason: 'spawn-failed', message: String(err?.message ?? err) }
    }

    child = proc
    installExitHook()

    return new Promise((resolveStart) => {
      let settled = false
      let outTail = ''
      let errTail = ''

      const finish = (res) => {
        if (settled) return
        settled = true
        startAbort = null
        clearTimeout(timer)
        resolveStart(res)
      }

      startAbort = () => {
        finish({ ok: false, reason: 'stopped' })
      }

      const failStart = async (reason) => {
        if (settled) return
        status = 'failed'
        running = false
        await stopChild()
        closeServerAndSockets()
        finish({ ok: false, reason })
      }

      const timer = setTimeout(() => {
        failStart('startup-timeout')
      }, startupTimeout)
      timer.unref?.()

      const scanText = (chunk, isErr) => {
        if (settled) return
        const str = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
        let tail = (isErr ? errTail : outTail) + str
        if (tail.length > MAX_OUTPUT_BUF) tail = tail.slice(-MAX_OUTPUT_BUF)
        if (isErr) errTail = tail
        else outTail = tail

        let match = TRYCF_FIND_RE.exec(tail)?.[0] ?? null
        if (!match && allowLocalUrl) {
          match = LOCAL_FIND_RE.exec(tail)?.[0] ?? null
        }
        if (match && isValidTunnelUrl(match, { allowLocalUrl })) {
          const norm = match.toLowerCase()
          tunnelUrl = norm
          tunnelWssUrl = toWssUrl(norm, { allowLocalUrl })
          status = 'ready'
          running = true
          finish({ ok: true, url: tunnelUrl, wssUrl: tunnelWssUrl, token: hostToken, localPort, localUrl })
        }
      }

      proc.stdout?.on?.('data', (c) => scanText(c, false))
      proc.stderr?.on?.('data', (c) => scanText(c, true))
      proc.once?.('error', () => {
        if (!settled) failStart('spawn-error')
      })
      proc.once?.('exit', (code, signal) => {
        if (!settled) {
          failStart('process-exited')
        } else if (running) {
          running = false
          status = 'disconnected'
          child = null
          removeExitHook()
          closeServerAndSockets()
          try { onExit?.(code, signal) } catch {}
        }
      })
    })
  }

  function stop() {
    if (stopPromise) return stopPromise
    stopPromise = (async () => {
      running = false
      status = 'stopped'
      activeEngine = null
      if (startAbort) startAbort()
      const nc = nativeClient
      nativeClient = null
      if (nc) {
        try { await nc.stop() } catch {}
      }
      closeServerAndSockets()
      await stopChild()
      tunnelUrl = null
      tunnelWssUrl = null
      stopPromise = null
    })()
    return stopPromise
  }

  function send(connId, buf) {
    const entry = conns.get(connId)
    if (!entry || entry.closed || entry.ws.readyState !== WebSocket.OPEN) return false
    const frame = toBuffer(buf)
    if (!frame || frame.length === 0 || frame.length > frameCap) {
      rejected++
      return false
    }
    try {
      entry.ws.send(frame, { binary: true })
      framesSent++
      return true
    } catch {
      return false
    }
  }

  function broadcast(buf, excludeConnId = null) {
    const frame = toBuffer(buf)
    if (!frame || frame.length === 0 || frame.length > frameCap) {
      rejected++
      return 0
    }
    let count = 0
    for (const [cid, entry] of conns) {
      if (cid === excludeConnId || entry.closed || entry.ws.readyState !== WebSocket.OPEN) continue
      try {
        entry.ws.send(frame, { binary: true })
        framesSent++
        count++
      } catch {}
    }
    return count
  }

  function peers() {
    return [...conns.keys()]
  }

  function stats() {
    return {
      engine: activeEngine,
      status,
      running,
      url: tunnelUrl,
      wssUrl: tunnelWssUrl,
      localPort,
      peerId: peerId ? peerId.toLowerCase() : null,
      peers: conns.size,
      maxPeers: peerCap,
      framesSent,
      framesReceived,
      rejected,
      rateLimited,
    }
  }

  return {
    get engine() { return activeEngine },
    get url() { return tunnelUrl },
    get wssUrl() { return tunnelWssUrl },
    get localUrl() { return localUrl },
    get localPort() { return localPort },
    get token() { return hostToken },
    get peerId() { return peerId ? peerId.toLowerCase() : null },
    get status() { return status },
    get running() { return running },
    start,
    stop,
    send,
    broadcast,
    peers,
    stats,
  }
}

export function createTunnelClient({
  url,
  token,
  onFrame,
  onClose,
  onError,
  maxFrameBytes = DEFAULT_MAX_FRAME_BYTES,
  connectTimeoutMs = 10_000,
  allowLocalUrl = false,
  WebSocketImpl = WebSocket,
} = {}) {
  if (!isValidTunnelUrl(url, { allowLocalUrl })) {
    throw new TypeError('tunnel: invalid tunnel URL')
  }
  if (typeof token !== 'string' || !TUNNEL_TOKEN_RE.test(token)) {
    throw new TypeError('tunnel: invalid tunnel token')
  }
  const normalizedUrl = url.toLowerCase()
  const normToken = token.toLowerCase()
  const wssBase = toWssUrl(normalizedUrl, { allowLocalUrl })
  const dialUrl = toWssUrl(normalizedUrl, { allowLocalUrl, token: normToken })
  const frameCap = Number.isInteger(maxFrameBytes) && maxFrameBytes >= 64 && maxFrameBytes <= 65_536 ? maxFrameBytes : DEFAULT_MAX_FRAME_BYTES
  const timeout = Number.isInteger(connectTimeoutMs) && connectTimeoutMs >= 50 && connectTimeoutMs <= 60_000 ? connectTimeoutMs : 10_000

  let ws = null
  let connected = false
  let closed = false

  function open() {
    if (connected && ws) return Promise.resolve({ ok: true, url: normalizedUrl, wssUrl: wssBase })
    closed = false

    return new Promise((resolveOpen) => {
      let settled = false
      const finish = (res) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolveOpen(res)
      }

      const timer = setTimeout(() => {
        try { ws?.terminate?.() } catch {}
        connected = false
        finish({ ok: false, reason: 'timeout' })
      }, timeout)
      timer.unref?.()

      let sock
      try {
        sock = new WebSocketImpl(dialUrl, { maxPayload: frameCap, handshakeTimeout: timeout })
      } catch (err) {
        finish({ ok: false, reason: 'connect-failed', message: String(err?.message ?? err) })
        return
      }
      ws = sock

      const onOpen = () => {
        if (closed) {
          try { sock.close?.(1000, 'closed') } catch {}
          return finish({ ok: false, reason: 'closed' })
        }
        connected = true
        finish({ ok: true, url: normalizedUrl, wssUrl: wssBase })
      }
      const onMsg = (raw) => {
        const buf = toBuffer(raw)
        if (!buf || buf.length === 0 || buf.length > frameCap) return
        try { onFrame?.(buf) } catch {}
      }
      const onErr = (err) => {
        try { onError?.(err) } catch {}
        if (!settled) {
          connected = false
          finish({ ok: false, reason: 'error', message: String(err?.message ?? err) })
        }
      }
      const onCls = (code, reasonBuf) => {
        connected = false
        if (ws === sock) ws = null
        const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString('utf8') : String(reasonBuf ?? '')
        if (!settled) finish({ ok: false, reason: 'closed', code })
        try { onClose?.(code, reason) } catch {}
      }

      sock.on?.('open', onOpen)
      sock.on?.('message', onMsg)
      sock.on?.('error', onErr)
      sock.on?.('close', onCls)
    })
  }

  function send(buf) {
    if (!connected || !ws || ws.readyState !== 1) return false
    const frame = toBuffer(buf)
    if (!frame || frame.length === 0 || frame.length > frameCap) return false
    try {
      ws.send(frame, { binary: true })
      return true
    } catch {
      return false
    }
  }

  function close(code = 1000, reason = 'client-close') {
    closed = true
    connected = false
    const s = ws
    ws = null
    if (!s) return
    try { s.close?.(code, reason) } catch {}
    try { s.terminate?.() } catch {}
  }

  return {
    open,
    send,
    close,
    get connected() { return connected },
    get url() { return normalizedUrl },
    get wssUrl() { return wssBase },
  }
}
