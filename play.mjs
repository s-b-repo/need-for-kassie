import http from 'node:http'
import { readFile, open, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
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
// Code and styles compress about four to one. Map tiles are stored already gzipped as name.gz.
const packed = new Map()
// Street tiles live in one pack file. The index maps "x_y" to a byte range holding one gzip member.
// The building looks (looks.pack, public/looks.js) are packed the same way, one member a tile.
const atlases = {}
async function tile(key, name = 'tiles') {
  // A pack rebuilt while the launcher runs is picked up: both files' modification times are checked
  // on each request, and a change reopens them (the old handle closes once reads on it are done).
  const files = [`public/map/${name}.idx.json`, `public/map/${name}.pack`].map((f) => new URL(f, import.meta.url))
  const when = (await Promise.all(files.map((f) => stat(f)))).map((s) => s.mtimeMs).join(':')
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
        const index = JSON.parse(await readFile(files[0]))
        return { index, pack: await open(files[1]) }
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
const sendJson = (res, body) => res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(body))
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
        const shipped = await readFile(new URL('public/assets/sponsors.json', import.meta.url), 'utf8').catch(() => '{"creatives":[]}')
        return res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(shipped)
      }
      const picture = at.match(/^\/ads\/([\w-]{1,64}\.webp)$/)
      if (picture && req.method === 'GET') {
        const bytes = (await adSource.image(picture[1])) ?? (await readFile(new URL('public/assets/' + picture[1], import.meta.url)).catch(() => null))
        if (!bytes) throw Error()
        return res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(bytes)
      }
      // A view report: counted here, and sent on to cybersec.org.za when its list asks for the counts.
      if (at === '/ads/impressions' && req.method === 'POST') {
        const text = await readBody(req, REPORT.bytes)
        let body = null
        try { body = JSON.parse(text) } catch {}
        const r = checkReport(body)
        if (!r || !counter().accept(body)) return res.writeHead(400, { 'Content-Type': 'text/plain' }).end('not a report')
        adSource.report({ v: 1, game: 'need-for-kassie', version: own.version, session: r.session, day: r.day, counts: r.counts })
        return res.writeHead(204).end()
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
    let data,
      encoded = false
    const cell = path.match(/^\/map\/([tl])_(-?\d{1,5}_-?\d{1,5})\.(json|bin)$/)
    if (cell && (cell[1] === 't') === (cell[3] === 'json')) {
      // l_x_y.bin: a tile's building looks. They are optional, so a missing looks.pack answers 204.
      data = cell[1] === 'l' ? await tile(cell[2], 'looks').catch(() => null) : await tile(cell[2])
      if (!data) return res.writeHead(204, { 'Cache-Control': 'no-store' }).end()
      encoded = zipped
      if (!zipped) data = gunzipSync(data)
    } else if (map) {
      // Optional parts of a map pack (satellite ground, landmark heights) answer "nothing here" when absent.
      data = await readFile(new URL('public' + path, import.meta.url)).catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e)))
      if (!data) return res.writeHead(204, { 'Cache-Control': 'no-store' }).end()
      // The elevation grid is large and only ever travels over loopback, so it is sent as it is.
      if (zipped && data.length > 1400 && mime !== files.bin && mime !== files.webp) {
        data = gzipSync(data)
        encoded = true
      }
    } else {
      // Stat before reading: a same-length in-place edit between the two would otherwise pin a
      // stale gzip member under the new timestamp. Statting first makes the cache self-correcting.
      // A GPU-compressed atlas is optional (tools/ktx2.sh makes them; textures.js falls back to the .webp).
      // The ad network's settings file is optional too: without it (the usual case) the answer is "nothing here", not an error.
      const optional = path.endsWith('.ktx2') || /^\/vendor\/(anzu|gadsme|adverty|frameplay)\/(anzu|config)\.json$/.test(path)
      const stats = await stat(new URL('public' + path, import.meta.url)).catch((e) => (e.code === 'ENOENT' && optional ? null : Promise.reject(e)))
      if (!stats) return res.writeHead(204, { 'Cache-Control': 'no-store' }).end()
      const { mtimeMs } = stats
      data = await readFile(new URL('public' + path, import.meta.url))
      if (zipped && mime !== 'font/woff2' && mime !== 'audio/ogg' && data.length > 1400) {
        const key = path + ':' + data.length + ':' + mtimeMs
        if (!packed.has(key)) packed.set(key, gzipSync(data))
        data = packed.get(key)
        encoded = true
      }
    }
    res.writeHead(200, {
      'Content-Type': mime,
      ...(encoded ? { 'Content-Encoding': 'gzip' } : {}),
      Vary: 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': map && version ? 'private, max-age=604800, immutable' : 'no-store',
      'Content-Security-Policy':
        // WebAssembly may be compiled, for Rapier physics; 'wasm-unsafe-eval' allows no JavaScript eval.
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:" +
        adCsp +
        "; connect-src 'self' ws://" +
        address +
        adCsp +
        "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
      'Referrer-Policy': 'no-referrer',
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
const ws = new WebSocketServer({ noServer: true, maxPayload: 2048 })
// Online worlds (net/, NETWORK.md): players only of this game version and map pack meet. Never under
// --offline, and the bridge itself starts nothing until the page sends the player's consent.
let meshCompat = null
if (online) try { meshCompat = compatOf(new URL('./', import.meta.url)) } catch {}
local.on('upgrade', (req, socket, head) => {
  if (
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
          { compat: meshCompat },
        )
      : null
    w.on('close', () => {
      p.stop()
      m?.stop()
    })
    w.on('error', () => w.terminate())
    w.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw)
        if (typeof msg?.type === 'string' && msg.type.startsWith('mesh-')) {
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
