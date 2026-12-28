// The glue of the goals (public/goalslife.js): what it counts out of what the world says, and the one line for an old save.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGoalsLife, playerOf, AREAS, BORED, HINTS } from '../public/goalslife.js'
import { createDeeds } from '../public/deeds.js'
import { createHustle } from '../public/hustle.js'
import { createReputation } from '../public/reputation.js'
import { createCrime } from '../public/crime.js'
import { createEmpire } from '../public/empire.js'
import { createFreeWill } from '../public/freewill.js'
import { createImpulse } from '../public/impulse.js'
import { createTakedowns } from '../public/takedowns.js'
import { createLicence } from '../public/cameras.js'
import { createTaxi } from '../public/taxi.js'
import { createRacebook } from '../public/racebook.js'
import { createCups } from '../public/cups.js'
import { createLadder } from '../public/ladder.js'
import { createDrags } from '../public/drag.js'
import { createBlueSide } from '../public/blueside.js'
import { createLegacy } from '../public/legacy.js'
import { closest, logbook, wall } from '../public/honours.js'
import { draw } from '../public/goals.js'

export const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) } }
const node = () => ({ children: [], style: {}, dataset: {}, hidden: false, className: '', textContent: '', append(...n) { this.children.push(...n) }, remove() {}, setAttribute() {}, querySelectorAll: () => [], querySelector: () => null })
export function host(storage = store(), more = {}) {
  const paid = [], cards = [], said = [], parts = {}
  let h = { day: 3 }
  h = {
    storage, paid, cardsShown: cards, said, parts, random: () => 0.37, now: 100, day: 3, played: 4000, hour: 12, night: 0, build: { vehicle: 0 }, FLEET: [{ name: 'Vaya 16' }], car: { x: 0, z: 0, y: 0, speed: 10, slip: 0, damage: 0 },
    mission: null, job: null, chase: { heat: 0 }, root: node(), hud: { goal: { hidden: true } }, calendar: { label: 'Mon, day 4' }, online: null, visions: { done: [] },
    el: (tag, cls, text) => Object.assign(node(), { className: cls ?? '', textContent: text ?? '' }), button: (text, fn, cls) => Object.assign(node(), { textContent: text, onclick: fn, className: cls ?? '' }), tags: () => node(), chip: () => node(), $: () => node(),
    quiet: () => false, gps: null, money: (n) => 'R' + n, pay: (n, label, from) => paid.push([n, label, from]), noted: (name, d) => h.fame.note(name, d), say: (t) => said.push(t), cards: { honour: (...a) => cards.push(a) }, playToneFX() {},
    setText() {}, setHidden() {}, setScaleX() {}, panel(title, body) { h.shown = [title, body] }, closePanel() {}, proj: { world: (lat, lon) => [(lon - 28) * 1e5, -(lat + 26) * 1.1e5] },
    deeds: createDeeds(storage, { day: () => h.day }), hustle: createHustle(storage), fame: createReputation(storage), crime: createCrime(storage), empire: createEmpire(storage), will: createFreeWill(storage), free: createImpulse(storage), takedowns: createTakedowns(storage), licence: createLicence(storage),
    crimes: { state: { stopped: 0, helped: 0, rank: 0, title: '', next: 3 } }, zones: { list: Array.from({ length: 14 }, (_, i) => ({ id: 'z' + i, stars: 0 })), state: {} }, boards: { state: { found: 0, total: 150 } },
    features: { get: (id) => parts[id] ?? null }, freewayRoutes: async () => [], ...more,
  }
  Object.assign(parts, { taxi: { taxi: createTaxi(storage) }, races: { book: createRacebook(storage), cups: createCups(storage) }, ladder: { ladder: createLadder(storage, { day: () => 0, played: () => 0 }) }, drags: { drags: createDrags(storage) }, kss: { side: createBlueSide(storage) }, legacy: { rules: createLegacy(storage) } })
  return h
}

test('a player with nothing is read as numbers, not as holes', () => {
  const p = playerOf(host())
  for (const [k, v] of Object.entries(p)) if (!['honours', 'next', 'wall', 'blue', 'online', 'taxi', 'loads', 'kssClosed'].includes(k)) assert.ok(Number.isFinite(v), k + ' is ' + v)
  assert.equal(p.climbed, 0)
  assert.equal(p.next.taxi.name, 'Regular')
  assert.equal(logbook(p).share, 0)
  assert.ok(logbook(p).parts.length >= 17)
  assert.equal(closest(p).length, 3)
  assert.equal(draw(p, 'x').length, 3)
  assert.equal(wall(p).won, 0)
})

test('jobs, races and taxi trips are counted by what they were', () => {
  const h = host(), life = createGoalsLife(h), n = (k) => h.deeds.count(k)
  const did = (job, won = true, during = () => {}) => { h.car.damage = 0; life.began(job); during(); life.ended({ job, won }) }
  did({ id: 'plates', kind: 'run', path: 'syndicate', heat: 3 })
  assert.deepEqual([n('job-done'), n('job-crew'), n('job-hot'), n('race-first')], [1, 1, 1, 0])
  did({ id: 'plates', kind: 'run', path: 'syndicate' }, false)
  assert.equal(n('job-done'), 1, 'a lost job is none')
  did({ id: 'x', kind: 'race', race: true, racers: [1, 2, 3], place: 1, sprint: { heat: true } })
  did({ id: 'freeway', kind: 'race', race: true, racers: [1, 2, 3], place: 1, cup: {} }, true, () => { h.car.damage = 0.3 })
  did({ id: 'x', kind: 'race', race: true, racers: [1], place: 2 })
  assert.deepEqual([n('race-first'), n('race-first-tidy'), n('race-first-hot'), n('race-top'), n('race-freeway'), n('cup-round'), n('job-done')], [2, 1, 1, 2, 1, 1, 1], 'the last of two is not on the box')
  did({ id: 'x', kind: 'race', race: true, racers: [], place: 1 }, true, () => life.heard('new-best'))
  assert.deepEqual([n('race-record'), n('race-first')], [1, 2], 'nobody is beaten in a time attack')
  did({ id: 'taxi-rank', kind: 'run', from: 'taxi' }, true, () => h.parts.taxi.taxi.done({ carried: 12, pay: 600, clean: true }, null))
  assert.deepEqual([n('taxi-people'), n('taxi-trip'), n('taxi-clean'), n('job-done')], [12, 1, 1, 2])
  did({ id: 'kss-1', kind: 'run', from: 'duty', police: true, heat: 2 })
  assert.deepEqual([n('kss-tidy'), n('job-hot')], [1, 1])
  life.heard('zone', { stars: 2 }); life.heard('zone', { stars: 1 }); life.heard('crime-stopped', { down: 0 }); life.heard('crime-stopped', { down: 2 }); life.heard('escaped', { peak: 2 }); life.heard('escaped', { peak: 5 }); life.heard('hustle-bank', { total: 1999 }); life.heard('hustle-bank', { total: 2500 })
  assert.deepEqual(['zone-two', 'crime-hooted', 'escaped-hot', 'hustle-big'].map(n), [1, 1, 1, 1])
})

test('kilometres are counted where, when and in what they were driven', () => {
  const h = host(), life = createGoalsLife(h)
  const [x, z] = h.proj.world(AREAS[0][1], AREAS[0][2])
  Object.assign(h.car, { x, z })
  h.deeds.add('km', 2)
  h.night = 1
  h.deeds.add('km', 1.9)
  life.heard('red-light')
  h.deeds.add('km', 3)
  assert.equal(h.deeds.count('km-soweto'), 6.9)
  assert.equal(h.deeds.count('km-night'), 4.9)
  assert.equal(h.deeds.count('km-car-0'), 6.9)
  assert.equal(h.deeds.count('km-pretoria'), 0)
  assert.equal(h.deeds.count('clean-4km'), 0, 'a red robot starts it again')
  assert.equal(h.deeds.count('smooth-6km'), 1)
  h.deeds.add('km', 1.1)
  assert.equal(h.deeds.count('clean-4km'), 1)
  life.dispose()
  h.deeds.add('km', 1)
  assert.equal(h.deeds.count('km-soweto'), 8, 'and nothing after it is put away')
})

test('a task done is paid once, with a card and a point for the street', () => {
  const h = host(), life = createGoalsLife(h)
  for (let i = 0; i < 20; i++) life.frame(0.25)
  assert.equal(life.left, 3)
  const t = life.goals.today[0]
  h.deeds.add(t.event, t.of)
  assert.deepEqual(h.paid, [[t.pay, t.title, 'street']])
  assert.equal(h.cardsShown.length, 1)
  assert.equal(h.fame.score, 2)
  assert.equal(h.deeds.count('goal-done'), 1)
  for (const tab of ['today', 'honours', 'logbook']) { life.open(tab); assert.equal(h.shown[0], 'Goals') }
})

test('an old save is paid in one sum, on one card, and not a second time', () => {
  const box = store({ 'need-for-kassie:taxi:1': JSON.stringify({ v: 1, carried: 700, trips: 60, clean: 30 }), 'need-for-kassie:hustle:1': JSON.stringify({ best: 9000, totals: { driftMetres: 20000, gifts: 60, threads: 150, airSeconds: 200 }, honours: { ubuntu: 1 } }) })
  const h = host(box), life = createGoalsLife(h)
  for (let i = 0; i < 80; i++) life.frame(0.25)
  assert.equal(h.paid.length, 1)
  assert.equal(h.paid[0][0], 6 * (2500 + 10000))
  assert.equal(h.cardsShown.length, 1)
  assert.equal(h.said.length, 1)
  const again = host(box), other = createGoalsLife(again)
  for (let i = 0; i < 80; i++) other.frame(0.25)
  assert.deepEqual(again.paid, [])
})

test('there are no goals in a story drive', () => assert.equal(createGoalsLife({ mission: 'rank-run' }), null))

test('when nothing goes on he hears what is closest, now and then, another every time, or never', () => {
  const h = host(store(), { quiet: () => true })
  const life = createGoalsLife(h)
  const drive = (s) => { h.said.length = 0; for (let t = 0; t < s; t += 0.5) { h.now += 0.5; h.played += 0.5; life.frame(0.5) } return h.said.slice() }
  assert.equal(drive(BORED - 10).length, 0)
  const said = drive(HINTS * 3)
  assert.ok(said.length >= 2 && said.length <= 3, said.join(' | '))
  assert.equal(new Set(said).size, said.length)
  h.gps = { name: 'somewhere' }
  assert.equal(drive(HINTS * 2).length, 0, 'he is going somewhere')
  h.gps = null
  life.goals.hints = false
  assert.equal(drive(HINTS * 2).length, 0)
})
