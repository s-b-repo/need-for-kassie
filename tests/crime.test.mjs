import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCrime, paths, pathNames } from '../public/crime.js'
import { REST, CLOSED, SHARE, MOST, STARS, PAY, FINALES, shareOf } from '../public/contracts.js'
import { createWallet, prices } from '../public/career.js'
import { parts, later, protection, vehicles, playable, known, whole, stock, valid } from '../public/model.js'

function store(initial = {}) {
  const data = new Map(Object.entries(initial))
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const key = 'need-for-kassie:crime:1'
const work = (c, path, n) => Array.from({ length: n }, (_, i) => c.done(path, 'job' + i))

test('both crews are invented and their ranks only ever pay more', () => {
  assert.deepEqual(pathNames, ['syndicate', 'inkabi'])
  for (const p of pathNames) {
    const { ranks, crew, trade } = paths[p]
    assert.ok(crew && trade)
    assert.equal(ranks[0].jobs, 0)
    assert.equal(ranks[0].rate, 1)
    assert.ok(ranks[0].offers.length, p + ' gives work to a stranger')
    for (let i = 1; i < ranks.length; i++) {
      assert.ok(ranks[i].jobs > ranks[i - 1].jobs, p + ' rank ' + i + ' takes more jobs')
      assert.ok(ranks[i].rate > ranks[i - 1].rate, p + ' rank ' + i + ' pays a better rate')
      assert.ok(ranks[i].bonus > (ranks[i - 1].bonus ?? 0), p + ' rank ' + i + ' pays a bigger bonus')
    }
  }
})

test('every reward is a car a player can drive or a part the garage has', () => {
  const cars = [], gated = [], jobs = []
  for (const p of pathNames)
    for (const r of paths[p].ranks) {
      for (const i of r.cars ?? []) {
        assert.ok(i > 0 && i < playable && i in prices, vehicles[i]?.name + ' can be granted')
        cars.push(i)
      }
      for (const [k, i] of r.parts ?? []) {
        assert.ok(later.includes(k) || protection.includes(k), k + ' is a looks-only or protection part')
        assert.ok(i > 0 && i < parts[k].length, k + ' ' + i + ' exists and is not the standard part')
        gated.push(k + ':' + i)
      }
      jobs.push(...(r.offers ?? []))
    }
  assert.equal(new Set(cars).size, cars.length, 'no car is handed over twice')
  assert.equal(new Set(gated).size, gated.length, 'no part is opened twice')
  assert.equal(new Set(jobs).size, jobs.length, 'no job belongs to two ranks')
  for (const p of pathNames) assert.ok(paths[p].ranks.some((r) => r.cars?.length), p + ' hands over at least one car')
  // The protection parts: run-flats and solid rubber from the syndicate, plating, armour and
  // bulletproof glass from the hired guns. Laminated glass is anyone's.
  for (const k of ['casing:1', 'casing:2', 'armour:1', 'armour:2', 'glass:2']) assert.ok(gated.includes(k), k + ' is earned')
  assert.ok(!gated.includes('glass:1'), 'laminated glass is open to all')
})

test('jobs raise the rank, the rate and what is on offer', () => {
  const c = createCrime(store())
  assert.equal(c.rank('syndicate'), 0)
  assert.equal(c.rate('syndicate'), 1)
  assert.deepEqual(c.offers('syndicate'), ['parts', 'boost'])
  assert.ok(c.open('parts') && c.open('taxi') && !c.open('plates'))
  assert.deepEqual(c.needs('plates'), { path: 'syndicate', rank: 1, crew: 'Ghost Plates', title: 'Spotter' })
  assert.equal(c.needs('taxi'), null)
  assert.deepEqual(c.next('syndicate'), { title: 'Spotter', jobs: 2, need: 2 })

  const first = c.done('syndicate', 'parts')
  assert.equal(first.promoted, false)
  assert.equal(first.bonus, 0)
  assert.deepEqual(first.cars, [])
  assert.equal(first.next.need, 1)

  const second = c.done('syndicate', 'boost')
  assert.equal(second.promoted, true)
  assert.equal(second.rank, 1)
  assert.equal(second.title, 'Spotter')
  assert.equal(second.bonus, 2500)
  assert.deepEqual(second.cars, [1])
  assert.deepEqual(second.parts, [['exhaust', 2]])
  assert.deepEqual(second.offers, ['plates'])
  assert.equal(second.rate, 1.15)
  assert.equal(c.pay('syndicate', 1000), 1150)
  assert.ok(c.open('plates'))
  assert.equal(c.pathOf('plates'), 'syndicate')
  assert.equal(c.pathOf('taxi'), null)
  // The other crew has not heard of him.
  assert.equal(c.rank('inkabi'), 0)
  assert.equal(c.pay('inkabi', 1000), 1000)
  assert.equal(c.done('nobody', 'x'), null)
  assert.equal(c.rate('nobody'), 1)
})

test('the top rank is reached and held', () => {
  const c = createCrime(store())
  for (const p of pathNames) {
    const top = paths[p].ranks.length - 1
    const results = work(c, p, paths[p].ranks[top].jobs)
    assert.equal(c.rank(p), top)
    assert.equal(c.next(p), null)
    assert.equal(results.filter((r) => r.promoted).length, top)
    assert.equal(results.reduce((sum, r) => sum + r.bonus, 0), paths[p].ranks.reduce((sum, r) => sum + (r.bonus ?? 0), 0))
    assert.equal(c.done(p, 'more').promoted, false)
    assert.deepEqual(c.offers(p), paths[p].ranks.flatMap((r) => r.offers ?? []))
  }
})

test('parts are locked until their rank and stay open afterwards', () => {
  const c = createCrime(store())
  assert.ok(c.unlocked('coat', 0) && c.unlocked('coat', 1) && c.unlocked('paint', 3) && c.unlocked('nothing', 9))
  assert.ok(!c.unlocked('coat', 3) && !c.unlocked('tint', 2))
  assert.deepEqual(c.lock('tint', 2), { path: 'inkabi', rank: 1, crew: 'The Ledger', title: 'Driver' })
  assert.equal(c.lock('tint', 1), null)
  const build = c.fit({ ...stock, coat: 3, tint: 2, stance: 2, paint: 4 })
  assert.deepEqual([build.coat, build.tint, build.stance, build.paint], [0, 0, 2, 4])
  work(c, 'inkabi', 2)
  assert.ok(c.unlocked('tint', 2))
  assert.equal(c.fit({ ...stock, tint: 2 }).tint, 2)
  // Crossing the crew costs standing and work, but not what was already handed over.
  assert.equal(c.cross('inkabi', 1), 0)
  assert.equal(c.jobs('inkabi'), 1)
  assert.ok(c.unlocked('tint', 2))
  assert.ok(!c.open('mark'))
  assert.equal(c.cross('inkabi', 50), 0)
  assert.equal(c.jobs('inkabi'), 0)
  // Earning the rank again is not a second promotion.
  const again = work(c, 'inkabi', 2)
  assert.ok(again.every((r) => !r.promoted && r.bonus === 0))
  assert.equal(c.rank('inkabi'), 1)
})

test('the wallet pays each bonus and hands over each car exactly once', () => {
  const c = createCrime(store()), w = createWallet(store())
  const cash = w.cash
  assert.deepEqual(c.settle(w), { bonus: 0, cars: [] })
  work(c, 'syndicate', 9)
  const got = c.settle(w)
  assert.equal(got.bonus, 2500 + 8000 + 20000)
  assert.deepEqual(got.cars, [1, 2])
  assert.equal(w.cash, cash + 30500)
  assert.ok(w.owns(1) && w.owns(2) && !w.owns(4))
  assert.deepEqual(c.settle(w), { bonus: 0, cars: [] })
  assert.equal(w.cash, cash + 30500)
  assert.deepEqual(c.car(2), { path: 'syndicate', rank: 3, crew: 'Ghost Plates', title: 'Booster', reached: true })
  assert.equal(c.car(4).reached, false)
  assert.equal(c.car(0), null)
  assert.deepEqual(c.settle(null), { bonus: 0, cars: [] })
})

test('standing is saved, and a damaged save starts clean', () => {
  const s = store()
  const c = createCrime(s)
  work(c, 'inkabi', 5)
  c.cross('inkabi', 4)
  const back = createCrime(s)
  assert.equal(back.jobs('inkabi'), 1)
  assert.equal(back.rank('inkabi'), 0)
  assert.ok(back.unlocked('front', 2), 'what a rank gave survives a reload')
  let changes = 0
  back.onchange = () => changes++
  back.done('inkabi', 'wheel')
  assert.equal(changes, 1)
  for (const bad of ['{', 'null', '[]', '{"jobs":{"inkabi":-4,"syndicate":"9"},"best":{"inkabi":99}}', '{"jobs":7}']) {
    const d = createCrime(store({ [key]: bad }))
    assert.equal(d.jobs('inkabi'), 0, bad)
    assert.equal(d.jobs('syndicate'), 0, bad)
    assert.ok(d.rank('inkabi') === 0 && d.rate('syndicate') === 1, bad)
  }
  // A rank claimed without the jobs for it is capped at the top rank, never beyond.
  const forged = createCrime(store({ [key]: '{"jobs":{},"best":{"inkabi":99}}' }))
  assert.ok(forged.unlocked('tint', 3))
  const broken = createCrime({ getItem: () => { throw Error('no storage') }, setItem: () => { throw Error('no storage') } })
  assert.equal(broken.stored, false)
  assert.equal(broken.done('syndicate', 'parts').jobs, 1)
  const summary = c.summary()
  assert.deepEqual(summary.map((x) => x.path), pathNames)
  assert.ok(summary.every((x) => x.crew && x.trade && x.about && x.top === 5))
})

test('a build from before the new parts is still a known build', () => {
  const old = Object.fromEntries(Object.entries(stock).filter(([k]) => !later.includes(k)))
  assert.ok(Object.keys(old).length === Object.keys(stock).length - later.length)
  assert.ok(known(old) && valid(old))
  assert.deepEqual(whole(old), stock)
  assert.ok(!known({ ...old, coat: parts.coat.length }) && !known({ ...old, tint: -1 }) && !known({ ...old, roof: 1.5 }))
  const { paint, ...unpainted } = old
  assert.ok(!known(unpainted), 'an original part is still required')
  for (const k of later) assert.equal(stock[k], 0)
})

// ---- contracts (contracts.js) ----
const topOf = (path) => { const s = store(), c = createCrime(s); work(c, path, paths[path].ranks[5].jobs); return { s, c } }
const through = (c, path, at, first = {}) => {
  assert.ok(c.sign(path, at), path + ' signs')
  c.part(at, first); c.part(at + REST)
  return c.part(at + REST * 2)
}

test('a contract is for the top rank: three parts with a wait between, one pay, and a note of what went wrong', () => {
  const { s, c } = topOf('syndicate')
  assert.ok(!createCrime(store()).sign('syndicate', 0), 'nobody signs with a stranger')
  assert.ok(!c.sign('inkabi', 0), 'and not with the crew he has no name with')
  assert.ok(c.sign('syndicate', 100) && !c.sign('syndicate', 100), 'one at a time')
  assert.deepEqual(c.part(100, { seen: true }), { step: 1, until: 100 + REST })
  assert.equal(c.part(101), null, 'not before the wait is over')
  const again = createCrime(s)
  assert.deepEqual(again.contract, { path: 'syndicate', step: 1, until: 100 + REST, notes: { seen: true, bent: false, missed: 0 } }, 'it outlives the page')
  assert.ok(again.missed(2000), 'they let him try once more')
  again.part(2000 + 600)
  const end = again.part(2600 + REST, { bent: true })
  assert.equal(end.pay, Math.round((60000 * 0.8 * 0.9) / 100) * 100)
  assert.equal(again.contract, null)
  assert.equal(again.contracts('syndicate'), 1)
})

test('two parts gone wrong and they find somebody else, for no pay and no star', () => {
  const { c } = topOf('inkabi')
  c.sign('inkabi', 0)
  assert.ok(c.missed(0) && !c.missed(700))
  assert.equal(c.contract, null)
  assert.equal(c.contracts('inkabi'), 0)
  assert.ok(c.sign('inkabi', 800), 'he may sign again')
})

test('a star for every second contract, five at most, and the rate never passes the cap', () => {
  const { c } = topOf('inkabi'), rates = [c.rate('inkabi')]
  let at = 0
  for (let i = 0; i < 12; i++) {
    const r = through(c, 'inkabi', at)
    assert.ok(r.pay >= PAY[0] && r.pay <= PAY[1])
    assert.equal(r.up, i % 2 === 1 && i < 10)
    rates.push(c.rate('inkabi'))
    at += REST * 3
  }
  assert.equal(c.stars('inkabi'), STARS)
  assert.ok(rates.every((r, i) => r <= MOST && (!i || r >= rates[i - 1])))
  assert.equal(c.rate('inkabi'), MOST)
})

test('the share starts with the first contract, doubles with each star, and never pays for time away in one heap', () => {
  const { c } = topOf('syndicate')
  assert.deepEqual(c.share(5000), [])
  const end = REST * 2
  through(c, 'syndicate', 0)
  assert.deepEqual(c.share(end + 10), [])
  assert.deepEqual(c.share(end + SHARE.every), [{ path: 'syndicate', n: 2000 }])
  assert.deepEqual(c.share(end + SHARE.every * 9), [{ path: 'syndicate', n: 2000 }], 'one lot at a time')
  assert.deepEqual([0, 1, 2, 4, 10, 40].map(shareOf), [0, 2000, 4000, 8000, 64000, 64000])
})

test('signing with one crew shuts the other one\'s door for an hour', () => {
  const { s, c } = topOf('syndicate')
  work(c, 'inkabi', paths.inkabi.ranks[5].jobs)
  through(c, 'syndicate', 0)
  assert.ok(!c.sign('inkabi', CLOSED - 1) && c.closed('inkabi', CLOSED - 1) === 1)
  assert.ok(createCrime(s).sign('inkabi', CLOSED))
})

test('the last job is there once, at five stars, and only it opens the paint', () => {
  const { s, c } = topOf('syndicate')
  assert.ok(!c.unlocked('coat', 8) && !c.unlocked('coat', 9) && c.lock('coat', 8).path === 'syndicate')
  for (let i = 0; i < 10; i++) { assert.ok(!c.lastJob('syndicate')); through(c, 'syndicate', i * REST * 3) }
  assert.ok(c.lastJob('syndicate'))
  assert.ok(c.finish('syndicate') && !c.finish('syndicate') && !c.lastJob('syndicate'))
  const again = createCrime(s)
  assert.ok(again.unlocked('coat', 8) && !again.unlocked('coat', 9))
  for (const f of Object.values(FINALES)) assert.ok(f.coat < parts.coat.length && f.scene.lines.length > 4)
})

test('a save from before the contracts, or a broken one, loads', () => {
  const c = createCrime(store({ [key]: JSON.stringify({ jobs: { syndicate: 40, inkabi: 1 }, best: { syndicate: 5 } }) }))
  assert.equal(c.contract, null)
  assert.equal(c.stars('syndicate'), 0)
  const odd = createCrime(store({ [key]: JSON.stringify({ jobs: { syndicate: 40 }, best: {}, top: { done: { syndicate: 'x' }, closed: 5, last: null, at: 'soon', now: { path: 'nobody', step: 9 } } }) }))
  assert.equal(odd.contract, null)
  assert.deepEqual(odd.share(9e9), [])
  assert.ok(odd.sign('syndicate', 0))
})
