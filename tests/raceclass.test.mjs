// The classes of the cars (public/raceclass.js), and whether what it says of their tyres is true on the road.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CLASSES, indexOf, letterFor, letterOf, spare, fits } from '../public/raceclass.js'
import { factory, spec, stock, vehicles } from '../public/model.js'
import { difficulty } from '../public/racepay.js'
import { sprints, ROADS, REACH, idealTime } from '../public/sprints.js'
import { plan, join, Racer, at, locate } from '../public/freeway.js'
import { rivals } from '../public/rivals.js'
import { street, drive, makeCar } from '../public/handling.js'
import { projection } from '../public/geo.js'
import { manifest, tile } from './tiles.mjs'

const car = (name, more = {}) => { const vehicle = vehicles.findIndex((v) => v.name.startsWith(name)); return { ...stock, vehicle, ...factory[vehicle], ...more } }

test('a car has the class it drives like, and parts move it up', () => {
  assert.deepEqual(['Vaya', 'Spaza GT', 'Highveld', 'Ingwe', 'Igoli'].map((n) => letterOf(car(n))), ['D', 'C', 'A', 'S', 'S'])
  for (const n of ['Vaya', 'Spaza GT', 'Kairo']) {
    const tuned = car(n, { engine: 2, tyres: 1 })
    assert.ok(indexOf(tuned) > indexOf(car(n)) && CLASSES.indexOf(letterOf(tuned)) > CLASSES.indexOf(letterOf(car(n))), n)
  }
  assert.deepEqual([0, 219, 220, 999].map(letterFor), ['D', 'D', 'C', 'S'])
  assert.ok(fits(car('Vaya'), null) && fits(car('Vaya'), ['D', 'C']) && !fits(car('Vaya'), ['B', 'A', 'S']))
})

test('the crews of the hardest races take bends quicker than others and still hold the road', async () => {
  const proj = projection(manifest.projection), DT = 1 / 60, { over, pick } = difficulty('legend')
  for (const id of ['jozi-gold', 'hillbrow']) {
    const c = sprints.find((x) => x.id === id), gates = c.gates.map(([lat, lon], i) => ['G' + i, ...proj.world(lat, lon)])
    const line = join(await plan(gates, async (x, y) => tile(x, y), { roads: ROADS, reach: REACH })), ideal = idealTime(line, { top: 62 })
    const field = rivals(3 * pick, 7, { level: 1 }).sort((a, b) => indexOf(b.build) - indexOf(a.build)).slice(0, 3)
    for (const rv of field) {
      const tune = street(spec(rv.build)), r = new Racer(rv, line, 0, -2, tune, { pace: 0.98, corner: 1 + over * spare(tune.grip) }), p = at(line, 0, -2)
      r.car = makeCar(p.x, p.z, p.h)
      let time = 0, wide = 0
      while (r.s < line.len - 3 && time < ideal * 2) {
        drive(r.car, r.steer(DT, 1, [], [-2]), tune, { grip: 1, dt: DT, assist: 1, corner: 1 }, null)
        wide = Math.max(wide, Math.abs(locate(line, r.car.x, r.car.z, r.s).off + 2))
        time += DT
      }
      const who = `${id}: ${rv.name} in ${vehicles[rv.build.vehicle].name}, grip ${tune.grip.toFixed(2)}`
      assert.ok(time < ideal, `${who} needs ${(time / ideal).toFixed(2)} of the ideal`)
      assert.ok(wide < 9, `${who} was ${wide.toFixed(1)} m off its lane`)
    }
  }
})
