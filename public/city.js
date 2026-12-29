// Turns decoded street tiles (roam.js City) into three.js meshes: carriageways with markings,
// pavements, bridge decks, extruded buildings with generated facades, land cover, rail and water,
// all standing on the ground heights in terrain.js.
// Footprints, street geometry and tagged heights are OpenStreetMap data. Facades, roofs, markings
// and street furniture are generated.
import * as THREE from './three.module.min.js'
import { flags as F, rng, laneCount, laneOffset, laneWidth } from './roam.js'
import { applySurfaces } from './surfaces.js'
import { power, POWER_VERTEX } from './powermap.js'
import { BRICK as BLOCKS, RAW, bareVerge, heaveAt, rng as dice, streetSeed, surfaceOf, unmarked } from './roadwear.js'
import { Terrain, drape } from './terrain.js'
import { LOOKS, style as lookStyle, shopfront, SIGN_WORDS } from './looks.js'
import { drawn } from './dwellings.js'
import { drawPictogram } from './pictograms.js'

const { hypot, min, max, abs, floor, sqrt, PI, sin, cos } = Math
const hash = (x, z) => {
  const s = sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - floor(s)
}
// ---- textures ---------------------------------------------------------------------------------
// Painted as the SADC Road Traffic Signs Manual sets out (Volume 1 chapter 7, Volume 4 section 12.1): lane lines
// GM1 2 m on and 4 m off on fast roads, 1.5 m and 3 m in town; dividing lines WM3 4 m and 8 m, 3 m and 6 m in
// town; a yellow left edge line RM4.1, a white right edge line RM4.2 on one-way roads; road studs every 24 m, yellow
// on the left, red on the right, white between lanes. The picture is 36 m long: a whole number of both modules.
export const STYLES = 18 // see LINES
export const LINES = [ // [lanes, two-way, fast road (80 km/h and up)]
  [0], [2, 1], [4, 1], [6, 1], [2], [3], [4], [0], [5, 0, 1], [6, 0, 1], [2, 1], // 0 plain, 7 dirt, 10 a side street
  [2, 1, 1], [4, 1, 1], [2, 0, 1], [3, 0, 1], [4, 0, 1], [2, 1, 0, 0.18], // 16 two lanes and a wide shoulder each side
  [1], // 17 a slip road: edge lines only
]
const ATLAS_M = 36
// Which of them a street gets. unpainted: too narrow or too worn for lines.
export function styleOf(e, worn = false) {
  const oneway = e.flags & F.oneway, n = e.lanes, fast = e.speed >= 22
  if (e.flags & F.unpaved) return 7
  if (e.kind === 10 || e.kind >= 8) return 0
  if (oneway) {
    if (n < 2) return e.kind <= 3 && e.width >= 3.6 ? 17 : 0
    if (e.kind >= 5 && e.width < 5.5) return 0
    return n === 2 ? (fast ? 13 : 4) : n === 3 ? (fast ? 14 : 5) : n === 4 ? (fast ? 15 : 6) : n === 5 ? 8 : 9
  }
  // A dividing line is for roads 5.5 m wide and more (manual, 7.3.3).
  if (n < 2 || e.width < 5.5) return 0
  if (n <= 3) return worn ? (e.kind >= 7 ? 0 : 10) : e.width >= 9.5 ? 16 : fast ? 11 : 1
  return n <= 5 ? (fast ? 12 : 2) : 3
}
function roadAtlas() {
  const size = 224, c = document.createElement('canvas')
  c.width = size * STYLES
  c.height = 768
  const g = c.getContext('2d')
  const random = rng(202603)
  const noise = (x, w, base, spread, dirt) => {
    const img = g.createImageData(w, c.height), d = img.data
    for (let i = 0; i < d.length; i += 4) {
      const px = (i / 4) % w, py = floor(i / 4 / w)
      const n = (random() - 0.5) * spread + (hash(floor(px / 3), floor(py / 9)) - 0.5) * spread * 0.7
      // Tyre-polished wheel tracks are a little darker and smoother.
      d[i] = base[0] + n; d[i + 1] = base[1] + n; d[i + 2] = base[2] + n * (dirt ? 0.6 : 1); d[i + 3] = 255
    }
    g.putImageData(img, x, 0)
  }
  for (let s = 0; s < STYLES; s++) noise(s * size, size, s === 7 ? [128, 98, 66] : [84, 83, 81], s === 7 ? 34 : 7, s === 7)
  const white = '#d9d9d2', yellow = '#d8b23a'
  const line = (s, u, w, color, dash) => {
    g.fillStyle = color
    const x = s * size + u * size - w / 2
    if (!dash) g.fillRect(x, 0, w, c.height)
    else for (let y = 0, m = c.height / ATLAS_M; y < c.height; y += (dash[0] + dash[1]) * m) g.fillRect(x, y, w, dash[0] * m)
  }
  // Road studs, in the gaps between the lane lines. They wear a glint, not paint.
  const studs = (s, u, color, every) => {
    g.fillStyle = color
    for (let y = 0, m = c.height / ATLAS_M; y < c.height; y += every * m) g.fillRect(s * size + u * size - 1, y + 4 * m, 2, 3)
  }
  // u = 0 is the left edge when looking along the way.
  for (let s = 1; s < STYLES; s++) {
    if (s === 7) continue
    const [n, twoWay, fast, verge = 0.055] = LINES[s]
    const laneLine = fast ? [2, 4] : [1.5, 3], divide = fast ? [4, 8] : [3, 6]
    // Smooth longitudinal strips where tyres pass. Patched tarmac between them.
    const laneWidth = size * (1 - 2 * verge) / n
    for(let j=0;j<n;j++) {
      const centre=(s+verge)*size+laneWidth*(j+.5)
      for(const side of [-1,1]){
        const x=centre+side*laneWidth*.24
        const edge=laneWidth*.13
        const gradient=g.createLinearGradient(x-edge,0,x+edge,0)
        gradient.addColorStop(0,'#16151400')
        gradient.addColorStop(.5,'#16151438')
        gradient.addColorStop(1,'#16151400')
        g.fillStyle=gradient
        g.fillRect(x-edge,0,edge*2,c.height)
      }
    }
    // Aggregate grit, subtle longitudinal patching & bitumen streaking for crisp close-up tarmac realism.
    for(let j=0;j<24;j++){
      g.fillStyle=random()<.64?'#18171640':'#9c9a9224'
      g.fillRect((s+.06+random()*.82)*size,random()*(c.height-12),3+random()*22,12+random()*64)
    }
    // Crisp kerb/gutter contact AO shadow along outer shoulders.
    const shL=g.createLinearGradient(s*size,0,s*size+size*.08,0)
    shL.addColorStop(0,'#0b0e1275'); shL.addColorStop(1,'#0b0e1200')
    g.fillStyle=shL; g.fillRect(s*size,0,size*.08,c.height)
    const shR=g.createLinearGradient((s+1)*size,0,(s+1)*size-size*.08,0)
    shR.addColorStop(0,'#0b0e1275'); shR.addColorStop(1,'#0b0e1200')
    g.fillStyle=shR; g.fillRect((s+1)*size-size*.08,0,size*.08,c.height)
    const w = (5.8/n+.68)*size/256
    // A side street has only a worn centre line.
    if (s === 10) { g.globalAlpha = .5; line(s, 0.5, w * .9, white, divide); g.globalAlpha = 1; continue }
    line(s, verge, w, yellow)
    line(s, 1 - verge, w, twoWay ? yellow : white)
    if (fast) { studs(s, verge - 0.012, '#ffcf3a', 12); studs(s, 1 - verge + 0.012, twoWay ? '#ffcf3a' : '#ff3a24', 12) }
    for (let i = 1; i < n; i++) {
      const u = verge + ((1 - 2 * verge) * i) / n
      if (twoWay && i === n / 2) {
        if (n > 2) { line(s, u - 0.012, w * 0.8, white); line(s, u + 0.012, w * 0.8, white) }
        else line(s, u, w, white, divide)
      } else { line(s, u, w * 0.85, white, laneLine); if (fast) studs(s, u, '#ffffff', 12) }
    }
  }
  // Red-earth tyre ruts & subtle dust verges on unpaved Gauteng gravel roads (style 7).
  for (const u of [0.28, 0.72]) {
    const rx = (7 + u) * size, rw = size * 0.14
    const gr = g.createLinearGradient(rx - rw, 0, rx + rw, 0)
    gr.addColorStop(0, '#4f352000'); gr.addColorStop(0.5, '#4f352048'); gr.addColorStop(1, '#4f352000')
    g.fillStyle = gr; g.fillRect(rx - rw, 0, rw * 2, c.height)
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.ClampToEdgeWrapping
  t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}
function groundTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const random = rng(792623)
  const g = c.getContext('2d'), img = g.createImageData(256, 256), d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const x = (i / 4) % 256, y = floor(i / 1024)
    const n = 205 + (random() - 0.5) * 46 + (hash(floor(x / 11), floor(y / 11)) - 0.5) * 40
    d[i] = n; d[i + 1] = n; d[i + 2] = n; d[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(120, 120)
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// Original fictional storefronts. One shared atlas keeps the signs to one draw per tile.
const shops = [
  ['MASEKO', 'TYRE & EXHAUST', '#edb53a', '#111e31'],
  ['KOTA KING', 'SPAZA  •  TAKEAWAYS', '#ec4926', '#fff1cc'],
  ['JOZI', 'MOTOR WORKS', '#163b64', '#ffe7a2'],
  ['PULA', 'FRESH PRODUCE', '#16785f', '#fff6d1'],
  ['VUKA', 'AUTO ELECTRICAL', '#f0e6ce', '#b3352b'],
  ['VAYA', 'MINIBUS PARTS', '#222638', '#58f0df'],
  ['BATHO', 'HAIR & BEAUTY', '#793455', '#ffdfba'],
  ['HIGHVELD', 'HARDWARE', '#235b9c', '#ffda4c'],
]
// Signs by trade, for a building a mapped business stands in (looks.js SIGNS 1..17): the trade's word
// and a generic line, no business names. Row shops.length + sign − 1 of the atlas.
const TRADE = [
  ['GROCERIES  •  AIRTIME', '#d8342c', '#fff4d6'], ['BOTTLE STORE', '#1d2a4d', '#f3c94b'], ['SALON  •  BRAIDS', '#7a2e5c', '#ffe1c4'],
  ['MEAT  •  SHISANYAMA', '#8e1f1f', '#fff1dc'], ['FITMENT  •  REPAIRS', '#f0b62f', '#151b2b'], ['KOTA  •  CHIPS', '#e8551f', '#fff6d6'],
  ['FASHION', '#262626', '#f2f2f2'], ['BUILDING SUPPLIES', '#24579a', '#ffd84a'], ['CHEMIST', '#1f7d4e', '#f4fff7'],
  ['FRUIT & VEG', '#2f7a2b', '#fff6c8'], ['PHONES  •  DATA', '#1c6fb8', '#ffffff'], ['HOME & OFFICE', '#5b3a24', '#f6e7cf'],
  ['HAND WASH', '#1a8fb3', '#ffffff'], ['ALL WELCOME', '#f1ece0', '#3b2a5a'], ['', '#1f4f7a', '#ffffff'],
  ['HEALTH CARE', '#f4f6f6', '#1d7d5a'], ['GENERAL DEALER', '#3c4a5a', '#ffe08a'],
]
const SIGN_ROWS = shops.length + TRADE.length
function shopAtlas() {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 128 * SIGN_ROWS
  const g = c.getContext('2d')
  const rows = [...shops, ...TRADE.map(([line, bg, fg], k) => [SIGN_WORDS[k + 1], line, bg, fg])]
  rows.forEach(([name, trade, bg, fg], i) => {
    const y = i * 128
    g.fillStyle = '#181a22'
    g.fillRect(0, y, 512, 128)
    g.fillStyle = bg
    g.fillRect(5, y+5, 502, 118)
    g.fillStyle = fg
    g.textAlign = 'center'
    // A trade sign carries its trade's picture on the left (pictograms.js), with the words beside it.
    const pictured = i >= shops.length && drawPictogram(g, i - shops.length + 1, 16, y + 14, 100, fg)
    const mid = pictured ? 300 : 256, wide = pictured ? 370 : 450
    g.fillStyle = fg
    g.font = 'italic 800 84px Barlow, sans-serif'
    g.fillText(name, mid, y+76, wide)
    g.font = 'bold 26px Space, sans-serif'
    g.fillText(trade, mid, y+109, wide - 6)
  })
  const t = new THREE.CanvasTexture(c)
  t.generateMipmaps = true
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

// ---- geometry helpers -------------------------------------------------------------------------
// A draped batch holds triangles whose y is a height above the ground. mesh() lays them on it.
class Batch {
  constructor(extra = {}) {
    this.p = []; this.n = []; this.c = []; this.extra = {}
    for (const k in extra) this.extra[k] = { size: extra[k], data: [] }
  }
  // wear: what each corner carries for the road shader [code, crack, slope x, slope z]; see mark below.
  tri(a, b, c, n, col, wa, wb, wc) {
    if (!(n[0] * n[0] + n[1] * n[1] + n[2] * n[2] > 1e-9)) n = UP // no normal at all draws as not-a-number: see quad()
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
    for (let i = 0; i < 3; i++) { this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]) }
    if (this.extra.wear) for (const w of [wa, wb, wc]) this.extra.wear.data.push(this.code ?? 0, w?.crack ?? 0, w?.gx ?? 0, w?.gz ?? 0)
  }
  get count() {
    return this.p.length / 3
  }
  mesh(material, shadow = 0, terrain = null) {
    if (!this.p.length) return null
    let { p, n, c } = this
    const extra = {}
    for (const k in this.extra) extra[k] = this.extra[k].data
    if (terrain) {
      const names = Object.keys(this.extra)
      const laid = drape(terrain, p, [{ data: c, size: 3 }, ...names.map((k) => this.extra[k])])
      p = laid.position; n = laid.normal; c = laid.extras[0]
      names.forEach((k, i) => (extra[k] = laid.extras[i + 1]))
      if (extra.deck) {
        // Raised decks are level across: blend from "on the ground" to the deck's own height.
        const d = extra.deck
        for (let i = 0; i < d.length / 2; i++) if (d[2 * i] > 0) p[3 * i + 1] += d[2 * i] * (d[2 * i + 1] - p[3 * i + 1])
        delete extra.deck
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
    for (const k in extra) {
      if (k === 'wear') {
        // Four small whole numbers to a corner: the code as it is, the rest in hundredths.
        const w = new Int8Array(extra[k].length)
        for (let i = 0; i < w.length; i++) w[i] = i % 4 ? max(-127, min(127, Math.round(extra[k][i] * 100))) : extra[k][i]
        geo.setAttribute(k, new THREE.BufferAttribute(w, 4))
      } else geo.setAttribute(k, new THREE.Float32BufferAttribute(extra[k], this.extra[k].size))
    }
    const m = new THREE.Mesh(geo, material)
    m.castShadow = shadow > 1
    m.receiveShadow = shadow > 0
    m.matrixAutoUpdate = false
    return m
  }
}
const UP = [0, 1, 0]
function triangulate(pts, holes) {
  const ring = (r) => {
    const out = []
    for (let i = 0; i < r.length; i += 2) out.push(new THREE.Vector2(r[i], r[i + 1]))
    return out
  }
  const contour = ring(pts), hs = holes.map(ring)
  let faces
  try {
    faces = THREE.ShapeUtils.triangulateShape(contour, hs)
  } catch {
    return null
  }
  return { verts: contour.concat(...hs), faces }
}
function flat(batch, pts, holes, y, col, uv) {
  if (!holes.length && pts.length === 8 && !uv) {
    // Most footprints are four-cornered. A convex one needs no general triangulation.
    let turn = 0, convex = true
    for (let i = 0; i < 4 && convex; i++) {
      const a = 2 * i, b = 2 * ((i + 1) % 4), c = 2 * ((i + 2) % 4)
      const cross = (pts[b] - pts[a]) * (pts[c + 1] - pts[b + 1]) - (pts[b + 1] - pts[a + 1]) * (pts[c] - pts[b])
      if (cross * turn < 0) convex = false
      else if (cross) turn = cross
    }
    if (convex && turn) {
      const v = [0, 1, 2, 3].map((i) => [pts[2 * i], y, pts[2 * i + 1]])
      // Face upward whatever the ring winding, by the same test as the general case below.
      if ((v[1][2] - v[0][2]) * (v[2][0] - v[0][0]) - (v[1][0] - v[0][0]) * (v[2][2] - v[0][2]) > 0) { batch.tri(v[0], v[1], v[2], UP, col); batch.tri(v[0], v[2], v[3], UP, col) }
      else { batch.tri(v[0], v[2], v[1], UP, col); batch.tri(v[0], v[3], v[2], UP, col) }
      return
    }
  }
  const t = triangulate(pts, holes)
  if (!t) return
  for (const f of t.faces) {
    const [a, b, c] = f.map((i) => [t.verts[i].x, y, t.verts[i].y])
    // Face upward whatever the ring winding.
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0
    batch.tri(a, up ? b : c, up ? c : b, UP, col)
    if (uv) for (const v of [a, up ? b : c, up ? c : b]) batch.extra.uv.data.push(uv[0], uv[1] + v[2] / ATLAS_M)
  }
}
// Left-hand unit vector at each vertex of a polyline (mitred), in x,z with z pointing south.
// The part of a street's centre line between s0 and s1 metres from its start (flat x, z pairs).
function cutLine(e, s0, s1) {
  const p = e.pts, c = e.cum, out = []
  for (let i = 0; i + 1 < c.length; i++) {
    const a = c[i], b = c[i + 1]
    if (b < s0 || a > s1 || b === a) continue
    const at = (s) => { const t = (s - a) / (b - a); return [p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t] }
    if (!out.length) out.push(...at(max(s0, a)))
    out.push(...at(min(s1, b)))
  }
  return out
}
// Bus lanes (transit.js e.bus): a red-surfaced strip down each, a little narrower than the lane so its
// lines still show. Plain asphalt from the road atlas, tinted as the busways are.
const BUS_RED = [1.5, 0.75, 0.7]
// Block paving, red, brown and grey. The shader lays the blocks in these colours.
const PAVERS = [[0.23, 0.088, 0.055], [0.2, 0.105, 0.066], [0.17, 0.158, 0.145]]
function busLanes(rb, e, y) {
  const n = laneCount(e), w = laneWidth(e) - 0.32, u0 = 0.03 / STYLES, u1 = 0.97 / STYLES
  for (const side of [0, 1]) {
    const r = e.bus[side]
    if (!r) continue
    // On a deck the strip follows the deck's own heights, so only a lane that runs its whole length.
    const whole = r.s0 <= 0.5 && r.s1 >= e.len - 0.5
    if (e.lift && !whole) continue
    const pts = whole ? e.pts : cutLine(e, r.s0, r.s1)
    for (let k = 0; k < n; k++) if ((r.mask >> k) & 1) ribbon(rb, pts, w, y + 0.003, BUS_RED, u0, u1, 1 / ATLAS_M, (side ? -1 : 1) * laneOffset(e, k), whole ? e : null)
  }
}
function lefts(pts) {
  const n = pts.length / 2, out = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const x = pts[2 * i], z = pts[2 * i + 1]
    let dx = 0, dz = 0
    if (i > 0) { const l = hypot(x - pts[2 * i - 2], z - pts[2 * i - 1]) || 1; dx += (x - pts[2 * i - 2]) / l; dz += (z - pts[2 * i - 1]) / l }
    if (i < n - 1) { const l = hypot(pts[2 * i + 2] - x, pts[2 * i + 3] - z) || 1; dx += (pts[2 * i + 2] - x) / l; dz += (pts[2 * i + 3] - z) / l }
    const l = hypot(dx, dz) || 1
    out[2 * i] = dz / l
    out[2 * i + 1] = -dx / l
  }
  return out
}
// A strip along a polyline with mitred joints. u runs left to right, v in metres along the line.
// e, when given, is the street edge: its lift raises the strip and its deck data levels it.
// heaves (roadwear.js) lift it where roots run under it: there it is cut fine enough to bend.
function ribbon(batch, pts, width, y, col, u0, u1, vScale, offset = 0, e = null, heaves = null) {
  const n = pts.length / 2
  if (n < 2) return
  const side = lefts(pts), deck = batch.extra.deck?.data
  let px, pz, plx, plz, pv, py, pw, pt
  let v = 0
  for (let i = 0; i < n; i++) {
    const x = pts[2 * i], z = pts[2 * i + 1]
    if (i > 0) v += hypot(x - pts[2 * i - 2], z - pts[2 * i - 1])
    const lx = side[2 * i], lz = side[2 * i + 1]
    const cx = x + lx * offset, cz = z + lz * offset
    const ax = cx + (lx * width) / 2, az = cz + (lz * width) / 2, bx = cx - (lx * width) / 2, bz = cz - (lz * width) / 2
    const yy = y + (e?.lift ? e.lift[i] : 0), w = e?.lift ? e.blend[i] : 0, top = e?.lift ? e.top[i] + y : 0
    const bent = i > 0 && heaves && bend(batch, heaves, [plx, plz, px, pz, ax, az, bx, bz], y, col, u0, u1, pv, v * vScale)
    if (i > 0 && !bent) {
      batch.tri([plx, py, plz], [px, py, pz], [ax, yy, az], UP, col)
      batch.tri([px, py, pz], [bx, yy, bz], [ax, yy, az], UP, col)
      if (batch.extra.uv) batch.extra.uv.data.push(u0, pv, u1, pv, u0, v * vScale, u1, pv, u1, v * vScale, u0, v * vScale)
      if (deck) deck.push(pw, pt, pw, pt, w, top, pw, pt, w, top, w, top)
    }
    plx = ax; plz = az; px = bx; pz = bz; pv = v * vScale; py = yy; pw = w; pt = top
  }
}
// One piece of a ribbon with roots under it. c: its corners, near left, near right, far left, far right.
// False when no heave touches it. The cuts lie close together only across the heaves.
function bend(batch, heaves, c, y, col, u0, u1, v0, v1) {
  const mx = (c[0] + c[2]) / 2, mz = (c[1] + c[3]) / 2, dx = (c[4] + c[6]) / 2 - mx, dz = (c[5] + c[7]) / 2 - mz, len = hypot(dx, dz)
  const wx = c[2] - c[0], wz = c[3] - c[1], wide = hypot(wx, wz)
  if (len < 0.05 || wide < 0.05) return false
  const along = [0, 1], across = [0, 1], near = []
  const cuts = (list, mid, r, size) => {
    const from = max(0, (mid - r) / size), to = min(1, (mid + r) / size), n = Math.ceil(((to - from) * size) / 0.32)
    for (let k = 0; k <= n; k++) list.push(from + ((to - from) * k) / n)
  }
  for (const h of heaves) {
    const s = ((h.x - mx) * dx + (h.z - mz) * dz) / len, a = ((h.x - c[0]) * wx + (h.z - c[1]) * wz) / wide
    if (s < -h.r || s > len + h.r || a < -h.r || a > wide + h.r) continue
    near.push(h)
    cuts(along, s, h.r, len); cuts(across, a, h.r, wide)
  }
  if (!near.length) return false
  const tidy = (l, size) => l.sort((a, b) => a - b).filter((t, i) => !i || t === 1 || t - l[i - 1] > 0.02 / size)
  const T = tidy(along, len), S = tidy(across, wide), g = {}
  const at = (s, t) => {
    const x = (c[0] + (c[2] - c[0]) * s) * (1 - t) + (c[4] + (c[6] - c[4]) * s) * t, z = (c[1] + (c[3] - c[1]) * s) * (1 - t) + (c[5] + (c[7] - c[5]) * s) * t
    let up = 0, w = null
    for (const h of near) if (heaveAt(h, x, z, g).y > up) { up = g.y; w = { crack: g.crack, gx: g.gx, gz: g.gz } }
    return { p: [x, y + up, z], w, u: u0 + (u1 - u0) * s, v: v0 + (v1 - v0) * t }
  }
  const uv = batch.extra.uv?.data, deck = batch.extra.deck?.data
  const tri = (a, b, d) => {
    batch.tri(a.p, b.p, d.p, UP, col, a.w, b.w, d.w)
    if (uv) uv.push(a.u, a.v, b.u, b.v, d.u, d.v)
    if (deck) deck.push(0, 0, 0, 0, 0, 0)
  }
  let last = S.map((s) => at(s, T[0]))
  for (let j = 1; j < T.length; j++) {
    const row = S.map((s) => at(s, T[j]))
    for (let i = 0; i + 1 < S.length; i++) { tri(last[i], last[i + 1], row[i]); tri(last[i + 1], row[i + 1], row[i]) }
    last = row
  }
  return true
}
// A round cap. On a climbing deck it tilts with the road: tilt = [ux, uz, rise of lift per metre,
// rise of the deck top per metre] along the street at that end.
function disc(batch, x, z, r, y, col, uv, w = 0, top = 0, tilt = null) {
  const k = 10
  const at = (a) => {
    const ox = sin(a) * r, oz = cos(a) * r, along = tilt ? ox * tilt[0] + oz * tilt[1] : 0
    return [[x + ox, y + (tilt ? tilt[2] * along : 0), z + oz], top + (tilt ? tilt[3] * along : 0)]
  }
  for (let i = 0; i < k; i++) {
    const [pa, ta] = at((i / k) * 2 * PI), [pb, tb] = at(((i + 1) / k) * 2 * PI)
    batch.tri([x, y, z], pb, pa, UP, col)
    if (uv) for (let j = 0; j < 3; j++) batch.extra.uv.data.push(uv[0], uv[1])
    if (batch.extra.deck) batch.extra.deck.data.push(w, top, w, tb, w, ta)
  }
}
function quad(batch, a, b, c, d, col) {
  // a → b → c → d anticlockwise seen from the front.
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2]
  let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
  let l = hypot(n[0], n[1], n[2])
  if (l < 1e-6) {
    // The corner at a has closed up (a parapet that tapers to nothing): take the normal from the diagonals.
    // A normal of no length is not a number once the shader scales it to 1. It draws black, and through the
    // street mirror (reflect.js) it turned every car black.
    const px = c[0] - a[0], py = c[1] - a[1], pz = c[2] - a[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2]
    n = [py * qz - pz * qy, pz * qx - px * qz, px * qy - py * qx]
    l = hypot(n[0], n[1], n[2])
    if (l < 1e-6) return // no area at all
  }
  n = [n[0] / l, n[1] / l, n[2] / l]
  batch.tri(a, b, c, n, col)
  batch.tri(a, c, d, n, col)
}

// ---- palettes ---------------------------------------------------------------------------------
const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255].map((v) => v ** 2.2)
const PLASTER = [0xd9cfb8, 0xcfc3a4, 0xe2d8c6, 0xc8b79a, 0xb9a98e, 0xd6c9b9, 0xe4dccb].map(rgb)
// House paint as seen in Gauteng suburbs and townships: creams, ochres, a few strong colours.
const PAINT = [0xe6cf8a, 0xe3b98f, 0xd9a273, 0xc98d63, 0xa9c6c9, 0x9fc3d6, 0xb4cfa6, 0xe0aaa0, 0xeeeae0, 0xf0e6cf, 0xd7c27a, 0xc7b8d0,
  0xe8d9a0, 0xe2d3b8, 0xc9b98c, 0x9fb8a4, 0x7fa8b8].map(rgb)
const BRICK = [0x9a4f3a, 0x8a4634, 0xa65f45, 0x7c4636, 0xb06b4c, 0x6b3a2e, 0x5d3a1e].map(rgb)
const CONCRETE = [0xa9a8a2, 0x8f9196, 0xb8b4aa, 0x9c9a92, 0x7f858c, 0xbfb9ad].map(rgb)
const GLASS = [0x51667a, 0x3f5568, 0x60717a, 0x4a5a63].map(rgb)
const SHEET = [0x8d979e, 0x77858f, 0xa4a9a8, 0x6f8795, 0x9aa08f].map(rgb)
const ZINC = [0x8b8f91, 0x7b6a5c, 0x9a7b62, 0x6f7a80, 0xa09a8f, 0x4a4a48].map(rgb)
const TILEROOF = [0x8f4a36, 0x7a3f30, 0x5d5a58, 0x9a5b40, 0x4f4b4a, 0x6b3a2e, 0x3a2a1a, 0x2e2018].map(rgb)
const FLATROOF = [0x8b8a86, 0x777a7c, 0x9a968c, 0x6d6f70, 0x5c5a58, 0x4a4846].map(rgb)
const PRECAST = [0xa9a69d, 0x98968f, 0xb5b1a6].map(rgb), TUNNEL = rgb(0x7d7c75)
const DECK = rgb(0x9a978d), PIER = rgb(0x88857c), SOFFIT = rgb(0x5b5a55)
// Facade style per building type index (see index.json building_types):
// 0 house, 1 flats, 2 office, 3 industrial, 4 shack / shed, 5 glass tower, 6 blank (tank, tower)
const STYLE = [-1, 0, 0, 1, 2, 2, 2, 3, 3, 1, 0, 4, 4, 4, 4, 1, 1, 1, 6, 6, 6, 6, 6, 3, -1]
const AREA = [0x5d7440, 0x24404a, 0x4d4d50, 0xc9b877, 0x35502c, 0x4f7f3a, 0xbfa873].map(rgb)

// terrain: ground heights (terrain.js). clear(x, z, e, top): true where a bridge pier up to top may stand.
// joined(x, z, y, e): true where another deck continues at height y beside deck e, so no parapet belongs there.
export function createCity(scene, { anisotropy = 8, terrain = new Terrain(), low = false, clear = () => true, joined = () => false, imagery = null, neon = null } = {}) {
  // imagery: satellite ground colour (ground.js). It colours the ground and tints roofs.
  const seen = imagery?.on ? imagery : null
  const uniforms = { uNight: { value: 0 }, uLights: { value: 1 }, uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uGround: { value: seen?.texture ?? null }, uGroundBox: { value: seen?.box ?? new THREE.Vector4(0, 0, 0, 0) }, uGroundGain: { value: seen?.gain ?? 1 } }
  const road = roadAtlas()
  const shop = shopAtlas()
  shop.anisotropy = anisotropy
  const signs = new THREE.MeshStandardMaterial({ map: shop, emissiveMap: shop, emissive: 0xffffff, emissiveIntensity: 0.08, roughness: 0.6 })
  // The shop signs of a block without power are only boards (powermap.js).
  signs.customProgramCacheKey = () => 'kassie-shop-signs'
  signs.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, power.uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vPower;\n' + POWER_VERTEX).replace('#include <begin_vertex>', '#include <begin_vertex>\nvPower = powerAt((modelMatrix * vec4(position, 1.0)).xz);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPower;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.1 + 0.9 * vPower;')
  }
  road.anisotropy = anisotropy
  const roads = new THREE.MeshStandardMaterial({ map: road, vertexColors: true, roughness: 0.85, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const paving = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const land = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  const roofs = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })
  const concrete = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })
  concrete.customProgramCacheKey = () => 'kassie-concrete-patina'
  concrete.onBeforeCompile = (s) => {
    s.uniforms.uWet = uniforms.uWet
    s.uniforms.uSnow = uniforms.uSnow
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vConcWorld;\nvarying vec3 vConcNorm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvConcWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nvec3 _cn = mat3(modelMatrix) * normal;\nvConcNorm = length(_cn) > 1e-5 ? normalize(_cn) : vec3(0.0, 1.0, 0.0);')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet, uSnow;
        varying vec3 vConcWorld;
        varying vec3 vConcNorm;
        float cHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float cNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float span = vConcWorld.x + vConcWorld.z;
        // Cast-concrete formwork panel seams, tie-rod shadows, and vertical rainwater runoff streaks.
        float seamV = 1.0 - smoothstep(0.015, 0.055, abs(fract(span / 2.4) - 0.5) * 2.4);
        float seamH = 1.0 - smoothstep(0.012, 0.045, abs(fract(vConcWorld.y / 1.25) - 0.5) * 1.25);
        float panel = cHash(floor(vec2(span / 2.4, vConcWorld.y / 1.25)));
        float grain = cNoise(vec2(span * 1.3, vConcWorld.y * 1.7));
        float streak = cNoise(vec2(span * 2.6, vConcWorld.y * 0.22));
        float vertical = 1.0 - abs(vConcNorm.y);
        float stain = smoothstep(0.42, 0.85, streak) * vertical;
        diffuseColor.rgb *= (0.91 + 0.14 * panel + 0.08 * (grain - 0.5)) * (1.0 - 0.13 * max(seamV, seamH) * vertical - 0.16 * stain);
        float concWet = uWet * (0.45 + 0.55 * max(0.0, vConcNorm.y) + 0.35 * stain);
        diffuseColor.rgb *= 1.0 - 0.26 * min(1.0, concWet);
        float concSnow = uSnow * smoothstep(0.55, 0.92, vConcNorm.y) * (0.72 + 0.28 * grain);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.81, 0.84, 0.89), concSnow);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float rSpan = vConcWorld.x + vConcWorld.z;
        float rGrain = cNoise(vec2(rSpan * 1.3, vConcWorld.y * 1.7));
        float rWet = min(1.0, uWet * (0.45 + 0.55 * max(0.0, vConcNorm.y)));
        roughnessFactor = mix(mix(0.84, 0.96, rGrain), 0.38, rWet * (1.0 - uSnow * 0.8));`)
  }
  const water = new THREE.MeshStandardMaterial({ color: 0x26444e, roughness: 0.09, metalness: 0.42, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  water.onBeforeCompile = (s) => {
    s.uniforms.uTime = uniforms.uTime
    s.uniforms.uNight = uniforms.uNight
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.0)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uNight; varying vec3 vWorld;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 w = vWorld.xz * 0.45;
        float rip = sin(w.x * 1.7 + uTime * 1.3) * cos(w.y * 2.1 - uTime * 1.1) + 0.48 * sin((w.x + w.y) * 4.3 + uTime * 2.2) + 0.22 * cos((w.x * 2.7 - w.y * 3.1) + uTime * 1.8);
        // Fine wind-driven capillary ripples that add crisp sparkle close to the shoreline.
        float cap = 0.14 * sin(w.x * 9.3 - w.y * 6.7 + uTime * 3.4) + 0.09 * cos(w.x * 13.1 + w.y * 11.4 - uTime * 4.1);
        float wScale = 1.0 - smoothstep(40.0, 220.0, length(vViewPosition));
        normal = normalize(normal + vec3(dFdx(rip + cap * wScale), 0.0, dFdy(rip + cap * wScale)) * 2.6);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 wView = normalize(vViewPosition);
        float wF = pow(max(1.0 - clamp(dot(normal, wView), 0.0, 1.0), 0.0), 4.0);
        // Subtle crisp sun/moon specular glint across capillary wave crests.
        float wCrest = smoothstep(0.92, 0.995, abs(normal.y) + 0.06 * sin(vWorld.x * 3.7 + vWorld.z * 2.9 + uTime * 2.6));
        vec3 wGlint = mix(vec3(0.42, 0.36, 0.26), vec3(0.10, 0.14, 0.22), uNight) * (wCrest * wF * 0.38);
        totalEmissiveRadiance += mix(vec3(0.28, 0.42, 0.56), vec3(0.03, 0.04, 0.06), uNight) * wF * 0.45 + wGlint;`)
  }
  // Walls: one material, windows drawn in the fragment shader from metres along the wall and height.
  const walls = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })

  // The ground: one grid of the elevation samples around the player, moved as they travel.
  const REACH = low ? 36 : 70, SIDE = 2 * REACH + 1, SP = terrain.spacing
  const groundGeo = new THREE.BufferGeometry()
  const gp = new Float32Array(SIDE * SIDE * 3), gn = new Float32Array(SIDE * SIDE * 3), gu = new Float32Array(SIDE * SIDE * 2)
  const gi = new Uint32Array((SIDE - 1) * (SIDE - 1) * 6)
  for (let j = 0, o = 0; j < SIDE - 1; j++)
    for (let i = 0; i < SIDE - 1; i++) {
      const sw = j * SIDE + i, se = sw + 1, nw = sw + SIDE, ne = nw + 1
      gi[o++] = sw; gi[o++] = se; gi[o++] = nw; gi[o++] = ne; gi[o++] = nw; gi[o++] = se
    }
  groundGeo.setAttribute('position', new THREE.BufferAttribute(gp, 3))
  groundGeo.setAttribute('normal', new THREE.BufferAttribute(gn, 3))
  groundGeo.setAttribute('uv', new THREE.BufferAttribute(gu, 2))
  groundGeo.setIndex(new THREE.BufferAttribute(gi, 1))
  const groundMap = groundTexture()
  groundMap.repeat.set(1, 1)
  groundMap.anisotropy = anisotropy
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: groundMap, color: 0x8d8a5c, roughness: 1 }))
  ground.frustumCulled = false
  ground.receiveShadow = true
  ground.matrixAutoUpdate = false
  // Draw after opaque streets/buildings (0) so early-Z skips covered ground, and before pothole stencils (50..52).
  ground.renderOrder = 40
  scene.add(ground)
  let centreI = Infinity, centreJ = Infinity
  function layGround(ci, cj) {
    centreI = ci; centreJ = cj
    const nrm = [0, 1, 0]
    for (let j = 0, o = 0, q = 0; j < SIDE; j++)
      for (let i = 0; i < SIDE; i++, o += 3, q += 2) {
        const I = ci + i - REACH, J = cj + j - REACH
        gp[o] = terrain.x0 + I * SP
        gp[o + 1] = terrain.at(I, J) - 0.02
        gp[o + 2] = -(terrain.y0 + J * SP)
        terrain.nodeNormal(I, J, nrm)
        gn[o] = nrm[0]; gn[o + 1] = nrm[1]; gn[o + 2] = nrm[2]
        gu[q] = (I % 4096) * 0.5; gu[q + 1] = (J % 4096) * 0.5
      }
    groundGeo.attributes.position.needsUpdate = true
    groundGeo.attributes.normal.needsUpdate = true
    groundGeo.attributes.uv.needsUpdate = true
  }
  const disposeSurfaces = applySurfaces(scene, { walls, roads, paving, land, roofs, ground: ground.material }, uniforms, neon, { anisotropy })
  const groundBase = new THREE.Color(0x8d8a5c), snowColor = new THREE.Color(0xe8edf2), wetGround = new THREE.Color(0x5c5a3e)
  const materials = [roads, paving, land, roofs, walls, water, signs, concrete]
  const H = (x, z) => terrain.height(x, z)

  // The stretches of a deck's edge from A to B that carry a side and a parapet: [[A, B, flip]]. Where a ramp
  // joins or two carriageways share a deck, the edge between them is open. Looked at every few metres, so
  // that a parapet ends where the other deck begins and never runs on across its lanes.
  function walled(A, B, flip, e) {
    const n = max(1, Math.ceil(hypot(B.x - A.x, B.z - A.z) / 3)), out = []
    const at = (t) => {
      if (t <= 0) return A
      if (t >= 1) return B
      const p = {}
      for (const k in A) p[k] = A[k] + (B[k] - A[k]) * t
      return p
    }
    let from = -1
    for (let k = 0; k <= n; k++) {
      const t = (k + 0.5) / n
      const open = k === n || joined(A.x + (B.x - A.x) * t, A.z + (B.z - A.z) * t, A.y + (B.y - A.y) * t, e)
      if (!open && from < 0) from = k
      else if (open && from >= 0) { out.push([at(from / n), at(k / n), flip]); from = -1 }
    }
    return out
  }
  // Sides, soffit, parapets and piers of a raised carriageway.
  function structure(st, e) {
    const p = e.pts, n = p.length / 2, side = lefts(p), half = e.width / 2 + 0.55
    const L = [], R = []
    for (let i = 0; i < n; i++) {
      const lift = e.lift[i], w = e.blend[i], rail = 0.85 * min(1, max(0, (lift - 0.6) / 0.6))
      const make = (s) => {
        const x = p[2 * i] + side[2 * i] * half * s, z = p[2 * i + 1] + side[2 * i + 1] * half * s
        const g = H(x, z), y = (1 - w) * (g + lift) + w * e.top[i]
        return { x, z, y, top: y + rail, rail, foot: lift >= 3.2 ? e.top[i] - 1.05 : g - 0.4, ix: x - side[2 * i] * 0.28 * s, iz: z - side[2 * i + 1] * 0.28 * s }
      }
      L.push(make(1)); R.push(make(-1))
    }
    for (let i = 0; i < n - 1; i++) {
      if (max(e.lift[i], e.lift[i + 1]) < 0.15) continue
      for (const [A, B, flip] of [...walled(L[i], L[i + 1], false, e), ...walled(R[i], R[i + 1], true, e)]) {
        const outer = [[A.x, A.foot, A.z], [B.x, B.foot, B.z], [B.x, B.top, B.z], [A.x, A.top, A.z]]
        if (flip) quad(st, outer[1], outer[0], outer[3], outer[2], DECK)
        else quad(st, ...outer, DECK)
        if (A.rail + B.rail > 0.1) {
          const inner = [[A.ix, A.y, A.iz], [B.ix, B.y, B.iz], [B.ix, B.top, B.iz], [A.ix, A.top, A.iz]]
          if (flip) quad(st, ...inner, DECK)
          else quad(st, inner[1], inner[0], inner[3], inner[2], DECK)
          const cap = [[A.x, A.top, A.z], [B.x, B.top, B.z], [B.ix, B.top, B.iz], [A.ix, A.top, A.iz]]
          if (flip) quad(st, cap[1], cap[0], cap[3], cap[2], DECK)
          else quad(st, ...cap, DECK)
        }
      }
      // Underside, and the sloping face where an abutment meets the ground.
      if (max(e.lift[i], e.lift[i + 1]) >= 3.2)
        quad(st, [L[i].x, L[i].foot, L[i].z], [L[i + 1].x, L[i + 1].foot, L[i + 1].z], [R[i + 1].x, R[i + 1].foot, R[i + 1].z], [R[i].x, R[i].foot, R[i].z], SOFFIT)
    }
    // Piers, kept off the streets and tracks below.
    for (let d = 14 + (e.len % 11); d < e.len - 6; d += 26) {
      let i = 0
      while (i < n - 2 && e.cum[i + 1] < d) i++
      const t = (d - e.cum[i]) / (e.cum[i + 1] - e.cum[i] || 1), lift = e.lift[i] + (e.lift[i + 1] - e.lift[i]) * t
      if (lift < 4.2) continue
      const x = p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, z = p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t
      const top = e.top[i] + (e.top[i + 1] - e.top[i]) * t - 1.05
      if (!clear(x, z, e, top)) continue
      const g = H(x, z) - 0.5
      const fx = (p[2 * i + 2] - p[2 * i]) / (e.cum[i + 1] - e.cum[i] || 1), fz = (p[2 * i + 3] - p[2 * i + 1]) / (e.cum[i + 1] - e.cum[i] || 1)
      const a = 0.7, b = min(e.width * 0.3, 2.6)
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + fx * a * u - fz * b * v, z + fz * a * u + fx * b * v])
      for (let k = 0; k < 4; k++) {
        const [x0, z0] = c[k], [x1, z1] = c[(k + 1) % 4]
        quad(st, [x1, g, z1], [x0, g, z0], [x0, top, z0], [x1, top, z1], PIER)
      }
    }
  }

  // Building a tile is cut into parts, so a busy suburb can be spread over several frames.
  function build(tile) {
    const it = parts(tile)
    for (;;) {
      const step = it.next()
      if (step.done) return step.value
    }
  }
  function* parts(tile) {
    const group = new THREE.Group()
    group.matrixAutoUpdate = false
    const sb = new Batch({ uv: 2 })
    const rb = new Batch({ uv: 2, deck: 2, wear: 4 }), pb = new Batch({ uv: 2, deck: 2, wear: 4 }), lb = new Batch(), wa = new Batch(), st = new Batch()
    // Outbuildings and shacks go in their own meshes, shown only on the streets around the player.
    const WB = [new Batch({ bay: 4 }), new Batch({ bay: 4 })], FB = [new Batch(), new Batch()]
    const white = [1, 1, 1], shot = [0, 0, 0]
    const lin = (v) => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    // A roof takes on what the satellite saw there: strongly for a large roof, slightly for a house.
    const roofTone = (col, x, z, area) => {
      if (!seen || !seen.sample(x, z, shot)) return col
      const k = area > 400 ? 0.7 : area > 120 ? 0.5 : 0.3, g = seen.gain * 1.1
      return [col[0] + (min(0.85, lin(shot[0]) * g) - col[0]) * k, col[1] + (min(0.85, lin(shot[1]) * g) - col[1]) * k, col[2] + (min(0.85, lin(shot[2]) * g) - col[2]) * k]
    }
    // Streets. Higher classes sit a few millimetres above lower ones so overlaps resolve cleanly.
    let done = 0
    for (const e of tile.edges) {
      if (++done % 60 === 0) yield
      const n = e.pts.length / 2
      const made = surfaceOf(e), heaves = tile.heaves?.filter((h) => h.e === e) ?? []
      const roots = heaves.length ? heaves : null
      const style = made === BLOCKS || made === RAW ? 0 : styleOf(e, unmarked(e))
      // The road shader is told the surface and, for what is laid across it, the width in metres.
      const code = made + 5 * min(24, Math.round(e.width))
      const y = 0.05 + (12 - e.kind) * 0.004
      const tint = made === BLOCKS ? PAVERS[floor(dice(streetSeed(e) ^ 0x1b2c)() * PAVERS.length)] : e.kind === 10 ? [1.9, 1.8, 1.65] : e.kind === 11 || e.busOnly ? BUS_RED : e.kind === 12 ? [0.8, 0.8, 0.85] : white
      const u0 = (style + 0.03) / STYLES, u1 = (style + 0.97) / STYLES
      rb.code = code
      ribbon(rb, e.pts, e.width, y, tint, u0, u1, 1 / ATLAS_M, 0, e, roots)
      if (e.bus && !e.busOnly) busLanes(rb, e, y)
      // Round caps close the wedges where pieces meet at an angle.
      rb.code = made // no width: a cap has no across
      const plain = style === 0 || style === 7 || e.kind > 3, capY = plain && made !== BLOCKS && made !== RAW ? y : y - 0.003, capUv = [(style === 7 ? 7.5 : 0.5) / STYLES, 0.3]
      for (const i of [0, n - 1]) {
        let tilt = null
        if (e.lift) {
          const j = i ? n - 2 : 0, len = e.cum[j + 1] - e.cum[j] || 1
          tilt = [(e.pts[2 * j + 2] - e.pts[2 * j]) / len, (e.pts[2 * j + 3] - e.pts[2 * j + 1]) / len, (e.lift[j + 1] - e.lift[j]) / len, (e.top[j + 1] - e.top[j]) / len]
        }
        disc(rb, e.pts[2 * i], e.pts[2 * i + 1], e.width / 2, capY + (e.lift ? e.lift[i] : 0), tint, plain ? capUv : [0.5 / STYLES, 0.3], e.lift ? e.blend[i] : 0, e.lift ? e.top[i] + capY : 0, tilt)
      }
      if (e.lift) {
        ribbon(pb, e.pts, e.width + 1.1, 0.03, [0.3, 0.3, 0.3], -1, -1, 1, 0, e)
        structure(st, e)
      } else if (e.kind >= 2 && e.kind <= 7 && !bareVerge(e) && !(e.flags & (F.unpaved | F.link | F.bridge | F.tunnel))) {
        // Shoulder tops remain below the carriageway, including at junctions.
        // UVs measure distance outwards from the kerb and along the footpath.
        const pavingTone=hash(floor(e.pts[0]/120),floor(e.pts[1]/120))<.28?[.39,.225,.16]:[.42,.41,.38]
        for (const side of [-1,1]) ribbon(pb,e.pts,2.3,.03,pavingTone,side>0?2.2:-.1,side>0?-.1:2.2,1,side*(e.width/2+1.05),null,roots)
      }
      else if (e.kind <= 1 || e.flags & F.bridge) ribbon(pb, e.pts, e.width + 1.6, 0.03, [0.3, 0.3, 0.3], -1, -1, 1)
    }
    yield
    for (const l of tile.lines) {
      if (l.flags & F.tunnel) continue
      if (l.kind === 0) {
        const e = l.lift ? l : undefined
        ribbon(pb, l.pts, 3.4, 0.035, [0.2, 0.17, 0.15], -1, -1, 1, 0, e)
        ribbon(pb, l.pts, 0.12, 0.09, [0.45, 0.45, 0.47], -1, -1, 1, 0.72, e)
        ribbon(pb, l.pts, 0.12, 0.09, [0.45, 0.45, 0.47], -1, -1, 1, -0.72, e)
        if (e) structure(st, e)
      } else ribbon(wa, l.pts, 3.5, 0.03, white, 0, 1, 1)
    }
    for (const a of tile.areas) {
      if (++done % 12 === 0) yield
      if (a.kind === 1) flat(wa, a.pts, a.holes, 0.025, white)
      else flat(lb, a.pts, a.holes, a.kind === 2 ? 0.02 : 0.012, AREA[a.kind])
    }
    // Buildings. Each remembers which vertices are its own, so it can be brought down later.
    for (const b of tile.buildings) {
      if (++done % 40 === 0) yield
      const p = b.pts, n = p.length / 2
      if (n < 3) continue
      let cx = 0, cz = 0, area = 0
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        cx += p[2 * i]; cz += p[2 * i + 1]
        area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
      }
      cx /= n; cz /= n
      const ccw = area > 0
      area = abs(area) / 2
      const minor = area < 70 && b.h < 5 && b.base === 0 && b.made !== 'tunnel' ? 1 : 0, wb = WB[minor], fb = FB[minor]
      const from = { w: wb.count, f: fb.count, s: sb.count }
      const seed = hash(cx, cz), pick = (list) => list[floor(hash(cz, cx) * list.length) % list.length]
      let style = b.made ? 6 : STYLE[b.kind]
      // A building the map types only as 'yes' takes the style of what it is likely to be (looks.js).
      if (style < 0 && b.type) style = lookStyle(b.type)
      if (style < 0) style = b.h > 45 ? 5 : b.h > 13 ? (seed < 0.5 ? 2 : 1) : area < 45 ? 4 : area < 420 && b.h < 7.5 ? 0 : area > 2500 && b.h < 12 ? 3 : seed < 0.55 ? 1 : 2
      if (style === 2 && b.h > 60 && seed > 0.35) style = 5
      const baseWall = b.made ? (b.made === 'tunnel' ? TUNNEL : b.look === 1 ? pick(BRICK) : b.look === 2 ? pick(PRECAST) : pick(PLASTER)) : style === 0 ? (seed < 0.42 ? pick(BRICK) : seed > 0.7 ? pick(PAINT) : pick(PLASTER)) : style === 1 ? (seed < 0.3 ? pick(BRICK) : pick(PLASTER)) : style === 2 ? pick(CONCRETE) : style === 3 ? pick(SHEET) : style === 4 ? pick(ZINC) : style === 5 ? pick(GLASS) : pick(CONCRETE)
      // Subtle per-building warm/cool sun-bounce & weathering tint variation so neighbouring blocks stay natural.
      const tintL = 0.91 + 0.18 * hash(cx * 0.37, cz * 0.41)
      const tintW = (hash(cz * 0.29, cx * 0.53) - 0.5) * 0.12
      const wall = [baseWall[0] * tintL * (1 + tintW), baseWall[1] * tintL, baseWall[2] * tintL * (1 - tintW)]
      const township = b.type === LOOKS.indexOf('township')
      const shader = b.made === 'wall' || b.made === 'mapped' ? 6 + b.look : style === 5 ? 4 : style === 4 ? 5 : style === 6 ? 6 : township ? 9 : style
      // A gable roof with a ridge belongs to a suburban house; a matchbox house or outbuilding
      // gets a flat, corrugated roof instead.
      const hipped = style === 0 && n <= 10 && !b.holes.length && b.base === 0 && !township && b.type !== LOOKS.indexOf('outbuilding')
      // A small home dwellings.js draws as a model: no walls or roof here, only its sign if it has one.
      // A landmark has a model of its own (landmarks.js): all of it, or all but its walls ('open').
      const gone = b.replica === 'gone', own = gone || (b.type !== undefined && drawn(b.type, b))
      const top = b.g + b.h, y0 = b.g + b.base, foot = b.low - 0.4
      const rings = [p, ...b.holes]
      for (const r of rings) {
        const m = r.length / 2
        let run = 0
        for (let i = 0; i < m; i++) {
          const j = (i + 1) % m
          const ax = r[2 * i], az = r[2 * i + 1], bx = r[2 * j], bz = r[2 * j + 1], len = hypot(bx - ax, bz - az)
          if (len < 0.05) continue
          // Outward normal depends on ring winding (holes wind the other way).
          let nx = (bz - az) / len, nz = -(bx - ax) / len
          if ((ccw ? 1 : -1) * (r === p ? 1 : -1) < 0) { nx = -nx; nz = -nz }
          const nn = [nx, 0, nz]
          const flip = nx * (bz - az) - nz * (bx - ax) > 0
          const panel = (lo, hi, v0, kind) => {
            const A = [ax, lo, az], B = [bx, lo, bz], C = [bx, hi, bz], D = [ax, hi, az]
            if (flip) { wb.tri(A, C, B, nn, wall); wb.tri(A, D, C, nn, wall) } else { wb.tri(A, B, C, nn, wall); wb.tri(A, C, D, nn, wall) }
            const u0 = run, u1 = run + len, v1 = v0 + hi - lo
            const uv = flip ? [u0, v0, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1] : [u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1]
            for (let k = 0; k < 12; k += 2) wb.extra.bay.data.push(uv[k], uv[k + 1], kind, Math.round(seed * 8192) / 8192)
          }
          if (!own) panel(y0, top, 0, shader)
          // A plain plinth carries the wall down to sloping ground.
          if (!own && b.base === 0 && y0 - foot > 0.45) panel(foot, y0, 0, 6)
          // Keep lettering on the exterior. Where the looks are known, signs go on the buildings a mapped
          // business stands in and on shopfronts, saying the trade; elsewhere on some larger walls, as before.
          const typed = b.type !== undefined
          const signed = typed ? (b.sign > 0 || shopfront(b.type)) && b.h > 3.1 && len > 6 && hash(ax, az) < 0.6 : b.h > 4.2 && style > 0 && style <= 3 && len > 9 && hash(ax, az) < 0.36
          if (r === p && b.base === 0 && signed && !b.replica && !b.bazaar) {
            const midX = (ax + bx) * .5 + nx * .08, midZ = (az + bz) * .5 + nz * .08
            const dx = nz * 3.05, dz = -nx * 3.05, hi = min(4.08, b.h - 0.08), lo = hi - 1.53
            const a = [midX-dx,y0+lo,midZ-dz], bb = [midX+dx,y0+lo,midZ+dz]
            const c = [bb[0],y0+hi,bb[2]], d = [a[0],y0+hi,a[2]]
            sb.tri(a,bb,c,nn,white); sb.tri(a,c,d,nn,white)
            const row = typed && b.sign > 0 ? shops.length + b.sign - 1 : floor(hash(az,ax) * shops.length)
            const v0 = 1-(row+0.99)/SIGN_ROWS, v1 = 1-(row+0.01)/SIGN_ROWS
            sb.extra.uv.data.push(0,v0, 1,v0, 1,v1, 0,v0, 1,v1, 0,v1)
          }
          run += len
        }
      }
      if (own || b.replica) {
        // dwellings.js or landmarks.js draws the roof.
      } else if (hipped) {
        // A simple hipped roof: the eave ring rises to a smaller ridge ring.
        const rise = min(2.6, sqrt(area) * 0.16), col = roofTone(area < 78 || seed > 0.86 ? pick(ZINC) : pick(TILEROOF), cx, cz, area), q = new Float32Array(p.length)
        for (let i = 0; i < n; i++) { q[2 * i] = cx + (p[2 * i] - cx) * 0.38; q[2 * i + 1] = cz + (p[2 * i + 1] - cz) * 0.38 }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n
          const A = [p[2 * i], top, p[2 * i + 1]], B = [p[2 * j], top, p[2 * j + 1]], C = [q[2 * j], top + rise, q[2 * j + 1]], D = [q[2 * i], top + rise, q[2 * i + 1]]
          const ux = B[0] - A[0], uz = B[2] - A[2], vx = D[0] - A[0], vy = rise, vz = D[2] - A[2]
          let nrm = [-(uz * vy), uz * vx - ux * vz, ux * vy]
          const l = hypot(...nrm) || 1
          nrm = nrm.map((v) => v / l)
          if (nrm[1] < 0) { nrm = nrm.map((v) => -v); fb.tri(A, C, B, nrm, col); fb.tri(A, D, C, nrm, col) } else { fb.tri(A, B, C, nrm, col); fb.tri(A, C, D, nrm, col) }
        }
        flat(fb, q, [], top + rise, col)
      } else flat(fb, p, b.holes, top, b.made ? [wall[0] * 0.8, wall[1] * 0.8, wall[2] * 0.8] : roofTone(style === 4 ? pick(ZINC) : style === 3 ? pick(SHEET) : pick(FLATROOF), cx, cz, area))
      for (let k = 0; k < (b.posts?.length ?? 0); k += 2) {
        // Columns under a block that is carried over a street.
        const px = b.posts[k], pz = b.posts[k + 1], hw = 0.34, sq = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]]
        for (let f = 0; f < 4; f++) {
          const [ux, uz] = sq[f], [vx, vz] = sq[(f + 1) % 4], ax = px + ux, az = pz + uz, bx = px + vx, bz = pz + vz
          let nx = (bz - az) / (2 * hw), nz = -(bx - ax) / (2 * hw)
          if (nx * (ux + vx) + nz * (uz + vz) < 0) { nx = -nx; nz = -nz }
          const nn = [nx, 0, nz], flip = nx * (bz - az) - nz * (bx - ax) > 0
          const A = [ax, foot, az], B = [bx, foot, bz], C = [bx, y0, bz], D = [ax, y0, az], hi = y0 - foot, w = 2 * hw
          if (flip) { wb.tri(A, C, B, nn, wall); wb.tri(A, D, C, nn, wall) } else { wb.tri(A, B, C, nn, wall); wb.tri(A, C, D, nn, wall) }
          const uv = flip ? [0, 0, w, hi, w, 0, 0, 0, 0, hi, w, hi] : [0, 0, w, 0, w, hi, 0, 0, w, hi, 0, hi]
          for (let q = 0; q < 12; q += 2) wb.extra.bay.data.push(uv[q], uv[q + 1], 6, Math.round(seed * 8192) / 8192)
        }
      }
      if (b.base > 0 && !gone) {
        // The underside of a raised part: the same outline, facing down.
        const k0 = fb.count
        flat(fb, p, b.holes, y0, [0.3, 0.3, 0.31])
        for (let k = k0; k < fb.count; k += 3) {
          for (let c = 0; c < 3; c++) { const t = fb.p[3 * k + 3 + c]; fb.p[3 * k + 3 + c] = fb.p[3 * k + 6 + c]; fb.p[3 * k + 6 + c] = t }
          for (let v = 0; v < 3; v++) fb.n[3 * (k + v) + 1] = -1
        }
      }
      b.view = { w: from.w, wn: wb.count - from.w, f: from.f, fn: fb.count - from.f, s: from.s, sn: sb.count - from.s, cx, cz, group, keep: null, minor }
    }
    const add = (m, name) => {
      if (!m) return
      m.userData.still = true // in world coordinates, and only ever falls down: sight.js goes by its box
      if (name === 'walls' || name === 'walls1') m.renderOrder = -1
      group.add(m)
      if (name) group.userData[name] = m
    }
    yield
    add(lb.mesh(land, 1, terrain))
    yield
    add(pb.mesh(paving, 1, terrain))
    yield
    add(rb.mesh(roads, 1, terrain))
    yield
    add(wa.mesh(water, 0, terrain))
    add(st.mesh(concrete, 2))
    yield
    add(WB[0].mesh(walls, 2), 'walls')
    add(sb.mesh(signs, 1), 'signs')
    yield
    add(FB[0].mesh(roofs, 2), 'roofs')
    yield
    add(WB[1].mesh(walls, 2), 'walls1')
    add(FB[1].mesh(roofs, 2), 'roofs1')
    group.updateMatrixWorld(true)
    scene.add(group)
    // Buildings already brought down this session stay down when their street streams back in.
    for (const b of tile.buildings) if (b.down && b.view) collapse(b, 1)
    return group
  }

  // Bring a building down. t runs 0 → 1 over the fall. At 1 a low heap of rubble is left.
  function collapse(b, t) {
    const v = b.view
    if (!v || v.done) return
    const data = v.group.userData, wm = v.minor ? data.walls1 : data.walls, rm = v.minor ? data.roofs1 : data.roofs, sm = data.signs
    const ease = t * t * (3 - 2 * t), floorY = b.low - 0.4
    const heap = min(2.4, 0.45 + 0.045 * b.h)
    v.keep ??= {
      w: wm ? wm.geometry.attributes.position.array.slice(v.w * 3, (v.w + v.wn) * 3) : null,
      f: rm ? rm.geometry.attributes.position.array.slice(v.f * 3, (v.f + v.fn) * 3) : null,
      fc: rm ? rm.geometry.attributes.color.array.slice(v.f * 3, (v.f + v.fn) * 3) : null,
      wc: wm ? wm.geometry.attributes.color.array.slice(v.w * 3, (v.w + v.wn) * 3) : null,
    }
    const fall = (mesh, start, count, orig, tint) => {
      if (!mesh || !count) return
      const pos = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, a = pos.array
      for (let i = 0; i < count; i++) {
        const o = (start + i) * 3, x0 = orig[3 * i], y0 = orig[3 * i + 1], z0 = orig[3 * i + 2]
        // Each corner of the outline keeps its own jitter, so shared vertices stay joined.
        const j = hash(x0 * 1.31, z0 * 0.77), rest = floorY + min(y0 - floorY, heap * (0.35 + 1.1 * j) * (y0 - floorY > 0.6 ? 1 : 0))
        const lean = (y0 - floorY) * 0.06 * sin(t * PI) + ease * (0.4 + j) * (y0 - floorY > 0.6 ? 1 : 0)
        const dx = x0 - v.cx, dz = z0 - v.cz, d = hypot(dx, dz) || 1
        a[o] = x0 + (dx / d) * lean
        a[o + 1] = y0 + (rest - y0) * ease
        a[o + 2] = z0 + (dz / d) * lean
        const k = 1 - 0.55 * ease, grey = 0.07 * ease
        col.array[o] = tint[3 * i] * k + grey; col.array[o + 1] = tint[3 * i + 1] * k + grey; col.array[o + 2] = tint[3 * i + 2] * k + grey
      }
      pos.addUpdateRange(start * 3, count * 3); pos.needsUpdate = true
      col.addUpdateRange(start * 3, count * 3); col.needsUpdate = true
    }
    fall(wm, v.w, v.wn, v.keep.w, v.keep.wc)
    fall(rm, v.f, v.fn, v.keep.f, v.keep.fc)
    if (wm && !v.blank && t > 0.12) {
      // Windows go: the wall shader draws bare masonry from here on.
      const bay = wm.geometry.attributes.bay
      for (let i = 0; i < v.wn; i++) bay.array[(v.w + i) * 4 + 2] = 6
      bay.addUpdateRange(v.w * 4, v.wn * 4); bay.needsUpdate = true
      v.blank = true
    }
    if (sm && v.sn && !v.unsigned) {
      const pos = sm.geometry.attributes.position
      for (let i = 0; i < v.sn; i++) pos.array[(v.s + i) * 3 + 1] -= 60
      pos.addUpdateRange(v.s * 3, v.sn * 3); pos.needsUpdate = true
      v.unsigned = true
    }
    if (t >= 1) { v.done = true; v.keep = null }
  }

  return {
    build,
    parts,
    uniforms,
    collapse,
    // near: whether the tile is among the streets around the player.
    detail(group, near) {
      if (group.userData.walls1) group.userData.walls1.visible = near
      if (group.userData.roofs1) group.userData.roofs1.visible = near
    },
    remove(group) {
      scene.remove(group)
      for (const m of group.children) m.geometry.dispose()
    },
    // Called every frame with the weather state.
    // lights: how many windows have power (surfaces.js uLights): 1, or low in a blackout.
    update(time, { night = 0, wetness = 0, snow = 0, lights = 1 } = {}) {
      uniforms.uNight.value = night
      uniforms.uLights.value = lights
      uniforms.uTime.value = time
      const wet = wetness * (1 - snow)
      uniforms.uWet.value = wet
      uniforms.uSnow.value = snow
      // Shopfront signs dim realistically during load-shedding / blackout mode.
      signs.emissiveIntensity = (0.05 + 0.55 * night) * (0.14 + 0.86 * lights)
      // Keep dry asphalt authentically matte and damp non-puddle tarmac satin; surfaces.js turns puddles mirror-smooth.
      roads.roughness = 0.92 - 0.5 * wet
      roads.color.setScalar(1 - 0.32 * wet)
      // Snow itself is in surfaces.js (diffuse, patchy, markings showing through): an emissive
      // wash here made every surface glow the same white, roads and pavements indistinguishable.
      paving.roughness = 0.94 - 0.44 * wet
      ground.material.color.copy(groundBase).lerp(wetGround, wet * 0.6).lerp(snowColor, snow * 0.85)
    },
    follow(x, z) {
      const ci = Math.round((x - terrain.x0) / SP), cj = Math.round((-z - terrain.y0) / SP)
      // Re-centre only after a few cells of travel, so the grid is not rewritten every frame.
      if (abs(ci - centreI) > 8 || abs(cj - centreJ) > 8) layGround(ci, cj)
    },
    dispose() {
      scene.remove(ground)
      groundGeo.dispose()
      groundMap.dispose()
      ground.material.dispose()
      disposeSurfaces()
      road.dispose()
      shop.dispose()
      for (const m of materials) m.dispose()
    },
  }
}
