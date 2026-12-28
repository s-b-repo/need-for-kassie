// Tests for public/streetvoice.js and public/streetvoicelife.js (Two-Way Street Language).
import test from 'node:test'
import assert from 'node:assert/strict'
import { DOUBLE_HOOT_WINDOW, GUARD_TIP, GUARD_SHIELD_SECONDS, createStreetVoice, findNearTaxi, reactToScene, revReaction } from '../public/streetvoice.js'
import { createStreetVoiceLife } from '../public/streetvoicelife.js'
import { createPrompts } from '../public/prompts.js'

test('streetvoice: double-hoot detection, taxi finder, scene reactions, and rev reactions work deterministically', () => {
  const v = createStreetVoice({ random: () => 0.3 })
  assert.equal(v.noteHoot().double, false)
  v.frame(0.2)
  v.frame(0.15)
  const h2 = v.noteHoot()
  assert.equal(h2.double, true)
  assert.equal(h2.canTaxiSalute, true)
  v.recordTaxiSalute()
  assert.equal(v.stats.taxiSalutes, 1)

  // Waiting longer than DOUBLE_HOOT_WINDOW does not trigger double-hoot.
  for (let i = 0; i < 6; i++) v.frame(0.25)
  assert.equal(v.noteHoot().double, false)

  // Taxi finder picks minibus taxi (kind === 2) on same deck only.
  const traffic = { n: 3, kind: [0, 2, 2], state: [0, 0, 0], x: [5, 10, 4], y: [0, 0, 9], z: [-5, -8, -4] }
  const found = findNearTaxi({ x: 0, y: 0, z: 0, h: 0 }, traffic, 28)
  assert.equal(found?.idx, 1)

  // Scene reactions give viral multiplier on dancers & offer on braai.
  const dance = reactToScene({ id: 'amapiano-challenge', kind: 'amapiano-challenge' }, 'brights', { night: 0.8, random: () => 0.2 })
  assert.equal(dance.boostFilm, 2.0)
  const braai = reactToScene({ id: 'pavement-braai', kind: 'pavement-braai' }, 'hoot', { random: () => 0.2 })
  assert.equal(braai.offer?.kind, 'braai-wors')
  const preacher = reactToScene({ id: 'street-preacher', kind: 'street-preacher' }, 'hoot', { carName: 'Kasi Box 325', random: () => 0.1 })
  assert.ok(preacher.line.includes('Kasi Box 325'))

  // Rev reaction varies by walker figure.
  assert.equal(revReaction('youth', { random: () => 0.1 }).pose, 'film')
  assert.equal(revReaction('gogo', { random: () => 0.1 }).pose, 'fold')
})

test('streetvoice: car guard tip activates 5-min anti-hijack shield and intel pin', () => {
  const v = createStreetVoice({ random: () => 0.5 })
  assert.equal(v.guarded(10, 20), false)
  assert.equal(v.tipGuard({ x: 10, z: 20, cash: 5 }).ok, false)
  const res = v.tipGuard({ x: 10, z: 20, cash: 100, intelTarget: { x: 200, z: -50, label: 'KSS trap' } })
  assert.equal(res.ok, true)
  assert.equal(res.cost, GUARD_TIP)
  assert.equal(res.shieldSeconds, GUARD_SHIELD_SECONDS)
  assert.equal(v.guarded(40, 20), true)
  assert.equal(v.guarded(400, 20), false)
  assert.equal(v.intel?.label, 'KSS trap')
})

test('streetvoicelife: plugin handles double-hoot taxi salute, scene poke boost, and G-key car guard tip', () => {
  let cash = 200, boosted = 0, guardSaid = ''
  const deeds = [], said = []
  const prompts = createPrompts({ now: () => 0 })
  const guard = { o: { id: 'car-guard' }, p: { x: 4, z: 0 }, x: 4, z: 0, d: 4, say: (t) => { guardSaid = t } }
  const h = {
    car: { x: 0, y: 0, z: 0, h: 0, speed: 0 },
    build: { vehicle: 1, glow: 2 },
    FLEET: [{ name: 'Vaya 16' }, { name: 'Spaza GT' }],
    wallet: { get cash() { return cash } },
    charge: (n) => { if (cash < n) return false; cash -= n; return true },
    traffic: { n: 1, kind: [2], state: [0], x: [8], y: [0], z: [-6] },
    moments: { poke: () => ({ id: 'amapiano-challenge', title: 'TikTok dance challenge', kind: 'amapiano-challenge', cast: [{ act: 0 }], boost: (m) => { boosted = m } }) },
    oddballs: { nearGuard: () => guard },
    robots: { asking: null },
    streetTalk: { say() {} },
    traps: { state: 'set', unit: { x: 150, z: -120 } },
    prompts,
    money: (n) => 'R' + n,
    random: () => 0.3,
    say: (t) => said.push(t),
    showCallout() {},
    deeds: { add: (k) => deeds.push(k) },
    chase: { heat: 0 },
  }
  const life = createStreetVoiceLife(h)
  life.heard('hoot')
  life.frame(0.3)
  life.heard('hoot')
  assert.ok(boosted >= 1.6)
  assert.ok(deeds.includes('taxi-salute'))
  assert.ok(said.some((s) => /Taxi hoots back/i.test(s)))

  // Pressing G beside the car guard tips R20, guards the block, and drops an intel mark.
  assert.equal(life.key({ code: 'KeyG' }), true)
  assert.equal(cash, 180)
  assert.equal(life.guarded(0, 0), true)
  assert.ok(guardSaid.length > 0)
  assert.equal(life.marks().length, 1)
  life.dispose()
})

test('streetmoments.poke and oddballs.nearGuard additive helpers locate nearby cast & guards cleanly', async () => {
  const THREE = await import('../public/three.module.min.js')
  const { City } = await import('../public/roam.js')
  const { createWalkers } = await import('../public/walkers.js')
  const { createMoments } = await import('../public/streetmoments.js')
  const { createOddballs } = await import('../public/oddballs.js')
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [[45, 0, 0, 1, -1, [1500, 780, 3500, 780, 3500, 850, 1500, 850]]] })
  const scene = new THREE.Scene()
  const walkers = createWalkers({ scene, city, ground: () => 0, random: () => 0.4, capacity: 30, shadows: false })
  const moments = createMoments({ scene, city, ground: () => 0, random: () => 0.4, walkers, layer: null, say() {}, pay() {}, cue() {} })
  const oddballs = createOddballs({ scene, city, walkers, random: () => 0.4 })
  const m = moments.spawn('amapiano-challenge', 250, -100)
  assert.ok(m)
  const car = { x: m.x + 2, z: -98, vx: 0, vz: 0, h: 0 }
  walkers.hold(moments.frame(0.1, { car, hour: 12, wet: 0, busy: false, quiet: false }))
  walkers.update(0.1, car, [], 0)
  const poked = moments.poke(car, 'brights')
  assert.equal(poked?.id, 'amapiano-challenge')
  assert.ok(poked.cast.length >= 2)
  poked.boost(2)
  const guard = oddballs.spawn('car-guard', 240, -100)
  assert.ok(guard)
  const g = oddballs.nearGuard({ x: guard.p.x + 3, z: guard.p.z }, 20)
  assert.ok(g && g.p === guard.p)
  moments.dispose()
  oddballs.dispose()
})
