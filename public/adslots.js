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
//                     "tall": "sponsor-acme-jan-tall.webp",
//                     "places": ["billboard", "board"] }] }
//   Images are 2:1 (best 1024 x 512) .webp files, looked for beside the list it came from (/ads/<image>
//   or public/assets/<image>; play.mjs serves no sub-folders in /assets/ and no .png). tall, optional,
//   is the same advert upright, 2:3 (best 512 x 768), for the portrait places; an advert without one
//   is not shown there, and one with only tall is shown only there.
//   places: billboard (the drops' billboards, the default) and board (the ad boards that are smashed
//   and collected; only for adverts that ask for it); and the ad sites (adsites.js): roadside (the big
//   monopole billboards), rank (banners at the taxi ranks), and the portrait places shelter (the lit
//   panel of a bus shelter) and wall (posters pasted on shop walls).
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
//   paid.attach(net) -> detach()              an ad network (adnetwork.js): its creatives take the cells
//                                              the sponsors leave; measure() runs net.frame(dt) every frame
//                                              and tells net.seen(id, view | null) ten times a second; its
//                                              pictures are redrawn twice a second while one is shown. Its
//                                              views are its own: never in totals(), flush() or a report.
//                                              A picture that would taint the atlas (cross-origin without
//                                              CORS) is refused and that advert dropped.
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
export const PLACES = ['billboard', 'board', 'roadside', 'rank', 'shelter', 'wall']
export const DEFAULT_PLACES = ['billboard']
export const TALL_PLACES = ['shelter', 'wall'] // upright faces: they show a creative's tall picture
export const ATLAS = { cols: 4, rows: 2, w: 512, h: 256 } // 8 adverts at a time, each 2:1
export const TALL = { cols: 8, w: 256, h: 384 } // under them, a row of 8 upright cells, each 2:3
export const CANVAS = [ATLAS.cols * ATLAS.w, ATLAS.rows * ATLAS.h + TALL.h]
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

// The part of a cell (2:1 unless from says otherwise) that fills a face of another shape.
export function crop([x, y, w, h], aspect, from = 2) {
  if (!(aspect > 0) || abs(aspect - from) < 1e-6) return [x, y, w, h]
  if (aspect > from) { const k = from / aspect; return [x, y + (h * (1 - k)) / 2, w, h * k] }
  const k = aspect / from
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
  const talls = new Map() // creative id -> upright cell index
  let canvas = null, ctx = null, sent = new Map(), flushIn = 30, gone = false
  // The sponsors' adverts (from the list), and an ad network's when one is attached.
  let sponsors = [], net = null, netList = [], netIds = new Set(), unnet = null, redrawIn = 0, scratch = null
  const refused = new Set()
  // The address the list came from: its pictures are looked for beside it.
  let from = new URL([url].flat()[0], globalThis.location?.href ?? 'http://localhost/').href
  // The atlas the boards sample for a paid advert: 8 cells of 512 x 256, and under them 8 of 256 x 384.
  if (typeof document !== 'undefined') {
    canvas = document.createElement('canvas')
    canvas.width = CANVAS[0]
    canvas.height = CANVAS[1]
    ctx = canvas.getContext('2d')
  }
  const texture = canvas ? new THREE.CanvasTexture(canvas) : new THREE.DataTexture(new Uint8Array(4), 1, 1)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  // take() may run before this function returns: everything it touches is declared above it.
  const period = () => (rotate > 0 ? floor(clock() / 1000 / rotate) : 0)
  let shownPeriod = 0
  // uv rects (y up: a canvas row near the top is near v = 1).
  const rectOf = (k) => [((k % ATLAS.cols) * ATLAS.w) / CANVAS[0], 1 - ((floor(k / ATLAS.cols) + 1) * ATLAS.h) / CANVAS[1], ATLAS.w / CANVAS[0], ATLAS.h / CANVAS[1]]
  const tallOf = (k) => [(k * TALL.w) / CANVAS[0], 0, TALL.w / CANVAS[0], TALL.h / CANVAS[1]]
  async function take(json) {
    if (gone) return 0
    let list = (json?.creatives ?? []).filter((c) => c && typeof c.id === 'string' && /^[\w-]{1,64}$/.test(c.id)).slice(0, ATLAS.cols * ATLAS.rows)
    rotate = max(0, +json?.rotate || 0)
    report = typeof json?.report === 'string' && /^\/(?![\/\\])/.test(json.report) ? json.report : null
    // Pictures: same site only, drawn to fill their cell (cropped to its shape, never stretched).
    const named = (f) => typeof f === 'string' && /^[\w-]+\.webp$/.test(f)
    cells.clear()
    talls.clear()
    if (ctx) {
      let k = 0, t = 0
      const ok = []
      // Read the size from the file's header before anything decodes it: a tiny file can declare a
      // huge canvas (a decompression bomb), and the ad host is not ours.
      async function draw(file, x, y, W, H) {
        let blob = null
        try {
          const res = await fetch(new URL(file, base ?? from).href)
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
          if (gone) return false
          const s = max(W / img.naturalWidth, H / img.naturalHeight), w = img.naturalWidth * s, h = img.naturalHeight * s
          ctx.save()
          ctx.beginPath()
          ctx.rect(x, y, W, H)
          ctx.clip()
          ctx.drawImage(img, x + (W - w) / 2, y + (H - h) / 2, w, h)
          ctx.restore()
          return true
        } finally {
          if (blob) URL.revokeObjectURL(blob)
        }
      }
      for (const c of list) {
        if (gone) return 0
        let shown = false
        for (const [file, tall] of [[c.image, false], [c.tall, true]]) {
          if (!named(file)) continue
          try {
            if (tall) { await draw(file, t * TALL.w, ATLAS.rows * ATLAS.h, TALL.w, TALL.h); if (gone) return 0; talls.set(c.id, t++) }
            else { await draw(file, (k % ATLAS.cols) * ATLAS.w, floor(k / ATLAS.cols) * ATLAS.h, ATLAS.w, ATLAS.h); if (gone) return 0; cells.set(c.id, k++) }
            shown = true
          } catch (e) {
            if (gone) return 0
            console.warn('adslots: no picture for', c.id, tall ? '(tall)' : '', e?.message ?? e)
          }
        }
        if (shown) ok.push(c)
      }
      if (gone) return 0
      list = ok
      texture.needsUpdate = true
    } else {
      list = list.filter((c) => named(c.image) || named(c.tall))
      let k = 0, t = 0
      for (const c of list) {
        if (named(c.image)) cells.set(c.id, k++)
        if (named(c.tall)) talls.set(c.id, t++)
      }
    }
    shownPeriod = period()
    sponsors = list
    relist()
    return sponsors.length
  }
  // The network's adverts after the sponsors': each takes a free cell of its shape (wide or tall).
  function relist() {
    for (const id of netIds) { cells.delete(id); talls.delete(id) }
    netList = []
    netIds = new Set()
    if (net) {
      const usedW = new Set(cells.values()), usedT = new Set(talls.values())
      const free = (used, n) => { for (let k = 0; k < n; k++) if (!used.has(k)) { used.add(k); return k } return -1 }
      let list = []
      try { list = net.creatives ?? [] } catch {}
      for (const c of list) {
        if (!c || typeof c.id !== 'string' || !/^[\w-]{1,64}$/.test(c.id) || refused.has(c.id) || sponsors.some((x) => x.id === c.id)) continue
        const k = c.tall ? free(usedT, TALL.cols) : free(usedW, ATLAS.cols * ATLAS.rows)
        if (k < 0) continue
        ;(c.tall ? talls : cells).set(c.id, k)
        netList.push({ id: c.id, advertiser: c.advertiser ?? '', places: Array.isArray(c.places) ? c.places.filter((p) => PLACES.includes(p)) : DEFAULT_PLACES, weight: c.weight ?? 1, network: true, tall: !!c.tall })
        netIds.add(c.id)
      }
    }
    creatives = [...sponsors, ...netList]
    redrawIn = 0
    for (const fn of listeners) fn()
  }
  // Paint the network's pictures into their cells, through a scratch canvas: one that comes back
  // tainted is not copied (a tainted atlas would make every upload of it fail).
  function redraw() {
    if (!ctx || !net || !netList.length) return
    let drew = false
    for (const c of [...netList]) {
      const tall = talls.has(c.id), k = tall ? talls.get(c.id) : cells.get(c.id)
      if (k === undefined) continue
      const [x, y, W, H] = tall ? [k * TALL.w, ATLAS.rows * ATLAS.h, TALL.w, TALL.h] : [(k % ATLAS.cols) * ATLAS.w, floor(k / ATLAS.cols) * ATLAS.h, ATLAS.w, ATLAS.h]
      if (!scratch || scratch.width !== W || scratch.height !== H) {
        scratch = document.createElement('canvas')
        scratch.width = W
        scratch.height = H
      }
      const g = scratch.getContext('2d')
      if (!g) return
      g.clearRect(0, 0, W, H)
      let ok = false
      try { ok = !!net.draw(c.id, g, 0, 0, W, H) } catch (e) { console.warn('adslots: network draw', c.id, e?.message ?? e) }
      if (!ok) continue
      try {
        g.getImageData(0, 0, 1, 1)
      } catch {
        console.warn('adslots: a network picture would taint the atlas; dropped', c.id)
        refused.add(c.id)
        scratch = null
        relist()
        return
      }
      ctx.clearRect(x, y, W, H)
      ctx.drawImage(scratch, x, y)
      drew = true
    }
    if (drew) texture.needsUpdate = true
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
  // aspect: the face's width over its height. The picture is cropped to it, never stretched: the 2:1
  // one, or on an upright place (TALL_PLACES) the 2:3 one; adverts without that picture are passed over.
  function assign(key, place, aspect = TALL_PLACES.includes(place) ? 2 / 3 : 2) {
    const tall = TALL_PLACES.includes(place), has = tall ? talls : cells
    const c = pick(creatives.filter((x) => has.has(x.id)), key, place, { today: day(clock()), period: period() })
    if (!c) return null
    return { id: c.id, advertiser: c.advertiser ?? '', rect: tall ? crop(tallOf(talls.get(c.id)), aspect, TALL.w / TALL.h) : crop(rectOf(cells.get(c.id)), aspect) }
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
    const raw = min(0.25, max(0, dt))
    if (net) {
      try { net.frame?.(raw) } catch (e) { console.warn('adslots: network frame', e?.message ?? e) }
      // Its pictures, twice a second while one of them is on a board in range.
      if ((redrawIn -= raw) <= 0) {
        redrawIn = 0.5
        let on = false
        for (const s of shown.values()) if (netIds.has(s.id)) { on = true; break }
        if (on) redraw()
      }
    }
    if ((!shown.size && !net) || !camera) return []
    since += raw
    if (since < 0.1) return []
    dt = min(0.25, since)
    since = 0
    // A new period of a rotation: the boards take their next adverts.
    const p = period()
    if (p !== shownPeriod) { shownPeriod = p; for (const fn of listeners) fn() }
    camera.updateMatrixWorld?.()
    const t = now(), counted = [], best = new Map()
    for (const [key, s] of shown) {
      const v = viewable(s, camera, { blocked })
      // The network counts its own: it hears the best view of each of its adverts.
      if (netIds.has(s.id)) {
        if (!best.has(s.id) || v.share > best.get(s.id).share) best.set(s.id, v)
        continue
      }
      if (tally.frame(key, s.id, v.ok, dt, t)) counted.push({ key, id: s.id, place: s.place })
    }
    if (net) for (const id of netIds) {
      const v = best.get(id)
      try { net.seen?.(id, v && v.share > 0 ? { share: v.share, facing: v.facing, visible: v.visible } : null) } catch {}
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
    for (const id of Object.keys(counts)) {
      const c = tally.counts.get(id)
      if (c) sent.set(id, { views: c.views, seconds: c.seconds })
    }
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
  function attach(n) {
    if (!n || gone) return () => {}
    detach()
    net = n
    try { unnet = n.changed?.(() => relist()) ?? null } catch { unnet = null }
    relist()
    return detach
  }
  function detach() {
    if (!net) return
    try { unnet?.() } catch {}
    unnet = null
    net = null
    relist()
  }
  const api = {
    texture, ready, assign, show, hide, measure, totals, flush, attach,
    get creatives() { return creatives },
    get network() { return net },
    get shown() { return shown.size },
    changed(fn) { listeners.add(fn); return () => listeners.delete(fn) },
    dispose() {
      gone = true
      if (shared === api) shared = null
      try { net?.dispose?.() } catch {}
      unnet?.()
      net = null
      flush()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', hidden)
      texture.dispose()
      shown.clear()
      listeners.clear()
      sponsors = []
      creatives = []
      cells.clear()
      talls.clear()
    },
  }
  return api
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
