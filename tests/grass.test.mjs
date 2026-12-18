// Cover from the police (bushes, garden walls, tree crowns) and where grass grows. Synthetic data,
// no map pack needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { City } from '../public/roam.js'
import { plantCell, STRIDE } from '../public/grass.js'

// A residential street along 100 m north, a row of houses set back on its north side, a park south
// of it and a car park beside the park.
const houses = Array.from({ length: 24 }, (_, i) => {
  const x = 200 + i * 140
  return [45, 0, 0, 1, -1, [x, 1120, x + 100, 1120, x + 100, 1220, x, 1220]]
})
const suburb = {
  n: ['Long Street'],
  r: [[6, 0, 0, 65, 2, 0, 60, [0, 1000, 5000, 1000]]],
  b: houses,
  a: [
    [0, [500, 100, 3000, 100, 3000, 850, 500, 850]],
    [2, [3200, 300, 4200, 300, 4200, 800, 3200, 800]],
  ],
}
const onRoad = (city, x, z) => city.offRoad(x, z) <= 0

test('bushes grow in gardens and the park, never on the street or inside a house, the same every visit', () => {
  const city = new City()
  const tile = city.add(0, 0, suburb)
  const bushes = tile.bushes
  assert.ok(bushes.length > 10, `bushes: ${bushes.length}`)
  const garden = bushes.filter((b) => b.garden), park = bushes.filter((b) => !b.garden)
  assert.ok(garden.length > 3 && park.length > 3, `garden ${garden.length}, park ${park.length}`)
  for (const b of bushes) {
    assert.ok(city.offRoad(b.x, b.z) >= b.r + 1.2, `bush on the street or footpath at ${b.x}, ${b.z}`)
    assert.equal(city.inBuilding(b.x, b.z), null)
    assert.ok(b.h >= 0.9 && b.h <= 2.8 && b.r >= 0.5 && b.r <= 1.8)
  }
  // Garden shrubs stand north of the street, by the houses; park shrubs in the park.
  for (const b of garden) assert.ok(-b.z > 103, `garden bush at ${-b.z} m north`)
  for (const b of park) assert.ok(-b.z >= 10 && -b.z <= 85 && b.x >= 50 && b.x <= 300)
  city.remove(0, 0)
  const again = city.add(0, 0, suburb).bushes
  assert.deepEqual(again.map((b) => [b.x, b.z, b.r, b.h]), bushes.map((b) => [b.x, b.z, b.r, b.h]))
})

test('a bush or a garden wall breaks the police sight line; the camera only minds buildings', () => {
  const city = new City()
  const tile = city.add(0, 0, suburb)
  const b = tile.bushes.find((b) => !b.garden && b.h >= 1.3)
  assert.ok(b)
  // A line straight through the bush is blocked; one 6 m beside it is not.
  assert.equal(city.blocked(b.x - 20, b.z, b.x + 20, b.z), true)
  assert.equal(city.blocked(b.x - 20, b.z, b.x + 20, b.z, 2.2, false), false)
  const clear = !tile.bushes.some((o) => o !== b && Math.abs(o.z - (b.z + 6)) < o.r + 0.2 && Math.abs(o.x - b.x) < 21)
  if (clear) assert.equal(city.blocked(b.x - 20, b.z + 6, b.x + 20, b.z + 6), false)
  // Garden walls between 1.6 and 2.2 m block the police but not the camera.
  const wall = tile.buildings.find((w) => w.made === 'wall' && w.h > 1.6)
  if (wall) {
    const mx = (wall.pts[0] + wall.pts[2]) / 2, mz = (wall.pts[1] + wall.pts[3]) / 2
    assert.equal(city.blocked(mx, mz + 10, mx, mz - 10), true)
    if (wall.h <= 2.2) assert.equal(city.blocked(mx, mz + 10, mx, mz - 10, 2.2, false), false)
  }
})

test("a tree's crown hides a car under it from the air", () => {
  const city = new City()
  const tile = city.add(0, 0, suburb)
  city.addCrown(tile, 120, -50, 3, 11)
  assert.ok(city.coverAt(121, -51, true))
  assert.equal(city.coverAt(125, -50, true), null)
  // A crown is not a bush: it does not block a sight line along the ground.
  assert.equal(city.coverAt(120, -50, false)?.crown, undefined)
  city.remove(0, 0)
  city.add(0, 0, suburb)
  assert.equal(city.coverAt(121, -51, true), null)
})

test('grass grows off the street, out of houses and car parks, thick on green ground and thin on paving', () => {
  const city = new City()
  city.add(0, 0, suburb)
  const height = () => 0
  const green = (x, z, out) => { out[0] = 70; out[1] = 110; out[2] = 50; return true }
  const grey = (x, z, out) => { out[0] = 150; out[1] = 150; out[2] = 148; return true }
  let total = 0
  for (let cx = 0; cx < 20; cx++)
    for (const cz of [-6, -5, -4, -3]) {
      const d = plantCell(cx, cz, { city, height, sample: green })
      assert.deepEqual(Array.from(d), Array.from(plantCell(cx, cz, { city, height, sample: green })))
      for (let i = 0; i < d.length; i += STRIDE) {
        const x = d[i], z = d[i + 2]
        total++
        assert.ok(!onRoad(city, x, z) && city.offRoad(x, z) >= 1.3, `tuft on the street or footpath at ${x}, ${z}`)
        assert.equal(city.inBuilding(x, z), null)
        assert.ok(!(x > 320 && x < 420 && -z > 30 && -z < 80), 'tuft in the car park')
        assert.ok(d[i + 5] > 0.1 && d[i + 5] < 0.8 && d[i + 4] > 0.2 && d[i + 4] < 0.7)
        // Taller than wide, except a mown tuft.
        if (d[i + 5] > 0.27) assert.ok(d[i + 5] > d[i + 4] * 0.85)
      }
    }
  assert.ok(total > 2000, `tufts: ${total}`)
  let paved = 0
  for (let cx = 0; cx < 20; cx++) for (const cz of [-6, -5, -4, -3]) paved += plantCell(cx, cz, { city, height, sample: grey }).length / STRIDE
  assert.ok(paved < total * 0.12, `on paving: ${paved} of ${total}`)
  // Mown lawns by the houses, long grass in the open.
  const lawn = plantCell(3, -5, { city, height, sample: green }), veld = plantCell(4, -2, { city, height, sample: green })
  const mean = (d) => { let s = 0; for (let i = 5; i < d.length; i += STRIDE) s += d[i]; return s / (d.length / STRIDE) }
  if (lawn.length && city.cell(3, -5)?.walls.length) assert.ok(mean(lawn) < mean(veld), `lawn ${mean(lawn)} veld ${mean(veld)}`)
  // A cell whose tile is not in has none.
  assert.equal(plantCell(100, 100, { city, height }).length, 0)
})

test('grass grows where the ground shader draws grass: on green ground, not on red earth or grey paving', async () => {
  const { groundCover } = await import('../public/grass.js')
  const lin = (v) => (v / 255) ** 2.2
  const at = (rgb) => {
    let grass = 0
    for (let i = 0; i < 400; i++) grass += groundCover((i % 20) * 7.3, Math.floor(i / 20) * 6.1, rgb.map(lin)).grass
    return grass / 400
  }
  const green = at([70, 110, 50]), red = at([170, 95, 60]), grey = at([150, 150, 148])
  assert.ok(green > 0.75, `green ${green}`)
  assert.ok(red < 0.35 && red < green - 0.4, `red earth ${red}`)
  assert.ok(grey < green - 0.3, `paving ${grey}`)
  // Green ground gives green turf, dry ground straw.
  const fresh = groundCover(3, 4, [70, 110, 50].map(lin)), straw = groundCover(3, 4, [185, 165, 120].map(lin))
  assert.ok(fresh.colour[1] > fresh.colour[0] && straw.colour[0] > straw.colour[2] * 1.4)
  assert.deepEqual(groundCover(3, 4, [70, 110, 50].map(lin)), fresh)
})

test('stopped in a bush the car is lost to a unit across it; moving, or with the unit close, it is seen', async () => {
  const { Pursuit, makeCar, street } = await import('../public/roam.js')
  const { spec, stock } = await import('../public/model.js')
  const s = street(spec(stock)), env = { grip: 1, dt: 1 / 120 }
  const city = new City()
  const tile = city.add(0, 0, suburb)
  const b = tile.bushes.find((b) => !b.garden && b.h >= 1.3 && b.x > 100 && b.x < 250)
  assert.ok(b)
  const player = makeCar(b.x, b.z, 0)
  const chase = new Pursuit(city)
  chase.raise(1)
  chase.update(env.dt, player, s, env)
  assert.ok(chase.units.length >= 1)
  // One unit 30 m west across the bush, parked; any others far off.
  const place = (d) => chase.units.forEach((u, i) => Object.assign(u.car, i ? { x: 4000, z: 4000 } : { x: b.x - d, z: b.z, vx: 0, vz: 0, speed: 0 }))
  const look = (speed) => { player.vx = speed; player.vz = 0; player.speed = speed; chase.update(env.dt, player, s, env); return chase.seen }
  place(30)
  assert.equal(city.blocked(b.x - 30, b.z, b.x, b.z), true)
  assert.equal(look(0), false, 'stopped in the bush')
  place(30)
  assert.equal(look(12), true, 'driving off, heard and glimpsed')
  place(8)
  assert.equal(look(0), true, 'a unit right beside the bush')
  // Without the bush the same unit sees the stopped car.
  const bare = new City()
  bare.scenery = false
  bare.add(0, 0, suburb)
  const open = new Pursuit(bare)
  const p2 = makeCar(b.x, b.z, 0)
  open.raise(1)
  open.update(env.dt, p2, s, env)
  open.units.forEach((u, i) => Object.assign(u.car, i ? { x: 4000, z: 4000 } : { x: b.x - 30, z: b.z, vx: 0, vz: 0, speed: 0 }))
  open.update(env.dt, p2, s, env)
  assert.equal(open.seen, true)
})
