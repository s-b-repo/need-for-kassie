// What the features of the open world stand on: the registry and the spotlight (features.js), one question at a
// time (prompts.js), and the day and the hour (worldclock.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createFeatures, createSpotlight, HOOKS, STRIKES } from '../public/features.js'
import { FEATURES } from '../public/featureList.js'
import { createPrompts, createPromptCard, SAID, QUEUE } from '../public/prompts.js'
import { createWorldClock, CLOCK_KEY, FIRST, HOUR } from '../public/worldclock.js'
import { gridStatus } from '../public/saFeatures.js'
import { El, page } from './fakedom.mjs'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }

test('the registry calls each hook of each feature, in order', () => {
  const f = createFeatures(), seen = []
  f.add('a', { frame: (dt) => seen.push('a' + dt), key: () => false, marks: () => [{ x: 1 }] })
  f.add('b', () => ({ frame: (dt) => seen.push('b' + dt), key: () => true, marks: () => [null, { x: 2 }] }))
  assert.equal(f.add('nothing', () => null), null)
  f.run('frame', 0.5)
  assert.deepEqual(seen, ['a0.5', 'b0.5'])
  assert.equal(f.first('key', {}), true)
  assert.deepEqual(f.gather('marks'), [{ x: 1 }, { x: 2 }])
  assert.deepEqual(f.ids, ['a', 'b'])
  assert.ok(f.has('frame') && !f.has('step') && f.get('a') && !f.get('c'))
  assert.throws(() => f.add('a', {}), /twice/)
  for (const h of HOOKS) f.run(h) // a hook nobody has is no trouble
})

test('a feature that breaks is reported, then left out, and the rest go on', () => {
  const told = [], f = createFeatures({ report: (id, hook) => told.push(id + '.' + hook) })
  let good = 0
  f.add('bad', { frame() { throw Error('no') }, save() { good++ } })
  f.add('good', { frame() { good++ } })
  f.add('worse', () => { throw Error('cannot start') })
  for (let k = 0; k < 10; k++) f.run('frame', 1)
  assert.equal(good, 10)
  assert.deepEqual(told, ['worse.create', ...Array(STRIKES).fill('bad.frame')])
  f.run('save')
  assert.equal(good, 11, 'its other hooks still work')
})

test('every feature on the list has a name of its own and something that makes it', () => {
  assert.equal(new Set(FEATURES.map(([id]) => id)).size, FEATURES.length)
  for (const [id, make] of FEATURES) assert.equal(typeof make, 'function', id)
})

test('the street belongs to one thing at a time, with a pause between two', () => {
  let t = 100, calm = true
  const street = createSpotlight({ now: () => t, quiet: () => calm, gap: 25 })
  assert.ok(street.take('duel', 60))
  assert.ok(!street.take('protest', 60) && street.holder === 'duel')
  assert.ok(street.take('duel', 60), 'and may keep it')
  street.give('protest'); assert.equal(street.holder, 'duel')
  t += 10; street.give('duel')
  assert.ok(!street.free); t += 24; assert.ok(!street.take('protest')); t += 2; assert.ok(street.take('protest', 30))
  // One that forgets to give it back loses it when its time is up.
  t += 31; assert.equal(street.holder, null); assert.ok(!street.free); t += 25; assert.ok(street.free)
  calm = false; assert.ok(!street.take('duel'))
})

test('questions: one at a time, answered with a key, and what came of it is shown', () => {
  let t = 0, phone = false
  const p = createPrompts({ now: () => t, taken: () => phone }), done = []
  const go = (s, held) => { for (let k = 0; k < s * 10; k++) { t += 0.1; p.frame(0.1, held) } }
  const q = (id, extra = {}) => ({ id, who: 'Gogo Dlamini', text: 'Is it far?', options: [{ label: 'No, gogo', fn: () => { done.push(id); return 'Shukrie, my child' } }, { label: 'Yes', can: () => false, fn: () => done.push('never') }], pass: () => { done.push(id + ' passed') }, ...extra })
  assert.ok(p.ask(q('one')) && p.asking)
  assert.ok(!p.ask(q('one')), 'not twice')
  assert.ok(p.ask(q('two')) && p.ask(q('first', { urgent: true })))
  assert.equal(p.waiting, 2)
  assert.ok(!p.answer(1), 'an answer that is not open does nothing')
  assert.ok(!p.answer(2))
  assert.ok(p.answer(0))
  assert.equal(p.said.text, 'Shukrie, my child')
  assert.ok(!p.asking)
  go(SAID - 0.3); assert.ok(!p.asking, 'the answer is read first')
  go(0.5); assert.equal(p.current.id, 'first')
  go(13.5); assert.ok(p.left > 0 && p.left < 0.1)
  go(5, true); assert.equal(p.current.id, 'first', 'held: its time stands still')
  go(1); assert.equal(p.asking, false)
  assert.deepEqual(done, ['one', 'first passed', 'two passed'], 'the third waited too long to be asked')
  // Nothing is asked while the phone has the keys.
  phone = true
  assert.ok(p.ask(q('three')) && !p.asking)
  go(3); phone = false; go(0.2); assert.ok(p.asking)
  p.close('three'); assert.ok(!p.asking && !done.includes('three passed'))
  for (let k = 0; k < 9; k++) p.ask(q('q' + k))
  assert.equal(p.waiting, QUEUE)
  p.clear(); assert.ok(!p.asking && p.waiting === 0)
  assert.ok(!p.ask({ id: 'x', text: 'no answers' }) && !p.ask())
})

test('an answer that throws does not take the game with it', () => {
  const p = createPrompts(), was = console.error
  console.error = () => {}
  try {
    p.ask({ id: 'a', text: '?', options: [{ label: 'x', fn() { throw Error('no') } }] })
    assert.ok(p.answer(0))
    assert.equal(p.said, null)
  } finally { console.error = was }
})

test('the question card draws the question, greys what cannot be had, and counts down', () => {
  const p = page()
  try {
    let t = 0, cash = 10
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
    const button = (text, fn, cls) => { const b = el('button', cls, text); b.onclick = fn; return b }
    const prompts = createPrompts({ now: () => t }), box = new El('div'), card = createPromptCard(box, prompts, { el, button })
    box.hidden = true
    card.frame(); assert.equal(box.hidden, true)
    prompts.ask({ id: 'a', who: 'Officer', text: 'Papers?', options: [{ label: 'Here', note: 'free', side: 'duty', fn: () => 'Go well' }, { label: 'Lunch', note: 'R200', can: () => cash >= 200 }] })
    card.frame()
    assert.equal(box.hidden, false)
    const buttons = () => box.children.filter((c) => c.tagName === 'BUTTON')
    assert.equal(buttons().length, 2)
    assert.ok(!buttons()[0].disabled && buttons()[1].disabled)
    cash = 500; card.frame(); assert.ok(!buttons()[1].disabled, 'the money came in while they waited')
    prompts.frame(7); card.frame()
    assert.match(box.children.at(-1).style.transform, /scaleX\(0\.5\)/)
    prompts.answer(0); card.frame()
    assert.ok(box.textContent.includes('Go well') && !buttons().length)
    t += SAID + 1; prompts.frame(0.1); card.frame(); assert.equal(box.hidden, true)
  } finally { p.leave() }
})

test('the clock goes on where it stopped, and midnight turns the day', () => {
  const s = store(), a = createWorldClock(s)
  assert.deepEqual([a.day, a.hour], [FIRST.day, FIRST.hour])
  a.tick(HOUR * 6)
  assert.equal(a.day, 0); assert.ok(Math.abs(a.hour - 23.85) < 1e-9)
  a.tick(HOUR * 0.2)
  assert.equal(a.day, 1); assert.ok(Math.abs(a.hour - 0.05) < 1e-9)
  a.save()
  const b = createWorldClock(s)
  assert.equal(b.day, 1); assert.ok(Math.abs(b.hour - 0.05) < 1e-3)
  // T, eight times three hours, is a day, whatever the hour.
  for (let k = 0; k < 8; k++) b.move(3)
  assert.equal(b.day, 2); assert.ok(Math.abs(b.hour - 0.05) < 1e-3)
  b.move(480 / 60 + 40); assert.equal(b.day, 4)
  b.set(8); assert.equal(b.hour, 8); const day = b.day; b.set(6); assert.equal(b.day, day + 1, 'six in the morning is tomorrow')
  b.set(6); assert.equal(b.day, day + 1, 'and now it is')
  assert.equal(b.until(5), 23)
  b.move(NaN); assert.equal(b.hour, 6)
  createWorldClock(s).move(-1e6); assert.equal(createWorldClock(s).day, 0)
})

test('a story drive has its own hour and leaves the saved one alone; a damaged save starts again', () => {
  const s = store(), a = createWorldClock(s)
  a.set(9)
  const before = s.data.get(CLOCK_KEY), story = createWorldClock(s, { hour: 22.5 })
  assert.equal(story.hour, 22.5)
  story.move(5); story.tick(1000); story.save()
  assert.equal(s.data.get(CLOCK_KEY), before)
  for (const bad of ['', 'x', '[]', '{"day":-1,"hour":3}', '{"day":1.5,"hour":3}', '{"day":1,"hour":24}', '{"day":1,"hour":null}', '{"hour":"9","day":1}'])
    assert.equal(createWorldClock(store({ [CLOCK_KEY]: bad })).hour, FIRST.hour, bad)
  const none = createWorldClock({ getItem() { throw Error('locked') }, setItem() { throw Error('full') } })
  none.move(30); assert.equal(none.day, 1)
  assert.equal(createWorldClock(undefined).day, 0)
})

test('the calendar is the player’s own date, moved on by the days that pass', () => {
  const today = () => new Date(2026, 11, 25, 9, 44)
  const a = createWorldClock(store({ [CLOCK_KEY]: '{"day":11,"hour":23}' }), { today })
  assert.equal(a.weekday, 5); assert.equal(a.label, 'Fri, day 12')
  a.move(2)
  assert.equal(a.label, 'Sat, day 13'); assert.equal(a.date.getDate(), 26)
  a.move(24 * 6); assert.equal(a.date.getFullYear(), 2027); assert.equal(a.date.getMonth(), 0)
})

test('with the day turning, automatic load-shedding has its quiet days and its bad ones', () => {
  const stages = new Set()
  for (let day = 0; day < 8; day++) for (let hour = 0; hour < 24; hour++) stages.add(gridStatus('auto', hour, { day }).stage)
  assert.deepEqual([...stages].sort(), [0, 2, 4])
})
