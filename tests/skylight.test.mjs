// skylight.js (real Gauteng skies as sky light) and post.js's film look.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { HDRLoader } from '../public/vendor-render.js'
import { SKIES, CLIP, skyFor, prepare } from '../public/skylight.js'
import { filmLook, lookTable } from '../public/post.js'

const assets = new URL('../public/assets/', import.meta.url)

test('the sky for each hour and weather: dawn to night in clear weather, overcast and mist when the weather says', () => {
  assert.equal(skyFor(3), 'preller_drive')
  assert.equal(skyFor(6), 'zwartkops_start_morning')
  assert.equal(skyFor(9), 'zwartkops_straight_morning')
  assert.equal(skyFor(12), 'orlando_stadium')
  assert.equal(skyFor(15), 'zwartkops_curve_afternoon')
  assert.equal(skyFor(17.5), 'highway_bridge_sunset')
  assert.equal(skyFor(19), 'sunset_jhbcentral')
  assert.equal(skyFor(22), 'preller_drive')
  assert.equal(skyFor(26), skyFor(2))
  assert.equal(skyFor(12, 'cloudy'), 'cedar_bridge_2')
  assert.equal(skyFor(12, 'storm'), 'suburban_soccer_park')
  assert.equal(skyFor(12, 'rain'), 'suburban_soccer_park')
  assert.equal(skyFor(12, 'snow'), 'kloofendal_misty_morning')
  // Every hour of the day has a sky, and every sky is one of the shipped photos.
  for (let h = 0; h < 24; h += 0.25) for (const k of ['clear', 'cloudy', 'rain', 'storm', 'snow']) assert.ok(SKIES[skyFor(h, k)], h + k)
})

test('prepare: finds the sun and evens a photo out to a mean sky of 1, the sun clipped', () => {
  const w = 64, h = 32, data = new Float32Array(w * h * 4).fill(2)
  // A sun 30 columns along, high in the sky.
  const sx = 30, sy = 6, i = (sy * w + sx) * 4
  data[i] = data[i + 1] = data[i + 2] = 50000
  const p = prepare(data, w, h)
  assert.ok(Math.abs(p.sun - ((sx + 0.5) / w - 0.5) * 2 * Math.PI) < 1e-9)
  // Almost every pixel is 2, the sun counts as CLIP: the scale is close to 1/2.
  assert.ok(p.scale > 0.49 && p.scale < 0.5, String(p.scale))
  assert.ok(CLIP > 4 && CLIP < 50)
})

test('every sky ships as /assets/sky-<id>.bin, parses as an HDR, and has a sky to light by', () => {
  for (const id of Object.keys(SKIES)) {
    const url = new URL(`sky-${id}.bin`, assets)
    assert.ok(existsSync(url), id)
    const buf = readFileSync(url)
    const t = new HDRLoader().setDataType(THREE.FloatType).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length))
    assert.equal(t.width, 1024)
    assert.equal(t.height, 512)
    const p = prepare(t.data, t.width, t.height)
    // The night photo is dark: it needs the most lifting (about ×17).
    assert.ok(p.scale > 0.2 && p.scale < 40, id + ' ' + p.scale)
    assert.ok(p.sun >= -Math.PI && p.sun <= Math.PI)
  }
})

test('the film look: black stays black, mid grey stays grey, brighter in stays brighter out, colours stay in range', () => {
  assert.deepEqual(filmLook(0, 0, 0), [0, 0, 0])
  const g = filmLook(0.5, 0.5, 0.5)
  assert.ok(Math.max(...g) - Math.min(...g) < 0.02)
  let last = -1
  for (let v = 0; v <= 1.0001; v += 0.02) {
    const [r, gg, b] = filmLook(v, v, v), l = 0.2126 * r + 0.7152 * gg + 0.0722 * b
    assert.ok(l >= last - 1e-9, String(v))
    last = l
  }
  for (const c of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.9, 0.7, 0.2], [0.1, 0.3, 0.8]]) for (const v of filmLook(...c)) assert.ok(v >= 0 && v <= 1)
  const t = lookTable(16)
  assert.equal(t.image.width, 16)
  assert.equal(t.image.data.length, 16 ** 3 * 4)
})
