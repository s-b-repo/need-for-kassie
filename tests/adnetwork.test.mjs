// public/adnetwork.js: Anzu (through Playgama) as a source of brand adverts for adslots.js, tried against a
// stand-in for the SDK, since the real one comes only with an account.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ANZU_SCRIPTS, CONSENT, CONSENT_KEY, NETWORK_ORDER, cleanConfig, consented, createAdNetwork, createMultiAdNetwork, loadAdNetworks, loadAnzu, visibilityOf } from '../public/adnetwork.js'

// The SDK's documented surface (wiki.playgama.com .../intrinsic-ads/javascript), recording every call.
function fakeSdk() {
  const calls = { init: [], update: [], made: [], seen: [], destroyed: [] }
  let ready = false
  const AnzuCore = { initialize(o) { calls.init.push(o); ready = true }, isInitialized: () => ready, update(dt) { calls.update.push(dt) } }
  class AnzuAd {
    constructor(o) { this.o = o; this.canvas = { width: 0, height: 0 }; calls.made.push(this) }
    initialize() { this.started = true }
    getCanvas() { return this.canvas }
    getChannelName() { return this.o.channelName }
    getChannelStats() { return { impressions: 3, empties: 1 } }
    updateVisibility(v) { calls.seen.push([this.o.channelName, v]) }
    interact() { this.clicked = true }
    destroy() { calls.destroyed.push(this.o.channelName) }
  }
  return { AnzuCore, AnzuAd, calls }
}
const store = (v) => ({ getItem: (k) => (k === CONSENT_KEY ? v : null) })

test('the settings file: an app key, channel names, nothing else trusted', () => {
  assert.equal(cleanConfig(null), null)
  assert.equal(cleanConfig({ appKey: 'short' }), null)
  assert.equal(cleanConfig({ appKey: 'bad key with spaces' }), null)
  const c = cleanConfig({ appKey: 'abc123-XYZ', wide: ['w1', 'w1', 'bad name', 'w2'], logLevel: 9, scripts: ['../evil.js'] })
  assert.deepEqual(c.wide, ['w1', 'w2'])
  assert.equal(c.tall.length, 8)
  assert.equal(c.tall[0], 'kassie_tall_1')
  assert.equal(c.logLevel, 3)
  assert.equal(c.video, false)
  assert.deepEqual(c.scripts, ANZU_SCRIPTS, 'a script path outside the folder is ignored')
  assert.equal(cleanConfig({ appKey: 'abc123-XYZ', wide: Array.from({ length: 12 }, (_, i) => 'w' + i) }).wide.length, 8, 'at most 8: the atlas has 8 cells')
})

test('consent first: without a yes the SDK is never loaded', async () => {
  assert.equal(consented(store(null)), false)
  assert.equal(consented(store('off')), false)
  assert.equal(consented(store('on')), true)
  assert.equal(consented({ getItem() { throw new Error('blocked') } }), false)
  let fetched = 0
  const fetcher = async () => { fetched++; return { ok: true, json: async () => ({ appKey: 'abc123-XYZ' }) } }
  assert.equal(await loadAnzu({ storage: store(null), doc: {}, fetcher }), null)
  assert.equal(fetched, 0, 'not even the settings file is read')
  for (const k of ['title', 'text', 'yes', 'no']) assert.ok(CONSENT[k])
  assert.match(CONSENT.text, /IP address/)
})

test('loading: the documented scripts in order from the game\'s own site, then the globals', async () => {
  const { AnzuCore, AnzuAd } = fakeSdk()
  const added = [], view = {}
  const doc = {
    defaultView: view,
    head: { append(s) { added.push(s.src); queueMicrotask(() => { if (s.src.endsWith('AnzuAd.js')) Object.assign(view, { AnzuCore, AnzuAd }); s.onload() }) } },
    createElement: () => ({}),
  }
  const fetcher = async (u) => ({ ok: u === '/vendor/anzu/anzu.json', json: async () => ({ appKey: 'abc123-XYZ', video: true }) })
  const sdk = await loadAnzu({ storage: store('on'), doc, fetcher })
  assert.deepEqual(added, ANZU_SCRIPTS.map((f) => '/vendor/anzu/' + f))
  assert.equal(sdk.AnzuCore, AnzuCore)
  assert.equal(sdk.config.video, true)
  // A second drive in the same page: already loaded, no scripts added twice.
  assert.ok(await loadAnzu({ storage: store('on'), doc, fetcher }))
  assert.equal(added.length, ANZU_SCRIPTS.length)
  // A missing file stops it cleanly.
  const broken = { ...doc, defaultView: {}, head: { append(s) { queueMicrotask(() => s.onerror()) } } }
  assert.equal(await loadAnzu({ storage: store('on'), doc: broken, fetcher }), null)
  // No settings file: not installed.
  assert.equal(await loadAnzu({ storage: store('on'), doc, fetcher: async () => ({ ok: false }) }), null)
})

test('ads: one per channel, shown only once they have something, drawn to fill a cell, told how they are seen', () => {
  const sdk = fakeSdk(), config = cleanConfig({ appKey: 'abc123-XYZ', wide: ['w1', 'w2'], tall: ['t1'] })
  const net = createAdNetwork({ sdk, config })
  assert.equal(sdk.calls.init.length, 1)
  assert.deepEqual(sdk.calls.init[0], { appKey: 'abc123-XYZ', logLevel: 3, gdprConsentStatus: 1, gdprConsentString: '', isCoppaRegulated: false })
  assert.deepEqual(sdk.calls.made.map((a) => [a.o.channelName, a.o.aspectRatio, a.o.allowAudio, a.started]), [['w1', 2, false, true], ['w2', 2, false, true], ['t1', 2 / 3, false, true]])
  // Nothing to show yet: adslots keeps the house ads.
  assert.deepEqual(net.creatives, [])
  let changes = 0
  net.changed(() => changes++)
  sdk.calls.made[0].canvas = { width: 1024, height: 512 }
  sdk.calls.made[2].canvas = { width: 512, height: 768 }
  net.frame(0.016)
  assert.deepEqual(sdk.calls.update, [0.016])
  assert.equal(changes, 1)
  assert.deepEqual(net.creatives.map((c) => [c.id, c.places]), [['anzu-w1', ['billboard', 'board', 'roadside', 'rank']], ['anzu-t1', ['shelter', 'wall']]])
  net.frame(0.016)
  assert.equal(changes, 1, 'only on a change')
  // Drawing: cropped to fill, inside the cell.
  const ops = []
  const ctx = { save() {}, restore() {}, beginPath() {}, clip() {}, rect: (...a) => ops.push(['rect', ...a]), drawImage: (c, ...a) => ops.push(['draw', ...a]) }
  assert.equal(net.draw('anzu-w1', ctx, 0, 0, 512, 256), true)
  assert.deepEqual(ops, [['rect', 0, 0, 512, 256], ['draw', 0, 0, 512, 256]])
  assert.equal(net.draw('anzu-w2', ctx, 0, 0, 512, 256), false, 'no content, nothing drawn')
  assert.equal(net.draw('nope', ctx, 0, 0, 512, 256), false)
  // Seen: the board's measurements, in Anzu's terms.
  net.seen('anzu-w1', { share: 0.04, facing: Math.cos(Math.PI / 6), visible: 0.8 })
  net.seen('anzu-t1', null)
  assert.deepEqual(sdk.calls.seen, [['w1', { angle: 30, visibility: 0.04, viewability: 0.8 }], ['t1', { angle: 90, visibility: 0, viewability: 0 }]])
  net.click('anzu-w1')
  assert.ok(sdk.calls.made[0].clicked)
  assert.deepEqual(net.stats()['anzu-w1'], { channel: 'w1', impressions: 3, empties: 1 })
  net.dispose()
  assert.deepEqual(sdk.calls.destroyed, ['w1', 'w2', 't1'])
  net.frame(0.016)
  assert.equal(sdk.calls.update.length, 2, 'nothing after dispose')
})

test('visibility: off screen, back faces and bad numbers are zero', () => {
  assert.deepEqual(visibilityOf(null), { angle: 90, visibility: 0, viewability: 0 })
  assert.deepEqual(visibilityOf({ share: 0.1, facing: -0.5, visible: 1 }), { angle: 90, visibility: 0, viewability: 0 })
  assert.deepEqual(visibilityOf({ share: 0.1, facing: 1, visible: 2 }), { angle: 0, visibility: 0.1, viewability: 1 })
  assert.deepEqual(visibilityOf({ share: NaN, facing: 1, visible: 1 }), { angle: 90, visibility: 0, viewability: 0 })
  // A broken SDK never takes the game down.
  const bad = { AnzuCore: { initialize() { throw new Error('no network') } }, AnzuAd: class {} }
  assert.equal(createAdNetwork({ sdk: bad, config: cleanConfig({ appKey: 'abc123-XYZ' }) }), null)
  assert.equal(createAdNetwork({}), null)
})

test('multi-network waterfall routes creatives per owner, isolates failures and respects consent', async () => {
  assert.deepEqual(NETWORK_ORDER, ['anzu', 'gadsme', 'adverty', 'frameplay'])
  const calls = { seen: [], click: [], frame: [], dispose: 0, notify: null }
  const p1 = {
    name: 'anzu',
    creatives: [{ id: 'shared-1', places: ['billboard'], wide: true }],
    draw: (id) => id === 'shared-1',
    seen: (id, v) => calls.seen.push(['p1', id, v]),
    frame: () => { throw new Error('boom') },
    changed: (fn) => { calls.notify = fn; return () => {} },
    click: (id) => calls.click.push(['p1', id]),
    stats: () => ({ 'shared-1': { ok: 1 } }),
    dispose: () => { calls.dispose++ },
  }
  const p2 = {
    name: 'gadsme',
    creatives: [{ id: 'shared-1', places: ['billboard'], wide: true }, { id: 'g-1', places: ['wall'], tall: true }],
    draw: (id) => id === 'g-1',
    seen: (id, v) => calls.seen.push(['p2', id, v]),
    frame: (dt) => calls.frame.push(dt),
    changed: () => () => {},
    click: (id) => calls.click.push(['p2', id]),
    stats: () => ({ 'g-1': { ok: 2 } }),
    dispose: () => { calls.dispose++ },
  }
  const multi = createMultiAdNetwork([p1, p2])
  assert.deepEqual(multi.names, ['anzu', 'gadsme'])
  assert.deepEqual(multi.creatives.map((c) => c.id), ['shared-1', 'g-1'])
  assert.equal(multi.draw('shared-1', {}, 0, 0, 512, 256), true)
  assert.equal(multi.draw('g-1', {}, 0, 0, 256, 384), true)
  multi.seen('shared-1', { share: 0.1 })
  multi.seen('g-1', { share: 0.2 })
  multi.click('g-1')
  assert.deepEqual(calls.seen, [['p1', 'shared-1', { share: 0.1 }], ['p2', 'g-1', { share: 0.2 }]])
  assert.deepEqual(calls.click, [['p2', 'g-1']])
  multi.frame(0.016)
  assert.deepEqual(calls.frame, [0.016], 'p1 error does not stop p2')
  assert.deepEqual(multi.stats(), { 'shared-1': { ok: 1 }, 'g-1': { ok: 2 } })
  let heard = 0
  multi.changed(() => heard++)
  calls.notify()
  assert.equal(heard, 1)
  multi.dispose()
  assert.equal(calls.dispose, 2)
  assert.equal(await loadAdNetworks({ storage: store('off'), doc: {} }), null)
  assert.equal(createMultiAdNetwork([]), null)
})
