// Vivid remote-car FX bitmask sync, meshcars.js visual forwarding, spatial audio/FX,
// and net-safe player-to-player collision/shunt physics verified against anticheat.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clean as cleanBridge } from '../net/bridge.mjs'
import { createReferee } from '../public/anticheat.js'
import { createMeshCars, sample, stateOf, steerOf } from '../public/meshcars.js'
import { createNetplay, SEND_EVERY } from '../public/netplay.js'
import {
  FX,
  MAX_REMOTE_DV,
  MAX_SHUNT_DV,
  packFx,
  unpackFx,
  spatialGain,
  spatialPan,
  computePeerCollision,
  applyIncomingShunt,
  createMpFx,
} from '../public/mpFx.js'

const P1 = '11'.repeat(32)
const P2 = '22'.repeat(32)

test('mpFx: 12-bit FX bitmask pack/unpack round-trips every flag cleanly', () => {
  assert.equal(packFx({}), 0)
  const all = {
    boost: true, surge: true, brake: true, drift: true, lights: true,
    brights: true, hazard: true, signal: -1, siren: true, dark: true, shunt: true,
  }
  const bits = packFx(all)
  assert.ok(bits > 0 && bits <= 4095)
  assert.deepEqual(unpackFx(bits), all)
  const rightSig = unpackFx(packFx({ signal: 1 }))
  assert.equal(rightSig.signal, 1)
  assert.equal(rightSig.boost, false)
})

test('bridge clean() & meshcars stateOf() preserve exact legacy keys when FX absent and validate vivid FX when active', () => {
  const baseCar = { x: 10, y: 0, z: -20, h: 0.4, vx: 15, vz: -8 }
  const plain = stateOf(baseCar, { vehicle: 1 })
  assert.deepEqual(Object.keys(plain).sort(), ['build', 'h', 'vx', 'vz', 'x', 'y', 'z'])
  assert.deepEqual(Object.keys(cleanBridge({ x: 10, y: 0, z: -20, h: 0.4, vx: 15, vz: -8 }, 1, 1000)).sort(), ['h', 'seq', 't', 'vx', 'vz', 'x', 'y', 'z'])

  const vivid = stateOf(baseCar, { vehicle: 1 }, null, null, {
    boost: true, drift: true, hazard: true, siren: true, steer: -0.65, damage: 0.72, backfire: 0.85, glowMode: 'rainbow',
  })
  assert.equal(vivid.fx, FX.BOOST | FX.DRIFT | FX.HAZARD | FX.SIREN)
  assert.equal(vivid.st, -0.65)
  assert.equal(vivid.dmg, 0.72)
  assert.equal(vivid.bf, 0.85)
  assert.equal(vivid.gm, 3)

  const cleaned = cleanBridge({ ...vivid, build: undefined }, 2, 1050)
  assert.equal(cleaned.fx, vivid.fx)
  assert.equal(cleaned.st, -0.65)
  assert.equal(cleaned.dmg, 0.72)
  assert.equal(cleaned.bf, 0.85)
  assert.equal(cleaned.gm, 3)

  // Malformed / out-of-range FX fields are stripped safely without dropping the car state.
  const sanitized = cleanBridge({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, fx: 99999, st: 9, dmg: -5, bf: NaN, gm: 99 }, 3, 1100)
  assert.equal(sanitized.fx, undefined)
  assert.equal(sanitized.st, undefined)
  assert.equal(sanitized.dmg, undefined)
  assert.equal(sanitized.bf, undefined)
  assert.equal(sanitized.gm, undefined)
})

test('meshcars: forwards full vivid FX, damage smoke, KSS strobe, and yaw-rate extrapolation while keeping steerOf invariant', () => {
  // Yaw-rate heading extrapolation when ahead > 0, and steerOf(sample(states, last.at)) === 0 preserved.
  const states = [
    { at: 0, x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -15 },
    { at: 100, x: 0, y: 0, z: -1.5, h: 0.08, vx: 0, vz: -15 },
  ]
  assert.equal(steerOf(sample(states, 100)), 0)
  const ext = sample(states, 200)
  assert.ok(ext.h > 0.08 && ext.h < 0.2, 'heading extrapolates smoothly along turn')

  let t = 0
  const added = new Set()
  const scene = { add: (m) => added.add(m), remove: (m) => added.delete(m) }
  let lastUpdate = null
  let lastWear = null
  const build = () => ({
    visible: true,
    position: { set() {} },
    rotation: { set() {} },
    userData: {
      dispose() {},
      update(s) { lastUpdate = s },
      wear(w) { lastWear = w },
    },
  })
  const others = createMeshCars({ scene, build, now: () => t })
  const fxBits = packFx({ boost: true, surge: true, drift: true, lights: true, brights: true, hazard: true, signal: 1, siren: true })
  others.message({
    type: 'mesh-car',
    id: P1,
    u: { x: 20, y: 0, z: -10, h: 0.2, vx: 0, vz: -25, build: { vehicle: 2 }, fx: fxBits, st: 0.45, dmg: 0.8, bf: 0.9, gm: 4 },
  })
  t += 50
  others.frame({ dt: 0.016, clock: 0.05, from: { x: 0, z: 0 } })
  assert.ok(lastUpdate, 'userData.update called')
  assert.equal(lastUpdate.boost, true)
  assert.equal(lastUpdate.surge, true)
  assert.equal(lastUpdate.drift, true)
  assert.equal(lastUpdate.brights, true)
  assert.equal(lastUpdate.hazard, true)
  assert.equal(lastUpdate.signal, 1)
  assert.equal(lastUpdate.siren, true)
  assert.equal(lastUpdate.steer, 0.45)
  assert.equal(lastUpdate.glowMode, 'split')
  assert.ok(lastUpdate.backfire > 0.5)
  assert.ok(lastWear && lastWear.smoke > 0.5, 'bonnet smoke applied when remote damage > 0.45')
  assert.ok(added.size >= 2, 'car mesh + KSS blue strobe added to scene')

  const list = others.list()
  assert.equal(list.length, 1)
  assert.equal(list[0].fx, fxBits)
  assert.equal(list[0].dmg, 0.8)
  assert.equal(list[0].build.vehicle, 2)
  others.dispose()
  assert.equal(added.size, 0, 'all meshes & strobes disposed cleanly')
})

test('mpFx: remote drift smoke, backfire pop, spatial audio attenuation, collision/shunt physics, and anti-cheat compatibility', () => {
  assert.ok(spatialGain(0) > spatialGain(40) && spatialGain(40) > spatialGain(120) && spatialGain(200) === 0)
  assert.ok(spatialPan({ x: 0, z: 0, h: 0 }, 20, 0) > 0.9)
  assert.ok(spatialPan({ x: 0, z: 0, h: 0 }, -20, 0) < -0.9)

  // Head-on / side-shunt collision stays strictly clamped inside anticheat.js accel/speed limits.
  const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -30, w: 0, hl: 2.2, hw: 0.92, damage: 0 }
  const remote = { x: 0.9, y: 0, z: -1.8, h: 0, vx: -12, vz: -15, hl: 2.2, hw: 0.92 }
  const hit = computePeerCollision(car, remote, { carShunt: true, impulseScale: 1.65, braceFactor: 0.4 })
  assert.ok(hit && hit.outbound)
  assert.ok(Math.hypot(hit.local.dvx, hit.local.dvz) <= MAX_REMOTE_DV + 1e-6)
  assert.ok(Math.hypot(hit.outbound.dvx, hit.outbound.dvz) <= MAX_SHUNT_DV + 1e-6)
  assert.equal(hit.outbound.shunt, true)

  // Verify a clamped shunt impulse never triggers an anticheat kick on an honest driving stream!
  let refT = 1000
  const ref = createReferee({ specOf: () => ({ top: 75, accel: 16 }), now: () => refT })
  let simX = 0, simZ = 0, simVx = 0, simVz = -28
  for (let i = 1; i <= 60; i++) {
    refT += 50
    if (i === 30) { simVx += hit.local.dvx; simVz += hit.local.dvz }
    simX += simVx * 0.05
    simZ += simVz * 0.05
    const v = ref.observe(P1, { seq: i, t: refT, x: simX, y: 0, z: simZ, h: 0, vx: simVx, vz: simVz })
    assert.notEqual(v.verdict, 'kick', `frame ${i} must never false-kick on clamped peer collision: ${v.flags}`)
  }

  // Incoming mp-shunt rejects far-away griefers (> 16 m) and clamps nearby shunts cleanly.
  const farRes = applyIncomingShunt({ x: 0, z: 0, vx: 0, vz: 0 }, { dvx: 10, dvz: 0, dmg: 0.1 }, { x: 200, z: 0 })
  assert.equal(farRes.applied, false)
  const victim = { x: 0, z: 0, vx: 0, vz: -15, w: 0, damage: 0 }
  const nearRes = applyIncomingShunt(victim, { dvx: 10, dvz: 0, dw: 1.5, dmg: 0.1, shunt: true, rel: 14 }, { x: 2, z: -1 })
  assert.equal(nearRes.applied, true)
  assert.ok(victim.vx > 0 && victim.damage > 0)

  // Live createMpFx emits drift smoke, backfire flash, oncoming glare, and contact callbacks (respecting spawn grace).
  let nowMs = 5000
  const drifts = [], pops = [], contacts = [], shuntsOut = []
  const smokeFx = {
    emitDrift: (...a) => drifts.push(a),
    emitBackfire: (...a) => pops.push(a),
  }
  const fx = createMpFx({
    smokeFx,
    now: () => nowMs,
    onContact: (c) => contacts.push(c),
    onShuntOut: (id, out) => shuntsOut.push([id, out]),
  })
  const peer = {
    id: P2, x: 0.2, y: 0, z: -3.5, h: Math.PI, vx: 0, vz: 20, speed: 20, age: 50,
    fx: FX.DRIFT | FX.BRIGHTS, bf: 0.8, build: { vehicle: 1 },
  }
  const oncomingPeer = {
    id: P1, x: 0, y: 0, z: -25, h: Math.PI, vx: 0, vz: 18, speed: 18, age: 50,
    fx: FX.BRIGHTS, bf: 0, build: { vehicle: 2 },
  }
  fx.grace(1000)
  const duringGrace = fx.step(0.1, { car: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -20, damage: 0 }, peers: [peer, oncomingPeer], night: 0.8 })
  assert.equal(contacts.length, 0, 'spawn grace blocks collision')
  assert.ok(drifts.length >= 2, 'remote drift smoke emitted')
  assert.equal(pops.length, 1, 'remote backfire emitted on rising edge')
  assert.ok(duringGrace.glare > 0, 'night oncoming brights produce glare')

  nowMs += 1500
  fx.step(0.1, { car: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: -20, damage: 0 }, peers: [peer], night: 0.8 })
  assert.equal(contacts.length, 1, 'collision fires once grace ends')
  assert.equal(contacts[0].peerId, P2)
  assert.equal(shuntsOut.length, 1)
})

test('netplay: exposes me, peers(), peer(id), pingOf(id), transport, and onPeerContact cleanly', () => {
  const sentStates = [], sentEvents = [], listeners = new Set()
  const online = {
    active: true,
    send: (u) => sentStates.push(u),
    event: (ev) => sentEvents.push(ev),
    on: (fn) => listeners.add(fn),
    off: (fn) => listeners.delete(fn),
  }
  const push = (m) => { for (const fn of listeners) fn(m) }
  const fakeMake = () => ({ visible: true, position: { set() {} }, rotation: { set() {} }, userData: { dispose() {}, update() {} } })
  const net = createNetplay({ scene: { add() {}, remove() {} }, root: null, online, build: () => ({ vehicle: 1 }), make: fakeMake, names: false })

  push({ type: 'mesh-world', world: '1122334455667788', members: [P2], me: P1, map: 'abcd1234ef56' })
  push({ type: 'mesh-status', online: true, me: P1, map: 'abcd1234ef56', members: [P2], peers: [{ id: P2, rtt: 18, relayed: false, lan: true }] })
  push({ type: 'mesh-car', id: P2, u: { x: 30, y: 0, z: 0, h: 0, vx: 10, vz: 0, build: { vehicle: 4 }, fx: FX.BOOST } })
  net.frame(SEND_EVERY, { car: { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }, fx: { boost: true, brights: true } })

  assert.equal(net.me, P1)
  assert.equal(net.pingOf(P2), 18)
  const list = net.peers()
  assert.equal(list.length, 1)
  assert.equal(list[0].id, P2)
  assert.equal(list[0].lan, true)
  assert.equal(list[0].vehicle, 4)
  assert.equal(net.peer(P2)?.rtt, 18)
  assert.equal(sentStates.at(-1).fx, FX.BOOST | FX.BRIGHTS)
  assert.ok(net.transport && typeof net.transport.send === 'function')
  net.dispose()
})
