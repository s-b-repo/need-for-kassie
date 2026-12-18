// Car-to-car impacts (public/impacts.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collide, apply, overlap, zoneOf, wrecked, dent, BUILT, STIFF } from '../public/impacts.js'

const { PI, hypot, sin, cos } = Math
const car = (x, z, h, speed = 0, more = {}) => ({ x, z, h, vx: sin(h) * speed, vz: -cos(h) * speed, w: 0, hw: 0.88, hl: 2.2, mass: 1, tough: 1, damage: 0, ...more })
const energy = (c) => 0.5 * c.mass * (c.vx ** 2 + c.vz ** 2) + 0.5 * ((c.mass * ((2 * c.hl) ** 2 + (2 * c.hw) ** 2)) / 12) * c.w ** 2

test('cars apart do not touch; overlapping footprints do', () => {
  assert.equal(collide(car(0, 0, 0), car(10, 0, 0)), null)
  assert.equal(collide(car(0, 0, 0), car(1.8, 0, 0)), null)
  assert.ok(overlap(car(0, 0, 0), car(1.7, 0, 0)))
  assert.equal(overlap(car(0, 0, 0), car(0, -4.5, 0)), null)
})

test('a t-bone: the nose of one into the door of the other', () => {
  // a drives east at 14 m/s into the west side of b, which faces north and stands still.
  const a = car(-3.05, 0, PI / 2, 14), b = car(0, 0, 0)
  const hit = collide(a, b)
  assert.equal(hit.kind, 't-bone')
  assert.equal(hit.striker, 'a')
  assert.equal(hit.a.zone, 'front')
  assert.equal(hit.b.zone, 'left')
  assert.ok(hit.rel > 13.5)
  // The car struck in the door takes about twice what the striker takes.
  assert.ok(hit.b.damage > 2 * hit.a.damage, `${hit.b.damage} against ${hit.a.damage}`)
  // b is shoved east, a slowed.
  assert.ok(hit.b.dvx > 4 && hit.a.dvx < -4)
  // Momentum is kept.
  assert.ok(Math.abs(hit.a.dvx + hit.b.dvx) < 1e-9 && Math.abs(hit.a.dvz + hit.b.dvz) < 1e-9)
})

test('a t-bone behind the middle spins the car struck, nose away from the blow', () => {
  // b faces north; a hits its west side 1.4 m behind its middle (towards the south, +z).
  const a = car(-3.05, 1.4, PI / 2, 14), b = car(0, 0, 0)
  const hit = collide(a, b)
  assert.equal(hit.kind, 't-bone')
  assert.ok(hit.b.at < -0.3, 'struck towards the rear')
  // Pushed east at the back, the nose swings west: heading falls.
  assert.ok(hit.b.dw < -0.5, `spin ${hit.b.dw}`)
  // Hit square in the middle it barely turns.
  const square = collide(car(-3.05, 0, PI / 2, 14), car(0, 0, 0))
  assert.ok(Math.abs(square.b.dw) < 0.2)
})

test('them into you: a unit t-boning the player hurts the player more than a nose-to-nose hit', () => {
  const unit = { ...BUILT.unit }, me = { ...BUILT.player }
  const side = collide(car(0, 0, 0, 0, me), car(3.05, 0, -PI / 2, 14, unit))
  assert.equal(side.kind, 't-bone')
  assert.equal(side.striker, 'b')
  assert.equal(side.a.zone, 'right')
  const nose = collide(car(0, 0, 0, 0, me), car(0, -4.35, PI, 14, unit))
  assert.equal(nose.kind, 'head-on')
  assert.ok(side.a.damage > 1.35 * nose.a.damage, `${side.a.damage} against ${nose.a.damage}`)
})

test('head-on and rear-end crashes are told apart', () => {
  const head = collide(car(0, 0, 0, 10), car(0, -4.35, PI, 10))
  assert.equal(head.kind, 'head-on')
  assert.ok(Math.abs(head.a.damage - head.b.damage) < 1e-9, 'equal cars share a head-on')
  assert.ok(head.rel > 19)
  const rear = collide(car(0, 0, 0, 20), car(0, -4.35, 0, 8))
  assert.equal(rear.kind, 'rear-end')
  assert.equal(rear.striker, 'a')
  assert.equal(rear.b.zone, 'rear')
  assert.ok(rear.b.dvz < -3, 'the car in front is shoved on')
})

test('cars side by side rubbing doors is a sideswipe and costs little', () => {
  const a = car(0, 0, 0, 20), b = car(1.7, 0.3, 0, 20)
  b.vx = -1.5
  const hit = collide(a, b)
  assert.equal(hit.kind, 'sideswipe')
  assert.ok(hit.a.damage < 0.01 && hit.b.damage < 0.01)
})

test('parting cars are only pushed apart; a parking bump costs nothing', () => {
  const a = car(0, 0, 0, -2), b = car(0, -4.3, 0, 0)
  const hit = collide(a, b)
  assert.ok(hit && hit.rel === 0 && hit.a.dvx === 0 && hit.b.dvz === 0)
  assert.ok(hit.a.pz > 0 && hit.b.pz < 0, 'pushed apart along the line between them')
  const bump = collide(car(0, 0, 0, 2), car(0, -4.35, 0, 0))
  assert.equal(bump.a.damage + bump.b.damage, 0)
})

test('a crash never makes energy, and momentum is kept with spin', () => {
  for (let k = 0; k < 200; k++) {
    const r = (n) => (Math.sin(k * 12.9898 + n * 78.233) * 43758.5453) % 1
    const a = car(r(1) * 0.5, r(2) * 0.5, r(3) * PI, 5 + 20 * Math.abs(r(4)), { w: r(5) })
    const ang = r(6) * PI, d = 2 + Math.abs(r(7)) * 1.5
    const b = car(a.x + sin(ang) * d, a.z - cos(ang) * d, r(8) * PI, 20 * Math.abs(r(9)), { mass: 1 + Math.abs(r(10)) * 2, w: r(11) })
    const hit = collide(a, b)
    if (!hit) continue
    const before = energy(a) + energy(b), pa = [a.vx * a.mass + b.vx * b.mass, a.vz * a.mass + b.vz * b.mass]
    apply(a, hit.a); apply(b, hit.b)
    assert.ok(energy(a) + energy(b) <= before * 1.0001 + 1e-6, `energy grew at ${k}`)
    const pb = [a.vx * a.mass + b.vx * b.mass, a.vz * a.mass + b.vz * b.mass]
    assert.ok(hypot(pa[0] - pb[0], pa[1] - pb[1]) < 1e-6, `momentum changed at ${k}`)
  }
})

test('the heavy car barely moves; the light one takes the change', () => {
  const lorry = car(0, -4.35, PI, 0, { ...BUILT.lorry, hl: 3.5, hw: 1.2 })
  lorry.z = -5.65
  const hit = collide(car(0, 0, 0, 14), lorry)
  assert.ok(Math.abs(hit.a.dvz) > 2.5 * Math.abs(hit.b.dvz))
})

test('traffic breaks at city speeds, a KSS unit takes more, armour and toughness protect', () => {
  // A t-bone at 60 km/h wrecks an ordinary car; the player's own car takes a share it can carry.
  const struck = car(0, 0, 0, 0, { ...BUILT.traffic })
  const hit = collide(car(-3.05, 0, PI / 2, 60 / 3.6), struck)
  assert.ok(hit.b.damage >= 1 && hit.a.damage < 0.15, `${hit.b.damage} ${hit.a.damage}`)
  apply(struck, hit.b)
  assert.ok(wrecked(struck))
  // A KSS unit survives one such blow, not three.
  const unit = car(0, 0, 0, 0, { ...BUILT.unit })
  const once = collide(car(-3.05, 0, PI / 2, 50 / 3.6), unit).b.damage
  assert.ok(once > 0.3 && once < 1, `unit ${once}`)
  // Armour stops its share.
  const me1 = car(0, 0, 0), me2 = car(0, 0, 0)
  const blow = collide(car(3.05, 0, -PI / 2, 14), me1)
  assert.equal(apply(me1, blow.b), blow.b.damage)
  assert.ok(Math.abs(apply(me2, blow.b, { armour: 0.5 }) - blow.b.damage * 0.5) < 1e-12)
  // An army Rhino shrugs off a car.
  const rhino = car(0, 0, 0, 0, { ...BUILT.rhino, hl: 3.2, hw: 1.25 })
  assert.ok(collide(car(-3.3, 0, PI / 2, 20), rhino).b.damage < 0.05)
})

test('dents gather by face and where they land', () => {
  const c = car(0, 0, 0)
  dent(c, 'left', 0.2, -0.8)
  dent(c, 'left', 0.2, 0.8)
  assert.ok(Math.abs(c.dents.left - 0.64) < 1e-9 && Math.abs(c.dents.at.left) < 1e-9)
  dent(c, 'front', 2, 0.5)
  assert.equal(c.dents.front, 1)
  assert.equal(c.dents.rear, 0)
})

test('the struck face is found from the point and the way the blow came', () => {
  const c = car(0, 0, 0)
  assert.equal(zoneOf(c, 0, -1, 0, -2.2).zone, 'front')
  assert.equal(zoneOf(c, 0, 1, 0.3, 2.2).zone, 'rear')
  assert.equal(zoneOf(c, -1, 0, -0.88, 1).zone, 'left')
  assert.ok(zoneOf(c, -1, 0, -0.88, 1).at < 0, 'behind the middle is negative')
  // A corner hit from the side belongs to the side.
  assert.equal(zoneOf(c, 1, 0, 0.88, -2.2).zone, 'right')
  assert.deepEqual(Object.keys(STIFF), ['front', 'rear', 'left', 'right'])
})
