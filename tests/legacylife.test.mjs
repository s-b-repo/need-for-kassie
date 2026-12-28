// What the story left behind, at work in the open city (legacylife.js), on the real streets and a page of straw: the
// workshop, who helps in a chase, who warns him, what a job pays on top. And the small things it asked of others.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { El, page } from './fakedom.mjs'
import { openStreet } from './streetworld.mjs'
import { manifest } from './tiles.mjs'
import { projection } from '../public/geo.js'
import { Pursuit } from '../public/roam.js'
import { createWanted } from '../public/wanted.js'
import { createPrompts } from '../public/prompts.js'
import { createLicence } from '../public/cameras.js'
import { createHideouts } from '../public/hideouts.js'
import { createBlueLights } from '../public/bluelights.js'
import { createLegacyLife } from '../public/legacylife.js'
import { LEFT, CAP, GIFTS, ANSWERS } from '../public/legacy.js'
import { chapters as STORY } from '../public/saga.js'

const { sin, cos, hypot } = Math
const DT = 1 / 20
const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
const upTo = (chapter) => STORY.findIndex((c) => c.id === chapter) + 1

async function town({ chapters = 24, koos = 'spared', trust = 'street', place = 'Parkhurst' } = {}) {
  const leave = page(), storage = store({ 'need-for-kassie:career:2': String(chapters), 'need-for-kassie:saga:1': JSON.stringify({ koos, trust }) })
  const p = manifest.places.find((q) => q[0] === place), w = await openStreet({ x: p[2], z: -p[3], storage }), { h } = w
  const r = h.city.nearestRoad(p[2], -p[3], 300, (e) => e.kind < 8 && e.kind > 2 && e.len > 90)
  w.home = { x: r.x - cos(r.h) * 1.7, z: r.z - sin(r.h) * 1.7, h: r.h }
  w.move(w.home.x, w.home.z, r.h)
  const chase = new Pursuit(h.city)
  Object.assign(w, { texts: [], honours: [], called: [], gps: [], cues: [], leave: () => leave.leave() })
  Object.assign(h, {
    chase, el, night: 0, blackout: false, bust: null, cutting: null, zone: null, netSquad: null, fame: { level: 3 }, FLEET: h.FLEET, proj: projection(manifest.projection),
    scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), renderer: {}, free: { pull: 1 }, hide: createHideouts((x, z) => [x, z], [{ id: 'quarry', kind: 'A quarry', place: 'Randburg', at: [w.home.x + 900, w.home.z] }]),
    traps: { state: 'none', unit: null }, hotspots: { at: () => null }, vip: createBlueLights(h.city, { random: h.random }), docket: createWanted(storage), licence: createLicence(storage), wear: { reset: (n) => { w.mended = n } },
    quiet: () => !h.job && chase.heat <= 0, clockText: (s) => Math.ceil(s / 60) + ' min', setGps: (name) => w.gps.push(name), showCallout: (a, b) => w.called.push(a + ': ' + b), cue: (n) => w.cues.push(n),
    cards: { honour: (a) => w.honours.push(a) }, chip: (a, b) => { const n = el('span', '', a + ' ' + b); return n }, button: (text, fn, cls = '') => { const b = el('button', cls, text); b.onclick = fn; return b }, closePanel() {},
    freewayRace: (course, o) => { w.race = { course, ...o }; return true }, cases: { text: (...a) => w.texts.push(a), close() {} }, wallet: { paid: () => false },
  })
  h.prompts = createPrompts({ now: () => w.clock })
  w.life = createLegacyLife(h)
  w.frame = (dt) => { h.prompts.frame(dt); w.life.frame(dt) }
  w.go = (seconds) => { for (let t = 0; t < seconds; t += DT) w.tick(DT) }
  // He drives where he stands: the wheels turn, the street stays.
  w.drive = (seconds, speed, stop) => { for (let t = 0; t < seconds && !stop?.(); t += DT) { w.move(w.home.x, w.home.z, w.home.h, speed); w.tick(DT) } }
  w.tells = (re) => w.said.some((s) => re.test(s))
  return w
}
// A patrol so many metres behind him (negative: in front), driving.
const unit = (w, back, more = {}) => { const { car } = w.h, u = { kind: 'patrol', role: 1, vehicle: 5, emp: 0, car: { x: car.x - sin(car.h) * back, z: car.z + cos(car.h) * back, y: 0, h: car.h, speed: 18 }, ...more }; w.h.chase.units.push(u); return u }

test('the workshop: a door on a street of its own, the car mended once an outing, the envelope once a day', async () => {
  const w = await town({ place: 'Orlando East' }), { h, life } = w
  try {
    const at = () => life.marks()[0], [x, z] = h.proj.world(...LEFT.workshop.at)
    w.move(x, z, 0)
    w.go(1)
    const door = at()
    assert.ok(hypot(door.x - x, door.z - z) < 100 && h.city.nearestRoad(door.x, door.z, 12), 'at the kerb')
    assert.ok(!h.city.inBuilding(door.x, door.z))
    const sign = h.scene.children.find((m) => m.isMesh && m.visible && m.material.map)
    assert.ok(sign && hypot(sign.position.x - door.x, sign.position.z - door.z) < 6, 'the sign stands beside it')
    w.move(door.x + 40, door.z, 0)
    h.car.damage = 0.6
    w.go(0.3)
    assert.ok(w.tells(/Maseko Motor Works .* waiting/), w.said.join(' / '))
    w.move(door.x, door.z, 0)
    w.go(2)
    assert.deepEqual([h.car.damage, w.mended], [0, 0])
    assert.deepEqual(w.paid.map((p) => [p.n, p.from]), [[LEFT.takings.rand, 'empire']])
    // Round the block and back: nothing twice.
    w.move(door.x + 60, door.z, 0); w.go(0.5)
    h.car.damage = 0.4
    w.move(door.x, door.z, 0); w.go(2)
    assert.equal(h.car.damage, 0.4)
    assert.equal(w.paid.length, 1)
    assert.ok(w.tells(/nothing to mend and nothing to fetch/))
    const said = w.said.length
    w.go(5)
    assert.equal(w.said.length, said, 'and he is told once')
    life.dispose()
    assert.ok(!h.scene.children.includes(sign))
  } finally { w.leave() }
})

test('the family works from Mandla’s yard while the workshop is a burnt one, and has no door before there is a lease', async () => {
  for (const [chapters, there] of [[upTo('sponsor') - 1, null], [upTo('sponsor'), LEFT.workshop], [upTo('ashes'), LEFT.shelter], [upTo('benefit'), LEFT.workshop]]) {
    const w = await town({ chapters, koos: null, trust: null })
    try {
      const [m] = w.life.marks()
      if (!there) { assert.equal(m, undefined); continue }
      const [x, z] = w.h.proj.world(...there.at)
      assert.ok(hypot(m.x - x, m.z - z) < 1, chapters + ': ' + there.name)
    } finally { w.leave() }
  }
})

test('in a chase: a way to somewhere quiet, a taxi across the road, Zee, tyres that hold; each when it is due', async () => {
  const w = await town(), { h, life } = w, { chase } = h
  try {
    // The map asks at the first star, and does not ask again soon somebody who said no.
    chase.heat = 1
    w.drive(0.2, 14)
    assert.equal(h.prompts.current?.id, 'backroads')
    assert.match(h.prompts.current.text, /A quarry in Randburg, 900 m from here/)
    h.prompts.answer(0)
    assert.deepEqual(w.gps, ['A quarry, Randburg'])
    assert.equal(chase.holds, 1, 'one strip will do nothing')
    // Two stars and somebody close behind: the taxi.
    chase.heat = 2.2; chase.seen = true
    const u = unit(w, 45), other = unit(w, 60, { role: 3 })
    w.drive(12, 14, () => h.actors.list.some((a) => a.id === 'legacy-taxi'))
    const taxi = h.actors.list.find((a) => a.id === 'legacy-taxi')
    assert.ok(taxi && taxi.hazard, 'across the road')
    const behind = (h.car.x - taxi.car.x) * sin(h.car.h) - (h.car.z - taxi.car.z) * cos(h.car.h)
    assert.ok(behind > 10 && behind < 26, 'just behind him: ' + behind)
    assert.ok(Math.abs(sin(taxi.car.h - h.car.h)) > 0.9, 'and square to it')
    Object.assign(u.car, { x: taxi.car.x - sin(h.car.h) * 15, z: taxi.car.z + cos(h.car.h) * 15 }); u.emp = 0
    w.drive(0.2, 14)
    assert.ok(u.emp > 0 && !other.emp, 'who is behind it waits')
    u.emp = 0
    w.drive(LEFT.block + 1, 14)
    assert.ok(!taxi.hazard && w.tells(/found its gear/))
    u.emp = 0
    w.drive(1, 14)
    assert.equal(u.emp, 0)
    // Once a chase.
    w.move(w.home.x + 900, w.home.z, 0); w.go(0.5)
    assert.ok(!h.actors.list.some((a) => a.id === 'legacy-taxi'), 'it drives on when nobody looks')
    // Three stars: Zee.
    w.move(w.home.x, w.home.z, w.home.h, 16)
    chase.units.length = 0; chase.heat = 3.1; chase.seen = true
    unit(w, 30); unit(w, 70)
    for (let k = 0; k < 40 && !h.actors.list.some((a) => a.id === 'zee'); k++) { w.drive(0.5, 16); await new Promise((done) => setTimeout(done, 15)) }
    assert.ok(h.actors.list.some((a) => a.id === 'zee'), 'she comes past')
    const was = chase.units.length
    w.drive(14, 16, () => chase.units.length < was)
    assert.equal(chase.units.length, was - 1, 'and takes one of them along')
    assert.ok(h.actors.list.some((a) => a.id === 'zee-unit') && chase.away > 40)
    // The next chase: the taxi and the tyres are there again, she is not.
    chase.clear()
    w.drive(1, 14)
    assert.ok(life.rules.ready('street') && life.rules.ready('tyres') && !life.rules.ready('zee'))
    assert.equal(chase.holds, 0)
    life.dispose()
  } finally { w.leave() }
})

test('strips, a firm with a grudge, a unit that goes after somebody else', () => {
  const chase = new Pursuit({ nearestRoad: () => null })
  chase.holds = 1
  const car = { flat: 0 }
  chase.spiked(car, { casing: 0 })
  assert.deepEqual([car.flat, chase.holds, chase.news.at(-1)], [0, 0, 'spikes-held'])
  chase.spiked(car, { casing: 0 })
  assert.ok(car.flat > 0 && chase.news.at(-1) === 'spiked')
  chase.heat = LEFT.jackal.stars
  assert.notEqual(chase.firm({ x: 0, z: 0 }), 'recovery')
  chase.grudge = LEFT.jackal.stars
  assert.equal(chase.firm({ x: 0, z: 0 }), 'recovery')
  chase.heat = LEFT.jackal.stars - 0.1
  assert.notEqual(chase.firm({ x: 0, z: 0 }), 'recovery', 'not before three stars')
  const u = {}
  chase.units.push(u)
  assert.ok(chase.lure(u, 45) && !chase.units.length && chase.away === 45)
  assert.ok(!chase.lure(u))
  chase.clear()
  assert.equal(chase.away, 0)
})

test('Koos left behind has not forgotten, and has no work for him', async () => {
  const w = await town({ koos: 'left' })
  try {
    assert.equal(w.h.chase.grudge, LEFT.jackal.stars)
    assert.equal(w.life.tow, null)
    w.life.heard('recovery')
    assert.ok(w.tells(/Jackal Recovery is in this too/))
    w.life.dispose()
    assert.equal(w.h.chase.grudge, 0)
  } finally { w.leave() }
})

test('fines, repairs, purses, night runs, copper and dares: what each is worth, and never past the cap', async () => {
  const w = await town({ trust: 'kss' }), { h, life } = w, near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' is not ' + b)
  try {
    near(life.tune('fine', 0, {}), 1 - (1 - LEFT.fine) * (1 - LEFT.mercy)) // looked at, not paid
    near(life.tune('fine', 0, { due: true }), 1 - (1 - LEFT.fine) * (1 - LEFT.mercy))
    near(life.tune('fine', 0, { due: true }), LEFT.fine) // her word is for the first one of the day
    assert.ok(w.tells(/Captain Mokoena has made a call/))
    near(life.tune('repair', 0), LEFT.repair)
    assert.equal(life.tune('repair', 0.9), 0.9, 'whoever has more keeps it')
    assert.ok(life.tune('fine', 0.55, { due: true }) <= CAP)
    near(life.tune('mend', 0.35), 0.35 * LEFT.mend)
    assert.deepEqual(life.tune('stakes', [0, 1000]), [0, 1000, LEFT.stake])
    assert.equal(life.tune('tip', 1), 2)
    assert.equal(life.tune('front', 1000), 1000 * LEFT.photos)
    assert.equal(life.tune('front', 1000), undefined, 'the first tip of the day')
    assert.equal(life.tune('wreck', 0.35), LEFT.wreck)
    assert.equal(life.tune('wreck', 0.35), undefined)
    assert.equal(life.tune('something', 5), undefined)
    const race = { racers: [1], medal: 0 }
    assert.equal(life.tune('pay', 10000, race), 11000)
    assert.deepEqual(race.rows, [['Race parts', '+' + h.money(1000)]])
    assert.equal(life.tune('pay', 10000, { racers: [1], medal: 1 }), 10000, 'second is second')
    h.hour = 22
    assert.equal(life.tune('pay', 2000, { kind: 'run' }), 2200)
    h.hour = 14
    assert.equal(life.tune('pay', 2000, { kind: 'run' }), 2000)
    assert.equal(life.tune('pay', 2000, { kind: 'run', load: { item: 'cable' } }), 2500)
    assert.equal(life.tune('pay', 2000, { kind: 'run', police: true, load: { item: 'cable' } }), 2000, 'the KSS pays by its own list')
    assert.equal(h.free.pull, 1 + LEFT.followers)
    assert.equal(h.hide.burnFor, LEFT.burnt)
    // What it does without a sum of its own is said when it does it: a big stake, a clip, a repair, a tow.
    const line = (id) => new RegExp([...GIFTS, ANSWERS.koos.spared].find((g) => g.id === id).first.slice(0, 24))
    life.moved(-1000, 'Dare stake'); life.moved(-LEFT.stake, 'Something else'); life.moved(300, 'Hustle banked')
    assert.ok(!w.tells(line('entry')) && !w.tells(line('air')))
    life.moved(-LEFT.stake, 'Dare stake'); life.moved(300, 'Clip: The kettle'); life.moved(-120, 'Back-street fix')
    for (const id of ['entry', 'air', 'lifts']) assert.ok(w.tells(line(id)), id)
    life.ended({ job: { id: 'koos-tow' }, won: false, paid: 0 })
    assert.ok(!w.tells(line('spared')))
    life.ended({ job: { id: 'koos-tow' }, won: true, paid: 4000 })
    assert.ok(w.tells(line('spared')))
  } finally { w.leave() }
})

test('a gogo before a trap, once each; the lamps after dark; the convoy’s street before it comes', async () => {
  const w = await town(), { h, life } = w, { vip } = h
  try {
    const ahead = (d) => ({ x: w.home.x + sin(w.home.h) * d, z: w.home.z - cos(w.home.h) * d })
    h.traps.state = 'set'; h.traps.unit = ahead(400)
    w.drive(1.2, 14)
    const calls = () => w.said.filter((s) => /^Gogo .*: “.*”$/.test(s)).length
    assert.equal(calls(), 1, w.said.join(' / '))
    w.drive(30, 14)
    assert.equal(calls(), 1, 'one trap, one phone call')
    // The same trap on the small map, at night only.
    assert.equal(life.marks().filter((m) => m.map === false).length, 0)
    h.night = 1
    h.traps.unit = ahead(200)
    assert.deepEqual(life.marks().filter((m) => m.map === false).map((m) => m.colour), ['#ff9a5c'])
    h.traps.state = 'none'; h.traps.unit = null
    // Three minutes before it comes by, the street is on the map; and there it does come.
    let marked = null, near = Infinity, warned = 0
    for (let k = 0; !vip.on && k < 12000; k++) {
      vip.frame(DT, h.car, 0)
      if (k % 5 === 0) w.go(DT * 5)
      if (vip.route && !marked) { marked = vip.route; warned = vip.due }
    }
    assert.ok(marked && marked.name && h.city.nearestRoad(marked.x, marked.z, 5)?.e.kind <= 3, JSON.stringify(marked))
    assert.ok(warned <= LEFT.convoy && warned > LEFT.convoy / 2, 'some three minutes: ' + warned)
    assert.ok(vip.on)
    w.go(1)
    assert.ok(!life.marks().some((m) => m.x === marked.x), 'it is off the map when it is on its way')
    for (let k = 0; vip.on && k < 1200; k++) { vip.frame(DT, h.car, 0); if (vip.cars[0]) near = Math.min(near, hypot(vip.cars[0].x - marked.x, vip.cars[0].z - marked.z)) }
    assert.ok(near < 25, 'it passes the very place: ' + near)
  } finally { w.leave() }
})

test('a camera fine goes missing once a week, and a clear name once in a life', async () => {
  const w = await town(), { h, life } = w
  try {
    h.licence.speeding(90, 60, 10)
    const [fine] = h.licence.owed(10)
    assert.ok(fine.fine > 0)
    life.heard('camera-flash', { fine: fine.fine })
    assert.equal(h.licence.owed(10).length, 0)
    h.licence.speeding(90, 60, 20)
    life.heard('camera-flash', { fine: fine.fine })
    assert.equal(h.licence.owed(20).length, 1)
    assert.ok(!createLicence(store()).tear())
    for (let k = 0; k < 9 && h.docket.level < 2; k++) h.docket.note('escaped', { peak: 8 })
    const { level } = h.docket
    w.go(6)
    assert.equal(h.docket.level, level - 1)
    assert.ok(w.tells(/Docket: .* → /))
    for (let k = 0; k < 9 && h.docket.level < 2; k++) h.docket.note('escaped', { peak: 8 })
    w.go(8)
    assert.equal(h.docket.level, level, 'once')
  } finally { w.leave() }
})

test('the Maseko Cup: people he knows, on another course every week, until it is his', async () => {
  for (const koos of ['spared', 'left']) {
    const w = await town({ koos }), { h, life } = w
    try {
      const [part] = life.jobs({ tags: () => el('div'), button: h.button }), [b] = part.rows
      assert.ok(part.tab === 'races' && !b.disabled && b.textContent.includes(life.cup.course.name))
      b.click()
      assert.equal(w.race.course.purse, LEFT.cup)
      assert.equal(w.race.field.length, 3)
      assert.equal(w.race.field[0].name, 'Zee Dube')
      assert.equal(w.race.field.some((f) => f.name === 'Koos Venter'), koos === 'spared')
      life.ended({ job: { cup: true, medal: 1 }, won: true, paid: 0 })
      assert.ok(life.cup.open, 'second is another go')
      life.ended({ job: { cup: true, medal: 0 }, won: true, paid: LEFT.cup })
      assert.ok(!life.cup.open && w.honours.includes('The Maseko Cup'))
      assert.ok(life.jobs({ tags: () => el('div'), button: h.button })[0].rows[0].disabled)
    } finally { w.leave() }
  }
})

test('the Story page has every reward, the choices and what is still there', async () => {
  const w = await town(), { h, life } = w
  try {
    const text = life.papers()[0].body().map((n) => n.textContent).join('\n')
    for (const c of STORY) assert.ok(text.includes(c.reward), c.reward)
    assert.ok(/You pulled Koos out/.test(text) && /You trusted the street/.test(text) && /never pass 60%/.test(text))
    assert.ok(/Maseko Motor Works/.test(text) && /R1500 waiting/.test(text), text.slice(0, 400))
  } finally { w.leave() }
  const n = await town({ chapters: 0, koos: null, trust: null })
  try {
    assert.match(n.life.papers()[0].body().map((q) => q.textContent).join('\n'), /The story is in the garage.*Chapter 1/s)
    assert.deepEqual([n.life.marks().length, n.life.jobs({}), n.h.free.pull], [0, null, 1])
  } finally { n.leave() }
})
