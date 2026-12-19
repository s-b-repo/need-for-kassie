import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { OFFICERS, ORDER, TAKES, BRIBE, createStops, startStop, pick, rate } from '../public/stops.js'

const seq = (...v) => { let i = 0; return () => v[i++ % v.length] }
const always = (x) => () => x

test('stops happen now and then while cruising, never in a chase, a race or at a standstill', () => {
  const s = createStops({ random: always(0) })
  assert.equal(s.frame(1, { speed: 15, hour: 22 }), null, 'not straight after the start')
  assert.ok(ORDER.includes(s.frame(200, { speed: 15, hour: 22 })))
  assert.equal(s.frame(10, { speed: 15, hour: 22 }), null, 'a gap between stops')
  const b = createStops({ random: always(0) })
  assert.equal(b.frame(300, { speed: 15, heat: 2 }), null)
  assert.equal(b.frame(300, { speed: 15, busy: true }), null)
  assert.equal(b.frame(300, { speed: 0 }), null)
  assert.ok(rate({ hour: 23, day: 6 }) > rate({ hour: 23, day: 2 }))
  assert.ok(rate({ hour: 23 }) > rate({ hour: 13 }))
  // About one a night every five minutes of driving: count over a long simulated cruise.
  const r = createStops(); let n = 0
  for (let t = 0; t < 3600 * 10; t++) if (r.frame(1, { speed: 15, hour: 22, day: 2 })) n++
  assert.ok(n > 40 && n < 120, `stops in ten night hours: ${n}`)
})

test('who stops you: no nose for dagga unless there is some; more cooldrink cops at month-end', () => {
  const count = (ctx) => { const c = {}; let x = 0; const rnd = () => (x = (x * 9301 + 49297) % 233280) / 233280; for (let i = 0; i < 6000; i++) { const k = pick(ctx, rnd); c[k] = (c[k] ?? 0) + 1 } return c }
  assert.equal(count({ hour: 12 }).smoker, undefined)
  assert.ok(count({ hour: 12, has: (i) => i === 'dagga' }).smoker > 300)
  assert.ok(count({ hour: 12, date: 28 }).cooldrink > count({ hour: 12, date: 10 }).cooldrink)
})

test('the cooldrink cop: R200 and go, haggle, or refuse and pay for it', () => {
  const s = startStop('cooldrink', { random: always(0.3) })
  assert.deepEqual(s.open.choices.map((c) => c.id), ['pay', 'haggle', 'refuse'])
  const r = s.choose('pay')
  assert.equal(r.pay, BRIBE); assert.equal(r.go, true); assert.deepEqual(r.docket, ['bribe'])
  assert.match(s.player, /^sbu-stop-cooldrink-\d$/)
  const h = startStop('cooldrink', { random: seq(0.3, 0.9) })
  const up = h.choose('haggle')
  assert.equal(up.done, false); assert.deepEqual(h.open.choices.map((c) => c.id), ['pay300', 'refuse'])
  assert.equal(h.choose('pay300').pay, 300)
  assert.equal(startStop('cooldrink', { random: seq(0.3, 0.1) }).choose('haggle').pay, 100)
  const f = startStop('cooldrink', { random: seq(0.3, 0.1) }).choose('refuse')
  assert.equal(f.pay, 500); assert.equal(f.go, true)
  assert.equal(startStop('cooldrink', { random: seq(0.3, 0.9) }).choose('refuse').search, true)
  assert.equal(s.choose('nonsense'), null)
})

test('the thirsty cop takes a quart, the smoker takes the dagga', () => {
  const t = startStop('thirsty', { has: (i) => i === 'quart', random: always(0.2) })
  assert.ok(t.open.choices.some((c) => c.id === 'quart'))
  const q = t.choose('quart')
  assert.equal(q.take, 'quart'); assert.equal(q.pay, 0); assert.equal(q.go, true)
  const dry = startStop('thirsty', { random: always(0.2) })
  assert.ok(!dry.open.choices.some((c) => c.id === 'quart'))
  const blow = startStop('thirsty', { bac: 0.12, random: always(0.5) })
  assert.equal(blow.choose('refuse').done, false)
  assert.deepEqual(blow.choose('blow').laws, ['drunk-driving'])
  const sm = startStop('smoker', { has: (i) => i === 'dagga', random: always(0.2) })
  assert.equal(sm.choose('dagga').take, 'dagga')
  assert.ok(!startStop('smoker', { random: always(0.2) }).open.choices.some((c) => c.id === 'dagga'))
})

test('the lazy cop waves you on even when you are drunk', () => {
  const l = startStop('lazy', { bac: 0.2, random: always(0.1) })
  assert.match(l.open.line, /^stop-lazy-drunk-wave-01$/)
  const r = l.choose('drive')
  assert.equal(r.go, true); assert.deepEqual(r.laws, [])
})

test('by the book: the breath test, and a bribe that may be a sting', () => {
  assert.equal(startStop('book', { bac: 0.02, random: always(0.5) }).choose('blow').go, true)
  const over = startStop('book', { bac: 0.09, random: always(0.5) }).choose('blow')
  assert.equal(over.go, false); assert.deepEqual(over.laws, ['drunk-driving'])
  assert.deepEqual(startStop('book', { random: seq(0.5, 0.1) }).choose('bribe').docket, ['bribe'])
  assert.deepEqual(startStop('book', { random: seq(0.5, 0.17) }).choose('bribe').docket, ['sting'])
  const no = startStop('book', { bac: 0.1, random: seq(0.5, 0.9, 0.5) }).choose('bribe')
  assert.deepEqual(no.docket, ['bribe-refused']); assert.deepEqual(no.laws, ['drunk-driving'])
})

test('the joker: blood in your alcohol, and sometimes a broken machine', () => {
  const j = startStop('joker', { bac: 0.07, random: always(0.2) })
  assert.match(j.open.text, /blood in your alcohol/)
  assert.match(j.player, /^sbu-stop-blood-\d$/)
  const g = j.choose('blow')
  assert.equal(g.done, false)
  assert.equal(j.choose('generous').pay, BRIBE)
  const sober = startStop('joker', { bac: 0, random: always(0.2) }).choose('blow')
  assert.equal(sober.go, true); assert.match(sober.text, /blood in your alcohol/)
})

test('every line a stop can say is recorded', () => {
  const doc = JSON.parse(readFileSync(new URL('../public/assets/soundstage.json', import.meta.url)))
  const ids = new Set((doc.lines ?? []).map((l) => l.id))
  for (const [officer, parts] of Object.entries(TAKES)) {
    assert.ok(OFFICERS[officer])
    for (const [part, n] of Object.entries(parts))
      for (let i = 1; i <= n; i++) assert.ok(ids.has(`stop-${officer}-${part}-${String(i).padStart(2, '0')}`), `stop-${officer}-${part}-${i}`)
  }
  for (const [part, n] of [['cooldrink', 3], ['lazy', 2], ['blood', 2]]) for (let i = 1; i <= n; i++) assert.ok(ids.has(`sbu-stop-${part}-${i}`), `sbu-stop-${part}-${i}`)
})
