// border.js: leaving the province, against a square and against the real outline.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBorder, inRing, GRACE } from '../public/border.js'

// A 2 km square round the origin, in map space (y north).
const square = [[-1000, -1000, 1000, -1000, 1000, 1000, -1000, 1000]]

test('inside and outside, with game z running south', () => {
  const b = createBorder(square)
  assert.ok(b.inside(0, 0))
  assert.ok(b.inside(500, -900)) // 900 m north
  assert.ok(!b.inside(0, -1100))
  assert.ok(!b.inside(1200, 0))
  assert.ok(createBorder([]).inside(1e7, 1e7), 'no outline: everything is inside')
  assert.ok(inRing(square[0], 0, 0) && !inRing(square[0], 0, 2000))
})

test('out: a warning, a countdown; back in time: nothing more; out for the grace: goodbye, once', () => {
  const b = createBorder(square)
  const run = (seconds, x, z, opts) => { const all = []; for (let t = 0; t < seconds; t += 0.1) all.push(...b.frame(0.1, x, z, opts)); return all }
  assert.deepEqual(run(2, 0, 0), [])
  const out = run(5, 0, -1500)
  assert.equal(out[0].type, 'border-out')
  assert.equal(out[0].left, GRACE)
  assert.ok(out.filter((n) => n.type === 'border-left').length >= 3)
  assert.deepEqual(run(1, 0, 0).map((n) => n.type), ['border-back'])
  // A race or a story drive outside: held, no clock.
  assert.deepEqual(run(GRACE + 5, 0, -1500, { hold: true }), [])
  const gone = run(GRACE + 2, 0, -1500)
  assert.equal(gone.filter((n) => n.type === 'border-gone').length, 1)
  assert.ok(b.gone)
  assert.deepEqual(run(3, 0, -1500), [], 'said once')
  b.reset()
  assert.ok(!b.gone)
})

test('the real outline: the pack start is inside, a point far beyond it is not', () => {
  const overview = JSON.parse(readFileSync(new URL('../public/map/overview.json', import.meta.url), 'utf8'))
  const b = createBorder(overview.boundary)
  // Simmonds Street, the default start (projected with the pack's own projection, as navigation tests do).
  assert.ok(b.inside(3937.7, 22521.9), 'Simmonds Street')
  assert.ok(b.inside(0, 0), 'the map origin')
  assert.ok(!b.inside(300000, 0) && !b.inside(0, 300000))
})
