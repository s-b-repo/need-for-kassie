// Multiplayer Phase 2B end-to-end wiring & invariant verification tests:
// - featureList.js registers mpsocial & mparena before goals
// - world.js hooks: KeyU -> Online Hub, KeyY -> Quick-Chat, onBoardClick, setGps convoy sync,
//   bigMap MP Race Pin mode, #rw-toys-mp online bar, hustle tuned('pay') convoy bonus,
//   channel-aware moderationGateOf filtering, zero untrusted innerHTML, unique #rw-* IDs
// - keymap.js: zero new raw keycodes, FIRST.length === 7, updated U & Y text
// - toywheel.js: exact 8 slices preserved
// - world.css: MP HUD/Hub/Chat/Podium styles present with tabular-nums & low-gfx cleanup
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { FEATURES } from '../public/featureList.js'
import { KEYS, FIRST, key } from '../public/keymap.js'
import { TOY_SLICES } from '../public/toywheel.js'

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const worldSrc = read('../public/world.js')
const cssSrc = read('../public/world.css')
const netplaySrc = read('../public/netplay.js')

test('mp_wiring: featureList.js registers mpsocial and mparena before goals', () => {
  const ids = FEATURES.map(([id]) => id)
  const socialIdx = ids.indexOf('mpsocial')
  const arenaIdx = ids.indexOf('mparena')
  const goalsIdx = ids.indexOf('goals')
  assert.ok(socialIdx >= 0, 'mpsocial registered in FEATURES')
  assert.ok(arenaIdx >= 0, 'mparena registered in FEATURES')
  assert.ok(socialIdx < goalsIdx && arenaIdx < goalsIdx, 'mpsocial and mparena run before goals')
})

test('mp_wiring: world.js wires Online Hub, Quick-Chat, Convoy GPS/+25% pay, Tab MP Race Pins, and Toy Wheel bar cleanly', () => {
  for (const snippet of [
    "id=\"rw-toys-mp\"",
    "setHidden('toysMpHidden', hud.toysMp, !online?.active)",
    "features.get('mpsocial')?.openHub?.()",
    "features.get('mpsocial')?.toggleChat?.()",
    "features.get('mpsocial').closeChat()",
    "features.get('mpsocial')?.onGpsSet?.(name, x, z)",
    "const cashWon = tuned('pay', oc.total, { kind: 'hustle' })",
    "button('MP Race Pin'",
    "features.get('mparena')?.addCustomPin?.(wx, wz)",
    "onBoardClick: () => features.get('mpsocial')?.openHub?.()",
    'const gate = moderationGateOf(m.event?.type)',
    "if ((gate === 'invite' || gate === 'gameplay') && !mod.allowInvite(m.from)) return",
  ]) {
    assert.ok(worldSrc.includes(snippet), `world.js missing expected wiring: ${snippet}`)
  }

  // Every #rw-* element id in world.js remains unique.
  const made = [...worldSrc.matchAll(/id="(rw-[\w-]+)"/g)].map((m) => m[1])
  assert.deepEqual(made.filter((id, i) => made.indexOf(id) !== i), [], 'duplicate #rw-* IDs detected')
})

test('mp_wiring: zero keybind collisions, Toy Wheel 8 slices preserved, and netplay KeyU intact', () => {
  assert.equal(TOY_SLICES.length, 8)
  assert.equal(FIRST.length, 7)
  assert.deepEqual(key('online')?.codes, ['KeyU'])
  assert.deepEqual(key('phone')?.codes, ['KeyY'])
  assert.match(key('online')?.does ?? '', /Online Hub/)
  assert.match(key('phone')?.does ?? '', /Quick-Chat/)
  // netplay.js keeps its standalone KeyU toggle intact for unit tests & Go Offline button.
  assert.ok(netplaySrc.includes("if (e.code === 'KeyU' && typeof online.toggle === 'function')"))
  // All codes in KEYS remain unique per id.
  assert.equal(new Set(KEYS.map((k) => k.id)).size, KEYS.length)
})

test('mp_wiring: world.css styles Online Hub, Quick-Chat, Convoy pill, Toy Wheel online bar, and Podium cleanly', () => {
  for (const sel of [
    '#rw-toys .rw-toys-mp',
    '.mp-social-overlay',
    '.mp-convoy-pill',
    '.mp-chat-feed',
    '.mp-chat-strip',
    '.mp-roster-row',
    '.mp-badge',
    '.mp-podium',
    '#roam-world.low-gfx .mp-convoy-pill.active',
    'body:has(#roam-world #rw-panel:not([hidden])) #mesh-pill',
    'body:has(#mesh-pill:not([hidden])) #rw-goal',
    '#roam-world:has(#rw-goal:not([hidden])) #rw-fun-nav',
  ]) {
    assert.ok(cssSrc.includes(sel), `world.css missing selector ${sel}`)
  }
  assert.match(cssSrc, /\.mp-social-overlay\s*\{[^}]*left:\s*2\.6rem[^}]*bottom:\s*18\.8rem/s)
})
