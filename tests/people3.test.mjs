// The third people pack (tools/people_hd.py -> public/assets/people3.bin/json), drawn by walkers.js
// with the same pose shader as people2.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { streetPack } from '../public/streetPack.js'

const url = (f) => new URL(`../public/assets/${f}`, import.meta.url)
const meta = (name) => JSON.parse(readFileSync(url(`${name}.json`)))

// people3c (people_hd.py --cast) is the same figures for the cut scenes' close-ups: a finer face
// and fingers, on the same skeleton, parts and limbs.
const PACKS = { people3: [1500, 2700], people3c: [2500, 4800] }
const faces = {}
const NAMES = ['man', 'worker', 'woman', 'lady', 'youth', 'child', 'elder', 'gogo', 'guard', 'braids', 'locs', 'jogger',
  'baddie', 'curvy', 'thick', 'strong', 'heavy', 'scrawny', 'hoodie', 'hoodgirl']
// Who carries soft (chest or belly, seat) weights: only adults whose shape moves as they walk.
const SOFT = { baddie: [1, 1], curvy: [1, 1], thick: [1, 1], hoodgirl: [1, 1], heavy: [1, 0], elder: [1, 0] }

// A figure's measurements from its trunk and right arm (game axes: x side, y up, z forward).
function shapeOf(a) {
  const m = { hips: 0, seat: 0, bust: 0, under: 0, waist: 0, arm: 0, shoulders: 0 }
  let armLo = Infinity, armHi = -Infinity
  for (let k = 0; k < a.position.count; k++) {
    const x = a.position.getX(k), y = a.position.getY(k), z = a.position.getZ(k), limb = a.aLimb.getX(k)
    if (limb === 0 && a.aPart.getX(k) !== 3) {
      if (y > 0.83 && y < 0.92) { m.hips = Math.max(m.hips, Math.abs(x)); m.seat = Math.min(m.seat, z) }
      if (y > 1.18 && y < 1.28) m.bust = Math.max(m.bust, z)
      if (y > 1.1 && y < 1.13) m.under = Math.max(m.under, z)
      if (y > 1.03 && y < 1.07) m.waist = Math.max(m.waist, Math.abs(x))
      if (y > 1.3 && y < 1.4) m.shoulders = Math.max(m.shoulders, Math.abs(x))
    }
    if (limb === 4 && y > 1.22 && y < 1.28) { armLo = Math.min(armLo, z); armHi = Math.max(armHi, z) }
  }
  m.arm = armHi - armLo
  return m
}
const shape = {}

for (const [name, [least, most]] of Object.entries(PACKS))
test(`the ${name} pack has twenty detailed figures on the people2 skeleton`, async (t) => {
  if (!existsSync(url(`${name}.bin`))) return t.skip(`${name} not built`)
  const fetched = globalThis.fetch
  globalThis.fetch = async (u) => ({ ok: true, arrayBuffer: async () => { const b = readFileSync(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }, json: async () => JSON.parse(readFileSync(u)) })
  t.after(() => { globalThis.fetch = fetched })
  const listed = meta(name), joints = listed.joints
  assert.deepEqual(joints, meta('people2').joints, 'one skeleton for both packs')
  if (name !== 'people3') assert.deepEqual(listed.figures.map((f) => [f.name, f.armX, f.scale, f.skirt, f.coat]), meta('people3').figures.map((f) => [f.name, f.armX, f.scale, f.skirt, f.coat]), 'the same people as people3')
  const pack = await streetPack(name)
  faces[name] = []
  assert.deepEqual(pack.map((g) => g.name), NAMES)
  assert.ok(pack.length <= 20, 'walkers.js draws one rig per figure: twenty at most')
  const bin = readFileSync(url(`${name}.bin`))
  pack.forEach((g, n) => {
    const a = g.attributes, entry = listed.figures[n], triangles = g.index.count / 3
    assert.ok(triangles >= least && triangles <= most, `${g.name}: ${triangles} triangles`)
    assert.ok(g.index.array.every((i) => i < a.position.count))
    assert.ok(a.position.array.every(Number.isFinite))
    for (const attr of Object.values(a)) assert.equal(attr.count, a.position.count)
    // Every limb is right side out: its triangles enclose a positive volume.
    const volume = [0, 0, 0, 0, 0], v = [0, 1, 2].map(() => new THREE.Vector3())
    for (let i = 0; i < g.index.count; i += 3) {
      v.forEach((p, c) => p.fromBufferAttribute(a.position, g.index.getX(i + c)))
      const l = a.aLimb.getX(g.index.getX(i))
      if (l) { for (const p of v) p.x -= [0, -0.1, 0.1, -entry.armX, entry.armX][l], p.y -= l < 3 ? 0.4 : 1; volume[l] += v[0].dot(v[1].cross(v[2])) / 6 }
    }
    assert.ok(volume.slice(1).every((x) => x > 0.0005), `${g.name} limbs inside out: ${volume.map((x) => x.toFixed(4))}`)
    assert.ok(a.aPart.array.every((i) => i <= 3) && a.aLimb.array.every((i) => i <= 4))
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    const limbs = [0, 1, 2, 3, 4].map(() => ({ n: 0, x: 0, top: -Infinity, joint: false }))
    // The face: skin ahead of the eyes (the nose), and dark eyes either side of it.
    let nose = -Infinity, eyes = [0, 0], face = 0
    // Below the knuckles: the heights of the rings there. A mitten has three; four fingers of
    // different lengths have two each.
    const tips = new Set()
    for (let k = 0; k < a.position.count; k++) {
      const p = [a.position.getX(k), a.position.getY(k), a.position.getZ(k)], limb = limbs[a.aLimb.getX(k)]
      p.forEach((v, i) => { lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v) })
      limb.n++; limb.x += p[0]; limb.top = Math.max(limb.top, p[1])
      const bend = a.aLimb.getX(k) < 3 ? joints.knee : joints.elbow
      if (Math.abs(p[1] - bend) < 1e-3) limb.joint = true
      const head = 1.47 + (p[1] - 1.47) / (entry.name === 'child' ? 1.3 : 1)
      if (a.aPart.getX(k) === 2 && Math.abs(p[0]) < 0.01 && Math.abs(head - 1.59) < 0.03) nose = Math.max(nose, p[2])
      if (a.aPart.getX(k) === 2 && p[2] > 0.05 && head > 1.52 && head < 1.67) face++
      if (a.aPart.getX(k) === 2 && a.aLimb.getX(k) === 4 && p[1] < 0.785) tips.add(Math.round(p[1] * 1000))
      if (a.aPart.getX(k) === 3 && p[2] > 0.06 && Math.abs(head - 1.628) < 0.012 && Math.abs(Math.abs(p[0]) - 0.03) < 0.02) eyes[p[0] < 0 ? 0 : 1]++
    }
    assert.ok(Math.abs(lo[1]) < 0.005 && hi[1] > 1.74 && hi[1] < 1.95, `${g.name} height ${hi[1]}`)
    assert.ok(entry.scale * hi[1] > 1.15 && entry.scale * hi[1] < 1.85)
    assert.ok(hi[2] > 0.15 && hi[2] > -lo[2] - 0.12, `${g.name} faces +z`)
    assert.ok(nose > 0.1, `${g.name} has a nose (${nose})`)
    assert.ok(eyes[0] > 3 && eyes[1] > 3, `${g.name} has two eyes`)
    faces[name].push(face)
    if (name === 'people3c') assert.ok(tips.size >= 8, `${g.name} has fingers (${[...tips]})`)
    else assert.ok(tips.size <= 4, `${g.name}: a street figure's hand is one piece (${[...tips]})`)
    for (const [i, side, x] of [[1, -1, joints.legX], [2, 1, joints.legX], [3, -1, entry.armX], [4, 1, entry.armX]]) {
      const limb = limbs[i]
      assert.ok(limb.n > 60 && limb.joint, `${g.name} limb ${i}`)
      assert.ok(Math.abs(limb.x / limb.n - side * x) < 0.03, `${g.name} limb ${i} at x ${limb.x / limb.n}`)
      assert.ok(limb.top <= (i < 3 ? joints.hip : joints.shoulder) + 0.06, `${g.name} limb ${i} top ${limb.top}`)
    }
    assert.ok(entry.armX > 0.15 && entry.armX < 0.25)
    if (entry.skirt) assert.ok(limbs[1].top < 0.7 && limbs[2].top < 0.7)
    // Soft weights: two bytes a vertex, only on the trunk and its clothes, only where SOFT says.
    assert.ok(entry.soft && entry.soft[1] === 2 * a.position.count, `${g.name} soft`)
    const soft = new Uint8Array(bin.buffer, bin.byteOffset + entry.soft[0], entry.soft[1])
    const peak = [0, 0]
    for (let k = 0; k < a.position.count; k++)
      for (const c of [0, 1]) {
        const w = soft[2 * k + c]
        if (w && (a.aLimb.getX(k) !== 0 || a.aPart.getX(k) === 3)) assert.fail(`${g.name}: a limb, hair or shoe vertex is soft`)
        peak[c] = Math.max(peak[c], w)
      }
    const want = SOFT[g.name] ?? [0, 0]
    for (const c of [0, 1]) assert.ok(want[c] ? peak[c] > 100 : peak[c] === 0, `${g.name} soft ${c}: ${peak[c]}`)
    shape[g.name] = shapeOf(a)
    g.dispose()
  })
  // Bodies differ as people do: curves, muscle and the want of it.
  const { man, baddie, curvy, strong, scrawny } = shape
  for (const w of [baddie, curvy]) {
    assert.ok(w.hips > man.hips + 0.02, `hips ${w.hips} against ${man.hips}`)
    assert.ok(w.seat < man.seat - 0.025, `seat ${w.seat} against ${man.seat}`)
    assert.ok(w.bust - w.under > man.bust - man.under + 0.025, `bust ${w.bust - w.under} against ${man.bust - man.under}`)
    assert.ok(w.waist < w.hips * 0.75, 'a waist narrower than the hips')
  }
  assert.ok(strong.arm > scrawny.arm * 1.6 && strong.shoulders > scrawny.shoulders + 0.05, `strong against scrawny: arm ${strong.arm} / ${scrawny.arm}, shoulders ${strong.shoulders} / ${scrawny.shoulders}`)
  assert.equal(listed.figures.find((f) => f.name === 'child').scale, 0.66)
  assert.equal(listed.figures.find((f) => f.name === 'elder').coat, 0.5)
  // The cast's faces are lofted much finer than the street's.
  if (name === 'people3c' && faces.people3?.length) faces.people3c.forEach((n, i) => assert.ok(n > 2.5 * faces.people3[i], `face ${i}: ${n} against ${faces.people3[i]}`))
})
