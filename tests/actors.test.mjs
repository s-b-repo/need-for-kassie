// The cars that are somebody (actors.js), on a street of its own: parked, driving a line, and told what to do.
import test from 'node:test'
import assert from 'node:assert/strict'
import { City, makeCar, drive, street, flags } from '../public/roam.js'
import { overlap, collide, apply, BUILT, VEHICLE_BUILT } from '../public/impacts.js'
import { stock, spec } from '../public/model.js'
import { join } from '../public/freeway.js'
import { createActors, NEAR } from '../public/actors.js'

const { sin, cos, hypot, abs } = Math
// Long Street runs east along z = -100 from x = 0 to 500.
function world() {
  const city = new City()
  city.scenery = false
  for (let x = 0; x < 5; x++) city.add(x, 0, { n: ['Long Street'], r: [[4, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [] })
  const player = makeCar(20, -98, 0)
  player.y = 0
  Object.assign(player, { hw: 0.95, hl: 2.3, mass: 1, tough: 1 })
  const meshes = new Set(), traffic = { n: 0, x: [], z: [], v: [], stops: [], contact() {} }, hits = []
  const bodies = Array.from({ length: 24 }, () => ({ width: 1.9, length: 4.6, height: 1.4, wheelbase: 2.7 }))
  const h = {
    car: player, city, traffic, bodies, stock, low: false, makeCar, drive, spec: (b) => street(spec(b)),
    scene: { add: (m) => meshes.add(m), remove: (m) => meshes.delete(m) },
    buildCar: (b) => ({ build: b, visible: true, position: { set(x, y, z) { this.x = x; this.z = z } }, rotation: { set() {} }, userData: { update(s) { this.last = s }, dispose() { this.disposed = true } } }),
    built: (v) => VEHICLE_BUILT[v] ?? BUILT.player,
    fair: (dt) => ({ grip: 1, dt, assist: 1, drift: false, steerRate: 1 }),
    tilt: () => {}, props: () => {}, dentsTo: () => {}, roadHurts: () => {}, surfaceY: () => 0,
    backing: (c) => c.speed > 0.3 && c.vx * sin(c.h) - c.vz * cos(c.h) < -0.3,
    rub(a, b) { const t = overlap(a, b); if (!t) return 0; const r = collide(a, b); if (!r) return 0; apply(a, r.a, { armour: 0 }); apply(b, r.b); return r.rel },
    planLeg: async (from, [name, x, z]) => ({ points: [from.x, from.z, x, z], metres: hypot(x - from.x, z - from.z), stop: [name, x, z] }),
    now: () => 0, grip: () => 1, bump: (n) => hits.push(n), oneway: (e) => !!(e.flags & flags.oneway),
  }
  return { ...h, h, player, meshes, traffic, hits, actors: createActors(h) }
}

test('a parked car stands still, is drawn when in view, and traffic is told about it', () => {
  const w = world(), a = w.actors.add({ id: 'van', vehicle: 3, x: 60, z: -98, h: Math.PI / 2, blocks: true, colour: '#fff' })
  for (let k = 0; k < 60; k++) w.actors.frame(1 / 60)
  assert.ok(a.live && a.car.x === 60 && a.car.speed === 0)
  assert.equal(w.traffic.stops.length, 1)
  w.actors.draw(1 / 60, 1)
  assert.equal(w.meshes.size, 1); assert.equal(a.mesh.userData.last.lights, true)
  assert.throws(() => w.actors.add({ id: 'van', x: 0, z: 0 }), /Two actors/)
  const mesh = a.mesh
  a.remove(); a.remove()
  assert.ok(mesh.userData.disposed && !w.meshes.size && !w.traffic.stops.length && !w.actors.get('van'))
})

test('run into, it is shoved, says so, and comes to rest again', () => {
  const w = world(), told = [], a = w.actors.add({ id: 'van', vehicle: 1, x: 40, z: -98, h: 0, onHit: (v) => told.push(v) })
  Object.assign(w.player, { x: 30, z: -98, h: Math.PI / 2, vx: 14, vz: 0, speed: 14 })
  for (let k = 0; k < 60 * 6; k++) { w.player.x += w.player.vx / 60; w.player.z += w.player.vz / 60; w.player.vx *= 0.98; w.player.vz *= 0.98; w.actors.frame(1 / 60) }
  assert.ok(told.length && told[0] > 3, told.join()); assert.ok(w.hits.length)
  assert.ok(a.car.x > 41, 'it was pushed along the street: ' + a.car.x)
  assert.ok(a.car.speed < 0.7, 'and stopped: ' + a.car.speed)
})

test('one that drives a line gets to the end of it and stops, near the player and far away', async () => {
  for (const far of [false, true]) {
    const w = world()
    if (far) w.player.x = -4000
    const line = await w.actors.line({ x: 30, z: -102 }, { x: 420, z: -102, name: 'The end' })
    assert.ok(abs(line.len - 390) < 1)
    const a = w.actors.add({ id: 'rival', vehicle: 1, x: 30, z: -102, h: Math.PI / 2 })
    a.follow(line, { pace: 0.6 })
    let t = 0, fastest = 0
    while (!a.arrived && t < 90) { w.actors.frame(1 / 60); t += 1 / 60; fastest = Math.max(fastest, a.car.speed); if (!far) { w.player.x = a.car.x - 40; w.player.z = -98 } }
    assert.ok(a.arrived, (far ? 'far' : 'near') + ' after ' + t.toFixed(0) + ' s at ' + a.car.x.toFixed(0))
    assert.ok(t > 8 && fastest > 10, 'it drove: ' + t.toFixed(1) + ' s, ' + fastest.toFixed(1) + ' m/s')
    assert.ok(abs(a.car.x - 420) < 14 && abs(a.car.z + 102) < 5, a.car.x.toFixed(1) + ',' + a.car.z.toFixed(1))
    assert.equal(a.live, !far)
    for (let k = 0; k < 240; k++) w.actors.frame(1 / 60)
    if (!far) assert.ok(a.car.speed < 1.5, 'at a stand: ' + a.car.speed)
  }
})

test('one that is told what to do does it, and only near the player has a body on the road', () => {
  const w = world()
  let thought = 0
  const a = w.actors.add({ id: 'partner', vehicle: 2, x: 60, z: -102, h: Math.PI / 2, mode: 'drive', think: (dt, me) => { thought++; me.input.gas = 1 } })
  for (let k = 0; k < 120; k++) w.actors.frame(1 / 60)
  assert.ok(thought === 120 && a.car.speed > 8 && a.car.x > 68, a.car.speed.toFixed(1))
  const x = a.car.x
  w.player.x = x - NEAR - 50
  for (let k = 0; k < 60; k++) w.actors.frame(1 / 60)
  assert.equal(a.car.x, x, 'too far away: it waits'); assert.ok(!a.live)
  // One that takes itself off the road while it thinks is no trouble.
  w.player.x = x
  a.think = (dt, me) => me.remove()
  w.actors.frame(1 / 60)
  assert.equal(w.actors.list.length, 0)
})

test('models come one a frame, are hidden when told, and go when far; two that meet do not pass through', () => {
  const w = world()
  for (let k = 0; k < 4; k++) w.actors.add({ x: 40 + k * 12, z: -98, h: 0 })
  for (let k = 1; k <= 4; k++) { w.actors.draw(1 / 60, 0); assert.equal(w.meshes.size, k) }
  w.actors.list[0].hidden = true; w.actors.draw(1 / 60, 0)
  assert.equal(w.actors.list[0].mesh.visible, false)
  w.player.x = -3000; w.actors.draw(1 / 60, 0)
  assert.equal(w.meshes.size, 0, 'the hidden one too')
  w.actors.clear(); assert.equal(w.actors.list.length, 0)
  w.player.x = 20
  const a = w.actors.add({ id: 'a', x: 60, z: -98, h: Math.PI / 2, speed: 10 }), b = w.actors.add({ id: 'b', x: 68, z: -98, h: Math.PI / 2 })
  for (let k = 0; k < 120; k++) w.actors.frame(1 / 60)
  assert.ok(b.car.x > 68.05 || a.car.x < 64, 'a stopped short of b or pushed it: ' + a.car.x.toFixed(1) + ' ' + b.car.x.toFixed(1))
  assert.ok(b.car.x - a.car.x > 3.5, 'not inside each other')
})
