import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStreetCrew, createDanceOff, createInvites, emotePose, readDance, EMOTES, KEYS, PERFECT, GOOD } from '../public/dance.js'
import { ITEMS } from '../public/inventory.js'

const wallet = (cash) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } })

test('street crews dance in the day and challenge you once you have tipped enough', () => {
  const crew = createStreetCrew({ random: () => 0 })
  assert.equal(crew.dancing(14, 3), true)
  assert.equal(crew.dancing(22, 3), false)
  assert.equal(crew.dancing(10, 6), true, 'earlier on a Saturday')
  const w = wallet(1000)
  assert.equal(crew.tip(5, w).ok, false)
  assert.equal(crew.tip(200, w).challenge, false)
  const t = crew.tip(100, w)
  assert.equal(t.challenge, true); assert.match(t.line, /^dance-crew-challenge-0\d$/)
  assert.equal(crew.tip(100, w).challenge, false, 'only once')
  assert.equal(w.cash, 600)
})

test('a dance-off: the same chart from the same seed, grades by timing, a winner at the end', () => {
  const a = createDanceOff({ seed: 42, skill: 0.4 }), b = createDanceOff({ seed: 42, skill: 0.4 })
  assert.deepEqual(a.chart.map((c) => [c.t, c.key]), b.chart.map((c) => [c.t, c.key]))
  assert.ok(a.chart.length >= 32)
  for (const c of a.chart) assert.ok(KEYS.includes(c.key))
  const [first, second] = a.chart
  assert.equal(a.press(first.key, first.t + PERFECT / 2), 'perfect')
  assert.equal(a.press(second.key, second.t + (PERFECT + GOOD) / 2), 'good')
  assert.equal(a.press('left', first.t + 30), null, 'no beat near')
  assert.equal(a.result(0), null, 'not over yet')
  // Play the rest perfectly: a perfect dancer beats a middling rival.
  for (const c of a.chart.slice(2)) a.press(c.key, c.t)
  const r = a.result()
  assert.equal(r.won, true); assert.ok(r.prize >= 500); assert.equal(r.best, a.chart.length, "an unbroken combo from the first beat")
  // Sit it out: every beat is a miss, and the rival wins.
  const lazy = createDanceOff({ seed: 42, skill: 0.4 })
  assert.equal(lazy.frame(lazy.end).length, lazy.chart.length)
  assert.equal(lazy.result().won, false)
  // The wrong key on a beat is a miss.
  const c = createDanceOff({ seed: 7 })
  const k = c.chart[0], wrong = KEYS.find((x) => x !== k.key)
  assert.equal(c.press(wrong, k.t), 'miss')
})

test('car dances: a hop lifts on the beat, lights flash, the rest stays still', () => {
  assert.ok(emotePose('hop', 0.05).lift > 0)
  assert.equal(emotePose('hop', 0.4).lift, 0)
  const flashes = [0, 0.1, 0.3, 0.4].map((t) => emotePose('lights', t).lights)
  assert.ok(flashes.includes(0) && flashes.includes(1))
  assert.deepEqual(emotePose('none', 1), { lift: 0, roll: 0, pitch: 0, lights: 0, rev: 0 })
  assert.ok(Math.abs(emotePose('sway', 0.25).roll) > 0)
})

test('online dance-offs need both players: an invite each way, the same seed, and invites lapse', () => {
  let now = 0
  const me = 'a'.repeat(64), you = 'b'.repeat(64), them = 'c'.repeat(64)
  const mine = createInvites({ now: () => now }), yours = createInvites({ now: () => now })
  assert.equal(mine.see(you, { invite: me }, me), null, 'their invite alone starts nothing')
  mine.invite(you)
  assert.deepEqual(mine.fields(), { invite: you })
  assert.equal(mine.see(you, {}, me), null, 'until they ask too')
  assert.equal(mine.see(them, { invite: me }, me), null, 'someone else asking does not count')
  yours.invite(me)
  const a = mine.see(you, yours.fields(), me)
  assert.equal(a.start, true)
  assert.equal(mine.see(you, yours.fields(), me), null, 'a dance-off starts once')
  // Their state crossed ours on the wire: our invite is still in our state, so they start too.
  assert.deepEqual(mine.fields(), { invite: you })
  const b = yours.see(me, mine.fields(), you)
  assert.equal(b?.start, true, 'the other player starts as well')
  assert.equal(a.seed, b.seed, 'both get the same chart')
  const late = createInvites({ now: () => now })
  late.invite(you); now += 21000
  assert.equal(late.to, null); assert.deepEqual(late.fields(), {})
  assert.equal(mine.invite('<not an id>'), false)
})

test('readDance keeps only well-formed dance fields from another player', () => {
  assert.deepEqual(readDance({ emote: 1, invite: 'f'.repeat(64) }), { emote: EMOTES[1], invite: 'f'.repeat(64) })
  assert.deepEqual(readDance({ emote: 99, invite: 'nope' }), {})
  assert.deepEqual(readDance(null), {})
})

test('hold-up cargo is all inventory items', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../public/holdups.js', import.meta.url), 'utf8')
  const ids = JSON.parse(src.match(/const CARGO = (\[[^\]]+\])/)[1].replace(/'/g, '"'))
  for (const id of ids) assert.ok(ITEMS[id], id)
})
