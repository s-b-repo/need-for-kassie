// A street duel (public/duels.js): levelling up, the go, the ways to win and to lose it, the money.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createDuel, stakeFor, formPace, whoComes, LEVEL, LEAD, HELD, OFF, WAIT, EARLY, LEAST } from '../public/duels.js'
import { createLadder } from '../public/ladder.js'

const DT = 1 / 20
// Both drive along the way at their speeds for so many seconds; the news on the way.
function drive(duel, me, them, seconds, more = {}) {
  const out = []
  for (let t = 0; t < seconds && duel.state !== 'over'; t += DT) {
    me.s += me.speed * DT
    them.s += them.speed * DT
    out.push(...duel.step(DT, { ...me, ...more.me }, { ...them, ...more.them }))
  }
  return out
}
const pair = (a = 20, b = 20, gap = 0) => [{ s: 100 + gap, speed: a }, { s: 100, speed: b }]
const go = (gate = 2000, a = 20, b = 20) => { const d = createDuel({ gate }), [me, them] = pair(); const n = drive(d, me, them, LEVEL + 0.2); me.speed = a; them.speed = b; return { d, me, them, n } }

test('level for three seconds, then it goes', () => {
  const { d, n } = go()
  assert.deepEqual(n.map((x) => x.type + (x.n ?? '')), ['count3', 'count2', 'count1', 'go'])
  assert.equal(d.state, 'run')
})

test('it does not go for two who stand, or who are apart, and is called off after a while', () => {
  for (const [me, them] of [pair(5, 5), pair(20, 20, 60), pair(20, 4)]) {
    const d = createDuel(), n = drive(d, me, them, WAIT + LEVEL + 1)
    assert.ok(!n.some((x) => x.type === 'go'))
    assert.deepEqual(d.result, { type: 'off', why: 'apart' })
  }
  const d = createDuel(), [me, them] = pair()
  assert.deepEqual(d.step(DT, me, { ...them, gone: true }), [{ type: 'off', why: 'gone' }])
})

test('away before the go: the count starts again, and the third time it is off', () => {
  const d = createDuel(), [me, them] = pair()
  let early = 0
  for (let i = 0; i < EARLY; i++) {
    me.s = them.s; me.speed = 20
    drive(d, me, them, 1.5)
    me.speed = 40
    const n = drive(d, me, them, 1.4)
    early += n.filter((x) => x.type === 'early').length
  }
  assert.equal(early, EARLY - 1)
  assert.deepEqual(d.result, { type: 'off', why: 'early' })
})

test('won at the gate, or by a lead, and lost the same way', () => {
  let r = go(1200, 40, 38)
  let n = drive(r.d, r.me, r.them, 60)
  assert.deepEqual([n.at(-1).won, n.at(-1).why], [true, 'gate'])
  assert.equal(n.at(-1).close, false)
  r = go(1200, 39.5, 40)
  n = drive(r.d, r.me, r.them, 60)
  assert.deepEqual([n.at(-1).won, n.at(-1).why, n.at(-1).close], [false, 'gate', true])
  r = go(9000, 60, 30)
  n = drive(r.d, r.me, r.them, 60)
  assert.deepEqual([n.at(-1).won, n.at(-1).why], [true, 'lead'])
  assert.ok(r.d.gap >= LEAD + 28 * HELD && r.d.gap < LEAD + 32 * HELD, 'it has to hold for a moment: ' + r.d.gap)
  r = go(9000, 30, 60)
  assert.equal(drive(r.d, r.me, r.them, 60).at(-1).won, false)
  assert.equal(drive(r.d, r.me, r.them, 5).length, 0, 'over is over')
})

test('off the road too long loses it; back in time does not', () => {
  let r = go(9000)
  let n = drive(r.d, r.me, r.them, OFF - 1, { me: { off: true } })
  assert.equal(n.filter((x) => x.type === 'road').length, 1, 'said once')
  assert.equal(r.d.state, 'run')
  drive(r.d, r.me, r.them, 1)
  drive(r.d, r.me, r.them, OFF - 1, { me: { off: true } })
  assert.equal(r.d.state, 'run', 'counted from the last time he left it')
  n = drive(r.d, r.me, r.them, 2, { me: { off: true } })
  assert.deepEqual([n.at(-1).won, n.at(-1).why], [false, 'road'])
})

test('a wreck decides it, for either, and a duel does not last for ever', () => {
  let r = go()
  assert.equal(drive(r.d, r.me, r.them, 1, { them: { out: true } }).at(-1).won, true)
  r = go()
  assert.equal(drive(r.d, r.me, r.them, 1, { me: { wrecked: true } }).at(-1).won, false)
  r = go(1e6, 20, 20)
  r.me.s += 20
  const n = drive(r.d, r.me, r.them, 260)
  assert.deepEqual([n.at(-1).won, n.at(-1).why, n.at(-1).close], [true, 'time', true])
})

test('the lead is news when it changes hands, not at every metre', () => {
  const { d, me, them } = go(1e5, 30, 30)
  const seen = []
  for (let k = 0; k < 40; k++) { me.speed = k % 2 ? 31 : 29; seen.push(...drive(d, me, them, 0.5)) }
  assert.equal(seen.filter((n) => n.type === 'lead').length, 0)
  me.speed = 24
  assert.deepEqual(drive(d, me, them, 3).filter((n) => n.type === 'lead').map((n) => n.mine), [false])
  me.speed = 40
  assert.deepEqual(drive(d, me, them, 4).filter((n) => n.type === 'lead').map((n) => n.mine), [true])
})

test('the stake: by the place, never more than half of what he has, nothing from an empty wallet', () => {
  assert.deepEqual(stakeFor(16, 1e6), { stake: 1000, free: false })
  assert.deepEqual(stakeFor(1, 1e6), { stake: 10000, free: false })
  assert.deepEqual(stakeFor(1, 9000), { stake: 4500, free: false })
  assert.deepEqual(stakeFor(8, 0), { stake: 0, free: true })
  assert.deepEqual(stakeFor(8, -50), { stake: 0, free: true })
  for (const cash of [0, 300, 999, 1000, 1700, 25000]) { const s = stakeFor(5, cash).stake; assert.ok(s === 0 || (s >= LEAST && s <= cash / 2), cash + ' ' + s) }
})

test('they follow his form: quicker after wins, slower after defeats, within bounds', () => {
  assert.equal(formPace([]), 0)
  assert.ok(formPace([true]) > 0 && formPace([true, true, true]) <= 0.05)
  assert.ok(formPace([false]) < 0 && formPace([false, false, false, false]) >= -0.08)
  assert.equal(formPace([false, false, true, true, true]), formPace([true, true, true]), 'only the last three count')
})

test('who turns up: the one right above most of all, then grudges and neighbours', () => {
  const l = createLadder(null), n = {}
  l.raced({ met: [{ id: 'tumi', beaten: true }] })
  l.feel('mpho', 5)
  let a = 7
  const random = () => { a = (a * 16807) % 2147483647; return a / 2147483647 }
  for (let i = 0; i < 4000; i++) { const id = whoComes(l.list(), l.rank, random); n[id] = (n[id] ?? 0) + 1 }
  const order = Object.entries(n).sort((x, y) => y[1] - x[1]).map(([id]) => id)
  assert.equal(order[0], l.above.id)
  assert.equal(order[1], 'mpho')
  assert.ok(n.ayesha < 100, 'hardly ever the top')
  assert.equal(whoComes(l.list(), l.rank, random, (id) => id !== 'jaco'), 'jaco')
  assert.equal(whoComes([], 5, random), null)
})
