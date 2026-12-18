// Ground heights, laying geometry on them, and driving over bridges. Synthetic data, no map pack needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Terrain, drape } from '../public/terrain.js'
import { City, makeCar, drive, street, Traffic, along } from '../public/roam.js'

// A 6 × 6 grid of 50 m cells: a ramp rising 1 m per cell eastwards with a 4 m bump at one sample.
function hills() {
  const cols = 7, rows = 7, data = new Int16Array(cols * rows)
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) data[j * cols + i] = 15000 + i * 10 + (i === 3 && j === 3 ? 40 : 0)
  return new Terrain({ spacing: 50, x0: 0, y0: 0, cols, rows, unit: 0.1, min: 15000, max: 15100 }, data.buffer)
}
const spec = street({ top: 50, acc: 9, grip: 1, power: 8, duration: 3 })

test('heights follow the two triangles of each cell and are continuous across them', () => {
  const t = hills()
  assert.equal(t.datum, 1505)
  assert.ok(Math.abs(t.sea(t.height(0, 0)) - 1500) < 1e-6)
  assert.ok(Math.abs(t.sea(t.height(150, -150)) - 1507) < 1e-6) // the bump: 1503 + 4
  assert.ok(Math.abs(t.sea(t.height(25, -10)) - 1500.5) < 1e-6)
  // Along the diagonal both triangles give the same height.
  for (let k = 0; k <= 10; k++) {
    const x = 100 + k * 5, z = -(150 - k * 5)
    assert.ok(Math.abs(t.height(x - 1e-7, z) - t.height(x + 1e-7, z)) < 1e-4)
  }
  // Outside the grid the edge value continues.
  assert.ok(Math.abs(t.sea(t.height(-500, 500)) - 1500) < 1e-6)
  const flat = new Terrain()
  assert.equal(flat.height(123, -456), 0)
})

test('draped triangles lie exactly on the ground and keep their area and attributes', () => {
  const t = hills()
  // One large triangle across many cells, 0.05 m above the ground, with a per-vertex attribute.
  const position = [20, 0.05, -20, 260, 0.05, -40, 120, 0.05, -270]
  const colour = [1, 0, 0, 0, 1, 0, 0, 0, 1]
  const out = drape(t, position, [{ data: colour, size: 3 }])
  const n = out.position.length / 9
  assert.ok(n > 30, 'cut into ' + n)
  let area = 0
  for (let i = 0; i < n; i++) {
    const p = out.position.slice(i * 9, i * 9 + 9)
    area += Math.abs((p[3] - p[0]) * (p[8] - p[2]) - (p[6] - p[0]) * (p[5] - p[2])) / 2
    for (let v = 0; v < 3; v++) {
      assert.ok(Math.abs(p[3 * v + 1] - t.height(p[3 * v], p[3 * v + 2]) - 0.05) < 1e-4)
      const c = out.extras[0].slice(i * 9 + v * 3, i * 9 + v * 3 + 3)
      assert.ok(Math.abs(c[0] + c[1] + c[2] - 1) < 1e-6)
    }
    // The middle of every piece is on the ground too: no piece straddles a fold.
    const mx = (p[0] + p[3] + p[6]) / 3, mz = (p[2] + p[5] + p[8]) / 3, my = (p[1] + p[4] + p[7]) / 3
    assert.ok(Math.abs(my - t.height(mx, mz) - 0.05) < 1e-3)
    assert.ok(out.normal[i * 9 + 1] > 0.9)
  }
  const whole = Math.abs((260 - 20) * (-270 + 20) - (120 - 20) * (-40 + 20)) / 2
  assert.ok(Math.abs(area - whole) < 0.01, area + ' vs ' + whole)
})

// Two streets on one tile: a ground street running east at north = 100, and a bridge over it
// running north at east = 150, rising to 6.5 m over the crossing.
function crossing() {
  const city = new City(hills())
  const P = (pts) => pts.flatMap(([x, y]) => [x * 10, y * 10])
  city.add(0, 0, {
    n: ['Low Street', 'High Bridge'],
    r: [
      [3, 0, 0, 80, 2, 0, 60, P([[20, 100], [150, 100], [280, 100]])],
      [3, 1, 2, 80, 2, 1, 60, P([[150, 10], [150, 30], [150, 50], [150, 70], [150, 90], [150, 110], [150, 130], [150, 150], [150, 170], [150, 190]]), [0, 0, 22, 44, 65, 65, 44, 22, 0, 0]],
    ],
    b: [[60, 0, 0, 0, -1, P([[60, 30], [80, 30], [80, 50], [60, 50]])]],
  })
  return city
}

test('a car climbs a bridge, and a car on the street below passes under it', () => {
  const city = crossing(), t = city.terrain
  const up = makeCar(150, -12, 0)
  const env = { grip: 1, dt: 1 / 120 }
  let top = -Infinity
  for (let i = 0; i < 120 * 14 && -up.z < 185; i++) {
    drive(up, { gas: 0.6, brake: 0, dir: 0 }, spec, env, city)
    top = Math.max(top, up.y - t.height(up.x, up.z))
  }
  assert.ok(-up.z >= 185, 'crossed, north ' + -up.z)
  assert.ok(top > 6.2 && top < 7.6, 'deck height ' + top)
  assert.ok(Math.abs(up.y - t.height(up.x, up.z)) < 0.05, 'back on the ground')
  assert.equal(up.air, 0)

  const under = makeCar(40, -100, Math.PI / 2)
  let high = 0
  for (let i = 0; i < 120 * 14 && under.x < 260; i++) {
    drive(under, { gas: 0.6, brake: 0, dir: 0 }, spec, env, city)
    high = Math.max(high, under.y - t.height(under.x, under.z))
  }
  assert.ok(under.x >= 260)
  assert.ok(high < 0.05, 'stayed on the street, rose ' + high)
  // The two are at the same place on the map but not at the same height.
  const mid = city.nearestRoad(150, -100, 10, undefined, t.height(150, -100))
  assert.equal(mid.e.name, 'Low Street')
  assert.equal(city.nearestRoad(150, -100, 10, undefined, t.height(150, -100) + 6.5).e.name, 'High Bridge')
})

test('the parapet holds a glancing car, and a square hit at speed goes over the side', () => {
  const city = crossing(), t = city.terrain
  const env = { grip: 1, dt: 1 / 120 }
  const slow = makeCar(150, -100, 0.5)
  slow.y = city.surface(150, -100, 9999).y
  assert.ok(slow.y - t.height(150, -100) > 6)
  Object.assign(slow, { vx: Math.sin(0.5) * 9, vz: -Math.cos(0.5) * 9 })
  for (let i = 0; i < 120; i++) drive(slow, { gas: 0.3, brake: 0, dir: 0 }, spec, env, city)
  assert.ok(Math.abs(slow.x - 150) < 4.5 && slow.deck > 1, 'kept on the deck at x ' + slow.x)

  const fast = makeCar(150, -100, Math.PI / 2)
  fast.y = city.surface(150, -100, 9999).y
  Object.assign(fast, { vx: 22, vz: 0 })
  let flew = 0, landed = 0
  for (let i = 0; i < 360; i++) {
    drive(fast, { gas: 0, brake: 0, dir: 0 }, spec, env, city)
    flew = Math.max(flew, fast.air)
    landed = Math.max(landed, fast.landed)
  }
  assert.ok(fast.x > 156, 'left the deck, x ' + fast.x)
  assert.ok(flew > 0.5 && landed > 6, 'fell ' + flew + ' s, landing ' + landed)
  assert.ok(Math.abs(fast.y - t.height(fast.x, fast.z)) < 0.05)
  assert.ok(fast.damage > 0.05)
})

test('traffic rides at the height of its street', () => {
  const city = crossing(), traffic = new Traffic(city, 40, 3)
  traffic.target = 30
  for (let i = 0; i < 600; i++) traffic.update(1 / 30, { x: 9e3, z: 9e3 }, {})
  assert.ok(traffic.n > 10)
  let raised = 0
  for (let i = 0; i < traffic.n; i++) {
    // Never below the ground it stands over. The deck is level across its width while the hill
    // under it slopes, so its height is measured from the ground at the street's centre line. The
    // deck runs straight between mapped points over curved ground, so midway it stands a little
    // above the 6.5 m lift of the data: 7 m is the bound.
    const above = traffic.y[i] - city.terrain.height(traffic.x[i], traffic.z[i])
    const mid = along(traffic.edge[i], traffic.s[i]), deck = traffic.y[i] - city.terrain.height(mid.x, mid.z)
    assert.ok(above > -0.01 && deck < 7, `above ${above.toFixed(2)}, deck ${deck.toFixed(2)}`)
    if (above > 3) { raised++; assert.equal(traffic.edge[i].name, 'High Bridge') }
  }
  assert.ok(raised > 0)
})

test('a fallen building stops blocking and its key survives a reload of the tile', () => {
  const city = crossing(), env = { grip: 1, dt: 1 / 120 }
  const b = city.tiles.get('0_0').buildings[0]
  const ram = () => {
    const c = makeCar(8, -40, Math.PI / 2)
    let hit = 0
    for (let i = 0; i < 1400; i++) { drive(c, { gas: 1, brake: 0, dir: 0 }, spec, env, city); hit = Math.max(hit, c.impact) }
    return { c, hit }
  }
  const first = ram()
  assert.ok(first.hit > 3 && first.c.x < 60, 'stopped by the wall at ' + first.c.x + ' hit ' + first.hit)
  city.fell(b)
  const second = ram()
  assert.ok(second.c.x > 70, 'drove through the rubble to ' + second.c.x)
  assert.equal(city.inBuilding(70, -40), null)
  assert.equal(city.inBuilding(70, -40, true), b)
  const data = { b: [[60, 0, 0, 0, -1, [600, 300, 800, 300, 800, 500, 600, 500]]] }
  city.remove(0, 0)
  assert.equal(city.add(0, 0, data).buildings[0].down, true)
})

test('a railway bridge carries its lift as scenery and does not become a road', () => {
  const city = new City(hills())
  const tile = city.add(0, 0, {
    n: [],
    r: [],
    // Rail along x at 100 m north, rising to 6 m in the middle. A second, flat line has no lift.
    l: [
      [0, 2, [0, 1000, 1000, 1000, 2000, 1000], [0, 60, 0]],
      [0, 0, [0, 2000, 2000, 2000]],
      [0, 0, [0, 3000, 2000, 3000], [0, 0]],
    ],
  })
  const [bridge, flat, zero] = tile.lines
  assert.deepEqual([...bridge.lift], [0, 6, 0])
  assert.ok(Math.abs(bridge.top[1] - (city.terrain.height(100, -100) + 6)) < 1e-4)
  assert.deepEqual([...bridge.blend], [0, 1, 0])
  assert.equal(bridge.len, 200)
  assert.equal(flat.lift, undefined)
  assert.equal(zero.lift, undefined)
  // Nothing to drive on: the surface under the deck is still the ground.
  assert.equal(city.edges.size, 0)
  assert.ok(Math.abs(city.surface(100, -100, 50).y - city.terrain.height(100, -100)) < 1e-6)
})

test('a building mapped across a street is carried over it and does not block the road', () => {
  const city = new City()
  const tile = city.add(0, 0, {
    n: ['Long Street'],
    // A residential street running east along 100 m north, and a service lane along 200 m north.
    r: [
      [6, 0, 0, 65, 2, 0, 60, [0, 1000, 3000, 1000]],
      [8, -1, 0, 40, 1, 0, 30, [0, 2000, 3000, 2000]],
    ],
    b: [
      [42, 0, 0, 11, -1, [900, 900, 1100, 900, 1100, 1100, 900, 1100]], // canopy across the street
      [90, 0, 0, 0, -1, [1500, 1200, 1700, 1200, 1700, 1400, 1500, 1400]], // beside the street
      [90, 0, 0, 0, -1, [900, 1900, 1100, 1900, 1100, 2100, 900, 2100]], // across the service lane only
    ],
  })
  const [canopy, beside, yard] = tile.buildings
  assert.equal(canopy.over, true)
  assert.ok(canopy.base >= 4.5 && canopy.h > canopy.base)
  assert.equal(beside.over, undefined)
  assert.equal(beside.base, 0)
  assert.equal(yard.over, undefined)
  // The street is open under the canopy, and the other two still stop a car.
  assert.equal(city.inBuilding(100, -100), null)
  assert.equal(city.inBuilding(160, -130), beside)
  assert.equal(city.inBuilding(100, -200), yard)
  const car = { x: 80, z: -100, vx: 20, vz: 0, y: 0 }
  assert.equal(city.collide(car, 1), 0)
  const stopped = { x: 148.5, z: -130, vx: 20, vz: 0, y: 0 }
  assert.ok(city.collide(stopped, 2) > 0)
})
