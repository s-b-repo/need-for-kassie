// What the buildings hide. The renderer leaves out what is beside or behind the camera, but not what
// stands in front of it with a tower block in the way: downtown, close to half of everything drawn was
// covered up again by walls nearer the camera. Here the standing buildings' outlines are swept into a
// horizon every frame: for each direction round the eye, how high the walls reach within each distance.
// Whatever lies wholly below that line, and further off than the wall that makes it, cannot be seen.
//
// Walls are upright and stand on the ground, so in terms of direction and steepness this is exact, with
// no wait for the graphics card's answer and nothing popping in late round a corner. The street mirror still
// sees everything. A hidden thing is left out of the shadow maps too, but only if the ground its shadow
// falls on is hidden as well.
//
//   const sight = createSight({ camera, tiles: () => tiles whose streets are drawn, height: () => picture's pixels })
//   sight.look(down)                  once a frame, when the camera is where the picture has it; down: the way the sunlight goes
//   sight.hides(object, material)     whether a whole object can be left out
//   sight.hidesBall(x, y, z, r)       the same for one of many
//   sight.hidesShade(x, y, z, r)      whether its shadow falls out of sight too; hidesShadeOf(object) for a whole object
//   sight.enabled = false             hides nothing, for comparison
const { atan2, abs, ceil, floor, hypot, log2, max, min, sqrt, PI } = Math

const WAYS = 2048 // directions round the eye: a sixth of a degree each, about three pixels
const BANDS = 32, NEAREST = 4, STEP = log2(1.2) // distances: 4 m, then each a fifth further, to about 1.1 km
const RANGE = Float64Array.from({ length: BANDS }, (_, i) => NEAREST * 2 ** (i * STEP))
const COS = new Float64Array(WAYS), SIN = new Float64Array(WAYS)
for (let i = 0; i < WAYS; i++) { const a = ((i + 0.5) / WAYS) * 2 * PI - PI; COS[i] = Math.cos(a); SIN[i] = Math.sin(a) }
const wayOf = (a) => ((a + PI) / (2 * PI)) * WAYS

export class Horizon {
  constructor() {
    this.rise = new Float32Array(WAYS * BANDS) // the steepest line of sight still blocked, by direction and distance
    this.x = this.y = this.z = 0
  }
  // Start again from an eye. from, to: the directions in the picture (radians, from < to); none: all round.
  open(x, y, z, from = null, to = null) {
    this.x = x; this.y = y; this.z = z
    this.rise.fill(-Infinity)
    if (from === null) return
    // Outside the picture everything is hidden, at any distance.
    const a = floor(wayOf(from)) - 2, many = ceil(wayOf(to)) + 2 - a
    for (let k = many + 1; k < WAYS; k++) this.rise[((a + k) & (WAYS - 1)) * BANDS] = Infinity
  }
  // One upright wall from a to b, facing (nx, nz), up to a height.
  wall(ax, az, bx, bz, nx, nz, top) {
    ax -= this.x; az -= this.z; bx -= this.x; bz -= this.z
    const off = nx * ax + nz * az
    if (off > -0.6) return // seen from behind, or so near that the lens may cut into it
    const a = atan2(az, ax)
    let turn = atan2(bz, bx) - a
    if (turn > PI) turn -= 2 * PI
    else if (turn < -PI) turn += 2 * PI
    const w0 = wayOf(turn < 0 ? a + turn : a), w1 = w0 + (abs(turn) / (2 * PI)) * WAYS
    const up = top - this.y, rise = this.rise
    // The directions whose middle falls on the wall.
    for (let w = ceil(w0 - 0.5); w <= w1 - 0.5; w++) {
      const i = w & (WAYS - 1), d = off / (nx * COS[i] + nz * SIN[i])
      const band = d <= NEAREST ? 0 : ceil(log2(d / NEAREST) / STEP)
      if (!(band < BANDS)) continue
      const o = i * BANDS + band, t = up / d
      if (t > rise[o]) rise[o] = t
    }
  }
  // After the last wall: what a wall blocks, it blocks at every distance beyond.
  settle() {
    const rise = this.rise
    for (let i = 0; i < WAYS; i++) for (let o = i * BANDS + 1, end = (i + 1) * BANDS; o < end; o++) if (rise[o - 1] > rise[o]) rise[o] = rise[o - 1]
  }
  // Whether everything from direction a to a + turn, no nearer than d and no steeper than t, is hidden.
  below(a, turn, d, t) {
    if (!(d >= NEAREST)) return false
    const band = min(BANDS - 1, floor(log2(d / NEAREST) / STEP + 1e-9))
    const w0 = floor(wayOf(a)), w1 = floor(wayOf(a + turn)), rise = this.rise
    for (let w = w0; w <= w1; w++) if (!(rise[(w & (WAYS - 1)) * BANDS + band] > t)) return false
    return true
  }
  ball(x, y, z, r) {
    const dx = x - this.x, dz = z - this.z, d = sqrt(dx * dx + dz * dz)
    if (d - r < NEAREST) return false
    const up = y + r - this.y, wide = Math.asin(r / d)
    return this.below(atan2(dz, dx) - wide, 2 * wide, d - r, up / (up > 0 ? d - r : d + r))
  }
  box(x0, z0, x1, z1, top) {
    x0 -= this.x; x1 -= this.x; z0 -= this.z; z1 -= this.z
    const nx = max(x0, 0, -x1), nz = max(z0, 0, -z1), d = hypot(nx, nz)
    if (d < NEAREST) return false
    const a = atan2((z0 + z1) / 2, (x0 + x1) / 2)
    let lo = 0, hi = 0
    for (let k = 0; k < 4; k++) {
      let t = atan2(k & 1 ? z0 : z1, k & 2 ? x0 : x1) - a
      if (t > PI) t -= 2 * PI
      else if (t < -PI) t += 2 * PI
      if (t < lo) lo = t
      if (t > hi) hi = t
    }
    const up = top - this.y
    return this.below(a + lo, hi - lo, d, up / (up > 0 ? d : hypot(max(-x0, x1), max(-z0, z1))))
  }
}

// The walls of a tile that can hide something: on the ground, standing, drawn by city.js as upright walls.
export function wallsOf(tile) {
  const out = []
  for (const b of tile.buildings) {
    if (b.base > 0 || b.h < 3 || !(b.view?.wn > 0) || b.view.minor) continue
    const p = b.pts, n = p.length / 2
    let area = 0, x = 0, z = 0, r = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
      x += p[2 * i] / n; z += p[2 * i + 1] / n
    }
    const walls = [], s = area > 0 ? 1 : -1
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], len = hypot(bx - ax, bz - az)
      r = max(r, hypot(ax - x, az - z))
      if (len >= 0.05) walls.push(ax, az, bx, bz, (s * (bz - az)) / len, (-s * (bx - ax)) / len)
    }
    out.push({ b, x, z, r, top: b.g + b.h, walls })
  }
  return out
}

const FAR = 700 // no wall further than this is worth sweeping
const TALL = 45 // nor one further than this many times its height above the eye
const DROP = 2.5 // metres the ground may fall away beside a thing that stands on it
const SPECK = 0.7 // pixels: a ball of a smaller radius than this is not drawn

export function createSight({ camera, tiles, height = () => 900, ground = () => 0 }) {
  const horizon = new Horizon(), known = new WeakMap(), stats = { walls: 0, hidden: 0, tested: 0 }
  const sun = [0, 0, 0]
  let enabled = true, ready = false, speck = 0
  function look(down) {
    ready = false
    if (!enabled) return
    sun[0] = down?.x ?? 0; sun[1] = down?.y ?? 0; sun[2] = down?.z ?? 0
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], P = camera.projectionMatrix.elements
    // The directions in the picture, from its corners; all of them once it takes in straight up or down.
    const ahead = atan2(-e[10], -e[8])
    let from = 0, to = 0, all = abs(e[9]) > 0.75
    for (let k = 0; k < 4 && !all; k++) {
      const u = (k & 1 ? 1 : -1) / P[0], v = (k & 2 ? 1 : -1) / P[5]
      const dx = e[0] * u + e[4] * v - e[8], dz = e[2] * u + e[6] * v - e[10]
      let t = atan2(dz, dx) - ahead
      if (t > PI) t -= 2 * PI
      else if (t < -PI) t += 2 * PI
      if (abs(t) > 1.5) all = true
      from = min(from, t); to = max(to, t)
    }
    speck = SPECK / (P[5] * height() * 0.5)
    if (all) horizon.open(x, y, z)
    else horizon.open(x, y, z, ahead + from, ahead + to)
    const fx = Math.cos(ahead), fz = Math.sin(ahead)
    let walls = 0
    for (const tile of tiles()) {
      let list = known.get(tile)
      if (!list) known.set(tile, (list = wallsOf(tile)))
      for (const o of list) {
        const dx = o.x - x, dz = o.z - z, d = hypot(dx, dz) - o.r
        if (d > FAR || d > max(40, (o.top - y) * TALL) || o.b.down) continue
        if (!all && dx * fx + dz * fz < -o.r) continue
        const w = o.walls
        for (let i = 0; i < w.length; i += 6) horizon.wall(w[i], w[i + 1], w[i + 2], w[i + 3], w[i + 4], w[i + 5], o.top)
        walls++
      }
    }
    horizon.settle()
    stats.walls = walls; stats.hidden = stats.tested = 0
    ready = true
  }
  function hidesBall(x, y, z, r) {
    if (!ready) return false
    const dx = x - horizon.x, dy = y - horizon.y, dz = z - horizon.z, d2 = dx * dx + dy * dy + dz * dz
    return r * r < d2 * speck * speck || horizon.ball(x, y, z, r)
  }
  // more: metres to spare, for a map that is not redrawn every frame.
  function hidesShade(x, y, z, r, more = 0) {
    if (!ready || sun[1] > -0.15 || !horizon.ball(x, y, z, r + more)) return false
    if (y - r - ground(x, z) > DROP) return false // up on a roof: its shadow may fall in the street
    // One ball round the thing and its shadow, down to a little below its foot.
    const t = (r + DROP) / -sun[1]
    return horizon.ball(x + sun[0] * t, y + sun[1] * t, z + sun[2] * t, r + more + t)
  }
  function hidesShadeOf(object) {
    if (!ready || !object.frustumCulled || object.userData.still) return false
    return bounds(object) && hidesShade(ball.x, ball.y, ball.z, ball.r, 6)
  }
  const ball = { x: 0, y: 0, z: 0, r: 0 }
  function bounds(object) {
    const s = object.boundingSphere ?? (object.isInstancedMesh ? null : object.geometry.boundingSphere)
    if (!s || !(s.radius > 0)) return false
    const m = object.matrixWorld.elements, c = s.center
    ball.x = m[0] * c.x + m[4] * c.y + m[8] * c.z + m[12]
    ball.y = m[1] * c.x + m[5] * c.y + m[9] * c.z + m[13]
    ball.z = m[2] * c.x + m[6] * c.y + m[10] * c.z + m[14]
    ball.r = s.radius * sqrt(max(m[0] * m[0] + m[1] * m[1] + m[2] * m[2], m[4] * m[4] + m[5] * m[5] + m[6] * m[6], m[8] * m[8] + m[9] * m[9] + m[10] * m[10]))
    return true
  }
  // By the bounds the renderer itself trusts. userData.still marks a mesh in world coordinates whose shape does not
  // move, which can go by its tighter box.
  function hides(object, material) {
    if (!ready || material.depthTest === false) return false
    const still = object.userData.still, g = object.geometry
    if (!still && !object.frustumCulled) return false
    let gone
    if (still) {
      if (!g.boundingBox) g.computeBoundingBox()
      const { min: a, max: b } = g.boundingBox
      gone = horizon.box(a.x, a.z, b.x, b.z, b.y)
    } else {
      if (!bounds(object)) return false
      gone = hidesBall(ball.x, ball.y, ball.z, ball.r)
    }
    stats.tested++
    if (gone) stats.hidden++
    return gone
  }
  return {
    look, hides, hidesBall, hidesShade, hidesShadeOf, horizon, stats,
    get enabled() { return enabled },
    set enabled(on) { enabled = !!on; if (!on) ready = false },
  }
}
