// Drag racing in the world (public/dragstrip.js, public/dragrun.js) on the real streets without a screen
// (street-drive.mjs): a race from a red robot, one that comes to nothing, and an evening at the strip.
import test from 'node:test'
import assert from 'node:assert/strict'
import { world, store } from './street-drive.mjs'
import { layout, untilGreen } from '../public/signals.js'
import { raceLanes } from '../public/freeway.js'
import { flags as F } from '../public/roam.js'
import { position } from '../public/dash.js'
import { createDrags, DRAG_KEY, ENTRY, NIGHTLY, PURSE, STRIP } from '../public/drag.js'

const DT = 1 / 60, { sin, cos, hypot, abs } = Math
const FRIDAY = new Date(2026, 5, 12, 12)
const until = (w, seconds, done) => { for (let k = 0; k < 60 * seconds && !done(); k++) w.step(DT); return done() }

// First in line at a robot that has just gone red, with a second lane and a straight road ahead.
let found = null
function atRobot(how = {}) {
  const place = (n, arm) => {
    const d = arm.line + 5, w = world({ seed: 3, place: 'pretoria', cars: 0, ...how, at: { x: n.x - sin(arm.h) * d, z: n.z + cos(arm.h) * d, h: arm.h } })
    Object.assign(w.car, { vx: 0, vz: 0, speed: 0 })
    const red = () => { const t = untilGreen(n, arm.h, w.traffic.time); return t > 16.4 && t < 17.4 }
    while (!red()) w.traffic.time += 0.5
    w.me.hands = () => ({ hand: true })
    for (let k = 0; k < 6; k++) w.step(DT)
    return w
  }
  if (found) return place(...found)
  const { city, car } = world({ seed: 3, place: 'pretoria', cars: 0 })
  for (const n of city.nodes.values()) {
    if (!n.signal || layout(n).fault !== 'live' || hypot(n.x - car.x, n.z - car.z) > 700) continue
    for (const arm of layout(n).inlets) {
      if (raceLanes(arm.e, !!(arm.e.flags & F.oneway)).own < 2) continue
      const w = place(n, arm)
      if (w.h.robot && w.drags.pull()) { found = [n, arm]; return place(n, arm) }
    }
  }
  assert.fail('no robot to race from')
}
// Hands on the wheel: revs in the window, away react seconds after the green, and straight on.
function hands(w, { react = 0.2, revs = 0.62 } = {}) {
  let q = null
  w.me.hands = () => {
    const r = w.drags.race
    if (r && r !== q) { q = r; w.way(r.line); w.me.cap = Infinity; w.me.r.pace = 1.3 }
    return !r || r.phase !== 'tree' || r.green < react ? { hand: true, gas: revs } : null
  }
}

test('revs at a red robot bring somebody, revs next to them are a yes, and on green it goes', () => {
  const w = atRobot(), { car, drags, wallet } = w
  hands(w)
  assert.equal(drags.race, null)
  assert.ok(!drags.busy)
  assert.ok(until(w, 4, () => drags.race), 'somebody heard it')
  assert.ok(drags.busy, 'nobody comes to his window now')
  const q = drags.race, stake = q.foe.stake
  assert.ok(q.kind === 'robot' && q.length >= 160 && q.length <= 403 && stake >= 500)
  assert.equal(car.cut, 1, 'the engine turns, the car stands')
  assert.ok(until(w, 12, () => q.phase === 'tree'), 'level, and agreed')
  assert.ok(q.green < -1, 'before the green: ' + q.green)
  assert.equal(wallet.cash, 20000 - stake)
  assert.ok(q.robots.every((s) => s.node.wave !== undefined), 'the robots on the way are held')
  assert.ok(until(w, 45, () => !drags.race), 'and it is over')
  const { me: { slip: me }, him: { slip: him } } = q, won = me && (!him || me.total <= him.total)
  assert.ok(me || him)
  if (me) assert.ok(me.start === 'perfect' && abs(me.react - 0.2) < 0.05 && me.time > 4 && me.time < 16, JSON.stringify(me))
  assert.equal(wallet.cash, 20000 + (won ? stake : -stake))
  assert.ok(q.robots.every((s) => s.node.wave === undefined), 'and let go again')
  assert.deepEqual([car.cut, car.box], [0, undefined])
  assert.deepEqual(drags.drags.runs, won ? { won: 1, lost: 0 } : { won: 0, lost: 1 })
  const box = w.h.root.children.find((c) => c.id === 'rw-tree')
  w.step(DT)
  assert.ok(!box.hidden && /Reaction/.test(box.words) && /From the green/.test(box.words), box.words)
  assert.ok(until(w, 9, () => box.hidden), 'the slip goes away')
})

test('no revs, no race; and one that cannot be run gives the stakes back', () => {
  // He only waits: they are off without him.
  let w = atRobot()
  assert.ok(w.drags.pull())
  assert.ok(until(w, 25, () => !w.drags.race))
  assert.equal(w.wallet.cash, 20000)
  assert.ok(w.said.some((t) => /is off without you/.test(t)))
  assert.ok(!w.car.cut && w.car.speed < 0.5)
  // The power goes while both are waiting for the green.
  w = atRobot()
  hands(w)
  assert.ok(until(w, 16, () => w.drags.race?.phase === 'tree'))
  assert.ok(w.wallet.cash < 20000)
  const { robots } = w.drags.race
  w.traffic.signalMode = 2
  w.step(DT)
  assert.equal(w.drags.race, null)
  assert.equal(w.wallet.cash, 20000)
  assert.ok(robots.every((s) => s.node.wave === undefined))
  // Away before it is green: that is lost.
  w = atRobot()
  hands(w, { react: -1.2 })
  assert.ok(until(w, 40, () => w.drags.race?.phase === 'tree'))
  const { stake } = w.drags.race
  assert.ok(until(w, 40, () => !w.drags.race))
  assert.equal(w.wallet.cash, 20000 - stake)
})

test('somebody of the ladder who is near takes the lane, and the ladder counts it', () => {
  const w = atRobot({ rank: 17 })
  // Karabo comes up the same road.
  const p = w.car, back = { x: p.x - sin(p.h) * 80, z: p.z + cos(p.h) * 80, h: p.h }
  assert.ok(w.racers.bring('karabo', back))
  const n = w.racers.near[0]
  Object.assign(n, { state: 'coming', same: true, gap: -76 })
  assert.ok(w.drags.pull(n), 'pulls up')
  assert.equal(n.state, 'lent')
  assert.ok(!w.racers.hoot(), 'and does not hear a hoot meanwhile')
  hands(w)
  assert.ok(until(w, 18, () => w.drags.race?.phase === 'tree'), 'agreed')
  assert.equal(w.ladder.held?.id, 'karabo')
  assert.ok(until(w, 45, () => !w.drags.race))
  const { won, lost } = w.ladder.street('karabo')
  assert.equal(won + lost, 1)
  assert.equal(w.ladder.rank, won ? 16 : 17)
  assert.equal(w.ladder.held, null)
  assert.equal(n.state, 'leaving')
  assert.equal(n.a.mode, 'line')
})

// On a Friday evening at the strip in Simmonds Street.
function evening({ rung = 0, react = 0.15, saved = {}, ...how } = {}) {
  const w = world({ seed: 3, at: position(-14, 0), hour: 19.6, date: FRIDAY, car: 0, parts: {}, cars: 40, cash: 5000, saved: { ...(rung ? { [DRAG_KEY]: JSON.stringify({ rung }) } : {}), ...saved }, ...how })
  Object.assign(w.car, { vx: 0, vz: 0, speed: 0 })
  w.react = react
  w.me.hands = () => {
    const q = w.drags.race
    if (!q || q.me.state === 'over') return { brake: w.car.speed > 1.5 ? 1 : 0, hand: w.car.speed <= 1.5 }
    if (q.phase !== 'tree' || q.green < w.react) return { hand: true, gas: 0.62 }
    if (w.car.gear < 6 && w.car.shift <= 0 && w.car.rpm > 0.9 && q.me.state === 'run') w.drags.key({ code: 'KeyE' })
    return { gas: 1, boost: true }
  }
  return w
}
const race = (w) => { assert.ok(until(w, 40, () => w.h.opened), 'the run is over'); return w.h.opened }

test('a night at the strip: his name goes down, two runs, and the purse', () => {
  const w = evening()
  assert.ok(until(w, 2, () => w.prompts.current))
  assert.match(w.prompts.current.who, /Drag night.*Simmonds Street/)
  assert.equal(w.prompts.current.options[0].note, 'R' + ENTRY[0] + ', wins R' + PURSE[0])
  assert.equal(w.drags.meeting.site.id, 'simmonds')
  assert.equal(w.actors.list.filter((a) => a.id.startsWith('strip:')).length, 3, 'three cars beside the line')
  assert.ok(w.drags.people().length > 6)
  w.prompts.answer(0)
  assert.equal(w.wallet.cash, 5000 - ENTRY[0])
  assert.equal(w.h.job.id, 'drag-night')
  assert.equal(w.traffic.n, 0, 'the road is closed')
  assert.ok(w.drags.race.bottle === 'shut' && w.drags.race.foe.first === 'Frikkie')
  let p = race(w)
  assert.match(p.title, /^You beat Frikkie by \d\.\d\d s$/)
  assert.match(p.words, /From the green/)
  assert.equal(w.drags.drags.rung, 1)
  assert.equal(w.car.tank > 0.5, true, 'the bottle is his again')
  p.press('To the line')
  assert.equal(w.h.opened, null)
  assert.ok(['Dineo', 'Karabo'].includes(w.drags.race.foe.first))
  p = race(w)
  assert.equal(p.title, 'The night is yours')
  assert.equal(w.wallet.cash, 5000 - ENTRY[0] + PURSE[0], 'the purse he was promised')
  assert.equal(w.h.job, null)
  assert.ok(w.drags.night === null && w.drags.race === null && !w.car.cut && w.car.box === undefined)
  assert.ok(w.drags.drags.rung >= 2)
  // The slips are kept, and the place is saved.
  const saved = createDrags(w.h.storage)
  assert.ok(saved.best('simmonds', 0).time < 11 && saved.rung === w.drags.drags.rung && saved.runs.won === 2)
})

test('too early once is forgiven, twice is out; second place costs nothing; three wins are enough for one night', () => {
  let w = evening({ react: -0.6 })
  until(w, 2, () => w.prompts.current)
  w.prompts.answer(0)
  let p = race(w)
  assert.ok(w.said.some((t) => /one warning/.test(t)))
  assert.equal(p.title, 'Out  ·  too early')
  assert.equal(w.wallet.cash, 5000 - ENTRY[0])
  assert.equal(w.drags.drags.rung, 0)
  // Asleep in the final.
  w = evening()
  until(w, 2, () => w.prompts.current)
  w.prompts.answer(0)
  race(w).press('To the line')
  w.react = 1.6
  p = race(w)
  assert.equal(p.title, 'Second tonight')
  assert.equal(w.wallet.cash, 5000)
  assert.equal(w.drags.drags.rung, 1)
  // They do not take his name a fourth time.
  const stamp = 20260612
  w = evening({ saved: { [DRAG_KEY]: JSON.stringify({ rung: 2, night: { stamp, wins: NIGHTLY } }) } })
  until(w, 2, () => w.prompts.current)
  assert.equal(w.prompts.current, null)
  assert.match(w.drags.enter(), /three times/)
  assert.equal(w.wallet.cash, 5000)
})

test('he drops it in the middle of a run: the road opens, nothing sticks to the car', () => {
  const w = evening()
  until(w, 2, () => w.prompts.current)
  w.prompts.answer(0)
  until(w, 12, () => w.drags.race?.me.state === 'run')
  w.h.end(false, 'Job abandoned')
  assert.ok(w.drags.night === null && w.drags.race === null)
  assert.deepEqual([w.car.cut, w.car.box], [0, undefined])
  const box = w.h.root.children.find((c) => c.id === 'rw-tree')
  until(w, 1, () => false)
  assert.equal(box.hidden, true)
  assert.ok(w.actors.list.every((a) => a.mode === 'stand' && a.car.speed < 1))
  // Away from there the cars are gone.
  Object.assign(w.car, { x: w.car.x + 900 })
  w.drags.landed(w.car.x, w.car.z)
  assert.ok(w.actors.list.length === 0 && !w.drags.busy)
})

test('the board says where and when, and waits for it; the Papers have everybody of the strip', () => {
  const w = world({ seed: 3, at: position(-60, 0), hour: 14, date: new Date(2026, 5, 10, 12), cars: 0 })
  const tags = (list) => Object.assign(w.h.el('p'), { textContent: list.filter(Boolean).map((t) => t[1]).join(' | ') })
  assert.equal(w.drags.meeting, null)
  const [{ rows }] = w.drags.jobs({ button: w.h.button, tags })
  assert.equal(rows[0].dataset.key, 'G')
  assert.match(rows[0].words, /Simmonds Street.*Friday at 19:00.*R1600 to win.*R200 to enter/)
  let moved = 0
  w.h.passTime = (n) => { moved = n; w.h.calendar.move(n) }
  rows[1].onclick()
  assert.ok(moved > 52 && moved < 54, 'from Wednesday to Friday: ' + moved)
  assert.equal(w.drags.meeting.site.id, 'simmonds')
  const [page] = w.drags.papers(), words = page.body().map((b) => b.words).join(' ')
  for (const p of STRIP) assert.ok(words.includes(p.first), p.first)
  assert.match(words, /Beaten 0 of 8/)
})
