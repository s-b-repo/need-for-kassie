// One set of driving rules: what the player's tyres cannot do, nobody else's can either.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { drive, makeCar, street } from '../public/handling.js'
import { spec, stock, factory, drivable, tracks, car as sprintCar, pacer } from '../public/model.js'
import { createBlueLights, TYRES } from '../public/bluelights.js'
import { sample, steerOf } from '../public/meshcars.js'
const { hypot, abs, PI } = Math

// A quarter turn on full lock from v0: how far out it carried the car.
function corner(s, v0, k) {
  const c = makeCar(0, 0, 0)
  c.vz = -v0; c.speed = v0
  for (let t = 0; t < 10 && abs(c.h) < PI / 2; t += 1 / 120) drive(c, { gas: 0, brake: 0, dir: 1, ...k }, s, { dt: 1 / 120, grip: 1, assist: 1 }, null)
  return Math.max(abs(c.x), abs(c.z))
}
test('holding the throttle through a corner still turns every car, boost or not', () => {
  for (const i of drivable) {
    const s = street(spec({ ...stock, ...factory[i], vehicle: i }))
    for (const v of [12, 17, 25]) {
      const lift = corner(s, v, {}), full = corner(s, v, { gas: 1 }), boost = corner(s, v, { gas: 1, boost: true })
      assert.ok(full < lift * 2.5, `car ${i} at ${v} m/s: ${full.toFixed(0)} m on the throttle, ${lift.toFixed(0)} m off it`)
      assert.ok(full >= lift, 'lifting off is still the tighter line')
      assert.ok(boost < lift * 3, `car ${i} at ${v} m/s on boost: ${boost.toFixed(0)} m`)
    }
  }
})

test('the sprint rival is driven by the player’s car model, in its own car', () => {
  const slow = { ...factory[0] }, r = sprintCar(), q = sprintCar()
  for (let i = 0; i < 120 * 3; i++) { pacer(r, tracks[0], 1 / 120, 200, slow); pacer(q, tracks[0], 1 / 120, 200, factory[2]) }
  assert.ok(r.v <= spec(slow).top && q.v <= spec(factory[2]).top, 'no faster than its engine')
  assert.notEqual(r.v, q.v)
})

// A main road with a right angle in it.
function cityWithCorner() {
  const nodes = new Map(), edge = (a, b, pts) => {
    const e = { a, b, pts, kind: 2, flags: 0, width: 12, lanes: 4, len: hypot(pts[2] - pts[0], pts[3] - pts[1]), cum: [0] }
    e.cum.push(e.len)
    for (const k of [a, b]) { if (!nodes.has(k)) nodes.set(k, { key: k, edges: [] }); nodes.get(k).edges.push(e) }
    return e
  }
  const first = edge('A', 'B', [0, 0, 0, -600]), all = [first, edge('B', 'C', [0, -600, 1500, -600])]
  const near = (x, z, reach, ok = () => true) => {
    const e = x > 5 ? all[1] : first
    return ok(e) ? { e, seg: 0, t: 0, x: e === first ? 0 : x, z: e === first ? z : -600, y: 0, s: e === first ? -z : x, h: e === first ? 0 : PI / 2, lift: 0, d: 0 } : null
  }
  return { nodes, nearestRoad: near, roadAlong: near, terrain: null, blocked: () => false, surface: (x, z, y, out = {}) => Object.assign(out, { y: 0, lift: 0 }) }
}
test('a convoy brakes for a corner and turns through it on ordinary grip', () => {
  const vip = createBlueLights(cityWithCorner(), { random: () => 0.5 })
  const me = { x: 0, z: -100, h: 0, speed: 0 }
  assert.equal(vip.spawn(me, 'deputy', { forced: true, ahead: 20 }), true)
  let was = null, worst = 0, snap = 0, top = 0, turned = false
  for (let i = 0; i < 60 * 60; i++) {
    vip.frame(1 / 60, me, 0)
    const c = vip.cars[0]
    if (!c) break
    if (was) {
      const yaw = abs(Math.atan2(Math.sin(c.h - was.h), Math.cos(c.h - was.h))) * 60
      snap = Math.max(snap, yaw); worst = Math.max(worst, yaw * c.speed); top = Math.max(top, c.speed)
      if (abs(c.h - PI / 2) < 0.1) turned = true
    }
    was = { ...c }
  }
  assert.ok(turned && top > 25, `turned ${turned}, top ${top}`)
  assert.ok(worst < TYRES.side * 2.2, `${worst.toFixed(1)} m/s² sideways at the sharpest moment`)
  assert.ok(snap < 2.5, `turned at ${snap.toFixed(1)} rad/s`)
})

test('other players’ front wheels turn the way their car does', () => {
  const states = [{ at: 0, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -15 }, { at: 100, x: 0, y: 0, z: -1.5, h: 0.05, vx: 0, vz: -15 }]
  assert.ok(steerOf(sample(states, 50)) > 0)
  assert.equal(steerOf(sample(states, 100)), 0)
  assert.ok(steerOf({ turn: -90, speed: 0 }) >= -1)
})

test('world.js gives nobody else the player’s own driving settings', () => {
  const src = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  assert.match(src, /fair = \(dt = env\.dt\) => Object\.assign\(envOthers, env, \{ assist: 1, drift: false, steerRate: 1, dt \}\)/)
  for (const line of src.split('\n')) if (/\bdrive\(c, |(chase|hunters|ragers)\.update\(/.test(line)) assert.match(line, /fair\(/, line.trim())
})
