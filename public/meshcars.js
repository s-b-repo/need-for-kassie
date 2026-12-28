// Other players' cars in an online world (net/bridge.mjs: mesh-car messages, already passed by the
// anti-cheat referee), drawn in the free-roam scene.
//
//   import { createMeshCars, stateOf } from './meshcars.js'
//   const others = createMeshCars({ scene })            // world.js, once the scene exists
//   online?.on((m) => others.message(m))                // every mesh-* message game.js passes on
//   others.frame({ dt, night, clock, ground, from })    // every frame; from: the player's car { x, z }
//   online?.send(stateOf(car, build))                   // every frame; the bridge sends at most 20 a second
//   others.dispose()                                    // leaving free roam
//   others.count, others.list() -> [{ id, x, z, speed, age, dance, pvp }] for the map or the HUD (dance: dance.js readDance)
//
// A car is drawn a little in the past, on a curve through the two states either side of that moment. How
// far in the past fits its connection: on a good line about 80 ms, more when its states arrive unevenly or
// seldom (a car 600 m away sends five a second, one far off one a second), so neither stutters. A state is
// placed at the time it was sent, on our clock: the smallest gap seen lately between the sender's stamp and
// its arrival is the offset between the two clocks, and anything over that is delay on the way. A state
// with no stamp counts from its arrival, DELAY ms behind.
// Past its newest state a car runs straight on for up to EXTRAPOLATE ms, then waits. A car
// silent for STALE ms is hidden, and removed after GONE ms or on mesh-leave / mesh-kicked.
// A car further than FINE metres is the lighter model (cars3d.js detail 1), and above a car within TAG
// metres hangs its driver's street name (taal.js streetName) when the host asks for tags.
//
// A world holds 70 players. A car's mesh is built only once it comes within DRAW metres of `from`, at
// most one build a frame (joining a full world never builds 69 cars in one frame), and a car further than
// DRAW is hidden. A car's build changes its mesh at most once every REBUILD ms.
import { readDance, emotePose, EMOTES } from './dance.js'
import { buildCar } from './cars3d.js'
import * as THREE from './three.module.min.js'

export const DELAY = 120, EXTRAPOLATE = 300, STALE = 3000, GONE = 15000, KEEP = 24
export const DELAYS = [70, 1300] // ms: the least and most a stamped car is drawn behind
export const FINE = 110, TAG = 130 // metres
const { sin, cos, atan2, hypot, min, max, abs } = Math
const wrap = (a) => atan2(sin(a), cos(a))

// What world.js sends for the player's car: position, heading and velocity, plus the build so the others
// draw the right car. The bridge stamps seq and time and strips anything else. `dance` is optional:
// { emote: 'hop' | 'sway' | 'lights' | 'rev', invite: peerId, dscore } from dance.js (the player's own choice;
// dscore: the score so far in a dance-off with another player).
// `fight` is optional: { pvp: true } when this player lets other players shoot, and `shots`, the angles
// gunplay.js fire() returned as `aimed` since the last state (the others' games trace them: struck()).
export function stateOf(car, build, dance = null, fight = null) {
  const e = EMOTES.indexOf(dance?.emote)
  return { x: car.x, y: car.y, z: car.z, h: car.h, vx: car.vx ?? 0, vz: car.vz ?? 0, build, ...(car.air ? { air: true } : {}),
    ...(e > 0 ? { emote: e } : {}), ...(dance?.invite ? { invite: dance.invite } : {}), ...(Number.isInteger(dance?.dscore) ? { dscore: dance.dscore } : {}),
    ...(fight?.pvp ? { pvp: true } : {}), ...(fight?.shots?.length ? { shots: fight.shots.slice(0, 4) } : {}) }
}

// Where a car is at local time t, from its buffered states [{ at, x, y, z, h, vx, vz }] (oldest first).
export function sample(states, t) {
  if (!states.length) return null
  const last = states.at(-1)
  if (t >= last.at) {
    const ahead = min(t - last.at, EXTRAPOLATE) / 1000
    return { x: last.x + last.vx * ahead, y: last.y, z: last.z + last.vz * ahead, h: last.h, speed: hypot(last.vx, last.vz) }
  }
  let i = states.length - 1
  while (i > 0 && states[i - 1].at > t) i--
  if (i === 0) { const f = states[0]; return { x: f.x, y: f.y, z: f.z, h: f.h, speed: hypot(f.vx, f.vz) } }
  const a = states[i - 1], b = states[i], span = max(1, b.at - a.at), k = (t - a.at) / span
  // Put somewhere else (a reset, a tow): it is there at once, not dragged through the buildings between.
  if (hypot(b.x - a.x, b.z - a.z) > 25 + (max(hypot(a.vx, a.vz), hypot(b.vx, b.vz)) * span) / 500)
    return { x: a.x, y: a.y, z: a.z, h: a.h, speed: 0 }
  // Along a curve that leaves a and meets b at the speeds they were sent with (cubic Hermite).
  const s = span / 1000, k2 = k * k, k3 = k2 * k, h1 = 2 * k3 - 3 * k2 + 1, h2 = k3 - 2 * k2 + k, h3 = 3 * k2 - 2 * k3, h4 = k3 - k2
  const curve = (p, q, u, v) => h1 * p + h2 * s * u + h3 * q + h4 * s * v
  const speed = hypot(a.vx + (b.vx - a.vx) * k, a.vz + (b.vz - a.vz) * k)
  return {
    x: curve(a.x, b.x, a.vx, b.vx), y: a.y + (b.y - a.y) * k, z: curve(a.z, b.z, a.vz, b.vz),
    h: a.h + wrap(b.h - a.h) * k, speed, turn: wrap(b.h - a.h) / s, slowing: (hypot(a.vx, a.vz) - hypot(b.vx, b.vz)) / s,
  }
}

// When a state was sent, on our clock (see the head of this file). Keeps the smallest gap of the last five
// to ten seconds, so a line that settles at a longer delay is followed within that time.
function timed(c, u, t) {
  if (!Number.isFinite(u.t)) return t
  const gap = t - u.t
  if (c.low === undefined || abs(gap - c.low) > 10000) { c.low = c.lowNext = gap; c.lowAt = t; c.late = 0; c.every = 50; c.delay = DELAY; c.sent = u.t }
  c.lowNext = min(c.lowNext, gap)
  c.low = min(c.low, gap)
  if (t - c.lowAt > 5000) { c.low = c.lowNext; c.lowNext = gap; c.lowAt = t }
  const late = gap - c.low, every = clamp(u.t - c.sent, 20, 1500)
  c.sent = u.t
  // The lateness falls slowly and rises at once; the spacing is followed both ways.
  c.late = max(late, c.late - 0.01 * every)
  c.every += (every - c.every) * 0.25
  return u.t + c.low
}
const clamp = (v, a, b) => max(a, min(b, v))

// A driver's name over the car: a small plate that keeps its size on the screen.
function plate(text, colour) {
  if (!globalThis.document?.createElement) return null
  const c = document.createElement('canvas')
  c.width = 512; c.height = 96
  const g = c.getContext('2d')
  if (!g) return null
  g.font = '700 44px system-ui, sans-serif'
  const w = min(500, g.measureText(text).width + 56)
  g.fillStyle = 'rgba(10,14,20,.72)'
  g.beginPath(); g.roundRect?.((512 - w) / 2, 10, w, 72, 20); g.fill()
  g.fillStyle = colour
  g.fillRect((512 - w) / 2 + 14, 28, 8, 36)
  g.fillStyle = '#fff'
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text, 262, 48, 470)
  const map = new THREE.CanvasTexture(c)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, sizeAttenuation: false, fog: false }))
  s.scale.set(0.26, 0.049, 1)
  s.renderOrder = 20
  return s
}
const unplate = (s) => { s?.material?.map?.dispose?.(); s?.material?.dispose?.() }

// The front wheels, -1..1, from how fast the car is turning: the state sent has no steering in it.
export const steerOf = (p) => max(-1, min(1, Math.atan((2.6 * (p.turn ?? 0)) / max(4, p.speed)) / 0.6))
export const REBUILD = 3000 // ms between two rebuilds of one car
export const DRAW = 900 // metres: further cars are not drawn (nor built)
export function createMeshCars({ scene, build = buildCar, now = () => performance.now(), detail = 2, tag = null } = {}) {
  const cars = new Map() // id -> { states, mesh (the one drawn), models: [near, far], look, seen }
  function scrap(c) {
    for (const m of c.models ?? []) if (m) { scene?.remove(m); m.userData.dispose?.() }
    c.models = [null, null]
    c.mesh = null
  }
  function drop(id) {
    const c = cars.get(id)
    if (!c) return
    scrap(c)
    if (c.plate) { scene?.remove(c.plate); unplate(c.plate) }
    cars.delete(id)
  }
  return {
    message(m) {
      if (!m || typeof m.type !== 'string') return
      if (m.type === 'mesh-leave' || m.type === 'mesh-kicked') return drop(m.id)
      if (m.type !== 'mesh-car' || typeof m.id !== 'string' || !m.u) return
      const u = m.u, t = now()
      let c = cars.get(m.id)
      if (!c) cars.set(m.id, (c = { states: [], mesh: null, models: [null, null], look: '', seen: t, packets: 0 }))
      c.seen = t
      c.packets = (c.packets ?? 0) + 1
      c.dance = readDance(u)
      c.pvp = u.pvp === true
      const at = max(timed(c, u, t), (c.states.at(-1)?.at ?? -Infinity) + 1)
      c.states.push({ at, x: u.x, y: u.y, z: u.z, h: u.h, vx: u.vx, vz: u.vz })
      if (c.states.length > KEEP) c.states.shift()
      // The build it wants; frame() builds it when the car is near enough and it is its turn.
      if (u.build) { c.want = JSON.stringify(u.build); c.build = u.build }
      else if (!c.want && c.packets > 40) c.want = '{}' // it never came: a plain car is better than none
    },
    frame({ dt = 0.016, night = 0, clock = 0, ground = null, from = null } = {}) {
      const t = now()
      let builds = 1 // a frame's budget
      for (const [id, c] of cars) {
        if (t - c.seen > GONE) { drop(id); continue }
        // Far enough behind to have a state on both sides nearly always, changed little by little, so a car is never seen to jump when its connection changes.
        if (c.delay !== undefined) c.delay += clamp((clamp(c.every * 1.15 + c.late + 15, ...DELAYS) - c.delay) * min(1, dt * 1.5), -60 * dt, 500 * dt)
        const p = sample(c.states, t - (c.delay ?? DELAY))
        if (!p) continue
        const away = from ? hypot(p.x - from.x, p.z - from.z) : 0, near = away < DRAW
        // The full model close by, the light one further off; both are kept, so passing back and forth costs nothing.
        c.fine = detail < 2 ? false : away < (c.fine ? FINE * 1.3 : FINE)
        const lod = c.fine || detail < 2 ? 0 : 1
        // A new build (or the first): a new mesh, at most once every REBUILD ms a car (a changing build
        // cannot make every page rebuild a car 20 times a second), one a frame, and only for a car in range.
        if (near && builds > 0 && c.want && c.want !== c.look && (!c.mesh || t - (c.built ?? -Infinity) >= REBUILD)) {
          builds--
          c.built = t
          scrap(c)
          c.mesh = c.models[lod] = build(c.build ?? {}, { detail: lod ? 1 : detail })
          scene?.add(c.mesh)
          c.look = c.want
        } else if (near && c.mesh && c.mesh !== c.models[lod]) {
          if (!c.models[lod] && builds > 0) { builds--; c.models[lod] = build(c.build ?? {}, { detail: lod ? 1 : detail }); scene?.add(c.models[lod]) }
          if (c.models[lod]) { c.mesh.visible = false; c.mesh = c.models[lod] }
        }
        if (!c.mesh) continue
        c.mesh.visible = near && t - c.seen < STALE
        const named = tag && c.mesh.visible && away < TAG
        if (c.plate && c.platePvp !== c.pvp) {
          scene?.remove(c.plate)
          unplate(c.plate)
          c.plate = null
        }
        if (named && !c.plate) {
          c.plate = plate(tag(id), c.pvp ? '#ff5d5d' : '#31eac4')
          c.platePvp = c.pvp
          if (c.plate) scene?.add(c.plate)
        }
        if (c.plate) c.plate.visible = !!named
        if (!c.mesh.visible) continue
        const y = Number.isFinite(p.y) ? p.y : ground?.(p.x, p.z) ?? 0
        // A car dancing (dance.js emotePose): a hop, a sway, a light show or revs on the beat.
        const pose = c.dance?.emote ? emotePose(c.dance.emote, clock) : null
        c.mesh.position.set(p.x, y + 0.07 + (pose?.lift ?? 0), p.z)
        c.mesh.rotation.set(pose?.pitch ?? 0, -p.h, pose?.roll ?? 0, 'YXZ')
        if (c.plate) c.plate.position.set(p.x, y + 2.9, p.z)
        // The brake lamps follow the speed. A car doing 'rev' spins its wheels where it stands.
        c.mesh.userData.update?.({ speed: c.dance?.emote === 'rev' ? 9 : p.speed, steer: steerOf(p), brake: (p.slowing ?? 0) > 3, lights: night > 0.3 || pose?.lights === 1, time: clock, dt })
      }
    },
    get count() { return cars.size },
    list() {
      const t = now()
      return [...cars].map(([id, c]) => { const s = c.states.at(-1); return { id, x: s?.x, z: s?.z, speed: s ? hypot(s.vx, s.vz) : 0, age: t - c.seen, dance: c.dance ?? {}, pvp: !!c.pvp } })
    },
    dispose() { for (const id of [...cars.keys()]) drop(id) },
  }
}
