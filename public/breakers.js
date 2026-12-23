// Drops: roadside structures a car can knock down across the street behind it, onto whoever follows.
// A scaffold tower at a building site, a billboard on its steel leg, a tyre fitter's stack of used
// tyres, and a water tank on its stand. Drive into one's foot fast enough and it comes down across
// the carriageway; the pieces bounce and roll, and a KSS unit they reach is caught.
//
//   planDrops(tile, city, { clear, max })  where a tile's drops stand: [{ key, kind, name, x, y, z,
//                     h (heading it falls towards), side, e, at }]. On the verge of straight primary
//                     to residential streets, clear of every carriageway, building, water and anything
//                     clear(x, z, r) says is in the way (mapped walls, gates, street furniture). The key
//                     is the tile id, the edge's number in the pack and the kind, so it is the same
//                     every time the tile streams in.
//   createBreakers({ scene, low, clear, load, base })  ->
//     add(tile, city) / remove(tile)
//     collide(car, radius)  keeps a car (x, z, y, vx, vz) out of the standing drops' feet and knocks
//                     a drop down when hit hard enough; returns [{ kind, speed, broke, key }]
//     knock(key, { vx, vz })  bring one down by its key (the host, tests)
//     inject(spec, city)    one drop from a spec, outside any tile (tests, tools)
//     update(dt, { car, units, chase, night, time })  moves the falling pieces. Returns
//                     { caught: [unit, ...], drops: [{ key, kind, name, x, z, radius, phase }],
//                       player: true when a piece reached the player's car }.
//                     units: anything with car { x, z, y } (roam.js units); each is caught once per drop.
//                     phase 'start' when it begins to fall, 'impact' when it hits the street (for the
//                     camera shake, the crash sound and walkers.scare()).
//     list(x, z, reach)     standing drops near a point: [{ key, kind, name, x, z, h }] (map icons)
//   A billboard's poster shows a sponsor's advert where adslots.js has one running (place
//   'billboard'), and its views are counted while it stands; otherwise one of the invented ads.
//     down                  the keys of drops brought down this session (they stay down)
//     ready, counts, dispose
//
// In-game names are our own: "Scaffold drop", "Billboard drop", "Tyre drop", "Tank drop".
// The pieces come from tools/breaker_assets.py (public/assets/breaker-props.*). Nobody is hurt: a
// caught unit is wrecked like a crashed car, and there is no fire.
import * as THREE from './three.module.min.js'
import { along, flags as F, wrap } from './roam.js'
import { readUnits } from './units3d.js'
import { adSlots, paidShader } from './adslots.js'

const { abs, min, max, hypot, sin, cos, atan2, sqrt, PI, floor } = Math
export const NAMES = { scaffold: 'Scaffold drop', billboard: 'Billboard drop', tyres: 'Tyre drop', tank: 'Tank drop' }
export const KINDS = Object.keys(NAMES)
// Speed (m/s) at the foot that brings each down; slower, it stops the car like a post.
export const GIVE = { scaffold: 6, billboard: 8, tyres: 3, tank: 6 }
const G = 9.81
// Each piece's shape for the falling (the game's axes, its own origin): a box (half extents, centre)
// or a cylinder (radius, half length, axis). Checked against the pack in tests/breakers.test.mjs.
export const SHAPES = {
  'scaf-lift': { box: [1.06, 1.09, 0.72], c: [0, 1.09, 0], mass: 60 },
  // The leg's base plate and ladder cage hold it a little off the ground when it lies.
  'bb-leg': { box: [0.5, 3.63, 0.5], c: [0, 3.63, 0], mass: 400 },
  'bb-board': { box: [3.56, 1.75, 0.3], c: [0, 1.72, 0], mass: 500 },
  tyre: { cyl: [0.322, 0.105], axis: 'x', c: [0, 0, 0], mass: 9 },
  'tyre-sign': { box: [0.43, 0.53, 0.24], c: [0, 0.53, 0], mass: 8 },
  'tank-stand': { box: [0.9, 1.52, 0.9], c: [0, 1.52, 0], mass: 120 },
  tank: { cyl: [0.95, 1.05], axis: 'y', c: [0, 0, 0], mass: 300 },
}
// How each kind is laid out, in its own frame: x along the street, y up, −z towards the street.
// foot: circles [x, z, r] a car hits; off: metres from the carriageway's edge to the foot's middle;
// reach: how far across the street it falls; hinge: the street-side edge of the foot (−z).
export const LAYOUT = {
  scaffold: {
    pieces: [...Array(12)].map((_, i) => ({ name: 'scaf-lift', at: [((i % 3) - 1) * 2.04, floor(i / 3) * 2.04, 0], turn: 0 })),
    foot: [[-2.04, 0, 0.9], [0, 0, 0.9], [2.04, 0, 0.9]], off: 2.0, reach: 8.2, hinge: -0.72, half: 3.2, height: 8.2,
  },
  billboard: {
    pieces: [{ name: 'bb-leg', at: [0, 0, 0], turn: 0 }, { name: 'bb-board', at: [0, 7.3, 0], turn: 0 }],
    foot: [[0, 0, 0.45]], off: 2.2, reach: 10.8, hinge: -0.35, half: 3.6, height: 10.8,
  },
  tyres: {
    pieces: [
      ...[...Array(20)].map((_, i) => {
        const col = i % 4, row = floor(i / 4)
        return { name: 'tyre', at: [(col - 1.5) * 0.72 + (row % 2) * 0.04, 0.105 + row * 0.21, (col % 2) * 0.08], turn: 0, flat: true }
      }),
      { name: 'tyre-sign', at: [0.2, 0, -1.0], turn: 0 },
    ],
    foot: [[-1.08, 0, 0.42], [-0.36, 0, 0.42], [0.36, 0, 0.42], [1.08, 0, 0.42]], off: 2.0, reach: 9, hinge: -0.4, half: 1.6, height: 1.2,
  },
  tank: {
    pieces: [{ name: 'tank-stand', at: [0, 0, 0], turn: 0 }, { name: 'tank', at: [0, 3.04 + 1.07, 0], turn: 0 }],
    foot: [[0, 0, 1.0]], off: 2.3, reach: 9, hinge: -0.9, half: 1.2, height: 5.2,
  },
}
// Which kinds suit which streets (road kinds as osm_tiles.py: 2 primary ... 6 residential).
const SUITS = { 2: ['billboard', 'scaffold'], 3: ['billboard', 'scaffold'], 4: ['scaffold', 'tyres', 'billboard'], 5: ['tyres', 'tank'], 6: ['tyres', 'tank', 'scaffold'] }

const hash = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}
const frac = (x) => x - floor(x)

// ---- where they stand ------------------------------------------------------------------------
export function planDrops(tile, city, { clear = null, max: most = 2, spacing = 120 } = {}) {
  const out = [], cand = []
  tile.edges.forEach((e, k) => {
    if (!(e.kind >= 2 && e.kind <= 6) || e.lift || e.flags & (F.tunnel | F.bridge | F.link | F.roundabout | F.unpaved) || e.len < 80) return
    cand.push({ e, k, h: hash(tile.id + ':' + k) })
  })
  cand.sort((a, b) => a.h - b.h)
  const at = {}
  for (const c of cand) {
    if (out.length >= most) break
    const suits = SUITS[c.e.kind], kind = suits[floor(frac(c.h * 9.7) * suits.length)], L = LAYOUT[kind]
    // Wide streets only take what reaches well across them.
    if (c.e.width > L.reach * 1.5) continue
    for (let t = 0; t < 4; t++) {
      const d = 30 + frac(c.h * 13.1 + t * 0.381) * (c.e.len - 60)
      along(c.e, d, at)
      const x0 = at.x, z0 = at.z, h = at.h
      // A straight run: the street keeps its line past both ends of the drop.
      const h0 = along(c.e, max(0, d - L.half - 6)).h, h1 = along(c.e, min(c.e.len, d + L.half + 6)).h
      if (abs(wrap(h0 - h)) > 0.12 || abs(wrap(h1 - h)) > 0.12) continue
      const side = frac(c.h * 51.3 + t * 0.5) < 0.5 ? 1 : -1
      // Right of the heading is (cos h, sin h).
      const nx = cos(h) * side, nz = sin(h) * side, off = c.e.width / 2 + L.off
      const x = x0 + nx * off, z = z0 + nz * off
      if (!standsClear(city, c.e, x, z, h, nx, nz, L, clear)) continue
      if (out.some((o) => hypot(o.x - x, o.z - z) < spacing)) continue
      // It falls towards the street: the opposite of the side it stands on.
      const fall = atan2(-nx, nz)
      out.push({ key: tile.id + ':' + c.k + ':' + kind, kind, name: NAMES[kind], x, y: city.terrain.height(x, z), z, h: fall, side, e: c.e, at: d })
      break
    }
  }
  return out
}
// Everything a drop's foot covers stays off every carriageway and out of buildings and water; the
// line it falls along crosses only its own street.
function standsClear(city, e, x, z, h, nx, nz, L, clear) {
  const ax = sin(h), az = -cos(h), deep = abs(L.hinge)
  for (const u of [-L.half, 0, L.half])
    for (const v of [-deep, 0, deep, deep + 1.5]) {
      const px = x + ax * u + nx * v, pz = z + az * u + nz * v
      // offRoad counts the metre past the edge as road: 0.2 keeps the foot 1.2 m clear of it.
      if (v <= deep && city.offRoad(px, pz) < 0.2) return false
      if (city.inBuilding(px, pz) || city.inWater?.(px, pz)) return false
    }
  if (clear && !clear(x, z, L.half + 1)) return false
  for (let s = 2; s < L.reach; s += 1.5) {
    const px = x - nx * s, pz = z - nz * s
    const r = city.nearestRoad(px, pz, 4)
    if (r && r.e !== e && r.d < r.e.width / 2) return false
  }
  return true
}

// ---- the falling -----------------------------------------------------------------------------
// One loose piece: a rigid body with a single, round inertia, pushed out of the ground at a few
// points on its outline. Enough for things toppling, bouncing and rolling for a few seconds.
// Points on its outline, from its centre (the centre of mass).
const contactsOf = (shape) => {
  const pts = []
  if (shape.box) {
    const [a, b, c] = shape.box
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push(new THREE.Vector3(sx * a, sy * b, sz * c))
  } else {
    const [r, hl] = shape.cyl, n = 10
    for (const s of [-1, 1])
      for (let k = 0; k < n; k++) {
        const a = (2 * PI * k) / n
        pts.push(shape.axis === 'x' ? new THREE.Vector3(s * hl, r * cos(a), r * sin(a)) : new THREE.Vector3(r * cos(a), s * hl, r * sin(a)))
      }
  }
  return pts
}
const radiusOf = (shape) => (shape.box ? hypot(...shape.box) : hypot(shape.cyl[0], shape.cyl[1]))
const inertiaOf = (shape) => {
  const m = shape.mass
  if (shape.box) { const [a, b, c] = shape.box; return (m * (a * a + b * b + c * c)) / 3 }
  const [r, hl] = shape.cyl
  return m * (r * r * 0.5 + (hl * hl) / 3)
}

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion()
const tmp = { a: V(), b: V(), r: V(), u: V(), n: new THREE.Vector3(0, 1, 0), t: V(), q: Q(), w: V() }

// p is the centre of mass; the piece's own origin is p − q·centre.
export class Body {
  constructor(name, shape) {
    this.name = name
    this.shape = shape
    this.p = V()
    this.q = Q()
    this.v = V()
    this.w = V()
    this.m = shape.mass
    this.iInv = 1 / inertiaOf(shape)
    this.pts = contactsOf(shape)
    this.r = radiusOf(shape)
    this.centre = new THREE.Vector3(...shape.c)
    this.rest = 0
    this.asleep = false
  }
  // Put it where a piece stands: origin o, turn q.
  setFrom(o, q) {
    this.q.copy(q)
    this.p.copy(this.centre).applyQuaternion(q).add(o)
    return this
  }
  // The piece's origin, for drawing.
  origin(out = V()) {
    return out.copy(this.centre).applyQuaternion(this.q).negate().add(this.p)
  }
  wake() {
    this.asleep = false
    this.rest = 0
  }
  step(dt, ground) {
    if (this.asleep) return
    this.v.y -= G * dt
    this.p.addScaledVector(this.v, dt)
    const wl = this.w.length()
    if (wl > 1e-6) {
      tmp.q.setFromAxisAngle(tmp.a.copy(this.w).divideScalar(wl), wl * dt)
      this.q.premultiply(tmp.q).normalize()
    }
    // The ground under each contact point: push out, bounce a little, drag along it.
    let touching = 0
    for (const c of this.pts) {
      const P = tmp.b.copy(c).applyQuaternion(this.q).add(this.p)
      const g = ground(P.x, P.z), depth = g - P.y
      if (depth <= 0) continue
      touching++
      const r = tmp.r.copy(P).sub(this.p)
      const u = tmp.u.copy(this.w).cross(r).add(this.v)
      const vn = u.y
      if (vn < 0) {
        // Normal impulse along +y for a round inertia: 1/m + |r × n|² / I.
        const rxn = tmp.t.set(-r.z, 0, r.x)
        const k = 1 / this.m + rxn.lengthSq() * this.iInv
        const j = (-(1 + 0.18) * vn) / k
        this.v.y += j / this.m
        this.w.addScaledVector(rxn, j * this.iInv)
        // Friction against the sliding velocity at the point, at most 0.6 of the push.
        const ut = tmp.u.copy(this.w).cross(r).add(this.v)
        ut.y = 0
        const s = ut.length()
        if (s > 1e-4) {
          ut.divideScalar(s)
          const rxt = tmp.w.copy(r).cross(ut)
          const kt = 1 / this.m + rxt.lengthSq() * this.iInv
          const jt = -min(s / kt, 0.6 * j)
          this.v.addScaledVector(ut, jt / this.m)
          this.w.addScaledVector(rxt, jt * this.iInv)
        }
      }
      this.p.y += depth * 0.6 / max(1, touching)
    }
    if (touching) {
      this.v.multiplyScalar(1 - min(1, 0.8 * dt))
      this.w.multiplyScalar(1 - min(1, 1.2 * dt))
      if (this.v.lengthSq() < 0.04 && this.w.lengthSq() < 0.09) {
        if ((this.rest += dt) > 0.6) { this.asleep = true; this.v.set(0, 0, 0); this.w.set(0, 0, 0) }
      } else this.rest = 0
    }
  }
}

// One drop: its pieces standing, toppling as one, then loose.
class Drop {
  constructor(spec) {
    Object.assign(this, spec)
    this.L = LAYOUT[spec.kind]
    this.state = 'standing'
    this.t = 0
    this.theta = 0
    this.omega = 0
    this.bodies = []
    this.caught = new Set()
    // The drop's frame: local −z falls towards h. rotation.y = −h maps (0, 0, −1) to (sin h, 0, −cos h).
    this.frame = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -spec.h)
    this.origin = new THREE.Vector3(spec.x, spec.y, spec.z)
    this.pieces = this.L.pieces.map((p) => {
      const local = new THREE.Vector3(...p.at)
      const q = new THREE.Quaternion()
      // A tyre in the stack lies flat: its axle (x) stood upright.
      if (p.flat) q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), PI / 2)
      return { name: p.name, local, lq: q, p: local.clone().applyQuaternion(this.frame).add(this.origin), q: this.frame.clone().multiply(q) }
    })
  }
  // World position and turn of each piece while it still stands or topples as one.
  posed() {
    if (this.state === 'loose') return
    // Tip about the hinge line: along local x, at local z = hinge, on the ground.
    const tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -this.theta)
    const hinge = new THREE.Vector3(0, 0, this.L.hinge)
    for (const piece of this.pieces) {
      const rel = piece.local.clone().sub(hinge).applyQuaternion(tip).add(hinge)
      piece.p.copy(rel).applyQuaternion(this.frame).add(this.origin)
      piece.q.copy(this.frame).multiply(tip).multiply(piece.lq)
    }
  }
  // Knocked: the tall ones start to tip, the tyres go at once.
  knock(push = { vx: 0, vz: 0 }) {
    if (this.state !== 'standing') return false
    this.push = push
    if (this.kind === 'tyres') this.loosen(push, true)
    else {
      this.state = 'toppling'
      this.theta = 0.05
      this.omega = 0.45 + min(0.6, hypot(push.vx, push.vz) * 0.02)
    }
    return true
  }
  loosen(push, scatter = false) {
    const spin = new THREE.Vector3(1, 0, 0).applyQuaternion(this.frame).multiplyScalar(-this.omega)
    const hinge = new THREE.Vector3(0, 0, this.L.hinge).applyQuaternion(this.frame).add(this.origin)
    const toward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.frame)
    let seed = hash(this.key)
    const rnd = () => (seed = frac(seed * 9301.17 + 0.4927)) - 0.5
    this.bodies = this.pieces.map((piece) => {
      const shape = SHAPES[piece.name], b = new Body(piece.name, shape).setFrom(piece.p, piece.q)
      if (scatter) {
        // A stack shoved over: each tyre thrown towards the street, along the car's way, spinning.
        const k = 0.5 + piece.local.y * 0.25
        b.v.copy(toward).multiplyScalar(3.5 + rnd() * 3 + k * 2).add(new THREE.Vector3(push.vx * 0.35, 1.5 + rnd() * 2, push.vz * 0.35))
        b.w.set(rnd() * 12, rnd() * 6, rnd() * 12)
      } else {
        // Each piece leaves the toppling frame with its own velocity, ω × r, and a little of its own.
        const r = b.p.clone().sub(hinge), loose = this.kind === 'scaffold' ? 3.2 : 1.2
        b.v.copy(spin).cross(r)
        b.v.x += rnd() * loose; b.v.z += rnd() * loose; b.v.y += abs(rnd()) * loose * 0.6
        b.w.copy(spin).add(new THREE.Vector3(rnd() * 2, rnd() * 2, rnd() * 2).multiplyScalar(loose))
      }
      return b
    })
    this.state = 'loose'
    this.t = 0
  }
  // Seconds of play: returns 'impact' on the frame the tall ones land.
  step(dt, ground) {
    let event = null
    if (this.state === 'toppling') {
      // A tipping column: θ'' = (3g / 2H) sin θ.
      this.omega += ((3 * G) / (2 * this.L.height)) * sin(this.theta) * dt
      this.theta += this.omega * dt
      this.posed()
      // Down once its top meets the street (or near enough flat).
      const top = this.pieces.reduce((hi, p) => max(hi, p.p.y - ground(p.p.x, p.p.z)), -Infinity)
      if (this.theta > 1.42 || (this.theta > 0.6 && top < 0.4)) {
        this.loosen(this.push)
        event = 'impact'
      }
    } else if (this.state === 'loose') {
      this.t += dt
      const n = dt > 1 / 90 ? 2 : 1
      for (let i = 0; i < n; i++) for (const b of this.bodies) b.step(dt / n, ground)
      this.sync()
      if (this.t > 10 || this.bodies.every((b) => b.asleep)) { this.state = 'settled'; this.t = 0 }
    } else if (this.state === 'settled') {
      // Left lying a while (a car can still shove the pieces about), then cleared away: it sinks
      // out of sight.
      this.t += dt
      for (const b of this.bodies) b.step(dt, ground)
      this.sync()
      if (this.t > 40) {
        const k = min(1, (this.t - 40) / 3)
        for (const piece of this.pieces) piece.p.y -= k * 4
        if (k >= 1) this.state = 'gone'
      }
    }
    return event
  }
  sync() {
    for (let i = 0; i < this.bodies.length; i++) {
      const b = this.bodies[i], piece = this.pieces[i]
      b.origin(piece.p)
      piece.q.copy(b.q)
    }
  }
  // Pieces still dangerous: moving fast enough, near the ground. Their middles and radii.
  *danger() {
    if (this.state === 'toppling') {
      const m = V()
      for (const piece of this.pieces) {
        const shape = SHAPES[piece.name]
        m.set(...shape.c).applyQuaternion(piece.q).add(piece.p)
        yield { x: m.x, y: m.y, z: m.z, r: radiusOf(shape) * 0.8 }
      }
    } else if (this.state === 'loose' && this.t < 6) {
      for (const b of this.bodies) if (!b.asleep && b.v.lengthSq() > 4) yield { x: b.p.x, y: b.p.y, z: b.p.z, r: b.r * 0.8 }
    }
  }
}

// ---- drawing ---------------------------------------------------------------------------------
// The pack (tools/breaker_assets.py), fetched once for the drops and the ad boards.
const packs = new Map()
export function loadDropPack(base = new URL('./assets/', import.meta.url)) {
  const key = String(base)
  if (!packs.has(key))
    packs.set(key, (async () => {
      const [meta, data] = await Promise.all(['json', 'bin'].map(async (ext) => {
        const r = await fetch(new URL('breaker-props.' + ext, base))
        if (!r.ok) throw Error('breaker-props.' + ext + ' ' + r.status)
        return ext === 'json' ? r.json() : r.arrayBuffer()
      }))
      return readUnits(meta, data)
    })().catch((e) => { packs.delete(key); throw e }))
  return packs.get(key)
}
const CAP = { 'scaf-lift': 12 * 24, 'bb-leg': 24, 'bb-board': 24, tyre: 20 * 24, 'tyre-sign': 24, 'tank-stand': 24, tank: 24 }
const ADS = 4
// The board posters: invented businesses only.
function posters() {
  if (typeof document === 'undefined') return null
  const W = 1024, H = 1024, c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  if (!g) return null
  const font = (w, s, f = 'Barlow, "Arial Narrow", Arial, sans-serif') => (g.font = w + ' ' + s + 'px ' + f)
  const cell = (i) => [(i % 2) * 512, floor(i / 2) * 256, 512, 234]
  const text = (t, x, y, w, colour, weight, size, align = 'center') => {
    font(weight, size)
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
  const ads = [
    { bg: '#ffcf1f', band: '#c8102e', head: 'KOTA KING', sub: 'Quarter loaf. Full flavour.', price: 'R35', ink: '#1b1b1b' },
    { bg: '#0d4d8c', band: '#7ee0ff', head: 'LEKKER DATA', sub: 'Lasts till month-end. Almost.', price: '1GB R29', ink: '#ffffff' },
    { bg: '#f4f1e8', band: '#1d8a4a', head: 'SHINE CAR WASH', sub: 'Hand wash. Taxis welcome.', price: 'R60', ink: '#18301f' },
    { bg: '#2a1a3d', band: '#ff4fa0', head: 'SPEEDY PANEL', sub: 'We fix what the chase broke.', price: 'QUOTES FREE', ink: '#ffffff' },
  ]
  ads.forEach((ad, i) => {
    const [x, y, w, h] = cell(i)
    g.fillStyle = ad.bg
    g.fillRect(x, y, w, h)
    g.fillStyle = ad.band
    g.beginPath()
    g.moveTo(x, y + h * 0.72); g.lineTo(x + w, y + h * 0.58); g.lineTo(x + w, y + h); g.lineTo(x, y + h)
    g.fill()
    text(ad.head, x + w * 0.5, y + h * 0.26, w * 0.9, ad.ink, 'italic 800', 92)
    text(ad.sub, x + w * 0.5, y + h * 0.5, w * 0.86, ad.ink, '600', 34)
    text(ad.price, x + w * 0.5, y + h * 0.83, w * 0.6, ad.bg === '#f4f1e8' ? '#ffffff' : ad.bg, 'italic 800', 58)
  })
  // The tyre fitter's A-frame.
  {
    const [x, y, w, h] = [0, 512, 256, 384]
    g.fillStyle = '#f2c21b'
    g.fillRect(x, y, w, h)
    g.fillStyle = '#121212'
    g.fillRect(x + 10, y + 10, w - 20, h - 20)
    text('TYRES', x + w / 2, y + 80, w - 40, '#f2c21b', 'italic 800', 78)
    text('NEW & USED', x + w / 2, y + 160, w - 40, '#ffffff', '600', 36)
    text('FITMENT', x + w / 2, y + 220, w - 40, '#ffffff', '600', 36)
    text('R150', x + w / 2, y + 300, w - 40, '#f2c21b', 'italic 800', 72)
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}
// uv rects [x, y, w, h] in uv units (v up) for each poster and the sign.
const POSTER_UV = [...Array(ADS)].map((_, i) => [((i % 2) * 512) / 1024, 1 - (floor(i / 2) * 256 + 234) / 1024, 512 / 1024, 234 / 1024])
const SIGN_UV = [0, 1 - (512 + 384) / 1024, 256 / 1024, 384 / 1024]

// The billboard's poster in the drop's own frame (bb-board stands at y 7.3; its face is 6.88 x 3.08 m).
const POSTER = [[3.44, 7.36, -0.16], [-3.44, 7.36, -0.16], [-3.44, 10.44, -0.16], [3.44, 10.44, -0.16]]
const POSTER_ASPECT = 6.88 / 3.08

export function createBreakers({ scene = null, low = false, clear = null, load = typeof document !== 'undefined', base = new URL('./assets/', import.meta.url), pack: given = null, paid = adSlots() } = {}) {
  const drops = new Map() // key -> Drop
  const byTile = new Map()
  const down = new Set()
  const group = new THREE.Group()
  group.name = 'drops'
  if (scene) scene.add(group)
  let pack = null, gone = false
  const meshes = {} // name -> { shell, decal, lamp, slots: free list, cap }
  const owned = []
  const night = { value: 0 }, flood = { value: [0.4] }
  const ready = (async () => {
    if (!load && !given) return false
    try {
      // Always a tick later, even with a pack given: build() uses what is declared below.
      const loaded = await (given ?? loadDropPack(base))
      if (gone) return false
      pack = loaded
      build()
      for (const d of drops.values()) place(d)
      return true
    } catch (e) {
      console.warn('breakers: no drop models', e)
      return false
    }
  })()
  function build() {
    const map = posters()
    for (const [name, cap] of Object.entries(CAP)) {
      const p = pack.props[name]
      if (!p) continue
      // Free slots, largest first, so pop() hands out the smallest and count stays short.
      const entry = { slots: [...Array(cap).keys()].reverse(), cap, taken: new Uint8Array(cap) }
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
      entry.shell = mk(p.shell, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.15 }))
      entry.shell.castShadow = !low
      entry.shell.name = 'drop-' + name
      if (p.decal && map) {
        const cell = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
        const g = p.decal.clone()
        g.setAttribute('aCell', cell)
        entry.paid = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
        g.setAttribute('aPaid', entry.paid)
        const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
        mat.onBeforeCompile = (s) => {
          s.uniforms.uNight = night
          s.vertexShader = s.vertexShader
            .replace('#include <common>', '#include <common>\nattribute vec4 aCell;')
            .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aCell.xy + uv * aCell.zw;\n#ifdef USE_EMISSIVEMAP\nvEmissiveMapUv = vMapUv;\n#endif')
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uNight;')
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 0.55 * uNight;')
          if (paid) paidShader(s, paid.texture)
        }
        mat.customProgramCacheKey = () => 'kassie-drop-poster' + (paid ? '-paid' : '')
        entry.decal = mk(g, mat)
        entry.cell = cell
        owned.push(g)
      }
      if (p.lamp) {
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true })
        mat.onBeforeCompile = (s) => {
          s.uniforms.uFlood = flood
          s.fragmentShader = s.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uFlood[1];')
            .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uFlood[0];')
        }
        mat.customProgramCacheKey = () => 'kassie-drop-lamp'
        entry.lamp = mk(p.lamp, mat)
      }
      meshes[name] = entry
    }
    marker()
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)
  const M = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1)
  // Take slots for a drop's pieces and draw it as it stands.
  function place(d) {
    if (!pack || d.slots) return
    const need = {}
    for (const p of d.pieces) need[p.name] = (need[p.name] ?? 0) + 1
    for (const [name, n] of Object.entries(need)) if (!meshes[name] || meshes[name].slots.length < n) return
    d.slots = d.pieces.map((p) => {
      const m = meshes[p.name], k = m.slots.pop()
      m.taken[k] = 1
      return k
    })
    for (const name of Object.keys(need)) trim(meshes[name])
    const ad = floor(hash(d.key + 'ad') * ADS)
    d.pieces.forEach((p, i) => {
      const m = meshes[p.name]
      if (m.cell) m.cell.setXYZW(d.slots[i], ...(p.name === 'tyre-sign' ? SIGN_UV : POSTER_UV[ad]))
      if (m.cell) m.cell.needsUpdate = true
    })
    d.shown = null
    if (d.kind === 'billboard') paint(d)
    draw(d, true)
  }
  // A billboard's advert: a sponsor's where one is running, counted while it stands.
  const corner = new THREE.Vector3()
  function paint(d) {
    const i = d.pieces.findIndex((p) => p.name === 'bb-board'), m = meshes['bb-board']
    if (i < 0 || !d.slots) return
    const a = d.state === 'standing' ? paid?.assign(d.key, 'billboard', POSTER_ASPECT) : d.paid
    d.paid = a ?? null
    if (m?.paid) {
      m.paid.setXYZW(d.slots[i], ...(a ? a.rect : [0, 0, 0, 0]))
      m.paid.needsUpdate = true
    }
    if (!paid) return
    if (a && d.state === 'standing') {
      const corners = POSTER.map((c) => corner.set(...c).applyQuaternion(d.frame).add(d.origin).clone())
      paid.show(d.key, 'billboard', corners, new THREE.Vector3(0, 0, -1).applyQuaternion(d.frame), a.id)
    } else paid.hide(d.key)
  }
  const unpaid = paid?.changed(() => { for (const d of drops.values()) if (d.kind === 'billboard' && d.state === 'standing') paint(d) })
  function release(d) {
    paid?.hide(d.key)
    if (!d.slots) return
    d.pieces.forEach((p, i) => {
      const m = meshes[p.name]
      for (const mesh of [m.shell, m.decal, m.lamp]) if (mesh) { mesh.setMatrixAt(d.slots[i], ZERO); mesh.instanceMatrix.needsUpdate = true }
      m.slots.push(d.slots[i])
      m.taken[d.slots[i]] = 0
    })
    for (const p of d.pieces) trim(meshes[p.name])
    d.slots = null
  }
  // Draw only up to the highest slot in use; free ones below it are zero-scaled.
  function trim(m) {
    m.slots.sort((a, b) => b - a)
    let n = m.cap
    while (n > 0 && !m.taken[n - 1]) n--
    for (const mesh of [m.shell, m.decal, m.lamp]) if (mesh) mesh.count = n
  }
  function draw(d, visible) {
    if (!d.slots) return
    d.pieces.forEach((p, i) => {
      const m = meshes[p.name]
      if (visible) M.compose(p.p, p.q, ONE)
      for (const mesh of [m.shell, m.decal, m.lamp]) if (mesh) { mesh.setMatrixAt(d.slots[i], visible ? M : ZERO); mesh.instanceMatrix.needsUpdate = true }
    })
  }
  // The marker over a standing drop in a chase: a pulsing amber ring on the ground and a soft
  // column of light, so it can be found at speed.
  let rings = null, pillars = null
  const pulse = { value: 0 }
  function marker() {
    const ringMat = new THREE.ShaderMaterial({
      uniforms: { uTime: pulse },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uTime; varying vec2 vP; void main(){ float r = length(vP); float wave = fract(uTime * 0.8 - r * 0.18); float edge = smoothstep(2.9, 2.6, r) * smoothstep(1.6, 2.2, r); float a = edge * (0.35 + 0.65 * wave); gl_FragColor = vec4(vec3(1.0, 0.62, 0.12) * a * 1.6, a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    rings = new THREE.InstancedMesh(new THREE.RingGeometry(1.5, 3, 40, 1).rotateX(-PI / 2).translate(0, 0.08, 0), ringMat, 48)
    const pillarMat = new THREE.ShaderMaterial({
      uniforms: { uTime: pulse },
      vertexShader: 'varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uTime; varying float vH; void main(){ float a = (1.0 - vH / 14.0) * (0.22 + 0.1 * sin(uTime * 5.0)); gl_FragColor = vec4(vec3(1.0, 0.6, 0.1) * a, a); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    })
    pillars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 1.4, 14, 16, 1, true).translate(0, 7, 0), pillarMat, 48)
    for (const m of [rings, pillars]) {
      m.count = 0
      m.frustumCulled = false
      m.renderOrder = 2
      group.add(m)
      owned.push(m.geometry, m.material)
    }
  }

  function add(tile, city) {
    if (gone || byTile.has(tile)) return
    const list = []
    for (const spec of planDrops(tile, city, { clear })) {
      if (down.has(spec.key) || drops.has(spec.key)) continue
      const d = new Drop(spec)
      d.city = city
      d.posed()
      drops.set(spec.key, d)
      list.push(d)
      place(d)
    }
    byTile.set(tile, { list, city })
  }
  // One drop from a spec (planDrops' shape), outside any tile: tests and tools.
  function inject(spec, city) {
    if (drops.has(spec.key)) return drops.get(spec.key)
    const d = new Drop(spec)
    d.city = city
    d.posed()
    drops.set(spec.key, d)
    place(d)
    return d
  }
  function remove(tile) {
    const t = byTile.get(tile)
    if (!t) return
    for (const d of t.list) {
      // One still falling is simply gone: it is down for good either way.
      release(d)
      drops.delete(d.key)
    }
    byTile.delete(tile)
    // Slots freed: drops that had none can be drawn now.
    for (const d of drops.values()) if (!d.slots) place(d)
  }
  function knock(key, push) {
    const d = drops.get(key)
    if (!d || !d.knock(push)) return false
    // Down, it is no longer seen as an advert (the poster keeps its picture as it falls).
    paid?.hide(key)
    down.add(key)
    started.push(d)
    return true
  }
  const started = []
  const kick = V(), rel = V()
  // A car of mass ~1 300 kg meets a loose piece: the piece is thrown off along the line between
  // them and the car loses its share of the shove.
  function shove(d, car, radius) {
    let hit = null
    for (const b of d.bodies) {
      const dx = b.p.x - car.x, dz = b.p.z - car.z, dist = hypot(dx, dz), reach = b.r * 0.6 + radius
      if (dist > reach || dist < 1e-3 || (car.y !== undefined && b.p.y - car.y > 2.2)) continue
      const nx = dx / dist, nz = dz / dist
      rel.set(car.vx - b.v.x, 0, car.vz - b.v.z)
      const vn = rel.x * nx + rel.z * nz
      if (vn <= 0) continue
      const share = b.m / (b.m + 1300)
      kick.set(nx * vn * (1 - share) * 1.3, vn * 0.25 * (1 - share), nz * vn * (1 - share) * 1.3)
      b.v.add(kick)
      b.w.x += (hash(b.name + dist) - 0.5) * vn * 0.6
      b.w.z += (hash(b.name + dx) - 0.5) * vn * 0.6
      b.wake()
      car.vx -= nx * vn * share
      car.vz -= nz * vn * share
      if (d.state === 'settled') { d.state = 'loose'; d.t = min(d.t, 9) }
      hit = { kind: d.kind, speed: vn * share, broke: false, key: d.key, debris: true }
    }
    return hit
  }
  function collide(car, radius = 1) {
    const hits = []
    for (const d of drops.values()) {
      if (abs(d.x - car.x) > 20 || abs(d.z - car.z) > 20) continue
      if (d.state === 'loose' || d.state === 'settled') {
        const h = shove(d, car, radius)
        if (h) hits.push(h)
        continue
      }
      if (d.state !== 'standing' || (pack && !d.slots)) continue
      if (car.y !== undefined && abs(car.y - d.y) > 3) continue
      for (const [fx, , fr] of d.L.foot) {
        // The foot's circles in the world: local (fx, 0, 0) along the street.
        const lx = fx, cx = d.x + cos(-d.h) * lx, cz = d.z - sin(-d.h) * lx
        const dx = car.x - cx, dz = car.z - cz, dist = hypot(dx, dz), reach = fr + radius
        if (dist > reach || dist < 1e-3) continue
        const nx = dx / dist, nz = dz / dist, vn = car.vx * nx + car.vz * nz, speed = max(0, -vn)
        if (speed >= GIVE[d.kind]) {
          knock(d.key, { vx: car.vx, vz: car.vz })
          // Knocking it out costs the car some way.
          car.vx *= 0.82
          car.vz *= 0.82
          hits.push({ kind: d.kind, speed, broke: true, key: d.key })
        } else {
          car.x += nx * (reach - dist)
          car.z += nz * (reach - dist)
          if (vn < 0) { car.vx -= 1.2 * vn * nx; car.vz -= 1.2 * vn * nz }
          hits.push({ kind: d.kind, speed, broke: false, key: d.key })
        }
        break
      }
    }
    return hits
  }
  function update(dt, { car = null, units = [], chase = false, night: dark = 0, time = 0 } = {}) {
    const out = { caught: [], drops: [], player: false }
    dt = min(0.05, max(0, dt || 0))
    pulse.value = time
    night.value = dark
    flood.value[0] = dark > 0.25 ? 5 : 0.4
    for (const d of started) out.drops.push({ key: d.key, kind: d.kind, name: d.name, x: d.x, z: d.z, radius: d.L.reach, phase: 'start' })
    started.length = 0
    for (const d of drops.values()) {
      if (d.state === 'standing' || d.state === 'gone') continue
      const ground = d.city ? (x, z) => d.city.terrain.height(x, z) : () => d.y
      const event = d.step(dt, ground)
      if (event === 'impact') {
        const c = d.pieces[floor(d.pieces.length / 2)].p
        out.drops.push({ key: d.key, kind: d.kind, name: d.name, x: c.x, z: c.z, radius: d.L.reach, phase: 'impact' })
      }
      // Whoever the pieces reach is caught, once.
      for (const piece of d.danger()) {
        for (const u of units) {
          const c = u?.car ?? u
          if (!c || d.caught.has(u)) continue
          if (hypot(c.x - piece.x, c.z - piece.z) < piece.r + 1.6 && (c.y === undefined || abs((c.y ?? 0) - piece.y) < piece.r + 2.5)) {
            d.caught.add(u)
            out.caught.push(u)
          }
        }
        if (car && !d.caughtPlayer && hypot(car.x - piece.x, car.z - piece.z) < piece.r + 1.4 && (car.y === undefined || abs(car.y - piece.y) < piece.r + 2.5)) {
          d.caughtPlayer = true
          out.player = true
        }
      }
      if (d.state === 'gone') { release(d); continue }
      draw(d, true)
    }
    // Markers over the standing drops within reach, while a chase is on.
    if (rings) {
      let n = 0
      if (chase && car)
        for (const d of drops.values()) {
          if (d.state !== 'standing' || n >= 48 || hypot(d.x - car.x, d.z - car.z) > 320) continue
          M.compose(d.origin, d.frame, ONE)
          rings.setMatrixAt(n, M)
          pillars.setMatrixAt(n, M)
          n++
        }
      rings.count = pillars.count = n
      if (n) rings.instanceMatrix.needsUpdate = pillars.instanceMatrix.needsUpdate = true
    }
    return out
  }
  function list(x, z, reach = 400) {
    const out = []
    for (const d of drops.values()) if (d.state === 'standing' && (!pack || d.slots) && hypot(d.x - x, d.z - z) <= reach) out.push({ key: d.key, kind: d.kind, name: d.name, x: d.x, z: d.z, h: d.h })
    return out
  }
  return {
    group, ready, down, add, remove, inject, collide, knock, update, list,
    // For tests and tools: a drop by key, with its pieces and bodies.
    drop: (key) => drops.get(key),
    get counts() {
      const c = { standing: 0, falling: 0, down: down.size }
      for (const d of drops.values()) if (d.state === 'standing') c.standing++; else if (d.state !== 'gone') c.falling++
      return c
    },
    dispose() {
      gone = true
      unpaid?.()
      for (const key of drops.keys()) paid?.hide(key)
      for (const m of Object.values(meshes)) for (const mesh of [m.shell, m.decal, m.lamp]) mesh?.dispose()
      for (const x of owned) x.dispose?.()
      group.removeFromParent()
      drops.clear()
      byTile.clear()
    },
  }
}
