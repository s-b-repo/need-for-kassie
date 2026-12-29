import http from 'node:http'
import { readFile, open, stat, realpath } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'
import { resolve as resolvePath, sep as pathSep } from 'node:path'
import { gzipSync, gunzipSync } from 'node:zlib'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { Peer, addresses } from './peer.mjs'
import { MeshPeer, compatOf } from './net/bridge.mjs'
import { createCollector, check as checkReport, LIMITS as REPORT } from './tools/ad-collector.mjs'
import { checkVersion, createAdSource } from './online.mjs'
import { createMapSetup } from './tools/get-map.mjs'
import { openBrowser, openWindow, remember, running } from './open.mjs'

const ticket = randomBytes(24).toString('hex')
const PUBLIC_ROOT = realpathSync(fileURLToPath(new URL('public/', import.meta.url)))
const PUBLIC_PREFIX = PUBLIC_ROOT.endsWith(pathSep) ? PUBLIC_ROOT : PUBLIC_ROOT + pathSep
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
}
const BAD_WS_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const MAX_WS_CLIENTS = 16
const MAX_PACKED = 512
const UNCOMPRESSED_MIMES = new Set(['font/woff2', 'audio/ogg', 'image/webp', 'image/ktx2'])

const files = {
  html: 'text/html',
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  svg: 'image/svg+xml',
  json: 'application/json',
  bin: 'application/octet-stream',
  webp: 'image/webp',
  ktx2: 'image/ktx2', // GPU-compressed textures (Basis Universal), transcoded in a worker
  wasm: 'application/wasm', // the Basis transcoder
  ogg: 'audio/ogg',
  txt: 'text/plain', // the map pack's notices, linked from the README
}

// Resolve a static path strictly inside public/, rejecting lexical traversal and escaping symlinks.
async function resolvePublicFile(relPath) {
  if (typeof relPath !== 'string' || !relPath.startsWith('/') || relPath.includes('..') || relPath.includes('\\') || relPath.includes('\0')) {
    throw Error('Invalid static path')
  }
  const candidate = resolvePath(PUBLIC_ROOT, '.' + relPath)
  if (!candidate.startsWith(PUBLIC_PREFIX)) throw Error('Path escapes public root')
  const real = await realpath(candidate)
  if (!real.startsWith(PUBLIC_PREFIX)) throw Error('Symlink escapes public root')
  return real
}

const weakEtag = (stats) => `W/"${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}"`
function etagMatches(header, tag) {
  if (typeof header !== 'string' || !header) return false
  const norm = (s) => s.trim().replace(/^W\//, '')
  const want = norm(tag)
  return header.split(',').some((part) => {
    const p = part.trim()
    return p === '*' || norm(p) === want
  })
}

const isLoopbackAddress = (addr) => addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1'

// Code and styles compress about four to one. Map tiles are stored already gzipped as name.gz.
const packed = new Map()
function getPacked(key, raw) {
  let hit = packed.get(key)
  if (hit) {
    packed.delete(key)
    packed.set(key, hit)
    return hit
  }
  hit = gzipSync(raw)
  if (packed.size >= MAX_PACKED) packed.delete(packed.keys().next().value)
  packed.set(key, hit)
  return hit
}

// Street tiles live in one pack file. The index maps "x_y" to a byte range holding one gzip member.
// The building looks (looks.pack, public/looks.js) are packed the same way, one member a tile.
const atlases = {}
async function tile(key, name = 'tiles') {
  if (name !== 'tiles' && name !== 'looks') return null
  // A pack rebuilt while the launcher runs is picked up: both files' modification times are checked
  // on each request, and a change reopens them (the old handle closes once reads on it are done).
  const packFiles = await Promise.all([
    resolvePublicFile(`/map/${name}.idx.json`),
    resolvePublicFile(`/map/${name}.pack`),
  ])
  const when = (await Promise.all(packFiles.map((f) => stat(f)))).map((s) => s.mtimeMs).join(':')
  let held = atlases[name]
  if (held && held.when !== when) {
    const old = held.map
    setTimeout(() => old.then((m) => m.pack.close()).catch(() => {}), 10000)
    held = null
  }
  if (!held) {
    held = atlases[name] = {
      when,
      map: (async () => {
        const index = JSON.parse(await readFile(packFiles[0]))
        return { index, pack: await open(packFiles[1]) }
      })(),
    }
    // A pack being rebuilt can fail the first load. Forget it so a later request retries instead
    // of answering 204 for every tile until the server restarts.
    held.map.catch(() => {
      if (atlases[name] === held) atlases[name] = null
    })
  }
  const map = await held.map
  const range = map?.index[key]
  if (!range) return null
  const data = Buffer.alloc(range[1])
  const { bytesRead } = await map.pack.read(data, 0, range[1], range[0])
  if (bytesRead !== range[1]) throw Error('Incomplete map tile')
  return data
}
let address
// Online (online.mjs): the version check against the project's GitHub releases, and the paid adverts from
// cybersec.org.za. play.mjs fetches both and serves them here, so the page itself only ever talks to
// this address. --offline or KASSIE_OFFLINE=1 keeps the game off the internet altogether.
const online = !process.argv.includes('--offline') && !/^(1|true|yes|on)$/i.test(process.env.KASSIE_OFFLINE ?? '')
const own = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'))
let release = { version: own.version, state: online ? 'checking' : 'offline' }
checkVersion({ version: own.version, online }).then((r) => { release = r })
// A fresh copy has no map tiles yet: they are fetched and checked while the game is already open. The page
// shows how far it is (public/mapsetup.js), and a drive waits for it.
const mapSetup = createMapSetup({ online })
const advertyOn = existsSync(new URL('public/vendor/adverty/config.json', import.meta.url))
const adCsp = advertyOn ? ' https://adverty.com https://*.adverty.com' : ''
const adSource = createAdSource({ online })
// Advert views for the paid boards (public/adslots.js, tools/ad-collector.mjs), kept in data/ads. Made on
// the first report, so nothing is written until an advert is booked. Only the game's own page may send a
// report (the Origin check; adslots.js posts JSON, so the browser always sends its origin).
let adViews = null
const counter = () => (adViews ??= createCollector({ dir: fileURLToPath(new URL('data/ads/', import.meta.url)), key: process.env.KASSIE_ADS_KEY || null }))
const sendJson = (res, body) =>
  res
    .writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    .end(JSON.stringify(body))
function readBody(req, cap) {
  return new Promise((done) => {
    const parts = []
    let size = 0
    req.on('data', (c) => { size += c.length; if (size > cap) { req.destroy(); done(null) } else parts.push(c) })
    req.on('end', () => done(size > cap ? null : Buffer.concat(parts).toString('utf8')))
    req.on('error', () => done(null))
  })
}
const local = http.createServer(async (req, res) => {
  try {
    if (!isLoopbackAddress(req.socket?.remoteAddress)) throw Error()
    if (typeof req.url !== 'string' || /[\x00\\]|%2e|%2f|%5c|%00/i.test(req.url)) throw Error()
    const at = req.url.split('?')[0]
    if (at === '/version.json' || at === '/map-setup.json' || at.startsWith('/ads/')) {
      if (req.headers.host !== address || (req.method !== 'GET' && req.headers.origin !== 'http://' + address)) throw Error()
      if (at === '/version.json' && req.method === 'GET') return sendJson(res, release)
      // How far the map is; a POST tries again after a failure.
      if (at === '/map-setup.json') {
        if (req.method === 'POST') { mapSetup.start(); await null } else if (req.method !== 'GET') throw Error()
        return sendJson(res, mapSetup.status)
      }
      // The advert list: cybersec.org.za's, checked; without it the one shipped in public/assets.
      if (at === '/ads/sponsors.json' && req.method === 'GET') {
        const list = await adSource.sponsors()
        if (list) return sendJson(res, list)
        const shippedPath = await resolvePublicFile('/assets/sponsors.json').catch(() => null)
        const shipped = shippedPath ? await readFile(shippedPath, 'utf8').catch(() => '{"creatives":[]}') : '{"creatives":[]}'
        return res
          .writeHead(200, {
            ...SECURITY_HEADERS,
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          })
          .end(shipped)
      }
      const picture = at.match(/^\/ads\/([\w-]{1,64}\.webp)$/)
      if (picture && req.method === 'GET') {
        let bytes = await adSource.image(picture[1])
        if (!bytes) {
          const picPath = await resolvePublicFile('/assets/' + picture[1]).catch(() => null)
          if (picPath) bytes = await readFile(picPath).catch(() => null)
        }
        if (!bytes) throw Error()
        return res
          .writeHead(200, {
            ...SECURITY_HEADERS,
            'Content-Type': 'image/webp',
            'Cache-Control': 'no-store',
          })
          .end(bytes)
      }
      // A view report: counted here, and sent on to cybersec.org.za when its list asks for the counts.
      if (at === '/ads/impressions' && req.method === 'POST') {
        const text = await readBody(req, REPORT.bytes)
        let body = null
        try { body = JSON.parse(text) } catch {}
        const r = checkReport(body)
        if (!r || !counter().accept(body)) {
          return res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('not a report')
        }
        adSource.report({ v: 1, game: 'need-for-kassie', version: own.version, session: r.session, day: r.day, counts: r.counts })
        return res.writeHead(204, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' }).end()
      }
      if (counter().handle(req, res)) return
    }
    const [route, version] = req.url.split('?')
    const path = route === '/' ? '/index.html' : route
    const mime = files[path.split('.').pop()]
    const map = path.startsWith('/map/')
    if (
      req.headers.host !== address ||
      req.method !== 'GET' ||
      path.includes('..') ||
      // vendor/<id>/: optional ad-network SDKs (public/adnetwork.js), installed by hand and gitignored. Absent, they
      // return 204/404, and adnetwork.js stays off; never loaded without the player's consent.
      !/^\/(map\/(ground\/)?|assets\/(music\/|talk\/)?|vendor\/(anzu|gadsme|adverty|frameplay)\/((core|utils)\/)?)?[\w-]+(\.[\w-]+)*\.(html|js|woff2|css|svg|json|bin|webp|ktx2|wasm|ogg|txt)$/.test(path) ||
      !mime
    )
      throw Error()
    const zipped = /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
    const cacheControl = map && version ? 'private, max-age=604800, immutable' : 'private, no-cache'
    let data,
      encoded = false,
      etag = null
    const cell = path.match(/^\/map\/([tl])_(-?\d{1,5}_-?\d{1,5})\.(json|bin)$/)
    if (cell && (cell[1] === 't') === (cell[3] === 'json')) {
      // l_x_y.bin: a tile's building looks. They are optional, so a missing looks.pack answers 204.
      data = cell[1] === 'l' ? await tile(cell[2], 'looks').catch(() => null) : await tile(cell[2])
      if (!data) return res.writeHead(204, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' }).end()
      encoded = zipped
      if (!zipped) data = gunzipSync(data)
    } else if (map) {
      // Optional parts of a map pack (satellite ground, landmark heights) answer "nothing here" when absent.
      const realPath = await resolvePublicFile(path).catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e)))
      if (!realPath) return res.writeHead(204, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' }).end()
      const stats = await stat(realPath)
      if (!stats.isFile()) throw Error()
      etag = weakEtag(stats)
      if (etagMatches(req.headers['if-none-match'], etag)) {
        return res.writeHead(304, { ...SECURITY_HEADERS, ETag: etag, 'Cache-Control': cacheControl, Vary: 'Accept-Encoding' }).end()
      }
      data = await readFile(realPath)
      // The elevation grid is large and only ever travels over loopback, so it is sent as it is.
      if (zipped && data.length > 512 && mime !== files.bin && !UNCOMPRESSED_MIMES.has(mime)) {
        data = getPacked(path + ':' + data.length + ':' + stats.mtimeMs, data)
        encoded = true
      }
    } else {
      // Stat before reading: a same-length in-place edit between the two would otherwise pin a
      // stale gzip member under the new timestamp. Statting first makes the cache self-correcting.
      // A GPU-compressed atlas is optional (tools/ktx2.sh makes them; textures.js falls back to the .webp).
      // The ad network's settings file is optional too: without it (the usual case) the answer is "nothing here", not an error.
      const optional = path.endsWith('.ktx2') || /^\/vendor\/(anzu|gadsme|adverty|frameplay)\/(anzu|config)\.json$/.test(path)
      const realPath = await resolvePublicFile(path).catch((e) => (e.code === 'ENOENT' && optional ? null : Promise.reject(e)))
      if (!realPath) return res.writeHead(204, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' }).end()
      const stats = await stat(realPath)
      if (!stats.isFile()) throw Error()
      etag = weakEtag(stats)
      if (etagMatches(req.headers['if-none-match'], etag)) {
        return res.writeHead(304, { ...SECURITY_HEADERS, ETag: etag, 'Cache-Control': cacheControl, Vary: 'Accept-Encoding' }).end()
      }
      const { mtimeMs } = stats
      data = await readFile(realPath)
      if (zipped && !UNCOMPRESSED_MIMES.has(mime) && data.length > 512) {
        data = getPacked(path + ':' + data.length + ':' + mtimeMs, data)
        encoded = true
      }
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': mime,
      ...(encoded ? { 'Content-Encoding': 'gzip' } : {}),
      ...(etag ? { ETag: etag } : {}),
      Vary: 'Accept-Encoding',
      'Cache-Control': cacheControl,
      'Content-Security-Policy':
        // WebAssembly may be compiled, for Rapier physics; 'wasm-unsafe-eval' allows no JavaScript eval.
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:" +
        adCsp +
        "; connect-src 'self' ws://" +
        address +
        adCsp +
        "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
    })
    res.end(data)
  } catch {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store' }).end()
  }
})
const ws = new WebSocketServer({ noServer: true, maxPayload: 2048 })
// Online worlds (net/, NETWORK.md): players only of this game version and map pack meet. Under
// --offline, clearnet WAN/DHT joins stay disabled while LAN Wi-Fi and loopback I2P Only remain available on consent.
let meshCompat = null
try { meshCompat = compatOf(new URL('./', import.meta.url)) } catch {}
local.on('upgrade', (req, socket, head) => {
  if (
    !isLoopbackAddress(req.socket?.remoteAddress) ||
    ws.clients.size >= MAX_WS_CLIENTS ||
    req.headers.host !== address ||
    req.headers.origin !== 'http://' + address ||
    req.url !== '/' + ticket
  )
    return socket.destroy()
  ws.handleUpgrade(req, socket, head, (w) => {
    const p = new Peer((msg) => {
      // Avoid replaying stale positions after a local renderer stall. Keep finish and control events.
      if (msg.type === 'state' && !msg.done && w.bufferedAmount > 2048) return
      if (w.readyState === 1) w.send(JSON.stringify(msg))
    })
    const m = meshCompat
      ? new MeshPeer(
          (msg) => {
            // Other players' cars come 10-20 times a second; a stalled page skips some rather than queue them.
            if (msg.type === 'mesh-car' && w.bufferedAmount > 4096) return
            if (w.readyState === 1) w.send(JSON.stringify(msg))
          },
          { compat: meshCompat, offlineOnly: !online },
        )
      : null
    let tokens = 240
    let lastRefill = Date.now()
    w.on('close', () => {
      p.stop()
      m?.stop()
    })
    w.on('error', () => w.terminate())
    w.on('message', (raw) => {
      const now = Date.now()
      tokens = Math.min(240, tokens + ((now - lastRefill) / 1000) * 120)
      lastRefill = now
      if (tokens < 1) return w.terminate()
      tokens--
      try {
        const msg = JSON.parse(raw)
        if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string' || msg.type.length > 48) {
          return w.terminate()
        }
        for (const k of Object.keys(msg)) {
          if (BAD_WS_KEYS.has(k)) return w.terminate()
        }
        if (msg.type.startsWith('mesh-')) {
          if (m) m.command(msg)
          else w.send(JSON.stringify({ type: 'mesh-error', message: 'Online worlds are off in this build or with --offline.' }))
        } else p.command(msg)
      } catch {
        w.terminate()
      }
    })
    w.send(JSON.stringify({ type: 'addresses', ips: addresses() }))
  })
})
// A stable origin keeps the garage save across launches.
let port = 42770
local.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < 42780) listen(++port)
  else if (e.code === 'EADDRINUSE') {
    console.error('The game is already running too many times: ports 42770 to 42780 on this machine are all in use. Close the other windows of the game and start it again.')
    process.exit(1)
  }
  else throw e
})
function listen(n) {
  local.listen(n, '127.0.0.1')
}
local.on('listening', () => {
  mapSetup.start()
  address = '127.0.0.1:' + port
  const url = 'http://' + address + '/#' + ticket
  console.log('Need for Kassie • local game service\n' + url + '\nCtrl+C to shut down')
  if (process.argv.includes('--no-open')) return
  remember(url)
  if (process.argv.includes('--window')) openWindow(url, { closed: () => process.exit() })
  else openBrowser(url)
})
// Started twice: show the game that is already running, on the address that holds the garage save.
const already = process.argv.includes('--no-open') ? null : await running()
if (already) {
  console.log('Need for Kassie is already running. Opening it again.')
  if (process.argv.includes('--window')) openWindow(already)
  else openBrowser(already)
} else listen(port)
