import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { streetPack } from '../public/streetPack.js'
import { createStreetDebris } from '../public/streetDebris.js'
import { createWalkers } from '../public/walkers.js'
import { City } from '../public/roam.js'
import { FRONTS } from '../public/streetFronts.js'

function files(t) {
  t.mock.method(globalThis, 'fetch', async url => {
    const data = readFileSync(url)
    return {ok: true, json: async () => JSON.parse(data), arrayBuffer: async () => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)}
  })
}

test('street asset tables match the geometry and stay inside their atlas and buffer bounds', async t => {
  files(t)
  const pack = await streetPack('facade-props')
  assert.deepEqual(pack.map(g => g.name).sort(), Object.keys(FRONTS).filter(k => k !== 'bay').sort())
  for (const g of [...pack, ...await streetPack('people'), ...await streetPack('debris-props')]) {
    const a = g.attributes
    assert.ok(g.index.array.every(i => i < a.position.count))
    assert.ok(g.index.count / 3 < 500)
    assert.ok(a.position.array.every(Number.isFinite))
    for (const attr of Object.values(a)) assert.equal(attr.count, a.position.count)
    if (a.aLimb) {
      assert.ok(a.aLimb.array.every(i => i <= 4))
      assert.ok(a.aPart.array.every(i => i <= 3))
    }
    g.dispose()
  }
  for (const file of ['facade-bays.webp','facade-glow.webp']) {
    const data = readFileSync(new URL('../public/assets/' + file, import.meta.url))
    assert.equal(data.toString('ascii', 8, 16), 'WEBPVP8 ')
    assert.equal(data.readUInt16LE(26), 4 * 512)
    assert.equal(data.readUInt16LE(28), 2 * 320)
  }
})

test('the crash ring separates masonry and body trim and drops expired chips', async t => {
  files(t)
  const mat = new THREE.MeshStandardMaterial()
  const ring = createStreetDebris(mat, false)
  assert.ok(await ring.ready)
  for (let i = 0; i < ring.count; i++) {
    ring.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i, 1, 0))
    ring.setColorAt(i, new THREE.Color(0xbca998), i < 210)
  }
  ring.instanceMatrix.needsUpdate = true
  assert.equal(ring.children.length, 7)
  assert.equal(ring.children.reduce((n, g) => n + g.count, 0), ring.count)
  assert.equal(ring.getObjectByName('chip-trim').count, 70)
  assert.ok(ring.children.every(g => g.count > 0 && g.count <= g.instanceMatrix.count))
  for (let i = 0; i < ring.count; i++) ring.setMatrixAt(i, new THREE.Matrix4().makeScale(.0001,.0001,.0001))
  ring.instanceMatrix.needsUpdate = true
  assert.ok(ring.children.every(g => g.count === 0))
  ring.dispose()
  assert.equal(ring.children.length, 0)
  mat.dispose()
})

test('failed and low-detail debris packs retain the simple geometry', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ok:false, status:404}))
  const mat = new THREE.MeshStandardMaterial()
  for (const low of [true, false]) {
    const ring = createStreetDebris(mat, low)
    assert.equal(await ring.ready, false)
    ring.setMatrixAt(0, new THREE.Matrix4())
    ring.setColorAt(0, new THREE.Color())
    ring.instanceMatrix.needsUpdate = true
    assert.equal(ring.getObjectByName('chip-fallback').count, 1)
    ring.dispose()
  }
  mat.dispose()
})

test('pedestrian rigs from the best pack on offer compact, clear and dispose together', async t => {
  files(t)
  globalThis.document = {}
  t.after(() => { delete globalThis.document })
  const scene = new THREE.Scene(), city = new City()
  city.add(0,0,{n:['Main'],r:[[3,0,0,80,2,0,60,[0,1000,5000,1000]]],b:[]})
  let seed = 358
  const make = more => createWalkers({scene,city,ground:()=>0,random:()=> (seed = seed * 16807 % 2147483647) / 2147483647, ...more})
  const named = () => scene.children.filter(s => s.name.startsWith('walker-'))
  const crowd = make()
  assert.ok(await crowd.ready)
  const car = {x:200, z:-100}
  // The newer pack first: one rig a figure, each at the scale and shoulder width its listing gives.
  const listed = JSON.parse(readFileSync(new URL('../public/assets/people3.json', import.meta.url))).figures // the best pack: people3
  const rigs = named()
  assert.deepEqual(rigs.map(g => g.name), listed.map(f => 'walker-' + f.name))
  rigs.forEach((g, n) => {
    assert.equal(g.userData.size, listed[n].scale)
    assert.equal(g.userData.armX, listed[n].armX)
    assert.ok(g.castShadow && g.customDepthMaterial.isMeshDepthMaterial)
    assert.equal(g.customDepthMaterial, rigs[0].customDepthMaterial)
    assert.equal(g.material, rigs[0].material)
  })
  assert.equal(listed.find(f => f.name === 'child').scale, 0.66)
  const m = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3()
  for (let frame = 0; frame < 40; frame++) {
    crowd.update(.016, car, [car], frame < 20 ? 1 : .6)
    assert.ok(crowd.count > 0)
    assert.equal(rigs.reduce((n, g) => n + g.count, 0), crowd.count)
    // Each person is drawn by one rig, in turn, wearing their own colours at their own size.
    const used = rigs.map(() => 0)
    for (const p of crowd.people) {
      const k = p.kind % rigs.length, g = rigs[k], j = used[k]++, a = g.geometry.attributes
      assert.deepEqual([...a.aTop.array.subarray(3 * j, 3 * j + 3)], p.top.map(Math.fround))
      assert.deepEqual([...a.aSkin.array.subarray(4 * j, 4 * j + 4)], p.skin.map(Math.fround))
      assert.equal(a.aGait.array[4 * j + 3], Math.fround(p.seed))
      assert.equal(a.aPose.array[4 * j], Math.fround((p.act === 3 && p.round ? 8 : p.act) + listed[k].armX)) // a big belly: hands on hips, not folded
      g.getMatrixAt(j, m)
      m.decompose(at, turn, size)
      assert.ok(Math.abs(at.x - p.x) < 1e-3 && Math.abs(size.y - p.scale * listed[k].scale) < 1e-5)
      assert.equal(p.size, p.scale * listed[k].scale)
    }
    assert.deepEqual(used, rigs.map(g => g.count))
  }
  assert.equal(scene.children.find(s => s.name === 'walkers').count, 0)
  crowd.clear()
  assert.ok(rigs.every(g => g.count === 0))
  crowd.dispose()
  assert.equal(scene.children.length, 0)
  // Without that pack, the four older figures; with none at all, the plain jointed one.
  const older = make({packs: ['no-such-people', 'people']})
  assert.ok(await older.ready)
  assert.deepEqual(named().map(g => g.name), ['walker-man', 'walker-woman', 'walker-elder', 'walker-youth'])
  for (const g of named()) assert.ok(g.userData.size === 1 && g.userData.armX > .15 && g.userData.armX < .3)
  older.update(.016, car)
  assert.equal(named().reduce((n, g) => n + g.count, 0), older.count)
  older.dispose()
  const plain = make({packs: ['no-such-people']})
  assert.equal(await plain.ready, false)
  plain.update(.016, car)
  assert.equal(scene.children.length, 1)
  assert.ok(plain.count > 0 && scene.children[0].count === plain.count && scene.children[0].visible)
  plain.dispose()
  assert.equal(scene.children.length, 0)
})
