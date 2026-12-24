#!/usr/bin/env node
// Sets up the map tiles (public/map/tiles.pack, about 150 MB, too big for git) in a fresh copy of the game.
// They come from this repository's GitHub Release for the map pack in public/map/index.json and are checked
// against tiles.pack.sha256. Needs nothing but Node, so it works the same on Linux, macOS and Windows.
//
//   node tools/get-map.mjs         by hand; play.mjs does the same by itself while the game is open
//
//   getMap({ dir, base, say, onProgress, wait })   one full set-up. A dropped line is tried again, and a
//                                  download that was cut off goes on where it stopped, also on the next start
//   mapWhole(dir)                  true when tiles.pack is there and as long as its index says
//   createMapSetup({ dir, online, get })  ->  { status, start() }   what play.mjs answers on /map-setup.json:
//                                  status = { state: 'ready' | 'building' | 'checking' | 'failed' | 'offline', done (0-1), error }
//
// The map data is © OpenStreetMap contributors and others, under the Open Database Licence; see README.md.
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { open, readFile, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const DIR = fileURLToPath(new URL('../public/map/', import.meta.url))
const TRIES = 5, STALL = 30000

async function hashOf(file) {
  const h = createHash('sha256')
  for await (const part of createReadStream(file)) h.update(part)
  return h.digest('hex')
}
const sizeOf = (file) => stat(file).then((s) => s.size, () => 0)

export async function mapWhole(dir = DIR) {
  const size = await sizeOf(path.join(dir, 'tiles.pack'))
  if (!size) return false
  try {
    let end = 0
    for (const [at, length] of Object.values(JSON.parse(await readFile(path.join(dir, 'tiles.idx.json'), 'utf8')))) end = Math.max(end, at + length)
    return size === end
  } catch { return false }
}

// One go at the download, from where the last one stopped. A refusal that trying again cannot mend is `final`.
async function pull(url, part, onProgress, stall) {
  const have = await sizeOf(part)
  const abort = new AbortController()
  let timer
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => abort.abort(Error('The connection went quiet.')), stall) }
  let file
  try {
    alive()
    const res = await fetch(url, { signal: abort.signal, headers: have ? { Range: `bytes=${have}-` } : {} })
    if (res.status === 416) { await res.body?.cancel(); return } // all of it is here: the check decides
    if (!res.ok) throw Object.assign(Error(`The map download failed: ${res.status} ${res.statusText}`), { final: res.status < 500 && res.status !== 408 && res.status !== 429 })
    const on = res.status === 206 && res.headers.get('content-range')?.startsWith(`bytes ${have}-`)
    let got = on ? have : 0
    const length = Number(res.headers.get('content-length')) || 0, total = length ? got + length : 0
    file = await open(part, on ? 'a' : 'w')
    for await (const piece of res.body) {
      alive()
      await file.writeFile(piece)
      got += piece.length
      if (total) onProgress(got / total)
    }
    if (total && got < total) throw Error('The map download was cut off.')
  } finally {
    clearTimeout(timer)
    await file?.close()
  }
}

export async function getMap({ dir = DIR, base = `https://github.com/${process.env.NEED_FOR_KASSIE_REPO || 's-b-repo/need-for-kassie'}/releases/download`, say = console.error, onProgress = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), stall = STALL } = {}) {
  const { stamp } = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'))
  const want = (await readFile(path.join(dir, 'tiles.pack.sha256'), 'utf8')).trim().split(/\s+/)[0]
  // The stamp is in the name, so an update never goes on with half of an older map.
  const out = path.join(dir, 'tiles.pack'), part = `${out}.${stamp}.part`
  if (existsSync(out) && (await hashOf(out)) === want) return say(`The map tiles for pack ${stamp} are already here.`)
  const url = `${base}/map-${stamp}/tiles.pack`
  say('Building the map (about 150 MB, only once) from ' + url)
  let told = 0
  const progress = (f) => {
    onProgress(f)
    const tenth = Math.floor(f * 10)
    if (tenth > told) say(`  ${(told = tenth) * 10} %`)
  }
  for (let i = 1; ; i++) {
    try { await pull(url, part, progress, stall); break } catch (e) {
      const local = /^E(NOSPC|ACCES|PERM|ROFS)$/.test(e.code)
      if (local) throw Error(e.code === 'ENOSPC' ? 'The disk is full. The map needs about 150 MB.' : 'The game folder cannot be written to. Move the game to a folder of your own.')
      if (e.final || i >= TRIES) throw e.final || /^The /.test(e.message) ? e : Error('The map could not be downloaded. Check the internet connection.')
      say(`  The connection dropped. Trying again (${i} of ${TRIES - 1})…`)
      await wait(1000 * 2 ** i)
    }
  }
  onProgress(1)
  if ((await hashOf(part)) !== want) {
    await rm(part, { force: true })
    throw Error('The downloaded map does not match public/map/tiles.pack.sha256.')
  }
  await rename(part, out)
  say('Map ready.')
}

export function createMapSetup({ dir = DIR, online = true, get = getMap, whole = mapWhole, say = console.error } = {}) {
  const status = { state: 'checking', done: 0, error: null }
  let work = null
  const run = async () => {
    Object.assign(status, { state: 'checking', done: 0, error: null })
    if (await whole(dir)) return void Object.assign(status, { state: 'ready', done: 1 })
    if (!online) {
      say('The map is missing. Start once without --offline to build it.')
      return void Object.assign(status, { state: 'offline', error: 'The map is not built yet. Start the game once with internet, without --offline.' })
    }
    status.state = 'building'
    try {
      await get({ dir, say, onProgress: (f) => (status.done = f) })
      Object.assign(status, { state: 'ready', done: 1 })
    } catch (e) {
      say(e.message)
      Object.assign(status, { state: 'failed', error: e.message })
    }
  }
  // Asked again while it works, it is the same work; after a failure it is a new try.
  return { status, start: () => (work ??= run().finally(() => (work = null))) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  getMap().catch((e) => { console.error(e.message); process.exitCode = 1 })
