import test from 'node:test'
import assert from 'node:assert/strict'
import { createStokvel, TIERS, MEMBERS, ROUND, WARN, SIZE, BONUS, TRUST, RUNS_OFF, SAVED, FEE, STOKVEL_KEY, TREASURER } from '../public/stokvel.js'

const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const dice = (n) => { let seed = (n * 48271 * 7919) % 2147483647; const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); for (let i = 0; i < 5; i++) next(); return next }
const purse = (cash) => ({ cash, in: 0, out: 0, take(n) { if (n > this.cash) return false; this.cash -= n; this.out += n; return true }, give(n) { this.cash += n; this.in += n } })
const june = () => new Date(2026, 5, 10)
// A club whose clock is t.v; go(seconds) plays on in steps and hands back the news.
function club(o = {}) {
  const t = { v: 1000 }, box = o.box ?? store({ [STOKVEL_KEY]: '{"best":' + (o.best ?? 0) + '}' }), p = purse(o.cash ?? 1e6), c = createStokvel(box, { played: () => t.v, random: o.random ?? dice(o.seed ?? 11), date: o.date ?? june })
  const go = (s) => { const news = []; for (let left = s; left > 0; left -= 30) { t.v += Math.min(30, left); news.push(...c.frame(p)) } return news }
  return { t, box, p, c, go }
}

test('over a full cycle everybody is paid once, and what goes in comes out with the bonus', () => {
  for (let seed = 1; seed < 60; seed++) {
    const { p, c, go } = club({ seed }), before = p.cash
    assert.ok(c.join(0))
    assert.deepEqual([...c.order].sort((a, b) => a - b), MEMBERS.map((_, i) => i))
    const news = go(ROUND * SIZE + 30), got = news.filter((n) => ['turn', 'gone', 'pot', 'split'].includes(n.type))
    assert.equal(got.length, SIZE)
    assert.equal(news.filter((n) => n.type === 'pot').length, 1)
    assert.equal(p.out, TIERS[0].pot, 'ten times his part')
    p.give(c.fetch())
    assert.equal(p.cash, before + TIERS[0].pot * BONUS, 'seed ' + seed)
    assert.equal(c.in, false)
    assert.equal(news.at(-1).type, 'cycle')
    assert.ok(c.open(1) && !c.open(2))
  }
})

test('missing twice puts him out, once, and only then', () => {
  const { c, go, p } = club({ cash: 0, seed: 5 })
  c.join(0)
  const first = go(ROUND)
  assert.equal(first.filter((n) => n.type === 'remind').length, 1, 'one reminder')
  assert.equal(first.filter((n) => n.type === 'behind').length, 1)
  assert.ok(c.in)
  assert.equal(c.trust, TRUST.start + TRUST.late)
  const second = go(ROUND)
  assert.equal(second.filter((n) => n.type === 'out').length, 1)
  assert.equal(c.in, false)
  assert.equal(go(ROUND * 5).filter((n) => n.type === 'out').length, 0)
  assert.equal(p.out, 0)
})

test('late is not missed: he pays both and is square again, but the bonus is gone', () => {
  const { c, go, p } = club({ cash: 0, seed: 5 })
  c.join(0)
  go(ROUND)
  p.cash = 5000
  assert.deepEqual(c.pay(p), { ok: true, rand: 400, late: 1 })
  assert.equal(c.owes, 0)
  const news = go(ROUND * (SIZE - 1))
  assert.equal(news.at(-1).type, 'cycle')
  assert.equal(news.at(-1).bonus, 0)
  assert.equal(p.out, TIERS[0].pot)
})

test('somebody who is behind when his turn comes finds that much less in the envelope', () => {
  for (let seed = 1; seed < 400; seed++) {
    const { c, go } = club({ seed, cash: 0 })
    c.join(0)
    if (c.mine) continue
    const news = go(ROUND)
    assert.ok(!news.some((n) => n.type === 'behind'))
    assert.equal(news.find((n) => n.type === 'pot').rand, TIERS[0].pot - TIERS[0].rand)
    assert.equal(c.owes, 0)
    assert.equal(c.trust, TRUST.start + TRUST.late)
    return
  }
  assert.fail('no such seed')
})

test('taking the pot and running is a debt, and no club opens until it is paid', () => {
  for (let seed = 1; seed < 40; seed++) {
    const { c, go, p } = club({ seed })
    c.join(0)
    while (c.in && !c.got) go(ROUND)
    if (!c.in || c.round > 6) continue
    const paidIn = c.round
    p.cash = 0
    const o = go(ROUND * 2).find((n) => n.type === 'out')
    assert.equal(o.debt, (SIZE - paidIn) * TIERS[0].rand)
    assert.equal(c.join(0), false)
    p.cash = 1e5
    go(ROUND * 4)
    assert.equal(c.debt, 0)
    assert.ok(c.join(0))
    return
  }
  assert.fail('no such seed')
})

test('thrown out before his turn he gets back what he put in, less one round', () => {
  for (let seed = 1; seed < 40; seed++) {
    const { c, go, p } = club({ seed, best: 1 })
    assert.ok(c.join(1))
    if (c.mine < 7) continue
    go(ROUND * 3)
    p.cash = 0
    assert.equal(go(ROUND * 2).find((n) => n.type === 'out').back, 2 * TIERS[1].rand)
    return
  }
  assert.fail('no such seed')
})

test('closing the game misses nothing: only played time counts, and a leap is one round', () => {
  const a = club({ cash: 0, seed: 3 })
  a.c.join(0)
  a.go(ROUND - 60)
  a.c.save()
  const b = createStokvel(a.box, { played: () => a.t.v, random: dice(3), date: () => new Date(2031, 5, 1) })
  assert.equal(Math.round(b.left), 60)
  assert.deepEqual(b.frame(a.p), [])
  assert.equal(b.owes, 0)
  a.t.v += ROUND * 50
  b.frame(a.p); b.frame(a.p); b.frame(a.p)
  assert.ok(b.in && b.owes === 1)
})

test('the treasurer goes about once in 25 rounds, once, and never with his pot', () => {
  let ran = 0, rounds = 0
  for (let seed = 1; seed < 900; seed++) {
    const { c, go } = club({ seed: seed * 7919 })
    c.join(0)
    for (let r = 0; r < SIZE && !c.heir; r++) {
      const mine = c.his(c.round), news = go(ROUND), gone = news.some((n) => n.type === 'gone')
      if (!mine) rounds++
      assert.ok(!(gone && mine))
      if (gone) { ran++; assert.ok(c.heist); assert.equal(c.caught(true), TIERS[0].pot * SAVED); assert.equal(c.member(TREASURER).first, 'Mrs Motaung') }
    }
  }
  assert.ok(Math.abs(ran / rounds - RUNS_OFF) < 0.012, String(ran / rounds))
})

test('swaps: yes changes the places, half shares both pots, no changes nothing', () => {
  for (const yes of [1, 0.5, 0]) {
    let seen = false
    for (let seed = 1; seed < 80 && !seen; seed++) {
      const { c, go, p } = club({ seed: seed * 101 })
      c.join(0)
      while (c.in && c.ask?.kind !== 'swap') go(ROUND)
      if (!c.in) continue
      seen = true
      const { who } = c.ask, order = [...c.order], a = c.mine, b = order.indexOf(who), out = p.out
      assert.ok(c.answer(yes, p).ok)
      if (yes === 1) { assert.equal(c.mine, b); assert.equal(c.order[a], who) } else assert.deepEqual(c.order, order)
      let left = SIZE - c.round, news = []
      while (left-- > 0) { if (c.ask) c.answer(0, p); news.push(...go(ROUND)) }
      const got = news.filter((n) => n.type === 'pot' || n.type === 'split')
      assert.equal(got.reduce((n, x) => n + x.rand, 0), TIERS[0].pot)
      assert.equal(got.length, yes === 0.5 ? 2 : 1)
      assert.ok(p.out >= out)
    }
    assert.ok(seen)
  }
})

test('loans: what he lends comes back with a little on top, what he borrows is taken back', () => {
  const { c, go, p } = club({ seed: 21, best: 1 })
  c.join(1)
  let r = null
  while (c.in && !r) { go(ROUND); if (c.ask?.kind === 'lend') { const a = c.ask; assert.ok(a.rand >= 300 && a.rand <= 5000); r = c.answer(0.5, p) } }
  assert.ok(r.rand > 0)
  assert.equal(c.lent.length, 1)
  const back = go(ROUND * 2 + 30).find((n) => n.type === 'repaid')
  assert.equal(back.rand, Math.round(r.rand * 1.05))
  const d = club({ seed: 4, best: 1 })
  d.c.join(1)
  const most = d.c.credit
  assert.ok(most >= 300 && most <= 5000)
  assert.equal(d.c.borrow(most + 1, d.p), false)
  assert.ok(d.c.borrow(most, d.p))
  assert.equal(d.c.credit, 0, 'one at a time')
  const paid = d.go(ROUND * 2 + 30).find((n) => n.type === 'loan')
  assert.ok(paid.ok)
  assert.equal(paid.rand, Math.round(most * (1 + FEE)))
})

test('his turn early: with trust, once a cycle, and everybody is still paid once', () => {
  for (let seed = 1; seed < 60; seed++) {
    const { c, go } = club({ seed })
    c.join(0)
    if (c.mine < 6) continue
    assert.equal(c.jump(), false, 'nobody jumps on the first day')
    while (c.trust < TRUST.jump) go(ROUND)
    if (c.mine <= c.round) continue
    assert.ok(c.canJump && c.jump())
    assert.equal(c.mine, c.round)
    assert.equal(new Set(c.order).size, SIZE)
    assert.equal(c.jump(), false)
    return
  }
  assert.fail('no such seed')
})

test('December: the round after the sixteenth is double, once a year', () => {
  const { c, go } = club({ date: () => new Date(2026, 11, 20), best: 1 })
  c.join(1)
  const news = go(ROUND * 4)
  assert.deepEqual(news.filter((n) => n.type === 'december'), [{ type: 'december', cash: 500 }])
})

test('trust stays between nothing and a hundred, with a standing order there is nothing to remind him of', () => {
  const { c, go } = club()
  for (let k = 0; k < 6; k++) { c.join(0); const news = go(ROUND * SIZE + 30); assert.ok(!news.some((n) => n.type === 'remind')); assert.ok(c.trust >= 0 && c.trust <= 100) }
  assert.equal(c.trust, 100)
  const m = club()
  m.c.join(0)
  m.c.standing(false)
  assert.equal(m.go(ROUND - WARN - 60).length, 0)
  assert.equal(m.go(WARN).filter((n) => n.type === 'remind').length, 1)
})

test('a spoilt save is somebody who was never asked', () => {
  for (const bad of ['{', '7', '[]', 'null', '{"tier":1,"order":[1,1,1],"round":3}', '{"tier":9,"trust":"x","loans":[{"who":77}]}']) {
    const c = createStokvel(store({ [STOKVEL_KEY]: bad }), { played: () => 5 })
    assert.equal(c.in, false)
    assert.equal(c.trust, TRUST.start)
    assert.ok(c.open(0))
  }
})
