// People on foot where the cars are: running across the freeways, walking along their shoulders, and the
// recyclers who pull their trolleys along the kerb.
//
// Crossing a freeway on foot is a real and deadly thing in Gauteng. HOTSPOTS are the stretches the traffic police and
// road reports name for it (N1 Samrand to Buccleuch, Freedom Park to Orange Farm and Sefako Makgatho to
// Hammanskraal; R21 Olifantsfontein to Boksburg; N12 past Slovo Park and Eldorado Park; N3 at Barry Marais): there it is
// common, elsewhere now and then and only where people live near. They wait for a gap, run, climb the barrier in the
// middle and wait again. Ordinary traffic brakes for them. They judge a car as if it kept to about 100, so one coming
// much faster is on them before they are over: walkers.js does the rest. All grown-ups.
//
//   const crossers = createCrossers({ scene, city, ground, walkers, random })
//   crossers.frame(dt, { car, traffic, night, wet, quiet })  -> [{ road, kind }] when somebody sets out ahead
//   crossers.spawn(kind, x, z)      put one out now near a point ('cross', 'walk', 'recycler'); tests, tools
//   crossers.moving                 the instanced trolleys, for instanceCull.js
import * as THREE from './three.module.min.js'
import { along, flags as F } from './roam.js'
import { Kit, paint, srgb } from './kit.js'
const { abs, cos, hypot, max, min, sin, PI } = Math

// road: its number; from, to: [lat, lon]; the zone reaches REACH metres either side of the line between them.
export const HOTSPOTS = [
  { road: 'N1', from: [-25.915, 28.16], to: [-26.055, 28.107] },
  { road: 'N1', from: [-26.32, 27.925], to: [-26.48, 27.865] },
  { road: 'N1', from: [-25.68, 28.279], to: [-25.41, 28.297] },
  { road: 'R21', from: [-25.955, 28.255], to: [-26.19, 28.222] },
  { road: 'N12', from: [-26.275, 27.95], to: [-26.325, 27.86] },
  { road: 'N3', from: [-26.25, 28.14], to: [-26.36, 28.21] },
]
export const REACH = 2500
export const JUDGED = 27.8 // m/s: how fast they take a car to be coming, at most
const MOST = 5 // people on a freeway at once
const GAP = { hot: [7, 16], near: [40, 90] }, KERB = [18, 40]
export const TROLLEY_RADIUS = 1.5 // soft slow-obstacle radius in traffic.stops
export const TROLLEY_CLIP_DIST = 2.15 // metres from car centre that clips a trolley
export const TROLLEY_OFFENCE = { stars: 1, fine: 180 }
const RECYCLER_SHOUTS = [
  '“YOH! Watch my trolley, boss — that is my whole day’s cans!”',
  '“Eish! Easy on the kerb, driver! My load!”',
  '“Haibo! You scattered all my cardboard!”',
]

export const freeway = (e) => e.kind === 0 && !e.lift && !(e.flags & (F.link | F.tunnel | F.bridge))
const street = (e) => e.kind >= 3 && e.kind <= 6 && !e.lift && e.len > 60 && !(e.flags & (F.link | F.tunnel | F.bridge | F.unpaved | F.roundabout))

// The way across from the left verge at s metres along e: null where the two carriageways do not lie side by side at
// ground level, or something is in the way. gate(e, at): makes the 'go' of a leg. walls(x, z, reach): the barriers and
// guardrails that stand there (highway.js); without it one is taken to stand in the middle.
export function crossing(city, ground, e, s, gate = () => undefined, walls = null) {
  if (!freeway(e) || !(e.flags & F.oneway)) return null
  const a = along(e, s, {}), rx = cos(a.h), rz = sin(a.h), w = e.width / 2, at = (d) => ({ x: a.x + rx * d, z: a.z + rz * d })
  let other = null
  for (const reach of [w + 6, w + 14, w + 24]) {
    const p = at(reach), hit = city.nearestRoad(p.x, p.z, 12, (o) => o !== e && freeway(o))
    if (hit && hit.e !== e && cos(hit.h - a.h) < -0.85) { other = hit; break }
  }
  if (!other) return null
  const across = (other.x - a.x) * rx + (other.z - a.z) * rz, w2 = other.e.width / 2, gap = across - w - w2
  // Under a metre: a concrete barrier between touching lanes, as at Midrand. They stand pressed against it.
  if (gap < -0.8 || gap > 32) return null
  const mid = w + gap / 2, far = across + w2, start = at(-w - 3.4), end = at(far + 3.4), y = ground(a.x, a.z)
  for (const p of [start, end]) if (city.offRoad(p.x, p.z) < 0.5 || city.inBuilding(p.x, p.z) || abs(ground(p.x, p.z) - y) > 1.6) return null
  const middle = at(mid)
  if (gap > 2.2 && city.offRoad(middle.x, middle.z) <= 0) return null // a third carriageway or a slip road runs there
  // Where the barriers cut the way over, in metres from the middle of the near carriageway.
  let over = [mid]
  if (walls) {
    over = []
    for (const q of walls(middle.x, middle.z, far - mid + 8)) {
      const ax = q.ax - a.x, az = q.az - a.z, bx = q.bx - a.x, bz = q.bz - a.z, fa = ax * rz - az * rx, fb = bx * rz - bz * rx
      if (fa * fb > 0 || fa === fb) continue
      const t = fa / (fa - fb), d = (ax + (bx - ax) * t) * rx + (az + (bz - az) * t) * rz
      if (d < -w - 4 || d > far + 4) continue
      if (d < w - 1 || d > far - 2 * w2 + 1) return null // a guardrail along the verge
      if (!over.some((o) => abs(o - d) < 1.4)) over.push(d)
    }
    over.sort((p, q) => p - q)
  }
  // To the first barrier at a run, over each, then wait again. No barrier: they wait in the middle.
  const middles = over.length ? over.flatMap((d, i) => [i ? at(d - 0.75) : null, { ...at(d + 0.75), climb: 0.95 }]).filter(Boolean) : [at(mid + 0.4)]
  const off = at(far + 24)
  return {
    y, h: a.h, x: a.x, z: a.z,
    path: [start, { ...at((over[0] ?? mid) - 0.75), run: true, go: gate(e, a, w), look: a.h + PI }, ...middles,
      { ...end, run: true, go: gate(other.e, other, w2), look: a.h }, city.inBuilding(off.x, off.z) || city.offRoad(off.x, off.z) < 0.5 ? at(far + 6) : off],
  }
}
// Whether they think they can make it: need seconds to cross, everyone's distance along the road and speed.
// error: how well this person judges the player's car, 1 exactly right.
export function clear(need, cars, player = null, error = 1) {
  for (const c of cars) if (c.d > -4 && c.d / max(c.v, 1) < need + 1.2) return false
  if (player && player.d > -4 && player.d < 400) {
    if (player.v < 2) return player.d > 6
    if (player.d / min(player.v, JUDGED) < need * error) return false
  }
  return true
}

function trolleyKit() {
  // A flat steel trolley on small wheels under a bulk bag of cans, plastic and card, taller than the man.
  const k = new Kit(), bag = srgb('#d8d6cc'), dirty = srgb('#b9b5a6'), steel = srgb('#5b6167'), card = srgb('#a77d4e')
  k.box(1.05, 0.07, 1.7, 0, 0.26, 0, steel)
  for (const x of [-0.42, 0.42]) for (const z of [-0.6, 0.6]) k.at(new THREE.Matrix4().makeRotationZ(PI / 2).setPosition(x, 0.12, z), () => k.lathe([[0.01, -0.035, steel], [0.05, -0.035, srgb('#1d1e20')], [0.12, -0.03, srgb('#1d1e20')], [0.12, 0.03, srgb('#1d1e20')], [0.05, 0.035, steel], [0.01, 0.035, steel]], 14))
  for (const x of [-0.36, 0.36]) k.tube([x, 0.3, 0.85], [x * 0.7, 1.0, 1.55], 0.022, steel, 5)
  k.tube([-0.25, 1.0, 1.55], [0.25, 1.0, 1.55], 0.022, steel, 5)
  // The bag: a square sack bulging with what is in it, creased, with its loops at the corners.
  const N = 28, H = [0.3, 0.42, 0.62, 0.85, 1.1, 1.35, 1.55, 1.68, 1.74], R = [0.86, 0.97, 1.03, 1.07, 1.08, 1.05, 1, 0.92, 0.8]
  const at = (i, j) => {
    const a = (i / N) * 2 * PI, c = cos(a), s = sin(a), r = R[j] * (1 + 0.035 * sin(5 * a + j * 1.7) + 0.02 * sin(11 * a - j * 2.3)) / Math.pow(Math.pow(abs(c), 5) + Math.pow(abs(s), 5), 0.2)
    return [c * r * 0.52, H[j] + 0.02 * sin(3 * a + j), s * r * 0.74 - 0.05]
  }
  for (let j = 0; j + 1 < H.length; j++) for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * 2 * PI, n = (q, r) => { const t = (q / N) * 2 * PI, c = cos(t), s = sin(t); return [Math.sign(c) * Math.pow(abs(c), 1.6), (r - 4) * 0.09, Math.sign(s) * Math.pow(abs(s), 1.6)] }
    k.face(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [cos(a), 0, sin(a)], j < 1 ? dirty : bag, 0, [n(i, j), n(i + 1, j), n(i + 1, j + 1), n(i, j + 1)])
  }
  for (let i = 0; i < N; i++) k.fan([0, 1.8, -0.05], at(i, 8), at(i + 1, 8), [0, 1, 0], srgb('#8f8a78'))
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.tube([x * 0.36, 1.7, z * 0.52 - 0.05], [x * 0.46, 1.95, z * 0.6 - 0.05], 0.02, srgb('#2f5fa0'), 4)
  // What it is full of: bottles, tins and flattened boxes.
  const junk = ['#7fb7c9', '#c9483a', '#e8e6dc', '#3b8f5a', '#d9dde0', '#e0b23a'].map(srgb)
  for (let i = 0; i < 34; i++) {
    const x = -0.34 + ((i * 0.377) % 0.68), z = -0.58 + ((i * 0.613) % 1.05), t = i * 2.4, y = 1.78 + ((i * 0.29) % 0.16)
    k.tube([x, y, z], [x + sin(t) * 0.2, y + 0.05 + (i % 4) * 0.03, z + cos(t) * 0.2], 0.045, junk[i % 6], 7, 0, i % 2 ? 0.02 : 0.045)
  }
  for (let i = 0; i < 4; i++) k.box(0.02, 0.8 - i * 0.08, 1.15 - i * 0.1, 0.565 + i * 0.025, 0.31, -0.05, i % 2 ? card : srgb('#b98f60'))
  return k
}

export function createCrossers({ scene, city, ground, walkers, random = Math.random, world = null, walls = null }) {
  const zones = world ? HOTSPOTS.map((h) => ({ ...h, a: world(...h.from), b: world(...h.to), name: new RegExp('(^|\\W)' + h.road + '(\\W|$)') })) : []
  const out = [], pulling = [], trolley = new THREE.InstancedMesh(trolleyKit().geometry(), paint, 6), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
  Object.assign(trolley, { name: 'trolley', count: 0, castShadow: true, receiveShadow: true, frustumCulled: false })
  scene?.add(trolley)
  let wait = 6, kerb = 10, look = 0, here = null, serial = 0, env = { car: null, traffic: null }
  const between = ([a, b]) => a + (b - a) * random()
  const hot = (e, x, z) => zones.some((h) => {
    if (!h.name.test(e.name)) return false
    const dx = h.b[0] - h.a[0], dz = h.b[1] - h.a[1], t = max(0, min(1, ((x - h.a[0]) * dx + (z - h.a[1]) * dz) / (dx * dx + dz * dz)))
    return hypot(x - h.a[0] - dx * t, z - h.a[1] - dz * t) < REACH
  })
  // Houses within a couple of hundred metres: somebody has a reason to cross.
  const lived = (x, z) => { for (let k = 0; k < 8; k++) for (const r of [90, 180]) { const a = (k / 8) * 2 * PI; if (city.cell(Math.floor((x + sin(a) * r) / 25), Math.floor((z + cos(a) * r) / 25))?.walls.length) return true } return false }

  function gate(e, at, half) {
    const f = [sin(at.h), -cos(at.h)], r = [cos(at.h), sin(at.h)], error = 0.55 + 0.6 * random()
    let next = 0, waited = 0
    return (p, dt) => {
      waited += dt
      if ((next -= dt) > 0) return false
      next = 0.15 + 0.1 * random()
      const { car, traffic } = env, near = []
      // Metres still to come before it is level with them; null when it is on another road.
      const seen = (x, z, vx, vz) => { const dx = x - p.x, dz = z - p.z, side = (x - at.x) * r[0] + (z - at.z) * r[1]; return abs(side) < half + 1.5 && vx * f[0] + vz * f[1] > -1 ? -(dx * f[0] + dz * f[1]) : null }
      if (traffic) for (let i = 0; i < traffic.n; i++) {
        if (abs(traffic.x[i] - p.x) > 260 || abs(traffic.z[i] - p.z) > 260) continue
        const h = traffic.h[i], s = traffic.v[i], d = seen(traffic.x[i], traffic.z[i], sin(h) * s, -cos(h) * s)
        if (d !== null) near.push({ d, v: s })
      }
      const d = car ? seen(car.x, car.z, car.vx, car.vz) : null
      // Nobody waits for ever: after a while a smaller gap will do.
      return clear((2 * half) / p.run + 0.3 - min(1.4, waited * 0.05), near, d === null ? null : { d, v: hypot(car.vx, car.vz) }, error)
    }
  }
  function cross(e, s) {
    const c = crossing(city, ground, e, s, gate, walls)
    if (!c) return false
    const n = min(MOST - out.length, random() < 0.5 ? 1 : random() < 0.7 ? 2 : 3)
    let made = 0
    for (let k = 0; k < n; k++) {
      const o = (k - (n - 1) / 2) * 1.3, slide = (p) => ({ ...p, x: p.x + sin(c.h) * o, z: p.z - cos(c.h) * o })
      const own = k ? crossing(city, ground, e, s, gate, walls)?.path : c.path
      const p = own && walkers.send(e, own.map(slide), { act: 0 })
      if (p) { p.run *= 1.05; out.push({ p, id: 'cross:' + ++serial, stop: null }); made++ }
    }
    return made > 0
  }
  function stroll(e, s) {
    // Along the shoulder, facing the traffic, for a taxi or the next bridge.
    const path = []
    for (let k = 0; k < 9; k++) {
      const d = s - k * 14
      if (d < 0) break
      const a = along(e, d, {}), o = e.width / 2 + 2.3, x = a.x - cos(a.h) * o, z = a.z - sin(a.h) * o
      if (city.offRoad(x, z) < 0.2 || city.inBuilding(x, z)) break
      path.push({ x, z })
    }
    const p = path.length > 2 && walkers.send(e, path, { act: random() < 0.3 ? 1 : 0 })
    if (p) out.push({ p, id: 'walk:' + ++serial, stop: null })
    return !!p
  }
  function recycler(e, s) {
    if (pulling.length >= 3) return false
    const from = along(e, s, {})
    if (pulling.some((t) => hypot(t.x - from.x, t.z - from.z) < 90)) return false
    const path = []
    for (let d = s; d < e.len - 6 && path.length < 14; d += 11) {
      const a = along(e, d, {}), o = e.width / 2 + 0.75, x = a.x - cos(a.h) * o, z = a.z - sin(a.h) * o
      if (city.inBuilding(x, z)) break
      path.push({ x, z, pace: 0.8 })
    }
    const p = path.length > 3 && walkers.send(e, path, { figure: random() < 0.5 ? 'worker' : 'scrawny', top: [0xd9622b, 0x3e4a57, 0x6d6a58, 0x2b5c8a][Math.floor(random() * 4)], legs: 0x34383d })
    if (p) pulling.push({ p, id: 'trolley:' + ++serial, x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, spin: 0, tilt: 0, hit: false, stop: null })
    return !!p
  }
  function site(kind, x, z, reach) {
    const hit = city.nearestRoad(x, z, reach, kind === 'recycler' ? street : freeway)
    if (!hit || !(kind === 'recycler' ? street : freeway)(hit.e)) return false
    const s = max(0, hit.s)
    return kind === 'cross' ? cross(hit.e, s) : kind === 'walk' ? stroll(hit.e, s) : recycler(hit.e, min(s, hit.e.len * 0.4))
  }
  const tiltQ = new THREE.Quaternion(), rollAxis = new THREE.Vector3(0, 0, 1)
  function drawTrolleys(dt = 0) {
    let n = 0
    for (const t of pulling) {
      const { p } = t
      if (t.hit) {
        // Knocked/scattered physics: slides, spins and tilts over to rest on the verge.
        t.x += t.vx * dt
        t.z += t.vz * dt
        t.h += t.spin * dt
        const drag = max(0, 1 - 2.6 * dt)
        t.vx *= drag; t.vz *= drag; t.spin *= drag
        t.tilt = min(1.25, t.tilt + 3.2 * dt)
      } else if (p.state === 'up') {
        // Behind him, turning after him.
        const dx = p.x - t.x, dz = p.z - t.z, d = hypot(dx, dz)
        if (d > 1.62) { t.x = p.x - (dx / d) * 1.62; t.z = p.z - (dz / d) * 1.62; t.h = Math.atan2(dx, -dz) }
      }
      q.setFromAxisAngle(up, PI - t.h)
      if (t.tilt > 0) { tiltQ.setFromAxisAngle(rollAxis, t.tilt); q.multiply(tiltQ) }
      trolley.setMatrixAt(n++, m.compose(v.set(t.x, ground(t.x, t.z), t.z), q, one))
    }
    if (n || trolley.count) trolley.instanceMatrix.needsUpdate = true
    trolley.count = n
  }
  return {
    moving: [trolley], out, pulling,
    spawn: (kind, x, z) => site(kind, x, z, 60),
    frame(dt, { car, traffic = null, night = 0, wet = 0, quiet = false }) {
      env.car = car; env.traffic = traffic
      const news = []
      if ((look -= dt) <= 0) {
        look = 1
        const r = city.nearestRoad(car.x, car.z, 45, freeway)
        here = r && freeway(r.e) ? { e: r.e, hot: hot(r.e, car.x, car.z) } : null
        if (here && !here.hot && !lived(car.x, car.z)) here = null
      }
      const v = hypot(car.vx, car.vz), ux = v > 3 ? car.vx / v : sin(car.h), uz = v > 3 ? car.vz / v : -cos(car.h)
      if (here && !quiet && out.length < MOST && (wait -= dt * (1 + 0.4 * night) * (1 - 0.5 * wet)) <= 0) {
        wait = 2 // look again soon if there is nowhere here
        const d = min(300, 130 + v * 4.5), x = car.x + ux * d, z = car.z + uz * d, kind = random() < 0.75 ? 'cross' : 'walk'
        if (site(kind, x, z, 40)) { wait = between(here.hot ? GAP.hot : GAP.near); news.push({ kind, road: here.e.name.split(' ')[0] || 'freeway' }) }
      }
      if (!here && !quiet && night < 0.6 && wet < 0.5 && (kerb -= dt) <= 0) {
        kerb = between(KERB)
        const a = random() * 2 * PI, d = 70 + random() * 90
        if (!site('recycler', car.x + sin(a) * d, car.z - cos(a) * d, 40)) kerb = 3
      }
      // Traffic stops for whoever is on the tar.
      for (let i = out.length - 1; i >= 0; i--) {
        const o = out[i], leg = o.p.path?.[o.p.leg], onTar = !o.p.gone && ((leg?.run && leg.off) || (o.p.state !== 'up' && city.offRoad(o.p.x, o.p.z) <= 0))
        if (onTar && traffic) {
          if (!o.stop) traffic.stops.push((o.stop = { id: o.id, x: 0, y: 0, z: 0, radius: 2.4 }))
          o.stop.x = o.p.x; o.stop.z = o.p.z; o.stop.y = ground(o.p.x, o.p.z)
        } else if (o.stop) { traffic.stops = traffic.stops.filter((s) => s !== o.stop); o.stop = null }
        if (o.p.gone || o.p.leg >= o.p.path.length) { if (o.stop) traffic.stops = traffic.stops.filter((s) => s !== o.stop); out.splice(i, 1) }
      }
      // Kerb recycler trolleys: register as soft slow-obstacles in traffic.stops + knock/scatter physics if clipped!
      for (let i = pulling.length - 1; i >= 0; i--) {
        const t = pulling[i]
        if (t.p.gone) {
          if (t.stop && traffic?.stops) traffic.stops = traffic.stops.filter((s) => s !== t.stop)
          pulling.splice(i, 1)
          continue
        }
        const ty = ground(t.x, t.z)
        // Check clip against player car (only if on same elevation & moving).
        if (!t.hit && car && v > 2.2 && (!Number.isFinite(car.y) || abs(car.y - ty) < 2.4)) {
          const dx = t.x - car.x, dz = t.z - car.z, dist = hypot(dx, dz)
          if (dist < TROLLEY_CLIP_DIST && dist > 1e-4) {
            t.hit = true
            const nx = dx / dist, nz = dz / dist
            const push = min(14, max(4.5, v * 0.65))
            t.vx = nx * push + ux * push * 0.45
            t.vz = nz * push + uz * push * 0.45
            t.spin = (nx * uz - nz * ux >= 0 ? 1 : -1) * (4 + random() * 3)
            if (Number.isFinite(car.vx) && Number.isFinite(car.vz)) {
              car.vx *= 0.88
              car.vz *= 0.88
            }
            if (t.p.state === 'up') { t.p.fear = max(t.p.fear ?? 0, 3); t.p.fx = car.x; t.p.fz = car.z; t.p.act = 7 }
            news.push({
              kind: 'trolley-hit',
              road: '',
              guilt: true,
              offence: { ...TROLLEY_OFFENCE },
              shout: RECYCLER_SHOUTS[Math.floor(random() * RECYCLER_SHOUTS.length) % RECYCLER_SHOUTS.length],
              x: t.x,
              z: t.z,
            })
          }
        }
        if (traffic?.stops) {
          if (!t.stop) traffic.stops.push((t.stop = { id: t.id, x: t.x, y: ty, z: t.z, radius: TROLLEY_RADIUS, soft: true }))
          t.stop.x = t.x; t.stop.y = ty; t.stop.z = t.z
        }
      }
      drawTrolleys(dt)
      return news
    },
    clear() {
      if (env.traffic?.stops) {
        env.traffic.stops = env.traffic.stops.filter((s) => !out.some((o) => o.stop === s) && !pulling.some((t) => t.stop === s))
      }
      out.length = pulling.length = 0; trolley.count = 0; here = null
    },
    dispose() { scene?.remove(trolley); trolley.geometry.dispose(); trolley.dispose() },
  }
}
