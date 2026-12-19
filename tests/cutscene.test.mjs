// The cut scenes (public/cutscene.js) and their sets (tools/scene_assets.py -> public/assets/scene-props.*).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { readUnits } from '../public/units3d.js'
import { CELLS, LOOKS, SETS, headY, lookOf, plan, readTime, stage } from '../public/cutscene.js'

const assets = new URL('../public/assets/', import.meta.url)
const pack = () => {
  const meta = JSON.parse(readFileSync(new URL('scene-props.json', assets)))
  const bin = readFileSync(new URL('scene-props.bin', assets))
  return readUnits(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength))
}
const people = JSON.parse(readFileSync(new URL('people3.json', assets))).figures.map((f) => f.name)

test('every set has its model, and the atlas cells agree with the Blender script', () => {
  const p = pack()
  assert.deepEqual(p.cells, CELLS)
  for (const [name, S] of Object.entries(SETS)) {
    if (!S.prop) continue
    const prop = p.props[S.prop]
    assert.ok(prop?.shell && prop.decal && prop.lamp, name)
    assert.ok(prop.triangles > 500, name)
  }
})

test('marks stand inside the room, on its floor; shots stand inside it and look at someone', () => {
  const p = pack()
  for (const [name, S] of Object.entries(SETS)) {
    const model = S.prop ? p.props[S.prop] : { min: [-30, -1, -30], max: [30, 30, 30] }
    const box = { min: S.extent?.min ?? model.min, max: S.extent?.max ?? model.max }
    const inside = ([x, y, z], pad = 0.1) => x > box.min[0] + pad && x < box.max[0] - pad && y >= box.min[1] - 0.2 && y < box.max[1] && z > box.min[2] + pad && z < box.max[2] - pad
    for (const [mark, at] of Object.entries(S.marks)) {
      assert.ok(inside(at), `${name} ${mark} ${at}`)
      assert.ok(Number.isFinite(at[3]), `${name} ${mark} faces somewhere`)
    }
    for (const [id, sh] of Object.entries(S.shots)) {
      assert.ok(inside(sh.from, 0.02), `${name} shot ${id} from ${sh.from}`)
      if (sh.to) assert.ok(inside(sh.to, 0.02), `${name} shot ${id} to`)
      assert.ok(sh.fov >= 20 && sh.fov <= 70, `${name} shot ${id} fov`)
      // The camera looks at a point at least a metre away, and that point is inside the set.
      assert.ok(Math.hypot(sh.look[0] - sh.from[0], sh.look[1] - sh.from[1], sh.look[2] - sh.from[2]) > 1, `${name} ${id}`)
    }
    for (const [mark, shot] of Object.entries(S.shotOf)) {
      assert.ok(S.marks[mark], `${name}: ${mark}`)
      assert.ok(S.shots[shot], `${name}: ${shot}`)
    }
    assert.ok(S.shots[S.wide], name)
    for (const mark of Object.values(S.cast)) assert.ok(S.marks[mark], `${name} cast ${mark}`)
    for (const mark of Object.keys(S.extras)) assert.ok(S.marks[mark], `${name} extra ${mark}`)
  }
})

test("each speaker's close shot frames the speaker's head", () => {
  for (const [name, S] of Object.entries(SETS)) {
    if (name === 'world') continue
    for (const [mark, shot] of Object.entries(S.shotOf)) {
      const at = S.marks[mark], [x, , z] = at, sh = S.shots[shot]
      const cam = new THREE.PerspectiveCamera(sh.fov, 16 / 9, 0.05, 100)
      cam.position.set(...sh.from)
      cam.lookAt(...sh.look)
      cam.updateMatrixWorld()
      // The crown of the head, the face and the chest below it are all on the screen (inside the
      // letterbox bars, which cover y beyond ±0.78).
      for (const drop of [-0.14, 0, 0.35]) {
        const p = new THREE.Vector3(x, headY(at) - drop, z).project(cam)
        assert.ok(Math.abs(p.x) < 0.9 && Math.abs(p.y) < (drop < 0 ? 0.76 : 0.74) && p.z < 1, `${name}: ${mark} in ${shot} (${drop}): ${p.x.toFixed(2)}, ${p.y.toFixed(2)}`)
      }
    }
  }
})

test('a plan puts speakers on marks, picks shots, and gives every line time to be read', () => {
  const lines = [
    [null, 'Courtroom 4. Nine in the morning.'],
    ['Magistrate Mthembu', 'Case four. The State against Sbu Maseko.'],
    ['Sbu', 'Present, your worship.', { pose: 'still' }],
    ['Prosecutor Mahlangu', 'Reckless driving, failing to stop, and a race on a public road.', { shot: 'wide' }],
    ['a stranger', 'Who is that?'],
  ]
  const steps = plan('court', lines)
  assert.equal(steps[0].shot, 'wide')
  assert.equal(steps[0].mark, null)
  assert.equal(steps[1].mark, 'judge')
  assert.equal(steps[1].shot, 'bench-close')
  assert.equal(steps[2].shot, 'dock-close')
  assert.equal(steps[2].pose, 'still')
  assert.equal(steps[3].shot, 'wide')
  assert.ok(steps[4].mark && !Object.values(SETS.court.cast).includes(steps[4].mark), 'a new speaker takes a free mark')
  for (const s of steps) assert.ok(s.seconds >= readTime(s.text) && s.seconds >= 2.6)
  assert.ok(readTime('x'.repeat(200)) > 10)
  // Nobody shares a mark.
  const on = stage('court', lines)
  assert.equal(new Set(on.map((f) => f.mark)).size, on.length)
  assert.ok(on.some((f) => f.who === 'Sbu' && f.mark === 'dock'))
  assert.throws(() => plan('moon', lines))
})

test('everyone on stage has a people3 figure; looks are stable', () => {
  for (const [who, look] of Object.entries(LOOKS)) {
    assert.ok(people.includes(look.figure), `${who}: ${look.figure}`)
    for (const c of [look.top, look.legs, look.skin]) assert.match(c, /^#[0-9a-f]{6}$/)
  }
  for (const name of ['someone', 'Lerato', 'gogo', 'youth']) {
    assert.ok(people.includes(lookOf(name).figure), name)
    assert.deepEqual(lookOf(name), lookOf(name))
  }
  for (const set of Object.keys(SETS)) for (const f of stage(set, [])) assert.ok(people.includes(lookOf(f.who).figure), `${set} ${f.who}`)
})
