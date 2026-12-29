// The serverless multiplayer mesh (net/*.mjs) and the anti-cheat referee (public/anticheat.js).
// Everything runs on this machine: a private DHT swarm stands in for the public one, fake resolvers
// stand in for DNS over HTTPS, and a packet filter stands in for routers that block direct traffic.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import dgram from 'node:dgram'
import { mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { encode, decode } from '../net/bencode.mjs'
import { DHT } from '../net/dht.mjs'
import { createDoh, encodeQuery, decodeAnswer } from '../net/doh.mjs'
import { createIdentity, saveIdentity, loadIdentity, powOk, sign, verify } from '../net/identity.mjs'
import { hello, welcome, finish, confirm } from '../net/session.mjs'
import { makeRecord, checkRecord, Book } from '../net/records.mjs'
import { isPublic } from '../net/addr.mjs'
import { createMesh, infohash } from '../net/mesh.mjs'
import { createReferee, createWitness, KICK } from '../public/anticheat.js'
import { MeshPeer, clean, specOf, compatOf, identity } from '../net/bridge.mjs'
import { MAX_PLAYERS } from '../net/records.mjs'
import { factory } from '../public/model.js'

const D = 8 // a light proof of work, so the tests run fast
const ids = Array.from({ length: 6 }, () => createIdentity({ difficulty: D }))
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await wait(50) } return false }

test('bencode: round trip, and strict about what strangers send', () => {
  const v = { a: 1, b: [Buffer.from('xy'), -5, { c: Buffer.alloc(0) }], t: Buffer.from([0, 255]) }
  const d = decode(encode(v))
  assert.equal(d.a, 1)
  assert.equal(d.b[0].toString(), 'xy')
  assert.equal(d.b[1], -5)
  for (const bad of ['i01e', 'i-0e', '5:abc', 'd1:ai1e', 'li1ee0', 'x', '9999999:a', 'l'.repeat(40) + 'e'.repeat(40)]) assert.throws(() => decode(Buffer.from(bad)), bad)
})

test('addresses: private and reserved ranges are not usable from strangers', () => {
  for (const ip of ['10.1.2.3', '192.168.0.1', '127.0.0.1', '172.20.1.1', '169.254.1.1', '100.64.0.1', '224.0.0.1', '0.0.0.0', '255.255.255.255']) assert.equal(isPublic(ip), false, ip)
  for (const ip of ['41.0.0.1', '8.8.8.8', '196.25.1.1']) assert.equal(isPublic(ip), true, ip)
})

test('DHT: a private swarm finds who announced an info-hash', async () => {
  const nodes = []
  for (let i = 0; i < 8; i++) {
    const sock = dgram.createSocket('udp4')
    await new Promise((r) => sock.bind(0, '127.0.0.1', r))
    const dht = new DHT({ send: (b, h, p) => sock.send(b, p, h), lan: true, timeout: 600, bootstrap: nodes.length ? [{ host: '127.0.0.1', port: nodes[0].port }] : [] })
    sock.on('message', (b, r) => dht.handle(b, r))
    nodes.push({ sock, dht, port: sock.address().port })
  }
  for (const n of nodes.slice(1)) await n.dht.bootstrap()
  const hash = infohash('test', 'lobby')
  assert.ok((await nodes[3].dht.announce(hash, nodes[3].port)) >= 1)
  const { peers } = await nodes[6].dht.lookup(hash)
  assert.ok(peers.some((p) => p.port === nodes[3].port), JSON.stringify(peers))
  // A reply from the wrong address, or garbage, is dropped.
  const before = nodes[1].dht.stats.dropped
  nodes[1].dht.handle(Buffer.from('d1:t2:xx1:y1:r1:rd2:id20:aaaaaaaaaaaaaaaaaaaaee'), { address: '127.0.0.1', port: 9 })
  nodes[1].dht.handle(Buffer.from('not bencode'), { address: '127.0.0.1', port: 9 })
  assert.equal(nodes[1].dht.stats.dropped, before + 2)
  for (const n of nodes) { n.dht.destroy(); n.sock.close() }
})

test('DNS over HTTPS: two resolvers must agree; a lying one is outvoted; one alone is not enough', async () => {
  const answers = { cloudflare: ['1.2.3.4', '5.6.7.8'], google: ['1.2.3.4', '5.6.7.8'], quad9: ['6.6.6.6'] }
  // A fake resolver answers in the form it was asked in: JSON, or RFC 8484 wire format (?dns=).
  const reply = (url, ips, ad = true) => {
    if (!url.searchParams.has('dns')) return { ok: true, text: async () => JSON.stringify({ Status: 0, AD: ad, Answer: ips.map((data) => ({ name: 'x', type: 1, TTL: 300, data })) }) }
    const q = Buffer.from(url.searchParams.get('dns'), 'base64url')
    const head = Buffer.from([0, 0, 0x81, ad ? 0xa0 : 0x80, 0, 1, 0, ips.length, 0, 0, 0, 0])
    const rows = ips.map((ip) => Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 0, 1, 44, 0, 4, ...ip.split('.').map(Number)]))
    return { ok: true, arrayBuffer: async () => Buffer.concat([head, q.subarray(12), ...rows]) }
  }
  const fetch = async (url) => reply(url, answers[url.hostname.includes('cloudflare') ? 'cloudflare' : url.hostname.includes('google') ? 'google' : 'quad9'])
  const { addresses, secure } = await createDoh({ fetch }).resolve('router.example.org')
  assert.deepEqual(addresses.sort(), ['1.2.3.4', '5.6.7.8'])
  assert.equal(secure, true)
  const lonely = async (url) => { if (!url.hostname.includes('google')) throw new Error('down'); return fetch(url) }
  await assert.rejects(createDoh({ fetch: lonely }).resolve('router.example.org'), /only 1 of 3/)
  const split = async (url) => reply(url, [url.hostname.length + '.0.0.1'], false)
  await assert.rejects(createDoh({ fetch: split }).resolve('router.example.org'), /disagree/)
  await assert.rejects(createDoh({ fetch }).resolve('bad name!'), /bad name/)
  // The wire-format reader: a real query, compression pointers, and malformed answers.
  const q = encodeQuery('router.example.org', 'A')
  assert.equal(q.toString('hex').slice(24), '06726f75746572076578616d706c65036f72670000010001')
  const ok = await reply(new URL('https://x/?dns=' + q.toString('base64url')), ['9.8.7.6']).arrayBuffer()
  assert.deepEqual(decodeAnswer(ok).Answer, [{ type: 1, TTL: 300, data: '9.8.7.6' }])
  for (const bad of [ok.subarray(0, ok.length - 2), Buffer.from(ok).fill(0x40, 12, 13), Buffer.alloc(11), Buffer.from(q)]) assert.throws(() => decodeAnswer(bad))
})

test('identity: proof of work, signatures, and a private key file only the owner can read', () => {
  const me = ids[0]
  assert.ok(powOk(me.pub, me.pow, D))
  assert.ok(!powOk(me.pub, Buffer.alloc(8), 24))
  const sig = sign(me, Buffer.from('hello'))
  assert.ok(verify(me.pub, Buffer.from('hello'), sig))
  assert.ok(!verify(me.pub, Buffer.from('hellO'), sig))
  const dir = mkdtempSync(join(tmpdir(), 'nfk-id-')), file = join(dir, 'id.json')
  saveIdentity(file, me)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert.equal(loadIdentity(file).id, me.id)
  rmSync(dir, { recursive: true })
})

test('session: hybrid handshake, sealed frames, and every way of cheating it fails', () => {
  const [a, b, c] = ids
  const h = hello(a), seen = new Map()
  const w = welcome(b, h.packet, { seen, difficulty: D })
  assert.ok(w.packet.length < h.packet.length, 'no amplification')
  assert.equal(welcome(b, h.packet, { seen, difficulty: D }), null, 'a replayed HELLO is refused')
  assert.equal(welcome(b, hello(a, { now: () => Date.now() - 600e3 }).packet, { difficulty: D }), null, 'a stale HELLO is refused')
  assert.equal(finish(h.state, w.packet, { expect: c.pub, difficulty: D }), null, 'the wrong player answering is refused')
  const f = finish(h.state, w.packet, { expect: b.pub, difficulty: D })
  const forged = Buffer.from(f.packet); forged[20] ^= 1
  assert.equal(confirm(w.pending, forged), null, 'a forged CONFIRM is refused')
  const sb = confirm(w.pending, f.packet), sa = f.session
  assert.equal(sb.peer, a.id); assert.equal(sa.peer, b.id)
  const frames = [0, 1, 2, 3].map((i) => sa.seal(Buffer.from('m' + i)))
  assert.equal(sb.open(frames[2]).toString(), 'm2')
  assert.equal(sb.open(frames[0]).toString(), 'm0', 'out of order is fine')
  assert.equal(sb.open(frames[2]), null, 'a replayed frame is refused')
  const bad = Buffer.from(frames[3]); bad[bad.length - 3] ^= 0x40
  assert.equal(sb.open(bad), null, 'a tampered frame is refused')
  assert.equal(sa.open(sa.seal(Buffer.from('x'))), null, 'a frame cannot be reflected back')
  assert.equal(sa.open(sb.seal(Buffer.from('back'))).toString(), 'back')
  // Bad work on the identity: refused.
  const lazy = { ...c, pow: Buffer.alloc(8) }
  assert.equal(welcome(b, hello(lazy).packet, { difficulty: 20 }), null)
})

test('records: signed by their subject, fresh, public, and newer replaces older', () => {
  const [a] = ids, compat = 'test:1'
  const good = makeRecord(a, { addrs: ['41.0.0.1:4000'], world: 'ab'.repeat(8), compat, players: 3, seq: 1 })
  assert.equal(checkRecord(good, { compat, difficulty: D }).players, 3)
  assert.equal(checkRecord({ ...good, r: { ...good.r, players: 4 } }, { compat, difficulty: D }), null, 'altered in transit')
  assert.equal(checkRecord(good, { compat: 'other', difficulty: D }), null, 'another game build')
  assert.equal(checkRecord(makeRecord(a, { addrs: ['192.168.1.5:4000'], compat }), { compat, difficulty: D }), null, 'a private address')
  assert.equal(checkRecord(makeRecord(a, { compat, ttl: 60, now: () => Date.now() - 120e3 }), { compat, difficulty: D }), null, 'expired')
  const book = new Book({ compat, difficulty: D })
  assert.ok(book.add(good))
  assert.equal(book.add(good), null, 'same seq again')
  assert.ok(book.add(makeRecord(a, { addrs: ['41.0.0.1:4000'], compat, players: 5, seq: 2 })))
  assert.equal(book.get(a.id).players, 5)
  book.ban(a.id, 60e3)
  assert.equal(book.add(makeRecord(a, { compat, seq: 3 })), null, 'banned')
})

test('anti-cheat: an honest drive passes; teleports, overspeed and a fast clock are kicked', () => {
  let t = 0
  const ref = createReferee({ specOf: () => ({ top: 70, accel: 15 }), now: () => t })
  let x = 0, v = 0
  for (let i = 1; i <= 200; i++) { // accelerate, cruise, brake, with a crash shove
    t += 50
    v = i < 60 ? v + 0.6 : i < 150 ? v : Math.max(0, v - 1)
    if (i === 100) v -= 12
    x += v * 0.05
    const r = ref.observe('honest', { seq: i, t, x, y: 0, z: 0, h: 0, vx: v, vz: 0 })
    assert.equal(r.verdict, 'ok', `frame ${i}: ${r.flags}`)
  }
  assert.equal(ref.observe('honest', { seq: 5, t, x, y: 0, z: 0, h: 0, vx: v, vz: 0 }).flags[0], 'stale', 'reordered UDP is not a strike')
  const cheat = (id, step, frames = 80) => { let last; for (let i = 1; i < frames; i++) { t += 50; last = ref.observe(id, step(i)); if (last.verdict === 'kick') return i } return null }
  assert.ok(cheat('teleporter', (i) => ({ seq: i, t, x: i * 200, y: 0, z: 0, h: 0, vx: 20, vz: 0 })) < 10)
  assert.ok(cheat('rocket', (i) => ({ seq: i, t, x: i * 7, y: 0, z: 0, h: 0, vx: 140, vz: 0 })) < 15)
  // A speed hack: the game runs 1.6 times fast, clock and car together. Kicked within about 10 s.
  const hacked = cheat('speedhack', (i) => ({ seq: i, t: t * 1.6, x: i * 1.6, y: 0, z: 0, h: 0, vx: 32, vz: 0 }), 400)
  assert.ok(hacked !== null && hacked * 0.05 < 12, String(hacked))
  assert.ok(cheat('junk', (i) => ({ seq: i, t, x: NaN })) <= 3)
  assert.ok(KICK > 0)
  // Race results stand on a two-thirds vote, and impossible times are struck.
  const w = createWitness()
  w.report('a', 'r1', { order: ['a', 'b', 'c'], times: { a: 60, b: 61, c: 70 } })
  w.report('b', 'r1', { order: ['a', 'b', 'c'], times: { a: 60.1, b: 61, c: 70 } })
  w.report('c', 'r1', { order: ['c', 'a', 'b'], times: { c: 5, a: 60, b: 61 } })
  const res = w.result('r1', ['a', 'b', 'c'], { metres: 3000, top: 70 })
  assert.equal(res.agreed, true)
  assert.deepEqual(res.order, ['a', 'b', 'c'])
})

test('online fixes from the 2026-12-19 audit: new keys, clean builds, 70 players, a sharper referee', () => {
  // A new player gets a key (identity() made none when the file was missing), and keeps it.
  const dir = mkdtempSync(join(tmpdir(), 'nfk-id-'))
  try {
    const file = join(dir, 'mesh-identity.json')
    const me = identity(file)
    assert.match(me.id, /^[0-9a-f]{64}$/)
    assert.equal(identity(file).id, me.id)
  } finally { rmSync(dir, { recursive: true, force: true }) }
  // A build carries only the model's own parts.
  const c = clean({ x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, build: { ...factory[1], junk: 5, other: 9 } }, 1, 1)
  assert.equal(c.build.junk, undefined)
  assert.equal(c.build.vehicle, factory[1].vehicle)
  assert.equal(MAX_PLAYERS, 70)
  let t = 0
  const ref = createReferee({ specOf: () => ({ top: 70, accel: 15 }), now: () => t })
  const run = (id, step, frames, every = 50) => { for (let i = 1; i <= frames; i++) { t += every; const v = ref.observe(id, step(i)); if (v.verdict === 'kick') return i * every / 1000 } return null }
  // Claims a legal 80 m/s and really covers 140 m/s.
  const liar = run('liar', (i) => ({ seq: i, t, x: i * 7, y: 0, z: 0, h: 0, vx: 80, vz: 0 }), 600)
  assert.ok(liar !== null && liar < 15, 'kicked in ' + liar + ' s')
  // The reset key as a teleporter: 5 km every 4 s.
  const hopper = run('hopper', (i) => ({ seq: i, t, x: Math.floor(i / 80) * 5000, y: 0, z: 0, h: 0, vx: 0, vz: 0, recover: i % 80 === 0 }), 2000)
  assert.ok(hopper !== null && hopper < 30, 'kicked in ' + hopper + ' s')
  // One honest tow home a minute is fine.
  assert.equal(run('tow', (i) => ({ seq: i, t, x: i < 400 ? i : 8000 + i, y: 0, z: 0, h: 0, vx: 20, vz: 0, recover: i === 400 }), 800), null)
  // A flood of states a millisecond apart earns nothing: they are not refereed.
  let flood = 0
  for (let i = 1; i <= 500; i++) { t += 1; if (ref.observe('flood', { seq: i, t, x: i * 3, y: 0, z: 0, h: 0, vx: 0, vz: 0 }).ok) flood++ }
  assert.ok(flood <= 25, String(flood))
  // A relay holding packets back, then letting them go: one strike at most, never a kick.
  let sent = 0, honest = true, queue = []
  const base = t
  for (let i = 1; i <= 1200; i++) {
    t += 50
    const u = { seq: i, t: base + i * 50, x: i, y: 0, z: 0, h: 0, vx: 20, vz: 0 }
    if (i > 100 && (i % 100) < 60) { queue.push(u); continue } // held 3 s, then all let go at once, over and over
    for (const q of queue.splice(0).concat(u)) {
      const v = ref.observe('framed', q)
      sent++
      if (v.verdict === 'kick') honest = false
    }
  }
  assert.ok(honest && sent > 1000, 'an honest player behind a bad relay stays')
})

test('mesh: join a random world, play, relay round a blocked route, and kick a cheater', { timeout: 60000 }, async () => {
  // A private DHT swarm in place of the public one.
  const swarm = []
  for (let i = 0; i < 5; i++) {
    const sock = dgram.createSocket('udp4')
    await new Promise((r) => sock.bind(0, '127.0.0.1', r))
    const dht = new DHT({ send: (b, h, p) => sock.send(b, p, h), lan: true, timeout: 500, bootstrap: swarm.length ? [{ host: '127.0.0.1', port: swarm[0].port }] : [] })
    sock.on('message', (b, r) => dht.handle(b, r))
    swarm.push({ sock, dht, port: sock.address().port })
  }
  for (const n of swarm.slice(1)) await n.dht.bootstrap()
  const compat = 'nfk-test:' + randomBytes(4).toString('hex')
  const bootstrap = [{ host: '127.0.0.1', port: swarm[0].port }]
  const ports = {}
  const blocked = (me, other) => (dir, host, port) => !(ports[other] && port === ports[other])
  const opts = (i, extra = {}) => ({ identity: ids[i], compat, bootstrap, lan: true, host: '127.0.0.1', difficulty: D, ...extra })
  const A = await createMesh(opts(0, { relay: true }))
  const B = await createMesh(opts(1, { filter: (...a) => blocked('B', 'C')(...a) }))
  const C = await createMesh(opts(2, { filter: (...a) => blocked('C', 'B')(...a) }))
  let X = null
  ports.A = A.port; ports.B = B.port; ports.C = C.port
  try {
    const made = await A.create()
    await A.announce()
    const b = await B.joinRandom()
    assert.equal(b.world, made.world, 'B finds the only open world')
    assert.ok(A.world.members.has(B.me.id))
    await B.announce()
    const c = await C.joinRandom()
    assert.equal(c.world, made.world)
    assert.ok(C.world.members.has(B.me.id), 'C reaches B although their direct route is blocked')
    assert.ok(C.byPeer.get(B.me.id).path.startsWith('relay:' + A.me.id), 'through A as a relay')
    assert.ok(await until(() => B.world.members.has(C.me.id)), 'B admits C, vouched for by A')
    // States flow, B to C through the relay, which cannot read them.
    const got = []
    C.on('state', (id, u) => id === B.me.id && got.push(u))
    for (let i = 1; i <= 5; i++) { B.send({ seq: i, t: Date.now(), x: i, y: 0, z: 0, h: 0, vx: 20, vz: 0 }); await wait(60) }
    assert.ok(await until(() => got.length >= 3), `C got ${got.length} states from B`)
    // A message bigger than one datagram goes as sealed fragments and arrives whole, directly and relayed.
    const many = Array.from({ length: 20 }, () => createIdentity({ difficulty: D })).map((id, i) => makeRecord(id, { addrs: [`127.0.0.1:${20000 + i}`], compat, seq: 1 }))
    const pexed = (M, from) => Promise.race([new Promise((r) => M.on('pex', (id, n) => id === from && r(n))), wait(3000).then(() => -1)])
    let heard = pexed(B, A.me.id)
    assert.ok(A.to(B.me.id, { k: 'pex', recs: many }))
    assert.equal(await heard, 20, 'direct, 8 fragments')
    heard = pexed(B, C.me.id)
    assert.ok(C.to(B.me.id, { k: 'pex', recs: many.slice(0, 12) }))
    assert.equal(await heard, 0, 'relayed: all arrive (B knows them already, so none is new)')
    // A stranger's half-open handshake does not hold a slot for long.
    const stale = A.link('udp:127.0.0.1:9')
    stale.seen = Date.now() - 10e3
    A.prunePending()
    assert.ok(!A.links.has('udp:127.0.0.1:9'))
    // A cheater joins and teleports: the others kick it.
    X = await createMesh(opts(3))
    const kicked = new Promise((r) => A.on('kicked', (id, flags) => id === X.me.id && r(flags)))
    const x = await X.joinRandom()
    assert.equal(x.world, made.world)
    for (let i = 1; i <= 20; i++) { X.send({ seq: i, t: Date.now(), x: i * 500, y: 0, z: 0, h: 0, vx: 30, vz: 0 }); await wait(40) }
    const flags = await Promise.race([kicked, wait(5000).then(() => null)])
    assert.ok(flags?.includes('teleport'), String(flags))
    assert.ok(!A.world.members.has(X.me.id))
    assert.ok(A.book.isBanned(X.me.id))
    await X.close()
    X = null
  } finally {
    await Promise.all([A.close(), B.close(), C.close(), X?.close()].filter(Boolean))
    for (const n of swarm) { n.dht.destroy(); n.sock.close() }
  }
})

test('bridge: no consent, no network; then two pages see each other\'s cars, cleaned and stamped', { timeout: 60000 }, async () => {
  assert.match(compatOf(new URL('../', import.meta.url)), /^nfk-mesh-1:\d+\.\d+\.\d+:[0-9a-f]{12}$/)
  const b = factory[0]
  assert.ok(specOf(b).top > 60 && specOf({ vehicle: 99 }).top <= specOf(b).top, 'an impossible build is judged as the slowest car')
  assert.deepEqual(specOf(undefined), specOf({ vehicle: 99 }))
  assert.equal(clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: NaN }, 1, 0), null)
  assert.equal(clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, build: { vehicle: 99 } }, 1, 0), null)
  assert.deepEqual(Object.keys(clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, evil: 'x', t: 1e15, seq: 9e9 }, 4, 5)).sort(), ['h', 'seq', 't', 'vx', 'vz', 'x', 'y', 'z'])
  // A car's dance passes; anything malformed in it is dropped.
  const peer = 'ab'.repeat(32)
  const d = clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, emote: 2, invite: peer }, 1, 0)
  assert.equal(d.emote, 2); assert.equal(d.invite, peer)
  const bad = clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, emote: 99, invite: '<script>' }, 1, 0)
  assert.equal(bad.emote, undefined); assert.equal(bad.invite, undefined)
  // Shooting: the opt-in and at most four finite shot angles.
  const f = clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, pvp: true, shots: [0.5, NaN, 1, 2, 3, 4, 5] }, 1, 0)
  assert.equal(f.pvp, true); assert.deepEqual(f.shots, [0.5, 1, 2])
  const g = clean({ x: 1, y: 0, z: 2, h: 0, vx: 0, vz: 0, pvp: 'yes', shots: 'x' }, 1, 0)
  assert.equal(g.pvp, undefined); assert.equal(g.shots, undefined)
  const swarm = dgram.createSocket('udp4')
  await new Promise((r) => swarm.bind(0, '127.0.0.1', r))
  const root = new DHT({ send: (buf, h, p) => swarm.send(buf, p, h), lan: true, timeout: 500 })
  swarm.on('message', (buf, r) => root.handle(buf, r))
  const compat = 'nfk-bridge:' + randomBytes(4).toString('hex')
  const o = (i) => ({ identity: ids[4 + i], compat, bootstrap: [{ host: '127.0.0.1', port: swarm.address().port }], lan: true, host: '127.0.0.1', difficulty: D })
  const inbox = [[], []]
  const pages = [0, 1].map((i) => new MeshPeer((m) => inbox[i].push(m), o(i)))
  try {
    await pages[0].command({ type: 'mesh-join' })
    assert.equal(pages[0].mesh, null, 'nothing starts without consent')
    assert.equal(inbox[0].pop().type, 'mesh-error')
    await pages[0].command({ type: 'mesh-join', consent: true })
    assert.equal(inbox[0].at(-1).created, true)
    await pages[0].mesh.announce()
    await pages[1].command({ type: 'mesh-join', consent: true })
    const worldOf = (i) => inbox[i].find((m) => m.type === 'mesh-world')?.world
    assert.equal(worldOf(1), worldOf(0))
    for (let i = 0; i < 12; i++) {
      pages[1].command({ type: 'mesh-state', u: { x: i, y: 0, z: 0, h: 0, vx: 18, vz: 0, build: b, t: 4e12, evil: true } })
      await wait(60)
    }
    assert.ok(await until(() => inbox[0].filter((m) => m.type === 'mesh-car').length >= 5))
    const car = inbox[0].find((m) => m.type === 'mesh-car')
    assert.equal(car.id, ids[5].id)
    assert.equal(car.u.evil, undefined)
    assert.ok(Math.abs(car.u.t - Date.now()) < 5000, 'the bridge stamps real time, not the page\'s')
    await pages[0].command({ type: 'mesh-status' })
    assert.deepEqual(inbox[0].at(-1).members, [ids[5].id])
  } finally {
    await Promise.all(pages.map((p) => p.stop()))
    root.destroy()
    swarm.close()
  }
})

test('mesh: two players dialling each other at once end with one working session', { timeout: 30000 }, async () => {
  const compat = 'nfk-test:' + randomBytes(4).toString('hex')
  const [p, q] = [createIdentity({ difficulty: D }), createIdentity({ difficulty: D })]
  const opts = (me) => ({ identity: me, compat, bootstrap: [], lan: true, host: '127.0.0.1', difficulty: D })
  const P = await createMesh(opts(p)), Q = await createMesh(opts(q))
  try {
    const [lp, lq] = await Promise.all([P.connect('udp:127.0.0.1:' + Q.port, q.id), Q.connect('udp:127.0.0.1:' + P.port, p.id)])
    assert.ok(lp.session && lq.session)
    assert.notEqual(await P.ping(lp), null, 'P hears Q: the same session on both sides')
    assert.notEqual(await Q.ping(lq), null, 'and Q hears P')
    // A second dial along a path that is already dialling waits for it instead of starting over.
    assert.equal(P.links.size, 1)
  } finally { await P.close(); await Q.close() }
})

test('mesh: a punch dials only the address the introducing member saw, for a player we expect', async () => {
  const compat = 'nfk-test:' + randomBytes(4).toString('hex')
  const me = createIdentity({ difficulty: D }), member = createIdentity({ difficulty: D }), newcomer = createIdentity({ difficulty: D })
  const P = await createMesh({ identity: me, compat, bootstrap: [], lan: true, host: '127.0.0.1', difficulty: D })
  try {
    const dials = []
    P.connect = (path, id) => { dials.push(path); return Promise.resolve(null) }
    P.world = { id: 'a1b2c3d4e5f6a7b8', members: new Set([member.id]), since: Date.now() }
    // The newcomer's own record names a victim's address.
    const rec = makeRecord(newcomer, { addrs: ['127.0.0.1:9', '127.0.0.1:19'], compat, now: Date.now })
    const from = (peer) => ({ peer, path: 'udp:127.0.0.1:40000', waiters: [], pings: new Map() })
    P.handle(from(newcomer.id), { k: 'punch', rec, at: '127.0.0.1:7777' })
    assert.equal(dials.length, 0, 'not from a stranger')
    P.handle(from(member.id), { k: 'punch', rec, at: '127.0.0.1:7777' })
    assert.equal(dials.length, 0, 'not for a player nobody vouched for')
    P.expected.add(newcomer.id)
    P.handle(from(member.id), { k: 'punch', rec })
    assert.equal(dials.length, 0, 'not without the address the member saw')
    P.handle(from(member.id), { k: 'punch', rec, at: '127.0.0.1:7777' })
    assert.deepEqual(dials, ['udp:127.0.0.1:7777'], 'only that address, never the record\'s')
    P.handle(from(member.id), { k: 'punch', rec, at: '127.0.0.1:7777' })
    assert.equal(dials.length, 1, 'and once in a while')
    // An intro is answered only for members.
    const sent = []
    P.message = (l, m) => sent.push(m)
    P.onIntro(from(newcomer.id), member.id)
    P.handle(from(newcomer.id), { k: 'intro', to: member.id })
    assert.equal(sent.length, 0)
  } finally { await P.close() }
})
