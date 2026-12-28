// Drives round town without a screen until a street racer turns up, and races them: the real streets and traffic
// (tiles.mjs, roam.js), the ladder, the actors and the duels as world.js puts them together, and a player who drives
// as a racer does (freeway.js Racer).
//
//   node tests/street-drive.mjs [rides = 12] [--player=0.95] [--car=2] [--rank=17] [--cars=700]
import { City, Traffic, makeCar, drive, street, flags as F, TILE } from '../public/roam.js'
import { overlap, collide, apply, BUILT, VEHICLE_BUILT } from '../public/impacts.js'
import { bodies } from '../public/cars3d.js'
import { spec, stock, vehicles } from '../public/model.js'
import { projection } from '../public/geo.js'
import { planLeg } from '../public/navigation.js'
import { at as lineAt, join, locate, Racer, raceLanes } from '../public/freeway.js'
import { createActors } from '../public/actors.js'
import { createRacefield } from '../public/racefield.js'
import { createStreetRacers } from '../public/streetracers.js'
import { createDragStrip } from '../public/dragstrip.js'
import { DriverSignals } from '../public/signals.js'
import { createWorldClock } from '../public/worldclock.js'
import { createLadder, LADDER_KEY, PEOPLE, YOU } from '../public/ladder.js'
import { createPrompts } from '../public/prompts.js'
import { createSpotlight } from '../public/features.js'
import { createDeeds } from '../public/deeds.js'
import { createWallet } from '../public/career.js'
import { goesOn } from '../public/wayahead.js'
import { manifest, tile } from './tiles.mjs'
import { seeded } from './race-drive.mjs'

const { hypot, sin, cos, min, abs, floor } = Math
const proj = projection(manifest.projection)
export const PLACES = { newtown: [-26.2033, 28.0394], hillbrow: [-26.189, 28.048], sandton: [-26.1076, 28.0567], soweto: [-26.2678, 27.8585], pretoria: [-25.7463, 28.1876], randburg: [-26.0936, 28.0064] }
export const store = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
// The ladder with him at a place: everybody below has been passed, the captains beaten.
export const placed = (rank, more = {}) => {
  const order = PEOPLE.map((p) => p.id).reverse()
  order.splice(rank - 1, 0, YOU)
  return JSON.stringify({ order, beaten: Object.fromEntries(PEOPLE.filter((p) => p.captain && p.rank >= rank).map((p) => [p.id, 1])), best: rank, ...more })
}

// As much of a page as a card on the screen needs.
const el = (tag, cls = '', text = '') => ({
  tag, className: cls, textContent: text, children: [], dataset: {}, style: {}, hidden: false, classList: { toggle() {} },
  append(...k) { this.children.push(...k) }, replaceChildren(...k) { this.children = k },
  get words() { return [this.textContent, ...this.children.map((c) => c?.words ?? c ?? '')].join(' ').replace(/\s+/g, ' ').trim() },
})

// at: a place on the road to start from, { x, z, h }, instead of one near a place in town.
export function world({ seed = 1, place = 'newtown', at: here = null, cash = 20000, rank = 17, cars = 700, car: vehicle = 2, parts: own = { engine: 1, tyres: 1 }, low = false, hour = 14, date = new Date(2026, 5, 10, 12), save = {}, saved = {} } = {}) {
  const random = seeded(seed * 131 + 17), city = new City(), have = new Set()
  city.scenery = false
  const [x0, z0] = here ? [here.x, here.z] : proj.world(...PLACES[place])
  const stream = (x, z, r = 2) => {
    const tx = floor(x / TILE), ty = floor(-z / TILE)
    for (let i = tx - r; i <= tx + r; i++) for (let j = ty - r; j <= ty + r; j++) {
      const k = i + '_' + j
      if (have.has(k)) continue
      have.add(k)
      const t = tile(i, j)
      if (t) city.add(i, j, t)
    }
  }
  stream(x0, z0)
  // On a main road, the way it runs.
  const roads = [...city.edges.values()].filter((e) => e.kind >= 2 && e.kind <= 4 && e.len > 90 && !(e.flags & (F.roundabout | F.link | F.tunnel)) && hypot(e.pts[0] - x0, e.pts[1] - z0) < 700)
  let start = here && city.roadAlong(here.x, here.z, here.h, 20)
  for (let k = 0; k < 60 && !start; k++) {
    const e = roads[floor(random() * roads.length)], r = city.nearestRoad((e.pts[0] + e.pts[2]) / 2, (e.pts[1] + e.pts[3]) / 2, 5, (q) => q === e)
    if (r && goesOn(city, { x: r.x, z: r.z, h: r.h }, 1000)?.metres >= 1000) start = r
  }
  const off = raceLanes(start.e, !!(start.e.flags & F.oneway))[0]
  const car = Object.assign(makeCar(start.x + cos(start.h) * off, start.z + sin(start.h) * off, start.h), { y: 0, hw: 0.92, hl: 2.25, mass: 1, tough: 1, vx: sin(start.h) * 14, vz: -cos(start.h) * 14, speed: 14 })
  const traffic = new Traffic(city, 5000, seed + 7)
  const crowd = (n = cars) => { traffic.target = floor(min(n, city.edges.size * 0.7)) }
  crowd()
  for (let i = 0; i < 200; i++) traffic.update(1 / 30, car)
  for (let i = traffic.n - 1; i >= 0; i--) if (hypot(traffic.x[i] - car.x, traffic.z[i] - car.z) < 25) { traffic.leave(i); traffic.x[i] = 1e6 }
  const env = { grip: 1, corner: 1, assist: 1, drift: false, steerRate: 1, dt: 1 / 120 }, fair = (dt = 1 / 120) => { env.dt = dt; return env }
  const rub = (a, b) => { const t = overlap(a, b); if (!t) return 0; const r = collide(a, b); if (!r) return 0; apply(a, r.a, {}); apply(b, r.b); return r.rel }
  const storage = store({ [LADDER_KEY]: placed(rank, save), 'need-for-kassie:wallet:1': JSON.stringify({ cash, earned: 0, spent: 0, owned: [0] }), ...saved })
  const wallet = createWallet(storage), said = [], shown = []
  let clock = 0, gps = null
  const oneway = (e) => !!(e.flags & F.oneway), surfaceY = (x, z) => city.roadAlong(x, z, 0, 20)?.y ?? 0
  const plan = (from, to) => planLeg(from, to, async (x, y) => tile(x, y))
  const actors = createActors({
    car, city, traffic, bodies, stock, low, makeCar, drive, fair, rub, bump() {}, tilt() {}, props() {}, dentsTo() {}, roadHurts() {}, backing: () => false, surfaceY, planLeg: plan, oneway,
    scene: { add() {}, remove() {} }, buildCar: () => ({}), spec: (b) => street(spec(b)), built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, now: () => clock, grip: () => 1,
  })
  const racefield = createRacefield({ car, city, traffic, bodies, makeCar, drive, random, built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, grip: () => 1, fair, rub, ground: () => 0, cars: () => actors.list })
  const ladder = createLadder(storage, { random, played: () => clock })
  const parts = { ladder: { ladder, reach: 1, street: (id, won, more) => ladder.duel(id, won, more) } }
  const build = { ...stock, vehicle, ...own }, tune = street(spec(build)), calendar = createWorldClock(null, { hour, today: () => new Date(date) }), later = [], signs = new DriverSignals()
  const all = (hook, a) => { for (const p of Object.values(parts)) p[hook]?.(a) }
  const h = {
    el, root: el('div'), $: () => el('div'), chip: (a, b) => el('span', '', a + ' ' + b), button: (text, fn, cls = '') => Object.assign(el('button', cls, text), { onclick: fn }),
    panel(title, body) { h.opened = { title, body, words: el('div', '', title + ' ' + body.map((b) => b?.words ?? b ?? '').join(' ')).words, press: (label) => body.find((b) => b?.tag === 'button' && b.textContent.startsWith(label)).onclick() } }, closePanel() { h.opened = null }, opened: null,
    makeCar, bodies, body: bodies[vehicle], stock, spec, street, build, spec_: tune, proj, calendar, robot: null, online: null, travelling: false,
    scene: { remove() {} }, boxes: () => ({ geometry: { dispose() {} }, material: { dispose() {} } }), stripGate: () => h.boxes(), clearUnrestStops() {}, clockOf: (n) => String(floor(n)).padStart(2, '0') + ':00',
    begin(def) { h.job = { time: 0, ...def }; all('began', h.job) },
    end(won, why) { const job = h.job, paid = won ? job.pay : 0; if (paid) wallet.earn(paid, job.name); h.job = null; all('ended', { job, won, why, paid }) },
    car, city, traffic, actors, racefield, random, low, env, F, TILE, wallet, storage, FLEET: vehicles, manifest, overview: { roads: [] },
    money: (n) => 'R' + n, say: (t) => said.push(t), sayNow: (t) => said.push(t), showCallout: (...a) => shown.push(a), playToneFX() {}, punch() {}, cue() {}, schedule(fn, ms) { later.push([clock + ms / 1000, fn]) }, hustleOnly: (k) => said.push('hustle ' + k),
    stage: { event() {} }, beacon: { visible: false, position: { set() {} } }, ground: () => 0, goal: (g) => { h.card = g }, card: null,
    pay: (n, label) => wallet.earn(n, label), charge: (n, label) => wallet.spend(n, label), deeds: createDeeds(null), guild: { progressGoal() {} }, tactical: { reduceCooldown() {} }, raiseChase: () => { h.chase.heat = 1 }, chase: { heat: 0 },
    setGps(name, x, z, route = null) { gps = { name, x, z, route } }, clearGps() { gps = null }, planLeg: plan,
    features: { get: (id) => parts[id] ?? null }, quiet: () => !h.job && !h.bust && h.chase.heat <= 0 && !prompts.asking, job: null, mission: null, bust: null, wreck: 0, night: 0, wet: 0, blackout: false, get hour() { return calendar.hour },
    get now() { return clock }, get played() { return clock }, get gps() { return gps },
  }
  const prompts = (h.prompts = createPrompts({ now: () => clock }))
  h.spotlight = createSpotlight({ now: () => clock, quiet: () => h.quiet() })
  const racers = (parts.streetracers = createStreetRacers(h)), drags = (parts.drags = createDragStrip(h))
  // The player: along the way the road goes on, at a cap of his own; hands(dt), if there is one, drives instead.
  const me = { r: null, stuck: 0, cap: 17, pace: 0.95, hands: null }
  function way(line) {
    me.r = new Racer({ name: 'You' }, line, locate(line, car.x, car.z).s, off, tune, { pace: me.pace, corner: 1, nerve: 0.6, boost: 0.7, random })
    me.r.car = car
  }
  function drives(dt) {
    if (!me.r || me.r.line.len - me.r.s < 60) { const on = goesOn(city, { x: car.x, z: car.z, h: car.h }, 1500); if (on) way(join([on])) }
    me.r.cap = me.cap
    const others = []
    for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - car.x) < 240 && abs(traffic.z[i] - car.z) < 240) others.push({ x: traffic.x[i], z: traffic.z[i], v: traffic.v[i], h: traffic.h[i] })
    for (const a of actors.list) others.push({ x: a.car.x, z: a.car.z, v: a.car.speed, h: a.car.h, racer: true })
    const p = lineAt(me.r.line, me.r.s + 6 + 0.5 * me.r.v), road = city.roadAlong(p.x, p.z, p.h, 10)
    return me.r.steer(dt, 1, others, road ? raceLanes(road.e, oneway(road.e), { oncoming: true }) : null)
  }
  function step(dt) {
    clock += dt
    const k = { gas: 0, brake: 0, dir: 0, hand: false, boost: false, ...(me.hands?.(dt) ?? drives(dt)) }
    car.gas = k.gas
    for (let left = dt; left > 1e-5; left -= 1 / 120) { drive(car, k, tune, fair(min(1 / 120, left)), city); drags.step(min(1 / 120, left)) }
    traffic.contact(car, 1, 0.5, 1, dt)
    car.damage = min(car.damage, 0.3) // a knock or two is not what this is about
    car.y = city.roadAlong(car.x, car.z, car.h, 14)?.y ?? car.y
    me.stuck = car.speed < 1.5 && !me.hands ? me.stuck + dt : 0
    if (me.stuck > 4) { const q = lineAt(me.r.line, me.r.s + 5, me.r.aim); Object.assign(car, { x: q.x, z: q.z, h: q.h, vx: 0, vz: 0, w: 0, speed: 0 }); me.stuck = 0 }
    stream(car.x, car.z)
    crowd(h.job?.kind === 'dash' ? 0 : cars)
    traffic.update(dt, car, env)
    calendar.tick(dt)
    if (h.job) { h.job.time += dt; h.card = h.job.run?.(dt, h.job) }
    const nodes = []
    for (const n of city.nodes.values()) if (abs(n.x - car.x) < 95 && abs(n.z - car.z) < 95) nodes.push(n)
    const sig = h.job ? null : signs.update(nodes, car, traffic, car.hl)
    h.robot = sig && !sig.passed ? sig : null
    actors.frame(dt)
    racers.frame(dt)
    drags.frame(dt)
    prompts.frame(dt)
    for (const x of later.splice(0)) if (x[0] <= clock) x[1](); else later.push(x)
  }
  return { h, car, city, traffic, actors, racers, drags, ladder, wallet, prompts, said, shown, step, way, me, tune, get clock() { return clock } }
}

// One ride: drive until somebody asks, say yes, race, and what came of it.
export async function ride({ pace = 0.95, most = 900, ...how } = {}) {
  const w = world(how), dt = 1 / 60, out = { met: null, asked: false, level: 0, went: null, why: null, won: null, time: 0, cash: 0 }
  w.me.pace = pace
  let on = false, t0 = 0
  while (w.clock < most) {
    w.step(dt)
    if (floor(w.clock * 60) % 30 === 0) await null // the route further on is planned meanwhile
    const n = w.racers.near[0]
    if (n && !out.met) { out.met = { id: n.id, state: n.state, at: w.clock }; await new Promise((r) => setTimeout(r, 5)) }
    if (n?.planning) await new Promise((r) => setTimeout(r, 2))
    // Nobody asks: he hoots.
    if (n && n.state === 'company' && n.asked && !n.hooted && !w.prompts.current && !on) { n.hooted = true; out.hooted = true; w.racers.hoot() }
    const q = w.prompts.current
    if (q && !on) { out.asked = true; out.asks = (out.asks ?? 0) + 1; out.text = q.who + ' | ' + q.text + ' | ' + q.options.map((o) => o.label + ' ' + (o.note ?? '')).join(' / '); w.prompts.answer(0) }
    const duel = w.racers.duel
    if (n && how.log && floor(w.clock) !== floor(w.clock - dt) && floor(w.clock) % 3 === 0) how.log([w.clock.toFixed(0), n.id, n.state, 't' + n.t.toFixed(0), 'gap ' + n.gap.toFixed(0), n.same, 'apart ' + n.apart.toFixed(0), 'left ' + (n.line.len - (n.a.driver?.s ?? 0)).toFixed(0), 'fails ' + n.fails, 'v ' + n.a.car.speed.toFixed(0) + ' cap ' + (n.a.driver?.cap ?? 0).toFixed(0), 'me ' + w.car.speed.toFixed(0), 'dist ' + n.a.dist.toFixed(0), n.asked ? 'asked' : ''].join(' '))
    if (duel && !on) { on = true; t0 = w.clock; w.way(w.racers.near.find((x) => x.a.mode === 'raced').line) }
    if (duel) {
      const go = w.h.card?.title && /ing by|hind by/.test(w.h.card.text)
      w.me.cap = go ? Infinity : 16
      if (go && !out.level) { out.level = w.clock - t0; out.went = w.clock }
    }
    if (on && !duel) { out.time = out.went ? w.clock - out.went : 0; out.end = w.shown.at(-1)?.slice(0, 2).join(' | '); out.won = /Duel won/.test(out.end); out.said = w.said.slice(-3); break }
  }
  out.cash = w.wallet.cash
  out.damage = w.car.damage
  return { ...out, w }
}

if (process.argv[1]?.endsWith('street-drive.mjs')) {
  const flag = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.split('=')[1] ?? d
  const rides = Number(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 12), from = Number(flag('from', 0)), names = Object.keys(PLACES)
  let won = 0, ran = 0
  for (let k = from; k < from + rides; k++) {
    const t0 = Date.now(), r = await ride({ seed: k + 1, place: flag('place', names[k % names.length]), pace: Number(flag('player', 0.95)), car: Number(flag('car', 2)), rank: Number(flag('rank', 17)), cars: Number(flag('cars', 700)), log: flag('log', 0) ? console.log : null })
    if (r.went) { ran++; if (r.won) won++ }
    console.log(k + 1, names[k % names.length].padEnd(9), r.met ? r.met.id + ' ' + r.met.state + ' at ' + r.met.at.toFixed(0) : 'nobody', r.asked ? 'asked ' + r.asks + (r.hooted ? ' (he hooted)' : '') : 'not asked', r.went ? 'level ' + r.level.toFixed(1) + ' s, ran ' + r.time.toFixed(0) + ' s' : 'no go', r.end ?? '', 'R' + r.cash, 'damage ' + r.damage.toFixed(2), ((Date.now() - t0) / 1000).toFixed(0) + ' s')
    if (flag('talk', 0)) console.log('   ', r.text, r.said)
  }
  console.log('ran ' + ran + ' of ' + rides + ', won ' + won)
}
