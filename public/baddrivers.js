// Drivers with no sense at all (drivers.js 'senseless') and what drink does at the wheel ('impaired'). roam.js Traffic
// calls these from its update and does the driving.
//
//   antics(t, i, dt, c)  a senseless driver's next move, or a robbed driver's: null, or { want, aim, sig, sway }
//     over the yellow line   past a slower car on the shoulder, on the left, where nobody may overtake
//     into the oncoming      the same on the right on a street with one lane each way, with less room than it takes
//     somebody's parking     the car ahead drives past a bay to reverse into it; the one behind noses in and stays
//   ignores(d, node)     does this driver ignore the robot at this junction
//   crossing(t, i, node, h)  is somebody crossing in front: even they wait for that
//   offLine(d)           metres a drinker stops short of the line (negative: past it)
//   lateBy(d)            seconds a drinker takes to notice the green
//   unsteady(d, time)    what a drinker makes of the speed they meant to hold
//
// What drinkers do is taken from the signs traffic police are taught (NHTSA, The Visual Detection of DWI Motorists,
// DOT HS 808 677): weaving, straddling a line, wide turns, speed that comes and goes, stopping short of the line or
// past it, a slow answer to a green robot, no lights at night. When they drive is in rhythm.js. How often and how
// much are game choices, not statistics.
import { along } from './roam.js'
const { min, max, abs, sin, cos, sqrt } = Math

export const DOING = { none: 0, shoulder: 1, oncoming: 2, stealing: 3, parked: 4, robbed: 5 }
export const OUT = 0.45 // m beyond the edge of the tar: the middle of a car on the shoulder or half on the pavement
const LANE = 100 // lane numbers no street has, so nobody follows a car that has left the lanes
const NEAR = 260 // m from the player: only where it shows
const REST = [4, 10], EVERY = 25 // s before the same driver tries again; s between stolen bays

const frac = (x) => x - Math.floor(x)
const hash = (d, node) => frac(sin((node.x ?? 0) * 12.9898 + (node.z ?? 0) * 4.1414 + d.phase * 78.233) * 43758.5453)
export const ignores = (d, node) => hash(d, node) < (d.type === 'senseless' ? 0.65 : 0.1)
export const offLine = (d) => d.phase * 6 - 2
export const lateBy = (d) => 1.2 + 3 * frac(d.phase * 7.7)
export const unsteady = (d, time) => 0.88 + 0.14 * sin(time * 0.33 + d.phase * 6.28)

export function crossing(t, i, node, h) {
  for (const e of node.edges) for (const j of e.cars) {
    if (j === i || t.state[j] || t.v[j] < 2) continue
    if (abs(t.x[j] - node.x) < 15 && abs(t.z[j] - node.z) < 15 && abs(cos(t.h[j] - h)) < 0.7) return true
  }
  return false
}

const at = {}, out = { want: 0, aim: 0, sig: 0, sway: 2 }
const say = (want, aim, sig = 0, sway = 2.4) => { out.want = want; out.aim = aim; out.sig = sig; out.sway = sway; return out }
// A point o metres to the left of the middle, s along e, going d.
function point(e, s, d, o) {
  along(e, s, at)
  const h = d > 0 ? at.h : at.h + Math.PI
  return [at.x - cos(h) * o, at.z - sin(h) * o]
}
// Nothing solid from s to `to`, o metres to the left: no wall, no building.
function open(city, e, s, to, d, o) {
  let [x, z] = point(e, s, d, o)
  for (let k = s + 8 * d; (to - k) * d > -8; k += 8 * d) {
    const [x1, z1] = point(e, max(0, min(e.len, k)), d, o)
    if (city.inBuilding(x1, z1) || city.blocked(x, z, x1, z1, 0.3)) return false
    x = x1; z = z1
  }
  return true
}
// Nobody going the same way in `lane` between `back` metres behind and `front` ahead.
function room(t, i, lane, back, front) {
  const e = t.edge[i], d = t.dir[i], s = t.s[i]
  for (const j of e.cars) {
    if (j === i || t.dir[j] !== d || t.state[j] || t.lane[j] !== lane) continue
    const g = (t.s[j] - s) * d
    if (g > -back - 0.4 * max(0, t.v[j] - t.v[i]) && g < front) return false
  }
  return true
}
// Metres to the nearest car coming the other way, the player's included.
function oncoming(t, i, player) {
  const e = t.edge[i], d = t.dir[i], s = t.s[i], fx = sin(t.h[i]), fz = -cos(t.h[i])
  let near = Infinity
  for (const j of e.cars) if (t.dir[j] !== d && t.lane[j] < LANE) { const g = (t.s[j] - s) * d; if (g > -4 && g < near) near = g }
  if (player) {
    const dx = player.x - t.x[i], dz = player.z - t.z[i], f = dx * fx + dz * fz
    if (f > 0 && f < near && abs(dx * -fz + dz * fx) < e.width && (player.vx ?? 0) * fx + (player.vz ?? 0) * fz < 1) near = f
  }
  return near
}
const free = (t, x, z, e) => !(e.tile?.props ?? []).some((p) => !p.gone && abs(p.x - x) < 3.4 && abs(p.z - z) < 3.4)

// c: { want, left, lanes, lead, lg, player }
export function antics(t, i, dt, c) {
  const e = t.edge[i], d = t.dir[i], s = t.s[i], v = t.v[i], half = e.width / 2, { lanes, player } = c
  // Where the street only carries on in another piece, there is that much more room.
  const node = t.city.nodes.get(d > 0 ? e.b : e.a), on = node?.edges.length === 2 ? node.edges.find((o) => o !== e) : null
  const left = c.left + (on && !on.lift && on.kind === e.kind ? on.len : 0)
  const back = () => { t.lane[i] = lanes - 1; t.bad[i] = 0; t.badT[i] = REST[0] + (REST[1] - REST[0]) * t.random() }
  const doing = t.bad[i]
  if (doing === DOING.none) {
    if (t.drv[i]?.type !== 'senseless' || (t.badT[i] -= dt) > 0) return null
    t.badT[i] = 0.5
    if (!player || t.kind[i] > 3 || abs(t.x[i] - player.x) > NEAR || abs(t.z[i] - player.z) > NEAR) return null
    if (e.lift || e.kind > 7 || t.plan[i] || t.verge[i] > 0 || t.lane[i] !== lanes - 1 || v < 3 || t.closed?.(e)) return null
    // Whoever is in the way: a traffic car, or the player.
    let g = c.lead >= 0 ? c.lg : Infinity, slow = c.lead >= 0 ? t.v[c.lead] : 0
    const fx = sin(t.h[i]), fz = -cos(t.h[i]), dx = player.x - t.x[i], dz = player.z - t.z[i], f = dx * fx + dz * fz
    if (f > 0 && f - 4.6 < g && abs(dx * -fz + dz * fx) < 2 && abs((player.y ?? t.y[i]) - t.y[i]) < 3) { g = f - 4.6; slow = max(0, (player.vx ?? 0) * fx + (player.vz ?? 0) * fz) }
    if (g > 28) return null
    // A bay to take from the driver ahead.
    const j = c.lead, jLeft = j >= 0 ? (d > 0 ? e.len - t.s[j] : t.s[j]) : 0
    if (t.time > t.nextTheft && e.kind >= 4 && lanes === 1 && e.width >= 5 && j >= 0 && c.lg === g && c.lg > 5 && t.drv[j] && t.kind[j] < 3 && !t.bad[j] && !t.plan[j] && t.v[j] > 3 && left > 85 && c.left > 40 && jLeft > 35) {
      const spot = t.s[j] + d * 16, [x, z] = point(e, spot, d, half + OUT)
      if (free(t, x, z, e) && open(t.city, e, spot - 6 * d, spot + 4 * d, d, half + OUT) && !t.city.blocked(...point(e, spot, d, half - 1), x, z, 0.3)) {
        t.nextTheft = t.time + EVERY
        t.bad[i] = DOING.stealing; t.badS[i] = spot; t.badT[i] = 14
        t.bad[j] = DOING.robbed; t.badS[j] = spot + d * 9.5; t.badT[j] = 14; t.thief[j] = i
        return null
      }
    }
    if (slow > c.want - 2) return null
    // Over the yellow line: main roads and freeways, where there is one.
    const reach = min(c.left, 60)
    if (e.kind <= 4 && left > 70 && v > 5 && open(t.city, e, s, s + d * reach, d, half + OUT) && room(t, i, LANE, 12, 30)) { t.bad[i] = DOING.shoulder; t.lane[i] = LANE; t.badT[i] = 12 }
    // Or into the oncoming traffic, with about half the room it takes.
    else if (e.kind >= 2 && lanes === 1 && !(e.flags & 1) && left > 65 && e.width >= 5 && oncoming(t, i, player) > 70) { t.bad[i] = DOING.oncoming; t.lane[i] = LANE + 1; t.badT[i] = 10 }
    else return null
    t.antics[t.bad[i]]++
  }
  t.badT[i] -= dt
  const top = max(c.want, min(e.speed * 1.35, c.want + 8))
  if (t.bad[i] === DOING.shoulder || t.bad[i] === DOING.oncoming) {
    const right = t.bad[i] === DOING.oncoming, near = right ? oncoming(t, i, player) : Infinity
    const lane = t.offset(e, lanes - 1), clear = room(t, i, lanes - 1, 7, 9)
    // The player is in the lane too.
    const dx = (player?.x ?? 1e9) - t.x[i], dz = (player?.z ?? 1e9) - t.z[i], beside = abs(dx * sin(t.h[i]) - dz * cos(t.h[i])) < 9 && abs(dx * cos(t.h[i]) + dz * sin(t.h[i])) < 5
    const over = t.badT[i] < 9 && clear && !beside
    if (over && (near < 40 || left < 38 || t.badT[i] < 7.5 || room(t, i, lanes - 1, 7, 24))) { back(); return say(c.want, lane) }
    if (right && near < 40) return say(max(3, v - 6), near < 20 ? -(half + OUT) : -lane, 0, 4)
    if (left < 38 || t.badT[i] <= 0) return say(5, right ? -lane : half + OUT) // no way back in yet: drop behind
    return say(top, right ? -lane : half + OUT)
  }
  const to = (t.badS[i] - s) * d
  if (t.bad[i] === DOING.stealing) {
    if (t.badT[i] <= 0 || to < -2) { back(); return null }
    if (to < 12) t.lane[i] = LANE + 2
    if (to < 0.6) { t.v[i] = 0; t.bad[i] = DOING.parked; t.badT[i] = 40 + 50 * t.random(); t.antics[DOING.stealing]++; return say(0, half + OUT) }
    return say(min(c.want, sqrt(5 * max(0, to - 0.3)) + 0.4), to < 13 ? half + OUT : t.offset(e, 0))
  }
  if (t.bad[i] === DOING.parked) {
    if (t.badT[i] > 0 || !room(t, i, lanes - 1, 16, 8)) return say(0, half + OUT, t.badT[i] < 1.5 ? 1 : 0)
    back()
    return null
  }
  // Robbed: past the bay, indicator on, waiting to reverse in. Then the hooter, and off to find another.
  const k = t.thief[i], taken = t.bad[k] === DOING.parked && t.edge[k] === e
  if (t.badT[i] <= 0 || (!taken && t.bad[k] !== DOING.stealing)) { t.bad[i] = 0; t.badT[i] = 0; return null }
  if (taken && t.badT[i] > 2.5) { t.badT[i] = 2.5; if (t.honks.length < 8) t.honks.push({ x: t.x[i], z: t.z[i], kind: 'angry' }) }
  return say(min(c.want, sqrt(5 * max(0, to))), t.offset(e, 0), -1)
}
