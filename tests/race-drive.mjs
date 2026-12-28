// Runs whole races on the real map without a screen: the lines of sprints.js and map/n1.json, the rivals of
// rivals.js, freeway.js, racefield.js and racewrecks.js, and the traffic of roam.js, as world.js puts them together.
// The player is a driver of the same kind (player: its pace), or nobody at all: then the whole field drives for
// real, as if the player rode along with it.
//
//   node tests/race-drive.mjs                        every sprint and one freeway, three fields at three levels
//   node tests/race-drive.mjs jozi-gold,pimville 5   two courses, five fields each
//   ... --levels=0.15,0.5,1 --cars=1575 --player=0.95
// cars: how many the traffic is made of; without it what the game has on a quiet night (world.js, a town race runs
// in thinner traffic).
import { readFileSync } from 'node:fs'
import { plan, join, at as lineAt, lanes as laneCentres, Racer } from '../public/freeway.js'
import { City, Traffic, makeCar, drive, street, flags as F, TILE } from '../public/roam.js'
import { rivals } from '../public/rivals.js'
import { createRaceWrecks } from '../public/racewrecks.js'
import { createRacefield, lineUp, FLOW } from '../public/racefield.js'
import { overlap, collide, apply, dent, BUILT, VEHICLE_BUILT } from '../public/impacts.js'
import { scrape } from '../public/closecalls.js'
import { bodies } from '../public/cars3d.js'
import { spec, stock } from '../public/model.js'
import { projection } from '../public/geo.js'
import { sprints, ROADS, REACH, RIVALS, idealTime } from '../public/sprints.js'
import { manifest, tile } from './tiles.mjs'

const { hypot, sin, cos, min, max, abs, floor, ceil } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const proj = projection(manifest.projection)
export const seeded = (a = 7) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
export const freeways = ['n1', 'n14'].flatMap((f) => JSON.parse(readFileSync(new URL('../public/map/' + f + '.json', import.meta.url))).routes.filter((r) => r.gates?.length > 1))

// A course on the map: { route, town, line, city }, with the streets a tile either side of it.
export async function lay(id) {
  const town = sprints.find((c) => c.id === id), route = town ?? freeways.find((r) => r.id === id)
  const gates = route.gates.map(([la, lo], i) => [i === route.gates.length - 1 ? 'Finish' : 'Gate ' + i, ...proj.world(la, lo)])
  const legs = await plan(gates, async (x, y) => tile(x, y), town ? { roads: ROADS, reach: REACH } : undefined)
  const line = join(legs), city = new City(), seen = new Set()
  city.scenery = false
  for (let s = 0; s <= line.len; s += 150) {
    const p = lineAt(line, s), tx = floor(p.x / TILE), ty = floor(-p.z / TILE)
    for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
      if (seen.has(x + '_' + y)) continue
      seen.add(x + '_' + y)
      const t = tile(x, y)
      if (t) city.add(x, y, t)
    }
  }
  return { id, route, town: !!town, line, city, ideal: idealTime(line, { top: 62 }) }
}

function rub(a, b, dt) {
  if (abs(a.x - b.x) > 7 || abs(a.z - b.z) > 7 || abs((a.y || 0) - (b.y || 0)) > 2.5) return 0
  const touch = overlap(a, b)
  if (!touch) return 0
  const sc = scrape(a, b, touch)
  if (sc) {
    const k = min(1, 6 * dt), keep = sc.keep ** k, h = sc.harm * k
    a.x += sc.push[0]; a.z += sc.push[1]; a.vx *= keep; a.vz *= keep
    if (h > 0) { a.damage = min(1, a.damage + h); dent(a, sc.side, h, 0) }
    return 0
  }
  const r = collide(a, b)
  if (!r) return 0
  apply(a, r.a, {}); apply(b, r.b)
  return r.rel
}

// One race. set(level, seed): the rivals in it (rivals.js at that level unless given).
//   { times, out, by, places, player: { time, place }, mistakes, put, passes, ... }
export function race(course, { seed = 1, level = 0.5, cars = course.town ? 870 : 1575, player = null, tough = {}, set = null, log = null, dt = 1 / 60, most = 3 } = {}) {
  const { line, city, town, route } = course, random = seeded(seed * 77 + 5), n = town ? RIVALS : 5
  const probe = lineAt(line, 0), across = clamp(city.nearestRoad(probe.x, probe.z, 25)?.e.lanes ?? 2, 1, 4)
  const S0 = 12 + ceil((n + 1) / across) * 11, start = lineAt(line, S0)
  const at0 = city.nearestRoad(start.x, start.z, 25), centres = laneCentres(at0?.e, !at0 || !!(at0.e.flags & F.oneway)), slots = []
  for (let row = 0; slots.length < n + 1; row++) for (const o of centres) slots.push([S0 - row * 11, o])
  const [ms, mo] = slots.splice(min(1, centres.length - 1), 1)[0], me = lineAt(line, ms, mo)
  const car = Object.assign(makeCar(me.x, me.z, me.h), { y: player ? city.roadAlong(me.x, me.z, me.h, 12)?.y ?? 0 : 1e4, hw: 0.92, hl: 2.25, mass: 1, tough: 1 })
  const racers = lineUp(set?.(level, seed) ?? rivals(n, seed, { level, town }), { line, slots, town, level, tough, tune: (b) => street(spec(b)), random })
  const wrecks = createRaceWrecks({ level, town, random, rate: tough.errors ?? 1 })
  const traffic = new Traffic(city, 5000, seed + 7)
  traffic.target = floor(min(cars, city.edges.size * 1.15))
  for (let i = 0; i < 300; i++) traffic.update(1 / 30, car)
  // Nobody starts inside the grid.
  for (let i = 0; i < traffic.n; i++) if (hypot(traffic.x[i] - start.x, traffic.z[i] - start.z) < 45 && traffic.edge[i]) { traffic.leave(i); traffic.x[i] = 1e6 }
  const env = { grip: 1, corner: 1, assist: 1, drift: false, steerRate: 1, dt: 1 / 120 }
  const h = {
    car, city, traffic, bodies, makeCar, drive, random, built: (v) => VEHICLE_BUILT[v] ?? BUILT.player, grip: () => 1,
    fair: (d) => { env.dt = d; return env }, rub: player ? rub : (a, b, d) => (a === car ? 0 : rub(a, b, d)), ground: () => 0,
  }
  const field = createRacefield(h), job = { line, racers, wrecks, time: 0, ps: ms, town, flow: cars ? FLOW[town ? 'town' : 'freeway'] : 1 }
  let mine = null
  if (player) {
    mine = new Racer({ name: 'You' }, line, ms, mo, street(spec({ ...stock, vehicle: 2, engine: 1, tyres: 1 })), { pace: player, corner: 1, nerve: 0.6, boost: 0.7, random })
    mine.car = car
  }
  const stats = { mistakes: 0, passes: 0, lost: 0, hoots: 0, events: [] }
  const alive = () => racers.filter((r) => !r.done && !wrecks.out(r))
  while (job.time < route.par * most && (alive().length || (mine && !mine.done))) {
    job.time += dt
    wrecks.tick(dt)
    if (mine && !mine.done) {
      // The player: the same hands on the wheel, in the same traffic.
      const near = []
      for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - car.x) < 260 && abs(traffic.z[i] - car.z) < 260) near.push({ x: traffic.x[i], z: traffic.z[i], v: traffic.v[i], h: traffic.h[i] })
      for (const r of racers) if (r.car) near.push({ x: r.car.x, z: r.car.z, v: r.car.speed, h: r.car.h, racer: true })
      mine.steer(dt, 1, near, () => field.lanes(mine))
      for (let left = dt; left > 1e-5; left -= 1 / 120) drive(car, mine.input, mine.tune, h.fair(min(1 / 120, left)), city)
      traffic.contact(car, 1, 0, 1, dt)
      if (car.speed < 1.5 && (mine.idle = (mine.idle ?? 0) + dt) > 4) { const q = lineAt(line, mine.s + 4, mine.aim); Object.assign(car, { x: q.x, z: q.z, h: q.h, vx: 0, vz: 0, w: 0, speed: 0 }); mine.idle = 0; stats.reset = (stats.reset ?? 0) + 1 }
      else if (car.speed > 3) mine.idle = 0
      if (mine.s >= line.len - 3) { mine.done = true; mine.time = job.time; stats.place = 1 + racers.filter((r) => r.done).length }
      job.ps = mine.s
    } else if (!mine) {
      // Nobody at the wheel: a ghost over the middle of the field, so that every rival is near enough to be real.
      const up = alive(), m = up.reduce((a, r) => a + r.s, 0) / (up.length || 1), g = lineAt(line, m)
      Object.assign(car, { vx: (g.x - car.x) / dt, vz: (g.z - car.z) / dt, x: g.x, z: g.z, h: g.h })
      job.ps = m
    }
    for (const n of field.step(job, dt)) {
      if (n.type === 'mistake') stats.mistakes++
      if (n.type === 'passed') stats.passes++
      if (n.type === 'lost') stats.lost++
      if (n.type === 'hoot') stats.hoots++
      if (n.type === 'out') { n.racer.by = n.by; n.racer.outAt = job.time }
      log?.(job, n)
    }
    log?.(job, null, traffic)
    traffic.update(dt, car, env)
  }
  field.clear()
  for (let i = 0; i < traffic.n; i++) traffic.leave(i) // the streets keep a list of who is on them
  return {
    times: racers.map((r) => (r.done ? r.time : null)), names: racers.map((r) => r.rival.name), out: racers.filter((r) => wrecks.out(r)).length, by: racers.filter((r) => wrecks.out(r)).map((r) => r.by),
    left: alive().length, damage: racers.map((r) => r.car?.damage ?? r.hurt ?? 0), put: racers.reduce((a, r) => a + (r.put ?? 0), 0), doors: racers.reduce((a, r) => a + (r.doors ?? 0), 0),
    player: mine && { time: mine.done ? mine.time : null, place: stats.place, damage: car.damage }, racers, ...stats,
  }
}

if (process.argv[1]?.endsWith('race-drive.mjs')) {
  const flag = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.split('=')[1] ?? d
  const [ids = 'all', seeds = '3'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
  const levels = flag('levels', '0.15,0.5,1').split(',').map(Number), cars = flag('cars', null) === null ? undefined : Number(flag('cars')), player = Number(flag('player', 0)) || null
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN)
  for (const id of ids === 'all' ? [...sprints.map((c) => c.id), 'western-bypass'] : ids.split(',')) {
    const c = await lay(id)
    for (const level of levels) {
      const t0 = Date.now(), rows = Array.from({ length: Number(seeds) }, (_, k) => race(c, { seed: k + 1, level, cars, player }))
      const best = rows.map((r) => min(...r.times.filter((t) => t))).filter(Number.isFinite), all = rows.flatMap((r) => r.times.filter((t) => t)), sum = (k) => rows.reduce((a, r) => a + r[k], 0)
      const by = {}
      for (const r of rows) for (const b of r.by) by[b] = (by[b] ?? 0) + 1
      console.log([id.padEnd(15), 'L' + level, 'ideal ' + c.ideal.toFixed(0), 'par ' + c.route.par, 'best ' + mean(best).toFixed(1) + ' (' + (mean(best) / c.ideal).toFixed(2) + ')', 'mean ' + mean(all).toFixed(1) + ' (' + (mean(all) / c.ideal).toFixed(2) + ')',
        'out ' + sum('out') + '/' + rows.length * rows[0].times.length + ' ' + JSON.stringify(by), 'left ' + sum('left'), 'mistakes ' + sum('mistakes'), 'put back ' + sum('put'), 'hoots ' + sum('hoots'), 'damage ' + mean(rows.flatMap((r) => r.damage)).toFixed(2),
        ...(player ? ['player ' + rows.map((r) => (r.player.time ? r.player.time.toFixed(0) + 's P' + r.player.place : 'dnf')).join(' '), 'passes ' + sum('passes') + '-' + sum('lost'), 'doors ' + sum('doors')] : []), ((Date.now() - t0) / 1000).toFixed(0) + ' s'].join('  '))
    }
  }
}
