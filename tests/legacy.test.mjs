// What the story left behind (legacy.js): one effect and one sentence for every reward, and what works once.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createLegacy, combine, progress, night, earned, leftBy, purseOf, GIFTS, ANSWERS, TONE, LEFT, LEGACY_KEY, CAP } from '../public/legacy.js'
import { chapters, choices } from '../public/saga.js'
import { createFeatures } from '../public/features.js'

const store = (seed = {}) => {
  const data = new Map(Object.entries(seed))
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const won = (n, more = {}) => store({ 'need-for-kassie:career:2': String(n), ...more })
const flags = (o) => ({ 'need-for-kassie:saga:1': JSON.stringify(o) })
const on = (...day) => () => new Date(...day)

test('every reward of the story has exactly one effect and one sentence, in the story’s order', () => {
  assert.deepEqual(GIFTS.map((g) => [g.chapter, g.reward]), chapters.map((c) => [c.id, c.reward]))
  assert.equal(new Set(GIFTS.map((g) => g.id)).size, GIFTS.length)
  for (const g of GIFTS) {
    assert.ok(g.says.length > 20 && g.says.length < 160, g.id + ': ' + g.says.length)
    assert.match(g.says, /[.]$/)
    assert.ok(g.first.length > 10 && g.first.length < 110, g.id + ' first: ' + g.first.length)
    assert.equal(earned(g.chapter), g.says)
  }
  assert.equal(earned('nothing'), '')
})

test('both answers of both choices, and both ways of talking, leave something of their own', () => {
  assert.deepEqual(Object.keys(ANSWERS).sort(), Object.keys(choices).sort())
  for (const [k, c] of Object.entries(choices)) {
    assert.deepEqual(Object.keys(ANSWERS[k]).sort(), c.options.map((o) => o.value).sort())
    const [a, b] = c.options.map((o) => ANSWERS[k][o.value])
    assert.notEqual(a.says, b.says)
    assert.notEqual(a.id, b.id)
    assert.equal(leftBy(k, a.id), a.says)
  }
  assert.notEqual(TONE.heart.says, TONE.fire.says)
  assert.equal(leftBy('koos', 'nobody'), '')
  const kss = createLegacy(won(17, flags({ trust: 'kss', koos: 'spared' }))), street = createLegacy(won(17, flags({ trust: 'street', koos: 'left' })))
  assert.deepEqual(['kss', 'street', 'spared', 'left'].map(kss.has), [true, false, true, false])
  assert.deepEqual(['kss', 'street', 'spared', 'left'].map(street.has), [false, true, false, true])
})

test('a new player has nothing, and is told what comes first', () => {
  for (const s of [store(), null, won('nonsense'), won(-3), store({ [LEGACY_KEY]: '{broken', 'need-for-kassie:saga:1': '[1', 'need-for-kassie:saga-tone:1': '7' })]) {
    const l = createLegacy(s)
    assert.ok(!GIFTS.some((g) => l.has(g.id) || l.ready(g.id) || l.use(g.id)))
    assert.deepEqual([l.koos, l.trust, l.tone, l.won], [null, null, null, 0])
    assert.equal(l.collect(), 0)
    const p = l.page()
    assert.deepEqual([p.acts, p.choices], [[], []])
    assert.equal(p.next.reward, 'Toolbox')
  }
})

test('the rewards come one chapter at a time, and all of them at the end', () => {
  for (let n = 0; n <= 24; n++) assert.equal(GIFTS.filter((g) => createLegacy(won(n)).has(g.id)).length, n)
  assert.equal(progress(won(99)).won, 24)
  const p = createLegacy(won(24)).page()
  assert.equal(p.next, null)
  assert.deepEqual(p.acts.map((a) => a.gifts.length), [8, 8, 8])
  assert.deepEqual(createLegacy(won(9)).page().acts.map((a) => a.gifts.length), [8, 1])
  // The same numbers in the save as the story writes them: the acts are the story's.
  assert.deepEqual([1, 2, 3].map((n) => chapters.filter((c) => c.act === n).length), [8, 8, 8])
})

test('a choice that is not one is no choice', () => {
  assert.equal(progress(won(20, flags({ koos: 'toString', trust: 'maybe' }))).koos, null)
  assert.equal(progress(won(20, flags({ koos: 'constructor' }))).koos, null)
})

test('the way he talks is what he said most', () => {
  const tones = (o) => createLegacy(won(3, { 'need-for-kassie:saga-tone:1': JSON.stringify(o) })).tone
  assert.equal(tones({ a: 'heart', b: 'heart', c: 'fire' }), 'heart')
  assert.equal(tones({ a: 'fire' }), 'fire')
  assert.equal(tones({ a: 'heart', b: 'fire' }), null)
})

test('once a day and once a week go by the calendar, and are remembered', () => {
  const s = won(24, flags({ trust: 'kss' }))
  // Friday 25 December 2026.
  let l = createLegacy(s, { today: on(2026, 11, 25, 9) })
  assert.ok(l.use('kss')); assert.ok(!l.use('kss')); assert.ok(!l.ready('kss'))
  assert.ok(l.use('papers')); assert.ok(!l.use('papers'))
  assert.equal(l.state('papers'), 'Used this week')
  l = createLegacy(s, { today: on(2026, 11, 25, 23, 59) })
  assert.ok(!l.ready('kss')); assert.ok(!l.ready('papers'))
  l = createLegacy(s, { today: on(2026, 11, 26, 0, 1) })
  assert.ok(l.ready('kss')); assert.ok(!l.ready('papers'))
  assert.ok(!createLegacy(s, { today: on(2026, 11, 27) }).ready('papers'), 'Sunday is still that week')
  l = createLegacy(s, { today: on(2026, 11, 28) })
  assert.ok(l.use('papers'))
  // A week that runs over the new year is one week.
  assert.ok(!createLegacy(s, { today: on(2027, 0, 3) }).ready('papers'))
  assert.ok(createLegacy(s, { today: on(2027, 0, 4) }).ready('papers'))
})

test('once an outing, once a chase, once ever', () => {
  const s = won(24, flags({ trust: 'street' }))
  const l = createLegacy(s)
  for (const id of ['lease', 'hook', 'zee']) { assert.ok(l.use(id), id); assert.ok(!l.ready(id), id) }
  for (const id of ['tyres', 'street']) { assert.ok(l.use(id), id); assert.ok(!l.use(id), id) }
  l.chase()
  assert.ok(l.use('tyres')); assert.ok(l.ready('street')); assert.ok(!l.ready('hook'))
  assert.ok(l.use('name')); assert.ok(!l.use('name'))
  const next = createLegacy(s)
  assert.ok(next.ready('hook') && next.ready('tyres'))
  assert.ok(!next.ready('name'), 'the clear name is spent')
  assert.equal(next.state('name'), 'Used')
  // What always works is never used up.
  assert.ok(l.use('jacket') && l.use('jacket'))
})

test('the workshop pays by the day, keeps three days, and pays each day once', () => {
  const s = won(8)
  let l = createLegacy(s, { today: on(2026, 11, 20) })
  assert.deepEqual(l.takings(), { days: 1, rand: LEFT.takings.rand })
  assert.equal(l.collect(), 1500)
  assert.equal(l.collect(), 0)
  assert.equal(l.state('shop'), 'Fetched today')
  assert.equal(createLegacy(s, { today: on(2026, 11, 21) }).takings().rand, 1500)
  assert.equal(createLegacy(s, { today: on(2026, 11, 22, 23) }).takings().rand, 3000)
  l = createLegacy(s, { today: on(2027, 1, 20) })
  assert.equal(l.state('shop'), 'R4 500 waiting')
  assert.equal(l.collect(), 4500)
  assert.equal(createLegacy(s, { today: on(2026, 11, 1) }).collect(), 0, 'a clock put back gives nothing')
  assert.equal(createLegacy(won(7)).collect(), 0)
})

test('the first time is said once in a life', () => {
  const s = won(24)
  const l = createLegacy(s)
  assert.match(l.first('jacket'), /jacket/)
  assert.equal(l.first('jacket'), null)
  assert.equal(createLegacy(s).first('jacket'), null)
  assert.equal(l.first('nobody'), null)
  for (const g of GIFTS) l.first(g.id)
  assert.ok(GIFTS.every((g) => l.first(g.id) === null))
  // And there is a place in the city that says it, for every one of them.
  const glue = readFileSync(new URL('../public/legacylife.js', import.meta.url), 'utf8')
  for (const g of [...GIFTS, ...Object.values(ANSWERS).flatMap((c) => Object.values(c))]) assert.ok(glue.includes("told('" + g.id + "'") || glue.includes("more('" + g.id + "'"), g.id + ' says nothing the first time')
})

test('discounts together never pass sixty per cent', () => {
  assert.equal(combine(), 0)
  assert.equal(combine(0, -1, undefined, null, NaN), 0)
  assert.ok(Math.abs(combine(0.1, 0.5) - 0.55) < 1e-9)
  assert.equal(combine(0.5, 0.5, 0.1), CAP)
  assert.equal(combine(1), CAP)
  assert.equal(CAP, 0.6)
})

test('a solo sprint pays what the story added to it, once it is won', () => {
  assert.deepEqual(purseOf(won(4), 1500, true), { pay: 1500, why: '' })
  assert.equal(purseOf(won(5), 1500, true).pay, 1650)
  assert.equal(purseOf(won(5), 150, false).pay, 150)
  assert.equal(purseOf(won(9), 150, false).pay, 300)
  assert.match(purseOf(won(24), 4000, true).why, /race parts \+10%/)
  assert.equal(purseOf(won(24), 0, false).pay, 0)
})

test('the night route is the night', () => {
  assert.deepEqual([19.9, 20, 23.5, 0, 4.99, 5, 12].map(night), [false, true, true, true, true, false, false])
})

test('its save key is one the profiles know, and nothing here names a real company', () => {
  assert.ok(readFileSync(new URL('../public/accounts.js', import.meta.url), 'utf8').includes("'" + LEGACY_KEY + "'"))
  const words = [...GIFTS, ...Object.values(ANSWERS).flatMap((c) => Object.values(c)), ...Object.values(TONE)].flatMap((g) => [g.says, g.first ?? '', g.chose ?? '']).join(' ')
  assert.doesNotMatch(words, /SAPS|JMPD|Hawks|Flying Squad|Metro Police|Tracker|Netstar|Eskom|City Power/)
})

test('features change a number of the world one after the other, and a broken one does not spoil it', () => {
  const faults = [], f = createFeatures({ report: (id, hook) => faults.push(id + ':' + hook) })
  assert.equal(f.tune('mend', 0.35), 0.35)
  f.add('a', { tune: (what, v) => (what === 'mend' ? v * 2 : undefined) })
  f.add('b', { tune() { throw Error('no') } })
  f.add('c', { tune: (what, v, detail) => (what === 'fine' ? v + (detail?.due ? 0.1 : 0) : v) })
  assert.equal(f.tune('mend', 0.35), 0.7)
  assert.equal(f.tune('fine', 0.2, { due: true }), 0.30000000000000004)
  assert.equal(f.tune('fine', 0.2), 0.2)
  assert.deepEqual(faults, ['b:tune', 'b:tune', 'b:tune'])
})

test('every number the world asks about is one a feature may know, and the other way round', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8'), doc = readFileSync(new URL('../public/features.js', import.meta.url), 'utf8')
  const told = new Set([...doc.slice(doc.indexOf('//   tune('), doc.indexOf('//   save()')).matchAll(/'([a-z]+)'/g)].map((m) => m[1]))
  const used = new Set([...world.matchAll(/tuned\('([a-z]+)'/g)].map((m) => m[1]))
  for (const u of used) assert.ok(told.has(u), u + ' is not in the comment of features.js')
  for (const t of told) assert.ok(used.has(t), t + ' is never asked')
})
