// A player's mesh identity: an Ed25519 key pair, its 32-byte public key as the player id, and a proof of
// work bound to that key. The work (DIFFICULTY leading zero bits of SHA-256, about a second once per
// install) makes minting thousands of fake players to flood a world slow, while checking it costs one hash.
//
//   const me = loadIdentity(file) ?? saveIdentity(file, createIdentity())
//   const sig = sign(me, bytes); verify(me.pub, bytes, sig)
//   powOk(pub, nonce)
//
// The private key is saved PKCS#8 in a 0600 file outside the game folder (mesh.mjs picks
// ~/.config/need-for-kassie/mesh-identity.json); it never leaves the machine.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign as edSign, verify as edVerify } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs'
import { dirname } from 'node:path'

export const DIFFICULTY = 18

const zeros = (h) => { let n = 0; for (const b of h) { if (b === 0) { n += 8; continue } n += Math.clz32(b) - 24; break } return n }
const work = (pub, nonce) => createHash('sha256').update('nfk-mesh-pow-1').update(pub).update(nonce).digest()
export const powOk = (pub, nonce, difficulty = DIFFICULTY) => Buffer.isBuffer(pub) && pub.length === 32 && Buffer.isBuffer(nonce) && nonce.length === 8 && zeros(work(pub, nonce)) >= difficulty
export function findPow(pub, difficulty = DIFFICULTY) {
  const nonce = randomBytes(8)
  for (let i = 0; ; i++) {
    nonce.writeUInt32BE(i >>> 0, 4)
    if (i > 0xffffffff) nonce.writeUInt32BE((nonce.readUInt32BE(0) + 1) >>> 0, 0)
    if (zeros(work(pub, nonce)) >= difficulty) return Buffer.from(nonce)
  }
}

export const rawPublic = (key) => Buffer.from(key.export({ format: 'jwk' }).x, 'base64url')
export const publicFromRaw = (raw) => createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(raw).toString('base64url') }, format: 'jwk' })

export function createIdentity({ difficulty = DIFFICULTY } = {}) {
  const { privateKey } = generateKeyPairSync('ed25519')
  const pub = rawPublic(createPublicKey(privateKey))
  return { key: privateKey, pub, id: pub.toString('hex'), pow: findPow(pub, difficulty), difficulty }
}
export function sign(me, data) { return edSign(null, data, me.key) }
export function verify(pub, data, sig) {
  try { return Buffer.isBuffer(sig) && sig.length === 64 && edVerify(null, data, publicFromRaw(pub), sig) } catch { return false }
}

export function saveIdentity(file, me) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const body = JSON.stringify({ v: 1, key: me.key.export({ format: 'der', type: 'pkcs8' }).toString('base64'), pow: me.pow.toString('hex'), difficulty: me.difficulty })
  writeFileSync(file, body, { mode: 0o600 })
  try { chmodSync(file, 0o600) } catch {}
  return me
}
export function loadIdentity(file) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'))
    const key = createPrivateKey({ key: Buffer.from(j.key, 'base64'), format: 'der', type: 'pkcs8' })
    const pub = rawPublic(createPublicKey(key)), pow = Buffer.from(j.pow, 'hex')
    if (key.asymmetricKeyType !== 'ed25519' || !powOk(pub, pow, j.difficulty ?? DIFFICULTY)) return null
    return { key, pub, id: pub.toString('hex'), pow, difficulty: j.difficulty ?? DIFFICULTY }
  } catch { return null }
}
