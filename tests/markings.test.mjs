// The painted lines (public/city.js): which street gets which, after the SADC Road Traffic Signs Manual.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { flags as F } from '../public/roam.js'
import { LINES, STYLES, styleOf } from '../public/city.js'
const road = (o) => ({ kind: 5, lanes: 2, width: 7, speed: 60 / 3.6, flags: 0, ...o })

test('lines follow the lanes, the direction, the speed and the width', () => {
  assert.equal(LINES.length, STYLES)
  assert.deepEqual(LINES[styleOf(road({}))].slice(0, 2), [2, 1])
  assert.equal(LINES[styleOf(road({ speed: 100 / 3.6 }))][2], 1, 'the long lines of a fast road')
  assert.equal(styleOf(road({ width: 5.2 })), 0, 'no dividing line under 5.5 m')
  assert.equal(styleOf(road({ flags: F.unpaved })), 7)
  for (const n of [2, 3, 4, 5, 6]) assert.deepEqual(LINES[styleOf(road({ kind: 0, lanes: n, width: n * 3.6, speed: 120 / 3.6, flags: F.oneway }))], [n, 0, 1])
  assert.equal(LINES[styleOf(road({ kind: 1, lanes: 1, width: 4.5, flags: F.oneway | F.link }))][0], 1, 'edge lines on a slip road')
})

test('the shader reads the same number of styles and the same length as the picture', () => {
  const shader = readFileSync(new URL('../public/surfaces.js', import.meta.url), 'utf8'), city = readFileSync(new URL('../public/city.js', import.meta.url), 'utf8')
  assert.ok(shader.includes('fract(vMapUv.x*' + STYLES + '.)*wide,vMapUv.y*36.)') && city.includes('const ATLAS_M = 36'))
  for (const m of [6, 12, 4.5, 9]) assert.equal(36 % m, 0) // every line and gap fits a whole number of times
})
