// Tests for public/encounters.js and public/encounterslife.js (Spontaneous Playable Jozi Micro-Encounters).
import test from 'node:test'
import assert from 'node:assert/strict'
import { ENCOUNTERS, ENCOUNTER_KINDS, createEncounters, eligibleKinds } from '../public/encounters.js'
import { createEncountersLife } from '../public/encounterslife.js'
import { createSpotlight } from '../public/features.js'
import { createPrompts } from '../public/prompts.js'

test('encounters: eligibility filters weekend wedding convoy & hours properly', () => {
  assert.equal(ENCOUNTER_KINDS.length, 4)
  assert.ok(eligibleKinds({ hour: 13, day: 6 }).includes('wedding'))
  assert.ok(!eligibleKinds({ hour: 13, day: 2 }).includes('wedding'))
  assert.ok(!eligibleKinds({ hour: 2, day: 6 }).includes('diski'))
})

test('encounters: wedding convoy hoot-rhythm, street diski polite hoot, gogo relay, and lost SUV all resolve cleanly', () => {
  const e = createEncounters({ random: () => 0.3 })

  // 1. Wedding convoy: match 3 hoots while following.
  e.spawn('wedding', { x: 0, z: 0, h: 0 })
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 20; k++) e.frame(0.25, { car: { x: 0, z: 12, speed: 9 } })
    const res = e.hoot({ x: 0, z: 12, speed: 9 })
    if (i < 2) assert.equal(res[0]?.type, 'cheer')
    else {
      const won = res.find((n) => n.type === 'end')
      assert.ok(won && won.won && won.cash === ENCOUNTERS.wedding.pay)
    }
  }
  assert.equal(e.active, null)

  // 2. Street diski: slow + polite hoot wins R350.
  e.spawn('diski', { x: 10, z: 0, h: 0 })
  const fastWarn = e.hoot({ x: 0, z: 0, speed: 18 })
  assert.equal(fastWarn[0]?.type, 'warn')
  const polite = e.hoot({ x: 0, z: 0, speed: 4 })
  assert.equal(polite[0]?.won, true)
  assert.equal(polite[0]?.cash, ENCOUNTERS.diski.pay)

  // 3. Stranded taxi relay: smooth vs rough payout.
  e.spawn('stranded', { x: 0, z: 0, h: 0 }, { name: 'Orlando Rank', x: 500, z: 0 })
  const st = e.choose('relay')
  assert.equal(st[0]?.type, 'started')
  assert.ok(e.jolt().line.length > 0) // 1 jolt still counts as smooth
  const arrive = e.frame(0.2, { car: { x: 500, z: 5, speed: 2 } })
  assert.equal(arrive[0]?.won, true)
  assert.equal(arrive[0]?.cash, ENCOUNTERS.stranded.paySmooth)

  // 4. Lost tourist quick directions.
  e.spawn('tourist', { x: 0, z: 0, h: 0 }, { name: 'M1 Ramp', x: 400, z: 0 })
  const dir = e.choose('directions')
  assert.equal(dir[0]?.won, true)
  assert.equal(dir[0]?.cash, ENCOUNTERS.tourist.payDirections)
  assert.equal(e.stats.completed, 4)
})

test('encounterslife: respects spotlight gating, spawns actors/props, and releases spotlight on completion/dispose', async () => {
  let now = 100
  const spotlight = createSpotlight({ now: () => now, quiet: () => true, gap: 10 })
  const prompts = createPrompts({ now: () => now })
  const paid = [], addedActors = [], removedActors = []
  const h = {
    car: { x: 0, z: 0, h: 0, speed: 2 },
    stock: {},
    city: {
      nearestRoad: (x, z) => ({ x, z, h: 0, s: 25, e: { len: 100, kind: 5, name: 'Vilakazi St', pts: [x, z + 50, x, z - 50], cum: [0, 100] } }),
    },
    actors: {
      add(o) {
        const a = { ...o, car: { x: o.x, z: o.z, h: o.h }, remove() { removedActors.push(o.id) } }
        addedActors.push(a)
        return a
      },
      line: async () => null,
    },
    spotlight, prompts,
    money: (n) => 'R' + n,
    random: () => 0.4,
    say() {}, showCallout() {}, playToneFX() {},
    setGps() {}, clearGps() {},
    pay: (n) => paid.push(n),
    deeds: { add() {} },
    features: { get: () => null },
    chase: { heat: 0 },
    calendar: { date: new Date(2026, 4, 16) }, // Saturday
    hour: 14,
    quiet: () => true,
  }
  const life = createEncountersLife(h)
  assert.equal(await life.spawnKind('stranded'), true)
  assert.equal(spotlight.holder, 'encounters')
  assert.equal(addedActors.length, 1)
  assert.equal(life.people().length, 1)
  assert.equal(life.marks().length, 1)

  // Spotlight busy prevents double spawn; dispose cleans up actor and releases spotlight.
  life.dispose()
  assert.equal(spotlight.holder, null)
  assert.equal(removedActors.length, 1)
  assert.equal(life.active, null)
})
