// Pure zero-dependency native Node.js Cloudflare Quick Tunnel client (port of cloudflared's
// HTTP/2 reverse-server tunnel protocol — zero external `cloudflared` binary required!).
//
// Wire flow (verified against github.com/cloudflare/cloudflared):
//   1. Provisioning: POST https://api.trycloudflare.com/tunnel -> { id, hostname, account_tag, secret }
//   2. Edge discovery: DNS SRV _v2-origintunneld._tcp.argotunnel.com -> region[12].v2.argotunnel.com:7844
//   3. Outbound TLS 1.3 (ALPN ['h2'], SNI 'h2.cftunnel.com') + Node 24 http2.performServerHandshake(tlsSock)
//   4. Control stream (Cf-Cloudflared-Proxy-Connection-Upgrade: control-stream):
//      Respond 200 OK (full-duplex) -> Cap'n Proto RPC Bootstrap + RegistrationServer.registerConnection
//      -> replies Unimplemented to unknown edge-initiated calls -> UnregisterConnection on stop().
//   5. Proxied HTTP / WebSocket upgrade streams (Cf-Cloudflared-Proxy-Connection-Upgrade: websocket):
//      Translates HTTP/2 stream <-> loopback 127.0.0.1:<localPort> HTTP/1.1 Upgrade (mapping 101 ->
//      HTTP/2 :status 200 + serialized response headers + raw bidirectional RFC 6455 piping).
import dns from 'node:dns/promises'
import http2 from 'node:http2'
import net from 'node:net'
import tls from 'node:tls'
import { randomUUID } from 'node:crypto'
import {
  createStreamFramer,
  decodeRpcMessage,
  encodeBootstrap,
  encodeFinish,
  encodeRegisterConnectionCall,
  encodeUnimplemented,
  encodeUnregisterConnectionCall,
  MSG_ABORT,
  MSG_CALL,
  MSG_RETURN,
} from './capnp.mjs'

export const QUICK_TUNNEL_API = 'https://api.trycloudflare.com/tunnel'
export const EDGE_SRV_NAME = '_v2-origintunneld._tcp.argotunnel.com'
export const EDGE_FALLBACK_HOSTS = Object.freeze(['region1.v2.argotunnel.com', 'region2.v2.argotunnel.com'])
export const EDGE_PORT = 7844
export const EDGE_H2_SNI = 'h2.cftunnel.com'

// Official Cloudflare Origin SSL ECC Root CA PEM (from cloudflare/cloudflared/tlsconfig/cert.go).
// Real h2.cftunnel.com:7844 edge endpoints present a leaf cert signed by this root CA, which is not
// in the OS/Node default root store.
export const CF_ORIGIN_ECC_ROOT_CA = [
  '-----BEGIN CERTIFICATE-----',
  'MIICiTCCAi6gAwIBAgIUXZP3MWb8MKwBE1Qbawsp1sfA/Y4wCgYIKoZIzj0EAwIw',
  'gY8xCzAJBgNVBAYTAlVTMRMwEQYDVQQIEwpDYWxpZm9ybmlhMRYwFAYDVQQHEw1T',
  'YW4gRnJhbmNpc2NvMRkwFwYDVQQKExBDbG91ZEZsYXJlLCBJbmMuMTgwNgYDVQQL',
  'Ey9DbG91ZEZsYXJlIE9yaWdpbiBTU0wgRUNDIENlcnRpZmljYXRlIEF1dGhvcml0',
  'eTAeFw0xOTA4MjMyMTA4MDBaFw0yOTA4MTUxNzAwMDBaMIGPMQswCQYDVQQGEwJV',
  'UzETMBEGA1UECBMKQ2FsaWZvcm5pYTEWMBQGA1UEBxMNU2FuIEZyYW5jaXNjbzEZ',
  'MBcGA1UEChMQQ2xvdWRGbGFyZSwgSW5jLjE4MDYGA1UECxMvQ2xvdWRGbGFyZSBP',
  'cmlnaW4gU1NMIEVDQyBDZXJ0aWZpY2F0ZSBBdXRob3JpdHkwWTATBgcqhkjOPQIB',
  'BggqhkjOPQMBBwNCAASR+sGALuaGshnUbcxKry+0LEXZ4NY6JUAtSeA6g87K3jaA',
  'xpIg9G50PokpfWkhbarLfpcZu0UAoYy2su0EhN7wo2YwZDAOBgNVHQ8BAf8EBAMC',
  'AQYwEgYDVR0TAQH/BAgwBgEB/wIBAjAdBgNVHQ4EFgQUhTBdOypw1O3VkmcH/es5',
  'tBoOOKcwHwYDVR0jBBgwFoAUhTBdOypw1O3VkmcH/es5tBoOOKcwCgYIKoZIzj0E',
  'AwIDSQAwRgIhAKilfntP2ILGZjwajktkBtXE1pB4Y/fjAfLkIRUzrI15AiEA5UCL',
  'XYZZ9m2c3fKwIenMMojL1eqydsgqj/wK4p5kagQ=',
  '-----END CERTIFICATE-----',
].join('\n')

// Official Cloudflare Origin SSL RSA Root CA PEM (from cloudflare/cloudflared/tlsconfig/cert.go).
export const CF_ORIGIN_RSA_ROOT_CA = [
  '-----BEGIN CERTIFICATE-----',
  'MIIEADCCAuigAwIBAgIID+rOSdTGfGcwDQYJKoZIhvcNAQELBQAwgYsxCzAJBgNV',
  'BAYTAlVTMRkwFwYDVQQKExBDbG91ZEZsYXJlLCBJbmMuMTQwMgYDVQQLEytDbG91',
  'ZEZsYXJlIE9yaWdpbiBTU0wgQ2VydGlmaWNhdGUgQXV0aG9yaXR5MRYwFAYDVQQH',
  'Ew1TYW4gRnJhbmNpc2NvMRMwEQYDVQQIEwpDYWxpZm9ybmlhMB4XDTE5MDgyMzIx',
  'MDgwMFoXDTI5MDgxNTE3MDAwMFowgYsxCzAJBgNVBAYTAlVTMRkwFwYDVQQKExBD',
  'bG91ZEZsYXJlLCBJbmMuMTQwMgYDVQQLEytDbG91ZEZsYXJlIE9yaWdpbiBTU0wg',
  'Q2VydGlmaWNhdGUgQXV0aG9yaXR5MRYwFAYDVQQHEw1TYW4gRnJhbmNpc2NvMRMw',
  'EQYDVQQIEwpDYWxpZm9ybmlhMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKC',
  'AQEAwEiVZ/UoQpHmFsHvk5isBxRehukP8DG9JhFev3WZtG76WoTthvLJFRKFCHXm',
  'V6Z5/66Z4S09mgsUuFwvJzMnE6Ej6yIsYNCb9r9QORa8BdhrkNn6kdTly3mdnykb',
  'OomnwbUfLlExVgNdlP0XoRoeMwbQ4598foiHblO2B/LKuNfJzAMfS7oZe34b+vLB',
  'yrP/1bgCSLdc1AxQc1AC0EsQQhgcyTJNgnG4va1c7ogPlwKyhbDyZ4e59N5lbYPJ',
  'SmXI/cAe3jXj1FBLJZkwnoDKe0v13xeF+nF32smSH0qB7aJX2tBMW4TWtFPmzs5I',
  'lwrFSySWAdwYdgxw180yKU0dvwIDAQABo2YwZDAOBgNVHQ8BAf8EBAMCAQYwEgYD',
  'VR0TAQH/BAgwBgEB/wIBAjAdBgNVHQ4EFgQUJOhTV118NECHqeuU27rhFnj8KaQw',
  'HwYDVR0jBBgwFoAUJOhTV118NECHqeuU27rhFnj8KaQwDQYJKoZIhvcNAQELBQAD',
  'ggEBAHwOf9Ur1l0Ar5vFE6PNrZWrDfQIMyEfdgSKofCdTckbqXNTiXdgbHs+TWoQ',
  'wAB0pfJDAHJDXOTCWRyTeXOseeOi5Btj5CnEuw3P0oXqdqevM1/+uWp0CM35zgZ8',
  'VD4aITxity0djzE6Qnx3Syzz+ZkoBgTnNum7d9A66/V636x4vTeqbZFBr9erJzgz',
  'hhurjcoacvRNhnjtDRM0dPeiCJ50CP3wEYuvUzDHUaowOsnLCjQIkWbR7Ni6KEIk',
  'MOz2U0OBSif3FTkhCgZWQKOOLo1P42jHC3ssUZAtVNXrCk3fw9/E15k8NPkBazZ6',
  '0iykLhH1trywrKRMVw67F44IE8Y=',
  '-----END CERTIFICATE-----',
].join('\n')

const DEFAULT_TLS_CAS = Object.freeze([
  ...(Array.isArray(tls.rootCertificates) ? tls.rootCertificates : []),
  CF_ORIGIN_ECC_ROOT_CA,
  CF_ORIGIN_RSA_ROOT_CA,
])

export const INTERNAL_UPGRADE_HEADER = 'cf-cloudflared-proxy-connection-upgrade'
export const CONTROL_STREAM_UPGRADE = 'control-stream'
export const WEBSOCKET_UPGRADE = 'websocket'
export const REQUEST_USER_HEADERS = 'cf-cloudflared-request-headers'
export const RESPONSE_USER_HEADERS = 'cf-cloudflared-response-headers'
export const RESPONSE_META_HEADER = 'cf-cloudflared-response-meta'

const TRYCF_HOST_RE = /^[a-z0-9](?:[a-z0-9-]{2,78}[a-z0-9])?\.trycloudflare\.com$/i
const LOCAL_API_RE = /^https?:\/\/127\.0\.0\.1:\d{1,5}(?:\/[\w./-]*)?$/
const LOCAL_URL_RE = /^http:\/\/127\.0\.0\.1:\d{1,5}$/
const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i
const CTRL_RE = /[\x00-\x1f\x7f]/
const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,128}$/
const MAX_PROVISION_BYTES = 16_384
const MAX_SERIALIZED_HEADERS = 64
const MAX_SERIALIZED_HEADER_LEN = 8192
const MAX_LOCAL_RESP_HEAD_BYTES = 16_384
const MAX_CHUNK_SIZE_BYTES = 16 * 1024 * 1024
const MAX_CHUNK_LINE_BYTES = 4096
const MAX_CHUNK_TRAILERS_BYTES = 16_384
const HOP_BY_HOP_H2 = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'transfer-encoding',
  'te',
  'trailer',
  'upgrade',
  'http2-settings',
])
const HOP_BY_HOP_NON_101 = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'proxy-connection',
  'te',
  'trailer',
  'upgrade',
  'http2-settings',
])

function encodeBase64Raw(str) {
  return Buffer.from(str, 'utf8').toString('base64').replace(/=+$/, '')
}

function decodeBase64Flexible(str) {
  const clean = str.replace(/=+$/, '')
  const pad = (4 - (clean.length % 4)) % 4
  return Buffer.from(clean + '='.repeat(pad), 'base64').toString('utf8')
}

// Serialize HTTP/1.1 headers in cloudflared's unpadded base64 (`base64.RawStdEncoding`) `b64(name):b64(value);` format.
// Cloudflare's edge rejects `=`-padded base64 in `cf-cloudflared-response-headers` with 502 + RST_STREAM CANCEL.
export function serializeHeaders(headers) {
  if (!headers) return ''
  const entries = Array.isArray(headers)
    ? headers
    : typeof headers === 'object'
      ? Object.entries(headers)
      : []
  const parts = []
  let total = 0
  for (const [rawName, rawVal] of entries) {
    if (parts.length >= MAX_SERIALIZED_HEADERS) break
    const name = String(rawName ?? '')
    if (!HEADER_NAME_RE.test(name)) continue
    const vals = Array.isArray(rawVal) ? rawVal : [rawVal]
    for (const v of vals) {
      if (parts.length >= MAX_SERIALIZED_HEADERS) break
      const val = String(v ?? '')
      if (CTRL_RE.test(val)) continue
      const token = `${encodeBase64Raw(name)}:${encodeBase64Raw(val)}`
      if (total + token.length + 1 > MAX_SERIALIZED_HEADER_LEN) break
      parts.push(token)
      total += token.length + 1
    }
  }
  return parts.join(';')
}

export function deserializeHeaders(serialized) {
  if (typeof serialized !== 'string' || serialized.length === 0 || serialized.length > MAX_SERIALIZED_HEADER_LEN) {
    return []
  }
  const out = []
  for (const part of serialized.split(';')) {
    if (!part) continue
    if (out.length >= MAX_SERIALIZED_HEADERS) break
    const colon = part.indexOf(':')
    if (colon <= 0) continue
    try {
      const name = decodeBase64Flexible(part.slice(0, colon))
      const value = decodeBase64Flexible(part.slice(colon + 1))
      if (!HEADER_NAME_RE.test(name) || CTRL_RE.test(value)) continue
      out.push({ name, value })
    } catch {}
  }
  return out
}

// Strip HTTP/1.1 hop-by-hop headers (plus any header tokens named in Connection) for non-101 responses.
export function stripHopByHopHeaders(headers, { stripContentLength = false } = {}) {
  if (!Array.isArray(headers)) return []
  const connTokens = new Set()
  for (const [k, v] of headers) {
    if (String(k ?? '').toLowerCase() === 'connection') {
      for (const tok of String(v ?? '').split(',')) {
        const clean = tok.trim().toLowerCase()
        if (clean) connTokens.add(clean)
      }
    }
  }
  return headers.filter(([k]) => {
    const low = String(k ?? '').toLowerCase()
    if (HOP_BY_HOP_NON_101.has(low) || connTokens.has(low)) return false
    if (stripContentLength && low === 'content-length') return false
    return true
  })
}

// Streaming RFC 9112 §7.1 HTTP/1.1 chunked transfer-encoding decoder so raw chunk framing never enters H2 DATA frames.
function createChunkedDecoder({ onData, onEnd, onError }) {
  let buf = Buffer.alloc(0)
  let state = 'size'
  let remaining = 0
  let trailerBytes = 0

  function fail(reason) {
    if (state === 'error' || state === 'done') return
    state = 'error'
    buf = Buffer.alloc(0)
    onError?.(new Error(reason))
  }

  function push(chunk) {
    if (state === 'done' || state === 'error' || !chunk || chunk.length === 0) return
    buf = buf.length ? Buffer.concat([buf, chunk]) : Buffer.from(chunk)
    while (state !== 'done' && state !== 'error') {
      if (state === 'size') {
        const idx = buf.indexOf('\r\n')
        if (idx === -1) {
          if (buf.length > MAX_CHUNK_LINE_BYTES) fail('chunk-size-line-too-long')
          return
        }
        const line = buf.subarray(0, idx).toString('latin1')
        buf = buf.subarray(idx + 2)
        const semi = line.indexOf(';')
        const hex = (semi === -1 ? line : line.slice(0, semi)).trim()
        if (!/^[0-9a-fA-F]{1,8}$/.test(hex)) return fail('invalid-chunk-size')
        const size = parseInt(hex, 16)
        if (!Number.isSafeInteger(size) || size < 0 || size > MAX_CHUNK_SIZE_BYTES) {
          return fail('chunk-size-out-of-range')
        }
        if (size === 0) {
          state = 'trailers'
        } else {
          remaining = size
          state = 'data'
        }
        continue
      }
      if (state === 'data') {
        if (buf.length === 0) return
        const take = Math.min(remaining, buf.length)
        const slice = buf.subarray(0, take)
        buf = buf.subarray(take)
        remaining -= take
        onData?.(slice)
        if (remaining === 0) state = 'data-crlf'
        continue
      }
      if (state === 'data-crlf') {
        if (buf.length < 2) return
        if (buf[0] !== 0x0d || buf[1] !== 0x0a) return fail('missing-chunk-crlf')
        buf = buf.subarray(2)
        state = 'size'
        continue
      }
      if (state === 'trailers') {
        const idx = buf.indexOf('\r\n')
        if (idx === -1) {
          if (trailerBytes + buf.length > MAX_CHUNK_TRAILERS_BYTES) fail('chunk-trailers-too-large')
          return
        }
        trailerBytes += idx + 2
        if (trailerBytes > MAX_CHUNK_TRAILERS_BYTES) return fail('chunk-trailers-too-large')
        buf = buf.subarray(idx + 2)
        if (idx === 0) {
          state = 'done'
          buf = Buffer.alloc(0)
          onEnd?.()
          return
        }
      }
    }
  }

  return {
    push,
    get done() { return state === 'done' },
  }
}

function isAllowedApiUrl(apiUrl, allowLocalApi) {
  if (typeof apiUrl !== 'string' || CTRL_RE.test(apiUrl)) return false
  if (apiUrl === QUICK_TUNNEL_API) return true
  if (allowLocalApi && LOCAL_API_RE.test(apiUrl)) return true
  return false
}

export async function provisionQuickTunnel({
  apiUrl = QUICK_TUNNEL_API,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
  userAgent = 'need-for-kassie-native/1.0',
  allowLocalApi = false,
  allowLocalUrl = false,
} = {}) {
  if (!isAllowedApiUrl(apiUrl, allowLocalApi)) {
    return { ok: false, reason: 'disallowed-api-url', message: 'Quick tunnel provisioning API URL rejected.' }
  }
  if (typeof fetchImpl !== 'function') {
    return { ok: false, reason: 'no-fetch', message: 'Fetch API unavailable.' }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), Math.max(100, Math.min(30_000, Number(timeoutMs) || 10_000)))
  timer.unref?.()
  try {
    const res = await fetchImpl(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': userAgent,
      },
      body: '{}',
      redirect: 'error',
      signal: controller.signal,
    })
    if (!res?.ok) {
      return { ok: false, reason: 'provision-http-error', status: res?.status ?? 0, message: `Quick tunnel API returned HTTP ${res?.status ?? 0}` }
    }
    const text = await res.text()
    if (typeof text !== 'string' || text.length === 0 || text.length > MAX_PROVISION_BYTES) {
      return { ok: false, reason: 'provision-bad-body', message: 'Invalid quick tunnel response size.' }
    }
    let parsed
    try { parsed = JSON.parse(text) } catch { return { ok: false, reason: 'provision-bad-json', message: 'Malformed quick tunnel JSON.' } }
    if (!parsed || typeof parsed !== 'object' || parsed.success !== true || !parsed.result || typeof parsed.result !== 'object') {
      return { ok: false, reason: 'provision-rejected', message: 'Quick tunnel API did not succeed.' }
    }
    const r = parsed.result
    const id = typeof r.id === 'string' && UUID_RE.test(r.id) ? r.id.toLowerCase() : null
    const accountTag = typeof r.account_tag === 'string' && r.account_tag.length > 0 && r.account_tag.length <= 128 && !CTRL_RE.test(r.account_tag) ? r.account_tag : null
    const rawHost = typeof r.hostname === 'string' ? r.hostname.trim().toLowerCase() : ''
    let url = null
    if (TRYCF_HOST_RE.test(rawHost)) {
      url = `https://${rawHost}`
    } else if (allowLocalUrl && LOCAL_URL_RE.test(rawHost)) {
      url = rawHost
    }
    const secretStr = typeof r.secret === 'string' ? r.secret.trim() : ''
    const secret = secretStr ? Buffer.from(secretStr, 'base64') : null
    if (!id || !accountTag || !url || !secret || secret.length < 16 || secret.length > 256) {
      return { ok: false, reason: 'provision-invalid-fields', message: 'Quick tunnel API returned invalid credentials or hostname.' }
    }
    return { ok: true, id, hostname: rawHost, url, accountTag, secret }
  } catch (err) {
    return {
      ok: false,
      reason: err?.name === 'AbortError' ? 'provision-timeout' : 'provision-failed',
      message: String(err?.message ?? err),
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function discoverEdge({
  srvName = EDGE_SRV_NAME,
  fallbackHosts = EDGE_FALLBACK_HOSTS,
  defaultPort = EDGE_PORT,
  resolveSrvImpl = dns.resolveSrv,
  resolve4Impl = dns.resolve4,
  resolve6Impl = dns.resolve6,
} = {}) {
  const targets = []
  try {
    const srv = await resolveSrvImpl(srvName)
    if (Array.isArray(srv)) {
      for (const rec of srv) {
        if (rec?.name && Number.isInteger(rec.port) && rec.port >= 1 && rec.port <= 65535) {
          targets.push({ host: rec.name.replace(/\.$/, ''), port: rec.port, priority: rec.priority ?? 10 })
        }
      }
    }
  } catch {}
  if (targets.length === 0) {
    for (const h of fallbackHosts) targets.push({ host: h, port: defaultPort, priority: 10 })
  }
  targets.sort((a, b) => a.priority - b.priority)

  const addrs = []
  const seen = new Set()
  for (const t of targets.slice(0, 4)) {
    const ips = []
    try { for (const ip of await resolve4Impl(t.host)) ips.push(ip) } catch {}
    if (ips.length === 0) {
      try { for (const ip of await resolve6Impl(t.host)) ips.push(ip) } catch {}
    }
    for (const ip of ips) {
      const k = `${ip}:${t.port}`
      if (seen.has(k)) continue
      seen.add(k)
      addrs.push({ host: t.host, ip, port: t.port })
    }
  }
  return addrs
}

// Parse an HTTP/1.1 response head (`HTTP/1.1 101 Switching Protocols\r\n...\r\n\r\n`) from our local loopback server.
function parseHttp1Head(rawHeadBuf) {
  const text = rawHeadBuf.toString('latin1')
  const lines = text.split('\r\n')
  const statusMatch = /^HTTP\/1\.[01]\s+(\d{3})\b/.exec(lines[0] ?? '')
  if (!statusMatch) return null
  const status = Number(statusMatch[1])
  const headers = []
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const name = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim()
    if (HEADER_NAME_RE.test(name) && !CTRL_RE.test(value)) {
      headers.push([name, value])
    }
  }
  return { status, headers }
}

function buildLocalHttp1Request(h2Headers, isWebSocket, localHost, localPort) {
  const rawMethod = String(h2Headers[':method'] ?? 'GET').toUpperCase()
  const method = /^[A-Z]{3,16}$/.test(rawMethod) ? rawMethod : 'GET'
  const rawPath = String(h2Headers[':path'] ?? '/')
  const path = rawPath.startsWith('/') && !CTRL_RE.test(rawPath) && rawPath.length <= 2048 ? rawPath : '/'

  const headerLines = []
  const seenLower = new Set()
  const addHdr = (name, val) => {
    const low = name.toLowerCase()
    if (!HEADER_NAME_RE.test(name) || CTRL_RE.test(val)) return
    if (low === 'host' || low.startsWith('cf-cloudflared-')) return
    if (isWebSocket && (low === 'connection' || low === 'upgrade' || low === 'sec-websocket-version' || low === 'content-length')) return
    if (!isWebSocket && (low === 'connection' || low === 'keep-alive' || low === 'proxy-connection')) return
    seenLower.add(low)
    headerLines.push(`${name}: ${val}`)
  }

  for (const [k, v] of Object.entries(h2Headers)) {
    if (k.startsWith(':')) continue
    const vals = Array.isArray(v) ? v : [v]
    for (const item of vals) addHdr(k, String(item ?? ''))
  }
  const serialized = h2Headers[REQUEST_USER_HEADERS]
  if (typeof serialized === 'string' && serialized.length > 0) {
    for (const { name, value } of deserializeHeaders(serialized)) {
      if (!seenLower.has(name.toLowerCase())) addHdr(name, value)
    }
  }

  const lines = [`${method} ${path} HTTP/1.1`, `Host: ${localHost}:${localPort}`, ...headerLines]
  if (isWebSocket) {
    lines.push('Connection: Upgrade', 'Upgrade: websocket', 'Sec-WebSocket-Version: 13')
  } else {
    lines.push('Connection: close')
  }
  return Buffer.from(lines.join('\r\n') + '\r\n\r\n', 'latin1')
}

export function createNativeCloudflared({
  localPort,
  localHost = '127.0.0.1',
  apiUrl = QUICK_TUNNEL_API,
  fetchImpl = globalThis.fetch,
  discoverEdgeImpl = discoverEdge,
  connectTlsImpl = null,
  tlsServerName = EDGE_H2_SNI,
  tlsRejectUnauthorized = true,
  tlsOptions = null,
  allowLocalApi = false,
  allowLocalUrl = false,
  startupTimeoutMs = 20_000,
  registerTimeoutMs = 10_000,
  maxStreams = 128,
  userAgent = 'need-for-kassie-native/1.0',
  onExit,
} = {}) {
  if (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
    throw new RangeError('cfnative: valid localPort required')
  }
  if (localHost !== '127.0.0.1' && localHost !== '::1') {
    throw new RangeError('cfnative: localHost must be loopback')
  }

  const clientId = randomUUID()
  const streamCap = Number.isInteger(maxStreams) && maxStreams >= 1 && maxStreams <= 512 ? maxStreams : 128
  const startTimeout = Number.isInteger(startupTimeoutMs) && startupTimeoutMs >= 100 ? startupTimeoutMs : 20_000
  const regTimeout = Number.isInteger(registerTimeoutMs) && registerTimeoutMs >= 100 ? registerTimeoutMs : 10_000

  let status = 'off'
  let running = false
  let stopped = false
  let tunnelUrl = null
  let tunnelWssUrl = null
  let tunnelId = null
  let location = null
  let tlsSock = null
  let h2Session = null
  let controlStream = null
  let nextQuestionId = 2
  let proxiedStreams = 0
  let controlCallsHandled = 0
  let stopPromise = null
  const activeSockets = new Set()

  function bridgeProxyStream(stream, headers) {
    if (stopped || activeSockets.size >= streamCap) {
      try { stream.respond({ ':status': 503 }); stream.end('busy') } catch {}
      return
    }
    const upgradeHdr = String(headers[INTERNAL_UPGRADE_HEADER] ?? headers.upgrade ?? '').toLowerCase()
    let isWebSocket = upgradeHdr === WEBSOCKET_UPGRADE
    if (!isWebSocket && typeof headers[REQUEST_USER_HEADERS] === 'string') {
      for (const h of deserializeHeaders(headers[REQUEST_USER_HEADERS])) {
        if (h.name.toLowerCase() === 'upgrade' && h.value.toLowerCase() === WEBSOCKET_UPGRADE) {
          isWebSocket = true
          break
        }
      }
    }

    proxiedStreams++
    const localSock = net.createConnection({ host: localHost, port: localPort, allowHalfOpen: true })
    activeSockets.add(localSock)
    let headBuf = Buffer.alloc(0)
    let headParsed = false
    let chunkDecoder = null
    let localConnected = false
    let streamEnded = false
    let closed = false
    const pendingIn = []

    const teardown = ({ hardStream = true, hardLocal = true } = {}) => {
      if (closed) return
      closed = true
      pendingIn.length = 0
      activeSockets.delete(localSock)
      if (hardLocal) {
        try { localSock.destroy() } catch {}
      } else if (!localSock.destroyed) {
        try { if (!localSock.writableEnded) localSock.end() } catch {}
        const t = setTimeout(() => { try { localSock.destroy() } catch {} }, 250)
        t.unref?.()
      }
      if (!stream.destroyed) {
        if (hardStream) {
          try { stream.close() } catch {}
        } else if (!stream.writableEnded) {
          try { stream.end() } catch {}
        }
      }
    }

    stream.on('data', (chunk) => {
      if (closed) return
      if (localConnected && !localSock.destroyed && !localSock.writableEnded) localSock.write(chunk)
      else if (!localConnected && pendingIn.length < 64) pendingIn.push(Buffer.from(chunk))
    })
    stream.on('end', () => {
      streamEnded = true
      if (!closed && localConnected && !localSock.destroyed && !localSock.writableEnded) localSock.end()
    })

    localSock.once('connect', () => {
      if (closed) return
      localConnected = true
      const reqHead = buildLocalHttp1Request(headers, isWebSocket, localHost, localPort)
      localSock.write(reqHead)
      for (const c of pendingIn.splice(0)) {
        if (!closed && !localSock.destroyed && !localSock.writableEnded) localSock.write(c)
      }
      if (streamEnded && !localSock.destroyed && !localSock.writableEnded) localSock.end()
    })

    localSock.on('data', (chunk) => {
      if (closed || stream.destroyed) return
      if (headParsed) {
        if (chunkDecoder) {
          chunkDecoder.push(chunk)
        } else if (!stream.writableEnded) {
          try { stream.write(chunk) } catch { teardown() }
        }
        return
      }
      headBuf = headBuf.length ? Buffer.concat([headBuf, chunk]) : chunk
      const sep = headBuf.indexOf('\r\n\r\n')
      if (sep === -1) {
        if (headBuf.length > MAX_LOCAL_RESP_HEAD_BYTES) {
          try {
            if (!stream.writableEnded) {
              stream.respond({ ':status': 502, [RESPONSE_META_HEADER]: '{"origin":"cloudflared"}' })
              stream.end()
            }
          } catch {}
          teardown({ hardStream: false, hardLocal: true })
        }
        return
      }
      headParsed = true
      const parsed = parseHttp1Head(headBuf.subarray(0, sep))
      const remainder = headBuf.subarray(sep + 4)
      headBuf = Buffer.alloc(0)
      if (!parsed) {
        try {
          if (!stream.writableEnded) {
            stream.respond({ ':status': 502, [RESPONSE_META_HEADER]: '{"origin":"cloudflared"}' })
            stream.end()
          }
        } catch {}
        teardown({ hardStream: false, hardLocal: true })
        return
      }

      // RFC 9113 / Node http2 forbids :status 101; translate WebSocket 101 Switching Protocols
      // to HTTP/2 :status 200 carrying serialized response headers + Sec-WebSocket-Accept!
      const isSwitch = parsed.status === 101
      const isChunked = !isSwitch && parsed.headers.some(
        ([k, v]) => k.toLowerCase() === 'transfer-encoding' && /\bchunked\b/i.test(v),
      )
      const headersForSerialize = isSwitch
        ? parsed.headers
        : stripHopByHopHeaders(parsed.headers, { stripContentLength: isChunked })
      const h2Resp = { ':status': isSwitch ? 200 : parsed.status }
      for (const [k, v] of headersForSerialize) {
        const low = k.toLowerCase()
        if (HOP_BY_HOP_H2.has(low) || low.startsWith(':')) continue
        if (isSwitch && low === 'content-length') continue
        h2Resp[low] = v
      }
      const serializedResp = serializeHeaders(headersForSerialize)
      if (serializedResp) h2Resp[RESPONSE_USER_HEADERS] = serializedResp
      h2Resp[RESPONSE_META_HEADER] = '{"origin":"origin"}'
      if (isSwitch) h2Resp[INTERNAL_UPGRADE_HEADER] = WEBSOCKET_UPGRADE

      if (isChunked) {
        chunkDecoder = createChunkedDecoder({
          onData: (data) => {
            if (!closed && !stream.destroyed && !stream.writableEnded) {
              try { stream.write(data) } catch { teardown() }
            }
          },
          onEnd: () => {
            if (!closed && !stream.destroyed && !stream.writableEnded) {
              try { stream.end() } catch {}
            }
          },
          onError: () => teardown(),
        })
      }

      try {
        stream.respond(h2Resp)
        if (remainder.length > 0) {
          if (chunkDecoder) chunkDecoder.push(remainder)
          else if (!stream.writableEnded) stream.write(remainder)
        }
      } catch {
        teardown()
      }
    })

    localSock.on('end', () => {
      if (!closed && !stream.destroyed && !stream.writableEnded) {
        if (!headParsed) {
          try {
            stream.respond({ ':status': 502, [RESPONSE_META_HEADER]: '{"origin":"cloudflared"}' })
            stream.end()
          } catch {}
        } else {
          try { stream.end() } catch {}
        }
      }
      if ((!isWebSocket || streamEnded) && !localSock.destroyed && !localSock.writableEnded) {
        try { localSock.end() } catch {}
      }
    })
    localSock.on('close', () => {
      activeSockets.delete(localSock)
      if (!closed && !stream.destroyed && !stream.writableEnded) {
        if (!headParsed) {
          try {
            stream.respond({ ':status': 502, [RESPONSE_META_HEADER]: '{"origin":"cloudflared"}' })
            stream.end()
          } catch {}
        } else {
          // Graceful END_STREAM so any buffered WS close frames (e.g. 4403) flush cleanly instead of RST_STREAM.
          try { stream.end() } catch {}
        }
      }
    })
    localSock.on('error', () => {
      activeSockets.delete(localSock)
      if (!closed && !stream.destroyed && !stream.writableEnded) {
        if (!headParsed) {
          try {
            stream.respond({ ':status': 502, [RESPONSE_META_HEADER]: '{"origin":"cloudflared"}' })
            stream.end()
          } catch {}
        } else {
          try { stream.end() } catch {}
        }
      }
      teardown({ hardStream: false, hardLocal: true })
    })
    stream.on('close', () => {
      const abnormal = Boolean(stream.rstCode && stream.rstCode !== http2.constants.NGHTTP2_NO_ERROR)
      teardown({ hardStream: false, hardLocal: abnormal })
    })
    stream.on('error', () => teardown({ hardStream: true, hardLocal: true }))
  }

  function connectAndRegister(edge, prov) {
    return new Promise((resolveConn) => {
      let settled = false
      const done = (res) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolveConn(res)
      }

      const timer = setTimeout(() => {
        try { h2Session?.destroy?.() } catch {}
        try { tlsSock?.destroy?.() } catch {}
        done({ ok: false, reason: 'register-timeout', message: 'Edge registration timed out.' })
      }, Math.min(startTimeout, regTimeout))
      timer.unref?.()

      const extraTls = tlsOptions && typeof tlsOptions === 'object' ? tlsOptions : {}
      const tlsConnectOpts = {
        ...extraTls,
        host: edge.ip,
        port: edge.port,
        servername: extraTls.servername ?? tlsServerName,
        ALPNProtocols: extraTls.ALPNProtocols ?? ['h2'],
        minVersion: extraTls.minVersion ?? 'TLSv1.3',
        ca: extraTls.ca !== undefined ? extraTls.ca : DEFAULT_TLS_CAS,
        rejectUnauthorized: extraTls.rejectUnauthorized ?? tlsRejectUnauthorized,
      }

      let sock
      try {
        if (typeof connectTlsImpl === 'function') {
          sock = connectTlsImpl(tlsConnectOpts)
        } else {
          sock = tls.connect(tlsConnectOpts)
        }
      } catch (err) {
        return done({ ok: false, reason: 'tls-connect-error', message: String(err?.message ?? err) })
      }
      tlsSock = sock

      const onSecure = () => {
        if (stopped || settled) {
          try { sock.destroy() } catch {}
          return done({ ok: false, reason: 'stopped' })
        }
        let session
        try {
          session = http2.performServerHandshake(sock)
        } catch (err) {
          try { sock.destroy() } catch {}
          return done({ ok: false, reason: 'h2-handshake-failed', message: String(err?.message ?? err) })
        }
        h2Session = session

        session.on('error', (err) => {
          if (!settled) done({ ok: false, reason: 'h2-session-error', message: String(err?.message ?? err) })
        })
        session.on('close', () => {
          if (!settled) {
            done({ ok: false, reason: 'h2-session-closed', message: 'Edge HTTP/2 session closed before registration.' })
          } else if (running && !stopped) {
            running = false
            status = 'disconnected'
            try { onExit?.(0, 'h2-close') } catch {}
          }
        })

        session.on('stream', (stream, headers) => {
          if (stopped) {
            try { stream.close() } catch {}
            return
          }
          const upgrade = String(headers[INTERNAL_UPGRADE_HEADER] ?? '').toLowerCase()
          const path = String(headers[':path'] ?? '')
          if (!controlStream && (upgrade === CONTROL_STREAM_UPGRADE || path === '/control-stream')) {
            controlStream = stream
            try {
              stream.respond({ ':status': 200 })
            } catch (err) {
              return done({ ok: false, reason: 'control-stream-respond-failed', message: String(err?.message ?? err) })
            }

            const framer = createStreamFramer(
              (frameBuf) => {
                let decoded
                try { decoded = decodeRpcMessage(frameBuf) } catch { return }
                if (decoded.tag === MSG_RETURN && decoded.answerId === 1) {
                  try { stream.write(encodeFinish(1)) } catch {}
                  if (decoded.ok && decoded.details) {
                    location = decoded.details.locationName || 'EDGE'
                    return done({ ok: true, details: decoded.details })
                  }
                  const cause = decoded.error?.cause ?? decoded.exception?.reason ?? 'registration-rejected'
                  return done({ ok: false, reason: 'registration-rejected', message: cause, error: decoded.error })
                }
                if (decoded.tag === MSG_ABORT) {
                  return done({ ok: false, reason: 'rpc-abort', message: decoded.reason || 'edge aborted control stream' })
                }
                if (decoded.tag === MSG_CALL) {
                  // Politely reply Unimplemented to unknown edge-initiated RPCs so the edge keeps the control stream alive.
                  controlCallsHandled++
                  try { stream.write(encodeUnimplemented(MSG_CALL)) } catch {}
                }
              },
              {
                onError: (err) => {
                  if (!settled) done({ ok: false, reason: 'capnp-framing-error', message: String(err?.message ?? err) })
                },
              },
            )
            stream.on('data', (chunk) => framer.push(chunk))
            stream.on('close', () => {
              if (!settled) done({ ok: false, reason: 'control-stream-closed', message: 'Control stream closed before registration.' })
            })
            stream.on('error', (err) => {
              if (!settled) done({ ok: false, reason: 'control-stream-error', message: String(err?.message ?? err) })
            })

            // Send Cap'n Proto Bootstrap (question 0) + RegistrationServer.registerConnection (question 1)!
            try {
              stream.write(encodeBootstrap(0))
              stream.write(
                encodeRegisterConnectionCall({
                  questionId: 1,
                  bootstrapQuestionId: 0,
                  accountTag: prov.accountTag,
                  tunnelSecret: prov.secret,
                  tunnelId: prov.id,
                  connIndex: 0,
                  clientId,
                  features: ['serialized_headers'],
                  version: userAgent,
                }),
              )
            } catch (err) {
              done({ ok: false, reason: 'register-write-failed', message: String(err?.message ?? err) })
            }
            return
          }

          bridgeProxyStream(stream, headers)
        })
      }

      if (sock.authorized !== undefined && sock.encrypted && sock.readable && !sock.connecting) {
        queueMicrotask(onSecure)
      } else if (typeof connectTlsImpl === 'function' && !sock.connecting && sock.readable && !sock.encrypted) {
        queueMicrotask(onSecure)
      } else {
        sock.once('secureConnect', onSecure)
        if (typeof connectTlsImpl === 'function') {
          sock.once('connect', () => {
            if (!sock.encrypted) onSecure()
          })
        }
      }
      sock.once('error', (err) => {
        if (!settled) done({ ok: false, reason: 'tls-error', message: String(err?.message ?? err) })
      })
      sock.once('close', () => {
        if (!settled) done({ ok: false, reason: 'tls-closed', message: 'Edge TLS socket closed.' })
      })
    })
  }

  async function start() {
    if (running && tunnelUrl) {
      return { ok: true, url: tunnelUrl, wssUrl: tunnelWssUrl, tunnelId, location }
    }
    if (stopPromise) await stopPromise
    stopped = false
    status = 'starting'
    tunnelUrl = null
    tunnelWssUrl = null
    tunnelId = null
    location = null

    const prov = await provisionQuickTunnel({
      apiUrl,
      fetchImpl,
      timeoutMs: Math.min(startTimeout, 10_000),
      userAgent,
      allowLocalApi,
      allowLocalUrl,
    })
    if (!prov.ok || stopped) {
      status = stopped ? 'stopped' : 'failed'
      return stopped ? { ok: false, reason: 'stopped' } : prov
    }

    const edges = await discoverEdgeImpl()
    if (!Array.isArray(edges) || edges.length === 0 || stopped) {
      status = stopped ? 'stopped' : 'failed'
      return { ok: false, reason: stopped ? 'stopped' : 'edge-discovery-failed', message: 'Unable to discover Cloudflare edge endpoints.' }
    }

    let lastErr = { ok: false, reason: 'edge-connect-failed', message: 'Failed to connect to Cloudflare edge.' }
    for (const edge of edges.slice(0, 3)) {
      if (stopped) break
      const res = await connectAndRegister(edge, prov)
      if (res.ok && !stopped) {
        tunnelId = prov.id
        tunnelUrl = prov.url
        tunnelWssUrl = prov.url.startsWith('https://')
          ? 'wss://' + prov.url.slice('https://'.length) + '/nfk-p2p'
          : 'ws://' + prov.url.slice('http://'.length) + '/nfk-p2p'
        status = 'ready'
        running = true
        return { ok: true, url: tunnelUrl, wssUrl: tunnelWssUrl, tunnelId, location }
      }
      lastErr = res
      // Tear down failed edge socket before trying next edge address.
      controlStream = null
      try { h2Session?.destroy?.() } catch {}
      h2Session = null
      try { tlsSock?.destroy?.() } catch {}
      tlsSock = null
    }

    status = stopped ? 'stopped' : 'failed'
    running = false
    return stopped ? { ok: false, reason: 'stopped' } : lastErr
  }

  function stop() {
    if (stopPromise) return stopPromise
    stopPromise = (async () => {
      stopped = true
      running = false
      status = 'stopped'
      const cs = controlStream
      controlStream = null
      if (cs && !cs.destroyed && cs.writable) {
        await new Promise((resolveFlush) => {
          let done = false
          const finish = () => {
            if (done) return
            done = true
            clearTimeout(t)
            resolveFlush()
          }
          const t = setTimeout(finish, 150)
          t.unref?.()
          try {
            cs.end(
              encodeUnregisterConnectionCall({ questionId: nextQuestionId++, bootstrapQuestionId: 0 }),
              () => setTimeout(finish, 10).unref?.(),
            )
          } catch {
            finish()
          }
        })
      }
      for (const s of activeSockets) {
        try { s.destroy() } catch {}
      }
      activeSockets.clear()
      const sess = h2Session
      h2Session = null
      if (sess) {
        try { sess.close() } catch {}
        try { sess.destroy() } catch {}
      }
      const sock = tlsSock
      tlsSock = null
      if (sock) {
        try { sock.destroy() } catch {}
      }
      tunnelUrl = null
      tunnelWssUrl = null
      stopPromise = null
    })()
    return stopPromise
  }

  function stats() {
    return {
      engine: 'native',
      status,
      running,
      url: tunnelUrl,
      wssUrl: tunnelWssUrl,
      tunnelId,
      location,
      activeStreams: activeSockets.size,
      proxiedStreams,
      controlCallsHandled,
    }
  }

  return {
    get url() { return tunnelUrl },
    get wssUrl() { return tunnelWssUrl },
    get tunnelId() { return tunnelId },
    get location() { return location },
    get status() { return status },
    get running() { return running },
    start,
    stop,
    stats,
  }
}
