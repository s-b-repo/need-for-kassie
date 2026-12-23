// Car-to-car impacts: which part of each car hit which, how hard, what that does to both, and what
// kind of crash it was. Pure logic, no three.js: world.js and roam.js feed it the cars and apply
// the results; cars3d.js draws the dents (userData.dents).
//
//   collide(a, b, opts?)  ->  null when the cars do not touch, else
//     { kind, striker, rel, point: [x, z], normal: [nx, nz], depth, a: part, b: part }
//     kind     'head-on' | 'rear-end' | 't-bone' | 'sideswipe' | 'glance'
//     striker  'a' or 'b': the car whose nose did the hitting in a t-bone or rear-end, else null
//     rel      closing speed at the point of contact, m/s (0 when the cars are already parting)
//     normal   from a towards b
//     part     { zone, at, dvx, dvz, dw, px, pz, damage }
//       zone   'front' | 'rear' | 'left' | 'right': the face of this car that was struck
//       at     where along that face, −1..1 (front and rear: left to right; sides: rear to front)
//       dvx, dvz, dw   the change in velocity (m/s) and in yaw rate (rad/s, the way heading turns)
//       px, pz         how far to move this car to separate the two (m)
//       damage         0..1 added to car.damage by this hit (before armour)
//   apply(car, part, { armour })  adds a part to a car: velocity, spin, separation, damage and the
//     dent in car.dents = { front, rear, left, right, at: { ... } }. Returns the damage added.
//   wrecked(car)  car.damage ≥ 1
//
// A car is { x, z, h, vx, vz, w, hw, hl, mass, tough }: position and velocity in game metres
// (x east, z south), heading h in radians (0 north, clockwise, forward = (sin h, −cos h)), yaw rate
// w, half width and half length of its footprint, mass relative to an ordinary 1.3 t car, and how
// well it stands up to a crash (the player's car 1, traffic 0.22, a KSS unit 0.4, armour more).
//
// The crash is a real impulse between two rigid boxes, with friction at the contact and each
// car's moment of inertia, so a blow behind a car's middle turns it as well as shoving it: a
// t-bone across the rear axle spins the car struck, which is how a pursuit stop works. The
// energy the crash takes out is shared by how stiff the two struck faces are: a bonnet and
// boot have crumple zones, a door has little behind it, so the car hit broadside takes about
// twice what the car that hit it takes.
const { abs, min, max, sin, cos } = Math

// How stiff each face is: the energy a face takes is shared inversely to this.
export const STIFF = { front: 1, rear: 0.85, left: 0.4, right: 0.4 }
export const ZONES = ['front', 'rear', 'left', 'right']
export const BOUNCE = 0.2 // coefficient of restitution of a car crash: most of the energy goes into metal
export const GRIP = 0.35 // friction between two car bodies at the contact
export const SPARE = 2.5 // m/s: a bump this slow costs nothing (parking, nudging)
export const TOUGH = 190 // energy per unit mass that wrecks a car of toughness 1 (game units)
export const MAX_SPIN = 3 // rad/s: the most one blow can add to a car's yaw rate

const fwd = (h) => [sin(h), -cos(h)]
const right = (h) => [cos(h), sin(h)]
const inertia = (c) => ((c.mass ?? 1) * ((2 * c.hl) ** 2 + (2 * c.hw) ** 2)) / 12
const cross = (rx, rz, jx, jz) => rx * jz - rz * jx // yaw torque of j at r, in the sense heading turns

function corners(c) {
  const [fx, fz] = fwd(c.h), [rx, rz] = right(c.h)
  return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([f, s]) => [c.x + fx * f * c.hl + rx * s * c.hw, c.z + fz * f * c.hl + rz * s * c.hw])
}
function project(points, [ax, az]) {
  let lo = Infinity, hi = -Infinity
  for (const [x, z] of points) {
    const d = x * ax + z * az
    lo = min(lo, d)
    hi = max(hi, d)
  }
  return [lo, hi]
}

// The part of convex polygon p inside convex polygon q (both wound the same way), by clipping p
// against each edge of q in turn.
function clip(p, q) {
  let out = p
  const turn = Math.sign(area(q)) || 1
  for (let i = 0; i < q.length && out.length; i++) {
    const [ax, az] = q[i], [bx, bz] = q[(i + 1) % q.length]
    const side = ([x, z]) => turn * ((bx - ax) * (z - az) - (bz - az) * (x - ax))
    const next = []
    for (let k = 0; k < out.length; k++) {
      const c = out[k], d = out[(k + 1) % out.length], sc = side(c), sd = side(d)
      if (sc >= 0) next.push(c)
      if (sc >= 0 !== sd >= 0) {
        const t = sc / (sc - sd)
        next.push([c[0] + (d[0] - c[0]) * t, c[1] + (d[1] - c[1]) * t])
      }
    }
    out = next
  }
  return out
}
function area(p) {
  let a = 0
  for (let i = 0; i < p.length; i++) { const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length]; a += x0 * z1 - x1 * z0 }
  return a / 2
}
function centroid(p) {
  const a = area(p)
  if (Math.abs(a) < 1e-9) return [p.reduce((s, q) => s + q[0], 0) / max(1, p.length), p.reduce((s, q) => s + q[1], 0) / max(1, p.length)]
  let cx = 0, cz = 0
  for (let i = 0; i < p.length; i++) {
    const [x0, z0] = p[i], [x1, z1] = p[(i + 1) % p.length], k = x0 * z1 - x1 * z0
    cx += (x0 + x1) * k
    cz += (z0 + z1) * k
  }
  return [cx / (6 * a), cz / (6 * a)]
}

// Separating-axis test of two footprints. Returns { normal (a → b), depth, point } or null.
export function overlap(a, b) {
  const ca = corners(a), cb = corners(b)
  let best = null
  for (const [owner, axis] of [['a', fwd(a.h)], ['a', right(a.h)], ['b', fwd(b.h)], ['b', right(b.h)]]) {
    const [a0, a1] = project(ca, axis), [b0, b1] = project(cb, axis)
    const depth = min(a1, b1) - max(a0, b0)
    if (depth <= 0) return null
    if (!best || depth < best.depth - 1e-9) {
      // Point the normal from a to b.
      const s = (b.x - a.x) * axis[0] + (b.z - a.z) * axis[1] >= 0 ? 1 : -1
      best = { owner, normal: [axis[0] * s, axis[1] * s], depth }
    }
  }
  // The contact: the middle of the patch where the two footprints overlap.
  const [px, pz] = centroid(clip(ca, cb))
  return { normal: best.normal, depth: best.depth, point: [px, pz] }
}

// The face of car c struck by a blow at (px, pz) from direction (dx, dz) (pointing away from c, at
// the other car), and where along that face it landed. The face is the one the point is nearest to,
// weighed by how squarely the blow comes at it, so a corner goes to the face it was hit across.
export function zoneOf(c, dx, dz, px = c.x, pz = c.z) {
  const [fx, fz] = fwd(c.h), [rx, rz] = right(c.h)
  const f = dx * fx + dz * fz, s = dx * rx + dz * rz
  const lf = (px - c.x) * fx + (pz - c.z) * fz, ls = (px - c.x) * rx + (pz - c.z) * rz
  const faces = [
    ['front', c.hl - lf, f, ls / c.hw],
    ['rear', c.hl + lf, -f, ls / c.hw],
    ['right', c.hw - ls, s, lf / c.hl],
    ['left', c.hw + ls, -s, lf / c.hl],
  ]
  let best = faces[0], score = Infinity
  for (const face of faces) {
    const k = max(0, face[1]) + 1.2 * (1 - face[2])
    if (k < score) { score = k; best = face }
  }
  return { zone: best[0], at: max(-1, min(1, best[3])) }
}

function kindOf(za, zb, rel, slide) {
  const end = (z) => z === 'front' || z === 'rear', side = (z) => z === 'left' || z === 'right'
  if (rel < 0.5 && slide > 1) return { kind: 'sideswipe', striker: null }
  if (side(za) && side(zb)) return { kind: 'sideswipe', striker: null }
  if (slide > 2.5 * rel && !(end(za) && end(zb))) return { kind: 'sideswipe', striker: null }
  if (za === 'front' && side(zb)) return { kind: 't-bone', striker: 'a' }
  if (zb === 'front' && side(za)) return { kind: 't-bone', striker: 'b' }
  if (za === 'front' && zb === 'front') return { kind: 'head-on', striker: null }
  if (za === 'front' && zb === 'rear') return { kind: 'rear-end', striker: 'a' }
  if (zb === 'front' && za === 'rear') return { kind: 'rear-end', striker: 'b' }
  return { kind: 'glance', striker: null }
}

export function collide(a, b, { bounce = BOUNCE, grip = GRIP } = {}) {
  if (abs(a.x - b.x) > a.hl + b.hl + 1 || abs(a.z - b.z) > a.hl + b.hl + 1) return null
  const touch = overlap(a, b)
  if (!touch) return null
  const [nx, nz] = touch.normal, [px, pz] = touch.point, tx = -nz, tz = nx
  const ma = a.mass ?? 1, mb = b.mass ?? 1, ia = inertia(a), ib = inertia(b)
  const rax = px - a.x, raz = pz - a.z, rbx = px - b.x, rbz = pz - b.z
  const wa = a.w ?? 0, wb = b.w ?? 0
  // Velocity of the contact point on each car, and b's relative to a.
  const vax = a.vx - wa * raz, vaz = a.vz + wa * rax, vbx = b.vx - wb * rbz, vbz = b.vz + wb * rbx
  const rvx = vbx - vax, rvz = vbz - vaz
  const vn = rvx * nx + rvz * nz, vt = rvx * tx + rvz * tz
  const rel = max(0, -vn), slide = abs(vt)
  const sa = zoneOf(a, nx, nz, px, pz), sb = zoneOf(b, -nx, -nz, px, pz)
  const { kind, striker } = kindOf(sa.zone, sb.zone, rel, slide)
  // Separate the two by inverse mass.
  const share = mb / (ma + mb)
  const part = (s, sx, sz) => ({ zone: s.zone, at: s.at, dvx: 0, dvz: 0, dw: 0, px: sx, pz: sz, damage: 0 })
  const out = {
    kind, striker, rel, point: [px, pz], normal: [nx, nz], depth: touch.depth,
    a: part(sa, -nx * touch.depth * share, -nz * touch.depth * share),
    b: part(sb, nx * touch.depth * (1 - share), nz * touch.depth * (1 - share)),
  }
  if (vn >= 0) return out
  // The normal impulse, with each car's turning about its middle.
  const kn = 1 / ma + 1 / mb + cross(rax, raz, nx, nz) ** 2 / ia + cross(rbx, rbz, nx, nz) ** 2 / ib
  const jn = (-(1 + bounce) * vn) / kn
  // Friction across the contact, no more than grip times the blow.
  const kt = 1 / ma + 1 / mb + cross(rax, raz, tx, tz) ** 2 / ia + cross(rbx, rbz, tx, tz) ** 2 / ib
  const jt = max(-grip * jn, min(grip * jn, -vt / kt))
  const jx = jn * nx + jt * tx, jz = jn * nz + jt * tz // the impulse on b; a gets the opposite
  out.a.dvx = -jx / ma; out.a.dvz = -jz / ma
  out.b.dvx = jx / mb; out.b.dvz = jz / mb
  out.a.dw = max(-MAX_SPIN, min(MAX_SPIN, -cross(rax, raz, jx, jz) / ia))
  out.b.dw = max(-MAX_SPIN, min(MAX_SPIN, cross(rbx, rbz, jx, jz) / ib))
  // The energy the crash takes out of the closing motion, less a parking bump's worth, shared by
  // the stiffness of the two faces and borne by each car's mass and toughness.
  const meff = 1 / kn
  const spent = 0.5 * meff * (vn * vn - SPARE * SPARE) * (1 - bounce * bounce)
  if (spent > 0) {
    const ka = 1 / STIFF[sa.zone], kb = 1 / STIFF[sb.zone]
    out.a.damage = min(1, (spent * (ka / (ka + kb))) / (ma * (a.tough ?? 1) * TOUGH))
    out.b.damage = min(1, (spent * (kb / (ka + kb))) / (mb * (b.tough ?? 1) * TOUGH))
  }
  return out
}

// Add one side of a collision to a car. armour (0..0.5, model.js spec.armour) stops that share of
// the damage. Velocity goes to vx, vz, spin to w (or to the key given), damage to damage, and the dent
// to car.dents. Returns the damage added.
export function apply(car, part, { armour = 0, spin = 'w', move = true } = {}) {
  if (!part) return 0
  car.vx += part.dvx
  car.vz += part.dvz
  if (spin) car[spin] = (car[spin] ?? 0) + part.dw
  if (move) { car.x += part.px; car.z += part.pz }
  const harm = part.damage * (1 - max(0, min(1, armour)))
  if (harm <= 0) return 0
  car.damage = min(1, (car.damage ?? 0) + harm)
  dent(car, part.zone, harm, part.at)
  return harm
}

// The dent in one face: a crash shows more than it costs, and the place it shows moves towards the
// latest blow, weighted by how hard each was.
export function dent(car, zone, harm, at = 0) {
  const d = (car.dents ??= { front: 0, rear: 0, left: 0, right: 0, at: { front: 0, rear: 0, left: 0, right: 0 } })
  const was = d[zone], add = min(1 - was, harm * 1.6)
  if (add <= 0) return d
  d.at[zone] = (d.at[zone] * was + at * add) / (was + add)
  d[zone] = was + add
  return d
}

export const wrecked = (car) => (car.damage ?? 0) >= 1

// The share of a car's speed left after a wreck: it rolls to a stop on what it had.
export function mend(car, k = 1) {
  const d = car.dents
  if (!d) return
  for (const z of ZONES) d[z] = max(0, d[z] * (1 - k))
  if (k >= 1) car.dents = null
}

// Toughness and mass the game uses, by what the car is. Kept here so both sides agree.
export const BUILT = {
  player: { mass: 1, tough: 1 },
  traffic: { mass: 1, tough: 0.22 },
  bakkie: { mass: 1.4, tough: 0.3 },
  taxi: { mass: 1.6, tough: 0.3 },
  lorry: { mass: 3, tough: 0.8 },
  unit: { mass: 1.15, tough: 0.4 },
  tactical: { mass: 1.5, tough: 0.6 },
  rhino: { mass: 4, tough: 3 },
}
// Crash mass and toughness for each vehicle index (model.js vehicles), by the body's tier: the
// minibus taxis are taxis, the bakkies are bakkies, the muscle saloon and bigger are lorries,
// and the hatchbacks, coupes and spinners are traffic.
export const VEHICLE_BUILT = [
  BUILT.taxi, BUILT.traffic, BUILT.traffic, BUILT.bakkie, BUILT.traffic,
  BUILT.taxi, BUILT.traffic, BUILT.traffic, BUILT.bakkie, BUILT.traffic,
  BUILT.traffic, BUILT.lorry, BUILT.lorry, BUILT.traffic, BUILT.lorry,
  BUILT.lorry, BUILT.bakkie,
  BUILT.traffic, { mass: 2.2, tough: 0.72 }, BUILT.bakkie, BUILT.lorry,
  BUILT.traffic,
]
