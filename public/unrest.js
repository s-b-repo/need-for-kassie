// Fictional civil-unrest roadblocks for the free-roam world: burning-tyre barricades, smoke, debris
// and a chanting crowd. Placards carry generic words. Ordinary traffic never touches the crowd:
// figures are always moved clear of it. A car marked `strikes` (the player, the police) driven into
// the crowd faster than a walk knocks people down: they are thrown, fall, and either get up again
// or, hit hard, stay down. Each knock, each body coming to rest and each car rolling over one is
// reported in `hits` for the host to answer (sound, blood, police); the host empties it.
//
// World axes: X east, Z south (north is -Z), Y up, 1 unit = 1 m. Heading 0 faces north, clockwise.
import * as THREE from './three.module.min.js'
import { streetPack } from './streetPack.js'
import { CAUSE_PLACARDS, line as protestLine } from './protest.js'
import { nextPrice, firstWednesday } from './fuel.js'

const CLEAR = 1.2 // metres every figure keeps beyond a car's circle
const EPS = 0.05
const LOOK = 1.6 // seconds of a car's path the crowd reads ahead
const SWEEP = 0.12 // seconds of travel covered by the hard guarantee
const FIRE_CLEAR = 1.7
const MAX_LIGHTS = 4
const HIT_SPEED = 3.5 // m/s: slower than this a striking car only nudges people aside
const STAY = 8 // m/s: hit this hard or harder, a person stays down
const DODGE = 3.2 // m/s: how fast a startled person gets out of the way of a striking car
const NOTICE = 0.6 // seconds ahead that people in a crowd notice a striking car coming
const words = ['SERVICES NOW', 'WATER', 'JOBS', 'ENOUGH', 'LIGHTS ON', 'FIX OUR ROADS']
const shirts = [0xd9432f, 0xf2b632, 0x2f6fb5, 0x2d9a6b, 0xe8e4da, 0x30343c, 0x8a4fb0, 0xe07a2c, 0x4bb5c4, 0xb6c23a, 0x7a2f3a, 0x9aa3ad]
const trousers = [0x1c2433, 0x2b2b2e, 0x3a4658, 0x4a3b2c, 0x20303a, 0x55595f]
const skins = [0x4a2f22, 0x6b4331, 0x8a5a3e, 0x3a251b, 0xa9744f, 0x5c3a2a]
const drumPaint = [0x2b5d9b, 0x9a3b23, 0x2e6b46, 0x8d8f92, 0xc79a1f]
const binPaint = [0x1f5a37, 0x23262b, 0x234a7a, 0x5a2f22]

// Pressure-weighted protest spawn planner: links civil unrest timing and cause to Stage 4/6 outages,
// player-triggered cable strips, petrol-hike Wednesdays, weekday rush hours, and heavy rain/hail.
export function unrestPressure(ctx = {}) {
  const { stage = 0, dark = false, cableCut = false, petrolHike: hikeIn = null, rushHour: rushIn = null, date = null, hour = null, rain = 0, hail = 0 } = ctx
  let petrolHike = !!hikeIn
  if (hikeIn === null && date instanceof Date) {
    const fw = firstWednesday(date.getFullYear(), date.getMonth())
    const np = nextPrice(date)
    petrolHike = (date.getDate() === fw && !np.up) || (np.days <= 1 && np.up) || (date.getDay() === 3 && date.getDate() <= 7 && np.up)
  }
  let rushHour = !!rushIn
  if (rushIn === null && date instanceof Date && Number.isFinite(hour)) {
    const wd = date.getDay(), h = ((Math.floor(hour) % 24) + 24) % 24
    rushHour = wd >= 1 && wd <= 5 && ((h >= 6 && h <= 8) || (h >= 16 && h <= 18))
  }
  let powerW = 0.25 + (stage >= 6 ? 1.5 : stage >= 4 ? 0.9 : stage >= 2 ? 0.35 : 0) + (dark ? 0.45 : 0) + (cableCut ? 2.4 : 0)
  let petrolW = 0.2 + (petrolHike ? 1.65 : 0)
  let serviceW = 0.65 + (rushHour ? 0.75 : 0)
  let pressure = 1
  if (stage >= 6) pressure *= 1.85
  else if (stage >= 4) pressure *= 1.4
  if (dark) pressure *= 1.25
  if (cableCut) pressure *= 2.2
  if (petrolHike) pressure *= 1.55
  if (rushHour) pressure *= 1.25
  const wetSuppress = hail > 0.15 ? 0.28 : rain > 0.6 ? 0.42 : rain > 0.2 ? 0.75 : 1
  pressure *= wetSuppress
  const interval = Math.max(28, Math.min(220, Math.round(115 / Math.max(0.25, pressure))))
  const cause = cableCut ? 'power' : powerW >= petrolW && powerW >= serviceW ? 'power' : petrolW >= serviceW ? 'petrol' : 'service'
  return { pressure, interval, cause, weights: { power: powerW, petrol: petrolW, service: serviceW }, wetSuppress }
}

export function pickUnrestCause(ctx = {}, random = Math.random) {
  const p = unrestPressure(ctx)
  if (ctx.cableCut) return 'power'
  const { power, petrol, service } = p.weights
  const sum = power + petrol + service
  let r = random() * sum
  if ((r -= power) < 0) return 'power'
  if ((r -= petrol) < 0) return 'petrol'
  return 'service'
}

function rng(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Merge simple parts into one non-indexed geometry. Each part may carry constant extra attributes.
function merge(parts, extras = {}) {
  const list = parts.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo))
  const n = list.reduce((t, g) => t + g.attributes.position.count, 0)
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    uv = new Float32Array(n * 2)
  const extra = Object.fromEntries(Object.entries(extras).map(([k, size]) => [k, new Float32Array(n * size)]))
  let o = 0
  list.forEach((g, i) => {
    const p = parts[i],
      count = g.attributes.position.count
    pos.set(g.attributes.position.array, o * 3)
    nor.set(g.attributes.normal.array, o * 3)
    if (g.attributes.uv && p.uv !== false) uv.set(g.attributes.uv.array, o * 2)
    const c = new THREE.Color(p.color ?? 0xffffff)
    for (let j = 0; j < count; j++) {
      col.set([c.r, c.g, c.b], (o + j) * 3)
      if (p.uv === false) uv.set([0.02, 0.02], (o + j) * 2)
      for (const [k, size] of Object.entries(extras)) {
        const v = p[k] ?? 0
        for (let s = 0; s < size; s++) extra[k][(o + j) * size + s] = Array.isArray(v) ? v[s] : v
      }
    }
    o += count
    if (g !== p.geo) g.dispose()
    p.geo.dispose()
  })
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  for (const [k, size] of Object.entries(extras)) out.setAttribute(k, new THREE.BufferAttribute(extra[k], size))
  return out
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)

function figureGeometry() {
  // aPart: 0 shirt, 1 trousers, 2 skin, 3 hair and shoes. aArm: -1 left arm, 1 right arm, 0 elsewhere.
  const parts = []
  for (const s of [-1, 1]) {
    parts.push({ geo: box(0.15, 0.74, 0.17, s * 0.1, 0.45, 0), aPart: 1 })
    parts.push({ geo: box(0.16, 0.08, 0.25, s * 0.1, 0.04, -0.03), aPart: 3 })
    parts.push({ geo: box(0.115, 0.36, 0.13, s * 0.275, 1.22, 0), aPart: 0, aArm: s })
    parts.push({ geo: box(0.095, 0.28, 0.1, s * 0.275, 0.9, 0), aPart: 2, aArm: s })
  }
  parts.push({ geo: box(0.42, 0.6, 0.24, 0, 1.12, 0), aPart: 0 })
  parts.push({ geo: box(0.44, 0.1, 0.25, 0, 0.84, 0), aPart: 1 })
  parts.push({ geo: box(0.1, 0.07, 0.1, 0, 1.45, 0), aPart: 2 })
  parts.push({ geo: box(0.2, 0.22, 0.21, 0, 1.58, 0), aPart: 2 })
  parts.push({ geo: box(0.215, 0.07, 0.225, 0, 1.7, 0.005), aPart: 3 })
  return merge(parts, { aPart: 1, aArm: 1 })
}
// The street's own people (people3), several builds in one geometry, one after the other
// (userData.runs: where each one's triangles are). Turned to face −z like the figure above.
const CROWD = ['man', 'lady', 'youth']
function crowdGeometry(pack) {
  const list = CROWD.map((n) => pack.find((g) => g.name === n)).filter(Boolean)
  if (!list.length) return null
  const n = list.reduce((t, g) => t + g.attributes.position.count, 0)
  const out = { position: [n, 3], normal: [n, 3], color: [n, 3], uv: [n, 2], aPart: [n, 1], aArm: [n, 1] }
  for (const k in out) out[k] = new THREE.BufferAttribute(new Float32Array(out[k][0] * out[k][1]), out[k][1])
  out.color.array.fill(1)
  const index = [], runs = []
  let o = 0
  list.forEach((g) => {
    const { position: p, normal, aPart, aLimb } = g.attributes
    let arm = 0, arms = 0
    for (let i = 0; i < p.count; i++) if (aLimb.getX(i) === 4 && p.getY(i) > 1.2) { arm += p.getX(i); arms++ }
    for (let i = 0; i < p.count; i++) {
      out.position.setXYZ(o + i, -p.getX(i), p.getY(i), -p.getZ(i))
      out.normal.setXYZ(o + i, -normal.getX(i), normal.getY(i), -normal.getZ(i))
      out.aPart.setX(o + i, aPart.getX(i))
      out.aArm.setX(o + i, aLimb.getX(i) === 3 ? arm / arms : aLimb.getX(i) === 4 ? -arm / arms : 0)
    }
    runs.push([index.length, g.index.count])
    for (let i = 0; i < g.index.count; i++) index.push(o + g.index.getX(i))
    o += p.count
  })
  const geo = new THREE.BufferGeometry()
  for (const k in out) geo.setAttribute(k, out[k])
  geo.setIndex(index)
  geo.userData.runs = runs
  return geo
}
function placardGeometry() {
  // Held in the raised right hand. The board shows one atlas cell on both faces.
  return merge([
    { geo: box(0.035, 1.25, 0.035, 0.275, 1.86, -0.34), color: 0x6b4a2c, uv: false },
    { geo: box(0.62, 0.44, 0.025, 0.275, 2.42, -0.34), color: 0xffffff },
  ])
}
function tyreGeometry() {
  return new THREE.TorusGeometry(0.3, 0.115, 6, 12).rotateX(Math.PI / 2)
}
function barrierGeometry() {
  const s = new THREE.Shape()
  const profile = [[-0.3, 0], [0.3, 0], [0.3, 0.16], [0.13, 0.42], [0.1, 0.84], [-0.1, 0.84], [-0.13, 0.42], [-0.3, 0.16]]
  profile.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)))
  s.closePath()
  // Extruded along Z, then turned so the 2 m length lies along local X.
  return new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }).translate(0, 0, -1).rotateY(Math.PI / 2)
}
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 0)
  const p = g.attributes.position
  const r = rng(77)
  const moved = new Map()
  for (let i = 0; i < p.count; i++) {
    const key = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join()
    if (!moved.has(key)) moved.set(key, 0.72 + r() * 0.5)
    const k = moved.get(key)
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.78, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  return g
}
function drumGeometry() {
  const ring = (y) => new THREE.CylinderGeometry(0.305, 0.305, 0.035, 10).translate(0, y, 0)
  return merge([
    { geo: new THREE.CylinderGeometry(0.29, 0.29, 0.88, 10) },
    { geo: ring(0.43), color: 0x8a8a8a },
    { geo: ring(-0.43), color: 0x8a8a8a },
    { geo: ring(0.14), color: 0xb0b0b0 },
    { geo: ring(-0.14), color: 0xb0b0b0 },
  ])
}
function binGeometry() {
  const body = new THREE.BoxGeometry(0.5, 0.86, 0.56)
  const p = body.attributes.position
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setXYZ(i, p.getX(i) * 0.8, p.getY(i), p.getZ(i) * 0.8)
  body.computeVertexNormals()
  const wheel = (x) => new THREE.CylinderGeometry(0.1, 0.1, 0.05, 8).rotateZ(Math.PI / 2).translate(x, -0.43, 0.24)
  return merge([
    { geo: body },
    { geo: box(0.54, 0.06, 0.6, 0, 0.46, 0), color: 0xb8b8b8 },
    { geo: box(0.4, 0.04, 0.05, 0, 0.42, 0.33), color: 0x555555 },
    { geo: wheel(0.24), color: 0x222222 },
    { geo: wheel(-0.24), color: 0x222222 },
  ])
}
function decalGeometry() {
  // Flat disc, opaque black at the centre and clear at the rim.
  const g = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2)
  const n = g.attributes.position.count
  const c = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) c[i * 4 + 3] = i ? 0 : 0.78
  g.setAttribute('color', new THREE.BufferAttribute(c, 4))
  return g
}

function atlas() {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const g = canvas.getContext('2d')
  const paper = ['#f3ead2', '#fff6e0', '#e9e2cf', '#f7f0df', '#f0e3c4', '#fbf4e4', '#ece6d6', '#f6ecd0']
  const ink = ['#14161c', '#b3201c', '#14161c', '#b3201c', '#1b3d7a', '#14161c']
  for (let i = 0; i < 8; i++) {
    const x = (i % 4) * 128,
      y = Math.floor(i / 4) * 128
    g.fillStyle = paper[i]
    g.fillRect(x, y, 128, 128)
    g.strokeStyle = '#00000022'
    g.lineWidth = 4
    g.strokeRect(x + 3, y + 3, 122, 122)
    g.save()
    g.translate(x + 64, y + 64)
    if (i < words.length) {
      // The board is wider than its square cell, so letters are drawn narrow.
      g.scale(0.7, 1)
      g.fillStyle = ink[i]
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const lines = words[i].split(' ').reduce((out, w) => {
        if (out.length && (out.at(-1) + ' ' + w).length <= 6) out[out.length - 1] += ' ' + w
        else out.push(w)
        return out
      }, [])
      const size = Math.min(54, 150 / lines.length, 330 / Math.max(...lines.map((l) => l.length)))
      g.font = '900 ' + size + 'px Barlow, "Arial Black", Arial, sans-serif'
      lines.forEach((l, j) => g.fillText(l, 0, (j - (lines.length - 1) / 2) * size * 1.02 + 3))
    } else if (i === 6) {
      // Abstract mark: a water drop.
      g.scale(0.7, 1)
      g.fillStyle = '#1f6fc4'
      g.beginPath()
      g.moveTo(0, -46)
      g.bezierCurveTo(44, 6, 36, 46, 0, 46)
      g.bezierCurveTo(-36, 46, -44, 6, 0, -46)
      g.fill()
    } else {
      // Abstract mark: a bolt.
      g.scale(0.7, 1)
      g.fillStyle = '#e0a400'
      g.beginPath()
      for (const [px, py, k] of [[14, -50, 0], [-30, 6, 1], [-4, 6, 1], [-18, 50, 1], [32, -10, 1], [4, -10, 1]])
        k ? g.lineTo(px, py) : g.moveTo(px, py)
      g.closePath()
      g.fill()
    }
    g.restore()
  }
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

const particleVertex = `
attribute vec3 aOrigin;
attribute vec4 aSeed;
uniform float uTime;
uniform float uDamp;
uniform vec3 uWind;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
varying float vKind;
#include <fog_pars_vertex>
float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float life = aSeed.y;
  float age = fract(uTime / life + aSeed.x);
  float t = age * life;
  float h = hash(aSeed.x * 13.7);
  vec3 c = aOrigin;
  float size;
  #ifdef SMOKE
    float rise = mix(60.0, 38.0, uDamp) * pow(age, 0.85);
    c.y += 0.3 + rise * (0.85 + 0.3 * h);
    c.xz += uWind.xz * t * 0.85 + vec2(sin(t * 0.5 + aSeed.x * 40.0), cos(t * 0.43 + aSeed.x * 23.0)) * (0.3 + 5.5 * age);
    size = aSeed.z * mix(1.5, 11.0, pow(age, 0.75)) * (1.0 + 0.2 * uDamp);
  #else
    float dampScale = mix(1.0, 0.3, uDamp);
    if (aSeed.w < 0.5) {
      c.y += 0.15 + age * (1.5 + 1.6 * h) * aSeed.z * dampScale;
      c.xz += uWind.xz * t * 0.5 + vec2(sin(uTime * 7.0 + aSeed.x * 40.0), cos(uTime * 6.1 + aSeed.x * 31.0)) * 0.16 * age
        + (vec2(hash(aSeed.x * 3.1), hash(aSeed.x * 5.3)) - 0.5) * 0.75 * aSeed.z;
      size = aSeed.z * dampScale * mix(1.05, 0.3, age) * (0.85 + 0.25 * sin(uTime * 17.0 + aSeed.x * 50.0));
    } else {
      c.y += 0.6 + t * (1.6 + 1.5 * h) * dampScale;
      c.xz += uWind.xz * t + vec2(sin(t * 2.3 + aSeed.x * 60.0), cos(t * 1.9 + aSeed.x * 47.0)) * (0.25 + 0.5 * t);
      size = (0.07 + 0.05 * h) * dampScale;
    }
  #endif
  float turn = aSeed.x * 37.0 + t * (h - 0.5) * 0.9;
  vec2 corner = vec2(cos(turn) * position.x - sin(turn) * position.y, sin(turn) * position.x + cos(turn) * position.y);
  vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
  mvPosition.xy += corner * size;
  gl_Position = projectionMatrix * mvPosition;
  vUv = position.xy;
  vAge = age;
  vSeed = aSeed.x;
  vKind = aSeed.w;
  #include <fog_vertex>
}`
const flameFragment = `
uniform float uNight;
uniform float uDamp;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
varying float vKind;
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float a = 1.0 - d;
  vec3 col;
  if (vKind < 0.5) {
    float lick = 0.75 + 0.25 * sin(vUv.x * 7.0 + vSeed * 40.0) * sin(vUv.y * 9.0 - vAge * 20.0);
    a = a * a * lick * (1.0 - vAge * vAge) * smoothstep(0.0, 0.08, vAge);
    col = mix(vec3(1.0, 0.86, 0.48), vec3(1.0, 0.36, 0.06), smoothstep(0.05, 0.5, vAge));
    col = mix(col, vec3(0.7, 0.08, 0.02), smoothstep(0.55, 1.0, vAge));
    a *= (0.9 + 0.5 * uNight) * mix(1.0, 0.35, uDamp);
  } else {
    a = smoothstep(0.0, 0.6, a) * (1.0 - vAge) * (0.6 + 0.4 * sin(vAge * 60.0 + vSeed * 90.0)) * mix(1.0, 0.15, uDamp);
    col = vec3(1.0, 0.55, 0.15);
  }
  gl_FragColor = vec4(col * 1.25, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const smokeFragment = `
uniform float uNight;
uniform float uDamp;
varying vec2 vUv;
varying float vAge;
varying float vSeed;
#include <fog_pars_fragment>
void main() {
  float d = length(vUv);
  if (d > 1.0) discard;
  float puff = 0.5 + 0.5 * sin(vUv.x * 4.3 + vSeed * 30.0) * sin(vUv.y * 5.1 + vSeed * 17.0);
  float a = smoothstep(1.0, 0.2 + 0.3 * puff, d);
  a *= smoothstep(0.0, 0.02, vAge) * (1.0 - smoothstep(0.6, 1.0, vAge)) * mix(0.95, 0.5, vAge);
  vec3 col = mix(vec3(0.016, 0.015, 0.016), vec3(0.15, 0.145, 0.15), smoothstep(0.1, 1.0, vAge)) * (1.0 - 0.8 * uNight);
  // Heavy rain or hail turns black tyre smoke into lighter grey-white steam.
  vec3 steam = vec3(0.56, 0.58, 0.61) * (1.0 - 0.68 * uNight);
  col = mix(col, steam, uDamp * 0.68);
  col += vec3(1.0, 0.33, 0.06) * (1.0 - smoothstep(0.0, 0.09, vAge)) * (0.3 + 0.5 * uNight) * (1.0 - d) * (1.0 - 0.7 * uDamp);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`
const sway = `
  float beat = uTime * 3.2 + aAnim.x * 6.2832;
  transformed.y += abs(sin(beat)) * 0.07 * aAnim.z;
  transformed.x += sin(uTime * 1.7 + aAnim.x * 6.2832) * 0.035 * position.y * aAnim.z;`

export function createUnrest({ scene, lightPower = 260, lightRange = 46 } = {}) {
  const time = { value: 0 },
    night = { value: 0 },
    damp = { value: 0 },
    wind = { value: new THREE.Vector3() }
  const geo = {
    figure: figureGeometry(),
    placard: placardGeometry(),
    tyre: tyreGeometry(),
    barrier: barrierGeometry(),
    rock: rockGeometry(),
    brick: new THREE.BoxGeometry(0.22, 0.075, 0.105),
    drum: drumGeometry(),
    bin: binGeometry(),
    decal: decalGeometry(),
    quad: new THREE.PlaneGeometry(2, 2),
  }
  // Roadblocks set up after the people have loaded are made of them.
  let gone = false
  if (typeof document !== 'undefined') streetPack('people3').then((pack) => {
    const real = gone ? null : crowdGeometry(pack)
    for (const g of pack) g.dispose()
    if (!real) return
    geo.figure.dispose()
    geo.figure = real
    geo.placard.translate(-0.08, 0, 0)
  }).catch(() => {})
  const board = atlas()
  const mat = {
    tyre: new THREE.MeshLambertMaterial({ color: 0x17171b, emissive: 0x2a0b02 }),
    barrier: new THREE.MeshLambertMaterial({ color: 0xa5a39b }),
    rock: new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    brick: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    drum: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }),
    bin: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }),
    decal: new THREE.MeshBasicMaterial({
      color: 0x000000,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    figure: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }),
    placard: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: board, side: THREE.DoubleSide }),
    flame: new THREE.ShaderMaterial({
      uniforms: { uTime: time, uNight: night, uDamp: damp, uWind: wind },
      vertexShader: particleVertex,
      fragmentShader: flameFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    smoke: new THREE.ShaderMaterial({
      defines: { SMOKE: 1 },
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uNight: night, uDamp: damp, uWind: wind },
      vertexShader: particleVertex,
      fragmentShader: smokeFragment,
      transparent: true,
      depthWrite: false,
      fog: true,
    }),
  }
  mat.figure.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
attribute float aPart;
attribute float aArm;
attribute vec4 aAnim;
attribute vec3 aShirt;
attribute vec3 aLegs;
attribute vec3 aSkin;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
  vColor.rgb = aPart < 0.5 ? aShirt : aPart < 1.5 ? aLegs : aPart < 2.5 ? aSkin : vec3(0.05, 0.045, 0.045);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  if (abs(aArm) > 0.05) {
    // aAnim.w marks a placard holder: right arm stays up, left arm rests.
    float lift = aAnim.w > 0.5 ? (aArm > 0.0 ? 0.9 : 0.04) : aAnim.y * (0.5 + 0.5 * sin(uTime * 3.2 + aAnim.x * 6.2832 + aArm));
    float ang = lift * 2.55;
    vec3 pivot = vec3(abs(aArm) > 0.9 ? aArm * 0.275 : aArm, 1.38, 0.0);
    vec3 q = transformed - pivot;
    transformed = pivot + vec3(q.x, q.y * cos(ang) - q.z * sin(ang), q.y * sin(ang) + q.z * cos(ang));
  }
${sway}`,
      )
  }
  mat.placard.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime;
attribute vec4 aAnim;
attribute vec2 aCell;`,
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
  #ifdef USE_MAP
    vMapUv = vMapUv * vec2(0.25, 0.5) + aCell;
  #endif`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + sway)
  }

  const zones = [],
    obstacles = [],
    hits = [],
    store = new Map()
  let nextZone = 1,
    nextObstacle = 1
  const lights = []
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    q2 = new THREE.Quaternion(),
    v3 = new THREE.Vector3(),
    s3 = new THREE.Vector3(),
    e = new THREE.Euler(),
    axis = new THREE.Vector3(),
    colour = new THREE.Color()
  const place = (mesh, i, x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => {
    m4.compose(v3.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), s3.set(sx, sy, sz))
    mesh.setMatrixAt(i, m4)
  }

  function spawn({ x = 0, z = 0, heading = 0, width = 8, seed = 1, y = 0, cause = null } = {}) {
    const id = nextZone++
    const rand = rng(Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9)
    const pick = (list) => list[Math.floor(rand() * list.length)]
    const span = (a, b) => a + rand() * (b - a)
    const W = Math.max(5.2, width)
    const fx = Math.sin(heading),
      fz = -Math.cos(heading),
      rx = Math.cos(heading),
      rz = Math.sin(heading)
    const wx = (u, v) => x + u * fx + v * rx,
      wz = (u, v) => z + u * fz + v * rz
    const yaw = -heading // local +X runs across the road
    const radius = Math.max(18, W / 2 + 14)
    const zone = { id, x, y, z, radius, heading, gap: null, crowd: 0 }
    if (cause) zone.cause = cause
    const group = new THREE.Group()
    group.name = 'unrest-' + id
    const sphere = new THREE.Sphere(new THREE.Vector3(x, y + 2, z), radius + 90)
    const mine = [] // obstacle records of this zone, including knocked ones
    const add = (kind, u, v, r, fixed, visual) => {
      const o = { id: nextObstacle++, zone: id, x: wx(u, v), z: wz(u, v), r, kind, fixed }
      obstacles.push(o)
      mine.push({ o, visual, state: null })
      return o
    }

    // --- barricade line: one gap about a car wide, everything else closed -------------------
    const gapWidth = span(2.9, 3.5)
    const reach = Math.max(0, W / 2 - gapWidth / 2 - 0.66)
    const gapAt = span(-reach, reach)
    const piles = [],
      columns = [],
      barriers = [],
      drums = [],
      bins = [],
      rocks = [],
      bricks = [],
      fires = []
    const sizes = { barrier: 2.16, pile: 1.5, column: 0.9, bin: 0.9, drum: 0.64 }
    for (const side of [-1, 1]) {
      const from = gapAt + (side * gapWidth) / 2,
        length = W / 2 - side * from
      const line = []
      let rem = length
      if (rem >= sizes.barrier && rand() < 0.9) {
        line.push('barrier')
        rem -= sizes.barrier
      }
      const rest = []
      while (rem >= sizes.drum) {
        const options = [['pile', 3.2], ['column', 1.8], ['bin', 0.9], ['drum', 1.1]].filter(([k]) => sizes[k] <= rem)
        let roll = rand() * options.reduce((t, o) => t + o[1], 0),
          kind = options[0][0]
        for (const [k, w] of options) {
          if (roll < w) {
            kind = k
            break
          }
          roll -= w
        }
        rest.push(kind)
        rem -= sizes[kind]
      }
      // The barrier stays next to the gap. The other pieces are shuffled.
      for (let i = rest.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1))
        ;[rest[i], rest[j]] = [rest[j], rest[i]]
      }
      line.push(...rest)
      // Pieces start flush with the gap. Any slack is spread toward the kerb, each sliver under 0.64 m.
      const slack = line.length ? rem / line.length : 0
      let cursor = from
      for (const kind of line) {
        const w = sizes[kind]
        const v = cursor + side * (w / 2)
        cursor += side * (w + slack)
        const u = kind === 'barrier' ? span(-0.05, 0.05) : span(-0.22, 0.22)
        if (kind === 'barrier') barriers.push({ u, v, turn: span(-0.05, 0.05) })
        else if (kind === 'pile') piles.push({ u, v })
        else if (kind === 'column') columns.push({ u, v })
        else if (kind === 'bin') bins.push({ u, v, line: true, tipped: rand() < 0.75 })
        else drums.push({ u, v, line: true, tipped: rand() < 0.3 })
      }
    }
    if (!piles.length && !columns.length) {
      // Always at least one fire: swap a loose piece, or stand a stack on the kerb.
      const loose = bins.find((b) => b.line)
      if (loose) {
        bins.splice(bins.indexOf(loose), 1)
        columns.push({ u: loose.u, v: loose.v })
      } else columns.push({ u: span(-0.2, 0.2), v: (rand() < 0.5 ? -1 : 1) * (W / 2 + 0.75) })
    }
    zone.gap = { x: wx(0, gapAt), z: wz(0, gapAt), width: gapWidth }

    // --- loose debris away from the line ------------------------------------------------------
    const scatterU = () => (rand() < 0.62 ? -span(1.9, 13) : span(1.9, 7))
    for (let i = 0, n = 8 + Math.floor(rand() * 7); i < n; i++)
      rocks.push({ u: scatterU(), v: span(-W / 2 + 0.4, W / 2 - 0.4), r: span(0.16, 0.3), solid: true })
    for (let i = 0; i < 22; i++) rocks.push({ u: span(-15, 9), v: span(-W / 2, W / 2), r: span(0.04, 0.1), solid: false })
    for (let i = 0, n = 14 + Math.floor(rand() * 10); i < n; i++) bricks.push({ u: span(-14, 8), v: span(-W / 2, W / 2) })
    for (let i = 0, n = 1 + Math.floor(rand() * 2); i < n; i++)
      bins.push({ u: (rand() < 0.5 ? -1 : 1) * span(2.6, 9), v: span(-W / 2 + 0.6, W / 2 - 0.6), tipped: true })
    for (let i = 0, n = 1 + Math.floor(rand() * 2); i < n; i++)
      drums.push({ u: (rand() < 0.5 ? -1 : 1) * span(2.4, 8), v: span(-W / 2 + 0.5, W / 2 - 0.5), tipped: rand() < 0.6 })

    // --- meshes ---------------------------------------------------------------------------------
    const instanced = (g, m, count, shadow = true) => {
      const mesh = new THREE.InstancedMesh(g, m, Math.max(1, count))
      mesh.count = count
      mesh.boundingSphere = sphere
      mesh.castShadow = shadow
      mesh.receiveShadow = shadow
      if (count) group.add(mesh)
      return mesh
    }
    // Tyres. A pile is six tyres, a column four.
    const tyreList = []
    for (const p of piles) {
      const turn = span(0, 6.28)
      for (let i = 0; i < 3; i++) tyreList.push([p, 0.36 * Math.cos(turn + i * 2.094), 0.115, 0.36 * Math.sin(turn + i * 2.094), span(-0.05, 0.05), span(-0.05, 0.05)])
      for (let i = 0; i < 2; i++) tyreList.push([p, 0.19 * Math.cos(turn + 1 + i * 3.14), 0.34, 0.19 * Math.sin(turn + 1 + i * 3.14), span(-0.22, 0.22), span(-0.22, 0.22)])
      tyreList.push([p, span(-0.06, 0.06), 0.57, span(-0.06, 0.06), span(-0.3, 0.3), span(-0.3, 0.3)])
      add('tyres', p.u, p.v, 0.75, true)
      fires.push({ x: wx(p.u, p.v), z: wz(p.u, p.v), size: 1 })
    }
    for (const p of columns) {
      for (let i = 0; i < 4; i++) tyreList.push([p, span(-0.04, 0.04), 0.115 + i * 0.225, span(-0.04, 0.04), span(-0.06, 0.06) * i, span(-0.06, 0.06) * i])
      add('tyres', p.u, p.v, 0.45, true)
      fires.push({ x: wx(p.u, p.v), z: wz(p.u, p.v), size: 0.68 })
    }
    const tyres = instanced(geo.tyre, mat.tyre, tyreList.length)
    tyreList.forEach(([p, dx, dy, dz, tx, tz], i) => place(tyres, i, wx(p.u, p.v) + dx, y + dy, wz(p.u, p.v) + dz, tx, span(0, 6.28), tz, 1))
    const barrierMesh = instanced(geo.barrier, mat.barrier, barriers.length)
    barriers.forEach((b, i) => {
      place(barrierMesh, i, wx(b.u, b.v), y, wz(b.u, b.v), 0, yaw + b.turn, 0, 1)
      // Three circles cover the 2 m length.
      for (const k of [-0.66, 0, 0.66]) add('barrier', b.u + k * Math.sin(b.turn), b.v + k * Math.cos(b.turn), 0.42, true)
    })
    const rockMesh = instanced(geo.rock, mat.rock, rocks.length)
    rocks.forEach((r, i) => {
      const pose = [wx(r.u, r.v), y + r.r * 0.55, wz(r.u, r.v), span(0, 6.28), span(0, 6.28), span(0, 6.28), r.r]
      place(rockMesh, i, ...pose)
      const grey = span(0.3, 0.55)
      rockMesh.setColorAt(i, colour.setRGB(grey * 1.05, grey, grey * 0.94))
      if (r.solid) add('rock', r.u, r.v, r.r, false, { mesh: rockMesh, i, pose, rest: r.r * 0.55 })
    })
    const brickMesh = instanced(geo.brick, mat.brick, bricks.length)
    bricks.forEach((b, i) => {
      place(brickMesh, i, wx(b.u, b.v), y + 0.04, wz(b.u, b.v), 0, span(0, 6.28), rand() < 0.2 ? 1.57 : 0, span(0.85, 1.1))
      brickMesh.setColorAt(i, colour.setHex(pick([0x9a4a33, 0x8b3f2b, 0xa6573c, 0x7d6a5d, 0xb06a4a])))
    })
    const drumMesh = instanced(geo.drum, mat.drum, drums.length)
    drums.forEach((d, i) => {
      const pose = d.tipped
        ? [wx(d.u, d.v), y + 0.3, wz(d.u, d.v), 0, span(0, 6.28), Math.PI / 2, 1]
        : [wx(d.u, d.v), y + 0.44, wz(d.u, d.v), 0, span(0, 6.28), 0, 1]
      place(drumMesh, i, ...pose)
      drumMesh.setColorAt(i, colour.setHex(pick(drumPaint)))
      add('drum', d.u, d.v, 0.32, false, { mesh: drumMesh, i, pose, rest: 0.3 })
    })
    const binMesh = instanced(geo.bin, mat.bin, bins.length)
    bins.forEach((b, i) => {
      const pose = b.tipped
        ? [wx(b.u, b.v), y + 0.27, wz(b.u, b.v), Math.PI / 2, yaw + span(-0.7, 0.7), 0, 1]
        : [wx(b.u, b.v), y + 0.46, wz(b.u, b.v), 0, yaw + span(-0.4, 0.4), 0, 1]
      place(binMesh, i, ...pose)
      binMesh.setColorAt(i, colour.setHex(pick(binPaint)))
      add('bin', b.u, b.v, 0.45, false, { mesh: binMesh, i, pose, rest: 0.28 })
    })

    // --- crowd ----------------------------------------------------------------------------------
    const n = Math.min(60, 32 + Math.floor(rand() * 18) + Math.floor(W))
    zone.crowd = n
    const crowd = {
      n,
      x: new Float32Array(n),
      z: new Float32Array(n),
      hx: new Float32Array(n),
      hz: new Float32Array(n),
      yaw: new Float32Array(n),
      homeYaw: new Float32Array(n),
      scale: new Float32Array(n),
      holder: new Int16Array(n).fill(-1),
      settled: true,
      // Knock-downs. down: seconds since hit (0 standing), up: when they rise (Infinity: never),
      // lift/vy: height and climb in flight, tvx/tvz: thrown velocity, tip: 0 upright to pi/2 flat,
      // fall/roll: which way the body lies, rest: 1 once still, over: last time a car rolled over.
      down: new Float32Array(n), up: new Float32Array(n), lift: new Float32Array(n), vy: new Float32Array(n),
      tvx: new Float32Array(n), tvz: new Float32Array(n), tip: new Float32Array(n), fall: new Float32Array(n),
      roll: new Float32Array(n), rest: new Uint8Array(n), over: new Float32Array(n), speed: new Float32Array(n),
      // A startled person freezes for `react` seconds before they run; alarm counts the time so far.
      react: new Float32Array(n), alarm: new Float32Array(n),
      anim: null,
    }
    const fate = rng(Math.imul(seed | 0, 40503) ^ 0x5bd1e995)
    for (let i = 0; i < n; i++) crowd.react[i] = 0.3 + fate() * 0.6
    const anim = new Float32Array(n * 4),
      shirt = new Float32Array(n * 3),
      legs = new Float32Array(n * 3),
      skin = new Float32Array(n * 3)
    const holders = []
    for (let i = 0; i < n; i++) {
      let u, v
      for (let tries = 0; tries < 40; tries++) {
        if (i < n * 0.42) {
          // Behind the barricade, leaving the lane behind the gap open.
          u = span(2.4, 9.5)
          v = span(-W / 2 + 0.3, W / 2 - 0.3)
          if (Math.abs(v - gapAt) < 2.1) continue
        } else {
          u = span(-14, 13)
          v = (i & 1 ? 1 : -1) * (W / 2 + span(0.7, 2.7))
        }
        let ok = true
        for (let j = 0; j < i && ok; j++) ok = Math.hypot(wx(u, v) - crowd.hx[j], wz(u, v) - crowd.hz[j]) > 0.62
        for (const f of fires) if (Math.hypot(wx(u, v) - f.x, wz(u, v) - f.z) < FIRE_CLEAR + 0.4) ok = false
        if (ok) break
      }
      crowd.x[i] = crowd.hx[i] = wx(u, v)
      crowd.z[i] = crowd.hz[i] = wz(u, v)
      // Face the barricade, with some variety.
      const tx = wx(span(-2, 1), span(-W / 3, W / 3)) - crowd.hx[i],
        tz = wz(span(-2, 1), span(-W / 3, W / 3)) - crowd.hz[i]
      crowd.yaw[i] = crowd.homeYaw[i] = Math.atan2(-tx, -tz)
      crowd.scale[i] = span(0.93, 1.07)
      const holds = rand() < 0.26
      if (holds) {
        crowd.holder[i] = holders.length
        holders.push(i)
      }
      anim.set([rand(), holds ? 0 : rand() < 0.7 ? span(0.45, 1) : 0, span(0.5, 1.1), holds ? 1 : 0], i * 4)
      colour.setHex(pick(shirts)).toArray(shirt, i * 3)
      colour.setHex(pick(trousers)).toArray(legs, i * 3)
      colour.setHex(pick(skins)).toArray(skin, i * 3)
    }
    const figureGeo = geo.figure.clone()
    figureGeo.setAttribute('aAnim', (crowd.anim = new THREE.InstancedBufferAttribute(anim, 4)))
    crowd.still = anim.slice() // each figure's own arm swing and bob, put back when they get up
    figureGeo.setAttribute('aShirt', new THREE.InstancedBufferAttribute(shirt, 3))
    figureGeo.setAttribute('aLegs', new THREE.InstancedBufferAttribute(legs, 3))
    figureGeo.setAttribute('aSkin', new THREE.InstancedBufferAttribute(skin, 3))
    // The whole crowd's places are kept in one mesh that is never drawn. One mesh for each build is, holding only
    // the people who have it: every protester used to be sent all the builds, and two bodies in three were folded away.
    const figures = new THREE.InstancedMesh(figureGeo, mat.figure, Math.max(1, n))
    const runs = geo.figure.userData.runs ?? [null]
    const bodies = runs.map((run, k) => {
      const who = []
      for (let i = 0; i < n; i++) if (Math.floor(((anim[i * 4] * 7.31) % 1) * runs.length) === k) who.push(i)
      const g = new THREE.BufferGeometry()
      for (const [name, a] of Object.entries(figureGeo.attributes)) {
        if (!a.isInstancedBufferAttribute) { g.setAttribute(name, a); continue }
        const own = new Float32Array(who.length * a.itemSize)
        who.forEach((i, j) => own.set(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize), j * a.itemSize))
        g.setAttribute(name, new THREE.InstancedBufferAttribute(own, a.itemSize))
      }
      g.setIndex(run ? new THREE.BufferAttribute(figureGeo.index.array.slice(run[0], run[0] + run[1]), 1) : figureGeo.index)
      const mesh = instanced(g, mat.figure, who.length, false)
      mesh.name = 'unrest-figure'
      return { mesh, who }
    })
    const placardGeo = geo.placard.clone()
    const hold = new Float32Array(holders.length * 4),
      cell = new Float32Array(holders.length * 2)
    const causeCells = cause && CAUSE_PLACARDS[cause] ? CAUSE_PLACARDS[cause] : null
    holders.forEach((f, i) => {
      hold.set(anim.subarray(f * 4, f * 4 + 4), i * 4)
      const raw = Math.floor(rand() * 8)
      const c = causeCells ? causeCells[raw % causeCells.length] : raw
      cell.set([(c % 4) * 0.25, Math.floor(c / 4) * 0.5], i * 2)
    })
    placardGeo.setAttribute('aAnim', new THREE.InstancedBufferAttribute(hold, 4))
    placardGeo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2))
    const placards = instanced(placardGeo, mat.placard, holders.length, false)
    // Scorch marks and the blob shadow under each figure share one decal mesh.
    const marks = fires.map((f) => [f.x, f.z, 1.5 + f.size * 1.1])
    for (let i = 0; i < 5; i++) marks.push([wx(span(-12, 8), span(-W / 2, W / 2)), wz(span(-12, 8), span(-W / 2, W / 2)), span(0.5, 1.3)])
    const decals = instanced(geo.decal, mat.decal, marks.length + n, false)
    decals.renderOrder = 1
    marks.forEach(([mx, mz, r], i) => place(decals, i, mx, y + 0.035 + i * 0.001, mz, 0, span(0, 6.28), 0, r, 1, r * span(0.75, 1)))
    const pose = (i) => {
      const s = crowd.scale[i]
      if (crowd.down[i] > 0) {
        // Tipped over about the feet towards `fall`, head first along the throw, a little twisted.
        const tip = crowd.tip[i], flat = Math.sin(Math.min(tip, Math.PI / 2))
        q.setFromAxisAngle(axis.set(0, 1, 0), crowd.fall[i]).multiply(q2.setFromEuler(e.set(tip, 0, crowd.roll[i] * flat, 'XYZ')))
        m4.compose(v3.set(crowd.x[i], y + crowd.lift[i] + 0.13 * flat, crowd.z[i]), q, s3.set(s, s, s))
        figures.setMatrixAt(i, m4)
        if (crowd.holder[i] >= 0) placards.setMatrixAt(crowd.holder[i], m4)
        const along = 0.85 * flat
        m4.compose(
          v3.set(crowd.x[i] + Math.sin(crowd.fall[i]) * along, y + 0.03, crowd.z[i] + Math.cos(crowd.fall[i]) * along),
          q.setFromAxisAngle(axis.set(0, 1, 0), crowd.fall[i]),
          s3.set(0.42, 1, 0.42 + 0.62 * flat),
        )
        decals.setMatrixAt(marks.length + i, m4)
        return
      }
      m4.compose(v3.set(crowd.x[i], y, crowd.z[i]), q.setFromAxisAngle(axis.set(0, 1, 0), crowd.yaw[i]), s3.set(s, s, s))
      figures.setMatrixAt(i, m4)
      if (crowd.holder[i] >= 0) placards.setMatrixAt(crowd.holder[i], m4)
      m4.compose(v3.set(crowd.x[i], y + 0.03, crowd.z[i]), q.identity(), s3.set(0.42, 1, 0.42))
      decals.setMatrixAt(marks.length + i, m4)
    }
    for (let i = 0; i < n; i++) pose(i)
    dress({ bodies, figures, crowd })

    // --- fire and smoke ---------------------------------------------------------------------------
    const particles = (list, material, order) => {
      const g = new THREE.InstancedBufferGeometry()
      g.index = geo.quad.index
      g.setAttribute('position', geo.quad.attributes.position)
      g.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.slice(0, 3))), 3))
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.slice(3))), 4))
      g.instanceCount = list.length
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y + 45, z), radius + 130)
      const mesh = new THREE.Mesh(g, material)
      mesh.renderOrder = order
      group.add(mesh)
      return mesh
    }
    const flameList = [],
      smokeList = []
    const smokeEach = Math.max(12, Math.min(44, Math.floor(150 / fires.length)))
    for (const f of fires) {
      const top = f.size > 0.9 ? 0.55 : 0.8
      for (let i = 0, k = Math.round(13 * f.size); i < k; i++) flameList.push([f.x, y + top, f.z, rand(), span(0.55, 0.95), f.size * span(0.85, 1.2), 0])
      for (let i = 0; i < 5; i++) flameList.push([f.x, y + top, f.z, rand(), span(1.6, 3), 1, 1])
      for (let i = 0, k = Math.round(smokeEach * (0.5 + f.size / 2)); i < k; i++)
        smokeList.push([f.x, y + top + 0.5, f.z, (i + rand()) / k, span(10, 14), f.size * span(0.8, 1.15), 0])
    }
    const smoke = particles(smokeList, mat.smoke, 2)
    const flames = particles(flameList, mat.flame, 3)

    scene.add(group)
    zones.push(zone)
    // The two largest fires, far apart, carry the lights.
    const lit = [...fires].sort((a, b) => b.size - a.size)
    const spots = lit.length > 1 ? [lit[0], lit.slice(1).sort((a, b) => Math.hypot(b.x - lit[0].x, b.z - lit[0].z) - Math.hypot(a.x - lit[0].x, a.z - lit[0].z))[0]] : lit
    store.set(id, { zone, group, y, W, fx, fz, rx, rz, gapAt, mine, crowd, pose, fate, fires, spots, figures, bodies, placards, decals, marks, solidarity: 0, solidarityUsed: false, hostile: false, busted: false, disperse: 0, meshes: { tyres, barrierMesh, rockMesh, brickMesh, drumMesh, binMesh, smoke, flames }, own: [figureGeo, ...bodies.map((b) => b.mesh.geometry), placardGeo, smoke.geometry, flames.geometry] })
    syncLights()
    return id
  }

  function syncLights() {
    const want = Math.min(MAX_LIGHTS, zones.length * 2)
    while (lights.length < want) {
      const l = new THREE.PointLight(0xff7a2a, 0, lightRange, 2)
      l.name = 'unrest-fire'
      l.visible = false
      l.userData.zone = 0
      lights.push(l)
      scene.add(l)
    }
    while (lights.length > want) {
      const l = lights.pop()
      scene.remove(l)
      l.dispose()
    }
  }

  function remove(id) {
    const s = store.get(id)
    if (!s) return false
    scene.remove(s.group)
    for (const mesh of [s.figures, ...s.bodies.map((b) => b.mesh), s.placards, s.decals, ...Object.values(s.meshes)]) mesh.dispose?.()
    for (const g of s.own) g.dispose()
    store.delete(id)
    zones.splice(zones.indexOf(s.zone), 1)
    for (let i = obstacles.length - 1; i >= 0; i--) if (obstacles[i].zone === id) obstacles.splice(i, 1)
    syncLights()
    return true
  }
  function clear() {
    for (const id of [...store.keys()]) remove(id)
  }

  function hit(id, vx = 0, vz = 0) {
    const at = obstacles.findIndex((o) => o.id === id)
    if (at < 0 || obstacles[at].fixed) return false
    const o = obstacles[at]
    const s = store.get(o.zone)
    const rec = s.mine.find((r) => r.o === o)
    obstacles.splice(at, 1)
    const speed = Math.hypot(vx, vz)
    const r = rng(id * 7919 + 13)
    const spread = (r() - 0.5) * 0.7,
      keep = 0.55 + r() * 0.4
    const [px, py, pz, ex, ey, ez, sc] = rec.visual.pose
    rec.state = {
      x: px, y: py, z: pz,
      vx: (vx * Math.cos(spread) - vz * Math.sin(spread)) * keep,
      vz: (vx * Math.sin(spread) + vz * Math.cos(spread)) * keep,
      vy: Math.min(7, 1.4 + speed * 0.13) * (0.7 + r() * 0.6),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(ex, ey, ez, 'YXZ')),
      axis: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.5, r() - 0.5).normalize(),
      spin: Math.min(16, 2 + speed * 0.5) * (0.6 + r() * 0.8),
      scale: sc, rest: s.y + rec.visual.rest, still: 0, fade: 1,
    }
    return true
  }

  function tumble(s, dt) {
    let live = false
    for (const rec of s.mine) {
      const d = rec.state
      if (!d || d.fade <= 0) continue
      live = true
      d.vy -= 9.81 * dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.z += d.vz * dt
      if (d.y <= d.rest) {
        d.y = d.rest
        if (d.vy < -1.2) {
          d.vy *= -0.36
          d.vx *= 0.72
          d.vz *= 0.72
          d.spin *= 0.7
        } else {
          d.vy = 0
          const k = Math.exp(-3.2 * dt)
          d.vx *= k
          d.vz *= k
          d.spin *= Math.exp(-4.5 * dt)
        }
      }
      d.q.premultiply(q2.setFromAxisAngle(d.axis, d.spin * dt))
      if (d.y <= d.rest && Math.hypot(d.vx, d.vz) < 0.2) {
        d.still += dt
        if (d.still > 5) d.fade = Math.max(0, d.fade - dt / 1.2)
      }
      const k = d.scale * d.fade
      m4.compose(v3.set(d.x, d.y, d.z), d.q, s3.set(k, k, k))
      rec.visual.mesh.setMatrixAt(rec.visual.i, m4)
      rec.visual.mesh.instanceMatrix.needsUpdate = true
    }
    return live
  }

  // Move every figure out of the way of the cars. The last step is a hard projection, so no figure
  // is ever left inside a car's clearance circle, whatever the cars do.
  // A striking car faster than a walk: people in its way are hit, not moved.
  const striking = (car) => car.strikes && Math.hypot(car.vx, car.vz) > HIT_SPEED

  function knock(s, i, car, by, speed) {
    const c = s.crowd,
      r = s.fate
    const dx = car.vx / speed,
      dz = car.vz / speed
    // Thrown ahead of the bumper, off to the side they stood on.
    const lat = (c.z[i] - car.z) * dx - (c.x[i] - car.x) * dz
    const turn = (r() - 0.5) * 0.5 + Math.sign(lat || 1) * (0.15 + 0.2 * r())
    const keep = (0.55 + 0.3 * r()) * speed
    c.tvx[i] = (dx * Math.cos(turn) - dz * Math.sin(turn)) * keep
    c.tvz[i] = (dx * Math.sin(turn) + dz * Math.cos(turn)) * keep
    c.vy[i] = Math.min(6.5, 1 + speed * 0.19) * (0.7 + 0.5 * r())
    c.lift[i] = 0.04
    c.tip[i] = 0
    c.fall[i] = Math.atan2(c.tvx[i], c.tvz[i]) + (r() - 0.5) * 0.9
    c.roll[i] = (r() - 0.5) * 0.8
    c.down[i] = 1e-3
    c.rest[i] = 0
    c.over[i] = 0
    c.speed[i] = speed
    c.up[i] = speed >= STAY ? Infinity : 5 + 5 * r()
    // Arms stop pumping and the body stops bobbing.
    c.anim.array[i * 4 + 1] = 0
    c.anim.array[i * 4 + 2] = 0
    c.anim.needsUpdate = true
    stillPlacard(s, i, 0)
    if (by === 0) s.hostile = true
    hits.push({ kind: 'hit', zone: s.zone.id, figure: i, by, x: c.x[i], y: s.y, z: c.z[i], vx: car.vx, vz: car.vz, speed, stays: speed >= STAY })
  }

  // Pass the crowd's places and moves on to the meshes that are drawn, when they have changed.
  function dress(s) {
    const places = s.figures.instanceMatrix, moves = s.crowd.anim
    if (s.placed === places.version && s.moved === moves.version) return
    s.placed = places.version; s.moved = moves.version
    for (const { mesh, who } of s.bodies) {
      const m = mesh.instanceMatrix, a = mesh.geometry.attributes.aAnim
      who.forEach((i, j) => {
        for (let k = 0; k < 16; k++) m.array[j * 16 + k] = places.array[i * 16 + k]
        for (let k = 0; k < 4; k++) a.array[j * 4 + k] = moves.array[i * 4 + k]
      })
      m.needsUpdate = a.needsUpdate = true
    }
  }
  // A placard carries its own copy of its holder's bob.
  function stillPlacard(s, i, bob) {
    const p = s.crowd.holder[i]
    if (!(p >= 0)) return
    const a = s.placards.geometry.attributes.aAnim
    a.setZ(p, bob)
    a.needsUpdate = true
  }
  // A knocked figure: in the air, sliding, lying still, or getting up. Returns whether it moved.
  function fallen(s, i, dt, cars) {
    const c = s.crowd
    c.down[i] += dt
    if (!c.rest[i]) {
      c.vy[i] -= 9.81 * dt
      c.lift[i] += c.vy[i] * dt
      c.x[i] += c.tvx[i] * dt
      c.z[i] += c.tvz[i] * dt
      c.tip[i] = Math.min(Math.PI / 2, c.tip[i] + dt * (4.5 + c.speed[i] * 0.35))
      if (c.lift[i] <= 0) {
        c.lift[i] = 0
        if (c.vy[i] < -2.2) {
          c.vy[i] *= -0.28
          c.tvx[i] *= 0.7
          c.tvz[i] *= 0.7
        } else {
          c.vy[i] = 0
          const v = Math.hypot(c.tvx[i], c.tvz[i]),
            k = v > 1e-6 ? Math.max(0, v - 7 * dt) / v : 0
          c.tvx[i] *= k
          c.tvz[i] *= k
          if (v * k < 0.05 && c.tip[i] >= Math.PI / 2 - 1e-3) {
            c.rest[i] = 1
            hits.push({ kind: 'rest', zone: s.zone.id, figure: i, x: c.x[i] + Math.sin(c.fall[i]) * 0.75, y: s.y, z: c.z[i] + Math.cos(c.fall[i]) * 0.75, h: c.fall[i], speed: c.speed[i], stays: c.up[i] === Infinity })
          }
        }
      }
      s.pose(i)
      return true
    }
    if (c.down[i] > c.up[i]) {
      // Back on their feet, arms up again.
      c.down[i] = c.tip[i] = c.lift[i] = c.rest[i] = c.alarm[i] = 0
      for (const k of [1, 2]) c.anim.array[i * 4 + k] = c.still[i * 4 + k]
      c.anim.needsUpdate = true
      stillPlacard(s, i, c.still[i * 4 + 2])
      s.pose(i)
      return true
    }
    // Lying still. A striking car that rolls over the body is felt in that car.
    const bx = c.x[i] + Math.sin(c.fall[i]) * 0.8,
      bz = c.z[i] + Math.cos(c.fall[i]) * 0.8
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k]
      if (!car.strikes || Math.hypot(car.vx, car.vz) < 1.5 || c.down[i] - c.over[i] < 0.9) continue
      if (Math.hypot(bx - car.x, bz - car.z) < car.r * 0.75) {
        c.over[i] = c.down[i]
        hits.push({ kind: 'over', zone: s.zone.id, figure: i, by: k, x: bx, y: s.y, z: bz, speed: Math.hypot(car.vx, car.vz) })
      }
    }
    return false
  }

  // The cars that could matter to anyone in this crowd this step, in their own order. A car notices and is
  // noticed only along the path it covers in LOOK seconds, so one further off than that from the furthest
  // person cannot, with 30 m to spare for how far people are moved within the step.
  const close = [], closeAt = []
  function closeCars(s, cars) {
    const c = s.crowd, zx = s.zone.x, zz = s.zone.z
    let reach = 0
    for (let i = 0; i < c.n; i++) {
      const dx = c.x[i] - zx, dz = c.z[i] - zz
      reach = Math.max(reach, dx * dx + dz * dz)
    }
    reach = Math.sqrt(reach) + CLEAR + 30
    close.length = closeAt.length = 0
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k], dx = car.x - zx, dz = car.z - zz
      const far = reach + car.r + Math.sqrt(car.vx * car.vx + car.vz * car.vz) * LOOK
      if (dx * dx + dz * dz > far * far) continue
      close.push(car)
      closeAt.push(k)
    }
  }

  function crowdStep(s, dt, all) {
    const c = s.crowd,
      fires = s.fires
    closeCars(s, all)
    const cars = close
    let dirty = false,
      away = false
    figure: for (let i = 0; i < c.n; i++) {
      if (c.down[i] > 0) {
        if (fallen(s, i, dt, all)) dirty = true
        if (c.down[i] > 0) {
          if (!c.rest[i] || c.up[i] !== Infinity) away = true
          continue
        }
      }
      let px = c.x[i],
        pz = c.z[i]
      const ox = px,
        oz = pz
      let dvx = 0,
        dvz = 0,
        threat = false
      for (const car of cars) {
        const R = car.r + CLEAR + EPS
        const ax = px - car.x,
          az = pz - car.z
        const speed = Math.hypot(car.vx, car.vz)
        if (speed > 0.5) {
          const dx = car.vx / speed,
            dz = car.vz / speed
          const along = ax * dx + az * dz,
            lat = az * dx - ax * dz
          // A car coming fast at a crowd facing the barricade is noticed late.
          const strikes = car.strikes && speed > HIT_SPEED
          if (along > -R - 1 && along < speed * (strikes ? NOTICE : LOOK) + R && Math.abs(lat) < R + 1) {
            threat = true
            // Then they freeze for a moment, and run no faster than a person can manage.
            if (strikes && c.alarm[i] < c.react[i]) continue
            const side = Math.abs(lat) > 0.03 ? Math.sign(lat) : i & 1 ? 1 : -1
            const arrive = Math.max((along - R) / speed, 0)
            const pace = Math.min(strikes ? DODGE : 7, (R + 0.9 - Math.abs(lat)) / Math.max(arrive * 0.7, 0.12))
            dvx += -dz * side * pace
            dvz += dx * side * pace
          }
        } else {
          const d = Math.hypot(ax, az)
          if (d < R + 0.8) {
            const k = d > 1e-4 ? 2.2 / d : 0
            dvx += d > 1e-4 ? ax * k : i & 1 ? 2.2 : -2.2
            dvz += az * k
            threat = true
          }
        }
      }
      c.alarm[i] = threat ? c.alarm[i] + dt : 0
      if (threat) {
        const v = Math.hypot(dvx, dvz)
        if (v > 7) {
          dvx *= 7 / v
          dvz *= 7 / v
        }
      } else {
        // Compute home target (shifted outward toward kerbs during Solidarity Hoot parting or heavy rain/hail dispersal).
        let tx = c.hx[i], tz = c.hz[i]
        if (s.solidarity > 0 || s.disperse > 0.01) {
          const dx0 = tx - s.zone.x, dz0 = tz - s.zone.z
          const v0 = dx0 * s.rx + dz0 * s.rz
          if (s.solidarity > 0) {
            const dv = v0 - s.gapAt
            if (Math.abs(dv) < 3.6) {
              const push = (3.6 - Math.abs(dv)) * (dv >= 0 ? 1 : -1)
              tx += s.rx * push
              tz += s.rz * push
            }
          }
          if (s.disperse > 0.01) {
            const side = v0 >= 0 ? 1 : -1
            const outV = side * (s.W * 0.5 + 3.2) - v0
            if (outV * side > 0) {
              const shift = outV * s.disperse
              tx += s.rx * shift
              tz += s.rz * shift
            }
          }
        }
        const hx = tx - px,
          hz = tz - pz,
          d = Math.hypot(hx, hz)
        if (d > 0.015) {
          const pace = Math.min(1.5, d * 2.2) / d
          dvx = hx * pace
          dvz = hz * pace
          if (Math.hypot(dvx, dvz) * dt > d) {
            dvx = hx / dt
            dvz = hz / dt
          }
        }
      }
      px += dvx * dt
      pz += dvz * dt
      for (const f of fires) {
        const d = Math.hypot(px - f.x, pz - f.z)
        if (d < FIRE_CLEAR && d > 1e-4) {
          px = f.x + ((px - f.x) / d) * FIRE_CLEAR
          pz = f.z + ((pz - f.z) / d) * FIRE_CLEAR
        }
      }
      // A striking car that reaches someone, over the stretch it covered this step, knocks them down.
      for (let k = 0; k < cars.length; k++) {
        const car = cars[k]
        if (!striking(car)) continue
        const speed = Math.hypot(car.vx, car.vz),
          dx = car.vx / speed,
          dz = car.vz / speed
        const ax = px - car.x,
          az = pz - car.z,
          along = ax * dx + az * dz,
          lat = az * dx - ax * dz
        const spine = car.r * 0.8,
          wide = car.r * 0.6 + 0.3
        const off = along < -spine - speed * dt ? along + spine + speed * dt : along > spine ? along - spine : 0
        if (off * off + lat * lat < wide * wide) {
          c.x[i] = px
          c.z[i] = pz
          knock(s, i, car, closeAt[k], speed)
          s.pose(i)
          dirty = away = true
          continue figure
        }
      }
      // Hard guarantee against every other car's circle and the stretch it covers next.
      for (let pass = 0; pass < 4; pass++) {
        let hitAny = false
        for (const car of cars) {
          if (striking(car)) continue
          const R = car.r + CLEAR + EPS
          const ax = px - car.x,
            az = pz - car.z
          const speed = Math.hypot(car.vx, car.vz)
          if (speed > 0.5) {
            const dx = car.vx / speed,
              dz = car.vz / speed
            const along = ax * dx + az * dz,
              lat = az * dx - ax * dz
            const length = speed * SWEEP
            const off = along < 0 ? along : along > length ? along - length : 0
            if (Math.abs(off) >= R) continue
            const need = Math.sqrt(R * R - off * off)
            if (Math.abs(lat) >= need) continue
            const side = Math.abs(lat) > 0.03 ? Math.sign(lat) : i & 1 ? 1 : -1
            px = car.x + dx * along - dz * side * need
            pz = car.z + dz * along + dx * side * need
            hitAny = true
          } else {
            const d = Math.hypot(ax, az)
            if (d >= R) continue
            const ux = d > 1e-4 ? ax / d : i & 1 ? 1 : -1,
              uz = d > 1e-4 ? az / d : 0
            px = car.x + ux * R
            pz = car.z + uz * R
            hitAny = true
          }
        }
        if (!hitAny) break
      }
      const free = (tx, tz, fire) => {
        for (const car of all) if (!striking(car) && Math.hypot(tx - car.x, tz - car.z) < car.r + CLEAR + EPS * 0.5) return false
        if (fire) for (const f of fires) if (Math.hypot(tx - f.x, tz - f.z) < FIRE_CLEAR - 0.05) return false
        return true
      }
      if (!free(px, pz, true)) {
        // Boxed in between cars, or pushed at a fire: take the nearest open spot.
        search: for (const fire of [true, false])
          for (let ring = 0.5; ring < 60; ring += 0.5)
            for (let k = 0; k < 16; k++) {
              const a = (k / 16) * Math.PI * 2 + i
              const tx = px + Math.cos(a) * ring,
                tz = pz + Math.sin(a) * ring
              if (free(tx, tz, fire)) {
                px = tx
                pz = tz
                break search
              }
            }
      }
      const mx = px - ox,
        mz = pz - oz,
        step = Math.hypot(mx, mz)
      let yaw = c.yaw[i]
      const target = step > 0.3 * dt && step > 1e-4 ? Math.atan2(-mx, -mz) : c.homeYaw[i]
      let turn = target - yaw
      turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2
      if (Math.abs(turn) > 0.002) yaw += turn * Math.min(1, dt * 9)
      if (step > 1e-5 || yaw !== c.yaw[i]) {
        c.x[i] = px
        c.z[i] = pz
        c.yaw[i] = yaw
        s.pose(i)
        dirty = true
      }
      if (Math.hypot(px - c.hx[i], pz - c.hz[i]) > 0.02) away = true
    }
    c.settled = !away
    if (dirty) {
      s.figures.instanceMatrix.needsUpdate = true
      s.placards.instanceMatrix.needsUpdate = true
      s.decals.instanceMatrix.needsUpdate = true
    }
  }

  const candidates = []
  function update(dt, { cars = [], night: dark = 0, wind: w, focus, rain = 0, hail = 0 } = {}) {
    dt = Math.max(0, Math.min(dt || 0, 0.1))
    time.value += dt
    night.value = Math.max(0, Math.min(1, dark))
    damp.value = Math.max(0, Math.min(1, (Number(rain) || 0) * 0.8 + (Number(hail) || 0) * 1.2))
    if (w) wind.value.set(w.x || 0, 0, w.z || 0)
    const heavyWet = rain > 0.6 || hail > 0.2
    candidates.length = 0
    for (const s of store.values()) {
      const zone = s.zone
      if (s.solidarity > 0) {
        s.solidarity = Math.max(0, s.solidarity - dt)
        s.crowd.settled = false
      }
      if (heavyWet) {
        const prev = s.disperse
        s.disperse = Math.min(1, s.disperse + dt * (hail > 0.2 ? 0.08 : 0.04))
        if (s.disperse !== prev) s.crowd.settled = false
        if (s.disperse >= 1) zone.dispersed = true
      } else if (s.disperse > 0) {
        s.disperse = Math.max(0, s.disperse - dt * 0.06)
        s.crowd.settled = false
      }
      const far = focus ? Math.hypot(focus.x - zone.x, focus.z - zone.z) : 0
      const m = s.meshes
      for (const b of s.bodies) b.mesh.visible = far < 380
      s.placards.visible = far < 380
      m.rockMesh.visible = m.brickMesh.visible = s.decals.visible = far < 600
      m.drumMesh.visible = m.binMesh.visible = far < 700
      let near = false
      for (const car of cars)
        if (Math.hypot(car.x - zone.x, car.z - zone.z) < zone.radius + 30 + Math.hypot(car.vx, car.vz) * LOOK) near = true
      if (near || !s.crowd.settled) crowdStep(s, dt, cars)
      tumble(s, dt)
      dress(s)
      for (const f of s.spots) candidates.push({ f, zone: zone.id, y: s.y, d: focus ? Math.hypot(focus.x - f.x, focus.z - f.z) : far })
    }
    // Fire lights: nearest fires to the camera win. All pooled lights switch together so the
    // renderer sees a constant light count.
    const on = night.value > 0.02
    const fireScale = 1 - 0.65 * damp.value
    candidates.sort((a, b) => a.d - b.d)
    lights.forEach((l, i) => {
      const c = candidates[i]
      l.visible = on
      if (!c || !on) {
        l.intensity = 0
        l.userData.zone = 0
        return
      }
      const t = time.value + i * 1.7
      l.position.set(c.f.x, c.y + 1.7, c.f.z)
      l.intensity = lightPower * fireScale * night.value * c.f.size * (0.8 + 0.14 * Math.sin(t * 13) + 0.1 * Math.sin(t * 29.3) + 0.06 * Math.sin(t * 47.1))
      l.userData.zone = c.zone
    })
  }

  // Double-hoot solidarity beside a peaceful line: protesters cheer and part the gap briefly.
  function solidarityHoot(x, z, { random = Math.random } = {}) {
    let best = null, bestD = Infinity
    for (const s of store.values()) {
      const d = Math.hypot(x - s.zone.x, z - s.zone.z)
      if (d < s.zone.radius + 35 && d < bestD) { bestD = d; best = s }
    }
    if (!best || best.hostile || best.solidarityUsed) return null
    best.solidarityUsed = true
    best.solidarity = 14
    best.crowd.settled = false
    best.zone.friendly = true
    if (best.zone.gap) best.zone.gap.width += 1.6
    return {
      ok: true,
      zoneId: best.zone.id,
      cause: best.zone.cause ?? 'service',
      hustle: 250,
      karma: 1,
      line: protestLine('cheer', random),
    }
  }

  // Fast charge straight through a barricade line: awards a BARRICADE BUST stunt callout, scatters
  // nearby loose debris, and reports tyre heat / damage / KSS alert for the host to apply.
  function checkBust(car) {
    if (!car) return null
    const vx = car.vx ?? 0, vz = car.vz ?? 0, speed = Math.hypot(vx, vz) || car.speed || 0
    if (speed < 12) return null
    for (const s of store.values()) {
      if (s.busted) continue
      const dx = car.x - s.zone.x, dz = car.z - s.zone.z
      if (dx * dx + dz * dz > (s.zone.radius + 4) ** 2) continue
      const u = dx * s.fx + dz * s.fz, v = dx * s.rx + dz * s.rz
      if (Math.abs(u) < 2.4 && Math.abs(v) < s.W * 0.5 + 0.6) {
        s.busted = s.zone.busted = true
        let knocked = 0
        for (const rec of s.mine) {
          if (rec.o.fixed) continue
          if (Math.hypot(rec.o.x - car.x, rec.o.z - car.z) < 3.4) {
            if (hit(rec.o.id, vx * 1.1, vz * 1.1)) knocked++
          }
        }
        return {
          ok: true,
          zoneId: s.zone.id,
          callout: 'BARRICADE BUST!',
          trick: 'barricade-bust',
          hustle: 450,
          tyreHeat: 0.35,
          damage: 0.04,
          sparks: true,
          heatAlert: true,
          knocked,
          x: car.x,
          z: car.z,
        }
      }
    }
    return null
  }

  function heat(x, z) {
    let best = 0
    for (const s of store.values())
      for (const f of s.fires) {
        const d = Math.hypot(x - f.x, z - f.z)
        const k = Math.max(0, Math.min(1, 1 - (d - 1.2) / 11)) * (0.6 + 0.4 * f.size)
        if (k > best) best = k
      }
    return best * best * (3 - 2 * best)
  }

  function dispose() {
    gone = true
    clear()
    for (const g of Object.values(geo)) g.dispose()
    for (const m of Object.values(mat)) m.dispose()
    board?.dispose()
  }

  return {
    spawn,
    remove,
    clear,
    update,
    hit,
    heat,
    solidarityHoot,
    checkBust,
    dispose,
    obstacles,
    zones,
    words,
    hits,
    // Positions of one zone's figures, for tests and for crowd audio placement.
    figures(id) {
      const c = store.get(id)?.crowd
      return c ? Array.from({ length: c.n }, (_, i) => ({ x: c.x[i], z: c.z[i], homeX: c.hx[i], homeZ: c.hz[i], down: c.down[i] > 0 })) : []
    },
    stats() {
      let drawCalls = 0,
        figures = 0
      for (const s of store.values()) {
        drawCalls += s.group.children.filter((m) => m.visible && (m.isInstancedMesh ? m.count > 0 : true)).length
        figures += s.crowd.n
      }
      return { zones: zones.length, drawCalls, figures, lights: lights.filter((l) => l.intensity > 0).length }
    },
  }
}
