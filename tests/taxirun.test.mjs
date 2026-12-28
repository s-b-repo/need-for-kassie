// The taxi trade away from the road: ranks and lines out of the real map, queues, fares, change, mood, pay, the driver's
// standing and the save. Two hundred trips of each length are driven here by somebody who drives as people do.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cleanRanks, lineEnds, routesOf, signTo, LENGTHS, SIGNS, flow, waiting, createTrip, createTaxi, changeQuestion, fareFor, anybody, stepAt, headcount, charterOf, charterPay, CHARTERS, TYPES, LADDER, SEATS, MOST, TAXI_KEY, PERMIT, FINES, CHANGE, HOME } from '../public/taxi.js'
import { join, ruler, planWay } from '../public/taxiway.js'
import { traffic } from '../public/rhythm.js'

const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url)))
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, writes: 0, getItem: (k) => data.get(k) ?? null, setItem(k, v) { this.writes++; data.set(k, String(v)) } } }
// As taxiwork.js has them: the points of the pack, and the taxi ranks out of the list that is added to it.
const pois = map.pois.concat(JSON.parse(readFileSync(new URL('../public/map/places.json', import.meta.url))).add.filter((p) => p[1] === 'rank'))
const ranks = cleanRanks(pois, map.places), ends = lineEnds(ranks, pois, map.places)
const FIRMS = /gautrain|putco|autopax|rea vaya|metrobus|bus\b|depot|coach|\(|\d{3}/i

test('the ranks of the map: enough of them, under names people say, and none run by a bus company', () => {
  assert.ok(ranks.filter((r) => r.kind === 'rank').length >= 28, 'taxi ranks')
  assert.ok(ranks.length >= 90 && ranks.length <= 130, ranks.length + ' with the stations and the malls')
  for (const r of ranks) { assert.doesNotMatch(r.name, FIRMS); assert.match(r.name, /^[A-Z].* rank$/); assert.ok(r.size === 0.6 || r.size === 1 || r.size === 1.5) }
  assert.equal(new Set(ranks.map((r) => r.id)).size, ranks.length); assert.equal(new Set(ranks.map((r) => r.name)).size, ranks.length, 'no two of a name')
  for (const name of ['Bree Street rank', 'Bosman rank', 'Bara rank', 'Noord rank']) assert.equal(ranks.find((r) => r.name === name).size, 1.5, name)
  for (const name of ['Soweto', 'Alexandra', 'Lenasia', 'Mamelodi', 'Soshanguve', 'Rosebank', 'Faraday', 'Germiston', 'Randburg', 'Thembisa']) assert.ok(ranks.some((r) => r.name === name + ' rank'), name)
  for (const a of ranks) for (const b of ranks) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 1100, a.name + ' and ' + b.name + ' stand on top of each other')
  assert.deepEqual(cleanRanks(pois, map.places), ranks, 'the same every time')
  assert.deepEqual(cleanRanks(), cleanRanks([], []))
})

test('every rank runs its own three lines, always the same, each of its length and with a sign of the hand', () => {
  let three = 0
  const signs = new Set()
  for (const r of ranks) {
    const lines = routesOf(r, ends)
    assert.deepEqual(routesOf(r, ends), lines); assert.ok(lines.length >= 2, r.name)
    if (lines.length === 3) three++
    assert.equal(new Set(lines.map((l) => l.name)).size, lines.length)
    for (const l of lines) {
      signs.add(l.sign); assert.ok(SIGNS[l.sign]); assert.doesNotMatch(l.name, FIRMS); assert.notEqual(l.name, r.at)
      const [lo, hi] = LENGTHS[l.length]; assert.ok(l.straight >= lo / 1.41 && l.straight <= hi * 1.41, l.id)
    }
    const by = Object.fromEntries(lines.map((l) => [l.length, l.straight]))
    if (by.short && by.middle) assert.ok(by.short < by.middle, r.name); if (by.middle && by.long) assert.ok(by.middle < by.long, r.name)
  }
  assert.ok(three > ranks.length * 0.9, three + ' of ' + ranks.length); assert.equal(signs.size, 3)
})

test('two stretches of road make one way, and lose the bit nobody would drive', () => {
  const a = { stop: ['', 100, 20], points: [0, 0, 100, 0, 100, 20], metres: 120, streets: [{ at: 0, name: 'Main', kind: 3 }, { at: 2, name: 'Yard', kind: 6 }] }
  const b = { stop: ['End', 300, 0], points: [100, 20, 100, 0, 300, 0], metres: 220, streets: [{ at: 0, name: 'Yard', kind: 6 }, { at: 2, name: 'Main', kind: 3 }] }
  const way = join(a, b)
  assert.deepEqual(way.points, [0, 0, 100, 0, 300, 0]); assert.equal(way.metres, 300); assert.deepEqual(way.stop, b.stop)
  for (const s of way.streets) assert.ok(s.at >= 0 && s.at < way.points.length)
  const plain = join({ stop: ['', 100, 0], points: [0, 0, 100, 0], streets: [{ at: 0, name: 'A', kind: 3 }] }, { stop: ['E', 100, 50], points: [100, 0, 100, 50], streets: [{ at: 0, name: 'B', kind: 3 }] })
  assert.deepEqual(plain.points, [0, 0, 100, 0, 100, 50]); assert.deepEqual(plain.streets.map((s) => [s.name, s.at]), [['A', 0], ['B', 2]])
  const r = ruler(way)
  assert.equal(r.total, 300); assert.deepEqual([r.at(150).x, r.at(150).z], [150, 0]); assert.equal(Math.round((r.at(150).h * 180) / Math.PI), 90)
  assert.equal(r.along(160, 7).at, 160); assert.equal(r.along(160, 7).off, 7); assert.equal(r.at(1e9).x, 300); assert.equal(r.at(-5).x, 0)
})

test('a long way is planned in stretches the sat-nav can read, and one that fails is tried in shorter ones', async () => {
  const asked = [], plan = async (from, [name, x, z]) => { asked.push(Math.max(Math.abs(x - from.x), Math.abs(z - from.z))); return Math.hypot(x - from.x, z - from.z) > 3000 && x > 7000 && asked.length < 6 ? null : { stop: [name, x, z], points: [from.x, from.z, x, z], metres: Math.hypot(x - from.x, z - from.z), streets: [{ at: 0, name: '', kind: 3 }] } }
  const way = await planWay(plan, { x: 0, z: 0 }, ['There', 9000, 3000])
  assert.deepEqual(way.stop, ['There', 9000, 3000]); assert.ok(way.metres >= Math.hypot(9000, 3000) - 1 && way.metres < 16000, way.metres + ' m')
  assert.ok(asked.every((d) => d < 6000), 'no stretch is too long for the box of tiles')
  assert.equal(await planWay(async () => null, { x: 0, z: 0 }, ['Nowhere', 900, 0]), null)
  let on = true; assert.equal(await planWay(async (f, s) => { on = false; return plan(f, s) }, { x: 0, z: 0 }, ['Late', 900, 0], { alive: () => on }), null, 'dropped when nobody waits for it')
})

test('the queue follows the hour, the day, the rain, pay day and December, and is never dead in the day', () => {
  const at = (date, h) => Math.round(flow(1, traffic(date, h).density, { hour: h, date }))
  const tuesday = new Date(2026, 1, 10)
  assert.deepEqual([7, 12, 20, 23].map((h) => at(tuesday, h)), [36, 14, 8, 2], 'seven, noon, eight, before midnight')
  assert.equal(at(new Date(2026, 1, 8), 6), 6, 'a Sunday morning has a floor'); assert.ok(at(new Date(2026, 11, 27), 13) >= 6, 'and so has December')
  for (let d = 0; d < 366; d += 5) for (let h = 5; h < 21; h++) { const date = new Date(2026, 0, 1 + d); assert.ok(flow(0.6, traffic(date, h).density, { hour: h, date }) >= 6) }
  const base = flow(1, 0.6, { hour: 12, date: tuesday })
  assert.ok(Math.abs(flow(1, 0.6, { hour: 12, date: tuesday, wet: 0.8 }) / base - 1.2) < 1e-9); assert.ok(Math.abs(flow(1, 0.6, { hour: 12, date: new Date(2026, 1, 26) }) / base - 1.3) < 1e-9)
  assert.ok(Math.abs(flow(1, 0.6, { hour: 12, date: new Date(2026, 11, 20), long: true }) / base - 2) < 1e-9); assert.ok(Math.abs(flow(1, 0.6, { hour: 12, strike: true }) / base - 2) < 1e-9)
  const r = ranks[0], n = waiting(r, 36, { day: 4, hour: 7.2 })
  assert.ok(n >= 14 && n <= 26); assert.equal(waiting(r, 36, { day: 4, hour: 7.9 }), n, 'the same whoever asks in that hour')
  assert.equal(waiting(r, 36, { day: 4, hour: 7.2, left: 0, since: 0 }), 0, 'a rank just emptied is empty'); assert.equal(waiting(r, 36, { day: 4, hour: 7.2, left: 0, since: 600 }), n, 'and full again in time')
})

test('fares: the flag and four rand a kilometre', () => {
  assert.deepEqual([2500, 5500, 11000].map(fareFor), [34, 46, 68]); assert.equal(fareFor(0), 26); assert.equal(fareFor(100), 26)
})

test('a thousand questions about change: three different answers, and exactly one of them right', () => {
  const random = rng(5)
  for (let k = 0; k < 1000; k++) {
    const q = changeQuestion(random, 26 + 2 * Math.floor(random() * 30))
    assert.equal(q.answers.length, 3); assert.equal(new Set(q.answers).size, 3, JSON.stringify(q))
    assert.equal(q.answers.filter((a) => a === q.right).length, 1); assert.equal(q.right, q.note - q.n * q.each); assert.ok(q.right >= 0 && q.n >= 1 && q.n <= 4, JSON.stringify(q))
    assert.ok(q.answers.every((a) => a >= 0))
  }
})

// Somebody who drives as people do: mostly well, now and then not. skill 0..1.
function drive(random, { metres, kerb = false, skill = 0.7, rate = 1, hour = 12, load = SEATS, music = true, watch = () => {} }) {
  const t = createTrip({ metres, random, kerb, rate, hour, helper: false })
  if (kerb) load = 5 + Math.floor(random() * 3)
  while (t.aboard < load && t.board()) watch(t)
  t.leave(); watch(t)
  let hail = 260, seconds = 0
  for (let done = 0; done < metres; done += 10) {
    const dt = 10 / 12
    seconds += dt
    t.drive(dt, { done, v: 12, over: random() < 0.04 * (1 - skill) ? 25 : 0, brake: random() < 0.02 * (1 - skill) ? 8 : 0, turn: 0, music, stars: 0 })
    if (random() < 0.0012 * (1 - skill)) t.hit(random() < 0.25 ? 'crash' : 'scrape')
    const s = t.next()
    if (s && done >= s.at) { if (s.asleep && random() < skill) t.wake(); if (random() < 0.05 + 0.1 * (1 - skill)) t.past(s.who); else t.stop(random() * (skill > 0.4 ? 30 : 58), s.who); watch(t) }
    if (done > hail) { hail += 250 + random() * 200; if (t.free > 0 && random() < 0.62 && random() < 0.6 + 0.4 * skill) t.board(); else if (random() < 0.1) t.mistaken(); watch(t) }
    const q = t.ask()
    if (q) { const good = random() < 0.55 + 0.4 * skill; t.answer(q, good ? q.right : random() < 0.3 ? null : q.answers.find((a) => a !== q.right)) }
    watch(t)
  }
  return { ...t.finish(), seconds, trip: t }
}

test('over a thousand trips nobody is lost: who got in and did not get out is aboard, and never more than eighteen', () => {
  const random = rng(11)
  for (let k = 0; k < 1000; k++) {
    let out = 0, peak = 0
    const t = createTrip({ metres: 1800 + random() * 11000, random, hour: random() * 24, weekday: Math.floor(random() * 7), kerb: random() < 0.3 })
    let was = 0
    const look = () => { peak = Math.max(peak, t.taken()); out += Math.max(0, was - t.aboard); was = t.aboard; assert.ok(t.mood >= 0 && t.mood <= 100); assert.equal(t.carried - out, t.aboard) }
    for (let n = 0; n < 24; n++) { t.board(undefined, { squeeze: random() < 0.4 }); look() }
    t.leave()
    for (let done = 0; done < t.metres; done += 60) {
      t.drive(1, { done, v: 14, over: random() * 40, brake: random() * 9, turn: random() * 8, music: random() < 0.5, stars: random() < 0.05 ? 1 : 0 })
      if (random() < 0.05) t.hit(['crash', 'scrape', 'pothole'][Math.floor(random() * 3)])
      const s = t.next()
      if (s && done > s.at) random() < 0.3 ? t.past(s.who) : t.stop(random() * 60, s.who)
      look()
      if (random() < 0.1) t.board()
      look()
      const q = t.ask(); if (q) t.answer(q, random() < 0.2 ? null : q.answers[Math.floor(random() * 3)])
    }
    const r = t.finish()
    assert.equal(r.before, Math.max(0, r.fares + r.tips - r.wrong), 'the pay before anything is taken off or put on')
    assert.ok(peak <= MOST); assert.ok(r.factor >= 0.85 && r.factor <= 1.15); assert.ok(Number.isFinite(r.pay) && r.pay >= 0); assert.equal(t.board(), null, 'nobody gets in after the end')
  }
})

test('what a trip pays: two hundred of each length, by drivers of every standing', () => {
  const ranges = { short: [480, 1170], middle: [700, 1700], long: [1000, 2400] }, road = { short: [2000, 3500], middle: [4000, 7000], long: [8000, 14000] }
  for (const [length, [lo, hi]] of Object.entries(ranges)) {
    const random = rng(length.length * 97), pay = []
    for (let k = 0; k < 200; k++) {
      const [a, b] = road[length]
      pay.push(drive(random, { metres: a + (b - a) * random(), skill: 0.35 + 0.65 * random(), rate: LADDER[k % 5].rate, load: random() < 0.7 ? 15 : 9 + Math.floor(random() * 6) }).pay)
    }
    pay.sort((x, y) => x - y)
    const inside = pay.filter((p) => p >= lo && p <= hi).length
    assert.ok(inside >= 180, length + ': ' + inside + ' of 200 between ' + lo + ' and ' + hi + ', from ' + pay[0] + ' over ' + pay[100] + ' to ' + pay[199])
  }
  // A load from the kerb pays like the old rank run did, and only when people are picked up on the way.
  const random = rng(3), kerb = []
  for (let k = 0; k < 200; k++) kerb.push(drive(random, { metres: 1700 + random() * 1700, kerb: true, skill: 0.4 + 0.6 * random() }).pay)
  kerb.sort((x, y) => x - y)
  assert.ok(kerb[100] > 330 && kerb[100] < 660, 'from the kerb ' + kerb[20] + ', ' + kerb[100] + ', ' + kerb[180])
})

test('mood: what they mind, what they like, and who likes what the others hate', () => {
  const load = (...types) => { const t = createTrip({ metres: 4000, random: () => 0.5 }); for (const x of types) t.board(x); t.leave(); return t }
  const t = load('plain', 'plain'), fast = load('late', 'late'), choir = load('choir', 'plain'), s = { done: 10, v: 15, over: 0, brake: 0, turn: 0, music: false, stars: 0 }
  assert.equal(t.mood, 70)
  t.hit('crash'); assert.equal(t.mood, 55); t.hit('scrape'); assert.equal(t.mood, 51); t.hit('pothole'); assert.equal(t.mood, 48); assert.equal(t.clean, false)
  const before = t.mood; for (let k = 0; k < 10; k++) t.drive(0.1, { ...s, over: 30 }); assert.ok(Math.abs(before - t.mood - 1) < 1e-6, 'a second of speeding')
  for (let k = 0; k < 10; k++) fast.drive(0.1, { ...s, over: 30 }); assert.ok(fast.mood > 70, 'whoever is late for work likes it')
  const m = load('plain'); for (let k = 0; k < 600; k++) m.drive(0.1, { ...s, music: true }); assert.ok(Math.abs(m.mood - 78) < 0.2, 'the radio lifts them by eight and no more')
  for (let k = 0; k < 20; k++) choir.drive(0.1, { ...s, music: true }); assert.ok(choir.mood < 70, 'the choir wants it off'); const low = choir.mood; for (let k = 0; k < 20; k++) choir.drive(0.1, s); assert.ok(choir.mood > low, 'and sings')
  // A dab at the brake is nothing; standing on it is.
  const b = load('plain'); for (let k = 0; k < 5; k++) b.drive(0.1, { ...s, brake: 9 }); assert.equal(b.mood, 70); for (let k = 0; k < 6; k++) b.drive(0.1, { ...s, brake: 9 }); assert.equal(b.mood, 68)
  const g = load('gogo'); for (let k = 0; k < 11; k++) g.drive(0.1, { ...s, brake: 9 }); assert.equal(g.mood, 66, 'gogo minds twice')
  const w = load('plain'); for (let k = 0; k < 40; k++) w.drive(1, { ...s, v: 0 }); assert.ok(w.mood < 70 && w.mood > 58, 'standing about'); const ok = load('plain'); for (let k = 0; k < 40; k++) ok.drive(1, { ...s, v: 0, stop: true }); assert.equal(ok.mood, 70, 'not at a stop')
})

test('stops: at the kerb, a walk back, and right past; and whoever sleeps', () => {
  const far = (type = 'plain') => { const t = createTrip({ metres: 6000, random: (() => { let k = 0; const list = [0.5, 0.5, 0.5, 0.5, 0.5, 0.99, 0.1, 0.5]; return () => list[k++ % list.length] })() }); t.board(type); t.board('plain'); t.leave(); return t }
  const at = (t) => { t.riders[0].to = 2000; t.riders[1].to = 6000; t.drive(1, { done: 1900, v: 10 }); return t.next() }
  let t = far(), s = at(t)
  assert.equal(s.at, 2000); assert.equal(s.who.length, 1)
  let r = t.stop(12, s.who); assert.equal(r.mood, 3); assert.ok(r.tip >= 2 && r.tip <= 5); assert.equal(t.aboard, 1); assert.equal(t.next(), null, 'the other one stays to the end')
  t = far(); r = t.stop(40, at(t).who); assert.equal(r.mood, -3); assert.equal(r.tip, 0)
  t = far(); s = at(t); assert.equal(t.stop(80, s.who), null); assert.equal(t.past(s.who), -8); assert.equal(t.clean, false); assert.ok(t.next().at > 1900 && t.next().at < 2200, 'they take the next chance')
  t = far('sleeper'); s = at(t); assert.ok(s.asleep); t.past(s.who); assert.equal(t.next(), null); assert.equal(t.aboard, 2, 'slept past it'); assert.equal(t.finish().lost, 1)
  t = far('sleeper'); at(t); assert.equal(t.wake(500).length, 1); assert.equal(t.next().asleep, false)
})

test('money: change, somebody short, and everybody’s money back', () => {
  const t = createTrip({ metres: 5000, random: rng(8) }); for (let k = 0; k < 12; k++) t.board('plain'); t.leave()
  t.drive(20, { done: 100, v: 10 })
  const q = t.ask(); assert.ok(q); assert.equal(t.ask(), null, 'one at a time')
  const before = t.mood
  assert.deepEqual(t.answer(q, q.right), { right: true, mood: 0 })
  assert.equal(t.answer(q, q.right - 5).mood, -6); assert.equal(t.mood, before - 6)
  assert.equal(t.answer(q, q.right + 20).lost, 20); assert.equal(t.wrong, 20)
  assert.equal(t.answer(q, null).mood, -4)
  const fares = t.fares; t.short(t.riders[0], true); assert.equal(t.fares, fares - 15); t.short(t.riders[1], false); assert.equal(t.fares, fares - 15)
  const r = t.refund(); assert.equal(r.n, 12); assert.equal(t.fares, 0); assert.equal(t.aboard, 0); assert.equal(t.finish().pay, 0)
  // A student pays half, a trader pays for two and takes two.
  const u = createTrip({ metres: 5000, random: () => 0.1 }); const [a, b, c] = ['plain', 'student', 'trader'].map((x) => u.board(x)); assert.ok(Math.abs(b.fare - a.fare / 2) <= 1); assert.equal(c.fare, a.fare * 2); assert.equal(u.taken(), 4)
  for (const h of [0, 7, 12, 19]) for (let d = 0; d < 7; d++) assert.ok(TYPES[anybody(rng(h * 7 + d), h, d)])
  let uncles = 0; const x = rng(2); for (let k = 0; k < 400; k++) if (anybody(x, 9, 3) === 'uncle') uncles++; assert.equal(uncles, 0, 'uncle travels in the evening')
})

test('a trip that goes wrong in other ways: put down further on, bumped from behind, and too many aboard', () => {
  const s = { v: 12, over: 0, brake: 0, turn: 0, music: false, stars: 0 }, load = (n, o = {}) => { const t = createTrip({ metres: 6000, random: rng(21), ...o }); for (let k = 0; k < n; k++) t.board('plain', { squeeze: k >= SEATS }); t.leave(); return t }
  // Put down further along (a tow, a jump of the map): whoever wanted out before that now rides to the end.
  let t = load(12); t.riders[0].to = 1000; t.riders[1].to = 5000; t.skip(3000); assert.equal(t.done, 3000); assert.equal(t.riders[0].to, 6000); assert.equal(t.riders[1].to, 5000); t.drive(1, { ...s, done: 200 }); assert.ok(t.done >= 3000, 'never backwards')
  t = load(4); t.hit('bumped'); assert.equal(t.mood, 68); assert.equal(t.clean, true, 'he stood still: that is not his dent'); t.hit('scrape'); assert.equal(t.clean, false); assert.equal(t.tally.hits, 1)
  // A short cut past two stops: they all say it at once, and it counts once.
  t = load(12); t.riders.forEach((r, k) => { r.to = k < 2 ? 1000 : k < 5 ? 1600 : 6000 }); t.drive(1, { ...s, done: 1800 }); const all = t.next(); assert.equal(all.who.length, 5); assert.equal(t.past(all.who), -8); assert.equal(t.next().who.length, 5, 'and they get out together at the next chance')
  // Eighteen: the last three get out again with their money back.
  t = load(18); assert.equal(t.taken(), MOST); assert.equal(t.mood, 60); const was = t.fares, last = t.riders.slice(-3).reduce((n, r) => n + r.fare, 0), out = t.unload(); assert.equal(out.length, 3); assert.equal(t.taken(), SEATS); assert.equal(t.fares, was - last); assert.equal(t.carried, 15); assert.equal(t.unload().length, 0)
  t = createTrip({ metres: 6000, random: () => 0.5 }); for (let k = 0; k < 14; k++) t.board('plain'); assert.equal(t.board('trader'), null, 'no room for two'); assert.ok(t.board('trader', { squeeze: true })); assert.equal(t.unload().length, 1); assert.equal(t.taken(), 14, 'whoever holds two seats gives back two')
})

test('KSS counts heads: what it costs, and the one warning', () => {
  assert.deepEqual(headcount({ taken: 15, permit: true }), { over: 0, squeeze: 0, paper: 0, fine: 0, warning: false })
  assert.equal(headcount({ taken: 17, permit: true }).fine, FINES.squeeze); assert.equal(headcount({ taken: 17 }).over, 2)
  const first = headcount({ taken: 9, permit: false, warned: false }); assert.equal(first.fine, 0); assert.equal(first.warning, true)
  assert.equal(headcount({ taken: 9, permit: false, warned: true }).fine, FINES.permit); assert.equal(headcount({ taken: 18, permit: false, warned: true }).fine, FINES.squeeze + FINES.permit)
})

test('charters: one sum, one thing to look after, and half of it when that goes wrong', () => {
  assert.equal(new Set(Array.from({ length: CHARTERS.length }, (_, d) => charterOf(d).id)).size, CHARTERS.length, 'a different one every day'); assert.ok(charterOf(-3) && charterOf(1e6))
  assert.equal(charterPay(3000), 2500); assert.equal(charterPay(8000), 3340); assert.equal(charterPay(40000), 4000)
  const by = Object.fromEntries(CHARTERS.map((c) => [c.id, c])), calm = { jolts: 0, fast: 0, hits: 0, holes: 0, blue: 0, clock: 0 }
  for (const c of CHARTERS) { assert.equal(c.wrong(calm, 8000), null, c.id); assert.equal(typeof c.now(calm, 8000), 'string'); for (const text of [c.name, c.text, c.rule]) assert.doesNotMatch(text, /child|school|kid/i) }
  assert.ok(by.wedding.wrong({ ...calm, jolts: 2 })); assert.equal(by.wedding.wrong({ ...calm, jolts: 1 }), null); assert.ok(by.choir.wrong({ ...calm, fast: 5.1 })); assert.ok(by.stokvel.wrong({ ...calm, hits: 1 })); assert.ok(by.bakery.wrong({ ...calm, holes: 3 })); assert.equal(by.bakery.wrong({ ...calm, holes: 2 }), null); assert.ok(by.court.wrong({ ...calm, blue: 2 }))
  // Kick-off leaves time for 32 km/h and the robots: tight, and never out of reach.
  for (const m of [4000, 8000, 13000]) { let limit = 1; while (!by.cup.wrong({ ...calm, clock: limit }, m)) limit++; assert.ok(m / limit < 9 && m / limit > 6, m + ' m in ' + limit + ' s') }
  const ride = (o) => { const t = createTrip({ metres: 8000, random: rng(4), fixed: 3000, rate: 1.5, helper: true, cut: 0.7, ...o }); for (let k = 0; k < 14; k++) assert.equal(t.board('plain').fare, 0); t.leave(); t.drive(60, { done: 100, v: 10 }); assert.equal(t.ask(), null, 'nobody pays, nobody needs change'); assert.equal(t.next(), null, 'and nobody gets out on the way'); t.hit('crash'); return t }
  assert.ok(Math.abs(ride().finish().pay - 3010) <= 10, 'as agreed, with a few coins'); assert.ok(Math.abs(ride().finish({ broken: true }).pay - 1510) <= 10)
  // What a charter is judged by is what happened.
  const t = createTrip({ metres: 8000, random: rng(4), fixed: 3000 }); t.board('plain'); t.leave(); const s = { done: 10, v: 20, over: 0, brake: 0, turn: 0, music: false, stars: 0 }
  for (let k = 0; k < 12; k++) t.drive(0.1, { ...s, brake: 9 }); assert.equal(t.tally.jolts, 1); for (let k = 0; k < 30; k++) t.drive(0.1, { ...s, over: 20 }); assert.ok(Math.abs(t.tally.fast - 3) < 0.11); t.drive(1, { ...s, stars: 1 }); assert.equal(t.tally.blue, 1); t.hit('pothole'); assert.equal(t.tally.holes, 1); assert.ok(t.tally.clock > 4)
})

test('the share of an association, the fares of a stay-away and a helper: each does its part of the pay', () => {
  const pay = (o) => { const t = createTrip({ metres: 5000, random: rng(9), ...o }); for (let k = 0; k < 15; k++) t.board('plain'); t.leave(); t.riders.forEach((r) => { r.to = 5000 }); return t.finish().pay }
  const plain = pay({})
  assert.ok(Math.abs(pay({ cut: 0.7 }) / plain - 0.7) < 0.02); assert.ok(Math.abs(pay({ helper: true }) / plain - 0.9) < 0.02); assert.ok(Math.abs(pay({ rate: 1.5 }) / plain - 1.5) < 0.02); const dear = pay({ times: 2 }) / plain; assert.ok(dear > 1.85 && dear <= 2.02, 'the fares double, the tips do not: ' + dear)
  const taxi = createTaxi(store()); taxi.done({ carried: 9, pay: 500, clean: true }); assert.equal(taxi.done({ carried: 14, pay: 4000, clean: true }, null, { hired: true }).record, false); assert.equal(taxi.best, 500, 'a charter is no record of a load')
  assert.equal(taxi.charter(7), undefined); assert.equal(taxi.chartered, 7)
})

test('a hand at the kerb: town, local or Orange Farm, for any place on the map', () => {
  assert.equal(signTo(4969, 22713), 'up'); assert.equal(signTo(-13434, 51648), 'cup'); assert.equal(signTo(-10992, 24686), 'down'); assert.equal(signTo(0, 0, 'city'), 'up')
  // After a train there are more people than a rank would hold otherwise, for a while.
  const r = ranks.find((x) => x.at === 'Germiston') ?? ranks[0]; assert.equal(waiting(r, 6, { hour: 12, left: 30, since: 0, most: 40 }), 30); assert.ok(waiting(r, 6, { hour: 12, left: 30, since: 0 }) < 30); assert.equal(waiting(r, 6, { hour: 12, left: 38, since: 600, most: 40 }), 40)
})

test('the driver: people carried make the standing, and the save is written once a trip', () => {
  const s = store(), taxi = createTaxi(s), trip = { carried: 20, pay: 800, clean: true }
  assert.equal(taxi.rank.name, 'Spare driver'); assert.equal(taxi.long, false)
  assert.deepEqual(taxi.done(trip, 'a>b'), { up: null, record: false }); assert.equal(s.writes, 1, 'one trip, one write')
  taxi.done(trip, 'a>b'); const third = taxi.done({ ...trip, pay: 1200 }, 'a>b'); assert.equal(third.up.name, 'Regular'); assert.equal(third.record, true); assert.equal(s.writes, 3); assert.ok(taxi.long)
  assert.deepEqual(taxi.routes['a>b'], [3, 1200]); assert.equal(taxi.next.left, 120)
  assert.deepEqual(LADDER.map((l) => stepAt(l.at)), [0, 1, 2, 3, 4, 5]); assert.equal(stepAt(59), 0); assert.equal(stepAt(1e9), 5)
  assert.equal(taxi.setHome('soweto'), false, 'not yet'); taxi.helper = true; assert.equal(taxi.helper, false, 'a helper comes later')
  while (taxi.step < 4) taxi.done(trip); assert.ok(taxi.setHome('soweto')); assert.equal(taxi.boost({ id: 'soweto' }), HOME); assert.equal(taxi.boost({ id: 'x' }), 1); assert.equal(taxi.helper, true)
  assert.equal(taxi.permitLeft(100), 0); taxi.renew(100); assert.equal(taxi.permitLeft(100), PERMIT.minutes * 60); taxi.renew(200); assert.equal(taxi.permitLeft(200), PERMIT.minutes * 120 - 100, 'on top of what is left')
  const prizes = []; for (let k = 0; k < 11; k++) if (taxi.counted(k !== 5)) prizes.push(k); assert.deepEqual(prizes, [4, 10], 'every fifth right one in a row'); assert.equal(CHANGE.row, 5)
  taxi.part('assoc').mine = 'x'; taxi.dirty(); taxi.save()
  const again = createTaxi(s); assert.equal(again.carried, taxi.carried); assert.equal(again.home, 'soweto'); assert.equal(again.part('assoc').mine, 'x'); assert.equal(again.permitLeft(200), taxi.permitLeft(200)); const w = s.writes; again.save(); assert.equal(s.writes, w, 'nothing new, nothing written')
})

test('a damaged save is a new driver, and a runaway one stays small', () => {
  for (const bad of ['', 'x', '[]', '7', 'null', '{"carried":"many","trips":-4,"clean":1e99,"routes":[1],"home":7,"permit":null,"parts":[]}', '{"routes":{"a":{"x":1},"b":[0,1],"c":["2"]},"parts":{"assoc":7}}']) {
    const t = createTaxi(store({ [TAXI_KEY]: bad }))
    assert.equal(t.carried, 0, bad); assert.equal(t.rank.name, 'Spare driver'); assert.equal(t.home, null); assert.deepEqual(t.routes, {}); assert.deepEqual(t.part('assoc'), {})
    t.done({ carried: 3, pay: 100, clean: false }); assert.equal(t.carried, 3)
  }
  const s = store(), t = createTaxi(s); for (let k = 0; k < 400; k++) t.done({ carried: 1, pay: 10, clean: true }, 'line-' + k)
  assert.ok(Object.keys(t.routes).length <= 150); assert.ok(s.data.get(TAXI_KEY).length < 8000)
  createTaxi(null).done({ carried: 1, pay: 1, clean: true }); createTaxi({ getItem() { throw new Error('no') }, setItem() { throw new Error('full') } }).done({ carried: 1, pay: 1, clean: true })
})
