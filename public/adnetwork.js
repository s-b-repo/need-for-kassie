// Brand adverts from an ad network on the game's billboards and posters: Anzu, through Playgama's intrinsic-ads
// programme (https://wiki.playgama.com/playgama/guides/monetization/intrinsic-ads/javascript). Anzu sells the
// space to advertisers and pays per view; the game draws each advert and tells Anzu how well it is seen.
//
// Off until all three hold:
//   1. the SDK is installed: Playgama/Anzu's "intrinsic-ads-js-sdk" folder copied to public/vendor/anzu/ (not
//      in git: it is their code, licensed to the account holder), with public/vendor/anzu/anzu.json beside it:
//        { "appKey": "<from dashboard.anzu.io>", "wide": ["kassie_wide_1", ...], "tall": ["kassie_tall_1", ...],
//          "video": false, "logLevel": 3 }
//      wide and tall are the channel names (one AnzuAd each; defaults kassie_wide_1..8 and kassie_tall_1..8).
//   2. the player has said yes to the question in CONSENT (localStorage CONSENT_KEY = 'on'). No means the SDK is
//      never loaded, so Anzu learns nothing; the boards show direct sponsors or the game's own invented ads.
//   3. the player is an adult (rating.js): the age question comes first, so isCoppaRegulated is false.
//
//   const sdk = await loadAnzu()                  null when not installed or the player said no
//   const net = createAdNetwork({ sdk, config })  sdk: { AnzuCore, AnzuAd, config }
//   net.creatives -> [{ id, network: 'anzu', places, wide | tall }]   the ads that have something to show now
//   net.draw(id, ctx, x, y, w, h) -> bool         paints that ad into a cell of the paid atlas (adslots.js),
//                                                 cropped to fill it, never stretched
//   net.seen(id, v)                               v: adslots viewable() of the board showing it best, or null
//   net.frame(dt)                                 every frame: AnzuCore.update, and the fill watch
//   net.changed(fn)                               fn() when an ad gains or loses something to show
//   net.click(id), net.stats(), net.dispose()
//
// Anzu's own numbers decide what it pays. The game reports, per ad and every tenth of a second, the board that
// shows it best: angle (degrees off the face's normal, 0..90), visibility (its share of the screen, 0..1) and
// viewability (the share of the face in sight, 0..1; 0 when no board showing it is on screen). These are the
// same measurements adslots.js makes for the IAB in-game rule, so a sponsor and Anzu see the same game.
// Views of network ads are never sent to the game's own report (adslots.js): Anzu counts them.

export const ANZU_SCRIPTS = ['core/SDKLoader.js', 'utils/AnzuDebug.js', 'utils/AnzuMath.js', 'utils/UriSchema.js', 'core/AnzuCore.js',
  'core/ChannelManager.js', 'core/RenderManager.js', 'AnzuAd.js']
export const CONSENT_KEY = 'kassie-ads-network'
export const CONSENT = {
  title: 'Brand adverts on the billboards',
  text: 'Some billboards and posters in the game can show real adverts from Anzu, an advertising network, which ' +
    'pays the game per view. If you allow it, Anzu receives your IP address, basic device details and which ' +
    'adverts you saw, and may use them to choose adverts. If you say no, Anzu is never contacted and the ' +
    'boards show the game\'s own made-up adverts. You can change this in the pause menu.',
  yes: 'Allow Anzu adverts',
  no: 'No thanks',
}
const WIDE_PLACES = ['billboard', 'board', 'roadside', 'rank']
const TALL_PLACES = ['shelter', 'wall']
const NAME = /^[\w-]{1,64}$/, SCRIPT = /^[\w-]+(\/[\w-]+)*\.js$/, KEY = /^[\w-]{8,128}$/, VENDOR_KEY = /^[A-Za-z0-9_=+/-]{8,128}$/
const LOCAL_BASE = /^\/(?:[\w-]+\/)*$/
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function hasBadKeys(v, depth = 0) {
  if (!v || typeof v !== 'object') return false
  if (depth > 5) return true
  if (Array.isArray(v)) {
    for (const item of v) if (hasBadKeys(item, depth + 1)) return true
    for (const k of Object.keys(v)) if (BAD_KEYS.has(k)) return true
    return false
  }
  for (const k of Object.keys(v)) {
    if (BAD_KEYS.has(k) || hasBadKeys(v[k], depth + 1)) return true
  }
  return false
}

export function safeLocalBase(base) {
  return typeof base === 'string' && LOCAL_BASE.test(base) && !base.includes('..') ? base : null
}

const { max, min, acos, PI } = Math
const clamp01 = (v) => (Number.isFinite(v) ? max(0, min(1, v)) : 0)

export function consented(storage = globalThis.localStorage) {
  try { return storage?.getItem?.(CONSENT_KEY) === 'on' } catch { return false }
}

// The settings file, checked: { appKey, wide, tall, video, logLevel } or null.
export function cleanConfig(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json) || hasBadKeys(json) || !KEY.test(json.appKey ?? '')) return null
  const names = (list, kind) => {
    const out = (Array.isArray(list) ? list : Array.from({ length: 8 }, (_, i) => `kassie_${kind}_${i + 1}`)).filter((n) => typeof n === 'string' && !BAD_KEYS.has(n) && NAME.test(n))
    return [...new Set(out)].slice(0, 8)
  }
  const level = Number.isInteger(json.logLevel) && json.logLevel >= 0 && json.logLevel <= 4 ? json.logLevel : 3
  const scripts = Array.isArray(json.scripts) && json.scripts.length > 0 && json.scripts.length <= 16 && json.scripts.every((s) => typeof s === 'string' && SCRIPT.test(s)) ? json.scripts : ANZU_SCRIPTS
  return { appKey: json.appKey, wide: names(json.wide, 'wide'), tall: names(json.tall, 'tall'), video: json.video === true, logLevel: level, scripts }
}

// Loads the SDK from base (same site: the game's CSP allows no other scripts), one file after another in the
// documented order. null when the player has not said yes, the files are not installed, or they fail to load.
export async function loadAnzu({ base = '/vendor/anzu/', storage = globalThis.localStorage, doc = globalThis.document, fetcher = (u) => fetch(u, { cache: 'no-store' }) } = {}) {
  const safeBase = safeLocalBase(base)
  if (!safeBase || !consented(storage) || !doc) return null
  let config = null
  try {
    const r = await fetcher(safeBase + 'anzu.json')
    config = r.ok ? cleanConfig(await r.json()) : null
  } catch {}
  if (!config) return null
  const g = doc.defaultView ?? globalThis
  // Loaded already (a second drive in the same page): the scripts are not added twice.
  const have = () => typeof g.AnzuCore?.initialize === 'function' && typeof g.AnzuAd === 'function'
  if (have()) return { AnzuCore: g.AnzuCore, AnzuAd: g.AnzuAd, config }
  for (const file of config.scripts) {
    if (typeof file !== 'string' || !SCRIPT.test(file)) return null
    const ok = await new Promise((done) => {
      const s = doc.createElement('script')
      s.src = safeBase + file
      s.async = false
      s.onload = () => done(true)
      s.onerror = () => done(false)
      doc.head.append(s)
    })
    if (!ok) { console.warn('adnetwork: could not load', safeBase + file); return null }
  }
  if (typeof g.AnzuCore?.initialize !== 'function' || typeof g.AnzuAd !== 'function') { console.warn('adnetwork: the Anzu SDK did not define AnzuCore and AnzuAd'); return null }
  return { AnzuCore: g.AnzuCore, AnzuAd: g.AnzuAd, config }
}

// What Anzu is told about an ad, from adslots.js viewable(): { share, facing, visible } or null (not on screen).
export function visibilityOf(v) {
  if (!v || !(v.share > 0) || !(v.facing > 0)) return { angle: 90, visibility: 0, viewability: 0 }
  return { angle: Math.round((acos(min(1, v.facing)) * 180) / PI * 10) / 10, visibility: clamp01(v.share), viewability: clamp01(v.visible) }
}

export function createAdNetwork({ sdk, config = sdk?.config, consent = true } = {}) {
  const ads = new Map() // id -> { ad, wide, live }
  const listeners = new Set()
  let gone = false
  if (!sdk || !config) return null
  const { AnzuCore, AnzuAd } = sdk
  try {
    if (!AnzuCore.isInitialized?.())
      AnzuCore.initialize({ appKey: config.appKey, logLevel: config.logLevel, gdprConsentStatus: consent ? 1 : 0, gdprConsentString: '', isCoppaRegulated: false })
  } catch (e) { console.warn('adnetwork: Anzu would not start', e?.message ?? e); return null }
  const make = (names, wide) => names.forEach((channelName, i) => {
    try {
      const ad = new AnzuAd({ channelName, aspectRatio: wide ? 2 : 2 / 3, isDynamic: true, isClickable: false, allowVideo: config.video, allowAudio: false, shrinkToFit: true })
      ad.initialize?.()
      ads.set(`anzu-${wide ? 'w' : 't'}${i + 1}`, { ad, wide, live: false })
    } catch (e) { console.warn('adnetwork: no ad for channel', channelName, e?.message ?? e) }
  })
  make(config.wide, true)
  make(config.tall, false)
  const canvasOf = (a) => { try { const c = a.ad.getCanvas?.(); return c && c.width > 0 && c.height > 0 ? c : null } catch { return null } }

  function frame(dt) {
    if (gone) return
    try { AnzuCore.update(max(0, +dt || 0)) } catch {}
    let moved = false
    for (const a of ads.values()) {
      const live = !!canvasOf(a)
      if (live !== a.live) { a.live = live; moved = true }
    }
    if (moved) for (const fn of listeners) fn()
  }
  function draw(id, ctx, x, y, w, h) {
    const a = ads.get(id), c = a && canvasOf(a)
    if (!c || !ctx) return false
    const s = max(w / c.width, h / c.height), cw = c.width * s, ch = c.height * s
    let saved = false
    try {
      ctx.save()
      saved = true
      ctx.beginPath()
      ctx.rect(x, y, w, h)
      ctx.clip()
      ctx.drawImage(c, x + (w - cw) / 2, y + (h - ch) / 2, cw, ch)
      return true
    } catch {
      return false
    } finally {
      if (saved) try { ctx.restore() } catch {}
    }
  }
  function seen(id, v) {
    const a = ads.get(id)
    if (!a || gone) return
    try { a.ad.updateVisibility(visibilityOf(v)) } catch {}
  }
  return {
    get creatives() {
      return [...ads].filter(([, a]) => a.live).map(([id, a]) => (a.wide ? { id, network: 'anzu', places: WIDE_PLACES, wide: true } : { id, network: 'anzu', places: TALL_PLACES, tall: true }))
    },
    draw,
    seen,
    frame,
    changed(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    click(id) { try { ads.get(id)?.ad.interact?.() } catch {} },
    stats() {
      const out = {}
      for (const [id, a] of ads) { try { out[id] = { channel: a.ad.getChannelName?.(), ...(a.ad.getChannelStats?.() ?? {}) } } catch {} }
      return out
    },
    dispose() {
      gone = true
      listeners.clear()
      for (const a of ads.values()) { try { a.ad.updateVisibility?.(visibilityOf(null)); a.ad.destroy?.() } catch {} }
      ads.clear()
    },
  }
}

// Supported intrinsic billboard/poster ad-network vendors, in waterfall priority order.
// Direct sponsors (sponsors.json via adslots.js) always take atlas cells first, then these fill the rest.
export const NETWORK_ORDER = ['anzu', 'gadsme', 'adverty', 'frameplay']

// Combines multiple ad-network providers into one adslots.js-compatible provider.
// Each creative is routed strictly to its owning network; a failing network never blocks the others.
export function createMultiAdNetwork(providers = []) {
  const list = providers.filter((p) => p && typeof p.draw === 'function')
  if (!list.length) return null
  if (list.length === 1) return list[0]
  const listeners = new Set()
  const owner = new Map() // creativeId -> provider
  const unsubs = []
  let gone = false

  const sync = () => {
    owner.clear()
    const merged = []
    for (const p of list) {
      let items = []
      try { items = p.creatives ?? [] } catch { continue }
      for (const c of items) {
        if (!c || typeof c.id !== 'string' || !c.id || BAD_KEYS.has(c.id) || owner.has(c.id)) continue
        owner.set(c.id, p)
        merged.push(c)
      }
    }
    return merged
  }
  const notify = () => {
    if (gone) return
    sync()
    for (const fn of listeners) fn()
  }
  for (const p of list) {
    try {
      const off = p.changed?.(notify)
      if (typeof off === 'function') unsubs.push(off)
    } catch {}
  }
  sync()

  return {
    get names() { return list.map((p) => p.name ?? 'network') },
    get creatives() { return sync() },
    draw(id, ctx, x, y, w, h) {
      const p = owner.get(id)
      if (!p) return false
      try { return !!p.draw(id, ctx, x, y, w, h) } catch { return false }
    },
    seen(id, v) {
      const p = owner.get(id)
      if (!p || gone) return
      try { p.seen?.(id, v) } catch {}
    },
    frame(dt) {
      if (gone) return
      for (const p of list) { try { p.frame?.(dt) } catch {} }
    },
    changed(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    click(id) { try { owner.get(id)?.click?.(id) } catch {} },
    stats() {
      const out = {}
      for (const p of list) {
        try {
          for (const [k, v] of Object.entries(p.stats?.() ?? {})) {
            if (!BAD_KEYS.has(k)) out[k] = v
          }
        } catch {}
      }
      return out
    },
    dispose() {
      gone = true
      listeners.clear()
      for (const off of unsubs) { try { off() } catch {} }
      unsubs.length = 0
      for (const p of list) { try { p.dispose?.() } catch {} }
      owner.clear()
    },
  }
}

// Generic opt-in vendor loader for custom WebGL/JS intrinsic ad adapters installed under public/vendor/<id>/.
// Expects <base>/<id>/config.json with { appKey, scripts: [...], adapter: "<file>.js" } where the adapter
// exports createProvider({ config, consent }). Never loads anything without player consent or installed files.
export async function loadVendorNetwork(id, { base = '/vendor/', storage = globalThis.localStorage, doc = globalThis.document, fetcher = (u) => fetch(u, { cache: 'no-store' }) } = {}) {
  const safeBase = safeLocalBase(base)
  if (!safeBase || !NETWORK_ORDER.includes(id) || !NAME.test(id ?? '') || BAD_KEYS.has(id) || !consented(storage) || !doc) return null
  if (id === 'anzu') {
    const sdk = await loadAnzu({ base: safeBase + 'anzu/', storage, doc, fetcher })
    if (!sdk) return null
    const net = createAdNetwork({ sdk })
    return net ? Object.assign(net, { name: 'anzu' }) : null
  }
  let config = null
  try {
    const r = await fetcher(`${safeBase}${id}/config.json`)
    if (!r.ok) return null
    const json = await r.json()
    if (!json || typeof json !== 'object' || Array.isArray(json) || hasBadKeys(json) || !VENDOR_KEY.test(json.appKey ?? '')) return null
    if (json.scripts !== undefined && (!Array.isArray(json.scripts) || json.scripts.length > 16 || !json.scripts.every((s) => typeof s === 'string' && SCRIPT.test(s)))) return null
    config = json
  } catch { return null }
  if (typeof config.adapter !== 'string' || !SCRIPT.test(config.adapter)) return null
  try {
    const mod = await import(`${safeBase}${id}/${config.adapter}`)
    const net = typeof mod?.createProvider === 'function' ? await mod.createProvider({ config, consent: true }) : null
    return net ? Object.assign(net, { name: id }) : null
  } catch (e) {
    console.warn(`adnetwork: ${id} failed`, e?.message ?? e)
    return null
  }
}

// Loads every consented, installed network in NETWORK_ORDER and merges them into one waterfall provider.
export async function loadAdNetworks(opts = {}) {
  const { storage = globalThis.localStorage } = opts
  if (!consented(storage)) return null
  const results = await Promise.all(NETWORK_ORDER.map((id) => loadVendorNetwork(id, opts).catch(() => null)))
  const loaded = results.filter(Boolean)
  if (!loaded.length) return null
  return loaded.length === 1 ? loaded[0] : createMultiAdNetwork(loaded)
}
