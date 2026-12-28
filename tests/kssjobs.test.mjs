// The ten KSS jobs (kssjobs.js), driven from start to finish on the real streets of the pack by a player who goes where the
// card sends him: what they pay, how they are lost, and that nothing of them stays behind.
import test from 'node:test'
import assert from 'node:assert/strict'
import { openStreet } from './streetworld.mjs'
import { manifest } from './tiles.mjs'
import { createKssJobs } from '../public/kssjobs.js'
import { DUTY, WORK } from '../public/bluework.js'
import { at as onLine } from '../public/freeway.js'

const { sin, cos, hypot, atan2, min, max, PI } = Math
const DT = 1 / 30
// What kssprops.js draws, without a page to draw it on.
function makeProps() {
  const p = {
    thrown: 0, light() {}, nothing: () => ({}), away() { p.rolls.left = 0; p.door.shown = false },
    rolls: { left: 0, load(c, n) { p.rolls.left = n }, throw() { if (p.rolls.left) { p.rolls.left--; p.thrown++ } }, frame() {}, clear() {} },
    door: { shown: false, open: 1, put(x, z, h) { Object.assign(p.door, { shown: true, x, z, h }) }, set(o) { p.door.open = o } },
  }
  return p
}
async function town(id, place, o = {}) {
  const at = manifest.places.find((p) => p[0] === place), w = await openStreet({ x: at[2], z: -at[3], seed: o.seed ?? 7, reach: o.reach }), { h } = w
  const r = h.city.nearestRoad(at[2], -at[3], 300, (e) => e.kind < 8 && e.kind > 2 && e.len > 60)
  w.move(r.x - cos(r.h) * 1.7, r.z - sin(r.h) * 1.7, r.h)
  Object.assign(w, { props: makeProps(), heard: [], held: [], light: { on: false, hold(v) { w.light.on = v; w.held.push(v) } } })
  w.jobs = createKssJobs(h, { side: { rate: () => 1, once: () => !!o.bolts }, light: w.light, props: w.props, heard: (k) => w.heard.push(k) })
  w.frame = (dt) => w.jobs.frame(dt)
  w.over = (won) => w.jobs.ended(won)
  w.started = await w.jobs.start(id)
  return w
}
const marked = (h) => { const list = h.actors.list.filter((a) => a.mode !== 'stand'), one = (re) => list.find((a) => re.test(a.id)); return one(/kss-guard/) ?? one(/kss-(runner|boss|money)/) ?? one(/kss-bolt/) }
// Drives where the card and the beacon say, stands where he is told to, and rams whoever has to be stopped.
//   speed(text), follow(text): how fast, and how far behind somebody, instead     each(w, t, text): called every frame
async function drive(w, { secs = 500, speed, follow, each, until } = {}) {
  const { h } = w, { car } = h
  let t = 0, s = 0, route = null, line = null, n = 0
  while (h.job && t < secs) {
    // The way to the next stop is worked out in the background.
    if (n++ % 30 === 0 || h.job.routing) { await w.planning; await new Promise((done) => setImmediate(done)) }
    const text = w.card ? w.card.text + ' ' + w.card.meta : '', who = marked(h)
    if (until?.(text, t)) return t
    if (/Officers going|getting|Changing|taking the box|Hands where|Stay across|Hold it/.test(text)) w.move(car.x, car.z, car.h, 0)
    else if (who) {
      const c = who.car, cuffs = /handcuffs/.test(text), back = cuffs ? 7 : /pulling over/.test(text) ? 14 : follow?.(text) ?? (t % 1.2 < 0.6 ? 4.2 : 9)
      w.move(c.x - sin(c.h) * back, c.z + cos(c.h) * back, c.h, cuffs ? 0 : back < 5 ? c.speed + 11 : c.speed)
    } else {
      if (h.job.route !== route) { route = h.job.route; s = 0; line = w.route() }
      const v = speed?.(text) ?? 30, b = h.beacon.position, e = hypot(b.x - car.x, b.z - car.z)
      if (line && line.len - s > 12 && e > 30) { s += v * DT; const q = line.at(s); w.move(q.x, q.z, q.h, v) }
      else if (e > 5.5) { const a = atan2(b.x - car.x, car.z - b.z), k = min(e, 9 * DT); w.move(car.x + sin(a) * k, car.z - cos(a) * k, car.h, 6) }
      else w.move(car.x, car.z, car.h, 0)
    }
    each?.(w, t, text)
    w.tick(DT)
    t += DT
  }
  return t
}
// He drives off; what the job left in the street goes when nobody sees it.
function driveOff(w) { const { car } = w.h; for (let k = 0; k < 9 / DT; k++) { w.move(car.x + 1.2, car.z, PI / 2, 36); w.tick(DT) } }
const PLACES = { 'kss-ride': 'Newtown', 'kss-stop': 'Parkhurst', 'kss-escort': 'Parkhurst', 'kss-recover': 'Parkhurst', 'kss-runner': 'Randhart', 'kss-blood': 'Parkhurst', 'kss-raid': 'Newtown', 'kss-chop': 'Turf Club', 'kss-ledger': 'Beverley Gardens', 'kss-boss': 'Saxonwold' }
const FRONTS = { 'kss-ride': 'silk-0', 'kss-runner': 'copper-0', 'kss-raid': 'silk-0', 'kss-chop': 'ghost-0', 'kss-ledger': 'ledger-1' }
const raided = (w) => w.h.nets.list.flatMap((n) => n.fronts.filter((f) => f.raided).map((f) => f.id)).join()

for (const id of Object.keys(DUTY)) test(DUTY[id].name + ': from the first word to the pay, and nothing stays behind', async () => {
  const w = await town(id, PLACES[id]), { h } = w
  assert.ok(w.started, 'it starts: ' + w.said.at(-1))
  assert.ok(h.job.police && h.job.from === 'duty' && h.job.contact && h.job.head && h.job.text.length > 30)
  const first = h.job.pay
  assert.ok(first >= 900 && first % 10 === 0)
  await drive(w, { speed: () => (id === 'kss-raid' ? 18 : 30), follow: (text) => (/too many/.test(text) ? 26 : null), each: (x) => { if (x.asked.length && !x.answered) { x.answered = true; x.asked[0].options[0].fn() } } })
  assert.ok(w.result?.won, w.result ? 'lost: ' + w.result.why : 'not over: ' + w.card.text + ' / ' + w.card.meta)
  assert.ok(w.result.job.pay >= first, 'nothing went wrong, so nothing is missing')
  assert.equal(raided(w), FRONTS[id] ?? '')
  assert.ok(!w.light.on && !h.borrowed && !w.jobs.busy && !w.heard.length)
  driveOff(w)
  assert.equal(h.actors.list.map((a) => a.id).join(), '')
  assert.ok(!h.traffic.stops.length && !w.props.door.shown && !w.props.rolls.left)
})

test('the ones who are too late, too far away or gone are lost, and lose nothing but the job', async () => {
  // Nobody comes: the bakkie reaches its yard, and that is told as what happened.
  let w = await town('kss-runner', 'Randhart')
  w.h.job.time = 0
  await drive(w, { follow: () => 60 })
  assert.deepEqual([w.result.won, w.result.why], [false, 'He is through the gate of the yard'])
  assert.ok(w.props.thrown === 0, 'nobody close enough to throw at'); assert.equal(raided(w), '')
  // Close behind him it comes off the back.
  w = await town('kss-runner', 'Randhart')
  await drive(w, { follow: () => 16, until: (text, t) => t > 25 })
  assert.ok(w.props.thrown >= 4, w.props.thrown + ' rolls'); w.h.end(false)
  // Stopped, and then left standing in the road.
  w = await town('kss-stop', 'Parkhurst')
  await drive(w, { until: (text) => /handcuffs/.test(text) })
  for (let k = 0; k < 30 * 20 && w.h.job; k++) { w.move(w.h.car.x + 0.6, w.h.car.z, PI / 2, 18); w.tick(DT) }
  assert.equal(w.result.why, 'You left him standing there')
  // Against a wall with a car behind him there is nowhere to go, and that is as good as a hit.
  w = await town('kss-stop', 'Parkhurst')
  for (let k = 0; k < 30 * 9 && w.h.job; k++) {
    const c = marked(w.h).car
    Object.assign(c, { x: 1900, z: 15600, vx: 0, vz: 0, speed: 0, w: 0 })
    w.move(c.x - sin(c.h) * 4.8, c.z + cos(c.h) * 4.8, c.h, 0)
    w.tick(DT)
  }
  assert.ok(w.said.includes('Boxed in. He gives up') && w.result?.won, w.said.join(' / '))
  // Too slow for the roller door.
  w = await town('kss-chop', 'Turf Club')
  await drive(w, { until: (text) => /door ▮/.test(text) })
  for (let k = 0; k < 30 * 60 && w.h.job; k++) { w.move(w.h.car.x, w.h.car.z, w.h.car.h, 0); w.tick(DT) }
  assert.equal(w.result.why, 'The door was down before you were there'); assert.equal(raided(w), '')
})

test('every knock takes something off the witness, down to a floor, and it is on the card', async () => {
  const w = await town('kss-escort', 'Parkhurst'), first = w.h.job.pay
  let n = 0
  await drive(w, { each: (x, t, text) => { if (/nerve/.test(text) && x.h.job && t % 2 < DT && n < 3) { n++; x.h.job.talk.knocks++ } } })
  assert.ok(w.result.won && n === 3)
  assert.equal(w.result.job.pay, Math.round((first * 0.7) / 10) * 10)
  assert.deepEqual(w.result.job.rows, [['His nerve', '−30%']])
  assert.equal(w.h.hunters.level, 2); assert.ok(w.h.hunters.jammed === 0, 'nothing keeps them off')
})

test('the raid at first light: silence pays, and so does being there first; a siren costs the first and starts a clock', async () => {
  let w = await town('kss-raid', 'Newtown')
  const first = w.h.job.pay
  assert.equal(w.h.hour, WORK['kss-raid'].hour)
  // Past Sergeant Nkosi, at the speed nobody hears.
  await drive(w, { speed: () => 22 })
  assert.deepEqual(w.result.job.rows, [['Not a sound', '+15%'], ['First at the door', '+15%']], JSON.stringify(w.said))
  assert.equal(w.result.job.pay, Math.round((first * 1.3) / 10) * 10)
  // Quiet for most of the way, and then not: the last few hundred metres fit into the forty seconds.
  w = await town('kss-raid', 'Newtown')
  await drive(w, { speed: (text) => (/^\D*\d+ m/.test(text) ? 34 : 20) })
  assert.ok(w.said.some((s) => /They have heard you/.test(s)) && w.held.includes(true))
  assert.ok(w.result.won); assert.deepEqual(w.result.job.rows[0], ['Not a sound', 'They heard you'])
  // Heard and then late: the room is empty.
  w = await town('kss-raid', 'Newtown')
  await drive(w, { speed: () => 34, until: () => w.said.some((s) => /They have heard you/.test(s)) })
  for (let k = 0; k < 30 * 45 && w.h.job; k++) { w.move(w.h.car.x, w.h.car.z, w.h.car.h, 0); w.tick(DT) }
  assert.deepEqual([w.result.won, w.result.why], [false, 'Out of time'])
})

test('the white taxi: too close for too long and he runs; among people a hit costs; the bag is a question', async () => {
  let w = await town('kss-ledger', 'Beverley Gardens')
  await drive(w, { follow: () => 8, until: (text) => /hits? to stop/.test(text) })
  assert.ok(w.said.some((s) => /in his mirror too long/.test(s)), w.said.join(' / '))
  w.h.end(false)
  w = await town('kss-ledger', 'Beverley Gardens')
  const first = w.h.job.pay
  // A street full of cars, for the first ten seconds.
  Object.assign(w.h.traffic, { n: 12, x: Array(12).fill(0), z: Array(12).fill(0) })
  await drive(w, { each: (x, t, text) => {
    const c = marked(x.h)?.car
    if (c) for (let i = 0; i < 12; i++) { x.h.traffic.x[i] = c.x + 20; x.h.traffic.z[i] = c.z }
    if (t > 4) x.h.traffic.n = 0
    if (x.asked.length && !x.answered) { x.answered = true; x.asked[0].options[1].fn() }
  } })
  assert.ok(w.result.won && w.result.job.pay < first && w.result.job.pay >= first * WORK['kss-ledger'].floor, w.result.job.pay + ' of ' + first)
  assert.deepEqual(w.heard, ['bag']); assert.deepEqual(w.paid, [{ n: WORK['kss-ledger'].bag, label: 'Out of the bag', from: 'crews' }])
})

test('the boss: his chase car takes half of every hit, and Tactical slows him after two minutes', async () => {
  const w = await town('kss-boss', 'Saxonwold'), { h } = w, boss = h.actors.list.find((a) => /boss/.test(a.id))
  const top = boss.tune.top
  await drive(w, { follow: () => 60, until: (text, t) => t > WORK['kss-boss'].tactical + 1 })
  assert.ok(boss.tune.top < top * 0.65 && w.said.some((s) => /Tactical is behind him/.test(s)))
  assert.ok(h.actors.list.some((a) => a.siren && a.name === 'KSS Tactical'))
  assert.match(w.card.meta, /chase car: 3 more/)
  h.end(false)
})

test('his own car comes back however the recovered one ends, and the other one stays where it stood', async () => {
  for (const end of [(h) => h.end(false, 'Car wrecked'), (h) => h.end(false)]) {
    const w = await town('kss-recover', 'Parkhurst'), { h } = w
    await drive(w, { until: (text) => /paint/.test(text) && h.borrowed })
    assert.ok(w.own.vehicle !== h.build.vehicle && h.actors.list.some((a) => /own/.test(a.id)))
    await drive(w, { until: (text, t) => t > 12 })
    end(h)
    assert.ok(!h.borrowed && w.own === null)
    assert.deepEqual(h.actors.list.filter((a) => /kss/.test(a.id)).map((a) => a.id.replace(/-\d+$/, '') + ':' + a.mode), ['kss-found:stand'])
    assert.ok(hypot(h.actors.list[0].car.x - h.car.x, h.actors.list[0].car.z - h.car.z) > 2.5, 'not in each other')
  }
})

test('one after the other, in the same street, as often as he likes', async () => {
  const w = await town('kss-stop', 'Parkhurst')
  for (let k = 0; k < 3; k++) {
    if (k) assert.ok(await w.jobs.start('kss-stop'), 'the next one')
    await drive(w)
    assert.ok(w.result.won, w.result.why)
    w.result = null
  }
  w.jobs.dispose()
})

test('however far off a place is, its door is on a street that somebody can drive to', async () => {
  // In low graphics not much more than the next block is loaded: the rest is looked up when the job is taken.
  for (const [id, place] of [['kss-ride', 'Parkhurst'], ['kss-escort', 'Benoni'], ['kss-recover', 'Sandown'], ['kss-blood', 'Newtown'], ['kss-raid', 'Kempton Park'], ['kss-chop', 'Newtown'], ['kss-chop', 'Kelvin']]) {
    const w = await town(id, place, { reach: 1 })
    // Behind the booms of Kelvin there is no way out: that is said, and no job begins.
    if (place === 'Kelvin') { assert.ok(!w.started && !w.h.job && /no place for that/.test(w.said.at(-1))); continue }
    assert.ok(w.started, id + ' in ' + place)
    const [name, x, z] = w.h.job.stops.at(-1), { city } = (await openStreet({ x, z })).h, road = city.nearestRoad(x, z, 40)
    assert.ok(road && road.d < road.e.width / 2 && !city.inBuilding(x, z), name + ' is not on a street')
    await w.planning
    assert.ok(w.h.job.route, 'no way to ' + w.h.job.stops[0][0])
  }
})

test('the two others stay with him on the raid, come back when they were lost, and leave him room at the door', async () => {
  const w = await town('kss-raid', 'Parkhurst'), { h } = w, one = (re) => h.actors.list.find((a) => re.test(a.id)), lead = one(/lead/), tail = one(/tail/)
  let most = 0, held = null, lost = 0, back = Infinity
  await drive(w, {
    speed: () => 17, until: (text, t) => { if (/Hands where/.test(text)) lost += DT; return lost > 6 },
    each: (x, t) => {
      if (t > 20 && t < 45) most = max(most, lead.dist, tail.dist)
      // Somebody stops the last one at a corner.
      if (t > 45 && !held) held = { x: tail.car.x, z: tail.car.z, done: false }
      if (held && !held.done) { if (hypot(held.x - x.h.car.x, held.z - x.h.car.z) > 135) held.done = t; else Object.assign(tail.car, { x: held.x, z: held.z, vx: 0, vz: 0, speed: 0 }) }
      if (held?.done && t - held.done > 3 && t - held.done < 4) back = min(back, tail.dist)
    },
  })
  assert.ok(most < 60, 'as far off as ' + most.toFixed(0) + ' m')
  assert.ok(back < 60, 'the lost one is ' + back.toFixed(0) + ' m away')
  for (const a of [lead, tail]) assert.ok(a.dist > 4 && a.dist < 25 && a.car.speed < 1, a.id + ' stands ' + a.dist.toFixed(0) + ' m off')
  h.end(false)
})

test('the car that comes for an arrest keeps out of his camera, and its officers get out although the job is over', async () => {
  // Straight up the street in Parkhurst and Midrand (a wrecked runner now brakes to a stop before the bend);
  // in Saxonwold there is no straight way, so it comes round the corner past what stands in the road there.
  for (const [id, place, straight] of [['kss-stop', 'Parkhurst', true], ['kss-stop', 'Midrand', true], ['kss-boss', 'Saxonwold', false]]) {
    const w = await town(id, place), { h } = w, { car } = h, out = [], send = h.walkers.send
    h.walkers.send = (e, path, o) => { if (o.figure === 'guard') out.push(path.at(-1)); return send(e, path, o) }
    await drive(w)
    assert.equal(w.result.won, true)
    let unit = null, line = false
    for (let t = 0, n = 0; t < 45; t += DT) {
      if (n++ % 20 === 0) await new Promise((done) => setImmediate(done))
      w.move(car.x, car.z, car.h, 0)
      w.tick(DT)
      unit ??= h.actors.list.find((a) => /kss-help/.test(a.id))
      line ||= unit?.mode === 'line'
    }
    assert.ok(unit && line !== straight, place + ': nobody comes for him that way')
    const off = hypot(unit.car.x - car.x + sin(car.h) * 7.7, unit.car.z - car.z - cos(car.h) * 7.7)
    assert.ok((unit.there || unit.arrived) && off > 4.5, place + ': it stands ' + off.toFixed(1) + ' m from where he looks from')
    assert.equal(out.length, 2, place + ': officers out')
    for (const p of out) assert.ok(hypot(p.x - car.x, p.z - car.z) < 16)
    // It goes when he does.
    w.move(car.x + 300, car.z, car.h, 0)
    w.tick(DT)
    w.tick(DT)
    assert.ok(!h.actors.list.length, place + ': something stays behind')
  }
})

test('streets of his own are streets for the others too: on the raid, and with the found car', async () => {
  for (const [id, place] of [['kss-raid', 'Parkhurst'], ['kss-recover', 'Parkhurst']]) {
    const w = await town(id, place), { h } = w, { car } = h
    // On his way for a while, with the others round him; then off to the side, and on from there.
    await drive(w, { speed: () => 16, until: (text) => h.actors.list.some((a) => /own|tail/.test(a.id) && a.mode === 'line') })
    await drive(w, { speed: () => 16, until: (text, t) => t > 12 })
    const others = h.actors.list.filter((a) => /own|lead|tail/.test(a.id)), [, x, z] = h.job.stops.at(-1)
    const follow = async (to, secs) => {
      const line = await h.actors.line({ x: car.x, z: car.z }, to)
      for (let s = 0, k = 0; s < line.len - 4 && k * DT < secs; k++) {
        const q = onLine(line, s += 16 * DT, -1.7)
        w.move(q.x, q.z, q.h, 16)
        w.tick(DT)
        if (k % 30 === 0) await new Promise((done) => setImmediate(done))
      }
    }
    await follow({ x: car.x + cos(car.h) * 460 - sin(car.h) * 160, z: car.z + sin(car.h) * 460 + cos(car.h) * 160, name: 'a street of his own' }, 60)
    await follow({ x, z, name: 'the door' }, 25)
    for (const a of others) assert.ok(a.dist < 75, id + ': ' + a.id + ' is ' + a.dist.toFixed(0) + ' m away')
    h.end(false)
  }
})
