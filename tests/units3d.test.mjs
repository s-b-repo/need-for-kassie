// units3d.js: the heavy KSS units and the helicopters, from tools/unit_assets.py's pack.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildUnit, buildChopper, readUnits, useUnits, unitsReady, UNIT_MODELS, CHOPPER_MODELS, FIRM_MODELS } from '../public/units3d.js'
import { createHoldup } from '../public/holdups.js'
import { builtFor } from '../public/roam.js'

const meta = JSON.parse(readFileSync(new URL('../public/assets/unit-props.json', import.meta.url), 'utf8'))
const bin = readFileSync(new URL('../public/assets/unit-props.bin', import.meta.url))
const buffer = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)

test('the pack holds every model, in budget, its lamps and lettering where they belong', () => {
  const pack = readUnits(meta, buffer)
  const names = [...Object.values(UNIT_MODELS), ...Object.values(CHOPPER_MODELS)]
  for (const name of names) assert.ok(pack.props[name]?.shell, name + ' has a shell')
  for (const v of Object.values(pack.vehicles)) assert.ok(pack.props[v.wheel]?.shell, v.wheel)
  for (const h of Object.values(pack.helis)) for (const k of ['rotor', 'tail']) assert.ok(pack.props[h[k]]?.shell, h[k])
  for (const name of Object.values(FIRM_MODELS)) assert.ok(pack.props[name]?.shell, name + ' has a shell')
  const LIMIT = { tactical: 7000, rhino: 8000, ndlovu: 8000, 'heli-kss': 8000, 'heli-army': 9000, cashvan: 7000 }
  for (const [name, limit] of Object.entries(LIMIT)) assert.ok(pack.props[name].triangles <= limit, name + ' ' + pack.props[name].triangles)
  const [W, H] = pack.atlas
  for (const p of Object.values(pack.props)) {
    if (p.lamp) {
      const ids = p.lamp.attributes.aLamp, idx = p.lamp.index
      for (let t = 0; t < idx.count; t++) { const id = ids.getX(idx.getX(t)); assert.ok(id >= 0 && id < pack.lamps.length, p.name + ' lamp ' + id) }
    }
    if (p.decal) {
      // Every lettering vertex lands inside one atlas cell (three.js flips the canvas: v = 0 at the bottom).
      const uv = p.decal.attributes.uv, idx = p.decal.index
      for (let t = 0; t < idx.count; t++) {
        const i = idx.getX(t), u = uv.getX(i) * W, v = (1 - uv.getY(i)) * H
        const inside = Object.values(pack.cells).some(([x, y, w, h]) => u >= x - 0.5 && u <= x + w + 0.5 && v >= y - 0.5 && v <= y + h + 0.5)
        assert.ok(inside, p.name + ' decal uv ' + u.toFixed(1) + ',' + v.toFixed(1))
      }
    }
  }
})

test('each vehicle fits its unit footprint in roam.js and stands on its wheels', () => {
  const pack = readUnits(meta, buffer)
  for (const [kind, name] of Object.entries(UNIT_MODELS)) {
    const v = pack.vehicles[name], p = pack.props[name], body = builtFor({ kind })
    assert.equal(v.kind, kind)
    assert.ok(Math.abs(v.hw - body.hw) < 1e-6 && Math.abs(v.hl - body.hl) < 1e-6, kind + ' footprint matches UNIT_BODY')
    // Mirrors may stand out a little; the body and its guards stay within 0.2 m of the footprint.
    assert.ok(p.max[0] <= v.hw + 0.2 && p.min[0] >= -v.hw - 0.2, kind + ' width ' + p.min[0] + '..' + p.max[0])
    assert.ok(p.max[2] <= v.hl + 0.25 && p.min[2] >= -v.hl - 0.25, kind + ' length ' + p.min[2] + '..' + p.max[2])
    assert.ok(p.min[1] > 0.3, kind + ' body clears the ground')
    const w = pack.props[v.wheel]
    assert.ok(Math.abs(w.max[1] - v.r) < 0.03, kind + ' wheel radius ' + w.max[1] + ' vs ' + v.r)
    assert.ok(v.track / 2 + w.max[0] <= v.hw + 0.03, kind + ' wheels inside the footprint')
    assert.ok(v.axles.some(([, steer]) => steer) && v.axles[0][0] < 0, kind + ' steers at the front (−z)')
    for (const a of [...v.head, ...v.tail]) assert.equal(a.length, 3)
    assert.ok(v.head.every((a) => a[2] < 0) && v.tail.every((a) => a[2] > 0), kind + ' lamps face the right ways')
  }
})

test('buildUnit draws the heavy kinds like buildCar does, and nothing else', () => {
  assert.equal(buildUnit('rhino'), unitsReady() ? buildUnit('rhino') : null)
  useUnits(meta, buffer)
  assert.ok(unitsReady())
  for (const kind of ['patrol', 'kestrel', 'civil', 'firm', 'nonsense']) assert.equal(buildUnit(kind), null, kind)
  for (const kind of Object.keys(UNIT_MODELS)) {
    const m = buildUnit(kind)
    assert.ok(m?.isGroup, kind)
    const d = m.userData, L = Object.fromEntries(d.lampNames.map((n, i) => [n, i]))
    for (const f of ['update', 'dents', 'wear', 'dirt', 'dispose']) assert.equal(typeof d[f], 'function', kind + ' ' + f)
    assert.deepEqual([d.body.hw, d.body.hl], [builtFor({ kind }).hw, builtFor({ kind }).hl])
    const wheels = m.getObjectByName('wheels')
    assert.equal(wheels.count, meta.vehicles[UNIT_MODELS[kind]].axles.length * 2)
    // Blues alternate side to side; lamps light with the lights and the brakes.
    const seen = new Set()
    for (let t = 0; t < 1; t += 1 / 48) {
      d.update({ speed: 10, steer: 0.3, siren: true, lights: true, time: t, dt: 1 / 48 })
      if (d.lamps[L.blueL] > 1) seen.add('L')
      if (d.lamps[L.blueR] > 1) seen.add('R')
      assert.ok(!(d.lamps[L.blueL] > 1 && d.lamps[L.blueR] > 1), 'never both blues at once')
    }
    assert.deepEqual([...seen].sort(), ['L', 'R'])
    d.update({ siren: false, lights: false, time: 0 })
    assert.ok(d.lamps[L.blueL] < 1 && d.lamps[L.headL] < 1)
    d.update({ lights: true, brake: true, time: 0 })
    assert.ok(d.lamps[L.headL] > 1 && d.lamps[L.tailR] > 3)
    // The wheels turn as it drives.
    const before = new Float32Array(wheels.instanceMatrix.array)
    d.update({ speed: 12, dt: 0.1, time: 1 })
    assert.notDeepEqual(new Float32Array(wheels.instanceMatrix.array), before)
    // A hard hit on the nose breaks both headlamps and knocks a front wheel out of line; repairs.
    assert.deepEqual(d.dents({ front: 0.9, rear: 0, left: 0, right: 0, at: { front: 0 } }).front, 0.9)
    assert.ok(d.broken.head[0] && d.broken.head[2])
    d.update({ lights: true, time: 0 })
    assert.ok(d.lamps[L.headL] < 0.2)
    assert.ok(d.state.splay.some((x) => x > 0))
    assert.equal(d.dents(null), null)
    assert.ok(!d.broken.head[0])
    const w = d.wear({ windows: { left: 1 } }, { wheels: [1, 0, 0, 0] })
    assert.deepEqual(w.windows, [1, 0])
    assert.equal(d.dirt(0.8), 0.8)
    d.dispose()
  }
})

test('buildChopper: both helicopters, rotors that turn, a searchlight for the crew', () => {
  useUnits(meta, buffer)
  assert.equal(buildChopper('nonsense'), null)
  for (const kind of Object.keys(CHOPPER_MODELS)) {
    const h = buildChopper(kind)
    assert.ok(h?.isGroup, kind)
    const d = h.userData, L = Object.fromEntries(d.lampNames.map((n, i) => [n, i]))
    assert.ok(d.rotor.parent === h && d.tail.parent === h)
    assert.ok(d.anchors.light.isVector3 && d.anchors.camera.isVector3 && d.anchors.hub.isVector3)
    const p = readUnits(meta, buffer).props[CHOPPER_MODELS[kind]]
    assert.ok(Math.abs(p.min[1] - d.bottom) < 0.03, kind + ' bottom ' + p.min[1] + ' vs ' + d.bottom)
    assert.ok(d.anchors.light.y < 0 && d.anchors.light.z < 0, kind + ' searchlight under the front')
    const a = d.rotor.rotation.y, b = d.tail.rotation.x
    d.update({ dt: 0.05, time: 1, night: 1, sees: true })
    assert.notEqual(d.rotor.rotation.y, a)
    assert.notEqual(d.tail.rotation.x, b)
    assert.ok(d.lamps[L.search] > 5)
    d.update({ dt: 0.05, time: 1, night: 1, sees: false })
    assert.ok(d.lamps[L.search] < 1)
    d.update({ dt: 0.05, time: 1, spin: 0 })
    assert.equal(d.disc.visible, false)
    d.dispose()
  }
})

test('the Kluis cash van: holdups.js size, on its wheels, no blues, an amber beacon for its alarm', () => {
  useUnits(meta, buffer)
  const pack = readUnits(meta, buffer)
  const v = pack.vehicles.cashvan, p = pack.props.cashvan
  // holdups.js's van: 6.2 x 2.2 m.
  const size = createHoldup('cash', { random: () => 0.5 }).vehicles.find((x) => x.role === 'van')
  assert.ok(Math.abs(v.hl * 2 - size.length) < 1e-6 && Math.abs(v.hw * 2 - size.width) < 1e-6, 'footprint ' + v.hw + ' x ' + v.hl)
  assert.ok(p.max[0] <= v.hw + 0.2 && p.min[0] >= -v.hw - 0.2, 'width ' + p.min[0] + '..' + p.max[0])
  assert.ok(p.max[2] <= v.hl + 0.25 && p.min[2] >= -v.hl - 0.25, 'length ' + p.min[2] + '..' + p.max[2])
  assert.ok(p.min[1] > 0.3, 'body clears the ground')
  const w = pack.props[v.wheel]
  assert.ok(Math.abs(w.max[1] - v.r) < 0.03 && v.track / 2 + w.max[0] <= v.hw + 0.03)
  assert.ok(v.axles[0][0] < 0 && v.axles[0][1], 'steers at the front')
  const m = buildUnit('cashvan')
  assert.ok(m?.isGroup)
  const d = m.userData, L = Object.fromEntries(d.lampNames.map((n, i) => [n, i]))
  assert.deepEqual([d.body.hw, d.body.hl], [1.1, 3.1])
  // Not police: no blue lamps in the model at all.
  const lamp = p.lamp, ids = new Set()
  for (let t = 0; t < lamp.index.count; t++) ids.add(lamp.attributes.aLamp.getX(lamp.index.getX(t)))
  assert.ok(!ids.has(L.blueL) && !ids.has(L.blueR) && ids.has(L.beacon), [...ids].map((i) => d.lampNames[i]).join(','))
  let lit = 0
  for (let t = 0; t < 1; t += 1 / 48) { d.update({ siren: true, time: t }); if (d.lamps[L.beacon] > 1) lit++ }
  assert.ok(lit > 4 && lit < 40, 'the beacon flashes with the alarm: ' + lit)
  d.update({ siren: false, time: 0 })
  assert.ok(d.lamps[L.beacon] < 1)
  d.update({ hazard: true, time: 0 })
  assert.ok(d.lamps[L.beacon] > 1, 'and with the hazards')
  d.dispose()
})
