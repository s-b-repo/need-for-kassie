import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord, checkRecord } from '../net/records.mjs'
import {
  DEFAULT_I2P_PORT,
  MAX_DISCOVERY_BYTES,
  isLoopbackHost,
  cleanI2pPort,
  parseSamLine,
  formatSamCommand,
  samHello,
  samSessionCreate,
  samNamingLookup,
  samDatagramSend,
  samDatagramParse,
  createI2pDiscovery,
} from '../net/i2p.mjs'
import { memoryStorage } from '../public/accounts.js'
import {
  GUILD_KEY,
  RANKS,
  GUILD_COLOURS,
  MAX_GUILD_EVENT_BYTES,
  createGuild,
} from '../public/guild.js'
import {
  MODERATION_KEY,
  MAX_MOD_LIST,
  MAX_REPORTS,
  cleanPeerId,
  createModeration,
} from '../public/moderation.js'

const COMPAT = 'nfk1:testmap:build1'
const FAKE_DEST = 'AAAA' + 'B'.repeat(48) + '=='

class FakeSamSocket extends EventEmitter {
  constructor({ replyHello = true, replySession = true, autoConnect = true, errorOnConnect = false } = {}) {
    super()
    this.sent = []
    this.destroyed = false
    this.connecting = true
    this.replyHello = replyHello
    this.replySession = replySession
    this.errorOnConnect = errorOnConnect
    queueMicrotask(() => {
      if (this.destroyed) return
      if (this.errorOnConnect) {
        this.emit('error', Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' }))
        return
      }
      if (autoConnect) {
        this.connecting = false
        this.emit('connect')
      }
    })
  }
  write(chunk) {
    const str = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    this.sent.push(str)
    if (this.replyHello && str.startsWith('HELLO VERSION')) {
      queueMicrotask(() => this.emit('data', Buffer.from('HELLO REPLY RESULT=OK VERSION=3.3\n', 'utf8')))
    } else if (this.replySession && str.startsWith('SESSION CREATE')) {
      queueMicrotask(() => this.emit('data', Buffer.from(`SESSION STATUS RESULT=OK DESTINATION=${FAKE_DEST}\n`, 'utf8')))
    }
  }
  pushRaw(data) {
    this.emit('data', Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8'))
  }
  destroy() {
    this.destroyed = true
    this.emit('close')
  }
}

// ---------- net/i2p.mjs ----------

test('i2p: port validation and defaults', () => {
  assert.equal(DEFAULT_I2P_PORT, 7656)
  assert.equal(cleanI2pPort(null), null)
  assert.equal(cleanI2pPort(undefined), null)
  assert.equal(cleanI2pPort(0), null)
  assert.equal(cleanI2pPort('0'), null)
  assert.equal(cleanI2pPort(''), null)
  assert.equal(cleanI2pPort(false), null)
  assert.equal(cleanI2pPort(1023), null)
  assert.equal(cleanI2pPort(80), null)
  assert.equal(cleanI2pPort(65536), null)
  assert.equal(cleanI2pPort(7656.5), null)
  assert.equal(cleanI2pPort(-7656), null)
  assert.equal(cleanI2pPort('7656abc'), null)
  assert.equal(cleanI2pPort(NaN), null)
  assert.equal(cleanI2pPort(1024), 1024)
  assert.equal(cleanI2pPort(7656), 7656)
  assert.equal(cleanI2pPort('7656'), 7656)
  assert.equal(cleanI2pPort(65535), 65535)
})

test('i2p: loopback-only enforcement', () => {
  assert.equal(isLoopbackHost('127.0.0.1'), true)
  assert.equal(isLoopbackHost('::1'), true)
  for (const bad of ['0.0.0.0', '192.168.1.1', '10.0.0.5', '127.0.0.2', 'localhost', 'example.com', '::ffff:127.0.0.1', '', null]) {
    assert.equal(isLoopbackHost(bad), false, `expected ${String(bad)} rejected`)
    assert.throws(() => createI2pDiscovery({ host: bad, port: 7656 }), RangeError)
  }
})

test('i2p: SAM line parsing, formatting, and CRLF/NUL injection rejection', () => {
  assert.equal(samHello(), 'HELLO VERSION MIN=3.0 MAX=3.3\n')
  assert.equal(samNamingLookup('ME'), 'NAMING LOOKUP NAME=ME\n')
  assert.match(samSessionCreate({ id: 'nfk-test', destination: 'TRANSIENT', host: '127.0.0.1', port: 7655 }), /^SESSION CREATE STYLE=DATAGRAM /)

  assert.throws(() => formatSamCommand('HELLO\r\nVERSION', {}), TypeError)
  assert.throws(() => formatSamCommand('HELLO VERSION', { MIN: '3.0\r\nSESSION CREATE' }), TypeError)
  assert.throws(() => formatSamCommand('HELLO VERSION', { MIN: '3.0\n' }), TypeError)
  assert.throws(() => formatSamCommand('HELLO VERSION', { MIN: '3.0\0' }), TypeError)
  assert.throws(() => formatSamCommand('HELLO VERSION', { 'MIN\nBAD': '3.0' }), TypeError)
  assert.throws(() => formatSamCommand('HELLO VERSION', JSON.parse('{"__proto__":"x"}')), TypeError)
  assert.throws(() => samSessionCreate({ style: 'STREAM', id: 'nfk-test' }), TypeError)
  assert.throws(() => samSessionCreate({ id: 'bad id\n', style: 'DATAGRAM' }), TypeError)
  assert.throws(() => samNamingLookup('foo.i2p\r\nPING'), TypeError)

  const parsed = parseSamLine('HELLO REPLY RESULT=OK VERSION="3.3" MESSAGE="ok \\"ready\\""\n')
  assert.equal(parsed.verb, 'HELLO REPLY')
  assert.equal(parsed.params.RESULT, 'OK')
  assert.equal(parsed.params.VERSION, '3.3')
  assert.equal(parsed.params.MESSAGE, 'ok "ready"')
  assert.equal(Object.getPrototypeOf(parsed.params), null)

  assert.equal(parseSamLine('HELLO REPLY RESULT=OK\r\nINJECT=1'), null)
  assert.equal(parseSamLine('HELLO REPLY RESULT=OK\0'), null)
  assert.equal(parseSamLine('HELLO REPLY RESULT="unterminated'), null)
})

test('i2p: off mode opens zero sockets and unreachable SAM degrades gracefully', async () => {
  let connectCalls = 0
  const off = createI2pDiscovery({
    port: null,
    connectFn: () => {
      connectCalls++
      return new FakeSamSocket()
    },
  })
  assert.equal(off.stats().status, 'off')
  const rOff = await off.start()
  assert.deepEqual(rOff, { ok: false, status: 'off' })
  assert.equal(connectCalls, 0)
  assert.deepEqual(off.discover(), [])
  off.stop()

  const bad = createI2pDiscovery({
    port: 7656,
    timeoutMs: 120,
    connectFn: () => new FakeSamSocket({ errorOnConnect: true }),
  })
  const rBad = await bad.start()
  assert.deepEqual(rBad, { ok: false, status: 'unreachable' })
  assert.equal(bad.stats().status, 'unreachable')
  assert.equal(bad.stats().host, '127.0.0.1')
  assert.equal(bad.stats().port, 7656)
  bad.stop()
})

test('i2p: discovery-only guard rejects gameplay packets, private IPs, stale/oversized records, and parses verified records', async () => {
  const me = createIdentity({ difficulty: 8 })
  const peer = createIdentity({ difficulty: 8 })
  const nowMs = Date.now()
  const validRec = makeRecord(me, { addrs: ['203.0.113.7:41000'], compat: COMPAT, players: 2, now: () => nowMs })
  // Use public IPv4 (203.0.113.7 is TEST-NET-3 reserved in addr.mjs!)
  const pubRec = makeRecord(me, { addrs: ['198.51.100.7:41000'], compat: COMPAT, players: 2, now: () => nowMs })
  const realPub = makeRecord(me, { addrs: ['45.33.32.156:41000'], compat: COMPAT, players: 2, now: () => nowMs })
  const peerPub = makeRecord(peer, { addrs: ['93.184.216.34:41001'], compat: COMPAT, players: 5, now: () => nowMs })
  const privRec = makeRecord(peer, { addrs: ['192.168.1.25:41001'], compat: COMPAT, now: () => nowMs })
  const staleRec = makeRecord(peer, { addrs: ['93.184.216.34:41001'], compat: COMPAT, ttl: 60, now: () => nowMs - 120_000 })

  // Verify net/addr.mjs treats TEST-NET as reserved and 45.33.32.156 as public.
  assert.equal(checkRecord(validRec, { compat: COMPAT, difficulty: 8 }), null)
  assert.equal(checkRecord(pubRec, { compat: COMPAT, difficulty: 8 }), null)
  assert.ok(checkRecord(realPub, { compat: COMPAT, difficulty: 8 }))

  let socket = null
  const disc = createI2pDiscovery({
    port: 7656,
    compat: COMPAT,
    destination: FAKE_DEST,
    difficulty: 8,
    connectFn: () => (socket = new FakeSamSocket()),
  })

  const started = await disc.start()
  assert.equal(started.ok, true)
  assert.equal(disc.stats().status, 'ready')

  // Reject gameplay payloads even when valid JSON.
  for (const bad of [
    { type: 'mesh-car', x: 1, z: 2 },
    { car: { x: 10, y: 0, z: 20 } },
    { pos: [1, 2, 3] },
    { event: 'guild-rally', text: 'go' },
    { chat: 'hello world' },
    { ...realPub, car: 1 },
    { r: { ...realPub.r, chat: 'sneaky' }, s: realPub.s },
    privRec,
    staleRec,
    { id: me.id, pk: me.id, addrs: ['45.33.32.156:41000'], ts: nowMs, sig: 'A'.repeat(88), pow: me.pow.toString('hex') },
    { r: realPub.r, s: 'X'.repeat(88) }, // tampered signature
  ]) {
    const res = disc.publishRecord(bad)
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify(bad).slice(0, 60)}`)
  }
  assert.equal(disc.stats().published, 0)
  assert.ok(disc.stats().rejected >= 10)

  // Publish valid signed discovery record.
  const sentRes = disc.publishRecord(realPub)
  assert.equal(sentRes.ok, true)
  assert.ok(sentRes.bytes <= MAX_DISCOVERY_BYTES)
  assert.equal(disc.stats().published, 1)

  // Verify incoming DATAGRAM RECEIVED frames over fake SAM socket (including split chunk + spoofed gameplay frame).
  const goodFrame = samDatagramSend(FAKE_DEST, peerPub, { compat: COMPAT, difficulty: 8 })
  const goodBody = goodFrame.slice(goodFrame.indexOf('\n') + 1)
  const goodHeader = `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(goodBody, 'utf8')}\n`
  socket.pushRaw(goodHeader.slice(0, 15))
  socket.pushRaw(goodHeader.slice(15) + goodBody.slice(0, 25))
  socket.pushRaw(goodBody.slice(25))

  // Inject gameplay JSON frame + private IP frame + tampered frame.
  const evilBody = JSON.stringify({ type: 'mesh-car', x: 5, z: 6 })
  socket.pushRaw(`DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(evilBody, 'utf8')}\n${evilBody}`)
  const privBody = JSON.stringify(privRec)
  socket.pushRaw(`DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(privBody, 'utf8')}\n${privBody}`)
  // Duplicate peerPub should not double-count discovered.
  socket.pushRaw(goodHeader + goodBody)

  const found = disc.discover()
  assert.equal(found.length, 1)
  assert.equal(found[0].id, peer.id)
  assert.deepEqual(found[0].addrs, ['93.184.216.34:41001'])
  assert.equal(disc.stats().discovered, 1)
  assert.ok(disc.stats().rejected >= 12)

  // Flat record format accepted ONLY with explicit verifyRecord callback and without gameplay keys.
  const flatRec = { id: peer.id, pk: peer.id, addrs: ['93.184.216.34:41002'], ts: nowMs, sig: 'S'.repeat(88), pow: peer.pow.toString('hex') }
  const flatFrame = samDatagramSend(FAKE_DEST, flatRec, { verifyRecord: () => true })
  const flatParsed = samDatagramParse(
    `DATAGRAM RECEIVED DESTINATION=${FAKE_DEST} SIZE=${Buffer.byteLength(flatFrame.slice(flatFrame.indexOf('\n') + 1), 'utf8')}`,
    flatFrame.slice(flatFrame.indexOf('\n') + 1),
    { verifyRecord: () => true },
  )
  assert.equal(flatParsed.record.id, peer.id)
  assert.throws(() => samDatagramSend(FAKE_DEST, { ...flatRec, pos: [1, 2] }, { verifyRecord: () => true }), TypeError)

  disc.stop()
  assert.equal(disc.stats().status, 'off')
  assert.equal(socket.destroyed, true)
})

// ---------- public/guild.js ----------

test('guild: create, join, leave, rename, and persistence', () => {
  const store = memoryStorage()
  let t = 1_700_000_000_000
  const guild = createGuild(store, { now: () => t, memberId: 'boss-1', memberName: 'Kassie' })

  assert.equal(RANKS.length, 4)
  assert.equal(GUILD_COLOURS.length, 8)
  assert.equal(guild.snapshot(), null)

  assert.equal(guild.create({ name: 'ab', tag: 'KS' }).ok, false)
  assert.equal(guild.create({ name: 'Apex', tag: 'k$' }).ok, false)

  const created = guild.create({
    name: '  Kassie\x07 <b>Runners</b> ',
    tag: 'kss1',
    motto: 'Drive clean\n<script>x</script>',
    colour: GUILD_COLOURS[2],
    founderId: 'boss-1',
    founderName: 'Kassie',
  })
  assert.equal(created.ok, true)
  assert.equal(created.guild.tag, 'KSS1')
  assert.equal(created.guild.colour, GUILD_COLOURS[2])
  assert.ok(!created.guild.name.includes('<'))
  assert.ok(!created.guild.name.includes('\x07'))
  assert.ok(!created.guild.motto.includes('<script>'))
  assert.ok(store.getItem(GUILD_KEY))

  // Reload persistence check.
  const reloaded = createGuild(store, { now: () => t })
  assert.equal(reloaded.snapshot().tag, 'KSS1')
  assert.equal(reloaded.snapshot().members['boss-1'].rank, 'boss')

  // Rename works for boss.
  assert.equal(reloaded.rename({ name: 'Night Apex', tag: 'NAPX', colour: GUILD_COLOURS[4] }).ok, true)
  assert.equal(reloaded.snapshot().name, 'Night Apex')
  assert.equal(reloaded.snapshot().tag, 'NAPX')

  // Leave clears state & storage.
  assert.equal(reloaded.leave().ok, true)
  assert.equal(reloaded.snapshot(), null)
  assert.equal(store.getItem(GUILD_KEY), null)

  // Join starts as runner (no self-promotion to boss).
  const joined = reloaded.join({ guildId: 'g-abc1', name: 'Harbour Crew', tag: 'HC', memberId: 'mem-1', memberName: 'Lerato', rank: 'boss' })
  assert.equal(joined.ok, true)
  assert.equal(joined.guild.members['mem-1'].rank, 'runner')
  assert.equal(reloaded.rename({ name: 'Hijack' }).ok, false)
})

test('guild: invite, rank hierarchy, cannot kick/demote boss, bank & goals', () => {
  const store = memoryStorage()
  let t = 1_700_000_000_000
  const g = createGuild(store, { now: () => t })
  g.create({ name: 'Durban Drift', tag: 'DRB', founderId: 'boss-1', founderName: 'Boss' })

  assert.equal(g.acceptInvite('run-1', 'Uninvited').ok, false)
  assert.equal(g.invite('run-1', 'Runner One').ok, true)
  assert.equal(g.invite('enf-1', 'Enforcer One').ok, true)
  assert.equal(g.invite('und-1', 'Underboss One').ok, true)
  assert.equal(g.acceptInvite('run-1').ok, true)
  assert.equal(g.acceptInvite('enf-1').ok, true)
  assert.equal(g.acceptInvite('und-1').ok, true)

  // Boss promotes enf-1 -> enforcer, und-1 -> enforcer -> underboss.
  assert.equal(g.promote('enf-1', 'boss-1').member.rank, 'enforcer')
  assert.equal(g.promote('und-1', 'boss-1').member.rank, 'enforcer')
  assert.equal(g.promote('und-1', 'boss-1').member.rank, 'underboss')
  // Cannot promote underboss to boss.
  assert.equal(g.promote('und-1', 'boss-1').ok, false)
  // Enforcer cannot kick underboss or boss, cannot promote runner to enforcer.
  assert.equal(g.kick('und-1', 'enf-1').ok, false)
  assert.equal(g.kick('boss-1', 'enf-1').ok, false)
  assert.equal(g.promote('run-1', 'enf-1').ok, false)
  // Underboss can promote runner to enforcer, rename, withdraw; cannot kick/demote boss.
  assert.equal(g.promote('run-1', 'und-1').ok, true)
  assert.equal(g.demote('run-1', 'und-1').ok, true)
  assert.equal(g.demote('boss-1', 'und-1').ok, false)
  assert.equal(g.kick('boss-1', 'und-1').ok, false)
  assert.equal(g.rename({ motto: 'Stay sharp' }, 'und-1').ok, true)
  // Runner cannot invite, rename, or withdraw.
  assert.equal(g.invite('run-2', 'Two', 'run-1').ok, false)
  assert.equal(g.rename({ motto: 'No' }, 'run-1').ok, false)
  // Enforcer can kick runner.
  assert.equal(g.kick('run-1', 'enf-1').ok, true)

  // Bank deposit/withdraw caps and permissions.
  assert.equal(g.deposit(-50).ok, false)
  assert.equal(g.deposit(1.5).ok, false)
  assert.equal(g.deposit(50_000).bank, 50_000)
  assert.equal(g.withdraw(10_000, 'enf-1').ok, false)
  assert.equal(g.withdraw(60_000, 'und-1').ok, false)
  assert.equal(g.withdraw(20_000, 'und-1').bank, 30_000)

  // Goals progress & completion bonus.
  assert.equal(g.goals.length, 4)
  const r1 = g.progressGoal('dossiers', 5)
  assert.equal(r1.ok, true)
  assert.equal(r1.completedNow, false)
  const r2 = g.progressGoal('dossiers', 10)
  assert.equal(r2.completedNow, true)
  assert.equal(r2.goal.progress, r2.goal.target)
  assert.equal(r2.goal.done, true)
  assert.equal(g.snapshot().bank, 30_000 + r2.goal.bonus)
  // Completing again does not double-award bonus.
  const r3 = g.progressGoal('dossiers', 1)
  assert.equal(r3.completedNow, false)
  assert.equal(g.snapshot().bank, 30_000 + r2.goal.bonus)
})

test('guild: compact events, spoof rejection, prototype pollution & corrupt save recovery', () => {
  const store = memoryStorage()
  let t = 1_700_000_000_000
  const g = createGuild(store, { now: () => t })
  g.create({ name: 'Port Crew', tag: 'PRT', founderId: 'boss-1', founderName: 'Boss' })
  g.invite('mem-2', 'Two')
  g.acceptInvite('mem-2')

  const rallyEv = g.rally('Docks\x00 <b>Meet</b>', 123.45, -456.78)
  assert.equal(rallyEv.type, 'guild-rally')
  assert.ok(!rallyEv.name.includes('<'))
  assert.ok(Buffer.byteLength(JSON.stringify(rallyEv), 'utf8') <= MAX_GUILD_EVENT_BYTES)

  const callEv = g.callout('Watch the harbour <img src=x>')
  assert.equal(callEv.type, 'guild-callout')
  assert.ok(!callEv.text.includes('<img'))
  assert.ok(Buffer.byteLength(JSON.stringify(callEv), 'utf8') <= MAX_GUILD_EVENT_BYTES)

  const syncEv = g.syncEvent()
  assert.equal(syncEv.type, 'guild-sync')
  assert.ok(Buffer.byteLength(JSON.stringify(syncEv), 'utf8') <= MAX_GUILD_EVENT_BYTES)

  // Reject non-member, spoofed sender, wrong guild, oversized, stale, forbidden sync by runner, proto key.
  assert.equal(g.applyEvent({ ...rallyEv, by: 'stranger-1' }, 'stranger-1').ok, false)
  assert.equal(g.applyEvent({ ...rallyEv, by: 'boss-1' }, 'mem-2').ok, false)
  assert.equal(g.applyEvent({ ...rallyEv, guildId: 'g-other', by: 'mem-2' }, 'mem-2').ok, false)
  assert.equal(g.applyEvent({ ...callEv, by: 'mem-2', text: 'x'.repeat(600) }, 'mem-2').ok, false)
  assert.equal(g.applyEvent({ ...callEv, by: 'mem-2', at: t - 20 * 60_000 }, 'mem-2').ok, false)
  assert.equal(g.applyEvent({ ...syncEv, by: 'mem-2', name: 'Stolen' }, 'mem-2').ok, false)
  assert.equal(g.applyEvent(JSON.parse(`{"type":"guild-callout","guildId":"${g.snapshot().id}","by":"mem-2","text":"hi","at":${t},"__proto__":{"polluted":true}}`), 'mem-2').ok, false)

  // Valid member rally applies cleanly.
  assert.equal(g.applyEvent({ type: 'guild-rally', guildId: g.snapshot().id, name: 'Pier 4', x: 50, z: 80, by: 'mem-2', at: t }, 'mem-2').ok, true)
  assert.equal(g.snapshot().lastRally.name, 'Pier 4')
  assert.equal(g.snapshot().lastRally.by, 'mem-2')

  // Corrupt / poisoned save recovers to null safely.
  store.setItem(GUILD_KEY, '{not json')
  assert.equal(createGuild(store).snapshot(), null)
  store.setItem(GUILD_KEY, '{"v":1,"__proto__":{"pwn":1},"guild":{}}')
  assert.equal(createGuild(store).snapshot(), null)
  assert.equal(({}).pwn, undefined)
})

// ---------- public/moderation.js ----------

test('moderation: mute, hide, block, unmute, unhide, unblock and allow* checks', () => {
  const store = memoryStorage()
  let t = 1_700_000_000_000
  const mod = createModeration(store, { now: () => t })

  assert.equal(cleanPeerId('abc'), 'abc')
  assert.equal(cleanPeerId('a'.repeat(64)), 'a'.repeat(64))
  assert.equal(cleanPeerId('__proto__'), null)
  assert.equal(cleanPeerId('constructor'), null)
  assert.equal(cleanPeerId('prototype'), null)
  assert.equal(cleanPeerId('bad id!'), null)
  assert.equal(cleanPeerId('x'), null)

  // Fail closed for invalid peer IDs.
  assert.equal(mod.allowCar('__proto__'), false)
  assert.equal(mod.allowMessage('bad peer'), false)
  assert.equal(mod.allowInvite(''), false)

  assert.equal(mod.allowCar('peer-1'), true)
  assert.equal(mod.allowMessage('peer-1'), true)
  assert.equal(mod.allowInvite('peer-1'), true)

  assert.equal(mod.mute('peer-1', 'spam <script>').ok, true)
  assert.equal(mod.allowMessage('peer-1'), false)
  assert.equal(mod.allowCar('peer-1'), true)
  assert.equal(mod.allowInvite('peer-1'), true)
  assert.ok(!mod.list().muted[0].reason.includes('<script>'))

  assert.equal(mod.hide('peer-2', 'ramming').ok, true)
  assert.equal(mod.allowCar('peer-2'), false)
  assert.equal(mod.allowMessage('peer-2'), true)
  assert.equal(mod.allowInvite('peer-2'), true)

  assert.equal(mod.block('peer-3', 'harassment').ok, true)
  assert.equal(mod.allowCar('peer-3'), false)
  assert.equal(mod.allowMessage('peer-3'), false)
  assert.equal(mod.allowInvite('peer-3'), false)

  // Persists across reload.
  const reloaded = createModeration(store, { now: () => t })
  assert.equal(reloaded.allowMessage('peer-1'), false)
  assert.equal(reloaded.allowCar('peer-2'), false)
  assert.equal(reloaded.allowInvite('peer-3'), false)

  assert.equal(reloaded.unmute('peer-1').ok, true)
  assert.equal(reloaded.unhide('peer-2').ok, true)
  assert.equal(reloaded.unblock('peer-3').ok, true)
  assert.equal(reloaded.allowMessage('peer-1'), true)
  assert.equal(reloaded.allowCar('peer-2'), true)
  assert.equal(reloaded.allowCar('peer-3'), true)
  assert.equal(reloaded.allowInvite('peer-3'), true)
})

test('moderation: reports rate limit, note cap, export, list caps, prototype pollution & corrupt saves', () => {
  const store = memoryStorage()
  let t = 1_700_000_000_000
  const mod = createModeration(store, { now: () => t, reportCooldownMs: 30_000 })

  const r1 = mod.report('peer-9', 'griefing', 'A'.repeat(200) + '<script>')
  assert.equal(r1.ok, true)
  assert.ok(r1.report.note.length <= 160)
  assert.equal(r1.report.localOnly, true)

  // Rate limited within 30 s.
  t += 5_000
  const r2 = mod.report('peer-9', 'spam', 'again')
  assert.equal(r2.ok, false)
  assert.equal(r2.error, 'rate-limited')

  // Allowed after cooldown.
  t += 30_000
  assert.equal(mod.report('peer-9', 'spam', 'second').ok, true)

  const exported = JSON.parse(mod.exportReports())
  assert.equal(exported.scope, 'local-only')
  assert.equal(exported.count, 2)
  assert.equal(exported.reports.length, 2)

  // List caps enforced (200 muted/hidden/blocked, 100 reports).
  for (let i = 0; i < MAX_MOD_LIST + 25; i++) {
    mod.mute(`m-peer-${i}`)
    mod.hide(`h-peer-${i}`)
    mod.block(`b-peer-${i}`)
  }
  for (let i = 0; i < MAX_REPORTS + 20; i++) {
    mod.report(`rep-peer-${i}`, 'spam', 'note')
  }
  const snapshot = mod.list()
  assert.equal(snapshot.muted.length, MAX_MOD_LIST)
  assert.equal(snapshot.hidden.length, MAX_MOD_LIST)
  assert.equal(snapshot.blocked.length, MAX_MOD_LIST)
  assert.equal(snapshot.reports.length, MAX_REPORTS)

  // Reset clears everything cleanly.
  assert.equal(mod.reset().ok, true)
  assert.deepEqual(mod.list(), { muted: [], hidden: [], blocked: [], reports: [] })
  assert.equal(store.getItem(MODERATION_KEY), null)

  // Corrupt / poisoned save recovers safely.
  store.setItem(MODERATION_KEY, 'broken-json{')
  assert.deepEqual(createModeration(store).list(), { muted: [], hidden: [], blocked: [], reports: [] })
  store.setItem(MODERATION_KEY, '{"v":1,"__proto__":{"polluted":true},"muted":[{"peerId":"peer-1"}],"hidden":[],"blocked":[],"reports":[]}')
  assert.deepEqual(createModeration(store).list(), { muted: [], hidden: [], blocked: [], reports: [] })
  assert.equal(({}).polluted, undefined)
})
