// buses3d.js: the city bus, the BRT trunk bus and the median station, from tools/bus_assets.py's pack.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BUS_MODELS, ROUTES, TINTS, busModel, buildStation, busesReady, readBuses, stationPlan, useBuses } from '../public/buses3d.js'

const meta = JSON.parse(readFileSync(new URL('../public/assets/bus-props.json', import.meta.url), 'utf8'))
const bin = readFileSync(new URL('../public/assets/bus-props.bin', import.meta.url))
const buffer = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)
const pack = readBuses(meta, buffer)

// Every vertex of the faces in g, as [x, y, z].
function points(g) {
  const out = [], pos = g.attributes.position, idx = g.index
  for (let t = 0; t < idx.count; t++) { const i = idx.getX(t); out.push([pos.getX(i), pos.getY(i), pos.getZ(i)]) }
  return out
}

test('both buses are in the pack, in budget, the size of a 12 m bus, nose to -z', () => {
  for (const name of BUS_MODELS) {
    const p = pack.props[name], spec = pack.buses[name]
    assert.ok(p?.shell && p.decal, name)
    assert.ok(p.triangles <= 3000, name + ' ' + p.triangles)
    const xs = points(p.shell).map((q) => q[0]), ys = points(p.shell).map((q) => q[1]), zs = points(p.shell).map((q) => q[2])
    // Body width 2.55 m (SA's limit is 2.6), mirrors out to about 0.3 m more each side.
    assert.ok(Math.max(...xs) <= spec.width / 2 + 0.35 && Math.min(...xs) >= -spec.width / 2 - 0.35)
    assert.ok(Math.abs(Math.max(...zs) - Math.min(...zs) - spec.length) < 0.6, name + ' length')
    assert.ok(Math.max(...ys) <= spec.height + 0.01 && Math.max(...ys) > 3.0, name + ' height ' + Math.max(...ys))
    // The body clears the road and leaves the wheels to commuters.js.
    assert.ok(Math.min(...ys) >= 0.25, name + ' clearance')
    const [front, rear] = spec.axles
    assert.ok(front < 0 && rear > 0 && -front < spec.length / 2 - 1 && rear < spec.length / 2 - 1)
    assert.ok(spec.head[2] < -spec.length / 2 && spec.tail[2] > spec.length / 2)
    assert.ok(TINTS[name].length >= 1)
  }
  assert.equal(pack.buses.brtbus.floor, pack.station.platform, 'the trunk bus floor is level with the platform')
})

test('the city bus has its doors on the left, the trunk bus on the right at platform height', () => {
  // Door glass is the only glazing on the flanks that comes down below the windows.
  const doors = (name, below) => {
    const shell = pack.props[name].shell, coat = shell.attributes.coat, pos = shell.attributes.position, idx = shell.index
    const out = []
    for (let t = 0; t < idx.count; t++) {
      const i = idx.getX(t)
      if (coat.getX(i) !== 2) continue
      if (Math.abs(pos.getX(i)) > 1.2 && pos.getY(i) < below) out.push([pos.getX(i), pos.getY(i), pos.getZ(i)])
    }
    return out
  }
  const city = doors('citybus', 1.2), brt = doors('brtbus', 1.45)
  assert.ok(city.length > 0 && city.every(([x]) => x < 0), 'city doors on the kerb side (left)')
  assert.ok(brt.length > 0 && brt.every(([x]) => x > 0), 'trunk doors on the right')
  assert.ok(brt.every(([, y]) => y >= pack.buses.brtbus.floor - 0.01), 'trunk doors start at its high floor')
  // A door ahead of the city bus's front axle (the driver sells tickets there).
  assert.ok(city.some(([, , z]) => z < pack.buses.citybus.axles[0] - 0.7))
})

test('route boards: every board vertex is in its cell, and the routes are invented', () => {
  for (const name of BUS_MODELS) {
    const uv = pack.props[name].decal.attributes.uv, idx = pack.props[name].decal.index
    for (let t = 0; t < idx.count; t++) {
      const i = idx.getX(t), u = uv.getX(i), v = uv.getY(i)
      const inside = Object.values(pack.routes).some(([u0, v0, u1, v1]) => u >= u0 - 1e-4 && u <= u1 + 1e-4 && v >= v0 - 1e-4 && v <= v1 + 1e-4)
      assert.ok(inside, name + ' uv ' + u + ',' + v)
    }
  }
  assert.deepEqual(Object.keys(ROUTES).sort(), Object.keys(pack.routes).sort())
  const banned = /rea\s*vaya|a\s*re\s*yeng|metro\s*bus|putco|gautrain|prasa|metrorail|golden\s*arrow|myciti/i
  for (const file of ['../public/buses3d.js', '../tools/bus_assets.py']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8').split('\n').filter((l) => !/^\s*(#|\/\/)/.test(l)).join('\n')
    assert.ok(!banned.test(text), file + ' names a real operator outside its comments')
  }
  for (const text of Object.values(ROUTES)) assert.ok(!banned.test(text) && !/^T\d/.test(text), text)
})

test('busModel gives commuters.js its template: trim, a white painted skin, lit boards', () => {
  assert.equal(busesReady(), false)
  assert.equal(busModel('citybus', () => ({}), null), null, 'nothing before the pack')
  useBuses(meta, buffer)
  assert.equal(busesReady(), true)
  for (const name of BUS_MODELS) {
    const got = {}
    const info = busModel(name, (part, g, m) => { got[part] = { g, m }; return part }, 'lacquer')
    assert.deepEqual(Object.keys(got).sort(), ['body', 'labels', 'paint'])
    assert.equal(info.trim, 'body')
    assert.equal(info.skin, 'paint')
    assert.equal(got.body.m, 'lacquer')
    for (const k of ['position', 'normal', 'color', 'coat']) assert.ok(got.paint.g.attributes[k] && got.body.g.attributes[k], k)
    const skin = got.paint.g, coat = skin.attributes.coat, col = skin.attributes.color
    for (let t = 0; t < skin.index.count; t++) {
      const i = skin.index.getX(t)
      assert.equal(coat.getX(i), 1)
      // White under the pack's baked occlusion: a neutral grey, so the instance tint sets the hue.
      const r = col.getX(i), g = col.getY(i), b = col.getZ(i)
      assert.ok(Math.abs(r - g) < 0.02 && Math.abs(g - b) < 0.02 && r > 0.25, 'neutral, for the instance tint: ' + [r, g, b])
    }
    assert.ok(got.body.g.index.count + skin.index.count === pack.props[name].shell.index.count)
    assert.ok(got.labels.m.emissiveMap === got.labels.m.map, 'boards glow')
    for (const k of ['axles', 'track', 'radius', 'width', 'head', 'tail']) assert.ok(info[k] !== undefined, k)
    info.axles[0] = 99
    assert.notEqual(pack.buses[name].axles[0], 99, 'the pack is not changed through the info')
  }
})

test('a median station: whole bays, an entrance and ramp at the ramped ends, front at -z', () => {
  const plan = stationPlan(30, 'front', pack.station)
  assert.equal(plan.total, plan.bays * 5 + 3 + 1)
  assert.ok(Math.abs(plan.total - 30) <= 2.5)
  assert.equal(stationPlan(1, 'none', pack.station).bays, 1, 'at least one bay')
  for (const ramps of ['front', 'back', 'both', 'none']) {
    const s = buildStation({ length: 24, ramps })
    const u = s.userData
    const want = { front: 1, back: 1, both: 2, none: 0 }[ramps]
    assert.equal(u.ramps.length, want, ramps)
    assert.equal(u.blocks.length, 1 + want)
    s.children[0].geometry.computeBoundingBox()
    const box = s.children[0].geometry.boundingBox
    // The length runs along z; ramps reach 9 m past the platform at their ends.
    const zmin = -u.length / 2 - (ramps === 'front' || ramps === 'both' ? 9 : 0)
    const zmax = u.length / 2 + (ramps === 'back' || ramps === 'both' ? 9 : 0)
    assert.ok(Math.abs(box.min.z - zmin) < 0.6 && Math.abs(box.max.z - zmax) < 0.6, ramps + ' z ' + box.min.z + '..' + box.max.z)
    assert.ok(box.max.x <= u.roof / 2 + 0.05 && box.min.x >= -u.roof / 2 - 0.05, 'width along x')
    assert.ok(box.min.y >= -0.01 && box.max.y < 3.6)
    // The platform top is at 0.9 m: no solid face between 0.95 m and 1.0 m spans the platform's middle (people stand there).
    assert.equal(u.platform, 0.9)
    // Ramps: from the platform's height at the station down to the road at their far end.
    const pos = s.children[0].geometry.attributes.position
    for (const [z0, z1] of u.ramps) {
      const far = z0 < 0 ? z0 : z1
      let top = 0
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i) - far) < 0.2 && Math.abs(pos.getX(i)) < 0.5) top = Math.max(top, pos.getY(i))
      assert.ok(top < 0.15, ramps + ' ramp foot ' + top)
    }
    assert.ok(s.children[1].material.transparent && s.children[1].geometry.attributes.position.count > 0, 'glass')
    assert.ok(s.children[2].geometry.attributes.position.count > 0, 'a light strip')
    u.setLit(1)
    assert.ok(s.children[2].material.emissiveIntensity > 0)
    u.dispose()
  }
})
