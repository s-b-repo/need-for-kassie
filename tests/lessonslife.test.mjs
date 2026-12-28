// The glue of the lessons (public/lessonslife.js): how things stand, the card, the pay and the switch.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLessonsLife } from '../public/lessonslife.js'
import { createDeeds } from '../public/deeds.js'
import { PAY, ALL_PAY, LESSONS } from '../public/lessons.js'

const store = () => { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const node = () => ({ children: [], hidden: true, className: '', append(...n) { this.children.push(...n) }, replaceChildren(...n) { this.children = n } })
function host(more = {}) {
  const card = node(), paid = [], cards = [], parts = {}
  let h = null
  h = {
    storage: store(), card, paid, honours: cards, parts, played: 100, now: 0, mission: null, job: null, gps: null, bust: null, travelling: false, cutting: false, ask: null, wreck: 0, night: 0, radio: false, build: { vehicle: 0 },
    car: { x: 0, z: 0, h: 0, speed: 0, tank: 1, damage: 0, slip: 0 }, keys: new Set(), traffic: { n: 0, x: [], z: [], v: [] }, robot: null, chase: { heat: 0 }, wallet: { cash: 40 }, fixCost: () => 120,
    robots: {}, nightOut: { marks: [], open: false, inv: { list: () => [], add: () => 1 } }, moments: { live: [] }, cases: { inbox: [] }, slowmo: { state: { meter: 0, on: false } }, licence: { owed: () => [] }, prompts: {}, will: {}, free: {}, zones: { state: {} },
    features: { get: (id) => parts[id] ?? null }, quiet: () => true, $: () => card, el: (tag, cls, text) => Object.assign(node(), { textContent: text ?? '' }), money: (n) => 'R' + n,
    pay: (n, label) => paid.push([n, label]), playToneFX() {}, say() {}, cards: { honour: (...a) => cards.push(a) }, ...more,
  }
  h.deeds = createDeeds(h.storage, { day: () => 0 })
  return h
}
const text = (h) => h.card.children.map((c) => c.textContent).join(' | ')
const wait = (life, s) => { for (let t = 0; t < s; t += 0.25) life.frame(0.25) }

test('a parked newcomer is told nothing, and every part of the state is a plain value', () => {
  const life = createLessonsLife(host()), s = life.state()
  for (const [k, v] of Object.entries(s)) assert.ok(['number', 'boolean'].includes(typeof v), k + ' is ' + v)
  for (const l of LESSONS) assert.equal(!!l.when(s), false, l.id)
})

test('it waits for the first card, shows the lesson, and pays when it is done', () => {
  const h = host(), life = createLessonsLife(h)
  h.card.hidden = false
  h.robots.asking = {}
  wait(life, 3)
  assert.equal(life.tutor.now, null, 'the keys to drive come first')
  h.card.hidden = true
  wait(life, 1)
  assert.match(text(h), /Auntie Palesa \| G \| /)
  assert.equal(h.card.hidden, false)
  h.deeds.add('gift')
  assert.deepEqual(h.paid, [[PAY, 'Lesson learnt']])
  assert.match(text(h), /R250/)
  wait(life, 4)
  assert.equal(h.card.hidden, true)
})

test('a hoot counts, and so does a text that was read: neither is a deed or a key', () => {
  const h = host(), life = createLessonsLife(h)
  wait(life, 1)
  life.heard('hoot')
  assert.equal(life.tutor.done('hoot'), true)
  h.cases.inbox.push({ read: false })
  wait(life, 1)
  assert.equal(life.tutor.now?.id, 'phone')
  h.cases.inbox[0].read = true
  wait(life, 1)
  assert.equal(life.tutor.done('phone'), true)
})

test('the rank is mentioned on the way there, not at the kerb where the marshal asks', () => {
  const h = host(), r = { id: 'x', x: 150, z: 100 }
  h.parts.taxi = { ranks: [r], load: null, post: { rank: r, kerb: { x: 150, z: 100 } }, queueAt: () => 5 }
  const life = createLessonsLife(h)
  assert.equal(life.state().queue, 5)
  h.car.x = 145; h.car.z = 100
  assert.equal(life.state().queue, 0)
  h.car.x = 900
  assert.equal(life.state().queue, 0)
  h.car.x = 0
  h.build.vehicle = 3
  assert.equal(life.state().queue, 0, 'not in another car')
})

test('no word about repairs he cannot pay for', () => {
  const h = host()
  h.car.damage = 0.5
  const life = createLessonsLife(h)
  assert.equal(life.state().damage, 0)
  h.wallet.cash = 500
  assert.equal(life.state().damage, 0.5)
})

test('the last one brings the bag; the switch takes the card away; a story drive has only the page', () => {
  const h = host(), life = createLessonsLife(h)
  wait(life, 1)
  for (const l of LESSONS) for (const d of l.done) if (!d.startsWith('key:')) h.deeds.add(d)
  for (const l of LESSONS.filter((x) => !life.tutor.done(x.id))) assert.ok(l.done.every((d) => d.startsWith('key:')) || l.id === 'hoot', l.id)
  assert.equal(h.honours.length, 0)
  assert.ok(!h.paid.some(([n]) => n === ALL_PAY))
  h.robots.asking = null
  h.licence.owed = () => [{}]
  wait(life, 70)
  assert.equal(h.card.hidden, false)
  const [{ group }] = life.menu({ setting: (label, value, fn) => { fn(); return label } })
  assert.equal(group, 'Services')
  assert.equal(life.tutor.on, false)
  assert.equal(h.card.hidden, true)
  assert.deepEqual(Object.keys(createLessonsLife(host({ mission: 'lose-tail' }))), ['papers'])
})
