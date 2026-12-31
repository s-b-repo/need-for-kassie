// The ad sites, drawn: the places where sponsors can buy space, and where nobody has, the game's own
// invented adverts (banter.js BOARD_ADS), so the city looks lived-in either way.
//   roadside  the big monopole billboards along freeways and main roads (a 12 x 6 m face, one face or
//             back to back), lit at night by floodlights on their catwalks
//   rank      vinyl banners on galvanised posts at the taxi ranks (3 x 1.5 m)
//   shelter   the lit panel at the end of every bus shelter barriers.js puts up: both its faces (the
//             one looking along the road and the one inside the shelter), 1.16 x 1.66 m, upright
//   wall      posters pasted on the side walls of shops, upright; the game's own are weathered
// Where they stand: public/map/adsites.json (dev-tools' tools/adsites.mjs), rows in 500 m tiles like
// barriers.json: [kind, x dm, y dm, heading deg, width dm, height dm, bottom dm, sides?], x and y from
// the tile's corner (y north), heading the way the printed face looks (0 north, clockwise), (x, y) the
// middle of the face's bottom edge on its plane, sides 2 for a back-to-back roadside board. Shelter
// rows there are not used: the shelters are read from barriers.js as it builds them.
// Sponsors: adslots.js places 'roadside', 'rank', 'shelter' and 'wall' (the last two take a creative's
// 2:3 'tall' picture). Every face shown is counted by the same view rules as the other boards.
//
//   const sites = createAdSites({ scene, low, barriers, ground })
//   sites.update(dt, { x, z, night })   every frame: x, z the car (or camera); night 0..1
//   sites.faces                         the faces drawn now: [{ key, kind, place, w, h, origin, normal }]
//   sites.poles(x, z, reach)            the monopoles' feet near a point, [{ x, y, z, r, kind }]: lent
//                                       to barriers.js, so its blocks() and collide() include them
//   sites.ready, sites.group, sites.counts, sites.dispose()
//   createAdSites({ data, pack, maps: { wide, tall } }) take the placements, a pack read already
//   (units3d.js readUnits) and the house atlases, for tests; load: false fetches nothing.
// Models: tools/adsite_assets.py (adsite-props: ads-foot, ads-shaft, ads-head1, ads-head2,
// ads-rankpost, ads-rankframe). The faces are quads drawn here, two draws for every face in sight.
//
// Space: x east, y up, z south. A face with heading h looks along n = (sin h, 0, -cos h); a viewer in
// front of it has (-n.z, 0, n.x) on the left.
import * as THREE from './three.module.min.js'
import { readUnits } from './units3d.js'
import { adSlots, paidShader } from './adslots.js'
import { BOARD_ADS } from './banter.js'
import { DESIGNS, houseAtlas, cellOf } from './adboards.js'
import { drawPictogram } from './pictograms.js'
import { SIGNS } from './looks.js'

const { min, max, floor, hypot, sin, cos, PI, abs, ceil } = Math

export const KINDS = ['roadside', 'shelter', 'wall', 'rank']
export const TILE = 500
// How far away each kind is drawn (m), and on low.
export const RANGE = { roadside: 700, shelter: 160, wall: 140, rank: 180 }
export const LOW = 0.6
// The heads are built for a 12 x 6 m face (adsite_assets.py); the column's axis is DEPTH behind it.
export const FACE = [12, 6], DEPTH = [0.9, 1.6], RANK = [3, 1.5]
export const SHAFT_FROM = 1.1 // m: where the column leaves the foot model
export const POLE_R = 0.9 // m: the plinth, for collisions
// The shelter model's panel (transit_assets.py ts_shelter, in the game's axes): its two printed faces at
// model x -2.035 and -1.865, 1.16 wide about z -0.1, from 0.32 to 1.98 m up.
export const PANEL = { out: -2.045, in: -1.855, z: -0.1, w: 1.16, h: 1.66, bottom: 0.32 }
// Emissive [day, night]: floodlit, backlit, paper, vinyl.
export const GLOW = { roadside: [0, 0.3], shelter: [0.28, 1.05], wall: [0, 0], rank: [0, 0] }
export const CAP = { wide: 192, tall: 256, 'ads-foot': 96, 'ads-shaft': 96, 'ads-head1': 64, 'ads-head2': 48, 'ads-rankpost': 128, 'ads-rankframe': 64 }
// The game's own adverts drawn upright (2:3), for the shelter panels and the walls.
export const TALL = { cols: 8, rows: 2, w: 256, h: 384 }
// Dynamic player billboard rules: STRICTLY on unsold house faces (paid.assign() === null).
export const CAMPAIGN = Object.freeze({ cost: 15000, minSites: 5, maxSites: 15, yieldBonus: 0.15, riskBonus: 0.10, range: 2600 })
export const TURF_TAG = Object.freeze({ reach: 35, standing: 3, warPoints: 1, kinds: Object.freeze(['wall', 'rank']) })
export const WANTED_MIN_DOCKET = 4
const DYN_COLS = 4, DYN_ROWS = 4, DYN_CELL_W = 512, DYN_CELL_H = 256
const DYN_SLOTS = DYN_COLS * DYN_ROWS
const REFRESH = 0.4, MOVED = 15

const NET_THEME = {
  ghost: { name: 'GHOST PLATES', sub: 'TURF HELD · DO NOT CROSS', bg: '#10354a', ink: '#e8f8ff', accent: '#6fd3ff' },
  ledger: { name: 'THE LEDGER', sub: 'THIS BLOCK IS BOOKED', bg: '#451218', ink: '#fff0f0', accent: '#ff6464' },
  copper: { name: 'COPPER KINGS', sub: 'CHROME RUNS THESE LINES', bg: '#45240b', ink: '#fff5e6', accent: '#f0913c' },
  line: { name: 'THE LONG LINE', sub: 'OPEN ROAD · OUR CORRIDOR', bg: '#223812', ink: '#f2ffe8', accent: '#b6e05a' },
  silk: { name: 'SILK PURSE', sub: 'SANDTON TO SOWETO', bg: '#2d1642', ink: '#f7ecff', accent: '#c88cff' },
}

export function chooseDynamicFace(face, state, { paidAssigned = false } = {}) {
  // Paid sponsor & ad-network slots ALWAYS hold first priority and are never overridden.
  if (paidAssigned || !face || !state) return null
  const key = face.key, kind = face.kind ?? face.place
  if (TURF_TAG.kinds.includes(kind) && state.tagged?.[key]) {
    const netId = state.tagged[key]
    const th = NET_THEME[netId] ?? { name: String(netId).toUpperCase(), sub: 'CLAIMED TURF', bg: '#1e2430', ink: '#ffffff', accent: '#ffce38' }
    return { id: 'turf:' + netId, kind: 'turf', network: netId, title: th.name, subtitle: th.sub, bg: th.bg, ink: th.ink, accent: th.accent }
  }
  if (kind === 'roadside' && state.campaignSites?.[key]) {
    const c = state.campaignSites[key]
    return {
      id: 'empire:' + c.frontId, kind: 'empire', frontId: c.frontId,
      title: c.title ?? String(c.name ?? c.frontId).toUpperCase(),
      subtitle: c.subtitle ?? ((c.suburb ? c.suburb.toUpperCase() + ' · ' : '') + 'OPEN 24 HOURS'),
      bg: c.bg ?? '#122230', ink: c.ink ?? '#ffffff', accent: c.accent ?? '#ffce38',
    }
  }
  if ((kind === 'wall' || kind === 'shelter') && Number(state.docket) >= WANTED_MIN_DOCKET && hashOf(key + ':want') % 3 === 0) {
    const lvl = Math.floor(Number(state.docket))
    return {
      id: 'wanted:' + lvl, kind: 'wanted', level: lvl,
      title: 'WANTED: SBU MASEKO',
      subtitle: 'KSS DOCKET LEVEL ' + lvl + ' · REPORT TO NEAREST PRECINCT',
      bg: '#f2e8cf', ink: '#181410', accent: '#c81e1e',
    }
  }
  if ((kind === 'roadside' || kind === 'rank') && state.guild?.tag && hashOf(key + ':guild') % 5 === 0) {
    const g = state.guild
    return {
      id: 'guild:' + g.tag + ':' + (g.motto ?? ''), kind: 'guild', tag: g.tag,
      title: '[' + g.tag + '] ' + (g.name ?? 'CREW'),
      subtitle: g.motto || 'GAUTENG STREET CREW',
      bg: '#131720', ink: '#ffffff', accent: g.colour ?? '#ffce38',
    }
  }
  return null
}

function dynCell(slot) {
  const col = slot % DYN_COLS, row = floor(slot / DYN_COLS)
  return [col / DYN_COLS, 1 - (row + 1) / DYN_ROWS, 1 / DYN_COLS, 1 / DYN_ROWS]
}

function createDynAtlas() {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = DYN_CELL_W * DYN_COLS
  c.height = DYN_CELL_H * DYN_ROWS
  const g = c.getContext('2d')
  if (!g) return null
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const slots = new Map() // dyn.id -> slot index
  const order = []
  function draw(dyn) {
    if (!dyn?.id) return [0, 0, 0, 0]
    let slot = slots.get(dyn.id)
    if (slot === undefined) {
      if (order.length < DYN_SLOTS) { slot = order.length; order.push(dyn.id) }
      else { const old = order.shift(); slot = slots.get(old); slots.delete(old); order.push(dyn.id) }
      slots.set(dyn.id, slot)
      const x = (slot % DYN_COLS) * DYN_CELL_W, y = floor(slot / DYN_COLS) * DYN_CELL_H
      g.save()
      g.beginPath(); g.rect(x, y, DYN_CELL_W, DYN_CELL_H); g.clip()
      g.fillStyle = dyn.bg ?? '#18202a'; g.fillRect(x, y, DYN_CELL_W, DYN_CELL_H)
      g.strokeStyle = dyn.accent ?? '#ffce38'; g.lineWidth = 8; g.strokeRect(x + 8, y + 8, DYN_CELL_W - 16, DYN_CELL_H - 16)
      g.fillStyle = dyn.accent ?? '#ffce38'; g.fillRect(x + 24, y + 148, DYN_CELL_W - 48, 6)
      g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillStyle = dyn.ink ?? '#ffffff'
      g.font = 'italic 900 56px Barlow, "Arial Narrow", Arial, sans-serif'
      g.fillText(String(dyn.title ?? ''), x + DYN_CELL_W / 2, y + 88, DYN_CELL_W - 48)
      g.font = '700 26px Barlow, "Arial Narrow", Arial, sans-serif'
      g.fillText(String(dyn.subtitle ?? ''), x + DYN_CELL_W / 2, y + 196, DYN_CELL_W - 48)
      g.restore()
      tex.needsUpdate = true
    }
    return dynCell(slot)
  }
  return { texture: tex, draw, dispose: () => tex.dispose() }
}

const hashOf = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
// The game's own advert on a face: the same one for the same face every run.
export const houseAd = (key) => hashOf(key) % BOARD_ADS.length
export const tallCell = (k) => {
  const col = k % TALL.cols, row = floor(k / TALL.cols)
  return [col / TALL.cols, 1 - (row + 1) / TALL.rows, 1 / TALL.cols, 1 / TALL.rows]
}

// adsites.json to faces and structures. Rows that are not numbers, or of sizes no board has, are left out.
export function decodeSites(json) {
  const out = []
  const kinds = Array.isArray(json?.kinds) ? json.kinds : KINDS
  const fine = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi
  for (const [tile, rows] of Object.entries(json?.tiles ?? {})) {
    const m = /^(-?\d+)_(-?\d+)$/.exec(tile)
    if (!m || !Array.isArray(rows)) continue
    const tx = +m[1], ty = +m[2]
    rows.forEach((r, i) => {
      if (!Array.isArray(r)) return
      const kind = typeof r[0] === 'number' ? kinds[r[0]] : r[0]
      if (!KINDS.includes(kind) || kind === 'shelter') return
      const [, x, y, heading, w, h, bottom] = r.map(Number)
      if (!fine(x, -100, 5100) || !fine(y, -100, 5100) || !Number.isFinite(heading)) return
      if (!fine(w, 3, 300) || !fine(h, 3, 150) || !fine(bottom, 0, 250)) return
      const a = (heading * PI) / 180
      const site = {
        key: kind + ':' + tile + ':' + i, kind, tile,
        x: tx * TILE + x / 10, z: -(ty * TILE + y / 10),
        heading: a, nx: sin(a), nz: -cos(a),
        w: w / 10, h: h / 10, bottom: bottom / 10,
        sides: kind === 'roadside' ? (r[7] === 2 ? 2 : 1) : 1,
      }
      if (kind === 'roadside') {
        const back = site.sides === 2 ? DEPTH[1] / 2 : DEPTH[0]
        site.pole = { x: site.x - site.nx * back, z: site.z - site.nz * back }
      }
      out.push(site)
    })
  }
  return out
}

// A face's corners, seen from in front: bottom left, bottom right, top right, top left.
export function cornersOf(f) {
  const lx = -f.normal.z, lz = f.normal.x, o = f.origin, w = f.w / 2
  return [
    new THREE.Vector3(o.x + lx * w, o.y, o.z + lz * w),
    new THREE.Vector3(o.x - lx * w, o.y, o.z - lz * w),
    new THREE.Vector3(o.x - lx * w, o.y + f.h, o.z - lz * w),
    new THREE.Vector3(o.x + lx * w, o.y + f.h, o.z + lz * w),
  ]
}

// The two faces of a shelter's panel, from its matrix (barriers.shelters()).
const SM = new THREE.Matrix4(), SV = new THREE.Vector3()
export function shelterFaces(s) {
  SM.fromArray(s.m)
  return [['o', PANEL.out, -1], ['i', PANEL.in, 1]].map(([side, x, nx]) => {
    const origin = new THREE.Vector3(x, PANEL.bottom, PANEL.z).applyMatrix4(SM)
    const normal = SV.set(nx, 0, 0).transformDirection(SM).clone()
    normal.y = 0
    normal.normalize()
    return { key: 'shelter:' + s.key + ':' + side, kind: 'shelter', place: 'shelter', origin, normal, w: PANEL.w, h: PANEL.h }
  })
}

// The upright atlas of the game's own adverts, painted once.
let tallMap = null
function tallAtlas() {
  if (tallMap || typeof document === 'undefined') return tallMap
  const W = TALL.w, H = TALL.h, c = document.createElement('canvas')
  c.width = W * TALL.cols
  c.height = H * TALL.rows
  const g = c.getContext('2d')
  if (!g) return null
  const font = (weight, size) => (g.font = weight + ' ' + size + 'px Barlow, "Arial Narrow", Arial, sans-serif')
  // Words to lines no wider than w at this font.
  const wrap = (text, w) => {
    const lines = []
    let line = ''
    for (const word of text.split(' ')) {
      const t = line ? line + ' ' + word : word
      if (line && g.measureText(t).width > w) { lines.push(line); line = word } else line = t
    }
    if (line) lines.push(line)
    return lines
  }
  const centred = (t, x, y, w, colour) => {
    g.fillStyle = colour
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const k = min(1, w / max(1, g.measureText(t).width))
    g.save()
    g.translate(x, y)
    g.scale(k, 1)
    g.fillText(t, 0, 0)
    g.restore()
  }
  BOARD_ADS.forEach((ad, k) => {
    if (k >= TALL.cols * TALL.rows) return
    const d = DESIGNS[ad.id] ?? { bg: '#333', ink: '#fff', accent: '#fc0' }
    const x = (k % TALL.cols) * W, y = floor(k / TALL.cols) * H
    g.save()
    g.beginPath()
    g.rect(x, y, W, H)
    g.clip()
    g.fillStyle = d.bg
    g.fillRect(x, y, W, H)
    if (d.stripes) {
      g.fillStyle = d.accent
      for (let s = -H; s < W + H; s += 40) {
        g.beginPath()
        g.moveTo(x + s, y + H); g.lineTo(x + s + 20, y + H); g.lineTo(x + s + 48, y + H - 28); g.lineTo(x + s + 28, y + H - 28)
        g.fill()
      }
    }
    if (d.hole) {
      g.fillStyle = '#111'
      g.beginPath()
      g.ellipse(x + W / 2, y + H - 46, 70, 18, 0, 0, 2 * PI)
      g.fill()
    }
    // A thin keyline inside the edge, as printed posters have.
    g.strokeStyle = d.accent
    g.lineWidth = 3
    g.strokeRect(x + 10, y + 10, W - 20, H - 20)
    const icon = d.icon ? SIGNS.indexOf(d.icon) : -1
    let top = 44
    if (icon > 0) {
      g.fillStyle = d.accent
      g.beginPath()
      g.arc(x + W / 2, y + 84, 50, 0, 2 * PI)
      g.fill()
      drawPictogram(g, icon, x + W / 2 - 34, y + 84 - 34, 68, d.bg)
      top = 150
    }
    // The brand, as large as fits in up to four lines.
    font('italic 800', 46)
    let size = 46, lines = wrap(ad.brand, W - 40)
    while ((lines.length > (icon > 0 ? 3 : 4) || lines.some((l) => g.measureText(l).width > W - 40)) && size > 26) {
      size -= 4
      font('italic 800', size)
      lines = wrap(ad.brand, W - 40)
    }
    lines.forEach((l, i) => centred(l, x + W / 2, y + top + size * 0.55 + i * size * 1.02, W - 36, d.ink))
    const below = y + top + lines.length * size * 1.02 + 14
    g.fillStyle = d.accent
    g.fillRect(x + 40, below, W - 80, 5)
    font('600', 24)
    wrap(ad.line, W - 48).slice(0, 3).forEach((l, i) => centred(l, x + W / 2, below + 34 + i * 28, W - 44, d.ink))
    g.restore()
  })
  tallMap = new THREE.CanvasTexture(c)
  tallMap.colorSpace = THREE.SRGBColorSpace
  tallMap.anisotropy = 4
  return tallMap
}

// The pack (tools/adsite_assets.py), fetched once.
const packs = new Map()
export function loadSitePack(base = new URL('./assets/', import.meta.url)) {
  const key = String(base)
  if (!packs.has(key))
    packs.set(key, (async () => {
      const [meta, data] = await Promise.all(['json', 'bin'].map(async (ext) => {
        const r = await fetch(new URL('adsite-props.' + ext, base))
        if (!r.ok) throw Error('adsite-props.' + ext + ' ' + r.status)
        return ext === 'json' ? r.json() : r.arrayBuffer()
      }))
      return readUnits(meta, data)
    })().catch((e) => { packs.delete(key); throw e }))
  return packs.get(key)
}

// A unit quad for the faces, in the face's own frame: x across (the viewer's left at +x), y up from 0
// to 1, looking along -z; uv runs 0..1 from the viewer's bottom left.
function faceQuad() {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([0.5, 0, 0, -0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const UP = new THREE.Vector3(0, 1, 0)

export function createAdSites({ scene = null, low = false, barriers = null, ground = () => 0, load = typeof document !== 'undefined',
  url = new URL('./map/adsites.json', import.meta.url), base = new URL('./assets/', import.meta.url), data = null, pack: given = null, paid = adSlots(),
  maps = null } = {}) {
  const group = new THREE.Group()
  group.name = 'ad-sites'
  if (scene) scene.add(group)
  const night = { value: 0 }
  const owned = []
  const meshes = {} // name -> { shell, lamp }
  const faces = {} // 'wide' | 'tall' -> { mesh, cell, paid, glow, wear }
  let sites = [], grid = new Map(), pack = null, gone = false
  let since = REFRESH, lastX = Infinity, lastZ = Infinity, drawn = [], signature = ''
  const shown = new Map() // face key -> creative id shown there
  const counts = { faces: 0, roadside: 0, shelter: 0, wall: 0, rank: 0 }
  const ys = new Map() // site key -> ground under its pole or face
  const dynAtlas = createDynAtlas()
  if (dynAtlas) owned.push(dynAtlas)
  const dynState = { campaigns: {}, campaignSites: {}, guild: null, docket: 0, tagged: {}, war: null }
  const dynShown = new Map() // face key -> dynamic descriptor currently applied
  const range = (kind) => RANGE[kind] * (low ? LOW : 1)

  function file(list) {
    sites = list
    grid = new Map()
    for (const s of list) {
      const k = floor(s.x / TILE) + '_' + floor(s.z / TILE)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(s)
    }
    rebuildCampaignSites()
    since = REFRESH
    lastX = Infinity
  }
  function near(x, z, reach) {
    const out = []
    for (let cx = floor((x - reach) / TILE); cx <= floor((x + reach) / TILE); cx++)
      for (let cz = floor((z - reach) / TILE); cz <= floor((z + reach) / TILE); cz++)
        for (const s of grid.get(cx + '_' + cz) ?? []) out.push(s)
    return out
  }
  const groundAt = (s) => {
    let y = ys.get(s.key)
    if (y === undefined) {
      const p = s.pole ?? s
      y = ground(p.x, p.z)
      if (!Number.isFinite(y)) return 0
      ys.set(s.key, y)
    }
    return y
  }
  // The monopoles' plinths, solid (lent to barriers.js).
  function poles(x, z, reach = 20) {
    const out = []
    for (const s of near(x, z, reach)) {
      if (!s.pole || abs(s.pole.x - x) > reach || abs(s.pole.z - z) > reach) continue
      out.push({ x: s.pole.x, y: groundAt(s), z: s.pole.z, r: POLE_R, kind: 'adpole' })
    }
    return out
  }
  const unlend = barriers?.lend?.(poles) ?? null

  function build() {
    if (!pack) return
    const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.25 })
    const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true })
    lampMat.onBeforeCompile = (s) => {
      s.uniforms.uNight = night
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uNight;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.25 + 2.6 * uNight;')
    }
    lampMat.customProgramCacheKey = () => 'kassie-adsite-lamp'
    owned.push(shellMat, lampMat)
    const mk = (geometry, material, cap, name, shadow) => {
      const m = new THREE.InstancedMesh(geometry, material, cap)
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = shadow && !low
      m.name = name
      group.add(m)
      return m
    }
    for (const name of ['ads-foot', 'ads-shaft', 'ads-head1', 'ads-head2', 'ads-rankpost', 'ads-rankframe']) {
      const p = pack.props[name]
      if (!p) continue
      meshes[name] = {
        shell: p.shell ? mk(p.shell, shellMat, CAP[name], name, true) : null,
        lamp: p.lamp ? mk(p.lamp, lampMat, CAP[name], name + '-lamps', false) : null,
      }
    }
  }
  function buildFaces() {
    const quad = faceQuad()
    owned.push(quad)
    for (const [which, map] of [['wide', maps?.wide ?? houseAtlas()], ['tall', maps?.tall ?? tallAtlas()]]) {
      if (!map) continue
      const cap = CAP[which]
      const g = quad.clone()
      const attr = (n) => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage)
      const f = { cell: attr(4), paid: attr(4), dyn: attr(4), glow: attr(2), wear: attr(2) }
      g.setAttribute('aCell', f.cell)
      g.setAttribute('aPaid', f.paid)
      g.setAttribute('aDyn', f.dyn)
      g.setAttribute('aGlow', f.glow)
      g.setAttribute('aWear', f.wear)
      owned.push(g)
      const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
      mat.onBeforeCompile = (s) => {
        s.uniforms.uNight = night
        if (dynAtlas) {
          s.uniforms.uDynMap = { value: dynAtlas.texture }
          s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 aDyn;\nvarying vec4 vDyn;')
            .replace('#include <uv_vertex>', '#include <uv_vertex>\nvDyn = aDyn;')
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform sampler2D uDynMap;\nvarying vec4 vDyn;')
            .replace('#include <map_fragment>', '#include <map_fragment>\nif (vDyn.z > 0.0) diffuseColor = texture2D(uDynMap, vDyn.xy + vFace * vDyn.zw);')
        }
        // Paid sponsors & ad networks ALWAYS run after dynamic player billboards so paid slots stay 100% first-priority.
        if (paid) paidShader(s, paid.texture)
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 aCell;\nattribute vec2 aGlow;\nattribute vec2 aWear;\nvarying vec2 vFace;\nvarying vec2 vGlow;\nvarying vec2 vWear;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFace = uv;\nvGlow = aGlow;\nvWear = aWear;\nvMapUv = aCell.xy + uv * aCell.zw;')
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying vec2 vFace;\nvarying vec2 vGlow;\nvarying vec2 vWear;')
          // Paste-ups weather: blotched, darker at the edges, a torn corner showing the wall's last poster.
          // Paid adverts are drawn after this, so they stay clean.
          .replace('#include <map_fragment>', [
            '#include <map_fragment>',
            'if (vWear.x > 0.0) {',
            '  vec2 cellW = floor(vFace * vec2(7.0, 11.0));',
            '  float blot = fract(sin(dot(cellW + vWear.y, vec2(12.9898, 78.233))) * 43758.5453);',
            '  float edge = min(min(vFace.x, 1.0 - vFace.x), min(vFace.y, 1.0 - vFace.y));',
            '  diffuseColor.rgb *= mix(1.0, 0.86 + 0.14 * blot, vWear.x) * (1.0 - 0.3 * vWear.x * smoothstep(0.05, 0.0, edge));',
            '  vec2 c = vec2(fract(vWear.y * 7.13) > 0.5 ? 1.0 - vFace.x : vFace.x, vFace.y);',
            '  float tear = c.x + c.y * 0.7 - 0.12 * vWear.x - 0.03 * blot;',
            '  if (tear < 0.0) diffuseColor.rgb = mix(vec3(0.74, 0.72, 0.66), vec3(0.3, 0.42, 0.62), step(0.5, fract(vWear.y * 3.7)) * 0.6);',
            '}',
          ].join('\n'))
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * mix(vGlow.x, vGlow.y, uNight);')
      }
      mat.customProgramCacheKey = () => 'kassie-adsite-face' + (dynAtlas ? '-dyn' : '') + (paid ? '-paid' : '')
      const mesh = new THREE.InstancedMesh(g, mat, cap)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.name = 'ad-faces-' + which
      group.add(mesh)
      owned.push(mat)
      faces[which] = { mesh, ...f, cap }
    }
  }
  buildFaces()

  const ready = (async () => {
    try {
      if (data) file(decodeSites(data))
      else if (load) {
        const r = await fetch(url, { cache: 'no-store' })
        if (r.ok && !gone) file(decodeSites(await r.json()))
      }
    } catch (e) {
      console.warn('adsites: no placements', e?.message ?? e)
    }
    try {
      pack = given ?? (load ? await loadSitePack(base) : null)
      if (pack && !gone) build()
    } catch (e) {
      console.warn('adsites: no models', e?.message ?? e)
    }
    since = REFRESH
    lastX = Infinity
    return !gone
  })()

  // What stands in sight from (x, z): the faces, and the pieces of their structures.
  const Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), M = new THREE.Matrix4()
  function plan(x, z) {
    const list = [], pieces = []
    const reach = range('roadside')
    const found = near(x, z, reach).map((s) => ({ s, d: hypot(s.x - x, s.z - z) })).filter((o) => o.d <= range(o.s.kind)).sort((a, b) => a.d - b.d)
    for (const { s, d } of found) {
      const y = groundAt(s)
      const n = new THREE.Vector3(s.nx, 0, s.nz)
      if (s.kind === 'roadside') {
        const front = new THREE.Vector3(s.x, y + s.bottom, s.z).addScaledVector(n, 0.006)
        list.push({ key: s.key, kind: s.kind, place: 'roadside', origin: front, normal: n, w: s.w, h: s.h, d })
        if (s.sides === 2) {
          const back = new THREE.Vector3(s.x, y + s.bottom, s.z).addScaledVector(n, -DEPTH[1] - 0.006)
          list.push({ key: s.key + ':b', kind: s.kind, place: 'roadside', origin: back, normal: n.clone().negate(), w: s.w, h: s.h, d })
        }
        pieces.push({ name: 'ads-foot', x: s.pole.x, y, z: s.pole.z, heading: s.heading, sx: 1, sy: 1, d })
        pieces.push({ name: 'ads-shaft', x: s.pole.x, y: y + SHAFT_FROM, z: s.pole.z, heading: s.heading, sx: 1, sy: max(0.5, s.bottom + s.h / 2 - SHAFT_FROM), d })
        pieces.push({ name: s.sides === 2 ? 'ads-head2' : 'ads-head1', x: s.x, y: y + s.bottom, z: s.z, heading: s.heading, sx: s.w / FACE[0], sy: s.h / FACE[1], d })
      } else if (s.kind === 'rank') {
        const o = new THREE.Vector3(s.x, y + s.bottom, s.z)
        list.push({ key: s.key, kind: s.kind, place: 'rank', origin: o.clone().addScaledVector(n, 0.003), normal: n, w: s.w, h: s.h, d })
        pieces.push({ name: 'ads-rankframe', x: s.x, y: y + s.bottom, z: s.z, heading: s.heading, sx: s.w / RANK[0], sy: s.h / RANK[1], d })
        const lx = -s.nz, lz = s.nx, half = s.w / 2 + 0.12
        for (const k of [-1, 1]) {
          const px = s.x + lx * half * k - s.nx * 0.04, pz = s.z + lz * half * k - s.nz * 0.04
          pieces.push({ name: 'ads-rankpost', x: px, y, z: pz, heading: s.heading, sx: 1, sy: s.bottom + s.h + 0.12, d })
        }
      } else if (s.kind === 'wall') {
        list.push({ key: s.key, kind: s.kind, place: 'wall', origin: new THREE.Vector3(s.x, y + s.bottom, s.z).addScaledVector(n, 0.02), normal: n, w: s.w, h: s.h, d })
      }
    }
    for (const sh of barriers?.shelters?.() ?? []) {
      const d = hypot(sh.x - x, sh.z - z)
      if (d <= range('shelter')) for (const f of shelterFaces(sh)) list.push({ ...f, d })
    }
    list.sort((a, b) => a.d - b.d)
    return { list, pieces }
  }
  function rebuildCampaignSites() {
    const map = {}
    const taken = new Set()
    for (const [frontId, cfg] of Object.entries(dynState.campaigns)) {
      if (!cfg?.active) continue
      const limit = max(CAMPAIGN.minSites, min(CAMPAIGN.maxSites, floor(cfg.sites ?? 10)))
      const cx = cfg.x ?? 0, cz = cfg.z ?? 0
      const candidates = sites
        .filter((s) => s.kind === 'roadside' && !taken.has(s.key) && hypot(s.x - cx, s.z - cz) <= (cfg.range ?? CAMPAIGN.range))
        .sort((a, b) => hypot(a.x - cx, a.z - cz) - hypot(b.x - cx, b.z - cz))
      let added = 0
      for (const s of candidates) {
        if (added >= limit) break
        // Paid sponsor guardrail: never claim a monopole currently booked by a paid sponsor or ad network.
        if ((paid?.assign(s.key, 'roadside', s.w / s.h) ?? null) !== null) continue
        taken.add(s.key)
        map[s.key] = { frontId, ...cfg }
        if (s.sides === 2 && (paid?.assign(s.key + ':b', 'roadside', s.w / s.h) ?? null) === null) map[s.key + ':b'] = { frontId, ...cfg }
        added++
      }
    }
    dynState.campaignSites = map
  }

  // Paint the faces into their meshes, and tell adslots which sponsor's advert is on which.
  function paint(list) {
    const fill = { wide: 0, tall: 0 }
    const now = new Set()
    dynShown.clear()
    for (const f of list) {
      const which = f.place === 'shelter' || f.place === 'wall' ? 'tall' : 'wide'
      const m = faces[which]
      if (!m || fill[which] >= m.cap) continue
      const k = fill[which]++
      Q.setFromAxisAngle(UP, Math.atan2(f.normal.x, -f.normal.z) * -1)
      M.compose(f.origin, Q, S.set(f.w, f.h, 1))
      m.mesh.setMatrixAt(k, M)
      const ad = houseAd(f.key)
      m.cell.setXYZW(k, ...(which === 'tall' ? tallCell(ad) : cellOf(ad)))
      m.glow.setXY(k, ...GLOW[f.kind])
      m.wear.setXY(k, f.kind === 'wall' ? 0.6 + 0.4 * ((hashOf(f.key + 'w') % 100) / 100) : 0, (hashOf(f.key) % 997) / 997)
      const a = paid?.assign(f.key, f.place, f.w / f.h) ?? null
      m.paid.setXYZW(k, ...(a ? a.rect : [0, 0, 0, 0]))
      if (a) {
        m.dyn.setXYZW(k, 0, 0, 0, 0)
        now.add(f.key)
        if (shown.get(f.key) !== a.id) { paid.show(f.key, f.place, cornersOf(f), f.normal, a.id); shown.set(f.key, a.id) }
      } else {
        const dyn = chooseDynamicFace(f, dynState, { paidAssigned: false })
        if (dyn) {
          dynShown.set(f.key, dyn)
          m.dyn.setXYZW(k, ...(dynAtlas ? dynAtlas.draw(dyn) : [0, 0, 0, 0]))
        } else {
          m.dyn.setXYZW(k, 0, 0, 0, 0)
        }
      }
    }
    for (const key of [...shown.keys()]) if (!now.has(key)) { paid?.hide(key); shown.delete(key) }
    for (const which of Object.keys(faces)) {
      const m = faces[which]
      m.mesh.count = fill[which]
      m.mesh.instanceMatrix.needsUpdate = true
      for (const a of [m.cell, m.paid, m.dyn, m.glow, m.wear]) a.needsUpdate = true
    }
    counts.faces = fill.wide + fill.tall
  }
  function stand(pieces) {
    const fill = {}
    for (const p of pieces) {
      const m = meshes[p.name]
      if (!m) continue
      const k = fill[p.name] ?? 0
      if (k >= CAP[p.name]) continue
      fill[p.name] = k + 1
      Q.setFromAxisAngle(UP, -p.heading)
      M.compose(P.set(p.x, p.y, p.z), Q, S.set(p.sx, p.sy, 1))
      for (const mesh of [m.shell, m.lamp]) if (mesh) mesh.setMatrixAt(k, M)
    }
    for (const [name, m] of Object.entries(meshes))
      for (const mesh of [m.shell, m.lamp]) if (mesh) { mesh.count = fill[name] ?? 0; mesh.instanceMatrix.needsUpdate = true }
  }
  function refresh(x, z, force = false) {
    const { list, pieces } = plan(x, z)
    const sig = list.map((f) => f.key).join('|') + '#' + pieces.length
    if (!force && sig === signature) return
    signature = sig
    drawn = list
    paint(list)
    stand(pieces)
    for (const k of KINDS) counts[k] = list.filter((f) => f.kind === k).length
  }
  // A new period of a rotation or a new list of sponsors: repaint what stands.
  const unpaid = paid?.changed?.(() => { rebuildCampaignSites(); signature = ''; since = REFRESH })

  function setContext(ctx = {}) {
    if (ctx.campaigns && typeof ctx.campaigns === 'object') {
      dynState.campaigns = { ...ctx.campaigns }
      rebuildCampaignSites()
    }
    if ('guild' in ctx) dynState.guild = ctx.guild && ctx.guild.tag ? { tag: String(ctx.guild.tag).slice(0, 6), name: String(ctx.guild.name ?? ''), motto: String(ctx.guild.motto ?? ''), colour: ctx.guild.colour ?? '#ffce38' } : null
    if ('docket' in ctx) dynState.docket = Number.isFinite(ctx.docket) ? max(0, floor(ctx.docket)) : 0
    if ('war' in ctx) dynState.war = ctx.war ?? null
    signature = ''
    since = REFRESH
  }
  function setCampaign(frontId, cfg) {
    if (!frontId) return []
    if (!cfg || !cfg.active) delete dynState.campaigns[frontId]
    else dynState.campaigns[frontId] = { active: true, ...cfg }
    rebuildCampaignSites()
    signature = ''
    since = REFRESH
    return campaignFaces(frontId)
  }
  function campaignFaces(frontId) {
    return Object.entries(dynState.campaignSites).filter(([, c]) => c.frontId === frontId).map(([k]) => k)
  }
  function taggableNear(x, z, { war = dynState.war, reach = TURF_TAG.reach } = {}) {
    if (!war?.pair?.length) return []
    const out = []
    for (const s of near(x, z, reach)) {
      if (!TURF_TAG.kinds.includes(s.kind)) continue
      const d = hypot(s.x - x, s.z - z)
      if (d > reach) continue
      if ((paid?.assign(s.key, s.kind, s.w / s.h) ?? null) !== null) continue
      out.push({ key: s.key, kind: s.kind, x: s.x, z: s.z, d, tagged: dynState.tagged[s.key] ?? null })
    }
    return out.sort((a, b) => a.d - b.d)
  }
  function tagSite(key, networkId, { war = dynState.war, nets = null } = {}) {
    const s = sites.find((q) => q.key === key)
    if (!s || !TURF_TAG.kinds.includes(s.kind)) return { ok: false, reason: 'invalid-site' }
    if ((paid?.assign(s.key, s.kind, s.w / s.h) ?? null) !== null) return { ok: false, reason: 'paid-slot' }
    const activeWar = war ?? nets?.war
    if (!activeWar?.pair?.includes(networkId)) return { ok: false, reason: 'not-at-war' }
    if (dynState.tagged[s.key] === networkId) return { ok: false, reason: 'already-tagged' }
    dynState.tagged[s.key] = networkId
    const news = []
    if (nets?.pushWar) news.push(...nets.pushWar(networkId, TURF_TAG.warPoints, { reason: 'turf-tag' }))
    else if (nets?.help) news.push(...nets.help(networkId))
    if (nets?.note) news.push(...nets.note('turf-tag', { network: networkId }))
    signature = ''
    since = REFRESH
    return { ok: true, key: s.key, kind: s.kind, network: networkId, warPoints: TURF_TAG.warPoints, standing: TURF_TAG.standing, news }
  }

  return {
    group, ready, poles, counts,
    get faces() { return drawn },
    get sites() { return sites },
    get tags() { return { ...dynState.tagged } },
    setContext, setCampaign, campaignFaces, taggableNear, tagSite,
    dynamicFace: (key) => dynShown.get(key) ?? null,
    update(dt, { x = 0, z = 0, night: n = 0 } = {}) {
      if (gone) return
      night.value = n
      since += dt
      if (since < REFRESH && hypot(x - lastX, z - lastZ) < MOVED) return
      since = 0
      lastX = x
      lastZ = z
      refresh(x, z)
    },
    dispose() {
      gone = true
      unlend?.()
      unpaid?.()
      for (const key of shown.keys()) paid?.hide(key)
      shown.clear()
      scene?.remove(group)
      for (const m of Object.values(meshes)) for (const mesh of [m.shell, m.lamp]) mesh?.dispose()
      for (const f of Object.values(faces)) f.mesh.dispose()
      for (const x of owned) x.dispose?.()
    },
  }
}
