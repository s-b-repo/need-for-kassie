// Hideouts (hideouts.js), the people at the robots (robots.js) and the blue-light convoy (bluelights.js),
// against the shipped map pack.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projection } from '../public/geo.js'
import { City, TILE } from '../public/roam.js'
import { HIDEOUTS, createHideouts, coolChase, RADIUS, SETTLE, BURN, COOL } from '../public/hideouts.js'
import { createRobots, personAt, KINDS, SIGNS, ITEMS, WAIT, STAY } from '../public/robots.js'
import { createBlueLights, BEHIND, GAP, SPEED } from '../public/bluelights.js'
import { manifest, load } from './tiles.mjs'

const proj = projection(manifest.projection)
const world = (lat, lon) => proj.world(lat, lon)
const cityAt = (lat, lon, r = 1) => {
  const [x, z] = world(lat, lon)
  const city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), r)
  return { city, x, z }
}
const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Telkom|Shell|Engen|Sasol|BP|Caltex|Total|Tiger Wheel|Supa ?Quick|Kwik ?Fit|BestDrive|Goldwagen|Bosch|Midas|ANC|DA|EFF|IFP|Minister of [A-Z])\b/

test('every hideout is a mapped place in Gauteng, on a driveway the car can reach, and named by suburb only', () => {
  const [w, s, e, n] = manifest.bounds
  const ids = new Set()
  for (const h of HIDEOUTS) {
    assert.ok(!ids.has(h.id), h.id)
    ids.add(h.id)
    const [lat, lon] = h.at
    assert.ok(lon > w && lon < e && lat > s && lat < n, h.id)
    assert.ok(['Workshop', 'Parkade', 'Underground parking'].includes(h.kind), h.id)
    assert.doesNotMatch(h.place + h.kind, BANNED)
    const { city, x, z } = cityAt(lat, lon)
    const r = city.nearestRoad(x, z, 60, (e) => !e.dead && e.kind < 10)
    assert.ok(r && r.d < 6, `${h.id} is ${r ? r.d.toFixed(1) + ' m' : 'far'} from a road`)
  }
  // Spread out: no two within a kilometre.
  const spots = createHideouts(world).spots
  for (const a of spots) for (const b of spots) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 1000, a.id + ' ' + b.id)
  assert.ok(spots.length >= 15)
})

test('laying low: stop unseen for a few seconds; going in watched burns the spot', () => {
  const hide = createHideouts(world)
  const spot = hide.spots.find((s) => s.id === 'hillbrow')
  const car = { x: spot.x + 4, z: spot.z, speed: 0 }
  const names = []
  let r
  for (let t = 0; t < SETTLE + 0.5; t += 0.1) { r = hide.frame(0.1, car, { seen: false, heat: 3 }); names.push(...r.news.map((n) => n.name)) }
  assert.ok(names.includes('hideout-near') && names.includes('hideout-in'))
  assert.equal(r.state, 'laying')
  assert.equal(r.cool, COOL)
  assert.equal(r.repair, 0, 'a parkade does not fix cars')
  // The chase cools faster while laid low.
  const chase = { heat: 3.9, unseen: 0 }
  coolChase(chase, 1)
  assert.ok(chase.heat < 3.9 && chase.unseen > 8 + 3, 'cooling starts at once')
  const cold = { heat: 0.3, unseen: 0 }
  coolChase(cold, 1)
  assert.equal(cold.heat, 0.3, 'nothing to cool under one star')
  // Clear once the heat is gone.
  r = hide.frame(0.1, car, { seen: false, heat: 0 })
  assert.ok(r.news.some((n) => n.name === 'hideout-clear'))
  // A workshop patches the car up.
  const shop = hide.spots.find((s) => s.kind === 'Workshop')
  const c2 = { x: shop.x, z: shop.z, speed: 0 }
  for (let t = 0; t < SETTLE + 0.5; t += 0.1) r = hide.frame(0.1, c2, { seen: false, heat: 0 })
  assert.ok(r.laying && r.repair > 0)
  // Pulling in with a unit watching burns it; it cannot be used until BURN seconds have passed.
  const watched = createHideouts(world)
  const s3 = watched.spots.find((s) => s.id === 'newtown')
  const c3 = { x: s3.x + 30, z: s3.z, speed: 5 }
  watched.frame(0.1, c3, { seen: true, heat: 2 })
  c3.x = s3.x; c3.speed = 2
  r = watched.frame(0.1, c3, { seen: true, heat: 2 })
  assert.ok(r.news.some((n) => n.name === 'hideout-burnt'))
  assert.ok(watched.burnt('newtown') > BURN - 1)
  for (let t = 0; t < 20; t += 0.1) r = watched.frame(0.1, { ...c3, speed: 0 }, { seen: false, heat: 2 })
  assert.equal(r.state, 'burnt')
  for (let t = 0; t < BURN; t += 0.25) watched.frame(0.25, { x: 0, z: 0, speed: 0 }, {})
  assert.equal(watched.burnt('newtown'), 0)
  assert.ok(RADIUS > 10)
})

// A signal junction in the Johannesburg CBD, and one known for smash-and-grabs if the test needs it.
function junction(hot = null) {
  const { city } = cityAt(-26.2044, 28.0456, 2)
  const nodes = [...city.nodes.values()].filter((n) => n.signal && n.edges.length >= 3 && (hot === null || personAt(n.key).hotspot === hot))
  assert.ok(nodes.length > 0, 'the CBD has signal junctions')
  return { city, node: nodes[0] }
}

test('every robot has someone working it, the same person every time, and they come to the window', () => {
  assert.deepEqual(KINDS, ['asker', 'washer', 'vendor'])
  for (const line of [...SIGNS, ...ITEMS]) assert.doesNotMatch(line, BANNED)
  // The same junction, the same person; across many junctions, all three kinds.
  const seen = new Set()
  for (let k = 0; k < 400; k++) {
    const p = personAt(k * 7919)
    assert.deepEqual(p, personAt(k * 7919))
    seen.add(p.kind)
    if (p.kind === 'asker') assert.ok(p.sign)
    if (p.kind === 'vendor') assert.ok(p.item)
  }
  assert.equal(seen.size, 3)
  const { city, node } = junction()
  const robots = createRobots(city)
  const e = node.edges[0], i = e.a === node.key ? 2 : e.pts.length - 4
  // Wait at the junction, facing it.
  const car = { x: node.x + (e.pts[i] - node.x) * 0.5, z: node.z + (e.pts[i + 1] - node.z) * 0.5, h: Math.atan2(node.x - e.pts[i], -(node.z - e.pts[i + 1])), speed: 0 }
  const news = []
  for (let t = 0; t < WAIT + 20; t += 0.1) news.push(...robots.frame(0.1, car, {}))
  const ask = news.find((n) => n.name === 'robot-ask')
  assert.ok(ask, 'someone came to the window: ' + news.map((n) => n.name).join(','))
  assert.equal(ask.kind, personAt(node.key).kind)
  assert.equal(robots.people.length, 1)
  const at = robots.asking ?? robots.people[0]
  assert.ok(Math.hypot(at.x - car.x, at.z - car.z) < 2.5, 'at the driver’s window')
  assert.ok(robots.asking)
  const g = robots.give()
  assert.ok(g.ok && g.amount > 0)
  assert.ok(robots.frame(0.1, car, {}).some((n) => n.name === 'robot-thanks'))
  assert.equal(robots.give().ok, false, 'nobody left at the window')
  assert.equal(robots.given, g.amount)
  // Drive off: they go back to the kerb.
  car.speed = 8
  for (let t = 0; t < 30; t += 0.1) robots.frame(0.1, car, {})
  assert.ok(robots.people.every((p) => p.state === 'kerb'))
  assert.ok(STAY > 5)
})

test('a smash-and-grab at night: good glass holds, plain glass loses some cash, driving off in time escapes it', () => {
  const { city, node } = junction(true)
  const e = node.edges[0], i = e.a === node.key ? 2 : e.pts.length - 4
  const at = () => ({ x: node.x + (e.pts[i] - node.x) * 0.5, z: node.z + (e.pts[i + 1] - node.z) * 0.5, h: 0, speed: 0 })
  const play = (glass, cash, leave = false) => {
    const robots = createRobots(city), car = at(), news = []
    for (let t = 0; t < WAIT + 6; t += 0.1) {
      if (leave && t > WAIT + 0.5) car.speed = 6
      news.push(...robots.frame(0.1, car, { night: 1, glass, cash, random: () => 0 }))
    }
    return news
  }
  const held = play(2, 5000)
  assert.ok(held.some((n) => n.name === 'robot-grab' && n.held))
  assert.ok(!held.some((n) => n.name === 'robot-grabbed'))
  const lost = play(0, 5000).find((n) => n.name === 'robot-grabbed')
  assert.ok(lost && lost.lost === 700, JSON.stringify(lost))
  assert.equal(play(0, 100).find((n) => n.name === 'robot-grabbed').lost, 100, 'never more than is in the wallet')
  assert.ok(play(0, 5000, true).some((n) => n.name === 'robot-grab-escaped'))
  // Never in daylight.
  const robots = createRobots(city), car = at(), day = []
  for (let t = 0; t < WAIT + 6; t += 0.1) day.push(...robots.frame(0.1, car, { night: 0, random: () => 0 }))
  assert.ok(!day.some((n) => n.name.startsWith('robot-grab')))
})

test('a minister’s convoy comes up from behind on a main road, keeps to the main roads and leaves', () => {
  // The M1 north of the CBD, or the nearest main road to it.
  const { city, x, z } = cityAt(-26.1700, 28.0450, 2)
  const r = city.nearestRoad(x, z, 800, (e) => e.kind <= 1 && e.len > BEHIND + 120 && !e.dead)
  assert.ok(r, 'a big road to try it on')
  const at = r.e.len * 0.8
  // Stand the player well along the edge, facing its way.
  const p = r.e.pts
  let k = 0
  while (k < r.e.cum.length - 2 && r.e.cum[k + 1] < at) k++
  const t = (at - r.e.cum[k]) / (r.e.cum[k + 1] - r.e.cum[k])
  const car = { x: p[2 * k] + (p[2 * k + 2] - p[2 * k]) * t, z: p[2 * k + 1] + (p[2 * k + 3] - p[2 * k + 1]) * t, h: Math.atan2(p[2 * k + 2] - p[2 * k], -(p[2 * k + 3] - p[2 * k + 1])), speed: 0 }
  const vip = createBlueLights(city, { random: () => 0 })
  assert.ok(vip.spawn(car), 'it can start behind the player')
  assert.equal(vip.cars.length, 0)
  const news = []
  let fastest = 0
  for (let s = 0; s < 4; s += 0.05) news.push(...vip.frame(0.05, car, 0).map((n) => n.name))
  assert.equal(vip.cars.length, 4)
  assert.deepEqual(vip.cars.map((c) => c.role), ['lead', 'escort', 'principal', 'escort'])
  const lead = vip.cars[0]
  assert.ok(Math.hypot(lead.x - car.x, lead.z - car.z) < BEHIND + 20)
  for (let i = 1; i < 4; i++) assert.ok(Math.abs(Math.hypot(vip.cars[i].x - vip.cars[i - 1].x, vip.cars[i].z - vip.cars[i - 1].z) - GAP) < 3, 'nose to tail')
  assert.ok(news.includes('vip-coming'))
  // The player is parked in its lane only if they happen to be; move them off the road and let it pass.
  car.x += Math.cos(car.h) * 30
  car.z += Math.sin(car.h) * 30
  for (let s = 0; s < 200 && vip.on; s += 0.05) {
    news.push(...vip.frame(0.05, car, 0).map((n) => n.name))
    if (!vip.on) break
    fastest = Math.max(fastest, vip.cars[0].speed)
    for (const c of vip.cars) {
      const on = city.nearestRoad(c.x, c.z, 12, (e) => e.kind <= 3)
      if (on) assert.ok(on.d < 6, 'on a main road')
    }
  }
  assert.ok(fastest > SPEED.main, 'well over the limit: ' + fastest)
  assert.ok(news.includes('vip-gone'), 'it leaves')
  assert.equal(vip.cars.length, 0)
})

test('getting in the convoy’s way is an offence, hitting it more so, and tucking in behind it is drafting', () => {
  const { city, x, z } = cityAt(-26.1700, 28.0450, 2)
  const r = city.nearestRoad(x, z, 800, (e) => e.kind <= 1 && e.len > BEHIND + 120 && !e.dead)
  const vip = createBlueLights(city, { random: () => 0 })
  const p = r.e.pts, k = p.length / 2 - 2
  const car = { x: p[2 * k], z: p[2 * k + 1], h: Math.atan2(p[2 * k + 2] - p[2 * k], -(p[2 * k + 3] - p[2 * k + 1])), speed: 0 }
  assert.ok(vip.spawn(car))
  // Sit in its lane, slowly, until it catches up and hoots, then calls it in.
  const news = []
  for (let s = 0; s < 40; s += 0.05) {
    news.push(...vip.frame(0.05, car, 0).map((n) => n.name))
    if (!vip.cars.length) continue
    const lead = vip.cars[0]
    // Keep just ahead of the lead car in its lane.
    car.x = lead.x + Math.sin(lead.h) * 12
    car.z = lead.z - Math.cos(lead.h) * 12
    car.h = lead.h
    car.speed = 5
    news.push(...vip.frame(0, car, 0).map((n) => n.name))
  }
  assert.ok(news.includes('vip-hoot'), news.join(','))
  assert.ok(news.includes('vip-obstructed'))
  // Contact with the principal's car.
  const principal = vip.cars.find((c) => c.role === 'principal')
  const hit = vip.contact(principal.x, principal.z, 15, 0)
  assert.equal(hit?.role, 'principal')
  assert.equal(vip.contact(principal.x, principal.z, 15, 0), null, 'one hit at a time')
  // Behind the last car at speed, same way: drafting.
  const tail = vip.cars[vip.cars.length - 1]
  const behind = { x: tail.x - Math.sin(tail.h) * 15, z: tail.z + Math.cos(tail.h) * 15, h: tail.h, speed: 30 }
  const d = vip.frame(0.05, behind, 0).map((n) => n.name)
  assert.ok(vip.draft && d.includes('vip-draft'))
})

test('a convoy can come up behind the player on a city street whose block is far shorter than the run-up', () => {
  // Commissioner Street in the Johannesburg CBD: one-way westbound, broken into short blocks at every junction.
  const { city, x, z } = cityAt(-26.20500, 28.04700, 2)
  const r = city.nearestRoad(x, z, 25, (e) => e.kind <= 3 && !e.dead)
  assert.ok(r && r.e.len < BEHIND / 2, 'a short block: ' + r?.e.len)
  // Facing the way the one-way runs.
  const h = r.h, car = { x: r.x, z: r.z, h, speed: 0 }
  const vip = createBlueLights(city, { random: () => 0 })
  assert.ok(vip.spawn(car), 'it walks back across the junctions to start far enough behind')
  vip.frame(0.05, car, 0)
  const lead = vip.cars[0], back = Math.hypot(lead.x - car.x, lead.z - car.z)
  assert.ok(back > BEHIND * 0.6 && back < BEHIND + 20, 'starts about BEHIND back: ' + back.toFixed(0))
  // Coming the player's way, on main roads the whole way up.
  assert.ok(Math.cos(lead.h - car.h) > 0.5, 'heading the way the player faces')
  for (let t = 0; t < 6; t += 0.05) {
    vip.frame(0.05, { ...car, x: car.x + Math.cos(h) * 40, z: car.z + Math.sin(h) * 40 }, 0)
    for (const c of vip.cars) {
      const on = city.nearestRoad(c.x, c.z, 12, (e) => e.kind <= 3)
      assert.ok(on && on.d < 6, 'on a main road')
    }
  }
})

test('the convoy does not wait: it runs a car in its way off the road, and pushes traffic onto the verge', () => {
  const { city, x, z } = cityAt(-26.1700, 28.0450, 2)
  const r = city.nearestRoad(x, z, 800, (e) => e.kind <= 1 && e.len > BEHIND + 120 && !e.dead)
  const vip = createBlueLights(city, { random: () => 0 })
  const p = r.e.pts, k = p.length / 2 - 2
  const car = { x: p[2 * k], z: p[2 * k + 1], h: Math.atan2(p[2 * k + 2] - p[2 * k], -(p[2 * k + 3] - p[2 * k + 1])), speed: 0 }
  assert.ok(vip.spawn(car))
  // Parked dead ahead of the lead car in its lane: it closes and shoves, it does not stop behind.
  let hit = null
  for (let s = 0; s < 60 && !hit; s += 0.05) {
    vip.frame(0.05, car, 0)
    if (!vip.cars.length) continue
    const lead = vip.cars[0]
    if (s < 1) Object.assign(car, { x: lead.x + Math.sin(lead.h) * 20, z: lead.z - Math.cos(lead.h) * 20, h: lead.h })
    // Bumper to bumper: about the length of a car between the centres.
    if (Math.hypot(lead.x - car.x, lead.z - car.z) < 4.4) hit = vip.contact(car.x, car.z, 0, 0)
  }
  assert.ok(hit?.shove, 'run off the road: ' + JSON.stringify(hit))
  assert.equal(hit.news.name, 'vip-shoved')
  const lead = vip.cars[0], [dvx, dvz] = hit.push
  const sideways = Math.cos(lead.h) * dvx + Math.sin(lead.h) * dvz
  assert.ok(sideways < -5, 'to the left kerb when dead ahead: ' + sideways.toFixed(1))
  assert.ok(hit.damage > 0 && hit.damage < 0.2 && hit.spin < 0)
  // Hitting the convoy from behind is still the player's offence.
  // (Once the one-contact pause after the shove is over: frames are capped at a quarter second.)
  for (let i = 0; i < 8; i++) vip.frame(0.25, { ...car, x: car.x + 50, z: car.z + 50 }, 0)
  const last = vip.cars[3]
  const ram = vip.contact(last.x - Math.sin(last.h) * 2, last.z + Math.cos(last.h) * 2, Math.sin(last.h) * (last.speed + 12), -Math.cos(last.h) * (last.speed + 12))
  assert.equal(ram?.news.name, 'vip-rammed')
  // Traffic ahead of the lead car is pushed off the carriageway; traffic behind it or well to the side is not.
  const L = vip.plough, ahead = { x: L.x + Math.sin(L.h) * 25, z: L.z - Math.cos(L.h) * 25 }
  const spot = vip.shove(ahead.x, ahead.z)
  assert.ok(spot, 'a car 25 m ahead is shoved')
  const road = city.nearestRoad(spot.x, spot.z, 30)
  assert.ok(Math.hypot(spot.x - ahead.x, spot.z - ahead.z) > 3, 'it is moved')
  const off = city.nearestRoad(ahead.x, ahead.z, 15)
  assert.ok(Math.hypot(spot.x - off.x, spot.z - off.z) >= off.e.width / 2 + 2, 'onto the verge, off the carriageway')
  assert.ok(road)
  assert.equal(vip.shove(L.x - Math.sin(L.h) * 10, L.z + Math.cos(L.h) * 10), null, 'not behind it')
  assert.equal(vip.shove(L.x + Math.cos(L.h) * 12, L.z + Math.sin(L.h) * 12), null, 'not well to the side')
})

test('a bad area for car crime (danger) makes a smash-and-grab likelier, and possible at junctions not known for it', () => {
  const grabbed = (hot, danger, r) => {
    const { city, node } = junction(hot)
    const e = node.edges[0], i = e.a === node.key ? 2 : e.pts.length - 4
    const robots = createRobots(city), car = { x: node.x + (e.pts[i] - node.x) * 0.5, z: node.z + (e.pts[i + 1] - node.z) * 0.5, h: 0, speed: 0 }
    const news = []
    for (let t = 0; t < WAIT + 6; t += 0.1) news.push(...robots.frame(0.1, car, { night: 1, glass: 0, cash: 1000, danger, random: () => r }))
    return news.some((n) => n.name === 'robot-grab')
  }
  assert.equal(grabbed(false, 0, 0), false, 'a quiet junction stays quiet in a safe area')
  assert.equal(grabbed(false, 1, 0), true, 'but not in a hotspot')
  assert.equal(grabbed(true, 0, 0.4), false)
  assert.equal(grabbed(true, 1, 0.4), true, 'a known junction in a hotspot is likelier')
})

test('bulletproof glass cannot hold a smash-and-grab through a window a crash already smashed', () => {
  const held = (open) => {
    const { city, node } = junction(true)
    const e = node.edges[0], i = e.a === node.key ? 2 : e.pts.length - 4
    const robots = createRobots(city), car = { x: node.x + (e.pts[i] - node.x) * 0.5, z: node.z + (e.pts[i + 1] - node.z) * 0.5, h: 0, speed: 0 }
    const news = []
    for (let t = 0; t < WAIT + 6; t += 0.1) news.push(...robots.frame(0.1, car, { night: 1, glass: 2, open, cash: 1000, danger: 1, random: () => 0 }))
    return news.find((n) => n.name === 'robot-grab')?.held
  }
  assert.equal(held(false), true)
  assert.equal(held(true), false)
})
