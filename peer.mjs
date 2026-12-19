import tls from 'node:tls'
import { isIPv4 } from 'node:net'
import { execFileSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'
import { randomBytes, X509Certificate, timingSafeEqual } from 'node:crypto'
import { valid, stock, tracks } from './public/model.js'

const versionTag = 'NFK1'
const course = (index) => Number.isInteger(index) && index >= 0 && index < tracks.length
export const policy = {
  minVersion: 'TLSv1.3',
  maxVersion: 'TLSv1.3',
  ecdhCurve: 'X25519MLKEM768',
  ciphers: 'TLS_AES_256_GCM_SHA384',
}
const pin = (cert) => new X509Certificate(cert).fingerprint256.replaceAll(':', '')
const equal = (a, b) =>
  typeof a === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b))
function identity() {
  const pem = execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-nodes',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:P-256',
      '-subj',
      '/CN=Need for Kassie',
      '-days',
      '1',
      '-keyout',
      '-',
      '-out',
      '-',
    ],
    // A bounded wait: a stuck openssl would otherwise block the whole server forever. The throw
    // is caught by command(), which reports a pairing error instead.
    { encoding: 'ascii', stdio: ['ignore', 'pipe', 'pipe'], timeout: 15000 },
  )
  const split = pem.indexOf('-----BEGIN CERTIFICATE')
  return { key: pem.slice(0, split), cert: pem.slice(split) }
}
export function addresses() {
  const ips = new Set()
  try {
    for (const n of Object.values(networkInterfaces()).flat())
      if (n.family === 'IPv4' && !n.internal) ips.add(n.address)
  } catch {
    // Interface enumeration can be restricted even when loopback is usable.
  }
  return [...ips, '127.0.0.1']
}
function build(b) {
  if (!valid(b)) throw Error()
  return Object.fromEntries(Object.keys(stock).map((k) => [k, b[k]]))
}
function state(m, track, previous) {
  const ok = (x, a, b) => Number.isFinite(x) && x >= a && x <= b
  const length = tracks[track].length
  if (
    !ok(m.x, -8, 8) ||
    !ok(m.z, previous?.z ?? 0, length) ||
    !ok(m.v, 0, 110) ||
    !ok(m.time, previous?.time ?? 0, 7200) ||
    (m.fire !== undefined && typeof m.fire !== 'boolean') ||
    (m.done !== undefined && typeof m.done !== 'boolean') ||
    !!m.done !== (m.z === length) ||
    previous?.done
  )
    throw Error('Invalid race snapshot')
  return { type: 'state', x: m.x, z: m.z, v: m.v, time: m.time, fire: !!m.fire, done: !!m.done }
}
const write = (s, m) => s.write(JSON.stringify(m) + '\n')
export class Peer {
  constructor(emit) {
    this.emit = emit
    this.pending = new Set()
  }
  stop(error) {
    clearTimeout(this.expiry)
    clearInterval(this.pulse)
    this.server?.close()
    this.server = null
    this.socket = null
    for (const s of this.pending) s.destroy()
    this.pending.clear()
    this.started = false
    this.sent = null
    this.pingAt = null
    this.remote = null
    if (error) this.emit({ type: 'error', error })
  }
  command(m) {
    try {
      if (m.type === 'stop') return this.stop()
      if (m.type === 'state') {
        // A snapshot is checked against the one before it, so a car can never be wound back.
        // One that fails the check is dropped: a race in progress is not ended over one message.
        try {
          const ok = state(m, this.track, this.sent)
          this.sent = ok
          if (this.socket && this.started && (this.socket.writableLength < 2048 || ok.done)) write(this.socket, ok)
        } catch {}
        return
      }
      // A race paused or resumed by this driver: passed on, and the other side decides whether to honour it.
      if (m.type === 'pause') {
        if (this.socket && this.started && typeof m.on === 'boolean') write(this.socket, { type: 'pause', on: m.on })
        return
      }
      if (!['host', 'join'].includes(m.type)) return
      this.stop()
      this.build = build(m.build)
      this.host = m.type === 'host'
      this.expiry = setTimeout(() => this.stop('Invite timed out. Create a new one.'), 180000)
      if (this.host) this.listen(m)
      else this.connect(m.invite)
    } catch {
      this.stop('Unable to pair. Check invite, OpenSSL and Node version.')
    }
  }
  listen(m) {
    if (!course(m.track) || !addresses().includes(m.ip)) throw Error()
    this.track = m.track
    const keys = identity(),
      secret = randomBytes(32).toString('hex')
    const srv = (this.server = tls.createServer({ ...keys, ...policy, handshakeTimeout: 5000 }, (s) => {
      if (this.server !== srv || this.socket) return s.destroy()
      this.watch(s, (first) => {
        if (this.server !== srv || first.type !== 'join' || !equal(first.secret, secret) || this.socket)
          throw Error()
        this.activate(s, first.build)
        write(s, { type: 'welcome', build: this.build, track: this.track })
        this.ping()
        this.pulse = setInterval(() => this.ping(), 1500)
      })
    }))
    srv.maxConnections = 8
    srv.on('error', () => {
      if (this.server === srv) this.stop('Could not listen on that address.')
    })
    srv.listen(0, m.ip, () => {
      if (this.server !== srv) return srv.close()
      this.emit({
        type: 'invite',
        invite: [versionTag, m.ip, srv.address().port, pin(keys.cert), secret].join('/'),
      })
    })
  }
  connect(code) {
    const [version, host, port, expected, secret, ...extra] = code.trim().split('/')
    if (
      extra.length ||
      version !== versionTag ||
      !isIPv4(host) ||
      !/^\d{1,5}$/.test(port) ||
      +port < 1 ||
      +port > 65535 ||
      !/^([A-F0-9]{64})$/.test(expected) ||
      !/^[a-f0-9]{64}$/.test(secret)
    )
      throw Error()
    // Fresh self-signed identity. Verify its exact DER fingerprint before releasing any data.
    const s = tls.connect({ ...policy, host, port: +port, rejectUnauthorized: false }, () => {
      try {
        if (!this.pending.has(s)) return s.destroy()
        if (s.getEphemeralKeyInfo()?.name !== policy.ecdhCurve)
          return this.stop('Required hybrid group unavailable.')
        if (!equal(pin(s.getPeerCertificate().raw), expected))
          return this.stop('Host fingerprint mismatch. Invite rejected.')
        write(s, { type: 'join', secret, build: this.build })
      } catch {
        s.destroy()
      }
    })
    this.watch(s, (first) => {
      if (first.type !== 'welcome' || !course(first.track)) throw Error()
      this.track = first.track
      this.activate(s, first.build)
    })
  }
  activate(s, b) {
    const other = build(b)
    clearTimeout(this.expiry)
    this.socket = s
    this.server?.close()
    this.server = null
    for (const p of this.pending) if (p !== s) p.destroy()
    this.emit({ type: 'paired', other, track: this.track })
  }
  // The ping's own clock. this.sent is the last race state sent, which the next one is checked against;
  // sharing it once stopped the pings after the first state and could send a NaN round trip.
  ping() {
    // Never attribute a delayed pong to a newer ping.
    if (this.pingAt != null) {
      if (performance.now() - this.pingAt > 8000) this.stop('Peer timed out.')
      return
    }
    this.pingAt = performance.now()
    write(this.socket, { type: 'ping' })
  }
  receive(m) {
    const s = this.socket
    if (!this.host && m.type === 'ping') return write(s, { type: 'pong' })
    if (this.host && m.type === 'pong' && this.pingAt != null) {
      const rtt = Math.round(performance.now() - this.pingAt)
      this.pingAt = null
      this.emit({ type: 'latency', rtt })
      write(s, { type: 'latency', rtt })
      if (!this.started) {
        this.started = true
        this.emit({ type: 'start', delay: 3600 })
        write(s, { type: 'start', delay: 3600 - Math.min(rtt / 2, 600) })
      }
    } else if (!this.host && m.type === 'latency' && Number.isFinite(m.rtt))
      this.emit({ type: 'latency', rtt: m.rtt })
    else if (
      !this.host &&
      !this.started &&
      m.type === 'start' &&
      m.delay >= 3000 &&
      m.delay <= 3600 &&
      Number.isFinite(m.delay)
    ) {
      this.started = true
      this.emit({ type: 'start', delay: m.delay })
    } else if (this.started && m.type === 'pause' && typeof m.on === 'boolean') {
      this.emit({ type: 'pause', on: m.on })
    } else if (this.started && m.type === 'state') {
      this.remote = state(m, this.track, this.remote)
      this.emit(this.remote)
    } else throw Error()
  }
  watch(s, first) {
    this.pending.add(s)
    s.setNoDelay(true)
    s.setTimeout(8000, () => s.destroy())
    s.on('error', () => {})
    s.on('close', () => {
      if (this.pending.delete(s) && (this.socket === s || !this.host))
        this.stop(this.socket ? 'Peer disconnected.' : 'Connection failed. Check address and invite.')
    })
    let buffer = '',
      count = 0,
      epoch = Date.now()
    s.setEncoding('utf8')
    s.on('data', (data) => {
      if (!this.pending.has(s) || s.destroyed) return
      try {
        buffer += data
        let i
        while ((i = buffer.indexOf('\n')) !== -1) {
          if (Date.now() - epoch > 1000) {
            count = 0
            epoch = Date.now()
          }
          if (i > 1024 || ++count > 150) throw Error()
          const m = JSON.parse(buffer.slice(0, i))
          buffer = buffer.slice(i + 1)
          if (first) {
            first(m)
            first = null
          } else if (this.socket === s) this.receive(m)
        }
        if (buffer.length > 1024) throw Error()
      } catch {
        s.destroy()
      }
    })
  }
}
