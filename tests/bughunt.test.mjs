// Bugs found by reading the whole game (December 2026), each with the behaviour that was wrong.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { coats, COAT } from '../public/carPaint.js'
import { createAccounts } from '../public/accounts.js'
import { STOCK } from '../public/nightlife.js'
import { ITEMS } from '../public/inventory.js'
import { feel } from '../public/trip.js'
import { court } from '../public/saga.js'
import { Mesh } from '../net/mesh.mjs'
import { MeshPeer } from '../net/bridge.mjs'

const source = (name) => readFileSync(new URL('../public/' + name, import.meta.url), 'utf8')

test('near-black trim is not taken for window glass', () => {
  // cars3d.js TRIM #141922 and SCREEN #171e24, linear.
  const trim = [0.0070, 0.0097, 0.0160], screen = [0.0086, 0.0130, 0.0176]
  const rows = [trim, screen]
  let coat = null
  const colour = { count: 2, getX: (i) => rows[i][0], getY: (i) => rows[i][1], getZ: (i) => rows[i][2] }
  coats({ attributes: { color: colour }, setAttribute: (k, a) => { coat = a.array } }, null, [screen])
  assert.equal(coat[0], Math.fround(COAT.trim))
  assert.equal(coat[1], Math.fround(COAT.glass))
})

test('a full disk loses nothing in the move to profiles, and a failed save says so', () => {
  const data = new Map([['need-for-kassie:wallet:1', 'x'.repeat(50)]])
  let full = true
  const raw = {
    get length() { return data.size }, key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null, removeItem: (k) => data.delete(k),
    setItem(k, v) { if (full) throw new Error('QuotaExceededError'); data.set(k, v) },
  }
  const accounts = createAccounts(raw)
  accounts.activeId()
  assert.equal(data.get('need-for-kassie:wallet:1'), 'x'.repeat(50), 'the only copy is kept')
  const mine = accounts.storageFor('p1')
  assert.throws(() => mine.setItem('need-for-kassie:wallet:1', '{}'))
  full = false
  mine.setItem('need-for-kassie:wallet:1', '{}')
  assert.equal(mine.getItem('need-for-kassie:wallet:1'), '{}')
})

test('shops sell nothing whose effect the game does not have', () => {
  const sold = Object.values(STOCK).flat(), answers = ['world.js', 'handylife.js', 'kss.js'].map(source).join('\n')
  for (const id of sold) if (ITEMS[id].use?.event) assert.match(answers, new RegExp("ev(ent)? [!=]== '" + ITEMS[id].use.event + "'"), id)
  // The numbers a hoodie, a burner phone, dagga and mushrooms change are read by world.js.
  const f = feel([])
  const world = source('world.js')
  for (const k of ['cool', 'seen', 'hustle', 'radar']) { assert.ok(k in f); assert.ok(world.includes('nightOut?.feel.' + k), k) }
})

test('the first story race is raided, so the court branch can be reached', () => {
  assert.equal(court.raid, 2)
  assert.match(source('story.js'), /base\.id===court\.from\?court\.raid:0/)
})

test('word of a reset reaches far members at once, and survives a state skipped by the rate limit', () => {
  const sent = []
  const far = { world: { members: new Set(['a']) }, now: () => 1000, where: new Map([['a', { x: 9000, z: 0 }]]), sentAt: new Map([['a', 990]]), to: (id, m) => { sent.push(m.u); return true } }
  Mesh.prototype.send.call(far, { x: 0, z: 0 })
  assert.equal(sent.length, 0, 'an ordinary state waits its turn')
  Mesh.prototype.send.call(far, { x: 0, z: 0, recover: true })
  assert.equal(sent.length, 1)

  const out = []
  const peer = new MeshPeer(() => {})
  peer.mesh = { world: {}, send: (u) => out.push(u) }
  const u = { x: 1, y: 0, z: 1, h: 0, vx: 0, vz: 0 }
  peer.last = Date.now()
  peer.state({ ...u, recover: true })
  assert.equal(out.length, 0)
  peer.last = 0
  peer.state(u)
  assert.equal(out[0].recover, true)
  peer.last = 0
  peer.state(u)
  assert.equal(out[1].recover, undefined, 'told once')
})

test('world.js: purse by course, one supply run at a time, headings in degrees, the paper stays open', () => {
  const world = source('world.js')
  assert.match(world, /basePurse\(route\)/)
  assert.match(world, /racePay\(job\.terms, place,/, 'on the terms it was started on, not on the leg being driven')
  assert.match(source('empireLife.js'), /if \(f\.supplyActive\) return [^\n]+\n\s+if \(f\.boostLeft > 0\) return /, 'the pages of the business moved there')
  assert.match(world, /arrive\(z\.x - fx \* 45, z\.z - fz \* 45, \(z\.heading \* 180\) \/ PI\)/)
  assert.match(world, /if \(shown\) return\n/)
  assert.ok(!world.includes('car.x = start.x; car.z = start.z'), 'the shared start is travelled to, not teleported to')
})
