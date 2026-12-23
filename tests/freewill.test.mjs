import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFreeWill, DARES, CALLS, PATHS, STEPS, KEY, LEVELS, CALL_FOR, MAXED_CASH, clockFor } from '../public/freewill.js'

const store = (seed) => { const m = new Map(seed ? [[KEY, seed]] : []); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
const at = (over = {}) => ({ x: 0, z: 0, speed: 0, slip: 0, air: false, oncoming: false, ...over })
const busy = { busy: true }
// Drive for some seconds and gather the news.
function drive(will, seconds, over) {
  const news = []
  let x = 0
  for (let t = 0; t < seconds; t += 0.1) { x += (over.speed ?? 0) * 0.1; news.push(...will.frame(0.1, at({ x, ...over }), busy)) }
  return news
}

test('every driving dare can be won at every level, and pays the stake back with more', () => {
  const how = {
    speed: (k) => ({ speed: [35, 46, 57][k] }), drift: () => ({ speed: 20, slip: 0.5 }), air: () => ({ speed: 20, air: true }),
    oncoming: () => ({ speed: 25, oncoming: true }), clean: () => ({ speed: 25 }), saint: () => ({ speed: 16 }),
  }
  for (const [id, car] of Object.entries(how))
    for (const k of [0, 1, 2]) {
      const will = createFreeWill(store())
      assert.equal(will.start(id, k, 500, { cash: 500 }).ok, true)
      const news = drive(will, DARES.find((d) => d.id === id).time[k], car(k))
      const won = news.find((n) => n.type === 'won')
      assert.ok(won, id + ' ' + LEVELS[k])
      assert.ok(won.cash > 500 && won.first)
      assert.equal(will.active, null)
    }
})

test('gaps and getting away are counted from events', () => {
  const will = createFreeWill(store())
  will.start('gaps', 0, 0)
  for (let i = 0; i < 3; i++) assert.deepEqual(will.event('close-pass'), [])
  assert.equal(will.event('thread')[0].type, 'won')
  will.start('escape', 1, 0)
  assert.deepEqual(will.event('escaped', { peak: 2 }), [])
  assert.equal(will.event('escaped', { peak: 3 })[0].type, 'won')
})

test('dares are lost by time, hits, speeding, a bust, fast travel and giving up', () => {
  const lost = (id, act) => { const w = createFreeWill(store()); w.start(id, 0, 500, { cash: 900 }); w.frame(0.1, at(), busy); const n = act(w).find((x) => x.type === 'lost'); assert.equal(n?.stake, 500, id); assert.equal(w.active, null) }
  lost('drift', (w) => drive(w, 125, { speed: 10 }))
  lost('clean', (w) => w.event('crash', { strength: 6 }))
  lost('saint', (w) => w.frame(0.1, at({ speed: 20 }), busy))
  lost('saint', (w) => w.event('red-light'))
  lost('speed', (w) => w.event('busted'))
  lost('air', (w) => w.frame(0.1, at({ x: 5000 }), busy))
  lost('air', (w) => w.quit())
  const w = createFreeWill(store())
  w.start('clean', 0, 0)
  assert.deepEqual(w.event('crash', { strength: 1 }), [], 'a scrape is not a hit')
})

test('a stake needs the money, one dare runs at a time, and repeats pay less', () => {
  const will = createFreeWill(store())
  assert.equal(will.start('air', 0, 2500, { cash: 100 }).ok, false)
  assert.equal(will.start('nope', 0, 0).ok, false)
  assert.equal(will.start('air', 0, 7, { cash: 100 }).ok, false)
  const pays = []
  for (let i = 0; i < 6; i++) {
    assert.equal(will.start('air', 2, 10000, { cash: 10000 }).ok, true)
    assert.equal(will.start('gaps', 0, 0).ok, false)
    pays.push(drive(will, 12, { speed: 5, air: true }).find((n) => n.type === 'won').cash)
  }
  assert.ok(pays[0] > pays[1] && pays[1] > pays[2] && pays[2] > pays[3] && pays[4] === pays[3])
  assert.ok(pays.at(-1) >= 10000)
})

test('racing the clock: arriving wins, near places are refused, harder means less time', () => {
  const will = createFreeWill(store()), place = { name: 'Sandton', x: 3000, z: 0 }
  assert.equal(will.start('clock', 0, 0, { place: { name: 'Here', x: 100, z: 0 }, from: at() }).ok, false)
  assert.equal(will.start('clock', 0, 0).ok, false)
  assert.equal(will.start('clock', 1, 0, { place, from: at() }).ok, true)
  const won = drive(will, 160, { speed: 25 }).find((n) => n.type === 'won')
  assert.ok(won.cash > 0)
  assert.ok(clockFor(3000, 0) > clockFor(3000, 1) && clockFor(3000, 1) > clockFor(3000, 2))
})

test('calls wait for a quiet moment, time out, and are remembered', () => {
  const will = createFreeWill(store(), { random: () => 0 })
  will.hurry()
  assert.deepEqual(will.frame(0.1, at(), busy), [])
  assert.equal(will.frame(0.1, at())[0].type, 'call')
  assert.equal(will.call.id, 'gogo')
  assert.equal(will.choose(0, 0).ok, false, 'costs money he does not have')
  const said = will.choose(0, 1000)
  assert.equal(said.cash, -200)
  assert.equal(will.call, null)
  // Somebody else, and then the gogo comes back.
  will.hurry(); will.frame(0.1, at()); assert.equal(will.call.id, 'wallet'); will.choose(2, 0)
  will.hurry(); will.frame(0.1, at()); assert.equal(will.call.id, 'gogo2')
  for (let t = 0; t < CALL_FOR + 1; t += 0.2) will.frame(0.2, at())
  assert.equal(will.call, null)
})

test('every call has one answer for each path, and every follow-up can be reached', () => {
  assert.equal(new Set(CALLS.map((c) => c.id)).size, CALLS.length)
  for (const c of CALLS) {
    assert.deepEqual(c.options.map((o) => o[0]), Object.keys(PATHS), c.id)
    if (c.after) assert.ok(CALLS.some((x) => x.id === c.after[0] && x.options[c.after[1]]), c.id)
    // Somebody with nothing in his pocket always has an answer.
    assert.ok(c.options.some((o) => (o[3].cash ?? 0) >= 0), c.id)
  }
})

test('paths give titles and perks, and the whole list can be finished and pays once', () => {
  const s = store(), full = Object.fromEntries([...DARES.map((d) => d.id), 'clock'].map((id) => [id, [1, 1, 1]]))
  full.air = [1, 1, 0]
  s.setItem(KEY, JSON.stringify({ wins: full, sides: { heart: 15, hustle: 15, chaos: 15 }, picks: Object.fromEntries(CALLS.map((c) => [c.id, 0])), xp: 0 }))
  const will = createFreeWill(s)
  assert.ok(will.state.progress.part < 1)
  will.start('air', 2, 0)
  const news = drive(will, 12, { speed: 5, air: true })
  assert.equal(news.find((n) => n.type === 'maxed').cash, MAXED_CASH)
  const won = news.find((n) => n.type === 'won')
  assert.equal(won.repair, 0.35)
  assert.equal(won.boost, 1)
  const again = createFreeWill(s)
  assert.equal(again.state.progress.part, 1)
  again.start('air', 0, 0)
  assert.ok(!drive(again, 4, { speed: 5, air: true }).some((n) => n.type === 'maxed'))
  assert.equal(STEPS.length, 3)
})

test('all the calls can be answered in the end, whatever was said first', () => {
  let n = 0
  const will = createFreeWill(store(), { random: () => (n = (n * 7 + 3) % 97) / 97 })
  const said = {}
  for (let i = 0; i < 400 && will.state.progress.list.at(-1).done < CALLS.length; i++) {
    will.hurry()
    will.frame(0.1, at())
    const id = will.call.id
    said[id] = (said[id] ?? -1) + 1
    assert.equal(will.choose(said[id] % 3, 1e6).ok, true)
  }
  assert.equal(will.state.progress.list.at(-1).done, CALLS.length)
})

test('a damaged save is read as far as it makes sense', () => {
  for (const bad of ['', '{', 'null', '[]', '{"wins":7,"sides":{"heart":-4,"chaos":"x"},"xp":1e999,"picks":{"gogo":9},"recent":"a"}', '{"wins":{"air":[null,-1,"2"]},"xp":-5}']) {
    const will = createFreeWill(store(bad))
    assert.equal(will.state.level, 1)
    assert.equal(will.state.progress.done, 0)
  }
})
