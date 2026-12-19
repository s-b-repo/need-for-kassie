// Signed peer records: what players tell each other about themselves and pass on about others (peer
// exchange, as BitTorrent's PEX does). A record is signed by the player it describes, so whoever relays
// it can neither forge nor alter it; a newer `seq` replaces an older one; a record expires after `ttl`.
//
//   const signed = makeRecord(me, { addrs: ['203.0.113.7:41000'], world, relay: true, compat, players: 3 })
//   const rec = checkRecord(signed, { compat })   // null unless sound, fresh, correctly signed and worked
//   const book = new Book(); book.add(signed); book.pick(20, (r) => r.relay)
//
// The record also carries its author's proof of work, so passing on fake players costs the faker.
import { sign, verify, powOk } from './identity.mjs'
import { usable } from './addr.mjs'

export const MAX_TTL = 3600, MAX_PLAYERS = 70 // a world holds this many players, this one included
const HEX64 = /^[0-9a-f]{64}$/, HEX16 = /^[0-9a-f]{16}$/, COMPAT = /^[\w.:-]{1,48}$/

// One fixed field order, so signer and checker hash the same bytes.
const body = (r) => JSON.stringify([1, r.id, r.pow, r.seq, r.at, r.ttl, r.addrs, r.world, r.relay, r.compat, r.players])

export function makeRecord(me, { addrs = [], world = null, relay = false, compat, players = 0, seq = Date.now(), ttl = 600, now = Date.now } = {}) {
  const r = { id: me.id, pow: me.pow.toString('hex'), seq, at: now(), ttl, addrs: addrs.slice(0, 4), world, relay: !!relay, compat, players }
  return { r, s: sign(me, Buffer.from(body(r))).toString('base64') }
}

export function checkRecord(signed, { compat, now = Date.now, lan = false, difficulty } = {}) {
  try {
    const r = signed?.r
    if (!r || typeof signed.s !== 'string' || signed.s.length !== 88) return null
    if (!HEX64.test(r.id) || !HEX16.test(r.pow) || !Number.isSafeInteger(r.seq) || r.seq < 0 || !Number.isSafeInteger(r.at)) return null
    if (!Number.isInteger(r.ttl) || r.ttl < 10 || r.ttl > MAX_TTL || !Array.isArray(r.addrs) || r.addrs.length > 4) return null
    if (r.world !== null && !(typeof r.world === 'string' && HEX16.test(r.world))) return null
    if (typeof r.relay !== 'boolean' || typeof r.compat !== 'string' || !COMPAT.test(r.compat) || (compat && r.compat !== compat)) return null
    if (!Number.isInteger(r.players) || r.players < 0 || r.players > MAX_PLAYERS) return null
    if (r.at > now() + 120e3 || r.at + r.ttl * 1000 < now()) return null
    for (const a of r.addrs) {
      const m = typeof a === 'string' && /^(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})$/.exec(a)
      if (!m || !usable(m[1], +m[2], lan)) return null
    }
    const pub = Buffer.from(r.id, 'hex')
    if (!powOk(pub, Buffer.from(r.pow, 'hex'), difficulty)) return null
    if (!verify(pub, Buffer.from(body(r)), Buffer.from(signed.s, 'base64'))) return null
    return { id: r.id, seq: r.seq, at: r.at, ttl: r.ttl, addrs: [...r.addrs], world: r.world, relay: r.relay, compat: r.compat, players: r.players }
  } catch { return null }
}

// What we know of other players: their latest checked records, bounded and expiring.
export class Book {
  constructor({ compat, lan = false, now = Date.now, max = 2000, difficulty } = {}) {
    Object.assign(this, { compat, lan, now, max, difficulty })
    this.recs = new Map() // id -> { rec, signed, rtt }
    this.banned = new Map() // id -> until
  }
  add(signed) {
    const rec = checkRecord(signed, this)
    if (!rec || (this.banned.get(rec.id) ?? 0) > this.now()) return null
    const old = this.recs.get(rec.id)
    if (old && old.rec.seq >= rec.seq) return null
    if (!old && this.recs.size >= this.max) this.prune(true)
    this.recs.set(rec.id, { rec, signed, rtt: old?.rtt ?? null })
    return rec
  }
  get(id) { return this.recs.get(id)?.rec ?? null }
  signed(id) { return this.recs.get(id)?.signed ?? null }
  rtt(id, ms) { const e = this.recs.get(id); if (e && Number.isFinite(ms)) e.rtt = e.rtt == null ? ms : e.rtt * 0.7 + ms * 0.3; return e?.rtt ?? null }
  ban(id, ms) { this.banned.set(id, this.now() + ms); this.recs.delete(id) }
  isBanned(id) { return (this.banned.get(id) ?? 0) > this.now() }
  prune(force = false) {
    for (const [id, e] of this.recs) if (e.rec.at + e.rec.ttl * 1000 < this.now()) this.recs.delete(id)
    if (force && this.recs.size >= this.max) this.recs.delete([...this.recs].sort((a, b) => a[1].rec.at - b[1].rec.at)[0][0])
  }
  pick(n, filter = () => true) {
    this.prune()
    return [...this.recs.values()].filter((e) => filter(e.rec)).sort(() => Math.random() - 0.5).slice(0, n)
  }
}
