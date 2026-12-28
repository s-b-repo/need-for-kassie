// The real streets of the map pack with real cars, people and networks on them, and a player who goes where a test puts
// him: for jobs that run themselves (features.js: begin(def, { run })). No page and no graphics card needed.
//   const w = await openStreet({ x, z, seed, reach })   reach: how many tiles round the car are loaded (2; 1 in low graphics)
//   w.h                     the part of the world's host that such jobs use
//   w.move(x, z, heading, speed)   puts the player there      w.route()   the way to the job's stop, as { len, at(s) }
//   w.tick(dt)              one frame: the cars, the people, the job's own run     w.card    what its goal card says
//   w.result                { won, why, job } once it is over                      w.said    every toast, in order
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City, makeCar, drive, street, flags, TILE } from '../public/roam.js'
import { overlap, collide, apply, BUILT, VEHICLE_BUILT } from '../public/impacts.js'
import { stock, spec, vehicles as FLEET } from '../public/model.js'
import { planLeg, guidance } from '../public/navigation.js'
import { projection } from '../public/geo.js'
import { join, at as onLine } from '../public/freeway.js'
import { createActors } from '../public/actors.js'
import { createWalkers } from '../public/walkers.js'
import { createNetworks, NETWORKS, routable } from '../public/networks.js'
import { manifest, tile } from './tiles.mjs'

const { sin, cos, hypot, atan2, abs, floor, min } = Math
export const seeded = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
const proj = projection(manifest.projection)

// Where somebody who flees turns next is the world's own code; it is read from there and not written twice.
const source = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
const flee = source.slice(source.indexOf('  function fleeAim(t) {'), source.indexOf('\n  }\n', source.indexOf('  function fleeAim(t) {')) + 4)

export async function openStreet({ x, z, h: heading = 0, seed = 7, storage = null, reach = 2 } = {}) {
  const city = new City(), random = seeded(seed), loaded = new Set()
  const stream = (px, pz, r = reach) => {
    const tx = floor(px / TILE), ty = floor(-pz / TILE)
    for (let i = tx - r; i <= tx + r; i++) for (let j = ty - r; j <= ty + r; j++) {
      const k = i + '_' + j
      if (loaded.has(k)) continue
      loaded.add(k)
      const t = tile(i, j)
      if (t) city.add(i, j, t)
    }
  }
  stream(x, z)
  const car = makeCar(x, z, heading)
  Object.assign(car, { y: 0, hw: 0.95, hl: 2.3, mass: 1, tough: 1, damage: 0, speed: 0, vx: 0, vz: 0, w: 0 })
  const bodies = Array.from({ length: 24 }, () => ({ width: 1.9, length: 4.6, height: 1.4, wheelbase: 2.7 }))
  const traffic = { n: 0, x: [], z: [], v: [], h: [], kind: [], stops: [], time: 0, contact() {} }
  const memory = new Map(), store = storage ?? { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)), removeItem: (k) => memory.delete(k) }
  const walkers = createWalkers({ scene: new THREE.Scene(), city, ground: () => 0, random, capacity: 40, shadows: false })
  const nets = createNetworks({ places: manifest.places.map((p) => ({ name: p[0], x: p[2], z: -p[3] })), world: (a, b) => proj.world(a, b), storage: store })
  const w = { said: [], paid: [], asked: [], card: null, result: null, clock: 0, own: null }
  const build = { ...stock, vehicle: 2 }, tune = street(spec(build))
  const env = { grip: 1 }
  const rub = (a, b, dt, soft = 0) => { const t = overlap(a, b); if (!t) return 0; const r = collide(a, b); if (!r) return 0; apply(a, r.a, { armour: soft }); apply(b, r.b); return r.rel }
  const actors = createActors({
    car, city, traffic, bodies, stock, low: true, makeCar, drive, spec: (b) => street(spec(b)), scene: { add() {}, remove() {} },
    buildCar: () => null, built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, fair: (dt) => ({ grip: 1, dt, assist: 1, drift: false, steerRate: 1 }),
    tilt() {}, props() {}, dentsTo() {}, roadHurts() {}, surfaceY: () => 0, backing: (c) => c.speed > 0.3 && c.vx * sin(c.h) - c.vz * cos(c.h) < -0.3,
    rub, planLeg: (a, b) => planLeg(a, b, async (i, j) => tile(i, j)), now: () => w.clock, grip: () => 1, bump() {}, oneway: (e) => !!(e.flags & flags.oneway),
  })
  const parts = {}, part = (id) => (parts[id] ??= { hidden: true, firstChild: { style: {} }, classList: { toggle() {}, add() {}, remove() {} }, dataset: {} })
  let job = null
  const suburbAt = (px, pz, reach = 4e3) => {
    let best = null, near = reach
    for (const p of manifest.places) { const d = hypot(p[2] - px, -p[3] - pz); if (d < near) { near = d; best = p } }
    return best
  }
  const h = w.h = {
    city, car, actors, walkers, nets, traffic, random, stock, env, manifest, storage: store, suburbAt, routable, guidance, low: true, spec_: tune, FLEET, F: flags, TILE, planLeg: (a, b) => planLeg(a, b, async (i, j) => tile(i, j)), readTile: async (i, j) => tile(i, j), readStreets: async (i, j) => { const t = tile(i, j); return t && { n: t.n, r: t.r } },
    NET: Object.fromEntries(NETWORKS.map((n) => [n.id, n])), nodes: city.nodes, ground: () => 0, build, money: (n) => 'R' + n, $: part,
    beacon: { visible: false, position: { set(px, py, pz) { Object.assign(this, { x: px, y: py, z: pz }) } } },
    hunters: { jammed: 9, blind: 9, level: 0, units: [], raise(n) { this.level = n } }, chase: { heat: 0, units: [] }, light: { on: false },
    say: (t) => w.said.push(t), sayNow: (t) => w.said.push(t), thump() {}, bump() {}, playToneFX() {}, goalCard() {}, passTime(n) { h.hour = (h.hour + n) % 24 }, hour: 14,
    pay: (n, label, from) => w.paid.push({ n, label, from }),
    prompts: { ask(o) { w.asked.push(o) }, close() {} },
    lend(other) { w.own = other }, get borrowed() { return !!w.own },
    place(distance) {
      let best = null
      for (const p of manifest.places) { const d = hypot(p[2] - car.x, -p[3] - car.z); if (d > distance * 0.6 && d < distance * 1.6 && (!best || abs(d - distance) < abs(best.d - distance))) best = { name: p[0], kind: p[1], x: p[2], z: -p[3], d } }
      return best
    },
    get job() { return job }, get now() { return w.clock }, get played() { return w.clock },
    begin(def, extra) { job = { time: 0, step: 0, talk: { knocks: 0 }, ...def, ...extra }; if (job.stops) h.routeToStop() },
    routeToStop() {
      const mine = job, step = job.step, [name, tx, tz] = job.stops[step]
      job.route = null
      job.routing = true
      w.planning = planLeg({ x: car.x, z: car.z }, [name, tx, tz], async (i, j) => tile(i, j)).catch(() => null).then((leg) => { if (job === mine && mine.step === step) { mine.route = leg; mine.routing = false; if (leg) { mine.stops[step] = leg.stop; mine.limit = Math.max(mine.limit, 30 + leg.metres / mine.pace) } } })
    },
    end(won, why = '') { const done = job; if (!done) return; job = null; w.result = { won, why, job: done }; w.over?.(won, done) },
  }
  h.fleeAim = Function('city', 'car', 'random', 'F', 'hypot', 'cos', 'atan2', 'wrap', flee + '; return fleeAim')(city, car, random, flags, hypot, cos, atan2, (a) => atan2(sin(a), cos(a)))
  w.move = (px, pz, a = car.h, speed = 0) => { Object.assign(car, { x: px, z: pz, h: a, speed, vx: sin(a) * speed, vz: -cos(a) * speed, w: 0 }); stream(px, pz) }
  // The leg being driven, as somebody on the left of the road drives it.
  w.route = () => { const line = job?.route && join([job.route]); return line && { len: line.len, at: (s) => onLine(line, min(line.len - 0.5, s), -1.7) } }
  w.frame = null // called before the job's own frame: kssjobs.js frame(dt)
  w.tick = (dt = 1 / 60) => {
    w.clock += dt
    traffic.time += dt
    actors.frame(dt)
    for (const a of actors.list) if (a.live) stream(a.car.x, a.car.z, 1)
    walkers.update(dt, car, [car], 0.2)
    w.frame?.(dt)
    if (!job) return
    job.time += dt
    const mine = job, card = job.run(dt, job)
    if (job !== mine || !card) return
    w.card = card
    if (card.left != null && card.left <= 0) h.end(false, 'Out of time')
  }
  return w
}
