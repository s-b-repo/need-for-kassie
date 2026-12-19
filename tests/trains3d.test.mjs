// trains3d.js: commuter and rapid-rail train cars, from tools/train_assets.py's pack, to trains.js's
// sizes: commuter 20 x 2.9 x 3.9 m with 0.7 m gaps, rapid 24 x 3.0 x 4.0 m with 0.8 m gaps, bogies at
// +-0.35 of the length, under 2,000 triangles a car, front at +z for its instanced draw.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BOARD_TEXT, TRAIN_CARS, buildTrainCar, carInfo, readTrains, trainGeometry, trainParts, trainsReady, useTrains } from '../public/trains3d.js'

const meta = JSON.parse(readFileSync(new URL('../public/assets/train-props.json', import.meta.url), 'utf8'))
const bin = readFileSync(new URL('../public/assets/train-props.bin', import.meta.url))
const buffer = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)
const pack = readTrains(meta, buffer)
const SPEC = {
  commuter: { length: 20, width: 2.9, height: 3.9, gap: 0.7, gauge: 1.067 },
  rapid: { length: 24, width: 3.0, height: 4.0, gap: 0.8, gauge: 1.435 },
}

function points(g) {
  const out = [], pos = g.attributes.position, idx = g.index
  for (let t = 0; t < idx.count; t++) { const i = idx.getX(t); out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]) }
  return out
}

test('nothing is built before the pack is in', () => {
  assert.equal(trainsReady(), false)
  for (const fn of [buildTrainCar, carInfo, trainParts, trainGeometry]) assert.equal(fn('commuter-cab'), null)
})

test('every car is to trains.js\'s size and budget, on its rails, its bogies at 0.35 of its length', () => {
  assert.deepEqual(Object.keys(pack.cars).sort(), [...TRAIN_CARS].sort())
  for (const name of TRAIN_CARS) {
    const p = pack.props[name], c = pack.cars[name], want = SPEC[name.split('-')[0]]
    assert.ok(p.triangles <= 2000, name + ' ' + p.triangles)
    const pts = points(p.shell)
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]), zs = pts.map((q) => q[2])
    assert.equal(c.length, want.length)
    assert.equal(c.width, want.width)
    assert.equal(c.gap, want.gap)
    assert.equal(c.gauge, want.gauge)
    assert.ok(Math.max(...xs) <= want.width / 2 + 0.02 && Math.min(...xs) >= -want.width / 2 - 0.02, name + ' width')
    assert.ok(Math.max(...ys) <= want.height + 0.005, name + ' height ' + Math.max(...ys))
    assert.ok(Math.abs(Math.max(...ys) - c.height) < 0.01)
    for (const b of c.bogies) assert.ok(Math.abs(Math.abs(b) - 0.35 * want.length) < 0.01, name + ' bogie ' + b)
    // Wheel treads on the rails' top, on the gauge, at the bogies.
    assert.ok(Math.min(...ys) > -0.02 && Math.min(...ys) < 0.03, name + ' on the rails ' + Math.min(...ys))
    const low = pts.filter((q) => q[1] < 0.05)
    assert.ok(low.length > 0)
    for (const [x, , z] of low) {
      assert.ok(Math.abs(Math.abs(x) - c.gauge / 2) < 0.08, name + ' wheel off the rail at x ' + x)
      assert.ok(c.bogies.some((b) => Math.abs(z - b) < 1.6), name + ' wheel away from a bogie at z ' + z)
    }
    // Couplers reach half the gap: coupled cars meet face to face, length + gap apart.
    assert.ok(Math.abs(c.coupler - (want.length + want.gap) / 2) < 1e-9)
    assert.ok(Math.abs(Math.max(...zs) - c.coupler) < 0.01, name + ' inner coupler ' + Math.max(...zs) + ' vs ' + c.coupler)
    if (!c.cab) assert.ok(Math.abs(-Math.min(...zs) - c.coupler) < 0.01, name + ' far coupler')
    assert.ok(Math.abs(-Math.min(...zs) - c.nose) < 0.01)
    assert.equal(c.pantograph, name.endsWith('-mid'))
    if (c.pantograph) assert.ok(c.height > pack.cars[name.replace('-mid', '-cab')].height + 0.05, name)
  }
})

test('cab cars have head and tail lamps on the front face and a board; middle cars have neither', () => {
  for (const name of TRAIN_CARS) {
    const p = pack.props[name], c = pack.cars[name]
    if (!c.cab) {
      assert.equal(p.lamp, null, name)
      assert.equal(p.decal, null, name)
      continue
    }
    const ids = new Set(), lamp = p.lamp, idx = lamp.index
    for (let t = 0; t < idx.count; t++) {
      const i = idx.getX(t)
      ids.add(lamp.attributes.aLamp.getX(i))
      assert.ok(lamp.attributes.position.getZ(i) < -c.length / 2, name + ' lamp z')
      assert.ok(lamp.attributes.normal.getZ(i) < -0.9, name + ' lamp faces forward')
    }
    assert.deepEqual([...ids].sort(), [0, 1])
    const uv = p.decal.attributes.uv, di = p.decal.index
    const cell = pack.boards[name.split('-')[0]]
    for (let t = 0; t < di.count; t++) {
      const i = di.getX(t)
      assert.ok(uv.getX(i) >= cell[0] - 1e-4 && uv.getX(i) <= cell[2] + 1e-4 && uv.getY(i) >= cell[1] - 1e-4 && uv.getY(i) <= cell[3] + 1e-4, name + ' board uv')
      assert.ok(p.decal.attributes.normal.getZ(i) < -0.3, name + ' board faces forward')
    }
  }
})

test('liveries and boards are invented', () => {
  const banned = /prasa|metro\s*rail|gautrain|shosholoza|transnet|spoornet|bombardier|alstom|siemens|stadler/i
  for (const file of ['../public/trains3d.js', '../tools/train_assets.py']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(#|\/\/)/.test(l)).join('\n')
    assert.ok(!banned.test(text), file + ' names a real operator or maker outside its comments')
  }
  for (const text of Object.values(BOARD_TEXT)) assert.ok(!banned.test(text), text)
})

test('trainGeometry: one geometry a car for instancing, front at +z, lamps and boards marked', () => {
  useTrains(meta, buffer)
  assert.equal(trainsReady(), true)
  for (const name of TRAIN_CARS) {
    const g = trainGeometry(name), c = carInfo(name), p = pack.props[name]
    assert.equal(trainGeometry(name), g, 'cached')
    for (const k of ['position', 'normal', 'color', 'coat', 'aGlow']) assert.ok(g.attributes[k], name + ' ' + k)
    const tris = g.index.count / 3
    assert.equal(tris, p.triangles, 'every face of the car in one draw')
    // Turned round: the front (the nose, or for a middle car either end) is at +z.
    assert.ok(Math.abs(g.boundingBox.max.z - c.nose) < 0.01, name + ' front at +z')
    assert.ok(Math.abs(g.boundingBox.min.z + c.coupler) < 0.01, name + ' tail coupler at -z')
    assert.ok(g.boundingBox.min.y > -0.02 && g.boundingBox.max.y <= SPEC[name.split('-')[0]].height + 0.005)
    const glow = g.attributes.aGlow, col = g.attributes.color, nor = g.attributes.normal, pos = g.attributes.position
    const seen = new Set()
    for (let t = 0; t < g.index.count; t++) {
      const i = g.index.getX(t), k = glow.getX(i)
      seen.add(k)
      if (k === 1 || k === 2) {
        assert.ok(pos.getZ(i) > c.length / 2 && nor.getZ(i) > 0.9, name + ' lamp at the front, facing +z')
        if (k === 1) assert.ok(col.getX(i) > 0.9 && col.getZ(i) > 0.8, 'head lamps white')
        else assert.ok(col.getX(i) > 0.7 && col.getY(i) < 0.1, 'tail lamps red')
      }
    }
    assert.deepEqual([...seen].sort(), c.cab ? [0, 1, 2, 3] : [0])
    // A middle car's right side (-x when it faces +z) and left look alike; spot-check the turn on
    // the doors: they straddle z = +-5 (commuter) or +-6 (rapid) on both sides either way.
    const doors = name.startsWith('commuter') ? 5 : 6
    let near = 0
    for (let i = 0; i < pos.count; i++) if (Math.abs(Math.abs(pos.getZ(i)) - doors) < 0.8 && Math.abs(pos.getX(i)) > c.width / 2) near++
    assert.ok(near > 0, name + ' doors at +-' + doors)
  }
})

test('buildTrainCar: a group facing -z, lamps white at the front of a train and red at its back', () => {
  const cab = buildTrainCar('commuter-cab')
  assert.deepEqual(cab.children.map((c) => c.name), ['body', 'boards', 'lamps'])
  const lamps = cab.children[2].material
  // The lamp colours are uniforms the shader hook hands over, so update() needs no recompile.
  const u = {}
  const shader = { uniforms: u, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }
  lamps.onBeforeCompile(shader)
  const colours = u.uLampColour.value
  assert.ok(colours[0].r > 0.9 && colours[1].r < 0.2, 'leading: head lamps on')
  cab.userData.update({ lead: false })
  assert.ok(colours[0].r < 0.2 && colours[1].r > 0.8 && colours[1].g < 0.1, 'trailing: red tail lamps')
  cab.userData.update({ lead: false, night: 1 })
  assert.ok(colours[1].r > 2, 'brighter at night')
  assert.match(shader.vertexShader, /aLamp/)
  const other = buildTrainCar('commuter-cab', { lead: false })
  assert.equal(other.children[0].material, cab.children[0].material)
  assert.notEqual(other.children[2].material, lamps)
  const mid = buildTrainCar('rapid-mid')
  assert.deepEqual(mid.children.map((c) => c.name), ['body'])
  mid.userData.update({ lead: true, night: 1 })
  const info = carInfo('rapid-mid')
  info.bogies[0] = 99
  assert.notEqual(pack.cars['rapid-mid'].bogies[0], 99)
  assert.ok(trainParts('rapid-cab').lamp.attributes.aLamp)
  for (const car of [cab, other, mid]) car.userData.dispose()
})
