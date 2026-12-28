// The message line and the cards (toasts.js): nothing important is lost, and nothing waits for long.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createToasts, createCards, reading, KEEP, STALE, WAITING, HONOURS } from '../public/toasts.js'

const money = (n) => 'R' + String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
function desk() {
  let t = 100
  const shown = []
  const toasts = createToasts({ show: (text, more) => shown.push([text, more]), now: () => t, money, stamp: () => 'day 1' })
  return { toasts, shown, last: () => shown.at(-1)[0], more: () => shown.at(-1)[1], go(s, step = 0.05) { for (let k = 0; k < Math.round(s / step); k++) { t += step; toasts.frame() } }, at: (n) => { t = n } }
}

test('a line shows at once, stays for its seconds and goes', () => {
  const d = desk()
  d.toasts.say('Hard landing', 2)
  assert.equal(d.last(), 'Hard landing')
  d.go(1.9); assert.equal(d.last(), 'Hard landing')
  d.go(0.2); assert.equal(d.last(), '')
  assert.deepEqual(d.toasts.log.map((l) => l.text), ['Hard landing'])
  assert.equal(d.toasts.log[0].stamp, 'day 1')
})

test('two lines in one moment are both read, the first one first', () => {
  const d = desk()
  d.toasts.say('Docket: Wanted', 5)
  d.toasts.say('You hit the minister’s car. Every unit in the city wants you', 5)
  assert.equal(d.last(), 'Docket: Wanted')
  assert.equal(d.more(), 1)
  d.go(reading('Docket: Wanted') + 0.1)
  assert.match(d.last(), /minister/)
  assert.equal(d.more(), 0)
  // With nothing behind it, the second has all of its five seconds.
  d.go(4.7); assert.match(d.last(), /minister/)
  d.go(0.4); assert.equal(d.last(), '')
})

test('a line that has been read gives way at once', () => {
  const d = desk()
  d.toasts.say('Snow over the Highveld', 8)
  d.go(3)
  d.toasts.say('Back in Gauteng', 2)
  assert.equal(d.last(), 'Back in Gauteng')
})

test('money that comes in together is one line, and the log keeps it as one', () => {
  const d = desk()
  d.toasts.paid('Escaped 5 stars', 25000)
  d.go(0.5)
  d.toasts.paid('Bounty banked', 3600)
  assert.equal(d.last(), 'Escaped 5 stars  +R25 000  ·  Bounty banked  +R3 600')
  assert.equal(d.toasts.log.length, 1)
  for (let k = 0; k < 3; k++) d.toasts.paid('Close call', 100)
  assert.match(d.last(), /Close call ×3  \+R300$/)
  d.toasts.paid('Fourth', 1); d.toasts.paid('Fifth', 1)
  assert.match(d.last(), /and 2 more$/)
  d.go(4.1)
  assert.equal(d.last(), '')
  d.toasts.paid('Later', 5)
  assert.equal(d.last(), 'Later  +R5')
  assert.equal(d.toasts.log.length, 2)
})

test('a line that names the money just paid takes its place; one that does not waits', () => {
  const d = desk()
  d.toasts.paid('Street duel passed', 2500)
  d.toasts.say('Outran a roaming street racer  ·  +R2 500', 4)
  assert.match(d.last(), /^Outran/)
  assert.equal(d.toasts.waiting, 0)
  const e = desk()
  e.toasts.paid('Rank run', 640)
  e.toasts.say('Street name: Known at the rank', 5)
  assert.equal(e.last(), 'Rank run  +R640')
  assert.equal(e.toasts.waiting, 1)
  // The same for a money line that is itself still waiting.
  const f = desk()
  f.toasts.say('Docket: Wanted', 5)
  f.toasts.paid('Hot parts', 1900)
  f.toasts.say('Delivered. Nobody saw you.  +R1 900', 6)
  assert.equal(f.toasts.waiting, 1)
  f.go(2)
  assert.match(f.last(), /^Delivered/)
})

test('an alarm cuts in, and what it cut off comes back if there was no time to read it', () => {
  const d = desk()
  d.toasts.say('Bra Zakes wants a word about the Soweto money, when you have a minute', 6, { level: 'story' })
  d.go(0.3)
  d.toasts.say('Boxed in! Drive, now', 4, { level: 'alarm' })
  assert.match(d.last(), /^Boxed in/)
  d.go(reading('Boxed in! Drive, now') + 0.1)
  assert.match(d.last(), /^Bra Zakes/)
  const e = desk()
  e.toasts.say('Landed', 2)
  e.go(1.6)
  e.toasts.say('Boxed in! Drive, now', 4, { level: 'alarm' })
  e.go(4.2)
  assert.equal(e.last(), '', 'it had been read')
})

test('two alarms in one moment: the second is next, not lost', () => {
  const d = desk()
  d.toasts.say('Spike strip! Shredded tyres', 4, { level: 'alarm' })
  d.toasts.say('Air unit overhead', 4, { level: 'alarm' })
  assert.match(d.last(), /^Spike/)
  d.go(reading('Spike strip! Shredded tyres') + 0.1)
  assert.match(d.last(), /^Air unit/)
})

test('too many waiting: ordinary ones go, the oldest first, and never a story line', () => {
  const d = desk()
  d.toasts.say('now', 4)
  d.toasts.say('rank up', 4, { level: 'story' })
  for (let k = 0; k < 6; k++) d.toasts.say('small ' + k, 4)
  assert.equal(d.toasts.waiting, WAITING)
  const seen = []
  for (let k = 0; k < 200; k++) { d.go(0.05); if (seen.at(-1) !== d.last()) seen.push(d.last()) }
  assert.deepEqual(seen.filter(Boolean), ['now', 'rank up', 'small 4', 'small 5'])
  assert.equal(d.toasts.log.length, 8, 'the log has them all')
})

test('old news is not told', () => {
  const d = desk()
  d.toasts.say('a story line long enough to hold the screen for the whole of the five seconds it is allowed, and then some', 5, { level: 'story' })
  d.toasts.say('a second story line, just as long as the first one was, which also holds the screen for all of its five seconds', 5, { level: 'story' })
  d.toasts.say('Speed Blitz gate ahead', 3)
  const seen = new Set()
  for (let k = 0; k < 400; k++) { d.go(0.05); seen.add(d.last()) }
  assert.ok(STALE < 10)
  assert.ok(!seen.has('Speed Blitz gate ahead'))
})

test('a countdown ticks where it stands and is one line in the log', () => {
  const d = desk()
  for (let n = 9; n > 0; n--) { d.toasts.say('Leaving Gauteng  ·  ' + n + ' s', 1.1, { key: 'border' }); assert.equal(d.last(), 'Leaving Gauteng  ·  ' + n + ' s'); d.go(1) }
  assert.equal(d.toasts.log.length, 1)
  assert.equal(d.toasts.log[0].text, 'Leaving Gauteng  ·  1 s')
  // The same words again are not queued behind themselves either.
  const e = desk()
  e.toasts.say('Structure damaged', 2); e.toasts.say('Structure damaged', 2); e.go(1); e.toasts.say('Structure damaged', 2)
  assert.equal(e.toasts.waiting, 0)
  e.go(1.9); assert.equal(e.last(), 'Structure damaged')
})

test('in a menu the clock stands still: the answer to a click shows at once, and the drive’s own line comes back', () => {
  const d = desk()
  d.toasts.say('Bra Zakes wants a word about the Soweto money', 6, { level: 'story' })
  d.toasts.say('Need R30 for a wash', 3, { cut: true }); assert.equal(d.last(), 'Need R30 for a wash')
  d.toasts.say('Boost tank topped up', 3, { cut: true }); assert.equal(d.last(), 'Boost tank topped up')
  d.toasts.say('Need R30 for a wash', 3, { cut: true }); assert.equal(d.last(), 'Need R30 for a wash')
  d.go(2); assert.match(d.last(), /^Bra Zakes/)
})

test('the log keeps the last forty and hands out a copy', () => {
  const d = desk()
  for (let k = 0; k < 60; k++) d.toasts.say('line ' + k, 1)
  assert.equal(d.toasts.log.length, KEEP)
  assert.equal(d.toasts.log.at(-1).text, 'line 59')
  d.toasts.log.length = 0
  assert.equal(d.toasts.log.length, KEEP)
  d.toasts.clear()
  assert.equal(d.last(), '')
})

test('cards: hits replace hits, an honour is never covered, and honours take turns', () => {
  let t = 0
  const on = []
  const cards = createCards({ show: (c) => on.push(c.title), hide: () => on.push(''), now: () => t })
  const go = (s) => { for (let k = 0; k < s * 20; k++) { t += 0.05; cards.frame() } }
  cards.hit('STASH DROP'); cards.hit('DUEL WON')
  assert.deepEqual(on, ['STASH DROP', 'DUEL WON'])
  cards.honour('Kasi legend', 'Street name')
  assert.equal(cards.hit('TAKEDOWN!'), false)
  cards.honour('First gold'); cards.honour('Ten kilometres clean')
  assert.equal(on.at(-1), 'Kasi legend')
  go(3.5); assert.equal(on.at(-1), 'First gold')
  go(3.5); assert.equal(on.at(-1), 'Ten kilometres clean')
  go(3.5); assert.equal(on.at(-1), '')
  for (let k = 0; k < 9; k++) cards.honour('h' + k)
  assert.equal(cards.waiting, HONOURS)
  cards.clear()
  assert.equal(on.at(-1), '')
})
