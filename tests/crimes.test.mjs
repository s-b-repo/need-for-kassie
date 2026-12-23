// Crimes to stop (public/crimes.js) and people who are hooted or whistled at (public/reactions.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createWalkers, FIGURES } from '../public/walkers.js'
import { CRIMES, KEY, createCrimes, rankOf } from '../public/crimes.js'
import { FULL, HOOT, LAST, LINES, TEMPERS, WHISTLE, createBubbles, createReactions, stageOf, temper } from '../public/reactions.js'

function town(capacity = 40) {
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [[45, 0, 0, 1, -1, [500, 760, 4500, 760, 4500, 850, 500, 850]], [45, 0, 0, 1, -1, [500, 1150, 4500, 1150, 4500, 1240, 500, 1240]]] })
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scene = new THREE.Scene(), walkers = createWalkers({ scene, city, ground: () => 0, random, capacity, shadows: false })
  const bubbles = createBubbles({}), saved = new Map(), paid = [], said = []
  const storage = { getItem: (k) => saved.get(k) ?? null, setItem: (k, v) => saved.set(k, v) }
  const crimes = createCrimes({ scene, city, ground: () => 0, random, walkers, bubbles, storage, buildCar: () => new THREE.Group(), say: (t) => said.push(t), pay: (n, why) => paid.push([n, why]) })
  const bother = createReactions({ walkers, bubbles, random })
  const car = { x: 210, z: -100, vx: 0, vz: 0, h: Math.PI / 2 }
  const offences = [], news = []
  const step = (seconds, { busy = 0, each } = {}) => {
    for (let t = 0; t < seconds; t += 0.05) {
      car.x += car.vx * 0.05; car.z += car.vz * 0.05
      crimes.frame(0.05, { car, busy: true }); news.push(...bother.frame(0.05, car)); bubbles.frame(0.05)
      walkers.update(0.05, car, [car], busy)
      for (const h of walkers.hits) if (!crimes.struck(h)) offences.push(h)
      if (each?.() === false) return
    }
  }
  return { city, scene, walkers, crimes, bother, bubbles, car, step, paid, said, saved, offences, news, random }
}
// Straight through somebody at 12 m/s.
function ram(w, p) {
  const { car, step } = w, h = Math.atan2(p.x - car.x, car.z - p.z)
  car.h = h; car.x = p.x - Math.sin(h) * 6; car.z = p.z + Math.cos(h) * 6
  car.vx = Math.sin(h) * 12; car.vz = -Math.cos(h) * 12
  // Steering after them, as a player does.
  step(3, { each() { const k = Math.atan2(p.x - car.x, car.z - p.z); car.h = k; car.vx = Math.sin(k) * 12; car.vz = -Math.cos(k) * 12; return p.state === 'up' } })
  car.vx = car.vz = 0
}

test('every crime can be set out, has somebody to help and somebody to stop, and runs its course', () => {
  for (const [id, def] of Object.entries(CRIMES)) {
    for (const [role, , , , , figures] of def.cast) for (const f of figures) assert.ok(FIGURES.includes(f) && f !== 'child', id + ' ' + role)
    const w = town(), c = w.crimes.spawn(id, 250, -100)
    assert.ok(c, id)
    assert.ok(c.victim && c.crooks.length >= 1, id)
    w.step(1); assert.equal(c.phase, 'on', id)
    // Left alone they get away with it, nothing is paid, and nobody has been hurt.
    w.step(def.time + 90, { each() { for (const p of w.walkers.people) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.z), id) } })
    assert.equal(w.paid.length, 0, id)
    assert.ok(w.said.some((s) => s === def.lost), id + ': ' + w.said)
    assert.equal(w.crimes.state.stopped, 0)
    w.crimes.clear()
    assert.equal(w.scene.children.filter((o) => o.type === 'Group').length, 0, id + ' leaves nothing behind')
  }
})

test('a hijacker driven over is stopped: no offence, a reward, and the victim can be helped', () => {
  const w = town(), c = w.crimes.spawn('hijack', 250, -100)
  w.step(1)
  const [a, b] = c.crooks
  ram(w, a)
  assert.notEqual(a.state, 'up'); assert.equal(w.offences.length, 0); assert.equal(c.phase, 'flee')
  w.step(0.3)
  ram(w, b)
  w.step(0.5)
  assert.equal(c.down, 2); assert.equal(c.phase, 'over'); assert.equal(w.offences.length, 0)
  assert.equal(w.paid.length, 1); assert.ok(w.paid[0][0] >= 1400, String(w.paid[0]))
  assert.equal(w.crimes.state.stopped, 1)
  w.car.x = c.victim.x + 4; w.car.z = c.victim.z
  w.step(3)
  assert.equal(w.crimes.state.helped, 1); assert.equal(w.paid.length, 2)
  assert.deepEqual(JSON.parse(w.saved.get(KEY)), { stopped: 1, helped: 1 })
})

test('driving over the victim is an offence and earns nothing', () => {
  const w = town(), c = w.crimes.spawn('mugging', 250, -100)
  w.step(1)
  ram(w, c.victim)
  assert.ok(w.offences.length >= 1)
  w.step(60)
  assert.equal(w.crimes.state.stopped, 0); assert.equal(w.paid.length, 0)
})

test('hooting long enough makes them run with nothing', () => {
  const w = town(), c = w.crimes.spawn('wheels', 250, -100)
  w.car.x = 235; w.step(1)
  for (let i = 0; i < 6 && c.phase === 'on'; i++) { assert.ok(w.crimes.alarm(w.car) > 0); w.step(0.7) }
  assert.equal(c.phase, 'flee'); assert.ok(c.empty)
  w.step(40)
  assert.equal(w.crimes.state.stopped, 1); assert.equal(w.paid.length >= 1, true)
})

test('hijackers who get the car drive off, and a ram puts them on foot', () => {
  const w = town(), c = w.crimes.spawn('hijack', 250, -100)
  w.step(CRIMES.hijack.time + 1)
  assert.ok(c.ride.moving); assert.equal(c.crooks.length, 0)
  const x = c.ride.x
  w.step(2); assert.ok(Math.abs(c.ride.x - x) > 5, 'it has driven off')
  const r = c.ride
  w.car.h = r.h + Math.PI; w.car.x = r.x + Math.sin(r.h) * 7; w.car.z = r.z - Math.cos(r.h) * 7
  w.car.vx = -Math.sin(r.h) * 10; w.car.vz = Math.cos(r.h) * 10
  w.step(1, { each: () => r.moving })
  w.car.vx = w.car.vz = 0
  assert.ok(!r.moving); assert.equal(c.crooks.length, 2)
  w.step(50)
  assert.equal(w.crimes.state.stopped, 1)
})

test('ranks only go up', () => { let r = 0; for (let n = 0; n < 100; n++) { assert.ok(rankOf(n) >= r); r = rankOf(n) } assert.equal(r, 4) })

test('there are hundreds of reactions, none twice, for every temper and stage', () => {
  assert.ok(LINES.length >= 350, String(LINES.length)); assert.equal(new Set(LINES).size, LINES.length)
  for (const t of TEMPERS) { assert.equal(HOOT[t].length, 5); assert.equal(WHISTLE[t].length, 3); assert.ok(LAST[t][1].length >= 3) }
  for (const l of LINES) assert.ok(l.length < 70, l)
  let s = 0; for (let n = 1; n < FULL; n++) { assert.ok(stageOf(n) >= s); s = stageOf(n) } assert.equal(s, 4)
})

test('hooting at one person the whole time: the same one, a new line each time, and an end to their patience', () => {
  const w = town(), acts = new Set(), all = new Set()
  w.step(3, { busy: 1 })
  for (let round = 0; round < 14; round++) {
    w.bother.clear()
    const q = w.walkers.people.filter((p) => p.state === 'up' && !p.path && !(p.fear > 0) && FIGURES[p.kind] !== 'child')[round]
    if (!q) break
    w.car.x = q.x; w.car.z = q.z + (q.z > -100 ? -6 : 6)
    const first = w.bother.poke(w.car, 'hoot')
    if (!first || first.temper === 'child') continue
    const said = [first.text]
    let end = null
    for (let i = 1; i < FULL; i++) { w.step(0.7, { busy: 0.5 }); const r = w.bother.poke(w.car, 'hoot'); if (!r || r.p !== first.p) break; if (r.text) said.push(r.text); if (r.act) { end = r; break } }
    assert.equal(new Set(said).size, said.length, said.join(' | '))
    said.forEach((s) => all.add(s))
    if (end) { acts.add(end.act); assert.equal(LAST[temper(end.p)][0], end.act) }
    w.step(16, { busy: 0.5 })
    assert.ok(!first.p.path, 'back on the pavement')
  }
  assert.ok(acts.size >= 3, [...acts].join()); assert.ok(all.size > 50, String(all.size))
})

test('nobody whistles at a child', () => {
  const w = town()
  w.step(3, { busy: 1 })
  const child = FIGURES.indexOf('child')
  for (const p of w.walkers.people) p.kind = child
  assert.equal(w.bother.poke({ ...w.car, x: w.walkers.people[0].x, z: w.walkers.people[0].z }, 'whistle'), null)
})
