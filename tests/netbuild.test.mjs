// What a player sends to the others (net/mesh.mjs send): the car's build only when it is needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Mesh, BUILD_MS } from '../net/mesh.mjs'

test('the build goes with the first states, on a change, on a reset and every few seconds, and never otherwise', () => {
  let t = 1000
  const out = []
  const mesh = Object.assign(Object.create(Mesh.prototype), { world: { members: new Set(['a']) }, where: new Map([['a', { x: 0, z: 0 }]]), sentAt: new Map(), builds: new Map(), now: () => t, to: (id, m) => out.push(m.u) })
  const u = { seq: 1, t: 1, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }, build = { vehicle: 1, paint: 2 }
  const send = (more = {}) => { t += 50; out.length = 0; mesh.send({ ...u, build, ...more }); return !!out[0].build }
  assert.deepEqual([send(), send(), send(), send(), send()], [true, true, true, false, false])
  assert.equal(out[0].x, 0, 'the rest of the state is always there')
  assert.equal(send({ build: { vehicle: 2 } }), true, 'a new build at once')
  assert.equal(send({ recover: true }), true)
  let builds = 0
  for (let i = 0; i < 400; i++) if (send()) builds++
  assert.ok(builds <= 3 + 20000 / BUILD_MS, builds + ' in 20 s')
  mesh.world.members.add('b')
  t += 50; out.length = 0
  mesh.send({ ...u, build })
  assert.ok(out.at(-1).build, 'a newcomer gets it')
})
