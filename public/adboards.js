// The ad boards to smash, drawn: dev-tools' public/boards.js says where they stand and which are
// found; this draws them and throws them apart. A 3 x 1.5 m plywood panel on two timber posts, each
// with one of banter.js BOARD_ADS (invented businesses only), and a soft amber rim that marks it as
// one to find. Driven through, the two halves of the panel, both posts and a dozen splinters fly.
//
//   const ads = createAdBoards({ scene, low })
//   ads.update(dt, { near, city, night, time })  near: boards.near(x, z, r) (call it as often as you
//                     like; standing boards follow it). city: for the ground (city.terrain.height).
//   ads.smash(i, { vx, vz })  board i breaks (on boards.js 'board' news): true if it was drawn
//   ads.counts        { standing, flying }
//   ads.ready, ads.group, ads.dispose()
//   createAdBoards({ pack }) takes a pack read already (units3d.js readUnits), for tests.
// A sponsor's advert replaces the invented one where adslots.js has one running for the place
// 'board' (advertisers choose it: these boards are smashed). Views count while the board stands.
//
// Pieces: tools/breaker_assets.py (adb-post, adb-half-a, adb-half-b, splinter in breaker-props).
import * as THREE from './three.module.min.js'
import { Body, loadDropPack } from './breakers.js'
import { BOARD_ADS } from './banter.js'
import { drawPictogram } from './pictograms.js'
import { SIGNS } from './looks.js'
import { adSlots, paidShader } from './adslots.js'

const { min, max, floor, hypot, PI } = Math
// Each ad's look: background, ink, accent, and a pictogram (looks.js SIGNS name) where one fits.
export const DESIGNS = {
  tow: { bg: '#f7c600', ink: '#151515', accent: '#151515', stripes: true },
  kota: { bg: '#d7261e', ink: '#ffffff', accent: '#ffd23f', icon: 'food' },
  pothole: { bg: '#2b2b2b', ink: '#ffd400', accent: '#ffd400', hole: true },
  lights: { bg: '#0e2a47', ink: '#ffffff', accent: '#ffcc33', icon: 'hardware' },
  gym: { bg: '#ff5a1f', ink: '#ffffff', accent: '#1a1a1a' },
  panel: { bg: '#f2f2ee', ink: '#1c2d5a', accent: '#c8102e', icon: 'auto' },
  licence: { bg: '#ff7ac8', ink: '#3a0b2a', accent: '#ffffff' },
  wash: { bg: '#1f8fe0', ink: '#ffffff', accent: '#bdf0ff', icon: 'carwash' },
  school: { bg: '#1d7a3a', ink: '#ffffff', accent: '#ffd400', icon: 'school' },
  radio: { bg: '#6a1fd1', ink: '#ffffff', accent: '#39f3c5' },
  paper: { bg: '#f4efe0', ink: '#111111', accent: '#c8102e' },
  shaya: { bg: '#101820', ink: '#ffffff', accent: '#f2a900', icon: 'auto' },
  eish: { bg: '#00b3a4', ink: '#ffffff', accent: '#062a2a', icon: 'phones' },
  tyres: { bg: '#141414', ink: '#ffd400', accent: '#ffd400', icon: 'auto' },
}
// The pieces, in the board's own frame (x across the face, the viewer's left at +x; y up; −z the way
// the face points). Shapes for the flying, about each piece's own origin.
export const LAYOUT = [
  { name: 'adb-post', at: [1.2, 0, 0.11] },
  { name: 'adb-post', at: [-1.2, 0, 0.11] },
  { name: 'adb-half-a', at: [0.75, 1.65, 0] },
  { name: 'adb-half-b', at: [-0.75, 1.65, 0] },
]
export const SPLINTERS = 12
export const SHAPES = {
  'adb-post': { box: [0.05, 1.25, 0.05], c: [0, 1.25, 0], mass: 12 },
  'adb-half-a': { box: [0.75, 0.75, 0.035], c: [0, 0, 0], mass: 14 },
  'adb-half-b': { box: [0.75, 0.75, 0.035], c: [0, 0, 0], mass: 14 },
  splinter: { box: [0.25, 0.01, 0.035], c: [0, 0, 0], mass: 0.4 },
}
const CAP = { 'adb-post': 2 * 40, 'adb-half-a': 40, 'adb-half-b': 40, splinter: SPLINTERS * 6 }
const LIFE = 7 // s a smashed board's pieces lie before they sink away
const COLS = 4, ROWS = 4

// The atlas: one 512 x 256 cell per ad, in BOARD_ADS order.
export function cellOf(k) {
  const col = k % COLS, row = floor(k / COLS)
  return [col / COLS, 1 - (row + 1) / ROWS, 1 / COLS, 1 / ROWS]
}
function atlas() {
  if (typeof document === 'undefined') return null
  const W = 512, H = 256, c = document.createElement('canvas')
  c.width = W * COLS
  c.height = H * ROWS
  const g = c.getContext('2d')
  if (!g) return null
  const fit = (t, x, y, w, colour, weight, size, align = 'left') => {
    g.font = weight + ' ' + size + 'px Barlow, "Arial Narrow", Arial, sans-serif'
    g.fillStyle = colour
    g.textAlign = align
    g.textBaseline = 'middle'
    const k = min(1, w / max(1, g.measureText(t).width))
    g.save()
    g.translate(x, y)
    g.scale(k, 1)
    g.fillText(t, 0, 0)
    g.restore()
  }
  BOARD_ADS.forEach((ad, k) => {
    const d = DESIGNS[ad.id] ?? { bg: '#333', ink: '#fff', accent: '#fc0' }
    const x = (k % COLS) * W, y = floor(k / COLS) * H
    g.save()
    g.beginPath()
    g.rect(x, y, W, H)
    g.clip()
    g.fillStyle = d.bg
    g.fillRect(x, y, W, H)
    if (d.stripes) {
      g.fillStyle = d.accent
      for (let s = -H; s < W; s += 44) {
        g.beginPath()
        g.moveTo(x + s, y + H); g.lineTo(x + s + 22, y + H); g.lineTo(x + s + 22 + 30, y + H - 30); g.lineTo(x + s + 30, y + H - 30)
        g.fill()
      }
    }
    if (d.hole) {
      g.fillStyle = '#111'
      g.beginPath()
      g.ellipse(x + W - 70, y + H - 52, 52, 20, 0, 0, 2 * PI)
      g.fill()
    }
    // A band of accent under the brand.
    g.fillStyle = d.accent
    g.fillRect(x + 24, y + 150, W - 48, 6)
    const icon = d.icon ? SIGNS.indexOf(d.icon) : -1, left = icon > 0 ? 128 : 28
    if (icon > 0) {
      g.fillStyle = d.accent
      g.beginPath()
      g.arc(x + 66, y + 82, 50, 0, 2 * PI)
      g.fill()
      drawPictogram(g, icon, x + 66 - 34, y + 82 - 34, 68, d.bg)
    }
    // The brand in up to two lines, then its line.
    const words = ad.brand.split(' ')
    const room = W - left - 24
    g.font = 'italic 800 64px Barlow, "Arial Narrow", Arial, sans-serif'
    if (words.length > 2 && g.measureText(ad.brand).width > room * 1.25) {
      const cut = Math.ceil(words.length / 2)
      fit(words.slice(0, cut).join(' '), x + left, y + 56, room, d.ink, 'italic 800', 58)
      fit(words.slice(cut).join(' '), x + left, y + 112, room, d.ink, 'italic 800', 58)
    } else fit(ad.brand, x + left, y + 88, room, d.ink, 'italic 800', 72)
    fit(ad.line, x + W / 2, y + 196, W - 56, d.ink, '600', 30, 'center')
    g.restore()
  })
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}
// The one atlas of the game's own adverts, 2:1 cells (cellOf), shared with adsites.js; never disposed.
let house = null
export function houseAtlas() {
  return (house ??= atlas())
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
const ONE = new THREE.Vector3(1, 1, 1)
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - floor(s)
}

// The poster across both halves, in the board's own frame: 3.0 x 1.5 m, 0.9 m off the ground.
const POSTER = [[1.5, 0.9, -0.011], [-1.5, 0.9, -0.011], [-1.5, 2.4, -0.011], [1.5, 2.4, -0.011]]

export function createAdBoards({ scene = null, low = false, load = typeof document !== 'undefined', base = new URL('./assets/', import.meta.url), pack: given = null, paid = adSlots() } = {}) {
  const group = new THREE.Group()
  group.name = 'ad-boards'
  if (scene) scene.add(group)
  const boards = new Map() // i -> { i, x, y, z, facing, ad, frame, origin, slots, state, t, bodies, pieces }
  const meshes = {}
  const owned = []
  const night = { value: 0 }, time = { value: 0 }
  let pack = null, gone = false
  if (given) { pack = given; build() }
  const ready = (async () => {
    if (given) return true
    if (!load) return false
    try {
      const p = await loadDropPack(base)
      if (gone) return false
      pack = p
      build()
      return true
    } catch (e) {
      console.warn('adboards: no board models', e)
      return false
    }
  })()
  function build() {
    const map = houseAtlas()
    for (const [name, cap] of Object.entries(CAP)) {
      const p = pack.props[name]
      if (!p) continue
      const entry = { slots: [...Array(cap).keys()].reverse(), taken: new Uint8Array(cap), cap }
      const mk = (geometry, material) => {
        const m = new THREE.InstancedMesh(geometry, material, cap)
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        m.count = 0
        m.frustumCulled = false
        for (let i = 0; i < cap; i++) m.setMatrixAt(i, ZERO)
        group.add(m)
        owned.push(material)
        return m
      }
      entry.shell = mk(p.shell, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
      entry.shell.castShadow = !low
      entry.shell.name = 'ad-' + name
      if (p.decal && map) {
        const g = p.decal.clone()
        entry.cell = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
        entry.glow = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1)
        g.setAttribute('aCell', entry.cell)
        g.setAttribute('aGlow', entry.glow)
        entry.paid = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
        g.setAttribute('aPaid', entry.paid)
        owned.push(g)
        const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        mat.onBeforeCompile = (s) => {
          s.uniforms.uNight = night
          s.uniforms.uTime = time
          s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 aCell;\nattribute float aGlow;\nvarying vec2 vPoster;\nvarying float vGlow;')
            .replace('#include <uv_vertex>', '#include <uv_vertex>\nvPoster = uv;\nvGlow = aGlow;\nvMapUv = aCell.xy + uv * aCell.zw;\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = vMapUv;\n#endif')
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uTime;\nvarying vec2 vPoster;\nvarying float vGlow;')
            .replace('#include <emissivemap_fragment>', [
              '#include <emissivemap_fragment>',
              'totalEmissiveRadiance *= 0.45 * uNight;',
              // The rim: an amber edge round the whole poster that breathes, so it reads as one to find.
              'float edge = min(min(vPoster.x, 1.0 - vPoster.x) * 2.0, min(vPoster.y, 1.0 - vPoster.y));',
              'float rim = smoothstep(0.09, 0.0, edge) * vGlow * (0.6 + 0.4 * sin(uTime * 3.2));',
              'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.18), rim * 0.8);',
              'totalEmissiveRadiance += vec3(1.0, 0.62, 0.12) * rim * (1.8 + 1.2 * uNight);',
            ].join('\n'))
          if (paid) paidShader(s, paid.texture)
        }
        mat.customProgramCacheKey = () => 'kassie-adboard' + (paid ? '-paid' : '')
        entry.decal = mk(g, mat)
      }
      meshes[name] = entry
    }
    for (const b of boards.values()) place(b)
  }
  function trim(m) {
    m.slots.sort((a, b) => b - a)
    let n = m.cap
    while (n > 0 && !m.taken[n - 1]) n--
    for (const mesh of [m.shell, m.decal]) if (mesh) mesh.count = n
  }
  function take(name) {
    const m = meshes[name]
    if (!m || !m.slots.length) return -1
    const k = m.slots.pop()
    m.taken[k] = 1
    return k
  }
  function give(name, k) {
    const m = meshes[name]
    if (!m || k < 0) return
    for (const mesh of [m.shell, m.decal]) if (mesh) { mesh.setMatrixAt(k, ZERO); mesh.instanceMatrix.needsUpdate = true }
    m.slots.push(k)
    m.taken[k] = 0
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3()
  function show(name, k, p, q) {
    const m = meshes[name]
    if (!m || k < 0) return
    M.compose(p, q, ONE)
    for (const mesh of [m.shell, m.decal]) if (mesh) { mesh.setMatrixAt(k, M); mesh.instanceMatrix.needsUpdate = true }
  }
  // A board's pieces where they stand.
  function posed(b) {
    return LAYOUT.map((l) => ({ name: l.name, p: new THREE.Vector3(...l.at).applyQuaternion(b.frame).add(b.origin), q: b.frame.clone() }))
  }
  function place(b) {
    if (!pack || b.slots) return
    if (LAYOUT.some((l) => !meshes[l.name])) return
    const need = {}
    for (const l of LAYOUT) need[l.name] = (need[l.name] ?? 0) + 1
    for (const [name, n] of Object.entries(need)) if (meshes[name].slots.length < n) return
    b.pieces = posed(b)
    b.slots = b.pieces.map((piece) => take(piece.name))
    const k = Math.max(0, BOARD_ADS.findIndex((a) => a.id === b.ad?.id))
    b.pieces.forEach((piece, j) => {
      const m = meshes[piece.name]
      if (m.cell) { m.cell.setXYZW(b.slots[j], ...cellOf(k)); m.cell.needsUpdate = true }
      if (m.glow) { m.glow.setX(b.slots[j], 1); m.glow.needsUpdate = true }
      show(piece.name, b.slots[j], piece.p, piece.q)
    })
    for (const name of Object.keys(need)) trim(meshes[name])
    paint(b)
  }
  // A sponsor's advert on a standing board, counted while it stands.
  const corner = new THREE.Vector3()
  function paint(b) {
    if (!b.slots) return
    const a = b.state === 'standing' ? paid?.assign('board:' + b.i, 'board', 2) : b.paid
    b.paid = a ?? null
    b.pieces.forEach((piece, j) => { const m = meshes[piece.name]; if (m?.paid) { m.paid.setXYZW(b.slots[j], ...(a ? a.rect : [0, 0, 0, 0])); m.paid.needsUpdate = true } })
    if (!paid) return
    if (a && b.state === 'standing') {
      const corners = POSTER.map((c) => corner.set(...c).applyQuaternion(b.frame).add(b.origin).clone())
      paid.show('board:' + b.i, 'board', corners, new THREE.Vector3(0, 0, -1).applyQuaternion(b.frame), a.id)
    } else paid.hide('board:' + b.i)
  }
  const unpaid = paid?.changed(() => { for (const b of boards.values()) if (b.state === 'standing') paint(b) })
  function release(b) {
    paid?.hide('board:' + b.i)
    if (!b.slots) return
    b.pieces.forEach((piece, j) => give(piece.name, b.slots[j]))
    for (const k of b.chips ?? []) give('splinter', k)
    for (const name of Object.keys(meshes)) trim(meshes[name])
    b.slots = null
    b.chips = null
  }
  function add(n, city) {
    const y = city?.terrain?.height(n.x, n.z) ?? 0
    const b = {
      i: n.i, x: n.x, y, z: n.z, facing: n.facing, ad: n.ad, state: 'standing', t: 0,
      frame: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -n.facing),
      origin: new THREE.Vector3(n.x, y, n.z), city,
    }
    boards.set(n.i, b)
    place(b)
    return b
  }
  function smash(i, push = { vx: 0, vz: 0 }) {
    const b = boards.get(i)
    if (!b || b.state !== 'standing' || !b.slots) return false
    b.state = 'flying'
    paid?.hide('board:' + i)
    b.t = 0
    const speed = hypot(push.vx ?? 0, push.vz ?? 0)
    const fast = Boolean(push.fast) || speed >= 120 / 3.6
    const kick = fast ? 1.4 : 1
    b.fast = fast
    b.streak = push.streak ?? 1
    let seed = i * 7.31 + 0.5
    const rnd = () => hash((seed += 1.618)) - 0.5
    b.bodies = b.pieces.map((piece) => {
      const body = new Body(piece.name, SHAPES[piece.name]).setFrom(piece.p, piece.q)
      body.v.set((push.vx ?? 0) * (0.65 + rnd() * 0.3) * kick + rnd() * 2, (2.5 + speed * 0.12 + rnd() * 2) * kick, (push.vz ?? 0) * (0.65 + rnd() * 0.3) * kick + rnd() * 2)
      body.w.set(rnd() * 9 * kick, rnd() * 6 * kick, rnd() * 9 * kick)
      return body
    })
    // The panel stops glowing once it is broken.
    b.pieces.forEach((piece, j) => { const m = meshes[piece.name]; if (m?.glow) { m.glow.setX(b.slots[j], 0); m.glow.needsUpdate = true } })
    // Splinters burst from the middle of the panel.
    b.chips = []
    const mid = new THREE.Vector3(0, 1.65, 0).applyQuaternion(b.frame).add(b.origin)
    for (let k = 0; k < SPLINTERS; k++) {
      const slot = take('splinter')
      if (slot < 0) break
      const body = new Body('splinter', SHAPES.splinter)
      body.p.set(mid.x + rnd() * 2.4, mid.y + rnd() * 1.2, mid.z + rnd() * 0.3)
      body.q.setFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))
      body.v.set((push.vx ?? 0) * (0.5 + rnd() * 0.6) * kick + rnd() * 6, (2 + rnd() * 6 + 3) * kick, (push.vz ?? 0) * (0.5 + rnd() * 0.6) * kick + rnd() * 6)
      body.w.set(rnd() * 30 * kick, rnd() * 30 * kick, rnd() * 30 * kick)
      b.chips.push(slot)
      b.bodies.push(body)
    }
    trim(meshes.splinter ?? { slots: [], taken: [], cap: 0 })
    return true
  }
  const out = new THREE.Vector3()
  function update(dt, { near = null, city = null, night: dark = 0, time: t = 0 } = {}) {
    dt = min(0.05, max(0, dt || 0))
    night.value = dark
    time.value = t
    if (near) {
      const want = new Set()
      for (const n of near) {
        if (n.found) continue
        want.add(n.i)
        if (!boards.has(n.i)) add(n, city)
      }
      for (const b of [...boards.values()]) if (b.state === 'standing' && !want.has(b.i)) { release(b); boards.delete(b.i) }
    }
    for (const b of [...boards.values()]) {
      if (b.state === 'standing') { if (!b.slots) place(b); continue }
      b.t += dt
      const ground = b.city?.terrain ? (x, z) => b.city.terrain.height(x, z) : () => b.y
      const sink = b.t > LIFE ? min(1, (b.t - LIFE) / 1.5) : 0
      b.bodies.forEach((body, j) => {
        body.step(dt, ground)
        body.origin(out)
        out.y -= sink * 1.5
        const name = j < b.pieces.length ? b.pieces[j].name : 'splinter'
        const slot = j < b.pieces.length ? b.slots?.[j] : b.chips?.[j - b.pieces.length]
        if (slot !== undefined) show(name, slot, out, body.q)
      })
      if (sink >= 1) { release(b); boards.delete(b.i) }
    }
  }
  return {
    group, ready, update, smash,
    get counts() {
      let standing = 0, flying = 0
      for (const b of boards.values()) if (b.state === 'standing') standing++; else flying++
      return { standing, flying }
    },
    board: (i) => boards.get(i),
    dispose() {
      gone = true
      unpaid?.()
      for (const b of boards.values()) paid?.hide('board:' + b.i)
      for (const m of Object.values(meshes)) for (const mesh of [m.shell, m.decal]) mesh?.dispose()
      for (const x of owned) x.dispose?.()
      group.removeFromParent()
      boards.clear()
    },
  }
}

// Faint breathing amber pulses on radar/map for remaining boards once 50% are found.
export function drawBoardPings(g, { pings = [], scale = 1, time = 0, project = null } = {}) {
  if (!g || !pings.length) return
  const pulse = 0.5 + 0.5 * Math.sin(time * 3.6)
  g.save()
  for (const p of pings) {
    const [px, py] = project ? project(p.x, p.z) : [p.x, p.z]
    const r = (5.5 + 4.5 * pulse) / max(0.001, scale)
    g.strokeStyle = `rgba(255, 194, 61, ${(0.28 + 0.42 * (1 - pulse)).toFixed(2)})`
    g.lineWidth = 1.8 / max(0.001, scale)
    g.beginPath()
    g.arc(px, py, r, 0, 2 * PI)
    g.stroke()
    g.fillStyle = 'rgba(255, 194, 61, 0.85)'
    g.beginPath()
    g.arc(px, py, 2.2 / max(0.001, scale), 0, 2 * PI)
    g.fill()
  }
  g.restore()
}
