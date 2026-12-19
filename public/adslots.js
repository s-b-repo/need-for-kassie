// Paid advertising on the in-game billboards, counted by view. Sponsors' pictures replace the game's own
// invented ads on chosen boards; every view that meets the industry's in-game standard is counted
// and reported, so the space can be sold per thousand views.
//
// What counts as a view follows the IAB / MRC Intrinsic In-Game measurement guidelines (2.0, 2022):
// the ad fills at least 1.5 % of the screen, at least half of it is in sight (on the screen and not
// behind a building), it faces the camera at no more than 55 degrees, and all of that holds for one
// second in a row. One board counts again only after it has been out of sight for two seconds and
// ten seconds have passed since its last view. Seconds in view are counted too.
//
// The sponsors are listed at /ads/sponsors.json, which play.mjs takes from the ad server (and serves
// from public/assets/sponsors.json when that cannot be reached); a host without play.mjs serves the
// shipped file, which is tried next (SOURCES). The list:
//   { "report": "/ads/impressions" | null,   where views are sent (same site: the game's CSP allows
//                                            no other), or null to keep the count on this machine
//     "rotate": 0,                           seconds before a board changes advert (0: fixed per run)
//     "creatives": [{ "id": "acme-jan", "advertiser": "Acme", "image": "sponsor-acme-jan.webp",
//                     "weight": 1, "start": "2027-01-01", "end": "2027-03-31",
//                     "places": ["billboard", "board"] }] }
//   Images are 2:1 (best 1024 x 512) .webp files, looked for beside the list it came from (/ads/<image>
//   or public/assets/<image>; play.mjs serves no sub-folders in /assets/ and no .png).
//   places: billboard (the drops' billboards, the default) and board (the ad boards that are smashed
//   and collected; only for adverts that ask for it).
//   With no creatives every board shows the game's own invented ads, as before.
//
// Players can stop the sending (not the ads) with localStorage 'kassie-ads-report' = 'off'.
// A report holds only a random id for the run, the day, and views and seconds per advert.
//
//   import { adSlots } from './adslots.js'
//   const paid = adSlots()                     one per page; breakers.js and adboards.js use it
//   paid.assign(key, place, aspect) -> { id, rect } | null   rect [x, y, w, h] in the atlas's uv,
//                                              cropped to the face's aspect (width / height)
//   paid.show(key, place, corners, normal)     a board is standing there, showing its advert
//   paid.hide(key)                             it is gone (knocked down, smashed, out of range)
//   paid.measure(camera, { dt, blocked })      every frame (world.js), after the camera has moved;
//                                              blocked(x0, z0, x1, z1) is true where a building
//                                              stands between (city.blocked(..., 2.2, false))
//   paid.texture, paid.ready, paid.changed(fn), paid.totals(), paid.flush(), paid.dispose()
import * as THREE from './three.module.min.js'

const { min, max, abs, floor, PI, cos } = Math
// A sponsor's picture: at most this many bytes and pixels, read from its WebP header before decoding.
export const MAX_BYTES = 2 * 1024 * 1024
export const MAX_SIDE = [4096, 2048]
// The canvas size a WebP file declares, from its header: { w, h }, or null when it is not a WebP.
export function webpSize(b) {
  if (!(b instanceof Uint8Array) || b.length < 30) return null
  const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
  if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return null
  const kind = tag(12)
  if (kind === 'VP8X') return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) }
  if (kind === 'VP8L') {
    if (b[20] !== 0x2f) return null
    const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)
    return { w: 1 + (v & 0x3fff), h: 1 + ((v >>> 14) & 0x3fff) }
  }
  if (kind === 'VP8 ') {
    if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null
    return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff }
  }
  return null
}
export const VIEW = { share: 0.015, visible: 0.5, angle: (55 * PI) / 180, seconds: 1, gap: 2, again: 10, far: 450 }
export const PLACES = ['billboard', 'board']
export const DEFAULT_PLACES = ['billboard']
export const ATLAS = { cols: 4, rows: 2, w: 512, h: 256 } // 8 adverts at a time, each 2:1
export const OPT_OUT = 'kassie-ads-report'

const hash = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}
export const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10)

// The adverts running on a day, for a place.
export function running(creatives, place, today = day()) {
  return creatives.filter((c) => (c.places ?? DEFAULT_PLACES).includes(place) && (!c.start || c.start <= today) && (!c.end || today <= c.end) && (c.weight ?? 1) > 0)
}
// The advert a board shows: weighted, and the same for the same board in the same period.
export function pick(creatives, key, place, { today = day(), period = 0 } = {}) {
  const list = running(creatives, place, today)
  if (!list.length) return null
  const total = list.reduce((s, c) => s + (c.weight ?? 1), 0)
  let r = hash(key + ':' + period) * total
  for (const c of list) if ((r -= c.weight ?? 1) < 0) return c
  return list[list.length - 1]
}

// The part of a 2:1 cell that fills a face of another shape.
export function crop([x, y, w, h], aspect) {
  if (!(aspect > 0) || abs(aspect - 2) < 1e-6) return [x, y, w, h]
  if (aspect > 2) { const k = 2 / aspect; return [x, y + (h * (1 - k)) / 2, w, h * k] }
  const k = aspect / 2
  return [x + (w * (1 - k)) / 2, y, w * k, h]
}
// A polygon in normalised device coordinates cut to one edge of the screen (coordinate·sign <= 1).
function clip(pts, axis, sign) {
  const out = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], da = 1 - a[axis] * sign, db = 1 - b[axis] * sign
    if (da >= 0) out.push(a)
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db)
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
  }
  return out
}
function polygonArea(pts) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length]
    a += ax * by - bx * ay
  }
  return abs(a) / 2
}
// Is a board seen? quad: { corners: [4 Vector3, in order round the face], normal: Vector3 }.
// camera: a THREE camera with its matrices current. Returns { share, facing, visible, ok }.
const P = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3()
export function viewable(quad, camera, { blocked = null } = {}) {
  const out = { share: 0, facing: 0, visible: 0, ok: false }
  camera.getWorldPosition(E)
  C.set(0, 0, 0)
  for (const c of quad.corners) C.add(c)
  C.multiplyScalar(0.25)
  if (E.distanceTo(C) > VIEW.far) return out
  // Facing: the face's normal against the way to the camera.
  D.copy(E).sub(C).normalize()
  out.facing = D.dot(quad.normal)
  if (out.facing < cos(VIEW.angle)) return out
  // Share of the screen: the projected face, clipped to the screen's edges.
  let pts = []
  for (const c of quad.corners) {
    P.copy(c).applyMatrix4(camera.matrixWorldInverse)
    if (P.z > -camera.near) return out // a corner behind the camera: not counted
    P.applyMatrix4(camera.projectionMatrix)
    pts.push([P.x, P.y])
  }
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]]) pts = clip(pts, axis, sign)
  out.share = polygonArea(pts) / 4 // NDC spans 2 x 2, so a quarter of the area is the share of the screen
  if (out.share < VIEW.share) return out
  // In sight: five points on the face (the corners drawn in by a tenth, and the middle), each on the
  // screen and with nothing built between it and the camera.
  let seen = 0
  const samples = [...quad.corners.map((c) => P.copy(c).lerp(C, 0.1).clone()), C.clone()]
  for (const s of samples) {
    const q = s.clone().project(camera)
    if (q.x < -1 || q.x > 1 || q.y < -1 || q.y > 1 || q.z < -1 || q.z > 1) continue
    if (blocked && blocked(E.x, E.z, s.x, s.z, E.y, s.y)) continue
    seen++
  }
  out.visible = seen / samples.length
  out.ok = out.visible >= VIEW.visible
  return out
}

// Turns a board's moments in view into counted views.
export function createTally() {
  const boards = new Map() // key -> { on, off, counted, last }
  const counts = new Map() // creative id -> { views, seconds }
  return {
    counts,
    frame(key, id, ok, dt, now) {
      let b = boards.get(key)
      if (!b) boards.set(key, (b = { on: 0, off: 0, counted: false, last: -Infinity, id }))
      if (b.id !== id) { b.id = id; b.on = 0; b.counted = false }
      const c = counts.get(id) ?? { views: 0, seconds: 0 }
      counts.set(id, c)
      if (!ok) {
        b.on = 0
        b.off += dt
        if (b.off >= VIEW.gap) b.counted = false
        return false
      }
      b.off = 0
      b.on += dt
      c.seconds += dt
      if (!b.counted && b.on >= VIEW.seconds - 1e-6 && now - b.last >= VIEW.again - 1e-6) {
        b.counted = true
        b.last = now
        c.views++
        return true
      }
      return false
    },
    // Out of range: its run in view ends, but the time of its last view is kept.
    forget(key) { const b = boards.get(key); if (b) { b.on = 0; b.off = VIEW.gap; b.counted = false } },
  }
}

// Where the sponsor list is looked for, in order: play.mjs's /ads/ (which takes it from the ad server
// and falls back to the shipped file), then the shipped file itself, for a host without play.mjs.
export const SOURCES = ['/ads/sponsors.json', new URL('./assets/sponsors.json', import.meta.url).href]
export function createAdSlots({ manifest = null, url = SOURCES, base = null, storage = globalThis.localStorage ?? null, send = null, now = () => performance.now() / 1000, load = typeof document !== 'undefined', clock = Date.now } = {}) {
  let creatives = [], rotate = 0, report = null
  const shown = new Map() // key -> { place, corners, normal, id }
  const listeners = new Set()
  const tally = createTally()
  const session = Math.random().toString(36).slice(2, 10)
  const cells = new Map() // creative id -> cell index
  let canvas = null, ctx = null, sent = new Map(), flushIn = 30, gone = false
  // The address the list came from: its pictures are looked for beside it.
  let from = new URL([url].flat()[0], globalThis.location?.href ?? 'http://localhost/').href
  // The atlas the boards sample for a paid advert: 8 cells of 512 x 256.
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas')
    canvas.width = ATLAS.cols * ATLAS.w
    canvas.height = ATLAS.rows * ATLAS.h
    ctx = canvas.getContext('2d')
  }
  const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.DataTexture(new Uint8Array(4), 1, 1)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  // take() may run before this function returns: everything it touches is declared above it.
  const period = () => (rotate > 0 ? floor(clock() / 1000 / rotate) : 0)
  let shownPeriod = 0
  const rectOf = (k) => [(k % ATLAS.cols) / ATLAS.cols, 1 - (floor(k / ATLAS.cols) + 1) / ATLAS.rows, 1 / ATLAS.cols, 1 / ATLAS.rows]
  async function take(json) {
    creatives = (json?.creatives ?? []).filter((c) => c && typeof c.id === 'string' && /^[\w-]{1,64}$/.test(c.id)).slice(0, ATLAS.cols * ATLAS.rows)
    rotate = max(0, +json?.rotate || 0)
    report = typeof json?.report === 'string' && /^\/(?![\/\\])/.test(json.report) ? json.report : null
    // Pictures: same site only, drawn to fill their cell (cropped to 2:1, never stretched).
    if (ctx) {
      let k = 0
      const ok = []
      for (const c of creatives) {
        if (!/^[\w-]+\.webp$/.test(c.image ?? '')) continue
        let blob = null
        try {
          // Read the size from the file's header before anything decodes it: a tiny file can declare a
          // huge canvas (a decompression bomb), and the ad host is not ours.
          const res = await fetch(new URL(c.image, base ?? from).href)
          if (!res.ok) throw new Error('HTTP ' + res.status)
          const bytes = new Uint8Array(await res.arrayBuffer())
          if (bytes.length > MAX_BYTES) throw new Error('too big a file')
          const size = webpSize(bytes)
          if (!size || size.w > MAX_SIDE[0] || size.h > MAX_SIDE[1]) throw new Error('not a WebP of at most ' + MAX_SIDE.join('×'))
          blob = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))
          const img = new Image()
          img.decoding = 'async'
          img.src = blob
          await img.decode()
          const x = (k % ATLAS.cols) * ATLAS.w, y = floor(k / ATLAS.cols) * ATLAS.h
          const s = max(ATLAS.w / img.naturalWidth, ATLAS.h / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s
          ctx.save()
          ctx.beginPath()
          ctx.rect(x, y, ATLAS.w, ATLAS.h)
          ctx.clip()
          ctx.drawImage(img, x + (ATLAS.w - w) / 2, y + (ATLAS.h - h) / 2, w, h)
          ctx.restore()
          cells.set(c.id, k++)
          ok.push(c)
        } catch (e) {
          console.warn('adslots: no picture for', c.id, e?.message ?? e)
        } finally {
          if (blob) URL.revokeObjectURL(blob)
        }
      }
      creatives = ok
      texture.needsUpdate = true
    } else creatives.forEach((c, k) => cells.set(c.id, k))
    shownPeriod = period()
    for (const fn of listeners) fn()
    return creatives.length
  }
  const ready = (async () => {
    if (manifest) return take(manifest)
    if (!load) return 0
    for (const where of [url].flat()) {
      try {
        const at = new URL(where, globalThis.location?.href).href
        const r = await fetch(at, { cache: 'no-store' })
        if (!r.ok) continue
        const json = await r.json()
        if (gone) return 0
        from = at
        return take(json)
      } catch {}
    }
    return 0
  })()
  // aspect: the face's width over its height. The 2:1 picture is cropped to it, never stretched.
  function assign(key, place, aspect = 2) {
    const c = pick(creatives, key, place, { today: day(clock()), period: period() })
    if (!c || !cells.has(c.id)) return null
    return { id: c.id, advertiser: c.advertiser ?? '', rect: crop(rectOf(cells.get(c.id)), aspect) }
  }
  function show(key, place, corners, normal, id) {
    if (!id) return hide(key)
    shown.set(key, { place, corners: corners.map((c) => new THREE.Vector3(c.x, c.y, c.z)), normal: new THREE.Vector3(normal.x, normal.y, normal.z).normalize(), id })
  }
  function hide(key) {
    shown.delete(key)
    tally.forget(key)
  }
  const allowed = () => { try { return storage?.getItem?.(OPT_OUT) !== 'off' } catch { return true } }
  // Looked at ten times a second: each look stands for the time since the last.
  let since = 0
  function measure(camera, { dt = 0, blocked = null } = {}) {
    if (!shown.size || !camera) return []
    since += min(0.25, max(0, dt))
    if (since < 0.1) return []
    dt = min(0.25, since)
    since = 0
    // A new period of a rotation: the boards take their next adverts.
    const p = period()
    if (p !== shownPeriod) { shownPeriod = p; for (const fn of listeners) fn() }
    camera.updateMatrixWorld?.()
    const t = now(), counted = []
    for (const [key, s] of shown) {
      const v = viewable(s, camera, { blocked })
      if (tally.frame(key, s.id, v.ok, dt, t)) counted.push({ key, id: s.id, place: s.place })
    }
    if ((flushIn -= dt) <= 0) flush()
    return counted
  }
  // The counts so far: { id: { views, seconds } }, all of this run.
  function totals() {
    const out = {}
    for (const [id, c] of tally.counts) if (c.views || c.seconds) out[id] = { views: c.views, seconds: +c.seconds.toFixed(1) }
    return out
  }
  // What is new since the last report.
  function fresh() {
    const out = {}
    for (const [id, c] of tally.counts) {
      const was = sent.get(id) ?? { views: 0, seconds: 0 }, views = c.views - was.views, seconds = c.seconds - was.seconds
      if (views > 0 || seconds >= 1) out[id] = { views, seconds: +seconds.toFixed(1) }
    }
    return out
  }
  function flush() {
    flushIn = 30
    const counts = fresh()
    if (!Object.keys(counts).length) return null
    const body = { v: 1, game: 'need-for-kassie', session, day: day(clock()), counts }
    // Kept on this machine as well, so a run without a server still has its numbers.
    try {
      const k = 'need-for-kassie:adviews:1', all = JSON.parse(storage?.getItem?.(k) ?? '{}')
      for (const [id, c] of Object.entries(counts)) {
        const row = ((all[body.day] ??= {})[id] ??= { views: 0, seconds: 0 })
        row.views += c.views
        row.seconds = +(row.seconds + c.seconds).toFixed(1)
      }
      storage?.setItem?.(k, JSON.stringify(all))
    } catch {}
    for (const [id, c] of tally.counts) sent.set(id, { views: c.views, seconds: c.seconds })
    if (report && allowed()) {
      const json = JSON.stringify(body)
      try {
        if (send) send(report, json)
        else if (typeof navigator !== 'undefined' && navigator.sendBeacon) navigator.sendBeacon(report, new Blob([json], { type: 'application/json' }))
        else fetch(report, { method: 'POST', body: json, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
      } catch {}
    }
    return body
  }
  const hidden = () => { if (document.visibilityState === 'hidden') flush() }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', hidden)
  return {
    texture, ready, assign, show, hide, measure, totals, flush,
    get creatives() { return creatives },
    get shown() { return shown.size },
    changed(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    dispose() {
      gone = true
      flush()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden)
      texture.dispose()
      shown.clear()
      listeners.clear()
    },
  }
}

// One per page, made the first time something asks for it.
let shared = null
export function adSlots(options) {
  return (shared ??= createAdSlots(options))
}
// A shader patch for a decal material that may show a paid advert: aPaid (vec4 rect in the paid
// atlas; z = 0 for none) per instance, the face's own 0..1 uv, and the paid atlas as uPaid.
export function paidShader(shader, texture) {
  shader.uniforms.uPaid = { value: texture }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aPaid;\nvarying vec4 vPaid;\nvarying vec2 vPaidUv;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPaid = aPaid;\nvPaidUv = uv;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uPaid;\nvarying vec4 vPaid;\nvarying vec2 vPaidUv;')
    .replace('#include <map_fragment>', '#include <map_fragment>\nvec4 paidC = vPaid.z > 0.0 ? texture2D(uPaid, vPaid.xy + vPaidUv * vPaid.zw) : vec4(0.0);\nif (vPaid.z > 0.0) diffuseColor.rgb = paidC.rgb;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vPaid.z > 0.0) totalEmissiveRadiance = paidC.rgb;')
}
