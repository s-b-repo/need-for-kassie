import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATIONS, SOURCE, PERIOD, worst, note, createHotspots, REACH } from '../public/hotspots.js'
import { createHijack, BOX, REACH as WALK, LAMINATED, WAIT } from '../public/hijack.js'

// A flat stand-in for the projection: a degree of latitude or longitude is 100 km.
const world = (lat, lon) => [(lon - 28) * 1e5, -(lat + 26) * 1e5]

test('the hotspots are the police list as printed: Gauteng stations, counts and positions', () => {
  assert.equal(SOURCE.length, 2)
  assert.deepEqual(Object.values(PERIOD), ['April to June 2024', 'October to December 2024'])
  assert.equal(STATIONS.length, 26)
  // Spot checks against the two tables.
  const by = Object.fromEntries(STATIONS.map((s) => [s.station, s]))
  assert.deepEqual(by['Ivory Park'].q3, [77, 1])
  assert.deepEqual(by['Orange Farms'].q1, [81, 4])
  assert.deepEqual(by['Boksburg North'].q1, [35, 30])
  assert.equal(by['Olievenhoutbosch'].ll, null, 'no open position: listed, not placed')
  for (const s of STATIONS) {
    assert.ok(s.q1 || s.q3, s.station + ' is in at least one list')
    for (const q of [s.q1, s.q3]) if (q) assert.ok(q[0] >= 35 && q[0] <= 81 && q[1] >= 1 && q[1] <= 30, s.station)
    if (s.ll) assert.ok(s.ll[0] > -27.2 && s.ll[0] < -25.0 && s.ll[1] > 27.0 && s.ll[1] < 29.2, s.station + ' is in Gauteng')
  }
  assert.equal(worst(by['Germiston']).count, 56)
  assert.match(note(by['Ivory Park']), /77 carjackings reported, October to December 2024, the most of any station in South Africa/)
  assert.match(note(by['Jeppe']), /number 12 in South Africa/)
})

test('a point belongs to the nearest hotspot station unless another station is nearer', () => {
  const spots = createHotspots(world, [['Ivory Park', ...world(-25.99009, 28.20205)], ['Somewhere', ...world(-25.99009, 28.23)]])
  assert.equal(spots.list.length, 25)
  const [x, z] = world(-25.99009, 28.20205)
  assert.equal(spots.at(x + 200, z)?.station, 'Ivory Park')
  assert.ok(spots.at(x, z).danger > 0.9)
  // 1.5 km east is nearer the other mapped station.
  assert.equal(spots.at(x + 1500, z), null)
  // Far from every hotspot.
  assert.equal(spots.at(x + REACH * 5, z + REACH * 5), null)
})

const stopped = (over = {}) => ({ x: 0, z: 0, h: 0, speed: 0, ...over })
function run(jack, car, opts, seconds, each) {
  const news = []
  for (let t = 0; t < seconds; t += 0.05) { news.push(...jack.frame(0.05, car, opts)); each?.(t) }
  return news.map((n) => n.name)
}

test('a try needs a hotspot, a stop and the dice; there is one per stop and a rest after', () => {
  assert.deepEqual(run(createHijack({ random: () => 0 }), stopped(), { danger: 0 }, 60), [], 'never outside a hotspot')
  const moving = createHijack({ random: () => 0 })
  assert.deepEqual(run(moving, stopped({ speed: 8 }), { danger: 1 }, 60), [], 'never on the move')
  const lucky = createHijack({ random: () => 0.99 })
  assert.deepEqual(run(lucky, stopped(), { danger: 1, night: 1 }, 60), [], 'the dice said no')
  const jack = createHijack({ random: () => 0 })
  const news = run(jack, stopped(), { danger: 1 }, 40)
  assert.equal(news[0], 'hijack-start')
  assert.ok(jack.state === 'none' && news.includes('hijacked'), news.join())
  // Taken: no new try for WAIT seconds, even stopped in the same place.
  assert.ok(!run(jack, stopped(), { danger: 1 }, WAIT - 40).includes('hijack-start'))
})

test('drive off before they reach the door and it is over; the glass decides the rest', () => {
  const t0 = 30.05 // the first try comes when the opening rest is over (the stop has lasted STOP by then)
  const go = createHijack({ random: () => 0 }), car = stopped()
  const news = run(go, car, { danger: 1 }, t0 + BOX + 1, (t) => { if (t > t0 + BOX) { car.speed = 10; car.z -= 0.5 } })
  assert.deepEqual(news, ['hijack-start', 'hijack-escaped'])
  assert.equal(go.people.length, 0)
  // With laminated glass the men take longer to get in.
  const slow = createHijack({ random: () => 0 })
  let reached = 0
  run(slow, stopped(), { danger: 1, glass: 1 }, t0 + 15, (t) => { if (slow.state === 'approach' && !reached) reached = t })
  const fast = createHijack({ random: () => 0 })
  run(fast, stopped(), { danger: 1 }, t0 + 15)
  const ends = (glass, armour) => run(createHijack({ random: () => 0 }), stopped(), { danger: 1, glass, armour }, t0 + BOX + WALK + LAMINATED + 1)
  assert.deepEqual(ends(0, 0), ['hijack-start', 'hijacked'])
  assert.deepEqual(ends(2, 0), ['hijack-start', 'hijack-held'], 'bulletproof glass')
  assert.deepEqual(ends(1, 0.5), ['hijack-start', 'hijack-held'], 'laminated glass and full plating')
  assert.deepEqual(ends(1, 0.3), ['hijack-start', 'hijacked'])
  // While they come, the two men walk to the driver's side (the right: +x when facing north).
  const watch = createHijack({ random: () => 0 })
  run(watch, stopped(), { danger: 1 }, t0 + BOX + WALK - 0.2)
  assert.equal(watch.state, 'approach')
  for (const p of watch.people) assert.ok(p.x > 0.8, 'at the right-hand doors: ' + p.x.toFixed(2))
})
