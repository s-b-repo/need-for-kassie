// Bugs that only showed on screen: each of these failed before it was fixed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { factory } from '../public/model.js'
import { createCommuters } from '../public/commuters.js'
import { hootEffect } from '../public/streetFun.js'

const src = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')

// A browser draws plates and door signs on a canvas, which node has not got, so without this stand-in
// the code that handles them never ran in a test.
function withCanvas(run) {
  const had = globalThis.document
  const g = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => ((o[k] = v), true) })
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => g }) }
  try { return run() } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had }
}

test('traffic is built with its plates and signs where there is a canvas', () => {
  withCanvas(() => {
    const scene = new THREE.Scene()
    assert.ok(createCommuters(scene))
    let labels = 0
    scene.traverse((o) => { if (o.isInstancedMesh && o.material.map) labels++ })
    assert.ok(labels > 0, 'labels are drawn')
  })
})

test('no paint crosses a wheel arch, on any body at either level', () => {
  for (let vehicle = 0; vehicle < bodies.length; vehicle++)
    for (const detail of [1, 2]) {
      const car = buildCar({ ...factory[vehicle], vehicle, kit: 0, front: 0, armour: 0, graphics: 0 }, { detail })
      const { position: p, coat } = car.getObjectByName('body').geometry.attributes
      const { front, rear, wheel, width } = bodies[vehicle]
      for (let i = 0; i < p.count; i += 3) {
        if (coat.getX(i) !== 1) continue
        const m = [0, 0, 0]
        for (let k = 0; k < 3; k++) { m[0] += p.getX(i + k) / 3; m[1] += p.getY(i + k) / 3; m[2] += p.getZ(i + k) / 3 }
        if (Math.abs(m[0]) < width * 0.42) continue
        for (const z of [front, rear]) assert.ok(Math.hypot(m[2] - z, m[1] - wheel) > wheel, `vehicle ${vehicle} detail ${detail}: paint over the tyre at ${m.map((x) => x.toFixed(2))}`)
      }
      car.userData.dispose()
    }
})

test('the inside of an alloy rim faces the axle, so nobody sees through the wheel', () => {
  const car = buildCar({ ...factory[2] })
  const { position: p, normal: n } = car.getObjectByName('wheels').geometry.attributes
  const w = Math.max(...Array.from({ length: p.count }, (_, i) => p.getX(i)))
  const r = bodies[2].wheel
  let faces = 0
  for (let i = 0; i < p.count; i += 3) {
    const xs = [0, 1, 2].map((k) => p.getX(i + k)), rs = [0, 1, 2].map((k) => Math.hypot(p.getY(i + k), p.getZ(i + k)))
    // The barrel: the band from the lip back to the floor of the well.
    if (Math.max(...xs) - Math.min(...xs) < 0.05 || Math.min(...rs) < r * 0.6 || Math.max(...rs) > r * 0.68) continue
    faces++
    assert.ok(n.getY(i) * p.getY(i) + n.getZ(i) * p.getZ(i) < 0, 'faces the axle')
  }
  assert.ok(faces >= 40, `${faces} barrel faces`)
  car.userData.dispose()
})

test('the hoot sends cars to their own kerb, and one in the lane to the right further right', () => {
  const traffic = { n: 3, state: [0, 0, 0], x: [0.5, 3.4, 3.4], y: [0, 0, 0], z: [-20, -20, -30], h: [0, 0, Math.PI], verge: [0, 0, 0], vergeSide: [0, 0, 0] }
  hootEffect({ x: 0, y: 0, z: 0, h: 0 }, traffic)
  assert.deepEqual(traffic.vergeSide, [1, -1, 1])
})

test('the shared keys and the sky glow name things that exist', () => {
  assert.ok(src('world.js').includes('id="rw-panel"') && !src('game.js').includes("$('panel')"))
  assert.equal(typeof new THREE.Color().addScaledVector, 'undefined')
  assert.ok(!src('look.js').includes('mixed.addScaledVector'))
  assert.ok(src('world.js').includes('quickTiers[quickTierIdx % quickTiers.length].toUpperCase()'))
})

test('the flanks are sculpted, and the windows are framed in gloss black', () => {
  for (let vehicle = 0; vehicle < bodies.length; vehicle++) {
    const car = buildCar({ ...factory[vehicle], vehicle, kit: 0, front: 0, armour: 0, graphics: 0 })
    const { position: p, coat, color } = car.getObjectByName('body').geometry.attributes
    // Half width of the painted door by height, near the middle of the car.
    const at = new Map()
    let framed = 0
    for (let i = 0; i < p.count; i++) {
      if (coat.getX(i) !== 1) continue
      if (color.getX(i) < 0.012 && color.getY(i) < 0.012 && Math.abs(p.getX(i)) > 0.4 && p.getY(i) > bodies[vehicle].height * 0.65) framed++
      if (Math.abs(p.getZ(i)) > 0.6 || p.getX(i) < bodies[vehicle].width * 0.44) continue
      const y = Math.round(p.getY(i) * 50) / 50
      at.set(y, Math.max(at.get(y) ?? 0, p.getX(i)))
    }
    const wide = [...at.values()]
    assert.ok(Math.max(...wide) - Math.min(...wide) > 0.015, `vehicle ${vehicle}: a flat door`)
    assert.ok(framed > 20, `vehicle ${vehicle}: ${framed} frame corners`)
    car.userData.dispose()
  }
})
