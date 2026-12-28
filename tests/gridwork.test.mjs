// Work in the dark (gridwork.js): what it pays, how long it lasts, what a crash costs, and the yards on the map.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { WORK, HOUR, substations, nearest, dieselPay, secondsLeft, createDrums, createWatch, createStripping } from '../public/gridwork.js'

test('diesel: R2,800 and R350 a kilometre, and only as long as the lights are out', () => {
  assert.equal(dieselPay(0), 2800)
  assert.equal(dieselPay(4), 4200)
  assert.equal(secondsLeft({ to: 44 }, 43), HOUR)
  assert.equal(secondsLeft(null, 43), 0)
  const d = createDrums()
  assert.equal(d.bump(0.01), false)
  assert.equal(d.bump(0.05), true)
  assert.equal(d.share, 0.8)
  for (let i = 0; i < 9; i++) d.bump(0.5)
  assert.deepEqual([d.left, d.share], [0, 0])
})

test('the watch: three minutes at the yard, four bakkies, and a cable that does not wait', () => {
  let sent = 0, r
  const w = createWatch({ random: () => 0 })
  for (let t = 0; t < 179; t++) { r = w.frame(1); sent += r.send }
  assert.deepEqual([sent, r.done, r.lost], [4, false, false])
  r = w.frame(2)
  assert.ok(r.done)
  // The clock stands still for somebody who drives off.
  const gone = createWatch({ random: () => 0 })
  for (let t = 0; t < 400; t++) r = gone.frame(1, { near: false })
  assert.equal(r.left, WORK.guard.hold)
  // One man with a cutter needs forty seconds, two need twenty.
  for (const n of [1, 2]) {
    const c = createWatch()
    let t = 0
    while (!c.frame(0.5, { cutting: n }).lost) t += 0.5
    assert.ok(Math.abs(t - WORK.guard.cut / n) <= 1, String(t))
  }
})

test('stripping: half a minute standing still, in five cuts', () => {
  const s = createStripping()
  let cuts = 0, r
  for (let t = 0; t < 60; t++) { r = s.frame(1, { still: t % 2 === 0 }); cuts += r.cut ? 1 : 0 }
  assert.deepEqual([cuts, r.done, r.share], [5, true, 1])
  assert.equal(createStripping().frame(9).share, 0)
})

const file = new URL('../public/map/power.json', import.meta.url)
test('the substations of the map: hundreds, each once, and one in reach of the city', { skip: !existsSync(file) }, () => {
  const list = substations(JSON.parse(readFileSync(file, 'utf8')))
  assert.ok(list.length > 500, String(list.length))
  assert.equal(new Set(list.map((s) => s.id)).size, list.length)
  assert.ok(list.every((s) => Number.isFinite(s.x + s.z + s.r) && s.r < 900))
  const a = nearest(list, 0, 0), b = nearest(list, 0, 0, { from: a.d + 1 })
  assert.ok(b.d > a.d && a.d < 9000)
  assert.equal(nearest(list, 0, 0, { ok: () => false }), null)
})
