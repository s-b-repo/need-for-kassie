import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import http2 from 'node:http2'
import net from 'node:net'
import tls from 'node:tls'
import { X509Certificate, randomBytes, randomUUID } from 'node:crypto'
import { createIdentity } from '../net/identity.mjs'
import { hello, welcome, finish, confirm } from '../net/session.mjs'
import {
  MAX_CAPNP_MESSAGE_BYTES,
  MAX_CAPNP_SEGMENTS,
  REGISTRATION_SERVER_INTERFACE_ID,
  METHOD_REGISTER_CONNECTION,
  METHOD_UNREGISTER_CONNECTION,
  MSG_BOOTSTRAP,
  MSG_CALL,
  MSG_FINISH,
  MSG_RETURN,
  MSG_UNIMPLEMENTED,
  uuidToBytes,
  bytesToUuid,
  createMessageBuilder,
  parseMessage,
  createStreamFramer,
  encodeBootstrap,
  encodeFinish,
  encodeUnimplemented,
  encodeCall,
  encodeRegisterConnectionCall,
  encodeUnregisterConnectionCall,
  encodeRegisterConnectionReturn,
  encodeEmptyReturn,
  decodeRpcMessage,
} from '../net/capnp.mjs'
import {
  QUICK_TUNNEL_API,
  EDGE_FALLBACK_HOSTS,
  EDGE_PORT,
  CF_ORIGIN_ECC_ROOT_CA,
  CF_ORIGIN_RSA_ROOT_CA,
  INTERNAL_UPGRADE_HEADER,
  CONTROL_STREAM_UPGRADE,
  WEBSOCKET_UPGRADE,
  REQUEST_USER_HEADERS,
  RESPONSE_USER_HEADERS,
  RESPONSE_META_HEADER,
  serializeHeaders,
  deserializeHeaders,
  stripHopByHopHeaders,
  provisionQuickTunnel,
  discoverEdge,
  createNativeCloudflared,
} from '../net/cfnative.mjs'
import {
  TUNNEL_ENGINES,
  createTunnelHost,
  createTunnelClient,
} from '../net/tunnel.mjs'

const D = 8

const waitUntil = async (cond, ms = 15_000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (cond()) return true
    await new Promise((r) => setTimeout(r, 15))
  }
  return false
}

// ---- 1. Cap'n Proto Wire Codec & tunnelrpc.capnp Schema Tests -----------------------------------

test('capnp: uuid helpers and all rpc.capnp + tunnelrpc.capnp messages roundtrip accurately', () => {
  const tunnelId = '123e4567-e89b-12d3-a456-426614174000'
  const clientId = '987fcdeb-51a2-43d7-b890-123456789abc'
  const connUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
  const secret = randomBytes(32)

  assert.equal(bytesToUuid(uuidToBytes(tunnelId)), tunnelId)
  assert.throws(() => uuidToBytes('not-a-uuid'), TypeError)
  assert.throws(() => uuidToBytes(Buffer.alloc(12)), TypeError)

  const boot = decodeRpcMessage(encodeBootstrap(0))
  assert.deepEqual(boot, { tag: MSG_BOOTSTRAP, name: 'bootstrap', questionId: 0 })

  const regFrame = encodeRegisterConnectionCall({
    questionId: 1,
    bootstrapQuestionId: 0,
    accountTag: 'acct-trycf-001',
    tunnelSecret: secret.toString('base64'),
    tunnelId,
    connIndex: 2,
    clientId,
    features: ['serialized_headers', 'ha_connections'],
    version: 'need-for-kassie-native/1.0',
    arch: 'linux_x64',
    originLocalIp: Buffer.from([127, 0, 0, 1]),
    replaceExisting: true,
    compressionQuality: 3,
    numPreviousAttempts: 1,
  })
  const reg = decodeRpcMessage(regFrame)
  assert.equal(reg.tag, MSG_CALL)
  assert.equal(reg.questionId, 1)
  assert.equal(reg.interfaceId, REGISTRATION_SERVER_INTERFACE_ID)
  assert.equal(reg.methodId, METHOD_REGISTER_CONNECTION)
  assert.deepEqual(reg.target, { kind: 'promisedAnswer', questionId: 0 })
  assert.equal(reg.registerConnection.auth.accountTag, 'acct-trycf-001')
  assert.equal(Buffer.compare(reg.registerConnection.auth.tunnelSecret, secret), 0)
  assert.equal(reg.registerConnection.tunnelId, tunnelId)
  assert.equal(reg.registerConnection.connIndex, 2)
  assert.equal(reg.registerConnection.options.client.clientId, clientId)
  assert.deepEqual(reg.registerConnection.options.client.features, ['serialized_headers', 'ha_connections'])
  assert.equal(reg.registerConnection.options.client.version, 'need-for-kassie-native/1.0')
  assert.equal(reg.registerConnection.options.client.arch, 'linux_x64')
  assert.deepEqual([...reg.registerConnection.options.originLocalIp], [127, 0, 0, 1])
  assert.equal(reg.registerConnection.options.replaceExisting, true)
  assert.equal(reg.registerConnection.options.compressionQuality, 3)
  assert.equal(reg.registerConnection.options.numPreviousAttempts, 1)

  const okRet = decodeRpcMessage(
    encodeRegisterConnectionReturn({
      answerId: 1,
      details: { uuid: connUuid, locationName: 'JNB', tunnelIsRemotelyManaged: false },
    }),
  )
  assert.equal(okRet.tag, MSG_RETURN)
  assert.equal(okRet.answerId, 1)
  assert.equal(okRet.ok, true)
  assert.deepEqual(okRet.details, {
    uuid: connUuid,
    locationName: 'JNB',
    tunnelIsRemotelyManaged: false,
  })

  const errRet = decodeRpcMessage(
    encodeRegisterConnectionReturn({
      answerId: 1,
      error: { cause: 'duplicate connection', retryAfterNs: 5_000_000_000n, shouldRetry: true },
    }),
  )
  assert.equal(errRet.ok, false)
  assert.deepEqual(errRet.error, {
    cause: 'duplicate connection',
    retryAfterNs: 5_000_000_000n,
    shouldRetry: true,
  })

  const exRet = decodeRpcMessage(
    encodeRegisterConnectionReturn({
      answerId: 1,
      exception: { reason: 'unauthorized', type: 2 },
    }),
  )
  assert.equal(exRet.ok, false)
  assert.deepEqual(exRet.exception, { reason: 'unauthorized', type: 2 })

  const emptyRet = decodeRpcMessage(encodeEmptyReturn(7))
  assert.equal(emptyRet.tag, MSG_RETURN)
  assert.equal(emptyRet.answerId, 7)
  assert.equal(emptyRet.ok, true)

  const fin = decodeRpcMessage(encodeFinish(1, { releaseResultCaps: false }))
  assert.deepEqual(fin, { tag: MSG_FINISH, name: 'finish', questionId: 1, releaseResultCaps: false })

  const unreg = decodeRpcMessage(encodeUnregisterConnectionCall({ questionId: 3, bootstrapQuestionId: 0 }))
  assert.equal(unreg.tag, MSG_CALL)
  assert.equal(unreg.questionId, 3)
  assert.equal(unreg.interfaceId, REGISTRATION_SERVER_INTERFACE_ID)
  assert.equal(unreg.methodId, METHOD_UNREGISTER_CONNECTION)

  const unimpl = decodeRpcMessage(encodeUnimplemented(MSG_CALL))
  assert.deepEqual(unimpl, { tag: MSG_UNIMPLEMENTED, name: 'unimplemented', innerTag: MSG_CALL })
})

test('capnp: stream framer handles byte-by-byte / coalesced chunks and blocks oversized, invalid segments, and pointer bombs', () => {
  const frames = [encodeBootstrap(0), encodeFinish(1), encodeUnimplemented(MSG_CALL)]
  const combined = Buffer.concat(frames)
  const out = []
  let err = null
  const framer = createStreamFramer((f) => out.push(f), { onError: (e) => { err = e } })

  // Feed 1 byte at a time across all 3 coalesced frames!
  for (let i = 0; i < combined.length; i++) {
    framer.push(combined.subarray(i, i + 1))
  }
  assert.equal(err, null)
  assert.equal(out.length, 3)
  assert.equal(decodeRpcMessage(out[0]).name, 'bootstrap')
  assert.equal(decodeRpcMessage(out[1]).name, 'finish')
  assert.equal(decodeRpcMessage(out[2]).name, 'unimplemented')

  // Reject invalid segment count (> MAX_CAPNP_SEGMENTS).
  let segErr = null
  const badSegFramer = createStreamFramer(() => {}, { onError: (e) => { segErr = e } })
  const badSegHdr = Buffer.alloc(8)
  badSegHdr.writeUInt32LE(MAX_CAPNP_SEGMENTS + 5, 0)
  badSegHdr.writeUInt32LE(2, 4)
  badSegFramer.push(badSegHdr)
  assert.match(String(segErr?.message), /invalid-segment-count/)

  // Reject oversized message (> MAX_CAPNP_MESSAGE_BYTES).
  let sizeErr = null
  const badSizeFramer = createStreamFramer(() => {}, { onError: (e) => { sizeErr = e } })
  const bigHdr = Buffer.alloc(8)
  bigHdr.writeUInt32LE(0, 0)
  bigHdr.writeUInt32LE(Math.ceil(MAX_CAPNP_MESSAGE_BYTES / 8) + 10, 4)
  badSizeFramer.push(bigHdr)
  assert.match(String(sizeErr?.message), /invalid-message-size/)

  // Reject truncated frames and self-referential far-pointer loops in parseMessage.
  assert.throws(() => parseMessage(Buffer.alloc(8)), RangeError)
  const loopFar = Buffer.alloc(16)
  loopFar.writeUInt32LE(0, 0) // 1 segment
  loopFar.writeUInt32LE(1, 4) // 1 word
  // Word 0: single far pointer (tag=2, doubleFar=0, padWord=0, targetSeg=0) -> infinite loop!
  loopFar.writeUInt32LE(2, 8)
  loopFar.writeUInt32LE(0, 12)
  assert.throws(() => parseMessage(loopFar), /pointer depth exceeded/)

  // Verify normal builder enforces bounds.
  const b = createMessageBuilder(8)
  const root = b.initRoot(1, 1)
  assert.throws(() => root.setUint32(8, 1), RangeError)
  assert.throws(() => root.setText(2, 'oob'), RangeError)
})

// ---- 2. Header Serialization, Provisioning Security & Edge Discovery -----------------------------

test('cfnative: serializeHeaders uses unpadded RawStdEncoding (0 = chars), deserializeHeaders accepts both padded & unpadded, and strips control chars / bad names', () => {
  const raw = [
    ['Sec-WebSocket-Accept', 's3pPLMBiTxaQ9kYGzzhZRbK+xOo='],
    ['Upgrade', 'websocket'],
    ['Connection', 'Upgrade'],
    ['X-A', '1'],
    ['Bad Header Name', 'ignored'],
    ['X-Injected', 'ok\r\nEvil: 1'],
  ]
  const encoded = serializeHeaders(raw)
  assert.ok(encoded.length > 0)
  // Cloudflare Edge rejects '='-padded base64 in cf-cloudflared-response-headers with 502 + RST_STREAM CANCEL!
  assert.equal(encoded.includes('='), false, `expected 0 '=' padding chars, got: ${encoded}`)
  assert.ok(encoded.includes('VXBncmFkZQ:d2Vic29ja2V0'), 'Upgrade: websocket encoded without = padding')
  const decoded = deserializeHeaders(encoded)
  assert.deepEqual(decoded, [
    { name: 'Sec-WebSocket-Accept', value: 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=' },
    { name: 'Upgrade', value: 'websocket' },
    { name: 'Connection', value: 'Upgrade' },
    { name: 'X-A', value: '1' },
  ])
  // deserializeHeaders must cleanly accept legacy '='-padded StdEncoding as well as unpadded RawStdEncoding.
  const paddedLegacy = [
    `${Buffer.from('Upgrade').toString('base64')}:${Buffer.from('websocket').toString('base64')}`,
    `${Buffer.from('X-A').toString('base64')}:${Buffer.from('1').toString('base64')}`,
  ].join(';')
  assert.equal(paddedLegacy.includes('='), true)
  assert.deepEqual(deserializeHeaders(paddedLegacy), [
    { name: 'Upgrade', value: 'websocket' },
    { name: 'X-A', value: '1' },
  ])
  assert.deepEqual(deserializeHeaders(''), [])
  assert.deepEqual(deserializeHeaders('a'.repeat(20_000)), [])
})

test('cfnative: embeds valid Cloudflare Origin SSL ECC/RSA Root CAs and respects default CA + tlsOptions.ca override with rejectUnauthorized=true', async () => {
  const ecc = new X509Certificate(CF_ORIGIN_ECC_ROOT_CA)
  assert.equal(ecc.ca, true)
  assert.equal(ecc.subject, ecc.issuer)
  assert.match(ecc.subject, /CloudFlare Origin SSL ECC Certificate Authority/)
  assert.equal(ecc.fingerprint256, 'AA:63:69:7A:22:76:4B:67:B2:13:4C:E1:4C:B5:69:0E:A3:36:94:0B:93:98:61:13:F4:95:45:91:78:32:D8:0D')
  assert.equal(ecc.verify(ecc.publicKey), true)

  const rsa = new X509Certificate(CF_ORIGIN_RSA_ROOT_CA)
  assert.equal(rsa.ca, true)
  assert.equal(rsa.subject, rsa.issuer)
  assert.match(rsa.subject, /CloudFlare Origin SSL Certificate Authority/)
  assert.equal(rsa.verify(rsa.publicKey), true)

  // Verify createNativeCloudflared passes default CA bundle (rootCertificates + CF_ORIGIN_ECC_ROOT_CA) and rejectUnauthorized=true.
  const seenOpts = []
  const edge = await createMockCloudflareEdge({ sendUnsolicitedCall: false })
  try {
    const baseOpts = edge.makeNativeOpts()
    const c1 = createNativeCloudflared({
      localPort: 1,
      ...baseOpts,
      connectTlsImpl: (opts) => {
        seenOpts.push(opts)
        return net.createConnection({ host: opts.host, port: opts.port })
      },
    })
    assert.equal((await c1.start()).ok, true)
    await c1.stop()

    assert.equal(seenOpts.length, 1)
    assert.equal(seenOpts[0].rejectUnauthorized, true)
    assert.equal(Array.isArray(seenOpts[0].ca), true)
    assert.equal(seenOpts[0].ca.includes(CF_ORIGIN_ECC_ROOT_CA), true)
    if (tls.rootCertificates.length > 0) {
      assert.equal(seenOpts[0].ca.includes(tls.rootCertificates[0]), true)
    }

    // Verify caller tlsOptions.ca override is preserved while rejectUnauthorized remains true.
    const mockCa = '-----BEGIN CERTIFICATE-----\nMOCK\n-----END CERTIFICATE-----'
    const c2 = createNativeCloudflared({
      localPort: 1,
      ...baseOpts,
      tlsOptions: { ca: mockCa },
      connectTlsImpl: (opts) => {
        seenOpts.push(opts)
        return net.createConnection({ host: opts.host, port: opts.port })
      },
    })
    assert.equal((await c2.start()).ok, true)
    await c2.stop()

    assert.equal(seenOpts.length, 2)
    assert.equal(seenOpts[1].ca, mockCa)
    assert.equal(seenOpts[1].rejectUnauthorized, true)
  } finally {
    await edge.close()
  }
})

test('cfnative: strips hop-by-hop headers, sends Connection: close, and de-chunks chunked HTTP/1.1 bodies on non-101 responses', async () => {
  // Unit check for stripHopByHopHeaders helper.
  const stripped = stripHopByHopHeaders([
    ['Content-Type', 'text/plain'],
    ['Connection', 'keep-alive, X-Custom-Hop'],
    ['Keep-Alive', 'timeout=5'],
    ['Transfer-Encoding', 'chunked'],
    ['Proxy-Connection', 'keep-alive'],
    ['TE', 'trailers'],
    ['Trailer', 'X-Checksum'],
    ['X-Custom-Hop', 'drop-me'],
    ['X-Keep', 'ok'],
  ])
  assert.deepEqual(stripped, [
    ['Content-Type', 'text/plain'],
    ['X-Keep', 'ok'],
  ])

  // Live proxy test over reverse HTTP/2 with a raw HTTP/1.1 origin returning hop-by-hop headers + chunked body.
  let rawReq = ''
  const chunkedOrigin = net.createServer((sock) => {
    sock.on('data', (chunk) => {
      rawReq += chunk.toString('latin1')
      if (!rawReq.includes('\r\n\r\n')) return
      sock.end(
        [
          'HTTP/1.1 200 OK',
          'Content-Type: text/plain; charset=utf-8',
          'Connection: keep-alive, X-Hop-Custom',
          'Keep-Alive: timeout=5',
          'Transfer-Encoding: chunked',
          'Proxy-Connection: keep-alive',
          'TE: trailers',
          'Trailer: X-Checksum',
          'X-Hop-Custom: should-strip',
          'X-App-Header: preserved',
          '',
          '5',
          'Hello',
          '6',
          ' World',
          '0',
          'X-Checksum: deadbeef',
          '',
          '',
        ].join('\r\n'),
      )
    })
  })
  await new Promise((r) => chunkedOrigin.listen(0, '127.0.0.1', r))
  const originPort = chunkedOrigin.address().port

  const edge = await createMockCloudflareEdge({ sendUnsolicitedCall: false })
  const client = createNativeCloudflared({
    localPort: originPort,
    ...edge.makeNativeOpts(),
  })
  try {
    assert.equal((await client.start()).ok, true)
    const resp = await new Promise((resolve, reject) => {
      http.get(`${edge.publicUrl}/chunked-check`, (res) => {
        let body = ''
        res.on('data', (c) => { body += c.toString('utf8') })
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      }).on('error', reject)
    })
    assert.equal(resp.status, 200)
    assert.equal(resp.body, 'Hello World', 'chunked body must be decoded before writing H2 DATA frames')
    assert.match(rawReq, /\r\nConnection: close\r\n/i, 'non-upgrade HTTP/1.1 requests must send Connection: close')

    const lastHttp = edge.state.httpResponses.at(-1)
    assert.ok(lastHttp, 'mock edge captured H2 response headers')
    assert.equal(lastHttp.rawSerialized.includes('='), false, 'serialized non-101 headers must be unpadded base64')
    const names = lastHttp.serializedHeaders.map((h) => h.name.toLowerCase())
    for (const forbidden of ['connection', 'keep-alive', 'transfer-encoding', 'proxy-connection', 'te', 'trailer', 'x-hop-custom']) {
      assert.equal(names.includes(forbidden), false, `hop-by-hop header ${forbidden} must be stripped`)
    }
    assert.deepEqual(
      lastHttp.serializedHeaders.find((h) => h.name.toLowerCase() === 'x-app-header'),
      { name: 'X-App-Header', value: 'preserved' },
    )
  } finally {
    await client.stop()
    await edge.close()
    await new Promise((r) => chunkedOrigin.close(() => r()))
  }
})

test('cfnative: provisionQuickTunnel enforces strict API URL, hostname allowlist, redirect:error, and JSON validation', async () => {
  // Rejects arbitrary/SSRF API URLs without even calling fetch.
  let fetchCalled = false
  const spyFetch = async () => { fetchCalled = true; return { ok: true, text: async () => '{}' } }
  for (const badApi of [
    'http://api.trycloudflare.com/tunnel',
    'https://evil.example/tunnel',
    'http://169.254.169.254/latest/meta-data/',
    'http://127.0.0.1:8080/tunnel',
  ]) {
    const r = await provisionQuickTunnel({ apiUrl: badApi, fetchImpl: spyFetch })
    assert.equal(r.ok, false)
    assert.equal(r.reason, 'disallowed-api-url')
  }
  assert.equal(fetchCalled, false)

  // Rejects spoofed hostname returned by API (e.g. non-trycloudflare.com or SSRF IP).
  const fakeId = randomUUID()
  const fakeSecret = randomBytes(32).toString('base64')
  const spoofed = await provisionQuickTunnel({
    fetchImpl: async () => ({
      ok: true,
      text: async () => JSON.stringify({
        success: true,
        result: { id: fakeId, hostname: '169.254.169.254', account_tag: 'acct', secret: fakeSecret },
      }),
    }),
  })
  assert.equal(spoofed.ok, false)
  assert.equal(spoofed.reason, 'provision-invalid-fields')

  // Rejects oversized body (>16KB) and malformed JSON.
  const huge = await provisionQuickTunnel({
    fetchImpl: async () => ({ ok: true, text: async () => 'x'.repeat(20_000) }),
  })
  assert.equal(huge.ok, false)
  assert.equal(huge.reason, 'provision-bad-body')

  // Accepts authentic QuickTunnelResponse and verifies redirect: 'error' + POST JSON.
  let capturedInit = null
  const ok = await provisionQuickTunnel({
    fetchImpl: async (url, init) => {
      assert.equal(url, QUICK_TUNNEL_API)
      capturedInit = init
      return {
        ok: true,
        text: async () => JSON.stringify({
          success: true,
          result: {
            id: fakeId,
            hostname: 'jozi-turbo-99.trycloudflare.com',
            account_tag: 'trycf-acct',
            secret: fakeSecret,
          },
        }),
      }
    },
  })
  assert.equal(ok.ok, true)
  assert.equal(capturedInit.method, 'POST')
  assert.equal(capturedInit.redirect, 'error')
  assert.equal(ok.url, 'https://jozi-turbo-99.trycloudflare.com')
  assert.equal(ok.id, fakeId.toLowerCase())
  assert.equal(ok.accountTag, 'trycf-acct')
  assert.equal(ok.secret.length, 32)
})

test('cfnative: discoverEdge resolves SRV records and falls back cleanly when SRV fails', async () => {
  const fromSrv = await discoverEdge({
    resolveSrvImpl: async () => [
      { name: 'region2.v2.argotunnel.com.', port: 7844, priority: 20 },
      { name: 'region1.v2.argotunnel.com.', port: 7844, priority: 10 },
    ],
    resolve4Impl: async (h) => (h.startsWith('region1') ? ['198.41.192.7'] : ['198.41.200.13']),
    resolve6Impl: async () => [],
  })
  assert.deepEqual(fromSrv, [
    { host: 'region1.v2.argotunnel.com', ip: '198.41.192.7', port: 7844 },
    { host: 'region2.v2.argotunnel.com', ip: '198.41.200.13', port: 7844 },
  ])

  // Fallback to EDGE_FALLBACK_HOSTS when SRV throws.
  const queried = []
  const fallback = await discoverEdge({
    resolveSrvImpl: async () => { throw new Error('ENODATA') },
    resolve4Impl: async (h) => { queried.push(h); return ['198.41.192.107'] },
    resolve6Impl: async () => [],
  })
  assert.deepEqual(queried, [...EDGE_FALLBACK_HOSTS])
  assert.equal(fallback.length, 1)
  assert.equal(fallback[0].port, EDGE_PORT)
})

// ---- 3. Full Offline End-to-End Mock Cloudflare Edge + Reverse HTTP/2 + Cap'n Proto + Mesh ------

async function createMockCloudflareEdge({ rejectRegistration = false, sendUnsolicitedCall = true } = {}) {
  const state = {
    bootstraps: [],
    registrations: [],
    finishes: [],
    unimplementedCount: 0,
    unregistered: false,
    controlStatus: null,
    httpResponses: [],
    wsUpgradeStatuses: [],
    h2Clients: new Set(),
    publicSockets: new Set(),
    activeH2Client: null,
  }

  // 1. Edge tunnel ingress listener (accepts outbound connection from createNativeCloudflared
  //    and initiates the HTTP/2 CLIENT session over the accepted socket — exact Cloudflare wire direction!).
  const edgeServer = net.createServer((sock) => {
    const h2Client = http2.connect('http://127.0.0.1', {
      createConnection: () => sock,
    })
    state.h2Clients.add(h2Client)
    state.activeH2Client = h2Client
    h2Client.on('error', () => {})
    h2Client.on('close', () => {
      state.h2Clients.delete(h2Client)
      if (state.activeH2Client === h2Client) state.activeH2Client = null
    })

    const cs = h2Client.request({
      ':method': 'POST',
      ':path': '/control-stream',
      [INTERNAL_UPGRADE_HEADER]: CONTROL_STREAM_UPGRADE,
    })
    cs.on('error', () => {})
    cs.on('response', (hdrs) => {
      state.controlStatus = hdrs[':status']
    })

    const framer = createStreamFramer((frameBuf) => {
      const msg = decodeRpcMessage(frameBuf)
      if (msg.tag === MSG_BOOTSTRAP) {
        state.bootstraps.push(msg.questionId)
        return
      }
      if (msg.tag === MSG_FINISH) {
        state.finishes.push(msg.questionId)
        return
      }
      if (msg.tag === MSG_UNIMPLEMENTED) {
        state.unimplementedCount++
        return
      }
      if (msg.tag === MSG_CALL && msg.interfaceId === REGISTRATION_SERVER_INTERFACE_ID) {
        if (msg.methodId === METHOD_REGISTER_CONNECTION) {
          state.registrations.push(msg.registerConnection)
          if (rejectRegistration) {
            cs.write(
              encodeRegisterConnectionReturn({
                answerId: msg.questionId,
                error: { cause: 'invalid-tunnel-secret', retryAfterNs: 0n, shouldRetry: false },
              }),
            )
          } else {
            cs.write(
              encodeRegisterConnectionReturn({
                answerId: msg.questionId,
                details: { uuid: randomUUID(), locationName: 'JNB', tunnelIsRemotelyManaged: false },
              }),
            )
            if (sendUnsolicitedCall) {
              cs.write(
                encodeCall({
                  questionId: 77,
                  importedCap: 0,
                  interfaceId: 0x0102030405060708n,
                  methodId: 9,
                }),
              )
            }
          }
          return
        }
        if (msg.methodId === METHOD_UNREGISTER_CONNECTION) {
          state.unregistered = true
          return
        }
      }
    })
    cs.on('data', (chunk) => framer.push(chunk))
  })

  await new Promise((resolve) => edgeServer.listen(0, '127.0.0.1', resolve))
  const edgePort = edgeServer.address().port

  // 2. Public-side listener simulating https://<id>.trycloudflare.com (proxying HTTP & WS Upgrade
  //    through the reverse HTTP/2 session to createNativeCloudflared!).
  const publicServer = http.createServer((req, res) => {
    const h2Client = state.activeH2Client
    if (!h2Client || h2Client.destroyed) {
      res.writeHead(502)
      res.end('no-origin')
      return
    }
    const stream = h2Client.request({
      ':method': req.method || 'GET',
      ':path': req.url || '/',
    })
    stream.on('response', (hdrs) => {
      const code = Number(hdrs[':status'] ?? 502)
      const rawSerialized = String(hdrs[RESPONSE_USER_HEADERS] ?? '')
      state.httpResponses.push({
        status: code,
        rawSerialized,
        serializedHeaders: deserializeHeaders(rawSerialized),
      })
      const outHdrs = {}
      if (hdrs['content-type']) outHdrs['content-type'] = hdrs['content-type']
      if (hdrs['x-content-type-options']) outHdrs['x-content-type-options'] = hdrs['x-content-type-options']
      res.writeHead(code, outHdrs)
    })
    stream.on('data', (c) => res.write(c))
    stream.on('end', () => res.end())
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    stream.end()
  })

  publicServer.on('upgrade', (req, clientSock, head) => {
    state.publicSockets.add(clientSock)
    clientSock.on('close', () => state.publicSockets.delete(clientSock))
    const h2Client = state.activeH2Client
    if (!h2Client || h2Client.destroyed) {
      clientSock.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n')
      clientSock.destroy()
      return
    }
    const reqHdrs = {
      ':method': req.method || 'GET',
      ':path': req.url || '/',
      [INTERNAL_UPGRADE_HEADER]: WEBSOCKET_UPGRADE,
      [REQUEST_USER_HEADERS]: serializeHeaders(Object.entries(req.headers)),
    }
    if (req.headers['sec-websocket-key']) {
      reqHdrs['sec-websocket-key'] = String(req.headers['sec-websocket-key'])
    }
    const stream = h2Client.request(reqHdrs, { endStream: false })
    let closed = false
    const teardown = ({ hardClient = true, hardStream = true } = {}) => {
      if (closed) return
      closed = true
      if (hardClient) {
        try { clientSock.destroy() } catch {}
      } else if (!clientSock.destroyed && !clientSock.writableEnded) {
        try { clientSock.end() } catch {}
      }
      if (!stream.destroyed) {
        if (hardStream) {
          try { stream.close() } catch {}
        } else if (!stream.writableEnded) {
          try { stream.end() } catch {}
        }
      }
    }

    stream.on('response', (hdrs) => {
      const status = Number(hdrs[':status'] ?? 502)
      const rawSerialized = String(hdrs[RESPONSE_USER_HEADERS] ?? '')
      state.wsUpgradeStatuses.push({
        h2Status: status,
        upgrade: hdrs[INTERNAL_UPGRADE_HEADER] ?? null,
        meta: hdrs[RESPONSE_META_HEADER] ?? null,
        rawSerialized,
        serializedHeaders: deserializeHeaders(rawSerialized),
      })
      if (status === 200 && hdrs[INTERNAL_UPGRADE_HEADER] === WEBSOCKET_UPGRADE) {
        const respHdrs = deserializeHeaders(rawSerialized)
        const lines = ['HTTP/1.1 101 Switching Protocols']
        for (const { name, value } of respHdrs) lines.push(`${name}: ${value}`)
        clientSock.write(lines.join('\r\n') + '\r\n\r\n')
        if (head?.length && !stream.writableEnded) stream.write(head)
      } else {
        clientSock.write(`HTTP/1.1 ${status} Error\r\nConnection: close\r\n\r\n`)
        teardown()
      }
    })
    stream.on('data', (chunk) => {
      if (!closed && !clientSock.destroyed && !clientSock.writableEnded) clientSock.write(chunk)
    })
    stream.on('end', () => {
      if (!closed && !clientSock.destroyed && !clientSock.writableEnded) clientSock.end()
    })
    stream.on('close', () => {
      const abnormal = Boolean(stream.rstCode && stream.rstCode !== http2.constants.NGHTTP2_NO_ERROR)
      teardown({ hardClient: abnormal, hardStream: false })
    })
    stream.on('error', () => teardown({ hardClient: true, hardStream: true }))

    clientSock.on('data', (chunk) => {
      if (!closed && !stream.destroyed && !stream.writableEnded) stream.write(chunk)
    })
    clientSock.on('end', () => {
      if (!closed && !stream.destroyed && !stream.writableEnded) stream.end()
    })
    clientSock.on('close', () => teardown({ hardClient: false, hardStream: false }))
    clientSock.on('error', () => teardown({ hardClient: true, hardStream: true }))
  })

  await new Promise((resolve) => publicServer.listen(0, '127.0.0.1', resolve))
  const publicPort = publicServer.address().port
  const publicUrl = `http://127.0.0.1:${publicPort}`
  const tunnelId = randomUUID()
  const tunnelSecret = randomBytes(32)

  function makeNativeOpts() {
    return {
      allowLocalUrl: true,
      startupTimeoutMs: 60_000,
      registerTimeoutMs: 60_000,
      fetchImpl: async () => ({
        ok: true,
        text: async () => JSON.stringify({
          success: true,
          result: {
            id: tunnelId,
            hostname: publicUrl,
            account_tag: 'nfk-native-test',
            secret: tunnelSecret.toString('base64'),
          },
        }),
      }),
      discoverEdgeImpl: async () => [{ host: 'mock.v2.argotunnel.com', ip: '127.0.0.1', port: edgePort }],
      connectTlsImpl: ({ host, port }) => net.createConnection({ host, port }),
    }
  }

  async function close() {
    for (const s of state.publicSockets) {
      try { s.destroy() } catch {}
    }
    state.publicSockets.clear()
    for (const c of state.h2Clients) {
      try { c.close() } catch {}
      try { c.destroy() } catch {}
    }
    state.h2Clients.clear()
    await Promise.all([
      new Promise((r) => {
        try { publicServer.closeAllConnections?.() } catch {}
        publicServer.close(() => r())
      }),
      new Promise((r) => edgeServer.close(() => r())),
    ])
  }

  return { edgePort, publicPort, publicUrl, tunnelId, tunnelSecret, state, makeNativeOpts, close }
}

test('cfnative: full offline E2E native Quick Tunnel (Mock Edge <-> reverse HTTP/2 <-> Cap\'n Proto <-> Mesh PQ session) with zero cloudflared binary', async () => {
  assert.deepEqual(TUNNEL_ENGINES, ['auto', 'native', 'binary'])
  const edge = await createMockCloudflareEdge({ sendUnsolicitedCall: true })
  const idHost = createIdentity({ difficulty: D })
  const idClient = createIdentity({ difficulty: D })

  const hostFrames = []
  const host = createTunnelHost({
    peerId: idHost.id,
    engine: 'auto', // auto engine must automatically pick 'native' when PATH has no cloudflared!
    env: { PATH: '' },
    allowLocalUrl: true,
    startupTimeoutMs: 60_000,
    nativeOpts: edge.makeNativeOpts(),
    onFrame: (buf, connId) => hostFrames.push({ buf: Buffer.from(buf), connId }),
  })

  try {
    const started = await host.start()
    assert.equal(started.ok, true, `expected native tunnel start ok, got ${JSON.stringify(started)}`)
    assert.equal(started.engine, 'native')
    assert.equal(host.engine, 'native')
    assert.equal(host.stats().engine, 'native')
    assert.equal(started.location, 'JNB')
    assert.equal(host.url, edge.publicUrl)

    // Verify Cap'n Proto control-stream handshake + unsolicited edge Call -> Unimplemented!
    assert.equal(edge.state.controlStatus, 200)
    assert.deepEqual(edge.state.bootstraps, [0])
    assert.equal(edge.state.registrations.length, 1)
    assert.equal(edge.state.registrations[0].auth.accountTag, 'nfk-native-test')
    assert.equal(Buffer.compare(edge.state.registrations[0].auth.tunnelSecret, edge.tunnelSecret), 0)
    assert.equal(edge.state.registrations[0].tunnelId, edge.tunnelId)
    assert.equal(edge.state.registrations[0].connIndex, 0)
    assert.equal(await waitUntil(() => edge.state.finishes.includes(1)), true)
    assert.equal(await waitUntil(() => edge.state.unimplementedCount >= 1), true)

    // 1. Plain HTTP probe through the reverse HTTP/2 tunnel gets hardened 404 from loopback WS server.
    const httpRes = await new Promise((resolve, reject) => {
      http.get(`${edge.publicUrl}/probe`, (res) => {
        let body = ''
        res.on('data', (c) => { body += c.toString('utf8') })
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }))
      }).on('error', reject)
    })
    assert.equal(httpRes.status, 404)
    assert.equal(httpRes.headers['x-content-type-options'], 'nosniff')

    // 2. Bad capability token over the public ingress -> reverse HTTP/2 -> loopback server gets closed 4403!
    let badCode = null
    const badClient = createTunnelClient({
      url: host.url,
      token: 'f'.repeat(24),
      allowLocalUrl: true,
      connectTimeoutMs: 30_000,
      onClose: (code) => { badCode = code },
    })
    await badClient.open()
    assert.equal(await waitUntil(() => badCode === 4403), true, `expected 4403, got ${badCode}`)
    assert.equal(host.peers().length, 0)

    // 3. Authentic client dials the public edge URL -> reverse HTTP/2 (101 -> 200 translation)
    //    -> loopback WS -> completes full PQ session.mjs handshake + bidirectional encrypted Mesh frames!
    const clientFrames = []
    const client = createTunnelClient({
      url: host.url,
      token: host.token,
      allowLocalUrl: true,
      connectTimeoutMs: 30_000,
      onFrame: (buf) => clientFrames.push(Buffer.from(buf)),
    })
    assert.equal((await client.open()).ok, true)
    assert.equal(await waitUntil(() => host.peers().length === 1), true)
    // Confirm HTTP/2 :status 200 + cf-cloudflared-proxy-connection-upgrade: websocket translation happened
    // with unpadded base64 headers keeping Upgrade + Connection intact on 101 Switching Protocols!
    const wsUpgrade = edge.state.wsUpgradeStatuses.find((s) => s.h2Status === 200 && s.upgrade === WEBSOCKET_UPGRADE)
    assert.ok(wsUpgrade)
    assert.equal(wsUpgrade.rawSerialized.includes('='), false, '101 response serialized headers must be unpadded base64')
    assert.ok(wsUpgrade.serializedHeaders.some((h) => h.name.toLowerCase() === 'upgrade' && h.value.toLowerCase() === 'websocket'))
    assert.ok(wsUpgrade.serializedHeaders.some((h) => h.name.toLowerCase() === 'connection' && h.value.toLowerCase() === 'upgrade'))

    const h = hello(idClient)
    assert.equal(client.send(h.packet), true)
    assert.equal(await waitUntil(() => hostFrames.length === 1), true)
    const connId = hostFrames[0].connId

    const w = welcome(idHost, hostFrames[0].buf, { difficulty: D })
    assert.ok(w, 'host validates Mesh HELLO across native reverse-H2 Quick Tunnel')
    assert.equal(host.send(connId, w.packet), true)

    assert.equal(await waitUntil(() => clientFrames.length === 1), true)
    const f = finish(h.state, clientFrames[0], { expect: idHost.pub, difficulty: D })
    assert.ok(f, 'client authenticates host identity across native reverse-H2 Quick Tunnel')
    assert.equal(client.send(f.packet), true)

    assert.equal(await waitUntil(() => hostFrames.length === 2), true)
    const hostSess = confirm(w.pending, hostFrames[1].buf)
    assert.ok(hostSess && hostSess.peer === idClient.id)

    const sealedUp = f.session.seal(Buffer.from('{"k":"state","car":"r34","x":412,"z":-88}'))
    assert.equal(client.send(sealedUp), true)
    assert.equal(await waitUntil(() => hostFrames.length === 3), true)
    assert.equal(hostSess.open(hostFrames[2].buf).toString('utf8'), '{"k":"state","car":"r34","x":412,"z":-88}')

    const sealedDown = hostSess.seal(Buffer.from('{"k":"mp-race-go","id":"jozi-1"}'))
    assert.equal(host.broadcast(sealedDown), 1)
    assert.equal(await waitUntil(() => clientFrames.length === 2), true)
    assert.equal(f.session.open(clientFrames[1]).toString('utf8'), '{"k":"mp-race-go","id":"jozi-1"}')

    client.close()
    await host.stop()

    // 4. Clean teardown sent UnregisterConnection over Cap'n Proto control stream!
    assert.equal(await waitUntil(() => edge.state.unregistered === true), true, 'expected UnregisterConnection on stop()')
    assert.equal(host.running, false)
    assert.equal(host.status, 'stopped')
  } finally {
    await host.stop()
    await edge.close()
  }
})

test('cfnative: handles ConnectionError rejection and unexpected edge disconnect cleanly', async () => {
  // 1. Edge rejects registration with ConnectionError.
  const rejEdge = await createMockCloudflareEdge({ rejectRegistration: true, sendUnsolicitedCall: false })
  const rejHost = createTunnelHost({
    engine: 'native',
    allowLocalUrl: true,
    startupTimeoutMs: 60_000,
    nativeOpts: rejEdge.makeNativeOpts(),
  })
  try {
    const res = await rejHost.start()
    assert.equal(res.ok, false)
    assert.equal(res.reason, 'registration-rejected')
    assert.match(String(res.message), /invalid-tunnel-secret/)
    assert.equal(rejHost.running, false)
    assert.equal(rejHost.status, 'failed')
  } finally {
    await rejHost.stop()
    await rejEdge.close()
  }

  // 2. Unexpected edge disconnect triggers onExit and flips status to disconnected cleanly.
  const dropEdge = await createMockCloudflareEdge({ sendUnsolicitedCall: false })
  let exitReason = null
  const dropClient = createNativeCloudflared({
    localPort: 1,
    ...dropEdge.makeNativeOpts(),
    onExit: (_code, sig) => { exitReason = sig },
  })
  try {
    const res = await dropClient.start()
    assert.equal(res.ok, true)
    assert.equal(dropClient.running, true)
    // Simulate sudden Cloudflare edge drop!
    for (const c of dropEdge.state.h2Clients) c.destroy()
    assert.equal(await waitUntil(() => exitReason === 'h2-close'), true)
    assert.equal(dropClient.running, false)
    assert.equal(dropClient.status, 'disconnected')
  } finally {
    await dropClient.stop()
    await dropEdge.close()
  }
})
