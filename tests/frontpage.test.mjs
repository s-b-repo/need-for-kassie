// frontpage.js: the Daily Gogga's numbers box and its half-tone dots (the page itself needs a browser).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statRows, dotRadius } from '../public/frontpage.js'
import { frontPage } from '../public/banter.js'

test('the numbers box shows what happened, at most eight rows, in plain units', () => {
  assert.deepEqual(statRows({}), [])
  assert.deepEqual(statRows(null), [])
  const rows = statRows({ topKmh: 212.4, peakStars: 6, metres: 18400, crashes: 0, escapes: 2, airSeconds: 3.44, bogus: 9 })
  assert.deepEqual(rows, [['Top speed', '212 km/h'], ['Peak heat', '★★★★★★'], ['Distance', '18.4 km'], ['Escapes', '2'], ['Airtime', '3.4 s']])
  const all = Object.fromEntries(['topKmh', 'peakStars', 'bestHustle', 'metres', 'escapes', 'rammed', 'crashes', 'potholes', 'cameras', 'finesUnpaid', 'airSeconds'].map((k) => [k, 5]))
  assert.equal(statRows(all).length, 8)
  assert.equal(statRows({ peakStars: 40 })[0][1], '★'.repeat(8))
  // Whatever banter.js puts on a page, the box can show it.
  const page = frontPage({ topKmh: 150, crashes: 3, busted: 1, peakStars: 3 }, { rng: () => 0.3, car: 'Kasi Turbo', place: 'Soweto' })
  assert.ok(statRows(page.stats).length >= 3)
})

test('half-tone dots grow with the dark and never outgrow their cell much', () => {
  assert.equal(dotRadius(1, 6), 0)
  assert.ok(dotRadius(0.75, 6) < dotRadius(0.25, 6))
  assert.ok(dotRadius(0, 6) <= 6 * 0.65)
  assert.equal(dotRadius(-3, 6), dotRadius(0, 6))
  assert.equal(dotRadius(9, 6), 0)
})
