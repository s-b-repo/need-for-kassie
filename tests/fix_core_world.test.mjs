// Regression tests for Group 1A+1B core bugfixes (#59-#66, #69-#72) and garage turntable mood hook.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createImpulse, ACTS, BEATS, KEY as IMPULSE_KEY } from '../public/impulse.js'
import { createWorkshop } from '../public/workshop.js'
import { createWear, snapshot } from '../public/carwear.js'
import { createDamage } from '../public/carDamage.js'
import { createUpgrades } from '../public/upgrades.js'
import { createWorldEvents } from '../public/worldevents.js'
import { emotePose } from '../public/dance.js'

const worldSrc = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
const gameSrc = readFileSync(new URL('../public/game.js', import.meta.url), 'utf8')
const workshopSrc = readFileSync(new URL('../public/workshop.js', import.meta.url), 'utf8')

function sliceFn(src, marker) {
  const start = src.indexOf(marker)
  assert.ok(start >= 0, 'Could not find ' + marker)
  const open = src.indexOf('{', start)
  let depth = 0
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}') {
      depth--
      if (depth === 0) return src.slice(start, i + 1)
    }
  }
  throw new Error('Unclosed block for ' + marker)
}

function memStorage(initial = {}) {
  const m = new Map(Object.entries(initial))
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  }
}

test('#59 impulse: double-input on final talk/beat round never overflows stars or wipes followers', () => {
  const storage = memStorage({
    [IMPULSE_KEY]: JSON.stringify({ followers: 1200, best: { apple: 2 }, recent: [] }),
  })
  const free = createImpulse(storage, { random: () => 0.5 })
  assert.equal(free.start('apple').ok, true)
  const act = ACTS.find((a) => a.id === 'apple')
  for (let r = 0; r < act.rounds.length; r++) {
    const a = free.active
    const right = a.say.indexOf(act.rounds[r][1])
    free.press(right)
    // Extra presses on the final round before frame() must be ignored.
    if (r === act.rounds.length - 1) {
      free.press(right)
      free.press(right)
      free.press(right)
    }
  }
  const end = free.frame(1 / 60)
  assert.ok(end, 'talk act finishes on next frame')
  assert.equal(end.stars, 3)
  assert.ok(Number.isFinite(end.views) && end.views > 0)
  assert.ok(Number.isFinite(end.cash) && end.cash > 0)
  assert.ok(end.followers > 1200, 'existing followers preserved and increased, not wiped to 0')

  // Verify beat act also ignores extra presses after BEATS.
  assert.equal(free.start('dance').ok, true)
  for (let i = 0; i < BEATS; i++) {
    while (free.active && Math.abs(free.active.at - free.active.mark) > 0.02) {
      const done = free.frame(1 / 120)
      assert.equal(done, null)
    }
    free.press()
    if (i === BEATS - 1) {
      free.press()
      free.press()
    }
  }
  const beatEnd = free.frame(1 / 60)
  assert.ok(beatEnd && beatEnd.stars === 3)
  assert.ok(Number.isFinite(beatEnd.followers) && beatEnd.followers > end.followers)

  // world.js endFree clamps stars to [0, 3].
  const endFreeSrc = sliceFn(worldSrc, 'function endFree(end)')
  assert.match(endFreeSrc, /clamp\(end\.stars \?\? 0, 0, 3\)/)
})

test('#60 game.js caches & replays mesh-world/mesh-start so worldEvents & onMeshWorld never miss early messages', () => {
  assert.match(gameSrc, /meshWorldMsg\s*=\s*null/)
  assert.match(gameSrc, /meshStartMsg\s*=\s*null/)
  const meshMsgSrc = sliceFn(gameSrc, 'function meshMessage(m)')
  assert.match(meshMsgSrc, /m\?\.type === 'mesh-world'\)\s*meshWorldMsg = m/)
  assert.match(meshMsgSrc, /m\?\.type === 'mesh-start'\)\s*meshStartMsg = m/)
  const leaveSrc = sliceFn(gameSrc, 'function leaveOnline()')
  assert.match(leaveSrc, /meshWorldMsg = null/)
  assert.match(leaveSrc, /meshStartMsg = null/)
  const joinSrc = sliceFn(gameSrc, 'function meshJoin()')
  assert.match(joinSrc, /meshWorldMsg = null/)
  assert.match(joinSrc, /meshStartMsg = null/)
  assert.match(gameSrc, /if \(meshStartMsg\) try \{ fn\(meshStartMsg\) \} catch \{\}/)
  assert.match(gameSrc, /if \(meshWorldMsg\) try \{ fn\(meshWorldMsg\) \} catch \{\}/)

  // Simulate replay contract with real createWorldEvents: mesh-world arrived before openWorld subscribed.
  const cachedWorld = { type: 'mesh-world', map: 'stamp-abc', me: 'a'.repeat(64), start: { x: 10, z: -20 }, members: [] }
  const listeners = new Set()
  const online = {
    on(fn) {
      listeners.add(fn)
      fn(cachedWorld)
    },
    off(fn) { listeners.delete(fn) },
  }
  let startedAt = null, receivedCallout = null
  const we = createWorldEvents({
    online,
    events: { callout: (ev, ctx) => { receivedCallout = { ev, from: ctx.from } } },
    onStart: (s) => { startedAt = s },
  })
  assert.deepEqual(startedAt, { x: 10, z: -20 })
  for (const fn of listeners) fn({ type: 'mesh-world-event', map: 'stamp-abc', from: 'b'.repeat(64), event: { type: 'callout', text: 'Sharp!' } })
  assert.equal(receivedCallout?.ev?.text, 'Sharp!')
  we.dispose()

  // world.js defers onStart until worldReady and clears mapStamp on mesh-left.
  assert.match(worldSrc, /if \(!worldReady\) \{ pendingWorldStart = start; return \}/)
  assert.match(worldSrc, /worldReady = true[\s\S]{0,160}moveToWorldStart\(startPose\)/)
  assert.match(worldSrc, /m\?\.type === 'mesh-left'[\s\S]{0,80}online\.mapStamp = null/)
})

test('#61 world.js binds guild member ID to online peer ID on mesh-world and broadcasts sync', () => {
  assert.match(worldSrc, /guild\.setMe\?\.\(m\.me\)/)
  assert.match(worldSrc, /guild\.syncEvent\?\.\(\)/)
})

test('#62 & #72 workshop.js skips duplicate tow on chaseWrecked, eases wrecked car on swapped(), and rechecks tuneTab cash/able', () => {
  const storage = memStorage()
  const wear = createDamage()
  const car = { x: 0, z: 0, speed: 0, damage: 0, dents: null }
  const charges = []
  const says = []
  const h = {
    mission: null,
    trial: 0,
    borrowed: false,
    wreck: 0,
    chaseWrecked: false,
    job: null,
    bust: null,
    car,
    wear,
    city: { nearestRoad: () => null },
    chase: { heat: 0 },
    build: { vehicle: 1, engine: 0, tyres: 0, boost: 0, stage: 0 },
    storage,
    wallet: { cash: 50000, spend: (n) => { h.wallet.cash -= n; return true } },
    shop: createUpgrades(storage),
    proj: { world: () => [0, 0] },
    scene: { add() {}, remove() {} },
    renderer: {},
    camera: {},
    F: { bridge: 4, tunnel: 8 },
    repairCut: () => 0,
    mendBy: () => 0.35,
    fixCost: () => 120,
    money: (n) => 'R' + n,
    say: (t) => says.push(t),
    cue() {},
    showCallout() {},
    closePanel() {},
    rebuildPlayerCar() {},
    plateUp() {},
    renderCustomizer() {},
    charge: (n, label) => { charges.push({ n, label }); h.wallet.cash -= n; return true },
    deeds: { count: () => 1, add() {} },
    features: { get: () => null },
    random: () => 0.9,
  }
  const prevDoc = globalThis.document
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ fillStyle: '', font: '', textAlign: '', fillRect() {}, fillText() {} }),
    }),
  }
  let ws
  try {
    ws = createWorkshop(h)
  } finally {
    if (prevDoc === undefined) delete globalThis.document
    else globalThis.document = prevDoc
  }

  // Chase wreck: workshop must NOT charge a second tow fee when h.chaseWrecked is true.
  h.wreck = 5
  ws.frame(0.1)
  h.wreck = 0
  h.chaseWrecked = true
  car.damage = 0.35
  ws.frame(0.1)
  assert.equal(charges.length, 0, 'chase wreck skips duplicate workshop tow charge')

  // Normal non-chase wreck: workshop charges its tow fee once.
  h.chaseWrecked = false
  h.wreck = 5
  ws.frame(0.1)
  h.wreck = 0
  car.damage = 0.35
  ws.frame(0.1)
  assert.equal(charges.length, 1, 'non-chase wreck still charges workshop tow fee once')

  // #72b swapped() eases a car saved at >= 0.95 damage / engine >= 1 so taking it at home does not re-wreck it.
  const book = createWear(storage)
  const wreckedParts = createDamage().parts
  wreckedParts.engine = 1
  book.keep(2, snapshot(1, wreckedParts, false))
  h.build.vehicle = 2
  ws.swapped()
  assert.ok(car.damage <= 0.35 + 1e-6, 'swapped wrecked car damage eased to <= 0.35, got ' + car.damage)
  assert.ok(wear.parts.engine <= 0.35 + 1e-6, 'swapped wrecked car engine eased to <= 0.35, got ' + wear.parts.engine)

  // #62 world.js invariants: no simultaneous bust+wreck, bust cleared in wreckedOut, pound skips damage reset.
  assert.match(worldSrc, /if \(chase\.busted && !bust && !\(wreck > 0\)\)/)
  const wreckedOutSrc = sliceFn(worldSrc, 'function wreckedOut(w)')
  assert.match(wreckedOutSrc, /bust = null/)
  assert.match(worldSrc, /if \(wreck > 0 && !bust && \(wreck -= dt\) <= 0\)/)
  assert.match(worldSrc, /chaseWrecked = !!w/)
  assert.match(worldSrc, /features\.get\('court'\)\?\.court\.booked\?\.pound/)
  assert.match(worldSrc, /get chaseWrecked\(\) \{ return chaseWrecked \}/)

  // #72a workshop.js tuneTab re-verifies stillAble and total <= h.wallet.cash before buying loop.
  const tuneTabSrc = sliceFn(workshopSrc, 'function tuneTab(box)')
  assert.match(tuneTabSrc, /const stillPlace = near\(\)/)
  assert.match(tuneTabSrc, /const stillAble = !!stillPlace && !h\.job/)
  assert.match(tuneTabSrc, /const total = changed\.reduce\(/)
  assert.match(tuneTabSrc, /if \(total > h\.wallet\.cash\) return/)
})

test('#63 & #70 setLivePart guards borrowed cars, adopts paid chase resprays, and lend() closes customizer', () => {
  const shop = createUpgrades(memStorage())
  assert.equal(shop.owns(1, 'paint', 5), false)
  assert.ok(shop.price(1, 'paint', 5) > 0)
  shop.adopt({ vehicle: 1, paint: 5 })
  assert.equal(shop.owns(1, 'paint', 5), true)
  assert.equal(shop.price(1, 'paint', 5), 0)

  const setLiveSrc = sliceFn(worldSrc, 'function setLivePart(part, nextIdx)')
  assert.match(setLiveSrc, /if \(own\) return say\('Not with somebody else’s car', 3\)/)
  assert.match(setLiveSrc, /else if \(resprayed\) \{\s*shop\.adopt\(\{ vehicle: build\.vehicle, \[part\]: i \}\)/)

  const lendSrc = sliceFn(worldSrc, 'function lend(other)')
  assert.match(lendSrc, /if \(other\) closeCustomizer\(\)/)
})

test('#64 court.booked cells lockdown prevents Esc/J/Tab/F3 escape and fast travel', () => {
  assert.match(worldSrc, /const inCells = \(\) => !!features\.get\('court'\)\?\.court\.booked/)
  assert.match(worldSrc, /const heldNow = \(\) => \(!mission && inCells\(\)/)
  const openCustSrc = sliceFn(worldSrc, 'function openCustomizer(tabName = customTab)')
  assert.match(openCustSrc, /if \(inCells\(\)\) return/)
  const onKeySrc = sliceFn(worldSrc, 'function onKey(e)')
  assert.match(onKeySrc, /const booked = inCells\(\)/)
  assert.match(onKeySrc, /const cellsLocked = booked && !\$\('panel'\)\.hidden && \$\('panel'\)\.dataset\.board === 'cells'/)
  assert.match(onKeySrc, /if \(cellsLocked\) return/)
  assert.match(onKeySrc, /if \(e\.code === 'KeyJ' && !cellsLocked\) closePanel\(\)/)
})

test('#65 goOnline(true) over free roam pauses world, routes Esc to #close, and restores #overlay/#close in clear()', () => {
  const clearSrc = sliceFn(gameSrc, 'function clear(keepStage = false)')
  assert.match(clearSrc, /\$\('overlay'\)\.style\.zIndex = ''/)
  assert.match(clearSrc, /\$\('close'\)\.onclick = back/)
  assert.match(clearSrc, /overlayCleanup/)

  const goOnlineSrc = sliceFn(gameSrc, 'function goOnline(stay = false, hold = null)')
  assert.match(goOnlineSrc, /hold\?\.\(true\)/)
  assert.match(goOnlineSrc, /hold\?\.\(false\)/)
  assert.match(gameSrc, /toggle: \(hold\) => \(meshOn \? leaveOnline\(\) : goOnline\(true, hold\)\)/)

  assert.match(worldSrc, /toggle: \(\) => online\.toggle\?\.\(holdWorld\)/)
  assert.match(worldSrc, /filteredOnline\?\.toggle\?\.\(\)/)
  const onKeySrc = sliceFn(worldSrc, 'function onKey(e)')
  assert.match(onKeySrc, /document\.getElementById\('overlay'\)\?\.hidden === false/)
  assert.match(onKeySrc, /document\.getElementById\('close'\)\?\.click\(\)/)
})

test('#66 local car applies netplay.pose(clock) for online car dances 5-8', () => {
  const hop = emotePose('hop', 0.05)
  assert.ok(hop.lift > 0 && hop.pitch < 0)
  const lights = emotePose('lights', 0.05)
  assert.equal(lights.lights, 1)
  assert.match(worldSrc, /const baseDance = netplay\?\.pose\?\.\(clock\) \?\? \(soloDance !== 'none' \? emotePose\(soloDance, clock\) : null\)/)
  assert.match(worldSrc, /const dancePose = baseDance \|\| bassPose \?/)
  assert.match(worldSrc, /mesh\.position\.set\(car\.x, car\.y \+ 0\.07 \+ \(dancePose\?\.lift \?\? 0\), car\.z\)/)
  assert.match(worldSrc, /mesh\.rotation\.set\(lean\.pitch \+ \(dancePose\?\.pitch \?\? 0\), -car\.h, lean\.roll \+ \(dancePose\?\.roll \?\? 0\), 'YXZ'\)/)
  assert.match(worldSrc, /dancePose\?\.lights === 1/)
})

test('#69 world.js initializes adSlots with profile storage before ad builders, cleans knownPeers, and passes calendar day/date to nightlife', () => {
  const idxPaid = worldSrc.indexOf('const paidAds = adSlots({ storage: storage ?? undefined })')
  const idxBoards = worldSrc.indexOf('const ads = createAdBoards({ scene, low, paid: paidAds })')
  const idxSites = worldSrc.indexOf('const adSites = createAdSites({ scene, low, barriers, ground, paid: paidAds })')
  const idxDrops = worldSrc.indexOf('const drops = createBreakers({ scene, low, paid: paidAds,')
  assert.ok(idxPaid > 0 && idxPaid < idxBoards && idxBoards < idxSites && idxSites < idxDrops, 'paidAds initialized before ad builders')

  assert.match(worldSrc, /m\?\.type === 'mesh-left'\)\s*\{\s*knownPeers\.clear\(\)/)
  assert.match(worldSrc, /m\?\.type === 'mesh-world'\)\s*\{\s*knownPeers\.clear\(\)/)
  assert.match(worldSrc, /m\?\.type === 'mesh-leave' \|\| m\?\.type === 'mesh-kicked'\).*knownPeers\.delete\(m\.id\)/s)

  assert.match(worldSrc, /nightOut\.frame\(dt, \{[^\n]*day: calendar\.weekday, date: calendar\.date\.getDate\(\)/)
})

test('#71 dropProp guards missing/gone props, protestVoices looks up each bubble zone, and willPanel avoids 0/0 NaN', () => {
  const dropSrc = sliceFn(worldSrc, 'function dropProp(p)')
  assert.match(dropSrc, /if \(!p \|\| p\.gone\) return/)
  assert.match(dropSrc, /const idx = list\.indexOf\(p\)\s+if \(idx >= 0\) list\.splice\(idx, 1\)/)

  const protestSrc = sliceFn(worldSrc, 'function protestVoices(dt)')
  assert.match(protestSrc, /const bz = b\.zone === zone\.id \? zone : unrest\?\.zones\.find\(\(z\) => z\.id === b\.zone\)/)
  assert.match(protestSrc, /bz\.id === zone\.id \? people : unrest\.figures\(bz\.id\)/)

  const willSrc = sliceFn(worldSrc, 'function willPanel()')
  assert.doesNotMatch(willSrc, /p\.count \/ \(p\.next \?\? p\.count\)/)
  assert.match(willSrc, /const share = p\.next \? min\(1, p\.count \/ p\.next\) : p\.count > 0 \? 1 : 0/)
})

test('game.js wires garage turntable.setMood on Lights tab switch, load, and home()', async () => {
  const { createShowroom } = await import('../public/showroom.js')
  const sr = createShowroom()
  assert.equal(sr.setTabDim(true).id, 'night', 'Lights tab dims the showroom automatically')
  assert.equal(sr.setTabDim(false).id, 'studio', 'leaving Lights tab restores default studio mood')
  assert.match(gameSrc, /const mood = showroom\.setTabDim\(tab === 1\)\s+t\.setMood\?\.\(mood\)/)
  assert.match(gameSrc, /turntable\?\.setMood\?\.\(showroom\.setTabDim\(tab === 1\)\)/)
})
