// Tests for public/mpSocial.js and public/mpSocialLife.js: Quick-Chat & sanitized short text feed,
// live player roster sorting/badges, anti-cheat-aligned Warp-to-Friend cooldowns & safe road spot.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  QUICK_CHATS,
  WARP_LONG_CD_MS,
  WARP_SHORT_CD_MS,
  buildRoster,
  createMpChat,
  createWarpGuard,
  safeWarpSpot,
} from '../public/mpSocial.js'
import { createModeration } from '../public/moderation.js'

test('mpSocial: Quick-Chat presets, XSS sanitization, duplicate/rate limits, and moderation filtering', () => {
  let t = 10_000
  const mod = createModeration(null)
  const chat = createMpChat({ now: () => t, mod })

  assert.equal(QUICK_CHATS.length, 6)
  assert.equal(QUICK_CHATS[0].label, 'Follow me!')

  const q = chat.sendQuick(0, { car: { x: 100, z: -200 }, map: 'm1', me: 'me-1' })
  assert.equal(q.ok, true)
  assert.equal(q.event.type, 'mp-chat')
  assert.equal(q.event.q, 0)
  assert.equal(q.event.x, 100)

  const rx1 = chat.receive(q.event, 'me-1', { me: 'me-1' })
  assert.equal(rx1.ok, true)
  assert.equal(rx1.entry.name, 'You')
  assert.equal(rx1.entry.pin, true)

  // Duplicate spam within 5 s blocked
  t += 500
  const dup = chat.sendQuick(0, { car: { x: 100, z: -200 }, map: 'm1', me: 'me-1' })
  assert.equal(dup.ok, false)
  assert.equal(dup.error, 'duplicate')

  // Short text sanitizes HTML & URI schemes
  t += 2000
  const msg = chat.sendText('<img onerror=alert(1)> javascript:x Sharp!', { map: 'm1', me: 'me-1' })
  assert.equal(msg.ok, true)
  assert.ok(!msg.text.includes('<img'))
  assert.ok(!/javascript:/i.test(msg.text))

  // Muted remote peer messages are blocked by moderation.js
  mod.mute('peer-spam', 'noisy')
  const spamEv = { type: 'mp-chat', v: 1, kind: 'text', text: 'hello' }
  assert.equal(chat.receive(spamEv, 'peer-spam', { me: 'me-1' }).error, 'muted')

  // Unmuted peer comes through cleanly
  const okRx = chat.receive(spamEv, 'peer-good', { me: 'me-1' })
  assert.equal(okRx.ok, true)
  assert.equal(chat.recent(4).length, 2)
})

test('mpSocial: Warp-to-Friend respects anticheat RESET_REACH (400 m) short/long cooldowns & safe offset', () => {
  let t = 100_000
  const guard = createWarpGuard({ now: () => t })
  const car = { x: 0, z: 0 }

  // Target heading north (h=0 -> forward (0, -1), behind (0, +20))
  const spot = safeWarpSpot({ x: 50, z: -100, h: 0 }, 20)
  assert.equal(spot.x, 50)
  assert.equal(spot.z, -80)

  // Blocked while in chase or busy
  assert.equal(guard.check({ car, target: { x: 100, z: 0 }, heat: 2, online: true }).reason, 'chase')
  assert.equal(guard.check({ car, target: { x: 100, z: 0 }, busy: true, online: true }).reason, 'busy')

  // Short warp (<= 400 m) succeeds and enforces ~4.5 s cooldown
  const shortOk = guard.check({ car, target: { x: 200, z: 0 }, online: true })
  assert.equal(shortOk.ok, true)
  assert.equal(shortOk.long, false)
  guard.record(shortOk.dist)

  assert.equal(guard.check({ car, target: { x: 200, z: 0 }, online: true }).reason, 'cooldown')
  t += WARP_SHORT_CD_MS + 10
  assert.equal(guard.check({ car, target: { x: 200, z: 0 }, online: true }).ok, true)

  // Long warp (> 400 m) succeeds once, then enforces ~61 s anticheat TRAVEL_GAP cooldown!
  const longOk = guard.check({ car, target: { x: 1200, z: 0 }, online: true })
  assert.equal(longOk.ok, true)
  assert.equal(longOk.long, true)
  guard.record(longOk.dist)

  t += WARP_SHORT_CD_MS + 10
  // Short warp is allowed again after 4.5 s, while long warp (> 400 m) still waits for 61 s!
  assert.equal(guard.check({ car, target: { x: 150, z: 0 }, online: true }).ok, true)
  assert.equal(guard.check({ car, target: { x: 1200, z: 0 }, online: true }).reason, 'long-cooldown')

  t += WARP_LONG_CD_MS
  assert.equal(guard.check({ car, target: { x: 1200, z: 0 }, online: true }).ok, true)
})

test('mpSocial: buildRoster sorts convoy first then distance, enriches statuses, car class, and warp flags', () => {
  const guard = createWarpGuard({ now: () => 50_000 })
  const roster = buildRoster({
    car: { x: 0, z: 0 },
    peers: [
      { id: 'peer-far', x: 800, z: 0, h: 0, build: { vehicle: 17 }, rtt: 140, relayed: false, age: 100 },
      { id: 'peer-near', x: 120, z: 0, h: 0, build: { vehicle: 1 }, rtt: 35, lan: true, age: 100, pvp: true },
      { id: 'peer-mate', x: 500, z: 0, h: 0, build: { vehicle: 10 }, rtt: 45, age: 100 },
    ],
    convoyMembers: new Set(['peer-mate']),
    statuses: new Map([['peer-far', { label: 'CROWN HOLDER', tone: 'gold' }]]),
    guildTags: new Map([['peer-mate', 'JOZI']]),
    carName: (v) => ({ 1: 'Kasi Hatch', 10: 'M1 Coupe', 17: 'Gusheshe 325' }[v] ?? 'Car'),
    classLetter: () => 'A',
    suburbAt: () => ['Sandton'],
    warpGuard: guard,
    calm: true,
    heat: 0,
    online: true,
  })

  assert.equal(roster.length, 3)
  assert.equal(roster[0].id, 'peer-mate', 'convoy mate sorted first')
  assert.equal(roster[0].guildTag, 'JOZI')
  assert.equal(roster[1].id, 'peer-near', 'nearest non-convoy second')
  assert.equal(roster[1].status, 'Fair Game PvP')
  assert.equal(roster[1].quality, 'good')
  assert.equal(roster[1].lan, true)
  assert.equal(roster[2].id, 'peer-far')
  assert.equal(roster[2].status, 'CROWN HOLDER')
  assert.equal(roster[2].canWarp, true)
})

test('mpSocialLife & mpArenaLife: plugins wire cleanly into mock host with zero untrusted innerHTML', async () => {
  const { readFileSync } = await import('node:fs')
  const { createMpSocialLife } = await import('../public/mpSocialLife.js')
  const { createMpArenaLife } = await import('../public/mpArenaLife.js')

  for (const f of ['mpProtocol.js', 'mpSocial.js', 'mpDuel.js', 'mpRace.js', 'mpCrown.js', 'mpConvoy.js', 'mpSocialLife.js', 'mpArenaLife.js']) {
    const src = readFileSync(new URL('../public/' + f, import.meta.url), 'utf8')
    assert.ok(!/\.innerHTML\b/.test(src), `${f} must not use .innerHTML`)
    assert.ok(!/need-for-kassie:[\w-]+:\d+/.test(src), `${f} must not add unregistered storage keys`)
  }

  const emitted = []
  const handlers = new Map()
  const meshListeners = new Set()
  const paid = []
  let goalCard = null
  const P1 = 'a'.repeat(64), P2 = 'b'.repeat(64)
  let contactCb = null

  const featuresMap = new Map()
  const h = {
    running: true, paused: false, travelling: false, now: 10,
    car: { x: 0, z: 0, y: 0, h: 0, speed: 18, vx: 0, vz: -18, damage: 0 },
    build: { vehicle: 17 },
    wallet: { cash: 5000 },
    chase: { heat: 0 },
    FLEET: Array.from({ length: 22 }, (_, i) => ({ name: 'Car ' + i })),
    mod: createModeration(null),
    online: {
      active: true,
      mapStamp: 'm1',
      room: 'JOZI42',
      on: (fn) => meshListeners.add(fn),
      off: (fn) => meshListeners.delete(fn),
      event: (ev) => emitted.push(ev),
    },
    netplay: {
      me: P1,
      peers: () => [{ id: P2, name: 'Bra Kota 19', x: 5, z: -25, y: 0, h: 0, speed: 18, age: 50, rtt: 40, build: { vehicle: 1 } }],
      peer: (id) => (id === P2 ? { id: P2, name: 'Bra Kota 19', x: 5, z: -25, y: 0, h: 0, speed: 18, age: 50, rtt: 40, build: { vehicle: 1 } } : null),
      pingOf: () => 40,
      moved() {},
      onPeerContact: (cb) => { contactCb = cb; return () => { contactCb = null } },
    },
    onWorldEvent: (type, fn) => {
      if (!handlers.has(type)) handlers.set(type, [])
      handlers.get(type).push(fn)
      return () => {}
    },
    emitWorldEvent: (ev) => { emitted.push(ev); return true },
    features: { get: (id) => featuresMap.get(id) ?? null },
    say() {}, showCallout() {}, playToneFX() {}, punch() {}, setGps() {}, clearGps() {},
    goal: (g) => { goalCard = g },
    pay: (n, l) => paid.push([n, l]),
    deeds: { add() {}, top() {} },
    guild: { progressGoal() {} },
    prompts: { ask() {} },
    money: (n) => 'R' + n,
    el: () => ({ append() {}, replaceChildren() {}, setAttribute() {}, addEventListener() {}, style: {}, classList: { toggle() {} }, dataset: {} }),
    button: () => ({ append() {}, dataset: {}, style: {} }),
    tags: () => ({}),
  }

  const social = createMpSocialLife(h)
  const arena = createMpArenaLife(h)
  featuresMap.set('mpsocial', social)
  featuresMap.set('mparena', arena)

  // Quick-Chat sends sanitized mp-chat event and deduplicates self-echo cleanly!
  assert.equal(social.sendQuickChat(0), true)
  const chatEv = emitted.at(-1)
  assert.equal(chatEv.type, 'mp-chat')
  // Simulate bridge self-echo -> must NOT duplicate entry
  for (const fn of handlers.get('mp-chat')) fn(chatEv, { from: P1 })
  assert.equal(social.chat.count, 1)

  // Flash brights behind P2 launches P2P Outrun duel request!
  assert.equal(arena.heard('brights'), true)
  assert.equal(emitted.at(-1).type, 'mp-duel-req')
  assert.equal(emitted.at(-1).to, P2)

  // Start Kasi Crown, claim it, and verify peer contact callback wires cleanly
  assert.equal(arena.startCrownMatch(), true)
  assert.equal(emitted.at(-1).type, 'mp-crown-start')
  arena.frame(0.1)
  assert.ok(goalCard && goalCard.title.includes('KASI CROWN'))
  assert.equal(typeof contactCb, 'function')

  social.dispose()
  arena.dispose()
})
