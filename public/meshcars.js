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
// A car is drawn DELAY ms behind the newest state it sent, between the two states either side, so 10-20
// updates a second look smooth. Past its newest state it runs on at its last velocity for up to
// EXTRAPOLATE ms, then waits. A car silent for STALE ms is hidden, and removed after GONE ms or on
// mesh-leave / mesh-kicked. Timing uses the local clock on arrival, never the sender's clock.
//
// A world holds 70 players. A car's mesh is built only once it comes within DRAW metres of `from`, at
// most one build a frame (joining a full world never builds 69 cars in one frame), and a car further than
// DRAW is hidden. A car's build changes its mesh at most once every REBUILD ms.
import { readDance, emotePose, EMOTES } from './dance.js'
import { buildCar } from './cars3d.js'

export const DELAY = 120, EXTRAPOLATE = 300, STALE = 3000, GONE = 15000, KEEP = 12
const { sin, cos, atan2, hypot, min, max } = Math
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
  const a = states[i - 1], b = states[i], k = (t - a.at) / max(1, b.at - a.at)
  return {
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k,
    h: a.h + wrap(b.h - a.h) * k, speed: hypot(a.vx + (b.vx - a.vx) * k, a.vz + (b.vz - a.vz) * k),
  }
}

export const REBUILD = 3000 // ms between two rebuilds of one car
export const DRAW = 900 // metres: further cars are not drawn (nor built)
export function createMeshCars({ scene, build = buildCar, now = () => performance.now(), detail = 2 } = {}) {
  const cars = new Map() // id -> { states, mesh, look, seen }
  function drop(id) {
    const c = cars.get(id)
    if (!c) return
    if (c.mesh) { scene?.remove(c.mesh); c.mesh.userData.dispose?.() }
    cars.delete(id)
  }
  return {
    message(m) {
      if (!m || typeof m.type !== 'string') return
      if (m.type === 'mesh-leave' || m.type === 'mesh-kicked') return drop(m.id)
      if (m.type !== 'mesh-car' || typeof m.id !== 'string' || !m.u) return
      const u = m.u, t = now()
      let c = cars.get(m.id)
      if (!c) cars.set(m.id, (c = { states: [], mesh: null, look: '', seen: t }))
      c.seen = t
      c.dance = readDance(u)
      c.pvp = u.pvp === true
      c.states.push({ at: t, x: u.x, y: u.y, z: u.z, h: u.h, vx: u.vx, vz: u.vz })
      if (c.states.length > KEEP) c.states.shift()
      // The build it wants; frame() builds it when the car is near enough and it is its turn.
      if (u.build) { c.want = JSON.stringify(u.build); c.build = u.build }
      else c.want ??= '{}'
    },
    frame({ dt = 0.016, night = 0, clock = 0, ground = null, from = null } = {}) {
      const t = now()
      let builds = 1 // a frame's budget
      for (const [id, c] of cars) {
        if (t - c.seen > GONE) { drop(id); continue }
        const p = sample(c.states, t - DELAY)
        if (!p) continue
        const near = !from || hypot(p.x - from.x, p.z - from.z) < DRAW
        // A new build (or the first): a new mesh, at most once every REBUILD ms a car (a changing build
        // cannot make every page rebuild a car 20 times a second), one a frame, and only for a car in range.
        if (near && builds > 0 && c.want !== c.look && (!c.mesh || t - (c.built ?? -Infinity) >= REBUILD)) {
          builds--
          c.built = t
          if (c.mesh) { scene?.remove(c.mesh); c.mesh.userData.dispose?.() }
          c.mesh = build(c.build ?? {}, { detail })
          scene?.add(c.mesh)
          c.look = c.want
        }
        if (!c.mesh) continue
        c.mesh.visible = near && t - c.seen < STALE
        if (!c.mesh.visible) continue
        const y = Number.isFinite(p.y) ? p.y : ground?.(p.x, p.z) ?? 0
        // A car dancing (dance.js emotePose): a hop, a sway, a light show or revs on the beat.
        const pose = c.dance?.emote ? emotePose(c.dance.emote, clock) : null
        c.mesh.position.set(p.x, y + 0.07 + (pose?.lift ?? 0), p.z)
        c.mesh.rotation.set(pose?.pitch ?? 0, -p.h, pose?.roll ?? 0, 'YXZ')
        c.mesh.userData.update?.({ speed: p.speed, steer: 0, lights: night > 0.3 || pose?.lights === 1, time: clock, dt })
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
