// Building looks (public/looks.js, public/map/looks.pack from data/audit/scripts/looks-build.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, openSync, readSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { LOOKS, SIGNS, SIGN_WORDS, decode, style, height, shopfront } from '../public/looks.js'
import { tile, manifest } from './tiles.mjs'
import { projection } from '../public/geo.js'

const L = Object.fromEntries(LOOKS.map((c, i) => [c, i]))
const dir = new URL('../public/map/', import.meta.url)
const built = existsSync(new URL('looks.json', dir))

test('the lists: small indices, a generic trade word for every sign kind', () => {
  assert.ok(LOOKS.length < 256 && SIGNS.length < 256)
  assert.equal(new Set(LOOKS).size, LOOKS.length)
  assert.equal(new Set(SIGNS).size, SIGNS.length)
  assert.equal(SIGN_WORDS.length, SIGNS.length)
  assert.equal(LOOKS[0], 'keep')
  assert.equal(SIGNS[0], '')
  // Trade words only: no business names, no brands.
  for (const w of SIGN_WORDS.slice(1)) assert.match(w, /^[A-Z ]{3,14}$/)
})

test('decode: a tile entry round-trips; a wrong length is refused', () => {
  const bytes = new Uint8Array([3, 0, 0, 0, L.shack, 0, L.shop, 1, L.house, 0])
  const d = decode(bytes)
  assert.equal(d.count, 3)
  assert.deepEqual([...d.looks], [L.shack, L.shop, L.house])
  assert.deepEqual([...d.signs], [0, 1, 0])
  assert.equal(decode(bytes.subarray(0, 8)), null)
  assert.equal(decode(null), null)
})

test('styles: every look maps onto a style city.js draws now', () => {
  assert.equal(style(L.keep), -1)
  assert.equal(style(L.shack), 4)
  assert.equal(style(L.backyard), 4)
  assert.equal(style(L.house), 0)
  assert.equal(style(L.tower), 5)
  assert.equal(style(L.warehouse), 3)
  for (let i = 0; i < LOOKS.length; i++) assert.ok(style(i) >= -1 && style(i) <= 6, LOOKS[i])
  assert.ok(shopfront(L.shop) && shopfront(L.mixed) && shopfront(L.mall))
  assert.ok(!shopfront(L.house) && !shopfront(L.shack))
})

test('heights: a shack is a shack high, mapped heights stay unless absurd', () => {
  for (const seed of [0, 0.5, 1]) {
    const h = height(L.shack, 7.5, { seed })
    assert.ok(h >= 2.2 && h <= 2.9, `shack ${h}`)
    assert.ok(height(L.shack, 1.1, { seed }) >= 2.2)
    const t = height(L.township, 6, { seed })
    assert.ok(t >= 2.6 && t <= 3.6, `matchbox house ${t}`)
  }
  assert.equal(height(L.house, 6.5), 6.5, 'in range: kept')
  assert.equal(height(L.house, 12, { tagged: true }), 12, 'a mapped tall house is kept')
  assert.ok(height(L.house, 333, { tagged: true }) <= 9, 'the audit\'s 333 m house')
  assert.equal(height(L.flats, 80), 80, 'flats have no top')
  assert.equal(height(L.keep, 41), 41)
  assert.equal(height(L.house, 14, { seed: 0.3 }), height(L.house, 14, { seed: 0.3 }), 'the same every time')
})

// The built pack: it must belong to this map pack, and the places everyone knows must look right.
const proj = projection(manifest.projection)
function looksAround(lat, lon, r = 150) {
  const meta = JSON.parse(readFileSync(new URL('looks.json', dir)))
  const idx = JSON.parse(readFileSync(new URL('looks.idx.json', dir)))
  const fd = openSync(new URL('looks.pack', dir))
  const [x, z] = proj.world(lat, lon), T = manifest.tile, out = {}
  for (let tx = Math.floor((x - r) / T); tx <= Math.floor((x + r) / T); tx++)
    for (let ty = Math.floor((-z - r) / T); ty <= Math.floor((-z + r) / T); ty++) {
      const t = tile(tx, ty), range = idx[tx + '_' + ty]
      if (!t) continue
      const buf = Buffer.alloc(range[1])
      readSync(fd, buf, 0, range[1], range[0])
      const d = decode(gunzipSync(buf))
      assert.equal(d.count, (t.b ?? []).length, `tile ${tx}_${ty}: one look per building`)
      ;(t.b ?? []).forEach((b, k) => {
        const f = b[5]
        let cx = 0, cz = 0
        for (let i = 0; i < f.length; i += 2) { cx += tx * T + f[i] / 10; cz += -(ty * T + f[i + 1] / 10) }
        cx /= f.length / 2; cz /= f.length / 2
        if (Math.hypot(cx - x, cz - z) <= r) out[LOOKS[d.looks[k]]] = (out[LOOKS[d.looks[k]]] ?? 0) + 1
      })
    }
  return { meta, out, total: Object.values(out).reduce((a, b) => a + b, 0) }
}
const share = (o, total, ...looks) => looks.reduce((a, l) => a + (o[l] ?? 0), 0) / total

test('the pack belongs to this map pack and covers every tile', { skip: !built && 'looks.pack not built' }, () => {
  const meta = JSON.parse(readFileSync(new URL('looks.json', dir)))
  const idx = JSON.parse(readFileSync(new URL('looks.idx.json', dir)))
  assert.equal(meta.stamp, manifest.stamp, 'rerun data/audit/scripts/looks-build.mjs after a pack rebuild')
  assert.equal(Object.keys(idx).length, manifest.tiles)
  // world.js busts caches with version: it must change whenever the pack's bytes do.
  const sha = createHash('sha1').update(readFileSync(new URL('looks.pack', dir))).digest('hex').slice(0, 12)
  assert.equal(meta.version, sha, 'looks.json version is not looks.pack\'s hash: rerun looks-build.mjs')
})

test('known places look like themselves', { skip: !built && 'looks.pack not built' }, () => {
  // Diepsloot's informal half: shacks.
  let { out, total } = looksAround(-25.925, 28.012)
  assert.ok(share(out, total, 'shack', 'backyard') > 0.5, JSON.stringify(out))
  // Soweto's matchbox streets: township houses with backyard rooms, few shacks out front.
  ;({ out, total } = looksAround(-26.238, 27.908))
  assert.ok(share(out, total, 'township', 'house', 'backyard', 'outbuilding') > 0.75, JSON.stringify(out))
  // A northern suburb (Sandhurst): houses and outbuildings, never a shack.
  ;({ out, total } = looksAround(-26.110, 28.040))
  assert.equal(out.shack ?? 0, 0, JSON.stringify(out))
  assert.ok(share(out, total, 'house', 'outbuilding') > 0.7, JSON.stringify(out))
  // Joburg's CBD: shops under flats and offices, and towers.
  ;({ out, total } = looksAround(-26.205, 28.044))
  assert.ok(share(out, total, 'mixed', 'shop', 'office', 'tower', 'flats') > 0.6, JSON.stringify(out))
  assert.equal(out.shack ?? 0, 0, JSON.stringify(out))
})

test('fetchLooks: the right tile, checked against its building count', async () => {
  const body = new Uint8Array([2, 0, 0, 0, L.shack, 0, L.shop, 3])
  const asked = []
  const get = async (url) => { asked.push(url); return { status: 200, arrayBuffer: async () => body.buffer } }
  const { fetchLooks } = await import('../public/looks.js')
  assert.equal((await fetchLooks(-12, 34, 2, get)).looks[1], L.shop)
  assert.equal(asked[0], '/map/l_-12_34.bin')
  assert.equal(await fetchLooks(-12, 34, 5, get), null, 'another pack\'s looks')
  assert.equal(await fetchLooks(0, 0, 2, async () => ({ status: 204 })), null)
  assert.equal(await fetchLooks(0, 0, 2, async () => { throw Error('offline') }), null)
})
