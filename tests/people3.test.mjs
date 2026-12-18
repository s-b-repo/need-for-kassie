// The third people pack (tools/people_hd.py -> public/assets/people3.bin/json), drawn by walkers.js
// with the same pose shader as people2.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { streetPack } from '../public/streetPack.js'

const url = (f) => new URL(`../public/assets/${f}`, import.meta.url)
const meta = (name) => JSON.parse(readFileSync(url(`${name}.json`)))

test('the third people pack has twelve detailed figures on the people2 skeleton', async (t) => {
  if (!existsSync(url('people3.bin'))) return t.skip('people3 not built')
  const fetched = globalThis.fetch
  globalThis.fetch = async (u) => ({ ok: true, arrayBuffer: async () => { const b = readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }, json: async () => JSON.parse(readFileSync(u)) })
  t.after(() => { globalThis.fetch = fetched })
  const listed = meta('people3'), joints = listed.joints
  assert.deepEqual(joints, meta('people2').joints, 'one skeleton for both packs')
  const pack = await streetPack('people3')
  assert.deepEqual(pack.map((g) => g.name), ['man', 'worker', 'woman', 'lady', 'youth', 'child', 'elder', 'gogo', 'guard', 'braids', 'locs', 'jogger'])
  pack.forEach((g, n) => {
    const a = g.attributes, entry = listed.figures[n], triangles = g.index.count / 3
    assert.ok(triangles >= 1500 && triangles <= 2300, `${g.name}: ${triangles} triangles`)
    assert.ok(g.index.array.every((i) => i < a.position.count))
    assert.ok(a.position.array.every(Number.isFinite))
    for (const attr of Object.values(a)) assert.equal(attr.count, a.position.count)
    assert.ok(a.aPart.array.every((i) => i <= 3) && a.aLimb.array.every((i) => i <= 4))
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    const limbs = [0, 1, 2, 3, 4].map(() => ({ n: 0, x: 0, top: -Infinity, joint: false }))
    // The face: skin ahead of the eyes (the nose), and dark eyes either side of it.
    let nose = -Infinity, eyes = [0, 0]
    for (let k = 0; k < a.position.count; k++) {
      const p = [a.position.getX(k), a.position.getY(k), a.position.getZ(k)], limb = limbs[a.aLimb.getX(k)]
      p.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v) })
      limb.n++; limb.x += p[0]; limb.top = Math.max(limb.top, p[1])
      const bend = a.aLimb.getX(k) < 3 ? joints.knee : joints.elbow
      if (Math.abs(p[1] - bend) < 1e-3) limb.joint = true
      const head = 1.47 + (p[1] - 1.47) / (entry.name === 'child' ? 1.3 : 1)
      if (a.aPart.getX(k) === 2 && Math.abs(p[0]) < 0.01 && Math.abs(head - 1.59) < 0.03) nose = Math.max(nose, p[2])
      if (a.aPart.getX(k) === 3 && p[2] > 0.06 && Math.abs(head - 1.628) < 0.012 && Math.abs(Math.abs(p[0]) - 0.03) < 0.02) eyes[p[0] < 0 ? 0 : 1]++
    }
    assert.ok(Math.abs(lo[1]) < 0.005 && hi[1] > 1.74 && hi[1] < 1.95, `${g.name} height ${hi[1]}`)
    assert.ok(entry.scale * hi[1] > 1.15 && entry.scale * hi[1] < 1.85)
    assert.ok(hi[2] > 0.15 && hi[2] > -lo[2] - 0.12, `${g.name} faces +z`)
    assert.ok(nose > 0.1, `${g.name} has a nose (${nose})`)
    assert.ok(eyes[0] > 3 && eyes[1] > 3, `${g.name} has two eyes`)
    for (const [i, side, x] of [[1, -1, joints.legX], [2, 1, joints.legX], [3, -1, entry.armX], [4, 1, entry.armX]]) {
      const limb = limbs[i]
      assert.ok(limb.n > 60 && limb.joint, `${g.name} limb ${i}`)
      assert.ok(Math.abs(limb.x / limb.n - side * x) < 0.03, `${g.name} limb ${i} at x ${limb.x / limb.n}`)
      assert.ok(limb.top <= (i < 3 ? joints.hip : joints.shoulder) + 0.06, `${g.name} limb ${i} top ${limb.top}`)
    }
    assert.ok(entry.armX > 0.15 && entry.armX < 0.25)
    if (entry.skirt) assert.ok(limbs[1].top < 0.7 && limbs[2].top < 0.7)
    g.dispose()
  })
  assert.equal(listed.figures.find((f) => f.name === 'child').scale, 0.66)
  assert.equal(listed.figures.find((f) => f.name === 'elder').coat, 0.5)
})
