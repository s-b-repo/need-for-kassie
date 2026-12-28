import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createPrecincts, stationsOf, TRAITS, PRECINCTS_KEY, STEPS, COOL } from '../public/precincts.js'

const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const map = (f) => JSON.parse(readFileSync(new URL('../public/map/' + f, import.meta.url)))
const rows = map('shops.json').police, places = map('index.json').places
const suburbAt = (x, z) => { let best = null, d = 4000; for (const p of places) { const k = Math.hypot(p[2] - x, -p[3] - z); if (k < d) { d = k; best = p } } return best }
const all = stationsOf(rows, suburbAt)

test('128 stations, each with a name of its own that is not the one on the map, a commander and a trait', () => {
  assert.equal(all.length, 128)
  assert.equal(new Set(all.map((s) => s.name)).size, 128)
  assert.ok(all.every((s) => s.name.startsWith('KSS ') && s.commander.split(' ').length >= 3 && TRAITS[s.trait]))
  assert.ok(new Set(all.map((s) => s.commander)).size > 115)
  for (const t of Object.keys(TRAITS)) assert.ok(all.filter((s) => s.trait === t).length > 18, t)
  assert.deepEqual(stationsOf(rows, suburbAt), all, 'and the same every time')
})

test('what he does on its ground draws its attention, and a quarter of it next door', () => {
  const p = createPrecincts(store(), all), s = all[10]
  assert.equal(p.at(s.x, s.z), s)
  assert.equal(p.earn(40, s.x, s.z), null)
  assert.equal(p.attention(s.id), 20)
  assert.equal(p.earn(20, s.x, s.z), s, 'over 25 it is said')
  const others = p.hot().filter((q) => q.id !== s.id)
  assert.ok(others.length && others.every((q) => q.attention === 7.5))
  assert.equal(p.earn(500, s.x, s.z), s); assert.equal(p.attention(s.id), 100)
})

test('the steps change patrols, plates and traps, the roadblock and the star', () => {
  const p = createPrecincts(store(), all), s = all.find((q) => q.trait === 'lazy'), e = () => p.effects(s.id)
  assert.deepEqual([e().patrols, e().grace, e().traps, e().roadblock, e().open], [1, 1, 1, false, 0])
  const to = (n) => { p.cool(s.id, 100); p.earn(n * 2, s.x, s.z) }
  to(STEPS[0]); assert.ok(e().patrols > 1 && e().grace === 1)
  to(STEPS[1]); assert.ok(e().grace === 0.5 && e().traps === 2 && !e().roadblock)
  to(STEPS[2]); assert.ok(e().roadblock && !e().open)
  to(STEPS[3]); assert.equal(e().open, 1)
  assert.ok(e().patrols < 2.5 && e().border)
  assert.equal(p.effects(all.find((q) => q.trait === 'hungry').id).bribe, 0.5)
})

test('it fades by the hour, half as fast with a hunter, and is gone from the save at nothing', () => {
  const s = store(), p = createPrecincts(s, all), a = all.find((q) => q.trait === 'book'), b = all.find((q) => q.trait === 'hunter' && Math.hypot(q.x - a.x, q.z - a.z) > 20000)
  p.tick(100); p.earn(80, a.x, a.z); p.earn(80, b.x, b.z)
  p.tick(105)
  assert.equal(p.attention(a.id), 20); assert.equal(p.attention(b.id), 30)
  p.tick(200); p.save()
  assert.deepEqual(JSON.parse(s.m.get(PRECINCTS_KEY)).hot, {})
})

test('the braai: once a day, and the others count too', () => {
  const s = store(), p = createPrecincts(s, all), a = all[3]
  p.earn(100, a.x, a.z)
  assert.ok(p.braai(a.id, 4) && !p.braai(a.id, 4)); assert.equal(p.attention(a.id), 50 - COOL.braai)
  assert.ok(!createPrecincts(s, all).braai(a.id, 4)); assert.ok(p.braai(a.id, 5))
  assert.equal(p.cool(a.id, COOL.crime), COOL.crime)
})

test('its ground on the map holds the station and none of the others', () => {
  const p = createPrecincts(store(), all)
  const has = (poly, x, z) => { let on = false; for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) if (poly[i + 1] > z !== poly[j + 1] > z && x < ((poly[j] - poly[i]) * (z - poly[i + 1])) / (poly[j + 1] - poly[i + 1]) + poly[i]) on = !on; return on }
  for (const s of all) { const c = p.cell(s.id); assert.ok(c.length >= 6 && has(c, s.x, s.z), s.name); assert.ok(!all.some((q) => q !== s && has(c, q.x, q.z)), s.name) }
})

test('the station he is on is the nearest one, wherever he drives', () => {
  const p = createPrecincts(store(), all)
  let x = 0, z = 20000
  for (let i = 0; i < 3000; i++) { x += Math.sin(i / 90) * 40; z += Math.cos(i / 130) * 40; const near = all.reduce((a, s) => (Math.hypot(s.x - x, s.z - z) < Math.hypot(a.x - x, a.z - z) ? s : a)); const got = p.at(x, z); assert.ok(got === near || (got === null && Math.hypot(near.x - x, near.z - z) >= 9000)) }
})

test('damaged saves', () => {
  for (const bad of ['{', '[]', 'null', '{"hot":{"3":"x","999":50,"4":1e9,"5":-3},"at":"no","ate":7}']) { const p = createPrecincts(store({ [PRECINCTS_KEY]: bad }), all); p.tick(5); assert.ok(p.hot().every((s) => s.attention <= 100 && s.attention > 0)) }
})
