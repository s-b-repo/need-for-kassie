// Tests for public/spinshow.js and public/spinshowlife.js (Kasi Spinning Ring & Crowd Hype).
import test from 'node:test'
import assert from 'node:assert/strict'
import { SPIN_PITCHES, TIERS, SPINNER_VEHICLES, SAFE_RING_MIN, SAFE_RING_MAX, createSpinShow, nearestPitch, ringSpots, tierOf } from '../public/spinshow.js'
import { createSpinShowLife } from '../public/spinshowlife.js'

test('spinshow: tight donuts climb 4 tiers, bank tips cleanly, and void immediately on spectator hit', () => {
  const show = createSpinShow({ random: () => 0.3, rating: 'clean' })
  const car = { x: 100, z: -200, speed: 7, yawRate: 2.2, slip: 0.65, handbrake: true, vehicle: 17, atPitch: SPIN_PITCHES[0], boombox: true, shine: true, underglow: true, night: 0.8 }
  const seen = []
  for (let i = 0; i < 60; i++) seen.push(...show.frame(0.2, car))
  assert.ok(seen.some((n) => n.type === 'start'))
  assert.ok(seen.some((n) => n.type === 'tier' && n.tier === 1))
  assert.ok(seen.some((n) => n.type === 'tier' && n.tier >= 3))
  assert.ok(seen.some((n) => n.type === 'donut'))
  assert.ok(show.state.tips > 400)
  // Clean rating never emits mild lines.
  for (const n of seen) if (n.type === 'cheer') assert.ok(!/MOER/i.test(n.line), n.line)

  // Clean exit by idling banks tips.
  const banked = []
  for (let i = 0; i < 30; i++) banked.push(...show.frame(0.2, { x: 100, z: -200, speed: 0, yawRate: 0, slip: 0 }))
  const b = banked.find((n) => n.type === 'bank')
  assert.ok(b && b.cash >= 250)
  assert.equal(show.state.active, false)

  // Starting another show and hitting a spectator immediately voids tips.
  for (let i = 0; i < 20; i++) show.frame(0.2, car)
  assert.equal(show.state.active, true)
  const v = show.hitSpectator()
  assert.equal(v[0]?.type, 'void')
  assert.equal(show.state.active, false)
  assert.equal(show.state.tips, 0)
})

test('spinshow: revpop, car-dance, and external h.spinning state feed hype and KSS noise escalates at Tier 3+', () => {
  const show = createSpinShow({ random: () => 0.5 })
  const base = { x: 0, z: 0, speed: 0, yawRate: 0, slip: 0, vehicle: 13 }
  show.poke('revpop', base)
  show.poke('car-dance', base)
  assert.equal(show.state.active, true)
  assert.ok(show.state.tricks.includes('flame') && show.state.tricks.includes('dance'))

  // Sustained spinning at Tier 3+ triggers noise-warn then noise-alert.
  const events = []
  const spinCtx = { x: 0, z: 0, speed: 6, yawRate: 2.1, slip: 0.7, spinning: { active: true, intensity: 1.5 }, vehicle: 17 }
  for (let i = 0; i < 130; i++) events.push(...show.frame(0.2, spinCtx))
  assert.ok(events.some((e) => e.type === 'noise-warn'))
  assert.ok(events.some((e) => e.type === 'noise-alert'))
})

test('spinshow: ringSpots stay within safe 10.5-13.8 m radius and spinner bonuses/pitches check out', () => {
  assert.equal(SPIN_PITCHES.length, 6)
  assert.deepEqual(SPINNER_VEHICLES, [13, 17])
  assert.equal(tierOf(200).tier, 4)
  assert.equal(TIERS[4].title, 'Gusheshe Legend')
  const spots = ringSpots({ x: 50, z: -50 }, 12, { seed: 0.4 })
  assert.equal(spots.length, 12)
  for (const s of spots) {
    const d = Math.hypot(s.x - 50, s.z + 50)
    assert.ok(d >= SAFE_RING_MIN - 0.01 && d <= SAFE_RING_MAX + 0.01, String(d))
  }
  const near = nearestPitch([{ id: 'a', x: 10, z: 0 }, { id: 'b', x: 200, z: 0 }], 0, 0, 50)
  assert.equal(near?.id, 'a')
})

test('spinshowlife: plugin hooks cleanly into host without DOM or Three', () => {
  const paid = [], raised = [], deeds = []
  const h = {
    car: { x: 0, z: 0, h: 0, speed: 6, w: 2.3, slip: 0.7, handbrake: true, rpm: 0.8 },
    build: { vehicle: 17, glow: 2 },
    city: { inBuilding: () => false, inWater: () => false },
    proj: { world: (lat, lon) => [lon * 100, lat * 100] },
    random: () => 0.4,
    money: (n) => 'R' + n,
    say() {}, showCallout() {}, cue() {},
    pay: (n, l) => paid.push([n, l]),
    raiseChase: (n) => raised.push(n),
    deeds: { add: (k) => deeds.push(k), top() {} },
    walkers: { people: [], scare() {} },
    features: { get: () => null },
    chase: { heat: 0 },
  }
  const life = createSpinShowLife(h)
  life.heard('revpop')
  life.heard('car-dance')
  for (let i = 0; i < 25; i++) life.frame(0.2)
  assert.equal(life.active, true)
  assert.ok(life.people().length === 1)
  assert.ok(life.people()[0].cast.length >= 6)
  assert.ok(life.find('spin').length > 0)
  // Drive away cleanly -> tips banked.
  h.car.speed = 0; h.car.w = 0; h.car.slip = 0; h.car.handbrake = false; h.car.x = 60
  life.frame(0.2)
  assert.equal(life.active, false)
  assert.ok(paid.length === 1 && paid[0][0] >= 250)
  assert.ok(deeds.includes('spin-showoff'))
  life.dispose()
})
