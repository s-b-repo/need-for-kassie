// The packs made by tools/street_extras.py: street furniture for pavements and building sites.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { streetPack } from '../public/streetPack.js'

function files(t) {
  t.mock.method(globalThis, 'fetch', async (url) => {
    const data = readFileSync(url)
    return { ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) }
  })
}
const meta = (name) => JSON.parse(readFileSync(new URL(`../public/assets/${name}.json`, import.meta.url)))

// name: [most triangles, least and most width, height and depth in metres]
const EXTRAS = {
  cctv: [120, [0.1, 0.2], [0.2, 0.4], [0.4, 0.7]],
  bags: [340, [1, 1.5], [0.3, 0.7], [0.8, 1.3]],
  litter: [16, [0.6, 1.2], [0, 0.02], [0.6, 1.2]],
  skip: [120, [3, 3.4], [1.1, 1.4], [1.6, 1.9]],
  cone: [80, [0.3, 0.45], [0.6, 0.8], [0.3, 0.45]],
  barrier: [80, [1.95, 2.05], [0.8, 1], [0.4, 0.6]],
  sign_works: [80, [0.7, 1], [1.1, 1.4], [0.5, 1]],
  scaffold: [140, [2.45, 2.65], [2, 2.15], [1.2, 1.35]],
  sandpile: [60, [1.4, 2], [0.5, 1.2], [1.4, 2]],
  brickstack: [60, [1, 1.6], [0.6, 0.9], [0.9, 1.1]],
}

test('every street extra loads, stands on the ground and keeps to its size and triangle limit', async (t) => {
  files(t)
  const pack = await streetPack('extras-props')
  assert.deepEqual(pack.map((g) => g.name).sort(), Object.keys(EXTRAS).sort())
  for (const g of pack) {
    const a = g.attributes, [limit, ...sizes] = EXTRAS[g.name]
    assert.ok(g.index.count / 3 <= limit, `${g.name}: ${g.index.count / 3} triangles`)
    assert.ok(g.index.array.every((i) => i < a.position.count))
    assert.ok(a.position.array.every(Number.isFinite))
    assert.equal(a.normal.count, a.position.count)
    assert.equal(a.paint.count, a.position.count)
    g.computeBoundingBox()
    const { min, max } = g.boundingBox
    ;['x', 'y', 'z'].forEach((axis, i) => {
      const size = max[axis] - min[axis]
      assert.ok(size >= sizes[i][0] && size <= sizes[i][1], `${g.name} ${axis}: ${size.toFixed(3)}`)
    })
    // The camera hangs from its plate; everything else stands on the ground.
    if (g.name === 'cctv') assert.ok(min.z > -0.001 && min.y < 0 && max.y > 0)
    else assert.ok(Math.abs(min.y) < 0.02, `${g.name} floor: ${min.y}`)
    // Not black, not blown out: baked shade must leave a colour to light.
    let sum = 0
    for (let k = 0; k < a.paint.count; k++) sum += a.paint.getX(k) + a.paint.getY(k) + a.paint.getZ(k)
    const mean = sum / a.paint.count / 3
    assert.ok(mean > 0.08 && mean < 0.95, `${g.name} tone: ${mean.toFixed(3)}`)
    g.dispose()
  }
  const listed = meta('extras-props')
  assert.equal(listed.faces, '+z')
  for (const name of ['cctv', 'scaffold', 'litter']) assert.equal(typeof listed.place[name], 'string')
})

test('the second people pack has eight rounded figures on one skeleton', async (t) => {
  files(t)
  const listed = meta('people2'), joints = listed.joints
  assert.deepEqual(joints, { hip: 0.86, knee: 0.47, shoulder: 1.38, elbow: 1.1, legX: 0.1 })
  const pack = await streetPack('people2')
  assert.deepEqual(pack.map((g) => g.name), ['man', 'worker', 'woman', 'lady', 'youth', 'child', 'elder', 'gogo'])
  pack.forEach((g, n) => {
    const a = g.attributes, entry = listed.figures[n], triangles = g.index.count / 3
    assert.ok(triangles >= 900 && triangles <= 1200, `${g.name}: ${triangles} triangles`)
    assert.ok(g.index.array.every((i) => i < a.position.count))
    assert.ok(a.position.array.every(Number.isFinite))
    for (const attr of Object.values(a)) assert.equal(attr.count, a.position.count)
    assert.ok(a.aPart.array.every((i) => i <= 3) && a.aLimb.array.every((i) => i <= 4))
    // Standing on the ground, about 1.75 m at full scale, facing +z: the toes are in front.
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    const limbs = [0, 1, 2, 3, 4].map(() => ({ n: 0, x: 0, top: -Infinity, low: Infinity, joint: false }))
    for (let k = 0; k < a.position.count; k++) {
      const p = [a.position.getX(k), a.position.getY(k), a.position.getZ(k)], limb = limbs[a.aLimb.getX(k)]
      p.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v) })
      limb.n++; limb.x += p[0]; limb.top = Math.max(limb.top, p[1]); limb.low = Math.min(limb.low, p[1])
      const bend = a.aLimb.getX(k) < 3 ? joints.knee : joints.elbow
      if (Math.abs(p[1] - bend) < 1e-3) limb.joint = true
    }
    assert.ok(Math.abs(lo[1]) < 0.005 && hi[1] > 1.74 && hi[1] < 1.9, `${g.name} height ${hi[1]}`)
    assert.ok(entry.scale * hi[1] > 1.15 && entry.scale * hi[1] < 1.85)
    assert.ok(hi[2] > 0.15 && hi[2] > -lo[2] - 0.12, `${g.name} faces +z`)
    // Each limb hangs on its own side from its pivot and has a ring of vertices at its joint.
    for (const [i, side, x] of [[1, -1, joints.legX], [2, 1, joints.legX], [3, -1, entry.armX], [4, 1, entry.armX]]) {
      const limb = limbs[i]
      assert.ok(limb.n > 40 && limb.joint, `${g.name} limb ${i}`)
      assert.ok(Math.abs(limb.x / limb.n - side * x) < 0.03, `${g.name} limb ${i} at x ${limb.x / limb.n}`)
      assert.ok(limb.top <= (i < 3 ? joints.hip : joints.shoulder) + 0.06)
    }
    assert.ok(entry.armX > 0.15 && entry.armX < 0.25)
    // A skirt belongs to no limb, and the legs under it start below its top.
    if (entry.skirt) assert.ok(limbs[1].top < 0.7 && limbs[2].top < 0.7)
    g.dispose()
  })
  assert.equal(listed.figures.find((f) => f.name === 'child').scale, 0.66)
})
