// Tests for public/kerbservice.js and public/kerbservicelife.js (Drive-Up Car Wash & Bazaars).
import test from 'node:test'
import assert from 'node:assert/strict'
import { WASH_SECONDS, SHINE_DURATION, OUDH_DURATION, createKerbService, menuFor } from '../public/kerbservice.js'
import { createKerbServiceLife } from '../public/kerbservicelife.js'
import { createPrompts } from '../public/prompts.js'

test('kerbservice: live 4s car wash scrubs dirt to 0, activates Showroom Shine, and aborts cleanly if car leaves', () => {
  const svc = createKerbService({ random: () => 0.4 })
  assert.equal(svc.shine, 0)
  assert.equal(svc.dirtMultiplier, 1)
  const start = svc.startWash({ x: 10, z: 20, dirt: 0.8 })
  assert.equal(start.ok, true)
  const evs = []
  for (let i = 0; i < 22; i++) evs.push(...svc.frame(0.2, { x: 10, z: 20 }))
  const sprays = evs.filter((e) => e.type === 'wash-spray')
  assert.ok(sprays.length >= 6)
  assert.ok(sprays.at(-1).dirt < sprays[0].dirt)
  assert.ok(evs.some((e) => e.type === 'wash-banter'))
  const done = evs.find((e) => e.type === 'wash-done')
  assert.ok(done && done.dirt === 0 && done.shineSeconds === SHINE_DURATION)
  assert.ok(svc.shine > 0.99)
  assert.equal(svc.dirtMultiplier, 0.35)

  // Driving away mid-wash cancels with partial clean.
  svc.startWash({ x: 0, z: 0, dirt: 0.9 })
  for (let i = 0; i < 8; i++) svc.frame(0.2, { x: 0, z: 0 })
  const left = svc.frame(0.1, { x: 25, z: 0 })
  assert.equal(left[0]?.type, 'wash-left')
  assert.ok(left[0].dirt > 0.4 && left[0].dirt < 0.7)
  assert.equal(svc.active, null)
})

test('kerbservice: Bazaar food/sweets/attar menus price accurately and enforce order cooldown', () => {
  const svc = createKerbService({ random: () => 0.2 })
  const food = { source: 'shop', kind: 'food', name: 'BUNNY & ROTI' }
  const m = menuFor(food)
  assert.equal(m.title, 'BUNNY & ROTI')
  assert.equal(m.options.length, 2)

  const poor = svc.order(food, 'bazaar-bunny', { cash: 10 })
  assert.equal(poor.ok, false)
  const ok = svc.order(food, 'bazaar-bunny', { cash: 200 })
  assert.equal(ok.ok, true)
  assert.equal(ok.cost, 55)
  assert.ok(ok.effects.boost > 0.4 && ok.effects.sober > 0.3)

  // Immediate repeat blocked by cooldown; advancing clock clears it.
  assert.equal(svc.order(food, 'bazaar-samoosa', { cash: 200 }).ok, false)
  for (let i = 0; i < 80; i++) svc.frame(0.25)
  const attar = svc.order({ source: 'shop', kind: 'attar', name: 'OUDH & ATTAR' }, 'bazaar-oudh', { cash: 200 })
  assert.equal(attar.ok, true)
  assert.equal(attar.effects.oudh, OUDH_DURATION)
  assert.ok(svc.oudh > 0.95)
})

test('kerbservicelife: hooting near a bazaar or wash opens non-blocking prompt, runs live wash, and exports minimap marks', () => {
  let dirt = 0.75, cash = 500
  const prompts = createPrompts({ now: () => 0 })
  const deeds = []
  const stand = { kind: 'wash', x: 5, z: 0 }
  const shop = { kind: 'food', x: 100, z: 0, d: 100, name: 'BUNNY & ROTI', sub: 'HALAAL' }
  const h = {
    car: { x: 0, z: 0, h: 0, speed: 0, tank: 0.2 },
    build: { vehicle: 1 },
    wallet: { get cash() { return cash } },
    charge: (n) => { if (cash < n) return false; cash -= n; return true },
    setCarDirty: (v) => { dirt = v },
    mesh: { userData: { dirt: () => dirt } },
    traders: {
      live: new Map([['t1', { stands: [stand], shops: [shop] }]]),
      near: () => stand,
      nearShop: () => null,
    },
    prompts,
    money: (n) => 'R' + n,
    random: () => 0.5,
    say() {}, showCallout() {}, cue() {},
    deeds: { add: (k) => deeds.push(k) },
    chase: { heat: 0 },
  }
  const life = createKerbServiceLife(h)
  assert.equal(life.marks().length, 2)
  life.heard('hoot')
  assert.equal(prompts.asking, true)
  assert.equal(prompts.answer(0), true) // pick Full foam wash
  assert.ok(life.active)
  assert.equal(life.people().length, 1)
  for (let i = 0; i < Math.ceil(WASH_SECONDS / 0.2) + 2; i++) life.frame(0.2)
  assert.equal(dirt, 0)
  assert.ok(life.shine > 0.9)
  assert.ok(deeds.includes('kerb-wash'))
  assert.equal(life.people().length, 0)
  life.dispose()
})

test('traders.nearShop locates loaded bazaar shops by kind and distance', async () => {
  const THREE = await import('../public/three.module.min.js')
  const { createTraders } = await import('../public/traders.js')
  const traders = createTraders({ scene: new THREE.Scene(), world: (lat, lon) => [lon * 1000, lat * 1000] })
  traders.live.set('mockTile', {
    shops: [
      { kind: 'food', x: 10, z: 5, nx: 0, nz: 1, board: 0, seed: 1 },
      { kind: 'attar', x: 40, z: 5, nx: 0, nz: 1, board: 0, seed: 2 },
    ],
    stands: [], lights: [], blocks: [], group: new THREE.Group(),
  })
  const near = traders.nearShop(12, 6, 15, ['food', 'sweets'])
  assert.equal(near?.kind, 'food')
  assert.equal(near?.name, 'BUNNY & ROTI')
  assert.equal(traders.nearShop(12, 6, 15, ['attar']), null)
  traders.live.clear()
  traders.dispose()
})
