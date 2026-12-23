import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { factory, parts, later, garageNames, playable, drivable, stock, whole } from '../public/model.js'

// What a build looks like, as far as a test can tell: triangles, colours, materials and lift.
function look(car) {
  let triangles = 0, draws = 0, colour = 0, shape = 0
  const materials = []
  car.traverse((o) => {
    if (!o.isMesh) return
    draws++
    const pos = o.geometry.attributes.position
    assert.ok(Array.from(pos.array).every(Number.isFinite), o.name + ' has a broken vertex')
    triangles += (pos.count / 3) * (o.isInstancedMesh ? o.count : 1)
    for (let i = 0; i < pos.array.length; i += 5) shape += pos.array[i] * ((i % 3) + 1)
    const c = o.geometry.attributes.color
    if (c) for (let i = 0; i < c.array.length; i += 7) colour += c.array[i]
    const m = o.material
    materials.push([o.name, m.roughness, m.metalness, m.opacity, m.transparent, JSON.stringify(m.defines ?? {})].join(' '))
  })
  return { triangles, draws, colour: +colour.toFixed(3), shape: +shape.toFixed(2), materials: materials.join('|'), lift: car.getObjectByName('chassis').position.y }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const box = (car) => {
  car.updateMatrixWorld(true)
  const b = new THREE.Box3()
  car.traverse((o) => o.isMesh && o.name !== 'fx' && b.expandByObject(o))
  return b
}

test('a body only renames a part, and names every option of it', () => {
  for (const [v, names] of Object.entries(garageNames)) {
    assert.ok(+v < playable || drivable.includes(+v), 'renames are for cars a player can fit parts to')
    for (const [k, list] of Object.entries(names)) {
      assert.ok(later.includes(k), k + ' is a looks-only part')
      assert.equal(list.length, parts[k].length, `vehicle ${v} names every ${k}`)
      assert.equal(list[0], parts[k][0], 'the standard part keeps its name')
    }
  }
})

test('every looks-only part changes the car it is fitted to', () => {
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const plain = look(buildCar({ ...factory[vehicle] }))
    for (const k of later)
      for (let i = 1; i < parts[k].length; i++) {
        const fitted = look(buildCar({ ...factory[vehicle], [k]: i }))
        const name = (garageNames[vehicle]?.[k] ?? parts[k])[i]
        assert.ok(!same(fitted, plain), `${name} (${k} ${i}) shows on vehicle ${vehicle}`)
      }
  }
})

test('the most a player can fit stays inside the budget and on the ground', () => {
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const body = bodies[vehicle]
    for (let n = 0; n < 24; n++) {
      // A spread of builds that between them use every option of every part.
      const build = { ...factory[vehicle], wing: n % parts.wing.length, graphics: n % 4, glow: n % 8, rims: n % parts.rims.length }
      for (const k of later) build[k] = (n + later.indexOf(k)) % parts[k].length
      const car = buildCar(build)
      const { triangles, draws } = look(car)
      assert.ok(triangles <= 32000 && draws <= 8, `vehicle ${vehicle} build ${n}: ${triangles} triangles in ${draws} draws`)
      const b = box(car), size = b.getSize(new THREE.Vector3())
      assert.ok(Math.abs(b.min.y) < 0.005, `vehicle ${vehicle} build ${n} stands on its wheels (${b.min.y})`)
      assert.ok(size.x < body.width + 0.45, `vehicle ${vehicle} build ${n} is ${size.x} m wide`)
      assert.ok(size.y < body.height + 0.3 && size.z < body.length + 0.3, `vehicle ${vehicle} build ${n} is ${size.y} by ${size.z} m`)
      car.userData.dispose()
    }
  }
})

test('traffic, far cars and KSS units ignore the parts', () => {
  const all = Object.fromEntries(later.map((k) => [k, parts[k].length - 1]))
  for (let vehicle = 0; vehicle < 9; vehicle++)
    for (const detail of [0, 1, undefined]) {
      if (detail === undefined && vehicle < playable) continue
      const plain = look(buildCar({ ...factory[vehicle] }, { detail }))
      const dressed = look(buildCar({ ...factory[vehicle], ...all }, { detail }))
      assert.ok(same(plain, dressed), `vehicle ${vehicle} at detail ${detail} is unchanged`)
    }
})

test('a save from before the parts builds the standard car', () => {
  for (let vehicle = 0; vehicle < playable; vehicle++) {
    const old = Object.fromEntries(Object.entries(factory[vehicle]).filter(([k]) => !later.includes(k)))
    assert.ok(same(look(buildCar(old)), look(buildCar(whole(old)))))
    assert.ok(same(look(buildCar(old)), look(buildCar({ ...stock, ...old }))))
    // Out of range or nonsense values are the standard part too.
    assert.ok(same(look(buildCar({ ...old, coat: 99, tint: -1, roof: 1.5, kit: 'wide' })), look(buildCar(old))))
  }
})

test('stance lifts the body, not the wheels, and the lamps go with it', () => {
  const at = (stance) => buildCar({ ...factory[3], stance })
  const [base, low, high] = [0, 1, 2].map(at)
  const y = (car) => car.getObjectByName('chassis').position.y
  assert.equal(y(base), 0)
  assert.ok(y(low) < 0 && y(high) > 0)
  const wheels = (car) => {
    const m = new THREE.Matrix4()
    car.getObjectByName('wheels').getMatrixAt(0, m)
    return new THREE.Vector3().setFromMatrixPosition(m).y
  }
  assert.equal(wheels(high), wheels(base))
  assert.ok(Math.abs(high.userData.anchors.head[0].y - base.userData.anchors.head[0].y - y(high)) < 1e-9)
  assert.ok(Math.abs(high.userData.anchors.exhaust[0].y - base.userData.anchors.exhaust[0].y - y(high)) < 1e-9)
})

test('calipers steer with the front wheels and stay still as the wheels turn', () => {
  const car = buildCar({ ...factory[2], calipers: 1 })
  const brakes = car.getObjectByName('brakes'), wheels = car.getObjectByName('wheels')
  assert.ok(brakes && brakes.count === 4, 'four calipers on the player car')
  assert.equal(buildCar({ ...factory[2] }, { detail: 1 }).getObjectByName('brakes'), undefined)
  const m = new THREE.Matrix4(), read = (mesh, i) => (mesh.getMatrixAt(i, m), m.clone())
  car.userData.update({ speed: 20, steer: 0, time: 0, dt: 0.05 })
  const still = read(brakes, 0)
  car.userData.update({ speed: 20, steer: 0, time: 0, dt: 0.05 })
  assert.ok(read(brakes, 0).equals(still), 'a caliper does not roll')
  assert.ok(!read(wheels, 0).equals(still))
  car.userData.update({ speed: 0, steer: 1, time: 0 })
  assert.ok(new THREE.Vector3(0, 0, -1).transformDirection(read(brakes, 0)).x > 0.3, 'front calipers steer')
  assert.ok(Math.abs(new THREE.Vector3(0, 0, -1).transformDirection(read(brakes, 2)).x) < 1e-6, 'rear calipers do not')
  // Both sides wear the colour picked.
  const red = Array.from(car.getObjectByName('brakes').geometry.attributes.color.array.slice(0, 3))
  assert.ok(red[0] > 0.5 && red[1] < 0.1, 'red calipers are red')
})

test('see-through glass shows a cabin, and limo glass hides it', () => {
  const clear = buildCar({ ...factory[1], tint: 0 }), limo = buildCar({ ...factory[1], tint: 2 })
  const glass = (car) => car.getObjectByName('glass').material
  assert.ok(glass(clear).transparent && glass(clear).opacity < 1)
  assert.ok(!glass(limo).transparent)
  assert.ok(look(clear).triangles > look(limo).triangles, 'the cabin is built only where it can be seen')
  // The paint finishes: matt has no lacquer to speak of, chrome a strong one.
  const defines = (coat) => buildCar({ ...factory[1], coat }).getObjectByName('body').material.defines
  assert.ok(+defines(2).COAT_STRENGTH < 0.5)
  assert.ok(+defines(4).COAT_STRENGTH > 2)
  assert.ok(+defines(3).COAT_PEARL > 0)
  assert.equal(defines(0).COAT_STRENGTH, undefined)
})
