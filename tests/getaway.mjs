// Chases without a page: a car with a simple driver who wants to get away, and the KSS after it, on the real streets
// of the centre of Johannesburg. Used by tests/search.test.mjs and by hand, to see what a change to the police does:
//
//   node tests/getaway.mjs [chases per star] [old] [hide]     prints the table; old: without the search
//                                                              (search.js); hide: he stops where nobody sees him
//
// The driver is no expert. He takes the turn that leads away from the nearest car behind him, brakes for corners and
// never stops, uses nothing from his pockets and never hides in a hideout. His car is the Kairo R7 with some work done to it.
import { projection } from '../public/geo.js'
import { City, Pursuit, makeCar, drive, street, rng, TILE, flags as F } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { createMistakes } from '../public/mistakes.js'
import { manifest, load } from './tiles.mjs'

const { sin, cos, atan2, hypot, max, min, abs, PI, sqrt } = Math
const wrap = (a) => atan2(sin(a), cos(a)), DT = 1 / 60
let town = null
export function centre() {
  if (town) return town
  const [x, y] = projection(manifest.projection).forward(-26.2044, 28.0456), city = new City()
  load(city, Math.floor(x / TILE), Math.floor(y / TILE), 4)
  return (town = { city, x, z: -y })
}

// The driver: { gas, brake, dir, boost } for the car where it is.
function driver(city, home, random) {
  let node = null, edge = null
  const input = { gas: 1, brake: 0, dir: 0 }
  const far = (n) => hypot(n.x - home.x, n.z - home.z)
  function pick(from, car, units) {
    let best = null, top = -Infinity
    for (const e of from.edges) {
      if (e.dead || e.kind > 7) continue
      const a = e.a === from.key
      if (!a && e.flags & F.oneway) continue
      const to = city.nodes.get(a ? e.b : e.a)
      if (!to || to === from || e.len < 12) continue
      const h = atan2(to.x - from.x, -(to.z - from.z)), turn = abs(wrap(h - car.h))
      let score = random() * 0.7 - (turn > 2.2 ? 3 : turn * 0.15) - (to.edges.length < 2 ? 4 : 0) - max(0, far(to) - 1100) / 120
      for (const u of units) if (u.role !== 3) {
        const d = hypot(u.car.x - from.x, u.car.z - from.z)
        if (d < 260) score -= cos(wrap(atan2(u.car.x - from.x, -(u.car.z - from.z)) - h)) * (1 - d / 260) * 1.6
      }
      if (score > top) { top = score; best = { e, to } }
    }
    return best
  }
  let stuck = 0, back = 0
  return (car, units) => {
    if (!node) {
      const r = city.nearestRoad(car.x, car.z, 60, (e) => e.kind < 8)
      node = city.nodes.get(cos(r.h - car.h) >= 0 ? r.e.b : r.e.a)
      edge = r.e
    }
    if (hypot(node.x - car.x, node.z - car.z) < 11) { const p = pick(node, car, units); if (p) { node = p.to; edge = p.e } }
    let tx = node.x, tz = node.z
    const on = city.nearestRoad(car.x, car.z, 25, (e) => e === edge)
    if (on && edge.len > 40) {
      // Along the street, not across the block to its end.
      const dir = city.nodes.get(edge.b) === node ? 1 : -1, left = dir > 0 ? edge.len - on.s : on.s
      if (left > 24) { const h = on.h + (dir < 0 ? PI : 0); tx = on.x + sin(h) * 18; tz = on.z - cos(h) * 18 }
    }
    const err = wrap(atan2(tx - car.x, -(tz - car.z)) - car.h), room = hypot(node.x - car.x, node.z - car.z) - 9, slow = 12
    input.dir = max(-1, min(1, err * 2.4))
    input.brake = car.speed > sqrt(slow * slow + 12 * max(0, room)) || (abs(err) > 0.7 && car.speed > 13) || car.speed > 31 ? 0.8 : 0
    input.gas = input.brake ? 0 : 1
    input.boost = !input.brake && abs(err) < 0.12 && room > 45 && car.tank > 0.05
    stuck = car.speed < 1 ? stuck + DT : 0
    if (stuck > 1.5) { back = 1.2; stuck = 0 }
    if (back > 0) { back -= DT; input.gas = 0; input.brake = 1; input.dir = -input.dir }
    return input
  }
}

// One chase of so many stars. setup(chase, car) may hang something on it. { end: 'escaped' | 'busted' | 'wrecked' | 'running', t, lost }
export function getaway(stars, seed, { setup = null, limit = 240, vehicle = 2, hide = 0 } = {}) {
  const { city, x, z } = centre(), random = rng(seed * 7919 + stars), s = street(spec({ ...stock, vehicle, engine: 2, tyres: 2, boost: 2, armour: 1 }))
  const start = city.nearestRoad(x + (random() - 0.5) * 900, z + (random() - 0.5) * 900, 200, (e) => e.len > 60 && e.kind < 7 && !e.lift)
  const car = makeCar(start.x, start.z, start.h), chase = new Pursuit(city, seed), env = { grip: 1, dt: DT, corner: 1 }, go = driver(city, { x, z }, random)
  chase.slips = createMistakes({ random })
  chase.blockIn = 12
  chase.raise(stars, 8)
  // The one that saw him is behind him in the street.
  const first = chase.spawn(car, null, 'patrol'), rear = city.nearestRoad(car.x - sin(car.h) * 60, car.z + cos(car.h) * 60, 60, (e) => e.kind < 9)
  if (first && rear) Object.assign(first.car, { x: rear.x, z: rear.z, y: rear.y, h: car.h })
  const tick = setup?.(chase, car, random)
  let lost = 0, seen = true, t = 0, top = stars
  for (; t < limit; t += DT) {
    // hide: he stops once nobody has seen him for so many seconds, and stands still until somebody does.
    const input = go(car, chase.units)
    drive(car, hide && chase.unseen > hide ? { gas: 0, brake: car.speed > 0.5 ? 1 : 0, dir: input.dir, hand: car.speed <= 0.5 } : input, s, env, city)
    if (car.flat > 0) car.flat = max(0, car.flat - DT)
    chase.update(DT, car, s, env)
    tick?.(DT)
    chase.news.length = 0
    if (chase.hits) chase.hits.length = 0
    top = max(top, chase.heat)
    if (seen && !chase.seen) lost++
    seen = chase.seen
    if (chase.heat <= 0) return { end: 'escaped', t, lost, top }
    if (chase.busted) return { end: 'busted', t, lost, top }
    if ((car.damage ?? 0) >= 1) return { end: 'wrecked', t, lost, top }
  }
  return { end: 'running', t, lost, top }
}

// Many of them: { stars: { n, escaped (share), busted, wrecked, running, time (mean seconds to get away) } }
export function table(list, n, options) {
  const out = {}
  for (const stars of list) {
    const all = Array.from({ length: n }, (_, i) => getaway(stars, i + 1, options)), free = all.filter((r) => r.end === 'escaped')
    const share = (end) => all.filter((r) => r.end === end).length / n
    out[stars] = { escaped: share('escaped'), busted: share('busted'), wrecked: share('wrecked'), running: share('running'), time: free.length ? Math.round(free.reduce((a, r) => a + r.t, 0) / free.length) : 0 }
  }
  return out
}

if (process.argv[1]?.endsWith('getaway.mjs')) {
  const n = Number(process.argv[2]) || 12, old = process.argv.includes('old'), hide = process.argv.includes('hide') ? 5 : 0
  let setup = null
  if (!old) try { setup = (await import('../public/search.js')).simulated } catch {}
  console.table(table(process.argv.find((a) => /^\d(,\d)+$/.test(a))?.split(',').map(Number) ?? [1, 2, 3, 4, 6, 8], n, { setup, hide }))
}
