import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../public/geo.js'
import { City, Traffic, Pursuit, makeCar, drive, recover, street, along, TILE, flags, trafficLength } from '../public/roam.js'
import { spec, stock } from '../public/model.js'
import { manifest, load } from './tiles.mjs'

const proj = projection(manifest.projection)
const centre = proj.forward(-26.2044, 28.0456) // Johannesburg CBD
const tx = Math.floor(centre[0] / TILE), ty = Math.floor(centre[1] / TILE)
const city = new City()
load(city, tx, ty, 2)
const s = street(spec(stock)), env = { grip: 1, dt: 1 / 120 }

test('projection matches the importer to a millimetre and inverts', () => {
  for (const [lat, lon, x, y] of manifest.control) {
    const p = proj.forward(lat, lon)
    assert.ok(Math.hypot(p[0] - x, p[1] - y) < 0.001, `${lat},${lon} off by ${Math.hypot(p[0] - x, p[1] - y)}`)
    const g = proj.inverse(x, y)
    assert.ok(Math.abs(g[0] - lat) < 1e-8 && Math.abs(g[1] - lon) < 1e-8)
  }
  // One degree of latitude near Johannesburg is about 110.8 km on the ellipsoid.
  const d = proj.forward(-26.5, 28)[1] - proj.forward(-25.5, 28)[1]
  assert.ok(Math.abs(Math.abs(d) - 110790) < 60, String(d))
})

test('central Johannesburg loads as a connected, named street grid', () => {
  assert.ok(city.edges.size > 1500 && city.nodes.size > 800)
  const names = new Set([...city.edges].map((e) => e.name))
  for (const name of ['R24 Commissioner Street', 'Fox Street', 'Rissik Street']) assert.ok(names.has(name), name)
  const road = city.nearestRoad(centre[0], -centre[1], 120)
  assert.ok(road && road.d < 120)
  // Pieces cut at tile borders share a node, so routes cross tiles.
  const a = city.nearestNode(centre[0] - 900, -centre[1] + 700), b = city.nearestNode(centre[0] + 900, -centre[1] - 700)
  const path = city.route(a, b, 20000)
  assert.ok(path && path.length > 8)
  const length = path.reduce((t, p) => t + p.e.len, 0)
  assert.ok(length > 2200 && length < 6000, String(length))
  assert.ok(new Set(path.map((p) => p.e.tile.id)).size > 2)
})

test('the car accelerates, steers, brakes and never ends up inside a building', () => {
  const start = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.len > 60 && e.kind < 8)
  const c = makeCar(start.x, start.z, start.h)
  for (let i = 0; i < 360; i++) drive(c, { gas: 1, dir: 0 }, s, env, city)
  assert.ok(c.speed > 12, String(c.speed))
  const v = c.speed
  for (let i = 0; i < 120; i++) drive(c, { brake: 1, dir: 0 }, s, env, city)
  assert.ok(c.speed < v - 8)
  // Full throttle with wild steering through the grid for a minute.
  let hits = 0
  for (let i = 0; i < 120 * 60; i++) {
    drive(c, { gas: 1, dir: Math.sin(i / 170) > 0.3 ? 1 : Math.sin(i / 90) < -0.5 ? -1 : 0, boost: i % 900 < 300 }, s, env, city)
    if (c.impact > 1) hits++
    assert.ok(Number.isFinite(c.x + c.z + c.h + c.vx + c.vz))
    if (i % 12 === 0) assert.equal(city.inBuilding(c.x, c.z), null, `inside a building at step ${i}`)
  }
  assert.ok(hits > 0 && c.damage > 0)
  assert.ok(recover(c, city) && city.offRoad(c.x, c.z) === 0)
})

test('a head-on wall strike stops the car outside the footprint', () => {
  const b = [...city.tiles.values()].flatMap((t) => t.buildings).find((b) => b.pts.length >= 8 && b.h > 8)
  let cx = 0, cz = 0
  for (let i = 0; i < b.pts.length; i += 2) { cx += b.pts[i] / (b.pts.length / 2); cz += b.pts[i + 1] / (b.pts.length / 2) }
  const road = city.nearestRoad(cx, cz, 150)
  const c = makeCar(road.x, road.z, Math.atan2(cx - road.x, -(cz - road.z)))
  let worst = 0
  for (let i = 0; i < 120 * 8; i++) {
    drive(c, { gas: 1, dir: 0 }, s, env, city)
    worst = Math.max(worst, c.impact)
    assert.equal(city.inBuilding(c.x, c.z), null)
  }
  assert.ok(worst > 3 || Math.hypot(c.x - cx, c.z - cz) > 3)
})

test('traffic follows the streets, keeps left and survives knocks', () => {
  const traffic = new Traffic(city, 1500)
  const player = makeCar(centre[0], -centre[1], 0)
  for (let i = 0; i < 60; i++) traffic.update(1 / 20, player, env)
  assert.equal(traffic.n, 1500)
  let left = 0, twoWay = 0, moving = 0
  for (let step = 0; step < 20 * 45; step++) traffic.update(1 / 20, player, env)
  for (let i = 0; i < traffic.n; i++) {
    assert.ok(Number.isFinite(traffic.x[i] + traffic.z[i] + traffic.h[i] + traffic.v[i]))
    const e = traffic.edge[i]
    if (!e) continue
    if (traffic.v[i] > 1) moving++
    const p = along(e, traffic.s[i]), h = traffic.dir[i] > 0 ? p.h : p.h + Math.PI
    const side = (traffic.x[i] - p.x) * Math.cos(h) + (traffic.z[i] - p.z) * Math.sin(h) // positive = right of travel
    assert.ok(Math.hypot(traffic.x[i] - p.x, traffic.z[i] - p.z) <= e.width / 2 + 0.5)
    if (!(e.flags & flags.oneway)) { twoWay++; if (side < 0) left++ }
    else assert.equal(traffic.dir[i], 1)
  }
  // Just under 1 % are swinging through a turn at any moment, and cross the middle doing it.
  assert.ok(twoWay > 100 && left >= twoWay * 0.98, `${left}/${twoWay}`)
  assert.ok(moving > traffic.n * 0.3, String(moving))
  // Park the player in a lane: nobody drives through, and a struck car is thrown clear.
  const lane = traffic.edge.find((e, i) => e && traffic.v[i] > 6 && i < traffic.n), i = traffic.edge.indexOf(lane)
  // Nose to nose, just touching (impacts.js: the cars are boxes, the player's 4.5 m long).
  const gap = 2.25 + trafficLength[traffic.kind[i]] / 2 - 0.2
  const c = makeCar(traffic.x[i] + Math.sin(traffic.h[i]) * gap, traffic.z[i] - Math.cos(traffic.h[i]) * gap, traffic.h[i] + Math.PI)
  c.vx = Math.sin(c.h) * 25; c.vz = -Math.cos(c.h) * 25
  const hit = traffic.contact(c)
  assert.ok(hit > 10 && traffic.state[traffic.struck] === 1 && c.damage > 0)
})

test('heat brings units that close in, hold a stopped car and give up when it is out of sight', () => {
  const chase = new Pursuit(city)
  const road = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8)
  const player = makeCar(road.x, road.z, road.h)
  chase.raise(2)
  let closest = Infinity
  for (let i = 0; i < 120 * 90 && !chase.busted; i++) {
    chase.update(env.dt, player, s, env)
    for (const u of chase.units) closest = Math.min(closest, Math.hypot(u.car.x - player.x, u.car.z - player.z))
  }
  assert.equal(chase.units.filter((u) => !u.firm).length, 2)
  assert.ok(chase.busted, 'closest approach ' + closest.toFixed(1))
  // Far away and unseen, the heat decays to nothing.
  chase.busted = false
  chase.held = 0
  for (const u of chase.units) { u.car.x += 4000; u.car.z += 4000 }
  chase.unseen = 5 // lost for a while, so no reinforcements are sent
  for (let i = 0; i < 120 * 40; i++) chase.update(env.dt, player, s, env)
  assert.equal(chase.heat, 0)
  assert.equal(chase.escaped, 1)
})

test('private security joins a chase: recovery after a taken car, armed response in the suburbs', () => {
  const home = city.nearestRoad(centre[0], -centre[1], 600, (e) => e.kind === 6 && e.len > 60)
  const main = city.nearestRoad(centre[0], -centre[1], 600, (e) => e.kind <= 4 && e.len > 60)
  assert.ok(home && main)
  const run = (road, heat, taken, seconds = 20) => {
    const chase = new Pursuit(city, 5)
    const player = makeCar(road.x, road.z, road.h)
    chase.taken = taken
    chase.raise(heat)
    const news = []
    for (let i = 0; i < 120 * seconds; i++) {
      chase.update(env.dt, player, s, env)
      chase.unseen = 0
      chase.held = 0
      news.push(...chase.news)
      chase.news.length = 0
    }
    return { chase, news }
  }
  // One star on a main road in an ordinary car: police only.
  let r = run(main, 1, false)
  assert.equal(r.chase.units.filter((u) => u.firm).length, 0)
  // The same in a taken car: one recovery car, a yellow bakkie, beside the police unit.
  r = run(main, 1, true)
  const rec = r.chase.units.filter((u) => u.firm === 'recovery')
  assert.equal(rec.length, 1)
  assert.deepEqual([rec[0].vehicle, rec[0].paint, rec[0].role, rec[0].kind], [3, 1, 0, 'recovery'])
  assert.equal(r.news.filter((n) => n === 'recovery').length, 1)
  assert.ok(r.chase.units.some((u) => !u.firm), 'police still come')
  // One star in a suburb is not enough for armed response; two are.
  assert.equal(run(home, 1, false).chase.units.filter((u) => u.firm).length, 0)
  r = run(home, 2, false)
  const resp = r.chase.units.filter((u) => u.firm === 'response')
  assert.equal(resp.length, 1)
  assert.deepEqual([resp[0].vehicle, resp[0].paint, resp[0].kind], [3, 7, 'response'])
  assert.ok(r.news.includes('armed-response'))
  assert.equal(r.chase.units.filter((u) => !u.firm && u.role !== 3).length, 2, 'the police count is unchanged')
  // The hit squad of a job (a civil pursuit) never calls a firm.
  const squad = new Pursuit(city, 5, { civil: true })
  squad.taken = true
  squad.raise(3)
  const p = makeCar(home.x, home.z, home.h)
  for (let i = 0; i < 120 * 12; i++) { squad.update(env.dt, p, s, env); squad.unseen = 0; squad.held = 0 }
  assert.equal(squad.units.filter((u) => u.firm).length, 0)
})

test('a road tunnel roof is cover for the air unit and stops nothing on the street', () => {
  // One straight street under a tunnel roof, in a city of its own so nothing else is near.
  const tunnelCity = new City()
  const tile = tunnelCity.add(0, 0, {
    r: [[1, -1, flags.tunnel, 70, 2, 0, 50, [100, 2500, 4500, 2500]]],
    n: ['Tunnel Street'],
  })
  assert.ok(tile.buildings.some((b) => b.made === 'tunnel' && b.base > 2.5))
  const mid = along([...tunnelCity.edges][0], 200, {})
  const out = tunnelCity.surface(mid.x, mid.z, Infinity, {})
  // The street under it is the surface; the roof is only cover, a little over four metres up.
  assert.ok(Math.abs(out.y - out.ground) < 0.001)
  assert.ok(out.cover > out.y + 3.5 && out.cover < out.y + 5.5, String(out.cover - out.y))
  assert.equal(tunnelCity.inBuilding(mid.x, mid.z), null, 'a tunnel is not a building to run into')
  // The air unit, on station above, cannot see a car under the roof.
  const chase = new Pursuit(tunnelCity, 4)
  const player = makeCar(mid.x, mid.z, mid.h)
  player.y = out.y
  chase.raise(5)
  for (let i = 0; i < 120 * 6; i++) { chase.update(env.dt, player, s, env); chase.unseen = 0; chase.held = 0 }
  assert.ok(chase.air.on, 'heat five brings the air unit')
  assert.ok(Math.hypot(player.x - chase.air.x, player.z - chase.air.z) < 170, 'the unit is overhead')
  assert.equal(chase.air.sees, false, 'the tunnel roof hides the car')
})

// ---- stars, the force at each star, and Task Force Ndlovu ----

// Places on main roads away from bridges and tunnels, with a car on each heading along the street.
function* streets() {
  for (const e of city.edges) {
    if (e.kind > 4 || e.len < 60 || e.flags & (flags.bridge | flags.tunnel | flags.link | flags.roundabout) || e.width < 6) continue
    const p = along(e, 20, {})
    if (!p.lift) yield { e, car: makeCar(p.x, p.z, p.h) }
  }
}

test('stars climb with time in sight, each slower than the last; offences alone stop at five', () => {
  const { CLIMB, TOP } = chaseRules
  assert.equal(TOP, 8)
  for (let i = 2; i < CLIMB.length; i++) assert.ok(CLIMB[i] > CLIMB[i - 1], 'each star takes longer than the one before')
  const chase = new Pursuit(city, 7)
  const road = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8)
  const player = makeCar(road.x, road.z, road.h)
  player.speed = 20 // fleeing, as far as the police can tell; the car itself stays put
  chase.raise(1)
  const news = []
  let watched = 0, at2 = null
  for (let i = 0; i < 120 * 150 && floor(chase.heat) < 3; i++) {
    chase.update(env.dt, player, s, env)
    chase.held = 0
    chase.unseen = 0 // no cooling off: this measures the climb
    player.vx = player.vz = 0 // and the player never rams anyone, which would push the meter
    if (chase.seen) watched += env.dt
    if (at2 === null && floor(chase.heat) >= 2) at2 = watched
    news.push(...chase.news)
    chase.news.length = 0
  }
  // The meter runs back a little whenever the units lose sight, so it can take a few seconds more, never less.
  assert.ok(at2 !== null && at2 > CLIMB[1] - 0.1 && at2 < CLIMB[1] + 8, 'the second star after ' + CLIMB[1] + ' s in sight, got ' + at2)
  assert.equal(floor(chase.heat), 3, 'and the third after ' + CLIMB[2] + ' s more; in sight ' + watched.toFixed(1) + ' s')
  assert.ok(watched > CLIMB[1] + CLIMB[2] - 0.1, String(watched))
  assert.ok(news.includes('star') && news.includes('escalate'))
  // An offence takes a chase no higher than five; above that it pushes the meter.
  chase.heat = 5
  chase.meter = 0
  chase.raise(1)
  assert.equal(chase.heat, 5)
  assert.ok(chase.meter > 0.15)
  // Out of sight, a chase at seven loses its stars more slowly than one at two.
  const cool = (heat) => {
    const c = new Pursuit(city, 3)
    c.heat = heat + 0.99 // a whole star to lose
    c.unseen = 30
    let t = 0
    while (floor(c.heat) >= heat && t < 60) { c.update(env.dt, player, s, env); c.unseen = 30; t += env.dt }
    return t
  }
  assert.ok(cool(7) > cool(2) * 1.5)
})

const floor = Math.floor
const chaseRules = await import('../public/roam.js')

test('the force grows with the stars: Kestrels, Tactical, Rhinos, and the army at eight', () => {
  const kinds = (heat, seconds = 12) => {
    const chase = new Pursuit(city, 21)
    const road = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8)
    const player = makeCar(road.x, road.z, road.h)
    chase.heat = heat
    const news = []
    for (let i = 0; i < 120 * seconds; i++) {
      chase.update(env.dt, player, s, env)
      chase.unseen = 0
      chase.held = 0
      news.push(...chase.news)
      chase.news.length = 0
    }
    const count = {}
    for (const u of chase.units) if (u.role !== 3 && !u.firm) count[u.kind] = (count[u.kind] ?? 0) + 1
    return { chase, count, news }
  }
  let r = kinds(3)
  assert.equal(r.count.kestrel, 1)
  assert.ok(r.news.includes('kestrel'))
  r = kinds(4)
  assert.equal(r.count.tactical, 1)
  r = kinds(6)
  assert.ok(r.count.rhino >= 1 && r.news.includes('rhino'))
  assert.ok(r.chase.units.every((u) => u.kind), 'every unit says what it is')
  r = kinds(8)
  assert.ok(r.count.military >= 2, JSON.stringify(r.count))
  assert.ok(r.chase.air.on && r.chase.air.military, 'the army helicopter is up')
  assert.ok(r.news.includes('military-air'))
  for (const u of r.chase.units.filter((u) => u.kind === 'military')) assert.equal(u.role, 2)
  // Reaching seven and eight is announced once each.
  const chase = new Pursuit(city, 2)
  chase.raise(6, 8)
  chase.raise(1, 8)
  chase.raise(1, 8)
  assert.deepEqual(chase.news.filter((n) => n === 'closure' || n === 'military'), ['closure', 'military'])
})

test('an army roadblock cannot be shoved open; an ordinary one can', () => {
  const ram = (heat) => {
    let chase, player
    for (const place of streets()) {
      chase = new Pursuit(city, 4)
      chase.heat = heat
      player = place.car
      player.speed = 20
      if (chase.roadblock(player)) break
      chase = null
    }
    assert.ok(chase, 'a roadblock fits on some main road')
    const u = chase.units.find((u) => u.role === 3)
    // Drive the player square into the side of the first parked vehicle at 20 m/s.
    const nx = Math.sin(chase.block.h), nz = -Math.cos(chase.block.h)
    player.x = u.car.x - nx * 2.2; player.z = u.car.z - nz * 2.2; player.y = u.car.y
    player.vx = nx * 20; player.vz = nz * 20
    const before = [u.car.x, u.car.z, u.car.vx, u.car.vz]
    chase.news.length = 0
    chase.shoulder(u, player, u.car.x, u.car.z, 2.5, u.heavy)
    return { u, before, player, news: chase.news.slice(), block: chase.block }
  }
  const army = ram(8)
  assert.equal(army.u.kind, 'military')
  assert.ok(army.u.hard && army.block.hard)
  assert.deepEqual([army.u.car.x, army.u.car.z, army.u.car.vx, army.u.car.vz], army.before, 'armour does not move')
  assert.ok(army.player.vx * Math.sin(army.block.h) + army.player.vz * -Math.cos(army.block.h) < 0, 'the car bounces back')
  assert.ok(!army.news.includes('rammed-block'))
  const kss = ram(4)
  assert.equal(kss.u.kind, 'block')
  assert.ok(!kss.u.hard)
  assert.ok(kss.news.includes('rammed-block'))
  assert.ok(Math.hypot(kss.u.car.vx, kss.u.car.vz) > 1, 'a police car is shoved')
})

test('from six stars a Kestrel throws a stinger that covers most of the street ahead and shreds tyres', () => {
  let chase, player
  for (const place of streets()) {
    chase = new Pursuit(city, 6)
    chase.heat = 6
    player = place.car
    player.speed = 25
    if (chase.lay(player)) break
    chase = null
  }
  assert.ok(chase && chase.stinger && chase.news.includes('stinger'))
  const g = chase.stinger, w = city.nearestRoad(g.x, g.z, 12).e.width
  assert.ok(g.half * 2 > w * 0.5 && g.half * 2 < w * 0.8, 'one side stays clear')
  const d = Math.hypot(g.x - player.x, g.z - player.z)
  assert.ok(d > 90 && d < 160, String(d))
  // Put the player on the strip: tyres gone.
  player.x = g.x; player.z = g.z; player.y = g.y
  chase.news.length = 0
  chase.update(env.dt, player, s, env)
  assert.equal(player.flat, 26)
  assert.ok(chase.news.includes('spiked'))
})

test('armour takes its share off rams and knocks, caps the police at the player top speed, and a hidden car is unseen', () => {
  const road = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8)
  // A ram by a unit, with and without plating (model.js spec.armour 0.5 for 'Armoured').
  const rammed = (armour) => {
    const chase = new Pursuit(city, 9)
    chase.armour = armour
    const player = makeCar(road.x, road.z, road.h), u = { car: makeCar(road.x, road.z, road.h), heavy: 1 }
    player.vx = 18; u.car.vx = -6
    chase.shoulder(u, player, u.car.x + 0.5, u.car.z, 2.9, 1)
    return player.damage
  }
  const bare = rammed(0), plated = rammed(0.5)
  assert.ok(bare > 0, 'a hard ram damages the car')
  assert.ok(Math.abs(plated - bare * 0.5) < 1e-9, `armour halves the damage: ${bare} -> ${plated}`)
  // A knock from traffic: contact() takes the same share off.
  const knock = (armour) => {
    const t = new Traffic(city, 1)
    const e = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8 && e.len > 40).e
    t.n = 1; t.place(0, e, 1, e.len / 2); t.kind[0] = 0
    // Into the back of it at 18 m/s.
    const h = t.h[0], gap = 2.25 + trafficLength[0] / 2 - 0.2, c = makeCar(t.x[0] - Math.sin(h) * gap, t.z[0] + Math.cos(h) * gap, h)
    c.y = t.y[0]; c.vx = Math.sin(h) * 18; c.vz = -Math.cos(h) * 18
    t.contact(c, 1, armour)
    return c.damage
  }
  const k0 = knock(0), k5 = knock(0.5)
  assert.ok(k0 > 0 && Math.abs(k5 - k0 * 0.5) < 1e-9, `traffic knock ${k0} -> ${k5}`)
  // Units drive on spec.base when it is given: an armoured car's weight must not slow them.
  const armoured = street(spec({ ...stock, armour: 2 }))
  armoured.base = s
  const run = (sp) => {
    const chase = new Pursuit(city, 3)
    const player = makeCar(road.x, road.z, road.h)
    chase.raise(2)
    let far = 0
    for (let i = 0; i < 120 * 20; i++) { chase.update(env.dt, player, sp, env); for (const u of chase.units) far = Math.max(far, u.car.speed) }
    return far
  }
  // Units drive on spec.base (no armour weight of their own), but no unit's top speed exceeds
  // the player car's own top speed as driven: plating lowers the ceiling for both.
  assert.ok(run(armoured) <= armoured.top * 1.02 && run(s) <= s.top * 1.02, 'units capped at the player car top speed')
  assert.ok(run(armoured) < run(s), 'the armoured car lowers the police ceiling too')
  // Hidden (laid low in a hideout): no unit further than 45 m and no air unit sees the car.
  const chase = new Pursuit(city, 4)
  const player = makeCar(road.x, road.z, road.h)
  chase.raise(3)
  for (let i = 0; i < 120 * 3; i++) chase.update(env.dt, player, s, env)
  player.hidden = true
  for (const u of chase.units) { u.car.x = player.x + 120; u.car.z = player.z; u.car.vx = u.car.vz = 0 }
  chase.update(env.dt, player, s, env)
  assert.equal(chase.seen, false, 'hidden from units 120 m away')
  assert.equal(chase.air.sees, false)
  // The docket's roadblock factor scales the next interval.
  assert.equal(new Pursuit(city).blockScale, 1)
})

test('a convoy ploughing through shoves a car onto the verge, where it waits and then pulls back on', () => {
  const t = new Traffic(city, 1)
  const e = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8 && e.len > 120 && !(e.flags & 1)).e
  t.n = 1; t.place(0, e, 1, 20); t.kind[0] = 0; t.v[0] = 12
  const h0 = t.h[0], lane = t.off[0]
  t.plough = {
    plough: { x: t.x[0], z: t.z[0], h: h0, width: 3.4, reach: 45 },
    // Its spot on the verge: six metres to its left.
    shove: (x, z) => ({ x: x - Math.cos(h0) * 6, z: z - Math.sin(h0) * 6 }),
  }
  const player = makeCar(t.x[0] + Math.cos(h0) * 30, t.z[0] + Math.sin(h0) * 30, h0)
  const step = (s) => { for (let k = 0; k < s * 20; k++) t.update(1 / 20, player, { dt: 1 / 20 }) }
  step(1.2)
  t.plough = null
  assert.equal(t.ploughed, 1, 'shoved once, not again while on the verge')
  assert.ok(t.off[0] > e.width / 2 + 1.5, `on the verge within about a second: ${t.off[0].toFixed(2)} (lane ${lane.toFixed(2)})`)
  assert.ok(t.v[0] < 8, 'braking to a stop: ' + t.v[0].toFixed(1))
  step(8)
  assert.ok(t.verge[0] <= 0 && t.off[0] < e.width / 2, `back in its lane: ${t.off[0].toFixed(2)}`)
})

test('crashes are box against box: a T-bone into a door wrecks a traffic car, and rams wreck a unit', () => {
  const t = new Traffic(city, 1)
  const e = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8 && e.len > 60).e
  t.n = 1; t.place(0, e, 1, e.len / 2); t.kind[0] = 0; t.v[0] = 0
  // The player at 60 km/h, nose into the traffic car's right-hand door.
  const h = t.h[0], rx = Math.cos(h), rz = Math.sin(h), gap = 2.25 + 0.88 - 0.15
  const c = makeCar(t.x[0] + rx * gap, t.z[0] + rz * gap, h - Math.PI / 2)
  c.vx = -rx * 16.7; c.vz = -rz * 16.7
  const rel = t.contact(c)
  assert.ok(rel > 15 && t.lastHit.kind === 't-bone' && t.lastHit.striker === 'a', `${rel} ${t.lastHit?.kind} ${t.lastHit?.striker}`)
  assert.ok(t.wrecked[0] === 1 && t.harm[0] >= 1 && t.state[0] === 1, 'the struck car is wrecked')
  assert.ok(c.damage > 0 && c.damage < 0.25, 'the bonnet takes far less: ' + c.damage.toFixed(3))
  assert.ok(t.dents[0]?.right > 0.5 && c.dents?.front > 0, 'dented where each was struck')
  // A patrol car rammed side-on three times is wrecked and says so.
  const chase = new Pursuit(city, 9)
  const u = { car: makeCar(0, 0, 0), kind: 'patrol', role: 0 }
  chase.units.push(u)
  let n = 0
  for (; n < 6 && u.car.damage < 1; n++) {
    const p = makeCar(u.car.x - (2.25 + 0.95 - 0.15), u.car.z, Math.PI / 2) // facing east, into its left door
    p.vx = 13.9; p.speed = 13.9 // 50 km/h
    u.car.vx = u.car.vz = u.car.w = 0
    chase.crash(u, p)
  }
  assert.ok(n >= 2 && n <= 4 && u.car.damage >= 1, `wrecked after ${n} rams`)
  assert.ok(chase.news.includes('unit-wrecked') && chase.news.includes('rammed-unit'))
  // Rammed in the door by a unit hurts the player more than meeting it nose to nose.
  const struck = (side) => {
    // The player stands still facing south. side: the unit, east of it, drives west into its left door;
    // else the unit, south of it, drives north into its nose.
    const q = new Pursuit(city, 3), p = makeCar(0, 0, Math.PI)
    const v = side
      ? { car: makeCar(2.4 + 0.95 - 0.15, 0, -Math.PI / 2), kind: 'patrol', role: 0 }
      : { car: makeCar(0, 2.4 + 2.25 - 0.15, 0), kind: 'patrol', role: 0 }
    v.car.vx = side ? -13.9 : 0; v.car.vz = side ? 0 : -13.9
    const r = q.crash(v, p)
    assert.equal(r.kind, side ? 't-bone' : 'head-on')
    return p.damage
  }
  // A door is 0.4 as stiff as a bonnet (impacts.js STIFF), so it takes 2.5/3.5 of the energy where a nose takes half.
  assert.ok(struck(true) > struck(false) * 1.35, `door ${struck(true).toFixed(3)} against nose ${struck(false).toFixed(3)}`)
})

test('drivers indicate before they move over, a dawdler is passed, and a crash stands in its lane', () => {
  const t = new Traffic(city, 4, 2)
  const e = [...city.edges.values()].find((e) => !e.dead && t.lanes(e) >= 2 && e.len > 320 && e.kind >= 2 && e.kind <= 5 && e.speed > 12)
  assert.ok(e, 'a street with two lanes each way')
  const plain = { type: 'ordinary', pace: 1, signal: { lead: 1.2, chance: 1 }, swing: 1, headway: 1.2, weave: 0, risk: 0, rate: 1.3, phase: 0.3 }
  t.n = 2; t.target = 2
  for (const [i, s] of [[0, 20], [1, 42]]) {
    t.place(i, e, 1, s, undefined, undefined, 1)
    t.kind[i] = 0; t.lane[i] = 1; t.off[i] = t.offset(e, 1); t.pose(i)
    t.drv[i] = { ...plain, pace: i ? 0.3 : 1, type: i ? 'dawdler' : 'ordinary' }
    t.pace[i] = t.drv[i].pace
    t.v[i] = e.speed * t.pace[i]
  }
  const player = { x: t.x[0] + 300, z: t.z[0] + 300 }
  let lit = -1, moved = -1
  for (let k = 0; k < 60 && moved < 0; k++) {
    t.update(0.1, player)
    if (lit < 0 && t.sig[0]) { lit = k; assert.equal(t.lane[0], 1, 'the indicator goes on before the car moves') }
    if (t.lane[0] !== 1) moved = k
  }
  assert.ok(lit >= 0 && moved > lit, `indicated at step ${lit}, moved at ${moved}`)
  assert.equal(t.sig[0], t.lane[0] < 1 ? 1 : -1, 'towards the centre line is right, towards the kerb left')
  // A crash: stopped where it was, with its hazards (crashed > 0), for a minute and a half or more.
  t.drv[1].risk = 1e9
  t.update(0.1, player)
  assert.ok(t.crashed[1] >= 80 && t.crashes === 1, String(t.crashed[1]))
  const at = [t.x[1], t.z[1]]
  for (let k = 0; k < 20; k++) t.update(0.1, player)
  if (!t.state[1]) assert.ok(t.v[1] === 0 && Math.hypot(t.x[1] - at[0], t.z[1] - at[1]) < 0.01)
})
