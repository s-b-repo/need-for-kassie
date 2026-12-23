import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { factory, lights, playable } from '../public/model.js'

const stock = { paint: 7, glow: 5, graphics: 1, rims: 0, finish: 0, wing: 1, engine: 0, tyres: 0, boost: 0 }
const police = [5, 6, 7, 8]
function measure(car) {
  const box = new THREE.Box3()
  let triangles = 0,
    draws = 0
  car.updateMatrixWorld(true)
  car.traverse((o) => {
    if (!o.isMesh) return
    draws++
    const pos = o.geometry.attributes.position
    assert.ok(Array.from(pos.array).every(Number.isFinite), o.name + ' has a broken vertex')
    assert.ok(Array.from(o.geometry.attributes.normal.array).every(Number.isFinite))
    triangles += (pos.count / 3) * (o.isInstancedMesh ? o.count : 1)
    // Underglow, flames and beacon halos are light, not bodywork.
    if (o.name !== 'fx') box.expandByObject(o)
  })
  return { box, size: box.getSize(new THREE.Vector3()), triangles, draws }
}
const part = (car, name) => car.getObjectByName(name)
const colours = (car, name) => Array.from(part(car, name).geometry.attributes.color.array)
const near = (a, b, tolerance) => Math.abs(a - b) <= b * tolerance

test('the fleet table describes twenty-two plausible vehicles', () => {
  assert.equal(bodies.length, 22)
  for (const b of bodies) {
    assert.ok(b.length > 3.8 && b.length < 5.5 && b.width >= 1.69 && b.width < 2 && b.height > 1.1 && b.height < 2.4)
    assert.ok(b.wheelbase > 2.4 && b.wheelbase < 3.2 && b.track < b.width && b.wheel > 0.28 && b.wheel < 0.4)
    assert.ok(b.front < 0 && b.rear > 0 && near(b.rear - b.front, b.wheelbase, 0.001))
  }
  const [taxi, hatch, coupe, bakkie] = bodies
  assert.ok(taxi.height > bakkie.height && bakkie.height > hatch.height && hatch.height > coupe.height)
  assert.ok(bodies[5].length === taxi.length && bodies[6].height > hatch.height && bodies[8].height > bakkie.height)
  // The later cars: an old saloon, a hot hatch, a V8 saloon and a supercar, the lowest of all.
  const [saloon, hot, v8, supercar] = bodies.slice(9)
  assert.deepEqual([saloon, hot, v8, supercar].map((b) => b.style), ['saloon', 'hothatch', 'muscle', 'super'])
  assert.ok(near(saloon.length, 4.4, 0.01) && near(hot.length, 4.05, 0.01) && near(v8.length, 4.95, 0.01) && near(supercar.length, 4.55, 0.01))
  assert.ok(near(v8.wheelbase, 2.95, 0.01) && near(saloon.wheelbase, 2.55, 0.01) && near(hot.wheelbase, 2.5, 0.01) && near(supercar.wheelbase, 2.65, 0.01))
  assert.ok(supercar.height < Math.min(...bodies.slice(0, 12).map((b) => b.height)) && v8.length > saloon.length && supercar.width > v8.width)
  // The four that are won: a two-door spinner, a long luxury saloon, a time-attack coupe and an
  // armoured double-cab bakkie, longer in the cab and shorter in the bed than the Veld 4x4.
  const [spinner, royale, attack, brute] = bodies.slice(13)
  assert.deepEqual([spinner, royale, attack, brute].map((b) => b.style), ['spinner', 'royale', 'attack', 'brute'])
  assert.ok(royale.length > v8.length && royale.wheelbase > v8.wheelbase && spinner.length < saloon.length)
  assert.ok(attack.height < coupe.height && attack.width > coupe.width && brute.height > bakkie.height && brute.wheel > bakkie.wheel)
  // The four new South African icons appended at 17..20.
  const [boxer, suv, slam, hyper] = bodies.slice(17)
  assert.deepEqual([boxer, suv, slam, hyper].map((b) => b.style), ['boxer', 'suv', 'slam', 'hyper'])
  assert.ok(suv.height > bakkie.height && hyper.height < coupe.height && slam.wheelbase > boxer.wheelbase)
})

for (let vehicle = 0; vehicle < bodies.length; vehicle++)
  for (const detail of [1, 0])
    test(`vehicle ${vehicle} at detail ${detail} matches its body and budget`, () => {
      const car = buildCar({ ...stock, vehicle }, { detail })
      const { box, size, triangles, draws } = measure(car)
      const body = bodies[vehicle]
      assert.ok(near(size.x, body.width, 0.05), `width ${size.x} against ${body.width}`)
      assert.ok(near(size.y, body.height, 0.05), `height ${size.y} against ${body.height}`)
      assert.ok(near(size.z, body.length, 0.05), `length ${size.z} against ${body.length}`)
      assert.ok(Math.abs(box.min.y) < 0.005, 'wheels rest on the ground')
      assert.ok(Math.abs(box.min.x + box.max.x) < 0.02 && Math.abs(box.min.z + box.max.z) < 0.08, 'centred')
      if (detail) assert.ok(triangles <= 4600 && draws <= 8, `${triangles} triangles in ${draws} draws`)
      else assert.ok(triangles <= 400 && draws <= 2, `${triangles} triangles in ${draws} draws`)
      // Nose toward -Z.
      const { anchors, front } = car.userData
      assert.deepEqual(front.toArray(), [0, 0, -1])
      assert.ok(anchors.head.every((p) => p.z < -body.length * 0.4) && anchors.tail.every((p) => p.z > body.length * 0.4))
      assert.ok(anchors.head[0].x < 0 && anchors.head[1].x > 0)
      assert.equal(!!anchors.beacon, police.includes(vehicle))
      assert.equal(car.userData.vehicle, vehicle)
      assert.equal(car.userData.detail, detail)
      car.userData.dispose()
    })

test('every option combination builds within budget', () => {
  for (let vehicle = 0; vehicle < bodies.length; vehicle++)
    for (let graphics = 0; graphics < 4; graphics++)
      for (let wing = 0; wing < 3; wing++) {
        // Traffic (detail 1) is drawn many times over, so its limit is far tighter. The player's
        // car and race rivals (the default level) are a handful and may spend several times it.
        for (const [detail, limit] of [[1, 4600], [undefined, 32000]]) {
          const car = buildCar({ ...stock, vehicle, graphics, wing, rims: (graphics + wing) % 3, glow: wing * 3 }, { detail })
          const { size, triangles, draws } = measure(car)
          assert.ok(triangles <= limit && draws <= 8, `${vehicle}/${graphics}/${wing} at detail ${detail}: ${triangles} in ${draws}`)
          assert.ok(near(size.y, bodies[vehicle].height, 0.06) && near(size.z, bodies[vehicle].length, 0.05))
          assert.equal(!!part(car, 'fx')?.geometry.attributes.position.count, true)
          car.userData.dispose()
        }
      }
  // Missing or nonsense builds fall back instead of throwing.
  for (const build of [undefined, {}, { vehicle: 99 }, { vehicle: 2, paint: 42, glow: -1 }])
    assert.ok(measure(buildCar(build)).triangles > 500)
})

test('an undercover car passes for traffic until its hidden strobes flash', () => {
  for (const vehicle of [1, 3, 9, 11])
    for (const detail of [1, undefined]) {
      const plain = buildCar({ ...stock, vehicle, paint: 2, graphics: 2, wing: 2 }, { detail })
      const car = buildCar({ ...stock, vehicle, paint: 2, graphics: 2, wing: 2 }, { detail, covert: '#5b6068' })
      const { size, triangles } = measure(car)
      assert.ok(near(size.z, bodies[vehicle].length, 0.05) && triangles <= (detail ? 4600 : 32000), `${vehicle}: ${triangles}`)
      // A beacon to light from, and the strobes dark until the siren: then only the siren changes them.
      assert.ok(car.userData.anchors.beacon, 'a beacon anchor for the host')
      const { update } = car.userData
      update({ lights: true })
      const lit = colours(car, 'lamps')
      update({ lights: true, siren: true, time: 0 })
      assert.notDeepEqual(colours(car, 'lamps'), lit, 'strobes flash with the siren')
      update({ lights: true, siren: false })
      assert.deepEqual(colours(car, 'lamps'), lit)
      // Dull paint whatever the build says, no wing.
      const body = colours(car, 'body'), bright = colours(plain, 'body')
      const mean = (a) => a.reduce((t, x) => t + x, 0) / a.length
      assert.ok(mean(body) < mean(bright), 'duller than the bright build')
      assert.equal(car.userData.anchors.beacon.z < 0, true, 'the beacon is ahead of the middle')
      plain.userData.dispose()
      car.userData.dispose()
    }
  // KSS units keep their own lights; covert changes nothing on them.
  assert.equal(measure(buildCar({ ...stock, vehicle: 5 }, { covert: true })).triangles, measure(buildCar({ ...stock, vehicle: 5 })).triangles)
})

test('wheels sit on their axles, steer right for positive input and roll forward', () => {
  const car = buildCar({ ...stock, vehicle: 1 })
  const wheels = part(car, 'wheels')
  const m = new THREE.Matrix4()
  const read = (i) => (wheels.getMatrixAt(i, m), m.clone())
  car.userData.update({ speed: 0, steer: 0, time: 0 })
  const body = bodies[1]
  const at = [0, 1, 2, 3].map((i) => new THREE.Vector3().setFromMatrixPosition(read(i)))
  assert.ok(near(at[0].x, body.track / 2, 0.001) && near(-at[1].x, body.track / 2, 0.001))
  assert.ok(Math.abs(at[0].z - body.front) < 1e-6 && Math.abs(at[2].z - body.rear) < 1e-6)
  assert.ok(at.every((p) => Math.abs(p.y - body.wheel) < 1e-6))
  // The wheel's outer face is local +X: it must face away from the car on both sides.
  assert.ok(new THREE.Vector3(1, 0, 0).transformDirection(read(0)).x > 0.99)
  assert.ok(new THREE.Vector3(1, 0, 0).transformDirection(read(1)).x < -0.99)
  car.userData.update({ speed: 0, steer: 1, time: 0 })
  // A point on the leading edge of the right front tyre swings out to the right.
  const lead = new THREE.Vector3(0, 0, -1).transformDirection(read(0))
  assert.ok(lead.x > 0.3 && lead.z < 0)
  assert.ok(Math.abs(new THREE.Vector3(0, 0, -1).transformDirection(read(2)).x) < 1e-6, 'rear wheels stay straight')
  assert.ok(part(car, 'chassis').rotation.z === 0)
  // Rolling forward carries the top of each tyre toward the nose.
  car.userData.update({ speed: 10, steer: 0, time: 0, dt: 0.005 })
  for (const i of [0, 1, 2, 3]) assert.ok(new THREE.Vector3(0, 1, 0).transformDirection(read(i)).z < -0.01)
  car.userData.update({ speed: 30, steer: 1, time: 0, dt: 0.005 })
  assert.ok(part(car, 'chassis').rotation.z > 0, 'body rolls away from a right-hand turn')
})

test('lamps answer lights and brakes; sirens flash on police units only', () => {
  for (let vehicle = 0; vehicle < bodies.length; vehicle++)
    for (const detail of [1, 0]) {
      const car = buildCar({ ...stock, vehicle }, { detail })
      const { update } = car.userData
      update({})
      const dark = colours(car, 'lamps')
      update({ lights: true })
      const lit = colours(car, 'lamps')
      update({ lights: true, brake: true, speed: 20 })
      const braking = colours(car, 'lamps')
      assert.notDeepEqual(lit, dark)
      assert.notDeepEqual(braking, lit)
      update({})
      assert.deepEqual(colours(car, 'lamps'), dark)
      update({ siren: true, time: 0 })
      const left = colours(car, 'lamps')
      update({ siren: true, time: 4 / 12 })
      const right = colours(car, 'lamps')
      update({ siren: true, time: 1 / 12 })
      const gap = colours(car, 'lamps')
      if (police.includes(vehicle)) {
        assert.notDeepEqual(left, dark)
        assert.notDeepEqual(right, dark)
        assert.notDeepEqual(left, right)
        assert.deepEqual(gap, dark)
        assert.equal(car.userData.state.siren, true)
        if (detail) {
          update({ siren: true, time: 0 })
          const glow = colours(car, 'fx')
          update({ siren: false, time: 0 })
          assert.notDeepEqual(colours(car, 'fx'), glow)
        }
      } else {
        assert.deepEqual(left, dark)
        assert.deepEqual(right, dark)
      }
      update({ siren: false })
      assert.deepEqual(colours(car, 'lamps'), dark)
      car.userData.dispose()
    }
})

test('boost lights the exhaust and paint, glow and darkened undercover paint are honoured', () => {
  const car = buildCar({ ...stock, vehicle: 2, glow: 3 })
  car.userData.update({})
  const idle = colours(car, 'fx')
  car.userData.update({ boost: true, time: 0.01 })
  assert.notDeepEqual(colours(car, 'fx'), idle)
  const sum = (list) => list.reduce((a, b) => a + b, 0)
  const none = buildCar({ ...stock, vehicle: 2, glow: 0 })
  assert.ok(part(none, 'fx').geometry.attributes.position.count < part(car, 'fx').geometry.attributes.position.count)
  const red = sum(colours(buildCar({ ...stock, vehicle: 2, paint: 0 }), 'body'))
  const white = sum(colours(buildCar({ ...stock, vehicle: 2, paint: 7 }), 'body'))
  const undercover = sum(colours(buildCar({ ...stock, vehicle: 7, paint: 7 }), 'body'))
  assert.ok(white > red && undercover < white * 0.2)
})

test('dispose releases every geometry, material and the wheel instances', () => {
  const car = buildCar({ ...stock, vehicle: 6 })
  let released = 0
  car.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.addEventListener('dispose', () => released++)
    o.material.addEventListener('dispose', () => released++)
  })
  let meshes = 0
  car.traverse((o) => (meshes += o.isMesh ? 1 : 0))
  car.userData.dispose()
  assert.equal(released, meshes * 2)
  car.userData.dispose()
})

test('all neon colors clear city road layers and reach beyond the rear bumper', () => {
  // World car origins sit 7 cm above zero. The highest road in city.js is kind 0.
  const origin = 0.07, road = 0.05 + 12 * 0.004
  for (const build of factory.slice(0, playable)) {
    for (const [glow, hex] of lights.entries()) {
      const car = buildCar({ ...build, glow })
      const fx = part(car, 'fx')
      const { position, color } = fx.geometry.attributes
      const idle = Array.from(color.array)
      if (!glow) {
        assert.ok(idle.every((x) => x === 0))
      } else {
        const expected = new THREE.Color(hex)
        const observed = new THREE.Color().fromBufferAttribute(color, 0)
        const intensity = Math.max(observed.r, observed.g, observed.b) / Math.max(expected.r, expected.g, expected.b)
        assert.ok(intensity > 0.25)
        expected.multiplyScalar(intensity)
        for (const channel of ['r', 'g', 'b']) assert.ok(Math.abs(expected[channel] - observed[channel]) < 1e-5)
        const height = position.getY(0)
        assert.ok(height + origin > road && height < 0.1)
        let rear = 0
        for (let i = 0; i < position.count; i++)
          if (position.getY(i) === height) rear = Math.max(rear, position.getZ(i))
        assert.ok(rear > bodies[build.vehicle].length / 2 + 0.4)
        assert.equal(fx.material.depthWrite, false)
        assert.equal(fx.material.blending, THREE.AdditiveBlending)
        car.userData.update({ boost: true, time: 1 })
        car.userData.update({ boost: false, time: 2 })
        assert.deepEqual(colours(car, 'fx'), idle)
      }
      car.userData.dispose()
    }
  }
})

test('every playable Vector or Routes livery changes the clean body', () => {
  for (const build of factory.slice(0, playable)) {
    const clean = buildCar({ ...build, graphics: 0 })
    const design = buildCar({ ...build, graphics: 1 })
    assert.notDeepEqual(colours(clean, 'body'), colours(design, 'body'), 'vehicle ' + build.vehicle)
    clean.userData.dispose()
    design.userData.dispose()
  }
})

test('Veld 4×4 offers an open bed, a tonneau or a raised sports bar', () => {
  for (const wing of [0, 1, 2]) {
    const car = buildCar({ ...factory[3], wing })
    car.updateMatrixWorld(true)
    function height(z) {
      const ray = new THREE.Raycaster(new THREE.Vector3(0, 3, z), new THREE.Vector3(0, -1, 0))
      return ray.intersectObject(part(car, 'body'))[0].point.y
    }
    assert.ok(near(height(1.9), wing === 1 ? 1.14 : 0.92, 0.01))
    assert.equal(height(0.88) > 1.6, wing === 2)
    car.userData.dispose()
  }
})

test('crash dents reach the shader uniforms, break the lamps on the side struck and knock wheels out', () => {
  const car = buildCar({ ...stock, vehicle: 10 }, { detail: 2 })
  const u = car.getObjectByName('body').material.userData.dent
  assert.equal(car.userData.dents(), null)
  // The same uniforms move the glass, lamps and plates with the panels.
  assert.equal(car.getObjectByName('glass').material.userData.dent, u)
  const box = u.uDentBox.value
  assert.ok(box.x > 0.8 && box.x < 0.92 && Math.abs(box.y - 2.03) < 0.1 && box.z > 1.3)
  car.userData.dents({ front: 0.5, left: 0.6, at: { front: 0.7, left: 0.6 } })
  assert.deepEqual(u.uDent.value.toArray(), [0.5, 0, 0.6, 0])
  assert.deepEqual(car.userData.broken.head, [false, false, true], 'the right headlamp, where the nose was struck')
  assert.deepEqual(car.userData.broken.tail, [false, false, false])
  // The left front wheel, by the struck door, is out of line; the rear ones are not.
  const wheels = car.getObjectByName('wheels'), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
  const yaw = (i) => { wheels.getMatrixAt(i, m); m.decompose(p, q, s); return new THREE.Euler().setFromQuaternion(q, 'YXZ').z }
  assert.ok(Math.abs(yaw(1)) > 0.05 && Math.abs(yaw(3)) < 1e-6)
  car.userData.dents({ rear: 1 })
  assert.deepEqual(car.userData.broken.tail, [true, true, true])
  car.userData.dents(null)
  assert.deepEqual(u.uDent.value.toArray(), [0, 0, 0, 0])
  assert.equal(car.userData.dents(), null)
  assert.ok(Math.abs(yaw(1)) < 1e-6)
})

test('worn parts show: steam, a bent wheel, a low ride and a smashed window; indicators blink', () => {
  const car = buildCar({ ...stock, vehicle: 1 }, { detail: 2 })
  const u = car.getObjectByName('body').material.userData.dent, chassis = car.getObjectByName('chassis'), rest = chassis.position.y
  assert.equal(car.getObjectByName('steam'), undefined, 'no steam until something is hurt')
  // A new car is whole: no dent anywhere, no window broken.
  for (const k of ['uDent', 'uDentAt', 'uDentGlass']) assert.deepEqual(u[k].value.toArray(), [0, 0, 0, 0], k)
  car.userData.wear({ smoke: 0.6, wobble: 0.4, sag: 1, windows: { left: true, right: 0 } }, { wheels: [0.8, 0, 0, 0] })
  assert.equal(car.getObjectByName('steam').visible, true)
  assert.deepEqual(u.uDentGlass.value.toArray(), [1, 0, 0, 0])
  car.userData.update({ speed: 0, time: 0 })
  assert.ok(chassis.position.y < rest - 0.05, 'sits low on tired springs')
  // The front left wheel (place() index 1) is out of line; the others are not.
  const wheels = car.getObjectByName('wheels'), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
  const lean = (i) => { wheels.getMatrixAt(i, m); m.decompose(p, q, s); return new THREE.Euler().setFromQuaternion(q, 'YXZ').z }
  assert.ok(Math.abs(lean(1)) > 0.05 && Math.abs(lean(0)) < 1e-6)
  car.userData.wear({}, {})
  assert.equal(car.getObjectByName('steam').visible, false)
  car.userData.update({ time: 0 })
  assert.ok(Math.abs(chassis.position.y - rest) < 1e-9)
  // Indicator lamps: amber, lit on the side signalled while the flash is on, both for hazards.
  const lamps = car.getObjectByName('lamps').geometry, colour = lamps.attributes.color, pos = lamps.attributes.position
  const lit = (side) => {
    let n = 0
    for (let i = 0; i < colour.count; i++) if (Math.sign(pos.getX(i)) === side && colour.getX(i) > 0.9 && colour.getY(i) > 0.35 && colour.getY(i) < 0.5 && colour.getZ(i) < 0.1) n++
    return n
  }
  car.userData.update({ time: 0.1, signal: -1 })
  assert.ok(lit(-1) > 0 && lit(1) === 0, 'left indicator on')
  car.userData.update({ time: 0.5, signal: -1 })
  assert.equal(lit(-1), 0, 'and off half a beat later')
  car.userData.update({ time: 0.1, hazard: true })
  assert.ok(lit(-1) > 0 && lit(1) > 0, 'hazards: both')
})
