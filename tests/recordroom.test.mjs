// The pages of records (public/recordroom.js) drawn on a stand-in for a page, from books with and without anything in
// them: nothing undefined on them, the right course opened, the ghost only deleted when asked twice.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { page } from './fakedom.mjs'
import { createRacebook } from '../public/racebook.js'
import { createGhosts, createRecorder } from '../public/ghosts.js'
import { sprints } from '../public/sprints.js'
import { createRaceView } from '../public/raceview.js'
import { createRecordroom, dateOf } from '../public/recordroom.js'
import { createCups, CUPS } from '../public/cups.js'

const stage = page()
test.after(() => stage.leave())
const el = (tag, cls = '', text = '') => { const n = document.createElement(tag); n.className = cls; if (text !== '') n.textContent = text; return n }
const money = (n) => 'R' + n, carName = (i) => ['Vaya 16', 'Spaza GT'][i] ?? 'Car ' + i
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const freeway = [{ id: 'bypass', name: 'Bypass', road: 'N1', direction: 'north', from: 'A', to: 'B', metres: 9000, gates: [[-26.1, 28], [-26.05, 28.01], [-26, 28]] }]

function room({ raced = false, ...more } = {}) {
  let clock = Date.UTC(2026, 11, 12, 12)
  const storage = store(), book = createRacebook(storage, { now: () => (clock += 60000) }), ghosts = createGhosts(storage)
  const run = (c, times, place, extra = {}) => {
    book.start(c.id, { name: c.name, town: true, gates: c.gates.length - 1, metres: c.metres, ideal: 80, vehicle: 0, klass: 'D', difficulty: 'pro', mode: 'race', ...extra })
    times.slice(0, -1).forEach((t, i) => book.gate(i + 1, t))
    return book.finish({ place, field: extra.mode === 'attack' ? 1 : 4, time: times.at(-1), paid: 900 })
  }
  if (raced) {
    run(sprints[0], [20, 40, 60, 80, 100], 2)
    run(sprints[0], [18, 39, 61, 79, 96], 1, { vehicle: 1, klass: 'C', heat: true })
    run(sprints[4], [22, 40, 66, 90, 118], 1, { mode: 'dark', night: 1 })
    book.start(sprints[4].id, { name: sprints[4].name, town: true, gates: 5, metres: 2511, ideal: 80, vehicle: 0, klass: 'D', difficulty: 'street', mode: 'race' })
    book.dnf('Car wrecked', { time: 30, field: 4 })
    const rec = createRecorder()
    for (let t = 0; t < 96; t += 0.2) rec.add(t, t * 20, 5, 1.57)
    ghosts.keep(sprints[0].id, { time: 96, gates: 5, metres: sprints[0].metres, vehicle: 1, at: 1 }, rec)
  }
  const asked = [], r = createRecordroom({
    book, ghosts, view: createRaceView({ el, money, carName }), money, carName, courses: () => sprints, freeways: () => freeway,
    strips: () => [{ id: 'z', name: 'Westcliff Drive Drift', kind: 'drift', area: 'Westcliff', par: [1200, 2450, 3650], best: raced ? 2500 : null, stars: raced ? 2 : 0 }],
    dash: () => (raced ? [{ vehicle: 1, time: 14.2 }, { vehicle: 0, time: 15.75 }] : []), race: (c, town) => asked.push([c.id, town]), raceLabel: () => 'Race here', ...more,
  })
  return { r, book, ghosts, asked }
}
const press = (node, key) => { const b = node.querySelectorAll('button').find((x) => x.dataset.rr === key); assert.ok(b, 'no button ' + key); b.onclick(); return node }
const clean = (text, where) => assert.doesNotMatch(text, /undefined|NaN|null|Infinity|\[object/, where + ': ' + text.slice(0, 200))

test('an empty book has pages too, and they say where to begin', () => {
  const { r } = room(), node = r.node('town')
  assert.match(node.textContent, /Not raced yet/)
  assert.match(node.textContent, /four medals are read off the road/)
  for (const tab of ['town', 'freeway', 'strips', 'last']) { press(node, 'tab ' + tab); clean(node.textContent, tab) }
  assert.match(node.textContent, /job board/)
  press(node, 'tab strips')
  assert.match(node.textContent, /0 of 3 stars/)
})

test('the page opens on the course raced last, with its best, its medal, the wall and the splits', () => {
  const { r } = room({ raced: true }), node = r.node('town')
  clean(node.textContent, 'town')
  assert.equal(node.querySelectorAll('.rr-course').length, sprints.length)
  assert.match(node.querySelector('.rr-goals').textContent, /^Won2 of 8/)
  assert.equal(node.querySelector('.rr-one').querySelector('h3').textContent, sprints[4].name)
  press(node, sprints[0].id)
  const one = node.querySelector('.rr-one')
  clean(one.textContent, 'one')
  assert.equal(one.querySelector('h3').textContent, 'Jozi Gold')
  assert.match(one.textContent, /1:36\.0/, 'the best run')
  assert.match(one.textContent, /Spaza GT  ·  Pro  ·  with heat/)
  assert.match(one.textContent, /Your best stretches put together: 1:33\.0/, '18 + 20 + 20 + 18 + 17: every stretch the quicker of both runs')
  assert.match(one.textContent, /You stand/)
  assert.match(one.textContent, /won 1 of 2/)
  assert.equal(one.querySelectorAll('.rr-class')[0].children.length, 2, 'a best for each class raced')
})

test('the other pages: strips, the dash, and the last races with why one was not finished', () => {
  const { r } = room({ raced: true }), node = r.node('strips')
  clean(node.textContent, 'strips')
  assert.match(node.textContent, /14\.20 sSpaza GTYour quickest car/)
  assert.match(node.textContent, /2500 points, next star at 3650/)
  press(node, 'tab last')
  clean(node.textContent, 'last')
  const rows = node.querySelector('.rr-log').children
  assert.equal(rows.length, 4)
  assert.match(rows[0].textContent, /^OutHillbrow Climb.*Car wrecked/)
  assert.match(rows[1].textContent, /^1st.*Lights out/)
})

test('a ghost is only deleted when it is asked for twice', () => {
  const { r, ghosts } = room({ raced: true }), node = press(r.node('town'), sprints[0].id)
  press(node, 'ghost')
  assert.ok(ghosts.get('jozi-gold'), 'the first press asks')
  assert.match(node.textContent, /Yes, delete it for good/)
  press(node, sprints[1].id)
  press(node, sprints[0].id)
  assert.match(node.textContent, /Delete the ghost/, 'looking elsewhere takes the question back')
  press(node, 'ghost')
  press(node, 'ghost')
  assert.equal(ghosts.get('jozi-gold'), null)
  assert.doesNotMatch(node.textContent, /ghost of your best/)
})

test('the button under a course goes where the page says, and is not there without a label', () => {
  const a = room(), node = press(a.r.node('town'), 'hillbrow')
  press(node, 'race')
  press(press(node, 'tab freeway'), 'race')
  assert.deepEqual(a.asked, [['hillbrow', true], ['bypass', false]])
  const shut = room({ raceLabel: () => '' }).r.node('town')
  assert.ok(!shut.querySelectorAll('button').some((b) => b.dataset.rr === 'race'))
  assert.match(room({ freeways: () => [] }).r.node('freeway').textContent, /not here yet/)
})

test('a date is a day, a month and a year that stay on one line', () => {
  assert.equal(dateOf(new Date(2026, 11, 9, 12).getTime()).split(String.fromCharCode(160)).join(' '), '9 Dec 2026')
  assert.equal(dateOf(0), '')
})

test('the shelf has a place for every cup and season, says how a running cup stands, and shows what was won', () => {
  const cups = createCups(store(), { now: () => Date.UTC(2026, 11, 13, 12) }), node = room({ cups }).r.node('cups')
  clean(node.textContent, 'cups')
  const metals = (n) => n.all((e) => /^rc-trophy/.test(e.attributes.class ?? '')).map((e) => e.attributes.class.split(' ')[1])
  assert.deepEqual(metals(node), CUPS.flatMap(() => ['none', 'none', 'none']))
  assert.match(node.textContent, /Empty so far/)
  const race = (first) => { const order = [first, ...['me', 0, 1, 2, 3].filter((x) => x !== first)]; return cups.result('kasi', { order, out: [], fast: first, clean: ['me'], damage: 0, vehicle: 0 }) }
  cups.enter('kasi', { season: 0, seed: 4, level: 0.5, vehicle: 0 })
  race('me')
  const { r } = room({ cups })
  assert.match(r.node('cups').textContent, /Round 2 of 3 is next, you are 1st with 12 points/)
  race('me'); race('me')
  const full = r.node('cups')
  assert.equal(metals(full).filter((m) => m === 'gold').length, 1)
  assert.match(full.textContent, /1 cup of 15/)
  assert.match(full.textContent, /Best: 1st place/)
  assert.match(full.textContent, /Yours: The cup’s mechanic/)
  clean(full.textContent, 'cups')
})

test('without cups there is no tab for them', () => {
  assert.equal(room().r.node().querySelectorAll('button').some((b) => b.dataset.rr === 'tab cups'), false)
})
