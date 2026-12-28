// The first week in Jozi (public/lessons.js) and the one table of keys (public/keymap.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createLessons, LESSONS, LESSONS_KEY, PAY, GAP, STAY, AGAIN, TIMES, VETERAN, BAG } from '../public/lessons.js'
import { KEYS, FIRST, key, capOf, keyLine, keyGroups } from '../public/keymap.js'
import { ITEMS } from '../public/inventory.js'

const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) } }
const NIL = { speed: 0, tank: 0, damage: 0, turning: false, stuck: 0, idle: 0, minutes: 0, heat: 0, alone: false, blocked: false, asking: false, shop: false, scene: false, hideout: false, dark: false, texts: false, radio: false, slow: 0, night: false, queue: 0, tasks: 0, owed: 0, carrying: false, racer: false, kss: false, busy: false }
const read = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')
// What makes each of them apply, and nothing else.
const WHEN = {
  boost: { speed: 20, tank: 1, alone: true }, slide: { speed: 20, turning: true }, hoot: { blocked: true }, stuck: { stuck: 4 }, give: { asking: true }, shop: { shop: true }, film: { scene: true }, chase: { heat: 1 }, hideout: { heat: 1, hideout: true }, dent: { damage: 0.4 },
  dark: { dark: true, speed: 9 }, phone: { texts: true }, radio: { radio: true, minutes: 4, speed: 10 }, slowmo: { slow: 0.6, speed: 20 }, jobs: { idle: 61 }, rank: { queue: 5 }, map: { minutes: 5, idle: 31 }, goals: { minutes: 7, tasks: 3 }, lights: { night: true }, will: { idle: 121, minutes: 9 }, fines: { owed: 1 }, boot: { carrying: true }, racer: { racer: true }, kss: { kss: true },
}
const run = (tutor, s, seconds) => { const out = []; for (let t = 0; t < seconds; t += 0.5) { const n = tutor.frame(0.5, { ...NIL, ...s }); if (n) out.push(n) } return out }

test('about twenty lessons, each with a key from the table, one line and a time of its own', () => {
  assert.ok(LESSONS.length >= 20 && LESSONS.length <= 26)
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length)
  for (const l of LESSONS) {
    assert.ok(l.cap || key(l.key), l.id)
    assert.ok(l.text.length > 15 && l.text.length < 80, l.id + ': one line')
    assert.equal(!!l.when(NIL), false, l.id + ' says nothing to a parked car')
    assert.ok(WHEN[l.id], l.id)
    assert.ok(l.when({ ...NIL, ...WHEN[l.id] }), l.id + ' comes when it applies')
  }
  for (const [id] of BAG) assert.ok(ITEMS[id], id)
})

test('each can be shown and learnt, and pays once', () => {
  for (const l of LESSONS) {
    const s = store(), tutor = createLessons(s)
    // The others of its kind are out of the way.
    for (const o of LESSONS) if (o.id !== l.id) tutor.did(o.done.find((d) => !d.startsWith('key:') && !l.done.includes(d)) ?? '')
    if (tutor.done(l.id)) continue
    const news = run(tutor, WHEN[l.id], 1)
    if (news[0]?.lesson.id !== l.id) continue // another one goes first; the next test has those
    const [d] = tutor.did(l.done[0]).filter((x) => x.lesson.id === l.id)
    assert.equal(d.pay, PAY, l.id)
    assert.equal(d.card, true)
    assert.equal(tutor.now, null)
    assert.deepEqual(tutor.did(l.done[0]), [], l.id + ' once')
    assert.deepEqual(createLessons(s).did(l.done[0]), [], l.id + ' not after a reload either')
  }
})

test('a key counts only while the card asks for it; a deed counts always', () => {
  const tutor = createLessons(store())
  assert.deepEqual(tutor.did('key:KeyO'), [])
  assert.equal(tutor.did('gift')[0].card, false)
  run(tutor, WHEN.radio, 1)
  assert.equal(tutor.now.id, 'radio')
  assert.equal(tutor.did('key:KeyO').length, 1)
})

test('one at a time, a minute between two, and one that is left lying comes back twice', () => {
  const tutor = createLessons(store())
  let shown = 0, last = -99, t = 0
  for (; t < 1500; t += 0.5) {
    const n = tutor.frame(0.5, { ...NIL, ...WHEN.night, night: true, carrying: true, damage: 0.5 })
    if (n?.type === 'hide') last = t
    if (n?.type === 'show') { assert.ok(t - last >= GAP - 0.5, 'a minute between two'); shown++ }
  }
  assert.equal(shown, 3 * TIMES)
  assert.ok(AGAIN > GAP + STAY)
})

test('a chase has its own lessons, and only those', () => {
  const tutor = createLessons(store())
  run(tutor, WHEN.radio, 1)
  const news = run(tutor, { ...WHEN.radio, heat: 2 }, 20)
  assert.equal(news[0].type, 'hide', 'the radio can wait')
  assert.equal(news[1].lesson.id, 'chase', 'and the stars cannot wait a minute')
  assert.equal(run(tutor, WHEN.radio, 1)[0].type, 'hide', 'the chase is over')
  const other = createLessons(store())
  for (const l of LESSONS) if (!l.always) assert.equal(run(other, { ...WHEN[l.id], heat: 1, hideout: false }, 1).some((n) => n.lesson.id === l.id), false, l.id)
})

test('nothing while something else is going on', () => {
  const tutor = createLessons(store())
  assert.deepEqual(run(tutor, { ...WHEN.give, busy: true }, 60), [])
  assert.equal(run(tutor, WHEN.give, 1).length, 1)
  assert.equal(run(tutor, { ...WHEN.give, busy: true }, 1)[0].type, 'hide')
})

test('off for somebody who has driven an hour, unless he wants it; the switch is remembered', () => {
  const s = store(), old = createLessons(s, { played: VETERAN })
  assert.equal(old.on, false)
  assert.deepEqual(run(old, WHEN.night, 5), [])
  assert.deepEqual(old.did('gift'), [], 'and no money for what he has long known')
  old.on = true
  assert.equal(createLessons(s, { played: VETERAN * 9 }).on, true)
  const young = createLessons(s, { played: 0 })
  young.on = false
  assert.equal(createLessons(s, { played: 0 }).on, false)
  assert.equal(createLessons(store(), { played: 0 }).on, true)
})

test('all of them done pays the bag once, without what not everybody gets to', () => {
  const s = store(), tutor = createLessons(s)
  let last = 0
  for (const l of LESSONS.filter((x) => !x.extra)) {
    if (tutor.done(l.id)) continue
    let name = l.done.find((d) => !d.startsWith('key:'))
    if (!name) { for (let i = 0; i < 400 && tutor.now?.id !== l.id; i++) tutor.frame(1, { ...NIL, ...WHEN[l.id] }); name = l.done[0] }
    last += tutor.did(name).filter((d) => d.all).length
  }
  assert.equal(last, 1)
  assert.equal(tutor.all, true)
  assert.equal(createLessons(s).did('street-duel-run').some((d) => d.all), false)
})

test('a broken save is a new one', () => {
  for (const bad of ['{', 'null', '[]', '7', '{"done":7,"shown":[]}', '{"done":["nobody"],"shown":{"radio":-4}}']) {
    const tutor = createLessons(store({ [LESSONS_KEY]: bad }))
    assert.equal(tutor.count, 0, bad)
    assert.equal(run(tutor, WHEN.radio, 1).length, 1, bad)
  }
})

test('what finishes a lesson is made somewhere in the game', () => {
  const files = readdirSync(new URL('../public/', import.meta.url)).filter((f) => f.endsWith('.js') && f !== 'lessons.js' && f !== 'keymap.js'), src = files.map(read).join('\n')
  for (const l of LESSONS) for (const d of l.done) {
    if (d.startsWith('key:')) { assert.ok(KEYS.some((k) => k.codes.includes(d.slice(4))), l.id + ' ' + d); continue }
    assert.ok(src.includes("'" + d + "'"), l.id + ' waits for ' + d)
  }
})

test('every key the open world listens to is in the table, and the table is what the player reads', () => {
  const known = new Set(KEYS.flatMap((k) => k.codes)), world = read('world.js'), from = world.indexOf("e.code === 'Tab'"), to = world.indexOf("e.code === 'KeyL'", from)
  assert.ok(from > 0 && to > from)
  const used = new Set([...world.slice(from, to + 40).matchAll(/e\.code === '(\w+)'/g)].map((m) => m[1]))
  for (const f of ['kss.js', 'nightlife.js', 'netplay.js', 'phone.js', 'papers.js']) for (const m of read(f).matchAll(/e\.code === '(\w+)'/g)) used.add(m[1])
  assert.ok(used.size > 25)
  for (const code of used) assert.ok(known.has(code), code + ' is not in keymap.js')
  assert.equal(new Set(KEYS.map((k) => k.id)).size, KEYS.length)
  assert.equal(keyGroups().reduce((n, g) => n + g.keys.length, 0), KEYS.length)
  assert.ok(keyLine().startsWith('Keys: ') && keyLine().endsWith('.'))
  assert.equal(FIRST.length, 7)
  assert.equal(capOf('nobody'), '')
  assert.ok(world.includes('keyLine()') && world.includes('FIRST.map('))
})
