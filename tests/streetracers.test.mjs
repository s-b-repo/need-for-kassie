// The ladder's people on the road (public/streetracers.js), on the real streets of Joburg without a screen
// (street-drive.mjs): somebody turns up, asks, races and pays; and what happens when he walks away from it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { world } from './street-drive.mjs'
import { stakeAt } from '../public/ladder.js'

const DT = 1 / 60, { hypot } = Math
const rest = () => new Promise((r) => setTimeout(r, 1))
// Somebody named turns up; he drives until the card asks.
async function met(id, how = {}) {
  const w = world({ seed: 7, place: 'newtown', cars: 200, ...how })
  for (let k = 0; k < 60 && !w.racers.near.length; k++) { w.step(DT); if (k % 6 === 0) w.racers.bring(id) }
  const n = w.racers.near[0]
  assert.equal(n?.id, id)
  assert.ok(n.a.dist > 60, 'not on top of him: ' + n.a.dist)
  await rest()
  for (let k = 0; k < 60 * 70 && !w.prompts.current; k++) {
    w.step(DT)
    if (k % 30 === 0) await rest()
    if (n.state === 'company' && n.asked && !w.prompts.current) w.racers.hoot()
  }
  assert.ok(w.prompts.current, 'asked, in the end: ' + n.state)
  return { w, n }
}
const answer = (w, i = 0) => { assert.ok(w.prompts.answer(i)); w.way(w.racers.near[0].line) }
const until = (w, seconds, done) => { for (let k = 0; k < 60 * seconds && !done(); k++) w.step(DT); return done() }
const running = (w) => /(ing|hind) by/.test(w.h.card?.text ?? '')

test('a duel from the hoot to the money: stakes put down, a winner, and it is remembered', async () => {
  const { w, n } = await met('karabo'), q = w.prompts.current, stake = stakeAt(16)
  assert.match(q.who, /Karabo "Kick-down".*16.*first time/)
  assert.match(q.text, /To .+, \d(\.\d)? km/)
  assert.equal(q.options[0].note, 'R' + stake + ' each')
  answer(w)
  assert.equal(w.wallet.cash, 20000 - stake)
  assert.deepEqual(w.ladder.held, { id: 'karabo', stake })
  assert.ok(w.racers.duel && w.h.gps.route.points.length > 3 && w.h.beacon)
  assert.equal(w.h.spotlight.holder, 'street-duel')
  assert.ok(until(w, 45, () => running(w)), 'level, and away')
  w.me.cap = Infinity
  assert.ok(until(w, 240, () => !w.racers.duel), 'it ends')
  const [head] = w.shown.at(-1), won = head === 'Duel won'
  assert.ok(won || head === 'Duel lost', head)
  assert.equal(w.wallet.cash, 20000 + (won ? stake : -stake))
  assert.deepEqual(w.ladder.street('karabo'), won ? { won: 1, lost: 0 } : { won: 0, lost: 1 })
  assert.equal(w.ladder.rank, won ? 16 : 17)
  assert.equal(w.ladder.held, null)
  assert.ok(!w.h.card && !w.h.spotlight.holder && w.h.gps === null)
  assert.ok(n.state === 'leaving' || n.state === 'wreck')
  w.me.cap = 14
  assert.ok(until(w, 90, () => !w.racers.near.includes(n)), 'and then they are gone')
  assert.ok(!w.actors.get('racer:karabo'))
})

test('no, or a job before the go, costs nothing; leaving after it does', async () => {
  let { w, n } = await met('karabo')
  w.prompts.answer(w.prompts.current.options.length - 1)
  assert.ok(!w.racers.duel && n.state === 'leaving' && w.wallet.cash === 20000)
  ;({ w, n } = await met('karabo'))
  answer(w)
  w.racers.began({ racers: [] })
  assert.ok(!w.racers.duel && w.wallet.cash === 20000 && !w.racers.near.length, 'the stake is back, the road is clear')
  assert.deepEqual(w.ladder.street('karabo'), { won: 0, lost: 0 })
  ;({ w, n } = await met('karabo'))
  answer(w)
  assert.ok(until(w, 45, () => running(w)))
  w.racers.landed(w.car.x + 5000, w.car.z)
  assert.ok(!w.racers.duel && w.wallet.cash === 19000)
  assert.deepEqual(w.ladder.street('karabo'), { won: 0, lost: 1 })
  ;({ w, n } = await met('karabo'))
  answer(w)
  w.h.bust = {}
  w.step(DT)
  assert.ok(!w.racers.duel && w.wallet.cash === 20000, 'stopped by KSS: nobody lost')
})

test('with an empty wallet it is for the place, with three wins behind him for the logbook', async () => {
  let { w } = await met('jaco', { cash: 100 })
  assert.equal(w.prompts.current.options[0].note, 'no money')
  answer(w)
  assert.ok(w.racers.duel && w.wallet.cash === 100 && !w.ladder.held)
  const storage = { street: { jaco: [3, 0, 0] } }
  ;({ w } = await met('jaco', { cash: 30000, save: storage }))
  const slip = w.prompts.current.options[2]
  assert.match(slip.label, /Veld/); assert.equal(slip.note, 'your R19000')
  answer(w, 2)
  assert.equal(w.wallet.cash, 11000)
  assert.ok(until(w, 45, () => running(w)))
  // The rival gives up: the car changes hands.
  w.racers.near[0].a.car.damage = 1
  assert.ok(until(w, 30, () => !w.racers.duel))
  assert.ok(w.wallet.owns(3) && w.wallet.cash === 30000 && !w.ladder.slip('jaco'))
})

test('two quick hoots are one question, and one more at the card is a yes that costs nothing', async () => {
  const { w, n } = await met('karabo')
  w.prompts.clear()
  Object.assign(n, { state: 'company', card: false })
  w.racers.hoot()
  w.racers.hoot()
  assert.equal(w.prompts.current, null, 'they hoot back first')
  assert.ok(until(w, 1.5, () => w.prompts.current))
  assert.deepEqual(w.prompts.current.options.map((o) => o.note), ['R1000 each', 'no money', undefined])
  answer(w, 1)
  assert.ok(w.racers.duel && w.wallet.cash === 20000 && !w.ladder.held)
  w.racers.landed(w.car.x + 5000, w.car.z)
  assert.ok(!w.racers.duel && w.wallet.cash === 20000)
})

test('a car told to wait stands and does not back away; one in a duel is only drawn by the actors', async () => {
  const { w, n } = await met('karabo'), { a } = n
  w.prompts.clear()
  const p = w.h.car, b = w.actors.add({ id: 'waits', vehicle: 2, x: p.x, z: p.z, h: p.h })
  b.remove()
  a.follow(n.line, { s: a.driver.s, off: a.driver.off })
  a.driver.cap = 0
  for (let k = 0; k < 60 * 14; k++) w.actors.frame(DT)
  assert.ok(a.car.speed < 1.2 && a.tries === 0 && a.back <= 0, 'it waits: ' + a.car.speed.toFixed(2) + ' ' + a.tries)
  // racefield.js drives it: nothing here moves it or runs into it.
  a.mode = 'raced'
  Object.assign(a.car, { vx: 9, vz: 0, speed: 9 })
  const { x, z } = a.car
  Object.assign(p, { x: x + 1, z, vx: 5, vz: 0, speed: 5 })
  let hits = 0
  a.onHit = () => hits++
  for (let k = 0; k < 30; k++) w.actors.frame(DT)
  assert.deepEqual([a.car.x, a.car.z, hits], [x, z, 0])
  assert.ok(a.live && a.dist < 3)
  // Traffic stops short of it while it is told to, and no longer.
  const stops = () => w.h.traffic.stops.filter((s) => s.id === 'actor:racer:karabo').length
  assert.equal(stops(), 0)
  a.block(true); a.block(true)
  assert.equal(stops(), 1)
  a.block(false)
  assert.equal(stops(), 0)
})

test('where they are: about home, the Night Toll only after dark, and one at a time on a weak machine', () => {
  const w = world({ seed: 3, low: true }), where = w.racers.where
  for (const id of ['karabo', 'musa', 'ayesha', 'chantelle', 'mpho', 'bongani']) { const q = where(id); assert.ok(q && Number.isFinite(q.x + q.z), id) }
  assert.equal(where('themba'), null)
  w.h.calendar.set(21)
  assert.ok(where('themba') && where('kagiso'))
  const [x, z] = [where('karabo').x, where('karabo').z]
  assert.ok(hypot(x - w.car.x, z - w.car.z) > 5000, 'Katlehong is a drive')
  assert.ok(w.racers.find('karabo') && w.h.gps.name === 'Karabo')
  for (let k = 0; k < 40 && !w.racers.near.length; k++) { w.step(DT); w.racers.bring('jaco') }
  assert.equal(w.actors.list.length, 1)
  for (let k = 0; k < 60 * 30; k++) w.step(DT)
  assert.ok(w.actors.list.length <= 1)
  w.racers.dispose()
  assert.equal(w.actors.list.length, 0)
})
