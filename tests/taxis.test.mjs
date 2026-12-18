// Minibus taxis in traffic (public/roam.js, Traffic kind 3) on real map tiles: they drive harder
// than everyone else, and the rest of the traffic keeps to the rules.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { City, Traffic, TILE } from '../public/roam.js'
import { armFor, signal, stopArms, stopLine } from '../public/signals.js'
import { load } from './tiles.mjs'

// Watches traffic for `seconds` and sorts what it sees into taxis and everyone else.
function watch(city, seconds, seed, [x, z]) {
  const t = new Traffic(city, 900, seed)
  t.target = 700
  // Traffic is spawned around the player. This one hovers high above, so nobody queues behind it.
  const far = { x, z, y: 1e4 }
  const dt = 1 / 20
  const seen = { taxi: newTally(), other: newTally() }
  const was = new Map() // slot -> { e, d, end, kind, code, sign, slowest }
  for (let k = 0; k < seconds / dt; k++) {
    t.update(dt, far, {})
    for (let i = 0; i < t.n; i++) {
      const e = t.edge[i]
      if (!e || t.state[i]) { was.delete(i); continue }
      const tally = t.kind[i] === 3 ? seen.taxi : seen.other
      const d = t.dir[i], left = d > 0 ? e.len - t.s[i] : t.s[i], v = t.v[i]
      // Speed against the street's own, while moving freely.
      if (v > 3 && e.kind <= 6) { tally.pace += v / e.speed; tally.moving++ }
      if (t.hold[i] > 0 && !(t.hold[i] < 0)) tally.holding.add(t.ids[i])
      let w = was.get(i)
      if (!w || w.e !== e || w.d !== d) {
        // It has left the street it was on. A slot also takes a new id on every street, so the same
        // car is the one whose new street starts at the junction where its last one ended.
        const from = d > 0 ? e.a : e.b
        if (w && w.end === from && w.kind === t.kind[i]) {
          if (w.code) tally[w.code]++
          if (w.sign) tally.signs.push(w.slowest)
        }
        w = { e, d, end: d > 0 ? e.b : e.a, kind: t.kind[i], code: null, sign: false, slowest: Infinity }
        was.set(i, w)
      }
      const node = city.nodes.get(d > 0 ? e.b : e.a)
      if (!node || node.edges.length < 3) continue
      const arm = armFor(node, t.h[i])
      if (!arm || arm.e !== e) continue
      if (node.signal) {
        // The light as the car crosses its stop line.
        if (left <= arm.line && left > arm.line - v * dt - 0.01 && v > 1) w.code = signal(node, t.h[i], t.time, t.signalMode)
      } else if (stopArms(node).includes(arm) && left < stopLine(arm) + 6) {
        w.sign = true
        w.slowest = Math.min(w.slowest, v)
      }
    }
  }
  return seen
}
function newTally() {
  return { pace: 0, moving: 0, holding: new Set(), green: 0, amber: 0, red: 0, go: 0, hold: 0, dark: 0, flash: 0, signs: [] }
}

test('minibus taxis drive harder than the rest: faster, through ambers and reds, rolling stop signs', () => {
  // Central Johannesburg, where most junctions have lights.
  const cbd = new City()
  load(cbd, Math.floor(4969 / TILE), Math.floor(-22713 / TILE), 1)
  const a = watch(cbd, 90, 17, [4969, 22713])
  const pace = (x) => x.pace / x.moving
  assert.ok(a.taxi.moving > 500 && a.other.moving > 5000, JSON.stringify([a.taxi.moving, a.other.moving]))
  assert.ok(pace(a.taxi) > pace(a.other) * 1.1, `taxis at ${pace(a.taxi).toFixed(2)} of the limit, others ${pace(a.other).toFixed(2)}`)
  const through = (x) => x.green + x.amber + x.red
  const reds = (x) => x.red / Math.max(1, through(x))
  assert.ok(through(a.taxi) >= 20 && through(a.other) >= 200, JSON.stringify([through(a.taxi), through(a.other)]))
  // Others cross on red only when caught inside the junction box; taxis do it as a habit.
  assert.ok(reds(a.taxi) > 0.05 && reds(a.taxi) > 4 * reds(a.other), `red share taxis ${reds(a.taxi).toFixed(3)}, others ${reds(a.other).toFixed(3)}`)

  // A suburb with stop signs: other drivers come to rest at them, most taxi drivers do not.
  const suburb = new City()
  load(suburb, Math.floor(2718 / TILE), Math.floor(-16805 / TILE), 1)
  const b = watch(suburb, 90, 5, [2718, 16805])
  const stopped = (list) => list.filter((v) => v < 0.5).length / Math.max(1, list.length)
  assert.ok(b.other.signs.length >= 40 && b.taxi.signs.length >= 5, JSON.stringify([b.other.signs.length, b.taxi.signs.length]))
  assert.ok(stopped(b.other.signs) > 0.9, `others stopped at ${stopped(b.other.signs).toFixed(2)} of signs`)
  assert.ok(stopped(b.taxi.signs) < 0.6, `taxis stopped at ${stopped(b.taxi.signs).toFixed(2)} of signs`)

  // Only taxis pull in for passengers, and plenty of them do.
  assert.equal(a.other.holding.size + b.other.holding.size, 0)
  assert.ok(a.taxi.holding.size + b.taxi.holding.size >= 5, 'taxis that stopped for passengers: ' + (a.taxi.holding.size + b.taxi.holding.size))
})

test('a taxi stops at the kerb for a passenger, the car behind waits, and the taxi pulls out again', () => {
  const city = new City()
  load(city, Math.floor(2718 / TILE), Math.floor(-16805 / TILE), 0)
  const e = [...city.edges.values()].filter((x) => x.kind >= 4 && x.kind <= 6 && x.len > 220 && !(x.flags & 1) && !x.lift).sort((p, q) => q.len - p.len)[0]
  assert.ok(e, 'a long two-way street')
  const t = new Traffic(city, 2, 3)
  t.n = 2
  t.place(0, e, 1, 20)
  t.place(1, e, 1, 4)
  for (const i of [0, 1]) { t.lane[i] = 0; t.off[i] = t.offset(e, 0); t.pace[i] = 1; t.v[i] = 9 }
  t.kind[0] = 3; t.dare[0] = 0.5; t.due[0] = 1.5
  t.kind[1] = 0; t.dare[1] = 0; t.due[1] = 1
  const player = { x: 9e6, z: 9e6 }
  const lane = t.off[0]
  let held = 0, kerb = -Infinity, closest = Infinity, behindStopped = false
  for (let k = 0; k < 20 * 14 && t.edge[0] === e && t.edge[1] === e; k++) {
    t.update(1 / 20, player, {})
    if (t.hold[0] > 0) { held++; kerb = Math.max(kerb, t.off[0]); if (t.v[1] < 0.3) behindStopped = true }
    closest = Math.min(closest, t.s[0] - t.s[1])
  }
  assert.ok(held > 20, 'held at the kerb for ' + held / 20 + ' s')
  assert.ok(kerb > lane + 0.5 && kerb <= e.width / 2 - 1.1, `pulled in to ${kerb.toFixed(2)} of ${(e.width / 2).toFixed(2)}`)
  assert.ok(behindStopped, 'the car behind queued')
  assert.ok(closest > 4.4, 'and did not drive into it: ' + closest.toFixed(2))
  assert.ok(t.v[0] > 3 || t.edge[0] !== e, 'the taxi drove off again')
})
