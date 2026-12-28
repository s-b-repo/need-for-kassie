// What a race looks like on a page (public/raceview.js), and the order everybody came home in (racemodes.js raceOrder).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { page } from './fakedom.mjs'
import { createRaceView, raceTime, split, lead, plural, listed, withA } from '../public/raceview.js'
import { raceOrder } from '../public/racemodes.js'
import { pointsOf } from '../public/cups.js'

const stage = page()
test.after(() => stage.leave())
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; if (text !== '') n.textContent = text; return n }
const view = createRaceView({ el, money: (n) => 'R' + n, carName: (i) => 'Car ' + i })

test('times, splits and lists read as somebody would say them', () => {
  assert.deepEqual([0, 9.96, 59.96, 61, 754.04].map(raceTime), ['0:00.0', '0:10.0', '1:00.0', '1:01.0', '12:34.0'])
  assert.deepEqual([5.849, 5.85].map(raceTime), ['0:05.9', '0:05.9'], 'the same before and after the book rounds it')
  assert.deepEqual([-0.61, 0.6, 0.04, -75].map(split), ['−0.6 s', '+0.6 s', 'level', '−1:15.0'])
  assert.deepEqual([-1, 1, 0.01, null].map(lead), ['good', 'bad', '', ''])
  // A difference too reads the same before and after the book rounds it, and its colour goes with its words.
  for (let d = 0.001; d < 3; d += 0.0007) {
    assert.equal(split(d), split(Math.round(d * 100) / 100), String(d))
    assert.equal(split(d) === 'level', lead(d) === '', String(d))
  }
  assert.deepEqual([plural(1, 'gate'), plural(2, 'gate'), plural(2, 'stretch', 'stretches')], ['1 gate', '2 gates', '2 stretches'])
  assert.deepEqual(['Ingwe X1', 'Vaya 16'].map(withA), ['an Ingwe X1', 'a Vaya 16'])
  assert.equal(listed(['Bronze', 'Silver', 'Gold']), 'Bronze, silver and gold')
  assert.equal(listed(['Sipho "Apex"', 'Ruan "Launch"'], false), 'Sipho "Apex" and Ruan "Launch"')
})

test('the splits of a long race end with the finish, and only some of the gates stand before it', () => {
  const rows = (n, more = {}) => { const times = Array.from({ length: n }, (_, i) => 20 * (i + 1)); return view.splits(times, { splits: times.map((t) => t + 1) }, more).children.map((r) => r.children[0].textContent) }
  assert.deepEqual(rows(5), ['Gate 1', 'Gate 2', 'Gate 3', 'Gate 4', 'Finish'])
  assert.equal(rows(11).length, 11)
  assert.deepEqual(rows(16), ['Gate 2', 'Gate 4', 'Gate 6', 'Gate 8', 'Gate 10', 'Gate 12', 'Gate 14', 'Finish'])
  for (const n of [12, 21, 25, 42, 58]) { const r = rows(n); assert.ok(r.length <= 11 && r.length >= 6 && r.at(-1) === 'Finish', n + ': ' + r) }
  assert.equal(rows(4, { home: false }).at(-1), 'Gate 4', 'out before the line')
  assert.equal(view.splits([20, 41], { splits: [21, 40] }).children[0].children[2].textContent, '−1.0 s')
  assert.equal(view.splits([20, 41], null).children[0].children[2].textContent, '')
})

test('who is still on the road is guessed, who is out stands below, whoever got further first', () => {
  const row = (name, more) => ({ id: name, name, crew: 'Crew', car: 'Car', s: 2000, time: null, out: null, cut: false, ...more })
  const list = [row('Late', { s: 1900 }), row('Early out', { s: 300, out: 0 }), row('Home', { time: 88 }), row('You', { you: true, time: 90 }), row('Later out', { s: 1500, out: 3 })]
  const rows = raceOrder(list, { time: 90, len: 2000 })
  assert.deepEqual(rows.map((r) => r.name), ['Home', 'You', 'Late', 'Later out', 'Early out'])
  assert.deepEqual(rows.map((r) => r.place), [1, 2, 3, 4, 5])
  assert.ok(rows[2].about && rows[2].time > 90 && rows[2].time < 100)
  assert.equal(rows[1].gap, 2)
  // The times and the gaps on the page add up: 1:13.9 and 7.3 s are 1:21.2, though 7.27 s lie between them.
  const close = view.standings(raceOrder([row('A', { time: 73.94 }), row('B', { time: 81.21 }), row('C', { time: 73.96 })], { time: 82, len: 2000 })).children.map((li) => li.textContent)
  assert.match(close[0], /1:13\.9$/)
  assert.match(close[1], /1:14\.0\+0\.1 s$/)
  assert.match(close[2], /1:21\.2\+7\.3 s$/)
  const seen = view.standings(rows).children.map((li) => li.textContent)
  assert.match(seen[1], /^2You.*1:30\.0\+2\.0 s$/)
  assert.match(seen[2], /about 1:3/)
  assert.match(seen[3], /^–Later out.*Outat gate 3$/)
  assert.match(seen[4], /Outbefore gate 1$/)
  // An eliminator that ended early goes by how far everybody lasted.
  assert.deepEqual(raceOrder([row('A', { s: 900, out: 2, cut: true }), row('B', { s: 1400 }), row('C', { s: 400, out: 1, cut: true })], { time: 60, len: 2000, early: true }).map((r) => [r.name, r.time]), [['B', null], ['A', null], ['C', null]])
})

test('the points of a round stand beside the standings', () => {
  const rows = raceOrder(['a', 'me', 'b'].map((id, i) => ({ id, name: id, crew: '', car: '', s: 2000, time: id === 'b' ? null : 80 + i, out: id === 'b' ? 1 : null, you: id === 'me' })), { time: 90, len: 2000 })
  const points = pointsOf({ order: ['a', 'me', 'b'], out: ['b'], fast: 'me', clean: ['me'] }), seen = view.standings(rows, points).children.map((li) => li.textContent)
  assert.match(seen[0], /\+10$/)
  assert.match(seen[1], /\+9quickest, clean$/)
  assert.match(seen[2], /0$/)
})

test('a course is drawn inside its picture, whatever way it runs', () => {
  const at = (s) => ({ x: s * 0.6 - 4000, z: -s * 0.8 + 900 }), pic = view.course({ len: 3000, at, speed: (s) => (s > 1000 && s < 1200 ? 10 : 40), stops: [1000, 2000, 3000], name: 'Test' })
  const paths = pic.children.filter((c) => c.tagName === 'PATH' && /fast|slow|mid/.test(c.getAttribute('class')))
  assert.deepEqual([...new Set(paths.map((p) => p.getAttribute('class')))].sort(), ['fast', 'slow'])
  for (const p of paths) for (const [, x, y] of p.getAttribute('d').matchAll(/([\d.-]+) ([\d.-]+)/g)) assert.ok(x >= 0 && x <= 420 && y >= 0 && y <= 250, x + ' ' + y)
})
