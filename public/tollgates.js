// Gauteng's tolls, built where the map has them: the open-road gantries over the N1, N3, N12 and R21, each
// with its own bird's name, and the older plazas with booths, lane lights and a boom in every lane.
// barriers.js works out where each stands and keeps cars out of the legs and islands; this draws them.
//
// A boom lifts for whoever comes slowly enough to pay. Come at it faster than PAY and it is still down
// when you get there: it snaps off, and lies in the road until somebody fits a new one.
//
//   const gates = createTollgates({ scene, low })
//   gates.sync(barriers.tolls())            whenever barriers.tollVersion has changed
//   gates.update(dt, { car, traffic, out })   out(toll): it has no power, and its booms stand up. Moves the booms; returns [{ name, speed }] for those the player broke
//   gates.moving                            the instanced meshes, for instanceCull.js
//
// A gantry's own frame: x to the right of the traffic, y up, z back towards the cars coming.
import * as THREE from './three.module.min.js'
import { Kit, paint, picture, srgb } from './kit.js'
const { abs, cos, hypot, max, min, round, sin, PI } = Math

export const PAY = 14 // m/s: 50 km/h
const SEE = 34 // metres before the boom at which a car is noticed
const LIFT = 0.7, MEND = 45 // seconds to swing up; seconds until a broken one is replaced
const REACH = 420
const GREY = srgb('#b9bec1'), GALV = srgb('#8f979b'), DARK = srgb('#24282d'), WHITE = srgb('#eceeec'), CONCRETE = srgb('#9b978d'), YELLOW = srgb('#e8b21a'), BLACK = srgb('#17181a'), RED = srgb('#c4231c'), GLASS = srgb('#31434c'), NAVY = srgb('#16335f')
const BLUE = [0.12, 0.35, 1], LIT = srgb('#ffe2ae'), GO = [0.05, 1, 0.25], STOP = [1, 0.06, 0.04]

const frameOf = (t) => new THREE.Matrix4().makeRotationY(-t.h).setPosition(t.x, t.y, t.z)

export function gantryKit(t) {
  const k = new Kit(), S = t.span, half = S / 2, low = 6.7, high = 8.3, zs = [-2.3, 2.3], bays = max(6, round(S / 1.9)), dx = S / bays
  // Four-legged towers at each end, braced, on a concrete foot.
  for (const s of [-1, 1]) {
    k.box(1.1, 0.9, 6.2, s * half, 0, 0, CONCRETE)
    k.box(1.14, 0.35, 6.24, s * half, 0.35, 0, YELLOW)
    for (const z of zs) for (const o of [-0.32, 0.32]) k.box(0.2, high + 0.25, 0.26, s * half + o, 0.9 - 0.9, z, GREY)
    for (const z of zs) for (let i = 0; i < 6; i++) { const y = 1 + i * 1.1; k.tube([s * half - 0.32, y, z], [s * half + 0.32, y + 1.1, z], 0.045, GREY, 4); k.tube([s * half - 0.32, y, z], [s * half + 0.32, y, z], 0.045, GREY, 4) }
    for (const y of [2.6, 4.9, high]) k.box(0.18, 0.18, 4.6, s * half, y, 0, GREY)
    k.tube([s * half, 2.6, zs[0]], [s * half, 4.9, zs[1]], 0.07, GREY, 5); k.tube([s * half, 2.6, zs[1]], [s * half, 4.9, zs[0]], 0.07, GREY, 5)
    // The cabinet and the ladder on the outer leg.
    if (s < 0) { k.box(0.7, 1.7, 1.5, s * half - 0.75, 0.2, 0, WHITE); k.box(0.02, 1.4, 1.2, s * half - 1.12, 0.35, 0, GREY); for (let i = 0; i < 22; i++) k.box(0.05, 0.03, 0.5, s * half - 0.5, 1.2 + i * 0.32, 1.5, GALV); for (const z of [1.25, 1.75]) k.box(0.05, 7.2, 0.05, s * half - 0.5, 1.1, z, GALV) }
  }
  // Two box trusses across, front and back.
  for (const z of zs) {
    for (const y of [low, high]) for (const o of [-0.4, 0.4]) k.box(S + 0.8, 0.15, 0.15, 0, y - 0.07, z + o, GREY)
    for (let i = 0; i <= bays; i++) {
      const x = -half + i * dx
      for (const o of [-0.4, 0.4]) {
        k.box(0.08, high - low, 0.08, x, low, z + o, GREY)
        if (i < bays) k.tube([x, i % 2 ? low : high, z + o], [x + dx, i % 2 ? high : low, z + o], 0.045, GREY, 4)
      }
      for (const y of [low, high]) k.box(0.07, 0.07, 0.8, x, y - 0.03, z, GREY)
    }
  }
  // The walkway between them, with its rail.
  k.box(S, 0.06, 1.1, 0, high + 0.1, 0, GALV)
  for (let i = 0; i <= bays; i += 2) { k.box(0.14, 0.12, 4.6, -half + i * dx, high, 0, GREY); for (const z of [-0.55, 0.55]) k.box(0.05, 1.1, 0.05, -half + i * dx, high + 0.1, z, GALV) }
  for (const z of [-0.55, 0.55]) for (const y of [0.65, 1.2]) k.box(S, 0.05, 0.05, 0, high + y, z, GALV)
  // Over each lane: the tag reader, a camera each way with its flash, and the scanners that measure the car.
  const lane = t.width / t.lanes
  for (let i = 0; i < t.lanes; i++) {
    const x = t.off - t.width / 2 + (i + 0.5) * lane
    for (const z of zs) {
      const s = z > 0 ? 1 : -1
      k.box(0.08, 0.5, 0.08, x, low - 0.5, z, GALV)
      k.at(new THREE.Matrix4().makeRotationX(s * 0.42).setPosition(x, low - 0.62, z + s * 0.2), () => k.box(0.75, 0.16, 0.62, 0, -0.08, 0, WHITE))
      for (const o of [-0.85, 0.85]) k.at(new THREE.Matrix4().makeRotationX(s * 0.35).setPosition(x + o, low - 0.35, z + s * 0.55), () => {
        k.box(0.24, 0.22, 0.62, 0, -0.11, 0, WHITE); k.box(0.28, 0.03, 0.75, 0, 0.12, s * 0.06, GREY); k.box(0.16, 0.14, 0.02, 0, -0.07, s * 0.315, BLACK)
      })
      k.box(0.5, 0.3, 0.12, x + lane * 0.36, low - 0.42, z + s * 0.5, DARK); k.box(0.42, 0.22, 0.02, x + lane * 0.36, low - 0.38, z + s * 0.57, [1, 0.25, 0.2], 0.8)
    }
    k.box(0.3, 0.26, 0.3, x - lane / 2, low - 0.3, 0, YELLOW)
  }
  // The blue line of light under the front truss, and warning lamps on the corners.
  k.box(S, 0.06, 0.05, 0, low - 0.16, 2.78, BLUE, 5); k.box(S, 0.06, 0.05, 0, low - 0.16, -2.78, BLUE, 5)
  return k
}

// The islands of a plaza, their booths, lane lights and the posts the booms turn on. Local x to the right of
// the road's own heading, z back along it.
export function plazaKit(t) {
  const k = new Kit(), roof = 5.6
  t.offs.forEach((x) => {
    k.box(1.2, 0.22, 16, x, 0, 0, CONCRETE)
    for (const s of [-1, 1]) {
      // A crash cushion in yellow and black at each end, and a bollard behind it.
      k.lathe([[0.6, 0, CONCRETE], [0.6, 0.22, CONCRETE], [0.01, 0.23, CONCRETE]], 16, { x, z: s * 8 })
      for (let i = 0; i < 6; i++) k.box(0.86 - i * 0.03, 0.95, 0.3, x, 0.22, s * (7.7 - i * 0.3), i % 2 ? BLACK : YELLOW)
      k.tube([x, 0.2, s * 5.3], [x, 1.25, s * 5.3], 0.15, YELLOW, 10); k.lathe([[0.15, 1.25, BLACK], [0.01, 1.35, BLACK]], 10, { x, z: s * 5.3 })
      if (!t.roofed) k.tube([x, 0.2, s * 4.6], [x, roof, s * 4.6], 0.19, GREY, 12)
      // Lane lights, over the lane's edge: an arrow for open, a cross for shut.
      k.box(0.09, 3.1, 0.09, x, 0.2, s * 6, GALV)
      k.box(0.62, 0.62, 0.16, x, 3.2, s * 6, BLACK)
      const z = s * 6.09, g = GO
      k.box(0.09, 0.36, 0.02, x, 3.37, z, g, 3); for (const o of [-1, 1]) k.tube([x, 3.34, z], [x + o * 0.16, 3.5, z], 0.04, g, 4, 3)
    }
    // The booth: a glazed cabin with a window each side, its counter lamp, cooler and roof.
    const b = -0.4
    k.box(1.02, 0.95, 2.5, x, 0.22, b, WHITE); k.box(1.05, 0.16, 2.54, x, 0.95, b, NAVY)
    k.box(0.94, 1.1, 2.4, x, 1.17, b, GLASS); for (const o of [-0.48, 0.48]) for (const q of [-1.2, 0, 1.2]) k.box(0.07, 1.12, 0.07, x + o, 1.17, b + q, WHITE)
    for (const o of [-0.485, 0.485]) k.box(0.02, 0.55, 0.95, x + o, 1.55, b + 0.6, LIT, 1.2)
    k.box(1.3, 0.16, 3, x, 2.28, b, WHITE); k.box(1.34, 0.07, 3.04, x, 2.3, b, NAVY); k.box(0.6, 0.34, 0.7, x, 2.44, b - 0.6, GREY)
    // The tag reader and pay post, and the boom's own post.
    k.box(0.22, 1.25, 0.2, x, 0.22, b + 2.4, DARK); k.box(0.24, 0.24, 0.02, x, 1.15, b + 2.51, [0.5, 0.8, 1], 1.5)
  })
  for (const g of t.gates) { k.box(0.34, 1.02, 0.4, g.px, 0.2, g.pz, YELLOW); k.box(0.36, 0.1, 0.42, g.px, 1.2, g.pz, BLACK) }
  if (!t.roofed) {
    // The roof: a pale deck on a grid of tubes, a navy band round it, lights underneath.
    const W = t.width + 5, D = 13
    k.box(W, 0.12, D, 0, roof + 0.95, 0, WHITE)
    for (const s of [-1, 1]) { k.box(W + 0.1, 1.05, 0.1, 0, roof + 0.1, s * D / 2, WHITE); k.box(W + 0.14, 0.3, 0.12, 0, roof + 0.2, s * D / 2, NAVY); k.box(0.1, 1.05, D, s * W / 2, roof + 0.1, 0, WHITE); k.box(0.12, 0.3, D, s * W / 2, roof + 0.2, 0, NAVY) }
    const nx = round(W / 2.4), nz = 5, ax = W / nx, az = D / nz
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -W / 2 + (i + 0.5) * ax, z = -D / 2 + (j + 0.5) * az
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.tube([x, roof + 0.05, z], [x + a * ax / 2, roof + 0.9, z + b * az / 2], 0.045, GREY, 3)
      if (i < nx - 1) k.tube([x, roof + 0.05, z], [x + ax, roof + 0.05, z], 0.05, GREY, 4)
      if (j < nz - 1) k.tube([x, roof + 0.05, z], [x, roof + 0.05, z + az], 0.05, GREY, 4)
      if (i % 2 && j % 2) k.box(1.1, 0.05, 0.5, x, roof - 0.02, z, LIT, 2.2)
    }
  }
  return k
}
// One boom for each lane, turning on the island at the driver's right hand (or on the outer islands when narrow lanes have none between them).
export function lanesOf(t) {
  const n = t.lanes, lane = t.width / n, inner = t.offs.length === n + 1, out = []
  for (let i = 0; i < n; i++) {
    const back = !t.oneway && i >= n / 2 // a two-way road: the right half comes towards us
    if (!inner && i !== 0 && i !== n - 1) continue
    const left = -t.width / 2 + i * lane, right = left + lane
    const s = back ? -1 : 1 // which way the traffic goes, along the road's heading
    // Which side of the lane holds the post: +1 on the lane's right (+x), −1 on its left (−x).
    const post = inner ? s : i === 0 ? -1 : 1
    const edge = post < 0 ? (i === 0 ? t.offs[0] : left) : i === n - 1 ? t.offs[t.offs.length - 1] : right
    const px = edge - post * 0.36
    const far = post < 0 ? right : left
    out.push({ px, pz: -s * 2.9, s, post, mid: (left + right) / 2, half: lane / 2, len: max(1.6, abs(far - px) - 0.75), up: 0, broken: 0, seen: false })
  }
  return out
}

export function boomKit() {
  const k = new Kit()
  for (let i = 0; i < 8; i++) k.box(0.125, 0.11, 0.06, 0.0625 + i * 0.125, -0.055, 0, i % 2 ? WHITE : RED)
  return k
}

// nameAt(x, z): what the toll there is called, for a carriageway the survey left without a name.
export function createTollgates({ scene, low = false, nameAt = () => '' }) {
  const live = new Map() // a toll from barriers.js -> { t, mesh, gates }
  const booms = new THREE.InstancedMesh(boomKit().geometry(), paint, low ? 40 : 120)
  Object.assign(booms, { name: 'toll-boom', count: 0, castShadow: !low, receiveShadow: true, frustumCulled: false })
  booms.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene?.add(booms)
  const M = new THREE.Matrix4(), T = new THREE.Matrix4(), S = new THREE.Matrix4()
  let shown = -1, still = false

  // The gantry's name, over the middle lane for the traffic coming.
  function board(t) {
    const map = picture(1024, 256, (g, w, h) => {
      g.fillStyle = '#12356b'; g.fillRect(0, 0, w, h)
      g.strokeStyle = '#f4f6f8'; g.lineWidth = 12; g.strokeRect(14, 14, w - 28, h - 28)
      g.fillStyle = '#f4f6f8'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.font = '700 118px "Arial Narrow", Arial, sans-serif'; g.fillText((t.name || 'Toll').toUpperCase(), w / 2, 100, w - 90)
      g.font = '600 56px Arial, sans-serif'; g.fillText(t.kind === 'gantry' ? 'TOLL GANTRY' : 'TOLL · PAY HERE · BETAAL HIER', w / 2, 200, w - 90)
    })
    if (!map) return null
    const m = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.22, roughness: 0.5 }))
    m.name = 'toll-board'
    return m
  }
  function build(t) {
    t.name ||= nameAt(t.x, t.z)
    const group = new THREE.Group(), gates = t.kind === 'plaza' ? (t.gates = lanesOf(t)) : []
    const mesh = (t.kind === 'gantry' ? gantryKit(t) : plazaKit(t)).mesh('toll-' + t.kind)
    group.add(mesh)
    for (const s of t.kind === 'plaza' && !t.oneway ? [1, -1] : [1]) {
      const b = board(t)
      if (!b) break
      b.position.set(t.kind === 'gantry' ? t.off : 0, t.kind === 'gantry' ? 9.35 : 7.35, s * (t.kind === 'gantry' ? 2.8 : 6.7))
      if (s < 0) b.rotation.y = PI
      group.add(b)
    }
    group.name = 'toll-' + (t.name || t.kind)
    group.applyMatrix4(frameOf(t))
    group.updateMatrixWorld(true)
    group.traverse((o) => { o.matrixAutoUpdate = false; if (o.isMesh && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere() })
    scene?.add(group)
    live.set(t, { t, group, gates, frame: frameOf(t), f: [sin(t.h), -cos(t.h)] })
  }
  function drop({ group }) {
    scene?.remove(group)
    for (const m of group.children) { m.geometry.dispose(); if (m.material !== paint) { m.material.map?.dispose(); m.material.dispose() } }
  }
  function sync(list) {
    const want = new Set(list)
    for (const [t, e] of live) if (!want.has(t)) { drop(e); live.delete(t) }
    for (const t of list) if (!live.has(t)) build(t)
    still = false
  }
  function update(dt, { car, traffic = null, out = null }) {
    const news = []
    let n = 0, moved = !still
    for (const { t, gates, frame, f } of live.values()) {
      if (!gates.length || abs(t.x - car.x) > REACH || abs(t.z - car.z) > REACH) continue
      const near = hypot(t.x - car.x, t.z - car.z) < 260, r = [cos(t.h), sin(t.h)]
      const here = (x, z) => [(x - t.x) * f[0] + (z - t.z) * f[1], (x - t.x) * r[0] + (z - t.z) * r[1]]
      const free = !!out?.(t)
      if (near || free) for (const g of gates) g.seen = free
      // A car in a gate's lane: how far it still has to go to the boom (negative: past it).
      const visit = (x, z, y, fn) => {
        if (abs(y - t.y) > 3) return
        const [along, across] = here(x, z)
        if (abs(along) > SEE + 8) return
        for (const g of gates) if (abs(across - g.mid) < g.half + 0.2) fn(g, (-g.pz - along) * g.s)
      }
      if (near) {
        if (traffic) for (let i = 0; i < traffic.n; i++) if (abs(traffic.x[i] - t.x) < 60 && abs(traffic.z[i] - t.z) < 60) visit(traffic.x[i], traffic.z[i], traffic.y?.[i] ?? t.y, (g, d) => { if (d < SEE + 6 && d > -3.5) g.seen = true })
        const v = hypot(car.vx ?? 0, car.vz ?? 0) || car.speed || 0
        visit(car.x, car.z, Number.isFinite(car.y) ? car.y : t.y, (g, d) => {
          if (d < -3.5 || d > SEE) return
          if (v <= PAY) g.seen = true
          if (!g.broken && g.up < 0.55 && d < 2.2 && d > -1.5 && v > 3) {
            g.broken = MEND; g.lie = [g.mid + g.s * 0.6, g.pz - g.s * 5, 0.4 + (v % 1) * 2]
            moved = true
            news.push({ name: t.name || 'Toll plaza', speed: v })
          }
        })
      }
      for (const g of gates) {
        if (g.broken > 0) { g.broken = max(0, g.broken - dt); if (!g.broken) { g.up = 0; moved = true } }
        else { const was = g.up; g.up = min(1, max(0, g.up + (g.seen ? dt : -dt * 0.7) / LIFT)); if (g.up !== was) moved = true }
        if (n >= booms.instanceMatrix.count) continue
        if (g.broken > 0) M.copy(frame).multiply(T.makeRotationY(g.lie[2]).setPosition(g.lie[0], 0.12, g.lie[1]))
        else {
          const e = g.up * g.up * (3 - 2 * g.up)
          // Out over the lane, from the post across it, and up.
          M.copy(frame).multiply(T.makeRotationY((g.post ?? g.s) > 0 ? PI : 0).setPosition(g.px, 1.08, g.pz)).multiply(S.makeRotationZ(e * 1.48))
        }
        M.multiply(S.makeScale(g.len, 1, 1)).toArray(booms.instanceMatrix.array, 16 * n++)
      }
    }
    if (moved || n !== shown) { booms.count = shown = n; booms.instanceMatrix.needsUpdate = true; still = true }
    return news
  }
  return {
    sync, update, live, moving: [booms],
    dispose() { for (const e of live.values()) drop(e); live.clear(); scene?.remove(booms); booms.geometry.dispose(); booms.dispose() },
  }
}
