import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { CAST, DAWN, FIRST, KEY, LONG, REMARKS, REST, SCRIPT, createOpenMic, early } from '../public/openmic.js'
import { HOOT, LAST, TEMPERS, voiceId, voiceOf } from '../public/reactions.js'
import { FIGURES } from '../public/walkers.js'

const talk = new URL('../public/assets/talk/', import.meta.url)
const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }

test('the script runs about ten minutes, in order, and every line has its voice', () => {
  assert.ok(LONG >= 590 && LONG <= 630)
  SCRIPT.forEach(([at, who, text], i) => {
    assert.ok(!i || at > SCRIPT[i - 1][0], text)
    assert.ok(CAST[who], who)
    assert.ok(existsSync(new URL(voiceId(who + text) + '-r.ogg', talk)), text)
  })
  assert.match(SCRIPT[0][2], /hot hun/)
  assert.ok(SCRIPT.some(([, , t]) => /suspected murder/.test(t)))
})

test('it is rare, waits for a quiet moment, and does not come back for days', () => {
  let at = 1e12
  const mic = createOpenMic({ storage: box(), random: () => 0, now: () => at })
  for (let i = 0; i < FIRST; i++) assert.equal(mic.frame(1), null)
  for (let i = 0; i < 300; i++) assert.equal(mic.frame(1, { free: false }), null)
  let started = 0
  for (let i = 0; i < 200 && !started; i++) if (mic.frame(1) === 'start') started = 1
  assert.equal(started, 1)
  while (mic.live) mic.frame(1)
  for (let i = 0; i < 2000; i++) assert.notEqual(mic.frame(1), 'start')
  at += REST + 1
  let again = 0
  for (let i = 0; i < 200 && !again; i++) if (mic.frame(1) === 'start') again = 1
  assert.equal(again, 1)
  const never = createOpenMic({ random: () => 0.9 })
  for (let i = 0; i < 20000; i++) assert.equal(never.frame(1), null)
})

test('every line is said once, it waits while the radio is busy, and fewer patrols are out', () => {
  const said = []
  let busy = false
  const mic = createOpenMic({ tell: (l) => !busy && !!said.push(l.text) })
  assert.equal(mic.away, 0)
  mic.start()
  for (let i = 0; i < 100; i++) mic.frame(1)
  const n = said.length, t = mic.at
  busy = true
  for (let i = 0; i < 60; i++) mic.frame(1)
  assert.equal(said.length, n)
  busy = false
  for (let i = 0; i < 60; i++) mic.frame(1, { clear: false })
  assert.ok(mic.at < t + 15)
  let end = null
  for (let i = 0; i < 700 && !end; i++) { end = mic.frame(1); if (mic.live && mic.at > 100) assert.ok(mic.away > 0.5) }
  assert.equal(end, 'end')
  assert.deepEqual(said, SCRIPT.map((l) => l[2]))
})

test('the whole next day is about it, also after a reload, and then it is old news', () => {
  const storage = box()
  let mic = createOpenMic({ storage })
  mic.start()
  while (mic.live) mic.frame(1, { hours: 21 })
  const seen = []
  let hours = 21
  const run = (h) => { for (let i = 0; i < h * 20; i++) { hours = (hours + 0.05) % 24; const n = mic.frame(0.1, { hours }); if (n) seen.push([n, Math.round(hours)]) } }
  run(8)
  assert.equal(mic.after, false)
  run(2)
  assert.deepEqual(seen, [['next-day', DAWN]])
  assert.ok(mic.after && mic.away > 0)
  assert.ok(JSON.parse(storage.getItem(KEY)).morning)
  mic = createOpenMic({ storage })
  assert.ok(mic.after)
  run(12)
  assert.ok(mic.after)
  run(14)
  assert.equal(mic.after, false)
  assert.equal(mic.away, 0)
})

test('people have plenty to say about it, and do not repeat themselves', () => {
  const mic = createOpenMic()
  assert.ok(early('Thirteen years! And two children!', 24) && !early('Thirteen years! And two children!', 70))
  mic.start()
  for (let i = 0; i < 40; i++) assert.ok(!/pot|tripe|captain/.test(mic.remark('live') + mic.remark('job')))
  mic.frame(500)
  for (const k of ['live', 'job', 'after']) {
    for (let i = 0; i < 40; i++) mic.remark(k === 'after' ? 'live' : 'after')
    const all = REMARKS[k].map(() => mic.remark(k))
    assert.equal(new Set(all).size, REMARKS[k].length)
  }
  for (const t of [...REMARKS.live, ...REMARKS.after]) for (const s of ['m', 'm2', 'm3', 'f', 'f2', 'f3']) assert.ok(existsSync(new URL(voiceId(t) + '-' + s + '.ogg', talk)), t)
})

test('people on the pavement each have a voice of their own', () => {
  for (const t of TEMPERS) for (const line of [...HOOT[t].flat(), LAST[t][1]].flat()) if (!/^\*[^*]+\*$/.test(line)) for (const s of ['m', 'm2', 'm3', 'f', 'f2', 'f3']) assert.ok(existsSync(new URL(voiceId(line) + '-' + s + '.ogg', talk)), line)
  const rates = new Set(), sexes = new Set()
  for (let i = 0; i < 60; i++) { const v = voiceOf({ kind: i % FIGURES.length, seed: (i * 0.137) % 1 }); rates.add(v.rate.toFixed(3)); sexes.add(v.sex); assert.ok(v.rate > 0.78 && v.rate < 1.25) }
  assert.ok(rates.size > 40)
  assert.equal(sexes.size, 2)
  const p = { kind: 3, seed: 0.4 }
  assert.deepEqual(voiceOf(p), voiceOf(p))
})
