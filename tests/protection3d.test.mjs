// How the protection parts (model.js `protection`) show on the player's car in public/cars3d.js:
// plated and armoured sills, the armoured grille guard, bulletproof glass, run-flat and solid tyres.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { factory, parts, later, protection, playable, squad } from '../public/model.js'

function look(car) {
  let triangles = 0, colour = 0, shape = 0
  car.traverse((o) => {
    if (!o.isMesh) return
    const pos = o.geometry.attributes.position
    assert.ok(Array.from(pos.array).every(Number.isFinite), o.name + ' has a broken vertex')
    triangles += (pos.count / 3) * (o.isInstancedMesh ? o.count : 1)
    for (let i = 0; i < pos.array.length; i += 5) shape += pos.array[i] * ((i % 3) + 1)
    const c = o.geometry.attributes.color
    if (c) for (let i = 0; i < c.array.length; i += 7) colour += c.array[i]
  })
  return { triangles, colour: +colour.toFixed(3), shape: +shape.toFixed(2) }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const box = (car) => {
  car.updateMatrixWorld(true)
  const b = new THREE.Box3()
  car.traverse((o) => o.isMesh && o.name !== 'fx' && b.expandByObject(o))
  return b
}
// The average colour of a mesh's vertices.
const tone = (car, name) => {
  const c = car.getObjectByName(name).geometry.attributes.color.array, out = [0, 0, 0]
  for (let i = 0; i < c.length; i++) out[i % 3] += c[i] / (c.length / 3)
  return out
}

test('every protection option shows on every car the player drives, except laminated glass', () => {
  assert.deepEqual(protection, ['armour', 'glass', 'casing'])
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const plain = look(buildCar({ ...factory[vehicle] }))
    for (const k of protection)
      for (let i = 1; i < parts[k].length; i++) {
        const fitted = look(buildCar({ ...factory[vehicle], [k]: i }))
        if (k === 'glass' && i === 1) assert.ok(same(fitted, plain), `laminated glass looks like standard on vehicle ${vehicle}`)
        else assert.ok(!same(fitted, plain), `${parts[k][i]} (${k} ${i}) shows on vehicle ${vehicle}`)
      }
  }
})

test('armour adds plate, armoured more than plated; bulletproof glass is greener; solid tyres sit on a smaller rim', () => {
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const t = (b) => look(buildCar({ ...factory[vehicle], ...b })).triangles
    assert.ok(t({ armour: 2 }) > t({ armour: 1 }) && t({ armour: 1 }) > t({}), `vehicle ${vehicle}`)
    const clear = tone(buildCar({ ...factory[vehicle] }), 'glass'), bullet = tone(buildCar({ ...factory[vehicle], glass: 2 }), 'glass')
    assert.ok(bullet[1] - bullet[0] > clear[1] - clear[0] + 0.005, `vehicle ${vehicle}: green ${bullet} against ${clear}`)
  }
  // The rim's outer lip (the alloy-coloured ring nearest the tyre) is smaller on solid rubber.
  const rim = (casing) => {
    const g = buildCar({ ...factory[1], casing }).getObjectByName('wheels').geometry
    const p = g.attributes.position.array, c = g.attributes.color.array
    let most = 0
    for (let i = 0; i < p.length; i += 3) if (c[i] > 0.4) most = Math.max(most, Math.hypot(p[i + 1], p[i + 2]))
    return most
  }
  assert.ok(rim(2) < rim(0) * 0.93 && Math.abs(rim(1) - rim(0)) < 1e-6, `${rim(0)} ${rim(1)} ${rim(2)}`)
})

test('everything fitted at once stays inside the budget, on the ground and within the body', () => {
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const body = bodies[vehicle]
    for (let n = 0; n < 12; n++) {
      const build = { ...factory[vehicle], wing: n % parts.wing.length, graphics: n % 4, rims: n % parts.rims.length }
      for (const k of later) build[k] = (n + later.indexOf(k)) % parts[k].length
      for (const k of protection) build[k] = parts[k].length - 1 - (n % 2)
      const car = buildCar(build)
      const { triangles } = look(car)
      assert.ok(triangles <= 32000, `vehicle ${vehicle} build ${n}: ${triangles} triangles`)
      const b = box(car), size = b.getSize(new THREE.Vector3())
      assert.ok(Math.abs(b.min.y) < 0.005, `vehicle ${vehicle} build ${n} stands on its wheels`)
      assert.ok(size.x < body.width + 0.45, `vehicle ${vehicle} build ${n} is ${size.x} m wide`)
      car.userData.dispose()
    }
  }
})

test('traffic, far cars and KSS units ignore the protection parts', () => {
  const heavy = { armour: 2, glass: 2, casing: 2 }
  for (let vehicle = 0; vehicle < playable; vehicle++)
    for (const detail of [0, 1]) assert.ok(same(look(buildCar({ ...factory[vehicle], ...heavy }, { detail })), look(buildCar({ ...factory[vehicle] }, { detail }))))
  for (const vehicle of squad) assert.ok(same(look(buildCar({ ...factory[vehicle], ...heavy })), look(buildCar({ ...factory[vehicle] }))), `unit ${vehicle}`)
})
