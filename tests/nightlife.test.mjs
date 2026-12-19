// nightlife.js and netplay.js: the glue that puts the night out, the street and online play in the open world.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createNightlife, placesOf, REACH } from '../public/nightlife.js'
import { createNetplay, SEND_EVERY } from '../public/netplay.js'
import { KINDS } from '../public/venues.js'

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }
const purse = (cash = 50000) => ({ cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true }, earn(n) { this.cash += n } })
const SHOPS = { kinds: ['liquor', 'tavern', 'pub', 'club', 'cannabis', 'market', 'spaza'], places: [[1, 12, 0], [6, -200, 0]] }
const VENUES = { kinds: ['cannabis', 'strip', 'parlour'], suburbs: ['Rosebank'], places: [[1, 6, 0, 0]] }

function night(opts = {}) {
  const said = [], filed = [], fines = [], gone = []
  let seized = 0
  const n = createNightlife({ storage: memory(), shops: SHOPS, venues: VENUES, wallet: purse(), random: () => 0.5,
    say: (t) => said.push(t), filed: (name, d) => filed.push([name, d]), fine: (x) => { fines.push(x); return x },
    seize: () => seized++, lose: (id) => gone.push(id), ...opts })
  return { n, said, filed, fines, gone, get seized() { return seized } }
}

test('places come from both map files, with the shops the street sells from', () => {
  const p = placesOf(SHOPS, VENUES)
  assert.deepEqual(p.map((x) => x.kind), ['tavern', 'spaza', 'strip'])
  assert.equal(p[2].suburb, 'Rosebank')
  assert.deepEqual(placesOf(null, null), [])
})

test('stopped by a place, Sbu is offered the door; an adult venue only when they are on', () => {
  const off = night({ adult: () => false })
  off.n.frame(0.3, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 21 })
  assert.ok(off.said.some((t) => t.includes('walk into the tavern')), 'the tavern past the closed club: ' + off.said)
  const on = night({ adult: () => true })
  on.n.frame(0.3, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 21 })
  assert.ok(on.said.some((t) => t.includes('walk into the ' + KINDS.strip.name.toLowerCase())), on.said.join(' / '))
  const moving = night()
  moving.n.frame(0.3, { car: { x: 0, z: 0, h: 0, speed: 12 }, hour: 21 })
  assert.equal(moving.said.length, 0, 'not while driving past')
  const busy = night()
  busy.n.frame(0.3, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 21, busy: true })
  assert.equal(busy.said.length, 0, 'not in a race, a job, a story drive or a bust')
  assert.ok(REACH > 6)
})

test('a KSS search charges what it finds and takes the pistol for good', () => {
  const t = night()
  t.n.inv.add('pistol', 1, 1)
  const r = t.n.search(1)
  assert.deepEqual(r.seized.map((f) => f.id), ['pistol'])
  assert.equal(t.n.inv.has('pistol'), false)
  assert.equal(t.seized, 1)
  assert.deepEqual(t.gone, ['pistol'])
  assert.ok(t.filed.some(([name, d]) => name === 'charge' && d.law === 'firearm'))
  assert.ok(t.fines.some((x) => x > 0))
  const clean = night()
  clean.n.search(1)
  assert.equal(clean.filed.length, 0, 'nothing on you: nothing filed')
})

test('the wheel answers as usual sober, and late and loose after drinking', () => {
  const sober = night()
  sober.n.frame(0.016, {})
  // Sober, the wheel answers at once, both ways: no lag of its own on top of the handling model's.
  assert.equal(sober.n.steer(1, 0.016), 1)
  assert.equal(sober.n.steer(0, 0.016), 0)
  assert.equal(sober.n.steer(-0.3, 0.016), -0.3)
  const drunk = night()
  drunk.n.blood.drink(90)
  drunk.n.blood.step(1)
  drunk.n.frame(0.016, {})
  const f = drunk.n.feel
  assert.ok(f.lag > 0 || f.steer < 1 || f.bias !== 0, 'drink changes the steering: ' + JSON.stringify({ lag: f.lag, steer: f.steer, bias: f.bias }))
})

test('the dance crews stand at the ranks near the car in the day', () => {
  const t = night({ ranks: [[100, 0], [5000, 0]] })
  t.n.frame(0.3, { car: { x: 100, z: 0, h: 0, speed: 12 }, hour: 12 })
  assert.equal(t.n.spots.length, 1)
  assert.equal(t.n.spots[0].kind, 'group')
  t.n.frame(0.3, { car: { x: 100, z: 0, h: 0, speed: 12 }, hour: 2 })
  assert.equal(t.n.spots.length, 0, 'gone home at night')
})

// netplay.js: a fake game.js hook and a car builder that draws nothing.
function wire() {
  const sent = [], handlers = new Set(), hurt = [], said = []
  let t = 0
  const online = { send: (u) => sent.push(u), on: (fn) => handlers.add(fn), off: (fn) => handlers.delete(fn) }
  const stub = () => ({ visible: true, position: { set() {} }, rotation: { set() {} }, userData: {} })
  const net = createNetplay({ scene: { add() {}, remove() {} }, online, build: () => ({ vehicle: 1 }), hurt: (b) => hurt.push(b),
    say: (x) => said.push(x), make: stub, now: () => t })
  const deliver = (m) => { for (const fn of handlers) fn(m) }
  return { net, sent, hurt, said, deliver, handlers, tick: (ms) => { t += ms } }
}
const ME = 'a'.repeat(64), YOU = 'b'.repeat(64)
const CAR = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, length: 4.4, width: 1.8 }

test('offline, netplay does nothing', () => {
  const n = createNetplay({ online: null })
  assert.equal(n.online, false)
  assert.equal(n.key({ code: 'Digit9' }), false)
  assert.deepEqual(n.targets(), [])
})

test('the car goes out at most 20 times a second, with dances and fair game', () => {
  const w = wire()
  for (let i = 0; i < 10; i++) w.net.frame(0.01, { car: CAR })
  assert.ok(w.sent.length >= 2 && w.sent.length <= 3, 'sent ' + w.sent.length)
  assert.equal(SEND_EVERY, 0.05)
  assert.equal(w.net.key({ code: 'Digit5' }), true)
  w.net.frame(0.06, { car: CAR })
  assert.equal(w.sent.at(-1).emote, 1, 'the hop')
  w.net.shot(0.2)
  w.net.frame(0.06, { car: CAR })
  assert.equal(w.sent.at(-1).shots, undefined, 'shots go out only with fair game on')
  w.net.key({ code: 'Digit9' })
  w.net.shot(0.2)
  w.net.frame(0.06, { car: CAR })
  assert.equal(w.sent.at(-1).pvp, true)
  assert.deepEqual(w.sent.at(-1).shots, [0.2])
  w.net.dispose()
  assert.equal(w.handlers.size, 0, 'dispose stops listening')
})

test('another player\'s shots hit only when both chose fair game, and only if they line up', () => {
  const w = wire()
  w.deliver({ type: 'mesh-world', world: 'w', members: [], me: ME })
  w.net.frame(0.06, { car: CAR })
  const theirs = { x: 0, y: 0, z: 30, h: 0, vx: 0, vz: 0, pvp: true, shots: [0] } // south of us, aiming north at the car
  w.deliver({ type: 'mesh-car', id: YOU, u: theirs })
  assert.equal(w.hurt.length, 0, 'fair game is off here')
  w.net.key({ code: 'Digit9' })
  w.deliver({ type: 'mesh-car', id: YOU, u: theirs })
  assert.ok(w.hurt.length > 0, 'a round that lines up hits')
  const n = w.hurt.length
  w.deliver({ type: 'mesh-car', id: YOU, u: { ...theirs, shots: [Math.PI / 2] } })
  assert.equal(w.hurt.length, n, 'a round fired east misses')
  w.deliver({ type: 'mesh-car', id: YOU, u: { ...theirs, x: undefined } })
  assert.equal(w.hurt.length, n, 'no position, no hit')
  assert.equal(w.net.targets().length, 1, 'they are a target for our gun')
  assert.equal(w.net.targets()[0].player, true)
  w.deliver({ type: 'mesh-car', id: YOU, u: { ...theirs, pvp: undefined, shots: [] } })
  assert.equal(w.net.targets().length, 0, 'not once they switch it off')
})

test('a dance-off is asked of the nearest player, and the ask goes out with the car', () => {
  const w = wire()
  w.deliver({ type: 'mesh-world', world: 'w', members: [], me: ME })
  assert.equal(w.net.key({ code: 'Digit0' }), true)
  assert.ok(w.said.at(-1).includes('No driver'))
  w.deliver({ type: 'mesh-car', id: YOU, u: { x: 10, y: 0, z: 0, h: 0, vx: 0, vz: 0 } })
  w.net.frame(0.06, { car: CAR })
  w.net.key({ code: 'Digit0' })
  w.net.frame(0.06, { car: CAR })
  assert.equal(w.sent.at(-1).invite, YOU)
})

test('U goes online and offline in free roam; nothing goes out while offline', () => {
  const sent = [], handlers = new Set()
  let on = false, toggles = 0
  const online = { send: (u) => sent.push(u), on: (fn) => handlers.add(fn), off: (fn) => handlers.delete(fn),
    get active() { return on }, toggle() { toggles++; on = !on } }
  const net = createNetplay({ scene: { add() {}, remove() {} }, online, make: () => ({ visible: true, position: { set() {} }, rotation: { set() {} }, userData: {} }) })
  net.frame(0.1, { car: CAR })
  assert.equal(sent.length, 0, 'offline: no state')
  assert.equal(net.online, false)
  assert.equal(net.key({ code: 'Digit9' }), false, 'online keys do nothing offline')
  assert.equal(net.key({ code: 'KeyU' }), true)
  assert.equal(toggles, 1)
  assert.equal(net.online, true)
  net.frame(0.1, { car: CAR })
  assert.equal(sent.length, 1)
  net.key({ code: 'KeyU' })
  assert.equal(net.online, false)
  net.frame(0.1, { car: CAR })
  assert.equal(sent.length, 1, 'offline again')
})

test('a reset jump is flagged for the referees, and a peer cannot out-shoot a pistol', () => {
  const w = wire()
  w.net.frame(0.06, { car: CAR })
  w.net.frame(0.06, { car: { ...CAR, x: 500 } })
  assert.equal(w.sent.at(-1).recover, true)
  w.net.frame(0.06, { car: { ...CAR, x: 501 } })
  assert.equal(w.sent.at(-1).recover, undefined)
  w.deliver({ type: 'mesh-world', world: 'w', members: [], me: ME })
  w.net.key({ code: 'Digit9' })
  const at = { x: 501, y: 0, z: 30, h: 0, vx: 0, vz: 0, pvp: true, shots: [0, 0, 0, 0] }
  for (let i = 0; i < 50; i++) w.deliver({ type: 'mesh-car', id: YOU, u: at })
  assert.ok(w.hurt.length <= 9, 'at most a burst of 8 or so, not 200: ' + w.hurt.length)
})
