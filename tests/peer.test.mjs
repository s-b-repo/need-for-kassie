import { test } from 'node:test'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import WebSocket from 'ws'
import assert from 'node:assert/strict'
import tls from 'node:tls'
import { once, EventEmitter } from 'node:events'
import { Peer, policy } from '../peer.mjs'
import { stock, factory, tracks, known } from '../public/model.js'
function client(t) {
  const events = new EventEmitter()
  const peer = new Peer((m) => events.emit('msg:' + m.type, m))
  t.after(() => peer.stop())
  peer.next = async (key) => (await once(events, 'msg:' + key))[0]
  return peer
}
test(
  'single use hybrid invitation, authentication, timing and bounds',
  { timeout: 12000 },
  async (t) => {
    const a = client(t),
      b = client(t)
    const created = a.next('invite')
    a.command({ type: 'host', build: stock, track: 1, ip: '127.0.0.1' })
    const { invite } = await created
    const fields = invite.split('/')
    const classical = tls.connect({
      ...policy,
      host: fields[1],
      port: +fields[2],
      ecdhCurve: 'X25519',
      rejectUnauthorized: false,
    })
    assert.match((await once(classical, 'error'))[0].message, /handshake failure|alert/i)
    const join = (code) => b.command({ type: 'join', build: stock, invite: code })
    for (const n of [3, 4]) {
      const wrong = fields.slice()
      wrong[n] = '0'.repeat(64)
      const err = b.next('error')
      join(wrong.join('/'))
      assert.match((await err).error, n === 3 ? /fingerprint/ : /failed/)
      assert.ok(!a.socket)
    }
    const start = Promise.all([a.next('start'), b.next('start')])
    join(invite)
    await start
    assert.equal(b.track, 1)
    assert.equal(b.socket.getProtocol(), 'TLSv1.3')
    assert.equal(b.socket.getCipher().standardName, policy.ciphers)
    assert.equal(b.socket.getEphemeralKeyInfo().name, policy.ecdhCurve)
    assert.ok(!a.server)
    const read = b.next('state')
    a.command({ type: 'state', x: 1, z: 100, v: 30, time: 4 })
    assert.equal((await read).z, 100)
    const drop = b.next('error')
    a.socket.write('{"type":"state","x":1000}\n')
    await drop
  },
)

const lobby = async (a, index, build = stock) => {
  const created = a.next('invite')
  a.command({ type: 'host', build, track: index, ip: '127.0.0.1' })
  const { invite } = await created
  assert.equal(invite.split('/')[0], 'NFK1')
  return invite
}

async function match(t, track = 0) {
  const host = client(t),
    guest = client(t)
  const invite = await lobby(host, track)
  const start = Promise.all([host.next('start'), guest.next('start')])
  const garage = host.next('paired')
  guest.command({ type: 'join', build: { ...stock, vehicle: 1 }, invite })
  await start
  const peer = await garage
  assert.equal(peer.track, track)
  assert.equal(peer.other.vehicle, 1)
  return { host, guest, invite }
}

test('cancellation revokes the invite and frees the listener', { timeout: 8000 }, async (t) => {
  const host = client(t),
    guest = client(t)
  const invite = await lobby(host, 0)
  host.command({ type: 'stop' })
  const failure = guest.next('error')
  guest.command({ type: 'join', build: stock, invite })
  assert.match((await failure).error, /failed/)
  assert.equal(host.server, null)
  assert.notEqual((await lobby(host, 1)).split('/')[4], invite.split('/')[4])
})

test(
  'an invite cannot admit a third player or disturb a current session',
  { timeout: 8000 },
  async (t) => {
    const { host, guest, invite } = await match(t, tracks.length - 1)
    const replay = client(t)
    const error = replay.next('error')
    replay.command({ type: 'join', build: stock, invite })
    assert.match((await error).error, /failed/)
    const read = guest.next('state')
    const length = tracks.at(-1).length
    host.command({ type: 'state', x: -1, z: length, v: 61, time: 65, done: true })
    const finish = await read
    assert.equal(finish.z, length)
    assert.equal(finish.done, true)
  },
)

test('invalid course, vehicle and malformed invite fail before connection', async (t) => {
  const peer = client(t)
  for (const command of [
    { type: 'host', track: tracks.length, ip: '127.0.0.1', build: stock },
    { type: 'host', track: 0, ip: '127.0.0.1', build: { ...stock, vehicle: -1 } },
    { type: 'host', track: 0, ip: '127.0.0.1', build: factory[5] },
    { type: 'host', track: 0, ip: '127.0.0.1', build: { ...stock, vehicle: 8 } },
    { type: 'join', invite: 'NFK1/127.0.0.1/0/short', build: stock },
  ]) {
    const error = peer.next('error')
    peer.command(command)
    assert.match((await error).error, /Unable to pair/)
    assert.equal(peer.server, null)
    assert.equal(peer.pending.size, 0)
  }
})

test('every drivable car can pair and a KSS build from a peer is refused', { timeout: 12000 }, async (t) => {
  for (const vehicle of [3, 4]) {
    const host = client(t),
      guest = client(t)
    const invite = await lobby(host, 0, factory[vehicle])
    const paired = Promise.all([host.next('paired'), guest.next('paired')])
    guest.command({ type: 'join', build: factory[4], invite })
    const [seen, welcome] = await paired
    assert.equal(seen.other.vehicle, 4)
    assert.equal(welcome.other.vehicle, vehicle)
    host.stop()
    guest.stop()
  }
  // Speak the protocol by hand so the host has to judge the build itself.
  const host = client(t)
  const invite = await lobby(host, 0)
  const [, ip, port, , secret] = invite.split('/')
  assert.ok(known(factory[6]))
  const raw = tls.connect({ ...policy, host: ip, port: +port, rejectUnauthorized: false })
  t.after(() => raw.destroy())
  await once(raw, 'secureConnect')
  raw.write(JSON.stringify({ type: 'join', secret, build: factory[6] }) + '\n')
  await once(raw, 'close')
  assert.equal(host.socket, null)
  assert.ok(host.server, 'the invite stays open for the invited driver')
  const start = Promise.all([host.next('start'), host.next('paired')])
  const guest = client(t)
  guest.command({ type: 'join', build: factory[1], invite })
  const [, seen] = await start
  assert.equal(seen.other.vehicle, 1)
})

for (const [name, patch] of [
  ['false finish', { done: true }],
  ['past course boundary', { z: tracks[0].length + 1 }],
  ['non-boolean boost', { fire: 'yes' }],
  ['rewound time', { time: 2 }],
]) {
  test('drops malformed race state: ' + name, { timeout: 8000 }, async (t) => {
    const { host, guest } = await match(t)
    const sample = { type: 'state', x: 2, z: 90, v: 31, time: 5 }
    const received = guest.next('state')
    host.command(sample)
    await received
    const error = guest.next('error')
    host.socket.write(JSON.stringify({ ...sample, ...patch }) + '\n')
    assert.match((await error).error, /disconnected/)
  })
}

test('pings go on during a race, and a ping never resets the wound-back check', { timeout: 10000 }, async (t) => {
  const { host, guest } = await match(t)
  const sample = { type: 'state', x: 2, z: 100, v: 31, time: 5 }
  const received = guest.next('state')
  host.command(sample)
  assert.equal((await received).z, 100)
  // A ping and its pong after the first race state: both sides get a real round trip.
  const [mine, theirs] = await Promise.all([host.next('latency'), guest.next('latency')])
  assert.ok(Number.isFinite(mine.rtt) && Number.isFinite(theirs.rtt))
  // Still checked against the last state sent, not against the ping's clock.
  host.command({ ...sample, z: 60, time: 6 })
  const after = guest.next('state')
  host.command({ ...sample, z: 120, time: 6 })
  assert.equal((await after).z, 120, 'the wound-back state was dropped and the next one sent')
  assert.ok(host.socket && !host.socket.destroyed && guest.socket && !guest.socket.destroyed)
})

test('a race pause reaches the other driver both ways, and only as a true or false', { timeout: 8000 }, async (t) => {
  const { host, guest } = await match(t)
  const paused = guest.next('pause')
  host.command({ type: 'pause', on: true })
  assert.deepEqual(await paused, { type: 'pause', on: true })
  const resumed = host.next('pause')
  guest.command({ type: 'pause', on: 'yes' }) // not a boolean: never sent
  guest.command({ type: 'pause', on: false })
  assert.deepEqual(await resumed, { type: 'pause', on: false })
  // A forged pause with a junk value from the wire ends nothing silently: it is refused like any bad message.
  const drop = guest.next('error')
  host.socket.write('{"type":"pause","on":1}\n')
  await drop
})

test('a malformed outgoing snapshot is dropped, not a reason to end the race', { timeout: 8000 }, async (t) => {
  const { host, guest } = await match(t)
  const sample = { type: 'state', x: 2, z: 90, v: 31, time: 5 }
  const received = guest.next('state')
  host.command(sample)
  assert.equal((await received).z, 90)
  // An invalid snapshot never reaches the peer and never ends the race: the driver is not told
  // that pairing failed for a race that is already running.
  for (const bad of [
    { done: true, z: 80 }, // claims the finish without being at the line
    { z: 90, v: 200 }, // faster than anything on the course
    { z: 60, time: 6 }, // wound back
  ])
    host.command({ ...sample, ...bad })
  const after = guest.next('state')
  host.command({ ...sample, z: 120, v: 31, time: 6 })
  assert.equal((await after).z, 120)
  assert.ok(host.socket && !host.socket.destroyed && guest.socket && !guest.socket.destroyed)
})

test('local bridge requires the correct origin and per-launch ticket', { timeout: 8000 }, async (t) => {
  const launcher = spawn(process.execPath, ['play.mjs', '--no-open', '--offline'], {
    cwd: new URL('../', import.meta.url),
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => launcher.kill())
  const lines = createInterface({ input: launcher.stdout })[Symbol.asyncIterator]()
  await lines.next()
  const { host, origin, hash } = new URL((await lines.next()).value)
  const url = 'ws://' + host + '/' + hash.slice(1)
  for (const [address, source] of [
    [url, 'https://wrong.invalid'],
    [url + '0', origin],
  ]) {
    const socket = new WebSocket(address, { origin: source })
    const [error] = await once(socket, 'error')
    assert.ok(error)
  }
  const socket = new WebSocket(url, { origin })
  t.after(() => socket.terminate())
  const [raw] = await once(socket, 'message')
  const list = JSON.parse(raw)
  assert.equal(list.type, 'addresses')
  assert.ok(list.ips.includes('127.0.0.1'))
})
