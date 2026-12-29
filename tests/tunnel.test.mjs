import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createIdentity } from '../net/identity.mjs'
import { hello, welcome, finish, confirm } from '../net/session.mjs'
import {
  TRYCLOUDFLARE_RE,
  isValidTunnelUrl,
  toWssUrl,
  findCloudflared,
  createTunnelHost,
  createTunnelClient,
} from '../net/tunnel.mjs'

const D = 8

class FakeCloudflaredProc extends EventEmitter {
  constructor({ emitUrl = 'https://jozi-drift-test99.trycloudflare.com', ignoreSigterm = false, exitEarly = false, delayMs = 5 } = {}) {
    super()
    this.stdout = new PassThrough()
    this.stderr = new PassThrough()
    this.signals = []
    this.killed = false
    this.ignoreSigterm = ignoreSigterm
    if (exitEarly) {
      setTimeout(() => {
        if (!this.killed) this.emit('exit', 1, null)
      }, delayMs).unref?.()
    } else if (emitUrl) {
      setTimeout(() => {
        if (this.killed) return
        this.stderr.write('2026-12-29T01:00:00Z INF Requesting new quick Tunnel on trycloudflare.com...\n')
        this.stderr.write(`2026-12-29T01:00:01Z INF +--------------------------------------------------------------------------------------------+\n`)
        this.stderr.write(`2026-12-29T01:00:01Z INF |  ${emitUrl}  |\n`)
        this.stderr.write(`2026-12-29T01:00:01Z INF +--------------------------------------------------------------------------------------------+\n`)
      }, delayMs).unref?.()
    }
  }
  kill(sig = 'SIGTERM') {
    this.signals.push(sig)
    if (sig === 'SIGTERM' && this.ignoreSigterm) return true
    if (!this.killed) {
      this.killed = true
      queueMicrotask(() => {
        this.emit('exit', 0, sig)
        this.emit('close', 0, sig)
      })
    }
    return true
  }
}

const waitUntil = async (cond, ms = 2000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (cond()) return true
    await new Promise((r) => setTimeout(r, 15))
  }
  return false
}

test('tunnel: isValidTunnelUrl and toWssUrl allow valid *.trycloudflare.com and reject SSRF/HTTP/XSS', () => {
  assert.equal(TRYCLOUDFLARE_RE.test('https://jozi-drift-01.trycloudflare.com'), true)
  assert.equal(isValidTunnelUrl('https://jozi-drift-01.trycloudflare.com'), true)
  assert.equal(isValidTunnelUrl('https://UPPER-CASE-99.trycloudflare.com'), true)
  assert.equal(toWssUrl('https://UPPER-CASE-99.trycloudflare.com'), 'wss://upper-case-99.trycloudflare.com/nfk-p2p')
  assert.equal(
    toWssUrl('https://jozi-drift-01.trycloudflare.com', { token: 'abcdef0123456789abcdef01' }),
    'wss://jozi-drift-01.trycloudflare.com/nfk-p2p?t=abcdef0123456789abcdef01',
  )

  // Local 127.0.0.1 URLs MUST be rejected by default, accepted ONLY with allowLocalUrl: true.
  assert.equal(isValidTunnelUrl('http://127.0.0.1:45123'), false)
  assert.equal(isValidTunnelUrl('ws://127.0.0.1:45123'), false)
  assert.equal(isValidTunnelUrl('http://127.0.0.1:45123', { allowLocalUrl: true }), true)
  assert.equal(isValidTunnelUrl('ws://127.0.0.1:45123', { allowLocalUrl: true }), true)
  assert.equal(toWssUrl('http://127.0.0.1:45123', { allowLocalUrl: true }), 'ws://127.0.0.1:45123/nfk-p2p')
  assert.equal(isValidTunnelUrl('http://127.0.0.2:45123', { allowLocalUrl: true }), false)
  assert.equal(isValidTunnelUrl('http://169.254.169.254:80', { allowLocalUrl: true }), false)

  // Reject HTTP, non-trycloudflare hosts, subdomains, credentials, ports, paths, queries, XSS.
  for (const bad of [
    '',
    null,
    'http://jozi-drift-01.trycloudflare.com',
    'wss://jozi-drift-01.trycloudflare.com',
    'https://trycloudflare.com',
    'https://a.b.trycloudflare.com',
    'https://jozi-drift-01.trycloudflare.com.evil.com',
    'https://user:pass@jozi-drift-01.trycloudflare.com',
    'https://jozi-drift-01.trycloudflare.com:8443',
    'https://jozi-drift-01.trycloudflare.com/evil',
    'https://jozi-drift-01.trycloudflare.com?a=1',
    'https://jozi-drift-01.trycloudflare.com#frag',
    'https://169.254.169.254',
    'https://localhost',
    'javascript:alert(1)',
    'https://<script>.trycloudflare.com',
    'https://jozi-drift-01.trycloudflare.com\r\nX-Inject: 1',
  ]) {
    assert.equal(isValidTunnelUrl(bad), false, `expected rejected: ${String(bad)}`)
    assert.throws(() => toWssUrl(bad), TypeError)
  }

  // Client refuses non-trycloudflare URL in production mode and invalid tokens.
  assert.throws(() => createTunnelClient({ url: 'http://127.0.0.1:45123', token: 'a'.repeat(24) }), TypeError)
  assert.throws(() => createTunnelClient({ url: 'https://evil.example', token: 'a'.repeat(24) }), TypeError)
  assert.throws(() => createTunnelClient({ url: 'https://jozi-drift-01.trycloudflare.com', token: 'short' }), TypeError)
  assert.throws(() => createTunnelClient({ url: 'https://jozi-drift-01.trycloudflare.com', token: '<script>' }), TypeError)
})

test('tunnel: findCloudflared discovery order and missing cloudflared graceful fallback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'nfk-cf-'))
  try {
    // Missing everywhere -> returns null and host.start() returns missing-cloudflared without throwing!
    assert.equal(findCloudflared({ cwd: dir, env: { PATH: '' } }), null)
    const host = createTunnelHost({ cwd: dir, env: { PATH: '' } })
    const res = await host.start()
    assert.equal(res.ok, false)
    assert.equal(res.reason, 'missing-cloudflared')
    assert.ok(typeof res.hint === 'string' && res.hint.length > 0)
    assert.equal(host.status, 'unavailable')
    assert.equal(host.running, false)
    await host.stop()

    // Explicit binary via NFK_CLOUDFLARED / opts.bin detected cleanly.
    const fakeBin = join(dir, 'cloudflared')
    writeFileSync(fakeBin, '#!/bin/sh\nexit 0\n')
    chmodSync(fakeBin, 0o755)
    assert.equal(findCloudflared({ bin: fakeBin, cwd: dir, env: { PATH: '' } }), fakeBin)
    assert.equal(findCloudflared({ cwd: dir, env: { PATH: '', NFK_CLOUDFLARED: fakeBin } }), fakeBin)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tunnel: mock cloudflared host <-> client bidirectional encrypted Mesh session, bad-token 4403, oversized/rate-limit, and clean SIGTERM->SIGKILL teardown', async () => {
  const idHost = createIdentity({ difficulty: D })
  const idClient = createIdentity({ difficulty: D })
  let fakeProc = null
  let spawnCall = null
  let clock = 1_000_000

  const hostFrames = []
  const closedPeers = []
  const host = createTunnelHost({
    peerId: idHost.id,
    maxPeers: 2,
    maxFrameBytes: 1600,
    ratePerSec: 10,
    burst: 6,
    killGraceMs: 40,
    now: () => clock,
    onFrame: (buf, connId) => hostFrames.push({ buf: Buffer.from(buf), connId }),
    onPeerClose: (connId) => closedPeers.push(connId),
    spawnImpl: (bin, args, opts) => {
      spawnCall = { bin, args, opts }
      fakeProc = new FakeCloudflaredProc({
        emitUrl: 'https://kassie-failover-42.trycloudflare.com',
        ignoreSigterm: true, // test SIGTERM -> SIGKILL escalation!
      })
      return fakeProc
    },
  })

  const started = await host.start()
  try {
    assert.equal(started.ok, true)
    assert.equal(host.running, true)
    assert.equal(host.status, 'ready')
    assert.equal(host.url, 'https://kassie-failover-42.trycloudflare.com')
    assert.equal(host.wssUrl, 'wss://kassie-failover-42.trycloudflare.com/nfk-p2p')
    assert.match(host.token, /^[0-9a-f]{24}$/)
    assert.equal(host.peerId, idHost.id)
    assert.deepEqual(spawnCall.args, ['tunnel', '--no-autoupdate', '--url', host.localUrl])

    // 1. Invalid capability token is rejected with WS close code 4403 and zero frames delivered!
    let badCode = null
    const badClient = createTunnelClient({
      url: host.localUrl,
      token: 'f'.repeat(24),
      allowLocalUrl: true,
      onClose: (code) => { badCode = code },
    })
    await badClient.open()
    assert.equal(await waitUntil(() => badCode === 4403), true, `expected 4403 close, got ${badCode}`)
    assert.equal(host.peers().length, 0)

    // 2. Authentic client connects and completes a full hybrid post-quantum Mesh session.mjs handshake + DATA exchange!
    const clientFrames = []
    const client = createTunnelClient({
      url: host.localUrl,
      token: host.token,
      maxFrameBytes: 1600,
      allowLocalUrl: true,
      onFrame: (buf) => clientFrames.push(Buffer.from(buf)),
    })
    const openRes = await client.open()
    assert.equal(openRes.ok, true)
    assert.equal(client.connected, true)
    assert.equal(await waitUntil(() => host.peers().length === 1), true)

    // Mesh session handshake over the tunnel (HELLO -> WELCOME -> CONFIRM -> sealed DATA both ways).
    const h = hello(idClient)
    assert.equal(client.send(h.packet), true)
    assert.equal(await waitUntil(() => hostFrames.length === 1), true)
    const connId = hostFrames[0].connId
    const w = welcome(idHost, hostFrames[0].buf, { difficulty: D })
    assert.ok(w, 'host validates Mesh HELLO over tunnel')
    assert.equal(host.send(connId, w.packet), true)

    assert.equal(await waitUntil(() => clientFrames.length === 1), true)
    const f = finish(h.state, clientFrames[0], { expect: idHost.pub, difficulty: D })
    assert.ok(f, 'client pins host Ed25519 identity over tunnel')
    assert.equal(client.send(f.packet), true)

    assert.equal(await waitUntil(() => hostFrames.length === 2), true)
    const hostSess = confirm(w.pending, hostFrames[1].buf)
    assert.ok(hostSess && hostSess.peer === idClient.id)
    const clientSess = f.session

    // Encrypted gameplay DATA flows bidirectionally opaque to Cloudflare!
    const sealedUp = clientSess.seal(Buffer.from('{"k":"state","x":123,"z":-45}'))
    assert.equal(client.send(sealedUp), true)
    assert.equal(await waitUntil(() => hostFrames.length === 3), true)
    assert.equal(hostSess.open(hostFrames[2].buf).toString('utf8'), '{"k":"state","x":123,"z":-45}')

    const sealedDown = hostSess.seal(Buffer.from('{"k":"pong","n":7}'))
    assert.equal(host.broadcast(sealedDown), 1)
    assert.equal(await waitUntil(() => clientFrames.length === 2), true)
    assert.equal(clientSess.open(clientFrames[1]).toString('utf8'), '{"k":"pong","n":7}')

    // 3. Rate limit enforcement: burst=6 (3 frames already received -> 3 more allowed, next ones dropped!).
    const beforeRl = host.stats().rateLimited
    for (let i = 0; i < 10; i++) client.send(Buffer.from('burst-' + i))
    assert.equal(await waitUntil(() => host.stats().rateLimited >= 4), true)
    assert.equal(hostFrames.length, 6, 'burst cap limits to 6 total frames before refill')
    assert.ok(host.stats().rateLimited > beforeRl)

    // Advance virtual clock by 300ms -> 3 tokens refilled -> next frame passes!
    clock += 300
    assert.equal(client.send(Buffer.from('after-refill')), true)
    assert.equal(await waitUntil(() => hostFrames.length === 7), true)
    assert.equal(hostFrames[6].buf.toString('utf8'), 'after-refill')

    // 4. Oversized frame (> maxFrameBytes=1600) rejected on client.send and closes abusive raw WS peer with 1009!
    assert.equal(client.send(Buffer.alloc(1601, 0x41)), false)
    let bigCloseCode = null
    const rawBigClient = createTunnelClient({
      url: host.localUrl,
      token: host.token,
      maxFrameBytes: 4096, // client allows sending oversized to test host enforcement
      allowLocalUrl: true,
      onClose: (code) => { bigCloseCode = code },
    })
    assert.equal((await rawBigClient.open()).ok, true)
    assert.equal(rawBigClient.send(Buffer.alloc(2000, 0x42)), true)
    assert.equal(await waitUntil(() => bigCloseCode === 1009), true, `host closes oversized peer with 1009, got ${bigCloseCode}`)

    // 5. Client close notifies host onPeerClose.
    client.close()
    assert.equal(await waitUntil(() => closedPeers.includes(connId)), true)
  } finally {
    await host.stop()
  }

  // 6. Clean child-process teardown escalated SIGTERM -> SIGKILL when child ignored SIGTERM!
  assert.equal(host.running, false)
  assert.equal(host.status, 'stopped')
  assert.deepEqual(fakeProc.signals, ['SIGTERM', 'SIGKILL'])
  assert.equal(fakeProc.killed, true)
})

test('tunnel: production createTunnelClient dials wss://<host>/nfk-p2p?t=<token> via WebSocketImpl and handles early child exit', async () => {
  let dialedUrl = null
  class MockWs extends EventEmitter {
    constructor(u) {
      super()
      dialedUrl = u
      this.readyState = 1
      queueMicrotask(() => this.emit('open'))
    }
    send() {}
    close() { this.emit('close', 1000, Buffer.alloc(0)) }
  }
  const tok = '0123456789abcdef01234567'
  const c = createTunnelClient({
    url: 'https://desert-apex-77.trycloudflare.com',
    token: tok,
    WebSocketImpl: MockWs,
  })
  const r = await c.open()
  assert.equal(r.ok, true)
  assert.equal(dialedUrl, `wss://desert-apex-77.trycloudflare.com/nfk-p2p?t=${tok}`)
  c.close()

  // Early cloudflared exit degrades cleanly without hanging or throwing.
  const hostFail = createTunnelHost({
    startupTimeoutMs: 500,
    spawnImpl: () => new FakeCloudflaredProc({ exitEarly: true, delayMs: 5 }),
  })
  const failRes = await hostFail.start()
  assert.equal(failRes.ok, false)
  assert.equal(failRes.reason, 'process-exited')
  assert.equal(hostFail.running, false)
  await hostFail.stop()
})
