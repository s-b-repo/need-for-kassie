// Protection parts (model.js 'armour', 'glass', 'casing'): what they cost the car, what they save it from,
// and that builds saved before them still load.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parts, protection, later, stock, factory, spec, known, whole, valid } from '../public/model.js'
import { City, Pursuit, makeCar, drive, street, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { manifest, load } from './tiles.mjs'

test('protection parts exist, default to none, and old builds still load', () => {
  assert.deepEqual(protection, ['armour', 'glass', 'casing'])
  for (const k of protection) {
    assert.equal(parts[k].length, 3, k)
    assert.equal(stock[k], 0, k)
    assert.ok(!later.includes(k), k + ' is not a looks-only part')
  }
  // A build saved before protection existed: valid, and whole() fills the parts in as none.
  const old = Object.fromEntries(Object.entries(factory[3]).filter(([k]) => !protection.includes(k)))
  assert.ok(known(old) && valid(old))
  assert.deepEqual(protection.map((k) => whole(old)[k]), [0, 0, 0])
  assert.ok(!known({ ...stock, armour: 3 }), 'no fourth armour')
  // The spec of a build without protection is what it always was.
  const plain = spec(factory[2])
  assert.equal(plain.armour, 0)
  assert.equal(plain.casing, 0)
  assert.deepEqual(spec(old), spec(whole(old)))
})

test('armour and solid tyres cost speed and grip; armour takes damage off', () => {
  const base = spec({ ...factory[2] })
  const plated = spec({ ...factory[2], armour: 1 }), armoured = spec({ ...factory[2], armour: 2 })
  assert.ok(plated.top < base.top && armoured.top < plated.top)
  assert.ok(plated.acc < base.acc && armoured.acc < plated.acc)
  assert.deepEqual([base.armour, plated.armour, armoured.armour], [0, 0.3, 0.5])
  const runflat = spec({ ...factory[2], casing: 1 }), solid = spec({ ...factory[2], casing: 2 })
  assert.equal(runflat.top, base.top)
  assert.ok(runflat.grip < base.grip && solid.grip < runflat.grip && solid.top < base.top)
  assert.equal(spec({ ...factory[2], glass: 2 }).top, base.top, 'glass weighs nothing worth counting')
  // The same crash into a wall, with and without armour: the plated car comes out with less damage.
  const proj = projection(manifest.projection)
  const [x, z] = proj.world(-26.2044, 28.0456)
  const city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
  const crash = (s) => {
    const r = city.nearestRoad(x, z, 200, (e) => e.kind < 8)
    const c = makeCar(r.x, r.z, r.h)
    // Head across the road at speed until something stops the car.
    c.h = r.h + Math.PI / 2
    for (let i = 0; i < 120 * 8 && c.damage < 1; i++) drive(c, { gas: 1, brake: 0, dir: 0, boost: true }, s, { dt: 1 / 120, grip: 1 }, city)
    return c.damage
  }
  const bare = crash(street(base)), heavy = crash(street({ ...base, armour: armoured.armour }))
  assert.equal(street(armoured).armour, 0.5, 'street() keeps the armour')
  assert.ok(bare > 0.05, 'the crash does some damage: ' + bare)
  assert.ok(heavy < bare * 0.75, `armour takes damage off: ${heavy} against ${bare}`)
})

test('a spike strip flattens air tyres for 26 s, run-flats for 8 s and solid rubber not at all', () => {
  const proj = projection(manifest.projection)
  const [x, z] = proj.world(-26.2044, 28.0456)
  const city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
  const r = city.nearestRoad(x, z, 200, (e) => e.kind < 8)
  const env = { dt: 1 / 120, grip: 1 }
  const result = (casing) => {
    const s = street(spec({ ...factory[2], casing }))
    const chase = new Pursuit(city, 5)
    chase.heat = 6.5
    const player = makeCar(r.x, r.z, r.h)
    player.y = r.y
    player.speed = 20
    chase.stinger = { x: r.x, z: r.z, y: r.y, h: r.h, half: 6, age: 0, hit: false }
    chase.stingIn = 99
    chase.update(env.dt, player, s, env)
    return { flat: player.flat, news: [...chase.news] }
  }
  const air = result(0), runflat = result(1), solid = result(2)
  assert.equal(air.flat, 26)
  assert.ok(air.news.includes('spiked'))
  assert.equal(runflat.flat, 8)
  assert.equal(solid.flat, 0)
  assert.ok(solid.news.includes('spikes-held') && !solid.news.includes('spiked'))
})
