import http from 'node:http'
import { readFile, open, stat } from 'node:fs/promises'
import { gzipSync, gunzipSync } from 'node:zlib'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { Peer, addresses } from './peer.mjs'
import { createCollector } from './tools/ad-collector.mjs'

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
// Advert views for the paid boards (public/adslots.js, tools/ad-collector.mjs), kept in data/ads. Made on
// the first report, so nothing is written until sponsors.json books an advert. Only the game's own page
// may send a report (the Origin check; adslots.js posts JSON, so the browser always sends its origin).
let adViews = null
const local = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/ads/')) {
      if (req.headers.host !== address || (req.method !== 'GET' && req.headers.origin !== 'http://' + address)) throw Error()
      adViews ??= createCollector({ dir: fileURLToPath(new URL('data/ads/', import.meta.url)), key: process.env.KASSIE_ADS_KEY || null })
      if (adViews.handle(req, res)) return
    }
    const [route, version] = req.url.split('?')
    const path = route === '/' ? '/index.html' : route
    const mime = files[path.split('.').pop()]
    const map = path.startsWith('/map/')
    if (
      req.headers.host !== address ||
      req.method !== 'GET' ||
      path.includes('..') ||
      !/^\/(map\/(ground\/)?|assets\/(music\/)?)?[\w-]+(\.[\w-]+)*\.(html|js|woff2|css|svg|json|bin|webp|ogg|txt)$/.test(path) ||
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
      const { mtimeMs } = await stat(new URL('public' + path, import.meta.url))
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
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' ws://" +
        address +
        "; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      'Referrer-Policy': 'no-referrer',
    })
    res.end(data)
  } catch {
    res.writeHead(404).end()
  }
})
const ws = new WebSocketServer({ noServer: true, maxPayload: 2048 })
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
    w.on('close', () => p.stop())
    w.on('error', () => w.terminate())
    w.on('message', (raw) => {
      try {
        p.command(JSON.parse(raw))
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
  else throw e
})
function listen(n) {
  local.listen(n, '127.0.0.1')
}
local.on('listening', () => {
  address = '127.0.0.1:' + port
  const url = 'http://' + address + '/#' + ticket
  console.log('Need for Kassie • local game service\n' + url + '\nCtrl+C to shut down')
  if (process.argv.includes('--no-open')) return
  if (process.argv.includes('--window')) {
    // Fallback without the bundled desktop runtime: a chromeless app window with its own profile.
    const profile = (process.env.XDG_DATA_HOME || process.env.HOME + '/.local/share') + '/need-for-kassie/window'
    const engines = ['chromium', 'chromium-browser', 'google-chrome', 'brave-browser']
    const start = (i) => {
      if (i === engines.length) return spawn('xdg-open', [url], { stdio: 'ignore' }).on('error', () => {})
      const child = spawn(engines[i], ['--app=' + url, '--user-data-dir=' + profile, '--no-first-run'], {
        stdio: 'ignore',
      })
      child.on('error', () => start(i + 1))
      // Only a clean exit closes the service. A crashed engine falls through to the next one and,
      // after all of them, to the default browser, instead of killing the game silently.
      child.on('exit', (code) => (code === 0 ? process.exit() : start(i + 1)))
    }
    return start(0)
  }
  spawn('xdg-open', [url], { stdio: 'ignore' }).on('error', () => {})
})
listen(port)
