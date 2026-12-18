// The people who work the robots (robots.js), drawn: a person asking for help with a cardboard sign, a
// window washer with a squeegee and a bottle, a vendor with what they sell. Ordinary clothes, ordinary
// people; each one keeps the same look at the same junction (robots.js gives the seed). Metres, Y up, each
// figure looking along local +Z.
//
//   const p = createCornerPerson({ kind, sign, item, seed })   a THREE.Group
//   p.userData.update(time, state)   state from robots.js: 'kerb', 'walking', 'window', 'thanks', 'back'
//   p.userData.dispose()             frees the sign texture (shared geometry and materials stay)
import * as THREE from './three.module.min.js'

const { sin, cos, PI, floor } = Math
// Everyday clothes: denim, greys, a work jacket, a church shirt; muted, nothing costume-like.
const TOPS = [0x2f4a6b, 0x6b2f35, 0x3b5d3a, 0x8a8f96, 0xc9b89a, 0x2b2d31, 0x7a5b3a, 0xd8d4c8, 0x445a7a, 0x5b4a6b]
const LEGS = [0x27334a, 0x1f2328, 0x4b4f55, 0x3a3226, 0x2d3d52, 0x5a5048]
const SKIN = [0x6b4330, 0x7a4a33, 0x5a3626, 0x8d5a3c, 0x4a2e22, 0xa06a48]
const HAIR = [0x16110e, 0x221a15, 0x0e0c0b, 0x3a3a3a]
const CAPS = [0x1c2a44, 0x7c1f24, 0x2d2f33, 0xc8c2b4, 0x395a2a]
const VEST = [0xf2d21c, 0xff7a1a, 0xa8e021]
const pick = (list, n) => list[n % list.length]

const mats = new Map()
function mat(hex, extra) {
  const k = hex + (extra ? JSON.stringify(extra) : '')
  if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, ...extra }))
  return mats.get(k)
}
let geo = null
function shapes() {
  if (geo) return geo
  const limb = (r, len) => new THREE.CylinderGeometry(r, r * 0.88, len, 7).translate(0, -len / 2, 0)
  geo = {
    leg: limb(0.075, 0.8),
    shoe: new THREE.BoxGeometry(0.11, 0.07, 0.24).translate(0, 0.035, 0.04),
    torso: new THREE.CylinderGeometry(0.17, 0.15, 0.58, 9).scale(1, 1, 0.66).translate(0, 0.29, 0),
    vest: new THREE.CylinderGeometry(0.182, 0.162, 0.4, 9, 1, true).scale(1, 1, 0.68).translate(0, 0.33, 0),
    arm: limb(0.052, 0.58),
    hand: new THREE.SphereGeometry(0.05, 6, 5).translate(0, -0.6, 0),
    head: new THREE.SphereGeometry(0.105, 10, 8).scale(0.92, 1.08, 1),
    hair: new THREE.SphereGeometry(0.11, 10, 6, 0, PI * 2, 0, PI * 0.42).scale(0.94, 1.05, 1.02),
    cap: new THREE.SphereGeometry(0.115, 10, 6, 0, PI * 2, 0, PI * 0.5).scale(0.95, 0.75, 1),
    brim: new THREE.BoxGeometry(0.17, 0.015, 0.12).translate(0, 0, 0.1),
    neck: new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6),
    board: new THREE.PlaneGeometry(0.56, 0.38),
    stick: new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5),
    blade: new THREE.BoxGeometry(0.3, 0.05, 0.025),
    bottle: new THREE.CylinderGeometry(0.045, 0.045, 0.26, 8),
    ball: new THREE.SphereGeometry(0.045, 7, 5),
    rack: new THREE.BoxGeometry(0.42, 0.5, 0.02),
    box: new THREE.BoxGeometry(0.08, 0.1, 0.03),
    flag: new THREE.PlaneGeometry(0.42, 0.28),
  }
  return geo
}
const signs = new Map() // sign text -> { texture, users }
function signTexture(text) {
  let s = signs.get(text)
  if (s) { s.users++; return s.texture }
  const c = document.createElement('canvas')
  c.width = 256; c.height = 176
  const g = c.getContext('2d')
  g.fillStyle = '#b48a5a'
  g.fillRect(0, 0, 256, 176)
  g.fillStyle = '#a07648'
  for (let i = 0; i < 9; i++) g.fillRect(0, 8 + i * 19, 256, 2) // the board's corrugation
  g.fillStyle = '#1b1712'
  g.font = 'bold 27px "Comic Sans MS", "Segoe Print", sans-serif'
  g.textAlign = 'center'
  // Hand lettering: the words wrapped to the board, a little uneven.
  const words = String(text).toUpperCase().split(/\s+/), lines = []
  let line = ''
  for (const w of words) {
    if (g.measureText(line + ' ' + w).width > 228 && line) { lines.push(line); line = w } else line = line ? line + ' ' + w : w
  }
  if (line) lines.push(line)
  const top = 88 - (lines.length - 1) * 16
  lines.slice(0, 5).forEach((l, i) => { g.save(); g.translate(128, top + i * 32); g.rotate((i % 2 ? 1 : -1) * 0.02); g.fillText(l, 0, 9); g.restore() })
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  signs.set(text, (s = { texture, users: 1 }))
  return texture
}
function dropSign(text) {
  const s = signs.get(text)
  if (s && --s.users <= 0) { s.texture.dispose(); signs.delete(text) }
}

export function createCornerPerson({ kind = 'asker', sign = '', item = '', seed = 0 } = {}) {
  const G = shapes(), n = floor(seed) * 7919 + 13
  const group = new THREE.Group()
  group.name = 'person at the robot'
  const top = pick(TOPS, n), legs = pick(LEGS, n >> 3), skin = pick(SKIN, n >> 5), hair = pick(HAIR, n >> 7)
  const add = (parent, g, hex, x = 0, y = 0, z = 0, extra) => {
    const m = new THREE.Mesh(g, typeof hex === 'number' ? mat(hex, extra) : hex)
    m.position.set(x, y, z)
    m.castShadow = true
    parent.add(m)
    return m
  }
  const hips = new THREE.Group()
  hips.position.y = 0.88
  group.add(hips)
  const leg = [-1, 1].map((s) => {
    const l = add(hips, G.leg, legs, s * 0.09, 0, 0)
    add(l, G.shoe, 0x1a1715, 0, -0.84, 0)
    return l
  })
  const chest = add(hips, G.torso, top, 0, 0, 0)
  if (kind !== 'asker' && kind !== 'plain') add(chest, G.vest, pick(VEST, n >> 9), 0, 0, 0) // a plain bib, no writing
  add(chest, G.neck, skin, 0, 0.61, 0)
  const head = add(chest, G.head, skin, 0, 0.73, 0.01)
  if (kind === 'washer' || (n >> 11) % 3 === 0) {
    add(head, G.cap, pick(CAPS, n >> 13), 0, 0.03, 0)
    add(head, G.brim, pick(CAPS, n >> 13), 0, 0.03, 0)
  } else add(head, G.hair, hair, 0, 0.02, 0)
  const arm = [-1, 1].map((s) => {
    const a = new THREE.Group()
    a.position.set(s * 0.215, 0.52, 0)
    chest.add(a)
    add(a, G.arm, top)
    add(a, G.hand, skin)
    return a
  })
  // What they hold. The sign is held at the chest in both hands; the washer's squeegee in the right hand
  // (+x is the figure's left, looking along +Z) and a bottle in the left; the vendor's goods in the right.
  let prop = null, texture = null
  if (kind === 'asker' && sign) {
    texture = signTexture(sign)
    prop = add(chest, G.board, new THREE.MeshStandardMaterial({ map: texture, roughness: 0.95, side: THREE.DoubleSide }), 0, 0.2, 0.32)
    prop.rotation.x = -0.12
  } else if (kind === 'washer') {
    const st = add(arm[0], G.stick, 0xd8d8d8, 0, -0.62, 0.18)
    st.rotation.x = PI / 2
    add(st, G.blade, 0x1d1d1d, 0, 0.26, 0)
    add(arm[1], G.bottle, mat(0x6fb6e6, { transparent: true, opacity: 0.75, roughness: 0.2 }), 0, -0.66, 0.02)
  } else if (kind === 'vendor') {
    prop = new THREE.Group()
    prop.position.set(0, -0.64, 0.12)
    arm[0].add(prop)
    if (/orange/.test(item)) for (let i = 0; i < 7; i++) add(prop, G.ball, 0xf08a1c, (i % 3 - 1) * 0.07, -0.05 - floor(i / 3) * 0.07, (i % 2) * 0.03)
    else if (/rose/.test(item)) for (let i = 0; i < 6; i++) { const r = add(prop, G.ball, 0xb3121e, (i % 3 - 1) * 0.05, 0.18 + (i % 2) * 0.04, (i % 2) * 0.03); r.scale.setScalar(0.8); add(prop, G.stick, 0x2f6b2a, (i % 3 - 1) * 0.04, -0.02, 0).scale.set(0.6, 0.45, 0.6) }
    else if (/flag/.test(item)) { add(prop, G.stick, 0xd8d8d8, 0, 0.15, 0); const f = add(prop, G.flag, mat(0x1d7a46, { side: THREE.DoubleSide }), 0.21, 0.28, 0); f.rotation.y = PI / 2 }
    else if (/drink/.test(item)) add(prop, G.bottle, mat(0x9a1b1b, { roughness: 0.3 }), 0, 0, 0)
    else {
      // A rack of small goods held up to the window: chargers, glasses, holders, hangers, a visor.
      const r = add(prop, G.rack, 0x2a2a2a, 0, 0.1, 0.03)
      for (let i = 0; i < 6; i++) add(r, G.box, [0x2c7fb8, 0xe8e8e8, 0x1a1a1a, 0xd9534f, 0x5cb85c, 0xf0ad4e][(i + n) % 6], (i % 2 ? 0.1 : -0.1), 0.17 - floor(i / 2) * 0.16, 0.02)
    }
  }
  const phase = (n % 997) / 997 * PI * 2
  let walk = 0
  group.userData.update = (t, state = 'kerb') => {
    const moving = state === 'walking' || state === 'back'
    walk += ((moving ? 1 : 0) - walk) * 0.2
    const step = sin(t * 7.5 + phase) * 0.5 * walk
    leg[0].rotation.x = step
    leg[1].rotation.x = -step
    hips.position.y = 0.88 + Math.abs(cos(t * 7.5 + phase)) * 0.02 * walk
    chest.rotation.z = sin(t * 0.9 + phase) * 0.025 * (1 - walk)
    head.rotation.y = sin(t * 0.6 + phase) * 0.35 * (state === 'kerb' ? 1 : 0.2)
    const at = state === 'window'
    if (kind === 'asker') {
      // Both hands on the sign; held a little higher at the window.
      for (const a of arm) { a.rotation.x = at ? -1.15 : -0.85; a.rotation.z = (a.position.x > 0 ? 1 : -1) * -0.18 }
      if (prop) { prop.position.y = at ? 0.3 : 0.2; prop.position.z = at ? 0.38 : 0.32 }
      if (state === 'thanks') { arm[1].rotation.x = -2.6; arm[1].rotation.z = 0.2 * sin(t * 9) }
    } else {
      // The right arm works (scrubbing the windscreen, holding goods out); the left swings or waves.
      // A plain figure (kind 'plain': nothing in the hands) reaches for the door handle at the window.
      const work = kind === 'washer' ? (at ? -1.25 + 0.25 * sin(t * 6) : -0.25) : kind === 'plain' ? (at ? -0.95 : -0.05) : at ? -1.3 : -0.55
      arm[0].rotation.x = moving ? -0.3 - step * 0.4 : work
      arm[0].rotation.z = kind === 'washer' && at ? 0.25 * sin(t * 6 + 1) : 0
      arm[1].rotation.x = moving ? step * 0.6 : -0.1
      arm[1].rotation.z = 0
      if (state === 'thanks') { arm[1].rotation.x = -2.6; arm[1].rotation.z = 0.25 * sin(t * 9) }
    }
  }
  group.userData.dispose = () => { if (texture) { prop?.material?.dispose(); dropSign(sign) } }
  group.userData.update(0, 'kerb')
  return group
}
