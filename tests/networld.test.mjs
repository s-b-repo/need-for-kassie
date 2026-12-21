// The networked 3D events: worlds carry a shared start, the bridge tells the page the map stamp and
// that start with mesh-world, mesh-start goes to the creator of a world, and mesh-world-event is
// validated in the bridge before the mesh is touched, then broadcast to the world's members.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { createIdentity } from '../net/identity.mjs'
import { DHT } from '../net/dht.mjs'
import { MeshPeer } from '../net/bridge.mjs'
import { Mesh, WORLD_START } from '../net/mesh.mjs'

const D = 8 // a light proof of work, so the tests run fast
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50) } return false }

test('bridge: mesh-world-event is validated before the mesh is touched', async () => {
  const out = []
  const peer = new MeshPeer((m) => out.push(m), { compat: 'nfk-mesh-1:0.5.0:abcd1234' })
  const bad = [undefined, null, 'x', 5, [], {}, { map: 'nope', type: 'x' }, { map: 'abcd1234' }, { map: 'abcd1234', type: '' }, { map: 'abcd1234', type: 1 }, { map: 'abcd1234', type: 'x', pad: 'y'.repeat(1100) }]
  for (const ev of bad) {
    await peer.command({ type: 'mesh-world-event', event: ev })
    assert.equal(out.at(-1)?.type, 'mesh-error', 'rejected: ' + JSON.stringify(ev)?.slice(0, 40))
  }
  // A good event with no world: there is no mesh to publish to.
  await peer.command({ type: 'mesh-world-event', event: { map: 'abcd1234', type: 'wreck' } })
  assert.equal(out.at(-1)?.type, 'mesh-error')
})

test('bridge: a good mesh-world-event is broadcast to every member of the world', async () => {
  const out = []
  const peer = new MeshPeer((m) => out.push(m), { compat: 'nfk-mesh-1:0.5.0:abcd1234' })
  const sent = []
  const members = new Set(['id1', 'id2'])
  peer.mesh = { world: { members }, me: { id: 'me' }, to: (id, m) => sent.push([id, m]) }
  const ev = { map: 'abcd1234', type: 'wreck', at: { x: 12, z: -3 } }
  await peer.command({ type: 'mesh-world-event', event: ev })
  // Our own page is told directly, and every other member is sent the internal message.
  assert.deepEqual(out, [{ type: 'mesh-world-event', map: 'abcd1234', event: ev, from: 'me' }])
  assert.deepEqual(sent.map(([id]) => id).sort(), ['id1', 'id2'])
  for (const [id, m] of sent) {
    assert.ok(members.has(id))
    assert.deepEqual(m, { k: 'world-event', map: 'abcd1234', event: ev, from: 'me' })
  }
})

test('mesh: a world-event message pins from to authenticated peer and rejects spoofed or malformed payloads', () => {
  const mesh = new Mesh({ identity: createIdentity({ difficulty: D }), compat: 'nfk-mesh-1:0.5.0:abcd1234', lan: true })
  const seen = []
  mesh.on('world-event', (m) => seen.push(m))
  const id = 'ab'.repeat(32), spoof = 'cd'.repeat(32)
  mesh.world = { id: 'w', members: new Set([id]) } // only a member may publish a world event
  // Sender spoofing `from` is overridden with authenticated `peer` (`id`).
  mesh.handle({ peer: id }, { k: 'world-event', map: 'abcd1234', event: { map: 'abcd1234', type: 'wreck' }, from: spoof })
  assert.deepEqual(seen, [{ map: 'abcd1234', event: { map: 'abcd1234', type: 'wreck' }, from: id }])
  // Malformed or mismatched map events are dropped.
  mesh.handle({ peer: id }, { k: 'world-event', map: 'abcd1234', event: { map: 'other', type: 'wreck' }, from: id })
  mesh.handle({ peer: id }, { k: 'world-event', map: 'abcd1234', event: { type: 'wreck' }, from: id })
  mesh.handle({ peer: id }, { k: 'world-event', map: 'abcd1234', event: { map: 'abcd1234', type: '' }, from: id })
  mesh.handle({ peer: id }, { k: 'world-event', map: 'abcd1234', event: { map: 'abcd1234', type: 'x', pad: 'y'.repeat(1100) }, from: id })
  // A stranger's world-event is not told.
  mesh.handle({ peer: spoof }, { k: 'world-event', map: 'abcd1234', event: { map: 'abcd1234', type: 'wreck' }, from: spoof })
  assert.equal(seen.length, 1)
})

test('bridge: mesh-world carries the map stamp and the shared start; mesh-start goes to the creator; a world event reaches every member', { timeout: 60000 }, async () => {
  // A private DHT swarm in place of the public one.
  const swarm = dgram.createSocket('udp4')
  await new Promise((r) => swarm.bind(0, '127.0.0.1', r))
  const root = new DHT({ send: (buf, h, p) => swarm.send(buf, p, h), lan: true, timeout: 500 })
  swarm.on('message', (buf, r) => root.handle(buf, r))
  const stamp = 'b4379e618f04'
  const compat = 'nfk-mesh-1:0.5.0:' + stamp
  const ids = Array.from({ length: 2 }, () => createIdentity({ difficulty: D }))
  const o = (i) => ({ identity: ids[i], compat, bootstrap: [{ host: '127.0.0.1', port: swarm.address().port }], lan: true, host: '127.0.0.1', difficulty: D })
  const inbox = [[], []]
  const pages = [0, 1].map((i) => new MeshPeer((m) => inbox[i].push(m), o(i)))
  try {
    // The first player starts a world (needs consent, as always).
    await pages[0].command({ type: 'mesh-join', consent: true })
    // The creator is told the shared start, then the world with the map stamp and the start.
    const startMsg = inbox[0].find((m) => m.type === 'mesh-start')
    assert.ok(startMsg, 'mesh-start to the creator')
    assert.deepEqual(startMsg.start, WORLD_START)
    const worldMsg = inbox[0].find((m) => m.type === 'mesh-world')
    assert.ok(worldMsg, 'mesh-world to the creator')
    assert.equal(worldMsg.map, stamp)
    assert.deepEqual(worldMsg.start, WORLD_START)
    assert.equal(worldMsg.created, true)
    assert.deepEqual(pages[0].mesh.world.start, WORLD_START, 'the created world carries the shared start')
    // A second player joins the same world: no mesh-start, but the same map and start.
    await pages[0].mesh.announce()
    await pages[1].command({ type: 'mesh-join', consent: true })
    const world1 = inbox[1].find((m) => m.type === 'mesh-world')
    assert.ok(world1, 'mesh-world to the joiner')
    assert.equal(world1.map, stamp)
    assert.deepEqual(world1.start, WORLD_START)
    assert.equal(world1.created, false)
    assert.ok(!inbox[1].some((m) => m.type === 'mesh-start'), 'mesh-start only goes to the creator')
    assert.deepEqual(pages[1].mesh.world.start, WORLD_START, 'the joined world carries the shared start')
    // Bad events are refused, and nothing is broadcast.
    const bad = [undefined, null, 'x', {}, { map: 'nope', type: 'x' }, { map: stamp }, { map: stamp, type: '' }, { map: stamp, type: 1 }, { map: stamp, type: 'x', pad: 'y'.repeat(1100) }]
    for (const ev of bad) {
      await pages[0].command({ type: 'mesh-world-event', event: ev })
      assert.equal(inbox[0].at(-1)?.type, 'mesh-error', 'rejected: ' + JSON.stringify(ev)?.slice(0, 40))
    }
    assert.equal(inbox[1].filter((m) => m.type === 'mesh-world-event').length, 0, 'nothing broadcast for a bad event')
    // A good event is broadcast to every member: both pages are told.
    const ev = { map: stamp, type: 'wreck', at: { x: 12, z: -3 } }
    await pages[0].command({ type: 'mesh-world-event', event: ev })
    await until(() => inbox[0].some((m) => m.type === 'mesh-world-event') && inbox[1].some((m) => m.type === 'mesh-world-event'))
    for (const i of [0, 1]) {
      const got = inbox[i].find((m) => m.type === 'mesh-world-event')
      assert.deepEqual(got, { type: 'mesh-world-event', map: stamp, event: ev, from: ids[0].id })
    }
  } finally {
    await Promise.all(pages.map((p) => p.stop()))
    root.destroy()
    swarm.close()
  }
})
