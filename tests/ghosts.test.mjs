import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecorder, unpack, distances, passedAt, createGhosts, GHOSTS_KEY, RATE, MOST_BYTES } from '../public/ghosts.js'
import { profile, along, timeAt, allowed, allowedAt, tone, stopsAt } from '../public/raceline.js'
import { join, at, locate, STEP } from '../public/freeway.js'
import { idealTime } from '../public/sprints.js'

const storage = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), size: () => (m.get(GHOSTS_KEY) ?? '').length } }
// A block round four corners, at a steady speed: frames of uneven length, as a browser gives them.
const line = join([[0, 0, 0, -400], [0, -400, 300, -400], [300, -400, 300, 0]])
function drive(v, len = line.len, place = (s) => at(line, s)) {
  const rec = createRecorder(), truth = []
  let t = 0
  for (let i = 0; t * v < len; i++) {
    const p = place(t * v)
    rec.add(t, p.x, p.z, p.h)
    truth.push([t, p.x, p.z, p.h])
    t += 0.011 + 0.013 * (i % 3)
  }
  return { rec, truth, time: t }
}
// Round and round a big traffic circle of 90 m, at 31 m/s: more than most tyres hold.
const circle = (s) => ({ x: 90 * Math.sin(s / 90), z: -90 * Math.cos(s / 90), h: s / 90 + Math.PI / 2 })

test('a run comes back within a tenth of a metre and a degree, five samples a second', () => {
  const { rec, truth, time } = drive(31, 2000, circle), run = unpack(JSON.parse(JSON.stringify(rec.pack())))
  assert.ok(Math.abs(run.n - time * RATE) <= 2, run.n + ' samples for ' + time + ' s')
  // Rounding is 0.07 m at the most; the rest is the straight line between two samples on a bend.
  for (const [t, x, z, h] of truth) {
    const p = run.at(t), turn = p.h - h
    if (t * RATE > run.n - 1) break
    assert.ok(Math.hypot(p.x - x, p.z - z) < 0.14, t + ' s: ' + Math.hypot(p.x - x, p.z - z))
    assert.ok(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < 0.02)
  }
})
test('the rounding does not add up, and a jump back onto the road is followed', () => {
  const rec = createRecorder()
  for (let i = 0; i <= 3000; i++) rec.add(i / 60, i * 0.033, -i * 0.017, 0.4)
  const run = unpack(rec.pack()), end = run.at(50)
  assert.ok(Math.hypot(end.x - 99, end.z + 51) < 0.1)
  const far = createRecorder()
  far.add(0, 0, 0, 0); far.add(1, 0, 0, 0); far.add(1.2, 900, 0, 0); far.add(4, 900, 0, 0)
  assert.ok(Math.abs(unpack(far.pack()).at(4).x - 900) < 0.1, 'it gets there in a few samples')
})
test('about four kilobytes for a town course', () => {
  const rec = createRecorder()
  for (let i = 0; i < 140 * 60; i++) rec.add(i / 60, i * 0.4, i * 0.1, 1)
  const size = JSON.stringify(rec.pack()).length
  assert.ok(size < 4400, size)
})
test('the gap at equal distance: a slower run falls behind by the time it takes, not by metres', () => {
  const quick = unpack(drive(40).rec.pack()), dist = distances(quick, (x, z, near) => locate(line, x, z, near).s)
  for (let i = 1; i < dist.length; i++) assert.ok(dist[i] >= dist[i - 1])
  for (const s of [100, 350, 700, 1000]) { const t = passedAt(dist, s); assert.ok(Math.abs(t - s / 40) < 0.12, s + ' m at ' + t) }
  assert.equal(passedAt(dist, 0), 0)
  assert.equal(passedAt(dist, 5000), null)
})
test('the store: kept, read again, and gone when the course was changed', () => {
  const s = storage(), a = createGhosts(s), { rec, time } = drive(30)
  assert.ok(a.keep('jozi-gold', { time, gates: 5, metres: 2528, vehicle: 4, at: 1 }, rec))
  const b = createGhosts(s), got = b.get('jozi-gold', { gates: 5, metres: 2540 })
  assert.equal(got.vehicle, 4)
  assert.ok(got.run.n > 100)
  assert.equal(b.get('jozi-gold', { gates: 6, metres: 2528 }), null)
  assert.equal(b.get('jozi-gold', { gates: 5, metres: 2700 }), null)
  assert.equal(b.get('nowhere', { gates: 5, metres: 2528 }), null)
  b.drop('jozi-gold')
  assert.equal(createGhosts(s).has('jozi-gold'), false)
  assert.equal(b.keep('long', { time, gates: 9, metres: 50000 }, rec), false, 'nothing longer than 20 km')
})
test('the store never grows past its size, and the oldest run goes first', () => {
  const s = storage(), g = createGhosts(s), rec = createRecorder()
  for (let i = 0; i < 600 * 60; i++) rec.add(i / 60, i, i * 0.5, 0)
  for (let k = 0; k < 12; k++) assert.ok(g.keep('c' + k, { time: 600, gates: 9, metres: 18000, at: k }, rec))
  assert.ok(s.size() <= MOST_BYTES, s.size())
  assert.ok(!g.has('c0') && g.has('c11') && g.ids.length > 3, g.ids.join())
})
test('no room in the browser: the drive goes on and nothing throws', () => {
  const full = { getItem: () => null, setItem() { throw new Error('QuotaExceededError') } }, g = createGhosts(full), { rec, time } = drive(30)
  g.keep('a', { time, gates: 3, metres: 1100, at: 1 }, rec)
  assert.ok(g.keep('b', { time, gates: 3, metres: 1100, at: 2 }, rec), 'the newest stays for this drive')
  assert.ok(g.get('b').run.n > 100)
})
test('damaged saves', () => {
  for (const bad of ['{', '[]', '{"runs":{"a":null,"b":{"time":1},"c":{"time":9,"gates":2,"metres":9,"n":3,"x":0,"z":0,"data":"abc"}}}', 'null'])
    assert.deepEqual(createGhosts(storage({ [GHOSTS_KEY]: bad })).ids, [])
})

test('what the road allows: brake in time for the bend, and the arrows change colour on the way', () => {
  const v = allowed(line), bend = 400
  for (let j = 1; j < v.length; j++) assert.ok(v[j - 1] ** 2 - v[j] ** 2 <= 2 * 6.5 * STEP + 0.01, 'no more than the brakes can do')
  const slow = allowedAt(v, bend)
  assert.ok(slow < 20 && allowedAt(v, 100) > 40)
  assert.equal(tone(30, 60, 100), 'go')
  assert.equal(tone(45, slow, 500), 'go')
  assert.equal(tone(45, slow, 170), 'brake')
  assert.equal(tone(30, slow, 130), 'lift')
  assert.ok(allowedAt(allowed(line, 0.6), bend) < slow, 'less in the wet')
})
test('a perfect run of the empty road: the same time as the medals are measured by', () => {
  const t = profile(line), whole = t.at(-1)
  const ideal = idealTime(line, { top: 62 })
  assert.ok(Math.abs(whole - ideal) < 0.02, whole + ' against ' + ideal)
  for (const s of [55, 320, 640, 900]) assert.ok(Math.abs(along(t, timeAt(t, s)) - s) < 0.5)
  assert.equal(along(t, -1), 0)
  assert.equal(along(t, whole + 5), (t.length - 1) * STEP)
})
test('the gates stand where the legs end', () => {
  const legs = [{ stop: ['Gate 1', 0, -400], metres: 400 }, { stop: ['Gate 2', 300, -400], metres: 300 }, { stop: ['Finish', 300, 0], metres: 400 }]
  const s = stopsAt(line, legs)
  assert.ok(Math.abs(s[0] - 400) < 6 && Math.abs(s[1] - 700) < 8 && Math.abs(s[2] - line.len) < 12, s.join())
})
