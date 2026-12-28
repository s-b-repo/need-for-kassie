// The KSS officers with names (public/kssfaces.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createFaces, FACES, KEY, LEAVE, DESK, ON_ROAD } from '../public/kssfaces.js'
import { createTakedowns, bountyFor } from '../public/takedowns.js'
import { rng } from '../public/roam.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const unit = (kind, x = 0, more = {}) => ({ kind, role: 0, car: { x, z: 0 }, ...more })
const all = () => ['patrol', 'kestrel', 'tactical', 'rhino'].map((k, i) => unit(k, i * 30))
// A chase that this officer is sent to: everybody else is on leave, as the save says.
const only = (id, more = {}) => {
  const s = store(), book = Object.fromEntries(FACES.map((f) => [f.id, { leaveUntil: 40 }]))
  book[id] = { ...more }
  s.setItem(KEY, JSON.stringify(book))
  return { s, faces: createFaces(s, { random: rng(1) }) }
}

test('ten officers, each with a name, a car, a nerve, a flaw and a favourite', () => {
  assert.equal(FACES.length, 10)
  for (const k of ['id', 'nick', 'last']) assert.equal(new Set(FACES.map((f) => f[k])).size, 10)
  for (const f of FACES) {
    assert.ok(f.temper >= 0.5 && f.temper <= 1.8, f.id)
    assert.ok(['patrol', 'kestrel', 'tactical', 'rhino'].includes(f.kind))
    assert.ok(['box', 'pit', 'rolling', 'funnel', 'net', 'ram'].includes(f.play))
    for (const k of ['about', 'come', 'win', 'lose']) assert.ok(f[k].length > 1)
    assert.ok(!(f.honest && f.hungry))
  }
  // Nobody from the story has a second life here.
  const saga = readFileSync(new URL('../public/saga.js', import.meta.url), 'utf8') + readFileSync(new URL('../STORY.md', import.meta.url), 'utf8')
  for (const f of FACES) assert.ok(!new RegExp('\\b' + f.last + '\\b').test(saga), f.last)
})

test('one a chase, from two stars, in a car of their own kind', () => {
  for (let seed = 1; seed < 40; seed++) {
    const faces = createFaces(store(), { random: rng(seed) }), units = all()
    assert.equal(faces.join(units, 1, 10, 0.25), null)
    const now = faces.join(units, 2, 10, 0.25)
    assert.equal(now.unit.kind, now.face.kind)
    assert.equal(now.unit.temper, now.face.temper)
    for (let i = 0; i < 200; i++) assert.equal(faces.join(units, 6, 10, 0.25), null)
    assert.equal(units.filter((u) => u.face).length, 1)
    assert.equal(faces.list(10).filter((o) => o.met).length, 1)
  }
  const faces = createFaces(store(), { random: rng(2) })
  assert.equal(faces.join([unit('patrol', 0, { firm: 'response' }), unit('patrol', 0, { role: 3 }), unit('military')], 8, 10, 30), null, 'not a firm, a roadblock or the army')
})

test('who has no car of their kind on the road is waited for, and not for ever', () => {
  const { faces } = only('ndaba'), units = [unit('patrol')]
  assert.equal(faces.join(units, 2, 10, 5), null)
  units.push(unit('rhino'))
  assert.equal(faces.join(units, 6, 10, 5).face.id, 'ndaba')
  for (let seed = 1; seed < 30; seed++) {
    const f = createFaces(store(), { random: rng(seed) }), cars = [unit('patrol')]
    let came = null
    for (let i = 0; i < 100 && !came; i++) came = f.join(cars, 2, 10, 0.25)
    assert.equal(came.face.kind, 'patrol')
  }
})

test('a car that peels away brings the same officer back, unsaid', () => {
  const { faces } = only('nkuna'), first = [unit('patrol')]
  assert.ok(faces.join(first, 2, 10, 0.25))
  const next = [unit('patrol', 300)]
  assert.equal(faces.join(next, 2, 10, 0.25), null)
  assert.equal(next[0].face, 'nkuna')
  assert.equal(faces.now.unit, next[0])
})

test('caught by the nearest: rivalry, promotion, and a faster car', () => {
  const { s, faces } = only('nkuna')
  for (let i = 1; i <= 6; i++) {
    const u = [unit('patrol', 20), unit('kestrel', 40)]
    assert.ok(faces.join(u, 3, 10, 0.25), 'chase ' + i)
    const n = faces.caught(u, { x: 0, z: 0 }), near = u.find((x) => x.face).kind
    if (near === 'kestrel') { u[1].car.x = 1; assert.equal(n, null, 'somebody else was nearer'); assert.ok(faces.caught(u, { x: 0, z: 0 })) }
    else assert.equal(n.promoted, i === 3)
    assert.equal(faces.list(10)[0].grudge, Math.min(5, i))
    faces.over()
  }
  assert.equal(createFaces(s).list(10)[0].kind, 'kestrel')
  assert.equal(createFaces(s).list(10)[0].wins, 6)
})

test('wrecked: a step back, two days of leave, and after the third a desk with a phone', () => {
  const { s } = only('botha', { grudge: 3, rank: 1, wins: 3, owes: true })
  let hours = 10, faces
  for (let i = 1; i <= 3; i++) {
    // The others stay on leave.
    const book = JSON.parse(s.getItem(KEY))
    for (const id in book) if (id !== 'botha') book[id].leaveUntil = hours + 40
    s.setItem(KEY, JSON.stringify(book))
    faces = createFaces(s, { random: rng(1) })
    const u = [unit('kestrel', 20)]
    assert.ok(faces.join(u, 3, hours, 0.25))
    assert.equal(faces.bounty(u[0]), i === 1 ? 2 : 1, 'paid back once')
    assert.equal(faces.wrecked(unit('kestrel'), hours), null, 'somebody else’s car')
    const n = faces.wrecked(u[0], hours)
    assert.equal(n.paid, i === 1)
    assert.equal(n.desk, i === 3)
    assert.equal(faces.join([unit('kestrel')], 5, hours, 30), null, 'nobody else comes in this chase')
    assert.equal(faces.bounty(u[0]), 1)
    faces.over()
    const o = createFaces(s).list(hours + 1).find((x) => x.face.id === 'botha')
    assert.equal(o.where, i === 3 ? 'desk' : 'leave')
    assert.equal(o.until, hours + (i === 3 ? DESK : LEAVE))
    if (i < 3) { assert.equal(faces.desk(hours), null); hours = 10 + LEAVE * i }
  }
  assert.equal(faces.desk(hours).id, 'botha')
  assert.equal(faces.desk(hours + DESK), null, 'and one day back')
})

test('a few always stay on the road', () => {
  const s = store(), book = Object.fromEntries(FACES.map((f) => [f.id, { losses: 2 }]))
  s.setItem(KEY, JSON.stringify(book))
  const faces = createFaces(s, { random: rng(5) })
  let desks = 0
  for (let i = 0; i < 10; i++) {
    const units = all()
    if (!faces.join(units, 6, 10, 30)) break
    if (faces.wrecked(faces.now.unit, 10).desk) desks++
    faces.over()
  }
  assert.ok(desks <= FACES.length - ON_ROAD, desks + ' at desks')
})

test('what a cooldrink costs with them, and the roadblocks of the one with the forms', () => {
  const at = (id) => { const { faces } = only(id), u = all(); faces.join(u, 6, 10, 0.25); return { faces, u: faces.now.unit, other: u.find((x) => !x.face) } }
  let r = at('jantjies'); assert.equal(r.faces.bribe(r.u), 0.5); assert.equal(r.faces.bribe(r.other), 1); assert.equal(r.faces.bribe(null), 1)
  r = at('fourie'); assert.equal(r.faces.bribe(r.u), 0)
  r = at('hendricks'); assert.equal(r.faces.block, 0.7); r.faces.over(); assert.equal(r.faces.block, 1)
  const t = createTakedowns(store())
  assert.equal(t.wrecked({ kind: 'patrol', byPlayer: true, stars: 2, times: 2 })[0].bounty, 2 * bountyFor('patrol', 2, 1))
})

test('a damaged save is ten strangers, and a clock set back lets nobody sit at home for ever', () => {
  for (const bad of ['{', '7', 'null', '{"nkuna":3,"botha":{"wins":-4,"losses":"x","grudge":99,"rank":7,"leaveUntil":"x"}}']) {
    const s = store()
    s.setItem(KEY, bad)
    for (const o of createFaces(s).list(5)) assert.ok(o.wins >= 0 && o.losses >= 0 && o.grudge <= 5 && o.rank <= 1 && o.where === 'road')
  }
  const s = store()
  s.setItem(KEY, JSON.stringify({ zondi: {}, nkuna: { leaveUntil: 9000 } }))
  assert.equal(createFaces(s).list(5)[0].where, 'road')
})
