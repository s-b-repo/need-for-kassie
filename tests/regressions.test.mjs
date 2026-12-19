// Faults the 2026-12-19 code audit found in the gameplay modules, each pinned so it stays fixed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createStops } from '../public/stops.js'
import { createDamage } from '../public/carDamage.js'
import { createGun, struck, incoming, rayHit, TOUGH_HITS } from '../public/gunplay.js'
import { createTakedowns } from '../public/takedowns.js'
import { createReputation } from '../public/reputation.js'
import { breathTest, isOpen, BREATH_LIMIT } from '../public/venues.js'

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646

test('the officer who smells dagga turns up when there is dagga in the car', () => {
  const kinds = new Set(), random = seeded(3)
  const stops = createStops({ random })
  for (let i = 0; i < 400000 && !kinds.has('smoker'); i++) {
    const k = stops.frame(0.5, { speed: 15, hour: 22, day: 5, date: 28, heat: 0, has: (id) => id === 'dagga' })
    if (k) kinds.add(k)
  }
  assert.ok(kinds.has('smoker'), [...kinds].join(' '))
})

test('a round through the side glass breaks it; bulletproof glass holds', () => {
  for (const [glass, broken] of [[0, true], [1, true], [2, false]]) {
    const wear = createDamage()
    wear.hit({ zone: 'left', at: 0, harm: 0.012, glass, round: true })
    assert.equal(wear.effects(0).windows.left, broken, 'glass ' + glass)
  }
  const wear = createDamage()
  wear.hit({ zone: 'left', at: 0, harm: 0.012, glass: 0 })
  assert.equal(wear.effects(0).windows.left, false, 'a light knock without a round leaves it')
})

test('enemy fire through the glass says so, so the host can break the window', () => {
  const car = { x: 0, z: 0, h: 0, length: 4.4, width: 1.8 }
  let glassHits = 0
  for (let i = 0; i < 200; i++)
    for (const b of incoming({ x: 20, z: 0, rate: 3 }, car, 0.1, { random: seeded(i + 1), glass: 0 })) if (b.round) glassHits++
  assert.ok(glassHits > 0)
})

test('a workshop mending a little each frame refits the glass in the end', () => {
  const wear = createDamage()
  wear.hit({ zone: 'right', at: 0, harm: 0.012, glass: 0, round: true })
  assert.equal(wear.effects(0).windows.right, true)
  for (let i = 0; i < 2000; i++) wear.repair(0.0002)
  assert.equal(wear.effects(0).windows.right, false)
})

test('a peer state with no position cannot claim a hit', () => {
  const car = { x: 0, z: 0, h: 0, length: 4.4, width: 1.8 }
  assert.deepEqual(struck({ pvp: true, shots: [0, 1, 2, 3] }, car, { me: { pvp: true } }), [])
  assert.equal(rayHit(NaN, 0, 0, { x: 0, z: 0, h: 0, length: 4, width: 2 }), null)
})

test('one bad frame does not break the gun', () => {
  const gun = createGun({ random: seeded(5) })
  gun.give()
  gun.frame(undefined)
  gun.frame(NaN)
  const far = { id: 'far', x: 0, z: -500, h: 0, length: 4.5, width: 1.8, kind: 'traffic' }
  const r = gun.fire({ x: 0, z: 0, aim: Math.PI / 2, targets: [far], random: seeded(9) })
  assert.ok(Number.isFinite(r.aimed))
  assert.equal(r.hit, null, 'a target 500 m away and 90 degrees off is not hit')
})

test('tough tyres take three times the hits of a normal one', () => {
  for (const [tyres, need] of [['normal', 2], ['tough', TOUGH_HITS]]) {
    const gun = createGun({ random: seeded(11) })
    gun.give()
    const random = seeded(tyres === 'tough' ? 21 : 22)
    const car = { id: 'c', x: 0, z: -12, h: Math.PI / 2, length: 6.2, width: 2.2, kind: 'van', tyres }
    const hits = [0, 0, 0, 0]
    let flat = null
    for (let i = 0; i < 4000 && !flat; i++) {
      gun.frame(1)
      if (!gun.mag) gun.buyAmmo({ cash: 1e9, spend: () => true }), gun.reload(), gun.frame(5)
      const r = gun.fire({ x: 0, z: 0, aim: (random() - 0.5) * 0.5, targets: [car], random })
      if (r.hit?.wheel !== undefined && r.hit.part === 'tyre') hits[r.hit.wheel]++
      if (r.hit?.flat) flat = r.hit.wheel
    }
    assert.notEqual(flat, null, tyres + ': a flat in the end')
    assert.equal(hits[flat], need, tyres + ': ' + hits)
  }
})

test('a takedown save that is not numbers starts from zero', () => {
  for (const bad of ['{"total":"abc","best":-5}', '{"total":null}', 'nonsense']) {
    const s = memory()
    s.setItem('need-for-kassie:takedowns:1', bad)
    const t = createTakedowns(s)
    t.wrecked({ kind: 'patrol', byPlayer: true, stars: 2 })
    assert.ok(Number.isFinite(t.state.total) && t.state.total >= 0, bad + ' -> ' + t.state.total)
  }
})

test('buying something else leaves a switched-off scanner off', () => {
  const s = memory()
  s.setItem('need-for-kassie:street:1', JSON.stringify({ score: 1e7, owned: ['scanner'], on: false }))
  const street = createReputation(s)
  assert.equal(street.owns('scanner'), true)
  assert.equal(street.scanner, false)
  const other = street.market.find((g) => g.id !== 'scanner' && !g.owned)
  assert.equal(street.buy(other.id, { spend: () => true }).ok, true)
  assert.equal(street.scanner, false)
})

test('the breathalyser never says over when the reading shown equals the limit', () => {
  for (let bac = 0.03; bac < 0.08; bac += 0.0005) {
    const r = breathTest(bac, { random: () => 0.5 })
    if (r.over) assert.ok(r.reading > r.limit, r.text)
    assert.ok(!(r.over && r.reading.toFixed(2) === r.limit.toFixed(2)), r.text)
  }
  assert.equal(BREATH_LIMIT.blood, 0.24)
  assert.equal(BREATH_LIMIT.professional, 0.1)
})

test('opening hours take any day number', () => {
  assert.doesNotThrow(() => isOpen('tavern', 21, 5.5))
  assert.doesNotThrow(() => isOpen('tavern', 21, NaN))
  assert.equal(isOpen('tavern', 21, 5.5), isOpen('tavern', 21, 5))
})
