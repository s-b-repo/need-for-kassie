// Reads street tiles straight from the pack, as the launcher does.
import { readFileSync, openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
const dir = new URL('../public/map/', import.meta.url)
export const manifest = JSON.parse(readFileSync(new URL('index.json', dir)))
const index = JSON.parse(readFileSync(new URL('tiles.idx.json', dir)))
const pack = openSync(new URL('tiles.pack', dir))
export function tile(tx, ty) {
  const range = index[tx + '_' + ty]
  if (!range) return null
  const data = Buffer.alloc(range[1])
  readSync(pack, data, 0, range[1], range[0])
  return JSON.parse(gunzipSync(data))
}
export function load(city, tx, ty, radius = 2) {
  for (let x = tx - radius; x <= tx + radius; x++) for (let y = ty - radius; y <= ty + radius; y++) city.add(x, y, tile(x, y))
}
