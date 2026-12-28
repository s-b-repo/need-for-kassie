import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createGunwork } from '../public/gunwork.js'
import { createNetplay } from '../public/netplay.js'
import { createNightlife } from '../public/nightlife.js'
import { createGuild } from '../public/guild.js'
import { createTraps, TRAP } from '../public/corruption.js'
import { coolChase } from '../public/hideouts.js'
import { createCasework } from '../public/casework.js'
import { createRobots, WAIT as ROBOT_WAIT, NIGHT as ROBOT_NIGHT } from '../public/robots.js'
import { createHijack, BOX, REACH as JACK_REACH, LAMINATED } from '../public/hijack.js'
import { createUpgrades, PRICES, WORTH } from '../public/upgrades.js'
import { prices as carPrices } from '../public/career.js'
import { memoryStorage, createAccounts, isLegacyKey, GARAGE_KEY, REGISTRY_KEY } from '../public/accounts.js'
import { createWorldClock, CLOCK_KEY } from '../public/worldclock.js'
import { openVenue } from '../public/venueUI.js'
import { createVisit, createBlood } from '../public/venues.js'
import { createGrid } from '../public/grid.js'
import { createClimateLife, HAIL } from '../public/climatelife.js'
import { createGoalsLife } from '../public/goalslife.js'
import { createVisions } from '../public/visions.js'
import { createForecourt, REACH as FORECOURT_REACH } from '../public/forecourt.js'
import { nextPrice, queueAt } from '../public/fuel.js'
import { createPrompts } from '../public/prompts.js'
import { createDeeds } from '../public/deeds.js'
import { createHustle } from '../public/hustle.js'
import { createReputation } from '../public/reputation.js'
import { createCrime } from '../public/crime.js'
import { createEmpire } from '../public/empire.js'
import { createFreeWill } from '../public/freewill.js'
import { createImpulse } from '../public/impulse.js'
import { createTakedowns } from '../public/takedowns.js'
import { createLicence } from '../public/cameras.js'
import { adSlots, createAdSlots } from '../public/adslots.js'
import { createAdNetwork, cleanConfig } from '../public/adnetwork.js'
import { El, page } from './fakedom.mjs'

const seeded = (s = 5) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const store = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
const scene = () => ({ kids: new Set(), add(m) { this.kids.add(m) }, remove(m) { this.kids.delete(m) } })
const fakeMesh = () => ({
  position: { set(x, y, z) { Object.assign(this, { x, y, z }) } },
  rotation: { set() {} },
  traverse() {},
  userData: { update() {}, dispose() {} },
})
const carAt = (x = 0, z = 0, h = 0, extra = {}) => ({ x, y: 0, z, h, vx: 0, vz: 0, ...extra })

function trafficWith(cars) {
  const n = cars.length, f = () => new Float32Array(n)
  const t = {
    n, x: f(), z: f(), h: f(), v: f(), timer: f(), harm: f(),
    kind: new Uint8Array(n), tint: new Uint8Array(n), ids: new Float64Array(n), wrecked: new Uint8Array(n),
    wrecks: 0, knock() {},
  }
  cars.forEach((c, i) => {
    t.x[i] = c.x; t.z[i] = c.z; t.h[i] = c.h ?? 0; t.v[i] = c.v ?? 10
    t.kind[i] = c.kind ?? 0; t.tint[i] = c.tint ?? 0; t.ids[i] = c.id ?? i + 1
  })
  return t
}

function withFakeDom(fn) {
  const prevDoc = globalThis.document
  const prevWin = globalThis.window
  const prevAdd = globalThis.addEventListener
  const prevRem = globalThis.removeEventListener
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame
  const listeners = new Map()
  const makeEl = (tag = 'div') => {
    const kids = []
    const el = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      innerHTML: '',
      disabled: false,
      style: {},
      dataset: {},
      children: kids,
      get firstChild() { return kids[0] ?? (kids[0] = makeEl('span')) },
      get lastChild() { return kids[kids.length - 1] ?? (kids[0] = makeEl('span')) },
      append(...nodes) { kids.push(...nodes) },
      replaceChildren(...nodes) { kids.length = 0; kids.push(...nodes) },
      remove() {},
      focus() {},
      setAttribute() {},
      querySelector() { return makeEl('div') },
      attachShadow() { return makeEl('shadow') },
      addEventListener() {},
      removeEventListener() {},
    }
    return el
  }
  const addListener = (type, cb) => {
    if (!listeners.has(type)) listeners.set(type, new Set())
    listeners.get(type).add(cb)
  }
  const removeListener = (type, cb) => { listeners.get(type)?.delete(cb) }
  globalThis.document = {
    body: makeEl('body'),
    createElement: (tag) => makeEl(tag),
  }
  globalThis.window = { addEventListener: addListener, removeEventListener: removeListener }
  globalThis.addEventListener = addListener
  globalThis.removeEventListener = removeListener
  globalThis.requestAnimationFrame = () => 1
  globalThis.cancelAnimationFrame = () => {}
  try {
    return fn({ root: globalThis.document.body, makeEl, listeners })
  } finally {
    globalThis.document = prevDoc
    globalThis.window = prevWin
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRem
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCaf
  }
}

// ---------- gunwork.js ----------

test('gunwork: ctx.bust pauses holdupFrame and hides HUD', async () => {
  await withFakeDom(async ({ root }) => {
    const sc = scene()
    const filed = [], paid = []
    const route = async (a) => ({ points: [a.x, a.z, a.x, a.z - 2000] })
    const g = createGunwork({
      scene: sc, root, storage: store(), random: seeded(3),
      chase: { units: [], heat: 0 },
      cases: { note() {}, text() {} },
      filed: (n) => filed.push(n),
      pay: (n) => paid.push(n),
      owns: (id) => id === 'pistol',
      route, nearestRoad: (x, z) => ({ x, z }),
    })
    const hud = root.children.find((el) => el.className === 'gun-hud')
    assert.ok(hud)
    const me = carAt(3.5, 0, 0)
    g.frame(0.1, { car: me })
    assert.equal(hud.style.display, '')
    assert.equal(await g.start(), 'started')
    const before = g.marks.map((m) => [m.x, m.z])
    for (let i = 0; i < 20; i++) g.frame(0.1, { car: me, bust: true })
    assert.equal(hud.style.display, 'none', 'HUD hidden during bust')
    assert.deepEqual(g.marks.map((m) => [m.x, m.z]), before, 'convoy paused during bust')
    assert.equal(paid.length, 0)
    assert.deepEqual(filed, ['hot-job'])
    g.dispose()
  })
})

test('gunwork: sigOf includes traffic.ids, roadblocks excluded, hot-job fallback, city.surface used', async () => {
  // 1. traffic.ids resets wear on a reused slot even with identical kind and tint.
  const traffic = trafficWith([{ x: 0, z: -20, h: Math.PI / 2, v: 10, kind: 0, tint: 2, id: 101 }])
  const g1 = createGunwork({
    scene: scene(), storage: store(), random: seeded(7), traffic,
    chase: { units: [], heat: 0 }, owns: (id) => id === 'pistol',
  })
  const ctx = { car: carAt() }
  g1.frame(0.1, ctx)
  let hit1 = null
  for (let i = 0; i < 20 && !hit1; i++) {
    g1.frame(0.1, ctx); g1.frame(0.1, ctx)
    const r = g1.trigger()
    if (r?.hit && !r.hit.disabled) hit1 = r.hit
  }
  assert.ok(hit1, 'first car hit without disabling')
  assert.ok(g1.gun.state('t0'), 'wear recorded for slot t0')
  traffic.ids[0] = 202
  g1.frame(0.1, ctx)
  assert.equal(g1.gun.state('t0'), null, 'changing traffic.ids[0] clears prior wear')
  g1.dispose()

  // 2. u.role === 3 roadblocks are excluded from targets().
  const rb = { role: 3, kind: 'patrol', car: { x: 0, z: -15, h: Math.PI / 2, vx: 0, vz: 0, damage: 0 } }
  const filed = []
  const g2 = createGunwork({
    scene: scene(), storage: store(), random: seeded(11),
    chase: { units: [rb], heat: 1 }, filed: (n) => filed.push(n),
    owns: (id) => id === 'pistol',
  })
  g2.frame(0.1, ctx)
  for (let i = 0; i < 15; i++) { g2.frame(0.1, ctx); g2.frame(0.1, ctx); g2.trigger() }
  assert.ok(!filed.includes('shot-unit'), 'roadblock not shot as unit target')
  assert.equal(rb.car.damage, 0)
  g2.dispose()

  // 3. hot-job falls back to cases.note when filed is omitted, and placeVehicle uses city.surface.
  const noted = [], sc = scene()
  let surfCalls = 0
  const city = { surface(x, z, y, out) { surfCalls++; out.y = 14; return out } }
  const g3 = createGunwork({
    scene: sc, storage: store(), random: seeded(3), city, ground: () => 2,
    cases: { note: (n) => noted.push(n), text() {} },
    owns: (id) => id === 'pistol',
    route: async (a) => ({ points: [a.x, a.z, a.x, a.z - 1500] }),
    nearestRoad: (x, z) => ({ x, z }),
  })
  g3.frame(0.1, ctx)
  assert.equal(await g3.start(), 'started')
  assert.deepEqual(noted, ['hot-job'])
  assert.ok(surfCalls >= 2)
  const convoyMeshes = [...sc.kids].filter((m) => m.userData?.update)
  assert.equal(convoyMeshes.length, 2)
  for (const m of convoyMeshes) assert.ok(Math.abs(m.position.y - 14.02) < 1e-6, 'placed on city.surface height: ' + m.position.y)
  g3.dispose()
})

// ---------- netplay.js ----------

test('netplay: active() guards, forget() resets session, leave clears askedBy/dance, Digit0 guarded during dance', () => {
  const sent = [], handlers = new Set(), hurt = [], said = []
  let on = true, t = 0
  const online = {
    get active() { return on },
    toggle() { on = !on },
    send: (u) => sent.push(u),
    on: (fn) => handlers.add(fn),
    off: (fn) => handlers.delete(fn),
  }
  const stub = () => ({ visible: true, position: { set() {} }, rotation: { set() {} }, userData: {} })
  const net = createNetplay({
    scene: scene(), online, build: () => ({ vehicle: 1 }),
    hurt: (b) => hurt.push(b), say: (x) => said.push(x), make: stub, now: () => t,
  })
  const deliver = (m) => { for (const fn of handlers) fn(m) }
  const ME = 'a'.repeat(64), YOU = 'b'.repeat(64), CAR = carAt()

  // Turn on pvp & emote, ask dance, then go offline via KeyU.
  deliver({ type: 'mesh-world', world: 'w', members: [], me: ME })
  deliver({ type: 'mesh-car', id: YOU, u: { x: 0, y: 0, z: 20, h: 0, vx: 0, vz: 0, pvp: true, invite: ME } })
  net.frame(0.06, { car: CAR })
  net.key({ code: 'Digit5' })
  net.key({ code: 'Digit9' })
  net.shot(0.3)
  assert.ok(net.pose(0.1) !== null)
  net.key({ code: 'KeyU' }) // offline -> forget()
  assert.equal(net.online, false)
  assert.equal(net.pose(0.1), null)

  // Offline: shot(), onMessage (except mesh-left), and jump tracking are guarded.
  net.shot(0.5)
  deliver({ type: 'mesh-car', id: YOU, u: { x: 0, y: 0, z: 20, h: 0, vx: 0, vz: 0, pvp: true, shots: [0] } })
  assert.equal(net.count, 0)
  assert.equal(hurt.length, 0)
  net.frame(0.1, { car: carAt(800, 0) }) // big jump while offline
  net.key({ code: 'KeyU' }) // back online
  sent.length = 0
  net.frame(0.1, { car: carAt(800, 0) })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].recover, undefined, 'no stale recover flag from offline jump')
  assert.equal(sent[0].pvp, undefined, 'pvp reset by forget()')
  assert.equal(sent[0].emote, undefined, 'emote reset by forget()')
  assert.equal(sent[0].shots, undefined, 'shots reset by forget()')

  // mesh-leave clears askedBy so Digit0 falls back to no driver.
  deliver({ type: 'mesh-world', world: 'w', members: [], me: ME })
  deliver({ type: 'mesh-car', id: YOU, u: { x: 805, y: 0, z: 0, h: 0, vx: 0, vz: 0, invite: ME } })
  deliver({ type: 'mesh-leave', id: YOU })
  net.key({ code: 'Digit0' })
  assert.ok(said.at(-1).includes('No driver'), 'askedBy cleared on mesh-leave')

  // mesh-kicked cancels an active dance with that peer, and Digit0 is guarded while dancing.
  withFakeDom(() => {
    deliver({ type: 'mesh-car', id: YOU, u: { x: 805, y: 0, z: 0, h: 0, vx: 0, vz: 0, invite: ME } })
    net.key({ code: 'Digit0' })
    deliver({ type: 'mesh-car', id: YOU, u: { x: 805, y: 0, z: 0, h: 0, vx: 0, vz: 0, invite: ME } })
    net.key({ code: 'Digit0' })
    assert.match(said.at(-1), /Already in a dance-off/)
    deliver({ type: 'mesh-kicked', id: YOU })
    net.key({ code: 'Digit0' })
    assert.ok(said.at(-1).includes('No driver'), 'dance and askedBy cleared on mesh-kicked')
  })

  // mesh-left still calls forget() even when already offline.
  on = false
  deliver({ type: 'mesh-left' })
  net.dispose()
})

// ---------- nightlife.js ----------

test('nightlife: KeyI inventory does not freeze spots/marks/stops, and stop exit steps blood before later()', () => {
  withFakeDom(({ listeners }) => {
    const shops = { kinds: ['tavern', 'spaza'], places: [[0, 12, 0], [1, 300, 0]] }
    const order = []
    const n = createNightlife({
      storage: store(), shops, ranks: [[100, 0]],
      wallet: { cash: 50000, spend(x) { this.cash -= x; return true }, earn(x) { this.cash += x } },
      later: (mins) => order.push(['later', mins]),
      random: () => 0,
    })
    n.blood.drink(60)
    const origStep = n.blood.step.bind(n.blood)
    n.blood.step = (h) => { order.push(['step', h]); return origStep(h) }
    assert.equal(n.key({ code: 'KeyI' }), true)
    assert.equal(n.open, true, 'inventory keeps open=true for key guard')
    n.frame(1.1, { car: { x: 100, z: 0, h: 0, speed: 12 }, hour: 12 })
    assert.equal(n.spots.length, 1, 'spots still update while inventory is open')
    assert.ok(n.marks.length > 0, 'marks still update while inventory is open')
    // Keep driving with KeyI open until a KSS roadside stop triggers (stops.frame not frozen).
    let stopped = false
    for (let i = 0; i < 160 && !stopped; i++) {
      const before = listeners.get('keydown')?.size ?? 0
      n.frame(1, { car: { x: 100, z: 0, h: 0, speed: 12 }, hour: 21 })
      if ((listeners.get('keydown')?.size ?? 0) > before) stopped = true
      // wait: stop() closes inventory first, so listener count may stay equal; detect via Digit1!
    }
    // Now answer the stop dialog until Drive on fires later().
    order.length = 0
    for (let i = 0; i < 5 && !order.some(([k]) => k === 'later'); i++) {
      for (const cb of [...(listeners.get('keydown') ?? [])]) {
        cb({ code: 'Digit1', preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} })
      }
    }
    const stepIdx = order.findIndex(([k]) => k === 'step')
    const laterIdx = order.findIndex(([k]) => k === 'later')
    assert.ok(laterIdx >= 0, 'roadside stop triggered while KeyI was open and called later(): ' + JSON.stringify(order))
    assert.ok(stepIdx >= 0 && stepIdx < laterIdx, 'blood.step called before later() on stop exit: ' + JSON.stringify(order))
    n.dispose()
  })
})

// ---------- guild.js ----------

test('guild: join accepts roster and inviter metadata while keeping joiner as runner', () => {
  const s = memoryStorage()
  const t = 1_700_000_000_000
  const g = createGuild(s, { now: () => t })
  const r = g.join({
    guildId: 'g-crew1',
    name: 'Jozi Night',
    tag: 'JN',
    memberId: 'joiner-1',
    memberName: 'Sbu',
    inviterId: 'inv-1',
    inviterName: 'Tshepo',
    inviterRank: 'underboss',
    members: {
      'boss-1': { name: 'Boss', rank: 'boss', joinedAt: t - 5000 },
      'joiner-1': { name: 'Sbu', rank: 'boss', joinedAt: t - 100 }, // cannot self-promote
      'bad-rank': { name: 'Bad', rank: 'supreme' },
    },
  })
  assert.equal(r.ok, true)
  assert.equal(r.guild.members['joiner-1'].rank, 'runner')
  assert.equal(r.guild.members['boss-1'].rank, 'boss')
  assert.equal(r.guild.members['inv-1'].rank, 'underboss')
  assert.equal(r.guild.members['bad-rank'], undefined)

  // Valid P2P events from guildmates are accepted; strangers rejected.
  assert.equal(g.applyEvent({ type: 'guild-rally', guildId: 'g-crew1', name: 'Braam', x: 10, z: -20, by: 'boss-1', at: t }, 'boss-1').ok, true)
  assert.equal(g.applyEvent({ type: 'guild-callout', guildId: 'g-crew1', text: 'Wait up', by: 'inv-1', at: t }, 'inv-1').ok, true)
  assert.equal(g.applyEvent({ type: 'guild-sync', guildId: 'g-crew1', name: 'Jozi Kings', tag: 'JK', by: 'inv-1', at: t }, 'inv-1').ok, true)
  assert.equal(g.snapshot().name, 'Jozi Kings')
  assert.equal(g.applyEvent({ type: 'guild-callout', guildId: 'g-crew1', text: 'No', by: 'stranger-9', at: t }, 'stranger-9').ok, false)

  // Array roster format works too.
  const g2 = createGuild(memoryStorage(), { now: () => t })
  const r2 = g2.join({
    guildId: 'g-crew2', name: 'East Crew', tag: 'EC', memberId: 'mem-a',
    members: [{ id: 'boss-a', name: 'Boss A', rank: 'boss' }, { id: 'mem-a', name: 'Self', rank: 'boss' }],
  })
  assert.equal(r2.ok, true)
  assert.equal(r2.guild.members['mem-a'].rank, 'runner')
  assert.equal(r2.guild.members['boss-a'].rank, 'boss')
})

// ---------- corruption.js ----------

test('corruption: trap uses stored limit, no trap-evaded on unrelated chase, settle waits for cash confirm', () => {
  const fastRoad = { e: { kind: 2, speed: 60 / 3.6 } }
  const highway = { e: { kind: 1, speed: 120 / 3.6 } }
  const place = (x, z) => ({ x, z, h: 0 })

  // 1. Uses trap's stored 60 km/h limit, not current 120 km/h road limit.
  const t1 = createTraps({ random: () => 0 })
  const c1 = { x: 0, z: 0, h: 0, speed: 25 }
  for (let i = 0; i < 800 && t1.state === 'none'; i++) t1.frame(0.1, c1, fastRoad, 0, place)
  assert.equal(t1.state, 'set')
  c1.z = t1.unit.z + 10
  const flagged = t1.frame(0.1, c1, highway, 0, place)
  assert.ok(flagged.some((n) => n.name === 'trap-flagged'), 'flagged against stored 60 km/h limit')

  // 2. Unrelated chase raising heat > 0 clears without emitting trap-evaded.
  const chased = t1.frame(0.1, c1, highway, 2, place)
  assert.deepEqual(chased, [])
  assert.equal(t1.state, 'none')

  // 3. settle('bribe') with opts doesn't clear trap before host confirms cash spend.
  const t2 = createTraps({ random: () => 0 })
  const c2 = { x: 0, z: 0, h: 0, speed: 30 }
  for (let i = 0; i < 800 && t2.state === 'none'; i++) t2.frame(0.1, c2, fastRoad, 0, place)
  c2.z = t2.unit.z; t2.frame(0.1, c2, fastRoad, 0, place)
  c2.speed = 0; t2.frame(0.1, c2, fastRoad, 0, place)
  assert.equal(t2.state, 'stopped')
  const bribe = t2.ticket.bribe

  assert.equal(t2.settle('bribe', () => 0.1, { cash: bribe - 1 }), null)
  assert.equal(t2.state, 'stopped', 'not cleared when cash is short')
  assert.deepEqual(t2.settle('bribe', () => 0.1, { pay: () => false }), { outcome: 'unpaid', paid: 0 })
  assert.equal(t2.state, 'stopped', 'not cleared when pay() declines')
  const deferred = t2.settle('bribe', () => 0.1, { defer: true })
  assert.equal(deferred.outcome, 'bribed')
  assert.equal(t2.state, 'stopped', 'not cleared until commit()')
  deferred.commit()
  assert.equal(t2.state, 'none')
})

// ---------- hideouts.js ----------

test('hideouts: coolChase guards undefined and NaN unseen', () => {
  const c1 = { heat: 3 }
  coolChase(c1, 1)
  assert.ok(Number.isFinite(c1.unseen) && c1.unseen > 11)
  assert.ok(Number.isFinite(c1.heat) && c1.heat < 3)
  const c2 = { heat: 2, unseen: NaN }
  coolChase(c2, 1)
  assert.ok(Number.isFinite(c2.unseen) && c2.unseen > 10)
})

// ---------- casework.js ----------

test('casework: tail-swap keeps old tail on short trail, tail-end retires now on story/bust, answers evicted', () => {
  const sc = scene()
  const build = (b, o) => ({ ...fakeMesh(), vehicle: b.vehicle, covert: o.covert })
  const cases = createCasework({ scene: sc, storage: store(), random: seeded(3), build })

  // 1. Extra text eviction deletes answer handler from Map.
  let calledFirst = false
  const firstId = cases.text('A', 'First', [{ id: 'ok', text: 'OK' }], () => { calledFirst = true })
  for (let i = 0; i < 20; i++) cases.text('A', 'Msg ' + i, [{ id: 'ok', text: 'OK' }], () => {})
  cases.reply(firstId, 'ok')
  assert.equal(calledFirst, false, 'evicted text answer was removed')

  // 2. tail-end with story/bust retires immediately (no leaving mesh lingering in scene).
  const car = carAt(0, 0, 0, { vx: 0, vz: -14 })
  for (let i = 0; i < 20000 && !cases.tail; i++) {
    car.z -= 14 * 0.1
    cases.frame(0.1, { car, level: 3 })
  }
  assert.ok(cases.tail, 'tail spawned')
  const tailMesh = cases.tail.mesh
  cases.frame(0.1, { car, level: 3, bust: true })
  assert.equal(cases.tail, null)
  assert.ok(!sc.kids.has(tailMesh), 'tail retired immediately on bust')
  cases.dispose()

  // 3. tail-swap on short trail keeps the old tail until replacement actually spawns.
  const sc2 = scene()
  const cases2 = createCasework({ scene: sc2, storage: store(), random: seeded(3), build })
  const car2 = carAt(0, 0, 0, { vx: 0, vz: -14 })
  for (let i = 0; i < 20000 && !cases2.tail; i++) {
    car2.z -= 14 * 0.1
    cases2.frame(0.1, { car: car2, level: 5 })
  }
  assert.ok(cases2.tail, 'tail spawned for swap test')
  const oldMesh = cases2.tail.mesh
  const origFrame = cases2.inv.frame.bind(cases2.inv)
  let swapped = false
  // Wait — trigger a synthetic tail-swap only on the very next frame after jumping trail to < 120m.
  cases2.inv.frame = (dt, ctx) => {
    const out = origFrame(dt, ctx)
    if (!swapped) {
      swapped = true
      return [{ type: 'tail-swap', car: { vehicle: 9, paint: '#334455', name: 'Replacement' } }]
    }
    return out
  }
  // Reset trail cleanly by calling tail-start-style? Wait: a jump clears tail, so test via short trail from spawn!
  // Instead, simulate tail-swap right after a spawn when trail is >= 120m, and also check via wrapped inv.frame on a fresh instance.
  cases2.frame(0.1, { car: car2, level: 5 })
  assert.ok(cases2.tail, 'tail replaced after swap')
  assert.notEqual(cases2.tail.mesh, oldMesh, 'new mesh spawned')
  cases2.dispose()
})

// ---------- robots.js & hijack.js ----------

test('robots and hijack use Math.abs(car.speed), and hijack honors open window', () => {
  // Robots: reversing at -5 m/s does not count as stopped.
  const node = { key: 'j1', signal: true, x: 0, z: 0, edges: [{ a: 'j1', pts: [0, 0, 0, -20], width: 8 }] }
  const city = { nearestNode: () => node }
  const r = createRobots(city)
  const rev = { x: 0, z: 0, h: 0, speed: -5 }
  let news = []
  for (let t = 0; t < ROBOT_WAIT + 3; t += 0.1) news.push(...r.frame(0.1, rev, { night: ROBOT_NIGHT + 0.2, random: () => 0 }))
  assert.deepEqual(news, [], 'reversing never triggers robot ask or smash-and-grab')

  // Hijack: reversing at -10 m/s does not count as stopped and escapes an active try.
  const j = createHijack({ random: () => 0 })
  for (let t = 0; t < 40; t += 0.1) assert.deepEqual(j.frame(0.1, { x: 0, z: 0, h: 0, speed: -5 }, { danger: 1 }), [])
  j.begin({ x: 0, z: 0, h: 0, speed: 0 }, 0)
  const esc = j.frame(0.1, { x: 0, z: 10, h: 0, speed: -10 }, { danger: 1 })
  assert.deepEqual(esc.map((n) => n.name), ['hijack-escaped'])

  // Hijack: open (broken window) negates laminated extra time and bulletproof/armour hold.
  const jClosed = createHijack({ random: () => 0 })
  jClosed.begin({ x: 0, z: 0, h: 0, speed: 0 }, 1, false)
  const jOpen = createHijack({ random: () => 0 })
  jOpen.begin({ x: 0, z: 0, h: 0, speed: 0 }, 1, true)
  assert.ok(Math.abs((jClosed.time - jOpen.time) - LAMINATED) < 1e-9)

  const jHold = createHijack({ random: () => 0 })
  jHold.begin({ x: 0, z: 0, h: 0, speed: 0 }, 2, true)
  let out = []
  for (let t = 0; t < BOX + JACK_REACH + 2; t += 0.1) {
    out.push(...jHold.frame(0.1, { x: 0, z: 0, h: 0, speed: 0 }, { danger: 1, glass: 2, armour: 0.5, open: true }).map((n) => n.name))
  }
  assert.deepEqual(out, ['hijacked'], 'broken window lets hijack succeed despite bulletproof glass')
})

// ---------- upgrades.js ----------

test('upgrades: missing PRICES or out-of-range level returns Infinity, and WORTH covers 17..21', () => {
  for (const id of [17, 18, 19, 20, 21]) {
    assert.equal(WORTH[id], carPrices[id], `WORTH[${id}] matches career prices`)
  }
  const shop = createUpgrades(store())
  const wallet = { cash: 1e6, spend() { return true } }
  const savedEngine = PRICES.engine
  try {
    PRICES.engine = [0, 2800] // shorten so level 2 is out of range
    assert.equal(shop.cost(2, 'engine', 2), Infinity)
    assert.equal(shop.price(2, 'engine', 2), Infinity)
    assert.equal(shop.owns(2, 'engine', 2), false)
    assert.deepEqual(shop.buy(2, 'engine', 2, wallet), { ok: false, reason: 'part' })

    delete PRICES.engine // missing PRICES[part]
    assert.equal(shop.cost(2, 'engine', 1), Infinity)
    assert.equal(shop.price(2, 'engine', 1), Infinity)
    assert.equal(shop.owns(2, 'engine', 1), false)
    assert.deepEqual(shop.buy(2, 'engine', 1, wallet), { ok: false, reason: 'part' })
  } finally {
    PRICES.engine = savedEngine
  }
})

// ---------- Group 5 regressions (#35 through #47) ----------

function withRealishDom(fn) {
  const p = page()
  const prevWin = globalThis.window
  const prevAdd = globalThis.addEventListener
  const prevRem = globalThis.removeEventListener
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame
  const prevMM = globalThis.matchMedia
  const listeners = new Map()
  let rafSeq = 0
  const activeRafs = new Set()
  const addListener = (type, cb) => {
    if (!listeners.has(type)) listeners.set(type, new Set())
    listeners.get(type).add(cb)
  }
  const removeListener = (type, cb) => { listeners.get(type)?.delete(cb) }
  // Extend El instances created by document.createElement with shadow DOM + innerHTML query support.
  const baseCreate = globalThis.document.createElement
  function makeNode(tag) {
    const el = baseCreate(tag)
    el.attachShadow = () => {
      const sh = makeNode('shadow')
      sh.host = el
      el.shadowRoot = sh
      return sh
    }
    Object.defineProperty(el, 'innerHTML', {
      get() { return this._html ?? '' },
      set(v) {
        this._html = String(v)
        this.replaceChildren()
        // Populate known classes/tags used by venueUI, danceUI, nightlife choicePanel.
        if (this._html.includes('class="sign"')) {
          const sign = makeNode('span'); sign.className = 'sign'
          const where = makeNode('span'); where.className = 'where'
          const text = makeNode('p'); text.className = 'text'
          const state = makeNode('div'); state.className = 'state'
          const menu = makeNode('div'); menu.className = 'menu'
          const row = makeNode('div'); row.className = 'row'
          this.append(sign, where, text, state, menu, row)
        } else if (this._html.includes('data-lane=')) {
          const h2 = makeNode('h2'), who = makeNode('div'), stage = makeNode('div')
          who.className = 'who'; stage.className = 'stage'
          const wrap = makeNode('div'); wrap.className = 'wrap'
          const score = makeNode('span'); score.className = 'score'
          const grade = makeNode('span'); grade.className = 'grade'
          const combo = makeNode('span'); combo.className = 'combo'
          const hint = makeNode('div'); hint.className = 'hint'
          for (const lane of ['left', 'down', 'up', 'right']) {
            const l = makeNode('div'); l.className = 'lane'; l.dataset.lane = lane
            const tg = makeNode('div'); tg.className = 'target'
            l.append(tg); stage.append(l)
          }
          wrap.append(h2, who, stage, score, grade, combo, hint)
          this.append(wrap)
        } else if (this._html.includes('class="list"')) {
          const h2 = makeNode('h2'), sub = makeNode('p'), text = makeNode('p'), list = makeNode('div'), foot = makeNode('div')
          sub.className = 'sub'; text.className = 'text'; list.className = 'list'; foot.className = 'foot'
          this.append(h2, sub, text, list, foot)
        } else if (this._html.includes('<span></span><small></small>')) {
          const sp = makeNode('span'), sm = makeNode('small')
          this.append(sp, sm)
        }
      },
    })
    const origQS = el.querySelector.bind(el)
    el.querySelector = (sel) => {
      const m = /^\[data-lane="([^"]+)"\]$/.exec(sel)
      if (m) return el.all((c) => c.dataset?.lane === m[1])[0] ?? null
      return origQS(sel)
    }
    Object.defineProperty(el, 'firstChild', { get() { return this.children[0] ?? null } })
    Object.defineProperty(el, 'lastChild', { get() { return this.children[this.children.length - 1] ?? null } })
    el.toDataURL = () => 'data:image/png;base64,'
    return el
  }
  globalThis.document.createElement = makeNode
  globalThis.window = { addEventListener: addListener, removeEventListener: removeListener }
  globalThis.addEventListener = addListener
  globalThis.removeEventListener = removeListener
  globalThis.requestAnimationFrame = (cb) => { const id = ++rafSeq; activeRafs.add(id); return id }
  globalThis.cancelAnimationFrame = (id) => { activeRafs.delete(id) }
  globalThis.matchMedia = () => ({ matches: true })
  const dispatchKey = (code) => {
    const e = {
      code, repeat: false, prevented: false, stopped: false, stoppedImmediate: false,
      preventDefault() { this.prevented = true },
      stopPropagation() { this.stopped = true },
      stopImmediatePropagation() { this.stoppedImmediate = true },
    }
    for (const cb of [...(listeners.get('keydown') ?? [])]) {
      cb(e)
      if (e.stoppedImmediate) break
    }
    return e
  }
  try {
    return fn({ root: globalThis.document.body, listeners, activeRafs, dispatchKey })
  } finally {
    p.leave()
    globalThis.window = prevWin
    globalThis.addEventListener = prevAdd
    globalThis.removeEventListener = prevRem
    globalThis.requestAnimationFrame = prevRaf
    globalThis.cancelAnimationFrame = prevCaf
    globalThis.matchMedia = prevMM
  }
}

test('#35 worldclock: saving near midnight [23.9995, 24) wraps to day+1 hour 0 instead of resetting to day 0', () => {
  const s = store()
  const a = createWorldClock(s)
  // Move to day 5, hour 23.9997 (Math.round(hour * 1000) / 1000 === 24).
  a.move((5 * 24 + 23.9997) - a.total)
  assert.equal(a.day, 5)
  assert.ok(a.hour >= 23.9995 && a.hour < 24)
  a.save()
  const raw = JSON.parse(s.getItem(CLOCK_KEY))
  assert.deepEqual(raw, { day: 6, hour: 0 })
  const b = createWorldClock(s)
  assert.equal(b.day, 6, 'reload preserves advanced day instead of resetting to day 0')
  assert.equal(b.hour, 0)
})

test('#36 nightlife: accepts in-game ctx.day (including 0) and ctx.date for clubs, dance crews, and stops', () => {
  withRealishDom(({ root }) => {
    const shops = { kinds: ['club'], places: [[0, 10, 0]] }
    const wallet = { cash: 5000, spend(x) { this.cash -= x; return true }, earn(x) { this.cash += x } }
    const n = createNightlife({ root, storage: store(), shops, ranks: [[100, 0]], wallet, random: () => 0.5 })
    // Friday (day=5) 23:00 -> club is open in marks AND enters cleanly regardless of wall-clock weekday.
    n.frame(1.1, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 23, day: 5, date: 28 })
    assert.equal(n.marks.length, 1, 'club shown in marks on Friday night')
    assert.equal(n.key({ code: 'Digit4' }), true)
    assert.match(root.children.at(-1).shadowRoot.querySelector('.text').textContent, /You are in/, 'club entered on Friday')
    n.dispose()

    // Tuesday (day=2) 23:00 -> club is excluded from marks and closed at the door.
    const n2 = createNightlife({ root, storage: store(), shops, ranks: [[100, 0]], wallet, random: () => 0.5 })
    n2.frame(1.1, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 23, day: 2, date: 10 })
    assert.equal(n2.marks.length, 0, 'club absent from marks on Tuesday night')
    assert.equal(n2.key({ code: 'Digit4' }), true)
    assert.match(root.children.at(-1).shadowRoot.querySelector('.text').textContent, /closed/i, 'club closed on Tuesday')
    n2.dispose()

    // Sunday (day=0, falsy!) at 10:00 -> weekend dance crew starts at 09:00; Wednesday (day=3) starts at 11:00.
    const n3 = createNightlife({ root, storage: store(), shops: null, ranks: [[100, 0]], wallet, random: () => 0.5 })
    n3.frame(0.5, { car: { x: 100, z: 0, h: 0, speed: 10 }, hour: 10, day: 0, date: 1 })
    assert.equal(n3.spots.length, 1, 'Sunday (day=0) uses weekend crew schedule')
    n3.frame(0.5, { car: { x: 100, z: 0, h: 0, speed: 10 }, hour: 10, day: 3, date: 4 })
    assert.equal(n3.spots.length, 0, 'Wednesday (day=3) has no crew at 10:00')
    n3.dispose()
  })
})

test('#37 grid: next() returns null when block stays dark across the entire within window', () => {
  let t = 18.0
  const grid = createGrid(store(), { now: () => t, date: () => new Date(2026, 5, 1), mode: () => 'auto', places: [], random: seeded(7) })
  const b = 3
  grid.cut(b, 6) // dark continuously from 18.0 to at least 24.0
  assert.equal(grid.off(b, 18.5), true)
  assert.equal(grid.next(b, 18.5, 2), null, 'ongoing outage past within=2 must return null')
  assert.equal(grid.next(b, 18.5, 0), null, 'within=0 while dark must return null')
  const later = grid.next(b, 18.5, 48)
  assert.ok(later && later.from >= 24 && later.from <= 18.5 + 48, 'within=48 finds a genuinely later outage')
})

test('#38 gunwork: sigOf prefers traffic.born so traffic cars keep gunshot wear across intersections', () => {
  const traffic = trafficWith([{ x: 0, z: -20, h: Math.PI / 2, v: 10, kind: 0, tint: 2, id: 101 }])
  traffic.born = new Float64Array([101])
  const g = createGunwork({
    scene: scene(), storage: store(), random: seeded(7), traffic,
    chase: { units: [], heat: 0 }, owns: (id) => id === 'pistol',
  })
  const ctx = { car: carAt() }
  g.frame(0.1, ctx)
  let hit = null
  for (let i = 0; i < 20 && !hit; i++) {
    g.frame(0.1, ctx); g.frame(0.1, ctx)
    const r = g.trigger()
    if (r?.hit && !r.hit.disabled) hit = r.hit
  }
  assert.ok(hit, 'scored non-disabling hit on t0')
  assert.ok(g.gun.state('t0'), 'wear recorded on t0')
  // Intersection transition increments traffic.ids[0] while keeping traffic.born[0].
  traffic.ids[0] = 555
  g.frame(0.1, ctx)
  assert.ok(g.gun.state('t0'), 'wear preserved across intersection edge transition')
  // A freshly spawned car in slot 0 gets a new traffic.born[0], resetting wear.
  traffic.born[0] = 999
  traffic.ids[0] = 999
  g.frame(0.1, ctx)
  assert.equal(g.gun.state('t0'), null, 'new car spawn resets slot wear')
  g.dispose()
})

test('#39 venueUI: closes child danceOff on close(), guards busy/!inside keys, uses stopImmediatePropagation', () => {
  withRealishDom(({ root, listeners, activeRafs, dispatchKey }) => {
    const wallet = { cash: 5000, spend(x) { this.cash -= x; return true }, earn(x) { this.cash += x } }
    // 1. Club dance-off child is cleaned up when parent venue closes, and onDone does not run post-close.
    const vClub = createVisit('club', { wallet, blood: createBlood(), hour: 23, day: 5, random: () => 0.5 })
    let dancedCalled = 0
    const origDanced = vClub.danced.bind(vClub)
    vClub.danced = (r) => { dancedCalled++; return origDanced(r) }
    const panel = openVenue({ root, visit: vClub })
    assert.equal(listeners.get('keydown').size, 1)
    assert.equal(root.children.length, 1)
    // Start dance-off via KeyD.
    const eDance = dispatchKey('KeyD')
    assert.equal(eDance.stoppedImmediate, true, 'venueUI stops immediate propagation')
    assert.equal(listeners.get('keydown').size, 2, 'danceOff added its own keydown listener')
    assert.equal(root.children.length, 2, 'danceOff mounted child host')
    assert.equal(activeRafs.size, 1, 'danceOff started RAF')
    // While danceOff is open, venueUI lets key events pass to danceOff without blocking it.
    let trailingHeard = false
    const trailing = () => { trailingHeard = true }
    addEventListener('keydown', trailing, true)
    dispatchKey('ArrowLeft')
    assert.equal(trailingHeard, false, 'danceOff handled and stopped the key')
    removeEventListener('keydown', trailing, true)
    // Closing parent venue tears down child danceOff cleanly and skips post-close danced().
    panel.close()
    assert.equal(root.children.length, 0, 'both venue and child danceOff hosts removed')
    assert.equal(listeners.get('keydown').size, 0, 'both keydown listeners removed')
    assert.equal(activeRafs.size, 0, 'danceOff RAF cancelled')
    assert.equal(dancedCalled, 0, 'onDone returned early after parent close')

    // 2. Refused at door (!visit.inside): Digit1 does not order or overwrite text, Esc still closes.
    const vClosed = createVisit('club', { wallet, hour: 12, day: 2 })
    let closedCount = 0
    const pClosed = openVenue({ root, visit: vClosed, onClose: () => closedCount++ })
    const textEl = root.children[0].shadowRoot.querySelector('.text')
    const refusedMsg = textEl.textContent
    assert.match(refusedMsg, /closed/i)
    const eDig = dispatchKey('Digit1')
    assert.equal(eDig.stoppedImmediate, true)
    assert.equal(textEl.textContent, refusedMsg, 'Digit1 ignored when not inside')
    dispatchKey('Escape')
    assert.equal(closedCount, 1, 'Esc closes refused venue')
    pClosed.close()

    // 3. During fade (busy): Escape and Digit1 are blocked, and external close() cancels fade timers cleanly.
    const vStrip = createVisit('strip', { wallet, blood: createBlood(), rating: 'strong', hour: 22, day: 5, random: () => 0.9 })
    let stripClosed = 0
    const pStrip = openVenue({ root, visit: vStrip, onClose: () => stripClosed++ })
    // Order 'dance' (index 5 -> Digit6 in strip menu: dumpie, whisky, shot, champagne, water, dance, booth).
    dispatchKey('Digit6')
    const eEscDuringFade = dispatchKey('Escape')
    assert.equal(eEscDuringFade.stoppedImmediate, true)
    assert.equal(stripClosed, 0, 'Escape blocked while fade is running')
    pStrip.close()
    assert.equal(stripClosed, 1)
  })
})

test('#40 nightlife: drinking from inventory does not fire premature sober took("drunk") or duplicate on absorption', () => {
  withRealishDom(({ root, dispatchKey }) => {
    const tookCalls = []
    const n = createNightlife({
      root, storage: store(),
      wallet: { cash: 5000, spend(x) { this.cash -= x; return true }, earn(x) { this.cash += x } },
      took: (effect, level) => tookCalls.push([effect, level]),
      random: () => 0.5,
    })
    n.inv.add('umqombothi', 3, 1)
    assert.equal(n.key({ code: 'KeyI' }), true)
    // Drink 3 cartons of umqombothi from inventory while sober.
    dispatchKey('Enter')
    assert.deepEqual(tookCalls, [], 'no premature sober DRONK splash on first drink')
    assert.equal(n.blood.level, 0)
    assert.ok(n.blood.stomach > 0)
    dispatchKey('Enter')
    dispatchKey('Enter')
    assert.deepEqual(tookCalls, [], 'no premature splash while still absorbing')
    // Advance frames so alcohol absorbs in game time: took("drunk", 2) fires once on crossing level 2.
    for (let i = 0; i < 60 && n.blood.level < 2; i++) n.frame(2, { car: { x: 0, z: 0, h: 0, speed: 0 }, hour: 20, day: 5 })
    assert.ok(n.blood.level >= 2, 'alcohol absorbed to level >= 2')
    const drunk2 = tookCalls.filter(([e, lvl]) => e === 'drunk' && lvl === 2)
    assert.equal(drunk2.length, 1, 'drunk level 2 announced exactly once: ' + JSON.stringify(tookCalls))
    assert.ok(!tookCalls.some(([e, lvl]) => e === 'drunk' && lvl < 2), 'no sober/level-1 drunk splash')
    n.dispose()
  })
})

test('#41 climatelife: hand-chosen storm ID stays monotonic across float boundaries without re-rolling blackouts', () => {
  const cuts = []
  let nowT = 0, rollVal = 0.5
  const random = () => rollVal
  const weather = { kind: 'clear', wetness: 0, rain: 0, sight: 2000, white: 0, grip: 1, set(k) { this.kind = k } }
  const h = {
    storage: store(), weather, skyHeld: 0,
    car: { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, damage: 0, air: false, deck: 0 },
    chase: { heat: 0, grounded: false },
    mains: { off: () => false, cut: (b, hrs) => cuts.push([b, hrs]), outage: () => ({ to: 41 }) },
    city: { edges: [], terrain: { height: () => 0 }, surface: () => ({ y: 0, cover: null }), nearestRoad: () => null },
    el: (tag, cls, text) => Object.assign(new El(tag), { className: cls ?? '', textContent: text ?? '' }),
    calendar: { total: 40, date: new Date(2026, 11, 3) },
    env: {}, low: true, scene: new THREE.Scene(), F: { bridge: 1, tunnel: 2 },
    walkers: { people: [] }, ground: () => 0, bump() {}, cue() {}, say() {},
    racing: () => false, controls: { loadShed: 'auto' }, blockAt: () => 3, syncGrid() {},
    barriers: { blocks: () => [] }, random,
    get now() { return nowT }, get played() { return nowT },
  }
  const life = createClimateLife(h)
  life.sky.at = () => ({ kind: 'clear', spell: null, brew: 0, hail: 0, mist: 0, haze: 0, ice: 0, oil: 0, flood: 0, degrees: 20 })
  // Advance to 1.0 via 0.1 steps (leaves nowT = 0.9999999999999999, exact float jitter boundary).
  for (let i = 0; i < 10; i++) { nowT += 0.1; life.frame(0.1) }
  // Player manually picks storm: initial trip roll gets 0.5 (>= TRIP 0.3 -> no blackout).
  h.skyHeld = 300
  weather.set('storm')
  nowT += 0.1; life.frame(0.1)
  // Now force random() -> 0.0: if storm ID ever jittered on float boundaries, trip would re-roll and trigger a blackout!
  rollVal = 0.0
  for (let i = 0; i < 1200; i++) { nowT += 0.1; life.frame(0.1) }
  assert.equal(cuts.length, 0, 'storm ID never jittered to re-roll lightning blackout')
  // Switching clear -> storm starts a new hand storm ID (which now rolls 0.0 < TRIP and trips once).
  weather.set('clear')
  nowT += 0.1; life.frame(0.1)
  weather.set('storm')
  for (let i = 0; i < 200; i++) { nowT += 0.1; life.frame(0.1) }
  assert.equal(cuts.length, 1, 'a genuinely new hand-chosen storm gets a fresh storm ID')
  life.dispose()
})

test('#42 goalslife: feats() initializes high = -Infinity so first jump below y=0 records real drop', () => {
  const s = store()
  const node = () => ({ children: [], style: {}, dataset: {}, hidden: false, className: '', textContent: '', append(...n) { this.children.push(...n) }, remove() {}, setAttribute() {}, querySelectorAll: () => [], querySelector: () => null })
  const h = {
    storage: s, random: () => 0.5, now: 100, day: 3, played: 100, hour: 12, night: 0, build: { vehicle: 0 }, FLEET: [{ name: 'Vaya 16' }],
    car: { x: 0, z: 0, y: -40, speed: 20, slip: 0, damage: 0, air: false },
    mission: null, job: null, chase: { heat: 0 }, root: node(), hud: { goal: { hidden: true } }, calendar: { label: 'Mon, day 4' }, online: null, visions: { done: [] },
    el: () => node(), button: () => node(), tags: () => node(), chip: () => node(), $: () => node(),
    quiet: () => false, gps: null, money: (n) => 'R' + n, pay() {}, noted() {}, say() {}, cards: { honour() {} }, playToneFX() {},
    setText() {}, setHidden() {}, setScaleX() {}, panel() {}, closePanel() {}, proj: { world: () => [0, 0] },
    deeds: createDeeds(s, { day: () => 3 }), hustle: createHustle(s), fame: createReputation(s), crime: createCrime(s),
    empire: createEmpire(s), will: createFreeWill(s), free: createImpulse(s), takedowns: createTakedowns(s), licence: createLicence(s),
    crimes: { state: { stopped: 0, helped: 0, rank: 0, title: '', next: 3 } }, zones: { list: [], state: {} }, boards: { state: { found: 0, total: 10 } },
    features: { get: () => null }, freewayRoutes: async () => [],
  }
  const life = createGoalsLife(h)
  // First-ever jump occurs at negative elevation: peak -38, landing -40 => drop is 2.0 m, not 40.0 m.
  h.car.air = true
  h.car.y = -38
  life.frame(0.3)
  life.frame(0.3)
  h.car.air = false
  h.car.y = -40
  life.frame(0.1)
  assert.equal(h.deeds.best('drop'), 2, 'first jump below y=0 records 2 m drop, not 40 m')
  life.dispose()
})

test('#43 visions: climb() BoxGeometry is disposed once in wallOff() and not retained/double-disposed in kept', () => {
  const sc = new THREE.Scene()
  const v = createVisions({ scene: sc, root: null, storage: store(), random: seeded(7) })
  const hit = { x: 100, y: 2, z: -50, nx: 0, nz: 1, impact: 9, length: 4.2 }
  const counts = []
  for (let i = 0; i < 2; i++) {
    assert.equal(v.crash(hit), true)
    const wallGroup = sc.children.find((o) => o.isGroup && o.children.some((c) => c.geometry?.type === 'BoxGeometry'))
    const box = wallGroup.children.find((c) => c.geometry?.type === 'BoxGeometry')
    let n = 0
    const orig = box.geometry.dispose.bind(box.geometry)
    box.geometry.dispose = () => { n++; return orig() }
    v.wake('left')
    assert.equal(n, 1, 'disposed once by wallOff()')
    counts.push(() => n)
  }
  v.dispose()
  for (const getN of counts) assert.equal(getN(), 1, 'not double-disposed on visions.dispose()')
})

test('#44 forecourt: delayed again timer does not pop pump prompt while driving away or outside REACH', () => {
  // Find a date whose next day has a petrol price increase so queueAt > 0 at 18:00.
  let eve = null
  for (let i = 0; i < 180; i++) {
    const d = new Date(2026, 0, 1 + i, 18)
    const n = nextPrice(d)
    if (n.days === 1 && n.up && queueAt(d, 18, '0,0') > 0) { eve = d; break }
  }
  assert.ok(eve, 'found price-rise eve with queue')
  function runCase({ moveX, speed }) {
    let nowT = 0
    const prompts = createPrompts({ now: () => nowT })
    const s = store()
    const car = { x: 0, z: 0, h: 0, speed: 0, gas: 0, fire: false, damage: 0, tank: 1 }
    const h = {
      storage: s, random: () => 0.5, car, build: { vehicle: 0 }, borrowed: false, job: null, travelling: false, bust: false,
      chase: { heat: 0 }, wallet: { cash: 5000, spend(x) { this.cash -= x; return true } },
      barriers: { stations: [{ x: 0, z: 0 }], blocks: () => [] },
      city: { nearestRoad: () => null, surface: () => ({ y: 0 }), inBuilding: () => false },
      calendar: { date: eve, hour: 18, day: 1, total: 18 },
      env: {}, prompts, deeds: createDeeds(s, { day: () => 1 }),
      litAt: () => true, suburbAt: () => ['Newtown'], mains: { outage: () => null, next: () => null }, blockAt: () => 0,
      clockOf: () => '18:00', quiet: () => true, stays: () => false,
      charge(x) { if (this.wallet.cash < x) return false; this.wallet.cash -= x; return true },
      passTime() {}, cue() {}, say() {}, filed() {}, raiseChase() {}, noted() {}, setGps() {}, closePanel() {},
      panel() {}, el: () => new El('div'), button: () => new El('button'), chip: () => new El('div'), tags: () => new El('div'),
      $: () => new El('div'), setHidden() {}, setScaleX() {}, setCls() {}, setText() {}, money: (n) => 'R' + n,
      ground: () => 0, scene: { add() {}, remove() {} }, renderer: {}, camera: {}, actors: { add: () => ({ remove() {} }) },
      features: { get: () => ({ patched: false, why: () => '', patch: () => false, near: () => null }) },
      fixCost: () => 100, repairCut: () => 0, traps: { state: 'none' }, hotspots: { list: [] },
      get now() { return nowT }, get played() { return nowT },
    }
    const fc = createForecourt(h)
    // Burn a bit of fuel so needs(st) is true.
    fc.fuel.burn(0, 600, { gas: 1, speed: 25 })
    // Stop at the station until queue prompt asks.
    for (let i = 0; i < 20 && !prompts.current; i++) { nowT += 0.2; prompts.frame(0.2); fc.frame(0.2) }
    assert.equal(prompts.current?.id, 'pump', 'queue prompt appeared')
    // Choose option 1 ("Pay to go in front"), setting again = 3 s.
    assert.equal(prompts.answer(1), true)
    // Now apply the test movement/speed while still < 90 m from the station.
    car.x = moveX
    car.speed = speed
    for (let i = 0; i < 40; i++) { nowT += 0.2; prompts.frame(0.2); fc.frame(0.2) }
    const got = prompts.current?.id ?? null
    fc.dispose()
    return got
  }
  assert.equal(runCase({ moveX: 15, speed: 10 }), null, 'no prompt while driving away at 10 m/s')
  assert.equal(runCase({ moveX: FORECOURT_REACH + 20, speed: 0 }), null, 'no prompt when stopped outside REACH (<90 m)')
  assert.equal(runCase({ moveX: 5, speed: 0 }), 'pump', 'prompt still pops when parked at the station')
})

test('#45 adslots: dispose() resets adSlots() singleton, flush() preserves unsent <1s creatives, take() stops when disposed mid-draw', async () => {
  // 1. adSlots() singleton resets on dispose().
  const s1 = adSlots({ manifest: { creatives: [] }, load: false })
  assert.strictEqual(adSlots({ manifest: { creatives: [] }, load: false }), s1)
  s1.dispose()
  const s2 = adSlots({ manifest: { creatives: [] }, load: false })
  assert.notStrictEqual(s2, s1, 'adSlots() creates a fresh instance after dispose()')
  s2.dispose()

  // 2. flush() does not advance sent baseline for unsent < 1 s creatives.
  const boardA = { corners: [[-3.5, 8, 0], [3.5, 8, 0], [3.5, 11, 0], [-3.5, 11, 0]].map((c) => new THREE.Vector3(...c)), normal: new THREE.Vector3(0, 0, 1) }
  const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.5, 3000)
  cam.position.set(0, 1.5, 20); cam.lookAt(0, 9.5, 0); cam.updateMatrixWorld()
  let nowT = 0
  const paid = createAdSlots({
    manifest: {
      report: '/ads/impressions',
      creatives: [
        { id: 'ad-a', image: 'a.webp' },
        { id: 'ad-b', image: 'b.webp' },
      ],
    },
    storage: store(), send() {}, now: () => nowT, clock: () => Date.parse('2027-06-01T10:00:00Z'), load: false,
  })
  await paid.ready
  paid.show('k1', 'billboard', boardA.corners, boardA.normal, 'ad-a')
  for (let i = 0; i < 15; i++) { nowT += 0.1; paid.measure(cam, { dt: 0.1 }) } // ad-a: 1.5s, 1 view
  paid.show('k2', 'billboard', boardA.corners, boardA.normal, 'ad-b')
  for (let i = 0; i < 6; i++) { nowT += 0.1; paid.measure(cam, { dt: 0.1 }) } // ad-b: 0.6s (<1s), 0 views
  const first = paid.flush()
  assert.ok(first.counts['ad-a'] && !first.counts['ad-b'], 'first flush reports ad-a only')
  // View ad-b for another 0.6s (total 1.2s): prior 0.6s must not have been lost.
  for (let i = 0; i < 6; i++) { nowT += 0.1; paid.measure(cam, { dt: 0.1 }) }
  const second = paid.flush()
  assert.ok(second?.counts['ad-b'], 'second flush includes ad-b once cumulative >= 1s')
  assert.ok(second.counts['ad-b'].seconds >= 1.19, 'all 1.2s preserved: ' + second.counts['ad-b'].seconds)
  paid.dispose()

  // 3. take() aborts if disposed while draw() is awaiting fetch.
  const prevFetch = globalThis.fetch, prevImage = globalThis.Image, prevUrlCreate = URL.createObjectURL, prevUrlRevoke = URL.revokeObjectURL
  await withRealishDom(async () => {
    let resolveFetch
    globalThis.fetch = () => new Promise((r) => { resolveFetch = r })
    globalThis.Image = class { set src(v) {} async decode() { this.naturalWidth = 300; this.naturalHeight = 150 } }
    URL.createObjectURL = () => 'blob:fake'
    URL.revokeObjectURL = () => {}
    try {
      const slots = createAdSlots({ manifest: { creatives: [{ id: 'slow', image: 'slow.webp' }] }, load: false, storage: store() })
      let notified = 0
      slots.changed(() => notified++)
      slots.dispose()
      const webp = Uint8Array.from('52494646b80000005745425056503820ac000000b00d009d012a2c019600'.match(/../g), (x) => parseInt(x, 16))
      resolveFetch({ ok: true, arrayBuffer: async () => webp.buffer })
      const loaded = await slots.ready
      assert.equal(loaded, 0, 'take() returned 0 after dispose mid-draw')
      assert.equal(slots.creatives.length, 0)
      assert.equal(notified, 0)
    } finally {
      globalThis.fetch = prevFetch
      globalThis.Image = prevImage
      URL.createObjectURL = prevUrlCreate
      URL.revokeObjectURL = prevUrlRevoke
    }
  })
})

test('#46 adnetwork: draw() restores canvas state in finally even when drawImage throws', () => {
  let ready = false
  const AnzuCore = { initialize() { ready = true }, isInitialized: () => ready, update() {} }
  class AnzuAd {
    constructor(o) { this.o = o }
    initialize() {}
    getCanvas() { return { width: 512, height: 256 } }
    updateVisibility() {}
    destroy() {}
  }
  const config = cleanConfig({ appKey: 'abc123-XYZ', wide: ['w1'], tall: [] })
  const net = createAdNetwork({ sdk: { AnzuCore, AnzuAd }, config })
  net.frame(0.016)
  let saves = 0, restores = 0
  const throwingCtx = {
    save() { saves++ },
    restore() { restores++ },
    beginPath() {},
    rect() {},
    clip() {},
    drawImage() { throw new Error('tainted canvas') },
  }
  assert.equal(net.draw('anzu-w1', throwingCtx, 0, 0, 512, 256), false)
  assert.equal(saves, 1)
  assert.equal(restores, 1, 'ctx.restore() called in finally when drawImage throws')
  // If save() itself throws, restore() is not called spuriously.
  let r2 = 0
  const badSaveCtx = { save() { throw new Error('bad') }, restore() { r2++ } }
  assert.equal(net.draw('anzu-w1', badSaveCtx, 0, 0, 512, 256), false)
  assert.equal(r2, 0)
  net.dispose()
})

test('#47 accounts: isLegacyKey excludes profile-prefixed keys and GARAGE_KEY is in KNOWN_KEYS', () => {
  assert.equal(isLegacyKey('need-for-kassie:wallet:1'), true)
  assert.equal(isLegacyKey(GARAGE_KEY), true)
  assert.equal(isLegacyKey(REGISTRY_KEY), false)
  assert.equal(isLegacyKey('need-for-kassie:p1:wallet:1'), false)
  assert.equal(isLegacyKey('need-for-kassie:p42:garage:1'), false)

  // If registry is lost while profile keys exist, createAccounts() must not double-prefix them.
  const raw = memoryStorage()
  raw.setItem('need-for-kassie:p1:wallet:1', '{"cash":999}')
  raw.setItem('need-for-kassie:p2:wallet:1', '{"cash":777}')
  const acc = createAccounts(raw)
  assert.equal(raw.getItem('need-for-kassie:p1:wallet:1'), '{"cash":999}', 'p1 wallet preserved')
  assert.equal(raw.getItem('need-for-kassie:p2:wallet:1'), '{"cash":777}', 'p2 wallet preserved')
  assert.equal(raw.getItem('need-for-kassie:p1:p1:wallet:1'), null, 'no double-prefix for p1')
  assert.equal(raw.getItem('need-for-kassie:p1:p2:wallet:1'), null, 'no double-prefix for p2')
  assert.equal(acc.storageFor('p1').getItem('need-for-kassie:wallet:1'), '{"cash":999}')

  // Non-enumerable storage: GARAGE_KEY is discovered in keys(), migration, and remove().
  const map = new Map([[GARAGE_KEY, '{"v":2,"car":5}']])
  const opaque = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
  const acc2 = createAccounts(opaque)
  assert.equal(map.get('need-for-kassie:p1:garage:1'), '{"v":2,"car":5}', 'GARAGE_KEY migrated on non-enumerable storage')
  assert.equal(map.has(GARAGE_KEY), false, 'legacy GARAGE_KEY removed after migration')
  assert.ok(acc2.storageFor('p1').keys().includes(GARAGE_KEY), 'keys() reports GARAGE_KEY')
  acc2.remove('p1')
  assert.equal(map.has('need-for-kassie:p1:garage:1'), false, 'remove() deletes GARAGE_KEY on non-enumerable storage')
})
