// The Bergwind R (vehicle 21): a sports hatch with its own body.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Vector3 } from '../public/three.module.min.js'
import { bodies, buildCar } from '../public/cars3d.js'
import { factory, spec, stock, vehicles } from '../public/model.js'

const ID = 21
test('the Bergwind R sits between the hot hatch and the muscle saloon', () => {
  assert.equal(vehicles[ID].name, 'Bergwind R')
  const [hot, berg, coupe] = [10, ID, 2].map((vehicle) => spec({ ...stock, vehicle }))
  assert.ok(berg.top > hot.top && berg.grip > hot.grip && hot.acc > berg.acc)
  assert.ok(coupe.top > berg.top && berg.grip > coupe.grip)
  assert.ok(bodies[ID].height < bodies[10].height && bodies[ID].width > bodies[10].width)
})
test('it builds at every distance, inside the budgets, with every wing and kit', () => {
  for (const [detail, limit] of [[0, 1000], [1, 4600], [undefined, 32000]])
    for (const extra of [{}, { wing: 0 }, { wing: 2, kit: 2, front: 2, roof: 1, exhaust: 2 }]) {
      const car = buildCar({ ...factory[ID], glow: 0, ...extra }, { detail })
      let triangles = 0
      car.traverse((o) => {
        if (!o.isMesh) return
        const g = o.geometry
        triangles += ((g.index?.count ?? g.attributes.position.count) / 3) * (o.count ?? 1)
        for (const v of g.attributes.position.array) assert.ok(Number.isFinite(v))
      })
      assert.ok(triangles > 50 && triangles <= limit, `detail ${detail}: ${triangles}`)
      if (!extra.front && detail !== undefined) {
        const size = new Box3().setFromObject(car).getSize(new Vector3())
        assert.ok(size.y < 1.5 && size.z < 5.2, JSON.stringify(size))
      }
      car.userData.dispose()
    }
})
