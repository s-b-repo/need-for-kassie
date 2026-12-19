// Addresses: what a stranger may point us at. A peer record or DHT reply naming a private, loopback,
// link-local, multicast or reserved address is ignored (unless the mesh runs in LAN mode), so nobody
// can use the mesh to make a player's machine send packets into their own home network.
import { isIPv4 } from 'node:net'

const RESERVED = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
].map(([a, bits]) => [toInt(a), bits])

function toInt(ip) { return ip.split('.').reduce((n, o) => n * 256 + Number(o), 0) }

export function isPublic(ip) {
  if (!isIPv4(ip)) return false
  const n = toInt(ip)
  return !RESERVED.some(([base, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(base / 2 ** (32 - bits)))
}
export const usable = (ip, port, lan) => isIPv4(ip) && Number.isInteger(port) && port > 0 && port < 65536 && (lan || isPublic(ip))

// Compact forms from BEP 5: 6 bytes a peer (IPv4 + port), 26 bytes a node (20-byte id first).
export function packPeer(ip, port) {
  const b = Buffer.alloc(6)
  ip.split('.').forEach((o, k) => (b[k] = Number(o)))
  b.writeUInt16BE(port, 4)
  return b
}
export const unpackPeer = (b, at = 0) => ({ host: `${b[at]}.${b[at + 1]}.${b[at + 2]}.${b[at + 3]}`, port: b.readUInt16BE(at + 4) })
export function packNodes(nodes) { return Buffer.concat(nodes.map((n) => Buffer.concat([n.id, packPeer(n.host, n.port)]))) }
export function unpackNodes(b) {
  const out = []
  if (!Buffer.isBuffer(b) || b.length % 26) return out
  for (let at = 0; at < b.length; at += 26) out.push({ id: Buffer.from(b.subarray(at, at + 20)), ...unpackPeer(b, at + 20) })
  return out
}
export const key = (host, port) => host + ':' + port
