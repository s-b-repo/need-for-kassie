// Targeted regression tests for Group 4 verified bugs (#16 through #34) + guild.setMe() API (#61).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { El, page } from './fakedom.mjs'
import { createPapers } from '../public/papers.js'
import { createMoney, WASH } from '../public/money.js'
import { createSugarLife } from '../public/sugarlife.js'
import { SUGAR_KEY, REST, BOX } from '../public/mamasugar.js'
import { createProperty, PROPERTY_KEY, DAY, NO_STASH, PLOTS, LOCKUPS, HOMES, homeId, LEAVES } from '../public/property.js'
import { createPropertyLife } from '../public/propertylife.js'
import { createPropertyPages } from '../public/propertypages.js'
import { createGuild, GUILD_KEY, MAX_TX } from '../public/guild.js'
import { createStokvel, STOKVEL_KEY, ROUND, SIZE, TIERS, SAVED, TRUST } from '../public/stokvel.js'
import { createStokvelLife } from '../public/stokvellife.js'
import { createNetworkLife, WATCH } from '../public/networkLife.js'
import { createEmpire, EMPIRE_KEY } from '../public/empire.js'
import { createEmpireLife } from '../public/empireLife.js'
import { createTradeLife } from '../public/tradeLife.js'
import { KEY as TRADE_KEY } from '../public/trade.js'
import { createInventory } from '../public/inventory.js'
import { createPrompts } from '../public/prompts.js'

const mem = (o = {}) => {
  const m = new Map(Object.entries(o))
  return {
    m,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  }
}

const makeEl = (tag, cls = '', text = '') => {
  const e = new El(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
const makeBtn = (label, fn, cls = '') => {
  const b = makeEl('button', cls, label)
  b.onclick = fn
  return b
}
const makeChip = (a, b) => {
  const c = makeEl('span', 'rw-chip')
  c.append(makeEl('small', '', a), makeEl('b', '', b))
  return c
}
const makeArrow = () => {
  const a = makeEl('div')
  a.hidden = true
  a.firstChild = makeEl('span')
  return a
}
const onPage = (fn) => async () => {
  const p = page()
  try { await fn(p) } finally { p.leave() }
}

// ---------- Bug #16: papers.js hot-money washing deadlock with 0 owned fronts ----------

test('#16 papers.js: shows cousin car wash when hot money > 0 and empire.owned() is []', onPage(() => {
  const storage = mem()
  const book = createMoney(storage, { day: () => 1 })
  book.heat(100_000)
  const panelEl = makeEl('div')
  let rendered = []
  let paid = 0
  let officeOpens = 0
  const owned = []
  const h = {
    el: makeEl,
    button: makeBtn,
    chip: makeChip,
    money: (n) => 'R' + n,
    book,
    wallet: { cash: 5000 },
    empire: { owned: () => owned.slice() },
    fame: { level: 0 },
    JOBS: [],
    toasts: { log: [] },
    docket: { level: 0, title: 'Clean', points: 0, record: [], marked: 0, charges: {} },
    licence: { points: 0, owed: () => [], suspended: () => false, fades: () => 0, back: () => 0 },
    cases: { active: () => [], history: () => [] },
    features: {
      gather: () => [],
      get: (id) => (id === 'empire' ? { pages: { office: () => { officeOpens++ } } } : null),
    },
    $: () => panelEl,
    panel: (_title, nodes) => { rendered = nodes; panelEl.replaceChildren(...nodes); panelEl.hidden = false },
    closePanel: () => { panelEl.hidden = true },
    pay: (n) => { paid += n },
    payFines: () => {},
  }
  const papers = createPapers(h)
  papers.open('Money')
  const buttons0 = panelEl.querySelectorAll('button')
  const washBtn = buttons0.find((b) => b.textContent.includes('Wash R100000'))
  assert.ok(washBtn, 'cousin wash button must be shown when player owns 0 empire fronts')
  assert.ok(!buttons0.some((b) => b.textContent.includes('To your own wash')), 'must not redirect to Empire > Money with 0 fronts')
  washBtn.click()
  assert.equal(book.hot, 0)
  assert.equal(paid, 100_000 - Math.ceil(100_000 * WASH.fee))

  // Once the player owns a front, Papers > Money redirects to Empire > Money.
  book.heat(50_000)
  owned.push('plates')
  papers.open('Money')
  const buttons1 = panelEl.querySelectorAll('button')
  const redirectBtn = buttons1.find((b) => b.textContent.includes('To your own wash'))
  assert.ok(redirectBtn, 'redirect button must appear once an empire front is owned')
  redirectBtn.click()
  assert.equal(officeOpens, 1)
}))

// ---------- Bug #17: Mama Sugar soft-lock when leaving free roam / reloading mid-run ----------

test('#17 sugarlife.js: clears carrying in dispose() and clears stale persisted carrying on startup', () => {
  const mkHost = (storage, played) => ({
    storage,
    played,
    now: 0,
    random: () => 0.9,
    car: { x: 0, z: 0, speed: 0, h: 0 },
    city: {},
    chase: { heat: 0 },
    docket: { level: 0 },
    build: { vehicle: 0 },
    wallet: { cash: 5000 },
    el: makeEl,
    button: makeBtn,
    money: (n) => 'R' + n,
    $: () => ({ hidden: true }),
    prompts: { close() {}, ask() {} },
    say() {},
    quiet: () => true,
    stays: () => false,
    closePanel() {},
    setGps() {},
    charge: () => true,
    pay() {},
    cases: { text() {} },
    deeds: { add() {} },
    features: { get: () => null },
    playScene: () => false,
    actors: { add() {} },
    slowmo: { gain() {} },
    nightOut: { inv: createInventory(mem()) },
    scene: new THREE.Scene(),
    ground: () => 0,
  })

  // Case A: stale carrying persisted from a crash / hard reload without dispose().
  const crashStore = mem({
    [SUGAR_KEY]: JSON.stringify({ v: 1, state: 'open', runs: 1, owed: 0, carrying: 3, at: 1000, pot: 0, paid: 0, scenes: [] }),
  })
  const h1 = mkHost(crashStore, 5000)
  const life1 = createSugarLife(h1)
  assert.equal(life1.sugar.carrying, 0, 'startup clears stale carrying')
  h1.played += REST
  assert.equal(life1.sugar.ready, true, 'Mama Sugar becomes ready again after rest')

  // Case B: player leaves free roam mid-run -> dispose() clears carrying before save.
  const leaveStore = mem({ [SUGAR_KEY]: JSON.stringify({ v: 1, state: 'open', runs: 0, owed: 0, carrying: 0, at: 0, pot: 0, paid: 0, scenes: [] }) })
  const h2 = mkHost(leaveStore, 2000)
  const life2 = createSugarLife(h2)
  life2.sugar.took(3)
  assert.equal(life2.sugar.carrying, 3)
  assert.equal(life2.sugar.ready, false)
  life2.dispose()
  assert.equal(life2.sugar.carrying, 0, 'dispose() clears carrying')
  const reloaded = JSON.parse(leaveStore.getItem(SUGAR_KEY))
  assert.equal(reloaded.carrying, 0)
  h2.played += REST
  assert.equal(life2.sugar.ready, true)
})

// ---------- Bug #18: Property multi-day tick rates overcharging ----------

test('#18 property.js: multi-day tick emits rates once with total owed (no 1x+2x+3x overcharge)', () => {
  let played = 100
  const store = mem()
  const p = createProperty(store, { played: () => played, hours: () => 10, random: () => 0.99 })
  const wallet = { cash: 1e9, spend(n) { this.cash -= n; return true } }
  assert.ok(p.buy(homeId(HOMES[0]), wallet).ok) // rates: 20
  assert.ok(p.buy(homeId(HOMES.at(-1)), wallet).ok) // rates: 32000
  const dailyRates = HOMES[0].rates + HOMES.at(-1).rates // 32020

  // Jump 5 days (capped to 3 days in tick()).
  played += DAY * 5
  const news = p.tick()
  const rateEvents = news.filter((n) => n.type === 'rates')
  assert.equal(rateEvents.length, 1, 'must emit only one rates event after the multi-day loop')
  assert.equal(rateEvents[0].amount, dailyRates * 3, 'rates event must equal 3 days owed, not cumulative 6x')

  // Verify propertylife.js charges exact 3x via settle.
  let charged = 0
  for (const n of rateEvents) {
    charged += n.amount
    p.settle(true)
  }
  assert.equal(charged, dailyRates * 3)
  assert.equal(p.bill.owed, 0)
})

// ---------- Bug #19: Blocking host-tracked items from property shelf stashing ----------

test('#19 property.js & propertypages.js: blocks stashing pistol, bluelight, and dossier', onPage(() => {
  const store = mem()
  const p = createProperty(store, { played: () => 100, hours: () => 10, random: () => 0.9 })
  const wallet = { cash: 1e9, spend(n) { this.cash -= n; return true } }
  p.buy('newtown', wallet)

  for (const blocked of NO_STASH) {
    assert.equal(p.put('newtown', blocked, 1), 0, `rules.put must refuse ${blocked}`)
  }
  assert.deepEqual(p.stash('newtown'), [])
  assert.equal(p.put('newtown', 'kota', 2), 2, 'normal items still stash cleanly')

  // UI store tab: blocks before inv.remove is ever called.
  const inv = createInventory(mem())
  inv.add('pistol', 1, 0)
  inv.add('bluelight', 1, 0)
  inv.add('dossier', 1, 0)
  inv.add('kota', 1, 0)
  let removeCalls = []
  const trackedInv = {
    list: () => inv.list(),
    remove: (id, n) => { removeCalls.push(id); return inv.remove(id, n) },
    add: (id, n, v) => inv.add(id, n, v),
  }
  const panelEl = makeEl('div')
  const h = {
    el: makeEl,
    button: makeBtn,
    chip: makeChip,
    money: (n) => 'R' + n,
    wallet: { cash: 0 },
    book: { hot: 0 },
    build: { vehicle: 0, paint: 0 },
    chase: { heat: 0, seen: false },
    docket: { level: 0, title: 'Clean', marked: 0 },
    crime: { unlocked: () => true },
    nightOut: { inv: trackedInv },
    $: () => panelEl,
    panel: (_title, nodes) => { panelEl.replaceChildren(...nodes) },
    closePanel() {},
    say() {},
    board: '',
  }
  const life = {
    rules: p,
    title: () => 'Lock-up in Newtown',
    wallet,
    sleep: () => false,
    garage: () => ({ here: [], away: 0 }),
    take: () => false,
    answer: () => false,
    bank: () => 0,
    draw: () => 0,
    bought() {},
    changed() {},
    dist: () => 0,
    front: () => ({ x: 0, z: 0, h: 0 }),
    plots: new Map(),
    spots: [],
  }
  const pages = createPropertyPages(h, life)
  pages.open('newtown', 'store')
  const rows = panelEl.querySelectorAll('.pr-item')
  const findBtn = (label) => rows.find((r) => r.textContent.includes(label))?.querySelector('button')
  for (const label of ['Pistol', 'Blue light', 'Dossier']) {
    const b = findBtn(label)
    assert.ok(b, `${label} row should render`)
    assert.equal(b.disabled, true, `${label} stash button must be disabled`)
    assert.equal(b.textContent, 'Stays on you')
    b.click()
  }
  assert.deepEqual(removeCalls, [], 'inv.remove must never be called for pistol/bluelight/dossier')
  assert.equal(inv.count('pistol'), 1)
  assert.equal(inv.count('bluelight'), 1)
  assert.equal(inv.count('dossier'), 1)

  const kotaBtn = findBtn('Kota')
  assert.equal(kotaBtn.disabled, false)
  kotaBtn.click()
  assert.deepEqual(removeCalls, ['kota'])
  assert.equal(inv.count('kota'), 0)
}))

// ---------- Bug #20: Lock-up Paint Booth reachable with stars while unseen ----------

test('#20 propertylife.js: lock-up with fitted paint booth opens during chase when unseen', onPage(() => {
  const lockId = 'newtown'
  const plot = PLOTS.find((p) => p.id === lockId)
  const store = mem({
    [PROPERTY_KEY]: JSON.stringify({ v: 1, owned: [lockId], fit: { [lockId]: ['booth'] }, heat: { [lockId]: { finds: 0, until: 0, raid: 0, at: 0 } } }),
  })
  const prompts = createPrompts({ now: () => 10 })
  const panelEl = makeEl('div')
  panelEl.hidden = true
  let rebuilt = 0, adopted = 0
  const h = {
    mission: null,
    storage: store,
    played: 100,
    now: 10,
    hour: 12,
    night: 0,
    low: true,
    random: () => 0.5,
    calendar: { total: 10, day: 1 },
    scene: new THREE.Scene(),
    TILE: 500,
    ground: () => 0,
    litAt: () => true,
    patrolNear: () => false,
    car: { x: plot.x, z: plot.z, speed: 0, h: plot.h, damage: 0, hidden: false },
    city: { plots: PLOTS.map((p) => ({ ...p, way: { down: false } })), has: () => true, surface: () => ({ y: 0 }), inBuilding: () => false, offRoad: () => 1 },
    hide: { spots: Object.keys(LOCKUPS).map((id) => ({ id, place: id, x: 0, z: 0 })), keeper: null },
    chase: { heat: 3, seen: false },
    build: { vehicle: 0, paint: 0 },
    borrowed: false,
    job: null,
    bust: null,
    wreck: 0,
    travelling: false,
    paused: false,
    cutting: false,
    netSquad: null,
    wallet: { cash: 10000 },
    book: { hot: 0, spend: () => false, heat() {} },
    docket: { level: 0, title: 'Clean', marked: 0, drop() {} },
    crime: { unlocked: () => true },
    shop: { adopt: () => { adopted++ } },
    rebuildPlayerCar: () => { rebuilt++ },
    el: makeEl,
    button: makeBtn,
    chip: makeChip,
    money: (n) => 'R' + n,
    prompts,
    $: () => panelEl,
    panel: (_title, nodes) => { panelEl.replaceChildren(...nodes); panelEl.hidden = false },
    closePanel: () => { panelEl.hidden = true },
    say() {},
    cue() {},
    charge: () => true,
    pay() {},
    quiet: () => false, // world.js quietNow() is ALWAYS false when chase.heat > 0
    staying: () => 'Lose KSS first',
    ownCars: () => [],
    cases: { text() {}, tail: null },
    deeds: { add() {} },
    features: { get: () => null, run() {} },
    board: '',
  }

  const life = createPropertyLife(h)
  // Step enough time for look() + kerb() to accumulate at > 1s.
  life.frame(0.6)
  life.frame(0.6)
  life.frame(0.6)
  assert.ok(prompts.current && prompts.current.id === 'property', 'lock-up prompt must open when unseen with fitted paint booth')
  assert.equal(prompts.current.options[0].label, 'Paint booth')
  assert.ok(!prompts.current.options.some((o) => o.label.includes('Sleep')), 'must not offer Sleep while chased')

  // Answering opens the Paint booth tab and allows free respray.
  assert.equal(prompts.answer(0), true)
  const swatches = panelEl.querySelector('.pr-paints')?.querySelectorAll('button') ?? []
  assert.ok(swatches.length > 1)
  swatches[2].click()
  assert.equal(h.build.paint, 2)
  assert.equal(adopted, 1)
  assert.equal(rebuilt, 1)

  // When spotted (chase.seen === true), prompt closes and does not open.
  panelEl.hidden = true
  h.chase.seen = true
  life.heard('hoot')
  life.frame(0.5)
  life.frame(0.5)
  assert.equal(prompts.current, null, 'must not open prompt while KSS can see player')
  life.dispose()
}))

// ---------- Bug #21 & #22: Mama Sugar boot-only space & preserving player Ledger sweetboxes ----------

test('#21 & #22 sugarlife.js: sizes load by boot space only and preserves player Ledger sweetboxes', () => {
  const storage = mem({
    [SUGAR_KEY]: JSON.stringify({ v: 1, state: 'open', runs: 10, owed: 0, carrying: 0, at: 0, pot: 0, paid: 0, scenes: ['sweets-first'] }),
  })
  const inv = createInventory(mem())
  // Vehicle 1 (hatch) has boot = 10, pocket = 6. Fill 4 boot units -> 6 boot units free (= 3 sweetboxes), 6 pocket units free (sp.free = 12).
  inv.add('smokes', 1, 1) // 4 boot units
  const sp = inv.space(1)
  assert.equal(sp.boot - sp.usedBoot, 6)
  assert.equal(sp.free, 12)

  let begun = null
  let endedArgs = null
  const h = {
    storage,
    played: 5000,
    now: 0,
    random: () => 0.99,
    car: { x: 0, z: 0, speed: 0, h: 0 },
    city: {},
    chase: { heat: 0 },
    docket: { level: 0 },
    build: { vehicle: 1 },
    borrowed: false,
    job: null,
    wallet: { cash: 5000 },
    el: makeEl,
    button: makeBtn,
    money: (n) => 'R' + n,
    $: () => makeArrow(),
    prompts: { close() {}, ask() {} },
    say() {},
    quiet: () => true,
    stays: () => false,
    closePanel() {},
    setGps() {},
    charge: () => true,
    pay() {},
    place: () => ({ name: 'Sandton', x: 3500, z: 0 }),
    begin: (def) => { begun = { step: 0, ...def }; h.job = begun },
    end: (won, why) => { endedArgs = { won, why } },
    guidance: () => null,
    beacon: { visible: false, position: { set() {} } },
    cases: { text() {} },
    deeds: { add() {} },
    features: { get: () => null },
    playScene: () => false,
    actors: { add() {} },
    slowmo: { gain() {} },
    nightOut: { inv },
    scene: new THREE.Scene(),
    ground: () => 0,
  }

  // #21: take() must offer 3 boxes (from boot free = 6), NOT 5 boxes (from sp.free = 12).
  const life = createSugarLife(h)
  life.take()
  assert.ok(begun, 'run must start instead of aborting with boot full')
  assert.equal(begun.boxes, 3)
  assert.equal(inv.count(BOX.id), 3)

  // Clean up run 1, then test #22 with player-owned sweetboxes in vehicle 0 (boot = 24).
  life.ended({ job: begun, won: true, paid: begun.pay })
  h.job = null
  h.played += REST
  h.build.vehicle = 0
  inv.remove('smokes', 1)
  inv.add(BOX.id, 2, 0) // Player bought 2 sweetboxes at The Ledger
  assert.equal(inv.count(BOX.id), 2)

  // Take a run with 2 owned boxes already in boot: stack cap is 8 -> max 6 more boxes.
  begun = null
  life.take()
  assert.ok(begun)
  assert.equal(begun.boxes, 6)
  assert.equal(begun.ownedBefore, 2)
  assert.equal(inv.count(BOX.id), 8)

  // Finishing the run removes only Mama Sugar's 6 boxes, keeping player's 2 Ledger boxes!
  life.ended({ job: begun, won: true, paid: begun.pay })
  h.job = null
  assert.equal(inv.count(BOX.id), 2, 'player Ledger sweetboxes must survive run win')

  // Aborting cleanly also preserves player's 2 Ledger boxes with 0 debt.
  h.played += REST
  begun = null
  life.take()
  assert.equal(inv.count(BOX.id), 8)
  life.ended({ job: begun, won: false })
  h.job = null
  assert.equal(inv.count(BOX.id), 2, 'player Ledger sweetboxes must survive clean abort')
  assert.equal(life.sugar.owed, 0)

  // Losing boxes mid-run (e.g. partial loss masked by ownedBefore) is detected by run() and triggers sugar.lost().
  h.played += REST
  begun = null
  endedArgs = null
  life.take()
  assert.equal(inv.count(BOX.id), 8)
  inv.remove(BOX.id, 2) // 6 left (< ownedBefore 2 + boxes 6 = 8)
  begun.run(0.1, begun)
  assert.equal(endedArgs?.won, false, 'run() must detect missing boxes even when count >= job.boxes')
  life.ended({ job: begun, won: false })
  assert.equal(life.sugar.owed, 2, 'lost boxes must incur debt')
  assert.equal(inv.count(BOX.id), 2, 'player Ledger boxes still preserved')
})

// ---------- Bug #23 & #61 API: guild.progressGoal > MAX_TX & guild.setMe(peerId) ----------

test('#23 guild.js: progressGoal accepts empire withdrawals > MAX_TX and clamps to goal target', () => {
  const store = mem()
  const g = createGuild(store, { now: () => 1_700_000_000_000, memberId: 'boss-1' })
  g.create({ name: 'Jozi Crew', tag: 'JZI' })

  const r = g.progressGoal('cash', MAX_TX + 1_500_000)
  assert.equal(r.ok, true)
  assert.equal(r.completedNow, true)
  assert.equal(r.goal.progress, r.goal.target)
  assert.equal(r.goal.done, true)
  assert.equal(g.snapshot().bank, r.goal.bonus)

  // Invalid amounts remain rejected, and deposit/withdraw still enforce MAX_TX.
  assert.equal(g.progressGoal('cash', 0).ok, false)
  assert.equal(g.progressGoal('cash', -10).ok, false)
  assert.equal(g.progressGoal('cash', 1.5).ok, false)
  assert.equal(g.deposit(MAX_TX + 1).ok, false)
})

test('#61 API guild.js: setMe(peerId) safely rebinds local me and migrates member entry without losing role/data', () => {
  const store = mem()
  let t = 1_700_000_000_000
  const hexA = 'a'.repeat(64)
  const hexB = 'b'.repeat(64)

  // Pre-creation rebind sets defaultId for create().
  const g0 = createGuild(mem(), { now: () => t })
  assert.equal(g0.me, 'local-player')
  assert.equal(g0.setMe('__proto__').ok, false)
  assert.equal(g0.setMe('bad id!').ok, false)
  const pre = g0.setMe(hexA)
  assert.equal(pre.ok, true)
  assert.equal(g0.me, hexA)
  assert.equal(g0.create({ name: 'Hex Crew', tag: 'HEX' }).guild.me, hexA)

  // Active guild migration preserves boss role, name, joinedAt, updates invite/rally/callout authorship, and persists.
  const g = createGuild(store, { now: () => t })
  g.create({ name: 'Soweto Kings', tag: 'SWT', founderName: 'Sbu' })
  g.invite(hexB, 'Thabo')
  g.rally('Sandton', 100, -200)
  g.callout('Pull up')
  const origJoined = g.snapshot().members['local-player'].joinedAt

  t += 5000
  const moved = g.setMe(hexA)
  assert.equal(moved.ok, true)
  assert.equal(moved.me, hexA)
  assert.equal(moved.previous, 'local-player')
  assert.equal(g.me, hexA)
  assert.equal(moved.guild.me, hexA)
  assert.equal(moved.guild.members['local-player'], undefined)
  assert.deepEqual(moved.guild.members[hexA], { id: hexA, name: 'Sbu', rank: 'boss', joinedAt: origJoined })
  assert.equal(moved.guild.invites[hexB].by, hexA)
  assert.equal(moved.guild.lastRally.by, hexA)
  assert.equal(moved.guild.lastCallout.by, hexA)

  // Reloading from storage keeps the migrated member and boss permissions.
  const reloaded = createGuild(store, { now: () => t })
  assert.equal(reloaded.me, hexA)
  assert.equal(reloaded.snapshot().members[hexA].rank, 'boss')
  assert.equal(reloaded.rename({ motto: 'Still boss' }).ok, true)

  // Peer P2P event emitted after setMe(hexA) is accepted by a peer guild containing hexA!
  const ev = reloaded.rally('Orlando Towers', 50, 75)
  assert.equal(ev.by, hexA)
  const peerGuild = createGuild(mem(), { now: () => t, memberId: hexB })
  peerGuild.join({
    guildId: reloaded.snapshot().id,
    name: reloaded.snapshot().name,
    tag: reloaded.snapshot().tag,
    members: reloaded.snapshot().members,
  })
  assert.equal(peerGuild.applyEvent(ev, hexA).ok, true)
  assert.equal(peerGuild.snapshot().lastRally.name, 'Orlando Towers')

  // Collision with existing lower-ranked member entry preserves boss rank.
  reloaded.acceptInvite(hexB)
  const collide = reloaded.setMe(hexB)
  assert.equal(collide.ok, true)
  assert.equal(collide.guild.members[hexB].rank, 'boss')
  assert.equal(collide.guild.members[hexA], undefined)
})

// ---------- Bug #24: Stokvel out() charges only received half-pot share ----------

test('#24 stokvel.js: leaving after half of a split pot settles against 0.5 pot, not full pot', () => {
  // Deterministic saved state: Ten Good Friends (tier 2, R5000/round, R50000 pot), split with member 1, player turn at round 1, partner at round 8.
  let played = 1000
  const saved = {
    v: 1, offered: true, tier: 2, round: 1, order: [2, 0, 3, 4, 5, 6, 7, 8, 1, 9],
    paid: false, warned: false, trust: 50, due: 1000 + ROUND, owes: 0, put: 1, auto: true,
    split: 1, got: 0, best: 2,
  }
  const store = mem({ [STOKVEL_KEY]: JSON.stringify(saved) })
  const p = { cash: 100_000, take(n) { if (n > this.cash) return false; this.cash -= n; return true } }
  const c = createStokvel(store, { played: () => played, random: () => 0.99, date: () => new Date(2026, 5, 10) })

  // Round 1 settles: player pays round 1 (put = 2) and receives HALF the pot (R25,000 = 5 rounds).
  played += ROUND
  const news = c.frame(p)
  const potEv = news.find((n) => n.type === 'pot')
  assert.equal(potEv.rand, TIERS[2].pot / 2)
  assert.equal(c.got, 0.5)

  // Leaving now with R0 cash: took 5 rounds, put in 2 rounds -> owes 3 * 5000 = R15,000 (NOT 8 * 5000 = R40,000!).
  const broke = { cash: 0, take: () => false }
  const res = c.leave(broke)
  assert.equal(res.debt, (5 - 2) * TIERS[2].rand)
  assert.equal(res.back, 0)

  // Case B: player paid 7 rounds and received only half pot (5 rounds) -> 0 debt, (7 - 5 - 1) * 5000 = R5,000 back!
  const store2 = mem({
    [STOKVEL_KEY]: JSON.stringify({ ...saved, round: 7, put: 7, got: 0.5 }),
  })
  const c2 = createStokvel(store2, { played: () => played, random: () => 0.99 })
  const res2 = c2.leave(broke)
  assert.equal(res2.debt, 0)
  assert.equal(res2.back, 1 * TIERS[2].rand)

  // Backward-compatible load of legacy boolean got: true -> full pot (10 rounds).
  const store3 = mem({
    [STOKVEL_KEY]: JSON.stringify({ ...saved, round: 3, put: 3, got: true }),
  })
  const c3 = createStokvel(store3, { played: () => played, random: () => 0.99 })
  assert.equal(c3.got, 1)
  assert.equal(c3.leave(broke).debt, (SIZE - 3) * TIERS[2].rand)
})

// ---------- Bug #25: networkLife.js stakeout night headlight check uses !car.dark ----------

test('#25 networkLife.js: nighttime stakeout detects headlights via !car.dark instead of non-existent controls.lights', async () => {
  const runWatch = async (dark) => {
    let job = null, ended = null
    const h = {
      nets: { standing: () => 0, fronts: [], list: [], war: { pair: null, side: null }, week: () => [], note: () => [] },
      NET: { ghost: { name: 'Ghost Plates', colour: '#6fd3ff', vehicle: 2 }, copper: { name: 'Copper Kings', colour: '#f0913c', vehicle: 3 } },
      car: { x: 25, z: 0, speed: 0, h: 0, dark },
      controls: {}, // real saFeatures.js controls has no .lights property
      night: 0.85,
      random: () => 0.5,
      played: 0,
      now: 0,
      city: { nearestRoad: () => ({ x: 0, z: 0 }) },
      beacon: { visible: false, position: { set() {} } },
      ground: () => 0,
      guidance: () => null,
      $: () => makeArrow(),
      closePanel() {},
      say() {},
      money: (n) => 'R' + n,
      el: makeEl,
      button: makeBtn,
      features: { get: () => null },
      chase: { heat: 0 },
      job: null,
      bust: null,
      wreck: 0,
      travelling: false,
      netSquad: null,
      mission: null,
      racing: () => false,
      begin: (def) => { job = { step: 0, ...def }; h.job = job },
      end: (won, why) => { ended = { won, why }; h.job = null },
    }
    const nl = createNetworkLife(h)
    await nl.start({ kind: 'watch', network: 'ghost', against: 'copper', name: 'Watch', pay: 1800, text: 'Watch', front: { x: 0, z: 0, label: 'Yard' } })
    assert.ok(job)
    // Simulate 15 seconds: initial look is 6s, then stare is 3s (nerve += dt*2 -> >= 3 in 1.5s when lights are on!).
    for (let i = 0; i < 150 && !ended; i++) job.run(0.1, job)
    return ended
  }

  const lightsOn = await runWatch(false)
  assert.equal(lightsOn?.won, false, 'headlights ON (!car.dark) at night must blow stakeout cover')
  assert.match(lightsOn.why, /know the car/)

  const lightsOff = await runWatch(true)
  assert.equal(lightsOff, null, 'headlights OFF (car.dark = true) at night must stay undetected')
})

// ---------- Bug #26: empire.js wash() top-up preserves washing.of ----------

test('#26 empire.js: wash() top-up accumulates washing.of so finished payout is positive and XP matches full batch', () => {
  const store = mem({ [EMPIRE_KEY]: JSON.stringify({ v: 1, achievements: { 'first-front': 1, launderer: 1 } }) })
  const e = createEmpire(store, { now: () => 1e12, random: () => 0.99, street: { calm: () => false } })
  e.buy('vault', () => true)
  const xpBefore = e.snapshot().xp
  assert.equal(e.wash(50_000, (n) => n).ok, true)

  // Tick until almost finished (< 1000 left, > 1 left).
  const ratePerSec = e.snapshot().wash.rate / 60
  const almostSec = Math.floor(49_000 / ratePerSec)
  e.tick(almostSec, { heat: 0, random: () => 0.99 })
  assert.ok(e.snapshot().wash.n >= 1 && e.snapshot().wash.n < 2000)

  // Top up with R1,000 while wash is still active.
  assert.equal(e.wash(1_000, (n) => n).ok, true)
  assert.equal(e.snapshot().wash.of, 51_000, 'washing.of must accumulate 50000 + 1000 = 51000')

  // Tick to completion and inspect washed event & XP.
  const evs = e.tick(120, { heat: 0, random: () => 0.99 })
  const washed = evs.find((x) => x.type === 'washed')
  assert.ok(washed)
  assert.equal(washed.gross, 51_000)
  assert.ok(washed.gross - washed.fee > 45_000, 'clean payout must never go negative')
  assert.equal(e.snapshot().xp - xpBefore, Math.floor(51_000 / 2_000))
})

// ---------- Bug #27: empire.js load() restores saved raid.rival and attackerName ----------

test('#27 empire.js: load() restores saved raid.rival and attackerName even with stub street: {}', () => {
  const store = mem()
  const e1 = createEmpire(store, {
    now: () => 1e12,
    random: () => 0.95,
    street: { calm: () => true, metres: () => 2000, rival: () => ({ id: 'line', name: 'The Long Line' }) },
  })
  e1.buy('vault', () => true)
  e1.tick(1200, { heat: 10, random: () => 0.95 })
  // Force high risk & spawn rival raid deterministically.
  let raid = null
  for (let i = 0; i < 300 && !raid; i++) {
    let call = 0
    const evs = e1.tick(15, { heat: 10, random: () => [0.0, 0.0, 0.99][call++ % 3] })
    raid = evs.find((x) => x.type === 'raid' && x.attacker === 'rival') ?? null
  }
  assert.ok(raid, 'rival raid spawned')
  assert.equal(raid.rival, 'line')
  assert.equal(raid.attackerName, 'The Long Line')
  e1.save()

  // Reload the exact way world.js L712 does: createEmpire(storage, { street: {} }) before empireLife wires rules.rival.
  const e2 = createEmpire(store, { now: () => 1e12, street: {} })
  const reloadedRaid = e2.snapshot().fronts.find((f) => f.id === 'vault').raid
  assert.equal(reloadedRaid.rival, 'line')
  assert.equal(reloadedRaid.attackerName, 'The Long Line')

  // Legacy save with rival: 'silk' and no attackerName also restores 'Silk Purse'.
  const raw = JSON.parse(store.getItem(EMPIRE_KEY))
  raw.fronts.vault.raid = { attacker: 'rival', rival: 'silk', demand: 5000, left: 100, deadline: 1e12 + 100000 }
  store.setItem(EMPIRE_KEY, JSON.stringify(raw))
  const e3 = createEmpire(store, { now: () => 1e12, street: {} })
  const legacyRaid = e3.snapshot().fronts.find((f) => f.id === 'vault').raid
  assert.equal(legacyRaid.rival, 'silk')
  assert.equal(legacyRaid.attackerName, 'Silk Purse')
})

// ---------- Bug #28: empire.js runner() applies robbery loss before earnings & achievements ----------

test('#28 empire.js: robbed runner deducts loss before clean-earnings achievements and daily/lifetime earnings', () => {
  const store = mem({
    [EMPIRE_KEY]: JSON.stringify({
      v: 1,
      vault: 900_000,
      stashDirty: 0,
      risk: 0,
      fronts: { vault: { owned: true, tier: 1, dirty: 200_000, staff: { guard: 0, driver: 0, accountant: 0 }, boostLeft: 0, supply: null, raid: null } },
      achievements: { 'first-front': 1 },
      daily: { day: Math.floor(1e12 / 86_400_000), earnings: 0, laundered: 0, raidsWon: 0, raidsLost: 0, suppliesRun: 0, eventsTriggered: 0, bribesPaid: 0 },
      lifetime: { earnings: 900_000, cleanEarned: 900_000, laundered: 0, raidsWon: 0, raidsLost: 0, guardsHeld: 0, suppliesRun: 0, suppliesFailed: 0, eventsTriggered: 0, bribesPaid: 0 },
    }),
  })
  const e = createEmpire(store, { now: () => 1e12, street: { calm: () => false } })

  // Gross = 200,000, 10% fee = 20,000 -> afterFee = 180,000; robbed 50% -> lost = 90,000, net = 90,000.
  // Total clean = 900,000 + 90,000 = 990,000 < 1,000,000 -> million-clean MUST NOT unlock!
  const r = e.runner('vault', () => 0.01)
  assert.equal(r.ok, true)
  assert.equal(r.robbed, 90_000)
  assert.equal(r.net, 90_000)
  assert.equal(r.vault, 990_000)
  assert.equal(e.vault, 990_000)
  const snap = e.snapshot()
  assert.ok(!snap.unlockedAchievementIds.includes('million-clean'), 'robbed runner must not prematurely unlock million-clean')
  assert.equal(snap.ledger.earnings, 90_000, 'daily earnings must reflect post-robbery net')
  assert.equal(snap.ledger.lifetime.earnings, 990_000, 'lifetime earnings must reflect post-robbery net')
  assert.equal(snap.ledger.lifetime.cleanEarned, 990_000)
})

// ---------- Bug #29 & #30: empireLife.js bag confiscation on noted('busted') & extortion fallback ----------

function makeEmpireHost({ cash = 0 } = {}) {
  const texts = [], said = []
  const store = mem()
  const empire = createEmpire(store, { now: () => 1e12, random: () => 0.99, street: { calm: () => false } })
  const h = {
    empire,
    storage: store,
    scene: new THREE.Scene(),
    ground: () => 0,
    car: { x: 0, z: 0, speed: 0, h: 0, damage: 0 },
    now: 100,
    played: 500,
    night: 0,
    random: () => 0.99,
    wallet: { cash },
    money: (n) => 'R' + n,
    say: (t) => said.push(t),
    sayNow: (t) => said.push(t),
    quiet: () => true,
    online: null,
    job: null,
    mission: null,
    bust: null,
    wreck: 0,
    travelling: false,
    netSquad: null,
    racing: () => false,
    chase: { heat: 0, raise() {} },
    nets: { turfAt: () => null, standing: () => 0 },
    NET: { copper: { name: 'Copper Kings', vehicle: 3 }, line: { name: 'The Long Line', vehicle: 3 }, ghost: { name: 'Ghost Plates', vehicle: 2 }, silk: { name: 'Silk Purse', vehicle: 0 }, ledger: { name: 'The Ledger', vehicle: 1 } },
    cases: {
      phone: { asking: false },
      text: (from, text, replies, answer) => { texts.push({ from, text, replies, answer }); return 't' + texts.length },
      close() {},
    },
    features: { get: () => null },
    charge: (n) => { if (n > h.wallet.cash) return false; h.wallet.cash -= n; return true },
    pay: (n) => { h.wallet.cash += n },
    el: makeEl,
    button: makeBtn,
    chip: makeChip,
    tags: () => makeEl('div'),
    panel() {},
    closePanel() {},
    $: () => ({ dataset: {}, hidden: true }),
    goal() {},
    texts,
    said,
  }
  return h
}

test('#29 empireLife.js: bag is NOT lost on heard(busted) before bribe, only on noted(busted) inside pulledOver()', () => {
  const h = makeEmpireHost()
  h.empire.buy('vault', () => true)
  h.empire.tick(1200, { heat: 0, random: () => 0.99 })
  const emptyRes = h.empire.empty('vault')
  assert.equal(emptyRes.carried, true)
  const bagAmount = h.empire.carrying().n
  const vaultBefore = h.empire.vault

  const life = createEmpireLife(h)
  // cue('busted') fires before cooldrink bribe prompt -> bag must stay intact!
  life.heard('busted')
  assert.deepEqual(h.empire.carrying(), { id: 'vault', n: bagAmount })
  assert.equal(h.empire.vault, vaultBefore)

  // Only when actually busted (pulledOver -> noted('busted')) is 40% confiscated.
  life.noted('busted')
  assert.equal(h.empire.carrying(), null)
  assert.equal(h.empire.vault, vaultBefore + Math.floor(bagAmount * 0.6))
  life.dispose()
})

test('#30 empireLife.js: turf-tax and tax-audit apply penalty when broke on Pay or when timed out', () => {
  for (const eventId of ['turf-tax', 'tax-audit']) {
    // Case A: clicking Pay without enough cash still applies the extortion event.
    const hA = makeEmpireHost({ cash: 0 })
    hA.empire.buy('tavern', () => true)
    const lifeA = createEmpireLife(hA)
    lifeA.news({ type: 'choice', event: eventId, id: 'tavern', name: 'Township Lounge Front', sum: 21000 })
    lifeA.frame(0.3)
    assert.equal(hA.texts.length, 1)
    hA.texts[0].answer('0') // click Pay while broke
    assert.ok(hA.empire.snapshot().activeEvents.some((ev) => ev.id === eventId), `${eventId} must apply when broke on Pay`)
    lifeA.dispose()

    // Case B: ignoring the text until timeout (pass) also applies the extortion event.
    const hB = makeEmpireHost({ cash: 100_000 })
    hB.empire.buy('tavern', () => true)
    const lifeB = createEmpireLife(hB)
    lifeB.news({ type: 'choice', event: eventId, id: 'tavern', name: 'Township Lounge Front', sum: 21000 })
    lifeB.frame(0.3)
    assert.equal(hB.texts.length, 1)
    hB.now += 70 // > ttl (60s)
    lifeB.frame(0.3)
    assert.ok(hB.empire.snapshot().activeEvents.some((ev) => ev.id === eventId), `${eventId} must apply on timeout`)
    lifeB.dispose()
  }

  // Optional bribe-leak must NOT apply any event when broke on Pay or on timeout.
  const hC = makeEmpireHost({ cash: 0 })
  hC.empire.buy('tavern', () => true)
  const lifeC = createEmpireLife(hC)
  lifeC.news({ type: 'choice', event: 'bribe-leak', id: 'tavern', name: 'Township Lounge Front', sum: 12600 })
  lifeC.frame(0.3)
  hC.texts[0].answer('0')
  assert.equal(hC.empire.snapshot().activeEvents.length, 0)
  lifeC.dispose()
})

// ---------- Bug #31: Property tenant leaving does not roll new problem or bounce mood ----------

test('#31 property.js: departing tenant (mood < LEAVES) does not roll a new problem or bounce above LEAVES', () => {
  for (const startMood of [35, 44]) { // 35 - 25 = 10 < 20; 44 - 25 = 19 < 20 (would bounce to 21 if +2 ran!)
    let played = 100
    const store = mem()
    const p0 = createProperty(store, { played: () => played, hours: () => 10, random: () => 0.99 })
    const w = { cash: 1e9, spend(n) { this.cash -= n; return true } }
    const a = homeId(HOMES[0]), b = homeId(HOMES[1])
    p0.buy(a, w)
    p0.buy(b, w)
    p0.let(b, 0)
    const raw = JSON.parse(store.getItem(PROPERTY_KEY))
    raw.let[b].mood = startMood
    raw.let[b].problem = 'geyser'
    store.setItem(PROPERTY_KEY, JSON.stringify(raw))

    // random() = 0 guarantees a problem roll if unguarded (and picks index 0; test 0.4 for 'late' too).
    const p = createProperty(store, { played: () => played, hours: () => 10, random: () => 0 })
    played += DAY
    const news = p.tick()
    assert.equal(news.some((n) => n.type === 'problem'), false, `mood ${startMood}: must not emit problem on departure tick`)
    assert.equal(news.some((n) => n.type === 'left' && n.id === b), true, `mood ${startMood}: tenant must leave`)
    assert.equal(news.some((n) => n.type === 'rent'), true, `mood ${startMood}: final day rent must still be settled`)
    assert.equal(p.tenant(b), null)
  }
})

// ---------- Bug #32: Stokvel heist timer deferred while chasing ----------

test('#32 stokvel.js & stokvellife.js: heist timer does not expire mid-chase', () => {
  let played = 5000
  const saved = {
    v: 1, offered: true, tier: 0, round: 2, order: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    paid: false, warned: false, trust: 50, due: 5000 + ROUND * 5, owes: 0, put: 2, auto: true,
    heist: { pot: 2000, who: 1, at: 5050 },
  }
  const store = mem({ [STOKVEL_KEY]: JSON.stringify(saved) })
  const p = { cash: 5000, take(n) { this.cash -= n; return true } }
  const c = createStokvel(store, { played: () => played, random: () => 0.99 })

  // Pure rules check: chasing: true prevents expiry past heist.at.
  played = 6000
  assert.deepEqual(c.frame(p, { chasing: true }), [])
  assert.ok(c.heist, 'heist must remain live while chasing')
  assert.equal(c.caught(true), Math.round(2000 * SAVED))
  assert.equal(c.trust, TRUST.start + TRUST.caught)

  // Integration check via stokvellife.js chase() -> frame() past heist.at -> ended(won: true).
  const store2 = mem({ [STOKVEL_KEY]: JSON.stringify(saved) })
  const said = [], sent = []
  const h = {
    storage: store2,
    played: 5000,
    now: 0,
    random: () => 0.99,
    calendar: { date: new Date(2026, 5, 1) },
    car: { x: 0, z: 0, speed: 0, h: 0 },
    city: {
      nearestRoad: () => ({ x: 200, z: 0, h: 0, e: { kind: 4, width: 7, name: 'Main' } }),
      inBuilding: () => false,
      offRoad: () => 1,
      blocked: () => false,
      surface: () => ({ y: 0 }),
    },
    chase: { heat: 0 },
    build: { vehicle: 0 },
    stock: { vehicle: 3 },
    spec_: { top: 45, acc: 10 },
    F: { bridge: 1, tunnel: 2, link: 4 },
    wallet: { cash: 5000, earned: 9000 },
    el: makeEl,
    button: makeBtn,
    money: (n) => 'R' + n,
    $: () => ({ hidden: true }),
    say: (t) => said.push(t),
    quiet: () => true,
    stays: () => false,
    travelling: false,
    job: null,
    closePanel() {},
    charge(n) { this.wallet.cash -= n; return true },
    pay(n) { this.wallet.cash += n },
    cases: { text: (from, body) => { sent.push({ from, body }); return 'c1' }, close() {} },
    cards: { honour: (a, b) => said.push(a + ': ' + b) },
    deeds: { add() {} },
    features: { get: () => null },
    actors: { add: () => ({ car: { x: 200, z: 0, speed: 8 }, dist: 200, remove() {} }) },
    begin: (def) => { h.job = def },
    nightOut: { inv: createInventory(mem()) },
    ground: () => 0,
    beacon: { visible: false, position: { set() {} } },
  }
  const life = createStokvelLife(h)
  assert.equal(life.chase(), true)
  h.played = 7000 // well past heist.at (5050)
  life.frame(1)
  assert.ok(life.club.heist, 'stokvellife frame() must defer heist expiry while run is active')
  life.ended({ job: { id: 'stokvel-ram' }, won: true })
  assert.equal(life.club.trust, TRUST.start + TRUST.caught)
  assert.ok(said.some((s) => s.includes('R1800 is back in the tin')), 'victory must recover R1800, not R0')
  life.dispose()
})

// ---------- Bug #33: Mama Sugar roadside constable prompt timeout pass callback ----------

test('#33 sugarlife.js: roadside constable prompt cannot be bypassed by 14s timeout or driving off', () => {
  const mkScenario = ({ randomVal, driveOffDuringPrompt = false }) => {
    const store = mem({ [SUGAR_KEY]: JSON.stringify({ v: 1, state: 'open', runs: 1, owed: 0, carrying: 0, at: 0, pot: 0, paid: 0, scenes: ['sweets-first'] }) })
    const inv = createInventory(mem())
    let now = 0, raised = [], filed = [], job = null
    const prompts = createPrompts({ now: () => now })
    const h = {
      storage: store,
      played: 5000,
      get now() { return now },
      random: () => randomVal,
      car: { x: 0, z: 0, speed: 0, h: 0 },
      city: {
        nearestRoad: (x, z) => ({ x, z, h: 0, e: { kind: 4, width: 7, len: 100, name: 'Vilakazi' } }),
        inBuilding: () => false,
        offRoad: () => 1,
        surface: () => ({ y: 0 }),
      },
      chase: { heat: 0 },
      docket: { level: 0 },
      build: { vehicle: 0 },
      stock: { vehicle: 5 },
      F: { bridge: 1, tunnel: 2, link: 4 },
      KSS: 'KSS',
      borrowed: false,
      job: null,
      wallet: { cash: 5000 },
      el: makeEl,
      button: makeBtn,
      money: (n) => 'R' + n,
      $: () => makeArrow(),
      prompts,
      say() {},
      quiet: () => true,
      stays: () => false,
      closePanel() {},
      setGps() {},
      charge: () => true,
      pay() {},
      raiseChase: (a, b) => raised.push([a, b]),
      filed: (name, d) => filed.push([name, d]),
      goalCard() {},
      guidance: () => null,
      place: () => ({ name: 'Sandton', x: 0, z: -2000 }),
      begin: (def) => {
        const points = []
        for (let z = 0; z >= -2000; z -= 200) points.push(0, z)
        job = { ...def, step: 0, route: { points }, len: 2000, ps: 0 }
        h.job = job
      },
      end() {},
      cases: { text() {} },
      deeds: { add() {} },
      features: { get: () => null },
      playScene: () => false,
      actors: { add: () => ({ remove() {} }) },
      slowmo: { gain() {} },
      nightOut: { inv },
      scene: new THREE.Scene(),
      ground: () => 0,
      beacon: { visible: false, position: { set() {} } },
    }
    const life = createSugarLife(h)
    life.take()
    assert.ok(job)
    // Establish initial legFrom at start (z = 0), then advance halfway along route so roadside() spawns constable.
    job.run(0.1, job)
    h.car.z = -1250
    job.run(0.1, job)
    assert.ok(life.stop, 'roadside constable spawned')
    // Pull up beside the constable so the 'boxes' prompt opens.
    h.car.x = life.stop.x
    h.car.z = life.stop.z
    h.car.speed = 0
    job.run(0.1, job)
    assert.equal(prompts.current?.id, 'boxes')

    if (driveOffDuringPrompt) {
      h.car.z = life.stop.z - 80
      h.car.speed = 25
      job.run(0.1, job)
    } else {
      // Ignore the prompt for 15 seconds until pass() fires.
      now += 15
      prompts.frame(15)
    }
    life.dispose()
    return { raised, filed, prompts }
  }

  // Ignored while stopped with random < FOUND (0.16): constable inspects and finds contraband -> 3 stars + hot-job!
  const found = mkScenario({ randomVal: 0.05 })
  assert.deepEqual(found.raised, [[3, 3]])
  assert.equal(found.filed[0]?.[0], 'hot-job')

  // Driving off during the prompt before timeout -> closes prompt and raises 2 stars!
  const fled = mkScenario({ randomVal: 0.99, driveOffDuringPrompt: true })
  assert.deepEqual(fled.raised, [[2, 2]])
  assert.equal(fled.prompts.current, null)
})

// ---------- Bug #34: tradeLife.js preserves overflow trade.boot in smaller-boot cars ----------

test('#34 tradeLife.js: entering free roam in smaller-boot car preserves overflow trade.boot across slow() and dispose()', () => {
  const mkHost = (storage, vehicle, inv) => ({
    storage,
    car: { x: 0, z: 0, speed: 0, h: 0 },
    build: { vehicle },
    calendar: { date: new Date(2026, 5, 1) },
    played: 100,
    now: 0,
    random: () => 0.99,
    job: null,
    mission: null,
    bust: null,
    travelling: false,
    netSquad: null,
    chase: { heat: 0, raise() {} },
    racing: () => false,
    nets: { fronts: [], list: [], known: () => false, standing: () => 0, title: () => 'Unknown' },
    NET: {},
    traders: { near: () => null },
    features: { get: () => null },
    nightOut: { inv },
    money: (n) => 'R' + n,
    say() {},
    el: makeEl,
    button: makeBtn,
    tags: () => makeEl('div'),
    pay() {},
    charge: () => true,
    panel() {},
    closePanel() {},
    $: () => ({ dataset: {} }),
  })

  // Seed 6 smokes (24 boot units) in trade.boot.
  const store = mem({ [TRADE_KEY]: JSON.stringify({ v: 1, sold: {}, took: {}, boot: { smokes: 6 }, look: 0 }) })

  // 1. Enter free roam in supercar (vehicle 12, boot = 3): 0 smokes fit, all 6 stay in overflow!
  const invSuper = createInventory(mem())
  const lifeSuper = createTradeLife(mkHost(store, 12, invSuper))
  for (let i = 0; i < 40; i++) lifeSuper.frame(0.3) // 12s (> 5s wake sync)
  assert.equal(invSuper.count('smokes'), 0)
  assert.deepEqual(lifeSuper.trade.boot, { smokes: 6 }, 'supercar session must not wipe trade.boot after 5s')
  lifeSuper.dispose()
  assert.deepEqual(JSON.parse(store.getItem(TRADE_KEY)).boot, { smokes: 6 }, 'dispose must preserve overflow trade.boot')

  // 2. Enter free roam in hatch (vehicle 1, boot = 10): 2 smokes restored, 4 in overflow!
  const invHatch = createInventory(mem())
  const lifeHatch = createTradeLife(mkHost(store, 1, invHatch))
  for (let i = 0; i < 40; i++) lifeHatch.frame(0.3)
  assert.equal(invHatch.count('smokes'), 2)
  assert.deepEqual(lifeHatch.trade.boot, { smokes: 6 }, 'hatch keeps 2 in boot + 4 in overflow = 6')

  // If the 2 smokes in the hatch are seized/removed, only those 2 are deducted; 4 overflow remain saved!
  invHatch.remove('smokes', 2)
  for (let i = 0; i < 25; i++) lifeHatch.frame(0.3)
  assert.deepEqual(lifeHatch.trade.boot, { smokes: 4 }, 'removing 2 from hatch leaves 4 un-restored overflow intact')
  lifeHatch.dispose()
  assert.deepEqual(JSON.parse(store.getItem(TRADE_KEY)).boot, { smokes: 4 })

  // 3. Re-enter in Vaya 16 taxi (vehicle 0, boot = 24): all 4 remaining smokes restore cleanly!
  const invTaxi = createInventory(mem())
  const lifeTaxi = createTradeLife(mkHost(store, 0, invTaxi))
  lifeTaxi.frame(0.3)
  assert.equal(invTaxi.count('smokes'), 4)
  lifeTaxi.dispose()
})
