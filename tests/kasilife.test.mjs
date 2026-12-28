// The stokvel and the sweet shop as they speak to the phone and the wallet: the glue, with a host that writes down what
// it is asked to do.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStokvelLife } from '../public/stokvellife.js'
import { STOKVEL_KEY, ROUND, TIERS } from '../public/stokvel.js'
import { createSugarLife } from '../public/sugarlife.js'
import { SUGAR_KEY } from '../public/mamasugar.js'

function host(o = {}) {
  const m = new Map(Object.entries(o.saved ?? {})), sent = [], said = [], done = new Map()
  const h = {
    sent, said, done, closed: [], scenes: [], played: 5000, now: 0, calm: true, job: null, random: o.random ?? (() => 0.99),
    storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) },
    calendar: { date: new Date(2026, 5, 1) }, car: { x: 0, z: 0, speed: 20, h: 0 }, city: {}, chase: { heat: 0 }, docket: { level: 0 }, build: { vehicle: 0 },
    wallet: { cash: o.cash ?? 9000, earned: o.earned ?? 0 },
    el: () => ({}), button: () => ({}), money: (n) => 'R' + n, $: () => ({ hidden: true }),
    prompts: { close() {}, ask() {} }, say: (t) => said.push(t), quiet: () => h.calm, stays: () => false, closePanel() {}, setGps: (...a) => { h.gps = a },
    charge(n) { if (n > h.wallet.cash) return false; h.wallet.cash -= n; return true }, pay(n) { h.wallet.cash += n },
    cases: { text: (from, body, replies, fn) => { sent.push({ from, body, replies, fn }); return 'x' + sent.length }, close: (id) => h.closed.push(id) },
    cards: { honour: (a, b) => said.push(a + ': ' + b) }, deeds: { add: (k) => done.set(k, (done.get(k) ?? 0) + 1) },
    features: { get: () => null }, playScene(what, p) { h.scenes.push(what); p.done?.(true); return true }, actors: { add() {} }, slowmo: { gain() {} }, nightOut: null,
  }
  return h
}
const play = (life, h, seconds) => { for (let t = 0; t < seconds; t += 10) { h.played += 10; h.now += 10; life.frame(1) } }
// What the phone can show: up to three answers, each with an id and words (phone.js).
function shows(h) {
  for (const s of h.sent) {
    assert.ok(s.from && s.body.length > 20 && s.body.length < 330 && !/undefined|NaN|null/.test(s.body), s.body)
    if (s.replies) { assert.ok(s.replies.length <= 3 && s.fn); for (const r of s.replies) assert.ok(r.id && r.text && r.text.length < 60 && !/undefined/.test(r.text), JSON.stringify(r)) }
  }
}

test('he is asked once, after his first five thousand, and yes on the phone is a chair in the club', () => {
  const h = host({ earned: 4999 }), life = createStokvelLife(h)
  play(life, h, 100)
  assert.equal(h.sent.length, 0)
  h.wallet.earned = 5000
  h.calm = false
  play(life, h, 100)
  assert.equal(h.sent.length, 0, 'not in the middle of something')
  h.calm = true
  play(life, h, 100)
  assert.equal(h.sent.length, 1)
  shows(h)
  h.sent[0].fn(h.sent[0].replies[0].id)
  assert.ok(life.club.in)
  play(life, h, 100)
  assert.equal(h.sent.length, 1)
})

test('a whole circle by standing order: the phone goes for his envelope and for the end, and the money is right', () => {
  const h = host({ earned: 9000 }), life = createStokvelLife(h) // 0.99: nobody asks for anything and the treasurer stays
  life.club.offer()
  assert.ok(life.join(0))
  const cash = h.wallet.cash
  play(life, h, ROUND * 10 + 400)
  shows(h)
  assert.equal(h.sent.length, 2, h.sent.map((s) => s.body).join(' | '))
  assert.equal(h.wallet.cash, cash + TIERS[0].pot * 0.1)
  // And the bigger club is an answer to that text.
  h.sent.at(-1).fn('r1')
  assert.equal(life.club.tier, 1)
})

test('the envelope is a scene for somebody who stands still, and comes through the window for somebody who does not', () => {
  for (const speed of [0, 20]) {
    const h = host({ saved: { [STOKVEL_KEY]: JSON.stringify({ v: 1, offered: true, tier: 0, round: 3, order: [4, 5, 6, 0, 1, 2, 3, 7, 8, 9], due: 5005, auto: true }) } }), life = createStokvelLife(h)
    h.car.speed = speed
    play(life, h, 200)
    assert.equal(h.scenes.length, speed ? 0 : 1)
    if (!speed) assert.ok(h.scenes[0].cast['Gogo Dlamini'] && h.scenes[0].lines.every((l) => l[1]))
    assert.equal(h.wallet.cash, 9000 - 200 + 2000)
  }
})

test('without money he is reminded once, told once, and put out once', () => {
  const h = host({ cash: 0, saved: { [STOKVEL_KEY]: JSON.stringify({ v: 1, offered: true, tier: 0, round: 0, order: [4, 5, 6, 7, 1, 2, 3, 0, 8, 9], due: 5000 + ROUND, auto: true }) } }), life = createStokvelLife(h)
  play(life, h, ROUND * 4)
  shows(h)
  assert.deepEqual(h.sent.map((s) => /closes in/.test(s.body) ? 'remind' : /did not come/.test(s.body) ? 'behind' : /chair away/.test(s.body) ? 'out' : s.body), ['remind', 'behind', 'remind', 'out'])
  assert.equal(life.club.in, false)
})

test('Lucky writes once, when the docket is open or the seventh sauce is tasted, and shows the way', () => {
  const h = host(), life = createSugarLife(h)
  play(life, h, 60)
  assert.equal(h.sent.length, 0)
  h.docket.level = 1
  play(life, h, 60)
  shows(h)
  assert.equal(h.sent.length, 1)
  h.sent[0].fn('go')
  assert.equal(h.gps[0], 'Lekker Lekker Sweets')
  play(life, h, 60)
  assert.equal(h.sent.length, 1)
  assert.equal(life.marks().length, 1)
})

test('sweets that the KSS took are a debt, sweets that came back are not', () => {
  for (const [left, owed] of [[1, 2], [3, 0]]) {
    const h = host({ saved: { [SUGAR_KEY]: '{"v":1,"state":"open"}' } })
    let n = left
    h.nightOut = { inv: { count: () => n, remove: () => { n = 0 } } }
    const life = createSugarLife(h)
    life.ended({ job: { id: 'sweet-run', boxes: 3, pay: 3000 }, won: false })
    assert.equal(life.sugar.owed, owed)
    assert.equal(n, 0)
    assert.equal(h.scenes.length, owed ? 1 : 0)
  }
})
