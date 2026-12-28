// The tow for Koos (koostow.js): what it pays, and the whole of it on the real streets, with a rope that holds only so much.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openStreet } from './streetworld.mjs'
import { manifest } from './tiles.mjs'
import { PAY, SNAP, SLACK, HOOK, ROPE, towPay, createKoosTow } from '../public/koostow.js'

const { sin, cos, hypot } = Math
const DT = 1 / 30

async function yard(place = 'Parkhurst') {
  const at = manifest.places.find((p) => p[0] === place), w = await openStreet({ x: at[2], z: -at[3] }), { h } = w
  const r = h.city.nearestRoad(at[2], -at[3], 300, (e) => e.kind < 8 && e.kind > 2 && e.len > 60)
  w.move(r.x - cos(r.h) * 1.7, r.z - sin(r.h) * 1.7, r.h)
  w.texts = []
  Object.assign(h, { scene: { add() {}, remove(m) { w.removed = m } }, quiet: () => !h.job, cases: { text: (from, body, replies, cb) => w.texts.push({ from, body, replies, cb }), close: (id) => { w.closed = id } } })
  w.tow = createKoosTow(h)
  w.frame = (dt) => w.tow.frame(dt)
  w.over = (won, job) => w.tow.ended(job)
  w.dead = () => h.actors.list.find((a) => a.id === 'koos-tow')
  // In front of the dead car, close enough for the rope.
  w.hook = () => { const c = w.dead().car; for (let t = 0; t < HOOK + 0.5; t += DT) { w.move(c.x + sin(c.h) * 7.5, c.z - cos(c.h) * 7.5, c.h, 0); w.tick(DT) } }
  // Along the way to the stop, at this speed; until it is over or stop() says so.
  w.pull = async (speed, stop = () => false) => {
    await w.planning
    const line = w.route()
    // From where he stands: the first metres of the line that lie ahead of him.
    let s = 0
    for (let k = 0; k < line.len; k += 2) { const q = line.at(k); if (hypot(q.x - h.car.x, q.z - h.car.z) < hypot(line.at(s).x - h.car.x, line.at(s).z - h.car.z)) s = k }
    for (let t = 0; h.job && t < 600 && !stop(); t += DT) {
      const left = line.len - s, v = left < 14 ? 2 : speed
      s = Math.min(line.len - 0.5, s + v * DT)
      const q = line.at(s)
      w.move(q.x, q.z, q.h, v)
      w.tick(DT)
    }
  }
  return w
}

test('a tow pays by the metre, and what is bent comes off it, but never more than half', () => {
  assert.equal(towPay(0), PAY[0])
  assert.equal(towPay(99999), PAY[1])
  assert.ok(towPay(1800) > PAY[0] && towPay(1800) < PAY[1] && towPay(1800) % 50 === 0)
  assert.equal(towPay(99999, 0.2), PAY[1] * 0.8)
  assert.equal(towPay(99999, 5), PAY[1] / 2)
})

test('his text, a rope, and slowly to the address: paid, and the car stays there until nobody looks', async () => {
  const w = await yard(), { h, tow } = w
  assert.ok(tow.offer())
  const [text] = w.texts
  assert.match(text.body, /standing dead in .* R\d+ if it gets to/)
  text.cb('in')
  assert.ok(tow.busy && h.job.id === 'koos-tow' && !h.job.police)
  const pay = h.job.pay
  assert.ok(pay >= PAY[0] && pay <= PAY[1])
  w.hook()
  assert.ok(w.said.some((s) => /Tied on. Keep it under 76/.test(s)), w.said.join(' / '))
  let longest = 0
  await w.pull(13, () => { const c = w.dead().car; longest = Math.max(longest, hypot(c.x - h.car.x, c.z - h.car.z)); return false })
  assert.ok(w.result?.won, w.result ? w.result.why : 'not there yet: ' + JSON.stringify(w.card))
  assert.equal(w.result.job.pay, pay, 'not a scratch')
  assert.ok(longest < ROPE + 2.6 * 2 + 3, 'it stays on the rope: ' + longest)
  assert.ok(!tow.busy && w.dead())
  w.move(h.car.x + 400, h.car.z, 0, 0)
  w.tick(DT); w.tick(DT)
  assert.ok(!w.dead(), 'and is gone when nobody sees it')
  tow.dispose()
  assert.ok(w.removed)
})

test('too fast and the rope goes: it is tied on again, and what was bent costs', async () => {
  const w = await yard(), { h, tow } = w
  tow.offer()
  w.texts[0].cb('in')
  const pay = h.job.pay
  w.hook()
  let over = 0
  await w.pull(SNAP + 6, () => { over += DT; return w.said.some((s) => /rope snapped/.test(s)) })
  assert.ok(over >= SLACK && over < SLACK + 2, 'he gets a moment to slow down: ' + over)
  assert.ok(h.job && w.dead().mode === 'stand' && w.dead().solid)
  for (let t = 0; t < 4; t += DT) w.tick(DT) // it rolls to a stop
  w.hook()
  h.car.damage = 0.2
  w.tick(DT)
  assert.ok(h.job.pay < pay)
  await w.pull(13)
  assert.ok(w.result?.won, w.result ? w.result.why : JSON.stringify(w.card))
  assert.ok(w.result.job.rows.some(([a]) => a === 'Bent on the way'))
})

test('a text nobody answers is not work, and too late is too late', async () => {
  const w = await yard(), { h, tow } = w
  tow.offer()
  w.clock += 200
  tow.frame(DT)
  assert.equal(w.closed, 1)
  w.texts[0].cb('in')
  assert.ok(!h.job && /Too late/.test(w.said.at(-1)))
  tow.offer()
  w.texts[1].cb('out')
  assert.ok(!h.job && !tow.busy)
})

test('the car of somebody else on the same rope: paid what was said, and told how it went', async () => {
  const w = await yard(), { h } = w, tow = createKoosTow(h, Infinity)
  for (let t = 0; t < 900; t += 1) tow.frame(1)
  assert.equal(w.texts.length, 0, 'nobody texts by himself')
  const near = (m) => { const r = h.city.nearestRoad(h.car.x + m, h.car.z, 300, (e) => e.kind < 8 && e.kind > 2 && e.len > 60); return { x: r.x, z: r.z, h: r.h } }, at = near(200), end = near(420), over = []
  const o = { key: 'fleet-tow', name: 'Your own taxi', at, end, vehicle: 0, what: 'Vaya 16', who: 'Sipho', metres: 900, pay: 400, done: (won) => over.push(won) }
  h.chase.heat = 2
  assert.equal(tow.fetch(o), false, 'not with KSS behind him')
  h.chase.heat = 0
  assert.equal(tow.fetch(o), true)
  assert.ok(h.job.id === 'fleet-tow' && h.job.name === 'Your own taxi' && h.job.pay === 400)
  assert.ok(h.actors.list.some((a) => a.id === 'fleet-tow'))
  assert.equal(tow.fetch(o), false, 'one at a time')
  const job = h.job
  tow.ended({ id: 'something-else' }, true)
  assert.deepEqual(over, [])
  tow.ended(job, true)
  assert.deepEqual(over, [true])
  tow.dispose()
})
