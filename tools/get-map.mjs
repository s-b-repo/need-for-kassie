#!/usr/bin/env node
// Downloads the map tiles (public/map/tiles.pack, about 150 MB, too big for git) from this repository's
// GitHub Release for the map pack in public/map/index.json, and checks them against tiles.pack.sha256.
// Needs nothing but Node, so it works the same on Linux, macOS and Windows. launch.mjs runs it when the map is missing.
//
//   node tools/get-map.mjs
//
// The map data is © OpenStreetMap contributors and others, under the Open Database Licence; see README.md.
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { open, readFile, rename, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

async function hashOf(file) {
  const h = createHash('sha256')
  for await (const part of createReadStream(file)) h.update(part)
  return h.digest('hex')
}
export async function getMap({ dir = fileURLToPath(new URL('../public/map/', import.meta.url)), base = `https://github.com/${process.env.NEED_FOR_KASSIE_REPO || 's-b-repo/need-for-kassie'}/releases/download`, say = console.error } = {}) {
  const { stamp } = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'))
  const want = (await readFile(path.join(dir, 'tiles.pack.sha256'), 'utf8')).trim().split(/\s+/)[0]
  const out = path.join(dir, 'tiles.pack'), part = out + '.part'
  if (existsSync(out) && (await hashOf(out)) === want) return say(`The map tiles for pack ${stamp} are already here.`)
  const url = `${base}/map-${stamp}/tiles.pack`
  say('Downloading the map (about 150 MB, only once) from ' + url)
  const res = await fetch(url)
  if (!res.ok) throw Error(`The map download failed: ${res.status} ${res.statusText}`)
  const total = Number(res.headers.get('content-length')) || 0, h = createHash('sha256')
  const file = await open(part, 'w')
  let got = 0, told = 0
  try {
    for await (const piece of res.body) {
      h.update(piece)
      await file.writeFile(piece)
      got += piece.length
      const tenth = total ? Math.floor((got / total) * 10) : 0
      if (tenth > told) say(`  ${(told = tenth) * 10} %`)
    }
    await file.close()
    if (h.digest('hex') !== want) throw Error('The downloaded map does not match public/map/tiles.pack.sha256.')
    await rename(part, out)
  } catch (e) {
    await file.close().catch(() => {})
    await rm(part, { force: true })
    throw e
  }
  say('Map ready.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  getMap().catch((e) => { console.error(e.message); process.exitCode = 1 })
