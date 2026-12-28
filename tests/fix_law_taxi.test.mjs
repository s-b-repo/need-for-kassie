// Regression tests for Group 3 (Law, Court, KSS, Gantries, Taxi) verified bugs #7 through #15.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Proxy stub for DOM/canvas calls inside Three.js / UI helpers in Node tests (same pattern as gantrylife.test.mjs).
const anything = () => {
  const f = function () {}
  const p = new Proxy(f, {
    get: (t, k) => (k === Symbol.toPrimitive ? () => 1 : k === 'then' ? undefined : k in t && typeof t[k] !== 'function' ? t[k] : p),
    set: (t, k, v) => { if (!['name', 'length', 'prototype'].includes(String(k))) t[k] = v; return true },
    apply: () => p,
  })
  return p
}
globalThis.document ??= { createElement: anything, createElementNS: anything }

const THREE = await import('../public/three.module.min.js')
const { createInvestigation, KEY: INV_KEY, FRIENDS } = await import('../public/investigation.js')
const { createCaseLife } = await import('../public/caselife.js')
const { createOfficers } = await import('../public/officers.js')
const { createManhunt, RESPRAY } = await import('../public/manhunt.js')
const { createCourtLife } = await import('../public/courtlife.js')
const { createFaces, FACES, KEY: FACES_KEY } = await import('../public/kssfaces.js')
const { createGantryLife } = await import('../public/gantrylife.js')
const { createLicence } = await import('../public/cameras.js')
const { createFleetLife } = await import('../public/taxifleetlife.js')
const { FLEET_KEY, COSTS } = await import('../public/taxifleet.js')
const { createSeats } = await import('../public/taxiseats.js')
const { createTaxiWork, TAXI } = await import('../public/taxiwork.js')
const { createFeud } = await import('../public/taxifeud.js')
const { createTaxi, cleanRanks, SEATS, TAXI_KEY } = await import('../public/taxi.js')
const { stayAway, dayOf } = await import('../public/taxiassoc.js')
const { buildCar } = await import('../public/cars3d.js')
const { HOUR } = await import('../public/worldclock.js')

const store = (seed = {}) => {
  const m = new Map(Object.entries(seed))
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
const seeded = (s = 7) => () => ((s = (s * 16807) % 2147483647) / 2147483647)

// Minimal mock DOM node that tracks text content / children for inspecting court booking panels.
function domEl(tag = 'div', cls = '', text = '') {
  const node = {
    tag, className: cls, textContent: text, hidden: true, disabled: false, dataset: {}, style: {}, children: [],
    append(...kids) { for (const k of kids) if (k != null) this.children.push(k) },
    prepend(...kids) { this.children.unshift(...kids.filter((k) => k != null)) },
    after() {}, remove() {}, setAttribute() {},
    text() { return [this.textContent, ...this.children.map((c) => (typeof c === 'string' ? c : c.text?.() ?? ''))].filter(Boolean).join(' ') },
  }
  return node
}
const domButton = (label, fn, cls = '') => { const b = domEl('button', cls, label); b.onclick = fn; return b }

// ---- Bug #7: heard('busted') vs noted('busted') in caselife, courtlife, officers, manhunt ---------------------------

test('#7 caselife + courtlife: bribe/sting during dawn raid does not wipe raid or leak raided flag onto later 1-star arrest', () => {
  const s = store({ [INV_KEY]: JSON.stringify({ file: 99, turned: 'Lucky', raid: true, gone: FRIENDS.filter((f) => f !== 'Lucky') }) })
  const inv = createInvestigation(s, { random: seeded(9) })
  const features = new Map()
  const said = []
  const h = {
    storage: s, random: seeded(3), mission: null, trial: false, low: false, running: true, paused: false, travelling: false,
    hour: 3, now: 0, night: 1, job: null, bust: null, wreck: 0, cutting: false, borrowed: false, online: { active: false },
    calendar: { day: 1, weekday: 2, get total() { return this.day * 24 + h.hour } },
    car: { x: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, speed: 0, damage: 0 },
    chase: { heat: 0, units: [], wrecks: [], seen: false },
    build: { vehicle: 1, paint: 1 }, stock: {}, F: {},
    FLEET: [{ name: 'Vaya 16' }, { name: 'Hatch' }, { name: 'GT' }],
    wallet: { cash: 50000, price: (i) => [40000, 90000, 500000][i] ?? 100000 },
    cars: () => [{ vehicle: 0 }, { vehicle: 1 }],
    plate: () => 'AB 12 CD GP', guns: { gun: { owned: true } },
    docket: { level: 1, shootings: 0, title: 'Known', ease: () => ({ gone: 0, down: false }) },
    stage: { rating: 1 }, nets: { list: [] }, NET: {},
    cases: { inv, text() {} },
    city: { nearestRoad: (x, z) => ({ x, z, h: 0, e: { width: 8 } }), surface: () => ({ y: 0 }), blocked: () => false },
    actors: { add: (o) => ({ car: o, remove() {} }) },
    scene: { add() {}, remove() {} }, root: { append() {} }, renderer: {}, camera: null, ground: () => 0, proj: { world: () => [9e6, 9e6] },
    el: domEl, button: domButton, chip: (a, b) => domEl('span', '', a + ':' + b), money: (n) => 'R' + n, clockOf: () => '09:00',
    $: () => ({ hidden: true }),
    say: (t) => said.push(t), schedule: (fn) => fn(), showCallout() {}, cue() {}, passTime() {}, closePanel() {}, leave() {},
    panel() {}, setGps() {}, clearGps() {}, goal() {}, filed() {}, noted() {}, fine: (n) => n, owe: () => 0, charge: () => true,
    changeCar() { return true }, deeds: { add() {}, count: () => 1 }, quiet: () => !h.job && !h.chase.heat, suburbAt: () => ['Soweto'],
    raiseChase(n) { h.chase.heat = Math.max(h.chase.heat, n) },
    features: { get: (id) => features.get(id) ?? null, run() {}, tune: (w, v) => v },
  }

  const caseLife = createCaseLife(h)
  const courtLife = createCourtLife(h)
  features.set('case', caseLife)
  features.set('court', courtLife)

  // Advance clock to 05:00 so dawn raid begins.
  for (let t = 0; t < 2 * HOUR + 2; t += 0.5) {
    h.now += 0.5; h.hour += 0.5 / HOUR
    if (h.hour >= 24) { h.hour -= 24; h.calendar.day++ }
    caseLife.frame(0.5)
  }
  assert.equal(caseLife.raid, 'on')

  // Simulate pulled-over + cooldrink bribe / sting / wrongTicket: world.js emits heard('busted'), NEVER caught/noted('busted').
  caseLife.heard?.('busted')
  assert.equal(caseLife.raid, 'on', 'heard(busted) must not prematurely end the raid')

  // Player breaks through the cordon and escapes cleanly (e.g. after a sting or bribe outside cordon).
  h.car.x = 500
  caseLife.frame(0.5)
  h.chase.heat = 0
  caseLife.frame(0.5)
  assert.equal(caseLife.raid, 'none')

  // Later unrelated 1-star arrest must NOT inherit a leaked raid flag (1 star stays a roadside fine).
  assert.equal(courtLife.caught({ peak: 1 }), false)
  assert.equal(courtLife.court.booked, null)

  // Now simulate a REAL arrest during a dawn raid: pulledOver() runs caught() FIRST, then noted('busted').
  const s2 = store({ [INV_KEY]: JSON.stringify({ file: 99, turned: 'Lucky', raid: true, gone: FRIENDS.filter((f) => f !== 'Lucky') }) })
  h.storage = s2
  h.cases.inv = createInvestigation(s2, { random: seeded(9) })
  h.hour = 3; h.calendar.day = 5; h.car.x = 0; h.chase.heat = 0
  const case2 = createCaseLife(h)
  const court2 = createCourtLife(h)
  features.set('case', case2)
  features.set('court', court2)
  for (let t = 0; t < 2 * HOUR + 2; t += 0.5) {
    h.now += 0.5; h.hour += 0.5 / HOUR
    if (h.hour >= 24) { h.hour -= 24; h.calendar.day++ }
    case2.frame(0.5)
  }
  assert.equal(case2.raid, 'on')
  // Real arrest in pulledOver(): caught() reads case.raid === 'on', then noted('busted') closes the raid.
  assert.equal(court2.caught({ peak: 2 }), true, 'dawn raid books even below 3 stars')
  assert.equal(court2.court.booked.raid, true)
  case2.noted('busted')
  assert.equal(case2.raid, 'none')
  court2.court.settle('bail', h.calendar.total)
  // Subsequent 1-star arrest must NOT be flagged as a raid.
  assert.equal(court2.caught({ peak: 1 }), false)
})

test('#7 officers: bribe/sting (heard busted only) does not credit officer win; noted busted credits it', () => {
  const s = store()
  const book = Object.fromEntries(FACES.map((f) => [f.id, { leaveUntil: 40 }]))
  book.nkuna = {}
  s.setItem(FACES_KEY, JSON.stringify(book))
  const unit = { kind: 'patrol', role: 0, car: { x: 10, z: 0 } }
  const said = []
  const h = {
    storage: s, mission: null, random: seeded(1),
    calendar: { total: 10, weekday: 1, day: 0 },
    car: { x: 0, z: 0 },
    chase: { heat: 3, seen: true, units: [unit], wrecks: [] },
    el: domEl, say: (t) => said.push(t), features: { get: () => null },
  }
  const off = createOfficers(h)
  off.frame(0.3)
  assert.equal(off.faces.now?.face.id, 'nkuna')

  // Bribe / sting / wrongTicket only runs heard('busted'), not noted('busted').
  assert.equal(off.heard, undefined)
  assert.equal(off.faces.list(10)[0].wins, 0)

  // Real arrest runs noted('busted') while chase.units is still populated.
  off.noted('busted')
  assert.equal(off.faces.list(10)[0].wins, 1)
  assert.equal(off.faces.list(10)[0].owes, true)
  assert.ok(said.some((t) => /Handbrake Nkuna/.test(t)))
})

test('#7 & #8 manhunt: APB survives heard(busted) and clears on noted(busted); respray cancels on car borrow or vehicle swap', () => {
  const s = store()
  const said = []
  let charged = 0
  const h = {
    storage: s, mission: null, random: seeded(2),
    calendar: { total: 20, weekday: 1, day: 0 },
    night: 0, blackout: false, weather: null, env: null, job: null, bust: null, wreck: 0, borrowed: false,
    car: { x: 0, z: 0, h: 0, speed: 0, dark: false, hidden: false },
    chase: { heat: 4, seen: false, unseen: 5, units: [], search: null },
    build: { vehicle: 1, paint: 2 },
    controls: { plateProv: 'GP', plateText: 'KASSIE' },
    plates: { plate: 'KX 24 FT GP', on: false, left: 0, strikes: 0 },
    wallet: { cash: 50000 },
    fame: { scanner: false }, streetMult: { mult: 1 },
    city: { blocked: () => false },
    el: domEl, $: () => domEl('div'), money: (n) => 'R' + n,
    setHidden() {}, setText() {}, setCls() {},
    deeds: { add() {}, count: () => 1 },
    features: { tune: (w, v) => v },
    patrolNear: () => false, raiseChase() {}, pay() {},
    charge(n) { charged += n; return true },
    say: (t) => said.push(t), sayNow: (t) => said.push(t),
  }
  const mh = createManhunt(h)

  // Seed an active APB description.
  mh.wanted.put({ vehicle: 1, paint: 2, plate: 'KX 24 FT GP' }, 20)
  assert.ok(mh.description.length > 0)

  // Bug #7: heard('busted') (before bribe/sting resolution) must NOT erase APB.
  mh.heard('busted')
  assert.ok(mh.description.length > 0, 'APB stays active if player bribes or triggers sting')

  // Real arrest emits noted('busted'), which erases the APB.
  mh.noted('busted')
  assert.equal(mh.description, '')

  // Put search into 'search' state for Bug #8 respray tests.
  mh.search.step(0.1, true, false, h.car, h.chase)
  for (let i = 0; i < 30; i++) mh.search.step(0.1, false, false, h.car, h.chase)
  assert.equal(mh.search.state, 'search')

  // Bug #8a: respray refused if already in a borrowed car.
  let applied = 0
  h.borrowed = true
  mh.respray(5, () => applied++)
  for (let i = 0; i < 10; i++) mh.frame(1)
  assert.equal(applied, 0)
  assert.equal(charged, 0)
  h.borrowed = false

  // Bug #8b: respray started on vehicle 1, then swapped to vehicle 2 mid-countdown -> cancels without charging or applying.
  mh.respray(5, () => applied++)
  mh.frame(2)
  h.build.vehicle = 2
  mh.frame(1)
  for (let i = 0; i < 10; i++) mh.frame(1)
  assert.equal(applied, 0)
  assert.equal(charged, 0)
  assert.ok(said.some((t) => /another car/.test(t)))

  // Bug #8c: respray started on vehicle 2, then player borrows a car mid-countdown -> cancels without charging or applying.
  mh.respray(6, () => applied++)
  mh.frame(2)
  h.borrowed = true
  mh.frame(1)
  for (let i = 0; i < 10; i++) mh.frame(1)
  assert.equal(applied, 0)
  assert.equal(charged, 0)
  h.borrowed = false

  // Bug #8d: normal respray staying in same owned vehicle completes after RESPRAY.seconds.
  mh.respray(6, () => applied++)
  for (let i = 0; i < RESPRAY.seconds + 1; i++) mh.frame(1)
  assert.equal(applied, 1)
  assert.equal(charged, RESPRAY.price)
})

// ---- Bug #9: kssfaces.js inverted `|| unit.gone` check -------------------------------------------------------------

test('#9 kssfaces: unit marked gone releases officer, reverts Hendricks block perk, and re-seats in replacement unit', () => {
  const s = store()
  const book = Object.fromEntries(FACES.map((f) => [f.id, { leaveUntil: 40 }]))
  book.hendricks = {}
  s.setItem(FACES_KEY, JSON.stringify(book))
  const faces = createFaces(s, { random: seeded(1) })
  const u1 = { kind: 'patrol', role: 0, car: { x: 0, z: 0 } }
  assert.equal(faces.join([u1], 3, 10, 0.25)?.face.id, 'hendricks')
  assert.equal(faces.block, 0.7)

  // roam.js sets u.gone = true before removing from chase.units.
  u1.gone = true
  // Even if u1 is still in units or already removed, officer must detach and block perk must revert to 1.
  assert.equal(faces.join([u1], 3, 10, 0.25), null)
  assert.equal(faces.now, null)
  assert.equal(faces.block, 1)

  // Also test with empty units array after gone.
  const u2 = { kind: 'patrol', role: 0, car: { x: 100, z: 0 } }
  assert.equal(faces.join([u2], 3, 10, 0.25), null, 'same officer returns silently')
  assert.equal(faces.now?.unit, u2)
  assert.equal(u2.face, 'hendricks')
  assert.equal(faces.block, 0.7)

  // When u2 is marked gone and removed from units (no replacement yet), faces.now clears cleanly.
  u2.gone = true
  assert.equal(faces.join([], 3, 10, 0.25), null)
  assert.equal(faces.now, null)
  assert.equal(faces.block, 1)

  // Replacement unit seats Hendricks again; player-wrecking him keeps him out for the rest of the chase.
  const u3 = { kind: 'patrol', role: 0, car: { x: 200, z: 0 } }
  faces.join([u3], 3, 10, 0.25)
  assert.equal(faces.now?.unit, u3)
  assert.ok(faces.wrecked(u3, 10))
  const u4 = { kind: 'patrol', role: 0, car: { x: 250, z: 0 } }
  assert.equal(faces.join([u4], 3, 10, 0.25), null)
  assert.equal(faces.now, null)
})

// ---- Bug #10: gantrylife.js 5th gantry dodge ambush order & duplicate under() --------------------------------------

test('#10 gantrylife: 5th gantry dodge schedules warning without immediate ambush; ambush fires behind 6th gantry', () => {
  const s = store()
  const scheduled = []
  const h = {
    said: [], heat: 0, busLane: false, hour: 12, played: 100, random: () => 0.5, storage: s, weather: null, job: null,
    el: anything, button: anything, chip: anything, money: (n) => 'R' + n, root: { append() {} }, scene: { add() {}, remove() {} },
    renderer: {}, camera: null, F: {}, city: { nearestRoad: () => null, surface: () => ({ y: 0 }) }, ground: () => 0,
    proj: { world: () => [9e6, 9e6] }, car: { x: 0, z: 0, h: 0, speed: 30, hidden: false },
    chase: { get heat() { return h.heat } }, calendar: { total: 31, weekday: 2, day: 1 },
    plates: { on: false }, wallet: { cash: 50000 }, deeds: { add() {}, count: () => 1 }, cases: { text() {} },
    licence: createLicence(s), features: { tune: (w, v) => v, run() {}, get: () => null },
    prompts: { ask() {} }, schedule: (fn, ms) => scheduled.push({ fn, ms }), quiet: () => true, racing: () => false,
    patrolNear: () => false, offence() {}, filed() {}, say: (t) => h.said.push(t), showCallout() {}, cue() {},
    raiseChase: (n) => { h.heat = n }, fine: (n) => n, owe: () => 0, charge: () => true,
  }
  const life = createGantryLife(h)

  // Dodge 5 gantries.
  for (let i = 1; i <= 5; i++) life.heard('toll-dodged', { gantry: 'Gantry-' + i, fee: 20 })
  assert.equal(life.office.waiting, true, 'waiting must still be armed after the 5th dodge')
  assert.equal(life.office.dodged, 5)
  assert.ok(scheduled.some((x) => x.ms === 3500), 'warning toast scheduled')

  // Stepping past 1.4 s after the 5th dodge must NOT ambush immediately.
  for (let i = 0; i < 10; i++) life.frame(0.5)
  assert.equal(h.heat, 0, 'no ambush on the 5th gantry itself')
  assert.equal(life.office.waiting, true)

  // Passing the 6th gantry (via dodge) triggers ambush behind Gantry-6 and records Gantry-6 as dodge 1 of next cycle.
  life.heard('toll-dodged', { gantry: 'Gantry-6', fee: 20 })
  assert.equal(life.office.waiting, false)
  assert.equal(life.office.dodged, 1)
  for (let i = 0; i < 4; i++) life.frame(0.5)
  assert.equal(h.heat, 2)
  assert.ok(h.said.some((t) => /Gantry-6/.test(t)))

  // Test unpaid path: tune('toll') already invokes under(), heard('toll-unpaid') must not call under() a second time.
  h.heat = 0
  for (let i = 2; i <= 5; i++) life.heard('toll-dodged', { gantry: 'G-' + i, fee: 20 })
  assert.equal(life.office.waiting, true)
  const owedBefore = life.office.owed
  // Normal world.js sequence for unpaid toll: tune('toll') then heard('toll-unpaid').
  assert.equal(life.tune('toll', 25, { gantry: 'N1-Midrand' }), 25)
  assert.equal(life.office.waiting, false, 'consumed once by tune(toll)')
  life.heard('toll-unpaid', { gantry: 'N1-Midrand', fee: 25 })
  assert.equal(life.office.owed, owedBefore + 25 * 3 + 60)
  for (let i = 0; i < 4; i++) life.frame(0.5)
  assert.equal(h.heat, 2)
  assert.ok(h.said.some((t) => /N1-Midrand/.test(t)))
})

// ---- Bug #11: courtlife.js answerFor() impounds fled vehicle instead of swapped starter car ------------------------

test('#11 courtlife: fleeing 7-star chase in supercar and swapping to Vaya 16 still impounds supercar', () => {
  const s = store()
  let panelNodes = []
  let changedTo = null
  const owned = [{ vehicle: 0 }, { vehicle: 5 }]
  const h = {
    storage: s, random: seeded(4), mission: null, trial: false, low: false,
    running: true, paused: false, travelling: false, job: null, bust: null, wreck: 0, cutting: false, borrowed: false,
    online: { active: false }, hour: 12, now: 0,
    calendar: { day: 1, weekday: 2, get total() { return this.day * 24 + h.hour } },
    car: { x: 0, z: 0, h: 0, vx: 0, vz: 0, w: 0, speed: 0, damage: 0 },
    chase: { heat: 7, units: [] },
    build: { vehicle: 5 },
    FLEET: { 0: { name: 'Vaya 16' }, 2: { name: 'Hatch' }, 5: { name: 'Kairo GT' } },
    wallet: { cash: 100000, price: (i) => ({ 0: 40000, 2: 90000, 5: 900000 }[i]) },
    cars: () => owned,
    docket: { level: 2, shootings: 0, title: 'Hot', ease: () => ({ gone: 0, down: false }) },
    stage: { rating: 1 }, nets: { list: [] }, NET: {}, cases: { text() {} },
    city: { nearestRoad: (x, z) => ({ x, z, h: 0, e: { width: 8 } }), surface: () => ({ y: 0 }), blocked: () => false },
    actors: { add: (o) => ({ car: o, remove() {} }) },
    scene: { add() {}, remove() {} }, root: { append() {} }, renderer: {}, camera: null, ground: () => 0, proj: { world: () => [9e6, 9e6] },
    el: domEl, button: domButton, chip: (a, b) => domEl('span', '', a + ':' + b), money: (n) => 'R' + n, clockOf: () => '09:00',
    $: () => ({ hidden: true }),
    say() {}, showCallout() {}, cue() {}, passTime() {}, closePanel() {}, leave() {},
    panel(_title, kids) { panelNodes = kids }, setGps() {}, clearGps() {}, goal() {}, filed() {}, noted() {},
    fine: (n) => n, owe: () => 0, charge: () => true,
    changeCar(to) { changedTo = to; return true }, deeds: { add() {}, count: () => 1 },
    quiet: () => true, suburbAt: () => ['Sandton'],
    features: { get: () => null, run() {} },
  }

  const life = createCourtLife(h)
  // Flee 7-star chase in Kairo GT (vehicle 5).
  life.left()
  assert.deepEqual(life.court.fled, { stars: 7, vehicle: 5 })

  // Player swaps to cheap Vaya 16 (vehicle 0) in garage and re-enters free roam.
  h.chase.heat = 0
  h.build.vehicle = 0
  for (let i = 0; i < 15; i++) life.frame(0.25)

  assert.ok(life.court.booked, 'booked after fleeing 7 stars')
  assert.equal(life.court.booked.vehicle, 5, 'targets fled Kairo GT, not swapped Vaya 16')
  assert.equal(life.court.booked.value, 900000)
  assert.equal(life.court.booked.pound, true)

  // Cell booking panel must mention Kairo GT going to pound and NOT offer Auntie Palesa bringing Kairo GT.
  life.booking()
  const fullText = panelNodes.map((n) => n.text()).join(' | ')
  assert.match(fullText, /Kairo GT goes to the pound/)
  assert.doesNotMatch(fullText, /Auntie Palesa brings you/)

  // Settling bail impounds Kairo GT (5) and leaves Vaya 16 (0) free.
  life.court.settle('bail', h.calendar.total)
  assert.equal(life.court.holds(5), true)
  assert.equal(life.court.holds(0), false)
  assert.equal(changedTo, null)

  // Fallback: if fled car was sold before returning, falls back to current vehicle.
  life.court.release(5)
  owned.splice(1, 1, { vehicle: 2 }) // player now owns [0, 2], sold 5
  h.build.vehicle = 5
  h.chase.heat = 7
  life.left()
  h.chase.heat = 0
  h.build.vehicle = 0
  for (let i = 0; i < 15; i++) life.frame(0.25)
  assert.equal(life.court.booked.vehicle, 0, 'sold fled car falls back to current vehicle')
  assert.equal(life.court.booked.pound, true, 'other owned car (2) still exists so current car is impounded')
})

// ---- Bugs #12 & #13: taxifleetlife.js failed tow leaves event intact & map() restores g.textAlign -----------------

test('#12 & #13 taxifleetlife: failed breakdown tow preserves event for mechanic; map() restores canvas textAlign', () => {
  const rank = { id: 'bree-street', at: 'Bree Street', name: 'Bree Street rank', x: 100, z: 200 }
  const line = { id: 'bree-street>soweto', name: 'Soweto', length: 'long', x: 500, z: 600 }
  const s = store({
    [FLEET_KEY]: JSON.stringify({
      permit: true,
      taxis: [{ id: 1, line: { id: line.id, name: line.name, from: rank.at, length: 'long' }, driver: { name: 'Bra Solly', skill: 4, honesty: 4, temper: 2, says: [4, 4, 2], loyal: 0 }, off: { kind: 'breakdown', left: 500 }, worked: 0, worn: 0, earned: 0, ridden: 0 }],
      event: { taxi: 1, kind: 'breakdown', left: 500, missing: 0 },
    }),
  })
  const said = []
  const charged = []
  let canRoute = false
  let begun = null
  const work = {
    taxi: { step: 5, routes: { [line.id]: [15, 1000] } },
    ranks: [rank],
    linesOf: () => [line],
    feud: { strike: false, assoc: { raise() {} } },
  }
  const h = {
    storage: s, mission: null, low: false, running: true, travelling: false, borrowed: false,
    played: 500, now: 100, hour: 12, day: 1, job: null,
    car: { x: 0, z: 0, y: 0, h: 0, hl: 2.2, speed: 0, damage: 0 },
    chase: { heat: 0 }, F: {}, stock: {},
    fame: { owns: () => false },
    wallet: { cash: 50000 },
    city: {
      nearestRoad: () => (canRoute ? { x: 600, z: 0, h: 0, e: { name: 'Main Rd', kind: 4, len: 200, width: 8, flags: 0, lift: 0, dead: 0 } } : null),
      surface: () => ({ y: 0 }),
      inBuilding: () => false,
    },
    place: () => (canRoute ? { name: 'Soweto', x: 1200, z: 0 } : null),
    routable: () => canRoute,
    begin(def) { begun = def; h.job = def },
    actors: { add: (o) => ({ car: { ...o, hl: 2.2 }, remove() {}, dist: 10 }) },
    scene: { add() {}, remove() {} },
    el: domEl, button: domButton, chip: domEl, money: (n) => 'R' + n, tags: () => domEl(),
    deeds: { add() {} }, cases: { text() {}, close() {} }, stage: { play() {} },
    say: (t) => said.push(t), charge: (n, l) => { charged.push([n, l]); return true }, pay() {},
    random: () => 0.5,
    features: { get: (id) => (id === 'taxi' ? work : null) },
    buildCar: () => ({ userData: { signs() {} } }),
  }

  const life = createFleetLife(h)
  assert.equal(life.fleet.event?.kind, 'breakdown')

  // Bug #12: When towIt() cannot find a nearby road, answer(1) returns false and preserves fleet.event!
  assert.equal(life.answer(1), false)
  assert.ok(said.some((t) => /Send the mechanic/.test(t)))
  assert.equal(life.fleet.event?.kind, 'breakdown', 'phone event must remain intact so player can send the mechanic')

  // Player can now choose option 0 ("Send the mechanic") immediately.
  assert.equal(life.answer(0), true)
  assert.equal(life.fleet.event, null)
  assert.equal(charged[0][0], COSTS.mechanic)
  assert.equal(life.fleet.taxis[0].off, null)

  // Verify successful tow path still clears event and starts tow job.
  const s2 = store({
    [FLEET_KEY]: JSON.stringify({
      permit: true,
      taxis: [{ id: 1, line: { id: line.id, name: line.name, from: rank.at, length: 'long' }, driver: { name: 'Bra Solly', skill: 4, honesty: 4, temper: 2, says: [4, 4, 2], loyal: 0 }, off: { kind: 'breakdown', left: 500 }, worked: 0, worn: 0, earned: 0, ridden: 0 }],
      event: { taxi: 1, kind: 'breakdown', left: 500, missing: 0 },
    }),
  })
  h.storage = s2
  canRoute = true
  const life2 = createFleetLife(h)
  assert.equal(life2.answer(1), true)
  assert.equal(life2.fleet.event, null)
  assert.equal(begun?.id, 'fleet-tow')

  // Bug #13: map() saves & restores canvas state so g.textAlign does not leak 'center' to Empire/Trade layers.
  const stack = []
  let drewCentered = false
  const g = {
    textAlign: 'left', font: '', fillStyle: '',
    save() { stack.push({ textAlign: this.textAlign, font: this.font, fillStyle: this.fillStyle }) },
    restore() { Object.assign(this, stack.pop()) },
    beginPath() {}, arc() {}, fill() {},
    fillText() { if (this.textAlign === 'center') drewCentered = true },
  }
  life.map(g, { X: (x) => x, Y: (y) => y })
  assert.equal(drewCentered, true, 'fleet badge number is still centered')
  assert.equal(g.textAlign, 'left', 'textAlign restored to left for subsequent map layers')
  assert.equal(stack.length, 0, 'balanced save/restore')
})

// ---- Bug #14: taxiseats.js ghost passengers after mesh rebuild / car swap ------------------------------------------

test('#14 taxiseats: mesh rebuild or car swap clears ghost passengers in empty Vaya 16 and re-seats live riders', () => {
  const build = { paint: 7, glow: 5, graphics: 1, rims: 0, finish: 0, wing: 0, engine: 0, tyres: 0, boost: 0 }
  const taxi = () => buildCar({ ...build, vehicle: 0 }, { detail: 2, hero: true })
  const hatch = () => buildCar({ ...build, vehicle: 1 }, { detail: 2, hero: true })
  const h = { mesh: taxi(), car: { speed: 0, h: 0 }, random: seeded(7), low: false }
  const seats = createSeats(h)
  const load = Array.from({ length: 6 }, () => ({ type: 'plain' }))

  // Load 6 passengers into first Vaya 16 mesh.
  seats.frame(0.016, load)
  assert.equal(seats.shown.length, 7)
  assert.ok(seats.group.children.every((m) => m.count === 7))

  // Rebuild/swap directly to a fresh Vaya 16 mesh with an EMPTY rider list (e.g. after car swap/rebuild).
  h.mesh = taxi()
  seats.frame(0.016, [])
  assert.equal(seats.shown.length, 0, 'no ghost passengers in shown[]')
  assert.ok(seats.group.children.every((m) => m.count === 0), 'instanced meshes cleared to count 0')

  // Also test loaded Vaya 16 -> hatchback -> fresh empty Vaya 16.
  seats.frame(0.016, load)
  assert.equal(seats.shown.length, 7)
  h.mesh = hatch()
  seats.frame(0.016, [])
  assert.equal(seats.shown.length, 0)
  assert.ok(seats.group.children.every((m) => m.count === 0))
  h.mesh = taxi()
  seats.frame(0.016, [])
  assert.equal(seats.shown.length, 0)
  assert.ok(seats.group.children.every((m) => m.count === 0))

  // Mid-trip mesh rebuild (e.g. live paint change while carrying riders) re-seats all riders cleanly.
  seats.frame(0.016, load)
  h.mesh = taxi()
  seats.frame(0.016, load)
  assert.equal(seats.shown.length, 7)
  assert.ok(seats.group.children.every((m) => m.count === 7))
  seats.dispose()
})

// ---- Bug #15: taxiwork.js charter() & taxifeud.js mediate() daily quotas only consumed after route succeeds --------

test('#15 taxiwork.charter: failed or cancelled async route planning does not consume daily charter quota', async () => {
  const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url), 'utf8'))
  const s = store({ [TAXI_KEY]: JSON.stringify({ carried: 600, trips: 40, clean: 30, routes: {} }) })
  let planResult = null
  let resolveSlow = null
  const h = {
    storage: s, random: seeded(5), low: true, running: true, mission: null, travelling: false, bust: null, wreck: 0,
    day: 12, hour: 10, now: 100, played: 1000, wet: 0, night: 0, radio: false, job: null, gps: null,
    calendar: { date: new Date(2026, 2, 10, 10, 0), weekday: 2, day: 12, total: 300 },
    car: { x: 4969, z: 22713, y: 0, h: 0, speed: 0 },
    body: { length: 5.2, width: 1.9 },
    chase: { heat: 0, units: [] },
    build: { vehicle: TAXI, paint: 7 }, stock: {}, F: {},
    manifest: { pois: map.pois, places: map.places, mapped: map.pois },
    overview: { roads: [] },
    city: {
      nearestRoad: (x, z) => ({ x, z, h: 0, s: 50, e: { len: 100, width: 8, kind: 4, speed: 16, flags: 0, dead: 0, a: 1, b: 2, pts: [x, z, x, z - 100] } }),
      surface: () => ({ y: 0 }), inBuilding: () => false, tiles: new Map(), nodes: new Map(), has: () => false,
    },
    walkers: { send: () => null, drop() {}, spawn: () => null, remove() {}, hold() {} },
    traffic: { n: 0, kind: [], x: [], z: [], mix: {} },
    actors: { add: (o) => ({ car: o, remove() {}, dist: 0 }) },
    scene: { add() {}, remove() {} }, root: { append() {} }, camera: null, canvas: null, ground: () => 0,
    beacon: { visible: false, position: { set() {} } },
    el: anything, button: anything, $: anything, money: (n) => 'R' + n,
    prompts: { ask() {}, close() {}, asking: false },
    stage: { play() {}, scene: () => 0, busy: 0 },
    cards: { honour() {} },
    streetTalk: { say() {} },
    say() {}, closePanel() {}, setGps() {}, clearGps() {}, charge: () => true, noted() {},
    readStreets: async () => null,
    planLeg: async (from, [name, x, z]) => {
      if (planResult === 'slow') return await new Promise((res) => { resolveSlow = () => res({ stop: [name, x, z], points: [from.x, from.z, x, z], metres: Math.hypot(x - from.x, z - from.z), streets: [{ at: 0, name: 'Main', kind: 3 }] }) })
      if (!planResult) return null
      return { stop: [name, x, z], points: [from.x, from.z, x, z], metres: Math.hypot(x - from.x, z - from.z), streets: [{ at: 0, name: 'Main', kind: 3 }] }
    },
    begin(def) { h.job = { ...def } },
    end() { h.job = null },
    buildCar: () => ({ userData: { signs() {} } }),
    mesh: null,
  }

  const work = createTaxiWork(h)
  assert.equal(work.party().open, true)
  assert.equal(work.taxi.chartered, null)

  // 1. Route planning fails -> charter quota must NOT be consumed.
  planResult = null
  await work.charter()
  assert.equal(work.taxi.chartered, null, 'failed route plan must not burn daily charter')
  assert.equal(work.party().open, true)
  assert.equal(work.load, null)

  // 2. Job cancelled/ended mid-async-route-plan -> charter quota must NOT be consumed.
  planResult = 'slow'
  const pending = work.charter()
  work.ended() // simulates abandon while lay() is awaiting
  h.job = null
  resolveSlow?.()
  await pending
  assert.equal(work.taxi.chartered, null, 'cancelled route plan must not burn daily charter')
  assert.equal(work.party().open, true)

  // 3. Route planning succeeds -> charter quota IS consumed now.
  planResult = true
  await work.charter()
  assert.equal(work.taxi.chartered, h.day, 'successful charter marks today used')
  assert.equal(work.party().open, false)
  assert.ok(work.load?.trip?.aboard > 0)
  work.dispose()
})

test('#15 taxifeud.mediate: failed or cancelled async route planning does not consume daily mediator attempts', async () => {
  const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url), 'utf8'))
  const ranks = cleanRanks(map.pois, map.places)
  // Find a calendar date that is a stay-away day.
  let strikeDate = null
  for (let k = 0; k < 40; k++) {
    const d = new Date(2026, 0, 1 + k, 10, 0)
    if (stayAway(d)) { strikeDate = d; break }
  }
  assert.ok(strikeDate, 'found a stay-away date')
  const today = dayOf(strikeDate)

  const s = store()
  const taxi = createTaxi(s)
  let currentLoad = null
  let layOutcome = false
  let saves = 0
  const origSave = taxi.save.bind(taxi)
  taxi.save = () => { saves++; origSave() }

  let startRank = null
  const h = {
    car: { x: 4969, z: 22713, y: 0, h: 0, speed: 0 },
    calendar: { date: strikeDate, weekday: strikeDate.getDay(), day: today },
    hour: 10, played: 1000, low: true, job: null, mission: null, travelling: false,
    city: { nearestRoad: () => null, surface: () => ({ y: 0 }), inBuilding: () => false, has: () => false },
    traffic: { n: 0, kind: [], x: [], z: [], mix: {} },
    prompts: { ask() {}, close() {}, asking: false },
    actors: { add: (o) => ({ car: o, remove() {}, dist: 0 }) },
    stage: { play() {} }, cards: { honour() {} }, wallet: { cash: 50000 },
    el: domEl, money: (n) => 'R' + n, random: seeded(3),
    say() {}, closePanel() {}, setGps() {}, clearGps() {}, charge: () => true, noted() {},
    ground: () => 0, overview: { roads: [] }, F: {},
    readStreets: async () => null, planLeg: async () => null,
  }
  const work = {
    taxi, ranks,
    nearest: (n = 1) => ranks.map((r) => ({ r, d: Math.hypot(r.x - h.car.x, r.z - h.car.z) })).sort((a, b) => a.d - b.d).slice(0, n),
    km: (m) => m + ' m', guide() {}, tell() {},
    tongue: { line: () => ({ text: 'ok' }), chair: () => 'ok' },
    people: { fetch() {} },
    view: { curtain() {}, grill() {} },
    kerbOf: () => null,
    begin(l) { currentLoad = l; h.job = { id: 'taxi-mediator' }; return l },
    lose() { currentLoad = null; h.job = null },
    ready: () => !h.job,
    road: () => 1000, free: () => !h.job, driving: () => true, hush() {},
    load: () => currentLoad,
    here: () => startRank,
    taxiOf: () => ({}),
    lay: async (l) => {
      if (layOutcome === 'cancel') { currentLoad = null; h.job = null; return null }
      if (!layOutcome) return false
      l.trip = { board() {}, leave() {} }
      return true
    },
  }

  const feud = createFeud(h, work)
  // Run frame once to initialize `at` (stay-away day).
  feud.frame(0.1)
  assert.equal(feud.strike, true)
  // Discover mediator's starting rank by calling urgent().
  feud.urgent(() => {})
  startRank = feud.trio.ranks[0]
  assert.equal(feud.waits(), true)

  // 1. Fail route planning 3 times (> 2 daily limit) -> must NOT consume any daily mediator attempts!
  layOutcome = false
  for (let i = 0; i < 3; i++) {
    await feud.mediate()
    assert.equal(feud.assoc.mayDrive(today), true, 'failed route attempt ' + (i + 1) + ' must not consume quota')
    assert.equal(saves, 0)
  }

  // 2. Cancelled mid-lay -> must NOT consume quota.
  layOutcome = 'cancel'
  await feud.mediate()
  assert.equal(feud.assoc.mayDrive(today), true)
  assert.equal(saves, 0)

  // 3. Two successful starts consume both daily attempts (and save each time).
  layOutcome = true
  await feud.mediate()
  assert.equal(saves, 1)
  assert.equal(feud.assoc.mayDrive(today), true, '1 of 2 attempts used')
  work.lose()

  await feud.mediate()
  assert.equal(saves, 2)
  assert.equal(feud.assoc.mayDrive(today), false, '2 of 2 attempts used')
  feud.dispose()
})
